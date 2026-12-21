import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  AlertSchema,
  IncidentSchema,
  ServiceSchema,
  type Alert,
  type Incident,
  type Runbook,
  type Service,
} from "../models/domain.js";

export interface OperationsData {
  services: Service[];
  alerts: Alert[];
  incidents: Incident[];
}

export const DEFAULT_JSON_DATABASE_PATH = fileURLToPath(
  new URL("./seed-data.json", import.meta.url),
);

const JsonDatabaseSchema = z
  .object({
    services: z.array(
      z
        .object({
          id: z.string(),
          name: z.string(),
          createdAt: z.coerce.date(),
        })
        .strict(),
    ),
    alerts: z.array(
      z
        .object({
          id: z.string(),
          serviceId: z.string(),
          title: z.string(),
          status: z.enum(["firing", "resolved"]),
          severity: z.enum(["low", "medium", "high", "critical"]),
          triggeredAt: z.coerce.date(),
          resolvedAt: z.coerce.date().nullable(),
        })
        .strict(),
    ),
    incidents: z.array(
      z
        .object({
          id: z.string(),
          title: z.string(),
          serviceId: z.string(),
          severity: z.enum(["low", "medium", "high", "critical"]),
          status: z.enum(["open", "resolved"]),
          createdAt: z.coerce.date(),
          resolvedAt: z.coerce.date().nullable(),
          summary: z.string().nullable().optional().default(null),
        })
        .strict(),
    ),
  })
  .strict();

export function readOperationsData(
  filePath = DEFAULT_JSON_DATABASE_PATH,
): OperationsData {
  return parseOperationsDataJson(JSON.parse(readFileSync(filePath, "utf8")));
}

export function parseOperationsDataJson(value: unknown): OperationsData {
  const parsed = JsonDatabaseSchema.parse(value);
  const services = parsed.services.map((service) =>
    ServiceSchema.parse(service),
  );
  const alerts = parsed.alerts.map((alert) => AlertSchema.parse(alert));
  const incidents = parsed.incidents.map((incident) =>
    IncidentSchema.parse({ ...incident, summary: incident.summary ?? null }),
  );
  const serviceIds = new Set(services.map((service) => service.id));
  assertUniqueIds("service", services);
  assertUniqueIds("alert", alerts);
  assertUniqueIds("incident", incidents);

  for (const record of [...alerts, ...incidents]) {
    if (!serviceIds.has(record.serviceId)) {
      throw new Error(
        `JSON database references unknown service "${record.serviceId}"`,
      );
    }
  }

  return { services, alerts, incidents };
}

function assertUniqueIds(recordsType: string, records: { id: string }[]): void {
  const seen = new Set<string>();
  for (const record of records) {
    if (seen.has(record.id)) {
      throw new Error(
        `JSON database contains duplicate ${recordsType} id "${record.id}"`,
      );
    }
    seen.add(record.id);
  }
}

export function createSeedData(): { services: Service[]; alerts: Alert[] } {
  const data = readOperationsData();
  return {
    services: data.services.map((service) => ({
      ...service,
      createdAt: new Date(service.createdAt),
    })),
    alerts: data.alerts.map((alert) => ({
      ...alert,
      triggeredAt: new Date(alert.triggeredAt),
      resolvedAt: alert.resolvedAt ? new Date(alert.resolvedAt) : null,
    })),
  };
}

export function createSeedRunbooks(): Runbook[] {
  return [
    {
      id: "checkout-payment-api",
      serviceId: "payment-api",
      title: "Checkout recovery",
      body: "Check payment-api health, inspect checkout errors, verify dependencies, and roll back the latest release if error rates remain elevated.",
      version: "1",
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    {
      id: "payments-payment-api",
      serviceId: "payment-api",
      title: "Payments recovery",
      body: "Check payment provider connectivity, inspect retry saturation, and verify idempotency before replaying transactions.",
      version: "1",
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    {
      id: "auth-auth-service",
      serviceId: "auth-service",
      title: "Authentication recovery",
      body: "Check identity-provider connectivity, token validation configuration, and authentication error rates.",
      version: "1",
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    },
  ].map((runbook) => ({ ...runbook, updatedAt: new Date(runbook.updatedAt) }));
}
