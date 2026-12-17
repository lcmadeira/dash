/*
 * Previsão da variação semanal do preço dos combustíveis em Portugal (muda à segunda-feira).
 * Modelo: variação = a·Δ(média da semana anterior) + b·Δ(média da semana antes), em €/L com IVA,
 * sobre os futuros de gasóleo (HO=F) e gasolina (RB=F) convertidos para euros.
 * Coeficientes e acerto: teste semana a semana (só com dados anteriores) contra o Weekly Oil Bulletin
 * da Comissão Europeia, 62 semanas até 14-12-2026. Não prevê mexidas no ISP.
 */
export const FUELS = {
  diesel: { symbol: "HO=F", coef: [0.861, 0.205], backtest: { hit: 49, total: 53 } },
  gasoline95: { symbol: "RB=F", coef: [0.719, 0.143], backtest: { hit: 36, total: 43 } },
};
export const MIN_DAYS = 3;
const LITRES_PER_GALLON = 3.785411784;
const VAT = 1.23;
const DAY = 86400000;

export const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Primeira segunda-feira igual ou posterior a `today`. */
export function targetMonday(today) {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, (8 - weekday) % 7);
}

/** Série diária do Yahoo (/v8/finance/chart) → Map AAAA-MM-DD → fecho. */
export function parseDailySeries(json) {
  const result = json?.chart?.result?.[0];
  const closes = result?.indicators?.quote?.[0]?.close || [];
  return new Map((result?.timestamp || []).flatMap((t, i) =>
    closes[i] > 0 ? [[new Date(t * 1000).toISOString().slice(0, 10), closes[i]]] : []));
}

/** Futuros em USD/galão → €/L com IVA, com o último câmbio conhecido (até 4 dias antes). */
export function toEurLitre(future, eurUsd) {
  const out = new Map();
  for (const [date, close] of future) {
    const rate = [0, 1, 2, 3, 4].map(n => eurUsd.get(addDays(date, -n))).find(Boolean);
    if (rate) out.set(date, close / LITRES_PER_GALLON / rate * VAT);
  }
  return out;
}

/** Média de segunda a sexta, só com dias já fechados (anteriores a `today`). */
function weekMean(series, monday, today) {
  const values = [0, 1, 2, 3, 4].map(n => addDays(monday, n)).filter(d => d < today && series.has(d)).map(d => series.get(d));
  return { days: values.length, mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
}

/** Variação prevista em cêntimos para a segunda-feira `monday`, ou null sem dados suficientes. */
export function predictCents(series, coef, monday, today) {
  const [w1, w2, w3] = [7, 14, 21].map(n => weekMean(series, addDays(monday, -n), today));
  if (w1.days < MIN_DAYS || w2.mean === null || w3.mean === null) return null;
  return { cents: Math.round((coef[0] * (w1.mean - w2.mean) + coef[1] * (w2.mean - w3.mean)) * 1000) / 10, days: w1.days };
}

/** Guarda o primeiro preço nacional visto de terça a sábado em cada semana (o de segunda pode ser o antigo). */
export function recordPrice(observed, today, prices) {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (weekday === 1 || weekday === 0 || !prices) return observed;
  const monday = addDays(today, 1 - weekday);
  if (observed.some(o => o.week === monday)) return observed;
  return [...observed, { week: monday, ...prices }].slice(-27);
}

/** Acerto da direção nas semanas já confirmadas (só conta variações reais de 1 cêntimo ou mais). */
export function liveAccuracy(history, observed, fuel) {
  const price = week => observed.find(o => o.week === week)?.[fuel];
  let hit = 0, total = 0;
  for (const entry of history) {
    const now = price(entry.week), before = price(addDays(entry.week, -7));
    if (!Number.isFinite(now) || !Number.isFinite(before) || !Number.isFinite(entry[fuel])) continue;
    const real = (now - before) * 100;
    if (Math.abs(real) < 1) continue;
    total++;
    if ((real > 0) === (entry[fuel] > 0)) hit++;
  }
  return { hit, total };
}
