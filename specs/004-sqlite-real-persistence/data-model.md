# Data Model: Persistência SQLite

## services

| Coluna | Tipo | Restrição |
|---|---|---|
| id | TEXT | PRIMARY KEY; slug válido |
| name | TEXT | NOT NULL; não vazio |
| created_at | TEXT | NOT NULL; ISO 8601 |

## alerts

| Coluna | Tipo | Restrição |
|---|---|---|
| id | TEXT | PRIMARY KEY |
| service_id | TEXT | NOT NULL; FK services(id) |
| title | TEXT | NOT NULL; não vazio |
| status | TEXT | CHECK (`firing`, `resolved`) |
| severity | TEXT | CHECK (`low`, `medium`, `high`, `critical`) |
| triggered_at | TEXT | NOT NULL; ISO 8601 |
| resolved_at | TEXT | nullable; ISO 8601 |

Invariante adicional:

- resolved exige resolved_at preenchido
- firing exige resolved_at NULL

## incidents

| Coluna | Tipo | Restrição |
|---|---|---|
| id | TEXT | PRIMARY KEY; UUID |
| title | TEXT | NOT NULL; não vazio |
| service_id | TEXT | NOT NULL; FK services(id) |
| severity | TEXT | CHECK (`low`, `medium`, `high`, `critical`) |
| status | TEXT | CHECK (`open`, `resolved`) |
| created_at | TEXT | NOT NULL; ISO 8601 |
| resolved_at | TEXT | nullable; ISO 8601 |
| summary | TEXT | nullable |

Invariante adicional:

- open exige resolved_at NULL
- resolved exige resolved_at preenchido
- resolved pode ter summary

## runbooks

| Coluna | Tipo | Restrição |
|---|---|---|
| id | TEXT | PRIMARY KEY; slug estável |
| service_id | TEXT | NOT NULL; FK services(id) |
| title | TEXT | NOT NULL; não vazio |
| body | TEXT | NOT NULL; conteúdo operacional |
| version | TEXT | NOT NULL; número ou versão semântica |
| updated_at | TEXT | NOT NULL; ISO 8601 |

Seed inicial:

- `checkout-payment-api` associado a `payment-api`
- `payments-payment-api` associado a `payment-api`
- `auth-auth-service` associado a `auth-service`

## Domain Incident

```ts
export interface Incident {
  id: string;
  title: string;
  serviceId: string;
  severity: Severity;
  status: IncidentStatus;
  createdAt: Date;
  resolvedAt: Date | null;
  summary: string | null;
}
```

## OperationsStore extension

```ts
listIncidents(status?: IncidentStatus | "all"): Promise<Incident[]>;
getRunbook(serviceId: string): Promise<Runbook>;
resolveIncident(id: string, summary?: string): Promise<Incident>;
```

Os métodos existentes permanecem compatíveis; `summary` é opcional na resolução.
