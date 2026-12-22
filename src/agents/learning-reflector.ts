import { z } from "zod";
import { MemoryUserIdSchema } from "../models/memory.js";
import type { MemoryStore } from "../memory/memory-store.js";
import {
  isEligibleLearningCandidate,
  shouldAttemptLearningExtraction,
} from "../memory/learning-policy.js";
import { createModel } from "./model.js";
import type {
  ReasoningStrategy,
  StrategyInput,
  StrategyResult,
} from "./strategy.js";

export const LEARNING_EXTRACTOR_PROMPT =
  "Avalie SOMENTE a última mensagem do usuário. Determine se ela declara uma preferência estável ou fato durável útil em conversas futuras. Nunca extraia pedidos pontuais, instruções de uma única execução, estado temporário de alerta/incidente, senhas, tokens, chaves privadas ou outras credenciais. Responda apenas com { hasLearning, fact }. Se não houver aprendizado durável, retorne hasLearning: false e fact: \"\". Se houver, retorne hasLearning: true e exatamente um único fato conciso em fact.";

export const LearningDecisionSchema = z
  .object({
    hasLearning: z.boolean(),
    fact: z.string(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const trimmed = value.fact.trim();
    if (value.hasLearning && trimmed.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fact"],
        message: "fact must be non-empty when hasLearning is true",
      });
    }
    if (!value.hasLearning && trimmed.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fact"],
        message: "fact must be empty when hasLearning is false",
      });
    }
  })
  .transform((value) => ({
    hasLearning: value.hasLearning,
    fact: value.hasLearning ? value.fact.trim() : "",
  }));

export type LearningDecision = z.infer<typeof LearningDecisionSchema>;

export type LearningErrorCategory =
  | "extraction_failed"
  | "invalid_decision"
  | "persistence_failed";

export interface LearningReflectorOptions {
  memoryStore: Pick<MemoryStore, "remember">;
  modelFactory?: typeof createModel;
  extractor?: (latestUserMessage: string) => Promise<unknown>;
  onError?: (category: LearningErrorCategory) => void;
}

const defaultErrorReporter = (category: LearningErrorCategory): void => {
  console.error(`[learning-reflector] ${category}`);
};

export function withLearningReflector(
  strategy: ReasoningStrategy,
  options: LearningReflectorOptions,
): ReasoningStrategy {
  const modelFactory = options.modelFactory ?? createModel;
  const onError = options.onError ?? defaultErrorReporter;

  return {
    name: strategy.name,
    async run(input: StrategyInput): Promise<StrategyResult> {
      const result = await strategy.run(input);
      const parsedUserId = MemoryUserIdSchema.safeParse(input.userId);
      const latestUserMessage =
        typeof input.prompt === "string" ? input.prompt.trim() : "";

      if (
        parsedUserId.success &&
        shouldAttemptLearningExtraction(latestUserMessage)
      ) {
        void runLearningTask({
          userId: parsedUserId.data,
          latestUserMessage,
          memoryStore: options.memoryStore,
          modelFactory,
          extractor: options.extractor,
          onError,
        });
      }

      return result;
    },
  };
}

async function runLearningTask(params: {
  userId: string;
  latestUserMessage: string;
  memoryStore: Pick<MemoryStore, "remember">;
  modelFactory: typeof createModel;
  extractor?: (latestUserMessage: string) => Promise<unknown>;
  onError: (category: LearningErrorCategory) => void;
}): Promise<void> {
  let rawDecision: unknown;
  try {
    if (params.extractor) {
      rawDecision = await params.extractor(params.latestUserMessage);
    } else {
      const model = params.modelFactory();
      const structured = model.withStructuredOutput(LearningDecisionSchema);
      rawDecision = await structured.invoke([
        ["system", LEARNING_EXTRACTOR_PROMPT],
        ["human", params.latestUserMessage],
      ]);
    }
  } catch {
    params.onError("extraction_failed");
    return;
  }

  const parsed = LearningDecisionSchema.safeParse(rawDecision);
  if (!parsed.success) {
    params.onError("invalid_decision");
    return;
  }

  if (!parsed.data.hasLearning) {
    return;
  }

  if (!isEligibleLearningCandidate(parsed.data.fact)) {
    return;
  }

  try {
    await params.memoryStore.remember(params.userId, parsed.data.fact);
  } catch {
    params.onError("persistence_failed");
  }
}
