// Vigilante de la nube (vigia-nube.js dentro de push-reminders.js): Firestore y web-push en memoria, datos inventados.
// Corre sola (`node tests/vigia-nube.test.js`) o dentro de la suite.
'use strict';
const assert = require('assert');
const zlib = require('zlib');
const { run } = require('../push-reminders.js');
const { TOPE_Z } = require('../vigia-nube.js');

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
  const m = { docs, lecturas, escrituras, avisos, logs, envio: true, ahora: T0, rota: null, rotaSet: null, ver: 0, alEnviar: null };
  const docRef = (id) => ({
    get: async () => { lecturas.push(id); if (m.rota && m.rota.test(id)) throw new Error('boom ' + SECRETOS[0]); return { data: () => (docs.has(id) ? copia(docs.get(id)) : undefined) }; },
    set: async (d) => { if (m.rotaSet && m.rotaSet.test(id)) throw new Error('boom set ' + SECRETOS[0]); escrituras.push(id); docs.set(id, copia(d)); },
    update: async (d) => { docs.set(id, Object.assign({}, docs.get(id), copia(d))); },
  });
  const consulta = (filtros) => ({
    where: (campo, op, val) => { assert.strictEqual(campo, '__name__'); return consulta(filtros.concat([[op, val]])); },
    get: async () => ({ docs: [...docs.keys()].filter((id) => filtros.every(([op, v]) => (op === '>=' ? id >= v : id < v)))
      .map((id) => { lecturas.push(id); return { id, data: () => copia(docs.get(id)) }; }) }),
  });
  const db = {
    collection: () => Object.assign(consulta([]), { doc: docRef }),
    runTransaction: async (fn) => { const w = []; await fn({ get: (r) => r.get(), set: (r, d) => w.push([r, d]) }); for (const [r, d] of w) await r.set(d); },
  };
  const webpush = {
    setVapidDetails() {},
    sendNotification: async (_s, p) => { if (m.alEnviar) m.alEnviar(); if (!m.envio) { const e = new Error('mock 500'); e.statusCode = 500; throw e; } avisos.push(JSON.parse(p)); },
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
  m.perdidos = () => Object.fromEntries(Object.entries((docs.get('vigia_perdidos') || {}).items || {}).map(([k, v]) => [k, Object.assign({}, v, { r: v.r === null ? null : JSON.parse(v.r) })]));   // la copia viaja como texto
  m.resolver = (k) => delete docs.get('vigia_perdidos').items[k];   // lo que hace la app: saca solo esa entrada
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
    assert.deepStrictEqual(m.memoria().ids[K], estado().cardPayments[1], 'la memoria guarda el registro completo');
    assert.strictEqual(m.docs.get('vigia_estado').f, 2);
    assert.ok(!m.docs.has('vigia_perdidos'));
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
    assert.strictEqual(m.avisos[0].body, 'Falta en la nube: 1 pago de tarjeta, 1 ítem de cursada. Tocá para recuperarlo.');
    assert.strictEqual(m.avisos[0].url, '#recuperar');
    assert.deepStrictEqual(m.perdidos()[K].r, estado().cardPayments[1]);
    assert.deepStrictEqual(m.perdidos()['cursada|cur-1'].r, estado().cursada[0]);
    assert.match(m.perdidos()[K].l, /2026-01-05 · 987654/);
    assert.ok(m.perdidos()[K].at > T0);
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
      assert.match(m.avisos[0].body, /en el equipo que tenga tus datos.*Historial y restaurar/);
      assert.ok(!/claude/i.test(m.avisos[0].body) && !m.avisos[0].url);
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
    assert.deepStrictEqual(m.perdidos()[K].r, estado().cardPayments[1], 'aunque el push falle, el panel ya lo tiene');
    m.envio = true; await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 1);
  },
  'vigia_perdidos se escribe ANTES de mandar el push': async () => {
    const m = mundo(); await m.correr();
    let habia = null;
    m.alEnviar = () => { habia = Object.keys(m.perdidos()); };
    m.nube(sinPago()); await m.correr(); await m.correr();
    assert.deepStrictEqual(habia, [K]);
  },
  'no se pudo escribir vigia_perdidos: no avisa todavía y lo reintenta': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago()); await m.correr();
    m.rotaSet = /^vigia_perdidos/; assert.strictEqual(await m.correr(), 0);
    assert.strictEqual(m.avisos.length, 0);
    assert.ok(K in m.memoria().sos);
    m.rotaSet = null; await m.correr();
    assert.strictEqual(m.avisos.length, 1);
    assert.ok(K in m.perdidos());
  },
  'falla guardar la memoria después del push: no se repite, ni aunque la app ya lo haya resuelto': async () => {
    for (const resuelto of [false, true]) {
      const m = mundo(); await m.correr();
      m.nube(sinPago()); await m.correr();
      m.rotaSet = /^vigia_estado$/;
      await m.correr(); await m.correr();
      if (resuelto) m.resolver(K);
      await m.correr();
      assert.strictEqual(m.avisos.length, 1, 'resuelto=' + resuelto);
      assert.strictEqual(K in m.perdidos(), !resuelto);
      m.rotaSet = null; await m.correr();
      assert.strictEqual(m.avisos.length, 1);
      assert.deepStrictEqual(m.memoria().sos, {});
    }
  },
  'resuelto en la app mientras el push fallaba: no vuelve a la lista ni se avisa': async () => {
    const m = mundo(); await m.correr();
    m.envio = false;
    m.nube(sinPago()); await m.correr(); await m.correr();
    m.resolver(K);
    await m.correr();
    m.envio = true; await m.correr();
    assert.strictEqual(m.avisos.length, 0);
    assert.deepStrictEqual(m.perdidos(), {});
    assert.deepStrictEqual(m.memoria().sos, {});
  },
  'el mismo registro se pierde otra vez: avisa de nuevo; lo ya pendiente de otros no se toca': async () => {
    const m = mundo(); await m.correr();
    m.nube(sinPago()); await m.correr(); await m.correr();
    const st = sinPago(); st.cursada = [];
    m.nube(estado()); m.resolver(K); await m.correr();
    m.nube(st); await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 2);
    assert.deepStrictEqual(Object.keys(m.perdidos()).sort(), [K, 'cursada|cur-1'].sort());
  },
  'pérdida grande: entran todos los registros con su copia': async () => {
    const m = mundo();
    const st = estado(); st.transactions = Array.from({ length: 1200 }, (_, i) => ({ id: 'mov-' + i, name: 'n' + i, amount: i }));
    m.nube(st); await m.correr();
    m.nube(estado()); m.nube(Object.assign(estado(), { transactions: [] })); await m.correr(); await m.correr();
    assert.strictEqual(Object.values(m.perdidos()).filter((x) => x.r).length, 1200);
    assert.match(m.avisos[0].body, /1\.?200 movimientos/);
  },
  'copias que no entran en el documento: van con etiqueta y ninguna se pierde de la lista': async () => {
    const m = mundo();
    const st = estado(); st.transactions = Array.from({ length: 90 }, (_, i) => ({ id: 'mov-' + i, name: 'n' + i, x: 'ñ'.repeat(5000) }));
    m.nube(st); await m.correr();
    m.nube(Object.assign(estado(), { transactions: [] })); await m.correr(); await m.correr();
    const p = Object.values(m.perdidos());
    assert.strictEqual(p.length, 90);
    assert.ok(p.some((x) => x.r) && p.some((x) => x.r === null && x.l));
    assert.ok(Buffer.byteLength(JSON.stringify(m.docs.get('vigia_perdidos'))) < 1000000);
  },
  'registro con lista dentro de lista (Firestore no la acepta suelta) o enorme: va entero, como texto': async () => {
    const m = mundo();
    const st = estado(); st.orders = [{ id: 'o1', name: 'Anidado', x: [[1, 2]] }, { id: 'o2', name: 'Enorme', x: 'a'.repeat(9000) }, { id: 'o3', name: 'Normal', x: [{ y: [1] }] }];
    m.nube(st); await m.correr();
    m.nube(estado()); await m.correr(); await m.correr();
    const p = m.perdidos();
    st.orders.forEach((o) => assert.deepStrictEqual(p['orders|' + o.id].r, o));
    assert.strictEqual(typeof m.docs.get('vigia_perdidos').items['orders|o1'].r, 'string');
  },
  'memoria de v697 (id → etiqueta): sin avisos falsos, pasa a registros completos aunque la nube no cambie': async () => {
    const m = mundo(); await m.correr();
    const vieja = () => {
      const ids = {}; Object.keys(m.memoria().ids).forEach((k) => { ids[k] = 'etiqueta ' + k; });
      const d = m.docs.get('vigia_estado');
      m.docs.set('vigia_estado', { v: d.v, n: 0, z: gz({ ids, sos: {}, avisados: [] }), at: d.at });
    };
    vieja();
    await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 0);
    assert.strictEqual(m.docs.get('vigia_estado').f, 2);
    assert.deepStrictEqual(m.memoria().ids[K], estado().cardPayments[1]);
    // Algo que falta justo al migrar: se avisa una vez, sin copia y con la etiqueta vieja.
    vieja();
    m.nube(sinPago()); await m.correr(); await m.correr(); await m.correr();
    assert.strictEqual(m.avisos.length, 1);
    assert.deepStrictEqual({ r: m.perdidos()[K].r, l: m.perdidos()[K].l }, { r: null, l: 'etiqueta ' + K });
  },
  'memoria demasiado grande: degrada a etiquetas, y lo que está faltando conserva su copia': async () => {
    const m = mundo();
    const azar = require('crypto');
    const st = estado(); st.transactions = Array.from({ length: 260 }, (_, i) => ({ id: 'mov-' + i, name: 'n' + i, nota: azar.randomBytes(2200).toString('base64') }));
    const chico = estado(); chico.transactions = st.transactions.slice(0, 10);
    m.nube(chico); await m.correr();
    const perdida = copia(st); perdida.cardPayments.pop();
    m.nube(perdida); await m.correr();
    assert.ok(m.docs.get('vigia_estado').z.length <= TOPE_Z);
    assert.strictEqual(typeof m.memoria().ids['transactions|mov-0'], 'string');
    assert.deepStrictEqual(m.memoria().ids[K], estado().cardPayments[1]);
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
