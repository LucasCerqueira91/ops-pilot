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
    first.close();

    const second = new SqliteConversationStore(path);
    try {
      assert.deepEqual(
        (await second.getLastMessages(conversationId, 12)).map((message) => message.content),
        ["Saved"],
      );
    } finally {
      second.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
