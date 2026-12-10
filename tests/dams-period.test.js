import assert from "node:assert/strict";
import { test } from "node:test";
import { upToDateMessage } from "../scripts/lib/dams-period.mjs";

test("skips SNIRH while last month's bulletin is already saved", () => {
  assert.match(upToDateMessage("2026-11", new Date(2026, 11, 10)), /2026-11 já está.*janeiro/);
});

test("asks SNIRH once a newer bulletin can exist", () => {
  assert.equal(upToDateMessage("2026-11", new Date(2027, 0, 3)), null);
  assert.equal(upToDateMessage("2026-10", new Date(2026, 11, 10)), null);
  assert.equal(upToDateMessage(undefined, new Date(2026, 11, 10)), null);
});
