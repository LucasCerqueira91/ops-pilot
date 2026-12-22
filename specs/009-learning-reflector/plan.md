# Implementation Plan: Refletor de aprendizado

**Branch**: `009-learning-reflector` (planned; current Git branch is `master`) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/009-learning-reflector/spec.md`

## Summary

After each successful chat strategy response, an outer agent decorator evaluates
only that request's latest user message with the configured model's structured
output. A locally screened, valid durable fact is sent to the existing
per-user `MemoryStore.remember` operation without awaiting it in the response
path. The same chat strategies receive a `forget_preference` tool that uses the
validated request identity, retrieves only that user's candidates, and deletes
only a unique match through the existing memory service.

The learning wrapper must enclose the fully resolved strategy, including
optional answer reflection, so it runs once on the final answer rather than on
an intermediate attempt. No HTTP request or response fields, memory table, or
new runtime dependency are required.

## Technical Context

**Language/Version**: TypeScript ESM, Node.js >=22.13, strict mode.

**Primary Dependencies**: Existing `@langchain/openai` `ChatOpenAI` through
`createModel` (OpenRouter), `@langchain/langgraph`, `@langchain/core`, Zod, and
the existing `MemoryStore`. No new package is planned.

**Storage**: Existing SQLite `memories` table through `SqliteOpsStore` and the
`MemoryRepository` interface. No schema migration or new table is needed.

**Testing**: `node:test` through `tsx`; run `npm run test` and
`npm run typecheck`. Structured model calls and memory behavior will use
deterministic fakes in unit/integration tests; no OpenRouter request is needed.

**Target Platform**: Node.js server on supported development and deployment
platforms.

**Project Type**: Agent-first Express web service.

**Performance Goals**: Learning extraction and persistence do not delay or
change the completed chat response. Schedule at most one extraction and one
memory write attempt per successful response.

**Constraints**: Use only the latest user message as the learning source; use
the already validated `userId`; reject malformed structured output; do not
persist likely credentials or log message/fact contents; observe asynchronous
failures; preserve per-user memory isolation; do not add a queue or new
dependency; keep HTTP/controller code free of learning policy.

**Scale/Scope**: One candidate fact per successful `/chat` response for ReAct,
Plan-and-Execute, and their reflected variants. `forget_preference` is
available only when a validated user identity is present. The arena/bench
flows and the public `/chat` contract remain unchanged.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### Pre-research gate

- **I. Agent-first architecture — PASS**: Place learning after strategy
  resolution in an agent decorator and expose preference removal as an agent
  tool; do not place policy in the HTTP route.
- **II. Explicit layers — PASS**: Agent orchestration calls a memory service;
  the memory service/repository own persistence. The tool receives the
  validated user context rather than accepting an arbitrary identity.
- **III. Boundary validation — PASS**: Validate structured model output and
  tool arguments with strict Zod schemas before use.
- **IV. Domain errors — PASS**: Surface tool failures through the normal agent
  error path; observe background learning failures through a safe, payload-free
  error path.
- **V. Test-first — PASS**: Add deterministic failing tests for extraction,
  safety filtering, non-blocking behavior, tool matching, and user isolation
  before implementation.
- **VI. Pure functions and effects — PASS**: Keep learning classification and
  sensitive-content checks pure; isolate model and memory I/O in the
  decorator/service boundary.
- **VII. No secrets — PASS WITH SAFEGUARDS**: Pre-screen user input before the
  second model call, inspect the candidate before persistence, and never log
  payloads. The existing chat model may already have processed the original
  message; this feature must not add another extractor call for recognizable
  credential-bearing input.
- **VIII. SQLite — PASS**: Reuse the current prepared-statement memory
  repository and its user-scoped operations; do not add raw SQL or schema.

**Gate result**: PASS. No constitution exception is required.

### Post-design gate

The design keeps agent work in the agent layer, uses strict Zod boundaries for
the two model/tool contracts, isolates background effects, reuses prepared
SQLite operations, and adds tests before behavior. No public API or persisted
schema changes are planned. Result: PASS.

## Phase 0: Research

See [research.md](./research.md). Research resolved the structured-output,
background-task, privacy-screening, and forget-matching decisions. No
`NEEDS CLARIFICATION` items remain.

## Phase 1: Design & Contracts

See [data-model.md](./data-model.md), [contracts/agent-learning.yaml](./contracts/agent-learning.yaml), and [quickstart.md](./quickstart.md).

### Project Structure

#### Documentation (this feature)

```text
specs/009-learning-reflector/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── agent-learning.yaml
```

#### Source Code (repository root)

```text
src/
├── agents/
│   ├── learning-reflector.ts         # Post-resolution strategy decorator
│   ├── learning-reflector.test.ts
│   ├── memory-tools.ts               # User-scoped forget_preference tool
│   ├── memory-tools.test.ts
│   ├── react.ts                       # Pass validated user context to tools
│   ├── plan-and-execute.ts            # Add preference tool to allowed actions
│   └── tool.ts                        # Existing operational tools; preserve contract
├── memory/
│   ├── embeddings.ts                  # Existing local embedding service
│   ├── memory-store.ts                # Existing remember/recall/forget interface
│   ├── learning-policy.ts             # Pure durable/sensitive-content checks
│   └── learning-policy.test.ts
└── index.ts                            # Wrap resolved strategies only in chat registry
```

**Structure Decision**: Extend the existing single-project TypeScript
application. The learner is an agent decorator applied after optional answer
reflection by a chat-only registry wrapper; the preference tool is a separate
agent-tool boundary that calls the current memory service. Pure policy checks
live in the memory domain. Chat-only wiring avoids changing arena and bench
behavior.

