# Quickstart: validar o servidor MCP stdio

## Pré-requisitos

- Node.js `>=22.13.0` e npm.
- Dependências do projeto instaladas após a aprovação da fase de planejamento.
- Para execução local, o servidor usa `OPSPILOT_DB` ou `./data/opspilot.db`; use um caminho temporário para evitar alterações no banco local.

## Instalar/atualizar dependências

Na fase de implementação, adicionar os pacotes oficiais `@modelcontextprotocol/server` e, como dependência de desenvolvimento para testes, `@modelcontextprotocol/client`; atualizar `package-lock.json`. O projeto já possui Zod 4 e `tsx`.

## Validar

1. Executar `npm run typecheck`; esperado: TypeScript termina sem erros.
2. Executar `npm run test`; esperado: todos os testes existentes e os novos testes MCP passam.
3. Executar o script `npm run mcp` com ambiente de banco isolado; esperado: processo aguarda conexão MCP em stdio, sem banner em stdout.
4. Conectar um cliente MCP stdio e enviar handshake; esperado: servidor identificado como `opspilot`.
5. Solicitar `tools/list`; esperado: exatamente `list_alerts`, `open_incident`, `resolve_incident`, com descrições e schemas existentes.
6. Invocar `list_alerts` sem argumentos e com um status válido; esperado: resultado reflete alertas na store configurada.
7. Invocar `open_incident` para serviço existente e confirmar estado `open`; em seguida, invocar `resolve_incident` e confirmar estado `resolved`.
8. Repetir chamadas com enum/argumentos inválidos, serviço desconhecido, ID inexistente e incidente já resolvido; esperado: resposta de erro MCP, sem mutação indevida.
9. Encerrar o cliente; esperado: processo finaliza, fecha a store e não emite texto livre em stdout. Falha de inicialização deve retornar código não zero com diagnóstico somente em stderr.

Os nomes de ferramentas, campos, validação, persistência e semântica de erros estão detalhados em [contrato MCP stdio](contracts/mcp-stdio.md) e [modelo de dados](data-model.md).
