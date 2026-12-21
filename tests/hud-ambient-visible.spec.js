// Fondo animado (hud-ambient.js): oculto no dibuja ni pregunta su tamaño cada segundo (forzaba el layout de toda la página, 21/12);
// al volver a verse arranca solo y al ocultarse se detiene.
const { test, expect } = require('./support/fixtures');

test('hud-ambient: oculto no dibuja ni lee offsetWidth; visible dibuja', async ({ cmPage: page, consoleErrors }) => {
  await page.evaluate(() => {
    const cv = document.getElementById('hud-ambient');
    window.__hud = { draws: 0, lecturas: 0 };
    const p = CanvasRenderingContext2D.prototype, cr = p.clearRect;
    p.clearRect = function () { if (this.canvas === cv) window.__hud.draws++; return cr.apply(this, arguments); };
    const g = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth').get;
    Object.defineProperty(cv, 'offsetWidth', { get() { window.__hud.lecturas++; return g.call(this); } });
    cv.style.display = 'none';
  });
  await page.waitForTimeout(600);
  const a = await page.evaluate(() => ({ ...window.__hud }));
  await page.waitForTimeout(2200);
  const b = await page.evaluate(() => ({ ...window.__hud }));
  expect(b.draws - a.draws, 'oculto no dibuja').toBe(0);
  expect(b.lecturas, 'no pregunta su tamaño').toBe(0);

  await page.evaluate(() => { document.getElementById('hud-ambient').style.display = 'block'; });
  await expect.poll(() => page.evaluate(() => window.__hud.draws), { timeout: 5000 }).toBeGreaterThan(b.draws + 5);

  await page.evaluate(() => { document.getElementById('hud-ambient').style.display = 'none'; });
  await page.waitForTimeout(600);
  const c = await page.evaluate(() => window.__hud.draws);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__hud.draws), 'se detiene al ocultarse').toBe(c);
  expect(consoleErrors).toEqual([]);
});
