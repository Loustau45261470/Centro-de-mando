// Lentitud 21/12: dos grupos de reglas :has() hacían carísimo el recálculo de estilos de toda la página con datos reales
// (entrar a Finanzas: ~2,2 s de estilos → ~0,45 s sin ellas). Se reemplazaron por marcas que pone el código:
// body[data-sec] (color del fondo A1) y .mrd-item.con-hora (fila de tarea con chip de hora). Esta prueba evita que vuelvan.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./support/fixtures');

test('el CSS no vuelve a usar las reglas :has() caras', async () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  expect(css).not.toMatch(/body[^{]*:has\(\s*\.nav-btn/);
  expect(css).not.toMatch(/\.mrd-item:has\(/);
  // body:has(#login-screen) recorría toda la página en cada chequeo: va con «>» (el login es hijo directo de body)
  expect(css).not.toMatch(/body:has\(\s*#login-screen/);
});

test('el marco HUD sigue oculto mientras está el login y aparece al quitarlo', async ({ cmPage: page }) => {
  const op = () => page.evaluate(() => getComputedStyle(document.getElementById('hud-frame')).opacity);
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'login-screen'; document.body.appendChild(d); });
  expect(await op()).toBe('0');
  await page.evaluate(() => document.getElementById('login-screen').remove());
  expect(await op()).not.toBe('0');
});

test('body[data-sec] sigue a la sección activa (y al modo juego)', async ({ cmPage: page, consoleErrors }) => {
  for (const t of ['vida', 'finanzas', 'salud']) {
    await page.click(`.nav-btn[data-tab="${t}"]`);
    await expect.poll(() => page.evaluate(() => document.body.dataset.sec)).toBe(t);
  }
  const color = () => page.evaluate(() => getComputedStyle(document.body, '::before').getPropertyValue('--a1-c').trim());
  const fin = await color();
  await page.click('.nav-btn[data-tab="vida"]');
  await expect.poll(color).not.toBe(fin);
  expect(consoleErrors).toEqual([]);
});

test('la fila de tarea con hora lleva .con-hora y la sin hora no', async ({ cmPage: page, consoleErrors }) => {
  // La lista muestra la franja del momento: con el reloj real, la tarea de las 10 quedaba fuera de la vista según la hora.
  await page.clock.setFixedTime(new Date(2026, 10, 24, 9, 0));
  await page.evaluate(() => {
    const hoy = getActiveDate();
    S.goals[hoy] = [{ id: 'h1', text: 'Con hora', done: false, priority: 'high', time: '10:00' }, { id: 'h2', text: 'Sin hora', done: false, priority: 'high', time: '' }];
    renderGoals();
  });
  const fila = t => page.locator('#goalList .mrd-item', { hasText: t });
  await expect(fila('Con hora')).toHaveClass(/con-hora/);
  await expect(fila('Con hora').locator('> .mrd-time')).toHaveCount(1);
  await expect(fila('Sin hora')).not.toHaveClass(/con-hora/);
  expect(consoleErrors).toEqual([]);
});
