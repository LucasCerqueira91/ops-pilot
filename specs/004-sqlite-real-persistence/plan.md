# Implementation Plan: Persistência Real com SQLite

**Branch**: `004-sqlite-real-persistence` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

## Summary

Substituir a persistência operacional ativa por SQLite usando `node:sqlite` e
`DatabaseSync`, mantendo `OperationsStore` como contrato comum. A implementação
incluirá DDL idempotente, prepared statements, seed Mercadinho, runbooks,
incidentes com resumo e resolução, novas tools, composição ativa HTTP/Arena e
cenários bench isolados em memória.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js 22 LTS ESM, strict mode

**Primary Dependencies**: `node:sqlite`, Zod, LangChain/LangGraph, Express

**Storage**: SQLite via `DatabaseSync`; `OPSPILOT_DB`, fallback
`./data/opspilot.db`, suporte `:memory:`

**Testing**: `node:test` via `tsx`; stores SQLite isoladas e fake models/tools

**Target Platform**: CLI, HTTP local e banco SQLite local

**Project Type**: biblioteca/CLI/servidor TypeScript único

**Performance Goals**: prepared statements reutilizados; seed pequeno e
idempotente; sem SQL externo ou servidor de banco

**Constraints**:
- Sem SQL concatenado
- Todas as entradas externas validadas por Zod
- CHECK para enums fechados e consistência de incidentes
- Store em memória preservada para testes e bench
- `data/` ignorado pelo Git
- Nenhum segredo ou conteúdo privado em traces

**Scale/Scope**: quatro tabelas SQLite, duas tools novas, extensão do domínio,
composição HTTP/Arena/bench e testes determinísticos

## Constitution Check

- **Agent-First**: aprovado; SQLite continua infraestrutura da store.
- **Camadas explícitas**: aprovado; HTTP/CLI depende do agente, que depende de
  tools/services, que dependem de `OperationsStore`.
- **Validação Zod**: aprovado; tools, incidentes e resolução serão validadas.
- **Erros de domínio**: aprovado; not-found, validação e estado inválido
  continuam traduzidos na borda.
- **Test-First**: aprovado; testes `:memory:` antes da implementação.
- **Imutabilidade**: aprovado; persistência isolada na store.
- **Sem secrets**: aprovado; somente `OPSPILOT_DB` e configurações do modelo.
- **SQLite real**: aprovado; uso obrigatório de `node:sqlite` e prepared statements.

Nenhuma exceção da constituição é necessária.

## Design Decisions

### D1 - Contrato único

`SqliteOpsStore` implementará a interface `OperationsStore` existente. Nenhuma
camada HTTP ou agente conhecerá SQL ou `DatabaseSync` diretamente.

### D2 - Contrato ampliado sem quebra acidental

A interface será ampliada no mínimo necessário para incidentes por filtro e
runbooks:

- `listIncidents(status: IncidentStatus | "all" = "open")`
- `getRunbook(service: string): Promise<Runbook>` ou método equivalente

As factories existentes e stores em memória terão implementações compatíveis.

### D3 - DDL idempotente

O construtor executará `CREATE TABLE IF NOT EXISTS` para:

- `services`
- `alerts`
- `incidents`
- `runbooks`

Foreign keys e CHECKs serão definidos no DDL. Índices serão criados por
`CREATE INDEX IF NOT EXISTS` para filtros frequentes.

### D4 - Datas SQLite

As timestamps serão armazenadas como texto ISO 8601 e convertidas para `Date`
quando mapeadas para o domínio.

### D5 - Incidentes

Adicionar ao domínio:

- `summary: string | null`
- `resolvedAt: Date | null`

O estado open exige `resolvedAt = null` e `summary = null`; o estado resolved
exige `resolvedAt` preenchido. `summary` pode ser opcional na resolução.

### D6 - Seed Mercadinho

O seed será idempotente por chave primária. A spec será revisada para reconciliar
os nomes existentes do seed com os runbooks. O plano aceita que runbooks sejam
associados aos IDs reais já usados por Mercado do mock:

- `payment-api` / checkout e payments
- `auth-service` / auth
- `catalog`, `order-service`, `notifications` como demais serviços possíveis

Os nomes `checkout` e `payments` podem existir como aliases de runbook se não
forem serviços reais; preferir referência consistente por `service_id` para
evitar serviço sem registro.

### D7 - Prepared statements

Todas as leituras e escrituras serão preparadas uma vez no construtor ou método
de inicialização. Filtros serão parâmetros, nunca concatenação SQL.

### D8 - Composição ativa

A composição padrão usará SQLite:

- HTTP: `SqliteOpsStore`
- Arena: `SqliteOpsStore`
- Bench: `MemoryOperationsStore` ou fábrica dedicada

JSON permanecerá como adapter histórico, não como composição ativa.

### D9 - Tools de seis regras

Cada tool terá:

1. quando usar
2. argumentos
3. formato de retorno
4. exemplos
5. limitações
6. não usar

A descrição será repetida na configuração da tool e `.describe()` em cada campo
Zod.

## Project Structure

### Documentation

```text
specs/004-sqlite-real-persistence/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── sqlite-ops-api.md
└── tasks.md
```

### Source Code

```text
src/
├── agents/
│   ├── registry.ts
│   ├── tool.ts
│   └── tool.test.ts
├── models/
│   └── domain.ts
├── services/
│   └── operations.ts
├── store/
│   ├── operations-store.ts
│   ├── sqlite-ops-store.ts
│   ├── sqlite-ops-store.test.ts
│   ├── memory-store.ts
│   ├── json-store.ts
│   └── seed.ts
└── http/
    └── chat.ts
```

## Implementation Sequence

1. Ampliar tipos de domínio e interface da store.
2. Escrever testes SQLite `:memory:` antes da implementação.
3. Implementar DDL, seed, prepared statements e mapeamento ISO 8601.
4. Adicionar métodos de incidentes e runbooks.
5. Adicionar/revisar tools Zod e descrições de seis regras.
6. Trocar composição ativa HTTP/Arena para SQLite.
7. Executar testes, typecheck e smoke do banco real.

## Complexity Tracking

Nenhuma violação constitucional foi identificada.
