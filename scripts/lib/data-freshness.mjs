/*
 * Idade dos data/*.json e dos valores fixos do código, comparada com a cadência esperada de cada fonte.
 * Usado por scripts/check-data-freshness.mjs (workflow data-freshness.yml).
 */
const DAY = 86400000;

const utc = (y, m, d) => Date.UTC(y, m - 1, d);
const monthEnd = (y, m) => Date.UTC(y, m, 0);

/** AAAA-MM-DD; null se não for uma data. */
function isoDay(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? utc(+m[1], +m[2], +m[3]) : null;
}
/** AAAA-MM; devolve [ano, mês] ou null. */
function isoMonth(v) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(v ?? ""));
  return m && +m[2] >= 1 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
}
/** "Q2 2026" ou "2026-Q3": último dia do trimestre. */
function quarterEnd(v) {
  const s = String(v ?? "");
  const a = /^Q([1-4]) (\d{4})$/.exec(s);
  const b = /^(\d{4})-Q([1-4])$/.exec(s);
  if (!a && !b) return null;
  return monthEnd(+(a ? a[2] : b[1]), 3 * +(a ? a[1] : b[2]));
}

/* [rótulo, ficheiro, limite em dias, leitura da data] */
export const RULES = [
  // Dois sorteios por semana: no máximo 4 dias entre eles.
  ["lottery.json (Euromilhões)", "lottery.json", 5, d => isoDay(d.euromilhoes?.date)],
  ["lottery.json (Totoloto)", "lottery.json", 5, d => isoDay(d.totoloto?.date)],
  // DECO publica às quartas; há semanas sem notícia com o valor, por isso tolera uma em falta.
  ["cabaz.json", "cabaz.json", 17, d => isoDay(d.entries?.at(-1)?.[0])],
  // Dias úteis dos EUA; fim de semana mais um feriado.
  ["treasury.json", "treasury.json", 5, d => isoDay(d.rows?.at(-1)?.[0])],
  // Segunda-feira a que a previsão se refere.
  ["fuel-forecast.json", "fuel-forecast.json", 8, d => isoDay(d.forecast?.week)],
  // O feed muda quase todos os dias úteis.
  ["feed-entries.json", "feed-entries.json", 4, d => (Array.isArray(d) && d.length ? Math.max(...d.map(e => isoDay(e.updated) ?? 0)) || null : null)],
  // O MIBGAS negoceia todos os dias.
  ["mibgas.json", "mibgas.json", 5, d => isoDay(d.latest?.date)],
  // A AGSI publica todos os dias, com um a dois dias de atraso.
  ["gas-storage.json", "gas-storage.json", 5, d => isoDay(d.date)],
  // Boletim do SNIRH: sai no início do mês seguinte.
  ["dams.json", "dams.json", 45, d => { const m = isoMonth(d.period); return m && monthEnd(...m); }],
  // Taxa do mês corrente.
  ["aforro.json", "aforro.json", 40, d => { const m = isoMonth(d.latest?.month); return m && utc(...m, 1); }],
  // INE: cada mês sai cerca de 40 dias depois de acabar.
  ["exports.json", "exports.json", 80, d => { const m = isoMonth(d.period?.to); return m && monthEnd(...m); }],
  // INE, trimestral: sai quase três meses depois do fim do trimestre.
  ["imob.json", "imob.json", 200, d => quarterEnd(d.latest?.period)],
  // INE, trimestral: sai cerca de 45 dias depois do fim do trimestre.
  ["salarios.json", "salarios.json", 150, d => quarterEnd(d.quarters?.at(-1)?.q)],
];

/* Valores escritos no código e sempre visíveis: [rótulo, chave, limite em dias depois do fim do trimestre]. */
export const STATIC_RULES = [
  ["fixo: transações de casas", "transactions", 190],
  ["fixo: preços por região", "regions", 220],
  ["fixo: preços por município", "municipalities", 220],
  ["fixo: tendência IPHab", "trend", 190],
];
/* Entradas de STATIC_REFERENCE_POLICY sem fonte em direto (as restantes só aparecem quando a fonte falha). */
export const STATIC_POLICY_KEYS = ["conflicts", "smn", "transp", "cp", "tax", "press", "cal", "bce-taxas", "calendario-escolar", "erse-tarifas"];

/**
 * @param {{periods?: Record<string, string>, policy?: Record<string, {observedAt: string, maxAgeDays: number}>}} config De src/config.js.
 * @returns Linhas com a mesma forma das de checkFreshness.
 */
export function checkStatic({ periods, policy } = {}, now = Date.now()) {
  const row = (file, ts, limitDays) => {
    if (!ts) return { file, observed: null, limitDays, ageDays: null, late: true, reason: "sem data reconhecível" };
    const ageDays = Math.floor((now - ts) / DAY);
    return { file, observed: new Date(ts).toISOString().slice(0, 10), limitDays, ageDays, late: ageDays > limitDays };
  };
  return [
    ...STATIC_RULES.map(([file, key, limit]) => row(file, quarterEnd(periods?.[key]), limit)),
    ...STATIC_POLICY_KEYS.map(key => row(`fixo: ${key}`, isoDay(policy?.[key]?.observedAt), policy?.[key]?.maxAgeDays ?? 0)),
  ];
}

/**
 * @param {Record<string, *>} files Conteúdo de cada ficheiro, por nome.
 * @param {number} now Timestamp atual.
 */
export function checkFreshness(files, now = Date.now()) {
  return RULES.map(([file, name, limitDays, read]) => {
    const data = files[name];
    const ts = data ? read(data) : null;
    if (!ts) return { file, observed: null, limitDays, ageDays: null, late: true, reason: data ? "sem data reconhecível" : "ficheiro em falta ou inválido" };
    const ageDays = Math.floor((now - ts) / DAY);
    return { file, observed: new Date(ts).toISOString().slice(0, 10), limitDays, ageDays, late: ageDays > limitDays };
  });
}

/** Tabela em Markdown, com os atrasados primeiro. */
export function freshnessTable(results) {
  const rows = [...results].sort((a, b) => Number(b.late) - Number(a.late))
    .map(r => `| ${r.late ? "⚠️" : "✅"} | ${r.file} | ${r.observed ?? r.reason} | ${r.ageDays ?? "—"} | ${r.limitDays} |`);
  return ["| | Ficheiro | Última observação | Idade (dias) | Limite |", "|---|---|---|---|---|", ...rows].join("\n");
}
