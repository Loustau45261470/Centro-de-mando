// Objetivos financieros (vara T2): el gráfico es el trazo de luz (canvas propio, ya no Chart.js), con los mismos datos y las mismas funciones.
'use strict';
const { test, expect } = require('./support/fixtures');
const { sembrar } = require('./support/vara-semilla');

test.describe('Objetivos financieros · trazo de luz', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('dibuja el canvas propio (sin Chart.js) y el detalle sale con los datos de cada punto', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => { window.getActiveDate = () => '2026-12-15'; renderFinObjectives(); });
    const cv = cmPage.locator('#fin-objectives-wrap #fin-obj-chart');
    await expect(cv).toBeVisible();
    expect(await cmPage.evaluate(() => !!(window.Chart && Chart.getChart && Chart.getChart(document.getElementById('fin-obj-chart'))))).toBe(false);
    // pinta de verdad: hay píxeles no transparentes
    await expect.poll(() => cv.evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })).toBeGreaterThan(500);
    await cv.evaluate((c) => c.scrollIntoView({ block: 'center' }));
    await cmPage.waitForTimeout(400);
    const b = await cv.boundingBox();
    await cmPage.mouse.move(b.x + 46 + (b.width - 72) * 0.3306, b.y + b.height / 2);   // sobre el punto de ene/26
    const tip = cmPage.locator('#fin-objectives-wrap .fo-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Esperado');
    await expect(tip).toContainText('Obtenido');
    expect(consoleErrors).toEqual([]);
  });

  test('conserva alta, edición y el real contra el esperado', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => { window.getActiveDate = () => '2026-12-15'; renderFinObjectives(); });
    const w = cmPage.locator('#fin-objectives-wrap');
    await expect(w.locator('.law-lag-stat')).toHaveCount(3);
    await expect(w.locator('.law-lag-stat').first()).toContainText('4,8M');   // último registrado (jul/26)
    await w.locator('button', { hasText: '+ Punto' }).click();
    await expect(cmPage.locator('#modal-fin-objective')).toBeVisible();
    await cmPage.keyboard.press('Escape');
    await cmPage.evaluate(() => closeModal('modal-fin-objective'));
    await w.locator('table .icon-btn').first().click();
    await expect(cmPage.locator('#foDate')).not.toHaveValue('');
  });
});

test.describe('390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('sin scroll horizontal', async ({ cmPage }) => {
    await sembrar(cmPage);
    await expect(cmPage.locator('#fin-objectives-wrap #fin-obj-chart')).toBeVisible();
    expect(await cmPage.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });
});
