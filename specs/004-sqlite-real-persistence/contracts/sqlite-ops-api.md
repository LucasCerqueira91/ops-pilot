# Contract: SQLite Operations Store

## SqliteOpsStore

```ts
export class SqliteOpsStore implements OperationsStore {
  constructor(path?: string);

  static open(path?: string): Promise<SqliteOpsStore>;
}
```

## Constructor

- default: process.env.OPSPILOT_DB?.trim() || "./data/opspilot.db"
- `:memory:`: abre conexão SQLite isolada
- arquivos: cria diretório pai e abre banco

## Prepared Statements

Exemplos de parâmetros esperados:

```sql
SELECT * FROM incidents WHERE status = ?
SELECT * FROM runbooks WHERE service_id = ? LIMIT 1
UPDATE incidents SET status = ?, resolved_at = ?, summary = ? WHERE id = ?
```

Nenhuma dessas consultas pode construir SQL por concatenação de valores.

## OperationsStore additions

```ts
listIncidents(status?: "open" | "resolved" | "all"): Promise<Incident[]>;
getRunbook(serviceId: string): Promise<Runbook>;
resolveIncident(id: string, summary?: string): Promise<Incident>;
```

## list_incidents Tool

Schema:

```ts
{
  status: z.enum(["open", "resolved", "all"])
    .default("open")
}
```

Retorno:

- quantidade
- linhas legíveis com ID, título, serviço, severidade e status

## consultar_runbook Tool

Schema:

```ts
{
  service: z.string().trim().min(1).describe("ID do serviço no domínio")
}
```

Retorno:

- título
- versão
- corpo ou passos

Se não houver runbook: erro de domínio not-found.

## resolve_incident Tool

Schema:

```ts
{
  id: z.string().trim().min(1).describe("ID UUID do incidente aberto"),
  summary: z.string().trim().min(1).optional().describe("Resumo opcional da resolução")
}
```

Regras:

- somente incidentes open
- resolved_at preenchido na resolução
- summary normalizado como null ou texto não vazio
