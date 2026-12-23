import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateContextBreakdown,
  estimateTokens,
  extractRealPromptTokens,
  normalizePromptTokenUsage,
} from "./tokens.js";

test("estimateTokens uses chars per 4 and rounds partial groups up", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abc"), 1);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
});

test("extractRealPromptTokens recognizes LangChain and provider usage shapes", () => {
  assert.equal(
    extractRealPromptTokens({
      llmOutput: { usage: { prompt_tokens: 37 } },
    }),
    37,
  );
  assert.equal(
    extractRealPromptTokens({
      llmOutput: { tokenUsage: { promptTokens: 41 } },
    }),
    41,
  );
  assert.equal(
    extractRealPromptTokens({
      generations: [[{ message: { usage_metadata: { input_tokens: 53 } } }]],
    }),
    53,
  );
  assert.equal(extractRealPromptTokens({ malformed: true }), null);
});

test("normalizes real usage and estimated fallback safely", () => {
  assert.deepEqual(normalizePromptTokenUsage(null, "123"), {
    value: 1,
    source: "estimated",
  });
  assert.deepEqual(normalizePromptTokenUsage(123, "fallback"), {
    value: 123,
    source: "real",
  });
  assert.deepEqual(normalizePromptTokenUsage(-1, "abcd"), {
    value: 1,
    source: "estimated",
  });
});

test("estimateContextBreakdown returns one estimated value per source", () => {
  const breakdown = estimateContextBreakdown({
    system: "system",
    history: "",
    currentRequest: "abcd",
    operational: "memory memory",
  });
  assert.deepEqual(breakdown, {
    system: 2,
    history: 0,
    currentRequest: 1,
    operational: 4,
  });
  assert.ok(Object.values(breakdown).every((value) => value >= 0));
});
