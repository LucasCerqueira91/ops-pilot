# Tasks: Status de Provedores Externos

**Input**: Design documents from `specs/005-external-provider-status/`

**Prerequisites**: `spec.md`, `plan.md` e `research.md` aprovados.

**Tests**: Obrigatórios pela spec e pela Constituição OpsPilot. Usar `node:test`
via `tsx`; todos os testes de status devem usar fetch fake e não acessar rede
real.

**Organization**: Tarefas agrupadas por história de usuário; testes devem ser
escritos antes da implementação correspondente.

## Phase 1: User Story 1 - Consultar status do provedor (Priority: P1)

**Goal**: Disponibilizar uma tool que consulte GitHub ou Cloudflare usando URLs
fixas, valide o payload remoto e devolva uma única linha compacta.

**Independent Test**: Invocar a tool com fetch fake para cada provedor e validar
o endpoint consultado, default GitHub, schema de entrada, validação do payload
e o resultado `indicator: description` sem campos extras.

### Tests for User Story 1

- [x] T001 Write tests for `CheckProviderStatusInputSchema` and
  `check_provider_status` covering default/enum/descriptions, both exact URLs,
  Zod validation before fetch, successful response formatting, ignored extra
  fields, empty/wrong-type fields, malformed JSON, HTTP 4xx and safe error
  output in `src/agents/tool.test.ts`

### Implementation for User Story 1

- [x] T002 Implement the provider input and response Zod schemas, fixed provider
  URL map, injected fetch option, compact success output, and safe expected-error
  results in `src/agents/tool.ts` (depends on T001)

**Checkpoint**: A valid status response is available as a compact tool result;
invalid provider input does not invoke fetch.

## Phase 2: User Story 2 - Limitar e repetir falhas transitórias (Priority: P1)

**Goal**: Garantir timeout de cinco segundos em cada tentativa e repetir uma
única vez somente em timeout, falha de rede ou HTTP 5xx.

**Independent Test**: Com fetch fake, conferir número de tentativas, novo sinal
por tentativa, sucesso depois de retry e retorno final seguro quando ambas as
tentativas falham.

### Tests for User Story 2

- [x] T003 Add deterministic tests for timeout, network rejection and HTTP 5xx
  retry; assert at most two total attempts, a fresh `AbortSignal` per attempt,
  success after retry and safe final errors; assert no retry for 4xx, other
  non-5xx HTTP statuses, malformed JSON or Zod-invalid payload in
  `src/agents/tool.test.ts`

### Implementation for User Story 2

- [x] T004 Implement the bounded two-attempt policy with
  `AbortSignal.timeout(5000)` per fetch, retry classification for timeout/network
  and 5xx only, and immediate safe results for non-retryable failures in
  `src/agents/tool.ts` (depends on T003)

**Checkpoint**: Transient failures retry no more than once; invalid responses
and non-retryable statuses stop immediately.

## Phase 3: User Story 3 - Usar resultado compacto nas estratégias (Priority: P2)

**Goal**: Expor a tool em ReAct e Plan-and-Execute e registrar apenas o texto
compacto ou a mensagem segura como observação, sem modificar dados persistidos.

**Independent Test**: Executar ambas as estratégias com dependências fake e
fetch fake; confirmar ação/observação da tool e ausência de alterações em
serviços, alertas e incidentes.

### Tests for User Story 3

- [x] T005 Write a deterministic ReAct integration test proving the provider
  tool is available, fetch injection reaches it, and action/observation trace
  contains only compact status or safe error text in `src/agents/react.test.ts`
- [x] T006 Write a deterministic Plan-and-Execute integration test covering the
  provider execution schema, prompt/tool dispatch, fetch injection and compact
  observation; assert the store snapshot is unchanged in
  `src/agents/plan-and-execute.test.ts`

### Implementation for User Story 3

- [x] T007 Propagate the injectable fetch option to `createOpsTools` and add
  `check_provider_status` to ReAct trace action/observation name validation in
  `src/agents/react.ts` (depends on T002, T005)
- [x] T008 Add `check_provider_status` to Plan-and-Execute's execution schema,
  planner tool list, dispatch, and fetch-injected tool composition in
  `src/agents/plan-and-execute.ts` (depends on T002, T006)

**Checkpoint**: Both strategies can call the tool offline in tests, and traces
never include raw provider JSON.

## Phase 4: Polish & Validation

**Purpose**: Verify the complete feature, offline test boundary and project
quality gates.

- [x] T009 Review tool/field descriptions for when-to-use guidance and provider
  selection rationale in `src/agents/tool.ts`
- [x] T010 Run `npm run test` and resolve regressions
- [x] T011 Run `npm run typecheck` and resolve type errors
- [x] T012 Review the final diff to confirm there are no live network calls,
  credentials, persistence changes or unrelated edits

## Dependencies & Execution Order

### Phase Dependencies

- **US1 (Phase 1)**: Starts immediately; establishes the public tool contract.
- **US2 (Phase 2)**: Depends on the tool contract from US1; expands test coverage
  before completing the retry implementation.
- **US3 (Phase 3)**: Depends on the tool factory and fetch injection from US1/US2.
  The strategy tests must precede their corresponding strategy changes.
- **Polish (Phase 4)**: Depends on all selected stories.

### User Story Dependencies

- **US1**: No dependencies on other stories.
- **US2**: Requires the status request and error-result behavior from US1.
- **US3**: Requires the tool contract and injectable fetch; does not change or
  depend on the operational store contract.

### Within Each User Story

- Write deterministic tests before implementing the behavior they cover.
- Keep provider URL mapping, transport, retry and formatting at the tool
  boundary; do not add domain/store state.
- Do not parallelize tasks that edit the same file. T005/T006 may be developed
  in parallel because they use separate test files; T007/T008 may be developed
  in parallel after both integration tests are in place.
- All tests must use injected fakes; do not call public endpoints from the test
  suite.

### Dependency Graph

```text
T001 → T002 → T003 → T004 ─┬→ T005 → T007 ─┐
                            └→ T006 → T008 ─┴→ T009 → T010 → T011 → T012
```

## Implementation Strategy

### MVP First

1. Write and run the tool contract tests with fake fetch.
2. Implement the two providers, schema validation and compact successful result.
3. Add retry tests and implementation, then validate the exact retry boundary.
4. Integrate both strategies with deterministic fakes and verify trace output.
5. Run the full test suite and typecheck before considering the feature complete.

## Notes

- Task checkboxes remain complete porque a implementação e validação estão
  finalizadas.
- No new package, API key, database migration, or operational state is required.
- Expected external failures become safe tool-result strings; programming errors
  must not be hidden by a broad catch-all.
