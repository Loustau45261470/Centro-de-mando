// T85 · Mapa de ideas: una idea en edición mientras el otro equipo amplía el texto o la borra.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

async function editar(page) {
  await page.evaluate(() => {
    openMapaIdeasOverlay();
    S.mapaIdeas.notes = [{ id: 'n1', texto: 'Idea corta', tags: ['a'], creado: 1, editado: 1, embeddingPending: false }];
    miOpenNote('n1'); miEditNote('n1');
  });
  await avisos(page);
  await expect(page.locator('#mi-edit-ta')).toHaveValue('Idea corta');
}
const guardar = (page) => page.locator('#mi-overlay button', { hasText: 'Guardar' }).click();
const notas = (page) => page.evaluate(() => S.mapaIdeas.notes.map((n) => [n.texto, n.tags.join()]));

test('agregar una etiqueta no pisa el texto que amplió el otro equipo', async ({ cmPage: page }) => {
  await editar(page);
  await page.locator('#mi-edit-tags').fill('a, b');
  await llega(page, (o) => { o.mapaIdeas.notes[0].texto = 'Idea corta\n\nTres párrafos del celular'; });
  await guardar(page);
  expect(await notas(page)).toEqual([['Idea corta\n\nTres párrafos del celular', 'a,b']]);
});

test('si el otro equipo la borró, no revive: avisa y lo escrito sigue en la ventana', async ({ cmPage: page }) => {
  await editar(page);
  await page.locator('#mi-edit-ta').fill('Texto largo nuevo');
  await llega(page, (o) => { o.mapaIdeas.notes = []; });
  await guardar(page);
  expect(await notas(page)).toEqual([]);
  expect(await dichos(page)).toContain('se borró en el otro equipo');
  await expect(page.locator('#mi-edit-ta')).toHaveValue('Texto largo nuevo');
});

test('con un solo equipo, guardar reemplaza el texto como siempre', async ({ cmPage: page }) => {
  await editar(page);
  await page.locator('#mi-edit-ta').fill('Otra cosa');
  await guardar(page);
  expect(await notas(page)).toEqual([['Otra cosa', 'a']]);
});

test('guardar con el texto vacío vuelve a la vista sin cambiar la idea, como siempre', async ({ cmPage: page }) => {
  await editar(page);
  await page.locator('#mi-edit-ta').fill('');
  await guardar(page);
  await expect(page.locator('#mi-edit-ta')).toHaveCount(0);
  expect(await notas(page)).toEqual([['Idea corta', 'a']]);
});
