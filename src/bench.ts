import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createPlanAndExecuteStrategy } from "./agents/plan-and-execute.js";
import { createReactStrategy } from "./agents/react.js";
import type { StrategyName } from "./agents/strategy.js";
import { withReflection } from "./agents/reflection.js";
import { MemoryOperationsStore } from "./store/memory-store.js";
import { executeArena, type ArenaDependencies } from "./controllers/arena-controller.js";
import { formatTrace } from "./views/trace.js";

export function createBenchDependencies(): ArenaDependencies {
  return {
    createStore: () => new MemoryOperationsStore(),
    createStrategy: (name: StrategyName, store) => {
    if (name === "reflect:react") return withReflection(createReactStrategy({ store }));
    if (name === "reflect:plan-and-execute") return withReflection(createPlanAndExecuteStrategy({ store }));
    return name === "react"
      ? createReactStrategy({ store })
      : createPlanAndExecuteStrategy({ store });
    },
  };
}

export async function runBench(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  const { results } = await executeArena(args, createBenchDependencies());
  for (const { name, result } of results) {
    console.log(`\n=== ${name} (memory store) ===`);
    console.log(`Resposta: ${result.answer}`);
    console.log(`Trace:\n${formatTrace(result.trace)}`);
    console.log(`Métricas: llCalls=${result.metrics.llCalls}, latencyMs=${result.metrics.latencyMs.toFixed(2)}`);
  }
}

const entryPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : undefined;

if (entryPath === import.meta.url) await runBench();