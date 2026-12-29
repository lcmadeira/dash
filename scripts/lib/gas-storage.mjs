/*
 * Reservas de gás na UE, pela API AGSI+ da GIE (https://agsi.gie.eu). Cada entrada traz o dia do gás
 * (gasDayStart) e a percentagem de enchimento (full), em texto.
 */

export const COUNTRIES = ["DE", "IT", "FR", "NL", "ES", "AT", "PL"];

/** A entrada mais recente com percentagem válida; {date, full} ou null. */
export function latestEntry(response) {
  const rows = Array.isArray(response?.data) ? response.data : [];
  const valid = rows
    .map(r => ({ date: String(r?.gasDayStart ?? ""), full: Number.parseFloat(r?.full) }))
    .filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.full >= 0 && r.full <= 105)
    .sort((a, b) => b.date.localeCompare(a.date));
  return valid[0] ?? null;
}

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
  const read = async (selector, label) => {
    const latest = latestEntry(await get(`${selector}&size=10`));
    if (!latest) throw new Error(`AGSI sem dados para ${label}`);
    const before = latestEntry(await get(`${selector}&date=${yearBefore(latest.date)}`));
    return { ...latest, yearAgo: before?.full ?? null };
  };
  const eu = await read("type=eu", "a UE");
  const countries = [];
  for (const code of COUNTRIES) countries.push({ code, ...await read(`country=${code.toLowerCase()}`, code) });
  return { date: eu.date, eu: { full: eu.full, yearAgo: eu.yearAgo }, countries };
}
