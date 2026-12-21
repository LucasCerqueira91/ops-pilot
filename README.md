# OpsPilot

OpsPilot is an operations assistant with an HTTP chat endpoint and SQLite-backed
operational data.

## Chat and persistent conversations

Start the application with `npm run dev`. The server uses `OPSPILOT_DB` when
configured and otherwise stores its SQLite database at `./data/opspilot.db`.
Conversation records share this database.

Send a message to `POST /chat`:

```json
{
  "message": "What alerts are currently firing?"
}
```

The response includes a `conversationId`. Send that ID with later messages to
continue the same conversation:

```json
{
  "message": "Open an incident for the critical alert.",
  "conversationId": "id-from-the-previous-response"
}
```

The agent receives up to the 12 most recent previous messages in chronological
order. Successful responses include `metrics.historyMessages`, the number of
previous messages included in the prompt. Invalid request bodies return HTTP
400, and unknown conversation IDs return HTTP 404.

Tests use SQLite `:memory:` and a fake conversation store; run them with
`npm run test` and type-check with `npm run typecheck`.
