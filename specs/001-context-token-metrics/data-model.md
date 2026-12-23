# Data Model: Context Token Metrics

## PromptTokenUsage

- `value`: número inteiro não negativo.
- `source`: `real` quando extraído do uso do provider; `estimated` quando calculado localmente.

Regras:

- Valor real só é aceito quando inteiro não negativo vindo de campos reconhecidos do LangChain/provider.
- Valor estimado usa `estimateTokens` sobre o texto consolidado do prompt.
- Uso ausente ou inválido converge silenciosamente para estimativa.

## ContextBreakdown

- `system`: estimativa de instruções de sistema.
- `history`: estimativa do histórico de conversa enviado.
- `currentRequest`: estimativa da mensagem atual.
- `operational`: estimativa de fatos de memória e contexto operacional.

Regras:

- Todas as propriedades são números inteiros não negativos.
- Cada fonte é calculada independentemente pelo mesmo helper chars/4.

## ChatMetrics

Campos existentes:

- `llCalls`
- `llmCalls`
- `latencyMs`
- `historyMessages`
- `recalledMemories`

Campos adicionados:

- `promptTokens`: número inteiro, compatibilidade com o script.
- `promptTokenUsage`: objeto com `value` e `source`.
- `contextBreakdown`: objeto por fonte.

Regras:

- `promptTokens` é igual a `promptTokenUsage.value`.
- Novos campos são opcionais na entrada da estratégia para evitar quebra de adapters, mas normalizados antes da resposta HTTP.
