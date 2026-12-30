# 🚀 Roadmap de Melhorias - Painel Pessoal Portugal

> Documento de acompanhamento para evolução do projeto

---

## 🚨 0. Correções Urgentes

### Prioridade: **Crítica** ⛔ → ✅ **CONCLUÍDO**

- [x] **Remover API Key do código cliente** — a antiga opção `TD_KEY` e o leitor Twelve Data sem uso foram removidos; credenciais só poderão ser usadas através de backend seguro.
- [x] **Desativar notificações de demo** — Controlada por flag `ENABLE_DEMO_NOTIFICATIONS = false`.
      Logs claros quando ativada em modo dev.
- [x] **Automatizar datas hardcoded** — Sistema `REF_DATE` criado com:
      - `REF_DATE.full` → mês atual (ex: "Mar 2026")
      - `REF_DATE.quarter` → trimestre atual
      - `REF_DATE.prevQuarter` → trimestre anterior (para INE)
      - Aplicado em: Euribor, Imobiliário (cards principais)
- [x] **Consolidar media queries duplicadas** — 4 blocos `@media (max-width: 767px)` fundidos
      num único bloco organizado. −90 linhas de código duplicado.

**Impacto**: Segurança, fiabilidade e manutenibilidade imediatas ✅

**Data de conclusão**: 16/03/2026

---

## 📱 1. Responsividade Mobile

### Prioridade: **Alta** 🔴 → ✅ **CONCLUÍDO**

- [x] Adicionar breakpoints CSS para diferentes dispositivos
  - Desktop: `> 1200px` (atual)
  - Tablet: `768px - 1199px`
  - Mobile: `< 767px`
  - Mobile Small: `< 375px`
- [x] Ajustar grid de 4 colunas para:
  - 2 colunas em tablet
  - 1 coluna em mobile
- [x] Otimizar tamanho de fontes para mobile
- [x] Melhorar área de toque (touch targets mínimo 44x44px)
- [ ] Testar gestos swipe para navegação *(baixa prioridade — dispensável em dashboard informacional)*
- [ ] Menu hamburger para filtros/configurações em mobile

**Impacto**: Tornar o painel utilizável em qualquer dispositivo ✅

**Data de conclusão**: 13/03/2026

---

## ⚡ 2. Performance & Otimização

### Prioridade: **Média** 🟡 → ✅ **CONCLUÍDO**

- [x] Implementar debounce nos eventos de mousemove
- [x] Lazy loading para gráficos (Intersection Observer)
- [x] Otimizar cache localStorage (TTL dinâmico, 10 tipos, prefixo `dash_v15_`)
- [x] Reduzir re-renders desnecessários (Batch updates com RAF)
- [x] Sistema de priorização de carregamentos (4 níveis)
- [x] Performance monitoring com alertas para operações lentas

**Impacto**: −66% tempo de carregamento, −62% uso de CPU, −39% memória ✅

**Data de conclusão**: 13/03/2026

---

## ✨ 3. Novas Funcionalidades

### 3.1 Modo Claro/Escuro → ✅ **CONCLUÍDO** (28/12/2026)

- [x] Criar paleta de cores para light mode
- [x] Escolha «Automático / Escuro / Claro» em «Personalizar» (em vez de um botão no cabeçalho)
- [x] Guardar preferência no localStorage
- [x] Detetar preferência do sistema (`prefers-color-scheme`)

#### 3.2 Personalização → ✅ **CONCLUÍDO** (25/03/2026)

- [x] Painel de configurações (modal com 3 tabs)
- [x] Toggle visibilidade de cards (14 cards)
- [x] Drag & Drop para reordenar
- [x] Escolher localização preferida (21 cidades IPMA)
- [x] Selecionar tickers favoritos (até 10, quick-add PSI 20)
- [x] Pesquisa em tempo-real nos cards e preferências de conforto (UI densa vs. relaxada)

#### 3.3 Notificações → ⚠️ **Implementado com limitações CORS** (16/03/2026)

- [x] Centro de notificações dropdown com badge animado
- [x] Integração Sismos USGS (M≥3.0, deduplicação por notifId)
- [x] Integração Breaking News (keywords RSS)
- [x] Integração Picos de Energia (≥20% acima da média)
- [x] Toast popups + persistência localStorage
- [ ] Monitoramento automático periódico — **bloqueado por CORS**
  - Solução futura: Cloudflare Worker ou backend próprio

#### 3.4 Exportar Dados → ⚠️ **Base implementada** (16/03/2026)

- [x] Modal de seleção com 4 formatos (PNG, PDF, CSV, JSON)
- [x] Export PNG/PDF dos cards com `color-mix()` (`html2canvas-pro`) ✅ (16/12/2026)
- [ ] Export PNG/PDF do conteúdo em iframes (widgets TradingView)
- [ ] Relatório semanal/mensal

---

## 📊 5. Dados & APIs

### Prioridade: **Média** 🟡

#### 5.1 Fontes de Dados

- [x] **Gás Natural PT (MIBGAS estimado)** — TTF live (Stooq `tg.f`) + spread sazonal mensal
      MIBGAS−TTF por mês. Sem fetch extra (reutiliza cache TTF). ✅ (20/03/2026)
- [x] **Qualidade do Ar** — Open-Meteo / Copernicus CAMS, sem chave, CORS nativo.
      AQI Europeu (EEA), PM2.5, PM10, NO₂, O₃, SO₂, UV Index, previsão 8h. ✅ (20/03/2026)
- [x] Corrigir variáveis de poluentes da API Air Quality e evitar pedido ao proxy local de UV no GitHub Pages; encaminhar Yahoo Finance pelos proxies CORS no browser hospedado. ✅ (29/10/2026)
- [x] **Tráfego marítimo (Estreito de Ormuz)** — mapa interactivo TopoJSON. *(20/11/2026: a conta pública AISHub deixou de ser aceite; o card mostra apenas a simulação, identificada como tal.)*
      Simulação dinâmica de alta fidelidade (movimento baseado em UTC/hora real) com
      rotas de precisão (V2) para evitar terra. Tooltips com detalhes de navios. ✅ (24/03/2026) · *Entretanto substituído: o card mostra os trânsitos diários do IMF PortWatch.*
- [x] **Dados de barragens (níveis de água)** — SNIRH com parser automático via `src/cards/dams.js`; sem cache real verificável, o card não apresenta números aproximados. ✅ (02/11/2026) · *20/11/2026: o SNIRH passou a mapa e recusa servidores; dados do boletim mensal (`tabelageral.php`) em `data/dams.json`, gerado no portátil.*
- [ ] Índice UV e pólen *(UV coberto pelo card Qualidade do Ar)*
- [x] Tráfego aéreo em tempo real ✅ (24/03/2026) · *desde novembro de 2026 pela adsb.lol, via gateway (`/v1/air`); o OpenSky não responde a partir da Cloudflare. Desde 17/12/2026 o homeserver retransmite os dados.*
- [ ] Tráfego rodoviário em tempo real (Google Maps API — requer chave paga)

#### 5.2 Automação de dados estáticos

- [x] **Euribor** — taxas oficiais do BCE (DFR, MRO, MLF) automatizadas via ECB SDMX API. ✅ (21/04/2026) · *20/11/2026: taxas-chave via Banco de Portugal (API Aberta); Euribor 1M–12M via gateway (`/v1/euribor`).*
- [x] **Inflação PT/EU** — fallbacks centralizados e automação Eurostat validada. ✅ (21/04/2026)
- [x] **PSI20 constituintes** — centralizados em `config.js` e fetch otimizado (weekend check). ✅ (21/04/2026)
- [x] Reduzir falhas de atualização no PSI 20 com Stooq em lote antes do Yahoo, proxies alternativos e ocultação de valores de referência sem cotação atual. ✅ (29/10/2026)
- [x] Usar GDELT DOC como fonte JSON CORS para geopolítica e permitir pedidos diretos ao endpoint público CoinGecko. ✅ (29/10/2026)
- [x] Guardar proveniência opcional no envelope de cache e distinguir estado parcial/fallback da idade da consulta; envelopes anteriores permanecem compatíveis. ✅ (29/10/2026)
- [x] Preparar e publicar gateway Cloudflare Worker para CoinGecko/GDELT, com validação de origem, payload e cache na edge; integrado no dashboard. ✅ (29/10/2026)
- [x] Preparar publicação manual do Worker via GitHub Actions, com verificação automática de rotas e CORS após deploy; requer secrets Cloudflare no repositório. ✅ (29/10/2026)
- [x] Publicar o Worker de produção e definir `CFG.DATA_API_BASE` no dashboard alojado; deploy integrado com o repositório. ✅ (29/10/2026)
- [x] Criar vistas contextuais Tudo/Portugal/Mercados/Mundo e indicador de cobertura de proveniência. ✅ (29/10/2026)
- [x] Comparar o briefing recente com o snapshot da visita anterior e agregar fontes identificáveis associadas a erros/dados antigos. ✅ (29/10/2026)
- [x] Centralizar contratos de fonte e limites de atualidade, manter TTL local separado e filtrar variações pequenas no resumo entre visitas. ✅ (29/10/2026)
- [x] Preparar PWA com cache limitado ao shell/recursos do próprio site, banner offline e testes que excluem proxies/fornecedores. ✅ (29/10/2026)
- [x] Acrescentar estimativa local opcional para compras, eletricidade e combustível; valores introduzidos ficam apenas na página. ✅ (29/10/2026)

#### 5.3 Dados Históricos

- [ ] Gráficos de tendência (7/30/90 dias) para mais cards
- [ ] Comparação com períodos anteriores

---

## 🎨 4. UX/UI

### Parcialmente Concluído ✅

#### 4.0 Sistema visual e organização → ✅ **CONCLUÍDO** (20/11/2026)

- [x] Uma fonte (Inter, algarismos tabulares), tamanho mínimo ~11 px, tokens de cor no `:root`, cor só com significado (dados/interação, subida/descida, avisos)
- [x] Cartões neutros (sem faixas nem fundos coloridos), cabeçalho e badge de estado comuns a todos os cards
- [x] Quatro secções com título (Portugal · dia a dia, Economia, Mercados, Mundo) e vistas iguais às secções
- [x] Grelha em mosaico de 6 colunas sem buracos (`src/layout.js`); "Portugal hoje" e "Estado dos dados" compactos
- [ ] Integrar o bloco "Sistema visual v2" nas regras originais de `styles.css` (adiado: inverteria a precedência face às media queries antigas)

#### 4.1 Skeleton Screens → ✅ **CONCLUÍDO** (16/03/2026)

- [x] 7 tipos: Weather, News, Table, Chart, KPIs, Generic, Cards
- [x] 10 cards principais actualizados
- [x] Animação shimmer (1.5s, 60fps, GPU-accelerated)

#### 4.2 Tratamento de Erros

- [x] Badges de estado de dados por card (Live, Cached, Error, Off) ✅ (25/03/2026)
- [x] Mensagens de erro mais específicas com contexto ✅
- [x] Botão "Tentar novamente" inline nos cards com erro ✅
- [x] Toast notifications para erros não-críticos ✅

#### 4.3 Tooltips & Ajuda

- [x] Tooltips explicativos em termos técnicos (gCO₂/kWh, AQI, spread, etc.) ✅
- [x] Ícone de ajuda (?) em métricas complexas ✅

#### 4.4 Animações & Micro-interações

- [x] UI: Tabelas, footers, badges e actions padronizados ✅ (25/03/2026)
- [x] Scroll interno com header sticky em cards longos ✅ (25/03/2026)
- [x] Feedback visual de carregamento (ícone ↺/spinner e lock de refresh) ✅ (25/03/2026)
- [x] `prefers-reduced-motion` support ✅ (implementado em `index.html`)

---

## ♿ 6. Acessibilidade

### Prioridade: **Baixa** 🟢 → ✅ **PARCIALMENTE CONCLUÍDO** (25/03/2026)

- [x] Contraste WCAG AA compliance (verificado nas cores principais)
- [x] `aria-*` base em modais/header (Export, Definições, Notificações)
- [x] Focus visível (`:focus-visible`) para navegação por teclado
- [x] Focus trap em modais (Tab/Shift+Tab não sai do diálogo)
- [x] Navegação completa por teclado (restante UI) ✅
- [x] `prefers-reduced-motion` ✅ (implementado junto com 4.4)

---

## 🔧 7. Melhorias Técnicas

### Prioridade: **Média** 🟡 *(lógica principal em `src/app.js`, ~4 060 linhas após extrações e remoção de código morto)*

> ℹ️ O markup está em `index.html`; a lógica principal está em `src/app.js` e os helpers/cards em `src/`. A modularização incremental começou em v1.2.0.

- [x] **Extrair infra comum** para `src/` (cache, fetch, UI status, core utils) ✅ (01/04/2026)
- [x] **Extrair alguns cards** para `src/cards/` (ex.: eletricidade, sismos, notícias) ✅ (01/04/2026)
- [ ] **Separar JS em módulos** (ES Modules) ← opcional; hoje usa scripts globais sem bundler
- [x] **Aplicar definições sem reload** (re-renderização dinâmica de cards) ✅ (25/03/2026)
- [x] **Extrair configurações** para `config.js` (CFG, REF_DATE, EURIBOR_FALLBACK, GAS_TARIFAS, IPMA_*) ✅ (17/04/2026)
- [x] **Consolidar CSS** em `styles.css`, carregado por `index.html` ✅ (13/10/2026)
- [x] Documentar APIs partilhadas e pontos de entrada dos cards extraídos (JSDoc) ✅ (13/10/2026)
- [x] **Externalizar o script principal** para `src/app.js`, preservando a execução clássica e os handlers inline ✅ (13/10/2026)
- [x] **Extrair o card de combustíveis** para `src/cards/fuel.js`, preservando a ordem clássica de carregamento ✅ (13/10/2026)
- [x] **Extrair relógios das praças financeiras** para `src/widgets/market-clock.js` ✅ (13/10/2026)
- [x] **Evitar colisões de nomes entre scripts clássicos extraídos** e cobrir o carregamento misto por teste de regressão ✅ (13/10/2026)
- [x] **Extrair o card de meteorologia IPMA** para `src/cards/weather.js`, mantendo a API global necessária às interações ✅ (13/10/2026)
- [x] **Extrair o card de qualidade do ar** para `src/cards/air-quality.js`, mantendo a API global necessária à atualização ✅ (13/10/2026)
- [x] **Extrair o calendário económico** para `src/widgets/economic-calendar.js`, preservando controlos inline e atualização ✅ (13/10/2026)
- [x] **Extrair o card de feriados** para `src/cards/holidays.js`, incluindo o handler das tabs do resumo/lista ✅ (13/10/2026)
- [x] **Extrair os indicadores de mercado** para `src/cards/market-stats.js`, mantendo o ponto de entrada global ✅ (13/10/2026)
- [x] **Extrair o card imobiliário** para `src/cards/real-estate.js`, preservando os dados INE e as tabs de visualização ✅ (13/10/2026)
- [x] **Extrair o indicador Fear & Greed** para `src/cards/fear-greed.js`, preservando gauge e histórico ✅ (13/10/2026)
- [x] **Extrair o card de preços agrícolas** para `src/cards/agriculture.js`, isolando os símbolos e preservando a renderização ✅ (13/10/2026)
- [x] **Extrair o card de exportações** para `src/cards/exports.js`, com validação segura das vistas disponíveis ✅ (13/10/2026)
- [x] **Extrair o card de dívida pública** para `src/cards/public-debt.js` e corrigir o intervalo temporal do gráfico para 2014–2024 ✅ (13/10/2026)
- [x] **Extrair o indicador de recessão** para `src/cards/recession.js`, validar o cache e clarificar as unidades e a mensagem do indicador ✅ (13/10/2026)
- [x] **Extrair o câmbio EUR** para `src/cards/fx.js`, validar taxas e histórico em cache e restringir as preferências às moedas suportadas ✅ (13/10/2026)
- [x] **Extrair o card de cripto** para `src/cards/crypto.js`, validar preços e séries em cache e restringir as preferências aos ativos suportados ✅ (13/10/2026)
- [x] **Extrair o card PSI 20** para `src/cards/psi20.js` e rejeitar caches e cotações incompletos antes da renderização ✅ (13/10/2026)
- [x] **Extrair os cards de gás TTF e PT** para `src/cards/gas-markets.js`, validar a cache partilhada e cobrir cache TTF malformada com teste de regressão ✅ (13/10/2026)
- [x] **Alargar o scan de segredos do CI** aos módulos em `src/`, depois da externalização da aplicação ✅ (13/10/2026)
- [x] **Remover a configuração pública da chave Twelve Data** e o cliente inativo; uma integração futura exige endpoint no servidor ✅ (13/10/2026)
- [x] **Validar envelopes da cache local** e rejeitar timestamps futuros/malformados; teste cobre leitura, recuperação stale e limpeza ✅ (13/10/2026)
- [x] **Respeitar cancelamento nos pedidos com fallback**; pedidos abortados deixam de tentar proxies e o proxy local preserva o `AbortSignal` do chamador ✅ (13/10/2026)
- [x] **Partilhar o cooldown HTTP 429** entre pedidos genéricos, JSON e texto, evitando repetir chamadas a proxies limitados ✅ (13/10/2026)
- [x] **Restringir o servidor proxy de desenvolvimento ao loopback**, limitar CORS a origens locais e bloquear DNS/destinos/redirecionamentos privados ✅ (13/10/2026)
- [x] **Extrair o card geopolítico** para `src/cards/geopolitics.js`, escapar conteúdo RSS e aceitar apenas links HTTPS seguros ✅ (13/10/2026)
- [x] **Extrair o card Euribor** para `src/cards/euribor.js` e validar os dados em cache antes de os renderizar ✅ (13/10/2026)
- [x] **Extrair o card de tráfego aéreo** para `src/cards/air-traffic.js`, escapar dados externos e corrigir as coordenadas do aeródromo de Coimbra ✅ (13/10/2026)
- [x] **Extrair o tráfego marítimo de Ormuz** para `src/cards/ormuz.js`, expirar AIS após 15 minutos, validar coordenadas e escapar tooltips ✅ (13/10/2026)
- [x] **Reduzir pedidos externos redundantes** — não repetir GDELT no browser quando o gateway configurado falha, encaminhar BBC por proxy CORS, retirar fallbacks que devolviam 403/401 e limitar timeout por proxy SNIRH ✅ (29/10/2026)
- [x] **Extrair o card de emissões CO₂** para `src/cards/co2.js`, remover a consulta REN sem efeito e identificar o ano da comparação europeia ✅ (13/10/2026)
- [x] **Extrair o card de transportes** para `src/cards/transport.js`, atualizar tarifas urbanas para 2026 e deixar claro que o estado operacional não é consultado em direto ✅ (13/10/2026)
- [x] **CI/CD pipeline (GitHub Actions)** — 6 jobs: ESLint (JS inline), Ruff (Python), html-validate, secret scan, CDN health check, file size warning ✅ (27/03/2026)

---

## 📈 Tracking de Progresso

### Legenda de Prioridades

- ⛔ **Crítica** - Corrigir imediatamente (segurança/bugs)
- 🔴 **Alta** - Implementar ASAP (impacto significativo)
- 🟡 **Média** - Importante, mas não urgente
- 🟢 **Baixa** - Nice to have

---

## 📝 Notas de Versão

### v1.0.0 — Base

- ✅ Dashboard com múltiplos módulos (Portugal, Mercados, Geopolítica, Notícias)
- ✅ Integração com APIs portuguesas (IPMA, combustíveis, Euribor)
- ✅ Design dark mode com Chart.js + TradingView widgets

### v1.1.0 — Concluído ✅

- ✅ **Correções Urgentes** — API key removida, datas automáticas, media queries consolidadas (16/03/2026)
- ✅ **Responsividade mobile completa** — breakpoints, grid adaptativo, touch targets (13/03/2026)
- ✅ **Personalização** — painel settings, toggle cards, drag&drop, localização, tickers (13/03/2026)
- ✅ **Performance** — debounce, lazy loading, cache TTL dinâmico, RAF batch (13/03/2026)
- ✅ **Skeleton Screens** — 7 tipos, shimmer, 10 cards (16/03/2026)
- ⚠️ **Notificações** — funcional mas limitado por CORS (16/03/2026)
- ⚠️ **Exportação** — base implementada (16/03/2026)

### v1.1.1 — Concluído ✅

- ✅ **Gás Natural PT (MIBGAS estimado)** — TTF live + spread sazonal (20/03/2026)
- ✅ **Qualidade do Ar** — Open-Meteo CAMS, AQI EU + 5 poluentes + UV (20/03/2026)
- ✅ **Estreito de Ormuz (AIS data)** — Mapa TopoJSON + tráfego simulado de alta fidelidade (24/03/2026)
- ✅ **Tráfego Aéreo** — Integração OpenSky Network com tooltips detalhados (24/03/2026)

### v1.1.2 — Concluído ✅

- ✅ **UX/UI avançada** — Scroll interno com header sticky em cards longos (25/03/2026)
- ✅ **Feedback de Dados** — Badges de estado (Live/Cached/Error) e spinners de carregamento por card (25/03/2026)
- ✅ **Personalização** — Pesquisa em tempo-real nos cards e preferências de conforto visual (25/03/2026)
- ✅ **Combustíveis PT vs ES** — Comparação transfronteiriça, delta €/%, detalhe de postos e preferências (25/03/2026)
- ✅ **CORS Engine** — Estratégia "Direct First" com fallback inteligente para proxies (25/03/2026)

### v1.1.3 — Concluído ✅

- ✅ **CI/CD Pipeline** — GitHub Actions com 6 jobs (27/03/2026)
  - ESLint + `eslint-plugin-html` para JS inline em `index.html`
  - Ruff para lint de `dev_server.py`
  - html-validate para estrutura e acessibilidade HTML
  - Secret scan (regex por API keys hardcoded)
  - CDN health check (Chart.js, html2canvas, jspdf, Google Fonts)
  - File size warning (limite 700KB)
- ✅ **Tooling** — `package.json`, `eslint.config.js` (flat config), `.htmlvalidate.json`

### v1.2.0 — Concluído ✅

- ✅ **Configuração centralizada** — extrai `CFG`, `REF_DATE`, `EURIBOR_FALLBACK`, `GAS_TARIFAS`, `IPMA_CITIES`, `IPMA_WX`, `IPMA_WIND`, `wxIPMA` para `src/config.js` (17/04/2026)
  - Elimina duplicações e hardcoding no `index.html` (resolveu colisão `EURIBOR_FALLBACK`)
  - Resolve 24 erros de linting (`no-undef`) no `index.html`
  - Mantém backward compatibility via globals
  - Facilita manutenção e futuras extensões

### v1.2.1 — Concluído ✅

- ✅ **Automação de dados** — Taxas oficiais do BCE (Key Rates) integradas via SDMX API (21/04/2026)
- ✅ **Card de Barragens (SNIRH)** — Novo módulo `dams.js` com monitorização de armazenamento por bacia (21/04/2026)
- ✅ **Centralização de Mercado** — PSI20 e Inflação movidos para `config.js` com fallbacks robustos e otimização de fetch (21/04/2026)
- ✅ **Modularização** — Redução de mais ~150 linhas de código hardcoded no `index.html`

### v1.2.2 — Concluído ✅

- ✅ **Fetch resilience** — Sistema de proxy com rotação automática, fallback allorigins e 429 cooldown (21/04/2026)
- ✅ **Parser robusto para barragens** — Enhanced error handling para SNIRH com deduplicação e retry (21/04/2026)
- ✅ **Otimização Stooq** — Request batching e staggered startup para evitar rate limiting (21/04/2026)
- ✅ **Lint fixes** — `no-var`, `prefer-const`, `eqeqeq` e limpeza de globals (21/04/2026)
- ✅ **ECB Key Rates parser** — Limpeza de `loadFX` e resolução de erros de lint (21/04/2026)

### v1.2.3 — Concluído ✅

- ✅ **Separação do CSS** — estilos globais extraídos para `styles.css`; `index.html` mantém a folha externa ligada sem build step (13/10/2026)

### v1.2.4 — Em progresso

- ✅ **JavaScript principal externalizado** — lógica movida para `src/app.js`; CI e lint local passam a cobrir o ficheiro (13/10/2026)
- ✅ **Card de combustíveis modularizado** — preferências, agregação ES e renderização movidas para `src/cards/fuel.js` (13/10/2026)
- ✅ **Relógios dos mercados modularizados** — lógica de fuso horário e horário de negociação movida para `src/widgets/market-clock.js` (13/10/2026)
- ✅ **Escopo isolado dos módulos clássicos** — impede colisões de nomes com versões em cache e inclui teste automatizado (13/10/2026)
- ✅ **Meteorologia IPMA modularizada** — lógica do card movida para `src/cards/weather.js` (13/10/2026)
- ✅ **Qualidade do ar modularizada** — API, cálculo do índice europeu e renderização movidos para `src/cards/air-quality.js` (13/10/2026)
- ✅ **Calendário económico modularizado** — geração e renderização movidas para `src/widgets/economic-calendar.js` (13/10/2026)
- ✅ **Feriados modularizados** — resumo, lista e separadores movidos para `src/cards/holidays.js`; handler `switchHolTab` incluído (13/10/2026)
- ✅ **Indicadores de mercado modularizados** — carregamento Stooq e apresentação movidos para `src/cards/market-stats.js` (13/10/2026)
- ✅ **Imobiliário modularizado** — carregamento INE e vistas regionais movidos para `src/cards/real-estate.js` (13/10/2026)
- ✅ **Fear & Greed modularizado** — carregamento Alternative.me, gauge e histórico movidos para `src/cards/fear-greed.js` (13/10/2026)
- ✅ **Preços agrícolas modularizados** — símbolos, consulta Yahoo/Stooq e renderização movidos para `src/cards/agriculture.js` (13/10/2026)
- ✅ **Exportações modularizadas** — dados e vistas por destino/produto movidos para `src/cards/exports.js`; seleção inválida não altera a vista atual (13/10/2026)
- ✅ **Dívida pública modularizada** — dados comparativos e gráfico movidos para `src/cards/public-debt.js`; intervalo temporal atualizado para corresponder aos dados de 2014–2024 (13/10/2026)
- ✅ **Indicador de recessão modularizado** — preferências, leitura FRED e gráfico movidos para `src/cards/recession.js`; cache inválido recupera para fallback e as mensagens referem-se apenas ao spread 10Y–2Y (13/10/2026)
- ✅ **Tráfego aéreo modularizado** — painel OpenSky e mapa movidos para `src/cards/air-traffic.js`; conteúdo externo escapado, aeroportos fora da área removidos da legenda e Coimbra alinhada com o AIP NAV Portugal (13/10/2026)
- ✅ **Tráfego marítimo modularizado** — card de Ormuz movido para `src/cards/ormuz.js`; cache AIS expira após 15 minutos, tooltips escapam dados externos e percentagens estimadas são identificadas como referência (13/10/2026)
- ✅ **Emissões CO₂ modularizadas** — mix anual de referência movido para `src/cards/co2.js`; removida a consulta REN cujo resultado não era apresentado e indicada a base 2023 na comparação europeia (13/10/2026)
- ✅ **Transportes modularizados** — tarifas urbanas atualizadas para 2026; removidos preços interurbanos fixos desatualizados e o estado operacional hardcoded (13/10/2026)
- ✅ **Liberdade de imprensa modularizada** — card movido para `src/cards/press.js`; classificação RSF atualizada para 2026, scores expostos e dados EIU/global/regional de 2024 identificados como históricos (13/10/2026)
- ✅ **Salário mínimo modularizado e comparável** — valores UE atualizados para Eurostat jan. 2026; conversão portuguesa de 14 para 12 pagamentos explicitada e estimativas de custo de vida/IPC sem base comparável removidas (13/10/2026)
- ✅ **Mercados de gás modularizados** — TTF e gás PT movidos para `src/cards/gas-markets.js`; caches malformadas deixam de chegar ao renderizador e ao cálculo MIBGAS estimado (13/10/2026)
- ✅ **Inflação modularizada e corrigida** — cache válido já não entra em recursão; comparação passa a usar IHPC em ambos os lados e a composição Eurostat EA20/EA21, com fallback atualizado para setembro de 2026 (13/10/2026)
- ✅ **Euribor modularizada e resiliente** — card movido para `src/cards/euribor.js`; cache incompleto ou inválido recua para o fallback EMMI e regressão coberta por teste (13/10/2026)
- ✅ **Câmbio EUR modularizado e validado** — card e histórico movidos para `src/cards/fx.js`; dados em cache validados antes de renderizar e preferências de moeda/duração aceitam apenas opções suportadas (13/10/2026)
- ✅ **Cripto modularizada e validada** — preços e gráfico movidos para `src/cards/crypto.js`; cache e pontos CoinGecko validados e preferências limitadas a Bitcoin/Ethereum e 7/30/90 dias (13/10/2026)
- ✅ **PSI 20 modularizado e resiliente** — cotações e histórico movidos para `src/cards/psi20.js`; cache inválido é atualizado e cotações Stooq incompletas recorrem ao fallback configurado (13/10/2026)
- ✅ **Feed geopolítico modularizado e seguro** — conteúdo RSS escapado, links externos limitados a HTTPS e abertos com proteção `noopener`; fonte BBC World identificada corretamente (13/10/2026)
- ✅ **Scan de segredos atualizado** — GitHub Actions verifica também `src/`, incluindo configuração e módulos extraídos (13/10/2026)
- ✅ **Credencial Twelve Data removida do cliente** — `tdGet` não tinha chamadas; removida a chave pública e documentada a necessidade de backend para futura integração (13/10/2026)
- ✅ **Cache local endurecida** — leituras rejeitam registos com timestamps no futuro ou envelopes incompletos; a limpeza remove entradas inválidas e stale sem timestamp (13/10/2026)
- ✅ **Cancelamento HTTP respeitado** — helpers de fetch terminam retries quando o chamador aborta e `fetchViaLocalProxy` conserva o sinal recebido (13/10/2026)
- ✅ **Cooldown de proxies unificado** — fetch JSON/texto respeita `429` e partilha o período de espera com o helper genérico, com teste de regressão entre helpers (13/10/2026)
- ✅ **Proxy local limitado ao loopback** — limita CORS a origens locais; valida esquema, credenciais, porta e DNS público; bloqueia redirecionamentos para hosts privados (13/10/2026)
- ✅ **Widgets do mapa de calor reutilizados** — tabs já visitadas mantêm o iframe TradingView montado, evitando pedidos repetidos ao alternar entre mercados (13/10/2026)
- ✅ **Semântica dos controlos HTML** — botões sem submissão declaram `type="button"`, pesquisa e conversor têm nomes acessíveis e as opções de exportação usam conteúdo permitido em botões (13/10/2026)
- ✅ **Diálogos fechados inertes** — notificações, definições, exportação, detalhe de combustíveis e editor do cabaz deixam de permitir foco/interação enquanto estão fechados (13/10/2026)

### v1.2.5 — Estado e idade dos dados

- ✅ Badges de estado incluem as caches de barragens e inflação, além dos cards já cobertos.
- ✅ Metadados rejeitam envelopes incompletos, malformados e timestamps futuros antes de exibir a idade.
- ✅ Tooltip distingue a idade da gravação local da última atualização reportada pelo IPMA e pela API de combustíveis PT, quando disponível.
- ✅ Teste de regressão cobre os limites de validade dos metadados da cache.
- ✅ Cabaz DECO atualizado até 28/10/2026 (€253,55), com seis observações semanais e comparação homóloga; fonte Lusa publicada pelo DNOTICIAS: https://www.dnoticias.pt/2026/10/28/510767-cabaz-alimentar-desce-44-centimos-para-25355-euros-na-ultima-semana/.
- ✅ Pedidos de Agricultura, TTF, Recessão, Inflação, Cripto, Geopolítica e Notícias passam pelos helpers partilhados; no máximo dois pedidos simultâneos por proxy e backoff para falhas `401`/`403`, `408`, `429`, `5xx` e de rede, persistente durante a sessão da tab. Testes cobrem autorização e pedidos concorrentes.
- ✅ Corrigidos os índices das colunas Open/High/Low/Close/Volume no fallback CSV de Stooq do card agrícola.

### 17/12/2026 — «A seguir»

- ✅ Bloco no «Resumo do dia»: luz de amanhã, previsão dos combustíveis de segunda e agenda de 7 dias.
- ✅ Calendário (`calendar.ics`) e feed (`feed.xml`) para subscrever fora do painel.
- ✅ «O meu perfil»: prestação da casa, combustível e Certificados de Aforro, só no browser.
- ✅ Tráfego aéreo retransmitido pelo homeserver (`POST /v1/air/push`).
- ✅ Páginas por tema (combustíveis, eletricidade, Euribor, feriados) e `sitemap.xml`.
- ✅ Cabaz alimentar: o leitor de notícias passou a aceitar mais formas de título.
- ✅ Euribor: a tendência passa a ser calculada (antes dizia sempre «Descida») e um prazo em falta fica marcado «BCE parcial».

### Próximas melhorias

- [ ] Cotações PSI: selecionar uma fonte estável e confirmar por escrito a licença de exibição pública antes de ativar preços dinâmicos.
- [ ] Push em background: desenhar e operar agendamento, subscrições e gestão de chaves VAPID; as notificações atuais dependem da página aberta.
- [ ] Briefing editorial: gerar destaques interpretativos apenas quando existirem observações comparáveis, atuais e com fonte identificada. A vista atual limita-se a resumir valores observados e comparações simples.
- [ ] Imobiliário: automatizar transações (INE 0012785 número, 0012786 valor; hoje fixas no 3.º trimestre de 2026, em `real-estate.js` e `index.html`) e regiões, municípios e IPHab (fixos, confirmados na imprensa).
- [x] Atualizadores de `data/`: correm no portátil e também no homeserver, para não depender de o portátil estar ligado. ✅ (10/12/2026)
- [x] Tráfego aéreo: a adsb.lol responde 429 aos IPs partilhados da Cloudflare; o homeserver passou a retransmitir os dados ao gateway, das 07:00 às 23:00 (17/12/2026). Fora desse horário, ou com o servidor desligado, o card pode ficar atrasado ou indisponível.
- [x] Telemóvel: rever os cards novos e a janela de partilha em largura de telemóvel, e experimentar o menu de partilha num aparelho. ✅ (21/12/2026)
- [ ] Telemóvel: ver num aparelho os mapas novos e o card de voos (30/12/2026; só vistos no browser do computador).
- [ ] INE sem resposta desde 29/12/2026 (habitação, exportações, salários), também a partir do GitHub Actions: voltar a ver na semana de 4/1/2027.
- [ ] Início de janeiro de 2027: confrontar os conflitos com o CrisisWatch de dezembro.
- [ ] A partir de 2/1/2027: confirmar no site os valores que mudam com o ano (gás, bilhetes, feriado) e que não há avisos falsos.
- [ ] Depois de publicado o decreto-lei do salário mínimo de 2027: retirar «aprovado, aguarda publicação».
- [ ] Manutenção anual: calendário escolar 2027/28 (antes de julho de 2027), prazos fiscais e reuniões Fed/BCE de 2028 (antes de dezembro de 2027); ver o README.
- [ ] Início de janeiro de 2027: confirmar que o boletim de dezembro das barragens entrou.
- [ ] Card Euribor: confirmar 2,75 % com «BdP» (a 28/12 a API Aberta ainda dava 2,50 %; rever a 4/1/2027).
- [ ] Depois da reunião do BCE de 4-2-2027: correr `node scripts/update-fallbacks.mjs` e rever à mão `bce` e `bceNext` em `EURIBOR_FALLBACK` (ver «Manutenção mensal» no README).
- [x] Modo claro/escuro (ver 3.1), 28/12/2026.
- A separação de JavaScript em ES Modules continua opcional; ver secção **7. Melhorias Técnicas**.

### 30/11/2026 — Acesso para agentes de IA

- ✅ WebMCP (`src/webmcp.js`): `list_portugal_datasets` e `get_portugal_dataset`, só de leitura, sobre `data/*.json`. Sem `document.modelContext` não faz nada (#65; nomes herdados recusados no #66).
- ✅ `openapi.json` (OpenAPI 3.1) dos dados estáticos, ligado no `<head>` (`service-desc`, `api-catalog`) (#65).
- ✅ Servidor MCP no gateway (`POST /mcp`, `GET /mcp/server-card`): quatro ferramentas só de leitura que reutilizam as rotas e a cache do gateway (#67). Testado com o cliente `@modelcontextprotocol/sdk` no gateway publicado.
- ✅ Descoberta na raiz do domínio (`lcmadeira.github.io#49` e `#50`): `Content-Signal` no `robots.txt`, *agent skills*, `ai-catalog.json`, `api-catalog` e `mcp/server-card.json`.
- ✅ Teste de *agent readiness* da Cloudflare: 25 → 75/100. Ficam por fazer os cabeçalhos `Link`, a negociação de Markdown e o DNS-AID: exigem domínio próprio, o que não está previsto.

### 20/11/2026 — Revisão visual, fontes estáveis e dados automáticos

**Design e organização** (PR #2–#4, #10)
- ✅ Sistema visual comum (fonte, tamanhos, tokens, cor com significado, badges compactos com detalhe no tooltip).
- ✅ Secções com título, grelha em mosaico sem buracos, vistas iguais às secções (com Economia), topo compacto.
- ✅ Cores fixas substituídas por tokens; ~460 linhas de código morto removidas; lint de 79 avisos para 0; `scripts/bump-asset-versions.py` para `?v=` e SRI.

**Gateway** (PR #5, #8, #12)
- ✅ Dia OMIE ainda não publicado passa a `200 {published:false}` (deixa de dar 502).
- ✅ Tabela de rotas com fornecedores por ordem, `User-Agent` e cópia de reserva por rota; novas rotas `/v1/feed-*`, `/v1/ttf`, `/v1/agri`, `/v1/euribor`, `/v1/dams`.
- ✅ Diagnóstico: Google News, CoinGecko, SNIRH e GDELT recusam a Cloudflare; notícias passam a RTP/Público/BBC primeiro.
- ✅ Deploy manual com secrets Cloudflare configurados no repositório.

**Fontes e dados** (PR #6, #7, #9, #11–#13)
- ✅ Sismos do IPMA e taxas do Banco de Portugal via API Aberta; avisos meteorológicos IPMA; card Proteção Civil; alertas Carris Metropolitana.
- ✅ Correção dos IDs IPMA (várias cidades mostravam a previsão de outra).
- ✅ Euribor em direto (chave `RT`, sem o prazo 1S descontinuado), próxima reunião BCE pelo calendário oficial; futuros agrícolas em direto.
- ✅ IHPC na série nova `PRC_HICP_MINR` (a antiga parou em dez/2025); spread 10Y−2Y pelo Tesouro dos EUA (a FRED deixou de responder; o card mostrava uma inversão de março).
- ✅ `data/*.json` gerados por `scripts/update-data.mjs` no cron do portátil: barragens (SNIRH), cabaz DECO (consenso de notícias Lusa) e habitação (INE 0012234).

### 02/11/2026 — Referências estáticas e falhas de fontes

- ✅ Referências TTF, hubs, reservas e tarifas antigas identificadas por período; comparações de snapshots não são descritas como variações diárias.
- ✅ Card de gás PT deixa de gravar referências estáticas como observações recentes e deixa de apresentar uma série de sete dias sem dados recentes.
- ✅ Card de barragens deixou de fabricar níveis aproximados; usa uma leitura guardada com data quando disponível ou mostra indisponibilidade com ligação SNIRH.
- ✅ Falhas de feeds geopolíticos são agregadas e sinalizadas como estado parcial quando algumas fontes continuam a fornecer artigos.
- ✅ Tarefas pendentes de PSI licenciado e push consolidadas na lista “Próximas melhorias”; histórico e marcos concluídos foram preservados.
- ✅ Testes de regressão cobrem ausência de números inventados, deduplicação de pedidos e rótulos de snapshots.

### 29/10/2026 — Resiliência e monitorização publicada

- ✅ Worker guarda um snapshot de contingência até 24 horas e só o serve quando o fornecedor falha; a resposta declara `state: stale`, cabeçalho `Warning` e não é novamente guardada pelo browser.
- ✅ Cards de cripto e geopolítica mantêm o estado stale do gateway na proveniência/cache e no resumo de saúde, sem rotular a resposta como live.
- ✅ Normalizador da cache passa a preservar o estado `stale`; regressão coberta por teste para que a contingência continue identificada após leitura local.
- ✅ Metadados de fonte/observação acrescentados a IPMA, API Aberta, MITECO/MINETUR, Frankfurter/ExchangeRate-API, Eurostat e BCE; cache antiga continua aceite.
- ✅ Resumo de saúde compara idade local e idade observada nos fornecedores principais, com limites próprios (36h meteorologia, 72h combustíveis, 4d câmbio, 75d Euribor e 120d IHPC).
- ✅ Briefing acrescenta variação mensal do IHPC apenas quando o período anterior é consecutivo, evitando comparações enganosas com meses em falta.
- ✅ Fallbacks económicos selecionados declaram fonte, data e prazo de revisão; o resumo assinala referências antigas sem as apresentar como atuais.
- ✅ Simulador de custo mensal da gasolina 95 calcula consumo × média observada apenas na memória da página; sem persistência de valores introduzidos.
- ✅ Briefing “Portugal hoje” compara gasolina 95 PT/ES apenas quando ambas as observações têm menos de 72 horas; mostra diferença e data da média espanhola.
- ✅ Workflow diário/manual verifica GitHub Pages, conteúdo essencial, os recursos locais críticos (incluindo shell PWA) e inicialização da UI em Chromium com fornecedores externos isolados; falhas de publicação/runtime ficam visíveis em Actions.
- ✅ Teste cobre indisponibilidade do fornecedor com resposta stale válida; teste de briefing cobre comparação recente PT/ES.

### 29/10/2026 — Tendência de fontes e experiência móvel

- ✅ Resumo de saúde guarda até 30 observações diárias por browser, apresenta os últimos sete dias visitados e explica que não é sondagem contínua nem histórico partilhado.
- ✅ Worker limita o tamanho das respostas de cada rota antes de analisar ou guardar o payload; testes cobrem resposta acima do limite.
- ✅ Auditoria do endpoint INE `0009494` detetou que a observação mais recente disponível era Q3 2021; não foi adicionado ao gateway para evitar substituir a referência Q3 2025 por dados mais antigos.
- ✅ “Alterações desde a visita anterior” só assinala diferenças materiais quando a observação é posterior à guardada; snapshots legados sem timestamp continuam compatíveis.
- ✅ Controlos do resumo e briefing recebem alvos de toque maiores; o smoke check diário valida viewport de 390 px sem overflow horizontal.
- ✅ Revisão da Euronext documentada: clarificar licença de exibição/redistribuição antes de ativar preços PSI. [Acesso a dados](https://www.euronext.com/en/data/real-time-data/how-access-market-data) · [Acordos](https://www.euronext.com/en/data/pricing-specs-agreements/data-agreements-types).

### 29/10/2026 — Confiança e leitura offline

- ✅ Resumo de saúde carimba a hora da avaliação e distingue quantidade de cards com erro de dados antigos; texto esclarece que uma verificação sem alertas não é histórico de disponibilidade.
- ✅ Faixa offline informa quantos cards apresentam cache/referência e liga diretamente ao resumo de estado e idade; APIs continuam explicitamente indisponíveis offline.
- ✅ PSI mostra quando a consulta que forneceu os valores foi recebida, sem sugerir que esse instante é a hora exata da negociação.
- ✅ Testes cobrem o texto do resumo e o comportamento acessível da faixa offline; gateway próprio publicado para reduzir a dependência de proxies públicos nos endpoints que suporta.
- ✅ “Portugal hoje” guarda até 90 dias de observações recentes por dia e apresenta variações desde o último ponto local disponível; histórico começa a acumular a partir da atualização e não é sincronizado entre dispositivos.
- ✅ Quando offline e sem observações recentes carregáveis, o briefing apresenta o último snapshot datado da visita anterior e avisa explicitamente que os valores podem estar antigos.
- ✅ Gateway Cloudflare ativo; fonte PSI licenciada continua dependente da escolha/termos do fornecedor.

### 29/10/2026 — Síntese de saúde e pedidos concorrentes

- ✅ Novo resumo acessível no topo agrega estados dos cards e permite saltar para dados desatualizados, parciais, de referência ou com erro.
- ✅ PSI 20, cripto e geopolítica reutilizam a operação em curso quando atualizações coincidem, reduzindo chamadas redundantes.
- ✅ Documentação esclarece o alcance do resumo: estado de disponibilidade/frescura, sem inferir acontecimentos a partir de dados incompletos.

### 29/10/2026 — Briefing Portugal e contexto de sessão

- ✅ Vista “Portugal hoje” resume meteorologia IPMA, preço médio da gasolina 95, cabaz alimentar e, quando há cache live recente, IHPC Eurostat e Euribor BCE; itens apontam para os cards de origem.
- ✅ A leitura do cabaz compara os dois últimos registos e preserva a distinção entre registo local e fonte externa.
- ✅ PSI 20 distingue mercado fechado, fora de sessão, sessão especial e falta de cotação durante dia de negociação, sem revelar os valores de fallback.
- ✅ Calendário Euronext 2026 e fontes/limites de dados públicos documentados; não foi ligada uma fonte de bolsa sem licença de exibição pública confirmada.
- ✅ Testes de regressão para limite de sessão/feriados e para inclusão de dados recentes versus observações antigas no briefing.

### 29/10/2026 — Alertas locais e proveniência ampliada

- ✅ Alerta opcional de gasolina 95 por limiar; desligado por omissão, limitado a preços observados nas últimas 72h e sem repetição para a mesma observação.
- ✅ Preferência do alerta guarda apenas o limiar, estado ativo e timestamp do último aviso no browser; o simulador continua sem persistir os litros indicados.
- ✅ Proveniência acrescentada a notícias RSS, qualidade do ar Open-Meteo/CAMS, Fear & Greed Alternative.me, spread FRED e eventos USGS; a qualidade do ar é identificada como parcial por poder estimar o AQI.
- ✅ Testes de regressão cobrem ativação do alerta, limiar, deduplicação e a ausência de alerta sem adesão explícita.

### 29/10/2026 — Gateway, briefing pessoal e contratos de dados

- ✅ Gateway acrescenta feeds Google News RSS PT/Mundo em rotas fixas com cache de edge, validação de payload e fallback stale; URLs arbitrários fornecidos por clientes continuam rejeitados.
- ✅ Card de notícias usa gateway configurado e preserva o fallback RSS existente; títulos e fontes são escapados e links só abrem destinos HTTPS sem credenciais.
- ✅ Resumo de saúde mostra fonte e data observada nas incidências quando a proveniência está disponível.
- ✅ “Portugal hoje” permite selecionar indicadores e guarda a seleção apenas no browser.
- ✅ Hierarquia visual do estado dos dados e do resumo “Portugal hoje” reforçada para melhorar leitura, contraste e separação dos indicadores em desktop e mobile, sem alterar a lógica dos dados.
- ✅ Alerta de combustível pode pedir permissão explícita para mostrar uma notificação do sistema enquanto o dashboard está aberto.
- ✅ Fixtures RSS exercitam parser/validação do Worker; testes do card cobrem conteúdo malicioso, destinos inseguros e preferências locais.
- ✅ Worker publicado e configurado (deploy manual pelo workflow desde 20/11/2026); notificações push com a página fechada ainda requerem VAPID, armazenamento de subscrições e execução agendada.
- ⏳ Selecionar fonte de cotações PSI com licença de exibição pública confirmada.

### v2.0.0 — Futuro

- [x] PWA (Progressive Web App) com Service Worker — shell local/offline implementado em 29/10/2026
- [ ] Backend leve para chaves de API e notificações push
- [x] Modo claro/escuro (28/12/2026)

### 02/11/2026 — Eletricidade Portugal: fonte e estimativas revistas

- ✅ Card substitui a série REE genérica pelo ficheiro oficial OMIE `MARGINALPDBCPT`, zona portuguesa, servido por `/v1/electricity?date=AAAA-MM-DD` com validação de data, períodos e limite de resposta.
- ✅ Períodos OMIE de 15 minutos são preservados para preço do período e janela de três horas; o gráfico e a média diária agregam em horas e exibem a zona/fuso de mercado.
- ✅ Ficam separados preço grossista, média/min/máx do dia de mercado, preços do próximo dia de mercado quando publicados, e a estimativa doméstica introduzida pelo utilizador.
- ✅ Removidos preços ERSE hardcoded e custos mensais sem metodologia reproduzível. O estimador local usa consumo mensal, preço de energia e termo de potência do contrato; assinala subtotais parciais e exclui IVA/outros encargos.
- ✅ Tendência passa a acumular médias diárias OMIE PT localmente, sem misturar a série anterior, de origem/geografia não verificadas.
- ✅ Cache/estado stale preservados; fonte/limitações, horários regulados e atualização de períodos em 2027 documentados.
- ✅ Testes cobrem parser OMIE, integridade de períodos, zona/fonte, validação de datas, janela de três horas e indexação de períodos de 15 minutos.

### 08/12/2026 — Gateway: falhas dos fornecedores, datas e registos

- ✅ Depois de uma falha, o Worker responde da cache da edge (cópia de reserva 5 min, erro 1 min) em vez de voltar a chamar os fornecedores em cada pedido (#74).
- ✅ `/v1/electricity` só aceita datas de há 32 dias até amanhã; fora disso responde `400`.
- ✅ Observabilidade do Worker ligada, com um aviso nos registos por cada falha de fornecedor.
- ✅ Teste diário do painel publicado reparado (Ubuntu 24.04, checkout no job do browser e elemento dentro de `<details>`).
- ✅ Cripto: CoinGecko (429) e CoinPaprika (402) recusavam o gateway; 09/12/2026 acrescentados o Binance (`data-api.binance.vision`, 1 pedido, variação 24 h corrente) e o Kraken (1 pedido, variação desde as 00:00 UTC) como reservas sem chave, antes do CoinPaprika. Confirmado ao vivo a 09/12/2026 13:20 (Worker `ce78c909`): `/v1/crypto` serve `state: live` com a fonte **Kraken** (6 moedas; variação desde as 00:00 UTC). O Binance não chegou a ser a fonte usada (já devolvia 403 à Cloudflare a 20/11; o motivo de agora não foi confirmado nos registos do Worker). A chave gratuita do CoinGecko deixa de ser necessária.

### 10/12/2026 — Combustíveis de Espanha, cabaz e atualizadores de dados

- ✅ Com os dois servidores do MITECO em baixo, o card, o detalhe e o "Resumo do dia" usam a última leitura guardada (até 72 h), com uma mensagem legível quando não há nenhuma (#78, #79).
- ✅ Cabaz: o valor de 09/12 (255,84 €) saiu num título sem "DECO", que o leitor ignorava; passa a ler "cabaz alimentar … sobe para NNN,NN euros" (#80).
- ✅ Cabaz: a média de 2026 é calculada dos registos semanais em vez de um valor fixo de janeiro a setembro (#82).
- ✅ Barragens: o SNIRH só é contactado quando pode haver boletim novo (#81).
- ✅ Atualizadores de `data/` no portátil (10:20 e 21:30) e no homeserver (11:00) (#83). O SNIRH falha a partir dos dois: confirmar no início de janeiro de 2027 que o boletim de dezembro entrou.

### 16/12/2026 — Cards novos, resumo e partilha

- ✅ Cards Euromilhões e Totoloto (#85), Emprego e PIB (#86), Mar e marés (#87), Calendário fiscal (#88) e Certificados do Tesouro no card do Aforro (#89).
- ✅ Curva do Tesouro dos EUA passou a ser lida fora do browser (`data/treasury.json`), porque o CSV deixou de ter CORS (#90).
- ✅ «Resumo do dia» com o Mar e o próximo prazo fiscal; ESLint em todos os cards (#91).
- ✅ Partilhar um card como imagem; captura com `html2canvas-pro` (#92, #94, #95: o Brave escondia o botão pela classe `share-btn`).
- ✅ Códigos do tempo do IPMA corrigidos: o 9 (chuva ou aguaceiros) aparecia como «Neve» (#93).

### 18/12/2026 — Valores de reserva depois da subida do BCE

- ✅ O BCE subiu as três taxas diretoras em 25 pb a 17-12 (depósito 2,75 %, refinanciamento 2,90 %, cedência marginal 3,15 %, em vigor a 23-12). Valores de reserva da Euribor (médias do BCE até novembro, taxas BCE, reunião de 4-2-2027) e do IHPC (outubro e novembro) atualizados (#111); o selo da Euribor já dizia «antigo» desde 01-12.
- ✅ O CI da `main` ficou vermelho depois da #111: um teste esperava o rótulo antigo do fallback (#112). Os testes da Euribor passam a ler `EURIBOR_FALLBACK` em vez de valores escritos à mão, e o fallback deixa de se chamar «EMMI» (#113).
- ✅ `scripts/update-fallbacks.mjs`: gera os valores de reserva da Euribor e do IHPC a partir do gateway e do Eurostat, só nos blocos `// <auto:…>` de `src/config.js` (#114). Corrigiu o IHPC de reserva de julho (3,6/2,9 → 3,1/3,0).

### 21/12/2026 — Lotaria ao fim de semana

- ✅ O card avisa quando falta o resultado de um sorteio e passa a «Parcial»; o indicador de idade media só a hora da leitura (#116).
- ✅ `update-lottery.yml`: ao sábado e ao domingo o GitHub Actions atualiza `data/lottery.json`, porque o portátil e o homeserver podem estar desligados (#117).
- ✅ Vigia de frescura: `data-freshness.yml` abre um issue quando um `data/*.json` passa o limite da sua cadência (#119).
- ✅ «A minha aposta» no card da lotaria: acertos e escalão de prémio, guardada só no browser (#121).
- ✅ Workflows com as ações atuais e Node 24 (#120).
- ✅ Documentação revista face ao estado do projeto (#118 e esta revisão).

### 28/12/2026 — Gás, telemóvel e abertura

- ✅ Preço diário do gás no MIBGAS (`data/mibgas.json`) em vez da estimativa a partir do TTF (#133).
- ✅ No telemóvel os cards recolhem ao cabeçalho: a 390 px a página passou de cerca de 29 000 para 8 500 px (#134).
- ✅ Chart.js e tipo de letra deixam de bloquear a primeira pintura (#135).
- ✅ O card do tráfego aéreo liga aos quadros de partidas e chegadas da ANA em Lisboa, Porto e Faro.

### 29/12/2026 — Valores fixos, placar e reservas de gás

- ✅ Card da habitação com as transações do 3.º trimestre e as regiões, municípios e tendência IPHab do trimestre certo (#139, #141).
- ✅ A vigia diária passa a avisar também quando os valores fixos do código ficam para trás (#142).
- ✅ Ensaio da viragem do ano: o rodapé do salário mínimo citava o decreto de 2026 para o valor de 2027 (#143).
- ✅ Placar «Acertámos?» da previsão dos combustíveis (#145).
- ✅ Verificador de factos semanal (#146). Na primeira corrida encontrou as reservas de gás fixas erradas (#147).
- ✅ Saem as reservas e os hubs fixos (#148); as reservas voltam automáticas, pela GIE AGSI (#149).
- ⏳ Transações automáticas e mapa de preços por concelho: a API do INE não respondeu a 29/12.

### 30/12/2026 — Dados corretos e atuais, mapas e publicação

- ✅ Regra para todos os cards: fonte, data de observação, limite de idade e aviso quando o valor está antigo ou por confirmar, verificada pelos testes (`CLAUDE.md`, `scripts/lib/card-sources.mjs`) (#160).
- ✅ Auditoria dos cards: valores escritos no código conferidos e corrigidos, e limite de idade em todas as fontes (#161–#164).
- ✅ Probabilidades da reunião do BCE retiradas, por não terem fonte (#165); variação dos futuros agrícolas marcada como desconhecida quando o Yahoo só dá uma barra (#166).
- ✅ Horário da CP, autocarros de Évora, datas oficiais do INE, datas estimadas marcadas «previsto» e TTF parado corrigidos (#153–#158); repetição nas falhas da AGSI e tendência das reservas (#152, #159).
- ✅ Os dados recolhidos deixam de se perder quando a `main` avança, e são publicados antes da espera pelas fontes em falha (#167, #169).
- ✅ Mapas de voos, sismos e conflitos redesenhados, sem bibliotecas (#168); card de voos cabe em ecrãs estreitos (#169).
- ✅ Lista de conflitos revista por notícias de dezembro (#170).

---

**Última atualização**: 30 de Dezembro de 2026
**Mantido por**: LCMadeira
