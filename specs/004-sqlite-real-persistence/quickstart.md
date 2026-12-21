# Quickstart: Persistência SQLite

## Configuração

Arquivo real padrão:

```powershell
$env:OPSPILOT_DB = './data/opspilot.db'
```

Banco em memória para testes:

```powershell
$env:OPSPILOT_DB = ':memory:'
```

Sem `OPSPILOT_DB`, o projeto usa `./data/opspilot.db`.
O arquivo e seu diretório são criados automaticamente, e os serviços, alertas e runbooks iniciais são inseridos sem apagar dados existentes.

## Servidor

```powershell
npm run dev
```

## Arena

```powershell
npm run arena -- --strategies react "Liste os incidentes abertos"
```

## Seed

```powershell
npm run seed
```

## Testes

```powershell
npm run test
npm run typecheck
```

## Smoke SQLite

Os testes da store criam instâncias `:memory:` isoladas, sem rede e sem criar um arquivo SQLite no workspace.
Validado também `npm run seed` com `OPSPILOT_DB` apontando para um caminho temporário aninhado: criou o diretório e reportou 5 serviços, 6 alertas e 0 incidentes; os temporários foram removidos após o teste.
Os smoke tests live de HTTP/Arena não foram executados porque dependem de chamadas externas ao OpenRouter; os testes de integração usam estratégias fake.

Para validar persistência real em arquivo:

```powershell
$env:OPSPILOT_DB = '.\data\opspilot.db'
npm run seed
npm run arena -- --strategies react "Liste os incidentes abertos"
```

Reabrir o mesmo banco e repetir a consulta deve preservar os incidentes.
Não remova o banco para executar o smoke test, pois isso apagaria os dados operacionais locais.

## Estrutura esperada

```text
src/store/sqlite-ops-store.ts
src/store/sqlite-ops-store.test.ts
src/agents/tool.ts
src/models/domain.ts
src/services/operations.ts
data/opspilot.db
```
