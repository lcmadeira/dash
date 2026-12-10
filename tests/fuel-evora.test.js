import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import "./nf-context.js";

const row = (id, name, fuel, price, extra = {}) => ({
  station_id: id, name, brand: "MARCA", fuel_name: fuel, price_eur: price,
  address: `Rua ${id}`, locality: "Évora", municipality: "Évora", updated_at: "2026-11-27T07:30:07.134Z", ...extra,
});
const DIESEL = [row(1, "Alfa", "Gasóleo simples", 1.899), row(2, "Beta", "Gasóleo simples", 1.859), row(3, "Gama <b>", "Gasóleo simples", 1.959)];
const GAS = [row(1, "Alfa", "Gasolina simples 95", 1.81), row(2, "Beta", "Gasolina simples 95", 1.829), row(4, "Delta", "Gasolina simples 95", 1.79)];

async function loadFuel({ fetchJson, fetchRaw, store = new Map() } = {}) {
  const body = { innerHTML: "" };
  const title = { textContent: "" };
  const context = vm.createContext({
    Intl, Date, Math, Promise, Map, JSON, String, Number,
    PFX: "dash_",
    console: { log() {}, warn() {} },
    localStorage: {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: k => store.delete(k),
    },
    document: {
      getElementById: id => (id === "fuel-body" ? body : id === "fuelTitle" ? title : null),
      querySelectorAll: () => [],
    },
    $: id => (id === "fuel-body" ? body : null),
    skeletonTable: () => "…",
    er: e => `ERRO ${e.message}`,
    notifyNonCriticalError() {},
    renderFuelModal() {},
    lsGet: k => { const raw = store.get(`dash_${k}`); return raw ? JSON.parse(raw).d : null; },
    lsSet: (k, d) => store.set(`dash_${k}`, JSON.stringify({ d, ts: Date.now() })),
    getStaleCache: k => { const raw = store.get(`dash_${k}`); return raw ? JSON.parse(raw) : null; },
    fetchJsonFirstOk: fetchJson || (async () => { throw new Error("offline"); }),
    fetchWithCORS: fetchRaw || (async () => { throw new Error("offline"); }),
  });
  context.window = context;
  vm.runInContext(`window.nf = (v, d) => Number(v).toLocaleString("pt-PT", { minimumFractionDigits: d, maximumFractionDigits: d });`, context);
  vm.runInContext(await readFile("src/cards/fuel.js", "utf8"), context);
  return { context, body, title, store };
}

test("merges per-fuel rows into one line per station", async () => {
  const { context } = await loadFuel();
  const list = context.mergeFuelEvoraStations({ diesel: DIESEL, gasoline_95: GAS });
  assert.equal(list.length, 4);
  const byName = Object.fromEntries(list.map(s => [s.name, s.prices]));
  assert.deepEqual({ ...byName.Alfa }, { diesel: 1.899, gasoline_95: 1.81 });
  assert.deepEqual({ ...byName.Delta }, { diesel: null, gasoline_95: 1.79 });
  // Linhas de outro combustível (resposta inesperada) são ignoradas.
  const other = context.mergeFuelEvoraStations({ diesel: [row(9, "X", "Gasolina simples 95", 1.7)], gasoline_95: [] });
  assert.equal(other.length, 0);
});

test("sorts ascending/descending by price with missing prices last", async () => {
  const { context } = await loadFuel();
  const list = context.mergeFuelEvoraStations({ diesel: DIESEL, gasoline_95: GAS });
  const names = (col, dir) => [...context.sortFuelEvoraStations(list, col, dir).map(s => s.name)];
  assert.deepEqual(names("diesel", "asc"), ["Beta", "Alfa", "Gama <b>", "Delta"]);
  assert.deepEqual(names("diesel", "desc"), ["Gama <b>", "Alfa", "Beta", "Delta"]);
  assert.deepEqual(names("gasoline_95", "asc"), ["Delta", "Alfa", "Beta", "Gama <b>"]);
  assert.deepEqual(names("gasoline_95", "desc"), ["Beta", "Alfa", "Delta", "Gama <b>"]);
});

test("summary gives cheapest station and difference to the national average", async () => {
  const { context } = await loadFuel();
  const list = context.mergeFuelEvoraStations({ diesel: DIESEL, gasoline_95: GAS });
  const s = context.summarizeFuelEvora(list, { diesel: { avg_price_eur: 2.104 }, gasoline_95: { avg_price_eur: 1.907 } });
  assert.equal(s.diesel.cheapest.price, 1.859);
  assert.equal(s.diesel.cheapest.stations[0].name, "Beta");
  assert.ok(Math.abs(s.diesel.cheapestDelta - (1.859 - 2.104)) < 1e-9);
  assert.ok(Math.abs(s.gasoline_95.avgDelta - ((1.81 + 1.829 + 1.79) / 3 - 1.907)) < 1e-9);
  const noNat = context.summarizeFuelEvora(list, {});
  assert.equal(noNat.diesel.cheapestDelta, null);
});

test("Évora view renders the table, escapes names and toggles sort direction", async () => {
  const requested = [];
  const fetchJson = async url => {
    requested.push(url);
    if (url.includes("/fuel/prices")) return { data: [{ fuel_slug: "diesel", avg_price_eur: 2.104 }, { fuel_slug: "gasoline_95", avg_price_eur: 1.907 }] };
    if (url.includes("fuel=diesel")) return { data: DIESEL };
    return { data: GAS };
  };
  const { context, body, title } = await loadFuel({ fetchJson });
  context.setFuelView("evora");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(title.textContent, "Combustíveis · Évora");
  assert.ok(requested.some(u => u.includes("municipality=Evora") && u.includes("fuel=diesel")));
  assert.ok(requested.every(u => !/limit=(\d+)/.test(u) || Number(u.match(/limit=(\d+)/)[1]) <= 100), "a API recusa limit > 100");
  assert.match(body.innerHTML, /Gama &lt;b&gt;/);
  assert.doesNotMatch(body.innerHTML, /Gama <b>/);
  assert.match(body.innerHTML, /1,859/);
  assert.match(body.innerHTML, /-0,245/);
  assert.match(body.innerHTML, /aria-sort="ascending"/);
  const order = () => [...body.innerHTML.slice(body.innerHTML.indexOf("<tbody>")).matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(order(), ["Beta", "Alfa", "Gama &lt;b&gt;", "Delta"]);

  context.setFuelEvoraSort("diesel");
  await new Promise(r => setTimeout(r, 20));
  assert.match(body.innerHTML, /aria-sort="descending"/);
  assert.deepEqual(order(), ["Gama &lt;b&gt;", "Alfa", "Beta", "Delta"]);
  const fetchesBefore = requested.length;
  context.setFuelEvoraSort("gasoline_95");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(requested.length, fetchesBefore, "reordenar usa a cache");
  assert.deepEqual(order(), ["Delta", "Alfa", "Beta", "Gama &lt;b&gt;"]);
});

test("Évora view falls back to the last saved reading when the API fails", async () => {
  let online = true;
  const fetchJson = async url => {
    if (!online) throw new Error("offline");
    if (url.includes("/fuel/prices")) return { data: [] };
    return { data: url.includes("fuel=diesel") ? DIESEL : GAS };
  };
  const { context, body } = await loadFuel({ fetchJson });
  context.setFuelView("evora");
  await new Promise(r => setTimeout(r, 20));
  online = false;
  await context.renderFuel(true);
  assert.match(body.innerHTML, /última leitura guardada/);
  assert.match(body.innerHTML, /1,859/);
});

test("Évora view follows pagination when the municipality has more than one page", async () => {
  const requested = [];
  const fetchJson = async url => {
    requested.push(url);
    if (url.includes("/fuel/prices")) return { data: [] };
    if (url.includes("fuel=diesel")) {
      return url.includes("page=2")
        ? { meta: { page: 2, pages: 2 }, data: [DIESEL[2]] }
        : { meta: { page: 1, pages: 2 }, data: DIESEL.slice(0, 2) };
    }
    return { meta: { page: 1, pages: 1 }, data: GAS };
  };
  const { context, body } = await loadFuel({ fetchJson });
  context.setFuelView("evora");
  await new Promise(r => setTimeout(r, 20));
  assert.ok(requested.some(u => u.includes("fuel=diesel") && u.includes("page=2")));
  assert.match(body.innerHTML, /Gama &lt;b&gt;/);
});

test("MITECO timestamps are Madrid time, not Lisbon time", async () => {
  const { context } = await loadFuel();
  assert.equal(context.parseESFechaToTs("27/11/2026 13:01:47"), Date.parse("2026-11-27T12:01:47Z"));
  assert.equal(context.parseESFechaToTs("15/07/2026 10:00:00"), Date.parse("2026-07-15T08:00:00Z"));
});

test("Spanish prices fall back to the second ministry server", async () => {
  const requested = [];
  const payload = { Fecha: "03/12/2026 19:26:16", ListaEESSPrecio: [{ "Precio Gasoleo A": "1,500" }] };
  const fetchRaw = async url => {
    requested.push(new URL(url).host);
    if (requested.length === 1) throw new Error("HTTP 503");
    return { text: async () => JSON.stringify(payload) };
  };
  const { context } = await loadFuel({ fetchRaw });
  const es = await context.fetchFuelES();
  assert.equal(es.items.diesel.avg, 1.5);
  assert.deepEqual(requested, ["energia.serviciosmin.gob.es", "sedeaplicaciones.minetur.gob.es"]);
});

const savedES = ageHours => {
  const ts = Date.now() - ageHours * 60 * 60 * 1000;
  const es = { fecha: "", ts, items: { diesel: { avg: 1.567, min: 1.4, max: 1.8, n: 10 } } };
  return new Map([["dash_fuel_es", JSON.stringify({ d: es, ts })]]);
};
const ptOnly = async () => ({ data: [{ fuel_slug: "diesel", avg_price_eur: 2.05 }] });
const failedFetch = async () => { throw new TypeError("Failed to fetch"); };

test("Spanish prices show the saved reading when the ministry is down", async () => {
  const { context, body } = await loadFuel({ fetchJson: ptOnly, fetchRaw: failedFetch, store: savedES(20) });
  const realLsGet = context.lsGet;
  context.lsGet = k => (k === "fuel_es" ? null : realLsGet(k)); // fora do TTL de 12 h
  // ↺ (force) salta a cache fresca mas não pode perder a reserva.
  for (const force of [false, true]) {
    body.innerHTML = "";
    await context.renderFuel(force);
    assert.match(body.innerHTML, /1,567/);
    assert.match(body.innerHTML, /dados guardados \(ministério sem resposta\)/);
  }
});

test("Spanish prices older than 72 h are not shown, with a readable error", async () => {
  const { context, body } = await loadFuel({ fetchJson: ptOnly, fetchRaw: failedFetch, store: savedES(73) });
  await context.renderFuel(true);
  assert.doesNotMatch(body.innerHTML, /1,567|dados guardados/);
  assert.match(body.innerHTML, /indisponível \(servidores do ministério sem resposta\)/);
});

test("Spanish fetch errors are described in plain Portuguese", async () => {
  const { context } = await loadFuel({ fetchRaw: async () => { throw new Error("HTTP 503"); } });
  await assert.rejects(context.fetchFuelES(), /ministério em baixo \(HTTP 503\)/);
});
