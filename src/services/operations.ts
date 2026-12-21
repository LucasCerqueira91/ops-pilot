import {
  CreateIncidentSchema,
  IncidentFilterSchema,
  type AlertStatus,
  type CreateIncident,
  type IncidentFilter,
} from "../models/domain.js";
import { ValidationError } from "./domain-errors.js";
import type { OperationsStore } from "../store/operations-store.js";

export class OperationsService {
  constructor(private readonly store: OperationsStore) {}

  async listAlerts(status: AlertStatus | "all" = "firing") {
    return this.store.listAlerts(status);
  }

  async openIncident(input: CreateIncident) {
    const parsed = CreateIncidentSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid incident input");
    }
    return this.store.createIncident(parsed.data);
  }

  async listIncidents(status: IncidentFilter = "open") {
    const parsedStatus = IncidentFilterSchema.safeParse(status);
    if (!parsedStatus.success) {
      throw new ValidationError(parsedStatus.error.issues[0]?.message ?? "Invalid incident status");
    }
    return this.store.listIncidents(parsedStatus.data);
  }

  async getRunbook(serviceId: string) {
    const parsedServiceId = serviceId.trim();
    if (!parsedServiceId) throw new ValidationError("Service id is required");
    return this.store.getRunbook(parsedServiceId);
  }

  async resolveIncident(id: string, summary?: string) {
    const parsedId = id.trim();
    if (!parsedId) throw new ValidationError("Incident id is required");
    const parsedSummary = summary?.trim();
    return this.store.resolveIncident(parsedId, parsedSummary || undefined);
  }
}
