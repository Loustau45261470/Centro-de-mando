// T89 · Sueño: cada equipo escribe solo la hora que tocó; la otra no se guarda vacía.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega } = require('./support/lote-j');

async function irASueno(page) {
  await page.evaluate(() => {
    S.sleepLog = {};
    switchTab('salud', document.querySelector('.nav-btn[data-tab="salud"]'));
    renderSleepTracker();
  });
}
const hoy = (page) => page.evaluate(() => S.sleepLog[getActiveDate()]);

test('llega «me acosté» con el campo de levantarse en foco: al guardar no se borra', async ({ cmPage: page }) => {
  await irASueno(page);
  await page.locator('#sleepWaketime').focus();
  await llega(page, (o) => { o.sleepLog[getActiveDate()] = { bedtime: '23:30' }; });
  await page.locator('#sleepWaketime').fill('07:00');
  await expect.poll(() => hoy(page)).toMatchObject({ bedtime: '23:30', waketime: '07:00', hours: 7.5 });
});

test('dos equipos sin verse: al combinar quedan las dos horas', async ({ cmPage: page }) => {
  await irASueno(page);
  await page.locator('#sleepBedtime').fill('23:30');
  const a = await page.evaluate(() => JSON.parse(JSON.stringify(S.sleepLog)));
  await irASueno(page);
  await page.locator('#sleepWaketime').fill('07:00');
  const r = await page.evaluate((a) => {
    const base = { sleepLog: {} };
    return _mergeStates(base, { sleepLog: S.sleepLog }, { sleepLog: a }).sleepLog[getActiveDate()];
  }, a);
  expect(r).toMatchObject({ bedtime: '23:30', waketime: '07:00' });
});

test('con un solo equipo: cargar las dos y borrar una funciona igual', async ({ cmPage: page }) => {
  await irASueno(page);
  await page.locator('#sleepBedtime').fill('23:30');
  await page.locator('#sleepWaketime').fill('07:00');
  await expect.poll(() => hoy(page)).toMatchObject({ bedtime: '23:30', waketime: '07:00', hours: 7.5 });
  await page.locator('#sleepBedtime').fill('');
  await expect.poll(() => hoy(page)).toMatchObject({ bedtime: '', waketime: '07:00' });
});
