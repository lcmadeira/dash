import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import "./nf-context.js";

async function loadRealEstate(cached) {
  const elements = new Map(["imob-preco-val", "imob-preco-chg", "imob-trans-val", "imob-trans-chg", "imob-trans-sub", "imobRefQuarter", "imobSub1", "imobSub2", "imobSub3", "imobRefSrc"]
    .map(id => [id, { innerHTML: "", textContent: "", style: {} }]));
  const context = vm.createContext({
    console: { info() {}, log() {}, warn() {} },
    document: { getElementById: id => elements.get(id) || null, querySelectorAll: () => [], addEventListener() {} },
    window: {},
    $: id => elements.get(id) || null,
    lsGet: () => cached,
    setTimeout() {},
  });
  context.window = context;
  vm.runInContext(await readFile("src/cards/real-estate.js", "utf8"), context);
  await context.loadImob();
  return elements;
}

test("real-estate card rejects cached INE observations older than the validated reference", async () => {
  const elements = await loadRealEstate({ price: 1500, chgYoY: 4, period: "Q3 2021", periodFull: "3.º Trimestre de 2021", isLive: true });
  assert.equal(elements.get("imobRefQuarter").textContent, "INE · Q2 2026");
  assert.match(elements.get("imobRefSrc").innerHTML, /estático · ref\. Q2 2026/);
  assert.doesNotMatch(elements.get("imobRefSrc").innerHTML, /API live/);
});

test("real-estate card keeps a recent cached quarterly observation", async () => {
  const elements = await loadRealEstate({ price: 2300, chgYoY: 8.1, period: "Q2 2026", periodFull: "2.º Trimestre de 2026", isLive: true });
  assert.equal(elements.get("imobRefQuarter").textContent, "INE · Q2 2026");
  assert.match(elements.get("imobRefSrc").innerHTML, /INE API live/);
});

test("real-estate card shows transactions with their own quarter and a falling arrow", async () => {
  const elements = await loadRealEstate({ price: 2300, chgYoY: -1.4, period: "Q2 2026", isLive: true });
  assert.equal(elements.get("imob-preco-chg").textContent, "▼ -1,4% homólogo");
  assert.equal(elements.get("imob-trans-val").textContent, "41 575");
  assert.equal(elements.get("imob-trans-chg").textContent, "▼ -2,1% homólogo");
  assert.equal(elements.get("imob-trans-chg").style.color, "var(--red)");
  assert.equal(elements.get("imob-trans-sub").textContent, "€ 11,2 mil M vendas (+6,9%) · Q3 2026");
});

test("real-estate card prefers valid transactions from the data over the fallback", async () => {
  const transactions = { period: "Q4 2026", count: 43000, chgYoY: 1.5, valueBn: 12, valueChgYoY: 8 };
  const elements = await loadRealEstate({ price: 2300, chgYoY: 8.1, period: "Q2 2026", transactions });
  assert.equal(elements.get("imob-trans-val").textContent, "43 000");
  assert.equal(elements.get("imob-trans-chg").textContent, "▲ +1,5% homólogo");
  assert.equal(elements.get("imob-trans-sub").textContent, "€ 12,0 mil M vendas (+8,0%) · Q4 2026");
});
