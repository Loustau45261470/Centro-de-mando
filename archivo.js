/* ══════════════════════════════════════════════════════════════════════════
   ARCHIVO HISTÓRICO — mantiene el documento de estado lejos del techo de
   Firestore (1 MiB por documento).

   El estado entero (S) viaja como UN string en UN documento. Las claves
   históricas crecen para siempre y nunca se podan: el día que el documento
   toca el techo, Firestore RECHAZA la escritura completa — no se degrada
   suave, se pierde todo lo cargado desde el último guardado.

   Este módulo generaliza el `archivarAno()` que ya existía en app.js (que
   solo movía routineLog y había que llamarlo a mano desde la consola):
     · mide el peso real por clave,
     · mueve los años cerrados a documentos `archive_<año>`,
     · avisa solo cuando hace falta,
     · deja los datos archivados legibles bajo demanda.

   REGLA CENTRAL: lo archivado NUNCA vuelve a S. Si volviera, la próxima
   escritura re-inflaría el documento y estaríamos igual. Las vistas que
   necesiten historia vieja la piden con CMArchivo.cargar(año).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // Los tres topes se miden contra lo que REALMENTE se escribe en el documento: el `stateZ` (gzip + base64) cuando el
  // guardado va comprimido, o los bytes UTF-8 del JSON si no se puede comprimir (ver medirEscrito y _fbDoSave en app.js).
  const LIMITE  = 1048576;   // techo duro de Firestore por documento
  const AVISO   = 0.60;      // desde acá aparece el aviso de espacio (S2, 21/12: antes 0.63; más margen para decidir con tiempo)
  const BLOQUEO = 900000;    // BYTES ESCRITOS desde acá no se escribe: el write fallaría y perderíamos el cambio (margen bajo el 1 MiB real)

  // Claves históricas: append-only, de alto volumen y que casi nunca se leen enteras.
  // Deliberadamente NO se archivan los calendarios ni los días de hábitos (pesan
  // pocos bytes por día) ni presupuestos/objetivos (se consultan hacia atrás seguido).
  const CLAVES = [
    { k: 'routineLog',      tipo: 'grupos',   label: 'sesiones de entrenamiento' },
    { k: 'workoutLog',      tipo: 'porFecha', label: 'días de gimnasio' },
    { k: 'transactions',    tipo: 'lista',    label: 'movimientos de dinero' },
    { k: 'goals',           tipo: 'porFecha', label: 'metas del día' },
    { k: 'dayPlan',         tipo: 'porFecha', label: 'planificaciones del día' },
    { k: 'dayPlanner',      tipo: 'porFecha', label: 'planificaciones viejas' },
    { k: 'sleepLog',        tipo: 'porFecha', label: 'registros de sueño' },
    { k: 'pomodoroHistory', tipo: 'lista',    label: 'sesiones de foco' },
    { k: 'nwHistory',       tipo: 'lista',    label: 'puntos de patrimonio' },
    { k: 'accountHistory',  tipo: 'lista',    label: 'saldos de cuentas' },
  ];

  const esDelAnio = (fecha, anio) => String(fecha || '').slice(0, 4) === String(anio);
  const pesar = o => { try { return new TextEncoder().encode(JSON.stringify(o)).length; } catch (e) { return 0; } };   // bytes UTF-8, como cuenta Firestore
  const fmtKB = b => b >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : Math.round(b / 1024) + ' KB';
  const listo = () => typeof S !== 'undefined' && S && Object.keys(S).length > 5;
  const tipoDe = k => (CLAVES.find(c => c.k === k) || {}).tipo;

  // ── Partir una clave en {dentro, fuera} según el año ────────────────────────
  function partir(valor, tipo, anio) {
    if (tipo === 'porFecha') {
      const dentro = {}, fuera = {};
      Object.keys(valor || {}).forEach(f => { (esDelAnio(f, anio) ? dentro : fuera)[f] = valor[f]; });
      return { dentro, fuera, n: Object.keys(dentro).length };
    }
    if (tipo === 'lista') {
      const dentro = [], fuera = [];
      (valor || []).forEach(e => { (esDelAnio(e && e.date, anio) ? dentro : fuera).push(e); });
      return { dentro, fuera, n: dentro.length };
    }
    // grupos: { idGrupo: [ {date, ...} ] }
    const dentro = {}, fuera = {};
    let n = 0;
    Object.keys(valor || {}).forEach(id => {
      const d = [], f = [];
      (valor[id] || []).forEach(e => { (esDelAnio(e && e.date, anio) ? d : f).push(e); });
      if (d.length) { dentro[id] = d; n += d.length; }
      if (f.length) fuera[id] = f;
    });
    return { dentro, fuera, n };
  }

  // Cuántos registros de `anio` hay en un valor ya guardado (para verificar el archivo).
  function contarEn(valor, tipo, anio) {
    if (!valor) return 0;
    if (tipo === 'porFecha') return Object.keys(valor).filter(f => esDelAnio(f, anio)).length;
    if (tipo === 'lista')    return valor.filter(e => esDelAnio(e && e.date, anio)).length;
    return Object.keys(valor).reduce((acc, id) =>
      acc + (valor[id] || []).filter(e => esDelAnio(e && e.date, anio)).length, 0);
  }

  // ── Medición ───────────────────────────────────────────────────────────────
  // medir(): reparto CRUDO (JSON sin comprimir, bytes UTF-8) — sirve para ver qué clave ocupa lugar. El % que decide avisos
  // y bloqueos es el de medirEscrito().
  function medir() {
    if (!listo()) return null;
    const total = pesar(S);
    const porClave = Object.keys(S)
      .map(k => ({ clave: k, bytes: pesar(S[k]) }))
      .sort((a, b) => b.bytes - a.bytes);
    return { total, pct: total / LIMITE, limite: LIMITE, porClave };
  }

  // Lo que ocupa de verdad el estado en el documento (comprimido si el guardado va comprimido). Es la base del % que se
  // le muestra al usuario y del banner; el bloqueo de escritura mide lo mismo en _fbDoSave.
  async function medirEscrito() {
    const m = medir();
    if (!m) return null;
    let z = null;
    try { if (typeof _estadoZ === 'function') z = await _estadoZ(JSON.stringify(S)); } catch (e) {}
    const total = z ? z.length : m.total;   // stateZ es base64: 1 byte por carácter
    return { total, pct: total / LIMITE, limite: LIMITE, crudo: m.total, comprimido: !!z, porClave: m.porClave };
  }

  // ── Medición mensual del crecimiento (S2) ──────────────────────────────────
  // Un punto por mes calendario en S._espacioHist: { m: 'AAAA-MM', z: bytes escritos, crudo: bytes sin comprimir, top: { clave: bytes } }.
  // SOLO tamaños y nombres de claves, ningún contenido. Máx. 36 puntos (el más viejo sale). Sirve para proyectar cuándo se llegaría al tope.
  const MAX_PUNTOS = 36;
  const mesDe = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

  async function medirMes(ahora) {
    if (!listo()) return false;
    const mes = mesDe(ahora instanceof Date ? ahora : new Date());
    const hist = Array.isArray(S._espacioHist) ? S._espacioHist : [];
    if (hist.some(p => p && p.m === mes)) return false;   // ya medido este mes
    const m = await medirEscrito();
    if (!m) return false;
    if ((Array.isArray(S._espacioHist) ? S._espacioHist : []).some(p => p && p.m === mes)) return false;   // otra llamada se adelantó mientras se medía
    const top = {};
    m.porClave.slice(0, 8).forEach(x => { top[x.clave] = x.bytes; });
    S._espacioHist = (Array.isArray(S._espacioHist) ? S._espacioHist : []).concat({ m: mes, z: m.total, crudo: m.crudo, top }).slice(-MAX_PUNTOS);
    // Sin saveState: arrancar sin cambios no escribe en la nube (sync-arranque-sin-cambios). El punto viaja con el próximo guardado.
    return true;
  }

  // Proyección lineal desde el primer al último punto. Necesita ≥2 puntos (null si no). Si no crece, los meses quedan en null.
  function proyeccion() {
    const h = (listo() && Array.isArray(S._espacioHist) ? S._espacioHist : [])
      .filter(p => p && /^\d{4}-\d{2}$/.test(p.m) && typeof p.z === 'number')
      .sort((a, b) => (a.m < b.m ? -1 : 1));
    if (h.length < 2) return null;
    const idx = p => parseInt(p.m.slice(0, 4), 10) * 12 + parseInt(p.m.slice(5), 10);
    const a = h[0], z = h[h.length - 1];
    const meses = idx(z) - idx(a);
    if (meses < 1) return null;
    const ritmoMes = (z.z - a.z) / meses;
    const hasta = tope => (ritmoMes > 0 ? Math.max(0, Math.round(((tope - z.z) / ritmoMes) * 10) / 10) : null);
    return { ritmoMes, mesesAl60: hasta(AVISO * LIMITE), mesesAlTope: hasta(BLOQUEO) };
  }

  // Cuánto del peso crudo ocupa de verdad en el documento (escrito / crudo; 1 si no se comprime).
  async function _factorEscrito() { const m = await medirEscrito(); return m && m.crudo ? m.total / m.crudo : 1; }

  // Años con datos archivables, del más viejo al más nuevo. Nunca el año en curso.
  function aniosArchivables() {
    if (!listo()) return [];
    const actual = new Date().getFullYear();
    const anios = new Set();
    CLAVES.forEach(({ k, tipo }) => {
      const v = S[k];
      if (!v) return;
      let fechas = [];
      if (tipo === 'porFecha') fechas = Object.keys(v);
      else if (tipo === 'lista') fechas = (v || []).map(e => e && e.date);
      else Object.keys(v).forEach(id => { (v[id] || []).forEach(e => fechas.push(e && e.date)); });
      fechas.forEach(f => {
        const a = parseInt(String(f || '').slice(0, 4), 10);
        if (a && a < actual) anios.add(a);
      });
    });
    return [...anios].sort((a, b) => a - b);
  }

  function vistaPrevia(anio) {
    if (!listo()) return null;
    const detalle = [], extracto = {};
    let items = 0;
    CLAVES.forEach(({ k, tipo, label }) => {
      if (!S[k]) return;
      const { dentro, n } = partir(S[k], tipo, anio);
      if (!n) return;
      extracto[k] = dentro;
      detalle.push({ clave: k, label, n, bytes: pesar(dentro) });
      items += n;
    });
    return { anio, items, bytes: pesar(extracto), detalle, extracto };
  }

  // ── Archivar (destructivo sobre S: el orden de los pasos es la seguridad) ───
  const _cache = {};

  async function archivar(anio, opts) {
    opts = opts || {};
    // Cerrado hasta que las pantallas lean diario + archivo (S4): archivar hoy sacaría el año de la vista.
    if (!window.CMArchivo || !window.CMArchivo.habilitado) {
      console.warn('[archivo] archivar está cerrado hasta que las pantallas lean lo archivado');
      if (typeof showToast === 'function') showToast('El archivo por año todavía no está listo: no se movió nada');
      return { ok: false, motivo: 'cerrado' };
    }
    anio = parseInt(anio, 10);
    const actual = new Date().getFullYear();
    if (!anio || anio >= actual) {
      console.warn('[archivo] año inválido:', anio, '— nunca el año en curso');
      return { ok: false, motivo: 'anio-invalido' };
    }
    const prev = vistaPrevia(anio);
    if (!prev || !prev.items) return { ok: false, motivo: 'sin-datos' };
    const k = await _factorEscrito();   // lo que se libera EN EL DOCUMENTO es menos que los bytes crudos cuando el guardado va comprimido

    if (!opts.sinConfirmar) {
      const lineas = prev.detalle.map(d => '· ' + d.n + ' ' + d.label).join('\n');
      if (!confirm(
        'Guardar ' + anio + ' en el archivo:\n' + lineas + '\n\n' +
        'Son unos ' + fmtKB(prev.bytes * k) + ' que salen del documento principal.\n' +
        'Los datos NO se borran: quedan guardados aparte y se pueden consultar.\n\n¿Seguimos?'
      )) return { ok: false, motivo: 'cancelado' };
    }

    const ref = _db.collection('appdata').doc('archive_' + anio);

    // 1) Combinar con lo que ya hubiera de ese año: archivar dos veces no puede
    //    pisar la tanda anterior.
    let previo = {};
    try {
      const d = await ref.get();
      if (d.exists) previo = d.data() || {};
    } catch (e) {
      console.error('[archivo] no se pudo leer el archivo existente, se aborta sin tocar nada:', e.code || e.message);
      if (typeof showToast === 'function') showToast('⚠️ No se pudo leer el archivo de ' + anio + ' — no se movió nada', 8000);
      return { ok: false, motivo: 'lectura-fallida' };
    }

    const payload = { anio, archivadoEl: Date.now() };
    CLAVES.forEach(({ k, tipo }) => {
      const nuevo = prev.extracto[k];
      const viejo = previo[k];
      if (!nuevo && !viejo) return;
      if (!viejo) { payload[k] = nuevo; return; }
      if (!nuevo) { payload[k] = viejo; return; }
      if (tipo === 'lista') {
        const vistos = new Set((viejo || []).map(e => e && e.id).filter(Boolean));
        payload[k] = (viejo || []).concat((nuevo || []).filter(e => !e || !e.id || !vistos.has(e.id)));
      } else if (tipo === 'porFecha') {
        payload[k] = Object.assign({}, viejo, nuevo);
      } else {
        const out = Object.assign({}, viejo);
        Object.keys(nuevo).forEach(id => {
          const vistos = new Set((out[id] || []).map(e => e && e.id).filter(Boolean));
          out[id] = (out[id] || []).concat(nuevo[id].filter(e => !e || !e.id || !vistos.has(e.id)));
        });
        payload[k] = out;
      }
    });

    // 2) Escribir el archivo PRIMERO. Si falla, S queda intacto.
    try {
      await ref.set(payload);
    } catch (e) {
      console.error('[archivo] falló la escritura, no se tocó ningún dato:', e.code || e.message);
      if (typeof showToast === 'function') showToast('⚠️ No se pudo guardar el archivo de ' + anio + ' — no se borró nada', 8000);
      return { ok: false, motivo: 'escritura-fallida' };
    }

    // 3) Releer y comprobar que quedó COMPLETO antes de podar. Podar contra un
    //    archivo incompleto sería pérdida de datos irreversible.
    try {
      const check = await ref.get();
      const guardado = check.exists ? (check.data() || {}) : {};
      const faltan = prev.detalle.filter(d => contarEn(guardado[d.clave], tipoDe(d.clave), anio) < d.n);
      if (faltan.length) {
        console.error('[archivo] el archivo quedó incompleto, NO se poda nada:', faltan);
        if (typeof showToast === 'function') showToast('⚠️ El archivo quedó incompleto — no se borró nada', 8000);
        return { ok: false, motivo: 'verificacion-fallida', faltan };
      }
    } catch (e) {
      console.error('[archivo] no se pudo verificar el archivo, NO se poda nada:', e.code || e.message);
      if (typeof showToast === 'function') showToast('⚠️ No se pudo verificar el archivo — no se borró nada', 8000);
      return { ok: false, motivo: 'verificacion-fallida' };
    }

    // 4) Recién ahora: podar S y guardar por el flujo normal (saveState → _fbSave).
    CLAVES.forEach(({ k, tipo }) => {
      if (!S[k] || !prev.extracto[k]) return;
      const { fuera } = partir(S[k], tipo, anio);
      S[k] = fuera;
    });
    _cache[anio] = payload;
    // Guardado NORMAL (sin forzar): con la nube sin cambios respecto del ancestro no hay merge y se sube lo podado (el merge profundo
    // respeta un borrado local cuando la nube no cambio); si otro dispositivo escribio en el medio, se combina en vez de pisar.
    // Forzar escribia con la intencion de pisar todo (D1.1: el forzado ahora va por la transaccion, pero la poda no lo necesita).
    if (typeof saveState === 'function') saveState();

    const despues = await medirEscrito();
    if (typeof showToast === 'function') {
      showToast('✅ ' + anio + ' guardado en el archivo · ' + fmtKB(prev.bytes * k) + ' liberados', 7000);
    }
    console.log('[archivo] ' + anio + ' archivado:', prev.items, 'registros,', fmtKB(prev.bytes),
                '→ documento ahora en', despues ? Math.round(despues.pct * 100) + '%' : '?');
    _descartado = false;
    _pintarBanner(false);
    return { ok: true, anio, items: prev.items, bytes: prev.bytes };
  }

  // ── Lectura bajo demanda (NUNCA vuelve a S) ────────────────────────────────
  async function cargar(anio) {
    anio = parseInt(anio, 10);
    if (_cache[anio]) return _cache[anio];
    try {
      const d = await _db.collection('appdata').doc('archive_' + anio).get();
      if (!d.exists) return null;
      _cache[anio] = d.data() || {};
      return _cache[anio];
    } catch (e) {
      console.warn('[archivo] cargar', anio, e.code || e.message);
      return null;
    }
  }
  function obtener(clave, anio) {
    const a = _cache[parseInt(anio, 10)];
    return a ? (a[clave] || null) : null;
  }
  async function aniosArchivados() {
    try {
      const q = await _db.collection('appdata').get();
      return q.docs.map(d => d.id)
        .filter(id => id.startsWith('archive_'))
        .map(id => parseInt(id.slice(8), 10))
        .filter(Boolean).sort();
    } catch (e) { return []; }
  }

  // ── Aviso en pantalla ──────────────────────────────────────────────────────
  const style = document.createElement('style');
  style.textContent = [
    '#archivo-banner{position:fixed;left:12px;right:12px;bottom:calc(var(--nav-h,64px) + 12px);z-index:8800;',
    '  display:none;align-items:center;gap:10px;padding:11px 13px;border-radius:11px;',
    '  background:linear-gradient(180deg,rgba(16,13,6,.97),rgba(10,8,4,.98));',
    '  border:1px solid var(--warn);box-shadow:0 10px 34px rgba(0,0,0,.5);',
    '  font-size:var(--fs-13);color:var(--ts);animation:arcIn .22s ease-out}',
    '#archivo-banner.crit{border-color:var(--danger);background:linear-gradient(180deg,rgba(22,8,10,.97),rgba(12,5,6,.98))}',
    '#archivo-banner.abierto{display:flex}',
    '#archivo-banner .ab-txt{flex:1;min-width:0;line-height:1.4}',
    '#archivo-banner .ab-txt b{color:var(--tp);font-weight:700}',
    '#archivo-banner button{flex-shrink:0;padding:7px 11px;border-radius:8px;cursor:pointer;',
    '  font-family:var(--mono);font-size:var(--fs-12-5);font-weight:700;letter-spacing:.02em;',
    '  background:var(--warn);border:none;color:#0a0800}',
    '#archivo-banner.crit button{background:var(--danger);color:#fff}',
    '#archivo-banner .ab-x{background:none;border:1px solid var(--border);color:var(--tt);padding:7px 9px}',
    '@keyframes arcIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@media (prefers-reduced-motion: reduce){#archivo-banner{animation:none}}',
  ].join('\n');
  document.head.appendChild(style);

  let _banner = null, _descartado = false;

  function _crearBanner() {
    if (_banner && document.body.contains(_banner)) return _banner;
    _banner = document.createElement('div');
    _banner.id = 'archivo-banner';
    _banner.setAttribute('role', 'status');
    document.body.appendChild(_banner);
    return _banner;
  }

  async function _pintarBanner(critico) {
    const m = await medirEscrito();   // el % es sobre lo que se escribe (comprimido), no sobre el JSON crudo
    if (!m) return;
    if (!critico && (m.pct < AVISO || _descartado)) {
      if (_banner) _banner.classList.remove('abierto');
      return;
    }
    const b = _crearBanner();
    const pct = Math.round(m.pct * 100);
    b.classList.toggle('crit', !!critico);

    const cabeza = critico
      ? '<b>No se puede guardar en la nube: el espacio está lleno (' + pct + '%).</b> Tus datos están a salvo en este dispositivo. '
      : '<b>El espacio de guardado está al ' + pct + '%.</b> ';

    // Sin oferta de «Archivar <año>» (21/12, S1): mientras las pantallas no lean lo archivado, mover un año lo haría desaparecer
    // de la vista. El aviso queda; el archivo por año llega solo, sin que haya que decidir nada acá.
    b.innerHTML = '<div class="ab-txt">' + cabeza +
      'No falta nada: todos tus datos siguen guardados y a la vista. El archivo por año, que libera espacio sin esconder nada, está en preparación.</div>' +
      '<button class="ab-x" type="button">Cerrar</button>';
    b.querySelector('.ab-x').onclick = () => { _descartado = true; b.classList.remove('abierto'); };
    b.classList.add('abierto');
  }

  // La llama el guard de tamaño de app.js cuando una escritura queda bloqueada.
  function alertaCritica() { _descartado = false; _pintarBanner(true); }
  function revisarUmbral()  { _pintarBanner(false); }

  // Chequeo al arrancar: espera a que el estado esté poblado, sin tocar el arranque.
  let _intentos = 0;
  const _esperar = setInterval(() => {
    if (++_intentos > 40) { clearInterval(_esperar); return; }   // ~40s y desiste
    if (!listo()) return;
    clearInterval(_esperar);
    setTimeout(() => { revisarUmbral(); medirMes().catch(() => {}); }, 2500);   // que no pelee con el render inicial
  }, 1000);

  window.CMArchivo = {
    medir, medirEscrito, aniosArchivables, vistaPrevia, archivar, cargar, obtener,
    aniosArchivados, revisarUmbral, alertaCritica, medirMes, proyeccion, LIMITE, BLOQUEO, AVISO, CLAVES,
  };

  // Consola: espacio() muestra qué ocupa lugar, de mayor a menor.
  window.espacio = async function () {
    const m = await medirEscrito();
    if (!m) { console.warn('El estado todavía no cargó.'); return; }
    console.log('Documento: ' + fmtKB(m.total) + ' de ' + fmtKB(LIMITE) + ' (' + Math.round(m.pct * 100) + '%)' +
                (m.comprimido ? ' — comprimido; sin comprimir son ' + fmtKB(m.crudo) : ''));
    console.table(m.porClave.slice(0, 15).map(x => ({ clave: x.clave, 'peso sin comprimir': fmtKB(x.bytes) })));
    console.log('Años que se pueden archivar:', aniosArchivables().join(', ') || 'ninguno');
    return m;
  };
})();
