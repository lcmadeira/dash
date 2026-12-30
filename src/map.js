/* global document, window, fetch */
/* ══════════════════════════════════════════════════════════════
   MAPAS — desenho partilhado em canvas (voos, sismos, conflitos)
   Sem bibliotecas: costa em data/geo/, cores pelas variáveis CSS
   do tema, texto dos detalhes sempre por textContent.
   ══════════════════════════════════════════════════════════════ */
(() => {
const RAD = Math.PI / 180;
const geoCache = new Map();
const instances = new WeakMap();

function loadGeo(url) {
  if (!geoCache.has(url)) {
    geoCache.set(url, Promise.resolve()
      .then(() => fetch(url))
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .catch(error => { geoCache.delete(url); console.warn("⚠️ Mapa sem costa:", error.message); return null; }));
  }
  return geoCache.get(url);
}

/* Natural Earth I: mapa-mundo sem o exagero das latitudes altas. */
function naturalEarth(lon, lat) {
  const l = lon * RAD, p = lat * RAD, p2 = p * p, p4 = p2 * p2;
  return [
    l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ];
}

/* Encaixa a área pedida sem a esticar; o que sobrar do canvas mostra mais mapa em redor. */
function createProjection({ view, type = "regional" }, width, height, pad = 6) {
  const midLon = (view.minLon + view.maxLon) / 2, midLat = (view.minLat + view.maxLat) / 2;
  const raw = type === "world"
    ? naturalEarth
    : (lon, lat) => [(lon - midLon) * Math.cos(midLat * RAD), lat - midLat];
  const corners = [];
  for (let i = 0; i <= 8; i++) {
    const lon = view.minLon + (view.maxLon - view.minLon) * i / 8;
    const lat = view.minLat + (view.maxLat - view.minLat) * i / 8;
    corners.push(raw(lon, view.minLat), raw(lon, view.maxLat), raw(view.minLon, lat), raw(view.maxLon, lat));
  }
  const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const scale = Math.min((width - 2 * pad) / (x1 - x0), (height - 2 * pad) / (y1 - y0));
  const offX = width / 2 - (x0 + x1) / 2 * scale, offY = height / 2 + (y0 + y1) / 2 * scale;
  return (lon, lat) => { const [x, y] = raw(lon, lat); return [offX + x * scale, offY - y * scale]; };
}

const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/* Coloca cada etiqueta à direita, esquerda, por cima ou por baixo; sem espaço, não a desenha.
   Os nomes de lugares (sem prioridade) também não podem tapar pontos. */
function placeLabels(labels, obstacles, measure, width, height) {
  const taken = [];
  const placed = [];
  for (const label of [...labels].sort((a, b) => (b.priority || 0) - (a.priority || 0))) {
    const w = measure(label.text), h = 11, gap = label.gap ?? 6;
    const options = [
      [label.x + gap, label.y - h / 2], [label.x - gap - w, label.y - h / 2],
      [label.x - w / 2, label.y - gap - h], [label.x - w / 2, label.y + gap],
    ];
    const spot = options.map(([x, y]) => ({ x, y, w, h })).find(box =>
      box.x >= 2 && box.y >= 2 && box.x + box.w <= width - 2 && box.y + box.h <= height - 2
      && !taken.some(other => intersects(box, other))
      && (label.priority || !obstacles.some(other => intersects(box, other))));
    if (!spot) continue;
    taken.push(spot);
    placed.push({ ...label, box: spot });
  }
  return placed;
}

/* Marcador sob o ponteiro: o mais próximo e, em empate, o desenhado por cima. */
function hitTest(points, x, y, slack = 6) {
  let best = null, distance = Infinity;
  for (const point of points) {
    const d = Math.hypot(point.x - x, point.y - y);
    if (d <= Math.max(point.r + slack, 10) && d <= distance) { best = point; distance = d; }
  }
  return best;
}

const PLANE = [[0, -1], [0.17, -0.7], [0.17, -0.2], [1, 0.28], [1, 0.5], [0.17, 0.25], [0.13, 0.65],
  [0.43, 0.86], [0.43, 1], [0, 0.88]];

function cssColor(styles, value) {
  const name = /^var\((--[\w-]+)\)$/.exec(value || "")?.[1];
  return name ? styles.getPropertyValue(name).trim() || "#8A93A5" : value;
}

function tracePath(ctx, shape, x, y, r, heading) {
  ctx.beginPath();
  if (shape === "plane") {
    const angle = (heading || 0) * RAD, cos = Math.cos(angle), sin = Math.sin(angle);
    const points = [...PLANE, ...PLANE.slice(1, -1).reverse().map(([px, py]) => [-px, py])];
    points.forEach(([px, py], i) => {
      const tx = x + (px * cos - py * sin) * r, ty = y + (px * sin + py * cos) * r;
      if (i) ctx.lineTo(tx, ty); else ctx.moveTo(tx, ty);
    });
    ctx.closePath();
  } else if (shape === "square") {
    ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  } else if (shape === "diamond") {
    ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.2, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r * 1.2, y);
    ctx.closePath();
  } else {
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

function drawLand(ctx, geo, project, width, height, colors) {
  ctx.fillStyle = colors.land;
  ctx.strokeStyle = colors.coast;
  ctx.lineWidth = 0.8;
  ctx.lineJoin = "round";
  for (const ring of geo?.rings || []) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const points = [];
    for (let i = 0; i < ring.length; i += 2) {
      const [x, y] = project(ring[i], ring[i + 1]);
      points.push(x, y);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    if (maxX < 0 || minX > width || maxY < 0 || minY > height) continue;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function draw(state) {
  const { canvas, spec } = state;
  const width = canvas.clientWidth || canvas.parentElement?.offsetWidth || 0;
  if (!width) return; // card escondido: o ResizeObserver volta a chamar quando aparecer
  const height = Math.round(typeof spec.height === "function" ? spec.height(width) : spec.height || 300);
  canvas.style.height = `${height}px`;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const styles = window.getComputedStyle(canvas);
  const color = name => cssColor(styles, `var(--map-${name})`);
  const colors = { sea: color("sea"), land: color("land"), coast: color("coast"), label: color("label"), edge: color("edge") };
  const project = createProjection(spec, width, height);
  state.project = project;

  ctx.fillStyle = colors.sea;
  ctx.fillRect(0, 0, width, height);
  drawLand(ctx, state.geo, project, width, height, colors);

  for (const box of spec.boxes || []) {
    const [x0, y0] = project(box.minLon, box.maxLat), [x1, y1] = project(box.maxLon, box.minLat);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = colors.label;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setLineDash([]);
  }

  state.points = (spec.markers || []).map(marker => {
    const [x, y] = project(marker.lon, marker.lat);
    return { x, y, r: marker.r || 4, marker };
  }).filter(p => p.x >= -12 && p.x <= width + 12 && p.y >= -12 && p.y <= height + 12);

  for (const { x, y, r, marker } of state.points) {
    const fill = cssColor(styles, marker.color || "var(--t3)");
    ctx.globalAlpha = marker.alpha ?? 0.95;
    if (marker.halo) {
      tracePath(ctx, "circle", x, y, r + 3.5);
      ctx.strokeStyle = fill;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    tracePath(ctx, marker.shape, x, y, r, marker.heading);
    if (marker.hollow) {
      ctx.strokeStyle = fill;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = colors.edge;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const selected = state.points.find(p => p.marker === state.selected);
  if (selected) {
    tracePath(ctx, "circle", selected.x, selected.y, selected.r + 6);
    ctx.strokeStyle = cssColor(styles, "var(--text)");
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.font = "600 10px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  const labels = [];
  for (const { x, y, r, marker } of state.points) {
    if (marker.label) labels.push({ x, y, text: marker.label, gap: r + 3, priority: marker.priority || 1, color: marker.labelColor });
  }
  for (const place of spec.places || []) {
    const [x, y] = project(place.lon, place.lat);
    labels.push({ x, y, text: place.text, gap: 0, priority: 0 });
  }
  const obstacles = state.points.map(p => ({ x: p.x - p.r, y: p.y - p.r, w: 2 * p.r, h: 2 * p.r }));
  for (const label of placeLabels(labels, obstacles, text => ctx.measureText(text).width, width, height)) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = colors.sea;
    ctx.strokeText(label.text, label.box.x, label.box.y + label.box.h / 2);
    ctx.fillStyle = cssColor(styles, label.color) || colors.label;
    ctx.fillText(label.text, label.box.x, label.box.y + label.box.h / 2);
  }
}

function showTip(state, point) {
  const { tip, canvas } = state;
  if (!tip) return;
  if (!point) { tip.hidden = true; return; }
  const title = document.createElement("strong");
  title.textContent = point.marker.title || "";
  tip.replaceChildren(title, ...(point.marker.lines || []).filter(Boolean).map(line => {
    const row = document.createElement("div");
    row.textContent = line;
    return row;
  }));
  tip.hidden = false;
  const width = canvas.clientWidth, tipWidth = tip.offsetWidth, tipHeight = tip.offsetHeight;
  const left = point.x + 14 + tipWidth > width ? point.x - 14 - tipWidth : point.x + 14;
  const top = Math.min(Math.max(point.y - tipHeight / 2, 4), canvas.clientHeight - tipHeight - 4);
  tip.style.left = `${Math.max(4, left)}px`;
  tip.style.top = `${Math.max(4, top)}px`;
}

function select(state, point) {
  const marker = point?.marker || null;
  if (marker !== state.selected) {
    state.selected = marker;
    draw(state);
  }
  showTip(state, point && state.points.find(p => p.marker === marker));
}

function listen(state) {
  const { canvas } = state;
  if (!canvas.addEventListener) return;
  const at = event => {
    const rect = canvas.getBoundingClientRect();
    return hitTest(state.points || [], event.clientX - rect.left, event.clientY - rect.top, event.pointerType === "touch" ? 12 : 6);
  };
  canvas.addEventListener("pointermove", event => { if (event.pointerType === "mouse") select(state, at(event)); });
  canvas.addEventListener("pointerup", event => select(state, at(event)));
  canvas.addEventListener("pointerleave", event => { if (event.pointerType === "mouse") select(state, null); });
  canvas.addEventListener("blur", () => select(state, null));
  canvas.addEventListener("keydown", event => {
    if (event.key === "Escape") { select(state, null); return; }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const points = state.points || [];
    if (!step || !points.length) return;
    event.preventDefault();
    const current = points.findIndex(p => p.marker === state.selected);
    select(state, points[current < 0 ? (step > 0 ? 0 : points.length - 1) : (current + step + points.length) % points.length]);
  });
}

/** Desenha (ou volta a desenhar) um mapa no canvas.
 * spec: { geo: url, view, type, height, markers, places, boxes, summary }
 * Devolve { highlight(marker), ready }. */
function render(canvas, spec) {
  if (!canvas?.getContext) return null;
  let state = instances.get(canvas);
  if (!state) {
    state = { canvas, selected: null, points: [] };
    instances.set(canvas, state);
    if (canvas.parentElement?.appendChild) {
      state.tip = document.createElement("div");
      state.tip.className = "map-tip";
      state.tip.setAttribute("aria-live", "polite");
      state.tip.hidden = true;
      canvas.parentElement.appendChild(state.tip);
    }
    listen(state);
    if (window.ResizeObserver) {
      let width = 0;
      new window.ResizeObserver(() => {
        if (canvas.clientWidth === width) return;
        width = canvas.clientWidth;
        showTip(state, null);
        draw(state);
      }).observe(canvas);
    }
  }
  state.spec = spec;
  state.selected = null;
  canvas.setAttribute?.("tabindex", "0");
  canvas.setAttribute?.("role", "img");
  canvas.setAttribute?.("aria-label", `${spec.summary || "Mapa"}. Setas para percorrer os pontos.`);
  draw(state);
  const ready = loadGeo(spec.geo).then(geo => { state.geo = geo; draw(state); });
  return {
    ready,
    highlight(marker) { select(state, state.points.find(p => p.marker === marker) || null); },
  };
}

window.DashMap = { render, createProjection, placeLabels, hitTest, loadGeo };
})();
