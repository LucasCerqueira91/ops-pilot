# Research: Persistência com SQLite

## R1 - API nativa

**Decision**: Usar `node:sqlite` com `DatabaseSync`.

**Rationale**: Elimina dependência externa e permite `:memory:` sem servidor.
O módulo nativo é compatível com Node.js moderno e suporta prepared statements.

**Alternatives considered**:
- better-sqlite3: rejeitado por exigir dependência adicional.
- Sequelize + MySQL: rejeitado para persistência ativa por nova constituição.
- JSON: rejeitado como persistência ativa por falta de constraints e transações reais.

## R2 - Configuração de caminho

**Decision**: Ler `OPSPILOT_DB` ou usar `./data/opspilot.db`; criar diretório
para caminhos de arquivo e manter `:memory:` isolado.

**Rationale**: Tornar a configuração explícita e manter testes sem escrever em
arquivos locais.

## R3 - Prepared statements

**Decision**: Preparar statements no construtor ou cache local e passar filtros
como parâmetros de `.prepare(...).all(...)` / `.run(...)`.

**Rationale**: Evita SQL dinâmico e reduz inconsistências de filtros.

## R4 - Modelo de timestamps

**Decision**: Persistir timestamps como texto ISO 8601; converter em `Date` ao
mapear para o domínio.

**Rationale**: Preserva precisão, interoperabilidade e compatibilidade com os
tipos Zod existentes.

## R5 - Runbooks

**Decision**: Modelar runbooks por `service_id` com chave primária composta ou
um identificador estável. O seed inicial deve referenciar serviços existentes.

**Rationale**: Evita runbooks órfãos e permite consulta direta por serviço.

**Resolvida na spec**: reconciliar aliases:

- `payment-api`: runbooks `checkout` e `payments`
- `auth-service`: runbook `auth`

Os três nomes podem ser slugs de runbook, não necessariamente IDs de service.

## R6 - Incident summary

**Decision**: Adicionar `summary` ao domínio e ao schema Zod.

**Rationale**: Permite registrar o resultado da resolução sem perder o estado
legível. Incidentes abertos devem manter `summary=null`.

## R7 - Compatibilidade do bench

**Decision**: Manter `MemoryOperationsStore` como store do bench e dos cenários
determinísticos.

**Rationale**: O bench não deve alterar o banco real e permanece offline.

## R8 - Migração histórica

**Decision**: Não remover JSON/Sequelize imediatamente; desativar sua composição
por padrão e preservar como adapter histórico até migração concluída.

**Rationale**: Reduz risco e permite comparar comportamentos durante a transição.
