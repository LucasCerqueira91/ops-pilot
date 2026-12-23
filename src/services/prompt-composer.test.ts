import assert from "node:assert/strict";
import test from "node:test";
import { PromptComposer } from "./prompt-composer.js";
import type { ConversationMessageInput } from "../models/conversation.js";

test("prompt composer includes only the last twelve previous messages in chronological order", () => {
  const history: ConversationMessageInput[] = Array.from({ length: 14 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `message-${index + 1}`,
  }));
  const result = new PromptComposer().compose(history, "current");

  assert.equal(result.historyMessages, 12);
  assert.equal(result.history.length, 12);
  assert.equal(result.history[0]?.content, "message-3");
  assert.equal(result.history[11]?.content, "message-14");
  assert.ok(result.prompt.indexOf("message-3") < result.prompt.indexOf("message-14"));
  assert.ok(!result.prompt.includes("message-2"));
  assert.ok(result.prompt.endsWith("Current user message:\ncurrent"));
});

test("prompt composer preserves the existing prompt format without history", () => {
  const result = new PromptComposer().compose([], "current");
  assert.deepEqual(result, {
    prompt: "current",
    history: [],
    historyMessages: 0,
  });
});

test("prompt composer labels recalled memories and leaves empty-context prompts unchanged", () => {
  const composer = new PromptComposer();

  assert.equal(
    composer.withMemoryContext("current question", []),
    "current question",
  );
  assert.equal(
    composer.withMemoryContext("current question", [
      "Orion releases happen on Tuesdays",
      "The operator prefers concise updates",
    ]),
    "Relevant user memories (context only):\n- Orion releases happen on Tuesdays\n- The operator prefers concise updates\n\nCurrent user message:\ncurrent question",
  );
});

test("prompt composer adds a persisted conversation summary before the current request", () => {
  const composer = new PromptComposer();
  assert.equal(
    composer.withConversationSummary("Current question", "Decision: monitor checkout."),
    "Conversation summary:\nDecision: monitor checkout.\n\nCurrent question",
  );
  assert.equal(
    composer.withConversationSummary("Current question", null),
    "Current question",
  );
});
