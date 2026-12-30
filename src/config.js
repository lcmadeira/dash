/* ── Configurações centrais — separadas para fácil manutenção ── */
const CFG = {
  // IPMA — cidade padrão (Lisboa)
  IPMA_CITY_ID: 1110600,

  // Compatibilidade com fetch/proxy local em ambiente file://
  LOCAL_PROXY_PORT: 8000,

  // Opcional: URL base do Worker em worker/ (vazio mantém chamadas diretas).
  DATA_API_BASE: "https://dash-data-gateway.luiscarlosmadeira.workers.dev"
};

/* Períodos de referência dos fallbacks; rever quando os valores abaixo forem atualizados.
   `euribor` e `inf` são reescritos por scripts/update-fallbacks.mjs. */
/* Valores de 2027 (salário mínimo e transportes) só a partir de 1-1-2027, hora de Lisboa. */
const FROM_2027 = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }) >= "2027-01-01";
const STATIC_REFERENCE_POLICY = {
  euribor: { source: "BCE · médias mensais", observedAt: "2026-11-30", maxAgeDays: 75 },
  inf: { source: "INE/Eurostat · IHPC", observedAt: "2026-11-30", maxAgeDays: 120 },
  imob: { source: "INE · preços da habitação", observedAt: "2026-06-30", maxAgeDays: 540 },
  agri: { source: "Yahoo · futuros CBOT/ICE (reserva)", observedAt: "2026-12-30", maxAgeDays: 120 },
  rec: { source: "Tesouro EUA · valores de reserva", observedAt: "2026-12-29", maxAgeDays: 45 },
  "gas-eu": { source: "Yahoo · referência TTF", observedAt: "2026-11-30", maxAgeDays: 90 },
  /* Cards só com valores fixos: o selo passa a "Referência antiga" quando a data ultrapassa o limite. */
  div: { source: "Eurostat · valores fixos 2025", observedAt: "2026-10-21", maxAgeDays: 400 },
  "calendario-escolar": { source: "Calendário escolar 2026/27", observedAt: "2026-12-30", maxAgeDays: 210 },
  "erse-tarifas": { source: "ERSE · diretivas 3 e 6 de 2026", observedAt: "2026-12-15", maxAgeDays: 300 },
  "bce-taxas": { source: "BCE · taxas diretoras e Banco de Portugal · spread", observedAt: "2026-12-30", maxAgeDays: 60 },
  exp: { source: "INE · 12 meses até out 2026", observedAt: "2026-10-31", maxAgeDays: 400 },
  co2: { source: "Eurostat · valores fixos nov 2025–out 2026", observedAt: "2026-10-31", maxAgeDays: 455 },
  conflicts: { source: "ACLED/CFR/Crisis Group · revisto nov 2026", observedAt: "2026-11-23", maxAgeDays: 120 },
  smn: FROM_2027
    ? { source: "SMN 2027 · aguarda publicação", observedAt: "2027-01-01", maxAgeDays: 395 }
    : { source: "DL 139/2025 · SMN 2026", observedAt: "2026-01-01", maxAgeDays: 395 },
  /* Calendário: datas fixas Fed/BCE até 16-12-2027 (src/widgets/economic-calendar.js), revistas a 27-11-2026; fica "antiga" a 16-12-2027. observedAt nunca no futuro (dá "data inválida"). */
  cal: { source: "Fed, BCE e INE oficiais; restantes previstas", observedAt: "2026-11-27", maxAgeDays: 384 },
  cp: { source: "CP · horário Lisboa↔Évora", observedAt: "2026-12-13", maxAgeDays: 365 },
  transp: { source: `Tarifas de ${FROM_2027 ? 2027 : 2026}`, observedAt: `${FROM_2027 ? 2027 : 2026}-01-01`, maxAgeDays: 395 },
  tax: { source: "Portal das Finanças · prazos de 2027", observedAt: "2026-12-16", maxAgeDays: 400 },
  press: { source: "RSF 2026 · EIU 2025", observedAt: "2026-05-01", maxAgeDays: 400 },
};

/* Trimestre dos valores fixos do card imobiliário (src/cards/real-estate.js). Atualizar com os valores:
   a vigia diária (scripts/lib/data-freshness.mjs) lê daqui. */
const IMOB_REFERENCE_PERIODS = Object.freeze({ transactions: "Q3 2026", regions: "Q2 2026", municipalities: "Q2 2026", trend: "Q3 2026" });

/* Contratos da observação do fornecedor, separados da validade da cache local. */
const DATA_SOURCE_CONTRACTS = Object.freeze({
  ipma: { label: "IPMA", card: "weather", keyPrefix: "ipma_", maxObservationAgeMs: 36 * 60 * 60 * 1000 },
  fuel: { label: "API Aberta", card: "fuel", cacheKey: "fuel", maxObservationAgeMs: 72 * 60 * 60 * 1000 },
  fuel_es: { label: "MITECO/MINETUR", card: "fuel", cacheKey: "fuel_es", maxObservationAgeMs: 72 * 60 * 60 * 1000 },
  fx: { label: "Frankfurter/ExchangeRate-API", card: "fx", cacheKey: "fx", maxObservationAgeMs: 4 * 24 * 60 * 60 * 1000 },
  euribor_live_v1: { label: "BCE/EMMI", card: "euribor", cacheKey: "euribor_live_v1", maxObservationAgeMs: 75 * 24 * 60 * 60 * 1000 },
  inflation_eurostat_v2: { label: "Eurostat", card: "inf", cacheKey: "inflation_eurostat_v2", maxObservationAgeMs: 120 * 24 * 60 * 60 * 1000 },
  /* Cadência de cada fonte mais uma folga; a data é a da observação (ou a da consulta, se a fonte não a der). */
  holidays: { label: "date.nager.at", card: "hol", keyPrefix: "hols_", maxObservationAgeMs: 30 * 24 * 60 * 60 * 1000 },
  elec: { label: "OMIE", card: "elec", cacheKey: "elec_v3", maxObservationAgeMs: 48 * 60 * 60 * 1000 },
  airquality: { label: "Open-Meteo/CAMS", card: "airquality", keyPrefix: "aq_v4_", maxObservationAgeMs: 6 * 60 * 60 * 1000 },
  anpc: { label: "ANEPC", card: "anpc", cacheKey: "anpc_active_v1", maxObservationAgeMs: 6 * 60 * 60 * 1000 },
  carris: { label: "Carris Metropolitana", card: "transp", cacheKey: "carris_alerts_v1", maxObservationAgeMs: 24 * 60 * 60 * 1000 },
  sea: { label: "Open-Meteo Marine", card: "sea", cacheKey: "sea_v1", maxObservationAgeMs: 12 * 60 * 60 * 1000 },
  wage_eu: { label: "Eurostat", card: "smn", cacheKey: "wage_eu_v1", maxObservationAgeMs: 820 * 24 * 60 * 60 * 1000 },
  jobs: { label: "Eurostat", card: "jobs", cacheKey: "jobsgdp_v1", maxObservationAgeMs: 130 * 24 * 60 * 60 * 1000 },
  co2: { label: "Eurostat", card: "co2", cacheKey: "co2_eurostat_v1", maxObservationAgeMs: 130 * 24 * 60 * 60 * 1000 },
  div: { label: "Eurostat", card: "div", cacheKey: "div_eurostat_v1", maxObservationAgeMs: 250 * 24 * 60 * 60 * 1000 },
  /* Bolsas: cinco dias cobrem um fim de semana prolongado. */
  ttf: { label: "Yahoo · TTF=F", card: "gas-eu", cacheKey: "ttf_live_v1", maxObservationAgeMs: 5 * 24 * 60 * 60 * 1000 },
  agri: { label: "Yahoo · futuros", card: "agri", cacheKey: "agri_v3", maxObservationAgeMs: 5 * 24 * 60 * 60 * 1000 },
  psi20: { label: "Yahoo · Euronext", card: "psi20", cacheKey: "psi20_v2", maxObservationAgeMs: 5 * 24 * 60 * 60 * 1000 },
  mstats: { label: "Yahoo · índices e matérias-primas", card: "mstats", cacheKey: "mstats_v4", maxObservationAgeMs: 5 * 24 * 60 * 60 * 1000 },
  crypto: { label: "CoinGecko", card: "crypto", cacheKey: "cg", maxObservationAgeMs: 12 * 60 * 60 * 1000 },
  fng: { label: "Alternative.me", card: "fng", cacheKey: "fng_v4", maxObservationAgeMs: 72 * 60 * 60 * 1000 },
  /* Mundo e notícias: a data é a do acontecimento ou artigo mais recente. */
  air: { label: "ADS-B", card: "air", cacheKey: "air_v9", maxObservationAgeMs: 60 * 60 * 1000 },
  seis: { label: "IPMA/USGS", card: "seis", cacheKey: "seis_v10", maxObservationAgeMs: 72 * 60 * 60 * 1000 },
  geo: { label: "Crisis Group, GPF e BBC", card: "geo", cacheKey: "geo_v11", maxObservationAgeMs: 72 * 60 * 60 * 1000 },
  news_pt: { label: "Google News", card: "news-pt", cacheKey: "rss_pt", maxObservationAgeMs: 24 * 60 * 60 * 1000 },
  news_world: { label: "Google News", card: "news-world", cacheKey: "rss_world", maxObservationAgeMs: 24 * 60 * 60 * 1000 },
});

/* ── Datas de referência (automáticas) ── */
const now = new Date();
const mesAtual = now.getMonth();
const anoAtual = now.getFullYear();
const quarterAtual = Math.floor(mesAtual / 3) + 1;
const quarterAnterior = quarterAtual === 1 ? 4 : quarterAtual - 1;
const anoQuarterAnterior = quarterAtual === 1 ? anoAtual - 1 : anoAtual;

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const REF_DATE = {
  full: `${MESES[mesAtual]} ${anoAtual}`,
  quarter: `Q${quarterAtual}/${anoAtual}`,
  prevQuarter: `Q${quarterAnterior}/${anoQuarterAnterior}`
};

/* ── Euribor fallback (valores fixos quando API falha) ──
   `updated`, `hist` e `val`/`prev` de `rates` são gerados por scripts/update-fallbacks.mjs;
   o resto (bce, bceNext, peak, spreadBancario, cores) mantém-se à mão. ── */
const EURIBOR_FALLBACK = {
  // <auto:euribor-updated>
  updated: "Nov 2026",
  // </auto:euribor-updated>
  rates: [
    { term: "1M",  termFull: "1 Mês",    val: 2.471, prev: 2.436, color: "var(--c-sky)", hipot: false,
     desc: "Ref. produtos curtos, tesouraria" },
    { term: "3M",  termFull: "3 Meses",  val: 2.787, prev: 2.635, color: "var(--c-blue)", hipot: true,
     desc: "Crédito habitação revisão trimestral" },
    { term: "6M",  termFull: "6 Meses",  val: 3.033, prev: 2.975, color: "var(--c-violet)", hipot: true,
     desc: "Crédito habitação revisão semestral" },
    { term: "12M", termFull: "12 Meses", val: 3.314, prev: 3.239, color: "var(--c-purple)", hipot: true,
     desc: "Crédito habitação revisão anual" },
  ],
  hist: [
    // <auto:euribor-hist>
    ["Nov 26", 2.787, 3.033, 3.314], ["Out 26", 2.635, 2.975, 3.239],
    ["Set 26", 2.635, 2.922, 3.247], ["Ago 26", 2.513, 2.713, 2.954],
    ["Jul 26", 2.425, 2.647, 2.855], ["Jun 26", 2.339, 2.595, 2.798],
    ["Mai 26", 2.226, 2.536, 2.804], ["Abr 26", 2.175, 2.454, 2.747],
  // </auto:euribor-hist>
  ],
  bce: { dep: 2.75, refin: 2.90, margLend: 3.15 },
  peak: { val: 4.160, date: "Out 2023" },
  bceNext: {
    date: "4 Fev 2027", expectativa: "Dados-dependente",
    probCorte: 5, probPausa: 55, probSubida: 40,
    nota: "Subida de 25 pb a 17-12-2026 (3.ª do ano); o BCE não se comprometeu com a trajetória."
  },
  spreadBancario: {
    /* Spread médio dos novos contratos a taxa variável (Euribor 3/6/12M): Banco de Portugal,
       Relatório de Acompanhamento dos Mercados de Crédito 2025, publicado a 22-06-2026. */
    medio: 0.73, anterior: 0.89, ano: 2025,
    nota: "Spread médio dos novos contratos a taxa variável"
  }
};

/* ── Gás Natural PT: referências MIBGAS e tarifas reguladas ERSE ── */
const GAS_TARIFAS = {
  /* Tarifas transitórias de venda a clientes finais (mercado regulado), ano gás 2026-2027.
     Fonte: ERSE, comunicado "Tarifas e Preços de Gás Natural" de 1 jun 2026
     (https://www.erse.pt/media/aipj3ub0/comunicado-decis%C3%A3o-tarifas-g%C3%A1s-2026-2027.pdf).
     O comunicado não publica preços por kWh; usar só estes valores agregados. */
  erse: {
    gasYear: "2026-2027",
    validFrom: "2026-10-01",
    validTo: "2027-09-30",
    variationPct: 6.4, /* baixa pressão ≤ 10 000 m³/ano, face a 2025-2026 */
    bills: [
      { label: "Casal sem filhos", tier: "1.º escalão", kwhYear: 1610, monthly: 17.38, delta: 0.91 },
      { label: "Casal com dois filhos", tier: "2.º escalão", kwhYear: 3407, monthly: 32.53, delta: 1.62 }
    ],
    socialDiscountPct: 31.2,
    /* Atualização intercalar da energia (+0,002 €/kWh), Diretiva ERSE n.º 6/2026 de 15-12; variação face a dezembro. */
    update: {
      from: "2027-01-01",
      bills: [
        { label: "Casal sem filhos", tier: "1.º escalão", kwhYear: 1610, monthly: 17.71, delta: 0.33 },
        { label: "Casal com dois filhos", tier: "2.º escalão", kwhYear: 3407, monthly: 33.23, delta: 0.70 }
      ]
    },
    sourceUrl: "https://www.erse.pt/atividade/regulacao/tarifas-e-precos-gas-natural/",
    sourceLabel: "ERSE · tarifas de gás natural"
  },
  /* Reserva quando faltam o MIBGAS diário e o TTF: fechos de 2026-12-28 e 2026-12-29. */
  refDate: "29-12-2026",
  mibgasSpot: 64.23,
  mibgasPrev: 67.16,
  ttfSpot: 64.01,
  ttfPrev: 66.75,
  spread: 64.23 - 64.01,
};

/* ── IPMA — lista de cidades disponíveis ── */
/* IDs globalIdLocal oficiais do IPMA (api.ipma.pt/open-data/distrits-islands.json). */
const IPMA_CITIES = {
  1010500: "Aveiro",  1020500: "Beja",  1030300: "Braga",
  1040200: "Bragança",  1050200: "Castelo Branco",  1060300: "Coimbra",
  1070500: "Évora",  1080500: "Faro",  1090700: "Guarda",
  1100900: "Leiria",  1110600: "Lisboa",  1121400: "Portalegre",
  1131200: "Porto",  1141600: "Santarém",  1151200: "Setúbal",
  1151300: "Sines",  1160900: "Viana do Castelo",  1171400: "Vila Real",
  1182300: "Viseu",  2310300: "Funchal",  3420300: "Ponta Delgada"
};

/* ── IPMA — mapeamento meteorológico (id → [emoji, descrição]) ──
   Códigos oficiais: https://api.ipma.pt/open-data/weather-type-classe.json */
const IPMA_WX = {
  1: ["☀️", "Céu limpo"],
  2: ["🌤️", "Pouco nublado"],
  3: ["⛅", "Parcialmente nublado"],
  4: ["☁️", "Muito nublado"],
  5: ["🌥️", "Nuvens altas"],
  6: ["🌧️", "Aguaceiros"],
  7: ["🌦️", "Aguaceiros fracos"],
  8: ["🌧️", "Aguaceiros fortes"],
  9: ["🌧️", "Chuva ou aguaceiros"],
  10: ["🌦️", "Chuva fraca ou chuvisco"],
  11: ["🌧️", "Chuva forte"],
  12: ["🌧️", "Períodos de chuva"],
  13: ["🌦️", "Períodos de chuva fraca"],
  14: ["🌧️", "Períodos de chuva forte"],
  15: ["🌦️", "Chuvisco"],
  16: ["🌫️", "Neblina"],
  17: ["🌫️", "Nevoeiro ou nuvens baixas"],
  18: ["❄️", "Neve"],
  19: ["🌩️", "Trovoada"],
  20: ["⛈️", "Aguaceiros e trovoada possível"],
  21: ["🌨️", "Granizo"],
  22: ["🥶", "Geada"],
  23: ["⛈️", "Chuva e trovoada possível"],
  24: ["🌥️", "Nuvens convectivas"],
  25: ["🌥️", "Períodos de muito nublado"],
  26: ["🌫️", "Nevoeiro"],
  27: ["☁️", "Céu nublado"],
  28: ["🌨️", "Aguaceiros de neve"],
  29: ["🌨️", "Chuva e neve"],
  30: ["🌨️", "Chuva e neve"],
};

/* ── PSI20 · constituintes (actualizar fallbacks mensalmente) ── */
const PSI20_CONST = [
  {sym:"edp.ls",    yf:"EDP.LS",  label:"EDP",              ico:"⚡", sector:"Energia",      col:"var(--c-blue)", fallback:4.12,  fChg:-0.9},
  {sym:"galp.ls",   yf:"GALP.LS", label:"Galp",             ico:"🛢️", sector:"Energia",      col:"var(--c-amber)", fallback:11.34, fChg: 0.4},
  {sym:"jmt.ls",    yf:"JMT.LS",  label:"Jerónimo Martins", ico:"🛒", sector:"Distribuição", col:"var(--c-green)", fallback:16.80, fChg:-1.2},
  {sym:"bcp.ls",    yf:"BCP.LS",  label:"Millennium BCP",   ico:"🏦", sector:"Banca",        col:"var(--c-violet)", fallback:0.338, fChg: 1.8},
  {sym:"nos.ls",    yf:"NOS.LS",  label:"NOS",              ico:"📡", sector:"Telecom",      col:"var(--c-cyan)", fallback:3.72,  fChg: 0.2},
  {sym:"son.ls",    yf:"SON.LS",  label:"Sonae",            ico:"🏪", sector:"Distribuição", col:"var(--c-orange)", fallback:0.845, fChg:-0.5},
  {sym:"rene.ls",   yf:"RENE.LS", label:"REN",              ico:"🔌", sector:"Energia",      col:"var(--c-sky)", fallback:2.49,  fChg: 0.0},
  {sym:"ctt.ls",    yf:"CTT.LS",  label:"CTT",              ico:"📬", sector:"Serviços",     col:"var(--c-purple)", fallback:5.84,  fChg: 1.1},
];

/* ── Índices Europeus ── */
const EU_INDICES = [
  {sym:"^psi20",    yf:"PSI20.LS", label:"PSI 20",      flag:"🇵🇹", col:"var(--c-green)", fallback:9178,  fChg: 0.6},
  {sym:"^dax",      yf:"^GDAXI",   label:"DAX",         flag:"🇩🇪", col:"var(--c-blue)", fallback:22890, fChg: 0.3},
  {sym:"^cac",      yf:"^FCHI",    label:"CAC 40",      flag:"🇫🇷", col:"var(--c-violet)", fallback:8142,  fChg:-0.2},
  {sym:"^ibex",     yf:"^IBEX",    label:"IBEX 35",     flag:"🇪🇸", col:"var(--c-amber)", fallback:13120, fChg: 0.5},
  {sym:"^ftse",     yf:"^FTSE",    label:"FTSE 100",    flag:"🇬🇧", col:"var(--c-cyan)", fallback:8540,  fChg: 0.1},
  {sym:"^stoxx50e", yf:"^STOXX50E",label:"EURO STOXX",  flag:"🇪🇺", col:"var(--c-purple)", fallback:5480,  fChg: 0.2},
];

/* ── Inflação fallback (estático se API falhar) ── */
const INFLATION_FALLBACK = [
  // <auto:inflation>
  {m:"Nov 2026",pt:3.4,eu:3.7},
  {m:"Out 2026",pt:3.9,eu:4.0},
  {m:"Set 2026",pt:3.6,eu:3.8},
  {m:"Ago 2026",pt:3.6,eu:3.2},
  {m:"Jul 2026",pt:3.1,eu:3.0},
  {m:"Jun 2026",pt:3.1,eu:2.8},
  // </auto:inflation>
];

const IPMA_WIND = ["", "Fraco", "Fraco a mod.", "Moderado", "Forte", "Muito forte"];

const wxIPMA = (id) => IPMA_WX[id] || ["🌤️","—"];

// Backward compatibility: o restante código e handlers inline ainda esperam
// estes valores como globais clássicos acessíveis via `window`.
window.CFG = CFG;
window.STATIC_REFERENCE_POLICY = STATIC_REFERENCE_POLICY;
window.IMOB_REFERENCE_PERIODS = IMOB_REFERENCE_PERIODS;
window.DATA_SOURCE_CONTRACTS = DATA_SOURCE_CONTRACTS;
window.REF_DATE = REF_DATE;
window.EURIBOR_FALLBACK = EURIBOR_FALLBACK;
window.GAS_TARIFAS = GAS_TARIFAS;
window.IPMA_CITIES = IPMA_CITIES;
window.IPMA_WX = IPMA_WX;
window.IPMA_WIND = IPMA_WIND;
window.wxIPMA = wxIPMA;
window.PSI20_CONST = PSI20_CONST;
window.EU_INDICES = EU_INDICES;
window.INFLATION_FALLBACK = INFLATION_FALLBACK;
