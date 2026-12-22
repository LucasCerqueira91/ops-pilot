# Data Model: Semantic Memory

## Memory

Represents one fact saved for one user.

| Field | SQLite representation | Validation / invariant |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | Generated unique identifier; non-empty. |
| `user_id` | `TEXT NOT NULL` | Non-empty, trimmed identity namespace; all reads and deletes require this value. |
| `fact` | `TEXT NOT NULL` | Trimmed non-empty fact. The embedding model truncates inputs beyond 256 word pieces; automatic chunking is out of scope. |
| `embedding` | `BLOB NOT NULL` | Exactly 384 finite Float32 values (1,536 bytes), produced by the configured normalized model. |
| `created_at` | `TEXT NOT NULL` | UTC ISO-8601 timestamp. |

### Relationships

- A user ID can own zero or more memories.
- There is no users table or foreign key because the application has no user
  identity store. `user_id` is an opaque namespace, not authenticated identity.
- The `user_id` index supports isolation filtering before similarity scoring.

### Lifecycle and invariants

1. **Remember**: validate the user and fact; embed the fact; compare only with
   that user's existing embeddings. If any dot product is strictly greater than
   `0.92`, do not add a duplicate. Otherwise insert one record.
2. **Recall**: embed the query; score that user's records by dot product; retain
   scores greater than or equal to `0.3`; return at most the three highest
   scoring facts in descending score order.
3. **Forget**: delete by both `id` and `user_id`. An absent or foreign ID must
   not disclose whether another user's record exists.
4. **Embedding integrity**: reject non-finite, zero-norm, wrong-dimension, or
   malformed stored vectors explicitly. Do not silently skip corrupt records.
5. **Atomicity**: deduplication check and insert are one database transaction.

## Chat request context

`POST /chat` gains a required `userId`. The HTTP request schema validates it
before agent execution. The strategy uses the same value to obtain memory
context; no user ID is inferred from message content. Other existing request
fields remain unchanged.
