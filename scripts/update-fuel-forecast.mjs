#!/usr/bin/env node
/*
 * Atualiza data/fuel-forecast.json: previsão da variação dos combustíveis na próxima segunda-feira
 * (modelo e limites em scripts/lib/fuel-forecast.mjs). Só usa dias fechados, por isso duas execuções
 * no mesmo dia escrevem o mesmo. Os preços da API Aberta servem para medir o acerto real.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { getJson } from "./lib/http-json.mjs";
import { FUELS, parseDailySeries, toEurLitre, targetMonday, predictCents, recordPrice, liveAccuracy } from "./lib/fuel-forecast.mjs";

const chart = symbol => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`, { timeoutMs: 45000 });
const OUT = new URL("../data/fuel-forecast.json", import.meta.url);

let previous = { history: [], observed: [] };
try { previous = JSON.parse(await readFile(OUT, "utf8")); } catch { /* primeiro ficheiro */ }

const today = new Date().toISOString().slice(0, 10);
const monday = targetMonday(today);
const eurUsd = parseDailySeries(await chart("EURUSD=X"));
const predictions = {};
for (const [name, fuel] of Object.entries(FUELS)) {
  const series = toEurLitre(parseDailySeries(await chart(fuel.symbol)), eurUsd);
  if (!series.size) throw new Error(`Sem cotações de ${fuel.symbol}`);
  predictions[name] = predictCents(series, fuel.coef, monday, today);
}

let prices = null;
try {
  const list = (await getJson("https://api.apiaberta.pt/v1/fuel/prices", { timeoutMs: 30000 })).data;
  const price = slug => list.find(f => f.fuel_slug === slug)?.avg_price_eur;
  if (price("diesel") && price("gasoline_95")) prices = { diesel: price("diesel"), gasoline95: price("gasoline_95") };
} catch (error) {
  console.warn(`API Aberta sem resposta: ${error.message}`);
}
const observed = recordPrice(previous.observed || [], today, prices);

let history = previous.history || [];
let forecast = previous.forecast || null;
if (predictions.diesel && predictions.gasoline95) {
  forecast = { week: monday, days: predictions.diesel.days, diesel: predictions.diesel.cents, gasoline95: predictions.gasoline95.cents };
  history = [...history.filter(h => h.week !== monday), { week: monday, diesel: forecast.diesel, gasoline95: forecast.gasoline95 }].slice(-26);
}

if (!forecast) {
  console.log("Previsão dos combustíveis ainda sem dados suficientes (sai à quinta).");
} else {
  const accuracy = Object.fromEntries(Object.entries(FUELS).map(([name, fuel]) =>
    [name, { backtest: fuel.backtest, live: liveAccuracy(history.filter(h => h.week < today), observed, name) }]));
  const output = {
    forecast, accuracy, history, observed,
    _meta: { source: "Estimativa própria · Yahoo Finance (HO=F, RB=F, EUR/USD) e API Aberta", state: "live", observedAt: Date.parse(`${today}T00:00:00Z`) },
  };
  const comparable = data => JSON.stringify({ ...data, _meta: undefined });
  if (comparable(output) === comparable(previous)) {
    console.log(`Sem alterações (semana de ${forecast.week}).`);
  } else {
    await mkdir(new URL("../data/", import.meta.url), { recursive: true });
    await writeFile(OUT, `${JSON.stringify(output, null, 2)}\n`);
    console.log(`data/fuel-forecast.json atualizado: ${forecast.week}, gasóleo ${forecast.diesel} c, gasolina ${forecast.gasoline95} c.`);
  }
}
