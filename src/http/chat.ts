import express, { type Express, type Request, type Response } from "express";
import { z } from "zod";
import { MemoryUserIdSchema } from "../models/memory.js";
import type { StrategyRegistry } from "../agents/registry.js";
import { UnknownStrategyError } from "../agents/registry.js";
import {
  ChatController,
  ChatTimeoutError,
  DEFAULT_CHAT_TIMEOUT_MS,
  InvalidStrategyResultError,
} from "../controllers/chat-controller.js";
import type { ConversationService } from "../services/conversation-service.js";
import { ConversationNotFoundError } from "../services/domain-errors.js";

export const CHAT_TIMEOUT_MS = DEFAULT_CHAT_TIMEOUT_MS;

export const ChatRequestSchema = z
  .object({
    message: z.string().trim().min(1),
    userId: MemoryUserIdSchema,
    strategy: z.string().trim().min(1).default("react"),
    reflect: z.boolean().default(false),
    conversationId: z.string().trim().min(1).optional(),
  })
  .strict();

export interface ChatDependencies {
  registry: StrategyRegistry;
  conversations: ConversationService;
  timeoutMs?: number;
}

export function createChatApp(dependencies: ChatDependencies): Express {
  const app = express();
  const controller = new ChatController(
    dependencies.registry,
    dependencies.conversations,
    dependencies.timeoutMs ?? CHAT_TIMEOUT_MS,
  );
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));

  app.post("/chat", async (request: Request, response: Response) => {
    const parsed = ChatRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        error: "INVALID_BODY",
        message: "The chat request body is invalid.",
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      response.status(200).json(await controller.handle(parsed.data));
    } catch (error) {
      if (error instanceof UnknownStrategyError) {
        response.status(422).json({
          error: "UNKNOWN_STRATEGY",
          message: `Unknown strategy: ${error.strategy}`,
        });
        return;
      }
      if (error instanceof ConversationNotFoundError) {
        response.status(404).json({
          error: "CONVERSATION_NOT_FOUND",
          message: error.message,
        });
        return;
      }
      if (error instanceof InvalidStrategyResultError) {
        response.status(502).json({
          error: "INVALID_STRATEGY_RESULT",
          message: "The strategy returned an invalid result.",
          issues: error.issues,
        });
        return;
      }
      if (error instanceof ChatTimeoutError) {
        response.status(504).json({
          error: "GATEWAY_TIMEOUT",
          message: "The chat strategy exceeded the 180-second timeout.",
        });
        return;
      }
      response.status(500).json({
        error: "CHAT_FAILED",
        message: "The chat strategy failed.",
      });
    }
  });

  app.use((error: unknown, _request: Request, response: Response, _next: unknown) => {
    if (typeof error === "object" && error !== null && "type" in error) {
      response.status(400).json({
        error: "INVALID_BODY",
        message: "The chat request body is invalid JSON.",
        issues: [{ code: "invalid_json", message: "Invalid JSON body" }],
      });
      return;
    }
    response.status(500).json({
      error: "CHAT_FAILED",
      message: "The chat strategy failed.",
    });
  });

  return app;
}
