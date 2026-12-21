// Lentitud 21/12: las capas cerradas/invisibles (overlays con opacidad 0) llevaban backdrop-filter y la placa de video lo recalculaba
// en cada cuadro (JARVIS 21 cuadros/s → 51-58 sin eso). Cerradas: sin desenfoque. Abiertas: tapan la app (oculta) sin desenfoque.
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

  // Abierta (21/12): la app de atrás se oculta cuando la ventana terminó de entrar y la ventana va sin desenfoque (fondo opaco al 92 %;
  // rehacer el desenfoque de pantalla completa en cada cuadro dejaba Conexiones a ~15 cuadros/s). Al cerrar, la app vuelve enseguida.
  const vis = sel => page.evaluate(s => getComputedStyle(document.querySelector(s)).visibility, sel);
  expect(await vis('#app')).toBe('visible');
  await page.evaluate(() => document.getElementById('notas-overlay').classList.add('show'));
  expect(await bf(page, '#notas-overlay')).toBe('none');
  await expect.poll(() => vis('#app')).toBe('hidden');
  expect(await vis('#ticker')).toBe('hidden');
  await page.evaluate(() => document.getElementById('notas-overlay').classList.remove('show'));
  await expect.poll(() => vis('#app')).toBe('visible');
  expect(await vis('#ticker')).toBe('visible');

  // la barra de arriba conserva su vidrio; el menú (fondo al 90-97 %) va sin desenfoque: no se notaba y costaba ~23 % de la placa
  expect(await bf(page, '#nav')).toBe('none');
  expect(await bf(page, '#ticker')).toBe('blur(16px)');
  // las 6 fichas de JARVIS (fondo al 72-84 %) tampoco: el desenfoque no se veía y costaba ~25 % de la placa
  expect(await bf(page, '.jstat')).toBe('none');
  expect(consoleErrors).toEqual([]);
});
