// La lista de tareas del día dentro de Planificación (#goalList) usa la misma «Matriz con reloj» que la tarjeta de la sección
// (franja automática, tope de 4, línea de «quedaron de antes», 4 botones en el celular) y conserva lo suyo: borrar y arrastrar con manija.
// Datos inventados; el reloj se fija con page.clock.
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirCuadro, esMovil } = require('./support/matriz');

async function armar(page, hh, mm, goals) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await page.clock.setFixedTime(new Date(2026, 10, 24, hh, mm));
  await page.evaluate((gs) => {
    S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'mo' + i, done: false, q: 'ui', priority: 'high', ...g }));
    saveState(); renderGoals(); plannerOverlayOpen();
  }, goals);
  await expect(page.locator('#ov-planner')).toHaveClass(/show/);
  await expect(page.locator('#metas-hoy-card')).toBeVisible();
}
const lista = (page) => page.locator('#goalList');
const textos = (page, q) => lista(page).locator(`.tl-q[data-q="${q}"] .mrd-item .mrd-text`);
const estado = (page, t) => page.evaluate((x) => S.goals[getActiveDate()].find((g) => g.text === x), t);
const cuantas = (page) => page.evaluate(() => S.goals[getActiveDate()].length);

const BASE = [
  { text: 'Imprimir boleta', franja: 'm' },
  { text: 'Llamar al banco', time: '10:30' },
  { text: 'Estudiar Yale', franja: 't' },
  { text: 'Entrenar BJJ', time: '20:00' },
  { text: 'Lavar auto', q: 'un', priority: 'mid' },
  { text: 'Pensar ingresos extra', q: 'ni', priority: 'mid' },
];

test('1) Planificación muestra la matriz con la franja automática, con manija, borrar y + por cuadro', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 1280, height: 900 });
  await armar(cmPage, 11, 10, BASE);
  await expect(lista(cmPage).locator('.tl-sel button[data-f="m"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(lista(cmPage).locator('.tl-sel button[data-f="m"]')).toContainText(/ahora/i);
  await expect(lista(cmPage).locator('.tl-auto')).toContainText('Cambia sola con la hora');
  await expect(lista(cmPage).locator('.tl-prog')).toHaveCount(0);   // el avance ya está en la cabecera de la tarjeta
  await expect(textos(cmPage, 'ui')).toHaveText([/Llamar al banco/, /Imprimir boleta/]);
  const todo = await lista(cmPage).innerText();
  expect(todo).not.toContain('Estudiar Yale');
  expect(todo).not.toContain('Entrenar BJJ');
  await expect(textos(cmPage, 'un')).toHaveText(['Lavar auto']);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-cnt b')).toHaveText('2');
  const filas = lista(cmPage).locator('.mrd-item');
  expect(await filas.count()).toBe(4);
  await expect(lista(cmPage).locator('.mrd-item .goal-drag')).toHaveCount(4);
  await expect(lista(cmPage).locator('.mrd-item .goal-del')).toHaveCount(4);
  await expect(lista(cmPage).locator('.tl-q-add')).toHaveCount(4);
  // La casilla sigue chica y a la derecha del texto.
  const fila = filas.first();
  const cb = await fila.locator('.mrd-check').boundingBox(), tx = await fila.locator('.mrd-text').boundingBox();
  expect(cb.width).toBeLessThanOrEqual(18);
  expect(cb.x).toBeGreaterThan(tx.x + tx.width - 1);
  // Elegir otra franja acá se refleja también en la tarjeta de la sección (mismo estado en memoria), sin tocar S.
  const antes = await cmPage.evaluate(() => JSON.stringify(S));
  await lista(cmPage).locator('.tl-sel button[data-f="n"]').click();
  await expect(textos(cmPage, 'ui')).toHaveText([/Entrenar BJJ/]);
  await expect(cmPage.locator('#metas-readonly-card .tl-sel button[data-f="n"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await cmPage.evaluate(() => JSON.stringify(S))).toBe(antes);
  expect(consoleErrors).toEqual([]);
});

test('2) a las 16:00 lo de antes va a la línea naranja; «Pasarlas a la tarde» les saca la hora y el candado', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 16, 0, [
    { text: 'Vieja mañana', franja: 'm' }, { text: 'Vieja 10:30', time: '10:30', oblig: true },
    { text: 'T1', franja: 't' }, { text: 'T2', franja: 't' }, { text: 'T3', time: '14:00' }, { text: 'T4', time: '15:00' }, { text: 'T5', time: '18:00' },
  ]);
  const ui = lista(cmPage).locator('.tl-q[data-q="ui"]');
  await expect(textos(cmPage, 'ui')).toHaveCount(4);
  await expect(ui.locator('.tl-more')).toHaveText(/\+ 1 más/);
  await expect(ui.locator('.tl-antes')).toContainText('2 quedaron de antes');
  expect(await ui.innerText()).not.toContain('Vieja mañana');
  await ui.locator('.tl-antes').click();
  await expect(ui.locator('.tl-antes-fila .mrd-text')).toHaveText(['Vieja 10:30', 'Vieja mañana']);
  await expect(ui.locator('.tl-antes-fila .goal-del')).toHaveCount(2);   // también se pueden borrar desde la línea de antes
  await ui.locator('.tl-bring').click();
  const a = await estado(cmPage, 'Vieja mañana'), b = await estado(cmPage, 'Vieja 10:30');
  expect(a.franja).toBe('t');
  expect(b.franja).toBe('t');
  expect(b.time || null).toBeNull();
  expect('oblig' in b).toBe(false);
  await expect(ui.locator('.tl-antes')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('3) borrar una tarea desde la matriz la saca de S.goals y no toca las demás', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, BASE);
  await abrirCuadro(cmPage, 'un');
  const n = await cuantas(cmPage);
  const lavar = lista(cmPage).locator('.mrd-item', { hasText: 'Lavar auto' });
  if (esMovil(cmPage)) {   // a ≤600 px el × de la fila vive en el menú ⋯ de la tarea: Eliminar
    await lavar.locator('.goal-more').click();
    await cmPage.locator('.tl-menu').getByRole('menuitem', { name: 'Eliminar' }).click();
  } else await lavar.locator('.goal-del').click();
  await expect(lista(cmPage).locator('.mrd-item', { hasText: 'Lavar auto' })).toHaveCount(0);
  expect(await cuantas(cmPage)).toBe(n - 1);
  expect(await estado(cmPage, 'Lavar auto')).toBeUndefined();
  expect(await estado(cmPage, 'Imprimir boleta')).toBeDefined();
  await expect(cmPage.locator('#goalsTotalNum')).toContainText(String(n - 1));
  expect(consoleErrors).toEqual([]);
});

test('4) ⇅ y arrastrar con la manija entre cuadros cambian la categoría (g.q)', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 1280, height: 900 });
  await armar(cmPage, 11, 10, [{ text: 'Mover', franja: 'm' }, { text: 'Arrastrar', franja: 'm' }]);
  await lista(cmPage).locator('.mrd-item', { hasText: 'Mover' }).locator('.goal-q-sel').selectOption('nn');
  await expect(textos(cmPage, 'nn')).toHaveText(['Mover']);
  expect((await estado(cmPage, 'Mover')).q).toBe('nn');
  await lista(cmPage).locator('.tl-q[data-q="ui"]').scrollIntoViewIfNeeded();
  const src = lista(cmPage).locator('.tl-q[data-q="ui"] .mrd-item .goal-drag');
  const dst = lista(cmPage).locator('.tl-q[data-q="ni"] .tl-q-list');
  const a = await src.boundingBox(), b = await dst.boundingBox();
  await cmPage.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await cmPage.mouse.down();
  await cmPage.mouse.move(a.x + 20, a.y + 10, { steps: 5 });
  await cmPage.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 40 });
  await cmPage.waitForTimeout(300);
  await cmPage.mouse.up();
  await expect(textos(cmPage, 'ni')).toHaveText(['Arrastrar']);
  const e = await estado(cmPage, 'Arrastrar');
  expect(e.q).toBe('ni');
  expect(e.priority).toBe('mid');
  expect(consoleErrors).toEqual([]);
});

test('5) a 390 px son 4 botones con el número, la lista del elegido y el borrar a mano, sin desborde', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await armar(cmPage, 11, 10, BASE);
  await expect(lista(cmPage).locator('.tl-tile')).toHaveCount(4);
  await expect(lista(cmPage).locator('.tl-axt')).toHaveCount(0);
  await expect(lista(cmPage).locator('.tl-tile[data-q="ui"] b')).toHaveText('2');
  await lista(cmPage).locator('.tl-tile[data-q="un"]').click();
  await expect(lista(cmPage).locator('.tl-q')).toHaveCount(1);
  await expect(lista(cmPage).locator('.tl-q[data-q="un"] .mrd-text')).toHaveText(['Lavar auto']);
  // el borrar a mano ya no está en el renglón a 390 px: vive en el ⋯ de la tarea (menú «Eliminar»), con el mismo blanco de toque
  await expect(lista(cmPage).locator('.tl-q[data-q="un"] .goal-del')).toBeHidden();
  const del = lista(cmPage).locator('.tl-q[data-q="un"] .goal-more');
  await expect(del).toBeVisible();
  const caja = await del.boundingBox();
  expect(caja.width).toBeGreaterThanOrEqual(24);
  const desborde = await cmPage.evaluate(() => ({ p: document.documentElement.scrollWidth - document.documentElement.clientWidth, l: document.getElementById('goalList').scrollWidth - document.getElementById('goalList').clientWidth }));
  expect(desborde.p).toBeLessThanOrEqual(0);
  expect(desborde.l).toBeLessThanOrEqual(0);
  await del.click();
  await cmPage.locator('.tl-menu').getByRole('menuitem', { name: 'Eliminar' }).click();
  await expect(lista(cmPage).locator('.mrd-item', { hasText: 'Lavar auto' })).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
