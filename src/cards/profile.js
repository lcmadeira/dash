/* global document, window, CFG */
/* «O meu perfil»: traduz as taxas e os preços no bolso do utilizador. Os valores ficam só neste browser
   (chave dashProfile) e não vão em nenhum pedido, imagem partilhada ou exportação. */
(() => {
  const KEY = "dashProfile"; // sem o campo `timestamp`: a limpeza de cache de app.js apagaria o perfil
  const IRS = 0.28;
  const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const RANGES = {
    capital: [1000, 2000000], months: [1, 600], spread: [0, 10], installment: [1, 20000],
    revision: [1, 12], litres: [1, 5000], savings: [100, 1000000],
  };
  const CHOICES = { index: ["3M", "6M", "12M"], fuel: ["gasoline_95", "diesel"] };

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const euro = (value, digits = 0) => new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
  const pct = value => `${value.toFixed(2).replace(".", ",")} %`;
  const signed = value => `${value > 0 ? "+" : value < 0 ? "−" : ""}${euro(Math.abs(value))}`;

  /** Só guarda números dentro dos limites e opções conhecidas. */
  function cleanProfile(raw) {
    const out = {};
    for (const [name, [min, max]] of Object.entries(RANGES)) {
      const value = raw?.[name] === "" || raw?.[name] == null ? NaN : Number(raw[name]);
      if (Number.isFinite(value) && value >= min && value <= max) out[name] = value;
    }
    for (const [name, list] of Object.entries(CHOICES)) if (list.includes(raw?.[name])) out[name] = raw[name];
    return out;
  }

  /** Prestação mensal constante (anuidade); taxa anual em percentagem. */
  function monthlyPayment(capital, annualRate, months) {
    const r = annualRate / 1200;
    return r ? capital * r / (1 - (1 + r) ** -months) : capital / months;
  }

  /** Juros líquidos de um trimestre de Certificados de Aforro, à taxa base (sem prémios). */
  const quarterlyNet = (amount, rate) => amount * rate / 100 / 4 * (1 - IRS);

  /** Linhas do resultado, só para o que foi preenchido e tem dados. */
  function profileResults(p, { euribor, fuelPrices, forecast, aforro, today }) {
    const lines = [];
    if (p.capital && p.months && p.spread !== undefined) {
      const last = euribor?.series?.[p.index || "6M"]?.at(-1);
      if (last) {
        const rate = last.value + p.spread;
        const payment = monthlyPayment(p.capital, rate, p.months);
        const when = p.revision ? ` na revisão de ${MONTHS[p.revision - 1]}` : " na próxima revisão";
        const diff = p.installment ? ` · ${signed(payment - p.installment)} por mês face aos ${euro(p.installment)} de hoje` : "";
        lines.push({ icon: "🏠", text: `Prestação estimada${when}: ${euro(payment)}${diff}`,
          note: `Euribor ${p.index || "6M"} ${pct(last.value)} (média de ${MONTHS[Number(last.period.slice(5, 7)) - 1]}) + spread ${pct(p.spread)}. A revisão usa a média do mês anterior a ela, que ainda pode mudar. Sem seguros.` });
      } else {
        lines.push({ icon: "🏠", text: "Euribor indisponível de momento." });
      }
    }
    if (p.litres) {
      const fuel = p.fuel || "gasoline_95";
      const price = fuelPrices?.[fuel];
      const name = fuel === "diesel" ? "gasóleo" : "gasolina 95";
      if (price) {
        const cents = forecast?.week >= today ? forecast[fuel === "diesel" ? "diesel" : "gasoline95"] : null;
        lines.push({ icon: "⛽", text: `${p.litres} L de ${name}: ${euro(p.litres * price)} por mês${cents === null ? "" : ` · mexida prevista para segunda: ${signed(p.litres * cents / 100)}`}`,
          note: `Média nacional de ${price.toFixed(3).replace(".", ",")} €/L.` });
      } else {
        lines.push({ icon: "⛽", text: "Preço dos combustíveis indisponível de momento." });
      }
    }
    if (p.savings) {
      const latest = aforro?.latest;
      lines.push(latest
        ? { icon: "💶", text: `${euro(p.savings)} em Certificados de Aforro: cerca de ${euro(quarterlyNet(p.savings, latest.rate))} líquidos no trimestre`,
          note: `Taxa base ${pct(latest.rate)}, IRS de 28 %. Sem prémios de permanência.` }
        : { icon: "💶", text: "Taxa dos Certificados de Aforro indisponível de momento." });
    }
    return lines;
  }

  const read = () => { try { return cleanProfile(JSON.parse(window.localStorage.getItem(KEY) || "{}")); } catch { return {}; } };
  const field = (name, label, step, hint = "") =>
    `<label>${label}<input name="${name}" type="number" inputmode="decimal" step="${step}" min="${RANGES[name][0]}" max="${RANGES[name][1]}" placeholder="${hint}"></label>`;
  const select = (name, label, options) => `<label>${label}<select name="${name}">${options.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>`;

  const FORM = `<form id="profileForm" autocomplete="off">
    <fieldset><legend>Crédito habitação</legend>
      ${field("capital", "Capital em dívida (€)", "any", "ex.: 120000")}${field("months", "Meses que faltam", "1", "ex.: 300")}
      ${field("spread", "Spread (%)", "any", "ex.: 0,9")}${select("index", "Euribor", [["6M", "6 meses"], ["3M", "3 meses"], ["12M", "12 meses"]])}
      ${select("revision", "Mês da revisão", [["", "—"], ...MONTHS.map((m, i) => [i + 1, m])])}${field("installment", "Prestação atual (€, opcional)", "any")}
    </fieldset>
    <fieldset><legend>Combustível</legend>
      ${field("litres", "Litros por mês", "any", "ex.: 60")}${select("fuel", "Tipo", [["gasoline_95", "Gasolina 95"], ["diesel", "Gasóleo"]])}
    </fieldset>
    <fieldset><legend>Certificados de Aforro</legend>${field("savings", "Montante (€)", "any", "ex.: 10000")}</fieldset>
    <button type="button" id="profileClear">Apagar os meus dados</button>
    <span>Fica guardado só neste browser. São estimativas, não é aconselhamento.</span>
  </form>
  <ul class="profile-results" id="profileResults" aria-live="polite"></ul>`;

  let remote = null, loading = null;

  async function loadRemote() {
    const json = async url => { const r = await window.fetch(url, { cache: "no-cache" }); return r.ok ? r.json() : null; };
    const base = String((typeof CFG !== "undefined" && CFG?.DATA_API_BASE) || "https://dash-data-gateway.luiscarlosmadeira.workers.dev").replace(/\/+$/, "");
    const [euribor, forecast, aforro] = await Promise.allSettled([json(`${base}/v1/euribor`), json("data/fuel-forecast.json"), json("data/aforro.json")]);
    remote = { euribor: euribor.value, forecast: forecast.value?.forecast, aforro: aforro.value };
  }

  function renderResults() {
    const list = document.getElementById("profileResults");
    if (!list) return;
    const profile = read();
    if (!remote) {
      list.innerHTML = "";
      /* Só pede dados quando há um perfil preenchido ou a secção está aberta. */
      if (Object.keys(profile).some(k => RANGES[k]) || document.getElementById("profileBox")?.open) {
        loading ||= loadRemote().then(renderResults);
      }
      return;
    }
    /* A calculadora das ferramentas começa com os mesmos litros. */
    const toolLitres = document.getElementById("fuelMonthlyLitres");
    if (profile.litres && toolLitres && !toolLitres.value) {
      toolLitres.value = profile.litres;
      toolLitres.dispatchEvent(new window.Event("input"));
    }
    const rows = window.lsGet?.("fuel");
    const price = slug => Number((Array.isArray(rows) ? rows.find(r => r?.fuel_slug === slug) : null)?.avg_price_eur) || null;
    const lines = profileResults(profile, {
      ...remote, fuelPrices: { diesel: price("diesel"), gasoline_95: price("gasoline_95") },
      today: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }),
    });
    list.innerHTML = lines.map(l => `<li><b>${l.icon} ${esc(l.text)}</b>${l.note ? `<small>${esc(l.note)}</small>` : ""}</li>`).join("");
  }

  function init() {
    const box = document.getElementById("profileBody");
    if (!box || box.dataset.ready) return renderResults();
    box.dataset.ready = "true";
    box.innerHTML = FORM;
    const form = document.getElementById("profileForm");
    for (const [name, value] of Object.entries(read())) if (form.elements[name]) form.elements[name].value = value;
    form.addEventListener("input", () => {
      const data = cleanProfile(Object.fromEntries(new window.FormData(form)));
      try { window.localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* sem armazenamento: só nesta visita */ }
      renderResults();
    });
    form.addEventListener("submit", event => event.preventDefault());
    document.getElementById("profileClear").addEventListener("click", () => {
      try { window.localStorage.removeItem(KEY); } catch { /* nada guardado */ }
      form.reset();
      renderResults();
    });
    document.getElementById("profileBox").addEventListener("toggle", renderResults);
    renderResults();
  }

  window.renderProfile = init;
  window.profileHelpers = { cleanProfile, monthlyPayment, quarterlyNet, profileResults };
})();
