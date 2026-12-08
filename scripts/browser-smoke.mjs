import { chromium } from "playwright";

const dashboardUrl = process.env.DASHBOARD_URL || "https://lcmadeira.github.io/dash/";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.hostname === new URL(dashboardUrl).hostname ? route.continue() : route.abort();
  });

  const response = await page.goto(dashboardUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
  if (!response?.ok()) throw new Error(`Dashboard respondeu HTTP ${response?.status() ?? "sem resposta"}`);
  // Está dentro de um <details> fechado: existe mas não é visível.
  await page.waitForSelector("#dataOverviewItems", { state: "attached", timeout: 15000 });
  await page.waitForFunction(() => {
    const items = document.getElementById("dataOverviewItems");
    return items && !items.textContent.includes("A recolher estado dos cards");
  }, { timeout: 15000 });

  const result = await page.evaluate(() => ({
    title: document.title,
    cardCount: document.querySelectorAll("#main-grid .card").length,
    hasBriefing: Boolean(document.querySelector("#briefingBody")),
    hasStatus: Boolean(document.querySelector("#dataOverviewItems")?.textContent.trim()),
  }));
  if (!result.title.includes("Portugal hoje") || result.cardCount < 20 || !result.hasBriefing || !result.hasStatus) {
    throw new Error(`Inicialização incompleta: ${JSON.stringify(result)}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await page.evaluate(() => {
    const overview = document.getElementById("dataOverview");
    return {
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      overviewWidth: overview?.getBoundingClientRect().width || 0,
      historyVisible: Boolean(document.getElementById("dataSourceHistory")),
    };
  });
  if (mobile.documentWidth > mobile.viewportWidth || mobile.overviewWidth > mobile.viewportWidth || !mobile.historyVisible) {
    throw new Error(`Layout mobile com overflow ou conteúdo ausente: ${JSON.stringify(mobile)}`);
  }
  if (pageErrors.length) throw new Error(`Erros JavaScript na página: ${pageErrors.join(" | ")}`);
  console.log(`Browser smoke OK: ${result.cardCount} cards, briefing, estado de dados e viewport mobile sem overflow.`);
} finally {
  await browser.close();
}
