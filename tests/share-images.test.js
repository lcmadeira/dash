import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildAtom } from "../scripts/lib/feeds.mjs";
import { imageHtml, imageName, withShareImages } from "../scripts/lib/share-images.mjs";

const entry = { id: "combustiveis-2026-12-21", anchor: "#card-fuel", title: "Combustíveis: gasóleo <desce>", summary: "A & B", updated: "2026-12-17" };
const fakeShot = (_html, target) => writeFile(target, "png");

async function withRoot(run) {
  const root = await mkdtemp(join(tmpdir(), "share-test-"));
  try { await run(root); } finally { await rm(root, { recursive: true, force: true }); }
}

test("image page escapes the text and shows the date and the site", () => {
  const html = imageHtml(entry);
  assert.match(html, /Gasóleo &lt;desce&gt;/);
  assert.match(html, /A &amp; B/);
  assert.match(html, /Atualizado a 17 dez 2026/);
  assert.match(html, /lcmadeira\.github\.io\/dash/);
});

test("new text gets a new image; old ones stay until the entry leaves the feed", () => withRoot(async root => {
  const [first] = await withShareImages([entry], { root, shot: fakeShot });
  assert.equal(first.image, `data/share/${imageName(entry)}`);
  const [second] = await withShareImages([{ ...first, summary: "novo" }], { root, shot: fakeShot });
  assert.notEqual(second.image, first.image);
  assert.equal((await readdir(join(root, "data/share"))).length, 2);
  await withShareImages([], { root, shot: fakeShot });
  assert.deepEqual(await readdir(join(root, "data/share")), []);
}));

test("without a browser the feed goes out without images, after a single attempt", () => withRoot(async root => {
  let calls = 0;
  const warnings = [];
  const result = await withShareImages([entry, { ...entry, id: "euribor-2026-11" }],
    { root, warn: m => warnings.push(m), shot: async () => { calls++; throw new Error("spawn firefox ENOENT"); } });
  assert.equal(calls, 1);
  assert.equal(warnings.length, 1);
  assert.ok(result.every(e => !("image" in e)));
  const [off] = await withShareImages([entry], { root, enabled: false, shot: fakeShot });
  assert.ok(!("image" in off));
}));

test("the feed links the image only when there is one", () => {
  assert.match(buildAtom([{ ...entry, image: "data/share/x.png" }]), /<link rel="enclosure" type="image\/png" href="https:\/\/lcmadeira\.github\.io\/dash\/data\/share\/x\.png"\/>/);
  assert.doesNotMatch(buildAtom([entry]), /enclosure/);
});
