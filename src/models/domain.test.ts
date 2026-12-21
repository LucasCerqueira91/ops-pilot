import assert from "node:assert/strict";
import test from "node:test";
import { IncidentFilterSchema, IncidentSchema, SeveritySchema } from "./domain.js";

const incidentBase = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Payment failure",
  serviceId: "payment-api",
  severity: "high",
  createdAt: new Date("2026-12-17T12:00:00.000Z"),
};

test("domain schemas accept only supported incident filters and severities", () => {
  assert.equal(IncidentFilterSchema.parse("open"), "open");
  assert.equal(IncidentFilterSchema.parse("resolved"), "resolved");
  assert.equal(IncidentFilterSchema.parse("all"), "all");
  assert.equal(SeveritySchema.parse("critical"), "critical");
  assert.throws(() => IncidentFilterSchema.parse("mitigated"));
  assert.throws(() => SeveritySchema.parse("sev2"));
});

test("incident schema enforces open/resolved timestamp and summary invariants", () => {
  assert.equal(IncidentSchema.parse({
    ...incidentBase,
    status: "open",
    resolvedAt: null,
    summary: null,
  }).summary, null);
  assert.equal(IncidentSchema.parse({
    ...incidentBase,
    status: "resolved",
    resolvedAt: new Date("2026-12-17T13:00:00.000Z"),
    summary: "Recovery validated",
  }).summary, "Recovery validated");
  assert.throws(() => IncidentSchema.parse({
    ...incidentBase,
    status: "open",
    resolvedAt: null,
    summary: "Not resolved yet",
  }));
  assert.throws(() => IncidentSchema.parse({
    ...incidentBase,
    status: "resolved",
    resolvedAt: null,
    summary: null,
  }));
});