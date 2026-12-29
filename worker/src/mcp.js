/* Servidor MCP (Streamable HTTP, sem estado, só leitura) do gateway "Portugal hoje".
   POST /mcp recebe uma mensagem JSON-RPC e responde em JSON (sem SSE nem sessões).
   As ferramentas reutilizam as rotas do gateway (com a mesma cache) e os JSON estáticos do painel. */

export const MCP_PATH = "/mcp";
export const SERVER_CARD_PATH = "/mcp/server-card";
const SITE_DATA = "https://lcmadeira.github.io/dash/data/";
const GATEWAY_URL = "https://dash-data-gateway.luiscarlosmadeira.workers.dev";
// Versões do protocolo aceites; se o cliente pedir outra, responde-se com a mais recente.
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MAX_BODY_BYTES = 64 * 1024;
const ELECTRICITY_PAST_DAYS = 31;

export const SERVER_INFO = { name: "portugal-hoje", title: "Portugal hoje", version: "1.0.0", websiteUrl: "https://lcmadeira.github.io/dash/" };

export const DATASETS = {
  dams: "Armazenamento das barragens por bacia hidrográfica (SNIRH/APA, mensal, %).",
  cabaz: "Cabaz alimentar DECO PROteste (EUR, semanal).",
  aforro: "Taxa dos Certificados de Aforro Série F (IGCP, mensal, %).",
  treasury: "Spread 10Y−2Y da curva do Tesouro dos EUA (pontos percentuais), últimos 90 dias de mercado.",
  lottery: "Último sorteio do Euromilhões e do Totoloto (Santa Casa).",
  salarios: "Salário médio bruto mensal (INE, trimestral, EUR).",
  imob: "Valor mediano da habitação por m² (INE, trimestral, EUR).",
  exports: "Exportações de bens por destino e produto, últimos 12 meses (INE, EUR).",
  "gas-storage": "Reservas de gás natural da UE e de sete países (GIE AGSI, diário, %); identificar a GIE como fonte.",
  mibgas: "Preço diário do gás no mercado ibérico MIBGAS (PVB, D+1, EUR/MWh).",
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

export const TOOLS = [
  {
    name: "list_portugal_datasets",
    title: "Listar dados de Portugal",
    description: "Lista os conjuntos de dados estáticos de Portugal do painel 'Portugal hoje', com descrição e URL.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
  },
  {
    name: "get_portugal_dataset",
    title: "Ler dados de Portugal",
    description: "Devolve um conjunto de dados de Portugal em JSON, com a fonte oficial e a data de observação em _meta.",
    inputSchema: {
      type: "object",
      properties: { dataset: { type: "string", enum: Object.keys(DATASETS), description: "Identificador do conjunto de dados." } },
      required: ["dataset"],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_electricity_prices",
    title: "Preço da eletricidade (OMIE, Portugal)",
    description: "Preços horários do mercado diário OMIE para Portugal (EUR/MWh) num dia. É o preço grossista, não a fatura doméstica. Sem data, usa o dia de hoje em Lisboa.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: `Dia AAAA-MM-DD, entre há ${ELECTRICITY_PAST_DAYS} dias e amanhã.` } },
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_euribor",
    title: "Euribor (BCE)",
    description: "Euribor a 1, 3, 6 e 12 meses (médias mensais publicadas pelo BCE), com a série recente.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
  },
];

const INSTRUCTIONS = "Dados públicos de Portugal (energia, Euribor, barragens, cabaz alimentar, Certificados de Aforro, salários, habitação, exportações). Indicar sempre a fonte e a data de observação de cada valor; se a data for antiga, dizê-lo.";

export function serverCard() {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
    name: "io.github.lcmadeira/portugal-hoje",
    title: SERVER_INFO.title,
    version: SERVER_INFO.version,
    description: "Servidor MCP só de leitura com dados públicos de Portugal: eletricidade OMIE, Euribor, barragens, cabaz alimentar, Certificados de Aforro, salário médio, habitação e exportações.",
    websiteUrl: SERVER_INFO.websiteUrl,
    repository: { url: "https://github.com/lcmadeira/dash", source: "github", subfolder: "worker" },
    remotes: [{ type: "streamable-http", url: `${GATEWAY_URL}${MCP_PATH}`, supportedProtocolVersions: PROTOCOL_VERSIONS }],
  };
}

function lisbonDate(now, offsetDays = 0) {
  return new Date(now + offsetDays * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Lisbon" });
}

export function validElectricityDate(value, now = Date.now()) {
  if (value === undefined) return lisbonDate(now);
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return value >= lisbonDate(now, -ELECTRICITY_PAST_DAYS) && value <= lisbonDate(now, 1) ? value : null;
}

const toolResult = (value, isError = false) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], ...(isError ? { isError: true } : {}) });

async function internalJson(path, deps) {
  const response = await deps.internal(path);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || body.error) throw new Error(body?.error || `HTTP ${response.status}`);
  return body;
}

async function callTool(name, args, deps) {
  const input = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  switch (name) {
    case "list_portugal_datasets":
      return toolResult(Object.entries(DATASETS).map(([id, description]) => ({ id, description, url: `${SITE_DATA}${id}.json` })));
    case "get_portugal_dataset": {
      const id = input.dataset;
      if (typeof id !== "string" || !Object.hasOwn(DATASETS, id)) return toolResult(`Conjunto de dados desconhecido. Válidos: ${Object.keys(DATASETS).join(", ")}`, true);
      const response = await deps.fetch(`${SITE_DATA}${id}.json`, { cf: { cacheTtl: 3600, cacheEverything: true } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return toolResult({ dataset: id, url: `${SITE_DATA}${id}.json`, data: await response.json() });
    }
    case "get_electricity_prices": {
      const date = validElectricityDate(input.date, deps.now());
      if (!date) return toolResult(`Data inválida: usar AAAA-MM-DD entre há ${ELECTRICITY_PAST_DAYS} dias e amanhã.`, true);
      return toolResult(await internalJson(`/v1/electricity?date=${date}`, deps));
    }
    case "get_euribor":
      return toolResult(await internalJson("/v1/euribor", deps));
    default:
      return null;
  }
}

const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function handleMcpMessage(message, deps) {
  if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return rpcError(message?.id, -32600, "Pedido JSON-RPC inválido");
  }
  const { id, method, params } = message;
  if (id === undefined || id === null) return null; // notificação: sem resposta
  switch (method) {
    case "initialize": {
      const requested = params?.protocolVersion;
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      try {
        const result = await callTool(params?.name, params?.arguments, deps);
        return result ? rpcResult(id, result) : rpcError(id, -32602, `Ferramenta desconhecida: ${String(params?.name).slice(0, 64)}`);
      } catch (error) {
        return rpcResult(id, toolResult(`Fonte indisponível de momento (${String(error?.message || "erro").slice(0, 80)}). Tentar mais tarde.`, true));
      }
    }
    default:
      return rpcError(id, -32601, "Método não suportado");
  }
}

function mcpHeaders(extra = {}) {
  return new Headers({ "Cache-Control": "no-store", ...extra });
}

export async function handleMcp(request, deps) {
  const url = new URL(request.url);
  if (url.pathname === SERVER_CARD_PATH) {
    const headers = new Headers({
      "Content-Type": "application/mcp-server-card+json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET",
      "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
      "Cache-Control": "public, max-age=3600",
    });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers });
    return new Response(request.method === "HEAD" ? null : JSON.stringify(serverCard()), { status: 200, headers });
  }
  if (request.method !== "POST") {
    // Sem stream SSE nem sessões: só POST.
    return new Response(JSON.stringify(rpcError(null, -32000, "Usar POST")), { status: 405, headers: mcpHeaders({ Allow: "POST", "Content-Type": "application/json" }) });
  }
  const declared = Number(request.headers.get("Content-Length"));
  const text = Number.isFinite(declared) && declared > MAX_BODY_BYTES ? null : await request.text();
  if (text === null || text.length > MAX_BODY_BYTES) {
    return new Response(JSON.stringify(rpcError(null, -32600, "Pedido demasiado grande")), { status: 413, headers: mcpHeaders({ "Content-Type": "application/json" }) });
  }
  let message;
  try { message = JSON.parse(text); } catch {
    return new Response(JSON.stringify(rpcError(null, -32700, "JSON inválido")), { status: 400, headers: mcpHeaders({ "Content-Type": "application/json" }) });
  }
  const reply = await handleMcpMessage(message, deps);
  if (reply === null) return new Response(null, { status: 202, headers: mcpHeaders() });
  return new Response(JSON.stringify(reply), { status: 200, headers: mcpHeaders({ "Content-Type": "application/json" }) });
}
