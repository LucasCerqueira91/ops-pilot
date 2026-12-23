import type { TraceEvent } from "./trace.js";
import type {
  ConversationMessageInput,
  ConversationSummaryContext,
  SummaryUpdateCandidate,
} from "../models/conversation.js";
import type { ContextBreakdown, PromptTokenUsage } from "../context/tokens.js";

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
  summaryContext?: ConversationSummaryContext;
}

export interface StrategyResult {
  answer: string;
  trace: TraceEvent[];
  summaryUpdate?: SummaryUpdateCandidate;
  metrics: {
    llCalls: number;
    latencyMs: number;
    recalledMemories?: number;
    promptTokenUsage?: PromptTokenUsage;
    contextBreakdown?: ContextBreakdown;
  };
}

export interface ReasoningStrategy {
  name: StrategyName;
  run(input: StrategyInput): Promise<StrategyResult>;
}
