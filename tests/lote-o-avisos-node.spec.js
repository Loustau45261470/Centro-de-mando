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
