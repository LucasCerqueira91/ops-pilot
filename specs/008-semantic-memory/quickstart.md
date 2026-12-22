# Quickstart: Semantic Memory Validation

## Prerequisites

- Node.js 22.13 or newer.
- Project dependencies installed with `npm ci`.
- For the real-model check, network access to download the public model weights
  on first use, or a previously populated Transformers.js model cache.
- A local SQLite database. Tests should use `:memory:` or a temporary file.
- For the real-model check, set `OPSPILOT_TEST_LOCAL_EMBEDDINGS=1`; model
  weights are downloaded and cached locally on first use.

## Automated validation

Run the test suite and type check after implementation:

```powershell
npm test
npm run typecheck
```

Expected outcomes:

- Memory tests cover per-user isolation, persistence after reopen,
  deduplication strictly above `0.92`, recall at or above `0.3`, top-three
  ordering, forgetting only within the owning user, and malformed vector
  failures.
- A deterministic service test uses a pair of fact/query strings with no words
  in common and verifies that the injected semantic vectors retrieve the fact.
- A real-model integration check runs the same English paraphrase with
  `Xenova/all-MiniLM-L6-v2`; it must meet the specified recall threshold. If it
  fails, do not weaken the test or silently replace the requested model. In
  PowerShell, run `$env:OPSPILOT_TEST_LOCAL_EMBEDDINGS="1"; npm run test`.
  This model is English-oriented; Portuguese recall quality is not guaranteed.
- Chat tests reject missing or blank `userId` with `400`, pass valid `userId`
  through the strategy, and verify that only the matching user's recalled facts
  enter the prompt.
- No test performs an OpenRouter request or sends memory text to a remote
  embedding endpoint.

## Manual chat contract check

Start the application using the repository's configured development command,
then send a valid `POST /chat` JSON body containing `message` and `userId`.
Existing optional request fields (`strategy`, `reflect`, and `conversationId`)
remain supported. Confirm the response retains the existing `200` response
shape. A request without `userId` must return `400` before the strategy is run.

See [the OpenAPI contract](./contracts/chat.openapi.yaml) for request and
response shapes and [the data model](./data-model.md) for memory validation.
