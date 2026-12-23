export interface PromptTokenUsage {
  value: number;
  source: "real" | "estimated";
}

export interface ContextBreakdown {
  system: number;
  history: number;
  currentRequest: number;
  operational: number;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const chars = Array.from(text).length;
  return chars === 0 ? 0 : Math.ceil(chars / 4);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validPromptToken(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export function extractRealPromptTokens(payload: unknown): number | null {
  if (!isRecord(payload)) return null;

  const candidates: unknown[] = [];
  const llmOutput = payload.llmOutput;
  if (isRecord(llmOutput)) {
    candidates.push(llmOutput.promptTokens);
    candidates.push(llmOutput.prompt_tokens);
    if (isRecord(llmOutput.usage)) {
      candidates.push(llmOutput.usage.promptTokens);
      candidates.push(llmOutput.usage.prompt_tokens);
    }
    if (isRecord(llmOutput.tokenUsage)) {
      candidates.push(llmOutput.tokenUsage.promptTokens);
      candidates.push(llmOutput.tokenUsage.prompt_tokens);
    }
  }

  candidates.push(payload.promptTokens);
  candidates.push(payload.prompt_tokens);
  if (isRecord(payload.usageMetadata)) {
    candidates.push(payload.usageMetadata.input_tokens);
  }
  if (isRecord(payload.usage_metadata)) {
    candidates.push(payload.usage_metadata.input_tokens);
  }
  if (Array.isArray(payload.generations)) {
    for (const generationList of payload.generations) {
      if (!Array.isArray(generationList)) continue;
      for (const generation of generationList) {
        if (!isRecord(generation)) continue;
        if (isRecord(generation.message)) {
          candidates.push(generation.message.usage_metadata);
          if (isRecord(generation.message.usage_metadata)) {
            candidates.push(generation.message.usage_metadata.input_tokens);
          }
        }
        if (isRecord(generation.generationInfo)) {
          candidates.push(generation.generationInfo.promptTokens);
        }
      }
    }
  }

  for (const candidate of candidates) {
    if (isRecord(candidate) && "input_tokens" in candidate) {
      const value = validPromptToken(candidate.input_tokens);
      if (value !== null) return value;
    }
    const value = validPromptToken(candidate);
    if (value !== null) return value;
  }
  return null;
}

export function normalizePromptTokenUsage(
  realUsage: number | null,
  estimatedText: string,
): PromptTokenUsage {
  const real = validPromptToken(realUsage);
  return real !== null
    ? { value: real, source: "real" }
    : { value: estimateTokens(estimatedText), source: "estimated" };
}

export function estimateContextBreakdown(input: {
  system: string;
  history: string;
  currentRequest: string;
  operational: string;
}): ContextBreakdown {
  return {
    system: estimateTokens(input.system),
    history: estimateTokens(input.history),
    currentRequest: estimateTokens(input.currentRequest),
    operational: estimateTokens(input.operational),
  };
}
