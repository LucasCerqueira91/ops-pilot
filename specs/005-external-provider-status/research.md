# Research: Status de Provedores Externos

**Feature**: `005-external-provider-status`  
**Date**: 2026-12-20

## Contexto do repositório

- `src/agents/tool.ts` já concentra schemas Zod e o factory `createOpsTools`; a tool pública será adicionada ali para manter o contrato compartilhado.
- `src/agents/react.ts` constrói o conjunto de tools por `createOpsTools` e valida os nomes de ações e observações ao converter mensagens em trace. A nova tool exige atualizar essa lista.
- `src/agents/plan-and-execute.ts` tem schema discriminado para execução, prompts próprios e dispatch explícito de cada tool; todos esses pontos precisam conhecer `check_provider_status`.
- Os testes são executados com `node:test` via `tsx`; `npm run test` encontra testes em `src/**/*.test.ts`.
- O projeto declara Node.js `>=22.13.0`, portanto `fetch` global e `AbortSignal.timeout` podem ser usados sem dependência de cliente HTTP.

## Decisões pesquisadas

### Transporte

**Decisão**: usar `globalThis.fetch` por padrão e uma função de fetch injetável no factory de tools/estratégias para testes.  
**Motivo**: elimina dependência adicional e permite controlar respostas, rejeições, sinais e contagem de chamadas sem rede real.  
**Alternativas rejeitadas**: cliente HTTP externo (desnecessário para dois GETs simples); monkey-patch global nos testes (risco de interferência e restauração frágil).

### Endpoints e entrada

**Decisão**: aceitar apenas o enum de provedores `github | cloudflare` e mapear internamente para os dois endpoints Statuspage API v2 fixos definidos na spec.  
**Motivo**: mantém o contrato pequeno e impede entrada de URL arbitrária. O valor default é `github`.  
**Alternativa rejeitada**: aceitar uma URL como argumento, que ampliaria superfície e ultrapassaria o caso de uso.

### Validação do payload

**Decisão**: validar com Zod a estrutura `status.indicator` e `status.description`, exigindo strings não vazias, e permitir propriedades extras no payload da Statuspage.  
**Motivo**: apenas esses campos são necessários; tolerar propriedades adicionais mantém compatibilidade e não as expõe no resultado.  
**Alternativa rejeitada**: schema estrito para o JSON completo, que poderia falhar por mudanças não relacionadas da API pública.

### Retry e timeout

**Decisão**: limitar a duas tentativas totais. Criar um `AbortSignal.timeout(5000)` novo por tentativa e repetir apenas timeout, erro de transporte/rede ou HTTP 5xx. HTTP 4xx, outros status não-OK fora de 5xx e payload inválido encerram imediatamente.  
**Motivo**: cumpre a spec com limite claro e evita repetição de entradas inválidas ou erros não transitórios. A validação do corpo ocorre fora do trecho que classifica erros de transporte para que falhas Zod/JSON não entrem no retry.

### Erros e trace

**Decisão**: devolver mensagens estáveis por categoria na saída final da tool; não incluir exceção original, stack, headers ou corpo da resposta. O sucesso contém somente indicador e descrição.  
**Motivo**: a saída da tool é inserida diretamente como observação nos traces ReAct e Plan-and-Execute e deve ser compacta e segura. Falhas esperadas externas são resultados operacionais, não exceções técnicas para o usuário.

### Integração

**Decisão**: manter a tool no mesmo factory e atualizar os registros explícitos no ReAct e Plan-and-Execute, incluindo prompts, schema de execução, despacho e validação de nomes no trace.  
**Motivo**: são pontos necessários para que a tool esteja realmente disponível nas duas estratégias e para evitar tool-call não reconhecido. Nenhuma entidade de domínio/store será adicionada porque a consulta não altera estado.

## Riscos e mitigação

- **Mudança futura no formato Statuspage**: validar apenas campos requeridos; falhar com mensagem segura de payload inválido, sem retry nem exposição de JSON.
- **Classificação de timeout/rede**: manter classificação restrita aos erros do fetch/AbortSignal e testar as categorias por fake; não usar mensagem de erro arbitrária no retorno.
- **Teste de timeout sem relógio real**: usar fetch fake que rejeita como timeout para validar retry e sinal. Não aguardar cinco segundos em suíte unitária.
- **Drift entre strategies e ferramentas**: testes de integração garantem que ReAct registra nome e observação, e Plan-and-Execute valida e despacha o novo tipo.

## Resultado

Não há pesquisa externa pendente nem dependência técnica adicional. As decisões são compatíveis com a spec e com a Constituição OpsPilot 2.2.0. O plano pode seguir para revisão antes de decompor tarefas.
