# Checklist de requisitos — Conversa persistente

## Cobertura funcional

- [ ] `ConversationStore` oferece operações para criar conversas, acrescentar mensagens e buscar as últimas mensagens.
- [ ] O armazenamento persistente segue o padrão de `SqliteOpsStore`.
- [ ] `/chat` aceita `conversationId` opcional e devolve o identificador na resposta.
- [ ] Sem `conversationId`, `/chat` cria uma conversa.
- [ ] Com `conversationId`, `/chat` recupera e continua a conversa existente.
- [ ] Conversas inexistentes e entradas inválidas geram erros tratados na fronteira HTTP.
- [ ] O prompt inclui no máximo as 12 mensagens anteriores, em ordem cronológica.
- [ ] `historyMessages` contabiliza somente as mensagens anteriores incluídas no prompt.
- [ ] A mensagem do usuário e a resposta do assistente são persistidas na ordem correta.

## Persistência e testes

- [ ] As mensagens persistidas preservam, no mínimo, papel e conteúdo.
- [ ] Os testes do armazenamento usam SQLite `:memory:`.
- [ ] Os testes de composição do serviço usam um fake de `ConversationStore`.
- [ ] Há cobertura para criação, gravação e recuperação das mensagens mais recentes.
- [ ] Há cobertura do limite de 12 mensagens e da métrica `historyMessages`.
- [ ] `npm run test` e `npm run typecheck` passam.