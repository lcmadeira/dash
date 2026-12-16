import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

async function load() {
  const context = vm.createContext({ Math, Date, JSON, String, Object, Array, console });
  context.window = context;
  context.document = { readyState: "loading", addEventListener: () => {} };
  context.addEventListener = () => {};
  vm.runInContext(await readFile("src/share.js", "utf8"), context);
  return context.cardShare;
}

test("share image: the card is fitted inside the 4:5 frame without cropping", async () => {
  const { fitCard } = await load();
  for (const [w, h] of [[984, 600], [480, 2400], [2000, 300]]) {
    const box = fitCard(w, h);
    assert.ok(box.x >= 48 && box.x + box.width <= 1032, `${w}x${h}`);
    assert.ok(box.y >= 168 && box.y + box.height <= 1226, `${w}x${h}`);
    assert.ok(Math.abs(box.width / box.height - w / h) < 0.01 * (w / h));
  }
});

test("share: only listed data cards, all present in the page; links keep the anchor", async () => {
  const { SHAREABLE, shareUrl } = await load();
  const html = await readFile("index.html", "utf8");
  const app = await readFile("src/app.js", "utf8");
  SHAREABLE.forEach(id => assert.ok(app.includes(`id: '${id}'`), id));
  for (const id of ["news-pt", "news-world", "press", "geo", "conflicts", "seis", "air", "ormuz", "heatmap"]) assert.ok(!SHAREABLE.includes(id), id);
  assert.equal(shareUrl("card-fuel"), "https://lcmadeira.github.io/dash/#card-fuel");
  assert.equal(shareUrl(""), "https://lcmadeira.github.io/dash/");
  assert.match(html, /id="cardImgDialog"/);
});

test("share buttons do not wait for the window load event", async () => {
  const asked = [];
  const events = [];
  const context = vm.createContext({ Math, String, console });
  context.window = context;
  context.setTimeout = () => {};
  context.addEventListener = event => events.push(event);
  context.document = { readyState: "interactive", querySelector: s => { asked.push(s); return null; }, getElementById: () => null };
  vm.runInContext(await readFile("src/share.js", "utf8"), context);
  assert.equal(asked.length, context.cardShare.SHAREABLE.length);
  assert.ok(!events.includes("load"));
});

/* Os bloqueadores (listas Fanboy, usadas pelo Brave) escondem nomes como ".share-btn". */
test("share UI uses no class or id that content blockers hide", async () => {
  const source = await readFile("src/share.js", "utf8");
  const html = await readFile("index.html", "utf8");
  const dialog = html.slice(html.indexOf('<dialog class="cardimg-dialog"'), html.indexOf("</dialog>", html.indexOf('<dialog class="cardimg-dialog"')));
  assert.ok(dialog.length > 100);
  const names = [
    ...[...dialog.matchAll(/(?:id|class)="([^"]+)"/g)].map(m => m[1]),
    ...[...source.matchAll(/(?:className = |getElementById\()"([^"]+)"/g)].map(m => m[1]),
  ];
  assert.ok(names.length >= 10);
  assert.deepEqual(names.filter(name => /share/i.test(name)), []);
});
