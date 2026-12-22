import { createChatApp } from "./http/chat.js";
import { createStrategyRegistry, type StrategyRegistry } from "./agents/registry.js";
import { createReactStrategy } from "./agents/react.js";
import { createPlanAndExecuteStrategy } from "./agents/plan-and-execute.js";
import { withLearningReflector } from "./agents/learning-reflector.js";
import { SqliteOpsStore } from "./store/sqlite-ops-store.js";
import { SqliteConversationStore } from "./store/sqlite-conversation-store.js";
import { ConversationService } from "./services/conversation-service.js";
import { MemoryStore } from "./memory/memory-store.js";
import { z } from "zod";

const PORT = z.coerce.number().int().positive().default(3000).parse(process.env.PORT);

async function main(): Promise<void> {
  const store = await SqliteOpsStore.open();
  const conversations = new SqliteConversationStore(store.database);
  const memories = new MemoryStore(store);
  const baseRegistry = createStrategyRegistry({
    react: () => createReactStrategy({ store, memoryStore: memories }),
    "plan-and-execute": () => createPlanAndExecuteStrategy({ store, memoryStore: memories }),
  });
  const registry: StrategyRegistry = {
    resolve(name: string, reflect = false) {
      return withLearningReflector(baseRegistry.resolve(name, reflect), {
        memoryStore: memories,
      });
    },
  };
  const app = createChatApp({
    registry,
    conversations: new ConversationService(conversations),
  });
  app.listen(PORT, () => {
    console.log(`OpsPilot listening on http://localhost:${PORT}`);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
