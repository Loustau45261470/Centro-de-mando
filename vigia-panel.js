'use strict';
// ════════════════════════════════════════════════════════════════════════
// VIGILANTE, panel de la app: muestra lo que el vigilante de la nube (vigia-nube.js) vio desaparecer
// (appdata/vigia_perdidos = { items: { 'clave|id': { r, l, at } } }) y deja resolverlo sin ayuda:
//   «Recuperar»   → copia previa de lo actual, el registro vuelve a su lista (red-bajas.js: nunca duplica ni pisa) y se guarda.
//   «Lo borré yo» → solo sale de la lista.
// El documento lo escribe el servidor; acá solo se sacan entradas resueltas, campo por campo. No toca saldos.
// Se abre solo al arrancar (si hay algo) o al tocar el aviso ('#recuperar').
// ════════════════════════════════════════════════════════════════════════

window.CMVigiaPanel = (() => {
  const DESTINO = '#recuperar';
  const SIN_NUBE = 'No pude confirmar lo que hay en la nube (sin señal o todavía sincronizando): no recupero nada ahora, queda pendiente.';
  const ref = () => _db.collection('appdata').doc('vigia_perdidos');
  const esc = v => escHtml(v == null ? '' : v);
  const dormir = ms => new Promise(r => setTimeout(r, ms));
  const conTope = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('lento')), 12000))]);

  let ov = null, pendientes = {}, ocupado = false, aviso = '', desdeAviso = false, arrancada = false;

  async function leer() {
    const d = await conTope(ref().get({ source: 'server' }).catch(() => ref().get()));
    const items = Object.assign({}, d.exists && d.data() && d.data().items);
    Object.keys(items).forEach(k => {   // la copia viaja como texto
      if (typeof items[k].r !== 'string') return;
      let r = null; try { r = JSON.parse(items[k].r); } catch (e) {}
      items[k] = Object.assign({}, items[k], { r });
    });
    return items;
  }

  // Saca del documento las entradas resueltas (nunca reescribe el documento: el servidor puede estar sumando otras).
  function sacar(claves) {
    if (!claves.length) return;
    const items = {};
    claves.forEach(k => { items[k] = firebase.firestore.FieldValue.delete(); delete pendientes[k]; });
    ref().set({ items }, { merge: true }).catch(() => {});   // sin señal queda en cola; si falla, vuelve a aparecer
  }

  // true = S es lo que hay HOY en el servidor. Sin esto, un equipo atrasado daría por recuperado lo que ya no está en la nube,
  // y el merge tomaría lo repuesto como la misma baja.
  async function alDia() {
    try {
      if (navigator.onLine === false || !_estadoCargado || _lastSyncedSavedAt === null || window._ventanaEspera) return false;
      const fin = Date.now() + 20000;
      while (_fbSaveTid || _fbSaveInProgress || localStorage.getItem('_pendingCloudSave')) {
        if (Date.now() > fin) return false;
        if (!_fbSaveTid && !_fbSaveInProgress) _fbSave();
        await dormir(300);
      }
      await conTope(_syncOnFocus());
      const snap = await conTope(_leerServidor());
      if (!_lecturaDelServidor || !snap.exists || _fbSaveTid || _fbSaveInProgress) return false;
      const d = snap.data();
      return d._wid ? d._wid === _widActual : (d._savedAt || 0) === _lastSyncedSavedAt;
    } catch (e) { return false; }
  }

  // Copia de lo actual antes de cambiar nada, igual que «Historial y restaurar». Si falla, no se toca nada.
  async function copiaPrevia() {
    const t = Date.now(), id = 'snap_' + t, col = _db.collection('appdata');
    const actual = _diario(), str = JSON.stringify(actual);
    const z = await _estadoZ(str);
    await conTope(col.doc(id).set(Object.assign(_camposEstado(str, z, false), { savedAt: t, _dev: 'antes de restaurar' })));
    await conTope(col.doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id, t, dev: 'antes de restaurar', n: _dataMetric(actual) }) }, { merge: true }));
  }

  // Devuelve a su lista los registros pedidos que no estén en S.
  function reponer(claves) {
    const nube = CMRedBajas.armar(claves.map(k => [k, pendientes[k].r, pendientes[k].en]));   // `en`: la lista de la que era
    const faltan = CMRedBajas.faltantes(nube, S, {}).filter(f => claves.includes(f.k));
    const nuevo = CMRedBajas.reponer(S, nube, faltan);
    Object.keys(nuevo).forEach(c => { if (nuevo[c] !== S[c]) S[c] = nuevo[c]; });
  }

  const padreDe = k => CMRedBajas.padre(k, (pendientes[k] || {}).en);
  // Un libro, negocio, trimestre o carpeta va junto con lo de adentro (a cualquier profundidad) que también está pendiente.
  const dentroDe = (k, claves) => { const p = padreDe(k); return !!p && (claves.includes(p) || (!!pendientes[p] && dentroDe(p, claves))); };
  const conLoDeAdentro = claves => [...new Set(claves.concat(Object.keys(pendientes).filter(k => dentroDe(k, claves))))];

  const CONTENEDOR = { libros: 'el libro', negocios: 'el negocio', qPeriodos: 'el trimestre', proyectos: 'el proyecto' };
  // Frase para lo que no tiene dónde volver (su libro, negocio, trimestre, proyecto o rutina no está ni viene junto); '' si se puede.
  function sinLugar(k, pedir, hay) {
    const [clave, id] = k.split('|');
    let que = clave === 'routineLog' && !(S.routines || []).some(r => r.id === id) && 'la rutina';
    for (let p = padreDe(k); p && !hay.has(p) && !que; p = padreDe(p)) if (!pedir.includes(p)) que = CONTENEDOR[p.split('|')[0]];
    if (!que) return '';
    return 'No lo puedo devolver: ' + que + ' donde estaba no está. ' + (padreDe(k) ? 'Recuperá primero ' + que + ' o usá' : 'Usá') + ' «Historial y restaurar».';
  }

  async function recuperar(claves) {
    if (ocupado) return;
    ocupar('Revisando la nube…');
    try {
      if (!(await alDia())) { aviso = SIN_NUBE; return; }
      const enNube = await leer();   // en otro equipo puede haberse resuelto mientras el panel estaba abierto
      const juntas = conLoDeAdentro(claves);
      const resueltas = juntas.filter(k => !enNube[k]);
      resueltas.forEach(k => delete pendientes[k]);
      const conCopia = juntas.filter(k => pendientes[k] && pendientes[k].r), antes = CMRedBajas.ids(S);
      const motivos = conCopia.map(k => sinLugar(k, conCopia, antes));
      const pedir = conCopia.filter((k, i) => !motivos[i]), motivo = motivos.find(Boolean) || '';
      const faltan = () => { const hay = CMRedBajas.ids(S); return pedir.filter(k => !hay.has(k)); };
      let n = 0;
      if (faltan().length) {
        await copiaPrevia();
        const f = faltan();   // pudo llegar solo mientras se guardaba la copia
        if (window._ventanaEspera) throw new Error('ventana-en-espera');
        reponer(f);
        saveState();   // anota además que esos ids volvieron: salen del libro de bajas de este equipo
        n = f.length;
        try { if (_campoEditableConFoco()) _diferirRedibujo(); else _redibujarRemoto(); } catch (e) { console.warn('[vigia] redibujo:', e && e.name); }
      }
      const hay = CMRedBajas.ids(S);
      const listas = window._lsEstadoFallo ? [] : pedir.filter(k => hay.has(k));   // solo lo que quedó guardado acá
      sacar(listas);
      if (listas.length < pedir.length) aviso = 'No pude guardar todo en este equipo: lo que falta sigue pendiente.';
      else if (n) {
        aviso = (n === 1 ? 'Listo, lo recuperé.' : 'Listo, recuperé ' + n + '.') + (pedir.some(conSaldo) ? ' Revisá el saldo de la cuenta relacionada: no lo toqué.' : '');
        showToast(aviso, 9000);
      } else aviso = resueltas.length ? 'Eso ya se resolvió en otro equipo.' : motivo ? '' : 'Eso ya estaba de vuelta.';
      if (motivo) aviso = (aviso + ' ' + motivo).trim();
    } catch (e) {
      console.warn('[vigia] no se pudo recuperar:', e && (e.code || e.name));
      aviso = 'No se pudo recuperar (no se tocó nada). Probá de nuevo.';
    } finally { liberar(); }
  }

  async function borreYo(k) {
    if (ocupado) return;
    ocupar('');
    sacar(conLoDeAdentro([k]));   // borrar el libro o negocio es borrar lo de adentro
    aviso = 'Listo, lo saqué de la lista.';
    await dormir(450);   // que un doble toque no caiga sobre el que sube a ese lugar
    liberar();
  }

  function historial() { cerrar(); if (window.CMHistorial) CMHistorial.open(); }

  // ── Panel ──────────────────────────────────────────────────────────────
  const fecha = v => (/^\d{4}-\d{2}-\d{2}/.test(v || '') ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : (v || ''));
  const nombreDe = (lista, id) => ((Array.isArray(S[lista]) ? S[lista] : []).find(x => x && x.id === id) || {});
  // Plata que mueve saldos de cuentas: los negocios van aparte de las finanzas personales.
  const conSaldo = k => CMRedBajas.esPrincipal(k) && !k.startsWith('negocios');
  // Nombre del libro, negocio, trimestre, proyecto o rutina donde estaba (en S o entre lo pendiente). En metas del mes, sección y mes.
  function dondeEstaba(k, vivos) {
    const p = padreDe(k), [clave, id, mes] = k.split('|');
    if (clave === 'monthlyGoals') return (id === 'ia' ? 'IA' : id.charAt(0).toUpperCase() + id.slice(1)) + ' · ' + mes.slice(5) + '/' + mes.slice(0, 4);
    const x = p ? vivos.get(p) || (pendientes[p] || {}).r : clave === 'routineLog' && nombreDe('routines', id);
    const nombre = x ? CMRedBajas.titulo(x) : '';
    return nombre ? 'En «' + nombre + '»' : '';
  }
  function datos(k, it, vivos) {
    const t = CMRedBajas.resumen([k]).replace(/^1 /, ''), tipo = t.charAt(0).toUpperCase() + t.slice(1), r = it.r;
    if (!r) return { tipo, nombre: it.l || 'Sin detalle', fecha: '', monto: '', extra: dondeEstaba(k, vivos) };
    const nombre = CMRedBajas.titulo(r);
    const tarjeta = r.cardId ? nombreDe('cards', r.cardId).name : '';
    const traspaso = r.from && r.to ? [nombreDe('accounts', r.from).name, nombreDe('accounts', r.to).name].filter(Boolean).join(' → ') : '';
    const importe = typeof r.amount === 'number' ? r.amount : r.monto;
    const v = typeof importe === 'number' ? importe : typeof r.balance === 'number' ? r.balance : null;
    const moneda = r.currency || r.moneda || nombreDe('accounts', r.accountId || r.from).currency || 'ARS';
    return {
      tipo, nombre: nombre || tarjeta || traspaso || tipo,
      extra: dondeEstaba(k, vivos) || (nombre ? tarjeta || traspaso : ''),
      fecha: fecha(k.startsWith('goals|') ? String(it.en || '').slice(6) : r.date || r.fecha || r.due || r.datetime),   // en: 'goals.<día>'
      monto: v === null ? '' : (v === importe ? '' : 'Saldo ') + fmtMoney(v, moneda, Number.isInteger(v) ? 0 : 2),
    };
  }

  function tarjeta(k, i, vivos) {
    const it = pendientes[k], d = datos(k, it, vivos);
    return '<li class="sdiag-item vp-card" data-k="' + esc(k) + '" style="--i:' + Math.min(i, 8) + '">' +
      '<div class="vp-top"><span class="sdiag-chip">' + esc(d.tipo) + '</span><span class="sdiag-muted">' + esc(d.fecha) + '</span></div>' +
      '<div class="vp-nombre">' + esc(d.nombre) + '</div>' +
      (d.extra ? '<div class="sdiag-sub">' + esc(d.extra) + '</div>' : '') +
      (d.monto ? '<div class="vp-monto">' + esc(d.monto) + '</div>' : '') +
      (it.r ? '' : '<div class="sdiag-sub">No tengo la copia completa de esto. Se puede traer desde «Historial y restaurar».</div>') +
      '<div class="sdiag-actions vp-botones">' +
        (it.r ? '<button type="button" class="sdiag-btn vp-rec">Recuperar</button>' : '<button type="button" class="sdiag-btn vp-hist">Abrir «Historial y restaurar»</button>') +
        '<button type="button" class="sdiag-btn sdiag-btn-sec vp-yo">Lo borré yo</button>' +
      '</div></li>';
  }

  function pintar() {
    if (!ov) return;
    const claves = Object.keys(pendientes).sort((a, b) => (pendientes[b].at || 0) - (pendientes[a].at || 0));
    const todas = claves.filter(k => pendientes[k].r), vivos = CMRedBajas.ids(S);
    ov.querySelector('.vp-body').innerHTML =
      (claves.length
        ? '<p class="sdiag-intro">Esto estaba guardado en la nube y ya no está. Si no lo borraste vos, recuperalo.' +
          (claves.some(conSaldo) ? ' Los saldos no se cambian solos: después revisá el de la cuenta relacionada.' : '') + '</p>' +
          '<ul class="sdiag-list">' + claves.map((k, i) => tarjeta(k, i, vivos)).join('') + '</ul>'
        : '<p class="sdiag-intro">No queda nada pendiente.</p>') +
      '<div class="sdiag-actions vp-pie">' +
        (todas.length > 1 ? '<button type="button" class="sdiag-btn vp-todo">Recuperar todo (' + todas.length + ')</button>' : '') +
        '<button type="button" class="sdiag-btn sdiag-btn-sec vp-hist">Historial y restaurar</button>' +
      '</div>';
    ov.querySelector('.vp-msg').textContent = aviso;
  }

  function ocupar(texto) {
    ocupado = true; aviso = texto;
    ov.querySelectorAll('.vp-body button').forEach(b => { b.disabled = true; });
    ov.querySelector('.vp-msg').textContent = texto;
  }
  function liberar() { ocupado = false; pintar(); }

  function construir() {
    ov = document.createElement('div');
    ov.id = 'vp-overlay'; ov.className = 'sdiag-ov vp-ov';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Desapareció algo');
    ov.innerHTML = '<div class="sdiag-panel"><div class="sdiag-head"><h2 class="sdiag-title"><span class="vp-led" aria-hidden="true"></span>Desapareció algo</h2>' +
      '<button type="button" class="sdiag-x" aria-label="Cerrar">✕</button></div><div class="sdiag-msg vp-msg" role="status" aria-live="polite"></div><div class="vp-body"></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('.sdiag-x')) { cerrar(); return; }
      const b = e.target.closest('button'); if (!b || ocupado) return;
      const k = (b.closest('.vp-card') || { dataset: {} }).dataset.k;
      if (b.classList.contains('vp-rec')) recuperar([k]);
      else if (b.classList.contains('vp-yo')) borreYo(k);
      else if (b.classList.contains('vp-todo')) recuperar(Object.keys(pendientes).filter(x => pendientes[x].r));
      else if (b.classList.contains('vp-hist')) historial();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov.classList.contains('open')) cerrar(); });
  }
  function abrir() {
    if (!ov) construir();
    ov.classList.add('open');
    // Debajo de la pantalla de ingreso (z-index en styles.css): con ella puesta no se le saca el foco.
    if (!document.getElementById('login-screen')) ov.querySelector('.sdiag-x').focus();
  }
  function cerrar() { if (ov) ov.classList.remove('open'); }

  // Al arrancar: en silencio y solo con sesión confirmada. Desde el aviso: se abre siempre y dice lo que pasa.
  async function revisar(porAviso) {
    try {
      if (ocupado || window._ventanaEspera || (!porAviso && _lastSyncedSavedAt === null)) return;
      if (porAviso) { aviso = 'Buscando…'; abrir(); pintarEspera(); }
      let items = await leer();
      let confirmado = false;
      if (Object.keys(items).length) {
        confirmado = await alDia();
        if (confirmado) items = await leer();
      }
      if (ocupado) return;
      pendientes = items;
      aviso = '';
      if (confirmado) { const hay = CMRedBajas.ids(S); sacar(Object.keys(pendientes).filter(k => hay.has(k))); }   // lo que ya volvió
      else if (Object.keys(pendientes).length) aviso = SIN_NUBE;
      if (Object.keys(pendientes).length) abrir();
      else if (!porAviso) return;
      pintar();
    } catch (e) {
      console.warn('[vigia] no se pudo leer lo pendiente:', e && (e.code || e.name));
      if (porAviso && ov) ov.querySelector('.vp-msg').textContent = 'No pude leer lo que falta. Revisá la conexión y probá de nuevo.';
    }
  }
  function pintarEspera() { ov.querySelector('.vp-body').innerHTML = ''; ov.querySelector('.vp-msg').textContent = aviso; }

  // Aviso tocado: '#recuperar' en la URL (app cerrada) o mensaje del SW (app abierta). Mismo enganche que foco.js:
  // aplicarAccionPendiente() la llama app.js al final de _initApp().
  if (location.hash === DESTINO) { desdeAviso = true; history.replaceState(null, '', location.pathname + location.search); }
  const enganchar = () => {
    const orig = window.aplicarAccionPendiente;
    window.aplicarAccionPendiente = function () {
      if (typeof orig === 'function') orig.apply(this, arguments);
      arrancada = true;
      revisar(desdeAviso);
    };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enganchar); else enganchar();
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data;
    if (!m || m.tipo !== 'abrir-destino' || !String(m.url || '').endsWith(DESTINO)) return;
    if (arrancada) revisar(true); else desdeAviso = true;
  });

  return { open: () => revisar(true), close: cerrar, recuperar };
})();
