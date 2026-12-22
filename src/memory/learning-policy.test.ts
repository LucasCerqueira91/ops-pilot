import assert from "node:assert/strict";
import test from "node:test";
import {
  containsSensitiveContent,
  isEligibleLearningCandidate,
  shouldAttemptLearningExtraction,
} from "./learning-policy.js";

test("learning policy accepts non-sensitive durable preferences and rejects one-off or transient requests", () => {
  assert.equal(
    shouldAttemptLearningExtraction("Prefiro respostas concisas em português"),
    true,
  );
  assert.equal(
    isEligibleLearningCandidate("Prefere respostas concisas em português"),
    true,
  );

  // One-off requests and transient state must be rejected
  assert.equal(
    isEligibleLearningCandidate("Liste os alertas ativos agora"),
    false,
  );
  assert.equal(
    isEligibleLearningCandidate("Abra um incidente para payment-api hoje"),
    false,
  );
  assert.equal(
    isEligibleLearningCandidate("Verifique o status do GitHub neste momento"),
    false,
  );
  assert.equal(isEligibleLearningCandidate("   "), false);
});

test("learning policy detects passwords, tokens, API keys, and private key blocks", () => {
  const sensitiveSamples = [
    "Minha senha=SuperSecret123!",
    "Use Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def",
    "Token: ghp_1234567890abcdef1234567890abcdef1234",
    "Chave sk-or-v1-1234567890abcdef1234567890",
    "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----",
    "OPENROUTER_API_KEY=sk-live-secret-99999999",
  ];

  for (const sample of sensitiveSamples) {
    assert.equal(containsSensitiveContent(sample), true, sample);
    assert.equal(shouldAttemptLearningExtraction(sample), false, sample);
    assert.equal(isEligibleLearningCandidate(sample), false, sample);
  }
});
