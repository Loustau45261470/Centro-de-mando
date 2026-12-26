// T77: un número inválido en «Tiempo de pantalla» no hace perder el toque que se estaba dando en otro botón. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

const preparar = async (page) => {
  await page.evaluate(() => {
    S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00', '15:00'] } };
    S.registros = [];
    Principios.abrir('foco');
  });
  await expect(page.locator('#fo-horas input.fo-hora')).toHaveCount(3);
};
const pantalla = (page) => page.locator('#principios-root input[placeholder="horas"]').first();
const horas = (page) => page.evaluate(() => S.foco.config.horas);
const guardadas = (page) => page.evaluate(() => Object.values(S.foco.pantalla));
const quitar = (page) => page.locator('#fo-horas button', { hasText: 'Quitar' }).nth(1).click();

test('T77 con un número inválido a medio escribir, «Quitar» responde al primer toque', async ({ cmPage: page }) => {
  await preparar(page);
  await pantalla(page).click();
  await page.keyboard.type('abc');
  await quitar(page);
  await expect.poll(() => horas(page)).toEqual(['11:00']);
  await expect(pantalla(page)).toHaveValue('');
  expect(await guardadas(page)).toEqual([]);
});

test('T77 lo que ya estaba cargado vuelve al campo, sin borrarse', async ({ cmPage: page }) => {
  await preparar(page);
  await pantalla(page).fill('12');
  await pantalla(page).blur();
  await expect.poll(() => guardadas(page)).toEqual([12]);
  await pantalla(page).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('mucho');
  await quitar(page);
  await expect.poll(() => horas(page)).toEqual(['11:00']);
  await expect(pantalla(page)).toHaveValue('12');
  expect(await guardadas(page)).toEqual([12]);
});
