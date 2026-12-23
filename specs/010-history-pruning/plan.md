# Implementation Plan: Conversation History Pruning

**Branch**: `010-history-pruning` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Persistir um resumo por conversa e um cursor da última mensagem incluída. A camada de conversa identifica lotes de oito mensagens já fora da janela das oito mais recentes. Quando há lote elegível, um nó de sumarização LangGraph recebe o resumo anterior e o lote, produz e valida resumo de até 150 tokens, e o resultado é persistido junto ao cursor. O agente recebe o resumo e as mensagens recentes; o trace inclui `summarize` somente após atualização persistida. Testes usam um fake summarizer e store em memória.

## Technical Context

**Language/Version**: Node.js 22 LTS, TypeScript strict, ESM

**Primary Dependencies**: `node:sqlite`, LangChain/LangGraph, Zod, Express

**Storage**: SQLite `conversation_summaries` com uma linha por conversa, chave estrangeira para `conversations` e cursor de mensagem; fake store espelha o contrato em testes

**Testing**: `node:test` via `tsx`; stores SQLite `:memory:` e fake summarizer determinístico

**Target Platform**: API Express executada em Node.js 22

**Project Type**: Serviço HTTP com agente LangGraph e persistência SQLite

**Performance Goals**: Nenhuma chamada do sumarizador abaixo do limiar; leitura do estado de pruning em uma consulta indexada por conversa

**Constraints**: Manter as oito mensagens mais recentes; somente avançar cursor após resumo validado e persistido; erro de sumarização não falha o chat

**Scale/Scope**: Um resumo atual e cursor por conversa; lote de oito mensagens por atualização

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Agent-First Architecture**: Passa. A geração/mesclagem do resumo é um nó LangGraph no fluxo do agente; controller apenas solicita dados e persiste resultado via service.
- **II. Camadas explícitas**: Passa. Store mantém persistência; `ConversationService` decide limiar/lotes e grava updates; nó do agente resume conteúdo; controller transporta estado sem SQL.
- **III. Validação na fronteira**: Passa. Saída do modelo e estado persistido serão validados com Zod antes de avançar cursor ou entrar no agente.
- **IV. Erros de domínio**: Passa. Falhas de sumarização são isoladas como operação não fatal e mantêm mensagens elegíveis para retry.
- **V. Test-First**: Passa. Regras de elegibilidade, merge, limite e persistência serão cobertas por `node:test` com fakes.
- **VI. Funções puras**: Passa. Seleção de lote e verificação de limite são puras; LLM e SQLite permanecem nas bordas.
- **VII. Sem secrets**: Passa. Sem leitura de `.env` ou inclusão de segredos.
- **VIII. Persistência SQLite**: Passa. DDL idempotente, prepared statements, FK, suporte a `:memory:` e execução transacional.

## Project Structure

### Documentation (this feature)

```text
specs/010-history-pruning/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── summarize-event.schema.json
```

### Source Code (repository root)

```text
src/
├── agents/
│   ├── trace.ts
│   └── conversation-summarizer.ts
├── controllers/
│   └── chat-controller.ts
├── models/
│   └── conversation.ts
├── services/
│   └── conversation-service.ts
└── store/
    ├── conversation-store.ts
    ├── fake-conversation-store.ts
    ├── sqlite-conversation-store.ts
    └── sqlite-conversation-store.test.ts
```

**Structure Decision**: Estender o caminho já existente para conversas. `ConversationStore` oferece operações para ler mensagens elegíveis com seus IDs e obter/gravar resumo; os adapters fake e SQLite implementam o mesmo contrato. `ConversationService` controla limiar e cursor. O summarizer injetável é executado como nó LangGraph antes do nó de resposta e retorna update candidato; após a estratégia, o service persiste o update e o controller anexa evento de sucesso ao trace.

## Complexity Tracking

Nenhuma violação da constituição requer justificativa.

## Post-Design Constitution Re-check

Todos os gates permanecem aprovados após o desenho: persistência usa prepared statements e transação; o resumo é uma capacidade do grafo; serviço não depende de HTTP; validação impede cursor avançado em resumo inválido; falhas de sumarização não derrubam chat; testes não dependem de chamada externa.
