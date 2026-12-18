/*
 * Funções puras de scripts/update-fallbacks.mjs: geram os valores de reserva da Euribor e do IHPC
 * e reescrevem só os blocos marcados em src/config.js (`// <auto:nome>` … `// </auto:nome>`).
 */
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const TERMS = ["1M", "3M", "6M", "12M"];
const HIST_ROWS = 8;
const INFLATION_ROWS = 6;

/** Troca o conteúdo entre os marcadores `name`; falha se faltarem ou aparecerem mais de uma vez. */
export function replaceAutoBlock(src, name, body) {
  const open = `// <auto:${name}>\n`;
  const close = `  // </auto:${name}>`;
  const start = src.indexOf(open);
  const end = src.indexOf(close);
  if (start < 0 || end < start || src.indexOf(open, start + 1) >= 0) throw new Error(`Marcadores auto:${name} em falta ou repetidos em src/config.js`);
  return `${src.slice(0, start + open.length)}${body}${src.slice(end)}`;
}

/** "2026-11" → { m: 11, y: 2026 } */
function parsePeriod(period) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(period));
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) throw new Error(`Período inválido: ${period}`);
  return { y: Number(match[1]), m: Number(match[2]) };
}

/** Último dia do mês de um período AAAA-MM, em AAAA-MM-DD. */
export function lastDayOfPeriod(period) {
  const { y, m } = parsePeriod(period);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * `series` é a resposta de /v1/euribor: { "1M": [{ period, value }], … }.
 * Usa só os meses em que existem os quatro prazos; precisa de pelo menos dois.
 */
export function euriborParts(series) {
  const byTerm = {};
  for (const term of TERMS) {
    const rows = series?.[term];
    if (!Array.isArray(rows) || !rows.length) throw new Error(`Prazo ${term} em falta na série da Euribor`);
    byTerm[term] = new Map(rows.filter(r => Number.isFinite(r?.value)).map(r => [r.period, r.value]));
  }
  const periods = [...byTerm["1M"].keys()].filter(p => TERMS.every(t => byTerm[t].has(p))).sort().reverse();
  if (periods.length < 2) throw new Error("Menos de dois meses completos na série da Euribor");
  const [latest, previous] = periods;
  const { y, m } = parsePeriod(latest);
  const hist = periods.slice(0, HIST_ROWS).map(p => {
    const { y: hy, m: hm } = parsePeriod(p);
    return [`${MESES[hm - 1]} ${String(hy).slice(2)}`, ...["3M", "6M", "12M"].map(t => round3(byTerm[t].get(p)))];
  });
  return {
    latestPeriod: latest,
    updated: `${MESES[m - 1]} ${y}`,
    rates: Object.fromEntries(TERMS.map(t => [t, { val: round3(byTerm[t].get(latest)), prev: round3(byTerm[t].get(previous)) }])),
    hist,
  };
}

const round3 = n => Number(n.toFixed(3));
const fix3 = n => n.toFixed(3);

export function applyEuribor(src, parts) {
  let out = replaceAutoBlock(src, "euribor-updated", `  updated: "${parts.updated}",\n`);
  const histLines = [];
  for (let i = 0; i < parts.hist.length; i += 2) {
    const pair = parts.hist.slice(i, i + 2).map(([label, a, b, c]) => `["${label}", ${fix3(a)}, ${fix3(b)}, ${fix3(c)}]`);
    histLines.push(`    ${pair.join(", ")},\n`);
  }
  out = replaceAutoBlock(out, "euribor-hist", histLines.join(""));
  for (const term of TERMS) {
    const re = new RegExp(`(\\{ term: "${term}",[^\\n]*?val: )[\\d.]+(, prev: )[\\d.]+`);
    if (!re.test(out)) throw new Error(`Linha do prazo ${term} não encontrada em EURIBOR_FALLBACK.rates`);
    out = out.replace(re, `$1${fix3(parts.rates[term].val)}$2${fix3(parts.rates[term].prev)}`);
  }
  return out;
}

/** `rows`: saída de parseEurostatInflation (do mais recente para o mais antigo, { m: "Nov 2026", pt, eu }). */
export function applyInflation(src, rows) {
  if (!Array.isArray(rows) || rows.length < 3) throw new Error("Menos de três meses de IHPC");
  const lines = rows.slice(0, INFLATION_ROWS).map(r => {
    if (!/^[A-Z][a-z]{2} \d{4}$/.test(r.m) || !Number.isFinite(r.pt) || !Number.isFinite(r.eu)) throw new Error(`Linha de IHPC inválida: ${JSON.stringify(r)}`);
    return `  {m:"${r.m}",pt:${r.pt.toFixed(1)},eu:${r.eu.toFixed(1)}},\n`;
  });
  return replaceAutoBlock(src, "inflation", lines.join(""));
}

/** Reescreve `observedAt` de `euribor` e `inf` em STATIC_REFERENCE_POLICY. */
export function applyObserved(src, { euribor, inf }) {
  let out = src;
  for (const [key, date] of [["euribor", euribor], ["inf", inf]]) {
    const re = new RegExp(`(\\n  ${key}: \\{[^\\n]*?observedAt: ")\\d{4}-\\d{2}-\\d{2}(")`);
    if (!re.test(out)) throw new Error(`STATIC_REFERENCE_POLICY.${key}.observedAt não encontrado`);
    out = out.replace(re, `$1${date}$2`);
  }
  return out;
}

/** Último mês de uma etiqueta "Nov 2026" → "2026-11". */
export function periodFromLabel(label) {
  const match = /^([A-Z][a-z]{2}) (\d{4})$/.exec(label);
  const month = match ? MESES.indexOf(match[1]) : -1;
  if (month < 0) throw new Error(`Etiqueta de mês inválida: ${label}`);
  return `${match[2]}-${String(month + 1).padStart(2, "0")}`;
}
