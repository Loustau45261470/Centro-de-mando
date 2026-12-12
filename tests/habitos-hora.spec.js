// L9 · Hábitos según la hora: cada hábito tiene un «momento del día» (Mañana / Mediodía / Tarde / Noche / Hora exacta / Cualquiera) y los de hoy
// viven en «Planificación del día»: la lista de la card de Vida y la vista Día del panel. Con hora exacta caen en su hora; con franja, al inicio
// de la franja; «Cualquiera» no aparece. La card de Hábitos NO trae bloque «Hoy» (solo el selector en la ventana de editar).
// Reloj fijo (2026-11-24); el día arranca a las 5:00 → Mañana 5:00-9:45, Mediodía 9:45-14:30, Tarde 14:30-19:15, Noche 19:15-24:00.
// Con L9_SHOTS=<carpeta> guarda capturas. Datos de ejemplo inventados, solo en memoria.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.L9_SHOTS || '';
const HOY = '2026-11-24';
const fijar = (page, h, m = 0) => page.clock.setFixedTime(new Date(2026, 10, 24, h, m));
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const esperar = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 500)))));

// [id, nombre, momento, hora, estado de hoy]
const VIDA = [
  ['a1', 'Levantarme', 'hora', '07:00', 'done'],
  ['a2', 'Rezar el Ángelus', 'manana', '', 'done'],
  ['a3', 'Estirar 10 min', 'manana', '', ''],
  ['a4', 'Desayuno sano', 'hora', '09:30', ''],
  ['b1', 'Almuerzo sano', 'hora', '12:30', ''],
  ['b2', 'Tomar agua', 'hora', '11:30', ''],
  ['b3', 'Leer 20 páginas', 'mediodia', '', 'done'],
  ['c1', 'Entrenar', 'tarde', '', ''],
  ['c2', 'Llamar a la familia', 'hora', '17:00', ''],
  ['c3', 'Mate y café', 'hora', '15:00', ''],
  ['d1', 'Celular fuera de la pieza', 'noche', '', ''],
  ['e1', 'Meditar', '', '', ''],   // Cualquiera: no aparece en la línea de tiempo
];
// Otras secciones (cada una con el color de la suya).
const OTRAS = {
  finanzas: [['f1', 'Anotar gastos', 'noche', '', '']],
  salud: [['s1', 'Dormir temprano', 'hora', '22:30', '']],
  conocimiento: [['k1', 'Repasar fichas', 'tarde', '', '']],
  ia: [['i1', 'Probar un prompt', 'mediodia', '', '']],
};
const TAREAS = [
  { id: 't1', text: 'Reunión', time: '10:00', duration: 30, priority: 2, area: 'vida', done: false },
  { id: 't2', text: 'Estudiar', time: '15:00', duration: 60, priority: 3, area: 'conocimiento', done: false },
];
// Orden esperado en la línea de tiempo (a igual minuto: primero la actividad; después, el orden de las secciones).
const ORDEN = ['Rezar el Ángelus', 'Estirar 10 min', 'Levantarme', 'Desayuno sano', 'Leer 20 páginas', 'Probar un prompt', 'Reunión', 'Tomar agua', 'Almuerzo sano',
  'Entrenar', 'Repasar fichas', 'Estudiar', 'Mate y café', 'Llamar a la familia', 'Celular fuera de la pieza', 'Anotar gastos', 'Dormir temprano'];

async function preparar(page, ancho, h, m = 0, { tareas = TAREAS, vida = VIDA, otras = OTRAS, alto = ancho === 390 ? 844 : 900 } = {}) {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.click('.nav-btn[data-tab="vida"]');
  await fijar(page, h, m);
  await page.evaluate(([hoy, v, o, t]) => {
    localStorage.setItem('cdm_inicioDia', JSON.stringify(null));
    const arma = (hs) => hs.map(([id, name, momento, hora, est]) => {
      const x = { id, name, emoji: '', days: est ? { [hoy]: est } : {} };
      if (momento) x.momento = momento;
      if (hora) x.hora = hora;
      return x;
    });
    S.habitTrackers = { vida: arma(v), finanzas: [], salud: [], conocimiento: [], ia: [] };
    Object.keys(o).forEach((k) => { S.habitTrackers[k] = arma(o[k]); });
    S.dayPlan = { [hoy]: { tasks: JSON.parse(JSON.stringify(t)) } }; S.planRecurring = []; S.goals = {};
    habitCalState.vida = { year: 2026, month: 10 };
    renderHabitsCard('vida'); renderDayPlanner();
  }, [HOY, vida, otras, tareas]);
}
const limpio = (t) => t.replace(/^📌\s*/, '').trim();
const nombresLista = async (page) => (await page.locator('#dayPlannerList .pcal-list > .pcal-row .pcal-text').allTextContents()).map(limpio);
const hab = (page, id) => page.locator(`#dayPlannerList .pcal-hab[data-hab="${id}"]`);
const abrirDia = async (page) => { await page.evaluate(() => plannerOverlayOpen()); await expect(page.locator('#ov-planner')).toHaveClass(/show/); await expect(page.locator('#plov-list-dia .pcal-track')).toBeVisible(); };
const chip = (page, id) => page.locator(`#plov-list-dia .pcal-hab-chip[data-hab="${id}"]`);
const fotoEl = async (page, sel, nombre) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await esperar(page); await page.locator(sel).first().screenshot({ path: path.join(SHOTS, nombre) }); };

test.describe('Hábitos según la hora (L9) en Planificación del día', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'el viewport (1280 y 390) se fija adentro'); });

  test('la card de Hábitos ya no trae el bloque «Hoy» (los hábitos con momento no se duplican ahí)', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    await expect(page.locator('#habit-hoy-vida')).toHaveCount(0);
    await expect(page.locator('#vida-habits-wrap .hh-row')).toHaveCount(0);
    await expect(page.locator('#vida-habits-wrap .habit-tabs')).toBeVisible();
    await expect(page.locator('#habit-cal-vida .study-cal-day.today-cell')).toHaveCount(1);
  });

  test('compu: los hábitos con momento van en la lista de Planificación del día, por hora y mezclados con las actividades; «Cualquiera» no aparece', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });   // la casilla ámbar de un hábito atrasado late (animación infinita): sin movimiento el borde se lee siempre en su color fijo
    await preparar(page, 1280, 12, 0);
    expect(await nombresLista(page)).toEqual(ORDEN);
    await expect(page.locator('#dayPlannerList .pcal-hab')).toHaveCount(15);
    await expect(page.locator('#dayPlannerList .pcal-hab[data-hab="e1"]')).toHaveCount(0);
    // Hora exacta: su hora; con franja: el nombre de la franja (cae al inicio de ella, 5:00 / 9:45 / 14:30 / 19:15).
    await expect(hab(page, 'a1').locator('.pcal-row-time')).toHaveText('7:00');
    await expect(hab(page, 'b1').locator('.pcal-row-time')).toHaveText('12:30');
    await expect(hab(page, 'a3').locator('.pcal-row-time')).toHaveText('Mañana');
    await expect(hab(page, 'c1').locator('.pcal-row-time')).toHaveText('Tarde');
    expect(await page.evaluate(() => ['a2', 'b3', 'c1', 'd1', 'a1'].map((id) => +document.querySelector(`#dayPlannerList .pcal-hab[data-hab="${id}"]`).dataset.pos))).toEqual([300, 585, 870, 1155, 420]);
    // Cada uno con el color de su sección.
    const col = await page.evaluate(() => ['a1', 's1', 'k1', 'f1', 'i1'].map((id) => document.querySelector(`#dayPlannerList .pcal-hab[data-hab="${id}"]`).getAttribute('style')));
    expect(col[0]).toContain('--c-vida'); expect(col[1]).toContain('--c-salud'); expect(col[2]).toContain('--c-conocimiento'); expect(col[3]).toContain('--c-finanzas'); expect(col[4]).toContain('--c-ia');
    // Hecho: tachado y apagado; pendiente de una hora/franja que ya pasó: ámbar; lo que viene: normal.
    await expect(page.locator('#dayPlannerList .pcal-hab.hecho')).toHaveCount(3);
    await expect(page.locator('#dayPlannerList .pcal-hab.late')).toHaveCount(3);   // Estirar (franja Mañana ya pasó), Desayuno 9:30, Tomar agua 11:30; «Probar un prompt» es del Mediodía, la franja en curso: todavía no
    for (const id of ['a3', 'a4', 'b2']) await expect(hab(page, id)).toHaveClass(/late/);
    for (const id of ['b1', 'c1', 'c2', 'd1', 's1', 'i1']) await expect(hab(page, id)).not.toHaveClass(/late/);
    const est = await page.evaluate(() => {
      const g = (id, s) => getComputedStyle(document.querySelector(`#dayPlannerList .pcal-hab[data-hab="${id}"] ${s}`));
      return { tachado: g('a1', '.pcal-text').textDecorationLine, ambar: g('a3', '.pcal-text').color, normal: g('b1', '.pcal-text').color, borde: g('a3', '.pcal-hab-cb').borderTopColor };
    });
    expect(est.tachado).toBe('line-through');
    expect(est.ambar).toBe('rgb(255, 214, 154)');
    expect(est.normal).not.toBe(est.ambar);
    expect(est.borde).toBe('rgb(245, 166, 35)');
    // Más bajo que una actividad y con borde punteado; casilla chica a la derecha; no se arrastra ni se edita.
    const geo = await page.evaluate(() => {
      const f = document.querySelector('#dayPlannerList .pcal-hab[data-hab="b1"]'), a = [...document.querySelectorAll('#dayPlannerList .pcal-row:not(.pcal-hab)')].find((r) => r.offsetHeight),
        cb = f.querySelector('.pcal-hab-cb'), r = f.getBoundingClientRect(), c = cb.getBoundingClientRect();
      return { hF: r.height, hA: a ? a.getBoundingClientRect().height : 0, w: c.width, h: c.height, derecha: r.right - c.right, borde: getComputedStyle(f).borderTopStyle, drag: f.draggable, edit: f.hasAttribute('onclick') };
    });
    expect(geo.w).toBeLessThanOrEqual(18); expect(geo.h).toBeLessThanOrEqual(18);
    expect(geo.derecha).toBeLessThanOrEqual(14);
    expect(geo.borde).toBe('dashed');
    expect(geo.hF).toBeLessThan(geo.hA);
    expect(geo.drag).toBe(false); expect(geo.edit).toBe(false);
    expect(await sinScrollH(page)).toBe(true);
    await fotoEl(page, '#dayPlannerCard', 'dia-card-1280.png');
  });

  test('las filas de hábito no se editan ni abren nada; la «Selección» de actividades las deja afuera y la barra de progreso no las cuenta', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    await hab(page, 'b1').locator('.pcal-text').click();
    await expect(page.locator('#modal-plan-activity')).not.toHaveClass(/open/);
    expect(await page.evaluate(() => !!document.getElementById('ov-planner')?.classList.contains('show'))).toBe(false);
    await page.evaluate(() => plannerSelStart());
    await expect(page.locator('#dayPlannerList .pcal-row:not(.pcal-hab) .plsel-box').first()).toBeAttached();
    await expect(page.locator('#dayPlannerList .pcal-hab .plsel-box')).toHaveCount(0);
    await expect(page.locator('#dayPlannerList .pcal-hab .pcal-hab-cb')).toHaveCount(15);   // su casilla de hábito sigue
    await page.evaluate(() => plannerSelCancel());
    await expect(page.locator('#dayPlannerList .pdb-count')).toHaveText('0/2');
  });

  test('la casilla de la fila marca y desmarca hoy en el hábito y persiste tras recargar; con otra marca abre el menú del día', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    await hab(page, 'b1').locator('.pcal-hab-cb').click();
    await expect(hab(page, 'b1')).toHaveClass(/hecho/);
    await expect(hab(page, 'b1').locator('.pcal-hab-cb')).toHaveText('✓');
    expect(await page.evaluate(([hoy]) => S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy], [HOY])).toBe('done');
    // Persiste: recarga y sigue hecho.
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    await page.click('.nav-btn[data-tab="vida"]'); await fijar(page, 12, 0);
    await page.evaluate(() => { localStorage.setItem('cdm_inicioDia', 'null'); renderDayPlanner(); });
    expect(await page.evaluate(([hoy]) => (S.habitTrackers.vida.find((h) => h.id === 'b1').days || {})[hoy], [HOY])).toBe('done');
    await expect(hab(page, 'b1')).toHaveClass(/hecho/);
    // Desmarcar.
    await hab(page, 'b1').locator('.pcal-hab-cb').click();
    await expect(hab(page, 'b1')).not.toHaveClass(/hecho/);
    expect(await page.evaluate(([hoy]) => (S.habitTrackers.vida.find((h) => h.id === 'b1').days || {})[hoy] || null, [HOY])).toBeNull();
    // Parcial puesto a mano: la casilla muestra ½ y tocarla abre el menú (no pisa la marca).
    await page.evaluate(([hoy]) => { S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy] = 'partial'; renderDayPlanner(); }, [HOY]);
    await expect(hab(page, 'b1').locator('.pcal-hab-cb')).toHaveText('½');
    await hab(page, 'b1').locator('.pcal-hab-cb').click();
    await expect(page.locator('.hdm-menu')).toHaveCount(1);
    expect(await page.evaluate(([hoy]) => S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy], [HOY])).toBe('partial');
    expect(await page.evaluate(() => !!document.getElementById('ov-planner')?.classList.contains('show'))).toBe(false);   // la casilla no abre el panel de Planificación
  });

  test('ámbar según el reloj: marcar lo saca del ámbar y el paso del tiempo lo pone, sin recargar', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    await expect(hab(page, 'b2')).toHaveClass(/late/);
    await hab(page, 'b2').locator('.pcal-hab-cb').evaluate((b) => b.click());   // click por DOM: la ventana de alinear-columnas puede dejar la fila fuera de la vista
    await expect(hab(page, 'b2')).not.toHaveClass(/late/);
    await expect(hab(page, 'b2')).toHaveClass(/hecho/);
    await expect(hab(page, 'b1')).not.toHaveClass(/late/);   // 12:30 todavía no
    await fijar(page, 13, 0);
    await page.evaluate(() => plannerAhoraTick());
    await expect(hab(page, 'b1')).toHaveClass(/late/);        // ya pasaron las 12:30
    await expect(hab(page, 'c1')).not.toHaveClass(/late/);    // la franja Tarde todavía no terminó
    await fijar(page, 20, 0);
    await page.evaluate(() => plannerAhoraTick());
    await expect(hab(page, 'c1')).toHaveClass(/late/);        // Tarde ya pasó
    await expect(hab(page, 'd1')).not.toHaveClass(/late/);    // Noche en curso
    await expect(hab(page, 'b2')).not.toHaveClass(/late/);    // hecho: nunca ámbar
  });

  test('390: la lista de la card Planificación del día con hábitos no genera scroll horizontal y todo cabe en la card', async ({ cmPage: page }) => {
    await preparar(page, 390, 12, 0);
    expect(await nombresLista(page)).toEqual(ORDEN);
    expect(await sinScrollH(page)).toBe(true);
    const caja = await page.evaluate(() => {
      const c = document.getElementById('dayPlannerCard').getBoundingClientRect();
      return [...document.querySelectorAll('#dayPlannerList .pcal-hab')].map((r) => { const b = r.getBoundingClientRect(), cb = r.querySelector('.pcal-hab-cb').getBoundingClientRect(); return { dentro: b.right <= c.right + 0.5 && b.left >= c.left - 0.5, cb: cb.right <= b.right + 0.5 }; });
    });
    expect(caja.length).toBe(15);
    expect(caja.every((x) => x.dentro && x.cb)).toBe(true);
    await fotoEl(page, '#dayPlannerCard', 'dia-card-390.png');
  });

  test('vista Día del panel: cada hábito en su hora (o al inicio de su franja) en un carril al costado, sin pisar las actividades', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    await abrirDia(page);
    await esperar(page);   // termina la animación de apertura del panel (si no, las medidas salen escaladas)
    await expect(page.locator('#plov-list-dia .pcal-hab-chip')).toHaveCount(15);
    await expect(chip(page, 'e1')).toHaveCount(0);
    const pos = await page.evaluate(() => {
      const trEl = document.querySelector('#plov-list-dia .pcal-track'), tr = trEl.getBoundingClientRect(), px = +trEl.dataset.hourpx;
      const y = (id) => document.querySelector(`#plov-list-dia .pcal-hab-chip[data-hab="${id}"]`).getBoundingClientRect().top - tr.top;
      const bl = document.querySelector('#plov-list-dia .pcal-block[data-id="t1"]').getBoundingClientRect();
      return { px, a2: y('a2'), a1: y('a1'), b2: y('b2'), b1: y('b1'), s1: y('s1'), bloque: bl.top - tr.top, fuera: [...document.querySelectorAll('#plov-list-dia .pcal-hab-chip')].every((c) => c.getBoundingClientRect().left >= tr.right - 1) };
    });
    const t = (min) => (min - 300) / 60 * pos.px;
    expect(pos.a2).toBeCloseTo(t(300), -1);    // franja Mañana: al inicio (5:00)
    expect(pos.a1).toBeCloseTo(t(420), -1);    // 7:00
    expect(pos.b2).toBeCloseTo(t(690), -1);    // 11:30
    expect(pos.b1).toBeCloseTo(t(750), -1);    // 12:30
    expect(pos.s1).toBeGreaterThanOrEqual(t(1350) - 1);   // 22:30 (si se pisara con otro, baja un poco)
    expect(pos.bloque).toBeCloseTo(t(600), -1);            // la actividad de las 10:00 sigue en su lugar
    expect(pos.fuera).toBe(true);
    // Los chips no se pisan entre sí.
    const pisan = await page.evaluate(() => { const r = [...document.querySelectorAll('#plov-list-dia .pcal-hab-chip')].map((c) => c.getBoundingClientRect()); let n = 0; for (let i = 1; i < r.length; i++) if (r[i].top < r[i - 1].bottom - 1) n++; return n; });
    expect(pisan).toBe(0);
    // Color de su sección, ámbar, tachado y casilla chica a la derecha.
    expect(await chip(page, 's1').getAttribute('style')).toContain('--c-salud');
    await expect(chip(page, 'a3')).toHaveClass(/late/);
    await expect(chip(page, 'a1')).toHaveClass(/hecho/);
    expect(await page.evaluate(() => { const c = document.querySelector('#plov-list-dia .pcal-hab-chip[data-hab="b1"]'), cb = c.querySelector('.pcal-hab-cb').getBoundingClientRect(), r = c.getBoundingClientRect(); return cb.width <= 18 && r.right - cb.right <= 10; })).toBe(true);
    await fotoEl(page, '#plov-list-dia', 'dia-panel-1280.png');
    // La casilla marca el hábito (sin abrir el modal de actividad) y la card de Vida lo refleja.
    await chip(page, 'b1').locator('.pcal-hab-cb').click();
    await expect(chip(page, 'b1')).toHaveClass(/hecho/);
    expect(await page.evaluate(([hoy]) => S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy], [HOY])).toBe('done');
    await expect(hab(page, 'b1')).toHaveClass(/hecho/);
    await expect(page.locator('#modal-plan-activity')).not.toHaveClass(/open/);
    // Tocar el chip (fuera de la casilla) no crea ni edita nada.
    await chip(page, 'b1').locator('.pcal-text').click();
    await expect(page.locator('#modal-plan-activity')).not.toHaveClass(/open/);
    // La vista Semana no los trae.
    await page.evaluate(() => plannerOverlayTab('semana'));
    await expect(page.locator('#plov-list-semana .pcal-week-grid')).toBeVisible();
    await expect(page.locator('#plov-list-semana .pcal-hab, #plov-list-semana .pcal-hab-chip')).toHaveCount(0);
  });

  test('390: la vista Día con hábitos no genera scroll horizontal (ni dentro del calendario)', async ({ cmPage: page }) => {
    await preparar(page, 390, 12, 0);
    await abrirDia(page);
    await expect(page.locator('#plov-list-dia .pcal-hab-chip')).toHaveCount(15);
    expect(await sinScrollH(page)).toBe(true);
    const dentro = await page.evaluate(() => { const s = document.querySelector('#plov-list-dia .pcal-day-scroll'); return { sc: s.scrollWidth <= s.clientWidth + 1, tr: document.querySelector('#plov-list-dia .pcal-track').getBoundingClientRect().width }; });
    expect(dentro.sc).toBe(true);
    expect(dentro.tr).toBeGreaterThan(120);
    await chip(page, 'b1').scrollIntoViewIfNeeded();
    await fotoEl(page, '#plov-list-dia .pcal-day-scroll', 'dia-panel-390.png');
  });

  test('Vida a 1536: Planificación del día sigue terminando a la par de la Lista de tareas (su fila) con los hábitos en la lista; «+N más» cuenta también las filas de hábito', async ({ cmPage: page }) => {
    const muchas = Array.from({ length: 30 }, (_, i) => ({ id: 'm' + i, text: 'Actividad ' + (i + 1), time: String(8 + Math.floor(i / 3)).padStart(2, '0') + ':' + String((i % 3) * 20).padStart(2, '0'), duration: 20, priority: 2, area: 'vida', done: false }));
    await preparar(page, 1536, 12, 0, { tareas: muchas, alto: 1000 });
    // La fila 2 de Vida la manda la Lista de tareas (Planificación se estira hasta ahí): se la llena para que mande ella.
    await page.evaluate(([hoy]) => { S.goals = { [hoy]: Array.from({ length: 16 }, (_, i) => ({ id: 'g' + i, text: 'Tarea ' + (i + 1), done: false, priority: 'mid', q: ['ui', 'un', 'ni', 'nn'][i % 4] })) }; renderMetasReadonly(); }, [HOY]);
    await esperar(page);   // sin volver a medir a mitad de la animación de entrada de las filas
    // Posición en el layout (offsetTop encadenado), no el rect: las cards entran con una animación de desplazamiento (igual que tests/alinear-columnas.spec.js).
    const bottom = (sel) => page.evaluate((q) => { const el = document.querySelector(q); let t = 0; for (let e = el; e; e = e.offsetParent) t += e.offsetTop; return t + el.getBoundingClientRect().height; }, sel);
    const fondoCard = await bottom('#dayPlannerCard'), fondoTar = await bottom('#metas-readonly-card');
    expect(Math.abs(fondoCard - fondoTar)).toBeLessThanOrEqual(2);
    const total = await page.locator('#dayPlannerList .pcal-list > .pcal-row').count(), vis = await page.locator('#dayPlannerList .pcal-list > .pcal-row:visible').count();
    expect(total).toBe(30 + 15);
    expect(vis).toBeLessThan(total); expect(vis).toBeGreaterThan(0);
    await expect(page.locator('#dayPlannerList .alin-mas')).toHaveText(`+${total - vis} más`);
    // La ventana sigue a la hora: lo próximo (12:30) está a la vista y lo de las 5:00 queda afuera.
    await expect(page.locator('#dayPlannerList .pcal-hab[data-hab="b1"]:visible')).toHaveCount(1);
    await expect(page.locator('#dayPlannerList .pcal-hab[data-hab="a2"]:visible')).toHaveCount(0);
    await fotoEl(page, '#tab-vida', 'dia-vida-1536.png');
  });

  test('una hora exacta cae en la franja que la contiene, también en los bordes del día', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    const r = await page.evaluate(() => {
      const F = habitFranjas();
      return {
        nombres: F.map((f) => f.n),
        ini: F.map((f) => f.a), fin: F.map((f) => f.b),
        h: ['03:00', '05:00', '09:44', '09:45', '14:29', '14:30', '19:14', '19:15', '23:59'].map((t) => habitFranjaDe(habitMomentoDe({ momento: 'hora', hora: t }, F).min, F)),
        sinCampo: habitMomentoDe({ name: 'x' }, F),
        horaMala: habitMomentoDe({ momento: 'hora', hora: 'zz' }, F),
      };
    });
    expect(r.nombres).toEqual(['Mañana', 'Mediodía', 'Tarde', 'Noche']);
    expect(r.ini[0]).toBe(300);
    expect(r.fin[3]).toBe(1440);
    expect(r.h).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
    expect(r.sinCampo.fi).toBe(-1);
    expect(r.horaMala.fi).toBe(-1);
  });

  test('el inicio del día dinámico mueve el inicio de las franjas: con el día arrancado a las 8:00 la franja Mañana cae a las 8:00', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    await page.evaluate(() => { localStorage.setItem('cdm_inicioDia', JSON.stringify({ fecha: getActiveDate(), min: 480 })); renderDayPlanner(); });
    await expect(hab(page, 'a3')).toHaveAttribute('data-pos', '480');
    await expect(hab(page, 'c1')).toHaveAttribute('data-pos', String(Math.round(480 + 0.5 * (1440 - 480))));
  });

  test('sin hábitos con momento la lista de Planificación queda como siempre; con uno solo, aparece solo ese', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('.nav-btn[data-tab="vida"]');
    await fijar(page, 12, 0);
    await expect(page.locator('#dayPlannerList .pcal-hab')).toHaveCount(0);
    await page.evaluate(() => { S.habitTrackers.vida[0].momento = 'noche'; S.habitTrackers.vida.push({ id: 'z9', name: 'Sin momento', emoji: '', days: {} }); renderHabitsCard('vida'); renderDayPlanner(); });
    await expect(page.locator('#dayPlannerList .pcal-hab')).toHaveCount(1);
    await expect(page.locator('#dayPlannerList .pcal-hab[data-hab="z9"]')).toHaveCount(0);
    await expect(page.locator('#habit-hoy-vida')).toHaveCount(0);
  });

  test('editar y guardar el momento (franja o hora exacta) se ve en Planificación del día y persiste tras recargar; Cualquiera lo quita', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('.nav-btn[data-tab="vida"]');
    await fijar(page, 12, 0);
    await page.evaluate(() => { localStorage.setItem('cdm_inicioDia', 'null'); });
    // Nuevo hábito con hora exacta, desde la ventana.
    await page.click('#vida-habits-wrap button:has-text("+ Hábito")');
    await page.fill('#habitName', 'Tomar vitaminas');
    await expect(page.locator('#habitMomChips .hm-chip')).toHaveText(['Mañana', 'Mediodía', 'Tarde', 'Noche', 'Hora exacta', 'Cualquiera']);
    await expect(page.locator('#habitMomChips .hm-chip.sel')).toHaveText('Cualquiera');   // por defecto: Cualquiera
    await expect(page.locator('#habitMomHoraWrap')).toBeHidden();
    await page.click('#habitMomChips .hm-chip[data-v="hora"]');
    await expect(page.locator('#habitMomHoraWrap')).toBeVisible();
    await page.fill('#habitMomHora', '');
    await page.click('#modal-habit button:has-text("Guardar")');
    await expect(page.locator('#modal-habit')).toHaveClass(/open/);                          // sin hora no guarda
    await page.fill('#habitMomHora', '08:15');
    await page.click('#modal-habit button:has-text("Guardar")');
    await expect(page.locator('#modal-habit')).not.toHaveClass(/open/);
    const fila = page.locator('#dayPlannerList .pcal-hab', { hasText: 'Tomar vitaminas' });
    await expect(fila.locator('.pcal-row-time')).toHaveText('8:15');
    await expect(fila).toHaveClass(/late/);                                                  // 8:15 < ahora (12:00) y sin marcar
    // Recarga: el campo sobrevive y la fila sigue ahí.
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    const h = await page.evaluate(() => S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas'));
    expect(h.momento).toBe('hora');
    expect(h.hora).toBe('08:15');
    await page.click('.nav-btn[data-tab="vida"]'); await fijar(page, 12, 0);
    await page.evaluate(() => renderDayPlanner());
    await expect(page.locator('#dayPlannerList .pcal-hab', { hasText: 'Tomar vitaminas' })).toHaveCount(1);
    // Editar: pasa a franja Tarde; la ventana abre con lo guardado.
    await page.evaluate(() => setHabit('vida', S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas').id));
    await page.click('#vida-habits-wrap .icon-btn[title="Editar"]');
    await expect(page.locator('#habitMomChips .hm-chip.sel')).toHaveText('Hora exacta');
    await expect(page.locator('#habitMomHora')).toHaveValue('08:15');
    await page.click('#habitMomChips .hm-chip[data-v="tarde"]');
    await expect(page.locator('#habitMomHoraWrap')).toBeHidden();
    await page.click('#modal-habit button:has-text("Guardar")');
    const h2 = await page.evaluate(() => S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas'));
    expect(h2.momento).toBe('tarde');
    expect('hora' in h2).toBe(false);
    await expect(page.locator('#dayPlannerList .pcal-hab', { hasText: 'Tomar vitaminas' }).locator('.pcal-row-time')).toHaveText('Tarde');
    // Cualquiera lo quita (campo ausente) y sale de la línea de tiempo.
    await page.click('#vida-habits-wrap .icon-btn[title="Editar"]');
    await page.click('#habitMomChips .hm-chip[data-v=""]');
    await page.click('#modal-habit button:has-text("Guardar")');
    const h3 = await page.evaluate(() => S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas'));
    expect('momento' in h3).toBe(false);
    await expect(page.locator('#dayPlannerList .pcal-hab')).toHaveCount(0);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.click('#vida-habits-wrap .icon-btn[title="Editar"]');
      await page.click('#habitMomChips .hm-chip[data-v="hora"]'); await esperar(page);
      await page.locator('#modal-habit .modal').screenshot({ path: path.join(SHOTS, 'editar-1280.png') });
    }
  });

  test('390: la ventana de editar no genera scroll horizontal', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('.nav-btn[data-tab="vida"]');
    await page.click('#vida-habits-wrap button:has-text("+ Hábito")');
    await page.click('#habitMomChips .hm-chip[data-v="hora"]');
    await expect(page.locator('#habitMomHoraWrap')).toBeVisible();
    expect(await sinScrollH(page)).toBe(true);
    const caja = await page.evaluate(() => { const m = document.querySelector('#modal-habit .modal').getBoundingClientRect(); const c = document.querySelector('#habitMomChips').getBoundingClientRect(); return { mR: m.right, cR: c.right, w: window.innerWidth }; });
    expect(caja.cR).toBeLessThanOrEqual(caja.mR + 1);
    expect(caja.mR).toBeLessThanOrEqual(caja.w + 1);
  });

  test('los hábitos que se marcan solos con el sueño siguen marcándose solos (también con momento) y se ven marcados en Planificación', async ({ cmPage: page }) => {
    await page.click('.nav-btn[data-tab="vida"]');
    await fijar(page, 12, 0);
    const r = await page.evaluate(([hoy]) => {
      const h = { id: 'au1', name: 'Dormir bien', emoji: '', days: {}, momento: 'manana', auto: { type: 'sleep', metric: 'hours_min', horas: 7 } };
      S.habitTrackers.vida = [h];
      S.sleepLog = S.sleepLog || {};
      S.sleepLog[hoy] = { bedtime: '23:00', waketime: '07:00' };
      const cambio = _habitSleepSyncDia(h, hoy);
      renderHabitsCard('vida'); renderDayPlanner();
      return { cambio, est: h.days[hoy], marca: document.querySelector('#dayPlannerList .pcal-hab[data-hab="au1"] .pcal-hab-cb').textContent, auto: h.auto.type };
    }, [HOY]);
    expect(r.auto).toBe('sleep');
    expect(r.cambio).toBe(true);
    expect(r.est).toBe('done');
    expect(r.marca).toBe('✓');
  });
});
