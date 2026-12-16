#!/usr/bin/env node
/*
 * Atualiza data/lottery.json com o último sorteio do Euromilhões e do Totoloto (Santa Casa).
 * A Santa Casa só publica HTML e sem CORS, por isso corre no cron, como as outras fontes de
 * scripts/update-data.mjs. Se um jogo falhar, mantém o resultado anterior desse jogo;
 * só reescreve o ficheiro quando os dados mudam.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { getBuffer } from "./lib/http-json.mjs";
import { parseResult } from "./lib/santacasa-results.mjs";

const BASE = "https://www.jogossantacasa.pt/web/SCCartazResult";
const GAMES = { euromilhoes: `${BASE}/euroMilhoes`, totoloto: `${BASE}/totolotoNew` };
const OUT = new URL("../data/lottery.json", import.meta.url);

let previous = null;
try { previous = JSON.parse(await readFile(OUT, "utf8")); } catch { /* primeiro ficheiro */ }

const output = {};
const failed = [];
for (const [game, url] of Object.entries(GAMES)) {
  try {
    const body = await getBuffer(url, { timeoutMs: 45000, accept: "text/html" });
    const result = parseResult(new TextDecoder("latin1").decode(body));
    if (!result) throw new Error("página sem resultado");
    output[game] = { ...result, url };
  } catch (error) {
    failed.push(`${game}: ${error.message}`);
    if (previous?.[game]) output[game] = previous[game];
  }
}
if (failed.length === Object.keys(GAMES).length) throw new Error(`Santa Casa: ${failed.join(" · ")}`);
for (const reason of failed) console.log(`AVISO: ${reason}`);

const latest = Object.values(output).map(r => r.date).sort().at(-1);
output._meta = { source: "Santa Casa · Jogos Santa Casa", state: "live", observedAt: Date.parse(`${latest}T20:00:00Z`) };
const summary = Object.entries(output).filter(([k]) => k !== "_meta").map(([k, r]) => `${k} ${r.draw}`).join(", ");
const json = `${JSON.stringify(output, null, 2)}\n`;
if (previous && `${JSON.stringify(previous, null, 2)}\n` === json) {
  console.log(`Sem alterações (${summary}).`);
} else {
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  await writeFile(OUT, json);
  console.log(`data/lottery.json atualizado: ${summary}.`);
}
