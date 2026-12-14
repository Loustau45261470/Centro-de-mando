// Bloque «Pendientes» de la lista de tareas del día (app.js: renderPendientes / pendConfirmar / pendDescartar).
// Bug 14/12: la Revisión semanal movía tareas sin repintar la lista de atrás → quedaba una lista vieja cuyos botones
// no encontraban su tarea y no hacían nada, sin avisar. Datos inventados; reloj fijo: lunes 14/12/2026 10:00.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-14', SAB = '2026-12-12', VIE = '2026-12-11';
const card = (page) => page.locator('#pendientesCard');
async function sembrar(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 14, 10, 0));
  await page.evaluate(({ HOY, SAB, VIE }) => {
    S.goals = {
      [VIE]: [{ id: 'p1', text: 'Comprar pegamento', done: false, priority: 'low' }],
      [SAB]: [{ id: 'p2', text: 'Vendaje boxeo', done: false, priority: 'high' }, { id: 'p3', text: 'Llamar al dentista', done: false, priority: 'mid' }, { id: 'h1', text: 'Ya hecha', done: true }],
      [HOY]: [],
    };
    saveState();
    switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]'));
    renderGoals();
  }, { HOY, SAB, VIE });
  await expect(card(page).locator('.pend-item')).toHaveCount(3);
}

test.describe('Pendientes', () => {
  test('«Confirmar todas» pasa todas las pendientes a hoy de una vez y persiste', async ({ cmPage }) => {
    await sembrar(cmPage);
    await card(cmPage).locator('.pend-todas').click();
    await expect(card(cmPage)).toBeHidden();
    const s = await cmPage.evaluate(({ HOY, SAB, VIE }) => ({ hoy: S.goals[HOY].map((g) => g.id).sort(), sab: S.goals[SAB].map((g) => g.id), vie: S.goals[VIE].length, ls: JSON.parse(localStorage.getItem('lifedash_v2')).goals[HOY].length }), { HOY, SAB, VIE });
    expect(s).toEqual({ hoy: ['p1', 'p2', 'p3'], sab: ['h1'], vie: 0, ls: 3 });
    await expect(cmPage.locator('#toast')).toContainText('3 tareas confirmadas para hoy');
  });

  test('mover una tarea desde la Revisión semanal repinta la lista de atrás', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(({ SAB }) => CMRevisionSemanal.moverMeta(SAB, 'p2'), { SAB });
    await expect(card(cmPage).locator('.pend-item')).toHaveCount(2);
    await expect(card(cmPage)).not.toContainText('Vendaje boxeo');
    await cmPage.evaluate(({ SAB }) => CMRevisionSemanal.archivarMeta(SAB, 'p3'), { SAB });
    await expect(card(cmPage).locator('.pend-item')).toHaveCount(1);
  });

  test('un botón de una lista vieja (la tarea ya se movió) avisa y actualiza la lista en vez de no hacer nada', async ({ cmPage }) => {
    await sembrar(cmPage);
    // otra parte de la app mueve la tarea sin repintar: la lista queda vieja
    await cmPage.evaluate(({ HOY, SAB }) => { const g = S.goals[SAB].shift(); S.goals[HOY].push(g); }, { HOY, SAB });
    await card(cmPage).locator('.pend-item', { hasText: 'Vendaje boxeo' }).locator('.pend-confirmar').click();
    await expect(cmPage.locator('#toast')).toContainText('ya no estaba pendiente');
    await expect(card(cmPage).locator('.pend-item')).toHaveCount(2);
    await cmPage.evaluate(({ HOY, VIE }) => { const g = S.goals[VIE].shift(); S.goals[HOY].push(g); }, { HOY, VIE });
    await card(cmPage).locator('.pend-item', { hasText: 'Comprar pegamento' }).locator('.pend-descartar').click();
    await expect(cmPage.locator('#toast')).toContainText('ya no estaba pendiente');
    await expect(card(cmPage).locator('.pend-item')).toHaveCount(1);
    expect(await cmPage.evaluate(({ HOY }) => S.goals[HOY].map((g) => g.id).sort(), { HOY })).toEqual(['p1', 'p2']);   // nada se borró
  });
});
