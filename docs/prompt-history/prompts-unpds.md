curl -X post http://localhost:3000/tasks \ -H "Content-type: apllication/json" \ -d '{"title": "Minha nova tarefa"}'

Crie o esqueleto de um projeto Node.js chamado ops-pilot:

git inicializado; package.json com "type": "module"
dependências: zod, @langchain/core, @langchain/openai, @langchain/langgraph, não instale o dorenv utilize a opção nativa do node. express, sequelize, mysql
dev: typescript, tsx, @types/node, @types/express, @types/sequelize (caso tenha)
-scripts: dev = "tsx src/index.ts; arena = "tsx src/arena.ts"; bench = "src/bench.ts"; test = node --import tsx --test ~src/**/*.test.ts""; typechecl = "tsc --noEmit
.gitignore: node_modules, .env, .env.*, dist
.env.exemple com OPENROUTER_API_KEY= e OPENROUTER_MODEL=
Não crie arquivos em src/ ainda (apenas um vazio para o typecheck)
Rode npm run typecheck ao final




/speckit-specify  Núcleo de raciocício do OpsPilot:
- Interface comum ReasoningStrategy: name + run(input) -> (answer, trace, metrics). trace = eventos tipados (thought | action | observation | plan | critique | answer; action carrega (tool, args)). metrics = ( llCalls, latencyMs).
Fábrica única em src/agents/model.ts lend OPENROUTER_API_KEY e OPENOUTER_MODEL (baseURL nvidia free), temperature 0.
- Ferramentas mock em src/agents/tool.ts sobre um store in-memory pré-populado (o seed primário: 5 serviços, 6 alertas variados - 3 firing, 3 resolved (crie um script para rodar o seed, e execute ele ao final desse prompt)): list_alerts(status), open_incident(title, service, serverity), resolve_incident(id). Schemas zod, banco mysql, utilizando sequelize.
- Estratégia ReAct em src/agents/react.ts usando o agente ReAct pré-construido do LangGraph com essas tools, capturando o trace completo.
- Estratégia Plan-and-Execute em src/agents/plan-and-execute.ts como grafo: planner (sapida estruturada : lista de passos), executor(um passo por vez com as tool), replanner (revisa o restante após cada passo; encerra quando não resta nada). Máximo 8 passos.
- Toda estratégia respeita limite de iterações e conta chamadas de LLM.
Arena mínima em src/arena.ts: roda 1+ estratégias sobre o mesmo input e imprime traces e métricas (flags --strategies e --max-iterations)
- Testes: store e formatação de trace (deterministicos, sem rede).




//refrencia para a factory src/agents/models.ts

import {ChatOpenAI} from "langchain/openai";

export function createModel() {
  return new ChatOpenAI({
    modelName: "process.env.OPENROUTER_MODEL ?? "",
    apiKey: "process.env.OPENROUTER_API_KEY ?? "",
    configuration: { baseURL: "https://openrouter.ai/api/v1" },
    },
    temperature: 0,
  });
}


// src/agents/tools.ts

import { Tool } from "langchain/core/tools";
import {z} from "zod";
import{store} from "./ops-store.ts";


export const listAlerts = tool({
    async ({status}) => JSON.stringify(store.listAlerts(status)),
    name: "list_alerts",
    description: "Lista os alertas de monitoramento. Use quando o plantonista perguntar o que está disparando,o estado dos serviçoes ou 'como está o plantão.' status: firing | resolved | all",
    schema: z.object({
        status: z.enum(["firing", "resolved", "all"]).default("firing"),
    }),
});



// src/agents/react.ts

import {createReactAgent} from "@langchain/langgraph/prebuilt";

export const reactStrategy = ResoningStrategy ={
    name: "react",
    async run(input) {
        const started = Date.now();
        const agent = createReactAgent({
            llm: createModel(),
            tools: opdTools,
        });
        const result = await agent.invoke(
            {message: [{role: "user", content: input}]},
            {recursionsLimit:12} //guardrail : nada de loop infinito
        )
        return {
            answer: lastText(result.messages),
            trace: toTrace(result.messages),
            metrics: {llmCalls : countAiMessages(result.messages), latencyMs: Date.now() - started},
        }
      }
    }
	
	
	
-------------------------------------------------------------------------------------------
	
	/speckit-implement  

use os seguintes exemplos para os códigos de seus respectivos arquivos:

//refrencia para a factory src/agents/models.ts

import {ChatOpenAI} from "langchain/openai";

export function createModel() {
  return new ChatOpenAI({
    modelName: "process.env.OPENROUTER_MODEL ?? "",
    apiKey: "process.env.OPENROUTER_API_KEY ?? "",
    configuration: { baseURL: "https://openrouter.ai/api/v1" },
    },
    temperature: 0,
  });
}


// src/agents/tools.ts

import { Tool } from "langchain/core/tools";
import {z} from "zod";
import{store} from "./ops-store.ts";


export const listAlerts = tool({
    async ({status}) => JSON.stringify(store.listAlerts(status)),
    name: "list_alerts",
    description: "Lista os alertas de monitoramento. Use quando o plantonista perguntar o que está disparando,o estado dos serviçoes ou 'como está o plantão.' status: firing | resolved | all",
    schema: z.object({
        status: z.enum(["firing", "resolved", "all"]).default("firing"),
    }),
});



// src/agents/react.ts

import {createReactAgent} from "@langchain/langgraph/prebuilt";

export const reactStrategy = ResoningStrategy ={
    name: "react",
    async run(input) {
        const started = Date.now();
        const agent = createReactAgent({
            llm: createModel(),
            tools: opdTools,
        });
        const result = await agent.invoke(
            {message: [{role: "user", content: input}]},
            {recursionsLimit:12} //guardrail : nada de loop infinito
        )
        return {
            answer: lastText(result.messages),
            trace: toTrace(result.messages),
            metrics: {llmCalls : countAiMessages(result.messages), latencyMs: Date.now() - started},
        }
      }
    }
	
	
	
----------------------------------------------------------------


/speckit.implement implemente o plan-execute para o nosso modelo do openrouter de acordo com os exemplos abaixo, executor resolve as tools, empurra para done, replanner decide se deve ajustar / seguir / encerrar; no total teto de 8 passos.
//implementar o plan-execute.ts seguindo o exemplo abaixo:

// o estado de referencia
const PEState = Annotation.Root({
    input: Annotation<string>(),
    plan: Annotation<string>(),
    done: Annotation<string, string[]>({reducer:(a,b) => a.concat(b), default:() => []}),
    answer: Annotation<string>(),
})


//planner - referencia
const planSchema =  z.object({
    steps: z.array(z.string()).describe("passos curtos, ordenados, executáveis com as ferramentas disponíveis"),
});

async function planner(state: typeof PEState.State) {
    const plan = await createModel().withStructuredOutput(planSchema).invoke(
        [["system", PLANNER_PROMPT], ["user", state.input]]
    );
    return {plan: plan.steps};
}

Execute o script de seed, e vamos usar por enquanto apenas o arquivo .json com as seeds para usar de base de dados, para o modelo ler o que já existe, ou, adicionar novos itens, faça essa modificação para ajustar a execução em memória para  nossos testes.

-----------------------------------------------------------------------------------------------------

/spectkit.specify Camada Reflection: withReflection(stategy, opts) 
decora qualquer ReasoningStrategy: executa a BaseAudioContext;
um critico (mesmo modelo, saída estruturada{approved, feedback}) avalia a resposta contra as observações do TrackEvent; 
se reprovas, 
regenera com o feedback no contexto; para em approved ou maxReflections (default 2). Evento "critique" no TrackEvent; 
métricas somam as chamadas useSyncExternalStore. Arena: reflec:plan-and-execute

----------------------------------------------
/speckit.tasks 002-reflection-layer-reflection-layer

-----------------------------------------------------
/speckit.implement 002-reflection layer
------------------------------------------------------
/speckit.specify POST /chat em src/http/ServiceWorkerRegistration.ts (ou padrao do express):body {message,strategy?,reflect?} validando com zod; default React. 
200 {answer, trace, metricis}; 400 body inválido (issuer do zod); 422 estrategia desconhecida: timeout 180s -> 504. Registry em src/agents/indexedDB.ts (nome -> estratégia; reflect aplica withReflection).
Teste de integração com estrategia fake deterministica, sem rede

------------------------------------------------------------------
curl -s localhost:3000/chat -X POST -d '{"message":"abra um incidente sev2 para o catalog",
 "strategy":"react","reflect":true}' | jq '{answer, llmCalls: .metrics.llmCalls}'
 
 
----------------------------------------------------------------------
Primeiro atualize a constitution do projeto, pois vamos utilizar o sqlite ao inv+es de um banco de dados tradicional

speckit.specify Persistencia real de operações:
- SqliteOpstore (src/store/sqlite-ops-store.ts) implementa a interface OpsStore existente via node:sqlite (DatabaseSync);
caminho em OPSPILOT_DB (default./data/opspilot.db);":memory:" nos testes
- 4 tabelas - services, alerts, incidents, runbooks - espelhando os tipos atuais do domínio (incidents ganha resolved_at e summary, anuláveis);
DDL indempotente no construtor; CHECK em todo campo de domínio fechado (tiuer, severity, status)
- seed idempotente = cenário Mercadinho do mock (5 serviços, 6 alertas: 3 firing, 3 resolved; runbooks de checkout/payments/auth)
- prepared statements em toda query; Sem SQL concatenado
- tools novas: list_incidents(status open | resolved | all, default open) e consultar_runbook(service) - descrições pelas 6 regras
- composição injeta SqliteOpsStore; mock in memory fica para testes e para o bench (cenarios possam ser produzidos)
- data/ no .gitignore
- revisar descrições de src/agents/tools.ts pelas 6 regras (dívida do open_incident:
quando usar; .describe()em todo campo; enums)
- testes ":memory:" seed, abrir/listar/resolver, filtros e CHECKS; testes das tools existentes passam a rodar sobre o ":memory:"

---------------------------------------------------------------------------------------
RefeRência para implementação do sqlite-ops-StorageEvent

import {DatabaseSync} from "node:sqlite"
import type {OpsStore, Incident,IncidentFilter} from '.ops-store.ts'.

export class SqliteOpsStore implements OpsStore {
    _db: DatabaseSync;
    constructor(path = process.env.OPSPILOT_DB ?? "./data/opspilot.db"){
        this._db = new DatabaseSync(path);
        this._db.exec(`
            CREATE TABLE IF NOT EXISTS incidents (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                service_id TEXT NOT NULL,
                severity TEXT NOT NULL CHECK(severity IN ('sev1', 'sev2', 'sev3')),
                status TEXT NOT NULL CHECK(status IN ('open', 'mitigated', 'resolved')),
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                resolved_at DATETIME,
                summary TEXT
            );
            
        `
        // + services, alerts, runnboks e o seed idempotente da Mercadinho
    );
    } 

    listIncidents(filter?: IncidentFilter): Incident[] {
        const where = filter === "all" ? "" : 'WHERE status = ?';
        const stmt = this._db.prepare(`SELECT incidents ${where} ORDER BY created_at`);
       return (filter === "all" ? stmt.all() : stmt.all("filter")) as Incident[];
    }

    //listArlerts(), openIncident(), resolveIncident(), getRunbook(): mesmo padrão - preparade statement + retorno tipado
}

---------------------------------------------------------------------------------------------------
/speckit.specify Tool de status de provedores externos:
- Tool check_provider_statusem src/agents/tools.ts: consulta a statuspage pública do provedor via API statuspage.io (sem chave):
github -> https://www.githubstatus.com/api/v2/status.json
cloudflare -> https://www.cloudflarestatus.com/api/v2/status.json
Parâmetro provider (enum: github | cloudflare, default "github", .describe explicando).
Descrição orientada a quando usar: suspeita de problema externo, "é o nosso ou do provedor?", dependência fora do ar.
- Resiliência: timeout de 5s via AbortSignal.timeout; falha de rede ou 5xx, UMA nova tentativa; resposta validade com zod
({status: {indicador, description}}); qualquer falha final retorna string de erro leg+ivel como resultado da tool (erro é observação - nunca lançar exceção para fora da tool).
- Retorno compacto (indicador + descrição, uma linha), para não inflar o contexto.
- Teste: a função de fetch é injetável; testes cobrem sucesso, timeout e resposta inválida sem uso de rede (faki fetch)

------------------------------------------------------------------------------------------------------------------
/speckit.implement
Referencia para implementação do retorno de status da aplicação

const statusSchema = z.object ({
    status: z.object({ indicator: z.string(), description:z.string()}),
});

const STATUS_URL = {
    github: 'https://www.githubstatus.com/api/v2/status.json',
    claudeflare: 'https://www.cloudflarestatus.com/api/v2/status.json',
    } as const;

    async function fetchProviderStatus(provider: keyof typeof, doFetch = fetch): Promise<string> {
        for (let attempt = 1; attempt <= 2; attempt++) {
            try {
                const response = await doFetch(STATUS_URL[provider], {signal: AbortSignal.timeout(5000)});
                if(response.status >= 500) throw new Error('upstream $ {response.status}')
                if(!response.ok) return 'status page de ${provider} respondeu HTTP ${response.status}'
                const { status } = statusSchema.parse(await response.json());
                return `${provider} status: ${status.indicator} - ${status.description}`
                } catch (error) {
                    if(attempt === 2) return 'não consegui consultar o status de ${provider} (${(error as Error).message}). Responda com base nos alertas internos e avise o plantonista da limitação'

                }
                 
            }
        }
        return "unreachable";
    }

-------------------------------------------------------------------------------------------------------------------
/speckit.specify MCP server do OpsPilot: src/mcp/server.ts 
com @modelcontextprotocol/sdk, transport stdio, expondo list_alerts, 
open_incident e resolve_incident reutilizando o mesmo OPSStore e os mesmos 
schemas zod das tools existentes (uma unica fonte de verdade). Nome do server: opspilot. 
Script npm:mcp = "tsx src/mcp/server.ts" (se precisar de env, alterar o script e carregar elas antes). REGRA CRÍTICA: nenhum console.log mp server 
- no stdio o stdout é o canal do protocolo; 
diagnóstico vai para o stderr. Test: sobre o server e valida o list de tools