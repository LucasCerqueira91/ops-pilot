# Feature Specification: Refletor de aprendizado

**Feature Branch**: Not created (no `before_specify` hook configured)

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "Refletor de aprendizado: após cada resposta, um withStructuredOutput({hasLearning, fact}) lê a ultima mensagem do usuário e destila fatos duráveis (nunca pedido pontual, nunca segredo) -> memories.remember assincrono; tool forget_preference"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Aprender contexto durável (Priority: P1)

Como pessoa usuária do OpsPilot, quero que o assistente retenha automaticamente
preferências e fatos duráveis que informo, para que respostas futuras possam
considerá-los sem eu precisar repeti-los.

**Why this priority**: Aprender fatos relevantes após as conversas reduz
repetição e torna a memória semântica existente útil sem exigir um comando
explícito para cada fato.

**Independent Test**: Enviar uma mensagem que declare uma preferência
persistente, receber a resposta e verificar que, após o processamento
assíncrono, a memória correspondente está disponível somente para o mesmo
usuário.

**Acceptance Scenarios**:

1. **Given** uma conversa concluída e uma mensagem do usuário que declare um
   fato durável, **When** a resposta é produzida, **Then** o refletor extrai um
   único fato conciso da mensagem mais recente e solicita sua gravação na
   memória daquele usuário sem atrasar a resposta.
2. **Given** uma mensagem sem fato durável, **When** o refletor a avalia,
   **Then** ele informa que não há aprendizado e nenhuma memória é criada.
3. **Given** um fato que já esteja registrado para o usuário, **When** o novo
   fato é enviado para gravação, **Then** as regras existentes de deduplicação
   impedem uma cópia redundante.

---

### User Story 2 - Evitar aprendizado inadequado (Priority: P1)

Como pessoa usuária, quero que pedidos pontuais e segredos nunca sejam
guardados como memória, para que o assistente retenha apenas contexto útil e
não persista credenciais.

**Why this priority**: Aprendizado automático só é confiável se descartar
informações temporárias e proteger conteúdo sensível.

**Independent Test**: Avaliar mensagens com pedidos de ação pontuais, senhas,
tokens e chaves privadas; confirmar que nenhuma delas gera uma memória,
enquanto uma preferência durável não sensível pode ser aprendida.

**Acceptance Scenarios**:

1. **Given** uma mensagem que solicite uma ação única ou descreva um estado
   temporário, **When** o refletor a avalia, **Then** nenhum fato é persistido.
2. **Given** uma mensagem contendo uma senha, token, chave privada ou outra
   credencial, **When** o refletor a avalia, **Then** o segredo não é persistido,
   mesmo que a saída estruturada proponha um fato.
3. **Given** uma saída de extração inválida ou inconsistente, **When** o
   refletor a recebe, **Then** nenhuma memória é gravada e a falha é registrada
   sem incluir o conteúdo sensível nos logs.

---

### User Story 3 - Esquecer uma preferência aprendida (Priority: P2)

Como pessoa usuária, quero pedir ao assistente que esqueça uma preferência
aprendida, para que ela deixe de influenciar conversas futuras.

**Why this priority**: A pessoa precisa controlar as preferências que o
assistente aprendeu automaticamente.

**Independent Test**: Aprender uma preferência, pedir ao assistente para
esquecê-la e verificar que ela não aparece em recuperações futuras, enquanto
outras memórias e as memórias de outros usuários permanecem inalteradas.

**Acceptance Scenarios**:

1. **Given** uma preferência armazenada para o usuário atual, **When** ele pede
   explicitamente que ela seja esquecida, **Then** o agente usa `forget_preference`
   para remover somente a preferência correspondente e confirma a remoção.
2. **Given** nenhuma preferência correspondente ou um pedido ambíguo, **When**
   `forget_preference` é usado, **Then** nenhuma memória é removida e o
   assistente informa que não encontrou uma correspondência ou pede
   esclarecimento.
3. **Given** uma preferência pertencente a outro usuário, **When** a pessoa
   atual solicita uma remoção, **Then** a preferência alheia permanece intacta
   e sua existência não é revelada.

### Edge Cases

- Uma mensagem sem `userId` válido não inicia aprendizado nem remoção; o
  refletor usa apenas a identidade já validada pela requisição de chat.
- A mensagem atual do usuário é a única fonte de fatos; histórico, resposta do
  assistente e inferências não explicitadas não são usados para criar uma
  memória.
- Se `hasLearning` for falso, `fact` estiver vazio ou a saída não respeitar o
  formato esperado, nenhuma gravação é tentada.
- Se um fato proposto contiver ou reproduzir um segredo, ele é descartado antes
  de persistir, mesmo que a extração o classifique como durável.
- Falhas na extração ou na gravação assíncrona não alteram a resposta já
  produzida; a falha é observável sem registrar o texto do usuário ou o segredo.
- Se o processo terminar antes de concluir uma operação assíncrona, a resposta
  já entregue continua válida; a memória só é considerada aprendida depois de
  confirmar a gravação.
- Um pedido para esquecer várias preferências ou fatos sem identificar quais
  não remove itens em lote; o assistente pede que a pessoa especifique o alvo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Após cada resposta de chat concluída com sucesso, o sistema MUST
  avaliar a mensagem mais recente do usuário para identificar se contém um
  fato durável. A resposta do assistente MUST NOT ser usada como fonte do fato.
- **FR-002**: O refletor MUST produzir uma saída estruturada com exatamente os
  campos `hasLearning` (booleano) e `fact` (texto). Quando `hasLearning` for
  falso, `fact` MUST ser vazio; quando verdadeiro, `fact` MUST conter um único
  fato conciso e não vazio.
- **FR-003**: A extração MUST considerar somente a última mensagem do usuário,
  sem tratar pedidos pontuais, instruções de uma única execução ou estados
  temporários como aprendizado durável.
- **FR-004**: Uma memória MUST ser enviada a `memories.remember` de forma
  assíncrona somente quando a saída estruturada for válida, `hasLearning` for
  verdadeiro e o fato passar as verificações de conteúdo sensível.
- **FR-005**: Senhas, tokens de acesso, chaves privadas e outras credenciais
  MUST NOT ser persistidos, ainda que apareçam na mensagem original ou na saída
  estruturada do refletor.
- **FR-006**: Cada fato aprendido MUST ser associado ao `userId` validado da
  conversa atual; o refletor MUST NOT inferir ou aceitar outro usuário como
  proprietário.
- **FR-007**: A execução assíncrona do refletor e a gravação MUST NOT atrasar
  nem invalidar a resposta já produzida para o usuário.
- **FR-008**: Falhas de extração ou gravação MUST ser registradas de forma
  observável, sem expor o texto original da mensagem, fatos sensíveis ou
  credenciais.
- **FR-009**: O agente MUST disponibilizar a ferramenta `forget_preference`
  para solicitações explícitas de esquecimento de preferências aprendidas.
- **FR-010**: `forget_preference` MUST operar somente no namespace do usuário
  atual e remover somente uma preferência que corresponda ao pedido; a
  ferramenta MUST NOT aceitar um `userId` arbitrário como escopo.
- **FR-011**: Quando não houver correspondência ou o alvo for ambíguo,
  `forget_preference` MUST deixar as memórias intactas e permitir que o
  assistente peça esclarecimento.
- **FR-012**: A remoção MUST preservar o isolamento existente entre usuários e
  MUST NOT revelar se uma preferência de outra pessoa existe.
- **FR-013**: O aprendizado MUST respeitar as regras existentes de
  deduplicação, recuperação e remoção da memória semântica.

### Key Entities *(include if feature involves data)*

- **Candidato de aprendizado**: resultado da avaliação da última mensagem, com
  indicador de aprendizado e, quando aplicável, um único fato durável.
- **Memória aprendida**: fato persistido para o `userId` atual, sujeito às
  regras existentes de isolamento, deduplicação e remoção.
- **Pedido para esquecer preferência**: solicitação explícita do usuário que
  identifica uma preferência própria a remover.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos testes com mensagens sem fato durável, nenhuma nova
  memória é criada.
- **SC-002**: Em 100% dos testes com pedidos pontuais, senhas, tokens ou chaves
  privadas, nenhum segredo ou fato temporário é persistido.
- **SC-003**: A resposta de chat é entregue sem aguardar a extração ou gravação
  de aprendizado em 100% dos testes de sucesso e de falha assíncrona.
- **SC-004**: Em 100% dos testes de isolamento, um fato aprendido ou removido
  por um usuário não altera nem revela memórias de outro usuário.
- **SC-005**: Após um pedido válido de esquecimento, a preferência alvo deixa
  de aparecer em recuperações seguintes e as demais memórias permanecem
  disponíveis.
- **SC-006**: Cada mensagem de usuário produz no máximo uma tentativa de
  aprendizado e no máximo um fato candidato para persistência.

## Assumptions

- O refletor é executado somente depois de uma resposta de chat bem-sucedida e
  não é executado quando a estratégia falha antes de produzir uma resposta.
- O `userId` obrigatório já existente no chat é a identidade de escopo para
  `memories.remember` e `forget_preference`; isso não o transforma em
  autenticação.
- Um fato durável inclui preferências estáveis, contexto recorrente ou
  informações pessoais/operacionais úteis em conversas futuras. Um pedido
  pontual, o estado atual de um alerta ou uma instrução temporária não é
  durável.
- O aprendizado automático guarda no máximo um fato conciso por mensagem; não
  divide mensagens em múltiplos fatos.
- `forget_preference` é uma ferramenta do agente acionada por pedido explícito,
  não um endpoint HTTP novo. Ela remove uma preferência identificada; pedidos
  ambíguos ou em lote exigem esclarecimento antes de qualquer remoção.
- A deduplicação e o escopo por usuário já fornecidos pela memória semântica
  continuam sendo aplicados às gravações e remoções.

## Technical Constraints

- A avaliação posterior à resposta usa `withStructuredOutput` com os campos
  `{ hasLearning, fact }`, conforme solicitado.
- O aprendizado chama `memories.remember` de forma assíncrona; o nome
  `forget_preference` identifica a ferramenta de remoção disponível ao agente.
- O refletor recebe apenas a mensagem mais recente do usuário e o `userId`
  validado da requisição.
