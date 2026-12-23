# Data Model: Conversation History Pruning

## ConversationSummary

Uma linha por conversa:

- `conversation_id`: identificador da conversa; chave primária e referência à conversa proprietária.
- `summary`: resumo corrente validado, com no máximo 150 tokens estimados.
- `summarized_through_message_id`: ID da última mensagem incluída no resumo; usado como cursor para identificar novas mensagens elegíveis.
- `updated_at`: instante da última atualização persistida.

Regras:

- Ausência de linha significa conversa sem resumo e cursor inicial.
- O resumo e o cursor avançam atomicamente.
- Exclusão da conversa remove também o resumo.
- A gravação rejeita texto vazio ou acima do limite; mensagens fora do cursor continuam elegíveis em caso de falha.

## ConversationMessage

- `id`: ordem persistente e identidade da mensagem.
- `conversation_id`: conversa proprietária.
- `role`: `user` ou `assistant`.
- `content`: conteúdo textual não vazio.
- `created_at`: data de criação.

Estados em relação ao pruning:

- **Recent**: integrante das oito mensagens mais novas; sempre enviado separadamente no contexto.
- **Summarized**: mensagem cujo ID é menor ou igual ao cursor persistido.
- **Eligible**: mensagem mais antiga que a janela recente e posterior ao cursor.
- Cada lote processado contém as oito mensagens elegíveis mais antigas em ordem de ID.

## SummarizeEvent

- `type`: literal `summarize`.
- `throughMessageId`: ID final incluído na atualização concluída.
- `summaryTokens`: quantidade estimada no resumo persistido.

Só é criado após a atualização ser persistida.

## Conversation Context

- `summary`: resumo persistido, se houver.
- `recentMessages`: até oito mensagens mais recentes em ordem cronológica.

O conteúdo é enviado à estratégia como contexto; o resumo não substitui nem remove a janela recente.
