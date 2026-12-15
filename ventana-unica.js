'use strict';
// ════════════════════════════════════════════════════════════════════════
// VENTANA ÚNICA — una sola ventana ACTIVA del Centro por dispositivo.
// Todas las pestañas del mismo navegador comparten localStorage (estado, base del merge, marca de pendiente): con dos abiertas una
// recarga tomaba la copia de la OTRA con la base de ésta, una borraba la marca de pendiente de la otra y el reintento de 60 s hacía
// guardar a una pestaña quieta. Acá la ventana pide el candado 'cm-ventana-activa' (Web Locks) y lo retiene mientras viva:
//  · lo obtiene → ACTIVA, todo sigue igual.
//  · no lo obtiene → EN ESPERA: _initApp no carga ni guarda nada (app.js corta ahí y los guardas de window._ventanaEspera cubren el resto)
//    y se muestra un aviso que bloquea la pantalla con «Usar acá».
//  · «Usar acá» → BroadcastChannel('cm-ventana') manda 'ceder'; la ACTIVA sube lo pendiente (tope 8 s), suelta el candado y pasa a espera.
//    La que pidió ya tenía un request de candado esperando: al obtenerlo RECARGA (arranca limpia, como cualquier arranque).
//    La que cedió NO pide el candado enseguida (lo ganaría en el instante en que la que pidió recarga y lo suelta): espera el 'tomada' que
//    la nueva activa manda por el canal al quedar activa, o 20 s (si la que pidió se cerró sin tomarlo, pide igual y vuelve a quedar activa).
//  · la activa se cierra → el candado pasa a la que espera, que recarga y queda activa.
// Sin navigator.locks / BroadcastChannel: comportamiento de siempre (activa) con _syncEv('sin-locks').
// Con 3+ ventanas, el candado va por orden de llegada: «Usar acá» en la tercera puede entregárselo antes a la segunda (se vuelve a pedir).
// ════════════════════════════════════════════════════════════════════════
(() => {
  const LOCK = 'cm-ventana-activa', CANAL = 'cm-ventana', TOPE_CEDER_MS = 8000, REINTENTO_MS = 1000;
  const V = window.CMVentana = { activa: false, espera: false, pidiendo: false };
  window._ventanaEspera = false;   // lo leen los guardas de app.js (saveState, _fbSave, _fbDoSave, onSnapshot, _syncOnFocus, _applyRemoteState)
  const TOMADA_MS = 20000;   // si la que pidió no avisa 'tomada' en este plazo, la que cedió pide el candado igual
  let soltar = null, bc = null, cediendo = false, pidiendo = false, tomadaTid = null;
  const ev = (t, x) => { try { if (typeof _syncEv === 'function') _syncEv(t, x); } catch (e) {} };
  const dormir = ms => new Promise(r => setTimeout(r, ms));

  // Pide el candado SIN esperar. true = lo tiene (y lo retiene hasta soltar()).
  function intentar() {
    return new Promise(resolve => {
      try {
        navigator.locks.request(LOCK, { ifAvailable: true }, lock => {
          if (!lock) { resolve(false); return; }
          resolve(true);
          return new Promise(res => { soltar = res; });
        }).catch(() => resolve(true));
      } catch (e) { resolve(true); }
    });
  }

  // Request en segundo plano: cuando la activa se va (cierra o cede), esta toma el candado y recarga para arrancar limpia.
  function esperarCandado() {
    if (pidiendo) return;   // un solo pedido por página
    pidiendo = true; V.pidiendo = true;
    if (tomadaTid) { clearTimeout(tomadaTid); tomadaTid = null; }
    try {
      navigator.locks.request(LOCK, () => {
        ev('ventana-activa', { tomo: true });
        location.reload();
        return new Promise(() => {});   // retiene el candado hasta que la página se descarga
      }).catch(() => {});
    } catch (e) {}
  }

  // Sube lo pendiente antes de ceder (tope 8 s). Usa los mismos _fbDoSave/_fbSaveTid de siempre; no toca su lógica.
  async function vaciar() {
    const fin = Date.now() + TOPE_CEDER_MS;
    let proboPendiente = false;
    try {
      while (Date.now() < fin) {
        if (typeof _estadoCargado !== 'undefined' && !_estadoCargado) { await dormir(50); continue; }   // todavía arrancando: que termine de cargar
        if (_fbSaveInProgress) { await dormir(50); continue; }
        if (_fbSaveTid) { clearTimeout(_fbSaveTid); _fbSaveTid = null; await _fbDoSave({ flush: true }); continue; }
        if (!proboPendiente && localStorage.getItem('_pendingCloudSave') && navigator.onLine !== false && !_corteVersion) { proboPendiente = true; await _fbDoSave(); continue; }
        break;
      }
    } catch (e) {}
  }

  async function ceder() {
    if (!V.activa || cediendo) return;
    cediendo = true;
    ev('ventana-cede');
    mostrarAviso();   // bloquea la pantalla ya mismo: mientras se sube lo pendiente nadie edita
    await vaciar();
    V.activa = false; V.espera = true; window._ventanaEspera = true;
    if (soltar) { soltar(); soltar = null; }
    ev('ventana-espera', { tras: 'ceder' });
    // NO pide el candado enseguida: cuando la que pidió recarga lo suelta un instante y esta lo ganaría (la que pidió volvería a ver el aviso).
    // Espera el 'tomada' que manda la nueva activa al quedar activa; si no llega (se cerró sin tomarlo), pide igual y queda activa ella.
    tomadaTid = setTimeout(() => { tomadaTid = null; ev('ventana-tomada-timeout'); esperarCandado(); }, V.tomadaMs || TOMADA_MS);
    cediendo = false;
  }

  function entrarEspera() {
    V.activa = false; V.espera = true; window._ventanaEspera = true;
    ev('ventana-espera');
    mostrarAviso();
    esperarCandado();
  }

  V.iniciar = async function () {
    if (!(navigator.locks && navigator.locks.request && typeof BroadcastChannel === 'function')) { ev('sin-locks'); V.activa = true; return true; }
    let ok = await intentar();
    // Tras una recarga el candado de la página anterior puede tardar un instante en soltarse: se reintenta antes de dar la ventana por ocupada.
    for (const fin = Date.now() + REINTENTO_MS; !ok && Date.now() < fin;) { await dormir(100); ok = await intentar(); }
    try { bc = new BroadcastChannel(CANAL); bc.onmessage = e => { if (!e) return; if (e.data === 'ceder') ceder(); else if (e.data === 'tomada' && V.espera && tomadaTid) esperarCandado(); }; } catch (e) {}
    if (ok) { V.activa = true; ev('ventana-activa'); try { if (bc) bc.postMessage('tomada'); } catch (e) {} return true; }
    entrarEspera();
    return false;
  };

  // ── Aviso a pantalla completa ──────────────────────────────────────────
  function estilos() {
    if (document.getElementById('cm-ventana-estilos')) return;
    const st = document.createElement('style');
    st.id = 'cm-ventana-estilos';
    st.textContent = `
    #cm-ventana-aviso{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;
      background:radial-gradient(70% 60% at 50% 38%,rgba(56,189,248,.14),transparent 70%),rgba(2,5,8,.93);
      -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);font-family:'DM Sans',system-ui,sans-serif;overflow:hidden}
    #cm-ventana-aviso::before{content:'';position:absolute;left:0;right:0;height:140px;top:-140px;pointer-events:none;
      background:linear-gradient(180deg,transparent,rgba(56,189,248,.09),transparent);animation:cmvu-barrido 6s linear infinite}
    #cm-ventana-aviso .vu-card{position:relative;width:min(420px,100%);box-sizing:border-box;padding:34px 28px 28px;text-align:center;
      background:linear-gradient(160deg,rgba(14,26,44,.92),rgba(5,10,20,.94));border:1px solid rgba(56,189,248,.34);border-radius:6px;
      box-shadow:0 0 0 1px rgba(56,189,248,.06) inset,0 0 38px rgba(56,189,248,.2),0 28px 70px rgba(0,0,0,.65);animation:cmvu-latido 3.2s ease-in-out infinite}
    #cm-ventana-aviso .vu-c{position:absolute;width:20px;height:20px;border:2px solid #7DD3FC;filter:drop-shadow(0 0 5px rgba(56,189,248,.9))}
    #cm-ventana-aviso .vu-c.tl{top:-2px;left:-2px;border-right:0;border-bottom:0}
    #cm-ventana-aviso .vu-c.tr{top:-2px;right:-2px;border-left:0;border-bottom:0}
    #cm-ventana-aviso .vu-c.bl{bottom:-2px;left:-2px;border-right:0;border-top:0}
    #cm-ventana-aviso .vu-c.br{bottom:-2px;right:-2px;border-left:0;border-top:0}
    #cm-ventana-aviso .vu-anillos{position:relative;width:104px;height:104px;margin:0 auto 18px}
    #cm-ventana-aviso .vu-anillos svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
    #cm-ventana-aviso .vu-a1{transform-origin:50px 50px;animation:cmvu-gira 14s linear infinite}
    #cm-ventana-aviso .vu-a2{transform-origin:50px 50px;animation:cmvu-gira 9s linear infinite reverse}
    #cm-ventana-aviso .vu-pulso{transform-origin:50px 50px;animation:cmvu-pulso 2.6s ease-out infinite}
    #cm-ventana-aviso .vu-led{animation:cmvu-led 1.6s steps(2,end) infinite}
    #cm-ventana-aviso .vu-led:nth-child(2){animation-delay:.4s}#cm-ventana-aviso .vu-led:nth-child(3){animation-delay:.8s}
    #cm-ventana-aviso h2{margin:0 0 8px;color:#EDF4FF;font-size:20px;line-height:1.25;letter-spacing:.2px;text-shadow:0 0 18px rgba(56,189,248,.45)}
    #cm-ventana-aviso p{margin:0 0 22px;color:#8BA5C0;font-size:14px;line-height:1.5}
    #cm-ventana-aviso .vu-btn{width:100%;padding:13px 16px;border:1px solid rgba(125,211,252,.6);border-radius:4px;cursor:pointer;color:#02121e;font:700 15px 'DM Sans',system-ui,sans-serif;letter-spacing:.4px;
      background:linear-gradient(135deg,#7DD3FC,#38BDF8);box-shadow:0 0 22px rgba(56,189,248,.45);transition:filter .15s,transform .1s,box-shadow .15s}
    #cm-ventana-aviso .vu-btn:hover:not(:disabled){filter:brightness(1.08);box-shadow:0 0 30px rgba(56,189,248,.7)}
    #cm-ventana-aviso .vu-btn:active:not(:disabled){transform:scale(.98)}
    #cm-ventana-aviso .vu-btn:disabled{opacity:.7;cursor:default}
    #cm-ventana-aviso .vu-btn:focus-visible{outline:2px solid #EDF4FF;outline-offset:3px}
    #cm-ventana-aviso .vu-estado{min-height:18px;margin-top:12px;color:#48596E;font:600 12px ui-monospace,'Cascadia Mono',Consolas,monospace;letter-spacing:.8px;text-transform:uppercase}
    @keyframes cmvu-barrido{from{transform:translateY(0)}to{transform:translateY(calc(100vh + 280px))}}
    @keyframes cmvu-latido{0%,100%{box-shadow:0 0 0 1px rgba(56,189,248,.06) inset,0 0 30px rgba(56,189,248,.16),0 28px 70px rgba(0,0,0,.65)}50%{box-shadow:0 0 0 1px rgba(56,189,248,.1) inset,0 0 52px rgba(56,189,248,.34),0 28px 70px rgba(0,0,0,.65)}}
    @keyframes cmvu-gira{to{transform:rotate(360deg)}}
    @keyframes cmvu-pulso{0%{transform:scale(.55);opacity:.85}100%{transform:scale(1.25);opacity:0}}
    @keyframes cmvu-led{0%{opacity:1}50%{opacity:.25}}
    @media (prefers-reduced-motion:reduce){
      #cm-ventana-aviso::before,#cm-ventana-aviso .vu-card,#cm-ventana-aviso .vu-a1,#cm-ventana-aviso .vu-a2,#cm-ventana-aviso .vu-pulso,#cm-ventana-aviso .vu-led{animation:none}
      #cm-ventana-aviso::before{display:none}
    }`;
    document.head.appendChild(st);
  }

  function mostrarAviso() {
    if (document.getElementById('cm-ventana-aviso')) return;
    estilos();
    const el = document.createElement('div');
    el.id = 'cm-ventana-aviso';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'cm-ventana-titulo');
    el.setAttribute('aria-describedby', 'cm-ventana-texto');
    el.innerHTML = `
      <div class="vu-card">
        <i class="vu-c tl"></i><i class="vu-c tr"></i><i class="vu-c bl"></i><i class="vu-c br"></i>
        <div class="vu-anillos" aria-hidden="true">
          <svg viewBox="0 0 100 100">
            <circle class="vu-pulso" cx="50" cy="50" r="40" fill="none" stroke="#38BDF8" stroke-width="1.5"/>
            <g class="vu-a1"><circle cx="50" cy="50" r="46" fill="none" stroke="rgba(56,189,248,.55)" stroke-width="1.5" stroke-dasharray="3 7" stroke-linecap="round"/></g>
            <g class="vu-a2"><circle cx="50" cy="50" r="38" fill="none" stroke="rgba(125,211,252,.4)" stroke-width="1" stroke-dasharray="22 9 4 9"/></g>
            <rect x="27" y="33" width="30" height="24" rx="2" fill="rgba(56,189,248,.08)" stroke="#7DD3FC" stroke-width="1.6"/>
            <rect x="43" y="43" width="30" height="24" rx="2" fill="rgba(5,10,20,.9)" stroke="#38BDF8" stroke-width="1.6"/>
            <g fill="#7DD3FC"><rect class="vu-led" x="48" y="62" width="6" height="2"/><rect class="vu-led" x="57" y="62" width="6" height="2"/><rect class="vu-led" x="66" y="62" width="4" height="2"/></g>
          </svg>
        </div>
        <h2 id="cm-ventana-titulo">El Centro está abierto en otra ventana</h2>
        <p id="cm-ventana-texto">Para no pisar tus datos, esta ventana quedó en pausa. Si querés trabajar acá, la otra guarda lo pendiente y se pone en pausa.</p>
        <button type="button" class="vu-btn" id="cm-ventana-usar">Usar acá</button>
        <div class="vu-estado" id="cm-ventana-estado" role="status"></div>
      </div>`;
    document.body.appendChild(el);
    // El resto de la pantalla no recibe teclado ni lector de pantalla mientras esté el aviso.
    for (const h of Array.from(document.body.children)) if (h !== el) { try { h.inert = true; } catch (e) {} }
    const btn = el.querySelector('#cm-ventana-usar'), estado = el.querySelector('#cm-ventana-estado');
    btn.onclick = () => {
      if (!bc) return;
      esperarCandado();   // si esta ventana había cedido y aún espera el 'tomada', pide ya: la activa de ahora va a soltar el candado
      btn.disabled = true; btn.textContent = 'Pidiendo la ventana…';
      estado.textContent = 'Esperando que la otra guarde';
      try { bc.postMessage('ceder'); } catch (e) {}
      setTimeout(() => { btn.disabled = false; btn.textContent = 'Usar acá'; estado.textContent = 'La otra ventana no respondió'; }, 12000);
    };
    try { btn.focus(); } catch (e) {}
  }
})();
