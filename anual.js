'use strict';
/* ══════════════════════════════════════════════════════════════════════════
   ARCHIVO POR AÑO TRANSPARENTE (S4a) — window.CMAnual
   Diseño: .foreman/diseno-archivo-anual-S4.md (manda la sección «REVISIÓN tras ataque…»).

   Idea: S en memoria lleva TODO (diario + años archivados sumados). Lo que se escribe en la nube / localStorage es el
   «diario» = S sin los registros que están IDÉNTICOS en el archivo confirmado de su año.
     · diario(S)        → copia superficial de S sin lo archivado (nunca muta S salvo para anotar S._archivo.borrar).
     · conArchivo(obj)  → obj + registros archivados que no tenga, menos los borrados (lápidas). Copia, no muta obj.
   Sin años archivados (S._archivo.anios vacío o ausente) las dos devuelven el MISMO objeto sin recorrer nada.

   Reglas de seguridad (nunca se pierde ni se oculta un registro):
     · Un registro sale del diario solo si: su año está archivado, el archivo de ese año está cargado y es la versión
       que dice S._archivo.ver[año], su identidad es ÚNICA en S, está idéntico (JSON con claves ordenadas), no tiene lápida
       y no aparece vivo en el archivo de OTRO año. En cualquier duda, se queda en el diario.
     · Un borrado se deduce SOLO de lo que este equipo vio en S y ya no está (_visto, por objeto). Nunca de «está en el
       archivo y no en S». Frenos: >20 por llamada, >50 por día o >5 % de un año → no se anota nada y vuelven a aparecer.
     · Las lápidas filtran solo registros del archivo, nunca uno vivo del diario.
     · El archivo se escribe en transacción (leer → combinar → copia _bak → ver+1) y se relee: si no coincide, no se confirma.
   Cableado en S4b: app.js pasa por conArchivo todo reemplazo de S y usa diario para lo que escribe o compara con la nube.

   Dos equipos (25/12/2026). Lo que se ve = vista(diario, archivo): manda lo que el diario trae escrito y el resto sale del archivo.
     1. Un diario solo se entiende con la versión del archivo con la que se armó (_archivo.ver), y con ninguna otra. Dos diarios NUNCA se
        comparan crudos: combinar3 arma las tres vistas completas (cada una con SU versión), las combina como si no hubiera archivo y
        recién ahí vuelve al diario, anotando lápidas por lo que se borró. Sin el archivo que pide la nube no se aplica ni se sube nada.
     2. El archivo de un año y el documento principal se escriben SIEMPRE en la misma transacción (mudar, restaurarArchivo): el ver del
        principal es el del archivo, sin ningún momento en que uno exista sin el otro. Conciliar y archivar solo mudan de lugar lo que
        la nube YA tiene y, antes de escribir, comprueban que lo que se ve queda igual.
     3. Un registro que el último diario confirmado llevaba escrito sigue escrito hasta que una conciliación lo muda, aunque vuelva a ser
        igual al del archivo: el diario dice solo todo lo que este equipo cambió. Con los valores previos guardados al lado de la copia
        local (previos), los cambios sin subir se combinan bien aunque se pierda la copia local del archivo (IndexedDB).
     4. Si se repuso una copia anterior a la que correspondía (N), el principal lo dice: _archivo.espera[año] = N. Hasta que aparezca N ese
        año no se concilia: el archivo queda tal como se repuso y todo lo editado después está escrito en el diario. El equipo que
        conserva N lee ese diario con su N (reconocer) y la vuelve a subir (revisar): se recupera N con lo editado después encima.
   ══════════════════════════════════════════════════════════════════════════ */
window.CMAnual = (() => {
  // Versión mínima (_cv) que TODOS los equipos tienen que haber escrito antes de archivar un año (S4b sube CM_CORTE a esto).
  const VERSION_ANUAL = 292;
  const FRENO_LLAMADA = 20, FRENO_DIA = 50, FRENO_PCT = 0.05, DIAS_LAPIDA = 60;
  const TOPE_DOC = 900000;   // bytes escritos: mismo margen que CMArchivo.BLOQUEO bajo el 1 MiB de Firestore
  const IDB_NOMBRE = 'cm-archivo', IDB_STORE = 'anios';
  const api = {};

  // ── utilidades ───────────────────────────────────────────────────────────
  const ev = (tipo, extra) => { try { if (typeof _syncEv === 'function') _syncEv(tipo, extra || {}); } catch (e) {} };
  // Año (AAAA) al principio de una fecha o clave; 0 si no hay. Sin regex ni slice: corre por cada registro en cada diario().
  const anioDe = f => {
    if (typeof f !== 'string') { if (f == null) return 0; f = String(f); }
    if (f.length < 4) return 0;
    let n = 0;
    for (let i = 0; i < 4; i++) { const d = f.charCodeAt(i) - 48; if (d < 0 || d > 9) return 0; n = n * 10 + d; }
    return n;
  };
  const fechaReg = e => (e && typeof e === 'object') ? (e.date || e.fecha) : null;
  const esObj = o => !!o && typeof o === 'object' && !Array.isArray(o);

  // JSON con claves ordenadas (misma semántica que JSON.stringify: undefined/función se omiten en objetos y son null en arrays).
  function estable(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (typeof v.toJSON === 'function') return estable(v.toJSON());
    if (Array.isArray(v)) return '[' + v.map(x => { const s = estable(x); return s === undefined ? 'null' : s; }).join(',') + ']';
    const ks = Object.keys(v).sort(), out = [];
    for (const k of ks) { const s = estable(v[k]); if (s !== undefined) out.push(JSON.stringify(k) + ':' + s); }
    return '{' + out.join(',') + '}';
  }

  // El S real: durante un render con rastreo de dependencias (app.js _depsRastrear) S es un Proxy.
  function desenvolver(o) {
    try { if (typeof _depsActivo !== 'undefined' && _depsActivo && o === _depsActivo.px) return _depsActivo.raw; } catch (e) {}
    return o;
  }
  const globalS = () => { try { return desenvolver(typeof S !== 'undefined' ? S : null); } catch (e) { return null; } };
  const aniosDe = o => (o && esObj(o._archivo) && Array.isArray(o._archivo.anios))
    ? o._archivo.anios.map(a => parseInt(a, 10)).filter(a => a > 0) : [];
  const tieneAnios = o => aniosDe(o).length > 0;
  // Lápida anotada en S._archivo.borrar: { id: 'año|clave|identidad', a, k, r: identidad, t, c? }. El id ÚNICO es para el merge 3 vías
  // de app.js (_merge3 combina listas ítem por ítem por `id`): con la identidad sola, dos lápidas de claves distintas con la misma
  // fecha chocaban y una se perdía. `r` es la identidad del registro (si falta, la identidad está en `id`).
  const ridDe = b => String(b.r != null ? b.r : b.id);
  // Lápida de grupo { id: '0|clave|r|*', a: 0, k, r, g: 1 }: el usuario borró el hábito ('sección|id'), la rutina o la cuenta enteros, con
  // todos sus registros de cualquier año. Una sola en vez de una por día: no choca con el freno y vale aunque un año no esté cargado.
  const deGrupo = (k, r, id) => (k === 'accountHistory' ? id.endsWith('|' + r) : id.startsWith(r + '|'));
  const borrarDe = o => (o && esObj(o._archivo) && Array.isArray(o._archivo.borrar) ? o._archivo.borrar.filter(b => b && b.k != null && (b.r != null || b.id != null)) : []);
  const lapidaGrupo = (k, r) => ({ id: '0|' + k + '|' + r + '|*', a: 0, k, r, g: 1, t: Date.now() });
  const clon = o => JSON.parse(JSON.stringify(o));
  const esperaDe = (o, a) => (o && esObj(o._archivo) && esObj(o._archivo.espera) && +o._archivo.espera[a]) || 0;   // la versión que falta recuperar (regla 4 de la cabecera)
  const retenidos = o => new Set(aniosDe(o).filter(a => esperaDe(o, a)));
  const verDe = (o, a) => (o && esObj(o._archivo) && esObj(o._archivo.ver) && +o._archivo.ver[a]) || 0;

  // ── Tipos: qué se archiva y con qué identidad (punto 2 de la revisión) ────
  // Quedan SIEMPRE en el diario (condición 4 del pre-mortem): tarjetas, cardCharges, cardPayments, cuotas, cuentas,
  // presupuestos, objetivos, proyectos, recordatorios y todo lo que no es un registro fechado de esta tabla.
  // pos 'fin': la lista se guarda de lo nuevo a lo viejo (unshift) → lo archivado va al final; si no, al principio.
  const TIPOS = [
    { k: 'transactions',       tipo: 'lista',    idc: 'id', id: e => e.id, pos: 'fin', label: 'movimientos de dinero' },
    { k: 'pomodoroHistory',    tipo: 'lista',    idc: 'id', id: e => e.id, label: 'sesiones de foco' },
    { k: 'registroRespuestas', tipo: 'lista',    idc: 'id', id: e => e.id, label: 'respuestas de registros' },
    { k: 'nwHistory',          tipo: 'lista',    idc: 'date', id: e => e.date, label: 'puntos de patrimonio' },
    { k: 'accountHistory',     tipo: 'lista',    id: e => (e.date == null ? null : e.date + '|' + e.accountId), label: 'saldos de cuentas' },
    { k: 'routineLog',         tipo: 'grupos',   id: (e, g) => (e.id == null ? null : g + '|' + e.id), label: 'sesiones de entrenamiento' },
    { k: 'exerciseHistory',    tipo: 'grupos',   id: (e, g) => g + '|' + e.date + '|' + e.routineId, label: 'series por ejercicio' },
    { k: 'goals',              tipo: 'porFecha', label: 'metas del día' },
    { k: 'dayPlan',            tipo: 'porFecha', label: 'planificaciones del día' },
    { k: 'dayPlanner',         tipo: 'porFecha', label: 'planificaciones viejas' },
    { k: 'sleepLog',           tipo: 'porFecha', label: 'registros de sueño' },
    { k: 'workoutLog',         tipo: 'porFecha', label: 'días de gimnasio' },
    { k: 'revisionSemanal',    tipo: 'porFecha', label: 'revisiones semanales' },   // clave 'AAAA-Wnn'
    { k: 'foco.dias',          tipo: 'porFecha', ruta: ['foco', 'dias'], label: 'días de foco' },
    // Informes con año en la clave: 'M-AAAA-MM' (mensual), 'T-AAAA-n' (trimestral), 'S-AAAA-nn' (semanal). Otras claves no se tocan.
    { k: 'informes',           tipo: 'porFecha', anio: f => { const m = /^[A-Z]-(\d{4})-/.exec(f); return m ? +m[1] : 0; }, label: 'informes' },
    // Días de hábitos: habitTrackers[sec][i].days[fecha] y habitosArchivados[sec][i].days[fecha]. El hábito (nombre, config) queda en el diario.
    { k: 'habitos',            tipo: 'habitos',  label: 'días de hábitos' },
  ];
  const TIPO = {}; TIPOS.forEach(T => { TIPO[T.k] = T; });

  function idDe(T, e, g) {
    const id = T.idc ? e[T.idc] : T.id(e, g);   // las funciones de TIPOS no lanzan: e es siempre un objeto (cada() lo exige por la fecha)
    if (id == null || id === '') return (g != null ? g + '|' : '') + 'json:' + estable(e);
    return typeof id === 'string' ? id : String(id);
  }
  function leerValor(obj, T) {
    if (T.ruta) { const p = obj[T.ruta[0]]; return esObj(p) ? p[T.ruta[1]] : undefined; }
    return obj[T.k];
  }

  // Recorre los registros fechados de un tipo en obj: fn(id, valor, año, ubicación). Ubicación: grupo (grupos) o [sec, idHábito] (hábitos).
  function cada(obj, T, fn) {
    if (!obj || typeof obj !== 'object') return;
    if (T.tipo === 'habitos') {
      for (const raiz of ['habitTrackers', 'habitosArchivados']) {
        const R = obj[raiz];
        if (!esObj(R)) continue;
        for (const sec of Object.keys(R)) {
          const arr = R[sec];
          if (!Array.isArray(arr)) continue;
          for (const h of arr) {
            if (!h || h.id == null || !esObj(h.days)) continue;
            const pre = sec + '|' + h.id + '|';
            for (const f of Object.keys(h.days)) { const a = anioDe(f); if (a) fn(pre + f, h.days[f], a, [sec, h.id]); }
          }
        }
      }
      return;
    }
    const val = leerValor(obj, T);
    if (!val || typeof val !== 'object') return;
    if (T.tipo === 'lista') {
      if (!Array.isArray(val)) return;
      for (const e of val) { const a = anioDe(fechaReg(e)); if (a) fn(idDe(T, e), e, a); }
    } else if (T.tipo === 'grupos') {
      if (Array.isArray(val)) return;
      for (const g of Object.keys(val)) {
        const arr = val[g];
        if (!Array.isArray(arr)) continue;
        for (const e of arr) { const a = anioDe(fechaReg(e)); if (a) fn(idDe(T, e, g), e, a, g); }
      }
    } else {
      if (Array.isArray(val)) return;
      for (const f of Object.keys(val)) { const a = T.anio ? T.anio(f) : anioDe(f); if (a) fn(f, val[f], a); }
    }
  }

  // ── Caché de años cargados + índice ───────────────────────────────────────
  // _cache[año] = { anio, ver, escritoEl, datos: Map(clave → Map(id → entrada)), borrados: Map(clave → Set(id)), hm, n,
  //                 hab: Map('sec|idHábito' → Map(fecha → entrada)), habBorr: Map('sec|idHábito' → Set(fecha)) }
  // Se reconstruye solo cuando cambia la versión del año (aceptar).
  let _cache = {};
  let _vers = new Map();           // año → Map(ver → estructura): las últimas versiones conocidas (para leer cada diario con la suya)
  let _prob = {};                  // año → por qué no está su archivo: 'sin-red' | 'falta' | 'danado' | 'otra-version'
  let _ultimo = null;              // el último diario de S (de ahí salen los valores previos, ver previos)
  let _global = new Map();         // clave → Map(id → [años]) SOLO de ids que están en más de un año cargado (registro movido de año)
  let _marcados = new WeakSet();   // objetos que ya pasaron por conArchivo (o el S que archivó)
  let _vistos = new WeakMap();     // objeto → relevamiento de la última vez (qué registros de años archivados tenía)
  let _avisadoSinMarca = new WeakSet();
  const hasOwn = Object.prototype.hasOwnProperty;

  function rehacerGlobal() {
    const todos = new Map();
    Object.keys(_cache).forEach(a => {
      _cache[a].datos.forEach((m, k) => {
        let g = todos.get(k); if (!g) { g = new Map(); todos.set(k, g); }
        m.forEach((x, id) => { const l = g.get(id); if (l) l.push(+a); else g.set(id, [+a]); });
      });
    });
    _global = new Map();
    todos.forEach((g, k) => { const s = new Map(); g.forEach((l, id) => { if (l.length > 1) s.set(id, l); }); if (s.size) _global.set(k, s); });
  }

  const vacio = anio => ({ anio, ver: 0, escritoEl: 0, datos: new Map(), borrados: new Map(), hm: {}, n: 0, hab: new Map(), habBorr: new Map() });
  // Entrada de la caché: v es PRIVADO de la caché (sale de un JSON.parse propio). A S solo van copias (copiaDe): si un objeto de la
  // caché terminara en S y se editara en el lugar, la caché cambiaría con él y una edición parecería «idéntica».
  function entrada(v, u) {
    const x = { v, prim: v === null || typeof v !== 'object' };
    if (u !== undefined) x.u = u;
    return x;
  }
  const copiaDe = x => (x.prim ? x.v : JSON.parse(JSON.stringify(x.v)));

  // Índice anidado de hábitos ('sec|idHábito' → fecha): evita armar 'sec|id|fecha' por cada día en cada diario().
  function indexar(c) {
    const parte = id => { const i = id.lastIndexOf('|'); return i < 0 ? null : [id.slice(0, i), id.slice(i + 1)]; };
    c.hab = new Map(); c.habBorr = new Map();
    const mh = c.datos.get('habitos');
    if (mh) mh.forEach((x, id) => { const p = parte(id); if (!p) return; let m = c.hab.get(p[0]); if (!m) { m = new Map(); c.hab.set(p[0], m); } m.set(p[1], x); });
    const bh = c.borrados.get('habitos');
    if (bh) bh.forEach(id => { const p = parte(id); if (!p) return; let s = c.habBorr.get(p[0]); if (!s) { s = new Set(); c.habBorr.set(p[0], s); } s.add(p[1]); });
  }

  // Documento → estructura en memoria. Acepta fmt 2 (stateZ comprimido) y el formato viejo de archivo.js (claves de S en texto).
  function decodificar(doc, anio) {
    const c = vacio(anio);
    if (!doc) return c;
    c.ver = +doc.ver || 0;
    c.escritoEl = +doc.escritoEl || +doc.archivadoEl || 0;
    if (doc.fmt === 2 && typeof doc.stateZ === 'string') {
      if (!window.fflate) throw new Error('sin-fflate');
      const raw = new TextDecoder().decode(fflate.gunzipSync(b64ABytes(doc.stateZ)));
      const j = JSON.parse(raw);   // fflate no verifica el CRC: un gzip dañado tiene que fallar acá
      const d = esObj(j && j.d) ? j.d : {};
      Object.keys(d).forEach(k => {
        if (!Array.isArray(d[k])) return;
        const m = new Map();
        d[k].forEach(t => { if (Array.isArray(t) && t.length >= 2) m.set(String(t[0]), entrada(t[1], t[2])); });
        c.datos.set(k, m);
      });
      c.hm = esObj(j.hm) ? j.hm : {};
    } else {
      // Formato viejo: { anio, archivadoEl, routineLog: {...}, transactions: [...], ... } → misma forma que S.
      TIPOS.forEach(T => {
        if (T.tipo === 'habitos') return;
        const m = new Map();
        cada(doc, T, (id, v, a, u) => { m.set(id, entrada(JSON.parse(JSON.stringify(v)), u)); });   // copia: el doc no es nuestro
        if (m.size) c.datos.set(T.k, m);
      });
    }
    const b = esObj(doc.borrados) ? doc.borrados : {};
    Object.keys(b).forEach(k => { if (Array.isArray(b[k])) c.borrados.set(k, new Set(b[k].map(String))); });
    c.datos.forEach(m => { c.n += m.size; });
    indexar(c);
    return c;
  }

  // Estructura → documento fmt 2. Lanza si no se puede comprimir con ida y vuelta idéntica o si no entra.
  function codificar(c) {
    if (!window.fflate) throw new Error('sin-fflate');
    const d = {};
    c.datos.forEach((m, k) => { if (m.size) d[k] = [...m].map(([id, x]) => (x.u === undefined ? [id, x.v] : [id, x.v, x.u])); });
    const raw = JSON.stringify({ d, hm: c.hm || {} });
    const gz = fflate.gzipSync(new TextEncoder().encode(raw), { level: 6 });
    if (new TextDecoder().decode(fflate.gunzipSync(gz)) !== raw) throw new Error('ida-y-vuelta');
    const stateZ = bytesAB64(gz);
    const borrados = {};
    c.borrados.forEach((s, k) => { if (s.size) borrados[k] = [...s]; });
    const doc = { anio: c.anio, fmt: 2, stateZ, borrados, ver: c.ver, escritoEl: Date.now() };
    doc._cv = VERSION_ANUAL;   // firestore.rules exige _cv >= 292 para escribir archive_<año>: una versión vieja no puede pisarlo
    if (stateZ.length + JSON.stringify(borrados).length > TOPE_DOC) { const e = new Error('muy-grande'); e.code = 'muy-grande'; throw e; }
    return doc;
  }
  function b64ABytes(b64) { const bin = atob(b64), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function bytesAB64(bytes) { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); }

  // Documento → estructura con el documento original al lado (para la copia local); null si no se puede leer.
  function leerDoc(anio, doc, fuente) {
    try { const c = decodificar(doc, +anio); c.doc = doc; c.es = +doc.es || 0; return c; }
    catch (e) { ev('archivo-ilegible', { anio, fuente, msg: String((e && e.message) || e).slice(0, 60) }); return null; }
  }
  // Versiones conocidas: además de la que usa S, las de los diarios con los que se combina.
  function recordar(c) {
    if (!c) return null;
    let m = _vers.get(c.anio); if (!m) { m = new Map(); _vers.set(c.anio, m); }
    const y = m.get(c.ver); if (y && y.es && !c.es) return y;   // acá se conserva la que se está esperando: la repuesta no la reemplaza
    m.delete(c.ver); m.set(c.ver, c);
    for (const v of [...m.keys()]) { if (m.size <= 4) break; if (m.get(v) !== _cache[c.anio]) m.delete(v); }
    return c;
  }
  function version(a, v) {
    const m = _vers.get(+a), c = _cache[a];
    return (c && c.ver === v ? c : null) || (m && m.get(v)) || null;
  }
  // Un diario que espera la versión N y acá está N: se lee con ella (con el número que ese diario dice), no con la copia anterior que se
  // repuso. Queda así también en la copia local (es: N), hasta que se vuelva a subir. la-ultima-no-se-descarta
  const origen = c => c.es || c.ver;
  function reconocer(o) {
    retenidos(o).forEach(a => {
      const n = esperaDe(o, a), v = verDe(o, a), x = version(a, v), m = _vers.get(a);
      if (!v || (x && origen(x) === n)) return;
      const b = [_cache[a], ...(m ? m.values() : [])].find(c => c && origen(c) === n);
      if (!b || !b.doc) return;
      const c = Object.assign({}, b, { ver: v, es: n, doc: Object.assign({}, b.doc, { ver: v, es: n }) });
      delete c.enDisco; recordar(c);
      ev('archivo-ultima-conservada', { anio: a, ver: v, es: n });
    });
    return o;
  }
  // La caché con la que hay que leer ese diario: por cada año, exactamente la versión que dice. version-exacta
  function cachePara(o) { const c = {}; aniosDe(o).forEach(a => { const x = version(a, verDe(o, a)); if (x) c[a] = x; }); return c; }

  // Acepta un documento como el archivo que usa S, si es la versión que S dice (o S no dice ninguna). true si la caché cambió.
  function aceptar(anio, doc, fuente) {
    const c = leerDoc(anio, doc, fuente);
    if (!c) return false;
    const s = globalS(), quiere = verDe(s, anio), prev = _cache[anio];
    if (prev && prev.ver === c.ver && prev.escritoEl === c.escritoEl) return false;   // misma versión: el índice no se rehace
    recordar(c);
    if (quiere && c.ver !== quiere) return false;
    adoptar(Object.assign({}, _cache, { [anio]: c }), fuente, true);
    return true;
  }
  // Única puerta por la que cambia la caché. La copia local (IndexedDB) se guarda acá y no al bajar el documento: tiene que quedar
  // siempre la versión con la que se armó la copia local del diario (la actual o la anterior, ver idbGuardar).
  function adoptar(nueva, fuente, rearmar) {
    const viejo = _cache;
    if (Object.keys(nueva).length === Object.keys(viejo).length && Object.keys(nueva).every(a => nueva[a] === viejo[a])) return;
    _cache = nueva;
    rehacerGlobal();
    Object.keys(nueva).forEach(a => {
      const c = nueva[a];
      if (c === viejo[a]) return;
      recordar(c); delete _prob[a];
      if (c.doc && c.doc !== c.enDisco) { idbGuardar(+a, c.doc); c.enDisco = c.doc; }
      try { window.dispatchEvent(new CustomEvent('cm-anual-cargado', { detail: { anio: +a, ver: c.ver, fuente, rearmar: !!rearmar } })); } catch (e) {}
    });
  }
  // Quien llama reemplaza S por `o` justo después (nube aplicada, arranque): la caché pasa a ser la de ese diario.
  function promover(o) {
    reconocer(o);
    const m = Object.assign({}, _cache);
    aniosDe(o).forEach(a => { const x = version(a, verDe(o, a)); if (x) m[a] = x; else if (verDe(o, a)) delete m[a]; });
    adoptar(m, 'version', false);
  }
  // Un diario completo, solo para medir su tamaño: con la versión que pide o, si se perdió, con la que haya de ese año.
  function pleno(o) {
    const c = cachePara(o);
    aniosDe(o).forEach(a => { const m = _vers.get(a); if (!c[a]) { const x = _cache[a] || (m && [...m.values()].pop()); if (x) c[a] = Object.assign({}, x, { ver: verDe(o, a) }); } });
    return conCache(c, () => conArchivo(o));
  }
  function conCache(c, fn) {
    if (c === _cache) return fn();
    const c0 = _cache, g0 = _global;
    _cache = c; rehacerGlobal();
    try { return fn(); } finally { _cache = c0; _global = g0; }
  }

  // Archivo de `a` usable para decidir qué sale del diario: cargado y en la versión que dice ese diario.
  const alDia = (o, a) => !!_cache[a] && _cache[a].ver === verDe(o, a);

  function entradaArchivo(a, k, id) { const c = _cache[a]; const m = c && c.datos.get(k); return m ? m.get(id) : undefined; }
  // «Idéntico» = mismo JSON con claves ordenadas, comparado sin generar texto. a = valor vivo de S, b = valor de la caché (salido
  // de JSON). Lo que JSON omite (undefined, funciones) se omite; en arrays cuenta como null. Ante NaN/Infinity o un objeto con
  // toJSON se compara el JSON estable. En la duda da «distinto», que deja el registro en el diario (dirección segura).
  function igual(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
      return typeof a === 'number' && !isFinite(a) && b === null;   // JSON.stringify(NaN/Infinity) === 'null'
    }
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        let x = a[i];
        if (x === undefined || typeof x === 'function' || typeof x === 'symbol') x = null;
        if (!igual(x, b[i])) return false;
      }
      return true;
    }
    if (Array.isArray(b)) return false;
    if (typeof a.toJSON === 'function') return estable(a) === estable(b);
    let n = 0;
    for (const k in a) {
      if (!hasOwn.call(a, k)) continue;
      const x = a[k];
      if (x === undefined || typeof x === 'function' || typeof x === 'symbol') continue;
      n++;
      if (!hasOwn.call(b, k) || !igual(x, b[k])) return false;
    }
    let m = _nClaves.get(b);
    if (m === undefined) { m = 0; for (const k in b) if (hasOwn.call(b, k)) m++; _nClaves.set(b, m); }   // b es de la caché: no cambia
    return n === m;
  }
  const _nClaves = new WeakMap();
  const identico = (v, x) => (x.prim ? v === x.v : igual(v, x.v));

  // Contexto de una llamada: años, cuáles están al día y las lápidas anotadas en o._archivo.borrar ('año|clave' → Set(id)).
  // anc: el último diario confirmado; lo que ese lleva escrito no se omite (regla 3 de la cabecera).
  // solo: años a los que se limita eso (por defecto, todos).
  function contexto(o, anc, solo) {
    const anios = aniosDe(o);
    const sB = new Map(), grupos = new Map();
    borrarDe(o).forEach(b => {
      if (b.g) { const l = grupos.get(b.k); if (l) l.push(b); else grupos.set(b.k, [b]); return; }
      const key = (+b.a) + '|' + b.k; let s = sB.get(key); if (!s) { s = new Set(); sB.set(key, s); } s.add(ridDe(b));
    });
    const esc = anc ? escritosDe(anc, solo ? [...solo] : anios) : null;
    const enGrupo = (a, k, id) => { const l = grupos.get(k); return !!l && l.some(b => (!+b.a || +b.a === a) && deGrupo(k, b.r, id)); };
    return {
      anios, aniosSet: new Set(anios), usable: new Set(anios.filter(a => alDia(o, a))), sB, grupos, enGrupo,
      escrito: (a, k) => (esc && esc.get(a + '|' + k)) || null,
      lap(a, k, id) {   // ¿lápida (del documento o anotada) para (año, clave, id)?
        const c = _cache[a]; const sd = c && c.borrados.get(k);
        if (sd && sd.has(id)) return true;
        const s = sB.get(a + '|' + k); return !!(s && s.has(id)) || enGrupo(a, k, id);
      },
    };
  }

  // Registros de años archivados que un diario lleva escritos: Map('año|clave' → Set(ids)). Se calcula una vez por diario confirmado.
  const _escritos = new WeakMap();
  function escritosDe(o, anios) {
    const key = anios.join(); let g = _escritos.get(o);
    if (!g || g.key !== key) { g = { key, m: escritosEn([o], new Set(anios)) }; _escritos.set(o, g); }
    return g.m;
  }

  // ¿El id está vivo (sin lápida) en el archivo de otro año? Entonces no sale del diario (evita duplicados al mover de año).
  function vivoEnOtroAnio(k, id, a, cx) {
    const g = _global.get(k); const l = g && g.get(id);
    if (!l) return false;
    return l.some(b => b !== a && !cx.lap(b, k, id));
  }

  // ── Relevamiento de un objeto (una sola pasada por registro) ─────────────────────────────────────────
  // Por clave:
  //   lista/grupos → { c: Set(ids presentes, todos los años), dups: Set(ids repetidos), arch: [id, año, …] de años archivados
  //                    (lo «visto»), cand: [id, grupo, índice, …] que podrían salir }
  //   porFecha     → { obj, ks (foto de las fechas), cand: [fecha, …] }  (la fecha es clave de objeto: única, no hace falta contar)
  //   hábitos      → { hc: Map('sec|id' → cantidad), dias: Map('sec|id' → [objetos days]),
  //                    habs: [{ hk, h, raiz, sec, i, keys (foto de las fechas), nd (days sin lo que sale, o null) }] }
  // Con `cx` (solo diario) se decide además qué sale: idéntico en un archivo al día, sin lápida y no vivo en otro año. La unicidad
  // (sin repetidos) se aplica después, en quitarArchivado.

  // Lo que se busca por (año, clave) en una llamada; null si el año no está al día (nada de ese año sale del diario).
  function porAnioDe(cx, P, k, a) {
    let pa = P.get(a);
    if (pa === undefined) {
      const ca = cx.usable.has(a) ? _cache[a] : null;
      pa = ca ? { m: ca.datos.get(k) || null, d: ca.borrados.get(k) || null, s: cx.sB.get(a + '|' + k) || null, e: cx.escrito(a, k), g: cx.grupos.has(k) } : null;
      P.set(a, pa);
    }
    return pa;
  }
  // Decide si un registro (id, v, año a) de la clave k puede salir del diario.
  function decidir(cx, pa, k, multi, id, v, a) {
    if (!pa || !pa.m) return false;
    const x = pa.m.get(id);
    if (!x || (pa.d && pa.d.has(id)) || (pa.s && pa.s.has(id)) || (pa.e && pa.e.has(id)) || (pa.g && cx.enGrupo(a, k, id))) return false;
    if (multi && multi.has(id) && vivoEnOtroAnio(k, id, a, cx)) return false;
    return x.prim ? v === x.v : igual(v, x.v);
  }

  function relevar(o, aniosSet, cx) {
    const r = { _anios: aniosSet, _grupos: gruposDe(o) };
    for (let t = 0; t < TIPOS.length; t++) {
      const T = TIPOS[t], k = T.k;
      if (T.tipo === 'habitos') { r[k] = relevarHabitos(o, aniosSet, cx); continue; }
      const P = cx ? new Map() : null, multi = cx ? _global.get(k) || null : null;
      const arch = [], cand = [], val = leerValor(o, T);
      if (T.tipo === 'porFecha') {
        const obj = esObj(val) ? val : null, ks = obj ? Object.keys(obj) : [];
        if (cx) for (let i = 0; i < ks.length; i++) {
          const f = ks[i], a = T.anio ? T.anio(f) : anioDe(f);
          if (a && aniosSet.has(a) && decidir(cx, porAnioDe(cx, P, k, a), k, multi, f, obj[f], a)) cand.push(f);
        }
        r[k] = { obj, ks, cand };   // ks: foto de las fechas (lo «visto» para detectar borrados)
        continue;
      }
      const c = new Set(), dups = new Set();   // c: identidades presentes (todas); dups: las que aparecen más de una vez
      let aU = -1, paU = null;   // los registros vienen casi siempre agrupados por año: lo del año se busca una vez por tramo
      const uno = (e, g, i) => {   // un registro de lista o de grupo; cand guarda (id, grupo, índice) de lo que podría salir
        if (!e || typeof e !== 'object') return;
        const a = anioDe(e.date || e.fecha);
        if (!a) return;
        const id = idDe(T, e, g);
        if (c.has(id)) dups.add(id); else c.add(id);
        if (!aniosSet.has(a)) return;
        arch.push(id, a);
        if (!cx) return;
        if (a !== aU) { aU = a; paU = porAnioDe(cx, P, k, a); }
        if (decidir(cx, paU, k, multi, id, e, a)) cand.push(id, g, i);
      };
      if (T.tipo === 'lista') { if (Array.isArray(val)) for (let i = 0; i < val.length; i++) uno(val[i], undefined, i); }
      else if (esObj(val)) {
        const gs = Object.keys(val);
        for (let j = 0; j < gs.length; j++) { const arr = val[gs[j]]; if (Array.isArray(arr)) for (let i = 0; i < arr.length; i++) uno(arr[i], gs[j], i); }
      }
      r[k] = { c, dups, arch, cand };
    }
    return r;
  }

  function relevarHabitos(o, aniosSet, cx) {
    const hc = new Map(), habs = [], dias = new Map();
    const multi = cx ? _global.get('habitos') : null, sHab = new Map();
    if (cx) cx.anios.forEach(a => { const s = cx.sB.get(a + '|habitos'); if (s && s.size) sHab.set(a, s); });
    for (const raiz of ['habitTrackers', 'habitosArchivados']) {
      const R = o[raiz];
      if (!esObj(R)) continue;
      for (const sec of Object.keys(R)) {
        const arr = R[sec];
        if (!Array.isArray(arr)) continue;
        for (let i = 0; i < arr.length; i++) {
          const h = arr[i];
          if (!h || h.id == null || !esObj(h.days)) continue;
          const hk = sec + '|' + h.id, days = h.days;
          hc.set(hk, (hc.get(hk) || 0) + 1);
          const l = dias.get(hk); if (l) l.push(days); else dias.set(hk, [days]);
          const keys = Object.keys(days);
          let nd = null;
          if (cx) {
            let aU = -1, fm = null, hbB = null, s = null, esc = null;
            const hayG = cx.grupos.has('habitos');
            for (let j = 0; j < keys.length; j++) {
              const f = keys[j], a = anioDe(f);
              let sale = false;
              if (a && aniosSet.has(a)) {
                if (a !== aU) {   // los días vienen casi siempre en orden: lo del año se busca una vez por tramo
                  aU = a;
                  const ca = cx.usable.has(a) ? _cache[a] : null;
                  fm = ca ? ca.hab.get(hk) || null : null;
                  hbB = ca ? ca.habBorr.get(hk) || null : null;
                  s = sHab.size ? sHab.get(a) || null : null;
                  esc = cx.escrito(a, 'habitos');
                }
                const x = fm && fm.get(f);
                sale = !!x && !(hbB && hbB.has(f)) && !(s && s.has(hk + '|' + f))
                  && !(esc && esc.has(hk + '|' + f)) && !(hayG && cx.enGrupo(a, 'habitos', hk + '|' + f))
                  && !(multi && multi.has(hk + '|' + f) && vivoEnOtroAnio('habitos', hk + '|' + f, a, cx))
                  && (x.prim ? days[f] === x.v : igual(days[f], x.v));
              }
              if (sale) { if (!nd) { nd = {}; for (let z = 0; z < j; z++) nd[keys[z]] = days[keys[z]]; } }
              else if (nd) nd[f] = days[f];
            }
          }
          habs.push({ hk, h, raiz, sec, i, keys, nd });
        }
      }
    }
    return { hc, habs, dias };
  }

  function presenteEn(rel, k, id) {
    const N = rel[k]; if (!N) return false;
    if (k === 'habitos') {
      const i = id.lastIndexOf('|'); const ds = N.dias.get(id.slice(0, i)); const f = id.slice(i + 1);
      return !!(ds && ds.some(d => hasOwn.call(d, f)));
    }
    if (TIPO[k].tipo === 'porFecha') return !!(N.obj && hasOwn.call(N.obj, id));
    return N.c.has(id);
  }

  // ── Detección de borrados explícitos (punto 1 de la revisión) ─────────────
  // ctx = { o, viejo, nuevo (relevamientos), anios, lap, presente(k, id) }. Devuelve [{a, k, id}] a anotar, ya pasados los
  // frenos ([] si se frenó). Con explicito(k, id), lo que el libro de bajas da por borrado acá a mano no cuenta para los
  // frenos: siguen para lo que desapareció sin que nadie lo borre. Expuesta como api._detectarBorrados SOLO para poder probar en rojo una versión ingenua.
  const _diaClave = () => { const d = new Date(); return 'cm-anual-borr-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  api._detectarBorrados = function (ctx) {
    if (!ctx.viejo) return [];   // sin lo visto antes (objeto nuevo) nunca se deduce un borrado
    const cand = [], ya = new Set(), archV = ctx.viejo._anios;
    const poner = (a, k, id) => { const key = a + '|' + k + '|' + id; if (ya.has(key) || ctx.lap(a, k, id)) return; ya.add(key); cand.push({ a, k, id }); };
    TIPOS.forEach(T => {
      const V = ctx.viejo[T.k], N = ctx.nuevo[T.k];
      if (!V || !N) return;
      if (T.tipo === 'habitos') {
        V.habs.forEach(hb => {
          const ds = N.dias.get(hb.hk);
          for (const f of hb.keys) {
            if (ds && (ds.length === 1 ? hasOwn.call(ds[0], f) : ds.some(d => hasOwn.call(d, f)))) continue;
            const a = anioDe(f);
            if (a && archV.has(a)) poner(a, T.k, hb.hk + '|' + f);
          }
        });
      } else if (T.tipo === 'porFecha') {
        const obj = N.obj;
        for (const f of V.ks) {
          if (obj && hasOwn.call(obj, f)) continue;
          const a = T.anio ? T.anio(f) : anioDe(f);
          if (a && archV.has(a)) poner(a, T.k, f);
        }
      } else {
        const arch = V.arch;
        for (let i = 0; i < arch.length; i += 2) if (!N.c.has(arch[i])) poner(arch[i + 1], T.k, arch[i]);
      }
    });
    if (!cand.length) return [];
    const libres = ctx.explicito ? cand.filter(x => ctx.explicito(x.k, x.id)) : [];
    // Las series (exerciseHistory: 'ejercicio|fecha|rutina') se van con su sesión de entrenamiento, que es lo que el usuario borró.
    const rut = new Set(libres.filter(x => x.k === 'routineLog').map(x => x.a + '|' + x.id.slice(0, x.id.indexOf('|'))));
    if (rut.size) cand.forEach(x => { if (x.k === 'exerciseHistory' && rut.has(x.a + '|' + x.id.slice(x.id.lastIndexOf('|') + 1))) libres.push(x); });
    if (libres.length) { const q = new Set(libres); cand.splice(0, cand.length, ...cand.filter(x => !q.has(x))); if (!cand.length) return libres; }
    const porAnio = {};
    cand.forEach(x => { porAnio[x.a] = (porAnio[x.a] || 0) + 1; });
    const totalAnio = a => {
      let n = 0;
      TIPOS.forEach(T => {
        const V = ctx.viejo[T.k]; if (!V) return;
        if (T.tipo === 'habitos') V.habs.forEach(hb => hb.keys.forEach(f => { if (anioDe(f) === a) n++; }));
        else if (T.tipo === 'porFecha') V.ks.forEach(f => { if ((T.anio ? T.anio(f) : anioDe(f)) === a) n++; });
        else for (let i = 1; i < V.arch.length; i += 2) if (V.arch[i] === a) n++;
      });
      const c = _cache[a]; return Math.max(n, c ? c.n : 0);
    };
    let hoy = 0; try { hoy = parseInt(localStorage.getItem(_diaClave()) || '0', 10) || 0; } catch (e) {}
    let motivo = null;
    if (cand.length > FRENO_LLAMADA) motivo = 'llamada';
    else if (hoy + cand.length > FRENO_DIA) motivo = 'dia';
    else for (const a of Object.keys(porAnio)) { if (porAnio[a] > 1 && porAnio[a] > FRENO_PCT * totalAnio(+a)) { motivo = 'pct-' + a; break; } }
    if (motivo) {
      ev('archivo-borrado-masivo-bloqueado', { n: cand.length, motivo, hoy });
      try { if (typeof showToast === 'function') showToast('Se frenó el borrado de ' + cand.length + ' registros de años archivados: vuelven a aparecer al recargar', 9000); } catch (e) {}
      return libres;
    }
    try { localStorage.setItem(_diaClave(), String(hoy + cand.length)); } catch (e) {}
    return libres.concat(cand);
  };
  function anotarBorrados(o, nuevos) {
    if (!nuevos.length) return;
    const A = o._archivo, t = Date.now();
    if (!Array.isArray(A.borrar)) A.borrar = [];
    nuevos.forEach(x => A.borrar.push({ id: x.a + '|' + x.k + '|' + x.id, a: x.a, k: x.k, r: x.id, t }));
    ev('archivo-borrado-anotado', { n: nuevos.length });
  }
  // El usuario borró un hábito (k 'habitos', r 'sección|id'), una rutina ('routineLog') o una cuenta ('accountHistory') enteros. Se llama
  // después de sacarlo de S y antes de saveState. Sin años archivados no hace nada. borrado-de-grupo
  function borrarGrupo(k, r) {
    const s = globalS();
    if (!tieneAnios(s)) return;
    const A = s._archivo, l = lapidaGrupo(k, String(r));
    A.borrar = (Array.isArray(A.borrar) ? A.borrar : []).filter(b => !(b && b.id === l.id)).concat(l);
  }
  // Lo mismo, deducido del libro de bajas: borrado desde JARVIS, el chat o deshacer un alta. vistos: relevamiento anterior de o.
  // borrado-de-grupo-por-libro
  function gruposBorrados(o, vistos) {
    const ya = new Set(borrarDe(o).map(b => b.id)), hay = new Set(gruposDe(o));
    vistos._grupos.forEach(g => {
      if (hay.has(g)) return;
      const i = g.indexOf('|'), l = lapidaGrupo(g.slice(0, i), g.slice(i + 1));
      if (ya.has(l.id) || !api.explicito || !api.explicito(l.k, l.r, true)) return;
      o._archivo.borrar = (Array.isArray(o._archivo.borrar) ? o._archivo.borrar : []).concat(l);
    });
  }
  // Hábitos ('habitos|sección|id'), rutinas y cuentas que tiene o.
  function gruposDe(o) {
    const l = [];
    ['habitTrackers', 'habitosArchivados'].forEach(R => { if (esObj(o[R])) Object.keys(o[R]).forEach(s => { if (Array.isArray(o[R][s])) o[R][s].forEach(h => { if (h && h.id != null) l.push('habitos|' + s + '|' + h.id); }); }); });
    if (Array.isArray(o.routines)) o.routines.forEach(x => { if (x && x.id != null) l.push('routineLog|' + x.id); });
    if (Array.isArray(o.accounts)) o.accounts.forEach(x => { if (x && x.id != null) l.push('accountHistory|' + x.id); });
    return l;
  }
  // ¿Sigue (o volvió a) estar lo que la lápida dice borrado? rel: relevamiento de o.
  function lapidaViva(o, rel, b) {
    if (!TIPO[b.k]) return false;
    if (!b.g) return presenteEn(rel, b.k, ridDe(b));
    if (b.k === 'habitos') return rel.habitos.hc.has(b.r);
    if (b.k === 'routineLog') return esObj(o.routineLog) && Array.isArray(o.routineLog[b.r]) && o.routineLog[b.r].length > 0;
    return Array.isArray(o.accounts) && o.accounts.some(x => x && String(x.id) === String(b.r));
  }

  // ── diario ────────────────────────────────────────────────────────────────
  // op.anc: el diario confirmado contra el que se compara (por defecto, para S, el último sincronizado de este equipo).
  function diario(S0, op) {
    const S1 = desenvolver(S0);
    if (!tieneAnios(S1)) return S1;
    let o = S1;
    if (!_marcados.has(S1)) {
      // Un sitio reemplazó S sin conArchivo: nunca se interpreta «falta en S» como borrado. Se completa y se sigue.
      if (!_avisadoSinMarca.has(S1)) { _avisadoSinMarca.add(S1); ev('archivo-no-aplicado', { anios: aniosDe(S1) }); }
      o = conArchivo(S1);
    }
    const suyo = o === globalS(), viejo = _vistos.get(o) || null;
    if (viejo) gruposBorrados(o, viejo);
    const cx = contexto(o, op && op.anc !== undefined ? op.anc : suyo && api.ancestro ? api.ancestro() : null);
    const rel = relevar(o, cx.aniosSet, cx);
    // Borrados explícitos de este equipo → S._archivo.borrar (único cambio que diario hace sobre S).
    const nuevos = api._detectarBorrados({ o, viejo, nuevo: rel, anios: cx.anios, lap: cx.lap, presente: (k, id) => presenteEn(rel, k, id), explicito: api.explicito });   // lo que el usuario borró acá (libro de bajas) no cuenta para el freno: baja-voluntaria-sin-freno
    anotarBorrados(o, nuevos);
    _vistos.set(o, rel);
    const d = quitarArchivado(o, rel);
    if (suyo || (op && op.anc)) _ultimo = d;
    return d;
  }

  // Arma la copia sin lo que salió. Identidades repetidas en S (cantidad > 1) nunca salen.
  function quitarArchivado(o, rel) {
    let out = null;
    const copia = () => out || (out = Object.assign({}, o));
    for (const T of TIPOS) {
      const R = rel[T.k];
      if (T.tipo === 'habitos') {
        const raices = {}, arrs = {};
        R.habs.forEach(hb => {
          if (!hb.nd || R.hc.get(hb.hk) !== 1) return;
          const out2 = copia();
          if (!raices[hb.raiz]) raices[hb.raiz] = out2[hb.raiz] = Object.assign({}, o[hb.raiz]);
          const kk = hb.raiz + '|' + hb.sec;
          if (!arrs[kk]) arrs[kk] = raices[hb.raiz][hb.sec] = o[hb.raiz][hb.sec].slice();
          arrs[kk][hb.i] = Object.assign({}, hb.h, { days: hb.nd });
        });
        continue;
      }
      const cand = R.cand;
      if (!cand.length) continue;
      if (T.tipo === 'porFecha') { sacar(copia(), o, T, new Set(cand)); continue; }
      // Listas y grupos: máscara por índice; una identidad repetida en S nunca sale.
      const val = leerValor(o, T), mascaras = new Map();
      let hay = false;
      for (let j = 0; j < cand.length; j += 3) {
        if (R.dups.size && R.dups.has(cand[j])) continue;
        const g = cand[j + 1], arr = g === undefined ? val : val[g];
        let m = mascaras.get(g); if (!m) { m = new Uint8Array(arr.length); mascaras.set(g, m); }
        m[cand[j + 2]] = 1; hay = true;
      }
      if (hay) sacarMascara(copia(), o, T, val, mascaras);
    }
    return out || o;
  }

  function sacarMascara(out, o, T, val, mascaras) {
    const filtrar = (arr, m) => { const r = []; for (let i = 0; i < arr.length; i++) if (!m[i]) r.push(arr[i]); return r; };
    if (T.tipo === 'lista') { out[T.k] = filtrar(val, mascaras.get(undefined)); return; }
    const nuevo = Object.assign({}, val);
    mascaras.forEach((m, g) => { nuevo[g] = filtrar(val[g], m); });
    out[T.k] = nuevo;   // listas y grupos no tienen ruta anidada en TIPOS
  }

  // Escribe en `out` (copia superficial de `o`) el objeto por fecha de T sin las fechas de q.
  function sacar(out, o, T, q) {
    const val = leerValor(o, T), nuevo = {};
    for (const f of Object.keys(val)) if (!q.has(f)) nuevo[f] = val[f];
    if (T.ruta) out[T.ruta[0]] = Object.assign({}, o[T.ruta[0]], { [T.ruta[1]]: nuevo });
    else out[T.k] = nuevo;
  }

  // ── conArchivo ────────────────────────────────────────────────────────────
  function conArchivo(obj0) {
    const obj = desenvolver(obj0);
    if (!obj || typeof obj !== 'object') return obj0;
    if (!tieneAnios(obj)) { _marcados.add(obj); return obj; }
    const cx = contexto(obj);
    // Del año más nuevo al más viejo: si un id aparece en dos años (movido), gana el más nuevo y entra una sola vez.
    // Una versión más nueva que la que dice el diario solo pasa al restaurar una copia vieja: lo de ese año queda como está hoy.
    const orden = cx.anios.filter(a => _cache[a] && _cache[a].ver >= verDe(obj, a)).sort((x, y) => y - x);
    const out = Object.assign({}, obj);
    // El diario que salga de acá se arma contra la versión que está cargada: si es más nueva, tiene que decirlo.
    out._archivo = Object.assign({}, obj._archivo, { ver: Object.assign({}, obj._archivo.ver) });
    if (Array.isArray(obj._archivo.borrar)) out._archivo.borrar = obj._archivo.borrar.slice();
    orden.forEach(a => { if (_cache[a].ver > verDe(obj, a)) out._archivo.ver[a] = _cache[a].ver; });
    TIPOS.forEach(T => {
      if (T.tipo === 'habitos') { sumarHabitos(out, obj, orden, cx); return; }
      let presentes = null;
      const hayG = cx.grupos.has(T.k);
      const porAnio = new Map();   // año → [[id, entrada]]
      orden.forEach(a => {
        const m = _cache[a].datos.get(T.k);
        if (!m || !m.size) return;
        if (!presentes) { presentes = new Set(); cada(obj, T, id => presentes.add(id)); }
        const d = _cache[a].borrados.get(T.k), s = cx.sB.get(a + '|' + T.k), l = [];
        m.forEach((x, id) => {
          if (presentes.has(id) || (d && d.has(id)) || (s && s.has(id)) || (hayG && cx.enGrupo(a, T.k, id))) return;   // gana el diario; lo borrado no vuelve
          presentes.add(id);
          l.push([id, x]);
        });
        if (l.length) porAnio.set(a, l);
      });
      if (porAnio.size) sumar(out, obj, T, porAnio);
    });
    _marcados.add(out);
    _vistos.set(out, relevar(out, cx.aniosSet));
    return out;
  }

  // Agrega a `out` los registros archivados de T (porAnio: año → [[id, entrada]]), copiando lo que toca.
  function sumar(out, o, T, porAnio) {
    const asc = [...porAnio.keys()].sort((x, y) => x - y);
    const val = leerValor(o, T);
    let nuevo;
    if (T.tipo === 'lista') {
      const base = Array.isArray(val) ? val : [];
      const bloques = asc.map(a => porAnio.get(a).map(([, x]) => copiaDe(x)));
      nuevo = T.pos === 'fin' ? base.concat(...bloques.reverse()) : [].concat(...bloques, base);
    } else if (T.tipo === 'grupos') {
      nuevo = Object.assign({}, esObj(val) ? val : {});
      const porGrupo = new Map();
      asc.forEach(a => porAnio.get(a).forEach(([, x]) => {
        const g = String(x.u); let l = porGrupo.get(g); if (!l) { l = []; porGrupo.set(g, l); } l.push(copiaDe(x));
      }));
      porGrupo.forEach((l, g) => { nuevo[g] = l.concat(Array.isArray(nuevo[g]) ? nuevo[g] : []); });
    } else {
      nuevo = Object.assign({}, esObj(val) ? val : {});
      asc.forEach(a => porAnio.get(a).forEach(([f, x]) => { nuevo[f] = copiaDe(x); }));
    }
    if (T.ruta) out[T.ruta[0]] = Object.assign({}, esObj(o[T.ruta[0]]) ? o[T.ruta[0]] : {}, { [T.ruta[1]]: nuevo });
    else out[T.k] = nuevo;
  }

  // Días de hábitos: van al hábito con ese id en su sección (vivo o archivado), o con ese id en otra sección; si no existe en
  // ninguno, a un hábito archivado reconstruido con el nombre guardado en el archivo. Nunca se pierden ni pisan un día existente.
  function sumarHabitos(out, obj, orden, cx) {
    const dias = new Map(), loc = new Map(), porId = new Map();
    for (const raiz of ['habitTrackers', 'habitosArchivados']) {
      const R = obj[raiz];
      if (!esObj(R)) continue;
      for (const sec of Object.keys(R)) {
        const arr = R[sec];
        if (!Array.isArray(arr)) continue;
        arr.forEach((h, i) => {
          if (!h || h.id == null) return;
          const hk = sec + '|' + h.id;
          if (esObj(h.days)) { const l = dias.get(hk); if (l) l.push(h.days); else dias.set(hk, [h.days]); }
          if (!loc.has(hk)) loc.set(hk, { raiz, sec, i });
          if (!porId.has(String(h.id))) porId.set(String(h.id), { raiz, sec, i });
        });
      }
    }
    const hayG = cx.grupos.has('habitos');
    const add = new Map();   // hk → Map(fecha → entrada)
    orden.forEach(a => {
      const ca = _cache[a];
      if (!ca.hab.size) return;
      const s = cx.sB.get(a + '|habitos');
      ca.hab.forEach((fm, hk) => {
        const ds = dias.get(hk), hbB = ca.habBorr.get(hk);
        let ad = add.get(hk);
        fm.forEach((x, f) => {
          if (ds && ds.some(d => hasOwn.call(d, f))) return;
          if ((hbB && hbB.has(f)) || (s && s.size && s.has(hk + '|' + f)) || (hayG && cx.enGrupo(a, 'habitos', hk + '|' + f))) return;
          if (!ad) { ad = new Map(); add.set(hk, ad); }
          if (!ad.has(f)) ad.set(f, x);
        });
      });
    });
    if (!add.size) return;
    const raices = {}, arrs = {}, copiados = new Map();
    const raiz = r => { if (!raices[r]) raices[r] = out[r] = Object.assign({}, esObj(obj[r]) ? obj[r] : {}); return raices[r]; };
    const arr = (r, sec) => { const kk = r + '|' + sec, R = raiz(r); if (!arrs[kk]) arrs[kk] = R[sec] = Array.isArray(R[sec]) ? R[sec].slice() : []; return arrs[kk]; };
    add.forEach((ad, hk) => {
      const x0 = ad.values().next().value;
      const sep = hk.indexOf('|');
      const sec = Array.isArray(x0.u) ? String(x0.u[0]) : hk.slice(0, sep);
      const hid = Array.isArray(x0.u) ? x0.u[1] : hk.slice(sep + 1);
      const p = loc.get(hk) || porId.get(String(hid));
      let h;
      if (p) {
        const key = p.raiz + '|' + p.sec + '|' + p.i;
        h = copiados.get(key);
        if (!h) {
          const A = arr(p.raiz, p.sec), h0 = A[p.i];
          h = Object.assign({}, h0, { days: Object.assign({}, esObj(h0.days) ? h0.days : {}) });
          A[p.i] = h; copiados.set(key, h);
        }
      } else {
        const meta = _metaHabito(sec, hid) || {};
        h = { id: hid, name: meta.name || 'Hábito archivado', emoji: meta.emoji || '', days: {}, orden: 0, reconstruido: true };
        arr('habitosArchivados', sec).push(h);
      }
      ad.forEach((x, f) => { if (h.days[f] === undefined) h.days[f] = copiaDe(x); });
    });
  }
  function _metaHabito(sec, hid) {
    for (const a of Object.keys(_cache).sort((x, y) => y - x)) {
      const hm = _cache[a].hm; const m = hm && hm[sec] && hm[sec][hid];
      if (m) return m;
    }
    return null;
  }

  // Registros de los años de `anios` escritos en esos diarios: Map('año|clave' → Set(ids)).
  function escritosEn(diarios, anios) {
    const m = new Map();
    diarios.forEach(o => TIPOS.forEach(T => cada(o, T, (id, v, a) => {
      if (!anios.has(a)) return;
      const key = a + '|' + T.k; let s = m.get(key); if (!s) { s = new Set(); m.set(key, s); } s.add(id);
    })));
    return m;
  }

  // ── Combinar diarios de dos equipos (regla 1 de la cabecera) ─────────
  // ¿Está la versión exacta del archivo de cada año de ese diario? Sin versión anotada (un archivo real siempre la lleva) no hay qué esperar.
  const tengo = o => aniosDe(reconocer(o)).every(a => !verDe(o, a) || !!version(a, verDe(o, a)));
  // ¿Se puede combinar con esa nube? Con su archivo, o si es el mismo que ya decía el ancestro (lo que no está escrito no cambió).
  const puedeCombinar = (base, nube) => aniosDe(reconocer(nube)).every(a => !verDe(nube, a) || !!version(a, verDe(nube, a)) || (aniosDe(base).includes(a) && verDe(base, a) === verDe(nube, a)));
  // ¿Se puede mostrar? También si el año que falta ya faltaba acá en esa misma versión (archivo dañado: lo demás se sigue recibiendo).
  const puedeAplicar = o => { const s = globalS(); return aniosDe(reconocer(o)).every(a => !verDe(o, a) || !!version(a, verDe(o, a)) || (aniosDe(s).includes(a) && verDe(s, a) === verDe(o, a) && !alDia(s, a))); };

  // Valores que tenían en el archivo los registros que el diario de este equipo lleva editados. Se guardan al lado de la copia local
  // (app.js, _lsGuardar): si se pierde IndexedDB con cambios sin subir, alcanza con esto para saber qué se editó. previos-al-lado
  const _PREV_K = '_anualPrevios';
  function leerPrevios() { try { return JSON.parse(localStorage.getItem(_PREV_K) || '{}') || {}; } catch (e) { return {}; } }
  function guardarPrevios() {
    const o = _ultimo; if (!o || !tieneAnios(o)) return;
    const viejo = leerPrevios(), out = {};
    aniosDe(o).forEach(a => {
      const v = verDe(o, a), c = version(a, v);
      if (!c) { if (viejo[a]) out[a] = viejo[a]; return; }
      out[a] = { v, d: {} };
    });
    TIPOS.forEach(T => cada(o, T, (id, x, a) => {
      const c = out[a] && version(a, out[a].v), m = c && c.datos.get(T.k), y = m && m.get(id);
      if (y) (out[a].d[T.k] || (out[a].d[T.k] = [])).push(y.u === undefined ? [id, y.v] : [id, y.v, y.u]);
    }));
    const s = JSON.stringify(out);
    try { if (localStorage.getItem(_PREV_K) !== s) localStorage.setItem(_PREV_K, s); } catch (e) {}
  }
  // Sin la versión con la que se armó el diario de este equipo: se usa otra (lo que no escribió es lo que no tocó, valga lo que valga)
  // con los valores previos de lo que sí tocó.
  function supuesta(a, v, otra) {
    if (!otra) return null;
    const p = leerPrevios()[a], c = combinar(otra, { datos: new Map(), borrados: new Map() });
    c.ver = v;
    if (p && p.v === v && esObj(p.d)) Object.keys(p.d).forEach(k => {
      let m = c.datos.get(k); if (!m) { m = new Map(); c.datos.set(k, m); }
      p.d[k].forEach(t => { m.set(String(t[0]), entrada(t[1], t[2])); const b = c.borrados.get(k); if (b) b.delete(String(t[0])); });
    });
    c.datos.forEach(m => m.forEach((x, id) => { if (x.prim === undefined) m.set(id, entrada(x.v, x.u)); }));   // combinar() arma entradas sin la marca de valor simple
    indexar(c);
    ev('archivo-version-supuesta', { anio: a, ver: v, conPrevios: !!(p && p.v === v) });
    return c;
  }
  // Listas de la sección _archivo: queda lo que está en los dos lados o lo que sumó uno; lo que un lado sacó del ancestro se va.
  function tresVias(b, l, c, clave) {
    const mapa = x => new Map((x || []).map(y => [clave(y), y])), B = mapa(b), L = mapa(l), C = mapa(c), out = [];
    new Set([...C.keys(), ...L.keys()]).forEach(k => {
      if (L.has(k) && C.has(k)) out.push(L.get(k).c && !C.get(k).c ? L.get(k) : C.get(k));
      else if (!B.has(k)) out.push(L.has(k) ? L.get(k) : C.get(k));
    });
    return out;
  }
  // base, local y nube: diarios. fn(base, local, nube): la combinación de siempre de app.js. Devuelve el diario combinado, armado contra
  // la versión del archivo de la nube, que queda en uso: quien llama reemplaza S con conArchivo(resultado). vistas-completas
  function combinar3(base, local, nube, fn, op) {
    op = op || {};
    if (!puedeCombinar(base, nube)) throw new Error('archivo-faltante');
    const conBase = !!(base && Object.keys(base).length), cN = cachePara(nube), hechas = new Map();
    const ocultos = aniosDe(nube).filter(a => !cN[a]);
    const cacheLocal = o => {   // la versión de cada diario de este equipo; si se perdió, la supuesta (una sola por versión: lo que ninguno escribió queda igual)
      const c = {};
      aniosDe(o).forEach(a => {
        if (ocultos.includes(a)) return;
        const v = verDe(o, a), key = a + '|' + v, m = _vers.get(a);
        // Si en la nube ese año no está archivado (se volvió a una versión de antes), lo que este equipo no puede leer es lo que ella tiene escrito.
        if (!hechas.has(key)) hechas.set(key, version(a, v) || supuesta(a, v, cN[a] || (!aniosDe(nube).includes(a) && combinar(vacio(a), extraer(nube, a, false))) || _cache[a] || (m && [...m.values()].pop()) || null));
        if (hechas.get(key)) c[a] = hechas.get(key);
      });
      return c;
    };
    // Sin ancestro, lo que este equipo da por borrado también se saca de la vista de la nube (si no, la unión lo traería).
    const extra = [];
    if (!conBase) aniosDe(nube).forEach(a => { if (cN[a]) borrarDe(local).forEach(b => { if (b.g || +b.a === a) extra.push(Object.assign({}, b, { a })); }); });
    const nubeX = extra.length ? Object.assign({}, nube, { _archivo: Object.assign({}, nube._archivo, { borrar: borrarDe(nube).concat(extra) }) }) : nube;
    const vista = (o, c) => conCache(c, () => conArchivo(o));
    const B = conBase ? vista(base, cacheLocal(base)) : base, L = vista(local, cacheLocal(local)), N = vista(nubeX, cN);
    const limpio = o => {
      if (!o || !o._archivo) return o;
      const x = Object.assign({}, o); delete x._archivo;
      if (ocultos.length) x._archivo = { anios: ocultos };
      return x;
    };
    const out = Object.assign({}, fn(limpio(B), limpio(L), limpio(N)));
    delete out._archivo;
    // Qué años están archivados y en qué versión lo dice solo la nube: archivar y conciliar escriben los dos documentos a la vez.
    const anios = aniosDe(nube).sort((x, y) => x - y), set = new Set(anios), ver = {};
    const nueva = Object.assign({}, _cache, cN); ocultos.forEach(a => { delete nueva[a]; });
    if (!anios.length) { if (nube && nube._archivo) out._archivo = clon(nube._archivo); adoptar(nueva, 'combinado', false); _marcados.add(out); return out; }
    anios.forEach(a => { ver[a] = verDe(nube, a); });
    const esp = {}; anios.forEach(a => { if (esperaDe(nube, a)) esp[a] = esperaDe(nube, a); });
    const A = out._archivo = { anios, ver, ...(Object.keys(esp).length ? { espera: esp } : {}), borrar: tresVias(borrarDe(base), borrarDe(local), borrarDe(nube), b => String(b.id)).filter(b => b.g || set.has(+b.a)).map(b => Object.assign({}, b)) };
    adoptar(nueva, 'combinado', false);
    const relN = relevar(N, set), relO = relevar(out, set);
    A.borrar = A.borrar.filter(b => !lapidaViva(out, relO, b));
    if (op.explicito) {   // un hábito, rutina o cuenta que el libro de bajas da por borrado acá: lápida de grupo
      const ya = new Set(A.borrar.map(b => b.id)), hay = new Set(relO._grupos);
      relN._grupos.forEach(g => {
        const i = g.indexOf('|'), b = lapidaGrupo(g.slice(0, i), g.slice(i + 1));
        if (!hay.has(g) && !ya.has(b.id) && op.explicito(b.k, b.r, true)) A.borrar.push(b);
      });
    }
    anotarBorrados(out, api._detectarBorrados({ o: out, viejo: relN, nuevo: relO, anios, lap: contexto(out).lap, presente: (k, id) => presenteEn(relO, k, id), explicito: op.explicito }));
    _marcados.add(out);
    _vistos.set(out, relO);
    return diario(out, { anc: nube });
  }
  // Restaurar una versión vieja: lo de los años archivados queda como está hoy. Devuelve el diario (dar(): el de este momento, se pide después
  // de esperar) dicho contra la versión del archivo que tiene la nube, y la deja en uso; null si no se pudo leer. alinear-al-restaurar
  async function alinear(dar, nube) {
    const ver = {}, espera = {};
    reconocer(nube);
    for (const a of aniosDe(dar())) {
      if (esperaDe(nube, a)) espera[a] = esperaDe(nube, a);
      ver[a] = aniosDe(nube).includes(a) && verDe(nube, a) || await ultimaVersion(a);
      if (!ver[a] || !(await bajar(a, ver[a]))) return null;
    }
    const o = dar(), out = Object.assign({}, o, { _archivo: Object.assign({}, o._archivo, { ver: Object.assign({}, o._archivo.ver, ver), espera }) });
    if (!Object.keys(espera).length) delete out._archivo.espera;
    promover(out);
    return out;
  }
  // Cambios de un año cuyo archivo no está al día: no se suben hasta tenerlo (el otro equipo los tomaría por la versión completa).
  function frenado(nube, guardar) {
    if (aniosDe(guardar).some(a => aniosDe(nube).includes(a) && verDe(nube, a) && verDe(guardar, a) !== verDe(nube, a))) return true;   // nunca se sube un principal que no diga la versión de su archivo
    const falta = new Set(aniosDe(guardar).filter(a => verDe(guardar, a) && !alDia(guardar, a)));
    if (!falta.size) return false;
    const foto = o => {
      const l = [];
      TIPOS.forEach(T => cada(o, T, (id, v, a) => { if (falta.has(a)) l.push(T.k + '|' + id + '=' + estable(v)); }));
      borrarDe(o).forEach(b => { if (b.g || falta.has(+b.a)) l.push('x' + b.id); });
      return l.sort().join('\n');
    };
    return foto(nube) !== foto(guardar);
  }

  // ── Extraer registros de un año para escribir ─────────────────────────────
  // soloCambios: solo los que no están idénticos en la caché (o tienen lápida allí). Identidades repetidas en S no se
  // escriben (viven en el diario para siempre; escribirlas alternaría versiones en cada conciliación).
  function extraer(o, anio, soloCambios) {
    const datos = new Map(), hm = {};
    let n = 0;
    const c = _cache[anio];
    TIPOS.forEach(T => {
      const cuenta = new Map(), rs = [];
      cada(o, T, (id, v, a, u) => { cuenta.set(id, (cuenta.get(id) || 0) + 1); if (a === anio) rs.push([id, v, u]); });
      const m = new Map();
      rs.forEach(([id, v, u]) => {
        if (cuenta.get(id) !== 1) return;
        if (soloCambios && c) {
          const x = entradaArchivo(anio, T.k, id), sd = c.borrados.get(T.k);
          if (x && identico(v, x) && !(sd && sd.has(id))) return;
        }
        m.set(id, u === undefined ? { v } : { v, u });
        if (T.tipo === 'habitos') {
          const h = buscarHabito(o, u[0], u[1]);
          if (h) { (hm[u[0]] || (hm[u[0]] = {}))[u[1]] = { name: h.name || '', emoji: h.emoji || '' }; }
        }
      });
      if (m.size) { datos.set(T.k, m); n += m.size; }
    });
    return { datos, borrados: new Map(), hm, n };
  }
  function buscarHabito(o, sec, hid) {
    for (const r of ['habitTrackers', 'habitosArchivados']) {
      const arr = esObj(o[r]) ? o[r][sec] : null;
      const h = Array.isArray(arr) ? arr.find(x => x && x.id === hid) : null;
      if (h) return h;
    }
    return null;
  }

  // Combina el archivo previo con los cambios: por identidad gana la versión nueva; las lápidas se suman (y sacan el registro);
  // escribir un registro con lápida se la quita (la escritura explícita es posterior al borrado).
  function combinar(prev, cambios) {
    const c = vacio(prev.anio);
    c.ver = prev.ver;
    prev.datos.forEach((m, k) => c.datos.set(k, new Map(m)));
    prev.borrados.forEach((s, k) => c.borrados.set(k, new Set(s)));
    c.hm = JSON.parse(JSON.stringify(prev.hm || {}));
    (cambios.datos || new Map()).forEach((m, k) => {
      let d = c.datos.get(k); if (!d) { d = new Map(); c.datos.set(k, d); }
      const b = c.borrados.get(k);
      m.forEach((x, id) => { d.set(id, x.u === undefined ? { v: x.v } : { v: x.v, u: x.u }); if (b) b.delete(id); });
    });
    (cambios.borrados || new Map()).forEach((s, k) => {
      let b = c.borrados.get(k); if (!b) { b = new Set(); c.borrados.set(k, b); }
      const d = c.datos.get(k);
      s.forEach(id => { b.add(id); if (d) d.delete(id); });
    });
    Object.keys(cambios.hm || {}).forEach(sec => { c.hm[sec] = Object.assign({}, c.hm[sec], cambios.hm[sec]); });
    c.n = 0; c.datos.forEach(m => { c.n += m.size; });
    return c;
  }

  const refAnio = (anio, bak) => _db.collection('appdata').doc('archive_' + anio + (bak ? '_bak' : ''));
  const refInicial = anio => _db.collection('appdata').doc('inicial_archive_' + anio);   // la primera versión de cada año: se escribe una sola vez y no se pisa nunca
  const fallo = code => Object.assign(new Error(code), { code });
  const verSnap = s => (s.exists && +s.data().ver) || 0;
  const conTope = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('lento')), ms))]);

  // ¿Se ve lo mismo? Mismos registros (con repetidos) y mismo resto del estado; el orden dentro de las listas no cuenta.
  function mismaVista(x, y) {
    const foto = o => {
      const m = new Map(), mas = k => m.set(k, (m.get(k) || 0) + 1);
      TIPOS.forEach(T => {
        cada(o, T, (id, v) => mas(T.k + '|' + id + '=' + estable(v)));
        const val = leerValor(o, T);
        if (T.tipo === 'lista' && Array.isArray(val)) mas('n|' + T.k + '=' + val.length);
        if (T.tipo === 'grupos' && esObj(val)) Object.keys(val).forEach(g => { if (Array.isArray(val[g]) && val[g].length) mas('n|' + T.k + '|' + g + '=' + val[g].length); });
      });
      ['habitTrackers', 'habitosArchivados'].forEach(R => { if (esObj(o[R])) Object.keys(o[R]).forEach(s => { if (Array.isArray(o[R][s])) o[R][s].forEach(h => mas('h|' + R + '|' + s + '=' + estable(esObj(h) ? Object.assign({}, h, { days: 0 }) : h))); }); });
      Object.keys(o).forEach(k => {
        if (k === '_archivo' || TIPO[k] || k === 'habitTrackers' || k === 'habitosArchivados') return;
        mas('r|' + k + '=' + estable(k === 'foco' && esObj(o.foco) ? Object.assign({}, o.foco, { dias: 0 }) : o[k]));
      });
      return m;
    };
    const X = foto(x), Y = foto(y);
    return X.size === Y.size && [...X].every(([k, n]) => Y.get(k) === n);
  }

  // ── mudar: el archivo de esos años y el principal, en UNA transacción (regla 2 de la cabecera) ─────────
  // P: lo confirmado por la nube (ver api.confirmado). v: su vista completa. porAnio: Map(año → cambios { datos, borrados, hm }). borrar: las
  // lápidas que quedan en el principal. op.reemplazar (archivar): el año pasa a ser exactamente `cambios`. archivo-y-principal-juntos
  // Si algo falla no se toca nada local: lo que haya llegado a la nube se recibe después como una versión de otro equipo.
  async function mudar(P, v, porAnio, borrar, op) {
    op = op || {};
    const s = globalS(), anios = [...porAnio.keys()];
    let nd = null, escritos = null;
    if (!window.fflate) return { ok: false, motivo: 'sin-fflate' };
    if (!P.tomar()) return { ok: false, motivo: 'pendiente' };
    try {
      try {
        await P.tx(async (tx, escribirPrincipal) => {
          escritos = {};
          const l = [];
          for (const a of anios) l.push({ a, arch: await tx.get(refAnio(a)), bak: await tx.get(refAnio(a, true)), ini: await tx.get(refInicial(a)) });
          const ver = Object.assign({}, v._archivo && v._archivo.ver);
          l.forEach(x => {
            x.prev = x.arch.exists ? x.arch.data() : null;
            if (!op.reemplazar && (!x.prev || (+x.prev.ver || 0) !== verDe(v, x.a))) { _prob[x.a] = x.prev ? 'otra-version' : 'falta'; throw fallo(x.prev ? 'nube-adelantada' : 'archivo-falta'); }
            let prev; try { prev = decodificar(x.prev, x.a); } catch (e) { _prob[x.a] = 'danado'; throw fallo('archivo-danado'); }   // ilegible: no se escribe nada
            const c = combinar(op.reemplazar ? vacio(x.a) : prev, porAnio.get(x.a));   // reemplazar: si el año ya tuvo un archivo (se restauró una copia de antes de archivar), lo borrado no vuelve
            c.ver = ver[x.a] = Math.max(verSnap(x.arch), verSnap(x.bak), verSnap(x.ini)) + 1;
            x.doc = codificar(c);
            escritos[x.a] = decodificar(x.doc, x.a); escritos[x.a].doc = x.doc;
          });
          const o = Object.assign({}, v, { _archivo: Object.assign({}, v._archivo, { anios: [...new Set(aniosDe(v).concat(anios))].sort((x, y) => x - y), ver, borrar }) });
          const igualQueAntes = conCache(Object.assign({}, _cache, escritos), () => { const cx = contexto(o, P.estado, retenidos(o)); nd = quitarArchivado(o, relevar(o, cx.aniosSet, cx)); return mismaVista(conArchivo(nd), v); });
          if (!igualQueAntes) throw fallo('vista-distinta');   // mudar-no-cambia-lo-que-se-ve
          l.forEach(x => {
            if (x.prev) tx.set(refAnio(x.a, true), Object.assign({}, x.prev, { copiadoEl: Date.now() }));   // respaldo ANTES de pisar
            tx.set(refAnio(x.a), x.doc);
            if (!x.ini.exists) tx.set(refInicial(x.a), Object.assign({}, x.prev || x.doc, { copiadoEl: Date.now() }));   // copia-inicial-del-ano
          });
          await escribirPrincipal(nd);
        });
      } catch (e) {
        const motivo = ['muy-grande', 'nube-adelantada', 'archivo-falta', 'archivo-danado', 'vista-distinta'].includes(e && e.code) ? e.code : 'escritura-fallida';
        ev('archivo-escritura-fallo', { anios, motivo, msg: String((e && (e.code || e.message)) || e).slice(0, 60) });
        return { ok: false, motivo };
      }
      // Releer y comparar: solo se confirma si el servidor devuelve exactamente lo escrito.
      try {
        const leidos = {};
        if (anios.length) await conTope(_db.runTransaction(async tx => { for (const a of anios) { const d = await tx.get(refAnio(a)); leidos[a] = d.exists ? d.data() : null; } }), 12000);
        const mal = anios.filter(a => { const x = leidos[a], y = escritos[a].doc; return !x || x.ver !== y.ver || x.stateZ !== y.stateZ || estable(x.borrados || {}) !== estable(y.borrados); });
        if (mal.length) throw new Error('distinto ' + mal.join());
      } catch (e) {
        ev('archivo-no-confirmado', { anios, msg: String((e && (e.code || e.message)) || e).slice(0, 60) });
        return { ok: false, motivo: 'verificacion-fallida' };
      }
      if (globalS() !== s || !P.sigue()) return { ok: false, motivo: 'estado-cambio' };   // se restauró otra versión, o pasó a mandar otra ventana, mientras se escribía
      adoptar(Object.assign({}, _cache, escritos), 'escritura', false);
      const locales = borrarDe(s);
      s._archivo = Object.assign({}, s._archivo, { anios: nd._archivo.anios.slice(), ver: Object.assign({}, nd._archivo.ver), borrar: tresVias(borrarDe(v), locales, borrarDe(nd), b => String(b.id)).map(b => Object.assign({}, b)) });
      const rel = relevar(s, new Set(aniosDe(s))), quedan = new Set(s._archivo.borrar.map(b => b.id));
      locales.forEach(b => { if (!b.c && !quedan.has(b.id) && !lapidaViva(s, rel, b)) s._archivo.borrar.push(b); });   // se volvió a borrar mientras se escribía
      _marcados.add(s);
      if (op.reemplazar) _vistos.set(s, relevar(v, new Set(aniosDe(s))));   // lo que se vio al archivar: algo borrado mientras se escribía queda anotado
      anios.forEach(a => ev('archivo-escrito', { anio: a, ver: escritos[a].ver, n: escritos[a].n }));
      P.listo();
      return { ok: true, ver: Object.assign({}, nd._archivo.ver) };
    } finally { P.soltar(); }
  }

  // ── restaurarArchivo: repone una copia del archivo de un año, y el principal pasa a pedir esa versión (en la misma transacción) ─────
  // Por defecto, archive_<año>_bak (y lo que había pasa a ser el _bak: nada se pierde). op.inicial: la primera versión que tuvo el año.
  // op.mejor: la que pide el principal si alguien la tiene (nube, respaldo o este equipo); si no, la más nueva que se pueda leer.
  // op.mejor: la mejor copia que haya acá o en la nube. Si no es la que pide el principal (N) sino una anterior, no escribe nada y lo dice
  // ({ motivo: 'copia-vieja', fecha }), salvo op.igual; en ese caso queda anotado que se espera N (regla 4). op.exacta: solo N, y solo si
  // hace falta (lo usa revisar). reponer-no-pisa-lo-ultimo
  async function restaurarArchivo(anio, op) {
    op = op || {};
    anio = parseInt(anio, 10);
    if (!anio || typeof _db === 'undefined') return { ok: false, motivo: 'anio-invalido' };
    const D = api.principal ? api.principal() : null;
    let esperado = null, conPrincipal = false, propias = [], vieja = false, fecha = 0;
    if (op.mejor || op.exacta) {
      try { propias = (await conTope(Promise.all([idbLeer(anio), idbLeer(anio + '_prev')]), 5000)).filter(Boolean).map(d => leerDoc(anio, d, 'local')).filter(Boolean); } catch (e) {}
      if (_vers.get(anio)) propias = [..._vers.get(anio).values()].concat(propias);
    }
    try {
      await _db.runTransaction(async tx => {
        conPrincipal = false;
        const P0 = D ? await D.leer(tx) : null;
        const lee = async ref => { const d = await tx.get(ref); return { ver: verSnap(d), data: d.exists ? d.data() : null, c: d.exists ? leerDoc(anio, d.data(), 'restaurar') : null }; };
        const cur = await lee(refAnio(anio)), bak = await lee(refAnio(anio, true)), ini = await lee(refInicial(anio));
        const pide = P0 ? verDe(P0.estado, anio) : 0, espera = P0 ? esperaDe(P0.estado, anio) : 0, quiere = espera || pide;
        let desde = op.inicial ? ini.c : bak.c;
        vieja = false;
        if (op.mejor || op.exacta) {
          const l = [cur.c, bak.c].concat(propias, ini.c).filter(Boolean), justa = l.find(c => origen(c) === quiere);
          if (op.exacta && (!quiere || (cur.c && cur.ver === pide && !(espera && justa)))) throw fallo('sano');
          if (op.exacta && !justa) throw fallo('sin-exacta');
          if (espera && !justa && cur.c && cur.ver === pide) { fecha = cur.c.escritoEl; throw fallo('ya-repuesta'); }   // otro equipo ya repuso una anterior y está sana: no hay nada mejor que poner
          desde = justa || l.sort((x, y) => origen(y) - origen(x))[0];
          // Con una espera anotada solo sirve N: la anterior ya repuesta lleva un número más alto que N sin ser más nueva. espera-solo-termina-con-la-exacta
          vieja = !!desde && (espera ? !justa : origen(desde) < quiere);
          fecha = desde ? desde.escritoEl : 0;
          if (vieja && !op.igual) throw fallo('copia-vieja');
        }
        if (!desde) throw fallo('sin-respaldo');   // el respaldo tiene que ser legible antes de reponerlo
        esperado = Object.assign({}, desde.doc || codificar(desde), { ver: Math.max(pide, quiere, cur.ver, bak.ver, ini.ver) + 1, restauradoEl: Date.now(), _cv: VERSION_ANUAL });   // reponer-version-coherente
        delete esperado.copiadoEl; delete esperado.es;
        if (cur.c) tx.set(refAnio(anio, true), Object.assign({}, cur.data, { copiadoEl: Date.now() }));   // uno ilegible no pisa el respaldo
        tx.set(refAnio(anio), esperado);
        if (P0 && aniosDe(P0.estado).includes(anio)) {
          const A = Object.assign({}, P0.estado._archivo), esp = Object.assign({}, A.espera);
          if (vieja) esp[anio] = quiere; else delete esp[anio];
          if (Object.keys(esp).length) A.espera = esp; else delete A.espera;
          // las lápidas ya pasadas al archivo volverían a tapar lo repuesto
          await D.escribir(tx, P0.doc, Object.assign({}, P0.estado, { _archivo: Object.assign({}, A, { ver: Object.assign({}, A.ver, { [anio]: esperado.ver }), borrar: borrarDe(P0.estado).filter(b => !(b.c && (b.g || +b.a === anio))) }) }));
          conPrincipal = true;
        }
        ev('archivo-repuesto', { anio, desde: origen(desde), pedida: quiere, ver: esperado.ver });
      });
    } catch (e) {
      if (e && e.code === 'sano') return { ok: true, sano: true };
      if (e && e.code === 'ya-repuesta') {
        ev('archivo-ya-repuesto', { anio, fecha });
        if (api.sincronizar) await api.sincronizar();
        const s = globalS();
        return Object.assign({ ok: true, ver: verDe(s, anio) }, esperaDe(s, anio) || !alDia(s, anio) ? { vieja: true, fecha } : {});
      }
      if (e && e.code === 'copia-vieja') { ev('archivo-copia-vieja', { anio, fecha }); return { ok: false, motivo: 'copia-vieja', fecha }; }
      ev('archivo-restaurar-fallo', { anio, msg: String((e && (e.code || e.message)) || e).slice(0, 60) });
      return { ok: false, motivo: (e && e.code) || 'escritura-fallida' };
    }
    try {
      let l = null; await conTope(_db.runTransaction(async tx => { const d = await tx.get(refAnio(anio)); l = d.exists ? d.data() : null; }), 12000);
      const siguio = !!l && +l.ver > esperado.ver && !!leerDoc(anio, l, 'restaurar');   // otro equipo ya escribió encima (el que conservaba la última la recuperó)
      if (!siguio && (!l || l.ver !== esperado.ver || l.stateZ !== esperado.stateZ)) return { ok: false, motivo: 'verificacion-fallida' };
    } catch (e) { return { ok: false, motivo: 'verificacion-fallida' }; }
    recordar(leerDoc(anio, esperado, 'restaurar')); delete _prob[anio];
    ev('archivo-restaurado', { anio, ver: esperado.ver, vieja });
    if (conPrincipal) await api.sincronizar();   // este equipo lo recibe igual que los demás: como una versión nueva de la nube
    const s = globalS();
    if (vieja && verDe(s, anio) > esperado.ver && !esperaDe(s, anio)) vieja = false;   // la última ya volvió
    return vieja ? { ok: true, ver: esperado.ver, vieja, fecha } : { ok: true, ver: esperado.ver };
  }
  // ¿El archivo de la nube de cada año está sano? Si se dañó, falta o se repuso una copia anterior, y este equipo tiene la versión exacta que
  // corresponde, la vuelve a subir. Devuelve lo que hizo ([] si todo estaba bien). revisar-repone-la-exacta
  async function revisar() {
    const s = globalS(), out = [];
    if (!hayDb()) return out;
    for (const a of aniosDe(s)) {
      if (!alDia(s, a)) continue;   // sin su copia no hay nada que ofrecer: lo ve cargarAnio
      let mal = !!esperaDe(s, a) && origen(_cache[a]) === esperaDe(s, a);
      if (!mal) try { const d = await conTope(refAnio(a).get(), 12000); mal = !d.exists || (+d.data().ver || 0) !== verDe(s, a) || !leerDoc(a, d.data(), 'revisar'); } catch (e) { continue; }
      if (!mal) continue;
      const r = await restaurarArchivo(a, { exacta: true });
      if (!r.sano && r.motivo !== 'sin-exacta') out.push(Object.assign({ anio: a }, r));
    }
    return out;
  }

  // ── IndexedDB (copia local por año; mismo estilo que caja-negra.js) ──────
  let dbP = null;
  function abrirIdb() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      const rq = indexedDB.open(IDB_NOMBRE, 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore(IDB_STORE); };
      rq.onsuccess = () => { const d = rq.result; d.onversionchange = () => { try { d.close(); } catch (e) {} dbP = null; }; res(d); };
      rq.onerror = () => rej(rq.error || new Error('idb-open'));
      rq.onblocked = () => rej(new Error('idb-blocked'));
    });
    dbP.catch(() => { dbP = null; });
    return dbP;
  }
  function idbTx(modo, fn) {
    return abrirIdb().then(d => new Promise((res, rej) => {
      const t = d.transaction([IDB_STORE], modo);
      let out;
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error || new Error('idb-tx'));
      t.onabort = () => rej(t.error || new Error('idb-abort'));
      fn(t.objectStore(IDB_STORE), v => { out = v; });
    }));
  }
  const idbLeer = clave => idbTx('readonly', (st, set) => { const rq = st.get(clave); rq.onsuccess = () => set(rq.result || null); });
  // Quedan dos versiones: la actual y la anterior. Si la app se cierra entre guardar el archivo y guardar el diario, el diario de este
  // equipo se armó con la anterior y sin ella no se sabe qué editó.
  const idbGuardar = (anio, doc) => idbTx('readwrite', st => {
    const rq = st.get(anio);
    rq.onsuccess = () => {
      const cur = rq.result;
      if (cur && cur.ver > doc.ver) return;
      if (cur && cur.ver !== doc.ver) st.put(cur, anio + '_prev');
      st.put(doc, anio);
    };
  })
    .catch(e => ev('archivo-idb-error', { anio, msg: String((e && e.message) || e).slice(0, 60) }));

  // ── Bajar versiones del archivo ─────────────────────────────────────────────
  const hayDb = () => typeof _db !== 'undefined' && !!_db;
  // Deja en memoria (sin tocar S) la versión `ver` del archivo de ese año: del documento o de su respaldo. true si está.
  async function bajar(a, ver) {
    if (version(a, ver)) return true;
    if (!hayDb()) return false;
    let p = 'sin-red';
    try {
      const leer = d => (d && d.exists ? recordar(leerDoc(a, d.data(), 'servidor')) : null);
      let d = await conTope(refAnio(a).get(), 12000), b = null;
      leer(d);
      if (!version(a, ver)) {
        await conTope(_db.runTransaction(async tx => { d = await tx.get(refAnio(a)); b = await tx.get(refAnio(a, true)); }), 12000);   // el get() del iPhone puede traer una copia vieja
        const c = leer(d); leer(b);
        p = !d.exists ? 'falta' : !c ? 'danado' : 'otra-version';
      }
    } catch (e) { p = 'sin-red'; ev('archivo-carga-fallo', { anio: a, msg: String((e && (e.code || e.message)) || e).slice(0, 60) }); }
    if (version(a, ver)) { delete _prob[a]; return true; }
    _prob[a] = p; ev('archivo-sin-version', { anio: a, ver, causa: p });
    return false;
  }
  async function ultimaVersion(a) {
    let c = null;
    try { await conTope(_db.runTransaction(async tx => { const d = await tx.get(refAnio(a)); c = d.exists ? recordar(leerDoc(a, d.data(), 'servidor')) : null; }), 12000); } catch (e) {}
    return c ? c.ver : 0;
  }
  // Lo que haga falta para leer ese diario. true si quedó todo.
  async function traer(o) {
    reconocer(o);
    await Promise.all(aniosDe(o).filter(a => verDe(o, a)).map(a => bajar(a, verDe(o, a))));
    return tengo(o);
  }
  async function deDisco(a) {
    let docs = [];
    try { docs = await conTope(Promise.all([idbLeer(a + '_prev'), idbLeer(a)]), 5000); } catch (e) { ev('archivo-idb-error', { anio: a, msg: String((e && e.message) || e).slice(0, 60) }); }
    return docs.filter(Boolean).map(d => { const c = recordar(leerDoc(a, d, 'local')); if (c) c.enDisco = c.doc; return c; }).filter(Boolean);
  }
  // Arranque: las versiones de la copia local y, de la nube, lo que pida la nube; si se perdió la versión con la que se armó el diario de
  // este equipo (locales), se la busca en el archivo y en su respaldo. true si quedó todo lo de la nube.
  async function arrancar(nube, ...locales) {
    const os = [nube, ...locales].filter(Boolean);
    await Promise.all([...new Set(os.flatMap(aniosDe))].map(deDisco));
    if (!nube) return true;
    if (!(await traer(nube))) return false;
    for (const o of locales) for (const a of aniosDe(o)) {
      const v = verDe(o, a);
      if (!v || version(a, v) || !hayDb()) continue;
      try { await conTope(_db.runTransaction(async tx => { for (const bak of [true, false]) { const d = await tx.get(refAnio(a, bak)); if (d.exists) recordar(leerDoc(a, d.data(), 'servidor')); } }), 12000); } catch (e) {}
    }
    return true;
  }
  // La versión del archivo que pide S, para un S que ya está en pantalla sin ella (se suma con 'cm-anual-cargado').
  async function cargarAnio(anio) {
    anio = parseInt(anio, 10);
    if (!anio) return { ok: false, motivo: 'anio-invalido' };
    const quiere = verDe(globalS(), anio), listo = () => quiere ? version(anio, quiere) : (_vers.has(anio) ? [..._vers.get(anio).values()].pop() : null);
    let fuente = null;
    if (!listo()) { await deDisco(anio); reconocer(globalS()); if (listo()) fuente = 'local'; }
    if (!listo()) { if (quiere) await bajar(anio, quiere); else await ultimaVersion(anio); if (listo()) fuente = 'servidor'; }
    const c = listo(), s = globalS();
    if (c && (!quiere || verDe(s, anio) === quiere)) adoptar(Object.assign({}, _cache, { [anio]: c }), fuente || 'memoria', true);   // S pudo cambiar mientras se bajaba
    return { ok: !!_cache[anio] && (!quiere || alDia(s, anio)), ver: _cache[anio] ? _cache[anio].ver : null, fuente, faltante: _prob[anio] === 'falta' };
  }
  function cargarTodos() { return Promise.all(faltan().map(cargarAnio)); }

  // Todos los años de S._archivo.anios cargados y al día.
  function completo() { return !faltan().length; }
  function faltan() { const s = globalS(); return aniosDe(s).filter(a => !alDia(s, a)); }

  // ── conciliar ─────────────────────────────────────────────────────────────
  let _conciliando = null;
  function conciliar() {
    if (_conciliando) return _conciliando;
    _conciliando = _conciliar().finally(() => { _conciliando = null; });
    return _conciliando;
  }
  async function _conciliar() {
    const s = globalS();
    if (!tieneAnios(s)) return { ok: true, nada: true };
    if (!_marcados.has(s)) return { ok: false, motivo: 'sin-marca' };
    if (!completo()) return { ok: false, motivo: 'incompleto' };
    const P = api.confirmado();
    if (!P || !P.estado) return { ok: false, motivo: 'pendiente' };   // con algo sin subir se concilia después de ese guardado
    const v = conArchivo(clon(P.estado));   // lo que la nube tiene, no S: solo se muda de lugar lo confirmado (regla 2). conciliar-sobre-lo-confirmado
    if (!tieneAnios(v)) return { ok: true, nada: true };
    if (!aniosDe(v).every(a => alDia(v, a))) return { ok: false, motivo: 'incompleto' };
    const set = new Set(aniosDe(v)), res = { ok: true, escritos: [], fallidos: [] };

    // Identidad → año de cada registro vivo (para registros movidos de año).
    const vivos = new Map();
    TIPOS.forEach(T => { const m = new Map(); cada(v, T, (id, x, a) => m.set(id, a)); vivos.set(T.k, m); });
    // Una lápida anotada cuyo registro volvió a estar (deshacer, re-carga) ya no corresponde.
    const relV = relevar(v, set), borrar = [], sobran = new Set(), hechas = new Set(), porAnio = new Map();
    borrarDe(v).forEach(b => { if (lapidaViva(v, relV, b)) sobran.add(b.id); else if (!b.c && TIPO[b.k]) borrar.push(b); });
    const ret = retenidos(v);
    let resto = ret.size > 0;   // una lápida de grupo no queda confirmada mientras falte un año
    let otra = false;
    for (const a of aniosDe(v)) {
      if (ret.has(a)) continue;   // se repuso una copia anterior y se espera la última: lo editado sigue escrito en el diario. retenido-no-concilia
      const cambios = extraer(v, a, true);
      const lapida = (k, id) => { let st = cambios.borrados.get(k); if (!st) { st = new Set(); cambios.borrados.set(k, st); } st.add(id); };
      const pend = borrar.filter(b => !b.g && +b.a === a);
      pend.forEach(b => lapida(b.k, ridDe(b)));
      borrar.forEach(b => { const m = b.g && _cache[a].datos.get(b.k); if (m) m.forEach((x, id) => { if (deGrupo(b.k, b.r, id)) lapida(b.k, id); }); });
      // Registro que se movió a otro año: su copia vieja en este archivo recibe lápida (está vivo en el diario, no se pierde nada).
      _cache[a].datos.forEach((m, k) => {
        const vk = vivos.get(k); if (!vk) return;
        m.forEach((x, id) => { if (vk.has(id) && vk.get(id) !== a) lapida(k, id); });
      });
      let nb = 0; cambios.borrados.forEach(st => { nb += st.size; });
      if (!cambios.n && !nb) continue;
      if (porAnio.size === 3) { resto = otra = true; continue; }   // una transacción escribe hasta 10 MiB (tres documentos por año): el resto, en la próxima vuelta
      pend.forEach(b => hechas.add(b.id));
      porAnio.set(a, cambios);
      res.escritos.push({ anio: a, n: cambios.n, lapidas: nb });
    }
    if (!resto) borrar.forEach(b => { if (b.g) hechas.add(b.id); });   // la de grupo vale para todos los años
    // Lápidas confirmadas hace más de 60 días: ya están en el documento del año; salen del diario.
    const t = Date.now(), lim = t - DIAS_LAPIDA * 86400000;
    const quedan = borrarDe(v).filter(b => !sobran.has(b.id) && !(b.c && b.c < lim)).map(b => (hechas.has(b.id) && !b.c ? Object.assign({}, b, { c: t }) : b));
    if (!porAnio.size && estable(quedan) === estable(borrarDe(v))) {
      // Nada para el archivo; ¿el diario lleva algo que ya es igual a lo archivado (un cambio que se deshizo)?
      const cuantos = o => { let n = 0; escritosEn([o], set).forEach(x => { n += x.size; }); return n; }, cx = contexto(v, P.estado, ret);
      if (cuantos(quitarArchivado(v, relevar(v, set, cx))) >= cuantos(P.estado)) return res;
    }
    const r = await mudar(P, v, porAnio, quedan);
    if (!r.ok) return { ok: false, motivo: r.motivo, escritos: [], fallidos: res.escritos.map(x => ({ anio: x.anio, motivo: r.motivo })) };
    res.escritos.forEach(x => { x.ver = r.ver[x.anio]; });
    if (otra) { const r2 = await _conciliar(); res.ok = r2.ok; res.escritos.push(...(r2.escritos || [])); res.fallidos.push(...(r2.fallidos || [])); }
    return res;
  }

  // ── archivar ──────────────────────────────────────────────────────────────
  // Los dos equipos al día = el corte de versión (CM_CORTE de app.js, el mismo número que las reglas exigen para escribir) ya es
  // ≥ VERSION_ANUAL: ningún equipo con una versión anterior a este código puede guardar. El corte lo sube el LEAD en enero, cuando
  // los dos equipos tengan esta versión; mientras tanto da false y archivar se niega. Las pruebas lo reemplazan con () => true.
  api.equiposAlDia = function () {
    try { return typeof CM_CORTE === 'number' && CM_CORTE >= VERSION_ANUAL; } catch (e) { return false; }
  };

  // Último estado confirmado por la nube, sin nada propio por subir; null si no lo hay. Lo pone app.js: { estado, tomar() (ocupa el
  // guardado; false si ya no vale), tx(fn(tx, escribirPrincipal)) (solo si la nube sigue en esa versión), sigue() (¿esta ventana
  // sigue mandando?), listo() (lo escrito quedó: es el
  // ancestro), soltar() }. api.principal() → { leer(tx), escribir(tx, doc, estado) }, api.sincronizar(), api.ancestro() y
  // api.explicito(k, id, grupo) también las pone app.js.
  api.confirmado = function () { return typeof _anualConfirmado === 'function' ? _anualConfirmado() : null; };
  api.principal = function () { return typeof _anualPrincipal === 'object' ? _anualPrincipal : null; };
  api.sincronizar = function () { return typeof _anualSincronizar === 'function' ? _anualSincronizar() : null; };
  api.ancestro = function () { return typeof _anualAncestro === 'function' ? _anualAncestro() : null; };
  api.explicito = function (k, id, grupo) { return typeof _anualExplicito === 'function' && _anualExplicito(k, id, grupo); };

  async function archivar(anio, opts) {
    opts = opts || {};
    anio = parseInt(anio, 10);
    const actual = new Date().getFullYear();
    if (!anio || anio > actual - 1) return { ok: false, motivo: 'anio-invalido' };
    if (opts.confirmo !== true) return { ok: false, motivo: 'sin-confirmar' };
    if (!api.equiposAlDia()) return { ok: false, motivo: 'equipos-desactualizados' };
    const s = globalS();
    if (!s || typeof s !== 'object') return { ok: false, motivo: 'sin-estado' };
    if (aniosDe(s).includes(anio)) return { ok: false, motivo: 'ya-archivado' };
    if (tieneAnios(s) && !_marcados.has(s)) return { ok: false, motivo: 'sin-marca' };
    // Se archiva lo que la nube tiene confirmado: si hay algo por subir, se espera a que suba.
    let conf = api.confirmado();
    for (let i = 0; !conf && i < 80; i++) { await new Promise(res => setTimeout(res, 250)); conf = api.confirmado(); }
    if (!conf || !conf.estado) return { ok: false, motivo: 'sin-confirmar-nube' };
    const v = conArchivo(clon(conf.estado));
    if (aniosDe(v).includes(anio)) return { ok: false, motivo: 'ya-archivado' };
    const cambios = extraer(v, anio, false);
    if (!cambios.n) return { ok: false, motivo: 'sin-datos' };
    // No se poda nada de S: el año queda anotado y el diario deja de llevar lo idéntico.
    const r = await mudar(conf, v, new Map([[anio, cambios]]), borrarDe(v), { reemplazar: true });
    if (!r.ok) return r;
    ev('archivo-anio-archivado', { anio, n: cambios.n, ver: r.ver[anio] });
    return { ok: true, anio, n: cambios.n, ver: r.ver[anio] };
  }

  // ── API ───────────────────────────────────────────────────────────────────
  Object.assign(api, {
    VERSION_ANUAL, TIPOS,
    diario, conArchivo, cargarAnio, cargarTodos, completo, conciliar, archivar, restaurarArchivo, revisar, estable,
    combinar3, puedeCombinar, puedeAplicar, tengo, traer, arrancar, promover, pleno, alinear, frenado, faltan, borrarGrupo, guardarPrevios,
    problemas: () => Object.assign({}, _prob),
    marcado: o => _marcados.has(desenvolver(o)),
    // Solo para pruebas.
    _t: {
      reset() { _cache = {}; _vers = new Map(); _prob = {}; _ultimo = null; _global = new Map(); _marcados = new WeakSet(); _vistos = new WeakMap(); _avisadoSinMarca = new WeakSet(); },
      cache: () => _cache,
      decodificar, codificar, aceptar, extraer,
      // Arma un documento fmt 2 desde { clave: [[id, v, u?]] } (para simular lo que escribió otro equipo).
      doc(anio, d, ver, borrados) {
        const c = vacio(anio); c.ver = ver || 1;
        Object.keys(d || {}).forEach(k => c.datos.set(k, new Map(d[k].map(t => [String(t[0]), t.length > 2 ? { v: t[1], u: t[2] } : { v: t[1] }]))));
        Object.keys(borrados || {}).forEach(k => c.borrados.set(k, new Set(borrados[k])));
        return codificar(c);
      },
    },
  });
  return api;
})();
