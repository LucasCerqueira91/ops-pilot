import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  ConversationMessageInputSchema,
  ConversationMessageRecordSchema,
  ConversationMessageSchema,
  ConversationSummarySchema,
  type ConversationMessageRecord,
  type ConversationMessage,
  type ConversationMessageInput,
  type ConversationSummary,
} from "../models/conversation.js";
import { ConversationNotFoundError } from "../services/domain-errors.js";
import {
  ConversationStore,
  type ConversationSummaryUpdate,
} from "./conversation-store.js";

const DEFAULT_DB_PATH = "./data/opspilot.db";

export interface SqliteConversationStoreOptions {
  clock?: () => Date;
  createId?: () => string;
}

interface ConversationRow {
  id: string;
}

interface MessageRow {
  id: number;
  role: string;
  content: string;
  created_at: string;
}

interface SummaryRow {
  conversation_id: string;
  summary: string;
  summarized_through_message_id: number;
  updated_at: string;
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
    getSummary: StatementSync;
    getEligibleMessages: StatementSync;
    getMessage: StatementSync;
    upsertSummary: StatementSync;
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
      CREATE TABLE IF NOT EXISTS conversation_summaries (
        conversation_id TEXT PRIMARY KEY NOT NULL
          REFERENCES conversations(id) ON DELETE CASCADE,
        summary TEXT NOT NULL CHECK (
          length(trim(summary)) > 0 AND length(summary) <= 600
        ),
        summarized_through_message_id INTEGER NOT NULL
          CHECK (summarized_through_message_id > 0),
        updated_at TEXT NOT NULL
      );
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
      getSummary: this.database.prepare(
        "SELECT conversation_id, summary, summarized_through_message_id, updated_at FROM conversation_summaries WHERE conversation_id = ?",
      ),
      getEligibleMessages: this.database.prepare(
        `SELECT id, role, content, created_at
         FROM conversation_messages
         WHERE conversation_id = ?
           AND id > ?
           AND id NOT IN (
             SELECT id FROM conversation_messages
             WHERE conversation_id = ?
             ORDER BY id DESC
             LIMIT ?
           )
         ORDER BY id ASC
         LIMIT ?`,
      ),
      getMessage: this.database.prepare(
        "SELECT id FROM conversation_messages WHERE conversation_id = ? AND id = ?",
      ),
      upsertSummary: this.database.prepare(
        `INSERT INTO conversation_summaries (
           conversation_id, summary, summarized_through_message_id, updated_at
         ) VALUES (?, ?, ?, ?)
         ON CONFLICT(conversation_id) DO UPDATE SET
           summary = excluded.summary,
           summarized_through_message_id = excluded.summarized_through_message_id,
           updated_at = excluded.updated_at`,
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

  async getSummary(
    conversationId: string,
  ): Promise<ConversationSummary | null> {
    const id = conversationId.trim();
    if (!this.statements.getConversation.get(id)) {
      throw new ConversationNotFoundError(id);
    }
    const row = this.statements.getSummary.get(id) as SummaryRow | undefined;
    if (!row) return null;
    return ConversationSummarySchema.parse({
      conversationId: row.conversation_id,
      summary: row.summary,
      summarizedThroughMessageId: row.summarized_through_message_id,
      updatedAt: new Date(row.updated_at),
    });
  }

  async getEligibleMessages(
    conversationId: string,
    afterMessageId: number,
    recentMessageLimit: number,
    batchSize: number,
  ): Promise<ConversationMessageRecord[]> {
    const id = conversationId.trim();
    if (!this.statements.getConversation.get(id)) {
      throw new ConversationNotFoundError(id);
    }
    if (!Number.isInteger(afterMessageId) || afterMessageId < 0) {
      throw new RangeError("Message cursor must be a non-negative integer");
    }
    if (
      !Number.isInteger(recentMessageLimit) ||
      recentMessageLimit < 1 ||
      !Number.isInteger(batchSize) ||
      batchSize < 1
    ) {
      throw new RangeError("Message limits must be positive integers");
    }

    const rows = this.statements.getEligibleMessages.all(
      id,
      afterMessageId,
      id,
      recentMessageLimit,
      batchSize,
    ) as unknown as MessageRow[];
    return rows.map((row) =>
      ConversationMessageRecordSchema.parse({
        id: row.id,
        role: row.role,
        content: row.content,
        createdAt: new Date(row.created_at),
      }),
    );
  }

  async saveSummary(update: ConversationSummaryUpdate): Promise<boolean> {
    const id = update.conversationId.trim();
    const now = this.clock();
    const parsed = ConversationSummarySchema.parse({
      ...update,
      conversationId: id,
      updatedAt: now,
    });
    if (!this.statements.getConversation.get(id)) {
      throw new ConversationNotFoundError(id);
    }
    if (
      !this.statements.getMessage.get(
        id,
        parsed.summarizedThroughMessageId,
      )
    ) {
      throw new RangeError("Summary cursor must refer to a message in the conversation");
    }

    this.database.exec("BEGIN IMMEDIATE;");
    try {
      const current = this.statements.getSummary.get(id) as
        | SummaryRow
        | undefined;
      if (
        current &&
        current.summarized_through_message_id >=
          parsed.summarizedThroughMessageId
      ) {
        this.database.exec("COMMIT;");
        return false;
      }
      this.statements.upsertSummary.run(
        id,
        parsed.summary,
        parsed.summarizedThroughMessageId,
        parsed.updatedAt.toISOString(),
      );
      this.database.exec("COMMIT;");
      return true;
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw error;
    }
  }

  close(): void {
    if (this.ownsDatabase) this.database.close();
  }
}
