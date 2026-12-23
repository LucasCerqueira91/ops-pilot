import { z } from "zod";
import {
  ConversationMessageInputSchema,
  ConversationSummarySchema,
  type ConversationMessageRecord,
  type ConversationMessage,
  type ConversationMessageInput,
  type ConversationSummary,
} from "../models/conversation.js";
import type { ConversationStore } from "../store/conversation-store.js";
import { estimateTokens } from "../context/tokens.js";

const ConversationIdSchema = z.string().trim().min(1);
const MessageLimitSchema = z.number().int().positive();
const PRUNING_WINDOW_SIZE = 8;

export interface ConversationPruningContext {
  summary: ConversationSummary | null;
  recentMessages: ConversationMessage[];
  eligibleMessages: ConversationMessageRecord[];
}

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

  async preparePruningContext(
    conversationId: string,
  ): Promise<ConversationPruningContext> {
    const id = ConversationIdSchema.parse(conversationId);
    const summary = await this.store.getSummary(id);
    const [recentMessages, eligibleMessages] = await Promise.all([
      this.store.getLastMessages(id, PRUNING_WINDOW_SIZE),
      this.store.getEligibleMessages(
        id,
        summary?.summarizedThroughMessageId ?? 0,
        PRUNING_WINDOW_SIZE,
        PRUNING_WINDOW_SIZE,
      ),
    ]);
    return {
      summary,
      recentMessages,
      eligibleMessages:
        eligibleMessages.length === PRUNING_WINDOW_SIZE
          ? eligibleMessages
          : [],
    };
  }

  async persistSummaryUpdate(
    conversationId: string,
    update: { summary: string; summarizedThroughMessageId: number },
  ): Promise<boolean> {
    const id = ConversationIdSchema.parse(conversationId);
    const validated = ConversationSummarySchema.parse({
      conversationId: id,
      ...update,
      updatedAt: new Date(),
    });
    if (estimateTokens(validated.summary) > 150) return false;
    const currentSummary = await this.store.getSummary(id);
    const eligibleMessages = await this.store.getEligibleMessages(
      id,
      currentSummary?.summarizedThroughMessageId ?? 0,
      PRUNING_WINDOW_SIZE,
      PRUNING_WINDOW_SIZE,
    );
    if (
      eligibleMessages.length !== PRUNING_WINDOW_SIZE ||
      eligibleMessages.at(-1)?.id !== validated.summarizedThroughMessageId
    ) {
      return false;
    }
    return this.store.saveSummary({
      conversationId: id,
      summary: validated.summary,
      summarizedThroughMessageId: validated.summarizedThroughMessageId,
    });
  }
}
