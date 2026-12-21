import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  ConversationMessageInputSchema,
  ConversationMessageSchema,
  type ConversationMessage,
  type ConversationMessageInput,
} from "../models/conversation.js";
import { ConversationNotFoundError } from "../services/domain-errors.js";
import { ConversationStore } from "./conversation-store.js";

const DEFAULT_DB_PATH = "./data/opspilot.db";

export interface SqliteConversationStoreOptions {
  clock?: () => Date;
  createId?: () => string;
}

interface ConversationRow {
  id: string;
}

interface MessageRow {
  role: string;
  content: string;
  created_at: string;
}

export class SqliteConversationStore extends ConversationStore {
  readonly database: DatabaseSync;
  private readonly ownsDatabase: boolean;
  private readonly clock: () => Date;
  private readonly createId: () => string;
  private readonly statements: {
    getConversation: StatementSync;
    createConversation: StatementSync;
    appendMessage: StatementSync;
    updateConversation: StatementSync;
    getLastMessages: StatementSync;
  };

  constructor(
    databaseOrPath: DatabaseSync | string =
      process.env.OPSPILOT_DB?.trim() || DEFAULT_DB_PATH,
    options: SqliteConversationStoreOptions = {},
  ) {
    super();
    if (typeof databaseOrPath === "string") {
      if (databaseOrPath !== ":memory:") {
        mkdirSync(dirname(resolve(databaseOrPath)), { recursive: true });
      }
      this.database = new DatabaseSync(databaseOrPath);
      this.ownsDatabase = true;
    } else {
      this.database = databaseOrPath;
      this.ownsDatabase = false;
    }

    this.clock = options.clock ?? (() => new Date());
    this.createId = options.createId ?? randomUUID;
    this.database.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS conversation_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL CHECK (length(trim(content)) > 0),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS conversation_messages_recent_idx
        ON conversation_messages(conversation_id, id DESC);
    `);

    this.statements = {
      getConversation: this.database.prepare(
        "SELECT id FROM conversations WHERE id = ?",
      ),
      createConversation: this.database.prepare(
        "INSERT INTO conversations (id, created_at, updated_at) VALUES (?, ?, ?)",
      ),
      appendMessage: this.database.prepare(
        "INSERT INTO conversation_messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
      ),
      updateConversation: this.database.prepare(
        "UPDATE conversations SET updated_at = ? WHERE id = ?",
      ),
      getLastMessages: this.database.prepare(
        "SELECT role, content, created_at FROM conversation_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?",
      ),
    };
  }

  async createConversation(): Promise<string> {
    const id = this.createId();
    const now = this.clock().toISOString();
    this.statements.createConversation.run(id, now, now);
    return id;
  }

  async appendMessage(
    conversationId: string,
    message: ConversationMessageInput,
  ): Promise<void> {
    const id = conversationId.trim();
    const parsedMessage = ConversationMessageInputSchema.parse(message);
    const conversation = this.statements.getConversation.get(id) as
      | ConversationRow
      | undefined;
    if (!conversation) {
      throw new ConversationNotFoundError(id);
    }

    const now = this.clock().toISOString();
    this.database.exec("BEGIN IMMEDIATE;");
    try {
      this.statements.appendMessage.run(
        id,
        parsedMessage.role,
        parsedMessage.content,
        now,
      );
      this.statements.updateConversation.run(now, id);
      this.database.exec("COMMIT;");
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw error;
    }
  }

  async getLastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]> {
    const id = conversationId.trim();
    if (!this.statements.getConversation.get(id)) {
      throw new ConversationNotFoundError(id);
    }
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError("Message limit must be a positive integer");
    }

    const rows = this.statements.getLastMessages.all(id, limit) as unknown as
      MessageRow[];
    return rows.reverse().map((row) =>
      ConversationMessageSchema.parse({
        role: row.role,
        content: row.content,
        createdAt: new Date(row.created_at),
      }),
    );
  }

  close(): void {
    if (this.ownsDatabase) this.database.close();
  }
}
