import { randomUUID } from "node:crypto";
import {
  MemoryFactSchema,
  MemoryIdSchema,
  MemorySchema,
  MemoryUserIdSchema,
  MEMORY_DUPLICATE_SCORE_THRESHOLD,
  isMemoryDuplicateAtThreshold,
  RememberMemoryInputSchema,
  memoryDotProduct,
  type Memory,
} from "../models/memory.js";
import type { MemoryRepository } from "../store/memory-repository.js";
import { embedText, type EmbedText } from "./embeddings.js";

const RECALL_SCORE_THRESHOLD = 0.3;
const MAX_RECALL_RESULTS = 3;

export interface RecalledMemory extends Memory {
  score: number;
}

export class MemoryStore {
  constructor(
    private readonly repository: MemoryRepository,
    private readonly embed: EmbedText = embedText,
  ) {}

  async remember(userId: string, fact: string): Promise<boolean> {
    const input = RememberMemoryInputSchema.parse({ userId, fact });
    const memory = MemorySchema.parse({
      id: randomUUID(),
      ...input,
      embedding: await this.embed(input.fact),
      createdAt: new Date(),
    });
    return this.repository.insertMemoryIfNotDuplicate(
      memory,
      MEMORY_DUPLICATE_SCORE_THRESHOLD,
    );
  }

  async recall(
    userId: string,
    query: string,
    k = MAX_RECALL_RESULTS,
  ): Promise<RecalledMemory[]> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    const parsedQuery = MemoryFactSchema.parse(query);
    if (!Number.isInteger(k) || k < 1) {
      throw new RangeError("Memory recall limit must be a positive integer");
    }

    const queryEmbedding = await this.embed(parsedQuery);
    const memories = await this.repository.listMemories(parsedUserId);
    return memories
      .map((memory) => ({
        ...memory,
        score: memoryDotProduct(queryEmbedding, memory.embedding),
      }))
      .filter((memory) => isMemoryRelevantScore(memory.score))
      .sort((left, right) => right.score - left.score)
      .slice(0, Math.min(k, MAX_RECALL_RESULTS));
  }

  async list(userId: string): Promise<Memory[]> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    return this.repository.listMemories(parsedUserId);
  }

  async forget(userId: string, id: string): Promise<void> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    const parsedId = MemoryIdSchema.parse(id);
    await this.repository.deleteMemory(parsedUserId, parsedId);
  }
}

export function isMemoryDuplicateScore(score: number): boolean {
  return isMemoryDuplicateAtThreshold(score, MEMORY_DUPLICATE_SCORE_THRESHOLD);
}

export function isMemoryRelevantScore(score: number): boolean {
  return score >= RECALL_SCORE_THRESHOLD;
}
