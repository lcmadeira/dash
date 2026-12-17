import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { addDays, liveAccuracy, predictCents, recordPrice, targetMonday } from "../scripts/lib/fuel-forecast.mjs";

const window = {};
vm.runInNewContext(await readFile(new URL("../src/cards/ahead.js", import.meta.url), "utf8"), { window, document: {} });
const { cheapestBlock, buildAgenda, fuelPhrase } = window.aheadHelpers;
const plain = value => JSON.parse(JSON.stringify(value));

test("cheapest 3-hour block is reported in Lisbon time (OMIE publishes Madrid time)", () => {
  const periods = Array.from({ length: 96 }, (_, i) => ({ period: i + 1, priceMwh: i >= 56 && i < 68 ? 10 : 100 }));
  const block = cheapestBlock(periods);
  assert.deepEqual([block.from, block.to, block.price], ["13:00", "16:00", 10]);
  assert.equal(cheapestBlock([]), null);
});

test("agenda keeps the next 7 days: deadlines, ECB, public holidays and rolled-over jackpots", () => {
  const agenda = buildAgenda("2026-12-17", {
    deadlines: [{ date: "2026-12-20", title: "IMI" }, { date: "2027-01-31", title: "Longe" }],
    ecbDates: ["2026-12-17", "2027-02-04"],
    holidays: [{ date: "2026-12-24", localName: "Tolerância", types: ["Optional"] }, { date: "2026-12-24", localName: "Feriado" }],
    lottery: { euromilhoes: { date: "2026-12-15", jackpot: 28000000, prizes: [{ winners: 0 }] },
      totoloto: { date: "2026-12-16", jackpot: 2000000, prizes: [{ winners: 1 }] } },
  });
  assert.deepEqual(plain(agenda.map(i => [i.date, i.href])), [
    ["2026-12-17", "#card-euribor"], ["2026-12-18", "#card-lottery"], ["2026-12-20", "#card-tax"], ["2026-12-24", "#card-hol"],
  ]);
  assert.equal(fuelPhrase(0.2), "sem mexida relevante");
  assert.equal(fuelPhrase(-5.6), "▼ desce cerca de 6 cênt.");
});

test("fuel forecast waits for 3 closed days of the previous week", () => {
  assert.equal(targetMonday("2026-12-17"), "2026-12-21");
  assert.equal(targetMonday("2026-12-21"), "2026-12-21");
  const series = new Map();
  for (let n = 0; n < 5; n++) {
    series.set(addDays("2026-11-30", n), 1.00);
    series.set(addDays("2026-12-07", n), 1.00);
    series.set(addDays("2026-12-14", n), 1.10);
  }
  assert.equal(predictCents(series, [0.5, 0], "2026-12-21", "2026-12-16"), null);
  assert.deepEqual(predictCents(series, [0.5, 0], "2026-12-21", "2026-12-17"), { cents: 5, days: 3 });
});

test("real accuracy uses the price seen from Tuesday on, one per week", () => {
  let observed = recordPrice([], "2026-12-14", { diesel: 2.05 });
  assert.deepEqual(observed, []);
  observed = recordPrice(observed, "2026-12-15", { diesel: 2.00 });
  observed = recordPrice(observed, "2026-12-16", { diesel: 1.90 });
  observed = recordPrice(observed, "2026-12-22", { diesel: 1.95 });
  assert.deepEqual(observed.map(o => o.diesel), [2.00, 1.95]);
  assert.deepEqual(liveAccuracy([{ week: "2026-12-21", diesel: -4 }], observed, "diesel"), { hit: 1, total: 1 });
});
