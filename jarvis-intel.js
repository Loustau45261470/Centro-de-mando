/* ══════════════════════════════════════════════════════
   JARVIS INTEL — motor de inteligencia POR SECCIÓN: cada tab
   (vida, finanzas, salud, conocimiento, ia) tiene su propia tarjeta
   ⚡ INTEL con KPIs y análisis usando únicamente los datos de esa
   sección. El seguimiento de objetivos usa las metas MENSUALES.
   Alimenta el briefing por voz / Ctrl+K.
   ══════════════════════════════════════════════════════ */
(function () {
  // ── Marco «Análisis» (maqueta aprobada AN-1): la tarjeta .card de cada sección YA es el marco (esquinas HUD, módulo M0x, grilla, borde del color);
  // acá se agrega el reloj del mes, el barrido de luz del borde y los bloques «Hoy» (tiles de lectura) / «Hábitos del mes». Color = --card-accent de la sección (sigue los temas).
  const m = (v, p) => `color-mix(in srgb,var(${v}) ${Math.round(p*100)}%,transparent)`;
  const style = document.createElement('style');
  style.textContent = `
    .intel-card{--s:var(--card-accent,#0FB9D6);--sh:color-mix(in srgb,var(--s) 55%,#fff);--si:color-mix(in srgb,var(--s) 22%,#fff);--sl:color-mix(in srgb,var(--s) 60%,#000);--i-fg:var(--tp,#EDF4FF);--i-ts:var(--ts,#8BA5C0);--i-tt:var(--tt,#48596E);--i-t2:#6B819A;--i-bd:rgba(100,155,220,.15);
      --i-hatch:repeating-linear-gradient(135deg,var(--s) 0 2px,${m('--s',.16)} 2px 4.5px)}
    #tab-finanzas .intel-card{--i-fg:#E6EDF7;--i-ts:rgba(168,188,216,.72);--i-tt:rgba(140,162,192,.5);--i-t2:rgba(168,188,216,.6);--i-bd:rgba(255,255,255,.07)}
    #tab-finanzas .intel-card .intel-body{padding:14px 14px 18px}
    .intel-body{display:flex;flex-direction:column;gap:18px;padding-top:12px}
    .intel-card .card-title{flex-wrap:wrap;row-gap:7px}
    .intel-row{display:flex;align-items:flex-start;gap:9px;font-size:var(--fs-13);line-height:1.42;color:var(--ts)}
    .intel-row .ii-ic{flex-shrink:0;font-size:var(--fs-13);width:16px;text-align:center;line-height:1.4}
    .intel-row.ok .ii-ic{color:var(--ok)} .intel-row.warn .ii-ic{color:var(--warn)} .intel-row.bad .ii-ic{color:var(--danger)} .intel-row.info .ii-ic{color:var(--hud)}
    .intel-row b{color:var(--tp);font-weight:700}

    /* barrido de luz del borde superior (dentro del título, que va pegado al borde de la tarjeta) */
    .intel-card .ic-edge{position:absolute;left:0;right:0;top:0;height:1px;overflow:hidden;pointer-events:none}
    .intel-card .ic-edge::after{content:"";position:absolute;top:0;left:0;width:28%;height:1px;background:linear-gradient(90deg,transparent,var(--s),rgba(255,255,255,.8),var(--s),transparent);box-shadow:0 0 8px var(--s);opacity:.75;animation:icEdge 7s cubic-bezier(.6,0,.4,1) infinite}
    .intel-card::after{animation:icFlick 6s linear infinite}
    /* reloj del mes en la cabecera */
    .intel-card .ic-clock{margin-left:auto;display:flex;align-items:center;gap:10px;text-transform:none;letter-spacing:0;font-weight:500;text-shadow:none;color:var(--i-ts)}
    .intel-card .ic-clock small{font:500 12px var(--mono);color:var(--i-ts);white-space:nowrap}
    .intel-card .ic-clock small b{color:var(--i-fg);font-weight:600}
    .intel-card .mled{display:grid;grid-template-columns:repeat(var(--dim,31),4px);gap:2px;height:14px}
    .intel-card .mled i{border-radius:1px;background:rgba(120,180,230,.1)}
    .intel-card .mled i.p{background:${m('--s',.5)};box-shadow:0 0 3px ${m('--s',.35)};animation:icLedIn .25s both}
    .intel-card .mled i.t{background:#fff;box-shadow:0 0 7px var(--s),0 0 2px #fff;animation:icPulse 1.6s ease-in-out infinite}
    @media (max-width:620px){
      .intel-card .mled{grid-template-columns:repeat(var(--dim,31),minmax(0,1fr));gap:1.5px;flex:1}
      .intel-card .ic-clock{margin-left:0;width:100%;justify-content:space-between}
      .intel-card .ic-clock small{font-size:11px}
    }

    /* bloques */
    .intel-card .blk{position:relative}
    .intel-card .bh{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 2px 10px}
    .intel-card .bh h3{order:1;margin:0;font:700 13px var(--mono);letter-spacing:.02em;color:var(--i-t2)}
    .intel-card .bh small{order:3;font:500 12px var(--mono);color:var(--i-tt)}
    .intel-card .bh .bh-r{order:4;margin-left:auto;display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--i-ts)}
    .intel-card .bh .bh-r b{color:var(--i-fg)}
    .intel-card .bh::after{content:"";flex:1 1 40px;order:2;height:1px;align-self:center;background:linear-gradient(90deg,rgba(100,155,220,.3),${m('--s',.12)} 30%,transparent);min-width:30px}
    #tab-finanzas .intel-card .bh::after{background:linear-gradient(90deg,rgba(255,255,255,.1),transparent)}
    @media (max-width:620px){.intel-card .bh::after{display:none}.intel-card .bh .bh-r{margin-left:0;width:100%}}

    /* chips: píldora fina; mejora = borde y tinte del color de la sección; empeora = neutro (se lee por la flecha y el texto) */
    .intel-card .chip{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;font:600 11.5px/1.2 var(--mono);padding:3px 9px;border-radius:99px;letter-spacing:.01em;color:var(--i-ts);border:1px solid var(--i-bd);background:rgba(255,255,255,.025)}
    .intel-card .chip.good,.intel-card .chip.okk{color:var(--i-fg);border-color:${m('--s',.5)};background:${m('--s',.12)};box-shadow:0 0 12px -5px var(--s)}
    .intel-card .chip.bad,.intel-card .chip.warn{color:var(--i-ts);border-color:${m('--s',.2)};background:rgba(255,255,255,.02)}
    .intel-card .chip.flat{color:var(--i-t2)}

    /* tile = panel interno casi negro con un filo de luz arriba en el color */
    .intel-card .tile{position:relative;border-radius:8px;padding:12px 13px;overflow:hidden;background:rgba(4,9,15,.72);border:1px solid rgba(100,155,220,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.03)}
    #tab-finanzas .intel-card .tile{border-radius:4px;background:rgba(255,255,255,.018);border-color:rgba(255,255,255,.07)}
    .intel-card .tile::before{content:"";position:absolute;top:0;left:14%;right:14%;height:1px;pointer-events:none;background:linear-gradient(90deg,transparent,var(--s) 30%,var(--s) 70%,transparent);opacity:.7;box-shadow:0 0 8px ${m('--s',.8)};animation:icTop 5.5s ease-in-out infinite;animation-delay:var(--sd,0s)}
    .intel-card .tile::after{content:"";position:absolute;left:0;right:0;top:0;height:34%;pointer-events:none;background:linear-gradient(180deg,transparent,${m('--s',.045)} 85%,transparent);animation:icSweepY 6.5s linear infinite;animation-delay:var(--sd,0s)}

    /* «Hoy»: tiles de lectura (maqueta aprobada) */
    .intel-card .ic-hoy *{box-sizing:border-box;min-width:0}
    .intel-card .ic-vacio{font:500 12.5px var(--mono);color:var(--i-tt);padding:6px 2px}
    .intel-card .ins{display:grid;grid-template-columns:repeat(auto-fit,minmax(176px,1fr));gap:10px}
    .intel-card .ins .tile{display:flex;flex-direction:column;gap:7px;min-height:132px}
    @media (max-width:560px){
      .intel-card .ins{grid-template-columns:1fr 1fr;gap:8px}
      .intel-card .ins .tile:first-child,.intel-card .ins .tile:last-child:nth-child(even){grid-column:span 2}
      .intel-card .ins .tile{min-height:0;padding:11px}
      .intel-card .t-main b{font-size:21px}
      .intel-card .t-lbl{font-size:9.5px;letter-spacing:.02em}
    }
    .intel-card .t-top{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap}
    .intel-card .t-ic{width:18px;height:18px;flex:none;display:grid;place-items:center;font-size:13px;line-height:1;color:var(--s);opacity:.9}
    .intel-card .t-lbl{font:600 11px var(--mono);letter-spacing:.02em;color:var(--i-ts);flex:1 1 90px}
    @media (min-width:561px){.intel-card .t-lbl{flex:1 0 auto}}
    .intel-card .t-main{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
    .intel-card .t-main b{font:700 24px var(--mono);letter-spacing:-.01em;color:var(--i-fg);text-shadow:0 0 14px ${m('--s',.22)}}
    .intel-card .t-main span{color:var(--i-ts);font-size:13px}
    .intel-card .t-sub{font-size:12.5px;color:var(--i-ts);margin-top:auto}
    .intel-card .t-sub b{color:var(--i-fg);font-weight:600}
    .intel-card .t-vis{min-height:18px}
    .intel-card .k-prev{font:500 11.5px var(--mono);color:var(--i-tt)}
    /* ritmo de objetivos */
    .intel-card .pace{display:grid;gap:5px;position:relative}
    .intel-card .pace .pr{display:grid;grid-template-columns:1fr 34px;gap:8px;align-items:center}
    .intel-card .pace .tr{position:relative;height:6px;border-radius:3px;background:rgba(120,170,220,.14);overflow:visible}
    .intel-card .pace .tr u{position:absolute;inset:0 auto 0 0;border-radius:3px;background:linear-gradient(90deg,${m('--s',.4)},var(--s));box-shadow:0 0 8px ${m('--s',.6)};transform-origin:left;animation:icGrowX 1s var(--d,0s) cubic-bezier(.2,.8,.2,1) both}
    .intel-card .pace .tr u.lag{background:var(--i-hatch);box-shadow:0 0 6px ${m('--s',.35)}}
    .intel-card .pace .tr s{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 6px #fff;border-radius:1px}
    .intel-card .pace em{font:600 10.5px var(--mono);font-style:normal;color:var(--i-ts);text-align:right}
    .intel-card .pace-k{font:500 10.5px var(--mono);color:var(--i-tt);display:flex;align-items:center;gap:5px}
    .intel-card .pace-k i{width:2px;height:9px;background:#fff;box-shadow:0 0 4px #fff}
    /* anillo */
    .intel-card .mring{display:flex;align-items:center;gap:10px}
    .intel-card .mring svg{width:44px;height:44px;flex:none;overflow:visible}
    .intel-card .mring .bk{fill:none;stroke:rgba(120,170,220,.16);stroke-width:5}
    .intel-card .mring .fg{fill:none;stroke:var(--s);stroke-width:5;stroke-linecap:round;filter:drop-shadow(0 0 4px var(--s));animation:icDash 1.2s cubic-bezier(.2,.8,.2,1) both}
    .intel-card .mring .sp{fill:none;stroke:${m('--sh',.4)};stroke-width:1;stroke-dasharray:2 4;transform-origin:center;animation:icSpin 14s linear infinite}
    /* tira LED de la racha */
    .intel-card .leds{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:3px;height:16px}
    .intel-card .leds i{border-radius:2px;background:rgba(120,170,220,.13);animation:icLedIn .3s var(--d,0s) both}
    .intel-card .leds i.on{background:var(--s);box-shadow:0 0 6px ${m('--s',.7)}}
    .intel-card .leds i.now{background:#fff;box-shadow:0 0 10px var(--s),0 0 3px #fff;animation:icLedIn .3s var(--d,0s) both,icPulse 1.6s 1s ease-in-out infinite}
    /* barras verticales (energía, estudio) */
    .intel-card .vbars{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;height:34px;align-items:end}
    .intel-card .vbars i{display:block;border-radius:2px 2px 0 0;background:linear-gradient(0deg,${m('--s',.25)},var(--s));box-shadow:0 0 6px ${m('--s',.45)};transform-origin:bottom;animation:icGrowY .8s var(--d,0s) cubic-bezier(.2,.8,.2,1) both}
    .intel-card .vbars i.lo{background:var(--i-hatch);box-shadow:0 0 5px ${m('--s',.3)}}
    .intel-card .vbars i.now{background:linear-gradient(0deg,${m('--s',.35)},var(--si));box-shadow:0 0 10px var(--s),0 0 2px #fff}
    .intel-card .vbars i.zero{height:2px!important;background:rgba(120,170,220,.35);box-shadow:none}
    .intel-card .vb-k{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;margin-top:4px;font:500 9.5px var(--mono);color:var(--i-tt);text-align:center}
    .intel-card .vb-k span:last-child{color:var(--i-fg)}
    /* puntos de hábitos de hoy */
    .intel-card .pips{display:flex;gap:6px;flex-wrap:wrap}
    .intel-card .pips i{position:relative;width:16px;height:16px;border-radius:50%;background:radial-gradient(circle,#fff 0 18%,var(--s) 40%,${m('--s',.25)} 72%);box-shadow:0 0 8px ${m('--s',.7)};animation:icLedIn .3s var(--d,0s) both}
    .intel-card .pips i.off{background:none;box-shadow:inset 0 0 0 1.5px ${m('--s',.8)}}
    .intel-card .pips i.off::after{content:"";position:absolute;inset:-1px;border-radius:50%;border:1.5px dashed var(--s);animation:icPing 1.8s ease-out infinite}
    /* barra apilada de tareas */
    .intel-card .stk{display:flex;gap:2px;height:8px;border-radius:4px;overflow:hidden}
    .intel-card .stk i{display:block;transform-origin:left;animation:icGrowX .9s var(--d,0s) cubic-bezier(.2,.8,.2,1) both}
    .intel-card .stk i.v{background:var(--i-hatch)}
    .intel-card .stk i.a{background:var(--si);box-shadow:0 0 8px ${m('--sh',.7)}}
    .intel-card .stk i.b{background:var(--s);box-shadow:0 0 8px ${m('--s',.6)}}
    .intel-card .stk i.d{background:${m('--s',.45)}}
    .intel-card .stk i.c{background:rgba(120,170,220,.4)}
    .intel-card .stk-k{display:flex;gap:4px 10px;flex-wrap:wrap;margin-top:6px;font:500 10.5px var(--mono);color:var(--i-ts)}
    .intel-card .stk-k span::before{content:"";display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:4px;background:var(--c)}
    /* medidor de gasto / sueño */
    .intel-card .gauge{position:relative;height:8px;border-radius:4px;background:rgba(120,170,220,.14)}
    .intel-card .gauge u{position:absolute;inset:0 auto 0 0;border-radius:4px;background:linear-gradient(90deg,${m('--s',.35)},var(--s));box-shadow:0 0 8px ${m('--s',.6)};transform-origin:left;animation:icGrowX 1s cubic-bezier(.2,.8,.2,1) both}
    .intel-card .gauge u.hot{background:var(--i-hatch);box-shadow:0 0 6px ${m('--s',.4)}}
    .intel-card .gauge s{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 6px #fff}
    .intel-card .gauge-k{display:flex;justify-content:space-between;margin-top:5px;font:500 10.5px var(--mono);color:var(--i-tt)}
    /* medidor LED del plan de un final */
    .intel-card .segs{position:relative;display:grid;grid-template-columns:repeat(20,minmax(0,1fr));gap:2px;height:12px}
    .intel-card .segs i{border-radius:1.5px;background:rgba(120,170,220,.13);animation:icLedIn .25s var(--d,0s) both}
    .intel-card .segs i.on{background:linear-gradient(180deg,var(--sh),var(--s) 55%,var(--sl));box-shadow:0 0 6px ${m('--s',.7)}}
    .intel-card .segs i.hd{background:linear-gradient(180deg,#fff,var(--si));box-shadow:0 0 9px var(--s),0 0 2px #fff;animation:icLedIn .25s var(--d,0s) both,icPulse 1.6s 1.2s ease-in-out infinite}
    .intel-card .segs s{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 6px #fff;border-radius:1px}
    .intel-card .segs-k{display:flex;justify-content:space-between;gap:8px;margin-top:5px;font:500 10.5px var(--mono);color:var(--i-tt)}
    .intel-card .segs-k i{display:inline-block;width:2px;height:9px;margin-right:4px;vertical-align:-1px;background:#fff;box-shadow:0 0 4px #fff}

    /* hábitos del mes */
    .intel-card .ic-habs *{box-sizing:border-box;min-width:0}
    .intel-card .hleg{display:flex;flex-wrap:wrap;gap:6px 14px;margin:-2px 2px 10px;font:500 11px var(--mono);color:var(--i-tt)}
    .intel-card .hleg span{display:inline-flex;align-items:center;gap:6px}
    .intel-card .sw-c{position:relative;display:inline-block;width:10px;height:10px;border-radius:2px}
    .intel-card .sw-c.d{background:var(--s);box-shadow:0 0 6px ${m('--s',.8)}}
    .intel-card .sw-c.p{background:linear-gradient(0deg,var(--s) 50%,${m('--s',.15)} 50%)}
    .intel-card .sw-c.r{background:repeating-linear-gradient(135deg,rgba(120,170,220,.45) 0 1.5px,transparent 1.5px 4px);box-shadow:inset 0 0 0 1px rgba(120,170,220,.3)}
    .intel-card .sw-c.x{background:rgba(120,170,220,.04);box-shadow:inset 0 0 0 1px rgba(120,170,220,.32)}
    .intel-card .sw-c.x::after{content:"";position:absolute;left:2.5px;right:2.5px;top:50%;height:1.5px;margin-top:-.75px;background:rgba(120,170,220,.6)}
    .intel-card .sw-c.t{box-shadow:inset 0 0 0 1.5px #fff,0 0 6px var(--s)}
    .intel-card .sw-c.f{background:rgba(120,170,220,.08)}
    .intel-card .sw-g{display:inline-block;width:16px;height:4px;border-radius:1px;background:${m('--s',.4)};box-shadow:0 0 4px ${m('--s',.3)}}
    .intel-card .hb{appearance:none;text-align:left;cursor:pointer;width:100%;font:inherit;color:inherit;position:relative}
    .intel-card .hb:hover{border-color:${m('--s',.42)}}
    .intel-card .hb:focus-visible{outline:2px solid var(--sh);outline-offset:2px}
    .intel-card .hb-n{font-weight:600;font-size:14px;color:var(--i-fg);display:flex;align-items:center;gap:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .intel-card .hb-n .em{font-size:15px;line-height:1}
    .intel-card .hb-x{font:500 11.5px var(--mono);color:var(--i-tt);white-space:nowrap}
    .intel-card .hb-x b{color:var(--i-ts);font-weight:600}
    .intel-card .hb-go{position:absolute;right:8px;bottom:6px;padding:3px 6px;border-radius:4px;background:#05080D;z-index:2;font:600 10.5px var(--mono);letter-spacing:.04em;color:var(--sh);opacity:0;transform:translateX(-4px);transition:opacity .2s,transform .2s;pointer-events:none;text-shadow:0 0 8px currentColor}
    @media (hover:hover){.intel-card .hb:hover .hb-go,.intel-card .hb:focus-visible .hb-go{opacity:.9;transform:none}}
    .intel-card .v2{display:grid;gap:8px}
    .intel-card .v2 .hb{display:grid;grid-template-columns:178px minmax(0,1fr) 86px 104px;gap:6px 16px;align-items:center;padding:11px 14px;border-color:var(--i-bd);background:rgba(4,9,15,.72);box-shadow:inset 0 1px 0 rgba(255,255,255,.035),0 10px 24px -16px rgba(0,0,0,.6)}
    #tab-finanzas .intel-card .v2 .hb{background:rgba(255,255,255,.018)}
    .intel-card .v2 .hb::before{top:10px;bottom:10px;left:0;right:auto;width:2px;height:auto;background:linear-gradient(180deg,transparent,var(--s),transparent);opacity:.55}
    .intel-card .v2 .hb-n{grid-column:1;grid-row:1}
    .intel-card .v2 .hb-x{grid-column:1;grid-row:2}
    .intel-card .v2 .lane{grid-column:2;grid-row:1/span 2}
    .intel-card .v2 .pc{grid-column:3;grid-row:1/span 2;text-align:right}
    .intel-card .v2 .dl{grid-column:4;grid-row:1/span 2;display:flex;flex-direction:column;align-items:flex-end;gap:5px}
    .intel-card .lane{--g:3px;position:relative;display:grid;gap:4px;padding:4px 0 2px;isolation:isolate}
    .intel-card .lane .nowl{position:absolute;z-index:-1;top:-2px;bottom:-3px;width:2px;margin-left:-1px;left:calc((100% - 30 * var(--g)) / 31 * (var(--day) - .5) + (var(--day) - 1) * var(--g));background:linear-gradient(180deg,transparent,${m('--s',.95)} 25%,${m('--s',.95)} 75%,transparent);box-shadow:0 0 8px var(--s);animation:icFade .3s .7s both,icPulse 1.6s 1.1s ease-in-out infinite}
    .intel-card .strip{position:relative;display:grid;grid-template-columns:repeat(var(--dim,31),minmax(0,1fr));gap:var(--g)}
    .intel-card .strip::after{content:"";position:absolute;top:0;bottom:0;left:0;width:var(--pw,32%);pointer-events:none;background:linear-gradient(90deg,transparent 70%,rgba(255,255,255,.24) 92%,transparent);background-size:300% 100%;animation:icShim 3.6s ease-in-out infinite;mix-blend-mode:screen;border-radius:3px}
    .intel-card .strip i{position:relative;height:22px;border-radius:2px;background:rgba(120,170,220,.07);animation:icLedIn .22s var(--d,0s) both}
    .intel-card .strip i.d{background:linear-gradient(180deg,color-mix(in srgb,var(--s) 62%,#fff),var(--s) 46%,color-mix(in srgb,var(--s) 66%,#000));box-shadow:0 0 7px ${m('--s',.75)},0 0 1px ${m('--s',.9)}}
    .intel-card .strip i.p{background:linear-gradient(0deg,var(--s) 50%,${m('--s',.14)} 50%);box-shadow:0 0 5px ${m('--s',.45)}}
    .intel-card .strip i.r{background:repeating-linear-gradient(135deg,rgba(120,170,220,.42) 0 1.5px,transparent 1.5px 4px);box-shadow:inset 0 0 0 1px rgba(120,170,220,.25)}
    .intel-card .strip i.x{background:rgba(120,170,220,.04);box-shadow:inset 0 0 0 1px rgba(120,170,220,.26)}
    .intel-card .strip i.x::after{content:"";position:absolute;left:28%;right:28%;top:50%;height:1.5px;margin-top:-.75px;background:rgba(120,170,220,.5)}
    .intel-card .strip i.t{box-shadow:inset 0 0 0 1.5px #fff,0 0 9px var(--s);animation:icLedIn .22s var(--d,0s) both,icPulse 1.6s 1s ease-in-out infinite}
    .intel-card .strip i.f{background:rgba(120,170,220,.05)}
    .intel-card .ghost{display:grid;grid-template-columns:repeat(var(--dim,31),minmax(0,1fr));gap:var(--g);align-items:center;height:11px}
    .intel-card .ghost i{height:5px;border-radius:1px;animation:icLedIn .22s var(--d,0s) both}
    .intel-card .ghost i.d{background:${m('--s',.4)};box-shadow:0 0 4px ${m('--s',.28)}}
    .intel-card .ghost i.p{background:linear-gradient(90deg,${m('--s',.4)} 50%,${m('--s',.1)} 50%)}
    .intel-card .ghost i.r{background:repeating-linear-gradient(135deg,rgba(120,170,220,.3) 0 1px,transparent 1px 3px)}
    .intel-card .ghost i.x{box-shadow:inset 0 0 0 1px rgba(120,170,220,.2)}
    .intel-card .ghost em{grid-column:var(--gc) / -1;padding-left:6px;font:500 9.5px/11px var(--mono);font-style:normal;color:var(--i-tt);white-space:nowrap;overflow:hidden;animation:icFade .4s 1.1s both}
    .intel-card .ghost em b{color:var(--i-ts);font-weight:600}
    .intel-card .pc b{font:700 22px var(--mono);color:var(--i-fg);text-shadow:0 0 14px ${m('--s',.22)}}
    .intel-card .pc b small{font-size:12px;color:var(--i-ts)}
    .intel-card .bul{position:relative;height:5px;margin-top:6px;border-radius:3px;background:rgba(120,170,220,.12)}
    .intel-card .bul .pv{position:absolute;inset:0 auto 0 0;border-radius:3px;background:${m('--s',.3)};transform-origin:left;animation:icGrowX .8s .1s cubic-bezier(.2,.8,.2,1) both}
    .intel-card .bul u{position:absolute;inset:0 auto 0 0;border-radius:3px;background:linear-gradient(90deg,${m('--s',.55)},var(--s));box-shadow:0 0 7px ${m('--s',.8)};transform-origin:left;animation:icGrowX 1s .35s cubic-bezier(.2,.8,.2,1) both}
    .intel-card .bul s{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:rgba(255,255,255,.8);box-shadow:0 0 4px rgba(255,255,255,.6);border-radius:1px}
    .intel-card .dl .vs{font:500 11px var(--mono);color:var(--i-t2);white-space:nowrap}
    @media (max-width:760px){
      .intel-card .v2 .hb{grid-template-columns:minmax(0,1fr) auto;gap:6px 10px}
      .intel-card .v2 .pc{grid-column:2;grid-row:1/span 2;display:flex;flex-direction:column;align-items:flex-end}
      .intel-card .v2 .pc .bul{width:72px}
      .intel-card .v2 .lane{--g:2px;grid-column:1/-1;grid-row:3}
      .intel-card .v2 .strip i{height:18px}
      .intel-card .v2 .dl{grid-column:1/-1;grid-row:4;flex-direction:row;justify-content:space-between;align-items:center}
    }
    .intel-card .how{margin-top:12px;border:1px solid var(--i-bd);border-radius:10px;background:rgba(4,9,15,.72)}
    #tab-finanzas .intel-card .how{border-radius:4px;background:rgba(255,255,255,.014)}
    .intel-card .how summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:10px 14px;font:600 12px var(--mono);letter-spacing:.02em;color:var(--i-ts)}
    .intel-card .how summary::before{content:"ⓘ";color:var(--s)}
    .intel-card .how summary::-webkit-details-marker{display:none}
    .intel-card .how summary::after{content:"+";margin-left:auto;font-size:15px;color:var(--i-ts);transition:transform .2s}
    .intel-card .how[open] summary::after{transform:rotate(45deg)}
    .intel-card .how .hw{padding:0 14px 12px;color:var(--i-ts);font-size:13px;display:grid;gap:7px}
    .intel-card .how .hw p{margin:0}
    .intel-card .how .hw b{color:var(--i-fg);font-weight:600}
    .intel-card .how .ex{font:500 12px var(--mono);color:var(--i-fg);background:rgba(255,255,255,.025);border-left:2px solid var(--s);padding:6px 10px;border-radius:0 6px 6px 0}

    @keyframes icEdge{from{transform:translateX(-110%)}to{transform:translateX(420%)}}
    @keyframes icFlick{0%,100%{opacity:.42}46%{opacity:.42}48%{opacity:.15}50%{opacity:.5}83%{opacity:.34}}
    @keyframes icTop{0%,100%{opacity:.7}50%{opacity:.35}}
    @keyframes icSweepY{from{transform:translateY(-110%)}to{transform:translateY(420%)}}
    @keyframes icLedIn{from{opacity:0;transform:scale(.6)}}
    @keyframes icPulse{50%{opacity:.45}}
    @keyframes icGrowX{from{transform:scaleX(0)}}
    @keyframes icFade{from{opacity:0}}
    @keyframes icShim{0%{background-position:100% 0}100%{background-position:-50% 0}}
    @keyframes icGrowY{from{transform:scaleY(0)}}
    @keyframes icDash{from{stroke-dashoffset:var(--len,200)}}
    @keyframes icSpin{to{transform:rotate(360deg)}}
    @keyframes icPing{0%{transform:scale(.6);opacity:.9}100%{transform:scale(2.3);opacity:0}}
    @media (prefers-reduced-motion:reduce){
      .intel-card .ic-edge::after,.intel-card::after,.intel-card .ic-clock *,.intel-card .ic-habs *,.intel-card .ic-habs *::before,.intel-card .ic-habs *::after,.intel-card .ic-hoy *,.intel-card .ic-hoy *::before,.intel-card .ic-hoy *::after{animation:none!important;transition:none!important}
    }`;
  document.head.appendChild(style);

  const SECTIONS = ['vida','finanzas','salud','conocimiento','ia'];
  const SEC_LABEL = { vida:'Vida', finanzas:'Finanzas', salud:'Salud', conocimiento:'Conocimiento', ia:'IA' };
  const _today = () => (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0,10);
  const _ls = d => (typeof localStr === 'function') ? localStr(d) : d.toISOString().slice(0,10);
  const _money = () => (typeof fmtMoney === 'function');
  // ── Actividad de una sección (hábitos; vida suma metas del día) ──
  // ¿El hábito ya existía ese día? (habitInicio, habitos.js: alta del id o primer registro). Sin inicio, hoy cuenta (existe y falta marcarlo); un día pasado no (ALTA-1).
  function _habEnabled(h, ds){ const ini = habitInicio(h); return ini == null ? ds >= _today() : ds >= ini; }
  function habCount(sec, ds){
    const hs = (S.habitTrackers && S.habitTrackers[sec]) || []; let done = 0, tot = 0;
    hs.forEach(h => { if (!_habEnabled(h, ds)) return; const v = (h.days||{})[ds]; if (v==='rest') return; tot++; if (v==='done' || v==='partial') done++; });
    return { done, tot };
  }
  function taskStats(sec){
    try { if (window.PROY_VOICE && PROY_VOICE.statsFor) return PROY_VOICE.statsFor(sec); } catch(e) {}
    return { pending:0, overdue:0 };
  }

  // ── Objetivos MENSUALES de la sección ──
  function _monthGoals(sec){
    const arr = ((S.monthlyGoals || {})[sec] || {})[_today().slice(0,7)];   // lectura directa: getMonthlyGoals crea la sección vacía en S si falta (y acá no se escribe)
    return Array.isArray(arr) ? arr : [];
  }
  // Estado de una meta del mes: 'done' (tildada) | 'ok' (en camino) | 'late' (atrasada) | 'none' (sin medir).
  // Reusa qobjLinkProgress (la misma cuenta que pinta la barra de la meta). Tolerancia de 10 pts contra el % del mes.
  // Una meta creada a mitad de mes (g.creado) se mide desde ese día: qobjLinkProgress ya cuenta desde el alta y el ritmo esperado también (ALTA-1).
  const _altaMeta = g => (typeof _qobjAltaDe === 'function' ? _qobjAltaDe(g) : null);
  function _elapsedDe(g, mk, elapsed){
    const alta = _altaMeta(g), dim = _dim(mk), d = +_today().slice(8,10);
    if (!alta || alta.slice(0,7) !== mk || +alta.slice(8,10) <= 1) return elapsed;
    const a = +alta.slice(8,10);
    return Math.min(100, Math.max(0, (d - a + 1) / (dim - a + 1) * 100));
  }
  function _goalState(g, mk, elapsed){
    if (g.done) return 'done';
    if (!g.link || typeof qobjLinkProgress !== 'function') return 'none';
    let p = null; try { p = qobjLinkProgress(mk, g.link, g.text, _altaMeta(g)); } catch(e) {}
    if (!p) return 'none';
    elapsed = _elapsedDe(g, mk, elapsed);
    if (p.kind === 'pct') return p.meta && !p.sinDias ? (p.ok ? 'ok' : 'late') : 'none';   // tasa con meta: ok si val >= meta
    if (p.exceeded != null) return (!p.exceeded && p.pct <= elapsed + 10) ? 'ok' : 'late';   // tope (gasto/gasto_total/presupuesto): no pasarse ni ir más rápido que el mes
    return p.pct >= elapsed - 10 ? 'ok' : 'late';   // acumulado (ingreso/cuenta/patrimonio/superávit/gym/estudio/materias)
  }
  function _monthPace(sec){
    try {
      const goals = _monthGoals(sec); if (!goals.length) return null;
      const mk = _today().slice(0,7);
      const now = new Date(_today()+'T00:00:00');
      const dim = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
      const elapsed = Math.min(100, now.getDate()/dim*100);
      const c = { done:0, ok:0, late:0, none:0 };
      goals.forEach(g => { c[_goalState(g, mk, elapsed)]++; });
      return { done: c.done, total: goals.length, pct: c.done/goals.length*100, elapsed, ok: c.ok, late: c.late, none: c.none };
    } catch(e) { return null; }
  }
  function _monthObjInsight(sec, out){
    const mp = _monthPace(sec); if (!mp) return;
    const parts = [];
    if (mp.ok) parts.push(`${mp.ok} en camino`);
    if (mp.late) parts.push(`${mp.late} atrasada${mp.late!==1?'s':''}`);
    if (mp.none) parts.push(`${mp.none} sin medir`);
    const medibles = mp.done + mp.ok + mp.late;
    let word = '', lvl = 'info';
    if (mp.late) { word = ' — <b>atrasado</b>'; lvl = (mp.late === medibles - mp.done && mp.elapsed >= 50) ? 'bad' : 'warn'; }
    else if (mp.done === mp.total) { word = ' — <b>cumplido</b>'; lvl = 'ok'; }
    else if (medibles) { word = ' — <b>en camino</b>'; lvl = 'ok'; }
    out.push({lvl, ic:'◎', html:`Objetivos del mes: <b>${mp.done}/${mp.total}</b> cumplidos${parts.length?' · '+parts.join(' · '):''}, con ${Math.round(mp.elapsed)}% del mes transcurrido${word}.`});
  }
  function _habitInsight(sec, out){
    const today = _today(), { done, tot } = habCount(sec, today); if (!tot) return;
    const pend = tot - done;
    if (pend === 0) out.push({lvl:'ok', ic:'✓', html:`Todos los hábitos de ${SEC_LABEL[sec]} de hoy registrados.`});
    else out.push({lvl: pend>tot/2 ? 'warn':'info', ic:'◷', html:`Te faltan <b>${pend}</b> de ${tot} hábitos de ${SEC_LABEL[sec]} hoy.`});
  }
  function _taskInsight(sec, out){
    const s = taskStats(sec);
    if (s.overdue > 0) out.push({lvl:'bad', ic:'!', html:`<b>${s.overdue}</b> tareas vencidas · ${s.pending} pendientes en ${SEC_LABEL[sec]}.`});
    else if (s.pending > 0) out.push({lvl:'info', ic:'▤', html:`<b>${s.pending}</b> tareas pendientes en ${SEC_LABEL[sec]}.`});
  }

  // ── Finanzas ──
  function _spendAnomaly(){
    try {
      const bm = {};
      (S.transactions||[]).forEach(t => { if (t.type!=='expense' || !_esPeso(t)) return; const m = (t.date||'').slice(0,7); if (m) bm[m] = (bm[m]||0)+(+t.amount||0); });
      if (window.CMReintegros) Object.keys(bm).forEach(m => { bm[m] -= CMReintegros.restarMes(S, m); });   // gasto neto de reintegros
      const ms = Object.keys(bm).sort(); const cur = bm[_today().slice(0,7)]; if (cur == null) return null;
      const prev = ms.filter(m => m < _today().slice(0,7)).slice(-3); if (!prev.length) return null;
      const avg = prev.reduce((s,m)=>s+bm[m],0)/prev.length; if (avg <= 0) return null;
      return { cur, avg, diff: (cur-avg)/avg*100 };
    } catch(e) { return null; }
  }
  // Solo pesos, como el resto de Finanzas (dfMonthFlow / presupuesto): un movimiento en otra moneda no se suma como si fueran pesos. Sin moneda = pesos.
  const _esPeso = t => !t.currency || t.currency === 'ARS';
  function _monthlyFin(mk, maxDay){
    let inc = 0, exp = 0;
    (S.transactions||[]).forEach(t => { if (!_inMonthUpToDay(t.date||'', mk, maxDay) || !_esPeso(t)) return; const a = +t.amount||0; if (t.refundOf) return; if (t.type==='expense') exp+=a; else if (t.type==='income') inc+=a; });
    if (window.CMReintegros) exp -= CMReintegros.partes(S).filter(p => (S.transactions||[]).some(t => t && t.id === p.txnId) && _inMonthUpToDay(p.date, mk, maxDay)).reduce((s,p) => s + p.cents, 0) / 100;   // gasto neto de reintegros
    return { inc, exp, bal: inc-exp };
  }
  // Balance del mes para la tarjeta Tendencias de Finanzas: lo que va del mes (hasta hoy) con la misma cuenta de siempre (_monthlyFin),
  // la comparación con el mes anterior HASTA ESE MISMO DÍA (no contra un mes entero) y la serie día por día del mes en curso.
  function monthBalanceTrend(){
    try {
      const hoy = _today(), mk = hoy.slice(0,7), dayN = +hoy.slice(8,10);
      const serie = []; for (let d = 1; d <= dayN; d++) serie.push({ d: mk + '-' + String(d).padStart(2,'0'), bal: _monthlyFin(mk, d).bal });
      return { mk, dayN, cur: _monthlyFin(mk, dayN), prev: _monthlyFin(_prevMonth(mk), dayN), serie };
    } catch(e) { return null; }
  }
  function _prevMonth(mk){ const [y,m] = mk.split('-').map(Number); const d = new Date(y, m-2, 1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); }
  function _inMonthUpToDay(ds, mk, maxDay){ // maxDay: nulo = mes completo; si no, solo días <= maxDay (comparación fecha con fecha)
    if (ds.slice(0,7) !== mk) return false;
    return maxDay == null || (+ds.slice(8,10)) <= maxDay;
  }
  // ── Salud (bienestar / sueño) ──
  function _avgEnergy(){
    try {
      const today = new Date(_today()+'T00:00:00'); let sum = 0, n = 0;
      for (let i=0;i<7;i++){ const d=new Date(today); d.setDate(d.getDate()-i); const w=S.sleepLog && S.sleepLog[_ls(d)] && S.sleepLog[_ls(d)].wellness; if (w && w.energy){ sum+=w.energy; n++; } }
      return n ? { avg: sum/n, n } : null;
    } catch(e) { return null; }
  }
  function _lastSleep(){
    try {
      const today = new Date(_today()+'T00:00:00');
      for (let i=0;i<3;i++){ const d=new Date(today); d.setDate(d.getDate()-i); const e=S.sleepLog && S.sleepLog[_ls(d)]; if (e && e.hours) return { h: e.hours, ago: i }; }
    } catch(e) {}
    return null;
  }

  function insights(sec){
    const out = [], today = _today();
    _monthObjInsight(sec, out);
    if (sec === 'vida') {
      try { const g=((S.goals&&S.goals[today])||[]).filter(CMDeadlines.tareaCuenta); if (g.length){   // en proceso: ni hecha ni no hecha
        const d=g.filter(x=>x.done).length; out.push({lvl:d===g.length?'ok':'info', ic:'▮', html:`Metas de hoy: <b>${d}/${g.length}</b> completadas.`}); } } catch(e) {}
      const st = (S.streak && S.streak.count) || 0;
      if (st > 0) out.push({lvl: st>=7?'ok':'info', ic:'🔥', html:`Racha de <b>${st}</b> día${st!==1?'s':''} cumpliendo metas.`});
    } else if (sec === 'finanzas') {
      const sa = _spendAnomaly();
      if (sa && _money()) {
        if (sa.diff >= 20) out.push({lvl:'warn', ic:'⚠', html:`Gasto del mes <b>${Math.round(sa.diff)}% sobre</b> tu promedio (${fmtMoney(Math.round(sa.cur),'ARS')} vs ${fmtMoney(Math.round(sa.avg),'ARS')}).`});
        else if (sa.diff <= -15) out.push({lvl:'ok', ic:'✓', html:`Gasto del mes <b>${Math.round(-sa.diff)}% bajo</b> tu promedio. Bien controlado.`});
      }
    } else if (sec === 'salud') {
      const ae = _avgEnergy();
      if (ae) out.push({lvl: ae.avg>=3.5?'ok':ae.avg<=2?'warn':'info', ic:'⚡', html:`Energía promedio <b>${ae.avg.toFixed(1)}/5</b> (últimos ${ae.n}d).`});
      const sl = _lastSleep();
      if (sl) out.push({lvl: sl.h>=7?'ok':sl.h<6?'warn':'info', ic:'☾', html:`${sl.ago===0?'Anoche':'Última noche'} dormiste <b>${sl.h}h</b>.`});
    }
    _habitInsight(sec, out);
    _taskInsight(sec, out);
    if (!out.length) out.push({lvl:'info', ic:'◇', html:`Cargá datos de ${SEC_LABEL[sec]} para empezar a recibir análisis.`});
    return out;
  }

  // Recordatorios con fecha-hora de HOY, de todas las secciones, ordenados por hora.
  function _agendaLine() {
    try {
      const rem = S.reminders;
      if (!rem || typeof rem !== 'object') return '';
      const today = _today();
      const items = [];
      SECTIONS.forEach(sec => {
        const arr = rem[sec];
        if (!Array.isArray(arr)) return;
        arr.forEach(r => {
          if (r && typeof r.datetime === 'string' && r.datetime.slice(0,10) === today) items.push(r);
        });
      });
      if (!items.length) return '';
      items.sort((a,b) => a.datetime.slice(11,16).localeCompare(b.datetime.slice(11,16)));
      const parts = items.slice(0,5).map(r => `${r.title} a las ${r.datetime.slice(11,16)}`);
      return `Agenda de hoy: ${parts.join(', ')}.`;
    } catch(e) { return ''; }
  }

  function briefing(){
    const seen = new Set(), lines = [];
    ['vida','finanzas','salud'].forEach(sec => {
      const i = insights(sec)[0];
      if (i){ const t = i.html.replace(/<[^>]+>/g,''); if (!seen.has(t)){ seen.add(t); lines.push(t); } }
    });
    const out = lines.slice(0,3).join(' ');
    const al = _agendaLine();
    return al ? (out ? out + ' ' + al : al) : out;
  }

  // ── Marco: reloj del mes + «Hábitos del mes» (parte 1 de las tarjetas Análisis) ──
  const MES_CORTO = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const MES_LARGO = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const _nf1 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  const _f1 = v => _nf1.format(v);
  const _esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const _dim = mk => new Date(+mk.slice(0,4), +mk.slice(5,7), 0).getDate();
  const _mesIdx = mk => +mk.slice(5,7) - 1;
  const _reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(e) { return false; } };

  // Estado de un día para la tira: d hecho · p medio · r descanso · x sin hacer
  function _dayCls(v){ return (v === 'done' || v === 'studied') ? 'd' : v === 'partial' ? 'p' : v === 'rest' ? 'r' : 'x'; }
  // Un día está habilitado desde que el hábito se CREÓ: el inicio (alta leída del id o primer registro, el más temprano) lo calcula habitInicio (habitos.js), compartido con Hábitos, Objetivos y Reportes.
  // Lo anterior se trata como descanso (ALTA-1): no cuenta en el % y en la tira se pinta como descanso. Sin alta ni registros no hay días habilitados: no hay % ni «mes pasado» que mostrar (nunca un 0% inventado).
  const _inicio = h => habitInicio(h);
  const _antesDeEmpezar = (ini, ds) => ini == null || ds < ini;
  // Misma regla que _habitLinkProgress (objetivos.js) sobre los primeros `maxDay` días de un mes: medio = 0,5 · descanso no cuenta · sin registro e incumplido cuentan como no hecho ·
  // hoy sin registro no cuenta. Se agrega: solo desde que el hábito empezó (en hábitos más viejos que el mes da lo mismo que _habitLinkProgress; en uno nuevo, no cuenta lo anterior a existir).
  function _rate(habit, mk, maxDay){
    const days = habit.days || {}, ini = _inicio(habit), hoy = _today(); let done = 0, total = 0;
    for (let d = 1; d <= Math.min(maxDay, _dim(mk)); d++){
      const ds = mk + '-' + String(d).padStart(2,'0'), v = days[ds];
      if (_antesDeEmpezar(ini, ds) || (ds === hoy && !v)) continue;
      if (v === 'done' || v === 'studied') { done++; total++; } else if (v === 'partial') { done += .5; total++; } else if (v !== 'rest') total++;
    }
    return { done, total, pct: total ? Math.round(done / total * 100) : null };
  }
  function _ptsChip(cur, prv){
    if (cur == null || prv == null) return '<span class="chip flat">sin datos</span>';
    const d = cur - prv;
    if (d === 0) return '<span class="chip flat">= 0 pts</span>';
    return `<span class="chip ${d > 0 ? 'good' : 'bad'}">${d > 0 ? '▲' : '▼'} ${d > 0 ? '+' : '−'}${Math.abs(d)} pts</span>`;
  }
  const _avg = a => { const v = a.filter(x => x != null); return v.length ? Math.round(v.reduce((s,x) => s + x, 0) / v.length) : null; };

  function _clockHtml(){
    const hoy = _today(), mk = hoy.slice(0,7), day = +hoy.slice(8,10), dim = _dim(mk);
    const leds = Array.from({ length: dim }, (_, j) => `<i class="${j < day - 1 ? 'p' : j === day - 1 ? 't' : ''}" style="animation-delay:${(j*.02).toFixed(2)}s"></i>`).join('');
    return `<div class="mled" style="--dim:${dim}" aria-hidden="true">${leds}</div><small>Día <b>${day}</b> de ${dim} · <b>${Math.round(day / dim * 100)}%</b> del mes</small>`;
  }
  // El título (.card-title) es del marco de la app; el reloj y el barrido de luz se agregan ahí. workspace.js puede envolver el contenido del título: se busca donde esté.
  function _paintHeader(sec){
    const body = document.getElementById('intel-body-' + sec), card = body && body.closest('.intel-card'), title = card && card.querySelector(':scope > .card-title');
    if (!title) return;
    if (!title.querySelector('.ic-edge')) { const e = document.createElement('i'); e.className = 'ic-edge'; e.setAttribute('aria-hidden', 'true'); title.appendChild(e); }
    let clk = title.querySelector('.ic-clock');
    if (!clk) {
      clk = document.createElement('div'); clk.className = 'ic-clock';
      const host = title.querySelector(':scope > div:not(.ic-clock)') || title;   // el envoltorio de workspace.js, si ya existe
      host.appendChild(clk);
    }
    const h = _clockHtml();
    if (clk.dataset.sig !== h) { clk.innerHTML = h; clk.dataset.sig = h; }
  }

  // ── Hábitos del mes: tira LED del mes + fila fina de los mismos días del mes pasado + % + chip en puntos ──
  function _habitTile(sec, h, i, ctx){
    const { mk, pmk, day, dim, pdim, hoy } = ctx;
    const days = h.days || {};
    const c = _rate(h, mk, day), p = _rate(h, pmk, day), ini = _inicio(h);
    const cells = Array.from({ length: dim }, (_, j) => {
      const ds = mk + '-' + String(j + 1).padStart(2,'0');
      if (j >= day) return `<i class="f" style="--d:${(.1 + j*.018).toFixed(3)}s"></i>`;
      const v = days[ds];
      if (j !== day - 1 && _antesDeEmpezar(ini, ds)) return `<i class="r" title="${j + 1} ${MES_CORTO[_mesIdx(mk)]} · descanso (antes de empezar)" style="--d:${(.1 + j*.03).toFixed(3)}s"></i>`;
      const cls = j === day - 1 ? (v ? _dayCls(v) : 'f') + ' t' : _dayCls(v);
      const lab = !v ? 'sin marcar' : _dayCls(v) === 'd' ? 'hecho' : _dayCls(v) === 'p' ? 'medio' : _dayCls(v) === 'r' ? 'descanso' : 'sin hacer';
      return `<i class="${cls}" title="${j + 1} ${MES_CORTO[_mesIdx(mk)]} · ${lab}" style="--d:${(.1 + j*.03).toFixed(3)}s"></i>`;
    }).join('');
    const nGhost = Math.min(day, pdim);
    const ghost = Array.from({ length: nGhost }, (_, j) => {
      const dp = pmk + '-' + String(j + 1).padStart(2,'0'), v = days[dp];
      if (_antesDeEmpezar(ini, dp)) return `<i class="r" title="${j + 1} ${MES_CORTO[_mesIdx(pmk)]} · descanso (antes de empezar)" style="--d:${(.55 + j*.03).toFixed(3)}s"></i>`;   // antes de que existiera el hábito: descanso, no un «sin hacer»
      return `<i class="${_dayCls(v)}" title="${j + 1} ${MES_CORTO[_mesIdx(pmk)]}" style="--d:${(.55 + j*.03).toFixed(3)}s"></i>`;
    }).join('') + `<em style="--gc:${day + 1}">◂ <b>1–${nGhost} ${MES_CORTO[_mesIdx(pmk)]}</b> · ${p.pct == null ? 'sin datos' : p.pct + '%'}</em>`;
    const pcTxt = c.pct == null ? '—' : `<span class="cu" data-to="${c.pct}">${c.pct}</span><small>%</small>`;
    const bul = c.pct == null ? '' : `<div class="bul"><i class="pv" style="width:${p.pct == null ? 0 : p.pct}%"></i><u style="width:${c.pct}%"></u>${p.pct == null ? '' : `<s style="left:${p.pct}%" title="mes pasado"></s>`}</div>`;
    const nom = (h.name || 'Hábito');
    return `<button class="tile hb" type="button" data-sec="${sec}" data-hid="${_esc(h.id)}" style="--sd:${(-i * 1.1).toFixed(1)}s" aria-label="${_esc(nom)}: ${c.pct == null ? 'sin datos todavía' : c.pct + '% del mes'}, mes pasado ${p.pct == null ? 'sin datos' : p.pct + '%'}. Abrir su calendario"><span class="hb-go" aria-hidden="true">Ver calendario ›</span>
      <div class="hb-n"><span class="em">${_esc(h.emoji || '📌')}</span>${_esc(nom)}</div>
      <div class="hb-x"><b>${_f1(c.done)}×</b> · antes ${p.pct == null ? '—' : _f1(p.done) + '×'}</div>
      <div class="lane" style="--day:${day};--dim:${dim}" aria-hidden="true"><span class="nowl"></span><div class="strip" style="--pw:${(day / dim * 100).toFixed(1)}%">${cells}</div><div class="ghost" style="--dim:${dim}">${ghost}</div></div>
      <div class="pc"><b>${pcTxt}</b>${bul}</div>
      <div class="dl">${_ptsChip(c.pct, p.pct)}<span class="vs">mes pasado ${p.pct == null ? '—' : p.pct + '%'}</span></div>
    </button>`;
  }
  function habitsBlock(sec){
    const habits = (S.habitTrackers && !Array.isArray(S.habitTrackers) ? S.habitTrackers[sec] : (sec === 'vida' ? S.habitTrackers : null)) || [];
    if (!habits.length) return '';
    const hoy = _today(), mk = hoy.slice(0,7), pmk = _prevMonth(mk), day = +hoy.slice(8,10);
    const ctx = { mk, pmk, day, dim: _dim(mk), pdim: _dim(pmk), hoy };
    const stats = habits.map(h => ({ c: _rate(h, mk, day), p: _rate(h, pmk, day) }));
    const avgC = _avg(stats.map(s => s.c.pct)), avgP = _avg(stats.map(s => s.p.pct));
    const pn = MES_CORTO[_mesIdx(pmk)], pl = MES_LARGO[_mesIdx(pmk)], nGhost = Math.min(day, ctx.pdim);
    const leg = `<span><i class="sw-c d"></i>hecho</span><span><i class="sw-c p"></i>medio</span><span><i class="sw-c r"></i>descanso</span><span><i class="sw-c x"></i>sin hacer</span><span><i class="sw-c t"></i>hoy</span><span><i class="sw-c f"></i>por venir</span><span><i class="sw-g"></i>fila fina = 1–${nGhost} ${pn}</span>`;
    let ex = '';
    if (day >= 5) { const base = day - 2, hecho = Math.round(base * .75); ex = `<p class="ex">Ejemplo: hoy es ${day}. Con 1 día de descanso y hoy todavía sin marcar, la base es ${base} días. Si lo hiciste ${hecho}, vas ${Math.round(hecho / base * 100)}%.</p>`; }
    return `<div class="blk ic-habs"><div class="bh"><h3>Hábitos del mes</h3><small>% de los días · vs mismos días de ${pn}</small>
        <div class="bh-r">Promedio <b class="num">${avgC == null ? '—' : avgC + '%'}</b> ${_ptsChip(avgC, avgP)}</div></div>
      <div class="hleg">${leg}</div>
      <div class="v2">${habits.map((h, i) => _habitTile(sec, h, i, ctx)).join('')}</div>
      <details class="how"><summary>Cómo se calcula</summary><div class="hw">
        <p><b>% del mes:</b> días que hiciste el hábito sobre los días que tocaba hacerlo, del 1 a hoy. Medio hecho cuenta como medio día. Los días de descanso no cuentan. Hoy entra recién cuando lo marcás.</p>
        ${ex}
        <p><b>Contra el mes pasado:</b> la misma cuenta para el 1 al ${nGhost} de ${pl} (la fila fina debajo de cada tira). La diferencia va en puntos: 75% contra 50% es <b>+25 pts</b> (no «50% más»). Un hábito cuenta desde el día que lo creaste (en los más viejos, desde su primer registro): si todavía no existía ese mes, queda «sin datos» y no entra en el promedio.</p>
        <p><b>Las veces (7,5×):</b> la suma de días hechos, con medio = 0,5. Quedan como dato chico.</p>
      </div></details>
    </div>`;
  }

  // Tocar un hábito → su calendario del mes actual, con ESE hábito abierto, y baja hasta la tarjeta. Solo estado de pantalla: no escribe en S.
  function _abrirCalendario(sec, id){
    try {
      const hoy = _today();
      if (typeof habitCalState !== 'undefined' && habitCalState[sec]) { habitCalState[sec].year = +hoy.slice(0,4); habitCalState[sec].month = +hoy.slice(5,7) - 1; }
      if (typeof _habitView !== 'undefined') _habitView[sec] = 'month';
      if (typeof setHabit === 'function') setHabit(sec, id);
      const cfg = typeof HABIT_CFG !== 'undefined' && HABIT_CFG[sec], wrap = document.getElementById(cfg ? cfg.wrap : sec + '-habits-wrap');
      if (wrap) wrap.scrollIntoView({ behavior: _reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    } catch(e) {}
  }

  // Cuenta animada de los números (solo cuando la tarjeta se ve; el texto ya trae el valor final, así que sin IntersectionObserver o con movimiento reducido queda igual).
  // Cada número recuerda el último valor que mostró: la 1.ª vez cuenta desde 0; repintar con el MISMO valor no anima; si cambió, cuenta desde el anterior hasta el nuevo
  // (y lo primero que se pinta es el valor anterior, no el final: sin el parpadeo final → 0 → final).
  const _CU = { int: v => _nf0.format(Math.round(v)), dec1: v => _f1(Math.round(v * 10) / 10), pesos: v => _pesos(v), hm: v => _hmMain(v) };
  function _countUp(root){
    if (root._icIo) { root._icIo.disconnect(); root._icIo = null; }
    const visto = root._icVisto || (root._icVisto = new Map()), animar = !_reducedMotion() && typeof IntersectionObserver === 'function', jobs = [];
    root.querySelectorAll('.cu[data-to]').forEach(el => {
      const dueno = el.closest('[data-hid],[data-k]'), key = (dueno ? (dueno.dataset.hid ? 'h' + dueno.dataset.hid : 't' + dueno.dataset.k) : '') + '|' + (el.dataset.fmt || 'int');
      const to = +el.dataset.to, conPrevio = visto.has(key), from = conPrevio ? visto.get(key) : 0;
      visto.set(key, to);
      if (!animar || from === to) return;
      const fmt = _CU[el.dataset.fmt] || _CU.int, post = el.dataset.post || '';
      jobs.push({ el, to, from, fmt, post, fin: el.textContent });
      if (conPrevio) el.textContent = fmt(from) + post;
    });
    if (!jobs.length) return;
    const run = () => {
      const T = 900, t0 = performance.now();
      const tick = now => {
        const k = Math.max(0, Math.min(1, (now - t0) / T)), e = 1 - Math.pow(1 - k, 3);   // el 1.er cuadro puede traer una marca de tiempo apenas anterior a t0: sin el piso saldría «-0»
        jobs.forEach(j => { j.el.textContent = k >= 1 ? j.fin : j.fmt(j.from + (j.to - j.from) * e) + j.post; });
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); run(); } });
    root._icIo = io; io.observe(root);
  }

  // ── «Hoy»: los tiles de la maqueta (parte 2 de las tarjetas Análisis). Todo sale de datos y funciones que la app ya tiene; solo lectura, nada escribe en S.
  // Un tile sin dato no se dibuja (nunca un cero inventado). Cada _t… devuelve null si no hay con qué armarlo.
  const DIA_LETRA = ['D','L','M','M','J','V','S'], DIA_CORTO = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
  const _nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const _pesos = n => '$ ' + _nf0.format(Math.round(n));
  const _pesosCorto = n => n >= 1e6 ? '$ ' + _f1(n / 1e6) + ' M' : '$ ' + _nf0.format(Math.round(n / 1000)) + ' mil';
  const _sumar = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return _ls(d); };
  const _hmMain = min => { const t = Math.round(min), h = Math.floor(t / 60), mm = t % 60; return h ? (mm ? `${h} h ${String(mm).padStart(2,'0')} min` : `${h} h`) : `${mm} min`; };
  const _hmSub = min => { const t = Math.round(min), h = Math.floor(t / 60), mm = t % 60; return h ? (mm ? `${h} h ${String(mm).padStart(2,'0')}` : `${h} h`) : `${mm} min`; };
  const _plural = (n, uno, varios) => n === 1 ? uno : varios;
  const _num = (txt, to, fmt, post) => ({ txt, to, fmt: fmt || 'int', post: post || '' });   // número principal; `to` = valor al que cuenta la animación
  const HAB_IC = { vida:'🌱', finanzas:'📒', salud:'❤️', conocimiento:'📚', ia:'🤖' };
  const _diaCumplido = ds => { const g = S.goals && S.goals[ds], c = Array.isArray(g) ? g.filter(CMDeadlines.tareaCuenta) : []; return c.length > 0 && c.every(x => x && x.done); };   // en proceso: fuera (un día solo con en proceso no cumple)

  // Objetivos del mes: ritmo contra el avance del mes (el mismo % que el reloj de la cabecera)
  function _tObj(sec){
    const mp = _monthPace(sec); if (!mp) return null;
    const mk = _today().slice(0,7), rows = [];
    _monthGoals(sec).forEach(g => {
      let pct = null, marca = _elapsedDe(g, mk, mp.elapsed), meta = false;
      if (g.done) pct = 100;
      else if (g.link && typeof qobjLinkProgress === 'function') {
        let p = null; try { p = qobjLinkProgress(mk, g.link, g.text, _altaMeta(g)); } catch(e) {}
        if (p && isFinite(p.pct)) { pct = p.pct; if (p.kind === 'pct' && p.meta) { marca = p.meta; meta = true; } }   // los de % de días se miden contra su meta, no contra el mes
      }
      if (pct == null) return;   // sin medir: no se inventa una barra
      rows.push({ n: g.text, pct, marca, meta, lag: _goalState(g, mk, mp.elapsed) === 'late' });
    });
    const partes = [];
    if (mp.ok) partes.push(`<b>${mp.ok}</b> en camino`);
    if (mp.late) partes.push(`<b>${mp.late}</b> ${_plural(mp.late, 'atrasada', 'atrasadas')}`);
    if (mp.none) partes.push(`<b>${mp.none}</b> sin medir`);
    const chip = mp.late ? ['warn', '! Atrasado'] : mp.done === mp.total ? ['okk', '✓ Cumplido'] : mp.ok ? ['okk', '✓ En camino'] : null;
    const vis = rows.length ? `<div class="pace">${rows.map((r, j) => `<div class="pr"><div class="tr" title="${_esc(r.n)}${r.meta ? ' · meta ' + Math.round(r.marca) + '%' : ''}"><u class="${r.lag ? 'lag' : ''}" style="width:${Math.max(4, r.pct)}%;--d:${(.1 + j * .12).toFixed(2)}s"></u><s style="left:${r.marca}%"></s></div><em>${Math.round(r.pct)}%</em></div>`).join('')}<div class="pace-k"><i></i>dónde deberías ir (${Math.round(mp.elapsed)}%)</div></div>` : '';
    return { k:'obj', ic:'🏆', lbl:'Objetivos del mes', chip, main:_num(String(mp.done), mp.done), unit:`/${mp.total} cumplidos`, vis, sub: partes.join(' · ') };
  }
  function _anillo(v){
    const r = 18, L = 2 * Math.PI * r, f = v > 0 ? Math.max(.035, Math.min(1, v)) : 0;
    return `<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="sp" cx="22" cy="22" r="21"/><circle class="bk" cx="22" cy="22" r="${r}"/>${f ? `<circle class="fg" cx="22" cy="22" r="${r}" transform="rotate(-90 22 22)" style="--len:${L.toFixed(1)}" stroke-dasharray="${(f * L).toFixed(1)} ${L.toFixed(1)}"/>` : ''}</svg>`;
  }
  function _tMetas(){
    const g0 = S.goals && S.goals[_today()], g = Array.isArray(g0) ? g0.filter(CMDeadlines.tareaCuenta) : []; if (!g.length) return null;   // en proceso: fuera
    const d = g.filter(x => x && x.done).length, q = g.length - d;
    return { k:'metas', ic:'▮', lbl:'Metas de hoy', main:_num(String(d), d), unit:`/${g.length} hechas`, vis:`<div class="mring">${_anillo(d / g.length)}<span class="k-prev">${Math.round(d / g.length * 100)}% del día</span></div>`, sub: q ? `${_plural(q, 'Queda', 'Quedan')} <b>${q}</b> para hoy` : 'Todas hechas' };
  }
  // Racha: S.streak solo sube (nunca se pone en 0 sola), así que una racha cuyo último día no es hoy ni ayer ya se cortó
  function _tRacha(){
    const hoy = _today(), st = S.streak || {}, n = +st.count || 0;
    if (!(n > 0 && (st.lastDate === hoy || st.lastDate === _sumar(hoy, -1)))) return null;
    const dias = Array.from({ length: 13 }, (_, i) => _sumar(hoy, i - 12));
    const leds = dias.map((ds, j) => `<i class="${j === 12 ? 'now' : _diaCumplido(ds) ? 'on' : ''}" style="--d:${(j * .04).toFixed(2)}s"></i>`).join('');
    let mejor = 0, cur = 0; const dia = +hoy.slice(8,10);
    for (let d = 1; d <= dia; d++) { cur = _diaCumplido(hoy.slice(0,8) + String(d).padStart(2,'0')) ? cur + 1 : 0; mejor = Math.max(mejor, cur); }
    return { k:'racha', ic:'🔥', lbl:'Racha', main:_num(String(n), n), unit:_plural(n, 'día seguido', 'días seguidos'), vis:`<div class="leds" aria-hidden="true">${leds}</div><div class="pace-k">últimos 13 días</div>`, sub: mejor ? `Mejor del mes: <b>${mejor} ${_plural(mejor, 'día', 'días')}</b>` : '' };
  }
  function _tHabitos(sec){
    const hoy = _today(), { done, tot } = habCount(sec, hoy); if (!tot) return null;
    const faltan = ((S.habitTrackers && S.habitTrackers[sec]) || []).filter(h => { if (!_habEnabled(h, hoy)) return false; const v = (h.days || {})[hoy]; return v !== 'rest' && v !== 'done' && v !== 'partial'; }).map(h => h.name || 'Hábito');
    const sub = !faltan.length ? 'No falta ninguno' : `Falta: <b>${faltan.slice(0, 2).map(_esc).join(', ')}</b>${faltan.length > 2 ? ` y ${faltan.length - 2} más` : ''}`;
    return { k:'habitos', ic:HAB_IC[sec] || '📌', lbl:'Hábitos de hoy', chip: !faltan.length ? ['okk', '✓ Al día'] : null, main:_num(String(done), done), unit:`/${tot} marcados`, vis:`<div class="pips">${Array.from({ length: tot }, (_, j) => `<i class="${j < done ? '' : 'off'}" style="--d:${(j * .08).toFixed(2)}s"></i>`).join('')}</div>`, sub };
  }
  // Tareas pendientes (mismo conteo que taskStats/PROY_VOICE.statsFor) repartidas por fecha con el árbol de Proyectos
  function _tTareas(sec){
    const s = taskStats(sec); if (!(s.pending > 0)) return null;
    const hoy = _today(), dow = new Date(hoy + 'T00:00:00').getDay(), finSemana = _sumar(hoy, (7 - dow) % 7);
    const b = { venc: 0, hoy: 0, sem: 0, mas: 0, sin: 0 };
    try {
      (function rec(ns){ (ns || []).forEach(n => {
        if (n && n.children && n.children.length) return rec(n.children);
        if (!n || n.done) return;
        const d = /^\d{4}-\d{2}-\d{2}$/.test(n.dueDate || '') ? n.dueDate : '';
        if (!d) b.sin++; else if (d < hoy) b.venc++; else if (d === hoy) b.hoy++; else if (d <= finSemana) b.sem++; else b.mas++;
      }); })(window.Proyectos && Proyectos.get ? Proyectos.get(sec) : []);
    } catch(e) {}
    const total = b.venc + b.hoy + b.sem + b.mas + b.sin;
    let vis = '';
    if (total === s.pending) {   // el reparto solo se muestra si cierra con el total de la app
      const seg = [['v', b.venc, 'rgba(120,170,220,.6)', `${b.venc} ${_plural(b.venc, 'vencida', 'vencidas')}`], ['a', b.hoy, 'var(--si)', `${b.hoy} hoy`], ['b', b.sem, 'var(--s)', `${b.sem} esta semana`], ['d', b.mas, m('--s', .5), `${b.mas} más adelante`], ['c', b.sin, 'rgba(120,170,220,.6)', `${b.sin} sin fecha`]].filter(x => x[1] > 0);
      vis = `<div class="stk">${seg.map((x, j) => `<i class="${x[0]}" style="flex:${x[1]};--d:${(.1 + j * .1).toFixed(1)}s"></i>`).join('')}</div><div class="stk-k">${seg.map(x => `<span style="--c:${x[2]}">${x[3]}</span>`).join('')}</div>`;
    }
    return { k:'tareas', ic:'☰', lbl:'Tareas pendientes', main:_num(String(s.pending), s.pending), unit:`en ${SEC_LABEL[sec]}`, vis, sub:'' };
  }
  // Finanzas: gasto del mes hasta hoy contra el promedio de los 3 meses anteriores HASTA ESE MISMO DÍA (misma cuenta de siempre, _monthlyFin: gasto neto de reintegros)
  function _tGasto(){
    const hoy = _today(), mk = hoy.slice(0,7), dia = +hoy.slice(8,10), con = new Set();
    (S.transactions || []).forEach(t => { if (t && t.type === 'expense' && _esPeso(t) && /^\d{4}-\d{2}/.test(t.date || '')) con.add(t.date.slice(0,7)); });
    const previos = [...con].filter(x => x < mk).sort().slice(-3); if (!previos.length) return null;
    const cur = Math.max(0, _monthlyFin(mk, dia).exp), prom = previos.reduce((a, x) => a + _monthlyFin(x, dia).exp, 0) / previos.length;
    if (!(prom > 0)) return null;
    const dif = Math.round((cur - prom) / prom * 100), caliente = cur > prom, max = Math.max(cur, prom) * 1.3;
    const chip = dif > 0 ? ['warn', `▲ ${dif}% arriba`] : dif < 0 ? ['okk', `▼ ${-dif}% abajo`] : ['flat', '= en tu promedio'];
    return { k:'gasto', ic: caliente ? '⚠︎' : '✓', lbl:'Gasto del mes', chip, main:_num(_pesos(cur), cur, 'pesos'), unit:'', vis:`<div class="gauge"><u class="${caliente ? 'hot' : ''}" style="width:${(cur / max * 100).toFixed(1)}%"></u><s style="left:${(prom / max * 100).toFixed(1)}%"></s></div><div class="gauge-k"><span>▏promedio</span><span>${_pesosCorto(max)}</span></div>`, sub:`Tu promedio a esta altura: <b>${_pesos(prom)}</b>` };
  }
  // Salud
  function _tEnergia(){
    const ae = _avgEnergy(); if (!ae) return null;
    const hoy = _today(), log = S.sleepLog || {}, vals = [];
    for (let i = 6; i >= 0; i--) { const w = log[_sumar(hoy, -i)] && log[_sumar(hoy, -i)].wellness; vals.push(w && w.energy > 0 ? +w.energy : null); }
    const baja = Math.min(...vals.filter(v => v != null));
    const bars = vals.map((v, j) => v == null ? `<i class="zero" style="--d:${(j * .06).toFixed(2)}s" title="sin registro"></i>` : `<i class="${v <= 2 ? 'lo' : ''}" style="height:${v / 5 * 100}%;--d:${(j * .06).toFixed(2)}s" title="${v}/5"></i>`).join('');
    return { k:'energia', ic:'⚡︎', lbl:'Energía', main:_num(_f1(ae.avg), Math.round(ae.avg * 10) / 10, 'dec1'), unit: ae.n === 7 ? '/5 · últimos 7 días' : `/5 · ${ae.n} de los últimos 7 días`, vis:`<div class="vbars" role="img" aria-label="Energía de los últimos 7 días">${bars}</div>`, sub:`Más baja: <b>${baja}/5</b>` };
  }
  // La meta de sueño sale del objetivo del mes «dormir N h o más» (de cualquier sección); sin esa meta se usa la referencia de 7 h que ya usa la lectura de la app
  function _metaSueno(){
    for (const sec of SECTIONS) { const g = _monthGoals(sec).find(x => x && x.link && x.link.type === 'sleep' && x.link.metric === 'hours_min' && +x.link.horas > 0); if (g) return +g.link.horas; }
    return null;
  }
  function _tAnoche(){
    const sl = _lastSleep(); if (!sl) return null;
    const meta = _metaSueno(), ref = meta || 7, max = Math.max(9, Math.ceil(Math.max(sl.h, ref)));
    return { k:'anoche', ic:'☾︎', lbl: sl.ago === 0 ? 'Anoche' : 'Última noche', main:_num(_f1(sl.h) + ' h', sl.h, 'dec1', ' h'), unit:'de sueño', vis:`<div class="gauge"><u class="${sl.h < ref ? 'hot' : ''}" style="width:${(sl.h / max * 100).toFixed(1)}%"></u><s style="left:${(ref / max * 100).toFixed(1)}%"></s></div><div class="gauge-k"><span>▏${meta ? 'meta' : 'referencia'}</span><span>${max} h</span></div>`, sub: meta ? `Tu meta: <b>${_f1(meta)} h</b>` : `Referencia: <b>${ref} h</b>` };
  }
  // Conocimiento
  function _tEstudio(){
    const hoy = _today(), desde = _sumar(hoy, -6), mk = hoy.slice(0,7), por = {};
    let ses = 0, sem = 0, mes = 0;
    (Array.isArray(S.pomodoroHistory) ? S.pomodoroHistory : []).forEach(e => {   // el mismo cálculo del pulso Hoy / 7 días / Este mes del Pomodoro (pomodoro.js, renderStats)
      if (!e || !e.date) return; const x = +e.minutes || 0;
      if (e.date >= desde && e.date <= hoy) { sem += x; por[e.date] = (por[e.date] || 0) + x; }
      if (e.date === hoy) ses++;
      if (e.date.slice(0,7) === mk && e.date <= hoy) mes += x;
    });
    if (!(sem > 0 || mes > 0)) return null;
    const dias = Array.from({ length: 7 }, (_, i) => _sumar(hoy, i - 6)), v = dias.map(d => por[d] || 0), mx = Math.max(...v);
    const bars = v.map((x, j) => `<i class="${j === 6 ? 'now' : ''}${x === 0 ? ' zero' : ''}" style="${x ? `height:${x / mx * 100}%;` : ''}--d:${(j * .06).toFixed(2)}s" title="${DIA_LETRA[new Date(dias[j] + 'T00:00:00').getDay()]} · ${_hmSub(x)}"></i>`).join('');
    const letras = dias.map((d, j) => `<span>${j === 6 ? 'hoy' : DIA_LETRA[new Date(d + 'T00:00:00').getDay()]}</span>`).join('');
    return { k:'estudio', ic:'🍅', lbl:'Estudio hoy', main:_num(_hmMain(v[6]), v[6], 'hm'), unit: ses ? `· ${ses} ${_plural(ses, 'sesión', 'sesiones')}` : '· sin sesiones', vis:`<div class="vbars" role="img" aria-label="Horas de estudio de los últimos 7 días">${bars}</div><div class="vb-k">${letras}</div>`, sub:`7 días: <b>${_hmSub(sem)}</b> · mes: <b>${_hmSub(mes)}</b>` };
  }
  // Próximo final y el avance contra su plan de estudio (Finales.activos / progreso: las mismas horas del Pomodoro y de la tarjeta de Finales). Sin plan, no inventa horas.
  function _tFinal(){
    if (!window.Finales || !S.sgc || !Array.isArray(S.sgc.finales)) return null;
    const hoy = _today(), f = Finales.activos().find(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.fecha || '') && x.fecha >= hoy); if (!f) return null;
    const dias = Math.round((new Date(f.fecha + 'T12:00:00') - new Date(hoy + 'T12:00:00')) / 86400000);
    const sug = f.plan && +f.plan.totalHoras > 0 ? +f.plan.totalHoras : 0;
    let pr = null;
    if (sug && S.carrera && S.carrera.regular && S.carrera.pick) { try { pr = Finales.progreso(f); if (!pr || !pr.sid) pr = null; } catch(e) { pr = null; } }   // sin S.carrera, subjectIdDe escribiría en S
    const fecha = DIA_CORTO[new Date(f.fecha + 'T12:00:00').getDay()] + ' ' + f.fecha.slice(8,10) + '/' + f.fecha.slice(5,7);
    let chip = null, vis = '', sub = fecha;
    if (pr) {
      const N = 20, lit = Math.min(N, Math.round(pr.est / sug * N)), exp = Math.min(100, Math.max(0, pr.esp / sug * 100));
      chip = pr.atraso > .5 ? ['warn', `▼ ${_f1(pr.atraso)} h atrás`] : ['okk', '✓ Al día'];
      vis = `<div class="segs" role="img" aria-label="${_f1(pr.est)} de ${_f1(sug)} horas sugeridas; a esta altura deberías llevar ${_f1(pr.esp)}">${Array.from({ length: N }, (_, j) => `<i class="${j < lit - 1 ? 'on' : j === lit - 1 ? 'hd' : ''}" style="--d:${(.15 + j * .035).toFixed(3)}s"></i>`).join('')}<s style="left:${exp}%"></s></div><div class="segs-k"><span><i></i>deberías: ${_f1(pr.esp)} h</span><span>${_f1(sug)} h</span></div>`;
      sub = `${fecha} · <b>${_f1(pr.est)}</b> de <b>${_f1(sug)} h</b> del plan`;
    } else if (!f.plan) sub = `${fecha} · sin plan de estudio`;
    return { k:'final', ic:'🎓', lbl:'Próximo final', chip, main: dias === 0 ? _num('Hoy', null) : _num(String(dias), dias), unit: (dias === 0 ? '· ' : (dias === 1 ? 'día · ' : 'días · ')) + _esc(f.materia), vis, sub };
  }
  function _tCarrera(){
    const years = S.lawProgress && S.lawProgress.years; if (!Array.isArray(years)) return null;
    const subs = years.flatMap(y => (y && y.subjects) || []); if (!subs.length) return null;
    const hechas = subs.filter(x => x && x.done).length;
    let avg = null; try { if (typeof CMReportes !== 'undefined' && CMReportes.repPromedioNotas) avg = CMReportes.repPromedioNotas(subs); } catch(e) {}
    const faltan = subs.length - hechas, sub = [avg != null ? `Promedio: <b>${avg.toFixed(2).replace('.', ',')}</b>` : '', faltan ? `faltan <b>${faltan}</b>` : 'carrera completa'].filter(Boolean).join(' · ');
    return { k:'carrera', ic:'⚖️', lbl:'Carrera', main:_num(String(hechas), hechas), unit:`/${subs.length} aprobadas`, vis:`<div class="mring">${_anillo(hechas / subs.length)}<span class="k-prev">${Math.round(hechas / subs.length * 100)}% de la carrera</span></div>`, sub };
  }

  const _seguro = fn => { try { return fn(); } catch(e) { return null; } };   // un tile que falla no se lleva puesta la tarjeta
  function _hoyTiles(sec){
    const t = [_seguro(() => _tObj(sec))];
    if (sec === 'vida') t.push(_seguro(_tMetas), _seguro(_tRacha));
    else if (sec === 'finanzas') t.push(_seguro(_tGasto));
    else if (sec === 'salud') t.push(_seguro(_tEnergia), _seguro(_tAnoche));
    else if (sec === 'conocimiento') t.push(_seguro(_tEstudio), _seguro(_tFinal), _seguro(_tCarrera));
    t.push(_seguro(() => _tHabitos(sec)));
    if (sec !== 'conocimiento') t.push(_seguro(() => _tTareas(sec)));   // en Conocimiento las tareas no van (pedido de Tobías)
    return t.filter(Boolean);
  }
  function _tileHtml(t, i){
    const n = t.main, num = n.to == null ? `<b>${_esc(n.txt)}</b>` : `<b class="cu" data-to="${n.to}" data-fmt="${n.fmt}"${n.post ? ` data-post="${_esc(n.post)}"` : ''}>${_esc(n.txt)}</b>`;
    return `<div class="tile" data-k="${t.k}" style="--sd:${(-i * 1.3).toFixed(1)}s">
      <div class="t-top"><span class="t-ic" aria-hidden="true">${t.ic}</span><span class="t-lbl">${t.lbl}</span>${t.chip ? `<span class="chip ${t.chip[0]}">${t.chip[1]}</span>` : ''}</div>
      <div class="t-main">${num}<span>${t.unit}</span></div>
      <div class="t-vis">${t.vis || ''}</div>
      ${t.sub ? `<div class="t-sub">${t.sub}</div>` : ''}
    </div>`;
  }
  function hoyBlock(sec){
    const tiles = _hoyTiles(sec);
    return `<div class="blk ic-hoy"><div class="bh"><h3>Hoy</h3></div>${tiles.length ? `<div class="ins">${tiles.map(_tileHtml).join('')}</div>` : '<div class="ic-vacio">Sin lecturas para hoy</div>'}</div>`;
  }

  function renderSection(sec){
    const body = document.getElementById('intel-body-' + sec); if (!body) return;
    try {
      _paintHeader(sec);
      const html = hoyBlock(sec) + habitsBlock(sec);
      if (body.dataset.sig === html) return;   // nada cambió: no se repinta (evita reanimar la tarjeta en cada refresco)
      body.innerHTML = html; body.dataset.sig = html;
      if (!body.dataset.bound) {
        body.dataset.bound = '1';
        body.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button.hb'); if (b && body.contains(b)) _abrirCalendario(b.dataset.sec, b.dataset.hid); });
      }
      _countUp(body);
    } catch(e) { body.innerHTML = '<div class="intel-row info"><span class="ii-ic">◇</span><span>Análisis no disponible por ahora.</span></div>'; delete body.dataset.sig; }
  }

  function renderCard(sec){
    if (sec && SECTIONS.includes(sec)) renderSection(sec);
    else SECTIONS.forEach(renderSection);
  }

  // ── Briefing matinal automático ──
  // Primera vez que se abre la app cada día, entre las 07:00 y las 12:59, si JARVIS está
  // habilitado y hay algo que decir: lo saluda y le lee el briefing. Guard total: cualquier
  // pieza ausente (JARVIS, EARS, showToast) → no habla, no rompe el resto de la app.
  // Devuelve { en, es }: la versión inglesa se habla, la española va a pantalla.
  function _pendingGoalsLine() {
    try {
      const g = (S.goals && S.goals[_today()]) || [];
      const pend = g.filter(x => !x.done && CMDeadlines.tareaCuenta(x)).length;   // en proceso: no es una meta que falte
      if (!pend) return null;
      return pend === 1 ? { en: 'You still have 1 goal left for today.', es: 'Te queda 1 meta para hoy.' }
        : { en: `You still have ${pend} goals left for today.`, es: `Te quedan ${pend} metas para hoy.` };
    } catch(e) { return null; }
  }
  // pre/post ya están en inglés; el briefing (b, español) se traduce con JARVIS_EARS.sayEN. Sin traductor → respaldo genérico.
  function _speakBriefingText(pre, b, post) {
    try {
      if (!b) { if (window.JARVIS && typeof JARVIS.speak === 'function') JARVIS.speak([pre, post].filter(Boolean).join(' '), { dynamic: true }); return; }
      if (window.JARVIS_EARS && typeof JARVIS_EARS.sayEN === 'function') { JARVIS_EARS.sayEN(b, pre, post); return; }
      if (typeof window.JARVIS_EARS_sayEN === 'function') { window.JARVIS_EARS_sayEN(b, pre, post); return; }
      if (window.JARVIS && typeof JARVIS.speak === 'function') JARVIS.speak(b, { dynamic: true, en: [pre, JARVIS.GENERIC_EN, post].filter(Boolean).join(' ') });
    } catch(e) {}
  }
  // El briefing se traduce y habla en inglés (async): el principio (español) espera a que Jarvis termine para no pisarlo. Tope ~40 s.
  function _speakPrincipioTrasBriefing(dd) {
    let n = 0;
    const tick = () => {
      try {
        const ocupado = window.JARVIS && JARVIS.isSpeaking && JARVIS.isSpeaking();
        if ((ocupado || n < 3) && n++ < 55) { setTimeout(tick, 700); return; }   // ≥3 vueltas (~2 s): da tiempo a que arranque la voz del briefing
        Principios.decirDelDia(dd, true);
      } catch(e) {}
    };
    setTimeout(tick, 700);
  }
  function _maybeMorningBriefing() {
    try {
      const h = new Date().getHours();
      if (h >= 13 || (typeof cmDiaArrancado === 'function' ? !cmDiaArrancado() : h < 5)) return;   // ventana: desde que arrancó el día (05:00 o la 1.ª entrada, cmInicioDiaMin en app.js) hasta las 12:59
      if (localStorage.getItem('jarvis_enabled') !== '1') return;        // JARVIS no habilitado
      if (!window.JARVIS || typeof JARVIS.speak !== 'function') return;  // JARVIS no cargó
      const today = _today();
      if (localStorage.getItem('jarvis_last_briefing') === today) return; // ya se dio hoy
      const b = briefing();
      let dd = null;                                                     // principio del día (principios.js), siempre en español
      try { dd = window.Principios && typeof Principios.delDia === 'function' ? Principios.delDia() : null; } catch(e) {}
      if (!b && !dd) return;                                             // nada que decir
      localStorage.setItem('jarvis_last_briefing', today);
      let pantalla = 'Buenos días, señor.' + (b ? ' ' + b : '');   // se ve en español; la voz dice el saludo y las metas en inglés
      const gl = _pendingGoalsLine();
      if (gl) pantalla += ' ' + gl.es;
      _speakBriefingText('Good morning, sir.', b, gl && gl.en);
      if (dd) _speakPrincipioTrasBriefing(dd);
      if (typeof showToast === 'function') showToast('☀️ ' + pantalla + (dd ? ' ' + dd.texto : ''), 15000);
      if (dd) Principios.mostrarDelDia(dd, 15000);
    } catch(e) {}
  }

  window.JARVIS_INTEL = { insights, briefing, renderCard, monthBalanceTrend, _agendaLine, maybeMorningBriefing: _maybeMorningBriefing };
  setTimeout(_maybeMorningBriefing, 10000);
  setTimeout(() => renderCard(), 1200);
  setInterval(() => {
    const t = (typeof currentTab !== 'undefined' && currentTab) || 'vida';
    const p = document.getElementById('tab-' + t);
    if (p && p.classList.contains('active')) renderCard(t);
  }, 60000);
})();
