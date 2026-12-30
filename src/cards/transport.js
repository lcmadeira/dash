/* global Date, document, window, fetchJsonFirstOk, lsGet, lsSet */
(() => {
/* ══════════════════════════════════════════════════════
   TRANSPORTES PT
   ══════════════════════════════════════════════════════ */
/* Separador escolhido: loadTransp refaz o card (arranque, entrada no ecrã, ↺) e repõe-no. */
let TR_TAB="passes";
const TR_TAB_BTN={passes:"tr-tab-p",horarios:"tr-tab-h",autocarros:"tr-tab-b",alertas:"tr-tab-a"};
function switchTr(tab,btn){
  TR_TAB=tab;
  document.querySelectorAll("#tr-tab-p,#tr-tab-h,#tr-tab-b,#tr-tab-a").forEach(b=>b.classList.remove("on"));
  btn.classList.add("on");
  [["tr-passes","passes"],["tr-horarios","horarios"],["tr-autocarros","autocarros"],["tr-alertas","alertas"]].forEach(([id,name])=>{
    const panel=document.getElementById(id);
    if(panel) panel.style.display=tab===name?"":"none";
  });
  if(tab==="alertas") loadCarrisAlerts();
}

/* ── Alertas Carris Metropolitana (API Aberta) ── */
const CARRIS_ALERTS_URL="https://api.apiaberta.pt/v1/carris/alerts";
const CARRIS_EFFECT={SIGNIFICANT_DELAYS:"Atrasos",DETOUR:"Desvio",REDUCED_SERVICE:"Serviço reduzido",NO_SERVICE:"Sem serviço",STOP_MOVED:"Paragem mudada",MODIFIED_SERVICE:"Serviço alterado",OTHER_EFFECT:"Alteração",UNKNOWN_EFFECT:"Alteração"};
const CARRIS_CAUSE={STRIKE:"Greve",DEMONSTRATION:"Manifestação",CONSTRUCTION:"Obras",ACCIDENT:"Acidente",WEATHER:"Meteorologia",TECHNICAL_PROBLEM:"Avaria",OTHER_CAUSE:"Outra causa",UNKNOWN_CAUSE:"Outra causa"};
const CARRIS_PRIORITY={NO_SERVICE:0,REDUCED_SERVICE:1,DETOUR:2,SIGNIFICANT_DELAYS:3};
let carrisAlerts=null;

function escTr(value){
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}

/** Normaliza e ordena alertas: greves e cortes de serviço primeiro. */
function normalizeCarrisAlerts(list){
  return (Array.isArray(list)?list:[])
    .filter(a=>a&&a.active!==false&&typeof a.header_pt==="string")
    .map(a=>{
      const parts=a.header_pt.split(" | ");
      /* Só é concelho um prefixo de texto simples (sem números de linha nem "Área 4: …"). */
      const hasMunicipality=parts.length>1&&/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s,'-]*$/.test(parts[0].trim())&&!/^(linhas?|área)\b/i.test(parts[0].trim());
      return {
        municipality: hasMunicipality?parts[0].trim():"Área metropolitana",
        title: hasMunicipality?parts.slice(1).join(" | ").trim():a.header_pt.trim(),
        description: String(a.description_pt||"").trim(),
        effect: CARRIS_EFFECT[a.effect]||"Alteração",
        cause: CARRIS_CAUSE[a.cause]||"",
        strike: a.cause==="STRIKE",
        rank: (a.cause==="STRIKE"?-1:0)+(CARRIS_PRIORITY[a.effect]??4),
        lines: Array.isArray(a.lines)?a.lines:[],
        until: a.active_to||null,
      };
    })
    .sort((x,y)=>x.rank-y.rank||x.municipality.localeCompare(y.municipality,"pt"));
}

function renderCarrisAlerts(){
  const box=document.getElementById("tr-alertas");
  if(!box||!carrisAlerts) return;
  const sel=document.getElementById("carris-mun");
  const chosen=sel?sel.value:"";
  const munis=[...new Set(carrisAlerts.flatMap(a=>a.municipality.split(/\s+e\s+|,\s*/).map(m=>m.trim())))].filter(Boolean).sort((a,b)=>a.localeCompare(b,"pt"));
  const shown=chosen?carrisAlerts.filter(a=>a.municipality.includes(chosen)):carrisAlerts;
  const strikes=carrisAlerts.filter(a=>a.strike).length;
  box.innerHTML=`
    <div class="carris-head">
      <span><b>${window.nfr(carrisAlerts.length)}</b> alertas ativos${strikes?` · <b class="carris-strike">${window.nfr(strikes)} greve${strikes>1?"s":""}</b>`:""}</span>
      <select id="carris-mun" aria-label="Filtrar alertas por concelho" onchange="renderCarrisAlerts()">
        <option value="">Todos os concelhos</option>
        ${munis.map(m=>`<option value="${escTr(m)}"${m===chosen?" selected":""}>${escTr(m)}</option>`).join("")}
      </select>
    </div>
    <div class="carris-list">${shown.slice(0,12).map(a=>`
      <div class="carris-item${a.strike?" is-strike":""}" title="${escTr(a.description)}">
        <div class="carris-meta"><span>${escTr(a.effect)}${a.cause?` · ${escTr(a.cause)}`:""}</span><span>${escTr(a.municipality)}</span></div>
        <div class="carris-title">${escTr(a.title)}</div>
        ${a.until?`<div class="carris-until">até ${new Date(a.until).toLocaleDateString("pt-PT",{day:"numeric",month:"short",year:"numeric"})}</div>`:""}
      </div>`).join("")}
      ${shown.length>12?`<div class="carris-more">+${shown.length-12} alertas · filtre por concelho</div>`:""}
      ${shown.length?"":`<div class="carris-more">Sem alertas para este concelho.</div>`}
    </div>
    <div class="carris-src">Carris Metropolitana (TML) via <a href="https://apiaberta.pt/" target="_blank" rel="noopener noreferrer">API Aberta</a> · passe o rato para ver a descrição</div>`;
}

async function loadCarrisAlerts(force=false){
  const box=document.getElementById("tr-alertas");
  if(!box) return;
  if(carrisAlerts&&!force){ renderCarrisAlerts(); return; }
  box.innerHTML=`<div class="carris-more">A carregar alertas da Carris Metropolitana…</div>`;
  try{
    let raw=force?null:lsGet("carris_alerts_v1");
    if(!Array.isArray(raw)){
      const j=await fetchJsonFirstOk(CARRIS_ALERTS_URL,{},10000,["direct"],x=>Array.isArray(x?.data));
      raw=j.data;
      lsSet("carris_alerts_v1",raw,{source:"Carris Metropolitana via API Aberta",state:j.stale?"stale":"live",observedAt:Date.now()});
    }
    carrisAlerts=normalizeCarrisAlerts(raw);
    renderCarrisAlerts();
  }catch{
    box.innerHTML=`<div class="carris-more">Alertas da Carris Metropolitana indisponíveis de momento. <a href="https://www.carrismetropolitana.pt/alertas" target="_blank" rel="noopener noreferrer">Ver no site da Carris Metropolitana</a></div>`;
  }
}
function loadTransp(_force){
  const el=document.getElementById("transp-body");
  if(!el) return;

  /* ── DADOS ── */
  const PASSES=[
    {nome:"Navegante Metropolitano",preco:40,ico:"🔵",desc:"Metro+CP+Carris+STCP · ilimitado"},
    {nome:"Navegante Municipal LX", preco:30,ico:"🟢",desc:"Todos os operadores dentro de Lisboa"},
    {nome:"Navegante Municipal Porto",preco:30,ico:"🟣",desc:"Metro+STCP+CP dentro do Porto"},
    {nome:"Intermodal Porto (AMP)",  preco:40,ico:"🟡",desc:"Área Metropolitana do Porto"},
  ];
  /* 2027: metrolisboa.pt/2026/12/18/novas-tarifas-2027, tabela da CP em vigor a 1-1-2027 e
     andante.pt/noticias/andante-mantem-o-valor-dos-passes-em-2027 (lidos a 28-12-2026). Passes sem alteração. */
  const from2027=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Lisbon"}) >= "2027-01-01";
  const ANO=from2027?2027:2026;
  const BILHETES=[
    {op:"Carris/Metro Lisboa",simples:from2027?2.00:1.90,diario:from2027?7.55:7.25},
    {op:"CP Urbanos Lisboa · zona 1",simples:from2027?1.55:1.50,diario:from2027?6.90:6.70},
    {op:"Andante AMP · Z2",simples:from2027?1.45:1.40,diario:from2027?5.55:5.35},
  ];
  /* Ligações CP — tarifas dependem do serviço, classe e data de compra
     Durações Lisboa↔Évora do horário em vigor desde 13 Dez 2026 */
  const LIGACOES=[
    {orig:"Lisboa Or.",dest:"Porto Camp.",  dur:"2h55",tipo:"Alfa",col:"var(--c-blue)"},
    {orig:"Lisboa Or.",dest:"Faro",         dur:"2h45",tipo:"IC",  col:"var(--c-green)"},
    {orig:"Lisboa Or.",dest:"Coimbra B",    dur:"1h30",tipo:"Alfa",col:"var(--c-blue)"},
    {orig:"Porto Camp.",dest:"Vigo",        dur:"1h10",tipo:"Int.",col:"var(--c-violet)"},
    {orig:"Lisboa S.Ap.",dest:"Cascais",    dur:"0h40",tipo:"Urb.",col:"var(--c-amber)"},
    {orig:"Lisboa Rossio",dest:"Sintra",    dur:"0h40",tipo:"Urb.",col:"var(--c-amber)"},
    {orig:"Lisboa Or.",dest:"Évora",        dur:"1h39–1h47",tipo:"IC",  col:"var(--c-amber)"},
    {orig:"Évora",dest:"Lisboa Or.",        dur:"1h38–1h47",tipo:"IC",  col:"var(--c-amber)"},
    {orig:"Évora",dest:"Faro",             dur:"3h20",tipo:"IC",  col:"var(--c-green)"},
    {orig:"Évora",dest:"Porto Camp.",      dur:"4h25",tipo:"IC",  col:"var(--c-blue)"},
  ];
  /* Horários CP Lisboa↔Évora (Intercidades), em vigor desde 13 Dez 2026 · lidos a 30-12-2026 em
     cp.pt/info/documents/d/cp/comboios-lisboa-evora-beja-1. Ao rever, mudar STATIC_REFERENCE_POLICY.cp.
     obs "Seg–Sex" exclui feriados; "Fins de sem. e fer." é sábado, domingo e feriados. */
  const HORARIOS_LX_EV=[
    {p:"07:02",c:"08:49",tipo:"IC",obs:"Seg–Sex"},
    {p:"09:02",c:"10:43",tipo:"IC",obs:"Seg–Sex"},
    {p:"09:58",c:"11:42",tipo:"IC",obs:"Fins de sem. e fer."},
    {p:"13:35",c:"15:14",tipo:"IC",obs:"Seg–Sex"},
    {p:"17:02",c:"18:42",tipo:"IC",obs:"Diário"},
    {p:"19:02",c:"20:46",tipo:"IC",obs:"Diário"},
  ];
  const HORARIOS_EV_LX=[
    {p:"06:58",c:"08:36",tipo:"IC",obs:"Seg–Sex"},
    {p:"09:12",c:"10:57",tipo:"IC",obs:"Diário"},
    {p:"11:28",c:"13:06",tipo:"IC",obs:"Seg–Sex"},
    {p:"16:49",c:"18:36",tipo:"IC",obs:"Diário"},
    {p:"19:13",c:"20:57",tipo:"IC",obs:"Diário"},
  ];
  /* Autocarros com partida de Évora: só o que tem fonte oficial. Linhas da TAC lidas a 30-12-2026
     em tpac.pt/schedules; Beja no horário da CP. Sem preços, durações nem frequências. */
  const TAC={op:"TAC",url:"https://www.tpac.pt/schedules"};
  const AUTOCARROS_EVORA=[
    {dest:"Estremoz",             linhas:"linha 1104",        ico:"🏰",...TAC},
    {dest:"Portalegre",           linhas:"linha 1553",        ico:"🏔️",...TAC},
    {dest:"Montemor-o-Novo",      linhas:"linhas 1912 e 1916",ico:"🏘️",...TAC},
    {dest:"Reguengos de Monsaraz",linhas:"linhas 1102 e 1918",ico:"🍷",...TAC},
    {dest:"Arraiolos",            linhas:"linha 1205",        ico:"🏡",...TAC},
    {dest:"Mora",                 linhas:"linha 1913",        ico:"🌳",...TAC},
    {dest:"Beja",                 linhas:"comboio via Casa Branca",ico:"🌾",op:"CP",url:"https://www.cp.pt/info/documents/d/cp/comboios-lisboa-evora-beja-1"},
  ];

  /* ── RENDER ── */
  /* Dia e hora de Lisboa: os comboios que circulam dependem deles, não do fuso do browser. */
  const [hoje,hora]=new Date().toLocaleString("sv-SE",{timeZone:"Europe/Lisbon"}).split(" ");
  const [ano,mes,dia]=hoje.split("-").map(Number);
  const cur=Number(hora.slice(0,2))*60+Number(hora.slice(3,5));
  const feriados=["01-01","04-25","05-01","06-10","08-15","10-05","11-01","12-01","12-08","12-25"];
  const pascoa=window.easterSunday?.(ano);
  if(pascoa) for(const delta of [-2,0,60]) feriados.push(new Date(pascoa.getTime()+delta*864e5).toISOString().slice(5,10));
  const fimDeSemana=[0,6].includes(new Date(Date.UTC(ano,mes-1,dia)).getUTCDay())||feriados.includes(hoje.slice(5));
  const circula=t=>t.obs==="Diário"||(t.obs==="Seg–Sex")!==fimDeSemana;
  const minutos=t=>Number(t.p.slice(0,2))*60+Number(t.p.slice(3));

  function nextTrain(list){
    return list.find(t=>circula(t)&&minutos(t)>=cur);
  }
  function trainRow(t, nextT, accentCol){
    const isPast=!circula(t)||minutos(t)<cur;
    const isNext=t===nextT;
    const tipoCol=t.tipo==="IC"?"var(--c-blue)":"var(--c-green)";
    return `<div style="display:flex;align-items:center;gap:5px;padding:4px 6px;border-radius:5px;margin-bottom:2px;`
      +(isNext?`background:color-mix(in srgb, ${accentCol} 9%, transparent);border:1px solid color-mix(in srgb, ${accentCol} 27%, transparent);`:isPast?`opacity:.38;`:`background:var(--b2);`)+`">
      <span style="font-family:var(--mono);font-size:.74rem;font-weight:${isNext?700:400};color:${isPast?"var(--t3)":isNext?accentCol:"var(--text)"};min-width:38px">${window.nfr(t.p)}</span>
      <span style="font-size:.74rem;background:color-mix(in srgb, ${tipoCol} 13%, transparent);color:${tipoCol};border-radius:3px;padding:1px 4px">${window.nfr(t.tipo)}</span>
      <span style="font-size:.74rem;color:var(--t3);flex:1">${window.nfr(t.obs)}</span>
      <span style="font-size:.74rem;color:var(--t3)">${window.nfr(t.c)}</span>
      ${isNext?`<span style="font-size:.74rem;color:${accentCol};font-weight:600">▶</span>`:""}
    </div>`;
  }

  const nextLX=nextTrain(HORARIOS_LX_EV);
  const nextEV=nextTrain(HORARIOS_EV_LX);

  const semMais='<div style="font-size:.74rem;color:var(--amber);margin-top:3px">Sem mais partidas hoje</div>';

  /* Tab 1: Passes */
  const htmlPasses=`
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px">
      <div>
        <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">🎫 Passe Navegante ${ANO}</div>
        ${PASSES.map(p=>`<div style="background:var(--b2);border-radius:7px;padding:7px 9px;margin-bottom:4px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div><div style="font-size:.74rem;font-weight:600;color:var(--text)">${p.ico} ${window.nfr(p.nome)}</div>
              <div style="font-size:.74rem;color:var(--t3);margin-top:1px">${p.desc}</div></div>
            <div style="font-size:1.1rem;font-weight:800;color:var(--green);white-space:nowrap">${window.nfr(p.preco)}<span style="font-size:.74rem;color:var(--t3)"> €/mês</span></div>
          </div></div>`).join("")}
        <div style="font-size:.74rem;color:var(--t3);margin:4px 0 6px">Preços municipais e metropolitano mantidos em ${ANO}. A oferta regional no Alentejo varia por percurso e operador.</div>
        <div style="background:color-mix(in srgb, var(--c-blue) 7%, transparent);border-radius:6px;padding:6px 9px;margin-top:5px;font-size:.74rem;color:var(--t2);line-height:1.5">
          💡 <b style="color:var(--green)">Passe Metropolitano (40€/mês)</b> = ~25 viagens. Compensa a partir do 13.º dia útil com ida+volta.
        </div>
      </div>
      <div>
        <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">🎟 Tarifas urbanas ${ANO}</div>
        <table class="tbl">
          <thead>
            <tr><td>Operador</td><td class="r">Simples</td><td class="r">Diário</td></tr>
          </thead>
          <tbody>
            ${BILHETES.map(b=>`<tr>
              <td style="color:var(--text)">${window.nfr(b.op)}</td>
              <td class="r pri">${window.nf(b.simples, 2)}€</td>
              <td class="r muted">${b.diario?window.nf(b.diario, 2)+"€":"—"}</td>
            </tr>`).join("")}
          </tbody>
        </table>
        <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin:8px 0 5px">🚂 Ligações CP · tempos indicativos · consultar tarifa</div>
        ${LIGACOES.map(l=>`<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 7px;background:var(--surface);border:1px solid var(--b);border-radius:5px;margin-bottom:2px">
          <div><span style="font-size:.74rem;font-weight:600;color:var(--text)">${window.nfr(l.orig)} → ${window.nfr(l.dest)}</span>
            <span style="font-size:.74rem;color:var(--t3);margin-left:4px">${window.nfr(l.tipo)} · ${window.nfr(l.dur)}</span></div>
          <div style="font-size:.74rem;font-weight:600;color:var(--accent)">Consultar CP</div>
        </div>`).join("")}
        <div style="font-size:.74rem;color:var(--t3);margin-top:5px">Tarifários ocasionais ${ANO}. CP Lisboa: preço simples para zona 1; o total depende das zonas. <a href="https://www.cp.pt/passageiros/pt" target="_blank" rel="noopener noreferrer">Consultar CP</a> · <a href="https://www.metrolisboa.pt/${from2027?"2026/12/18/novas-tarifas-2027":"2025/12/19/novas-tarifas-2026"}/" target="_blank" rel="noopener noreferrer">Metro Lisboa</a> · <a href="https://andante.pt/comprar/andante-azul/" target="_blank" rel="noopener noreferrer">Andante</a></div>
        <div style="background:var(--b2);border-radius:5px;padding:5px 7px;margin-top:6px;font-size:.74rem;color:var(--t2)">O estado operacional e os avisos de greve da CP e do Metro não são consultados em direto; os alertas da Carris Metropolitana estão no separador ⚠ Alertas. Confirme junto dos operadores.</div>
      </div>
    </div>`;

  /* Tab 2: Horários CP Lisboa↔Évora */
  const htmlHor=`
    <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:6px">
      🚆 Horários CP Lisboa↔Évora
      <span style="font-size:.74rem;font-weight:400;color:var(--t3)"> · horário em vigor desde 13 Dez 2026 · confirmar alterações na CP</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px">
      <div>
        <div style="font-size:.74rem;font-weight:600;color:var(--amber);margin-bottom:4px">Lisboa Or. → Évora</div>
        ${HORARIOS_LX_EV.map(t=>trainRow(t,nextLX,"var(--c-amber)")).join("")}
        ${nextLX?"":semMais}
        <div style="font-size:.74rem;color:var(--t3);margin-top:3px">chegada Évora</div>
      </div>
      <div>
        <div style="font-size:.74rem;font-weight:600;color:var(--green);margin-bottom:4px">Évora → Lisboa Or.</div>
        ${HORARIOS_EV_LX.map(t=>trainRow(t,nextEV,"var(--c-green)")).join("")}
        ${nextEV?"":semMais}
        <div style="font-size:.74rem;color:var(--t3);margin-top:3px">chegada Lisboa</div>
      </div>
    </div>
    <div style="font-size:.74rem;color:var(--t3);margin-top:6px;line-height:1.5">
      IC = Intercidades · reserva obrigatória · tarifa varia por serviço · ▶ próxima partida · esbatido: já partiu ou não circula hoje
    </div>
    <div style="background:var(--b2);border-radius:7px;padding:8px 10px;margin-top:8px">
      <div style="font-size:.74rem;font-weight:700;color:var(--amber);margin-bottom:3px">🏛️ Évora · Transportes</div>
      <div style="font-size:.74rem;color:var(--t2);line-height:1.6">
        CP Lisboa↔Évora: 5 a 6 Intercidades por dia · 1h38 a 1h47 · tarifa varia por serviço e data<br>
        Autocarros regionais: passes e preços variam por linha e operador<br>
        Táxi/TVDE: Bolt e Uber disponíveis em Évora cidade<br>
        <span style="color:var(--t3)">Nota: sem Metro ou BRT — a CP é o transporte estrutural para Lisboa</span>
      </div>
    </div>`;

  /* Tab 3: Autocarros regionais */
  const ligacao=(url,texto)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${texto}</a>`;
  const htmlBus=`
    <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:6px">
      🚌 Ligações regionais · partida de Évora
      <span style="font-size:.74rem;font-weight:400;color:var(--t3)"> · linhas vistas a 30-12-2026</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:5px">
      ${AUTOCARROS_EVORA.map(r=>`<div style="background:var(--b2);border-radius:7px;padding:7px 9px;border:1px solid var(--b)">
        <div style="font-size:.74rem;font-weight:600;color:var(--text)">${r.ico} ${r.dest}</div>
        <div style="font-size:.74rem;color:var(--t3);margin-top:2px">${r.op} · ${r.linhas}</div>
        <div style="font-size:.74rem;margin-top:2px">${ligacao(r.url,"Ver horários")}</div>
      </div>`).join("")}
    </div>
    <div style="font-size:.74rem;color:var(--t3);margin-top:6px;line-height:1.5">
      ${ligacao("https://www.tpac.pt/home","Títulos e tarifas da TAC")} · longo curso: ${ligacao("https://rede-expressos.pt","Rede Expressos")}<br>
      Partida: Terminal Rodoviário de Évora · Av. Túlio Espanca, 7005-840 Évora
    </div>`;

  el.innerHTML=`
    <div style="display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap">
      <button class="rbtn on" id="tr-tab-p" onclick="switchTr('passes',this)">🎫 Passes</button>
      <button class="rbtn"   id="tr-tab-h" onclick="switchTr('horarios',this)">🚆 Horários CP</button>
      <button class="rbtn"   id="tr-tab-b" onclick="switchTr('autocarros',this)">🚌 Autocarros</button>
      <button class="rbtn"   id="tr-tab-a" onclick="switchTr('alertas',this)">⚠ Alertas</button>
    </div>
    <div id="tr-passes">${window.nfr(htmlPasses)}</div>
    <div id="tr-horarios" style="display:none">${window.nfr(htmlHor)}</div>
    <div id="tr-autocarros" style="display:none">${window.nfr(htmlBus)}</div>
    <div id="tr-alertas" style="display:none"></div>
  `;
  carrisAlerts=_force?null:carrisAlerts;
  const btn=TR_TAB!=="passes"&&document.getElementById(TR_TAB_BTN[TR_TAB]);
  if(btn) switchTr(TR_TAB,btn);
}
window.switchTr = switchTr;
window.renderCarrisAlerts = renderCarrisAlerts;
window.normalizeCarrisAlerts = normalizeCarrisAlerts;
window.loadTransp = loadTransp;
})();
