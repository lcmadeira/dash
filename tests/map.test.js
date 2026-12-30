import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { rings, simplify, unwrap } from "../scripts/build-map-geo.mjs";

async function loadMap(extra = {}) {
  const context = vm.createContext({ Math, Map, WeakMap, Promise, Infinity, console: { warn() {} }, ...extra });
  context.window = { devicePixelRatio: 2, getComputedStyle: () => ({ getPropertyValue: () => "#123456" }), ...extra.window };
  vm.runInContext(await readFile("src/map.js", "utf8"), context);
  return context;
}

function fakeCanvas(width = 400) {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : key === "measureText"
      ? text => ({ width: text.length * 6 })
      : (...args) => { calls.push([key, ...args]); }),
    set: (target, key, value) => { target[key] = value; return true; },
  });
  return { clientWidth: width, style: {}, calls, getContext: () => ctx };
}

const spec = {
  geo: "geo.json", view: { minLon: -12, maxLon: -5, minLat: 36, maxLat: 44 }, height: 300,
  markers: [{ lon: -9.13, lat: 38.77, label: "LIS", title: "LIS" }],
};

test("regional projection keeps proportions and fits the requested area", async () => {
  const { window } = await loadMap();
  const project = window.DashMap.createProjection({ view: spec.view }, 500, 400);
  const [x0, y0] = project(-9, 39), [x1] = project(-8, 39), [, y1] = project(-9, 40);
  // Um grau de longitude a 40° N mede cos(40°) de um grau de latitude.
  assert.ok(Math.abs((x1 - x0) / (y0 - y1) - Math.cos(40 * Math.PI / 180)) < 0.01);
  for (const [lon, lat] of [[-12, 36], [-5, 44]]) {
    const [x, y] = project(lon, lat);
    assert.ok(x >= 0 && x <= 500 && y >= 0 && y <= 400, `${lon},${lat} fora do canvas`);
  }
});

test("world projection keeps north up and narrows towards the poles", async () => {
  const { window } = await loadMap();
  const project = window.DashMap.createProjection({ view: { minLon: -135, maxLon: 160, minLat: -48, maxLat: 72 }, type: "world" }, 600, 320);
  assert.ok(project(0, 40)[1] < project(0, -40)[1]);
  assert.ok(project(100, 70)[0] - project(0, 70)[0] < project(100, 0)[0] - project(0, 0)[0]);
});

test("labels that would overlap are moved or dropped, highest priority first", async () => {
  const { window } = await loadMap();
  const placed = window.DashMap.placeLabels(
    [{ x: 50, y: 50, text: "pouco", priority: 1 }, { x: 50, y: 50, text: "muito", priority: 5 }],
    [], () => 30, 200, 100);
  assert.equal(placed[0].text, "muito");
  const [a, b] = placed.map(l => l.box);
  assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  assert.equal(window.DashMap.placeLabels([{ x: 5, y: 5, text: "x", priority: 1 }], [], () => 500, 100, 20).length, 0);
  // Um aeroporto rodeado de aviões continua identificado; um nome de lugar desvia-se ou não aparece.
  const busy = [{ x: 0, y: 0, w: 200, h: 100 }];
  assert.equal(window.DashMap.placeLabels([{ x: 50, y: 50, text: "LIS", priority: 3 }], busy, () => 30, 200, 100).length, 1);
  assert.equal(window.DashMap.placeLabels([{ x: 50, y: 50, text: "Portugal", priority: 0 }], busy, () => 30, 200, 100).length, 0);
});

test("hit testing picks the nearest marker and ignores distant taps", async () => {
  const { window } = await loadMap();
  const points = [{ x: 10, y: 10, r: 4, marker: "a" }, { x: 16, y: 10, r: 4, marker: "b" }];
  assert.equal(window.DashMap.hitTest(points, 15, 10).marker, "b");
  assert.equal(window.DashMap.hitTest(points, 80, 80), null);
});

test("markers are drawn sharp on dense screens and even when the coastline fails", async () => {
  const context = await loadMap({ fetch: async () => ({ ok: false, status: 404 }) });
  const canvas = fakeCanvas(400);
  const map = context.window.DashMap.render(canvas, spec);
  await map.ready;
  assert.equal(canvas.width, 800);
  assert.equal(canvas.height, 600);
  assert.ok(canvas.calls.some(([name, text]) => name === "fillText" && text === "LIS"));
});

test("a hidden card is not drawn", async () => {
  const context = await loadMap({ fetch: async () => ({ ok: true, json: async () => ({ rings: [] }) }) });
  const canvas = fakeCanvas(0);
  await context.window.DashMap.render(canvas, spec).ready;
  assert.equal(canvas.calls.length, 0);
});

test("tooltip text is never interpreted as HTML", async () => {
  const source = await readFile("src/map.js", "utf8");
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML/);
});

test("committed coastlines include the Azores and Madeira", async () => {
  const { rings: list } = JSON.parse(await readFile("data/geo/atlantico.json", "utf8"));
  const inside = (minLon, maxLon, minLat, maxLat) => list.some(r => {
    const xs = r.filter((_, i) => !(i % 2)), ys = r.filter((_, i) => i % 2);
    return Math.min(...xs) >= minLon && Math.max(...xs) <= maxLon && Math.min(...ys) >= minLat && Math.max(...ys) <= maxLat;
  });
  assert.ok(inside(-31.3, -31.0, 39.3, 39.8), "Flores/Corvo");
  assert.ok(inside(-25.9, -25.1, 37.6, 38.0), "São Miguel");
  assert.ok(inside(-17.3, -16.6, 32.6, 32.9), "Madeira");
  assert.ok(JSON.parse(await readFile("data/geo/mundo.json", "utf8")).rings.length > 200);
});

test("simplification keeps the ends so shared borders still meet", () => {
  const line = [[0, 0], [1, 0.001], [2, 0], [3, 2]];
  assert.deepEqual(simplify(line, 0.1), [[0, 0], [2, 0], [3, 2]]);
  const topo = { transform: { scale: [1, 1], translate: [0, 0] }, arcs: [[[0, 0], [4, 0], [0, 4], [-4, 0], [0, -4]]],
    objects: { countries: { geometries: [{ type: "Polygon", arcs: [[0]], properties: { name: "X" } }] } } };
  assert.deepEqual(rings(topo), [[0, 0, 4, 0, 4, 4, 0, 4, 0, 0]]);
});

test("rings crossing the antimeridian do not streak across the world map", async () => {
  assert.deepEqual(unwrap([[179, 0], [-179, 0], [-179, 1]]), [[[179, 0], [181, 0], [181, 1]], [[-181, 0], [-179, 0], [-179, 1]]]);
  const { rings: list } = JSON.parse(await readFile("data/geo/mundo.json", "utf8"));
  for (const ring of list) {
    for (let i = 2; i < ring.length; i += 2) assert.ok(Math.abs(ring[i] - ring[i - 2]) <= 180);
  }
});

test("aircraft colour and counts use the same altitude bands", async () => {
  const body = { innerHTML: "" };
  const canvas = {};
  let drawn;
  const context = vm.createContext({ Date, Math, Number, String, Object, ld: () => "", lsSet() {},
    lsGet: () => ({ live: true, ts: Date.now(), states: [3000, 3048, 9144, null].map((alt, i) =>
      [`a${i}`, `TAP${i}`, "Portugal", null, null, -9, 39, alt, false, 200, 90, 0]) }),
    $: id => (id === "air-body" ? body : canvas), nf: String });
  context.window = context;
  context.window.nfr = String;
  context.window.DashMap = { render: (_, value) => { drawn = value; } };
  vm.runInContext(await readFile("src/cards/air-traffic.js", "utf8"), context);
  await context.loadAir();
  const colors = Array.from(drawn.markers.filter(m => m.shape === "plane"), m => `${m.title}=${m.color}`).sort();
  assert.deepEqual(colors, ["TAP0=var(--c-violet)", "TAP1=var(--c-blue)", "TAP2=var(--c-green)", "TAP3=var(--t3)"]);
  for (const label of ["Abaixo de FL100", "FL100-200", "FL300 ou mais", "Sem altitude"]) {
    assert.match(body.innerHTML, new RegExp(`${label} <b[^>]*>1</b>`));
  }
});
