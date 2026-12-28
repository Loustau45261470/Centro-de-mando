// Mis tenencias en tres subpestañas (Composición / Comparativa / Posiciones). Cartera inventada (tests/fixtures).
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./support/fixtures');

const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cartera-tenencias.json'), 'utf8'));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
const WORKER = '**/cdm-push-worker.tobiasloustau11.workers.dev';
const json = (status, body) => (r) => r.request().method() === 'OPTIONS'
  ? r.fulfill({ status: 204, headers: CORS })
  : r.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
const PUNTOS = Array.from({ length: 200 }, (_, i) => ({ fecha: new Date(Date.UTC(2026, 1, 1) + i * 864e5).toISOString().slice(0, 10), cierre: 1000 + i * 3 }));

async function abrir(page) {
  await page.route(`${WORKER}/**`, json(503, {}));
  await page.route(`${WORKER}/datos/tenencias.json`, json(200, FIX));
  await page.route(`${WORKER}/cartera**`, json(200, FIX));                 // en vivo
  await page.route(`${WORKER}/cartera/serie**`, json(200, { puntos: PUNTOS }));
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; CarteraOverlay.open(); });
  await expect(page.locator('#cov-pane-tenencias .ten-hero')).toBeVisible();
}

const pane = '#cov-pane-tenencias';
const tab = (page, k) => page.locator(`${pane} .cm-subs [data-sub="${k}"]`);
const panel = (page, k) => page.locator(`${pane} .bsub-pane[data-sub="${k}"]`);
const fila = (page, sim) => page.locator(`${pane} .ten-row[data-simbolo="${sim}"]`);
const barra = (page, sim) => page.locator(`${pane} .ten-bar-col[data-simbolo="${sim}"], ${pane} .ten-bar-hr[data-simbolo="${sim}"]`).filter({ visible: true }).first();
const actualizar = async (page) => {
  await page.evaluate(() => { document.querySelector('#cov-pane-tenencias .ten-hero').dataset.viejo = '1'; });
  await page.locator(`${pane} .ten-act-btn`).click();
  await expect(page.locator(`${pane} .ten-hero[data-viejo]`)).toHaveCount(0);   // se redibujó
};
// Píxeles dibujados de la dona (0 = lienzo vacío o sin tamaño).
const pixelesDona = (page) => page.evaluate(() => {
  const c = document.querySelector('#cov-pane-tenencias .ten-dona canvas');
  if (!c || !c.width || !c.clientWidth) return 0;
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
  const x = o.getContext('2d'); x.drawImage(c, 0, 0);
  return x.getImageData(0, 0, o.width, o.height).data.filter((v, i) => i % 4 === 3 && v > 20).length;
});

test('tres subpestañas con el total siempre arriba; abrirlas no escribe en S', async ({ cmPage: page, consoleErrors }) => {
  await abrir(page);
  await expect(page.locator(`${pane} .cm-subs [role="tab"]`)).toHaveText(['Composición', 'Comparativa', 'Posiciones']);
  const antes = await page.evaluate(() => JSON.stringify(S));
  for (const k of ['composicion', 'comparativa', 'posiciones']) {
    await tab(page, k).click();
    await expect(tab(page, k)).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page, k)).toBeVisible();
    await expect(page.locator(`${pane} .bsub-pane:not([hidden])`)).toHaveCount(1);
    await expect(page.locator(`${pane} .ten-hero`)).toBeVisible();
    const [total, tabs] = await Promise.all([page.locator(`${pane} .ten-hero`).boundingBox(), page.locator(`${pane} .cm-subs`).boundingBox()]);
    expect(total.y + total.height).toBeLessThanOrEqual(tabs.y + 1);
  }
  await expect(panel(page, 'composicion').locator('.ten-dona')).toHaveCount(1);
  await expect(panel(page, 'comparativa').locator('.ten-barras')).toHaveCount(1);
  await expect(panel(page, 'posiciones').locator('.ten-row[data-simbolo]')).toHaveCount(FIX.tenencias.length);
  expect(await page.evaluate(() => JSON.stringify(S))).toBe(antes);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});

test('tocar una barra en Comparativa salta a Posiciones con esa tenencia abierta y a la vista', async ({ cmPage: page }) => {
  await abrir(page);
  await tab(page, 'comparativa').click();
  await barra(page, 'TESTB').click();
  await expect(tab(page, 'posiciones')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator(`${pane} .ten-precio[data-simbolo="TESTB"]`)).toBeVisible();
  await expect(fila(page, 'TESTB')).toBeInViewport();
});

test('la pestaña elegida se conserva al actualizar precios', async ({ cmPage: page }) => {
  await abrir(page);
  await tab(page, 'comparativa').click();
  await actualizar(page);
  await expect(tab(page, 'comparativa')).toHaveAttribute('aria-selected', 'true');
  await expect(panel(page, 'comparativa')).toBeVisible();
  await expect(panel(page, 'composicion')).toBeHidden();
});

test('lo redibujado mientras estaba oculto se ve bien al volver: dona y gráfico de precio', async ({ cmPage: page }) => {
  await abrir(page);
  await tab(page, 'posiciones').click();
  await fila(page, 'TESTA').click();
  await expect(page.locator(`${pane} .ten-precio-svg`)).toBeVisible();
  await tab(page, 'comparativa').click();
  await actualizar(page);
  await tab(page, 'composicion').click();
  await expect.poll(() => pixelesDona(page)).toBeGreaterThan(500);
  await tab(page, 'posiciones').click();
  await expect.poll(() => page.evaluate(() => {
    const s = document.querySelector('#cov-pane-tenencias .ten-precio-svg');
    return s && s.parentElement.clientWidth > 260 ? Math.abs(+s.getAttribute('width') - s.parentElement.clientWidth) : 999;
  })).toBeLessThanOrEqual(1);
});
