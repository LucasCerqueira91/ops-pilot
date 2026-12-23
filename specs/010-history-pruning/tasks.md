# Tasks: Conversation History Pruning

**Input**: Design documents from `/specs/010-history-pruning/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/summarize-event.schema.json](./contracts/summarize-event.schema.json)

**Tests**: Required by FR-009 and the project Test-First constitution; use a deterministic fake summarizer and no live model calls.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel without editing the same files or depending on incomplete work
- **[Story]**: Maps tasks to US1, US2 or US3
- All task descriptions include repository-relative paths

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Verify the existing conversation and test infrastructure before adding pruning behavior.

- [X] T001 [P] Verify the active feature documents and source paths in `specs/010-history-pruning/` and `src/store/`
- [X] T002 [P] Verify SQLite `:memory:` test conventions and scripts in `package.json` and `src/store/sqlite-conversation-store.test.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define the validated summary entity and store contract that all stories share.

- [X] T003 [P] Add failing Zod schema tests for summary text, cursor ID, and timestamp validation in `src/models/conversation.test.ts`
- [X] T004 Implement `ConversationSummary` schema and type in `src/models/conversation.ts`, enforcing non-empty `summary`, at most 150 estimated tokens, positive integer `summarizedThroughMessageId`, and valid `updatedAt`
- [X] T005 Extend the abstract `ConversationStore` contract in `src/store/conversation-store.ts` with methods to read the summary, fetch eligible messages with IDs, and persist summary plus cursor

**Checkpoint**: Shared summary entity and persistence interface are defined.

---

## Phase 3: User Story 1 - Keep long conversations useful (Priority: P1) 🎯 MVP

**Goal**: Keep the newest eight messages in context and summarize each eligible batch of eight without failing chat on summarizer errors.

**Independent Test**: With deterministic fake summarizer and store, verify the below-threshold no-op, one summary update at the first full batch, a maximum of 150 estimated tokens, recent-eight context, and retry after simulated failure.

### Tests for User Story 1

- [X] T006 [P] [US1] Add fake-store service tests for no eligible batch below eight, exactly eight eligible messages at the threshold, retained recent history, and no cursor advance before persistence in `src/services/conversation-service.test.ts`
- [X] T007 [P] [US1] Add SQLite tests for the `conversation_summaries` table, message cursor selection, cascading conversation deletion, and atomic summary/cursor persistence in `src/store/sqlite-conversation-store.test.ts`
- [X] T008 [P] [US1] Add fake summarizer tests for ordered message input, output validation, and the 150-token ceiling in `src/agents/conversation-summarizer.test.ts`

### Implementation for User Story 1

- [X] T009 [US1] Add idempotent `conversation_summaries` DDL and prepared statements to `src/store/sqlite-conversation-store.ts`; enforce `conversation_id` as primary key and FK with cascade deletion, non-empty `summary` with at most 150 estimated tokens, positive integer `summarized_through_message_id`, and atomic summary/cursor persistence
- [X] T010 [US1] Implement summary state, ordered message IDs, eligible-message queries and summary persistence in `src/store/fake-conversation-store.ts`
- [X] T011 [US1] Implement summary state retrieval, selection of exactly eight eligible messages older than the latest eight, and non-fatal persistence orchestration in `src/services/conversation-service.ts`
- [X] T012 [US1] Implement the LangGraph summarization node and injected fake summarizer interface in `src/agents/conversation-summarizer.ts`; validate output at no more than 150 estimated tokens using `src/context/tokens.ts`
- [X] T013 [US1] Extend strategy input/result types with summary context, eligible message batch, and a candidate summary update in `src/agents/strategy.ts`
- [X] T014 [US1] Integrate the summarization node before answer generation and include summary plus latest eight messages in ReAct context in `src/agents/react.ts`
- [X] T015 [US1] Integrate the summarization node before answer generation and include summary plus latest eight messages in Plan-and-Execute context in `src/agents/plan-and-execute.ts`
- [X] T016 [US1] Prepare summary context before strategy execution and persist successful candidate updates through `ConversationService` in `src/controllers/chat-controller.ts`

**Checkpoint**: US1 supports eligible pruning, short-window no-op, context continuation, 150-token validation, and retryable failure.

---

## Phase 4: User Story 2 - Accumulate summaries without losing prior context (Priority: P2)

**Goal**: Merge each new eight-message batch into the existing summary and persist its cursor so later requests do not re-summarize processed messages.

**Independent Test**: Seed a prior summary and two subsequent eligible batches; verify the fake receives the previous summary and each chronological batch once, with each resulting cursor persisted and readable after reload.

### Tests for User Story 2

- [X] T017 [P] [US2] Add multi-batch tests verifying previous summary plus newly eligible messages are supplied to the fake summarizer and persisted exactly once in `src/services/conversation-service.test.ts`
- [X] T018 [P] [US2] Add store reload tests verifying persisted summary and `summarizedThroughMessageId` survive a new SQLite store instance in `src/store/sqlite-conversation-store.test.ts`

### Implementation for User Story 2

- [X] T019 [US2] Pass the previous summary and exactly the next eight unprocessed eligible messages into the summarizer node in `src/agents/conversation-summarizer.ts`
- [X] T020 [US2] Advance the persisted cursor only through the last message in the successfully summarized batch in `src/services/conversation-service.ts` and `src/store/sqlite-conversation-store.ts`
- [X] T021 [US2] Feed the merged summary from the current pruning cycle into the response-generation context in `src/agents/react.ts` and `src/agents/plan-and-execute.ts`

**Checkpoint**: US1 and US2 retain context across multiple pruning cycles without duplicate processing.

---

## Phase 5: User Story 3 - Observe summary updates (Priority: P3)

**Goal**: Expose an observable `summarize` trace event only after each successful persisted update.

**Independent Test**: With a fake summarizer, verify no event below threshold or on failure, and exactly one event after a persisted update with the committed cursor and estimated token count.

### Tests for User Story 3

- [X] T022 [P] [US3] Add HTTP/controller assertions for no-op, failed, and persisted `summarize` trace events in `src/http/chat.test.ts`
- [X] T023 [P] [US3] Add trace event schema/type tests for `throughMessageId` and `summaryTokens` in `src/agents/trace.test.ts`

### Implementation for User Story 3

- [X] T024 [US3] Add the `summarize` event variant to `TraceEvent` in `src/agents/trace.ts`; require positive integer `throughMessageId` and integer `summaryTokens` from 0 through 150
- [X] T025 [US3] Append one `summarize` event to the chat trace only after `ConversationService` confirms persistence in `src/controllers/chat-controller.ts`
- [X] T026 [US3] Verify the emitted event matches `specs/010-history-pruning/contracts/summarize-event.schema.json` in `src/http/chat.test.ts`

**Checkpoint**: All stories are independently demonstrable and successful pruning is visible in the trace.

---

## Phase N: Polish & Cross-Cutting Concerns

- [X] T027 [P] Update the implementation validation instructions in `specs/010-history-pruning/quickstart.md` to match the fake summarizer tests and batch boundary
- [X] T028 [P] Add regression assertions that conversation summaries do not change the chat answer and preserve the latest eight messages in `src/http/chat.test.ts`
- [X] T029 Run `npm run test` and `npm run typecheck` (full test suite passed with `--test-concurrency=1` in this environment)
- [X] T030 Run all fake summarizer, SQLite `:memory:`, chat event, and failure-retry scenarios from `specs/010-history-pruning/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories.
- **User Story 1 (Phase 3)**: Depends on Phase 2; provides the MVP.
- **User Story 2 (Phase 4)**: Depends on US1 storage and summarization contracts.
- **User Story 3 (Phase 5)**: Depends on US1 successful update/persistence result.
- **Polish (Final Phase)**: Depends on all selected stories.

### User Story Dependencies

- **US1 (P1)**: Starts after Foundation; no dependency on other user stories.
- **US2 (P2)**: Depends on US1 summary persistence and cursor behavior.
- **US3 (P3)**: Depends on US1 summary update result so it can report only committed updates.

### Within Each User Story

- Write tests first and verify they fail.
- Complete store/entity prerequisites before service and graph integration.
- Persist summary and cursor only after summarizer output passes validation.
- Add the observable event only after persistence succeeds.

## Parallel Opportunities

- T001 and T002 can run in parallel.
- T006, T007 and T008 can run in parallel after the foundational contract exists.
- T017 and T018 can run in parallel.
- T022 and T023 can run in parallel.
- T027 and T028 can run in parallel.
- Different story phases are not fully parallelizable because US2 and US3 build on US1 behavior.

## Parallel Example: User Story 1

```text
T006: Fake-store threshold and failure tests in src/services/conversation-service.test.ts
T007: SQLite summary and cursor tests in src/store/sqlite-conversation-store.test.ts
T008: Fake summarizer tests in src/agents/conversation-summarizer.test.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Setup and Foundational phases.
2. Complete US1 tests before implementation.
3. Implement summary persistence, threshold selection, fakeable LangGraph summarizer, and context wiring.
4. Validate that requests below the threshold do not summarize and failed summaries remain eligible for retry.

### Incremental Delivery

1. Complete Setup + Foundation.
2. Deliver US1: initial pruning and recent context.
3. Deliver US2: incremental merging and cursor persistence.
4. Deliver US3: committed `summarize` trace event.
5. Run full tests, typecheck, and quickstart scenarios.

## Notes

- `[P]` indicates tasks that can be done concurrently without conflicting file edits.
- `[US]` labels map tasks to the specification's user stories.
- Summary validation uses the existing chars/4 estimator, rounded up, with maximum 150 tokens.
- Never move the cursor or emit an event when summarization fails or the candidate does not validate.
