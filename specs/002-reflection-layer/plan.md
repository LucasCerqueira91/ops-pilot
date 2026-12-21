# Implementation Plan: Camada Reflection

**Branch**: `002-reflection-layer` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

## Summary

Adicionar um decorator `withReflection` que envolva qualquer `ReasoningStrategy`, execute uma resposta-base, critique-a com o mesmo `ChatOpenAI` configurado pelo projeto e regenere até aprovação ou `maxReflections` (padrão 2). A implementação manterá o contrato existente de estratégias e traces, ampliará a Arena com `reflect:react` e `reflect:plan-and-execute`, acumulará métricas e sanitizará todos os textos exibidos.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js 22 LTS, ES2022 modules

**Primary Dependencies**: LangChain Core/OpenAI, Zod, LangGraph já usado pelo projeto

**Storage**: Nenhum novo armazenamento; Reflection usa a resposta e o trace da estratégia base

**Testing**: `node:test` via `tsx`, fake strategies/models, stores isolados

**Target Platform**: CLI local do VS Code/PowerShell

**Project Type**: Biblioteca/CLI TypeScript única

**Performance Goals**: No máximo uma avaliação por ciclo e `maxReflections` regenerações; sem chamadas paralelas

**Constraints**:
- Não alterar dados operacionais durante crítica/regeneração
- Não inventar fatos ou executar ferramentas novas no crítico
- Preservar o limite de iteração da estratégia base
- Usar saída estruturada Zod
- Não expor segredos ou raciocínio oculto

**Scale/Scope**: Um módulo decorator, pequenas alterações na Arena e no trace, testes determinísticos

## Constitution Check

- **Agent-First**: aprovado; Reflection é uma camada decoradora sobre estratégias LangGraph.
- **Camadas explícitas**: aprovado; Reflection fica na camada de agente e não acessa diretamente HTTP ou store.
- **Validação Zod**: aprovado; opções, entrada e saída do crítico serão validadas.
- **Erros de domínio**: aprovado; erros explícitos para resultado vazio ou crítico inválido.
- **Test-First**: aprovado; testes escritos antes da implementação.
- **Funções puras e imutabilidade**: a maior parte do decorator será pura; modelagem de I/O permanece na borda via `ChatOpenAI`.
- **Sem secrets**: aprovado; usa variáveis existentes e sanitiza trace.

Nenhuma violação constitucional exige exceção.

## Design Decisions

### D1 - Wrapper, não estratégia paralela

`withReflection` será uma função que recebe `ReasoningStrategy` e retorna outra `ReasoningStrategy`. Ela chama `strategy.run(input)` uma vez, preserva o nome base e agrega somente criticismo/regeneração.

### D2 - Extensão compatível do trace

Manter o evento existente:

- `{ type: "critique"; summary: string }`

Adicionar uma variante específica:

- `{ type: "critique"; summary: string; approved: boolean; feedback: string }`

Uma alternativa mais clara seria uma união discriminada, mas os formatos da especificação original já usam `summary`. A variante ampliada preserva compatibilidade com Plan-and-Execute e os formatadores existentes.

### D3 - Modelo injetável e determinístico

Usar `modelFactory?: typeof createModel`, com `createModel()` como padrão. Testes podem usar um cliente falso ou uma interface mínima de critic/regeneration. Nenhuma chamada de rede ocorrerá na suíte determinística.

### D4 - Sem ferramentas no crítico

O crítico receberá apenas:

- pedido original
- resposta base
- trace sanitizado/observável

A saída será Zod:

```ts
z.object({ approved: z.boolean(), feedback: z.string().trim().min(1) }).strict()
```

Nenhuma `tool_call` será vinculada ao crítico.

### D5 - Regeneração controlada

A regeneração usará o modelo configurado para responder novamente ao pedido, incluindo a resposta anterior e o feedback mais recente. Cada resposta regenerada será criticada novamente. O loop para ao aprovar ou atingir `maxReflections`.

Convenciona-se:

- `maxReflections = 2` significa uma resposta base + até duas respostas regeneradas
- `0` significa nenhuma regeneração, mas ainda permite uma avaliação da resposta base

Embora o texto da spec use “aceitar zero”, foi interpretado como nenhuma regeneração, não como ausência de crítica.

### D6 - Métricas

`llCalls` final = `llCalls` da estratégia base + chamadas críticas + chamadas de regeneração.

O contador de chamadas de criticismo e regeneração será feito por chamadas reais aos métodos falsos ou ao modelo. `latencyMs` final será medido desde o início do wrapper até o término da última crítica/regeneração.

### D7 - Seleções da Arena

A Arena passará a aceitar nomes base existentes e nomes reflexivos:

- `react`
- `plan-and-execute`
- `reflect:react`
- `reflect:plan-and-execute`

O nome do resultado reflexivo pode ser um `StrategyName` expandido ou um valor separado de exibição. Como não é conveniente quebrar testes antigos, `StrategyNameSchema` pode ser ampliado somente após atualização dos tipos do controller e dos resultados.

## Project Structure

### Documentation

```text
specs/002-reflection-layer/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── reflection-api.md
└── tasks.md
```

### Source Code

```text
src/
├── agents/
│   ├── model.ts
│   ├── plan-and-execute.ts
│   ├── react.ts
│   ├── reflection.ts          # novo
│   ├── strategy.ts
│   └── trace.ts
├── controllers/
│   └── arena-controller.ts
└── views/
    └── trace.ts
```

### Tests

```text
src/
├── agents/
│   └── reflection.test.ts      # novo
├── controllers/
│   └── arena-controller.test.ts
└── views/
    └── trace.test.ts
```

## Implementation Sequence

1. Testar e validar opções/resultados do crítico.
2. Implementar `withReflection` com dependências injetáveis.
3. Estender o tipo de critério e a formatação do trace.
4. Estender o parser e a criação de estratégias da Arena.
5. Executar testes e typecheck.
6. Executar cenário live somente com credenciais disponíveis.

## Complexity Tracking

Nenhuma violação da constituição foi identificada.
