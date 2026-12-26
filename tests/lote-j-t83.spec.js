// T83 · Conexiones abierta mientras el otro equipo borra una meta del mes: tildar y unir van a la meta que se ve (por id).
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

const ov = (page) => page.locator('#ov-conexiones');
const nodo = (page, t) => ov(page).locator('.ocx-nd-m', { hasText: t });
const metas = (page) => page.evaluate(() => S.monthlyGoals.vida['2026-07'].map((g) => [g.text, g.done, g.qobjId ?? null]));
async function abrir(page) {
  await page.clock.setFixedTime(new Date(2026, 6, 2, 12, 0));
  await page.evaluate(() => {
    S.annualGoals = { '2026': [] };
    S.quarterlyObjectives = { activePeriod: 't3-2026', periods: [{ id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: [{ id: 7, text: 'Ordenar las cuentas', category: 'Vida', done: false, link: null }] }] };
    S.monthlyGoals = { vida: { '2026-07': ['Correr', 'Leer', 'Ahorrar'].map((text, i) => ({ id: i + 1, text, done: false })) } };
    S.routineLog = {}; S.transactions = [];
    switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]'));
    Object.keys(_qobjActiveMonth).forEach((k) => delete _qobjActiveMonth[k]); renderQuarterlyObjectives();
  });
  await page.locator('#qobj-wrap-vida .ocx-tab').click();
  await expect(ov(page).locator('.ocx-nd-m')).toHaveCount(3);
  await avisos(page);
}

test('tildar «Leer» después de que el otro equipo borró «Correr» tilda «Leer»', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => { o.monthlyGoals.vida['2026-07'].shift(); });
  await nodo(page, 'Leer').locator('.ocx-cb').click();
  expect(await metas(page)).toEqual([['Leer', true, null], ['Ahorrar', false, null]]);
});

test('unir va a la meta que se ve', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => { o.monthlyGoals.vida['2026-07'].shift(); });
  await nodo(page, 'Leer').locator('.ocx-unir').click();
  await ov(page).locator('.ocx-pop [data-cx-pick]').first().click();
  expect(await metas(page)).toEqual([['Leer', false, 7], ['Ahorrar', false, null]]);
});

test('meta borrada en el otro equipo: avisa, no revive y la ventana se actualiza', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => { o.monthlyGoals.vida['2026-07'].splice(1, 1); });
  await nodo(page, 'Leer').locator('.ocx-cb').click();
  expect(await metas(page)).toEqual([['Correr', false, null], ['Ahorrar', false, null]]);
  expect(await dichos(page)).toContain('se borró en el otro equipo');
  await expect(ov(page).locator('.ocx-nd-m')).toHaveCount(2);
});
