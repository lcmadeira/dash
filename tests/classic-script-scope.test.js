import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { dateAt } from "./fixed-date.js";
import { nf } from "./nf-context.js";

function createBrowserContext(now) {
  const sandbox = {
    document: { getElementById: () => null },
    Intl,
    Date: now ? dateAt(now) : Date,
    Object,
    parseInt,
  };
  sandbox.window = sandbox;
  return vm.createContext(sandbox);
}

test("market clock loads alongside a cached classic script declaring MARKETS", async () => {
  const context = createBrowserContext();
  vm.runInContext('const MARKETS = ["cached app"];', context);

  const source = await readFile("src/widgets/market-clock.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.tickMarkets, "function");
  assert.doesNotThrow(() => vm.runInContext("const APP_MARKETS = MARKETS;", context));
});

test("card status cache metadata rejects malformed and future cache envelopes", async () => {
  const values = new Map();
  const context = createBrowserContext();
  context.localStorage = {
    getItem: key => values.get(key) ?? null,
  };
  context.PFX = "dash_v15_";
  context.getTTL = () => 60000;

  const source = await readFile("src/ui.js", "utf8");
  vm.runInContext(source, context);

  const now = Date.now();
  values.set("dash_v15_valid", JSON.stringify({
    d: { ok: true, dataUpdate: new Date(now - 3600000).toISOString() },
    ts: now - 5000,
  }));
  values.set("dash_v15_missing-data", JSON.stringify({ ts: now - 5000 }));
  values.set("dash_v15_future", JSON.stringify({ d: {}, ts: now + 60000 }));
  values.set("dash_v15_array", JSON.stringify([{ d: {}, ts: now }]));

  assert.equal(context.getCacheMeta("valid").age >= 5000, true);
  assert.equal(context.getCacheMeta("valid").expired, false);
  assert.equal(context.getCacheMeta("valid").sourceTs <= now - 3599000, true);
  assert.equal(context.getCacheMeta("missing-data"), null);
  assert.equal(context.getCacheMeta("future"), null);
  assert.equal(context.getCacheMeta("array"), null);
});

test("cache preserves validated source provenance without breaking legacy envelopes", async () => {
  const values = new Map();
  const context = vm.createContext({
    Date, Object, console: { log() {}, warn() {}, error() {} },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
    document: { querySelector: () => null, querySelectorAll: () => [] },
  });
  context.window = context;
  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  assert.equal(context.DATA_SOURCE_CONTRACTS.ipma.maxObservationAgeMs, 36 * 60 * 60 * 1000);
  vm.runInContext(await readFile("src/cache.js", "utf8"), context);
  vm.runInContext(await readFile("src/ui.js", "utf8"), context);

  assert.equal(context.getMaxObservationAge("ipma_1110600"), 36 * 60 * 60 * 1000);
  assert.equal(context.getMaxObservationAge("fuel_es"), 72 * 60 * 60 * 1000);
  assert.equal(context.getMaxObservationAge("euribor_live_v1"), 75 * 24 * 60 * 60 * 1000);
  assert.equal(context.getMaxObservationAge("hist_fx_USD_90"), null);
  const now = Date.parse("2026-10-29T12:00:00Z");
  assert.equal(context.getObservationFreshness("fuel", now - 73 * 60 * 60 * 1000, now).stale, true);
  assert.equal(context.getObservationFreshness("fuel", now - 24 * 60 * 60 * 1000, now).stale, false);
  assert.equal(context.getObservationFreshness("fuel", now + 60000, now), null);
  assert.equal(context.getReferenceFreshness("2026-09-01", 45, now).stale, true);
  assert.equal(context.getReferenceFreshness("2026-10-01", 120, now).stale, false);
  assert.equal(context.getReferenceFreshness("2027-10-01", 120, now), null);

  const observedAt = Date.now() - 60000;
  assert.equal(context.lsSet("market", { price: 12 }, {
    source: "Provider A", state: "partial", observedAt, reason: "1 symbol missing",
  }), true);
  assert.equal(context.lsGet("market").price, 12);
  const meta = context.getCacheMeta("market");
  assert.equal(meta.dataMeta.source, "Provider A");
  assert.equal(meta.dataMeta.state, "partial");
  assert.equal(meta.sourceTs, observedAt);

  context.lsSet("gateway-stale", { price: 10 }, {
    source: "Gateway", state: "stale", observedAt, reason: "Fornecedor indisponível",
  });
  assert.equal(context.getCacheMeta("gateway-stale").dataMeta.state, "stale");

  context.lsSet("legacy", { value: 1 });
  assert.equal(context.getCacheMeta("legacy").dataMeta, null);
  context.lsSet("future", { value: 2 }, { source: "Provider", observedAt: Date.now() + 60000 });
  assert.equal(context.getCacheMeta("future").dataMeta.source, "Provider");
  assert.equal(context.getCacheMeta("future").sourceTs, null);
});

test("static economic fallback references declare a review period", async () => {
  const context = createBrowserContext();
  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  const policy = context.STATIC_REFERENCE_POLICY;
  assert.deepEqual(Object.keys(policy).sort(), ["agri", "bce-taxas", "cal", "calendario-escolar", "co2", "conflicts", "cp", "div", "erse-tarifas", "euribor", "exp", "gas-eu", "imob", "inf", "press", "rec", "smn", "tax", "transp"]);
  for (const entry of Object.values(policy)) {
    assert.ok(Number.isFinite(Date.parse(entry.observedAt)));
    assert.ok(Number.isFinite(entry.maxAgeDays) && entry.maxAgeDays > 0);
    assert.ok(entry.source.length > 0);
  }
});

test("dashboard profile filters cards without changing preferences and can restore all", async () => {
  const makeCard = id => {
    const classes = new Set();
    return { dataset: { cardId: id }, classList: {
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    } };
  };
  const cards = [makeCard("weather"), makeCard("psi20")];
  const makeButton = profile => ({ dataset: { dashboardProfile: profile }, attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; },
    classList: { toggle() {} }, addEventListener() {},
  });
  const buttons = ["all", "portugal", "markets", "world"].map(makeButton);
  const stored = new Map();
  const context = vm.createContext({
    document: { querySelectorAll(selector) { return selector.includes("main-grid") ? cards : buttons; }, getElementById: () => null },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
  });
  context.window = context;
  vm.runInContext(await readFile("src/ui.js", "utf8"), context);

  assert.equal(context.setDashboardProfile("markets"), "markets");
  assert.equal(cards[0].classList.contains("profile-hidden"), true);
  assert.equal(cards[1].classList.contains("profile-hidden"), false);
  assert.equal(stored.get("dash_v15_dashboard_profile_v1"), "markets");
  context.setDashboardProfile("all");
  assert.equal(cards.some(card => card.classList.contains("profile-hidden")), false);
});

test("data overview groups failing and stale cards by distinct provider", async () => {
  const values = new Map();
  const stored = new Map();
  const items = { innerHTML: "", dataset: {}, addEventListener() {} };
  const panel = {};
  const statuses = [
    { dataset: { state: "error", statusFor: "crypto" }, title: "Fonte: Proxy A · Observado: —", childNodes: [] },
    { dataset: { state: "stale", statusFor: "news-pt" }, title: "Fonte: Proxy A · Observado: ontem", childNodes: [] },
    { dataset: { state: "error", statusFor: "geo" }, title: "Fonte: Proxy B · Observado: —", childNodes: [] },
  ];
  const context = vm.createContext({
    document: {
      getElementById(id) { return id === "dataOverview" ? panel : id === "dataOverviewItems" ? items : values.get(id) || null; },
      querySelectorAll() { return statuses; },
    },
    window: {},
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
  });
  context.window = context;
  ["dataCountProvenance", "dataCountAvailable", "dataCountAttention", "dataCountLoading", "dataCountSourceIssues", "dataSourceHealth"]
    .concat("dataSourceHistory").forEach(id => values.set(id, { textContent: "" }));
  vm.runInContext(await readFile("src/ui.js", "utf8"), context);
  context.updateDataOverview();
  assert.equal(values.get("dataCountSourceIssues").textContent, "2");
  assert.match(values.get("dataSourceHealth").textContent, /Proxy A, Proxy B/);
  assert.match(values.get("dataSourceHealth").textContent, /Verificação às \d{2}:\d{2}/);
  assert.match(values.get("dataSourceHealth").textContent, /cards com erro/);
  assert.equal(values.get("dataCountAttention").textContent, "3");
  assert.match(values.get("dataSourceHistory").textContent, /Histórico local/);
  const history = JSON.parse(stored.get("dash_v15_source_health_history_v1"));
  assert.equal(history.length, 1);
  assert.equal(history[0].attention, 3);
  statuses[0].dataset.state = "loading";
  context.updateDataOverview();
  assert.equal(JSON.parse(stored.get("dash_v15_source_health_history_v1")).length, 1);
});

test("food basket includes the latest verified weekly DECO values", async () => {
  const source = await readFile("src/app.js", "utf8");
  assert.match(source, /\["2026-10-21", 253\.99,/);
  assert.match(source, /\["2026-10-28", 253\.55,/);
  assert.match(source, /\["2025-10-28", 243\.68,/);
  assert.match(source, /data\/cabaz\.json/);
  assert.match(source, /add\(CABAZ_AUTO,"auto"\)/);
});

test("single-flight helper shares concurrent card loads and clears settled work", async () => {
  const context = vm.createContext({
    URL, URLSearchParams,
    location: { protocol: "https:", hostname: "example.test", search: "" },
    window: {},
  });
  context.window = context;
  vm.runInContext(await readFile("src/fetch.js", "utf8"), context);

  let calls = 0;
  let release;
  const task = () => { calls++; return new Promise(resolve => { release = resolve; }); };
  const first = context.runSingleFlight("card:test", task);
  const second = context.runSingleFlight("card:test", task);
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(first, second);
  release("done");
  assert.equal(await first, "done");
  assert.equal(await context.runSingleFlight("card:test", async () => { calls++; return "next"; }), "next");
  assert.equal(calls, 2);
});

test("fuel card loads alongside a cached classic script declaring FUEL_SLUGS", async () => {
  const context = createBrowserContext();
  vm.runInContext('const FUEL_SLUGS = ["cached app"];', context);

  const source = await readFile("src/cards/fuel.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.renderFuel, "function");
  assert.equal(typeof context.getFuelPrefs, "function");
  assert.doesNotThrow(() => vm.runInContext("const APP_FUEL_SLUGS = FUEL_SLUGS;", context));
});

test("weather card replaces the cached global entry point without redeclaration", async () => {
  const context = createBrowserContext();
  vm.runInContext("function loadWeather() {}", context);

  const source = await readFile("src/cards/weather.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadWeather, "function");
  assert.doesNotThrow(() => vm.runInContext("function APP_LOAD_WEATHER() {}", context));
});

test("air quality card loads alongside a cached AQI_EU declaration", async () => {
  const context = createBrowserContext();
  vm.runInContext('const AQI_EU = ["cached app"];', context);

  const source = await readFile("src/cards/air-quality.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadAirQuality, "function");
  assert.doesNotThrow(() => vm.runInContext("const APP_AQI_EU = AQI_EU;", context));
});

test("air quality requests use Open-Meteo variable names and skip the local proxy on Pages", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const times = Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`);
  const hourly = {
    time: times,
    european_aqi: Array(24).fill(18),
    pm10: Array(24).fill(12),
    pm2_5: Array(24).fill(5),
    nitrogen_dioxide: Array(24).fill(11),
    ozone: Array(24).fill(32),
    sulphur_dioxide: Array(24).fill(3),
  };
  const calls = [];
  let savedData = null;
  context.AbortSignal = AbortSignal;
  context.CFG = { IPMA_CITY_ID: 1110600 };
  context.$ = id => id === "aq-body" ? body : null;
  context.skeletonKPIs = () => "loading";
  context.lsGet = () => null;
  context.lsSet = (_key, value) => { savedData = value; };
  context.er = () => "error";
  context.notifyNonCriticalError = () => {};
  context.fetchJsonFirstOk = async (url, _options, _timeout, sources) => {
    calls.push({ url, sources });
    return url.includes("/v1/forecast") ? { hourly: { uv_index: Array(24).fill(2) } } : { hourly };
  };

  const source = await readFile("src/cards/air-quality.js", "utf8");
  vm.runInContext(source, context);
  await context.loadAirQuality();

  const airCall = calls.find(call => call.url.includes("/v1/air-quality"));
  const uvCall = calls.find(call => call.url.includes("/v1/forecast"));
  assert.ok(airCall);
  assert.match(airCall.url, /nitrogen_dioxide%2C/);
  assert.match(airCall.url, /%2Cozone%2Csulphur_dioxide/);
  assert.deepEqual(Array.from(airCall.sources), ["local", "direct"]);
  assert.deepEqual(Array.from(uvCall.sources), ["direct"]);
  assert.equal(savedData.hourly.no2[0], 11);
  assert.equal(savedData.hourly.o3[0], 32);
  assert.equal(savedData.hourly.so2[0], 3);
  assert.match(body.innerHTML, /Qualidade/);
});

test("economic calendar loads alongside cached date data and event handlers", async () => {
  const context = createBrowserContext();
  vm.runInContext('const FOMC_DATES_2026 = ["cached app"]; function switchCal() {}', context);

  const source = await readFile("src/widgets/economic-calendar.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.switchCal, "function");
  assert.equal(typeof context.loadAndRenderCalendar, "function");
  assert.doesNotThrow(() => vm.runInContext("const APP_FOMC_DATES = FOMC_DATES_2026;", context));
});

test("holidays card loads alongside cached globals", async () => {
  const context = createBrowserContext();
  vm.runInContext('const MUNIC = ["cached app"]; function loadHolidays() {}', context);
  const source = await readFile("src/cards/holidays.js", "utf8");
  vm.runInContext(source, context);
  assert.equal(typeof context.loadHolidays, "function");
  assert.equal(typeof context.computeHolidaySummary, "function");
  assert.doesNotThrow(() => vm.runInContext("const APP_MUNIC = MUNIC;", context));
});

test("market stats card replaces its cached global entry point without redeclaration", async () => {
  const context = createBrowserContext();
  vm.runInContext("function loadMarketStats() {}", context);

  const source = await readFile("src/cards/market-stats.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadMarketStats, "function");
  assert.doesNotThrow(() => vm.runInContext("function APP_LOAD_MARKET_STATS() {}", context));
});

test("real estate card keeps its entry points and renders selected tabs", async () => {
  const context = createBrowserContext();
  vm.runInContext('const IMOB_REGIOES = ["cached app"];', context);

  const tabs = [
    { classList: { classes: new Set(["on"]), remove(name) { this.classes.delete(name); }, add(name) { this.classes.add(name); } } },
    { classList: { classes: new Set(), remove(name) { this.classes.delete(name); }, add(name) { this.classes.add(name); } } },
  ];
  const body = { offsetWidth: 360, innerHTML: "" };
  context.setTimeout = () => 0;
  context.document = {
    addEventListener() {},
    querySelectorAll: () => tabs,
    getElementById: id => id === "imob-body" ? body : null,
  };

  const source = await readFile("src/cards/real-estate.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadImob, "function");
  context.switchImob("municipios", tabs[1]);
  assert.match(body.innerHTML, /Lisboa/);
  assert.equal(tabs[0].classList.classes.has("on"), false);
  assert.equal(tabs[1].classList.classes.has("on"), true);
  assert.doesNotThrow(() => vm.runInContext("const APP_IMOB_REGIOES = IMOB_REGIOES;", context));
});

test("fear and greed card replaces its cached entry point and renders cached data", async () => {
  const context = createBrowserContext();
  vm.runInContext("function loadFng() {}", context);

  const body = { innerHTML: "" };
  context.document = { getElementById: id => id === "fng-body" ? body : null };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.lsGet = () => Array.from({ length: 30 }, (_, index) => ({
    value: String(index === 0 ? 80 : 50),
    timestamp: String(Math.floor(Date.now() / 1000) - index * 86400),
  }));
  context.lsSet = () => {};

  const source = await readFile("src/cards/fear-greed.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadFng, "function");
  await context.loadFng();
  assert.match(body.innerHTML, /Ganância Extrema/);
  assert.match(body.innerHTML, /30 dias/);
  assert.doesNotThrow(() => vm.runInContext("function APP_LOAD_FNG() {}", context));
});

test("agriculture card isolates its cached symbol list and renders cached prices", async () => {
  const context = createBrowserContext();
  vm.runInContext('var AGRI_SYMS = ["cached app"]; function loadAgri() {}', context);

  const body = { innerHTML: "" };
  context.document = { getElementById: id => id === "agri-body" ? body : null };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.lsGet = () => Array.from({ length: 6 }, (_, index) => ({
    close: 500 + index,
    chg: index - 2,
    hi: 510 + index,
    lo: 490 + index,
    vol: 1000,
  }));

  const source = await readFile("src/cards/agriculture.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadAgri, "function");
  await context.loadAgri();
  assert.match(body.innerHTML, /Trigo/);
  assert.match(body.innerHTML, /Café/);
  assert.match(body.innerHTML, /500,0/);
  assert.doesNotThrow(() => vm.runInContext('var APP_AGRI_SYMS = AGRI_SYMS;', context));
});

test("agriculture falls back to Yahoo through public proxies and never asks Stooq", async () => {
  const body = { innerHTML: "" };
  let savedCache = null;
  let textRequests = 0;
  const context = createBrowserContext();
  context.AbortSignal = AbortSignal;
  context.$ = id => id === "agri-body" ? body : null;
  context.ld = () => "loading";
  context.lsGet = () => null;
  context.lsSet = (_key, value) => { savedCache = value; };
  context.fetchFirstOk = async url => {
    assert.match(url, /query1\.finance\.yahoo\.com/);
    return { r: Response.json({ chart: { result: [{ meta: {
      regularMarketPrice: 105, previousClose: 100, regularMarketDayHigh: 110, regularMarketDayLow: 90, regularMarketVolume: 5000 } }] } }) };
  };
  context.fetchTextFirstOk = async () => { textRequests++; return ""; };

  const source = await readFile("src/cards/agriculture.js", "utf8");
  assert.doesNotMatch(source, /stooq/i);
  vm.runInContext(source, context);
  await context.loadAgri(true);

  assert.equal(textRequests, 0);
  assert.equal(savedCache[0].close, 105);
  assert.equal(savedCache[0].chg, 5);
  assert.equal(savedCache[0].hi, 110);
  assert.equal(savedCache[0].lo, 90);
  assert.equal(savedCache[0].vol, 5000);
  assert.match(body.innerHTML, /105,0/);
  assert.match(body.innerHTML, /5,00%/);

  context.fetchFirstOk = async () => { throw new Error("sem rede"); };
  await context.loadAgri(true);
  assert.match(body.innerHTML, /referência de 30\/12\/2026/);
  assert.doesNotMatch(body.innerHTML, /▲|▼/);

  context.lsGet = () => [1, 2, 3, 4, 5, 6].map(() => ({ close: 83, chg: -5, hi: 90, lo: 88, vol: 1 }));
  await context.loadAgri(false);
  assert.match(body.innerHTML, /variação por confirmar/);
  assert.doesNotMatch(body.innerHTML, /90,0/);

  context.lsGet = () => [1, 2, 3, 4, 5, 6].map(() => ({ close: 83, chg: null, chgUnknown: true, hi: 90, lo: 80, vol: 1 }));
  await context.loadAgri(false);
  assert.match(body.innerHTML, /variação por confirmar/);
  assert.doesNotMatch(body.innerHTML, /▲|▼/);
});

test("exports card renders both views and ignores unknown modes", async () => {
  const context = createBrowserContext();
  vm.runInContext('var EXP_DATA = { cached: true }; var EXP_MODE = "cached";', context);

  const body = { innerHTML: "" };
  const buttons = [
    { classList: { remove() {}, add() {} } },
    { classList: { remove() {}, add() {} } },
  ];
  context.document = {
    querySelectorAll: () => buttons,
    getElementById: id => id === "exp-body" ? body : null,
  };
  context.$ = id => context.document.getElementById(id);

  const source = await readFile("src/cards/exports.js", "utf8");
  vm.runInContext(source, context);

  context.renderExp();
  assert.match(body.innerHTML, /Espanha/);
  context.switchExp("produtos", buttons[1]);
  assert.match(body.innerHTML, /Fornecimentos industriais/);
  const productsView = body.innerHTML;
  context.switchExp("unknown", buttons[0]);
  assert.equal(body.innerHTML, productsView);
  assert.doesNotThrow(() => vm.runInContext('var APP_EXP_DATA = EXP_DATA;', context));
});

test("public debt card renders country and updated 2014–2025 trend views", async () => {
  const context = createBrowserContext();
  vm.runInContext('var DIV_PAISES = ["cached app"]; var DIV_TREND = [];', context);

  const body = { innerHTML: "" };
  const buttons = [
    { classList: { remove() {}, add() {} } },
    { classList: { remove() {}, add() {} } },
  ];
  context.document = {
    querySelectorAll: () => buttons,
    getElementById: id => id === "div-body" ? body : null,
  };
  context.$ = id => context.document.getElementById(id);

  const source = await readFile("src/cards/public-debt.js", "utf8");
  vm.runInContext(source, context);

  context.renderDiv();
  assert.match(body.innerHTML, /Portugal/);
  context.switchDiv("trend", buttons[1]);
  assert.match(body.innerHTML, /2014–2025/);
  assert.match(body.innerHTML, />24</);
  const trendView = body.innerHTML;
  context.switchDiv("unknown", buttons[0]);
  assert.equal(body.innerHTML, trendView);
  assert.doesNotThrow(() => vm.runInContext('var APP_DIV_PAISES = DIV_PAISES;', context));
});

test("recession card describes spread readings precisely and recovers from invalid cache", async () => {
  const context = createBrowserContext();
  vm.runInContext('const REC_TREND_PREF_KEY = "cached app"; function loadRec() {}', context);

  const body = { innerHTML: "" };
  context.document = { getElementById: id => id === "rec-body" ? body : null };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.PFX = "test_";
  context.localStorage = { getItem: () => null, setItem() {} };
  context._lastN = (values, length) => values.slice(-length);
  context.lsGet = () => [["invalid-date", NaN]];

  const source = await readFile("src/cards/recession.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadRec, "function");
  assert.equal(typeof context.setRecTrendDays, "function");
  await context.loadRec();
  assert.match(body.innerHTML, /valores de reserva/);
  assert.match(body.innerHTML, /Leituras negativas/);
  assert.match(body.innerHTML, /Curva normalizada/);
  assert.doesNotMatch(body.innerHTML, /mercados não sinalizam recessão iminente/);
  context.lsGet = () => [["2023-06-29", -1.02], ["2023-06-30", -1.06]];
  await context.loadRec();
  assert.match(body.innerHTML, /Curva invertida[\s\S]*indicador é historicamente associado/);
  assert.doesNotThrow(() => vm.runInContext('const APP_REC_PREF = REC_TREND_PREF_KEY;', context));
});

test("air traffic card escapes OpenSky text and lists only airports on the map", async () => {
  const context = createBrowserContext();
  vm.runInContext('const AIRPORTS = ["cached app"]; function loadAir() {}', context);

  const body = { innerHTML: "" };
  const tip = { style: {} };
  const canvasContext = {
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, closePath() {},
    fill() {}, arc() {}, save() {}, translate() {}, rotate() {}, restore() {}, fillText() {},
    createRadialGradient() { return { addColorStop() {} }; },
  };
  const canvas = {
    parentElement: { offsetWidth: 600 },
    getBoundingClientRect: () => ({ width: 600, height: 260, left: 0, top: 0 }),
    getContext: () => canvasContext,
  };
  const now = Math.floor(Date.now() / 1000);
  const states = [
    ["abc123", '<img src=x onerror="alert(1)">', "<svg/onload=alert(2)>", now, now, -8.47, 40.15, 8000, false, 200, 90, 1],
    ["def456", "TAP123", "Portugal", now, now, -8.4, 40, null, true, 0, null, null],
  ];
  context.document = {
    getElementById: id => ({ "air-body": body, "air-map-canvas": canvas, "air-map-tip": tip })[id] || null,
  };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.lsGet = () => ({ live: true, ts: Date.now(), states });
  context.IS_LOCAL_DEV = false;
  context.window._topoCache = { features: [] };

  const source = await readFile("src/cards/air-traffic.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadAir, "function");
  await context.loadAir();
  assert.match(body.innerHTML, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(body.innerHTML, /&lt;svg\/onload=alert\(2\)&gt;/);
  assert.doesNotMatch(body.innerHTML, /<img src=x/);
  assert.match(body.innerHTML, /CBP/);
  assert.doesNotMatch(body.innerHTML, />COR</);
  assert.doesNotMatch(body.innerHTML, />PDL</);
  assert.doesNotThrow(() => vm.runInContext("const APP_AIRPORTS = AIRPORTS;", context));
});

test("air traffic card uses the gateway and shows no outdated statistics when it fails", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  context.document = { getElementById: id => (id === "air-body" ? body : null) };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.lsGet = () => null;
  context.lsSet = () => {};
  const requested = [];
  context.window.dataApiUrl = path => `https://gw.test/${path}`;
  context.fetchFirstOk = async url => { requested.push(url); return { r: { ok: false, json: async () => ({}) } }; };
  const source = await readFile("src/cards/air-traffic.js", "utf8");
  vm.runInContext(source, context);
  await context.loadAir(true);
  assert.deepEqual(requested, ["https://gw.test/v1/air"]);
  assert.match(body.innerHTML, /em direto indisponível/);
  assert.doesNotMatch(body.innerHTML, /2024/);
});

test("air traffic card only flags data as late from 5 minutes", async () => {
  const render = async ageMs => {
    const context = createBrowserContext();
    const body = { innerHTML: "" };
    context.document = { getElementById: id => (id === "air-body" ? body : null) };
    context.$ = id => context.document.getElementById(id);
    context.ld = () => "loading";
    context.lsGet = () => ({ live: true, ts: Date.now() - ageMs, states: [["abc123", "TAP1", "Portugal", null, null, -9, 39, 9000, false, 200, 90, 0]] });
    vm.runInContext(await readFile("src/cards/air-traffic.js", "utf8"), context);
    await context.loadAir();
    return body.innerHTML;
  };
  assert.match(await render(4 * 60 * 1000), /🟢 Live · 4min/);
  assert.match(await render(6 * 60 * 1000), /🟠 Atrasado · 6min/);
});

test("market indicators come from the gateway only; a missing symbol shows no value", async () => {
  const body = { innerHTML: "" };
  const context = vm.createContext({
    Date, Number, String, Math, Array,
    $: id => (id === "mstats-body" ? body : null),
    skeletonKPIs: () => "",
    lsGet: () => null,
    lsSet() {},
  });
  context.window = context;
  context.dataApiUrl = path => `https://gw.test/${path}`;
  context.fetchFirstOk = async url => {
    assert.equal(url, "https://gw.test/v1/indicators");
    return { r: { ok: true, json: async () => ({ quotes: [
      { symbol: "^VIX", price: 31.2, prev: 35.9, hi: 33, lo: 30 },
      { symbol: "GC=F", price: 3618, prev: 3515, hi: 3620, lo: 3500 },
      { symbol: "SI=F", price: 42.14, prev: 41.04 },
      { symbol: "^GSPC", price: 6910.39, prev: 7176, hi: 7100, lo: 6900 },
      { symbol: "CL=F", price: 82.14, prev: 83.98, hi: 84, lo: 82 },
      { symbol: "NG=F", price: null, prev: null },
    ] }) } };
  };
  vm.runInContext(await readFile("src/cards/market-stats.js", "utf8"), context);
  await context.loadMarketStats(true);
  assert.doesNotMatch(await readFile("src/cards/market-stats.js", "utf8"), /fetchStooq/);
  assert.match(body.innerHTML, /Yahoo 5\/6/);
  assert.match(body.innerHTML, /\$3[\s.\u00a0]?618,00/);
  assert.match(body.innerHTML, /\$42,140/, "decimal comma and fixed decimals below 1000 too");
  assert.doesNotMatch(body.innerHTML, /\$42\.14/);
  assert.doesNotMatch(body.innerHTML, /gold-api/);
});

test("Ormuz card shows PortWatch transits and marks a saved copy as stale", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  context.document = { getElementById: id => (id === "ormuz-body" ? body : null) };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.PFX = "dash_";
  const store = new Map();
  context.localStorage = { getItem: k => store.get(k) ?? null };
  context.lsGet = () => null;
  context.lsSet = (k, d) => store.set(`dash_${k}`, JSON.stringify({ d }));
  const day = (offset, total) => ({ attributes: {
    date: new Date(Date.UTC(2026, 10, 29) - offset * 86400000).toISOString().slice(0, 10),
    n_total: total, n_tanker: total / 2, n_dry_bulk: total / 2,
  } });
  const features = Array.from({ length: 400 }, (_, i) => day(i, i < 30 ? 2 : 60));
  features.push({ attributes: { date: "<img src=x>", n_total: 5 } }, { attributes: { date: "2026-11-30", n_total: null } });
  context.fetchJsonFirstOk = async () => ({ features });
  vm.runInContext('window.nf = (v, d) => Number(v).toFixed(d);', context);
  vm.runInContext(await readFile("src/cards/ormuz.js", "utf8"), context);

  const summary = context.summarizeOrmuz(context.parsePortWatch({ features }));
  assert.equal(summary.last.day, "2026-11-29");
  assert.equal(summary.avg7, 2);
  assert.equal(summary.yearAgo, 60);
  assert.equal(summary.monthTotal, 60);
  assert.equal(summary.types.find(t => t.key === "tanker").pct, 50);

  await context.loadOrmuz();
  assert.match(body.innerHTML, /29\/11\/2026/);
  assert.match(body.innerHTML, /-97%/);
  assert.doesNotMatch(body.innerHTML, /<img src=x|cópia guardada|Simulação/);

  context.fetchJsonFirstOk = async () => { throw new Error("offline"); };
  await context.loadOrmuz(true);
  assert.match(body.innerHTML, /cópia guardada/);
  store.clear();
  await context.loadOrmuz(true);
  assert.match(body.innerHTML, /não respondeu e não há dados guardados/);
});

test("CO2 card falls back to the fixed reference mix when Eurostat is unavailable", async () => {
  const context = createBrowserContext();
  vm.runInContext('const CO2_F = ["cached app"];', context);
  const body = { innerHTML: "" };
  const src = { textContent: "" };
  context.document = { getElementById: id => (id === "co2-body" ? body : id === "co2Src" ? src : null) };
  context.$ = id => context.document.getElementById(id);
  context.ld = () => "loading";
  context.console = { debug() {} };
  context.lsGet = () => null;
  context.lsSet = () => { throw new Error("nothing to cache"); };
  context.fetchJsonFirstOk = async () => { throw new Error("offline"); };

  const source = await readFile("src/cards/co2.js", "utf8");
  vm.runInContext(source, context);
  await context.loadCO2();
  assert.match(body.innerHTML, /Produção elétrica por fonte · Portugal · nov 2025–out 2026/);
  assert.match(body.innerHTML, /comparação UE \(estimativa, nov 2025–out 2026\)/);
  assert.match(src.textContent, /valores fixos/);
  assert.doesNotThrow(() => vm.runInContext("const APP_CO2_F = CO2_F;", context));
});

test("CO2 card estimates intensity, mix and EU rank from Eurostat monthly production", async () => {
  const context = createBrowserContext();
  context.window = context;
  vm.runInContext(await readFile("src/cards/co2.js", "utf8"), context);
  const geos = ["PT", "SE", "PL"];
  const siecs = ["TOTAL", "RA000", "RA100", "RA300", "RA400", "CF_R", "G3000", "O4000XBIO", "C0000"];
  const times = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, "0")}`);
  const per = {
    PT: { TOTAL: 100, RA000: 80, RA100: 30, RA300: 25, RA400: 20, CF_R: 5, G3000: 18, O4000XBIO: 2, C0000: 0 },
    SE: { TOTAL: 100, RA000: 70, RA100: 45, RA300: 25, RA400: 0, CF_R: 0, G3000: 1, O4000XBIO: 0, C0000: 0 },
    PL: { TOTAL: 100, RA000: 30, RA100: 2, RA300: 20, RA400: 8, CF_R: 0, G3000: 10, O4000XBIO: 0, C0000: 60 },
  };
  const value = {};
  geos.forEach((g, gi) => siecs.forEach((s, si) => times.forEach((t, ti) => {
    value[String((gi * siecs.length + si) * times.length + ti)] = per[g][s];
  })));
  const index = list => Object.fromEntries(list.map((k, i) => [k, i]));
  const m = context.parseEurostatMix({
    id: ["geo", "siec", "time"], size: [geos.length, siecs.length, times.length], value,
    dimension: { geo: { category: { index: index(geos) } }, siec: { category: { index: index(siecs) } }, time: { category: { index: index(times) } } },
  });
  assert.equal(m.period.from, "2025-01");
  assert.equal(m.period.to, "2025-12");
  assert.equal(Math.round(m.intensity), Math.round(0.18 * 370 + 0.02 * 750));
  assert.equal(Math.round(m.renPct), 80);
  assert.equal(m.rank, 2, "SE (3,7 g) < PT (81,6 g) < PL (607 g)");
  assert.equal(m.rankOf, 3);
  assert.equal(m.mix[0].n, "Hídrica");
  assert.ok(!m.mix.some(x => x.n === "Carvão"), "sources without production are left out");
  assert.equal(JSON.stringify(m.compare.map(x => x.n)), JSON.stringify(["PT", "PL"]), "countries without data are left out of the comparison");
  assert.equal(context.parseEurostatMix({}), null);
});

test("transport card shows current urban reference fares and avoids claiming live service status", async () => {
  const context = createBrowserContext("2026-12-28T12:00:00Z");
  vm.runInContext("function loadTransp() {} function switchTr() {}", context);
  const body = { innerHTML: "" };
  const passes = { style: {} };
  const schedules = { style: {} };
  const buses = { style: {} };
  const tabs = [0, 1, 2].map(() => ({
    classList: {
      classes: new Set(),
      remove(name) { this.classes.delete(name); },
      add(name) { this.classes.add(name); },
    },
  }));
  context.document = {
    getElementById: id => ({
      "transp-body": body,
      "tr-passes": passes,
      "tr-horarios": schedules,
      "tr-autocarros": buses,
    })[id] || null,
    querySelectorAll: () => tabs,
  };

  const source = await readFile("src/cards/transport.js", "utf8");
  vm.runInContext(source, context);
  assert.equal(typeof context.loadTransp, "function");
  assert.equal(typeof context.switchTr, "function");
  context.loadTransp();
  assert.match(body.innerHTML, /Passe Navegante 2026/);
  assert.match(body.innerHTML, /1,90€/);
  assert.match(body.innerHTML, /7,25€/);
  assert.match(body.innerHTML, /1,40€/);
  assert.match(body.innerHTML, /consultar tarifa/i);
  assert.match(body.innerHTML, /estado operacional e os avisos de greve da CP e do Metro não são consultados em direto/);
  assert.match(body.innerHTML, /alertas da Carris Metropolitana estão no separador/);
  assert.doesNotMatch(body.innerHTML, /Sem greves anunciadas|Circulação normal|Passe Alentejo/);

  context.switchTr("horarios", tabs[1]);
  assert.equal(passes.style.display, "none");
  assert.equal(schedules.style.display, "");
  assert.equal(buses.style.display, "none");
  assert.equal(tabs[1].classList.classes.has("on"), true);
});

test("press card renders RSF 2026 separately from EIU data and avoids cached scope collisions", async () => {
  const context = createBrowserContext();
  vm.runInContext('const RSF = ["cached app"]; const EIU = ["cached app"];', context);
  const body = { innerHTML: "" };
  context.document = { getElementById: id => id === "press-body" ? body : null };

  const source = await readFile("src/cards/press.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadPress, "function");
  context.loadPress();
  assert.match(body.innerHTML, /RSF 2026/);
  assert.match(body.innerHTML, /Portugal[\s\S]*?#10[\s\S]*?83,71/);
  assert.match(body.innerHTML, /EIU 2025/);
  assert.match(body.innerHTML, /Distribuição global RSF 2026/);
  assert.match(body.innerHTML, /Score por região RSF 2024/);
  assert.doesNotThrow(() => vm.runInContext("const APP_RSF = RSF; const APP_EIU = EIU;", context));
});

test("minimum wage card uses comparable 2026 Eurostat amounts and explains Portugal's 14 payments", async () => {
  const context = createBrowserContext("2026-12-28T12:00:00Z");
  vm.runInContext('const SMN_HIST = ["cached app"]; const SMN_EU = ["cached app"]; const IPC = ["cached app"];', context);
  const body = { innerHTML: "" };
  context.document = { getElementById: id => id === "smn-body" ? body : null };

  const source = await readFile("src/cards/smn.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadSMN, "function");
  context.loadSMN();
  assert.match(body.innerHTML, /SMN legal Portugal 2026/);
  assert.match(body.innerHTML, /Comparação UE · Eurostat jan\. 2026/);
  assert.match(body.innerHTML, /Portugal[\s\S]*?1073€/);
  assert.match(body.innerHTML, /920€ × 14[\s\S]*?1073€ brutos\/mês/);
  assert.match(body.innerHTML, /Espanha: dado de 2025/);
  assert.doesNotMatch(body.innerHTML, /custo de vida estimado|IPC por categoria/);
  assert.doesNotThrow(() => vm.runInContext("const APP_SMN_HIST = SMN_HIST; const APP_SMN_EU = SMN_EU;", context));
});

test("minimum wage footer stops citing the 2026 decree once the card shows 2027", async () => {
  const source = await readFile("src/cards/smn.js", "utf8");
  for (const [now, cites] of [["2026-12-31T12:00:00Z", true], ["2027-01-01T09:00:00Z", false]]) {
    const context = createBrowserContext(now);
    const body = { innerHTML: "" };
    const law = { textContent: "RMMG legal: Decreto-Lei n.º 139/2025", removeAttribute() {} };
    context.document = { getElementById: id => id === "smn-body" ? body : id === "smn-lei" ? law : null };
    vm.runInContext(source, context);
    context.loadSMN();
    assert.equal(/139\/2025/.test(law.textContent), cites, now);
  }
});

test("inflation card renders a valid cache without recursively invoking its loader", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  let fetchCalls = 0;
  let requestedCacheKey = "";
  context.$ = () => body;
  context.INFLATION_FALLBACK = [{ m: "Set 2026", pt: 3.6, eu: 3.8 }];
  context.lsGet = key => {
    requestedCacheKey = key;
    return {
    source: "eurostat_live",
    rows: [
      { m: "Set 2026", pt: 3.6, eu: 3.8 },
      { m: "Ago 2026", pt: 3.6, eu: 3.2 },
      { m: "Jul 2026", pt: 3.6, eu: 2.9 },
    ],
    };
  };
  context.lsSet = () => {};
  context.fetch = async () => {
    fetchCalls++;
    throw new Error("unexpected network request");
  };
  context.AbortSignal = { timeout: () => undefined };
  context.console = { log() {}, warn() {} };

  const source = await readFile("src/cards/inflation.js", "utf8");
  vm.runInContext(source, context);
  await context.initInflation();

  assert.match(body.innerHTML, /Portugal · IHPC/);
  assert.match(body.innerHTML, /Eurostat · Set 2026/);
  assert.match(body.innerHTML, /estimativas rápidas do INE/);
  assert.equal(fetchCalls, 0);
  assert.equal(requestedCacheKey, "inflation_eurostat_v2");
});

test("inflation parser uses JSON-stat dimension strides and EA21 for 2026", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  const periods = ["2025-12", "2026-01", "2026-08", "2026-09"];
  const countries = ["PT", "EA20", "EA21"];
  const values = {};
  const rowsByCountry = {
    PT: [1.9, 2.0, 3.6, 3.6],
    EA20: [2.0, 1.7, 3.1, 3.7],
    EA21: [2.0, 2.1, 3.2, 3.8],
  };
  countries.forEach((country, geoIndex) => {
    periods.forEach((_, timeIndex) => {
      values[geoIndex * periods.length + timeIndex] = rowsByCountry[country][timeIndex];
    });
  });
  const responseData = {
    id: ["geo", "time"],
    size: [countries.length, periods.length],
    dimension: {
      geo: { category: { index: Object.fromEntries(countries.map((country, index) => [country, index])) } },
      time: { category: { index: Object.fromEntries(periods.map((period, index) => [period, index])) } },
    },
    value: values,
  };

  context.$ = () => body;
  context.INFLATION_FALLBACK = [{ m: "Set 2026", pt: 3.6, eu: 3.8 }];
  context.lsGet = () => null;
  context.lsSet = () => {};
  context.fetch = async url => ({
    ok: true,
    async json() {
      assert.match(url, /geo=EA21/);
      return responseData;
    },
  });
  context.fetchJsonFirstOk = async (_url, _options, _timeoutMs, _sources, validateJson) => {
    const response = await context.fetch(_url);
    const json = await response.json();
    if (validateJson && !validateJson(json)) throw new Error("invalid test response");
    return json;
  };
  context.AbortSignal = { timeout: () => undefined };
  context.console = { log() {}, warn() {} };

  const source = await readFile("src/cards/inflation.js", "utf8");
  vm.runInContext(source, context);
  await context.initInflation(true);

  assert.match(body.innerHTML, /3,6<span/);
  assert.match(body.innerHTML, /3,8<span/);
  assert.match(body.innerHTML, /Jan 2026[\s\S]*?2,1%/);
  assert.doesNotMatch(body.innerHTML, /Jan 2026[\s\S]*?1\.7%/);
  assert.doesNotThrow(() => vm.runInContext("const APP_INFLATION = INFLATION_FALLBACK;", context));
});

test("Euribor card ignores an incomplete cache and renders the configured fallback", async () => {
  const body = { innerHTML: "" };
  const context = vm.createContext({
    AbortSignal,
    Date,
    Intl,
    PFX: "dash_",
    URLSearchParams,
    console: { log() {}, warn() {} },
    document: { getElementById: id => id === "euri-body" ? body : null },
    location: { search: "" },
    localStorage: { getItem: () => null },
    addToHistory() {},
    lsGet: () => ({ updated: "cache corrompida" }),
    lsSet() {},
  });
  context.window = context;

  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  vm.runInContext(await readFile("src/cards/euribor.js", "utf8"), context);
  await context.initEuribor();

  const fallback = vm.runInContext("EURIBOR_FALLBACK", context);
  assert.match(body.innerHTML, /BCE · médias mensais \(ref\. estática\)/);
  assert.ok(body.innerHTML.includes(nf(fallback.rates.find(r => r.term === "3M").val, 3)));
  assert.doesNotMatch(body.innerHTML, /NaN|undefined/);
});

test("FX card rejects malformed cached rates and sanitizes trend preferences", async () => {
  const body = { innerHTML: "" };
  const values = new Map();
  let cacheWrite = null;
  let fetchCount = 0;
  const context = vm.createContext({
    Intl,
    PFX: "dash_",
    console: { log() {}, warn() {} },
    document: { getElementById: () => null },
    localStorage: {
      getItem: key => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
    },
    $: selector => selector === "fx-body" ? body : ({ value: "1" }),
    skeletonKPIs: () => "loading",
    lsGet: key => key === "fx" ? { date: "invalida", rates: { USD: "not-a-rate" } } : null,
    lsSet: (key, value) => { cacheWrite = { key, value }; },
    fetchJsonFirstOk: async url => {
      fetchCount++;
      assert.match(url, /frankfurter\.dev/);
      return {
        date: "2026-10-12",
        rates: { USD: 1.1, GBP: 0.8, CHF: 0.9, JPY: 170, BRL: 6.2, CNY: 7.8, AED: 4, CAD: 1.5 },
      };
    },
    addToHistory() {},
    renderTrendChart() {},
    _lastN: rows => rows,
    _setOnByDataAttr() {},
    getHistory: () => [],
    er: () => "error",
    notifyNonCriticalError() {},
  });
  context.window = context;
  vm.runInContext('const FX_PAIRS = ["cached app"];', context);

  vm.runInContext(await readFile("src/cards/fx.js", "utf8"), context);
  await context.loadFX();
  context.setFXTrendCode('<img src=x onerror=alert(1)>');
  context.setFXTrendDays(999);

  assert.equal(fetchCount, 1);
  assert.equal(cacheWrite.key, "fx");
  assert.equal(cacheWrite.value.rates.USD, 1.1);
  assert.match(body.innerHTML, /1,1000/);
  assert.match(body.innerHTML, /1 EUR = 1,1000/, "reference line uses the decimal comma too");
  assert.match(body.innerHTML, /170,00/, "JPY keeps two decimals");
  assert.doesNotMatch(body.innerHTML, /1 EUR = 1\.1000/);
  assert.match(body.innerHTML, /de 12\/10\/2026/);
  assert.deepEqual(JSON.parse(values.get("dash_fx_trend_pref_v1")), { code: "USD", days: 30 });
  assert.doesNotThrow(() => vm.runInContext("const APP_FX_PAIRS = FX_PAIRS;", context));
});

test("crypto card rejects malformed cache and restricts trend selections", async () => {
  const body = { innerHTML: "" };
  const values = new Map();
  let cacheWrite = null;
  let fetchCalls = 0;
  const context = vm.createContext({
    Intl,
    PFX: "dash_",
    console: { log() {}, warn() {} },
    document: { getElementById: () => null },
    localStorage: {
      getItem: key => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
    },
    $: selector => selector === "crypto-body" ? body : null,
    skeletonKPIs: () => "loading",
    lsGet: key => key === "cg" ? { bitcoin: { eur: "bad" } } : null,
    lsSet: (key, value) => { cacheWrite = { key, value }; },
    fetchFirstOk: async () => {
      fetchCalls++;
      return {
        r: {
          ok: true,
          async json() { return { bitcoin: { eur: 65000, eur_24h_change: -1.25 } }; },
        },
      };
    },
    addToHistory() {},
    fmtP: value => Number(value).toFixed(2),
    chg: value => `${value}%`,
    er: () => "error",
    notifyNonCriticalError() {},
  });
  context.window = context;
  vm.runInContext('const CRYPTO_IDS = ["cached app"];', context);

  vm.runInContext(await readFile("src/cards/crypto.js", "utf8"), context);
  await context.loadCrypto();
  context.setCryptoTrendCoin('<img src=x onerror=alert(1)>');
  context.setCryptoTrendDays(999);

  assert.equal(fetchCalls, 1);
  assert.equal(cacheWrite.key, "cg");
  assert.equal(cacheWrite.value.bitcoin.eur, 65000);
  assert.match(body.innerHTML, /Bitcoin/);
  assert.deepEqual(JSON.parse(values.get("dash_crypto_trend_pref_v1")), { coinId: "bitcoin", days: 30 });
  assert.doesNotThrow(() => vm.runInContext("const APP_CRYPTO_IDS = CRYPTO_IDS;", context));
});

test("PSI 20 card refreshes an invalid quote cache and validates fetched records", async () => {
  const body = { innerHTML: "" };
  let fetchCalls = 0;
  let cacheWrite = null;
  const context = vm.createContext({
    Date,
    Intl,
    PFX: "dash_",
    console: { log() {}, warn() {} },
    document: { getElementById: id => id === "psi20-body" ? body : null },
    localStorage: { getItem: () => null },
    lsGet: key => key === "psi20_v2" ? { indices: [], stocks: [], live: true } : null,
    lsSet: (key, value) => { cacheWrite = { key, value }; },
    fetchWithCORS: async () => {
      fetchCalls++;
      return {
        async json() {
          return { chart: { result: [{ meta: {
            regularMarketPrice: 100,
            previousClose: 99,
            regularMarketDayHigh: 101,
            regularMarketDayLow: 98,
            regularMarketVolume: 1000,
          } }] } };
        },
      };
    },
    fetchStooqMulti: async () => ({}),
    fetchStooqDailySeries: async () => [],
    _lastN: rows => rows,
    _setOnByDataAttr() {},
    addToHistory() {},
    renderTrendChart() {},
    ld: () => "loading",
  });
  context.window = context;

  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  vm.runInContext('const PSI20_TREND_PREF_KEY = "cached app";', context);
  vm.runInContext(await readFile("src/cards/psi20.js", "utf8"), context);
  await context.loadPSI20();

  assert.equal(fetchCalls, context.EU_INDICES.length + context.PSI20_CONST.length);
  assert.equal(cacheWrite.key, "psi20_v2");
  assert.equal(cacheWrite.value.live, true);
  assert.match(body.innerHTML, /PSI 20 · Lisboa/);
  assert.doesNotThrow(() => vm.runInContext("const APP_PSI20_TREND_PREF_KEY = PSI20_TREND_PREF_KEY;", context));
});

test("PSI 20 queries Yahoo directly for every symbol the gateway did not return", async () => {
  const body = { innerHTML: "" };
  const yahooUrls = [];
  let cacheWrite = null;
  const context = vm.createContext({
    Date,
    Intl,
    PFX: "dash_",
    console: { log() {}, warn() {} },
    document: { getElementById: id => id === "psi20-body" ? body : null },
    localStorage: { getItem: () => null },
    lsGet: () => null,
    lsSet: (key, value) => { cacheWrite = { key, value }; },
    fetchWithCORS: async url => {
      yahooUrls.push(url);
      return { json: async () => ({ chart: { result: [{ meta: {
        regularMarketPrice: 100, previousClose: 99, regularMarketDayHigh: 101, regularMarketDayLow: 98, regularMarketVolume: 1000 } }] } }) };
    },
    _lastN: rows => rows,
    _setOnByDataAttr() {},
    addToHistory() {},
    renderTrendChart() {},
    ld: () => "loading",
  });
  context.window = context;

  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  const source = await readFile("src/cards/psi20.js", "utf8");
  assert.doesNotMatch(source, /fetchStooq/);
  vm.runInContext(source, context);
  await context.loadPSI20();

  assert.equal(yahooUrls.length, context.EU_INDICES.length + context.PSI20_CONST.length, "no gateway configured: all symbols via Yahoo");
  assert.ok(yahooUrls.every(u => u.startsWith("https://query1.finance.yahoo.com/v8/finance/chart/")));
  assert.equal(cacheWrite.value.live, true);
  assert.match(body.innerHTML, /YAHOO/);
  assert.match(body.innerHTML, /Yahoo Finance/);
  assert.doesNotMatch(body.innerHTML, /Stooq|FALLBACK/);
});


test("PSI 20 takes quotes and history from the markets gateway before Stooq or Yahoo", async () => {
  const body = { innerHTML: "" };
  const canvas = {}, status = { textContent: "", innerHTML: "" }, days = {};
  let stooqCalls = 0, yahooCalls = 0, gatewayCalls = 0, cacheWrite = null, chartRows = null;
  const context = vm.createContext({
    Date, Intl, PFX: "dash_",
    console: { log() {}, warn() {} },
    document: { getElementById: id => ({ "psi20-body": body, psi20TrendCanvas: canvas, psi20TrendStatus: status, psi20TrendDays: days })[id] || null },
    localStorage: { getItem: () => null, setItem() {} },
    lsGet: () => null,
    lsSet: (key, value) => { cacheWrite = { key, value }; },
    fetchWithCORS: async () => { yahooCalls++; throw new Error("not needed"); },
    fetchStooqMulti: async () => { stooqCalls++; return {}; },
    fetchStooqDailySeries: async () => { stooqCalls++; return []; },
    _lastN: rows => rows,
    _setOnByDataAttr() {},
    addToHistory() {},
    renderTrendChart: (_canvas, rows) => { chartRows = rows; },
    ld: () => "loading",
  });
  context.window = context;
  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  const symbols = [...context.EU_INDICES, ...context.PSI20_CONST].map(s => s.yf);
  const series = Array.from({ length: 20 }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, value: 9000 + i }));
  context.dataApiUrl = path => `https://gw.test/${path}`;
  context.fetchFirstOk = async url => {
    gatewayCalls++;
    assert.equal(url, "https://gw.test/v1/markets");
    return { r: { ok: true, json: async () => ({ quotes: symbols.map(symbol => ({
      symbol, price: 100, prev: 98, hi: 101, lo: 97, volume: 5,
      ...(symbol === "PSI20.LS" ? { price: 9323, prev: 9280, hi: 9330, lo: 9270, series } : {}),
    })), _meta: { source: "Yahoo Finance", state: "live" } }) } };
  };
  vm.runInContext(await readFile("src/cards/psi20.js", "utf8"), context);
  await context.loadPSI20();
  await new Promise(resolve => setTimeout(resolve, 10)); // o gráfico arranca depois do card

  assert.equal(stooqCalls, 0);
  assert.equal(yahooCalls, 0);
  assert.equal(gatewayCalls, 1, "card and chart share one gateway request");
  assert.equal(cacheWrite.value.live, true);
  assert.equal(cacheWrite.value.indices[0].price, 9323);
  assert.match(body.innerHTML, /9323/);
  assert.equal(chartRows.length, 20);
});

test("PSI 20 hides static fallback prices and marks its card header unavailable", async () => {
  const body = { innerHTML: "" };
  const header = { className: "", textContent: "", title: "" };
  const context = vm.createContext({
    Date,
    Intl,
    PFX: "dash_",
    console: { log() {}, warn() {} },
    document: { getElementById: id => id === "psi20-body" ? body : id === "psi20-header-status" ? header : null },
    localStorage: { getItem: () => null },
    lsGet: () => null,
    lsSet() {},
    fetchWithCORS: async () => { throw new Error("quote unavailable"); },
    fetchStooqMulti: async () => ({}),
    fetchStooqDailySeries: async () => [],
    getLisbonMarketContext: () => ({ state: "open", label: "Sessão normal aberta" }),
    _lastN: rows => rows,
    _setOnByDataAttr() {},
    addToHistory() {},
    renderTrendChart() {},
    ld: () => "loading",
  });
  context.window = context;

  vm.runInContext(await readFile("src/config.js", "utf8"), context);
  vm.runInContext(await readFile("src/cards/psi20.js", "utf8"), context);
  await context.loadPSI20();

  assert.equal(header.textContent, "Fonte indisponível");
  assert.match(header.title, /sessão aberta/);
  assert.match(header.className, /warn/);
  assert.match(body.innerHTML, /Cotação indisponível/);
  assert.match(body.innerHTML, /sem cotação atual/);
  assert.doesNotMatch(body.innerHTML, /4\.12€/);
});

test("CoinGecko uses its direct CORS endpoint before public proxies", async () => {
  const requests = [];
  let saved = null;
  const body = { innerHTML: "" };
  const context = vm.createContext({
    AbortSignal, Date, Intl, PFX: "dash_", URL, URLSearchParams,
    document: { getElementById: () => null },
    localStorage: { getItem: () => null },
    $: id => id === "crypto-body" ? body : null,
    skeletonKPIs: () => "loading",
    chg: value => `${value}%`,
    fmtP: value => String(value),
    lsGet: () => null,
    lsSet: (key, value) => { saved = { key, value }; },
    fetchFirstOk: async (_url, _options, _timeout, sources) => {
      requests.push(Array.from(sources));
      return { r: { ok: true, json: async () => ({ bitcoin: { eur: 60000 }, ethereum: { eur: 3000 } }) } };
    },
    notifyNonCriticalError() {},
  });
  context.window = context;
  vm.runInContext(await readFile("src/cards/crypto.js", "utf8"), context);
  await context.loadCrypto();

  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], ["direct", "allorigins", "corsproxy", "codetabs"]);
  assert.equal(saved.key, "cg");
  assert.match(body.innerHTML, /Bitcoin/);
});

test("geopolitics loads the three gateway feeds in parallel and mixes them (no GDELT)", async () => {
  const body = { innerHTML: "" };
  const requested = [];
  let saved = null;
  const context = vm.createContext({
    AbortSignal, Date, URL, URLSearchParams,
    console: { log() {}, warn() { throw new Error("no feed should fail"); } },
    document: { querySelectorAll: () => [] },
    $: () => body,
    skeletonGeneric: () => "loading",
    lsGet: () => null,
    lsSet: (key, value, meta) => { saved = { key, value, meta }; },
    dataApiUrl: route => `https://gateway.example/${route}`,
    fetchJsonFirstOk: async (url, _options, _timeout, sources) => {
      requested.push(url);
      assert.deepEqual(Array.from(sources), ["direct"]);
      const id = url.split("feed-")[1];
      return { articles: Array.from({ length: 10 }, (_, index) => ({
        title: `${id} headline number ${index}`,
        link: `https://news.example/${id}-${index}`,
        pubDate: new Date(Date.UTC(2026, 10, 26, 12 - index, { icg: 0, gpf: 10, fa: 20 }[id])).toUTCString(),
      })) };
    },
    fetchTextFirstOk: async () => { throw new Error("RSS proxies should not be needed"); },
    notifyNonCriticalError() {},
    er: () => "error",
  });
  context.window = context;

  vm.runInContext(await readFile("src/cards/geopolitics.js", "utf8"), context);
  await context.loadGeo();

  assert.deepEqual(requested, ["icg", "gpf", "fa"].map(id => `https://gateway.example/v1/feed-${id}`));
  assert.equal(requested.filter(url => /gdelt|geopolitics/i.test(url)).length, 0);
  assert.equal(saved.key, "geo_v11");
  assert.equal(saved.value.length, 24, "8 per feed");
  assert.deepEqual([...new Set(saved.value.map(item => item.id))].sort(), ["fa", "gpf", "icg"]);
  assert.equal(saved.meta.state, "live");
  assert.match(body.innerHTML, /BBC World/);
  assert.match(body.innerHTML, /Crisis Group/);
  assert.doesNotMatch(body.innerHTML, /GDELT/);
});

test("geopolitics falls back to public proxies per feed and reports only the feeds that failed", async () => {
  const body = { innerHTML: "" };
  const textRequests = [];
  const warnings = [];
  const rss = '<rss><channel><item><title>BBC fallback headline</title><link>https://www.bbc.co.uk/news/1</link>'
    + '<pubDate>Thu, 26 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>';
  const context = vm.createContext({
    AbortSignal, Date, URL, URLSearchParams,
    console: { log() {}, warn: (...args) => warnings.push(args) },
    document: { querySelectorAll: () => [] },
    $: () => body,
    skeletonGeneric: () => "loading",
    lsGet: () => null,
    lsSet() {},
    dataApiUrl: route => `https://gateway.example/${route}`,
    fetchJsonFirstOk: async () => { throw new Error("gateway unavailable"); },
    fetchTextFirstOk: async (url, _options, _timeout, sources) => {
      textRequests.push(url);
      assert.deepEqual(Array.from(sources), ["corsproxy", "allorigins", "codetabs"]);
      if (url.includes("bbci")) return rss;
      throw new Error("RSS unavailable");
    },
    DOMParser: class {
      parseFromString(text) {
        const items = [...text.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, inner]) => ({
          querySelector: tag => {
            const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(inner);
            return m ? { textContent: m[1] } : null;
          },
        }));
        return { querySelector: () => null, querySelectorAll: () => items };
      }
    },
    notifyNonCriticalError() {},
    er: () => "error",
  });
  context.window = context;

  vm.runInContext(await readFile("src/cards/geopolitics.js", "utf8"), context);
  await context.loadGeo();

  assert.deepEqual(textRequests.sort(), [
    "https://feeds.bbci.co.uk/news/world/rss.xml",
    "https://geopoliticalfutures.com/feed/",
    "https://www.crisisgroup.org/rss/139",
  ]);
  assert.match(body.innerHTML, /BBC fallback headline/);
  assert.equal(warnings.length, 1);
  assert.deepEqual(Array.from(warnings[0][1], item => item.split(" (")[0]).sort(), ["Crisis Group", "Geop. Futures"]);
});

test("dams card deduplicates failed refreshes and does not invent storage values", async () => {
  const body = { innerHTML: "" };
  const calls = [];
  const warnings = [];
  const inFlight = new Map();
  const statuses = [];
  let lastKnown = null;
  const context = vm.createContext({
    console: { warn: (...args) => warnings.push(args) },
    document: { getElementById: id => id === "dams-body" ? body : null },
  });
  context.window = context;
  context.ld = () => "loading";
  context.lsGet = () => lastKnown;
  context.setCardStatus = (...args) => statuses.push(args);
  context.fetchWithCORS = async () => {
    calls.push("SNIRH");
    throw new Error("offline");
  };
  context.runSingleFlight = (key, task) => {
    if (inFlight.has(key)) return inFlight.get(key);
    const promise = Promise.resolve().then(task);
    inFlight.set(key, promise);
    return promise.finally(() => inFlight.delete(key));
  };

  vm.runInContext(await readFile("src/cards/dams.js", "utf8"), context);
  await Promise.all([context.loadDams(), context.loadDams(true)]);

  assert.equal(calls.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(body.innerHTML, /SNIRH indisponível/);
  assert.match(body.innerHTML, /Sem uma observação verificável/);
  assert.doesNotMatch(body.innerHTML, /92%|67\.6%|dados aprox\./);
  assert.match(body.innerHTML, /snirh\.apambiente\.pt/);
  assert.equal(statuses[0][1], "error");

  lastKnown = {
    basins: [{ name: "Tejo", val: 55, avg: 60 }],
    totalVal: 55, totalAvg: 60, ts: Date.now() - 3600000,
  };
  await context.loadDams(true);
  assert.match(body.innerHTML, /última leitura guardada/);
  assert.match(body.innerHTML, /55,0%/);
  assert.equal(statuses[1][1], "stale");
});

test("geopolitics card escapes RSS content and rejects unsafe article links", async () => {
  const body = { innerHTML: "" };
  let fetchCalls = 0;
  const context = vm.createContext({
    URL,
    console: { log() {}, warn() {} },
    document: { querySelectorAll: () => [] },
    $: () => body,
    skeletonGeneric: () => "loading",
    lsGet: () => [
      {
        id: "fa",
        title: '<img src=x onerror="alert(1)"> BBC title',
        link: "https://example.com/story?x=1&y=2",
        dt: Date.now(),
      },
      { id: "icg", title: "Unsafe link title", link: "javascript:alert(1)", dt: Date.now() },
    ],
    lsSet() {},
    fetch: async () => { fetchCalls++; throw new Error("cache should be sufficient"); },
    notifyNonCriticalError() {},
    er: () => "error",
  });
  context.window = context;

  vm.runInContext(await readFile("src/cards/geopolitics.js", "utf8"), context);
  await context.loadGeo();

  assert.equal(fetchCalls, 0);
  assert.match(body.innerHTML, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(body.innerHTML, /BBC World/);
  assert.match(body.innerHTML, /rel="noopener noreferrer"/);
  assert.match(body.innerHTML, /x=1&amp;y=2/);
  assert.doesNotMatch(body.innerHTML, /onclick=|javascript:/);
});


test("gas markets card rejects malformed TTF cache and keeps its global handlers", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  context.window = context;
  context.localStorage = { getItem: () => null, setItem() {} };
  context.PFX = "test_";
  context.lsGet = key => key === "ttf_live_v1" ? { price: "invalid", prev: null } : null;
  context.lsSet = () => {};
  context.fetchTextFirstOk = async () => { throw new Error("offline"); };
  context.fetch = async () => { throw new Error("offline"); };
  context.addToHistory = () => {};
  context.getHistory = () => [];
  context._setOnByDataAttr = () => {};
  context.fetchStooqDailySeries = async () => [];
  context._lastN = (items, count) => items.slice(-count);
  context.renderTrendChart = () => {};
  context.GAS_TARIFAS = {};
  context.document = { getElementById: id => id === "ttf-body" ? body : null };

  const source = await readFile("src/cards/gas-markets.js", "utf8");
  vm.runInContext(source, context);

  assert.equal(typeof context.loadTTF, "function");
  assert.equal(typeof context.loadGasPT, "function");
  assert.equal(typeof context.setTTFTrendDays, "function");
  await context.loadTTF();
  assert.doesNotMatch(body.innerHTML, /invalid/);
  assert.match(body.innerHTML, /87,5/);
  assert.match(body.innerHTML, /estático · ref\. Nov 26/);
  assert.doesNotThrow(() => vm.runInContext("const APP_GAS_MARKETS = true;", context));
});

test("gas PT fallback labels its dated snapshot and omits a fabricated seven-day trend", async () => {
  const body = { innerHTML: "" };
  let historyWrites = 0;
  const context = createBrowserContext();
  context.window = context;
  context.localStorage = { getItem: () => null, setItem() {} };
  context.PFX = "test_";
  context.lsGet = () => null;
  context.addToHistory = () => { historyWrites++; };
  context.getHistory = () => [];
  context._setOnByDataAttr = () => {};
  context.fetchStooqDailySeries = async () => [];
  context._lastN = (items, count) => items.slice(-count);
  context.renderTrendChart = () => {};
  context.GAS_TARIFAS = {
    erse: {
      gasYear: "2026-2027", validFrom: "2026-10-01", validTo: "2027-09-30", variationPct: 6.4,
      bills: [{ label: "Casal sem filhos", tier: "1.º escalão", kwhYear: 1610, monthly: 17.38, delta: 0.91 }],
      socialDiscountPct: 31.2, sourceUrl: "https://www.erse.pt/", sourceLabel: "ERSE",
    },
    refDate: "29-12-2026", mibgasSpot: 81.2, mibgasPrev: 57.3,
    ttfSpot: 78.5, ttfPrev: 53.3, spread: 2.7,
  };
  context.document = { getElementById: id => id === "gaspt-body" ? body : null };

  vm.runInContext(await readFile("src/cards/gas-markets.js", "utf8"), context);
  await context.loadGasPT();

  assert.match(body.innerHTML, /MIBGAS ref\. 29-12-2026/);
  assert.match(body.innerHTML, /Referências MIBGAS e TTF de 29-12-2026/);
  assert.match(body.innerHTML, /\+2,70/);
  assert.doesNotMatch(body.innerHTML, /últimos 7 dias|vs semana/);
  assert.match(body.innerHTML, /Tarifas reguladas ERSE 2026-2027/);
  assert.match(body.innerHTML, /\+6,4%/);
  assert.match(body.innerHTML, /17,38 € ?\/mês|17,38 \u20ac\/mês/);
  assert.match(body.innerHTML, /1\.610 kWh\/ano|1 610 kWh\/ano|1610 kWh\/ano/);
  assert.equal(historyWrites, 0);

  const E = context.GAS_TARIFAS.erse;
  assert.match(context.gasErseHtml(E, new Date("2026-11-23T12:00:00")), /em vigor de 01\/10\/2026 a 30\/09\/2027/);
  assert.match(context.gasErseHtml(E, new Date("2027-10-02T12:00:00")), /período terminou/);
  const updated = { ...E, update: { from: "2027-01-01", bills: [{ ...E.bills[0], monthly: 17.71, delta: 0.33 }] } };
  assert.match(context.gasErseHtml(updated, new Date("2026-12-31T12:00:00")), /17,38/);
  assert.match(context.gasErseHtml(updated, new Date("2027-01-02T12:00:00")), /17,71/);
});


test("gas PT card is redrawn when the TTF price arrives after its first render", async () => {
  const ttfBody = { innerHTML: "" };
  const gasBody = { innerHTML: "" };
  const cache = {};
  const context = createBrowserContext();
  context.window = context;
  context.localStorage = { getItem: () => null, setItem() {} };
  context.PFX = "test_";
  context.lsGet = key => cache[key] ?? null;
  context.lsSet = (key, value) => { cache[key] = value; };
  context.dataApiUrl = path => `https://gateway.test/${path}`;
  context.fetchJsonFirstOk = async () => ({ price: 66, prev: 64, series: [] });
  context.addToHistory = () => {};
  context.getHistory = () => [];
  context._setOnByDataAttr = () => {};
  context._lastN = (items, count) => items.slice(-count);
  context.renderTrendChart = () => {};
  context.GAS_TARIFAS = { refDate: "29-12-2026", mibgasSpot: 81.2, mibgasPrev: 57.3, ttfSpot: 78.5, spread: 2.7 };
  context.document = { getElementById: id => id === "ttf-body" ? ttfBody : id === "gaspt-body" ? gasBody : null };

  vm.runInContext(await readFile("src/cards/gas-markets.js", "utf8"), context);
  context.loadGasPT();
  assert.match(gasBody.innerHTML, /MIBGAS ref\. 29-12-2026/);
  await context.loadTTF();
  assert.match(gasBody.innerHTML, /MIBGAS est\. \(TTF \u22120,4/);
  assert.match(gasBody.innerHTML, /65,60/);
  assert.doesNotMatch(gasBody.innerHTML, /sem observações recentes/);
});

test("cache ignores future or malformed timestamps and removes invalid entries", async () => {
  const storage = {
    getItem(key) { return this[key] ?? null; },
    setItem(key, value) { this[key] = String(value); },
    removeItem(key) { delete this[key]; },
  };
  const context = vm.createContext({
    Date,
    Object,
    Number,
    JSON,
    console: { log() {}, warn() {}, error() {} },
    localStorage: storage,
  });
  context.window = context;
  vm.runInContext(await readFile("src/cache.js", "utf8"), context);

  const now = Date.now();
  storage.dash_v15_fresh = JSON.stringify({ d: { ok: true }, ts: now - 1000 });
  storage.dash_v15_future = JSON.stringify({ d: { future: true }, ts: now + 60_000 });
  storage.dash_v15_bad = JSON.stringify({ d: { missingTimestamp: true } });
  storage.dash_v15_old = JSON.stringify({ d: { stale: true }, ts: now - context.CACHE_TTL - 1000 });
  storage.dash_v15_corrupt = "{";

  assert.deepEqual(context.lsGet("fresh"), { ok: true });
  assert.equal(context.lsGet("future"), null);
  assert.equal(context.lsGet("bad"), null);
  assert.deepEqual(context.getStaleCache("old").d, { stale: true });
  assert.equal(context.getStaleCache("future"), null);

  context.cleanOldCacheSync();
  assert.ok(storage.dash_v15_fresh);
  assert.equal(storage.dash_v15_future, undefined);
  assert.equal(storage.dash_v15_bad, undefined);
  assert.equal(storage.dash_v15_old, undefined);
  assert.equal(storage.dash_v15_corrupt, undefined);
});

test("fetch helpers stop proxy retries when the caller aborts", async () => {
  let calls = 0;
  let activeController = null;
  const context = vm.createContext({
    AbortSignal,
    URL,
    URLSearchParams,
    Date,
    Map,
    Set,
    console: { log() {}, warn() {}, debug() {}, info() {} },
    location: { protocol: "https:", hostname: "dashboard.example", search: "" },
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async () => {
      calls++;
      activeController.abort();
      throw activeController.signal.reason;
    },
  });
  context.window = context;
  vm.runInContext(await readFile("src/fetch.js", "utf8"), context);

  for (const method of ["fetchFirstOk", "fetchJsonFirstOk", "fetchTextFirstOk"]) {
    const controller = new AbortController();
    activeController = controller;
    calls = 0;
    await assert.rejects(
      context[method]("https://example.com/data", { signal: controller.signal }, 100, ["allorigins", "corsproxy"]),
      { name: "AbortError" },
    );
    assert.equal(calls, 1, `${method} must stop after the caller aborts the first request`);
  }

  const controller = new AbortController();
  let receivedOptions;
  context.fetch = async (_url, options) => { receivedOptions = options; return "ok"; };
  await context.fetchViaLocalProxy("https://example.com/data", { signal: controller.signal });
  assert.equal(receivedOptions.signal, controller.signal);
});

test("JSON and text fetch helpers share proxy cooldowns after HTTP 429", async () => {
  const requests = [];
  let rateLimitAllOrigins = true;
  let rateLimitCorsproxy = false;
  const context = vm.createContext({
    AbortSignal,
    URL,
    URLSearchParams,
    Date,
    Map,
    Set,
    console: { log() {}, warn() {}, debug() {}, info() {} },
    location: { protocol: "https:", hostname: "dashboard.example", search: "" },
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async url => {
      requests.push(url);
      if (rateLimitAllOrigins && url.startsWith("https://api.allorigins.win/")) {
        rateLimitAllOrigins = false;
        return { status: 429, ok: false };
      }
      if (rateLimitCorsproxy && url.startsWith("https://corsproxy.io/")) {
        rateLimitCorsproxy = false;
        return { status: 429, ok: false };
      }
      return {
        status: 200,
        ok: true,
        async json() { return { success: true }; },
        async text() { return "success"; },
      };
    },
  });
  context.window = context;
  vm.runInContext(await readFile("src/fetch.js", "utf8"), context);

  const sources = ["allorigins", "corsproxy", "codetabs"];
  assert.deepEqual(await context.fetchJsonFirstOk("https://example.com/data", {}, 100, sources), { success: true });
  assert.equal(requests.length, 2);
  assert.ok(requests[0].startsWith("https://api.allorigins.win/"));
  assert.ok(requests[1].startsWith("https://corsproxy.io/"));

  rateLimitCorsproxy = true;
  assert.equal(await context.fetchTextFirstOk("https://example.com/data", {}, 100, sources), "success");
  assert.equal(requests.length, 4);
  assert.ok(requests[2].startsWith("https://corsproxy.io/"));
  assert.ok(requests[3].startsWith("https://api.codetabs.com/"));

  assert.deepEqual(await context.fetchJsonFirstOk("https://example.com/data", {}, 100, sources), { success: true });
  assert.equal(requests.length, 5);
  assert.ok(requests[4].startsWith("https://api.codetabs.com/"));
});

test("proxy authorization failures are cooled down across fetches and page reloads", async () => {
  const requests = [];
  const sessionValues = new Map();
  const sessionStorage = {
    getItem: key => sessionValues.get(key) ?? null,
    setItem: (key, value) => sessionValues.set(key, value),
  };
  const makeContext = () => {
    const context = vm.createContext({
      AbortSignal, URL, URLSearchParams, Date, Map, Set,
      console: { log() {}, warn() {}, debug() {}, info() {} },
      location: { protocol: "https:", hostname: "dashboard.example", search: "" },
      localStorage: { getItem: () => null, setItem() {} },
      sessionStorage,
      fetch: async url => {
        requests.push(url);
        if (url.startsWith("https://corsproxy.io/")) return { status: 401, ok: false };
        return { status: 200, ok: true, async json() { return { ok: true }; } };
      },
    });
    context.window = context;
    vm.runInContext(source, context);
    return context;
  };
  const source = await readFile("src/fetch.js", "utf8");
  const firstTab = makeContext();
  const sources = ["corsproxy", "codetabs"];

  assert.deepEqual(await firstTab.fetchJsonFirstOk("https://example.com/data", {}, 100, sources), { ok: true });
  assert.equal(requests.length, 2);
  assert.ok(requests[0].startsWith("https://corsproxy.io/"));
  assert.ok(requests[1].startsWith("https://api.codetabs.com/"));

  const reloadedTab = makeContext();
  assert.deepEqual(await reloadedTab.fetchJsonFirstOk("https://example.com/other", {}, 100, sources), { ok: true });
  assert.equal(requests.length, 3);
  assert.ok(requests[2].startsWith("https://api.codetabs.com/"));
});

test("Yahoo Finance requests skip a known CORS-blocked direct source on hosted pages", async () => {
  const context = vm.createContext({
    URL, URLSearchParams, location: { protocol: "https:", hostname: "dashboard.example", search: "" },
    localStorage: { getItem: () => null },
  });
  context.window = context;
  vm.runInContext(await readFile("src/fetch.js", "utf8"), context);

  const plan = context.buildFetchPlan("https://query1.finance.yahoo.com/v8/finance/chart/ABC", ["direct", "allorigins", "corsproxy"]);
  assert.deepEqual(Array.from(plan, step => step.source), ["allorigins", "corsproxy"]);

  const cryptoPlan = context.buildFetchPlan("https://api.coingecko.com/api/v3/simple/price", ["direct", "allorigins"]);
  assert.deepEqual(Array.from(cryptoPlan, step => step.source), ["direct", "allorigins"]);
});

test("optional data gateway URL accepts only HTTPS and fixed API routes", async () => {
  const context = vm.createContext({
    URL, URLSearchParams,
    location: { protocol: "https:", hostname: "dashboard.example", search: "" },
    localStorage: { getItem: () => null },
  });
  context.window = context;
  vm.runInContext(await readFile("src/fetch.js", "utf8"), context);

  assert.equal(context.dataApiUrl("v1/crypto"), null);
  context.CFG = { DATA_API_BASE: "https://dash-data.example.workers.dev/" };
  assert.equal(context.dataApiUrl("v1/crypto"), "https://dash-data.example.workers.dev/v1/crypto");
  assert.equal(context.dataApiUrl("https://attacker.example"), null);
  context.CFG.DATA_API_BASE = "http://attacker.example";
  assert.equal(context.dataApiUrl("v1/crypto"), null);
});

test("proxy cooldown prevents queued concurrent requests from repeating an unauthorized proxy", async () => {
  let corsproxyRequests = 0;
  const context = vm.createContext({
    AbortSignal, URL, URLSearchParams, Date, Map, Set,
    console: { log() {}, warn() {}, debug() {}, info() {} },
    location: { protocol: "https:", hostname: "dashboard.example", search: "" },
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async url => {
      if (url.startsWith("https://corsproxy.io/")) {
        corsproxyRequests++;
        await new Promise(resolve => setTimeout(resolve, 5));
        return { status: 401, ok: false };
      }
      return { status: 200, ok: true, async json() { return { ok: true }; } };
    },
  });
  context.window = context;
  vm.runInContext(await readFile("src/fetch.js", "utf8"), context);

  await Promise.all(Array.from({ length: 6 }, (_, index) =>
    context.fetchJsonFirstOk(`https://example.com/data-${index}`, {}, 100, ["corsproxy", "codetabs"]),
  ));
  assert.equal(corsproxyRequests, 2, "at most the already-in-flight requests should reach the proxy");
});

test("heatmap tabs reuse previously mounted TradingView widgets", async () => {
  const source = await readFile("src/app.js", "utf8");
  const start = source.indexOf("const HMAP_CONFIGS={");
  const end = source.indexOf("/* Meteorologia movida", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const root = {
    children: [],
    appendChild(child) { this.children.push(child); },
  };
  const tabs = ["sp500", "crypto", "etf"].map(() => ({
    classList: {
      active: false,
      add() { this.active = true; },
      remove() { this.active = false; },
    },
  }));
  const mounted = [];
  const note = { textContent: "" };
  const context = vm.createContext({
    document: {
      querySelectorAll: () => tabs,
      getElementById: id => ({ "hmap-widget": root, "hmap-note": note })[id] || null,
      createElement: () => ({ dataset: {}, hidden: false }),
    },
    mountLazyTradingView: (host, url, config) => mounted.push({ host, url, config }),
  });

  vm.runInContext(source.slice(start, end), context);
  context.switchHmap("sp500", tabs[0]);
  const initialHost = root.children[0];
  context.switchHmap("crypto", tabs[1]);
  context.switchHmap("sp500", tabs[0]);

  assert.equal(mounted.length, 2);
  assert.equal(root.children.length, 2);
  assert.equal(root.children[0], initialHost);
  assert.equal(root.children[0].hidden, false);
  assert.equal(root.children[1].hidden, true);
  assert.equal(mounted[0].config.dataSource, "SPX500");
  assert.equal(mounted[1].config.dataSource, "Crypto");
  assert.match(mounted[0].url, /embed-widget-stock-heatmap\.js$/);
  assert.match(mounted[1].url, /embed-widget-crypto-coins-heatmap\.js$/, "crypto needs its own widget");
  assert.match(note.textContent, /S&P 500/);

  context.switchHmap("etf", tabs[2]);
  assert.match(mounted[2].url, /embed-widget-etf-heatmap\.js$/, "ETFs need their own widget");
  assert.equal(mounted[2].config.dataSource, "AllUSEtf");
  assert.match(note.textContent, /ETF/);
});

test("notification panel is inert while closed and interactive while open", async () => {
  const source = await readFile("src/app.js", "utf8");
  const start = source.indexOf("function setNotificationsOpen(open) {");
  const end = source.indexOf("\n}\n", start) + 2;
  assert.notEqual(start, -1);
  assert.ok(end > start);

  const panel = {
    inert: true,
    attributes: {},
    classList: { toggle(name, enabled) { this[name] = enabled; } },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  const button = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
  const context = vm.createContext({
    document: { getElementById: id => id === "notifPanel" ? panel : button },
  });

  vm.runInContext(source.slice(start, end), context);
  context.setNotificationsOpen(true);
  assert.equal(panel.inert, false);
  assert.equal(panel.attributes["aria-hidden"], "false");
  assert.equal(button.attributes["aria-expanded"], "true");

  context.setNotificationsOpen(false);
  assert.equal(panel.inert, true);
  assert.equal(panel.attributes["aria-hidden"], "true");
  assert.equal(button.attributes["aria-expanded"], "false");
});

test("trend chart resolves CSS variable colours and formats values in pt-PT", async () => {
  const source = await readFile("src/app.js", "utf8");
  const start = source.indexOf("function renderTrendChart(");
  const end = source.indexOf("\n}\n", start) + 2;
  assert.ok(start > 0 && end > start);
  let config = null;
  const context = vm.createContext({
    Date, Number, String,
    document: { documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: name => (name === "--blue" ? " #4B96F3 " : "") }),
    Chart: function Chart(_ctx, cfg) { config = cfg; this.destroy = () => {}; },
  });
  context.window = context;
  vm.runInContext(source.slice(start, end), context);
  const canvas = { getContext: () => ({}) };
  const rows = [{ date: "2026-11-19", value: 1.1 }, { date: "2026-11-20", value: 1.099 }];
  context.renderTrendChart(canvas, rows, { borderColor: "var(--blue)", backgroundColor: "var(--missing)", unit: " USD", decimals: 4 });
  assert.equal(config.data.datasets[0].borderColor, "#4B96F3");
  assert.match(config.data.datasets[0].backgroundColor, /^rgba\(/, "unknown variable falls back to the default");
  assert.equal(config.options.scales.y.ticks.callback(1.108), "1,1080 USD");
  assert.equal(config.options.plugins.tooltip.callbacks.label({ parsed: { y: 1.099 } }), "Valor: 1,0990 USD");
  context.renderTrendChart(canvas, rows, { borderColor: "#10B981" });
  assert.equal(config.data.datasets[0].borderColor, "#10B981");
});

test("settings panel orders cards within their dashboard section and discards unsaved changes", async () => {
  const source = await readFile("src/app.js", "utf8");
  const slice = (from, to) => {
    const start = source.indexOf(from);
    const end = source.indexOf(to, start);
    assert.ok(start > 0 && end > start, `missing ${from}`);
    return source.slice(start, end);
  };
  const messages = [];
  const context = vm.createContext({
    JSON, String, Number, Boolean, setTimeout: () => 0, clearTimeout: () => {},
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    window: { CSS: { escape: v => v } },
  });
  vm.runInContext([
    "let cardSearchQuery = ''; let comfortPreviewDirty = false; let comfortSnapshot = null; let draggedElement = null;",
    "function normalizeStr(s) { return String(s || '').toLowerCase(); }",
    "function normalizeComfortConfig(c) { return c; }",
    "function updateCardSearchUI() {}",
    "function renderTickerList() {}",
    slice("const CARD_SECTIONS = {", "function applySettings()"),
    slice("const SETTINGS_SECTIONS = [", "// LOCALIZAÇÃO"),
    slice("const TICKER_MAX = 10;", "function removeTicker("),
    "var currentConfig = { location: 'lisboa', tickers: ['BCP'], cards: [",
    "  { id: 'weather', visible: true }, { id: 'oil', visible: true }, { id: 'fuel', visible: true },",
    "  { id: 'psi20', visible: true }, { id: 'elec', visible: false } ] };",
    "this.getConfig = () => currentConfig;",
  ].join("\n"), context);
  context.showSettingsMessage = text => messages.push(text);
  const ids = () => context.getConfig().cards.map(c => c.id).join(",");

  vm.runInContext("settingsSnapshot = snapshotEditableConfig();", context);
  assert.equal(context.isSettingsDirty(), false);

  // ↓ on "weather" skips "oil" (mercados) and lands after "fuel" (portugal)
  context.moveCard(0, 1);
  assert.equal(ids(), "oil,fuel,weather,psi20,elec");
  // "oil" has no neighbour above within mercados: nothing moves
  context.moveCard(0, -1);
  assert.equal(ids(), "oil,fuel,weather,psi20,elec");

  context.setSectionVisibility("portugal", false);
  const vis = Object.fromEntries(context.getConfig().cards.map(c => [c.id, c.visible]));
  assert.deepEqual({ ...vis }, { oil: true, fuel: false, weather: false, psi20: true, elec: false });

  assert.equal(context.tryAddTicker("<b>"), false, "markup is rejected");
  assert.equal(context.tryAddTicker("bcp"), false, "duplicates are rejected");
  assert.equal(context.tryAddTicker("nos"), true);
  assert.equal(messages.length, 2);
  assert.equal(context.isSettingsDirty(), true);

  context.restoreSettingsSnapshot();
  assert.equal(ids(), "weather,oil,fuel,psi20,elec");
  assert.equal(JSON.stringify(context.getConfig().tickers), '["BCP"]');
  assert.equal(context.getConfig().cards[0].visible, true);
  assert.equal(context.isSettingsDirty(), false);
});

test("nf and nfr write numbers in pt-PT and leave text untouched", async () => {
  const { nf, nfr } = await import("./nf-context.js");
  assert.equal(nf(2.4365, 3), "2,437");
  assert.equal(nf(-0.5, 1), "-0,5");
  assert.equal(nf(8687, 0), "8687");
  assert.equal(nf(24123.4, 0).replace(/\s/g, " "), "24 123");
  assert.equal(nf(NaN, 2), "—");
  assert.equal(nf("1.25", 2), "1,25");
  assert.equal(nfr(154.2), "154,2");
  assert.equal(nfr("3.9"), "3,9", "decimal strings from toFixed");
  assert.equal(nfr(2024), 2024, "integers stay as they are");
  assert.equal(nfr("v1.2 beta"), "v1.2 beta");
  assert.equal(nfr("<b>1.5</b>"), "<b>1.5</b>");
  assert.equal(nfr(null), null);
});

test("public debt card reads the latest Eurostat year for Portugal and its peers", async () => {
  const context = createBrowserContext();
  context.window = context;
  vm.runInContext(await readFile("src/cards/public-debt.js", "utf8"), context);
  const geos = ["EL", "IT", "FR", "BE", "ES", "PT", "EA20", "DE", "NL"];
  const years = ["2023", "2024", "2025"];
  const values = {};
  const data = { EL: [164, 153.5, 145.4], IT: [134, 134.3, 136.7], FR: [109.5, 112.6, 115.7], BE: [102.3, 104, 108.1],
    ES: [105.3, 101.4, 100.5], PT: [96.9, 93, 89.2], EA20: [86.7, 86.6, 87.7], DE: [61.8, 61.4, 62.8], NL: [45.9, 44, null] };
  geos.forEach((g, gi) => years.forEach((y, ti) => { const v = data[g][ti]; if (v !== null) values[String(gi * years.length + ti)] = v; }));
  const json = {
    id: ["freq", "unit", "sector", "na_item", "geo", "time"], size: [1, 1, 1, 1, geos.length, years.length], value: values,
    updated: "2026-10-21T11:00:00+0200",
    dimension: { geo: { category: { index: Object.fromEntries(geos.map((g, i) => [g, i])) } },
      time: { category: { index: Object.fromEntries(years.map((y, i) => [y, i])) } } },
  };
  const d = context.parseEurostatDebt(json);
  assert.equal(d.year, 2025);
  const pt = d.countries.find(c => c.n === "Portugal");
  assert.equal(pt.v, 89.2);
  assert.equal(pt.hl, true);
  assert.equal(d.countries.find(c => c.n === "Zona Euro").v, 87.7, "EA20 before 2026");
  assert.equal(d.countries.find(c => c.n === "Holanda"), undefined, "missing values are left out");
  assert.equal(JSON.stringify(d.trend), JSON.stringify([{ y: "23", v: 96.9 }, { y: "24", v: 93 }, { y: "25", v: 89.2 }]));
  assert.equal(context.parseEurostatDebt({}), null);
});

test("expired market caches reload on their own while the page is visible", async () => {
  const source = await readFile("src/app.js", "utf8");
  const start = source.indexOf("const AUTO_REFRESH_CARDS = [");
  const end = source.indexOf("setInterval(autoRefreshExpiredCards", start);
  assert.ok(start > 0 && end > start);
  const loads = [];
  let cryptoWorks = true;
  const metas = { psi20_v2: { expired: true }, mstats_v4: { expired: false }, cg: { expired: true }, fx: null };
  const visible = new Set(["psi20", "mstats", "crypto", "fx", "agri"]);
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const context = vm.createContext({
    Promise, Set, Map, Date, Math,
    document: { visibilityState: "visible" },
    isCardVisible: id => visible.has(id),
    getCacheMeta: key => metas[key] ?? null,
    loadPSI20: () => { loads.push("psi20"); return new Promise(() => {}); }, // fica pendente
    loadMarketStats: () => loads.push("mstats"),
    loadAgri: () => loads.push("agri"),
    loadCrypto: () => { loads.push("crypto"); if (cryptoWorks) metas.cg = { expired: false }; },
    loadFX: () => loads.push("fx"),
    loadAir() {}, loadCivilProtection() {}, loadTTF() {}, loadGasPT() {}, loadNews() {},
  });
  context.window = context;
  vm.runInContext(source.slice(start, end), context);

  assert.equal(context.autoRefreshExpiredCards(), 2);
  await tick();
  assert.deepEqual([...loads].sort(), ["crypto", "psi20"], "only expired caches of visible cards; no cache = initial load handles it");

  loads.length = 0;
  assert.equal(context.autoRefreshExpiredCards(), 0, "PSI 20 in flight is not restarted; crypto is fresh again");

  // crypto expires later and its source is now down: one attempt, then back-off
  metas.cg = { expired: true };
  cryptoWorks = false;
  assert.equal(context.autoRefreshExpiredCards(), 1);
  await tick();
  assert.equal(context.autoRefreshExpiredCards(), 0, "failed source waits before the next attempt");
  assert.equal(context.autoRefreshExpiredCards(Date.now() + 3 * 60 * 1000), 1, "retried after 2 min");
  await tick();
  assert.equal(context.autoRefreshExpiredCards(Date.now() + 3 * 60 * 1000), 0, "second failure waits longer (4 min)");

  context.document.visibilityState = "hidden";
  assert.equal(context.autoRefreshExpiredCards(Date.now() + 60 * 60 * 1000), 0, "nothing while the tab is hidden");
  visible.clear();
  context.document.visibilityState = "visible";
  assert.equal(context.autoRefreshExpiredCards(Date.now() + 60 * 60 * 1000), 0, "hidden cards are skipped");
});


test("the dashboard uses in-page notices instead of browser dialogs", async () => {
  const files = ["src/app.js", "src/core.js", "src/ui.js", "src/widgets/economic-calendar.js"];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /(^|[^.\w])(alert|confirm|prompt)\(/m, `${file} still opens a browser dialog`);
  }
  const core = await readFile("src/core.js", "utf8");
  assert.match(core, /window\.showNotice = /);
});

test("clearing notifications asks for a second click on the same button", async () => {
  const source = await readFile("src/app.js", "utf8");
  const start = source.indexOf("function clearAllNotifications(btn) {");
  const end = source.indexOf("\n}\n", start) + 3;
  assert.ok(start > 0 && end > start);
  let saved = 0;
  const context = vm.createContext({ setTimeout() {}, notifications: [1, 2], saveNotifications() { saved++; }, updateNotificationUI() {} });
  vm.runInContext(`var notifications = [1, 2];\n${source.slice(start, end)}`, context);
  const btn = { textContent: "Limpar", dataset: {} };
  context.clearAllNotifications(btn);
  assert.equal(btn.textContent, "Confirmar?");
  assert.equal(saved, 0);
  context.clearAllNotifications(btn);
  assert.equal(saved, 1);
  assert.equal(btn.textContent, "Limpar");
  assert.equal(vm.runInContext("notifications.length", context), 0);
});

test("nearestLocation picks the closest city in the list", async () => {
  const source = await readFile("src/app.js", "utf8");
  const locations = source.match(/const LOCATIONS = \[[\s\S]*?\n\];/)[0];
  const fn = source.match(/function nearestLocation\(lat, lon\) \{[\s\S]*?\n\}/)[0];
  const nearest = vm.runInNewContext(`${locations}\n${fn}\nnearestLocation`);
  assert.equal(nearest(38.57, -7.91).loc.id, "evora");
  assert.equal(nearest(41.2, -8.6).loc.id, "porto");
  assert.equal(nearest(37.1, -8.2).loc.id, "faro");
  assert.equal(nearest(32.65, -16.9).loc.id, "funchal");
});

test("every card script is covered by ESLint (package.json lint list and eslint.config.js)", async () => {
  const lint = JSON.parse(await readFile("package.json", "utf8")).scripts.lint.split(/\s+/);
  const config = await readFile("eslint.config.js", "utf8");
  const cards = (await readdir("src/cards")).filter(name => name.endsWith(".js")).map(name => `src/cards/${name}`);
  assert.deepEqual(cards.filter(card => !lint.includes(card) || !config.includes(`"${card}"`)), []);
});

test("transport fares change on 1 January 2027", async () => {
  const source = await readFile("src/cards/transport.js", "utf8");
  const render = now => {
    const context = createBrowserContext(now);
    const body = { innerHTML: "" };
    context.document = { getElementById: id => (id === "transp-body" ? body : null), querySelectorAll: () => [] };
    vm.runInContext(source, context);
    context.loadTransp();
    return body.innerHTML;
  };
  assert.match(render("2026-12-31T23:59:00Z"), /Tarifas urbanas 2026[\s\S]*?1,90€[\s\S]*?7,25€/);
  const after = render("2027-01-01T00:00:00Z");
  assert.match(after, /Passe Navegante 2027/);
  assert.match(after, /Tarifas urbanas 2027[\s\S]*?2,00€[\s\S]*?7,55€[\s\S]*?1,55€[\s\S]*?6,90€[\s\S]*?1,45€[\s\S]*?5,55€/);
});

test("gas PT card shows the daily MIBGAS value instead of the September estimate", async () => {
  const body = { innerHTML: "" };
  const context = createBrowserContext();
  context.window = context;
  context.location = { href: "https://site.test/dash/" };
  context.URL = URL;
  context.localStorage = { getItem: () => null, setItem() {} };
  context.PFX = "test_";
  context.lsGet = () => null;
  context.lsSet = () => {};
  context.fetch = async () => ({ ok: true, json: async () => ({
    latest: { date: "2026-12-27", value: 66.42 }, previous: { date: "2026-12-26", value: 63.31 },
    series: [["2026-12-26", 63.31], ["2026-12-27", 66.42]],
  }) });
  context.AbortSignal = AbortSignal;
  context.addToHistory = () => {};
  context.getHistory = () => [];
  context._setOnByDataAttr = () => {};
  context._lastN = (items, count) => items.slice(-count);
  context.renderTrendChart = () => {};
  context.GAS_TARIFAS = { refDate: "29-12-2026", mibgasSpot: 81.2, mibgasPrev: 57.3, ttfSpot: 78.5, spread: 2.7 };
  context.document = { getElementById: id => id === "gaspt-body" ? body : null };

  vm.runInContext(await readFile("src/cards/gas-markets.js", "utf8"), context);
  await context.loadGasPT();

  assert.match(body.innerHTML, /66,42/);
  assert.match(body.innerHTML, /4,9% vs dia anterior/);
  assert.match(body.innerHTML, /MIBGAS · 27\/12/);
  assert.doesNotMatch(body.innerHTML, /Spread MIBGAS|Spread sazonal|81,20/);
});

test("transport card highlights only trains that run on that day", async () => {
  const calendar = await readFile("src/market-calendar.js", "utf8");
  const source = await readFile("src/cards/transport.js", "utf8");
  const next = now => {
    const context = createBrowserContext(now);
    const body = { innerHTML: "" };
    context.document = { getElementById: id => (id === "transp-body" ? body : null), querySelectorAll: () => [] };
    vm.runInContext(calendar, context);
    vm.runInContext(source, context);
    context.loadTransp();
    const [lx, ev] = body.innerHTML.split("IC = Intercidades")[0].split("Lisboa Or. → Évora</div>")[1].split("Évora → Lisboa Or.</div>");
    const departure = column => column.split('margin-bottom:2px;').slice(1)
      .find(row => row.includes("▶"))?.match(/min-width:38px">(\d\d:\d\d)</)[1] ?? null;
    return { lx: departure(lx), ev: departure(ev), none: body.innerHTML.includes("Sem mais partidas hoje") };
  };
  // Quarta-feira útil: o das 09:58 é só de fim de semana.
  assert.deepEqual(next("2026-12-30T09:30:00Z"), { lx: "13:35", ev: "11:28", none: false });
  // Sábado.
  assert.deepEqual(next("2027-01-09T06:00:00Z"), { lx: "09:58", ev: "09:12", none: false });
  // Feriados: fixo (sexta, 1-1) e Sexta-Feira Santa (26-3-2027).
  assert.deepEqual(next("2027-01-01T06:00:00Z"), { lx: "09:58", ev: "09:12", none: false });
  assert.deepEqual(next("2027-03-26T06:00:00Z"), { lx: "09:58", ev: "09:12", none: false });
  // Hora de verão: 07:30 UTC já são 08:30 em Lisboa.
  assert.deepEqual(next("2027-06-09T07:30:00Z"), { lx: "09:02", ev: "09:12", none: false });
  assert.deepEqual(next("2026-12-30T22:00:00Z"), { lx: null, ev: null, none: true });
});

test("recession fallback keeps the sign of the official US Treasury curve", async () => {
  const source = await readFile("src/cards/recession.js", "utf8");
  const context = createBrowserContext();
  vm.runInContext(source.replace("window.loadRec = loadRec;", "window.loadRec = loadRec; window.__fallback = REC_FALLBACK_DATA;"), context);
  const rows = JSON.parse(JSON.stringify(context.__fallback));
  assert.deepEqual(rows.at(-1), ["2026-12-29", 0.22]);
  assert.ok(rows.filter(([date]) => date >= "2025-01-01").every(([, value]) => value > 0));
});

test("economic calendar marks rule-based dates as expected and keeps them on business days", async () => {
  const source = await readFile("src/widgets/economic-calendar.js", "utf8");
  const context = createBrowserContext("2026-12-30T12:00:00Z");
  vm.runInContext(source.replace("window.switchCal = switchCal;", "window.switchCal = switchCal; window.__events = buildCalendarEvents;"), context);
  const events = JSON.parse(JSON.stringify(context.__events()));
  const official = events.filter(e => !e.estimated);
  const estimated = events.filter(e => e.estimated);
  const date = text => estimated.find(e => e.title.startsWith(text))?._iso;

  assert.ok(official.length > 0 && official.every(e => /^(FOMC|BCE) | · INE$/.test(e.title)));
  assert.ok(estimated.length > 0 && estimated.every(e => !/^(FOMC|BCE) /.test(e.title)));
  assert.ok(estimated.every(e => ![0, 6].includes(new Date(`${e._iso}T12:00:00Z`).getUTCDay())));
  assert.ok(!events.some(e => /resultado/.test(e.title)));
  // 1-1-2027 é feriado nos EUA: passa à sexta seguinte.
  assert.equal(date("NFP EUA (emprego dezembro)"), "2027-01-08");
  // Antes do calendário do INE mantém-se a regra: 11-12-2026.
  assert.equal(date("IPC Portugal (novembro)"), "2026-12-11");
  // O de dezembro sai no início de janeiro (Eurostat: 6-1-2027).
  assert.equal(date("IPC Zona Euro dezembro"), "2027-01-06");
  // 31-1-2027 é domingo.
  assert.equal(date("IPC Zona Euro janeiro"), "2027-02-01");
  // Último dia útil de maio de 2027.
  assert.equal(date("PIB Portugal Q1 2027 · INE"), "2027-05-31");
});

test("economic calendar shows which dates are only expected", async () => {
  const source = await readFile("src/widgets/economic-calendar.js", "utf8");
  const context = createBrowserContext("2026-12-30T12:00:00Z");
  const body = { innerHTML: "" };
  context.document = { getElementById: () => body, querySelectorAll: () => [] };
  context.$ = () => body;
  vm.runInContext(source, context);
  await context.loadAndRenderCalendar();
  assert.match(body.innerHTML, /Fed, BCE e INE \(até mar 2027\): datas oficiais · restantes: previstas/);
  assert.match(body.innerHTML, /IPC Portugal[\s\S]*?· previsto</);
  assert.doesNotMatch(body.innerHTML.match(/BCE · Decisão taxas[\s\S]*?ev-imp/)[0], /previsto/);
  context.switchCal("past", { classList: { add() {} } });
  assert.match(body.innerHTML, /data prevista/);
  assert.match(body.innerHTML, /✓ concluído/);
});

test("Évora bus tab only shows what has an official source", async () => {
  const context = createBrowserContext();
  const body = { innerHTML: "" };
  context.document = { getElementById: id => (id === "transp-body" ? body : null), querySelectorAll: () => [] };
  vm.runInContext(await readFile("src/cards/transport.js", "utf8"), context);
  context.loadTransp();
  const tab = body.innerHTML.split('id="tr-autocarros"')[1].split('id="tr-alertas"')[0];
  assert.doesNotMatch(tab, /€|\/dia|~|RVTEJO|Rodalentejo|Sousel/);
  assert.match(tab, /href="https:\/\/www\.tpac\.pt\/schedules"/);
  assert.match(tab, /linhas 1912 e 1916/);
  assert.match(tab, /comboios-lisboa-evora-beja-1"/);
});

test("transport card keeps the chosen tab when it is drawn again", async () => {
  const context = createBrowserContext();
  const nodes = {};
  const node = () => ({ innerHTML: "", style: {}, classList: { add() { this.on = true; }, remove() { this.on = false; } } });
  const body = {
    set innerHTML(_html) {
      for (const id of ["tr-passes", "tr-horarios", "tr-autocarros", "tr-alertas", "tr-tab-p", "tr-tab-h", "tr-tab-b", "tr-tab-a"]) nodes[id] = node();
    },
  };
  context.document = {
    getElementById: id => (id === "transp-body" ? body : nodes[id] ?? null),
    querySelectorAll: () => ["tr-tab-p", "tr-tab-h", "tr-tab-b", "tr-tab-a"].map(id => nodes[id]),
  };
  let alertRequests = 0;
  context.lsGet = () => null;
  context.lsSet = () => {};
  context.fetchJsonFirstOk = async () => { alertRequests += 1; return { data: [] }; };
  context.AbortSignal = AbortSignal;
  vm.runInContext(await readFile("src/cards/transport.js", "utf8"), context);

  context.loadTransp();
  context.switchTr("autocarros", nodes["tr-tab-b"]);
  context.loadTransp();
  assert.equal(nodes["tr-autocarros"].style.display, "");
  assert.equal(nodes["tr-passes"].style.display, "none");
  assert.equal(nodes["tr-tab-b"].classList.on, true);

  context.switchTr("alertas", nodes["tr-tab-a"]);
  await new Promise(resolve => setImmediate(resolve));
  const before = alertRequests;
  context.loadTransp(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes["tr-alertas"].style.display, "");
  assert.ok(before > 0 && alertRequests > before);
});

test("TTF proxy fallback ignores a frozen Yahoo price", async () => {
  const context = createBrowserContext();
  vm.runInContext(await readFile("src/cards/gas-markets.js", "utf8"), context);
  const day = d => Date.UTC(2026, 11, d, 8) / 1000;
  const chart = (price, time) => ({ chart: { result: [{
    meta: { regularMarketPrice: price, regularMarketTime: time, chartPreviousClose: 50 },
    timestamp: [day(27), day(28), day(29)],
    indicators: { quote: [{ close: [60, 62, 64] }] },
  }] } });

  const frozen = context.parseTtfChart(chart(65.345, day(16)));
  assert.equal(frozen.price, 64);
  assert.equal(frozen.prev, 62);
  assert.equal(frozen.observedAt, day(29) * 1000);

  const fresh = context.parseTtfChart(chart(64.5, day(29) + 3600));
  assert.equal(fresh.price, 64.5);
  assert.equal(fresh.prev, 62);
  assert.equal(context.parseTtfChart({}), null);
});

test("economic calendar uses the official INE dates for Portugal", async () => {
  const context = createBrowserContext("2026-12-30T12:00:00");
  const source = await readFile("src/widgets/economic-calendar.js", "utf8");
  vm.runInContext(source.replace("window.switchCal = switchCal;", "window.switchCal = switchCal; window.__events = buildCalendarEvents;"), context);
  const pt = context.__events().filter(e => e.title.includes("· INE"));
  const on = (iso, pattern) => pt.filter(e => e._iso === iso && pattern.test(e.title));

  for (const [iso, pattern] of [
    ["2027-01-13", /IPC Portugal \(dezembro\) · INE/], ["2027-01-29", /IPC Portugal \(janeiro\) · estimativa rápida/],
    ["2027-01-29", /PIB Portugal Q4 2026 · estimativa rápida/], ["2027-02-26", /PIB Portugal Q4 2026 · INE/],
    ["2027-03-31", /IPC Portugal \(março\) · estimativa rápida/],
  ]) {
    assert.equal(on(iso, pattern).length, 1, `${iso} ${pattern}`);
    assert.equal(on(iso, pattern)[0].estimated, false);
  }
  const titles = pt.map(e => e.title);
  assert.equal(new Set(titles).size, titles.length);
  assert.equal(on("2027-04-30", /PIB Portugal Q1 2027 · estimativa rápida/)[0].estimated, true);
  assert.equal(on("2027-04-30", /IPC Portugal \(abril\) · estimativa rápida/)[0].estimated, true);
  assert.ok(!titles.some(t => /\(dezembro\) · estimativa rápida/.test(t)));
});

test("gas storage card draws the EU trend only when there is history", async () => {
  const context = createBrowserContext();
  context.nf = nf;
  vm.runInContext(await readFile("src/cards/gas-markets.js", "utf8"), context);
  const data = { date: "2026-12-28", eu: { full: 54.7, yearAgo: 63.7 }, countries: [] };
  assert.doesNotMatch(context.gasStorageHtml(data), /<svg/);
  const html = context.gasStorageHtml({ ...data, eu: { ...data.eu, history: [["2026-10-01", 82.5], ["2026-12-28", 54.7]] } });
  assert.match(html, /<polyline points="0\.0,3\.0 200\.0,37\.0"/);
  assert.match(html, /aria-label="Reservas da UE de 01\/10 · 82,5% a 28\/12 · 54,7%"/);
});
