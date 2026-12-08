// Metas anuales (cascada año → trimestre): bloque «Meta del año» en la card de Objetivos, medición con las mismas
// mediciones que los trimestrales, marca de ritmo anual solo en las contables, tope de 5, «aporta a» y persistencia.
// Datos inventados. Reloj fijo: jueves 2 de julio de 2026 = día 183 de 365.
'use strict';
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const SHOTS = path.join(__dirname, '..', '.foreman', 'scratch', 'metas-w1');
const AHORA = new Date(2026, 6, 2, 12, 0);

const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);

// Siembra el estado de objetivos de prueba y abre Conocimiento.
async function sembrar(page, { metas = [], objetivos = [] } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, objetivos }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't3-2026', periods: [{ id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: objetivos }] };
    S.routineLog = {};
    S.transactions = [];
    saveState();
  }, { metas, objetivos });
  await page.evaluate(() => switchTab('conocimiento', document.querySelector('.nav-btn[data-tab="conocimiento"]')));
  await page.evaluate(() => renderQuarterlyObjectives());
}

const wrap = (page) => page.locator('#qobj-wrap-conocimiento');

test.describe('metas anuales', () => {
  test('meta contable (sesiones): barra, marca de ritmo anual y atraso', async ({ cmPage }) => {
    const g = meta('a1', 'Entrenar 200 veces', 'conocimiento', { link: { type: 'gym', metric: 'sesiones', target: 200 } });
    await sembrar(cmPage, { metas: [g] });
    await cmPage.evaluate(() => { S.routineLog = { r1: Array.from({ length: 40 }, (_, i) => ({ date: '2026-03-' + String((i % 28) + 1).padStart(2, '0') })) }; renderQuarterlyObjectives(); });
    const bloque = wrap(cmPage).locator('.ma-annual');
    await expect(bloque).toBeVisible();
    await expect(bloque.locator('.ma-lbl')).toHaveText(/Meta del año/i);
    await expect(bloque.locator('.ma-mtt b')).toHaveText('Entrenar 200 veces');
    const ancho = await bloque.locator('.ma-bar > u').evaluate((e) => e.style.width);
    expect(ancho).toBe('20%');
    await expect(bloque.locator('.ma-bar > q')).toHaveCount(1);
    const marca = await bloque.locator('.ma-bar > q').evaluate((e) => parseFloat(e.style.left));
    expect(marca).toBeCloseTo(183 / 365 * 100, 1);
    await expect(bloque.locator('.ma-bar > em')).toHaveCount(1);   // atraso rayado
    await expect(bloque.locator('.ma-st .at')).toContainText('Atrás');
    await expect(bloque.locator('.ma-dia')).toContainText('Día 183 de 365');
    // al día: 120 sesiones de 200 con el 50,1 % del año
    await cmPage.evaluate(() => { S.routineLog = { r1: Array.from({ length: 120 }, (_, i) => ({ date: '2026-03-' + String((i % 28) + 1).padStart(2, '0') })) }; renderQuarterlyObjectives(); });
    await expect(bloque.locator('.ma-st .ok')).toHaveText('Vas al día');
    await expect(bloque.locator('.ma-bar > em')).toHaveCount(0);
  });

  test('meta sin ritmo (patrimonio) no lleva marca; la de materias cuenta finales aprobados con fecha', async ({ cmPage }) => {
    const pat = meta('a2', 'Patrimonio de 1 millón', 'conocimiento', { link: { type: 'finance', metric: 'patrimonio', target: 1000000 } });
    const mat = meta('a3', 'Aprobar 8 materias', 'conocimiento', { link: { type: 'law', modo: 'aprobadas', target: 8 } });
    await sembrar(cmPage, { metas: [pat, mat] });
    await cmPage.evaluate(() => {
      S.lawProgress = { years: [{ id: 'y1', label: 'Año 1', subjects: [
        { id: 's1', name: 'Materia A', done: true, doneAt: '2026-05-10' },
        { id: 's2', name: 'Materia B', done: true, doneAt: '2025-11-10' },   // otro año: no cuenta
        { id: 's3', name: 'Materia C', done: true },                          // sin fecha: no se puede atribuir
        { id: 's4', name: 'Materia D', done: false }] }] };
      renderQuarterlyObjectives();
    });
    const bloques = wrap(cmPage).locator('.ma-annual');
    await expect(bloques).toHaveCount(2);
    for (const i of [0, 1]) await expect(bloques.nth(i).locator('.ma-bar > q')).toHaveCount(0);
    await expect(bloques.nth(0).locator('.ma-st')).toContainText('Patrimonio');
    await expect(bloques.nth(1).locator('.ma-mtt span')).toHaveText('1 / 8');
    await expect(bloques.nth(1).locator('.ma-bar > u')).toHaveAttribute('style', /width:\s*13%/);
  });

  test('tope de 5 metas por año: el botón se deshabilita con aviso', async ({ cmPage }) => {
    const cinco = ['vida', 'finanzas', 'salud', 'ia', 'conocimiento'].map((a, i) => meta('t' + i, 'Meta ' + i, a));
    await sembrar(cmPage, { metas: cinco });
    const add = wrap(cmPage).locator('.ma-add');
    await expect(add).toBeDisabled();
    await expect(wrap(cmPage).locator('.ma-tope')).toContainText('máximo');
    await cmPage.evaluate(() => openAddAnnualGoal('conocimiento'));
    await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
    // con 4 sí se puede
    await cmPage.evaluate(() => { S.annualGoals['2026'].pop(); renderQuarterlyObjectives(); });
    await expect(wrap(cmPage).locator('.ma-add')).toBeEnabled();
  });

  test('un trimestral que aporta cuelga bajo su meta; los demás quedan en «Sin meta anual»', async ({ cmPage }) => {
    const g = meta('a1', 'Recibirme este año', 'conocimiento');
    await sembrar(cmPage, {
      metas: [g],
      objetivos: [
        { id: 1, text: 'Rendir Civil III', done: false, category: 'Facultad', link: null, annualId: 'a1' },
        { id: 2, text: 'Ordenar apuntes de Penal', done: false, category: 'Facultad', link: null },
      ],
    });
    const grupo = wrap(cmPage).locator('.ma-grupo');
    await expect(grupo.locator('.ma-q')).toHaveCount(1);
    await expect(grupo.locator('.ma-q')).toContainText('Rendir Civil III');
    await expect(grupo.locator('.ma-q .ma-tag')).toHaveText('↑ año');
    await expect(wrap(cmPage).locator('.ma-sub')).toHaveText('Sin meta anual');
    await expect(wrap(cmPage).locator('.qobj-category-body .qobj-item', { hasText: 'Ordenar apuntes de Penal' })).toBeVisible();
    await expect(wrap(cmPage).locator('.qobj-category-body .qobj-item', { hasText: 'Rendir Civil III' })).toHaveCount(0);
  });

  test('sin metas anuales la card queda como siempre, con un acceso discreto', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], objetivos: [{ id: 1, text: 'Algo suelto', done: false, category: 'Facultad', link: null }] });
    const w = wrap(cmPage);
    await expect(w.locator('.ma-annual, .ma-grupo, .ma-sub, .ma-tag, .ma-q')).toHaveCount(0);
    await expect(w.locator('.qobj-item', { hasText: 'Algo suelto' })).toBeVisible();
    await expect(w.locator('.ma-add')).toHaveText(/Meta del año/);
    // salvo el acceso, el HTML es el de siempre
    const sin = await w.evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('.ma-add-row').forEach((x) => x.remove()); return c.innerHTML; });
    expect(sin).not.toContain('ma-');
  });

  test('crear la meta por el modal, elegir «aporta a» y persistir tras recargar', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], objetivos: [] });
    await cmPage.click('#qobj-wrap-conocimiento .ma-add');
    await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
    await expect(cmPage.locator('#agoal-area')).toHaveValue('conocimiento');
    await cmPage.fill('#agoal-text', 'Entrenar 150 veces');
    await cmPage.fill('#agoal-why', 'Para llegar fuerte');
    await cmPage.selectOption('#agoal-link-kind', 'gym');
    await cmPage.fill('#agoal-link-cnt-target', '150');
    await cmPage.click('button:has-text("Hito")');
    await cmPage.locator('.ma-hito-edit input').first().fill('Chequeo médico');
    await cmPage.locator('.ma-hito-edit input[type=date]').fill('2026-09-15');
    await cmPage.screenshot({ path: path.join(SHOTS, 'modal-meta-' + cmPage.viewportSize().width + '.png') });
    await cmPage.click('#modal-annual-goal .btn-primary');
    await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
    const bloque = wrap(cmPage).locator('.ma-annual');
    await expect(bloque.locator('.ma-mtt b')).toHaveText('Entrenar 150 veces');
    await expect(bloque.locator('.ma-why')).toHaveText('Para llegar fuerte');
    await expect(bloque.locator('.ma-hito')).toContainText('Chequeo médico');
    await expect(bloque.locator('.ma-hito small')).toHaveText('15/09');

    // trimestral nuevo que aporta a la meta (chips)
    await cmPage.evaluate(() => { S.quarterlyObjectives.periods[0].objectives = []; });
    await cmPage.click('#qobj-wrap-conocimiento .qobj-category-row button:has-text("+") >> nth=0');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip')).toHaveCount(2);   // la meta + «Ninguna»
    await expect(cmPage.locator('#qobj-add-annual .ma-chip.sel')).toHaveText(/Ninguna/);
    await cmPage.click('#qobj-add-annual .ma-chip:not(.dash)');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip.sel')).toContainText('Entrenar 150 veces');
    await expect(cmPage.locator('#qobj-add-annual-help')).toContainText('Para el año te faltan 150 sesiones en 2 trimestres, contando este');
    await cmPage.screenshot({ path: path.join(SHOTS, 'modal-aporta-' + cmPage.viewportSize().width + '.png') });
    await cmPage.fill('#qobj-input-text', 'Ir 3 veces por semana');
    await cmPage.click('#modal-add-qobj .btn-primary');
    await expect(wrap(cmPage).locator('.ma-q', { hasText: 'Ir 3 veces por semana' })).toBeVisible();

    const antes = await cmPage.evaluate(() => localStorage.getItem('lifedash_v2'));
    expect(antes).toContain('Entrenar 150 veces');
    await cmPage.reload();
    await waitForBoot(cmPage);
    await completeLoginOverlay(cmPage);
    const g = await cmPage.evaluate(() => ({ g: S.annualGoals['2026'], o: S.quarterlyObjectives.periods[0].objectives }));
    expect(g.g).toHaveLength(1);
    expect(g.g[0]).toMatchObject({ text: 'Entrenar 150 veces', area: 'conocimiento', why: 'Para llegar fuerte', link: { type: 'gym', metric: 'sesiones', target: 150 } });
    expect(g.g[0].milestones[0]).toMatchObject({ text: 'Chequeo médico', date: '2026-09-15', done: false });
    expect(g.o[0].annualId).toBe(g.g[0].id);
    await cmPage.evaluate(() => switchTab('conocimiento', document.querySelector('.nav-btn[data-tab="conocimiento"]')));
    await expect(wrap(cmPage).locator('.ma-annual .ma-mtt b')).toHaveText('Entrenar 150 veces');
  });

  test('borrar pide confirmación, desengancha las ramas y se puede deshacer; el año cerrado queda en su clave', async ({ cmPage }) => {
    const g = meta('a1', 'Recibirme', 'conocimiento');
    await sembrar(cmPage, { metas: [g], objetivos: [{ id: 1, text: 'Rendir Civil III', done: false, category: 'Facultad', link: null, annualId: 'a1' }] });
    cmPage.once('dialog', (d) => d.dismiss());
    await cmPage.click('#qobj-wrap-conocimiento .ma-acts button[aria-label="Eliminar meta del año"]');
    expect(await cmPage.evaluate(() => S.annualGoals['2026'].length)).toBe(1);   // canceló: sigue
    cmPage.once('dialog', (d) => d.accept());
    await cmPage.click('#qobj-wrap-conocimiento .ma-acts button[aria-label="Eliminar meta del año"]');
    await expect(wrap(cmPage).locator('.ma-annual')).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.quarterlyObjectives.periods[0].objectives[0].annualId)).toBeUndefined();
    await cmPage.evaluate(() => CMUndo.deshacerUltimo());
    await expect(wrap(cmPage).locator('.ma-grupo .ma-q')).toContainText('Rendir Civil III');
    // otro año: la meta de 2026 no aparece al mirar un trimestre de 2027, pero sigue en su clave
    await cmPage.evaluate(() => { S.quarterlyObjectives.periods.push({ id: 't1-2027', label: 'T1 2027', flat: false, note: null, objectives: [] }); selectQPeriod('t1-2027'); });
    await expect(wrap(cmPage).locator('.ma-annual')).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualGoals['2026'].length)).toBe(1);
  });
});
