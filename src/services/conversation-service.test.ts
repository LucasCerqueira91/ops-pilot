import assert from "node:assert/strict";
import test from "node:test";
import { ConversationService } from "./conversation-service.js";
import { FakeConversationStore } from "../store/fake-conversation-store.js";
import { ConversationNotFoundError } from "./domain-errors.js";
import { estimateTokens } from "../context/tokens.js";

test("conversation service creates, appends, and retrieves recent messages", async () => {
  const service = new ConversationService(new FakeConversationStore());
  const conversationId = await service.createNewConversation();

  await service.appendMessage(conversationId, { role: "user", content: "Hello" });
  await service.appendMessage(conversationId, { role: "assistant", content: "Hi" });

  assert.deepEqual(
    (await service.getLastMessages(conversationId, 12)).map((message) => message.content),
    ["Hello", "Hi"],
  );
});

test("conversation service reports unknown conversations", async () => {
  const service = new ConversationService(new FakeConversationStore());
  await assert.rejects(
    service.getLastMessages("missing", 12),
    ConversationNotFoundError,
  );
});

test("pruning waits until eight messages are outside the latest-eight window", async () => {
  const store = new FakeConversationStore();
  const service = new ConversationService(store);
  const conversationId = await service.createNewConversation();

  for (let index = 1; index <= 15; index += 1) {
    await service.appendMessage(conversationId, {
      role: index % 2 === 1 ? "user" : "assistant",
      content: `message-${index}`,
    });
  }

  const context = await service.preparePruningContext(conversationId);
  assert.equal(context.recentMessages.length, 8);
  assert.deepEqual(context.recentMessages[0]?.content, "message-8");
  assert.deepEqual(context.eligibleMessages, []);
  assert.equal(context.summary, null);
});

test("pruning selects exactly the oldest eight eligible messages without advancing the cursor", async () => {
  const store = new FakeConversationStore();
  const service = new ConversationService(store);
  const conversationId = await service.createNewConversation();

  for (let index = 1; index <= 18; index += 1) {
    await service.appendMessage(conversationId, {
      role: index % 2 === 1 ? "user" : "assistant",
      content: `message-${index}`,
    });
  }

  const context = await service.preparePruningContext(conversationId);
  assert.equal(context.recentMessages.length, 8);
  assert.deepEqual(
    context.recentMessages.map(({ content }) => content),
    Array.from({ length: 8 }, (_, index) => `message-${index + 11}`),
  );
  assert.deepEqual(
    context.eligibleMessages.map(({ id, content }) => [id, content]),
    Array.from({ length: 8 }, (_, index) => [index + 1, `message-${index + 1}`]),
  );

  const retry = await service.preparePruningContext(conversationId);
  assert.deepEqual(
    retry.eligibleMessages.map(({ id }) => id),
    context.eligibleMessages.map(({ id }) => id),
  );
});

test("pruning merges each new batch with the prior summary and persists each cursor once", async () => {
  const store = new FakeConversationStore();
  const service = new ConversationService(store);
  const conversationId = await service.createNewConversation();
  for (let index = 1; index <= 18; index += 1) {
    await service.appendMessage(conversationId, {
      role: index % 2 === 1 ? "user" : "assistant",
      content: `message-${index}`,
    });
  }

  const calls: { previousSummary: string | null; ids: number[] }[] = [];
  const fakeSummarizer = async (
    previousSummary: string | null,
    ids: number[],
  ) => {
    calls.push({ previousSummary, ids });
    const summary =
      previousSummary === null
        ? "Decisão: observar checkout."
        : `${previousSummary} Pendente: revisar p99.`;
    const update = {
      summary,
      summarizedThroughMessageId: ids.at(-1)!,
    };
    return {
      update,
      persisted: await service.persistSummaryUpdate(conversationId, update),
    };
  };

  const firstContext = await service.preparePruningContext(conversationId);
  assert.equal(
    await service.persistSummaryUpdate(conversationId, {
      summary: "Decisão prematura.",
      summarizedThroughMessageId: 7,
    }),
    false,
  );
  const first = await fakeSummarizer(
    firstContext.summary?.summary ?? null,
    firstContext.eligibleMessages.map(({ id }) => id),
  );
  assert.equal(first.persisted, true);
  assert.equal(
    await service.persistSummaryUpdate(conversationId, first.update),
    false,
  );

  for (let index = 19; index <= 24; index += 1) {
    await service.appendMessage(conversationId, {
      role: index % 2 === 1 ? "user" : "assistant",
      content: `message-${index}`,
    });
  }
  const secondContext = await service.preparePruningContext(conversationId);
  const second = await fakeSummarizer(
    secondContext.summary?.summary ?? null,
    secondContext.eligibleMessages.map(({ id }) => id),
  );

  assert.equal(second.persisted, true);
  assert.deepEqual(calls, [
    { previousSummary: null, ids: [1, 2, 3, 4, 5, 6, 7, 8] },
    {
      previousSummary: "Decisão: observar checkout.",
      ids: [9, 10, 11, 12, 13, 14, 15, 16],
    },
  ]);
  assert.match(second.update.summary, /Decisão: observar checkout/);
  assert.equal(estimateTokens(second.update.summary) <= 150, true);
  assert.equal(
    (await service.preparePruningContext(conversationId)).summary
      ?.summarizedThroughMessageId,
    16,
  );
});
