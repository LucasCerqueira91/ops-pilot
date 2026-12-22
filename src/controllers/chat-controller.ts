import { z } from "zod";
import type { StrategyRegistry } from "../agents/registry.js";
import { UnknownStrategyError } from "../agents/registry.js";
import type { ReasoningStrategy } from "../agents/strategy.js";
import type { ConversationService } from "../services/conversation-service.js";
import { PromptComposer } from "../services/prompt-composer.js";

export const DEFAULT_CHAT_TIMEOUT_MS = 180_000;

const ChatResultSchema = z
  .object({
    answer: z.string().trim().min(1),
    trace: z.array(z.unknown()),
    metrics: z
      .object({
        llCalls: z.number().int().nonnegative(),
        latencyMs: z.number().nonnegative(),
        recalledMemories: z.number().int().nonnegative().optional(),
      })
      .strict(),
  })
  .strict();

export interface ChatControllerInput {
  message: string;
  userId: string;
  strategy: string;
  reflect: boolean;
  conversationId?: string;
}

export interface ChatControllerResult {
  conversationId: string;
  answer: string;
  trace: unknown[];
  metrics: {
    llCalls: number;
    llmCalls: number;
    latencyMs: number;
    historyMessages: number;
    recalledMemories: number;
  };
}

export class ChatTimeoutError extends Error {
  constructor() {
    super("Chat strategy timed out");
    this.name = "ChatTimeoutError";
  }
}

export class InvalidStrategyResultError extends Error {
  constructor(readonly issues: z.ZodIssue[]) {
    super("The strategy returned an invalid result.");
    this.name = "InvalidStrategyResultError";
  }
}

export class ChatController {
  private readonly promptComposer = new PromptComposer();

  constructor(
    private readonly registry: StrategyRegistry,
    private readonly conversations: ConversationService,
    private readonly timeoutMs = DEFAULT_CHAT_TIMEOUT_MS,
  ) {}

  async handle(input: ChatControllerInput): Promise<ChatControllerResult> {
    let strategy: ReasoningStrategy;
    try {
      strategy = this.registry.resolve(input.strategy, input.reflect);
    } catch (error) {
      if (error instanceof UnknownStrategyError) throw error;
      throw new UnknownStrategyError(input.strategy);
    }
    const conversationId =
      input.conversationId ??
      (await this.conversations.createNewConversation());
    const history = await this.conversations.getLastMessages(
      conversationId,
      12,
    );
    const preparedHistory = this.promptComposer.limitHistory(
      history.map(({ role, content }) => ({ role, content })),
    );
    await this.conversations.appendMessage(conversationId, {
      role: "user",
      content: input.message,
    });

    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
      const execution = strategy.run({
        prompt: input.message,
        userId: input.userId,
        maxIterations: 5,
        history: preparedHistory.history,
      });
      const timeout = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(
          () => reject(new ChatTimeoutError()),
          this.timeoutMs,
        );
      });
      const result = await Promise.race([execution, timeout]);
      let validated: z.infer<typeof ChatResultSchema>;
      try {
        validated = ChatResultSchema.parse(result);
      } catch (error) {
        if (error instanceof z.ZodError) {
          throw new InvalidStrategyResultError(error.issues);
        }
        throw error;
      }

      await this.conversations.appendMessage(conversationId, {
        role: "assistant",
        content: validated.answer,
      });
      return {
        conversationId,
        answer: validated.answer,
        trace: validated.trace,
        metrics: {
          llCalls: validated.metrics.llCalls,
          llmCalls: validated.metrics.llCalls,
          latencyMs: validated.metrics.latencyMs,
          historyMessages: preparedHistory.historyMessages,
          recalledMemories: validated.metrics.recalledMemories ?? 0,
        },
      };
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  }
}
