import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { CARD_SOURCES, PENDENTE } from "../scripts/lib/card-sources.mjs";
import { RULES, STATIC_POLICY_KEYS, STATIC_RULES } from "../scripts/lib/data-freshness.mjs";

const read = path => readFile(path, "utf8");

/** src/config.js e src/cache.js num contexto de browser mínimo. */
async function browser() {
  const sandbox = { Date, Intl, console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(await read("src/config.js"), sandbox);
  vm.runInContext(await read("src/cache.js"), sandbox);
  return sandbox;
}

/** O que falta a uma fonte para cumprir a regra; null se cumpre. */
function missing(source, { context, doc }) {
  if (source.tipo === "direto") {
    const age = context.getObservationFreshness(source.chave, Date.now() - 1000);
    return age ? null : "sem limite de idade";
  }
  if (source.tipo === "ficheiro") return RULES.some(r => r[1] === source.nome) ? null : "sem regra de idade";
  if (source.tipo === "externo") return source.fornecedor ? null : "sem fornecedor";
  if (source.tipo !== "fixo") return "tipo desconhecido";
  if (!doc.includes(`\`${source.nome}\``)) return "fora do verificador";
  if (source.periodos) {
    const watched = key => STATIC_RULES.some(r => r[1] === key) && context.IMOB_REFERENCE_PERIODS[key];
    return source.periodos.every(watched) ? null : "fora da vigia";
  }
  if (!context.STATIC_REFERENCE_POLICY[source.nome]) return "sem data de referência";
  return source.reserva || STATIC_POLICY_KEYS.includes(source.nome) ? null : "fora da vigia";
}

test("every card is registered in the settings list, the page and the source registry", async () => {
  const app = await read("src/app.js");
  const start = app.indexOf("const DEFAULT_CONFIG");
  const config = app.slice(start, app.indexOf("]", start));
  const ids = [...config.matchAll(/\{ id: '([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(Object.keys(CARD_SOURCES).sort(), ids.sort());

  const html = await read("index.html");
  const elements = [...html.matchAll(/<(?:div|section|article)\b[^>]*\bclass="([^"]*)"/g)]
    .filter(m => m[1].split(/\s+/).some(c => c === "card" || c === "tv-chart-card"));
  assert.equal(elements.length, ids.length, "card no index.html sem entrada em DEFAULT_CONFIG (ou o contrário)");
});

test("every registry cache key exists in the site code", async () => {
  const files = ["src/app.js", "src/ui.js", ...(await readdir("src/cards")).map(f => `src/cards/${f}`)];
  const code = (await Promise.all(files.map(read))).join("\n");
  for (const source of Object.values(CARD_SOURCES).flat().filter(s => s.tipo === "direto")) {
    assert.ok(code.includes(source.chave), `chave desconhecida: ${source.chave}`);
  }
});

test("every card source is dated and watched, except the listed backlog", async () => {
  const env = { context: await browser(), doc: await read("docs/verificador.md") };
  const failing = Object.entries(CARD_SOURCES).flatMap(([card, sources]) => sources
    .map(source => [source, missing(source, env)]).filter(([, why]) => why)
    .map(([source, why]) => `${card} ${source.chave ?? source.nome} (${why})`));
  assert.deepEqual(failing, PENDENTE);
});

test("the rule rejects a new card without a dated source", async () => {
  const env = { context: await browser(), doc: "" };
  assert.equal(missing({ tipo: "direto", chave: "novo_v1" }, env), "sem limite de idade");
  assert.equal(missing({ tipo: "ficheiro", nome: "novo.json" }, env), "sem regra de idade");
  assert.equal(missing({ tipo: "fixo", nome: "novo" }, env), "fora do verificador");
});
