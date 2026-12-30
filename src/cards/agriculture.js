/* global $, AbortSignal, fetchFirstOk, fetchJsonFirstOk, ld, lsGet, lsSet, window */
(() => {
/* Reserva: último preço de cada futuro (Yahoo, 30-12-2026), pela ordem de AGRI_SYMS. */
const AGRI_REFERENCE=[548.75,446,1263.75,282,17.13,83.37];
/* ══════════════════════════════════════════════════════════════
   PREÇOS AGRÍCOLAS — Yahoo Finance (gateway; proxies públicos como alternativa)
   ══════════════════════════════════════════════════════════════ */
const AGRI_SYMS=[
  {sym:"ZW=F",  label:"Trigo",   unit:"¢/bu", ico:"🌾"},
  {sym:"ZC=F",  label:"Milho",   unit:"¢/bu", ico:"🌽"},
  {sym:"ZS=F",  label:"Soja",    unit:"¢/bu", ico:"🫘"},
  {sym:"KC=F",  label:"Café",    unit:"¢/lb", ico:"☕"},
  {sym:"SB=F",  label:"Açúcar",  unit:"¢/lb", ico:"🍬"},
  {sym:"CT=F",  label:"Algodão", unit:"¢/lb", ico:"🤍"},
];
async function loadAgri(force=false){
  const el=$("agri-body"); if(!el)return;
  el.innerHTML=`<div style="grid-column:1/-1">${ld()}</div>`;
  const ck="agri_v3";
  let cache=force?null:lsGet(ck);

  /* 1. Gateway próprio: as 6 cotações Yahoo lidas no servidor, com cópia de reserva de 7 dias. */
  if(!cache||!cache.length){
    const gatewayUrl=window.dataApiUrl?.("v1/agri");
    if(gatewayUrl){
      try{
        const j=await fetchJsonFirstOk(gatewayUrl,{},12000,["direct"],d=>Array.isArray(d?.quotes)&&d.quotes.length===AGRI_SYMS.length);
        const bySym=new Map(j.quotes.map(q=>[q.symbol,q]));
        const fromGateway=AGRI_SYMS.map(({sym})=>{
          const q=bySym.get(sym);
          if(!Number.isFinite(q?.price)) return {close:null,chg:null,hi:null,lo:null,vol:null};
          return {close:q.price,chg:q.prev&&!q.chgUnknown?((q.price-q.prev)/q.prev*100):null,chgUnknown:!!q.chgUnknown,hi:q.hi??q.price,lo:q.lo??q.price,vol:q.volume??null};
        });
        if(fromGateway.filter(x=>x.close).length>=4){
          cache=fromGateway;
          lsSet(ck,cache,{source:j._meta?.source||"Yahoo Finance (gateway)",state:j._meta?.state==="stale"?"stale":"live",observedAt:j._meta?.observedAt});
        }
      }catch{ /* segue para os proxies públicos */ }
    }
  }

  /* 2. Alternativa: Yahoo via proxies públicos */
  if(!cache||!cache.length){
    async function fetchSym(sym){
      const url=`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`;
      try{
        const {r}=await fetchFirstOk(url,{signal:AbortSignal.timeout(8000)},8000,["allorigins","corsproxy"],async response=>{
          try{return Boolean((await response.clone().json())?.chart?.result?.[0]?.meta?.regularMarketPrice);}catch{return false;}
        });
        const j=await r.json();
        const meta=j?.chart?.result?.[0]?.meta;
        const price=meta.regularMarketPrice;
        const prev=meta.previousClose||meta.chartPreviousClose||price;
        const hi=meta.regularMarketDayHigh||price;
        const lo=meta.regularMarketDayLow||price;
        const vol=meta.regularMarketVolume||0;
        const time=Number(meta.regularMarketTime)*1000||null;
        return {close:price,chg:prev?((price-prev)/prev*100):null,hi,lo,vol,time};
      }catch{}

      return {close:null,chg:null,hi:null,lo:null,vol:null};
    }

    const results=await Promise.allSettled(AGRI_SYMS.map(s=>fetchSym(s.sym)));
    cache=AGRI_SYMS.map((_,i)=>results[i].status==="fulfilled"?results[i].value:{close:null,chg:null});

    /* Se nenhum dado live → referências datadas, sem variação nem mínimo/máximo */
    if(!cache.some(x=>x.close)){
      cache=AGRI_REFERENCE.map(close=>({close,chg:null,hi:null,lo:null}));
      /* NÃO guardar em cache para tentar de novo no próximo refresh */
    } else {
      const observedAt=Math.max(...cache.map(x=>x.time||0))||undefined;
      lsSet(ck,cache,{source:"Yahoo Finance (proxy)",state:"live",observedAt});
    }
  }

  const isStatic=!cache.some(x=>x.vol!==null&&x.vol!==undefined&&x.vol>0);

  el.innerHTML=AGRI_SYMS.map((s,i)=>{
    const q=cache[i]||{};
    const price=q.close;
    const chg=q.chg;
    /* O Yahoo por vezes devolve um mínimo/máximo que não contém o preço: nesse caso não se mostram. */
    const incoherent=Number.isFinite(price)&&Number.isFinite(q.hi)&&Number.isFinite(q.lo)&&(price>q.hi||price<q.lo);
    const hi=incoherent?null:q.hi, lo=incoherent?null:q.lo;
    const hasChange=chg!==null&&chg!==undefined;
    const col=!hasChange?"var(--t2)":chg>=0?"var(--c-green)":"var(--c-red)";
    const bgCol=!hasChange?"var(--b2)":chg>=0?"color-mix(in srgb, var(--c-green) 6%, transparent)":"color-mix(in srgb, var(--c-red) 6%, transparent)";
    const arr=!hasChange?"":chg>=0?"▲":"▼";
    const fmt=v=>v!==null&&v!==undefined?window.nf(v,v>100?1:2):"—";
    return `<div style="background:${bgCol};border-radius:8px;padding:10px 12px;
                 border:1px solid ${!hasChange?"var(--b)":chg>=0?"color-mix(in srgb, var(--c-green) 19%, transparent)":"color-mix(in srgb, var(--c-red) 19%, transparent)"};
                 display:flex;flex-direction:column;gap:2px">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <span style="font-size:1.3rem">${s.ico}</span>
        <span style="font-size:.74rem;color:var(--t3);background:var(--b2);
              border-radius:3px;padding:1px 5px">${s.unit}</span>
      </div>
      <div style="font-size:.74rem;color:var(--t2);font-weight:700;
           text-transform:uppercase;letter-spacing:.3px;margin-top:1px">${s.label}</div>
      <div style="font-size:1.35rem;font-weight:800;color:var(--text);
           line-height:1;letter-spacing:-.5px">${fmt(price)}</div>
      <div style="font-size:.74rem;font-weight:700;color:${col}">
        ${hasChange?`${arr} ${window.nf(Math.abs(chg), 2)}%`:"—"}
      </div>
      ${hi!==null&&hi!==undefined?`<div style="display:flex;justify-content:space-between;margin-top:3px;
           font-size:.74rem;color:var(--t3)">
        <span>H <b style="color:var(--t3)">${fmt(hi)}</b></span>
        <span>L <b style="color:var(--t3)">${fmt(lo)}</b></span>
      </div>`:""}${incoherent||q.chgUnknown?`<div style="margin-top:3px;font-size:.74rem;color:var(--amber)">⚠ origem incoerente: variação por confirmar</div>`:""}</div>`;
  }).join("");
  if(isStatic){
    el.innerHTML+=`<div style="grid-column:1/-1;font-size:.74rem;color:var(--amber);padding:2px 0">
      ⚠ Yahoo Finance indisponível · valores de referência de 30/12/2026</div>`;
  }
}

window.loadAgri = loadAgri;
})();
