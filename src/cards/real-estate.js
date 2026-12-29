/* global $, document, window, lsGet, lsSet, fetch */
(() => {
/* ═══ IMOBILIÁRIO PT ═══ */
/* ══════════════════════════════════════════════════════════════
   IMOBILIÁRIO PT
   Preço: INE 0012234, valor mediano das vendas nos últimos 12 meses (€/m², total/novos/existentes),
   lido por scripts/update-imob.mjs (cron no portátil) para data/imob.json.
   Transações: campo "transactions" de data/imob.json, com período próprio; sem ele, a reserva abaixo.
   Regiões NUTS III e municípios continuam como referência Q3 2025 (outros indicadores).
   ══════════════════════════════════════════════════════════════ */
async function loadImob(force=false){
  const CK="imob_ine_v2";

  /* Fallback estático, dos destaques do INE: preço Q2 2026, transações Q3 2026. */
  const FALLBACK={
    price:2264,
    chgYoY:17.7,
    period:"Q2 2026", periodFull:"2.º Trimestre de 2026",
    newChgYoY:9.2, existChgYoY:19.9,
    transactions:{period:"Q3 2026", count:41575, chgYoY:-2.1, valueBn:11.2, valueChgYoY:6.9},
    isLive:false
  };

  const validTrans=t=>!!t&&Number.isFinite(t.count)&&t.count>0&&Number.isFinite(t.chgYoY)
    &&Number.isFinite(t.valueBn)&&/^Q[1-4] \d{4}$/.test(t.period||"");
  const dec=v=>Math.abs(v).toFixed(1).replace(".",",");
  const pct=v=>`${v>=0?"+":"-"}${dec(v)}%`;
  const thousands=v=>String(v).replace(/\B(?=(\d{3})+(?!\d))/g," ");

  /* Seta, sinal e cor seguem o valor. */
  function setChange(el,v){
    if(!el||!Number.isFinite(v)) return;
    el.style.color=v>=0?"var(--green)":"var(--red)";
    el.textContent=`${v>=0?"▲":"▼"} ${pct(v)} homólogo`;
  }

  /* ── Actualizar KPIs no DOM com dados live ───────────────── */
  function updateDOM(d){
    const preco=$("imob-preco-val");
    const chg  =$("imob-preco-chg");
    const ref  =$("imobRefQuarter");
    const sub1 =$("imobSub1");
    const sub2 =$("imobSub2");
    const sub3 =$("imobSub3");
    const newVal=$("imob-new-val");
    const existVal=$("imob-exist-val");
    const src  =$("imobRefSrc");

    if(preco) preco.innerHTML=`${d.price.toLocaleString("pt-PT")} <span style="font-size:.74rem;font-weight:500;color:var(--t2)">€/m²</span>`;

    setChange(chg,d.chgYoY);

    const t=validTrans(d.transactions)?d.transactions:FALLBACK.transactions;
    const transVal=$("imob-trans-val");
    const transSub=$("imob-trans-sub");
    if(transVal) transVal.textContent=thousands(t.count);
    setChange($("imob-trans-chg"),t.chgYoY);
    if(transSub) transSub.textContent=`€ ${dec(t.valueBn)} mil M vendas${Number.isFinite(t.valueChgYoY)?` (${pct(t.valueChgYoY)})`:""} · ${t.period}`;

    if(ref) ref.textContent=`INE · ${d.period}`;
    if(sub1) sub1.textContent=`${d.period} · famílias`;
    if(d.auto&&newVal&&Number.isFinite(d.newChgYoY)){
      newVal.textContent=pct(d.newChgYoY);
      if(sub2) sub2.textContent=`mediana ${d.newPrice.toLocaleString("pt-PT")} €/m² · homóloga ${d.period}`;
    } else if(sub2) sub2.textContent=`var. homóloga ${d.period}`;
    if(d.auto&&existVal&&Number.isFinite(d.existChgYoY)){
      existVal.textContent=pct(d.existChgYoY);
      if(sub3) sub3.textContent=`mediana ${d.existPrice.toLocaleString("pt-PT")} €/m² · homóloga ${d.period}`;
    } else if(sub3) sub3.textContent=`var. homóloga ${d.period}`;

    if(src){
      const badge=d.isLive
        ?`<span style="color:var(--green);border-radius:3px;padding:1px 6px;font-size:.74rem">● ${d.auto?"atualizado automaticamente":"INE API live"}</span>`
        :`<span style="color:var(--amber);background:color-mix(in srgb, var(--c-amber) 8%, transparent);border-radius:3px;padding:1px 5px;font-family:var(--mono);font-size:.74rem">⚠ estático · ref. ${d.period}</span>`;
      src.innerHTML=d.auto
        ?`✦ INE · valor mediano das vendas nos últimos 12 meses · ${d.periodFull||d.period} ${badge} · transações: ${t.period} · regiões: ref. Q3 2025`
        :`✦ INE · Estatísticas Preços Habitação · ${d.periodFull||d.period} ${badge}`;
    }

    console.log(`🏠 Imobiliário: ${d.price} €/m² (${d.period})${d.isLive?" · live":""}`);
  }

  /* ── Inicialização ───────────────────────────────────────── */
  /* Cache recente e trimestral válido → atualizar DOM e sair. */
  if(!force){
    const cached=lsGet(CK);
    const match=String(cached?.period||"").match(/^Q([1-4])\s+(\d{4})$/);
    const periodKey=match?Number(match[2])*4+Number(match[1]):0;
    const currentQuarter=Math.floor(new Date().getMonth()/3)+1;
    const currentPeriodKey=new Date().getFullYear()*4+currentQuarter;
    if(cached&&Number.isFinite(cached.price)&&cached.price>0&&periodKey>=2025*4+3&&periodKey<=currentPeriodKey){
      updateDOM(cached);
      return;
    }
  }

  /* data/imob.json (INE 0012234, atualizado pelo cron do portátil) */
  try{
    const url=new URL("data/imob.json",window.location.href).href;
    const r=await fetch(url,{cache:"no-cache"});
    if(!r.ok) throw new Error(`HTTP ${r.status}`);
    const j=await r.json();
    const L=j?.latest;
    if(L&&Number.isFinite(L.price)&&L.price>0&&/^Q[1-4] \d{4}$/.test(L.period||"")){
      const d={...FALLBACK,...L,isLive:true,auto:true};
      const [, q, y]=/^Q([1-4]) (\d{4})$/.exec(L.period);
      const quarterEnd=new Date(Date.UTC(Number(y), Number(q)*3, 0, 12)).toISOString();
      try{ lsSet(CK,d,{source:j._meta?.source||"INE",state:"live",observedAt:quarterEnd}); }catch{ /* cache opcional */ }
      updateDOM(d);
      window.refreshCardStatusFromCache?.("imob", CK);
      return;
    }
  }catch(e){
    console.info("ℹ️ Imobiliário: data/imob.json indisponível, a usar a referência estática:",e?.message||e);
  }
  updateDOM(FALLBACK);
}

(function(){
const IMOB_REGIOES=[
  {r:"Grande Lisboa",        v:4792,chg:18.2,col:"var(--data)"},
  {r:"Algarve",              v:3556,chg:15.4,col:"var(--data)"},
  {r:"R.A. Madeira",         v:3193,chg:14.8,col:"var(--data)"},
  {r:"Área Metro. Porto",    v:2740,chg:21.3,col:"var(--data)"},
  {r:"Península de Setúbal", v:2371,chg:19.6,col:"var(--data)"},
  {r:"R.A. Açores",          v:1650,chg:11.2,col:"var(--data)"},
  {r:"Alentejo Litoral",     v:1944,chg:13.8,col:"var(--data)"},
  {r:"Centro",               v:1320,chg: 9.1,col:"var(--data)"},
  {r:"Norte (exc. Porto)",   v:1280,chg: 8.7,col:"var(--data)"},
];
const IMOB_TREND=[
  {q:"Q1 23",v:7.6},{q:"Q2 23",v:9.0},{q:"Q3 23",v:7.8},{q:"Q4 23",v:5.2},
  {q:"Q1 24",v:5.0},{q:"Q2 24",v:6.6},{q:"Q3 24",v:10.8},{q:"Q4 24",v:13.4},
  {q:"Q1 25",v:18.7},{q:"Q2 25",v:17.2},{q:"Q3 25",v:17.7},
];
const IMOB_MUNIC=[
  {m:"Lisboa",  v:4321,chg:16.1},{m:"Cascais",  v:3980,chg:18.4},
  {m:"Oeiras",  v:3640,chg:17.9},{m:"Porto",    v:3120,chg:22.1},
  {m:"Almada",  v:2540,chg:20.3},{m:"Braga",    v:2010,chg:19.8},
  {m:"Coimbra", v:1870,chg:15.2},{m:"Setúbal",  v:1750,chg:18.7},
  {m:"Funchal", v:2490,chg:13.5},{m:"Évora",    v:1480,chg:12.8},
];
let IMOB_FILTER="regioes";
window.switchImob=function(f,btn){
  document.querySelectorAll(".imob-tab").forEach(function(b){b.classList.remove("on");});
  if(btn)btn.classList.add("on");
  IMOB_FILTER=f;renderImob();
};
function barColor(chg){return chg>=18?"var(--c-red)":chg>=15?"var(--c-amber)":chg>=10?"var(--c-green)":"#0ea5e9";}
function renderImob(){
  const el=document.getElementById("imob-body");if(!el)return;
  if(IMOB_FILTER==="regioes")renderRegioes(el);
  else if(IMOB_FILTER==="tendencia")renderTrend(el);
  else renderMunic(el);
}
function renderRegioes(el){
  const max=IMOB_REGIOES[0].v;
  el.innerHTML='<div class="imob-bar-wrap"><div class="imob-bar-title">Preço mediano €/m² por NUTS III (Q3 2025)</div>'
    +IMOB_REGIOES.map(function(r){
      return'<div class="imob-bar-row"><div class="imob-bar-lbl">'+r.r+'</div>'
        +'<div class="imob-bar-track"><div class="imob-bar-fill" style="width:'+Math.round(r.v/max*100)+'%;background:'+r.col+'"></div></div>'
        +'<div class="imob-bar-num">'+r.v.toLocaleString("pt-PT")+'€ <span style="color:'+barColor(r.chg)+'">+'+window.nfr(r.chg)+'%</span></div></div>';
    }).join("")+'</div>';
}
function renderTrend(el){
  const W=el.offsetWidth||360,H=90,pad=30,bw=Math.max(2,Math.floor((W-pad*2)/IMOB_TREND.length)-3);
  const vals=IMOB_TREND.map(function(t){return t.v;});
  const minV=Math.min.apply(null,vals),maxV=Math.max.apply(null,vals);
  const yScale=function(v){return H-10-Math.round((v-minV)/(maxV-minV)*(H-20));};
  let svg='<svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg" class="imob-chart">';
  [5,10,15,20].forEach(function(g){
    const y=yScale(g);if(y<0||y>H)return;
    svg+='<line x1="'+pad+'" y1="'+y+'" x2="'+(W-10)+'" y2="'+y+'" stroke="#1e3260" stroke-width="0.5"/>';
    svg+='<text x="'+(pad-3)+'" y="'+(y+3)+'" font-size="6" fill="#4a5568" text-anchor="end">'+g+'%</text>';
  });
  IMOB_TREND.forEach(function(t,i){
    const x=pad+i*(bw+3),y=yScale(t.v),barH=H-10-y,col=barColor(t.v);
    svg+='<rect x="'+x+'" y="'+y+'" width="'+bw+'" height="'+barH+'" fill="'+col+'" opacity=".85" rx="1"/>';
    svg+='<text x="'+(x+bw/2)+'" y="'+(H-2)+'" font-size="5.5" fill="#6b7280" text-anchor="middle">'+t.q+'</text>';
    if(i===IMOB_TREND.length-1)
      svg+='<text x="'+(x+bw/2)+'" y="'+(y-3)+'" font-size="6.5" fill="'+col+'" text-anchor="middle" font-weight="bold">'+t.v+'%</text>';
  });
  el.innerHTML='<div class="imob-svg-wrap">'+svg+'</svg></div>'
    +'<div style="font-family:var(--mono);font-size:.74rem;color:var(--t3);margin-top:4px">IPHab · Variação homóloga trimestral (%) · Fonte: INE</div>';
}
function renderMunic(el){
  const max=IMOB_MUNIC[0].v;
  el.innerHTML='<div class="imob-bar-wrap"><div class="imob-bar-title">Preço mediano €/m² — 12m até Q3 2025</div>'
    +IMOB_MUNIC.map(function(r){
      const col=barColor(r.chg);
      return'<div class="imob-bar-row"><div class="imob-bar-lbl">'+r.m+'</div>'
        +'<div class="imob-bar-track"><div class="imob-bar-fill" style="width:'+Math.round(r.v/max*100)+'%;background:'+col+'"></div></div>'
        +'<div class="imob-bar-num">'+r.v.toLocaleString("pt-PT")+'€ <span style="color:'+col+'">+'+window.nfr(r.chg)+'%</span></div></div>';
    }).join("")+'</div>';
}
document.addEventListener("DOMContentLoaded",renderImob);
setTimeout(renderImob,300);
})();




window.loadImob = loadImob;
})();
