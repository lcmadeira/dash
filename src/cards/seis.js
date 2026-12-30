/* global $, ld, fetchJsonFirstOk, notificationSettings, notifications, addNotification */
/* Sismos card (moved out of index.html) */
(function () {
  const IPMA_SEISMIC_URL = "https://api.apiaberta.pt/v1/ipma/seismic?min_magnitude=0.5&limit=500";

  /** Converte eventos do catálogo IPMA (API Aberta) para o formato GeoJSON usado pelo card.
   * @param {Array<object>} events Eventos com time, lat, lon, depth_km, magnitude e obs_region.
   * @returns {Array<object>} Features com properties.mag/time/place e geometry.coordinates.
   */
  function ipmaToFeatures(events) {
    return (Array.isArray(events) ? events : [])
      .map((e) => {
        const time = Date.parse(e?.time);
        if (e?.magnitude === null || e?.magnitude === undefined || e?.magnitude === "") return null;
        const mag = Number(e.magnitude);
        const lat = Number(e?.lat), lon = Number(e?.lon);
        if (!Number.isFinite(time) || !Number.isFinite(mag) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        const region = e.region === "acores" ? "Açores" : "Continente/Madeira";
        const place = String(e.obs_region || "").replace(/\s+/g, " ").trim();
        return {
          type: "Feature",
          properties: { mag, time, place: place ? `${place} · ${region}` : region, net: "ipma", sensed: Boolean(e.sensed) },
          geometry: { type: "Point", coordinates: [lon, lat, Number(e.depth_km) || 0] },
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.properties.time - a.properties.time);
  }

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  /* Raio em px: cresce exponencialmente com a magnitude, para um M4 se distinguir bem de um M1. */
  const seisRadius = (mag) => Math.max(2, Math.min(15, 2.3 * 1.55 ** (mag - 1)));

  /** Carrega eventos sísmicos (IPMA via API Aberta; USGS como alternativa), com cache local e recuperação de dados antigos.
   * @param {boolean} [force=false] Se true, ignora o cache ainda válido.
   * @returns {Promise<void>}
   */
  async function loadSeis(force = false) {
    const el = $("seis-body");
    if (!el) return;
    el.innerHTML = ld();
    const ck = "seis_v10";
    let d = force ? null : lsGet(ck);
    if (!d || !d.length) {
      const start = new Date(Date.now() - 30 * 864e5).toISOString().split("T")[0];
      const USGS_URL =
        `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
        `&starttime=${start}&minlatitude=27&maxlatitude=45` +
        `&minlongitude=-32&maxlongitude=4&minmagnitude=0.5&orderby=time&limit=200`;

      let fetched = false;
      try {
        const j = await fetchJsonFirstOk(IPMA_SEISMIC_URL, {}, 12000, ["direct"], (jj) => Array.isArray(jj?.data) && jj.data.length > 0);
        const features = ipmaToFeatures(j.data);
        if (features.length) {
          d = features;
          lsSet(ck, d, { source: "IPMA · catálogo sísmico (API Aberta)", state: "live", observedAt: features[0].properties.time });
          fetched = true;
        }
      } catch {
        fetched = false;
      }
      if (!fetched) try {
        const j = await fetchJsonFirstOk(USGS_URL, {}, 12000, ["direct", "local", "allorigins", "corsproxy"], (jj) =>
          Array.isArray(jj?.features) && jj.features.length > 0,
        );
        d = j.features || [];
        if (d.length) {
          const latestEvent = d.reduce((latest, event) => Math.max(latest, Number(event?.properties?.time) || 0), 0);
          lsSet(ck, d, {source:"USGS · FDSN GeoJSON",state:"live",observedAt:latestEvent || undefined});
          fetched = true;
        }
      } catch {
        fetched = false;
      }

      if (!fetched) {
        const stale =
          localStorage.getItem("dash_v15_" + ck) ||
          localStorage.getItem("dash_v15_seis_v9") ||
          localStorage.getItem("dash_v15_seis_v8");
        if (stale) {
          try {
            const parsed = JSON.parse(stale);
            d = parsed.d || [];
            if (d.length) {
              const age = Math.round((Date.now() - (parsed.ts || 0)) / 60000);
              el.innerHTML = `<div style="background:#F59E0B12;border:1px solid #F59E0B33;border-radius:6px;
                padding:6px 10px;font-size:.74rem;color:var(--amber);margin-bottom:8px">
                ⚠ A usar dados em cache (há ${window.nfr(age)}min) — IPMA e USGS temporariamente inacessíveis
              </div>`;
            }
          } catch {
            d = [];
          }
        }
        if (!d || !d.length) {
          el.innerHTML = `<div style="color:var(--t2);font-size:.75rem;padding:20px 0;text-align:center">
            ⚠ IPMA e USGS temporariamente inacessíveis
            <div style="margin-top:8px;font-size:.74rem;color:var(--t3)">
              Tenta carregar novamente em alguns minutos.
            </div>
            <button class="rbtn" style="margin-top:10px" onclick="loadSeis(true)">↺ Tentar novamente</button>
          </div>`;
          return;
        }
      }
    }

    if (notificationSettings.sismos.enabled && d && d.length > 0) {
      const recent24h = d.filter((x) => Date.now() - x.properties.time < 24 * 60 * 60 * 1000);
      recent24h.forEach((sismo) => {
        const mag = sismo.properties.mag;
        const place = sismo.properties.place || "Localização desconhecida";
        const time = sismo.properties.time;
        const depth = sismo.geometry?.coordinates?.[2] || 0;
        if (mag >= notificationSettings.sismos.minMagnitude) {
          const notifId = `sismo-${time}`;
          const exists = notifications.find((n) => n.data?.notifId === notifId);
          if (!exists) {
            const severity = mag >= 4.5 ? "high" : mag >= 4.0 ? "medium" : "low";
            addNotification(
              "sismos",
              `Sismo de magnitude ${window.nf(mag, 1)} registado`,
              `${place} • Profundidade: ${window.nf(depth, 0)}km`,
              severity,
              { notifId, magnitude: mag, location: place, depth, timestamp: time },
            );
          }
        }
      });
    }

    if (!d.length) {
      el.innerHTML = `<div style="color:var(--t2);font-size:.75rem;padding:10px 0">✓ Sem sismos registados</div>`;
      return;
    }

    const d7 = d.filter((x) => Date.now() - x.properties.time < 7 * 864e5);
    const use = d7.length >= 3 ? d7 : d;
    const periodo = d7.length >= 3 ? "7 dias" : "30 dias";
    const maxMag = Math.max(...use.map((x) => x.properties.mag));
    const big = use.filter((x) => x.properties.mag >= 3).length;
    const med = use.filter((x) => x.properties.mag >= 2 && x.properties.mag < 3).length;
    const total24h = d.filter((x) => Date.now() - x.properties.time < 86400000).length;

    const magColor = (mag) => (mag >= 4 ? "#EF4444" : mag >= 3 ? "#F97316" : mag >= 2 ? "#F59E0B" : "#8B5CF6");
    const quakes = use.map((f) => {
      if (!f.geometry?.coordinates) return null;
      const mag = f.properties.mag, c = f.geometry.coordinates;
      const hours = (Date.now() - f.properties.time) / 36e5;
      const dt = new Date(f.properties.time).toLocaleDateString("pt", { day: "2-digit", month: "2-digit" });
      const tm = new Date(f.properties.time).toLocaleTimeString("pt", { hour: "2-digit", minute: "2-digit" });
      return {
        lat: c[1],
        lon: c[0],
        color: magColor(mag),
        r: seisRadius(mag),
        alpha: hours < 24 ? 0.95 : hours < 72 ? 0.7 : 0.45,
        halo: hours < 24,
        label: mag >= 3 ? `M${window.nf(mag, 1)}` : "",
        labelColor: "var(--text)",
        priority: mag,
        mag,
        title: `M${window.nf(mag, 1)}`,
        lines: [f.properties.place || "", `${dt} ${window.nfr(tm)}`, Number.isFinite(c[2]) && c[2] > 0 ? `Profundidade ${window.nf(c[2], 0)} km` : ""],
      };
    });

    const staleWarning = el.innerHTML.includes("A usar dados em cache") ? el.innerHTML : "";

    el.innerHTML =
      staleWarning +
      `
    <!-- KPIs -->
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:5px;margin-bottom:10px">
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nfr(use.length)}</div>
        <div style="font-size:.74rem;color:var(--t3)">${window.nfr(periodo)}</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nf(maxMag, 1)}</div>
        <div style="font-size:.74rem;color:var(--t3)">Máx. M</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nfr(big)}</div>
        <div style="font-size:.74rem;color:var(--t3)">Mag ≥3</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nfr(med)}</div>
        <div style="font-size:.74rem;color:var(--t3)">Mag 2-3</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nfr(total24h)}</div>
        <div style="font-size:.74rem;color:var(--t3)">24h</div>
      </div>
    </div>

    <!-- MAPA -->
    <div class="map-box" style="margin-bottom:10px">
      <canvas id="seis-map-canvas" class="map-canvas"></canvas>
      <div class="map-badge" style="color:var(--amber)">${d[0]?.properties?.net === "ipma" ? "IPMA" : "USGS"} · ${window.nfr(periodo)}</div>
    </div>

    <!-- Legenda -->
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap">
      ${[
        ["#EF4444", "≥ 4,0 — Forte"],
        ["#F97316", "≥ 3,0"],
        ["#F59E0B", "≥ 2,0"],
        ["#8B5CF6", "< 2,0"],
      ]
        .map(
          ([c, l]) => `
        <div style="display:flex;align-items:center;gap:4px;font-size:.74rem;color:var(--t3)">
          <div style="width:8px;height:8px;border-radius:50%;background:${c}"></div>
          <span>${window.nfr(l)}</span>
        </div>`,
        )
        .join("")}
      <div style="font-size:.74rem;color:var(--t3);flex-basis:100%">Círculo maior = magnitude maior · anel = últimas 24 h · mais esbatido = mais antigo</div>
    </div>

    <!-- Lista + painel lateral -->
    <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:start">
      <div>
        <div style="font-family:var(--mono);font-size:.74rem;color:var(--t3);
             text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px">Eventos mais recentes</div>
        <div style="display:grid;grid-template-columns:38px 1fr 80px;
             font-family:var(--mono);font-size:.74rem;color:var(--t3);
             padding:0 0 3px;border-bottom:1px solid var(--b);margin-bottom:2px;gap:6px">
          <span>Mag.</span><span>Localização</span><span style="text-align:right">Data/Hora</span>
        </div>
        ${use
          .slice(0, 10)
          .map((f, i) => {
            const p = f.properties,
              mag = p.mag.toFixed(1);
            const col = magColor(Number(mag));
            const dt = new Date(p.time);
            const dts = dt.toLocaleDateString("pt", { day: "2-digit", month: "2-digit" });
            const tms = dt.toLocaleTimeString("pt", { hour: "2-digit", minute: "2-digit" });
            const place = (p.place || "").replace(/ of /g, " ").slice(0, 42);
            return `<div data-seis="${i}" role="button" tabindex="0" title="Mostrar no mapa" style="cursor:pointer;display:grid;grid-template-columns:38px 1fr 80px;
                       align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid var(--b)">
              <div style="background:color-mix(in srgb, ${col} 13%, transparent);border:1px solid color-mix(in srgb, ${col} 33%, transparent);border-radius:4px;
                   padding:2px 4px;font-size:.74rem;font-weight:700;color:${col};text-align:center">${window.nfr(mag)}</div>
              <div style="font-size:.74rem;color:var(--text);white-space:nowrap;
                   overflow:hidden;text-overflow:ellipsis">${window.nfr(escapeHtml(place))}</div>
              <div style="font-size:.74rem;color:var(--t3);text-align:right;white-space:nowrap">
                ${window.nfr(dts)}<br>${window.nfr(tms)}</div>
            </div>`;
          })
          .join("")}
        ${
          use.length > 10
            ? `<div style="font-size:.74rem;color:var(--t3);margin-top:4px;text-align:center">
          + ${use.length - 10} eventos em ${window.nfr(periodo)}</div>`
            : ""
        }
      </div>
      <div style="min-width:110px">
        <div style="font-family:var(--mono);font-size:.74rem;color:var(--t3);
             text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px">Zonas</div>
        ${(() => {
          const zones = [
            { name: "Continente", minLat: 36.9, maxLat: 42.2, minLon: -9.5, maxLon: -6.2, col: "#3B82F6" },
            { name: "Açores", minLat: 36.5, maxLat: 40.5, minLon: -31.5, maxLon: -24.5, col: "#10B981" },
            { name: "Madeira", minLat: 32.5, maxLat: 33.2, minLon: -17.5, maxLon: -16.5, col: "#F59E0B" },
            { name: "Atlântico", minLat: 27.0, maxLat: 44.0, minLon: -24.4, maxLon: -9.5, col: "#8B5CF6" },
          ];
          return zones
            .map((z) => {
              const ev = use.filter((f) => {
                const c = f.geometry?.coordinates;
                return c && c[1] >= z.minLat && c[1] <= z.maxLat && c[0] >= z.minLon && c[0] <= z.maxLon;
              });
              const mxZ = ev.length ? Math.max(...ev.map((f) => f.properties.mag)).toFixed(1) : "—";
              return `<div style="background:var(--b2);border-radius:6px;padding:5px 7px;
                   margin-bottom:4px;border:1px solid var(--b)">
                <div style="font-size:.74rem;font-weight:600;color:var(--text)">${z.name}</div>
                <div style="font-size:.74rem;color:var(--t3)">${window.nfr(ev.length)} eventos</div>
                <div style="font-size:.74rem;color:var(--t2)">máx M${window.nfr(mxZ)}</div>
              </div>`;
            })
            .join("");
        })()}
      </div>
    </div>`;

    const map = window.DashMap?.render($("seis-map-canvas"), {
      geo: "data/geo/atlantico.json?v=1",
      view: { minLon: -32, maxLon: -5, minLat: 29, maxLat: 45 },
      height: (w) => Math.max(250, Math.min(360, w * 0.66)),
      places: [
        { lat: 40.1, lon: -7.2, text: "Portugal" },
        { lat: 40.2, lon: -3.5, text: "Espanha" },
        { lat: 40.6, lon: -28.2, text: "Açores" },
        { lat: 34.0, lon: -17.0, text: "Madeira" },
      ],
      // Os maiores por baixo, para não taparem os pequenos.
      markers: quakes.filter(Boolean).sort((a, b) => b.mag - a.mag),
      summary: `Mapa de sismos: ${use.length} eventos em ${periodo}, magnitude máxima ${window.nf(maxMag, 1)}`,
    });
    el.querySelectorAll?.("[data-seis]").forEach((row) => {
      const show = () => {
        const quake = quakes[Number(row.dataset.seis)];
        if (!map || !quake) return;
        $("seis-map-canvas").scrollIntoView({ block: "nearest" });
        map.highlight(quake);
      };
      row.addEventListener("click", show);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); }
      });
    });
  }

  window.loadSeis = loadSeis;
  window.ipmaToFeatures = ipmaToFeatures;
})();

