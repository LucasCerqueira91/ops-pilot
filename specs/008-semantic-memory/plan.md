# Implementation Plan: Semantic Memory

**Target Branch**: `008-semantic-memory` (current checkout: `master`) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-semantic-memory/spec.md`

## Summary

Add a per-user semantic memory service that generates local, normalized
384-dimensional embeddings, deduplicates facts above similarity `0.92`, recalls
up to three facts at or above `0.3`, and forgets a selected memory. Persist
memory records in the application's existing SQLite database through
`OperationsStore`. Require and validate `userId` on `/chat`, pass it into the
agent strategy, and have the strategy enrich its prompt with recalled facts.

## Technical Context

**Language/Version**: TypeScript ESM, strict mode; Node.js 22.13+ (local runtime
is Node.js 24.14.0).

**Primary Dependencies**: Existing Express, Zod, LangChain/LangGraph, and
`node:sqlite`; add `@huggingface/transformers` for local feature extraction.

**Storage**: Existing SQLite database opened by `SqliteOpsStore`; add an
idempotent `memories` table and prepared statements. Persist 384-component
Float32 vectors as BLOBs.

**Testing**: `node:test` through `tsx`; deterministic tests with injected
embeddings plus a real-model semantic integration check.

**Target Platform**: Node.js server using the repository's existing SQLite
database and HTTP API.

**Project Type**: Express web service with LangGraph-based agent strategies.

**Performance Goals**: No latency SLA is specified. Defer model loading until
the first embedding request; return no more than three recalled facts. Initial
recall scans only the requesting user's memories.

**Constraints**:
- Preserve the selected `Xenova/all-MiniLM-L6-v2` model, mean pooling, and
  normalized vectors; do not silently substitute another model.
- Keep inference local. The model weights may be downloaded and cached on first
  use; user text must not be sent to a hosted inference service.
- Use only prepared SQL statements and the shared SQLite connection.
- Validate the external `userId` at the HTTP boundary and scope every memory
  operation by that value.
- The new API contract makes `userId` required; existing `/chat` clients that
  omit it will receive `400`.

**Scale/Scope**: Initial feature scope is a per-user memory collection with
linear similarity scoring over that user's records; no maximum record count or
vector index was specified.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Design check | Result |
|---|---|---|
| I. Agent-First Architecture | Recalled facts are loaded as an agent-strategy context-enrichment step, not by an HTTP-layer database query. | PASS |
| II. Explicit layers | `/chat` validates and forwards identity; the strategy calls the `MemoryStore` service; that service uses a memory repository implemented by the existing SQLite adapter. | PASS |
| III. Boundary validation | Zod validates the required HTTP `userId`, plus memory-service inputs before persistence. | PASS |
| IV. Domain errors | Memory validation, embedding, and persistence failures remain explicit; HTTP translates known domain failures at the edge. | PASS |
| V. Test-first | Add focused `node:test` cases for vector serialization, isolation, thresholds, lifecycle, prompt context, and chat validation. | PASS |
| VI. Pure logic / isolated effects | Dot-product and serialization helpers remain deterministic; model inference and SQLite I/O stay behind injected dependencies. | PASS |
| VII. Secrets | No credentials or `.env` reads are needed; model weights are public artifacts and inference input remains local. | PASS |
| VIII. SQLite | Extend `OperationsStore` and `SqliteOpsStore`; use idempotent DDL, prepared statements, shared DB and `:memory:` tests. | PASS |

**Post-design gate**: PASS, subject to the risks recorded in
[research.md](./research.md). The user-supplied `userId` is an isolation key,
not proof of identity; production callers must be trusted unless the project
later binds it to an authenticated principal. The requested model is English
tagged, so Portuguese semantic quality must be demonstrated by the specified
acceptance check before release.

## Project Structure

### Documentation (this feature)

```text
specs/008-semantic-memory/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── chat.openapi.yaml
└── tasks.md                 # Created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── agents/
│   ├── strategy.ts                 # Add optional strategy user context
│   ├── react.ts                    # Retrieve and add memory context
│   └── plan-and-execute.ts         # Retrieve and add memory context
├── controllers/
│   └── chat-controller.ts          # Forward validated userId to strategy
├── http/
│   ├── chat.ts                     # Require and validate userId
│   └── chat.test.ts                # Cover request validation and prompt wiring
├── memory/
│   ├── embeddings.ts               # Lazy, shared local embedding pipeline
│   ├── embeddings.test.ts
│   ├── memory-store.ts             # remember / recall / forget service
│   └── memory-store.test.ts
├── models/
│   └── memory.ts                   # Memory record and input schemas
├── services/
│   └── prompt-composer.ts          # Add bounded, labeled memory context
└── store/
    ├── memory-repository.ts        # Memory persistence contract
    ├── operations-store.ts         # Existing operational persistence contract
    ├── sqlite-ops-store.ts         # SQLite DDL and prepared statements
    ├── sqlite-ops-store.test.ts
    └── memory-store.ts             # Extend test-only MemoryOperationsStore
```

**Structure Decision**: Keep the HTTP, agent, service, and store boundaries
already used by this single Node.js service. `src/memory/memory-store.ts` is the
memory service that owns embedding and similarity policy; persistence remains
in a focused memory repository implemented by the existing SQLite adapter.
The historical JSON and Sequelize adapters remain unchanged. Existing
non-HTTP strategy callers can omit `userId` and retain current behavior.

## Phase 0: Research

Completed decisions and source references are in [research.md](./research.md).
The selected model API, BLOB mapping, score semantics, and outstanding language
and identity risks are documented there.

## Phase 1: Design & Contracts

- Entity and validation details: [data-model.md](./data-model.md)
- External HTTP contract: [contracts/chat.openapi.yaml](./contracts/chat.openapi.yaml)
- Runnable validation scenarios: [quickstart.md](./quickstart.md)

## Complexity Tracking

No constitution violations or justified architecture exceptions.
