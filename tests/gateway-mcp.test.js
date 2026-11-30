import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import { handleRequest } from "../worker/src/index.js";
import { DATASETS, PROTOCOL_VERSIONS, TOOLS, serverCard, validElectricityDate } from "../worker/src/mcp.js";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; delete globalThis.caches; });

const env = { DASH_ORIGIN: "https://lcmadeira.github.io" };
const ctx = { waitUntil() {} };
const BASE = "https://dash-data.test";

function rpc(body, headers = {}) {
  return handleRequest(new Request(`${BASE}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }), env, ctx);
}

async function call(name, args) {
  const response = await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
  assert.equal(response.status, 200);
  return (await response.json()).result;
}

test("MCP initialize negotiates the protocol version and announces read-only tools", async () => {
  const response = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /application\/json/);
  const { result } = await response.json();
  assert.equal(result.protocolVersion, "2025-06-18");
  assert.deepEqual(result.capabilities, { tools: { listChanged: false } });
  assert.equal(result.serverInfo.name, "portugal-hoje");

  const unknown = await (await rpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } })).json();
  assert.equal(unknown.result.protocolVersion, PROTOCOL_VERSIONS[0]);
});

test("MCP notifications get 202, unknown methods and bad JSON get JSON-RPC errors", async () => {
  assert.equal((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.equal((await (await rpc({ jsonrpc: "2.0", id: 3, method: "resources/list" })).json()).error.code, -32601);
  assert.equal((await (await rpc("{nope")).json()).error.code, -32700);
  assert.equal((await (await rpc([{ jsonrpc: "2.0", id: 1, method: "ping" }])).json()).error.code, -32600);
  assert.deepEqual((await (await rpc({ jsonrpc: "2.0", id: 4, method: "ping" })).json()).result, {});
  const big = await rpc({ jsonrpc: "2.0", id: 5, method: "ping", params: { pad: "x".repeat(70000) } });
  assert.equal(big.status, 413);
});

test("MCP endpoint only accepts POST and keeps the gateway Origin rule", async () => {
  const get = await handleRequest(new Request(`${BASE}/mcp`), env, ctx);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Allow"), "POST");
  const foreign = await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, { Origin: "https://evil.example" });
  assert.equal(foreign.status, 403);
});

test("MCP tools/list exposes only read-only tools with object schemas", async () => {
  const { result } = await (await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" })).json();
  assert.deepEqual(result.tools.map(t => t.name), TOOLS.map(t => t.name));
  for (const tool of result.tools) {
    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
  }
});

test("MCP get_portugal_dataset reads the published JSON and rejects unknown or inherited ids", async () => {
  const requested = [];
  globalThis.fetch = async url => {
    requested.push(String(url));
    return Response.json(JSON.parse(await readFile("data/aforro.json", "utf8")));
  };
  const ok = await call("get_portugal_dataset", { dataset: "aforro" });
  assert.equal(ok.isError, undefined);
  const payload = JSON.parse(ok.content[0].text);
  assert.equal(payload.dataset, "aforro");
  assert.ok(payload.data._meta.source);
  assert.deepEqual(requested, ["https://lcmadeira.github.io/dash/data/aforro.json"]);

  for (const bad of ["toString", "__proto__", "../x", 5, undefined]) {
    const result = await call("get_portugal_dataset", { dataset: bad });
    assert.equal(result.isError, true);
  }
  assert.equal(requested.length, 1, "ids inválidos não fazem pedidos");

  const list = JSON.parse((await call("list_portugal_datasets", {})).content[0].text);
  assert.deepEqual(list.map(d => d.id), Object.keys(DATASETS));
  for (const d of list) await readFile(`data/${d.id}.json`, "utf8"); // todos existem no repositório
});

test("MCP electricity tool limits the date range and uses the gateway route", async () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  assert.equal(validElectricityDate(undefined, now), "2026-11-30");
  assert.equal(validElectricityDate("2026-12-01", now), "2026-12-01");
  assert.equal(validElectricityDate("2026-12-02", now), null);
  assert.equal(validElectricityDate("2026-10-30", now), "2026-10-30");
  assert.equal(validElectricityDate("2026-10-29", now), null);
  assert.equal(validElectricityDate("2026-11-30T00", now), null);

  const bad = await call("get_electricity_prices", { date: "2020-01-01" });
  assert.equal(bad.isError, true);

  const requested = [];
  globalThis.fetch = async url => {
    requested.push(String(url));
    return new Response("upstream down", { status: 503 });
  };
  const failing = await call("get_electricity_prices", {});
  assert.equal(failing.isError, true);
  assert.match(failing.content[0].text, /indisponível/);
  assert.ok(requested.every(u => u.includes("omie.es")), "só consulta o OMIE pela rota existente");
});

test("MCP unknown tool is a JSON-RPC error", async () => {
  const response = await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "drop_tables", arguments: {} } });
  assert.equal((await response.json()).error.code, -32602);
});

test("server card is public metadata with CORS * and points to the MCP endpoint", async () => {
  const response = await handleRequest(new Request(`${BASE}/mcp/server-card`, { headers: { Origin: "https://anyone.example" } }), env, ctx);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("Content-Type"), "application/mcp-server-card+json");
  const card = await response.json();
  assert.deepEqual(card, serverCard());
  for (const key of ["$schema", "name", "version", "description"]) assert.ok(card[key], key);
  assert.equal(card.remotes[0].type, "streamable-http");
  assert.match(card.remotes[0].url, /\/mcp$/);
});
