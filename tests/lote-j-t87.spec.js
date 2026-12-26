// T87 · Ventana de hábito abierta mientras el otro equipo cambia el momento o el marcado automático, o lo borra.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

async function abrir(page) {
  await page.evaluate(() => {
    S.habitTrackers.vida = [{ id: 'h1', name: 'Leer', emoji: 'L', momento: 'manana', days: {} }];
    openEditHabitFor('vida', 'h1');
  });
  await avisos(page);
  await page.locator('#habitName').fill('Leer 20 min');
}
const guardar = (page) => page.locator('#modal-habit button', { hasText: 'Guardar' }).click();
const habitos = (page) => page.evaluate(() => S.habitTrackers.vida.map((h) => ({ name: h.name, momento: h.momento, auto: h.auto || null })));

test('corregir el nombre no deshace el momento ni el marcado automático del otro equipo', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => { Object.assign(o.habitTrackers.vida[0], { momento: 'noche', auto: { type: 'sleep', metric: 'bed_before', hora: '23:30' } }); });
  await guardar(page);
  expect(await habitos(page)).toEqual([{ name: 'Leer 20 min', momento: 'noche', auto: { type: 'sleep', metric: 'bed_before', hora: '23:30' } }]);
});

test('hábito borrado en el otro equipo: no revive, avisa y la ventana queda abierta', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => { o.habitTrackers.vida = []; });
  await guardar(page);
  expect(await habitos(page)).toEqual([]);
  expect(await dichos(page)).toContain('en el otro equipo');
  await expect(page.locator('#habitName')).toBeVisible();
  await expect(page.locator('#habitName')).toHaveValue('Leer 20 min');
});

test('con un solo equipo, guardar el nombre funciona igual', async ({ cmPage: page }) => {
  await abrir(page);
  await guardar(page);
  expect(await habitos(page)).toEqual([{ name: 'Leer 20 min', momento: 'manana', auto: null }]);
});
