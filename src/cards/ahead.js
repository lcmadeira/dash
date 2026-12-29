/* global document, window, CFG */
/* «A seguir»: o que vem aí (luz de amanhã, combustíveis de segunda e agenda de 7 dias), dentro do resumo. */
(() => {
  const DAY = 86400000;
  const DOW = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const MON = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const LOTTERIES = [{ key: "euromilhoes", name: "Euromilhões", days: [2, 5] }, { key: "totoloto", name: "Totoloto", days: [3, 6] }];

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const utc = ymd => new Date(`${ymd}T12:00:00Z`);
  const shift = (ymd, n) => new Date(utc(ymd).getTime() + n * DAY).toISOString().slice(0, 10);
  const when = (ymd, today) => ymd === today ? "hoje" : ymd === shift(today, 1) ? "amanhã"
    : `${DOW[utc(ymd).getUTCDay()]}, ${utc(ymd).getUTCDate()} ${MON[utc(ymd).getUTCMonth()]}`;

  /** Bloco de 3 horas seguidas mais barato; horas devolvidas em Lisboa (o OMIE publica em hora de Madrid). */
  function cheapestBlock(periods) {
    if (!Array.isArray(periods) || ![23, 24, 25, 92, 96, 100].includes(periods.length)) return null;
    const perHour = periods.length >= 90 ? 4 : 1;
    const width = 3 * perHour;
    const mean = list => list.reduce((sum, p) => sum + p.priceMwh, 0) / list.length;
    let best = { start: 0, price: Infinity };
    for (let start = 0; start + width <= periods.length; start++) {
      const price = mean(periods.slice(start, start + width));
      if (price < best.price) best = { start, price };
    }
    const clock = index => {
      const minutes = (index * (60 / perHour) - 60 + 1440) % 1440;
      return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    };
    return { from: clock(best.start), to: clock(best.start + width), price: best.price, dayMean: mean(periods) };
  }

  /** Eventos dos próximos 7 dias, por ordem de data. */
  function buildAgenda(today, { deadlines = [], ecbDates = [], holidays = [], lottery = null } = {}) {
    const last = shift(today, 7);
    const inWindow = date => date >= today && date <= last;
    const items = [
      ...deadlines.filter(d => inWindow(d.date)).map(d => ({ date: d.date, icon: "🧾", text: `Último dia: ${d.title}`, href: "#card-tax" })),
      ...ecbDates.filter(inWindow).map(date => ({ date, icon: "🏦", text: "BCE decide as taxas de juro", href: "#card-euribor" })),
      ...holidays.filter(h => inWindow(h.date) && h.global !== false && (!h.types || h.types.includes("Public")))
        .map(h => ({ date: h.date, icon: "🎉", text: `Feriado: ${h.localName || h.name}`, href: "#card-hol" })),
    ];
    for (const game of LOTTERIES) {
      const draw = lottery?.[game.key];
      const first = draw?.prizes?.[0];
      if (!first || first.winners !== 0 || !draw.jackpot || !draw.date) continue;
      const next = [1, 2, 3, 4, 5, 6, 7].map(n => shift(draw.date, n)).find(d => game.days.includes(utc(d).getUTCDay()));
      if (next && inWindow(next)) {
        items.push({ date: next, icon: "🎟️", text: `${game.name}: 1.º prémio acumulado (no último eram ${Math.round(draw.jackpot / 1e6)} M€)`, href: "#card-lottery" });
      }
    }
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Frase da previsão para um combustível. */
  function fuelPhrase(cents) {
    if (Math.abs(cents) < 0.5) return "sem mexida relevante";
    return `${cents > 0 ? "▲ sobe" : "▼ desce"} cerca de ${Math.max(1, Math.round(Math.abs(cents)))} cênt.`;
  }

  function fuelBlock(data, today) {
    const f = data?.forecast;
    if (!f || f.week < today) return "<b>Combustíveis</b><span>A previsão da próxima segunda sai à quinta.</span>";
    const rate = name => {
      const a = data.accuracy[name];
      const source = a.live.total >= 8 ? a.live : a.backtest;
      return `${Math.round(source.hit / source.total * 100)} %`;
    };
    return `<b>Combustíveis · ${esc(when(f.week, today))}</b>
      <span>Gasóleo ${fuelPhrase(f.diesel)} · Gasolina 95 ${fuelPhrase(f.gasoline95)}</span>
      <small>Estimativa própria, margem de ±2 cênt.; acertou a direção em ${rate("diesel")} (gasóleo) e ${rate("gasoline95")} (gasolina) das semanas testadas. Não prevê mexidas no ISP.</small>`;
  }

  /** Semanas com preço confirmado: previsto e real em cêntimos, pelas regras de liveAccuracy (scripts/lib/fuel-forecast.mjs). */
  function scoreRows(data, today, limit = 8) {
    const price = (week, fuel) => data?.observed?.find(o => o.week === week)?.[fuel];
    const score = (entry, fuel) => {
      const now = price(entry.week, fuel), before = price(shift(entry.week, -7), fuel);
      if (!Number.isFinite(now) || !Number.isFinite(before) || !Number.isFinite(entry[fuel])) return null;
      const real = Math.round((now - before) * 1000) / 10;
      const hit = Math.abs((now - before) * 100) < 1 ? null : (real > 0) === (entry[fuel] > 0);
      return { predicted: entry[fuel], real, hit };
    };
    return (data?.history || []).filter(e => e.week < today)
      .map(e => ({ week: e.week, diesel: score(e, "diesel"), gasoline95: score(e, "gasoline95") }))
      .filter(r => r.diesel || r.gasoline95).slice(-limit).reverse();
  }

  function scoreBlock(data, today, open) {
    const rows = scoreRows(data, today);
    if (!rows.length) return "";
    const cents = v => `${v > 0 ? "+" : ""}${String(v.toFixed(1)).replace(".", ",")}`;
    const cell = s => !s ? "<td>—</td>"
      : `<td>${cents(s.predicted)} → ${cents(s.real)} <span title="${s.hit === null ? "sem mexida (menos de 1 cênt.)" : s.hit ? "acertou a direção" : "falhou a direção"}">${s.hit === null ? "＝" : s.hit ? "✅" : "❌"}</span></td>`;
    const day = ymd => `${utc(ymd).getUTCDate()} ${MON[utc(ymd).getUTCMonth()]}`;
    return `<details class="ahead-score"${open ? " open" : ""}><summary>Acertámos? · ${rows.length} ${rows.length === 1 ? "semana confirmada" : "semanas confirmadas"}</summary>
      <table><thead><tr><th>Semana</th><th>Gasóleo</th><th>Gasolina 95</th></tr></thead>
      <tbody>${rows.map(r => `<tr><th>${day(r.week)}</th>${cell(r.diesel)}${cell(r.gasoline95)}</tr>`).join("")}</tbody></table>
      <small>Previsto → real, em cêntimos por litro. ＝ sem mexida (menos de 1 cênt.), não conta.</small></details>`;
  }

  let forecastData = null, lotteryData = null, tomorrowBlock, loading = null;
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
  const euroKwh = priceMwh => (priceMwh / 1000).toFixed(3).replace(".", ",");

  function render() {
    const root = document.getElementById("briefingAhead");
    if (!root) return;
    const day = today();
    const light = tomorrowBlock === undefined ? "<span>A obter os preços…</span>"
      : tomorrowBlock === false ? "<span>Não foi possível obter os preços de amanhã.</span>"
      : tomorrowBlock === null ? "<span>Os preços de amanhã saem à tarde.</span>"
        : `<span>Mais barata das ${tomorrowBlock.from} às ${tomorrowBlock.to}: ${euroKwh(tomorrowBlock.price)} €/kWh</span>
           <small>Preço grossista (OMIE), hora de Lisboa; média do dia ${euroKwh(tomorrowBlock.dayMean)} €/kWh.</small>`;
    const year = Number(day.slice(0, 4));
    const agenda = buildAgenda(day, {
      deadlines: window.upcomingDeadlines?.(day) || [],
      ecbDates: window.ECB_MEETING_DATES || [],
      holidays: [year, year + 1].flatMap(y => window.lsGet?.(`hols_${y}`) || []),
      lottery: lotteryData,
    });
    root.innerHTML = `<h3>A seguir</h3>
      <div class="ahead-grid">
        <a class="ahead-item" href="#elec-card"><b>Luz · amanhã</b>${light}</a>
        <a class="ahead-item" href="#card-fuel">${fuelBlock(forecastData, day)}</a>
      </div>
      ${scoreBlock(forecastData, day, root.querySelector?.(".ahead-score")?.open)}
      <ul class="ahead-agenda">${agenda.length
    ? agenda.map(i => `<li><time datetime="${i.date}">${esc(when(i.date, day))}</time><a href="${i.href}">${i.icon} ${esc(i.text)}</a></li>`).join("")
    : "<li><span>Sem prazos, feriados ou decisões do BCE nos próximos 7 dias.</span></li>"}</ul>`;
    root.hidden = false;
  }

  async function fetchData() {
    const json = async url => { const r = await window.fetch(url, { cache: "no-cache" }); return r.ok ? r.json() : null; };
    const date = shift(today(), 1);
    const base = String((typeof CFG !== "undefined" && CFG?.DATA_API_BASE) || "https://dash-data-gateway.luiscarlosmadeira.workers.dev").replace(/\/+$/, "");
    const electricity = async () => {
      const cached = window.lsGet?.(`omie_electricity_${date}`);
      return cached?.periods?.length ? cached
        : window.fetchJsonFirstOk(`${base}/v1/electricity?date=${date}`, {}, 12000, ["direct", "local"], p => Array.isArray(p?.periods));
    };
    const [forecast, lottery, power] = await Promise.allSettled([json("data/fuel-forecast.json"), json("data/lottery.json"), electricity()]);
    forecastData = forecast.value || forecastData;
    lotteryData = lottery.value || lotteryData;
    tomorrowBlock = power.status === "rejected" || !power.value ? false : cheapestBlock(power.value.periods);
    render();
  }

  /** Chamada pelo resumo sempre que este é redesenhado; os dados remotos pedem-se uma vez por página. */
  function renderAhead() {
    if (!document.getElementById("briefingAhead")) return;
    render();
    loading ||= fetchData();
  }

  window.renderAhead = renderAhead;
  window.aheadHelpers = { cheapestBlock, buildAgenda, fuelPhrase, scoreRows };
})();
