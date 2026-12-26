// T95 y T114 · Cierre del año: cada meta arrastrada o sugerida se crea una sola vez, aunque la confirmen dos equipos o se confirme en diciembre y en enero.
'use strict';
const { test, expect } = require('./support/fixtures');

const D = (y, m, d) => new Date(y, m - 1, d, 12, 0);
const ENE = D(2027, 1, 2), DIC = D(2026, 12, 20);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);
const METAS = () => [
  meta('g2', 'Correr una maraton', 'salud'),
  meta('g5', 'Entrenar 200 veces', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 }, links: [
    { id: 'm1', type: 'gym', metric: 'sesiones', target: 200 }, { id: 'm2', type: 'law', modo: 'aprobadas', target: 20 }] }),
  meta('gT', 'Gastar menos de 1000', 'finanzas', { link: { type: 'finance', metric: 'gasto_total', target: 1000 } }),
  meta('g4', 'Leer más', 'vida'),
];

async function sembrar(page, hoy = ENE, metas = METAS()) {
  await page.clock.setFixedTime(hoy);
  for (const s of ['salud', 'finanzas', 'vida']) await page.evaluate(s => switchTab(s, document.querySelector(`.nav-btn[data-tab="${s}"]`)), s);
  await page.evaluate(metas => {
    _cieDraft = {};
    S.annualGoals = { '2026': metas }; S.annualClosings = {};
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
    S.routineLog = { r1: [{ date: '2026-03-01' }, { date: '2026-03-02' }] }; S.lawProgress = { years: [] }; S.libros = { items: [] }; S.sleepLog = {};
    S.transactions = [{ id: 't1', type: 'expense', amount: 1500, currency: 'ARS', date: '2026-06-01', category: 'Varios' }];
    saveState();
  }, metas);
}
const lista = page => page.evaluate(() => (S.annualGoals['2027'] || []).map(g => g.fromId || g.sugKey));
const confirmar = (page, sec) => page.evaluate(sec => cierreAnualConfirmar(sec), sec);

// A y B confirman partiendo del mismo estado sin verse; devuelve la unión en los dos órdenes (la real de la app).
const dosEquipos = (page, secs, otroDato) => page.evaluate(([secs, otroDato]) => {
  const c = o => JSON.parse(JSON.stringify(o)), foto = () => c({ annualGoals: S.annualGoals, annualClosings: S.annualClosings }), base = foto();
  const equipo = dato => { S.annualGoals = c(base.annualGoals); S.annualClosings = c(base.annualClosings); _cieDraft = {}; if (dato) (0, eval)(dato); secs.forEach(s => cierreAnualConfirmar(s)); return foto(); };
  const a = equipo(), b = equipo(otroDato);
  return [_mergeStates(c(base), c(a), c(b)), _mergeStates(c(base), c(b), c(a))].map(m => (m.annualGoals['2027'] || []).map(g => ({ origen: g.fromId || g.sugKey, id: g.id, links: (g.links || []).length })));
}, [secs, otroDato || null]);

test('dos equipos confirman sin verse: cada meta queda una sola vez, en los dos órdenes', async ({ cmPage: page }) => {
  await sembrar(page);
  const r = await dosEquipos(page, ['salud', 'vida'], "S.routineLog.r1.push({date:'2026-03-03'})");
  for (const orden of r) {
    expect(orden.filter(g => g.origen === 'g2')).toHaveLength(1);
    expect(orden.filter(g => g.origen === 'g4')).toHaveLength(1);
    const multi = orden.filter(g => g.origen === 'g5');
    expect(multi).toHaveLength(1);
    expect(multi[0].links, 'las mediciones tampoco se duplican').toBe(2);
    expect(new Set(orden.map(g => g.origen)).size).toBe(orden.length);   // sugerencias incluidas
  }
});

test('confirmar en diciembre y volver a confirmar en enero: el tope pasado no se crea dos veces', async ({ cmPage: page }) => {
  await sembrar(page, DIC);
  await confirmar(page, 'finanzas');
  expect((await lista(page)).filter(x => x === 'gT')).toHaveLength(1);
  await page.clock.setFixedTime(ENE);
  await page.evaluate(() => { _cieDraft = {}; });
  await confirmar(page, 'finanzas');
  expect((await lista(page)).filter(x => x === 'gT')).toHaveLength(1);
});

test('una meta ya confirmada con un id viejo no se vuelve a crear', async ({ cmPage: page }) => {
  await sembrar(page);
  await page.evaluate(() => { S.annualGoals['2027'] = [{ id: 'amdq3viejo123', fromId: 'g2', text: 'Correr una maraton', area: 'salud', done: false, milestones: [] }]; });
  await confirmar(page, 'salud');
  const l = await lista(page);
  expect(l.filter(x => x === 'g2')).toHaveLength(1);
  expect(l.filter(x => x === 'g5')).toHaveLength(1);   // lo que faltaba sí se crea
});

test('borrada después de confirmar: no la revive confirmar otra sección ni volver a confirmar en enero', async ({ cmPage: page }) => {
  await sembrar(page, DIC);
  await confirmar(page, 'finanzas');
  await page.evaluate(() => { S.annualGoals['2027'] = S.annualGoals['2027'].filter(g => g.fromId !== 'gT'); });
  await page.clock.setFixedTime(ENE);
  await page.evaluate(() => { _cieDraft = {}; });
  await confirmar(page, 'vida');
  await confirmar(page, 'finanzas');
  const l = await lista(page);
  expect(l).not.toContain('gT');
  expect(l).toContain('g4');
});

test('con un solo equipo: crea, cuenta desde el día en que se creó, y deshacer deja volver a confirmar', async ({ cmPage: page }) => {
  await sembrar(page);
  await confirmar(page, 'salud');
  const antes = await lista(page);
  expect(antes).toEqual(expect.arrayContaining(['g2', 'g5']));
  expect(await page.evaluate(() => S.annualGoals['2027'].every(g => _qobjAltaDe(g) === getActiveDate()))).toBe(true);
  await page.evaluate(() => CMUndo.deshacerUltimo());
  expect(await lista(page)).toEqual([]);
  await confirmar(page, 'salud');
  expect(await lista(page)).toEqual(antes);
});

test('en enero, con todo ya arrastrado, el panel no dice que se lograron todas', async ({ cmPage: page }) => {
  await sembrar(page);
  await page.evaluate(() => { S.annualGoals['2027'] = [{ id: 'x1', fromId: 'g4', text: 'Leer más', area: 'vida', done: false, milestones: [] }]; _cieDraft = {}; renderQuarterlyObjectives(); });
  const p = page.locator('#cierre-anual-vida .cax-pan').nth(1);
  await expect(p).toContainText('ya están en 2027');
  await expect(p).not.toContainText('Lograste todas');
});
