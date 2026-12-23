import assert from "node:assert/strict";
import test from "node:test";
import { ConversationSummarySchema } from "./conversation.js";

test("conversation summary validates identity, text, cursor, and update time", () => {
  const summary = ConversationSummarySchema.parse({
    conversationId: "conversation-1",
    summary: "Decisão: manter checkout em observação.",
    summarizedThroughMessageId: 8,
    updatedAt: new Date("2026-12-22T12:00:00.000Z"),
  });

  assert.equal(summary.summarizedThroughMessageId, 8);
});

test("conversation summary rejects empty text, invalid cursor, and over-limit content", () => {
  const base = {
    conversationId: "conversation-1",
    summary: "Resumo",
    summarizedThroughMessageId: 8,
    updatedAt: new Date("2026-12-22T12:00:00.000Z"),
  };

  assert.equal(
    ConversationSummarySchema.safeParse({ ...base, summary: " " }).success,
    false,
  );
  assert.equal(
    ConversationSummarySchema.safeParse({
      ...base,
      summarizedThroughMessageId: 0,
    }).success,
    false,
  );
  assert.equal(
    ConversationSummarySchema.safeParse({
      ...base,
      summary: "x".repeat(601),
    }).success,
    false,
  );
});
