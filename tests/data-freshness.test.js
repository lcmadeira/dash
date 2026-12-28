import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { RULES, checkFreshness, freshnessTable } from "../scripts/lib/data-freshness.mjs";

const NOW = Date.parse("2026-12-21T14:00:00Z");
const files = {
  "lottery.json": { euromilhoes: { date: "2026-12-18" }, totoloto: { date: "2026-12-19" } },
  "cabaz.json": { entries: [["2026-12-16", 254.78]] },
  "treasury.json": { rows: [["2026-12-18", 0.17]] },
  "fuel-forecast.json": { forecast: { week: "2026-12-21" } },
  "feed-entries.json": [{ updated: "2026-12-17" }, { updated: "2026-12-21" }],
  "mibgas.json": { latest: { date: "2026-12-20" } },
  "dams.json": { period: "2026-11" },
  "aforro.json": { latest: { month: "2026-12" } },
  "exports.json": { period: { to: "2026-10" } },
  "imob.json": { latest: { period: "Q2 2026" } },
  "salarios.json": { quarters: [{ q: "2026-Q3" }] },
};
const byFile = results => Object.fromEntries(results.map(r => [r.file, r]));

test("data freshness reads every date format", () => {
  const r = byFile(checkFreshness(files, NOW));
  assert.deepEqual(Object.values(r).filter(x => x.late), []);
  assert.equal(r["feed-entries.json"].observed, "2026-12-21");
  assert.equal(r["dams.json"].observed, "2026-11-30");
  assert.equal(r["aforro.json"].observed, "2026-12-01");
  assert.equal(r["exports.json"].observed, "2026-10-31");
  assert.equal(r["imob.json"].observed, "2026-06-30");
  assert.equal(r["salarios.json"].observed, "2026-09-30");
});

test("data freshness flags only what passed its limit", () => {
  const old = { ...files, "lottery.json": { euromilhoes: { date: "2026-12-15" }, totoloto: { date: "2026-12-16" } } };
  const r = byFile(checkFreshness(old, NOW));
  assert.equal(r["lottery.json (Euromilhões)"].ageDays, 6);
  assert.equal(r["lottery.json (Euromilhões)"].late, true);
  assert.equal(r["lottery.json (Totoloto)"].late, false);
});

test("data freshness treats a missing file or date as late", () => {
  const r = byFile(checkFreshness({ "cabaz.json": { entries: [] } }, NOW));
  assert.equal(r["cabaz.json"].reason, "sem data reconhecível");
  assert.equal(r["dams.json"].reason, "ficheiro em falta ou inválido");
  assert.ok(Object.values(r).every(x => x.late));
  assert.match(freshnessTable(Object.values(r)), /⚠️ \| cabaz\.json \| sem data reconhecível \| — \| 17 \|/);
});

test("data freshness can read every published data file", async () => {
  const real = {};
  for (const name of new Set(RULES.map(r => r[1]))) real[name] = JSON.parse(await readFile(`data/${name}`, "utf8"));
  assert.deepEqual(checkFreshness(real, NOW).filter(r => r.late), []);
});

test("the basket tolerates one week without a published value, not two", () => {
  const files = { "cabaz.json": { entries: [["2026-12-16", 254.78]] } };
  const late = day => checkFreshness(files, Date.parse(`${day}T12:00:00Z`)).find(r => r.file === "cabaz.json").late;
  assert.equal(late("2027-01-02"), false);
  assert.equal(late("2027-01-03"), true);
});
