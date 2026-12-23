# Quickstart: Conversation History Pruning

## Pré-requisitos

- Node.js 22 LTS e dependências instaladas.
- O teste usa store SQLite `:memory:` ou fake store e um fake summarizer; nenhuma chave do provider nem conexão externa é necessária.

## Executar validação

```powershell
npm run test
npm run typecheck
```

## Cenários a verificar

1. Com até 15 mensagens já persistidas, faça novas requisições: o fake summarizer não deve ser chamado, pois menos de oito mensagens estão fora da janela recente.
2. Quando 16 mensagens já estiverem persistidas (oito fora da janela das oito mais recentes), confirme uma chamada ao fake summarizer com o resumo anterior e o lote cronológico; confirme que a estratégia recebe as oito mensagens recentes separadamente.
3. Confirme que o resultado tem até 150 tokens estimados, foi persistido com o cursor final do lote e aparece no contexto da estratégia junto das últimas oito mensagens.
4. Repita uma requisição sem novo lote elegível: não deve haver nova chamada, alteração do resumo ou evento. Após a primeira persistência, confirme que o mesmo cursor não pode ser persistido uma segunda vez.
5. Faça o fake summarizer falhar: o chat continua, o cursor não avança e a próxima tentativa ainda recebe as mesmas mensagens.
6. Confirme que cada atualização persistida gera exatamente um evento conforme [summarize-event.schema.json](./contracts/summarize-event.schema.json).
