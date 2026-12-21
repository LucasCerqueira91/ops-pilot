import type {
  ConversationMessage,
  ConversationMessageInput,
} from "../models/conversation.js";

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
}
