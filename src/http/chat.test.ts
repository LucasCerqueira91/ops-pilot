import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import { createChatApp } from "./chat.js";
import type { StrategyRegistry } from "../agents/registry.js";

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

test("POST /chat succeeds with defaults and exposes llmCalls compatibility", async () => {
  const app = createChatApp({ registry: registryFor("Incident opened", 3) });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "open incident for catalog" }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.answer, "Incident opened");
    assert.equal(body.metrics.llCalls, 3);
    assert.equal(body.metrics.llmCalls, 3);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat rejects invalid body with Zod issues", async () => {
  const app = createChatApp({ registry: registryFor("unused") });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "", reflect: "yes", extra: true }),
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
  const app = createChatApp({
    registry: {
      resolve() {
        throw new Error("Unknown strategy: missing");
      },
    },
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "test", strategy: "missing" }),
    });
    assert.equal(response.status, 422);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("POST /chat returns 504 on timeout", async () => {
  const app = createChatApp({
    timeoutMs: 10,
    registry: {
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
    },
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "wait" }),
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
