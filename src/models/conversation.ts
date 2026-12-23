import { z } from "zod";
import { estimateTokens } from "../context/tokens.js";

export const ConversationRoleSchema = z.enum(["user", "assistant"]);

export const ConversationMessageInputSchema = z
  .object({
    role: ConversationRoleSchema,
    content: z.string().trim().min(1),
  })
  .strict();

export const ConversationMessageSchema = ConversationMessageInputSchema.extend({
  createdAt: z.date(),
}).strict();

export const ConversationMessageRecordSchema = ConversationMessageSchema.extend({
  id: z.number().int().positive(),
}).strict();

export const ConversationSummaryContextSchema = z
  .object({
    previousSummary: z.string().nullable(),
    messages: z
      .array(ConversationMessageRecordSchema)
      .refine(
        (messages) => messages.length === 0 || messages.length === 8,
        "Summary context must contain zero or exactly eight eligible messages",
      ),
  })
  .strict();

export const SummaryUpdateCandidateSchema = z
  .object({
    summary: z.string().trim().min(1).refine(
      (summary) => estimateTokens(summary) <= 150,
      "Summary must not exceed 150 estimated tokens",
    ),
    summarizedThroughMessageId: z.number().int().positive(),
    summaryTokens: z.number().int().nonnegative().max(150),
  })
  .strict()
  .refine(
    ({ summary, summaryTokens }) => estimateTokens(summary) === summaryTokens,
    "summaryTokens must match the estimated summary token count",
  );

export const ConversationSummarySchema = z
  .object({
    conversationId: z.string().trim().min(1),
    summary: z.string().trim().min(1).refine(
      (summary) => estimateTokens(summary) <= 150,
      "Summary must not exceed 150 estimated tokens",
    ),
    summarizedThroughMessageId: z.number().int().positive(),
    updatedAt: z.date(),
  })
  .strict();

export const ConversationSchema = z
  .object({
    id: z.string().trim().min(1),
    messages: z.array(ConversationMessageSchema),
    createdAt: z.date(),
    updatedAt: z.date(),
  })
  .strict();

export type ConversationMessageInput = z.infer<
  typeof ConversationMessageInputSchema
>;
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;
export type ConversationMessageRecord = z.infer<
  typeof ConversationMessageRecordSchema
>;
export type ConversationSummaryContext = z.infer<
  typeof ConversationSummaryContextSchema
>;
export type SummaryUpdateCandidate = z.infer<
  typeof SummaryUpdateCandidateSchema
>;
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
