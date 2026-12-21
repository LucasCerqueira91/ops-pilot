# Contrato: MCP stdio do OpsPilot

## Inicialização e transporte

- **Identidade MCP**: `opspilot`.
- **Transporte**: stdio local gerenciado pelo processo hospedeiro.
- **Comando**: script npm `mcp` (adicionado na implementação); carrega `.env` opcionalmente pelo suporte nativo `--env-file-if-exists` do Node.
- **stdout**: reservado exclusivamente a mensagens MCP/JSON-RPC; não emitir banner, logs ou diagnósticos.
- **stderr**: diagnóstico de inicialização e operação, sem valores de segredos ou conteúdo de variáveis de ambiente.
- **Falha fatal de inicialização**: diagnóstico sanitizado em stderr, encerramento com código não zero e nenhum texto de diagnóstico em stdout.
- **Encerramento**: fechar transporte e a store SQLite uma única vez; processo não deve permanecer ativo depois da desconexão/encerramento.

## Descoberta

`tools/list` anuncia exatamente estes nomes (sem tools adicionais):

| Nome | Descrição | Entrada |
|---|---|---|
| `list_alerts` | Descrição operacional existente da tool | Schema `ListAlertsInputSchema` existente |
| `open_incident` | Descrição operacional existente da tool | Schema `OpenIncidentInputSchema` existente |
| `resolve_incident` | Descrição operacional existente da tool | Schema `ResolveIncidentInputSchema` existente |

Os schemas e descrições são importados/reusados das tools expostas por `createOpsTools`; a lista acima restringe o registro MCP, não altera o conjunto de tools do agente.

## Chamadas

### `list_alerts`

- Entrada: `{ "status"?: "firing" | "resolved" | "all" }`.
- Padrão: `firing`.
- Campos extras e enum inválido são rejeitados pelo schema estrito.
- Sucesso: texto legível com contagem e alertas retornados pela store.
- Efeito: somente leitura.

### `open_incident`

- Entrada: `{ "title": string, "service": string, "severity": "low" | "medium" | "high" | "critical" }`.
- Strings são trimmed e devem ser não vazias; campos extras são rejeitados.
- `service` deve corresponder a serviço existente.
- Sucesso: JSON serializado do incidente criado com estado `open`.
- Erro: rejeitar dados inválidos/serviço ausente; não criar registro em falha.

### `resolve_incident`

- Entrada: `{ "id": string, "summary"?: string }`.
- Strings são trimmed e devem ser não vazias quando fornecidas; campos extras são rejeitados.
- `id` deve identificar incidente em estado `open`.
- Sucesso: JSON serializado do incidente atualizado para `resolved`.
- Erro: rejeitar ID inexistente ou incidente já resolvido; não produzir uma segunda mutação.

## Semântica de erros

- Rejeições de validação são reportadas como falhas da chamada pelo SDK, antes da execução do handler quando possível.
- Falhas de domínio/execução são retornadas como conteúdo textual MCP com `isError: true`.
- Mensagens devem ser úteis ao operador, sem stack traces, SQL, segredos ou informação privada do processo.
- Falha de tool não encerra uma sessão stdio saudável.

## Persistência

- O processo abre uma única `SqliteOpsStore` conforme a configuração operacional (`OPSPILOT_DB`, com fallback atual).
- Chamadas da mesma sessão usam a mesma store; não há store temporária alternativa na inicialização de produção.
- Testes usam banco SQLite isolado/temporário, não o banco de desenvolvimento.
