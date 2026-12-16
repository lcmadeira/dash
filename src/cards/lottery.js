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

  /** Os jogos com resultado utilizável, pela ordem do card. */
  function lotterySummary(data) {
    const games = GAMES.map(g => ({ ...g, result: data?.[g.id] }))
      .filter(g => Array.isArray(g.result?.numbers) && g.result.numbers.length && Array.isArray(g.result?.extras));
    return games.length ? games : null;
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

  function gameBlock(game) {
    const r = game.result;
    const balls = r.numbers.map(n => `<span class="lot-ball">${int(n)}</span>`).join("");
    const extras = r.extras.map(n => `<span class="lot-ball lot-extra">${int(n)}</span>`).join("");
    const label = `${game.name}: números ${r.numbers.join(", ")}; ${r.extras.length > 1 ? game.extraPlural : game.extra} ${r.extras.join(", ")}`;
    return `<section class="lot-game lot-${game.id}">
        <div class="lot-head"><h3>${game.name}</h3><span>sorteio ${esc(r.draw)} · ${esc(dateLabel(r))}</span></div>
        <div class="lot-key" role="img" aria-label="${esc(label)}">${balls}<span class="lot-plus">+</span>${extras}</div>
        ${Number.isFinite(r.jackpot) ? `<div class="lot-jackpot"><span>Próximo 1.º prémio (previsão)</span><b>${euros(r.jackpot)}</b></div>` : ""}
        ${prizeRows(game)}
      </section>`;
  }

  function render(el, games) {
    const links = games.map(g => `<a href="${esc(g.result.url || "https://www.jogossantacasa.pt")}" target="_blank" rel="noopener noreferrer">${g.name}</a>`).join(" · ");
    el.innerHTML = `<div class="lot-games">${games.map(gameBlock).join("")}</div>
      <div class="src">✦ Santa Casa · ${links} · atualizado na manhã seguinte ao sorteio · confirme os resultados oficiais</div>`;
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
        window.lsSet(CK, data, { source: data._meta?.source || "Santa Casa", state: "live", observedAt: data._meta?.observedAt });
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
})();
