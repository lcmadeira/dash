import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAtom, buildIcs, foldLine, mergeEntries, newsItems, nextAgenda } from "../scripts/lib/feeds.mjs";

const events = [
  { date: "2027-05-31", title: "IMI: 1.ª prestação; ou pagamento, único", detail: "Linha um\nLinha dois", alarmDays: 2 },
  { date: "2026-12-31", title: "Fim do ano" },
];

test("calendar has all-day events in date order, escaped text, stable UIDs and alarms", () => {
  const ics = buildIcs(events);
  assert.equal(ics, buildIcs([...events].reverse()), "same input, same text");
  assert.ok(ics.indexOf("Fim do ano") < ics.indexOf("IMI"));
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /SUMMARY:IMI: 1\.ª prestação\\; ou pagamento\\, único/);
  assert.match(unfolded, /DESCRIPTION:Linha um\\nLinha dois/);
  assert.match(unfolded, /TRIGGER:-P2D/);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 1);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.equal(foldLine("á".repeat(80)).replace(/\r\n /g, ""), "á".repeat(80));
});

test("a feed entry keeps its date until its text changes", () => {
  const item = { id: "cabaz-2026-12-16", anchor: "#card-cabaz", title: "Cabaz: 254,78 €", summary: "Menos 1,06 €." };
  const first = mergeEntries([], [item], "2026-12-17");
  assert.deepEqual(mergeEntries(first, [item], "2026-12-18"), first);
  assert.equal(mergeEntries(first, [{ ...item, title: "Cabaz: 254,80 €" }], "2026-12-18")[0].updated, "2026-12-18");
});

test("news items come from whatever data exists, and the Atom text is escaped", () => {
  assert.deepEqual(newsItems({}), []);
  const items = newsItems({
    cabaz: { entries: [["2026-12-09", 255.84], ["2026-12-16", 254.78]] },
    euribor: { series: { "6M": [{ period: "2026-11", value: 3.032619 }] } },
    forecast: { forecast: { week: "2026-12-21", diesel: -5.4, gasoline95: 0.2 } },
  });
  assert.deepEqual(items.map(i => i.id), ["cabaz-2026-12-16", "euribor-2026-11", "combustiveis-2026-12-21"]);
  assert.match(items[0].summary, /Menos 1,06 €/);
  assert.match(items[2].summary, /gasóleo desce cerca de 5 cênt\.; gasolina 95 sem mexida relevante\.$/);
  const both = newsItems({ forecast: { forecast: { week: "2026-12-21", diesel: -5, gasoline95: -2 } } });
  assert.match(both[0].summary, /cerca de 2 cênt\.$/); // um só ponto depois da abreviatura
  const atom = buildAtom([{ ...items[0], title: "A <b> & c", updated: "2026-12-17" }]);
  assert.match(atom, /<title>A &lt;b&gt; &amp; c<\/title>/);
  assert.match(atom, /<updated>2026-12-17T00:00:00Z<\/updated>/);
});

test("electricity, lottery, houses, wages and the next date become news", () => {
  const items = newsItems({
    electricity: { date: "2026-12-18", block: { from: "11:00", to: "14:00", price: 123.4, dayMean: 150 } },
    lottery: { euromilhoes: { date: "2026-12-15", jackpot: 28000000, numbers: [11, 19], extras: [2, 6] } },
    imob: { latest: { period: "Q2 2026", periodFull: "2.º Trimestre de 2026", price: 2264, chgYoY: 17.7 } },
    wages: { latest: { q: "2026-Q3", total: 1696, yoy: -4.9 } },
    agenda: nextAgenda([{ date: "2027-02-28", tag: "IRS", title: "Faturas", detail: "Até fevereiro." }],
      [{ date: "2026-12-08", localName: "Passado" }, { date: "2026-12-25", localName: "Natal" }], "2026-12-17"),
  });
  assert.deepEqual(items.map(i => i.title), [
    "Eletricidade a 18 dez: mais barata das 11:00 às 14:00",
    "Euromilhões: 28 milhões € no próximo sorteio",
    "Preço das casas: 2 264 €/m²",
    "Salário médio: 1 696 €",
    "Feriado a 25 dez: Natal",
  ]);
  assert.match(items[0].summary, /0,123 €\/kWh, contra 0,150/);
  assert.match(items[3].summary, /3\.º trimestre de 2026: -4,9 %/);
  assert.equal(items[4].summary, "Sexta-feira.");
  assert.deepEqual(items.map(i => i.id), ["eletricidade-2026-12-18", "euromilhoes-2026-12-15", "casas-Q2-2026", "salario-2026-Q3", "agenda-2026-12-25"]);
});

test("a current entry never drops out of the capped history", () => {
  const slow = { id: "salario-2026-Q3", title: "s", summary: "x" };
  const daily = Array.from({ length: 45 }, (_, n) => ({ id: `eletricidade-${n}`, title: "e", summary: "x", updated: "2027-01-01" }));
  const merged = mergeEntries([{ ...slow, updated: "2026-10-01" }, ...daily], [slow], "2027-02-01");
  assert.equal(merged.length, 40);
  assert.equal(merged.find(e => e.id === slow.id).updated, "2026-10-01");
});
