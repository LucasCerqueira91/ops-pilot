# Tasks: Persistência Real com SQLite

**Input**: Design documents from `specs/004-sqlite-real-persistence/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`,
`contracts/sqlite-ops-api.md` and `quickstart.md`

**Tests**: Required by the feature specification and project constitution.
All SQLite tests MUST run with `:memory:` and without network access.

**Organization**: Tasks are grouped by user story so each story can be
implemented and validated independently.

## Phase 1: Setup

**Purpose**: Prepare SQLite and project configuration.

- [x] T001 Update Node/runtime dependencies and remove active MySQL composition in `package.json` and `src/index.ts`
- [x] T002 [P] Add `OPSPILOT_DB` documentation and SQLite environment example in `.env.exemple` and `specs/004-sqlite-real-persistence/quickstart.md`
- [x] T003 [P] Confirm `data/` is ignored and no SQLite database file is tracked in `.gitignore`
- [x] T004 [P] Add the bench script if absent and ensure it uses memory stores in `package.json` and `src/bench.ts`

## Phase 2: Foundational

**Purpose**: Establish the domain, store contract and SQLite core before user stories.

**CRITICAL**: No user story implementation can begin until this foundation is complete.

- [x] T005 [P] Extend `Incident` and `CreateIncident/Resolve` types with `summary: string | null` and consistent Zod validation in `src/models/domain.ts`
- [x] T006 [P] Extend `OperationsStore` with filtered incident listing and runbook lookup in `src/store/operations-store.ts`
- [x] T007 [P] Define `Runbook` and `IncidentStatusFilter` domain types/schemas in `src/models/domain.ts`
- [x] T008 [P] Extend `OperationsService` with validated incident filtering, incident resolution summary and runbook lookup in `src/services/operations.ts`
- [x] T009 Write `:memory:` tests for DDL, seed counts, idempotency, CHECK constraints and persistence in `src/store/sqlite-ops-store.test.ts`
- [x] T010 Write tests for incident filtering and runbook lookup in `src/store/sqlite-ops-store.test.ts`
- [x] T011 Implement `SqliteOpsStore` constructor, `OPSPILOT_DB` configuration, directory creation and idempotent DDL in `src/store/sqlite-ops-store.ts`
- [x] T012 Implement prepared statements for service, alert, incident and runbook operations in `src/store/sqlite-ops-store.ts`
- [x] T013 Implement SQLite mapping for ISO 8601 timestamps and domain Zod objects in `src/store/sqlite-ops-store.ts`
- [x] T014 Implement idempotent Mercadinho seed for services, alerts and runbooks in `src/store/sqlite-ops-store.ts`
- [x] T015 Implement incident create/list/resolve operations, preserving existing incidents and resolved summaries in `src/store/sqlite-ops-store.ts`

**Checkpoint**: SQLite foundation and store contract are ready; memory store remains available.

## Phase 3: User Story 1 - Persistir operações em SQLite (Priority: P1) 🎯 MVP

**Goal**: Persist services, alerts, incidents and runbooks across server/Arena restarts.

**Independent Test**: Open a file-backed SQLite store, create and resolve an incident, close it, reopen it and verify the state remains while the seed stays idempotent.

### Tests for User Story 1

- [x] T016 [P] [US1] Test `OPSPILOT_DB`, default fallback and `:memory:` isolation in `src/store/sqlite-ops-store.test.ts`
- [x] T017 [P] [US1] Test file reopen persistence and incident resolution summary in `src/store/sqlite-ops-store.test.ts`
- [x] T018 [P] [US1] Test seed idempotency and preservation of unrelated records in `src/store/sqlite-ops-store.test.ts`

### Implementation for User Story 1

- [x] T019 [US1] Export a safe SQLite open factory and close method in `src/store/sqlite-ops-store.ts`
- [x] T020 [US1] Inject `SqliteOpsStore` into the HTTP server composition in `src/index.ts`
- [x] T021 [US1] Inject `SqliteOpsStore` into the Arena composition in `src/controllers/arena-controller.ts`
- [x] T022 [US1] Keep JSON and Sequelize adapters historical but exclude them from active HTTP/Arena composition
- [x] T023 [US1] Update seed tooling to initialize and seed SQLite without truncating existing operational data in `src/store/seed.ts`

**Checkpoint**: HTTP/Arena use real SQLite and file reopen preserves state.

## Phase 4: User Story 2 - Consultar incidentes e runbooks (Priority: P1)

**Goal**: Add incident and runbook tools to the operational agent.

**Independent Test**: Execute all tools over a SQLite `:memory:` store with the seed and verify open/resolved/all filters and runbook not-found behavior.

### Tests for User Story 2

- [x] T024 [P] [US2] Write Zod and store-delegation tests for `list_incidents` in `src/agents/tool.test.ts`
- [x] T025 [P] [US2] Write Zod and store-delegation tests for `consultar_runbook` in `src/agents/tool.test.ts`
- [x] T026 [P] [US2] Test resolution summaries and repeated/unknown incident rejection in store/tool tests

### Implementation for User Story 2

- [x] T027 [US2] Implement `ListIncidentsInputSchema` with `.describe()` and default open in `src/agents/tool.ts`
- [x] T028 [US2] Implement `ConsultarRunbookInputSchema` with `.describe()` in `src/agents/tool.ts`
- [x] T029 [US2] Implement `list_incidents` and `consultar_runbook` tools in `src/agents/tool.ts`
- [x] T030 [US2] Add optional `summary` to `resolve_incident` and revise its Zod description in `src/agents/tool.ts`
- [x] T031 [US2] Expose the five operational tools consistently through agent composition in `src/agents/react.ts` and `src/agents/plan-and-execute.ts`

**Checkpoint**: Agents can list incidents and consult runbooks without inventing records.

## Phase 5: User Story 3 - Manter testes determinísticos em memória (Priority: P1)

**Goal**: Preserve memory store and SQLite memory support for isolated tests and bench scenarios.

**Independent Test**: Run existing tool tests and a bench scenario with memory stores; no SQLite file or network is touched.

### Tests for User Story 3

- [x] T032 [P] [US3] Keep existing memory-store tests deterministic and add multi-store isolation checks in `src/store/memory-store.test.ts`
- [x] T033 [P] [US3] Run tool tests over `MemoryOperationsStore` and a SQLite `:memory:` store in `src/agents/tool.test.ts`
- [x] T034 [P] [US3] Write bench composition tests proving bench scenarios never open `OPSPILOT_DB` in `src/bench.test.ts`

### Implementation for User Story 3

- [x] T035 [US3] Keep `MemoryOperationsStore` as the bench composition and add a bench entry point in `src/bench.ts`
- [x] T036 [US3] Ensure factory functions accept an injected store without opening SQLite in tests and bench in `src/agents/react.ts`, `src/agents/plan-and-execute.ts` and `src/controllers/arena-controller.ts`
- [x] T037 [US3] Update deterministic runbook seed helpers so SQLite and memory stores share identical fixture semantics in `src/store/seed-data.ts`

**Checkpoint**: Bench and tests run offline; real SQLite is only used by active HTTP/Arena composition.

## Phase 6: User Story 4 - Proteger integridade por DDL e schemas (Priority: P2)

**Goal**: Reject invalid closed-domain values in SQLite and Zod.

**Independent Test**: Insert invalid severity/status directly and verify SQLite CHECK constraints reject them; submit invalid tool bodies and verify Zod rejects before SQL.

### Tests for User Story 4

- [x] T038 [P] [US4] Add direct SQL CHECK/FK tests for runbooks, alerts and incidents in `src/store/sqlite-ops-store.test.ts`
- [x] T039 [P] [US4] Add Zod tests for incident filters, severity and nullable incident state in `src/models/domain.test.ts`
- [x] T040 [P] [US4] Verify invalid tool inputs are rejected before store delegation in `src/agents/tool.test.ts`

### Implementation for User Story 4

- [x] T041 [US4] Add CHECK constraints for service slug/name, alert status/severity, incident status/severity and runbook fields in `src/store/sqlite-ops-store.ts`
- [x] T042 [US4] Add SQLite consistency constraints for incident open/resolved and alert firing/resolved invariants
- [x] T043 [US4] Translate SQLite constraint errors and unknown IDs into existing domain errors in `src/store/sqlite-ops-store.ts` and `src/services/operations.ts`

**Checkpoint**: Invalid data cannot enter directly or through tools.

## Phase 7: Tool Description Review

**Purpose**: Satisfy the six-rule tool description requirement across all tools.

- [x] T044 [P] Revise `list_alerts` description and field `.describe()` in `src/agents/tool.ts`
- [x] T045 [P] Revise `open_incident` description and every field `.describe()` in `src/agents/tool.ts`
- [x] T046 [P] Revise `resolve_incident` description and every field `.describe()` in `src/agents/tool.ts`
- [x] T047 [P] Document `list_incidents` and `consultar_runbook` with all six rules in `src/agents/tool.ts`
- [x] T048 Update tool tests to assert descriptions and enum metadata where the framework exposes it in `src/agents/tool.test.ts`

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Final documentation, validation and code quality.

- [ ] T049 [P] Reconcile the Mercadinho service IDs and runbook IDs consistently in `src/store/seed-data.json`, `src/store/sqlite-ops-store.ts` and `specs/004-sqlite-real-persistence/spec.md`
- [x] T050 [P] Update quickstart and architecture documentation for SQLite, `OPSPILOT_DB`, memory and data paths in `specs/004-sqlite-real-persistence/quickstart.md` and `specs/001-agent-reasoning-arena/quickstart.md`
- [x] T051 [P] Remove active MySQL/Sequelize assumptions from current composition and documentation, not necessarily deleting historical adapters
- [x] T052 Run `npm test` and resolve failures
- [x] T053 Run `npm run typecheck` and resolve failures
- [x] T054 Run SQLite real-file smoke test with temporary `OPSPILOT_DB` and record outcome in `specs/004-sqlite-real-persistence/quickstart.md`
- [ ] T055 Run HTTP and Arena smoke tests only with live OpenRouter credentials available
- [x] T056 Review git diff and confirm no SQLite database was generated in the workspace and `data/` is ignored

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; configuration and script preparation.
- **Foundational (Phase 2)**: Depends on Setup; BLOCKS every user story.
- **US1 (Phase 3)**: Depends on Foundation; delivers real SQLite persistence.
- **US2 (Phase 4)**: Depends on Foundation and can integrate after US1 types exist.
- **US3 (Phase 5)**: Depends on Foundation; memory/bench isolation is independent of US1/US2.
- **US4 (Phase 6)**: Depends on SQLite DDL and domain types.
- **Tool Description Review (Phase 7)**: Depends on tools in US2 and existing tools.
- **Polish (Phase 8)**: Depends on all selected stories.

### User Story Dependencies

- **US1**: Requires T005-T015 foundation.
- **US2**: Requires US1 domain/store contract or at minimum T005-T013/T015.
- **US3**: Requires no real composition; can proceed after T005-T008.
- **US4**: Requires foundation DDL and domain validators.

### Parallel Opportunities

- T002-T004 setup tasks are independent.
- T005-T008 foundation contracts can proceed in parallel.
- T016-T018 SQLite persistence tests can proceed in parallel.
- T024-T026 tool tests can proceed in parallel.
- T032-T034 memory/bench tests can proceed in parallel.
- T038-T040 integrity tests can proceed in parallel.
- T044-T047 tool descriptions can proceed in parallel.

## Implementation Strategy

### MVP First

1. Complete Setup and Foundation.
2. Implement US1: real SQLite persistence and active composition.
3. STOP and validate file reopen plus seed idempotency.
4. Implement US2: incident/runbook tools.
5. Implement US3: memory/bench isolation.
6. Implement US4: checks and domain consistency.
7. Complete tool description review and polish.
