/*
 * Gera data/geo/*.json a partir do Natural Earth (domínio público), na versão do world-atlas.
 * Corre-se à mão (node scripts/build-map-geo.mjs); os ficheiros só mudam se as fronteiras mudarem.
 *   atlantico.json  1:10M recortado à área dos mapas de sismos e voos, com Açores e Madeira
 *   mundo.json      1:110M, sem a Antártida, para o mapa de conflitos
 */
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const ATLAS = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/";
const SOURCE = "Natural Earth (domínio público) via world-atlas 2.0.2";
export const ATLANTIC = { minLon: -34, maxLon: 8, minLat: 24, maxLat: 48 };
/* Tolerância em graus: Portugal com mais detalhe (as ilhas pequenas desapareciam a 0,02). */
const TOL_PT = 0.005, TOL = 0.03;

function decodeArcs(topo) {
  const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
  return topo.arcs.map(arc => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]);
  });
}

/* Douglas-Peucker; mantém os extremos, por isso as fronteiras partilhadas continuam a coincidir. */
export function simplify(points, tolerance) {
  if (points.length < 3 || !tolerance) return points;
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    let max = 0, index = 0;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const distance = length ? Math.abs(dy * (px - ax) - dx * (py - ay)) / length : Math.hypot(px - ax, py - ay);
      if (distance > max) { max = distance; index = i; }
    }
    if (max > tolerance) { keep.add(index); stack.push([a, index], [index, b]); }
  }
  return [...keep].sort((a, b) => a - b).map(i => points[i]);
}

/* Um anel que atravessa o meridiano 180 passa a contínuo, com uma cópia 360° ao lado; sem isto
   o desenho ligava as duas pontas do mapa com uma risca. */
export function unwrap(points) {
  let shift = 0, previous = points[0][0], crossed = false;
  const line = points.map(([x, y]) => {
    if (x - previous > 180) { shift -= 360; crossed = true; }
    else if (previous - x > 180) { shift += 360; crossed = true; }
    previous = x;
    return [x + shift, y];
  });
  if (!crossed) return [line];
  const side = Math.max(...line.map(p => p[0])) > 180 ? -360 : 360;
  return [line, line.map(([x, y]) => [x + side, y])];
}

/* Anéis em coordenadas planas [lon, lat, lon, lat, …], com duas casas decimais (~1 km). */
export function rings(topo, { tolerance = () => 0, keep = () => true } = {}) {
  const arcs = decodeArcs(topo);
  const geometries = topo.objects.countries.geometries;
  const arcTolerance = new Map();
  const polygonsOf = g => (g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : []);
  for (const geometry of geometries) {
    for (const index of polygonsOf(geometry).flat(2)) {
      const id = index < 0 ? ~index : index;
      arcTolerance.set(id, Math.min(tolerance(geometry), arcTolerance.get(id) ?? Infinity));
    }
  }
  const simplified = arcs.map((arc, id) => simplify(arc, arcTolerance.get(id) ?? 0));
  const out = [];
  for (const geometry of geometries) {
    for (const ring of polygonsOf(geometry).flat(1)) {
      const points = [];
      for (const index of ring) {
        const arc = index < 0 ? [...simplified[~index]].reverse() : simplified[index];
        points.push(...(points.length ? arc.slice(1) : arc));
      }
      if (points.length < 4) continue;
      // O recorte vê cada cópia já contínua: um anel que dá a volta ao mundo não "toca" em todo o lado.
      for (const line of unwrap(points)) if (keep(geometry, line)) out.push(line.flatMap(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
    }
  }
  return out;
}

const overlaps = box => (_, points) => {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return Math.max(...xs) >= box.minLon && Math.min(...xs) <= box.maxLon
    && Math.max(...ys) >= box.minLat && Math.min(...ys) <= box.maxLat;
};

async function atlas(name) {
  const response = await fetch(ATLAS + name, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response.json();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [detailed, coarse] = await Promise.all([atlas("countries-10m.json"), atlas("countries-110m.json")]);
  const files = {
    "atlantico.json": rings(detailed, {
      tolerance: g => (g.properties.name === "Portugal" ? TOL_PT : TOL),
      keep: overlaps(ATLANTIC),
    }),
    "mundo.json": rings(coarse, { keep: g => g.properties.name !== "Antarctica" }),
  };
  await mkdir(new URL("../data/geo/", import.meta.url), { recursive: true });
  for (const [name, list] of Object.entries(files)) {
    await writeFile(new URL(`../data/geo/${name}`, import.meta.url), `${JSON.stringify({ source: SOURCE, rings: list })}\n`);
    console.log(`${name}: ${list.length} anéis`);
  }
}
