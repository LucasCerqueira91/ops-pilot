import assert from "node:assert/strict";
import test from "node:test";
import { SqliteOpsStore } from "../store/sqlite-ops-store.js";
import { embedText } from "./embeddings.js";
import { MemoryStore } from "./memory-store.js";

const enabled = process.env.OPSPILOT_TEST_LOCAL_EMBEDDINGS === "1";

test(
  "local model recalls an English fact without common words",
  { skip: !enabled },
  async () => {
    const repository = new SqliteOpsStore(":memory:");
    try {
      const memoryStore = new MemoryStore(repository, embedText);
      const fact = "Orion releases happen on Tuesdays";
      await memoryStore.remember("operator-1", fact);

      const recalled = await memoryStore.recall(
        "operator-1",
        "What is the scheduled launch day?",
      );

      assert.equal(recalled[0]?.fact, fact);
      assert.ok(recalled[0]!.score >= 0.3);
    } finally {
      repository.close();
    }
  },
);
