# Feature Specification: POST /chat HTTP

**Feature Branch**: `003-http-chat-endpoint`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "POST /chat em src/http/chat.ts seguindo o padrão Express: body {message,strategy?,reflect?} validado com Zod; React por padrão. Respostas 200 {answer, trace, metrics}, 400 para corpo inválido com issues do Zod, 422 para estratégia desconhecida e timeout de 180 segundos retornando 504. Registry em src/agents/registry.ts mapeia nomes para estratégias e aplica withReflection. Testes de integração com estratégia fake determinística, sem rede."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enviar uma mensagem ao agente por HTTP (Priority: P1)

Como pessoa desenvolvedora ou usuária da API, quero enviar uma mensagem ao
OpsPilot e receber a resposta final, o trace e as métricas da estratégia
escolhida.

**Why this priority**: O endpoint HTTP transforma a arena CLI em uma API
utilizável por outros clientes e é o principal incremento de integração.

**Independent Test**: Inicializar o Express com uma fábrica fake de estratégias,
enviar uma requisição válida ao `/chat` e confirmar o JSON determinístico da
resposta sem realizar chamadas de rede.

**Acceptance Scenarios**:

1. **Given** um body válido sem `strategy`, **When** `POST /chat` é chamado,
   **Then** a estratégia `react` é selecionada por padrão.
2. **Given** um body válido com `strategy: "plan-and-execute"`, **When** a
   requisição é processada, **Then** essa estratégia é executada uma vez.
3. **Given** uma execução concluída, **When** o resultado é recebido,
   **Then** o status é `200` e o body contém `answer`, `trace` e `metrics`.
4. **Given** `reflect: true`, **When** a estratégia existe no registry,
   **Then** ela é decorada por `withReflection` antes da execução.

---

### User Story 2 - Validar entradas HTTP (Priority: P1)

Como cliente da API, quero receber erros claros e distintos para entrada
malformada e estratégia não registrada.

**Why this priority**: Respostas previsíveis permitem que clientes exibam
mensagens adequadas e evitem tentar executar estratégias inexistentes.

**Independent Test**: Enviar bodies JSON inválidos e nomes desconhecidos para
rotas isoladas e comparar status, formato e mensagens.

**Acceptance Scenarios**:

1. **Given** body vazio ou inválido, **When** o Zod rejeita o corpo,
   **Then** a API responde `400` com um payload contendo `issues` do Zod.
2. **Given** um corpo válido com estratégia desconhecida, **When** o registry
   não encontra o nome, **Then** a API responde `422` com uma mensagem indicando
   a estratégia desconhecida.
3. **Given** `strategy` ou `reflect` com tipos incorretos, **When** o corpo é
   validado, **Then** a API responde `400`, sem executar nenhuma estratégia.
4. **Given** campos adicionais no body, **When** o schema usa validação estrita,
   **Then** os campos não definidos são rejeitados com `400`.

---

### User Story 3 - Impedir respostas pendentes indefinidamente (Priority: P1)

Como pessoa operadora da API, quero que uma estratégia demore no máximo 180
segundos e retorne um erro quando exceder esse tempo.

**Why this priority**: Um timeout protege recursos do servidor e evita conexões
HTTP abertas indefinidamente.

**Independent Test**: Usar uma estratégia fake que aguarda além do limite ou
uma injeção controlada de delay e verificar `504` sem depender de rede externa.

**Acceptance Scenarios**:

1. **Given** uma estratégia que conclui antes de 180 segundos, **When** ela
   retorna um resultado válido, **Then** a API envia `200` normalmente.
2. **Given** uma estratégia que não conclui dentro de 180 segundos, **When** o
   timeout expira, **Then** a API responde `504` com erro de timeout.
3. **Given** o timeout, **When** a operação ainda está pendente, **Then** o
   servidor não aguarda a conclusão antes de responder nem altera o payload.

---

### User Story 4 - Registrar estratégias sem acoplamento da rota (Priority: P2)

Como pessoa desenvolvedora, quero selecionar estratégias por nome em um registry
centralizado sem que a rota HTTP conheça detalhes internos de cada estratégia.

**Why this priority**: O registry concentra criação e composição das estratégias,
facilitando testes e futuras extensões.

**Independent Test**: Registrar fakes em um registry isolado e resolver estratégias
diretas e reflexivas sem fazer chamadas ao modelo ou ao store real.

**Acceptance Scenarios**:

1. **Given** o nome `react`, **When** o registry resolve a estratégia, **Then**
   retorna uma instância de `ReasoningStrategy` sem Reflection por padrão.
2. **Given** o nome `plan-and-execute`, **When** o registry resolve a estratégia,
   **Then** retorna essa implementação base.
3. **Given** um nome válido e `reflect: true`, **When** o registry resolve,
   **Then** aplica `withReflection(strategy, options padrão)` uma única vez.
4. **Given** um nome desconhecido, **When** o registry resolve,
   **Then** lança um erro tipado para que o controller responda `422`.

---

### Edge Cases

- Body JSON ausente ou não objeto: `400` com `issues` do Zod.
- `message` vazio ou formado apenas por espaços: `400`.
- `strategy` vazio ou não string: `400`.
- `strategy` válido sintaticamente mas desconhecido: `422`.
- `reflect` omitido: assume `false`.
- `strategy` omitido: assume `react`.
- `reflect` omitido em nomes já reflexivos no registry: o valor `false` impede
  a dupla aplicação de Reflection.
- Execução rejeitada pela estratégia: responder um erro HTTP claro sem alterar
  o envelope de sucesso.
- Resultado com `answer`, `trace` ou `metrics` ausente: rejeitar como resposta
  inválida e não retornar `200`.
- Timeout em 180 segundos: exatamente `504` com uma mensagem de timeout.
- Erro interno do servidor: não expor segredos, stack trace ou conteúdo privado.
- Requisição simultânea: não compartilhar estado mutável entre execuções.

## Requirements *(mandatory)

### Functional Requirements

- **FR-001**: A API MUST expor `POST /chat` seguindo o padrão Express.
- **FR-002**: O body MUST conter `message` como string não vazia após trim.
- **FR-003**: O body MUST aceitar opcionalmente `strategy` como string não vazia.
- **FR-004**: O body MUST aceitar opcionalmente `reflect` como booleano.
- **FR-005**: `message` deve ser obrigatório; `strategy` deve assumir `react` por
  padrão e `reflect` deve assumir `false` por padrão.
- **FR-006**: Todas as entradas HTTP MUST ser validadas com Zod antes de acessar
  o registry ou iniciar a estratégia.
- **FR-007**: O body MUST ser validado de forma estrita e campos não definidos
  MUST ser rejeitados.
- **FR-008**: A resposta de sucesso MUST ter status `200` e JSON
  `{ answer: string, trace: TraceEvent[], metrics: StrategyMetrics }`.
- **FR-009**: O objeto `metrics` MUST preservar pelo menos `llCalls` e
  `latencyMs` produzidos pela estratégia.
- **FR-010**: Body inválido MUST responder `400` e incluir o código de erro,
  uma mensagem legível e os `issues` da validação Zod.
- **FR-011**: Estratégia não registrada ou desconhecida MUST responder `422`.
- **FR-012**: Timeout da execução MUST ser definido em 180 segundos.
- **FR-013**: Execução que excede o timeout MUST responder `504` com um erro
  de timeout explícito.
- **FR-014**: O endpoint MUST cancelar ou abandonar a espera da operação de
  forma segura ao atingir o timeout sem retornar um sucesso parcial.
- **FR-015**: O registry MUST mapear nomes de estratégia para fábricas de
  `ReasoningStrategy`.
- **FR-016**: O registry MUST suportar pelo menos `react` e
  `plan-and-execute`.
- **FR-017**: Quando `reflect` for `true`, o registry MUST aplicar
  `withReflection` à estratégia base uma única vez.
- **FR-018**: O registry MUST expor resolução explícita por nome e manter
  desconhecidos como erro tipado, não como exceção genérica.
- **FR-019**: Estratégias de teste MUST poder ser registradas ou injetadas sem
  rede e sem usar o modelo real.
- **FR-020**: O timeout, o registry e a fábrica de estratégias MUST ser
  dependências injetáveis no handler para testes determinísticos.
- **FR-021**: O resultado da estratégia MUST ser validado antes de serializar
  `200`, usando os contratos tipados existentes de trace e métricas.
- **FR-022**: `TraceEvent` e textos exibidos MUST continuar sanitizados contra
  segredos e conteúdo privado.
- **FR-023**: O endpoint MUST não compartilhar estado mutável entre requisições.
- **FR-024**: Erros internos previsíveis MUST ser traduzidos na borda HTTP sem
  vazar stack trace ou credenciais.

### Key Entities

- **ChatRequest**: body HTTP contendo `message`, `strategy` opcional e `reflect`
  opcional.
- **ChatResponse**: resposta HTTP com `answer`, `trace` e `metrics`.
- **StrategyRegistry**: mapa nome → fábrica de `ReasoningStrategy`.
- **StrategyFactory**: função que cria uma estratégia com store/modelo injetáveis.
- **HTTP Timeout**: limite de 180 segundos aplicado à resolução de uma estratégia.
- **Zod Validation Issue**: detalhe estruturado de validação retornado em `400`.

## Success Criteria *(mandatory)

### Measurable Outcomes

- **SC-001**: 100% das requisições válidas sem `strategy` executam `react`.
- **SC-002**: 100% dos bodies invalidados pelo Zod respondem `400` e incluem
  `issues`.
- **SC-003**: 100% dos nomes válidos sintaticamente mas não registrados respondem
  `422`.
- **SC-004**: Toda execução que excede 180 segundos responde `504` sem aguardar
  a conclusão da tarefa base.
- **SC-005**: `reflect: true` aplica exatamente uma camada `withReflection` em
  uma estratégia de registry conhecida.
- **SC-006**: Os testes de integração do `/chat` usam estratégia fake,
  timeout injetado ou fake timer e zero chamadas de rede.
- **SC-007**: A resposta `200` contém somente os campos definidos:
  `answer`, `trace` e `metrics`.
- **SC-008**: Nenhum segredo, stack trace ou evento privado aparece em respostas
  HTTP de erro ou sucesso.
- **SC-009**: Requisições concorrentes não compartilham resultado ou store.

## Assumptions

- O arquivo solicitado como `src/http/ServiceWorkerRegistration.ts` será
  interpretado como referência ao padrão HTTP; o módulo concreto será
  `src/http/chat.ts`.
- O caminho solicitado por IndexedDB será interpretado como registry em memória;
  o módulo concreto será `src/agents/registry.ts`, pois IndexedDB não é adequado
  ao runtime Node/Express.
- `metrics` representa o objeto existente com `llCalls` e `latencyMs`.
- `reflect` aplica `withReflection` à estratégia nomeada no registry.
- O tipo de resposta desconhecida não será inventado além do contrato existente.
- Não haverá persistência HTTP adicional além da store já utilizada pela
  aplicação.
