import assert from "node:assert/strict";
import test from "node:test";
import { createStrategyRegistry, UnknownStrategyError } from "./registry.js";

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
