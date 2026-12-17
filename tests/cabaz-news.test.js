import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  deltaFromTitle, deltaOnlyFromTitle, mergeCabazEntries, mergeFeeds, parseCabazNews, publicationWednesday,
  valueFromTitle,
} from "../scripts/lib/cabaz-news.mjs";

const item = (title, pubDate, link = "https://news.example/a") =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${pubDate}</pubDate></item>`;
const rss = items => `<rss><channel>${items.join("")}</channel></rss>`;

test("titles yield the basket value and the announced weekly change", () => {
  assert.equal(valueFromTitle("Cabaz alimentar desce 87 cêntimos para 255,86 euros – Deco Proteste - Agroportal"), 255.86);
  assert.equal(valueFromTitle("Cabaz alimentar volta a aumentar e ultrapassa os 256 euros - LUSA"), null);
  assert.equal(valueFromTitle("Cabaz de Natal custa 312,40 euros"), null);
  assert.equal(deltaFromTitle("Cabaz alimentar desce 87 cêntimos para 255,86 euros"), -0.87);
  assert.equal(deltaFromTitle("Cabaz alimentar da Deco sobe 1,34 euros numa semana e chega aos 255,56 euros"), 1.34);
  assert.equal(deltaFromTitle("Cabaz alimentar desce para 255,97 euros após três subidas"), null);
});

test("articles are grouped by the Wednesday of publication (Lisbon)", () => {
  assert.equal(publicationWednesday("Wed, 18 Nov 2026 10:00:00 GMT"), "2026-11-18");
  assert.equal(publicationWednesday("Thu, 19 Nov 2026 08:00:00 GMT"), "2026-11-18");
  assert.equal(publicationWednesday("Tue, 24 Nov 2026 23:30:00 GMT"), "2026-11-18");
});

test("news values need consensus or a change that matches the previous week", () => {
  const xml = rss([
    item("Cabaz alimentar desce 87 cêntimos para 255,86 euros – Deco Proteste - Agroportal", "Wed, 18 Nov 2026 11:00:00 GMT"),
    item("Cabaz alimentar desce 87 cêntimos para 255,86 euros - Dinheiro Vivo", "Wed, 18 Nov 2026 12:00:00 GMT"),
    item("Cabaz alimentar desce 44 cêntimos para 253,55 euros na última semana - ECO", "Wed, 28 Oct 2026 12:00:00 GMT"),
    item("Cabaz alimentar da Deco sobe 3,00 euros para 260,00 euros - X", "Wed, 21 Oct 2026 12:00:00 GMT"),
    item("Cabaz alimentar Deco sobe para 250,00 euros - A", "Wed, 04 Nov 2026 12:00:00 GMT"),
    item("Cabaz alimentar Deco desce para 251,00 euros - B", "Wed, 04 Nov 2026 13:00:00 GMT"),
  ]);
  const found = parseCabazNews(xml, [["2026-10-21", 253.99]]);
  const byDate = Object.fromEntries(found.map(f => [f.date, f]));
  assert.equal(byDate["2026-11-18"].value, 255.86);
  assert.match(byDate["2026-11-18"].how, /2 fontes/);
  assert.equal(byDate["2026-11-11"].value, 256.73);
  assert.equal(byDate["2026-11-11"].how, "derivado da variação");
  assert.equal(byDate["2026-10-28"].value, 253.55);
  assert.equal(byDate["2026-10-28"].how, "variação confirma semana anterior");
  assert.equal(byDate["2026-10-21"], undefined, "single source that contradicts the known week is ignored");
  assert.equal(byDate["2026-11-04"], undefined, "tied values are rejected");
});

const lusa = "Cabaz alimentar desce 2,56 euros numa semana mas cabaz de Natal atinge preço recorde - LUSA";
const dv = "Cabaz alimentar desce 2,56 euros numa semana mas cabaz de Natal atinge preço recorde - Dinheiro Vivo";
const pressnet = "Cabaz de Natal atinge valor mais alto de sempre, enquanto cabaz alimentar desce 2,56 euros - pressnet.pt";
const thursday = "Thu, 03 Dec 2026 11:00:00 GMT";
const lastWeek = [["2026-11-25", 256.01]];

test("change-only titles are read only when tied to the food basket", () => {
  assert.equal(deltaOnlyFromTitle(lusa), -2.56);
  assert.equal(deltaOnlyFromTitle(pressnet), -2.56);
  assert.equal(deltaOnlyFromTitle("Cabaz alimentar da Deco sobe 14 cêntimos - X"), 0.14);
  assert.equal(deltaOnlyFromTitle("Cabaz de Natal sobe 5,90 euros e cabaz alimentar baixa - X"), null);
  assert.equal(deltaOnlyFromTitle("Cabaz alimentar e cabaz de Natal sobe 5,90 euros - X"), null);
  assert.equal(deltaOnlyFromTitle("Cabaz alimentar desce três euros esta semana - SIC Notícias"), null);
  assert.equal(deltaOnlyFromTitle("Cabaz alimentar desce 87 cêntimos para 255,86 euros - X"), null);
});

test("a week announced only by its change needs two outlets agreeing on it", () => {
  const found = parseCabazNews(rss([lusa, dv, pressnet].map(t => item(t, thursday))), lastWeek);
  assert.deepEqual(found.map(f => [f.date, f.value, f.how]),
    [["2026-12-02", 253.45, "variação de 3 fontes sobre semana anterior"]]);
  assert.deepEqual(parseCabazNews(rss([item(lusa, thursday)]), lastWeek), []);
  assert.deepEqual(parseCabazNews(rss([item(lusa, thursday), item(lusa, thursday)]), lastWeek), []);
  assert.deepEqual(parseCabazNews(rss([lusa, dv].map(t => item(t, thursday))), []), []);
  const other = "Cabaz alimentar desce 3,10 euros numa semana - ECO";
  assert.deepEqual(parseCabazNews(rss([lusa, dv, other].map(t => item(t, thursday))), lastWeek), []);
});

test("merged feeds count each headline once", () => {
  const merged = mergeFeeds([rss([item(lusa, thursday)]), rss([item(lusa, thursday), item(dv, thursday)])]);
  assert.equal(merged.match(/<item>/g).length, 2);
});

test("merge keeps earlier weeks and rejects implausible jumps", () => {
  const merged = mergeCabazEntries([["2026-11-11", 256.73, "a", ""]], [
    { date: "2026-11-18", value: 255.86, title: "t", how: "2 fontes", link: "l" },
    { date: "2026-11-25", value: 290, title: "t", how: "2 fontes", link: "l" },
  ]);
  assert.deepEqual(merged.map(e => [e[0], e[1]]), [["2026-11-11", 256.73], ["2026-11-18", 255.86]]);
});

test("committed cabaz snapshot is valid for the dashboard card", async () => {
  const data = JSON.parse(await readFile(new URL("../data/cabaz.json", import.meta.url), "utf8"));
  assert.ok(data.entries.length > 0);
  let previous = null;
  for (const [date, value] of data.entries) {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(value > 150 && value < 400);
    if (previous) assert.ok(date > previous);
    previous = date;
  }
});

test("reads the value when the headline starts with the Christmas basket and omits DECO", () => {
  const title = "Cabaz de Natal recua, mas cabaz alimentar essencial sobe para 255,84 euros";
  assert.equal(valueFromTitle(`${title} - Record`), 255.84);
  // O nome do jornal não conta como região.
  assert.equal(valueFromTitle(`${title} - JM Madeira`), 255.84);
  assert.equal(valueFromTitle("Cabaz alimentar na Madeira sobe para 270,12 euros - JM Madeira"), null);
  const item = t => `<item><title>${t}</title><link>https://x.test/</link><pubDate>Wed, 09 Dec 2026 10:00:00 GMT</pubDate></item>`;
  const found = parseCabazNews(`<rss>${item(`${title} - Record`)}${item(`${title} - JM Madeira`)}</rss>`, [["2026-12-02", 253.44]]);
  assert.deepEqual(found.map(f => [f.date, f.value, f.sources]), [["2026-12-09", 255.84, 2]]);
});

test("reads 'fica em' and similar verbs, so both 16-12 headlines count as sources", () => {
  const titles = [
    "Cabaz de Natal cai pela 2.ª semana e cabaz alimentar desce para 254,78 euros - Jornal Económico",
    "Cabaz de Natal desce pela segunda semana e cabaz alimentar fica em 254,78 euros - pressnet.pt",
  ];
  const found = parseCabazNews(rss(titles.map(t => item(t, "Wed, 16 Dec 2026 10:00:00 GMT"))), [["2026-12-09", 255.84]]);
  assert.deepEqual(found.map(f => [f.date, f.value, f.sources]), [["2026-12-16", 254.78, 2]]);
  for (const verb of ["fica-se pelos", "fixa-se em", "passa a custar", "custa agora"])
    assert.equal(valueFromTitle(`Cabaz alimentar ${verb} 254,78 euros - Jornal`), 254.78, verb);
  assert.equal(valueFromTitle("Cabaz alimentar estável e cabaz de Natal fica em 254,78 euros - Jornal"), null);
});
