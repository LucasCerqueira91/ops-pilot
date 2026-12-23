import type {
  ConversationMessageRecord,
  ConversationMessage,
  ConversationMessageInput,
  ConversationSummary,
} from "../models/conversation.js";

export interface ConversationSummaryUpdate {
  conversationId: string;
  summary: string;
  summarizedThroughMessageId: number;
}

export abstract class ConversationStore {
  abstract appendMessage(
    conversationId: string,
    message: ConversationMessageInput,
  ): Promise<void>;

  abstract getLastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]>;

  abstract createConversation(): Promise<string>;

  abstract getSummary(
    conversationId: string,
  ): Promise<ConversationSummary | null>;

  abstract getEligibleMessages(
    conversationId: string,
    afterMessageId: number,
    recentMessageLimit: number,
    batchSize: number,
  ): Promise<ConversationMessageRecord[]>;

  abstract saveSummary(update: ConversationSummaryUpdate): Promise<boolean>;
}
