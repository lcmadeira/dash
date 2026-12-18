import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyEuribor, applyInflation, applyObserved, euriborParts, lastDayOfPeriod, periodFromLabel, replaceAutoBlock } from "../scripts/lib/fallbacks.mjs";

const rows = (base, start = 1) => Array.from({ length: 10 }, (_, i) => ({ period: `2026-${String(start + i).padStart(2, "0")}`, value: base + i / 100 }));
const series = { "1M": rows(2), "3M": rows(2.2), "6M": rows(2.4), "12M": rows(2.6) };

test("euriborParts takes the latest month, the previous one and up to eight history rows", () => {
  const parts = euriborParts(series);
  assert.equal(parts.latestPeriod, "2026-10");
  assert.equal(parts.updated, "Out 2026");
  assert.deepEqual(parts.rates["3M"], { val: 2.29, prev: 2.28 });
  assert.equal(parts.hist.length, 8);
  assert.deepEqual(parts.hist[0], ["Out 26", 2.29, 2.49, 2.69]);
});

test("euriborParts ignores months where a term is missing and rejects a missing term", () => {
  const partial = { ...series, "12M": series["12M"].slice(0, 8) };
  assert.equal(euriborParts(partial).latestPeriod, "2026-08");
  assert.throws(() => euriborParts({ ...series, "6M": [] }), /6M/);
  assert.throws(() => euriborParts({ ...series, "1M": [series["1M"][0]], "3M": [series["3M"][0]], "6M": [series["6M"][0]], "12M": [series["12M"][0]] }), /dois meses/);
});

test("the real src/config.js takes every generated block and a second pass changes nothing", async () => {
  const src = await readFile(new URL("../src/config.js", import.meta.url), "utf8");
  const parts = euriborParts(series);
  let out = applyEuribor(src, parts);
  out = applyInflation(out, [{ m: "Nov 2026", pt: 3.4, eu: 3.7 }, { m: "Out 2026", pt: 3.9, eu: 4 }, { m: "Set 2026", pt: 3.6, eu: 3.8 }]);
  out = applyObserved(out, { euribor: "2026-10-31", inf: "2026-11-30" });
  assert.match(out, /updated: "Out 2026"/);
  assert.match(out, /term: "3M",[^\n]*val: 2\.290, prev: 2\.280/);
  assert.match(out, /\{m:"Out 2026",pt:3\.9,eu:4\.0\}/);
  assert.match(out, /euribor: \{[^\n]*observedAt: "2026-10-31"/);
  assert.match(out, /inf: \{[^\n]*observedAt: "2026-11-30"/);
  assert.match(out, /bceNext: \{/, "o que é manual fica");
  assert.equal(applyObserved(applyInflation(applyEuribor(out, parts), [{ m: "Nov 2026", pt: 3.4, eu: 3.7 }, { m: "Out 2026", pt: 3.9, eu: 4 }, { m: "Set 2026", pt: 3.6, eu: 3.8 }]), { euribor: "2026-10-31", inf: "2026-11-30" }), out);
  new Function(out.replace(/window\./g, "globalThis."));
});

test("missing or repeated markers fail loudly", () => {
  assert.throws(() => replaceAutoBlock("nada", "inflation", "x"), /auto:inflation/);
  const block = "  // <auto:x>\nold\n  // </auto:x>\n";
  assert.throws(() => replaceAutoBlock(block + block, "x", "y"), /auto:x/);
  assert.equal(replaceAutoBlock(block, "x", "new\n"), "  // <auto:x>\nnew\n  // </auto:x>\n");
  assert.throws(() => applyInflation("", [{ m: "Nov 2026", pt: 1, eu: 1 }]), /três meses/);
});

test("period helpers", () => {
  assert.equal(lastDayOfPeriod("2026-02"), "2026-02-28");
  assert.equal(lastDayOfPeriod("2028-02"), "2028-02-29");
  assert.equal(periodFromLabel("Nov 2026"), "2026-11");
  assert.throws(() => periodFromLabel("Xyz 2026"), /inválida/);
  assert.throws(() => lastDayOfPeriod("2026-13"), /inválido/);
});
