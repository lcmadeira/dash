/*
 * Gera o calendário (iCalendar, RFC 5545) e o feed (Atom) do painel. Funções puras e determinísticas:
 * as mesmas entradas dão sempre o mesmo texto, para o cron não criar commits sem mudanças.
 */
export const SITE = "https://lcmadeira.github.io/dash/";

const nextDay = date => new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
const compact = date => date.replace(/-/g, "");
const icsText = value => String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const slug = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** Dobra linhas a 75 octetos, sem partir caracteres. */
export function foldLine(line) {
  const out = [];
  let current = "", size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > 75) { out.push(current); current = " "; size = 1; }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join("\r\n");
}

/** @param {Array<{date: string, title: string, detail?: string, url?: string, alarmDays?: number}>} events */
export function buildIcs(events) {
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//lcmadeira//Portugal hoje//PT", "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Portugal hoje", "REFRESH-INTERVAL;VALUE=DURATION:P1D"];
  for (const e of sorted) {
    lines.push("BEGIN:VEVENT", `UID:${e.date}-${slug(e.title)}@lcmadeira.github.io`, `DTSTAMP:${compact(e.date)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`, `SUMMARY:${icsText(e.title)}`, "TRANSP:TRANSPARENT");
    const description = [e.detail, e.url].filter(Boolean).join("\n");
    if (description) lines.push(`DESCRIPTION:${icsText(description)}`);
    if (e.alarmDays) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(e.title)}`, `TRIGGER:-P${e.alarmDays}D`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

/** Junta as novidades ao histórico: a data de uma entrada só muda quando o texto muda. */
export function mergeEntries(previous, current, today) {
  const byId = new Map(previous.map(e => [e.id, e]));
  for (const item of current) {
    const old = byId.get(item.id);
    if (!old || old.title !== item.title || old.summary !== item.summary) byId.set(item.id, { ...item, updated: today });
  }
  const newest = (a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id);
  const live = new Set(current.map(item => item.id));
  const all = [...byId.values()];
  const history = all.filter(e => !live.has(e.id)).sort(newest).slice(0, Math.max(0, 40 - live.size));
  return [...all.filter(e => live.has(e.id)), ...history].sort(newest);
}

const xml = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

export function buildAtom(entries) {
  const stamp = date => `${date}T00:00:00Z`;
  const items = entries.map(e => `  <entry>
    <id>${SITE}#${xml(e.id)}</id>
    <title>${xml(e.title)}</title>
    <updated>${stamp(e.updated)}</updated>
    <link href="${SITE}${xml(e.anchor)}"/>
    <summary>${xml(e.summary)}</summary>${e.image ? `\n    <link rel="enclosure" type="image/png" href="${SITE}${xml(e.image)}"/>` : ""}
  </entry>`).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="pt-PT">
  <id>${SITE}</id>
  <title>Portugal hoje · o que mudou</title>
  <updated>${stamp(entries[0]?.updated || "2026-01-01")}</updated>
  <author><name>Portugal hoje</name></author>
  <link href="${SITE}"/>
  <link rel="self" href="${SITE}data/feed.xml"/>
${items}
</feed>
`;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthLabel = period => `${MONTHS[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`;
const num = (value, digits) => value.toFixed(digits).replace(".", ",");
const thousands = value => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, " ");
const percent = value => `${value >= 0 ? "+" : ""}${num(value, 1)} %`;
const dayLabel = date => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const WEEKDAYS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

/** O que vem primeiro a partir de `today`: um feriado ou um prazo fiscal (no mesmo dia, o prazo). */
export function nextAgenda(deadlines, holidays, today) {
  const events = [
    ...deadlines.map(d => ({ date: d.date, kind: "Prazo", title: d.title, anchor: "#card-tax", summary: `${d.tag}. ${d.detail}` })),
    ...holidays.map(h => ({ date: h.date, kind: "Feriado", title: h.localName, anchor: "#card-hol",
      summary: `${WEEKDAYS[new Date(`${h.date}T12:00:00Z`).getUTCDay()]}.` })),
  ].filter(e => e.date >= today);
  return events.sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}
const change = cents => Math.abs(cents) < 0.5 ? "sem mexida relevante" : `${cents > 0 ? "sobe" : "desce"} cerca de ${Math.max(1, Math.round(Math.abs(cents)))} cênt.`;

/** Novidades a partir dos dados disponíveis; uma fonte em falta não dá entrada. */
export function newsItems({ cabaz, euribor, dams, inflation, aforro, forecast, electricity, lottery, imob, wages, agenda }) {
  const items = [];
  const [before, last] = (cabaz?.entries || []).slice(-2);
  if (before && last) {
    const diff = last[1] - before[1];
    items.push({ id: `cabaz-${last[0]}`, anchor: "#card-cabaz", title: `Cabaz alimentar: ${num(last[1], 2)} €`,
      summary: `${diff >= 0 ? "Mais" : "Menos"} ${num(Math.abs(diff), 2)} € do que na semana anterior (DECO PROteste).` });
  }
  const six = euribor?.series?.["6M"]?.at(-1);
  if (six) {
    items.push({ id: `euribor-${six.period}`, anchor: "#card-euribor", title: `Euribor 6 meses: ${num(six.value, 3)} %`, summary: `Média de ${monthLabel(six.period)} (BCE).` });
  }
  if (Number.isFinite(dams?.totalVal)) {
    items.push({ id: `barragens-${dams.period}`, anchor: "#card-dams", title: `Barragens: ${dams.totalVal} % de armazenamento`,
      summary: `Boletim de ${monthLabel(dams.period)}; a média é ${num(dams.totalAvg, 1)} % (SNIRH).` });
  }
  if (inflation) {
    items.push({ id: `inflacao-${inflation.period}`, anchor: "#card-inf", title: `Inflação em Portugal: ${num(inflation.value, 1)} %`, summary: `Variação homóloga de ${monthLabel(inflation.period)} (IHPC, Eurostat).` });
  }
  if (aforro?.latest) {
    items.push({ id: `aforro-${aforro.latest.month}`, anchor: "#card-aforro", title: `Certificados de Aforro: ${num(aforro.latest.rate, 3)} %`, summary: `Taxa base de ${monthLabel(aforro.latest.month)} (IGCP).` });
  }
  const f = forecast?.forecast;
  if (f) {
    items.push({ id: `combustiveis-${f.week}`, anchor: "#card-fuel", title: `Combustíveis a ${Number(f.week.slice(8))} ${MONTHS[Number(f.week.slice(5, 7)) - 1]}: gasóleo ${change(f.diesel)}`,
      summary: `Estimativa própria: gasóleo ${change(f.diesel)}; gasolina 95 ${change(f.gasoline95)}`.replace(/\.?$/, ".") });
  }
  const block = electricity?.block;
  if (block) {
    items.push({ id: `eletricidade-${electricity.date}`, anchor: "#card-elec", title: `Eletricidade a ${dayLabel(electricity.date)}: mais barata das ${block.from} às ${block.to}`,
      summary: `Preço grossista (OMIE): ${num(block.price / 1000, 3)} €/kWh, contra ${num(block.dayMean / 1000, 3)} de média do dia. Só conta em tarifas indexadas.` });
  }
  const euro = lottery?.euromilhoes;
  if (Number.isFinite(euro?.jackpot)) {
    items.push({ id: `euromilhoes-${euro.date}`, anchor: "#card-lottery", title: `Euromilhões: ${num(euro.jackpot / 1e6, 0)} milhões € no próximo sorteio`,
      summary: `Previsão do 1.º prémio. Chave de ${dayLabel(euro.date)}: ${euro.numbers.join(" ")} + ${euro.extras.join(" ")} (Santa Casa).` });
  }
  const house = imob?.latest;
  if (house) {
    items.push({ id: `casas-${house.period.replace(" ", "-")}`, anchor: "#card-imob", title: `Preço das casas: ${thousands(house.price)} €/m²`,
      summary: `${house.periodFull}: ${percent(house.chgYoY)} num ano, valor mediano das vendas (INE).` });
  }
  const pay = wages?.latest;
  if (pay) {
    const [year, quarter] = pay.q.split("-Q");
    items.push({ id: `salario-${pay.q}`, anchor: "#card-jobs", title: `Salário médio: ${thousands(pay.total)} €`,
      summary: `Remuneração bruta mensal no ${quarter}.º trimestre de ${year}: ${percent(pay.yoy)} num ano (INE).` });
  }
  if (agenda) {
    items.push({ id: `agenda-${agenda.date}`, anchor: agenda.anchor, title: `${agenda.kind} a ${dayLabel(agenda.date)}: ${agenda.title}`, summary: agenda.summary });
  }
  return items;
}
