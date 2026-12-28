// Plan de carrera: una materia sin cursar que cumple las correlativas para cursar figura en «Podés cursar» (antes «Rendir libre»
// se evaluaba primero y la tapaba: «Podés cursar» quedaba en 0). Si además se puede rendir libre, figura en los dos.
// Datos inventados; códigos reales del plan (correlativas.js).
'use strict';
const { test, expect } = require('./support/fixtures');

async function abrir(page, aprobadas, regulares = []) {
  await page.evaluate(({ aprobadas, regulares }) => {
    // Estado por código: Correlativas.setEstado escribe S.lawProgress (aprobada) y S.carrera.regular.
    for (const c of aprobadas) Correlativas.setEstado(c, 'aprobada');
    for (const c of regulares) Correlativas.setEstado(c, 'regular');
    Correlativas.open();
  }, { aprobadas, regulares });
  // La lista vive en la pestaña Materias y va plegada por año: se abren todos a mano.
  await page.locator('#cr-tab-materias').click();
  const cerrados = page.locator('#corr-list details.corr-year-group:not([open]) > summary');
  while (await cerrados.count()) await cerrados.first().click();
}
const contador = (page, label) => page.locator('#corr-counters .corr-ctr', { hasText: label }).locator('b');
const card = (page, nombre) => page.locator('#corr-list .corr-card', { hasText: nombre }).first();

test('materias sin correlativas: se pueden cursar y rendir libre (no solo «libre»)', async ({ cmPage, consoleErrors }) => {
  await abrir(cmPage, []);
  const st = await cmPage.evaluate(() => ({ s: Correlativas.computeStatus({ code: '5-100', reqCursar: [], reqRendir: [] }), l: Correlativas.puedeLibre({ code: '5-100', reqRendir: [] }) }));
  expect(st).toEqual({ s: 'cursar', l: true });
  const cursar = Number(await contador(cmPage, 'Podés cursar').textContent());
  const libre = Number(await contador(cmPage, 'Rendir libre').textContent());
  expect(cursar).toBeGreaterThan(0);
  expect(libre).toBeGreaterThanOrEqual(cursar);   // todo lo que se puede cursar sin correlativas aprobadas también se rinde libre
  const c = card(cmPage, 'Introducción a la filosofía');
  await expect(c.locator('.corr-badge')).toHaveText(['📘 Podés cursar', '🆓 Rendir libre']);
  expect(consoleErrors).toEqual([]);
});

test('filtros: «Puedo cursar» y «Rendir libre» comparten las materias que cumplen las dos', async ({ cmPage }) => {
  await abrir(cmPage, ['5-100']);   // aprobada Introducción a la filosofía → Lógica (pide 5-100 regularizada/aprobada) se puede cursar y rendir libre
  await cmPage.evaluate(() => Correlativas.setFiltroEstado('cursar'));
  await expect(card(cmPage, 'Lógica y argumentación')).toBeVisible();
  await cmPage.evaluate(() => Correlativas.setFiltroEstado('libre'));
  await expect(card(cmPage, 'Lógica y argumentación')).toBeVisible();
  await cmPage.evaluate(() => Correlativas.setFiltroEstado('todas'));
});

test('regularizada (no aprobada) la correlativa: se puede cursar pero NO rendir libre', async ({ cmPage }) => {
  await abrir(cmPage, [], ['5-100']);
  const r = await cmPage.evaluate(() => {
    const s = { code: '60-4300', reqCursar: [['Regularizada', '5-100']], reqRendir: ['5-100'] };
    return { s: Correlativas.computeStatus(s), l: Correlativas.puedeLibre(s) };
  });
  expect(r).toEqual({ s: 'cursar', l: false });
  await expect(card(cmPage, 'Lógica y argumentación').locator('.corr-badge')).toHaveText(['📘 Podés cursar']);
});
