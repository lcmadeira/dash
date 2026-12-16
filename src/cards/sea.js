/* global document, window, console, localStorage, CFG */
/* Mar e marés junto à costa mais próxima da cidade escolhida: Open-Meteo Marine (modelo, CORS aberto).
   Preia-mar e baixa-mar são os máximos e mínimos do nível do mar previsto, hora a hora. */
(() => {
  const CK = "sea_v1";
  const COAST = {
    viana: ["Viana do Castelo", 41.69, -8.90], porto: ["Leixões", 41.18, -8.75], aveiro: ["Aveiro", 40.64, -8.80],
    figueira: ["Figueira da Foz", 40.14, -8.92], nazare: ["Nazaré", 39.60, -9.12], peniche: ["Peniche", 39.35, -9.42],
    lisboa: ["Cascais", 38.66, -9.42], setubal: ["Setúbal", 38.45, -8.95], sines: ["Sines", 37.95, -8.92],
    faro: ["Faro", 36.95, -7.93], funchal: ["Funchal", 32.62, -16.91], delgada: ["Ponta Delgada", 37.72, -25.67],
  };
  /* Cidade do painel (IPMA_CITIES) → ponto de costa; as do interior usam a costa mais próxima. */
  const CITY_COAST = {
    1010500: "aveiro", 1020500: "sines", 1030300: "viana", 1040200: "porto", 1050200: "figueira",
    1060300: "figueira", 1070500: "sines", 1080500: "faro", 1090700: "figueira", 1100900: "nazare",
    1110600: "lisboa", 1121400: "lisboa", 1131200: "porto", 1141600: "peniche", 1151200: "setubal",
    1151300: "sines", 1160900: "viana", 1171400: "porto", 1182300: "aveiro", 2310300: "funchal", 3420300: "delgada",
  };
  const DIRS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  const compass = deg => Number.isFinite(deg) ? DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8] : "—";
  const coastFor = cityId => COAST[CITY_COAST[cityId] || "lisboa"];
  const metres = v => Number.isFinite(v) ? `${window.nf(v, 1)} m` : "—";

  function url([, lat, lon]) {
    const current = "wave_height,wave_period,wave_direction,wind_wave_height,wind_wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature";
    return `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&current=${current}&hourly=wave_height,sea_level_height_msl&forecast_days=3&timezone=auto`;
  }

  /** Máximos e mínimos locais da série horária; a hora é afinada por uma parábola nos 3 pontos. */
  function tideExtremes(times, levels) {
    const out = [];
    for (let i = 1; i < (times?.length || 0) - 1; i++) {
      const [a, b, c] = [levels[i - 1], levels[i], levels[i + 1]];
      if (![a, b, c].every(Number.isFinite)) continue;
      const high = b > a && b >= c, low = b < a && b <= c;
      if (!high && !low) continue;
      const curve = a - 2 * b + c;
      const offset = curve ? 0.5 * (a - c) / curve : 0;
      const at = new Date(Date.parse(`${times[i]}Z`) + offset * 3600000).toISOString().slice(0, 16);
      out.push({ type: high ? "preia-mar" : "baixa-mar", time: at, level: Math.round((b - 0.25 * (a - c) * offset) * 100) / 100 });
    }
    return out;
  }

  /** Condições atuais, próximas 24 h e próximas marés, na hora local do ponto. */
  function seaSummary(json, now = Date.now()) {
    const current = json?.current, hourly = json?.hourly;
    if (!current || !Array.isArray(hourly?.time)) return null;
    const offset = Number(json.utc_offset_seconds) || 0;
    const local = new Date(now + offset * 1000).toISOString().slice(0, 16);
    const found = hourly.time.findIndex(t => t >= local.slice(0, 13));
    const start = found < 0 ? 0 : found;
    const slice = key => (hourly[key] || []).slice(start, start + 25);
    return {
      current,
      times: slice("time"),
      waves: slice("wave_height"),
      levels: slice("sea_level_height_msl"),
      tides: tideExtremes(hourly.time, hourly.sea_level_height_msl || []).filter(t => t.time >= local).slice(0, 4),
      observedAt: Date.parse(`${current.time}Z`) - offset * 1000,
    };
  }

  function levelChart(levels) {
    const values = levels.filter(Number.isFinite);
    if (values.length < 2) return "";
    const max = Math.max(...values), min = Math.min(...values), W = 240, H = 46;
    const points = levels.map((v, i) => Number.isFinite(v) ? `${(i / (levels.length - 1) * W).toFixed(1)},${(H - 3 - (v - min) / (max - min || 1) * (H - 6)).toFixed(1)}` : null).filter(Boolean).join(" ");
    return `<svg class="sea-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Nível do mar nas próximas 24 horas"><polyline points="${points}" fill="none" stroke="var(--blue)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function render(el, data, cityId) {
    const [place] = coastFor(cityId);
    const s = seaSummary(data.json);
    if (!s) { el.innerHTML = window.er(new Error("Sem dados do mar"), { context: "Mar e marés" }); return; }
    const c = s.current;
    const today = s.times[0]?.slice(0, 10);
    const when = t => `${t.slice(0, 10) === today ? "" : "amanhã "}${t.slice(11)}`;
    const maxWave = Math.max(...s.waves.filter(Number.isFinite), 0.1);
    const tides = s.tides.map(t => `<div class="sea-tide"><span>${t.type === "preia-mar" ? "▲ Preia-mar" : "▼ Baixa-mar"}</span><b>${when(t.time)}</b><small>${t.level > 0 ? "+" : ""}${window.nf(t.level, 1)} m</small></div>`).join("");
    el.innerHTML = `
      <div class="sea-place">Costa de ${place}</div>
      <div class="sea-grid">
        <div><span>Ondas</span><b>${metres(c.wave_height)}</b><small>${window.nf(c.wave_period, 0)} s · de ${compass(c.wave_direction)}</small></div>
        <div><span>Ondulação</span><b>${metres(c.swell_wave_height)}</b><small>${window.nf(c.swell_wave_period, 0)} s · de ${compass(c.swell_wave_direction)}</small></div>
        <div><span>Vaga de vento</span><b>${metres(c.wind_wave_height)}</b><small>de ${compass(c.wind_wave_direction)}</small></div>
        <div><span>Água</span><b>${Number.isFinite(c.sea_surface_temperature) ? `${window.nf(c.sea_surface_temperature, 1)} °C` : "—"}</b><small>à superfície</small></div>
      </div>
      <div class="sea-sec">Altura das ondas · 24 h (máx. ${metres(maxWave)})</div>
      <div class="sea-bars">${s.waves.map((v, i) => `<span style="height:${Number.isFinite(v) ? Math.max(6, Math.round(v / maxWave * 100)) : 0}%" title="${when(s.times[i])}: ${metres(v)}"></span>`).join("")}</div>
      <div class="sea-sec">Marés</div>
      ${levelChart(s.levels)}
      <div class="sea-tides">${tides}</div>
      <div class="src">✦ <a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noopener noreferrer">Open-Meteo Marine</a> · previsão de modelo, alturas face ao nível médio do mar · para navegar, confirme no <a href="https://www.hidrografico.pt/" target="_blank" rel="noopener noreferrer">Instituto Hidrográfico</a> e nos avisos do IPMA</div>`;
  }

  function readAny(key) {
    try { return JSON.parse(localStorage.getItem((window.PFX || "") + key) || "null")?.d ?? null; } catch { return null; }
  }

  async function loadSea(force = false) {
    const el = document.getElementById("sea-body");
    if (!el) return;
    const cityId = CFG.IPMA_CITY_ID;
    const coast = coastFor(cityId);
    const sameCoast = d => d?.place === coast[0] ? d : null;
    let data = force ? null : sameCoast(window.lsGet(CK));
    if (!data) {
      el.innerHTML = window.skeletonGeneric ? window.skeletonGeneric(3) : "";
      try {
        const json = await window.fetchJsonFirstOk(url(coast), {}, 15000, ["direct"], p => !!p?.current && !!p?.hourly);
        // A cidade pode ter mudado enquanto o pedido estava em curso.
        if (CFG.IPMA_CITY_ID !== cityId) return;
        data = { place: coast[0], json };
        const observedAt = seaSummary(json)?.observedAt;
        window.lsSet(CK, data, { source: "Open-Meteo Marine", state: "live", observedAt });
      } catch (e) {
        data = sameCoast(readAny(CK));
        if (!data) {
          el.innerHTML = window.er(e, { context: "Mar e marés", action: "clique em ↺ para tentar novamente" });
          window.notifyNonCriticalError?.("Mar e marés", e, "clique em ↺ para tentar novamente");
          return;
        }
        console.debug?.("Mar: a usar a última cópia", e?.message || e);
      }
    }
    render(el, data, cityId);
    window.refreshCardStatusFromCache?.("sea", CK);
    window.renderPortugalBriefing?.();
  }

  window.loadSea = loadSea;
  window.seaPlaceFor = cityId => coastFor(cityId)[0];
  window.tideExtremes = tideExtremes;
  window.seaSummary = seaSummary;
  window.SEA_CITY_COAST = CITY_COAST;
})();
