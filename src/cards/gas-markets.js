/* global AbortSignal, fetchJsonFirstOk */
/* Cards TTF e gás natural PT. Dependem das APIs partilhadas em core/cache/fetch/app. */
(function() {
function isValidTTFData(data) {
  const isOptionalNumber = value => (value === null || value === undefined) || (typeof value === "number" && Number.isFinite(value));
  return !!data && typeof data.price === "number" && Number.isFinite(data.price) && data.price > 0 && data.price < 500
    && ((data.prev === null || data.prev === undefined) || (typeof data.prev === "number" && Number.isFinite(data.prev) && data.prev > 0 && data.prev < 500))
    && isOptionalNumber(data.hi) && isOptionalNumber(data.lo) && isOptionalNumber(data.chg);
}

const TTF_TREND_PREF_KEY = 'ttf_trend_pref_v1';
function getTTFTrendPref() {
  try {
    const raw = localStorage.getItem(PFX + TTF_TREND_PREF_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const days = [7, 30, 90].includes(parsed?.days) ? parsed.days : 30;
    return { days };
  } catch {
    return { days: 30 };
  }
}
function setTTFTrendPref(patch) {
  const cur = getTTFTrendPref();
  const next = { ...cur, ...patch };
  try { localStorage.setItem(PFX + TTF_TREND_PREF_KEY, JSON.stringify(next)); } catch {}
  return next;
}
function setTTFTrendDays(days) {
  setTTFTrendPref({ days });
  loadTTFTrend(false).catch(() => {});
}

/* Série diária do TTF: gateway (Yahoo TTF=F, 3 meses); sem ele, o gráfico usa o histórico local. */
let _ttfSeriesMemo = null;
async function fetchTTFDailySeries(force = false) {
  if (!force && _ttfSeriesMemo && Date.now() - _ttfSeriesMemo.at < 60000) return _ttfSeriesMemo.promise;
  const promise = (async () => {
    const url = window.dataApiUrl?.("v1/ttf");
    if (url) {
      try {
        const j = await fetchJsonFirstOk(url, {}, 10000, ["direct"], d => Array.isArray(d?.series));
        const series = j.series
          .filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p?.date) && Number(p?.value) > 0)
          .map(p => ({ date: p.date, timestamp: Date.parse(p.date), value: Number(p.value) }));
        if (series.length >= 10) return series;
      } catch { /* alternativa abaixo */ }
    }
    throw new Error('Histórico indisponível');
  })();
  _ttfSeriesMemo = { at: Date.now(), promise };
  promise.catch(() => { if (_ttfSeriesMemo?.promise === promise) _ttfSeriesMemo = null; });
  return promise;
}

async function loadTTFTrend(force = false) {
  const canvas = document.getElementById('ttfTrendCanvas');
  const statusEl = document.getElementById('ttfTrendStatus');
  const daysEl = document.getElementById('ttfTrendDays');
  if (!canvas || !statusEl || !daysEl) return;

  const pref = getTTFTrendPref();
  _setOnByDataAttr(daysEl, 'data-days', pref.days);
  statusEl.textContent = 'A carregar tendência...';

  try {
    let series = null;
    try {
      series = await fetchTTFDailySeries(force);
    } catch {
      const local = getHistory('ttf_eur_mwh', 90)
        .map(h => ({ date: h.date, timestamp: h.timestamp || Date.parse(h.date), value: Number(h.value) }))
        .filter(x => Number.isFinite(x.value) && x.value > 0)
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      if (local.length >= 10) series = local;
    }

    if (!series || series.length < 2) throw new Error('Histórico insuficiente');
    const view = _lastN(series, pref.days);
    if (view.length < 2) throw new Error('Histórico insuficiente');

    const first = view[0]?.value || 0;
    const last = view[view.length - 1]?.value || 0;
    const pct = first > 0 ? ((last - first) / first) * 100 : 0;
    const sign = pct > 0 ? '+' : '';

    renderTrendChart(canvas, view, {
      label: 'TTF EUR/MWh',
      borderColor: 'var(--c-blue)',
      backgroundColor: 'rgba(59,130,246,0.10)',
      unit: ' €/MWh',
      decimals: 0
    });

    statusEl.innerHTML = `
      <span style="font-family:var(--mono);font-size:.74rem;color:var(--t3);text-transform:uppercase;letter-spacing:.5px">
        ${window.nfr(pref.days)}D · TTF
      </span>
      <span style="font-family:var(--mono);font-size:.74rem;color:${pct >= 0 ? 'var(--green)' : 'var(--red)'};margin-left:8px">
        ${window.nfr(sign)}${window.nf(pct, 1)}%
      </span>
      <span style="font-family:var(--mono);font-size:.74rem;color:var(--t3);margin-left:8px">
        último: ${window.nf(last, 1)} €/MWh
      </span>`;
  } catch (e) {
    statusEl.textContent = (e && e.message) ? e.message : 'Tendência indisponível';
  }
}

/* MIBGAS diário (data/mibgas.json, scripts/update-mibgas.mjs): PVB, a referência ibérica. */
const MIBGAS_KEY = "mibgas_v1";
let _mibgasPromise = null;
let _mibgasData = null; /* último valor lido, para desenhar sem esperar */
function isValidMibgas(d) {
  return Number.isFinite(d?.latest?.value) && Number.isFinite(d?.previous?.value) && d.previous.value > 0
    && /^\d{4}-\d{2}-\d{2}$/.test(d.latest.date) && Array.isArray(d.series) && d.series.length >= 2;
}
function fetchMibgas(force = false) {
  if (!force && _mibgasPromise) return _mibgasPromise;
  _mibgasPromise = (async () => {
    try {
      const url = new URL("data/mibgas.json", window.location.href).href;
      const res = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(8000) });
      const data = res.ok ? await res.json() : null;
      if (!isValidMibgas(data)) throw new Error("data/mibgas.json inválido");
      _mibgasData = data;
      lsSet(MIBGAS_KEY, data, { source: "MIBGAS · PVB D+1", state: "live", observedAt: data.latest.date });
      return data;
    } catch {
      _mibgasPromise = null;
      const cached = lsGet(MIBGAS_KEY);
      if (isValidMibgas(cached)) _mibgasData = cached;
      return _mibgasData;
    }
  })();
  return _mibgasPromise;
}
const mibgasDay = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/* Reservas de gás (data/gas-storage.json, scripts/update-gas-storage.mjs): GIE AGSI, percentagem de enchimento. */
const GAS_STORAGE_KEY = "gasres_v1";
const GAS_COUNTRIES = { DE: ["🇩🇪", "Alemanha"], IT: ["🇮🇹", "Itália"], FR: ["🇫🇷", "França"], NL: ["🇳🇱", "Países Baixos"], ES: ["🇪🇸", "Espanha"], AT: ["🇦🇹", "Áustria"], PL: ["🇵🇱", "Polónia"] };
function isValidGasStorage(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d?.date) && Number.isFinite(d?.eu?.full)
    && Array.isArray(d.countries) && d.countries.every(c => GAS_COUNTRIES[c?.code] && Number.isFinite(c.full));
}
async function fetchGasStorage() {
  try {
    const url = new URL("data/gas-storage.json", window.location.href).href;
    const res = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(8000) });
    const data = res.ok ? await res.json() : null;
    if (!isValidGasStorage(data)) throw new Error("data/gas-storage.json inválido");
    lsSet(GAS_STORAGE_KEY, data, { source: "GIE AGSI", state: "live", observedAt: data.date });
    return data;
  } catch {
    const cached = lsGet(GAS_STORAGE_KEY);
    return isValidGasStorage(cached) ? cached : null;
  }
}
/* Enchimento da UE nos últimos dias (eu.history: [data, %] por ordem de data). */
function gasHistoryHtml(history) {
  const points = (Array.isArray(history) ? history : []).filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p?.[0]) && Number.isFinite(p?.[1]));
  if (points.length < 2) return "";
  const values = points.map(p => p[1]);
  const min = Math.min(...values), range = Math.max(...values) - min || 1;
  const line = values.map((v, i) => `${(i / (values.length - 1) * 200).toFixed(1)},${(37 - (v - min) / range * 34).toFixed(1)}`).join(" ");
  const [first, last] = [points[0], points.at(-1)];
  const label = p => `${mibgasDay(p[0])} · ${window.nf(p[1], 1)}%`;
  return `<svg viewBox="0 0 200 40" preserveAspectRatio="none" role="img" aria-label="Reservas da UE de ${label(first)} a ${label(last)}" style="display:block;width:100%;height:40px">
      <polyline points="${line}" fill="none" stroke="var(--c-blue)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:.74rem;color:var(--t3);margin-bottom:8px">
      <span>${label(first)}</span><span>${label(last)}</span>
    </div>`;
}
window.gasStorageHtml = gasStorageHtml;
function gasStorageHtml(d) {
  if (!d) return "";
  const pct = v => `${window.nf(v, 1)}%`;
  const before = v => (Number.isFinite(v) ? `há um ano ${pct(v)}` : "");
  return `<div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">
      🏭 Reservas de gás · UE ${pct(d.eu.full)}
      <span style="font-size:.74rem;font-weight:400;color:var(--t3)"> · ${before(d.eu.yearAgo)} · ${mibgasDay(d.date)}</span>
    </div>
    ${gasHistoryHtml(d.eu.history)}
    ${d.countries.map(c => `<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
        <div style="min-width:22px;font-size:.75rem">${GAS_COUNTRIES[c.code][0]}</div>
        <div style="min-width:76px;font-size:.74rem;color:var(--t2)">${GAS_COUNTRIES[c.code][1]}</div>
        <div style="flex:1;background:var(--b2);border-radius:3px;height:7px;overflow:hidden">
          <div style="width:${Math.min(c.full, 100)}%;height:100%;background:var(--c-blue);border-radius:3px"></div>
        </div>
        <div style="min-width:42px;text-align:right;font-size:.74rem;font-weight:600;color:var(--text)">${pct(c.full)}</div>
        <div style="min-width:42px;text-align:right;font-size:.74rem;color:var(--t3)">${Number.isFinite(c.yearAgo) ? pct(c.yearAgo) : "—"}</div>
      </div>`).join("")}
    <div style="font-size:.74rem;color:var(--t3);margin:4px 0 8px">A cinzento, o mesmo dia um ano antes · Fonte: GIE AGSI</div>`;
}

/* Mesma regra que parseYahooChart em worker/src/index.js (o site não importa o módulo do Worker):
   o Yahoo chega a congelar o preço de `meta` enquanto a série diária continua. */
function parseTtfChart(j){
  const result=j?.chart?.result?.[0];
  const meta=result?.meta;
  if(!meta) return null;
  const closes=result.indicators?.quote?.[0]?.close;
  const bars=(Array.isArray(result.timestamp)?result.timestamp:[])
    .map((t,i)=>({t:Number(t)*1000,close:Number(closes?.[i])}))
    .filter(b=>Number.isFinite(b.t)&&Number.isFinite(b.close)&&b.close>0);
  const last=bars[bars.length-1];
  let price=Number(meta.regularMarketPrice);
  let hi=meta.regularMarketDayHigh||price, lo=meta.regularMarketDayLow||price;
  let observedAt=Number.isFinite(Number(meta.regularMarketTime))?Number(meta.regularMarketTime)*1000:undefined;
  if(bars.length>=2&&observedAt&&last.t-observedAt>24*3600*1000){
    price=hi=lo=last.close;
    observedAt=last.t;
  }
  if(!(Number.isFinite(price)&&price>0&&price<500)) return null;
  const prev=Number(bars.length>=2?bars[bars.length-2].close:meta.previousClose)||price;
  return {price,prev,hi,lo,chg:(price-prev)/prev*100,observedAt,live:true,src:"Yahoo"};
}
window.parseTtfChart = parseTtfChart;

function loadTTF(force=false){
  const el=document.getElementById("ttf-body");
  if(!el) return;

  /* ══════════════════════════════════════════════════════════
     TTF live — gateway /v1/ttf (Yahoo TTF=F, EUR/MWh)
     Fallback: Yahoo Finance TTF=F por proxies públicos
     Hubs secundários: estáticos (sem fonte pública gratuita)
     ══════════════════════════════════════════════════════════ */

  const CK = "ttf_live_v1";

  /* Histórico TTF mensal — actualizar ~1x/mês manualmente
     (sem API pública com histórico gratuito) */
  const TTF_HIST=[
    ["Jan 24",26.8],["Fev 24",27.4],["Mar 24",24.9],["Abr 24",29.3],
    ["Mai 24",34.1],["Jun 24",36.8],["Jul 24",38.2],["Ago 24",37.6],
    ["Set 24",36.4],["Out 24",39.8],["Nov 24",45.2],["Dez 24",47.8],
    ["Jan 25",50.2],["Fev 25",48.6],["Mar 25",41.3],["Abr 25",36.8],
    ["Mai 25",34.2],["Jun 25",32.8],["Jul 25",35.4],["Ago 25",37.1],
    ["Set 25",40.2],["Out 25",42.8],["Nov 25",44.6],["Dez 25",46.3],
    ["Jan 26",47.8],["Fev 26",41.2],["Mar 26",38.5],["Abr 26",52.0],
    ["Mai 26",45.0],["Jun 26",47.3],["Jul 26",45.1],["Ago 26",53.3],
    ["Set 26",78.5],["Out 26",86.8],["Nov 26",87.5],
  ];

  /* ── Fetch TTF via gateway próprio (Yahoo Finance TTF=F no servidor, com cópia de reserva) ── */
  async function fetchTTFGateway(){
    const url=window.dataApiUrl?.("v1/ttf");
    if(!url) return null;
    try{
      const j=await fetchJsonFirstOk(url,{},10000,["direct"],d=>Number.isFinite(d?.price)&&Number.isFinite(d?.prev));
      const {price,prev}=j;
      if(price>0&&price<500)
        return {price,prev,hi:Number.isFinite(j.hi)?j.hi:price,lo:Number.isFinite(j.lo)?j.lo:price,
                chg:prev?((price-prev)/prev*100):0,live:true,src:"Yahoo",
                stale:j._meta?.state==="stale",observedAt:j._meta?.observedAt};
    }catch{}
    return null;
  }

  /* ── Fetch TTF via Yahoo Finance (TTF=F) ────────────────────
     Yahoo cotado em EUR/MWh para TTF=F — confirmar unidade no resultado */
  async function fetchTTFYahoo(){
    const sym="TTF=F";
    const url=`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?range=5d&interval=1d`;
    try{
      const j=await fetchJsonFirstOk(url,{signal:AbortSignal.timeout(9000)},9000,["allorigins","corsproxy"],data=>Boolean(data?.chart?.result?.[0]?.meta?.regularMarketPrice));
      return parseTtfChart(j);
    }catch{}
    return null;
  }

  let mibgas = null;
  let storage = null;

  /* ── Render com dados TTF (live ou estático) ─────────────── */
  function render(ttfData, sourceLabel){
    const trendPref = getTTFTrendPref();
    const staticLatest = TTF_HIST[TTF_HIST.length - 1];
    const staticPrevious = TTF_HIST[TTF_HIST.length - 2];
    const ttfPrice = ttfData?.price ?? staticLatest[1];
    const ttfPrev  = ttfData?.prev  ?? staticPrevious[1];
    const ttfHi    = ttfData?.hi    ?? ttfPrice*1.01;
    const ttfLo    = ttfData?.lo    ?? ttfPrice*0.99;
    const ttfChg   = ttfData?.chg   ?? ((ttfPrice-ttfPrev)/ttfPrev*100);
    const isLive   = ttfData?.live  ?? false;
    const ttfVariationLabel = isLive
      ? "vs fecho ant."
      : `vs ref. ant. (${staticPrevious[0]})`;

    /* Sparkline TTF histórico */
    const histWithLive = [...TTF_HIST];
    /* Com preço live, "Hoje" fica a seguir ao último mês fechado */
    if(isLive) histWithLive.push(["Hoje", ttfPrice]);
    const vals=histWithLive.map(x=>x[1]);
    const vmin=Math.min(...vals), vmax=Math.max(...vals), vrng=vmax-vmin||1;
    const SW=200,SH=40;
    const sx=i=>Math.round(i/(vals.length-1)*SW);
    const sy=v=>Math.round(SH-(v-vmin)/vrng*(SH-4)+2);
    const pts=vals.map((v,i)=>`${sx(i)},${sy(v)}`).join(" ");
    const fill=pts+` ${SW},${SH+2} 0,${SH+2}`;

    const chgCol = ttfChg>=0?"var(--c-red)":"var(--c-green)";
    const chgArr = ttfChg>=0?"▲":"▼";

    const mibgasPct = mibgas ? (mibgas.latest.value - mibgas.previous.value) / mibgas.previous.value * 100 : null;
    const mibgasChg = mibgas
      ? `<div style="font-size:.74rem;color:${mibgasPct>=0?"var(--c-red)":"var(--c-green)"}">${mibgasPct>=0?"▲":"▼"}${window.nf(Math.abs(mibgasPct), 1)}%</div>`
      : "";

    const sourceBadge = isLive
      ? `<span style="font-size:.74rem;color:var(--green);background:color-mix(in srgb, var(--c-green) 8%, transparent);border-radius:3px;padding:1px 6px">● ${sourceLabel} live</span>`
      : `<span style="font-size:.74rem;color:var(--amber);background:color-mix(in srgb, var(--c-amber) 8%, transparent);border-radius:3px;padding:1px 5px">⚠ estático · ref. ${window.nfr(staticLatest[0])}</span>`;

    el.innerHTML=`
    <!-- Header: TTF actual + sparkline -->
    <div style="display:flex;align-items:center;justify-content:space-between;
         background:var(--b2);border-radius:10px;padding:10px 12px;margin-bottom:10px">
      <div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
          <div style="font-size:.74rem;color:var(--t3);text-transform:uppercase;
               letter-spacing:.5px">${isLive ? "TTF Day-ahead" : "TTF · referência mensal"} · EUR/MWh</div>
          ${window.nfr(sourceBadge)}
        </div>
        <div style="display:flex;align-items:flex-end;gap:5px">
          <div style="font-size:2rem;font-weight:900;color:var(--blue);line-height:1">
            ${window.nf(ttfPrice, 1)}</div>
          <div style="font-size:.74rem;color:var(--t3);margin-bottom:3px">€/MWh</div>
        </div>
        <div style="font-size:.74rem;font-weight:600;color:${chgCol};margin-top:2px">
          ${window.nfr(chgArr)} ${window.nf(Math.abs(ttfChg), 1)}% ${ttfVariationLabel}
        </div>
        <div style="font-family:var(--mono);font-size:.74rem;color:var(--t3);margin-top:2px">
          ${isLive ? `H ${window.nf(ttfHi, 1)} · L ${window.nf(ttfLo, 1)} · ant. ${window.nf(ttfPrev, 1)}` : `Referência anterior: ${window.nf(ttfPrev, 1)} €/MWh`}
        </div>
      </div>
      <div style="text-align:right">
        <div style="font-size:.74rem;color:var(--t3);margin-bottom:4px">
          Jan 2024 → ${window.nfr(histWithLive[histWithLive.length-1][0])}
        </div>
        <svg width="${SW}" height="${SH+4}" style="display:block">
          <defs><linearGradient id="tg2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--c-blue)" stop-opacity=".25"/>
            <stop offset="100%" stop-color="var(--c-blue)" stop-opacity="0"/>
          </linearGradient></defs>
          <polygon points="${fill}" fill="url(#tg2)"/>
          <polyline points="${pts}" fill="none" stroke="var(--c-blue)" stroke-width="1.5"/>
          <circle cx="${sx(vals.length-1)}" cy="${sy(vals[vals.length-1])}" r="3" fill="var(--c-blue)"/>
        </svg>
      </div>
    </div>

    <div style="margin-top:10px;background:var(--surface);border:1px solid var(--b);border-radius:var(--rs);padding:8px 10px;margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px">
        <div id="ttfTrendStatus" style="flex:1;min-width:0"></div>
        <div id="ttfTrendDays" style="display:flex;gap:4px;flex-shrink:0">
          <button class="rbtn ${trendPref.days===7?'on':''}"  data-days="7"  onclick="setTTFTrendDays(7)">7D</button>
          <button class="rbtn ${trendPref.days===30?'on':''}" data-days="30" onclick="setTTFTrendDays(30)">30D</button>
          <button class="rbtn ${trendPref.days===90?'on':''}" data-days="90" onclick="setTTFTrendDays(90)">90D</button>
        </div>
      </div>
      <div style="height:120px">
        <canvas id="ttfTrendCanvas"></canvas>
      </div>
    </div>

    <!-- TTF e MIBGAS, ambos com cotação diária -->
    <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">
      🌍 TTF e MIBGAS
      <span style="font-size:.74rem;font-weight:400;color:var(--t3)"> · TTF ${isLive ? "live" : `ref. ${staticLatest[0]}`}${mibgas ? ` · MIBGAS ${window.nfr(mibgasDay(mibgas.latest.date))}` : ""}</span>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:10px">
      <!-- TTF com dados live -->
      <div style="background:var(--b2);border-radius:7px;padding:6px 8px;
           border-left:3px solid var(--accent)">
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="font-size:.74rem;font-weight:700;color:var(--blue)">🇳🇱 TTF</div>
            <div style="font-size:.74rem;color:var(--t3);margin-top:1px">Title Transfer Facility</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:.75rem;font-weight:700;color:var(--text)">${window.nf(ttfPrice, 1)}</div>
            <div style="font-size:.74rem;color:${chgCol}">${window.nfr(chgArr)}${window.nf(Math.abs(ttfChg), 1)}%</div>
          </div>
        </div>
      </div>
      <div style="background:var(--surface);border:1px solid var(--b);border-radius:7px;padding:6px 8px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="font-size:.74rem;font-weight:700;color:var(--text)">🇪🇸🇵🇹 MIBGAS</div>
            <div style="font-size:.74rem;color:var(--t3);margin-top:1px">Mercado Ibérico do Gás</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:.75rem;font-weight:700;color:var(--text)">${mibgas ? window.nf(mibgas.latest.value, 1) : "—"}</div>
            ${mibgasChg}
          </div>
        </div>
      </div>
    </div>
    ${gasStorageHtml(storage)}`;

    loadTTFTrend(false).catch(()=>{});
  }

  /* ── Inicialização: cache → fallback → fetch live ───────── */
  async function init(){
    [mibgas, storage] = await Promise.all([fetchMibgas(force), fetchGasStorage()]);

    /* 1. Cache válido */
    if(!force){
      const cached=lsGet(CK);
      if(isValidTTFData(cached)){
        render(cached, cached.src||"Yahoo");
        console.log("🔥 TTF: cache ("+cached.price.toFixed(1)+" €/MWh)");
        return;
      }
    }

    /* 2. Mostrar estático imediatamente */
    render(null, "");

    /* 3. Gateway próprio (mais estável: sem proxies públicos) */
    try{
      const data = await fetchTTFGateway();
      if(data){
        lsSet(CK, data, {source:"Yahoo Finance · TTF=F (gateway)", state:data.stale?"stale":"live", observedAt:data.observedAt});
        try{ addToHistory('ttf_eur_mwh', data.price); }catch{}
        render(data, "Yahoo");
        loadGasPT(); /* o card de Portugal desenha-se antes de o TTF chegar */
        console.log("✅ TTF gateway: "+data.price.toFixed(1)+" €/MWh");
        return;
      }
    }catch(e){ console.warn("TTF gateway falhou:", e.message); }

    /* 4. Fallback Yahoo Finance via proxies públicos */
    try{
      const data = await fetchTTFYahoo();
      if(data){
        lsSet(CK, data, {source:"Yahoo Finance · TTF=F (proxy)", state:"live", observedAt:data.observedAt});
        try{ addToHistory('ttf_eur_mwh', data.price); }catch{}
        render(data, "Yahoo");
        loadGasPT();
        console.log("✅ TTF Yahoo live: "+data.price.toFixed(1)+" €/MWh");
        return;
      }
    }catch(e){ console.warn("TTF Yahoo falhou:", e.message); }

    console.warn("⚠️ TTF: todas as fontes falharam, a usar valores estáticos");
  }

  return init();
}


function loadGasPT(force=false){
  renderGasPT();
  const shown = _mibgasData;
  return fetchMibgas(force).then(data => { if (data !== shown) renderGasPT(); });
}

function renderGasPT(){
  const el=document.getElementById("gaspt-body");
  if(!el) return;
  const mibgas = _mibgasData;

  const GASPT_SPREAD_MENSAL=[
    18.5, // Jan — pico Inverno
    16.2, // Fev
    14.8, // Mar
    12.4, // Abr
    10.1, // Mai
     9.2, // Jun — mínimo Verão
     9.0, // Jul
     9.5, // Ago
    10.8, // Set
    13.2, // Out
    15.6, // Nov
    17.9, // Dez — pico Inverno
  ];
  const GASPT_MESES=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

  const GASPT_TREND_PREF_KEY = 'gaspt_trend_pref_v1';
  function getGasPTTrendPref() {
    try {
      const raw = localStorage.getItem(PFX + GASPT_TREND_PREF_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const days = [7, 30, 90].includes(parsed?.days) ? parsed.days : 30;
      return { days };
    } catch {
      return { days: 30 };
    }
  }
  function setGasPTTrendPref(patch) {
    const cur = getGasPTTrendPref();
    const next = { ...cur, ...patch };
    try { localStorage.setItem(PFX + GASPT_TREND_PREF_KEY, JSON.stringify(next)); } catch {}
    return next;
  }
  window.setGasPTTrendDays = function(days) {
    setGasPTTrendPref({ days });
    loadGasPTTrend(false).catch(() => {});
  };

  async function loadGasPTTrend(forceTrend = false) {
    const canvas = document.getElementById('gasptTrendCanvas');
    const statusEl = document.getElementById('gasptTrendStatus');
    const daysEl = document.getElementById('gasptTrendDays');
    if (!canvas || !statusEl || !daysEl) return;

    const pref = getGasPTTrendPref();
    _setOnByDataAttr(daysEl, 'data-days', pref.days);
    statusEl.textContent = 'A carregar tendência...';

    const serieLabel = mibgas ? 'MIBGAS' : 'MIBGAS est.';
    try {
      const mib = mibgas ? mibgas.series.map(([date, value]) => ({ date, value })) : (await fetchTTFDailySeries(forceTrend)).map(p => {
        const m = new Date(p.date + 'T00:00:00').getMonth();
        const spread = GASPT_SPREAD_MENSAL[m] ?? 0;
        return { date: p.date, timestamp: p.timestamp, value: Number(p.value) + spread };
      }).filter(x => Number.isFinite(x.value));

      const view = _lastN(mib, pref.days);
      if (view.length < 2) throw new Error('Histórico insuficiente');

      const first = view[0]?.value || 0;
      const last = view[view.length - 1]?.value || 0;
      const pct = first > 0 ? ((last - first) / first) * 100 : 0;
      const sign = pct > 0 ? '+' : '';

      renderTrendChart(canvas, view, {
        label: `${serieLabel} EUR/MWh`,
        borderColor: 'var(--c-orange)',
        backgroundColor: 'rgba(249,115,22,0.12)',
        unit: ' €/MWh',
        decimals: 1
      });

      statusEl.innerHTML = `
        <span style="font-family:var(--mono);font-size:.74rem;color:var(--t3);text-transform:uppercase;letter-spacing:.5px">
          ${window.nfr(pref.days)}D · ${serieLabel}
        </span>
        <span style="font-family:var(--mono);font-size:.74rem;color:${pct >= 0 ? 'var(--green)' : 'var(--red)'};margin-left:8px">
          ${window.nfr(sign)}${window.nf(pct, 1)}%
        </span>
        <span style="font-family:var(--mono);font-size:.74rem;color:var(--t3);margin-left:8px">
          último: ${window.nf(last, 1)} €/MWh
        </span>`;
    } catch (e) {
      statusEl.textContent = (e && e.message) ? e.message : 'Tendência indisponível';
    }
  }

  /** Resumo das tarifas reguladas ERSE; avisa quando o período já terminou. */
  function gasErseHtml(E, now = new Date()){
    if(!E || !Array.isArray(E.bills)) return "";
    const eur=v=>v.toLocaleString("pt-PT",{minimumFractionDigits:2,maximumFractionDigits:2});
    const expired=E.validTo && now > new Date(`${E.validTo}T23:59:59`);
    const period=`${E.validFrom.split("-").reverse().join("/")} a ${E.validTo.split("-").reverse().join("/")}`;
    const status=expired
      ? `<span style="color:var(--amber)">\u26a0 período terminou; confirmar tarifas do ano gás seguinte</span>`
      : `em vigor de ${period}`;
    return `
  <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">
    \uD83D\uDCCB Tarifas reguladas ERSE ${E.gasYear} \u00b7 ${window.nfr(status)}
  </div>
  <div style="background:var(--b2);border-radius:7px;padding:6px 10px;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center">
    <div style="font-size:.74rem;color:var(--t2)">Variação face a ${Number(E.gasYear.slice(0,4))-1}-${E.gasYear.slice(0,4)} (\u2264 10 000 m\u00b3/ano)</div>
    <div style="font-size:.75rem;font-weight:700;color:var(--red)">+${E.variationPct.toLocaleString("pt-PT",{minimumFractionDigits:1})}%</div>
  </div>
  ${E.bills.map(b=>`
    <div style="background:var(--b2);border-radius:7px;padding:6px 10px;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="font-size:.74rem;font-weight:600;color:var(--text)">${b.label}</div>
        <div style="font-size:.74rem;color:var(--t3)">${window.nfr(b.tier)} \u00b7 ${b.kwhYear.toLocaleString("pt-PT")} kWh/ano</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:.75rem;font-weight:700;color:var(--text)">${eur(b.monthly)} \u20ac/mês</div>
        <div style="font-size:.74rem;color:var(--t3)">+${eur(b.delta)} \u20ac/mês</div>
      </div>
    </div>`).join("")}
  <div style="font-size:.74rem;color:var(--t3);margin-top:4px">
    Fatura média mensal com taxas e impostos (continente) \u00b7 tarifa social: desconto de ${E.socialDiscountPct.toLocaleString("pt-PT")}% \u00b7
    <a href="${E.sourceUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">${E.sourceLabel}</a>
  </div>`;
  }
  window.gasErseHtml = gasErseHtml;

  /* ══════════════════════════════════════════════════════════════
     GÁS NATURAL PT — MIBGAS diário (PVB), com o TTF ao lado
     Fonte MIBGAS: data/mibgas.json (scripts/update-mibgas.mjs)
     Fonte TTF : gateway v1/ttf (Yahoo TTF=F), cache ttf_live_v1
     Sem MIBGAS: estimativa TTF + spread sazonal, rotulada como tal.
     Tarifas ERSE: ano gás 2026-2027 (config.js GAS_TARIFAS.erse)
     ══════════════════════════════════════════════════════════════ */

  const G=window.GAS_TARIFAS || {};
  const mes=new Date().getMonth();
  const spreadActual=GASPT_SPREAD_MENSAL[mes];
  const MESES=GASPT_MESES;

  /* Reutilizar cache TTF (já carregado pelo card Gás Natural · TTF e MIBGAS) */
  const cachedTTF=lsGet("ttf_live_v1");
  const ttfCache=isValidTTFData(cachedTTF)?cachedTTF:null;
  const isLive   =!!(ttfCache?.live);
  const ttfPrice =isLive?ttfCache.price:null;
  const ttfPrev  =isLive?ttfCache.prev:null;
  const ttfSrc   =isLive?ttfCache.src:null;

  /* MIBGAS diário; sem ele, estimativa a partir do TTF */
  const mibSpot = G.mibgasSpot || 50;
  const mibEst =ttfPrice !== null?+(ttfPrice+spreadActual).toFixed(2):null;
  const mibPrev=ttfPrev !== null?+(ttfPrev +spreadActual).toFixed(2):(G.mibgasPrev || mibSpot);
  const mibRef =mibgas?.latest.value ?? mibEst ?? mibSpot;
  if(!mibgas && isLive){
    try{ if (Number.isFinite(mibRef)) addToHistory('gaspt_mibgas_est', mibRef); }catch{}
  }

  /* Variações */
  const mibBase=mibgas?.previous.value ?? mibPrev;
  const mibChg=mibBase ? ((mibRef-mibBase)/mibBase*100) : 0;
  const ttfChg=ttfPrice&&ttfPrev?((ttfPrice-ttfPrev)/ttfPrev*100):0;
  const mibCol=mibChg>=0?"var(--c-red)":"var(--c-green)";
  const ttfCol=ttfChg>=0?"var(--c-red)":"var(--c-green)";

  /* Referência de spread coerente com a fonte disponível. */
  const spread=ttfPrice !== null ? (mibRef-ttfPrice).toFixed(2)
    : Number.isFinite(G.spread) ? G.spread.toFixed(2)
      : (mibSpot - Number(G.ttfSpot || 0)).toFixed(2);

  /* Badge de fonte */
  const spreadSign=Number(spread)>=0?"+":"\u2212";
  const mibLate=mibgas && Date.now()-Date.parse(mibgas.latest.date) > 5*24*60*60*1000;
  const sourceBadge=mibgas
    ?`<span style="font-size:.74rem;color:var(--${mibLate?"amber":"green"});background:color-mix(in srgb, var(--c-${mibLate?"amber":"green"}) 8%, transparent);border-radius:3px;padding:1px 6px">${mibLate?"\u26a0":"\u25cf"} MIBGAS \u00b7 ${window.nfr(mibgasDay(mibgas.latest.date))}</span>`
    :isLive
    ?`<span style="font-size:.74rem;color:var(--green);background:color-mix(in srgb, var(--c-green) 8%, transparent);border-radius:3px;padding:1px 6px">\u25cf ${ttfSrc||"Yahoo"} live \u00b7 est.</span>`
    :`<span style="font-size:.74rem;color:var(--amber);background:color-mix(in srgb, var(--c-amber) 8%, transparent);border-radius:3px;padding:1px 5px">\u26a0 ref. est\u00e1tica · Set 2026</span>`;

  const mibLabel=mibgas
    ?"PVB (Espanha), referência ibérica \u00b7 entrega no dia seguinte"
    :isLive
    ?`MIBGAS est. (TTF+${window.nf(spreadActual, 1)}\u20ac/MWh spread ${MESES[mes]})`
    :`MIBGAS ref. Set 2026`;

  const trendPref = getGasPTTrendPref();
  el.innerHTML=`
  <!-- KPIs: MIBGAS + TTF -->
  <div style="display:grid;grid-template-columns:1fr 1px 1fr;
       background:var(--b2);border-radius:10px;overflow:hidden;margin-bottom:10px">
    <!-- MIBGAS -->
    <div style="padding:10px 12px">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;flex-wrap:wrap">
        <div style="font-size:.74rem;color:var(--t3);text-transform:uppercase;
             letter-spacing:.5px">MIBGAS \u00b7 Diário
          <span style="font-size:.74rem;background:color-mix(in srgb, var(--c-orange) 13%, transparent);color:var(--amber);
                border-radius:3px;padding:1px 4px;margin-left:3px">PT/ES</span>
        </div>
        ${window.nfr(sourceBadge)}
      </div>
      <div style="display:flex;align-items:flex-end;gap:6px">
        <div style="font-size:2rem;font-weight:900;color:var(--amber);line-height:1">
          ${window.nf(mibRef, 2)}</div>
        <div style="font-size:.74rem;color:var(--t3);margin-bottom:3px">\u20ac/MWh</div>
      </div>
      <div style="font-size:.74rem;color:var(--t3);margin-top:1px">${mibLabel}</div>
      <div style="font-size:.74rem;font-weight:700;color:${mibCol};margin-top:3px">
        ${mibChg>=0?"\u25b2":"\u25bc"} ${window.nf(Math.abs(mibChg), 1)}% ${mibgas ? "vs dia anterior" : isLive ? "vs fecho ant." : "vs ref. anterior"}
      </div>
    </div>
    <div style="background:var(--b)"></div>
    <!-- TTF -->
    <div style="padding:10px 12px">
      <div style="font-size:.74rem;color:var(--t3);text-transform:uppercase;
           letter-spacing:.5px;margin-bottom:4px">TTF Day-ahead
        <span style="font-size:.74rem;background:color-mix(in srgb, var(--c-blue) 13%, transparent);color:var(--blue);
              border-radius:3px;padding:1px 4px;margin-left:3px">\uD83C\uDDF3\uD83C\uDDF1 ref.</span>
      </div>
      <div style="display:flex;align-items:flex-end;gap:6px">
        <div style="font-size:2rem;font-weight:900;color:var(--blue);line-height:1">
          ${ttfPrice !== null?window.nf(ttfPrice, 2):window.nf(G.ttfSpot, 2)}</div>
        <div style="font-size:.74rem;color:var(--t3);margin-bottom:3px">\u20ac/MWh</div>
      </div>
      <div style="font-size:.74rem;font-weight:700;color:${isLive?ttfCol:"var(--t3)"};margin-top:2px">
        ${isLive ? `${ttfChg>=0?"\u25b2":"\u25bc"} ${window.nf(Math.abs(ttfChg), 1)}% vs fecho ant.` : "referência de Set 2026"}
      </div>
      ${mibgas && !isLive ? "" : `<div style="font-size:.74rem;color:var(--amber);margin-top:1px">
        Spread MIBGAS\u2212TTF: ${window.nfr(spreadSign)}${window.nf(Math.abs(Number(spread)), 2)} \u20ac/MWh
        <span class="help-tip" title="Spread MIBGAS-TTF: diferença entre o preço ibérico e o hub europeu TTF; reflete custos regionais.">?</span>
      </div>`}
    </div>
  </div>

  ${!mibgas && !isLive?`<div style="font-size:.74rem;color:var(--amber);background:var(--b2);border-radius:7px;padding:8px 10px;margin-bottom:10px">
    Referências MIBGAS e TTF de setembro de 2026; sem observações recentes disponíveis.
  </div>`:""}

  <div style="margin-top:10px;background:var(--surface);border:1px solid var(--b);border-radius:var(--rs);padding:8px 10px;margin-bottom:10px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px">
      <div id="gasptTrendStatus" style="flex:1;min-width:0"></div>
      <div id="gasptTrendDays" style="display:flex;gap:4px;flex-shrink:0">
        <button class="rbtn ${trendPref.days===7?'on':''}"  data-days="7"  onclick="setGasPTTrendDays(7)">7D</button>
        <button class="rbtn ${trendPref.days===30?'on':''}" data-days="30" onclick="setGasPTTrendDays(30)">30D</button>
        <button class="rbtn ${trendPref.days===90?'on':''}" data-days="90" onclick="setGasPTTrendDays(90)">90D</button>
      </div>
    </div>
    <div style="height:120px">
      <canvas id="gasptTrendCanvas"></canvas>
    </div>
  </div>

  ${mibgas ? "" : `<div style="background:var(--b2);border-radius:8px;padding:8px 10px;margin-bottom:10px">
    <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">
      \uD83D\uDCCA Spread sazonal de referência MIBGAS\u2212TTF
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px">
      <div style="font-size:.82rem;font-weight:800;color:var(--amber)">${window.nf(spreadActual, 1)} \u20ac/MWh</div>
      <div style="font-size:.74rem;color:var(--t3)">modelo ${window.nfr(MESES[mes])} · estimativa sazonal</div>
    </div>
    <div style="display:flex;gap:1px;height:10px;border-radius:4px;overflow:hidden;margin-bottom:3px">
      ${GASPT_SPREAD_MENSAL.map((s,i)=>{
        const col=s>15?"var(--c-red)":s>12?"var(--c-amber)":"var(--c-green)";
        const isCur=i===mes;
        return `<div style="flex:1;background:${col};opacity:${isCur?1:0.35};
          ${isCur?"box-shadow:0 0 0 1px var(--strong);z-index:1;":""}"
          title="${window.nfr(MESES[i])}: +${window.nfr(s)}\u20ac"></div>`;
      }).join("")}
    </div>
    <div style="display:flex;justify-content:space-between;font-size:.74rem;color:var(--t3)">
      ${GASPT_SPREAD_MENSAL.map((_,i)=>`<span>${window.nfr(MESES[i])}</span>`).join("")}
    </div>
    <div style="font-size:.74rem;color:var(--t3);margin-top:5px;line-height:1.4">
      Spread inclui: terminais GNL Sines/Huelva/Bilbau + custo transporte ibérico.
      Inverno: maior procura \u2192 spread alto. Verão: armazenamento alto \u2192 spread baixo.
    </div>
  </div>`}

  <!-- Tarifas ERSE (mercado regulado) -->
  ${gasErseHtml(G.erse)}`;

  loadGasPTTrend(false).catch(()=>{});
}
window.loadTTF = loadTTF;
window.setTTFTrendDays = setTTFTrendDays;
window.loadGasPT = loadGasPT;
})();
