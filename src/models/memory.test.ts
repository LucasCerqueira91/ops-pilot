import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeMemoryVector,
  encodeMemoryVector,
  MemorySchema,
} from "./memory.js";

const validMemory = {
  id: "00000000-0000-4000-8000-000000000001",
  userId: "operator-1",
  fact: "Maintenance happens on Tuesdays",
  embedding: new Float32Array(384).fill(0.1),
  createdAt: new Date("2026-12-21T12:00:00.000Z"),
};

test("memory schema trims user and fact and accepts a 384-value float vector", () => {
  const parsed = MemorySchema.parse({
    ...validMemory,
    userId: " operator-1 ",
    fact: " Maintenance happens on Tuesdays ",
  });

  assert.equal(parsed.userId, "operator-1");
  assert.equal(parsed.fact, "Maintenance happens on Tuesdays");
  assert.equal(parsed.embedding.length, 384);
});

test("memory schema rejects empty identity, fact, malformed vector, and invalid ID", () => {
  assert.throws(() => MemorySchema.parse({ ...validMemory, userId: " " }));
  assert.throws(() => MemorySchema.parse({ ...validMemory, fact: " " }));
  assert.throws(() =>
    MemorySchema.parse({ ...validMemory, embedding: new Float32Array(383) }),
  );
  assert.throws(() =>
    MemorySchema.parse({
      ...validMemory,
      embedding: new Float32Array(384).fill(Number.NaN),
    }),
  );
  assert.throws(() => MemorySchema.parse({ ...validMemory, id: "not-a-uuid" }));
});

test("memory vector encoding round-trips fixed-width little-endian Float32 values", () => {
  const vector = new Float32Array(384);
  vector[0] = 0.125;
  vector[1] = -0.5;

  const encoded = encodeMemoryVector(vector);
  const decoded = decodeMemoryVector(encoded);

  assert.equal(encoded.byteLength, 1536);
  assert.deepEqual(decoded, vector);
  assert.throws(() => decodeMemoryVector(new Uint8Array(4)));
});
