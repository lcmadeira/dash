import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

async function load() {
  const context = vm.createContext({ Date, Math, JSON, String, Number, Object, Array, console });
  context.window = context;
  vm.runInContext(await readFile("src/cards/tax-calendar.js", "utf8"), context);
  return context;
}

test("tax calendar: next deadline, open window and year end", async () => {
  const { upcomingDeadlines, TAX_DEADLINES } = await load();
  const dec = upcomingDeadlines("2026-12-16");
  assert.equal(dec[0].date, "2027-02-28");
  assert.equal(dec[0].days, 74);
  const april = upcomingDeadlines("2027-04-10")[0];
  assert.equal(april.date, "2027-05-31");
  assert.equal(upcomingDeadlines("2027-04-10").find(d => d.from).open, true);
  assert.equal(upcomingDeadlines("2027-11-30")[0].days, 0);
  assert.equal(upcomingDeadlines("2027-12-01").length, 0);
  const dates = [...TAX_DEADLINES].map(d => d.date);
  assert.equal([...dates].sort().join(), [...dates].join());
});
