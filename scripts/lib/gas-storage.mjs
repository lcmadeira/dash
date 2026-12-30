/*
 * Reservas de gás na UE, pela API AGSI+ da GIE (https://agsi.gie.eu). Cada entrada traz o dia do gás
 * (gasDayStart) e a percentagem de enchimento (full), em texto.
 */

export const COUNTRIES = ["DE", "IT", "FR", "NL", "ES", "AT", "PL"];

const MAX_RETRY_AFTER_MS = 60000;

/** Motivo da falha e se vale a pena repetir (timeout ou rede). */
function describeFailure(error) {
  if (error?.name === "TimeoutError") return { reason: "timeout", transient: true };
  const code = error?.cause?.code;
  if (code) return { reason: `rede (${code})`, transient: true };
  return { reason: error?.message ?? String(error), transient: false };
}

/**
 * Cliente da AGSI: repete HTTP 429/5xx, timeouts e falhas de rede, com espera crescente.
 * A chave segue só no cabeçalho e nunca aparece nas mensagens.
 * @returns {(query: string) => Promise<*>}
 */
export function agsiClient(key, {
  fetchImpl = fetch, timeoutMs = 20000, delaysMs = [5000, 15000, 30000], retryBudgetMs = 180000,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now, log = console.warn,
} = {}) {
  const startedAt = now();

  const once = async query => {
    try {
      const res = await fetchImpl(`https://agsi.gie.eu/api?${query}`, { headers: { "x-key": key }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        return {
          reason: `HTTP ${res.status}`,
          transient: res.status === 429 || res.status >= 500,
          retryAfterMs: Math.min((Number(res.headers.get("retry-after")) || 0) * 1000, MAX_RETRY_AFTER_MS),
        };
      }
      const body = await res.json();
      return body?.error ? { reason: String(body.error), transient: false } : { body };
    } catch (error) {
      return describeFailure(error);
    }
  };

  return async query => {
    for (let attempt = 0; ; attempt++) {
      const result = await once(query);
      if ("body" in result) return result.body;
      const message = `AGSI ${query}: ${result.reason}`.replaceAll(key, "***");
      const delay = Math.max(delaysMs[attempt] ?? 0, result.retryAfterMs ?? 0);
      if (!result.transient || attempt >= delaysMs.length || now() - startedAt + delay > retryBudgetMs) {
        throw new Error(`${message} (tentativas: ${attempt + 1})`);
      }
      log(`${message}; nova tentativa em ${delay / 1000} s.`);
      await sleep(delay);
    }
  };
}

/** A entrada mais recente com percentagem válida; {date, full} ou null. */
export function latestEntry(response) {
  return validEntries(response).at(-1) ?? null;
}

/** As entradas com percentagem válida, da mais antiga para a mais recente. */
export function validEntries(response) {
  const rows = Array.isArray(response?.data) ? response.data : [];
  return rows
    .map(r => ({ date: String(r?.gasDayStart ?? ""), full: Number.parseFloat(r?.full) }))
    .filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.full >= 0 && r.full <= 105)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Dias da série da UE guardados para a tendência no card. */
const HISTORY_DAYS = 90;

/** O mesmo dia um ano antes (29 de fevereiro passa a 28). */
export function yearBefore(date) {
  const [y, m, d] = date.split("-");
  return `${y - 1}-${m}-${m === "02" && d === "29" ? "28" : d}`;
}

/**
 * @param {(query: string) => Promise<*>} get Pede /api?<query> e devolve o JSON.
 * @returns {{date: string, eu: object, countries: object[]}} Falha se faltar a UE ou algum país.
 */
export async function collectStorage(get) {
  const read = async (selector, label, size = 10) => {
    const entries = validEntries(await get(`${selector}&size=${size}`));
    const latest = entries.at(-1);
    if (!latest) throw new Error(`AGSI sem dados para ${label}`);
    const before = latestEntry(await get(`${selector}&date=${yearBefore(latest.date)}`));
    return { ...latest, yearAgo: before?.full ?? null, entries };
  };
  const eu = await read("type=eu", "a UE", HISTORY_DAYS);
  const countries = [];
  for (const code of COUNTRIES) {
    const { entries, ...latest } = await read(`country=${code.toLowerCase()}`, code);
    countries.push({ code, ...latest });
  }
  const history = eu.entries.map(e => [e.date, e.full]);
  return { date: eu.date, eu: { full: eu.full, yearAgo: eu.yearAgo, history }, countries };
}
