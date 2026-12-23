# Implementation Plan: Context Token Metrics

**Branch**: `001-context-token-metrics` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Instrumentar o fluxo LangChain para coletar uso real de prompt tokens, calcular uma estimativa chars/4 isolada em utilidades puras e ampliar as métricas de `/chat` com `promptTokens` e `contextBreakdown` por fonte. A mesma métrica deve atravessar estratégias React, plan-and-execute e reflexão, sem alterar resposta ou trace.

## Technical Context

**Language/Version**: Node.js 22 LTS, TypeScript strict, ESM

**Primary Dependencies**: Express, Zod, LangChain Core/OpenAI/LangGraph

**Storage**: Não aplicável; o breakdown é derivado do prompt e histórico em memória por requisição

**Testing**: `node:test` via `tsx`; testes unitários e HTTP com servidor local

**Target Platform**: API Express executada em Node.js

**Project Type**: Web-service/API com script Bash de validação

**Performance Goals**: Extração e estimativa lineares no tamanho do texto e overhead desprezível no `/chat`

**Constraints**: Compatibilidade retroativa das métricas existentes; falhas de métricas não podem bloquear chat

**Scale/Scope**: Métricas por resposta, incluindo até o histórico limitado de 12 mensagens

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Agent-First Architecture**: Passa. Métricas atravessam o agente LangGraph sem criar arquitetura paralela.
- **II. Camadas explícitas**: Passa. Utilitários puros ficam em contexto/tokens; resultados passam por estratégia, controller e HTTP.
- **III. Validação na fronteira**: Passa. Métricas internas são normalizadas e validadas; entradas HTTP continuam validadas por Zod.
- **IV. Erros de domínio**: Passa. Falha de métrica é não fatal e não altera a resposta.
- **V. Test-First**: Passa. Implementação será guiada por testes `node:test`.
- **VI. Funções puras**: Passa. Estimativa e breakdown serão funções puras; coleta LangChain fica na borda callback.
- **VII. Sem secrets**: Passa. Nenhum segredo ou `.env` será lido pela feature.
- **VIII. Persistência SQLite**: Não aplicável. Nenhuma persistência nova.

## Project Structure

### Documentation (this feature)

```text
specs/001-context-token-metrics/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── chat-metrics.schema.json
```

### Source Code (repository root)

```text
src/
├── context/
│   └── tokens.ts
├── agents/
│   ├── model.ts
│   ├── react.ts
│   ├── plan-and-execute.ts
│   ├── strategy.ts
│   └── reflection.ts
├── controllers/
│   └── chat-controller.ts
├── http/
│   └── chat.ts
└── services/
    └── prompt-composer.ts

scripts/
└── conversa-longa.sh
```

**Structure Decision**: Reutilizar a estrutura MVC/serviços existente. O módulo será puro em `src/context/tokens.ts`; a coleta real ficará no callback LangChain de `src/agents/model.ts`; estratégias devolverão métricas; o controller combinará as métricas com o contexto disponível.

## Complexity Tracking

Nenhuma violação da constituição requer justificativa.

## Post-Design Constitution Re-check

Todos os gates permanecem aprovados após o desenho:

- As novas métricas não introduzem persistência.
- O módulo de tokens é puro e testável.
- O LangChain permanece no núcleo do agente.
- Falhas de observabilidade não alteram o fluxo HTTP.
- O plano prevê testes antes da implementação.
