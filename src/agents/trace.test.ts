import assert from "node:assert/strict";
import test from "node:test";
import { SummarizeTraceEventSchema } from "./trace.js";

test("summarize trace events validate the cursor and estimated token range", () => {
  assert.deepEqual(
    SummarizeTraceEventSchema.parse({
      type: "summarize",
      throughMessageId: 8,
      summaryTokens: 150,
    }),
    {
      type: "summarize",
      throughMessageId: 8,
      summaryTokens: 150,
    },
  );
  for (const invalid of [
    { type: "summarize", throughMessageId: 0, summaryTokens: 1 },
    { type: "summarize", throughMessageId: 8, summaryTokens: 151 },
    { type: "summarize", throughMessageId: 8, summaryTokens: 1, extra: true },
  ]) {
    assert.equal(SummarizeTraceEventSchema.safeParse(invalid).success, false);
  }
});
