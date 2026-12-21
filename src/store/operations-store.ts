import type {
  Alert,
  AlertStatus,
  CreateIncident,
  Incident,
  IncidentFilter,
  Runbook,
  Service,
} from "../models/domain.js";

export interface OperationsStore {
  listServices(): Promise<Service[]>;
  getService(id: string): Promise<Service>;
  listAlerts(status?: AlertStatus | "all"): Promise<Alert[]>;
  listIncidents(status?: IncidentFilter): Promise<Incident[]>;
  getRunbook(serviceId: string): Promise<Runbook>;
  createIncident(input: CreateIncident): Promise<Incident>;
  resolveIncident(id: string, summary?: string): Promise<Incident>;
  upsertService(service: Service): Promise<void>;
  upsertAlert(alert: Alert): Promise<void>;
  upsertFixtures(data: { services: Service[]; alerts: Alert[] }): Promise<void>;
}
