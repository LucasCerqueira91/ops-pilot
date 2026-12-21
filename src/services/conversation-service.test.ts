import assert from "node:assert/strict";
import test from "node:test";
import { ConversationService } from "./conversation-service.js";
import { FakeConversationStore } from "../store/fake-conversation-store.js";
import { ConversationNotFoundError } from "./domain-errors.js";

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
