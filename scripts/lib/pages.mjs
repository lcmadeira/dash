/*
 * Páginas estáticas por tema, com os números no próprio HTML (para pesquisa e pré-visualização de links).
 * Só funções puras: a saída depende dos dados, nunca da hora de quem corre.
 */
export const SITE = "https://lcmadeira.github.io/dash/";
const BEACON = "feb824df5867472daf1f4d33da525597";
export const PAGES = [
  { slug: "combustiveis", nav: "Combustíveis" },
  { slug: "luz", nav: "Eletricidade" },
  { slug: "euribor", nav: "Euribor" },
  { slug: "feriados", nav: "Feriados" },
];

export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nf = (value, digits) => value.toLocaleString("pt-PT", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const utc = date => new Date(`${date}T00:00:00Z`);
export const longDate = (date, options = { day: "numeric", month: "long", year: "numeric" }) =>
  utc(date).toLocaleDateString("pt-PT", { timeZone: "UTC", ...options });
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${
  rows.map(row => `<tr>${row.map((cell, i) => i ? `<td>${esc(cell)}</td>` : `<th scope="row">${esc(cell)}</th>`).join("")}</tr>`).join("")}</tbody></table>`;

const CSS = `:root{color-scheme:dark light}body{margin:0 auto;max-width:720px;padding:20px 16px 40px;background:#0C0E13;color:#E7EAF0;font:16px/1.55 Inter,system-ui,sans-serif}
a{color:#6EA8FE}h1{font-size:1.5rem;line-height:1.25;margin:18px 0 8px}h2{font-size:1.05rem;margin:26px 0 8px}
nav{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.88rem}.lead{font-size:1.1rem}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #232834}
thead th{color:#9AA3B2;font-size:.8rem;font-weight:600}tbody th{font-weight:500}.note,footer{color:#9AA3B2;font-size:.85rem}
.cta{display:inline-block;margin:18px 0;padding:10px 16px;border:1px solid #6EA8FE;border-radius:8px;text-decoration:none}
@media (prefers-color-scheme:light){body{background:#F4F6FA;color:#161A22}a{color:#1D5FCF}th,td{border-bottom-color:#DDE2EA}thead th,.note,footer{color:#5D6678}}`;

function layout({ slug, title, description, heading, body, source, dataDate, card }) {
  const url = `${SITE}${slug}/`;
  return `<!DOCTYPE html>
<html lang="pt-PT">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"/>
<link rel="canonical" href="${url}"/>
<link rel="icon" type="image/svg+xml" href="../pwa-icon.svg"/>
<meta name="theme-color" content="#0C0E13"/>
<meta property="og:type" content="website"/>
<meta property="og:locale" content="pt_PT"/>
<meta property="og:site_name" content="Portugal hoje"/>
<meta property="og:url" content="${url}"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(description)}"/>
<meta property="og:image" content="${SITE}og.png?v=2"/>
<meta name="twitter:card" content="summary_large_image"/>
${dataDate ? `<meta name="data-date" content="${esc(dataDate)}"/>\n` : ""}<style>${CSS}</style>
</head>
<body>
<nav aria-label="Páginas"><a href="../">Portugal hoje</a>${PAGES.map(p =>
    p.slug === slug ? `<span aria-current="page">${p.nav}</span>` : `<a href="../${p.slug}/">${p.nav}</a>`).join("")}</nav>
<main>
<h1>${esc(heading)}</h1>
${body}
<a class="cta" href="../${card}">Ver o painel completo, com gráficos e alertas →</a>
</main>
<footer><p>Fonte: ${esc(source)}. Valores indicativos; confirme na fonte oficial antes de decidir.</p></footer>
<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${BEACON}"}'></script>
</body>
</html>
`;
}

const FUELS = [["diesel", "Gasóleo simples"], ["gasoline_95", "Gasolina 95"], ["gasoline_98", "Gasolina 98"], ["gpl_auto", "GPL Auto"]];

/** `rows`: resposta de /v1/fuel/prices. Sem gasóleo e gasolina 95 não há página. */
export function fuelPage(rows, forecast) {
  const bySlug = Object.fromEntries((rows || []).map(r => [r.fuel_slug, r]));
  const { diesel, gasoline_95: petrol } = bySlug;
  const date = String(diesel?.updated_at || "").slice(0, 10);
  if (!diesel?.avg_price_eur || !petrol?.avg_price_eur || !date) return null;
  const price = r => `${nf(r.avg_price_eur, 3)} €/L`;
  const next = forecast?.forecast;
  const move = c => Math.abs(c) < 0.5 ? "ficar na mesma" : `${c > 0 ? "subir" : "descer"} cerca de ${nf(Math.abs(c), 0)} cênt.`;
  const outlook = next?.week >= date ? `<h2>Previsão para ${longDate(next.week, { weekday: "long", day: "numeric", month: "long" })}</h2>
<p>O gasóleo deve ${move(next.diesel)} e a gasolina 95 ${move(next.gasoline95)} por litro.</p>
<p class="note">Estimativa própria a partir dos mercados internacionais; não prevê mexidas no imposto (ISP).</p>` : "";
  return layout({
    slug: "combustiveis", card: "#card-fuel", dataDate: date,
    title: "Preço do gasóleo e da gasolina hoje em Portugal",
    description: `Gasóleo ${price(diesel)} e gasolina 95 ${price(petrol)} em média em Portugal, a ${longDate(date)}.`,
    heading: "Preço do gasóleo e da gasolina em Portugal",
    source: "DGEG, via API Aberta",
    body: `<p class="lead">A ${longDate(date)}, o gasóleo simples custa em média <strong>${price(diesel)}</strong> e a gasolina 95 <strong>${price(petrol)}</strong>.</p>
${table(["Combustível", "Média nacional", "Mais barato"], FUELS.filter(([slug]) => bySlug[slug]?.avg_price_eur)
      .map(([slug, name]) => [name, price(bySlug[slug]), bySlug[slug].min_price_eur ? `${nf(bySlug[slug].min_price_eur, 3)} €/L` : "—"]))}
${outlook}`,
  });
}

/** `block`: resultado de cheapestBlock (ahead.js), já em hora de Lisboa. */
export function electricityPage(date, periods, block) {
  if (!date || !block) return null;
  const perHour = periods.length >= 90 ? 4 : 1;
  const hours = [];
  for (let i = 0; i + perHour <= periods.length; i += perHour) {
    const minutes = (i * (60 / perHour) - 60 + 1440) % 1440; // o OMIE publica em hora de Madrid
    const mean = periods.slice(i, i + perHour).reduce((sum, p) => sum + p.priceMwh, 0) / perHour;
    hours.push([`${String(Math.floor(minutes / 60)).padStart(2, "0")}:00${i === 0 ? " (véspera)" : ""}`, `${nf(mean / 1000, 3)} €/kWh`]);
  }
  const window = `das ${block.from} às ${block.to}`;
  return layout({
    slug: "luz", card: "#card-elec", dataDate: date,
    title: "Eletricidade: as horas mais baratas em Portugal",
    description: `A ${longDate(date)}, a eletricidade é mais barata ${window} (preço grossista OMIE).`,
    heading: "As horas mais baratas de eletricidade",
    source: "OMIE, mercado diário, zona portuguesa",
    body: `<p class="lead">A ${longDate(date)}, as 3 horas seguidas mais baratas são <strong>${window}</strong>: ${nf(block.price / 1000, 3)} €/kWh, contra ${nf(block.dayMean / 1000, 3)} €/kWh de média do dia.</p>
<p class="note">É o preço grossista, sem redes, impostos nem a margem do comercializador. Só mexe na fatura de quem tem tarifa indexada ao mercado. Hora de Lisboa.</p>
${table(["Hora", "Preço"], hours)}`,
  });
}

/** `payment(capital, taxa anual, meses)`: monthlyPayment de profile.js. */
export function euriborPage(series, payment) {
  const rows = [["3M", "3 meses"], ["6M", "6 meses"], ["12M", "12 meses"]].map(([key, name]) => {
    const list = series?.[key] || [];
    const last = list.at(-1), before = list.at(-2);
    return last && { key, name, last, change: before ? last.value - before.value : null };
  }).filter(Boolean);
  const main = rows.find(r => r.key === "6M");
  if (!main) return null;
  const month = longDate(`${main.last.period}-01`, { month: "long", year: "numeric" });
  const pct = v => `${nf(v, 3)} %`;
  return layout({
    slug: "euribor", card: "#card-euribor", dataDate: main.last.period,
    title: "Euribor hoje a 3, 6 e 12 meses",
    description: `Euribor a 6 meses: ${pct(main.last.value)} em média em ${month}. Valores a 3, 6 e 12 meses.`,
    heading: "Euribor a 3, 6 e 12 meses",
    source: "Banco Central Europeu, médias mensais",
    body: `<p class="lead">A Euribor a 6 meses foi em média <strong>${pct(main.last.value)}</strong> em ${month}, o último mês fechado.</p>
${table(["Prazo", "Média mensal", "Face ao mês anterior"], rows.map(r => [r.name, pct(r.last.value),
      r.change === null ? "—" : `${r.change > 0 ? "+" : r.change < 0 ? "−" : ""}${nf(Math.abs(r.change), 3)} pp`]))}
<h2>Exemplo de prestação</h2>
<p>100 000 € a 30 anos, Euribor a 6 meses mais spread de 1 %: cerca de <strong>${nf(payment(100000, main.last.value + 1, 360), 0)} € por mês</strong>.</p>
<p class="note">Estimativa sem seguros nem comissões. No painel, «O meu perfil» faz a conta com os seus valores, que ficam só no seu browser.</p>`,
  });
}

/** `holidays`: feriados nacionais deste ano e do próximo, por ordem. `today` só serve para escolher o próximo. */
export function holidaysPage(holidays, today) {
  const next = holidays.find(h => h.date >= today);
  if (!next) return null;
  const year = Number(today.slice(0, 4));
  const list = y => holidays.filter(h => h.date.startsWith(`${y}-`));
  const section = (y, items) => items.length ? `<h2>Feriados de ${y}</h2>
${table(["Data", "Dia da semana", "Feriado"], items.map(h => [longDate(h.date, { day: "numeric", month: "long" }), longDate(h.date, { weekday: "long" }), h.localName]))}` : "";
  const when = longDate(next.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return layout({
    slug: "feriados", card: "#card-hol",
    title: `Próximo feriado e feriados de ${year + 1} em Portugal`,
    description: `O próximo feriado nacional é ${next.localName}, ${when}. Lista completa de ${year + 1}.`,
    heading: "Próximo feriado em Portugal",
    source: "date.nager.at, feriados nacionais (sem os municipais nem o Carnaval)",
    body: `<p class="lead">O próximo feriado nacional é <strong>${esc(next.localName)}</strong>, ${when}.</p>
${section(year, list(year).filter(h => h.date >= today))}
${section(year + 1, list(year + 1))}`,
  });
}

/** `pages`: [{ path, date }]; sem data, sem `lastmod`. */
export function buildSitemap(pages) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(p => `  <url><loc>${SITE}${p.path}</loc>${p.date ? `<lastmod>${p.date}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
}
