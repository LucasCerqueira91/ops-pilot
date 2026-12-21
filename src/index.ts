import { createChatApp } from "./http/chat.js";
import { createStrategyRegistry } from "./agents/registry.js";
import { createReactStrategy } from "./agents/react.js";
import { createPlanAndExecuteStrategy } from "./agents/plan-and-execute.js";
import { SqliteOpsStore } from "./store/sqlite-ops-store.js";
import { SqliteConversationStore } from "./store/sqlite-conversation-store.js";
import { ConversationService } from "./services/conversation-service.js";
import { z } from "zod";

const PORT = z.coerce.number().int().positive().default(3000).parse(process.env.PORT);

async function main(): Promise<void> {
  const store = await SqliteOpsStore.open();
  const conversations = new SqliteConversationStore(store.database);
  const registry = createStrategyRegistry({
    react: () => createReactStrategy({ store }),
    "plan-and-execute": () => createPlanAndExecuteStrategy({ store }),
  });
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
