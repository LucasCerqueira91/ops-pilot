# Feature Specification: Conversation History Pruning

**Feature Branch**: `010-history-pruning`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Sumarização de histórico (prunning): tabela conversation_summaries; o que sai das 8 mensagens recentes vira resumo de 150 tokens preservando decisões, fatos e pendencias, MESCLADO ao resumo anterior e persistido - refeito s+o quando 8 novas saem da janela, nunca a cada request. Resumo entra no contexto; evento 'summarize'. Com teste fake"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Keep long conversations useful (Priority: P1)

During a long operational conversation, an operator needs earlier decisions, facts, and pending work to remain available without repeatedly sending the entire transcript to the assistant.

**Why this priority**: Retaining important context while limiting repeated history is the feature's primary value.

**Independent Test**: Use a deterministic fake summarizer with a conversation longer than the recent-message window; verify the older eligible messages are summarized, the latest eight messages remain available, and the summary is included in the assistant context.

**Acceptance Scenarios**:

1. **Given** eight or fewer messages have newly fallen outside the most recent eight, **When** another chat request is handled, **Then** no new summary is generated.
2. **Given** at least eight unsummarized messages have fallen outside the most recent eight, **When** a chat request is handled, **Then** those older messages are summarized together, the most recent eight remain in the recent-history window, and the summary is added to the assistant context.
3. **Given** a summary is generated, **When** its content is produced, **Then** it is limited to 150 tokens and preserves decisions, relevant facts, and pending work.

---

### User Story 2 - Accumulate summaries without losing prior context (Priority: P2)

An operator continues a conversation after one or more pruning cycles and expects the stored summary to retain relevant information from earlier cycles.

**Why this priority**: Incremental summarization must preserve context across repeated pruning instead of replacing earlier knowledge with only the newest batch.

**Independent Test**: Provide an existing summary and a subsequent eligible message batch to a fake summarizer; verify both are supplied for merging and the resulting summary is persisted for the conversation.

**Acceptance Scenarios**:

1. **Given** a conversation already has a persisted summary and another batch of eight messages becomes eligible, **When** summarization runs, **Then** the new summary merges the previous summary with the newly eligible messages.
2. **Given** the merged summary has been persisted, **When** the conversation is loaded again, **Then** the same summary is available to build context.
3. **Given** no new batch of eight messages has become eligible, **When** repeated chat requests are handled, **Then** the previous summary remains unchanged and no summarization call occurs.

---

### User Story 3 - Observe summary updates (Priority: P3)

A developer reviewing a conversation trace needs to identify when history summarization actually occurred.

**Why this priority**: Explicit events make the pruning lifecycle testable and observable without triggering extra summarization.

**Independent Test**: Drive a conversation through a fake summarizer and verify exactly one `summarize` event is emitted for each completed summary update and none for requests below the threshold.

**Acceptance Scenarios**:

1. **Given** no batch reached the threshold, **When** a chat request completes, **Then** no `summarize` event is emitted.
2. **Given** a summary is generated and persisted, **When** the request trace is returned, **Then** it contains a `summarize` event for that update.

---

### Edge Cases

- A conversation with fewer than eight messages has no messages eligible for pruning.
- When the conversation first exceeds eight messages, fewer than eight may be outside the recent window; summarization waits until a full batch of eight is eligible.
- Messages not yet included in a summary must not be skipped or summarized more than once.
- A summary may contain no more than 150 tokens and must not discard decisions, facts, or pending items needed to continue the operational conversation.
- If the fake or production summarizer fails, the chat request remains usable with existing summary and history; the failed batch remains eligible for a later retry.
- A summary update must not be persisted or reported as successful when generation fails.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST keep the most recent eight conversation messages available as unsummarized recent context.
- **FR-002**: The system MUST consider messages older than the recent eight eligible for summarization.
- **FR-003**: The system MUST invoke summarization only after at least eight new messages have become eligible outside the recent window; it MUST NOT summarize on every chat request.
- **FR-004**: Each summarization MUST combine the previous persisted summary, if any, with the newly eligible message batch.
- **FR-005**: Each generated summary MUST be limited to 150 tokens and preserve conversation decisions, relevant facts, and pending work.
- **FR-006**: The system MUST persist one current summary per conversation so it remains available to subsequent requests.
- **FR-007**: The assistant MUST receive the persisted summary together with the most recent eight messages as conversation context.
- **FR-008**: The system MUST emit a `summarize` event only when a summary update is generated and persisted.
- **FR-009**: Tests MUST use a fake summarizer to verify eligibility thresholds, merging, persistence, context inclusion, and event emission without requiring a live model.
- **FR-010**: A summarization failure MUST NOT fail the chat request or mark unsummarized messages as processed.
- **FR-011**: Repeated requests without eight newly eligible messages MUST NOT modify the persisted summary or emit a `summarize` event.

### Key Entities *(include if data involved)*

- **Conversation Summary**: The current compact context for one conversation, including its summary text and the point in the message sequence through which it covers.
- **Conversation Message**: A user or assistant message in sequence; a message is either represented in the recent window, already covered by the persisted summary, or eligible for the next summarization batch.
- **Summarize Event**: An observable event indicating that a summary update was successfully generated and persisted for a conversation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For 100% of test conversations, the latest eight messages remain available as recent context after pruning.
- **SC-002**: The summarizer is called zero times until eight newly eligible messages accumulate and exactly once when that threshold is first reached.
- **SC-003**: Every persisted summary is at most 150 tokens and includes the prior summary plus the newly eligible batch as summarization input.
- **SC-004**: 100% of successful summary updates are available to the next request and produce exactly one `summarize` event.
- **SC-005**: A simulated summarizer failure leaves the chat request usable and the eligible message batch available for retry.

## Assumptions

- “Eight recent messages” means eight individual user/assistant messages, not eight user-assistant turns.
- Messages become eligible only when they are older than the newest eight messages.
- A summarization batch contains eight newly eligible messages; fewer than eight wait for a later request.
- The 150-token limit is a maximum, not a target that requires padding.
- The summary is internal context and is not shown as a user-facing chat response.
- A fake summarizer is injected by tests so threshold and merge behavior can be verified deterministically without external model calls.
