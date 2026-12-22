import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { MemoryUserIdSchema } from "../models/memory.js";
import type { MemoryStore } from "../memory/memory-store.js";

export const ForgetPreferenceInputSchema = z
  .object({
    preference: z
      .string()
      .trim()
      .min(1)
      .describe("Descrição da preferência do usuário atual que deve ser esquecida."),
  })
  .strict();

export type ForgetPreferenceInput = z.infer<typeof ForgetPreferenceInputSchema>;

export type ForgetPreferenceOutcome = "removed" | "not_found" | "ambiguous";

const BATCH_PREFERENCE_PATTERN =
  /\b(?:todas?|todos?|tudo|all|everything|várias?|varias?|múltiplas?|multiplas?)\b/i;

export function createForgetPreferenceTool(
  memoryStore: Pick<MemoryStore, "recall" | "forget">,
  userId: string,
) {
  const parsedUserId = MemoryUserIdSchema.parse(userId);

  return tool(
    async ({ preference }) => {
      const parsed = ForgetPreferenceInputSchema.parse({ preference });
      if (BATCH_PREFERENCE_PATTERN.test(parsed.preference)) {
        return JSON.stringify({
          outcome: "ambiguous" satisfies ForgetPreferenceOutcome,
          message:
            "Pedido amplo ou em lote detectado. Especifique uma única preferência para esquecer.",
        });
      }

      const candidates = await memoryStore.recall(
        parsedUserId,
        parsed.preference,
      );

      if (candidates.length === 0) {
        return JSON.stringify({
          outcome: "not_found" satisfies ForgetPreferenceOutcome,
          message: "Nenhuma preferência correspondente foi encontrada.",
        });
      }

      if (candidates.length > 1) {
        return JSON.stringify({
          outcome: "ambiguous" satisfies ForgetPreferenceOutcome,
          message:
            "Mais de uma preferência corresponde ao pedido. Nenhuma memória foi removida; especifique melhor qual preferência esquecer.",
        });
      }

      await memoryStore.forget(parsedUserId, candidates[0]!.id);
      return JSON.stringify({
        outcome: "removed" satisfies ForgetPreferenceOutcome,
        message: "Preferência removida com sucesso.",
      });
    },
    {
      name: "forget_preference",
      description:
        "Remove uma única preferência aprendida do usuário atual quando solicitado explicitamente. Não aceita userId nem ID arbitrário. Se não houver correspondência ou houver ambiguidade, não remove nada e pede esclarecimento.",
      schema: ForgetPreferenceInputSchema,
    },
  );
}
