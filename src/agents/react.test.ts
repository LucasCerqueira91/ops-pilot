import assert from "node:assert/strict";
import test from "node:test";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import type { Serialized } from "@langchain/core/load/serializable";
import { ChatOpenAI } from "@langchain/openai";
import { GraphRecursionError } from "@langchain/langgraph";
import { estimateTokens } from "../context/tokens.js";
import { MemoryOperationsStore } from "../store/memory-store.js";
import { createReactStrategy } from "./react.js";

test("ReAct uses the prebuilt graph, records ordered actions, and counts model calls", async () => {
  let receivedInput: unknown;
  let receivedRecursionLimit = 0;
  let callbackCount = 0;
  let modelCallbacks = 0;
  const strategy = createReactStrategy({
    store: new MemoryOperationsStore(),
    modelFactory: () =>
      new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
    agentFactory: (model, tools) => {
      assert.ok(model instanceof ChatOpenAI);
      assert.equal(tools.length, 6);
      return {
        async *stream(input, config) {
          receivedInput = input;
          receivedRecursionLimit = config.recursionLimit;
          callbackCount = config.callbacks.length;
          const serialized = {
            lc: 1,
            type: "not_implemented",
            id: [],
          } satisfies Serialized;
          for (let index = 0; index < 2; index += 1) {
            config.callbacks[0]?.handleChatModelStart?.(
              serialized,
              [],
              `run-${index}`,
            );
            modelCallbacks += 1;
          }
          yield {
            messages: [
              new HumanMessage("list firing alerts"),
              new AIMessage({
                content: "private reasoning: do not expose this text",
                tool_calls: [
                  {
                    id: "call-1",
                    name: "list_alerts",
                    args: { status: "firing" },
                    type: "tool_call",
                  },
                ],
              }),
              new ToolMessage({
                content: '[{"id":"alert-1","status":"firing"}]',
                tool_call_id: "call-1",
                name: "list_alerts",
              }),
              new AIMessage("Há um alerta ativo."),
            ],
          };
        },
      };
    },
  });

  const result = await strategy.run({
    prompt: "list firing alerts",
    maxIterations: 1,
    history: [
      { role: "user", content: "Check the payment service" },
      { role: "assistant", content: "The service is healthy." },
    ],
  });

  assert.deepEqual(receivedInput, {
    messages: [
      new HumanMessage("Check the payment service"),
      new AIMessage("The service is healthy."),
      new HumanMessage("list firing alerts"),
    ],
  });
  assert.equal(receivedRecursionLimit, 3);
  assert.equal(callbackCount, 1);
  assert.equal(modelCallbacks, 2);
  assert.equal(result.answer, "Há um alerta ativo.");
  assert.equal(result.metrics.llCalls, 2);
  assert.ok(result.metrics.latencyMs >= 0);
  assert.equal(result.metrics.promptTokenUsage?.source, "estimated");
  assert.deepEqual(
    Object.keys(result.metrics.contextBreakdown ?? {}).sort(),
    ["currentRequest", "history", "operational", "system"],
  );
  assert.deepEqual(
    result.trace.map((event) => event.type),
    ["action", "observation", "answer"],
  );
  assert.doesNotMatch(JSON.stringify(result.trace), /private reasoning/i);
});

test("ReAct injects memories for the request user into the current message", async () => {
  let receivedInput: { messages: (HumanMessage | AIMessage)[] } | undefined;
  const options = Object.assign(
    {
      store: new MemoryOperationsStore(),
      modelFactory: () =>
        new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
      agentFactory: () => ({
        async *stream(input: { messages: (HumanMessage | AIMessage)[] }) {
          receivedInput = input;
          yield { messages: [...input.messages, new AIMessage("Answer")] };
        },
      }),
    },
    {
      memoryStore: {
        async recall(userId: string, query: string) {
          assert.equal(userId, "operator-1");
          assert.equal(query, "When can I release?");
          return [{
            id: "00000000-0000-4000-8000-000000000021",
            userId,
            fact: "Orion releases happen on Tuesdays",
            embedding: new Float32Array(384),
            createdAt: new Date("2026-12-21T12:00:00.000Z"),
            score: 0.8,
          }];
        },
      },
    },
  );
  const strategy = createReactStrategy(options);
  const input = Object.assign(
    { prompt: "When can I release?", maxIterations: 1 },
    { userId: "operator-1" },
  );

  await strategy.run(input);

  const currentMessage = receivedInput?.messages.at(-1);
  assert.ok(currentMessage instanceof HumanMessage);
  assert.match(String(currentMessage.content), /Orion releases happen on Tuesdays/);
  assert.match(String(currentMessage.content), /When can I release\?/);
});

test("ReAct merges a pruning batch and includes the resulting summary in context", async () => {
  let receivedPrompt = "";
  let summarizedMessages = 0;
  const strategy = createReactStrategy({
    store: new MemoryOperationsStore(),
    modelFactory: () =>
      new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
    summarizer: async ({ previousSummary, messages }) => {
      assert.equal(previousSummary, "Checkout apresentou lentidão.");
      summarizedMessages = messages.length;
      return {
        summary: "Decisão: observar checkout. Pendente: revisar p99.",
        summarizedThroughMessageId: 8,
        summaryTokens: estimateTokens("Decisão: observar checkout. Pendente: revisar p99."),
      };
    },
    agentFactory: () => ({
      async *stream(input) {
        const currentMessage = input.messages.at(-1);
        receivedPrompt = String(currentMessage?.content);
        yield { messages: [...input.messages, new AIMessage("Resumo mantido.")] };
      },
    }),
  });

  const result = await strategy.run({
    prompt: "Qual o próximo passo?",
    maxIterations: 1,
    summaryContext: {
      previousSummary: "Checkout apresentou lentidão.",
      messages: Array.from({ length: 8 }, (_, index) => ({
        id: index + 1,
        role: index % 2 === 0 ? "user" : "assistant",
        content: `mensagem-${index + 1}`,
        createdAt: new Date("2026-12-22T12:00:00.000Z"),
      })),
    },
  });

  assert.equal(summarizedMessages, 8);
  assert.match(receivedPrompt, /Decisão: observar checkout/);
  assert.equal(
    result.summaryUpdate?.summarizedThroughMessageId,
    8,
  );
  assert.equal(result.answer, "Resumo mantido.");
});

test("ReAct keeps using the prior summary when the fake summarizer fails", async () => {
  let receivedPrompt = "";
  const strategy = createReactStrategy({
    store: new MemoryOperationsStore(),
    modelFactory: () =>
      new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
    summarizer: async () => {
      throw new Error("fake summarization failure");
    },
    agentFactory: () => ({
      async *stream(input) {
        receivedPrompt = String(input.messages.at(-1)?.content);
        yield { messages: [...input.messages, new AIMessage("Chat continua.")] };
      },
    }),
  });

  const result = await strategy.run({
    prompt: "Continue",
    maxIterations: 1,
    summaryContext: {
      previousSummary: "Pendência: validar pagamento.",
      messages: Array.from({ length: 8 }, (_, index) => ({
        id: index + 1,
        role: index % 2 === 0 ? "user" : "assistant",
        content: `mensagem-${index + 1}`,
        createdAt: new Date("2026-12-22T12:00:00.000Z"),
      })),
    },
  });

  assert.match(receivedPrompt, /Pendência: validar pagamento/);
  assert.equal(result.answer, "Chat continua.");
  assert.equal(result.summaryUpdate, undefined);
});

test("ReAct offers forget_preference only when a validated userId is present", async () => {
  const seenToolNamesWithoutUser: string[] = [];
  const seenToolNamesWithUser: string[] = [];
  const vector = new Float32Array(384);
  vector[0] = 1;
  const { MemoryStore } = await import("../memory/memory-store.js");
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => new Float32Array(vector),
  );
  await memoryStore.remember("operator-1", "Prefere respostas concisas");

  const strategyWithoutUser = createReactStrategy({
    store: new MemoryOperationsStore(),
    memoryStore,
    modelFactory: () =>
      new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
    agentFactory: (_model, tools) => {
      seenToolNamesWithoutUser.push(...tools.map((t) => t.name));
      return {
        async *stream(input) {
          yield { messages: [...input.messages, new AIMessage("Ok")] };
        },
      };
    },
  });
  await strategyWithoutUser.run({ prompt: "Olá", maxIterations: 1 });
  assert.equal(seenToolNamesWithoutUser.includes("forget_preference"), false);

  const strategyWithUser = createReactStrategy({
    store: new MemoryOperationsStore(),
    memoryStore,
    modelFactory: () =>
      new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
    agentFactory: (_model, tools) => {
      seenToolNamesWithUser.push(...tools.map((t) => t.name));
      const forgetTool = tools.find((t) => t.name === "forget_preference");
      return {
        async *stream(input) {
          const toolResult = forgetTool
            ? await forgetTool.invoke({ preference: "respostas concisas" })
            : "";
          yield {
            messages: [
              ...input.messages,
              new AIMessage({
                content: "",
                tool_calls: [
                  {
                    id: "call-forget",
                    name: "forget_preference",
                    args: { preference: "respostas concisas" },
                  },
                ],
              }),
              new ToolMessage({
                content: String(toolResult),
                name: "forget_preference",
                tool_call_id: "call-forget",
              }),
              new AIMessage("Preferência esquecida."),
            ],
          };
        },
      };
    },
  });

  const result = await strategyWithUser.run({
    prompt: "Esqueça minha preferência por respostas concisas",
    maxIterations: 2,
    userId: "operator-1",
  });

  assert.equal(seenToolNamesWithUser.includes("forget_preference"), true);
  assert.equal(result.answer, "Preferência esquecida.");
  assert.deepEqual(await memoryStore.list("operator-1"), []);
});

test("returns the partial trace when the graph recursion safety limit is reached", async () => {
  const strategy = createReactStrategy({
    modelFactory: () =>
      new ChatOpenAI({
        model: "test-model",
        apiKey: "test-key-not-for-network-use",
      }),
    agentFactory: () => ({
      async *stream() {
        yield {
          messages: [
            new HumanMessage("keep checking"),
            new AIMessage({
              content: "",
              tool_calls: [
                {
                  id: "call-1",
                  name: "list_alerts",
                  args: { status: "firing" },
                  type: "tool_call",
                },
              ],
            }),
          ],
        };
        throw new GraphRecursionError("Graph recursion limit reached");
      },
    }),
  });

  const result = await strategy.run({
    prompt: "keep checking",
    maxIterations: 1,
  });

  assert.match(result.answer, /partial result/i);
  assert.deepEqual(
    result.trace.map((event) => event.type),
    ["action", "answer"],
  );
});

test("reports an empty final model response instead of returning a blank answer", async () => {
  const strategy = createReactStrategy({
    modelFactory: () =>
      new ChatOpenAI({
        model: "test-model",
        apiKey: "test-key-not-for-network-use",
      }),
    agentFactory: () => ({
      async *stream() {
        yield {
          messages: [
            new HumanMessage("count critical alerts"),
            new AIMessage(""),
          ],
        };
      },
    }),
  });

  await assert.rejects(
    strategy.run({
      prompt: "count critical alerts",
      maxIterations: 1,
    }),
    /OpenRouter returned an empty response/,
  );
});

test("ReAct exposes provider status tool with injected fetch", async () => {
  let fetchedUrl = "";
  const strategy = createReactStrategy({
    store: new MemoryOperationsStore(),
    modelFactory: () =>
      new ChatOpenAI({ model: "test-model", apiKey: "test-key-not-for-network-use" }),
    fetch: async (input) => {
      fetchedUrl = String(input);
      return Response.json({ status: { indicator: "none", description: "All systems operational" } });
    },
    agentFactory: (_model, tools) => ({
      async *stream() {
        const statusTool = tools.find((item) => item.name === "check_provider_status");
        assert.ok(statusTool);
        const content = await statusTool.invoke({ provider: "github" });
        yield {
          messages: [
            new AIMessage({
              content: "",
              tool_calls: [{ id: "status-1", name: "check_provider_status", args: { provider: "github" }, type: "tool_call" }],
            }),
            new ToolMessage({ content, tool_call_id: "status-1", name: "check_provider_status" }),
            new AIMessage("GitHub status is operational."),
          ],
        };
      },
    }),
  });

  const result = await strategy.run({ prompt: "Check GitHub status", maxIterations: 1 });

  assert.equal(fetchedUrl, "https://www.githubstatus.com/api/v2/status.json");
  assert.deepEqual(result.trace.map((event) => event.type), ["action", "observation", "answer"]);
  assert.equal(result.trace[1]?.type, "observation");
  if (result.trace[1]?.type === "observation") {
    assert.equal(result.trace[1].result, "none: All systems operational");
  }
});
