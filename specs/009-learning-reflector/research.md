# Research: Refletor de aprendizado

## Decisions

### Structured extraction

- **Decision**: Use the existing `createModel`/OpenRouter model's
  `withStructuredOutput` with a strict Zod object containing exactly
  `hasLearning: boolean` and `fact: string`. Require an empty fact when
  `hasLearning` is false and one concise, non-empty fact when true.
- **Rationale**: The repository already uses `withStructuredOutput` for
  reflection, and LangChain documents direct model-level structured output
  outside an agent loop. The ChatOpenAI method accepts a Zod schema and returns
  a typed runnable. This aligns with the requested interface and existing model
  configuration.
- **Alternatives considered**: Parse free-form JSON (less reliable and would
  duplicate validation); use a second `createAgent` (unneeded agent loop and
  more surface area); add another model/provider (unnecessary configuration).
- **Sources**:
  - [LangChain.js model structured output](https://docs.langchain.com/oss/javascript/langchain/models#structured-output)
  - [ChatOpenAI.withStructuredOutput API](https://reference.langchain.com/javascript/langchain-openai/ChatOpenAI/withStructuredOutput)
  - Repository prior art: `src/agents/reflection.ts`, which calls
    `withStructuredOutput` on the configured model.

### Learning lifecycle and placement

- **Decision**: Wrap the final strategy returned for chat, after optional
  `withReflection`, and launch one learning operation without awaiting it.
  Handle every rejection explicitly and log only a stable error category, not
  the source message, extracted fact, model response, or raw exception text.
- **Rationale**: The wrapper sees the final user-facing answer exactly once,
  works for ReAct, Plan-and-Execute, and reflected variants, and keeps policy
  out of the HTTP controller. Explicit rejection handling avoids
  unhandled-promise failures.
- **Alternatives considered**: Run before reflection (could learn from an
  intermediate answer); run in `ChatController` (mixes feature policy into
  the HTTP/application boundary); await extraction (violates the non-blocking
  response requirement); add a durable queue (new infrastructure beyond
  current scope).
- **Lifecycle caveat**: In-process work can be lost if the process exits before
  it finishes. The user-facing response remains valid, and the memory is only
  considered learned after persistence confirms success. Node documents that
  asynchronous work is not guaranteed to finish during process termination:
  [Process lifecycle](https://nodejs.org/api/process.html#event-exit).

### Secret and transient-content handling

- **Decision**: Add a pure local pre-screen on the latest message before
  invoking the additional model call, then validate the candidate fact again
  before persistence. Recognizable credential markers, token formats, private
  key blocks, and password-like assignments cause learning to be skipped.
  Treat one-off instructions and transient incident state as non-durable in
  the extraction instruction. Do not write payloads to logs.
- **Rationale**: The model is not a security boundary. Checking both source
  and result reduces the chance that credentials are sent to a second
  extraction call or persisted. Existing `sanitizeTraceText` covers a few
  credential patterns, but is intended for trace display and is not a complete
  learning filter.
- **Alternatives considered**: Trust only the model classification (not a
  deterministic safety control); reuse the trace sanitizer as the only guard
  (its patterns are deliberately limited); add a new secret-scanning
  dependency (not justified for this scope).
- **Constraint**: The original chat model may already have received the user
  message. This feature only guarantees that recognizable secret-bearing
  messages are not sent through an additional learning call or persisted.

### Preference forgetting

- **Decision**: Implement `forget_preference` as an agent tool with a
  preference description as its only argument. Inject the current validated
  `userId`; search only that user's memories. Delete by memory ID and owner only
  when the request resolves to exactly one candidate. Return a no-match or
  ambiguous result without deleting anything otherwise.
- **Rationale**: This reuses the established per-user memory contract, does
  not expose user IDs or memory IDs to the model as arbitrary authority, and
  favors avoiding accidental deletion over guessing.
- **Alternatives considered**: Accept `userId` or memory ID from tool
  arguments (unnecessary authority); always delete the highest-scoring result
  (unsafe when several preferences are similar); add an HTTP endpoint (not
  requested and expands the public API).

### Dependencies and integration

- **Decision**: Reuse `MemoryStore`, `MemoryRepository`, the existing
  `createOpsTools` pattern, and the existing strategy registry. Add no
  dependency, database table, or public HTTP field.
- **Rationale**: `MemoryStore` already provides per-user remember/recall/forget,
  and the current application has both an agent-tool factory and
  `withReflection` strategy decoration.
- **Alternatives considered**: Add a separate persistence model or a new
  background-job framework (duplicates existing capabilities and increases
  operational complexity).
