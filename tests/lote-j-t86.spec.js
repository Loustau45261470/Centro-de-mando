// T86 · Ventana de actividad del planificador abierta mientras el otro equipo la mueve o la borra.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

async function suelta(page) {
  const d = await page.evaluate(() => {
    const d = getActiveDate();
    S.dayPlan = { [d]: { tasks: [{ id: 't1', text: 'Estudiar', area: 'vida', priority: 2, time: '10:00', duration: 60, habit: null, done: false }] } };
    S.planRecurring = [];
    openPlanModal(d, 't1');
    return d;
  });
  await avisos(page);
  return d;
}
async function serie(page) {
  await page.evaluate(() => {
    S.dayPlan = {};
    S.planRecurring = [{ id: 'r1', text: 'Gym', area: 'salud', priority: 2, time: '08:00', duration: 60, habit: null, startDate: '2026-01-01', repeat: { freq: 'daily', byDays: [] }, exceptions: {} }];
    openPlanModal(getActiveDate(), 'r1@' + getActiveDate());
  });
  await avisos(page);
}
const guardar = (page) => page.locator('#modal-plan-activity button', { hasText: 'Guardar' }).click();

test('corregir el texto no vuelve a la hora vieja', async ({ cmPage: page }) => {
  const d = await suelta(page);
  await page.locator('#planText').fill('Estudiar Civil');
  await llega(page, (o) => { o.dayPlan[getActiveDate()].tasks[0].time = '16:00'; });
  await guardar(page);
  expect(await page.evaluate((d) => S.dayPlan[d].tasks.map((t) => [t.text, t.time]), d)).toEqual([['Estudiar Civil', '16:00']]);
});

test('actividad borrada en el otro equipo: avisa y la ventana queda con lo escrito', async ({ cmPage: page }) => {
  const d = await suelta(page);
  await page.locator('#planText').fill('Estudiar Civil capítulo 3');
  await llega(page, (o) => { o.dayPlan[getActiveDate()].tasks = []; });
  await guardar(page);
  expect(await page.evaluate((d) => S.dayPlan[d].tasks.length, d)).toBe(0);
  expect(await dichos(page)).toContain('se borró en el otro equipo');
  await expect(page.locator('#planText')).toBeVisible();
  await expect(page.locator('#planText')).toHaveValue('Estudiar Civil capítulo 3');
});

test('serie: cambiar el texto de toda la serie no deshace la hora nueva', async ({ cmPage: page }) => {
  await serie(page);
  await page.locator('#planText').fill('Gym pesas');
  await llega(page, (o) => { o.planRecurring[0].time = '19:00'; });
  await guardar(page);
  await page.locator('#modal-recur-scope button[onclick*="all"], #modal-recur-scope button[onclick*="series"]').first().click();
  expect(await page.evaluate(() => S.planRecurring.map((r) => [r.text, r.time]))).toEqual([['Gym pesas', '19:00']]);
});

test('serie borrada en el otro equipo: avisa y la ventana queda abierta', async ({ cmPage: page }) => {
  await serie(page);
  await page.locator('#planText').fill('Gym pesas');
  await llega(page, (o) => { o.planRecurring = []; });
  await guardar(page);
  expect(await dichos(page)).toContain('se borró en el otro equipo');
  await expect(page.locator('#planText')).toBeVisible();
  await expect(page.locator('#planText')).toHaveValue('Gym pesas');
});

test('con un solo equipo, cambiar texto y hora funciona igual', async ({ cmPage: page }) => {
  const d = await suelta(page);
  await page.locator('#planText').fill('Estudiar Penal');
  await page.locator('#planStart').fill('11:00');
  await guardar(page);
  expect(await page.evaluate((d) => S.dayPlan[d].tasks.map((t) => [t.text, t.time, t.duration]), d)).toEqual([['Estudiar Penal', '11:00', 60]]);
});
