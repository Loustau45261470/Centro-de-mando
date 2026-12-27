// Avisos (lado Node, sin red ni navegador, datos inventados): hora cambiada, repetidas sin instancia creada,
// reintento por equipo y vencimiento de las bajas en el vigilante.
'use strict';
const { test, expect } = require('@playwright/test');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const D = require(path.join(ROOT, 'deadlines.js'));
const P = require(path.join(ROOT, 'push-reminders.js'));
const TZ = '-03:00';
const BORRAR = { __borrar: true };
const copia = (o) => JSON.parse(JSON.stringify(o));
const ms = (fecha, hora) => Date.parse(fecha + 'T' + hora + ':00' + TZ);
const estado = (extra) => Object.assign({ foco: { config: { horas: [] } } }, extra);
const sub = (n) => ({ endpoint: 'https://push.' + n + '.invalido/x', keys: {} });

// Firestore y web-push en memoria; el documento persiste entre corridas.
function mundo(st, extra) {
  const doc = Object.assign({ state: JSON.stringify(st), vapidKeys: { pubKey: 'p', sigKey: 's' }, notifiedReminders: {},
    pushSubscriptions: { dpc: { sub: sub('pc'), ua: 'Windows', updatedAt: 1 }, dcel: { sub: sub('cel'), ua: 'iPhone', updatedAt: 1 } } }, extra);
  const enviados = [];
  const m = { doc, enviados, fallo: () => 0 };
  const aplicar = (upd) => Object.keys(upd).forEach((k) => {
    const p = k.split('.'); let o = doc;
    p.slice(0, -1).forEach((x) => { o = o[x] = o[x] || {}; });
    if (upd[k] === BORRAR) delete o[p[p.length - 1]]; else o[p[p.length - 1]] = copia(upd[k]);
  });
  const ref = { get: async () => ({ data: () => copia(doc) }), update: async (u) => aplicar(u) };
  const db = { runTransaction: async (fn) => fn({ get: () => ref.get(), update: (_r, u) => aplicar(u) }) };
  const webpush = { setVapidDetails() {}, sendNotification: async (s, p) => {
    const c = m.fallo(s);
    if (c !== 0) { const e = new Error('mock ' + c); if (c !== 'red') e.statusCode = c; throw e; }
    enviados.push({ a: s.endpoint.split('.')[1], tag: JSON.parse(p).tag });
  } };
  m.nube = (s) => { doc.state = JSON.stringify(s); };
  // Solo los recordatorios (el vigilante de la nube se prueba aparte). Devuelve 'equipo tag' de lo enviado en la corrida.
  m.correr = async (now) => {
    enviados.length = 0;
    const l = console.log, e = console.error; console.log = console.error = () => {};
    try { await P.run({ ref, db, webpush, FieldValue: { delete: () => BORRAR }, now }); } finally { console.log = l; console.error = e; }
    return enviados.map((x) => x.a + ' ' + x.tag);
  };
  return m;
}
const soloEscritorio = () => test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });

test.describe('N1: cambiar la hora de algo ya avisado', () => {
  soloEscritorio();
  const DIA = '2026-12-31';
  const st = (hMeta, hAct, hPrin, hRec) => estado({
    goals: { [DIA]: [{ id: 'g1', text: 'Turno', done: false, time: hMeta }] },
    dayPlan: { [DIA]: { tasks: [{ id: 't1', text: 'Estudiar', time: hAct, done: false }] } },
    planRecurring: [{ id: 'w', text: 'Leer', time: hRec || '06:00', startDate: DIA, repeat: { freq: 'daily' } }],
    principios: { principios: [{ id: 'p1', enunciado: 'e', disparo: { tipo: 'horario', hora: hPrin } }] },
  });
  const claves = (s, hora, seen) => D.dueAlerts(s, { now: ms(DIA, hora), tz: TZ, seen }).map((a) => { seen[a.marca || a.key] = true; return a.key; });

  test('la hora nueva avisa una vez; sin cambios no repite', () => {
    const seen = {};
    const antes = st('10:00', '10:00', '10:00', '10:00');
    expect(claves(antes, '09:50', seen).length + claves(antes, '10:00', seen).length).toBe(5);   // meta (10 min y ahora), actividad, recurrente, principio
    expect(claves(antes, '10:04', seen)).toEqual([]);
    const despues = st('18:00', '10:30', '12:00', '11:00');
    expect(claves(despues, '10:20', seen)).toEqual([`act_t1_10m`]);
    expect(claves(despues, '10:50', seen)).toEqual([`act_w@${DIA}_10m`]);
    expect(claves(despues, '12:00', seen)).toEqual([`prin_${DIA}_p1`]);
    expect(claves(despues, '17:50', seen)).toEqual([`meta_g1_${DIA}_10m`]);
    expect(claves(despues, '18:00', seen)).toEqual([`meta_g1_${DIA}_due`]);
    expect(claves(despues, '18:04', seen)).toEqual([]);
  });

  test('cron: la hora nueva sale con un tag distinto (no reemplaza en silencio al aviso anterior)', async () => {
    const m = mundo(st('10:00', '05:00', '05:00'));
    const primero = await m.correr(ms(DIA, '09:50'));
    m.nube(st('18:00', '05:00', '05:00'));
    const segundo = await m.correr(ms(DIA, '17:50'));
    expect(primero).toHaveLength(2); expect(segundo).toHaveLength(2);
    expect(segundo[0]).not.toBe(primero[0]);
    expect(await m.correr(ms(DIA, '17:55'))).toEqual([]);
  });

  test('CRÍTICO: claves con el formato viejo en la nube: la primera corrida nueva no reenvía y luego la hora nueva avisa', async () => {
    const viejas = [`meta_g1_${DIA}_10m`, `meta_g1_${DIA}_due`, `act_t1_10m`, `act_w@${DIA}_10m`, `prin_${DIA}_p1`];
    const m = mundo(st('10:00', '10:00', '10:00', '10:00'), { notifiedReminders: Object.fromEntries(viejas.map((k) => [k, true])) });
    expect(await m.correr(ms(DIA, '10:00'))).toEqual([]);
    expect(await m.correr(ms(DIA, '10:05'))).toEqual([]);
    expect(await m.correr(ms(DIA, '10:15'))).toEqual([]);
    m.nube(st('18:00', '10:00', '10:00', '10:00'));
    expect(await m.correr(ms(DIA, '18:00'))).toHaveLength(4);   // meta "en 10 min" y "ahora", a los dos equipos
  });

  test('CRÍTICO: enviado antes del despliegue y movido a más tarde antes de la primera corrida nueva: avisa a la hora nueva', async () => {
    const m = mundo(st('18:00', '05:00', '05:00'), { notifiedReminders: { [`meta_g1_${DIA}_10m`]: true, [`meta_g1_${DIA}_due`]: true } });
    expect(await m.correr(ms(DIA, '10:20'))).toEqual([]);
    expect(await m.correr(ms(DIA, '17:50'))).toHaveLength(2);
  });

  test('cruce de año: la meta del 1/1 avisada el 31/12 no se repite y la hora nueva avisa', () => {
    const meta = (h) => estado({ goals: { '2027-01-01': [{ id: 'n', text: 'x', done: false, time: h }] } });
    const seen = {};
    const corre = (s, f, h) => D.dueAlerts(s, { now: ms(f, h), tz: TZ, seen }).map((a) => { seen[a.marca || a.key] = true; return a.key; });
    expect(corre(meta('00:05'), '2026-12-31', '23:55')).toEqual(['meta_n_2027-01-01_10m']);
    expect(corre(meta('00:05'), '2026-12-31', '23:59')).toEqual([]);
    expect(corre(meta('00:40'), '2027-01-01', '00:30')).toEqual(['meta_n_2027-01-01_10m']);
  });
});

test.describe('N2: tarea repetida sin abrir la app', () => {
  soloEscritorio();
  const regla = (extra) => Object.assign({ id: 'gr1', text: 'Tomar remedio', time: '08:00', oblig: true, byDays: [0, 1, 2, 3, 4, 5, 6], startDate: '2026-12-01', skips: [] }, extra);
  const st = (goals, extra) => estado({ goals: goals || {}, goalRepeats: [regla(extra)] });
  const claves = (s, fecha, hora) => D.dueAlerts(s, { now: ms(fecha, hora), tz: TZ, windowMs: 20 * 60000 }).map((a) => a.marca || a.key);
  const K = (f, suf) => `meta_rep:gr1:${f}_${f}@${f}T08:00${suf}`;

  test('avisa aunque la instancia no exista, varios días y cruzando el año; no modifica el estado', () => {
    const s = st(), antes = JSON.stringify(s);
    ['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01'].forEach((f) => {
      expect(claves(s, f, '07:50')).toEqual([K(f, '_10m')]);
      expect(claves(s, f, '08:00')).toContain(K(f, '_due'));
    });
    expect(JSON.stringify(s)).toBe(antes);
    expect(D.dueAlerts(st({}, { time: '00:05' }), { now: ms('2026-12-31', '23:55'), tz: TZ }).map((a) => a.key)).toEqual(['meta_rep:gr1:2027-01-01_2027-01-01_10m']);
  });

  test('no aparece en las tarjetas (sin sección): solo genera el aviso', () => {
    const items = D.collect(st(), { now: ms('2026-12-28', '12:00'), tz: TZ }).filter((i) => i.kind === 'meta');
    expect(items.length).toBeGreaterThan(0);
    expect(items.filter((i) => i.tab)).toEqual([]);
  });

  test('franja obligatoria sin hora: avisa al arrancar la franja; sin obligar, no', () => {
    expect(claves(st({}, { time: null, franja: 'm' }), '2026-12-28', '08:00')).toEqual(['meta_rep:gr1:2026-12-28_2026-12-28@2026-12-28T08:00_due']);
    expect(claves(st({}, { time: null, franja: 'm', oblig: false }), '2026-12-28', '08:00')).toEqual([]);
  });

  test('respeta salteos, días, comienzo, regla quitada, movidas y ya hechas', () => {
    const f = '2026-12-28';   // lunes
    const nada = (s) => expect(claves(s, f, '07:50')).toEqual([]);
    nada(st({}, { skips: [f] }));                       // borrada o pasada a otro día
    nada(st({}, { byDays: [2, 3] }));
    nada(st({}, { startDate: '2027-01-01' }));
    nada(estado({ goals: {}, goalRepeats: [] }));       // «dejar de repetir»
    nada(st({ [f]: [{ id: `rep:gr1:${f}`, repId: 'gr1', text: 'Tomar remedio', done: true, time: '08:00' }] }));
    nada(st({ [f]: [{ id: `rep:gr1:${f}`, text: 'Tomar remedio', done: true, time: '08:00' }] }));
    // Movida del lunes al martes: el origen queda salteado y la copia avisa una sola vez, junto con la del día.
    const movida = st({ '2026-12-29': [{ id: 'mv:rep:gr1:' + f, text: 'Tomar remedio', done: false, time: '08:00', oblig: true }] }, { skips: [f] });
    nada(movida);
    expect(claves(movida, '2026-12-29', '07:50').sort()).toEqual([K('2026-12-29', '_10m'), 'meta_mv:rep:gr1:2026-12-28_2026-12-29@2026-12-29T08:00_10m'].sort());
  });

  test('sin doble: con la instancia creada antes o después sale una sola vez', async () => {
    const f = '2026-12-28';
    const inst = { id: `rep:gr1:${f}`, repId: 'gr1', text: 'Tomar remedio', done: false, time: '08:00', oblig: true };
    expect(claves(st({ [f]: [inst] }), f, '07:50')).toEqual([K(f, '_10m')]);
    const m = mundo(st());
    expect(await m.correr(ms(f, '07:50'))).toHaveLength(2);
    m.nube(st({ [f]: [inst] }));   // la app la crea después
    expect(await m.correr(ms(f, '07:55'))).toEqual([]);
    expect(await m.correr(ms(f, '08:00'))).toHaveLength(2);
    m.nube(st());                  // y si otra vez no está en la nube, tampoco repite
    expect(await m.correr(ms(f, '08:05'))).toEqual([]);
  });

  test('CRÍTICO: instancia ya avisada con el formato viejo no se reenvía', async () => {
    const f = '2026-12-28';
    const m = mundo(st(), { notifiedReminders: { [`meta_rep:gr1:${f}_${f}_10m`]: true, [`meta_rep:gr1:${f}_${f}_due`]: true } });
    expect(await m.correr(ms(f, '08:00'))).toEqual([]);
  });
});

// recordatorios.js: el registro de «ya avisado» de la app, con el código real.
function appDe(equipo, nube) {
  const fs = require('fs'), vm = require('vm');
  const src = fs.readFileSync(path.join(ROOT, 'recordatorios.js'), 'utf8');
  const c = { localStorage: { getItem: () => null, setItem() {} }, _pushDeviceId: () => equipo };
  vm.createContext(c);
  vm.runInContext(src.slice(src.indexOf('const _AV_LS'), src.indexOf('function initNotifications')) + ';this.set=_notifiedSet;', c);
  c.avisosNubeSet(nube);
  return c.set;
}

test.describe('N3: el envío falla a un equipo y sale al otro', () => {
  soloEscritorio();
  const R = (dt) => estado({ reminders: { vida: [{ id: 'r1', title: 'Pagar', datetime: dt || '2026-12-31T23:55', priority: 'high' }] } });
  const K = 'r1@2026-12-31T23:55';
  const t = (min) => ms('2026-12-31', '23:55') + min * 60000;   // 5 min después ya es 2027
  const falla = (equipo, code) => (s) => (s.endpoint.includes('.' + equipo + '.') ? code : 0);

  for (const code of [503, 500, 429, 'red']) {
    test(`error pasajero (${code}): se reintenta solo a ese equipo, cruzando el año, y el otro no recibe repetido`, async () => {
      const m = mundo(R());
      m.fallo = falla('cel', code);
      expect(await m.correr(t(0))).toEqual(['pc ' + K]);
      expect(await m.correr(t(5))).toEqual([]);   // sigue caído
      expect(appDe('dcel', m.doc.notifiedReminders).has(K)).toBe(false);   // la app de ese equipo lo puede mostrar
      expect(appDe('dpc', m.doc.notifiedReminders).has(K)).toBe(true);
      m.fallo = () => 0;
      expect(await m.correr(t(10))).toEqual(['cel ' + K]);
      expect(await m.correr(t(15))).toEqual([]);
      expect(m.doc.notifiedReminders[K]).toBe(true);
      expect(appDe('dcel', m.doc.notifiedReminders).has(K)).toBe(true);
    });
  }

  test('tope: fuera de la ventana del aviso ya no se reintenta', async () => {
    const m = mundo(R());
    m.fallo = falla('cel', 503);
    await m.correr(t(0));
    m.fallo = () => 0;
    expect(await m.correr(t(25))).toEqual([]);
  });

  test('muchos avisos (por lotes): cada uno se reintenta una vez', async () => {
    const m = mundo(estado({ reminders: { vida: Array.from({ length: 7 }, (_, i) => ({ id: 'r' + i, title: 't', datetime: '2026-12-31T23:55' })) } }));
    m.fallo = falla('cel', 503);
    expect(await m.correr(t(0))).toHaveLength(7);
    m.fallo = () => 0;
    const segunda = await m.correr(t(5));
    expect(segunda).toHaveLength(7);
    expect(segunda.every((x) => x.startsWith('cel '))).toBe(true);
  });

  test('suscripción muerta (404/410) queda como antes: aviso marcado, entrada borrada y sin reintento', async () => {
    for (const code of [404, 410]) {
      const m = mundo(R());
      m.fallo = falla('cel', code);
      await m.correr(t(0));
      expect(m.doc.notifiedReminders[K]).toBe(true);
      expect(Object.keys(m.doc.pushSubscriptions)).toEqual(['dpc']);
      expect(m.doc.pushDead).toBeUndefined();
    }
  });

  test('en el reintento el equipo resulta muerto: se borra, no se declara caído todo y no queda pendiente', async () => {
    const m = mundo(R());
    m.fallo = falla('cel', 503);
    await m.correr(t(0));
    m.fallo = falla('cel', 410);
    expect(await m.correr(t(5))).toEqual([]);
    expect(m.doc.pushDead).toBeUndefined();
    expect(m.doc.notifiedReminders[K]).toBe(true);
    expect(Object.keys(m.doc.pushSubscriptions)).toEqual(['dpc']);
  });

  test('CRÍTICO: un «true» anotado por la versión anterior no se reintenta ni se reenvía', async () => {
    const m = mundo(R(), { notifiedReminders: { [K]: true } });
    expect(await m.correr(t(0))).toEqual([]);
    expect(appDe('dcel', m.doc.notifiedReminders).has(K)).toBe(true);
  });
});

test.describe('N5: las bajas del vigilante vencen a los 30 días, como en la app', () => {
  soloEscritorio();
  const { vigilar } = require(path.join(ROOT, 'vigia-nube.js'));
  const R = require(path.join(ROOT, 'red-bajas.js'));
  const DIAS = 864e5;
  const AHORA = ms('2027-01-05', '12:00');

  // Lo que falta con una baja anotada hace `edad` ms: ¿avisa?
  async function avisa(edad) {
    const docs = new Map(), avisos = [];
    const ref = (id) => ({ get: async () => ({ data: () => (docs.has(id) ? copia(docs.get(id)) : undefined) }), set: async (d) => { docs.set(id, copia(d)); } });
    const col = { doc: ref, where: (_c, _o, desde) => ({ where: (_c2, _o2, hasta) => ({ get: async () => ({ docs: [...docs.keys()]
      .filter((k) => k >= desde && k < hasta).map((k) => ({ id: k, data: () => copia(docs.get(k)) })) }) }) }) };
    const db = { collection: () => col, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d) }) };
    const tx = (i) => ({ id: 'mov' + i, desc: 'Inventado ' + i, date: '2026-12-31', amount: 100 });
    const corre = (lista, ver, now) => vigilar({ data: { state: JSON.stringify({ transactions: lista }), _wid: 'w' + ver, _savedAt: ver }, db, now, enviar: async (_t, b) => { avisos.push(b); return true; } });
    await corre([tx(1), tx(2)], 1, AHORA - 600000);
    docs.set('vigia_bajas_dpc', { b: { 'transactions|mov2': AHORA - edad } });
    await corre([tx(1)], 2, AHORA - 300000);
    await corre([tx(1)], 2, AHORA);
    return avisos.length === 1;
  }

  test('una baja vieja ya no explica; una vigente sí (también de antes de fin de año)', async () => {
    expect(await avisa(90 * DIAS)).toBe(true);
    expect(await avisa(R.DIAS_LIBRO * DIAS + 3600000)).toBe(true);
    expect(await avisa(R.DIAS_LIBRO * DIAS - 3600000)).toBe(false);
    expect(await avisa(6 * DIAS)).toBe(false);   // anotada el 30/12, faltante visto el 5/1
  });
});

test.describe('cruce de versiones: la app sin actualizar solo mira si la clave sin hora es verdadera', () => {
  soloEscritorio();
  const DIA = '2026-12-31';
  const st = (h) => estado({ goals: { [DIA]: [{ id: 'g1', text: 'Turno', done: false, time: h }] },
    principios: { principios: [{ id: 'p1', enunciado: 'e', disparo: { tipo: 'horario', hora: h } }] } });
  const K = [`meta_g1_${DIA}_due`, `prin_${DIA}_p1`];

  test('tras enviar, las claves sin hora quedan verdaderas; al cambiar la hora, tag propio y sin repetir al volver', async () => {
    const m = mundo(st('10:00'));
    const primero = await m.correr(ms(DIA, '10:00'));
    K.forEach((k) => { expect(!!m.doc.notifiedReminders[k]).toBe(true); expect(primero).toContain('pc ' + k); });
    m.nube(st('15:00'));
    const segundo = await m.correr(ms(DIA, '15:00'));
    expect(segundo).toContain(`pc meta_g1_${DIA}@${DIA}T15:00_due`);
    expect(segundo).toContain(`pc prin_${DIA}_p1@${DIA}T15:00`);
    K.forEach((k) => expect(!!m.doc.notifiedReminders[k]).toBe(true));
    expect(await m.correr(ms(DIA, '15:05'))).toEqual([]);
    m.nube(st('10:00'));
    expect(await m.correr(ms(DIA, '10:10'))).toEqual([]);
  });

  test('pendiente de un equipo: el reintento repite el tag del primer envío, también tras cambiar la hora', async () => {
    const m = mundo(st('10:00'));
    await m.correr(ms(DIA, '10:00'));
    m.nube(st('15:00'));
    m.fallo = (s) => (s.endpoint.includes('.cel.') ? 503 : 0);
    const bueno = await m.correr(ms(DIA, '15:00'));
    m.fallo = () => 0;
    const reintento = await m.correr(ms(DIA, '15:05'));
    expect(reintento.sort()).toEqual(bueno.map((x) => x.replace('pc ', 'cel ')).sort());
  });

  test('seen como objeto, Map o Set: la clave sin hora en texto solo cuenta para su marca', () => {
    const marca = `prin_${DIA}_p1@${DIA}T10:00`, k = `prin_${DIA}_p1`;
    const due = (h, seen) => D.dueAlerts(st(h), { now: ms(DIA, h), tz: TZ, seen }).filter((a) => a.key === k).length;
    for (const seen of [{ [k]: true }, new Map([[k, true]]), new Set([k])]) expect(due('15:00', seen)).toBe(0);
    for (const seen of [{ [k]: marca }, new Map([[k, marca]])]) { expect(due('10:00', seen)).toBe(0); expect(due('15:00', seen)).toBe(1); }
    expect(appDe('dpc', { [k]: marca }).has(k)).toBe(false);
  });
});
