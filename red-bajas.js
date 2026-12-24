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
  // Listas protegidas: arrays de registros con `id` en la raíz del estado, o un objeto de listas { sección: [] }. `cursada`
  // lleva la sección en la clave (`cursada.<nombre>`); en `reminders` y hábitos no: mover de sección o archivar no es borrar.
  // Ítems sin id: se ignoran. Fuera a propósito: las listas con tope automático (capturas, jarvisMemory).
  // PRINCIPALES (plata y cursada): el vigilante nunca les saca la copia para hacerle lugar a las demás.
  const PRINCIPALES = ['cardPayments', 'cardCharges', 'cardDues', 'cards', 'accounts', 'accountTypes', 'transactions', 'moves',
    'subscriptions', 'orders', 'repartos', 'carteraTx', 'coverCollections', 'finObjectives', 'cursada'];
  const COLECCIONES = PRINCIPALES.concat(['notas', 'notasSalud', 'estudioMaterias', 'estudioPaginas', 'goalRepeats', 'planRecurring',
    'frasesPropias', 'registros', 'registroRespuestas', 'aprendizajes', 'wishlist', 'fichero', 'lawPlan', 'reminders', 'habitTrackers']);
  // Los archivados comparten clave con los hábitos vivos (van después: con un id en los dos lados manda el vivo).
  const ALIAS = { habitosArchivados: 'habitTrackers' };
  const RAICES = COLECCIONES.concat(Object.keys(ALIAS));
  const POR_SECCION = ['cursada', 'reminders', 'habitTrackers', 'habitosArchivados'];
  const NOMBRES = {
    cardPayments: ['pago de tarjeta', 'pagos de tarjeta'], cardCharges: ['compra con tarjeta', 'compras con tarjeta'],
    cardDues: ['vencimiento de tarjeta', 'vencimientos de tarjeta'], cards: ['tarjeta', 'tarjetas'], accounts: ['cuenta', 'cuentas'],
    accountTypes: ['tipo de cuenta', 'tipos de cuenta'], transactions: ['movimiento', 'movimientos'],
    moves: ['traspaso entre cuentas', 'traspasos entre cuentas'], subscriptions: ['suscripción', 'suscripciones'],
    orders: ['pedido', 'pedidos'], repartos: ['gasto repartido', 'gastos repartidos'], carteraTx: ['venta de cartera', 'ventas de cartera'],
    coverCollections: ['cobro de compra cubierta', 'cobros de compras cubiertas'],
    finObjectives: ['objetivo financiero', 'objetivos financieros'], cursada: ['ítem de cursada', 'ítems de cursada'],
    notas: ['nota', 'notas'], notasSalud: ['nota de salud', 'notas de salud'], estudioMaterias: ['materia de estudio', 'materias de estudio'],
    estudioPaginas: ['página de estudio', 'páginas de estudio'], goalRepeats: ['tarea que se repite', 'tareas que se repiten'],
    planRecurring: ['actividad que se repite', 'actividades que se repiten'], frasesPropias: ['frase propia', 'frases propias'],
    registros: ['formulario de Registros', 'formularios de Registros'], registroRespuestas: ['respuesta de Registros', 'respuestas de Registros'],
    aprendizajes: ['aprendizaje', 'aprendizajes'], wishlist: ['objetivo de compra', 'objetivos de compra'],
    fichero: ['persona del fichero', 'personas del fichero'], lawPlan: ['materia del plan', 'materias del plan'],
    reminders: ['recordatorio', 'recordatorios'], habitTrackers: ['hábito', 'hábitos'],
  };
  const DIAS_LIBRO = 30;

  const esObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const conId = x => esObj(x) && x.id != null && x.id !== '';

  // [clave, lista, [raíz, sección?]] de cada lista protegida.
  function listas(estado) {
    const out = [];
    if (!esObj(estado)) return out;
    RAICES.forEach(k => {
      const v = estado[k], clave = ALIAS[k] || k;
      if (Array.isArray(v)) out.push([clave, v, [k]]);
      else if (POR_SECCION.includes(k) && esObj(v)) Object.keys(v).forEach(s => {
        if (Array.isArray(v[s])) out.push([k === 'cursada' ? k + '.' + s : clave, v[s], [k, s]]);
      });
    });
    return out;
  }

  // 'clave|id' → 'raíz.sección' de lo que no la lleva en la clave (recordatorios y hábitos): para reponerlo donde estaba.
  function rutas(estado) {
    const out = {};
    listas(estado).forEach(([clave, lista, ruta]) => lista.forEach(x => {
      if (!conId(x) || ruta.length < 2 || clave === ruta.join('.')) return;
      const k = clave + '|' + x.id;
      if (!out[k]) out[k] = ruta.join('.');
    }));
    return out;
  }

  const esPrincipal = k => PRINCIPALES.includes(String(k).split('|')[0].split('.')[0]);

  // Nombre legible de un registro (panel y vigilante); en los textos largos, las primeras palabras. '' si no tiene.
  function titulo(r) {
    const x = r || {};
    const t = [x.name, x.title, x.titulo, x.label, x.desc, x.concept, x.nombre && [x.nombre, x.apellido].filter(Boolean).join(' '), x.simbolo,
      x.subject, x.text, x.texto, x.queHago, x.actividad, x.pensamiento, x.suceso, x.contexto, x.note].find(v => typeof v === 'string' && v.trim());
    return t ? t.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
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

  // Copia de aGuardar con los faltantes devueltos a la lista (y sección) donde están en la nube, detrás del mismo vecino.
  // No muta las entradas.
  function reponer(aGuardar, nube, faltan) {
    if (!faltan || !faltan.length) return aGuardar;
    const out = Object.assign({}, aGuardar);
    const porClave = new Map();
    faltan.forEach(f => { if (!porClave.has(f.clave)) porClave.set(f.clave, new Set()); porClave.get(f.clave).add(f.id); });
    listas(nube).forEach(([clave, de, [raiz, sec]]) => {
      if (!porClave.has(clave)) return;
      const pedidos = new Set(porClave.get(clave)), rama = out[raiz];
      if (sec !== undefined && rama != null && !esObj(rama)) return;   // forma inesperada: no se pisa
      const tiene = sec === undefined ? rama : rama && rama[sec];
      if (tiene != null && !Array.isArray(tiene)) return;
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
      if (!detras.size) return;
      const final = (detras.get(null) || []).slice();
      res.forEach(x => {
        final.push(x);
        const id = conId(x) ? String(x.id) : null;
        if (id !== null && detras.has(id)) { final.push(...detras.get(id)); detras.delete(id); }
      });
      if (sec === undefined) out[raiz] = final;
      else out[raiz] = Object.assign({}, rama, { [sec]: final });
    });
    return out;
  }

  // «1 pago de tarjeta, 2 compras con tarjeta» a partir de las claves 'clave|id' (solo conteos).
  function resumen(claves) {
    const n = new Map();
    (claves || []).forEach(k => { const c = String(k).split('|')[0].split('.')[0]; n.set(c, (n.get(c) || 0) + 1); });
    return [...n].map(([c, q]) => q + ' ' + (NOMBRES[c] ? NOMBRES[c][q === 1 ? 0 : 1] : c)).join(', ');
  }

  return { COLECCIONES, DIAS_LIBRO, ids, rutas, esPrincipal, titulo, anotar, faltantes, reponer, resumen };
})();

if (typeof window !== 'undefined') window.CMRedBajas = CMRedBajas;
if (typeof module !== 'undefined' && module.exports) module.exports = CMRedBajas;
