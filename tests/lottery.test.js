import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import "./nf-context.js";
import { parseDraw, parseEuro, parseJackpot, parsePrizes, parseResult } from "../scripts/lib/santacasa-results.mjs";

const plain = v => JSON.parse(JSON.stringify(v));
const fixture = name => readFile(`tests/fixtures/santacasa-${name}.html`, "utf8");

test("Santa Casa: Euromilhões draw, key, jackpot and prizes", async () => {
  const r = parseResult(await fixture("euromilhoes"));
  assert.deepEqual([r.draw, r.date, r.weekday], ["100/2026", "2026-12-15", "terça-feira"]);
  assert.deepEqual(r.numbers, [11, 19, 25, 43, 50]);
  assert.deepEqual(r.extras, [2, 6]);
  assert.equal(r.jackpot, 28000000);
  assert.equal(r.prizes.length, 13);
  assert.deepEqual(r.prizes[0], { tier: "1.º Prémio", match: "5 Números + 2 Estrelas", winnersPT: 0, winners: 0, amount: null });
  assert.deepEqual(r.prizes[3], { tier: "4.º Prémio", match: "4 Números + 2 Estrelas", winnersPT: 3, winners: 23, amount: 1501.21 });
  assert.equal(r.prizes.at(-1).winners, 745164);
});

test("Santa Casa: Totoloto has one winners column and a refund tier", async () => {
  const html = await fixture("totoloto");
  assert.deepEqual(parseDraw(html).extras, [7]);
  assert.equal(parseDraw(html).date, "2026-12-12");
  assert.equal(parseJackpot(html), 1800000);
  const prizes = parsePrizes(html);
  assert.equal(prizes.length, 6);
  assert.deepEqual(prizes[2], { tier: "3.º Prémio", match: "4 Números", winnersPT: null, winners: 119, amount: 429.76 });
  assert.equal(prizes.at(-1).note, "Reembolso do valor da aposta de Totoloto");
});

test("Santa Casa: page without a result gives null, not a wrong key", () => {
  assert.equal(parseResult("<html><body>Manutenção</body></html>"), null);
  assert.deepEqual(parsePrizes(""), []);
  assert.equal(parseJackpot(""), null);
  assert.equal(parseEuro("(1)"), null);
});

test("lottery card keeps the games that have a result and escapes the data", async () => {
  const context = vm.createContext({ Date, Math, JSON, String, Number, Object, Array, console });
  context.window = context;
  const body = { innerHTML: "" };
  context.document = { getElementById: () => body };
  context.localStorage = { getItem: () => null };
  const data = { euromilhoes: { ...parseResult(await fixture("euromilhoes")), draw: "<img>" } };
  context.lsGet = () => data;
  vm.runInContext(await readFile("src/cards/lottery.js", "utf8"), context);
  assert.deepEqual(plain(context.lotterySummary(data)).map(g => g.id), ["euromilhoes"]);
  assert.equal(context.lotterySummary({}), null);
  await context.loadLottery();
  assert.match(body.innerHTML, /28\s000\s000 €/);
  assert.ok(body.innerHTML.includes("&lt;img&gt;"));
  assert.ok(!body.innerHTML.includes("Totoloto</h3>"));
  assert.match(body.innerHTML, /Falta o sorteio de /); // o fixture de 15 dez já está atrasado
});

test("lottery card expects a result from 12:00 Lisbon on the day after the draw", async () => {
  const context = vm.createContext({ Date, Intl, String, Array, console });
  context.window = context;
  vm.runInContext(await readFile("src/cards/lottery.js", "utf8"), context);
  const at = (game, iso) => context.expectedLatestDate(game, Date.parse(iso));
  assert.equal(at("euromilhoes", "2026-12-21T09:38:00Z"), "2026-12-18");
  assert.equal(at("euromilhoes", "2026-12-19T09:00:00Z"), "2026-12-15");
  assert.equal(at("euromilhoes", "2026-12-19T12:00:00Z"), "2026-12-18");
  assert.equal(at("totoloto", "2026-12-23T18:00:00Z"), "2026-12-19");
  assert.equal(at("totoloto", "2026-07-02T11:00:00Z"), "2026-07-01"); // 12:00 em Lisboa (verão)
  assert.equal(at("outro", "2026-12-21T09:38:00Z"), null);
});

async function lotteryContext(stored = null) {
  const context = vm.createContext({ Date, Math, Intl, JSON, String, Number, Object, Array, Set, console });
  context.window = context;
  context.localStorage = { getItem: key => (key === "dashBets" ? stored : null), setItem() {} };
  vm.runInContext(await readFile("src/cards/lottery.js", "utf8"), context);
  return context;
}

test("lottery bet accepts only a complete, valid key", async () => {
  const { parseBet } = await lotteryContext();
  assert.deepEqual(plain(parseBet("euromilhoes", "50, 11 19 43 25 + 6 2")), { bet: { numbers: [11, 19, 25, 43, 50], extras: [2, 6] } });
  assert.deepEqual(plain(parseBet("totoloto", "1 2 3 4 49+13")).bet.extras, [13]);
  for (const text of ["11 11 25 43 50 + 2 6", "11 19 25 43 51 + 2 6", "11 19 25 43 50 + 2", "11 19 25 43 50", ""]) {
    assert.ok(parseBet("euromilhoes", text).error, text);
  }
  assert.ok(parseBet("totoloto", "1 2 3 4 50 + 1").error);
});

test("lottery bet finds the prize tier of the draw", async () => {
  const { betResult } = await lotteryContext();
  const euro = parseResult(await fixture("euromilhoes"));
  const three = betResult("euromilhoes", { numbers: [11, 19, 25, 1, 3], extras: [2, 1] }, euro);
  assert.deepEqual([three.hits, three.extraHits, three.prizes[0].match], [3, 1, "3 Números + 1 Estrela"]);
  assert.equal(betResult("euromilhoes", { numbers: [1, 3, 4, 5, 7], extras: [1, 3] }, euro).prizes.length, 0);
  const toto = parseResult(await fixture("totoloto"));
  const misses = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11].filter(n => !toto.numbers.includes(n)).slice(0, 5);
  const lucky = betResult("totoloto", { numbers: misses, extras: [7] }, toto);
  assert.deepEqual(plain(lucky.prizes.map(p => p.match)), ["Nº da Sorte"]);
  const both = betResult("totoloto", { numbers: [...toto.numbers.slice(0, 3), ...misses.slice(0, 2)], extras: [7] }, toto);
  assert.deepEqual(plain(both.prizes.map(p => p.match)), ["3 Números", "Nº da Sorte"]);
});

test("lottery card marks the drawn numbers of the saved bet", async () => {
  const context = await lotteryContext(JSON.stringify({ euromilhoes: { numbers: [1, 3, 11, 19, 25], extras: [2, 4] } }));
  const body = { innerHTML: "" };
  context.document = { getElementById: () => body };
  context.lsGet = () => ({ euromilhoes: { numbers: [11, 19, 25, 43, 50], extras: [2, 6], date: "2026-12-15", prizes: [] } });
  context.nf = v => String(v);
  await context.loadLottery();
  assert.equal(body.innerHTML.match(/lot-hit/g).length, 4);
  assert.match(body.innerHTML, /A sua aposta: 3 números, 1 estrela → sem prémio/);
});
