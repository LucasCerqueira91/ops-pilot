import assert from "node:assert/strict";
import test from "node:test";
import { MemoryOperationsStore } from "../store/memory-store.js";
import { MemoryStore } from "../memory/memory-store.js";
import {
  ForgetPreferenceInputSchema,
  createForgetPreferenceTool,
} from "./memory-tools.js";

function unitVector(dimension: number): Float32Array {
  const vector = new Float32Array(384);
  vector[dimension] = 1;
  return vector;
}

test("ForgetPreferenceInputSchema enforces strict { preference } without userId or id", () => {
  assert.deepEqual(
    ForgetPreferenceInputSchema.parse({
      preference: "  respostas concisas  ",
    }),
    {
      preference: "respostas concisas",
    },
  );

  assert.throws(() =>
    ForgetPreferenceInputSchema.parse({
      preference: "   ",
    }),
  );

  assert.throws(() =>
    ForgetPreferenceInputSchema.parse({
      preference: "respostas concisas",
      userId: "operator-1",
    }),
  );

  assert.throws(() =>
    ForgetPreferenceInputSchema.parse({
      preference: "respostas concisas",
      id: "00000000-0000-4000-8000-000000000001",
    }),
  );
});

test("forget_preference removes only a unique match for the current user and keeps other memories intact", async () => {
  const vectors = new Map<string, Float32Array>([
    ["Prefere respostas concisas em português", unitVector(0)],
    ["Usa fuso horário BRT", unitVector(1)],
    ["respostas concisas", unitVector(0)],
    ["algo inexistente", unitVector(2)],
  ]);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async (text) => new Float32Array(vectors.get(text) ?? unitVector(3)),
  );
  await memoryStore.remember("operator-1", "Prefere respostas concisas em português");
  await memoryStore.remember("operator-1", "Usa fuso horário BRT");

  const forgetTool = createForgetPreferenceTool(memoryStore, "operator-1");
  const removed = JSON.parse(
    await forgetTool.invoke({ preference: "respostas concisas" }),
  );
  assert.equal(removed.outcome, "removed");
  assert.deepEqual(
    (await memoryStore.list("operator-1")).map(({ fact }) => fact),
    ["Usa fuso horário BRT"],
  );

  const missing = JSON.parse(
    await forgetTool.invoke({ preference: "algo inexistente" }),
  );
  assert.equal(missing.outcome, "not_found");
  assert.equal((await memoryStore.list("operator-1")).length, 1);
});

test("forget_preference does not mutate memory on ambiguous or batch requests", async () => {
  const shared = unitVector(0);
  const similar = new Float32Array(384);
  similar[0] = 0.8;
  similar[1] = 0.6;

  const vectors = new Map<string, Float32Array>([
    ["Prefere respostas concisas", shared],
    ["Prefere respostas em tópicos", similar],
    ["respostas", shared],
    ["todas as minhas preferências", shared],
  ]);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async (text) => new Float32Array(vectors.get(text) ?? unitVector(5)),
  );
  await memoryStore.remember("operator-1", "Prefere respostas concisas");
  await memoryStore.remember("operator-1", "Prefere respostas em tópicos");

  const forgetTool = createForgetPreferenceTool(memoryStore, "operator-1");
  const ambiguous = JSON.parse(
    await forgetTool.invoke({ preference: "respostas" }),
  );
  assert.equal(ambiguous.outcome, "ambiguous");
  assert.equal((await memoryStore.list("operator-1")).length, 2);

  const batch = JSON.parse(
    await forgetTool.invoke({ preference: "todas as minhas preferências" }),
  );
  assert.equal(batch.outcome, "ambiguous");
  assert.equal((await memoryStore.list("operator-1")).length, 2);
});

test("forget_preference isolates users and does not disclose foreign preferences", async () => {
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => unitVector(0),
  );
  await memoryStore.remember("operator-2", "Prefere alertas por e-mail");

  const forgetTool = createForgetPreferenceTool(memoryStore, "operator-1");
  const result = JSON.parse(
    await forgetTool.invoke({ preference: "alertas por e-mail" }),
  );

  assert.equal(result.outcome, "not_found");
  assert.doesNotMatch(JSON.stringify(result), /operator-2|e-mail/);
  assert.deepEqual(
    (await memoryStore.list("operator-2")).map(({ fact }) => fact),
    ["Prefere alertas por e-mail"],
  );
});
