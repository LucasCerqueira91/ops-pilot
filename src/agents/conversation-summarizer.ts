import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { z } from "zod";
import { estimateTokens } from "../context/tokens.js";
import {
  ConversationMessageRecordSchema,
  SummaryUpdateCandidateSchema,
  type ConversationMessageRecord,
  type SummaryUpdateCandidate,
} from "../models/conversation.js";
import { createModel } from "./model.js";
import { contentToText, sanitizeTraceText } from "./trace.js";

export const SUMMARIZER_PROMPT =
  "Comprima o trecho de conversa a seguir em no máximo 150 tokens, preservando obrigatoriamente: decisões tomadas, fatos estabelecidos (nomes, datas, prazos, preferências), incidentes abertos ou resolvidos e pendências abertas. Descarte cumprimentos e conversa social. Se houver um resumo anterior, incorpore-o. Responda somente com o resumo, em tópicos telegráficos.";

export interface SummarizationInput {
  previousSummary: string | null;
  messages: ConversationMessageRecord[];
}

export type SummaryGenerator = (
  input: SummarizationInput,
) => Promise<unknown>;

export type ConversationSummarizer = (
  input: SummarizationInput,
) => Promise<SummaryUpdateCandidate | null>;

const SummarizationInputSchema = z
  .object({
    previousSummary: z.string().nullable(),
    messages: z.array(ConversationMessageRecordSchema),
  })
  .strict();

const SummaryOutputSchema = z.string().trim().min(1);

const SummarizationState = Annotation.Root({
  input: Annotation<SummarizationInput>(),
  update: Annotation<SummaryUpdateCandidate | null>(),
});

function createDefaultGenerator(): SummaryGenerator {
  return async ({ previousSummary, messages }) => {
    const model = createModel();
    const transcript = messages
      .map(({ role, content }) =>
        `${role === "user" ? "Operador" : "OpsPilot"}: ${content}`,
      )
      .join("\n");
    const result = await model.invoke([
      ["system", SUMMARIZER_PROMPT],
      [
        "human",
        `Resumo anterior:\n${previousSummary ?? "(nenhum)"}\n\nNovo trecho:\n${transcript}`,
      ],
    ]);
    return contentToText(result.content);
  };
}

export function createConversationSummarizer(options: {
  generate?: SummaryGenerator;
  onFailure?: (error: unknown) => void;
} = {}): ConversationSummarizer {
  const generate = options.generate ?? createDefaultGenerator();
  const onFailure =
    options.onFailure ??
    ((error: unknown) => {
      console.error(
        "Conversation summarization failed",
        error instanceof Error ? error.name : "UnknownError",
      );
    });

  const graph = new StateGraph(SummarizationState)
    .addNode("summarize", async ({ input }) => {
      try {
        const rawSummary = await generate(input);
        const summary = sanitizeTraceText(SummaryOutputSchema.parse(rawSummary));
        const throughMessage = input.messages.at(-1);
        if (!throughMessage) return { update: null };
        return {
          update: SummaryUpdateCandidateSchema.parse({
            summary,
            summarizedThroughMessageId: throughMessage.id,
            summaryTokens: estimateTokens(summary),
          }),
        };
      } catch (error) {
        onFailure(error);
        return { update: null };
      }
    })
    .addEdge(START, "summarize")
    .addEdge("summarize", END)
    .compile();

  return async (input) => {
    const parsed = SummarizationInputSchema.parse(input);
    if (parsed.messages.length < 8) return null;
    if (parsed.messages.length !== 8) {
      throw new RangeError("A summary update requires exactly eight messages");
    }
    const result = await graph.invoke({ input: parsed, update: null });
    return result.update;
  };
}

export async function runConversationSummarizerSafely(
  summarizer: ConversationSummarizer,
  input: SummarizationInput,
): Promise<SummaryUpdateCandidate | null> {
  try {
    return await summarizer(input);
  } catch (error) {
    console.error(
      "Conversation summarization failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return null;
  }
}
