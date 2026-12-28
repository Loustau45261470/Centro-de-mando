'use strict';
// ════════════════════════════════════════════════════════════════════════
// COPIA LOCAL DE CARTERA — la última respuesta buena de IOL guardada en ESTE equipo (IndexedDB), para que Mis tenencias, Rendimiento e
// Historial abran al instante y se corrijan cuando IOL responde. Fuera de `S` y del sync. Es SOLO para mostrar: nada que mueva plata
// puede leerla. Clave por cuenta (uid); se borra al cerrar sesión (app.js). Si IndexedDB falla, todo sigue como sin copia.
// Orden por `generado` (reloj del servidor), nunca por el reloj del equipo.
// ════════════════════════════════════════════════════════════════════════

const CarteraCopia = (() => {
  const BASE = 'cdm_cartera_copia', ALMACEN = 'copias', FORMATO = 1, ESPERA_MS = 1500;

  const ESPERA_VACIO_MS = 10 * 60 * 1000;
  // «Informado» (aunque sea 0): el Worker manda efectivo null cuando IOL no lo dio.
  const informado = e => !!(e && e.ARS && e.ARS.saldo != null && isFinite(+e.ARS.saldo));
  const misma = (a, b) => a.simbolo === b.simbolo && +a.cantidad === +b.cantidad;
  const sinCambios = (v, n) => v.length === n.length && n.every(b => v.some(a => misma(a, b)));
  // `ok`: respuesta bien formada. `vacio` sin `seguro`: no se distingue de una falla de IOL (ver guardar).
  // `completar(vieja, nueva)`: lo nuevo manda siempre; el dato secundario que falta sale de la copia solo si sigue correspondiendo.
  const TIPOS = {
    tenencias: {
      ok: d => Array.isArray(d.tenencias) && !d.error && d.tenencias.every(t => t && typeof t === 'object'),
      vacio: d => !d.tenencias.length,
      seguro: d => informado(d.efectivo),
      completar: (v, n) => ({ ...n,
        efectivo: n.efectivo || (sinCambios(v.tenencias, n.tenencias) ? v.efectivo : n.efectivo),
        tenencias: n.tenencias.map(b => {
          if (b.lotes && b.lotes.length) return b;
          const a = v.tenencias.find(x => misma(x, b));
          return a && a.lotes && a.lotes.length ? { ...b, lotes: a.lotes, ppcConfianza: a.ppcConfianza } : b;
        }),
      }),
    },
    historial: {
      ok: d => Array.isArray(d.operaciones),
      vacio: d => !d.operaciones.length,
      seguro: () => false,
      completar: (v, n) => n,
    },
    rendimiento: {
      ok: d => !!(d.base && Array.isArray(d.base.posiciones) && d.ops && Array.isArray(d.ops.operaciones) && d.cartera && Array.isArray(d.cartera.tenencias)
        && d.cierres && d.errores && d.hoy),
      vacio: d => !d.cartera.tenencias.length,
      seguro: d => informado(d.cartera.efectivo),
      completar: (v, n) => {
        const mismaBase = v.base.fecha === n.base.fecha;
        const ops = { ...n.ops, efectivo: n.ops.efectivo || (sinCambios(v.cartera.tenencias, n.cartera.tenencias) ? v.ops.efectivo : n.ops.efectivo) };
        if (mismaBase && !ops.operaciones.length) ops.operaciones = v.ops.operaciones;
        const cierres = mismaBase ? { ...v.cierres, ...n.cierres } : n.cierres;
        let mercado = n.mercado;
        const errores = { ...n.errores };
        if (mismaBase && v.mercado) {
          mercado = { ...(n.mercado || {}) };
          const faltan = { ...(mercado.errores || {}) };
          ['mep', 'spy', 'ipc', 'cpi'].forEach(k => { if (!mercado[k] && v.mercado[k]) { mercado[k] = v.mercado[k]; delete faltan[k]; } });
          mercado.errores = faltan;
          delete errores.mercado;
        }
        if (mismaBase && n.base.posiciones.every(p => cierres[p.simbolo] != null)) delete errores.cierres;
        return { ...n, ops, cierres, mercado, errores, iol: n.iol || v.iol };
      },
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
  // `cuenta`: la del momento del PEDIDO; si ya cambió, se descarta. → 'guardada' | 'vieja' | 'dudosa' | null.
  // 'dudosa': vacía sin forma de confirmarlo, con una copia que tiene datos. Se anota y la reemplaza otra vacía de 10 minutos después o más.
  function guardar(tipo, datos, generado, cuenta) {
    const g = Date.parse(generado);
    if (!cuenta || cuenta !== uid() || !isFinite(g) || !sirve(tipo, { v: FORMATO, generado, datos })) return Promise.resolve(null);
    return con('readwrite', (st, listo) => {
      const clave = cuenta + '|' + tipo, r = st.get(clave);
      r.onsuccess = () => {
        try {
          if (cuenta !== uid()) return;
          const t = TIPOS[tipo], vieja = sirve(tipo, r.result);
          if (vieja && g < Date.parse(vieja.generado)) return listo('vieja');
          if (t.vacio(datos) && !t.seguro(datos)) {
            if (!vieja) return;
            const antes = Date.parse(vieja.vacio);
            if (!t.vacio(vieja.datos) && !(g - antes >= ESPERA_VACIO_MS)) {
              if (!isFinite(antes)) st.put({ ...vieja, vacio: generado }, clave);
              return listo('dudosa');
            }
          }
          st.put({ v: FORMATO, generado, datos: vieja ? t.completar(vieja.datos, datos) : datos }, clave);
          listo('guardada');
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
    const activo = el.contains(document.activeElement) ? document.activeElement : null;
    const foco = activo ? sel(activo) : null;
    const cursor = activo && activo.selectionStart != null ? [activo.selectionStart, activo.selectionEnd] : null;
    const campos = [...el.querySelectorAll('form input, form select')].map(n => [sel(n), n.value]);
    el.style.minHeight = el.offsetHeight + 'px';   // mientras se repinta no se achica (el navegador recortaría el scroll)
    pintar();
    campos.forEach(([q, v]) => { const n = q && el.querySelector(q); if (n) n.value = v; });
    const nuevo = foco && el.querySelector(foco);
    if (nuevo) {
      nuevo.focus({ preventScroll: true });
      if (cursor && nuevo.setSelectionRange) nuevo.setSelectionRange(...cursor);
    }
    if (s) s.scrollTop = top;
    requestAnimationFrame(() => { el.style.minHeight = ''; });
  }

  return { cuenta: uid, leer, guardar, borrar, marca, sinSalto };
})();
window.CarteraCopia = CarteraCopia;
