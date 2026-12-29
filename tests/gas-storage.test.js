import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTRIES, collectStorage, latestEntry, yearBefore } from "../scripts/lib/gas-storage.mjs";

const reply = (...rows) => ({ data: rows.map(([gasDayStart, full]) => ({ gasDayStart, full })) });

test("fica a entrada mais recente com percentagem válida", () => {
  assert.deepEqual(latestEntry(reply(["2026-12-26", "55.1"], ["2026-12-28", "-"], ["2026-12-27", "54.78"])), { date: "2026-12-27", full: 54.78 });
  assert.equal(latestEntry({ data: [] }), null);
  assert.equal(latestEntry({ error: "access denied" }), null);
});

test("o ano anterior de 29 de fevereiro é 28", () => {
  assert.equal(yearBefore("2028-02-29"), "2027-02-28");
  assert.equal(yearBefore("2026-12-27"), "2025-12-27");
});

test("junta a UE e os países, com o mesmo dia um ano antes", async () => {
  const asked = [];
  const storage = await collectStorage(async query => {
    asked.push(query);
    return query.includes("date=2025-12-27") ? reply(["2025-12-27", "64.15"]) : reply(["2026-12-27", "54.78"]);
  });
  assert.deepEqual(storage.eu, { full: 54.78, yearAgo: 64.15 });
  assert.deepEqual(storage.countries.map(c => c.code), COUNTRIES);
  assert.ok(asked.includes("country=de&date=2025-12-27"));
});

test("falha em vez de publicar sem um dos países", async () => {
  await assert.rejects(collectStorage(async query => (query.startsWith("country=it") ? reply() : reply(["2026-12-27", "50"]))), /IT/);
});
