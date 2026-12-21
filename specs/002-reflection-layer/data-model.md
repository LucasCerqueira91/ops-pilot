# Data Model: Camada Reflection

## ReflectionOptions

```ts
interface ReflectionOptions {
  maxReflections?: number;
  modelFactory?: typeof createModel;
}
```

Validação:

- `maxReflections`: inteiro maior ou igual a zero
- padrão: `2`
- `modelFactory`: função opcional somente para integração/testes

## ReflectionCritique

```ts
interface ReflectionCritique {
  approved: boolean;
  feedback: string;
}
```

Validação Zod:

- `approved`: booleano obrigatório
- `feedback`: string aparada e não vazia
- objeto estrito

## Critique Trace Event

O tipo de trace será compatível com ambos os usos:

```ts
interface PlanningCritiqueEvent {
  type: "critique";
  summary: string;
}

interface ReflectionCritiqueEvent {
  type: "critique";
  summary: string;
  approved: boolean;
  feedback: string;
}
```

Campos adicionais usados pela Reflection:

- `summary`: descrição curta e segura
- `approved`: resultado da avaliação
- `feedback`: orientação recebida do crítico

O valor retornado ao usuário permanece sanitisado por `sanitizeTraceText`.

## Reflection State

Estado local durante o decorator:

```ts
interface ReflectionState {
  answer: string;
  trace: TraceEvent[];
  llCalls: number;
  reflectionsUsed: number;
  approved: boolean;
}
```

Regras:

- A estratégia base deve executar antes do estado crítico.
- `trace` preserva eventos base em ordem e adiciona críticas ao final de cada ciclo.
- `reflectionsUsed` conta regenerações, não avaliações.
- `llCalls` soma chamadas da base, crítica e regeneração.
- O decorator não mantém estado operacional persistente.

## Strategy Names

Nomes diretos:

- `react`
- `plan-and-execute`

Nomes reflexivos:

- `reflect:react`
- `reflect:plan-and-execute`

A base da seleção reflexiva corresponde à parte após `reflect:`.
