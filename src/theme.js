/* global document, window, localStorage, location */
/* Tema claro/escuro. Corre no <head>, antes do primeiro desenho, para a página não piscar. */
(function () {
  const media = window.matchMedia?.("(prefers-color-scheme: light)");

  function storedPreference() {
    try { return JSON.parse(localStorage.getItem("dashboardConfig"))?.comfort?.theme || "auto"; }
    catch { return "auto"; }
  }

  const resolveTheme = pref => (pref === "light" || pref === "dark" ? pref : media?.matches ? "light" : "dark");

  /* Extensões como o Dark Reader voltariam a escurecer o tema claro. Pedir que não mexam quando o tema
     já é escuro ou quando «Claro» foi escolhido; no automático com sistema claro decide a extensão. */
  function lockDarkReader(lock) {
    const meta = document.querySelector('meta[name="darkreader-lock"]');
    if (lock && !meta) {
      const tag = document.createElement("meta");
      tag.name = "darkreader-lock";
      document.head.appendChild(tag);
    } else if (!lock) meta?.remove();
  }

  function applyTheme(pref) {
    const theme = resolveTheme(pref);
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#F4F6FA" : "#0C0E13");
    lockDarkReader(theme === "dark" || pref === "light");
    return theme;
  }

  window.resolveTheme = resolveTheme;
  window.applyTheme = applyTheme;
  /* Gráficos e widgets só mudam de cores ao recarregar: guarda o tema com que a página foi desenhada. */
  window.loadedTheme = applyTheme(storedPreference());
  media?.addEventListener?.("change", () => { if (storedPreference() === "auto") location.reload(); });
})();
