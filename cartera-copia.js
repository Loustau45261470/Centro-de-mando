'use strict';
// ════════════════════════════════════════════════════════════════════════
// COPIA LOCAL DE CARTERA — la última respuesta buena de IOL guardada en ESTE equipo (IndexedDB), para que Mis tenencias, Rendimiento e
// Historial abran al instante y se corrijan cuando IOL responde. Fuera de `S` y del sync. Es SOLO para mostrar: nada que mueva plata
// puede leerla. Clave por cuenta (uid); se borra al cerrar sesión (app.js). Si IndexedDB falla, todo sigue como sin copia.
// Orden por `generado` (reloj del servidor), nunca por el reloj del equipo.
// ════════════════════════════════════════════════════════════════════════

const CarteraCopia = (() => {
  const BASE = 'cdm_cartera_copia', ALMACEN = 'copias', FORMATO = 1, ESPERA_MS = 1500;

  const efectivo = d => +(d && d.efectivo && d.efectivo.ARS && d.efectivo.ARS.saldo) || 0;
  const sinErrores = m => !!m && !Object.keys(m.errores || {}).length;
  // `ok`: la respuesta sirve como copia. `pierde(vieja, nueva)`: la nueva trae menos que la guardada (vacía o parcial) y no la pisa.
  const TIPOS = {
    tenencias: {
      ok: d => Array.isArray(d.tenencias) && !d.error && d.tenencias.every(t => t && typeof t === 'object') && (d.tenencias.length > 0 || efectivo(d) > 0),
      pierde: (v, n) => (v.tenencias.length > 0 && !n.tenencias.length) || (!!v.efectivo && !n.efectivo)
        || v.tenencias.some(a => a.lotes && a.lotes.length && n.tenencias.some(b => b.simbolo === a.simbolo && !(b.lotes && b.lotes.length))),
    },
    historial: {
      ok: d => Array.isArray(d.operaciones),
      pierde: (v, n) => v.operaciones.length > 0 && !n.operaciones.length,
    },
    rendimiento: {
      ok: d => !!(d.base && Array.isArray(d.base.posiciones) && d.ops && Array.isArray(d.ops.operaciones) && d.cartera && Array.isArray(d.cartera.tenencias)
        && d.cierres && d.errores && d.hoy),
      pierde: (v, n) => (v.cartera.tenencias.length > 0 && !n.cartera.tenencias.length) || (v.ops.operaciones.length > 0 && !n.ops.operaciones.length)
        || (!!v.ops.efectivo && !n.ops.efectivo) || Object.keys(v.cierres).some(k => n.cierres[k] == null)
        || (sinErrores(v.mercado) && !sinErrores(n.mercado)) || (!!v.iol && !n.iol),
    },
  };

  const uid = () => (typeof _auth !== 'undefined' && _auth && _auth.currentUser && _auth.currentUser.uid) || null;
  const sirve = (tipo, r) => {
    try { return r && r.v === FORMATO && isFinite(Date.parse(r.generado)) && TIPOS[tipo].ok(r.datos) ? r : null; } catch (_) { return null; }
  };

  // Una transacción: `fn(store, listo)`. Nunca rechaza ni queda colgada: ante cualquier falla (o demora) devuelve null.
  function con(modo, fn) {
    return new Promise(resolve => {
      const t = setTimeout(() => resolve(null), ESPERA_MS);
      const fin = v => { clearTimeout(t); resolve(v); };
      try {
        const abrir = indexedDB.open(BASE, 1);
        abrir.onupgradeneeded = () => abrir.result.createObjectStore(ALMACEN);
        abrir.onerror = () => fin(null);
        abrir.onsuccess = () => {
          const db = abrir.result;
          try {
            let salida = null;
            const tx = db.transaction(ALMACEN, modo);
            tx.oncomplete = () => { db.close(); fin(salida); };
            tx.onabort = () => { db.close(); fin(null); };
            fn(tx.objectStore(ALMACEN), v => { salida = v; });
          } catch (_) { db.close(); fin(null); }
        };
      } catch (_) { fin(null); }
    });
  }

  // → { generado, datos } de esta cuenta, o null (sin copia, corrupta o de otro formato).
  function leer(tipo) {
    const u = uid();
    if (!u) return Promise.resolve(null);
    return con('readonly', (st, listo) => { const r = st.get(u + '|' + tipo); r.onsuccess = () => listo(sirve(tipo, r.result)); });
  }

  // Lectura y escritura en la misma transacción: una respuesta tardía o más vieja nunca pisa a una más nueva.
  function guardar(tipo, datos, generado) {
    const u = uid(), g = Date.parse(generado);
    if (!u || !isFinite(g) || !sirve(tipo, { v: FORMATO, generado, datos })) return Promise.resolve(null);
    return con('readwrite', st => {
      const r = st.get(u + '|' + tipo);
      r.onsuccess = () => {
        try {
          const vieja = sirve(tipo, r.result);
          if (vieja && (g < Date.parse(vieja.generado) || TIPOS[tipo].pierde(vieja.datos, datos))) return;
          st.put({ v: FORMATO, generado, datos }, u + '|' + tipo);
        } catch (_) { st.transaction.abort(); }
      };
    });
  }

  const borrar = () => con('readwrite', st => { st.clear(); });

  // Marca «Datos del dd/mm HH:MM» (hora de IOL). `esperando`: todavía puede llegar la respuesta (la luz late).
  function marca(generado, esperando) {
    const d = new Date(generado), p = n => String(n).padStart(2, '0');
    return `<span class="cc-marca${esperando ? ' cc-espera' : ''}" role="status"><i aria-hidden="true"></i>Datos del ${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}</span>`;
  }

  // Repinta `el` sin que la pantalla salte: conserva scroll, foco y lo que se estaba escribiendo en los campos.
  function sinSalto(el, pintar) {
    let s = el;
    while (s && !s.scrollTop) s = s.parentElement;
    const top = s ? s.scrollTop : 0;
    const sel = n => {
      const datos = ['data-simbolo', 'data-orden', 'data-mon'].filter(a => n.hasAttribute(a)).map(a => `[${a}="${CSS.escape(n.getAttribute(a))}"]`).join('');
      const clase = [...n.classList].find(c => /^(ten|rnd)-/.test(c));   // la propia: «inp» y «btn» las comparten varios
      return clase ? '.' + CSS.escape(clase) + datos : null;
    };
    const foco = el.contains(document.activeElement) ? sel(document.activeElement) : null;
    const campos = [...el.querySelectorAll('form input, form select')].map(n => [sel(n), n.value]);
    el.style.minHeight = el.offsetHeight + 'px';   // mientras se repinta no se achica (el navegador recortaría el scroll)
    pintar();
    campos.forEach(([q, v]) => { const n = q && el.querySelector(q); if (n) n.value = v; });
    if (foco) el.querySelector(foco)?.focus({ preventScroll: true });
    if (s) s.scrollTop = top;
    requestAnimationFrame(() => { el.style.minHeight = ''; });
  }

  return { leer, guardar, borrar, marca, sinSalto };
})();
window.CarteraCopia = CarteraCopia;
