// Lote F1 de la auditoría de la carrera (finales): una prueba por hallazgo. Materias y fechas inventadas, fechas relativas a hoy.
'use strict';
const { test, expect } = require('./support/fixtures');

const EN_PAGE = `
  window.__mas = (n) => { const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + n); return localStr(d); };
  window.__txt = (n) => _lawTargetDeISO(window.__mas(n));
`;

async function llenarFecha(page, texto) {
  const c = await page.evaluate((t) => _lawTargetParse(t, getActiveDate()), texto);
  await page.selectOption('#lawPlanFechaTipo', c.fechaTipo);
  if (c.fechaTipo === 'exacta') await page.fill('#lawPlanFecha', c.fecha);
}

// Carrera: a1 aprobada, a2 «Beta», a3 «Gamma», a4 «Delta»; las filas y finales llevan días relativos (`n`, `d`) en lugar de fecha.
async function armar(page, { filas = [], finales = [] } = {}) {
  await page.evaluate(EN_PAGE);
  await page.evaluate(({ filas, finales }) => {
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [
      { id: 'a1', name: 'Alfa', done: true, grade: 7 },
      { id: 'a2', name: 'Beta', done: false },
      { id: 'a3', name: 'Gamma', done: false },
      { id: 'a4', name: 'Delta', done: false },
    ] }] };
    S.carrera = { regular: {}, pick: {} };
    S.dayPlan = {}; S.pomodoroHistory = [];
    S.lawPlan = filas.map((r) => { const { n, ...x } = r; return n === undefined ? x : { ...x, target: __txt(n) }; });
    S.sgc = S.sgc || {};
    S.sgc.finales = finales.map((f) => { const { d, ...x } = f; return d === undefined ? x : { ...x, fecha: __mas(d) }; });
    saveState();
    renderLawPlan();
  }, { filas, finales });
}
const finales = (page) => page.evaluate(() => S.sgc.finales);
const final = (page, id) => page.evaluate((i) => S.sgc.finales.find((f) => f.id === i) || null, id);
const sub = (page, id) => page.evaluate((i) => { for (const y of S.lawProgress.years) { const s = y.subjects.find((x) => x.id === i); if (s) return { done: !!s.done, grade: s.grade }; } return null; }, id);
const tabla = (page) => page.locator('#law-plan-wrap');
const toast = (page) => page.locator('#toast .ts-t');
const F = (id, mat, sid, d, extra) => ({ id, materia: mat, subjectId: sid, d, tipo: 'Final Escrito', done: false, doneEl: null, ...extra });

test('#1 un final cerrado sin «Desaprobé» no bloquea la fila: con fecha nueva se crea el final nuevo', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 20 }] });
  await cmPage.evaluate(() => Finales.open('plan'));
  const id = (await finales(cmPage))[0].id;
  await cmPage.evaluate((i) => Finales.done(i), id);
  await cmPage.click('#modal-final-nota .btn-ghost >> text=Sin cargar nota');
  const filaBeta = tabla(cmPage).locator('tr', { hasText: 'Beta' });
  await expect(filaBeta).toHaveCount(0);   // rendida (sin nota): sale del Plan y queda en el Historial
  await expect(cmPage.locator('#ov-finales-list')).toContainText('Beta');

  await cmPage.evaluate(() => openEditLawPlan('r1'));
  await llenarFecha(cmPage, await cmPage.evaluate(() => __txt(40)));
  await cmPage.click('#modal-law-plan .btn-primary');

  const fs = await finales(cmPage);
  const activos = fs.filter((f) => !f.done);
  expect(activos.length).toBe(1);
  expect(activos[0]).toMatchObject({ lawPlanId: 'r1', subjectId: 'a2', fecha: await cmPage.evaluate(() => __mas(40)) });
  expect(fs.find((f) => f.id === id)).toMatchObject({ done: true });   // el viejo sigue en el historial
  expect(fs.filter((f) => f.lawPlanId === 'r1').length).toBe(1);        // y ya no cuelga de la fila
  await expect(filaBeta).toHaveCount(1);                                // con fecha nueva la fila vuelve al Plan
  await expect(filaBeta).toContainText((await cmPage.evaluate(() => __txt(40))).split(' ')[2]);   // y muestra la fecha nueva (el mes)
  await expect(filaBeta.locator('.law-rendida')).toHaveCount(1);        // vuelve a tener su casilla
  expect(consoleErrors).toEqual([]);
});

test('#1 sin fecha nueva la fila sigue fuera del Plan (rendida) y el final aprobado no se recrea aunque cambie la fecha', async ({ cmPage }) => {
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 20 }] });
  const id = (await finales(cmPage))[0].id;
  await cmPage.evaluate((i) => Finales.done(i), id);
  await cmPage.click('#modal-final-nota .btn-ghost >> text=Sin cargar nota');
  await cmPage.evaluate(() => { renderLawPlan(); renderLawPlan(true); });
  expect((await finales(cmPage)).length).toBe(1);   // iniciar no lo recrea
  // Aprobado en la carrera: una fecha nueva en la fila no crea otro final.
  await cmPage.evaluate(() => { S.lawProgress.years[0].subjects.find((x) => x.id === 'a2').done = true; });
  await cmPage.evaluate(() => { const r = S.lawPlan[0]; r.target = __txt(50); Finales.alGuardarFila('r1', true); });
  expect((await finales(cmPage)).filter((f) => !f.done).length).toBe(0);
});

test('#14 un final viejo cargado a mano y sin cerrar no impide que la fila cree el suyo', async ({ cmPage }) => {
  await armar(cmPage, {
    filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 20 }],
    finales: [F('viejo', 'Beta', 'a2', -15)],
  });
  const fs = await finales(cmPage);
  const propio = fs.find((f) => f.lawPlanId === 'r1');
  expect(propio).toBeTruthy();
  expect(propio.fecha).toBe(await cmPage.evaluate(() => __mas(20)));
  const viejo = fs.find((f) => f.id === 'viejo');
  expect(viejo).toMatchObject({ done: false, fecha: await cmPage.evaluate(() => __mas(-15)) });   // sigue aparte, para cerrarlo
  expect(viejo.lawPlanId).toBeUndefined();
  // Uno futuro con otra fecha sigue sin pisarse al iniciar (comportamiento que ya existía).
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 20 }], finales: [F('futuro', 'Beta', 'a2', 30)] });
  expect((await finales(cmPage)).map((f) => f.id)).toEqual(['futuro']);
});

test('#15 tocar fuera del modal de nota solo cierra el modal: el final no se cierra', async ({ cmPage }) => {
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 20 }] });
  await cmPage.evaluate(() => Finales.open('plan'));
  const id = (await finales(cmPage))[0].id;
  await cmPage.evaluate((i) => Finales.done(i), id);
  await expect(cmPage.locator('#modal-final-nota')).toHaveClass(/open/);
  await cmPage.locator('#modal-final-nota').click({ position: { x: 4, y: 4 } });
  await expect(cmPage.locator('#modal-final-nota')).not.toHaveClass(/open/);
  expect(await final(cmPage, id)).toMatchObject({ done: false, doneEl: null });
  expect(await sub(cmPage, 'a2')).toMatchObject({ done: false });
  await cmPage.evaluate(() => Finales.open('plan'));
  await expect(tabla(cmPage).locator('tr', { hasText: 'Beta' })).toHaveCount(1);   // sin rendir: la fila sigue en el Plan
});

async function armarSeminario(page) {
  await page.evaluate(() => {
    S.lawProgress = { years: [
      { id: 'y3', label: 'Tercer Año', subjects: [{ id: 's3_9', name: 'Seminario electivo I', done: false }] },
    ] };
    S.carrera = { regular: {}, pick: {} };
    S.lawPlan = []; S.dayPlan = {};
    S.sgc = S.sgc || {};
    S.sgc.finales = [{ id: 'fs', materia: 'Seminario electivo I', subjectId: 's3_9', fecha: getActiveDate(), tipo: 'Final Escrito', done: false, doneEl: null }];
    saveState();
  });
}

test('#4 la nota de un final de seminario se guarda: el modal deja elegir cuál seminario', async ({ cmPage, consoleErrors }) => {
  await armarSeminario(cmPage);
  await cmPage.evaluate(() => Finales.done('fs'));
  const sel = cmPage.locator('#fin-nota-sem');
  await expect(sel).toBeVisible();
  await cmPage.fill('#fin-nota', '8');
  // Sin elegir el seminario no se guarda ni se cierra: la nota no se pierde.
  await cmPage.click('#modal-final-nota .btn-primary');
  await expect(cmPage.locator('#modal-final-nota')).toHaveClass(/open/);
  expect((await final(cmPage, 'fs')).done).toBe(false);
  await expect(cmPage.locator('#fin-nota')).toHaveValue('8');

  await sel.selectOption('60-4960');
  await cmPage.click('#modal-final-nota .btn-primary');
  await expect(cmPage.locator('#modal-final-nota')).not.toHaveClass(/open/);
  expect(await sub(cmPage, 's3_9')).toEqual({ done: true, grade: 8 });
  expect(await final(cmPage, 'fs')).toMatchObject({ done: true, aprobo: true, codigo: '60-4960', subjectId: 's3_9' });
  expect(await cmPage.evaluate(() => Correlativas.estado('60-4960'))).toBe('aprobada');
  expect(consoleErrors).toEqual([]);
});

test('#4 un final de seminario que ya trae su código no pregunta cuál', async ({ cmPage }) => {
  await armarSeminario(cmPage);
  await cmPage.evaluate(() => { S.sgc.finales[0].codigo = '60-4970'; });
  await cmPage.evaluate(() => Finales.done('fs'));
  await expect(cmPage.locator('#fin-nota-sem')).toHaveCount(0);
  await cmPage.fill('#fin-nota', '7');
  await cmPage.click('#modal-final-nota .btn-primary');
  expect(await sub(cmPage, 's3_9')).toEqual({ done: true, grade: 7 });
});

test('#16 la constelación busca la fila del plan por su materia (subjectId), no por el nombre escrito', async ({ cmPage }) => {
  await cmPage.evaluate(() => {
    const ids = Object.values(CORR_SUBID);
    const unicos = [...new Set(ids.concat(['s4_10']))];
    const porAnio = {};
    unicos.forEach((id) => { const y = 'y' + id[1]; (porAnio[y] = porAnio[y] || []).push(id); });
    S.lawProgress = { years: Object.keys(porAnio).sort().map((y) => ({ id: y, label: 'Año ' + y.slice(1), subjects: porAnio[y].map((id) => ({ id, name: 'Materia ' + id, done: false })) })) };
    S.carrera = { regular: {}, pick: {} };
    S.lawPlan = [{ id: 'p1', subject: 'Nombre que ya no coincide', subjectId: 's2_3', target: 'Marzo 2027', fechaTipo: 'mes', mes: '2027-03' }];
    S.sgc = S.sgc || {}; S.sgc.finales = []; S.lawMilestones = [];
  });
  await cmPage.evaluate(() => switchTab('conocimiento', document.querySelector('.nav-btn[onclick*="conocimiento"]')));
  await cmPage.evaluate(() => Correlativas.open());
  await expect(cmPage.locator('#cmz-card')).toBeVisible();
  await cmPage.locator('.cmz-nd[data-code="60-4310"]').click();
  await expect(cmPage.locator('#cmz-card .cmz-info')).toContainText('Final: Marzo 2027');
});

test('#18 aprobar desde la carrera un final con fecha futura deja la fecha real de aprobación y desaprobar la restaura', async ({ cmPage }) => {
  await armar(cmPage, { finales: [F('f1', 'Beta', 'a2', 20)] });
  const hoy = await cmPage.evaluate(() => getActiveDate());
  const futura = await cmPage.evaluate(() => __mas(20));
  await cmPage.evaluate(() => Correlativas.aprobarMateria('a2', 8));
  expect(await final(cmPage, 'f1')).toMatchObject({ done: true, aprobo: true, fecha: hoy, fechaProg: futura });
  await cmPage.evaluate(() => Correlativas.desaprobarMateria('a2'));
  const f = await final(cmPage, 'f1');
  expect(f).toMatchObject({ done: false, fecha: futura });
  expect(f.aprobo).toBeUndefined(); expect(f.fechaProg).toBeUndefined();
  // Un final de hoy o ya pasado conserva su fecha.
  await armar(cmPage, { finales: [F('f2', 'Beta', 'a2', -3)] });
  await cmPage.evaluate(() => Correlativas.aprobarMateria('a2', 8));
  expect(await final(cmPage, 'f2')).toMatchObject({ done: true, aprobo: true, fecha: await cmPage.evaluate(() => __mas(-3)) });
});

const PLAN = { horasSemana: 6, dias: [0, 1, 2, 3, 4, 5, 6], hora: '23:00', totalHoras: 12 };
async function conPlan(page, extra) {
  await armar(page, { finales: [F('f1', 'Beta', 'a2', 14, { plan: { ...PLAN, creado: '2000-01-01' }, ...extra })] });
  await page.evaluate(() => { S.sgc.finales[0].plan.creado = getActiveDate(); Finales.reacomodar('f1'); });
}
const nBloques = (page) => page.evaluate(() => Finales.bloquesDe(S.sgc.finales[0]).length);

test('#19 un final reactivado con plan recupera sus bloques del planificador', async ({ cmPage }) => {
  await conPlan(cmPage);
  expect(await nBloques(cmPage)).toBeGreaterThan(5);
  await cmPage.evaluate(() => Finales.done('f1'));
  await cmPage.click('#modal-final-nota .btn-ghost >> text=Sin cargar nota');
  expect(await nBloques(cmPage)).toBe(0);
  await cmPage.evaluate(() => Finales.reactivar('f1'));
  expect(await nBloques(cmPage)).toBeGreaterThan(5);
  // Aprobar y desaprobar desde la carrera hace lo mismo.
  await cmPage.evaluate(() => Correlativas.aprobarMateria('a2', 9));
  expect(await nBloques(cmPage)).toBe(0);
  await cmPage.evaluate(() => Correlativas.desaprobarMateria('a2'));
  expect(await final(cmPage, 'f1')).toMatchObject({ done: false });
  expect(await nBloques(cmPage)).toBeGreaterThan(5);
});

test('#20 una fecha ya pasada no reacomoda el plan y avisa «el final ya pasó»', async ({ cmPage }) => {
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 14 }] });
  await cmPage.evaluate(() => { Finales.activoDeFila('r1').plan = { horasSemana: 6, dias: [0, 1, 2, 3, 4, 5, 6], hora: '23:00', creado: getActiveDate(), totalHoras: 12 }; Finales.reacomodar(Finales.activoDeFila('r1').id); });
  const antes = await cmPage.evaluate(() => JSON.stringify(Finales.bloquesDe(Finales.activoDeFila('r1')).map((b) => [b.date, b.duration])));
  await cmPage.evaluate(() => openEditLawPlan('r1'));
  await llenarFecha(cmPage, await cmPage.evaluate(() => __txt(-5)));
  await cmPage.click('#modal-law-plan .btn-primary');
  await expect(toast(cmPage).filter({ hasText: 'ya pasó' })).toHaveCount(1);
  const f = (await finales(cmPage)).find((x) => x.lawPlanId === 'r1');
  expect(f.fecha).toBe(await cmPage.evaluate(() => __mas(-5)));
  expect(await cmPage.evaluate((id) => JSON.stringify(Finales.bloquesDe(S.sgc.finales.find((x) => x.id === id)).map((b) => [b.date, b.duration])), f.id)).toBe(antes);
  expect(f.plan.faltan || 0).toBe(0);
});

test('#21 el plan valida las horas por semana contra días × 6 h y lo avisa', async ({ cmPage }) => {
  await armar(cmPage, { finales: [F('f1', 'Beta', 'a2', 30)] });
  await cmPage.evaluate(() => Finales.planAbrir('f1'));
  await cmPage.fill('#plan-horas', '40');
  const dias = cmPage.locator('#modal-plan-estudio .fin-plan-dias input');
  for (let i = 1; i < 5; i++) await dias.nth(i).evaluate((el) => { el.checked = false; });   // queda 1 solo día (el input es un control propio)
  await cmPage.click('#modal-plan-estudio .btn-primary');
  await expect(toast(cmPage).filter({ hasText: 'el máximo es 6 h por semana' })).toHaveCount(1);
  expect((await final(cmPage, 'f1')).plan).toBeUndefined();
  await expect(cmPage.locator('#modal-plan-estudio')).toHaveClass(/open/);
  await cmPage.fill('#plan-horas', '6');   // justo el tope: se acepta
  await cmPage.click('#modal-plan-estudio .btn-primary');
  expect((await final(cmPage, 'f1')).plan).toMatchObject({ horasSemana: 6 });
});

test('#23 «Editar» un final suelto no crea una segunda fila de la misma materia', async ({ cmPage }) => {
  // Fila de Beta sin final propio (mes solamente) + un final suelto de Beta.
  await armar(cmPage, { finales: [F('fs', 'Beta', 'a2', 25)] });
  await cmPage.evaluate(() => { S.lawPlan = [{ id: 'r1', subject: 'Beta', subjectId: 'a2', target: 'Noviembre 2099', fechaTipo: 'mes', mes: '2099-11' }]; saveState(); });
  await cmPage.evaluate(() => Finales.editarSuelto('fs'));
  const filas = await cmPage.evaluate(() => S.lawPlan);
  expect(filas.length).toBe(1);
  expect(filas[0]).toMatchObject({ id: 'r1', fechaTipo: 'exacta', fecha: await cmPage.evaluate(() => __mas(25)) });
  expect((await final(cmPage, 'fs')).lawPlanId).toBe('r1');
  await expect(cmPage.locator('#modal-law-plan')).toHaveClass(/open/);
  await cmPage.evaluate(() => closeModal('modal-law-plan'));

  // Fila de Gamma que ya tiene su final activo + otro final suelto de Gamma: no se crea fila ni se vincula.
  await armar(cmPage, { filas: [{ id: 'r2', subject: 'Gamma', subjectId: 'a3', n: 10 }] });   // la fila crea su final
  await cmPage.evaluate((f) => { S.sgc.finales.push(f); saveState(); }, { id: 'fg', materia: 'Gamma', subjectId: 'a3', fecha: await cmPage.evaluate(() => __mas(40)), tipo: 'Final Escrito', done: false, doneEl: null });
  await cmPage.evaluate(() => Finales.editarSuelto('fg'));
  expect(await cmPage.evaluate(() => S.lawPlan.length)).toBe(1);
  expect((await final(cmPage, 'fg')).lawPlanId).toBeUndefined();
  await expect(cmPage.locator('#modal-law-plan')).toHaveClass(/open/);
});

test('#27 borrar un final pide confirmación (tocar afuera o cancelar no borra)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { finales: [F('fs', 'Materia suelta', null, 5)] });
  await cmPage.evaluate(() => Finales.open('plan'));
  const fila = tabla(cmPage).locator('tr.law-suelto', { hasText: 'Materia suelta' });
  await fila.locator('.icon-btn').nth(2).click();
  await expect(cmPage.locator('#modal-final-borrar')).toHaveClass(/open/);
  expect(await final(cmPage, 'fs')).not.toBeNull();
  await cmPage.locator('#modal-final-borrar').click({ position: { x: 4, y: 4 } });
  await expect(cmPage.locator('#modal-final-borrar')).not.toHaveClass(/open/);
  expect(await final(cmPage, 'fs')).not.toBeNull();
  await fila.locator('.icon-btn').nth(2).click();
  await expect(cmPage.locator('#modal-final-borrar')).toHaveClass(/open/);
  await cmPage.click('#modal-final-borrar .btn-ghost');
  await expect(cmPage.locator('#modal-final-borrar')).not.toHaveClass(/open/);
  expect(await final(cmPage, 'fs')).not.toBeNull();
  await fila.locator('.icon-btn').nth(2).click();
  await expect(cmPage.locator('#modal-final-borrar')).toHaveClass(/open/);
  await cmPage.click('#fin-borrar-ok');
  expect(await final(cmPage, 'fs')).toBeNull();
  expect(consoleErrors).toEqual([]);
});

test('#27 la casilla de un final de texto libre pide la nota y deja elegir la materia de la carrera', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { finales: [F('fl', 'Algo que no está en el plan', null, 5)] });
  await cmPage.evaluate(() => Finales.done('fl'));
  await expect(cmPage.locator('#modal-final-nota')).toHaveClass(/open/);
  expect((await final(cmPage, 'fl')).done).toBe(false);
  await cmPage.fill('#fin-nota', '7');
  await cmPage.click('#modal-final-nota .btn-primary');   // sin elegir materia: no se guarda ni se cierra
  await expect(cmPage.locator('#modal-final-nota')).toHaveClass(/open/);
  expect((await final(cmPage, 'fl')).done).toBe(false);
  expect(await sub(cmPage, 'a3')).toMatchObject({ done: false });

  await cmPage.selectOption('#fin-nota-mat', 'a3');
  await cmPage.click('#modal-final-nota .btn-primary');
  await expect(cmPage.locator('#modal-final-nota')).not.toHaveClass(/open/);
  expect(await sub(cmPage, 'a3')).toEqual({ done: true, grade: 7 });
  expect(await final(cmPage, 'fl')).toMatchObject({ done: true, aprobo: true, subjectId: 'a3', materia: 'Gamma' });

  // «Sin cargar nota»: se cierra sin tocar la carrera.
  await armar(cmPage, { finales: [F('fl2', 'Otro texto libre', null, 6)] });
  await cmPage.evaluate(() => Finales.done('fl2'));
  await cmPage.click('#modal-final-nota .btn-ghost >> text=Sin cargar nota');
  expect((await final(cmPage, 'fl2')).done).toBe(true);
  expect(await sub(cmPage, 'a3')).toMatchObject({ done: false });
  expect(consoleErrors).toEqual([]);
});

// Rendido hoy (o marcado antes de la fecha): corregir otro dato no lo devuelve a pendiente; cambiarle la fecha, sí.
for (const d of [0, 5]) {
  test(`editar un final rendido con fecha ${d ? 'futura' : 'de hoy'} sin tocar la fecha lo deja rendido`, async ({ cmPage }) => {
    await armar(cmPage, { finales: [F('f1', 'Beta', 'a2', d, { done: true, doneEl: '2000-01-01', aprobo: true })] });
    const guardar = () => cmPage.evaluate(() => Finales.saveEdit('f1'));
    await cmPage.evaluate(() => { Finales.open(); Finales.edit('f1'); });
    await cmPage.selectOption('#fin-e-tipo', 'Final Oral');
    await guardar();
    expect(await final(cmPage, 'f1')).toMatchObject({ done: true, doneEl: '2000-01-01', aprobo: true, tipo: 'Final Oral' });
    await cmPage.evaluate(() => Finales.edit('f1'));
    await cmPage.fill('#fin-e-fecha', await cmPage.evaluate(() => __mas(9)));
    await guardar();
    expect(await final(cmPage, 'f1')).toMatchObject({ done: false, doneEl: null, tipo: 'Final Oral' });
  });
}

test('aprobado antes de la fecha: guardar la edición sin tocar la fecha conserva la programada y la fila del plan', async ({ cmPage }) => {
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Beta', subjectId: 'a2', n: 20 }] });
  await cmPage.evaluate(() => { const r = S.lawPlan[0]; Object.assign(r, { fechaTipo: 'exacta', fecha: __mas(20), hora: '10:00', durMin: 120, tipo: 'Final Escrito' }); renderLawPlan(); });
  const id = await cmPage.evaluate(() => Finales.activoDeFila('r1').id);
  await cmPage.evaluate(() => Correlativas.aprobarMateria('a2', 9));
  const antes = await cmPage.evaluate(() => JSON.stringify([S.sgc.finales, S.lawPlan]));
  expect(await final(cmPage, id)).toMatchObject({ done: true, fechaProg: await cmPage.evaluate(() => __mas(20)) });
  await cmPage.evaluate((i) => { Finales.open(); Finales.edit(i); Finales.saveEdit(i); }, id);
  expect(await cmPage.evaluate(() => JSON.stringify([S.sgc.finales, S.lawPlan]))).toBe(antes);
  await cmPage.evaluate(() => Correlativas.desaprobarMateria('a2'));
  expect(await final(cmPage, id)).toMatchObject({ done: false, fecha: await cmPage.evaluate(() => __mas(20)) });
});
