import assert from "node:assert/strict";
import test from "node:test";
import {
  createConversationSummarizer,
  type SummarizationInput,
} from "./conversation-summarizer.js";
import type { ConversationMessageRecord } from "../models/conversation.js";

function messages(): ConversationMessageRecord[] {
  return Array.from({ length: 8 }, (_, index) => ({
    id: index + 1,
    role: index % 2 === 0 ? "user" : "assistant",
    content: `message-${index + 1}`,
    createdAt: new Date("2026-12-22T12:00:00.000Z"),
  }));
}

test("conversation summarizer sends prior summary and ordered batch to the fake", async () => {
  let received: SummarizationInput | undefined;
  const summarize = createConversationSummarizer({
    generate: async (input) => {
      received = input;
      return "Decisão: observar checkout. Pendente: revisar p99.";
    },
  });

  const result = await summarize({
    previousSummary: "Checkout apresentou lentidão.",
    messages: messages(),
  });

  assert.equal(received?.previousSummary, "Checkout apresentou lentidão.");
  assert.deepEqual(
    received?.messages.map(({ id }) => id),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.equal(result?.summary, "Decisão: observar checkout. Pendente: revisar p99.");
  assert.equal(result?.summarizedThroughMessageId, 8);
});

test("conversation summarizer rejects empty output and summaries over 150 estimated tokens", async () => {
  const tooLong = "x".repeat(601);
  let failures = 0;
  for (const output of ["  ", tooLong]) {
    const summarize = createConversationSummarizer({
      generate: async () => output,
      onFailure: () => {
        failures += 1;
      },
    });
    assert.equal(
      await summarize({ previousSummary: null, messages: messages() }),
      null,
    );
  }
  assert.equal(failures, 2);
});

test("conversation summarizer does not invoke generator for an incomplete batch", async () => {
  let calls = 0;
  const summarize = createConversationSummarizer({
    generate: async () => {
      calls += 1;
      return "unused";
    },
  });
  assert.equal(
    await summarize({ previousSummary: null, messages: messages().slice(0, 7) }),
    null,
  );
  assert.equal(calls, 0);
});
