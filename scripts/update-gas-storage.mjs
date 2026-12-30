#!/usr/bin/env node
/*
 * Atualiza data/gas-storage.json com as reservas de gás (GIE AGSI). Precisa de AGSI_API_KEY no ambiente.
 * Falhas passageiras (429, 5xx, timeout, rede) são repetidas; se a fonte falhar, o ficheiro anterior fica como está.
 */
import { writeFile } from "node:fs/promises";
import { agsiClient, collectStorage } from "./lib/gas-storage.mjs";

const key = process.env.AGSI_API_KEY;
if (!key) { console.error("AGSI_API_KEY em falta."); process.exit(1); }

const levels = await collectStorage(agsiClient(key));
const storage = { ...levels, _meta: { source: "GIE AGSI", state: "live", observedAt: levels.date, url: "https://agsi.gie.eu" } };
await writeFile(new URL("../data/gas-storage.json", import.meta.url), `${JSON.stringify(storage, null, 1)}\n`);
console.log(`data/gas-storage.json: UE ${storage.eu.full}% em ${storage.date}.`);
