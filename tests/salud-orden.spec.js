// Salud: Dieta y Suplementos a la misma altura; Vencimientos al final, abajo de los dos.
'use strict';
const { test, expect } = require('./support/fixtures');

for (const ancho of [1397, 390]) {
  test(`${ancho} px: Dieta y Suplementos a la par y Vencimientos al último`, async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.click('.nav-btn[data-tab="salud"]');
    await expect(page.locator('#sp-card')).toBeVisible();
    await expect(page.locator('#t7j10-card')).toBeVisible();
    const caja = (sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, b: r.bottom, w: r.width }; });
    const medir = async () => ({ d: await caja('#t7j10-card'), s: await caja('#sp-card'), v: await caja('#rnotif-card-salud'), e: await caja('#entrenamiento-resumen-card'), b: await caja('#bienestar-card') });
    await expect.poll(async () => { const m = await medir(); return ancho > 800 ? Math.abs(m.d.y - m.s.y) < 2 && m.s.x > m.d.x + m.d.w - 1 : m.s.y >= m.d.b; }).toBe(true);
    const m = await medir();
    expect(m.v.y).toBeGreaterThanOrEqual(Math.max(m.d.b, m.s.b));
    expect(Math.min(m.d.y, m.s.y)).toBeGreaterThanOrEqual(Math.max(m.e.b, m.b.b));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.CAP) { await page.locator('#salud-fila2').scrollIntoViewIfNeeded(); await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.CAP}/salud-${ancho}.png`, fullPage: true }); }
    expect(consoleErrors).toEqual([]);
  });
}
