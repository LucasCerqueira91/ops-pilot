import { createChatApp } from "./http/chat.js";
import { createStrategyRegistry } from "./agents/registry.js";
import { createReactStrategy } from "./agents/react.js";
import { createPlanAndExecuteStrategy } from "./agents/plan-and-execute.js";
import { SqliteOpsStore } from "./store/sqlite-ops-store.js";
import { z } from "zod";

const PORT = z.coerce.number().int().positive().default(3000).parse(process.env.PORT);

async function main(): Promise<void> {
  const store = await SqliteOpsStore.open();
  const registry = createStrategyRegistry({
    react: () => createReactStrategy({ store }),
    "plan-and-execute": () => createPlanAndExecuteStrategy({ store }),
  });
  const app = createChatApp({ registry });
  app.listen(PORT, () => {
    console.log(`OpsPilot listening on http://localhost:${PORT}`);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
