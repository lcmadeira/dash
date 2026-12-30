/* global AbortSignal, EURIBOR_FALLBACK, PFX, addToHistory, console, document, fetch, fetchJsonFirstOk, location, localStorage, lsGet, lsSet, window */
(() => {
/* ══════════════════════════════════════════════════════════════
   EURIBOR — API BCE automatica (data-api.ecb.europa.eu)
   CORS nativo · sem chave · sem proxy
   Fallback: médias mensais do BCE guardadas em src/config.js se a API estiver inacessível

   Series BCE utilizadas (médias mensais):
     1M  -> FM/M.U2.EUR.RT.MM.EURIBOR1MD_.HSTA
     3M  -> FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA
     6M  -> FM/M.U2.EUR.RT.MM.EURIBOR6MD_.HSTA
     12M -> FM/M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA
   A Euribor a 1 semana foi descontinuada pela EMMI em 2018 (o BCE responde 404).
   As taxas-chave do BCE vêm do Banco de Portugal (refreshBdpRates).
   ══════════════════════════════════════════════════════════════ */

/* Médias mensais do BCE como fallback (já centralizadas em src/config.js) */

/* Estado global — preenchido pela API ou pelo fallback */
let EURIBOR_DATA=null;

/* Taxas oficiais do Banco de Portugal (via API Aberta): taxas-chave do BCE e taxa média
   dos novos créditos à habitação. Atualizam por cima dos valores estáticos quando respondem. */
let BDP_RATES=null;
const BDP_RATES_KEY="bdp_rates_v1";
const BDP_BASE="https://api.apiaberta.pt/v1/bdp";

function parseBdpRates(rates, lending){
  const byKey=(list,key)=>(Array.isArray(list?.data)?list.data:[]).find(r=>r?.key===key);
  const num=r=>Number.isFinite(Number(r?.value))?Number(r.value):null;
  const dep=byKey(rates,"ecb_deposit"), refin=byKey(rates,"ecb_mro"), marg=byKey(rates,"ecb_marginal_lending");
  if(num(dep)===null||num(refin)===null) return null;
  const housing=byKey(lending,"housing_loans");
  return {
    dep:num(dep), refin:num(refin), margLend:num(marg),
    refDate:dep.ref_date||refin.ref_date||null,
    housing:num(housing)===null?null:{value:num(housing), refDate:housing.ref_date||null},
  };
}

async function refreshBdpRates(force=false){
  if(!force){
    const cached=lsGet(BDP_RATES_KEY);
    if(cached&&Number.isFinite(cached.dep)){ BDP_RATES=cached; return cached; }
  }
  const ok=j=>Array.isArray(j?.data)&&j.data.length>0;
  const [rates,lending]=await Promise.all([
    fetchJsonFirstOk(`${BDP_BASE}/rates`,{},10000,["direct"],ok),
    fetchJsonFirstOk(`${BDP_BASE}/lending-rates`,{},10000,["direct"],ok).catch(()=>null),
  ]);
  const parsed=parseBdpRates(rates,lending);
  if(!parsed) throw new Error("Taxas BdP inválidas");
  lsSet(BDP_RATES_KEY,parsed,{source:"Banco de Portugal · BPstat (API Aberta)",state:"live",
    observedAt:parsed.refDate?Date.parse(`${parsed.refDate}T12:00:00Z`):undefined});
  BDP_RATES=parsed;
  return parsed;
}

/** Próxima reunião de política monetária do BCE (datas oficiais em src/widgets/economic-calendar.js). */
function nextEcbMeeting(today = new Date().toISOString().slice(0, 10)){
  const all = Array.isArray(window.ECB_MEETING_DATES) ? window.ECB_MEETING_DATES : [];
  return all.filter(d => d >= today).sort()[0] || null;
}

/** "29 Out 2026" → "2026-10-29" (ou null). */
function parsePtDate(text){
  const months = {jan:1,fev:2,mar:3,abr:4,mai:5,jun:6,jul:7,ago:8,set:9,out:10,nov:11,dez:12};
  const m = /^(\d{1,2})\s+([A-Za-z]{3})\w*\.?\s+(\d{4})$/.exec(String(text || "").trim());
  const month = m && months[m[2].toLowerCase()];
  return month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

function fmtRefDate(iso, opts){
  if(!iso) return "";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-PT",opts||{day:"2-digit",month:"2-digit"});
}

function isBceEuriborLiveEnabled(){
  try {
    const qs = new URLSearchParams(location.search || "");
    if (qs.has("liveEuribor")) return (qs.get("liveEuribor") || "1") !== "0";
    /* Ligado por omissão; "0" em localStorage desliga (para depuração). */
    return localStorage.getItem(PFX + "live_euribor_bce") !== "0";
  } catch {
    return true;
  }
}

/* ── Parser SDMX JSON (formato BCE) ──────────────────────────── */
function parseBCEseries(json){
  try{
    /* Chave da serie: usar a primeira disponivel (nao hardcodar "0:0:0:0:0:0")
       O numero de dimensoes varia consoante a serie BCE utilizada */
    const ds=json.dataSets[0];
    const seriesKey=Object.keys(ds.series)[0];
    if(!seriesKey){console.warn("parseBCEseries: sem series");return[];}
    const obs=ds.series[seriesKey].observations;
    /* Dimensao temporal: pode estar em observation[0] ou na ultima de series[] */
    const dimObs=json.structure.dimensions.observation;
    const dimSer=json.structure.dimensions.series;
    const timeDim=(dimObs&&dimObs.length>0)
      ?dimObs[0]
      :(dimSer&&dimSer.length>0?dimSer[dimSer.length-1]:null);
    if(!timeDim){console.warn("parseBCEseries: dimensao temporal nao encontrada");return[];}
    const dates=timeDim.values;
    const rows=[];
    Object.entries(obs).forEach(([idxStr,vals])=>{
      const idx=parseInt(idxStr);
      if(idx<dates.length&&vals[0]!==null)
        rows.push({period:dates[idx].id,value:parseFloat(vals[0])});
    });
    rows.sort((a,b)=>a.period>b.period?1:-1);
    return rows;
  }catch(e){console.warn("parseBCEseries:",e);return[];}
}

/* ── Formatar periodo "2026-03" → "Mar 26" ────────────────────── */
function fmtBCEperiod(p){
  const months=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
  const[y,m]=p.split("-");
  return`${months[parseInt(m)-1]} ${y.slice(2)}`;
}

/* ── Fetch de uma serie BCE (formato generico) ───────────────── */
async function fetchBCEseries(fullKey, nObs=9){
  /* Se a chave nao for completa (ex: EURIBOR1YD_), assumir prefixo Euribor Mensal */
  const key = fullKey.includes('.') ? fullKey : `M.U2.EUR.RT.MM.${fullKey}.HSTA`;
  const url = `https://data-api.ecb.europa.eu/service/data/FM/${key}`
            + `?format=jsondata&lastNObservations=${nObs}`;
  /* A API do BCE demora 5-8 s por série; o fallback já está visível entretanto. */
  const r = await fetch(url, {signal: AbortSignal.timeout(15000)});
  if(!r.ok) throw new Error(`BCE HTTP ${r.status}`);
  return parseBCEseries(await r.json());
}

/* ── Carregar todas as maturidades em paralelo ───────────────── */
async function loadEuriborFromBCE(){
  const SERIES=[
    {term:"1M",  termFull:"1 M\u00eas",    key:"EURIBOR1MD_",color:"var(--c-sky)",hipot:false,
     desc:"Ref. produtos curtos, tesouraria"},
    {term:"3M",  termFull:"3 Meses",  key:"EURIBOR3MD_",color:"var(--c-blue)",hipot:true,
     desc:"Cr\u00e9dito habita\u00e7\u00e3o revis\u00e3o trimestral"},
    {term:"6M",  termFull:"6 Meses",  key:"EURIBOR6MD_",color:"var(--c-violet)",hipot:true,
     desc:"Cr\u00e9dito habita\u00e7\u00e3o revis\u00e3o semestral"},
    {term:"12M", termFull:"12 Meses", key:"EURIBOR1YD_",color:"var(--c-purple)",hipot:true,
     desc:"Cr\u00e9dito habita\u00e7\u00e3o revis\u00e3o anual"},
  ];

  /* 1. Gateway próprio (séries do BCE em cache 12 h no servidor; o BCE demora 5-15 s por série).
     2. Alternativa: pedir as séries diretamente ao BCE. */
  let euriborRes = null;
  const gatewayUrl = window.dataApiUrl?.("v1/euribor");
  if (gatewayUrl) {
    try {
      const j = await fetchJsonFirstOk(gatewayUrl, {}, 25000, ["direct"],
        d => Array.isArray(d?.series?.["3M"]) && d.series["3M"].length >= 2);
      euriborRes = SERIES.map(s => (Array.isArray(j.series[s.term]) && j.series[s.term].length ? j.series[s.term] : null));
    } catch { /* segue para o pedido direto */ }
  }
  if (!euriborRes) euriborRes = await Promise.all(SERIES.map(s => fetchBCEseries(s.key, 9).catch(() => null)));
  const seriesOf = term => euriborRes[SERIES.findIndex(s => s.term === term)] || null;

  const r3m = seriesOf("3M"), r12m = seriesOf("12M");
  if(!r3m || !r12m || r3m.length < 2 || r12m.length < 2)
    throw new Error("Dados BCE insuficientes");

  const rates = SERIES.map((s, i) => {
    const rows = euriborRes[i];
    /* Prazo que falhou: fica o valor de referência, marcado como antigo (não é «live»). */
    if(!rows || rows.length < 2) return { ...EURIBOR_FALLBACK.rates.find(r => r.term === s.term), stale: EURIBOR_FALLBACK.updated };
    const latest = rows[rows.length - 1];
    const prev   = rows[rows.length - 2];
    return {
      term: s.term, termFull: s.termFull,
      val: parseFloat(latest.value.toFixed(3)),
      prev: parseFloat(prev.value.toFixed(3)),
      color: s.color, hipot: s.hipot, desc: s.desc,
    };
  });

  const hist3m  = seriesOf("3M") || [];
  const hist6m  = seriesOf("6M") || [];
  const hist12m = seriesOf("12M") || [];
  const hist = hist3m.slice(-8).map(row => {
    const p = row.period;
    const v6m  = hist6m.find(r => r.period === p)?.value ?? null;
    const v12m = hist12m.find(r => r.period === p)?.value ?? null;
    return [fmtBCEperiod(p), row.value, v6m, v12m];
  }).filter(r => r[1] !== null).reverse(); /* mais recente primeiro, como no fallback */

  const latestPeriod = hist3m[hist3m.length - 1]?.period || "";
  const updatedDate = latestPeriod
    ? new Date(latestPeriod + "-15").toLocaleDateString("pt-PT", {month: "short", year: "numeric"})
    : "BCE live";

  return {
    updated: updatedDate, rates, hist,
    _observedAt: latestPeriod ? Date.parse(`${latestPeriod}-01T00:00:00Z`) : null,
    bce: EURIBOR_FALLBACK.bce,
    peak: EURIBOR_FALLBACK.peak,
    bceNext: EURIBOR_FALLBACK.bceNext,
    spreadBancario: EURIBOR_FALLBACK.spreadBancario,
    _source: "bce_live",
    partial: rates.some(r => r.stale),
  };
}

/* ══════════════════════════════════════════════════════════════
   renderEuribor — le EURIBOR_DATA (live ou fallback)
   ══════════════════════════════════════════════════════════════ */
/** Tendência recente da Euribor a 6 meses: último mês face a três meses antes.
    `hist`: [mês, 3M, 6M, 12M], do mais recente para o mais antigo. */
function euriborTrend(hist){
  const rows=(hist||[]).filter(row=>Number.isFinite(row?.[2])).slice(0,4);
  if(rows.length<2) return {label:"\u2014",color:"var(--t3)",note:"sem histórico"};
  const before=rows[rows.length-1];
  const change=rows[0][2]-before[2];
  const note=`6M face a ${before[0]}`;
  if(Math.abs(change)<0.05) return {label:"\u25ac Estável",color:"var(--t3)",note};
  return change>0?{label:"\u25b2 Subida",color:"var(--red)",note}:{label:"\u25bc Descida",color:"var(--green)",note};
}

function renderEuribor(){
  const base=EURIBOR_DATA;
  const el=document.getElementById("euri-body");
  if(!el||!base) return;
  const d=BDP_RATES?{...base,bce:{dep:BDP_RATES.dep,refin:BDP_RATES.refin,margLend:BDP_RATES.margLend??base.bce.margLend}}:base;

  d.rates.filter(r=>!r.stale).forEach(r=>addToHistory(`euribor_${r.term.toLowerCase()}`,r.val));

  const W=320,H=80,PAD={t:8,r:8,b:20,l:32};
  const cw=W-PAD.l-PAD.r,ch=H-PAD.t-PAD.b;
  const histRev=[...d.hist].reverse();
  const allVals=histRev.flatMap(r=>r.slice(1).filter(v=>v!==null));
  const vmin=Math.floor(Math.min(...allVals)*10)/10-0.1;
  const vmax=Math.ceil(Math.max(...allVals)*10)/10+0.1;
  const vr=vmax-vmin;
  const sx=i=>PAD.l+Math.round(i/(histRev.length-1)*cw);
  const sy=v=>PAD.t+Math.round((1-(v-vmin)/vr)*ch);

  const lineColors=["var(--c-blue)","var(--c-violet)","var(--c-purple)"];
  const lineLabels=["3M","6M","12M"];
  const lines=lineColors.map((_,ci)=>
    histRev.map((row,i)=>row[ci+1]!==null?`${sx(i)},${sy(row[ci+1])}`:null)
      .filter(Boolean).join(" ")
  );

  const yticks=[];
  let yt=Math.ceil(vmin*10)/10;
  while(yt<=vmax+0.01){yticks.push(yt);yt=Math.round((yt+0.5)*10)/10;}

  const svgChart=`<svg width="${W}" height="${H}" style="width:100%;display:block;overflow:visible">
    ${yticks.map(v=>`<line x1="${PAD.l}" y1="${sy(v)}" x2="${W-PAD.r}" y2="${sy(v)}"
      stroke="var(--b)" stroke-width="1"/>`).join("")}
    ${yticks.map(v=>`<text x="${PAD.l-3}" y="${sy(v)+4}" text-anchor="end"
      font-size="7" fill="var(--t3)">${window.nf(v, 1)}</text>`).join("")}
    ${histRev.filter((_,i)=>i%2===0).map(row=>{
      const origIdx=histRev.indexOf(row);
      return`<text x="${sx(origIdx)}" y="${H-2}" text-anchor="middle"
        font-size="7" fill="var(--t3)">${window.nfr(row[0])}</text>`;
    }).join("")}
    ${lines.map((pts,ci)=>`<polyline points="${pts}" fill="none"
      stroke="${lineColors[ci]}" stroke-width="1.8" stroke-linejoin="round"/>`).join("")}
    ${lines.map((pts,ci)=>{
      if(!pts) return "";
      const last=pts.split(" ").pop().split(",");
      return`<circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${lineColors[ci]}"/>`;
    }).join("")}
  </svg>`;

  const peakVal=d.peak.val;
  const r12=d.rates.find(r=>r.term==="12M");
  const quedaPico=((peakVal-r12.val)/peakVal*100).toFixed(1);
  const quedaPP=(peakVal-r12.val).toFixed(3);
  const sp=d.spreadBancario;
  const bce=d.bceNext;
  const trend=euriborTrend(d.hist);
  const nextMeeting=nextEcbMeeting();
  /* As expectativas de mercado são estáticas: só valem enquanto a reunião a que se referem for a próxima. */
  const staticMeeting=parsePtDate(bce.date);
  const showExpectations=Boolean(nextMeeting && staticMeeting === nextMeeting);
  const meetingLabel=nextMeeting
    ? new Date(`${nextMeeting}T12:00:00Z`).toLocaleDateString("pt-PT",{day:"numeric",month:"short",year:"numeric"})
    : bce.date;
  const expColor=!showExpectations?"var(--b2)":bce.expectativa==="Corte"?"var(--green)":bce.expectativa==="Subida"?"var(--red)":"var(--amber)";

  const sourceTag=d.partial
    ?`<span style="font-size:.74rem;color:var(--amber);background:color-mix(in srgb, var(--c-amber) 8%, transparent);border-radius:3px;padding:1px 6px">\u26a0 BCE parcial \u00b7 ${window.nfr(d.updated)}</span>`
    :d._source==="bce_live"
    ?`<span style="font-size:.74rem;color:var(--green);background:color-mix(in srgb, var(--c-green) 8%, transparent);border-radius:3px;padding:1px 6px">\u25CF BCE live \u00b7 ${window.nfr(d.updated)}</span>`
    :`<span style="font-size:.74rem;color:var(--amber);background:color-mix(in srgb, var(--c-amber) 8%, transparent);border-radius:3px;padding:1px 6px">\u26a0 BCE \u00b7 m\u00e9dias mensais (ref. est\u00e1tica) \u00b7 ${window.nfr(d.updated)}</span>`;

  const periodoGraf=d.hist.length>0
    ?`${d.hist[d.hist.length-1][0]} \u2192 ${d.hist[0][0]}`:"—";

  el.innerHTML=`
  <div style="display:flex;justify-content:flex-end;margin-bottom:6px">${window.nfr(sourceTag)}</div>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-bottom:8px">
    ${d.rates.map(r=>{
      const diff=r.val-r.prev;
      const dCol=diff<0?"var(--c-green)":"var(--c-red)";
      return`<div style="background:var(--surface);border:1px solid var(--b);border-radius:6px;padding:5px 4px;text-align:center">
        <div style="font-size:.74rem;color:var(--t3);font-weight:600">${window.nfr(r.term)}</div>
        <div style="font-family:var(--mono);font-size:.85rem;font-weight:700;
             color:var(--text);line-height:1.1;margin:2px 0">${window.nf(r.val, 3)}<span style="font-size:.74rem">%</span></div>
        ${r.stale
          ?`<div style="font-size:.74rem;color:var(--amber)" title="O BCE não respondeu para este prazo">ref. ${window.nfr(r.stale)}</div>`
          :`<div style="font-size:.74rem;color:${dCol}">${diff<0?"\u25bc":"\u25b2"}${window.nf(Math.abs(diff), 3)}pp</div>`}
        ${r.hipot?`<div style="font-size:.74rem;color:var(--t3);margin-top:1px">\uD83C\uDFE0 hipot.</div>`:""}
      </div>`;
    }).join("")}
  </div>
  <div style="background:var(--b2);border-radius:8px;padding:8px 10px;margin-bottom:8px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
      <div style="font-size:.74rem;color:var(--t3)">Evolu\u00e7\u00e3o mensal \u00b7 ${window.nfr(periodoGraf)}</div>
      <div style="display:flex;gap:8px">
        ${lineColors.map((c,i)=>`<span style="font-size:.74rem;color:${c}">\u25cf ${window.nfr(lineLabels[i])}</span>`).join("")}
      </div>
    </div>
    ${window.nfr(svgChart)}
  </div>
  <div style="display:grid;grid-template-columns:1fr 1px 1fr 1px 1fr;
       background:var(--b2);border-radius:8px;overflow:hidden;margin-bottom:8px">
    <div style="padding:7px 10px;text-align:center">
      <div style="font-size:.74rem;color:var(--t3);text-transform:uppercase;margin-bottom:2px">BCE Dep\u00f3sito</div>
      <div style="font-family:var(--mono);font-size:1rem;font-weight:700;color:var(--blue)">${window.nf(d.bce.dep, 2)}%</div>
      <div style="font-size:.74rem;color:var(--t3)">refin. ${window.nf(d.bce.refin, 2)}%${BDP_RATES?.refDate?` \u00b7 BdP ${fmtRefDate(BDP_RATES.refDate)}`:" \u00b7 ref. est\u00e1tica"}</div>
    </div>
    <div style="background:var(--b)"></div>
    <div style="padding:7px 10px;text-align:center">
      <div style="font-size:.74rem;color:var(--t3);text-transform:uppercase;margin-bottom:2px">Pico ${d.peak.date}</div>
      <div style="font-family:var(--mono);font-size:1rem;font-weight:700;color:var(--red)">${window.nf(d.peak.val, 3)}%</div>
      <div style="font-size:.74rem;color:var(--green)">\u25bc ${window.nfr(quedaPP)}pp (${window.nfr(quedaPico)}%)</div>
    </div>
    <div style="background:var(--b)"></div>
    <div style="padding:7px 10px;text-align:center">
      <div style="font-size:.74rem;color:var(--t3);text-transform:uppercase;margin-bottom:2px">Tend\u00eancia</div>
      <div style="font-family:var(--mono);font-size:1rem;font-weight:700;color:${trend.color}">${trend.label}</div>
      <div style="font-size:.74rem;color:var(--t3)">${window.nfr(trend.note)}</div>
    </div>
  </div>
  <div style="background:var(--b2);border-radius:8px;padding:8px 10px;margin-bottom:8px;
       border-left:3px solid ${expColor}">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div style="font-size:.74rem;font-weight:700;color:var(--t2)">
          \uD83C\uDFE6 Pr\u00f3xima reuni\u00e3o BCE \u00b7 ${meetingLabel}
        </div>
        <div style="font-size:.74rem;color:var(--t3);margin-top:2px">${showExpectations?bce.nota:"Decis\u00e3o \u00e0s 13:45 (Lisboa). Sem expectativas de mercado atualizadas automaticamente."}</div>
      </div>
      ${showExpectations?`<div style="text-align:right;min-width:60px">
        <div style="font-size:.74rem;font-weight:700;color:${expColor}">${window.nfr(bce.expectativa)}</div>
        <div style="font-size:.74rem;color:var(--amber)">\u26a0 n\u00e3o confirmado</div>
      </div>`:""}
    </div>
    ${showExpectations?`<div style="font-size:.74rem;color:var(--amber);margin-top:6px">\u26a0 Probabilidades sem fonte confirmada; o mercado muda todos os dias.</div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin-top:4px">
      ${[
        {label:"Corte \u221225bp",prob:bce.probCorte,col:"var(--c-green)"},
        {label:"Pausa",           prob:bce.probPausa, col:"var(--c-amber)"},
        {label:"Subida",          prob:bce.probSubida,col:"var(--c-red)"},
      ].map(b=>`<div>
        <div style="display:flex;justify-content:space-between;margin-bottom:2px">
          <span style="font-size:.74rem;color:var(--t3)">${b.label}</span>
          <span style="font-size:.74rem;font-weight:600;color:${b.col}">${window.nfr(b.prob)}%</span>
        </div>
        <div style="background:var(--b);border-radius:3px;height:5px">
          <div style="width:${b.prob}%;height:100%;background:${b.col};border-radius:3px"></div>
        </div>
      </div>`).join("")}
    </div>`:""}
  </div>
  <div style="background:var(--b2);border-radius:8px;padding:8px 10px">
    <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:5px">
      \uD83C\uDFE0 Spread banc\u00e1rio PT \u00b7 cr\u00e9dito habita\u00e7\u00e3o vari\u00e1vel
      <span class="help-tip" title="Spread bancário: margem fixa do banco somada à Euribor para calcular a TAN do crédito.">?</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:4px;margin-bottom:5px">
      ${[
        {label:`M\u00e9dio ${sp.ano}`,     val:sp.medio,    col:"var(--c-amber)"},
        {label:`M\u00e9dio ${sp.ano-1}`,   val:sp.anterior, col:"var(--t2)"},
      ].map(s=>`<div style="text-align:center">
        <div style="font-size:.74rem;font-weight:700;color:${s.col}">${window.nf(s.val, 2)}%</div>
        <div style="font-size:.74rem;color:var(--t3)">${s.label}</div>
      </div>`).join("")}
    </div>
    ${BDP_RATES?.housing?`<div style="display:flex;justify-content:space-between;gap:8px;font-size:.74rem;color:var(--t2);margin-bottom:5px;padding:4px 0;border-top:1px solid var(--b);border-bottom:1px solid var(--b)">
      <span>Taxa m\u00e9dia dos novos cr\u00e9ditos \u00e0 habita\u00e7\u00e3o (BdP, ${fmtRefDate(BDP_RATES.housing.refDate,{month:"short",year:"numeric"})})</span>
      <b style="color:var(--text)">${window.nf(BDP_RATES.housing.value, 2)}%</b></div>`:""}
    <div style="font-size:.74rem;color:var(--t3);margin-bottom:3px">TAN efectiva estimada (Euribor + spread m\u00e9dio ${window.nf(sp.medio, 2)}%):</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:3px">
      ${d.rates.filter(r=>r.hipot).map(r=>`
        <div style="background:var(--surface);border-radius:5px;padding:4px 6px;text-align:center;
             border:1px solid color-mix(in srgb, ${r.color} 20%, transparent)">
          <div style="font-size:.74rem;color:var(--t3)">Euribor ${window.nfr(r.termFull)}</div>
          <div style="font-size:.75rem;font-weight:700;color:${r.color}">
            ${window.nf(r.val+sp.medio, 3)}%</div>
          <div style="font-size:.74rem;color:var(--t3)">${r.stale?"TAN ref. antiga":"TAN est."}</div>
        </div>`).join("")}
    </div>
    <div style="font-size:.74rem;color:var(--t3);margin-top:4px">
      ${d._source==="bce_live"
        ?`Fonte: BCE \u00b7 data-api.ecb.europa.eu \u00b7 ${d.updated} \u00b7 Spread: Banco de Portugal, contratos de ${sp.ano}.`
        :`Fonte: BCE \u00b7 m\u00e9dias mensais \u00b7 ${d.updated} \u00b7 Spread: Banco de Portugal, contratos de ${sp.ano}.`}
      N\u00e3o constitui proposta comercial.
    </div>
  </div>`;
}

/* ══════════════════════════════════════════════════════════════
   initEuribor — ponto de entrada: cache → API BCE → fallback estático
   ══════════════════════════════════════════════════════════════ */
async function initEuribor(force=false){
  const CK="euribor_live_v1";
  const ref=document.getElementById("euriborRefDate");

  /* Taxas BdP em paralelo: não bloqueiam o card e só substituem os valores estáticos se responderem */
  refreshBdpRates(force).then(()=>renderEuribor()).catch(e=>console.warn("\u26a0\ufe0f Taxas BdP indispon\u00edveis:",e.message));

  /* 1. Cache valido -> mostrar e sair */
  if(!force){
    const cached=lsGet(CK);
    if(isValidEuriborData(cached)){
      EURIBOR_DATA=cached;
      if(ref) ref.textContent=cached.updated+(cached._source==="bce_live"?" \u25cf live":"");
      renderEuribor();
      console.log("📐 Euribor: cache local ("+cached.updated+")");
      return;
    }
  }

  /* 2. Sem cache: mostrar fallback IMEDIATAMENTE enquanto tenta BCE */
  EURIBOR_DATA=EURIBOR_FALLBACK;
  if(ref) ref.textContent=EURIBOR_FALLBACK.updated;
  renderEuribor();

  if(!isBceEuriborLiveEnabled()){
    console.log("📐 Euribor: fallback estático (BCE live desativado)");
    return;
  }

  /* 3. Tentar BCE em background e actualizar se responder */
  try{
    console.log("📐 Euribor: a actualizar do BCE em background...");
    const live=await loadEuriborFromBCE();
    /* Resposta incompleta: não se guarda (os outros cards leem a cache) e a última completa tem prioridade. */
    const previous=live.partial?lsGet(CK):null;
    EURIBOR_DATA=isValidEuriborData(previous)?previous:live;
    if(!live.partial){
      lsSet(CK, live, {
        source: "BCE · Euribor",
        state: "live",
        observedAt: live._observedAt,
      });
    }
    if(ref) ref.textContent=EURIBOR_DATA.updated+(EURIBOR_DATA.partial?" \u26a0 parcial":" \u25cf live");
    window.refreshCardStatusFromCache?.("euribor", CK);
    renderEuribor();
    console.log("\u2705 Euribor BCE actualizado:",live.updated);
  }catch(e){
    /* Fallback ja esta visivel - apenas registar o aviso */
    console.warn("\u26a0\ufe0f Euribor BCE indisponivel, a usar o fallback estático:",e.message);
  }
}

function isValidEuriborData(data){
  const finite = value => Number.isFinite(value);
  const requiredTerms = ["1M", "3M", "6M", "12M"];
  /* Caches antigas com a Euribor a 1 semana (descontinuada) são descartadas. */
  if(Array.isArray(data?.rates) && data.rates.some(rate => rate?.term === "1S")) return false;
  if(!data || typeof data.updated !== "string" || !Array.isArray(data.rates) ||
     !Array.isArray(data.hist) || data.hist.length < 2 ||
     !requiredTerms.every(term => data.rates.some(rate => rate?.term === term &&
       finite(rate.val) && finite(rate.prev) && typeof rate.color === "string")))
    return false;
  if(!data.hist.every(row => Array.isArray(row) && typeof row[0] === "string" &&
    finite(row[1]) && row.slice(2).every(value => value === null || finite(value))))
    return false;
  return [data.bce?.dep, data.bce?.refin, data.peak?.val,
    data.bceNext?.probCorte, data.bceNext?.probPausa, data.bceNext?.probSubida,
    data.spreadBancario?.medio, data.spreadBancario?.anterior, data.spreadBancario?.ano]
    .every(finite) && typeof data.peak.date === "string" &&
    typeof data.bceNext.date === "string" && typeof data.bceNext.expectativa === "string" &&
    typeof data.bceNext.nota === "string";
}



window.euriborTrend = euriborTrend;
window.initEuribor = initEuribor;
window.parseBdpRates = parseBdpRates;
window.nextEcbMeeting = nextEcbMeeting;
window.parsePtDate = parsePtDate;
window.renderEuribor = renderEuribor;
})();
