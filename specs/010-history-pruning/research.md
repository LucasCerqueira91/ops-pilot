# Research: Conversation History Pruning

## Decision: Cursor por ID de mensagem

- **Decision**: Persistir `summarized_through_message_id` junto ao resumo. Cada chamada consulta mensagens posteriores ao cursor que já estejam fora das oito mais recentes e seleciona um lote completo de oito em ordem cronológica.
- **Rationale**: O ID autoincremental já identifica a ordem estável no store SQLite. O cursor evita reprocessar mensagens e garante que várias requisições abaixo do limiar não acionem o modelo.
- **Alternatives considered**: Contador de mensagens elegíveis recalculado em cada request; aumenta risco de inconsistência e não marca idempotentemente o avanço. Resumir todos os itens elegíveis em lotes variáveis; rejeitado porque o requisito especifica batches a cada oito mensagens novas.

## Decision: Atualização atômica depois da geração

- **Decision**: Gerar e validar o resumo antes de chamar o store; persistir novo resumo e cursor na mesma transação. Falha ou texto acima do limite deixa o cursor anterior intacto.
- **Rationale**: A chamada ao modelo não participa de transação SQLite; gravar após validação garante retry e impede perda do lote.
- **Alternatives considered**: Avançar cursor antes da geração; rejeitado pois perderia mensagens numa falha.

## Decision: Sumarização como nó do agente

- **Decision**: Executar a operação de resumo como nó LangGraph anterior à resposta, habilitado apenas quando `ConversationService` fornece lote elegível. O nó recebe resumo anterior e lote, retorna resumo validado e cursor candidato. A persistência ocorre após resultado bem-sucedido.
- **Rationale**: Respeita Agent-First e disponibiliza o resumo para a resposta no mesmo fluxo de agente.
- **Alternatives considered**: Chamar a geração diretamente do controller/service; rejeitado por colocar capacidade de agente fora do grafo.

## Decision: Sumarizador injetável

- **Decision**: Modelar o summarizer como dependência do nó, recebendo resumo anterior e lote ordenado; a implementação de produção usa o modelo LangChain e testes recebem fake determinístico.
- **Rationale**: Mantém o comportamento testável sem rede e deixa geração do modelo isolada da regra de negócio.
- **Alternatives considered**: Acoplar diretamente o serviço ao ChatOpenAI; rejeitado por tornar testes dependentes de configuração externa.

## Decision: Limite de 150 tokens

- **Decision**: Aplicar limite com o estimador de tokens existente (chars/4 arredondado para cima) e validar saída antes da persistência.
- **Rationale**: Não há tokenizer provider universal disponível no projeto; o estimador existente é determinístico e compartilhado.
- **Alternatives considered**: Cortar texto por número de caracteres; poderia truncar frases e remover itens importantes. Rejeitar saída acima do limite permite o retry sem persistir conteúdo incorreto.

## Decision: Inclusão no contexto e evento

- **Decision**: O controller fornece resumo anterior, últimas mensagens e lote elegível à estratégia; o nó de sumarização combina o novo resumo com o contexto atual antes da resposta. Depois da execução, service persiste o update e o controller inclui `{type: "summarize", ...}` no trace somente quando a persistência conclui.
- **Rationale**: Mantém evento observável associado ao request que concluiu a atualização, sem anunciar update não persistido.
- **Alternatives considered**: Emitir evento antes de persistir; rejeitado por produzir evento falso. Manter resumo apenas fora do contexto da estratégia; rejeitado por não preservar informações para o modelo.

## Decision: Falha de sumarização

- **Decision**: Capturar apenas a falha na fronteira do summarizer, registrar a falha por mecanismo padrão e continuar o chat com resumo previamente persistido e últimas oito mensagens; o lote fica pendente.
- **Rationale**: Atende à disponibilidade do chat sem mascarar o estado do cursor ou tratar falha como sucesso.
- **Alternatives considered**: Falhar a requisição; rejeitado pela especificação. Ignorar silenciosamente; rejeitado por não deixar a falha explícita.
