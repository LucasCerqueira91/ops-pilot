# Quickstart: Camada Reflection

## Pré-requisitos

- Node.js 22 LTS
- Dependências instaladas com `npm install`
- Arquivo `.env` opcional com `OPENROUTER_API_KEY` e `OPENROUTER_MODEL`

## Executar ReAct com reflexão

```powershell
npm run arena -- --strategies reflect:react "Analise os alertas firing e informe quais exigem incidente"
```

## Executar Plan-and-Execute com reflexão

```powershell
npm run arena -- --strategies reflect:plan-and-execute "Abra incidentes medium para checkout, billing e inventory nessa ordem e resolva o primeiro"
```

## Configurar o número de reflexões

Durante a implementação, `maxReflections` poderá ser recebido pela API:

```ts
withReflection(strategy, { maxReflections: 2 })
```

- `0`: nenhuma regeneração; apenas crítica da resposta base
- `1`: uma regeneração possível
- `2`: padrão; até duas regenerações possíveis

## Testes

```powershell
npm run test
npm run typecheck
```

Os testes de Reflection devem usar fake models e stores isolados, sem credenciais ou rede.

## Validação live

Somente execute a Arena live quando `OPENROUTER_API_KEY` e `OPENROUTER_MODEL` estiverem configuradas:

```powershell
npm run arena -- --strategies reflect:plan-and-execute "Verifique alertas firing"
```

Não registre a API key no trace, na especificação, nos commits ou no terminal compartilhado.
