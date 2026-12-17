#!/usr/bin/env node
/*
 * Gera data/feed.xml (novidades) e data/calendar.ics (prazos, BCE, Fed e feriados) para subscrever
 * fora do painel, e data/share/*.png (imagem de cada novidade). Corre no fim de scripts/update-data.mjs, depois de os outros dados estarem escritos.
 * As datas vêm das listas que o painel já usa (tax-calendar.js e economic-calendar.js).
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { getJson } from "./lib/http-json.mjs";
import { buildAtom, buildIcs, mergeEntries, newsItems, nextAgenda } from "./lib/feeds.mjs";
import { withShareImages } from "./lib/share-images.mjs";

const root = path => new URL(`../${path}`, import.meta.url);
const readText = path => readFile(root(path), "utf8").catch(() => "");
const readJson = async path => { try { return JSON.parse(await readFile(root(path), "utf8")); } catch { return null; } };

async function writeIfChanged(path, text) {
  if (await readText(path) === text) return false;
  await mkdir(root("data/"), { recursive: true });
  await writeFile(root(path), text);
  return true;
}

const optional = async (label, load) => {
  try { return await load(); } catch (error) { console.warn(`${label} indisponível: ${error.message}`); return null; }
};

const euribor = await optional("Euribor", () => getJson("https://dash-data-gateway.luiscarlosmadeira.workers.dev/v1/euribor", { timeoutMs: 45000 }));
const inflation = await optional("Inflação", async () => {
  const data = await getJson("https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/PRC_HICP_MINR?format=JSON&geo=PT&unit=RCH_A&coicop18=TOTAL&lastTimePeriod=1", { timeoutMs: 45000 });
  const [period, index] = Object.entries(data.dimension.time.category.index)[0];
  return Number.isFinite(data.value[index]) ? { period, value: data.value[index] } : null;
});

const today = new Date().toISOString().slice(0, 10);
/* Prazos, reuniões e feriados: para as novidades e para o calendário. */
async function pageGlobals(path) {
  const window = {};
  vm.runInNewContext(await readFile(root(path), "utf8"), { window, document: {}, Intl });
  return window;
}
const { TAX_DEADLINES } = await pageGlobals("src/cards/tax-calendar.js");
const { ECB_MEETING_DATES, FOMC_MEETING_DATES } = await pageGlobals("src/widgets/economic-calendar.js");
const year = Number(today.slice(0, 4));
const holidays = await optional("Feriados", async () => {
  const all = [];
  for (const y of [year, year + 1]) {
    const list = await getJson(`https://date.nager.at/api/v3/PublicHolidays/${y}/PT`, { timeoutMs: 45000 });
    all.push(...list.filter(h => h.global !== false && (!h.types || h.types.includes("Public"))));
  }
  return all;
});
/* Amanhã é publicado à tarde; até lá fica o de hoje. */
const { aheadHelpers } = await pageGlobals("src/cards/ahead.js");
const lisbonDay = offset => new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const electricity = await optional("Eletricidade", async () => {
  for (const date of [lisbonDay(1), lisbonDay(0)]) {
    const day = await getJson(`https://dash-data-gateway.luiscarlosmadeira.workers.dev/v1/electricity?date=${date}`, { timeoutMs: 45000 });
    const block = aheadHelpers.cheapestBlock(day.periods);
    if (block) return { date, block };
  }
  return null;
});

const items = newsItems({
  euribor, inflation, electricity,
  lottery: await readJson("data/lottery.json"),
  imob: await readJson("data/imob.json"),
  wages: await readJson("data/salarios.json"),
  agenda: nextAgenda(TAX_DEADLINES, holidays || [], lisbonDay(0)),
  cabaz: await readJson("data/cabaz.json"),
  dams: await readJson("data/dams.json"),
  aforro: await readJson("data/aforro.json"),
  forecast: await readJson("data/fuel-forecast.json"),
});
const entries = await withShareImages(mergeEntries(await readJson("data/feed-entries.json") || [], items, today), {
  root: fileURLToPath(root("")), enabled: process.env.DASH_SHARE_IMAGES !== "off",
});
const feedChanged = [
  await writeIfChanged("data/feed-entries.json", `${JSON.stringify(entries, null, 2)}\n`),
  await writeIfChanged("data/feed.xml", buildAtom(entries)),
].some(Boolean);

const events = [
  ...TAX_DEADLINES.map(d => ({ date: d.date, title: `${d.tag}: ${d.title}`, detail: d.detail, url: d.url, alarmDays: 2 })),
  ...ECB_MEETING_DATES.map(date => ({ date, title: "BCE decide as taxas de juro" })),
  ...FOMC_MEETING_DATES.map(date => ({ date, title: "Fed decide as taxas de juro" })),
  ...(holidays || []).map(h => ({ date: h.date, title: `Feriado: ${h.localName}` })),
].filter(e => e.date >= `${year}-01-01`);
const calendarChanged = holidays ? await writeIfChanged("data/calendar.ics", buildIcs(events)) : false;

console.log(`Feed ${feedChanged ? "atualizado" : "sem alterações"} (${entries.length} entradas); calendário ${calendarChanged ? "atualizado" : "sem alterações"} (${events.length} eventos).`);
