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
     · Un registro sale del diario solo si: su año está archivado, el archivo de ese año está cargado y al día
       (ver ≥ S._archivo.ver[año]), su identidad es ÚNICA en S, está idéntico (JSON con claves ordenadas), no tiene lápida
       y no aparece vivo en el archivo de OTRO año. En cualquier duda, se queda en el diario.
     · Un borrado se deduce SOLO de lo que este equipo vio en S y ya no está (_visto, por objeto). Nunca de «está en el
       archivo y no en S». Frenos: >20 por llamada, >50 por día o >5 % de un año → no se anota nada y vuelven a aparecer.
     · Las lápidas filtran solo registros del archivo, nunca uno vivo del diario.
     · El archivo se escribe en transacción (leer → combinar → copia _bak → ver+1) y se relee: si no coincide, no se confirma.
   Cableado en S4b: app.js pasa por conArchivo todo reemplazo de S y usa diario para lo que escribe o compara con la nube.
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
    // Índice anidado de hábitos ('sec|idHábito' → fecha): evita armar 'sec|id|fecha' por cada día en cada diario().
    const parte = id => { const i = id.lastIndexOf('|'); return i < 0 ? null : [id.slice(0, i), id.slice(i + 1)]; };
    const mh = c.datos.get('habitos');
    if (mh) mh.forEach((x, id) => { const p = parte(id); if (!p) return; let m = c.hab.get(p[0]); if (!m) { m = new Map(); c.hab.set(p[0], m); } m.set(p[1], x); });
    const bh = c.borrados.get('habitos');
    if (bh) bh.forEach(id => { const p = parte(id); if (!p) return; let s = c.habBorr.get(p[0]); if (!s) { s = new Set(); c.habBorr.set(p[0], s); } s.add(p[1]); });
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

  // Acepta un documento en la caché si no es más viejo que lo que hay. Devuelve true si la caché cambió.
  function aceptar(anio, doc, fuente) {
    let c;
    try { c = decodificar(doc, anio); }
    catch (e) { ev('archivo-ilegible', { anio, fuente, msg: String((e && e.message) || e).slice(0, 60) }); return false; }
    const prev = _cache[anio];
    if (prev && prev.ver > c.ver) return false;
    if (prev && prev.ver === c.ver && prev.escritoEl === c.escritoEl) return false;   // misma versión: el índice no se rehace
    _cache[anio] = c;
    rehacerGlobal();
    try { window.dispatchEvent(new CustomEvent('cm-anual-cargado', { detail: { anio, ver: c.ver, fuente } })); } catch (e) {}
    return true;
  }

  // Archivo de `a` usable para decidir qué sale del diario: cargado y no más viejo que lo que dice S.
  const alDia = (o, a) => !!_cache[a] && _cache[a].ver >= verDe(o, a);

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
  function contexto(o) {
    const anios = aniosDe(o);
    const sB = new Map();
    const B = esObj(o._archivo) && Array.isArray(o._archivo.borrar) ? o._archivo.borrar : [];
    B.forEach(b => { if (!b || b.k == null || (b.r == null && b.id == null)) return; const key = (+b.a) + '|' + b.k; let s = sB.get(key); if (!s) { s = new Set(); sB.set(key, s); } s.add(ridDe(b)); });
    return {
      anios, aniosSet: new Set(anios), usable: new Set(anios.filter(a => alDia(o, a))), sB,
      lap(a, k, id) {   // ¿lápida (del documento o anotada) para (año, clave, id)?
        const c = _cache[a]; const sd = c && c.borrados.get(k);
        if (sd && sd.has(id)) return true;
        const s = sB.get(a + '|' + k); return !!(s && s.has(id));
      },
    };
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
      pa = ca ? { m: ca.datos.get(k) || null, d: ca.borrados.get(k) || null, s: cx.sB.get(a + '|' + k) || null } : null;
      P.set(a, pa);
    }
    return pa;
  }
  // Decide si un registro (id, v, año a) de la clave k puede salir del diario.
  function decidir(cx, pa, k, multi, id, v, a) {
    if (!pa || !pa.m) return false;
    const x = pa.m.get(id);
    if (!x || (pa.d && pa.d.has(id)) || (pa.s && pa.s.has(id))) return false;
    if (multi && multi.has(id) && vivoEnOtroAnio(k, id, a, cx)) return false;
    return x.prim ? v === x.v : igual(v, x.v);
  }

  function relevar(o, aniosSet, cx) {
    const r = { _anios: aniosSet };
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
            let aU = -1, fm = null, hbB = null, s = null;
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
                }
                const x = fm && fm.get(f);
                sale = !!x && !(hbB && hbB.has(f)) && !(s && s.has(hk + '|' + f))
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
  // frenos ([] si se frenó). Expuesta como api._detectarBorrados SOLO para poder probar en rojo una versión ingenua.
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
      return [];
    }
    try { localStorage.setItem(_diaClave(), String(hoy + cand.length)); } catch (e) {}
    return cand;
  };

  // ── diario ────────────────────────────────────────────────────────────────
  function diario(S0) {
    const S1 = desenvolver(S0);
    if (!tieneAnios(S1)) return S1;
    let o = S1;
    if (!_marcados.has(S1)) {
      // Un sitio reemplazó S sin conArchivo: nunca se interpreta «falta en S» como borrado. Se completa y se sigue.
      if (!_avisadoSinMarca.has(S1)) { _avisadoSinMarca.add(S1); ev('archivo-no-aplicado', { anios: aniosDe(S1) }); }
      o = conArchivo(S1);
    }
    const cx = contexto(o);
    const rel = relevar(o, cx.aniosSet, cx);
    // Borrados explícitos de este equipo → S._archivo.borrar (único cambio que diario hace sobre S).
    const nuevos = api._detectarBorrados({ o, viejo: _vistos.get(o) || null, nuevo: rel, anios: cx.anios, lap: cx.lap, presente: (k, id) => presenteEn(rel, k, id) });
    if (nuevos.length) {
      const A = o._archivo;
      if (!Array.isArray(A.borrar)) A.borrar = [];
      const t = Date.now();
      nuevos.forEach(x => A.borrar.push({ id: x.a + '|' + x.k + '|' + x.id, a: x.a, k: x.k, r: x.id, t }));
      ev('archivo-borrado-anotado', { n: nuevos.length });
    }
    _vistos.set(o, rel);
    return quitarArchivado(o, rel);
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
    const orden = cx.anios.filter(a => _cache[a]).sort((x, y) => y - x);
    const out = Object.assign({}, obj);
    TIPOS.forEach(T => {
      if (T.tipo === 'habitos') { sumarHabitos(out, obj, orden, cx); return; }
      let presentes = null;
      const porAnio = new Map();   // año → [[id, entrada]]
      orden.forEach(a => {
        const m = _cache[a].datos.get(T.k);
        if (!m || !m.size) return;
        if (!presentes) { presentes = new Set(); cada(obj, T, id => presentes.add(id)); }
        const d = _cache[a].borrados.get(T.k), s = cx.sB.get(a + '|' + T.k), l = [];
        m.forEach((x, id) => {
          if (presentes.has(id) || (d && d.has(id)) || (s && s.has(id))) return;   // gana el diario; lo borrado no vuelve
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
          if ((hbB && hbB.has(f)) || (s && s.size && s.has(hk + '|' + f))) return;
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

  function anotarVer(anio, ver) {
    const s = globalS();
    if (!s || !esObj(s._archivo)) return;
    if (!esObj(s._archivo.ver)) s._archivo.ver = {};
    if ((+s._archivo.ver[anio] || 0) < ver) s._archivo.ver[anio] = ver;
  }

  const refAnio = (anio, bak) => _db.collection('appdata').doc('archive_' + anio + (bak ? '_bak' : ''));

  // cambios en forma interna (Map) o simple: { datos: { clave: [[id, valor, ubicación?]] }, borrados: { clave: [ids] }, hm }.
  function normalizarCambios(c) {
    c = c || {};
    let datos = c.datos, borrados = c.borrados;
    if (!(datos instanceof Map)) {
      const m = new Map();
      Object.keys(datos || {}).forEach(k => {
        if (!TIPO[k] || !Array.isArray(datos[k])) return;
        m.set(k, new Map(datos[k].filter(t => Array.isArray(t) && t.length >= 2).map(t => [String(t[0]), t.length > 2 ? { v: t[1], u: t[2] } : { v: t[1] }])));
      });
      datos = m;
    }
    if (!(borrados instanceof Map)) {
      const m = new Map();
      Object.keys(borrados || {}).forEach(k => { if (TIPO[k] && Array.isArray(borrados[k])) m.set(k, new Set(borrados[k].map(String))); });
      borrados = m;
    }
    return { datos, borrados, hm: esObj(c.hm) ? c.hm : {} };
  }

  // ── escribirAnio ──────────────────────────────────────────────────────────
  // cambios = { datos: Map(clave → Map(id → {v, u})), borrados: Map(clave → Set(id)), hm } (o la forma simple de arriba).
  async function escribirAnio(anio, cambios) {
    cambios = normalizarCambios(cambios);
    anio = parseInt(anio, 10);
    if (!anio) return { ok: false, motivo: 'anio-invalido' };
    if (typeof _db === 'undefined' || !_db) return { ok: false, motivo: 'sin-db' };
    if (!window.fflate) return { ok: false, motivo: 'sin-fflate' };
    const ref = refAnio(anio), bak = refAnio(anio, true);
    let esperado = null, comb = null;
    try {
      await _db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const prevDoc = snap.exists ? snap.data() : null;
        const prev = decodificar(prevDoc, anio);   // ilegible → lanza → no se escribe nada
        comb = combinar(prev, cambios || {});
        comb.ver = prev.ver + 1;
        esperado = codificar(comb);
        if (prevDoc) tx.set(bak, Object.assign({}, prevDoc, { copiadoEl: Date.now() }));   // respaldo ANTES de pisar
        tx.set(ref, esperado);
      });
    } catch (e) {
      const motivo = (e && e.code === 'muy-grande') ? 'muy-grande' : 'escritura-fallida';
      ev('archivo-escritura-fallo', { anio, motivo, msg: String((e && (e.code || e.message)) || e).slice(0, 60) });
      return { ok: false, motivo };
    }
    // Releer y comparar: solo se confirma si el servidor devuelve exactamente lo escrito.
    try {
      const d = await ref.get();
      const l = d.exists ? d.data() : null;
      const coincide = !!l && l.ver === esperado.ver && l.stateZ === esperado.stateZ && estable(l.borrados || {}) === estable(esperado.borrados);
      if (!coincide) { ev('archivo-no-confirmado', { anio, ver: esperado.ver, leido: l ? l.ver : null }); return { ok: false, motivo: 'verificacion-fallida' }; }
    } catch (e) {
      ev('archivo-no-confirmado', { anio, msg: String((e && (e.code || e.message)) || e).slice(0, 60) });
      return { ok: false, motivo: 'verificacion-fallida' };
    }
    aceptar(anio, esperado, 'escritura');
    idbGuardar(anio, esperado);
    anotarVer(anio, esperado.ver);
    ev('archivo-escrito', { anio, ver: esperado.ver, n: comb.n });
    return { ok: true, ver: esperado.ver, n: comb.n };
  }

  // ── restaurarArchivo: repone archive_<año>_bak (y lo que había pasa a ser el _bak: nada se pierde) ─────
  async function restaurarArchivo(anio) {
    anio = parseInt(anio, 10);
    if (!anio || typeof _db === 'undefined') return { ok: false, motivo: 'anio-invalido' };
    const ref = refAnio(anio), bak = refAnio(anio, true);
    let esperado = null;
    try {
      await _db.runTransaction(async tx => {
        const cur = await tx.get(ref), bk = await tx.get(bak);
        if (!bk.exists) { const e = new Error('sin-respaldo'); e.code = 'sin-respaldo'; throw e; }
        const curDoc = cur.exists ? cur.data() : null, bkDoc = bk.data();
        decodificar(bkDoc, anio);   // el respaldo tiene que ser legible antes de reponerlo
        esperado = Object.assign({}, bkDoc, { ver: Math.max(+(curDoc && curDoc.ver) || 0, +bkDoc.ver || 0) + 1, restauradoEl: Date.now() });
        delete esperado.copiadoEl;
        if (curDoc) tx.set(bak, Object.assign({}, curDoc, { copiadoEl: Date.now() }));
        tx.set(ref, esperado);
      });
    } catch (e) {
      ev('archivo-restaurar-fallo', { anio, msg: String((e && (e.code || e.message)) || e).slice(0, 60) });
      return { ok: false, motivo: (e && e.code) || 'escritura-fallida' };
    }
    try {
      const d = await ref.get(); const l = d.exists ? d.data() : null;
      if (!l || l.ver !== esperado.ver || l.stateZ !== esperado.stateZ) return { ok: false, motivo: 'verificacion-fallida' };
    } catch (e) { return { ok: false, motivo: 'verificacion-fallida' }; }
    aceptar(anio, esperado, 'restaurar');
    idbGuardar(anio, esperado);
    anotarVer(anio, esperado.ver);
    ev('archivo-restaurado', { anio, ver: esperado.ver });
    return { ok: true, ver: esperado.ver };   // S4b: después, S = conArchivo(diario(S)) para que se vea lo repuesto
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
  const idbLeer = anio => idbTx('readonly', (st, set) => { const rq = st.get(anio); rq.onsuccess = () => set(rq.result || null); });
  const idbGuardar = (anio, doc) => idbTx('readwrite', st => { st.put(doc, anio); })
    .catch(e => ev('archivo-idb-error', { anio, msg: String((e && e.message) || e).slice(0, 60) }));

  // ── cargarAnio: IndexedDB primero, servidor en paralelo ───────────────────
  async function cargarAnio(anio) {
    anio = parseInt(anio, 10);
    if (!anio) return { ok: false, motivo: 'anio-invalido' };
    let fuente = null, faltante = false;
    const local = idbLeer(anio).then(doc => { if (doc && aceptar(anio, doc, 'local')) fuente = fuente || 'local'; })
      .catch(e => ev('archivo-idb-error', { anio, msg: String((e && e.message) || e).slice(0, 60) }));
    const servidor = (async () => {
      if (typeof _db === 'undefined' || !_db) return;
      try {
        const d = await refAnio(anio).get();
        if (!d.exists) { faltante = true; return; }
        const doc = d.data();
        if (aceptar(anio, doc, 'servidor')) { fuente = 'servidor'; idbGuardar(anio, doc); }
      } catch (e) { ev('archivo-carga-fallo', { anio, msg: String((e && (e.code || e.message)) || e).slice(0, 60) }); }
    })();
    await Promise.all([local, servidor]);
    const c = _cache[anio];
    return { ok: !!c, ver: c ? c.ver : null, fuente, faltante };
  }
  function cargarTodos() { return Promise.all(aniosDe(globalS()).map(cargarAnio)); }

  // Todos los años de S._archivo.anios cargados y al día.
  function completo() { const s = globalS(); return aniosDe(s).every(a => alDia(s, a)); }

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
    const A = s._archivo;
    if (!Array.isArray(A.borrar)) A.borrar = [];
    let cambioS = false;
    const res = { ok: true, escritos: [], fallidos: [] };

    // Identidad → año de cada registro vivo en S (para borrados re-creados y registros movidos de año).
    const vivos = new Map();
    TIPOS.forEach(T => { const m = new Map(); cada(s, T, (id, v, a) => m.set(id, a)); vivos.set(T.k, m); });

    // Una lápida anotada cuyo registro volvió a estar en S (deshacer, re-carga) ya no corresponde.
    const antes = A.borrar.length;
    A.borrar = A.borrar.filter(b => !(b && vivos.get(b.k) && vivos.get(b.k).has(ridDe(b))));
    if (A.borrar.length !== antes) cambioS = true;

    for (const a of aniosDe(s)) {
      const cambios = extraer(s, a, true);
      const pend = A.borrar.filter(b => b && +b.a === a && !b.c && TIPO[b.k]);
      pend.forEach(b => { let st = cambios.borrados.get(b.k); if (!st) { st = new Set(); cambios.borrados.set(b.k, st); } st.add(ridDe(b)); });
      // Registro que se movió a otro año: su copia vieja en este archivo recibe lápida (está vivo en S, no se pierde nada).
      _cache[a].datos.forEach((m, k) => {
        const vk = vivos.get(k); if (!vk) return;
        m.forEach((x, id) => {
          if (vk.has(id) && vk.get(id) !== a) { let st = cambios.borrados.get(k); if (!st) { st = new Set(); cambios.borrados.set(k, st); } st.add(id); }
        });
      });
      let nb = 0; cambios.borrados.forEach(st => { nb += st.size; });
      if (!cambios.n && !nb) continue;
      const r = await escribirAnio(a, cambios);
      if (r.ok) {
        const t = Date.now();
        pend.forEach(b => { b.c = t; });
        res.escritos.push({ anio: a, ver: r.ver, n: cambios.n, lapidas: nb });
        cambioS = true;
      } else { res.ok = false; res.fallidos.push({ anio: a, motivo: r.motivo }); }
    }
    // Lápidas confirmadas hace más de 60 días: ya están en el documento del año; salen del diario.
    const lim = Date.now() - DIAS_LAPIDA * 86400000;
    const s2 = globalS();
    if (s2 && esObj(s2._archivo) && Array.isArray(s2._archivo.borrar)) {
      const n0 = s2._archivo.borrar.length;
      s2._archivo.borrar = s2._archivo.borrar.filter(b => !(b && b.c && b.c < lim));
      if (s2._archivo.borrar.length !== n0) cambioS = true;
    }
    if (cambioS && typeof saveState === 'function') saveState();
    return res;
  }

  // ── archivar ──────────────────────────────────────────────────────────────
  // Los dos equipos al día = el corte de versión (CM_CORTE de app.js, el mismo número que las reglas exigen para escribir) ya es
  // ≥ VERSION_ANUAL: ningún equipo con una versión anterior a este código puede guardar. El corte lo sube el LEAD en enero, cuando
  // los dos equipos tengan esta versión; mientras tanto da false y archivar se niega. Las pruebas lo reemplazan con () => true.
  api.equiposAlDia = function () {
    try { return typeof CM_CORTE === 'number' && CM_CORTE >= VERSION_ANUAL; } catch (e) { return false; }
  };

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
    const cambios = extraer(s, anio, false);
    if (!cambios.n) return { ok: false, motivo: 'sin-datos' };
    const r = await escribirAnio(anio, cambios);
    if (!r.ok) return r;
    // Verificar idéntico: cada registro extraído está, igual, en el archivo confirmado.
    let distintos = 0;
    cambios.datos.forEach((m, k) => m.forEach((x, id) => { const y = entradaArchivo(anio, k, id); if (!y || !identico(x.v, y)) distintos++; }));
    if (distintos) { ev('archivo-no-confirmado', { anio, distintos }); return { ok: false, motivo: 'verificacion-fallida', distintos }; }
    // No se poda nada de S: solo se anota el año (el diario deja de llevar lo idéntico).
    const s2 = globalS();
    if (!esObj(s2._archivo)) s2._archivo = {};
    if (!Array.isArray(s2._archivo.anios)) s2._archivo.anios = [];
    if (!esObj(s2._archivo.ver)) s2._archivo.ver = {};
    if (!Array.isArray(s2._archivo.borrar)) s2._archivo.borrar = [];
    if (!s2._archivo.anios.includes(anio)) s2._archivo.anios.push(anio);
    s2._archivo.anios.sort((x, y) => x - y);
    if ((+s2._archivo.ver[anio] || 0) < r.ver) s2._archivo.ver[anio] = r.ver;
    _marcados.add(s2);
    _vistos.set(s2, relevar(s2, new Set(aniosDe(s2))));
    ev('archivo-anio-archivado', { anio, n: cambios.n, ver: r.ver });
    if (typeof saveState === 'function') saveState();
    return { ok: true, anio, n: cambios.n, ver: r.ver };
  }

  // ── API ───────────────────────────────────────────────────────────────────
  Object.assign(api, {
    VERSION_ANUAL, TIPOS,
    diario, conArchivo, cargarAnio, cargarTodos, completo, escribirAnio, conciliar, archivar, restaurarArchivo, estable,
    marcado: o => _marcados.has(desenvolver(o)),
    // Solo para pruebas.
    _t: {
      reset() { _cache = {}; _global = new Map(); _marcados = new WeakSet(); _vistos = new WeakMap(); _avisadoSinMarca = new WeakSet(); },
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
