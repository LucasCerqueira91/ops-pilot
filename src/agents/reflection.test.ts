import assert from "node:assert/strict";
import test from "node:test";
import { estimateTokens } from "../context/tokens.js";
import { withReflection } from "./reflection.js";
import type { ReasoningStrategy } from "./strategy.js";

function baseStrategy(answer = "The checkout alert is firing."): ReasoningStrategy {
  return {
    name: "react",
    async run() {
      return {
        answer,
        trace: [
          {
            type: "observation",
            tool: "list_alerts",
            result: '[{"id":"alert-001","service":"checkout","severity":"critical","title":"Checkout unavailable"}]',
          },
          { type: "answer", content: answer },
        ],
        metrics: { llCalls: 3, latencyMs: 10 },
      };
    },
  };
}

test("withReflection approves without regeneration", async () => {
  let critiques = 0;
  let regenerations = 0;
  const strategy = withReflection(baseStrategy(), {
    critic: async () => {
      critiques += 1;
      return { approved: true, feedback: "The answer is supported by the observed alert." };
    },
    regenerate: async () => {
      regenerations += 1;
      return "unused";
    },
  });

  const result = await strategy.run({ prompt: "Check checkout", maxIterations: 5 });

  assert.equal(critiques, 1);
  assert.equal(regenerations, 0);
  assert.equal(result.answer, "The checkout alert is firing.");
  assert.equal(result.metrics.llCalls, 4);
  assert.equal(result.trace.at(-1)?.type, "critique");
  assert.ok(result.trace.find((event) => event.type === "critique" && event.approved));
});

test("withReflection preserves a persisted-summary candidate from the base strategy", async () => {
  const base = baseStrategy();
  const runBase = base.run.bind(base);
  const summaryUpdate = {
    summary: "Decision",
    summarizedThroughMessageId: 8,
    summaryTokens: estimateTokens("Decision"),
  };
  base.run = async (input) => ({
    ...await runBase(input),
    summaryUpdate,
  });
  const strategy = withReflection(base, {
    critic: async () => ({ approved: true, feedback: "Supported." }),
  });

  const result = await strategy.run({
    prompt: "Check checkout",
    maxIterations: 5,
  });

  assert.deepEqual(result.summaryUpdate, summaryUpdate);
});

test("withReflection regenerates with feedback and stops on approval", async () => {
  let criticCount = 0;
  const strategy = withReflection(baseStrategy("Initial incomplete answer."), {
    critic: async () => {
      criticCount += 1;
      return criticCount === 1
        ? { approved: false, feedback: "Include the alert identifier and service." }
        : { approved: true, feedback: "The regenerated answer includes the evidence." };
    },
    regenerate: async (_input, feedback) => {
      assert.match(feedback, /alert identifier/);
      return "[alert-001] checkout | critical | Checkout unavailable";
    },
  });

  const result = await strategy.run({ prompt: "Describe the checkout alert", maxIterations: 5 });

  assert.equal(criticCount, 2);
  assert.equal(result.answer, "[alert-001] checkout | critical | Checkout unavailable");
  assert.equal(result.metrics.llCalls, 6);
  assert.equal(result.trace.filter((event) => event.type === "critique").length, 2);
});

test("withReflection never exceeds maxReflections", async () => {
  let regenerations = 0;
  const strategy = withReflection(baseStrategy("Base answer"), {
    maxReflections: 2,
    critic: async () => ({ approved: false, feedback: "Add more evidence." }),
    regenerate: async () => {
      regenerations += 1;
      return `Regenerated answer ${regenerations}`;
    },
  });

  const result = await strategy.run({ prompt: "Verify alerts", maxIterations: 5 });

  assert.equal(regenerations, 2);
  assert.equal(result.answer, "Regenerated answer 2");
  assert.equal(result.metrics.llCalls, 8);
  assert.equal(result.trace.filter((event) => event.type === "critique").length, 3);
});

test("withReflection validates options and regenerated answers", async () => {
  for (const maxReflections of [-1, 1.5, Number.NaN]) {
    assert.throws(
      () => withReflection(baseStrategy(), { maxReflections, critic: async () => ({ approved: true, feedback: "OK" }) }),
      /maxReflections/,
    );
  }

  const strategy = withReflection(baseStrategy(), {
    critic: async () => ({ approved: false, feedback: "Try again." }),
    regenerate: async () => "   ",
  });

  await assert.rejects(
    strategy.run({ prompt: "Check alerts", maxIterations: 5 }),
    /empty response/i,
  );
});
