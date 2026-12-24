// Vigilante de la nube (vigia-nube.js dentro de push-reminders.js): Firestore y web-push en memoria, datos inventados.
// Corre sola (`node tests/vigia-nube.test.js`) o dentro de la suite.
'use strict';
const assert = require('assert');
const zlib = require('zlib');
const { run } = require('../push-reminders.js');

const MIN = 60000, T0 = Date.UTC(2026, 11, 24, 12);
const copia = (o) => JSON.parse(JSON.stringify(o));
const gz = (o) => zlib.gzipSync(Buffer.from(JSON.stringify(o))).toString('base64');
const SECRETOS = ['Visa Secreta', 'pago-secreto', '987654', 'Súper'];

function estado() {
  const pago = (id) => ({ id, cardId: 'vis', date: '2026-01-05', amount: 987654 });
  return {
    foco: { config: { horas: [] } },
    cards: [{ id: 'vis', name: 'Visa Secreta' }],
    cardPayments: [pago('pago-secreto-1'), pago('pago-secreto-2')],
    transactions: [{ id: 'mov-1', name: 'Súper', date: '2025-03-01', amount: 987654 }],
    cursada: [{ id: 'cur-1', title: 'Parcial', fecha: '2026-01-01', done: true }],
  };
}

function mundo() {
  const docs = new Map(), lecturas = [], escrituras = [], avisos = [], logs = [];
  const m = { docs, lecturas, escrituras, avisos, logs, envio: true, ahora: T0, rota: null, ver: 0 };
  const docRef = (id) => ({
    get: async () => { lecturas.push(id); if (m.rota && m.rota.test(id)) throw new Error('boom ' + SECRETOS[0]); return { data: () => (docs.has(id) ? copia(docs.get(id)) : undefined) }; },
    set: async (d) => { escrituras.push(id); docs.set(id, copia(d)); },
    update: async (d) => { docs.set(id, Object.assign({}, docs.get(id), copia(d))); },
  });
  const consulta = (filtros) => ({
    where: (campo, op, val) => { assert.strictEqual(campo, '__name__'); return consulta(filtros.concat([[op, val]])); },
    get: async () => ({ docs: [...docs.keys()].filter((id) => filtros.every(([op, v]) => (op === '>=' ? id >= v : id < v)))
      .map((id) => { lecturas.push(id); return { id, data: () => copia(docs.get(id)) }; }) }),
  });
  const db = { collection: () => Object.assign(consulta([]), { doc: docRef }) };
  const webpush = {
    setVapidDetails() {},
    sendNotification: async (_s, p) => { if (!m.envio) { const e = new Error('mock 500'); e.statusCode = 500; throw e; } avisos.push(JSON.parse(p)); },
  };

  // La app guarda: estado (texto o comprimido) con un _wid nuevo.
  m.nube = (st, { comprimido } = {}) => {
    const d = docs.get('lifedash_v2') || { pushSubscription: { endpoint: 'https://push.invalido/x', keys: {} }, vapidKeys: { pubKey: 'p', sigKey: 's' }, notifiedReminders: {} };
    delete d.state; delete d.stateZ;
    if (typeof st === 'string') d.state = st; else if (comprimido) d.stateZ = gz(st); else d.state = JSON.stringify(st);
    d._wid = 'w' + (++m.ver); d._savedAt = m.ver;
    docs.set('lifedash_v2', d);
  };
  m.libro = (equipo, claves) => docs.set('vigia_bajas_' + equipo, { b: Object.fromEntries(claves.map((k) => [k, m.ahora])), at: m.ahora });
  m.correr = async (minutos = 5) => {
    m.ahora += minutos * MIN; lecturas.length = 0; escrituras.length = 0;
    const orig = {};
    ['log', 'warn', 'error'].forEach((k) => { orig[k] = console[k]; console[k] = (...a) => logs.push(a.join(' ')); });
    try { return await run({ ref: docRef('lifedash_v2'), db, webpush, FieldValue: { delete: () => null }, now: m.ahora }); }
    finally { Object.assign(console, orig); }
  };
  m.memoria = () => JSON.parse(zlib.gunzipSync(Buffer.from(docs.get('vigia_estado').z, 'base64')).toString('utf8'));
  m.nube(estado());
  return m;
}

const sin = (st, col, id) => { st[col] = st[col].filter((x) => x.id !== id); return st; };
const sinPago = () => sin(estado(), 'cardPayments', 'pago-secreto-2');
const K = 'cardPayments|pago-secreto-2';

const CASOS = {
  'primera corrida: memoriza y no avisa; sin cambios no lee ni escribe de más': async () => {
    const m = mundo();
    assert.strictEqual(await m.correr(), 0);
    assert.strictEqual(m.avisos.length, 0);
    assert.strictEqual(Object.keys(m.memoria().ids).length, 5);
    assert.match(m.memoria().ids[K], /2026-01-05 · 987654/);
    await m.correr();
    assert.deepStrictEqual(m.lecturas, ['lifedash_v2', 'vigia_estado']);
    assert.deepStrictEqual(m.escrituras, []);
  },
  'borrado explicado por el libro de cualquier equipo: no avisa': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago(), { comprimido: true }); m.libro('dpc', []); m.libro('dcel', [K]);
    await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 0);
    assert.ok(!(K in m.memoria().ids));
    assert.deepStrictEqual(m.memoria().sos, {});
  },
  'sin explicar: avisa en la segunda corrida (no antes de 4 min), agrupado, y no se repite': async () => {
    const m = mundo(); await m.correr();
    const st = sinPago(); st.cursada = [];
    m.nube(st);
    await m.correr();
    assert.strictEqual(m.avisos.length, 0, 'primera vez: solo sospechoso');
    await m.correr(2);
    assert.strictEqual(m.avisos.length, 0, 'todavía no pasaron 4 min');
    await m.correr(3);
    assert.strictEqual(m.avisos.length, 1);
    assert.strictEqual(m.avisos[0].title, 'Desapareció algo del Centro');
    assert.strictEqual(m.avisos[0].body, 'Falta en la nube: 1 pago de tarjeta, 1 ítem de cursada. Si no lo borraste vos, no cargues nada y avisale a Claude.');
    assert.deepStrictEqual(m.memoria().avisados.map((a) => a.k).sort(), [K, 'cursada|cur-1'].sort());
    await m.correr(); m.nube(st); await m.correr();
    assert.strictEqual(m.avisos.length, 1);
  },
  'libro que llega tarde: no avisa': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago()); await m.correr();
    m.libro('dcel', [K]); await m.correr();
    assert.strictEqual(m.avisos.length, 0);
    assert.deepStrictEqual(m.memoria().sos, {});
  },
  'reaparece: deja de ser sospechoso sin aviso': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago()); await m.correr();
    m.nube(estado()); await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 0);
    assert.strictEqual(m.docs.get('vigia_estado').n, 0);
    assert.ok(K in m.memoria().ids);
  },
  'archivado por año (formato nuevo y viejo): no avisa; el respaldo _bak no cuenta': async () => {
    for (const archivo of [{ anio: 2025, fmt: 2, stateZ: gz({ d: { transactions: [['mov-1', {}]] } }) }, { anio: 2025, transactions: [{ id: 'mov-1' }] }]) {
      const m = mundo(); await m.correr();
      m.docs.set('archive_2025', archivo);
      m.nube(sin(estado(), 'transactions', 'mov-1'));
      await m.correr(); await m.correr();
      assert.strictEqual(m.avisos.length, 0);
    }
    const m = mundo(); await m.correr();
    m.docs.set('archive_2025_bak', { anio: 2025, transactions: [{ id: 'mov-1' }] });
    m.nube(sin(estado(), 'transactions', 'mov-1'));
    await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 1);
  },
  'baja deshecha y perdida después: avisa': async () => {
    const m = mundo(); await m.correr();
    m.libro('dpc', [K]); m.nube(sinPago()); await m.correr();
    m.libro('dpc', []); m.nube(estado()); await m.correr();   // deshacer: el libro se reemplaza sin la baja
    m.nube(sinPago()); await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 1);
  },
  'nube ilegible o vacía: un solo aviso, la memoria no se pisa, y después sigue normal': async () => {
    for (const malo of ['{}', 'esto no es json', '']) {
      const m = mundo(); await m.correr();
      const z = m.docs.get('vigia_estado').z;
      m.nube(malo);
      assert.strictEqual(await m.correr(), 0);
      m.nube(malo); await m.correr();
      assert.deepStrictEqual(m.avisos.map((a) => a.title), ['No se puede leer lo guardado del Centro'], malo);
      assert.strictEqual(m.docs.get('vigia_estado').z, z);
      m.nube(sinPago()); await m.correr(); await m.correr();
      assert.strictEqual(m.avisos.length, 2);
      assert.ok(!m.docs.get('vigia_estado').roto);
    }
    const sinMemoria = mundo(); sinMemoria.nube('{}'); await sinMemoria.correr();
    assert.strictEqual(sinMemoria.avisos.length, 0);
    assert.ok(!sinMemoria.docs.has('vigia_estado'));
  },
  'sin suscripción: memoriza igual y avisa cuando hay a quién': async () => {
    const m = mundo();
    const sub = m.docs.get('lifedash_v2').pushSubscription;
    delete m.docs.get('lifedash_v2').pushSubscription;
    assert.strictEqual(await m.correr(), 0);
    m.nube(sinPago()); await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 0);
    m.docs.get('lifedash_v2').pushSubscription = sub;
    await m.correr();
    assert.strictEqual(m.avisos.length, 1);
  },
  'push fallido: no se da por avisado y se reintenta': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago()); await m.correr();
    m.envio = false; assert.strictEqual(await m.correr(), 0);
    assert.ok(K in m.memoria().sos);
    m.envio = true; await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 1);
  },
  'el vigilante explota: los recordatorios salen igual y el exit code no cambia': async () => {
    const m = mundo();
    const st = estado();
    st.reminders = { vida: [{ id: 'r1', title: 'Aviso de prueba', datetime: new Date(T0 + 3 * MIN - 3 * 3600000).toISOString().slice(0, 16), priority: 'high' }] };
    m.nube(st);
    m.rota = /^vigia/;
    assert.strictEqual(await m.correr(), 0);
    assert.strictEqual(m.avisos.length, 1);
    assert.strictEqual(Object.keys(m.docs.get('lifedash_v2').notifiedReminders).length, 1);
    assert.ok(m.logs.some((l) => l.includes('El vigilante de la nube falló')));
    assert.ok(!m.logs.join('\n').includes(SECRETOS[0]));
  },
  'los logs no traen nombres, montos, ids ni contenido': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago()); await m.correr(); await m.correr();
    m.nube('{"Visa Secreta" 987654'); await m.correr();
    const todo = m.logs.join('\n');
    SECRETOS.forEach((s) => assert.ok(!todo.includes(s), s));
    assert.ok(todo.includes('1 sin explicación, 1 avisados'));
  },
};

async function correr() {
  for (const [nombre, fn] of Object.entries(CASOS)) {
    try { await fn(); } catch (e) { e.message = nombre + ' — ' + e.message; throw e; }
  }
  return Object.keys(CASOS).length;
}

if (require.main === module) correr().then((n) => console.log('vigia-nube: ' + n + ' casos OK'), (e) => { process.stderr.write(e.stack + '\n'); process.exit(1); });
else require('@playwright/test').test('vigía de la nube: decisión de avisos', async () => { await correr(); });
