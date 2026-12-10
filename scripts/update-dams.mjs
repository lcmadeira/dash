#!/usr/bin/env node
/*
 * Atualiza data/dams.json a partir do boletim mensal de albufeiras do SNIRH (APA).
 * O SNIRH recusa pedidos de servidores (Cloudflare e runners do GitHub, 403), por isso
 * corre no portátil do utilizador: ~/scripts/dash-update-dams.sh (cron diário às 10:20),
 * que faz commit e push de data/dams.json quando o boletim muda.
 * Usa o mesmo leitor da tabela que o gateway (worker/src/index.js).
 * Só reescreve o ficheiro quando os dados mudam (sem carimbos de hora variáveis).
 * Não contacta o SNIRH enquanto o boletim guardado for o do mês anterior.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { parseSnirhTable } from "../worker/src/index.js";
import { getBuffer } from "./lib/http-json.mjs";
import { upToDateMessage } from "./lib/dams-period.mjs";

const PAGE = "https://snirh.apambiente.pt/index.php?idMain=1&idItem=1.3";
const TABLE = "https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php";
const OUT = new URL("../data/dams.json", import.meta.url);
/* O SNIRH tem cortes intermitentes (ECONNRESET, ligação sem resposta): 3 tentativas espaçadas. */
async function getLatin1(url) {
  return new TextDecoder("latin1").decode(await getBuffer(url, { timeoutMs: 60000, accept: "text/html" }));
}

let previous = "";
try { previous = await readFile(OUT, "utf8"); } catch { /* primeiro ficheiro */ }
let savedPeriod;
try { savedPeriod = JSON.parse(previous).period; } catch { /* ficheiro em falta ou inválido */ }
const upToDate = upToDateMessage(savedPeriod);
if (upToDate) {
  console.log(upToDate);
  process.exit(0);
}

const page = await getLatin1(PAGE);
const match = /ALBUFBOL_AbreTabelaGeral\('(\d{4})','(\d{1,2})'/.exec(page);
if (!match) throw new Error("Parâmetros do boletim não encontrados na página do SNIRH");
const table = await getLatin1(`${TABLE}?percOUvolum=0&anohi=${match[1]}&mes=${match[2]}&bacia=&albuf=&albuftblgeralopcao=&zonas=`);
const parsed = parseSnirhTable(table, Number(match[1]));
if (!parsed || parsed.basins.length < 8 || !Number.isFinite(parsed.totalVal)) {
  throw new Error("Tabela do SNIRH sem dados válidos");
}

const output = {
  ...parsed,
  _meta: {
    source: "SNIRH · APA (albufeiras) · boletim mensal",
    state: "live",
    observedAt: Date.parse(`${parsed.period}-15T12:00:00Z`),
  },
};
const text = `${JSON.stringify(output, null, 2)}\n`;
if (previous === text) {
  console.log(`Sem alterações (${parsed.period}, total ${parsed.totalVal}%).`);
} else {
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  await writeFile(OUT, text);
  console.log(`data/dams.json atualizado: ${parsed.period} (${parsed.hydroYear} ${parsed.month}), total ${parsed.totalVal}%, ${parsed.basins.length} bacias.`);
}
