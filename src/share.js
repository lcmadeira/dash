/* global document, window, navigator, location, File, ClipboardItem, URL, loadScript, downloadBlob */
/* Partilhar um card como imagem 4:5 (1080×1350), gerada no browser. O site é estático, por isso
   um link não tem pré-visualização própria por card: partilha-se a imagem, com o link escrito nela. */
(() => {
  const SITE = "https://lcmadeira.github.io/dash/";
  /* Só cards de dados: ficam de fora os de texto de terceiros, os mapas e os widgets externos. */
  const SHAREABLE = [
    "lottery", "fuel", "weather", "sea", "tax", "hol", "cabaz", "gas-pt", "elec", "airquality", "dams",
    "euribor", "aforro", "jobs", "inf", "smn", "imob", "exp", "div", "co2",
    "psi20", "fx", "crypto", "oil", "gas-eu", "rec", "fng",
  ];
  const W = 1080, H = 1350, SIDE = 48, TOP = 168, BOTTOM = 124;
  let current = null; // imagem em pré-visualização: { blob, file, filename, title }

  /** Escala e centra uma imagem w×h na área útil, sem a cortar. */
  function fitCard(w, h) {
    const areaW = W - 2 * SIDE, areaH = H - TOP - BOTTOM;
    const scale = Math.min(areaW / w, areaH / h);
    const width = Math.round(w * scale), height = Math.round(h * scale);
    return { x: Math.round((W - width) / 2), y: TOP + Math.round((areaH - height) / 2), width, height };
  }

  /** Endereço do card; os que não têm âncora própria apontam para o painel. */
  const shareUrl = cardElementId => cardElementId ? `${SITE}#${cardElementId}` : SITE;

  function cardName(card) {
    const label = card.querySelector(".ch-lbl")?.cloneNode(true);
    label?.querySelectorAll(".help-tip, button").forEach(el => el.remove());
    return (label?.textContent || "Card").replace(/\s+/g, " ").trim();
  }

  const isReady = card => !card.querySelector(".ld, .skeleton, p.err, [data-state='error']");

  async function compose(card) {
    if (!window.html2canvas) await loadScript(window.CAPTURE_LIBRARY_URL, window.CAPTURE_LIBRARY_SRI);
    const style = window.getComputedStyle(document.body);
    const bg = style.backgroundColor || "#0C0E13", fg = style.color || "#E7EAF0";
    const width = card.getBoundingClientRect().width || 480;
    const shot = await window.html2canvas(card, {
      backgroundColor: bg, logging: false,
      scale: Math.min(3, Math.max(1.5, (W - 2 * SIDE) / width)),
      // Os botões e o selo de atualização só fazem sentido no painel.
      ignoreElements: el => el.classList?.contains("ch-r") || el.classList?.contains("help-tip"),
      onclone: (doc, clone) => {
        window.prepareCaptureClone?.(doc, clone);
        // Na grelha o card estica até à altura do vizinho: na imagem fica só com a sua.
        clone.style.alignSelf = "start";
        clone.style.height = "auto";
        clone.style.minHeight = "0";
      },
    });
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = fg;
    ctx.font = "800 46px system-ui, sans-serif";
    ctx.fillText("Portugal hoje", SIDE, 78);
    ctx.globalAlpha = 0.7;
    ctx.font = "500 26px system-ui, sans-serif";
    ctx.fillText(cardName(card), SIDE, 122, W - 2 * SIDE);
    ctx.globalAlpha = 1;
    const box = fitCard(shot.width, shot.height);
    ctx.drawImage(shot, box.x, box.y, box.width, box.height);
    ctx.font = "700 28px system-ui, sans-serif";
    ctx.fillText(shareUrl(card.id).replace("https://", ""), SIDE, H - 68, W - 2 * SIDE);
    ctx.globalAlpha = 0.6;
    ctx.font = "500 22px system-ui, sans-serif";
    ctx.fillText(new Date().toLocaleString("pt-PT", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }), SIDE, H - 32);
    return new Promise((resolve, reject) => { canvas.toBlob(b => b ? resolve(b) : reject(new Error("Imagem vazia")), "image/png"); });
  }

  const notice = (message, kind = "info") => window.showNotice?.("Partilhar", message, kind);

  function openPreview(blob, card) {
    const dialog = document.getElementById("cardImgDialog");
    const img = document.getElementById("cardImgPreview");
    if (!dialog || !img) return;
    const filename = `portugal-hoje-${card.dataset.cardId}-${new Date().toLocaleDateString("sv-SE")}.png`;
    const file = typeof File === "function" ? new File([blob], filename, { type: "image/png" }) : null;
    current = { blob, file, filename, title: `Portugal hoje · ${cardName(card)}`, url: shareUrl(card.id) };
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    img.alt = `Pré-visualização: ${current.title}`;
    document.getElementById("cardImgSend").hidden = !(file && navigator.canShare?.({ files: [file] }));
    document.getElementById("cardImgCopy").hidden = !(navigator.clipboard?.write && typeof ClipboardItem === "function");
    dialog.showModal();
  }

  async function shareCard(card, button) {
    if (!isReady(card)) { notice("O card ainda não tem dados para partilhar.", "warn"); return; }
    button.disabled = true;
    try {
      openPreview(await compose(card), card);
    } catch (error) {
      console.error("Erro ao gerar a imagem do card:", error);
      notice("Não foi possível gerar a imagem. Tente novamente.", "error");
    } finally {
      button.disabled = false;
    }
  }

  async function send() {
    try {
      await navigator.share({ files: [current.file], title: current.title, text: `${current.title} · ${current.url}` });
    } catch (error) {
      if (error?.name !== "AbortError") notice("O browser não conseguiu partilhar; use Descarregar.", "warn");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": current.blob })]);
      notice("Imagem copiada.", "ok");
    } catch {
      notice("O browser não deixou copiar; use Descarregar.", "warn");
    }
  }

  function addButtons() {
    SHAREABLE.forEach(id => {
      // Um card com problema não pode deixar os seguintes sem botão.
      try { addButton(id); } catch (error) { console.error(`Sem botão de partilha em ${id}:`, error); }
    });
  }

  function addButton(id) {
    const card = document.querySelector(`.card[data-card-id="${id}"]`);
    const header = card?.querySelector(".ch");
    if (!header || header.querySelector(".cardimg-btn")) return;
    let right = header.querySelector(".ch-r");
    if (!right) {
      right = document.createElement("div");
      right.className = "ch-r";
      header.appendChild(right);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rbtn ico cardimg-btn";
    button.title = "Partilhar como imagem";
    button.setAttribute("aria-label", `Partilhar ${cardName(card)} como imagem`);
    button.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
    button.addEventListener("click", () => shareCard(card, button));
    right.appendChild(button);
  }

  /** Quem chega pelo link de um card vai lá ter, depois de os cards carregarem e a página assentar. */
  function scrollToSharedCard() {
    const card = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
    if (!card?.classList.contains("card")) return;
    if (card.classList.contains("profile-hidden")) window.setDashboardProfile?.("all");
    window.expandCard?.(card);
    card.scrollIntoView({ block: "center" });
  }

  function init() {
    addButtons();
    document.getElementById("cardImgSend")?.addEventListener("click", send);
    document.getElementById("cardImgCopy")?.addEventListener("click", copy);
    document.getElementById("cardImgSave")?.addEventListener("click", () => downloadBlob(current.blob, current.filename));
    document.getElementById("cardImgClose")?.addEventListener("click", () => document.getElementById("cardImgDialog").close());
    window.setTimeout(scrollToSharedCard, 2500);
  }

  window.cardShare = { SHAREABLE, fitCard, shareUrl, addButtons };
  // Sem esperar pelo "load": um iframe ou widget que o browser bloqueie atrasa-o indefinidamente.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
