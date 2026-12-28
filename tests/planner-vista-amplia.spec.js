// Planificación (overlay) 2026-12-08: vista Día con pocas horas a la vista y bien separadas, que se guía por la hora actual;
// vista Semana más alta que arranca siempre desde arriba; actividades seguidas y cortas ya no se pisan. Datos inventados.
// Con PLANNER_SHOTS=<carpeta> guarda capturas a 1280 y 390.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.PLANNER_SHOTS || '';
const FIJAR = (page, h, m = 0) => page.clock.setFixedTime(new Date(2026, 10, 24, h, m));
async function foto(page, nombre, sel) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.locator(sel).first().screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}
const TAREAS = [
  { id: 'b1', text: 'Rutina matinal', time: '05:00', duration: 15, priority: 2, area: 'salud', done: true },
  { id: 'b2', text: 'Oración', time: '05:15', duration: 15, priority: 2, area: 'vida', done: true },
  { id: 'b3', text: 'Visualizar', time: '05:30', duration: 15, priority: 2, area: 'vida', done: false },
  { id: 'b4', text: 'Estudiar', time: '06:00', duration: 90, priority: 3, area: 'estudio', done: false },
  { id: 'b5', text: 'Leer', time: '07:45', duration: 30, priority: 2, area: 'estudio', done: false },
  { id: 'b6', text: 'Gym', time: '09:00', duration: 75, priority: 3, area: 'salud', done: false },
];
// Ningún par de bloques de una misma columna de día se pisa en pantalla.
const pisados = (page, sel) => page.evaluate((sel) => {
  const out = [];
  document.querySelectorAll(sel).forEach((tr) => {
    const rs = [...tr.querySelectorAll('.pcal-block')].map((b) => ({ id: b.dataset.id, r: b.getBoundingClientRect() }));
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i].r, b = rs[j].r;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 1 && y > 1) out.push(rs[i].id + '/' + rs[j].id);
    }
  });
  return out;
}, sel);

test.describe('Planificación: vista amplia', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'el viewport (1280 y 390) se fija adentro'); });
  for (const ancho of [1280, 390]) {
    test(`Día amplio que sigue la hora y Semana desde arriba, sin bloques pisados (${ancho})`, async ({ cmPage: page, consoleErrors }) => {
      await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
      await FIJAR(page, 5, 46);
      await page.click('.nav-btn[data-tab="vida"]');
      await page.evaluate((tareas) => {
        const d = getActiveDate();
        S.dayPlan = {}; S.dayPlan[d] = { tasks: JSON.parse(JSON.stringify(tareas)) };
        renderDayPlanner();
        plannerOverlayOpen(true);
      }, TAREAS);

      // Día: 15 min ocupan al menos 36 px (antes 16) y nada se pisa.
      const track = page.locator('#plov-list-dia .pcal-track');
      const hpx = parseFloat(await track.getAttribute('data-hourpx'));
      expect(hpx / 4).toBeGreaterThanOrEqual(36);
      await expect(page.locator('#plov-list-dia .pcal-block')).toHaveCount(6);
      expect(await pisados(page, '#plov-list-dia .pcal-track')).toEqual([]);
      // Se ve la hora de cada actividad y, en las cortas, la casilla queda al final a la derecha.
      await expect(page.locator('#plov-list-dia .pcal-block[data-id="b4"] .pcal-time')).toHaveText('06:00–07:30');
      const ult = await page.locator('#plov-list-dia .pcal-block[data-id="b3"]').evaluate((b) => {
        const kids = [...b.querySelectorAll('.pcal-text, .pcal-time, .pcal-check')].map((e) => ({ c: e.className, r: e.getBoundingClientRect().right }));
        return kids.sort((a, z) => z.r - a.r)[0].c;
      });
      expect(ult).toContain('pcal-check');
      // Se guía por el horario: la línea de ahora está a la vista, en la mitad de arriba de la ventana del día.
      const sc = page.locator('#plov-list-dia .pcal-day-scroll');
      await expect.poll(async () => {
        const { lt, st, sh } = await sc.evaluate((s) => { const l = s.querySelector('.pcal-ahora').getBoundingClientRect(), r = s.getBoundingClientRect(); return { lt: l.top - r.top, st: s.scrollTop, sh: s.clientHeight }; });
        return lt > 0 && lt < sh / 2 && (st > 0 || lt < sh / 2);
      }).toBe(true);
      // Pasa el tiempo: acompaña la hora (si nadie movió la vista a mano).
      await FIJAR(page, 9, 30);
      await page.evaluate(() => plannerAhoraTick());
      await expect.poll(() => sc.evaluate((s) => { const l = s.querySelector('.pcal-ahora').getBoundingClientRect(), r = s.getBoundingClientRect(); return l.top - r.top > 0 && l.top - r.top < s.clientHeight / 2; })).toBe(true);
      // Movida a mano: ya no salta.
      await sc.hover();
      await page.mouse.wheel(0, -300);
      await expect.poll(() => sc.evaluate((s) => s._pcalSigue)).toBe(false);
      // La rueda se aplica en los cuadros siguientes (a 390 llega después del evento): esperar a que el scroll se asiente antes de medir.
      let quieto = -1;
      await expect.poll(async () => { const v = await sc.evaluate((s) => s.scrollTop); const ok = v === quieto; quieto = v; return ok; }, { intervals: [150] }).toBe(true);
      await FIJAR(page, 11, 0);
      await page.evaluate(() => plannerAhoraTick());
      await page.waitForTimeout(300);
      expect(Math.abs((await sc.evaluate((s) => s.scrollTop)) - quieto)).toBeLessThan(2);
      await FIJAR(page, 5, 46);
      await page.evaluate(() => { const s = document.querySelector('#plov-list-dia .pcal-day-scroll'); s._pcalSigue = true; plannerAhoraTick(); });
      await page.waitForTimeout(600);
      await foto(page, 'dia', '#plov-pane-dia .pcal-day-scroll');

      // Semana: más alta (15 min ≥ 22 px), arranca desde arriba aunque sea tarde, y nada se pisa.
      await FIJAR(page, 21, 0);
      await page.evaluate(() => plannerOverlayTab('semana'));
      const ws = page.locator('#plov-list-semana .pcal-week-scroll');
      await expect(ws).toBeVisible();
      expect(await ws.evaluate((s) => s.scrollTop)).toBe(0);
      const wpx = parseFloat(await page.locator('#plov-list-semana .pcal-track').first().getAttribute('data-hourpx'));
      expect(wpx / 4).toBeGreaterThanOrEqual(22);
      expect(await pisados(page, '#plov-list-semana .pcal-track')).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await foto(page, 'semana', '#plov-pane-semana');
      expect(consoleErrors).toEqual([]);
    });
  }
});
