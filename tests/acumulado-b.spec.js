// Acumulado de gastos (maqueta aprobada T3, pieza 5): períodos con total en grande, anillo LED por categoría, barras LED por mes,
// tabla con LED en la columna elegida y estado vacío. Datos inventados solo en memoria; hoy real (el período se calcula con new Date()).
// Fotos (maqueta vs app): ACU_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.ACU_SHOTS || '';
const digitos = (t) => String(t).replace(/\D/g, '');
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

const mk = (off) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - off, 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15`; };
const tx = (id, off, amount, category, extra = {}) => ({ id, type: 'expense', name: id, amount, currency: 'ARS', category, date: mk(off), ...extra });
// Hace 0, 2, 5, 8 y 11 meses entran en la ventana de 12 meses; hace 12 meses queda afuera (32.000). El dólar y el programado no cuentan.
const SEMILLA = (CA, CB) => [
  tx('a', 0, 1000, CA), tx('b', 2, 2000, CA), tx('c', 5, 4000, CB), tx('d', 8, 8000, CA), tx('e', 11, 16000, CA),
  tx('fuera', 12, 32000, CA),
  tx('usd', 0, 999, CA, { currency: 'USD' }), tx('pend', -1, 777, CA, { pending: true }),
];
const OFFS = [[0, 1000], [2, 2000], [5, 4000], [8, 8000], [11, 16000]];
const esperado = (p) => OFFS.filter(([o]) => o < (p === 'ytd' ? new Date().getMonth() + 1 : p)).reduce((s, [, v]) => s + v, 0);

async function sembrar(page, { vacio = false } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  const [CA, CB] = await page.evaluate(() => { ensureTxnCategories(); return BUDGET_EXPENSE_CATS.slice(0, 2); });
  await page.evaluate((txns) => { S.transactions = txns; txnActiveMonth = null; }, vacio ? [] : SEMILLA(CA, CB));
}
async function abrir(page) {
  await page.evaluate(() => openBudgetOverlay('historial'));
  await page.locator('#hist-tab-acumulado').click();
  await expect(page.locator('#gacc-card')).toBeVisible();
}
async function elegir(page, etiqueta) { await page.locator('.gacc-chip', { hasText: etiqueta }).click(); await expect(page.locator('.gacc-chip.on')).toHaveText(etiqueta); }
// Estado final: el anillo ya encendió todo y el trazo de las barras llegó a su punto (t > 3 s en el motor de dibujo)
const finalizado = (page) => page.waitForFunction(() => _vaCv.length === 2 && _vaCv.every((o) => o.t > 3.2), null, { timeout: 15000 });
const valores = (page, id) => page.evaluate((i) => document.getElementById(i).dataset.valores.split(',').map(Number), id);

async function foto(page, nombre) {
  if (!SHOTS) return;
  if (!nombre.includes('vacio')) await finalizado(page);
  fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewportSize(), loc = page.locator('#gacc-card');
  const h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}
async function fotoMitad(page, nombre) {   // a mitad de animación: el anillo y las barras recién se están encendiendo
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.locator('#gacc-card').screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}

test.describe('Acumulado de gastos (maqueta T3)', () => {
  test('estructura: encabezado, períodos, anillo, barras, tabla y esquinas HUD', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await fotoMitad(page, 'app-acumulado-mitad');
    const card = page.locator('#gacc-card');
    await expect(card.locator('.va-hc')).toHaveCount(4);
    await expect(card.locator('.va-scan')).toHaveCount(1);
    await expect(card.locator('.gacc-title')).toHaveText('Acumulado de gastos');
    await expect(card.locator('.va-ttl small')).toContainText('en qué');
    await expect(card.locator('.gacc-chip')).toHaveCount(5);
    await expect(card.locator('.gacc-chip.on')).toHaveText('6M');
    await expect(card.locator('.gacc-chip.on')).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator('#gaccDonut')).toBeVisible();
    await expect(card.locator('#gaccBars')).toBeVisible();
    await expect(card.locator('.va-ctr b')).toContainText('k');
    await expect(card.locator('.va-ctr span')).toHaveText('6 meses');
    await expect(card.locator('.va-bh b')).toHaveText('Gasto de cada mes');
    await expect(card.locator('.va-bh span')).toContainText('va por el día');
    expect(await valores(page, 'gaccBars')).toHaveLength(6);
    // el lienzo se dibujó de verdad (hay píxeles encendidos), no solo está en el documento
    const pintado = () => page.evaluate(() => ['gaccDonut', 'gaccBars'].map((id) => { const c = document.getElementById(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; }));
    await expect.poll(async () => (await pintado())[0], { timeout: 5000 }).toBeGreaterThan(500);
    await expect.poll(async () => (await pintado())[1], { timeout: 5000 }).toBeGreaterThan(200);
    // tabla: encabezado + una fila por categoría con gasto + total; la columna elegida lleva LED
    const filas = card.locator('#gaccTable .va-r');
    await expect(filas.first()).toHaveClass(/hd/);
    await expect(filas.last()).toHaveClass(/tt/);
    await expect(card.locator('#gaccTable .va-r:not(.hd):not(.tt)')).toHaveCount(2);
    await expect(card.locator('#gaccTable .va-r:not(.hd):not(.tt) .cv.sel .vt-led i')).toHaveCount(24);   // 12 LED × 2 categorías
    await expect(card.locator('#gaccTable .va-r.hd .cv.sel')).toHaveText('6M');
    await foto(page, 'app-acumulado');
    expect(consoleErrors).toEqual([]);
  });

  test('barras: cada una con su etiqueta corta («1,3 M», «711 k»), «—» sin gasto, y el trazo termina en un punto sobre el mes en curso', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    const etiquetas = () => page.evaluate(() => document.getElementById('gaccBars').dataset.etiquetas.split('|'));
    expect(await etiquetas()).toEqual(['4 k', '—', '—', '2 k', '—', '1 k']);   // 6M: hace 5, 2 y 0 meses
    await elegir(page, '12M');
    expect(await etiquetas()).toEqual(['16 k', '—', '—', '8 k', '—', '—', '4 k', '—', '—', '2 k', '—', '1 k']);
    // montos de millones, miles y menores a mil, con la misma forma corta de la maqueta
    await page.evaluate(() => { const [CA] = BUDGET_EXPENSE_CATS, f = (o) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - o, 15); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-15'; };
      S.transactions = [{ id: 'm2', type: 'expense', name: 'm2', amount: 1300000, currency: 'ARS', category: CA, date: f(2) }, { id: 'm1', type: 'expense', name: 'm1', amount: 711000, currency: 'ARS', category: CA, date: f(1) }, { id: 'm0', type: 'expense', name: 'm0', amount: 500, currency: 'ARS', category: CA, date: f(0) }]; gaccPeriod = 3; renderGastoAcumulado(); });
    expect(await etiquetas()).toEqual(['1,3 M', '711 k', '500']);
    await finalizado(page);
    // el punto brillante (verde) queda sobre la barra del mes en curso, al final del trazo
    const punto = await page.evaluate(() => { const c = document.getElementById('gaccBars'), v = c.dataset.valores.split(',').map(Number), N = v.length, mx = Math.max(...v) * 1.25, d = c.width / c.clientWidth;
      const T = 22, B = 16, h = c.clientHeight - T - B, bw = (c.clientWidth - 8) / N, x = 4 + bw * (N - .5), y = T + h - v[N - 1] / mx * h;
      const px = c.getContext('2d').getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data; return [px[0], px[1], px[2], px[3]]; });
    expect(punto[1]).toBeGreaterThan(180);   // verde #10E07C
    expect(punto[0]).toBeLessThan(120);
    expect(punto[3]).toBeGreaterThan(200);
    expect(consoleErrors).toEqual([]);
  });

  test('anillo: al terminar de encenderse, todas las categorías quedan iluminadas igual (la mitad izquierda no queda apagada)', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await finalizado(page);
    const r = await page.evaluate(() => { const c = document.getElementById('gaccDonut'), W = c.width, d = c.getContext('2d').getImageData(0, 0, W, c.height).data, m = W / 2, cnt = { izq: 0, der: 0 };
      for (let y = 0; y < c.height; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i + 3] > 150 && d[i] + d[i + 1] + d[i + 2] > 200) cnt[x < m ? 'izq' : 'der']++; }
      return cnt; });
    // en la fixture la 1.ª categoría (57 %) cubre toda la mitad derecha y la 2.ª es casi toda la izquierda: con ambas encendidas, la izquierda tiene luz de sobra
    expect(r.izq).toBeGreaterThan(r.der * 0.5);
  });

  test('totales de cada período = suma de los movimientos inventados (3M, 6M, 9M, 12M, YTD), sin dólares ni programados', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    for (const [etiqueta, p] of [['3M', 3], ['6M', 6], ['9M', 9], ['12M', 12], ['YTD', 'ytd']]) {
      await elegir(page, etiqueta);
      const esp = esperado(p);
      // el total en grande termina en el valor exacto (cuenta hasta llegar)
      await expect.poll(async () => digitos(await page.locator('#gaccTotal b').innerText()), { timeout: 5000 }).toBe(String(esp));
      // las barras suman lo mismo, y la fila Total de la tabla en la columna elegida también
      const barras = await valores(page, 'gaccBars');
      expect(barras.reduce((a, b) => a + b, 0)).toBe(esp);
      const total = await page.evaluate(() => +document.querySelector('#gaccTable .va-r.tt .cv.sel').dataset.v);
      expect(total).toBe(esp);
      // el anillo reparte el mismo total entre sus categorías
      expect((await valores(page, 'gaccDonut')).reduce((a, b) => a + b, 0)).toBe(esp);
      // en la fila Total, todas las columnas traen su período: ningún valor mezcla los 999 USD ni el programado
      const todos = await page.evaluate(() => [...document.querySelectorAll('#gaccTable .va-r.tt .cv')].map((c) => +c.dataset.v));
      expect(todos).toEqual(['3', '6', '9', '12', 'ytd'].map((q) => esperado(q === 'ytd' ? q : +q)));
    }
    await elegir(page, '3M');
    await expect(page.locator('#gaccTotal b')).toHaveText(await page.evaluate(() => fmtMoney(3000, 'ARS')));
    await expect(page.locator('#gacc-card .gacc-note')).toContainText('Solo gastos en ARS');
    expect(consoleErrors).toEqual([]);
  });

  test('12M: abarca los 12 meses calendario hacia atrás (el mes de hace 12 meses queda afuera) y las barras son 12', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await elegir(page, '12M');
    const barras = await valores(page, 'gaccBars');
    expect(barras).toHaveLength(12);
    expect(barras[0]).toBe(16000);                 // hace 11 meses: el primer mes de la ventana
    expect(barras[11]).toBe(1000);                 // el mes en curso, al final
    expect(barras.reduce((a, b) => a + b, 0)).toBe(31000);   // los 32.000 de hace 12 meses no entran
    const claves = await page.evaluate(() => _gaccKeys(12));
    const hoy = new Date(), primero = new Date(hoy.getFullYear(), hoy.getMonth() - 11, 1);
    expect(claves).toHaveLength(12);
    expect(claves[0]).toBe(`${primero.getFullYear()}-${String(primero.getMonth() + 1).padStart(2, '0')}`);
    // si el mes en curso es diciembre, 12M y YTD coinciden por construcción (enero a diciembre); en cualquier otro mes difieren
    const ytd = await page.evaluate(() => _gaccKeys('ytd').length);
    expect(ytd).toBe(hoy.getMonth() + 1);
    expect(ytd === 12).toBe(hoy.getMonth() === 11);
    expect(consoleErrors).toEqual([]);
  });

  test('sin gastos en el período: estado vacío con su anillo, sin gráficos', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, { vacio: true });
    await abrir(page);
    const v = page.locator('#gaccEmpty');
    await expect(v).toBeVisible();
    await expect(v.locator('b')).toHaveText('Sin gastos en este período');
    await expect(v.locator('svg.va-ei')).toHaveCount(1);
    await expect(page.locator('#gaccBody')).toBeHidden();
    await expect(page.locator('#gaccTotal b')).toHaveText(await page.evaluate(() => fmtMoney(0, 'ARS')));
    await foto(page, 'app-acumulado-vacio');
    // con solo dólares también queda vacío: no se mezclan
    await page.evaluate(() => { S.transactions = [{ id: 'u', type: 'expense', name: 'u', amount: 500, currency: 'USD', category: BUDGET_EXPENSE_CATS[0], date: new Date().toISOString().slice(0, 10) }]; renderGastoAcumulado(); });
    await expect(v).toBeVisible();
    await expect(page.locator('#gaccBody')).toBeHidden();
    expect(consoleErrors).toEqual([]);
  });

  test('celular 390 px: sin scroll horizontal, tabla en modo compacto', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await abrir(page);
    await fotoMitad(page, 'app-acumulado-mitad');
    expect(await sinScrollH(page)).toBe(true);
    const caja = await page.locator('#gacc-card').boundingBox();
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(391);
    for (const el of await page.locator('#gacc-card .gacc-chips, #gacc-card .va-bw, #gacc-card .va-ring, #gacc-card #gaccTable').all()) {
      const r = await el.boundingBox();
      expect(r.x).toBeGreaterThanOrEqual(caja.x - 1);
      expect(r.x + r.width).toBeLessThanOrEqual(caja.x + caja.width + 1);
    }
    await expect(page.locator('#gaccTable .va-r.hd')).toBeHidden();
    await expect(page.locator('#gaccTable .va-r:not(.hd) .va-pv').first()).toBeVisible();
    await expect(page.locator('#gaccTable .va-r:not(.hd) .cv.sel').first()).toBeVisible();
    await foto(page, 'app-acumulado');
    expect(consoleErrors).toEqual([]);
  });

  test('con movimiento reducido no hay animaciones ni dibujo en marcha en la tarjeta', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await expect(page.locator('#gaccTotal b')).toHaveText(await page.evaluate(() => fmtMoney(7000, 'ARS')));   // sin cuenta: aparece el valor final
    await page.waitForTimeout(400);
    const corriendo = await page.evaluate(() => document.getAnimations().filter((an) => an.effect && an.effect.target && an.effect.target.closest && an.effect.target.closest('#gacc-card') && an.playState === 'running').map((an) => an.animationName || an.constructor.name));
    expect(corriendo).toEqual([]);
    expect(await page.evaluate(() => _vaRaf)).toBe(0);
    const pintado = await page.evaluate(() => { const c = document.getElementById('gaccDonut'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
    expect(pintado).toBeGreaterThan(500);   // el anillo queda dibujado entero y quieto
  });
});
