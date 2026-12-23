import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import type { BaseMessage } from "@langchain/core/messages";
import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { GraphRecursionError } from "@langchain/langgraph";
import { performance } from "node:perf_hooks";
import { z } from "zod";
import { createModel, LogicalModelCallCounter } from "./model.js";
import type { ReasoningStrategy, StrategyInput } from "./strategy.js";
import {
  ConversationMessageInputSchema,
  ConversationSummaryContextSchema,
} from "../models/conversation.js";
import { MemoryUserIdSchema } from "../models/memory.js";
import {
  contentToText,
  sanitizeTraceText,
  sanitizeTraceValue,
  type TraceEvent,
} from "./trace.js";
import type { OperationsStore } from "../store/operations-store.js";
import { MemoryOperationsStore } from "../store/memory-store.js";
import { MemoryStore } from "../memory/memory-store.js";
import { PromptComposer } from "../services/prompt-composer.js";
import { createOpsTools } from "./tool.js";
import { createForgetPreferenceTool } from "./memory-tools.js";
import {
  createConversationSummarizer,
  runConversationSummarizerSafely,
  type ConversationSummarizer,
} from "./conversation-summarizer.js";
import {
  estimateContextBreakdown,
  normalizePromptTokenUsage,
} from "../context/tokens.js";

const StrategyInputSchema = z
  .object({
    prompt: z.string().trim().min(1),
    maxIterations: z.number().int().positive(),
    history: z.array(ConversationMessageInputSchema).optional(),
    userId: MemoryUserIdSchema.optional(),
    summaryContext: ConversationSummaryContextSchema.optional(),
  })
  .strict();

interface AgentState {
  messages: BaseMessage[];
}

interface ReactAgentRunner {
  stream(
    input: { messages: BaseMessage[] },
    config: {
      recursionLimit: number;
      streamMode: "values";
      callbacks: BaseCallbackHandler[];
    },
  ): Promise<AsyncIterable<AgentState>> | AsyncIterable<AgentState>;
}

type AgentFactory = (
  model: ReturnType<typeof createModel>,
  tools: StructuredToolInterface[],
) => ReactAgentRunner;

export interface ReactStrategyOptions {
  store?: OperationsStore;
  memoryStore?: Pick<MemoryStore, "recall"> &
    Partial<Pick<MemoryStore, "forget" | "list">>;
  modelFactory?: typeof createModel;
  agentFactory?: AgentFactory;
  summarizer?: ConversationSummarizer;
  fetch?: typeof globalThis.fetch;
}

const defaultAgentFactory: AgentFactory = (model, tools) => {
  const agent = createReactAgent({
    llm: model,
    tools,
    prompt:
      "You are OpsPilot, an operations assistant. Use only the available tools for operational changes. Do not reveal private reasoning or credentials. Answer in the user's language. For alert-count questions, state the count and list each matching alert as [id] service | severity | title. Give a concise final answer.",
  });
  return {
    stream: async (input, config) =>
      (await agent.stream(input, {
        ...config,
        streamMode: "values",
      })) as AsyncIterable<AgentState>,
  };
};

export function createReactStrategy(
  options: ReactStrategyOptions = {},
): ReasoningStrategy {
  const store = options.store ?? new MemoryOperationsStore();
  const modelFactory = options.modelFactory ?? createModel;
  const agentFactory = options.agentFactory ?? defaultAgentFactory;
  const summarizer = options.summarizer ?? createConversationSummarizer();

  return {
    name: "react",
    async run(input: StrategyInput) {
      const {
        prompt,
        maxIterations,
        history = [],
        userId,
        summaryContext,
      } =
        StrategyInputSchema.parse(input);
      const started = performance.now();
      const summaryUpdate =
        summaryContext?.messages.length === 8
          ? await runConversationSummarizerSafely(summarizer, summaryContext)
          : null;
      const conversationSummary =
        summaryUpdate?.summary ?? summaryContext?.previousSummary ?? null;
      const memories = userId && options.memoryStore
        ? await options.memoryStore.recall(userId, prompt)
        : [];
      const promptComposer = new PromptComposer();
      const currentPrompt = promptComposer.withMemoryContext(
        promptComposer.withConversationSummary(prompt, conversationSummary),
        memories.map(({ fact }) => fact),
      );
      const tools: StructuredToolInterface[] = Object.values(
        createOpsTools(store, { fetch: options.fetch }),
      );
      if (userId && options.memoryStore?.forget) {
        tools.push(
          createForgetPreferenceTool(
            {
              recall: options.memoryStore.recall.bind(options.memoryStore),
              forget: options.memoryStore.forget.bind(options.memoryStore),
            },
            userId,
          ),
        );
      }
      const model = modelFactory();
      const agent = agentFactory(model, tools);
      const recursionLimit = 2 * maxIterations + 1;
      const callCounter = new LogicalModelCallCounter();
      let messages: BaseMessage[] = [];

      try {
        for await (const state of await agent.stream(
          {
            messages: [
              ...history.map((message) =>
                message.role === "user"
                  ? new HumanMessage(message.content)
                  : new AIMessage(message.content),
              ),
              new HumanMessage(currentPrompt),
            ],
          },
          {
            recursionLimit,
            streamMode: "values",
            callbacks: [callCounter],
          },
        )) {
          messages = state.messages;
        }
      } catch (error) {
        if (!(error instanceof GraphRecursionError)) throw error;
      }

      const trace = toTrace(messages);
      const answerMessage = [...messages]
        .reverse()
        .find(
          (message) =>
            message instanceof AIMessage &&
            (message.tool_calls ?? []).length === 0,
        );
      const answer = answerMessage
        ? sanitizeTraceText(contentToText(answerMessage.content))
        : "Iteration limit reached; partial result available in the trace.";
      if (answerMessage && !answer.trim()) {
        throw new Error(
          "OpenRouter returned an empty response. Check the configured model and provider status.",
        );
      }
      if (!trace.some((event) => event.type === "answer")) {
        trace.push({ type: "answer", content: answer });
      }

      return {
        answer,
        trace,
        ...(summaryUpdate ? { summaryUpdate } : {}),
        metrics: {
          llCalls:
            callCounter.calls ||
            messages.filter((message) => message instanceof AIMessage).length,
          latencyMs: Math.max(0, performance.now() - started),
          recalledMemories: memories.length,
          promptTokenUsage: normalizePromptTokenUsage(
            callCounter.promptTokens,
            [
              "You are OpsPilot",
              history.map(({ content }) => content).join("\n"),
              conversationSummary ?? "",
              currentPrompt,
              memories.map(({ fact }) => fact).join("\n"),
            ].join("\n"),
          ),
          contextBreakdown: estimateContextBreakdown({
            system: "You are OpsPilot",
            history: [
              conversationSummary ?? "",
              history.map(({ content }) => content).join("\n"),
            ].filter(Boolean).join("\n"),
            currentRequest: prompt,
            operational: memories.map(({ fact }) => fact).join("\n"),
          }),
        },
      };
    },
  };
}

function toTrace(messages: BaseMessage[]): TraceEvent[] {
  const trace: TraceEvent[] = [];
  for (const message of messages) {
    if (message instanceof AIMessage) {
      for (const call of message.tool_calls ?? []) {
        const toolName = z
          .enum(["list_alerts", "open_incident", "resolve_incident", "list_incidents", "consultar_runbook", "check_provider_status", "forget_preference"])
          .parse(call.name);
        trace.push({
          type: "action",
          tool: toolName,
          args: z
            .record(z.string(), z.unknown())
            .parse(sanitizeTraceValue(call.args ?? {})),
        });
      }
      if ((message.tool_calls ?? []).length === 0) {
        const content = sanitizeTraceText(contentToText(message.content));
        if (content) trace.push({ type: "answer", content });
      }
      continue;
    }
    if (message instanceof ToolMessage) {
      trace.push({
        type: "observation",
        tool: z
          .enum(["list_alerts", "open_incident", "resolve_incident", "list_incidents", "consultar_runbook", "check_provider_status", "forget_preference"])
          .parse(message.name),
        result: sanitizeTraceText(contentToText(message.content)),
      });
    }
  }
  return trace;
}
