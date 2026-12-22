import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import { createChatApp } from "./chat.js";
import type { StrategyRegistry } from "../agents/registry.js";
import { ConversationService } from "../services/conversation-service.js";
import { FakeConversationStore } from "../store/fake-conversation-store.js";

function registryFor(answer: string, llCalls = 2): StrategyRegistry {
  return {
    resolve() {
      return {
        name: "react",
        run: async () => ({
          answer,
          trace: [{ type: "answer", content: answer }],
          metrics: { llCalls, latencyMs: 5 },
        }),
      };
    },
  };
}

function appFor(registry: StrategyRegistry, timeoutMs?: number) {
  const store = new FakeConversationStore();
  const conversations = new ConversationService(store);
  return {
    app: createChatApp({ registry, conversations, timeoutMs }),
    conversations,
  };
}

test("POST /chat succeeds with defaults and exposes llmCalls compatibility", async () => {
  const { app, conversations } = appFor(registryFor("Incident opened", 3));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "open incident for catalog", userId: "operator-1" }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.answer, "Incident opened");
    assert.equal(body.metrics.llCalls, 3);
    assert.equal(body.metrics.llmCalls, 3);
    assert.equal(body.metrics.historyMessages, 0);
    assert.ok(typeof body.conversationId === "string");
    assert.deepEqual(
      (await conversations.getLastMessages(body.conversationId, 12)).map((message) => [
        message.role,
        message.content,
      ]),
      [
        ["user", "open incident for catalog"],
        ["assistant", "Incident opened"],
      ],
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat rejects invalid body with Zod issues", async () => {
  const { app } = appFor(registryFor("unused"));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "", userId: "operator-1", reflect: "yes", extra: true }),
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error, "INVALID_BODY");
    assert.ok(Array.isArray(body.issues));
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat returns 422 for unknown strategy", async () => {
  const { app } = appFor({
    resolve() {
      throw new Error("Unknown strategy: missing");
    },
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "test", userId: "operator-1", strategy: "missing" }),
    });
    assert.equal(response.status, 422);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat returns 504 on timeout", async () => {
  const { app } = appFor({
    resolve() {
      return {
        name: "react",
        run: async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          return {
            answer: "late",
            trace: [],
            metrics: { llCalls: 1, latencyMs: 100 },
          };
        },
      };
    },
  }, 10);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "wait", userId: "operator-1" }),
    });
    const body = await response.json();

    assert.equal(response.status, 504);
    assert.equal(body.error, "GATEWAY_TIMEOUT");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat continues a conversation with at most twelve prior messages", async () => {
  let receivedPrompt = "";
  let receivedHistory: { role: string; content: string }[] = [];
  const registry: StrategyRegistry = {
    resolve() {
      return {
        name: "react",
        run: async ({ prompt, history = [] }) => {
          receivedPrompt = prompt;
          receivedHistory = history;
          return {
            answer: "Continued",
            trace: [],
            metrics: { llCalls: 1, latencyMs: 1 },
          };
        },
      };
    },
  };
  const { app, conversations } = appFor(registry);
  const conversationId = await conversations.createNewConversation();
  for (let index = 1; index <= 14; index += 1) {
    await conversations.appendMessage(conversationId, {
      role: index % 2 === 1 ? "user" : "assistant",
      content: `prior-${index}`,
    });
  }
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "current", userId: "operator-1", conversationId }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.conversationId, conversationId);
    assert.equal(body.metrics.historyMessages, 12);
    assert.equal(receivedPrompt, "current");
    assert.equal(receivedHistory.length, 12);
    assert.equal(receivedHistory[0]?.content, "prior-3");
    assert.equal(receivedHistory[11]?.content, "prior-14");
    assert.deepEqual(
      (await conversations.getLastMessages(conversationId, 2)).map((message) => [
        message.role,
        message.content,
      ]),
      [
        ["user", "current"],
        ["assistant", "Continued"],
      ],
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat returns 404 for an unknown conversation", async () => {
  const { app } = appFor(registryFor("unused"));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "continue", userId: "operator-1", conversationId: "missing" }),
    });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, "CONVERSATION_NOT_FOUND");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat rejects an invalid conversation identifier", async () => {
  const { app } = appFor(registryFor("unused"));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "continue", userId: "operator-1", conversationId: " " }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "INVALID_BODY");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat rejects a missing or blank userId before strategy execution", async () => {
  let executions = 0;
  const { app } = appFor({
    resolve() {
      return {
        name: "react",
        run: async () => {
          executions += 1;
          return {
            answer: "unused",
            trace: [],
            metrics: { llCalls: 1, latencyMs: 1 },
          };
        },
      };
    },
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    for (const body of [
      { message: "missing identity" },
      { message: "blank identity", userId: " " },
    ]) {
      const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error, "INVALID_BODY");
    }
    assert.equal(executions, 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat forwards the validated userId to the strategy", async () => {
  let receivedUserId: string | undefined;
  const registry: StrategyRegistry = {
    resolve() {
      return {
        name: "react",
        run: async (input) => {
          if ("userId" in input && typeof input.userId === "string") {
            receivedUserId = input.userId;
          }
          return {
            answer: "Remembered context used",
            trace: [],
            metrics: { llCalls: 1, latencyMs: 1 },
          };
        },
      };
    },
  };
  const { app } = appFor(registry);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Use my context", userId: "operator-42" }),
    });

    assert.equal(response.status, 200);
    assert.equal(receivedUserId, "operator-42");
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), [
      "answer",
      "conversationId",
      "metrics",
      "trace",
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat exposes the recalled memory count from the strategy metrics", async () => {
  const registry: StrategyRegistry = {
    resolve() {
      return {
        name: "react",
        run: async () => ({
          answer: "Memory used",
          trace: [],
          metrics: { llCalls: 1, latencyMs: 1, recalledMemories: 2 },
        }),
      };
    },
  };
  const { app } = appFor(registry);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Use my memories", userId: "operator-42" }),
    });

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.metrics.recalledMemories, 2);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});