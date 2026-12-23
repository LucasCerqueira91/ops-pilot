# Research: Context Token Metrics

## Decision: estimateTokens(chars/4)

- **Decision**: `estimateTokens(text)` contará caracteres JavaScript UTF-16 e dividirá por 4, arredondando para cima.
- **Rationale**: O pedido especifica chars/4 e evita subestimar textos menores que quatro caracteres.
- **Alternatives considered**: Floor. É reproduzível, mas transforma mensagens vazias ou curtas em zero; arredondamento para cima é mais conservador.

## Decision: Uso real do LangChain

- **Decision**: Coletar `usage_metadata.input_tokens` das respostas LangChain pelo callback, somando entradas válidas das chamadas realizadas no turno. Também aceitar formatos conhecidos de `LLMResult`, como `tokenUsage.promptTokens` e `prompt_tokens`, sem fabricar valores.
- **Rationale**: Providers podem expor usage metadata em níveis diferentes.
- **Alternatives considered**: Estimar sempre; rejeitado por não atender uso real. Ler somente o callback; poderia perder formatos expostos em test doubles ou resultados LangChain.

## Decision: Estrutura das métricas

- **Decision**: Expor `promptTokens` numérico de compatibilidade e `promptTokenUsage { value, source }`, além de `contextBreakdown` com `system`, `history`, `currentRequest` e `operational`.
- **Rationale**: Preserva o script e distingue claramente real de estimado.
- **Alternatives considered**: Expor apenas número; rejeitado porque não informa a origem.

## Decision: Fontes do breakdown

- **Decision**: Estimar `system` pelas instruções conhecidas da estratégia, `history` pelo histórico enviado, `currentRequest` pela mensagem atual e `operational` pelos fatos de memória e dados operacionais disponíveis na composição.
- **Rationale**: Cobre componentes observáveis no prompt sem depender de tokenizer específico.
- **Alternatives considered**: Breakdown baseado no trace; rejeitado porque o trace não representa todo o contexto enviado.

## Decision: Isolamento de falha

- **Decision**: Payloads ausentes ou inválidos retornam estimativa segura; erro de métrica não será traduzido em falha HTTP.
- **Rationale**: Métricas são observabilidade e não podem alterar status ou resposta.
- **Alternatives considered**: Falhar o chat em erro de métrica; rejeitado pela especificação.
