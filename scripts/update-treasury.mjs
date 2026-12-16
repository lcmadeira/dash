#!/usr/bin/env node
/*
 * Atualiza data/treasury.json com o spread 10Y−2Y da curva diária do Tesouro dos EUA (últimos 90 dias
 * de mercado). O Tesouro deixou de permitir a leitura pelo browser (sem CORS), por isso corre no cron,
 * como as outras fontes de scripts/update-data.mjs. Só reescreve o ficheiro quando os dados mudam.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { getBuffer } from "./lib/http-json.mjs";
import { parseTreasuryCurve } from "./lib/treasury-curve.mjs";

const CSV = year => "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
  + `${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;
const OUT = new URL("../data/treasury.json", import.meta.url);
const get = async year => parseTreasuryCurve(new TextDecoder("utf-8").decode(await getBuffer(CSV(year), { timeoutMs: 45000, accept: "text/csv" })));

const year = new Date().getUTCFullYear();
let rows = await get(year);
// No início do ano o ficheiro tem poucos dias: completa com o ano anterior.
if (rows.length < 90) rows = [...await get(year - 1), ...rows];
rows = rows.slice(-90);
if (rows.length < 90) throw new Error(`Curva do Tesouro incompleta (${rows.length} dias)`);

let previous = null;
try { previous = JSON.parse(await readFile(OUT, "utf8")); } catch { /* primeiro ficheiro */ }
const last = rows.at(-1)[0];
const output = {
  unit: "pp",
  rows,
  _meta: { source: "US Treasury · curva diária (10Y−2Y)", state: "live", observedAt: Date.parse(`${last}T20:00:00Z`) },
};
const text = `${JSON.stringify(output)}\n`;
if (previous && `${JSON.stringify(previous)}\n` === text) {
  console.log(`Sem alterações (${last}).`);
} else {
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  await writeFile(OUT, text);
  console.log(`data/treasury.json atualizado: ${last}, spread ${rows.at(-1)[1]} pp.`);
}
