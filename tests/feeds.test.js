import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAtom, buildIcs, foldLine, mergeEntries, newsItems } from "../scripts/lib/feeds.mjs";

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
