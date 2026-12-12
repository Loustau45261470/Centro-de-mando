// Objetivos: «Año» es una vista aparte (Año · Trim · meses), no metas del año apiladas arriba de los trimestrales.
// Datos inventados. Reloj fijo: jueves 2 de julio de 2026 (T3 2026).
'use strict';
const { test, expect } = require('./support/fixtures');

const AHORA = new Date(2026, 6, 2, 12, 0);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);
const obj = (id, text, category, extra = {}) => Object.assign({ id, text, category, done: false, link: null }, extra);

async function sembrar(page, { metas = [], objetivos = [] } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, objetivos }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't3-2026', periods: [{ id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: objetivos }] };
    S.monthlyGoals = {};
    S.routineLog = {};
    S.transactions = [];
    saveState();
  }, { metas, objetivos });
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(() => { Object.keys(_qobjActiveMonth).forEach((k) => delete _qobjActiveMonth[k]); renderQuarterlyObjectives(); });
}

const wrap = (page) => page.locator('#qobj-wrap-vida');
const tabs = (page) => wrap(page).locator('.qobj-month-tab');

const METAS = [meta('a1', 'Leer 12 libros', 'vida'), meta('a2', 'Correr una media maratón', 'vida')];
const OBJS = [
  obj(1, 'Terminar el libro de historia', 'Vida', { annualId: 'a1' }),
  obj(2, 'Salir a correr tres veces por semana', 'Vida'),
  obj(3, 'Ordenar el escritorio', 'Vida'),
];

test.describe('objetivos: Año como vista aparte', () => {
  test('las pestañas quedan Año · Trim · tres meses · Conexiones, y Trim es la vista por defecto', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: METAS, objetivos: OBJS });
    await expect(tabs(cmPage)).toHaveCount(6);
    await expect(tabs(cmPage).nth(0)).toHaveText('Año');
    await expect(tabs(cmPage).nth(1)).toHaveText('Trim');
    await expect(tabs(cmPage).nth(2)).toHaveText(/jul/i);
    await expect(tabs(cmPage).nth(3)).toHaveText(/ago/i);
    await expect(tabs(cmPage).nth(4)).toHaveText(/sep/i);
    await expect(tabs(cmPage).nth(5)).toHaveText(/Conexiones/);
    await expect(tabs(cmPage).nth(1)).toHaveClass(/active/);
  });

  test('Año: solo los bloques de metas del año, sin trimestrales colgados ni resumen', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: METAS, objetivos: OBJS });
    await tabs(cmPage).nth(0).click();
    await expect(tabs(cmPage).nth(0)).toHaveClass(/active/);
    await expect(wrap(cmPage).locator('.ma-grupo')).toHaveCount(2);
    await expect(wrap(cmPage).locator('.ma-annual')).toHaveCount(2);
    await expect(wrap(cmPage).locator('.ma-mtt b').nth(0)).toHaveText('Leer 12 libros');
    await expect(wrap(cmPage).locator('.qobj-item')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.qobj-progress-row')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.ma-add')).toBeVisible();
    await expect(wrap(cmPage)).not.toContainText('Sin meta anual');
  });

  test('Trim: trimestrales sin bloques del año ni «Sin meta anual», con chip «↑ meta» en el que aporta', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: METAS, objetivos: OBJS });
    await expect(wrap(cmPage).locator('.ma-grupo')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.ma-annual')).toHaveCount(0);
    await expect(wrap(cmPage)).not.toContainText('Sin meta anual');
    await expect(wrap(cmPage).locator('.ma-add')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.qobj-item')).toHaveCount(3);
    await expect(wrap(cmPage).locator('.qobj-progress-row')).toHaveCount(1);
    const chips = wrap(cmPage).locator('.qobj-item .ma-tag');
    await expect(chips).toHaveCount(1);
    await expect(chips).toHaveText('↑ Leer 12 libros');
    await expect(chips).toHaveAttribute('title', 'Leer 12 libros');
    await expect(wrap(cmPage).locator('.qobj-item', { hasText: 'Terminar el libro de historia' }).locator('.ma-tag')).toHaveCount(1);
  });

  test('Trim: el chip escapa el texto de la meta y no aparece si la meta ya no existe', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [meta('a1', '<b>Leer</b> "mucho"', 'vida')], objetivos: [obj(1, 'Uno', 'Vida', { annualId: 'a1' }), obj(2, 'Dos', 'Vida', { annualId: 'borrada' })] });
    const chips = wrap(cmPage).locator('.qobj-item .ma-tag');
    await expect(chips).toHaveCount(1);
    await expect(chips).toHaveText('↑ <b>Leer</b> "mucho"');
    await expect(wrap(cmPage).locator('.qobj-item .ma-tag b')).toHaveCount(0);
  });

  test('Año sin metas: estado vacío con el botón para agregar', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], objetivos: OBJS });
    await tabs(cmPage).nth(0).click();
    await expect(wrap(cmPage)).toContainText('Sin metas del año para 2026 en esta sección');
    await expect(wrap(cmPage).locator('.ma-add')).toBeVisible();
    await expect(wrap(cmPage).locator('.ma-grupo')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.qobj-item')).toHaveCount(0);
  });

  test('cambiar de trimestre desde Año se queda en Año; desde un mes vuelve a Trim', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: METAS, objetivos: OBJS });
    await tabs(cmPage).nth(0).click();
    await wrap(cmPage).locator('button[title="Trimestre siguiente"]').click();
    await expect(wrap(cmPage).locator('.qobj-period-trigger')).toContainText('T4 2026');
    await expect(tabs(cmPage).nth(0)).toHaveClass(/active/);
    await tabs(cmPage).nth(2).click();
    await expect(tabs(cmPage).nth(2)).toHaveClass(/active/);
    await wrap(cmPage).locator('button[title="Trimestre anterior"]').click();
    await expect(wrap(cmPage).locator('.qobj-period-trigger')).toContainText('T3 2026');
    await expect(tabs(cmPage).nth(1)).toHaveClass(/active/);
  });

  test('borrar el período activo desde Año mantiene Año', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: METAS, objetivos: OBJS });
    await cmPage.evaluate(() => {
      S.quarterlyObjectives.periods.push({ id: 'p-x', label: 'Prueba manual', flat: true, note: null, objectives: [] });
      S.quarterlyObjectives.activePeriod = 'p-x';
      renderQuarterlyObjectives();
    });
    await cmPage.evaluate(() => { selectMonthView('vida', 'anio'); });
    await cmPage.evaluate(() => { borrarPeriodo('p-x'); });
    await expect(tabs(cmPage).nth(0)).toHaveText('Año');
    await expect(tabs(cmPage).nth(0)).toHaveClass(/active/);
  });
});

// Capturas de la card de Vida (Año y Trim, 1280 y 390): solo corren con OBJ_CAPTURAS=<carpeta>.
test.describe('objetivos: capturas', () => {
  test.skip(!process.env.OBJ_CAPTURAS, 'solo con OBJ_CAPTURAS');
  test('card de Vida en Año y Trim a 1280 y 390', async ({ cmPage }) => {
    const metas = [
      meta('a1', 'Leer 12 libros este año', 'vida', { link: { type: 'gym', metric: 'sesiones', target: 100 }, milestones: [{ id: 'h1', text: 'Terminar el sexto libro', date: '2026-09-15', done: false }] }),
      meta('a2', 'Correr una media maratón', 'vida'),
    ];
    await sembrar(cmPage, { metas, objetivos: OBJS });
    const dir = process.env.OBJ_CAPTURAS;
    for (const [w, h] of [[1280, 900], [390, 900]]) {
      await cmPage.setViewportSize({ width: w, height: h });
      await cmPage.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
      for (const [vista, idx] of [['anio', 0], ['trim', 1]]) {
        await tabs(cmPage).nth(idx).click();
        await expect(tabs(cmPage).nth(idx)).toHaveClass(/active/);
        await wrap(cmPage).locator('.card').screenshot({ path: `${dir}/obj-${vista}-${w}.png` });
      }
    }
  });
});
