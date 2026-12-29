/* WebMCP: ferramentas só de leitura para agentes de IA no browser (document.modelContext).
   Expõem os conjuntos de dados estáticos publicados em data/*.json (os mesmos que os cards usam),
   com fonte e data de observação. Num browser sem WebMCP não faz nada. */
(function (root) {
  "use strict";

  const DATASETS = {
    dams: { file: "data/dams.json", title: "Barragens (SNIRH/APA)", description: "Armazenamento das albufeiras por bacia hidrográfica no fim do último mês publicado, com média histórica do mês e total ponderado pela capacidade (%)." },
    cabaz: { file: "data/cabaz.json", title: "Cabaz alimentar DECO PROteste", description: "Valor semanal do cabaz alimentar DECO PROteste (EUR), lido das notícias da Lusa; uma entrada por semana." },
    aforro: { file: "data/aforro.json", title: "Certificados de Aforro (IGCP)", description: "Taxa de juro bruta mensal dos Certificados de Aforro Série F para novas subscrições (%), com histórico recente, e taxas fixas por ano dos Certificados do Tesouro série 5 (campo ct)." },
    lottery: { file: "data/lottery.json", title: "Euromilhões e Totoloto (Santa Casa)", description: "Último sorteio de cada jogo: chave, data, previsão do próximo 1.º prémio e tabela de prémios (EUR)." },
    treasury: { file: "data/treasury.json", title: "Curva do Tesouro dos EUA (10Y−2Y)", description: "Spread 10Y−2Y da curva do Tesouro dos EUA (pontos percentuais), últimos 90 dias de mercado." },
    salarios: { file: "data/salarios.json", title: "Salário médio (INE)", description: "Remuneração bruta mensal média por trabalhador em Portugal (INE, série 0011130), trimestral desde 2017, com médias anuais e variação homóloga." },
    imob: { file: "data/imob.json", title: "Habitação (INE)", description: "Valor mediano por m2 das vendas de alojamentos familiares nos últimos 12 meses (INE), total, novos e existentes, trimestral." },
    exports: { file: "data/exports.json", title: "Exportações de bens (INE)", description: "Exportações portuguesas de bens nos últimos 12 meses por destino e por grupo de produtos (EUR)." },
    "gas-storage": { file: "data/gas-storage.json", title: "Reservas de gás na UE (GIE AGSI)", description: "Percentagem de enchimento das reservas de gás natural da UE e de sete países (DE, IT, FR, NL, ES, AT, PL), com o mesmo dia um ano antes. Fonte: GIE AGSI (identificação obrigatória)." },
    mibgas: { file: "data/mibgas.json", title: "Preço do gás no MIBGAS", description: "Preço diário do gás natural no mercado ibérico (PVB, produto D+1, EUR/MWh), com o dia anterior e a série dos últimos 90 dias." },
  };

  // Resultado no formato de conteúdo MCP (texto JSON); o WebMCP serializa qualquer valor JSON.
  const asContent = value => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

  async function readDataset(name, { fetchImpl = root.fetch, baseUrl = root.document?.baseURI } = {}) {
    // Object.hasOwn: nomes herdados ("toString", "__proto__") não são conjuntos de dados.
    const dataset = typeof name === "string" && Object.hasOwn(DATASETS, name) ? DATASETS[name] : null;
    if (!dataset) throw new TypeError(`Conjunto de dados desconhecido: ${name}. Válidos: ${Object.keys(DATASETS).join(", ")}`);
    const url = new URL(dataset.file, baseUrl).href;
    const response = await fetchImpl(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Não foi possível ler ${dataset.file} (HTTP ${response.status})`);
    const data = await response.json();
    const meta = data && typeof data === "object" ? data._meta || {} : {};
    return { dataset: name, title: dataset.title, url, source: meta.source || null, observedAt: meta.observedAt ?? null, data };
  }

  function webmcpTools(options = {}) {
    return [
      {
        name: "list_portugal_datasets",
        title: "Listar dados de Portugal",
        description: "Lista os conjuntos de dados de Portugal publicados pelo painel 'Portugal hoje' (barragens, cabaz alimentar, Certificados de Aforro, salário médio, habitação, exportações), com descrição e URL.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true },
        execute: async () => asContent(Object.entries(DATASETS).map(([id, d]) => ({
          id, title: d.title, description: d.description, url: new URL(d.file, options.baseUrl ?? root.document?.baseURI).href,
        }))),
      },
      {
        name: "get_portugal_dataset",
        title: "Ler dados de Portugal",
        description: "Devolve um conjunto de dados de Portugal do painel 'Portugal hoje' em JSON, com a fonte oficial e a data de observação (_meta). Usar list_portugal_datasets para ver os disponíveis.",
        inputSchema: {
          type: "object",
          properties: { dataset: { type: "string", enum: Object.keys(DATASETS), description: "Identificador do conjunto de dados." } },
          required: ["dataset"],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: true, untrustedContentHint: false },
        execute: async input => asContent(await readDataset(input?.dataset, options)),
      },
    ];
  }

  /** Regista as ferramentas se o browser expuser document.modelContext; devolve quantas foram pedidas. */
  function registerWebMcpTools(modelContext = root.document?.modelContext, options = {}) {
    if (!modelContext || typeof modelContext.registerTool !== "function") return 0;
    let count = 0;
    for (const tool of webmcpTools(options)) {
      try {
        const pending = modelContext.registerTool(tool);
        if (pending && typeof pending.catch === "function") pending.catch(() => {});
        count += 1;
      } catch {
        // Implementação diferente da esperada: ignora para não afetar o resto da página.
      }
    }
    return count;
  }

  root.WEBMCP_DATASETS = DATASETS;
  root.webmcpTools = webmcpTools;
  root.registerWebMcpTools = registerWebMcpTools;
  registerWebMcpTools();
})(typeof window !== "undefined" ? window : globalThis);
