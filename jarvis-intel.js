/* ══════════════════════════════════════════════════════
   JARVIS INTEL — motor de inteligencia POR SECCIÓN: cada tab
   (vida, finanzas, salud, conocimiento, ia) tiene su propia tarjeta
   ⚡ INTEL con KPIs y análisis usando únicamente los datos de esa
   sección. El seguimiento de objetivos usa las metas MENSUALES.
   Alimenta el briefing por voz / Ctrl+K.
   ══════════════════════════════════════════════════════ */
(function () {
  // ── Marco «Análisis» (maqueta aprobada AN-1): la tarjeta .card de cada sección YA es el marco (esquinas HUD, módulo M0x, grilla, borde del color);
  // acá se agrega el reloj del mes, el barrido de luz del borde y los bloques «Hoy» / «Hábitos del mes». Color = --card-accent de la sección (sigue los temas).
  const m = (v, p) => `color-mix(in srgb,var(${v}) ${Math.round(p*100)}%,transparent)`;
  const style = document.createElement('style');
  style.textContent = `
    .intel-card{--s:var(--card-accent,#0FB9D6);--sh:color-mix(in srgb,var(--s) 55%,#fff);--si:color-mix(in srgb,var(--s) 22%,#fff);--sl:color-mix(in srgb,var(--s) 60%,#000);--i-fg:var(--tp,#EDF4FF);--i-ts:var(--ts,#8BA5C0);--i-tt:var(--tt,#48596E);--i-t2:#6B819A;--i-bd:rgba(100,155,220,.15);
      --i-hatch:repeating-linear-gradient(135deg,var(--s) 0 2px,${m('--s',.16)} 2px 4.5px)}
    #tab-finanzas .intel-card{--i-fg:#E6EDF7;--i-ts:rgba(168,188,216,.72);--i-tt:rgba(140,162,192,.5);--i-t2:rgba(168,188,216,.6);--i-bd:rgba(255,255,255,.07)}
    #tab-finanzas .intel-card .intel-body{padding:14px 14px 18px}
    .intel-body{display:flex;flex-direction:column;gap:18px;padding-top:12px}
    .intel-card .card-title{flex-wrap:wrap;row-gap:7px}
    .intel-insights{display:flex;flex-direction:column;gap:7px}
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
    .intel-card .bh h3{order:1;margin:0;font:700 13px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--i-t2)}
    .intel-card .bh small{order:3;font:500 12px var(--mono);color:var(--i-tt)}
    .intel-card .bh .bh-r{order:4;margin-left:auto;display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--i-ts)}
    .intel-card .bh .bh-r b{color:var(--i-fg)}
    .intel-card .bh::after{content:"";flex:1 1 40px;order:2;height:1px;align-self:center;background:linear-gradient(90deg,rgba(100,155,220,.3),${m('--s',.12)} 30%,transparent);min-width:30px}
    #tab-finanzas .intel-card .bh::after{background:linear-gradient(90deg,rgba(255,255,255,.1),transparent)}
    @media (max-width:620px){.intel-card .bh::after{display:none}.intel-card .bh .bh-r{margin-left:0;width:100%}}

    /* chips: píldora fina; mejora = borde y tinte del color de la sección; empeora = neutro (se lee por la flecha y el texto) */
    .intel-card .chip{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;font:600 11.5px/1.2 var(--mono);padding:3px 9px;border-radius:99px;letter-spacing:.01em;color:var(--i-ts);border:1px solid var(--i-bd);background:rgba(255,255,255,.025)}
    .intel-card .chip.good{color:var(--i-fg);border-color:${m('--s',.5)};background:${m('--s',.12)};box-shadow:0 0 12px -5px var(--s)}
    .intel-card .chip.bad{color:var(--i-ts);border-color:${m('--s',.2)};background:rgba(255,255,255,.02)}
    .intel-card .chip.flat{color:var(--i-t2)}

    /* tile = panel interno casi negro con un filo de luz arriba en el color */
    .intel-card .tile{position:relative;border-radius:8px;padding:12px 13px;overflow:hidden;background:rgba(4,9,15,.72);border:1px solid rgba(100,155,220,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.03)}
    #tab-finanzas .intel-card .tile{border-radius:4px;background:rgba(255,255,255,.018);border-color:rgba(255,255,255,.07)}
    .intel-card .tile::before{content:"";position:absolute;top:0;left:14%;right:14%;height:1px;pointer-events:none;background:linear-gradient(90deg,transparent,var(--s) 30%,var(--s) 70%,transparent);opacity:.7;box-shadow:0 0 8px ${m('--s',.8)};animation:icTop 5.5s ease-in-out infinite;animation-delay:var(--sd,0s)}
    .intel-card .tile::after{content:"";position:absolute;left:0;right:0;top:0;height:34%;pointer-events:none;background:linear-gradient(180deg,transparent,${m('--s',.045)} 85%,transparent);animation:icSweepY 6.5s linear infinite;animation-delay:var(--sd,0s)}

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
    .intel-card .how summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:10px 14px;font:600 12px var(--mono);letter-spacing:.06em;color:var(--i-ts)}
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
    @media (prefers-reduced-motion:reduce){
      .intel-card .ic-edge::after,.intel-card::after,.intel-card .ic-clock *,.intel-card .ic-habs *,.intel-card .ic-habs *::before,.intel-card .ic-habs *::after{animation:none!important;transition:none!important}
    }`;
  document.head.appendChild(style);

  const SECTIONS = ['vida','finanzas','salud','conocimiento','ia'];
  const SEC_LABEL = { vida:'Vida', finanzas:'Finanzas', salud:'Salud', conocimiento:'Conocimiento', ia:'IA' };
  const _today = () => (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0,10);
  const _ls = d => (typeof localStr === 'function') ? localStr(d) : d.toISOString().slice(0,10);
  const _money = () => (typeof fmtMoney === 'function');
  // ── Actividad de una sección (hábitos; vida suma metas del día) ──
  function habCount(sec, ds){
    const hs = (S.habitTrackers && S.habitTrackers[sec]) || []; let done = 0, tot = 0;
    hs.forEach(h => { const v = (h.days||{})[ds]; if (v==='rest') return; tot++; if (v==='done' || v==='partial') done++; });
    return { done, tot };
  }
  function taskStats(sec){
    try { if (window.PROY_VOICE && PROY_VOICE.statsFor) return PROY_VOICE.statsFor(sec); } catch(e) {}
    return { pending:0, overdue:0 };
  }

  // ── Objetivos MENSUALES de la sección ──
  function _monthGoals(sec){
    const mk = _today().slice(0,7);
    if (typeof getMonthlyGoals === 'function') return getMonthlyGoals(sec, mk);
    return ((S.monthlyGoals || {})[sec] || {})[mk] || [];
  }
  // Estado de una meta del mes: 'done' (tildada) | 'ok' (en camino) | 'late' (atrasada) | 'none' (sin medir).
  // Reusa qobjLinkProgress (la misma cuenta que pinta la barra de la meta). Tolerancia de 10 pts contra el % del mes.
  function _goalState(g, mk, elapsed){
    if (g.done) return 'done';
    if (!g.link || typeof qobjLinkProgress !== 'function') return 'none';
    let p = null; try { p = qobjLinkProgress(mk, g.link, g.text); } catch(e) {}
    if (!p) return 'none';
    if (p.kind === 'pct') return p.meta ? (p.ok ? 'ok' : 'late') : 'none';   // tasa con meta: ok si val >= meta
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
      (S.transactions||[]).forEach(t => { if (t.type!=='expense') return; const m = (t.date||'').slice(0,7); if (m) bm[m] = (bm[m]||0)+(+t.amount||0); });
      if (window.CMReintegros) Object.keys(bm).forEach(m => { bm[m] -= CMReintegros.restarMes(S, m); });   // gasto neto de reintegros
      const ms = Object.keys(bm).sort(); const cur = bm[_today().slice(0,7)]; if (cur == null) return null;
      const prev = ms.filter(m => m < _today().slice(0,7)).slice(-3); if (!prev.length) return null;
      const avg = prev.reduce((s,m)=>s+bm[m],0)/prev.length; if (avg <= 0) return null;
      return { cur, avg, diff: (cur-avg)/avg*100 };
    } catch(e) { return null; }
  }
  function _monthlyFin(mk, maxDay){
    let inc = 0, exp = 0;
    (S.transactions||[]).forEach(t => { if (!_inMonthUpToDay(t.date||'', mk, maxDay)) return; const a = +t.amount||0; if (t.refundOf) return; if (t.type==='expense') exp+=a; else if (t.type==='income') inc+=a; });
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
      try { const g=(S.goals&&S.goals[today])||[]; if (g.length){ const d=g.filter(x=>x.done).length; out.push({lvl:d===g.length?'ok':'info', ic:'▮', html:`Metas de hoy: <b>${d}/${g.length}</b> completadas.`}); } } catch(e) {}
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
  // Misma regla que _habitLinkProgress (objetivos.js) sobre los primeros `maxDay` días de un mes ya cerrado (el mes pasado):
  // medio = 0,5 · descanso no cuenta · sin registro e incumplido cuentan como no hecho. Para el mes en curso se usa _habitLinkProgress.
  function _rateUpTo(habit, mk, maxDay){
    const days = habit.days || {}; let done = 0, total = 0;
    for (let d = 1; d <= Math.min(maxDay, _dim(mk)); d++){
      const v = days[mk + '-' + String(d).padStart(2,'0')];
      if (v === 'done' || v === 'studied') { done++; total++; } else if (v === 'partial') { done += .5; total++; } else if (v !== 'rest') total++;
    }
    return { done, total, pct: total ? Math.round(done / total * 100) : null };
  }
  function _rateCur(sec, habit, mk, day){
    let p = null;
    try { if (typeof _habitLinkProgress === 'function') p = _habitLinkProgress({ section: sec, habitId: habit.id, periodId: mk }, ''); } catch(e) {}
    if (p && p.total != null) return { done: p.done, total: p.total, pct: p.total ? p.val : null };
    // respaldo: la misma regla acá (hoy sin registro no cuenta)
    const days = habit.days || {}, hoy = _today(); let done = 0, total = 0;
    for (let d = 1; d <= day; d++){
      const ds = mk + '-' + String(d).padStart(2,'0'), v = days[ds];
      if (ds === hoy && !v) continue;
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
    const c = _rateCur(sec, h, mk, day), p = _rateUpTo(h, pmk, day);
    const cells = Array.from({ length: dim }, (_, j) => {
      const ds = mk + '-' + String(j + 1).padStart(2,'0');
      if (j >= day) return `<i class="f" style="--d:${(.1 + j*.018).toFixed(3)}s"></i>`;
      const v = days[ds];
      const cls = j === day - 1 ? (v ? _dayCls(v) : 'f') + ' t' : _dayCls(v);
      const lab = !v ? 'sin marcar' : _dayCls(v) === 'd' ? 'hecho' : _dayCls(v) === 'p' ? 'medio' : _dayCls(v) === 'r' ? 'descanso' : 'sin hacer';
      return `<i class="${cls}" title="${j + 1} ${MES_CORTO[_mesIdx(mk)]} · ${lab}" style="--d:${(.1 + j*.03).toFixed(3)}s"></i>`;
    }).join('');
    const nGhost = Math.min(day, pdim);
    const ghost = Array.from({ length: nGhost }, (_, j) => {
      const v = days[pmk + '-' + String(j + 1).padStart(2,'0')];
      return `<i class="${_dayCls(v)}" title="${j + 1} ${MES_CORTO[_mesIdx(pmk)]}" style="--d:${(.55 + j*.03).toFixed(3)}s"></i>`;
    }).join('') + `<em style="--gc:${day + 1}">◂ <b>1–${nGhost} ${MES_CORTO[_mesIdx(pmk)]}</b> · ${p.pct == null ? '—' : p.pct + '%'}</em>`;
    const pcTxt = c.pct == null ? '—' : `<span class="cu" data-to="${c.pct}">${c.pct}</span><small>%</small>`;
    const bul = c.pct == null ? '' : `<div class="bul"><i class="pv" style="width:${p.pct == null ? 0 : p.pct}%"></i><u style="width:${c.pct}%"></u>${p.pct == null ? '' : `<s style="left:${p.pct}%" title="mes pasado"></s>`}</div>`;
    const nom = (h.name || 'Hábito');
    return `<button class="tile hb" type="button" data-sec="${sec}" data-hid="${_esc(h.id)}" style="--sd:${(-i * 1.1).toFixed(1)}s" aria-label="${_esc(nom)}: ${c.pct == null ? 'sin datos todavía' : c.pct + '% del mes'}, mes pasado ${p.pct == null ? 'sin datos' : p.pct + '%'}. Abrir su calendario"><span class="hb-go" aria-hidden="true">VER CALENDARIO ›</span>
      <div class="hb-n"><span class="em">${_esc(h.emoji || '📌')}</span>${_esc(nom)}</div>
      <div class="hb-x"><b>${_f1(c.done)}×</b> · antes ${_f1(p.done)}×</div>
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
    const stats = habits.map(h => ({ c: _rateCur(sec, h, mk, day), p: _rateUpTo(h, pmk, day) }));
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
        <p><b>Contra el mes pasado:</b> la misma cuenta para el 1 al ${nGhost} de ${pl} (la fila fina debajo de cada tira). La diferencia va en puntos: 75% contra 50% es <b>+25 pts</b> (no «50% más»).</p>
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

  // Cuenta animada de los % (solo cuando la tarjeta se ve; el texto ya trae el valor final, así que sin IntersectionObserver o con movimiento reducido queda igual)
  function _countUp(root){
    if (_reducedMotion()) return;
    const run = () => {
      const els = [...root.querySelectorAll('.cu[data-to]')], T = 900, t0 = performance.now();
      const tick = now => {
        const k = Math.min(1, (now - t0) / T), e = 1 - Math.pow(1 - k, 3);
        els.forEach(el => { el.textContent = Math.round(+el.dataset.to * e); });
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); run(); } });
    io.observe(root);
  }

  function renderSection(sec){
    const body = document.getElementById('intel-body-' + sec); if (!body) return;
    try {
      _paintHeader(sec);
      const ins = insights(sec).map(i => `<div class="intel-row ${i.lvl}"><span class="ii-ic">${i.ic}</span><span>${i.html}</span></div>`).join('');
      const html = `<div class="blk"><div class="bh"><h3>Hoy</h3></div><div class="intel-insights">${ins}</div></div>` + habitsBlock(sec);
      if (body.dataset.sig === html) return;   // nada cambió: no se repinta (evita reanimar la tarjeta en cada refresco)
      body.innerHTML = html; body.dataset.sig = html;
      if (!body.dataset.bound) {
        body.dataset.bound = '1';
        body.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button.hb'); if (b && body.contains(b)) _abrirCalendario(b.dataset.sec, b.dataset.hid); });
      }
      const hb = body.querySelector('.ic-habs');
      if (hb) _countUp(hb);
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
      const pend = g.filter(x => !x.done).length;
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
