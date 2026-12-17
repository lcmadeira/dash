/*
 * Imagem 4:5 (1080×1350) de cada novidade do feed, em data/share/, para juntar a publicações.
 * É uma página HTML autónoma fotografada com o Firefox sem janela. É opcional: sem Firefox, ou com
 * DASH_SHARE_IMAGES=off, o feed sai sem imagem.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

export const SHARE_DIR = "data/share";
const WIDTH = 1080, HEIGHT = 1350;
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** O nome muda quando o texto muda, para a imagem nunca mostrar números antigos. */
export function imageName({ id, title, summary, updated }) {
  const hash = createHash("sha256").update(JSON.stringify([title, summary, updated])).digest("hex").slice(0, 8);
  return `${id}.${hash}.png`;
}

export function imageHtml({ title, summary, updated }) {
  const colon = title.indexOf(": ");
  const head = colon > 0 ? title.slice(0, colon) : "";
  const claim = colon > 0 ? title.slice(colon + 2) : title;
  const date = `${Number(updated.slice(8, 10))} ${MONTHS[Number(updated.slice(5, 7)) - 1]} ${updated.slice(0, 4)}`;
  const size = claim.length > 40 ? 76 : claim.length > 20 ? 96 : 140;
  return `<!doctype html>
<html lang="pt-PT"><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #0C0E13; font-family: Inter, system-ui, sans-serif; }
  .card { position: absolute; inset: 64px; box-sizing: border-box; background: #161A22; border: 1px solid #232834; border-radius: 32px; padding: 80px 72px 60px; display: flex; flex-direction: column; }
  .kicker { margin: 0; font-weight: 600; font-size: 30px; letter-spacing: .14em; text-transform: uppercase; color: #6EA8FE; }
  .main { flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .head { margin: 0 0 28px; font-size: 48px; line-height: 1.2; color: #8A93A5; }
  h1 { margin: 0 0 48px; font-size: ${size}px; line-height: 1.08; letter-spacing: -0.03em; color: #E7EAF0; }
  .summary { margin: 0; font-size: 40px; line-height: 1.45; color: #B7BFCC; }
  .foot { display: flex; justify-content: space-between; border-top: 1px solid #232834; padding-top: 34px; font-size: 28px; color: #8A93A5; }
  .foot b { color: #6EA8FE; }
</style></head><body><div class="card">
  <p class="kicker">Portugal hoje</p>
  <div class="main">${head ? `<p class="head">${escape(head)}</p>` : ""}<h1>${escape(claim.charAt(0).toUpperCase() + claim.slice(1))}</h1><p class="summary">${escape(summary)}</p></div>
  <div class="foot"><span>Atualizado a ${date}</span><b>lcmadeira.github.io/dash</b></div>
</div></body></html>
`;
}

/** Fotografa o HTML com o Firefox, num perfil temporário (o habitual pode estar aberto). */
export async function firefoxShot(html, target) {
  const dir = await mkdtemp(join(tmpdir(), "dash-share-"));
  try {
    const page = join(dir, "card.html"), profile = join(dir, "profile");
    await mkdir(profile);
    await writeFile(page, html);
    await promisify(execFile)(process.env.DASH_FIREFOX || "firefox",
      ["--headless", "--no-remote", "--profile", profile, `--window-size=${WIDTH},${HEIGHT}`, "--screenshot", target, pathToFileURL(page).href],
      { timeout: 60000 });
    await stat(target); // o Firefox pode sair com 0 sem escrever nada
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Gera as imagens em falta, apaga as de entradas que saíram do feed e devolve as entradas
 * com `image` (caminho no site) quando a imagem existe.
 */
export async function withShareImages(entries, { root, shot = firefoxShot, enabled = true, warn = console.warn }) {
  const dir = join(root, SHARE_DIR);
  await mkdir(dir, { recursive: true });
  const present = new Set(await readdir(dir));
  const ids = new Set(entries.map(e => e.id));
  /* Versões antigas de uma entrada atual ficam: podem estar numa publicação agendada. */
  for (const file of present) {
    if (file.endsWith(".png") && !ids.has(file.split(".")[0])) await rm(join(dir, file));
  }
  let working = enabled;
  const result = [];
  for (const entry of entries) {
    const { image, ...rest } = entry;
    const name = imageName(rest);
    if (!present.has(name) && working) {
      try {
        await shot(imageHtml(rest), join(dir, name));
        present.add(name);
      } catch (error) {
        working = false; // sem Firefox não vale a pena tentar as restantes
        warn(`Imagens de partilha indisponíveis: ${error.message.split("\n")[0]}`);
      }
    }
    result.push(present.has(name) ? { ...rest, image: `${SHARE_DIR}/${name}` } : rest);
  }
  return result;
}
