// La vista de "Cartera actual" no se mueve al pasar el mouse por la dona (ni al tocar una porción en el celular):
// la ficha de la porción reserva el mismo alto que la línea de ayuda, así la altura de la columna no cambia y el
// navegador no corrige el scroll del overlay. Datos inventados; mismo montaje que cartera-dona.spec.js.
'use strict';
const { test, expect } = require('./support/fixtures');

const pos = (simbolo, tipo, valorizado, gan) => ({
  simbolo, descripcion: 'Posición de prueba ' + simbolo, tipo, cantidad: 1, comprometido: 0, precio: valorizado,
  variacionDiariaPct: 1.2, variacionPct: 0, valorizado, ppc: valorizado - gan, ppcConfianza: 'alta', rendimientoPct: 0, rendimientoMonto: gan, lotes: [],
});
const TENENCIAS = [
  pos('AAA', 'CEDEARS', 300000, 40000), pos('BBB', 'CEDEARS', 200000, -20000), pos('CCC', 'CEDEARS', 150000, 10000),
  pos('DDD', 'ACCIONES', 120000, 5000), pos('EEE', 'CEDEARS', 80000, -3000), pos('FFF', 'CEDEARS', 60000, 9000),
  // varias menores al 2 %: la ficha de "Otros" trae filas
  pos('G01', 'CEDEARS', 6000, 100), pos('G02', 'CEDEARS', 5000, 100), pos('G03', 'CEDEARS', 4000, 100), pos('G04', 'CEDEARS', 4000, -100),
  pos('G05', 'CEDEARS', 3000, 100), pos('G06', 'CEDEARS', 3000, 100), pos('G07', 'CEDEARS', 3000, 100), pos('G08', 'CEDEARS', 2000, 100),
  pos('BONO', 'TIT. PUBLICOS', 100000, 2000),
];
const fixture = { generado: '2026-10-19T11:00:00Z', totales: { valorizado: TENENCIAS.reduce((a, t) => a + t.valorizado, 0), variacionPct: 0 }, tenencias: TENENCIAS };

async function abrir(page) {
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/datos/tenencias.json', (r) => r.request().method() === 'OPTIONS'
    ? r.fulfill({ status: 204, headers: CORS })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(fixture) }));
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; });
  await page.evaluate(() => CarteraOverlay.open());
  await expect(page.locator('#cov-pane-tenencias .ten-dona canvas')).toBeVisible();
}

// Mide el canvas y el scroll del contenedor que lo scrollea.
const medir = (page) => page.evaluate(() => {
  const cv = document.querySelector('#cov-pane-tenencias .ten-dona canvas');
  let sc = cv.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  const ley = document.querySelector('#cov-pane-tenencias .ten-dona-leyenda').getBoundingClientRect().top;
  return { top: cv.getBoundingClientRect().top, ley, scroll: sc ? sc.scrollTop : 0, hay: !!sc };
});

for (const [nombre, viewport] of [['escritorio 1890x908', { width: 1890, height: 908 }], ['celular 390', { width: 390, height: 844 }]]) {
  test(`la vista no se mueve al pasar por la dona, entrar, salir o cambiar de porción (${nombre})`, async ({ cmPage: page }) => {
    test.setTimeout(60000);
    await page.setViewportSize(viewport);
    await abrir(page);
    // Scroll como en el video: la fila de chips casi en el borde superior.
    await page.evaluate(() => {
      const cv = document.querySelector('#cov-pane-tenencias .ten-dona canvas');
      let sc = cv.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      const chips = document.querySelector('#cov-pane-tenencias .ten-dona-ctl');
      if (sc) sc.scrollTop += chips.getBoundingClientRect().top - sc.getBoundingClientRect().top - 6;
    });
    await page.waitForTimeout(400);
    const base = await medir(page);
    expect(base.hay).toBe(true);
    const box = await page.locator('#cov-pane-tenencias .ten-dona canvas').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2, R = Math.min(box.width, box.height) / 2;
    const maxDelta = { top: 0, ley: 0, scroll: 0 }, vistas = new Set();
    const mirar = async () => {
      const m = await medir(page);
      maxDelta.top = Math.max(maxDelta.top, Math.abs(m.top - base.top)); maxDelta.ley = Math.max(maxDelta.ley, Math.abs(m.ley - base.ley)); maxDelta.scroll = Math.max(maxDelta.scroll, Math.abs(m.scroll - base.scroll));
    };
    // Recorre la dona en vueltas (anillo exterior e interior) y sale por un costado.
    for (const f of [.8, .86, .9, .78]) {
      for (let a = 0; a < 360; a += 12) {
        const x = cx + Math.cos(a * Math.PI / 180) * R * f, y = cy + Math.sin(a * Math.PI / 180) * R * f;
        await page.mouse.move(x, y);
        vistas.add(await page.evaluate(() => document.querySelector('#cov-pane-tenencias .ten-dona-ficha b')?.textContent || '(ayuda)'));
        await mirar();
      }
    }
    await page.mouse.move(box.x + 2, box.y + 2); await mirar();   // fuera de la dona
    await page.waitForTimeout(300); await mirar();
    expect(vistas.size).toBeGreaterThan(3);                // pasó por varias porciones y por la ayuda
    expect(vistas.has('(ayuda)')).toBe(true);
    const msg = JSON.stringify(maxDelta);
    expect(maxDelta.top, msg).toBeLessThanOrEqual(1);
    expect(maxDelta.ley, msg).toBeLessThanOrEqual(1);
    expect(maxDelta.scroll, msg).toBeLessThanOrEqual(1);
  });
}

test('la ficha de "Otros" (con filas) no cambia el alto de la columna: scrollea por dentro', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 1890, height: 908 });
  await abrir(page);
  const alto = () => page.locator('#cov-pane-tenencias .ten-dona-ficha').evaluate((e) => e.offsetHeight);
  const reposo = await alto();
  await page.locator('#cov-pane-tenencias .ten-dona-item[data-id="Otros"]').click();
  await expect(page.locator('#cov-pane-tenencias .ten-dona-ficha .ten-ficha-h b')).toHaveText('Otros');
  expect(Math.abs(await alto() - reposo)).toBeLessThanOrEqual(1);
  await page.locator('#cov-pane-tenencias .ten-dona-item[data-id="AAA"]').click();
  await expect(page.locator('#cov-pane-tenencias .ten-dona-ficha .ten-ficha-h b')).toHaveText('AAA');
  expect(Math.abs(await alto() - reposo)).toBeLessThanOrEqual(1);
});

for (const [nombre, viewport] of [['escritorio', { width: 1890, height: 908 }], ['celular', { width: 390, height: 844 }]]) {
  test(`una ficha normal entra entera en el alto reservado, sin barra interna (${nombre})`, async ({ cmPage: page }) => {
    await page.setViewportSize(viewport);
    await abrir(page);
    const ficha = page.locator('#cov-pane-tenencias .ten-dona-ficha');
    for (const id of ['AAA', 'BBB', 'BONO']) {
      await page.locator(`#cov-pane-tenencias .ten-dona-item[data-id="${id}"]`).click();
      await expect(ficha.locator('.ten-ficha-h b')).toHaveText(id);
      const m = await ficha.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
      expect(m.sh, JSON.stringify(m)).toBeLessThanOrEqual(m.ch + 1);
    }
  });
}
