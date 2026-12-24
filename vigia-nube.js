'use strict';
// ════════════════════════════════════════════════════════════════════════
// VIGILANTE DE LA NUBE (lo llama push-reminders.js en cada corrida del cron). Sin IA.
//
// «Avisar si de la nube desaparece un registro de plata o cursada que nadie borró a propósito», con la app cerrada.
// Memoria: appdata/vigia_estado = { v: versión vista, n: sospechosos, roto, z: gzip+base64 de { ids, sos, avisados } }.
// Borrado a propósito = figura en el libro de algún equipo (appdata/vigia_bajas_*, lo sube vigia-bajas.js).
// El repo y los logs de Actions son PÚBLICOS: acá solo se imprimen cantidades.
// ════════════════════════════════════════════════════════════════════════
const zlib = require('zlib');
const CMRedBajas = require('./red-bajas.js');

const ESPERA_MS = 4 * 60000;   // entre que algo falta y el aviso: tiempo para que suba el libro
const TOPE_Z = 600000;         // bien lejos del 1 MiB por documento
const AVISADOS_MAX = 100;      // lo último que se avisó, para saber después qué fue
const AL_FINAL = 'Si no lo borraste vos, no cargues nada y avisale a Claude.';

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
  const nombre = [x.name, x.title, x.titulo, x.desc, x.concept, x.nombre].find(v => typeof v === 'string' && v);
  return [nombre, x.date || x.fecha, x.amount].filter(v => v != null && v !== '').join(' · ').slice(0, 60);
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
  return [].concat(...Object.keys(d).map(k => d[k].map(t => k + '|' + t[0])));
}

// De `faltan`, lo que nadie explica: ni un libro de bajas ni un archivo por año.
async function sinExplicar(col, faltan) {
  const explicados = new Set();
  (await porPrefijo(col, 'vigia_bajas_')).forEach(d => Object.keys((d.data() || {}).b || {}).forEach(k => explicados.add(k)));
  if (faltan.some(k => !explicados.has(k))) {
    (await porPrefijo(col, 'archive_')).filter(d => !d.id.endsWith('_bak')).forEach(d => {
      try { idsArchivados(d.data()).forEach(k => explicados.add(k)); }
      catch (e) { console.log('::warning::[vigia] un archivo por año no se pudo leer'); }
    });
  }
  return faltan.filter(k => !explicados.has(k));
}

// `data` = documento lifedash_v2 ya leído; `enviar(title, body, tag)` → true si llegó a algún dispositivo.
async function vigilar({ data, db, now, enviar }) {
  const col = db.collection('appdata'), ref = col.doc('vigia_estado');
  const m = (await ref.get()).data() || {};
  const d = data || {};
  const v = [d._wid, d._savedAt, String(d.state || d.stateZ || '').length].join('|');
  if (m.v === v && !m.n && !m.roto) return;   // nada cambió ni hay nada pendiente

  let mem = null;
  if (m.z) { try { mem = leerGz(m.z); } catch (e) { console.log('::warning::[vigia] memoria ilegible, se arma de nuevo'); } }

  const estado = leerEstado(d);
  if (!estado) {   // la memoria NO se pisa con vacío; se avisa una sola vez
    console.log('::warning::[vigia] la nube está ilegible o vacía');
    if (!mem || m.roto || !Object.keys(mem.ids).length) return;
    if (await enviar('No se puede leer lo guardado del Centro', 'La copia de la nube aparece vacía o dañada. ' + AL_FINAL, 'vigia-' + now)) {
      await ref.set(Object.assign({}, m, { roto: true }));
    }
    return;
  }

  const actuales = CMRedBajas.ids(estado);
  const ids = {};
  actuales.forEach((x, k) => { ids[k] = etiqueta(x); });
  const previos = (mem && mem.ids) || {};
  let faltan = Object.keys(previos).filter(k => !actuales.has(k));
  if (faltan.length) faltan = await sinExplicar(col, faltan);

  // Lo que falta sin explicación sigue en la memoria como sospechoso; lo que reapareció o se explicó sale solo.
  const sos = {}, avisados = (mem && mem.avisados) || [];
  faltan.forEach(k => { ids[k] = previos[k]; sos[k] = (mem.sos && mem.sos[k]) || now; });
  const maduros = faltan.filter(k => now - sos[k] >= ESPERA_MS);
  let avisadosAhora = 0;
  if (maduros.length && await enviar('Desapareció algo del Centro', 'Falta en la nube: ' + CMRedBajas.resumen(maduros) + '. ' + AL_FINAL, 'vigia-' + now)) {
    maduros.forEach(k => { avisados.unshift({ k, l: ids[k], at: now }); delete ids[k]; delete sos[k]; });
    avisadosAhora = maduros.length;
  }

  const memoria = { ids, sos, avisados: avisados.slice(0, AVISADOS_MAX) };
  let z = gz(memoria);
  if (z.length > TOPE_Z) { Object.keys(ids).forEach(k => { ids[k] = ''; }); z = gz(memoria); }
  await ref.set({ v, n: Object.keys(sos).length, z, at: now });
  if (faltan.length) console.log(`[vigia] ${faltan.length} sin explicación, ${avisadosAhora} avisados`);
}

module.exports = { vigilar, ESPERA_MS };
