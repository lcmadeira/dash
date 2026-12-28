import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMibgasCsv, summarizeMibgas, mibgasCsvUrl } from "../scripts/lib/mibgas.mjs";

const CSV = [
  "Fecha Emisión :28/12/2026 - 09:32;",
  'Trading day;Product;Place of delivery;Area;First Day Delivery;Last Day Delivery;"MIBGAS Daily Price [EUR/MWh]";',
  "28/12/2026;GDAES_D+1;PVB;ES;29/12/2026;29/12/2026;;",
  "27/12/2026;GDAES_D+1;PVB;ES;28/12/2026;28/12/2026;66.42;",
  "27/12/2026;GMAES;PVB;ES;01/01/2027;31/01/2027;70.00;",
  "26/12/2026;GDAES_D+1;PVB;ES;27/12/2026;27/12/2026;63.31;",
].join("\r\n");

test("lê só o produto diário do PVB, por ordem de data e sem linhas vazias", () => {
  assert.deepEqual(parseMibgasCsv(CSV), [["2026-12-26", 63.31], ["2026-12-27", 66.42]]);
  assert.deepEqual(parseMibgasCsv("<html>erro</html>"), []);
});

test("resume o último dia e o anterior, limitando a série", () => {
  const series = parseMibgasCsv(CSV);
  assert.deepEqual(summarizeMibgas(series, 1), {
    latest: { date: "2026-12-27", value: 66.42 },
    previous: { date: "2026-12-26", value: 63.31 },
    series: [["2026-12-27", 66.42]],
  });
  assert.equal(summarizeMibgas(series.slice(0, 1)), null);
  assert.ok(mibgasCsvUrl(2027).endsWith("MIBGAS_Data_2027.csv?path=AGNO_2027/XLS"));
});
