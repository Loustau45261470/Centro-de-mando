// Lentitud 21/12: las capas cerradas/invisibles (overlays con opacidad 0) llevaban backdrop-filter y la placa de video lo recalculaba
// en cada cuadro (JARVIS 21 cuadros/s → 51-58 sin eso). Cerradas: sin desenfoque. Abiertas: el desenfoque de siempre.
const { test, expect } = require('./support/fixtures');

const bf = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); return el ? getComputedStyle(el).backdropFilter : 'falta'; }, sel);

test('capas cerradas sin desenfoque; al abrir vuelve', async ({ cmPage: page, consoleErrors }) => {
  await page.evaluate(() => document.getElementById('cm-test-sin-blur')?.remove());   // el arnés apaga todos los blur: acá se miden de verdad
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.waitForTimeout(600);
  const cerradas = await page.evaluate(() => [...document.querySelectorAll('.cm-overlay:not(.show), .cm-overlay:not(.show) *, #notas-overlay:not(.show)')]
    .filter(el => getComputedStyle(el).backdropFilter !== 'none').map(el => el.id || el.className).slice(0, 5));
  expect(cerradas, 'ninguna capa cerrada con desenfoque').toEqual([]);
  expect(await bf(page, '#notas-overlay')).toBe('none');

  await page.evaluate(() => document.getElementById('notas-overlay').classList.add('show'));
  expect(await bf(page, '#notas-overlay')).toBe('blur(22px)');
  await page.evaluate(() => document.getElementById('notas-overlay').classList.remove('show'));

  // la barra de arriba conserva su vidrio; el menú (fondo al 90-97 %) va sin desenfoque: no se notaba y costaba ~23 % de la placa
  expect(await bf(page, '#nav')).toBe('none');
  expect(await bf(page, '#ticker')).toBe('blur(16px)');
  // las 6 fichas de JARVIS (fondo al 72-84 %) tampoco: el desenfoque no se veía y costaba ~25 % de la placa
  expect(await bf(page, '.jstat')).toBe('none');
  expect(consoleErrors).toEqual([]);
});
