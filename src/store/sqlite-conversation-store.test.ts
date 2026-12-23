import assert from "node:assert/strict";
import test from "node:test";
import { SqliteConversationStore } from "./sqlite-conversation-store.js";
import { ConversationNotFoundError } from "../services/domain-errors.js";

test("SQLite conversation store creates conversations and preserves ordered messages", async () => {
  let id = 0;
  const store = new SqliteConversationStore(":memory:", {
    createId: () => `conversation-${++id}`,
    clock: () => new Date("2026-12-21T12:00:00.000Z"),
  });

  try {
    const conversationId = await store.createConversation();
    assert.equal(conversationId, "conversation-1");
    assert.deepEqual(await store.getLastMessages(conversationId, 12), []);

    await store.appendMessage(conversationId, { role: "user", content: "First" });
    await store.appendMessage(conversationId, { role: "assistant", content: "Second" });
    await store.appendMessage(conversationId, { role: "user", content: "Third" });

    assert.deepEqual(
      (await store.getLastMessages(conversationId, 2)).map((message) => [message.role, message.content]),
      [
        ["assistant", "Second"],
        ["user", "Third"],
      ],
    );
    assert.equal((await store.getLastMessages(conversationId, 12))[0]?.content, "First");
  } finally {
    store.close();
  }
});

test("SQLite conversation store rejects missing conversations and invalid messages", async () => {
  const store = new SqliteConversationStore(":memory:");
  try {
    await assert.rejects(
      store.getLastMessages("missing", 12),
      ConversationNotFoundError,
    );
    await assert.rejects(
      store.appendMessage("missing", { role: "user", content: "Hello" }),
      ConversationNotFoundError,
    );

    const conversationId = await store.createConversation();
    await assert.rejects(
      store.appendMessage(conversationId, { role: "user", content: " " }),
    );
    assert.deepEqual(await store.getLastMessages(conversationId, 12), []);
  } finally {
    store.close();
  }
});

test("SQLite conversation store persists conversations across connections", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = await mkdtemp(join(tmpdir(), "ops-pilot-conversations-"));
  const path = join(directory, "conversations.db");
  let conversationId = "";

  try {
    const first = new SqliteConversationStore(path, { createId: () => "persistent-conversation" });
    conversationId = await first.createConversation();
    await first.appendMessage(conversationId, { role: "assistant", content: "Saved" });
    await first.saveSummary({
      conversationId,
      summary: "Decisão preservada.",
      summarizedThroughMessageId: 1,
    });
    first.close();

    const second = new SqliteConversationStore(path);
    try {
      assert.deepEqual(
        (await second.getLastMessages(conversationId, 12)).map((message) => message.content),
        ["Saved"],
      );
      assert.equal((await second.getSummary(conversationId))?.summary, "Decisão preservada.");
      assert.equal(
        (await second.getSummary(conversationId))?.summarizedThroughMessageId,
        1,
      );
    } finally {
      second.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite persists summary and selects exactly eight eligible messages", async () => {
  const store = new SqliteConversationStore(":memory:", {
    clock: () => new Date("2026-12-22T12:00:00.000Z"),
  });
  try {
    const conversationId = await store.createConversation();
    for (let index = 1; index <= 18; index += 1) {
      await store.appendMessage(conversationId, {
        role: index % 2 === 1 ? "user" : "assistant",
        content: `message-${index}`,
      });
    }

    const eligible = await store.getEligibleMessages(conversationId, 0, 8, 8);
    assert.deepEqual(
      eligible.map(({ id, content }) => [id, content]),
      Array.from({ length: 8 }, (_, index) => [index + 1, `message-${index + 1}`]),
    );
    await store.saveSummary({
      conversationId,
      summary: "Decisões e pendências preservadas.",
      summarizedThroughMessageId: eligible[7]!.id,
    });
    assert.deepEqual(await store.getSummary(conversationId), {
      conversationId,
      summary: "Decisões e pendências preservadas.",
      summarizedThroughMessageId: 8,
      updatedAt: new Date("2026-12-22T12:00:00.000Z"),
    });
    assert.throws(() =>
      store.database
        .prepare(
          `INSERT INTO conversation_summaries
             (conversation_id, summary, summarized_through_message_id, updated_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(
          conversationId,
          "x".repeat(601),
          8,
          "2026-12-22T12:00:00.000Z",
        ),
    );

    const belowNextThreshold = await store.getEligibleMessages(
      conversationId,
      8,
      8,
      8,
    );
    assert.deepEqual(
      belowNextThreshold.map(({ id }) => id),
      [9, 10],
    );
    for (let index = 19; index <= 24; index += 1) {
      await store.appendMessage(conversationId, {
        role: index % 2 === 1 ? "user" : "assistant",
        content: `message-${index}`,
      });
    }
    const nextEligible = await store.getEligibleMessages(
      conversationId,
      8,
      8,
      8,
    );
    assert.deepEqual(
      nextEligible.map(({ id }) => id),
      [9, 10, 11, 12, 13, 14, 15, 16],
    );

    store.database
      .prepare("DELETE FROM conversations WHERE id = ?")
      .run(conversationId);
    assert.equal(
      store.database
        .prepare("SELECT conversation_id FROM conversation_summaries")
        .all().length,
      0,
    );
  } finally {
    store.close();
  }
});
