import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

function fakeCard(id, label) {
  const classes = new Set();
  const attrs = {};
  const listeners = {};
  const button = () => right.children.find(el => el.className.includes("card-toggle"));
  const element = () => ({ className: "", children: [], attrs, addEventListener(type, fn) { this[type] = fn; },
    setAttribute(name, value) { attrs[name] = value; }, appendChild(el) { this.children.push(el); } });
  const right = element();
  const header = { querySelector: () => right, addEventListener: (type, fn) => { listeners[type] = fn; }, appendChild() {} };
  return {
    id, attrs, header: listeners, element,
    classList: {
      contains: name => classes.has(name),
      toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); },
    },
    querySelector: selector => selector === ".card-toggle" ? button() : selector === ".ch-lbl" ? { textContent: label } : header,
    click: () => button().click(),
    get collapsed() { return classes.has("is-collapsed"); },
  };
}

async function load({ saved = null, hash = "" } = {}) {
  const cards = [fakeCard("card-weather", "Meteorologia"), fakeCard("card-oil", "Petróleo"), fakeCard("", "Câmbio · EUR")];
  const store = new Map(saved ? [["dash_cards_open_v1", JSON.stringify(saved)]] : []);
  const window = {
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    location: { hash }, addEventListener() {}, dispatchEvent() {}, Event: class {},
    requestAnimationFrame: fn => fn(), matchMedia: () => ({ matches: true }),
  };
  const document = {
    querySelectorAll: () => cards,
    getElementById: id => cards.find(card => card.id === id) ?? null,
    createElement: () => cards[0].element(),
    addEventListener() {},
  };
  vm.runInNewContext(await readFile("src/card-collapse.js", "utf8"), { window, document });
  return { cards, store, window };
}

test("primeira visita: só os cards do dia a dia ficam abertos", async () => {
  const { cards: [weather, oil, fx] } = await load();
  assert.equal(weather.collapsed, false);
  assert.equal(oil.collapsed, true);
  assert.equal(fx.collapsed, true);
});

test("a escolha fica guardada, também nos cards sem id", async () => {
  const first = await load();
  first.cards[0].click();
  first.cards[2].click();
  const saved = JSON.parse(first.store.get("dash_cards_open_v1"));
  assert.deepEqual(saved, { "card-weather": false, "Câmbio · EUR": true });
  const { cards: [weather, , fx] } = await load({ saved });
  assert.equal(weather.collapsed, true);
  assert.equal(fx.collapsed, false);
});

test("uma ligação direta abre o card sem guardar", async () => {
  const { cards: [, oil], store } = await load({ hash: "#card-oil" });
  assert.equal(oil.collapsed, false);
  assert.equal(store.size, 0);
});

test("toques em botões do cabeçalho não recolhem o card", async () => {
  const { cards: [weather] } = await load();
  weather.header.click({ target: { closest: () => ({}) } });
  assert.equal(weather.collapsed, false);
  weather.header.click({ target: { closest: () => null } });
  assert.equal(weather.collapsed, true);
});
