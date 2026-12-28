// T88 · Plan de carrera abierto mientras el otro equipo cambia un estado: el botón hace lo que muestra.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega } = require('./support/lote-j');

async function abrir(page, marcada) {
  const code = await page.evaluate(() => {
    Correlativas.open();
    return /setEstado\('([^']+)'/.exec(document.querySelector('.corr-btn').getAttribute('onclick'))[1];
  });
  await page.locator('#cr-tab-materias').click();   // la lista vive en la pestaña Materias
  if (marcada) await page.evaluate((c) => Correlativas.setEstado(c, 'regular'), code);
  const btn = page.locator(`.corr-btn[onclick*="setEstado('${code}','regular'"]`);
  await expect(btn).toHaveAttribute('aria-pressed', String(!!marcada));
  return { code, btn };
}
const regular = (page, code) => page.evaluate((c) => !!S.carrera.regular[c], code);

test('tocar «Regular» apagado no desmarca la que marcó el otro equipo', async ({ cmPage: page }) => {
  const { code, btn } = await abrir(page, false);
  await llega(page, (o, c) => { o.carrera.regular[c] = true; }, code);
  await btn.click();
  expect(await regular(page, code)).toBe(true);
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
});

test('tocar «Regular» prendido no vuelve a marcar la que desmarcó el otro equipo', async ({ cmPage: page }) => {
  const { code, btn } = await abrir(page, true);
  await llega(page, (o, c) => { delete o.carrera.regular[c]; }, code);
  await btn.click();
  expect(await regular(page, code)).toBe(false);
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
});

test('con un solo equipo el botón alterna como siempre', async ({ cmPage: page }) => {
  const { code, btn } = await abrir(page, false);
  await btn.click();
  expect(await regular(page, code)).toBe(true);
  await btn.click();
  expect(await regular(page, code)).toBe(false);
});
