# Feature Specification: Context Token Metrics

**Feature Branch**: `001-context-token-metrics`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Instrumente a medição de contexto: src/contexrt/tokens.ts com estimateTokens (chars/4) e o usage real do LangChain; métricas do /chat com o promptTokens real e contextBreakdown estimado por fontes; conversa-longa.sh imprime o promptTokens por turno. Com testes"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Inspect real prompt usage (Priority: P1)

An operator or developer sends a chat request and needs the response metrics to report the actual prompt token usage returned by the language model integration.

**Why this priority**: Accurate prompt usage is the primary signal for understanding context growth and optimizing conversations.

**Independent Test**: Send a chat request with a known answer usage payload and verify that the returned prompt token value matches the real integration usage.

**Acceptance Scenarios**:

1. **Given** a chat request with a real usage payload, **When** the response metrics are produced, **Then** the prompt token count represents the real usage reported by the integration.
2. **Given** a chat request whose integration does not report prompt usage, **When** the response metrics are produced, **Then** the system provides a clearly identified estimated fallback instead of a fabricated real value.

---

### User Story 2 - Diagnose context composition (Priority: P2)

An operator reviews the estimated breakdown of prompt tokens by source to understand how much of the prompt comes from conversation history, the current request, system instructions, and operational data.

**Why this priority**: A source breakdown helps identify which context source is making prompts grow.

**Independent Test**: Submit a chat request and verify that the breakdown reports every supported source and that its total is consistent with the prompt token estimate.

**Acceptance Scenarios**:

1. **Given** chat input containing system instructions and conversation context, **When** metrics are generated, **Then** the breakdown includes estimated token values grouped by source.
2. **Given** a source with no content, **When** the breakdown is generated, **Then** that source has a zero or absent value consistently across responses.

---

### User Story 3 - Observe tokens across a long conversation (Priority: P3)

A developer runs the long-conversation script and can see the real prompt token count for every turn to spot context growth over time.

**Why this priority**: Turn-by-turn output makes regressions and excessive context growth visible during manual validation.

**Independent Test**: Run the long-conversation scenario and verify that one prompt token value is printed for each completed turn.

**Acceptance Scenarios**:

1. **Given** a long-conversation run with multiple turns, **When** a turn completes, **Then** the script prints that turn's real prompt token count.
2. **Given** a turn where real prompt usage is unavailable, **When** the script completes the turn, **Then** it prints the estimated fallback as such and does not omit the turn.

---

### Edge Cases

- Empty or short prompts must yield a valid, non-negative token count.
- A missing or malformed usage payload must not make the chat request fail solely because metrics could not be extracted.
- A breakdown estimate must account for text available at metric generation time without double-counting the same source.
- If real usage and estimated values differ, the response must clearly distinguish them as real versus estimated.
- Metrics generation must not change the chat response or conversation behavior.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide an estimate of prompt tokens based on input character count at a ratio of four characters per token.
- **FR-002**: The system MUST extract real prompt token usage reported by the LangChain integration when available.
- **FR-003**: Chat metrics MUST expose the real prompt token count when real usage is available.
- **FR-004**: Chat metrics MUST expose an estimated prompt token count or a clearly identified fallback when real usage is unavailable.
- **FR-005**: Chat metrics MUST include an estimated context breakdown by supported context sources.
- **FR-006**: The context breakdown MUST distinguish at least system instructions, conversation history, current request, and operational context.
- **FR-007**: The long-conversation script MUST print the prompt token value associated with each completed turn.
- **FR-008**: The long-conversation script MUST identify whether each printed prompt token value is real or estimated.
- **FR-009**: The solution MUST include automated tests for token estimation, real usage extraction, chat metrics, breakdown consistency, and long-conversation output.
- **FR-010**: Metrics-related failures MUST be isolated so they do not alter or block the chat response.

### Key Entities *(include if feature involves data)*

- **Token Usage**: Represents real or estimated token quantities and whether they originate from provider usage or estimation.
- **Context Breakdown**: Represents estimated token quantities attributed to each context source.
- **Chat Metrics**: Represents the prompt token result and context breakdown returned alongside a chat response.
- **Conversation Turn**: Represents one chat interaction and the token metric observed for that turn.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Automated tests verify that character-count estimation uses exactly one estimated token for each complete or partial group of four characters according to the defined rounding behavior.
- **SC-002**: 100% of chat responses with provider-reported prompt usage expose that exact real count in metrics.
- **SC-003**: In 100% of metric-generation cases, estimated breakdown values are non-negative and sum to no more than the estimated prompt total except where rounding is explicitly documented.
- **SC-004**: The long-conversation script produces a prompt token line for every completed turn in a run of at least 10 turns.
- **SC-005**: A metrics extraction failure produces no user-visible chat failure and is covered by an automated test.

## Assumptions

- Provider usage is preferred over estimation whenever it is present and valid.
- The context breakdown is informational and may be approximate.
- The existing chat response format remains backward-compatible; metric fields are additive.
- Operational context means project or tool-derived context included in the prompt.
- Rounding for the chars-per-four estimate uses a standard rounded-up estimate for whole and partial character groups.
