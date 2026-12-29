#!/usr/bin/env node
/*
 * Atualiza data/gas-storage.json com as reservas de gás (GIE AGSI). Precisa de AGSI_API_KEY no ambiente.
 * Se a fonte falhar, o ficheiro anterior fica como está.
 */
import { writeFile } from "node:fs/promises";
import { collectStorage } from "./lib/gas-storage.mjs";

const key = process.env.AGSI_API_KEY;
if (!key) { console.error("AGSI_API_KEY em falta."); process.exit(1); }

async function get(query) {
  const res = await fetch(`https://agsi.gie.eu/api?${query}`, { headers: { "x-key": key }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`AGSI ${query}: HTTP ${res.status}`);
  const body = await res.json();
  if (body?.error) throw new Error(`AGSI ${query}: ${body.error}`);
  return body;
}

const levels = await collectStorage(get);
const storage = { ...levels, _meta: { source: "GIE AGSI", state: "live", observedAt: levels.date, url: "https://agsi.gie.eu" } };
await writeFile(new URL("../data/gas-storage.json", import.meta.url), `${JSON.stringify(storage, null, 1)}\n`);
console.log(`data/gas-storage.json: UE ${storage.eu.full}% em ${storage.date}.`);
