import { randomUUID } from "node:crypto";
import {
  ConversationMessageInputSchema,
  ConversationMessageRecordSchema,
  ConversationMessageSchema,
  ConversationSummarySchema,
  type ConversationMessageRecord,
  type ConversationMessage,
  type ConversationMessageInput,
  type ConversationSummary,
} from "../models/conversation.js";
import { ConversationNotFoundError } from "../services/domain-errors.js";
import {
  ConversationStore,
  type ConversationSummaryUpdate,
} from "./conversation-store.js";

export class FakeConversationStore extends ConversationStore {
  private readonly conversations = new Map<string, ConversationMessageRecord[]>();
  private readonly summaries = new Map<string, ConversationSummary>();
  private readonly clock: () => Date;
  private readonly createId: () => string;
  private nextMessageId = 1;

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
      ConversationMessageRecordSchema.parse({
        ...parsedMessage,
        id: this.nextMessageId++,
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
    return conversation.slice(-limit).map(({ role, content, createdAt }) =>
      ConversationMessageSchema.parse({
        role,
        content,
        createdAt: new Date(createdAt),
      }),
    );
  }

  async getSummary(
    conversationId: string,
  ): Promise<ConversationSummary | null> {
    if (!this.conversations.has(conversationId)) {
      throw new ConversationNotFoundError(conversationId);
    }
    const summary = this.summaries.get(conversationId);
    return summary
      ? ConversationSummarySchema.parse({
          ...summary,
          updatedAt: new Date(summary.updatedAt),
        })
      : null;
  }

  async getEligibleMessages(
    conversationId: string,
    afterMessageId: number,
    recentMessageLimit: number,
    batchSize: number,
  ): Promise<ConversationMessageRecord[]> {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) throw new ConversationNotFoundError(conversationId);
    if (!Number.isInteger(afterMessageId) || afterMessageId < 0) {
      throw new RangeError("Message cursor must be a non-negative integer");
    }
    if (
      !Number.isInteger(recentMessageLimit) ||
      recentMessageLimit < 1 ||
      !Number.isInteger(batchSize) ||
      batchSize < 1
    ) {
      throw new RangeError("Message limits must be positive integers");
    }
    return conversation
      .slice(0, Math.max(0, conversation.length - recentMessageLimit))
      .filter(({ id }) => id > afterMessageId)
      .slice(0, batchSize)
      .map((message) =>
        ConversationMessageRecordSchema.parse({
          ...message,
          createdAt: new Date(message.createdAt),
        }),
      );
  }

  async saveSummary(update: ConversationSummaryUpdate): Promise<boolean> {
    const conversation = this.conversations.get(update.conversationId);
    if (!conversation) {
      throw new ConversationNotFoundError(update.conversationId);
    }
    const parsed = ConversationSummarySchema.parse({
      ...update,
      updatedAt: this.clock(),
    });
    if (
      !conversation.some(
        ({ id }) => id === parsed.summarizedThroughMessageId,
      )
    ) {
      throw new RangeError("Summary cursor must refer to a message in the conversation");
    }
    const current = this.summaries.get(update.conversationId);
    if (
      current &&
      current.summarizedThroughMessageId >=
        parsed.summarizedThroughMessageId
    ) {
      return false;
    }
    this.summaries.set(update.conversationId, parsed);
    return true;
  }
}
