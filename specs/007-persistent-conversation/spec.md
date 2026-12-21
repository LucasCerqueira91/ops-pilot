# Persistent Conversation Feature Specification

## Overview

The Persistent Conversation feature allows users to maintain ongoing conversations with the application. This feature will enable the storage and retrieval of conversation messages, allowing for a seamless chat experience. The implementation will include a `ConversationStore` that manages conversation data, and a `/chat` endpoint that facilitates interaction with the conversation system.

## Requirements

1. **ConversationStore**:
   - Implement a `ConversationStore` class with the following methods:
     - `appendMessage(conversationId: string, message: { role: "user" | "assistant"; content: string }): Promise<void>`: Appends a role-labelled message to the specified conversation.
     - `getLastMessages(conversationId: string, limit: number): Promise<ConversationMessage[]>`: Retrieves the most recent messages in chronological order, preserving role and content.
     - `createConversation(): Promise<string>`: Creates a new conversation and returns its ID.
   - Production storage uses SQLite and shares the application's configured database. Tests can use SQLite `:memory:` and a fake store.

2. **Chat Controller**:
   - Create a `ChatController` class with a method to handle requests to the `/chat` endpoint.
   - The method should accept an optional `conversationId` parameter and return the conversation ID in the response.
   - Without an ID, create a conversation. With an ID, return a not-found response if the conversation does not exist.
   - Persist the user's message before invoking the strategy, and persist the assistant's answer after a successful strategy response.

3. **Prompt Composer**:
   - Implement a `PromptComposer` that composes the current prompt with up to the last 12 previous messages, in chronological order.
   - Track only previous messages included in the prompt using the `historyMessages` metric.
   - Pass role-preserving history to the strategy with the current message. ReAct maps prior turns to distinct user/assistant messages; text-based strategies compose the transcript.

4. **Database**:
   - Use an in-memory database for testing purposes to facilitate quick and isolated tests.
   - Implement a fake store for controlled testing scenarios.

5. **Testing**:
   - Write unit tests for the `ConversationService` and `ConversationStore` to ensure all methods function as expected.
   - Ensure that tests cover scenarios for appending messages, retrieving last messages, and creating new conversations.

## Expected Behavior

- When a user sends a message to the `/chat` endpoint, the message should be appended to the appropriate conversation.
- If a `conversationId` is provided, the system should retrieve the last messages from that conversation and include them in the response.
- If no `conversationId` is provided, a new conversation should be created, and the response should include the new conversation ID.
- The strategy should receive no more than 12 previous messages, ordered chronologically, and the response should include the `historyMessages` metric.
- Invalid request bodies should return HTTP 400; unknown conversation IDs should return HTTP 404.

## Conclusion

This specification outlines the requirements and expected behavior for implementing the Persistent Conversation feature. The design will ensure that users can maintain ongoing conversations, enhancing the overall chat experience within the application.