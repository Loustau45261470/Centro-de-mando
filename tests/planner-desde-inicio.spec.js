// Tarjeta «Planificación del Día» (Vida): crea una actividad de hoy desde ahí y abre el panel en la pestaña Día; las tareas abren en la suya.
'use strict';
const { test, expect } = require('./support/fixtures');

for (const w of [1397, 390]) {
  test(`${w} px: ＋ Actividad crea la de hoy, la tarjeta abre en Día y las tareas en Tareas`, async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: w, height: 844 });
    await page.evaluate(() => {
      switchTab('vida', document.querySelector('[data-tab="vida"]'));
      S.goals = { [getActiveDate()]: Array.from({ length: 14 }, (_, i) => ({ id: 'g' + i, text: 'Meta ' + i, done: false })) };
      renderDayPlanner(); if (typeof renderGoals === 'function') renderGoals();
    });
    const card = page.locator('#dayPlannerCard'), mas = card.getByRole('button', { name: 'Agregar una actividad a hoy' });
    await mas.scrollIntoViewIfNeeded();
    if (process.env.CAP) await card.screenshot({ path: `${process.env.CAP}/tarjeta-${w}.png` });
    expect((await card.evaluate((c) => c.scrollWidth - c.clientWidth))).toBeLessThanOrEqual(1);
    await mas.click();
    await expect(page.locator('#modal-plan-activity')).toHaveClass(/open/);
    await expect(page.locator('#ov-planner.show')).toHaveCount(0);   // el botón no abre además el panel
    await page.evaluate(() => closeModal('modal-plan-activity'));
    await expect(page.locator('#modal-plan-activity')).not.toHaveClass(/open/);
    await card.evaluate((c) => c.click());
    await expect(page.locator('#ov-planner')).toHaveClass(/show/);
    const arriba = () => page.evaluate(() => Math.round(document.getElementById('plov-agenda').getBoundingClientRect().top - document.querySelector('#ov-planner .cm-ov-body').getBoundingClientRect().top));
    await expect(page.locator('#ov-planner .plov-tab.on')).toHaveText('Día');
    await expect(page.locator('#plov-list-dia .pcal-track')).toBeVisible();
    await expect(page.locator('#metas-hoy-card')).toBeHidden();
    await expect.poll(async () => (await arriba()) < 260).toBe(true);   // el calendario, apenas debajo de las pestañas
    const pisa = await page.evaluate(() => { const r = e => e.getBoundingClientRect(), x = r(document.querySelector('#ov-planner .cm-ov-close')), m = r(document.querySelector('#plov-agenda .plov-add')); return m.top < x.bottom && m.bottom > x.top && m.right > x.left && m.left < x.right; });
    expect(pisa).toBe(false);   // la X de cerrar no tapa el botón
    expect(await arriba()).toBeGreaterThanOrEqual(0);
    if (process.env.CAP) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.CAP}/panel-${w}.png` }); }
    const hora = await page.evaluate(() => document.querySelector('#plov-list-dia .pcal-day-scroll').scrollTop);
    await page.evaluate(() => { CMOverlay.close(document.getElementById('ov-planner')); });
    await expect(page.locator('#ov-planner')).not.toHaveClass(/show/);
    await page.locator('#metas-readonly-card').evaluate((c) => c.click());   // desde las tareas abre en Tareas
    await expect(page.locator('#ov-planner')).toHaveClass(/show/);
    await expect.poll(() => page.evaluate(() => document.querySelector('#ov-planner .cm-ov-body').scrollTop)).toBe(0);
    await expect(page.locator('#ov-planner .plov-tab.on')).toHaveText('Tareas');
    await expect(page.locator('#metas-hoy-card')).toBeVisible(); await expect(page.locator('#tomorrow-card')).toBeVisible();
    await expect(page.locator('#plov-list-dia')).toBeHidden();
    if (process.env.CAP) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.CAP}/tareas-${w}.png` }); }
    await page.locator('#ov-planner .plov-tab', { hasText: 'Día' }).click();   // al pasar de pestaña también queda en la hora actual
    await expect.poll(() => page.evaluate(() => document.querySelector('#plov-list-dia .pcal-day-scroll').scrollTop)).toBe(hora);
    expect(consoleErrors).toEqual([]);
  });
}
