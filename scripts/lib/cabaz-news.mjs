/*
 * Lê o valor semanal do cabaz alimentar da DECO PROteste a partir de títulos de notícias (RSS).
 * A DECO publica às quartas-feiras; a Lusa distribui a notícia e vários jornais republicam-na
 * com títulos do tipo "Cabaz alimentar desce 87 cêntimos para 255,86 euros".
 * Um valor só é aceite por consenso: pelo menos 2 fontes com o mesmo valor na mesma semana
 * e nenhum valor concorrente com a mesma frequência. Há semanas em que os títulos só trazem a
 * variação: aí exigem-se ≥2 fontes com a mesma variação, somada à semana anterior conhecida.
 */

const MIN_VALUE = 150;
const MAX_VALUE = 400;
const MAX_WEEKLY_JUMP = 15;

function decodeXml(text) {
  return String(text)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function tag(item, name) {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(item);
  return m ? decodeXml(m[1]).trim() : "";
}

/** Quarta-feira (AAAA-MM-DD, calendário de Lisboa) da semana de publicação: a mais recente ≤ data. */
export function publicationWednesday(date) {
  const lisbon = new Date(new Date(date).toLocaleString("en-US", { timeZone: "Europe/Lisbon" }));
  const back = (lisbon.getDay() - 3 + 7) % 7;
  lisbon.setDate(lisbon.getDate() - back);
  const pad = (n) => String(n).padStart(2, "0");
  return `${lisbon.getFullYear()}-${pad(lisbon.getMonth() + 1)}-${pad(lisbon.getDate())}`;
}

/** Valor em euros com cêntimos num título sobre o cabaz alimentar da DECO, ou null. */
export function valueFromTitle(title) {
  const t = String(title || "");
  if (!/cabaz (alimentar|de bens essenciais)/i.test(t)) return null;
  const direct = directValueFromTitle(t);
  if (direct !== null) return direct;
  if (!/deco/i.test(t) && !/^cabaz alimentar (sobe|desce|volta|aumenta|baixa|recua|cai)/i.test(t)) return null;
  const matches = [...t.matchAll(/(\d{3}),(\d{2})\s*(?:euros|€)/gi)].map((m) => Number(`${m[1]}.${m[2]}`));
  const values = matches.filter((v) => v >= MIN_VALUE && v <= MAX_VALUE);
  return values.length ? values[values.length - 1] : null;
}

/**
 * Valor dito logo a seguir a "cabaz alimentar … sobe para" (ou "fica em", "custa agora"…), mesmo sem nomear a DECO e a meio do
 * título ("Cabaz de Natal recua, mas cabaz alimentar essencial sobe para 255,84 euros").
 * Os cabazes regionais (Madeira, Açores) são outros e ficam de fora.
 */
function directValueFromTitle(title) {
  if (/\b(Madeira|Açores)\b/i.test(stripOutlet(title))) return null;
  const m = /cabaz alimentar(?:\s+(?!cabaz\b)[\p{L}-]+){0,3}?\s+(?:(?:sobe|desce|volta|aumenta|baixa|recua|cai)\s+para|fica(?:-se)?\s+(?:em|nos|pelos)|fixa-se\s+(?:em|nos)|passa\s+a\s+custar|custa\s+agora)\s+(?:os\s+)?(\d{3}),(\d{2})\s*(?:euros|€)/iu.exec(title);
  const value = m ? Number(`${m[1]}.${m[2]}`) : NaN;
  return value >= MIN_VALUE && value <= MAX_VALUE ? value : null;
}

/** Variação semanal anunciada no título, em euros (negativa se desce), ou null. */
export function deltaFromTitle(title) {
  const t = String(title || "");
  const dir = /\b(desce|cai|recua|baixa|diminui)\b/i.test(t) ? -1 : /\b(sobe|aumenta|cresce|agrava)\b/i.test(t) ? 1 : 0;
  if (!dir) return null;
  const cents = /(\d{1,3})\s*c[êe]ntimos/i.exec(t);
  if (cents) return dir * Number(cents[1]) / 100;
  const euros = /(?:sobe|aumenta|cresce|desce|cai|recua|baixa|diminui)\s+(\d{1,2}),(\d{2})\s*(?:euros|€)/i.exec(t);
  return euros ? dir * Number(`${euros[1]}.${euros[2]}`) : null;
}

/**
 * Variação em euros num título sem o valor do cabaz, ou null. O verbo tem de estar ligado a
 * "cabaz alimentar", para não apanhar variações de outros cabazes (ex.: o de Natal).
 */
export function deltaOnlyFromTitle(title) {
  if (valueFromTitle(title) !== null) return null;
  const m = /cabaz alimentar(?:\s+(?!cabaz\b)[\p{L}-]+){0,3}?\s+(sobe|aumenta|cresce|agrava|desce|cai|recua|baixa|diminui)\s+(?:(\d{1,2}),(\d{2})\s*(?:euros|€)|(\d{1,2})\s*c[êe]ntimos)/iu
    .exec(String(title || ""));
  if (!m) return null;
  const dir = /^(desce|cai|recua|baixa|diminui)$/i.test(m[1]) ? -1 : 1;
  return dir * (m[4] ? Number(m[4]) / 100 : Number(`${m[2]}.${m[3]}`));
}

/** Junta vários feeds RSS num só, sem repetir títulos (uma notícia não conta duas vezes). */
export function mergeFeeds(feeds) {
  const items = new Map();
  for (const xml of feeds) {
    for (const m of String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
      const title = tag(m[1], "title");
      if (!items.has(title)) items.set(title, m[0]);
    }
  }
  return `<rss><channel>${[...items.values()].join("")}</channel></rss>`;
}

const outlet = (title) => (/\s[-–]\s+([^-–]+)$/.exec(title)?.[1] || title).trim().toLowerCase();
const stripOutlet = (title) => title.replace(/\s+[-–]\s+[^-–]+$/, "");

function shiftDate(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const same = (a, b) => Math.abs(a - b) < 0.005;

/**
 * Lê as notícias e devolve leituras por semana (quarta-feira de publicação).
 * Um valor é aceite se (a) aparece em ≥2 fontes sem valor concorrente igualmente frequente, ou
 * (b) aparece numa fonte e bate certo com a semana anterior conhecida mais a variação anunciada.
 * (c) sem valor aceite, ≥2 fontes anunciam a mesma variação, sem outra concorrente, e a semana
 * anterior é conhecida. A semana anterior em falta é calculada a partir da variação de uma leitura aceite.
 * @param {string} xml RSS (Google News ou outro).
 * @param {Array<[string, number]>} known Valores já conhecidos [data, valor] (para validar variações).
 * @returns {Array<{date: string, value: number, sources: number, title: string, link: string, how: string}>}
 */
export function parseCabazNews(xml, known = []) {
  const weeks = new Map();
  const changes = new Map();
  for (const m of String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const title = tag(m[1], "title");
    const pub = Date.parse(tag(m[1], "pubDate"));
    const value = valueFromTitle(title);
    if (!Number.isFinite(pub)) continue;
    const week = publicationWednesday(pub);
    if (value === null) {
      const change = deltaOnlyFromTitle(title);
      if (change === null) continue;
      if (!changes.has(week)) changes.set(week, []);
      changes.get(week).push({ delta: change, title, link: tag(m[1], "link") });
      continue;
    }
    if (!weeks.has(week)) weeks.set(week, new Map());
    const byValue = weeks.get(week);
    const entry = byValue.get(value) || { count: 0, title, link: tag(m[1], "link"), deltas: [] };
    entry.count += 1;
    const delta = deltaFromTitle(title);
    if (delta !== null) entry.deltas.push(delta);
    byValue.set(value, entry);
  }
  const values = new Map(known.map(([d, v]) => [d, v]));
  const result = [];
  const accept = (date, value, info) => { values.set(date, value); result.push({ date, value, ...info }); };
  const byValueRules = (date) => {
    const ranked = [...weeks.get(date).entries()].sort((a, b) => b[1].count - a[1].count);
    const [value, best] = ranked[0];
    const tie = ranked[1] && ranked[1][1].count === best.count;
    const delta = best.deltas.find((d) => best.deltas.every((x) => same(x, d))) ?? null;
    const prevDate = shiftDate(date, -7);
    const prev = values.get(prevDate);
    let how = null;
    if (best.count >= 2 && !tie) how = `${best.count} fontes`;
    else if (!tie && delta !== null && prev !== undefined && same(prev + delta, value)) how = "variação confirma semana anterior";
    if (!how) return false;
    if (prev === undefined && delta !== null && best.count >= 2) {
      accept(prevDate, Number((value - delta).toFixed(2)), { sources: best.count, title: `Calculado pela variação de ${date}`, link: best.link, how: "derivado da variação" });
    }
    accept(date, value, { sources: best.count, title: stripOutlet(best.title), link: best.link, how });
    return true;
  };
  const byChangeRule = (date) => {
    const list = changes.get(date);
    const prev = values.get(shiftDate(date, -7));
    if (!list || prev === undefined) return;
    const { delta, title, link } = list[0];
    const announced = [...list.map((c) => c.delta), ...[...(weeks.get(date)?.values() ?? [])].flatMap((e) => e.deltas)];
    const sources = new Set(list.map((c) => outlet(c.title))).size;
    if (sources < 2 || !announced.every((d) => same(d, delta))) return;
    accept(date, Number((prev + delta).toFixed(2)), { sources, title: stripOutlet(title), link, how: `variação de ${sources} fontes sobre semana anterior` });
  };
  for (const date of [...new Set([...weeks.keys(), ...changes.keys()])].sort()) {
    if (!weeks.has(date) || !byValueRules(date)) byChangeRule(date);
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Junta novas leituras às já guardadas (por data) e rejeita saltos semanais implausíveis.
 * @param {Array<[string, number, string, string]>} existing Entradas [data, valor, nota, link].
 * @param {ReturnType<typeof parseCabazNews>} found Leituras novas.
 */
export function mergeCabazEntries(existing, found) {
  const byDate = new Map((existing || []).map((e) => [e[0], e]));
  for (const f of found) {
    const earlier = [...byDate.values()].filter((e) => e[0] < f.date).sort((a, b) => a[0].localeCompare(b[0])).pop();
    if (earlier && Math.abs(f.value - earlier[1]) > MAX_WEEKLY_JUMP) continue;
    byDate.set(f.date, [f.date, f.value, `${f.title} · ${f.how}`, f.link]);
  }
  return [...byDate.values()].sort((a, b) => a[0].localeCompare(b[0]));
}
