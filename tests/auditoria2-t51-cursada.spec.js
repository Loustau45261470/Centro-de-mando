// T51: la cursada con hora (TP, clase, foro) también avisa con anticipación. deadlines.js puro, hora de Argentina, datos inventados.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const D = require(path.join(__dirname, '..', 'deadlines.js'));

const TZ = '-03:00';
const ms = (fecha, hora) => Date.parse(fecha + 'T' + hora + ':00' + TZ);
const estado = (tipo, hora) => ({ foco: { config: { horas: [] } }, cursada: [{ id: 'c1', tipo, materia: 'Beta', fecha: '2026-12-31', hora, done: false }] });
const avisos = (s) => D.collect(s, { now: ms('2026-11-20', '10:00'), tz: TZ }).find((i) => i.kind === 'cursada').alerts;
const claves = (s) => avisos(s).map((a) => a.key.replace('curs_c1@', ''));
const due = (s, fecha, hora, seen) => D.dueAlerts(s, { now: ms(fecha, hora), tz: TZ, seen }).map((a) => a.key.replace('curs_c1@', ''));

test('T51 TP con hora: 30, 15 y 7 días antes, además de los 10 min y la hora', () => {
  expect(claves(estado('tp', '18:00'))).toEqual(['2026-12-31T18:00_d30', '2026-12-31T18:00_d15', '2026-12-31T18:00_d7', '2026-12-31T18:00_10m', '2026-12-31T18:00_due']);
  const d7 = avisos(estado('tp', '18:00')).find((a) => a.key.endsWith('_d7'));
  expect([d7.at, d7.lead, d7.title]).toEqual([ms('2026-12-24', '09:00'), true, '📝 En 7 días: Beta (18:00)']);
});

test('T51 clase y foro con hora: el día anterior, además de los 10 min y la hora', () => {
  for (const tipo of ['clase', 'foro']) {
    expect(claves(estado(tipo, '18:00'))).toEqual(['2026-12-31T18:00_d1', '2026-12-31T18:00_10m', '2026-12-31T18:00_due']);
  }
});

test('T51 sale una sola vez, los que ya pasaron no se disparan de golpe y lo enviado no se repite', () => {
  const s = estado('tp', '18:00');
  expect(due(s, '2026-12-24', '09:05', {})).toEqual(['2026-12-31T18:00_d7']);
  expect(due(s, '2026-12-24', '09:05', { 'curs_c1@2026-12-31T18:00_d7': true })).toEqual([]);
  expect(due(s, '2026-12-28', '12:00', {})).toEqual([]);                        // 30, 15 y 7 días ya pasaron
  expect(due(s, '2026-12-31', '17:51', {})).toEqual(['2026-12-31T18:00_10m']);
});

test('T51 sin hora y los otros tipos con hora: igual que antes', () => {
  expect(claves(estado('tp', ''))).toEqual(['2026-12-31T23:59_d30', '2026-12-31T23:59_d15', '2026-12-31T23:59_d7', '2026-12-31T23:59_due']);
  const otros = D.collect({ foco: { config: { horas: [] } }, goals: { '2026-12-31': [{ id: 'g1', text: 'x', time: '18:00' }] },
    reminders: { vida: [{ id: 'r1', title: 'x', datetime: '2026-12-31T18:00' }] } }, { now: ms('2026-12-30', '10:00'), tz: TZ });
  expect(otros.flatMap((i) => i.alerts.map((a) => a.key)).sort()).toEqual(['meta_g1_2026-12-31_10m', 'meta_g1_2026-12-31_due', 'r1@2026-12-31T18:00', 'r1@2026-12-31T18:00_1d']);
});
