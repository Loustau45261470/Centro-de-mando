// Libros agrupados: Leyendo abierto, Por leer y Leídos plegados. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const LIB = '#ov-libros';
const l = (id, titulo, estado, cat) => ({ id, titulo, autor: 'Autor ' + id, estado, cat, creado: 1, pt: 0, notas: [], frases: [], aplicar: [] });
const LIBROS = [l('a', 'Ahorro tranquilo', 'leido', 'Finanzas'), l('b', 'Días largos', 'leyendo', 'Filosofía'), l('c', 'En la cancha', 'por_leer', 'Deporte'), l('d', 'Otro pendiente', 'por_leer', 'Finanzas')];

async function abrir(page, items = LIBROS) {
  if (!(await page.locator(`${LIB}.show`).count())) await page.click('.nav-btn[data-tab="conocimiento"]');
  await page.evaluate((items) => { S.libros = { items: JSON.parse(JSON.stringify(items)) }; Libros.open(); }, items);
  await expect(page.locator(`${LIB} .lb-card`)).toHaveCount(items.length);
}
const grupo = (page, k) => page.locator(`#lb-lista > details.grp[data-k="lb:${k}"]`);
const abiertos = (page) => page.evaluate(() => [...document.querySelectorAll('#lb-lista > details.grp[open]')].map((d) => d.dataset.k.slice(3)));
const visibles = (page) => page.locator(`#lb-lista .lb-card:visible, #lb-lista .lb-resitem:visible`);
const remoto = (page, fn) => page.evaluate(async (f) => {
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o);
  const d = firebase.firestore().collection('appdata').doc('lifedash_v2'), v = (await d.get()).data() || {}, t = Math.max(Date.now(), (v._savedAt || 0) + 1), str = JSON.stringify(o);
  await d.set({ state: str, _savedAt: t, _wid: 'otro-' + t, _dev: 'otro', ...(v._cv ? { _cv: v._cv } : {}) }); _applyRemoteState(str, t);
}, String(fn));

test('Leyendo abierto, Por leer y Leídos plegados, con todos los libros; no escribe en S', async ({ cmPage: page, consoleErrors }) => {
  await abrir(page);
  const antes = await page.evaluate(() => JSON.stringify(S));
  await expect(page.locator('#lb-lista > details.grp > summary > span')).toHaveText(['Leyendo', 'Por leer', 'Leídos']);
  await expect(page.locator('#lb-lista > details.grp > summary > small')).toHaveText(['1', '2', '1']);
  expect(await abiertos(page)).toEqual(['leyendo']);
  await expect(visibles(page)).toHaveCount(1);
  await grupo(page, 'por_leer').locator('> summary').click();
  await expect(visibles(page)).toHaveCount(3);
  expect(await page.evaluate(() => JSON.stringify(S))).toBe(antes);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});

test('buscar o filtrar nunca deja un resultado dentro de un grupo plegado', async ({ cmPage: page }) => {
  await abrir(page);
  await page.selectOption(`${LIB} select[data-chg="f-cat"]`, { label: 'Finanzas' });   // uno Leído y uno Por leer
  await expect(page.locator('#lb-lista .lb-card')).toHaveCount(2);
  await expect(visibles(page)).toHaveCount(2);
  await page.selectOption(`${LIB} select[data-chg="f-cat"]`, '');
  await page.locator(`${LIB} [data-act="f-estado"][data-v="leido"]`).click();
  await expect(visibles(page)).toHaveCount(1);
  await page.locator(`${LIB} [data-act="f-estado"][data-v=""]`).click();
  await page.fill('#lb-q', 'Ahorro');
  await expect(visibles(page)).toHaveCount(1);
  await page.fill('#lb-q', '');
  await expect(page.locator('#lb-lista > details.grp')).toHaveCount(3);
});

test('lo abierto o plegado a mano se conserva al redibujar, al volver de un libro y con un cambio del otro equipo', async ({ cmPage: page }) => {
  await abrir(page);
  await grupo(page, 'leido').locator('> summary').click();
  await grupo(page, 'leyendo').locator('> summary').click();
  await expect.poll(() => abiertos(page)).toEqual(['leido']);
  await page.selectOption(`${LIB} select[data-chg="orden"]`, 'titulo');
  expect(await abiertos(page)).toEqual(['leido']);
  await grupo(page, 'leido').locator('.lb-card').click();
  await page.locator(`${LIB} [data-act="volver"]`).click();
  expect(await abiertos(page)).toEqual(['leido']);
  await remoto(page, (o) => { o.libros.items.push({ id: 'r', titulo: 'Del otro equipo', estado: 'por_leer', cat: '', creado: 2, notas: [], frases: [], aplicar: [] }); });
  await page.evaluate(() => _lbRender());
  await expect(grupo(page, 'por_leer').locator('> summary > small')).toHaveText('3');
  expect(await abiertos(page)).toEqual(['leido']);
});

test('sin nada en Leyendo se abre el primer grupo con libros; con un solo estado no hay grupos', async ({ cmPage: page }) => {
  await abrir(page, LIBROS.filter((x) => x.estado !== 'leyendo'));
  expect(await abiertos(page)).toEqual(['por_leer']);
  await abrir(page, LIBROS.filter((x) => x.estado === 'por_leer'));
  await expect(page.locator('#lb-lista > details.grp')).toHaveCount(0);
  await expect(visibles(page)).toHaveCount(2);
});

test('un libro nuevo o que cambia de estado queda a la vista al volver', async ({ cmPage: page }) => {
  await abrir(page);
  await page.locator(`${LIB} .lb-addbtn`).click();
  await page.fill('#lb-nuevo-titulo', 'Recién sumado');
  await page.selectOption('#lb-nuevo-estado', 'por_leer');
  await page.locator(`${LIB} [data-act="crear"]`).click();
  await expect(page.locator('#lb-titulo')).toHaveValue('Recién sumado');
  await page.locator(`${LIB} [data-act="volver"]`).click();
  await expect(page.locator(`${LIB} .lb-card`, { hasText: 'Recién sumado' })).toBeVisible();
  await page.locator(`${LIB} .lb-card`, { hasText: 'Recién sumado' }).click();
  await page.selectOption('#lb-estado', 'leido');
  await page.locator(`${LIB} [data-act="volver"]`).click();
  await expect(grupo(page, 'leido').locator('.lb-card', { hasText: 'Recién sumado' })).toBeVisible();
});
