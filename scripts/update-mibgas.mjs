#!/usr/bin/env node
/*
 * Atualiza data/mibgas.json com o preço diário do gás no MIBGAS (PVB, D+1).
 * O MIBGAS não envia CORS, por isso o painel lê este ficheiro. Corre com os restantes
 * dados (scripts/update-data.mjs). Só reescreve o ficheiro quando os dados mudam.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { MIBGAS_PAGE, mibgasCsvUrl, parseMibgasCsv, summarizeMibgas } from "./lib/mibgas.mjs";
import { getBuffer } from "./lib/http-json.mjs";

const OUT = new URL("../data/mibgas.json", import.meta.url);
const KEEP = 90;
const year = new Date().getUTCFullYear();

const load = async y => parseMibgasCsv((await getBuffer(mibgasCsvUrl(y))).toString("utf8"));

// Nos primeiros dias de janeiro o ficheiro do ano pode ainda não existir ou ter poucos dias.
let series = [];
try { series = await load(year); } catch (error) { console.log(`Ficheiro de ${year} indisponível: ${error.message}`); }
if (series.length < KEEP) series = [...await load(year - 1), ...series];

const summary = summarizeMibgas(series, KEEP);
if (!summary || summary.series.length < 30) throw new Error("Série do MIBGAS sem dados suficientes");

const output = {
  ...summary,
  _meta: {
    source: "MIBGAS · preço diário PVB, produto D+1",
    state: "live",
    observedAt: summary.latest.date,
    url: MIBGAS_PAGE,
  },
};
const text = `${JSON.stringify(output)}\n`;
let previous = "";
try { previous = await readFile(OUT, "utf8"); } catch { /* primeiro ficheiro */ }
if (previous === text) {
  console.log(`MIBGAS sem alterações (${summary.latest.date}: ${summary.latest.value} €/MWh).`);
} else {
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  await writeFile(OUT, text);
  console.log(`data/mibgas.json atualizado: ${summary.latest.date} = ${summary.latest.value} €/MWh.`);
}
