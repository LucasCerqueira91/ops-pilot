import type { TraceEvent } from "./trace.js";
import type { ConversationMessageInput } from "../models/conversation.js";

export const BaseStrategyNameSchema = ["react", "plan-and-execute"] as const;
export const StrategyNameSchema = [
  ...BaseStrategyNameSchema,
  "reflect:react",
  "reflect:plan-and-execute",
] as const;
export type StrategyName = (typeof StrategyNameSchema)[number];

export interface StrategyInput {
  prompt: string;
  maxIterations: number;
  history?: ConversationMessageInput[];
  userId?: string;
}

export interface StrategyResult {
  answer: string;
  trace: TraceEvent[];
  metrics: {
    llCalls: number;
    latencyMs: number;
    recalledMemories?: number;
  };
}

export interface ReasoningStrategy {
  name: StrategyName;
  run(input: StrategyInput): Promise<StrategyResult>;
}
