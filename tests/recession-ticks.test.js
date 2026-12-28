import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile("src/cards/recession.js", "utf8");
const start = source.indexOf("function recTickIndexes");
const recTickIndexes = vm.runInNewContext(`(${source.slice(start, source.indexOf("\n}", start) + 2)})`);

test("o eixo da recessão tem no máximo cinco marcas, do primeiro ao último ponto", () => {
  for (const n of [7, 30, 90]) {
    const ticks = [...recTickIndexes(n)];
    assert.equal(ticks.length, 5);
    assert.equal(ticks[0], 0);
    assert.equal(ticks.at(-1), n - 1);
    assert.equal(new Set(ticks).size, 5);
  }
  assert.deepEqual([...recTickIndexes(3)], [0, 1, 2]);
  assert.deepEqual([...recTickIndexes(0)], []);
});
