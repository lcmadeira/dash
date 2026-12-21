/* global document, window, console, localStorage */
/* Euromilhões e Totoloto: último sorteio publicado pela Santa Casa.
   Dados em data/lottery.json (scripts/update-lottery.mjs, cron: a Santa Casa não permite CORS),
   por isso o resultado de um sorteio aparece na manhã seguinte. */
(() => {
  const CK = "lottery_v1";
  const GAMES = [
    { id: "euromilhoes", name: "Euromilhões", extra: "Estrela", extraPlural: "Estrelas" },
    { id: "totoloto", name: "Totoloto", extra: "Nº da Sorte", extraPlural: "Nº da Sorte" },
  ];
  const MON = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const int = v => Number.isFinite(v) ? window.nf(v, 0) : "—";
  const euros = v => `${window.nf(v, Number.isInteger(v) ? 0 : 2)} €`;
  const dateLabel = r => {
    const [, m, d] = String(r.date).split("-").map(Number);
    return `${String(r.weekday || "").replace("-feira", "")}, ${d} ${MON[m - 1] || "?"}`;
  };

  const DRAW_DAYS = { euromilhoes: [2, 5], totoloto: [3, 6] }; // 0 = domingo
  const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

  /** Data (AAAA-MM-DD) do último sorteio cujo resultado já devia estar publicado:
      a partir das 12:00 de Lisboa do dia seguinte, depois das corridas do cron. */
  function expectedLatestDate(gameId, now = Date.now()) {
    const days = DRAW_DAYS[gameId];
    if (!days) return null;
    const lisbon = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now - 12 * 3600000));
    const day = new Date(`${lisbon}T12:00:00Z`);
    do { day.setUTCDate(day.getUTCDate() - 1); } while (!days.includes(day.getUTCDay()));
    return day.toISOString().slice(0, 10);
  }

  /** Rótulo do sorteio em falta, ou "" se o resultado está em dia. */
  function missingDraw(game, now) {
    const expected = expectedLatestDate(game.id, now);
    if (!expected || !(String(game.result.date) < expected)) return "";
    const day = new Date(`${expected}T12:00:00Z`);
    return `${WEEKDAY[day.getUTCDay()]}, ${day.getUTCDate()} ${MON[day.getUTCMonth()]}`;
  }

  /** Os jogos com resultado utilizável, pela ordem do card. */
  function lotterySummary(data) {
    const games = GAMES.map(g => ({ ...g, result: data?.[g.id] }))
      .filter(g => Array.isArray(g.result?.numbers) && g.result.numbers.length && Array.isArray(g.result?.extras));
    return games.length ? games : null;
  }

  /* «A minha aposta»: fica só neste browser. Sem campo `timestamp`, que a limpeza de cache de app.js apagaria. */
  const BETS_KEY = "dashBets";
  const RULES = { euromilhoes: { max: 50, extras: 2, extraMax: 12 }, totoloto: { max: 49, extras: 1, extraMax: 13 } };

  /** Lê «11 19 25 43 50 + 2 6». Devolve { bet } ou { error }. */
  function parseBet(gameId, text) {
    const rule = RULES[gameId];
    const parts = String(text ?? "").split("+");
    const list = part => String(part ?? "").split(/[\s,;.-]+/).filter(Boolean).map(Number);
    const numbers = list(parts[0]);
    const extras = list(parts[1]);
    const valid = (values, count, max) => values.length === count && new Set(values).size === count && values.every(n => Number.isInteger(n) && n >= 1 && n <= max);
    if (!rule || parts.length !== 2 || !valid(numbers, 5, rule.max) || !valid(extras, rule.extras, rule.extraMax)) {
      return { error: rule?.extras === 2 ? "Escreva 5 números (1–50) + 2 estrelas (1–12)." : "Escreva 5 números (1–49) + o Nº da Sorte (1–13)." };
    }
    const sort = values => values.sort((a, b) => a - b);
    return { bet: { numbers: sort(numbers), extras: sort(extras) } };
  }

  /** Acertos da aposta no sorteio e os escalões que lhes correspondem (pelo texto de `match`). */
  function betResult(gameId, bet, result) {
    const hits = bet.numbers.filter(n => result.numbers.includes(n)).length;
    const extraHits = bet.extras.filter(n => result.extras.includes(n)).length;
    const numbers = `${hits} ${hits === 1 ? "Número" : "Números"}`;
    let matches;
    if (gameId === "euromilhoes") matches = [`${numbers} + ${extraHits} ${extraHits === 1 ? "Estrela" : "Estrelas"}`];
    else if (hits === 5 && extraHits) matches = ["5 Números + Nº da Sorte"];
    // No Totoloto o Nº da Sorte acumula com o prémio dos números.
    else matches = [numbers, ...(extraHits ? ["Nº da Sorte"] : [])];
    const table = Array.isArray(result.prizes) ? result.prizes : [];
    return { hits, extraHits, prizes: matches.map(m => table.find(p => p.match === m)).filter(Boolean) };
  }

  function readBets() {
    try {
      const raw = JSON.parse(localStorage.getItem(BETS_KEY) || "{}");
      return Object.fromEntries(Object.entries(raw).flatMap(([id, b]) => {
        const { bet } = parseBet(id, `${b?.numbers?.join(" ")} + ${b?.extras?.join(" ")}`);
        return bet ? [[id, bet]] : [];
      }));
    } catch { return {}; }
  }

  function writeBet(gameId, bet) {
    const bets = readBets();
    if (bet) bets[gameId] = bet; else delete bets[gameId];
    try { localStorage.setItem(BETS_KEY, JSON.stringify(bets)); } catch { /* sem armazenamento */ }
  }

  function betOutcome(game, bet) {
    const { hits, extraHits, prizes } = betResult(game.id, bet, game.result);
    const extra = game.id === "euromilhoes"
      ? `${extraHits} ${extraHits === 1 ? game.extra : game.extraPlural}`.toLowerCase()
      : `${extraHits ? "com" : "sem"} Nº da Sorte`;
    const value = p => Number.isFinite(p.amount) ? euros(p.amount) : p.note ? "reembolso da aposta" : "valor por apurar";
    const prize = prizes.length ? prizes.map(p => `${p.tier}: ${value(p)}`).join(" · ") : "sem prémio";
    return `A sua aposta: ${hits} ${hits === 1 ? "número" : "números"}, ${extra} → ${prize}`;
  }

  function betBlock(game, bet, open, error) {
    const text = bet ? `${bet.numbers.join(" ")} + ${bet.extras.join(" ")}` : "";
    return `<div class="lot-mine">
        ${bet ? `<p class="lot-outcome">${esc(betOutcome(game, bet))}</p>` : ""}
        <details${open ? " open" : ""}><summary>A minha aposta</summary>
          <form data-game="${game.id}">
            <input name="bet" value="${text}" inputmode="text" autocomplete="off" aria-label="A minha aposta no ${game.name}" placeholder="${game.id === "euromilhoes" ? "11 19 25 43 50 + 2 6" : "2 24 38 40 43 + 12"}">
            <button type="submit">Guardar</button>
            <button type="button" data-clear="${game.id}">Apagar</button>
          </form>
          ${error ? `<p class="lot-late" role="alert">${esc(error)}</p>` : `<small>Fica guardada só neste browser.</small>`}
        </details>
      </div>`;
  }

  function readAny(key) {
    try { return JSON.parse(localStorage.getItem((window.PFX || "") + key) || "null")?.d ?? null; } catch { return null; }
  }

  function prizeRows(game) {
    const prizes = Array.isArray(game.result.prizes) ? game.result.prizes : [];
    const twoColumns = prizes.some(p => Number.isFinite(p.winnersPT));
    const head = `<tr><th scope="col">Acertos</th>${twoColumns ? `<th scope="col">PT</th>` : ""}<th scope="col">${twoColumns ? "Total" : "Vencedores"}</th><th scope="col">Valor</th></tr>`;
    const body = prizes.map(p => `<tr><th scope="row">${esc(p.match)}</th>${twoColumns ? `<td>${int(p.winnersPT)}</td>` : ""}<td>${int(p.winners)}</td><td>${Number.isFinite(p.amount) ? euros(p.amount) : p.note ? "reembolso da aposta" : "—"}</td></tr>`).join("");
    return prizes.length ? `<details class="lot-prizes"><summary>Prémios</summary><table><thead>${head}</thead><tbody>${body}</tbody></table></details>` : "";
  }

  function gameBlock(game, bet, open, error) {
    const r = game.result;
    const hit = (values, n) => values?.includes(n) ? " lot-hit" : "";
    const balls = r.numbers.map(n => `<span class="lot-ball${hit(bet?.numbers, n)}">${int(n)}</span>`).join("");
    const extras = r.extras.map(n => `<span class="lot-ball lot-extra${hit(bet?.extras, n)}">${int(n)}</span>`).join("");
    const label = `${game.name}: números ${r.numbers.join(", ")}; ${r.extras.length > 1 ? game.extraPlural : game.extra} ${r.extras.join(", ")}`;
    const missing = missingDraw(game);
    return `<section class="lot-game lot-${game.id}">
        <div class="lot-head"><h3>${game.name}</h3><span>sorteio ${esc(r.draw)} · ${esc(dateLabel(r))}</span></div>
        ${missing ? `<p class="lot-late">⚠ Falta o sorteio de ${missing}</p>` : ""}
        <div class="lot-key" role="img" aria-label="${esc(label)}">${balls}<span class="lot-plus">+</span>${extras}</div>
        ${Number.isFinite(r.jackpot) ? `<div class="lot-jackpot"><span>Próximo 1.º prémio (previsão)</span><b>${euros(r.jackpot)}</b></div>` : ""}
        ${prizeRows(game)}
        ${betBlock(game, bet, open, error)}
      </section>`;
  }

  /** `editing`: o jogo cuja aposta acabou de ser alterada, para o painel continuar aberto. */
  function render(el, games, editing = {}) {
    const bets = readBets();
    const links = games.map(g => `<a href="${esc(g.result.url || "https://www.jogossantacasa.pt")}" target="_blank" rel="noopener noreferrer">${g.name}</a>`).join(" · ");
    el.innerHTML = `<div class="lot-games">${games.map(g => gameBlock(g, bets[g.id], editing.game === g.id, editing.game === g.id ? editing.error : "")).join("")}</div>
      <div class="src">✦ Santa Casa · ${links} · atualizado na manhã seguinte ao sorteio · confirme os resultados oficiais</div>`;
    el.onsubmit = event => {
      event.preventDefault();
      const game = event.target.dataset.game;
      const { bet, error } = parseBet(game, event.target.elements.bet.value);
      if (bet) writeBet(game, bet);
      render(el, games, { game, error });
    };
    el.onclick = event => {
      const game = event.target.dataset?.clear;
      if (!game) return;
      writeBet(game, null);
      render(el, games, { game });
    };
  }

  async function loadLottery(force = false) {
    const el = document.getElementById("lottery-body");
    if (!el) return;
    let data = force ? null : window.lsGet(CK);
    if (!data) {
      el.innerHTML = window.skeletonGeneric ? window.skeletonGeneric(3) : "";
      try {
        const url = new URL("data/lottery.json", window.location.href).href;
        data = await window.fetchJsonFirstOk(url, { cache: "no-cache" }, 15000, ["direct"], p => !!lotterySummary(p));
        const late = (lotterySummary(data) || []).some(g => missingDraw(g));
        window.lsSet(CK, data, { source: data._meta?.source || "Santa Casa", state: late ? "partial" : "live", observedAt: data._meta?.observedAt, reason: late ? "Falta o resultado de um sorteio" : "" });
      } catch (e) {
        const last = readAny(CK);
        if (!last) {
          el.innerHTML = window.er(e, { context: "Euromilhões e Totoloto", action: "clique em ↺ para tentar novamente" });
          window.notifyNonCriticalError?.("Euromilhões e Totoloto", e, "clique em ↺ para tentar novamente");
          return;
        }
        console.debug?.("Lotaria: a usar a última cópia", e?.message || e);
        data = last;
      }
    }
    const games = lotterySummary(data);
    if (!games) { el.innerHTML = window.er(new Error("Sem resultados"), { context: "Euromilhões e Totoloto" }); return; }
    render(el, games);
    window.refreshCardStatusFromCache?.("lottery", CK);
  }

  window.loadLottery = loadLottery;
  window.lotterySummary = lotterySummary;
  window.expectedLatestDate = expectedLatestDate;
  window.parseBet = parseBet;
  window.betResult = betResult;
})();
