import { z } from "zod";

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
export type Conversation = z.infer<typeof ConversationSchema>;
