# Modelo de dados: servidor MCP stdio

O adaptador não introduz entidades persistidas nem altera o schema SQLite. Ele projeta entidades operacionais já existentes sobre o contrato de tools MCP.

## Entidades

### Tool MCP

- **Identidade**: nome estável, igual ao nome da tool operacional existente.
- **Descrição**: reutilizada da tool operacional para manter a mesma orientação de uso.
- **Entrada**: objeto validado pelo schema Zod exportado da tool existente.
- **Saída**: conteúdo MCP legível como texto; resultados JSON existentes permanecem serializados.
- **Erro**: falha marcada como erro MCP, sem alterar a store quando a validação ou regra de domínio falha.
- **Relação**: um adaptador MCP por tool operacional habilitada; exatamente três tools são registradas nesta versão.

### Operações expostas

| Tool | Schema de entrada existente | Efeito e retorno |
|---|---|---|
| `list_alerts` | `ListAlertsInputSchema`: `status` enum `firing`, `resolved`, `all`; padrão `firing`; objeto estrito | Consulta alertas da `OperationsStore`; retorna texto legível com quantidade e linhas de alerta. Não muta dados. |
| `open_incident` | `OpenIncidentInputSchema`: `title`, `service`, `severity` (`low`, `medium`, `high`, `critical`); strings não vazias após trim; objeto estrito | Cria incidente no serviço existente e retorna JSON serializado do incidente aberto. Serviço inexistente e dados inválidos são rejeitados. |
| `resolve_incident` | `ResolveIncidentInputSchema`: `id`, `summary` opcional; strings não vazias após trim; objeto estrito | Resolve incidente aberto e retorna JSON serializado atualizado. Incidente inexistente ou já resolvido falha sem nova mutação. |

### OperationsStore e SqliteOpsStore

- **Identidade**: uma instância por processo MCP.
- **Origem**: `SqliteOpsStore`, implementação operacional de `OperationsStore`.
- **Configuração**: `OPSPILOT_DB`; fallback `./data/opspilot.db`; `:memory:` somente em cenários de teste isolados.
- **Responsabilidade**: operações de alertas/incidentes permanecem em `OperationsService` e na store; camada MCP não executa SQL.
- **Ciclo de vida**: aberta na inicialização; compartilhada entre chamadas sequenciais; fechada ao encerrar transporte/processo.

### Sessão stdio

- **Canal de entrada**: stdin, mensagens MCP.
- **Canal de saída**: stdout, mensagens do protocolo MCP exclusivamente.
- **Canal de diagnóstico**: stderr.
- **Estado**: conectado ou encerrado; ao encerrar, transporte e store são liberados.

## Invariantes

1. O conjunto anunciado contém exatamente `list_alerts`, `open_incident`, `resolve_incident`.
2. Os schemas operacionais existentes são a fonte única das regras de validação; não se definem schemas MCP paralelos.
3. Cada chamada usa a store criada na inicialização do processo e respeita a configuração operacional.
4. Falhas de chamada não aparentam sucesso e não causam mutação quando a validação ou regra de domínio impede a operação.
5. Logs e erros de inicialização nunca são escritos em stdout.
