import { randomUUID } from "node:crypto";
import {
  ConversationMessageInputSchema,
  ConversationMessageSchema,
  type ConversationMessage,
  type ConversationMessageInput,
} from "../models/conversation.js";
import { ConversationNotFoundError } from "../services/domain-errors.js";
import { ConversationStore } from "./conversation-store.js";

export class FakeConversationStore extends ConversationStore {
  private readonly conversations = new Map<string, ConversationMessage[]>();
  private readonly clock: () => Date;
  private readonly createId: () => string;

  constructor(options: { clock?: () => Date; createId?: () => string } = {}) {
    super();
    this.clock = options.clock ?? (() => new Date());
    this.createId = options.createId ?? randomUUID;
  }

  async createConversation(): Promise<string> {
    const id = this.createId();
    this.conversations.set(id, []);
    return id;
  }

  async appendMessage(
    conversationId: string,
    message: ConversationMessageInput,
  ): Promise<void> {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) throw new ConversationNotFoundError(conversationId);
    const parsedMessage = ConversationMessageInputSchema.parse(message);
    conversation.push(
      ConversationMessageSchema.parse({
        ...parsedMessage,
        createdAt: this.clock(),
      }),
    );
  }

  async getLastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]> {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) throw new ConversationNotFoundError(conversationId);
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError("Message limit must be a positive integer");
    }
    return conversation.slice(-limit).map((message) => ({ ...message }));
  }
}
