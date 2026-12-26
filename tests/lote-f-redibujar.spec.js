// T56: en WebKit (iPhone) tocar un botón no saca el foco del campo; cambiar de pestaña, «Anotar ahora» o «Quitar» redibujaban y perdían lo escrito.
'use strict';
const { test, expect } = require('./support/fixtures');

test.use({ browserName: 'webkit' });
test.skip(!require('fs').existsSync(require('@playwright/test').webkit.executablePath()), 'WebKit no está instalado (en GitHub solo va Chromium): se corre en la compu');

async function preparar(page) {
  await page.evaluate(() => {
    S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00', '15:00'] } };
    S.registros = [];
    Principios.abrir('foco');
  });
  await expect(page.locator('#fo-horas input.fo-hora')).toHaveCount(3);   // dos horas y «agregar»
}
const pantalla = (page) => page.locator('#principios-root input[placeholder="horas"]').first();
const guardadas = (page) => page.evaluate(() => Object.values(S.foco.pantalla));
const horas = (page) => page.evaluate(() => S.foco.config.horas);
const pestana = (page, n) => page.locator('#principios-root .pr-sub', { hasText: n }).click();
const boton = (page, n) => page.locator('#principios-root button', { hasText: n }).first();
async function escribirPantalla(page, v) { await pantalla(page).click(); await page.keyboard.type(v); }

test.describe('lote F · T56: redibujar Principios no pierde lo escrito (WebKit)', () => {
  test('la hora por agregar sobrevive a «Anotar ahora», categoría, «Cancelar», «Quitar» y cambiar de pestaña', async ({ cmPage: page }) => {
    await preparar(page);
    const nueva = page.locator('#fo-nueva');
    await nueva.fill('08:30');
    await boton(page, 'Anotar ahora').click();
    await expect(nueva).toHaveValue('08:30');
    await page.locator('#principios-root .fo-cat').first().click();
    await expect(nueva).toHaveValue('08:30');
    await boton(page, 'Cancelar').click();
    await expect(nueva).toHaveValue('08:30');
    await page.locator('#fo-horas button', { hasText: 'Quitar' }).nth(1).click();
    await expect.poll(() => horas(page)).toEqual(['11:00']);
    await expect(nueva).toHaveValue('08:30');
    await pestana(page, 'Categorías');
    await expect(nueva).toHaveCount(0);
    await pestana(page, 'Foco');
    await expect(nueva).toHaveValue('08:30');
    await boton(page, 'Agregar hora').click();   // agregada: el campo queda vacío
    await expect.poll(() => horas(page)).toEqual(['08:30', '11:00']);
    await expect(nueva).toHaveValue('');
  });

  // En este WebKit tocar un botón SÍ saca el foco del campo, así que el change llega antes del redibujo: pasaba también antes del arreglo.
  test('horas de pantalla a medio escribir: con un toque real se guardan', async ({ cmPage: page }) => {
    await preparar(page);
    await escribirPantalla(page, '12');
    await pestana(page, 'Categorías');
    await expect.poll(() => guardadas(page)).toEqual([12]);
    await pestana(page, 'Foco');
    await expect(pantalla(page)).toHaveValue('12');
    await escribirPantalla(page, '3');
    await boton(page, 'Anotar ahora').click();
    await expect.poll(() => guardadas(page)).toHaveLength(1);
    await expect(pantalla(page)).toHaveValue(/3/);
  });
});
