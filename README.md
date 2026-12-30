# Portugal hoje

«Portugal hoje» reúne numa só página (mais quatro páginas curtas por tema, para a pesquisa) os números do dia a dia em Portugal, a economia, os mercados e o contexto global, útil a quem a visita, com fonte e data em cada dado e partilhável card a card. É um dashboard single-page que funciona sem backend próprio e usa um gateway serverless para um conjunto limitado de fontes. Mantém cache local (`localStorage`) com TTL por tipo; envelopes inválidos ou com datas futuras são ignorados.

## O que inclui

- **Dados corretos e atuais** (regra para todos os cards, em `CLAUDE.md`): cada card tem fonte e data de observação, um limite de idade conforme a cadência da fonte e um aviso visível quando o valor está antigo ou não se confirma. `scripts/lib/card-sources.mjs` regista a fonte e a forma de vigia de cada card, e `npm test` falha se um card ficar de fora.
- **Quatro secções com título**: *Portugal · dia a dia*, *Economia*, *Mercados* e *Mundo*. Cada card pertence a uma secção (`CARD_SECTIONS` em `src/app.js`); a ordem definida pelo utilizador nas definições é mantida dentro de cada secção.
- **Grelha em mosaico sem buracos** (`src/layout.js`): cada secção tem a sua grelha; no desktop são 6 colunas (card normal = 1/3, card largo `.s2` = 1/2, `.s3`/`.s4` = largura total), 2 colunas em tablet e 1 em telemóvel, sem overflow horizontal.
- **Sistema visual comum**: uma fonte (Inter, algarismos tabulares), tamanho mínimo ~11 px, cartões neutros e cor com significado (acento azul para dados/interação, verde/vermelho para subida/descida, âmbar para avisos; níveis oficiais IPMA para avisos e risco de incêndio). Os tokens estão no `:root` de `styles.css` e as regras comuns no bloco "Sistema visual v2" no fim do ficheiro.
- **Cards do dia a dia e da economia** (além dos descritos abaixo): **Euromilhões e Totoloto** (chave, jackpot e prémios dos sorteios da Santa Casa; avisa quando falta o resultado de um sorteio, a partir das 12:00 de Lisboa do dia seguinte; «A minha aposta» marca os acertos e o escalão de prémio, com a aposta guardada só neste browser e fora da imagem partilhada); **Calendário fiscal** (prazos de 2027 do IRS, IMI e IUC, escritos à mão a partir do Portal das Finanças e da lei); **Mar e marés** (ondas, temperatura da água e marés da costa da cidade escolhida; é um modelo, não serve para navegar); **Emprego e PIB** (desemprego mensal e PIB trimestral, Portugal e UE, do Eurostat); **Certificados de Aforro e do Tesouro** (taxa do mês da Série F e taxas fixas da «série 5»).
- **Partilhar um card** (`src/share.js`): os cards de dados têm um botão que gera no browser uma imagem 4:5 (1080×1350) com o card, a data e o link `…/dash/#card-<id>`, sem enviar nada a um servidor. No telemóvel abre o menu de partilha; no computador copia ou descarrega. Ficam de fora os cards de texto de terceiros, os mapas e os widgets externos (lista `SHAREABLE`). Um link não tem pré-visualização própria por card, porque o site é estático. As classes e os ids da partilha **não podem conter «share»**: os bloqueadores (listas Fanboy, usadas pelo Brave) escondem-nos.
- **Skeleton Screens & Shimmer**: Carregamento visual fluido com animações GPU-accelerated (60fps).
- **Personalização Instantânea**: Painel de settings (toggle cards, drag & drop dentro de cada secção, localização IPMA, tickers, **preferências de conforto visual e pesquisa em tempo-real**) aplicado em tempo-real **sem recarregar a página**.
- **Notificações** (centro + badge + persistência) — com limitações conhecidas de CORS. O alerta de preço da gasolina 95 é opcional, desligado por omissão, só considera observações até 72h e guarda apenas limite/estado/data do último aviso neste browser. Notificações do sistema pedem permissão após clique e só são avaliadas com o dashboard aberto; push com a página fechada requer Worker agendado e chaves VAPID configuradas.
- **Estado e idade dos dados por card**: badges compactos (ponto de cor + texto curto como "há 15m", "Referência", "Erro"); o texto completo, com fonte e data observada, fica no tooltip e no `aria-label`. Quando a fonte fornece uma data reconhecível, o tooltip distingue-a da gravação em cache. Envelopes inválidos ou com timestamps futuros não são apresentados como válidos.
- **Resumo de saúde dos dados**: numa linha recolhível por baixo do "Resumo do dia", agrega os cards disponíveis, a carregar e que precisam de atenção; permite saltar diretamente para cards com dados antigos, parciais, de referência ou erro. Quando os metadados existem, mostra também fonte e hora da observação. Para IPMA, combustíveis, câmbio, IHPC e Euribor, limites de idade da observação são avaliados separadamente da idade da cache local. O resumo regista a hora da última verificação e quantos cards reportam erro ou dados antigos; ausência de alertas não equivale a monitorização histórica da fonte.
- **Histórico local da saúde dos dados**: guarda até 30 resumos diários das visitas deste browser e mostra os últimos sete dias observados. Não faz sondagens em background, não sincroniza dispositivos e não mede disponibilidade contínua dos fornecedores.
- **Resumo do dia**: mostra primeiro os indicadores; estimativas, alertas e histórico local ficam num bloco recolhido. Síntese personalizável de observações recentes da previsão IPMA, do mar (observação com menos de 6 h, da costa da cidade escolhida), do próximo feriado, do próximo prazo fiscal (só a 45 dias ou menos), da gasolina 95 (com comparação PT/ES quando ambas as fontes são recentes), histórico do cabaz e, quando as fontes live estão disponíveis, IHPC Eurostat e Euribor BCE — sempre com data/fonte e sem tratar cache antiga como dado atual. As preferências ficam neste browser. Inclui uma estimativa opcional de custo mensal de gasolina baseada nos litros indicados na página (só ficam guardados se os puser em «O meu perfil»).
- **A seguir** (dentro do resumo): as 3 horas seguidas mais baratas de eletricidade amanhã (OMIE, preço grossista, hora de Lisboa), a previsão da mexida dos combustíveis na próxima segunda (estimativa própria, a partir de quinta) e a agenda dos próximos 7 dias (prazos fiscais, BCE, feriados e jackpots acumulados). O placar «Acertámos?» compara a previsão dos combustíveis com a mexida real nas semanas já confirmadas.
- **Gás natural na Europa**: TTF, MIBGAS (preço ibérico diário) e reservas de gás da UE e de sete países, com o valor do mesmo dia um ano antes e a tendência da UE nos últimos 90 dias (GIE AGSI).
- **Tema e telemóvel**: tema «Automático / Escuro / Claro» em «Personalizar» (`src/theme.js`); no telemóvel os cards recolhem ao cabeçalho (`src/card-collapse.js`).
- **Conflitos globais**: lista fixa no código (`const C` em `src/app.js`), com mapa, estatísticas e lista; revista a 30/12/2026 por notícias (base anterior: CrisisWatch de outubro).
- **Calendário económico**: datas oficiais da Fed, do BCE e do INE (até março de 2027); as restantes são calculadas e aparecem como «previsto».
- **Transportes**: passes e bilhetes, horário CP Lisboa↔Évora e linhas de autocarro de Évora com ligação aos operadores (valores fixos, vigiados).
- **Subscrever**: calendário (`data/calendar.ics`, com aviso 2 dias antes dos prazos fiscais) e feed Atom (`data/feed.xml`) com o que mudou (cabaz, combustíveis, eletricidade, Euribor, inflação, barragens, aforro, Euromilhões, casas, salários e o próximo feriado ou prazo fiscal), cada novidade com uma imagem 4:5 para partilhar.
- **O meu perfil** (opcional): prestação estimada na próxima revisão da Euribor, custo mensal do combustível com a mexida prevista e juros líquidos dos Certificados de Aforro. Os valores ficam só neste browser (`dashProfile`), com botão para os apagar, e não vão em nenhum pedido, imagem partilhada ou exportação.
- **Páginas por tema** (`combustiveis/`, `luz/`, `euribor/`, `feriados/` e `sitemap.xml`): os números vão no próprio HTML, para a pesquisa e a pré-visualização de links. São gerados por `scripts/update-pages.mjs`; não editar à mão.
- **Alterações desde a visita anterior**: compara indicadores recentes com o último snapshot observado neste browser. Só compara observações atuais; o primeiro acesso cria a referência, guardada ao sair da página.
- **Alterações relevantes**: filtra diferenças pequenas com limites próprios por indicador (2 °C/20 pp na meteorologia, €0,01/L no combustível, €1 no cabaz, 0,1 pp no IHPC e 0,05 pp na Euribor); a comparação não é uma recomendação nem usa dados antigos como atuais.
- **Tendência local do resumo**: guarda até 90 dias de observações diárias recentes de meteorologia, combustível, cabaz, IHPC e Euribor neste browser; mostra a diferença desde a observação local anterior e mantém fonte/data nos cartões. O histórico começa a acumular após a atualização e não sincroniza entre dispositivos.
- **Custos do agregado**: estimativa opcional baseada apenas nas compras e eletricidade introduzidas e no combustível calculado pelos litros mensais e por um preço recente. Mostra que percentagem estes custos representam do rendimento líquido indicado; não é um orçamento completo e não guarda os valores.
- **Contexto PSI 20**: distingue fim de semana/feriado, fora do horário normal e falta de cotação durante sessão; valores de referência permanecem ocultos. Quando há preços, o card indica a hora em que a consulta foi recebida (não a hora exata do negócio).
- **Eletricidade em Portugal**: preços do mercado diário OMIE na zona portuguesa, obtidos do ficheiro oficial `MARGINALPDBCPT`; períodos de 15 minutos são agregados em médias horárias e a janela mais barata é calculada sobre períodos consecutivos. O preço OMIE é grossista e não representa a fatura doméstica. O simulador opcional usa consumo e preços do contrato introduzidos pelo utilizador, guardados apenas neste browser, e identifica os encargos que exclui. A tendência é local e começa a acumular depois da atualização.
- **Pedidos de card sem duplicação simultânea**: PSI, cripto e geopolítica partilham a mesma operação quando carregamentos automáticos, lazy loading ou refresh coincidem.
- **Proveniência da cache**: gravações podem guardar fonte, estado (`live`, `partial`, `stale`, `static`, `fallback`) e hora observada. IPMA, combustíveis, câmbio, IHPC, Euribor, taxas BdP, notícias, qualidade do ar, Fear & Greed, spread 10Y−2Y (Tesouro dos EUA), sismos, TTF, agrícolas, barragens, cabaz, habitação e Proteção Civil registam metadados de origem; o tooltip distingue cache recente de observação recente e envelopes antigos continuam compatíveis.
- **Validade de referências estáticas**: Euribor de referência (médias mensais do BCE), IHPC de referência, habitação, agricultura, spread 10Y−2Y e TTF (usados só quando as fontes em direto falham), e os cards de valores fixos (dívida pública, exportações, CO₂, conflitos, tarifas de gás, taxas do BCE, calendário escolar e económico, transportes, prazos fiscais, imprensa e salário mínimo), têm fonte, data e limite de revisão em `STATIC_REFERENCE_POLICY` (`src/config.js`); o resumo e o selo do card assinalam referências que ultrapassam esse prazo.
- **Exportação** (PNG/PDF/CSV/JSON): PNG e PDF usam `html2canvas-pro` (o `html2canvas` 1.4.1 não lia `color-mix()`); o conteúdo em iframes (ex.: widgets TradingView) continua a não ser capturado.
- **Acessibilidade Profissional (WCAG AA)**: Contraste verificado, `aria-*` landmarks, foco visível por teclado e modais com focus trap.
- **UI Consistente**: Padronização de tabelas, footers, badges de estado, micro-interações e **scroll interno com headers sticky** em cards longos.
- **Gráficos históricos (7/30/90 dias)** em alguns módulos (ex.: eletricidade, TTF, PSI20, câmbio, gás PT e spread 10Y−2Y).
- **Monitorização em tempo-real**: Tráfego aéreo em direto sobre Portugal continental (ADS-B de adsb.lol pelo gateway `/v1/air`, atualizado no máximo de 3 em 3 min, com retransmissão pelo homeserver durante o dia) com mapa próprio em canvas (ver «Mapas»); sem dados em direto o card diz-o, sem estatísticas antigas.
- **Combustíveis PT vs ES**: Comparação de preços entre Portugal e Espanha, com detalhe de postos, timestamps e preferências de combustível. Os preços de Espanha vêm do ministério espanhol (MITECO/MINETUR, dois servidores); quando nenhum responde, o card, o detalhe e o resumo "Portugal hoje" usam a última leitura guardada neste browser, até 72 h, assinalada no card e no detalhe.
- **Estreito de Ormuz**: trânsitos diários de navios do [IMF PortWatch](https://portwatch.imf.org/) (estimativas por AIS, publicadas semanalmente), com comparação com o ano anterior, gráfico de 12 meses e distribuição por tipo; sem resposta, mostra a última cópia guardada, assinalada.
- **Mapas** (voos, sismos, conflitos): desenho próprio em canvas (`src/map.js`), sem bibliotecas, com detalhe por rato, toque e teclado e cores por tema. A costa está em `data/geo/` (Natural Earth, domínio público, via `world-atlas`), gerada à mão com `node scripts/build-map-geo.mjs`; ao mudar um ficheiro, subir o `?v=` no URL.
- **Barragens**: armazenamento das 12 bacias do boletim mensal SNIRH/APA, com média histórica do mês e total ponderado pela capacidade (`data/dams.json`, ver "Dados atualizados fora do browser"); sem fonte nem cache verificável, o card mostra indisponibilidade em vez de percentagens aproximadas.
- **Cabaz alimentar DECO PROteste**: valor semanal lido das notícias da Lusa por consenso de títulos (`data/cabaz.json`); entradas manuais (✏️) continuam possíveis e o valor automático prevalece na mesma semana. As médias anuais de 2022–2025 são fixas; de 2026 em diante são calculadas dos registos semanais (com menos de 4 registos não há cálculo).
- **Proteção Civil**: ocorrências ativas da ANEPC (meios terrestres/aéreos) e risco de incêndio rural do IPMA por distrito (1–5), com o distrito da cidade escolhida em destaque.
- **Avisos meteorológicos IPMA** no card da meteorologia (amarelo/laranja/vermelho para a área da cidade e contagem nacional) e **alertas da Carris Metropolitana** num separador do card de transportes (greves e cortes primeiro, filtro por concelho).
- **Mercados e macro em direto**: Euribor 1M/3M/6M/12M (médias mensais BCE) e próxima reunião do BCE pelo calendário oficial; taxas-chave BCE e taxa média do crédito à habitação (Banco de Portugal); IHPC Portugal/área do euro (Eurostat, ECOICOP v2); spread 10Y−2Y dos EUA (Tesouro dos EUA); TTF e futuros agrícolas (Yahoo Finance via gateway); habitação (INE, mediana dos últimos 12 meses).

- **Acesso para agentes de IA**: `src/webmcp.js` regista, em browsers com WebMCP (`document.modelContext`), duas ferramentas só de leitura (`list_portugal_datasets` e `get_portugal_dataset`) sobre os ficheiros de `data/*.json`, com fonte e data de observação; sem WebMCP não faz nada. Os mesmos dados estão descritos em `openapi.json` (OpenAPI 3.1), ligado no `<head>` e no catálogo `/.well-known/api-catalog` do repositório `lcmadeira.github.io` (os ficheiros `/.well-known/` têm de estar na raiz do domínio). O gateway tem ainda um **servidor MCP** em `/mcp` (`worker/src/mcp.js`: Streamable HTTP sem estado, só leitura, sem autenticação, respostas JSON) com quatro ferramentas: `list_portugal_datasets`, `get_portugal_dataset`, `get_electricity_prices` (OMIE, de há 31 dias até amanhã) e `get_euribor`. Estas ferramentas reutilizam as rotas e a cache do gateway; pedidos com `Origin` de outro site continuam recusados. O *server card* é servido em `/mcp/server-card` e, para a descoberta, em `/.well-known/mcp/server-card.json` no repositório `lcmadeira.github.io`. Se mudarem as ferramentas ou a versão, é preciso regerá-lo. Só o servidor MCP é anunciado; as rotas `/v1/*` do gateway não.

## Stack / dependências

- **Single-page** em `index.html`, estilos em `styles.css` e JavaScript da aplicação em `src/` (sem bundler / sem build step)
- **Chart.js** via CDN; `html2canvas-pro` (versão fixa com SRI) e `jsPDF` carregados só ao exportar ou partilhar
- **TradingView widgets** (ticker tape, advanced chart, heatmap)
- **Estratégia Anti-CORS**: fontes com CORS são pedidas diretamente; as restantes passam pelo gateway próprio (`worker/`) ou por `data/*.json` gerados fora do browser; os proxies públicos ficam como último recurso, com fallback automático; todos os cards passam pelos helpers partilhados, com no máximo dois pedidos simultâneos por proxy. Pedidos cancelados param a cadeia e falhas `401`/`403`, `408`, `429`, `5xx` e de rede ativam backoff partilhado durante a sessão da tab.
- Sem build step / sem bundler

### Ferramentas de dev

- **ESLint** + `eslint-plugin-html` — lint do JavaScript inline e dos módulos em `src/`
- **html-validate** — validação estrutural e acessibilidade HTML
- **Node.js test runner** — testes de regressão executados com `npm test`
- **Ruff** — lint de `dev_server.py`
- **Node 24** — a versão usada no CI e nos workflows
- **GitHub Actions** — pipeline CI com 6 jobs (ver abaixo)
- **Verificação agendada da publicação** — confirma diariamente a página GitHub Pages e os recursos críticos, e abre o dashboard em Chromium para verificar a inicialização da UI; também pode ser executada manualmente em Actions.
- **Workflows de dados** — lotaria ao fim de semana, MIBGAS e reservas de gás, e vigia diária da idade de `data/` e dos valores fixos (ver «Dados atualizados fora do browser»).

## Como executar

`src/config.js` centraliza os contratos de fonte e os limites de atualidade das séries com data verificável. Esses limites são distintos do TTL da cache local.

O modo instalável/offline funciona em contexto seguro (GitHub Pages/HTTPS ou `localhost`). Abre o painel online pelo menos uma vez para guardar o shell local. O Service Worker guarda apenas a página e recursos do próprio site; APIs e proxies continuam dependentes da rede. A faixa offline conta os cards com dados guardados ou de referência e liga ao estado/idade detalhados; a idade de cada observação continua visível no respetivo card. Se as fontes não responderem, “Portugal hoje” pode mostrar o snapshot da última visita, com data/hora e aviso de que os valores podem estar antigos. Limpar os dados do site remove a cópia local.

Opção 1 (mais simples): abrir `index.html` no browser.

Opção 2 (recomendado para evitar problemas de fetch com `file://`; noutra porta se a 8000 estiver ocupada, ex.: `python3 -m http.server 8010`):

```bash
python3 -m http.server 8000
```

Depois abrir `http://localhost:8000`.

Opção 3 (recomendado se apanhares erros de CORS/429 em proxies públicos):

```bash
python3 dev_server.py
```

Depois abrir `http://localhost:8000` (a porta pode ser mudada com `PORT=8010 python3 dev_server.py`). O servidor liga apenas ao loopback da máquina, limita CORS a páginas locais, rejeita nomes DNS sem endereços públicos e inclui um endpoint `/proxy` para contornar CORS em desenvolvimento.

### Gateway de dados

`worker/` contém um Cloudflare Worker (`dash-data-gateway`) com rotas fixas; **nunca aceita URLs fornecidos pelo chamador** (os feeds e símbolos estão em listas no código). Valida a origem (`DASH_ORIGIN` em `worker/wrangler.toml` e `localhost`), envia `User-Agent` próprio, valida o formato das respostas, aplica limites de tamanho por rota e guarda respostas na cache da edge. Cada rota tem uma lista de fornecedores tentados por ordem e, se todos falharem, serve a última cópia válida (`_meta.state: "stale"`, `X-Dash-Cache: STALE`, `Warning: 110`) durante um prazo adequado aos dados. Depois de uma falha, a resposta fica na cache da edge (5 min a cópia de reserva, 1 min o erro) para não insistir nos fornecedores. Os registos do Worker ficam guardados (`[observability]` em `wrangler.toml`).

Produção: `https://dash-data-gateway.luiscarlosmadeira.workers.dev` (`CFG.DATA_API_BASE`). Rotas (lista também em `/v1/status`):

| Rota | Fonte(s), por ordem | Cache · cópia de reserva |
|---|---|---|
| `/v1/air` | adsb.lol (aeronaves ADS-B em lat 36–44, lon −12 a −5, convertidas para vetores de estado ao estilo OpenSky; país pelo bloco ICAO). O adsb.fi recusa a Cloudflare (403) e o adsb.lol limita os IPs da Cloudflare (429), daí a cache de 3 min; a cópia de reserva (até 1 h) aparece marcada como atrasada. Desde 17/12/2026 o homeserver envia os dados do adsb.lol de 3 em 3 min, das 07:00 às 23:00 (`dash/` no repositório `homelab-scripts`), e o gateway usa essa cópia enquanto tiver menos de 6 min | 3 min · 1 h |
| `POST /v1/air/push` | Retransmissão do tráfego aéreo: recebe a resposta do adsb.lol e guarda-a no KV `AIR_KV`. Exige o segredo `AIR_PUSH_TOKEN` (`wrangler secret put`) | — |
| `/v1/markets` | Yahoo Finance (query1 → query2): PSI 20 (`PSI20.LS`, com 3 meses de fechos), DAX, CAC 40, IBEX 35, FTSE 100, EURO STOXX 50 e 8 constituintes do PSI; fecho anterior = fecho diário anterior | 5 min · 4 dias |
| `/v1/indicators` | Yahoo Finance (query1 → query2): VIX, ouro (GC=F), prata (SI=F), S&P 500, WTI (CL=F) e gás natural (NG=F) | 5 min · 4 dias |
| `/v1/electricity?date=AAAA-MM-DD` | OMIE `MARGINALPDBCPT` (zona PT); dia ainda não publicado → `200 {published:false}`; só datas de há 32 dias até amanhã (calendário de Madrid), fora disso `400` | 5 min · 1 dia |
| `/v1/news-pt` | RTP → Público → Google News | 5 min · 1 dia |
| `/v1/news-world` | BBC World → Google News | 5 min · 1 dia |
| `/v1/feed-icg`, `/v1/feed-gpf`, `/v1/feed-fa` | Crisis Group, Geopolitical Futures, BBC World (RSS) | 15 min · 2 dias |
| `/v1/crypto` | CoinGecko → Binance → Kraken → CoinPaprika (EUR, 24h; o Kraken dá a variação desde as 00:00 UTC) | 90 s (30 min se vier do CoinPaprika) · 1 dia |
| `/v1/ttf` | Yahoo Finance `TTF=F` (só EUR), com série diária de 3 meses | 15 min · 7 dias |
| `/v1/agri` | Yahoo Finance: trigo, milho, soja, café, açúcar, algodão (`query1` → `query2`) | 15 min · 7 dias |
| `/v1/euribor` | BCE, médias mensais 1M/3M/6M/12M (`FM.M.U2.EUR.RT.MM.*.HSTA`; o BCE demora 16–25 s) | 12 h · 45 dias (cópia até 3 dias + atualização em segundo plano) |
| `/v1/dams` | SNIRH `tabelageral.php` → `data/dams.json` do site | 6 h · 45 dias (cópia até 3 dias + atualização em segundo plano) |
| `/v1/hotspots` | NASA FIRMS, VIIRS das últimas 24 h (CSV públicos, filtrados ao contorno de Portugal); usado pela Proteção Civil | 30 min · 6 h |
| `POST /mcp` | Servidor MCP (`worker/src/mcp.js`): Streamable HTTP sem estado, só leitura, sem autenticação; as ferramentas chamam por dentro `/v1/electricity` (datas de há 31 dias até amanhã) e `/v1/euribor`, e lêem os `data/*.json` do site. Pedido até 64 KB; `GET` → 405; a regra de `Origin` aplica-se | a das rotas usadas · JSON do site 1 h |
| `GET /mcp/server-card` | *Server card* MCP (SEP-2127), CORS `*` (metadado público, antes da verificação de origem) | 1 h |

**Fornecedores que recusam pedidos da Cloudflare** (verificado em 20/11/2026): Google News (503), CoinGecko (403/429), SNIRH (403) e GDELT (429/timeout). Por isso as notícias usam RTP/Público/BBC primeiro, a rota de cripto passa para o Kraken quando o CoinGecko recusa (a Binance devolvia 403 à Cloudflare a 20/11 e não chegou a ser usada a 09/12; o CoinPaprika fica como última reserva), e a rota `/v1/dams` lê `data/dams.json` (atualizado nas máquinas do mantenedor) quando o SNIRH recusa. A 23/11/2026 o SNIRH respondia 520 à Cloudflare. A 08/12/2026 a cripto falhava nos dois fornecedores (CoinGecko 429, CoinPaprika 402): `/v1/crypto` servia a cópia de reserva, que dura 1 dia. A 09/12/2026, com as reservas novas publicadas (Worker `ce78c909`), servia `state: live` com a fonte Kraken e as seis moedas.

**Deploy (manual):** um merge na `main` **não** publica o Worker. Correr o workflow **Deploy data gateway** (`gh workflow run "Deploy data gateway" --ref main`), que publica com Wrangler e verifica as rotas e o CORS. Usa os secrets de repositório `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` (configurados); nunca os guardes no repositório. Alternativa local: `npx wrangler deploy --config worker/wrangler.toml`. O Wrangler mantém `workers.dev` ativo e desativa URLs de preview.

**Acesso para agentes de IA — o que manter sincronizado.** Os ficheiros de descoberta vivem na raiz do domínio, no repositório `lcmadeira.github.io` (`robots.txt` e `.well-known/`). Teste de *agent readiness* da Cloudflare: 25 → 75/100 a 30-11-2026. Os 3 pontos que faltam (cabeçalhos `Link`, negociação de Markdown, DNS-AID) não são possíveis no GitHub Pages.

- Ao mudar ferramentas, a versão ou o URL em `worker/src/mcp.js`: correr os testes, fazer o deploy do Worker e regenerar o *card* estático com `node scripts/mcp-server-card.mjs > ../lcmadeira.github.io/.well-known/mcp/server-card.json`. O *pull request* desse ficheiro vai para o repositório da raiz.
- Ao expor um `data/*.json` novo (ou retirar um), atualizar:
  - neste repositório: `DATASETS` em `src/webmcp.js` (e depois `bump-asset-versions.py`), `openapi.json` e `DATASETS` em `worker/src/mcp.js`. Os testes `webmcp` e `gateway-mcp` verificam a coerência com `data/`;
  - a regra da cadência esperada em `scripts/lib/data-freshness.mjs`, para a vigia de frescura;
  - na raiz: a tabela do `SKILL.md` (`.well-known/agent-skills/portugal-hoje-dados/`) e o `digest` SHA-256 em `.well-known/agent-skills/index.json` (`sha256sum` do `SKILL.md`).
- Verificar depois da publicação: `curl` aos ficheiros de `/.well-known/` (200, JSON válido, CORS `*`), comparar o `digest` com o `SKILL.md` publicado e repetir o teste.

### Dados atualizados fora do browser (`data/*.json`)

Algumas fontes recusam servidores (Cloudflare e runners do GitHub) ou são demasiado lentas para o browser, mas respondem a um IP doméstico. Para estas, `scripts/update-data.mjs` corre os atualizadores e escreve ficheiros estáticos que o GitHub Pages serve no mesmo domínio (as reservas de gás, que precisam de chave, só são atualizadas pelo GitHub Actions):

| Ficheiro | Script | Fonte | Frequência da fonte |
|---|---|---|---|
| `data/dams.json` | `scripts/update-dams.mjs` | SNIRH/APA, boletim mensal de albufeiras (mesmo leitor que o Worker) | mensal |
| `data/cabaz.json` | `scripts/update-cabaz.mjs` + `scripts/lib/cabaz-news.mjs` | notícias Lusa sobre o boletim DECO PROteste (Google News RSS) | semanal (quartas) |
| `data/imob.json` | `scripts/update-imob.mjs` + `scripts/lib/ine-imob.mjs` | INE, indicador 0012234 (mediana das vendas por m², últimos 12 meses) | trimestral |
| `data/exports.json` | `scripts/update-exports.mjs` + `scripts/lib/ine-exports.mjs` | INE, indicador 0001400 (exportações de bens por destino e grupo CGCE; quota nos últimos 12 meses). O INE demora até 15 s a aceitar a ligação e responde 429 a pedidos seguidos, por isso usa `scripts/lib/http-json.mjs` (90 s, 3 tentativas espaçadas) | mensal |
| `data/aforro.json` | `scripts/update-aforro.mjs` + `scripts/lib/igcp-aforro.mjs` | IGCP, notícia mensal com a taxa dos Certificados de Aforro (Série F); e a ficha técnica dos Certificados do Tesouro «série 5» (taxas fixas, campo `ct`) | mensal |
| `data/lottery.json` | `scripts/update-lottery.mjs` + `scripts/lib/santacasa-results.mjs` | Santa Casa, páginas de resultados do Euromilhões e do Totoloto (só HTML, sem CORS). Os sorteios são à noite, por isso o resultado aparece na corrida da manhã seguinte; ao sábado e ao domingo também pelo GitHub Actions | após cada sorteio |
| `data/treasury.json` | `scripts/update-treasury.mjs` + `scripts/lib/treasury-curve.mjs` | US Treasury, curva diária (o CSV deixou de ter CORS) | dias úteis |
| `data/fuel-forecast.json` | `scripts/update-fuel-forecast.mjs` + `scripts/lib/fuel-forecast.mjs` | Estimativa própria: futuros de gasóleo e gasolina e EUR/USD (Yahoo Finance); acerto medido com a API Aberta. Direção certa em 92 % (gasóleo) e 84 % (gasolina) de 62 semanas testadas contra o Weekly Oil Bulletin da Comissão Europeia; não prevê mexidas no ISP | quinta a segunda |
| `data/feed.xml`, `data/calendar.ics`, `data/feed-entries.json` | `scripts/update-feeds.mjs` + `scripts/lib/feeds.mjs` | Feed Atom das novidades e calendário com prazos fiscais, BCE, Fed e feriados, para subscrever fora do painel. Corre depois dos outros atualizadores | quando há mudanças |
| `data/share/*.png` | `scripts/lib/share-images.mjs` (chamado por `update-feeds.mjs`) | Imagem 1080×1350 de cada novidade, fotografada com o Firefox sem janela e ligada no feed (`link rel="enclosure"`). O nome leva um resumo do texto, para nunca mostrar números antigos; são apagadas quando a entrada sai do feed. Sem Firefox, ou com `DASH_SHARE_IMAGES=off`, o feed sai sem imagem (`DASH_FIREFOX` indica outro executável). |
| `data/mibgas.json` | `scripts/update-mibgas.mjs` + `scripts/lib/mibgas.mjs` | MIBGAS, preço diário do gás (PVB, D+1) | diário |
| `data/gas-storage.json` | `scripts/update-gas-storage.mjs` + `scripts/lib/gas-storage.mjs` | GIE AGSI, percentagem de enchimento das reservas (UE e sete países). Fora do `update-data.mjs`: corre em `update-gas-storage.yml`, duas vezes por dia | diário |
| `data/salarios.json` | `scripts/update-wages.mjs` + `scripts/lib/ine-wages.mjs` | INE, remuneração bruta mensal média por trabalhador | trimestral |
| `combustiveis/`, `luz/`, `euribor/`, `feriados/`, `sitemap.xml` | `scripts/update-pages.mjs` + `scripts/lib/pages.mjs` | Páginas por tema (API Aberta, gateway, date.nager.at). O cron inclui-as no commit, além de `data/` | a cada corrida, se mudarem |

- Cada atualizador só reescreve o ficheiro quando os dados mudam e uma falha não impede os outros.
- **Barragens:** enquanto `data/dams.json` tiver o boletim do mês anterior, o SNIRH não é contactado (`scripts/lib/dams-period.mjs`). O SNIRH tem cortes frequentes.
- **Cabaz:** são lidos os títulos que nomeiam a DECO, os que começam por "Cabaz alimentar sobe/desce…" e os que dizem "cabaz alimentar … sobe/desce para NNN,NN euros" em qualquer ponto (os cabazes da Madeira e dos Açores ficam de fora nesta última forma). Um valor semanal só é aceite se ≥2 jornais derem o mesmo valor sem empate, ou se a variação anunciada num título bater certo, ao cêntimo, com a semana anterior conhecida, ou, quando os títulos não trazem o valor, se ≥2 jornais anunciarem a mesma variação sobre a semana anterior conhecida; uma semana em falta pode ser calculada pela variação da seguinte; saltos > 15 € são rejeitados.
- **Execução:** cron diário em duas máquinas do mantenedor, com o mesmo script `~/scripts/dash-update-dams.sh`: no portátil às 10:20 e às 21:30, e no homeserver às 11:00 (desde 10/12/2026; costuma estar desligado ao fim de semana). O script usa uma cópia própria do repositório em `~/.local/share/dash-dams-repo`, corre `node scripts/update-data.mjs` e publica `data/`, as páginas por tema (`combustiveis/`, `luz/`, `euribor/`, `feriados/`) e o `sitemap.xml` na `main` com `scripts/publish-data.sh`, só quando há alterações. Se alguma fonte falhar, publica o que já há antes de esperar e repetir (registo em `~/.local/state/dash-update-dams.log`). Se a `main` tiver avançado durante a recolha, o commit é reposto em cima dela (até 3 tentativas de push); em caso de conflito os dados são recolhidos outra vez, e uma publicação falhada fica no registo com `AVISO: publicação falhou`. Para acrescentar uma fonte nova basta juntá-la à lista em `scripts/update-data.mjs`. Ao sábado e ao domingo, os resultados do Euromilhões e do Totoloto são também atualizados pelo GitHub Actions (`.github/workflows/update-lottery.yml`), porque as duas máquinas podem estar desligadas. O preço do MIBGAS é ainda atualizado todos os dias pelo GitHub Actions (`.github/workflows/update-mibgas.yml`, 18:30 UTC); a execução das 21:30 só acontece se o portátil estiver ligado a essa hora.
- **Vigia de frescura:** todos os dias às 14:00 UTC, `.github/workflows/data-freshness.yml` compara a data de cada `data/*.json` com a cadência esperada, e a dos valores fixos do código com o seu prazo de revisão (limites em `scripts/lib/data-freshness.mjs`). Se algo estiver atrasado, abre ou atualiza um issue com a etiqueta `dados-atrasados` e fecha-o quando voltar ao normal. Localmente: `npm run check:freshness`. O painel do homelab (`homelab-scripts`, cartão «Dados do dash») lê esse issue e as execuções do workflow: mudar a etiqueta `dados-atrasados` ou o nome `data-freshness.yml` obriga a mudar o painel.
- **Verificador de factos:** a vigia só vê a idade dos valores fixos. Um agente semanal na nuvem (segundas, 08:00 de Lisboa) confere se estão certos, segundo `docs/verificador.md`, e abre um issue `valores-a-rever` quando encontra um errado. Não altera código.
- Manualmente: `node scripts/update-data.mjs` (ou um dos scripts individuais) e fazer commit dos ficheiros de `data/` alterados.

### Cache e consola do browser

O estado dos dados e o resumo “Portugal hoje” usam uma hierarquia tipográfica mais legível, contagens agrupadas e cartões de observação com maior contraste, preservando os mesmos dados e controlos. Os estados continuam identificados por cor e texto, e os cartões mantêm foco visível e adaptação a ecrãs pequenos.

Os botões de vista **Tudo**, **Portugal**, **Economia**, **Mercados** e **Mundo** correspondem às secções e filtram os cards sem alterar a personalização guardada de ordem/visibilidade; a escolha fica no armazenamento local deste browser. O resumo de dados também mostra quantos estados já incluem fonte ou data observada. Estes indicadores são uma medida de cobertura de proveniência, não uma garantia de que a fonte esteja atualizada.

O GitHub Pages e o service worker guardam HTML, CSS e JavaScript por URL. **Ao alterar qualquer ficheiro `.css`/`.js` referenciado em `index.html`, atualiza o parâmetro `?v=`** e, nos `<script>` com `integrity="sha384-…"` (por exemplo `src/ui.js`, `src/layout.js`, `src/cards/civil-protection.js`), **recalcula o hash SRI**, senão o browser recusa o ficheiro. O script `python3 scripts/bump-asset-versions.py AAAAMMDD-N` faz as duas coisas para os ficheiros alterados face à `main`. Para confirmar uma publicação, faz uma atualização forçada (`Ctrl+Shift+R`). O HTML atual não declara recursos `preload`; ao investigar avisos desse tipo, verifica o URL completo, pois widgets e folhas de estilo externas também podem criar as suas próprias sugestões de carregamento.

Os widgets TradingView são montados quando se aproximam da área visível. As tabs do mapa de calor mantêm os widgets já visitados montados para evitar recarregamentos ao alternar entre mercados. Os embeds externos ainda podem emitir avisos de `preload` dentro dos seus próprios iframes quando carregam; esses recursos são geridos pelo TradingView. Os widgets são preparados a partir de elementos `<template>` e carregados com `IntersectionObserver`, seguindo a [orientação oficial do TradingView](https://www.tradingview.com/widget-docs/tutorials/iframe/lazy-loading/).

## Credenciais de APIs

A integração com a Twelve Data está desativada. Não coloques chaves API em `src/config.js`, `index.html` ou noutro ficheiro servido ao browser: qualquer visitante pode lê-las. Uma futura integração deve enviar pedidos através de um endpoint de backend que mantenha a credencial no servidor.

As reservas de gás usam uma chave gratuita da AGSI+ (registo em <https://agsi.gie.eu/account>), guardada só no segredo `AGSI_API_KEY` do GitHub Actions; o browser lê apenas `data/gas-storage.json`. A GIE exige que a fonte seja identificada. Para trocar a chave: `gh secret set AGSI_API_KEY`.

## Fontes de dados (alto nível)

O painel combina fontes públicas, sem chave no browser:

- **IPMA**: previsão (IDs `globalIdLocal` oficiais de `api.ipma.pt/open-data/distrits-islands.json`) e avisos meteorológicos; **date.nager.at** (feriados)
- **API Aberta** (`api.apiaberta.pt`, CORS para o site e `localhost`, 30 pedidos/min sem chave): combustíveis PT, catálogo sísmico do IPMA, taxas Banco de Portugal (BCE e crédito à habitação), Proteção Civil (ANEPC/fogos.pt e risco IPMA) e alertas da Carris Metropolitana; **MITECO/MINETUR** (combustíveis ES)
- **BCE** (Euribor, via gateway), **Eurostat** (IHPC `PRC_HICP_MINR`, ECOICOP v2), **Tesouro dos EUA** (curva diária, spread 10Y−2Y), **INE** (habitação 0012234), **MIBGAS** (gás ibérico), **GIE AGSI** (reservas de gás), **SNIRH/APA** (barragens), **DECO PROteste via Lusa** (cabaz)
- **OMIE** (preços do mercado diário, zona portuguesa; ficheiros `MARGINALPDBCPT`)
- **CoinGecko**, **Binance** (espelho público `data-api.binance.vision`), **Kraken** e **CoinPaprika** (cripto; as três últimas são reservas sem chave, e o CoinPaprika vem por último por precisar de 6 pedidos e ter limite mensal), **Yahoo Finance** (mercados, TTF e agrícolas, via gateway). O **Stooq** deixou de responder em 2026 e foi retirado (23/11/2026).
- **Open-Meteo (Air Quality / CAMS + UV)** (qualidade do ar), **adsb.lol** (ODbL, tráfego aéreo ADS-B)
- **USGS** (sismos, alternativa ao IPMA), **FRED** (spread, alternativa ao Tesouro)
- **Santa Casa** (Euromilhões e Totoloto), **IGCP** (Certificados), **Eurostat** (desemprego `une_rt_m`, PIB `namq_10_gdp`), **Open-Meteo Marine** (ondas e marés), **NASA FIRMS** (pontos de calor), **Portal das Finanças** e Diário da República (prazos fiscais, escritos à mão), **IMF PortWatch** (Ormuz), **Natural Earth** (costa dos mapas)
- Notícias e geopolítica: RTP, Público, BBC, Crisis Group, Geopolitical Futures e Google News RSS

Notas:

Dados fora do gateway e de `data/` continuam dependentes dos fornecedores e, em último recurso, de proxies públicos. Falhas mantêm estados de cache/fallback identificados; uma mensagem de fallback não representa uma cotação atual.

- Alguns endpoints recorrem a **proxies CORS públicos** (ex.: `allorigins`, `corsproxy`) apenas como último recurso e podem falhar por indisponibilidade/limites.
- **Séries que mudaram de endereço em 2026** (documentado para evitar regressões): Eurostat congelou `PRC_HICP_MANR` em dez/2025 (o IHPC passou a `PRC_HICP_MINR`, `unit=RCH_A`, `coicop18=TOTAL`); a chave da Euribor no BCE é `RT` e não `RT0`, e a Euribor a 1 semana foi descontinuada em 2018; o INE 0009494 parou em 2021 (usar 0012234); a FRED deixou de responder de forma fiável; a página do SNIRH passou a mapa (os dados estão em `tabelageral.php`); a conta pública da AISHub deixou de ser aceite; o Stooq não responde.
- A API Air Quality da Open-Meteo usa `nitrogen_dioxide`, `ozone` e `sulphur_dioxide` para os poluentes; o card converte estes campos para os nomes internos `no2`, `o3` e `so2`.
- O card PSI 20 obtém as cotações pelo gateway (`/v1/markets`, Yahoo), usa Yahoo por proxies públicos para símbolos em falta e oculta os valores de referência quando não há cotações atuais. A ligação oficial da Euronext permanece disponível para consulta.
- O card de geopolítica pede em paralelo os três feeds RSS (`/v1/feed-icg`, `/v1/feed-gpf`, `/v1/feed-fa`), até 8 artigos de cada, e recorre a proxies públicos só para o feed cujo gateway falhar. O GDELT saiu a 26/11/2026: recusava a Cloudflare e passou a recusar também pedidos isolados de outros IPs (429). O card de cripto tenta CoinGecko diretamente antes de recorrer a proxies.
- O card de eletricidade usa o ficheiro diário oficial OMIE `MARGINALPDBCPT` da zona portuguesa pelo gateway. O OMIE passou a publicar períodos de 15 minutos em outubro de 2025; a média diária e o gráfico usam agregação horária, enquanto a janela de três horas é calculada sobre os períodos originais. Horas de mercado são apresentadas no fuso CET/CEST (uma hora à frente de Portugal continental). O dia seguinte só existe depois da publicação OMIE (à tarde); até lá o card mostra "Ainda não publicado". O spot é grossista; não se infere a fatura nem se apresentam tarifas fixas hardcoded. O estimador doméstico calcula apenas o subtotal com os preços contratuais introduzidos localmente. Ver [preços OMIE](https://www.omie.es/pt/market-results/daily/daily-market/day-ahead-price) e [tarifas/horários ERSE](https://www.erse.pt/atividade/regulacao/tarifas-e-precos-eletricidade/).
- Euribor: a «Tendência» do card compara a taxa a 6 meses com a de três meses antes (menos de 0,05 pp conta como estável). Se um prazo não vier do BCE, o card diz «BCE parcial», mostra a data do valor de referência desse prazo e não guarda a leitura; uma leitura completa anterior tem prioridade.
- Euribor: a próxima reunião do BCE vem das datas oficiais em `src/widgets/economic-calendar.js` (`window.ECB_MEETING_DATES`); a nota de `EURIBOR_FALLBACK.bceNext` é escrita à mão, datada, e só aparece enquanto a reunião a que se refere for a próxima. O card não mostra probabilidades de decisão: não há fonte para elas.
- Imobiliário: o preço (total/novos/existentes) é automático; as transações são uma referência fixa do 3.º trimestre de 2026 e as regiões, municípios e tendência IPHab são valores fixos (2.º e 3.º trimestres de 2026), confirmados na imprensa. Ao atualizá-los, mudar também `IMOB_REFERENCE_PERIODS` em `src/config.js`: a vigia diária («Data freshness») abre o issue `dados-atrasados` quando ficam para trás.
- Quando o gateway e os proxies não respondem, o card TTF usa o último ponto manual da série e identifica-o como referência estática. O card do gás mostra o TTF, o MIBGAS e as reservas europeias (`data/gas-storage.json`, GIE AGSI, atualizado duas vezes por dia pelo workflow `update-gas-storage.yml`); as tarifas reguladas são as da ERSE para o ano-gás 2026-2027 (`GAS_TARIFAS` em `src/config.js`), com as faturas de 2027 a partir de 1 de janeiro.
- O contexto de sessão da Euronext Lisboa usa o [calendário oficial de feriados](https://www.euronext.com/en/trading/trading-hours-holidays) e o horário regular publicado pelo [Santander](https://www.santander.pt/onebroker); em 24 e 31 de dezembro de 2026 identifica sessão curta sem assumir a hora de fecho, ainda por confirmar pela Euronext.
- Não há uma fonte pública de cotações do PSI autorizada/configurada. A Euronext apresenta opções de dados/feeds e indica que a exibição pública está sujeita a políticas de licença; dados atrasados gratuitos são para uso interno, pelo que o painel mantém as cotações ausentes ocultas até existir uma fonte compatível com publicação pública ([políticas Euronext](https://www.euronext.com/en/data/real-time-data/pricing-specs-agreements/market-data-pricing-policies), [Euronext Stream API](https://www.euronext.com/en/products-services/euronext-stream-api)).
- O envelope local mantém `{d, ts}` e aceita `meta` opcional com `source`, `state`, `observedAt` e `reason`; `ts` continua a indicar quando o browser guardou a resposta, não quando o fornecedor observou o dado.
- Certas funcionalidades (ex.: notificações periódicas) estão condicionadas por CORS — ver `ROADMAP.md`.

- Os códigos do tempo seguem a tabela oficial do IPMA (`weather-type-classe.json`; fixture e teste em `tests/`).

## Manutenção anual

| O quê | Onde | Antes de |
|---|---|---|
| Calendário escolar 2027/28 | `SCHOOL_YEARS` em `src/cards/holidays.js` | julho de 2027 |
| Prazos fiscais de 2028 | `TAX_DEADLINES` em `src/cards/tax-calendar.js` | dezembro de 2027 |
| Reuniões Fed e BCE de 2028 | `src/widgets/economic-calendar.js` e `cal` em `STATIC_REFERENCE_POLICY` | dezembro de 2027 |

## Manutenção mensal

Os valores de reserva da Euribor e do IHPC (`EURIBOR_FALLBACK`, `INFLATION_FALLBACK` e as datas em `STATIC_REFERENCE_POLICY` de `src/config.js`) são gerados: `node scripts/update-fallbacks.mjs` (`--dry-run` só mostra) lê as médias mensais do BCE no gateway e o IHPC no Eurostat e reescreve apenas os blocos marcados `// <auto:…>`. Depois: `python3 scripts/bump-asset-versions.py AAAAMMDD-N`, `npm test` e uma pull request. Ficam à mão as taxas BCE de reserva, `bceNext` (reunião seguinte e nota), `peak` e `spreadBancario`; as taxas BCE em direto vêm do Banco de Portugal.

## Roadmap

Ver `ROADMAP.md`.

## CI/CD

Pipeline GitHub Actions (`.github/workflows/ci.yml`) executado em push e PR:

| Job | Descrição | Falha se... |
|---|---|---|
| `lint-js` | ESLint no JavaScript inline do `index.html` e nos ficheiros listados em `package.json` (todos os de `src/cards/`, garantido por um teste), testes Node e verificação do `?v=` | Erros de lint, testes falhados ou `?v=` por atualizar |
| `lint-py` | Ruff e testes unitários Python do servidor de desenvolvimento | Erros de lint ou regressões no proxy |
| `validate-html` | html-validate na estrutura HTML | Erros estruturais ou acessibilidade |
| `secret-scan` | Regex por API keys hardcoded em `index.html`, `dev_server.py`, `src/`, `worker/` e `tests/` | Encontrar secrets em código ativo |
| `cdn-health` | curl nos CDNs críticos (Chart.js, html2canvas-pro, jspdf, Google Fonts) | HTTP != 200 |
| `file-size` | Tamanho do `index.html` | Warning se > 700KB |

Um workflow separado, agendado diariamente e executável manualmente, verifica a página publicada e os catorze recursos locais críticos (incluindo o card de eletricidade), e corre um smoke test Chromium sem depender dos fornecedores de dados externos. Para repetir a verificação HTTP noutro endereço: `DASHBOARD_URL=https://exemplo.test/ npm run check:published`.

### Executar lint localmente

```bash
npm ci --no-bin-links  # instalar versões fixadas no package-lock.json
npm run lint         # ESLint
npm run validate     # html-validate
npm run lint:py     # Ruff (requer Python)
npm test            # testes Node (cards, gateway, atualizadores de data/)
python3 -m unittest discover -s tests -p 'test_*.py'
npm run check:freshness   # idade dos data/*.json
npm run check:gateway     # rotas e CORS do gateway publicado
```

## Estrutura do repositório

- `index.html` — estrutura da página, das secções e dos cards, com referências aos estilos e scripts (`?v=` e SRI)
- `styles.css` — estilos globais; tokens de cor/tipografia no `:root` e regras comuns no bloco "Sistema visual v2" (fim do ficheiro)
- `src/app.js` — lógica principal, carregada como script clássico para manter compatibilidade com handlers inline; `CARD_SECTIONS` define a secção de cada card e o comentário `/* exported */` lista os globais usados pelo HTML
- `src/layout.js` — grelha em mosaico (alturas por `ResizeObserver`)
- `src/map.js` — mapas em canvas (voos, sismos, conflitos); `src/theme.js` — tema claro/escuro; `src/card-collapse.js` — cards recolhíveis no telemóvel
- `src/config.js` — configuração, referências estáticas (`STATIC_REFERENCE_POLICY`), IDs IPMA oficiais
- `src/cache.js`, `src/fetch.js`, `src/ui.js` — helpers partilhados (cache com TTL e proveniência, pedidos com fallback e `dataApiUrl`, badges e vistas), documentados com JSDoc
- `src/core.js` (utilitários comuns, ex.: `nf`), `src/market-calendar.js` (sessão da Euronext Lisboa), `src/export-data.js` (linhas do CSV/JSON), `src/webmcp.js` (ferramentas para agentes de IA), `src/offline.js` e `sw.js` (modo offline)
- `manifest.webmanifest`, `pwa-icon.svg`, `og.png` (modelo em `scripts/og-image.html`) e `openapi.json`
- `src/share.js` — botão «Partilhar» nos cards de dados (imagem 4:5 gerada com html2canvas-pro; lista `SHAREABLE`)
- `src/cards/` — um ficheiro por card (ex.: `tax-calendar.js` com os prazos fiscais, escritos à mão: ver «Manutenção anual»; `sea.js` com ondas e marés da Open-Meteo Marine, `jobs-gdp.js` com desemprego e PIB do Eurostat, `lottery.js` com os sorteios e «A minha aposta», `ahead.js` com «A seguir», `profile.js` com «O meu perfil», `civil-protection.js`, `euribor.js`, `dams.js`, `gas-markets.js` com TTF e gás PT); `src/widgets/` — relógios das praças e calendário económico
- `data/` — `dams.json`, `cabaz.json`, `imob.json`, `exports.json`, `aforro.json`, `salarios.json`, `mibgas.json`, `gas-storage.json`, `lottery.json`, `treasury.json`, `fuel-forecast.json`, `geo/` (costa dos mapas, gerada à mão), `feed.xml`, `feed-entries.json`, `calendar.ics`, `share/`, gerados por `scripts/update-data.mjs` (o `lottery.json` também pelo `update-lottery.yml`, o `mibgas.json` pelo `update-mibgas.yml` e o `gas-storage.json` só pelo `update-gas-storage.yml`; não editar à mão, exceto para corrigir)
- `scripts/` — atualizadores de `data/` (`update-*.mjs`, `lib/`), `update-fallbacks.mjs` (valores de reserva da Euribor e do IHPC em `src/config.js`, à mão: ver «Manutenção mensal»), `publish-data.sh` (publica os dados mesmo que a `main` tenha avançado), `build-map-geo.mjs`, `bump-asset-versions.py`, `check-asset-versions.mjs` e `check-data-freshness.mjs`, `mcp-server-card.mjs`, verificações da publicação e do gateway, smoke test em browser
- `combustiveis/`, `luz/`, `euribor/`, `feriados/` e `sitemap.xml` — páginas por tema geradas por `scripts/update-pages.mjs` (não editar à mão)
- `worker/` — gateway Cloudflare (rotas, validação, cache na edge, contingência stale); `worker/wrangler.toml` com `DASH_ORIGIN`
- `dev_server.py` — servidor de desenvolvimento com proxy CORS local
- `tests/` — testes Node (`npm test`) e Python do servidor de desenvolvimento; `tests/fixtures/` com respostas reais de fontes (INE, Eurostat, Tesouro dos EUA, SNIRH, Google News, IPMA, IGCP, Santa Casa, Open-Meteo Marine)
- `docs/verificador.md` — instruções do verificador de factos semanal
- `ROADMAP.md` — plano de evolução e histórico
- `package.json`, `eslint.config.js`, `.htmlvalidate.json` — ferramentas de lint/validação
- `.github/workflows/` — `ci.yml` (CI), `published-smoke.yml` (verificação diária da publicação), `deploy-data-gateway.yml` (deploy manual do Worker), `update-lottery.yml` (resultados da lotaria ao fim de semana), `update-mibgas.yml` (preço do MIBGAS), `update-gas-storage.yml` (reservas de gás), `data-freshness.yml` (vigia da idade dos dados)

