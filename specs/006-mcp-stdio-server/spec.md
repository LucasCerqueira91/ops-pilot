# Feature Specification: Servidor MCP do OpsPilot

**Feature Branch**: `006-mcp-stdio-server`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Criar servidor MCP do OpsPilot em `src/mcp/server.ts`, com SDK MCP e transporte stdio, expondo `list_alerts`, `open_incident` e `resolve_incident`. Reutilizar o `OperationsStore` ativo e os schemas Zod das tools existentes como fonte única de validação. Nome do servidor `opspilot`; adicionar script npm `mcp`. No transporte stdio, stdout é reservado ao protocolo e diagnósticos devem ir para stderr. Testar a inicialização e a listagem de tools."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Descobrir tools operacionais no cliente MCP (Priority: P1)

Como pessoa operadora usando um cliente compatível com MCP, quero conectar ao OpsPilot e descobrir as tools operacionais disponíveis, para selecionar ações suportadas sem conhecer os detalhes internos da aplicação.

**Why this priority**: A descoberta é o primeiro passo para qualquer cliente MCP interagir com o OpsPilot e confirma que o servidor está acessível pelo transporte configurado.

**Independent Test**: Iniciar o servidor em um processo isolado, conectar um cliente de teste pelo transporte stdio e listar as tools registradas, sem usar modelo de linguagem ou rede externa.

**Acceptance Scenarios**:

1. **Given** o servidor iniciado pelo comando npm dedicado, **When** um cliente MCP estabelece a conexão stdio, **Then** o servidor se identifica como `opspilot`.
2. **Given** uma conexão ativa, **When** o cliente solicita a lista de tools, **Then** são anunciadas `list_alerts`, `open_incident` e `resolve_incident`.
3. **Given** a lista de tools anunciada, **When** o cliente consulta seus nomes e descrições, **Then** cada tool apresenta a finalidade e os parâmetros aceitos de forma compatível com a tool operacional existente.

---

### User Story 2 - Executar tools operacionais pelo MCP (Priority: P1)

Como pessoa operadora, quero consultar alertas e criar ou resolver incidentes pelo cliente MCP, para realizar as mesmas operações disponíveis no agente OpsPilot sem duplicar regras de validação ou persistência.

**Why this priority**: A execução das três tools é o valor operacional central do servidor e deve preservar o comportamento existente, inclusive validação, erros de domínio e efeitos na store ativa.

**Independent Test**: Invocar cada tool em testes determinísticos com uma store isolada, confirmar que os parâmetros inválidos são rejeitados pelas mesmas regras Zod existentes e verificar resultados e alterações correspondentes na store.

**Acceptance Scenarios**:

1. **Given** `list_alerts` e um status omitido, **When** a tool é executada, **Then** lista alertas firing conforme o padrão existente; para status válido, lista somente o filtro solicitado.
2. **Given** `open_incident` com título, serviço existente e severidade válida, **When** a tool é executada, **Then** cria o incidente na store operacional e devolve seus dados identificadores e estado.
3. **Given** `resolve_incident` com ID de incidente aberto e resumo opcional, **When** a tool é executada, **Then** resolve o incidente na mesma store e devolve os dados atualizados.
4. **Given** parâmetros inválidos, serviço ou incidente inexistente, ou incidente já resolvido, **When** uma tool é chamada, **Then** o cliente recebe uma falha MCP clara e não ocorre alteração indevida na store.
5. **Given** as tools MCP e as tools usadas pelo agente, **When** seus argumentos são validados, **Then** ambas usam os schemas Zod existentes como única fonte das regras, sem schemas paralelos divergentes.

---

### User Story 3 - Manter o canal stdio íntegro (Priority: P1)

Como cliente MCP, quero que stdout contenha exclusivamente mensagens do protocolo, para que o intercâmbio stdio não seja corrompido por logs de inicialização ou diagnóstico.

**Why this priority**: Qualquer saída não protocolar no stdout pode interromper a comunicação e tornar o servidor inutilizável para o cliente.

**Independent Test**: Iniciar o servidor com configuração de teste, realizar handshake e listar tools; verificar que o fluxo stdout é interpretável integralmente como protocolo MCP e que diagnósticos, quando produzidos, são enviados apenas ao stderr.

**Acceptance Scenarios**:

1. **Given** inicialização normal do servidor, **When** o cliente realiza handshake e solicita tools, **Then** nenhuma mensagem de log ou texto livre aparece no stdout.
2. **Given** uma condição de diagnóstico ou erro de inicialização, **When** o servidor registra informação para manutenção, **Then** ela é emitida em stderr e não é enviada como conteúdo protocolar em stdout.
3. **Given** o processo do servidor é encerrado ou o transporte é fechado, **When** o ciclo de vida termina, **Then** os recursos locais da store são fechados sem emitir texto adicional no stdout.

### Edge Cases

- O comando de inicialização não encontra dependências ou não consegue abrir a store: o processo informa a falha em stderr, encerra com código diferente de zero e não escreve logs em stdout.
- `list_alerts` recebe um enum não suportado ou propriedades extras: a validação rejeita a chamada antes de consultar a store.
- `open_incident` recebe campos vazios, severidade inválida ou serviço inexistente: a chamada falha sem criar incidente.
- `resolve_incident` recebe ID inexistente ou de incidente resolvido: a chamada falha sem modificar registros.
- A store configurada por `OPSPILOT_DB` não está disponível ou inválida: o servidor não deve criar um comportamento de armazenamento alternativo silencioso.
- Uma solicitação de tool desconhecida: o servidor responde com erro MCP apropriado, sem encerrar a conexão saudável.
- O cliente desconecta durante a sessão: o servidor encerra o transporte e fecha a store de forma segura.
- Requests sequenciais na mesma sessão compartilham a persistência configurada, sem criar uma store nova por chamada.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer um servidor MCP chamado `opspilot` que aceite conexões por transporte stdio.
- **FR-002**: O sistema MUST disponibilizar as tools `list_alerts`, `open_incident` e `resolve_incident`; esta versão não deve anunciar outras tools.
- **FR-003**: O sistema MUST fornecer um comando npm dedicado para iniciar o servidor MCP.
- **FR-004**: `list_alerts` MUST aceitar os mesmos argumentos, padrão de status, validações e resultado funcional da tool existente.
- **FR-005**: `open_incident` MUST aceitar os mesmos argumentos e validações da tool existente e criar o incidente por meio dos serviços e store operacionais existentes.
- **FR-006**: `resolve_incident` MUST aceitar os mesmos argumentos e validações da tool existente, incluindo o resumo opcional, e aplicar as mesmas regras de resolução.
- **FR-007**: Os schemas Zod atualmente usados pelas tools operacionais MUST permanecer a fonte única de validação das entradas MCP; alterações futuras nesses schemas devem refletir-se no MCP sem regras duplicadas.
- **FR-008**: O servidor MUST usar a persistência operacional ativa configurada pelo OpsPilot, respeitando `OPSPILOT_DB`, em vez de manter um armazenamento independente ou temporário.
- **FR-009**: Chamadas MCP bem-sucedidas MUST retornar conteúdo legível e dados suficientes para identificar o resultado da operação; falhas MUST ser reportadas como erros da chamada sem converter rejeições em sucesso aparente.
- **FR-010**: Falhas de validação e regras de domínio MUST preservar a semântica existente e impedir mutações indevidas.
- **FR-011**: stdout MUST ser reservado exclusivamente às mensagens do protocolo MCP durante inicialização, operação e encerramento.
- **FR-012**: Diagnósticos do servidor MUST ser enviados a stderr; nenhum `console.log` ou saída livre equivalente pode ser usado no processo MCP.
- **FR-013**: O servidor MUST encerrar a conexão e liberar recursos da store em encerramento normal, desconexão ou falha fatal.
- **FR-014**: O sistema MUST incluir testes que iniciem ou conectem ao servidor e validem handshake, identificação e lista exata das três tools.
- **FR-015**: Testes de invocação MUST cobrir argumentos válidos e inválidos para as três tools, sem depender de provedor de modelo ou rede externa.
- **FR-016**: O servidor MUST suportar configuração local necessária para abrir a mesma store operacional usada pela aplicação, sem expor valores de variáveis ou segredos em logs.

### Key Entities *(include if feature involves data)*

- **Tool MCP**: ação anunciada ao cliente, com nome, descrição e schema dos parâmetros correspondente a uma tool operacional já existente.
- **OperationsStore**: persistência operacional usada pelo OpsPilot para alertas e incidentes; os resultados MCP devem refletir as mesmas operações e dados.
- **Chamada de tool**: solicitação do cliente para executar uma tool, composta pelos argumentos validados e pelo resultado ou erro correspondente.
- **Sessão stdio**: conexão de protocolo entre um cliente MCP e o processo do servidor, com stdout reservado ao protocolo e stderr para diagnóstico.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Um cliente de teste completa handshake e descoberta de tools em uma execução local sem chamadas a modelos ou APIs externas.
- **SC-002**: A lista anunciada contém exatamente as três tools requeridas, sem tools ausentes ou adicionais.
- **SC-003**: Em testes determinísticos, todas as chamadas válidas de consulta/criação/resolução produzem os resultados esperados e refletem na store configurada.
- **SC-004**: 100% dos casos de parâmetros inválidos cobertos pelos testes são rejeitados sem mutação operacional indevida.
- **SC-005**: 100% das invocações MCP e da composição existente compartilham as regras dos mesmos schemas Zod, sem divergência observável nos argumentos aceitos.
- **SC-006**: O handshake e a descoberta funcionam mesmo com stdout verificado como fluxo exclusivamente protocolar, sem linhas de log ou mensagens livres.
- **SC-007**: Falhas de inicialização produzem código de saída não zero e diagnóstico em stderr, sem texto de diagnóstico em stdout.
- **SC-008**: Encerrar a sessão libera a store e não deixa o processo do servidor ativo.

## Assumptions

- O termo `OPSStore` refere-se à interface existente `OperationsStore` e à persistência ativa do OpsPilot; no processo MCP, a store é aberta com a mesma configuração de banco da aplicação.
- A implementação prevista ficará em `src/mcp/server.ts` e utilizará o SDK oficial TypeScript MCP; o plano seleciona a linha estável v2 (`@modelcontextprotocol/server` e, para testes, `@modelcontextprotocol/client`), substituta do pacote monolítico v1 `@modelcontextprotocol/sdk`.
- O comando npm será registrado como script `mcp`; quando necessário, carregará a configuração local antes de executar o servidor, sem imprimir valores sensíveis.
- O conjunto de tools é intencionalmente limitado a `list_alerts`, `open_incident` e `resolve_incident`, ainda que outras tools existam no agente.
- Testes de integração podem usar uma store SQLite em memória ou arquivo temporário isolado, preservando a semântica da store sem alterar os dados locais de desenvolvimento.
- O cliente MCP e as dependências do SDK podem ser usados nos testes locais; não são necessárias credenciais OpenRouter nem chamadas de rede externa.