import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmbeddingService,
  type FeatureExtractionPipeline,
} from "./embeddings.js";

function extractorReturning(vector: Float32Array): FeatureExtractionPipeline {
  return async (_text, options) => {
    assert.deepEqual(options, { pooling: "mean", normalize: true });
    return { dims: [1, vector.length], data: vector };
  };
}

test("embedding service loads lazily once and shares initialization", async () => {
  let loads = 0;
  const embed = createEmbeddingService(async () => {
    loads += 1;
    return extractorReturning(new Float32Array(384).fill(0).map((_, index) =>
      index === 0 ? 1 : 0,
    ));
  });

  assert.equal(loads, 0);
  const [first, second] = await Promise.all([embed("first"), embed("second")]);

  assert.equal(loads, 1);
  assert.equal(first.length, 384);
  assert.deepEqual(second, first);
});

test("embedding service surfaces loader failures and retries initialization", async () => {
  const failure = new Error("model could not be loaded");
  let loads = 0;
  const embed = createEmbeddingService(async () => {
    loads += 1;
    if (loads === 1) throw failure;
    return extractorReturning(new Float32Array(384).fill(0).map((_, index) =>
      index === 0 ? 1 : 0,
    ));
  });

  await assert.rejects(embed("first attempt"), failure);
  assert.equal((await embed("retry")).length, 384);
  assert.equal(loads, 2);
});

test("embedding service rejects invalid model dimensions and non-finite output", async () => {
  const wrongDimensions = createEmbeddingService(async () =>
    async () => ({ dims: [1, 383], data: new Float32Array(383) }),
  );
  const nonFinite = createEmbeddingService(async () =>
    async () => ({
      dims: [1, 384],
      data: new Float32Array(384).fill(Number.NaN),
    }),
  );

  await assert.rejects(wrongDimensions("query"), /384/);
  await assert.rejects(nonFinite("query"), /finite/);
});
