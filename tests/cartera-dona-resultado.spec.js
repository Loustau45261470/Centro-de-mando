// Dona "reactor" de Cartera (holo-anillos.js + tenencias.js): modo Peso / Resultado, corona de resultado (verde gana,
// roja pierde, alto proporcional al %), posición sin precio de compra neutra, filtro Solo acciones, ficha con el %
// = (valorizado − costo) / costo, sin desborde a 390 y sin los paneles que se sacaron (Ranking, Variación del día).
// Datos inventados acá mismo: nunca las posiciones reales. El Worker en vivo se mockea caído y tenencias.json sirve el fixture.
'use strict';
const { test, expect } = require('./support/fixtures');

const soloRuidoDeRed = (errores) => errores.filter((e) => !/Failed to load resource/.test(e));

// costo = valorizado − rendimientoMonto. Sin ppc no hay costo.
const pos = (simbolo, tipo, valorizado, rendimientoMonto, extra) => ({
  simbolo, descripcion: 'Posición de prueba ' + simbolo, tipo, cantidad: 1, comprometido: 0, precio: valorizado,
  variacionDiariaPct: 0.5, variacionPct: 0, valorizado, ppc: valorizado - rendimientoMonto, ppcConfianza: 'alta',
  rendimientoPct: 0, rendimientoMonto, lotes: [], ...extra,
});
// Total 1.000.000 · Acciones (CEDEARS + ACCIONES) 820.000.
const TENENCIAS = [
  pos('GANA', 'CEDEARS', 400000, 100000),     // costo 300.000 → +33,33 %
  pos('PIERDE', 'ACCIONES', 200000, -50000),  // costo 250.000 → −20,00 %
  pos('CHICA', 'CEDEARS', 120000, 20000),     // costo 100.000 → +20,00 %
  pos('SINCOSTO', 'CEDEARS', 100000, 0, { ppc: null, rendimientoMonto: null, rendimientoPct: null }),
  pos('BONO', 'TIT. PUBLICOS', 180000, 30000), // costo 150.000 → +20,00 %
];
const FIXTURE = { generado: '2026-10-19T11:00:00Z', totales: { valorizado: 1000000, variacionPct: 0 }, tenencias: TENENCIAS };

async function abrir(page, fx = FIXTURE) {
  // Cuadro estático (sin animación): las barras quedan en su alto final y se pueden medir y muestrear.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/datos/tenencias.json', (r) => r.request().method() === 'OPTIONS'
    ? r.fulfill({ status: 204, headers: CORS })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(fx) }));
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; });
  await page.evaluate(() => CarteraOverlay.open());
  await expect(page.locator('#cov-pane-tenencias .ten-dona canvas')).toHaveCount(1);
}
const card = (page) => page.locator('#cov-pane-tenencias .ten-dona');
const chip = (page, sel) => page.locator(`#cov-pane-tenencias .ten-dona .ten-orden-chip${sel}`);
const digitos = (s) => s.replace(/\D/g, '');
const barras = (page) => page.evaluate(() => {
  const cv = document.querySelector('#cov-pane-tenencias .ten-dona canvas');
  // la instancia viva no es global: se lee lo que dibujó a través del canvas (el motor guarda las barras del último cuadro)
  return cv && cv._holo ? JSON.parse(JSON.stringify(cv._holo.estado.barras)) : null;
});
// Color visible de un punto del canvas sobre la barra de una posición (a una fracción de su alto) → [r, g, b] ya pesados por la opacidad.
const pixelBarra = (page, b, frac) => page.evaluate(([b, frac]) => {
  const cv = document.querySelector('#cov-pane-tenencias .ten-dona canvas'), st = cv._holo.estado, dpr = st.dpr;
  const r = b.r0 + b.alto * frac, x = st.W / 2 + Math.cos(b.ang) * r, y = st.H / 2 + Math.sin(b.ang) * r;
  const d = cv.getContext('2d').getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data;
  return [d[0] * d[3] / 255, d[1] * d[3] / 255, d[2] * d[3] / 255];   // getImageData no viene premultiplicado: se pesa por la opacidad
}, [b, frac]);

test.describe('Dona de Cartera: Peso / Resultado', () => {
  test('Resultado: barra verde si gana, roja si pierde, alto proporcional al %; sin costo, sin barra', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    await expect(chip(page, '[data-modo="resultado"]')).toHaveAttribute('aria-pressed', 'true');
    const b = await barras(page);
    expect(Object.keys(b).sort()).toEqual(['BONO', 'CHICA', 'GANA', 'PIERDE']);   // SINCOSTO no tiene barra
    expect(b.GANA.color).toBe('verde');
    expect(b.CHICA.color).toBe('verde');
    expect(b.PIERDE.color).toBe('rojo');
    // alto ∝ |%|: −20 / 33,33 = 0,6 · 20 / 33,33 = 0,6
    expect(b.PIERDE.alto / b.GANA.alto).toBeCloseTo(0.6, 2);
    expect(b.CHICA.alto / b.GANA.alto).toBeCloseTo(0.6, 2);
    // lo dibujado: verde domina en la de ganancia, rojo en la de pérdida
    const [gr, gg] = await pixelBarra(page, b.GANA, .6);
    expect(gg).toBeGreaterThan(gr + 60);
    const [pr, pg] = await pixelBarra(page, b.PIERDE, .6);
    expect(pr).toBeGreaterThan(pg + 60);
    // centro: ganancia de lo que tiene costo (+100.000 sobre 800.000)
    await expect(card(page).locator('.ten-dona-centro-lbl')).toHaveText('Ganancia');
    await expect.poll(async () => digitos(await card(page).locator('.ten-dona-centro-num').innerText())).toBe('100000');
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('costo 0 (ppc 0): no suma al total de ganancia y cuenta como sin precio de compra', async ({ cmPage: page, consoleErrors }) => {
    // Misma regla que la dona (costoDe): sin costo positivo no hay %. Ganancia real 100.000 sobre 800.000 = +12,50 %.
    const fx = { ...FIXTURE, tenencias: [...TENENCIAS, pos('REGALO', 'CEDEARS', 50000, 50000, { ppc: 0 })] };
    await abrir(page, fx);
    const fila = page.locator('#cov-pane-tenencias .ten-gan-fila').first();
    await expect(fila).toContainText('2 sin precio de compra, no entran');
    await expect(fila).toContainText('12.50%');
    expect(digitos(await fila.locator('.mono').innerText())).toContain('100000');
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });
  test('la posición sin costo queda neutra: sin barra, ficha sin %, leyenda "sin costo"', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    const b = await barras(page);
    expect(b.SINCOSTO).toBeUndefined();
    // donde iría su barra no hay ni verde ni rojo
    const ang = await page.evaluate(() => { const st = document.querySelector('#cov-pane-tenencias .ten-dona canvas')._holo.estado; const x = st.rings[0].items.find((i) => i.id === 'SINCOSTO'); return -Math.PI / 2 + (x.a0 + x.a1) / 2; });
    const [r, g] = await pixelBarra(page, { ...b.GANA, ang }, .5);
    expect(Math.abs(r - g)).toBeLessThan(60);
    await expect(card(page).locator('.ten-dona-item[data-id="SINCOSTO"] .ten-dona-res')).toHaveText('sin costo');
    await card(page).locator('.ten-dona-item[data-id="SINCOSTO"]').click();
    const ficha = card(page).locator('.ten-dona-ficha');
    await expect(ficha).toContainText('sin precio de compra');
    await expect(ficha.locator('.ten-ficha-res')).toHaveCount(0);
    await expect(ficha.locator('.ten-ficha-dv')).toHaveCount(0);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('Peso: sin corona, centro con el total; volver a Resultado la trae de nuevo', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    const antes = await barras(page);
    await chip(page, '[data-modo="peso"]').click();
    await expect(chip(page, '[data-modo="peso"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await barras(page)).toEqual({});
    const [r, g] = await pixelBarra(page, antes.GANA, .6);
    expect(g).toBeLessThan(r + 60);   // ya no hay verde de barra donde estaba
    await expect(card(page).locator('.ten-dona-centro-lbl')).toHaveText('Total');
    await expect.poll(async () => digitos(await card(page).locator('.ten-dona-centro-num').innerText())).toBe('1000000');
    await chip(page, '[data-modo="resultado"]').click();
    expect(Object.keys(await barras(page)).sort()).toEqual(['BONO', 'CHICA', 'GANA', 'PIERDE']);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('Solo acciones: el bono sale de la dona y la leyenda; los % se recalculan sobre 820.000', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    await chip(page, '[data-modo="peso"]').click();
    await chip(page, '[data-dona="acciones"]').click();
    await expect(chip(page, '[data-dona="acciones"]')).toHaveAttribute('aria-pressed', 'true');
    const ley = await card(page).locator('.ten-dona-item').evaluateAll((bs) => bs.map((b) => [b.dataset.id, b.querySelector('.ten-dona-pct').textContent]));
    expect(ley).toEqual([['GANA', '48.8%'], ['PIERDE', '24.4%'], ['CHICA', '14.6%'], ['SINCOSTO', '12.2%']]);
    await expect.poll(async () => digitos(await card(page).locator('.ten-dona-centro-num').innerText())).toBe('820000');
    const ids = await page.evaluate(() => document.querySelector('#cov-pane-tenencias .ten-dona canvas')._holo.estado.rings[0].items.map((i) => i.id));
    expect(ids).not.toContain('BONO');
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('ficha: % = (valorizado − costo) / costo, al tocar la leyenda y al pasar el mouse por la dona', async ({ cmPage: page, consoleErrors }, info) => {
    test.skip(info.project.name !== 'chromium-desktop', 'incluye pasar el mouse por la dona: el celular no tiene mouse');
    await abrir(page);
    const ficha = card(page).locator('.ten-dona-ficha');
    await card(page).locator('.ten-dona-item[data-id="PIERDE"]').click();
    await expect(ficha.locator('.ten-ficha-res')).toHaveText('-20.00%');   // (200.000 − 250.000) / 250.000
    await expect(ficha.locator('.ten-ficha-res')).toHaveClass(/text-danger/);
    await expect(ficha.locator('.ten-ficha-dv.dn')).toHaveCount(1);
    await card(page).locator('.ten-dona-item[data-id="PIERDE"]').click();   // tocar otra vez la suelta
    await expect(ficha.locator('.ten-dona-hint')).toBeVisible();
    // pasar el mouse por la porción de GANA (en el medio del aro)
    const p = await page.evaluate(() => {
      const cv = document.querySelector('#cov-pane-tenencias .ten-dona canvas'), st = cv._holo.estado, r = cv.getBoundingClientRect();
      const x = st.rings[0].items.find((i) => i.id === 'GANA'), a = -Math.PI / 2 + (x.a0 + x.a1) / 2, rr = st.RO * .82;
      return [r.left + st.W / 2 + Math.cos(a) * rr, r.top + st.H / 2 + Math.sin(a) * rr];
    });
    await page.mouse.move(p[0], p[1]);
    await expect(ficha.locator('.ten-ficha-h b')).toHaveText('GANA');
    await expect(ficha.locator('.ten-ficha-res')).toHaveText('+33.33%');   // (400.000 − 300.000) / 300.000
    await expect(ficha.locator('.ten-ficha-res')).toHaveClass(/text-ok/);
    await expect(card(page).locator('.ten-dona-centro-lbl')).toHaveText('GANA');
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });

  test('a 390 no hay desborde horizontal; no están el Ranking ni la Variación del día', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    for (const modoId of ['resultado', 'peso']) {
      await chip(page, `[data-modo="${modoId}"]`).click();
      const m = await page.evaluate(() => {
        const c = document.querySelector('#cov-pane-tenencias .ten-dona');
        return { pagina: document.documentElement.scrollWidth - window.innerWidth, tarjeta: c.scrollWidth - c.clientWidth };
      });
      expect(m.pagina).toBeLessThanOrEqual(0);
      expect(m.tarjeta).toBeLessThanOrEqual(0);
    }
    const texto = await card(page).innerText();
    for (const fuera of [/ranking/i, /ganan más/i, /pierden/i, /variación del día/i]) expect(texto).not.toMatch(fuera);
    expect(soloRuidoDeRed(consoleErrors)).toEqual([]);
  });
});
