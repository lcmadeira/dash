import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile("src/theme.js", "utf8");

/** Corre src/theme.js num browser mínimo: preferência guardada e tema do sistema. */
function load({ stored, systemLight = false } = {}) {
  const metas = new Map([["theme-color", { content: "#0C0E13", setAttribute(_, v) { this.content = v; } }]]);
  const listeners = [];
  let reloads = 0;
  const document = {
    documentElement: { dataset: {} },
    querySelector: selector => metas.get(/name="([^"]+)"/.exec(selector)[1]) || null,
    createElement: () => ({ remove() { metas.delete(this.name); } }),
    head: { appendChild: el => metas.set(el.name, el) },
  };
  const window = { matchMedia: () => ({ matches: systemLight, addEventListener: (_, fn) => listeners.push(fn) }) };
  const localStorage = { getItem: () => (stored === undefined ? null : stored) };
  vm.runInNewContext(source, { window, document, localStorage, location: { reload: () => { reloads++; } } });
  return {
    window,
    theme: () => document.documentElement.dataset.theme,
    themeColor: () => metas.get("theme-color").content,
    locked: () => metas.has("darkreader-lock"),
    systemChanges: () => listeners.forEach(fn => fn()),
    reloads: () => reloads,
  };
}

const saved = theme => JSON.stringify({ comfort: { theme } });

test("sem preferência segue o sistema", () => {
  assert.equal(load().theme(), "dark");
  const light = load({ systemLight: true });
  assert.equal(light.theme(), "light");
  assert.equal(light.themeColor(), "#F4F6FA");
});

test("a escolha guardada vence o sistema; configuração estragada vale automático", () => {
  assert.equal(load({ stored: saved("dark"), systemLight: true }).theme(), "dark");
  assert.equal(load({ stored: saved("light") }).theme(), "light");
  assert.equal(load({ stored: "{", systemLight: true }).theme(), "light");
});

test("o Dark Reader só fica livre no automático com tema claro", () => {
  assert.equal(load().locked(), true);
  assert.equal(load({ stored: saved("light") }).locked(), true);
  const auto = load({ systemLight: true });
  assert.equal(auto.locked(), false);
  auto.window.applyTheme("dark");
  assert.equal(auto.locked(), true);
  auto.window.applyTheme("auto");
  assert.equal(auto.locked(), false);
});

test("a mudança do sistema só recarrega no automático", () => {
  const auto = load();
  auto.systemChanges();
  assert.equal(auto.reloads(), 1);
  const fixed = load({ stored: saved("dark") });
  fixed.systemChanges();
  assert.equal(fixed.reloads(), 0);
});
