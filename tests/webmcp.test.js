import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const BASE = "https://lcmadeira.github.io/dash/";

async function load(document) {
  const context = vm.createContext({ URL, JSON, Object, Promise, TypeError, Error, document });
  context.window = context;
  vm.runInContext(await readFile("src/webmcp.js", "utf8"), context);
  return context;
}

test("WebMCP: does nothing without document.modelContext", async () => {
  const context = await load({ baseURI: BASE });
  assert.equal(context.registerWebMcpTools(undefined), 0);
});

test("WebMCP: registers read-only tools on page load", async () => {
  const registered = [];
  await load({ baseURI: BASE, modelContext: { registerTool: tool => { registered.push(tool); return Promise.resolve(); } } });
  assert.deepEqual(registered.map(t => t.name), ["list_portugal_datasets", "get_portugal_dataset"]);
  for (const tool of registered) {
    assert.match(tool.name, /^[A-Za-z0-9_.-]{1,128}$/);
    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.annotations.readOnlyHint, true);
  }
});

test("WebMCP: a throwing or rejecting registerTool does not break the page", async () => {
  const context = await load({ baseURI: BASE });
  assert.equal(context.registerWebMcpTools({ registerTool: () => { throw new Error("x"); } }), 0);
  assert.equal(context.registerWebMcpTools({ registerTool: () => Promise.reject(new Error("x")) }), 2);
});

test("WebMCP: every dataset points to a published data file", async () => {
  const context = await load({ baseURI: BASE });
  for (const [id, d] of Object.entries(context.WEBMCP_DATASETS)) {
    const json = JSON.parse(await readFile(d.file, "utf8"));
    assert.ok(json._meta?.source, `${id}: _meta.source em falta`);
  }
});

test("WebMCP: get_portugal_dataset returns data with source and date; rejects unknown ids", async () => {
  const context = await load({ baseURI: BASE });
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    return { ok: true, json: async () => JSON.parse(await readFile("data/aforro.json", "utf8")) };
  };
  const [list, get] = context.webmcpTools({ fetchImpl, baseUrl: BASE });
  const listed = JSON.parse((await list.execute({})).content[0].text);
  assert.ok(listed.some(d => d.id === "aforro" && d.url === `${BASE}data/aforro.json`));

  const result = JSON.parse((await get.execute({ dataset: "aforro" })).content[0].text);
  assert.equal(calls[0], `${BASE}data/aforro.json`);
  assert.equal(result.dataset, "aforro");
  assert.ok(result.source);
  assert.ok(result.observedAt);
  assert.ok(result.data.latest);

  await assert.rejects(get.execute({ dataset: "../secret" }), /desconhecido/);
  for (const inherited of ["toString", "__proto__", "constructor", "hasOwnProperty"]) {
    await assert.rejects(get.execute({ dataset: inherited }), /desconhecido/);
  }
  await assert.rejects(get.execute({}), /desconhecido/);
  assert.equal(calls.length, 1, "nomes inválidos não fazem pedidos");
  const failing = context.webmcpTools({ fetchImpl: async () => ({ ok: false, status: 404 }), baseUrl: BASE })[1];
  await assert.rejects(failing.execute({ dataset: "dams" }), /HTTP 404/);
});

test("openapi.json describes exactly the WebMCP datasets", async () => {
  const context = await load({ baseURI: BASE });
  const spec = JSON.parse(await readFile("openapi.json", "utf8"));
  const fromSpec = Object.keys(spec.paths).map(p => p.replace(/^\/(data\/[\w-]+\.json)$/, "$1")).sort();
  const fromTools = Object.values(context.WEBMCP_DATASETS).map(d => d.file).sort();
  assert.deepEqual(fromSpec, fromTools);
});
