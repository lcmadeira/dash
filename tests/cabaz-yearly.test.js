import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

// app.js não corre fora do browser: carregar só o bloco das funções puras do cabaz.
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

const plain = v => JSON.parse(JSON.stringify(v));

test("a year ago is the reading closest to 52 weeks before", () => {
  const hist = [["2025-11-26", 243.65], ["2025-12-17", 244.37], ["2026-01-07", 241.83], ["2026-12-16", 254.78]];
  assert.deepEqual(plain(context.cabazYearAgo(hist, "2026-12-16")), ["2025-12-17", 244.37]);
  assert.equal(context.cabazYearAgo([["2026-09-02", 254], ["2026-12-16", 254.78]], "2026-12-16"), null);
  assert.equal(context.cabazYearAgo([], "2026-12-16"), null);
});

test("the chart position is proportional to the date", () => {
  assert.equal(context.cabazTimeX("2022-01-01", "2022-01-01", "2024-01-01", 300), 0);
  assert.equal(context.cabazTimeX("2023-01-01", "2022-01-01", "2024-01-01", 300), 150);
  assert.equal(context.cabazTimeX("2024-01-01", "2022-01-01", "2024-01-01", 300), 300);
  assert.equal(context.cabazTimeX("2022-01-01", "2022-01-01", "2022-01-01", 300), 300);
});

test("a missing week is only reported from the Thursday after publication", () => {
  assert.equal(context.cabazMissingWeek("2026-12-16", "2026-12-23"), null);
  assert.equal(context.cabazMissingWeek("2026-12-16", "2026-12-24"), "2026-12-23");
  assert.equal(context.cabazMissingWeek("2026-12-16", "2026-12-28"), "2026-12-23");
  assert.equal(context.cabazMissingWeek("2026-12-23", "2026-12-28"), null);
});
