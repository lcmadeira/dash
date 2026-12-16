import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import "./nf-context.js";

async function loadBriefing({ weather, fuel, fuelEs, basket, inflation, euribor, now, city = "Lisboa", fuelLitres = "", notificationApi, previousVisit, observationHistory, offline = false, storedPreferences, seaCache = null, withSeaAndTax = false, cityId = null, fuelEvora = null, summarizeFuelEvora, fuelEsSaved }) {
  const root = { innerHTML: "", dataset: {}, addEventListener() {} };
  const changes = { innerHTML: "", dataset: {}, addEventListener() {} };
  const historyView = { innerHTML: "" };
  const updated = { textContent: "" };
  const impact = { textContent: "" };
  const makeInput = value => ({ value, dataset: {}, addEventListener(event, handler) {
    const prior = this.handler;
    this.handler = prior ? () => { prior(); handler(); } : handler;
  } });
  const input = makeInput(fuelLitres);
  const costIncome = makeInput("");
  const costFood = makeInput("");
  const costElectricity = makeInput("");
  const costOutput = { textContent: "" };
  const threshold = { value: "1.50", dataset: {}, addEventListener(event, handler) { this.handler = handler; } };
  const toggle = { dataset: {}, addEventListener(event, handler) { this.handler = handler; }, setAttribute(name, value) { this[name] = value; } };
  const desktopToggle = { dataset: {}, addEventListener(event, handler) { this.handler = handler; }, setAttribute(name, value) { this[name] = value; } };
  const status = { textContent: "" };
  const preferences = Object.fromEntries(["Weather", "Sea", "Holidays", "Tax", "Fuel", "Basket", "Inflation", "Euribor"].map(name => [
    "briefingPref" + name, { checked: true, dataset: {}, addEventListener(event, handler) { this.handler = handler; } },
  ]));
  const toolButtons = Object.fromEntries(["fuel_diesel", "fuel_gasoline_95", "ref_national", "ref_evora"].map(id => ["toolFuel_" + id, {
    dataset: {}, classes: new Set(), attrs: {},
    classList: { toggle(name, on) { on ? this.owner.classes.add(name) : this.owner.classes.delete(name); } },
    setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(event, handler) { this.handler = handler; },
  }]));
  Object.values(toolButtons).forEach(b => { b.classList.owner = b; });
  const toolPrice = { textContent: "" };
  const alertLabel = { textContent: "" };
  const elements = { toolFuelPrice: toolPrice, fuelAlertLabel: alertLabel, ...toolButtons, briefingBody: root, briefingChanges: changes, briefingHistory: historyView, briefingUpdated: updated, fuelMonthlyLitres: input, fuelMonthlyCost: impact, fuelAlertThreshold: threshold, fuelAlertToggle: toggle, fuelDesktopToggle: desktopToggle, fuelAlertStatus: status, costMonthlyIncome: costIncome, costMonthlyFood: costFood, costMonthlyElectricity: costElectricity, costOfLivingResult: costOutput, ...preferences };
  const store = new Map();
  if (storedPreferences) store.set("dash_v15_briefing_preferences_v1", JSON.stringify(storedPreferences));
  if (previousVisit) store.set("dash_v15_briefing_last_visit_v1", JSON.stringify(previousVisit));
  if (observationHistory) store.set("dash_v15_briefing_observation_history_v1", JSON.stringify(observationHistory));
  let pagehideHandler = null;
  const notices = [];
  const context = vm.createContext({
    Date, Intl, Number, String, Math, Array, Notification: notificationApi,
    document: { getElementById: id => elements[id] || null },
    CFG: { IPMA_CITY_ID: cityId || 1060300 },
    IPMA_CITIES: { 1060300: city },
    lsGet: key => key.startsWith("ipma_") ? weather : key === "fuel" ? fuel : key === "fuel_es" ? fuelEs : key === "fuel_evora" ? fuelEvora : key === "sea_v1" ? seaCache :
      key === "inflation_eurostat_v2" ? inflation : key === "euribor_live_v1" ? euribor : null,
    getCacheMeta: () => null,
    fmtAgeShort: age => `${Math.round(age / 3600000)}h`,
    getCabazBriefingData: () => basket,
    summarizeFuelEvora,
    getFuelESFallback: () => (fuelEsSaved ? { es: fuelEsSaved, ts: fuelEsSaved.ts } : null),
    localStorage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    addNotification: (...args) => notices.push(args),
    window: {},
    navigator: { onLine: !offline },
    addEventListener: (event, handler) => { if (event === "pagehide") pagehideHandler = handler; },
  });
  context.window = context;
  if (withSeaAndTax) {
    vm.runInContext(await readFile("src/cards/sea.js", "utf8"), context);
    vm.runInContext(await readFile("src/cards/tax-calendar.js", "utf8"), context);
  }
  vm.runInContext(await readFile("src/cards/briefing.js", "utf8"), context);
  context.renderPortugalBriefing(now);
  return { toolButtons, toolPrice, alertLabel, html: root.innerHTML, root, changes: changes.innerHTML, history: historyView.innerHTML, updated: updated.textContent, impact: impact.textContent, impactEl: impact, input, costIncome, costFood, costElectricity, costOutput, threshold, toggle, desktopToggle, preferences, status, store, notices, pagehideHandler };
}

test("Portugal briefing includes only dated recent observations and escapes provider text", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    weather: { dataUpdate: new Date(now - 3600000).toISOString(), data: [{ forecastDate: "2026-10-29", tMax: "26.4", precipitaProb: "10" }] },
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, station_count: 187, updated_at: new Date(now - 7200000).toISOString() }],
    fuelEs: { ts: now - 3600000, fecha: "28/10/2026", items: { gasoline_95: { avg: 1.61, n: 1200 } } },
    inflation: { source: "eurostat_live", rows: [{ m: "Set 2026", pt: 3.6, eu: 3.8 }, { m: "Ago 2026", pt: 3.6, eu: 3.2 }] },
    euribor: { _source: "bce_live", updated: "out. de 2026", rates: [{ term: "3M", val: 2.682 }, { term: "12M", val: 3.326 }] },
    basket: [["2026-10-21", 253.99], ["2026-10-28", 253.55]],
    fuelLitres: "100",
    city: '<img src=x onerror="alert(1)">',
  });
  assert.match(result.html, /Meteorologia/);
  assert.ok(result.html.includes("Gasolina 95 1,720 €/L"));
  assert.ok(result.html.includes("Espanha: gasolina −0,110 €"));
  assert.match(result.html, /253,55 € · −0,44 € face ao registo anterior/);
  assert.ok(result.html.includes("DECO PROteste · 28/10/2026"));
  assert.ok(result.html.includes("Inflação · IHPC"));
  assert.ok(result.html.includes("-0,2 pp vs zona euro"));
  assert.ok(result.html.includes("0,0 pp face ao mês anterior"));
  assert.ok(result.html.includes("Euribor"));
  assert.ok(result.html.includes("3M 2,682% · 12M 3,326%"));
  assert.ok(result.html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  assert.ok(!result.html.includes("<img"));
  assert.match(result.updated, /\d{2}:\d{2}/);
  assert.match(result.impact, /172,00/);
  result.input.value = "120";
  result.input.handler();
  assert.match(result.impactEl.textContent, /206,40/);
  result.input.value = "6000";
  result.input.handler();
  assert.match(result.impactEl.textContent, /Indique 1–5 000 litros/);
});

test("fuel price alert is opt-in, thresholded, and deduplicated by observation", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.42, updated_at: new Date(now - 3600000).toISOString() }],
  });
  assert.equal(result.notices.length, 0);
  assert.equal(result.toggle["aria-pressed"], "false");
  result.toggle.handler();
  assert.equal(result.notices.length, 1);
  assert.equal(result.notices[0][0], "energy");
  assert.equal(result.store.get("dash_v15_fuel_alert_v1") !== undefined, true);
  result.toggle.handler();
  result.toggle.handler();
  assert.equal(result.notices.length, 1);
  assert.match(result.status.textContent, /Ativo/);
});

test("Portugal briefing indicators can be selected locally", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now - 3600000).toISOString() }],
    basket: [["2026-10-21", 253], ["2026-10-28", 254]],
  });
  assert.match(result.html, /Gasolina 95/);
  result.preferences.briefingPrefFuel.checked = false;
  result.preferences.briefingPrefFuel.handler();
  assert.deepEqual(JSON.parse(result.store.get("dash_v15_briefing_preferences_v1")), { hidden: ["fuel"] });
  assert.doesNotMatch(result.root.innerHTML, /Gasolina 95/);
  assert.match(result.root.innerHTML, /Cabaz alimentar/);
  assert.ok(JSON.parse(result.store.get("dash_v15_briefing_preferences_v1")).hidden.includes("fuel"));
});

test("desktop fuel notifications require a user click and browser permission", async () => {
  const shown = [];
  class NotificationApi {
    static permission = "default";
    static async requestPermission() { this.permission = "granted"; return this.permission; }
    constructor(title, options) { shown.push({ title, options }); }
  }
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now, notificationApi: NotificationApi,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.42, updated_at: new Date(now - 3600000).toISOString() }],
  });
  assert.equal(shown.length, 0);
  await result.desktopToggle.handler();
  result.toggle.handler();
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, "Gasolina 95 abaixo do limite");
});

test("Portugal briefing omits expired observations instead of presenting stale values as current", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    weather: { dataUpdate: "2026-10-20T10:00:00Z", data: [{ forecastDate: "2026-10-20", tMax: 24 }] },
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: "2026-10-20T10:00:00Z" }],
    basket: [["2026-10-01", 252], ["2026-10-07", 253]],
    fuelLitres: "100",
  });
  assert.ok(!["26°C", "1,720 €/L", "€253,00"].some(value => result.html.includes(value)));
  assert.match(result.html, /Ainda não há observações recentes suficientes/);
  assert.match(result.impact, /Preço atual indisponível/);
});

test("Portugal briefing rejects provider timestamps and manual basket dates in the future", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    weather: { dataUpdate: "2026-10-30T10:00:00Z", data: [{ forecastDate: "2026-10-30", tMax: 28 }] },
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.8, updated_at: "2026-10-30T10:00:00Z" }],
    basket: [["2026-10-21", 253], ["2026-10-30", 254]],
  });
  assert.match(result.html, /Ainda não há observações recentes suficientes/);
  assert.ok(!["28°C", "1,800 €/L", "€254,00"].some(value => result.html.includes(value)));
});

test("Portugal briefing compares fresh observations with the previous visit and saves on page hide", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    previousVisit: { savedAt: now - 86400000, observations: {
      fuel: { snapshot: 1750, value: "Gasolina 95 · 1,750 €/L" },
    } },
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now - 3600000).toISOString() }],
  });
  assert.match(result.changes, /Alterações desde a visita anterior/);
  assert.ok(result.changes.includes("1,750 €/L → Gasolina 95 1,720 €/L"));
  result.pagehideHandler();
  const saved = JSON.parse(result.store.get("dash_v15_briefing_last_visit_v1"));
  assert.equal(saved.observations.fuel.snapshot, 1720);
  assert.ok(Number.isFinite(saved.savedAt) && saved.savedAt > 0);
});

test("Portugal briefing keeps a bounded local observation history with comparable changes", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const previous = now - 3 * 86400000;
  const result = await loadBriefing({
    now,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now - 3600000).toISOString() }],
    observationHistory: { fuel: [
      { timestamp: previous, date: "2026-10-26", snapshot: 1750, value: "Gasolina 95 · 1,750 €/L" },
      { timestamp: now - 200 * 86400000, date: "2026-04-12", snapshot: 1900, value: "Registo antigo" },
    ] },
  });
  assert.match(result.history, /Tendência local · até 90 dias/);
  assert.ok(result.history.includes("-0,030 €/L desde 26/10/2026"));
  assert.match(result.history, /<svg class="briefing-spark"[^>]*aria-label="Gasolina 95 · média nacional: 2 observações/);
  const saved = JSON.parse(result.store.get("dash_v15_briefing_observation_history_v1"));
  assert.equal(saved.fuel.length, 2);
});

test("offline briefing offers a dated last-visit snapshot when fresh APIs are unavailable", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    offline: true,
    previousVisit: { savedAt: now - 2 * 86400000, observations: {
      fuel: { snapshot: 1720, value: "Gasolina 95 · 1,720 €/L" },
      basket: { snapshot: 25355, value: "Cabaz alimentar · €253,55" },
    } },
  });
  assert.match(result.html, /Último snapshot guardado · 27\/10, 11:00/);
  assert.ok(result.html.includes("Gasolina 95 · 1,720 €/L"));
  assert.match(result.html, /Podem já não refletir os valores atuais/);
});

test("visit summary suppresses insignificant changes and local budget math never persists inputs", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    fuelLitres: "100",
    previousVisit: { observations: { fuel: { snapshot: 1715, value: "Gasolina 95 · 1,715 €/L" } } },
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now - 3600000).toISOString() }],
  });
  assert.equal(result.changes, "");
  assert.match(result.updated, /sem alterações desde a última visita/);
  result.costIncome.value = "2200";
  result.costFood.value = "450";
  result.costElectricity.value = "75";
  result.costIncome.handler();
  assert.match(result.costOutput.textContent, /697,00/);
  assert.match(result.costOutput.textContent, /31,7%/);
  assert.equal([...result.store.keys()].some(key => /costMonthly|costOfLiving/.test(key)), false);
});

test("visit summary only reports material changes after a newer observation", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const savedAt = now - 3600000;
  const previousVisit = { observations: { fuel: {
    snapshot: 1700, value: "Gasolina 95 · 1,700 €/L", observedAt: savedAt,
  } } };
  const sameObservation = await loadBriefing({
    now, previousVisit,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(savedAt).toISOString() }],
  });
  assert.equal(sameObservation.changes, "");
  assert.match(sameObservation.updated, /sem alterações desde a última visita/);

  const newerObservation = await loadBriefing({
    now, previousVisit,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now).toISOString() }],
  });
  assert.ok(newerObservation.changes.includes("1,700 €/L → Gasolina 95 1,720 €/L"));
  assert.match(newerObservation.changes, /observação renovada/);
});

test("briefing adds holidays, minimum temperature, IPMA warning, diesel and the cheapest Évora station", async () => {
  const now = Date.parse("2026-11-27T11:00:00Z");
  const { readFile: rf } = await import("node:fs/promises");
  const vmMod = await import("node:vm");
  const holidaysSrc = await rf("src/cards/holidays.js", "utf8");
  const fuelSrc = await rf("src/cards/fuel.js", "utf8");
  const root = { innerHTML: "", dataset: {}, addEventListener() {} };
  const changes = { innerHTML: "", dataset: {}, addEventListener() {} };
  const updated = { textContent: "" };
  const els = { briefingBody: root, briefingChanges: changes, briefingUpdated: updated };
  const store = new Map();
  const cache = {
    "ipma_1070500": { dataUpdate: new Date(now - 3600000).toISOString(), data: [{ forecastDate: "2026-11-27", tMin: "7.0", tMax: "18.1", precipitaProb: "0" }] },
    "ipma_warnings_v1": [{ idAreaAviso: "EVR", awarenessLevelID: "yellow", awarenessTypeName: "Vento", startTime: new Date(now - 3600000).toISOString(), endTime: new Date(now + 3600000).toISOString() }],
    "hols_2026": [{ date: "2026-12-01", localName: "Restauração da Independência", global: true, types: ["Public"] }, { date: "2026-12-08", localName: "Imaculada Conceição", global: true, types: ["Public"] }],
    fuel: [
      { fuel_slug: "gasoline_95", avg_price_eur: 1.907, updated_at: new Date(now - 7200000).toISOString() },
      { fuel_slug: "diesel", avg_price_eur: 2.104, updated_at: new Date(now - 7200000).toISOString() },
    ],
    fuel_es: { ts: now - 3600000, items: { diesel: { avg: 1.735 }, gasoline_95: { avg: 1.503 } } },
    fuel_evora: { stations: [
      { id: 1, name: "Auto Julio Évora", prices: { diesel: 2.018, gasoline_95: 1.81 } },
      { id: 2, name: "AUCHAN Évora", prices: { diesel: 2.049, gasoline_95: 1.829 } },
    ] },
    euribor_live_v1: { _source: "bce_live", updated: "out. de 2026", _observedAt: Date.parse("2026-10-01T00:00:00Z"), rates: [{ term: "3M", val: 2.1 }, { term: "12M", val: 2.5 }] },
  };
  const context = vmMod.createContext({
    Date, Intl, Number, String, Math, Array, JSON, Object, Set, Map, console,
    document: { getElementById: id => els[id] || null },
    CFG: { IPMA_CITY_ID: 1070500 },
    IPMA_CITIES: { 1070500: "Évora" },
    IPMA_WARNING_AREA: { 1070500: "EVR" },
    activeWarnings: (list, t) => list.filter(w => Date.parse(w.endTime) > t),
    lsGet: key => cache[key] ?? null,
    getCacheMeta: () => null,
    localStorage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    navigator: { onLine: true },
    addEventListener() {},
  });
  context.window = context;
  vmMod.runInContext(holidaysSrc, context);
  vmMod.runInContext(fuelSrc, context);
  vmMod.runInContext(await rf("src/cards/briefing.js", "utf8"), context);
  context.renderPortugalBriefing(now);
  const html = root.innerHTML;
  assert.ok(html.includes("7° / 18°C · 0% de chuva"), html);
  assert.ok(html.includes("⚠ Aviso amarelo · Vento"));
  assert.match(html, /has-warning/);
  assert.ok(html.includes("Restauração da Independência · daqui a 4 dias"));
  assert.ok(html.includes("2 de 21 dias úteis restam em novembro · ponte"));
  assert.ok(html.includes("Gasóleo 2,104 · Gasolina 95 1,907 €/L"));
  assert.ok(html.includes("Espanha: gasóleo −0,369 €, gasolina −0,404 €"));
  assert.ok(html.includes("Évora: gasóleo desde 2,018 € · Auto Julio Évora (−0,086 € vs média)"));
  assert.ok(html.includes("Média de outubro de 2026 · BCE"), "Euribor usa _observedAt");
  assert.ok(html.indexOf("Feriados") < html.indexOf("Combustível"));
});

test("old saved preferences (list of visible groups) keep new indicators visible", async () => {
  const now = Date.parse("2026-10-29T11:00:00Z");
  const result = await loadBriefing({
    now,
    storedPreferences: ["weather", "basket"],
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now - 3600000).toISOString() }],
    basket: [["2026-10-21", 253], ["2026-10-28", 254]],
  });
  assert.doesNotMatch(result.html, /Gasolina 95/, "fuel stays hidden");
  assert.match(result.html, /Cabaz alimentar/);
  assert.equal(result.preferences.briefingPrefHolidays.checked, true, "new group visible by default");
  assert.equal(result.preferences.briefingPrefFuel.checked, false);
});

test("fuel tool switches between diesel/gasoline and national/Évora prices for the estimate and the alert", async () => {
  // Os botões recalculam com Date.now() (hora do clique): uma data fixa deixava os preços com mais de 72 h.
  const now = Date.now();
  const result = await loadBriefing({
    now,
    fuelLitres: "100",
    fuel: [
      { fuel_slug: "gasoline_95", avg_price_eur: 1.907, updated_at: new Date(now - 3600000).toISOString() },
      { fuel_slug: "diesel", avg_price_eur: 2.104, updated_at: new Date(now - 3600000).toISOString() },
    ],
    fuelEvora: { observedAt: now - 3600000, stations: [] },
    summarizeFuelEvora: () => ({ diesel: { cheapest: { price: 2.018, stations: [{ name: "Auto Julio Évora" }] }, cheapestDelta: -0.086 }, gasoline_95: { cheapest: { price: 1.81, stations: [{ name: "Auto Julio Évora" }] }, cheapestDelta: -0.097 } }),
  });
  assert.match(result.toolPrice.textContent, /Gasolina 95 1,907 €\/L · média nacional/);
  assert.match(result.impact, /190,70/);
  assert.ok(result.toolButtons.toolFuel_fuel_gasoline_95.classes.has("on"));
  result.toolButtons.toolFuel_fuel_diesel.handler();
  assert.match(result.toolPrice.textContent, /Gasóleo 2,104 €\/L · média nacional/);
  assert.match(result.impactEl.textContent, /210,40/);
  assert.match(result.alertLabel.textContent, /o gasóleo/);
  result.toolButtons.toolFuel_ref_evora.handler();
  assert.match(result.toolPrice.textContent, /Gasóleo 2,018 €\/L · mais barato em Évora · Auto Julio Évora/);
  assert.match(result.impactEl.textContent, /201,80/);
  assert.equal(result.alertLabel.textContent, "Avisar quando o gasóleo mais barato em Évora ficar em ou abaixo de");
  assert.deepEqual(JSON.parse(result.store.get("dash_v15_briefing_fuel_choice_v1")), { fuel: "diesel", ref: "evora" });
  result.costIncome.value = "2000";
  result.costFood.value = "400";
  result.costIncome.handler();
  assert.match(result.costOutput.textContent, /Alimentação 400,00\s€ · Combustível 201,80\s€ = 601,80\s€ · 30,1%/);
});

test("Portugal briefing compares with the saved Spanish prices when there is no fresh reading", async () => {
  const now = Date.parse("2026-12-10T11:00:00Z");
  const result = await loadBriefing({
    now,
    fuel: [{ fuel_slug: "gasoline_95", avg_price_eur: 1.72, updated_at: new Date(now - 7200000).toISOString() }],
    fuelEs: null,
    fuelEsSaved: { ts: now - 20 * 3600000, items: { gasoline_95: { avg: 1.61 } } },
  });
  assert.ok(result.html.includes("Espanha: gasolina −0,110 €"));
});

test("briefing: sea only when recent and from the chosen city's coast", async () => {
  const json = JSON.parse(await readFile("tests/fixtures/open-meteo-marine.json", "utf8"));
  const run = (now, place) => loadBriefing({ now: Date.parse(now), withSeaAndTax: true, seaCache: { place, json } });
  const fresh = await run("2026-12-16T15:00:00Z", "Figueira da Foz");
  assert.match(fresh.html, /Ondas 2,6 m · água 16,6 °C/);
  assert.match(fresh.html, /(Preia|Baixa)-mar às \d\d:\d\d/);
  assert.doesNotMatch((await run("2026-12-17T15:00:00Z", "Figueira da Foz")).html, /Ondas/);
  assert.doesNotMatch((await run("2026-12-16T15:00:00Z", "Sines")).html, /Ondas/);
});

test("briefing: tax deadline only within 45 days or while its window is open", async () => {
  const run = async day => (await loadBriefing({ now: Date.parse(`${day}T12:00:00Z`), withSeaAndTax: true })).html;
  assert.doesNotMatch(await run("2026-12-16"), /Prazo fiscal/);
  assert.match(await run("2027-01-20"), /Faturas de 2026 no e-Fatura · faltam 39 dias/);
  assert.match(await run("2027-06-30"), /Entregar a declaração de IRS · termina hoje/);
  assert.doesNotMatch(await run("2027-12-05"), /Prazo fiscal/);
});
