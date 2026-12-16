/* global document, window, console, localStorage */
/* Emprego e PIB: taxa de desemprego mensal (une_rt_m) e variação do PIB em volume (namq_10_gdp),
   Portugal e UE, lidas em direto no Eurostat (CORS aberto). */
(() => {
  const CK = "jobsgdp_v1";
  const BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/";
  const UNE_URL = `${BASE}une_rt_m?geo=PT&geo=EU27_2020&age=TOTAL&sex=T&unit=PC_ACT&s_adj=SA&lastTimePeriod=13&lang=EN`;
  const GDP_URL = `${BASE}namq_10_gdp?geo=PT&geo=EU27_2020&unit=CLV_PCH_PRE&unit=CLV_PCH_SM&s_adj=SCA&na_item=B1GQ&lastTimePeriod=8&lang=EN`;
  const MON = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

  const monthLabel = ym => { const [y, m] = String(ym).split("-").map(Number); return `${MON[m - 1] || "?"} ${y}`; };
  const quarterLabel = q => { const m = /^(\d{4})-Q([1-4])$/.exec(String(q)); return m ? `${m[2]}.º trim. ${m[1]}` : String(q); };
  const signed = v => `${v > 0 ? "+" : ""}${window.nf(v, 1)}`;

  /** JSON-stat do Eurostat → [{ time, value, provisional }] por ordem de tempo, para as dimensões pedidas. */
  function parseEurostat(json, filter = {}) {
    const ids = json?.id, sizes = json?.size, values = json?.value;
    if (!Array.isArray(ids) || !Array.isArray(sizes) || !values) return [];
    const positions = ids.map((dim, i) => {
      if (dim === "time") return null;
      const index = json.dimension?.[dim]?.category?.index || {};
      return filter[dim] !== undefined ? index[filter[dim]] : sizes[i] === 1 ? 0 : undefined;
    });
    const t = ids.indexOf("time");
    if (t < 0 || positions.some((p, i) => i !== t && p === undefined)) return [];
    const times = Object.entries(json.dimension.time.category.index).sort((a, b) => a[1] - b[1]);
    return times.map(([time, ti]) => {
      const flat = ids.reduce((acc, _, i) => acc * sizes[i] + (i === t ? ti : positions[i]), 0);
      const value = values[String(flat)];
      return Number.isFinite(value) ? { time, value, provisional: String(json.status?.[String(flat)] || "").includes("p") } : null;
    }).filter(Boolean);
  }

  /** Último valor de Portugal e da UE (do mesmo período) e a série portuguesa. */
  function latestPair(json, filter) {
    const series = parseEurostat(json, { ...filter, geo: "PT" });
    const last = series.at(-1);
    if (!last) return null;
    const eu = parseEurostat(json, { ...filter, geo: "EU27_2020" }).find(r => r.time === last.time);
    return { time: last.time, value: last.value, provisional: last.provisional, eu: eu?.value ?? null, series };
  }

  function summarize(une, gdp) {
    const jobs = latestPair(une, {});
    const qoq = latestPair(gdp, { unit: "CLV_PCH_PRE" });
    const yoy = latestPair(gdp, { unit: "CLV_PCH_SM" });
    if (jobs) {
      const [y, m] = jobs.time.split("-");
      const yearAgo = jobs.series.find(r => r.time === `${Number(y) - 1}-${m}`);
      jobs.change = yearAgo ? Math.round((jobs.value - yearAgo.value) * 10) / 10 : null;
    }
    return jobs || qoq ? { jobs, qoq, yoy } : null;
  }

  function bars(series, label) {
    const max = Math.max(...series.map(r => Math.abs(r.value)), 0.1);
    return `<div class="jg-bars" role="img" aria-label="${series.map(r => `${label(r.time)}: ${window.nf(r.value, 1)}%`).join("; ")}">${series.map(r =>
      `<div class="jg-bar${r.value < 0 ? " neg" : ""}" title="${label(r.time)}: ${window.nf(r.value, 1)}%"><span style="height:${Math.max(4, Math.round(Math.abs(r.value) / max * 100))}%"></span></div>`).join("")}</div>
      <div class="jg-axis"><span>${label(series[0].time)}</span><span>${label(series.at(-1).time)}</span></div>`;
  }

  function jobsBlock(j) {
    if (!j) return "";
    const change = j.change === null ? "" : j.change === 0 ? "igual há um ano" : `${j.change > 0 ? "▲" : "▼"} ${window.nf(Math.abs(j.change), 1)} pp num ano`;
    return `<section class="jg-box"><h3>Desemprego</h3>
      <div class="jg-hero"><b>${window.nf(j.value, 1)}%</b><span>${monthLabel(j.time)}${j.provisional ? " · provisório" : ""}</span></div>
      <div class="jg-sub">${[change, j.eu !== null ? `UE: ${window.nf(j.eu, 1)}%` : ""].filter(Boolean).join(" · ")}</div>
      ${j.series.length > 1 ? bars(j.series, monthLabel) : ""}</section>`;
  }

  function gdpBlock(qoq, yoy) {
    if (!qoq) return "";
    const sub = [
      yoy && yoy.time === qoq.time ? `${signed(yoy.value)}% num ano` : "",
      qoq.eu !== null ? `UE no trimestre: ${signed(qoq.eu)}%` : "",
    ].filter(Boolean).join(" · ");
    return `<section class="jg-box"><h3>PIB em volume</h3>
      <div class="jg-hero"><b>${signed(qoq.value)}%</b><span>face ao trimestre anterior · ${quarterLabel(qoq.time)}${qoq.provisional ? " · provisório" : ""}</span></div>
      <div class="jg-sub">${sub}</div>
      ${qoq.series.length > 1 ? bars(qoq.series, quarterLabel) : ""}</section>`;
  }

  function readAny(key) {
    try { return JSON.parse(localStorage.getItem((window.PFX || "") + key) || "null")?.d ?? null; } catch { return null; }
  }

  async function loadJobsGdp(force = false) {
    const el = document.getElementById("jobs-body");
    if (!el) return;
    let data = force ? null : window.lsGet(CK);
    if (!data) {
      el.innerHTML = window.skeletonGeneric ? window.skeletonGeneric(3) : "";
      const fetchOne = url => window.fetchJsonFirstOk(url, {}, 20000, ["direct"], p => !!p?.value);
      try {
        const [une, gdp] = await Promise.all([fetchOne(UNE_URL), fetchOne(GDP_URL)]);
        data = summarize(une, gdp);
        if (!data) throw new Error("Eurostat sem valores");
        window.lsSet(CK, data, { source: "Eurostat", state: "live", observedAt: data.jobs?.time || data.qoq?.time });
      } catch (e) {
        data = readAny(CK);
        if (!data) {
          el.innerHTML = window.er(e, { context: "Emprego e PIB", action: "clique em ↺ para tentar novamente" });
          window.notifyNonCriticalError?.("Emprego e PIB", e, "clique em ↺ para tentar novamente");
          return;
        }
        console.debug?.("Emprego e PIB: a usar a última cópia", e?.message || e);
      }
    }
    el.innerHTML = `<div class="jg-grid">${jobsBlock(data.jobs)}${gdpBlock(data.qoq, data.yoy)}</div>
      <div class="src">✦ Eurostat · <a href="https://ec.europa.eu/eurostat/databrowser/view/une_rt_m/default/table" target="_blank" rel="noopener noreferrer">desemprego (une_rt_m)</a> · <a href="https://ec.europa.eu/eurostat/databrowser/view/namq_10_gdp/default/table" target="_blank" rel="noopener noreferrer">PIB (namq_10_gdp)</a> · dados corrigidos de sazonalidade</div>`;
    window.refreshCardStatusFromCache?.("jobs", CK);
  }

  window.loadJobsGdp = loadJobsGdp;
  window.parseEurostat = parseEurostat;
  window.jobsGdpSummary = summarize;
})();
