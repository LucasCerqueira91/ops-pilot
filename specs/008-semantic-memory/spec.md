# Feature Specification: Semantic Memory

**Feature Branch**: `008-semantic-memory`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "Memoria semantica: MemoryStore por userid - remenber (dedup > 0.92), recall top-3 por produto escalar (min 0.3), forget; tabela memories, embedding all-MiniLM-L6-v2 local em BLOB; /chat ganha userId e injeta recall no prompt; teste: recall acha fato sem palavra em comum user: @huggingface/transformers com pooling: mean + normaliza: true e lazy singleton src/memory/embeddings.ts e src/memory/memory-store.ts."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Relembrar fatos relevantes durante o chat (Priority: P1)

Como pessoa usuária do OpsPilot, quero que o chat considere fatos que informei
anteriormente, mesmo quando minha pergunta usa palavras diferentes, para não
precisar repetir contexto.

**Why this priority**: Recuperar contexto útil é o principal valor da memória
semântica.

**Independent Test**: Guardar um fato e fazer uma pergunta semanticamente
relacionada sem palavras de conteúdo em comum; verificar que o fato é recuperado
e incluído no contexto enviado ao agente.

**Acceptance Scenarios**:

1. **Given** uma memória relevante pertencente ao `userId` da requisição,
   **When** esse usuário envia uma mensagem ao `/chat`, **Then** o contexto
   recuperado é incluído no prompt.
2. **Given** o fato "Orion permite lançamentos às terças", **When** o usuário
   pergunta "Que dia posso publicar mudanças?", **Then** a memória relevante
   pode ser recuperada sem palavras em comum entre fato e consulta.
3. **Given** que não há memórias suficientemente relevantes, **When** a
   mensagem é enviada, **Then** nenhum fato irrelevante é injetado no prompt.

---

### User Story 2 - Guardar memórias pessoais sem duplicação (Priority: P1)

Como pessoa usuária, quero guardar fatos associados à minha identidade sem
duplicar fatos que já registrei, e sem que sejam confundidos com os de outra
pessoa.

**Why this priority**: Memórias relevantes e isoladas por usuário são
pré-requisitos para uma recuperação confiável.

**Independent Test**: Guardar fatos para dois usuários e guardar novamente um
fato semanticamente equivalente para o primeiro; verificar deduplicação e
isolamento entre os usuários.

**Acceptance Scenarios**:

1. **Given** um fato novo para um usuário, **When** ele é lembrado, **Then** o
   fato fica disponível para recuperação por esse mesmo usuário.
2. **Given** uma memória existente cuja similaridade com o novo fato é maior
   que `0.92`, **When** o novo fato é lembrado para o mesmo usuário, **Then** ele
   não cria uma memória duplicada.
3. **Given** memórias pertencentes a usuários diferentes, **When** qualquer um
   deles recupera fatos, **Then** recebe apenas memórias associadas ao próprio
   `userId`.
4. **Given** uma memória persistida, **When** o serviço é reiniciado, **Then** a
   memória continua disponível para o mesmo usuário.
5. **Given** a primeira solicitação de embedding, **When** o modelo ainda não foi
   carregado, **Then** ele é inicializado sob demanda e reutilizado nas
   solicitações seguintes.

---

### User Story 3 - Esquecer uma memória (Priority: P2)

Como pessoa usuária, quero remover uma memória específica para que ela deixe de
ser usada em conversas futuras.

**Why this priority**: A pessoa deve poder controlar o contexto pessoal mantido
pelo sistema.

**Independent Test**: Guardar duas memórias para um usuário, esquecer uma delas
e confirmar que a removida não é mais recuperada enquanto a outra continua
disponível.

**Acceptance Scenarios**:

1. **Given** uma memória pertencente ao usuário, **When** ele solicita que ela
   seja esquecida, **Then** ela deixa de aparecer nos resultados de recuperação.
2. **Given** uma memória pertencente a outro usuário, **When** alguém tenta
   esquecê-la, **Then** a memória permanece intacta e não é revelada.

### Edge Cases

- Um `userId` ausente ou vazio no `/chat` é rejeitado antes de iniciar o agente.
- Uma memória exatamente no limite de similaridade `0.92` não é deduplicada;
  somente valores estritamente maiores contam como duplicata.
- Memórias exatamente no limite de relevância `0.3` podem ser incluídas;
  valores menores são excluídos.
- Se houver mais de três memórias relevantes, somente as três mais similares
  são usadas, em ordem decrescente de similaridade.
- Uma requisição sem resultados acima do limite de relevância não altera o
  prompt com conteúdo de memória.
- Tentar esquecer uma memória inexistente ou de outro usuário não remove dados
  de terceiros nem revela se eles existem.
- Falhas ao gerar embeddings ou acessar a persistência são reportadas como
  erros; não são tratadas como recuperação vazia ou gravação bem-sucedida.
- Requisições concorrentes de usuários diferentes não compartilham memórias nem
  contexto recuperado.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST permitir lembrar fatos associados a um `userId`.
- **FR-002**: O sistema MUST evitar criar uma memória duplicada para o mesmo
  usuário quando a similaridade entre o fato novo e uma memória existente for
  estritamente maior que `0.92`.
- **FR-003**: O sistema MUST recuperar no máximo três memórias do usuário
  requisitante, ordenadas por similaridade decrescente, e excluir resultados
  abaixo de `0.3`.
- **FR-004**: A recuperação MUST usar comparação semântica de representações
  vetoriais normalizadas; a pontuação usada para ordenação MUST ser o produto
  escalar.
- **FR-005**: O sistema MUST permitir esquecer uma memória pelo seu identificador
  somente quando ela pertencer ao `userId` solicitante.
- **FR-006**: O endpoint `/chat` MUST aceitar `userId` obrigatório no corpo da
  requisição e validá-lo antes de iniciar a estratégia.
- **FR-007**: O `/chat` MUST recuperar memórias pelo `userId` validado e incluir
  somente os fatos recuperados no prompt enviado ao agente.
- **FR-008**: Memórias de um usuário MUST NOT ser consultadas, injetadas no
  prompt ou removidas por operações de outro usuário.
- **FR-009**: O sistema MUST persistir memórias em uma tabela `memories` com as
  colunas `id`, `user_id`, `fact`, `embedding` e `created_at`; `embedding` MUST
  armazenar os dados vetoriais como BLOB.
- **FR-010**: Embeddings MUST ser gerados localmente pelo modelo
  `all-MiniLM-L6-v2`, com `@huggingface/transformers`, pooling `mean` e
  normalização habilitada.
- **FR-011**: A inicialização do modelo de embeddings MUST ser lazy e
  compartilhada por uma única instância carregada sob demanda.
- **FR-012**: Falhas em validação, criação de embedding ou persistência MUST ser
  comunicadas explicitamente e MUST NOT produzir sucesso falso nem resultados
  silenciosamente vazios.
- **FR-013**: O comportamento de recuperação MUST ser testado com um caso em que
  a consulta encontra um fato semanticamente relacionado sem palavras de
  conteúdo em comum.

### Key Entities *(include if feature involves data)*

- **Memória**: fato persistido para um usuário, identificado por `id` e
  associado a `user_id`, com o texto original, sua representação vetorial e
  data de criação.
- **Consulta de memória**: texto associado à mensagem atual do chat, usado para
  localizar fatos relevantes do mesmo usuário.
- **Usuário**: identidade (`userId`) que delimita a leitura, gravação e remoção
  das memórias.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em todos os testes de recuperação semântica, uma consulta
  relacionada a um fato sem qualquer palavra em comum recupera esse fato entre
  os resultados relevantes.
- **SC-002**: Nenhuma mensagem ao agente contém mais de três memórias ou fatos
  abaixo do limite de relevância definido.
- **SC-003**: Nenhum fato de outro usuário aparece nos resultados, no prompt ou
  após uma solicitação de remoção.
- **SC-004**: Repetir um fato com similaridade superior a `0.92` não aumenta a
  quantidade de memórias daquele usuário.
- **SC-005**: Após esquecer uma memória, ela não aparece em recuperações
  subsequentes e as demais memórias do usuário permanecem disponíveis.
- **SC-006**: Todas as entradas HTTP sem `userId` válido são rejeitadas antes da
  execução do agente.

## Assumptions

- `userId` será enviado no corpo do `/chat` e será obrigatório para essa
  capacidade, pois o isolamento de memória não pode ser garantido sem uma
  identidade explícita.
- “Forget” significa remover uma memória selecionada por seu `id`, sempre
  dentro do escopo de `userId`; não implica remoção de conversa ou de outras
  memórias.
- O limite de recuperação `0.3` é inclusivo e o limite de deduplicação `0.92` é
  estrito, conforme a descrição fornecida.
- O modelo de embeddings executa localmente; os dados de memória não são enviados
  a um serviço remoto para gerar embeddings.
- A implementação deve respeitar as convenções de persistência e validação já
  adotadas pelo OpsPilot.
- Os módulos previstos para essa capacidade são `src/memory/embeddings.ts` e
  `src/memory/memory-store.ts`.
