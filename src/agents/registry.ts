import type { ReasoningStrategy, StrategyName } from "./strategy.js";
import { withReflection } from "./reflection.js";

export class UnknownStrategyError extends Error {
  constructor(readonly strategy: string) {
    super(`Unknown strategy: ${strategy}`);
    this.name = "UnknownStrategyError";
  }
}

export type StrategyFactory = () => ReasoningStrategy;

export interface StrategyRegistry {
  resolve(name: string, reflect?: boolean): ReasoningStrategy;
}

export function createStrategyRegistry(
  factories: Partial<Record<StrategyName, StrategyFactory>>,
): StrategyRegistry {
  return {
    resolve(name: string, reflect = false): ReasoningStrategy {
      const factory = factories[name as StrategyName];
      if (!factory) throw new UnknownStrategyError(name);
      const strategy = factory();
      return reflect ? withReflection(strategy) : strategy;
    },
  };
}
