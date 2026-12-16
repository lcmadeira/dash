/*
 * Leitura do HTML dos resultados da Santa Casa (Euromilhões e Totoloto).
 * O HTML tem <li> por fechar, por isso lê-se por cortes e não com um parser de XML.
 */
const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

const text = html => String(html)
  .replace(/<[^>]*>/g, " ")
  .replace(/&euro;/g, "€").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();

/** "€ 1.501,21" → 1501.21; texto sem valor em euros → null. */
export function parseEuro(value) {
  const m = text(value).match(/€\s*(\d{1,3}(?:\.\d{3})*(?:,\d+)?)/);
  return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null;
}

const count = value => {
  const s = text(value).replace(/\./g, "");
  return /^\d+$/.test(s) ? Number(s) : null;
};

/** Sorteio, data e chave; null se a página não trouxer um resultado. */
export function parseDraw(html) {
  const info = String(html).match(/class="dataInfo">\s*Sorteio:\s*(\d+\/\d{4})[\s\S]*?Data do Sorteio\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/);
  const key = String(html).match(/class="betMiddle[^"]*">\s*<ul class="colums">\s*<li>\s*([\d\s]+)\+([\d\s]+)</);
  if (!info || !key) return null;
  const [, draw, day, month, year] = info;
  const date = `${year}-${month}-${day}`;
  const list = s => s.trim().split(/\s+/).map(Number);
  return { draw, date, weekday: WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()], numbers: list(key[1]), extras: list(key[2]) };
}

/** Tabela de prémios. O Euromilhões tem vencedores em Portugal e no total; o Totoloto só um número. */
export function parsePrizes(html) {
  const start = String(html).search(/class="stripped betMiddle/);
  if (start < 0) return [];
  const table = String(html).slice(start).split(/class="impostoAltosPremiados"|class="betHeader/)[0];
  return table.split(/<ul class="colums">/).slice(1).map(block => {
    const cells = block.split("</ul>")[0].split(/<li[^>]*>/).slice(1).map(text);
    if (cells.length < 4) return null;
    const [tier, match] = cells;
    const winners = cells.slice(2, -1).map(count);
    const last = cells.at(-1);
    const amount = parseEuro(last);
    // "(1)" é a nota do jackpot sem vencedor; outro texto (reembolso da aposta) é mostrado como está.
    const note = amount === null && !/^\(\d+\)$/.test(last) ? last : null;
    return {
      tier, match,
      winnersPT: winners.length > 1 ? winners[0] : null,
      winners: winners.at(-1),
      amount, ...(note ? { note } : {}),
    };
  }).filter(Boolean);
}

/** «Previsão 1º Prémio c / Jackpot» em euros; null se a página não a trouxer. */
export function parseJackpot(html) {
  const at = String(html).search(/Previs(?:ã|&atilde;)o 1º Prémio/);
  if (at < 0) return null;
  return parseEuro(String(html).slice(at, at + 300));
}

export function parseResult(html) {
  const draw = parseDraw(html);
  if (!draw) return null;
  return { ...draw, jackpot: parseJackpot(html), prizes: parsePrizes(html) };
}
