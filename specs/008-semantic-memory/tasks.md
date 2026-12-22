# Tasks: Semantic Memory

**Input**: Design documents from `specs/008-semantic-memory/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/chat.openapi.yaml`, `quickstart.md`

**Tests**: Required by the feature specification and project test-first policy. Write focused tests first and verify they fail before implementation.

**Organization**: Tasks are grouped by user story. Story 1 is the MVP; Story 2 adds strict deduplication; Story 3 adds deletion.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add the model inference dependency needed by the feature.

- [X] T001 Add `@huggingface/transformers` with npm in `package.json` and `package-lock.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define the memory record and add user-scoped SQLite persistence used by all stories.

**Checkpoint**: Finish this phase before beginning user story work.

- [X] T002 Add failing schema and memory persistence tests for SQLite and in-memory stores in `src/models/memory.test.ts`, `src/store/sqlite-ops-store.test.ts`, and `src/store/operations-store.test.ts`
- [X] T003 Define Zod memory schemas and record types in `src/models/memory.ts`; enforce the data-model constraints: `id` is generated, unique, and non-empty; `user_id` is non-empty and trimmed; `fact` is trimmed and non-empty and inputs beyond 256 word pieces are truncated by the model with automatic chunking out of scope; `embedding` is exactly 384 finite Float32 values (1,536 bytes); `created_at` is UTC ISO-8601
- [X] T004 Define `MemoryRepository` and add user-scoped memory listing and insertion in `src/store/memory-repository.ts`, `src/store/sqlite-ops-store.ts`, and `src/store/memory-store.ts`; create the idempotent `memories` table with `id`, `user_id`, `fact`, `embedding BLOB`, and `created_at`, a `user_id` index, prepared statements, and `:memory:` support without changing legacy `OperationsStore` adapters

---

## Phase 3: User Story 1 - Relembrar fatos relevantes durante o chat (Priority: P1) 🎯 MVP

**Goal**: Retrieve only relevant facts belonging to the chat's user and add them to the agent prompt.

**Independent Test**: Save a fact through `MemoryStore`, submit a semantically related query for that user, and verify that the fact appears in the strategy input while unrelated or other-user facts do not.

### Tests and Implementation for User Story 1

> Write tests first and confirm they fail before implementing the behavior.

- [X] T005 [US1] Add failing embedding tests for lazy singleton initialization, mean pooling, normalization, 384 finite values, and surfaced loader errors in `src/memory/embeddings.test.ts`
- [X] T006 [US1] Implement the lazy shared local feature-extraction pipeline with `Xenova/all-MiniLM-L6-v2`, mean pooling, normalization, and validated 384-value output in `src/memory/embeddings.ts`
- [X] T007 [P] [US1] Add failing `MemoryStore` tests for remember/recall, per-user selection, inclusive `0.3` recall threshold, dot-product ordering, and top-three results in `src/memory/memory-store.test.ts`
- [X] T008 [P] [US1] Add an opt-in real-model integration test for the no-common-words Portuguese pair in `src/memory/memory-store.integration.test.ts`; gate model download/inference behind `OPSPILOT_TEST_LOCAL_EMBEDDINGS=1`
- [X] T009 [P] [US1] Add failing prompt-composition tests for labeled recalled facts and unchanged prompts when recall is empty in `src/services/prompt-composer.test.ts`
- [X] T010 [P] [US1] Add failing memory-context strategy tests for ReAct and Plan-and-Execute in `src/agents/react.test.ts` and `src/agents/plan-and-execute.test.ts`
- [X] T011 [P] [US1] Add failing chat tests for required `userId`, rejection before strategy execution, and forwarding the valid ID in `src/http/chat.test.ts`
- [X] T012 [P] [US1] Implement `MemoryStore.remember` and `MemoryStore.recall` using the embedding provider and user-scoped `OperationsStore` operations in `src/memory/memory-store.ts`; recall at most three facts with dot product and include scores `>= 0.3`
- [X] T013 [P] [US1] Extend `PromptComposer` to add a clearly labeled memory-context section without changing existing history behavior in `src/services/prompt-composer.ts`
- [X] T014 [US1] Pass optional `userId` through `StrategyInput` and integrate `MemoryStore` recall before model execution in `src/agents/strategy.ts`, `src/agents/react.ts`, `src/agents/plan-and-execute.ts`, and `src/index.ts`; strategies called without an ID must preserve existing behavior
- [X] T015 [US1] Require and Zod-validate `userId` in `POST /chat`, forward it from the controller to the strategy, and preserve existing response/error contracts in `src/http/chat.ts` and `src/controllers/chat-controller.ts`

**Checkpoint**: A valid `/chat` call injects only its user's relevant facts; a no-overlap semantic retrieval test passes.

---

## Phase 4: User Story 2 - Guardar memórias pessoais sem duplicação (Priority: P1)

**Goal**: Prevent near-duplicate facts for the same user while keeping other users' memories isolated.

**Independent Test**: Remember two facts for one user and one for another; verify a same-user score strictly above `0.92` does not add a record, a score exactly `0.92` does, and neither user's recall contains the other's facts.

### Tests for User Story 2

> Write tests first and confirm they fail before implementing the behavior.

- [X] T016 [P] [US2] Add failing deduplication boundary and cross-user tests to `src/memory/memory-store.test.ts`, including scores `> 0.92` and exactly `0.92`
- [X] T017 [P] [US2] Add a failing SQLite atomicity test for same-user deduplication and a control case for a different `user_id` in `src/store/sqlite-ops-store.test.ts`

### Implementation for User Story 2

- [X] T018 [US2] Implement atomic user-scoped duplicate detection and insertion above the strict `0.92` threshold in `src/store/memory-repository.ts`, `src/store/sqlite-ops-store.ts`, `src/store/memory-store.ts`, and `src/memory/memory-store.ts`; compare only records for the same `user_id`

**Checkpoint**: Duplicate facts above the strict threshold are not inserted; the exact boundary and other-user cases behave as specified.

---

## Phase 5: User Story 3 - Esquecer uma memória (Priority: P2)

**Goal**: Remove a selected memory only from its owning user's namespace.

**Independent Test**: Forget one of two memories and verify it is no longer recalled; attempting to forget another user's ID leaves that record unchanged and does not reveal whether it exists.

### Tests for User Story 3

> Write tests first and confirm they fail before implementing the behavior.

- [X] T019 [US3] Add failing tests for successful forget, repeated/missing IDs, and foreign-user IDs in `src/memory/memory-store.test.ts` and `src/store/sqlite-ops-store.test.ts`

### Implementation for User Story 3

- [X] T020 [US3] Implement deletion scoped by both memory ID and `user_id` in `src/store/memory-repository.ts`, `src/store/sqlite-ops-store.ts`, `src/store/memory-store.ts`, and `src/memory/memory-store.ts`; return the same non-disclosing result for absent and foreign IDs

**Checkpoint**: Forgetting one user's memory cannot remove or disclose another user's memory.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Verify the full implementation and document model and identity limitations.

- [X] T021 Update the opt-in local-model test, required `userId`, trusted-caller limitation, and first-use model cache behavior in `specs/008-semantic-memory/quickstart.md` and `specs/008-semantic-memory/contracts/chat.openapi.yaml`
- [X] T022 Run `npm run test`, `npm run typecheck`, and scenarios in `specs/008-semantic-memory/quickstart.md`; fix failures in the feature files before declaring completion

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No prerequisites.
- **Foundational (Phase 2)**: Depends on Setup; blocks all user stories.
- **User Story 1 (Phase 3)**: Depends on Foundational; independently delivers semantic recall in chat.
- **User Story 2 (Phase 4)**: Depends on User Story 1 because it extends the implemented remember path with atomic deduplication.
- **User Story 3 (Phase 5)**: Depends on User Story 1 for the memory service and on User Story 2 to avoid concurrent edits to the same persistence/service files.
- **Polish (Phase 6)**: Depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: Depends only on Setup and Foundational phases.
- **US2 (P1)**: Depends on US1's `MemoryStore.remember` and user-scoped persistence operations.
- **US3 (P2)**: Depends on US1's memory record and service; execute after US2 because both extend the same store and service contracts.

### Within Each User Story

- Write and run the focused tests before implementation; verify the new assertions fail for the expected reason.
- Define schemas and persistence contracts before services.
- Implement embedding generation before semantic memory operations.
- Implement service and prompt composition before agent/chat integration.
- Run the independent test criteria at each story checkpoint.

### Parallel Opportunities

- After T006, US1 test authoring tasks **T007, T008, T009, T010, and T011** can proceed in parallel because they modify separate test files.
- In US2, **T016** and **T017** can proceed in parallel because they cover distinct service and SQLite test files.
- US1 service, prompt, strategy, and HTTP implementation tasks remain ordered by their test and interface dependencies.
- US2 and US3 are intentionally sequential because both change the same memory/store interfaces.

---

## Parallel Examples

### User Story 1

```text
After T006, launch together:
T007 - MemoryStore unit tests in src/memory/memory-store.test.ts
T008 - Real-model integration test in src/memory/memory-store.integration.test.ts
T009 - Prompt composition tests in src/services/prompt-composer.test.ts
T010 - Strategy tests in src/agents/react.test.ts and src/agents/plan-and-execute.test.ts
T011 - Chat request tests in src/http/chat.test.ts
```

### User Story 2

```text
After US1 checkpoint, launch together:
T016 - Deduplication boundary tests in src/memory/memory-store.test.ts
T017 - SQLite transaction tests in src/store/sqlite-ops-store.test.ts
```

### User Story 3

```text
T019 is the single test task for the scoped deletion contract; implement T020 only after it fails as expected.
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Complete Setup and Foundational phases.
2. Complete User Story 1, including the internal `remember` operation needed to seed a relevant fact and the `/chat` recall path.
3. Validate deterministic no-overlap retrieval, the opt-in Portuguese real-model check, user isolation, and chat prompt injection.
4. Stop for review before adding deduplication and forget behavior.

### Incremental Delivery

1. Deliver US1 for per-user recall in chat.
2. Add US2 strict deduplication while retaining US1 behavior.
3. Add US3 scoped forgetting while retaining previous behavior.
4. Complete full tests, typecheck, and quickstart validation before marking the feature done.
