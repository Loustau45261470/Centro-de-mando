'use strict';
// ════════════════════════════════════════════════════════════════════════
// COPIA LOCAL DE CARTERA — la última respuesta buena de IOL guardada en ESTE equipo (IndexedDB), para que Mis tenencias, Rendimiento e
// Historial abran al instante y se corrijan cuando IOL responde. Fuera de `S` y del sync. Es SOLO para mostrar: nada que mueva plata
// puede leerla. Clave por cuenta (uid); se borra al cerrar sesión (app.js). Si IndexedDB falla, todo sigue como sin copia.
// Orden por `generado` (reloj del servidor), nunca por el reloj del equipo.
// ════════════════════════════════════════════════════════════════════════

const CarteraCopia = (() => {
  const BASE = 'cdm_cartera_copia', ALMACEN = 'copias', FORMATO = 1, ESPERA_MS = 1500;

  const misma = (a, b) => a.simbolo === b.simbolo && +a.cantidad === +b.cantidad;
  const sinCambios = (v, n) => v.length === n.length && n.every(b => v.some(a => misma(a, b)));
  // N2: datos que IOL a veces no manda. `deCopia` dice de cuándo es cada uno que se sostiene de antes, para avisarlo.
  const falta = x => !x || (Array.isArray(x.serie || x) && !(x.serie || x).length);
  const NOMBRES = { efectivo: 'el efectivo', spy: 'el S&P 500', mep: 'el dólar MEP', ipc: 'la inflación', cpi: 'la inflación de EE. UU.' };
  const fecha = iso => { const d = new Date(iso), p = n => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  // Una lista con algún renglón roto no reemplaza a la buena.
  const opsOk = l => Array.isArray(l) && l.every(o => o && typeof o === 'object' && o.fecha && o.tipo);
  // Efectivo que no llegó y no se puede completar: se avisa (y se sigue avisando hasta que vuelva).
  const sinEfectivo = (v, efectivo) => !!(efectivo || (v.deCopia && v.deCopia.sinEfectivo));
  // Mis tenencias: el efectivo anterior solo sirve con las mismas posiciones (si no, se contaría dos veces).
  function conEfectivo(v, n, de) {
    if (n.efectivo) return n;
    if (!v.efectivo || !sinCambios(v.tenencias, n.tenencias)) return sinEfectivo(v, v.efectivo) ? { ...n, deCopia: { sinEfectivo: true } } : n;
    return { ...n, efectivo: v.efectivo, deCopia: { efectivo: (v.deCopia && v.deCopia.efectivo) || de } };
  }
  // `ok`: respuesta bien formada. `vacio` sin `seguro`: no se distingue de una falla de IOL (ver guardar). `portafolioOk`: prueba de que IOL
  // contestó la lista de posiciones; el efectivo no lo prueba, viene de otro pedido.
  // `completar(vieja, nueva)`: lo nuevo manda siempre; el dato secundario que falta sale de la copia solo si sigue correspondiendo.
  const TIPOS = {
    tenencias: {
      ok: d => Array.isArray(d.tenencias) && !d.error && d.tenencias.every(t => t && typeof t === 'object'),
      vacio: d => !d.tenencias.length,
      seguro: d => d.portafolioOk === true,
      completar: (v, n, de) => ({ ...conEfectivo(v, n, de),
        tenencias: n.tenencias.map(b => {
          if (b.lotes && b.lotes.length) return b;
          const a = v.tenencias.find(x => misma(x, b));
          return a && a.lotes && a.lotes.length ? { ...b, lotes: a.lotes, ppcConfianza: a.ppcConfianza } : b;
        }),
      }),
    },
    historial: {
      ok: d => opsOk(d.operaciones),
      vacio: d => !d.operaciones.length,
      seguro: () => false,
      completar: (v, n) => n,
    },
    rendimiento: {
      ok: d => !!(d.base && Array.isArray(d.base.posiciones) && d.ops && opsOk(d.ops.operaciones) && d.cartera && Array.isArray(d.cartera.tenencias)
        && d.cierres && d.errores && d.hoy),
      vacio: d => !d.cartera.tenencias.length,
      seguro: d => d.cartera.portafolioOk === true,
      // Las operaciones solo se acumulan: que desaparezcan todas (misma base) es una respuesta dudosa.
      pierde: (v, n) => v.base.fecha === n.base.fecha && !n.ops.operaciones.length && v.ops.operaciones.length > 0,
      completar: (v, n, de) => {
        const mismaBase = v.base.fecha === n.base.fecha;
        const deCopia = {}, anotar = k => { deCopia[k] = (v.deCopia && v.deCopia[k]) || de; };
        const ops = { ...n.ops };
        if (!ops.efectivo && v.ops.efectivo && sinCambios(v.cartera.tenencias, n.cartera.tenencias)) { ops.efectivo = v.ops.efectivo; anotar('efectivo'); }
        else if (!ops.efectivo && sinEfectivo(v, v.ops.efectivo)) deCopia.sinEfectivo = true;
        const cierres = mismaBase ? { ...v.cierres, ...n.cierres } : n.cierres;
        let mercado = n.mercado;
        const errores = { ...n.errores };
        if (mismaBase && v.mercado) {
          mercado = { ...(n.mercado || {}) };
          const faltan = { ...(mercado.errores || {}) };
          ['mep', 'spy', 'ipc', 'cpi'].forEach(k => { if (falta(mercado[k]) && !falta(v.mercado[k])) { mercado[k] = v.mercado[k]; delete faltan[k]; anotar(k); } });
          mercado.errores = faltan;
          delete errores.mercado;
        }
        if (mismaBase && n.base.posiciones.every(p => cierres[p.simbolo] != null)) delete errores.cierres;
        return { ...n, ops, cierres, mercado, errores, iol: n.iol || v.iol, deCopia };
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
  // 'dudosa': vacía sin prueba, con una copia que tiene datos: nunca la pisa.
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
            if (!t.vacio(vieja.datos)) return listo('dudosa');
          }
          if (vieja && t.pierde && t.pierde(vieja.datos, datos)) return listo('dudosa');
          st.put({ v: FORMATO, generado, datos: vieja ? t.completar(vieja.datos, datos, vieja.generado) : datos }, clave);
          listo('guardada');
        } catch (_) { st.transaction.abort(); }
      };
    });
  }

  // Para la pantalla: lo que la respuesta no trajo sale de lo que ya se veía. En Mis tenencias solo el efectivo (los lotes de una copia
  // nunca llegan a la venta).
  const rellenar = (tipo, antes, n, de) => tipo === 'tenencias' ? conEfectivo(antes, n, de) : TIPOS[tipo].completar(antes, n, de);
  function aviso(deCopia) {
    const claves = Object.keys(deCopia || {}).filter(k => k !== 'sinEfectivo');
    const sin = deCopia && deCopia.sinEfectivo ? '<div class="move-warn cc-relleno cc-sin-efectivo" role="status">Esta vez no llegó el efectivo y tus posiciones cambiaron: los números de abajo no lo incluyen.</div>' : '';
    if (!claves.length) return sin;
    const n = claves.map(k => NOMBRES[k]);
    const lista = n.length > 1 ? n.slice(0, -1).join(', ') + ' ni ' + n[n.length - 1] : n[0];
    return sin + `<div class="move-warn cc-relleno" role="status">Esta vez no llegó ${lista}: se usa lo guardado del ${fecha(claves.map(k => deCopia[k]).sort()[0])}.</div>`;
  }

  const borrar = () => con('readwrite', st => { st.clear(); });

  // Marca «Datos del dd/mm HH:MM» (hora de IOL). `esperando`: todavía puede llegar la respuesta (la luz late).
  function marca(generado, esperando) {
    const d = new Date(generado), p = n => String(n).padStart(2, '0');
    return `<span class="cc-marca${esperando ? ' cc-espera' : ''}" role="status"><i aria-hidden="true"></i>Datos del ${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}</span>`;
  }

  const HTML = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');

  // Con el foco en un formulario, ni él ni sus padres se tocan: se cambia todo lo de alrededor. → false si la forma no encaja.
  function alrededor(el, html, form) {
    const t = document.createElement('template');
    t.innerHTML = html;
    const nuevo = t.content.querySelector('form.' + CSS.escape(form.classList[0] || ''));
    const pares = [];
    let v = form, n = nuevo;
    while (v && v !== el && n && n !== t.content) { pares.push([v, n]); v = v.parentNode; n = n.parentNode; }
    if (v !== el || n !== t.content) return false;
    pares.forEach(([viejo, nue]) => {
      const hermanos = [...nue.parentNode.childNodes], i = hermanos.indexOf(nue);
      [...viejo.parentNode.childNodes].forEach(x => { if (x !== viejo) x.remove(); });
      viejo.before(...hermanos.slice(0, i));
      viejo.after(...hermanos.slice(i + 1));
    });
    alSalir(form, nuevo);
    return true;
  }

  // El formulario repintado se pone recién cuando se toca o enfoca OTRA cosa, con lo que se haya escrito. No en el blur: en iPhone el
  // botón no toma foco y reemplazarlo ahí se comería el toque en «Agregar».
  function alSalir(form, nuevo) {
    if (form._ccSalir) form._ccSalir();
    const avisos = ['pointerdown', 'focusin'];
    const fin = () => { avisos.forEach(a => document.removeEventListener(a, salir, true)); form._ccSalir = null; };
    const salir = ev => {
      if (form.isConnected && form.contains(ev.target)) return;
      fin();
      if (!form.isConnected) return;
      const campos = nuevo.querySelectorAll('input, select');
      form.querySelectorAll('input, select').forEach((c, i) => { if (campos[i]) campos[i].value = c.value; });
      form.replaceWith(nuevo);
    };
    avisos.forEach(a => document.addEventListener(a, salir, true));
    form._ccSalir = fin;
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
    // `pintar` escribe el.innerHTML: con el foco en un formulario, esa escritura se desvía para no tocarlo.
    const form = activo && activo.closest('form');
    const enForm = !!form && form !== el && el.contains(form);
    let intacto = false;
    if (enForm) Object.defineProperty(el, 'innerHTML', { configurable: true, get: () => HTML.get.call(el),
      set: h => { intacto = alrededor(el, h, form); if (!intacto) HTML.set.call(el, h); } });
    try { pintar(); } finally { if (enForm) delete el.innerHTML; }
    if (!intacto) campos.forEach(([q, v]) => { const n = q && el.querySelector(q); if (n) n.value = v; });
    const nuevo = !intacto && foco && el.querySelector(foco);
    if (nuevo) {
      nuevo.focus({ preventScroll: true });
      if (cursor && nuevo.setSelectionRange) nuevo.setSelectionRange(...cursor);
    }
    if (s) s.scrollTop = top;
    requestAnimationFrame(() => { el.style.minHeight = ''; });
  }

  return { opsOk, cuenta: uid, leer, guardar, borrar, marca, sinSalto, rellenar, aviso };
})();
window.CarteraCopia = CarteraCopia;
