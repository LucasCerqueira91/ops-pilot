# Implementation Plan: Status de Provedores Externos

**Branch**: `005-external-provider-status` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

## Summary

Adicionar a tool `check_provider_status` para consultar as Statuspages públicas de GitHub e Cloudflare, com entrada Zod, timeout de 5 segundos por tentativa, uma repetição somente para timeout/rede/HTTP 5xx e resposta compacta. A tool será incluída no conjunto compartilhado de operações usado por ReAct e Plan-and-Execute. O transporte será injetável para testes determinísticos; nenhuma store, persistência ou credencial será necessária.

## Technical Context

**Language/Version**: TypeScript ESM strict; Node.js `>=22.13.0`.

**Primary Dependencies**: Dependências existentes: Zod 4, `@langchain/core`, LangGraph e `node:test` via `tsx`. Nenhuma dependência adicional.

**Storage**: Sem persistência. A consulta é somente leitura e não altera `OperationsStore`.

**External API**: Statuspage API v2 pública; URLs fixas por enum de provedor, sem chave de API.

**Testing**: `node:test` e fetch fake; testes não acessam rede real. Cobrir schema, URL, saída compacta, timeout/retry, erro de rede, HTTP 5xx/4xx e payload inválido.

**Target Platform**: Node.js 22+ com `fetch` e `AbortSignal.timeout` nativos.

**Project Type**: Biblioteca de tools para agentes LangGraph; sem endpoint ou comando novo.

**Constraints**:
- Máximo de duas tentativas totais; novo `AbortSignal.timeout(5000)` em cada tentativa.
- Repetir apenas timeout, erro de rede ou resposta HTTP 5xx.
- Não repetir HTTP 4xx, outros status não 5xx, JSON inválido ou schema inválido.
- Validar `status.indicator` e `status.description` como strings não vazias com Zod; ignorar campos extras.
- Saída de sucesso: uma linha `<indicator>: <description>`; não registrar JSON bruto no trace.
- Erros finais retornam texto seguro e legível, sem payload ou detalhes internos, sem escapar pela fronteira da tool.
- A entrada inválida é rejeitada pelo schema antes de qualquer chamada de rede.

**Scale/Scope**: Uma tool compartilhada, dois providers, integração nos dois agentes e testes determinísticos. Sem alterações ao domínio ou à store.

## Constitution Check

*Gate antes do design: PASS.*

- **Agent-First**: capacidade operacional disponibilizada primeiro como tool do agente.
- **Camadas explícitas**: a tool fica em `src/agents/tool.ts`; sem dependência de HTTP, controllers ou store para consulta externa.
- **Validação Zod**: enum de entrada e payload remoto validados em suas fronteiras.
- **Erros**: falhas esperadas do serviço externo são convertidas em observação textual segura na tool, conforme contrato desta feature; erros inesperados não incluem detalhes sensíveis.
- **Test-First**: testes `node:test` com fetch fake precedem a implementação.
- **Efeitos isolados**: fetch permanece no limite da tool e é injetável.
- **Secrets**: endpoints públicos fixos, sem credenciais, variáveis secretas ou leitura de `.env`.
- **Spec Kit**: esta etapa não implementa código; aprovação do plano precede `/speckit.tasks`.

Nenhuma exceção constitucional é necessária.

## Design Decisions

### D1 - Tool compartilhada e schema explícito

Adicionar `CheckProviderStatusInputSchema` e `check_provider_status` ao factory `createOpsTools` em `src/agents/tool.ts`. O schema será `.strict()`, com `provider` como enum `github | cloudflare`, default `github` e descrição de uso para cada opção. A descrição da tool explicará o uso para diferenciar falha interna de indisponibilidade externa.

### D2 - Transporte injetável sem biblioteca adicional

Permitir a injeção de `fetch` no factory de tools por uma opção tipada compatível com `typeof fetch`, mantendo `globalThis.fetch` como padrão de produção. Propagar a opção pelas factories de ReAct e Plan-and-Execute somente para permitir testes de integração offline. A implementação de consulta e política de retry permanecerá isolada na tool; testes poderão fornecer respostas e rejeições controladas.

### D3 - URLs fixas e schema tolerante a campos extras

Mapear o enum validado a um registro imutável de URLs:

- `github` → `https://www.githubstatus.com/api/v2/status.json`
- `cloudflare` → `https://www.cloudflarestatus.com/api/v2/status.json`

Validar apenas o objeto `status` necessário, aceitando campos adicionais do payload público e usando somente `indicator` e `description`. Não aceitar URL arbitrária como argumento.

### D4 - Política de tentativas explícita

Executar até duas tentativas em uma rotina limitada e legível. Cada chamada a `fetch` recebe um novo `AbortSignal.timeout(5000)`. Separar a captura da falha de transporte da leitura/validação da resposta para impedir retry acidental em JSON malformado ou falha Zod.

- Rejeição de fetch classificada como timeout ou falha de rede: repetir uma vez; na falha final, retornar categoria segura.
- Resposta 5xx: repetir uma vez; se persistir, retornar erro contendo somente o status HTTP.
- Resposta 4xx ou qualquer outro status não-OK fora de 5xx: encerrar sem retry.
- JSON inválido ou payload que falha no schema: encerrar sem retry.

A classificação de erros de fetch reconhecerá o timeout da AbortSignal nativa e erros de rede do `fetch`; mensagens e objetos de erro originais não serão repassados ao trace.

### D5 - Resultado compacto e erro como observação

No sucesso, devolver exatamente `${indicator}: ${description}` em uma única linha. Em falha final, devolver uma mensagem curta e estável por categoria (timeout, rede, status HTTP ou payload inválido), sem headers, URL arbitrária, corpo remoto, stack ou mensagem bruta da exceção. O tratamento fica restrito às falhas esperadas da consulta; não deve mascarar bugs de programação.

### D6 - Registro explícito nas estratégias e traces

- ReAct: disponibilizar a nova tool por `createOpsTools` e permitir seu nome no allowlist de ações/observações usado por `toTrace`.
- Plan-and-Execute: adicionar schema de execução para `check_provider_status`, incluí-la no prompt de planejamento e despachar sua invocação no executor.
- As observações do trace recebem somente o texto retornado pela tool; nenhuma estratégia serializa o payload remoto.
- A operação é somente leitura; não alterar snapshots, incidentes, alertas ou serviços.

## Project Structure

### Documentation

```text
specs/005-external-provider-status/
├── spec.md
├── plan.md
└── research.md
```

### Source Code (planned)

```text
src/agents/
├── tool.ts                    # schema, fetch injection e tool compartilhada
├── tool.test.ts               # sucesso, validação, retry e erros offline
├── react.ts                   # nome de tool aceito no trace e opção de fetch
├── react.test.ts              # disponibilidade/trace da nova tool
├── plan-and-execute.ts        # schema, prompt e dispatch da tool
└── plan-and-execute.test.ts   # execução e observação compacta da tool
```

Não criar módulo separado nem modificar entidades, stores, serviços operacionais ou API HTTP: a lógica é pequena e pertence ao limite já existente de tools.

## Implementation Sequence

1. Adicionar testes unitários de schema e tool com fetch fake: providers/URLs, default, resposta compacta com campos extras, rejeição de provider inválido sem rede, HTTP 4xx e schema inválido sem retry.
2. Adicionar testes para as falhas transitórias: timeout, rejeição de rede e HTTP 5xx repetem no máximo uma vez; sucesso após retry e falha final ficam cobertos.
3. Implementar schema Zod, mapeamento fixo, injeção de fetch, timeout por tentativa, política de retry e conversão segura dos erros na tool.
4. Integrar a tool ao trace do ReAct e validar tool/action/observation com agentes fake e fetch fake.
5. Integrar schema, prompt e dispatch no Plan-and-Execute; validar execução e trace usando executor/planner/replanner fake e fetch fake.
6. Verificar que a consulta não altera dados persistidos e que o trace contém apenas resultado compacto ou mensagem segura.
7. Executar `npm run test` e `npm run typecheck`; revisar que nenhum teste abriu rede real.

## Validation Strategy

- Testes unitários devem afirmar URL exata, sinal de timeout por chamada e número exato de tentativas para cada categoria.
- Para evitar espera de cinco segundos, o fetch fake rejeita como timeout e permite verificar a tentativa adicional; o teste verifica que cada chamada recebe um `AbortSignal`.
- Cobrir resposta válida com propriedades extras e confirmação de que somente os dois campos requeridos aparecem no resultado.
- Cobrir erro final seguro (sem corpo, stack ou mensagem bruta) e ausência de exceção para falhas operacionais previstas.
- Testes de integração das estratégias usam dependências fake e não instanciam modelo real nem rede.
- Comandos de validação: `npm run test` e `npm run typecheck`.

## Complexity Tracking

Nenhuma violação constitucional ou dependência adicional identificada.
