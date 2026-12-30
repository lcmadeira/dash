/*
 * De onde vêm os dados de cada card e como são vigiados. tests/card-sources.test.js falha se um card
 * não estiver aqui ou se faltar o que o tipo exige. Regras para cards novos: CLAUDE.md.
 *
 *   direto   chave de cache com limite de idade da observação (DATA_SOURCE_CONTRACTS ou src/cache.js)
 *   ficheiro data/*.json com regra em RULES (data-freshness.mjs)
 *   fixo     valor escrito no código: entrada em STATIC_REFERENCE_POLICY e linha em docs/verificador.md;
 *            reserva = só se mostra quando a fonte falha (senão tem de estar em STATIC_POLICY_KEYS);
 *            periodos = vigiado por período em STATIC_RULES (IMOB_REFERENCE_PERIODS)
 *   externo  widget de terceiros
 */
const direto = chave => ({ tipo: "direto", chave });
const ficheiro = nome => ({ tipo: "ficheiro", nome });
const fixo = (nome, opcoes = {}) => ({ tipo: "fixo", nome, ...opcoes });
const reserva = nome => fixo(nome, { reserva: true });
const externo = fornecedor => ({ tipo: "externo", fornecedor });

export const CARD_SOURCES = {
  weather: [direto("ipma_")],
  hol: [direto("hols_"), fixo("calendario-escolar")],
  fuel: [direto("fuel"), direto("fuel_es"), direto("fuel_evora"), ficheiro("fuel-forecast.json")],
  cabaz: [ficheiro("cabaz.json")],
  oil: [externo("TradingView")],
  "gas-eu": [direto("ttf_live_v1"), ficheiro("mibgas.json"), ficheiro("gas-storage.json"), reserva("gas-eu")],
  "gas-pt": [direto("mibgas_v1"), fixo("erse-tarifas")],
  elec: [direto("elec_v3")],
  airquality: [direto("aq_v4_")],
  anpc: [direto("anpc_active_v1")],
  dams: [ficheiro("dams.json")],
  euribor: [direto("euribor_live_v1"), reserva("euribor"), fixo("bce-taxas")],
  aforro: [ficheiro("aforro.json")],
  imob: [ficheiro("imob.json"), fixo("imob", { periodos: ["transactions", "regions", "municipalities", "trend"] })],
  fng: [direto("fng_v4")],
  rec: [ficheiro("treasury.json"), reserva("rec")],
  agri: [direto("agri_v3"), reserva("agri")],
  exp: [ficheiro("exports.json"), reserva("exp")],
  div: [direto("div_eurostat_v1"), reserva("div")],
  air: [direto("air_v9")],
  seis: [direto("seis_v10")],
  ormuz: [direto("ormuz_v3")],
  smn: [ficheiro("salarios.json"), direto("wage_eu_v1"), fixo("smn")],
  transp: [fixo("transp"), fixo("cp"), direto("carris_alerts_v1")],
  lottery: [ficheiro("lottery.json")],
  tax: [fixo("tax")],
  sea: [direto("sea_v1")],
  jobs: [direto("jobsgdp_v1")],
  finance: [externo("TradingView")],
  psi20: [direto("psi20_v2")],
  heatmap: [externo("TradingView")],
  fx: [direto("fx")],
  crypto: [direto("cg")],
  inf: [direto("inflation_eurostat_v2"), reserva("inf")],
  mstats: [direto("mstats_v4")],
  cal: [fixo("cal")],
  conflicts: [fixo("conflicts")],
  geo: [direto("geo_v11")],
  co2: [direto("co2_eurostat_v1"), reserva("co2")],
  press: [fixo("press")],
  "news-pt": [direto("rss_pt")],
  "news-world": [direto("rss_world")],
};

/* O que ainda não cumpre a regra ("card fonte (motivo)"). A auditoria esvazia esta lista; não acrescentar. */
export const PENDENTE = [
  "hol hols_ (sem limite de idade)",
  "hol calendario-escolar (sem data de referência)",
  "gas-eu ttf_live_v1 (sem limite de idade)",
  "gas-pt erse-tarifas (sem data de referência)",
  "elec elec_v3 (sem limite de idade)",
  "airquality aq_v4_ (sem limite de idade)",
  "anpc anpc_active_v1 (sem limite de idade)",
  "euribor bce-taxas (sem data de referência)",
  "fng fng_v4 (sem limite de idade)",
  "agri agri_v3 (sem limite de idade)",
  "div div_eurostat_v1 (sem limite de idade)",
  "air air_v9 (sem limite de idade)",
  "seis seis_v10 (sem limite de idade)",
  "smn wage_eu_v1 (sem limite de idade)",
  "transp carris_alerts_v1 (sem limite de idade)",
  "sea sea_v1 (sem limite de idade)",
  "jobs jobsgdp_v1 (sem limite de idade)",
  "psi20 psi20_v2 (sem limite de idade)",
  "crypto cg (sem limite de idade)",
  "mstats mstats_v4 (sem limite de idade)",
  "geo geo_v11 (sem limite de idade)",
  "co2 co2_eurostat_v1 (sem limite de idade)",
  "news-pt rss_pt (sem limite de idade)",
  "news-world rss_world (sem limite de idade)",
];
