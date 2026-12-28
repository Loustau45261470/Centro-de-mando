// Mapa del año (M3 de la maqueta de metas anuales): pestaña «Año» en el overlay de Planificación, al lado de Día y Semana.
// Una fila por meta del año, una columna por trimestre; en cada casilla los trimestrales (● logrado, ◐ en curso, ○ no logrado) y los hitos (◇).
// Datos de ejemplo = los de la maqueta (8 materias 7/8, 200 entrenos 171/200, Superávit $5 M 84 %, 5 clientes 2/5). Reloj fijo: martes 8/12/2026 (T4).
// Corre en escritorio (1280) y en celu (390): a 390 la tabla se desliza de costado y la página no.
'use strict';
const { test, expect } = require('./support/fixtures');

const AHORA = new Date(2026, 11, 8, 12, 0);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Las cuatro metas de la maqueta, con sus trimestrales e hitos.
const METAS = () => [
  meta('m1', '8 materias', 'conocimiento', { link: { type: 'law', modo: 'aprobadas', target: 8 }, milestones: [{ id: 'h1', text: 'Civil III', date: '2026-12-17', done: false }] }),
  meta('m2', '200 entrenos', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 } }),
  meta('m3', 'Superávit $5 M', 'finanzas', { link: { type: 'finance', metric: 'superavit', target: 5000000 } }),
  meta('m4', '5 clientes', 'ia', { milestones: [
    { id: 'c1', text: 'Primer cliente', date: '', done: true }, { id: 'c2', text: 'Segundo cliente', date: '', done: true },
    { id: 'c3', text: 'Tercer cliente', date: '', done: false }, { id: 'c4', text: 'Cuarto cliente', date: '', done: false },
    { id: 'c5', text: 'Cierre', date: '2026-12-20', done: false }] }),
];
const gym50 = { type: 'gym', metric: 'sesiones', target: 50 };
const sup = (t) => ({ type: 'finance', metric: 'superavit', target: t });
const PERIODOS = () => [
  { id: 't1-2026', label: 'T1 2026', flat: false, note: null, objectives: [] },
  { id: 't2-2026', label: 'T2 2026', flat: false, note: null, objectives: [
    { id: 11, text: 'Entrenar 50 veces', done: false, link: gym50, annualId: 'm2' },
    { id: 12, text: '1er cliente', done: true, link: null, annualId: 'm4' }] },
  { id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: [
    { id: 21, text: '2 aprobadas', done: true, link: null, annualId: 'm1' },
    { id: 22, text: 'Penal II', done: false, link: null, annualId: 'm1' },
    { id: 23, text: 'Superávit del trimestre', done: false, link: sup(1200000), annualId: 'm3' },
    { id: 24, text: '2do cliente', done: true, link: null, annualId: 'm4' },
    { id: 25, text: 'Un objetivo suelto', done: false, link: null }] },
  { id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [
    { id: 31, text: 'Civil II', done: true, link: null, annualId: 'm1' },
    { id: 32, text: 'Entrenar 50 veces', done: false, link: gym50, annualId: 'm2' },
    { id: 33, text: 'Superávit del trimestre', done: false, link: sup(1400000), annualId: 'm3' },
    { id: 34, text: '3 propuestas', done: false, link: null, annualId: 'm4' }] },
];

async function sembrar(page, { metas = METAS(), periodos = PERIODOS(), extra = null } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, periodos, extra }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: periodos };
    const dia = (ini, n) => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.UTC(2026, ini[0], ini[1] + i)).toISOString().slice(0, 10) }));
    // sesiones por trimestre: 52 · 38 · 48 · 33 = 171
    S.routineLog = { r1: [...dia([0, 1], 52), ...dia([3, 1], 38), ...dia([6, 1], 48), ...dia([9, 1], 33)] };
    // superávit por trimestre: 1,3 · 1,1 · 0,9 · 0,9 M = 4,2 M (84 % de 5 M)
    const ing = (id, fecha, monto) => ({ id, type: 'income', amount: monto, currency: 'ARS', date: fecha, category: 'Sueldo' });
    S.transactions = [ing('t1', '2026-02-01', 1300000), ing('t2', '2026-05-01', 1100000), ing('t3', '2026-08-01', 900000), ing('t4', '2026-11-01', 900000)];
    // 7 de 8 materias aprobadas: 2 en T1, 2 en T2, 2 en T3, 1 en T4
    const fechas = ['2026-01-20', '2026-03-10', '2026-04-15', '2026-06-10', '2026-07-12', '2026-09-20', '2026-11-18'];
    S.lawProgress = { years: [{ id: 'y1', label: 'Año 1', subjects: Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, name: 'Materia ' + i, done: i < 7, doneAt: i < 7 ? fechas[i] : undefined })) }] };
    S.sleepLog = {};
    if (extra) (0, eval)('(' + extra + ')')();
    saveState();
  }, { metas, periodos, extra: extra ? String(extra) : null });
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
}
async function abrir(page, opts) {
  await sembrar(page, opts);
  await page.evaluate(() => { plannerOverlayOpen(); plannerOverlayTab('anio'); });
  await expect(page.locator('#plov-pane-anio')).toBeVisible();
}

// Una casilla = lista de [clase, texto]; la fila = meta; la columna 1..4.
const casilla = (page, fila, q) => page.evaluate(({ fila, q }) => {
  const celdas = [...document.querySelectorAll('#plov-list-anio .mpa-map > .mpa-cell')];
  return [...celdas[(fila - 1) * 4 + (q - 1)].children].map(s => [s.className, s.textContent]);
}, { fila, q });
const texto = (page, fila, q) => casilla(page, fila, q).then(a => a.map(x => x[1]));

test.describe('mapa del año', () => {
  test('la pestaña «Año» existe junto a Tareas, Día y Semana, la tinta cae en la cuarta y se recuerda al redibujar', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    const tabs = page.locator('#ov-planner .plov-tab');
    await expect(tabs).toHaveText(['Tareas', 'Día', 'Semana', 'Año']);
    await expect(page.locator('#ov-planner .plov-tab.on')).toHaveText('Año');
    await expect(page.locator('#ov-planner .plov-tabs')).toHaveAttribute('data-on', 'anio');
    // La tinta animada se queda debajo de «Año» (transiciones congeladas: se espera el valor final).
    const centrada = (nombre) => page.evaluate((n) => {
      const t = [...document.querySelectorAll('#ov-planner .plov-tab')].find(b => b.textContent === n).getBoundingClientRect();
      const k = document.querySelector('#ov-planner .plov-tab-ink').getBoundingClientRect();
      return Math.abs((t.left + t.width / 2) - (k.left + k.width / 2));
    }, nombre);
    await expect.poll(() => centrada('Año')).toBeLessThan(6);
    await page.evaluate(() => plannerOverlayTab('semana'));
    await expect.poll(() => centrada('Semana')).toBeLessThan(6);
    await page.evaluate(() => plannerOverlayTab('dia'));
    await expect.poll(() => centrada('Día')).toBeLessThan(6);
    await page.evaluate(() => plannerOverlayTab('tareas'));
    await expect.poll(() => centrada('Tareas')).toBeLessThan(6);
    // Se queda en Año mientras el overlay siga abierto, aunque se redibuje (guardar una actividad, tildar algo…).
    await page.click('#ov-planner .plov-tab[data-d="anio"]');
    await page.evaluate(() => plannerOverlayRender());
    await expect(page.locator('#plov-pane-anio')).toBeVisible();
    await expect(page.locator('#plov-pane-dia')).toBeHidden();
    await expect(page.locator('#plov-pane-semana')).toBeHidden();
    expect(consoleErrors).toEqual([]);
  });

  test('título, encabezados y el trimestre actual (T4) resaltado en encabezado y celdas', async ({ cmPage: page }) => {
    await abrir(page);
    await expect(page.locator('#plov-list-anio .brj-ttl')).toHaveText(/▦ Mapa 2026\s*T4 en curso/);
    await expect(page.locator('#plov-yr-label')).toHaveText('2026');
    await expect(page.locator('#plov-list-anio .mpa-hd')).toHaveText(['Meta', 'T1 · ene–mar', 'T2 · abr–jun', 'T3 · jul–sep', 'T4 · oct–dic']);
    await expect(page.locator('#plov-list-anio .mpa-hd.mpa-now')).toHaveText('T4 · oct–dic');
    const ahora = await page.evaluate(() => [...document.querySelectorAll('#plov-list-anio .mpa-map > .mpa-cell')].map((c, i) => c.classList.contains('mpa-now') ? i % 4 + 1 : 0));
    expect(ahora).toEqual([0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 4]);
    await expect(page.locator('#plov-list-anio .mpa-leg')).toHaveText('● logrado◐ en curso○ no logrado◇ hito con fecha');
  });

  test('una fila por meta: raya del color del área, título y avance (7 / 8 · 171 / 200 · 84% · 2 / 5)', async ({ cmPage: page }) => {
    await abrir(page);
    const filas = page.locator('#plov-list-anio .mpa-rw');
    await expect(filas).toHaveCount(4);
    const leer = await filas.evaluateAll(fs => fs.map(f => [f.querySelector('div').firstChild.textContent, f.querySelector('small').textContent, getComputedStyle(f.querySelector('s')).backgroundColor]));
    expect(leer.map(x => x[0])).toEqual(['8 materias', '200 entrenos', 'Superávit $5 M', '5 clientes']);
    expect(leer.map(x => x[1])).toEqual(['7 / 8', '171 / 200', '84%', '2 / 5']);
    expect(new Set(leer.map(x => x[2])).size).toBe(4);   // cuatro áreas, cuatro colores
  });

  test('estados de cada casilla: ● logrado, ◐ en curso, ○ no logrado, lo sumado, «Sin plan» y los hitos', async ({ cmPage: page, consoleErrors }) => {
    await abrir(page);
    // 8 materias
    expect(await casilla(page, 1, 1)).toEqual([['y', '2 aprobadas']]);
    expect(await casilla(page, 1, 2)).toEqual([['y', '2 aprobadas']]);
    expect(await casilla(page, 1, 3)).toEqual([['y', '2 aprobadas'], ['n', 'Penal II']]);
    expect(await casilla(page, 1, 4)).toEqual([['y', 'Civil II'], ['h', 'Civil III · 17/12']]);
    // 200 entrenos: el trimestral muestra su número; sin trimestral, lo sumado
    expect(await casilla(page, 2, 1)).toEqual([['y', '52 sesiones']]);
    expect(await casilla(page, 2, 2)).toEqual([['n', '38 / 50']]);
    expect(await casilla(page, 2, 3)).toEqual([['y', '48 sesiones']]);
    expect(await casilla(page, 2, 4)).toEqual([['w', '33 / 50']]);
    // Superávit
    expect(await casilla(page, 3, 1)).toEqual([['y', '$1,3 M']]);
    expect(await casilla(page, 3, 2)).toEqual([['y', '$1,1 M']]);
    expect(await casilla(page, 3, 3)).toEqual([['n', '$0,9 M / 1,2']]);
    expect(await casilla(page, 3, 4)).toEqual([['w', '$0,9 M / 1,4']]);
    // 5 clientes: T1 sin nada → «Sin plan» (gris, sin clase)
    expect(await casilla(page, 4, 1)).toEqual([['', 'Sin plan']]);
    expect(await casilla(page, 4, 2)).toEqual([['y', '1er cliente']]);
    expect(await casilla(page, 4, 3)).toEqual([['y', '2do cliente']]);
    expect(await casilla(page, 4, 4)).toEqual([['w', '3 propuestas'], ['h', 'Cierre · 20/12']]);
    // El objetivo trimestral suelto (sin annualId) no aparece en ninguna casilla.
    expect(await page.locator('#plov-list-anio').innerText()).not.toContain('suelto');
    // El punto de cada estado lo pone el CSS (verde, anillo rojo, rombo ámbar).
    const marca = (clase) => page.evaluate((c) => { const s = document.querySelector('#plov-list-anio .mpa-cell .' + c); const b = getComputedStyle(s, '::before'); return [b.backgroundColor, b.borderTopWidth, b.transform]; }, clase);
    expect((await marca('n'))[1]).not.toBe('0px');
    expect((await marca('h'))[2]).not.toBe('none');
    expect(consoleErrors).toEqual([]);
  });

  test('un trimestral con la meta cumplida cuenta como logrado aunque no esté tildado; a mano, en el trimestre actual, queda en curso', async ({ cmPage: page }) => {
    const per = PERIODOS();
    per[3].objectives[1] = { id: 32, text: 'Entrenar 30 veces', done: false, link: { type: 'gym', metric: 'sesiones', target: 30 }, annualId: 'm2' };   // 33 ≥ 30
    await abrir(page, { periodos: per });
    expect(await casilla(page, 2, 4)).toEqual([['y', '33 / 30']]);
    expect(await casilla(page, 4, 4)).toEqual([['w', '3 propuestas'], ['h', 'Cierre · 20/12']]);
  });

  test('año anterior y siguiente: 2025 todo cerrado, 2027 sin nada vacío y su hito en su trimestre; «Hoy» vuelve', async ({ cmPage: page }) => {
    await abrir(page, { extra: () => {
      S.annualGoals['2025'] = [{ id: 'p1', text: 'Meta vieja', area: 'vida', why: '', link: null, done: false, milestones: [] }];
      S.annualGoals['2027'] = [{ id: 'f1', text: 'Meta nueva', area: 'salud', why: '', link: null, done: false, milestones: [{ id: 'k1', text: 'Maratón', date: '2027-05-09', done: false }] }];
    } });
    await page.click('.plov-wk-btn[aria-label="Año anterior"]');
    await expect(page.locator('#plov-yr-label')).toHaveText('2025');
    await expect(page.locator('#plov-list-anio .brj-ttl')).toHaveText(/▦ Mapa 2025\s*cerrado/);
    await expect(page.locator('#plov-list-anio .mpa-now')).toHaveCount(0);
    expect(await texto(page, 1, 1)).toEqual(['Sin plan']);
    expect(await texto(page, 1, 4)).toEqual(['Sin plan']);
    await page.click('.plov-wk-btn[aria-label="Año siguiente"]');
    await page.click('.plov-wk-btn[aria-label="Año siguiente"]');
    await expect(page.locator('#plov-yr-label')).toHaveText('2027');
    await expect(page.locator('#plov-list-anio .brj-ttl')).toHaveText(/▦ Mapa 2027\s*próximo/);
    await expect(page.locator('#plov-list-anio .mpa-now')).toHaveCount(0);
    expect(await texto(page, 1, 1)).toEqual(['—']);
    expect(await texto(page, 1, 2)).toEqual(['Maratón · 09/05']);
    expect(await texto(page, 1, 4)).toEqual(['—']);
    await page.click('#plov-pane-anio .plov-wk-today');
    await expect(page.locator('#plov-yr-label')).toHaveText('2026');
    await expect(page.locator('#plov-list-anio .mpa-hd.mpa-now')).toHaveText('T4 · oct–dic');
  });

  test('sin metas del año: estado vacío con botón que abre «Nueva meta del año» del año mostrado', async ({ cmPage: page }) => {
    await abrir(page, { metas: [], periodos: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] });
    await expect(page.locator('#plov-list-anio .mpa-map')).toHaveCount(0);
    await expect(page.locator('#plov-list-anio .brj-vacio')).toContainText('Todavía no cargaste metas para 2026.');
    await page.click('#plov-list-anio .brj-vacio button');
    await expect(page.locator('#agoal-title')).toHaveText('Nueva meta del año · 2026');
  });

  test('guardar una meta con el overlay abierto actualiza el mapa; la vista no escribe ningún dato', async ({ cmPage: page }) => {
    await abrir(page);
    const antes = await page.evaluate(() => JSON.stringify([S.annualGoals, S.quarterlyObjectives]));
    for (const t of ['semana', 'dia', 'anio']) await page.evaluate((t) => plannerOverlayTab(t), t);
    await page.evaluate(() => { plovYearShift(-1); plovYearShift(1); });
    expect(await page.evaluate(() => JSON.stringify([S.annualGoals, S.quarterlyObjectives]))).toBe(antes);
    await page.evaluate(() => { S.annualGoals['2026'].push({ id: 'm5', text: 'Meta recién cargada', area: 'vida', why: '', link: null, done: false, milestones: [] }); renderQuarterlyObjectives(); });
    await expect(page.locator('#plov-list-anio .mpa-rw')).toHaveCount(5);
  });

  test('todo texto viene escapado (meta, trimestral, hito)', async ({ cmPage: page, consoleErrors }) => {
    const mal = '<img src=x onerror="window.__xss=1">';
    const metas = [meta('x1', mal, 'vida', { milestones: [{ id: 'z1', text: mal, date: '2026-11-15', done: false }] })];
    const per = [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [{ id: 1, text: mal, done: false, link: null, annualId: 'x1' }] }];
    await abrir(page, { metas, periodos: per });
    await expect(page.locator('#plov-list-anio img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('#plov-list-anio .mpa-rw')).toContainText(mal);
    await expect(page.locator('#plov-list-anio .mpa-cell .w')).toHaveText(mal);
    await expect(page.locator('#plov-list-anio .mpa-cell .h')).toHaveText(mal + ' · 15/11');
    expect(consoleErrors).toEqual([]);
  });

  test('la página no se desliza de costado; la tabla sí a 390 (con «Meta» fija) y entra entera a 1280; Día y Semana siguen bien', async ({ cmPage: page }, testInfo) => {
    const celu = testInfo.project.name === 'chromium-mobile';
    await abrir(page);
    expect(await sinScrollH(page)).toBe(true);
    const medidas = await page.locator('#plov-list-anio .mpa-scroll').evaluate(s => ({ sw: s.scrollWidth, cw: s.clientWidth }));
    if (celu) {
      expect(await page.evaluate(() => window.innerWidth)).toBe(390);
      expect(medidas.sw).toBeGreaterThan(medidas.cw);
      await page.locator('#plov-list-anio .mpa-scroll').evaluate(s => { s.scrollLeft = 9999; });
      // Fijas: encabezado «Meta» y la meta de cada fila quedan pegados al borde izquierdo de la tabla.
      const pegadas = await page.evaluate(() => {
        const s = document.querySelector('#plov-list-anio .mpa-scroll').getBoundingClientRect().left;
        return [...document.querySelectorAll('#plov-list-anio .mpa-map > .mpa-rw, #plov-list-anio .mpa-map > .mpa-hd:first-child')].map(e => Math.abs(e.getBoundingClientRect().left - s) < 2);
      });
      expect(pegadas.every(Boolean)).toBe(true);
      expect(await sinScrollH(page)).toBe(true);
    } else {
      expect(medidas.sw).toBeLessThanOrEqual(medidas.cw);
    }
    // Día y Semana siguen funcionando.
    await page.evaluate(() => plannerOverlayTab('dia'));
    await expect(page.locator('#plov-pane-dia')).toBeVisible();
    await expect(page.locator('#plov-pane-anio')).toBeHidden();
    await expect(page.locator('#plov-list-dia .pcal-track')).toBeVisible();
    await page.evaluate(() => plannerOverlayTab('semana'));
    await expect(page.locator('#plov-pane-semana')).toBeVisible();
    await expect(page.locator('#plov-list-semana .pcal-track').first()).toBeVisible();
    expect(await sinScrollH(page)).toBe(true);
  });
});
