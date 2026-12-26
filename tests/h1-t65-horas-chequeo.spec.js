// T65: con la hora de un chequeo a medio cambiar, tocar «Quitar» o «Agregar hora» no pierde el toque.
// En el iPhone el campo avisa el cambio recién al salir, o sea en medio del toque: acá se simula despachando el `change` en el blur.
'use strict';
const { test, expect } = require('./support/fixtures');

const preparar = async (page) => {
  await page.evaluate(() => {
    S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00', '15:00'] } };
    S.registros = [];
    Principios.abrir('foco');
  });
  await expect(page.locator('#fo-horas input.fo-hora')).toHaveCount(3);   // dos horas y «agregar»
};
const horas = (page) => page.evaluate(() => S.foco.config.horas);
const fila = (page, i) => page.locator('#fo-horas input.fo-hora').nth(i);
const aMedias = (page, i, v) => fila(page, i).evaluate((el, v) => {
  el.focus(); el.value = v;
  el.addEventListener('blur', () => el.dispatchEvent(new Event('change')), { once: true, capture: true });   // antes que el blur de la app, como en el navegador
}, v);

test('T65 «Quitar» de otra fila funciona con una hora a medio cambiar', async ({ cmPage: page }) => {
  await preparar(page);
  await aMedias(page, 0, '09:45');
  await page.locator('#fo-horas button', { hasText: 'Quitar' }).nth(1).click();
  await expect.poll(() => horas(page)).toEqual(['09:45']);
});

test('T65 «Agregar hora» funciona con una hora a medio cambiar', async ({ cmPage: page }) => {
  await preparar(page);
  await page.locator('#fo-nueva').fill('08:30');
  await aMedias(page, 0, '09:45');
  await page.locator('#fo-horas button', { hasText: 'Agregar hora' }).click();
  await expect.poll(() => horas(page)).toEqual(['08:30', '09:45', '15:00']);
});

test('T65 «Quitar» de la misma fila quita esa hora aunque el cambio la haya reordenado', async ({ cmPage: page }) => {
  await preparar(page);
  await aMedias(page, 0, '20:00');
  await page.locator('#fo-horas button', { hasText: 'Quitar' }).first().click();
  await expect.poll(() => horas(page)).toEqual(['15:00']);
});

test('T65 escribir la hora con el teclado no corta la escritura a mitad de camino', async ({ cmPage: page }) => {
  await preparar(page);
  await fila(page, 0).focus();
  await page.keyboard.type('0945');
  await expect.poll(() => horas(page)).toEqual(['09:45', '15:00']);
});

test('T65 si el navegador avisa el cambio después de salir del campo (o no lo avisa), la hora se guarda igual', async ({ cmPage: page }) => {
  await preparar(page);
  await fila(page, 0).evaluate((el) => { el.focus(); el.value = '09:45'; el.blur(); el.dispatchEvent(new Event('change')); });
  expect(await horas(page)).toEqual(['09:45', '15:00']);
  await expect(fila(page, 0)).toHaveValue('09:45');
  await fila(page, 0).evaluate((el) => { el.focus(); el.value = ''; el.blur(); });   // a medio escribir: vuelve la guardada
  await expect(fila(page, 0)).toHaveValue('09:45');
  expect(await horas(page)).toEqual(['09:45', '15:00']);
});
