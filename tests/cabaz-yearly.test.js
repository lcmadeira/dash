import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

// app.js não corre fora do browser: carregar só o bloco das médias anuais.
const source = await readFile("src/app.js", "utf8");
const block = source.slice(source.indexOf("const CABAZ_PRIMEIRO_ANO_CALCULADO"), source.indexOf("/* Histórico semanal (format"));
const context = vm.createContext({});
vm.runInContext(block, context);
const yearly = (annual, hist, year) => JSON.parse(JSON.stringify(context.cabazYearlyRows(annual, hist, year)));

const ANNUAL = [{ y: 2025, v: 243.5, note: "fixo" }, { y: 2026, v: 254.18, note: "parcial" }];
const HIST = [["2025-12-31", 100], ["2026-01-07", 250], ["2026-03-04", 252], ["2026-03-04", 252], ["2026-09-02", 254], ["2026-12-09", 256]];

test("the current year average comes from that year's weekly readings, without repeats", () => {
  const rows = yearly(ANNUAL, HIST, 2026);
  assert.deepEqual(rows.map(r => r.y), [2025, 2026]);
  assert.equal(rows[0].v, 243.5);
  assert.equal(rows[1].v, 253);
  assert.equal(rows[1].note, "Média de 4 registos · jan.–dez.");
});

test("with fewer than 4 readings the fixed value stays and a new year gets no bar", () => {
  const rows = yearly(ANNUAL, [["2026-01-07", 250], ["2027-01-06", 260]], 2027);
  assert.deepEqual(rows.map(r => [r.y, r.v]), [[2025, 243.5], [2026, 254.18]]);
});
