// Auditoría 3: sesión de gimnasio abierta en un equipo mientras el otro carga series. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));

async function sesion(page, desde) {
  await page.click(`.nav-btn[data-tab="${desde}"]`);
  await page.evaluate(() => {
    S.exerciseLibrary = [
      { id: 'l1', name: 'Press inventado', equipment: 'Barra', muscle: 'Pecho', defaultRestSecs: 90, defaultSets: 2 },
      { id: 'l2', name: 'Remo inventado', equipment: 'Barra', muscle: 'Espalda', defaultRestSecs: 90, defaultSets: 2 },
    ];
    S.routines = [{ id: 'r1', name: 'Rutina A', icon: 'A', exercises: [{ id: 'e1', libId: 'l1', restSecs: 90, sets: 2 }] }];
    S.activeRtnSession = { routineId: 'r1', startedAt: 1000, exOrder: ['e1'], exMeta: { e1: { libId: 'l1', restSecs: 90 } },
      exSets: { e1: [{ weight: 40, reps: 10, done: false }, { weight: '', reps: '' }] } };
    _entAbrir('plan');
  });
  await expect(page.locator('#rtn-sets-e1 .ses-row')).toHaveCount(2);
}
const delCelular = (o) => { o.activeRtnSession.exSets.e1[1] = { weight: 80, reps: 8, done: true }; };
const series = (page) => page.evaluate(() => S.activeRtnSession.exSets.e1.map((s) => `${s.weight || 0}x${s.reps || 0}${s.done ? ' hecha' : ''}`));

test('con el cursor en un kilo: lo cargado en el otro equipo no se borra al salir del campo', async ({ cmPage: page }) => {
  await sesion(page, 'salud');
  await page.locator('#rtn-sets-e1 input[data-f=w]').first().focus();
  await llega(page, delCelular);
  expect((await series(page))[1]).toBe('80x8 hecha');   // llegó bien
  await page.locator('#rtn-sets-e1 input[data-f=w]').first().blur();   // sin escribir nada
  expect((await series(page))[1]).toBe('80x8 hecha');
});

test('sesión abierta desde Vida: «+ Serie» no borra lo cargado en el otro equipo', async ({ cmPage: page }) => {
  await sesion(page, 'vida');
  await llega(page, delCelular);
  await page.locator('#ses-ex-e1 .ses-addset').click();
  expect((await series(page))[1]).toBe('80x8 hecha');
});

test('sesión abierta desde Vida: reemplazar el ejercicio (lista de ejercicios) no borra las series del otro equipo', async ({ cmPage: page }) => {
  await sesion(page, 'vida');
  await llega(page, delCelular);
  await page.evaluate(() => swapSessionEx('e1'));
  await page.locator('#modal-ex-picker .lib-ex-row', { hasText: 'Remo inventado' }).click();
  expect((await series(page))[1]).toBe('80x8 hecha');   // el original queda para el historial
});

test('sesión abierta desde Vida: una serie AGREGADA en el otro equipo no desaparece', async ({ cmPage: page }) => {
  await sesion(page, 'vida');
  await llega(page, (o) => { o.activeRtnSession.exSets.e1.push({ weight: 90, reps: 5, done: true }); });
  await page.locator('#rtn-sets-e1 input[data-f=w]').first().focus();
  await page.locator('#rtn-sets-e1 input[data-f=w]').first().blur();
  expect(await series(page)).toHaveLength(3);
});

// Control: en Salud sin cursor en ningún campo la pantalla se redibuja y «+ Serie» respeta lo del otro equipo (la prueba está bien armada).
test('control: en Salud y sin campo en edición, «+ Serie» respeta lo del otro equipo', async ({ cmPage: page }) => {
  await sesion(page, 'salud');
  await llega(page, delCelular);
  await page.locator('#ses-ex-e1 .ses-addset').click();
  expect((await series(page))[1]).toBe('80x8 hecha');
});
