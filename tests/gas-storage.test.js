import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTRIES, agsiClient, collectStorage, latestEntry, yearBefore } from "../scripts/lib/gas-storage.mjs";

const reply = (...rows) => ({ data: rows.map(([gasDayStart, full]) => ({ gasDayStart, full })) });

test("fica a entrada mais recente com percentagem válida", () => {
  assert.deepEqual(latestEntry(reply(["2026-12-26", "55.1"], ["2026-12-28", "-"], ["2026-12-27", "54.78"])), { date: "2026-12-27", full: 54.78 });
  assert.equal(latestEntry({ data: [] }), null);
  assert.equal(latestEntry({ error: "access denied" }), null);
});

test("o ano anterior de 29 de fevereiro é 28", () => {
  assert.equal(yearBefore("2028-02-29"), "2027-02-28");
  assert.equal(yearBefore("2026-12-27"), "2025-12-27");
});

test("junta a UE e os países, com o mesmo dia um ano antes", async () => {
  const asked = [];
  const storage = await collectStorage(async query => {
    asked.push(query);
    return query.includes("date=2025-12-27") ? reply(["2025-12-27", "64.15"]) : reply(["2026-12-27", "54.78"]);
  });
  assert.deepEqual(storage.eu, { full: 54.78, yearAgo: 64.15, history: [["2026-12-27", 54.78]] });
  assert.ok(asked.includes("type=eu&size=90"));
  assert.ok(storage.countries.every(c => !("entries" in c)));
  assert.deepEqual(storage.countries.map(c => c.code), COUNTRIES);
  assert.ok(asked.includes("country=de&date=2025-12-27"));
});

test("falha em vez de publicar sem um dos países", async () => {
  await assert.rejects(collectStorage(async query => (query.startsWith("country=it") ? reply() : reply(["2026-12-27", "50"]))), /IT/);
});

const KEY = "chave-de-teste-123";
const answer = (status, body = {}, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const timeout = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");

/** Cliente com respostas em fila (a última repete-se), relógio simulado e sem rede. */
function fakeClient(replies, options = {}) {
  const seen = { calls: [], waits: [], logs: [] };
  let clock = 0;
  const get = agsiClient(KEY, {
    fetchImpl: async (url, init) => {
      seen.calls.push({ url, init });
      const next = replies.length > 1 ? replies.shift() : replies[0];
      const value = next();
      if (value instanceof Response) return value;
      throw value;
    },
    sleep: async ms => { seen.waits.push(ms); clock += ms; },
    now: () => clock,
    log: line => seen.logs.push(line),
    ...options,
  });
  return { get, seen };
}

test("repete depois de um timeout e de uma falha de rede", async () => {
  const reset = () => new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
  const { get, seen } = fakeClient([timeout, reset, () => answer(200, { data: [] })]);
  assert.deepEqual(await get("type=eu"), { data: [] });
  assert.equal(seen.calls.length, 3);
  assert.deepEqual(seen.waits, [5000, 15000]);
  assert.equal(seen.calls[0].init.headers["x-key"], KEY);
  assert.ok(!seen.calls[0].url.includes(KEY));
});

test("repete um timeout a meio do corpo", async () => {
  const broken = () => Object.assign(answer(200), { json: async () => { throw timeout(); } });
  const { get, seen } = fakeClient([broken, () => answer(200, { data: [] })]);
  assert.deepEqual(await get("type=eu"), { data: [] });
  assert.equal(seen.calls.length, 2);
});

test("respeita o Retry-After de um 429, até 60 s", async () => {
  const limited = seconds => () => answer(429, {}, { "retry-after": seconds });
  const { get, seen } = fakeClient([limited("40"), limited("3600"), () => answer(200, { data: [] })]);
  await get("type=eu");
  assert.deepEqual(seen.waits, [40000, 60000]);
});

test("um 503 persistente falha à quarta tentativa", async () => {
  const { get, seen } = fakeClient([() => answer(503)]);
  await assert.rejects(get("type=eu"), { message: "AGSI type=eu: HTTP 503 (tentativas: 4)" });
  assert.equal(seen.calls.length, 4);
  assert.deepEqual(seen.waits, [5000, 15000, 30000]);
});

test("não repete 401, chave recusada nem JSON inválido", async () => {
  for (const reply of [() => answer(401), () => answer(200, { error: "access denied" }), () => new Response("<html>")]) {
    const { get, seen } = fakeClient([reply]);
    await assert.rejects(get("type=eu"), /tentativas: 1\)/);
    assert.equal(seen.calls.length, 1);
  }
});

test("o teto global trava as repetições", async () => {
  const { get, seen } = fakeClient([() => answer(503)], { retryBudgetMs: 12000 });
  await assert.rejects(get("type=eu"), /tentativas: 2\)/);
  assert.deepEqual(seen.waits, [5000]);
});

test("a chave não aparece nos erros nem no registo", async () => {
  const echo = () => answer(200, { error: `invalid key ${KEY}` });
  const { get, seen } = fakeClient([() => answer(500), echo]);
  await assert.rejects(get("type=eu"), error => !error.message.includes(KEY) && error.message.includes("***") && !error.cause);
  assert.ok(!seen.logs.join("\n").includes(KEY));
});

test("a série da UE vai por ordem de data e sem valores inválidos", async () => {
  const storage = await collectStorage(async query => (query.startsWith("type=eu&size")
    ? reply(["2026-12-27", "54.78"], ["2026-12-25", "55.6"], ["2026-12-26", "-"])
    : reply(["2026-12-27", "50"])));
  assert.deepEqual(storage.eu.history, [["2026-12-25", 55.6], ["2026-12-27", 54.78]]);
});
