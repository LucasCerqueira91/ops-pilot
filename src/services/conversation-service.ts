import { z } from "zod";
import {
  ConversationMessageInputSchema,
  type ConversationMessage,
  type ConversationMessageInput,
} from "../models/conversation.js";
import type { ConversationStore } from "../store/conversation-store.js";

const ConversationIdSchema = z.string().trim().min(1);
const MessageLimitSchema = z.number().int().positive();

export class ConversationService {
  constructor(private readonly store: ConversationStore) {}

  async createNewConversation(): Promise<string> {
    return this.store.createConversation();
  }

  async appendMessage(
    conversationId: string,
    message: ConversationMessageInput,
  ): Promise<void> {
    const id = ConversationIdSchema.parse(conversationId);
    const parsedMessage = ConversationMessageInputSchema.parse(message);
    await this.store.appendMessage(id, parsedMessage);
  }

  async getLastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]> {
    const id = ConversationIdSchema.parse(conversationId);
    const parsedLimit = MessageLimitSchema.parse(limit);
    return this.store.getLastMessages(id, parsedLimit);
  }
}
