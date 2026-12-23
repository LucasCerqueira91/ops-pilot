import assert from "node:assert/strict";
import test from "node:test";
import { estimateTokens } from "../context/tokens.js";
import { MemoryOperationsStore } from "../store/memory-store.js";
import {
  createPlanAndExecuteStrategy,
  type ReplannerContext,
} from "./plan-and-execute.js";

test("planner, executor, and replanner follow adjust and finish decisions", async () => {
  const store = new MemoryOperationsStore({
    createId: () => "00000000-0000-4000-8000-000000000010",
  });
  const plannerInputs: string[] = [];
  const executorSteps: string[] = [];
  const replanContexts: ReplannerContext[] = [];
  const strategy = createPlanAndExecuteStrategy({
    store,
    planner: async ({ input }) => {
      plannerInputs.push(input);
      return {
        steps: ["Check active alerts", "Open incident if needed"],
      };
    },
    executor: async ({ step, database }) => {
      executorSteps.push(step);
      assert.equal(database.services.length, 5);
      assert.equal(database.alerts.length, 6);
      if (step === "Check active alerts") {
        assert.equal(database.incidents.length, 0);
        return {
          tool: "list_alerts",
          args: { status: "firing" },
        };
      }
      assert.equal(database.incidents.length, 0);
      return {
        tool: "open_incident",
        args: {
          title: "Payment alerts require investigation",
          service: "payment-api",
          severity: "critical",
        },
      };
    },
    replanner: async (context) => {
      replanContexts.push(context);
      if (context.done.length === 1) {
        return {
          decision: "adjust",
          steps: ["Open incident for payments"],
          answer: "",
        };
      }
      return {
        decision: "finish",
        steps: [],
        answer: "Incident opened after reviewing active alerts.",
      };
    },
  });

  const result = await strategy.run({
    prompt: "Review firing alerts and respond to payment incidents",
    maxIterations: 8,
  });

  assert.deepEqual(plannerInputs, [
    "Review firing alerts and respond to payment incidents",
  ]);
  assert.deepEqual(executorSteps, [
    "Check active alerts",
    "Open incident for payments",
  ]);
  assert.deepEqual(
    replanContexts.map((context) => context.done.length),
    [1, 2],
  );
  assert.equal(replanContexts[0]?.plan[0], "Open incident if needed");
  assert.equal(replanContexts[1]?.database.incidents.length, 1);
  assert.equal(result.answer, "Incident opened after reviewing active alerts.");
  assert.equal(result.metrics.llCalls, 5);
  assert.equal(result.metrics.promptTokenUsage?.source, "estimated");
  assert.deepEqual(
    Object.keys(result.metrics.contextBreakdown ?? {}).sort(),
    ["currentRequest", "history", "operational", "system"],
  );
  assert.deepEqual(
    result.trace.map((event) => event.type),
    [
      "plan",
      "action",
      "observation",
      "critique",
      "plan",
      "action",
      "observation",
      "critique",
      "answer",
    ],
  );
});

test("Plan-and-Execute includes structured conversation history in its prompt", async () => {
  let receivedInput = "";
  const strategy = createPlanAndExecuteStrategy({
    store: new MemoryOperationsStore(),
    planner: async ({ input }) => {
      receivedInput = input;
      return { steps: [] };
    },
    executor: async () => {
      throw new Error("Executor should not run for an empty plan");
    },
    replanner: async () => {
      throw new Error("Replanner should not run for an empty plan");
    },
  });

  const result = await strategy.run({
    prompt: "Current request",
    maxIterations: 2,
    history: [
      { role: "user", content: "Earlier question" },
      { role: "assistant", content: "Earlier answer" },
    ],
  });

  assert.equal(
    receivedInput,
    "Conversation history:\nUser: Earlier question\nAssistant: Earlier answer\n\nCurrent user message:\nCurrent request",
  );
  assert.equal(result.answer, "No additional operational steps are required.");
});

test("Plan-and-Execute merges a pruning batch into planner context", async () => {
  let receivedInput = "";
  const strategy = createPlanAndExecuteStrategy({
    store: new MemoryOperationsStore(),
    summarizer: async ({ previousSummary, messages }) => {
      assert.equal(previousSummary, "Incidente aberto no checkout.");
      assert.equal(messages.length, 8);
      return {
        summary: "Decisão: acompanhar checkout. Pendente: revisar p99.",
        summarizedThroughMessageId: 8,
        summaryTokens: estimateTokens("Decisão: acompanhar checkout. Pendente: revisar p99."),
      };
    },
    planner: async ({ input }) => {
      receivedInput = input;
      return { steps: [] };
    },
    executor: async () => {
      throw new Error("Executor should not run for an empty plan");
    },
    replanner: async () => {
      throw new Error("Replanner should not run for an empty plan");
    },
  });

  const result = await strategy.run({
    prompt: "Como seguir?",
    maxIterations: 2,
    history: [{ role: "user", content: "Mensagem recente" }],
    summaryContext: {
      previousSummary: "Incidente aberto no checkout.",
      messages: Array.from({ length: 8 }, (_, index) => ({
        id: index + 1,
        role: index % 2 === 0 ? "user" : "assistant",
        content: `mensagem-${index + 1}`,
        createdAt: new Date("2026-12-22T12:00:00.000Z"),
      })),
    },
  });

  assert.match(receivedInput, /Decisão: acompanhar checkout/);
  assert.match(receivedInput, /Mensagem recente/);
  assert.equal(result.summaryUpdate?.summarizedThroughMessageId, 8);
  assert.equal(result.answer, "No additional operational steps are required.");
});

test("Plan-and-Execute injects recalled user facts into its composed prompt", async () => {
  let receivedInput = "";
  const options = Object.assign(
    {
      store: new MemoryOperationsStore(),
      planner: async ({ input }: { input: string }) => {
        receivedInput = input;
        return { steps: [] };
      },
      executor: async () => ({ tool: "list_alerts", args: { status: "all" } }),
      replanner: async () => ({ decision: "finish", steps: [], answer: "Done" }),
    },
    {
      memoryStore: {
        async recall(userId: string, query: string) {
          assert.equal(userId, "operator-1");
          assert.equal(query, "When can I release?");
          return [{
            id: "00000000-0000-4000-8000-000000000022",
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
  const strategy = createPlanAndExecuteStrategy(options);
  const input = Object.assign(
    { prompt: "When can I release?", maxIterations: 1 },
    { userId: "operator-1" },
  );

  await strategy.run(input);

  assert.match(receivedInput, /Orion releases happen on Tuesdays/);
  assert.match(receivedInput, /When can I release\?/);
});

test("Plan-and-Execute allows forget_preference only with a validated userId", async () => {
  const vector = new Float32Array(384);
  vector[0] = 1;
  const { MemoryStore } = await import("../memory/memory-store.js");
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => new Float32Array(vector),
  );
  await memoryStore.remember("operator-1", "Prefere respostas concisas");

  const strategy = createPlanAndExecuteStrategy({
    store: new MemoryOperationsStore(),
    memoryStore,
    planner: async () => ({ steps: ["Esquecer preferência"] }),
    executor: async () => ({
      tool: "forget_preference",
      args: { preference: "respostas concisas" },
    }),
    replanner: async () => ({
      decision: "finish",
      steps: [],
      answer: "Preferência removida.",
    }),
  });

  const result = await strategy.run({
    prompt: "Esqueça minha preferência por respostas concisas",
    maxIterations: 2,
    userId: "operator-1",
  });

  assert.equal(result.answer, "Preferência removida.");
  assert.deepEqual(await memoryStore.list("operator-1"), []);

  await assert.rejects(
    strategy.run({
      prompt: "Esqueça minha preferência por respostas concisas",
      maxIterations: 2,
    }),
  );
});

test("runs no more than eight steps when replans keep expanding the plan", async () => {
  let executions = 0;
  let replans = 0;
  const strategy = createPlanAndExecuteStrategy({
    store: new MemoryOperationsStore(),
    planner: async () => ({ steps: ["Check the current alerts"] }),
    executor: async ({ step }) => {
      executions += 1;
      return {
        tool: "list_alerts",
        args: { status: "firing" },
        summary: step,
      };
    },
    replanner: async ({ done }) => {
      replans += 1;
      assert.equal(done.length, replans);
      return {
        decision: "adjust",
        steps: Array.from({ length: 12 }, (_, index) => `Follow-up ${index + 1}`),
        answer: "",
      };
    },
  });

  const result = await strategy.run({
    prompt: "Review all alerts",
    maxIterations: 20,
  });
  const planEvents = result.trace.filter((event) => event.type === "plan");

  assert.equal(executions, 8);
  assert.equal(replans, 8);
  assert.equal(result.metrics.llCalls, 17);
  assert.ok(
    planEvents.every((event) => event.type !== "plan" || event.steps.length <= 8),
  );
  assert.equal(result.trace.filter((event) => event.type === "action").length, 8);
  assert.match(result.answer, /8-step limit/i);
});

test("keeps the existing plan when the replanner chooses continue", async () => {
  const executionPlan: string[] = [];
  const strategy = createPlanAndExecuteStrategy({
    store: new MemoryOperationsStore(),
    planner: async () => ({
      steps: ["First step", "Second step"],
    }),
    executor: async ({ step }) => {
      executionPlan.push(step);
      return {
        tool: "list_alerts",
        args: { status: "firing" },
        summary: step,
      };
    },
    replanner: async ({ plan }) => ({
      decision: plan.length === 1 ? "continue" : "finish",
      steps: [],
      answer: plan.length === 1 ? "" : "No additional work is required.",
    }),
  });

  const result = await strategy.run({
    prompt: "Check two items",
    maxIterations: 8,
  });

  assert.equal(executionPlan.length, 2);
  assert.deepEqual(executionPlan, ["First step", "Second step"]);
  assert.equal(result.answer, "No additional work is required.");
});

test("Plan-and-Execute dispatches provider status offline without changing store data", async () => {
  const store = new MemoryOperationsStore();
  const beforeServices = await store.listServices();
  const beforeAlerts = await store.listAlerts("all");
  const beforeIncidents = await store.listIncidents("all");
  let fetchedUrl = "";

  const strategy = createPlanAndExecuteStrategy({
    store,
    fetch: async (input) => {
      fetchedUrl = String(input);
      return Response.json({
        status: { indicator: "major", description: "Major service outage" },
      });
    },
    planner: async () => ({ steps: ["Check Cloudflare status"] }),
    executor: async () => ({
      tool: "check_provider_status",
      args: { provider: "cloudflare" },
    }),
    replanner: async () => ({
      decision: "finish",
      steps: [],
      answer: "Cloudflare status is degraded.",
    }),
  });

  const result = await strategy.run({ prompt: "Check Cloudflare status", maxIterations: 3 });

  assert.equal(fetchedUrl, "https://www.cloudflarestatus.com/api/v2/status.json");
  assert.deepEqual(await store.listServices(), beforeServices);
  assert.deepEqual(await store.listAlerts("all"), beforeAlerts);
  assert.deepEqual(await store.listIncidents("all"), beforeIncidents);
  assert.equal(result.trace[1]?.type, "action");
  assert.equal(result.trace[1]?.tool, "check_provider_status");
  assert.equal(result.trace[2]?.type, "observation");
  if (result.trace[2]?.type === "observation") {
    assert.equal(result.trace[2].result, "major: Major service outage");
  }
});
