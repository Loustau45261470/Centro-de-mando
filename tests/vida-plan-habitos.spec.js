// Vida · «Planificación del día» (anillo LED, correr, filas) y gráfico del AÑO de Hábitos (12 columnas LED rotuladas).
// Maqueta: .foreman/maqueta-vara-t1-vida.html (versión «Ahora (tipografía)», piezas 3 y 5). Reloj fijo 2026-11-24 12:00. Datos inventados, solo en memoria.
// Con VPH_SHOTS=<carpeta> guarda capturas (1280 y 390, y una a mitad de animación del gráfico).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.VPH_SHOTS || '';
const HOY = '2026-11-24';
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const esperar = (page, ms = 1800) => page.evaluate((t) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, t)))), ms);
const foto = async (page, sel, nombre, ms) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await esperar(page, ms); await page.locator(sel).first().screenshot({ path: path.join(SHOTS, nombre) }); };

const TAREAS = [
  { id: 't1', text: 'Reunión', time: '10:00', duration: 30, priority: 3, area: 'vida', done: true },
  { id: 't2', text: 'Estudiar', time: '15:00', duration: 60, priority: 2, area: 'conocimiento', done: false },
  { id: 't3', text: 'Llamar al contador', time: '17:30', duration: 30, priority: 1, area: 'finanzas', done: false },
];
// Hábito con datos: octubre 20 hechos + 1 parcial de 31 días (66 %); noviembre 10 hechos, 2 descansos y 12 incumplidos hasta hoy (10 de 22 = 45 %);
// los días de noviembre que todavía no pasaron figuran «hechos» a propósito: no tienen que contar.
const dia = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const DIAS = (() => {
  const x = {};
  for (let d = 1; d <= 31; d++) x[dia(10, d)] = d <= 20 ? 'done' : d === 21 ? 'partial' : 'missed';
  for (let d = 1; d <= 30; d++) x[dia(11, d)] = d <= 10 ? 'done' : d <= 12 ? 'rest' : d <= 24 ? 'missed' : 'done';
  return x;
})();

async function preparar(page, ancho, { dias = DIAS, tareas = TAREAS } = {}) {
  await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
  await page.clock.setFixedTime(new Date(2026, 10, 24, 12, 0));
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate(([hoy, d, t]) => {
    localStorage.setItem('cdm_inicioDia', JSON.stringify(null));
    S.habitTrackers = { vida: [{ id: 'hv1', name: 'Lectura', emoji: '', days: JSON.parse(JSON.stringify(d)) }], finanzas: [], salud: [], conocimiento: [], ia: [] };
    S.dayPlan = { [hoy]: { tasks: JSON.parse(JSON.stringify(t)) } }; S.planRecurring = []; S.goals = {};
    _habitActiveId.vida = 'hv1'; _habitView.vida = 'month'; habitCalState.vida = { year: 2026, month: 10 };
    renderHabitsCard('vida'); renderDayPlanner();
  }, [HOY, dias, tareas]);
}
const cols = (page) => page.locator('#habit-chart-wrap-vida .vph-col');

test.describe('Vida: Planificación del día y gráfico del año de Hábitos', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'el viewport (1280 y 390) se fija adentro'); });

  test('la planificación pinta anillo, prioridades y filas por hora; correr mueve las actividades pendientes', async ({ cmPage: page }) => {
    await preparar(page, 1280);
    const card = page.locator('#dayPlannerCard');
    await expect(card).toHaveClass(/vph-card/);
    await expect(card.locator('.vph-hc')).toHaveCount(4);
    await expect(card.locator('.vph-ring')).toBeVisible();
    await expect(card.locator('.pdb-count')).toHaveText('1/3');
    await expect(card.locator('.pdb-pill')).toHaveText(['Alta 0', 'Media 1', 'Baja 1']);
    await expect(card.locator('.vph-sub')).toContainText('1 de 3 hechas');
    await expect(card.locator('.pcal-list > .pcal-row:not(.pcal-hab)')).toHaveCount(3);
    await expect(card.locator('.pcal-list > .pcal-row .pcal-row-time')).toHaveText(['10:00–10:30', '15:00–16:00', '17:30–18:00']);
    // casilla chica a la derecha de cada fila
    const der = await card.locator('.pcal-list > .pcal-row').first().evaluate((r) => { const c = r.querySelector('.pcal-check').getBoundingClientRect(); return r.getBoundingClientRect().right - c.right; });
    expect(der).toBeLessThanOrEqual(14);
    await card.getByRole('button', { name: '+1 h' }).click();
    await expect(card.locator('.pcal-list > .pcal-row .pcal-row-time')).toHaveText(['10:00–10:30', '16:00–17:00', '18:30–19:00']);   // la hecha no se mueve
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, '#dayPlannerCard', 'app-p3-1280.png');
  });

  test('el gráfico del año tiene 12 meses rotulados con el % de los días que ya pasaron, el mes en curso marcado y detalle al tocar', async ({ cmPage: page }) => {
    await preparar(page, 1280);
    const wrap = page.locator('#habit-chart-wrap-vida');
    await expect(wrap).toBeVisible();
    await expect(cols(page)).toHaveCount(12);
    await expect(wrap.locator('.vph-hy-x span')).toHaveText(['Dic', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov']);
    const v = await cols(page).evaluateAll((l) => l.map((c) => c.getAttribute('aria-label').split(': ')[1]));
    await expect(wrap.locator('.vph-nd')).toHaveText('sin datos');   // un solo rótulo para los meses sin datos del principio
    await expect(wrap.locator('.vph-nd')).toHaveCount(1);
    const nd = await page.evaluate(() => { const l = document.querySelector('#habit-chart-wrap-vida .vph-nd').getBoundingClientRect(), c = [...document.querySelectorAll('#habit-chart-wrap-vida .vph-col')]; return { izq: l.left - c[0].getBoundingClientRect().left, der: c[9].getBoundingClientRect().right - l.right }; });
    expect(nd.izq).toBeGreaterThanOrEqual(-1); expect(nd.der).toBeGreaterThanOrEqual(-1);   // no pisa Oct ni Nov
    expect(v.slice(0, 9)).toEqual(Array(9).fill('sin datos'));   // antes del alta: sin datos, nunca un 0 inventado
    expect(v[9]).toBe('sin datos');
    expect(v[10]).toBe('66 %');
    expect(v[11]).toBe('45 %');
    await expect(cols(page).nth(11)).toHaveClass(/cur/);
    await expect(cols(page).nth(11)).toHaveClass(/sel/);
    expect(await cols(page).nth(11).locator('i.on').count()).toBe(9);   // 45 % de 20 LED
    await expect(wrap.locator('.vph-avg')).toContainText('promedio 56 %');
    await expect(wrap.locator('.vph-tip')).toContainText('10 de 22 días que ya pasaron');
    await cols(page).nth(10).click();
    await expect(cols(page).nth(10)).toHaveClass(/sel/);
    await expect(wrap.locator('.vph-tip')).toContainText('20,5 de 31 días');
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, '#habit-chart-wrap-vida', 'app-p5-1280.png');
  });

  test('sin datos el gráfico no se oculta: muestra los 12 meses y explica cómo se llena', async ({ cmPage: page }) => {
    await preparar(page, 1280, { dias: {} });
    await expect(page.locator('#habit-chart-wrap-vida')).toBeVisible();
    await expect(cols(page)).toHaveCount(12);
    await expect(page.locator('#habit-chart-wrap-vida .vph-empty')).toContainText('Este gráfico se llena con los días que marcás');
    await expect(page.locator('#habit-chart-wrap-vida .vph-avg')).toHaveCount(0);
    await foto(page, '#habit-chart-wrap-vida', 'app-p5-vacio-1280.png');
  });

  test('la vista Año sigue con el mapa de calor y sin el gráfico; volver a Mes lo trae de vuelta', async ({ cmPage: page }) => {
    await preparar(page, 1280);
    await page.locator('#habit-cal-vida .habit-view-toggle button', { hasText: 'Año' }).click();
    await expect(page.locator('#habit-heat-vida .hh-grid')).toBeVisible();
    await expect(page.locator('#habit-chart-wrap-vida')).toBeHidden();
    await page.locator('#habit-cal-vida .habit-view-toggle button', { hasText: 'Mes' }).click();
    await expect(page.locator('#habit-heat-vida .hh')).toHaveCount(0);
    await expect(cols(page)).toHaveCount(12);
  });

  test('a 390 px no hay scroll horizontal y los 12 meses entran en el ancho de la card', async ({ cmPage: page }) => {
    await preparar(page, 390);
    await expect(cols(page)).toHaveCount(12);
    expect(await sinScrollH(page)).toBe(true);
    const fuera = await page.evaluate(() => {
      const w = document.getElementById('habit-chart-wrap-vida').getBoundingClientRect();
      return [...document.querySelectorAll('#habit-chart-wrap-vida .vph-col, #habit-chart-wrap-vida .vph-hy-x span')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < w.left - 1 || r.right > w.right + 1; }).length;
    });
    expect(fuera).toBe(0);
    await foto(page, '#habit-chart-wrap-vida', 'app-p5-390.png');
    await foto(page, '#dayPlannerCard', 'app-p3-390.png', 100);
  });

  test('con «reducir movimiento» no hay animaciones en la card ni en el gráfico', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await preparar(page, 1280);
    const anim = await page.evaluate(() => [...document.querySelectorAll('#dayPlannerCard *, #habit-chart-wrap-vida *')].filter((e) => getComputedStyle(e).animationName !== 'none').length);
    expect(anim).toBe(0);
    await expect(page.locator('#habit-chart-wrap-vida .vph-col').nth(11).locator('.vph-v')).toHaveCSS('opacity', '1');
  });

  test('el estado vacío de la planificación enseña qué hacer: Geist sin mayúsculas, filas fantasma y + Actividad que abre el alta', async ({ cmPage: page }) => {
    for (const w of [1280, 390]) {
      await preparar(page, w, { tareas: [] });
      const v = page.locator('#dayPlannerCard .vph-vacio');
      await expect(v).toBeVisible();
      await expect(v.locator('.g')).toHaveCount(3);
      await expect(v).toContainText('Hoy no tenés nada planificado');
      const est = await v.locator('.vph-vacio-t').evaluate((e) => { const s = getComputedStyle(e); return { tt: s.textTransform, ls: s.letterSpacing, ff: s.fontFamily }; });
      expect(est.tt).toBe('none'); expect(est.ls).toBe('normal'); expect(est.ff).toMatch(/Geist/);
      expect(await sinScrollH(page)).toBe(true);
      await foto(page, '#dayPlannerCard', 'app-p3-vacio-' + w + '.png');
    }
    await page.locator('#dayPlannerCard .vph-add').click();
    await expect(page.locator('#modal-plan-activity')).toHaveClass(/open/);
  });

  test('mitad de animación del gráfico (solo capturas)', async ({ cmPage: page }) => {
    test.skip(!SHOTS, 'solo con VPH_SHOTS');
    await preparar(page, 1280);
    await page.evaluate(() => _renderHabitChart('vida', _getHabits('vida')[0]));
    await foto(page, '#habit-chart-wrap-vida', 'app-p5-mitad-1280.png', 700);
  });
});
