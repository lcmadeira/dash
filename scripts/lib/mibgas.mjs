/*
 * Preço diário do gás no MIBGAS (PVB, produto D+1), lido do CSV anual público.
 * Aviso legal do MIBGAS: uso livre citando a fonte e sem alterar os valores.
 */
export const MIBGAS_PRODUCT = "GDAES_D+1";
export const MIBGAS_AREA = "PVB";
export const MIBGAS_PAGE = "https://www.mibgas.es/en/file-access";
export const mibgasCsvUrl = year => `https://www.mibgas.es/en/file-access/MIBGAS_Data_${year}.csv?path=AGNO_${year}/XLS`;

/** CSV → [["AAAA-MM-DD", €/MWh], …] por ordem de data (dia de negociação). Linhas sem preço ficam de fora. */
export function parseMibgasCsv(text) {
  const days = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const [day, product, area, , , , price] = line.split(";");
    if (product !== MIBGAS_PRODUCT || area !== MIBGAS_AREA || !price?.trim()) continue;
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(day);
    const value = Number(price);
    if (!m || !Number.isFinite(value) || value <= 0 || value >= 500) continue;
    days.set(`${m[3]}-${m[2]}-${m[1]}`, value);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

/** Último valor, anterior e os últimos `keep` dias; null se não houver pelo menos dois dias. */
export function summarizeMibgas(series, keep = 90) {
  if (series.length < 2) return null;
  const point = ([date, value]) => ({ date, value });
  return { latest: point(series.at(-1)), previous: point(series.at(-2)), series: series.slice(-keep) };
}
