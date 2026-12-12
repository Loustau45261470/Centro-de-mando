// Vida: 2 filas de 2 tarjetas de la MISMA altura (variante A: la fila toma el alto de la más alta y la más corta se estira).
//  · Fila 1: Objetivos | Hábitos (calendario).
//  · Fila 2: Planificación del día | Lista de tareas del día.
//  · Debajo, Vencimientos a todo el ancho.
//  · 390 px: una columna, en el orden Objetivos, Hábitos, Planificación, Tareas, Vencimientos.
// Datos de ejemplo inventados, solo en memoria.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-11-23';
const OBJ = '#qobj-wrap-vida > .card', HAB = '#vida-habits-wrap > .card', PLAN = '#dayPlannerCard', TAR = '#metas-readonly-card', VEN = '#rnotif-card-vida';

const hhmm = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
const tareas = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, text: 'Actividad ' + (i + 1), time: hhmm(8 * 60 + i * 10), duration: 30, priority: 2, area: 'vida', done: false }));

async function irAVida(page, ancho, alto = 1000) {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
}
async function sembrar(page, nPlan) {
  await page.evaluate(({ hoy, t }) => {
    window.getActiveDate = () => hoy;
    S.dayPlan = { [hoy]: { tasks: t } }; S.planRecurring = []; S.goals = {};
    S.habitTrackers = S.habitTrackers && !Array.isArray(S.habitTrackers) ? S.habitTrackers : { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] };
    S.habitTrackers.vida = ['Leer', 'Meditar', 'Caminar'].map((n, i) => ({ id: 'h' + i, name: n, emoji: '📌', days: {} }));
    renderHabitsCard('vida'); renderDayPlanner(); renderMetasReadonly();
  }, { hoy: HOY, t: tareas(nPlan) });
}
// Posición de LAYOUT (sin transformaciones): las tarjetas entran con un desplazamiento animado y con el reloj congelado la animación no termina.
const caja = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return null;
  let x = 0, y = 0; for (let e = el; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}, sel);
const esperar = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 900)))));
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Captura de la grilla de Vida (Objetivos hasta Vencimientos): con la ventana alta para que entre todo sin scroll. Solo si VIDA_DIR está definido.
async function foto(page, nombre, ancho, alto) {
  if (!process.env.VIDA_DIR) return;
  await page.setViewportSize({ width: ancho, height: alto }); await esperar(page);
  const r = await page.evaluate(() => {
    const a = document.querySelector('#qobj-wrap-vida > .card').getBoundingClientRect(), z = document.getElementById('rnotif-card-vida').getBoundingClientRect();
    return { y: Math.max(0, a.top - 8), h: z.bottom - a.top + 16 };
  });
  await page.screenshot({ path: process.env.VIDA_DIR + '/' + nombre, clip: { x: 0, y: r.y, width: ancho, height: Math.min(r.h, alto - r.y) } });
}
async function medir(page) {
  const r = {};
  for (const [k, sel] of Object.entries({ obj: OBJ, hab: HAB, plan: PLAN, tar: TAR, ven: VEN })) { r[k] = await caja(page, sel); expect(r[k], sel).not.toBeNull(); }
  return r;
}

async function chequearEscritorio(page) {
  const { obj, hab, plan, tar, ven } = await medir(page);
  // Fila 1: lado a lado y del mismo alto
  expect(Math.abs(obj.h - hab.h), 'alto Objetivos vs Hábitos').toBeLessThanOrEqual(2);
  expect(Math.abs(obj.y - hab.y), 'misma línea superior fila 1').toBeLessThanOrEqual(2);
  expect(hab.x, 'Hábitos a la derecha de Objetivos').toBeGreaterThanOrEqual(obj.x + obj.w - 1);
  // Fila 2: lado a lado y del mismo alto
  expect(Math.abs(plan.h - tar.h), 'alto Planificación vs Tareas').toBeLessThanOrEqual(2);
  expect(Math.abs(plan.y - tar.y), 'misma línea superior fila 2').toBeLessThanOrEqual(2);
  expect(tar.x, 'Tareas a la derecha de Planificación').toBeGreaterThanOrEqual(plan.x + plan.w - 1);
  expect(Math.abs(plan.x - obj.x), 'Planificación bajo Objetivos').toBeLessThanOrEqual(2);
  expect(Math.abs(tar.x - hab.x), 'Tareas bajo Hábitos').toBeLessThanOrEqual(2);
  // La fila 2 está debajo de la 1
  expect(plan.y, 'fila 2 debajo de fila 1').toBeGreaterThanOrEqual(obj.y + obj.h - 1);
  // Vencimientos a todo el ancho, debajo de todo
  expect(Math.abs(ven.x - obj.x), 'Vencimientos arranca a la izquierda').toBeLessThanOrEqual(2);
  expect(Math.abs((ven.x + ven.w) - (hab.x + hab.w)), 'Vencimientos llega al borde derecho').toBeLessThanOrEqual(2);
  expect(ven.y, 'Vencimientos debajo de la fila 2').toBeGreaterThanOrEqual(plan.y + plan.h - 1);
  return { obj, hab, plan, tar, ven };
}

test.describe('Vida · 2 filas de 2', () => {
  test('1280: Objetivos | Hábitos y Planificación | Tareas lado a lado y del mismo alto; Vencimientos a todo el ancho', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(HOY + 'T18:10:00'));
    await irAVida(page, 1280);
    await sembrar(page, 6); await esperar(page);
    await chequearEscritorio(page);
    expect(await sinScrollH(page)).toBe(true);
    // Plan Mañana y Proyectos siguen ocultos en Vida
    expect(await page.locator('#tomorrow-card').isVisible()).toBe(false);
    await foto(page, 'vida-app-1280.png', 1280, 2600);
  });

  test('1280 con muchas actividades: Planificación toma el alto de la fila (ventana de filas + «+N más») y no la agranda', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(HOY + 'T18:10:00'));
    await irAVida(page, 1280);
    await sembrar(page, 80); await esperar(page);
    const { plan, tar } = await chequearEscritorio(page);
    expect(plan.h).toBeGreaterThan(200);
    const vis = await page.locator('#dayPlannerList .pcal-row:visible').count();
    expect(vis).toBeGreaterThan(0);
    // Si la fila la manda Planificación (tope de 520 px con scroll), no hay ventana; si la manda la Lista, hay «+N más» o entra todo.
    if (tar.h > plan.h - 3 || vis < 80) {
      const mas = await page.locator('#dayPlannerList .alin-mas').count();
      if (vis < 80) { expect(mas).toBe(1); await expect(page.locator('#dayPlannerList .alin-mas')).toHaveText(`+${80 - vis} más`); }
    }
  });

  test('1280 con la Lista de tareas llena: la fila 2 sigue pareja y Planificación muestra su ventana de filas', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(HOY + 'T18:10:00'));
    await irAVida(page, 1280);
    await sembrar(page, 80); await esperar(page);
    await page.evaluate(() => {
      S.goals[getActiveDate()] = Array.from({ length: 16 }, (_, i) => ({ id: 'g' + i, text: 'Tarea ' + (i + 1), done: false, priority: 'mid', q: ['ui', 'un', 'ni', 'nn'][i % 4] }));
      renderMetasReadonly();
    });
    await esperar(page);
    const { plan, tar } = await chequearEscritorio(page);
    expect(Math.abs(plan.h - tar.h)).toBeLessThanOrEqual(2);
    // Con 80 actividades no entran todas en esa altura: hay ventana y el aviso dice cuántas faltan (si la fila la manda Planificación, la lista hace scroll adentro).
    const vis = await page.locator('#dayPlannerList .pcal-row:visible').count();
    if (await page.locator('#dayPlannerList .alin-mas').count()) await expect(page.locator('#dayPlannerList .alin-mas')).toHaveText(`+${80 - vis} más`);
  });

  test('1280: se mantiene al cambiar de pestaña y volver, y al repintar Hábitos / Planificación / Lista', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(HOY + 'T18:10:00'));
    await irAVida(page, 1280);
    await sembrar(page, 12); await esperar(page);
    await chequearEscritorio(page);
    // Cambiar de pestaña y volver
    await page.click('.nav-btn[data-tab="salud"]');
    await expect(page.locator('#tab-salud')).toHaveClass(/active/);
    await page.click('.nav-btn[data-tab="vida"]');
    await expect(page.locator('#tab-vida')).toHaveClass(/active/);
    await esperar(page);
    await chequearEscritorio(page);
    // Repintar Hábitos (renderHabitsCard reescribe innerHTML) con más hábitos → la fila 1 sigue pareja
    await page.evaluate(() => { ['Estirar', 'Respirar', 'Escribir diario', 'Tomar agua'].forEach((n) => addHabitTo('vida', n, '💧')); renderHabitsCard('vida'); renderHabitsCard('vida'); });
    await esperar(page);
    await chequearEscritorio(page);
    // Repintar Planificación y la Lista
    await page.evaluate(() => { renderDayPlanner(); renderMetasReadonly(); });
    await esperar(page);
    await chequearEscritorio(page);
    expect(await sinScrollH(page)).toBe(true);
  });

  test('la Lista de tareas pasa de forma compacta (1280) a matriz 2x2 (1700) sin romper la fila', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(HOY + 'T18:10:00'));
    await irAVida(page, 1280);
    await sembrar(page, 6);
    await page.evaluate(() => { S.goals[getActiveDate()] = ['ui', 'un', 'ni', 'nn'].map((q, i) => ({ id: 'g' + i, text: 'Tarea ' + (i + 1), done: false, priority: 'mid', q })); renderMetasReadonly(); });   // sin tareas no se dibuja la matriz
    await esperar(page);
    await expect(page.locator(TAR + ' .tl-tile')).toHaveCount(4);   // compacta: 4 botones y un cuadro por vez
    await chequearEscritorio(page);
    await page.setViewportSize({ width: 1700, height: 1000 }); await esperar(page);
    await expect(page.locator(TAR + ' .tl-q-name')).toHaveCount(4);   // matriz 2x2
    await expect(page.locator(TAR + ' .tl-tile')).toHaveCount(0);
    await chequearEscritorio(page);
    expect(await sinScrollH(page)).toBe(true);
  });

  test('390: una columna en el orden Objetivos, Hábitos, Planificación, Tareas, Vencimientos y sin desborde horizontal', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(HOY + 'T18:10:00'));
    await irAVida(page, 390, 844);
    await sembrar(page, 80); await esperar(page);
    const { obj, hab, plan, tar, ven } = await medir(page);
    expect(obj.y + obj.h - 1).toBeLessThanOrEqual(hab.y);
    expect(hab.y + hab.h - 1).toBeLessThanOrEqual(plan.y);
    expect(plan.y + plan.h - 1).toBeLessThanOrEqual(tar.y);
    expect(tar.y + tar.h - 1).toBeLessThanOrEqual(ven.y);
    for (const c of [hab, plan, tar, ven]) expect(Math.abs(c.x - obj.x)).toBeLessThanOrEqual(2);
    for (const c of [obj, hab, plan, tar, ven]) expect(c.w).toBeGreaterThan(300);
    expect(await sinScrollH(page)).toBe(true);
    // En el celular Planificación muestra la lista completa (sin ventana ni «+N más»)
    expect(await page.locator('#dayPlannerList .pcal-row:visible').count()).toBe(80);
    await expect(page.locator('#dayPlannerList .alin-mas')).toHaveCount(0);
    await foto(page, 'vida-app-390.png', 390, 9000);
  });
});
