import assert from "node:assert/strict";
import test from "node:test";
import { MemoryOperationsStore } from "../store/memory-store.js";
import { MemoryStore } from "../memory/memory-store.js";
import type { ReasoningStrategy } from "./strategy.js";
import {
  LearningDecisionSchema,
  withLearningReflector,
} from "./learning-reflector.js";

function unitVector(score = 1): Float32Array {
  const vector = new Float32Array(384);
  vector[0] = score;
  if (score < 1) {
    vector[1] = Math.sqrt(1 - score * score);
  }
  return vector;
}

function fakeStrategy(answer = "Resposta final do assistente"): ReasoningStrategy {
  return {
    name: "react",
    async run() {
      return {
        answer,
        trace: [{ type: "answer", content: answer }],
        metrics: { llCalls: 1, latencyMs: 1 },
      };
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 25));
}

test("LearningDecisionSchema enforces strict { hasLearning, fact } contract", () => {
  assert.deepEqual(
    LearningDecisionSchema.parse({
      hasLearning: true,
      fact: "Prefere respostas concisas em português",
    }),
    {
      hasLearning: true,
      fact: "Prefere respostas concisas em português",
    },
  );

  assert.deepEqual(
    LearningDecisionSchema.parse({
      hasLearning: false,
      fact: "",
    }),
    {
      hasLearning: false,
      fact: "",
    },
  );

  assert.throws(() =>
    LearningDecisionSchema.parse({
      hasLearning: false,
      fact: "Não deveria existir quando hasLearning é falso",
    }),
  );

  assert.throws(() =>
    LearningDecisionSchema.parse({
      hasLearning: true,
      fact: "   ",
    }),
  );

  assert.throws(() =>
    LearningDecisionSchema.parse({
      hasLearning: true,
      fact: "Prefere respostas curtas",
      userId: "operator-1",
    }),
  );

  assert.throws(() =>
    LearningDecisionSchema.parse({
      hasLearning: true,
      fact: "Prefere respostas curtas",
      id: "00000000-0000-4000-8000-000000000001",
    }),
  );
});

test("withLearningReflector extracts only from the latest user message and remembers once for the validated userId", async () => {
  const seenMessages: string[] = [];
  const memoryStore = new MemoryStore(
    new MemoryOperationsStore(),
    async () => unitVector(1),
  );
  await memoryStore.remember("operator-2", "Memória de outro usuário");

  const wrapped = withLearningReflector(
    fakeStrategy("Resposta do assistente com detalhe que não deve ser aprendido"),
    {
      memoryStore,
      extractor: async (latestUserMessage) => {
        seenMessages.push(latestUserMessage);
        return {
          hasLearning: true,
          fact: "Prefere respostas concisas em português",
        };
      },
    },
  );

  const result = await wrapped.run({
    prompt: "Prefiro respostas concisas em português",
    maxIterations: 2,
    userId: "operator-1",
    history: [
      { role: "user", content: "Mensagem antiga do histórico" },
      { role: "assistant", content: "Resposta antiga do histórico" },
    ],
  });

  assert.equal(result.answer, "Resposta do assistente com detalhe que não deve ser aprendido");
  await flushMicrotasks();

  assert.deepEqual(seenMessages, ["Prefiro respostas concisas em português"]);
  assert.deepEqual(
    (await memoryStore.list("operator-1")).map(({ fact }) => fact),
    ["Prefere respostas concisas em português"],
  );
  assert.deepEqual(
    (await memoryStore.list("operator-2")).map(({ fact }) => fact),
    ["Memória de outro usuário"],
  );

  // Deduplication via existing MemoryStore.remember
  await wrapped.run({
    prompt: "Prefiro respostas concisas em português",
    maxIterations: 2,
    userId: "operator-1",
  });
  await flushMicrotasks();
  assert.equal((await memoryStore.list("operator-1")).length, 1);
});

test("withLearningReflector skips persistence when hasLearning is false", async () => {
  let rememberCalls = 0;
  const wrapped = withLearningReflector(fakeStrategy(), {
    memoryStore: {
      async remember() {
        rememberCalls += 1;
        return true;
      },
    },
    extractor: async () => ({ hasLearning: false, fact: "" }),
  });

  await wrapped.run({
    prompt: "Bom dia",
    maxIterations: 1,
    userId: "operator-1",
  });
  await flushMicrotasks();

  assert.equal(rememberCalls, 0);
});

test("withLearningReflector returns immediately without awaiting extraction or remember and handles failures safely", async () => {
  let resolveExtraction: ((value: unknown) => void) | undefined;
  const extractionGate = new Promise<unknown>((resolve) => {
    resolveExtraction = resolve;
  });
  const remembered: Array<{ userId: string; fact: string }> = [];

  const wrapped = withLearningReflector(fakeStrategy("Resposta imediata"), {
    memoryStore: {
      async remember(userId, fact) {
        remembered.push({ userId, fact });
        return true;
      },
    },
    extractor: () => extractionGate,
  });

  const result = await wrapped.run({
    prompt: "Sempre use formato de lista curta",
    maxIterations: 1,
    userId: "operator-1",
  });

  assert.equal(result.answer, "Resposta imediata");
  assert.equal(remembered.length, 0);

  resolveExtraction?.({
    hasLearning: true,
    fact: "Prefere formato de lista curta",
  });
  await flushMicrotasks();

  assert.deepEqual(remembered, [
    { userId: "operator-1", fact: "Prefere formato de lista curta" },
  ]);
});

test("withLearningReflector skips learning when userId is missing or blank", async () => {
  let extractorCalls = 0;
  const wrapped = withLearningReflector(fakeStrategy(), {
    memoryStore: {
      async remember() {
        throw new Error("should not be called");
      },
    },
    extractor: async () => {
      extractorCalls += 1;
      return { hasLearning: true, fact: "Algo" };
    },
  });

  await wrapped.run({ prompt: "Prefiro respostas curtas", maxIterations: 1 });
  await wrapped.run({
    prompt: "Prefiro respostas curtas",
    maxIterations: 1,
    userId: "   ",
  });
  await flushMicrotasks();

  assert.equal(extractorCalls, 0);
});

test("withLearningReflector skips extraction for secret-bearing input and blocks secret or one-off candidates", async () => {
  let extractorCalls = 0;
  let rememberCalls = 0;
  const wrapped = withLearningReflector(fakeStrategy(), {
    memoryStore: {
      async remember() {
        rememberCalls += 1;
        return true;
      },
    },
    extractor: async (message) => {
      extractorCalls += 1;
      if (message.includes("camuflado")) {
        return {
          hasLearning: true,
          fact: "Chave de acesso sk-secret-1234567890abcdef",
        };
      }
      return {
        hasLearning: true,
        fact: "Liste os alertas ativos agora",
      };
    },
  });

  await wrapped.run({
    prompt: "Minha senha=SuperSecret123! guarde isso",
    maxIterations: 1,
    userId: "operator-1",
  });
  await flushMicrotasks();
  assert.equal(extractorCalls, 0);
  assert.equal(rememberCalls, 0);

  await wrapped.run({
    prompt: "Texto camuflado sem padrão óbvio",
    maxIterations: 1,
    userId: "operator-1",
  });
  await wrapped.run({
    prompt: "Liste os alertas ativos agora",
    maxIterations: 1,
    userId: "operator-1",
  });
  await flushMicrotasks();
  assert.equal(rememberCalls, 0);
});

test("withLearningReflector logs only safe error categories without leaking message, fact, or credentials", async () => {
  const categories: string[] = [];
  const loggedLines: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    loggedLines.push(args.map(String).join(" "));
  };

  try {
    const invalidOutput = withLearningReflector(fakeStrategy("Ok"), {
      memoryStore: {
        async remember() {
          throw new Error("should not remember");
        },
      },
      extractor: async () => ({ hasLearning: true, fact: "" }),
      onError: (category) => categories.push(category),
    });

    const failingExtractor = withLearningReflector(fakeStrategy("Ok"), {
      memoryStore: {
        async remember() {
          return true;
        },
      },
      extractor: async () => {
        throw new Error("sensitive-prompt-leak-token-xyz");
      },
    });

    const failingStore = withLearningReflector(fakeStrategy("Ok"), {
      memoryStore: {
        async remember() {
          throw new Error("sensitive-fact-leak-xyz");
        },
      },
      extractor: async () => ({
        hasLearning: true,
        fact: "Prefere alertas em português",
      }),
    });

    await invalidOutput.run({
      prompt: "Prefiro alertas em português",
      maxIterations: 1,
      userId: "operator-1",
    });
    await failingExtractor.run({
      prompt: "Prefiro alertas em português",
      maxIterations: 1,
      userId: "operator-1",
    });
    await failingStore.run({
      prompt: "Prefiro alertas em português",
      maxIterations: 1,
      userId: "operator-1",
    });
    await flushMicrotasks();
  } finally {
    console.error = originalConsoleError;
  }

  assert.deepEqual(categories, ["invalid_decision"]);
  assert.ok(loggedLines.some((line) => line.includes("extraction_failed")));
  assert.ok(loggedLines.some((line) => line.includes("persistence_failed")));
  for (const line of loggedLines) {
    assert.doesNotMatch(line, /sensitive-prompt-leak|sensitive-fact-leak|Prefiro|Prefere/);
  }
});


