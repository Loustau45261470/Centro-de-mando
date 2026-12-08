// Sesión de pesas: los kilos aceptan decimales escritos con coma o con punto.
// En el iPhone en español el teclado numérico solo trae la coma, y un <input type="number"> no la acepta:
// 2,5 quedaba en 2 (o vacío). El campo pasa a texto con teclado decimal y la coma se lee como punto.
'use strict';
const { test, expect } = require('./support/fixtures');

async function sesion(page) {
  await page.evaluate(() => {
    initRoutines();
    const r = S.routines[0]; r.exercises = r.exercises.slice(0, 1);
    S.routines = [r]; S.routineLog = {}; S.exerciseHistory = {}; S.activeRtnSession = null; S.actividadesHechas = {};
    S.planEntreno = PlanEntreno.cambiarPermanente(PlanEntreno.vacio(), { op: 'agregar', dia: PlanEntreno.diaDeSemana(getActiveDate()), item: { tipo: 'rutina', id: r.id } });
    window._schedulePushAlarm = async () => {}; window._cancelPushAlarm = async () => {};
    saveState();
    if (window.openGymOverlay) openGymOverlay();
    renderRutinas();
  });
  await page.locator('#rutinas-wrap .pe-day-hoy').getByRole('button', { name: 'EMPEZAR' }).click();
  await expect(page.locator('#rutinas-wrap .ses')).toBeVisible();
}
const pesoGuardado = page => page.evaluate(() => { const s = S.activeRtnSession, id = s.exOrder[0]; return (s.exSets[id] || [])[0]?.weight; });

for (const [escrito, esperado] of [['2,5', 2.5], ['62.5', 62.5], ['40', 40]]) {
  test(`kilos «${escrito}» se guardan como ${esperado}`, async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sesion(page);
    const kg = page.locator('#rutinas-wrap .ses-ex.open [data-f=w]').first();
    await expect(kg).toHaveAttribute('inputmode', 'decimal');   // teclado con separador decimal en el celu
    await kg.click();
    await page.keyboard.type(escrito);                           // tecla por tecla, como en el teclado del celu
    await expect(kg).toHaveValue(escrito);                       // la coma no se pierde al escribir
    await kg.blur();
    await expect.poll(() => pesoGuardado(page)).toBe(esperado);
    expect(consoleErrors).toEqual([]);
  });
}

test('al volver a dibujar, un peso con decimales se muestra con coma', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sesion(page);
  const kg = page.locator('#rutinas-wrap .ses-ex.open [data-f=w]').first();
  await kg.click(); await page.keyboard.type('2,5'); await kg.blur();
  await page.evaluate(() => renderRutinas());
  await expect(page.locator('#rutinas-wrap .ses-ex.open [data-f=w]').first()).toHaveValue('2,5');
});
