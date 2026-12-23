# Tasks: Context Token Metrics

**Input**: Design documents from `/specs/001-context-token-metrics/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/chat-metrics.schema.json](./contracts/chat-metrics.schema.json)

**Tests**: Testes obrigatórios pela especificação; escrever testes antes da implementação em cada história.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Maps tasks to US1, US2 or US3
- Include exact file paths in descriptions

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Verify the feature structure and active plan in `specs/001-context-token-metrics/`
- [X] T002 [P] Verify Node.js, TypeScript, LangChain and test commands in `package.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared token types and pure estimation utilities required by every story.

- [X] T003 [P] Add failing unit tests for `estimateTokens(chars/4)`, non-empty ceil behavior and malformed usage payload fallback in `src/context/tokens.test.ts`
- [X] T004 Implement `PromptTokenUsage`, `ContextBreakdown`, `estimateTokens(text)`, usage extraction and safe normalization in `src/context/tokens.ts`
- [X] T005 [P] Extend strategy metric types with optional real prompt usage in `src/agents/strategy.ts`

**Checkpoint**: Token estimation and usage normalization are ready for all user stories.

---

## Phase 3: User Story 1 - Inspect real prompt usage (Priority: P1) 🎯 MVP

**Goal**: Return the provider-reported prompt token count in `/chat`, with an explicitly estimated fallback.

**Independent Test**: A chat request with real usage metadata exposes the exact value; a missing usage payload exposes a safe estimate and no HTTP failure.

### Tests for User Story 1

- [X] T006 [P] [US1] Add callback tests for real `input_tokens`, alternate recognized usage fields and malformed usage in `src/agents/model.test.ts`
- [X] T007 [P] [US1] Add `/chat` tests for real `promptTokens`, estimated fallback and isolation of metric errors in `src/http/chat.test.ts`

### Implementation for User Story 1

- [X] T008 [US1] Extend `LogicalModelCallCounter` to capture real input usage in `src/agents/model.ts`
- [X] T009 [US1] Propagate `promptTokenUsage` through ReAct metrics in `src/agents/react.ts`
- [X] T010 [US1] Propagate `promptTokenUsage` through plan-and-execute metrics in `src/agents/plan-and-execute.ts`
- [X] T011 [US1] Preserve prompt usage in reflection metrics in `src/agents/reflection.ts`
- [X] T012 [US1] Normalize and expose `promptTokens` plus `promptTokenUsage` in `src/controllers/chat-controller.ts`

**Checkpoint**: US1 independently demonstrates real or estimated prompt token metrics in `/chat`.

---

## Phase 4: User Story 2 - Diagnose context composition (Priority: P2)

**Goal**: Expose estimated token usage for system, history, current request and operational context.

**Independent Test**: `/chat` response contains every breakdown source, zeroes are valid, and breakdown values are non-negative and consistent.

### Tests for User Story 2

- [X] T013 [P] [US2] Add pure breakdown tests for empty and populated sources in `src/context/tokens.test.ts`
- [X] T014 [P] [US2] Add `/chat` contract assertions for `contextBreakdown` in `src/http/chat.test.ts`

### Implementation for User Story 2

- [X] T015 [US2] Implement `estimateContextBreakdown(system, history, currentRequest, operational)` in `src/context/tokens.ts`
- [X] T016 [US2] Build system/history/request/operational source inputs in `src/controllers/chat-controller.ts`
- [X] T017 [US2] Validate the normalized chat metric shape against the additive contract in `src/controllers/chat-controller.ts`

**Checkpoint**: US1 and US2 provide real/estimated prompt usage and a source breakdown independently of script tooling.

---

## Phase 5: User Story 3 - Observe tokens across a long conversation (Priority: P3)

**Goal**: Print prompt token metrics and their real/estimated source for every completed turn.

**Independent Test**: Run the 30-turn script and verify one prompt token line per completed turn with an explicit source.

### Tests for User Story 3

- [X] T018 [P] [US3] Add test coverage for parsing real and fallback prompt metrics in `src/http/chat.test.ts`
- [X] T019 [P] [US3] Add a script-level test that verifies 30-turn output format and per-turn `promptTokens`/source printing in `src/http/conversa-longa.test.ts`

### Implementation for User Story 3

- [X] T020 [US3] Update `scripts/conversa-longa.sh` to print `promptTokens` and `promptTokenUsage.source` for every turn
- [X] T021 [US3] Preserve the estimated local request/response fields while clearly labeling fallback when real usage is absent in `scripts/conversa-longa.sh`

**Checkpoint**: All three stories are functional and the long-conversation script reports every turn.

---

## Phase N: Polish & Cross-Cutting Concerns

- [X] T022 [P] Update the validation guide with real and estimated metric scenarios in `specs/001-context-token-metrics/quickstart.md`
- [X] T023 [P] Add or update focused tests for ReAct and plan-and-execute metric propagation in `src/agents/react.test.ts` and `src/agents/plan-and-execute.test.ts`
- [X] T024 Run `npm run test` and `npm run typecheck`
- [X] T025 Run focused `/chat` and long-conversation validation described in `specs/001-context-token-metrics/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories.
- **User Story 1 (Phase 3)**: Depends on Phase 2.
- **User Story 2 (Phase 4)**: Depends on Phase 2; may integrate with US1 but remains testable independently.
- **User Story 3 (Phase 5)**: Depends on US1 metric shape and Phase 2.
- **Polish (Phase N)**: Depends on all selected stories.

### Within Each User Story

- Write tests first and ensure they fail.
- Implement model/utility types before strategy/controller integration.
- Complete story checkpoint before moving to the next priority.

## Parallel Opportunities

- T003 can run parallel with T002.
- T006 and T007 can run in parallel.
- T013 and T014 can run in parallel.
- T018 and T019 can run in parallel.
- T022 and T023 can run in parallel.

## Parallel Example: User Story 1

```text
T006: Callback usage tests in src/agents/model.test.ts
T007: /chat real/fallback tests in src/http/chat.test.ts
T008: Callback implementation in src/agents/model.ts
T009: ReAct propagation in src/agents/react.ts
T010: Plan-and-execute propagation in src/agents/plan-and-execute.ts
T011: Reflection propagation in src/agents/reflection.ts
T012: Controller normalization in src/controllers/chat-controller.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phases 1 and 2.
2. Complete Phase 3: User Story 1.
3. Run real/fallback `/chat` tests independently.
4. Stop and validate before breakdown or script work.

### Incremental Delivery

1. Complete Setup + Foundational.
2. Add User Story 1: real prompt usage MVP.
3. Add User Story 2: source breakdown.
4. Add User Story 3: turn-by-turn script output.
5. Run full tests and quickstart validation.

## Notes

- [P] tasks = different files and no dependency on incomplete tasks.
- [US] labels map tasks to the three feature stories.
- Commit only after `npm run test` and `npm run typecheck` pass.
