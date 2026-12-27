'use strict';
// ════════════════════════════════════════════════════════════════════════
// VIGILANTE DE LA NUBE (lo llama push-reminders.js en cada corrida del cron). Sin IA.
//
// «Avisar si de la nube desaparece un registro (lo que cubre red-bajas.js) que nadie borró a propósito», con la app cerrada.
// Memoria: appdata/vigia_estado = { f: 2, v: versión vista, n: sospechosos, roto, z: gzip+base64 de { ids, sos, avisados, en } }.
//   en = 'clave|id' → 'raíz.grupo' de recordatorios, hábitos, metas del año, tareas del día y proyectos (su clave no lo lleva);
//   viaja también en vigia_perdidos.
//   ids = 'clave|id' → registro completo (las memorias viejas, o una demasiado grande, traen solo la etiqueta).
// Lo que falta queda en appdata/vigia_perdidos = { items: { 'clave|id': { r, l, at } }, marcas }, que lee vigia-panel.js
// para recuperarlo. Lo escribe solo este archivo; la app únicamente saca de `items` lo resuelto.
// Borrado a propósito = figura en el libro de algún equipo (appdata/vigia_bajas_*, lo sube vigia-bajas.js).
// El repo y los logs de Actions son PÚBLICOS: acá solo se imprimen cantidades.
// ════════════════════════════════════════════════════════════════════════
const zlib = require('zlib');
const CMRedBajas = require('./red-bajas.js');

const ESPERA_MS = 4 * 60000;   // entre que algo falta y el aviso: tiempo para que suba el libro
const TOPE_Z = 600000;         // bien lejos del 1 MiB por documento
const AVISADOS_MAX = 100;      // lo último que se avisó, para saber después qué fue
const PERDIDOS_MAX = 2000;     // una pérdida grande entra entera en el panel; si hay más, primero plata y cursada
const COPIAS_MAX = 700000;     // bytes de copias en vigia_perdidos; lo que no entra va solo con etiqueta
const DOC_MAX = 940000;        // copias + etiquetas + claves (tope de Firestore: 1 MiB)

const leerGz = z => JSON.parse(zlib.gunzipSync(Buffer.from(z, 'base64')).toString('utf8'));
const gz = o => zlib.gzipSync(Buffer.from(JSON.stringify(o), 'utf8')).toString('base64');

// Estado de la nube; null = ilegible o vacío. Misma regla state/stateZ que push-reminders.js.
function leerEstado(data) {
  try {
    const e = data.stateZ && !data.state ? leerGz(data.stateZ) : JSON.parse(data.state);
    return e && typeof e === 'object' && Object.keys(e).length ? e : null;
  } catch (e) { return null; }
}

// Etiqueta corta de un registro (queda solo en la nube privada).
function etiqueta(x) {
  return [CMRedBajas.titulo(x), x.date || x.fecha, x.amount || x.monto].filter(v => v != null && v !== '').join(' · ').slice(0, 60);
}
const etiquetaDe = v => (typeof v === 'string' ? v : etiqueta(v));

// Como texto: Firestore rechaza listas dentro de listas y limita la cantidad de campos por documento.
const copiaDe = v => (v && typeof v === 'object' ? JSON.stringify(v) : null);

// Anota lo que falta ANTES de avisar y devuelve las claves cuyo aviso todavía no salió. `marcas` recuerda, por episodio
// (hora en que empezó a faltar), que ya se anotó (así no vuelve lo que la app ya resolvió) y que ya se avisó (así el push
// no se repite aunque después falle guardar la memoria).
async function anotarPerdidos(db, ref, maduros, previos, sos, en) {
  let porAvisar;
  await db.runTransaction(async tx => {
    const d = (await tx.get(ref)).data() || {};
    const items = Object.assign({}, d.items), marcas = {};
    Object.keys(sos).forEach(k => { const m = d.marcas && d.marcas[k]; if (m && m.t === sos[k]) marcas[k] = m; });
    porAvisar = [];
    maduros.forEach(k => {
      if (!marcas[k]) {
        items[k] = Object.assign({ r: copiaDe(previos[k]), l: etiquetaDe(previos[k]), at: sos[k] }, en[k] ? { en: en[k] } : {});
        marcas[k] = { t: sos[k] };
        porAvisar.push(k);
      } else if (!marcas[k].av && items[k]) porAvisar.push(k);
    });
    // Plata y cursada primero: ni el límite de entradas ni el de copias las deja afuera por culpa de las notas.
    const ultimos = Object.entries(items)
      .sort((a, b) => (CMRedBajas.esPrincipal(b[0]) - CMRedBajas.esPrincipal(a[0])) || b[1].at - a[1].at).slice(0, PERDIDOS_MAX);
    const fijo = ultimos.reduce((n, [k, v]) => n + 2 * Buffer.byteLength(k) + Buffer.byteLength(v.l || '') + 100, 0)
      + Object.keys(marcas).reduce((n, k) => n + Buffer.byteLength(k) + 40, 0);
    const lugar = Math.min(COPIAS_MAX, DOC_MAX - fijo);
    let bytes = 0;
    ultimos.forEach(e => {
      const n = e[1].r ? Buffer.byteLength(e[1].r) : 0;
      if (bytes + n > lugar) e[1] = Object.assign({}, e[1], { r: null }); else bytes += n;
    });
    tx.set(ref, { items: Object.fromEntries(ultimos), marcas });
  });
  return porAvisar;
}

async function marcarAvisados(db, ref, claves) {
  try {
    await db.runTransaction(async tx => {
      const d = (await tx.get(ref)).data() || {};
      const marcas = Object.assign({}, d.marcas);
      claves.forEach(k => { if (marcas[k]) marcas[k] = { t: marcas[k].t, av: true }; });
      tx.set(ref, { items: d.items || {}, marcas });
    });
  } catch (e) { console.log('::warning::[vigia] no pude marcar el aviso como enviado'); }
}

// Documentos de appdata cuyo id empieza con `pre`.
async function porPrefijo(col, pre) {
  const fin = pre.slice(0, -1) + String.fromCharCode(pre.charCodeAt(pre.length - 1) + 1);
  return (await col.where('__name__', '>=', pre).where('__name__', '<', fin).get()).docs;
}

// 'clave|id' de lo guardado en un archivo por año: formato de anual.js (fmt 2) o el viejo de archivo.js.
function idsArchivados(doc) {
  if (!(doc.fmt === 2 && doc.stateZ)) return [...CMRedBajas.ids(doc).keys()];
  const d = leerGz(doc.stateZ).d || {};
  // En las tareas del día lo archivado es el día entero: cada tarea de adentro queda explicada por su id.
  return [].concat(...Object.keys(d).map(k => (k === 'goals'
    ? [...CMRedBajas.ids({ goals: Object.fromEntries(d[k].map(t => [t[0], t[1]])) }).keys()]
    : d[k].map(t => k + '|' + t[0]))));
}

// De `faltan`, lo que nadie explica: ni un libro de bajas ni un archivo por año. Lo de adentro de un libro, negocio, trimestre
// o carpeta que se borró entero (y no está en `actuales`) queda explicado con él. `en`: de qué carpeta colgaba cada proyecto.
async function sinExplicar(col, faltan, actuales, en, now) {
  const explicados = new Set();
  // vigia-bajas-30-dias: una baja del libro explica solo mientras la app la conserva (mismo plazo que _bajasManuales).
  const plazo = CMRedBajas.DIAS_LIBRO * 864e5;
  (await porPrefijo(col, 'vigia_bajas_')).forEach(d => Object.entries((d.data() || {}).b || {}).forEach(([k, ts]) => { if (now - ts <= plazo) explicados.add(k); }));
  if (faltan.some(k => !explicados.has(k))) {
    (await porPrefijo(col, 'archive_')).filter(d => !d.id.endsWith('_bak')).forEach(d => {
      try { idsArchivados(d.data()).forEach(k => explicados.add(k)); }
      catch (e) { console.log('::warning::[vigia] un archivo por año no se pudo leer'); }
    });
  }
  return faltan.filter(k => {
    if (explicados.has(k)) return false;
    for (let p = CMRedBajas.padre(k, en[k]); p && !actuales.has(p); p = CMRedBajas.padre(p, en[p])) if (explicados.has(p)) return false;
    return true;
  });
}

// `data` = documento lifedash_v2 ya leído; `enviar(title, body, tag, url)` → true si llegó a algún dispositivo.
async function vigilar({ data, db, now, enviar }) {
  const col = db.collection('appdata'), ref = col.doc('vigia_estado');
  const m = (await ref.get()).data() || {};
  const d = data || {};
  const v = [d._wid, d._savedAt, String(d.state || d.stateZ || '').length].join('|');
  if (m.f === 2 && m.v === v && !m.n && !m.roto) return;   // nada cambió ni hay nada pendiente (sin f: pasar a registros completos)

  let mem = null;
  if (m.z) { try { mem = leerGz(m.z); } catch (e) { console.log('::warning::[vigia] memoria ilegible, se arma de nuevo'); } }

  const estado = leerEstado(d);
  if (!estado) {   // la memoria NO se pisa con vacío; se avisa una sola vez
    console.log('::warning::[vigia] la nube está ilegible o vacía');
    if (!mem || m.roto || !Object.keys(mem.ids).length) return;
    const texto = 'La copia de la nube aparece vacía o dañada. No cargues nada: abrí el Centro en el equipo que tenga tus datos y entrá a «Historial y restaurar».';
    if (await enviar('No se puede leer lo guardado del Centro', texto, 'vigia-' + now)) {
      await ref.set(Object.assign({}, m, { roto: true }));
    }
    return;
  }

  const actuales = CMRedBajas.ids(estado);
  const ids = {};
  actuales.forEach((x, k) => { ids[k] = x; });
  const previos = (mem && mem.ids) || {};
  const enPrevio = (mem && mem.en) || {};
  let faltan = Object.keys(previos).filter(k => !actuales.has(k) && !CMRedBajas.fabricaRepetida(k, previos[k], estado, enPrevio));
  if (faltan.length) faltan = await sinExplicar(col, faltan, actuales, enPrevio, now);

  // Lo que falta sin explicación sigue en la memoria como sospechoso; lo que reapareció o se explicó sale solo.
  const sos = {}, avisados = (mem && mem.avisados) || [];
  const en = CMRedBajas.rutas(estado);
  faltan.forEach(k => { ids[k] = previos[k]; sos[k] = (mem.sos && mem.sos[k]) || now; if (enPrevio[k]) en[k] = enPrevio[k]; });
  const maduros = faltan.filter(k => now - sos[k] >= ESPERA_MS);
  let avisadosAhora = 0;
  if (maduros.length) {
    const perdidos = col.doc('vigia_perdidos');
    const porAvisar = await anotarPerdidos(db, perdidos, maduros, previos, sos, enPrevio);
    const salio = porAvisar.length > 0 && await enviar('Desapareció algo del Centro',
      'Falta en la nube: ' + CMRedBajas.resumen(porAvisar) + '. Tocá para recuperarlo.', 'vigia-' + now, '#recuperar');
    if (salio) await marcarAvisados(db, perdidos, porAvisar);
    if (salio || !porAvisar.length) {
      maduros.forEach(k => { avisados.unshift({ k, l: etiquetaDe(ids[k]), at: now }); delete ids[k]; delete sos[k]; delete en[k]; });
      avisadosAhora = porAvisar.length;
    }
  }

  const memoria = { ids, sos, avisados: avisados.slice(0, AVISADOS_MAX), en };
  let z = gz(memoria);
  // Demasiado grande: primero pierden la copia las listas que no son de plata ni cursada, las que más ocupan comprimidas
  // antes y de a tandas (solo lo necesario); las que están faltando, al final. La plata nunca paga el lugar de las notas.
  const achicar = (claves, a) => { claves.forEach(k => { ids[k] = a(ids[k]); }); z = gz(memoria); };
  const otras = Object.keys(ids).filter(k => !CMRedBajas.esPrincipal(k));
  for (const faltando of [false, true]) {
    const resto = z.length > TOPE_Z ? otras.filter(k => !!sos[k] === faltando && typeof ids[k] === 'object')
      .map(k => [k, zlib.gzipSync(JSON.stringify(ids[k])).length]).sort((a, b) => b[1] - a[1]).map(e => e[0]) : [];
    while (z.length > TOPE_Z && resto.length) achicar(resto.splice(0, Math.ceil(resto.length / 8)), etiquetaDe);
  }
  if (z.length > TOPE_Z) achicar(otras, () => '');
  // Plata y cursada solas no entran: etiquetas en vez de registros (lo que está faltando conserva su copia) y, si no, nada.
  if (z.length > TOPE_Z) { Object.keys(ids).forEach(k => { if (!sos[k]) ids[k] = etiquetaDe(ids[k]); }); z = gz(memoria); }
  if (z.length > TOPE_Z) { Object.keys(ids).forEach(k => { ids[k] = ''; }); z = gz(memoria); }
  await ref.set({ f: 2, v, n: Object.keys(sos).length, z, at: now });
  if (faltan.length) console.log(`[vigia] ${faltan.length} sin explicación, ${avisadosAhora} avisados`);
}

module.exports = { vigilar, ESPERA_MS, TOPE_Z };
