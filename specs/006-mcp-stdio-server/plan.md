# Implementation Plan: Servidor MCP stdio do OpsPilot

**Branch**: `006-mcp-stdio-server` | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification at `specs/006-mcp-stdio-server/spec.md`.

## Summary

Adicionar um adaptador de protocolo MCP stdio que exponha exclusivamente `list_alerts`, `open_incident` e `resolve_incident`. O adaptador usará o SDK TypeScript oficial, registrará os mesmos schemas Zod exportados por `src/agents/tool.ts`, delegará execução às tools existentes e abrirá uma única `SqliteOpsStore` com a configuração operacional atual. O ciclo de vida fecha a store ao encerrar o processo; stdout permanece sob controle do transporte.

## Technical Context

**Language/Version**: TypeScript ESM strict; Node.js `>=22.13.0`.

**Primary Dependencies**: SDK oficial TypeScript MCP v2 (`@modelcontextprotocol/server`; `@modelcontextprotocol/client` para testes), Zod 4 já instalado, `tsx` já instalado.

**Storage**: SQLite via `SqliteOpsStore` / `OperationsStore`; caminho `OPSPILOT_DB` com fallback `./data/opspilot.db`; `:memory:` suportado em testes.

**Testing**: `node:test` via `tsx`; testes MCP de ponta a ponta com cliente stdio oficial, processo filho e banco SQLite temporário; `npm run typecheck`.

**Target Platform**: Node.js em Windows, Linux e macOS; hosts MCP locais que iniciam processo stdio.

**Project Type**: Serviço local/CLI TypeScript integrado ao monólito existente.

**Performance Goals**: Inicialização, handshake e descoberta local sem chamadas de modelo nem rede; nenhuma meta de throughput adicional.

**Constraints**: Apenas três tools; schemas existentes são a fonte única; protocolo exclusivamente no stdout; diagnóstico somente no stderr; sem store alternativa silenciosa; sem segredos em logs; fechar recursos no encerramento.

**Scale/Scope**: Um processo por conexão MCP, uma store SQLite por processo e três tools operacionais existentes; sem alterações de domínio ou de schema de banco.

## Constitution Check

*GATE: verificado antes da pesquisa e novamente após o design.*

- **Camadas explícitas**: PASS. `src/mcp/server.ts` será um adaptador de borda que consome tools/services existentes; não altera store nem introduz dependência de volta para HTTP/agente.
- **Validação na fronteira**: PASS. O SDK recebe os schemas Zod já exportados e valida os argumentos antes da delegação; não haverá esquema paralelo.
- **Erros de domínio**: PASS. Erros da tool serão convertidos em resultado MCP marcado como falha, sem conteúdo sensível nem sucesso aparente; regras de domínio permanecem em services/store.
- **Test-first**: PASS. Cobertura de handshake, identidade, nomes exatos, validação e efeitos da store será adicionada com `node:test`.
- **Sem secrets**: PASS. O script utiliza `--env-file-if-exists=.env` do Node, sem leitura manual nem log de valores. stdout reservado ao protocolo e diagnóstico via stderr.
- **SQLite ativo**: PASS. A composição abre uma instância de `SqliteOpsStore`; não duplica acesso SQL nem usa adapter histórico.
- **Fluxo Spec Kit**: PASS. Esta fase entrega plano/design e termina antes de `speckit.tasks`; implementação só após revisão/aprovação humana.

**Post-design gate**: PASS. Nenhuma violação constitucional ou exceção de complexidade identificada.

## Design Decisions

1. Usar a linha estável atual v2 do SDK oficial, publicada nos pacotes separados `@modelcontextprotocol/server` e `@modelcontextprotocol/client`. A documentação oficial identifica v2 como linha estável e substituta do pacote monolítico v1; Zod 4 é suportado via Standard Schema.
2. Separar construção e execução do servidor para permitir testes com transporte stdio real sem depender de modelo/rede. A composição de produção abre uma única `SqliteOpsStore` e usa `createOpsTools(store)`.
3. Registrar individualmente as três tools desejadas com seus schemas e descrições existentes. Não registrar o objeto completo de `createOpsTools`, pois ele contém tools fora do escopo.
4. Em handlers MCP, invocar as instâncias existentes (`tool.invoke`) para preservar comportamento e validação. Erros são capturados no adaptador e retornados no formato de falha MCP (`isError: true`); detalhes internos são sanitizados.
5. Criar testes de processo com cliente stdio SDK e banco temporário, verificando handshake, resposta exata da descoberta, invocações e encerramento. Verificar stdout/stderr separadamente em inicialização/falha.
6. Adicionar script `mcp` com o carregamento nativo opcional do `.env`, seguindo `dev` e sem introduzir loader de ambiente.

## Project Structure

### Documentation (this feature)

```text
specs/006-mcp-stdio-server/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── mcp-stdio.md
└── tasks.md                 # fase speckit.tasks; ainda não criado
```

### Source Code (repository root)

```text
src/
├── mcp/
│   ├── server.ts            # composição MCP stdio e ciclo de vida
│   └── server.test.ts       # testes de protocolo, ferramentas e lifecycle
├── agents/
│   └── tool.ts              # fonte existente de schemas, descrições e handlers
└── store/
    └── sqlite-ops-store.ts  # store SQLite operacional existente
package.json                # dependência SDK e script npm mcp
package-lock.json           # lockfile das dependências
```

**Structure Decision**: Manter o adaptador MCP sob `src/mcp/`, junto ao serviço Node existente. Os testes seguem a convenção do projeto, co-localizados como `*.test.ts`; contratos de transporte ficam na pasta da feature.

## Complexity Tracking

Não há violações ou novas camadas de persistência a justificar.
