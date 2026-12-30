import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../scripts/publish-data.sh", import.meta.url));
const ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "teste", GIT_AUTHOR_EMAIL: "teste@example.com",
  GIT_COMMITTER_NAME: "teste", GIT_COMMITTER_EMAIL: "teste@example.com",
  DASH_PUBLISH_WAIT_S: "0",
};

const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function write(dir, path, content) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

function commit(dir, path, content) {
  write(dir, path, content);
  git(dir, "add", "-A");
  git(dir, "commit", "--quiet", "-m", path);
  git(dir, "push", "--quiet", "origin", "HEAD:main");
}

/* origin (bare), "other" (quem avança a main) e "updater" (a cópia superficial do atualizador). */
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "publish-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [origin, other, updater] = ["origin.git", "other", "updater"].map(n => join(root, n));
  git(root, "init", "--quiet", "--bare", "-b", "main", origin);
  git(root, "clone", "--quiet", origin, other);
  write(other, "scripts/update-data.mjs", 'import { writeFileSync } from "node:fs";\nwriteFileSync("data/a.json", "recolhido de novo\\n");\n');
  commit(other, "data/a.json", "inicial\n");
  git(root, "clone", "--quiet", "--depth", "1", `file://${origin}`, updater);
  const publish = (cwd = updater, ...args) => spawnSync("bash", [SCRIPT, ...args], { cwd, env: { ...ENV, DASH_PUBLISH_DIR: updater }, encoding: "utf8" });
  const published = path => git(origin, "show", `main:${path}`);
  const count = () => Number(git(origin, "rev-list", "--count", "main"));
  return { root, origin, other, updater, publish, published, count };
}

test("publishes the collected data", t => {
  const r = setup(t);
  write(r.updater, "data/a.json", "novo\n");
  const out = r.publish();
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /Publicado/);
  assert.equal(r.published("data/a.json"), "novo");
});

test("does nothing without changes", t => {
  const r = setup(t);
  assert.equal(r.publish().status, 0);
  assert.equal(r.count(), 1);
});

test("replays the data commit when main moved during the collection", t => {
  const r = setup(t);
  commit(r.other, "data/b.json", "de outro\n");
  write(r.updater, "data/a.json", "novo\n");
  const out = r.publish();
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.equal(r.published("data/a.json"), "novo");
  assert.equal(r.published("data/b.json"), "de outro");
  assert.equal(r.count(), 3);
});

test("accepts that another machine already published the same data", t => {
  const r = setup(t);
  commit(r.other, "data/a.json", "novo\n");
  write(r.updater, "data/a.json", "novo\n");
  const out = r.publish();
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /Já publicado/);
  assert.equal(r.count(), 2);
});

test("collects again on conflict instead of merging", t => {
  const r = setup(t);
  commit(r.other, "data/a.json", "de outro\n");
  write(r.updater, "data/a.json", "novo\n");
  const out = r.publish();
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.equal(r.published("data/a.json"), "recolhido de novo");
  assert.equal(r.count(), 3);
});

test("reports a push that keeps being refused", t => {
  const r = setup(t);
  const hook = join(r.origin, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o755);
  write(r.updater, "data/a.json", "novo\n");
  const out = r.publish();
  assert.equal(out.status, 1);
  assert.match(out.stdout, /AVISO: publicação falhou/);
  assert.equal(r.published("data/a.json"), "inicial");
});

test("refuses to run outside the updater's own clone", t => {
  const r = setup(t);
  write(r.other, "data/a.json", "trabalho por guardar\n");
  const out = r.publish(r.other);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /só corre em/);
  assert.equal(readFileSync(join(r.other, "data/a.json"), "utf8"), "trabalho por guardar\n");
  assert.equal(r.count(), 1);
});

test("with --if-own-clone does nothing, silently, outside the updater's clone", t => {
  const r = setup(t);
  write(r.other, "data/a.json", "trabalho por guardar\n");
  const out = r.publish(r.other, "--if-own-clone");
  assert.equal(out.status, 0);
  assert.equal(out.stdout, "");
  assert.equal(r.count(), 1);
});

test("publishes twice in the same run, on top of what others pushed", t => {
  const r = setup(t);
  write(r.updater, "data/a.json", "primeira\n");
  assert.equal(r.publish(r.updater, "--if-own-clone").status, 0);
  git(r.other, "pull", "--quiet", "origin", "main");
  commit(r.other, "data/c.json", "de outro\n");
  write(r.updater, "data/b.json", "segunda\n");
  const out = r.publish();
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.equal(r.published("data/a.json"), "primeira");
  assert.equal(r.published("data/b.json"), "segunda");
  assert.equal(r.published("data/c.json"), "de outro");
});

test("sends a commit left behind by a failed earlier publication, together with the new one", t => {
  const r = setup(t);
  const hook = join(r.origin, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o755);
  write(r.updater, "data/a.json", "primeira\n");
  assert.equal(r.publish().status, 1);
  rmSync(hook);
  assert.match(r.publish().stdout, /Publicado/, "sem alterações novas, envia o que ficou");
  assert.equal(r.published("data/a.json"), "primeira");

  writeFileSync(hook, "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o755);
  write(r.updater, "data/b.json", "segunda\n");
  assert.equal(r.publish().status, 1);
  rmSync(hook);
  git(r.other, "pull", "--quiet", "origin", "main");
  commit(r.other, "data/c.json", "de outro\n");
  write(r.updater, "data/d.json", "terceira\n");
  const out = r.publish();
  assert.equal(out.status, 0, out.stdout + out.stderr);
  for (const [path, value] of [["data/b.json", "segunda"], ["data/c.json", "de outro"], ["data/d.json", "terceira"]]) {
    assert.equal(r.published(path), value);
  }
});
