// Fidelidad visual de tres piezas ya aprobadas que habían quedado chicas frente a su maqueta:
//   #3 anillo de hábitos (reactor) · D9 medidor de presupuesto · #5 barras de objetivos con la marca de la meta como láser.
// Umbrales medidos con boundingBox a partir de las maquetas (el anillo/medidor son el protagonista de su tarjeta; la barra ocupa el ancho
// de la fila). Datos sembrados en memoria; "hoy" se fija pisando getActiveDate(). Con FID_DIR guarda capturas de cada pieza.
'use strict';
const fs = require('fs');
const { test, expect } = require('./support/fixtures');

const VIEWPORTS = [[390, 844], [1280, 900]];
const MIN = {   // por ancho de pantalla
  // gauge: el usuario eligió la opción C el 03/12 (medidor chico al costado de las cifras, a la altura de Actividad)
  390:  { reactor: 110, gauge: 120, gaugePct: 24, barra: 200 },
  1280: { reactor: 140, gauge: 120, gaugePct: 24, barra: 300 },
};
const TRIM = 't4-2026', MES = '2026-11';

async function sembrar(page) {
  await page.evaluate(({ TRIM }) => {
    window.getActiveDate = () => '2026-11-14';
    const days = {};
    for (let i = 1; i <= 11; i++) days['2026-11-' + String(i).padStart(2, '0')] = 'done';
    S.habitTrackers = { vida: [{ id: 'hm1', name: 'Madrugar', emoji: '🌅', days }] };
    const qo = S.quarterlyObjectives;
    let per = qo.periods.find((p) => p.id === TRIM);
    if (!per) { per = { id: TRIM, label: 'T4 2026', flat: false, note: null, objectives: [] }; qo.periods.push(per); }
    per.objectives = []; qo.activePeriod = TRIM;
    S.monthlyGoals = { vida: { '2026-11': [{ id: 1, text: 'Madrugar 60% de los días', done: false, link: { type: 'habit', section: 'vida', habitId: 'hm1' } }] } };
  }, { TRIM });
}
const shot = async (page, loc, nombre, w) => {
  if (!process.env.FID_DIR) return;
  fs.mkdirSync(process.env.FID_DIR, { recursive: true });
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1800);
  await loc.screenshot({ path: `${process.env.FID_DIR}/${process.env.FID_TAG || 'x'}-${nombre}-${w}.png` });
};
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [w, h] of VIEWPORTS) {
  test.describe(`${w}px`, () => {
    test.beforeEach(async ({ cmPage }) => { await cmPage.setViewportSize({ width: w, height: h }); });

    test(`#3 reactor de hábitos: >= ${MIN[w].reactor}px, el % queda dentro, sin scroll horizontal`, async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await page.click('.nav-btn[data-tab="vida"]');
      await expect(page.locator('#tab-vida')).toHaveClass(/active/);
      await page.evaluate(() => { _habitActiveId.vida = 'hm1'; renderHabitsCard('vida'); });
      const cv = page.locator('#habit-stats-vida .habit-reactor-cv');
      await expect(cv).toBeVisible();
      await shot(page, page.locator('#habit-stats-vida'), 'reactor', w);
      const b = await cv.boundingBox();
      console.log(`REACTOR ${w}`, JSON.stringify(b));
      expect(b.width).toBeGreaterThanOrEqual(MIN[w].reactor);
      expect(Math.abs(b.width - b.height)).toBeLessThanOrEqual(1);
      const txt = await page.locator('#habit-stats-vida .habit-ring-txt').boundingBox();
      expect(txt.width).toBeLessThanOrEqual(b.width);
      const stats = await page.locator('#habit-stats-vida .hs').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, ov: e.scrollWidth - e.clientWidth }; }));
      expect(stats.length).toBe(3);
      stats.forEach((s) => { expect(s.r).toBeLessThanOrEqual(w + 0.5); expect(s.ov).toBeLessThanOrEqual(1); });
      expect(await sinScrollH(page)).toBeLessThanOrEqual(0);
      expect(consoleErrors).toEqual([]);
    });

    test(`D9 medidor de presupuesto: >= ${MIN[w].gauge}px, % grande, sin scroll horizontal`, async ({ cmPage: page, consoleErrors }) => {
      await page.click('.nav-btn[data-tab="finanzas"]');
      await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
      await page.evaluate(() => { window._budgetMonthTotal = () => 500000; window._spentMonth = () => 340000; renderBudgetSummary(); });
      await page.waitForTimeout(1600);
      await shot(page, page.locator('#budget-summary-card'), 'presupuesto', w);
      const g = await page.locator('#budgetSummaryBody .bsum-ring').boundingBox();
      console.log(`GAUGE ${w}`, JSON.stringify(g));
      expect(g.width).toBeGreaterThanOrEqual(MIN[w].gauge);
      expect(g.height).toBeGreaterThanOrEqual(g.width * 0.8);   // el anillo es un cuadrado (canvas)
      const fs = await page.locator('#budgetSummaryBody .bsum-gauge-pct').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(fs).toBeGreaterThanOrEqual(MIN[w].gaugePct);
      const card = await page.locator('#budget-summary-card').boundingBox();
      expect(g.x).toBeGreaterThanOrEqual(card.x); expect(g.x + g.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
      // variante B aprobada (16/12): anillo al costado (<= 150px desde el 17/12: la dona chica con los efectos de Actividad) con las cifras AL LADO en escritorio; en el celular van debajo
      expect(g.width).toBeLessThanOrEqual(150.5);
      const figsBox = await page.locator('#budgetSummaryBody .bsum-figs').boundingBox();
      if (w >= 1280) { expect(figsBox.x).toBeGreaterThanOrEqual(g.x + g.width); expect(figsBox.y).toBeLessThan(g.y + g.height); }
      else expect(figsBox.y).toBeGreaterThanOrEqual(g.y + g.height - 1);
      // cifras visibles, sin cortarse
      const figs = await page.locator('#budgetSummaryBody .bsum-fig-num, #budgetSummaryBody .bsum-fig-num2, #budgetSummaryBody .bsum-fig-num3').evaluateAll((els) => els.map((e) => e.scrollWidth - e.clientWidth));
      figs.forEach((o) => expect(o).toBeLessThanOrEqual(0));
      expect(await sinScrollH(page)).toBeLessThanOrEqual(0);
      expect(consoleErrors).toEqual([]);
    });

    test(`#5 barras: >= ${MIN[w].barra}px de ancho, láser en la meta (60%), sin scroll horizontal`, async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await page.click('.nav-btn[data-tab="vida"]');
      await expect(page.locator('#tab-vida')).toHaveClass(/active/);
      await page.evaluate((m) => { selectMonthView('vida', m); }, MES);
      const item = page.locator('#qobj-wrap-vida .monthly-goal-item').first();
      await expect(item.locator('.qobj-link-bar')).toHaveAttribute('style', /width:85%/);
      await shot(page, page.locator('#qobj-wrap-vida'), 'barras', w);
      const m = await item.locator('.qobj-link-bar-wrap').evaluate((el) => {
        const wb = el.getBoundingClientRect(), lz = el.querySelector('.qobj-link-meta'), lr = lz.getBoundingClientRect(), cs = getComputedStyle(lz);
        const bar = el.querySelector('.qobj-link-bar').getBoundingClientRect();
        return { ancho: wb.width, altoBarra: bar.height, frac: (lr.left + lr.width / 2 - wb.left) / wb.width, laserAlto: lr.height, laserAncho: lr.width,
          sombra: cs.boxShadow, bg: cs.backgroundColor, anim: cs.animationName };
      });
      console.log(`BARRA ${w}`, JSON.stringify(m));
      expect(m.ancho).toBeGreaterThanOrEqual(MIN[w].barra);
      expect(m.altoBarra).toBeGreaterThanOrEqual(10);
      expect(m.frac).toBeGreaterThan(0.58); expect(m.frac).toBeLessThan(0.62);
      expect(m.laserAlto).toBeGreaterThanOrEqual(m.altoBarra * 1.8);   // sobresale arriba y abajo, como en la maqueta
      expect(m.laserAncho).toBeGreaterThanOrEqual(2);
      expect(m.sombra).not.toBe('none');                                // luminoso, no una rayita
      expect(m.sombra).toMatch(/255, 43, 214/);                         // magenta del láser de la maqueta
      expect(await sinScrollH(page)).toBeLessThanOrEqual(0);
      expect(consoleErrors).toEqual([]);
    });
  });
}

test('#5 láser: con movimiento reducido queda estático (sin animación)', async ({ cmPage: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sembrar(page);
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate((m) => { selectMonthView('vida', m); }, MES);
  const lz = page.locator('#qobj-wrap-vida .monthly-goal-item .qobj-link-meta').first();
  await expect(lz).toHaveCount(1);
  expect(await lz.evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  expect(await lz.evaluate((e) => getComputedStyle(e, '::after').animationName)).toBe('none');
});

test('#5 láser: con movimiento normal titila (animación en curso)', async ({ cmPage: page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await sembrar(page);
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate((m) => { selectMonthView('vida', m); }, MES);
  const lz = page.locator('#qobj-wrap-vida .monthly-goal-item .qobj-link-meta').first();
  await expect(lz).toHaveCount(1);
  expect(await lz.evaluate((e) => getComputedStyle(e).animationName)).toBe('qobj-laser');
});
