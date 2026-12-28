/* Telemóvel (até 767 px): os cards recolhem ao cabeçalho, para a página não medir 30 ecrãs.
   O CSS só esconde o conteúdo dentro dessa largura; no computador nada muda. */
(function () {
  "use strict";
  const KEY = "dash_cards_open_v1";
  /* Abertos na primeira visita; o «Resumo do dia» não é um card e está sempre visível. */
  const DEFAULT_OPEN = ["card-weather", "card-fuel", "card-cabaz"];
  /* Toques nestes elementos do cabeçalho têm ação própria e não abrem nem recolhem. */
  const OWN_ACTION = "button, a, input, select, label, summary, [role=button], .help-tip";

  function readSaved() {
    try {
      const value = JSON.parse(window.localStorage.getItem(KEY));
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  const isOpen = (key, saved) => typeof saved[key] === "boolean" ? saved[key] : DEFAULT_OPEN.includes(key);
  const cardName = card => (card.querySelector(".ch-lbl")?.textContent || "card").replace(/\s+/g, " ").replace(/\?$/, "").trim();
  const cardKey = card => card.id || cardName(card);

  function setOpen(card, open) {
    card.classList.toggle("is-collapsed", !open);
    const button = card.querySelector(".card-toggle");
    if (!button) return;
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", `${open ? "Recolher" : "Abrir"}: ${cardName(card)}`);
  }

  /** Os gráficos medem a largura: avisá-los quando o card volta a aparecer. */
  function redraw() {
    window.requestAnimationFrame(() => window.dispatchEvent(new window.Event("resize")));
  }

  function toggle(card) {
    const open = card.classList.contains("is-collapsed");
    setOpen(card, open);
    try { window.localStorage.setItem(KEY, JSON.stringify({ ...readSaved(), [cardKey(card)]: open })); } catch { /* sem armazenamento */ }
    if (open) redraw();
  }

  /** Abre sem guardar a escolha (ligações diretas, partilha, exportação). */
  function expand(card) {
    if (!card?.classList.contains("is-collapsed")) return false;
    setOpen(card, true);
    redraw();
    return true;
  }

  function prepare(card, saved) {
    const header = card.querySelector(":scope > .ch");
    if (!header) return;
    let right = header.querySelector(".ch-r");
    if (!right) {
      right = document.createElement("div");
      right.className = "ch-r";
      header.appendChild(right);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rbtn ico card-toggle";
    button.addEventListener("click", () => toggle(card));
    right.appendChild(button);
    header.addEventListener("click", event => {
      if (!window.matchMedia("(max-width: 767px)").matches || event.target.closest(OWN_ACTION)) return;
      toggle(card);
    });
    setOpen(card, isOpen(cardKey(card), saved));
  }

  function expandFromHash() {
    if (window.location.hash.length > 1) expand(document.getElementById(window.location.hash.slice(1)));
  }

  const saved = readSaved();
  document.querySelectorAll(".card").forEach(card => prepare(card, saved));
  window.addEventListener("hashchange", expandFromHash);
  /* Um segundo toque na mesma ligação não muda o endereço, mas deve voltar a abrir. */
  document.addEventListener("click", event => {
    const link = event.target.closest?.('a[href^="#"]');
    if (link && link.hash.length > 1) expand(document.getElementById(link.hash.slice(1)));
  });
  expandFromHash();

  window.expandCard = expand;
  window.cardCollapse = { isOpen, expand, setOpen, DEFAULT_OPEN };
})();
