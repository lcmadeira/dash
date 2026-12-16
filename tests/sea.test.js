import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import "./nf-context.js";

async function load(extra = {}) {
  const context = vm.createContext({ Date, Math, JSON, String, Number, Object, Array, console, ...extra });
  context.window = context;
  vm.runInContext(await readFile("src/cards/sea.js", "utf8"), context);
  return context;
}
const fixture = async () => JSON.parse(await readFile("tests/fixtures/open-meteo-marine.json", "utf8"));

test("tides: highs and lows of an hourly series, with refined time", async () => {
  const { tideExtremes } = await load();
  const times = ["00", "01", "02", "03", "04"].map(h => `2026-12-16T${h}:00`);
  const [high, low] = tideExtremes(times, [0, 1, 1, 0, 0.5]);
  assert.deepEqual([high.type, high.time], ["preia-mar", "2026-12-16T01:30"]);
  assert.equal(low.type, "baixa-mar");
  assert.equal(tideExtremes([], []).length, 0);
});

test("sea summary: next 24 hours and alternating tides from now on", async () => {
  const { seaSummary } = await load();
  const s = seaSummary(await fixture(), Date.parse("2026-12-16T14:20:00Z"));
  assert.equal(s.times[0], "2026-12-16T14:00");
  assert.equal(s.times.length, 25);
  assert.equal(s.tides.length, 4);
  assert.ok(s.tides[0].time >= "2026-12-16T14:20");
  s.tides.slice(1).forEach((t, i) => assert.notEqual(t.type, s.tides[i].type));
  assert.equal(seaSummary({}), null);
});

test("every panel city has a coast point, and the card names it", async () => {
  const body = { innerHTML: "" };
  const json = await fixture();
  const context = await load({ CFG: { IPMA_CITY_ID: 1070500 } });
  const config = await readFile("src/config.js", "utf8");
  const cities = config.slice(config.indexOf("const IPMA_CITIES"), config.indexOf("};", config.indexOf("const IPMA_CITIES"))).match(/\b\d{7}\b/g);
  assert.equal(cities.length, 21);
  cities.forEach(id => assert.ok(context.SEA_CITY_COAST[id], id));
  context.document = { getElementById: () => body };
  context.lsGet = () => ({ place: "Sines", json });
  await context.loadSea();
  assert.match(body.innerHTML, /Costa de Sines/);
  assert.match(body.innerHTML, /Marés/);
});
