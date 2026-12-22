import assert from "node:assert/strict";
import test from "node:test";
import { MemoryOperationsStore } from "../store/memory-store.js";
import { MemoryStore } from "./memory-store.js";

function unitVector(score: number, residualDimension = 1): Float32Array {
  const vector = new Float32Array(384);
  vector[0] = score;
  vector[residualDimension] = Math.sqrt(1 - score * score);
  return vector;
}

test("memory recall ranks same-user facts by dot product and returns at most three", async () => {
  const vectors = new Map<string, Float32Array>([
    ["query", unitVector(1)],
    ["best fact", unitVector(0.95, 1)],
    ["next fact", unitVector(0.8, 2)],
    ["third fact", unitVector(0.6, 3)],
    ["fourth fact", unitVector(0.5, 4)],
    ["unrelated fact", unitVector(0.29, 5)],
    ["other user's secret", unitVector(0.99, 6)],
  ]);
  const repository = new MemoryOperationsStore();
  const memoryStore = new MemoryStore(repository, async (text) => {
    const vector = vectors.get(text);
    if (!vector) throw new Error(`Unexpected embedding input: ${text}`);
    return new Float32Array(vector);
  });

  for (const fact of [
    "best fact",
    "next fact",
    "third fact",
    "fourth fact",
    "unrelated fact",
  ]) {
    await memoryStore.remember("operator-1", fact);
  }
  await memoryStore.remember("operator-2", "other user's secret");

  const recalled = await memoryStore.recall("operator-1", "query", 10);

  assert.deepEqual(
    recalled.map(({ fact }) => fact),
    ["best fact", "next fact", "third fact"],
  );
  assert.ok(recalled[0]!.score > recalled[1]!.score);
  assert.ok(recalled.every(({ score }) => score >= 0.3));
});

test("memory recall includes the inclusive 0.3 boundary and filters lower scores", async () => {
  const vectors = new Map<string, Float32Array>([
    ["query", unitVector(1)],
    ["boundary fact", unitVector(0.3)],
    ["below boundary fact", unitVector(0.29)],
  ]);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async (text) => {
      const vector = vectors.get(text);
      if (!vector) throw new Error(`Unexpected embedding input: ${text}`);
      return new Float32Array(vector);
    },
  );
  await memoryStore.remember("operator-1", "boundary fact");
  await memoryStore.remember("operator-1", "below boundary fact");

  const recalled = await memoryStore.recall("operator-1", "query");

  assert.deepEqual(recalled.map(({ fact }) => fact), ["boundary fact"]);
});

test("memory recall uses a single-user collection and rejects invalid result limits", async () => {
  const vector = unitVector(1);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => new Float32Array(vector),
  );
  await memoryStore.remember("operator-1", "private fact");

  assert.deepEqual(await memoryStore.recall("operator-2", "query"), []);
  await assert.rejects(memoryStore.recall("operator-1", "query", 0));
});

test("memory duplicate and relevance comparators respect strict and inclusive boundaries", async () => {
  const { isMemoryDuplicateScore, isMemoryRelevantScore } = await import(
    "./memory-store.js"
  );

  assert.equal(isMemoryDuplicateScore(0.92), false);
  assert.equal(isMemoryDuplicateScore(0.9201), true);
  assert.equal(isMemoryRelevantScore(0.3), true);
  assert.equal(isMemoryRelevantScore(0.2999), false);
});

test("memory remember deduplicates only above 0.92 for the same user", async () => {
  const vectors = new Map<string, Float32Array>([
    ["query", unitVector(1)],
    ["original", unitVector(1)],
    ["near duplicate", unitVector(0.9201)],
    ["boundary duplicate", unitVector(0.92)],
    ["other user's duplicate", unitVector(0.99)],
  ]);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async (text) => {
      const vector = vectors.get(text);
      if (!vector) throw new Error(`Unexpected embedding input: ${text}`);
      return new Float32Array(vector);
    },
  );
  assert.equal(await memoryStore.remember("operator-1", "original"), true);
  assert.equal(await memoryStore.remember("operator-1", "near duplicate"), false);
  assert.equal(await memoryStore.remember("operator-1", "boundary duplicate"), true);
  assert.equal(await memoryStore.remember("operator-2", "other user's duplicate"), true);

  const recalled = await memoryStore.recall("operator-1", "query");
  assert.deepEqual(
    recalled.map(({ fact }) => fact),
    ["original", "boundary duplicate"],
  );
  assert.deepEqual(
    (await memoryStore.recall("operator-2", "query")).map(({ fact }) => fact),
    ["other user's duplicate"],
  );
});

test("memory forget removes only the owner's record and is non-disclosing", async () => {
  const vector = unitVector(1);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => new Float32Array(vector),
  );
  await memoryStore.remember("operator-1", "Owned fact");
  await memoryStore.remember("operator-2", "Foreign fact");
  const owned = (await memoryStore.recall("operator-1", "query"))[0]!;
  const foreign = (await memoryStore.recall("operator-2", "query"))[0]!;

  await memoryStore.forget("operator-1", owned.id);
  await memoryStore.forget("operator-1", owned.id);
  await memoryStore.forget("operator-1", foreign.id);

  assert.deepEqual(await memoryStore.recall("operator-1", "query"), []);
  assert.equal((await memoryStore.recall("operator-2", "query"))[0]?.id, foreign.id);
});

test("memory list returns only the requested user's records", async () => {
  const vector = unitVector(1);
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => new Float32Array(vector),
  );
  await memoryStore.remember("operator-1", "Prefere respostas curtas");
  await memoryStore.remember("operator-2", "Segredo de outro usuário");

  const operatorOneMemories = await memoryStore.list("operator-1");
  const operatorTwoMemories = await memoryStore.list("operator-2");

  assert.deepEqual(
    operatorOneMemories.map(({ fact }) => fact),
    ["Prefere respostas curtas"],
  );
  assert.deepEqual(
    operatorTwoMemories.map(({ fact }) => fact),
    ["Segredo de outro usuário"],
  );
  await assert.rejects(memoryStore.list("   "));
});

