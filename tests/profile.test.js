import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/cards/profile.js", import.meta.url), "utf8");
const window = {};
vm.runInNewContext(source, { window, document: {}, Intl });
const { cleanProfile, monthlyPayment, quarterlyNet, profileResults } = window.profileHelpers;
const plain = value => JSON.parse(JSON.stringify(value));

test("payment matches the annuity formula", () => {
  assert.equal(monthlyPayment(100000, 6, 360).toFixed(2), "599.55");
  assert.equal(monthlyPayment(1200, 0, 12), 100);
  assert.equal(quarterlyNet(10000, 2.5).toFixed(2), "45.00");
});

test("only known fields inside their limits are kept, and never a timestamp", () => {
  assert.deepEqual(plain(cleanProfile({ capital: "120000", months: "0", spread: "0", index: "9M", fuel: "diesel", litres: "", timestamp: 1 })),
    { capital: 120000, spread: 0, fuel: "diesel" });
});

test("results cover only what was filled in and tolerate missing data", () => {
  const data = {
    euribor: { series: { "6M": [{ period: "2026-11", value: 5 }] } }, fuelPrices: { diesel: 2 },
    forecast: { week: "2026-12-21", diesel: -5, gasoline95: -2 }, aforro: { latest: { rate: 2.5 } }, today: "2026-12-17",
  };
  assert.deepEqual(plain(profileResults({}, data)), []);
  const lines = profileResults({ capital: 100000, months: 360, spread: 1, installment: 650, revision: 3, litres: 100, fuel: "diesel", savings: 10000 }, data);
  assert.match(lines[0].text, /revisão de março: 600\s€ · −50\s€ por mês/);
  assert.match(lines[1].text, /200\s€ por mês · mexida prevista para segunda: −5\s€/);
  assert.match(lines[2].text, /45\s€ líquidos/);
  assert.doesNotMatch(profileResults({ litres: 100, fuel: "diesel" }, { ...data, today: "2026-12-22" })[0].text, /prevista/);
  assert.match(profileResults({ capital: 100000, months: 360, spread: 1 }, {})[0].text, /indisponível/);
});

test("the profile never leaves the browser", () => {
  // Os pedidos usam só endereços fixos: nenhum inclui valores do perfil.
  const urls = [...source.matchAll(/json\(([^)]*)\)/g)].map(m => m[1]);
  assert.deepEqual(urls.filter(url => /profile|read\(|capital|savings|litres/.test(url)), []);
  assert.doesNotMatch(source, /method:\s*"POST"|sendBeacon|XMLHttpRequest/);
});
