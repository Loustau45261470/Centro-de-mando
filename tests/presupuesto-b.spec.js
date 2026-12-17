// Presupuesto · resumen, variante B (maqueta aprobada T3): anillo al costado, tres cifras con LED, tira del mes (un segmento por día,
// hoy marcado), hasta 6 categorías (3 filas de dos desde el 17/12) con marcador de ritmo y estado, y estado vacío. Datos inventados solo en memoria.
// Fotos (maqueta vs app): PRES_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.PRES_SHOTS || '';
const HOY = '2026-12-15', MES = '2026-12';   // 31 días, hoy = 15
const digitos = (t) => String(t).replace(/\D/g, '');
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

// 12 categorías de gasto (8 con plan y 4 sin plan) — los de la maqueta: 710.900 gastados de 1.180.000
const CATS = [
  ['super', 'Supermercado', '🛒', '#3DE8FF', 168000, 300000], ['casa', 'Casa y servicios', '🏠', '#8C7BFF', 240000, 260000],
  ['salidas', 'Salidas con amigos', '🍻', '#F5A623', 96000, 120000], ['salud', 'Salud y farmacia', '💊', '#FF6AD5', 62000, 50000],
  ['transp', 'Transporte', '🚌', '#5BE38F', 41000, 90000], ['masc', 'Comida para la mascota', '🐾', '#FF9F6A', 28000, 70000],
  ['ropa', 'Ropa y calzado', '👟', '#7EB6FF', 22000, 60000], ['regalos', 'Regalos de cumpleaños', '🎁', '#FFD166', 18500, 40000],
  ['suscr', 'Suscripciones digitales', '📺', '#B98CFF', 12900, 0], ['estudio', 'Libros y estudio', '📚', '#4FD1C5', 9800, 0],
  ['auto', 'Mantenimiento del auto', '🔧', '#F87171', 7500, 0], ['cafe', 'Cafés y meriendas', '☕', '#A3E635', 5200, 0],
];
async function sembrar(page, { vacio = false } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  await page.evaluate(({ hoy, mes, CATS, vacio }) => {
    window.getActiveDate = () => hoy;
    S.txnCategories = {}; S.txnCategoriesSeeded = true;
    CATS.forEach(c => { S.txnCategories[c[0]] = { label: c[1], icon: c[2], color: c[3], section: null }; });
    _catMapCache = null;
    S.cards = []; S.cardCharges = []; S.cardPayments = []; S.moves = [];
    S.transactions = vacio ? [] : CATS.map((c, i) => ({ id: 'g' + i, date: mes + '-' + String(2 + (i % 12)).padStart(2, '0'), name: 'Gasto ' + i, type: 'expense', amount: c[4], currency: 'ARS', accountId: '', category: c[0] }));
    S.budgets = vacio ? {} : { [mes]: { fixed: [], seasonal: [], reserved: CATS.filter(c => c[5] > 0).map((c, i) => ({ id: 'r' + i, name: c[1], category: c[0], amount: c[5] })).concat([{ id: 'rx', name: 'Alquiler', amount: 190000 }]) } };   // 990.000 + 190.000 sin categoría = 1.180.000
    budgetActiveMonth = null; budgetActiveYear = null;
    renderFinanzasTab();
  }, { hoy: HOY, mes: MES, CATS, vacio });
}
async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewportSize(), loc = page.locator('#budget-summary-card');
  const h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}

// Las dos tarjetas de la fila (Presupuesto y Actividad) juntas, para ver que terminan a la par
async function fotoPar(page, nombre) {
  if (!SHOTS) return;
  await page.evaluate(() => window.CMAlinear && CMAlinear.run());
  await page.waitForTimeout(1500);
  const a = await page.locator('#budget-summary-card').boundingBox(), b = await page.locator('#activity-card').boundingBox();
  const vp = page.viewportSize(), alto = Math.ceil(Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y)) + 80;
  if (alto + 40 > vp.height) await page.setViewportSize({ width: vp.width, height: alto + 40 });
  await page.locator('#budget-summary-card').scrollIntoViewIfNeeded();
  const a2 = await page.locator('#budget-summary-card').boundingBox(), b2 = await page.locator('#activity-card').boundingBox();
  const x = Math.min(a2.x, b2.x) - 8, y = Math.min(a2.y, b2.y) - 8;
  await page.screenshot({ path: path.join(SHOTS, nombre + '-' + vp.width + '.png'), clip: { x, y, width: Math.max(a2.x + a2.width, b2.x + b2.width) - x + 8, height: Math.max(a2.y + a2.height, b2.y + b2.height) - y + 8 } });
  await page.setViewportSize(vp);
}

test.describe('Presupuesto · resumen (variante B)', () => {
  test('con datos: tira del mes (31 días, hoy marcado), 6 categorías, estado y cifras', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    const body = page.locator('#budgetSummaryBody');
    // tira del mes: un segmento por día de diciembre (31), 14 pasados, hoy (el 15) marcado, 16 por venir
    await expect(body.locator('.bsum-mes i')).toHaveCount(31);
    await expect(body.locator('.bsum-mes i.h')).toHaveCount(1);
    expect(await body.locator('.bsum-mes i').evaluateAll((els) => els.findIndex((e) => e.classList.contains('h')))).toBe(14);
    await expect(body.locator('.bsum-mes i.p')).toHaveCount(14);
    await expect(body.locator('.bsum-mes i.f')).toHaveCount(16);
    await expect(body.locator('.bsum-mes-t')).toContainText('48 % del mes');
    await expect(body.locator('.bsum-mes-t')).toContainText('60 % gastado');
    // hasta 6 categorías (3 filas de dos) aunque haya 12 con gasto
    await expect(body.locator('.bsum-cat')).toHaveCount(6);
    // estados: Casa 92 % → rápido, Salud 124 % → se pasó, Transporte 46 % → al ritmo
    await expect(body.locator('.bsum-cat', { hasText: 'Casa y servicios' }).locator('.bsum-cat-rt')).toHaveText('Vas rápido');
    await expect(body.locator('.bsum-cat', { hasText: 'Salud y farmacia' }).locator('.bsum-cat-pas')).toHaveText('Te pasaste del plan');
    await expect(body.locator('.bsum-cat', { hasText: 'Transporte' }).locator('.bsum-cat-ok')).toHaveText('Al ritmo');
    // cifras = datos sembrados
    expect(digitos(await body.locator('.bsum-fig-num').innerText())).toBe('710900');
    expect(digitos(await body.locator('.bsum-fig-num2').innerText())).toBe('1180000');
    expect(digitos(await body.locator('.bsum-fig-num3').innerText())).toBe('469100');
    // llena el alto: nada de hueco entre el último bloque y el botón del pie
    const hueco = await page.evaluate(() => {
      const c = document.querySelector('#budgetSummaryBody .bsum-cats').getBoundingClientRect(), b = document.querySelector('#budgetSummaryBody .bsum-full').getBoundingClientRect();
      return b.top - c.bottom;
    });
    expect(hueco).toBeLessThan(40);
    expect(await sinScrollH(page)).toBe(true);
    expect(consoleErrors).toEqual([]);
    await foto(page, 'app-con-datos');
    await fotoPar(page, 'app-par-presupuesto-actividad');
    const alturas = await page.evaluate(() => ['budget-summary-card', 'activity-card'].map((i) => Math.round(document.getElementById(i).getBoundingClientRect().height)));
    console.log('ALTURAS Presupuesto/Actividad', JSON.stringify(alturas));
  });

  test('mes de 28 días (febrero): la tira tiene 28 segmentos y hoy es el 14', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await page.evaluate(() => { S.budgets['2027-02'] = JSON.parse(JSON.stringify(S.budgets['2026-12'])); window.getActiveDate = () => '2027-02-14'; renderBudgetSummary(); });
    await expect(page.locator('#budgetSummaryBody .bsum-mes i')).toHaveCount(28);
    expect(await page.locator('#budgetSummaryBody .bsum-mes i').evaluateAll((els) => els.findIndex((e) => e.classList.contains('h')))).toBe(13);
  });

  test('a 390 px no hay scroll horizontal ni desborde en la tarjeta', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await expect(page.locator('#budgetSummaryBody .bsum-cat')).toHaveCount(6);
    expect(await sinScrollH(page)).toBe(true);
    const desborde = await page.evaluate(() => { const c = document.getElementById('budget-summary-card'); return c.scrollWidth - c.clientWidth; });
    expect(desborde).toBeLessThanOrEqual(1);
    await foto(page, 'app-con-datos');
  });

  test('sin presupuesto ni gastos: estado vacío con botón, sin tira ni categorías', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, { vacio: true });
    const body = page.locator('#budgetSummaryBody');
    await expect(body.locator('.bsum-vacio')).toContainText('Todavía no armaste el presupuesto de diciembre');
    await expect(body.locator('.bsum-vacio button')).toHaveText('Armar el presupuesto');
    await expect(body.locator('.bsum-mes')).toHaveCount(0);
    await expect(body.locator('.bsum-cat')).toHaveCount(0);
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, 'app-vacio');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, 'app-vacio');
  });

  test('con movimiento reducido la tira y el estado no se animan', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    const anim = await page.evaluate(() => ['.bsum-mes i.h', '.bsum-mes i.p', '.bsum-cat-ok::before'].map((s) => {
      const pseudo = s.includes('::') ? '::before' : null, el = document.querySelector('#budgetSummaryBody ' + s.replace('::before', ''));
      return el ? getComputedStyle(el, pseudo).animationName : 'falta';
    }));
    expect(anim).toEqual(['none', 'none', 'none']);
  });

  test('animación en curso: foto a mitad de la entrada', async ({ cmPage: page }) => {
    test.skip(!SHOTS, 'solo con PRES_SHOTS');
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    // se repinta y se congela cada animación a los 380 ms de su recorrido: lo que se ve es la tira y los LED encendiéndose
    await page.evaluate(() => { renderBudgetSummary(); document.getAnimations().forEach((an) => { try { an.pause(); an.currentTime = 380; } catch (e) {} }); });
    await foto(page, 'app-anim');
  });
});
