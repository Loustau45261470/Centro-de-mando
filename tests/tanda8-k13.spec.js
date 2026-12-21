// Tanda 8 · K13 — borde «B suave»: el brillo gira SOLO en la tarjeta con mouse/foco/toque; nunca en todas; sin giro con reduced-motion.
// Con T8_SHOTS=<carpeta> guarda una captura de la tarjeta con hover (390 o 1280 según el proyecto).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.T8_SHOTS || '';
const girando = page => page.evaluate(() => document.getAnimations()
  .filter(a => a.animationName === 'card-borde-giro' && a.playState === 'running')
  .map(a => a.effect.target.id || a.effect.target.className));
// El giro va en el ::before de la tarjeta (capa propia): subtree:true incluye las animaciones de sus pseudo-elementos.
const hayGiro = el => el.evaluate(e => e.getAnimations({ subtree: true }).some(a => a.animationName === 'card-borde-giro'));

async function dosTarjetas(page) {
  await page.click('.nav-btn[data-tab="salud"]');
  const cards = page.locator('#tab-salud.active .card:visible');
  await expect.poll(() => cards.count()).toBeGreaterThan(1);
  return [cards.nth(0), cards.nth(1)];
}

test('K13 · con hover gira el brillo en esa tarjeta y no en otra', async ({ cmPage: page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  const [a, b] = await dosTarjetas(page);
  await a.scrollIntoViewIfNeeded();
  const antes = await a.evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
  await expect.poll(() => hayGiro(a)).toBe(false);                 // quieta sin hover
  // La pestaña recién abierta todavía puede desplazarse (entrada) y sacar la tarjeta de abajo del mouse: se vuelve a apoyar el mouse en cada intento.
  await expect.poll(async () => { await a.hover(); return hayGiro(a); }).toBe(true);   // gira con hover
  expect(await hayGiro(b)).toBe(false);                            // la otra no
  expect((await girando(page)).length).toBe(1);                    // un solo elemento animado
  const ang = async () => a.evaluate(e => getComputedStyle(e, '::before').getPropertyValue('--card-ang'));
  const a0 = await ang();
  await expect.poll(ang).not.toBe(a0);                             // el ángulo avanza de verdad
  // 2 vueltas y queda quieto: girar sin fin repintaba la tarjeta en cada cuadro mientras el mouse descansaba encima (lentitud 21/12)
  expect(await a.evaluate(e => e.getAnimations({ subtree: true }).find(x => x.animationName === 'card-borde-giro').effect.getTiming().iterations)).toBe(2);
  expect(await a.evaluate(e => getComputedStyle(e, '::before').backgroundClip)).toContain('border-area');
  // Rendimiento (21/12): el aro anima en un ::before con capa propia; el fondo de la tarjeta no se anima (repintaba todo su contenido en cada cuadro).
  expect(await a.evaluate(e => e.getAnimations().some(x => x.animationName === 'card-borde-giro'))).toBe(false);
  expect(await a.evaluate(e => getComputedStyle(e, '::before').willChange)).toContain('transform');
  const despues = await a.evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
  expect(despues).toEqual(antes);                                  // no cambia el tamaño
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await a.screenshot({ path: path.join(SHOTS, `k13-${page.viewportSize().width}.png`) }); }
  await b.hover();
  await expect.poll(() => hayGiro(a)).toBe(false);                 // al irse el mouse se apaga
  await expect.poll(() => hayGiro(b)).toBe(true);
});

test('K13 · con reduced-motion no hay animación', async ({ cmPage: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const [a] = await dosTarjetas(page);
  await a.hover();
  await expect.poll(() => a.evaluate(e => e.matches(':hover'))).toBe(true);
  await expect.poll(async () => (await girando(page)).length).toBe(0);
  expect(await hayGiro(a)).toBe(false);
});
