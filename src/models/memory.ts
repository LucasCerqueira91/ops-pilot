import { z } from "zod";

export const MEMORY_VECTOR_DIMENSION = 384;
export const MEMORY_DUPLICATE_SCORE_THRESHOLD = 0.92;

export const MemoryIdSchema = z.string().uuid();
export const MemoryUserIdSchema = z.string().trim().min(1);
export const MemoryFactSchema = z.string().trim().min(1);

export const MemoryVectorSchema = z.custom<Float32Array>(
  (value): value is Float32Array =>
    value instanceof Float32Array &&
    value.length === MEMORY_VECTOR_DIMENSION &&
    value.every(Number.isFinite),
  "Embedding must be a finite 384-value Float32Array",
);

export const MemorySchema = z
  .object({
    id: MemoryIdSchema,
    userId: MemoryUserIdSchema,
    fact: MemoryFactSchema,
    embedding: MemoryVectorSchema,
    createdAt: z.date(),
  })
  .strict();

export function encodeMemoryVector(vector: Float32Array): Uint8Array {
  const parsed = MemoryVectorSchema.parse(vector);
  const bytes = new Uint8Array(
    MEMORY_VECTOR_DIMENSION * Float32Array.BYTES_PER_ELEMENT,
  );
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < MEMORY_VECTOR_DIMENSION; index += 1) {
    view.setFloat32(index * Float32Array.BYTES_PER_ELEMENT, parsed[index]!, true);
  }
  return bytes;
}

export function decodeMemoryVector(bytes: Uint8Array): Float32Array {
  const expectedByteLength =
    MEMORY_VECTOR_DIMENSION * Float32Array.BYTES_PER_ELEMENT;
  if (bytes.byteLength !== expectedByteLength) {
    throw new TypeError(
      `Memory embedding BLOB must contain exactly ${expectedByteLength} bytes`,
    );
  }

  const vector = new Float32Array(MEMORY_VECTOR_DIMENSION);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < MEMORY_VECTOR_DIMENSION; index += 1) {
    vector[index] = view.getFloat32(
      index * Float32Array.BYTES_PER_ELEMENT,
      true,
    );
  }
  return MemoryVectorSchema.parse(vector);
}

export const RememberMemoryInputSchema = z
  .object({
    userId: MemoryUserIdSchema,
    fact: MemoryFactSchema,
  })
  .strict();

export type Memory = z.infer<typeof MemorySchema>;
export type RememberMemoryInput = z.infer<typeof RememberMemoryInputSchema>;

export function memoryDotProduct(
  left: Float32Array,
  right: Float32Array,
): number {
  const parsedLeft = MemoryVectorSchema.parse(left);
  const parsedRight = MemoryVectorSchema.parse(right);
  return parsedLeft.reduce(
    (sum, value, index) => sum + value * parsedRight[index]!,
    0,
  );
}

export function isMemoryDuplicateAtThreshold(
  score: number,
  threshold: number,
): boolean {
  // Float32 storage can round the decimal threshold upward by one representable step.
  return score > Math.fround(threshold);
}
