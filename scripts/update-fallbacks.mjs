#!/usr/bin/env node
/*
 * Atualiza os valores de reserva da Euribor e do IHPC em src/config.js (EURIBOR_FALLBACK e INFLATION_FALLBACK)
 * a partir das médias mensais do BCE (gateway /v1/euribor) e do Eurostat (PRC_HICP_MINR).
 * Corre à mão, uma vez por mês ou depois de uma reunião do BCE; não vai para o cron porque mexe em src/
 * (depois: python3 scripts/bump-asset-versions.py AAAAMMDD-N e uma pull request).
 * Só reescreve os blocos marcados `// <auto:…>`; bce, bceNext, peak e spreadBancario ficam à mão.
 * `--dry-run` mostra o resultado sem gravar.
 */
import { readFile, writeFile } from "node:fs/promises";
import vm from "node:vm";
import { getBuffer } from "./lib/http-json.mjs";
import { applyEuribor, applyInflation, applyObserved, euriborParts, lastDayOfPeriod, periodFromLabel } from "./lib/fallbacks.mjs";

const CONFIG = new URL("../src/config.js", import.meta.url);
const GATEWAY = "https://dash-data-gateway.luiscarlosmadeira.workers.dev";
const EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/PRC_HICP_MINR"
  + "?geo=PT&geo=EA20&geo=EA21&unit=RCH_A&coicop18=TOTAL&lastTimePeriod=8&lang=en";
const dryRun = process.argv.includes("--dry-run");

const getJson = async url => JSON.parse(new TextDecoder("utf-8").decode(await getBuffer(url, { timeoutMs: 60000, accept: "application/json" })));

/* parseEurostatInflation vive no card (script clássico do browser): carrega-se aqui num contexto vm. */
async function loadParser() {
  const context = vm.createContext({ console: { log() {}, warn() {} }, AbortSignal, window: {} });
  context.window = context;
  vm.runInContext(await readFile(new URL("../src/cards/inflation.js", import.meta.url), "utf8"), context);
  return context.parseEurostatInflation;
}

const original = await readFile(CONFIG, "utf8");
const euribor = euriborParts((await getJson(`${GATEWAY}/v1/euribor`)).series);
const inflationRows = (await loadParser())(await getJson(EUROSTAT));
if (!inflationRows) throw new Error("Resposta do Eurostat sem IHPC utilizável");

let next = applyEuribor(original, euribor);
next = applyInflation(next, inflationRows);
next = applyObserved(next, {
  euribor: lastDayOfPeriod(euribor.latestPeriod),
  inf: lastDayOfPeriod(periodFromLabel(inflationRows[0].m)),
});

const summary = `Euribor até ${euribor.updated} (3M ${euribor.rates["3M"].val}%), IHPC até ${inflationRows[0].m} (PT ${inflationRows[0].pt} / EA ${inflationRows[0].eu})`;
if (next === original) {
  console.log(`Sem alterações: ${summary}`);
} else if (dryRun) {
  console.log(`(dry-run) Haveria alterações: ${summary}`);
} else {
  await writeFile(CONFIG, next);
  console.log(`src/config.js atualizado: ${summary}`);
  console.log("Falta: python3 scripts/bump-asset-versions.py AAAAMMDD-N e abrir a pull request.");
}
