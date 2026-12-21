# Pesquisa: servidor MCP stdio

**Feature**: `006-mcp-stdio-server`  
**Data**: 2026-12-20

## Decisões

### SDK MCP TypeScript

- **Decisão**: Usar a linha estável v2 do SDK oficial, nos pacotes `@modelcontextprotocol/server` e `@modelcontextprotocol/client` (dependência de desenvolvimento para testes).
- **Rationale**: O README oficial do SDK identifica v2 como linha estável, substituta do pacote monolítico v1; o pacote server documenta suporte a Zod v4/Standard Schema e ferramentas com `registerTool`. A linha v2 fornece cliente oficial para testes interoperáveis.
- **Alternativas consideradas**: `@modelcontextprotocol/sdk` v1, que continua recebendo manutenção de segurança/correções segundo o repositório, mas é a geração anterior; implementar protocolo manualmente, rejeitado por duplicar protocolo e validação.
- **Fonte**: README oficial e início rápido do [SDK MCP TypeScript](https://github.com/modelcontextprotocol/typescript-sdk), consultados em 2026-12-20. O pacote v2 documenta `McpServer`, `registerTool` e serviço stdio; sua documentação alerta que stdout é reservado ao protocolo e recomenda logs no stderr.

### Integração e descoberta das tools

- **Decisão**: Criar uma composição MCP que instancia `createOpsTools(store)` e registra individualmente apenas `list_alerts`, `open_incident` e `resolve_incident`, reusando nome, descrição e schema das tools LangChain existentes.
- **Rationale**: `createOpsTools` também inclui ferramentas fora do escopo MCP; registrá-las indiscriminadamente violaria a lista exata. Reuso das mesmas instâncias mantém a lógica de negócio e schemas concentrados em `src/agents/tool.ts`.
- **Alternativas consideradas**: Recriar schema e handlers no módulo MCP, rejeitado por causar divergência; registrar todas as ferramentas existentes, rejeitado pelo requisito de exposição restrita.

### Validação e retorno de falhas

- **Decisão**: Fornecer os schemas Zod existentes ao SDK e delegar à instância da tool existente por `invoke`. Converter exceções capturadas em retorno de tool MCP com `isError: true` e texto seguro.
- **Rationale**: O SDK deriva o schema de entrada e rejeita argumentos inválidos; `invoke` mantém a validação e a execução existentes. O retorno MCP marcado como erro impede que falhas de domínio aparentem sucesso.
- **Alternativas consideradas**: Converter falhas para strings de sucesso, rejeitado por semântica enganosa; publicar erros internos integralmente, rejeitado por risco de revelar detalhes de implementação.

### Store e ciclo de vida

- **Decisão**: Abrir uma única `SqliteOpsStore` no processo usando a configuração operacional atual (`OPSPILOT_DB` ou fallback já implementado), compartilhar essa instância entre chamadas e fechá-la ao encerrar transporte/processo.
- **Rationale**: A store implementa `OperationsStore`, suporta inicialização/seed idempotentes e `close()`. O adaptador MCP não precisa de uma store ou regra de persistência nova.
- **Alternativas consideradas**: Store em memória no processo de produção, rejeitado por não respeitar persistência operacional; abrir a store por chamada, rejeitado por custo, problemas de ciclo de vida e semântica diferente entre requisições.

### Testes stdio

- **Decisão**: Testar processo MCP com o cliente e transporte stdio oficiais, banco SQLite em arquivo temporário isolado e `node:test`. Para saída, coletar stdout e stderr do processo em separado.
- **Rationale**: Exercitar o handshake, a descoberta e o protocolo real valida composição e transporte juntos; SQLite temporário demonstra persistência compartilhada sem dados locais.
- **Alternativas consideradas**: Testar só handlers com chamada direta, rejeitado como prova suficiente de handshake; mock de transporte, rejeitado por não verificar integridade de stdout.

## Contexto do repositório

- `src/agents/tool.ts` exporta `ListAlertsInputSchema`, `OpenIncidentInputSchema`, `ResolveIncidentInputSchema` e `createOpsTools`.
- As ferramentas operacionais existentes usam `OperationsService` e devolvem texto/JSON já formatado.
- `SqliteOpsStore` lê `OPSPILOT_DB` e o fallback `./data/opspilot.db`; aceita `:memory:` e expõe `close()`.
- `package.json` define Node `>=22.13.0`, ESM, Zod 4, `tsx`, `npm run test` e `npm run typecheck`; não há pacote MCP no lockfile.
- `.specify/extensions.yml` não existe; nenhum hook pre-plan/post-plan está registrado.

## Riscos e mitigação

- **Mudança de geração SDK**: A spec mencionava o nome de pacote da linha v1. O desenho escolhe v2 por ser a linha estável atual; manter importações e dependências explicitamente documentadas e travadas pelo lockfile. A spec será alinhada a essa decisão técnica.
- **Protocol stdout**: Evitar qualquer `console.log` e saída de startup no processo MCP; todos os diagnósticos devem ir para `console.error`/stderr. O teste de processo detectará bytes ou texto não protocolar no stdout.
- **Encerramento da store**: Centralizar fechamento em um finalizador idempotente ligado ao fechamento do transporte e aos sinais de término, evitando fechamento duplicado e processo órfão.
- **Duplicação aparente de validação**: Embora o SDK e `tool.invoke` possam validar no limite MCP e na tool, ambos usam o mesmo objeto de schema exportado, portanto não há fontes divergentes de regras.
