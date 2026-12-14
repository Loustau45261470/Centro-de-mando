'use strict';
// ════════════════════════════════════════════════════════════════════════
// CAJA NEGRA — copias locales de recuperación (IndexedDB) de TODO el estado S, en cada dispositivo.
// Existe porque el 14/12/2026 un iPhone con mala señal pisó en la nube una carga de 3 minutos antes y no quedó ninguna copia
// (Firestore retiene versiones 1 h y los snap_ de la nube están espaciados). Esto es SOLO un respaldo: no restaura nada solo
// y no decide nada del sync. La recuperación la hace Claude comparando la copia que se envía desde el panel de diagnóstico.
//  · antes(motivo[, estado]) → copia el estado vigente ANTES de que el sync lo reemplace (la llaman app.js en los 5 puntos).
//  · tick()                  → copia periódica: como máximo 1 cada 3 min, solo si hubo cambios (la llama saveState).
//  · listar() / texto(id) / paraEnviar(id) / vaciar() → lectura para el panel (sync-diagnostico.js).
// Todo es asíncrono y NUNCA lanza ni bloquea hacia saveState/sync: un fallo se registra con _syncEv('caja-negra-error').
// Retención: las últimas 80 copias O las de las últimas 72 h (lo que deje más), con tope de ~25 MB.
// ════════════════════════════════════════════════════════════════════════
window.CMCajaNegra = (() => {
  const DB = 'cdm-caja-negra', VER = 1;
  const MAX_N = 80, MAX_MS = 72 * 3600 * 1000, MAX_BYTES = 25 * 1024 * 1024, PERIODO = 3 * 60 * 1000;
  const api = {};
  let dbP = null, cola = Promise.resolve(), ultimoRaw = null, ultimaPeriodica = 0, sucio = false, timer = null;

  const ahora = () => { try { return typeof api._ahora === 'function' ? api._ahora() : Date.now(); } catch (e) { return Date.now(); } };
  function log(donde, e) {
    try { if (typeof _syncEv === 'function') _syncEv('caja-negra-error', { donde, msg: (String((e && e.name) || '') + ' ' + String((e && e.message) || e || '')).trim().slice(0, 120) }); } catch (_) {}
  }

  function abrir() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      const rq = indexedDB.open(DB, VER);   // si lanza, el executor lo convierte en rechazo
      rq.onupgradeneeded = () => {
        const d = rq.result;
        d.createObjectStore('copias', { keyPath: 'id', autoIncrement: true });   // metadatos (listado barato)
        d.createObjectStore('datos', { keyPath: 'id' });                           // el contenido, por el mismo id
      };
      rq.onsuccess = () => { const d = rq.result; d.onversionchange = () => { try { d.close(); } catch (e) {} dbP = null; }; res(d); };
      rq.onerror = () => rej(rq.error || new Error('idb-open'));
      rq.onblocked = () => rej(new Error('idb-blocked'));
    });
    dbP.catch(() => { dbP = null; });
    return dbP;
  }

  const promesaTx = (d, stores, modo, fn) => new Promise((res, rej) => {
    let t; try { t = d.transaction(stores, modo, { durability: 'relaxed' }); } catch (e) { t = d.transaction(stores, modo); }   // respaldo: no hace falta esperar el vaciado a disco
    let out;
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error || new Error('idb-tx'));
    t.onabort = () => rej(t.error || new Error('idb-abort'));
    out = fn(t, v => { out = v; });
  });

  async function gzip(raw) {
    return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  }
  async function gunzip(bytes) {
    return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  function aBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  async function metas(d) {
    const l = await promesaTx(d, ['copias'], 'readonly', (t, set) => {
      const rq = t.objectStore('copias').getAll();
      rq.onsuccess = () => set(rq.result || []);
    });
    return l.sort((a, b) => (b.ts - a.ts) || (b.id - a.id));   // la más nueva primero
  }
  const borrarIds = (d, ids) => ids.length ? promesaTx(d, ['copias', 'datos'], 'readwrite', t => {
    ids.forEach(id => { t.objectStore('copias').delete(id); t.objectStore('datos').delete(id); });
  }) : Promise.resolve();

  async function podar(d, tsAhora) {
    const l = await metas(d), borrar = [], quedan = [];
    l.forEach((m, i) => { if (i < MAX_N || tsAhora - m.ts <= MAX_MS) quedan.push(m); else borrar.push(m.id); });
    let acc = 0;
    quedan.forEach((m, i) => { acc += (m.size || 0); if (acc > MAX_BYTES && i > 0) borrar.push(m.id); });   // siempre queda la más nueva
    await borrarIds(d, borrar);
  }

  async function escribir(raw, motivo, ts) {
    const d = await abrir();
    let z = raw, comp = 'plain';
    if (typeof CompressionStream === 'function') { try { z = await gzip(raw); comp = 'gzip'; } catch (e) { z = raw; comp = 'plain'; } }
    const meta = { ts, motivo, comp, size: comp === 'gzip' ? z.byteLength : raw.length, n: raw.length };
    const poner = () => promesaTx(d, ['copias', 'datos'], 'readwrite', t => {
      const rq = t.objectStore('copias').add(meta);
      rq.onsuccess = () => { t.objectStore('datos').put({ id: rq.result, z }); };
    });
    try { await poner(); }
    catch (e) {
      // Cuota llena (u otro rechazo): borrar las más viejas y reintentar UNA vez.
      const l = await metas(d);
      await borrarIds(d, l.slice(Math.max(1, Math.ceil(l.length / 2))).map(m => m.id));
      await poner();
    }
    await podar(d, ts);
  }

  const encolar = (donde, fn) => (cola = cola.then(fn).catch(e => log(donde, e)));

  // Copia el estado vigente (o `estado`, si se pasa) AHORA — el JSON se toma de forma síncrona, antes de que el llamador lo reemplace —
  // y lo guarda en segundo plano. Devuelve una promesa que nunca rechaza (solo la usan los tests).
  api.antes = function (motivo, estado) {
    try {
      const obj = estado !== undefined ? estado : (typeof S !== 'undefined' ? S : null);
      if (!obj || typeof obj !== 'object') return Promise.resolve();
      const raw = JSON.stringify(obj);
      if (raw === ultimoRaw) return Promise.resolve();   // idéntica a la última copia: no se repite
      ultimoRaw = raw;
      const ts = ahora();
      return encolar('antes:' + motivo, () => escribir(raw, String(motivo || '?'), ts));
    } catch (e) { log('antes:' + motivo, e); return Promise.resolve(); }
  };

  // Copia periódica enganchada a saveState: a lo sumo una cada 3 min y solo si algo cambió desde la última.
  function hacerPeriodica() {
    if (!sucio) return Promise.resolve();
    sucio = false; ultimaPeriodica = ahora();
    return api.antes('periodica');
  }
  api.tick = function () {
    try {
      sucio = true;
      const falta = ultimaPeriodica + PERIODO - ahora();
      if (falta <= 0) { hacerPeriodica(); return; }
      if (!timer) timer = setTimeout(() => { timer = null; hacerPeriodica(); }, Math.max(1000, falta));
    } catch (e) { log('tick', e); }
  };

  api.listar = async function () { return metas(await abrir()); };
  api.texto = async function (id) {
    const d = await abrir();
    const r = await promesaTx(d, ['datos'], 'readonly', (t, set) => { const rq = t.objectStore('datos').get(id); rq.onsuccess = () => set(rq.result); });
    if (!r) throw new Error('copia-inexistente');
    return typeof r.z === 'string' ? r.z : await gunzip(r.z);
  };
  // Lo que se sube a Firestore: { z: base64-gzip } o, sin compresión disponible, { state: texto }.
  api.paraEnviar = async function (id) {
    const d = await abrir();
    const meta = (await metas(d)).find(m => m.id === id);
    const r = await promesaTx(d, ['datos'], 'readonly', (t, set) => { const rq = t.objectStore('datos').get(id); rq.onsuccess = () => set(rq.result); });
    if (!meta || !r) throw new Error('copia-inexistente');
    if (typeof r.z !== 'string') return { meta, z: aBase64(r.z) };
    if (typeof CompressionStream === 'function') return { meta, z: aBase64(await gzip(r.z)) };
    return { meta, state: r.z };
  };
  api.vaciar = async function () { const d = await abrir(); await promesaTx(d, ['copias', 'datos'], 'readwrite', t => { t.objectStore('copias').clear(); t.objectStore('datos').clear(); }); ultimoRaw = null; };
  api.esperar = () => cola;   // para pruebas: espera las escrituras en curso
  api._reset = function () { try { if (dbP) dbP.then(d => d.close()).catch(() => {}); } catch (e) {} dbP = null; ultimoRaw = null; ultimaPeriodica = 0; sucio = false; };
  api.limites = { MAX_N, MAX_MS, MAX_BYTES, PERIODO };

  return api;
})();
