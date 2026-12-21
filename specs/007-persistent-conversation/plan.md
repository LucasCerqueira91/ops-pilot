# Design Plan for Persistent Conversations Feature

## Overview
The persistent conversation feature aims to enhance the chat functionality by allowing users to maintain ongoing conversations. This will be achieved through a `ConversationStore` that manages conversation data, enabling the app to append messages, retrieve recent messages, and create new conversations. The `/chat` endpoint will facilitate interaction with this feature, accepting an optional `conversationId` to manage specific conversations.

## Technical Decisions

### 1. Architecture
- **MVC Pattern**: The project will follow the Model-View-Controller (MVC) architecture to separate concerns:
  - **Model**: Represents the conversation data structure.
  - **Controller**: Handles incoming requests and responses.
  - **Service**: Contains business logic for managing conversations.
  - **Store**: Abstracts data storage and retrieval.

### 2. ConversationStore
- An abstract class `ConversationStore` will define the interface for conversation management, including:
  - `appendMessage(conversationId: string, message: ConversationMessageInput)`: Appends a role-labelled message to a conversation.
  - `getLastMessages(conversationId: string, limit: number)`: Retrieves recent role-labelled messages in chronological order.
  - `createConversation()`: Creates a new conversation and returns its ID.

### 3. SqliteConversationStore
- The `SqliteConversationStore` will implement the `ConversationStore` interface, providing a persistent SQLite-based solution for storing conversations.
- It will use prepared statements and idempotent DDL, and share the active `SqliteOpsStore` database in production. It also supports a file path or `:memory:` for isolated use.
- Conversation records and messages will be stored separately, with message roles constrained to `user` and `assistant`.

### 4. ChatController
- The `ChatController` will manage the `/chat` endpoint, handling requests to:
  - Create new conversations.
  - Append messages to existing conversations.
  - Retrieve the last messages from a conversation.
- It will return the `conversationId` in the response for tracking purposes.

### 5. PromptComposer
- The `PromptComposer` will compose a chronological transcript from at most the last 12 previous messages and the current user message.
- `historyMessages` counts only previous messages included in that transcript.
- `ChatController` passes the limited role/content entries separately from the current request. ReAct maps them to user/assistant model messages; Plan-and-Execute composes them into its textual planner input.

### 6. Testing
- Unit tests use SQLite `:memory:` for store behavior and a fake `ConversationStore` for service and HTTP scenarios.
- HTTP tests verify conversation creation/continuation, user/assistant persistence order, not-found/invalid IDs, and the history limit and metric.

### 7. Dependencies
- The project will utilize Express for routing and handling HTTP requests.
- Zod will be used for input validation to ensure data integrity.
- `SqliteConversationStore` shares the SQLite database configured by `OPSPILOT_DB` through the active `SqliteOpsStore`; no separate database configuration is introduced.

## Conclusion
This design plan outlines the structure and functionality of the persistent conversation feature, ensuring a robust and maintainable implementation. The separation of concerns through MVC, along with thorough testing strategies, will facilitate a smooth development process and high-quality code.