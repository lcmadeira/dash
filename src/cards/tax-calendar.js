/* global document, window */
/* Calendário fiscal: prazos do contribuinte, escritos à mão a partir da lei (sem fonte automática).
   MANUTENÇÃO: juntar as datas do ano seguinte a TAX_DEADLINES antes de acabar o último prazo.
   Confirmado a 16-12-2026 no Portal das Finanças (CIRS art. 60.º, 78.º-B e 97.º; CIMI art. 120.º)
   e no Decreto-Lei n.º 161/2026 (novo calendário do IUC, com norma transitória para 2027). */
(() => {
  const AT = "https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/";
  const CIRS = `${AT}codigos_tributarios/cirs_rep/Pages/`;
  const IMI = `${AT}codigos_tributarios/cimi/Pages/cimi120.aspx`;
  const IUC = `${AT}legislacao/diplomas_legislativos/Documents/decreto-lei-161-2026.pdf`;
  const MON = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const DAY = 86400000;

  const TAX_DEADLINES = [
    { date: "2027-02-28", tag: "IRS", title: "Faturas de 2026 no e-Fatura", detail: "Contam as comunicadas até ao fim de fevereiro. Calha a um domingo: trate antes.", url: `${CIRS}irs78b.aspx` },
    { date: "2027-03-15", tag: "IRS", title: "Consultar as deduções apuradas", detail: "As Finanças mostram os valores no Portal até este dia.", url: `${CIRS}irs78b.aspx` },
    { date: "2027-03-31", tag: "IRS", title: "Reclamar das deduções", detail: "Reclamação dos valores apurados pelas Finanças.", url: `${CIRS}irs78b.aspx` },
    { date: "2027-05-31", tag: "IMI", title: "IMI: 1.ª prestação ou pagamento único", detail: "Até 100 € paga-se tudo agora.", url: IMI },
    { from: "2027-04-01", date: "2027-06-30", tag: "IRS", title: "Entregar a declaração de IRS", detail: "Rendimentos de 2026, só pela internet.", url: `${CIRS}irs60.aspx` },
    { date: "2027-07-31", tag: "IUC", title: "IUC acima de 500 €: 1.ª prestação", detail: "Novo calendário (ano de transição). Calha a um sábado.", url: IUC },
    { date: "2027-08-31", tag: "IMI", title: "IMI acima de 500 €: 2.ª prestação", detail: "Só para quem paga em três prestações.", url: IMI },
    { date: "2027-08-31", tag: "IRS", title: "Pagar o IRS", detail: "Declaração entregue no prazo.", url: `${CIRS}irs97.aspx` },
    { date: "2027-10-31", tag: "IUC", title: "IUC: pagamento único ou 2.ª prestação", detail: "Até 500 € paga-se tudo em outubro, já não no mês da matrícula. Calha a um domingo.", url: IUC },
    { date: "2027-11-30", tag: "IMI", title: "IMI: última prestação", detail: "Para montantes acima de 100 €.", url: IMI },
  ];

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const utc = ymd => Date.parse(`${ymd}T00:00:00Z`);
  const label = ymd => { const [y, m, d] = ymd.split("-").map(Number); return `${d} ${MON[m - 1]} ${y}`; };

  /** Prazos ainda por cumprir a partir de `today` (AAAA-MM-DD), do mais próximo para o mais distante. */
  function upcomingDeadlines(today, list = TAX_DEADLINES) {
    return list.filter(d => d.date >= today)
      .map(d => ({ ...d, open: !!d.from && d.from <= today, days: Math.round((utc(d.date) - utc(today)) / DAY) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  const countdown = d => d.days === 0 ? "termina hoje" : d.days === 1 ? "termina amanhã" : `${d.open ? "a decorrer, faltam" : "faltam"} ${d.days} dias`;

  function render(el, today) {
    const list = upcomingDeadlines(today);
    if (!list.length) {
      el.innerHTML = `<div class="tax-note">Calendário de ${Number(today.slice(0, 4)) + (today.slice(5) > "11-30" ? 1 : 0)} por publicar. Consulte o <a href="https://info.portaldasfinancas.gov.pt/" target="_blank" rel="noopener noreferrer">Portal das Finanças</a>.</div>`;
      return;
    }
    const [next, ...rest] = list;
    const link = d => `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.title)}</a>`;
    const when = d => d.from ? `${label(d.from)} – ${label(d.date)}` : label(d.date);
    el.innerHTML = `
      <div class="tax-next"><span class="tax-tag">${esc(next.tag)}</span><div><b>${link(next)}</b>
        <div class="tax-when">${when(next)} · ${countdown(next)}</div><small>${esc(next.detail)}</small></div></div>
      <ul class="tax-list">${rest.map(d => `<li><span class="tax-tag">${esc(d.tag)}</span><div>${link(d)}<small>${esc(d.detail)}</small></div><time datetime="${d.date}">${when(d)}</time></li>`).join("")}</ul>
      <div class="src">✦ Portal das Finanças e DL 161/2026 · confirmado em dez 2026 · prazos gerais, confirme a sua situação</div>`;
  }

  async function loadTaxCalendar() {
    const el = document.getElementById("tax-body");
    if (!el) return;
    render(el, new Date().toLocaleDateString("sv-SE"));
    // Só valores fixos: o selo vem de STATIC_REFERENCE_POLICY (config.js).
    window.refreshCardStatusFromCache?.("tax", null);
    window.renderPortugalBriefing?.();
  }

  window.loadTaxCalendar = loadTaxCalendar;
  window.upcomingDeadlines = upcomingDeadlines;
  window.TAX_DEADLINES = TAX_DEADLINES;
})();
