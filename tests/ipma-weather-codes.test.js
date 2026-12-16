import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

/* Fixture: tabela oficial do IPMA (weather-type-classe.json), sem os códigos 0 e -99. */
test("weather codes follow the official IPMA table", async () => {
  const official = JSON.parse(await readFile("tests/fixtures/ipma-weather-types.json", "utf8"));
  const source = await readFile("src/config.js", "utf8");
  const start = source.indexOf("const IPMA_WX");
  const table = vm.runInNewContext(`${source.slice(start, source.indexOf("};", start) + 2)} IPMA_WX`);
  assert.deepEqual(Object.keys(table), Object.keys(official));
  for (const [id, [, description]] of Object.entries(table)) {
    for (const word of ["neve", "trovoada", "nevoeiro", "granizo", "geada", "neblina"]) {
      assert.equal(description.toLowerCase().includes(word), official[id].toLowerCase().includes(word), `${id}: ${description} ≠ ${official[id]}`);
    }
    assert.equal(/chuva|aguaceiro|chuvisco/i.test(description) , /chuva|aguaceiro|chuvisco/i.test(official[id]), `${id}: ${description} ≠ ${official[id]}`);
  }
});
