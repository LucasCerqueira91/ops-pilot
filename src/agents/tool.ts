import { tool } from "@langchain/core/tools";
import { z } from "zod";
import type { OperationsStore } from "../store/operations-store.js";
import { OperationsService } from "../services/operations.js";

export const ListAlertsInputSchema = z
  .object({
    status: z.enum(["firing", "resolved", "all"]).default("firing").describe("Estado dos alertas a consultar; use firing para ativos, resolved para encerrados ou all para todos."),
  })
  .strict();

export const OpenIncidentInputSchema = z
  .object({
    title: z.string().trim().min(1).describe("Título curto e factual do incidente, sem incluir hipóteses não confirmadas."),
    service: z.string().trim().min(1).describe("ID de um serviço existente, por exemplo payment-api ou auth-service."),
    severity: z.enum(["low", "medium", "high", "critical"]).describe("Severidade observada: low, medium, high ou critical."),
  })
  .strict();

export const ResolveIncidentInputSchema = z
  .object({
    id: z.string().trim().min(1).describe("UUID do incidente atualmente aberto que deve ser resolvido."),
    summary: z.string().trim().min(1).optional().describe("Resumo opcional da causa ou da ação que confirmou a recuperação."),
  })
  .strict();

export const ListIncidentsInputSchema = z.object({
  status: z.enum(["open", "resolved", "all"]).default("open").describe("Estado dos incidentes; open lista ativos, resolved lista encerrados e all lista ambos."),
}).strict();

export const ConsultarRunbookInputSchema = z.object({
  service: z.string().trim().min(1).describe("ID do serviço no domínio OpsPilot cujo runbook operacional será consultado."),
}).strict();

export const CheckProviderStatusInputSchema = z
  .object({
    provider: z
      .enum(["github", "cloudflare"])
      .default("github")
      .describe("Provedor externo a verificar: github para dependências do GitHub ou cloudflare para serviços Cloudflare; escolha conforme a dependência suspeita."),
  })
  .strict();

const ProviderStatusResponseSchema = z
  .object({
    status: z
      .object({
        indicator: z.string().trim().min(1),
        description: z.string().trim().min(1),
      })
      .passthrough(),
  })
  .passthrough();

const PROVIDER_STATUS_URLS = {
  github: "https://www.githubstatus.com/api/v2/status.json",
  cloudflare: "https://www.cloudflarestatus.com/api/v2/status.json",
} as const;

export interface OpsToolsOptions {
  fetch?: typeof globalThis.fetch;
}

export function createOpsTools(
  store: OperationsStore,
  options: OpsToolsOptions = {},
) {
  const operations = new OperationsService(store);
  const doFetch = options.fetch ?? globalThis.fetch;

  const listAlerts = tool(
    async ({ status }) => {
      const alerts = await operations.listAlerts(status);
      const rows = alerts.map(
        (alert) =>
          `- [${alert.id}] ${alert.serviceId} | ${alert.severity} | ${alert.title}`,
      );
      return `Found ${alerts.length} ${status} alert(s)${rows.length ? `:\n${rows.join("\n")}` : "."}`;
    },
    {
      name: "list_alerts",
      description:
        "Quando usar: para verificar alertas existentes antes de decidir uma ação. Argumentos: status firing, resolved ou all (padrão firing). Retorno: quantidade e linhas [id] serviço | severidade | título. Exemplo: status=firing lista alertas ativos. Limites: somente consulta os alertas persistidos e não altera estado. Não usar para consultar incidentes; use list_incidents.",
      schema: ListAlertsInputSchema,
    },
  );

  const openIncident = tool(
    async ({ title, service, severity }) =>
      JSON.stringify(
        await operations.openIncident({
          title,
          serviceId: service,
          severity,
        }),
      ),
    {
      name: "open_incident",
      description: "Quando usar: quando evidências observadas justificarem registrar uma ocorrência. Argumentos: título factual, ID de serviço existente e severidade low|medium|high|critical. Retorno: incidente criado em JSON com UUID e estado open. Exemplo: title='Checkout unavailable', service='payment-api', severity='high'. Limites: não cria serviços e rejeita IDs inexistentes. Não usar para duplicar um incidente já aberto; consulte list_incidents antes.",
      schema: OpenIncidentInputSchema,
    },
  );

  const resolveIncident = tool(
    async ({ id, summary }) =>
      JSON.stringify(await operations.resolveIncident(id, summary)),
    {
      name: "resolve_incident",
      description: "Quando usar: somente após confirmar que o incidente está recuperado. Argumentos: UUID de incidente aberto e summary opcional com evidência/ação. Retorno: incidente resolvido em JSON com resolvedAt e summary. Exemplo: summary='Recovery confirmed after rollback'. Limites: rejeita IDs inexistentes e incidentes já resolvidos. Não usar para marcar como resolvido sem verificação operacional.",
      schema: ResolveIncidentInputSchema,
    },
  );

  const listIncidents = tool(
    async ({ status }) => {
      const incidents = await operations.listIncidents(status);
      const rows = incidents.map((incident) =>
        `- [${incident.id}] ${incident.title} | ${incident.serviceId} | ${incident.severity} | ${incident.status}`,
      );
      return `Found ${incidents.length} ${status} incident(s)${rows.length ? `:\n${rows.join("\n")}` : "."}`;
    },
    {
      name: "list_incidents",
      description: "Quando usar: para verificar incidentes existentes antes de abrir ou resolver um. Argumentos: status open (padrão), resolved ou all. Retorno: quantidade e linhas com ID, título, serviço, severidade e estado. Exemplo: status=all lista o histórico disponível. Limites: somente consulta registros persistidos. Não usar para inferir eventos que não constem no resultado.",
      schema: ListIncidentsInputSchema,
    },
  );

  const consultarRunbook = tool(
    async ({ service }) => {
      const runbook = await operations.getRunbook(service);
      return `${runbook.title} (v${runbook.version})\n${runbook.body}`;
    },
    {
      name: "consultar_runbook",
      description: "Quando usar: antes de recomendar etapas operacionais para um serviço. Argumentos: service, ID do serviço existente. Retorno: título, versão e corpo do runbook persistido. Exemplo: service='payment-api'. Limites: retorna erro not-found se não houver runbook. Não inventar ou substituir procedimentos quando o runbook estiver ausente.",
      schema: ConsultarRunbookInputSchema,
    },
  );

  const checkProviderStatus = tool(
    async ({ provider }) =>
      fetchProviderStatus(provider, doFetch),
    {
      name: "check_provider_status",
      description: "Quando usar: para diferenciar uma falha interna de uma indisponibilidade externa, especialmente quando houver suspeita de que GitHub ou Cloudflare está fora do ar. Argumentos: provider=github (padrão) ou cloudflare. Retorno: indicador e descrição em uma linha. Exemplo: provider=github consulta o status público do GitHub. Limites: consulta apenas a Statuspage pública e não altera dados operacionais; falhas transitórias podem ser repetidas uma vez. Não usar como prova única da causa de um incidente nem para consultar serviços diferentes desses provedores.",
      schema: CheckProviderStatusInputSchema,
    },
  );

  return {
    list_alerts: listAlerts,
    open_incident: openIncident,
    resolve_incident: resolveIncident,
    list_incidents: listIncidents,
    consultar_runbook: consultarRunbook,
    check_provider_status: checkProviderStatus,
  };
}

async function fetchProviderStatus(
  provider: keyof typeof PROVIDER_STATUS_URLS,
  doFetch: typeof globalThis.fetch,
): Promise<string> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let response: Response;
    try {
      response = await doFetch(PROVIDER_STATUS_URLS[provider], {
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      const failure = classifyFetchFailure(error);
      if (attempt === 1) continue;
      return providerFailure(provider, failure);
    }

    if (response.status >= 500 && response.status <= 599) {
      if (attempt === 1) continue;
      return providerFailure(provider, `HTTP ${response.status}`);
    }
    if (!response.ok) {
      return providerFailure(provider, `HTTP ${response.status}`);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return providerFailure(provider, "invalid payload");
    }
    const parsed = ProviderStatusResponseSchema.safeParse(payload);
    if (!parsed.success) return providerFailure(provider, "invalid payload");

    return `${parsed.data.status.indicator}: ${parsed.data.status.description}`;
  }

  return providerFailure(provider, "network");
}

function classifyFetchFailure(error: unknown): "timeout" | "network" {
  if (
    error instanceof DOMException &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  ) {
    return "timeout";
  }
  return "network";
}

function providerFailure(provider: string, reason: string): string {
  const guidance = "Use os alertas internos e avise o plantonista de que o status externo não pôde ser confirmado.";
  if (reason === "timeout") {
    return `Não foi possível consultar o status de ${provider}: tempo limite excedido. ${guidance}`;
  }
  if (reason === "network") {
    return `Não foi possível consultar o status de ${provider}: falha de rede. ${guidance}`;
  }
  if (reason === "invalid payload") {
    return `Não foi possível consultar o status de ${provider}: resposta inválida da status page. ${guidance}`;
  }
  return `A status page de ${provider} respondeu ${reason}. ${guidance}`;
}

export type OpsTools = ReturnType<typeof createOpsTools>;
