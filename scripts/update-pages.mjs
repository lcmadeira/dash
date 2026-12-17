#!/usr/bin/env node
/*
 * Gera as páginas por tema (combustiveis/, luz/, euribor/, feriados/) e sitemap.xml.
 * Corre no fim de scripts/update-data.mjs. Uma fonte em falha mantém a página que já existe.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import vm from "node:vm";
import { getJson } from "./lib/http-json.mjs";
import { PAGES, buildSitemap, electricityPage, euriborPage, fuelPage, holidaysPage } from "./lib/pages.mjs";

const GATEWAY = "https://dash-data-gateway.luiscarlosmadeira.workers.dev";
const root = path => new URL(`../${path}`, import.meta.url);
const readText = path => readFile(root(path), "utf8").catch(() => "");
const lisbonDay = offset => new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

async function writeIfChanged(path, text) {
  if (await readText(path) === text) return false;
  await mkdir(new URL(".", root(path)), { recursive: true });
  await writeFile(root(path), text);
  return true;
}

/* Contas partilhadas com o painel: a janela mais barata e a prestação. */
async function pageGlobals(path) {
  const window = {};
  vm.runInNewContext(await readFile(root(path), "utf8"), { window, document: {}, Intl });
  return window;
}
const { aheadHelpers } = await pageGlobals("src/cards/ahead.js");
const { profileHelpers } = await pageGlobals("src/cards/profile.js");

const builders = {
  async combustiveis() {
    const forecast = JSON.parse(await readText("data/fuel-forecast.json") || "null");
    return fuelPage((await getJson("https://api.apiaberta.pt/v1/fuel/prices", { timeoutMs: 30000 })).data, forecast);
  },
  async luz() {
    /* O dia seguinte é publicado à tarde; até lá fica o de hoje. */
    for (const date of [lisbonDay(1), lisbonDay(0)]) {
      const day = await getJson(`${GATEWAY}/v1/electricity?date=${date}`, { timeoutMs: 45000 });
      const block = aheadHelpers.cheapestBlock(day.periods);
      if (block) return electricityPage(date, day.periods, block);
    }
    return null;
  },
  async euribor() {
    const data = await getJson(`${GATEWAY}/v1/euribor`, { timeoutMs: 45000 });
    return euriborPage(data.series, profileHelpers.monthlyPayment);
  },
  async feriados() {
    const today = lisbonDay(0), year = Number(today.slice(0, 4)), holidays = [];
    for (const y of [year, year + 1]) {
      const list = await getJson(`https://date.nager.at/api/v3/PublicHolidays/${y}/PT`, { timeoutMs: 45000 });
      holidays.push(...list.filter(h => h.global !== false && (!h.types || h.types.includes("Public"))));
    }
    return holidaysPage(holidays, today);
  },
};

const changed = [], failed = [], sitemap = [{ path: "" }];
for (const { slug } of PAGES) {
  const path = `${slug}/index.html`;
  try {
    const html = await builders[slug]();
    if (!html) throw new Error("sem dados");
    if (await writeIfChanged(path, html)) changed.push(slug);
  } catch (error) {
    failed.push(`${slug} (${error.message})`);
  }
  const page = await readText(path);
  if (page) sitemap.push({ path: `${slug}/`, date: page.match(/name="data-date" content="([^"]+)"/)?.[1] });
}
await writeIfChanged("sitemap.xml", buildSitemap(sitemap));

console.log(`Páginas: ${changed.length ? `atualizadas ${changed.join(", ")}` : "sem alterações"}${failed.length ? `; em falha: ${failed.join(", ")}` : ""}.`);
if (failed.length === PAGES.length) process.exitCode = 1;
