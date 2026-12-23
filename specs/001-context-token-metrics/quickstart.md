# Quickstart: Context Token Metrics

## Pré-requisitos

- Node.js 22 LTS.
- Dependências instaladas com `npm install`.
- API iniciada com `npm run dev`.
- Variáveis OpenRouter configuradas no ambiente da execução.

## Testes

```powershell
npm run test
npm run typecheck
```

## Validar `/chat`

```powershell
curl.exe -X POST http://localhost:3000/chat `
  -H "content-type: application/json" `
  -d '{\"message\":\"liste os alertas firing agora\",\"userId\":\"u-plantao\"}'
```

Verifique em `metrics`:

- `promptTokens`: inteiro não negativo.
- `promptTokenUsage.source`: `real` ou `estimated`.
- `contextBreakdown`: `system`, `history`, `currentRequest` e `operational`, todos não negativos.

O campo `promptTokens` deve ser igual a `promptTokenUsage.value`.

## Validar conversa longa

```bash
BASE_URL=http://localhost:3000 scripts/conversa-longa.sh
```

Cada turno deve imprimir `promptTokens` e indicar se o valor é real ou estimado.
