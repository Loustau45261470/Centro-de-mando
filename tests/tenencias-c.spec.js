// «Mis tenencias», variante C (tenencias.js + tenencias-graficos.js): grupos, órdenes con inversión, banda Hoy, subtotales,
// gráfico de barras, gráfico de precio con tus compras (serie de /cartera/serie mockeada) y su respaldo ante 404, y celular.
// Datos inventados acá mismo: nunca posiciones reales. El Worker en vivo se mockea caído y tenencias.json sirve el fixture.
'use strict';
const { test, expect } = require('./support/fixtures');
const { subpestana } = require('./support/tenencias-ui');

const soloRuidoDeRed = (errores) => errores.filter((e) => !/Failed to load resource/.test(e));

const pos = (simbolo, tipo, valorizado, dia, extra) => ({
  simbolo, descripcion: 'Posición de prueba ' + simbolo, tipo, cantidad: 100, comprometido: 0, precio: valorizado / 100,
  variacionDiariaPct: dia, variacionPct: 0.5, valorizado, ppc: valorizado / 100, ppcConfianza: 'alta', rendimientoPct: 0, rendimientoMonto: 0, lotes: [], ...extra,
});
const TENENCIAS = [
  // costo 120.000 (60 a 1.000 + 40 a 1.500) → +25 %
  pos('AAA', 'CEDEARS', 150000, 2.0, { precio: 1500, ppc: 1200, rendimientoMonto: 30000, rendimientoPct: 25, variacionPct: 1.0,
    lotes: [{ fecha: '2026-03-10', cantidad: 60, precio: 1000 }, { fecha: '2026-06-15', cantidad: 40, precio: 1500 }] }),
  // costo 110.000 → −9,09 %
  pos('BBB', 'ACCIONES', 100000, -1.0, { precio: 1000, ppc: 1100, rendimientoMonto: -10000, rendimientoPct: -9.09, variacionPct: -2.0,
    lotes: [{ fecha: '2026-05-05', cantidad: 100, precio: 1100 }] }),
  pos('CCC', 'CEDEARS', 50000, 0, { ppc: null, rendimientoMonto: null, rendimientoPct: null, variacionPct: null }),
  pos('BONO', 'TIT. PUBLICOS', 200000, 0.5, { rendimientoMonto: 20000, rendimientoPct: 11.11, ppc: 1800, variacionPct: 0.3 }),
  pos('FCI1', 'FCI', 80000, 0.1, { rendimientoMonto: 1000, rendimientoPct: 1.27, ppc: 790 }),
];
const FIXTURE = { generado: '2026-10-19T11:00:00Z', totales: { valorizado: 580000, variacionPct: 0 }, tenencias: TENENCIAS };
// $ del día honesto: valorizado − valorizado / (1 + v/100)
const diaMonto = (v, d) => v - v / (1 + d / 100);
const moneda = (n) => (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('es-AR', { maximumFractionDigits: 0 });

// Serie inventada de AAA: un cierre por día; el 10/03 cierra a 1.000 y el 15/06 a 1.500 (los días de sus compras).
function serieAAA() {
  const puntos = [], t0 = Date.UTC(2026, 1, 8), t1 = Date.UTC(2026, 11, 8), a = Date.UTC(2026, 2, 10), b = Date.UTC(2026, 5, 15);
  for (let t = t0; t <= t1; t += 864e5) {
    const c = t <= a ? 900 + 100 * (t - t0) / (a - t0) : t <= b ? 1000 + 500 * (t - a) / (b - a) : 1500 + 20 * Math.sin((t - b) / 864e5 / 9);
    puntos.push({ fecha: new Date(t).toISOString().slice(0, 10), cierre: Math.round(c * 100) / 100 });
  }
  return { simbolo: 'AAA', mercado: 'bcba', desde: '2026-02-08', hasta: '2026-12-08', fuente: 'IOL', ajuste: 'sinAjustar', generado: '2026-12-08T20:00:00Z', puntos };
}

async function abrir(page, fx = FIXTURE) {
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
  const pedidosSerie = [];
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/datos/tenencias.json', (r) => r.request().method() === 'OPTIONS'
    ? r.fulfill({ status: 204, headers: CORS })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(fx) }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/cartera/serie**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(r.request().url()), sim = u.searchParams.get('simbolo');
    pedidosSerie.push({ sim, desde: u.searchParams.get('desde'), auth: r.request().headers().authorization });
    if (sim === 'AAA') return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(serieAAA()) });
    return r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: 'sin_serie' }) });
  });
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; });
  await page.evaluate(() => CarteraOverlay.open());
  await subpestana(page, 'posiciones');
  await expect(page.locator('#cov-pane-tenencias .ten-row[data-simbolo]').first()).toBeVisible();
  return pedidosSerie;
}
const pane = (page) => page.locator('#cov-pane-tenencias');
const fila = (page, sim) => page.locator(`#cov-pane-tenencias .ten-row[data-simbolo="${sim}"]`);
// símbolos de cada tarjeta de grupo, en el orden en que se ven
const grupos = (page) => page.$$eval('#cov-pane-tenencias .ten-card', (cs) => cs.filter((c) => c.querySelector('.ten-grupo-t'))
  .map((c) => [c.querySelector('.ten-grupo-t').textContent.trim(), [...c.querySelectorAll('.ten-row[data-simbolo]')].map((r) => r.dataset.simbolo)]));

test.describe('Mis tenencias (variante C)', () => {
  test('grupos correctos con subtotales; orden por día con inversión y lo que no tiene dato al final', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    expect(await grupos(page)).toEqual([['CEDEARs y acciones', ['AAA', 'BBB', 'CCC']], ['Bonos y letras', ['BONO']], ['Otros', ['FCI1']]]);
    // subtotal de CEDEARs y acciones: 300.000; ganancia 20.000 sobre 230.000 = +8,70 %; hoy (2.941,18 − 1.010,10) / (300.000 − 1.931,07)
    const g = pane(page).locator('.ten-grupo-lbl:has(.ten-grupo-t)').first();   // la primera .ten-grupo-lbl es el título de la dona
    await expect(g.locator('.ten-grupo-val')).toHaveText('$300.000');
    await expect(g.locator('.ten-grupo-gan')).toHaveText('+8.70% · +$20.000');
    const h = diaMonto(150000, 2) + diaMonto(100000, -1);
    await expect(g.locator('.ten-grupo-hoy')).toHaveText('+' + (h / (300000 - h) * 100).toFixed(2) + '%');

    // Día: AAA (+2) · CCC (0) · BBB (−1); tocar otra vez invierte: BBB · CCC · AAA
    await pane(page).locator('.ten-orden-chip[data-orden="dia"]').click();
    expect((await grupos(page))[0][1]).toEqual(['AAA', 'CCC', 'BBB']);
    await pane(page).locator('.ten-orden-chip[data-orden="dia"]').click();
    expect((await grupos(page))[0][1]).toEqual(['BBB', 'CCC', 'AAA']);
    await expect(pane(page).locator('.ten-orden-chip[data-orden="dia"]')).toHaveClass(/asc/);
    // Rendimiento desde el encabezado: CCC no tiene precio de compra → al final en las dos direcciones
    await pane(page).locator('.ten-hdr-o[data-orden="rendimiento"]').first().click();
    expect((await grupos(page))[0][1]).toEqual(['AAA', 'BBB', 'CCC']);
    await pane(page).locator('.ten-hdr-o[data-orden="rendimiento"]').first().click();
    expect((await grupos(page))[0][1]).toEqual(['BBB', 'AAA', 'CCC']);
    // sin agrupar: una sola lista
    await pane(page).locator('.ten-agrupar-ck').uncheck();
    expect((await grupos(page)).map(([t]) => t)).toEqual(['Todas las posiciones']);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('subtotal: una posición con costo 0 no entra en la ganancia del grupo (misma regla que la dona)', async ({ cmPage: page, consoleErrors }) => {
    const fx = { ...FIXTURE, tenencias: [...TENENCIAS, pos('REG', 'CEDEARS', 10000, 0, { ppc: 1, rendimientoMonto: 10000 })] };
    await abrir(page, fx);
    const g = pane(page).locator('.ten-grupo-lbl:has(.ten-grupo-t)').first();
    await expect(g.locator('.ten-grupo-val')).toHaveText('$310.000');
    await expect(g.locator('.ten-grupo-gan')).toHaveText('+8.70% · +$20.000');
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });
  test('banda Hoy: suben/bajan, mejor/peor y el $ del día = valorizado − valorizado/(1+v)', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    const banda = pane(page).locator('.ten-hoy');
    await expect(banda.locator('.ten-hoy-cuenta')).toHaveText('3 suben · 1 bajan · 1 sin cambio');
    await expect(banda.locator('.ten-hoy-mejor')).toHaveText('AAA +2.00%');
    await expect(banda.locator('.ten-hoy-peor')).toHaveText('BBB -1.00%');
    const h = diaMonto(150000, 2) + diaMonto(100000, -1) + diaMonto(50000, 0) + diaMonto(200000, 0.5) + diaMonto(80000, 0.1);
    expect(Math.round(h)).toBe(3006);   // 2.941,18 − 1.010,10 + 0 + 995,02 + 79,92
    await expect(banda.locator('.ten-hoy-monto')).toHaveText('+' + moneda(h));
    await expect(banda.locator('.ten-hoy-pct')).toHaveText('+' + (h / (580000 - h) * 100).toFixed(2) + '%');
    await expect(banda.locator('.ten-hoy-leds i')).toHaveCount(5);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('barras: cinco medidas, se transforman en el lugar y tocar una barra abre su fila', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    await subpestana(page, 'comparativa');
    await expect(pane(page).locator('.ten-bar-col')).toHaveCount(5);
    await expect(pane(page).locator('[data-metrica]')).toHaveCount(5);
    await expect(pane(page).locator('.ten-bar-col[data-simbolo="CCC"]')).toHaveAttribute('data-valor', '');   // sin precio de compra: sin dato
    await pane(page).locator('[data-metrica="dia"]').click();
    await expect(pane(page).locator('.ten-bar-col[data-simbolo="AAA"]')).toHaveAttribute('data-valor', '2');
    await expect(pane(page).locator('.ten-bar-col[data-simbolo="BBB"] .ten-bar-b')).toHaveClass(/neg/);
    await expect(pane(page).locator('.ten-bar-t')).toContainText('día');
    // en el celular las barras son horizontales (.ten-bar-hr); en escritorio, verticales (.ten-bar-col)
    await pane(page).locator((page.viewportSize().width <= 640 ? '.ten-bar-hr' : '.ten-bar-col') + '[data-simbolo="BONO"]').click();
    await expect(fila(page, 'BONO')).toHaveAttribute('aria-expanded', 'true');
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('gráfico de precio: compras en su fecha y precio, globito con precio pagado y % de hoy; caché por símbolo', async ({ cmPage: page, consoleErrors }) => {
    // el anillo de cada compra late (cambia de tamaño): sin movimiento, el hover no espera a un elemento que nunca queda quieto
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const pedidos = await abrir(page);
    await fila(page, 'AAA').click();
    const graf = pane(page).locator('.ten-precio');
    await expect(graf.locator('.ten-compra')).toHaveCount(2);
    expect(pedidos[0]).toMatchObject({ sim: 'AAA', desde: '2026-02-08', auth: 'Bearer token-de-prueba' });   // 30 días antes de la primera compra
    await expect(graf.locator('.ten-precio-r[data-rango="Máx"]')).toHaveClass(/on/);
    await expect(graf.locator('.ten-precio-nota')).toContainText('Cierres diarios de IOL, sin ajustar');
    // cada compra cae sobre la línea de precio en su fecha (la serie cierra justo a su precio esos días)
    const geo = await graf.evaluate((el) => {
      const d = el.querySelector('.ten-precio-line').getAttribute('d'), pts = [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
      return [...el.querySelectorAll('.ten-compra')].map((g) => { const [, x, y] = /translate\(([\d.]+),([\d.]+)\)/.exec(g.getAttribute('transform')).map(Number);
        const p = pts.reduce((a, q) => (Math.abs(q[0] - x) < Math.abs(a[0] - x) ? q : a)); return { fecha: g.dataset.fecha, precio: +g.dataset.precio, dx: Math.abs(p[0] - x), dy: Math.abs(p[1] - y) }; });
    });
    expect(geo.map((g) => [g.fecha, g.precio])).toEqual([['2026-03-10', 1000], ['2026-06-15', 1500]]);
    for (const g of geo) { expect(g.dx).toBeLessThan(1.6); expect(g.dy).toBeLessThan(1.6); }
    // globito de la compra del 10/03: pagó 1.000; hoy 1.500 → (1.500 − 1.000) / 1.000 = +50,0 %
    await graf.locator('.ten-compra[data-fecha="2026-03-10"]').hover();
    const tip = graf.locator('.ten-precio-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Compra · 10/03/26');
    await expect(tip).toContainText('60 a $1.000');
    await expect(tip).toContainText('+50.0%');
    await graf.locator('.ten-compra[data-fecha="2026-06-15"]').hover();
    await expect(tip).toContainText('0.0%');
    // cruz: fuera de las compras muestra fecha y cierre
    const box = await graf.locator('svg').boundingBox();
    await page.mouse.move(box.x + box.width * .85, box.y + box.height * .5, { steps: 4 });
    await expect(tip).toContainText('Cierre');
    // cerrar y volver a abrir no repite el pedido
    await fila(page, 'AAA').click(); await fila(page, 'AAA').click();
    await expect(graf.locator('.ten-compra')).toHaveCount(2);
    expect(pedidos.filter((p) => p.sim === 'AAA')).toHaveLength(1);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('sin serie (404): mensaje claro y, de respaldo, tus compras contra el precio de hoy; nada inventado', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    await fila(page, 'BBB').click();
    const graf = pane(page).locator('.ten-precio');
    await expect(graf.locator('.ten-precio-msg')).toContainText('IOL no tiene la serie de precios de este activo');
    await expect(graf.locator('.ten-precio-resp svg circle')).toHaveCount(1);   // su única compra
    await expect(graf.locator('.ten-precio-line')).toHaveCount(0);
    // lo de siempre sigue en el detalle
    await expect(pane(page).locator('.ten-detail .ten-lotes-lbl').first()).toHaveText('Historial de compras');
    await expect(pane(page).locator('.ten-detail .ten-lote-vs').last()).toHaveText('-9.09%');   // (1.000 − 1.100) / 1.100
    await expect(pane(page).locator('.ten-venta-btn[data-simbolo="BBB"]')).toBeVisible();
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('a 390: sin scroll horizontal; día y semana a la vista debajo del ticker; barras horizontales', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    await expect(fila(page, 'AAA').locator('.ten-mv-d')).toBeVisible();
    await expect(fila(page, 'AAA').locator('.ten-mv-d')).toHaveText('Día +2.00%');
    await expect(fila(page, 'AAA').locator('.ten-mv-s')).toBeVisible();
    await expect(fila(page, 'AAA').locator('.ten-mv-s')).toHaveText('Sem +1.00%');
    await expect(fila(page, 'CCC').locator('.ten-mv-s')).toHaveText('Sem —');
    for (const k of ['composicion', 'comparativa']) {
      await subpestana(page, k);
      if (k === 'comparativa') await expect(pane(page).locator('.ten-bar-hr').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
    await subpestana(page, 'posiciones');
    await fila(page, 'AAA').click();
    await expect(pane(page).locator('.ten-precio .ten-compra')).toHaveCount(2);
    const m = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth - window.innerWidth }));
    expect(m.pagina).toBeLessThanOrEqual(0);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });
});
