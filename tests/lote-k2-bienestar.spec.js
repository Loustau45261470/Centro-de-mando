// Bienestar tocado con la pantalla todavía en el día anterior: va al día que se está viendo. Datos inventados.
'use strict';
const { test, expect, waitForBoot } = require('./support/fixtures');

test('tocar bienestar antes de que la pantalla cambie de día guarda en el día que se ve', async ({ cmPage: page }) => {
  await page.clock.install({ time: new Date(2026, 11, 31, 23, 59, 0) });
  await page.reload(); await waitForBoot(page);
  await page.evaluate(() => {
    S.sleepLog = { '2026-12-31': { wellness: { mood: 2 } } };
    switchTab('salud', document.querySelector('.nav-btn[data-tab="salud"]'));
    renderSleepTracker();
  });
  await page.clock.setSystemTime(new Date(2027, 0, 1, 0, 0, 30));   // cambió la fecha y todavía no corrió ningún repaso
  // Clic por DOM: con el reloj simulado la pantalla no termina de acomodarse y el clic con posición no llega nunca.
  await page.locator('#wellnessGrid button[onclick="setWellnessMetric(\'energy\',4)"]').evaluate(b => b.click());
  await expect.poll(() => page.evaluate(() => S.sleepLog['2026-12-31'].wellness)).toEqual({ mood: 2, energy: 4 });
  expect(await page.evaluate(() => S.sleepLog['2027-01-01'])).toBeUndefined();
});
