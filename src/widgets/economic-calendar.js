/* global Date, $, document, window */
(() => {
/* ══════════════════════════════════════════════════════════════
   CALENDÁRIO ECONÓMICO — Finnhub API + fallback estático
   Fontes: Finnhub (live, requer chave gratuita) · fallback estático
   ══════════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════════════════════
   CALENDÁRIO ECONÓMICO — Gerado automaticamente, sem API key
   Só as datas da Fed e do BCE são oficiais. As restantes são estimadas
   por regra e mostradas como "previsto".
   ══════════════════════════════════════════════════════════════ */

/* ── Gerador de calendário dinâmico ──────────────────────────
   Regras de cada evento (approximação baseada em padrões históricos):
   - FOMC: 8 reuniões/ano · datas fixas publicadas pela Fed
   - BCE:  8 reuniões/ano · publicadas no site BCE
   - NFP:  1.ª sexta-feira de cada mês
   - CPI EUA: ~12 dias após fim do mês de referência
   - CPI e PIB PT: calendário do INE; depois dele, por regra
   ─────────────────────────────────────────────────────────── */

/* Datas fixas Fed/BCE 2025-2027 (publicadas antecipadamente).
   2027: Fed, calendário revisto a 12-11-2026 (federalreserve.gov, monetary20261112a; a reunião
   de 26-27 out. é só de estratégia, sem decisão); BCE, calendário de 30-06-2026 (ecb.pr260630). */
const FOMC_DATES_2025=["2025-01-29","2025-03-19","2025-05-07","2025-06-18","2025-07-30","2025-09-17","2025-10-29","2025-12-10"];
const FOMC_DATES_2026=["2026-01-28","2026-03-19","2026-05-06","2026-06-17","2026-07-29","2026-09-16","2026-10-28","2026-12-09"];
const FOMC_DATES_2027=["2027-01-27","2027-03-17","2027-04-28","2027-06-09","2027-07-28","2027-09-15","2027-11-17"];
const BCE_DATES_2025= ["2025-01-30","2025-03-06","2025-04-17","2025-06-05","2025-07-24","2025-09-11","2025-10-30","2025-12-18"];
const BCE_DATES_2026= ["2026-01-30","2026-03-05","2026-04-17","2026-06-04","2026-07-23","2026-09-10","2026-10-29","2026-12-17"];
const BCE_DATES_2027= ["2027-02-04","2027-03-18","2027-04-29","2027-06-10","2027-07-22","2027-09-09","2027-10-28","2027-12-16"];
/* Partilhadas com o card da Euribor (próxima reunião do BCE). */
window.ECB_MEETING_DATES = [...BCE_DATES_2025, ...BCE_DATES_2026, ...BCE_DATES_2027];
/* Lida também pelo gerador do calendário (scripts/update-feeds.mjs). */
window.FOMC_MEETING_DATES = [...FOMC_DATES_2025, ...FOMC_DATES_2026, ...FOMC_DATES_2027];

/* AAAA-MM-DD em hora local (toISOString usa UTC e recua um dia na hora de verão). */
function ymdLocal(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

/* Feriados fixos que empurram uma data estimada (lista curta: a data já é uma previsão). */
const HOLIDAYS={
  "🇵🇹":["01-01","04-25","05-01","06-10","08-15","10-05","11-01","12-01","12-08","12-25"],
  "🇺🇸":["01-01","07-04","11-11","12-25"],
  "🇪🇺":["01-01","05-01","12-25"],
};
function isBusinessDay(d,country){
  return d.getDay()!==0&&d.getDay()!==6&&!HOLIDAYS[country].includes(ymdLocal(d).slice(5));
}
/* O próprio dia, se for útil; senão o dia útil seguinte. */
function nextBusinessDay(d,country){
  const out=new Date(d);
  while(!isBusinessDay(out,country)) out.setDate(out.getDate()+1);
  return out;
}

/* O último dia útil do mês. */
function lastBusinessDay(year,month,country){
  const out=new Date(year,month+1,0);
  while(!isBusinessDay(out,country)) out.setDate(out.getDate()-1);
  return out;
}

/* Calendário de difusão do INE, lido a 30-12-2026 (ine.pt, "Calendars"); vai até março de 2027.
   ipcR/ipc: inflação, estimativa rápida e definitivo (mês AAAA-MM); pibR/pib: PIB (trimestre). */
const INE_2027=[
  ["2027-01-13","ipc","2026-12"],["2027-02-10","ipc","2027-01"],["2027-03-10","ipc","2027-02"],
  ["2027-01-29","ipcR","2027-01"],["2027-02-26","ipcR","2027-02"],["2027-03-31","ipcR","2027-03"],
  ["2027-01-29","pibR","2026-Q4"],["2027-02-26","pib","2026-Q4"],
];
function ineTitle(kind,ref){
  const [y,part]=ref.split("-");
  const flash=kind.endsWith("R")?" · estimativa rápida":"";
  if(kind.startsWith("pib")) return `PIB Portugal ${part} ${y}${flash} · INE`;
  return `IPC Portugal (${new Date(y,part-1,1).toLocaleDateString("pt-PT",{month:"long"})})${flash} · INE`;
}

/* Primeira sexta-feira de um mês */
function firstFriday(year,month){
  const d=new Date(year,month,1);
  const dow=d.getDay(); /* 0=Dom */
  const diff=dow<=5?(5-dow):(12-dow);
  return new Date(year,month,1+diff);
}

/* Formatar data para string "DD Mês" em pt-PT */
function fmtDate(d){
  return d.toLocaleDateString("pt-PT",{day:"2-digit",month:"short"});
}

/* Gerar eventos para os próximos N meses + passado recente */
function buildCalendarEvents(){
  const today=new Date(); today.setHours(0,0,0,0);
  const todayStr=ymdLocal(today);
  const events=[];

  /* Janela: 2 meses atrás → 6 meses à frente */
  const windowStart=new Date(today); windowStart.setMonth(windowStart.getMonth()-2);
  const windowEnd  =new Date(today); windowEnd.setMonth(windowEnd.getMonth()+6);

  function addEv(dateStr,title,country,imp,time="—",estimated=false){
    const d=new Date(dateStr+"T12:00:00");
    if(d<windowStart||d>windowEnd) return;
    events.push({
      title,
      date:fmtDate(d),
      time:time+" Lisboa",
      country,
      imp,
      past:dateStr<todayStr,
      _iso:dateStr,
      estimated,
    });
  }
  /* Data calculada por regra: passa para um dia útil e fica marcada como prevista. */
  function addEstimate(date,title,country,imp,time){
    addEv(ymdLocal(nextBusinessDay(date,country)),title,country,imp,time,true);
  }

  /* ── FOMC ── */
  [...FOMC_DATES_2025,...FOMC_DATES_2026,...FOMC_DATES_2027].forEach(dt=>{
    addEv(dt,"FOMC · Decisão taxas Fed ★","🇺🇸","h","19:00");
  });

  /* ── BCE ── */
  [...BCE_DATES_2025,...BCE_DATES_2026,...BCE_DATES_2027].forEach(dt=>{
    addEv(dt,"BCE · Decisão taxas ★","🇪🇺","h","13:45");
  });

  /* ── INE (datas oficiais) ── */
  INE_2027.forEach(([dt,kind,ref])=>addEv(dt,ineTitle(kind,ref),"🇵🇹","m","11:00"));
  const official=new Set(INE_2027.map(([,kind,ref])=>`${kind}:${ref}`));
  /* Data do INE por regra, só quando o calendário oficial não a cobre. */
  function addIneEstimate(date,kind,ref){
    if(!official.has(`${kind}:${ref}`)) addEstimate(date,ineTitle(kind,ref),"🇵🇹","m","11:00");
  }
  const ym=d=>ymdLocal(d).slice(0,7);

  /* ── NFP (1.ª sexta-feira) + CPI EUA (~12 dias depois) ── */
  for(let y=today.getFullYear()-1;y<=today.getFullYear()+1;y++){
    for(let m=0;m<12;m++){
      /* NFP: 1.ª sexta-feira = dados do mês anterior; se for feriado, a sexta seguinte */
      const nfp=firstFriday(y,m);
      if(!isBusinessDay(nfp,"🇺🇸")) nfp.setDate(nfp.getDate()+7);
      const refMonth=new Date(y,m-1,1).toLocaleDateString("pt-PT",{month:"long"});
      addEstimate(nfp,`NFP EUA (emprego ${refMonth})`,"🇺🇸","h","13:30");

      /* CPI EUA: ~dia 12 do mês seguinte ao de referência */
      addEstimate(new Date(y,m,12),`IPC EUA (${refMonth})`,"🇺🇸","h","13:30");

      /* IPC PT definitivo: ~dia 11 do mês seguinte */
      addIneEstimate(new Date(y,m,11),"ipc",ym(new Date(y,m-1,1)));

      /* IPC PT estimativa rápida: último dia útil do mês. Antes do calendário oficial não se estima:
         o de dezembro de 2026 não consta dele. */
      const flashRef=ym(new Date(y,m,1));
      if(flashRef>"2027-03") addIneEstimate(lastBusinessDay(y,m,"🇵🇹"),"ipcR",flashRef);

      /* PMI Flash ZE: ~dia 23 */
      const pmiMonth=new Date(y,m,1).toLocaleDateString("pt-PT",{month:"long"});
      addEstimate(new Date(y,m,23),`PMI Flash Zona Euro (${pmiMonth})`,"🇪🇺","m","09:00");

      /* Vendas a retalho EUA: ~dia 16 */
      addEstimate(new Date(y,m,16),`Vendas a retalho EUA (${refMonth})`,"🇺🇸","m","13:30");

      /* PIB EUA: última semana do 1.º mês de cada trimestre (Jan, Abr, Jul, Out) */
      if([0,3,6,9].includes(m)){
        const quarter=["Q4","Q1","Q2","Q3"][m/3|0];
        const prevYear=m===0?y-1:y;
        addEstimate(new Date(y,m,29),`PIB EUA ${quarter} ${prevYear} · 1.ª leitura`,"🇺🇸","h","13:30");
      }

      /* PIB Portugal: estimativa rápida no fim do mês seguinte ao trimestre (Jan, Abr, Jul, Out);
         contas trimestrais no fim do segundo (Fev, Mai, Ago, Nov) */
      if(m%3!==2){
        const isFlash=m%3===0;
        const q=new Date(y,m-(isFlash?1:2),1); /* último mês do trimestre */
        addIneEstimate(lastBusinessDay(y,m,"🇵🇹"),isFlash?"pibR":"pib",`${q.getFullYear()}-Q${Math.floor(q.getMonth()/3)+1}`);
      }

      /* Eurostat IPC ZE flash: último dia do mês; o de dezembro sai no início de janeiro (~dia 6) */
      const ipcZeMonth=new Date(y,m,1).toLocaleDateString("pt-PT",{month:"long"});
      addEstimate(m===11?new Date(y+1,0,6):new Date(y,m+1,0),`IPC Zona Euro ${ipcZeMonth} · flash`,"🇪🇺","h","11:00");
    }
  }

  /* Ordenar por data ISO */
  events.sort((a,b)=>a._iso>b._iso?1:a._iso<b._iso?-1:0);
  return events;
}

let CAL_TAB="upcoming";
const CAL_VISIBLE=6;
let CAL_EXPANDED=false;
window.onCalMoreToggle=el=>{ CAL_EXPANDED=el.open; window.relayoutDashboardGrid?.(); };
let CAL_EVENTS=buildCalendarEvents(); /* gerado uma vez, regenerado no ↺ */

function switchCal(tab,btn){
  CAL_TAB=tab;
  document.querySelectorAll("#cal-tab-up,#cal-tab-pa").forEach(b=>b.classList.remove("on"));
  btn.classList.add("on");
  renderCalendar();
}

async function loadAndRenderCalendar(_force=false){
  /* Regenerar calendário (útil se a data mudou) */
  CAL_EVENTS=buildCalendarEvents();
  renderCalendar();
}

function renderCalendar(){
  const items=CAL_EVENTS.filter(e=>CAL_TAB==="past"?e.past:!e.past);
  const upd=new Date().toLocaleDateString("pt-PT",{day:"2-digit",month:"short",year:"numeric"});

  const banner=`<div style="background:color-mix(in srgb, var(--c-blue) 7%, transparent);border:1px solid color-mix(in srgb, var(--c-blue) 19%, transparent);border-radius:6px;
    padding:5px 10px;margin-bottom:8px;font-size:.74rem;color:var(--blue);
    display:flex;align-items:center;justify-content:space-between">
    <span>📅 Fed, BCE e INE (até mar 2027): datas oficiais · restantes: previstas · ${upd}</span>
  </div>`;

  if(!items.length){
    $("cal-body").innerHTML=banner+`<div style="padding:16px;text-align:center;font-size:.74rem;color:var(--t3)">
      ${CAL_TAB==="past"?"Sem eventos concluídos.":"Sem eventos próximos."}
    </div>`;
    return;
  }

  /* Concluídos: os mais recentes primeiro. Lista curta (CAL_VISIBLE) e o resto num bloco recolhível com scroll. */
  const ordered=CAL_TAB==="past"?items.slice().reverse():items;
  const row=e=>{
    const dotCol=CAL_TAB==="past"?(e.estimated?"var(--t3)":"var(--green)"):e.imp==="h"?"var(--red)":e.imp==="m"?"var(--accent)":"var(--green)";
    return`<div class="ev">
      <div class="ev-dot" style="background:${dotCol}"></div>
      <div class="ev-body">
        <div class="ev-title">${e.country} ${e.title}</div>
        <div class="ev-meta">
          <span>${e.date} · ${e.time}${e.estimated&&CAL_TAB!=="past"?" · previsto":""}</span>
          ${CAL_TAB==="past"
            ?(e.estimated
              ?`<span style="font-size:.74rem;color:var(--t3)">data prevista</span>`
              :`<span style="font-size:.74rem;color:var(--green);font-weight:600">✓ concluído</span>`)
            :`<span class="ev-imp imp-${e.imp}">${e.imp==="h"?"Alto":e.imp==="m"?"Médio":"Baixo"}</span>`}
        </div>
      </div>
    </div>`;
  };
  const head=ordered.slice(0,CAL_VISIBLE).map(row).join("");
  const rest=ordered.slice(CAL_VISIBLE);
  const more=rest.length?`<details class="ev-more"${CAL_EXPANDED?" open":""} ontoggle="window.onCalMoreToggle(this)">
      <summary><span class="ev-more-open">Ver mais ${rest.length} eventos${CAL_TAB==="past"?"":` até ${rest[rest.length-1].date}`}</span><span class="ev-more-close">Mostrar menos</span></summary>
      <div class="ev-list ev-list-scroll">${rest.map(row).join("")}</div>
    </details>`:"";

  $("cal-body").innerHTML=banner+`<div class="ev-list">${head}</div>${more}`;
}

function openCalendarSettings(){
  /* Nada a configurar — calendário é automático */
  window.showNotice("Calendário económico", "As datas da Fed, do BCE e do INE (até março de 2027) são oficiais; as restantes são previstas por regra. Não há nada a configurar.", "info");
}

  window.switchCal = switchCal;
  window.loadAndRenderCalendar = loadAndRenderCalendar;
  window.openCalendarSettings = openCalendarSettings;
})();
