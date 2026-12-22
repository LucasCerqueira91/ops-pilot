import assert from "node:assert/strict";
import test from "node:test";
import { createStrategyRegistry, UnknownStrategyError } from "./registry.js";
import { withLearningReflector } from "./learning-reflector.js";
import { withReflection } from "./reflection.js";

const fake = {
  name: "react" as const,
  run: async () => ({
    answer: "fake answer",
    trace: [{ type: "answer" as const, content: "fake answer" }],
    metrics: { llCalls: 1, latencyMs: 1 },
  }),
};

test("registry resolves direct and reflected fake strategies", () => {
  const registry = createStrategyRegistry({ react: () => fake });
  assert.equal(registry.resolve("react", false).name, "react");
  assert.equal(registry.resolve("react", true).name, "reflect:react");
});

test("registry rejects unknown strategies", () => {
  const registry = createStrategyRegistry({ react: () => fake });
  assert.throws(
    () => registry.resolve("unknown"),
    (error) => error instanceof UnknownStrategyError,
  );
});

test("learning wrapper runs once after optional reflection and skips failed strategies", async () => {
  const events: string[] = [];
  const baseRegistry = createStrategyRegistry({
    react: () => ({
      name: "react",
      async run() {
        events.push("base");
        return {
          answer: "draft answer",
          trace: [{ type: "answer", content: "draft answer" }],
          metrics: { llCalls: 1, latencyMs: 1 },
        };
      },
    }),
  });

  const reflected = withReflection(baseRegistry.resolve("react", false), {
    critic: async () => {
      events.push("critic");
      return { approved: true, feedback: "ok" };
    },
  });
  const learned = withLearningReflector(reflected, {
    memoryStore: {
      async remember() {
        events.push("remember");
        return true;
      },
    },
    extractor: async () => {
      events.push("extract");
      return { hasLearning: true, fact: "Prefere respostas curtas" };
    },
  });

  await learned.run({
    prompt: "Prefiro respostas curtas",
    maxIterations: 1,
    userId: "operator-1",
  });
  await new Promise((resolve) => setTimeout(resolve, 25));

  assert.deepEqual(events, ["base", "critic", "extract", "remember"]);

  let extractorCalls = 0;
  const failing = withLearningReflector(
    {
      name: "react",
      async run() {
        throw new Error("strategy failed");
      },
    },
    {
      memoryStore: {
        async remember() {
          return true;
        },
      },
      extractor: async () => {
        extractorCalls += 1;
        return { hasLearning: true, fact: "Nunca" };
      },
    },
  );

  await assert.rejects(
    failing.run({
      prompt: "Prefiro respostas curtas",
      maxIterations: 1,
      userId: "operator-1",
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(extractorCalls, 0);
});

