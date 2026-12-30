import assert from "node:assert/strict";
import { test } from "node:test";
import { UPDATERS, failureReason, updateAll } from "../scripts/update-data.mjs";

test("data updater list includes every data/*.json producer", () => {
  assert.deepEqual(UPDATERS, ["update-dams.mjs", "update-cabaz.mjs", "update-imob.mjs", "update-mibgas.mjs", "update-exports.mjs", "update-aforro.mjs", "update-wages.mjs", "update-lottery.mjs", "update-treasury.mjs", "update-fuel-forecast.mjs", "update-feeds.mjs", "update-pages.mjs"]);
});

test("failure reason skips the Node version line and stack frames", () => {
  const out = [
    "node:internal/modules/run_main:107",
    "    triggerUncaughtException(",
    "    ^",
    "[TypeError: fetch failed] {",
    "  [cause]: Error: read ECONNRESET",
    "    errno: -104,",
    "    code: 'ECONNRESET',",
    "    syscall: 'read'",
    "  }",
    "}",
    "Node.js v24.19.0",
  ];
  assert.equal(failureReason(out), "code: 'ECONNRESET',");
  assert.equal(failureReason(["Error: HTTP 429 em www.ine.pt", "    at x (file.js:1:1)", "Node.js v24.19.0"]), "Error: HTTP 429 em www.ine.pt");
  assert.equal(failureReason(["Node.js v24.19.0"]), "");
});

test("publishes what it has before waiting for a failed source, then retries only that one", async () => {
  const steps = [];
  let attempts = 0;
  const failed = await updateAll({
    names: ["a", "lenta"],
    run: name => { steps.push(name); return name === "a" || ++attempts > 1; },
    publish: () => steps.push("publicar"),
    wait: async ms => steps.push(`esperar ${ms}`),
    retryMin: 10, log: () => {},
  });
  assert.deepEqual(steps, ["a", "lenta", "publicar", "esperar 600000", "lenta"]);
  assert.deepEqual(failed, []);
});

test("does not publish early when there is nothing to retry or nothing succeeded", async () => {
  for (const [ok, retryMin] of [[true, 10], [false, 0], [false, 10]]) {
    let published = 0;
    await updateAll({ names: ["a"], run: () => ok, publish: () => published++, wait: async () => {}, retryMin, log: () => {} });
    assert.equal(published, 0);
  }
});
