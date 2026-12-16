import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import "./nf-context.js";

const json = async name => JSON.parse(await readFile(`tests/fixtures/eurostat-${name}.json`, "utf8"));

async function load() {
  const context = vm.createContext({ Date, Math, JSON, String, Number, Object, Array, Promise, console });
  context.window = context;
  vm.runInContext(await readFile("src/cards/jobs-gdp.js", "utf8"), context);
  return context;
}

test("Eurostat JSON-stat: series by country and unit", async () => {
  const context = await load();
  const s = context.jobsGdpSummary(await json("une_rt_m"), await json("namq_10_gdp"));
  assert.equal(s.jobs.time, "2026-10");
  assert.equal(s.jobs.series.length, 13);
  assert.ok(s.jobs.value > 3 && s.jobs.value < 12);
  assert.notEqual(s.jobs.change, null);
  assert.equal(s.qoq.time, "2026-Q3");
  assert.equal(s.qoq.series.length, 8);
  assert.equal(s.qoq.provisional, true);
  assert.notEqual(s.qoq.value, s.yoy.value);
});

test("Eurostat JSON-stat: unknown country or empty answer gives nothing", async () => {
  const context = await load();
  assert.equal(context.parseEurostat(await json("une_rt_m"), { geo: "XX" }).length, 0);
  assert.equal(context.parseEurostat({}, { geo: "PT" }).length, 0);
  assert.equal(context.jobsGdpSummary({}, {}), null);
});

test("jobs card renders both indicators", async () => {
  const context = await load();
  const body = { innerHTML: "" };
  const data = context.jobsGdpSummary(await json("une_rt_m"), await json("namq_10_gdp"));
  context.document = { getElementById: () => body };
  context.lsGet = () => data;
  await context.loadJobsGdp();
  assert.match(body.innerHTML, /Desemprego/);
  assert.match(body.innerHTML, /PIB em volume/);
});
