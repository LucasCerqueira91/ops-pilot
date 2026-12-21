export abstract class DomainError extends Error {
  abstract readonly code: string;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends DomainError {
  readonly code = "NOT_FOUND";

  constructor(message: string) {
    super(message);
  }
}

export class ConversationNotFoundError extends DomainError {
  readonly code = "CONVERSATION_NOT_FOUND";

  constructor(conversationId: string) {
    super(`Conversation "${conversationId}" was not found`);
  }
}

export class ValidationError extends DomainError {
  readonly code = "VALIDATION_ERROR";

  constructor(message: string) {
    super(message);
  }
}

export class InvalidStateError extends DomainError {
  readonly code = "INVALID_STATE";

  constructor(message: string) {
    super(message);
  }
}
