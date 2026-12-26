// T54: deshacer por voz un objetivo trimestral cae en el trimestre donde se hizo, aunque el activo haya cambiado. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const preparar = (page) => page.evaluate(() => {
  localStorage.removeItem('jarvis_audit_v1');
  window.saveState = () => {};
  S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [
    { id: 't3-2026', label: 'T3 2026', objectives: [{ id: 11, text: 'objetivo del tercero', done: false }] },
    { id: 't4-2026', label: 'T4 2026', objectives: [{ id: 21, text: 'objetivo del cuarto', done: false }] },
  ] };
});
const voz = (page, accion, datos) => page.evaluate(([a, d]) => JARVIS_BRAIN.execute(a, d), [accion, datos || {}]);
const activar = (page, id) => page.evaluate((i) => { S.quarterlyObjectives.activePeriod = i; }, id);
const textos = (page) => page.evaluate(() => Object.fromEntries(S.quarterlyObjectives.periods.map((p) => [p.id, p.objectives.map((o) => o.text)])));

test('T54 «undo» de un borrado: vuelve a su trimestre, no al activo', async ({ cmPage }) => {
  await preparar(cmPage);
  await voz(cmPage, 'delete_quarterly', { search: 'objetivo del cuarto', confirm: true });
  expect((await textos(cmPage))['t4-2026']).toEqual([]);
  await activar(cmPage, 't3-2026');
  await voz(cmPage, 'undo_last');
  expect(await textos(cmPage)).toEqual({ 't3-2026': ['objetivo del tercero'], 't4-2026': ['objetivo del cuarto'] });
});

test('T54 «undo» de un alta: se quita del trimestre donde se agregó', async ({ cmPage }) => {
  await preparar(cmPage);
  await voz(cmPage, 'add_quarterly', { text: 'objetivo por voz' });
  expect((await textos(cmPage))['t4-2026']).toEqual(['objetivo del cuarto', 'objetivo por voz']);
  await activar(cmPage, 't3-2026');
  await voz(cmPage, 'undo_last');
  expect(await textos(cmPage)).toEqual({ 't3-2026': ['objetivo del tercero'], 't4-2026': ['objetivo del cuarto'] });
});

test('T54 un borrado anotado antes del arreglo (sin trimestre) sigue volviendo al activo', async ({ cmPage }) => {
  await preparar(cmPage);
  await voz(cmPage, 'delete_quarterly', { search: 'objetivo del cuarto', confirm: true });
  await cmPage.evaluate(() => {
    const l = JSON.parse(localStorage.getItem('jarvis_audit_v1'));
    l.forEach((e) => { if (e.inverse) delete e.inverse.periodId; });
    localStorage.setItem('jarvis_audit_v1', JSON.stringify(l));
  });
  await voz(cmPage, 'undo_last');
  expect((await textos(cmPage))['t4-2026']).toEqual(['objetivo del cuarto']);
});
