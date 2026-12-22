import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  AlertSchema,
  CreateIncidentSchema,
  IncidentFilterSchema,
  IncidentSchema,
  RunbookSchema,
  ServiceSchema,
  type Alert,
  type AlertStatus,
  type CreateIncident,
  type Incident,
  type IncidentFilter,
  type Runbook,
  type Service,
} from "../models/domain.js";
import {
  decodeMemoryVector,
  encodeMemoryVector,
  isMemoryDuplicateAtThreshold,
  memoryDotProduct,
  MemorySchema,
  MemoryIdSchema,
  MemoryUserIdSchema,
  type Memory,
} from "../models/memory.js";
import { InvalidStateError, NotFoundError, ValidationError } from "../services/domain-errors.js";
import type { OperationsStore } from "./operations-store.js";
import type { MemoryRepository } from "./memory-repository.js";
import { createSeedData, createSeedRunbooks } from "./seed-data.js";

const DEFAULT_DB_PATH = "./data/opspilot.db";
export interface SqliteOpsStoreOptions {
  clock?: () => Date;
  createId?: () => string;
}

interface SqliteServiceRow {
  id: string;
  name: string;
  created_at: string;
}
interface SqliteAlertRow {
  id: string;
  service_id: string;
  title: string;
  status: string;
  severity: string;
  triggered_at: string;
  resolved_at: string | null;
}
interface SqliteIncidentRow {
  id: string;
  title: string;
  service_id: string;
  severity: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
  summary: string | null;
}
interface SqliteRunbookRow {
  id: string;
  service_id: string;
  title: string;
  body: string;
  version: string;
  updated_at: string;
}
interface SqliteMemoryRow {
  id: string;
  user_id: string;
  fact: string;
  embedding: Uint8Array;
  created_at: string;
}

export class SqliteOpsStore implements OperationsStore, MemoryRepository {
  readonly database: DatabaseSync;
  private readonly clock: () => Date;
  private readonly createId: () => string;
  private readonly statements: {
    listServices: StatementSync;
    getService: StatementSync;
    listAlerts: StatementSync;
    listIncidents: StatementSync;
    getRunbook: StatementSync;
    getIncident: StatementSync;
    createIncident: StatementSync;
    resolveIncident: StatementSync;
    upsertService: StatementSync;
    upsertAlert: StatementSync;
    upsertRunbook: StatementSync;
    insertMemory: StatementSync;
    listMemories: StatementSync;
    deleteMemory: StatementSync;
  };

  constructor(path?: string, options: SqliteOpsStoreOptions = {}) {
    const databasePath = path?.trim() || process.env.OPSPILOT_DB?.trim() || DEFAULT_DB_PATH;
    if (databasePath !== ":memory:") mkdirSync(dirname(resolve(databasePath)), { recursive: true });
    this.database = new DatabaseSync(databasePath);
    this.database.exec("PRAGMA foreign_keys = ON;");
    this.clock = options.clock ?? (() => new Date());
    this.createId = options.createId ?? randomUUID;
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0 AND id NOT GLOB '*[^a-z0-9-]*' AND substr(id, 1, 1) != '-' AND substr(id, -1, 1) != '-' AND instr(id, '--') = 0),
        name TEXT NOT NULL CHECK (length(trim(name)) > 0),
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
        service_id TEXT NOT NULL REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT,
        title TEXT NOT NULL CHECK (length(trim(title)) > 0),
        status TEXT NOT NULL CHECK (status IN ('firing', 'resolved')),
        severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
        triggered_at TEXT NOT NULL,
        resolved_at TEXT,
        CHECK ((status = 'firing' AND resolved_at IS NULL) OR (status = 'resolved' AND resolved_at IS NOT NULL))
      );
      CREATE TABLE IF NOT EXISTS incidents (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36 AND length(replace(id, '-', '')) = 32 AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND id NOT GLOB '*[^0-9a-fA-F-]*'),
        title TEXT NOT NULL CHECK (length(trim(title)) > 0),
        service_id TEXT NOT NULL REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT,
        severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
        status TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        summary TEXT,
        CHECK ((status = 'open' AND resolved_at IS NULL AND summary IS NULL) OR (status = 'resolved' AND resolved_at IS NOT NULL)),
        CHECK (summary IS NULL OR length(trim(summary)) > 0)
      );
      CREATE TABLE IF NOT EXISTS runbooks (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0 AND id NOT GLOB '*[^a-z0-9-]*' AND substr(id, 1, 1) != '-' AND substr(id, -1, 1) != '-' AND instr(id, '--') = 0),
        service_id TEXT NOT NULL REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT,
        title TEXT NOT NULL CHECK (length(trim(title)) > 0),
        body TEXT NOT NULL CHECK (length(trim(body)) > 0),
        version TEXT NOT NULL CHECK (length(trim(version)) > 0),
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
        user_id TEXT NOT NULL CHECK (length(trim(user_id)) > 0),
        fact TEXT NOT NULL CHECK (length(trim(fact)) > 0),
        embedding BLOB NOT NULL CHECK (typeof(embedding) = 'blob' AND length(embedding) = 1536),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS incidents_status_created_at_idx ON incidents(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS alerts_status_triggered_at_idx ON alerts(status, triggered_at DESC);
      CREATE INDEX IF NOT EXISTS runbooks_service_id_idx ON runbooks(service_id, id);
      CREATE INDEX IF NOT EXISTS memories_user_id_created_at_idx ON memories(user_id, created_at, id);
    `);

    this.statements = {
      listServices: this.database.prepare("SELECT id, name, created_at FROM services ORDER BY id"),
      getService: this.database.prepare("SELECT id, name, created_at FROM services WHERE id = ?"),
      listAlerts: this.database.prepare("SELECT id, service_id, title, status, severity, triggered_at, resolved_at FROM alerts WHERE (? = 'all' OR status = ?) ORDER BY triggered_at DESC, id"),
      listIncidents: this.database.prepare("SELECT id, title, service_id, severity, status, created_at, resolved_at, summary FROM incidents WHERE (? = 'all' OR status = ?) ORDER BY created_at DESC, id"),
      getRunbook: this.database.prepare("SELECT id, service_id, title, body, version, updated_at FROM runbooks WHERE service_id = ? ORDER BY id LIMIT 1"),
      getIncident: this.database.prepare("SELECT id, title, service_id, severity, status, created_at, resolved_at, summary FROM incidents WHERE id = ?"),
      createIncident: this.database.prepare("INSERT INTO incidents (id, title, service_id, severity, status, created_at, resolved_at, summary) VALUES (?, ?, ?, ?, 'open', ?, NULL, NULL)"),
      resolveIncident: this.database.prepare("UPDATE incidents SET status = 'resolved', resolved_at = ?, summary = ? WHERE id = ? AND status = 'open'"),
      upsertService: this.database.prepare("INSERT INTO services (id, name, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, created_at = excluded.created_at"),
      upsertAlert: this.database.prepare("INSERT INTO alerts (id, service_id, title, status, severity, triggered_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET service_id = excluded.service_id, title = excluded.title, status = excluded.status, severity = excluded.severity, triggered_at = excluded.triggered_at, resolved_at = excluded.resolved_at"),
      upsertRunbook: this.database.prepare("INSERT INTO runbooks (id, service_id, title, body, version, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING"),
      insertMemory: this.database.prepare("INSERT INTO memories (id, user_id, fact, embedding, created_at) VALUES (?, ?, ?, ?, ?)"),
      listMemories: this.database.prepare("SELECT id, user_id, fact, embedding, created_at FROM memories WHERE user_id = ? ORDER BY created_at, id"),
      deleteMemory: this.database.prepare("DELETE FROM memories WHERE id = ? AND user_id = ?"),
    };
    this.seedSync();
  }

  static async open(path?: string, options: SqliteOpsStoreOptions = {}): Promise<SqliteOpsStore> {
    return new SqliteOpsStore(path, options);
  }

  async seed(): Promise<void> {
    this.seedSync();
  }

  private seedSync(): void {
    const data = createSeedData();
    this.database.exec("BEGIN IMMEDIATE;");
    try {
      const insertService = this.database.prepare("INSERT INTO services (id, name, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING");
      const insertAlert = this.database.prepare("INSERT INTO alerts (id, service_id, title, status, severity, triggered_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING");
      for (const service of data.services) insertService.run(service.id, service.name, service.createdAt.toISOString());
      for (const alert of data.alerts) insertAlert.run(alert.id, alert.serviceId, alert.title, alert.status, alert.severity, alert.triggeredAt.toISOString(), alert.resolvedAt?.toISOString() ?? null);
      for (const runbook of createSeedRunbooks()) this.statements.upsertRunbook.run(runbook.id, runbook.serviceId, runbook.title, runbook.body, runbook.version, runbook.updatedAt.toISOString());
      this.database.exec("COMMIT;");
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw error;
    }
  }

  async listServices(): Promise<Service[]> {
    return this.statements.listServices.all().map((row) => serviceFromRow(row as unknown as SqliteServiceRow));
  }

  async getService(id: string): Promise<Service> {
    const row = this.statements.getService.get(id) as SqliteServiceRow | undefined;
    if (!row) throw new NotFoundError(`Service "${id}" was not found`);
    return serviceFromRow(row);
  }

  async listAlerts(status: AlertStatus | "all" = "all"): Promise<Alert[]> {
    const rows = this.statements.listAlerts.all(status, status) as unknown as SqliteAlertRow[];
    return rows.map(alertFromRow);
  }

  async listIncidents(status: IncidentFilter = "open"): Promise<Incident[]> {
    const filter = IncidentFilterSchema.parse(status);
    const rows = this.statements.listIncidents.all(filter, filter) as unknown as SqliteIncidentRow[];
    return rows.map(incidentFromRow);
  }

  async getRunbook(serviceId: string): Promise<Runbook> {
    const row = this.statements.getRunbook.get(serviceId) as SqliteRunbookRow | undefined;
    if (!row) throw new NotFoundError(`Runbook for service "${serviceId}" was not found`);
    return runbookFromRow(row);
  }

  async createIncident(input: CreateIncident): Promise<Incident> {
    const parsed = CreateIncidentSchema.parse(input);
    await this.getService(parsed.serviceId);
    const incident = IncidentSchema.parse({
      ...parsed,
      id: this.createId(),
      status: "open",
      createdAt: this.clock(),
      resolvedAt: null,
      summary: null,
    });
    try {
      this.statements.createIncident.run(incident.id, incident.title, incident.serviceId, incident.severity, incident.createdAt.toISOString());
    } catch (error) {
      throw translateSqliteError(error);
    }
    return incident;
  }

  async resolveIncident(id: string, summary?: string): Promise<Incident> {
    const existing = this.statements.getIncident.get(id) as SqliteIncidentRow | undefined;
    if (!existing) throw new NotFoundError(`Incident "${id}" was not found`);
    const incident = incidentFromRow(existing);
    if (incident.status !== "open") throw new InvalidStateError(`Incident "${id}" is already resolved`);
    const normalizedSummary = summary?.trim() || null;
    const resolvedAt = this.clock();
    this.statements.resolveIncident.run(resolvedAt.toISOString(), normalizedSummary, id);
    return IncidentSchema.parse({ ...incident, status: "resolved", resolvedAt, summary: normalizedSummary });
  }

  async upsertService(service: Service): Promise<void> {
    const parsed = ServiceSchema.parse(service);
    try {
      this.statements.upsertService.run(parsed.id, parsed.name, parsed.createdAt.toISOString());
    } catch (error) {
      throw translateSqliteError(error);
    }
  }

  async upsertAlert(alert: Alert): Promise<void> {
    const parsed = AlertSchema.parse(alert);
    await this.getService(parsed.serviceId);
    try {
      this.statements.upsertAlert.run(parsed.id, parsed.serviceId, parsed.title, parsed.status, parsed.severity, parsed.triggeredAt.toISOString(), parsed.resolvedAt?.toISOString() ?? null);
    } catch (error) {
      throw translateSqliteError(error);
    }
  }

  async upsertFixtures(data: { services: Service[]; alerts: Alert[] }): Promise<void> {
    const services = data.services.map((service) => ServiceSchema.parse(service));
    const alerts = data.alerts.map((alert) => AlertSchema.parse(alert));
    this.database.exec("BEGIN IMMEDIATE;");
    try {
      for (const service of services) this.statements.upsertService.run(service.id, service.name, service.createdAt.toISOString());
      for (const alert of alerts) this.statements.upsertAlert.run(alert.id, alert.serviceId, alert.title, alert.status, alert.severity, alert.triggeredAt.toISOString(), alert.resolvedAt?.toISOString() ?? null);
      this.database.exec("COMMIT;");
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw translateSqliteError(error);
    }
  }

  async insertMemory(memory: Memory): Promise<void> {
    const parsed = MemorySchema.parse(memory);
    try {
      this.statements.insertMemory.run(
        parsed.id,
        parsed.userId,
        parsed.fact,
        encodeMemoryVector(parsed.embedding),
        parsed.createdAt.toISOString(),
      );
    } catch (error) {
      throw translateSqliteError(error);
    }
  }

  async insertMemoryIfNotDuplicate(
    memory: Memory,
    duplicateThreshold: number,
  ): Promise<boolean> {
    const parsed = MemorySchema.parse(memory);
    if (!Number.isFinite(duplicateThreshold)) {
      throw new ValidationError("Memory duplicate threshold must be finite");
    }

    this.database.exec("BEGIN IMMEDIATE;");
    try {
      const existing = (
        this.statements.listMemories.all(parsed.userId) as unknown as SqliteMemoryRow[]
      ).map(memoryFromRow);
      if (
        existing.some(
          (item) =>
            isMemoryDuplicateAtThreshold(
              memoryDotProduct(item.embedding, parsed.embedding),
              duplicateThreshold,
            ),
        )
      ) {
        this.database.exec("COMMIT;");
        return false;
      }

      this.statements.insertMemory.run(
        parsed.id,
        parsed.userId,
        parsed.fact,
        encodeMemoryVector(parsed.embedding),
        parsed.createdAt.toISOString(),
      );
      this.database.exec("COMMIT;");
      return true;
    } catch (error) {
      this.database.exec("ROLLBACK;");
      throw translateSqliteError(error);
    }
  }

  async listMemories(userId: string): Promise<Memory[]> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    const rows = this.statements.listMemories.all(
      parsedUserId,
    ) as unknown as SqliteMemoryRow[];
    return rows.map(memoryFromRow);
  }

  async deleteMemory(userId: string, id: string): Promise<void> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    const parsedId = MemoryIdSchema.parse(id);
    this.statements.deleteMemory.run(parsedId, parsedUserId);
  }

  close(): void {
    this.database.close();
  }
}

function translateSqliteError(error: unknown): Error {
  if (
    error instanceof Error &&
    /(?:SQLITE_CONSTRAINT|constraint failed)/i.test(`${"code" in error ? String(error.code) : ""} ${error.message}`)
  ) {
    return new ValidationError("SQLite rejected the operation because it violates a data constraint");
  }
  return error instanceof Error ? error : new Error(String(error));
}

function serviceFromRow(row: SqliteServiceRow): Service {
  return ServiceSchema.parse({ id: row.id, name: row.name, createdAt: new Date(row.created_at) });
}
function alertFromRow(row: SqliteAlertRow): Alert {
  return AlertSchema.parse({ id: row.id, serviceId: row.service_id, title: row.title, status: row.status, severity: row.severity, triggeredAt: new Date(row.triggered_at), resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null });
}
function incidentFromRow(row: SqliteIncidentRow): Incident {
  return IncidentSchema.parse({ id: row.id, title: row.title, serviceId: row.service_id, severity: row.severity, status: row.status, createdAt: new Date(row.created_at), resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null, summary: row.summary });
}
function runbookFromRow(row: SqliteRunbookRow): Runbook {
  return RunbookSchema.parse({ id: row.id, serviceId: row.service_id, title: row.title, body: row.body, version: row.version, updatedAt: new Date(row.updated_at) });
}
function memoryFromRow(row: SqliteMemoryRow): Memory {
  return MemorySchema.parse({
    id: row.id,
    userId: row.user_id,
    fact: row.fact,
    embedding: decodeMemoryVector(row.embedding),
    createdAt: new Date(row.created_at),
  });
}
