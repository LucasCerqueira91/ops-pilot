# Contract: Reflection API

## withReflection

```ts
export interface ReflectionOptions {
  maxReflections?: number;
  modelFactory?: typeof createModel;
}

export function withReflection(
  strategy: ReasoningStrategy,
  options?: ReflectionOptions,
): ReasoningStrategy;
```

### Input

- `strategy`: implementação válida de `ReasoningStrategy`
- `options.maxReflections`: inteiro não negativo; padrão `2`
- `modelFactory`: opcional para testes ou composição

### Output

A função retorna uma estratégia com:

- `name`: nome da estratégia decorada ou nome composto de apresentação
- `run(input)`: mesmo contrato de `ReasoningStrategy`

### `run` Result

```ts
{
  answer: string;
  trace: TraceEvent[];
  metrics: {
    llCalls: number;
    latencyMs: number;
  }
}
```

## Critic Schema

```ts
const ReflectionCritiqueSchema = z
  .object({
    approved: z.boolean(),
    feedback: z.string().trim().min(1),
  })
  .strict();
```

## Critic Prompt Contract

Entradas fornecidas ao crítico:

- pedido original
- resposta base ou regenerada
- trace observado, sem chain-of-thought
- observações de ferramentas já registradas

O crítico MUST NOT:

- chamar ferramentas
- alterar o store
- inventar IDs ou dados não presentes no trace
- incluir raciocínio oculto no feedback

## Regeneration Contract

Entradas fornecidas à regeneração:

- pedido original
- resposta anterior
- feedback da avaliação
- contexto observável sanitizado

A resposta regenerada MUST:

- ser texto não vazio
- ser avaliada pelo crítico novamente
- não usar chamadas de ferramentas

## Arena CLI

```text
npm run arena -- --strategies reflect:react "<prompt>"
npm run arena -- --strategies reflect:plan-and-execute "<prompt>"
```

Seleções existentes permanecem válidas:

```text
react
plan-and-execute
```
