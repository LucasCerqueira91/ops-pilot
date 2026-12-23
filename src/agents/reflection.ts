import { performance } from "node:perf_hooks";
import { z } from "zod";
import { createModel } from "./model.js";
import type { ReasoningStrategy, StrategyInput, StrategyResult } from "./strategy.js";
import { contentToText, sanitizeTraceText, sanitizeTraceValue } from "./trace.js";

const ReflectionOptionsSchema = z
  .object({ maxReflections: z.number().int().nonnegative().default(2) })
  .strict();

const ReflectionCritiqueSchema = z
  .object({
    approved: z.boolean(),
    feedback: z.string().trim().min(1),
  })
  .strict();

export type ReflectionCritique = z.infer<typeof ReflectionCritiqueSchema>;

export interface ReflectionOptions {
  maxReflections?: number;
  modelFactory?: typeof createModel;
  critic?: (prompt: string, answer: string, trace: unknown) => Promise<unknown>;
  regenerate?: (prompt: string, feedback: string, answer: string, trace: unknown) => Promise<unknown>;
}

export function withReflection(
  strategy: ReasoningStrategy,
  options: ReflectionOptions = {},
): ReasoningStrategy {
  const parsed = ReflectionOptionsSchema.parse({
    maxReflections: options.maxReflections ?? 2,
  });
  const maxReflections = parsed.maxReflections;
  const modelFactory = options.modelFactory ?? createModel;

  return {
    name:
      strategy.name === "react" || strategy.name === "plan-and-execute"
        ? (`reflect:${strategy.name}` as StrategyName)
        : strategy.name,
    async run(input: StrategyInput): Promise<StrategyResult> {
      const started = performance.now();
      const base = await strategy.run(input);
      let answer = base.answer.trim()
        ? sanitizeTraceText(base.answer)
        : "";
      if (!answer) {
        throw new Error("OpenRouter returned an empty response. Check the configured model and provider status.");
      }

      const model = options.critic || options.regenerate ? undefined : modelFactory();
      let llCalls = base.metrics.llCalls;
      let reflectionsUsed = 0;
      let critique = null as ReflectionCritique | null;

      do {
        const observedTrace = sanitizeTraceValue(base.trace);
        let rawCritique: unknown;
        if (options.critic) {
          rawCritique = await options.critic(input.prompt, answer, observedTrace);
        } else {
          if (!model) throw new Error("Reflection model is unavailable");
          const structured = model.withStructuredOutput(ReflectionCritiqueSchema);
          rawCritique = await structured.invoke([
            ["system", "Você é um crítico operacional. Avalie a resposta final exclusivamente contra o pedido e o trace observável. Não use ferramentas, não invente fatos e não execute ações. Responda com approved e feedback. Se aprovado, feedback deve confirmar os critérios atendidos."],
            ["user", `Pedido: ${input.prompt}\nResposta: ${answer}\nTrace observável: ${JSON.stringify(observedTrace)}`],
          ]);
        }
        llCalls += 1;

        try {
          critique = ReflectionCritiqueSchema.parse(rawCritique);
        } catch (error) {
          throw new Error(
            `Invalid reflection critique output: ${error instanceof Error ? error.message : String(error)}`,
          );
        }

        base.trace.push({
          type: "critique",
          summary: critique.approved
            ? "A resposta foi aprovada pela crítica."
            : critique.feedback,
          approved: critique.approved,
          feedback: sanitizeTraceText(critique.feedback),
        });

        if (critique.approved) break;
        if (reflectionsUsed >= maxReflections) break;

        let rawRegeneration: unknown;
        if (options.regenerate) {
          rawRegeneration = await options.regenerate(
            input.prompt,
            critique.feedback,
            answer,
            observedTrace,
          );
        } else {
          if (!model) throw new Error("Reflection model is unavailable");
          const result = await model.invoke([
            ["system", "Regenerar a resposta final usando somente o pedido, a resposta anterior, o feedback e as observações do trace. Não use ferramentas, não invente dados nem altere o estado operacional."],
            ["user", `Pedido: ${input.prompt}\nResposta anterior: ${answer}\nFeedback: ${critique.feedback}\nTrace observável: ${JSON.stringify(observedTrace)}\nRetorne apenas a resposta final."`],
          ]);
          rawRegeneration = contentToText(result.content);
        }
        llCalls += 1;

        const regenerated = typeof rawRegeneration === "string"
          ? rawRegeneration.trim()
          : "";
        if (!regenerated) {
          throw new Error("Reflection returned an empty response.");
        }
        answer = sanitizeTraceText(regenerated);
        reflectionsUsed += 1;
      } while (!critique?.approved);

      return {
        answer,
        trace: base.trace,
        ...(base.summaryUpdate ? { summaryUpdate: base.summaryUpdate } : {}),
        metrics: {
          llCalls,
          latencyMs: Math.max(0, performance.now() - started),
          recalledMemories: base.metrics.recalledMemories,
          promptTokenUsage: base.metrics.promptTokenUsage,
          contextBreakdown: base.metrics.contextBreakdown,
        },
      };
    },
  };
}

import type { StrategyName } from "./strategy.js";
