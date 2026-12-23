import { z } from "zod";
import type { StrategyRegistry } from "../agents/registry.js";
import { UnknownStrategyError } from "../agents/registry.js";
import type { ReasoningStrategy } from "../agents/strategy.js";
import type { ConversationService } from "../services/conversation-service.js";
import { PromptComposer } from "../services/prompt-composer.js";
import {
  ConversationSummaryContextSchema,
  SummaryUpdateCandidateSchema,
} from "../models/conversation.js";
import {
  estimateContextBreakdown,
  normalizePromptTokenUsage,
  type ContextBreakdown,
  type PromptTokenUsage,
} from "../context/tokens.js";
import { SummarizeTraceEventSchema } from "../agents/trace.js";

export const DEFAULT_CHAT_TIMEOUT_MS = 180_000;

const ChatResultSchema = z
  .object({
    answer: z.string().trim().min(1),
    trace: z.array(z.unknown()),
    summaryUpdate: SummaryUpdateCandidateSchema.optional(),
    metrics: z
      .object({
        llCalls: z.number().int().nonnegative(),
        latencyMs: z.number().nonnegative(),
        recalledMemories: z.number().int().nonnegative().optional(),
        promptTokenUsage: z
          .object({
            value: z.number().int().nonnegative(),
            source: z.enum(["real", "estimated"]),
          })
          .strict()
          .optional(),
        contextBreakdown: z
          .object({
            system: z.number().int().nonnegative(),
            history: z.number().int().nonnegative(),
            currentRequest: z.number().int().nonnegative(),
            operational: z.number().int().nonnegative(),
          })
          .strict()
          .optional(),
      })
      .strict(),
  })
  .strict();

export interface ChatControllerInput {
  message: string;
  userId: string;
  strategy: string;
  reflect: boolean;
  conversationId?: string;
}

export interface ChatControllerResult {
  conversationId: string;
  answer: string;
  trace: unknown[];
  metrics: {
    llCalls: number;
    llmCalls: number;
    latencyMs: number;
    historyMessages: number;
    recalledMemories: number;
    promptTokens: number;
    promptTokenUsage: PromptTokenUsage;
    contextBreakdown: ContextBreakdown;
  };
}

export class ChatTimeoutError extends Error {
  constructor() {
    super("Chat strategy timed out");
    this.name = "ChatTimeoutError";
  }
}

export class InvalidStrategyResultError extends Error {
  constructor(readonly issues: z.ZodIssue[]) {
    super("The strategy returned an invalid result.");
    this.name = "InvalidStrategyResultError";
  }
}

export class ChatController {
  private readonly promptComposer = new PromptComposer();

  constructor(
    private readonly registry: StrategyRegistry,
    private readonly conversations: ConversationService,
    private readonly timeoutMs = DEFAULT_CHAT_TIMEOUT_MS,
  ) {}

  async handle(input: ChatControllerInput): Promise<ChatControllerResult> {
    let strategy: ReasoningStrategy;
    try {
      strategy = this.registry.resolve(input.strategy, input.reflect);
    } catch (error) {
      if (error instanceof UnknownStrategyError) throw error;
      throw new UnknownStrategyError(input.strategy);
    }
    const conversationId =
      input.conversationId ??
      (await this.conversations.createNewConversation());
    const pruningContext =
      await this.conversations.preparePruningContext(conversationId);
    const preparedHistory = this.promptComposer.limitHistory(
      pruningContext.recentMessages.map(({ role, content }) => ({
        role,
        content,
      })),
    );
    await this.conversations.appendMessage(conversationId, {
      role: "user",
      content: input.message,
    });

    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
      const execution = strategy.run({
        prompt: input.message,
        userId: input.userId,
        maxIterations: 5,
        history: preparedHistory.history,
        summaryContext: ConversationSummaryContextSchema.parse({
          previousSummary: pruningContext.summary?.summary ?? null,
          messages: pruningContext.eligibleMessages,
        }),
      });
      const timeout = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(
          () => reject(new ChatTimeoutError()),
          this.timeoutMs,
        );
      });
      const result = await Promise.race([execution, timeout]);
      let validated: z.infer<typeof ChatResultSchema>;
      try {
        validated = ChatResultSchema.parse(result);
      } catch (error) {
        if (error instanceof z.ZodError) {
          throw new InvalidStrategyResultError(error.issues);
        }
        throw error;
      }

      if (validated.summaryUpdate) {
        const persisted = await this.conversations.persistSummaryUpdate(
          conversationId,
          {
            summary: validated.summaryUpdate.summary,
            summarizedThroughMessageId:
              validated.summaryUpdate.summarizedThroughMessageId,
          },
        );
        if (persisted) {
          validated.trace.push(
            SummarizeTraceEventSchema.parse({
              type: "summarize",
              throughMessageId:
                validated.summaryUpdate.summarizedThroughMessageId,
              summaryTokens: validated.summaryUpdate.summaryTokens,
            }),
          );
        }
      }

      await this.conversations.appendMessage(conversationId, {
        role: "assistant",
        content: validated.answer,
      });
      const estimatedText = [
        "You are OpsPilot",
        preparedHistory.history.map(({ content }) => content).join("\n"),
        validated.summaryUpdate?.summary ??
          pruningContext.summary?.summary ??
          "",
        input.message,
      ].join("\n");
      const promptTokenUsage = normalizePromptTokenUsage(
        validated.metrics.promptTokenUsage?.source === "real"
          ? validated.metrics.promptTokenUsage.value
          : null,
        estimatedText,
      );
      const contextBreakdown =
        validated.metrics.contextBreakdown ??
        estimateContextBreakdown({
          system: "You are OpsPilot",
          history: [
            validated.summaryUpdate?.summary ??
              pruningContext.summary?.summary ??
              "",
            preparedHistory.history.map(({ content }) => content).join("\n"),
          ]
            .filter(Boolean)
            .join("\n"),
          currentRequest: input.message,
          operational: "",
        });
      return {
        conversationId,
        answer: validated.answer,
        trace: validated.trace,
        metrics: {
          llCalls: validated.metrics.llCalls,
          llmCalls: validated.metrics.llCalls,
          latencyMs: validated.metrics.latencyMs,
          historyMessages: preparedHistory.historyMessages,
          recalledMemories: validated.metrics.recalledMemories ?? 0,
          promptTokens: promptTokenUsage.value,
          promptTokenUsage,
          contextBreakdown,
        },
      };
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  }
}
