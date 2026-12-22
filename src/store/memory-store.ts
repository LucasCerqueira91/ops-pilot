import {
  AlertSchema,
  CreateIncidentSchema,
  IncidentSchema,
  IncidentFilterSchema,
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
  MemorySchema,
  MemoryUserIdSchema,
  MemoryIdSchema,
  isMemoryDuplicateAtThreshold,
  memoryDotProduct,
  type Memory,
} from "../models/memory.js";
import {
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "../services/domain-errors.js";
import type { OperationsStore } from "./operations-store.js";
import type { MemoryRepository } from "./memory-repository.js";
import {
  createSeedData,
  createSeedRunbooks,
  type OperationsData,
} from "./seed-data.js";

export interface MemoryStoreOptions {
  clock?: () => Date;
  createId?: () => string;
  data?: OperationsData;
  persist?: (data: OperationsData) => Promise<void>;
}

export class MemoryOperationsStore implements OperationsStore, MemoryRepository {
  private readonly services = new Map<string, Service>();
  private readonly alerts = new Map<string, Alert>();
  private readonly incidents = new Map<string, Incident>();
  private readonly memories = new Map<string, Memory>();
  private readonly clock: () => Date;
  private readonly createId: () => string;
  private readonly persist?: (data: OperationsData) => Promise<void>;

  constructor(options: MemoryStoreOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.createId = options.createId ?? (() => crypto.randomUUID());
    this.persist = options.persist;
    const seed = options.data ?? {
      ...createSeedData(),
      incidents: [],
    };
    for (const service of seed.services) {
      this.services.set(service.id, copyService(service));
    }
    for (const alert of seed.alerts) {
      this.alerts.set(alert.id, copyAlert(alert));
    }
    for (const incident of seed.incidents) {
      this.incidents.set(incident.id, copyIncident(incident));
    }
  }

  async listServices(): Promise<Service[]> {
    return [...this.services.values()].map(copyService);
  }

  async getService(id: string): Promise<Service> {
    const service = this.services.get(id);
    if (!service) throw new NotFoundError(`Service "${id}" was not found`);
    return copyService(service);
  }

  async listAlerts(status: AlertStatus | "all" = "all"): Promise<Alert[]> {
    return [...this.alerts.values()]
      .filter((alert) => status === "all" || alert.status === status)
      .map(copyAlert);
  }

  async listIncidents(status: IncidentFilter = "open"): Promise<Incident[]> {
    const filter = IncidentFilterSchema.parse(status);
    return [...this.incidents.values()]
      .filter((incident) => filter === "all" || incident.status === filter)
      .map(copyIncident);
  }

  async getRunbook(serviceId: string): Promise<Runbook> {
    const runbooks: Runbook[] = createSeedRunbooks();
    const runbook = runbooks.find((item) => item.serviceId === serviceId);
    if (!runbook) throw new NotFoundError(`Runbook for service "${serviceId}" was not found`);
    return RunbookSchema.parse({ ...runbook, updatedAt: new Date(runbook.updatedAt) });
  }

  async createIncident(input: CreateIncident): Promise<Incident> {
    const validInput = CreateIncidentSchema.parse(input);
    await this.getService(validInput.serviceId);
    const incident = IncidentSchema.parse({
      ...validInput,
      id: this.createId(),
      status: "open",
      createdAt: this.clock(),
      resolvedAt: null,
      summary: null,
    });
    await this.persistSnapshot({ incidents: [...this.incidents.values(), incident] });
    this.incidents.set(incident.id, incident);
    return copyIncident(incident);
  }

  async resolveIncident(id: string, summary?: string): Promise<Incident> {
    const incident = this.incidents.get(id);
    if (!incident) throw new NotFoundError(`Incident "${id}" was not found`);
    if (incident.status !== "open") {
      throw new InvalidStateError(`Incident "${id}" is already resolved`);
    }
    const resolved = IncidentSchema.parse({
      ...incident,
      status: "resolved",
      resolvedAt: this.clock(),
      summary: summary?.trim() || null,
    });
    await this.persistSnapshot({
      incidents: [...this.incidents.values()].map((item) =>
        item.id === id ? resolved : item,
      ),
    });
    this.incidents.set(id, resolved);
    return copyIncident(resolved);
  }

  async upsertService(service: Service): Promise<void> {
    const validService = ServiceSchema.parse(service);
    await this.persistSnapshot({
      services: [...this.services.values()].filter(
        (item) => item.id !== validService.id,
      ).concat(validService),
    });
    this.services.set(validService.id, copyService(validService));
  }

  async upsertAlert(alert: Alert): Promise<void> {
    const validAlert = AlertSchema.parse(alert);
    await this.getService(validAlert.serviceId);
    await this.persistSnapshot({
      alerts: [...this.alerts.values()].filter(
        (item) => item.id !== validAlert.id,
      ).concat(validAlert),
    });
    this.alerts.set(validAlert.id, copyAlert(validAlert));
  }

  async upsertFixtures(data: { services: Service[]; alerts: Alert[] }): Promise<void> {
    const services = data.services.map((service) => ServiceSchema.parse(service));
    const alerts = data.alerts.map((alert) => AlertSchema.parse(alert));
    const serviceIds = new Set([
      ...this.services.keys(),
      ...services.map((service) => service.id),
    ]);
    for (const alert of alerts) {
      if (!serviceIds.has(alert.serviceId)) {
        throw new NotFoundError(`Service "${alert.serviceId}" was not found`);
      }
    }

    await this.persistSnapshot({
      services: mergeById(this.services, services),
      alerts: mergeById(this.alerts, alerts),
    });
    for (const service of services) this.services.set(service.id, copyService(service));
    for (const alert of alerts) this.alerts.set(alert.id, copyAlert(alert));
  }

  async insertMemory(memory: Memory): Promise<void> {
    const parsed = MemorySchema.parse(memory);
    if (this.memories.has(parsed.id)) {
      throw new ValidationError(`Memory "${parsed.id}" already exists`);
    }
    this.memories.set(parsed.id, copyMemory(parsed));
  }

  async insertMemoryIfNotDuplicate(
    memory: Memory,
    duplicateThreshold: number,
  ): Promise<boolean> {
    const parsed = MemorySchema.parse(memory);
    if (
      [...this.memories.values()].some(
        (existing) =>
          existing.userId === parsed.userId &&
          isMemoryDuplicateAtThreshold(
            memoryDotProduct(existing.embedding, parsed.embedding),
            duplicateThreshold,
          ),
      )
    ) {
      return false;
    }
    if (this.memories.has(parsed.id)) {
      throw new ValidationError(`Memory "${parsed.id}" already exists`);
    }
    this.memories.set(parsed.id, copyMemory(parsed));
    return true;
  }

  async listMemories(userId: string): Promise<Memory[]> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    return [...this.memories.values()]
      .filter((memory) => memory.userId === parsedUserId)
      .map(copyMemory);
  }

  async deleteMemory(userId: string, id: string): Promise<void> {
    const parsedUserId = MemoryUserIdSchema.parse(userId);
    const parsedId = MemoryIdSchema.parse(id);
    if (this.memories.get(parsedId)?.userId === parsedUserId) {
      this.memories.delete(parsedId);
    }
  }

  private async persistSnapshot(
    changes: Partial<OperationsData>,
  ): Promise<void> {
    if (!this.persist) return;
    await this.persist({
      services: (changes.services ?? [...this.services.values()]).map(copyService),
      alerts: (changes.alerts ?? [...this.alerts.values()]).map(copyAlert),
      incidents: (changes.incidents ?? [...this.incidents.values()]).map(
        copyIncident,
      ),
    });
  }
}

function mergeById<T extends { id: string }>(
  current: Map<string, T>,
  incoming: T[],
): T[] {
  const merged = new Map(current);
  for (const item of incoming) merged.set(item.id, item);
  return [...merged.values()];
}

function copyService(service: Service): Service {
  return { ...service, createdAt: new Date(service.createdAt) };
}

function copyAlert(alert: Alert): Alert {
  return {
    ...alert,
    triggeredAt: new Date(alert.triggeredAt),
    resolvedAt: alert.resolvedAt ? new Date(alert.resolvedAt) : null,
  };
}

function copyIncident(incident: Incident): Incident {
  return {
    ...incident,
    createdAt: new Date(incident.createdAt),
    resolvedAt: incident.resolvedAt ? new Date(incident.resolvedAt) : null,
  };
}

function copyMemory(memory: Memory): Memory {
  return {
    ...memory,
    embedding: new Float32Array(memory.embedding),
    createdAt: new Date(memory.createdAt),
  };
}
