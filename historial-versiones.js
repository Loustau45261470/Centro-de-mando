'use strict';
// ════════════════════════════════════════════════════════════════════════
// HISTORIAL Y RESTAURAR — pantalla para elegir una versión anterior de los datos por fecha/hora y recuperarla,
// sin consola. Lee el índice liviano appdata/snapidx (lo mantienen _saveSnap y _maybeBackup en app.js) y recién
// al tocar una versión baja ese documento y lo compara contra lo que hay ahora.
//   snapidx = { items: [{ id: 'snap_<ms>' | 'bak_<fecha>', t: ms, dev: dispositivo, n: cantidad de datos }], rebuilt?: true }
// Dos acciones, ambas con confirmación y con una copia previa de lo actual (snap_<ahora>, dev 'antes de restaurar'):
//   "Recuperar lo que falta" → _merge3(undefined, versión, actual): lo actual + lo que la versión tenía y hoy no está.
//   "Volver a esta versión"  → reemplazo exacto (igual que restaurarSnap).
// API: CMHistorial.open() / .close() / .indice()  (indice() la usa _saveSnap para la retención).
// ════════════════════════════════════════════════════════════════════════
window.CMHistorial = (() => {
  const esc = s => (typeof escHtml === 'function' ? escHtml(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  const p2 = n => String(n).padStart(2, '0');
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const diaCorto = ts => { const d = new Date(ts); return DIAS[d.getDay()] + ' ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1); };
  const horaDe = ts => { const d = new Date(ts); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  const fmtD = iso => (/^\d{4}-\d{2}-\d{2}/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const col = () => _db.collection('appdata');
  const FV = () => firebase.firestore.FieldValue;
  const metrica = st => { try { return _dataMetric(st); } catch (e) { return 0; } };

  // ── Índice ────────────────────────────────────────────────────────────
  // Si el índice nunca se armó por completo (no existe, o solo tiene lo escrito desde que existe), se reconstruye UNA vez
  // leyendo los snap_/bak_ que haya y se deja marcado; después alcanza con leer ese documento chico.
  async function indice() {
    const ref = col().doc('snapidx');
    const d = await ref.get();
    const data = d.exists ? (d.data() || {}) : {};
    const items = arr(data.items).filter(i => i && i.id);
    if (data.rebuilt === true) return items;
    const docId = firebase.firestore.FieldPath.documentId();
    const tengo = new Set(items.map(i => i.id));
    const nuevos = [];
    for (const [pre, fin] of [['snap_', 'snap`'], ['bak_', 'bak`']]) {
      const q = await col().where(docId, '>=', pre).where(docId, '<', fin).get();
      for (const x of q.docs) {
        if (!x.id.startsWith(pre) || tengo.has(x.id)) continue;
        const v = x.data() || {};
        const t = pre === 'snap_' ? (parseInt(x.id.slice(5)) || v.savedAt || 0) : (v.savedAt || Date.parse(x.id.slice(4) + 'T12:00:00') || 0);
        let n = 0; try { n = metrica(JSON.parse(await _docStateRaw(v))); } catch (e) {}   // state o stateZ (comprimido)
        nuevos.push({ id: x.id, t, dev: v._dev || '', n });
      }
    }
    const upd = { rebuilt: true };
    if (nuevos.length) upd.items = FV().arrayUnion(...nuevos);
    await ref.set(upd, { merge: true });
    return items.concat(nuevos);
  }

  // ── Comparación (qué cambia entre una versión vieja y lo de ahora) ──────
  const montoFmt = m => (typeof m === 'number' ? '$' + m.toLocaleString('es-AR') : '');
  const aplanarProyectos = (nodos, tab, out) => {
    arr(nodos).forEach(n => { if (!n || typeof n !== 'object') return; out.push({ k: tab + '|' + n.id, l: n.label }); aplanarProyectos(n.children, tab, out); });
    return out;
  };
  // Cada sección: nombre en lenguaje del usuario, claves de primer nivel que cubre y cómo sacar sus ítems (k = clave estable).
  const SECCIONES = [
    { nombre: 'Tareas', claves: ['goals'], ext: st => {
      const o = []; const g = obj(st.goals);
      Object.keys(g).forEach(f => arr(g[f]).forEach(x => o.push({ k: f + '|' + (x && x.id != null ? x.id : x && x.text), l: x && x.text, f })));
      return o; } },
    { nombre: 'Movimientos', claves: ['transactions'], ext: st => arr(st.transactions).map(t => ({ k: t && t.id, l: t && t.name, f: t && t.date, x: montoFmt(t && t.amount) })) },
    { nombre: 'Notas', claves: ['notas'], ext: st => arr(st.notas).map(n => ({ k: n && n.id, l: n && (n.titulo || n.texto), f: n && n.fecha })) },
    { nombre: 'Principios', claves: ['principios'], ext: st => arr(obj(st.principios).principios).map(p => ({ k: p && p.id, l: p && p.enunciado })) },
    { nombre: 'Libros', claves: ['libros'], ext: st => arr(obj(st.libros).items).map(b => ({ k: b && b.id, l: b && b.titulo })) },
    { nombre: 'Ideas, frases y cosas por aplicar de libros', claves: [], ext: st => {
      const o = [];
      arr(obj(st.libros).items).forEach(b => ['notas', 'frases', 'aplicar'].forEach(p => arr(b && b[p]).forEach(x => o.push({ k: (b && b.id) + '|' + p + '|' + (x && x.id), l: x && (x.titulo || x.texto), f: x && x.fecha }))));
      return o; } },
    { nombre: 'Objetivos trimestrales', claves: ['quarterlyObjectives'], ext: st => {
      const o = [];
      arr(obj(st.quarterlyObjectives).periods).forEach(p => arr(p && p.objectives).forEach(x => o.push({ k: (p && p.id) + '|' + (x && x.id), l: x && x.text })));
      return o; } },
    { nombre: 'Proyectos', claves: ['proyectos'], ext: st => {
      const o = []; const pr = obj(st.proyectos);
      Object.keys(pr).forEach(tab => aplanarProyectos(pr[tab], tab, o));
      return o; } },
    { nombre: 'Días de hábitos', claves: ['habitTrackers'], ext: st => {
      const o = []; const ht = obj(st.habitTrackers);
      Object.keys(ht).forEach(tab => arr(ht[tab]).forEach(h => Object.keys(obj(h && h.days)).forEach(dia => o.push({ k: tab + '|' + (h && h.id) + '|' + dia, l: h && h.name, f: dia }))));
      return o; } },
  ];
  // Nombres de las demás secciones (las que solo se avisan como "cambió").
  const NOMBRE = {
    routineLog: 'Historial de rutinas', workoutLog: 'Registro de entrenamientos', activeRtnSession: 'Sesión de gimnasio en curso',
    routines: 'Rutinas', exerciseHistory: 'Historial de ejercicios', exerciseLibrary: 'Biblioteca de ejercicios',
    accounts: 'Cuentas', tomorrowGoals: 'Tareas de mañana', sleepLog: 'Sueño', bodyWeight: 'Peso', nwHistory: 'Patrimonio',
    subscriptions: 'Suscripciones', wishlist: 'Objetivos de compra', budgets: 'Presupuesto', negocios: 'Negocios', radar: 'Radar',
    pomodoroHistory: 'Pomodoros', finObjectives: 'Objetivos de ahorro', studyCalendar: 'Calendario de estudio',
  };

  function detalle(items) {
    const sh = items.slice(0, 3).map(i => {
      const meta = [i.x, i.f ? fmtD(i.f) : ''].filter(Boolean).join(', ');
      const l = String(i.l == null ? '' : i.l); const corto = l.length > 40 ? l.slice(0, 40) + '…' : l;
      return "'" + corto + "'" + (meta ? ' (' + meta + ')' : '');
    });
    if (items.length <= 3) return sh.join(', ');
    const fs = items.map(i => fmtD(i.f)).filter(Boolean).sort();
    if (!fs.length) return '';
    return fs[0] === fs[fs.length - 1] ? fs[0] : 'del ' + fs[0] + ' al ' + fs[fs.length - 1];
  }

  // Devuelve { lineas: [{ txt, tipo: 'falta'|'extra'|'otro' }], hayFalta, igual }.
  function comparar(vieja, actual) {
    const lineas = []; let hayFalta = false;
    const cubiertas = new Set();
    SECCIONES.forEach(s => {
      s.claves.forEach(c => cubiertas.add(c));
      const a = new Map(), b = new Map();
      s.ext(actual).forEach(i => { if (i.k != null) a.set(String(i.k), i); });
      s.ext(vieja).forEach(i => { if (i.k != null) b.set(String(i.k), i); });
      const faltan = [...b].filter(([k]) => !a.has(k)).map(([, i]) => i);
      const sobran = [...a].filter(([k]) => !b.has(k)).map(([, i]) => i);
      if (faltan.length) {
        hayFalta = true;
        const d = detalle(faltan);
        lineas.push({ tipo: 'falta', txt: s.nombre + ': ' + faltan.length + (faltan.length === 1 ? ' que hoy no está' : ' que hoy no están') + (d ? ' (' + d + ')' : '') });
      }
      if (sobran.length) {
        const d = detalle(sobran);
        lineas.push({ tipo: 'extra', txt: s.nombre + ': esa versión no tiene ' + sobran.length + ' que cargaste después' + (d ? ' (' + d + ')' : '') });
      }
      if (!faltan.length && !sobran.length && s.claves.some(c => JSON.stringify(vieja[c]) !== JSON.stringify(actual[c]))) {
        lineas.push({ tipo: 'otro', txt: s.nombre + ': algunos datos son distintos' });
      }
    });
    const otras = [];
    new Set([...Object.keys(vieja), ...Object.keys(actual)]).forEach(k => {
      if (k.charAt(0) === '_' || cubiertas.has(k)) return;
      if (JSON.stringify(vieja[k]) !== JSON.stringify(actual[k])) otras.push(k);
    });
    const conNombre = otras.filter(k => NOMBRE[k]).map(k => NOMBRE[k]);
    conNombre.forEach(n => lineas.push({ tipo: 'otro', txt: n + ': cambió' }));
    if (otras.length > conNombre.length) lineas.push({ tipo: 'otro', txt: 'Otros datos: cambiaron' });
    return { lineas, hayFalta, igual: lineas.length === 0 };
  }

  // ── Panel ──────────────────────────────────────────────────────────────
  let ov = null, body = null, previo = null;
  const rotulo = e => diaCorto(e.t) + ' · ' + horaDe(e.t) + (e.dev && e.dev !== 'antes de restaurar' ? ' · ' + e.dev : '');
  const tipoDe = e => (String(e.id).startsWith('bak_') ? 'copia diaria' : e.dev === 'antes de restaurar' ? 'antes de restaurar' : 'guardado');
  // Cantidad de registros (tareas, movimientos, días de hábitos…): una versión con muchos menos que las vecinas delata una pisada.
  const regs = n => (Number(n) === 1 ? '1 registro' : Number(n || 0).toLocaleString('es-AR') + ' registros');
  const errAmable = () => '<p class="sdiag-muted">No se pudo leer el historial. Revisá la conexión y probá de nuevo.</p>';

  async function pintarLista() {
    hudCarga(body, 'Cargando versiones…', 4);
    let items;
    try { items = await indice(); } catch (e) { console.warn('[historial]', e.code || e.message); body.innerHTML = errAmable(); return; }
    hudLit(body);
    items = items.filter(i => i && i.t).sort((a, b) => b.t - a.t);
    let html = '<p class="sdiag-intro">Elegí una fecha para ver qué tenías en ese momento y recuperarlo. Antes de cambiar nada se guarda una copia de lo que tenés ahora, así siempre se puede deshacer.</p>' +
      '<h3 class="sdiag-h">Ahora</h3><ul class="sdiag-list"><li class="sdiag-item hv-ahora"><div class="sdiag-row"><span class="sdiag-what">Ahora</span><span class="hv-tag">lo que tenés en pantalla</span></div>' +
      '<div class="sdiag-sub">' + esc(regs(metrica(S))) + '</div></li></ul>';
    if (!items.length) html += '<p class="sdiag-muted">Todavía no hay versiones anteriores guardadas.</p>';
    let dia = '';
    items.forEach(e => {
      const dk = new Date(e.t).toDateString();
      if (dk !== dia) { if (dia) html += '</ul>'; dia = dk; html += '<h3 class="sdiag-h">' + esc(diaCorto(e.t)) + '</h3><ul class="sdiag-list">'; }
      html += '<li><button type="button" class="sdiag-item hv-item" data-id="' + esc(e.id) + '"><span class="sdiag-what">' + esc(rotulo(e)) + '</span><span class="hv-tag">' + esc(tipoDe(e)) + '</span>' + (e.n != null ? '<span class="sdiag-sub hv-regs">' + esc(regs(e.n)) + '</span>' : '') + '</button></li>';
    });
    if (dia) html += '</ul>';
    body.innerHTML = html;
    body.querySelectorAll('.hv-item').forEach(b => b.addEventListener('click', () => {
      const e = items.find(x => x.id === b.dataset.id); if (e) pintarDetalle(e);
    }));
  }

  async function pintarDetalle(e) {
    body.innerHTML = '<p class="sdiag-muted">Abriendo esa versión…</p>';
    let ver = null, raw = null;
    try {
      const d = await col().doc(e.id).get();
      raw = d.exists && d.data() ? await _docStateRaw(d.data()) : null;   // state o stateZ (comprimido)
      ver = raw ? JSON.parse(raw) : null;
    } catch (err) { console.warn('[historial]', err.code || err.message); body.innerHTML = errAmable() + '<button type="button" class="sdiag-btn sdiag-btn-sec hv-back">← Volver a la lista</button>'; body.querySelector('.hv-back').addEventListener('click', pintarLista); return; }
    if (!ver) {
      try { await col().doc('snapidx').set({ items: FV().arrayRemove(e) }, { merge: true }); } catch (x) {}
      body.innerHTML = '<p class="sdiag-muted">Esa versión ya no está disponible.</p><button type="button" class="sdiag-btn sdiag-btn-sec hv-back">← Volver a la lista</button>';
      body.querySelector('.hv-back').addEventListener('click', pintarLista);
      return;
    }
    const actual = JSON.parse(JSON.stringify(window.CMAnual ? CMAnual.diario(S) : S));   // los snaps son diarios: se compara diario contra diario
    const cmp = comparar(ver, actual);
    const cuando = rotulo(e);
    // Años que esa versión ya tenía archivados: viven en su documento aparte, que no cambia al recuperar una versión.
    const deEsa = (ver._archivo && Array.isArray(ver._archivo.anios) ? ver._archivo.anios : []).map(Number).filter(Boolean);
    const avisoAnios = deEsa.length ? 'Lo de ' + deEsa.join(' y ') + ' está guardado en su propio archivo: queda como está hoy, no vuelve con una versión anterior.' : '';
    body.innerHTML =
      '<button type="button" class="sdiag-btn sdiag-btn-sec hv-back">← Volver a la lista</button>' +
      '<h3 class="sdiag-h">Versión del ' + esc(cuando) + ' · ' + esc(tipoDe(e)) + '</h3>' +
      '<p class="sdiag-sub">Comparada con lo que tenés ahora:</p>' +
      (cmp.igual ? '<p class="hv-igual">Esta versión es igual a lo que tenés ahora.</p>'
        : '<ul class="sdiag-list hv-cambios">' + cmp.lineas.map(l => '<li class="sdiag-item hv-l-' + l.tipo + '">' + esc(l.txt) + '</li>').join('') + '</ul>') +
      (avisoAnios ? '<p class="sdiag-sub hv-anios">' + esc(avisoAnios) + '</p>' : '') +
      '<div class="hv-acciones sdiag-actions">' +
        '<button type="button" class="sdiag-btn hv-falta"' + (cmp.igual ? ' disabled' : '') + '>Recuperar lo que falta</button>' +
        '<button type="button" class="sdiag-btn sdiag-btn-sec hv-volver"' + (cmp.igual ? ' disabled' : '') + '>Volver a esta versión</button>' +
      '</div>' +
      '<div class="hv-confirmar" hidden></div><div class="sdiag-msg hv-msg" role="status" aria-live="polite"></div>';
    body.querySelector('.hv-back').addEventListener('click', pintarLista);
    const caja = body.querySelector('.hv-confirmar'), acc = body.querySelector('.hv-acciones'), msg = body.querySelector('.hv-msg');
    const pedir = (modo, texto, si) => {
      acc.hidden = true; caja.hidden = false;
      caja.innerHTML = '<p class="hv-texto">' + esc(texto + (avisoAnios ? ' ' + avisoAnios : '')) + '</p><div class="sdiag-actions"><button type="button" class="sdiag-btn hv-si">' + esc(si) + '</button><button type="button" class="sdiag-btn sdiag-btn-sec hv-no">Cancelar</button></div>';
      caja.querySelector('.hv-no').addEventListener('click', () => { caja.hidden = true; acc.hidden = false; });
      caja.querySelector('.hv-si').addEventListener('click', async ev => {
        ev.currentTarget.disabled = true; msg.textContent = 'Guardando una copia de lo de ahora…';
        try { await aplicar(modo, ver, raw, cuando); } catch (err) {
          console.warn('[historial]', err.code || err.message);
          msg.textContent = err.aviso || 'No se pudo recuperar (no se tocó nada). Probá de nuevo.'; if (err.aviso && typeof showToast === 'function') showToast('⚠️ ' + err.aviso, 8000); caja.hidden = true; acc.hidden = false;
        }
      });
    };
    body.querySelector('.hv-falta').addEventListener('click', () => pedir('falta',
      'Vas a sumar a lo que tenés ahora todo lo que esa versión tenía y hoy no está. No se borra nada de lo nuevo. Antes de hacerlo guardamos una copia de lo de ahora, por si querés deshacerlo.',
      'Sí, recuperar lo que falta'));
    body.querySelector('.hv-volver').addEventListener('click', () => pedir('volver',
      'Tus datos van a quedar exactamente como estaban el ' + cuando + '. Todo lo que cargaste después deja de estar (queda una copia de lo de ahora para poder deshacerlo). ¿Seguro?',
      'Sí, volver a esta versión'));
  }

  // Las escrituras previas a restaurar no pueden quedar colgadas: con tope, y si vencen o fallan no se restaura nada. Lo que se complete
  // tarde no dispara nada (la espera ya se abandonó). copia-previa-con-tope
  const TOPE = 15000, SIN_SENAL = 'Sin señal no se puede recuperar. Probá de nuevo con señal.', CAMBIO = 'Tus datos cambiaron mientras guardaba la copia: no se recuperó nada. Probá de nuevo.';
  let restaurando = false;
  const avisar = texto => Object.assign(new Error(texto), { aviso: texto });
  const conTope = p => new Promise((ok, no) => {
    const tid = setTimeout(() => no(avisar(SIN_SENAL)), TOPE);
    Promise.resolve(p).then(v => { clearTimeout(tid); ok(v); }, e => { clearTimeout(tid); no(e); });
  });
  const diarioAhora = () => window.CMAnual ? CMAnual.diario(S) : S;   // la copia «antes de restaurar» es del diario, como todo snap

  // Espera lo que se esté guardando y trae lo último de la nube, para que la copia tenga lo de los dos equipos.
  async function ponerAlDia() {
    const esperar = async () => {
      const fin = Date.now() + 2 * TOPE;
      while (_fbSaveTid || _fbSaveInProgress) { if (Date.now() > fin) throw avisar(SIN_SENAL); await new Promise(r => setTimeout(r, 200)); }
    };
    await esperar();
    // Solo si la nube tiene otra versión: volver a aplicar la que ya está no suma nada y pisaría lo que todavía esté solo en memoria.
    // Lectura directa y no por transacción (las transacciones son las de escribir). Si no se puede leer, sigue: la copia dice si hay señal.
    const d = await conTope(_DOC().get({ source: 'server' })).catch(() => null), v = d && d.exists && d.data();
    if (v && v._savedAt !== _lastSyncedSavedAt && !(v._wid && v._wid === _widActual)) await conTope(_syncOnFocus());
    await esperar();
  }

  async function guardarCopia() {
    const t = Date.now(), id = 'snap_' + t;
    const actualDiario = diarioAhora();
    const actualStr = JSON.stringify(actualDiario);
    // Comprimida como el resto de las copias (stateZ): en claro puede pasar el límite de 1 MB por documento y la copia fallaría sin restaurar nada.
    const z = typeof _estadoZ === 'function' ? await _estadoZ(actualStr) : null;
    try {
      await conTope(col().doc(id).set(Object.assign(typeof _camposEstado === 'function' ? _camposEstado(actualStr, z, false) : { state: actualStr }, { savedAt: t, _dev: 'antes de restaurar' })));
      await conTope(col().doc('snapidx').set({ items: FV().arrayUnion({ id, t, dev: 'antes de restaurar', n: metrica(actualDiario) }) }, { merge: true }));
    } catch (e) { console.warn('[historial] copia previa', e.code || e.message); throw avisar(SIN_SENAL); }
    return actualStr;
  }

  // La copia tiene que ser de lo último: si algo cambió mientras se guardaba (acá o en el otro equipo), se vuelve a empezar, una sola vez.
  async function copiaAlDia() {
    for (let intento = 0; intento < 2; intento++) {
      if (navigator.onLine === false) throw avisar(SIN_SENAL);
      await ponerAlDia();
      const actualStr = await guardarCopia();
      await ponerAlDia();
      if (JSON.stringify(diarioAhora()) === actualStr) return actualStr;
    }
    throw avisar(CAMBIO);
  }

  // «Listo» solo con la subida confirmada: lo restaurado se guarda ya mismo (sin la espera de 2 s) y, si no quedó, se deshace. subida-confirmada
  const NO_SUBIO = 'No se pudo guardar en la nube: no se recuperó y tus datos quedan como estaban. Probá de nuevo con señal.';
  const SIN_CONFIRMAR = 'No pude confirmar que se haya guardado en la nube. Acá dejé tus datos como estaban; con señal, fijate cómo quedaron antes de volver a probar.';
  // Guarda ya y dice si llegó; preguntar: sin confirmación, mirar en el servidor si igual llegó.
  async function subirYa(widAntes, preguntar) {
    clearTimeout(_fbSaveTid); _fbSaveTid = null;
    await _fbDoSave();
    const wid = _lastWriteId !== widAntes ? _lastWriteId : null;
    let subio = !!wid && _widActual === wid;
    // Confirmación perdida (la escritura llegó, la respuesta no): lo dice la nube.
    if (!subio && wid && preguntar) {
      try { const d = await conTope(_leerServidor()); subio = _lecturaDelServidor && d.exists && _linaje(d.data()).includes(wid); } catch (e) {}
      if (!subio) subio = _widActual === wid;   // la confirmación llegó mientras se preguntaba
      if (subio) _fbSave();   // que el guardado normal vea lo escrito y deje la marca de pendiente como corresponde
    }
    return { wid, subio };
  }
  const RECUPERADO_SIN_CONFIRMAR = 'No pude confirmar que se haya guardado en la nube. Lo recuperado quedó en este equipo: con señal, fijate cómo quedó.';
  async function confirmarSubida(widAntes) {
    // Volver: confirmada, no se deshace; el guardado que sigue la reconoce como propia. Si el guardado ya lo deshizo, nada que preguntar.
    const { wid, subio } = await subirYa(widAntes, !!_preForzado);
    if (subio) { _preForzado = null; return; }
    // La escritura salió, nadie la descartó y no se la ve en la nube: puede haber llegado o llegar tarde. No se afirma lo que no se sabe. sin-confirmar-no-es-no
    const dudoso = !!wid && !!_preForzado;
    _forceSaveOnce = false;
    if (_preForzado) _deshacerForzado('sin-confirmar');   // si el guardado ya lo deshizo (sin señal, cambió la nube), no se repite
    throw avisar(dudoso ? SIN_CONFIRMAR : NO_SUBIO);
  }

  // «Recuperar lo que falta»: lo que vuelve mueve el saldo solo si el saldo de hoy no lo estaba contando. Se sabe por el «resto» (saldo − movimientos):
  // igual que en la versión vieja → el borrado devolvió la plata y se ajusta; corrido justo en lo que vuelve → se perdió sin devolverla y ya cuenta;
  // otra cosa (saldo corregido a mano, datos que no cierran) → no se toca y se avisa. saldo-de-lo-recuperado
  // Las cuentas de Cartera (saldo = lectura) no se ajustan. La cuenta que vuelve trae su saldo viejo menos o más lo que quedó anotado
  // después (por id); si vuelve con plata se avisa: pudo pasarse a otra cuenta sin dejar registro y no se inventa un saldo. volvio-cuenta-con-plata
  function ajustarSaldos(actual, junto, ver) {
    const dudosas = [], vueltas = [];
    if (!Array.isArray(actual.accounts) || !Array.isArray(junto.accounts)) return { junto, dudosas, vueltas };
    const anios = new Set([actual, junto, ver].flatMap(_anualAnios).map(String));
    const [antes, despues, viejo] = [actual, junto, ver].map(st => _saldosEfectos(st, anios));
    const deHoy = new Set(actual.accounts.filter(Boolean).map(a => a.id)), deAntes = new Map((ver.accounts || []).filter(Boolean).map(a => [a.id, a]));
    const num = n => typeof n === 'number' && isFinite(n), suma = (ef, id) => ef.suma.get(id) || 0;
    junto.accounts = junto.accounts.map(a => {
      if (!a || a.carteraGen || /^cartera:/.test(String(a.fuente || ''))) return a;
      if (!deHoy.has(a.id)) {
        const posterior = num(a.balance) && ![despues, viejo].some(e => e.mal.has(a.id)) ? suma(despues, a.id) - suma(viejo, a.id) : 0;
        const saldo = posterior ? (Math.round(a.balance * 100) + posterior) / 100 : a.balance;
        if (saldo) vueltas.push('Volvió la cuenta ' + (a.name || a.id) + ' con ' + plata(saldo, a.currency) + ': revisá que esa plata no esté ya en otra cuenta.');
        return posterior ? Object.assign({}, a, { balance: saldo }) : a;
      }
      const d = suma(despues, a.id) - suma(antes, a.id);
      if (!d) return a;
      const v = deAntes.get(a.id);
      if (v && num(a.balance) && num(v.balance) && (a.ajusteTs || 0) === (v.ajusteTs || 0) && ![antes, despues, viejo].some(e => e.mal.has(a.id))) {
        const corrido = (Math.round(a.balance * 100) - suma(antes, a.id)) - (Math.round(v.balance * 100) - suma(viejo, a.id));
        if (corrido === d) return a;
        if (!corrido) return Object.assign({}, a, { balance: (Math.round(a.balance * 100) + d) / 100 });
      }
      dudosas.push(a.name || a.id);
      return a;
    });
    return { junto, dudosas, vueltas };
  }
  const plata = (n, moneda) => fmtMoney(n, moneda || 'ARS', Math.round(n * 100) % 100 ? 2 : 0);

  // Un pago a mano que vuelve, de un resumen (tarjeta y vencimiento) que en el medio pagó el débito automático, no se repone: contaba dos
  // veces. Qué resumen cubría lo dice el motor de tarjetas, nunca el parecido de importe. Si no se puede asegurar, se repone y se avisa.
  // pago-a-mano-ya-debitado
  function pagosYaDebitados(actual, junto, ver) {
    const fuera = new Set(), avisos = [], motor = window.CMTarjetas;
    const lista = x => Array.isArray(x) ? x.filter(Boolean) : [], cents = n => Math.round((+n || 0) * 100);
    const hoy = new Set(lista(actual.cardPayments).map(p => p.id)), antes = new Set(lista(ver.cardPayments).map(p => p.id));
    const falta = (card, st, pagos) => new Map(motor.pendingDues(card, lista(st.cardCharges), '1900-01-01', '2999-12-31', lista(st.cardDues), pagos).map(d => [d.dueDate, cents(d.amount)]));
    const debitado = (st, key) => lista(st.cardPayments).filter(p => p.key === key && !p.anulado).reduce((n, p) => n + cents(p.amount), 0);
    const usado = new Map(), dm = iso => String(iso || '').slice(8, 10) + '/' + String(iso || '').slice(5, 7);
    lista(junto.cardPayments).forEach(p => {
      if (!motor || p.kind !== 'manual' || p.favor || p.anulado || hoy.has(p.id) || !antes.has(p.id)) return;
      const card = lista(junto.cards).find(c => c.id === p.cardId), vieja = lista(ver.cards).find(c => c.id === p.cardId);
      if (!card || !vieja) return;
      // Qué resúmenes cubría en la versión vieja: lo que pasa a faltar si se lo saca.
      const con = falta(vieja, ver, lista(ver.cardPayments)), sin = falta(vieja, ver, lista(ver.cardPayments).filter(x => x.id !== p.id));
      const cubria = [...sin].map(([due, n]) => [due, n - (con.get(due) || 0)]).filter(x => x[1] > 0);
      const ahora = falta(card, junto, lista(actual.cardPayments));
      const pisados = cubria.filter(([due, n]) => (ahora.get(due) || 0) < n);   // otro pago posterior ya cubrió (parte de) ese resumen
      if (!pisados.length) return;
      const key = due => 'auto:' + card.id + ':' + due;
      const seguro = cubria.reduce((s, x) => s + x[1], 0) === cents(p.amount) && cubria.every(([due, n]) => debitado(actual, key(due)) - debitado(ver, key(due)) - (usado.get(key(due)) || 0) >= n);
      const cuenta = lista(junto.accounts).find(a => a.id === p.accountId);
      const cual = 'el pago de ' + plata(p.amount, cuenta && cuenta.currency) + ' del ' + dm(p.date) + ' a la tarjeta ' + (card.name || '');
      const venc = pisados.map(x => dm(x[0])).join(' y ');
      if (!seguro) { avisos.push('Repuse ' + cual + ', pero el resumen que vence el ' + venc + ' tiene además otro pago: revisá que no esté dos veces.'); return; }
      cubria.forEach(([due, n]) => usado.set(key(due), (usado.get(key(due)) || 0) + n));
      fuera.add(p.id);
      avisos.push('No repuse ' + cual + ': el débito automático ya pagó ese resumen (vence el ' + venc + ') y se habría contado dos veces.' + (cuenta ? ' Revisá el saldo de ' + cuenta.name + '.' : ''));
    });
    if (fuera.size) junto.cardPayments = junto.cardPayments.filter(p => !p || !fuera.has(p.id));
    return avisos;
  }

  // Guarda una copia de lo actual y recién después aplica. Si la copia falla, no se toca nada.
  async function aplicar(modo, ver, raw, cuando) {
    if (restaurando) return;   // doble toque
    restaurando = true;
    try { await aplicarYa(modo, ver, raw, cuando); }
    finally { restaurando = false; }
  }

  async function aplicarYa(modo, ver, raw, cuando) {
    // Sin el estado cargado no se escribe: S todavía son los valores de fábrica. recuperar-sin-estado-cargado
    if (!_estadoCargado) throw avisar('Tus datos todavía se están cargando: no se cambió nada. Probá de nuevo en un momento.');
    const actualStr = await copiaAlDia();
    let nuevo = raw, avisos = [];
    if (modo === 'falta') {
      const actual = JSON.parse(actualStr), junto = _merge3(undefined, ver, JSON.parse(actualStr));
      const pagos = pagosYaDebitados(actual, junto, ver);   // antes de mirar saldos: lo que no vuelve no los mueve
      const r = ajustarSaldos(actual, junto, ver);
      nuevo = JSON.stringify(r.junto);
      avisos = pagos.concat(r.vueltas);
      if (r.dudosas.length) avisos.push('Revisá el saldo de ' + r.dudosas.join(', ') + ': no pude saber si ya contaba lo recuperado y no lo toqué.');
    }
    // «Volver a esta versión» pisa a propósito (forzado: saltea merge y red de achique, pero escribe por la transacción).
    // «Recuperar lo que falta» solo suma: guardado normal y SIN reemplazar el ancestro (con savedAt la base pasaba a ser lo recuperado
    // y el merge siguiente tomaba la nube vieja como «bajas» y deshacía la recuperación).
    const widAntes = _lastWriteId;
    if (modo !== 'falta') { _preForzado = null; _forceSaveOnce = true; }   // una foto anterior que haya quedado no vale para esta vez
    _applyRemoteState(nuevo, modo === 'falta' ? null : Date.now());
    saveState();
    let texto = 'Listo: tus datos quedaron como el ' + cuando + '.';
    if (modo !== 'falta') await confirmarSubida(widAntes);
    else {
      // «Listo» solo con la subida confirmada. Sin confirmar no se deshace: solo suma y queda pendiente. recuperar-sin-confirmar
      const { wid, subio } = await subirYa(widAntes, true);
      const confirmado = subio || (!wid && !localStorage.getItem('_pendingCloudSave'));   // sin nada que escribir tampoco queda pendiente
      texto = [confirmado ? 'Listo: recuperé lo que faltaba de la versión del ' + cuando + '.' : '⚠️ ' + RECUPERADO_SIN_CONFIRMAR].concat(avisos).join(' ');
    }
    cerrar();
    if (typeof showToast === 'function') showToast(texto, avisos.length || texto.startsWith('⚠️') ? 20000 : 8000);
  }

  function construir() {
    ov = document.createElement('div');
    ov.id = 'hv-overlay'; ov.className = 'sdiag-ov';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Historial y restaurar');
    ov.innerHTML =
      '<div class="sdiag-panel"><div class="sdiag-head"><h2 class="sdiag-title">Historial y restaurar</h2><button type="button" class="sdiag-x" aria-label="Cerrar">✕</button></div><div class="hv-body"></div></div>';
    document.body.appendChild(ov);
    body = ov.querySelector('.hv-body');
    ov.addEventListener('click', e => { if (e.target === ov) cerrar(); });
    ov.querySelector('.sdiag-x').addEventListener('click', cerrar);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov.classList.contains('open')) cerrar(); });
  }

  function abrir() {
    try {
      if (!ov) construir();
      previo = document.activeElement;
      const tp = document.getElementById('theme-panel'); if (tp) tp.classList.remove('open');
      ov.classList.add('open');
      const sc = ov.querySelector('.sdiag-panel'); if (sc) sc.scrollTop = 0;
      ov.querySelector('.sdiag-x').focus();
      pintarLista();
    } catch (e) { console.warn('[historial]', e); }
  }
  function cerrar() {
    if (!ov) return;
    ov.classList.remove('open');
    try { if (previo && previo.focus) previo.focus(); } catch (e) {}
  }

  return { open: abrir, close: cerrar, indice, comparar };
})();
