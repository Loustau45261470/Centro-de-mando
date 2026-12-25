// Ventanas de edición (que no son de plata) cuando entra un cambio del otro equipo con la ventana abierta: se aplica solo lo que se
// cambió en la ventana, y si el registro se borró afuera se avisa sin cerrar ni crear otro. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const MES = '2026-12';
const TRIM = 't4-2026';

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
async function preparar(page, tab = 'vida') {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate((t) => switchTab(t, document.querySelector(`.nav-btn[data-tab="${t}"]`)), tab);
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    window.T = { toasts, remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
  });
}
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const toasts = (page) => page.evaluate(() => T.toasts);
const leer = (page, fn) => page.evaluate((f) => JSON.parse(JSON.stringify((0, eval)('(' + f + ')')() ?? null)), String(fn));
const abierta = (page, id) => expect(page.locator('#' + id)).toHaveClass(/open/);
const cerrada = (page, id) => expect(page.locator('#' + id)).not.toHaveClass(/open/);

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

test.describe('ventana: meta del mes', () => {
  const metas = () => [{ id: 1, text: 'Alfa', done: false }, { id: 2, text: 'Beta', done: false, link: { type: 'gym', metric: 'sesiones', target: 10 } }];
  const lista = (page) => leer(page, () => S.monthlyGoals.vida['2026-12']);
  const lapiz = (page, texto) => page.locator('#qobj-wrap-vida .monthly-goal-item', { hasText: texto }).locator('[title="Editar"]').click();
  const guardar = (page) => page.locator('#mgoal-save-btn').click();
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(({ metas, MES, TRIM }) => {
      S.monthlyGoals = { vida: { [MES]: metas } };
      S.quarterlyObjectives = { activePeriod: TRIM, periods: [{ id: TRIM, label: 'T4 2026', flat: false, note: null, objectives: [{ id: 10, text: 'Trimestral', category: QOBJ_TAB_CATS.vida[0], done: false }] }] };
      selectMonthView('vida', MES);
    }, { metas: metas(), MES, TRIM });
  });

  test('texto cambiado acá; tilde, medición y vínculo cambiados afuera y lista corrida: cada cosa en su meta', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.monthlyGoals.vida['2026-12'].shift(); });
    await lapiz(cmPage, 'Beta');   // el botón es el de antes: apunta por id
    await expect(cmPage.locator('#mgoal-input-text')).toHaveValue('Beta');
    await cmPage.fill('#mgoal-input-text', 'Beta 2');
    await remoto(cmPage, (s) => { const g = s.monthlyGoals.vida['2026-12'][0]; g.done = true; g.link.target = 20; g.qobjId = 10; s.monthlyGoals.vida['2026-12'].unshift({ id: 3, text: 'Gama', done: false }); });
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([{ id: 3, text: 'Gama', done: false }, { id: 2, text: 'Beta 2', done: true, link: { type: 'gym', metric: 'sesiones', target: 20 }, qobjId: 10 }]);
    await cerrada(cmPage, 'modal-add-mgoal');
  });

  test('borrada afuera: avisa, la ventana queda abierta y no crea ni pisa otra', async ({ cmPage }) => {
    await lapiz(cmPage, 'Alfa');
    await cmPage.fill('#mgoal-input-text', 'Lo escrito');
    await remoto(cmPage, (s) => { s.monthlyGoals.vida['2026-12'].shift(); });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Esta meta se borró en el otro equipo');
    expect(await lista(cmPage)).toEqual([metas()[1]]);
    await abierta(cmPage, 'modal-add-mgoal');
    await expect(cmPage.locator('#mgoal-input-text')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre, y el alta sigue agregando', async ({ cmPage }) => {
    await lapiz(cmPage, 'Alfa');
    await cmPage.fill('#mgoal-input-text', 'Alfa 2');
    await guardar(cmPage);
    await cmPage.evaluate((m) => openAddMonthlyGoal('vida', m), MES);
    await cmPage.fill('#mgoal-input-text', 'Nueva');
    await guardar(cmPage);
    expect((await lista(cmPage)).map((g) => g.text)).toEqual(['Alfa 2', 'Beta', 'Nueva']);
  });
});

test.describe('ventana: objetivo del trimestre', () => {
  const ahora = (page) => leer(page, () => S.quarterlyObjectives.periods[0].objectives);
  const guardar = (page) => page.locator('#modal-edit-qobj button', { hasText: 'Guardar' }).click();
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((TRIM) => {
      S.annualGoals = { 2026: [{ id: 'a1', text: 'Anual', area: 'vida', done: false, milestones: [] }] };
      S.quarterlyObjectives = { activePeriod: TRIM, periods: [{ id: TRIM, label: 'T4 2026', flat: false, note: null, objectives: [{ id: 10, text: 'Correr', category: QOBJ_TAB_CATS.vida[0], done: false, link: { type: 'gym', metric: 'sesiones', target: 10 } }] }] };
      openEditQObj(TRIM, 10);
    }, TRIM);
  });

  test('texto cambiado acá; medición, meta del año y tilde cambiados afuera: quedan todos', async ({ cmPage }) => {
    await cmPage.fill('#qobj-edit-text', 'Correr más');
    await remoto(cmPage, (s) => { const o = s.quarterlyObjectives.periods[0].objectives[0]; o.link.target = 20; o.annualId = 'a1'; o.done = true; });
    await guardar(cmPage);
    expect((await ahora(cmPage))[0]).toMatchObject({ text: 'Correr más', link: { target: 20 }, annualId: 'a1', done: true });
    await cerrada(cmPage, 'modal-edit-qobj');
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea otro', async ({ cmPage }) => {
    await cmPage.fill('#qobj-edit-text', 'Lo escrito');
    await remoto(cmPage, (s) => { s.quarterlyObjectives.periods[0].objectives = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Este objetivo se borró en el otro equipo');
    expect(await ahora(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-edit-qobj');
    await expect(cmPage.locator('#qobj-edit-text')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#qobj-edit-text', 'Nadar');
    await guardar(cmPage);
    expect((await ahora(cmPage))[0]).toMatchObject({ id: 10, text: 'Nadar', link: { type: 'gym', metric: 'sesiones', target: 10 } });
  });
});

test.describe('ventana: deseo', () => {
  const deseo = () => ({ id: 'w1', name: 'Compu', amount: 999, currency: 'ARS', category: 'Tech', priority: 'normal', notes: 'a' });
  const lista = (page) => leer(page, () => S.wishlist);
  const guardar = (page) => page.locator('#modal-edit-wish button', { hasText: 'Guardar' }).click();
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, 'finanzas');
    await cmPage.evaluate((w) => { S.wishlist = [w]; openEditWish('w1'); }, deseo());
  });

  test('nota cambiada acá; precio, prioridad y puntaje cambiados afuera y orden corrido: quedan todos', async ({ cmPage }) => {
    await cmPage.fill('#editWishNotes', 'mía');
    await remoto(cmPage, (s) => { Object.assign(s.wishlist[0], { amount: 1500, priority: 'urgente', score: 5 }); s.wishlist.unshift({ id: 'w0', name: 'Otro', amount: 1, currency: 'ARS' }); });
    await guardar(cmPage);
    expect((await lista(cmPage)).find((w) => w.id === 'w1')).toEqual({ ...deseo(), amount: 1500, priority: 'urgente', score: 5, notes: 'mía' });
    await cerrada(cmPage, 'modal-edit-wish');
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea otro', async ({ cmPage }) => {
    await cmPage.fill('#editWishName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.wishlist = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Este objetivo se borró en el otro equipo');
    expect(await lista(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-edit-wish');
    await expect(cmPage.locator('#editWishName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre (nombre vacío conserva el anterior)', async ({ cmPage }) => {
    await cmPage.fill('#editWishName', '');
    await cmPage.fill('#editWishAmount', '1200,5');
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([{ ...deseo(), amount: 1200.5 }]);
  });
});

test.describe('ventana: recordatorio', () => {
  const rem = () => ({ id: 'r1', title: 'Pagar', datetime: '2026-12-28T10:00', priority: 'medium', repetir: { cada: 2, unidad: 'd' } });
  const lista = (page) => leer(page, () => S.reminders.vida);
  const guardar = (page) => page.locator('#modal-reminder button', { hasText: 'Guardar' }).click();
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((r) => { S.reminders = { vida: [r] }; openEditReminder('vida', 'r1'); }, rem());
  });

  test('título cambiado acá; fecha, prioridad, repetición y «visto» cambiados afuera: quedan todos', async ({ cmPage }) => {
    await cmPage.fill('#remTitle', 'Pagar la luz');
    await remoto(cmPage, (s) => { const r = s.reminders.vida[0]; r.datetime = '2026-12-30T18:00'; r.priority = 'high'; r.repetir = { cada: 3, unidad: 'd', visto: '2026-12-19T10:00', pausado: true }; });
    await guardar(cmPage);
    expect((await lista(cmPage))[0]).toEqual({ id: 'r1', title: 'Pagar la luz', datetime: '2026-12-30T18:00', priority: 'high', repetir: { cada: 3, unidad: 'd', visto: '2026-12-19T10:00', pausado: true } });
    await cerrada(cmPage, 'modal-reminder');
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea otro', async ({ cmPage }) => {
    await cmPage.fill('#remTitle', 'Lo escrito');
    await remoto(cmPage, (s) => { s.reminders.vida = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Este recordatorio se borró en el otro equipo');
    expect(await lista(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-reminder');
    await expect(cmPage.locator('#remTitle')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre: quitar la repetición y después crear otro', async ({ cmPage }) => {
    await cmPage.evaluate(() => { document.getElementById('remRepOn').checked = false; remRepVivo(); });   // la casilla se mueve mientras la ventana abre
    await guardar(cmPage);
    const { repetir, ...sin } = rem();
    expect(await lista(cmPage)).toEqual([sin]);
    await cmPage.evaluate(() => openAddReminder('vida'));
    await cmPage.fill('#remTitle', 'Otro');
    await guardar(cmPage);
    expect((await lista(cmPage)).map((r) => r.title)).toEqual(['Pagar', 'Otro']);
  });
});

test.describe('ventana: cursada', () => {
  const item = (extra = {}) => ({ id: 'c1', tipo: 'clase', materia: 'Civil III', subjectId: 's1', titulo: 'Contratos', fecha: '2026-12-22', hora: '18:00', repeat: 'weekly', done: false, doneEl: null, hechas: 0, notas: '', ...extra });
  const lista = (page) => leer(page, () => S.cursada);
  const guardar = (page) => page.locator('#ov-cursada-list button', { hasText: 'Guardar' }).click();
  async function editar(page, it) {
    await preparar(page, 'conocimiento');
    await page.evaluate((it) => {
      S.lawProgress = { years: [{ id: 'y1', label: '1er año', subjects: [{ id: 's1', name: 'Civil III' }, { id: 's2', name: 'Penal II' }] }] };
      S.cursada = [it];
      Cursada.open(); Cursada.edit('c1');
    }, it);
  }

  test('título cambiado acá; la clase dada afuera (corre la fecha) y la materia cambiada afuera: quedan todos', async ({ cmPage }) => {
    await editar(cmPage, item());
    await cmPage.fill('#curs-e-titulo', 'Contratos II');
    await remoto(cmPage, (s) => { Object.assign(s.cursada[0], { fecha: '2026-12-29', hechas: 1, materia: 'Penal II', subjectId: 's2' }); });
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([item({ titulo: 'Contratos II', fecha: '2026-12-29', hechas: 1, materia: 'Penal II', subjectId: 's2' })]);
    await expect(cmPage.locator('#curs-e-titulo')).toHaveCount(0);
  });

  test('marcada hecha afuera mientras se cambiaba el título: sigue hecha', async ({ cmPage }) => {
    await editar(cmPage, item({ repeat: 'none' }));
    await cmPage.fill('#curs-e-titulo', 'Otro título');
    await remoto(cmPage, (s) => { s.cursada[0].done = true; s.cursada[0].doneEl = '2026-12-20'; });
    await guardar(cmPage);
    expect((await lista(cmPage))[0]).toMatchObject({ titulo: 'Otro título', done: true, doneEl: '2026-12-20' });
  });

  test('borrada afuera: avisa, el formulario queda abierto y no crea otra', async ({ cmPage }) => {
    await editar(cmPage, item());
    await cmPage.fill('#curs-e-titulo', 'Lo escrito');
    await remoto(cmPage, (s) => { s.cursada = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Este ítem se borró en el otro equipo');
    expect(await lista(cmPage)).toEqual([]);
    await expect(cmPage.locator('#curs-e-titulo')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre: editar una del historial la reactiva', async ({ cmPage }) => {
    await editar(cmPage, item({ repeat: 'none', done: true, doneEl: '2026-12-10' }));
    await guardar(cmPage);
    expect((await lista(cmPage))[0]).toEqual(item({ repeat: 'none' }));
  });
});

test.describe('ventana: punto de avance', () => {
  const punto = () => ({ id: 'h1', date: '10/03/26', label: 'Marzo', real: null, expected: 4 });
  const lista = (page) => leer(page, () => S.lawMilestones);
  const guardar = (page) => page.locator('#modal-law-milestone button', { hasText: 'Guardar' }).click();
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, 'conocimiento');
    await cmPage.evaluate((p) => { S.lawMilestones = [p]; openEditMilestone('h1'); }, punto());
  });

  test('esperado cambiado acá; fecha, etiqueta y real cambiados afuera y lista corrida: quedan todos', async ({ cmPage }) => {
    await cmPage.fill('#lmExpected', '6');
    await remoto(cmPage, (s) => { Object.assign(s.lawMilestones[0], { date: '15/04/26', label: 'Abr 26', real: 3 }); s.lawMilestones.unshift({ id: 'h0', date: '01/01/26', label: 'Ene 26', real: null, expected: 1 }); });
    await guardar(cmPage);
    expect((await lista(cmPage)).find((m) => m.id === 'h1')).toEqual({ id: 'h1', date: '15/04/26', label: 'Abr 26', real: 3, expected: 6 });
    await cerrada(cmPage, 'modal-law-milestone');
  });

  test('fecha cambiada acá; esperado y real cambiados afuera: la etiqueta sigue a mi fecha', async ({ cmPage }) => {
    await cmPage.fill('#lmDate', '2026-06-20');
    await remoto(cmPage, (s) => { Object.assign(s.lawMilestones[0], { real: 2, expected: 9 }); });
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([{ id: 'h1', date: '20/06/26', label: 'Jun 26', real: 2, expected: 9 }]);
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea otro', async ({ cmPage }) => {
    await cmPage.fill('#lmExpected', '7');
    await remoto(cmPage, (s) => { s.lawMilestones = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Este punto se borró en el otro equipo');
    expect(await lista(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-law-milestone');
    await expect(cmPage.locator('#lmExpected')).toHaveValue('7');
  });

  test('sin cambios afuera guarda como siempre (la etiqueta se rehace de la fecha)', async ({ cmPage }) => {
    await cmPage.fill('#lmReal', '5');
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([{ ...punto(), label: 'Mar 26', real: 5 }]);
  });
});

test.describe('ventana: materia del plan', () => {
  const fila = () => ({ id: 'r1', subject: 'Civil III', subjectId: 's1', target: '10 de marzo 2027', fechaTipo: 'exacta', fecha: '2027-03-10', comision: 'A', tipo: 'Final Oral' });
  const lista = (page) => leer(page, () => S.lawPlan);
  const guardar = (page) => page.locator('#modal-law-plan button', { hasText: 'Guardar' }).click();
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, 'conocimiento');
    await cmPage.evaluate((f) => {
      S.lawProgress = { years: [{ id: 'y1', label: '1er año', subjects: [{ id: 's1', name: 'Civil III' }, { id: 's2', name: 'Penal II' }] }] };
      S.sgc = S.sgc || {}; S.sgc.finales = [];
      S.lawPlan = [{ ...f, target: _lawTargetDeCampos(f) }];
      openEditLawPlan('r1');
    }, fila());
  });
  const target = (page, fecha) => page.evaluate((f) => _lawTargetDeCampos({ fechaTipo: 'exacta', fecha: f }), fecha);

  test('comisión cambiada acá; fecha, tipo y materia cambiados afuera: quedan todos', async ({ cmPage }) => {
    const t = await target(cmPage, '2027-07-05');
    await cmPage.selectOption('#lawPlanComision', 'B');
    await remoto(cmPage, (s) => { Object.assign(s.lawPlan[0], { subject: 'Penal II', subjectId: 's2', fecha: '2027-07-05', hora: '09:00', durMin: 90, tipo: 'Final Escrito', target: _lawTargetDeCampos({ fechaTipo: 'exacta', fecha: '2027-07-05' }) }); });
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([{ ...fila(), subject: 'Penal II', subjectId: 's2', fecha: '2027-07-05', hora: '09:00', durMin: 90, tipo: 'Final Escrito', target: t, comision: 'B' }]);
    await cerrada(cmPage, 'modal-law-plan');
  });

  test('fecha cambiada acá; comisión y tipo cambiados afuera (sin tocarlos acá): quedan', async ({ cmPage }) => {
    const t = await target(cmPage, '2027-04-20');
    await cmPage.fill('#lawPlanFecha', '2027-04-20');
    await remoto(cmPage, (s) => { s.lawPlan[0].comision = 'C'; delete s.lawPlan[0].tipo; });
    await guardar(cmPage);
    const { tipo, ...sin } = fila();
    expect(await lista(cmPage)).toEqual([{ ...sin, fecha: '2027-04-20', target: t, comision: 'C' }]);
  });

  test('borrada afuera: avisa, la ventana queda abierta y no crea otra', async ({ cmPage }) => {
    await cmPage.selectOption('#lawPlanComision', 'B');
    await remoto(cmPage, (s) => { s.lawPlan = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Esta materia del plan se borró en el otro equipo');
    expect(await lista(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-law-plan');
    await expect(cmPage.locator('#lawPlanComision')).toHaveValue('B');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    const t = await target(cmPage, '2027-03-10');
    await cmPage.selectOption('#lawPlanSubject', 's2');
    await cmPage.selectOption('#lawPlanComision', '');
    await guardar(cmPage);
    const { comision, ...sin } = fila();
    expect(await lista(cmPage)).toEqual([{ ...sin, subject: 'Penal II', subjectId: 's2', target: t }]);
  });
});

test.describe('ventana: final', () => {
  const fila = () => ({ id: 'r1', subject: 'Civil III', subjectId: 's1', target: '10 de Marzo 2027', fechaTipo: 'exacta', fecha: '2027-03-10', hora: '09:00', durMin: 90, comision: 'A', tipo: 'Final Oral' });
  const final = (extra = {}) => ({ id: 'f1', materia: 'Civil III', subjectId: 's1', fecha: '2027-03-10', tipo: 'Final Oral', done: false, doneEl: null, lawPlanId: 'r1', ...extra });
  const datos = (page) => leer(page, () => [S.sgc.finales, S.lawPlan]);
  const guardar = (page) => page.locator('#ov-finales-list button', { hasText: 'Guardar' }).click();
  async function editar(page, finales, plan) {
    await preparar(page, 'conocimiento');
    await page.evaluate(({ finales, plan }) => {
      S.lawProgress = { years: [{ id: 'y1', label: '1er año', subjects: [{ id: 's1', name: 'Civil III' }, { id: 's2', name: 'Penal II' }] }] };
      S.sgc = S.sgc || {}; S.sgc.finales = finales; S.lawPlan = plan;
      Finales.open('historial'); Finales.edit('f1');
    }, { finales, plan });
  }
  // El otro equipo mueve el final y su fila a otra fecha y hora, como lo deja la app.
  const moverAfuera = (s) => { s.sgc.finales[0].fecha = '2027-07-05'; Object.assign(s.lawPlan[0], { fecha: '2027-07-05', hora: '15:00', durMin: 60, target: '5 de Julio 2027' }); };
  const pasarAPenal = (s) => { Object.assign(s.sgc.finales[0], { materia: 'Penal II', subjectId: 's2' }); Object.assign(s.lawPlan[0], { subject: 'Penal II', subjectId: 's2' }); };

  test('tipo cambiado acá; fecha, hora y materia cambiadas afuera: quedan, y la fila del plan sigue igual al final', async ({ cmPage }) => {
    await editar(cmPage, [final()], [fila()]);
    await cmPage.selectOption('#fin-e-tipo', 'Final Escrito');
    await remoto(cmPage, moverAfuera);
    await remoto(cmPage, pasarAPenal);
    await guardar(cmPage);
    const [[f], [r]] = await datos(cmPage);
    expect(f).toEqual(final({ materia: 'Penal II', subjectId: 's2', fecha: '2027-07-05', tipo: 'Final Escrito' }));
    expect(r).toEqual({ ...fila(), subject: 'Penal II', subjectId: 's2', fecha: '2027-07-05', hora: '15:00', durMin: 60, target: '5 de Julio 2027', tipo: 'Final Escrito' });
  });

  test('fecha cambiada acá; tipo y materia cambiados afuera: mi fecha en el final y en la fila, lo demás de afuera', async ({ cmPage }) => {
    await editar(cmPage, [final()], [fila()]);
    await cmPage.fill('#fin-e-fecha', '2027-04-20');
    await remoto(cmPage, pasarAPenal);
    await remoto(cmPage, (s) => { s.sgc.finales[0].tipo = 'Final MC'; s.lawPlan[0].tipo = 'Final MC'; });
    await guardar(cmPage);
    const [[f], [r]] = await datos(cmPage);
    expect(f).toEqual(final({ materia: 'Penal II', subjectId: 's2', fecha: '2027-04-20', tipo: 'Final MC' }));
    expect(r).toEqual({ ...fila(), subject: 'Penal II', subjectId: 's2', fecha: '2027-04-20', target: '20 de Abril 2027', tipo: 'Final MC' });
  });

  test('rendido afuera mientras se cambiaba el tipo: sigue en el historial', async ({ cmPage }) => {
    await editar(cmPage, [final()], [fila()]);
    await cmPage.selectOption('#fin-e-tipo', 'Final Escrito');
    await remoto(cmPage, (s) => { Object.assign(s.sgc.finales[0], { done: true, doneEl: '2026-12-20' }); });
    await guardar(cmPage);
    expect((await datos(cmPage))[0][0]).toEqual(final({ tipo: 'Final Escrito', done: true, doneEl: '2026-12-20' }));
  });

  test('vinculado al plan afuera (no se veía la hora): cambiar la fecha acá conserva la hora de allá', async ({ cmPage }) => {
    const { lawPlanId, ...suelto } = final();
    await editar(cmPage, [suelto], []);
    await cmPage.fill('#fin-e-fecha', '2027-04-20');
    await remoto(cmPage, (s) => { s.sgc.finales[0].lawPlanId = 'r1'; s.lawPlan.push({ id: 'r1', subject: 'Civil III', subjectId: 's1', target: '10 de Marzo 2027', fechaTipo: 'exacta', fecha: '2027-03-10', hora: '09:00', durMin: 90 }); });
    await guardar(cmPage);
    expect((await datos(cmPage))[1][0]).toMatchObject({ fecha: '2027-04-20', hora: '09:00', durMin: 90, target: '20 de Abril 2027' });
  });

  test('borrado afuera: avisa, el formulario queda abierto y no crea otro', async ({ cmPage }) => {
    await editar(cmPage, [final()], [fila()]);
    await cmPage.fill('#fin-e-fecha', '2027-04-20');
    await remoto(cmPage, (s) => { s.sgc.finales = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toContain('Este final se borró en el otro equipo');
    expect(await datos(cmPage)).toEqual([[], [fila()]]);
    await expect(cmPage.locator('#fin-e-fecha')).toHaveValue('2027-04-20');
  });

  test('sin cambios afuera: corregir materia y tipo de uno rendido con fecha futura lo deja rendido y la fila lo sigue', async ({ cmPage }) => {
    await editar(cmPage, [final({ done: true, doneEl: '2026-12-10' })], [fila()]);
    await cmPage.selectOption('#fin-e-materia-sel', 's2');
    await cmPage.selectOption('#fin-e-tipo', 'Final Escrito');
    await guardar(cmPage);
    const [[f], [r]] = await datos(cmPage);
    expect(f).toEqual(final({ materia: 'Penal II', subjectId: 's2', tipo: 'Final Escrito', done: true, doneEl: '2026-12-10' }));
    expect(r).toEqual({ ...fila(), subject: 'Penal II', subjectId: 's2', tipo: 'Final Escrito' });
    await expect(cmPage.locator('#fin-e-fecha')).toHaveCount(0);
  });
});
