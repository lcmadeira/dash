/* global $, Date, fetchFirstOk, ld, lsGet, lsSet, window */
(() => {
/* ══════════════════════════════════════════════════════════════
   TRÁFEGO AÉREO — ADS-B (adsb.lol) pelo gateway
   ══════════════════════════════════════════════════════════════ */
const AIR_LATE_MS=5*60*1000;
/* Os mesmos escalões para a cor no mapa, a lista e as contagens (metros; FL100 = 3048 m). */
const AIR_BANDS=[
  {id:"ground",label:"Solo",col:"var(--c-slate)"},
  {id:"low",label:"Abaixo de FL100",col:"var(--c-violet)",max:3048},
  {id:"mid",label:"FL100-200",col:"var(--c-blue)",max:6096},
  {id:"high",label:"FL200-300",col:"var(--c-cyan)",max:9144},
  {id:"top",label:"FL300 ou mais",col:"var(--c-green)",max:Infinity},
  {id:"unknown",label:"Sem altitude",col:"var(--t3)"},
];
function airBand(s){
  if(s[8]) return AIR_BANDS[0];
  if(!Number.isFinite(s[7])) return AIR_BANDS[5];
  return AIR_BANDS.find(b=>s[7]<b.max);
}
async function loadAir(force=false){
  const el=$("air-body"); if(!el)return;
  el.innerHTML=ld();
  const ck="air_v9";
  let d=force?null:lsGet(ck);
  if(!d?.states?.length){
    d=null;
    // O browser não pode chamar as APIs ADS-B diretamente (sem CORS): passa pelo gateway.
    const gatewayUrl=window.dataApiUrl?.("v1/air");
    try {
      if (gatewayUrl) {
        const { r } = await fetchFirstOk(gatewayUrl, { headers: { Accept: "application/json" } }, 12000, ["direct"]);
        const j = r.ok ? await r.json() : null;
        if(Array.isArray(j?.states) && j.states.length){
          const meta=j._meta||{};
          d={ts:Number.isFinite(j.ts)?j.ts:Date.now(),states:j.states,live:true,source:meta.source||"ADS-B"};
          // O gateway só renova de 3 em 3 min (limite do adsb.lol): só é "atrasado" a partir dos 5 min.
          const late=Date.now()-d.ts>=AIR_LATE_MS;
          lsSet(ck,d,{source:d.source,state:late?"stale":"live",observedAt:d.ts,
            reason:late?"Fornecedor indisponível; snapshot do gateway":undefined});
        }
      }
    } catch(e) {
      console.warn("⚠️ Tráfego aéreo indisponível:", e.message);
    }
  }

  const AIRPORTS=[
    {lat:38.7756,lon:-9.1354,code:"LIS",name:"Lisboa Humberto Delgado"},
    {lat:41.2481,lon:-8.6814,code:"OPO",name:"Porto Francisco Sá Carneiro"},
    {lat:37.0144,lon:-7.9659,code:"FAO",name:"Faro"},
    {lat:40.1561,lon:-8.4692,code:"CBP",name:"Aeródromo de Coimbra"},
  ];

  if(d?.live&&d.states?.length){
    const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,char=>({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;",
    })[char]);
    const states=d.states;
    const flying=states.filter(s=>!s[8]);
    const ground=states.filter(s=>s[8]);
    const alts=flying.filter(s=>s[7]>0).map(s=>s[7]);
    const avgAlt=alts.length?Math.round(alts.reduce((a,b)=>a+b,0)/alts.length):0;
    const vels=flying.filter(s=>s[9]>0).map(s=>s[9]*3.6);
    const avgVel=vels.length?Math.round(vels.reduce((a,b)=>a+b,0)/vels.length):0;
    const maxVel=vels.length?Math.round(Math.max(...vels)):0;

    const altBands=AIR_BANDS.map(b=>({...b,count:states.filter(x=>airBand(x)===b).length}))
      .filter(b=>b.id!=="unknown"||b.count);

    const byCtry={};
    states.forEach(s=>{const c=s[2]||"?";byCtry[c]=(byCtry[c]||0)+1;});
    const topCtry=Object.entries(byCtry).sort((a,b)=>b[1]-a[1]).slice(0,5);

    const flights=flying.filter(s=>s[1]&&s[1].trim()&&s[7]>500)
      .sort((a,b)=>(b[7]||0)-(a[7]||0)).slice(0,10);

    const AIRLINES={
      TAP:"TAP Air Portugal",RYR:"Ryanair",EZY:"easyJet",IBE:"Iberia",VLG:"Vueling",
      BAW:"British Airways",AFR:"Air France",DLH:"Lufthansa",KLM:"KLM",
      UAE:"Emirates",ETH:"Ethiopian",THY:"Turkish Airlines",AAL:"American",
      UAL:"United",DAL:"Delta",TRA:"Transavia",SWR:"SWISS",AUA:"Austrian",
      AZA:"ITA Airways",SAS:"SAS",AEE:"Aegean",NJU:"easyJet",WZZ:"Wizz Air",
      AEA:"Air Europa",IBB:"Binter",EXS:"Jet2",VKG:"Sunclass",TAM:"LATAM Brasil",LAN:"LATAM",
      NPT:"West Atlantic",EJU:"easyJet",EZS:"easyJet",RUK:"Ryanair UK",MAY:"Malta Air",
      RAM:"Royal Air Maroc",SAT:"SATA/Azores",RZO:"Azores Airlines",WHT:"White",EVE:"Evelop",
      IBS:"Iberia Express",ANE:"Air Nostrum",TVF:"Transavia France",BEL:"Brussels",
      FIN:"Finnair",LOT:"LOT",EIN:"Aer Lingus",TOM:"TUI",TUI:"TUI",TFL:"TUI",JAF:"TUI fly",
      QTR:"Qatar Airways",ACA:"Air Canada",AZU:"Azul",GLO:"Gol",DAH:"Air Algérie",
      TAR:"Tunisair",TCV:"Cabo Verde Airlines",DTA:"TAAG",MAC:"Air Arabia Maroc",
    };
    function airline(cs){ return AIRLINES[cs?.slice(0,3).toUpperCase()]||""; }

    const climbing=flying.filter(s=>s[11]>2).length;
    const descending=flying.filter(s=>s[11]<-2).length;
    const age=Math.round((Date.now()-d.ts)/60000);
    const late=Date.now()-d.ts>=AIR_LATE_MS;

    const located=states.filter(x=>Number.isFinite(x[5])&&Number.isFinite(x[6]));
    const planes=[...located].sort((a,b)=>(a[8]?-1:a[7]||0)-(b[8]?-1:b[7]||0)).map(x=>{
      const cs=(x[1]||"").trim()||x[0];
      const fl=x[8]?"Em terra":Number.isFinite(x[7])?`FL${Math.round(x[7]/30.48/10)*10}`:"Sem altitude";
      const vel=x[9]?`${Math.round(x[9]*3.6)} km/h`:"";
      const trend=x[11]>2?"▲ A subir":x[11]<-2?"▼ A descer":"";
      return {lat:x[6],lon:x[5],color:airBand(x).col,shape:x[8]?"square":"plane",r:x[8]?2.5:6,heading:x[10]||0,
              title:cs,lines:[window.nfr([fl,vel].filter(Boolean).join(" · ")),trend,airline(cs),x[2]||""]};
    });
    const airports=AIRPORTS.map(a=>({lat:a.lat,lon:a.lon,color:"var(--text)",r:3.5,hollow:true,
      label:a.code,priority:3,title:a.code,lines:[a.name]}));

    el.innerHTML=`
    <!-- KPIs compactos numa linha -->
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin-bottom:10px">
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nfr(flying.length)}</div>
        <div style="font-size:.74rem;color:var(--t3)">Em voo</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${window.nfr(ground.length)}</div>
        <div style="font-size:.74rem;color:var(--t3)">Em terra</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--green);line-height:1">▲${window.nfr(climbing)}</div>
        <div style="font-size:.74rem;color:var(--t3)">A subir</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--red);line-height:1">▼${window.nfr(descending)}</div>
        <div style="font-size:.74rem;color:var(--t3)">A descer</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${avgAlt?window.nf(avgAlt/1000, 1)+"k":"—"}</div>
        <div style="font-size:.74rem;color:var(--t3)">Alt.méd m</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${avgVel||"—"}</div>
        <div style="font-size:.74rem;color:var(--t3)">km/h méd</div>
      </div>
      <div style="background:var(--b2);border-radius:7px;padding:6px 4px;text-align:center">
        <div style="font-size:1.3rem;font-weight:800;color:var(--text);line-height:1">${maxVel||"—"}</div>
        <div style="font-size:.74rem;color:var(--t3)">km/h máx</div>
      </div>
    </div>

    <!-- MAPA -->
    <div class="map-box" style="margin-bottom:10px">
      <canvas id="air-map-canvas" class="map-canvas"></canvas>
      <div class="map-badge" style="color:${late?"var(--amber)":"var(--green)"}">${late?"🟠 Atrasado":"🟢 Live"} · ${window.nfr(age)}min</div>
    </div>

    <!-- Legenda altitude + barra distribuição -->
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
      ${altBands.map(b=>`<div style="display:flex;align-items:center;gap:3px;font-size:.74rem;color:var(--t3)">
        <div style="width:7px;height:7px;border-radius:50%;background:${b.col}"></div>
        <span>${b.label} <b style="color:var(--t2)">${window.nfr(b.count)}</b></span>
      </div>`).join("")}
      <div style="flex:1;min-width:80px">
        <div style="display:flex;gap:1px;height:5px;border-radius:3px;overflow:hidden">
          ${altBands.map(b=>`<div style="flex:${b.count||0.1};background:${b.col};opacity:.8"></div>`).join("")}
        </div>
      </div>
    </div>

    <!-- Lista voos + top países lado a lado -->
    <div style="display:grid;grid-template-columns:1fr auto;gap:12px">
      <!-- Lista de voos -->
      <div>
        <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:4px">
          Voos activos · por altitude
        </div>
        <div style="display:grid;grid-template-columns:64px 38px 62px 14px 1fr;
             font-family:var(--mono);font-size:.74rem;color:var(--t3);padding:0 0 3px;
             border-bottom:1px solid var(--b);margin-bottom:2px">
          <span>Voo</span><span>FL</span><span>Vel.</span><span></span><span>Operadora</span>
        </div>
        ${flights.map(s=>{
          const cs=(s[1]||"???").trim();
          const fl=s[7]?`FL${Math.round(s[7]/30.48/10)*10}`:"—";
          const vel=s[9]?Math.round(s[9]*3.6)+"":"-";
          const vr=s[11];
          const vrIcon=vr>2?"▲":vr<-2?"▼":"→";
          const vrCol=vr>2?"#10B981":vr<-2?"#EF4444":"#6E7A96";
          const altCol=airBand(s).col;
          const al=airline(cs);
          return `<div style="display:grid;grid-template-columns:64px 38px 62px 14px 1fr;
                       align-items:center;gap:4px;padding:3px 0;border-bottom:1px solid var(--b)">
            <div style="font-size:.74rem;font-weight:700;color:var(--text);
                 white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(cs)}</div>
            <div style="font-size:.74rem;color:${altCol};font-weight:600">${window.nfr(fl)}</div>
            <div style="font-size:.74rem;color:var(--t2)">${window.nfr(vel)}<span style="font-size:.74rem">km/h</span></div>
            <div style="font-size:.74rem;color:${vrCol}">${vrIcon}</div>
            <div style="font-size:.74rem;color:var(--t3);white-space:nowrap;overflow:hidden;
                 text-overflow:ellipsis">${escapeHtml(al||s[2]||"")}</div>
          </div>`;
        }).join("")}
      </div>
      <!-- Top países + aeroportos -->
      <div style="min-width:110px">
        <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin-bottom:4px">Por país</div>
        ${topCtry.map(([c,n])=>`<div style="display:flex;justify-content:space-between;
             gap:8px;padding:3px 0;border-bottom:1px solid var(--b)">
          <span style="font-family:var(--mono);font-size:.74rem;color:var(--t3)">${escapeHtml(c)}</span>
          <span style="font-family:var(--mono);font-size:.74rem;font-weight:700;color:var(--text)">${window.nfr(n)}</span>
        </div>`).join("")}
        <div style="font-size:.74rem;font-weight:700;color:var(--t2);margin:8px 0 4px">Aeroportos</div>
        ${AIRPORTS.map(a=>`<div style="display:flex;
             align-items:center;gap:5px;padding:2px 0;border-bottom:1px solid var(--b)">
          <span style="font-family:var(--mono);font-size:.74rem;font-weight:700;color:var(--text)">${a.code}</span>
          <span style="font-size:.74rem;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${window.nfr(a.name.split(" ")[0])}</span>
        </div>`).join("")}
        <div style="font-size:.74rem;color:var(--t3);margin-top:6px">Área coberta:<br>tracejado no mapa</div>
      </div>
    </div>`;

    /* Enquadra a área que o gateway recolhe (worker: AIR_BOX). */
    window.DashMap?.render($("air-map-canvas"),{
      geo:"data/geo/atlantico.json?v=1",
      view:{minLon:-12.4,maxLon:-4.6,minLat:35.7,maxLat:44.3},
      height:w=>Math.max(320,Math.min(400,w*0.8)),
      boxes:[{minLon:-12,maxLon:-5,minLat:36,maxLat:44}],
      markers:[...planes,...airports],
      summary:`Mapa do tráfego aéreo: ${flying.length} aeronaves em voo e ${ground.length} em terra`,
    });

    return;
  }

  /* ── Sem dados em direto: não mostrar estatísticas antigas como se fossem atuais ── */
  el.innerHTML=`
    <div style="font-size:.74rem;color:var(--amber);margin-bottom:8px">⚠ Tráfego aéreo em direto indisponível (adsb.lol)</div>
    <div style="font-size:.74rem;color:var(--t3)">Tenta atualizar daqui a alguns minutos ou consulta o
      <a href="https://adsb.lol/?lat=38.77&lon=-9.13&zoom=8" target="_blank" rel="noopener">mapa do adsb.lol</a>.</div>`;
}


window.loadAir = loadAir;
})();
