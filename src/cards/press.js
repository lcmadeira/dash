/* global document, window */
(() => {
function loadPress(_force){
  const el=document.getElementById("press-body");
  if(!el) return;

  /* RSF World Press Freedom Index 2026 (score 0-100, maior=melhor) */
  /* Fonte: rsf.org/en/index */
  const RSF=[
    {c:"🇳🇴",n:"Noruega",   rank:1,  score:92.72,trend:0,   status:"Livre"},
    {c:"🇩🇰",n:"Dinamarca", rank:4,  score:88.47,trend:+2,  status:"Livre"},
    {c:"🇸🇪",n:"Suécia",    rank:5,  score:87.61,trend:-1,  status:"Livre"},
    {c:"🇫🇮",n:"Finlândia", rank:6,  score:86.22,trend:-1,  status:"Livre"},
    {c:"🇳🇱",n:"Países Baixos",rank:2,score:88.92,trend:+1,status:"Livre"},
    {c:"🇵🇹",n:"Portugal",  rank:10, score:83.71,trend:-2,  status:"Satisfatório"},
    {c:"🇩🇪",n:"Alemanha",  rank:14, score:82.17,trend:-3,  status:"Satisfatório"},
    {c:"🇫🇷",n:"França",    rank:25, score:76.68,trend:0,   status:"Satisfatório"},
    {c:"🇪🇸",n:"Espanha",   rank:29, score:75.42,trend:-6,  status:"Satisfatório"},
    {c:"🇬🇧",n:"Reino Unido",rank:18,score:79.45,trend:+2,  status:"Satisfatório"},
    {c:"🇺🇸",n:"EUA",       rank:64, score:62.61,trend:-7,  status:"Problemático"},
    {c:"🇧🇷",n:"Brasil",    rank:52, score:66.37,trend:+11, status:"Problemático"},
    {c:"🇮🇳",n:"Índia",     rank:157,score:31.96,trend:-6,  status:"Muito grave"},
    {c:"🇷🇺",n:"Rússia",    rank:172,score:23.15,trend:-1,  status:"Muito grave"},
    {c:"🇨🇳",n:"China",     rank:178,score:13.85,trend:0,   status:"Muito grave"},
  ];

  /* EIU Democracy Index 2025 (0-10) */
  const EIU=[
    {c:"🇳🇴",n:"Noruega",score:9.81,type:"Democracia plena"},
    {c:"🇳🇿",n:"Nova Zelândia",score:9.62,type:"Democracia plena"},
    {c:"🇩🇰",n:"Dinamarca",score:9.42,type:"Democracia plena"},
    {c:"🇮🇸",n:"Islândia",score:9.38,type:"Democracia plena"},
    {c:"🇸🇪",n:"Suécia",score:9.35,type:"Democracia plena"},
    {c:"🇩🇪",n:"Alemanha",score:8.73,type:"Democracia plena"},
    {c:"🇵🇹",n:"Portugal",score:8.28,type:"Democracia plena"},
    {c:"🇺🇸",n:"EUA",score:7.65,type:"Democracia com falhas"},
    {c:"🇧🇷",n:"Brasil",score:6.76,type:"Democracia com falhas"},
    {c:"🇨🇳",n:"China",score:2.24,type:"Regime autoritário"},
    {c:"🇷🇺",n:"Rússia",score:2.03,type:"Regime autoritário"},
  ];

  /* RSF 2026: países por categoria, contados pelas pontuações da tabela do RSF e pelos seus limiares
     (boa >85, satisfatória 70-85, problemática 55-70, difícil 40-55, muito grave <40): 7, 36, 43, 52, 42. */
  const GLOBAL={
    livre:3.9, satisfatorio:20.0, problematico:23.9, dificil:28.9, muitoGrave:23.3,
    total:180,
    tendencia:"Situação difícil ou muito grave em 52,2% dos países"
  };

  /* Distribuição regional */
  const REGIONS=[
    {r:"Europa",score:71.2,col:"var(--c-green)"},
    {r:"Américas",score:57.8,col:"var(--c-blue)"},
    {r:"Ásia-Pacífico",score:45.6,col:"var(--c-amber)"},
    {r:"MENA",score:38.2,col:"var(--c-orange)"},
    {r:"África",score:42.1,col:"var(--c-violet)"},
    {r:"Ásia Central",score:22.4,col:"var(--c-red)"},
  ];

  const statusCol={
    "Livre":"var(--c-green)","Satisfatório":"var(--c-lime)","Problemático":"var(--c-amber)",
    "Difícil":"var(--c-orange)","Muito grave":"var(--c-red)"
  };

  el.innerHTML=`
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">

    <!-- COLUNA 1: RSF Press Freedom -->
    <div>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
        <div style="font-size:.74rem;font-weight:700;color:var(--purple);text-transform:uppercase;letter-spacing:.5px">📰 Liberdade de Imprensa</div>
        <div style="font-size:.74rem;color:var(--t3)">RSF 2026 · variação face a 2025</div>
      </div>

      <!-- Distribuição global -->
      <div style="margin-bottom:8px">
        <div style="font-size:.74rem;color:var(--t3);margin-bottom:3px">Distribuição global RSF 2026 (${window.nfr(GLOBAL.total)} países)</div>
        <div style="display:flex;height:8px;border-radius:4px;overflow:hidden;gap:1px">
          ${Object.entries({Livre:GLOBAL.livre,"Satisf.":GLOBAL.satisfatorio,"Problem.":GLOBAL.problematico,"Difícil":GLOBAL.dificil,"M.Grave":GLOBAL.muitoGrave})
            .map(([k,v],i)=>{
              const cols=["var(--c-green)","var(--c-lime)","var(--c-amber)","var(--c-orange)","var(--c-red)"];
              return `<div style="flex:${v};background:${cols[i]}" title="${window.nfr(k)}: ${window.nfr(v)}%"></div>`;
            }).join("")}
        </div>
        <div style="display:flex;justify-content:space-between;font-size:.74rem;color:var(--t3);margin-top:2px">
          <span style="color:var(--green)">Livre ${window.nfr(GLOBAL.livre)}%</span>
          <span style="color:var(--red)">M.Grave ${window.nfr(GLOBAL.muitoGrave)}%</span>
        </div>
        <div style="font-size:.74rem;color:var(--amber);margin-top:3px">${window.nfr(GLOBAL.tendencia)}</div>
      </div>

      <!-- Tabela países seleccionados -->
      <div style="font-size:.74rem;font-weight:600;color:var(--t2);margin-bottom:4px">Países seleccionados:</div>
      ${RSF.map(r=>{
        const col=statusCol[r.status]||"var(--c-slate)";
        const trendIcon=r.trend>0?"↑":r.trend<0?"↓":"→";
        const trendCol=r.trend>0?"var(--c-green)":r.trend<0?"var(--c-red)":"var(--c-slate)";
        const barW=Math.round(r.score);
        return `<div style="display:grid;grid-template-columns:16px 80px 30px 1fr 36px 24px;
                     align-items:center;gap:4px;padding:2px 0;border-bottom:1px solid var(--b)">
          <span style="font-size:.8rem">${window.nfr(r.c)}</span>
          <span style="font-size:.74rem;color:${r.n==="Portugal"?"var(--strong)":"var(--text)"};
                font-weight:${r.n==="Portugal"?"700":"400"}">${window.nfr(r.n)}</span>
          <span style="font-size:.74rem;color:var(--t3)">#${window.nfr(r.rank)}</span>
          <div style="background:var(--b2);border-radius:2px;height:5px;overflow:hidden">
            <div style="width:${barW}%;height:100%;background:${col};border-radius:2px"></div>
          </div>
          <span style="font-size:.74rem;color:var(--t2);text-align:right">${window.nf(r.score, 2)}</span>
          <span style="font-size:.74rem;color:${trendCol};text-align:right" title="Variação da posição face a 2025">${trendIcon}${Math.abs(r.trend)||""}</span>
        </div>`;
      }).join("")}
    </div>

    <!-- COLUNA 2: EIU Democracy + Regiões -->
    <div>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
        <div style="font-size:.74rem;font-weight:700;color:var(--blue);text-transform:uppercase;letter-spacing:.5px">🗳️ Índice Democracia</div>
        <div style="font-size:.74rem;color:var(--t3)">EIU 2025</div>
      </div>

      <!-- Categorias EIU -->
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:4px;margin-bottom:8px">
        ${[["Democracia plena","var(--c-green)","8-10"],["Dem. com falhas","var(--c-lime)","6-8"],
           ["Regime híbrido","var(--c-amber)","4-6"],["Reg. autoritário","var(--c-red)","0-4"]].map(([lbl,col,range])=>
          `<div style="background:color-mix(in srgb, ${col} 9%, transparent);border:1px solid color-mix(in srgb, ${col} 20%, transparent);border-radius:5px;padding:4px 6px">
            <div style="font-size:.74rem;font-weight:600;color:${col}">${window.nfr(lbl)}</div>
            <div style="font-size:.74rem;color:var(--t3)">${window.nfr(range)} / 10</div>
          </div>`).join("")}
      </div>

      <!-- Países EIU -->
      <div style="font-size:.74rem;font-weight:600;color:var(--t2);margin-bottom:4px">Países seleccionados:</div>
      ${EIU.map(r=>{
        const col=r.score>=8?"var(--c-green)":r.score>=6?"var(--c-lime)":r.score>=4?"var(--c-amber)":"var(--c-red)";
        const barW=Math.round(r.score*10);
        return `<div style="display:grid;grid-template-columns:16px 90px 1fr 30px;
                     align-items:center;gap:4px;padding:2px 0;border-bottom:1px solid var(--b)">
          <span style="font-size:.8rem">${window.nfr(r.c)}</span>
          <span style="font-size:.74rem;color:${r.n==="Portugal"?"var(--strong)":"var(--text)"};
                font-weight:${r.n==="Portugal"?"700":"400"}">${window.nfr(r.n)}</span>
          <div style="background:var(--b2);border-radius:2px;height:5px;overflow:hidden">
            <div style="width:${barW}%;height:100%;background:${col};border-radius:2px"></div>
          </div>
          <span style="font-size:.74rem;color:${col};font-weight:600;text-align:right">${window.nf(r.score, 1)}</span>
        </div>`;
      }).join("")}

      <!-- Score médio mundial -->
      <div style="background:var(--b2);border-radius:6px;padding:6px 8px;margin-top:8px;
           font-size:.74rem;color:var(--t2)">
        <b style="color:var(--text)">Média mundial 2025: 5,19</b> /10 (EIU)
        <div style="font-size:.74rem;color:var(--t3);margin-top:1px">Apenas 6,6% da pop. mundial vive em democracia plena</div>
      </div>

      <!-- Score regiões -->
      <div style="margin-top:8px">
        <div style="font-size:.74rem;font-weight:600;color:var(--t2);margin-bottom:4px">Score por região RSF 2024:</div>
        <div style="font-size:.74rem;color:var(--amber);margin-bottom:3px">\u26a0 Médias regionais sem fonte confirmada.</div>
        ${REGIONS.map(r=>`<div style="display:flex;align-items:center;gap:6px;padding:2px 0">
          <span style="font-size:.74rem;color:var(--t3);width:70px;flex-shrink:0">${window.nfr(r.r)}</span>
          <div style="flex:1;background:var(--b2);border-radius:2px;height:5px;overflow:hidden">
            <div style="width:${r.score}%;height:100%;background:var(--data);border-radius:2px"></div>
          </div>
          <span style="font-size:.74rem;color:var(--text);font-weight:600;width:30px;text-align:right">${window.nfr(r.score)}</span>
        </div>`).join("")}
      </div>
    </div>
  </div>`;
}
window.loadPress = loadPress;
})();
