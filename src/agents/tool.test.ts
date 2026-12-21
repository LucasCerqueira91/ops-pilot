import assert from "node:assert/strict";
import test from "node:test";
import { MemoryOperationsStore } from "../store/memory-store.js";
import { SqliteOpsStore } from "../store/sqlite-ops-store.js";
import {
  CheckProviderStatusInputSchema,
  ConsultarRunbookInputSchema,
  ListIncidentsInputSchema,
  OpenIncidentInputSchema,
  createOpsTools,
} from "./tool.js";

test("tool schemas validate inputs before delegating to the store", async () => {
  const store = new MemoryOperationsStore({
    createId: () => "00000000-0000-4000-8000-000000000002",
  });
  const tools = createOpsTools(store);

  assert.equal(tools.list_alerts.name, "list_alerts");
  assert.equal(tools.open_incident.name, "open_incident");
  assert.equal(tools.resolve_incident.name, "resolve_incident");
  assert.equal(tools.list_incidents.name, "list_incidents");
  assert.equal(tools.consultar_runbook.name, "consultar_runbook");
  assert.match(tools.open_incident.description, /Exemplo:/);
  assert.match(tools.resolve_incident.description, /Limites:/);
  assert.match(tools.list_incidents.description, /Não usar/);
  assert.match(ConsultarRunbookInputSchema.shape.service.description ?? "", /ID do serviço/);
  assert.match(ListIncidentsInputSchema.shape.status.description ?? "", /open/);
  await assert.rejects(
    tools.open_incident.invoke({
      title: "",
      service: "payment-api",
      severity: "high",
    }),
  );
  await assert.rejects(
    tools.open_incident.invoke({
      title: "Valid title",
      service: "unknown-service",
      severity: "high",
    }),
    /service/i,
  );
  assert.equal(OpenIncidentInputSchema.safeParse({
    title: "Invalid severity",
    service: "payment-api",
    severity: "sev2",
  }).success, false);
  assert.equal((await store.listIncidents()).length, 0);
});

test("alert output is readable and incident tools return delegated results", async () => {
  const store = new MemoryOperationsStore({
    createId: () => "00000000-0000-4000-8000-000000000003",
    clock: () => new Date("2026-02-01T00:00:00.000Z"),
  });
  const tools = createOpsTools(store);
  const alerts = await tools.list_alerts.invoke({ status: "firing" });
  const created = JSON.parse(
    await tools.open_incident.invoke({
      title: "Database unavailable",
      service: "payment-api",
      severity: "critical",
    }),
  ) as { id: string; status: string; createdAt: string };
  const resolved = JSON.parse(
    await tools.resolve_incident.invoke({ id: created.id, summary: "Recovery validated" }),
  ) as { id: string; status: string; resolvedAt: string; summary: string | null };

  assert.match(alerts, /^Found 3 firing alert\(s\):/);
  assert.match(
    alerts,
    /\[alert-001\] payment-api \| critical \| High error rate on \/checkout/,
  );
  assert.match(
    alerts,
    /\[alert-003\] order-service \| critical \| DB connection pool exhausted/,
  );
  assert.equal(created.status, "open");
  assert.equal(resolved.id, created.id);
  assert.equal(resolved.status, "resolved");
  assert.equal(resolved.summary, "Recovery validated");
  assert.ok(Date.parse(resolved.resolvedAt) > 0);
  assert.match(await tools.list_incidents.invoke({ status: "resolved" }), /Database unavailable/);
  assert.match(await tools.consultar_runbook.invoke({ service: "payment-api" }), /Checkout recovery/);
  await assert.rejects(tools.consultar_runbook.invoke({ service: "unknown-service" }), /runbook/i);
});

test("incident and runbook tools work against SQLite :memory:", async () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    const tools = createOpsTools(store);
    assert.match(await tools.list_incidents.invoke({}), /Found 0 open incident/);
    assert.match(await tools.consultar_runbook.invoke({ service: "auth-service" }), /Authentication recovery/);
    const created = JSON.parse(await tools.open_incident.invoke({
      title: "Authentication errors",
      service: "auth-service",
      severity: "high",
    })) as { id: string };
    assert.match(await tools.list_incidents.invoke({ status: "open" }), new RegExp(created.id));
  } finally {
    store.close();
  }
});

test("provider status tool validates input and returns only compact validated status", async () => {
  const expectedUrls = {
    github: "https://www.githubstatus.com/api/v2/status.json",
    cloudflare: "https://www.cloudflarestatus.com/api/v2/status.json",
  };
  const calls: string[] = [];
  const tools = createOpsTools(new MemoryOperationsStore(), {
    fetch: async (input) => {
      calls.push(String(input));
      return Response.json({
        status: { indicator: "major", description: "Major service outage" },
        page: { name: "ignored extra data" },
      });
    },
  });

  assert.equal(CheckProviderStatusInputSchema.parse({}).provider, "github");
  assert.match(
    CheckProviderStatusInputSchema.shape.provider.description ?? "",
    /github.*cloudflare/i,
  );
  assert.equal(CheckProviderStatusInputSchema.safeParse({ provider: "aws" }).success, false);
  assert.match(tools.check_provider_status.description, /indisponibilidade externa/i);
  assert.match(tools.check_provider_status.description, /Exemplo:/);

  assert.equal(
    await tools.check_provider_status.invoke({}),
    "major: Major service outage",
  );
  assert.equal(
    await tools.check_provider_status.invoke({ provider: "cloudflare" }),
    "major: Major service outage",
  );
  assert.deepEqual(calls, [expectedUrls.github, expectedUrls.cloudflare]);

  const countBeforeInvalid = calls.length;
  await assert.rejects(
    tools.check_provider_status.invoke({ provider: "aws" } as never),
  );
  assert.equal(calls.length, countBeforeInvalid);
});

test("provider status tool returns safe errors without retry for HTTP and invalid payloads", async () => {
  for (const scenario of [
    { name: "HTTP 404", response: new Response("sensitive body", { status: 404 }) },
    { name: "HTTP 302", response: new Response(null, { status: 302 }) },
    { name: "invalid JSON", response: new Response("not json", { status: 200 }) },
    {
      name: "invalid schema",
      response: Response.json({ status: { indicator: "", description: 123 } }),
    },
  ]) {
    let calls = 0;
    const tools = createOpsTools(new MemoryOperationsStore(), {
      fetch: async () => {
        calls += 1;
        return scenario.response;
      },
    });
    const result = await tools.check_provider_status.invoke({ provider: "github" });
    assert.equal(calls, 1, `${scenario.name} must not retry`);
    assert.match(result, /status|JSON|payload|inválid|HTTP/i);
    assert.doesNotMatch(result, /sensitive body|not json|123/);
  }
});

test("provider status tool retries timeout, network failures, and HTTP 5xx once", async () => {
  const transientFailures: Array<{
    name: string;
    failFirst: (calls: number) => Promise<Response>;
  }> = [
    {
      name: "timeout",
      failFirst: async (calls) => {
        if (calls === 1) throw new DOMException("private timeout detail", "TimeoutError");
        return Response.json({ status: { indicator: "none", description: "All systems operational" } });
      },
    },
    {
      name: "network error",
      failFirst: async (calls) => {
        if (calls === 1) throw new TypeError("private network detail");
        return Response.json({ status: { indicator: "minor", description: "Partial outage" } });
      },
    },
    {
      name: "HTTP 5xx",
      failFirst: async (calls) =>
        calls === 1
          ? new Response("private upstream body", { status: 503 })
          : Response.json({ status: { indicator: "none", description: "Operational" } }),
    },
  ];

  for (const scenario of transientFailures) {
    const signals: AbortSignal[] = [];
    let calls = 0;
    const tools = createOpsTools(new MemoryOperationsStore(), {
      fetch: async (_input, init) => {
        calls += 1;
        assert.ok(init?.signal instanceof AbortSignal);
        signals.push(init.signal);
        return scenario.failFirst(calls);
      },
    });

    const result = await tools.check_provider_status.invoke({ provider: "github" });

    assert.equal(calls, 2, `${scenario.name} should retry exactly once`);
    assert.notEqual(signals[0], signals[1], "each attempt must use a fresh signal");
    assert.equal(result.includes("private"), false);
  }
});

test("provider status tool caps retries and returns safe final failure text", async () => {
  let calls = 0;
  const tools = createOpsTools(new MemoryOperationsStore(), {
    fetch: async () => {
      calls += 1;
      throw new TypeError("private network detail");
    },
  });

  const result = await tools.check_provider_status.invoke({ provider: "cloudflare" });

  assert.equal(calls, 2);
  assert.match(result, /cloudflare/i);
  assert.match(result, /rede|network/i);
  assert.doesNotMatch(result, /private network detail/);
});
