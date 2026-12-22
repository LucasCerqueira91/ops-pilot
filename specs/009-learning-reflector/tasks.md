# Tasks: Refletor de aprendizado

**Input**: Design documents from `specs/009-learning-reflector/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/agent-learning.yaml`, `quickstart.md`

**Tests**: Required by the feature specification, the user request, and the project test-first policy. Write focused tests first and verify they fail before implementation.

**Organization**: Tasks are grouped by user story. Story 1 is the MVP for durable learning. Story 2 adds rejection of one-off requests, secrets, and unsafe logs. Story 3 adds `forget_preference` with per-user isolation.

**Constraints to preserve**: reuse the existing `MemoryStore` and SQLite persistence; do not add an HTTP endpoint, table, dependency, or queue; keep learning policy out of `src/http/chat.ts` and `src/controllers/chat-controller.ts`; do not create or switch to the planned `009-learning-reflector` branch as part of these tasks.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (`US1`, `US2`, `US3`)
- Include exact file paths in descriptions

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the existing TypeScript project can host the feature without new infrastructure.

- [X] T001 Confirm `package.json` keeps the existing `npm run test` and `npm run typecheck` scripts and that this feature will reuse `src/memory/memory-store.ts` and `src/store/memory-repository.ts` without adding a package, queue, table, or HTTP field

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define the strict learning and forget contracts used by every story, and expose user-scoped memory listing already provided by persistence.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 Add failing contract tests for the learning decision `{ hasLearning, fact }` and the forget input `{ preference }` in `src/agents/learning-reflector.test.ts` and `src/agents/memory-tools.test.ts`; assert `hasLearning` is a required boolean, `fact` is required text that is empty if `hasLearning` is false and non-empty if true, `preference` is required, trimmed, non-empty text, extra fields are rejected, and neither contract accepts `userId` or a memory `id`
- [X] T003 Implement the strict Zod schemas for `{ hasLearning, fact }` in `src/agents/learning-reflector.ts` and `{ preference }` in `src/agents/memory-tools.ts`; keep `userId` injected from the validated chat request and never produced by the model or accepted as a tool argument
- [X] T004 [P] Add failing tests for user-scoped memory listing in `src/memory/memory-store.test.ts`; listing must return only the requested user's records and must not reveal another user's memories
- [X] T005 Expose user-scoped listing on `src/memory/memory-store.ts` by reusing `MemoryRepository.listMemories` in `src/store/memory-repository.ts`; do not add SQL, a table, or a new persistence adapter

**Checkpoint**: Shared schemas and user-scoped listing are ready; user story implementation can begin.

---

## Phase 3: User Story 1 - Aprender contexto durável (Priority: P1) 🎯 MVP

**Goal**: After a successful chat response, extract at most one durable fact from the latest user message and remember it asynchronously for the validated `userId` without delaying the answer.

**Independent Test**: Send a message that declares a persistent preference, receive the response, and verify that after asynchronous processing the corresponding memory is available only to the same user.

### Tests for User Story 1

> Write these tests FIRST and ensure they FAIL before implementation.

- [X] T006 [US1] Add failing durable-learning tests in `src/agents/learning-reflector.test.ts` for valid `{ hasLearning: true, fact }`, `{ hasLearning: false, fact: "" }`, latest-user-message-only extraction, ignored history and assistant answer, at most one remember attempt, existing `MemoryStore.remember` deduplication, and association only with the validated `userId`
- [X] T007 [US1] Add failing non-blocking and isolation tests in `src/agents/learning-reflector.test.ts` proving the strategy response is returned without awaiting extraction or `remember`, delayed or failed background work does not change the answer, a missing or invalid `userId` starts no learning, and another user's memories stay unchanged
- [X] T008 [P] [US1] Add failing registry tests in `src/agents/registry.test.ts` proving learning wraps the fully resolved strategy after optional reflection, runs once on the final answer, and does not run when the strategy fails before producing a response
- [X] T009 [P] [US1] Add failing chat contract tests in `src/http/chat.test.ts` proving `POST /chat` request and response fields stay unchanged and that learning policy is not implemented in `src/http/chat.ts` or `src/controllers/chat-controller.ts`

### Implementation for User Story 1

- [X] T010 [US1] Implement structured extraction in `src/agents/learning-reflector.ts` with `createModel`/`withStructuredOutput` and the strict `{ hasLearning, fact }` schema; evaluate only the latest user message from `StrategyInput.prompt`, never history or the assistant answer, and skip learning when `userId` is missing or invalid
- [X] T011 [US1] Schedule at most one asynchronous `MemoryStore.remember` call in `src/agents/learning-reflector.ts` only when the structured output is valid and `hasLearning` is true; inject the validated `userId`, return the strategy result without awaiting extraction or persistence, handle every rejection explicitly, and log only a stable error category without the source message, fact, model response, or raw exception text
- [X] T012 [US1] Wrap chat strategies after optional `withReflection` in `src/index.ts` so ReAct, Plan-and-Execute, and reflected variants learn from the final answer; leave arena and bench registries unchanged and keep `src/http/chat.ts` and `src/controllers/chat-controller.ts` free of learning policy

**Checkpoint**: A durable preference from the latest user message is remembered asynchronously for the same user only; the chat response is not delayed.

---

## Phase 4: User Story 2 - Evitar aprendizado inadequado (Priority: P1)

**Goal**: Never persist one-off requests, transient state, or secrets, and never write message, fact, or credential contents to logs.

**Independent Test**: Evaluate messages with one-off actions, passwords, tokens, and private keys; confirm none of them create a memory, while a non-sensitive durable preference can still be learned.

### Tests for User Story 2

> Write these tests FIRST and ensure they FAIL before implementation.

- [X] T013 [P] [US2] Add failing pure-policy tests in `src/memory/learning-policy.test.ts` for durable preferences that may be learned and for one-off requests, single-run instructions, and transient incident state that must be rejected; quote the data-model rule that `fact` is trimmed, non-empty text, at most one fact is proposed per message, and must not contain credentials
- [X] T014 [US2] Add failing secret-screening tests in `src/memory/learning-policy.test.ts` and `src/agents/learning-reflector.test.ts` for passwords, access tokens, private-key blocks, and other recognizable credentials; the extra extractor call must be skipped for recognizable secret-bearing input, and a candidate that contains or reproduces a secret must not be persisted even if structured output marks it durable
- [X] T015 [US2] Add failing invalid-output and safe-logging tests in `src/agents/learning-reflector.test.ts` for malformed structured output, `hasLearning: false` with a non-empty fact, `hasLearning: true` with an empty fact, extra fields, extraction failure, and persistence failure; no memory is written, the user response stays unchanged, and logs contain only a safe category without the original message, fact, or credential

### Implementation for User Story 2

- [X] T016 [US2] Implement pure durable and sensitive-content checks in `src/memory/learning-policy.ts`; reject credentials, one-off requests, and transient state, and keep the checks free of model, memory, and HTTP I/O
- [X] T017 [US2] Apply the local pre-screen on the latest user message before the additional model call and re-check the candidate fact before persistence in `src/agents/learning-reflector.ts`; ignore invalid output, one-off requests, and identifiable secrets, and keep failure logs free of message, fact, and secret contents

**Checkpoint**: One-off requests and secrets never become memories; unsafe or invalid learning attempts are observable without leaking content.

---

## Phase 5: User Story 3 - Esquecer uma preferência aprendida (Priority: P2)

**Goal**: Let the current user ask the agent to forget one learned preference, removing only a unique match in that user's namespace.

**Independent Test**: Learn a preference, ask the assistant to forget it, and verify it no longer appears in later retrievals, while other memories and other users' memories remain unchanged.

### Tests for User Story 3

> Write these tests FIRST and ensure they FAIL before implementation.

- [X] T018 [US3] Add failing `forget_preference` tests in `src/agents/memory-tools.test.ts` for a unique owner-matched removal, `not_found`, `ambiguous`, and batch or unspecified targets; deletion occurs only for exactly one candidate, no-match and ambiguous outcomes do not mutate memory, and the tool result values are `removed`, `not_found`, or `ambiguous`
- [X] T019 [US3] Add failing isolation tests in `src/agents/memory-tools.test.ts` proving the tool schema rejects `userId` and memory `id`, lookup and deletion use only the injected current-user identity, another user's preference stays intact, and the tool result does not reveal whether a foreign preference exists
- [X] T020 [P] [US3] Add failing strategy tests in `src/agents/react.test.ts` proving `forget_preference` is offered only when a validated `userId` is present and that the tool can remove the current user's unique match
- [X] T021 [P] [US3] Add failing strategy tests in `src/agents/plan-and-execute.test.ts` proving `forget_preference` is an allowed action only with a validated `userId` and that ambiguous or missing matches leave memories unchanged

### Implementation for User Story 3

- [X] T022 [US3] Implement the `forget_preference` agent tool in `src/agents/memory-tools.ts` with `preference` as the only argument; inject the validated `userId`, retrieve candidates only for that user through `src/memory/memory-store.ts`, delete by memory `id` and owner only when exactly one candidate matches, and return `not_found` or `ambiguous` without mutation otherwise
- [X] T023 [US3] Register `forget_preference` in `src/agents/react.ts` and `src/agents/plan-and-execute.ts`, including tool wiring, Plan-and-Execute allowed actions, prompts, and trace tool names in `src/agents/trace.ts`; make the tool available only when a validated `userId` is present and pass `MemoryStore` from `src/index.ts` without adding an HTTP endpoint

**Checkpoint**: A unique current-user preference can be forgotten; missing, ambiguous, and foreign-user requests delete nothing and do not leak another user's data.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Verify the full feature, preserve existing chat behavior, and confirm the documented constraints.

- [X] T024 Confirm `src/http/chat.ts`, `src/controllers/chat-controller.ts`, `src/arena.ts`, and `src/bench.ts` keep the public `/chat` contract and arena/bench flows unchanged, and that no new endpoint, table, dependency, or queue was added in `package.json` or `src/store/sqlite-ops-store.ts`
- [X] T025 Run `npm run test` and `npm run typecheck`, then execute the automated scenarios in `specs/009-learning-reflector/quickstart.md`; fix failures in the feature files before declaring completion

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; confirm existing scripts and reuse constraints.
- **Foundational (Phase 2)**: Depends on Setup; blocks all user stories.
- **User Story 1 (Phase 3)**: Depends on Foundational; independently delivers durable asynchronous learning.
- **User Story 2 (Phase 4)**: Depends on User Story 1 because it screens the implemented extraction and persistence path.
- **User Story 3 (Phase 5)**: Depends on Foundational listing and schemas; execute after User Story 2 so strategy files are not edited concurrently with learning integration.
- **Polish (Phase 6)**: Depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: Depends only on Setup and Foundational phases.
- **US2 (P1)**: Depends on US1's learning wrapper and `MemoryStore.remember` path.
- **US3 (P2)**: Depends on Foundational user-scoped listing; independently testable with a seeded `MemoryStore`, then wired into the same strategies used by US1.

### Within Each User Story

- Tests MUST be written and FAIL before implementation.
- Shared schemas and listing before story services.
- Pure policy before applying screens in the learning wrapper.
- Core tool implementation before strategy registration.
- Story complete before moving to the next priority.

### Parallel Opportunities

- After T001, T002 and T004 can run in parallel because they edit different test files; T003 depends on T002, and T005 depends on T004.
- After Foundational, T008 and T009 can run in parallel with each other; T006 and T007 stay sequential because both edit `src/agents/learning-reflector.test.ts`.
- After the US1 checkpoint, T013 can run in parallel with later US2 work on other files; T014 and T015 stay sequential because they share `src/memory/learning-policy.test.ts` and/or `src/agents/learning-reflector.test.ts`.
- After the US2 checkpoint, T020 and T021 can run in parallel; T018 and T019 stay sequential because both edit `src/agents/memory-tools.test.ts`.

---

## Parallel Example: User Story 1

```text
After Foundational, launch together:
T008 - Registry wrapping tests in src/agents/registry.test.ts
T009 - Unchanged chat contract tests in src/http/chat.test.ts

Then, in src/agents/learning-reflector.test.ts:
T006 - Durable learning, latest-message-only extraction, and user-scoped remember
T007 - Non-blocking response, background failure, and missing userId
```

## Parallel Example: User Story 2

```text
After US1 checkpoint:
T013 - Durable vs one-off policy tests in src/memory/learning-policy.test.ts
T015 - Invalid output and payload-free logging tests in src/agents/learning-reflector.test.ts
```

## Parallel Example: User Story 3

```text
After Foundational listing exists:
T020 - ReAct forget_preference tests in src/agents/react.test.ts
T021 - Plan-and-Execute forget_preference tests in src/agents/plan-and-execute.test.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational.
3. Complete Phase 3: User Story 1.
4. **STOP and VALIDATE**: durable learning is user-scoped and does not delay the chat response.
5. Stop for review before adding rejection policy and `forget_preference`.

### Incremental Delivery

1. Complete Setup + Foundational → contracts and listing ready.
2. Add User Story 1 → durable asynchronous learning (MVP).
3. Add User Story 2 → reject one-off requests, secrets, and unsafe logs.
4. Add User Story 3 → `forget_preference` with unique-match deletion and user isolation.
5. Complete polish, `npm run test`, and `npm run typecheck`.

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together.
2. Once Foundational is done:
   - Developer A: User Story 1, then User Story 2 on the learning wrapper.
   - Developer B: User Story 3 tool tests and implementation, then strategy wiring after US2.
3. Finish with the shared polish tasks.

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- Do not commit unless explicitly requested
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, and putting learning policy in the HTTP route
