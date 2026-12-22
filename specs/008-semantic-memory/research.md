# Research: Semantic Memory

## Decisions

### Local embedding generation

- **Decision**: Use the Transformers.js feature-extraction pipeline with
  `Xenova/all-MiniLM-L6-v2`, mean pooling, and L2 normalization. Wrap pipeline
  creation in one lazy shared promise so concurrent first calls share model
  initialization. Convert model output to a validated 384-value `Float32Array`.
- **Rationale**: The Transformers.js model card demonstrates this exact model
  and call shape, including `pooling: 'mean'` and `normalize: true`; its output
  is a 384-dimensional Float32 tensor. It runs in the Node.js process.
- **Alternatives considered**: Remote embedding inference (rejected because
  memory text must remain local); eagerly loading the pipeline at process start
  (rejected to avoid startup cost when memory is unused); changing to a
  multilingual model (not done because the requested model is explicit).
- **Operational note**: Transformers.js downloads and caches model weights on
  first use by default. This is a model-artifact download, not a hosted
  inference call; request text remains local.
- **Risk**: The upstream model card tags the model as English. It does not
  establish reliable Portuguese semantic retrieval. The required Portuguese
  paraphrase acceptance scenario must be run against the actual model. If it
  fails, stop and get approval before changing the requested model.

### Embedding storage and similarity

- **Decision**: Store each 384-value embedding in SQLite as a 1,536-byte BLOB
  containing Float32 components. Validate vector dimension, finite values, and
  BLOB size on read/write. Bind user input and BLOB values through prepared
  statements.
- **Rationale**: Node's `node:sqlite` maps typed arrays to SQLite BLOB values.
  The existing application already shares `DatabaseSync`, uses prepared
  statements, and supports `:memory:` tests.
- **Similarity**: For normalized vectors, the dot product is cosine similarity.
  Compare only records selected by `user_id`, apply strict `> 0.92` for
  deduplication and inclusive `>= 0.3` for recall, then order descending and
  take three.
- **Alternatives considered**: External vector database or SQLite vector
  extension (not justified by the requested scope or existing dependencies);
  JSON/text vector encoding (rejected because the requested representation is a
  BLOB and typed storage is smaller).
- **Concurrency**: Keep deduplication's user-scoped read/score/insert in one
  synchronous SQLite transaction after embedding generation, so concurrent
  calls cannot both insert the same above-threshold fact.

### Service and application integration

- **Decision**: Keep `MemoryStore` in the feature's service layer. It validates
  its inputs, generates embeddings, and delegates persistence through a focused
  `MemoryRepository` interface implemented by `SqliteOpsStore` and the test-only
  `MemoryOperationsStore`; do not open a second database connection or expand
  the legacy `OperationsStore` contract.
- **Rationale**: This preserves the constitution's one-way
  HTTP → agent → service → store dependency flow and shares database lifecycle
  with conversations and operations.
- **Agent integration**: Validate `userId` at `POST /chat`, pass it to the
  strategy, and have each strategy retrieve and label relevant facts before
  building the model input. Strategies invoked outside HTTP may omit `userId`
  and keep their current behavior.
- **Memory management surface**: `remember`, `recall`, and `forget` are internal
  service operations in this scope. No new HTTP endpoint or autonomous
  extraction of facts from arbitrary chat messages is introduced.

### Identity boundary

- **Decision**: Scope storage operations by the required `userId` value and
  document that it is not authentication.
- **Rationale**: The current chat API has no authentication middleware. Adding
  an authentication system is outside the request, while accepting an
  identifier from a trusted caller enables the requested per-user namespace.
- **Risk / release condition**: A public or untrusted caller can spoof another
  user's ID. Deploy only behind a trusted caller, or revise the contract to bind
  `userId` to an authenticated principal before exposing this API to untrusted
  users.

## Sources

- [Transformers.js pipeline API](https://huggingface.co/docs/transformers.js/en/pipelines):
  feature-extraction pipeline and default model caching behavior.
- [Xenova/all-MiniLM-L6-v2 model card](https://huggingface.co/Xenova/all-MiniLM-L6-v2):
  Transformers.js installation, model ID, mean pooling, normalization, and
  384-dimensional output.
- [Sentence-Transformers all-MiniLM-L6-v2 model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2):
  384-dimensional sentence embeddings, semantic search use, English language
  tag, and 256-word-piece truncation behavior.
- [Node.js SQLite API](https://nodejs.org/api/sqlite.html): `node:sqlite`
  availability, prepared statements, and typed-array / BLOB conversion.
- Repository references: `src/store/sqlite-ops-store.ts`,
  `src/store/sqlite-conversation-store.ts`, `src/http/chat.ts`,
  `src/controllers/chat-controller.ts`, and `src/services/prompt-composer.ts`.
