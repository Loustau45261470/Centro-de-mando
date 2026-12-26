// T45: en WebKit (iPhone) tocar un botón no saca el foco del campo; posponer un aviso redibuja Foco y perdía lo escrito.
// Con la ventana de Principios abierta la campanita queda oculta, así que la acción se llama directo (como sync-libros.spec.js):
// en WebKit es lo mismo que un toque que no mueve el foco.
'use strict';
const { test, expect } = require('./support/fixtures');

test.use({ browserName: 'webkit' });
test.skip(!require('fs').existsSync(require('@playwright/test').webkit.executablePath()), 'WebKit no está instalado (en GitHub solo va Chromium): se corre en la compu');

async function preparar(page) {
  await page.evaluate(() => {
    S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00'] } };
    S.registros = [];
    _prData().principios = [{ id: 'p1', tipo: 'principio', enunciado: 'Dormir temprano', porque: '', seccion: 'Vida', haz: '', noHagas: '', fuente: '', habitosIds: [], disparo: { tipo: 'diario' } }];
    Principios.abrir('foco');
  });
  await expect(page.locator('#fo-horas input.fo-hora').first()).toBeVisible();
}
// El arnés contesta fonts.googleapis.com con JSON; WebKit lo anota como error de consola (no es de la app).
const propios = (errs) => errs.filter((e) => !e.includes('fonts.googleapis.com'));
const pantalla = (page) => page.locator('#principios-root input[placeholder="horas"]').first();

test.describe('lote E · posponer no pierde lo escrito en Foco (WebKit)', () => {
  test('horas de pantalla a medio escribir: se guardan y el cursor sigue ahí', async ({ cmPage: page, browserName, consoleErrors }) => {
    expect(browserName).toBe('webkit');
    await preparar(page);
    await pantalla(page).click();
    await page.keyboard.type('12');
    await page.evaluate(() => Principios.posponerMin('p1', 60));
    await expect(pantalla(page)).toHaveValue('12');
    await expect(pantalla(page)).toBeFocused();
    await expect.poll(() => page.evaluate(() => Object.values(S.foco.pantalla))).toEqual([12]);
    await page.keyboard.type('3');   // se puede seguir escribiendo
    await expect(pantalla(page)).toHaveValue('123');
    expect(propios(consoleErrors)).toEqual([]);
  });

  test('hora de un chequeo a medio cambiar («Mañana»)', async ({ cmPage: page, consoleErrors }) => {
    await preparar(page);
    const campo = page.locator('#fo-horas input.fo-hora').first();
    await campo.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('12:15');
    await expect(campo).toHaveValue('12:15');
    await page.evaluate(() => Principios.posponer('p1'));
    await expect(campo).toHaveValue('12:15');
    await expect.poll(() => page.evaluate(() => S.foco.config.horas)).toEqual(['12:15']);
    expect(propios(consoleErrors)).toEqual([]);
  });
});
