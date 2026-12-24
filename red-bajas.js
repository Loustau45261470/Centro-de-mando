'use strict';
// ════════════════════════════════════════════════════════════════════════
// RED DE BAJAS — «nada se borra de la nube si no lo borraste en este equipo».
//
// Regla fija, sin IA ni servicios externos. Archivo puro (sin DOM, sin S global):
// lo usa app.js como window.CMRedBajas y las pruebas con require().
//
//   · libro de bajas  → anotar(): lo que estaba en el guardado anterior y ya no está en S = borrado acá.
//   · la red          → faltantes(): está en la nube, no está en lo que se va a subir y nadie lo borró acá.
//                       reponer(): lo devuelve a su lista, en la posición de la nube.
// ════════════════════════════════════════════════════════════════════════

const CMRedBajas = (() => {
  // Listas protegidas: arrays de registros con `id` en la raíz del estado. `cursada` es una lista; si alguna vez fuera un
  // objeto de listas, cada una se protege como `cursada.<nombre>`. Ítems sin id: se ignoran.
  const COLECCIONES = ['cardPayments', 'cardCharges', 'cardDues', 'cards', 'accounts', 'accountTypes', 'transactions', 'moves',
    'subscriptions', 'orders', 'repartos', 'carteraTx', 'coverCollections', 'finObjectives', 'cursada'];
  const NOMBRES = {
    cardPayments: ['pago de tarjeta', 'pagos de tarjeta'], cardCharges: ['compra con tarjeta', 'compras con tarjeta'],
    cardDues: ['vencimiento de tarjeta', 'vencimientos de tarjeta'], cards: ['tarjeta', 'tarjetas'], accounts: ['cuenta', 'cuentas'],
    accountTypes: ['tipo de cuenta', 'tipos de cuenta'], transactions: ['movimiento', 'movimientos'],
    moves: ['traspaso entre cuentas', 'traspasos entre cuentas'], subscriptions: ['suscripción', 'suscripciones'],
    orders: ['pedido', 'pedidos'], repartos: ['gasto repartido', 'gastos repartidos'], carteraTx: ['venta de cartera', 'ventas de cartera'],
    coverCollections: ['cobro de compra cubierta', 'cobros de compras cubiertas'],
    finObjectives: ['objetivo financiero', 'objetivos financieros'], cursada: ['ítem de cursada', 'ítems de cursada'],
  };
  const DIAS_LIBRO = 30;

  const esObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const conId = x => esObj(x) && x.id != null && x.id !== '';

  function listas(estado) {
    const out = [];
    if (!esObj(estado)) return out;
    COLECCIONES.forEach(k => {
      const v = estado[k];
      if (Array.isArray(v)) out.push([k, v]);
      else if (k === 'cursada' && esObj(v)) Object.keys(v).forEach(s => { if (Array.isArray(v[s])) out.push([k + '.' + s, v[s]]); });
    });
    return out;
  }

  // Map 'clave|id' → registro. Ids repetidos: queda el primero.
  function ids(estado) {
    const out = new Map();
    listas(estado).forEach(([clave, lista]) => lista.forEach(x => {
      if (!conId(x)) return;
      const k = clave + '|' + x.id;
      if (!out.has(k)) out.set(k, x);
    }));
    return out;
  }

  // Libro de bajas { 'clave|id': ts }. `previos` = ids del guardado anterior (null: todavía no hay con qué comparar).
  // Un id que vuelve a existir (deshacer, recrear) sale del libro; las entradas de más de 30 días se limpian.
  function anotar(bajas, previos, actuales, ahora) {
    const out = Object.assign({}, bajas);
    let cambio = false;
    if (previos) for (const k of previos.keys()) if (!actuales.has(k)) { out[k] = ahora; cambio = true; }
    Object.keys(out).forEach(k => {
      if (actuales.has(k) || !(ahora - out[k] <= DIAS_LIBRO * 864e5)) { delete out[k]; cambio = true; }
    });
    return { bajas: out, cambio };
  }

  // Lo que está en la nube, no está en aGuardar y no figura en el libro de bajas.
  function faltantes(nube, aGuardar, bajas) {
    const hay = ids(aGuardar), libro = bajas || {}, out = [];
    ids(nube).forEach((reg, k) => {
      if (hay.has(k) || Object.prototype.hasOwnProperty.call(libro, k)) return;
      const i = k.indexOf('|');
      out.push({ k, clave: k.slice(0, i), id: k.slice(i + 1), reg });
    });
    return out;
  }

  const leer = (estado, clave) => { const p = clave.split('.'); return p.length === 1 ? estado[p[0]] : (esObj(estado[p[0]]) ? estado[p[0]][p[1]] : estado[p[0]]); };

  // Copia de aGuardar con los faltantes devueltos a su lista (detrás del mismo vecino que tienen en la nube). No muta las entradas.
  function reponer(aGuardar, nube, faltan) {
    if (!faltan || !faltan.length) return aGuardar;
    const out = Object.assign({}, aGuardar);
    const porClave = new Map();
    faltan.forEach(f => { if (!porClave.has(f.clave)) porClave.set(f.clave, new Set()); porClave.get(f.clave).add(f.id); });
    porClave.forEach((pedidos, clave) => {
      const de = leer(nube, clave), tiene = leer(out, clave), partes = clave.split('.');
      if (!Array.isArray(de) || (tiene !== undefined && tiene !== null && !Array.isArray(tiene))) return;   // forma inesperada: no se pisa
      const res = tiene || [];
      const presentes = new Set(res.filter(conId).map(x => String(x.id)));
      const detras = new Map();   // id del vecino presente (null = al principio) → registros a insertar
      let vecino = null;
      de.forEach(x => {
        if (!conId(x)) return;
        const id = String(x.id);
        if (presentes.has(id)) { vecino = id; return; }
        if (!pedidos.delete(id)) return;   // no pedido, o ya repuesto (id repetido en la nube)
        if (!detras.has(vecino)) detras.set(vecino, []);
        detras.get(vecino).push(JSON.parse(JSON.stringify(x)));
      });
      const final = (detras.get(null) || []).slice();
      res.forEach(x => {
        final.push(x);
        const id = conId(x) ? String(x.id) : null;
        if (id !== null && detras.has(id)) { final.push(...detras.get(id)); detras.delete(id); }
      });
      if (partes.length === 1) out[clave] = final;
      else out[partes[0]] = Object.assign({}, out[partes[0]], { [partes[1]]: final });
    });
    return out;
  }

  // «1 pago de tarjeta, 2 compras con tarjeta» a partir de las claves 'clave|id' (solo conteos).
  function resumen(claves) {
    const n = new Map();
    (claves || []).forEach(k => { const c = String(k).split('|')[0].split('.')[0]; n.set(c, (n.get(c) || 0) + 1); });
    return [...n].map(([c, q]) => q + ' ' + (NOMBRES[c] ? NOMBRES[c][q === 1 ? 0 : 1] : c)).join(', ');
  }

  return { COLECCIONES, DIAS_LIBRO, ids, anotar, faltantes, reponer, resumen };
})();

if (typeof window !== 'undefined') window.CMRedBajas = CMRedBajas;
if (typeof module !== 'undefined' && module.exports) module.exports = CMRedBajas;
