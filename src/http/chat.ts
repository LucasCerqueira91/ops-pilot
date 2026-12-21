import express, { type Express, type Request, type Response } from "express";
import { z } from "zod";
import type { StrategyRegistry } from "../agents/registry.js";
import { UnknownStrategyError } from "../agents/registry.js";
import type { StrategyResult } from "../agents/strategy.js";

export const CHAT_TIMEOUT_MS = 180_000;

export const ChatRequestSchema = z
  .object({
    message: z.string().trim().min(1),
    strategy: z.string().trim().min(1).default("react"),
    reflect: z.boolean().default(false),
  })
  .strict();

const ChatResultSchema = z
  .object({
    answer: z.string().trim().min(1),
    trace: z.array(z.unknown()),
    metrics: z
      .object({
        llCalls: z.number().int().nonnegative(),
        latencyMs: z.number().nonnegative(),
      })
      .strict(),
  })
  .strict();

export interface ChatDependencies {
  registry: StrategyRegistry;
  timeoutMs?: number;
}

export function createChatApp(dependencies: ChatDependencies): Express {
  const app = express();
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

    let strategy;
    try {
      strategy = dependencies.registry.resolve(parsed.data.strategy, parsed.data.reflect);
    } catch (error) {
      if (error instanceof UnknownStrategyError) {
        response.status(422).json({
          error: "UNKNOWN_STRATEGY",
          message: `Unknown strategy: ${error.strategy}`,
        });
        return;
      }
      response.status(422).json({
        error: "UNKNOWN_STRATEGY",
        message: "The requested strategy could not be resolved.",
      });
      return;
    }

    const timeoutMs = dependencies.timeoutMs ?? CHAT_TIMEOUT_MS;
    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
      const execution = strategy.run({
        prompt: parsed.data.message,
        maxIterations: 5,
      });
      const timeout = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new Error("Chat strategy timed out"));
        }, timeoutMs);
      });

      const result = (await Promise.race([execution, timeout])) as StrategyResult;
      const validated = ChatResultSchema.parse(result);
      response.status(200).json({
        answer: validated.answer,
        trace: validated.trace,
        metrics: {
          llCalls: validated.metrics.llCalls,
          llmCalls: validated.metrics.llCalls,
          latencyMs: validated.metrics.latencyMs,
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(502).json({
          error: "INVALID_STRATEGY_RESULT",
          message: "The strategy returned an invalid result.",
          issues: error.issues,
        });
        return;
      }
      if (error instanceof Error && /timed out/i.test(error.message)) {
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
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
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
