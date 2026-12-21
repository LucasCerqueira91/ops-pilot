# Feature Specification: Persistência Real com SQLite

**Feature Branch**: `004-sqlite-real-persistence`

**Created**: 2026-12-16

**Status**: Draft

**Constitution**: OpsPilot Constitution 2.2.0

**Input**: User description: "Persistência real das operações com SQLite via node:sqlite, um SqliteOpsStore implementando a interface OperationsStore existente, seed idempotente, runbooks, novas tools de incidentes/runbooks e testes em memória."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Persistir operações em SQLite (Priority: P1)

Como pessoa operadora, quero que serviços, alertas, incidentes e runbooks sejam
persistidos em um banco SQLite real, para que dados operacionais sobrevivam a
reinícios do servidor e da Arena.

**Why this priority**: Persistência real é necessária para transformar o estado
temporário em operação reproduzível.

**Independent Test**: Criar `SqliteOpsStore("/teste/opspilot.db")`, abrir e
resolver incidentes, fechar o processo e reabrir o mesmo arquivo; os registros
devem permanecer disponíveis sem duplicar o seed.

**Acceptance Scenarios**:

1. **Given** `OPSPILOT_DB` não definido, **When** a store é criada, **Then** usa
   `./data/opspilot.db`.
2. **Given** `OPSPILOT_DB=:memory:`, **When** a store é criada, **Then** todos os
   dados vivem apenas nessa conexão SQLite isolada.
3. **Given** o banco não existe, **When** o construtor executa o DDL, **Then**
   cria as quatro tabelas sem falha.
4. **Given** o banco já possui dados válidos, **When** o seed é executado
   novamente, **Then** não duplica serviços, alertas ou runbooks fixtures.
5. **Given** uma operação válida, **When** cria ou resolve incidente, **Then** o
   estado é persistido no arquivo SQLite.

---

### User Story 2 - Consultar incidentes e runbooks (Priority: P1)

Como agente operacional, quero consultar incidentes por estado e obter o
runbook adequado para um serviço, para apoiar decisões sem inventar procedimentos.

**Why this priority**: Incidentes e runbooks ampliam o contexto operacional das
estratégias ReAct e Plan-and-Execute.

**Independent Test**: Popular a store em memória com o seed e executar
`list_incidents`, `resolve_incident` e `consultar_runbook` com schemas válidos.

**Acceptance Scenarios**:

1. **Given** `list_incidents(status=open)`, **When** a tool é chamada,
   **Then** retorna somente incidentes abertos.
2. **Given** `list_incidents(status=resolved)`, **When** a tool é chamada,
   **Then** retorna somente incidentes resolvidos.
3. **Given** `list_incidents(status=all)`, **When** a tool é chamada,
   **Then** retorna incidentes abertos e resolvidos.
4. **Given** um serviço com runbook, **When** `consultar_runbook(service)` é
   chamada, **Then** retorna as informações versionadas desse runbook.
5. **Given** um serviço sem runbook, **When** a tool é chamada,
   **Then** informa que não existe runbook e não altera o estado.

---

### User Story 3 - Manter testes determinísticos em memória (Priority: P1)

Como pessoa desenvolvedora, quero usar SQLite `:memory:` e a store em memória
legada apenas onde necessário para executar testes sem rede ou banco externo.

**Why this priority**: Garante testes rápidos, reprodutíveis e independentes de
infraestrutura.

**Independent Test**: Executar a suíte com stores `:memory:` e stores mock e
comparar os resultados esperados sem PostgreSQL/MySQL ou chamadas externas.

**Acceptance Scenarios**:

1. **Given** duas stores `:memory:`, **When** dados são criados em uma,
   **Then** a outra não recebe os dados.
2. **Given** o seed em `:memory:`, **When** é executado duas vezes,
   **Then** os registros não são duplicados.
3. **Given** os testes existentes das tools, **When** usam a store em memória,
   **Then** continuam passando sem dependências externas.
4. **Given** os testes da store SQLite, **When** executam abrir/listar/resolver,
   **Then** validam persistência e filtros sem rede.

---

### User Story 4 - Proteger a integridade por DDL e schemas (Priority: P2)

Como equipe de manutenção, quero que campos fechados sejam validados por CHECK
e por Zod, impedindo estados inválidos mesmo fora da camada de domínio.

**Why this priority**: Regras no banco protegem dados contra outras aplicações
ou comandos SQL executados diretamente.

**Independent Test**: Tentar inserir status, severidade, estado de incidente ou
tipo de entidade fora dos enums e confirmar que SQLite rejeita a operação.

**Acceptance Scenarios**:

1. **Given** uma severidade fora de `low|medium|high|critical`, **When** é feita
   inserção, **Then** o CHECK rejeita.
2. **Given** status de alerta fora de `firing|resolved`, **When** é feita
   inserção, **Then** o CHECK rejeita.
3. **Given** status de incidente fora de `open|resolved`, **When** é feita
   inserção, **Then** o CHECK rejeita.
4. **Given** campos fechados em runbooks ou serviços, **When** valores inválidos
   são inseridos diretamente, **Then** os CHECKs rejeitam se aplicável.

---

### Edge Cases

- `OPSPILOT_DB` vazio: usar `./data/opspilot.db`.
- `OPSPILOT_DB` aponta para diretório inexistente: criar o diretório antes de
  abrir o banco.
- Banco corrompido ou tabela incompatível: falhar com uma mensagem compreensível,
  sem apagar dados válidos.
- Serviço não encontrado em runbook ou incident: retornar not-found sem alterar
  dados.
- Incidente já resolvido: rejeitar resolução repetida como estado inválido.
- Incidente inexistente: rejeitar por identificador sem alterar dados.
- Entrada de tool inválida: rejeitar no Zod antes do SQL.
- SQL direto fora dos enums: rejeitar por CHECK, também para valores com letras
  maiúsculas ou espaços não definidos pelos enums.
- Seed executado após incidentes criados: preservar incidentes existentes,
  atualizar somente fixtures estáveis ou inserir dados ausentes, sem truncar.
- Concorrência na criação do banco: DDL e seed devem ser idempotentes.
- Resolução inclui `resolved_at` e opcionalmente `summary`; no modelo em
  domínio ambos devem refletir os dados persistidos.

## Requirements *(mandatory)

### Functional Requirements

- **FR-001**: O sistema MUST fornecer `SqliteOpsStore` em
  `src/store/sqlite-ops-store.ts` implementando a interface existente
  `OperationsStore`.
- **FR-002**: `SqliteOpsStore` MUST usar `DatabaseSync` do módulo nativo
  `node:sqlite`.
- **FR-003**: A configuração MUST ler `OPSPILOT_DB`; ausência ou valor vazio
  MUST usar `./data/opspilot.db`; `:memory:` MUST criar banco isolado em memória.
- **FR-004**: O construtor MUST criar o diretório do arquivo SQLite quando necessário.
- **FR-005**: O construtor MUST executar DDL idempotente para as tabelas
  `services`, `alerts`, `incidents` e `runbooks`.
- **FR-006**: As tabelas MUST usar chave primária, foreign keys relevantes e
  CHECK constraints para todos os campos fechados aplicáveis.
- **FR-007**: Toda query da store MUST ser executada por `DatabaseSync.prepare()`;
  strings SQL MUST NOT ser concatenadas para adicionar filtros ou valores.
- **FR-008**: A tabela `services` MUST espelhar o domínio atual: `id`, `name` e
  `created_at`.
- **FR-009**: A tabela `alerts` MUST espelhar o domínio atual: `id`, `service_id`,
  `title`, `status`, `severity`, `triggered_at` e `resolved_at`.
- **FR-010**: A tabela `incidents` MUST espelhar o domínio atual e adicionar
  `resolved_at` e `summary`, ambos anuláveis conforme o estado.
- **FR-011**: A tabela `runbooks` MUST conter pelo menos `service_id`, título,
  corpo ou passos e metadados necessários para consultas por serviço.
- **FR-012**: O seed MUST ser idempotente e reproduzir o cenário Mercadinho: cinco
  serviços e seis alertas, sendo três firing e três resolved.
- **FR-013**: O seed MUST incluir runbooks de `checkout`, `payments` e `auth`.
- **FR-014**: O seed MUST preservar incidentes já existentes e não apagar dados
  operacionais não previstos no seed.
- **FR-015**: O sistema MUST injetar `SqliteOpsStore` no servidor HTTP e na Arena
  como implementação operacional ativa.
- **FR-016**: A store em memória existente MUST permanecer disponível para testes,
  bench e cenários determinísticos.
- **FR-017**: O bench MUST poder executar cenários sobre store em memória sem
  criar registros no banco real.
- **FR-018**: A store MUST listar incidentes por `status` com filtro
  `open`, `resolved` ou `all`, com `open` como padrão.
- **FR-019**: A tool `list_incidents` MUST aceitar o enum e retornar incidentes em
  formato legível pelo operador.
- **FR-020**: A tool `consultar_runbook` MUST receber `service` validado e retornar
  o runbook correspondente ou um erro de not-found sem modificar dados.
- **FR-021**: Toda schema Zod de tools MUST possuir `.describe()` em campos,
  descrições claras da tool e enums explícitos.
- **FR-022**: `open_incident` MUST ser revisada pelas seis regras de descrição:
  quando usar, argumentos, formato, exemplos, limitações e não-usar.
- **FR-023**: Todas as tools existentes MUST ser revisadas para descrições de seis
  regras: quando usar, argumentos, formato de retorno, exemplos, limitações e
  não-usar.
- **FR-024**: `resolve_incident` MUST aceitar apenas incidentes abertos, definir
  `resolved_at` e permitir `summary` opcional.
- **FR-025**: Os testes MUST cobrir seed `:memory:`, abertura/listagem/resolução,
  filtros e rejeição por CHECK.
- **FR-026**: Os testes das tools existentes MUST passar usando `:memory:` quando
  necessário, sem rede.
- **FR-027**: O diretório `data/` MUST ser adicionado ao `.gitignore`.
- **FR-028**: Dependências MySQL/Sequelize não podem ser exigidas pela composição
  ativa da persistência.
- **FR-029**: O domínio Incident MUST incluir `summary: string | null` e manter
  `resolvedAt: Date | null`, além de validar estados consistentes.
- **FR-030**: Toda alteração de estado pelo serviço MUST continuar usando validação
  Zod e classes de erro de domínio existentes.

### Key Entities

- **Service**: entidade operacional persistida em SQLite.
- **Alert**: sinal com estado firing/resolved e severidade fechada.
- **Incident**: ocorrência com estado open/resolved, resolução, resumo opcional.
- **Runbook**: procedimento associado a um serviço operacional.
- **OperationsStore**: interface comum para JSON, memória e SQLite.
- **SqliteOpsStore**: implementação ativa de persistência real.
- **PreparedStatement**: consulta compilada usada para toda operação SQL.

## Success Criteria *(mandatory)

### Measurable Outcomes

- **SC-001**: Em 100% das inicializações, o DDL cria ou mantém as quatro tabelas
  sem apagar dados existentes.
- **SC-002**: Executar o seed duas vezes não altera a contagem de services,
  alerts e runbooks fixtures.
- **SC-003**: Incidentes criados em SQLite permanecem após reabrir o mesmo
  `OPSPILOT_DB`.
- **SC-004**: Testes `:memory:` passam isolados e não alteram arquivos reais.
- **SC-005**: Todo filtro `open`, `resolved` ou `all` retorna apenas incidentes
  correspondentes.
- **SC-006**: Toda tentativa direta de status/severidade inválida é rejeitada por
  CHECK ou validação Zod.
- **SC-007**: `list_incidents` e `consultar_runbook` estão disponíveis no agente
  com schemas descritos.
- **SC-008**: `open_incident` e todas as tools existentes possuem descrições
  completas pelas seis regras.
- **SC-009**: O projeto ativo não depende de servidor MySQL para executar a Arena,
  o HTTP ou o bench.
- **SC-010**: `data/` não aparece no Git como arquivo versionado.

## Assumptions

- O usuário pediu substituir a persistência ativa por SQLite, não remover
  adapters históricos sem necessidade; eles podem permanecer para compatibilidade.
- Runbooks são registros locais versionados no banco e podem ser consultados por
  serviço.
- “Caminho default `./data/opspilot.db`” é relativo ao diretório de trabalho
  ativo da aplicação.
- `created_at`, `triggered_at`, `resolved_at` e timestamps equivalentes serão
  armazenados como texto ISO 8601 para interoperabilidade.
- Os campos fechados seguirão exatamente os enums já definidos pelo domínio.
- Mercadinho do mock é representado pelo conjunto atual de cinco serviços e seis
  alertas, complementado pelos runbooks de checkout, payments e auth.
