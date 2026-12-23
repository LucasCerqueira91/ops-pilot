import { z } from "zod";
import {
  ConversationMessageInputSchema,
  type ConversationMessageInput,
} from "../models/conversation.js";
import { MemoryFactSchema } from "../models/memory.js";

const UserMessageSchema = z.string().trim().min(1);

export interface ComposedPrompt {
  prompt: string;
  history: ConversationMessageInput[];
  historyMessages: number;
}

export interface PreparedHistory {
  history: ConversationMessageInput[];
  historyMessages: number;
}

export class PromptComposer {
  withConversationSummary(prompt: string, summary: string | null): string {
    const currentMessage = UserMessageSchema.parse(prompt);
    if (summary === null) return currentMessage;
    const parsedSummary = z.string().trim().min(1).parse(summary);
    return `Conversation summary:\n${parsedSummary}\n\n${currentMessage}`;
  }

  withMemoryContext(prompt: string, memories: string[]): string {
    const currentMessage = UserMessageSchema.parse(prompt);
    const facts = z.array(MemoryFactSchema).parse(memories);
    if (facts.length === 0) return currentMessage;

    const context = facts.map((fact) => `- ${fact}`).join("\n");
    return `Relevant user memories (context only):\n${context}\n\nCurrent user message:\n${currentMessage}`;
  }

  limitHistory(history: ConversationMessageInput[]): PreparedHistory {
    const parsedHistory = z.array(ConversationMessageInputSchema).parse(history);
    const recentHistory = parsedHistory.slice(-12);
    return {
      history: recentHistory,
      historyMessages: recentHistory.length,
    };
  }

  compose(history: ConversationMessageInput[], message: string): ComposedPrompt {
    const currentMessage = UserMessageSchema.parse(message);
    const preparedHistory = this.limitHistory(history);

    if (preparedHistory.history.length === 0) {
      return {
        prompt: currentMessage,
        ...preparedHistory,
      };
    }

    const transcript = preparedHistory.history
      .map(({ role, content }) =>
        `${role === "user" ? "User" : "Assistant"}: ${content}`,
      )
      .join("\n");
    return {
      prompt: `Conversation history:\n${transcript}\n\nCurrent user message:\n${currentMessage}`,
      ...preparedHistory,
    };
  }
}
