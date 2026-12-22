const SENSITIVE_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/i,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{3,}\b/,
  /\bsk-[A-Za-z0-9_-]{8,}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
  /\b(?:xoxb|xoxp|xoxa|xoxr)-[A-Za-z0-9-]{10,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(?:OPENROUTER_API_KEY|API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY|MYSQL_PASSWORD|DB_PASSWORD|PASSWORD|SENHA|TOKEN|CHAVE_PRIVADA)\s*[:=]\s*["']?[^\s"'`,;]{4,}["']?/i,
];

const ONE_OFF_OR_TRANSIENT_PATTERNS: RegExp[] = [
  /^(?:liste|listar|mostre|mostrar|abra|abrir|resolva|resolver|verifique|verificar|cheque|checar|consulte|consultar|list|show|open|resolve|check)\b/i,
  /\b(?:agora|hoje|neste momento|atualmente|right now|today|currently|this incident|este incidente|este alerta)\b/i,
];

export function containsSensitiveContent(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isOneOffOrTransientText(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return true;
  return ONE_OFF_OR_TRANSIENT_PATTERNS.some((pattern) =>
    pattern.test(normalized),
  );
}

export function shouldAttemptLearningExtraction(
  latestUserMessage: string,
): boolean {
  const normalized = latestUserMessage.trim();
  if (!normalized) return false;
  if (containsSensitiveContent(normalized)) return false;
  return true;
}

export function isEligibleLearningCandidate(fact: string): boolean {
  const normalized = fact.trim();
  if (!normalized) return false;
  if (containsSensitiveContent(normalized)) return false;
  if (isOneOffOrTransientText(normalized)) return false;
  return true;
}
