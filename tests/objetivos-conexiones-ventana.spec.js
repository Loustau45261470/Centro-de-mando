// Objetivos · «Conexiones» se abre en una ventana aparte (#ov-conexiones, CMOverlay), como Crédito en Finanzas (ticket CX-OV).
// Datos inventados. Reloj fijo: jueves 2 de julio de 2026 (T3 2026: jul, ago, sep).
'use strict';
const { test, expect } = require('./support/fixtures');

const AHORA = new Date(2026, 6, 2, 12, 0);
const meta = (id, text, area) => ({ id, text, area, why: '', link: null, done: false, milestones: [] });
const obj = (id, text, category, extra = {}) => Object.assign({ id, text, category, done: false, link: null }, extra);
const mg = (id, text, extra = {}) => Object.assign({ id, text, done: false }, extra);

const METAS = [meta('a1', 'Leer doce libros', 'vida'), meta('a2', 'Correr una media maratón', 'vida')];
const OBJS = [obj(1, 'Terminar el libro de historia', 'Vida', { annualId: 'a1' }), obj(2, 'Salir a correr tres veces por semana', 'Vida', { annualId: 'a2' }), obj(3, 'Ordenar el escritorio', 'Vida')];
const MENS = { vida: { '2026-07': [mg(1, 'Leer cien páginas', { qobjId: 1 }), mg(2, 'Correr diez kilómetros seguidos', { qobjId: 2, done: true }), mg(3, 'Cambiar las zapatillas')], '2026-08': [mg(1, 'Leer el segundo tomo', { qobjId: 1 })] } };

async function sembrar(page) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, objetivos, mensuales }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't3-2026', periods: [{ id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: objetivos }] };
    S.monthlyGoals = JSON.parse(JSON.stringify(mensuales));
    S.routineLog = {}; S.transactions = [];
    saveState();
  }, { metas: METAS, objetivos: OBJS, mensuales: MENS });
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(() => { Object.keys(_qobjActiveMonth).forEach((k) => delete _qobjActiveMonth[k]); renderQuarterlyObjectives(); });
}
const card = (page) => page.locator('#qobj-wrap-vida');
const tabs = (page) => card(page).locator('.qobj-month-tab');
const ov = (page) => page.locator('#ov-conexiones');
const boton = (page) => card(page).locator('.ocx-tab');
const mensual = (page, mk, i) => page.evaluate(([mk, i]) => JSON.parse(JSON.stringify(S.monthlyGoals.vida[mk][i])), [mk, i]);

test.describe('objetivos · «Conexiones» en ventana aparte', () => {
  test('tocar «Conexiones» abre la ventana con las ramas adentro; la card no cambia de vista', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await expect(ov(cmPage)).toHaveCount(0);                                         // todavía no existe
    const html = async () => (await card(cmPage).innerHTML()).replace(/ sr-in/g, '');   // sr-in = el reveal por scroll de la card, no es la vista
    const antes = await html();
    await boton(cmPage).click();
    await expect(ov(cmPage)).toHaveClass(/show/);
    await expect(ov(cmPage).locator('.cm-ov-title')).toHaveText('Conexiones');
    await expect(ov(cmPage).locator('.cm-ov-eyebrow')).toContainText('T3 2026');
    await expect(ov(cmPage).locator('.ocx-nd-a')).toHaveCount(2);
    await expect(ov(cmPage).locator('.ocx-nd-t')).toHaveCount(3);
    await expect(ov(cmPage).locator('.ocx-nd-m')).toHaveCount(4);
    await expect(ov(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
    // la card: misma vista («Trim»), sin árbol adentro, mismo contenido
    await expect(tabs(cmPage).nth(1)).toHaveClass(/active/);
    await expect(card(cmPage).locator('.ocx')).toHaveCount(0);
    expect(await html()).toBe(antes);
    expect(consoleErrors).toEqual([]);
  });

  test('la vista activa de la card (Año, Trim o un mes) no cambia al abrir ni al cerrar', async ({ cmPage }) => {
    await sembrar(cmPage);
    for (const [i, nombre] of [[0, 'Año'], [2, 'Jul'], [1, 'Trim']]) {
      await tabs(cmPage).nth(i).click();
      await expect(tabs(cmPage).nth(i)).toHaveClass(/active/);
      await boton(cmPage).click();
      await expect(ov(cmPage)).toHaveClass(/show/);
      await expect(tabs(cmPage).nth(i)).toHaveClass(/active/);
      await ov(cmPage).locator('.cm-ov-close').click();
      await expect(ov(cmPage)).not.toHaveClass(/show/);
      await expect(tabs(cmPage).nth(i), nombre).toHaveClass(/active/);
    }
  });

  test('cerrar con la X, con Esc y tocando afuera vuelve a la card (y el foco al botón)', async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage);
    await boton(cmPage).click();
    await expect(ov(cmPage)).toHaveClass(/show/);
    await ov(cmPage).locator('.cm-ov-close').click();
    await expect(ov(cmPage)).not.toHaveClass(/show/);
    await expect(boton(cmPage)).toBeFocused();
    await boton(cmPage).click();
    await expect(ov(cmPage)).toHaveClass(/show/);
    await cmPage.keyboard.press('Escape');
    await expect(ov(cmPage)).not.toHaveClass(/show/);
    await boton(cmPage).click();
    await expect(ov(cmPage)).toHaveClass(/show/);
    await cmPage.mouse.click(6, 450);                                                // fuera del panel (el panel deja margen a los costados)
    await expect(ov(cmPage)).not.toHaveClass(/show/);
    await expect(card(cmPage).locator('.qobj-progress-row')).toBeVisible();
  });

  test('«Unir» y «Deshacer» dentro de la ventana persisten; al cerrar, la card se repinta con el cambio', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await tabs(cmPage).nth(2).click();                                               // la card en «Jul»
    await expect(card(cmPage).locator('.monthly-goal-item').first()).toBeVisible();
    await expect(card(cmPage).locator('.monthly-goal-item .ma-tag')).toHaveCount(0);   // las mensuales unidas no llevan chip azul
    await boton(cmPage).click();
    await ov(cmPage).locator('.ocx-nd[data-k="M:2026-07:2"] .ocx-unir').click();
    await ov(cmPage).locator('.ocx-pop .ocx-opt').filter({ hasText: 'Ordenar el escritorio' }).click();
    expect((await mensual(cmPage, '2026-07', 2)).qobjId).toBe(3);
    await expect(ov(cmPage).locator('.ocx-toast')).toContainText('Cambiar las zapatillas');
    await expect(ov(cmPage)).toHaveClass(/show/);                                    // sigue abierta tras unir
    await ov(cmPage).locator('.cm-ov-close').click();
    await expect(card(cmPage).locator('.monthly-goal-item .ma-tag')).toHaveCount(0);  // la unión queda guardada, sin chip en la card
    // reabrir: deshacer ya no está (el aviso se va con la ventana), pero el dato quedó guardado
    await boton(cmPage).click();
    await expect(ov(cmPage).locator('.ocx-toast')).toHaveCount(0);
    await expect(ov(cmPage).locator('.ocx-nd[data-k="M:2026-07:2"]')).not.toHaveClass(/loose/);
    await ov(cmPage).locator('.ocx-nd[data-k="M:2026-07:2"] .ocx-cb').check();      // tildar también se guarda
    expect((await mensual(cmPage, '2026-07', 2)).done).toBe(true);
    // deshacer dentro de la misma sesión de la ventana
    await ov(cmPage).locator('.ocx-nd[data-k="T:3"] .ocx-unir').click();
    await ov(cmPage).locator('.ocx-pop .ocx-opt').filter({ hasText: 'Correr una media maratón' }).click();
    await ov(cmPage).locator('[data-cx-undo]').click();
    expect(await cmPage.evaluate(() => 'annualId' in S.quarterlyObjectives.periods[0].objectives.find((o) => o.id === 3))).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test('1280: la ventana usa el ancho grande, sin recortes ni scroll horizontal', async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage);
    await boton(cmPage).click();
    await expect(ov(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
    const m = await cmPage.evaluate(() => {
      const root = document.querySelector('#ov-conexiones .ocx'), body = document.querySelector('#ov-conexiones .cm-ov-body');
      return { ancho: root.getBoundingClientRect().width, scrollX: body.scrollWidth - body.clientWidth, doc: document.documentElement.scrollWidth - window.innerWidth };
    });
    expect(m.ancho).toBeGreaterThan(1000);                                           // la card tiene ~600: acá hay lugar de sobra
    expect(m.scrollX).toBeLessThanOrEqual(1);
    expect(m.doc).toBeLessThanOrEqual(0);
  });

  test('390: sin scroll horizontal, el selector «Unir» entra en pantalla y se cierra con la X', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await sembrar(cmPage);
    await boton(cmPage).click();
    await expect(ov(cmPage)).toHaveClass(/show/);
    await expect(ov(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
    const btn = ov(cmPage).locator('.ocx-nd[data-k="M:2026-07:2"] .ocx-unir');
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const pop = ov(cmPage).locator('.ocx-pop');
    await expect(pop).toBeVisible();
    const m = await cmPage.evaluate(() => {
      const body = document.querySelector('#ov-conexiones .cm-ov-body'), p = document.querySelector('#ov-conexiones .ocx-pop').getBoundingClientRect();
      return { scrollX: body.scrollWidth - body.clientWidth, doc: document.documentElement.scrollWidth - window.innerWidth, l: p.left, r: p.right };
    });
    expect(m.scrollX).toBeLessThanOrEqual(1);
    expect(m.doc).toBeLessThanOrEqual(0);
    expect(m.l).toBeGreaterThanOrEqual(-2);                                 // tolerancia: el selector entra con un scale mínimo
    expect(m.r).toBeLessThanOrEqual(392);
    await pop.locator('.ocx-opt').first().click();
    expect((await mensual(cmPage, '2026-07', 2)).qobjId).toBe(1);
    await ov(cmPage).locator('.cm-ov-close').click();
    await expect(ov(cmPage)).not.toHaveClass(/show/);
    expect(consoleErrors).toEqual([]);
  });

  test('adentro de la ventana se cambia de trimestre con ‹ ›, y la card queda en el mismo', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => {   // un T2 con un solo objetivo, antes del T3
      S.quarterlyObjectives.periods.unshift({ id: 't2-2026', label: 'T2 2026', flat: false, note: null, objectives: [{ id: 9, text: 'Objetivo del segundo trimestre', category: 'Vida', done: false, link: null }] });
      renderQuarterlyObjectives();
    });
    await boton(cmPage).click();
    await expect(ov(cmPage)).toHaveClass(/show/);
    const nav = ov(cmPage).locator('.ocx-qnav');
    await expect(nav.locator('.ocx-qnav-l')).toHaveText('T3 2026');
    await expect(ov(cmPage).locator('.ocx-nd-t')).toHaveCount(3);
    await nav.getByRole('button', { name: 'Trimestre anterior' }).click();
    await expect(nav.locator('.ocx-qnav-l')).toHaveText('T2 2026');
    await expect(ov(cmPage).locator('.cm-ov-eyebrow')).toContainText('T2 2026');
    await expect(ov(cmPage).locator('.ocx-nd-t')).toHaveCount(1);
    await expect(ov(cmPage)).toHaveClass(/show/);                                     // sigue abierta
    expect(await cmPage.evaluate(() => S.quarterlyObjectives.activePeriod)).toBe('t2-2026');
    await expect(card(cmPage).locator('.qobj-period-trigger')).toContainText('T2 2026');   // la card acompaña
    await nav.getByRole('button', { name: 'Trimestre siguiente' }).click();
    await expect(nav.locator('.ocx-qnav-l')).toHaveText('T3 2026');
    await expect(ov(cmPage).locator('.ocx-nd-t')).toHaveCount(3);
    expect(consoleErrors).toEqual([]);
  });
});
