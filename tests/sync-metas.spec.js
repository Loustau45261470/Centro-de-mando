// Metas del año y del mes cuando entra un cambio del otro equipo: la ventana de edición abierta no pisa lo que cambió afuera,
// y las metas del mes se tildan y se borran por id (no por la posición que tenían en pantalla). Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const MES = '2026-12';
const meta = () => ({
  id: 'a1', text: 'Recibirme', area: 'vida', why: 'porque sí', done: false,
  link: { type: 'habit', section: 'vida', habitId: 'h1', target: 80 },
  links: [{ type: 'habit', section: 'vida', habitId: 'h1', target: 80, id: 'm1' }],
  milestones: [{ id: 'x1', text: 'Civil III', date: '2026-10-01', done: false }, { id: 'x2', text: 'Penal II', date: '2026-11-01', done: false }],
});
const SUENO = { type: 'sleep', metric: 'hours_min', horas: 7, target: 50, id: 'm2' };

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
async function preparar(page, { metas = [meta()], mensuales = [] } = {}) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(({ metas, mensuales, MES }) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    S.annualGoals = { 2026: metas };
    S.monthlyGoals = { vida: { [MES]: mensuales } };
    S.habitTrackers = { vida: [{ id: 'h1', name: 'Gym', emoji: 'G', days: {} }, { id: 'h2', name: 'Leer', emoji: 'L', days: {} }], salud: [], conocimiento: [], ia: [], finanzas: [] };
    window.T = { toasts, remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
  }, { metas, mensuales, MES });
}
const abrir = (page) => page.evaluate(() => openEditAnnualGoal('a1'));
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const guardar = (page) => page.locator('#agoal-save-btn').click();
const guardada = (page) => page.evaluate(() => JSON.parse(JSON.stringify(getAnnualGoals('2026').find((g) => g.id === 'a1') || null)));
const modal = (page) => page.locator('#modal-annual-goal');
const hito = (page, i) => page.locator('#agoal-hitos .ma-hito-edit').nth(i);

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

test.describe('editar una meta del año con cambios del otro equipo', () => {
  test('hito tildado y medición agregada afuera: guardar sin tocarlos los conserva', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await remoto(cmPage, (s) => { const g = s.annualGoals['2026'][0]; g.milestones[0].done = true; g.links.push({ type: 'sleep', metric: 'hours_min', horas: 7, target: 50, id: 'm2' }); });
    await guardar(cmPage);
    const g = await guardada(cmPage);
    expect(g.milestones.map((h) => [h.id, h.done])).toEqual([['x1', true], ['x2', false]]);
    expect(g.links).toEqual([meta().links[0], SUENO]);
    await expect(modal(cmPage)).not.toHaveClass(/open/);
  });

  test('texto cambiado acá y porqué cambiado afuera: quedan los dos', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await cmPage.fill('#agoal-text', 'Recibirme con 8');
    await remoto(cmPage, (s) => { s.annualGoals['2026'][0].why = 'por el estudio propio'; });
    await guardar(cmPage);
    expect(await guardada(cmPage)).toMatchObject({ text: 'Recibirme con 8', why: 'por el estudio propio' });
  });

  test('mismo campo cambiado en los dos: gana lo que se guarda acá', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await cmPage.fill('#agoal-why', 'mío');
    await hito(cmPage, 1).locator('input').first().fill('Penal III');
    await remoto(cmPage, (s) => { const g = s.annualGoals['2026'][0]; g.why = 'del otro'; g.milestones[1].text = 'Penal del otro'; g.milestones[1].done = true; });
    await guardar(cmPage);
    const g = await guardada(cmPage);
    expect(g.why).toBe('mío');
    expect(g.milestones[1]).toEqual({ id: 'x2', text: 'Penal III', date: '2026-11-01', done: true });
  });

  test('hito quitado acá (aunque afuera lo tildaran) y hito agregado afuera: se quita uno y queda el otro', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await hito(cmPage, 0).locator('button').click();
    await remoto(cmPage, (s) => { const m = s.annualGoals['2026'][0].milestones; m[0].done = true; m.push({ id: 'x3', text: 'Procesal', date: '2026-12-01', done: false }); });
    await guardar(cmPage);
    expect((await guardada(cmPage)).milestones.map((h) => h.id)).toEqual(['x2', 'x3']);
  });

  test('medición cambiada acá y otra agregada afuera: quedan las dos, con g.link al día', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await cmPage.fill('#agoal-link-habit-target', '60');
    await remoto(cmPage, (s) => { s.annualGoals['2026'][0].links.push({ type: 'sleep', metric: 'hours_min', horas: 7, target: 50, id: 'm2' }); });
    await guardar(cmPage);
    const g = await guardada(cmPage);
    expect(g.links).toEqual([{ ...meta().links[0], target: 60 }, SUENO]);
    expect(g.link).toEqual({ type: 'habit', section: 'vida', habitId: 'h1', target: 60 });
  });

  test('medición quitada acá con un cambio afuera: se quita', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await cmPage.locator('#modal-annual-goal .ma-rm').click();
    await remoto(cmPage, (s) => { s.annualGoals['2026'][0].why = 'otro'; });
    await guardar(cmPage);
    expect(await guardada(cmPage)).toMatchObject({ links: [], link: null, why: 'otro' });
  });

  test('meta borrada afuera: avisa, no la recrea y la ventana queda abierta con lo escrito', async ({ cmPage }) => {
    await preparar(cmPage);
    await abrir(cmPage);
    await cmPage.fill('#agoal-text', 'Lo que escribí');
    await cmPage.evaluate(() => { S = JSON.parse(JSON.stringify(S)); S.annualGoals['2026'] = []; });
    await guardar(cmPage);
    expect(await cmPage.evaluate(() => T.toasts)).toContain('Esta meta se borró en el otro equipo');
    expect(await cmPage.evaluate(() => getAnnualGoals('2026').length)).toBe(0);
    await expect(modal(cmPage)).toHaveClass(/open/);
    await expect(cmPage.locator('#agoal-text')).toHaveValue('Lo que escribí');
  });

  test('meta vieja sin links con un hito tildado afuera: no se le tocan las mediciones ni se destilda', async ({ cmPage }) => {
    const vieja = meta(); delete vieja.links;
    await preparar(cmPage, { metas: [vieja] });
    await abrir(cmPage);
    await remoto(cmPage, (s) => { s.annualGoals['2026'][0].milestones[0].done = true; });
    await guardar(cmPage);
    const g = await guardada(cmPage);
    expect(g.links).toBeUndefined();
    expect(g.link).toEqual(meta().link);
    expect(g.milestones[0].done).toBe(true);
  });

  test('sin cambios afuera guarda como siempre (una meta vieja sin links pasa a tenerlos)', async ({ cmPage }) => {
    const vieja = meta(); delete vieja.links;
    await preparar(cmPage, { metas: [vieja] });
    await abrir(cmPage);
    await guardar(cmPage);
    const g = await guardada(cmPage);
    expect(g.links).toHaveLength(1);
    expect(g.links[0]).toMatchObject({ type: 'habit', habitId: 'h1', target: 80 });
    expect(g.milestones).toEqual(meta().milestones);
  });
});

test.describe('metas del mes con la lista cambiada por el otro equipo', () => {
  const tres = () => [{ id: 1, text: 'Alfa', done: false }, { id: 2, text: 'Beta', done: false }, { id: 3, text: 'Gama', done: false }];
  const fila = (page, texto) => page.locator('#qobj-wrap-vida .monthly-goal-item', { hasText: texto });
  const lista = (page) => page.evaluate((m) => S.monthlyGoals.vida[m].map((g) => [g.text, g.done]), MES);
  async function verMes(page, mensuales = tres()) {
    await preparar(page, { metas: [], mensuales });
    await page.evaluate((m) => selectMonthView('vida', m), MES);
  }
  // La pantalla no se redibuja: los botones son los de antes y la lista ya es otra.
  const correr = (page) => remoto(page, (s) => { s.monthlyGoals.vida['2026-12'].shift(); });

  test('tildar toca la meta tocada, no la que quedó en su posición', async ({ cmPage }) => {
    await verMes(cmPage);
    await correr(cmPage);
    await fila(cmPage, 'Beta').locator('input[type="checkbox"]').click();
    expect(await lista(cmPage)).toEqual([['Beta', true], ['Gama', false]]);
  });

  test('borrar saca la meta tocada', async ({ cmPage }) => {
    await verMes(cmPage);
    await correr(cmPage);
    await fila(cmPage, 'Beta').locator('[onclick^="deleteMonthlyGoal"]').click();
    expect(await lista(cmPage)).toEqual([['Gama', false]]);
  });

  test('si la meta ya no está no se toca ninguna y la fila se va', async ({ cmPage }) => {
    await verMes(cmPage);
    await correr(cmPage);
    await fila(cmPage, 'Alfa').locator('[onclick^="deleteMonthlyGoal"]').click();
    expect(await lista(cmPage)).toEqual([['Beta', false], ['Gama', false]]);
    await expect(fila(cmPage, 'Alfa')).toHaveCount(0);
  });

  test('metas viejas sin id: se les pone uno al dibujar y los botones funcionan', async ({ cmPage }) => {
    await verMes(cmPage, [{ text: 'Alfa', done: false }, { text: 'Beta', done: false }]);
    expect(await cmPage.evaluate((m) => S.monthlyGoals.vida[m].every((g) => g.id != null), MES)).toBe(true);
    await fila(cmPage, 'Beta').locator('input[type="checkbox"]').click();
    expect(await lista(cmPage)).toEqual([['Alfa', false], ['Beta', true]]);
  });
});
