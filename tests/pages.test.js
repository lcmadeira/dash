import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildSitemap, electricityPage, euriborPage, fuelPage, holidaysPage } from "../scripts/lib/pages.mjs";

const fuel = [
  { fuel_slug: "diesel", avg_price_eur: 1.984, min_price_eur: 1.719, updated_at: "2026-12-17T07:30:26Z" },
  { fuel_slug: "gasoline_95", avg_price_eur: 1.889, min_price_eur: 1.6, updated_at: "2026-12-17T07:30:26Z" },
];
const forecast = { forecast: { week: "2026-12-21", diesel: -5.4, gasoline95: 0.2 } };

test("fuel page puts the numbers in the HTML and drops a stale forecast", () => {
  const html = fuelPage(fuel, forecast);
  assert.match(html, /<meta name="data-date" content="2026-12-17"\/>/);
  assert.match(html, /gasóleo simples custa em média <strong>1,984 €\/L/);
  assert.match(html, /gasóleo deve descer cerca de 5 cênt\. e a gasolina 95 ficar na mesma/);
  assert.equal(html, fuelPage(fuel, forecast));
  assert.doesNotMatch(fuelPage(fuel, { forecast: { ...forecast.forecast, week: "2026-12-14" } }), /Previsão para/);
  assert.equal(fuelPage([], forecast), null);
});

test("electricity and Euribor pages state the date of their data", () => {
  const periods = Array.from({ length: 24 }, (_, i) => ({ priceMwh: 100 + i }));
  const power = electricityPage("2026-12-18", periods, { from: "23:00", to: "02:00", price: 101, dayMean: 111.5 });
  assert.match(power, /18 de dezembro de 2026/);
  assert.match(power, /das 23:00 às 02:00<\/strong>: 0,101 €\/kWh/);
  assert.match(power, /<th scope="row">23:00 \(véspera\)<\/th><td>0,100 €\/kWh<\/td>/);
  const series = { "6M": [{ period: "2026-10", value: 3 }, { period: "2026-11", value: 2.9 }] };
  const rates = euriborPage(series, () => 500);
  assert.match(rates, /2,900 %<\/strong> em novembro de 2026/);
  assert.match(rates, /−0,100 pp/);
  assert.match(rates, /500 € por mês/);
  assert.equal(euriborPage({}, () => 0), null);
});

test("holiday page picks the next one and escapes names", () => {
  const html = holidaysPage([
    { date: "2026-01-01", localName: "Ano Novo" }, { date: "2026-12-25", localName: "Natal <b>" },
    { date: "2027-01-01", localName: "Ano Novo" },
  ], "2026-12-17");
  assert.match(html, /<strong>Natal &lt;b&gt;<\/strong>, sexta-feira/);
  assert.match(html, /Feriados de 2027/);
  assert.doesNotMatch(html, /1 de janeiro<\/th><td>quinta-feira/);
});

test("sitemap has lastmod only where the page has a data date", () => {
  const xml = buildSitemap([{ path: "" }, { path: "luz/", date: "2026-12-18" }]);
  assert.match(xml, /<loc>https:\/\/lcmadeira\.github\.io\/dash\/<\/loc><\/url>/);
  assert.match(xml, /dash\/luz\/<\/loc><lastmod>2026-12-18<\/lastmod>/);
});

test("only the dashboard itself is kept as the offline page", async () => {
  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /isDashboard\) await caches/);
});
