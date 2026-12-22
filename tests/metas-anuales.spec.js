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
async function sembrar(page, { metas = [], objetivos = [], vista = 'anio' } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, objetivos }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't3-2026', periods: [{ id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: objetivos }] };
    S.routineLog = {};
    S.transactions = [];
    saveState();
  }, { metas, objetivos });
  await page.evaluate(() => switchTab('conocimiento', document.querySelector('.nav-btn[data-tab="conocimiento"]')));
  await page.evaluate(() => { Object.keys(_qobjActiveMonth).forEach((k) => delete _qobjActiveMonth[k]); renderQuarterlyObjectives(); });
  if (vista === 'anio') await irA(page, 'Año');
}
// Las metas del año viven en la vista «Año» de la card; los trimestrales, en «Trim».
const irA = (page, vista) => page.locator('#qobj-wrap-conocimiento .qobj-month-tab', { hasText: vista }).click();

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
    await expect(bloque.locator('.ma-st .at')).toHaveText('Vas atrasado');
    await expect(bloque.locator('.ma-bar')).toHaveAttribute('title', /Día 183 de 365/);
    await expect(bloque.locator('.ma-why')).toHaveCount(0);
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
    await expect(bloques.nth(0).locator('.ma-bar > q')).toHaveCount(0);   // patrimonio: sin marca
    await expect(bloques.nth(1).locator('.ma-bar > q')).toHaveCount(1);   // materias aprobadas en el año: contable, con marca
    await expect(bloques.nth(0).locator('.ma-st')).toContainText('Patrimonio');
    // 1 aprobada de 8 con el 50 % del año: atrasado, y el desglose trimestre por trimestre (hasta T3)
    await expect(bloques.nth(1).locator('.ma-st .at')).toHaveText('Vas atrasado');
    await expect(bloques.nth(1).locator('.ma-st span').last()).toHaveText('T1 0 · T2 1 · T3 0');
    await expect(bloques.nth(1).locator('.ma-mtt span')).toHaveText('1 / 8');
    await expect(bloques.nth(1).locator('.ma-bar > u')).toHaveAttribute('style', /width:\s*13%/);
  });

  test('sin máximo de metas por año: con 5 ya cargadas se pueden seguir agregando (hasta 7 por el modal), sin aviso de tope', async ({ cmPage }) => {
    const cinco = ['vida', 'finanzas', 'salud', 'ia', 'conocimiento'].map((a, i) => meta('t' + i, 'Meta ' + i, a));
    await sembrar(cmPage, { metas: cinco });
    await expect(wrap(cmPage).locator('.ma-add')).toBeEnabled();
    await expect(wrap(cmPage).locator('.ma-tope')).toHaveCount(0);
    for (const n of [6, 7]) {
      await cmPage.click('#qobj-wrap-conocimiento .ma-add');
      await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
      await cmPage.fill('#agoal-text', 'Meta extra ' + n);
      await cmPage.click('#modal-annual-goal .btn-primary');
      await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
      expect(await cmPage.evaluate(() => S.annualGoals['2026'].length)).toBe(n);
    }
    await expect(wrap(cmPage).locator('.ma-add')).toBeEnabled();
    await expect(wrap(cmPage).locator('.ma-tope')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.ma-annual .ma-mtt b', { hasText: 'Meta extra 7' })).toBeVisible();
  });

  test('Año muestra solo la meta; Trim muestra los trimestrales sin chip «↑ meta»', async ({ cmPage }, info) => {
    test.skip(info.project.name !== 'chromium-desktop', 'mide el ancho del texto contra el renglón en escritorio: en 390 px el renglón es angosto y la proporción cambia');
    const g = meta('a1', 'Recibirme este año', 'conocimiento');
    await sembrar(cmPage, {
      metas: [g],
      objetivos: [
        { id: 1, text: 'Rendir Civil III', done: false, category: 'Facultad', link: null, annualId: 'a1' },
        { id: 2, text: 'Ordenar apuntes de Penal', done: false, category: 'Facultad', link: null },
        { id: 3, text: 'Estudiar 60 h', done: false, category: 'Conocimiento', link: { type: 'estudio', metric: 'horas', target: 60 }, annualId: 'a1' },
        { id: 4, text: 'Terminar el TP', done: true, doneAt: '2026-05-14', category: 'Conocimiento', link: null, annualId: 'a1' },
      ],
    });
    await cmPage.evaluate(() => { S.pomodoroHistory = [{ date: '2026-07-01', minutes: 2460 }]; renderQuarterlyObjectives(); });
    // Año: la meta sola, sin ramas colgadas
    await expect(wrap(cmPage).locator('.ma-grupo')).toHaveCount(1);
    await expect(wrap(cmPage).locator('.ma-q, .qobj-item')).toHaveCount(0);
    // Trim: los cuatro trimestrales, sin chip azul «↑ meta» en ninguno (pedido 14/12: amontonaba el texto del objetivo)
    await irA(cmPage, 'Trim');
    await expect(wrap(cmPage).locator('.ma-grupo, .ma-annual, .ma-sub, .ma-q')).toHaveCount(0);
    await expect(wrap(cmPage)).not.toContainText('Sin meta anual');
    await expect(wrap(cmPage).locator('.qobj-item')).toHaveCount(4);
    await expect(wrap(cmPage).locator('.qobj-item .ma-tag')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.qobj-item', { hasText: 'Estudiar 60 h' }).locator('.qobj-link-progress')).toHaveCount(1);   // el medidor del trimestral queda
    // el texto del objetivo usa el ancho libre del renglón
    const q = wrap(cmPage).locator('.qobj-item', { hasText: 'Rendir Civil III' });
    const it = await q.boundingBox(), bd = await q.locator('.qobj-item-body').boundingBox();
    expect(bd.width).toBeGreaterThan(it.width * 0.6);
    // orden de la card: resumen del período → lista
    const ys = await wrap(cmPage).evaluate((e) => ['.qobj-progress-row', '.qobj-category-row'].map((sel) => e.querySelector(sel).getBoundingClientRect().top));
    expect(ys[0]).toBeLessThan(ys[1]);
  });

  test('sin metas anuales la card queda como siempre, con un acceso discreto', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], objetivos: [{ id: 1, text: 'Algo suelto', done: false, category: 'Facultad', link: null }], vista: 'trim' });
    const w = wrap(cmPage);
    await expect(w.locator('.ma-annual, .ma-grupo, .ma-sub, .ma-tag, .ma-q')).toHaveCount(0);
    await expect(w.locator('.qobj-item', { hasText: 'Algo suelto' })).toBeVisible();
    // en Trim el HTML es el de siempre (el acceso a «＋ Meta del año» vive en la vista Año)
    expect(await w.evaluate((e) => e.innerHTML)).not.toContain('ma-');
    await irA(cmPage, 'Año');
    await expect(w.locator('.ma-add')).toHaveText(/Meta del año/);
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
    await expect(bloque.locator('.ma-mtt b')).toHaveAttribute('title', 'Para llegar fuerte');   // el por qué va de tooltip
    await expect(bloque.locator('.ma-hito')).toContainText('Chequeo médico');
    await expect(bloque.locator('.ma-hito small')).toHaveText('15/09');

    // trimestral nuevo que aporta a la meta (chips)
    await cmPage.evaluate(() => { S.quarterlyObjectives.periods[0].objectives = []; });
    await irA(cmPage, 'Trim');
    await cmPage.click('#qobj-wrap-conocimiento .qobj-category-row button:has-text("+") >> nth=0');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip')).toHaveCount(2);   // la meta + «Ninguna»
    await expect(cmPage.locator('#qobj-add-annual .ma-chip.sel')).toHaveText(/Ninguna/);
    await cmPage.click('#qobj-add-annual .ma-chip:not(.dash)');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip.sel')).toContainText('Entrenar 150 veces');
    await expect(cmPage.locator('#qobj-add-annual-help')).toHaveText('Para el año te faltan 150 sesiones en 2 trimestres: 75 en T3 te deja al día.');
    // orden de la maqueta: Objetivo → ¿Aporta…? → Se mide con → botones → ayuda; rótulo «Se mide con»
    const ys = await cmPage.evaluate(() => ['#qobj-input-text', '#qobj-add-annual-wrap', '#qobj-add-link-wrap', '#modal-add-qobj .modal-actions', '#qobj-add-annual-help'].map((s) => document.querySelector(s).getBoundingClientRect().top));
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThan(ys[i - 1]);
    await expect(cmPage.locator('#modal-add-qobj .qobj-link-picker-title')).toHaveText('Se mide con');
    await expect(cmPage.locator('#modal-add-qobj')).not.toContainText('Enlazar a');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip.sel small')).toHaveText('Conocimiento · 0 / 150');
    const hud = await cmPage.locator('#modal-add-qobj .modal').evaluate((e) => getComputedStyle(e).backgroundImage.split('linear-gradient').length - 1);
    expect(hud).toBe(8);   // esquinas HUD
    // con una medición de sesiones: «X en Tk» sale de lo cargado en «Se mide con»
    await cmPage.selectOption('#qobj-add-kind', 'gym');
    await cmPage.fill('#qobj-add-cnt-target', '90');
    await expect(cmPage.locator('#qobj-add-annual-help')).toHaveText('Para el año te faltan 150 sesiones en 2 trimestres: 90 en T3 te deja adelantado.');
    await cmPage.selectOption('#qobj-add-kind', '');
    await cmPage.screenshot({ path: path.join(SHOTS, 'modal-aporta-' + cmPage.viewportSize().width + '.png') });
    await cmPage.fill('#qobj-input-text', 'Ir 3 veces por semana');
    await cmPage.click('#modal-add-qobj .btn-primary');
    await expect(wrap(cmPage).locator('.qobj-item', { hasText: 'Ir 3 veces por semana' }).locator('.ma-tag')).toHaveCount(0);   // aporta, pero sin chip azul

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
    await irA(cmPage, 'Año');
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
    await irA(cmPage, 'Trim');
    await expect(wrap(cmPage).locator('.qobj-item', { hasText: 'Rendir Civil III' })).toHaveCount(1);   // desenganchado: el trimestral queda
    await irA(cmPage, 'Año');
    await cmPage.evaluate(() => CMUndo.deshacerUltimo());
    await expect(wrap(cmPage).locator('.ma-annual .ma-mtt b')).toHaveText('Recibirme');
    expect(await cmPage.evaluate(() => S.quarterlyObjectives.periods[0].objectives[0].annualId)).toBe('a1');   // deshacer vuelve a enganchar el trimestral
    await irA(cmPage, 'Trim');
    await expect(wrap(cmPage).locator('.qobj-item .ma-tag')).toHaveCount(0);
    await irA(cmPage, 'Año');
    // otro año: la meta de 2026 no aparece al mirar un trimestre de 2027, pero sigue en su clave
    await cmPage.evaluate(() => { S.quarterlyObjectives.periods.push({ id: 't1-2027', label: 'T1 2027', flat: false, note: null, objectives: [] }); selectQPeriod('t1-2027'); });
    await expect(wrap(cmPage).locator('.ma-annual')).toHaveCount(0);
    expect(await cmPage.evaluate(() => S.annualGoals['2026'].length)).toBe(1);
  });

  test('los hitos con fecha salen en Recordatorios y en la cinta; tildarlos allá es tildarlos en la meta (y al revés)', async ({ cmPage }) => {
    const g = meta('a1', 'Recibirme', 'conocimiento', { milestones: [
      { id: 'h1', text: 'Final de Civil III', date: '2026-07-10', done: false },
      { id: 'h2', text: 'Entregar el TP', date: '2026-07-01', done: false },    // vencido ayer
      { id: 'h3', text: 'Ya hecho', date: '2026-07-12', done: true },
    ] });
    await sembrar(cmPage, { metas: [g] });
    await cmPage.evaluate(() => { refreshRemindersAll(); buildTickerAlerts(); });
    // La card de Vencimientos de la pestaña (rnotif): el próximo con chip «Hito», el atrasado en «Vencido»; el hecho no está.
    const card = cmPage.locator('#reminders-notif-conocimiento');
    await expect(card.locator('.rnotif-next .rnotif-item', { hasText: 'Final de Civil III' })).toHaveCount(1);
    await expect(card.locator('.rnotif-item', { hasText: 'Final de Civil III' }).locator('.cm-kind')).toContainText('Hito');
    await expect(card.locator('.rnotif-item', { hasText: 'Final de Civil III' })).toContainText('Recibirme');
    await expect(card.locator('.rnotif-over .rnotif-item', { hasText: 'Entregar el TP' })).toHaveCount(1);
    await expect(card.locator('.rnotif-item', { hasText: 'Ya hecho' })).toHaveCount(0);
    // Lista completa (panel «Ver todo»), donde se completa.
    await cmPage.evaluate(() => openRemindersOverlay('conocimiento'));
    const rem = cmPage.locator('#reminders-wrap-conocimiento');
    const fila = rem.locator('.rem-item', { hasText: 'Final de Civil III' });
    await expect(fila).toHaveCount(1);
    await expect(rem.locator('.rem-item, .rem-urgent-item', { hasText: 'Ya hecho' })).toHaveCount(0);
    await expect(rem.locator('.rem-urgent-item', { hasText: 'Entregar el TP' })).toContainText('Atrasada');
    await expect(cmPage.locator('#ticker-inner')).toContainText('Entregar el TP · ATRASADO');
    // tildar en Recordatorios → queda hecho en la meta, desaparece de la card y de la cinta
    await fila.hover();
    await fila.locator('button[title="Completar"]').click();
    expect(await cmPage.evaluate(() => S.annualGoals['2026'][0].milestones.find((m) => m.id === 'h1').done)).toBe(true);
    await expect(rem.locator('.rem-item', { hasText: 'Final de Civil III' })).toHaveCount(0);
    await expect(card.locator('.rnotif-item', { hasText: 'Final de Civil III' })).toHaveCount(0);
    await expect(wrap(cmPage).locator('.ma-hito.done', { hasText: 'Final de Civil III' })).toHaveCount(1);
    await rem.locator('.rem-urgent-item', { hasText: 'Entregar el TP' }).getByRole('button', { name: /Completar/ }).click();
    await expect(rem.locator('.rem-urgent-item', { hasText: 'Entregar el TP' })).toHaveCount(0);
    await expect(cmPage.locator('#ticker-inner')).not.toContainText('Entregar el TP');
    // al revés: destildar en la card de la meta lo devuelve a Recordatorios (se cierra el panel que la tapaba)
    await cmPage.keyboard.press('Escape');
    await expect(cmPage.locator('#ov-rem-conocimiento.show')).toHaveCount(0);
    await wrap(cmPage).locator('.ma-hito', { hasText: 'Final de Civil III' }).locator('input[type=checkbox]').uncheck();
    await expect(rem.locator('.rem-item', { hasText: 'Final de Civil III' })).toHaveCount(1);
    // meta cumplida: sus hitos pendientes dejan de avisar
    await cmPage.evaluate(() => toggleAnnualGoal('a1'));
    await expect(rem.locator('.rem-item', { hasText: 'Final de Civil III' })).toHaveCount(0);
  });
});
