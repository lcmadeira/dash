#!/usr/bin/env node
/*
 * Verifica se os data/*.json estão em dia. Sai com 1 se algum estiver atrasado.
 * Uso: node scripts/check-data-freshness.mjs [--dir pasta] [--markdown ficheiro]
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RULES, checkFreshness, freshnessTable } from "./lib/data-freshness.mjs";

const option = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const dir = option("--dir") ?? fileURLToPath(new URL("../data/", import.meta.url));

const files = {};
for (const name of new Set(RULES.map(r => r[1]))) {
  try { files[name] = JSON.parse(await readFile(join(dir, name), "utf8")); } catch { /* conta como atrasado */ }
}

const results = checkFreshness(files);
const table = freshnessTable(results);
console.log(table);
const out = option("--markdown");
if (out) await writeFile(out, `${table}\n`);
const late = results.filter(r => r.late).length;
if (late) { console.log(`\n${late} fonte(s) em atraso.`); process.exitCode = 1; }
