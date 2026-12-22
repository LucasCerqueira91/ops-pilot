import type { Memory } from "../models/memory.js";

export interface MemoryRepository {
  insertMemory(memory: Memory): Promise<void>;
  insertMemoryIfNotDuplicate(
    memory: Memory,
    duplicateThreshold: number,
  ): Promise<boolean>;
  listMemories(userId: string): Promise<Memory[]>;
  deleteMemory(userId: string, id: string): Promise<void>;
}
