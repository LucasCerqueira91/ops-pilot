import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { SqliteOpsStore } from "./sqlite-ops-store.js";
import { InvalidStateError, NotFoundError, ValidationError } from "../services/domain-errors.js";
import type { Memory } from "../models/memory.js";

test("SQLite seeds services, alerts, and runbooks idempotently", async () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    await store.createIncident({ title: "Keep custom incident", serviceId: "payment-api", severity: "medium" });
    store.database.prepare("UPDATE runbooks SET body = ? WHERE id = ?").run("Locally maintained recovery steps", "checkout-payment-api");
    await store.seed();
    await store.seed();
    assert.equal((await store.listServices()).length, 5);
    assert.equal((await store.listAlerts("all")).length, 6);
    assert.equal((await store.listAlerts("firing")).length, 3);
    assert.equal((await store.listAlerts("resolved")).length, 3);
    assert.equal((await store.listIncidents("all")).length, 1);
    assert.match((await store.getRunbook("payment-api")).body, /Locally maintained/);
    assert.ok(await store.getRunbook("payment-api"));
    assert.ok(await store.getRunbook("auth-service"));
  } finally {
    store.close();
  }
});

test("SQLite uses OPSPILOT_DB when no constructor path is provided", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ops-pilot-sqlite-env-"));
  const path = join(directory, "configured", "ops.db");
  const previous = process.env.OPSPILOT_DB;
  process.env.OPSPILOT_DB = path;
  try {
    const store = await SqliteOpsStore.open();
    try {
      assert.equal((await store.listServices()).length, 5);
    } finally {
      store.close();
    }
  } finally {
    if (previous === undefined) delete process.env.OPSPILOT_DB;
    else process.env.OPSPILOT_DB = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite falls back to ./data/opspilot.db when OPSPILOT_DB is empty", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ops-pilot-sqlite-default-"));
  const previousDirectory = process.cwd();
  const previous = process.env.OPSPILOT_DB;
  process.chdir(directory);
  delete process.env.OPSPILOT_DB;
  try {
    const store = await SqliteOpsStore.open();
    try {
      assert.equal((await store.listServices()).length, 5);
    } finally {
      store.close();
    }
  } finally {
    process.chdir(previousDirectory);
    if (previous === undefined) delete process.env.OPSPILOT_DB;
    else process.env.OPSPILOT_DB = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite creates, lists, filters, and resolves incidents with summary", async () => {
  const store = new SqliteOpsStore(":memory:", {
    createId: () => "00000000-0000-4000-8000-000000000001",
    clock: () => new Date("2026-12-17T12:00:00.000Z"),
  });
  try {
    const incident = await store.createIncident({
      title: "Checkout unavailable",
      serviceId: "payment-api",
      severity: "high",
    });
    assert.equal(incident.status, "open");
    assert.equal((await store.listIncidents()).length, 1);
    assert.equal((await store.listIncidents("resolved")).length, 0);
    const resolved = await store.resolveIncident(incident.id, "Service recovered");
    assert.equal(resolved.status, "resolved");
    assert.equal(resolved.summary, "Service recovered");
    assert.equal((await store.listIncidents("resolved")).length, 1);
    assert.equal((await store.listIncidents("all")).length, 1);
  } finally {
    store.close();
  }
});

test("SQLite CHECK constraints reject invalid status and severity", async () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    assert.throws(() => store.database.prepare(
      "INSERT INTO alerts (id, service_id, title, status, severity, triggered_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("bad-alert", "payment-api", "Invalid", "pending", "critical", new Date().toISOString(), null));
    assert.throws(() => store.database.prepare(
      "INSERT INTO alerts (id, service_id, title, status, severity, triggered_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("bad-alert-severity", "payment-api", "Invalid", "firing", "sev2", new Date().toISOString(), null));
    assert.throws(() => store.database.prepare(
      "INSERT INTO incidents (id, title, service_id, severity, status, created_at, resolved_at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("00000000-0000-4000-8000-000000000002", "Invalid", "payment-api", "sev2", "open", new Date().toISOString(), null, null));
    assert.throws(() => store.database.prepare(
      "INSERT INTO incidents (id, title, service_id, severity, status, created_at, resolved_at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("00000000-0000-4000-8000-000000000004", "Invalid", "payment-api", "high", "mitigated", new Date().toISOString(), null, null));
    assert.throws(() => store.database.prepare(
      "INSERT INTO services (id, name, created_at) VALUES (?, ?, ?)",
    ).run("bad_slug", "Invalid", new Date().toISOString()));
    assert.throws(() => store.database.prepare(
      "INSERT INTO runbooks (id, service_id, title, body, version, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("bad-runbook", "unknown-service", "Invalid", "Body", "1", new Date().toISOString()));
    assert.throws(() => store.database.prepare(
      "INSERT INTO runbooks (id, service_id, title, body, version, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("bad_runbook", "payment-api", "Invalid", "Body", "1", new Date().toISOString()));
    assert.throws(() => store.database.prepare(
      "INSERT INTO runbooks (id, service_id, title, body, version, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("empty-runbook", "payment-api", " ", "Body", "1", new Date().toISOString()));
  } finally {
    store.close();
  }
});

test("SQLite file-backed store preserves incidents and summaries after reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ops-pilot-sqlite-"));
  const path = join(directory, "operations.db");
  try {
    const first = await SqliteOpsStore.open(path, {
      createId: () => "00000000-0000-4000-8000-000000000003",
      clock: () => new Date("2026-12-17T12:00:00.000Z"),
    });
    const created = await first.createIncident({ title: "Persistent incident", serviceId: "payment-api", severity: "critical" });
    await first.resolveIncident(created.id, "Recovery confirmed");
    first.close();

    const reopened = await SqliteOpsStore.open(path);
    try {
      const incidents = await reopened.listIncidents("all");
      assert.equal(incidents.length, 1);
      assert.equal(incidents[0]?.summary, "Recovery confirmed");
      assert.equal((await reopened.listServices()).length, 5);
    } finally {
      reopened.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite :memory: stores are isolated", async () => {
  const first = new SqliteOpsStore(":memory:");
  const second = new SqliteOpsStore(":memory:");
  try {
    await first.createIncident({ title: "Private to first store", serviceId: "payment-api", severity: "low" });
    assert.equal((await first.listIncidents()).length, 1);
    assert.equal((await second.listIncidents()).length, 0);
  } finally {
    first.close();
    second.close();
  }
});

test("SQLite rejects unknown and already-resolved incident IDs", async () => {
  const store = new SqliteOpsStore(":memory:", {
    createId: () => "00000000-0000-4000-8000-000000000099",
  });
  try {
    await assert.rejects(store.resolveIncident("00000000-0000-4000-8000-000000000099"), NotFoundError);
    const incident = await store.createIncident({ title: "Resolve once", serviceId: "payment-api", severity: "low" });
    await assert.rejects(
      store.createIncident({ title: "Duplicate ID", serviceId: "payment-api", severity: "low" }),
      ValidationError,
    );
    await store.resolveIncident(incident.id);
    await assert.rejects(store.resolveIncident(incident.id), InvalidStateError);
  } finally {
    store.close();
  }
});

test("SQLite persists memory vectors as BLOBs and scopes reads by user", async () => {
  const store = new SqliteOpsStore(":memory:");
  const memory: Memory = {
    id: "00000000-0000-4000-8000-000000000011",
    userId: "operator-1",
    fact: "Maintenance happens on Tuesdays",
    embedding: new Float32Array(384).fill(0.1),
    createdAt: new Date("2026-12-21T12:00:00.000Z"),
  };
  try {
    await store.insertMemory(memory);

    const stored = await store.listMemories("operator-1");
    const otherUserRecords = await store.listMemories("operator-2");
    const blob = store.database.prepare(
      "SELECT typeof(embedding) AS type FROM memories WHERE id = ?",
    ).get(memory.id) as { type: string };

    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.fact, memory.fact);
    assert.deepEqual(stored[0]?.embedding, memory.embedding);
    assert.equal(stored[0]?.createdAt.toISOString(), memory.createdAt.toISOString());
    assert.equal(otherUserRecords.length, 0);
    assert.equal(blob.type, "blob");
  } finally {
    store.close();
  }
});

test("SQLite atomically deduplicates same-user memory and deletes by owner", async () => {
  const store = new SqliteOpsStore(":memory:");
  const vector = new Float32Array(384);
  vector[0] = 1;
  const first: Memory = {
    id: "00000000-0000-4000-8000-000000000031",
    userId: "operator-1",
    fact: "Original fact",
    embedding: vector,
    createdAt: new Date("2026-12-21T12:00:00.000Z"),
  };
  const duplicate: Memory = {
    ...first,
    id: "00000000-0000-4000-8000-000000000032",
    fact: "Duplicate fact",
  };
  const foreign: Memory = {
    ...duplicate,
    id: "00000000-0000-4000-8000-000000000033",
    userId: "operator-2",
  };
  try {
    const results = await Promise.all([
      store.insertMemoryIfNotDuplicate(first, 0.92),
      store.insertMemoryIfNotDuplicate(duplicate, 0.92),
    ]);

    assert.deepEqual(results.sort(), [false, true]);
    assert.equal(await store.insertMemoryIfNotDuplicate(foreign, 0.92), true);
    await store.deleteMemory("operator-1", first.id);
    await store.deleteMemory("operator-1", first.id);
    await store.deleteMemory(
      "operator-1",
      "00000000-0000-4000-8000-000000000034",
    );
    await store.deleteMemory("operator-1", foreign.id);
    assert.equal((await store.listMemories("operator-1")).length, 0);
    assert.equal((await store.listMemories("operator-2"))[0]?.id, foreign.id);
  } finally {
    store.close();
  }
});
