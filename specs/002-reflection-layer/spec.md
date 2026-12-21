# Feature Specification: Camada Reflection

**Feature Branch**: `002-reflection-layer`

**Created**: 2026-12-07

**Status**: Draft

**Input**: User description: "Camada Reflection: withReflection(strategy, opts) decora qualquer ReasoningStrategy: executa a estratégia base; um crítico — usando o mesmo modelo — avalia a resposta contra as observações do TraceEvent; se reprovar, regenera com o feedback no contexto; para em approved ou maxReflections (default 2). Evento critique no TraceEvent; métricas somam as chamadas ao modelo. Arena: reflect:plan-and-execute"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Revisar automaticamente uma estratégia (Priority: P1)

Como pessoa desenvolvedora ou operadora da arena, quero aplicar uma etapa de
revisão a qualquer estratégia de raciocínio para obter uma resposta validada
pelas evidências produzidas durante a execução.

**Why this priority**: A reflexão melhora a confiabilidade da resposta sem
substituir ReAct ou Plan-and-Execute e pode ser aplicada a qualquer estratégia
existente ou futura.

**Independent Test**: Executar uma estratégia base com um crítico determinístico
que aprova ou reprova a resposta e verificar que o decorator termina, adiciona
os eventos adequados e combina as métricas.

**Acceptance Scenarios**:

1. **Given** uma estratégia base e uma entrada válida, **When** `withReflection`
   executa a estratégia decorada, **Then** a estratégia base é executada antes
   da avaliação crítica.
2. **Given** uma resposta base considerada adequada pelo crítico, **When** a
   primeira avaliação termina, **Then** o crítico registra uma avaliação
   aprovada e nenhuma regeneração é solicitada.
3. **Given** uma resposta base considerada inadequada pelo crítico, **When** a
   crítica contém feedback, **Then** o sistema solicita uma nova resposta usando
   esse feedback e mantém as observações da execução base como contexto.
4. **Given** uma resposta regenerada aprovada ou o limite de reflexões atingido,
   **When** a execução decorada termina, **Then** o resultado retorna a resposta
   final, o trace ampliado e as métricas acumuladas.

---

### User Story 2 - Selecionar reflexão na arena (Priority: P1)

Como pessoa operadora da arena, quero selecionar `reflect:plan-and-execute`
pela CLI para executar Plan-and-Execute com revisão automática.

**Why this priority**: O usuário precisa acessar a capacidade de reflexão sem
alterar o comportamento das estratégias base já disponíveis.

**Independent Test**: Executar `--strategies reflect:plan-and-execute` com
models falsos e confirmar que Plan-and-Execute é decorada e que o nome exibido
na arena identifica a variante reflexiva.

**Acceptance Scenarios**:

1. **Given** a seleção `reflect:plan-and-execute`, **When** a arena interpreta
   os argumentos, **Then** ela cria a estratégia base Plan-and-Execute e a
   decora com reflexão.
2. **Given** a seleção `reflect:react`, `When` a arena interpreta os argumentos,
   `Then` ela cria ReAct e aplica o mesmo decorator de reflexão.
3. **Given** um nome de reflexão inválido ou malformado, **When** a arena recebe
   `--strategies`, `Then` ela rejeita a seleção com uma mensagem compreensível.

---

### User Story 3 - Observar o processo de reflexão (Priority: P2)

Como pessoa operadora, quero ver no trace que uma resposta foi criticada e
identificar o resultado da revisão sem expor raciocínio oculto do modelo.

**Why this priority**: A revisão precisa ser verificável e segura para
diagnóstico operacional.

**Independent Test**: Executar uma crítica aprovada e uma reprovada e comparar
os eventos `critique` gerados com um formato fixo e sanitizado.

**Acceptance Scenarios**:

1. **Given** uma avaliação concluída, `When` ela é adicionada ao trace,
   `Then` existe um evento `critique` contendo o estado aprovado ou reprovado
   e o feedback associado.
2. **Given** um critério reprovado, `When` uma nova resposta é gerada,
   `Then` o feedback é usado na solicitação de regeneração e não é perdido.
3. **Given** credenciais ou texto privado na resposta ou no feedback, `When`
   o trace é exibido, `Then` valores sensíveis continuam sendo sanitizados.

---

### Edge Cases

- Se a estratégia base lançar erro, nenhuma chamada crítica ou regeneração é
  realizada e o erro da estratégia é preservado.
- Se o crítico retornar saída inválida ou vazia, a execução é encerrada com
  uma falha compreensível do resultado estruturado.
- Se `approved` não for booleano ou `feedback` não for texto não vazio,
  a saída do crítico é rejeitada pela validação Zod.
- Se `maxReflections` for zero, negativo, decimal ou não inteiro, o decorator
  rejeita a configuração antes da primeira execução.
- Se `maxReflections` não for informado, o valor padrão é dois ciclos de
  regeneração após a resposta da estratégia base.
- Se o crítico reprovar uma resposta repetidamente, o sistema encerra após
  `maxReflections` e retorna a última resposta disponível.
- Se não houver observações no trace, o crítico avalia a resposta usando o
  conteúdo disponível no trace e deve indicar aprovação ou reprovação sem
  criar dados inexistentes.
- Se o critério aprovar a resposta antes do limite, não ocorre regeneração
  adicional.
- Se o modelo não tiver suporte à saída estruturada necessária, a execução
  informa o erro antes de alterar o estado operacional.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST fornecer `withReflection(strategy, opts)` como
  decorator de uma `ReasoningStrategy` existente.
- **FR-002**: `withReflection` MUST executar primeiro a estratégia base e
  receber sua resposta final, trace tipado e métricas.
- **FR-003**: Uma implementação de reflexão MUST usar o mesmo modelo configurado
  pelo projeto para crítica e regeneração, sem criar outra configuração de
  modelo.
- **FR-004**: A saída do crítico MUST ser validada por Zod e conter exatamente
  os campos necessários `approved` e `feedback`; `approved` MUST ser booleano
  e `feedback` MUST ser uma descrição textual não vazia.
- **FR-005**: O crítico MUST avaliar a resposta final da estratégia base
  exclusivamente contra as informações observáveis no trace e na solicitação;
  ele MUST NOT solicitar ferramentas novas ou executar ações operacionais.
- **FR-006**: Se o crítico aprovar, o decorator MUST encerrar sem regenerar a
  resposta e MUST adicionar o evento de reflexão ao trace.
- **FR-007**: Se o crítico reprovar, o decorator MUST solicitar uma nova resposta
  com o feedback do crítico e o contexto observável da execução anterior.
- **FR-008**: Após cada avaliação reprovada, o decorator MUST novamente solicitar
  ao crítico a avaliação da resposta regenerada até atingir aprovação ou o limite
  configurado.
- **FR-009**: `opts.maxReflections` MUST aceitar apenas números inteiros positivos
  ou zero, com padrão igual a dois, e MUST limitar o número máximo de
  regenerações.
- **FR-010**: O trace final MUST incluir eventos `critique` em ordem; cada evento
  MUST indicar aprovação ou reprovação e o feedback usado ou recebido.
- **FR-011**: A reflexão MUST preservar a ordem dos eventos da estratégia base,
  preservar eventos existentes e adicionar eventos gerados pela reflexão sem
  reconstruir ou ocultar o trace original.
- **FR-012**: As métricas finais MUST somar todas as chamadas ao modelo realizadas
  pela estratégia base, pela crítica e pelas regenerações.
- **FR-013**: A latência final MUST representar toda a execução decorada, incluindo
  estratégia base, avaliações e regenerações.
- **FR-014**: O decorator MUST manter o contrato `name`, `run(input)` e
  `StrategyResult` da `ReasoningStrategy` original.
- **FR-015**: A arena MUST aceitar seleções no formato
  `reflect:<nome-da-estratégia-base>` para ReAct e Plan-and-Execute.
- **FR-016**: A arena MUST manter a seleção direta de `react` e
  `plan-and-execute` sem aplicar reflexão por padrão.
- **FR-017**: O decorator MUST preservar o limite de iterações e os dados da
  solicitação ao executar a estratégia base.
- **FR-018**: O estado operacional observado pelas ferramentas MUST NOT ser
  alterado por críticas ou regenerações; somente a estratégia base pode executar
  ferramentas.
- **FR-019**: A entrada, a saída do crítico e `opts` MUST ser validados com Zod
  antes do uso.
- **FR-020**: Respostas vazias ou inválidas geradas durante a reflexão MUST ser
  tratadas como falha explícita e não como aprovação.
- **FR-021**: O texto exibido no trace MUST continuar passando pela sanitização
  existente contra segredos e conteúdo privado.
- **FR-022**: A reflexão MUST ser coberta por testes determinísticos com models
  falsos, sem chamadas de rede.

### Key Entities

- **Estratégia base**: implementação de `ReasoningStrategy` que produz resposta,
  trace e métricas antes da revisão.
- **Critério de reflexão**: resultado estruturado do crítico com aprovação e
  feedback.
- **Evento critique**: registro tipado do trace que descreve uma avaliação
  aprovada ou reprovada.
- **Decorator Reflection**: componente que envolve uma estratégia base e aplica
  avaliação e regeneração controladas.
- **Seleção reflexiva**: identificação da arena no formato
  `reflect:<estratégia-base>`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos cenários aprovados pelo crítico, nenhuma regeneração
  adicional é executada e o número de chamadas críticas é exatamente um.
- **SC-002**: Em 100% das reprovações que permanecem abaixo do limite, a
  regeneração recebe o feedback anterior no contexto e produz uma nova
  tentativa.
- **SC-003**: Uma execução reflexiva nunca excede `maxReflections` regenerações;
  o valor padrão permite exatamente duas regenerações.
- **SC-004**: Os testes determinísticos aprovam com models falsos e sem acesso
  à rede; nenhuma credencial é necessária para validar o decorator.
- **SC-005**: `llCalls` do resultado reflexivo é igual à soma das chamadas da
  estratégia base, das avaliações críticas e das regenerações.
- **SC-006**: Todos os eventos críticos exibidos usam o mesmo formato tipado,
  são sanitizados e não expõem conteúdo de raciocínio oculto.
- **SC-007**: `reflect:react` e `reflect:plan-and-execute` aparecem na arena com
  nomes distintos e seguem o mesmo contrato de resultado das estratégias base.
- **SC-008**: Estratégias base continuam passando na suíte existente sem
  registro adicional de eventos ou mudança de métricas quando não forem
  decoradas.

## Assumptions

- “Executa a estratégia base” foi interpretado como a execução completa de
  `ReasoningStrategy`, não como uma execução direta de ferramentas no decorator.
- O nome original informado como “BaseAudioContext” foi interpretado como
  uma referência ao executor da estratégia base.
- “métricas somam as chamadas” foi interpretado como a soma de `llCalls` da
  estratégia base, das chamadas críticas e das chamadas de regeneração.
- O tipo existente `critique` já presente no modelo de trace será ampliado ou
  especializado sem remover compatibilidade com o formato atual.
- O valor padrão de `maxReflections` é dois ciclos de regeneração, além da
  execução inicial da estratégia base.
- `reflect:plan-and-execute` e `reflect:react` são modos da arena, não novas
  implementações independentes das estratégias base.
