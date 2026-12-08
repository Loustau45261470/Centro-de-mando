// Cada frase puede elegir en qué secciones aparece (campo opcional `secciones`; vacío = todas). Cada franja elige de su pool,
// tocar una no mueve las otras, Cartera usa 'finanzas', sección sin frases = respaldo, alta con «+» preseleccionada, edición en Libros.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const franja = (page, tab) => page.locator(`#tab-${tab} > .cm-frase`);
const textoDe = (page, tab) => franja(page, tab).locator('.cm-frase-t').textContent();
const TABS = ['jarvis', 'vida', 'finanzas', 'conocimiento', 'salud', 'ia'];
const sembrar = (page, frases) => page.evaluate((fr) => {
  S.frasesPropias = []; S.libros = { items: [{ id: 'b1', titulo: 'Libro', autor: 'Autor', estado: 'leido', notas: [], aplicar: [], frases: fr }] };
  CMFrases.refrescar();
}, frases);

test('una frase solo de finanzas aparece en Finanzas y Cartera y nunca en Vida; sin secciones va en todas', async ({ cmPage: page, consoleErrors }) => {
  await page.clock.install({ time: new Date(2026, 10, 22, 12, 0) });
  await sembrar(page, [
    { id: 'a', texto: 'Solo para finanzas', fav: 1, secciones: ['finanzas'] },
    { id: 'b', texto: 'Para todas A', fav: 1 }, { id: 'c', texto: 'Para todas B', fav: 1, secciones: [] }, { id: 'd', texto: 'Para todas C' }]);
  const vistas = { vida: new Set(), finanzas: new Set(), cartera: new Set() };
  await page.evaluate(() => CarteraOverlay.open());
  for (let k = 0; k < 24; k++) {
    await page.evaluate(() => CMFrases.refrescar());
    vistas.vida.add(await textoDe(page, 'vida')); vistas.finanzas.add(await textoDe(page, 'finanzas'));
    vistas.cartera.add(await page.locator('#ov-cartera .cov-q blockquote').textContent().then((t) => t.replace(/^[★\s]+/, '').replace(/^“|”$/g, '')));
    await page.clock.fastForward(300000);
  }
  expect(vistas.vida.has('Solo para finanzas')).toBe(false);
  expect(vistas.finanzas.has('Solo para finanzas')).toBe(true);
  expect(vistas.cartera.has('Solo para finanzas')).toBe(true);
  for (const t of ['Para todas A', 'Para todas B', 'Para todas C']) { expect(vistas.vida.has(t)).toBe(true); expect(vistas.finanzas.has(t)).toBe(true); }
  expect(consoleErrors.filter((e) => !/\[tenencias\]/.test(e))).toEqual([]);
});

test('tocar la franja de Vida no cambia la de Finanzas', async ({ cmPage: page }) => {
  await page.clock.install({ time: new Date(2026, 10, 22, 12, 0) });
  await sembrar(page, [1, 2, 3, 4, 5].map((i) => ({ id: 'f' + i, texto: 'Común ' + i })));
  const antesFin = await textoDe(page, 'finanzas'), antesVida = await textoDe(page, 'vida');
  await page.click('.nav-btn[data-tab="vida"]');
  await franja(page, 'vida').click();
  await expect(franja(page, 'vida').locator('.cm-frase-t')).not.toHaveText(antesVida);
  expect(await textoDe(page, 'finanzas')).toBe(antesFin);
});

test('una sección sin frases propias usa el respaldo', async ({ cmPage: page }) => {
  await sembrar(page, [{ id: 'a', texto: 'Solo para finanzas', fav: 1, secciones: ['finanzas'] }]);
  const r = await page.evaluate(() => {
    const p = CMFrases.pool(), ts = (sec) => { const o = []; for (let t = 0; t < 12; t++) o.push(CMFrases.elegir(CMFrases.delSeccion(p, sec), t).t); return o; };
    return { vida: ts('vida'), fin: ts('finanzas'), resp: CMFrases.RESPALDO.map((x) => x.t) };
  });
  expect(r.vida.every((t) => r.resp.includes(t))).toBe(true);
  expect(r.fin.includes('Solo para finanzas')).toBe(true);
  // y la franja de Vida muestra esa frase de respaldo
  expect(r.resp).toContain(await textoDe(page, 'vida'));
});

test('alta con «+» desde Salud: preseleccionada, se guarda secciones y persiste al recargar', async ({ cmPage: page, consoleErrors }) => {
  await page.click('.nav-btn[data-tab="salud"]');
  await franja(page, 'salud').locator('.cm-frase-add').click();
  await expect(page.locator('#modal-frase-propia')).toHaveClass(/open/);
  const chips = page.locator('#fp-secs .fr-sec');
  await expect(chips).toHaveText(['Core', 'Vida', 'Finanzas', 'Conocimiento', 'Salud', 'IA']);
  await expect(page.locator('#fp-secs .fr-sec.on')).toHaveText(['Salud']);
  await expect(page.locator('#fp-secs .fr-secs-hint')).toContainText('Salud');
  await chips.nth(0).dispatchEvent('click');   // se puede sumar otra
  await page.fill('#fp-texto', 'Frase de salud y core');
  await page.click('#fp-guardar');
  await expect(page.locator('#modal-frase-propia')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => S.frasesPropias[0].secciones)).toEqual(['jarvis', 'salud']);
  // desmarcar todas = en todas (sin campo)
  await franja(page, 'salud').locator('.cm-frase-add').click();
  await page.locator('#fp-secs .fr-sec.on').dispatchEvent('click');
  await expect(page.locator('#fp-secs .fr-secs-hint')).toHaveText('En todas');
  await page.fill('#fp-texto', 'Frase para todas');
  await page.click('#fp-guardar');
  expect(await page.evaluate(() => S.frasesPropias[1].secciones)).toBeUndefined();
  await page.waitForTimeout(300);
  await page.reload(); await waitForBoot(page);
  if (await page.locator('#login-screen').count()) await completeLoginOverlay(page);
  expect(await page.evaluate(() => S.frasesPropias[0].secciones)).toEqual(['jarvis', 'salud']);
  expect(await page.evaluate(() => CMFrases.pool().find((p) => p.t === 'Frase de salud y core').s)).toEqual(['jarvis', 'salud']);
  expect(consoleErrors).toEqual([]);
});

test('editar las secciones de una frase de libro y de una suelta, con chips mini en la fila', async ({ cmPage: page }) => {
  await sembrar(page, [{ id: 'a', texto: 'Frase del libro' }]);
  await page.evaluate(() => { S.frasesPropias = [{ id: 'p1', texto: 'Suelta uno', creada: '2026-11-22' }]; });
  await page.evaluate(() => Libros.open());
  await page.locator('#ov-libros .lb-sueltas [data-act="fp-editar"]').click();
  await page.locator('#lb-fp-secs .fr-sec[data-sec="vida"]').click();
  await page.locator('#lb-fp-secs .fr-sec[data-sec="ia"]').click();
  await page.locator('#ov-libros [data-act="fp-guardar"]').click();
  expect(await page.evaluate(() => S.frasesPropias[0].secciones)).toEqual(['vida', 'ia']);
  await expect(page.locator('#ov-libros .lb-sueltas .fr-mini-c')).toHaveText(['Vida', 'IA']);
  // frase de libro
  await page.locator('#ov-libros .lb-card', { hasText: 'Libro' }).click();
  await page.locator('#lb-tab-frases').click();
  await page.locator('#ov-libros [data-act="frase-editar"]').click();
  await page.locator('#lb-f-secs .fr-sec[data-sec="finanzas"]').click();
  await page.locator('#ov-libros [data-act="frase-guardar"]').click();
  expect(await page.evaluate(() => S.libros.items[0].frases[0].secciones)).toEqual(['finanzas']);
  await expect(page.locator('#ov-libros .lb-frase-row .fr-mini-c')).toHaveText(['Finanzas']);
  expect(await page.evaluate(() => CMFrases.pool().find((p) => p.t === 'Frase del libro').s)).toEqual(['finanzas']);
  // des-seleccionar borra el campo
  await page.locator('#ov-libros [data-act="frase-editar"]').click();
  await page.locator('#lb-f-secs .fr-sec.on').click();
  await expect(page.locator('#lb-f-secs .fr-secs-hint')).toHaveText('En todas');
  await page.locator('#ov-libros [data-act="frase-guardar"]').click();
  expect(await page.evaluate(() => S.libros.items[0].frases[0].secciones)).toBeUndefined();
});

test('el editor no tiene scroll horizontal (390)', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sembrar(page, [{ id: 'a', texto: 'Frase del libro', secciones: ['vida', 'finanzas', 'conocimiento'] }]);
  await page.evaluate(() => { S.frasesPropias = [{ id: 'p1', texto: 'Suelta uno', secciones: ['jarvis', 'vida', 'finanzas', 'conocimiento', 'salud', 'ia'] }]; });
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate(() => { document.querySelector('#tab-vida > .cm-frase .cm-frase-add').click(); });
  await expect(page.locator('#modal-frase-propia')).toHaveClass(/open/);
  const m = await page.evaluate(() => { const b = document.querySelector('#modal-frase-propia .modal'); return { sw: b.scrollWidth, cw: b.clientWidth, de: document.documentElement.scrollWidth, vw: innerWidth }; });
  expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.de).toBeLessThanOrEqual(m.vw);
  await page.click('#modal-frase-propia .btn-ghost');
  await page.evaluate(() => Libros.open());
  await page.locator('#ov-libros .lb-sueltas [data-act="fp-editar"]').click();
  const e = await page.evaluate(() => { const b = document.querySelector('#ov-libros'); const f = document.querySelector('#lb-fp-secs').getBoundingClientRect(); return { sw: b.scrollWidth, cw: b.clientWidth, right: f.right, vw: innerWidth }; });
  expect(e.sw).toBeLessThanOrEqual(e.cw); expect(e.right).toBeLessThanOrEqual(e.vw);
  await page.screenshot({ path: process.env.CAP_DIR ? process.env.CAP_DIR + '/editor-390.png' : undefined });
});
