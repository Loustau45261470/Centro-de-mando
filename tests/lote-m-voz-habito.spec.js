// Lote M (T130): «deshacé» de un hábito marcado por JARVIS revierte solo si la marca sigue como la dejó.
'use strict';
const { test, expect } = require('./support/fixtures');

const preparar = page => page.evaluate(() => {
  const h = _getHabits('salud')[0] || _getHabits('vida')[0];
  h.days = {}; saveState(); window.__h = h.id;
  return h.name;
});
const marca = page => page.evaluate(() => {
  const h = ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'].flatMap(s => _getHabits(s)).find(x => x.id === window.__h);
  return h.days[getActiveDate()] ?? null;
});
const poner = (page, v) => page.evaluate(v => {
  const h = ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'].flatMap(s => _getHabits(s)).find(x => x.id === window.__h);
  if (v === null) delete h.days[getActiveDate()]; else h.days[getActiveDate()] = v;
  saveState();
}, v);
const voz = (page, nombre, status) => page.evaluate(([n, s]) => JARVIS_BRAIN.execute('mark_habit', { search: n, status: s }), [nombre, status]);
const deshacer = page => page.evaluate(() => JARVIS_BRAIN.execute('undo_last', {}));

test('si la marca sigue como la dejó, la revierte', async ({ cmPage }) => {
  const n = await preparar(cmPage);
  await voz(cmPage, n, 'partial');
  expect(await marca(cmPage)).toBe('partial');
  await deshacer(cmPage);
  expect(await marca(cmPage)).toBeNull();
});

for (const despues of ['done', 'rest', null]) {
  test(`si después cambió a «${despues}», no toca nada y lo dice`, async ({ cmPage }) => {
    const n = await preparar(cmPage);
    await voz(cmPage, n, 'partial');
    await poner(cmPage, despues);
    const r = await deshacer(cmPage);
    expect(await marca(cmPage)).toBe(despues);
    expect(r.msg).toContain('changed');
  });
}

test('marcado desde el chat (siempre «hecho»): se revierte, salvo que haya cambiado', async ({ cmPage }) => {
  const n = await preparar(cmPage);
  await cmPage.evaluate(n => JARVIS_AGENT.exec('mark_habit', { name: n }), n);
  await poner(cmPage, 'partial');
  await deshacer(cmPage);
  expect(await marca(cmPage)).toBe('partial');
});
