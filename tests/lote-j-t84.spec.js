// T84 · Ventana «Editar registro» abierta mientras el otro equipo lo cambia o lo elimina.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

async function abrir(page) {
  await page.evaluate(() => {
    S.registros = [{ id: 'r1', nombre: 'Ánimo', frecuencia: { tipo: 'cada', cada: 60, unidad: 'min' }, desde: '09:00', hasta: '21:00', dias: [0, 1, 2, 3, 4, 5, 6], pausado: false, pausadoDesde: '', inicio: '2026-12-01T09:00', preguntas: [{ id: 'p1', texto: '¿Cómo estás?', tipo: 'texto', opciones: [] }] }];
    Registros.editar('r1');
  });
  await avisos(page);
  await page.locator('#rg-e-nombre').fill('Ánimo del día');
}

test('guardar el nombre no deshace la pausa ni la pregunta nueva del otro equipo', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => {
    const r = o.registros[0];
    r.pausado = true; r.pausadoDesde = '2026-12-02T09:00';
    r.preguntas.push({ id: 'p2', texto: '¿Dormiste bien?', tipo: 'texto', opciones: [] });
  });
  await page.locator('#rg-e-guardar').click();
  const r = await page.evaluate(() => S.registros.map((x) => ({ nombre: x.nombre, pausado: x.pausado, desde: x.pausadoDesde, preguntas: x.preguntas.map((p) => p.id), inicio: x.inicio })));
  expect(r).toEqual([{ nombre: 'Ánimo del día', pausado: true, desde: '2026-12-02T09:00', preguntas: ['p1', 'p2'], inicio: '2026-12-01T09:00' }]);
});

test('si el otro equipo lo eliminó, no revive: avisa y la ventana queda con lo escrito', async ({ cmPage: page }) => {
  await abrir(page);
  await llega(page, (o) => { o.registros = []; });
  await page.locator('#rg-e-guardar').click();
  expect(await page.evaluate(() => S.registros.length)).toBe(0);
  expect(await dichos(page)).toContain('se eliminó en el otro equipo');
  await expect(page.locator('#rg-e-nombre')).toHaveValue('Ánimo del día');
});
