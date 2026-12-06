/* ══════════════════════════════════════════════════════
   PALETA DE COMANDOS (Ctrl+K) — ejecutor instantáneo del centro de mando.
   Comandos estructurados + cualquier texto libre enrutado al cerebro de JARVIS.
   ══════════════════════════════════════════════════════ */
(function () {
  const style = document.createElement('style');
  style.textContent = `
    #agent-fab{display:none!important}
    #cmdk-overlay{position:fixed;inset:0;z-index:9990;display:none;align-items:flex-start;justify-content:center;
      padding:12vh 14px 0;background:radial-gradient(ellipse at 50% 28%, rgba(6,14,24,0.62), rgba(2,5,10,0.86));
      -webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
    #cmdk-overlay.open{display:flex}
    #cmdk-panel{position:relative;width:min(620px,94vw);max-height:72vh;display:flex;flex-direction:column;
      background:linear-gradient(180deg,rgba(10,16,26,0.97),rgba(6,10,18,0.98));
      border:1px solid var(--hud-dim);border-radius:14px;overflow:hidden;
      box-shadow:0 0 50px rgba(56,189,248,0.18), 0 30px 80px rgba(0,0,0,0.6);animation:cmdk-in .16s ease-out}
    @keyframes cmdk-in{from{opacity:0;transform:translateY(-10px) scale(.985)}to{opacity:1;transform:none}}
    .cmdk-top{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(56,189,248,0.18)}
    .cmdk-prompt{color:var(--hud);font-family:var(--mono);font-weight:800;font-size:var(--fs-16);text-shadow:0 0 10px var(--hud-dim)}
    #cmdk-input{flex:1;background:none;border:none;outline:none;color:var(--tp);font-family:var(--mono);font-size:var(--fs-16);letter-spacing:.02em;min-width:0}
    #cmdk-input::placeholder{color:var(--tt)}
    .cmdk-hint{font-family:var(--mono);font-size:var(--fs-12-5);color:var(--tt);letter-spacing:.1em;border:1px solid var(--border);border-radius:5px;padding:2px 6px}
    #cmdk-list{position:relative;overflow-y:auto;padding:6px}
    .cmdk-item{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:9px;cursor:pointer;border:1px solid transparent}
    .cmdk-item .ci-ic{width:22px;display:flex;justify-content:center;flex-shrink:0}
    .cmdk-item .ci-ic i{width:7px;height:7px;border-radius:50%;background:var(--c,var(--hud));box-shadow:0 0 8px var(--c,var(--hud))}
    .cmdk-item .ci-lbl mark{background:none;color:var(--hud-bright);font-weight:700;text-shadow:0 0 8px var(--hud)}
    .cmdk-item .ci-lbl{flex:1;font-size:var(--fs-14);color:var(--ts);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .cmdk-item .ci-cat{font-family:var(--mono);font-size:var(--fs-12-5);letter-spacing:.1em;text-transform:uppercase;color:var(--tt);flex-shrink:0}
    /* Barra de color que se desliza entre resultados (HUD E4): la pinta .cmdk-hl con el color de la sección del resultado elegido. */
    .cmdk-hl{position:absolute;left:6px;right:6px;top:0;height:0;border-radius:9px;border-left:2px solid var(--hc,var(--hud));background:linear-gradient(90deg,color-mix(in srgb,var(--hc,var(--hud)) 22%,transparent),transparent 85%);box-shadow:inset 0 0 18px -8px var(--hc,var(--hud));pointer-events:none;transition:transform .22s cubic-bezier(.3,1.2,.5,1),height .22s,border-color .2s}
    .cmdk-hl.nt{transition:none}
    .cmdk-ft{display:flex;justify-content:space-between;gap:8px;padding:8px 14px;border-top:1px dashed rgba(100,155,220,.2);font-family:var(--mono);font-size:var(--fs-12-5);color:var(--tt)}
    @media (max-width:520px){.cmdk-ft .cmdk-ft-k{display:none}}
    .cmdk-item.sel .ci-lbl{color:var(--tp)}
    .cmdk-item .ci-sub{font-family:var(--mono);font-size:var(--fs-12-5);color:var(--tt);flex-shrink:0;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .cmdk-sep{padding:10px 12px 4px;font-family:var(--mono);font-size:var(--fs-12-5);letter-spacing:.12em;text-transform:uppercase;color:var(--tt);border-top:1px solid var(--border);margin-top:4px}
    .cmdk-sep:first-child{border-top:none;margin-top:0}
    .cmdk-empty{padding:22px;text-align:center;color:var(--tt);font-family:var(--mono);font-size:var(--fs-12-5)}
    /* Barrido (HUD E4): al abrir pasa una luz por el panel; los resultados se encienden uno tras otro (máx. 6 escalones, ≤ 0.3 s). Solo visual: el tipeo y las teclas no esperan. */
    #cmdk-panel.fx::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 35%,rgba(125,211,252,.16) 50%,transparent 65%);transform:translateX(-110%);animation:cmdk-sw .7s ease-out 1 forwards}
    @keyframes cmdk-sw{to{transform:translateX(110%)}}
    #cmdk-list.fx .cmdk-item{animation:cmdk-it .26s ease-out backwards;animation-delay:calc(var(--r)*40ms)}
    #cmdk-list.fx .cmdk-item::after{content:"";position:absolute;inset:0;border-radius:9px;pointer-events:none;background:linear-gradient(100deg,transparent 30%,rgba(125,211,252,.22) 50%,transparent 70%);transform:translateX(-110%);animation:cmdk-sw .5s ease-out both;animation-delay:calc(var(--r)*40ms)}
    #cmdk-list .cmdk-item{position:relative;overflow:hidden}
    @keyframes cmdk-it{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
    @media (prefers-reduced-motion:reduce){#cmdk-panel.fx::after,#cmdk-list.fx .cmdk-item,#cmdk-list.fx .cmdk-item::after{animation:none}.cmdk-hl{transition:none}}`;
  document.head.appendChild(style);

  const norm = s => (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  const esc  = s => (s||'').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const nav  = tab => { const b=document.querySelector('.nav-btn[data-tab="'+tab+'"]'); if(b) b.click(); };
  const M    = id => { if (typeof openModal==='function') openModal(id); };
  const has  = f => typeof window[f]==='function';

  const CMDS = [
    {ic:'◢', lbl:'Ir a Vida', cat:'Navegar', kw:'vida metas dia', run:()=>nav('vida')},
    {ic:'◢', lbl:'Ir a Finanzas', cat:'Navegar', kw:'finanzas plata dinero gastos', run:()=>nav('finanzas')},
    {ic:'◢', lbl:'Ir a Salud', cat:'Navegar', kw:'salud gym peso agua', run:()=>nav('salud')},
    {ic:'◢', lbl:'Ir a Conocimiento', cat:'Navegar', kw:'conocimiento facultad estudio derecho', run:()=>nav('conocimiento')},
    {ic:'◢', lbl:'Ir a Inteligencia', cat:'Navegar', kw:'ia inteligencia', run:()=>nav('ia')},
    {ic:'＋', lbl:'Nueva meta — Hoy', cat:'Crear', kw:'meta objetivo dia tarea nueva', run:()=>M('modal-add-goal')},
    {ic:'◉', lbl:'Revisión semanal', cat:'Crear', kw:'revision semanal semana cierre balance promesas ritual domingo',
      run:()=>{ if (typeof abrirRevisionSemanalVista==='function') abrirRevisionSemanalVista(); else if (typeof abrirRevisionSemanal==='function') abrirRevisionSemanal(); else showToast('La revisión semanal no está disponible'); }},
    {ic:'★', lbl:'Principios', cat:'Vida', kw:'principios objetivos categorias huecos foco chequeo',
      run:()=>{ if (window.Principios) Principios.abrir(); else showToast('Principios no está disponible'); }},
    {ic:'☀', lbl:'Principio del día', cat:'Vida', kw:'principio del dia hoy recordar jarvis decir voz sugerencias opciones',
      run:()=>{ const dd = window.Principios && Principios.delDia && Principios.delDia(); if (dd) { Principios.mostrarDelDia(dd); Principios.decirDelDia(dd); } else showToast('No hay principios para recordar hoy'); }},
    {ic:'✦', lbl:'Consejero', cat:'Vida', kw:'consejero consejo ia gemini situacion pregunta principios aconsejar',
      run:()=>{ if (window.Principios) Principios.abrir('consejero'); else showToast('El consejero no está disponible'); }},
    {ic:'▤', lbl:'Reportes', cat:'Vida', kw:'reportes revision revisiones semanal mensual trimestral semestral anual informe balance',
      run:()=>{ if (window.ReportesVista) ReportesVista.abrir(); else showToast('Los reportes no están disponibles'); }},
    {ic:'◉', lbl:'Cierre del día', cat:'Vida', kw:'cierre dia atencion energia nota noche foco',
      run:()=>{ if (window.Foco) Foco.abrirCierre(); else showToast('El cierre del día no está disponible'); }},
    {ic:'＋', lbl:'Nueva meta — Mañana', cat:'Crear', kw:'meta manana tarea', run:()=>M('modal-add-goal-tom')},
    {ic:'＋', lbl:'Registrar movimiento', cat:'Finanzas', kw:'gasto ingreso transaccion movimiento plata', run:()=>{nav('finanzas');M('modal-add-txn');}},
    {ic:'＋', lbl:'Nueva cuenta', cat:'Finanzas', kw:'cuenta banco', run:()=>{nav('finanzas');M('modal-add-account');}},
    {ic:'＋', lbl:'Nuevo objetivo de adquisición', cat:'Finanzas', kw:'deseo comprar wishlist objetivo', run:()=>{nav('finanzas');M('modal-add-wish');}},
    {ic:'＋', lbl:'Nuevo hábito — Vida', cat:'Hábitos', kw:'habito vida', run:()=>{ if(has('openAddHabitFor')) openAddHabitFor('vida'); }},
    {ic:'＋', lbl:'Nuevo hábito — Salud', cat:'Hábitos', kw:'habito salud', run:()=>{ if(has('openAddHabitFor')) openAddHabitFor('salud'); }},
    {ic:'＋', lbl:'Nuevo hábito — Conocimiento', cat:'Hábitos', kw:'habito estudio', run:()=>{ if(has('openAddHabitFor')) openAddHabitFor('conocimiento'); }},
    {ic:'⚡', lbl:'Briefing del sistema', cat:'INTEL', kw:'briefing informe resumen analisis intel como voy proyeccion', run:()=>{ nav('vida'); if(window.JARVIS_INTEL){ JARVIS_INTEL.renderCard(); setTimeout(()=>{ const c=document.querySelector('.intel-card'); if(c) c.scrollIntoView({behavior:'smooth',block:'start'}); },120); if(window.JARVIS_EARS_sayEN) JARVIS_EARS_sayEN(JARVIS_INTEL.briefing()); else if(window.JARVIS&&JARVIS.speak) JARVIS.speak(JARVIS_INTEL.briefing(),{dynamic:true,en:''}); } }},
    {ic:'🎙', lbl:'Activar / silenciar "Hey Jarvis"', cat:'JARVIS', kw:'jarvis voz wake escuchar microfono', run:()=>{ if(window.JARVIS_EARS) JARVIS_EARS.toggleWake(); }},
    {ic:'◑', lbl:'Tema: Bloomberg', cat:'Tema', kw:'tema bloomberg', run:()=>{ if(has('applyTheme')) applyTheme('bloomberg'); }},
    {ic:'◑', lbl:'Tema: Ámbar', cat:'Tema', kw:'tema ambar amber', run:()=>{ if(has('applyTheme')) applyTheme('amber'); }},
    {ic:'◑', lbl:'Tema: Radar', cat:'Tema', kw:'tema radar', run:()=>{ if(has('applyTheme')) applyTheme('radar'); }},
    {ic:'◑', lbl:'Tema: Infrarrojo', cat:'Tema', kw:'tema infrarrojo infrared', run:()=>{ if(has('applyTheme')) applyTheme('infrared'); }},
    {ic:'⟳', lbl:'Diagnóstico de sincronización', cat:'Sistema', kw:'diagnostico sincronizacion sync nube guardado celular dispositivo datos', run:()=>{ if(window.CMSyncDiag) CMSyncDiag.open(); else if(typeof showToast==='function') showToast('Diagnóstico no disponible'); }},
    {ic:'🕘', lbl:'Historial y restaurar', cat:'Sistema', kw:'historial restaurar versiones recuperar volver atras copia respaldo backup datos perdidos', run:()=>{ if(window.CMHistorial) CMHistorial.open(); else if(typeof showToast==='function') showToast('Historial no disponible'); }},
    {ic:'◑', lbl:'Tema: Original', cat:'Tema', kw:'tema original normal clasico', run:()=>{ if(has('applyTheme')) applyTheme(''); }}
  ];

  let open=false, sel=0, results=[], sepLabels={};
  const overlay=document.createElement('div'); overlay.id='cmdk-overlay';
  overlay.innerHTML =
    '<div id="cmdk-panel">'+
      '<div class="cmdk-top"><span class="cmdk-prompt">⌁</span>'+
        '<input id="cmdk-input" placeholder="Comando o pedido a JARVIS…" autocomplete="off" spellcheck="false">'+
        '<span class="cmdk-hint">ESC</span></div>'+
      '<div id="cmdk-list"></div>'+
      '<div class="cmdk-ft"><span class="cmdk-ft-k">↑ ↓ moverse · Enter ejecutar</span><span id="cmdk-count"></span></div></div>';
  document.body.appendChild(overlay);
  const input=overlay.querySelector('#cmdk-input');
  const list=overlay.querySelector('#cmdk-list');
  const panel=overlay.querySelector('#cmdk-panel');
  const count=overlay.querySelector('#cmdk-count');

  overlay.addEventListener('click', e=>{ if(e.target===overlay) closePalette(); });

  // Color de la sección donde vive cada resultado (variables --c-* de styles.css); sin sección clara, el azul del HUD.
  const SECS=['vida','finanzas','salud','conocimiento','ia'];
  const DATA_SEC={movimientos:'finanzas',metas:'vida',recordatorios:'vida',notas:'conocimiento',entrenamiento:'salud',materias:'conocimiento',personas:'vida'};
  function secOf(c){
    if(c.sec) return c.sec;
    const cat=norm(c.cat), lbl=norm(c.lbl);
    if(cat==='navegar') return lbl.includes('inteligencia')?'ia':SECS.find(x=>lbl.endsWith(x))||'';
    if(cat==='habitos') return SECS.find(x=>lbl.endsWith(x))||'';
    if(cat==='crear'||cat==='vida') return 'vida';
    if(cat==='finanzas') return 'finanzas';
    if(cat==='intel'||cat==='jarvis') return 'ia';
    return '';
  }
  const colorOf=c=>{ const k=secOf(c); return k?'var(--c-'+k+')':'var(--hud)'; };
  // Marca las letras que coinciden con lo escrito (la búsqueda ignora tildes y mayúsculas; se busca por caracter para no desalinear).
  function hl(text,q){
    const nq=norm(q).trim(); if(!nq) return esc(text);
    let acc='', map=[];
    for(let i=0;i<text.length;i++){ const n=norm(text[i]); for(let k=0;k<n.length;k++) map.push(i); acc+=n; }
    const at=acc.indexOf(nq); if(at<0) return esc(text);
    const a=map[at], b=map[at+nq.length-1]+1;
    return esc(text.slice(0,a))+'<mark>'+esc(text.slice(a,b))+'</mark>'+esc(text.slice(b));
  }
  function build(q){
    const nq=norm(q).trim(); results=[]; sepLabels={};
    if(nq) results.push({ic:'⌁', lbl:'Ejecutar: “'+esc(q.trim())+'”', cat:'JARVIS', raw:true, run:()=>{ if(window.JARVIS_EARS) JARVIS_EARS.handleCommand(q.trim()); }});
    CMDS.map(c=>{
      if(!nq) return {c,s:0};
      const hay=norm(c.lbl+' '+c.cat+' '+(c.kw||''));
      if(hay.includes(nq)) return {c,s:2};
      return {c, s: nq.split(/\s+/).every(w=>hay.includes(w)) ? 1 : -1};
    }).filter(x=>x.s>=0).sort((a,b)=>b.s-a.s).forEach(x=>results.push(x.c));
    // Resultados de datos (búsqueda global sobre S) — debajo de los comandos, agrupados
    // por categoría con un separador. Best-effort: si CMBuscar no cargó o tira, la
    // paleta se comporta exactamente igual que antes (solo comandos).
    if(nq && window.CMBuscar && typeof CMBuscar.buscar==='function'){
      try{
        const hallados = CMBuscar.buscar(q, 30) || [];
        let lastCat=null;
        hallados.forEach(r=>{
          if(r.seccion!==lastCat){ sepLabels[results.length]=r.seccion; lastCat=r.seccion; }
          results.push({ic:'▸', lbl:r.titulo, cat:r.subtitulo||'', sec:DATA_SEC[norm(r.seccion)]||'', run:r.ir});
        });
      }catch(e){ console.warn('cmdk buscar', e); }
    }
    sel=0; renderList(q);
  }
  function renderList(q){
    list.classList.remove('fx'); void list.offsetWidth;
    count.textContent=results.length?results.length+(results.length===1?' resultado':' resultados'):'';
    if(!results.length){ list.innerHTML='<div class="cmdk-empty">Sin coincidencias</div>'; return; }
    list.innerHTML=results.map((c,i)=>
      (sepLabels[i]!=null ? '<div class="cmdk-sep">'+esc(sepLabels[i])+'</div>' : '')+
      '<div class="cmdk-item'+(i===sel?' sel':'')+'" data-i="'+i+'" style="--r:'+Math.min(i,6)+';--c:'+colorOf(c)+'">'+
        '<span class="ci-ic" aria-hidden="true"><i></i></span><span class="ci-lbl">'+(c.raw?c.lbl:hl(c.lbl,q))+'</span><span class="ci-cat">'+esc(c.cat)+'</span></div>').join('')+'<div class="cmdk-hl nt"></div>';
    list.classList.add('fx');
    list.querySelectorAll('.cmdk-item').forEach(el=>{
      el.onmousemove=()=>{ const i=+el.dataset.i; if(i!==sel){ sel=i; paint(); } };
      el.onclick=()=>{ sel=+el.dataset.i; runSel(); };
    });
    paint();
    void list.offsetWidth; const h=list.querySelector('.cmdk-hl'); if(h) h.classList.remove('nt');
  }
  function paint(){
    const items=list.querySelectorAll('.cmdk-item');
    items.forEach((el,i)=>el.classList.toggle('sel', i===sel));
    const el=items[sel], h=list.querySelector('.cmdk-hl');
    if(el&&h){ h.style.height=el.offsetHeight+'px'; h.style.transform='translateY('+el.offsetTop+'px)'; h.style.setProperty('--hc',colorOf(results[sel])); }
    if(el) el.scrollIntoView({block:'nearest'});
  }
  function runSel(){ const c=results[sel]; if(!c) return; closePalette(); try { c.run(); } catch(e){ console.warn('cmdk', e); } }
  function openPalette(){
    open=true; overlay.classList.add('open'); input.value='';
    panel.classList.remove('fx'); void panel.offsetWidth; panel.classList.add('fx');
    // Reconstruye el índice de datos una vez por apertura (no por tecla) para que
    // ediciones sin cambio de cantidad de ítems (ej. renombrar una transacción) se vean.
    if(window.CMBuscar && typeof CMBuscar.reindexar==='function'){ try{ CMBuscar.reindexar(); }catch(e){ console.warn('cmdk reindexar', e); } }
    build(''); input.focus(); setTimeout(()=>input.focus(), 30);
  }
  function closePalette(){ open=false; overlay.classList.remove('open'); }

  input.addEventListener('input', ()=>build(input.value));
  input.addEventListener('keydown', e=>{
    if(e.key==='ArrowDown'){ e.preventDefault(); sel=Math.min(results.length-1, sel+1); paint(); }
    else if(e.key==='ArrowUp'){ e.preventDefault(); sel=Math.max(0, sel-1); paint(); }
    else if(e.key==='Enter'){ e.preventDefault(); runSel(); }
    else if(e.key==='Escape'){ e.preventDefault(); closePalette(); }
  });
  document.addEventListener('keydown', e=>{
    if((e.ctrlKey||e.metaKey) && (e.key==='k'||e.key==='K')){ e.preventDefault(); open?closePalette():openPalette(); }
    else if(e.key==='Escape' && open){ closePalette(); }
  });
})();
