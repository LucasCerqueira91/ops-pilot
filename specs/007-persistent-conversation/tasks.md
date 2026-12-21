# Implementation Tasks — Persistent Conversations

## Completed Tasks

- [x] T001 Define conversation/message schemas and the `ConversationStore` contract in `src/models/conversation.ts` and `src/store/conversation-store.ts`.
- [x] T002 Add SQLite store tests for creation, ordered retrieval, limits, validation, and persistence in `src/store/sqlite-conversation-store.test.ts`.
- [x] T003 Implement `SqliteConversationStore` with prepared statements, idempotent schema creation, and support for a shared database or `:memory:` in `src/store/sqlite-conversation-store.ts`.
- [x] T004 Add service tests using a fake store in `src/services/conversation-service.test.ts` and `src/store/fake-conversation-store.ts`.
- [x] T005 Implement `ConversationService` and the domain error for unknown conversations in `src/services/conversation-service.ts` and `src/services/domain-errors.ts`.
- [x] T006 Add prompt composition tests for chronological history, the twelve-message limit, and the empty-history case in `src/services/prompt-composer.test.ts`.
- [x] T007 Implement `PromptComposer` and the `historyMessages` count in `src/services/prompt-composer.ts`.
- [x] T008 Add `/chat` tests for creating and continuing conversations, persistence order, invalid IDs, unknown IDs, and history metrics in `src/http/chat.test.ts`.
- [x] T009 Implement `ChatController` orchestration, structured strategy history, and `/chat` validation/error translation in `src/controllers/chat-controller.ts`, `src/agents/strategy.ts`, `src/agents/react.ts`, `src/agents/plan-and-execute.ts`, and `src/http/chat.ts`.
- [x] T010 Configure the production application to share the active SQLite database with `SqliteConversationStore` in `src/index.ts`.
- [x] T011 Document conversation persistence and the `/chat` request/response in `README.md`.
- [x] T012 Validate the implementation with `npm run test` and `npm run typecheck` (71 tests passed; typecheck passed).
