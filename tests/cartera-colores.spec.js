// Color por empresa en "Cartera actual" y en Mis tenencias: cada símbolo lleva su color (de marca si está en la tabla general,
// si no de una paleta variada y estable), igual en dona, leyenda, ficha, barras y filas; el tipo de activo ya no es el color.
// Datos inventados: símbolos de prueba mezclados con algunos de la tabla general de marcas.
'use strict';
const { test, expect } = require('./support/fixtures');

const pos = (simbolo, tipo, valorizado) => ({
  simbolo, descripcion: 'Posición de prueba ' + simbolo, tipo, cantidad: 1, comprometido: 0, precio: valorizado,
  variacionDiariaPct: 0, variacionPct: 0, valorizado, ppc: valorizado, ppcConfianza: 'alta', rendimientoPct: 0, rendimientoMonto: 0, lotes: [],
});
const TENENCIAS = [
  pos('AAA', 'CEDEARS', 200000), pos('MELI', 'CEDEARS', 180000), pos('BBB', 'CEDEARS', 160000), pos('NU', 'CEDEARS', 150000), pos('V', 'CEDEARS', 140000),
  pos('CCC', 'CEDEARS', 120000), pos('MA', 'CEDEARS', 110000), pos('MU', 'CEDEARS', 100000), pos('DDD', 'ACCIONES', 90000),
  pos('BONO', 'TIT. PUBLICOS', 60000),
  pos('XA1', 'CEDEARS', 3000), pos('XA2', 'CEDEARS', 3000),   // menores al 2 %: "Otros"
];
const fixtureDe = (tenencias) => ({ generado: '2026-10-19T11:00:00Z', totales: { valorizado: tenencias.reduce((a, t) => a + t.valorizado, 0), variacionPct: 0 }, tenencias });

async function abrir(page, fixture = fixtureDe(TENENCIAS)) {
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/datos/tenencias.json', (r) => r.request().method() === 'OPTIONS'
    ? r.fulfill({ status: 204, headers: CORS })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(fixture) }));
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; });
  await page.evaluate(() => CarteraOverlay.open());
  await expect(page.locator('#cov-pane-tenencias .ten-dona canvas')).toBeVisible();
}

// Color de cada símbolo en cada superficie, como [r,g,b] (el navegador resuelve el rgb() / #hex de --a y --g).
const colores = (page) => page.evaluate(() => {
  const px = document.createElement('canvas').getContext('2d');
  const rgb = (css) => { px.fillStyle = '#000'; px.fillStyle = css; const h = px.fillStyle; const n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const pane = document.querySelector('#cov-pane-tenencias'), out = { leyenda: {}, barras: {}, filas: {} };
  pane.querySelectorAll('.ten-dona-item').forEach((b) => { out.leyenda[b.dataset.id] = rgb(b.style.getPropertyValue('--a')); });
  pane.querySelectorAll('.ten-bar-xl [data-simbolo]').forEach((b) => { out.barras[b.dataset.simbolo] = rgb(b.style.getPropertyValue('--g')); });
  pane.querySelectorAll('.ten-row[data-simbolo]').forEach((b) => { out.filas[b.dataset.simbolo] = rgb(b.style.getPropertyValue('--g')); });
  return out;
});
const hsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)), l };
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test.describe('Color por empresa en Cartera', () => {
  test('las empresas de la tabla llevan su color de marca y se leen como tales', async ({ cmPage: page }) => {
    await abrir(page);
    const c = (await colores(page)).leyenda;
    const h = (s) => hsl(c[s]);
    expect(h('MELI').h).toBeGreaterThan(40); expect(h('MELI').h).toBeLessThan(65);     // amarillo
    expect(h('NU').h).toBeGreaterThan(265); expect(h('NU').h).toBeLessThan(295);       // violeta
    expect(h('V').h).toBeGreaterThan(205); expect(h('V').h).toBeLessThan(235);         // azul
    expect(h('MU').h).toBeGreaterThan(215); expect(h('MU').h).toBeLessThan(245);       // azul
    expect(h('MA').h < 12 || h('MA').h > 350).toBe(true);                              // rojo
    // MU sigue leyéndose como azul oscuro frente al azul de V: menos luminoso, pero se aclara lo justo para brillar sobre fondo oscuro.
    expect(h('MU').l).toBeLessThan(h('V').l - .08);
    expect(h('MU').l).toBeGreaterThan(.4);
    expect(dist(c.V, c.MU)).toBeGreaterThan(60);
  });

  test('el tipo de activo ya no es el color: los CEDEAR sin marca no comparten tono y todas las posiciones se distinguen', async ({ cmPage: page }) => {
    await abrir(page);
    const c = (await colores(page)).leyenda;
    const ceds = ['AAA', 'BBB', 'CCC'].map((s) => c[s]);
    for (let i = 0; i < ceds.length; i++) for (let j = i + 1; j < ceds.length; j++) expect(dist(ceds[i], ceds[j])).toBeGreaterThan(60);
    const claves = Object.keys(c).filter((k) => k !== 'Otros');
    for (let i = 0; i < claves.length; i++) for (let j = i + 1; j < claves.length; j++) expect(dist(c[claves[i]], c[claves[j]]), `${claves[i]} vs ${claves[j]}`).toBeGreaterThan(30);
    expect(c.Otros).toEqual([128, 146, 170]);   // "Otros" queda gris
  });

  test('el mismo símbolo lleva el mismo color en leyenda, barras y filas, en las dos vistas y al reabrir', async ({ cmPage: page }) => {
    await abrir(page);
    const a = await colores(page);
    for (const s of ['MELI', 'V', 'MU', 'AAA', 'DDD']) {
      expect(a.barras[s], 'barras ' + s).toEqual(a.leyenda[s]);
      expect(a.filas[s], 'filas ' + s).toEqual(a.leyenda[s]);
    }
    await page.locator('#cov-pane-tenencias .ten-dona .ten-orden-chip[data-dona="acciones"]').click();
    await expect(page.locator('#cov-pane-tenencias .ten-dona .ten-orden-chip[data-dona="acciones"]')).toHaveAttribute('aria-pressed', 'true');
    const b = (await colores(page)).leyenda;
    for (const s of ['MELI', 'V', 'MU', 'AAA']) expect(b[s], 'vista acciones ' + s).toEqual(a.leyenda[s]);
    // Reabrir el overlay: mismo símbolo, mismo color.
    await page.evaluate(() => CarteraOverlay.close && CarteraOverlay.close());
    await page.evaluate(() => CarteraOverlay.open());
    await expect(page.locator('#cov-pane-tenencias .ten-dona canvas')).toBeVisible();
    const c = (await colores(page)).leyenda;
    for (const s of ['MELI', 'V', 'MU', 'AAA', 'BBB']) expect(c[s], 'reabierto ' + s).toEqual(a.leyenda[s]);
  });

  test('la ficha y la corona del holograma toman el color de la empresa', async ({ cmPage: page }) => {
    await abrir(page);
    const c = (await colores(page)).leyenda;
    await page.locator('#cov-pane-tenencias .ten-dona-item[data-id="NU"]').click();
    await expect(page.locator('#cov-pane-tenencias .ten-dona-ficha .ten-ficha-h b')).toHaveText('NU');
    const ficha = await page.locator('#cov-pane-tenencias .ten-dona-ficha').evaluate((e) => e.style.getPropertyValue('--a'));
    const m = ficha.match(/\d+/g).map(Number);
    expect(dist(m, c.NU)).toBeLessThan(3);
  });
});
