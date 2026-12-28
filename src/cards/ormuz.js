/* global $, fetchJsonFirstOk, ld, localStorage, lsGet, lsSet, PFX, window */
(() => {
/* ══════════════════════════════════════════════════════════════
   ESTREITO DE ORMUZ — trânsitos diários (IMF PortWatch)
   Estimativas a partir de sinais AIS por satélite, publicadas semanalmente.
   Serviço ArcGIS público, sem chave e com CORS aberto; chokepoint6 = Ormuz.
   ══════════════════════════════════════════════════════════════ */
const ORMUZ_CACHE_KEY = "ormuz_v3";
const ORMUZ_URL = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query"
  + "?where=" + encodeURIComponent("portid='chokepoint6'")
  + "&outFields=date,n_total,n_tanker,n_container,n_dry_bulk,n_general_cargo,n_roro"
  + "&orderByFields=" + encodeURIComponent("date DESC")
  + "&resultRecordCount=400&f=json";
const ORMUZ_TYPES = [
  { key: "tanker",  label: "Petroleiros e outros tanques", col: "var(--c-red)", ico: "🛢️" },
  { key: "bulk",    label: "Graneleiros",                  col: "var(--c-green)", ico: "🚢" },
  { key: "cont",    label: "Porta-contentores",            col: "var(--c-blue)", ico: "📦" },
  { key: "general", label: "Carga geral",                  col: "var(--c-amber)", ico: "🚢" },
  { key: "roro",    label: "Ro-ro",                        col: "var(--c-violet)", ico: "🚗" },
];
const DAY_MS = 24 * 60 * 60 * 1000;

const isoDay = value => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return Number.isFinite(value) ? new Date(value).toISOString().slice(0, 10) : null;
};
const dayTs = iso => Date.parse(`${iso}T00:00:00Z`);
const shiftDay = (iso, days) => new Date(dayTs(iso) + days * DAY_MS).toISOString().slice(0, 10);
const fmtDay = (iso, options = { day: "2-digit", month: "2-digit", year: "numeric" }) =>
  new Date(dayTs(iso)).toLocaleDateString("pt-PT", { ...options, timeZone: "UTC" });

/** Resposta do ArcGIS → dias válidos por ordem cronológica. */
function parsePortWatch(json) {
  const count = v => (Number.isInteger(v) && v >= 0 ? v : null);
  const byDay = new Map();
  for (const feature of Array.isArray(json?.features) ? json.features : []) {
    const a = feature?.attributes || {};
    const day = isoDay(a.date), total = count(a.n_total);
    if (!day || total === null) continue;
    byDay.set(day, {
      day, total,
      tanker: count(a.n_tanker) || 0, cont: count(a.n_container) || 0, bulk: count(a.n_dry_bulk) || 0,
      general: count(a.n_general_cargo) || 0, roro: count(a.n_roro) || 0,
    });
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Média de `field` nos `days` dias que terminam em `end`; null se faltar mais de um dia em sete. */
function averageWindow(rows, end, days, field = "total") {
  const start = shiftDay(end, 1 - days);
  const inside = rows.filter(r => r.day >= start && r.day <= end);
  return inside.length >= Math.ceil(days * 6 / 7) ? inside.reduce((s, r) => s + r[field], 0) / inside.length : null;
}

function summarizeOrmuz(rows) {
  const last = rows.at(-1);
  if (!last) return null;
  const avg7 = averageWindow(rows, last.day, 7);
  const yearAgo = averageWindow(rows, shiftDay(last.day, -364), 7);
  const since = shiftDay(last.day, -29);
  const month = rows.filter(r => r.day >= since);
  const monthTotal = month.reduce((s, r) => s + r.total, 0);
  return {
    last, avg7, yearAgo,
    change: avg7 !== null && yearAgo ? (avg7 / yearAgo - 1) * 100 : null,
    tanker7: averageWindow(rows, last.day, 7, "tanker"),
    monthDays: month.length, monthTotal,
    types: ORMUZ_TYPES.map(t => {
      const n = month.reduce((s, r) => s + r[t.key], 0);
      return { ...t, n, pct: monthTotal ? n / monthTotal * 100 : 0 };
    }),
  };
}

/** Gráfico dos últimos 12 meses: média móvel de 7 dias. */
function ormuzChart(rows) {
  const from = shiftDay(rows.at(-1).day, -364);
  const points = rows.filter(r => r.day >= from)
    .map(r => ({ day: r.day, v: averageWindow(rows, r.day, 7) }))
    .filter(p => p.v !== null);
  if (points.length < 2) return "";
  const W = 600, H = 120, max = Math.max(...points.map(p => p.v), 1);
  const t0 = dayTs(points[0].day), span = dayTs(points.at(-1).day) - t0 || 1;
  const x = p => ((dayTs(p.day) - t0) / span * W).toFixed(1);
  const y = p => (H - p.v / max * (H - 6)).toFixed(1);
  const line = points.map(p => `${x(p)},${y(p)}`).join(" ");
  const month = iso => fmtDay(iso, { month: "short", year: "numeric" });
  return `
    <div style="display:flex;justify-content:space-between;font-size:.74rem;color:var(--t3);margin-bottom:3px">
      <span style="font-weight:700;color:var(--t2)">Trânsitos por dia · média de 7 dias</span><span>máx ${window.nf(max, 0)}</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Trânsitos diários no Estreito de Ormuz nos últimos 12 meses" style="width:100%;height:${H}px;display:block;background:var(--b2);border-radius:7px">
      <polygon points="0,${H} ${line} ${W},${H}" fill="#0EA5E922"/>
      <polyline points="${line}" fill="none" stroke="#0EA5E9" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:.74rem;color:var(--t3);margin:3px 0 10px">
      <span>${month(points[0].day)}</span><span>${month(points.at(-1).day)}</span>
    </div>`;
}

function readStaleOrmuz() {
  try {
    const rows = JSON.parse(localStorage.getItem(PFX + ORMUZ_CACHE_KEY))?.d;
    return Array.isArray(rows) && rows.length ? rows : null;
  } catch { return null; }
}

function renderOrmuz(el, rows, stale) {
  const s = summarizeOrmuz(rows);
  const num = (v, d = 1) => (v === null ? "—" : window.nf(v, d));
  const change = s.change === null ? "—" : `${s.change > 0 ? "+" : ""}${window.nf(s.change, 0)}%`;
  const tile = (value, label, col) => `
    <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
      <div style="font-size:1.3rem;font-weight:800;color:${col};line-height:1.1">${value}</div>
      <div style="font-size:.74rem;color:var(--t3)">${label}</div>
    </div>`;
  el.innerHTML = `
    <div style="font-size:.74rem;color:var(--t3);margin-bottom:6px">Dados até <b style="color:var(--text)">${fmtDay(s.last.day)}</b>${stale ? ' · <b style="color:var(--amber)">cópia guardada: o PortWatch não respondeu</b>' : ""}</div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:10px">
      ${tile(num(s.last.total, 0), "no último dia", "var(--blue)")}
      ${tile(num(s.avg7), "por dia (7 dias)", "var(--cyan)")}
      ${tile(num(s.tanker7), "tanques/dia (7 dias)", "var(--red)")}
      ${tile(change, "vs há 1 ano", s.change !== null && s.change < 0 ? "var(--red)" : "var(--green)")}
    </div>
    ${s.yearAgo === null ? "" : `<div style="font-size:.74rem;color:var(--t3);margin:-4px 0 10px">Mesma semana um ano antes: ${num(s.yearAgo)} trânsitos por dia.</div>`}
    ${ormuzChart(rows)}
    <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:4px">Por tipo de navio · ${s.monthTotal} trânsitos em ${s.monthDays} dias</div>
    ${s.types.map(t => `
      <div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid var(--b)">
        <span aria-hidden="true">${t.ico}</span>
        <span style="flex:1;font-size:.74rem;color:var(--text)">${t.label}</span>
        <span style="font-size:.74rem;color:var(--t3)">${t.n}</span>
        <span style="font-size:.74rem;font-weight:600;color:${t.col};min-width:42px;text-align:right">${window.nf(t.pct, 0)}%</span>
      </div>`).join("")}
    <div style="font-size:.74rem;color:var(--t3);margin-top:8px;line-height:1.5">Estimativas a partir de sinais AIS: navios com o sinal desligado ou falseado não são contados corretamente.</div>`;
}

async function loadOrmuz(force = false) {
  const el = $("ormuz-body"); if (!el) return;
  el.innerHTML = ld();
  let rows = force ? null : lsGet(ORMUZ_CACHE_KEY);
  let stale = false;
  if (!Array.isArray(rows) || !rows.length) {
    try {
      const json = await fetchJsonFirstOk(ORMUZ_URL, {}, 20000, ["direct"], j => Array.isArray(j?.features) && j.features.length > 0);
      rows = parsePortWatch(json);
      if (!rows.length) throw new Error("sem dias válidos");
      lsSet(ORMUZ_CACHE_KEY, rows, { source: "IMF PortWatch", state: "live", observedAt: dayTs(rows.at(-1).day) });
      window.refreshCardStatusFromCache?.("ormuz", ORMUZ_CACHE_KEY);
    } catch {
      rows = readStaleOrmuz();
      stale = true;
    }
  }
  if (!rows) {
    el.innerHTML = '<div style="font-size:.78rem;color:var(--t2);padding:12px 0">O IMF PortWatch não respondeu e não há dados guardados. Tente atualizar mais tarde.</div>';
    return;
  }
  renderOrmuz(el, rows, stale);
}

window.parsePortWatch = parsePortWatch;
window.summarizeOrmuz = summarizeOrmuz;
window.loadOrmuz = loadOrmuz;
})();
