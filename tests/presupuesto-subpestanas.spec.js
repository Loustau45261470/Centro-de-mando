// Presupuesto en subpestañas: arriba siempre mes y total; abajo una parte por vez. No se pierde ningún bloque ni el lugar al guardar. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

for (const w of [1397, 390]) test(`${w} px: cada parte en su subpestaña, y al guardar se queda en la misma`, async ({ cmPage: page, consoleErrors }) => {
  await page.setViewportSize({ width: w, height: 844 });
  await page.evaluate(() => {
    const mk = getActiveDate().slice(0, 7);
    S.budgets = { [mk]: { fixed: Array.from({ length: 6 }, (_, i) => ({ id: 'f' + i, name: 'Fijo ' + i, category: 'food', v1: 10000 + i, v2: 1, v3: 1, unit: '' })), reserved: [{ id: 'r1', name: 'Reserva', category: 'study', amount: 20000 }], seasonal: [] } };
    S.seasonals = [{ id: 's1', name: 'Regalo', month: +mk.slice(5), amount: 5000, category: 'food' }];
    S.transactions = [{ id: 't1', type: 'expense', currency: 'ARS', date: getActiveDate(), amount: 9000, category: 'food', name: 'x' }];
    switchTab('finanzas', document.querySelector('[data-tab="finanzas"]')); renderBudget(); openBudgetOverlay('presupuestos');
  });
  const ov = page.locator('#ov-budget'), sub = (k) => ov.locator(`#budgetSubs [data-sub="${k}"]`);
  await expect(ov).toHaveClass(/show/);
  const ver = { resumen: '.budget-cmp-row', fijos: '#vxFijo', reservados: '#vxReservados', estacionales: '#vxEstacionales' };
  for (const k of Object.keys(ver)) {
    if (k !== 'resumen') await sub(k).click();   // arranca en Resumen
    await expect(sub(k)).toHaveAttribute('aria-pressed', 'true');
    for (const [o, sel] of Object.entries(ver)) await expect(ov.locator(sel).first())[o === k ? 'toBeVisible' : 'toBeHidden']();
    await expect(ov.locator('.budget-total-num')).toBeVisible();
    await expect(ov.locator('#bsum-trend-ov'))[k === 'resumen' ? 'toBeVisible' : 'toBeHidden']();
    await expect(ov.locator('#budgetCatSel'))[k === 'estacionales' ? 'toBeHidden' : 'toBeVisible']();
    expect(await ov.locator('.cm-ov-body').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    if (process.env.CAP) { await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.CAP}/${k}-${w}.png` }); }
  }
  await sub('reservados').click();
  await expect(ov.locator('#vxEstMes')).toBeVisible();   // los estacionales de este mes van con los reservados
  await page.evaluate(() => openBudgetReserved());
  await page.evaluate(() => { document.getElementById('budgetReservedName').value = 'Otra'; document.getElementById('budgetReservedAmount').value = '3000'; saveBudgetReserved(); });
  await expect(sub('reservados')).toHaveAttribute('aria-pressed', 'true');
  await expect(ov.locator('#vxReservados .vx-r')).toHaveCount(2);
  await sub('fijos').click();
  await expect.poll(() => page.evaluate(() => { const c = document.querySelector('#ov-budget #vxCv'); return !!c && c.width > 20 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0); })).toBe(true);   // el anillo se dibuja aunque estuviera oculto
  expect(consoleErrors).toEqual([]);
});
