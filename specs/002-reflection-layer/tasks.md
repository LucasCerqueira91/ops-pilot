# Tasks: Camada Reflection

**Input**: Design documents from `specs/002-reflection-layer/`

**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/reflection-api.md` and `quickstart.md`

**Tests**: Required by the feature specification and project constitution.
Tests MUST be deterministic, use fake models and isolated stores, and MUST NOT
make network calls.

**Organization**: Tasks are grouped by user story so each priority slice can
be implemented and validated independently.

## Phase 1: Setup

**Purpose**: Establish the reflection module and preserve existing behavior.

- [ ] T001 Create the reflection feature structure in `src/agents/reflection.ts`
- [ ] T002 [P] Add reflection feature exports to `src/agents/strategy.ts` if needed for the public contract

## Phase 2: Foundational

**Purpose**: Core contracts required before ANY reflection user story.

**CRITICAL**: No user story implementation can begin until these contracts are ready.

- [ ] T003 Extend `TraceEvent` in `src/agents/trace.ts` to represent reflection critiques with `approved` and `feedback` while preserving existing plan replanning critiques
- [ ] T004 [P] Add Zod schemas for reflection options and critic output in `src/agents/reflection.ts`
- [ ] T005 [P] Define injectable model and timer dependencies for deterministic reflection tests in `src/agents/reflection.ts`
- [ ] T006 Write failing deterministic tests for reflection options and critic output validation in `src/agents/reflection.test.ts`
- [ ] T007 Implement reflection option, critic-output, and empty-answer validation in `src/agents/reflection.ts`

**Checkpoint**: Reflection contracts are ready; base strategies remain unchanged.

## Phase 3: User Story 1 - Revisar automaticamente uma estratégia (Priority: P1) 🎯 MVP

**Goal**: Decorate any `ReasoningStrategy` and validate or regenerate its answer.

**Independent Test**: Run the decorator with a fake base strategy and fake structured model; verify approval, rejection, regeneration limits, trace order, and metric totals without network access.

### Tests for User Story 1

- [ ] T008 [P] [US1] Write approval tests proving that a base result is critiqued once, remains unchanged, and performs no regeneration in `src/agents/reflection.test.ts`
- [ ] T009 [P] [US1] Write rejection tests proving that feedback is used to regenerate, the last result is retained, and zero/positive limits are respected in `src/agents/reflection.test.ts`
- [ ] T010 [P] [US1] Write metric tests proving `llCalls` is base calls plus one critic call per evaluation plus one call per regeneration in `src/agents/reflection.test.ts`
- [ ] T011 [P] [US1] Write error tests for base strategy failures, invalid critic output, empty regenerated answers, and zero/negative/non-integer limits in `src/agents/reflection.test.ts`

### Implementation for User Story 1

- [ ] T012 [US1] Implement `withReflection(strategy, opts)` in `src/agents/reflection.ts`, preserving `name`, `run(input)`, trace events, and the base iteration limit
- [ ] T013 [US1] Execute the base strategy before any critic call and carry its original trace and metrics into the decorator result
- [ ] T014 [US1] Call the critic with the original prompt, sanitized base answer, and observable trace observations in `src/agents/reflection.ts`
- [ ] T015 [US1] Regenerate the answer with critic feedback and observable trace context, stopping at approval or `maxReflections` in `src/agents/reflection.ts`
- [ ] T016 [US1] Append reflection critique events in trace order and sum base, critic, and regeneration LLM calls and execution latency in `src/agents/reflection.ts`

**Checkpoint**: Reflection can decorate ReAct or Plan-and-Execute and is independently testable without network access.

## Phase 4: User Story 2 - Selecionar reflexão na arena (Priority: P1)

**Goal**: Accept `reflect:react` and `reflect:plan-and-execute` as Arena strategies.

**Independent Test**: Parse and execute reflected selections with fake strategies and fake stores; verify invalid selections are rejected and direct strategies remain unchanged.

### Tests for User Story 2

- [ ] T017 [P] [US2] Extend CLI parsing tests for `reflect:react`, `reflect:plan-and-execute`, malformed reflection names, and direct strategy selections in `src/controllers/arena-controller.test.ts`
- [ ] T018 [P] [US2] Write controller tests proving both reflected selections decorate the corresponding base strategies with isolated stores and the same prompt in `src/controllers/arena-controller.test.ts`

### Implementation for User Story 2

- [ ] T019 [US2] Extend strategy names and Zod CLI parsing in `src/agents/strategy.ts` and `src/controllers/arena-controller.ts` for `reflect:react` and `reflect:plan-and-execute`
- [ ] T020 [US2] Create base strategies by name and wrap the selected base with `withReflection` in `src/controllers/arena-controller.ts`
- [ ] T021 [US2] Preserve direct `react` and `plan-and-execute` behavior and ensure no reflection is applied by default
- [ ] T022 [US2] Render reflected names distinctly in Arena output in `src/controllers/arena-controller.ts`

**Checkpoint**: Both reflected modes run through the existing Arena CLI and direct strategies remain backward compatible.

## Phase 5: User Story 3 - Observar o processo de reflexão (Priority: P2)

**Goal**: Present secure, readable reflection critique events in the trace.

**Independent Test**: Format fixed approved and rejected critique events and verify sanitization, ordering, and backward-compatible replanning critiques.

### Tests for User Story 3

- [ ] T023 [P] [US3] Write trace formatter tests for reflection approvals and rejections in `src/views/trace.test.ts`
- [ ] T024 [P] [US3] Add sanitization tests for secrets and private text in reflection feedback and regenerated answers in `src/views/trace.test.ts`
- [ ] T025 [P] [US3] Add backward-compatibility tests for existing summary-only critique events in `src/views/trace.test.ts`

### Implementation for User Story 3

- [ ] T026 [US3] Extend `formatTrace` in `src/views/trace.ts` to distinguish approved and rejected reflection critiques from existing replanning critiques
- [ ] T027 [US3] Ensure reflection trace fields pass `sanitizeTraceText` and `sanitizeTraceValue` before formatting or returning results
- [ ] T028 [US3] Add exact reflection critique event rendering without exposing hidden model reasoning in `src/views/trace.ts`

**Checkpoint**: Reflection is inspectable in the human-readable trace and remains secret-safe.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final validation, documentation, and quality gates.

- [ ] T029 Update CLI usage and reflection examples in `specs/002-reflection-layer/quickstart.md`
- [ ] T030 [P] Add public exports and file references for reflection in `src/agents/strategy.ts` and relevant module barrels
- [ ] T031 Run `npm run test` and resolve deterministic reflection, strategy, trace, and controller failures
- [ ] T032 Run `npm run typecheck` and resolve type or Zod integration failures
- [ ] T033 Run live Arena reflection scenarios only when OpenRouter credentials are available and record the outcome in `specs/002-reflection-layer/quickstart.md`
- [ ] T034 Review git diff and confirm only reflection feature files are changed before commit

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; creates the reflection module entry point.
- **Foundational (Phase 2)**: Depends on Setup; blocks all user stories.
- **User Story 1 (Phase 3)**: Depends on Foundational; MVP decorator behavior.
- **User Story 2 (Phase 4)**: Depends on Foundational and integrates with US1.
- **User Story 3 (Phase 5)**: Depends on the critique trace contract from Foundational and can proceed after US1.
- **Polish (Phase 6)**: Depends on all selected user stories.

### User Story Dependencies

- **US1**: No dependency on US2 or US3; can start after Foundational.
- **US2**: Depends on the decorator public contract from US1 but can have tests prepared after Foundational.
- **US3**: Depends on the trace critique contract and should validate final US1 events.

## Parallel Opportunities

- T002 and T004-T005 can proceed once Setup begins.
- T008-T011 test files share `src/agents/reflection.test.ts`; they should be authored as grouped test changes rather than parallel edits to avoid conflicts.
- T017-T018 controller tests are independent from T023-T025 trace tests and can proceed in parallel.
- T019-T022 controller implementation depends on T012-T016 decorator behavior.
- T031-T032 quality gates run only after implementation is complete.

## Implementation Strategy

### MVP First

1. Complete Setup and Foundational contracts.
2. Implement US1 with deterministic tests.
3. STOP and validate `withReflection` independently.
4. Add US2 Arena selection.
5. Add US3 trace rendering.
6. Run test, typecheck, and optional live validation.
