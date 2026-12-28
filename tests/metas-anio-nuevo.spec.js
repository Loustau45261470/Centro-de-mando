// En enero la pantalla de Objetivos sigue en el último trimestre mirado (2026): se dice y se ofrece ir al año de hoy, para que una meta nueva no quede
// en el año viejo. Con las ventanas reales. Datos inventados.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');

async function enero(page, hoy) {
  await page.clock.setFixedTime(new Date(...hoy));
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(() => {
    S.annualGoals = { 2026: [{ id: 'a1', text: 'Meta vieja', area: 'vida', why: '', link: null, done: false, milestones: [] }] };
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'Q4 2026', flat: false, note: null, objectives: [] }] };
    saveState(); renderQuarterlyObjectives(); selectMonthView('vida', 'anio');
  });
  return page.locator('#qobj-wrap-vida');
}

test('el 1 de enero: avisa que se mira 2026, lleva a 2027 y la meta nueva queda en 2027', async ({ cmPage: page }) => {
  const w = await enero(page, [2027, 0, 1, 12]);
  await expect(w.locator('.ma-otro')).toHaveText('Estás viendo 2026');
  await expect(w.locator('.ma-add')).toHaveText('＋ Meta del año 2026');
  if (process.env.CAP) await w.screenshot({ path: path.join(process.env.CAP, 'antes-' + page.viewportSize().width + '.png') });
  await w.locator('.ma-ir').click();
  await expect(w.locator('.ma-vacio')).toContainText('2027');
  await expect(w.locator('.ma-ir')).toHaveCount(0);
  await w.locator('.ma-add').click();
  await expect(page.locator('#agoal-title')).toContainText('2027');
  await page.fill('#agoal-text', 'Meta nueva');
  await page.evaluate(() => { _agoalMeds = []; saveAnnualGoal(); });
  expect(await page.evaluate(() => ({ v: getAnnualGoals('2026').map(g => g.text), n: getAnnualGoals('2027').map(g => g.text), per: S.quarterlyObjectives.activePeriod, ids: S.quarterlyObjectives.periods.map(p => p.id) })))
    .toEqual({ v: ['Meta vieja'], n: ['Meta nueva'], per: 't1-2027', ids: ['t4-2026', 't1-2027'] });
  await page.evaluate(() => { navQPeriod(-1); irAlTrimestreDeHoy(); });   // ir de nuevo no repite el trimestre
  expect(await page.evaluate(() => S.quarterlyObjectives.periods.map(p => p.id))).toEqual(['t4-2026', 't1-2027']);
});

test('en diciembre no cambia nada', async ({ cmPage: page }) => {
  const w = await enero(page, [2026, 11, 31, 12]);
  await expect(w.locator('.ma-add')).toHaveText('＋ Meta del año');
  await expect(w.locator('.ma-ir, .ma-otro')).toHaveCount(0);
});
