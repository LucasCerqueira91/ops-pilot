# Research: Camada Reflection

## R1 - Modelo de criticismo

**Decision**: Usar `ChatOpenAI.withStructuredOutput()` com o mesmo modelo criado por `createModel()`.

**Rationale**: Mantém a configuração centralizada e evita chamadas diretas à API OpenAI. Zod valida o formato antes de usar `approved` e `feedback`.

**Alternatives considered**:
- Parser JSON manual: rejeitado por validação frágil e duplicação de regras.
- LangGraph crítico separado: desnecessário, pois não precisa de ferramentas nem estado operacional.

## R2 - Compatibilidade do trace

**Decision**: Preservar o contrato atual `{ type: "critique", summary }` e especializar o mesmo tipo com `approved` e `feedback` opcionais ou uma variante compatível.

**Rationale**: Plan-and-Execute já gera críticas de replanning. Reflection precisa distinguir aprovação/reprovação sem quebrar testes ou formatadores existentes.

**Alternatives considered**:
- Novo tipo `reflection`: rejeitado porque a especificação exige eventos `critique`.
- Remover `summary`: rejeitado por incompatibilidade com os traces atuais.

## R3 - Regeneração da resposta

**Decision**: Usar uma chamada simples ao modelo com pedido, resposta anterior, feedback e observações de trace. Não vincularemos ferramentas.

**Rationale**: Reflection não deve executar ações novas nem alterar o estado operacional. A estratégia base permanece responsável por todas as ferramentas.

**Alternatives considered**:
- Reexecutar a estratégia base: rejeitado por duplicar ações operacionais.
- Reexecutar apenas ferramentas: rejeitado por não garantir regeneração da resposta final.

## R4 - Limite de reflexões

**Decision**: `maxReflections` inteiro não negativo, padrão `2`, contando apenas regenerações. Uma execução sem limite aprova ou reprova a resposta inicial e então pode regenerar até duas vezes.

**Rationale**: Representa explicitamente o limite pedido e evita ambiguidade entre avaliação e regeneração.

**Alternatives considered**:
- Contar a resposta inicial no limite: rejeitado porque o máximo ficaria implícito e diferente da leitura da especificação.
- Permitir decimal: rejeitado pela necessidade de validação Zod e orçamento determinístico.

## R5 - Métricas

**Decision**: Somar `llCalls` da base, uma chamada por crítica e uma por regeneração. Medir o tempo total desde o início do wrapper.

**Rationale**: O contrato já possui `llCalls` e `latencyMs`; usar soma simples torna os resultados comparáveis.

## R6 - Testes

**Decision**: Testar com uma estratégia base fake, critic/regenerator fake ou modelFactory fake e sem rede.

**Rationale**: Permite estados aprovados/reprovados previsíveis, limites exatos e contagem de métricas determinística.

## R7 - Seleção da CLI

**Decision**: Estender o schema de nomes para aceitar `reflect:react` e `reflect:plan-and-execute`, mantendo os nomes diretos como equivalentes sem reflexão.

**Rationale**: Preserva compatibilidade e adiciona as variantes sem criar duas implementações das estratégias base.

## Unresolved Items

- Nenhuma decisão externa pendente.
- Live validation depende apenas da presença das credenciais OpenRouter.
