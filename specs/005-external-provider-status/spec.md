# Feature Specification: Status de provedores externos

**Feature Branch**: `005-external-provider-status`

**Created**: 2026-12-20

**Status**: Draft

**Constitution**: OpsPilot Constitution 2.2.0

**Input**: User description: "Tool de status de provedores externos com consulta pública às Statuspages de GitHub e Cloudflare, timeout, retry, validação Zod e saída compacta."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Confirmar se uma dependência externa está degradada (Priority: P1)

Como operador, quero consultar o status público de GitHub ou Cloudflare para decidir
se um incidente operacional está relacionado ao nosso ambiente ou a uma dependência
externa.

**Why this priority**: A consulta ajuda a distinguir rapidamente falhas internas de
incidentes em provedores externos e evita atribuir causa incorreta a incidentes.

**Independent Test**: Executar `check_provider_status` com um `fetch` fake que retorna
JSON válido e confirmar uma linha compacta com indicador e descrição.

**Acceptance Scenarios**:

1. **Given** `provider=github`, **When** a consulta é executada, **Then** a tool consulta
   `https://www.githubstatus.com/api/v2/status.json`.
2. **Given** `provider=cloudflare`, **When** a consulta é executada, **Then** a tool consulta
   `https://www.cloudflarestatus.com/api/v2/status.json`.
3. **Given** uma resposta válida, **When** o resultado é formatado, **Then** a tool retorna
   uma única linha contendo `indicador: descrição`.
4. **Given** nenhuma resposta válida, **When** todas as tentativas terminam, **Then** a tool
   retorna uma string legível de erro como observação, sem lançar exceção para o agente.

---

### User Story 2 - Aplicar resiliência a falhas externas (Priority: P1)

Como agente operacional, quero que a consulta tenha timeout curto e uma única tentativa
adicional em falhas transitórias, evitando bloqueios e consultas repetidas.

**Why this priority**: Statuspages públicas podem estar temporariamente indisponíveis;
a tool deve falhar de forma previsível e não interromper o fluxo operacional.

**Independent Test**: Executar testes fake sem rede cobrindo sucesso, timeout, resposta
inválida, erro de rede, resposta 5xx e limite de tentativas.

**Acceptance Scenarios**:

1. **Given** uma requisição que excede 5 segundos, **When** `AbortSignal.timeout(5000)` é
   acionado, **Then** a tool faz uma nova tentativa uma única vez e retorna uma mensagem
   final de erro se não houver sucesso.
2. **Given** um erro de rede, **When** ocorre a primeira tentativa, **Then** a tool faz
   exatamente uma nova tentativa.
3. **Given** uma resposta HTTP 5xx, **When** ocorre a primeira tentativa, **Then** a tool
   faz exatamente uma nova tentativa.
4. **Given** uma resposta HTTP 4xx ou outra falha não coberta por retry, **When** a resposta
   é recebida, **Then** a tool termina sem retry e retorna uma mensagem final legível.
5. **Given** uma resposta com JSON não compatível com o schema, **When** a resposta é recebida,
   **Then** a tool não processa campos inexistentes e retorna uma mensagem de erro final;
   não faz retry apenas por resposta inválida.

---

### User Story 3 - Manter contexto operacional compacto (Priority: P2)

Como pessoa operadora usando ReAct ou Plan-and-Execute, quero receber somente o indicador
atual e a descrição da Statuspage, sem expandir o contexto com dados brutos.

**Why this priority**: O trace e o contexto do agente precisam permanecer compactos,
principalmente em execuções com várias tools.

**Independent Test**: Validar a saída após respostas válidas com campos adicionais e
confirmar que somente indicador e descrição são retornados.

**Acceptance Scenarios**:

1. **Given** uma resposta válida contendo campos extras, **When** a tool retorna o resultado,
   **Then** campos extras são ignorados e somente o status compacto é emitido.
2. **Given** `indicator="major"` e `description="Major service outage"`, **When** a tool
   termina, **Then** o retorno é exatamente `major: Major service outage`.

## Edge Cases

- `provider` omitido: a tool MUST usar `github` como padrão.
- `provider` inválido: a tool MUST rejeitar a entrada no Zod antes de consultar rede.
- Timeout: MUST usar `AbortSignal.timeout(5000)` em cada tentativa.
- Resposta inválida, campos vazios ou tipos incorretos: MUST resultar em erro legível.
- Resposta HTTP 5xx: permite UMA nova tentativa.
- Erro de rede: permite UMA nova tentativa.
- Timeout: permite UMA nova tentativa.
- Resposta HTTP 4xx: não permite retry.
- Qualquer falha final: a tool MUST retornar uma string de erro como resultado do tool call,
  nunca lançar exceção para a borda do agente ou para o usuário como falha técnica bruta.
- A implementação fake do fetch MUST permitir testes sem acesso à rede.
- Nenhum segredo ou chave de API é necessário.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST fornecer a tool `check_provider_status` no módulo
  `src/agents/tool.ts`.
- **FR-002**: A tool MUST aceitar um único parâmetro `provider` com enum
  `github | cloudflare` e valor padrão `github`.
- **FR-003**: O campo `provider` MUST possuir `.describe()` explicando quando e por que
  selecionar cada provedor.
- **FR-004**: A tool description MUST indicar que o objetivo é diferenciar problemas internos
  de problemas externos, especialmente diante de suspeita de dependência fora do ar.
- **FR-005**: A tool MUST usar URLs públicas Statuspage sem chave:
  `github` = `https://www.githubstatus.com/api/v2/status.json`; `cloudflare` =
  `https://www.cloudflarestatus.com/api/v2/status.json`.
- **FR-006**: A tool MUST aplicar timeout de 5 segundos por tentativa usando
  `AbortSignal.timeout(5000)`.
- **FR-007**: A tool MUST permitir UMA nova tentativa somente após timeout, falha de rede
  ou resposta HTTP 5xx.
- **FR-008**: A tool MUST NÃO repetir requisições para respostas HTTP 4xx ou payload inválido.
- **FR-009**: Cada tentativa MUST validar a resposta JSON com Zod antes de formatar o resultado.
- **FR-010**: O schema MUST validar pelo menos:
  `{ status: { indicator: string não vazia, description: string não vazia } }`.
- **FR-011**: O payload Zod MUST ser estrito somente no objeto necessário ou permitir campos
  extras na resposta pública, mas MUST descartar campos não usados.
- **FR-012**: O retorno válido MUST ser compacto e em uma única linha no formato
  `<indicator>: <description>`.
- **FR-013**: Qualquer falha final MUST ser convertida em uma string legível de erro,
  apropriada para ser registrada como observação no trace.
- **FR-014**: A tool MUST NEVER lançar exceção para a borda do agente por erro de rede,
  timeout, HTTP ou validação Zod após as tentativas permitidas.
- **FR-015**: A função de fetch MUST ser injetável para testes determinísticos.
- **FR-016**: Os testes MUST cobrir sucesso, timeout, resposta inválida e falhas que exigem
  retry, sem uso de rede real.
- **FR-017**: A tool MUST participar da composição das estratégias ReAct e Plan-and-Execute
  junto às demais tools existentes.
- **FR-018**: O trace MUST registrar o status como observação compacta e não o JSON completo.
- **FR-019**: Nenhuma API key, credencial ou secret MUST ser exigido ou armazenado pela tool.
- **FR-020**: Erros MUST informar de forma segura o tipo final da falha sem expor headers,
  credenciais, URLs com tokens ou detalhes internos sensíveis.

### Key Entities

- **Provider**: nome fechado do provedor externo, `github` ou `cloudflare`.
- **ProviderStatus**: indicador e descrição retornados pela Statuspage pública.
- **StatusCheckResult**: resultado compacto como texto ou mensagem de erro legível.
- **FetchInjection**: função de fetch substituível usada pelo teste e pela implementação.
- **RetryPolicy**: máximo de uma repetição somente para timeout, rede ou 5xx.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `provider=github` consulta exatamente a URL pública do GitHub Status.
- **SC-002**: `provider=cloudflare` consulta exatamente a URL pública do Cloudflare Status.
- **SC-003**: Consultas válidas retornam uma única linha com indicador e descrição em
  100% dos payloads compatíveis.
- **SC-004**: Timeout, erro de rede e 5xx executam no máximo duas tentativas totais.
- **SC-005**: 4xx e payload inválido não executam retry.
- **SC-006**: Nenhuma falha final lança exceção para fora da tool.
- **SC-007**: Todos os testes de sucesso e falha usam `fetch` fake e não acessam rede.
- **SC-008**: ReAct e Plan-and-Execute conseguem resolver `check_provider_status` sem
  alterar o estado persistido ou inventar dados.
- **SC-009**: Nenhuma ferramenta ou teste exige credenciais públicas ou chave de API.
- **SC-010**: O resultado compacto não inclui o JSON bruto da Statuspage no trace.

## Assumptions

- Os endpoints públicos retornam o formato descrito pela Statuspage.io API v2.
- O campo válido relevante da resposta é `status.indicator` e `status.description`.
- A mensagem de erro final pode conter a categoria da falha, mas não deve incluir dados
  sensíveis ou payload bruto.
- A implementação será feita em uma etapa posterior de `/speckit.plan`, após aprovação desta
  spec.
