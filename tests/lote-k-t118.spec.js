// T118 · La app abierta al pasar la medianoche: el sueño muestra el día nuevo y lo escrito queda en el día que se veía.
'use strict';
const { test, expect, waitForBoot } = require('./support/fixtures');

const D1 = '2026-12-31', D2 = '2027-01-01';
async function abierta(page) {
  await page.clock.install({ time: new Date(2026, 11, 31, 23, 59, 0) });
  await page.reload(); await waitForBoot(page);
  await page.evaluate(d => {
    S.sleepLog = { [d]: { bedtime: '23:00', waketime: '07:00', notes: 'nota de ayer' } };
    switchTab('salud', document.querySelector('.nav-btn[data-tab="salud"]'));
    const b = document.getElementById('sleepNotesBody'); if (!b.classList.contains('open')) toggleSleepNotes();
    renderSleepTracker();
  }, D1);
}
const medianoche = page => page.clock.fastForward('02:00');
const dia = (page, d) => page.evaluate(d => S.sleepLog[d] || {}, d);
const notas = page => page.locator('#sleepNotesText');

test('al cambiar el día, las notas y las horas muestran el día nuevo', async ({ cmPage: page }) => {
  await abierta(page);
  await expect(notas(page)).toHaveValue('nota de ayer');
  await medianoche(page);
  await expect(notas(page)).toHaveValue('');
  await expect(page.locator('#sleepBedtime')).toHaveValue('');
  await expect(page.locator('#sleepWaketime')).toHaveValue('');
});

test('lo que estaba a medio escribir queda en su día; lo que se escribe después, en el nuevo', async ({ cmPage: page }) => {
  await abierta(page);
  await notas(page).fill('nota de ayer, a medio');
  await medianoche(page);
  await expect(notas(page)).toHaveValue('');
  await notas(page).fill('hoy');
  await expect.poll(() => dia(page, D1)).toMatchObject({ notes: 'nota de ayer, a medio' });
  await expect.poll(() => dia(page, D2)).toMatchObject({ notes: 'hoy' });
});

test('escribir antes de que la pantalla cambie: va al día que se está viendo', async ({ cmPage: page }) => {
  await abierta(page);
  await page.clock.setSystemTime(new Date(2027, 0, 1, 0, 0, 30));   // cambió la fecha y todavía no corrió ningún repaso
  await notas(page).fill('nota de ayer y algo más');
  await page.locator('#sleepWaketime').fill('08:15');
  await expect.poll(() => dia(page, D1)).toMatchObject({ notes: 'nota de ayer y algo más', waketime: '08:15', bedtime: '23:00' });
  expect((await dia(page, D2)).notes).toBeUndefined();
});

test('volver a la app otro día repinta sin esperar', async ({ cmPage: page }) => {
  await abierta(page);
  await page.clock.setSystemTime(new Date(2027, 0, 1, 9, 0, 0));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(notas(page)).toHaveValue('');
});

for (const orden of ['compu-guarda-primero', 'celu-guarda-primero']) test(`dos equipos: la nota de hoy del celu no la pisa la ventana de ayer (${orden})`, async ({ cmPage: page }) => {
  await abierta(page);
  const base = await page.evaluate(() => JSON.parse(JSON.stringify({ sleepLog: S.sleepLog })));
  await page.clock.setSystemTime(new Date(2027, 0, 1, 8, 0, 0));
  await notas(page).fill('nota de ayer, corregida en la compu');   // la compu todavía muestra ayer
  const r = await page.evaluate(([base, orden, d2]) => {
    const c = o => JSON.parse(JSON.stringify(o)), compu = c({ sleepLog: S.sleepLog }), celu = c(base); celu.sleepLog[d2] = { notes: 'nota de hoy del celu' };
    const [l, n] = orden === 'compu-guarda-primero' ? [celu, compu] : [compu, celu];
    return _mergeStates(c(base), l, n).sleepLog;
  }, [base, orden, D2]);
  expect(r[D2].notes).toBe('nota de hoy del celu');
  expect(r[D1].notes).toBe('nota de ayer, corregida en la compu');
});
