// Brújula del año (M1 de la maqueta de metas anuales): card A en Vida (arriba de todo) y versión B (anillos) en el Consejero.
// Una sola lectura de datos (annualCompassData) para las dos. Estos tests dibujan la card con TODAS las metas (annualCompassHTML sin filtro) para cubrir cada tipo de medición;
// el filtro por sección (Vida + generales) está en metas-seccion.spec.js. Datos de ejemplo = los de la maqueta. Reloj fijo: martes 8 de diciembre de 2026 = día 342 de 365.
'use strict';
const { test, expect } = require('./support/fixtures');

const AHORA = new Date(2026, 11, 8, 12, 0);
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);

// Las cuatro metas de la maqueta: Entrenar 200 veces (171), Aprobar 8 materias (7, con el final de Civil III el 17/12),
// Superávit $4,2 M de $5 M y Levantarme 7:00 el 80% de los días (74%).
const METAS = () => [
  meta('g1', 'Entrenar 200 veces', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 } }),
  meta('g2', 'Aprobar 8 materias', 'conocimiento', { link: { type: 'law', modo: 'aprobadas', target: 8 }, milestones: [{ id: 'h1', text: 'Final de Civil III', date: '2026-12-17', done: false }] }),
  meta('g3', 'Superávit del año', 'finanzas', { link: { type: 'finance', metric: 'superavit', target: 5000000 } }),
  meta('g4', 'Levantarme 7:00 el 80% de los días', 'vida', { link: { type: 'sleep', metric: 'wake_in', desde: '06:30', hasta: '07:00', target: 80 } }),
];

const brujulaTodas = (page) => page.evaluate(() => { document.getElementById("brujula-anual").innerHTML = annualCompassHTML("barras"); });

async function sembrar(page, { metas = METAS(), sesiones = 171, datos = true } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, sesiones, datos }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
    S.routineLog = {}; S.transactions = []; S.sleepLog = {}; S.lawProgress = { years: [] };
    if (datos) {
      const dia = (n) => { const d = new Date(Date.UTC(2026, 0, 1 + n)); return d.toISOString().slice(0, 10); };
      S.routineLog = { r1: Array.from({ length: sesiones }, (_, i) => ({ date: dia(i) })) };
      S.transactions = [{ id: 't1', type: 'income', amount: 4200000, currency: 'ARS', date: '2026-06-01', category: 'Sueldo' }];
      S.lawProgress = { years: [{ id: 'y1', label: 'Año 1', subjects: Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, name: 'Materia ' + i, done: i < 7, doneAt: i < 7 ? '2026-0' + (i + 1) + '-10' : undefined })) }] };
      // 342 noches registradas: 253 levantándose a las 7:00 (en la franja), el resto a las 9:00 → 74 %
      for (let i = 0; i < 342; i++) S.sleepLog[dia(i)] = { bedtime: '23:00', waketime: i < 253 ? '07:00' : '09:00' };
    }
    saveState();
  }, { metas, sesiones, datos });
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(() => renderQuarterlyObjectives());
  await brujulaTodas(page);
}

const card = (page) => page.locator('#brujula-anual');
const filas = (page) => card(page).locator('.brj-mt');

test.describe('brújula del año', () => {
  test('va debajo de la barra del día (nunca encima) y antes de Tendencias, y trae el % y el día del año', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await expect(card(cmPage)).toBeVisible();
    const orden = await cmPage.evaluate(() => {
      const c = document.getElementById('brujula-anual');
      return { antes: c.previousElementSibling.className, despues: c.nextElementSibling.id };
    });
    expect(orden.antes).toContain('day-progress-wrap');   // la barra del horario va arriba de todo (pedido del usuario 15/12)
    expect(orden.despues).toBe('tend-vida');          // sin tira de KPIs en Vida (sacada a pedido del usuario)
    await expect(card(cmPage).locator('.brj-ttl')).toHaveText(/◎ Brújula 2026\s*4 metas/);
    await expect(card(cmPage).locator('.brj-yrhead b')).toHaveText('94%');       // 342 / 365 = 93,7 %
    await expect(card(cmPage).locator('.brj-yrhead span')).toHaveText('del año · día 342 de 365');
    expect(consoleErrors).toEqual([]);
  });

  test('pista de 12 meses: pasados llenos, el actual parcial (8/31), futuros vacíos, con las iniciales', async ({ cmPage }) => {
    await sembrar(cmPage);
    const meses = card(cmPage).locator('.brj-yr i');
    await expect(meses).toHaveCount(12);
    await expect(card(cmPage).locator('.brj-yr i.p')).toHaveCount(11);
    await expect(card(cmPage).locator('.brj-yr i.n')).toHaveCount(1);
    expect(await card(cmPage).locator('.brj-yr i.n').evaluate((e) => e.style.getPropertyValue('--f'))).toBe('25.81%');
    await expect(card(cmPage).locator('.brj-yrl span')).toHaveText(['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']);
  });

  test('las cuatro metas de la maqueta: valores, barras, marca de ritmo solo en las contables y textos de estado', async ({ cmPage }) => {
    await sembrar(cmPage);
    await expect(filas(cmPage)).toHaveCount(4);
    const v = (i) => filas(cmPage).nth(i);
    // Entrenar: 171 / 200, atrás, faltan 16 sesiones
    await expect(v(0).locator('.brj-mtt b')).toHaveText('Entrenar 200 veces');
    await expect(v(0).locator('.brj-mtt span')).toHaveText('171 / 200');
    expect(await v(0).locator('.brj-bar > u').evaluate((e) => e.style.width)).toBe('85.5%');
    expect(await v(0).locator('.brj-bar > q').evaluate((e) => parseFloat(e.style.left))).toBeCloseTo(342 / 365 * 100, 1);
    expect(await v(0).locator('.brj-bar > em').evaluate((e) => [e.style.left, e.style.width])).toEqual(['85.5%', '8.2%']);
    await expect(v(0).locator('.brj-st .at')).toHaveText('Atrás · faltan 16 sesiones para ponerte al día');
    // Materias: 7 / 8, al día, con el próximo hito a la derecha
    await expect(v(1).locator('.brj-mtt span')).toHaveText('7 / 8');
    await expect(v(1).locator('.brj-bar > em')).toHaveCount(0);
    await expect(v(1).locator('.brj-bar > q')).toHaveCount(1);
    await expect(v(1).locator('.brj-st .ok')).toHaveText('Vas al día');
    await expect(v(1).locator('.brj-st .hito')).toHaveText('Final de Civil III · 17/12');
    // Superávit: plata con el formato de la app
    await expect(v(2).locator('.brj-mtt span')).toHaveText('$4,2 M / $5 M');
    await expect(v(2).locator('.brj-st .at')).toHaveText('Atrás · $485.000 para ponerte al día');
    await expect(v(2).locator('.brj-bar > em')).toHaveCount(1);
    // Levantarme 7:00: es un %, sin marca de ritmo ni atraso; la marca es la de la meta (80 %) en color HUD
    await expect(v(3).locator('.brj-mtt span')).toHaveText('74%');
    await expect(v(3).locator('.brj-bar > em')).toHaveCount(0);
    await expect(v(3).locator('.brj-bar > q.hud')).toHaveCount(1);
    expect(await v(3).locator('.brj-bar > q').evaluate((e) => e.style.left)).toBe('80%');
    await expect(v(3).locator('.brj-st .pc')).toHaveText('Meta 80% · sin marca de ritmo (es un %)');
    // marca blanca de ritmo: solo las 3 contables
    await expect(card(cmPage).locator('.brj-bar > q:not(.hud)')).toHaveCount(3);
    // cada fila lleva el color de su área
    const colores = await filas(cmPage).evaluateAll((els) => els.map((e) => e.style.getPropertyValue('--a')));
    expect(colores).toEqual(['var(--c-salud)', 'var(--c-conocimiento)', 'var(--c-finanzas)', 'var(--c-vida)']);
  });

  test('el «faltan N» sale del ritmo del año: 100 sesiones faltan 87, 186 falta 1 (singular), 187 va al día', async ({ cmPage }) => {
    await sembrar(cmPage, { sesiones: 100 });
    await expect(filas(cmPage).nth(0).locator('.brj-st .at')).toHaveText('Atrás · faltan 87 sesiones para ponerte al día');   // 200 × 342/365 = 187,4
    await cmPage.evaluate(() => { S.routineLog = { r1: Array.from({ length: 186 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10) })) }; document.getElementById("brujula-anual").innerHTML = annualCompassHTML("barras"); });
    await expect(filas(cmPage).nth(0).locator('.brj-st .at')).toHaveText('Atrás · faltan 1 sesión para ponerte al día');
    await cmPage.evaluate(() => { S.routineLog = { r1: Array.from({ length: 187 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10) })) }; document.getElementById("brujula-anual").innerHTML = annualCompassHTML("barras"); });
    await expect(filas(cmPage).nth(0).locator('.brj-st .ok')).toHaveText('Vas al día');
    await expect(filas(cmPage).nth(0).locator('.brj-bar > em')).toHaveCount(0);
  });

  test('sin metas del año: estado vacío con botón que abre el alta; nada inventado', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], datos: false });
    await expect(card(cmPage)).toBeVisible();
    await expect(card(cmPage)).toContainText('Todavía no cargaste metas para 2026');
    await expect(filas(cmPage)).toHaveCount(0);
    await expect(card(cmPage).locator('.brj-yrhead')).toHaveCount(0);
    await card(cmPage).locator('button').click();
    await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
    // al cargar una meta, la card se repinta sola
    await cmPage.evaluate(() => { closeModal('modal-annual-goal'); S.annualGoals['2026'] = [{ id: 'z', text: 'Leer 12 libros', area: 'vida', why: '', link: null, done: false, milestones: [] }]; renderQuarterlyObjectives(); });
    await expect(filas(cmPage)).toHaveCount(1);
    await expect(filas(cmPage).first().locator('.brj-mtt span')).toHaveText('A mano');
  });

  test('un hito hecho o vencido no aparece como próximo; tocar la meta lleva a su sección', async ({ cmPage }) => {
    const metas = METAS();
    metas[1].milestones = [{ id: 'h1', text: 'Final hecho', date: '2026-12-17', done: true }, { id: 'h2', text: 'Vencido', date: '2026-11-01', done: false }];
    await sembrar(cmPage, { metas });
    await expect(card(cmPage).locator('.hito')).toHaveCount(0);
    await filas(cmPage).nth(2).click();     // Superávit → Economía
    await expect(cmPage.locator('#tab-finanzas')).toHaveClass(/active/);
  });

  test('el texto de las metas se escapa (sin HTML inyectado)', async ({ cmPage }) => {
    const metas = [meta('x1', '<img src=x onerror="window.__pwn=1"> & <b>negrita</b>', 'vida', { milestones: [{ id: 'hx', text: '<i>hito</i>', date: '2026-12-20', done: false }] })];
    await sembrar(cmPage, { metas, datos: false });
    await expect(filas(cmPage)).toHaveCount(1);
    await expect(filas(cmPage).first().locator('.brj-mtt b')).toHaveText('<img src=x onerror="window.__pwn=1"> & <b>negrita</b>');
    await expect(card(cmPage).locator('img, .brj-mtt b b, .hito i')).toHaveCount(0);
    expect(await cmPage.evaluate(() => window.__pwn)).toBeUndefined();
    await expect(card(cmPage).locator('.hito')).toHaveText('<i>hito</i> · 20/12');
  });

  test('sin scroll horizontal en la card de Vida', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [meta('l1', 'Una meta con un título larguísimo que tiene que cortar línea sin romper la card ni el ancho de la pantalla', 'vida'), ...METAS().slice(0, 3)] });
    await expect(card(cmPage)).toBeVisible();
    expect(await sinScrollH(cmPage)).toBe(true);
  });

  test('Consejero: anillos con los mismos números que la card, marca de ritmo radial y próximo hito', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => Principios.abrir('consejero'));
    const b = cmPage.locator('#cn-brujula');
    await expect(b).toBeVisible();
    await expect(b.locator('.brj-ttl')).toHaveText(/◎ Brújula 2026\s*día 342 \/ 365/);
    const anillos = b.locator('.brj-ring');
    await expect(anillos).toHaveCount(4);
    await expect(anillos.locator('b')).toHaveText(['Entrenar 200 veces', 'Aprobar 8 materias', 'Superávit del año', 'Levantarme 7:00 el 80% de los días']);
    await expect(anillos.locator('.brj-m')).toHaveText(['171 / 200', '7 / 8', '84%', '74% · meta 80%']);
    await expect(anillos.locator('.brj-d')).toHaveText(['−16', 'al día', '−$485 mil', 'un %']);
    await expect(b.locator('line')).toHaveCount(3);   // marca de ritmo solo en las contables
    const arco = await anillos.first().locator('circle').nth(1).getAttribute('stroke-dasharray');
    expect(arco).toBe('96.7 113.1');
    const rot = await anillos.first().locator('line').getAttribute('transform');
    expect(rot).toBe('rotate(337 22 22)');
    await expect(b.locator('.brj-sub')).toHaveText('Próximo hito');
    await expect(b.locator('.brj-st .hito')).toHaveText('Final de Civil III · 17/12 · faltan 9 días');
    // mismos números que la card de Vida (una sola función de datos)
    const mismos = await cmPage.evaluate(() => { const d = annualCompassData(); return d.metas.map((m) => [m.text, m.valor]); });
    expect(mismos[0]).toEqual(['Entrenar 200 veces', '171 / 200']);
    expect(await sinScrollH(cmPage)).toBe(true);
  });

  test('Consejero sin metas del año: no muestra la brújula y el resto sigue igual', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], datos: false });
    await cmPage.evaluate(() => Principios.abrir('consejero'));
    await expect(cmPage.locator('#cn-txt')).toBeVisible();
    await expect(cmPage.locator('#cn-brujula')).toBeHidden();
  });
});
