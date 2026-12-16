/** CSV da curva do Tesouro dos EUA → [[AAAA-MM-DD, spread 10Y−2Y em pp]] por ordem cronológica. */
export function parseTreasuryCurve(csv) {
  const lines = String(csv || "").trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const head = lines[0].split(",").map(h => h.replace(/"/g, "").trim());
  const i2 = head.indexOf("2 Yr"), i10 = head.indexOf("10 Yr");
  if (head[0] !== "Date" || i2 < 0 || i10 < 0) return [];
  return lines.slice(1).map(line => {
    const cols = line.split(",");
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cols[0] || "");
    const y2 = parseFloat(cols[i2]), y10 = parseFloat(cols[i10]);
    if (!m || !Number.isFinite(y2) || !Number.isFinite(y10)) return null;
    return [`${m[3]}-${m[1]}-${m[2]}`, Number((y10 - y2).toFixed(2))];
  }).filter(Boolean).sort((a, b) => a[0].localeCompare(b[0]));
}
