// Tanda 7 · J8 «Marca de ritmo: ¿voy al día?» — marca blanca de hoy sobre las barras de Objetivos del trimestre (Vida) y de Presupuesto por categoría (Finanzas).
// Reloj fijo con page.clock.setFixedTime; datos sembrados a mano, cuentas esperadas en los comentarios. Con T7J8_SHOTS=<carpeta> guarda capturas (390 o 1280 según el proyecto).
// Reglas: hoy cuenta como día pasado; ritmo parejo; trimestre T4 2026 = 01/10 a 31/12 (92 días); mes = día de hoy / días del mes.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

test.describe.configure({ timeout: 90000 });
const SHOTS = process.env.T7J8_SHOTS || '';
const XSS = '<img src=x onerror=alert(1)>';
const fijar = (page, y, m, d, h = 11) => page.clock.setFixedTime(new Date(y, m - 1, d, h, 0, 0));
const sinScrollH = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const arrancado = page => expect.poll(() => page.evaluate(() => !!(S._libSeeded && S._libMigrated))).toBe(true);
const money = (page, n) => page.evaluate(n => fmtMoney(n, 'ARS'), n);
async function foto(page, loc, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  // un elemento más alto que la pantalla se captura por tramos y lo fijo (barra de arriba, navegación) se mete encima: se agranda la pantalla solo para la foto
  const vp = page.viewportSize(), h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}
test.beforeEach(async ({ cmPage: page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  await page.click('.nav-btn[data-tab="salud"]');   // al abrir Salud arranca la biblioteca de ejercicios (S._libSeeded / S._libMigrated)
  await arrancado(page);
});

// ── Objetivos ──
const obj = (id, text, link) => ({ id, text, done: false, category: 'Vida', link });
const gym = t => ({ type: 'gym', metric: 'sesiones', target: t });
const estudio = t => ({ type: 'estudio', metric: 'horas', target: t });
const ingreso = t => ({ type: 'finance', metric: 'ingreso', target: t });
const tope = t => ({ type: 'finance', metric: 'gasto_total', target: t });
async function sembrarObj(page, { objs, sesiones = 0, minutos = 0, ingresos = [] }) {
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await page.evaluate(({ objs, sesiones, minutos, ingresos }) => {
    const qo = S.quarterlyObjectives;
    let per = qo.periods.find(p => p.id === 't4-2026');
    if (!per) { per = { id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }; qo.periods.push(per); }
    per.objectives = objs; qo.activePeriod = 't4-2026';
    S.routineLog = sesiones ? { r1: Array.from({ length: sesiones }, (_, i) => ({ id: 'e' + i, date: '2026-10-15' })) } : {};
    S.pomodoroHistory = minutos ? [{ date: '2026-11-10', minutes: minutos }] : [];
    S.transactions = ingresos.map((a, i) => ({ id: 'i' + i, date: '2026-10-20', name: 'Ingreso ' + i, type: 'income', amount: a, currency: 'ARS', accountId: '', category: 'other' }));
    S.monthlyGoals = {};
    selectMonthView('vida', 'trim');
  }, { objs, sesiones, minutos, ingresos });
}
const item = (page, n) => page.locator('#qobj-wrap-vida .qobj-item').nth(n);
const izq = loc => loc.evaluate(el => parseFloat(el.style.left));

test.describe('J8 · Objetivos del trimestre', () => {
  test('día 57 de 92: la marca va al 61,96 %; atrás en sesiones/horas/ingresos queda el tramo ámbar y cuánto hacer; adelantado dice «Vas al día»; el resto no lleva marca', async ({ cmPage: page, consoleErrors }) => {
    await fijar(page, 2026, 11, 26);
    await sembrarObj(page, {
      objs: [
        obj(1, 'Entrenar 60 veces', gym(60)),
        obj(2, 'Estudiar 120 h', estudio(120)),
        obj(3, 'Ingresos 5 M', ingreso(5000000)),
        obj(4, 'Ingresos 3 M', ingreso(3000000)),
        obj(5, 'Gasto tope', tope(1000000)),
        obj(6, 'Entrenar sin meta', gym(0)),
        obj(7, 'Sin vínculo', null),
      ],
      sesiones: 31, minutos: 3480, ingresos: [1050000, 1050000],
    });
    // Oct 1 → Nov 26 = 31 + 26 = 57 días de 92 (hoy incluido): marca = 57/92 = 61,956 %
    await expect(page.locator('#qobj-wrap-vida .qobj-ritmo-sub')).toHaveText('Pasaron 57 de 92 días · La marca blanca = hoy · Se supone un ritmo parejo');
    await expect(page.locator('#qobj-wrap-vida .qobj-ritmo')).toHaveCount(4);
    await expect(page.locator('#qobj-wrap-vida .qobj-gap')).toHaveCount(3);
    for (const n of [0, 1, 2, 3]) expect(await izq(item(page, n).locator('.qobj-ritmo'))).toBeCloseTo(61.9565, 2);
    // 1) 31 de 60 sesiones: toca 0,61957 × 60 = 37,17 → faltan 6,17 → 6 sesiones; lo hecho = 51,67 % de la barra
    await expect(item(page, 0).locator('.qobj-ritmo-txt')).toHaveText('Atrás de la marca · para ponerte al día: 6 sesiones');
    expect(await item(page, 0).locator('.qobj-gap').evaluate(el => parseFloat(el.style.getPropertyValue('--g0')))).toBeCloseTo(51.6667, 2);
    expect(await item(page, 0).locator('.qobj-gap').evaluate(el => parseFloat(el.style.getPropertyValue('--g1')))).toBeCloseTo(61.9565, 2);
    // 2) 58 de 120 h: toca 74,35 → faltan 16,35 → 16 h
    await expect(item(page, 1).locator('.qobj-ritmo-txt')).toHaveText('Atrás de la marca · para ponerte al día: 16 h');
    // 3) 2,1 M de 5 M: toca 3.097.826 → faltan 997.826 → se redondea para arriba al millar: 998.000
    await expect(item(page, 2).locator('.qobj-ritmo-txt')).toHaveText('Atrás de la marca · para ponerte al día: ' + await money(page, 998000));
    // 4) 2,1 M de 3 M: toca 1.858.696 → ya pasó la marca
    await expect(item(page, 3).locator('.qobj-ritmo-txt')).toHaveText('Vas al día');
    await expect(item(page, 3).locator('.qobj-gap')).toHaveCount(0);
    // tope de gasto, gimnasio sin meta y objetivo sin vínculo: nada de marca ni de texto de ritmo
    for (const n of [4, 5, 6]) {
      await expect(item(page, n).locator('.qobj-ritmo')).toHaveCount(0);
      await expect(item(page, n).locator('.qobj-ritmo-txt')).toHaveCount(0);
    }
    await expect(item(page, 4).locator('.qobj-link-bar')).toHaveCount(1);   // la barra de siempre sigue
    await foto(page, page.locator('#qobj-wrap-vida .card'), 'objetivos');
    expect(await sinScrollH(page)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('primer día del período: 1 de 92; con 0 sesiones todavía no debe nada (0,65 < 1), con 0 h debe 1 h', async ({ cmPage: page, consoleErrors }) => {
    await fijar(page, 2026, 10, 1);
    await sembrarObj(page, { objs: [obj(1, 'Entrenar 60', gym(60)), obj(2, 'Estudiar 120 h', estudio(120))] });
    await expect(page.locator('#qobj-wrap-vida .qobj-ritmo-sub')).toContainText('Pasaron 1 de 92 días');
    expect(await izq(item(page, 0).locator('.qobj-ritmo'))).toBeCloseTo(1.087, 2);   // 1/92
    await expect(item(page, 0).locator('.qobj-ritmo-txt')).toHaveText('Vas al día');   // toca 0,65 sesiones
    await expect(item(page, 1).locator('.qobj-ritmo-txt')).toHaveText('Atrás de la marca · para ponerte al día: 1 h');   // toca 1,30 h → 1
    expect(consoleErrors).toEqual([]);
  });

  test('último día: 92 de 92, la marca queda al 100 % y lo que falta de la meta entera es lo que debés', async ({ cmPage: page, consoleErrors }) => {
    await fijar(page, 2026, 12, 31);
    await sembrarObj(page, { objs: [obj(1, 'Entrenar 60', gym(60)), obj(2, 'Estudiar 120 h', estudio(120))], sesiones: 50, minutos: 7200 });
    await expect(page.locator('#qobj-wrap-vida .qobj-ritmo-sub')).toContainText('Pasaron 92 de 92 días');
    expect(await izq(item(page, 0).locator('.qobj-ritmo'))).toBeCloseTo(100, 2);
    await expect(item(page, 0).locator('.qobj-ritmo-txt')).toHaveText('Atrás de la marca · para ponerte al día: 10 sesiones');   // 60 − 50
    await expect(item(page, 1).locator('.qobj-ritmo-txt')).toHaveText('Vas al día');   // 120 h hechas de 120
    expect(consoleErrors).toEqual([]);
  });

  test('un solo faltante dice «1 sesión» en singular', async ({ cmPage: page }) => {
    await fijar(page, 2026, 12, 31);
    await sembrarObj(page, { objs: [obj(1, 'Entrenar 60', gym(60))], sesiones: 59 });
    await expect(item(page, 0).locator('.qobj-ritmo-txt')).toHaveText('Atrás de la marca · para ponerte al día: 1 sesión');
  });

  test('período ya terminado o todavía no empezado: sin marca ni cabecera (la barra de siempre sigue)', async ({ cmPage: page, consoleErrors }) => {
    for (const [y, m, d] of [[2027, 1, 5], [2026, 9, 30]]) {
      await fijar(page, y, m, d);
      await sembrarObj(page, { objs: [obj(1, 'Entrenar 60', gym(60))], sesiones: 31 });
      await expect(item(page, 0).locator('.qobj-link-label')).toContainText('/60 sesiones');
      await expect(page.locator('#qobj-wrap-vida .qobj-ritmo')).toHaveCount(0);
      await expect(page.locator('#qobj-wrap-vida .qobj-gap')).toHaveCount(0);
      await expect(page.locator('#qobj-wrap-vida .qobj-ritmo-sub')).toHaveCount(0);
    }
    expect(consoleErrors).toEqual([]);
  });

  test('objetivos sin meta numérica (sin vínculo, meta 0, tope de gasto): no hay marca ni cabecera', async ({ cmPage: page }) => {
    await fijar(page, 2026, 11, 26);
    await sembrarObj(page, { objs: [obj(1, 'Sin vínculo', null), obj(2, 'Entrenar sin meta', gym(0)), obj(3, 'Estudiar sin meta', estudio(0)), obj(4, 'Tope', tope(500000))] });
    await expect(page.locator('#qobj-wrap-vida .qobj-item')).toHaveCount(4);
    await expect(page.locator('#qobj-wrap-vida .qobj-ritmo')).toHaveCount(0);
    await expect(page.locator('#qobj-wrap-vida .qobj-ritmo-sub')).toHaveCount(0);
  });

  test('es solo lectura: dibujar y volver a dibujar objetivos y presupuesto no cambia S', async ({ cmPage: page }) => {
    await fijar(page, 2026, 11, 26);
    await sembrarObj(page, { objs: [obj(1, 'Entrenar 60', gym(60)), obj(2, 'Estudiar 120 h', estudio(120))], sesiones: 31, minutos: 3480 });
    await arrancado(page);
    const antes = await page.evaluate(() => JSON.stringify(S));
    await page.evaluate(() => { for (let i = 0; i < 3; i++) { renderQObjForTab('vida'); renderBudgetSummary(); } });
    expect(await page.evaluate(() => JSON.stringify(S))).toBe(antes);
  });

  test('con movimiento reducido el tramo ámbar no late', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fijar(page, 2026, 11, 26);
    await sembrarObj(page, { objs: [obj(1, 'Entrenar 60', gym(60))], sesiones: 31 });
    expect(await item(page, 0).locator('.qobj-gap').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  });
});

// ── Presupuesto por categoría ──
// Mes de 30 días. Plan por categoría en «reservados».
async function sembrarPres(page, { reservados, gastos, xss = false }) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ reservados, gastos, xss, XSS }) => {
    const hoy = getActiveDate(), mk = hoy.slice(0, 7);
    S.transactions = gastos.map((g, i) => ({ id: 'g' + i, date: mk + '-01', name: 'Gasto ' + i, type: 'expense', amount: g[1], currency: 'ARS', accountId: '', category: g[0] }));
    S.budgets = { [mk]: { fixed: [], reserved: reservados.map((r, i) => ({ id: 'r' + i, name: r[0], category: r[0], amount: r[1] })), seasonal: [] } };
    if (xss) { ensureTxnCategories(); S.txnCategories.pet.label = XSS; _catMapCache = null; }
    renderBudgetSummary();
  }, { reservados, gastos, xss, XSS });
}
const cat = (page, nombre) => page.locator('#budgetSummaryBody .bsum-cat', { hasText: nombre });

test.describe('J8 · Presupuesto por categoría', () => {
  test('día 12 de 30: la marca va al 40 %; gastar más del 46 % del plan es «Vas rápido», pasarse del plan sigue en rojo, sin plan o sin gasto no se marca', async ({ cmPage: page, consoleErrors }) => {
    await fijar(page, 2026, 11, 12);
    await sembrarPres(page, {
      reservados: [['clean_food', 100000], ['pet', 100000], ['friends', 100000], ['home', 0], ['books', 50000]],
      gastos: [['clean_food', 130000], ['pet', 60000], ['friends', 44000], ['home', 5000]],
    });
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo-sub')).toHaveText('Día 12 de 30 · Bastante por encima de la marca = gastar rápido · Se supone un ritmo parejo');
    // con plan: clean_food, pet, friends, books (4). Sin plan (home, plan 0): ninguna marca.
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo')).toHaveCount(4);
    for (const n of ['Alimentación Sana', 'Mascota', 'Amigos', 'Libros']) expect(await izq(cat(page, n).locator('.bsum-ritmo'))).toBeCloseTo(40, 2);   // 12/30
    // Mascota: 60.000 / 100.000 = 60 % > 40 % + 6 puntos → rápido (ámbar)
    await expect(cat(page, 'Mascota').locator('.bsum-cat-fill')).toHaveClass(/fast/);
    await expect(cat(page, 'Mascota').locator('.bsum-cat-rt')).toHaveText('Vas rápido');
    await expect(cat(page, 'Mascota')).toHaveAttribute('title', `${await money(page, 60000)} de ${await money(page, 100000)} · a esta altura del mes el plan marca ${await money(page, 40000)}`);
    // Amigos: 44 % ≤ 46 % → neutro
    await expect(cat(page, 'Amigos').locator('.bsum-cat-fill')).not.toHaveClass(/fast/);
    await expect(cat(page, 'Amigos').locator('.bsum-cat-rt')).toHaveCount(0);
    // Alimentación Sana: 130 % → ya se pasó del plan, manda el rojo de siempre (no «rápido»)
    await expect(cat(page, 'Alimentación Sana').locator('.bsum-cat-fill')).toHaveClass(/over/);
    await expect(cat(page, 'Alimentación Sana').locator('.bsum-cat-fill')).not.toHaveClass(/fast/);
    await expect(cat(page, 'Alimentación Sana').locator('.bsum-cat-rt')).toHaveCount(0);
    // Hogar: plan 0 con gasto → «sin plan», sin marca
    await expect(cat(page, 'Hogar').locator('.bsum-cat-val')).toHaveText('sin plan');
    await expect(cat(page, 'Hogar').locator('.bsum-ritmo')).toHaveCount(0);
    // Libros: plan 50.000 y gasto 0 → marca sí, nada encendido, neutro
    await expect(cat(page, 'Libros').locator('.bsum-ritmo')).toHaveCount(1);
    await expect(cat(page, 'Libros').locator('.bsum-cat-fill')).toHaveAttribute('style', /width:0%/);
    await expect(cat(page, 'Libros').locator('.bsum-cat-fill')).not.toHaveClass(/fast/);
    await foto(page, page.locator('#budget-summary-card'), 'presupuesto');
    expect(await sinScrollH(page)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('primer día del mes: 1 de 30, la marca al 3,33 %; con 10 % gastado ya es rápido', async ({ cmPage: page }) => {
    await fijar(page, 2026, 11, 1);
    await sembrarPres(page, { reservados: [['pet', 100000], ['friends', 100000]], gastos: [['pet', 10000], ['friends', 5000]] });
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo-sub')).toContainText('Día 1 de 30');
    expect(await izq(cat(page, 'Mascota').locator('.bsum-ritmo'))).toBeCloseTo(3.3333, 2);
    await expect(cat(page, 'Mascota').locator('.bsum-cat-fill')).toHaveClass(/fast/);        // 10 % > 3,33 % + 6 = 9,33 %
    await expect(cat(page, 'Amigos').locator('.bsum-cat-fill')).not.toHaveClass(/fast/);     // 5 % ≤ 9,33 %
  });

  test('último día: 30 de 30, la marca al 100 %; gastar justo el plan es neutro, no rápido', async ({ cmPage: page }) => {
    await fijar(page, 2026, 11, 30);
    await sembrarPres(page, { reservados: [['pet', 100000], ['friends', 100000]], gastos: [['pet', 100000], ['friends', 95000]] });
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo-sub')).toContainText('Día 30 de 30');
    expect(await izq(cat(page, 'Mascota').locator('.bsum-ritmo'))).toBeCloseTo(100, 2);
    await expect(page.locator('#budgetSummaryBody .bsum-cat-fill.fast')).toHaveCount(0);
    await expect(page.locator('#budgetSummaryBody .bsum-cat-rt')).toHaveCount(0);
  });

  test('mes de 28 días (febrero 2027): día 14 de 28 → la marca al 50 %', async ({ cmPage: page }) => {
    await fijar(page, 2027, 2, 14);
    await sembrarPres(page, { reservados: [['pet', 100000]], gastos: [['pet', 20000]] });
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo-sub')).toContainText('Día 14 de 28');
    expect(await izq(cat(page, 'Mascota').locator('.bsum-ritmo'))).toBeCloseTo(50, 2);
  });

  test('sin ninguna categoría con plan: sin marcas ni cabecera', async ({ cmPage: page }) => {
    await fijar(page, 2026, 11, 12);
    await sembrarPres(page, { reservados: [['pet', 0]], gastos: [['pet', 8000]] });
    await expect(cat(page, 'Mascota').locator('.bsum-cat-val')).toHaveText('sin plan');
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo')).toHaveCount(0);
    await expect(page.locator('#budgetSummaryBody .bsum-ritmo-sub')).toHaveCount(0);
  });

  test('el nombre de la categoría se muestra como texto, no como HTML', async ({ cmPage: page }) => {
    await fijar(page, 2026, 11, 12);
    await sembrarPres(page, { reservados: [['pet', 100000]], gastos: [['pet', 60000]], xss: true });
    await expect(page.locator('#budgetSummaryBody img')).toHaveCount(0);
    await expect(cat(page, 'onerror').locator('.bsum-cat-name')).toContainText(XSS);
  });

  test('con movimiento reducido la marca y el aviso quedan quietos (no hay animación nueva)', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fijar(page, 2026, 11, 12);
    await sembrarPres(page, { reservados: [['pet', 100000]], gastos: [['pet', 60000]] });
    expect(await page.locator('#budgetSummaryBody .bsum-ritmo').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  });
});
