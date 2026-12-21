import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {SqliteOpsStore} from '../store/sqlite-ops-store.ts';
import { version } from 'os';
import { title } from 'process';

const store = new SqliteOpsStore();
const server = new McpServer({
    name: 'opspilot',
    version: '1.0.0',
});

server.registerTool("open_incident", {
    description:" Abre um novo incidente no OpsPilot. Use quando o usuário relatar 
    um problema em produção ou pedir para registrar/abrir um incidente.",
    inputSchema:{
        title: z.string().min(1).describe("Título curto do incidente"),
        service_id: z.describe("serviço afetado (ex: checkout, payments)"),
        severity: z.enum(["critical", "high", "medium", "low"]).describe("Severidade do incidente"),
    },
},
async ({title, service, severity}) => ({
    content: [{type: "text", text: JSON.stringify(store.openIncident({title, service, severity}))}],
})
)
//list_alerts e resolve_incident seguem o mesmo padrão

await server.connect(new StdioServerTransport());
console.error("opspilot MCP server: pronto (stdio)"); // stderr, nunca stdout
