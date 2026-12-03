// Vínculo materia ↔ final: en el Plan de materias la materia se ELIGE de la carrera (sin texto libre) y la fila guarda
// subjectId; cambiar la materia de una fila vinculada cambia el final; los datos viejos sin materia de la carrera
// muestran un aviso + "Elegir materia" (sugerencia preseleccionada, el usuario confirma) y al enlazar cuentan las
// sesiones del Pomodoro que ya tenían ese subjectId. Materias, fechas y sesiones de ejemplo (relativas a hoy).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');

const SHOTS = process.env.FIN_SHOTS || '';

async function llenarFecha(page, texto) {
  const c = await page.evaluate((t) => _lawTargetParse(t, getActiveDate()), texto);
  await page.selectOption('#lawPlanFechaTipo', c.fechaTipo);
  if (c.fechaTipo === 'exacta') await page.fill('#lawPlanFecha', c.fecha);
}

// Carrera inventada: c1 «Teoría general de contratos», c2 «Derecho ambiental y de los recursos naturales», c3, c4 aprobada.
async function armar(page, { filas = [], finales = [], sesiones = [] } = {}) {
  await page.evaluate(({ filas, finales, sesiones }) => {
    const mas = (n) => { const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + n); return localStr(d); };
    window.__mas = mas;
    S.lawProgress = { years: [
      { id: 'y1', label: 'Primer Año', subjects: [
        { id: 'c1', name: 'Teoría general de contratos', done: false },
        { id: 'c2', name: 'Derecho ambiental y de los recursos naturales', done: false },
        { id: 'c3', name: 'Derecho civil', done: false },
        { id: 'c4', name: 'Materia aprobada', done: true, grade: 8 },
      ] },
    ] };
    S.carrera = { regular: {}, pick: {} };
    const reemplazar = (v) => JSON.parse(JSON.stringify(v), (k, x) => (typeof x === 'string' ? x.replace(/\{\{(-?\d+)\}\}/g, (_, n) => mas(+n)) : x));
    S.lawPlan = reemplazar(filas).map((r) => (r.__fecha !== undefined ? Object.assign(r, { target: _lawTargetDeISO(mas(r.__fecha)) }) : r));
    S.lawPlan.forEach((r) => delete r.__fecha);
    S.sgc = S.sgc || {};
    S.sgc.finales = reemplazar(finales).map((f) => (f.__fecha !== undefined ? Object.assign(f, { fecha: mas(f.__fecha) }) : f));
    S.sgc.finales.forEach((f) => delete f.__fecha);
    S.dayPlan = {};
    S.pomodoroHistory = reemplazar(sesiones).map((e) => Object.assign(e, { date: mas(e.__dia) }));
    S.pomodoroHistory.forEach((e) => delete e.__dia);
    saveState();
    renderLawPlan();
    Finales.renderPrincipal();
  }, { filas, finales, sesiones });
}

const finalDe = (page, id) => page.evaluate((i) => S.sgc.finales.find((f) => f.id === i) || null, id);
const filaDe = (page, id) => page.evaluate((i) => S.lawPlan.find((r) => r.id === i) || null, id);
const tabla = (page) => page.locator('#law-plan-wrap');
const prep = (page) => page.locator('#ov-prep-finales');
const abrirPlan = (page) => page.evaluate(() => Finales.open('plan'));

// Las dos filas reales del caso, con datos inventados.
const FILAS_VIEJAS = [
  { id: 'r1', subject: 'Teoría general de los contratos', __fecha: 20 },
  { id: 'r2', subject: 'Derecho ambiental', __fecha: 25 },
];
const FINALES_VIEJOS = [
  { id: 'f1', materia: 'Contratos en general', subjectId: null, __fecha: 20, tipo: 'Final Escrito', done: false, doneEl: null, lawPlanId: 'r1',
    plan: { horasSemana: 6, dias: [2, 4], hora: '18:00', creado: '{{-5}}', totalHoras: 20 } },
  { id: 'f2', materia: 'Derecho ambiental', subjectId: null, __fecha: 25, tipo: 'Final Oral', done: false, doneEl: null, lawPlanId: 'r2',
    plan: { horasSemana: 4, dias: [1, 3], hora: '18:00', creado: '{{-5}}', totalHoras: 12 } },
];
// c1: 60 min hace 4 días + 30 min HOY (cuentan); 120 min hace 9 días (antes de que arrancara el plan: no cuenta). c2: 45 min hace 2 días.
const SESIONES = [
  { __dia: -4, minutes: 60, subjectId: 'c1', materia: 'Teoría general de contratos', full: true },
  { __dia: 0, minutes: 30, subjectId: 'c1', materia: 'Teoría general de contratos', full: true },
  { __dia: -9, minutes: 120, subjectId: 'c1', materia: 'Teoría general de contratos', full: true },
  { __dia: -2, minutes: 45, subjectId: 'c2', materia: 'Derecho ambiental y de los recursos naturales', full: true },
];

test('+ Materia: la materia se elige de la carrera (sin texto libre, sin aprobadas) y la fila guarda subjectId y el nombre de la carrera', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await abrirPlan(cmPage);
  await cmPage.getByRole('button', { name: '+ Materia' }).click();
  const sel = cmPage.locator('#lawPlanSubject');
  expect(await sel.evaluate((e) => e.tagName)).toBe('SELECT');
  await expect(cmPage.locator('input#lawPlanSubject')).toHaveCount(0);
  const valores = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value));
  expect(valores).toEqual(['', 'c1', 'c2', 'c3']);   // c4 aprobada: fuera; sin "Otra"
  // Sin elegir no guarda.
  await llenarFecha(cmPage, await cmPage.evaluate(() => _lawTargetDeISO(__mas(20))));
  await cmPage.click('#modal-law-plan .btn-primary');
  expect(await cmPage.evaluate(() => S.lawPlan.length)).toBe(0);
  await sel.selectOption('c1');
  await cmPage.click('#modal-law-plan .btn-primary');
  const fila = await cmPage.evaluate(() => S.lawPlan[0]);
  expect(fila).toMatchObject({ subject: 'Teoría general de contratos', subjectId: 'c1' });
  await expect(tabla(cmPage)).toContainText('Teoría general de contratos');
  await expect(tabla(cmPage).locator('.law-aviso')).toHaveCount(0);
  // Su final nace ya enlazado.
  const f = await cmPage.evaluate(() => S.sgc.finales.find((x) => x.lawPlanId === S.lawPlan[0].id));
  expect(f).toMatchObject({ materia: 'Teoría general de contratos', subjectId: 'c1' });
  expect(consoleErrors).toEqual([]);
});

test('cambiar la materia de una fila vinculada cambia materia y subjectId del final y conserva su plan, fecha y bloques', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, {
    filas: [{ id: 'r1', subject: 'Derecho civil', subjectId: 'c3', __fecha: 20 }],
    finales: [{ id: 'f1', materia: 'Derecho civil', subjectId: 'c3', __fecha: 20, tipo: 'Final Escrito', done: false, doneEl: null, lawPlanId: 'r1',
      plan: { horasSemana: 6, dias: [2, 4], hora: '18:00', creado: '{{-5}}', totalHoras: 20 } }],
  });
  const antes = await finalDe(cmPage, 'f1');
  await cmPage.evaluate(() => { getDayPlan(__mas(3)).tasks.push({ id: 'b1', text: 'Estudiar Derecho civil', area: 'conocimiento', priority: 2, time: '18:00', duration: 60, done: false, studyPlan: 'f1' }); saveState(); });
  await abrirPlan(cmPage);
  await cmPage.evaluate(() => openEditLawPlan('r1'));
  await expect(cmPage.locator('#lawPlanSubject')).toHaveValue('c3');
  await cmPage.locator('#lawPlanSubject').selectOption('c1');
  await cmPage.click('#modal-law-plan .btn-primary');
  expect(await filaDe(cmPage, 'r1')).toMatchObject({ subject: 'Teoría general de contratos', subjectId: 'c1' });
  const f = await finalDe(cmPage, 'f1');
  expect(f).toMatchObject({ id: 'f1', materia: 'Teoría general de contratos', subjectId: 'c1', fecha: antes.fecha, tipo: antes.tipo });
  expect(f.plan).toEqual(antes.plan);
  expect(await cmPage.evaluate(() => Finales.subjectIdDe(S.sgc.finales[0]))).toBe('c1');
  expect(await cmPage.evaluate(() => Finales.bloquesDe(S.sgc.finales[0]).map((b) => b.task.text))).toEqual(['Estudiar Teoría general de contratos']);
  expect(consoleErrors).toEqual([]);
});

test('cambiar la materia también se propaga si la fila no tiene fecha completa', async ({ cmPage }) => {
  await armar(cmPage, {
    filas: [{ id: 'r1', subject: 'Derecho civil', subjectId: 'c3', target: 'Online 2027' }],
    finales: [{ id: 'f1', materia: 'Derecho civil', subjectId: 'c3', __fecha: 20, tipo: 'Final Escrito', done: false, doneEl: null, lawPlanId: 'r1' }],
  });
  await abrirPlan(cmPage);
  await cmPage.evaluate(() => openEditLawPlan('r1'));
  await cmPage.locator('#lawPlanSubject').selectOption('c2');
  await cmPage.click('#modal-law-plan .btn-primary');
  expect(await finalDe(cmPage, 'f1')).toMatchObject({ materia: 'Derecho ambiental y de los recursos naturales', subjectId: 'c2' });
});

test('subjectIdDe: primero la materia de la fila vinculada, después f.subjectId, después el nombre exacto', async ({ cmPage }) => {
  await armar(cmPage, { filas: [{ id: 'r1', subject: 'Teoría general de contratos', subjectId: 'c1', __fecha: 20 }] });
  const r = await cmPage.evaluate(() => ({
    fila: Finales.subjectIdDe({ materia: 'Otra cosa', subjectId: 'c3', lawPlanId: 'r1' }),
    propio: Finales.subjectIdDe({ materia: 'Otra cosa', subjectId: 'c3' }),
    filaInexistente: Finales.subjectIdDe({ materia: 'Otra cosa', subjectId: 'c3', lawPlanId: 'nope' }),
    nombre: Finales.subjectIdDe({ materia: 'derecho CIVIL' }),
    ninguno: Finales.subjectIdDe({ materia: 'Contratos en general' }),
  }));
  expect(r).toEqual({ fila: 'c1', propio: 'c3', filaInexistente: 'c3', nombre: 'c3', ninguno: null });
});

test('caso «Teoría general de los contratos» / «Contratos en general»: aviso, sugerencia preseleccionada, nada se enlaza solo, y al confirmar cuentan las sesiones existentes', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { filas: FILAS_VIEJAS, finales: FINALES_VIEJOS, sesiones: SESIONES });
  const sesionesAntes = await cmPage.evaluate(() => JSON.stringify(S.pomodoroHistory));
  // Sin materia reconocida: el plan avisa (y ya no manda al Pomodoro) y no cuenta horas.
  await expect(prep(cmPage).locator('.fin-item', { hasText: 'Contratos en general' })).toContainText('Este final no está enlazado a una materia de tu carrera');
  await expect(prep(cmPage)).not.toContainText('Registrá el estudio con el Pomodoro eligiendo la materia');
  expect((await cmPage.evaluate(() => Finales.progreso(S.sgc.finales[0]))).est).toBe(0);

  await prep(cmPage).locator('.fin-item', { hasText: 'Contratos en general' }).getByRole('button', { name: 'Elegir materia' }).evaluate((b) => b.click());
  await expect(cmPage.locator('#modal-elegir-materia')).toHaveClass(/open/);
  await expect(cmPage.locator('#fin-pick-sel')).toHaveValue('c1');                       // sugerencia preseleccionada
  await expect(cmPage.locator('#modal-elegir-materia .fin-pick-sug')).toContainText('Teoría general de contratos');
  // Abrirlo no enlaza nada.
  expect(await finalDe(cmPage, 'f1')).toMatchObject({ materia: 'Contratos en general', subjectId: null });
  expect(await filaDe(cmPage, 'r1')).toMatchObject({ subject: 'Teoría general de los contratos' });
  expect((await filaDe(cmPage, 'r1')).subjectId).toBeUndefined();
  // Cancelar tampoco.
  await cmPage.locator('#modal-elegir-materia .btn-ghost').click();
  await expect(cmPage.locator('#modal-elegir-materia')).not.toHaveClass(/open/);
  expect((await finalDe(cmPage, 'f1')).subjectId).toBeNull();

  // Confirmar enlaza fila + final.
  await prep(cmPage).locator('.fin-item', { hasText: 'Contratos en general' }).getByRole('button', { name: 'Elegir materia' }).evaluate((b) => b.click());
  await cmPage.locator('#fin-pick-ok').click();
  expect(await finalDe(cmPage, 'f1')).toMatchObject({ materia: 'Teoría general de contratos', subjectId: 'c1', lawPlanId: 'r1', fecha: (await finalDe(cmPage, 'f1')).fecha });
  expect(await filaDe(cmPage, 'r1')).toMatchObject({ subject: 'Teoría general de contratos', subjectId: 'c1' });
  // El progreso cuenta lo que ya estaba en el Pomodoro desde que arrancó el plan (60 + 30 de hoy = 1,5 h; los 120 min anteriores no).
  expect((await cmPage.evaluate(() => Finales.progreso(S.sgc.finales[0]))).est).toBeCloseTo(1.5, 5);
  await expect(prep(cmPage).locator('.fin-item', { hasText: 'Teoría general de contratos' })).not.toContainText('no está enlazado');
  // Ninguna sesión cambió.
  expect(await cmPage.evaluate(() => JSON.stringify(S.pomodoroHistory))).toBe(sesionesAntes);
  // El otro final sigue sin enlazar (no se arregló solo).
  expect((await finalDe(cmPage, 'f2')).subjectId).toBeNull();
  expect(consoleErrors).toEqual([]);
});

test('caso «Derecho ambiental» → «Derecho ambiental y de los recursos naturales» desde el aviso de la fila del Plan de materias', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { filas: FILAS_VIEJAS, finales: FINALES_VIEJOS, sesiones: SESIONES });
  await abrirPlan(cmPage);
  const fila = tabla(cmPage).locator('tr', { hasText: 'Derecho ambiental' }).first();
  await expect(fila.locator('.law-aviso')).toContainText('No está enlazada a una materia de tu carrera');
  await fila.getByRole('button', { name: 'Elegir materia' }).click();
  await expect(cmPage.locator('#modal-elegir-materia')).toHaveClass(/open/);
  await expect(cmPage.locator('#fin-pick-sel')).toHaveValue('c2');
  expect((await finalDe(cmPage, 'f2')).subjectId).toBeNull();   // todavía nada
  await cmPage.locator('#fin-pick-ok').click();
  expect(await filaDe(cmPage, 'r2')).toMatchObject({ subject: 'Derecho ambiental y de los recursos naturales', subjectId: 'c2' });
  expect(await finalDe(cmPage, 'f2')).toMatchObject({ materia: 'Derecho ambiental y de los recursos naturales', subjectId: 'c2' });
  expect((await cmPage.evaluate(() => Finales.progreso(S.sgc.finales[1]))).est).toBeCloseTo(0.75, 5);
  await expect(tabla(cmPage).locator('tr', { hasText: 'Derecho ambiental y de los recursos naturales' }).locator('.law-aviso')).toHaveCount(0);
  // La otra fila todavía avisa.
  await expect(tabla(cmPage).locator('tr', { hasText: 'Teoría general de los contratos' }).locator('.law-aviso')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('sin parecido no hay sugerencia (queda "Elegí la materia…") y no se puede enlazar sin elegir; se puede elegir cualquiera', async ({ cmPage }) => {
  await armar(cmPage, {
    filas: [{ id: 'r1', subject: 'Taller de oratoria', __fecha: 20 }],
    finales: [{ id: 'f1', materia: 'Taller de oratoria', subjectId: null, __fecha: 20, tipo: 'Final Escrito', done: false, doneEl: null, lawPlanId: 'r1' }],
  });
  await cmPage.evaluate(() => Finales.elegirMateria('f1'));
  await expect(cmPage.locator('#fin-pick-sel')).toHaveValue('');
  await expect(cmPage.locator('#modal-elegir-materia .fin-pick-sug')).toHaveCount(0);
  await cmPage.locator('#fin-pick-ok').click();
  await expect(cmPage.locator('#modal-elegir-materia')).toHaveClass(/open/);   // sigue abierto: falta elegir
  expect((await finalDe(cmPage, 'f1')).subjectId).toBeNull();
  await cmPage.locator('#fin-pick-sel').selectOption('c3');
  await cmPage.locator('#fin-pick-ok').click();
  expect(await finalDe(cmPage, 'f1')).toMatchObject({ materia: 'Derecho civil', subjectId: 'c3' });
});

test('fila vieja sin materia de la carrera: el modal muestra aviso, y guardar sin elegir conserva su texto; filas de materias aprobadas se ven como antes', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { filas: [
    { id: 'r1', subject: 'Taller de oratoria', target: 'Online 2027' },
    { id: 'r2', subject: 'Materia aprobada', subjectId: 'c4', target: 'Online 2027' },
  ] });
  await abrirPlan(cmPage);
  await expect(tabla(cmPage).locator('tr', { hasText: 'Taller de oratoria' }).locator('.law-aviso')).toHaveCount(1);
  await expect(tabla(cmPage).locator('tr', { hasText: 'Materia aprobada' }).locator('.law-aviso')).toHaveCount(0);
  // Fila vieja: selector vacío + aviso; guardar sin elegir no pierde el texto.
  await cmPage.evaluate(() => openEditLawPlan('r1'));
  await expect(cmPage.locator('#lawPlanSubject')).toHaveValue('');
  await expect(cmPage.locator('#lawPlanSubjAviso')).toContainText('Taller de oratoria');
  await cmPage.click('#modal-law-plan .btn-primary');
  expect(await filaDe(cmPage, 'r1')).toMatchObject({ subject: 'Taller de oratoria' });
  // Materia aprobada: sigue en su selector.
  await cmPage.evaluate(() => openEditLawPlan('r2'));
  await expect(cmPage.locator('#lawPlanSubject')).toHaveValue('c4');
  await expect(cmPage.locator('#lawPlanSubjAviso')).toBeHidden();
  await cmPage.click('#modal-law-plan .btn-primary');
  expect(await filaDe(cmPage, 'r2')).toMatchObject({ subject: 'Materia aprobada', subjectId: 'c4' });
  expect(consoleErrors).toEqual([]);
});

for (const [ancho, alto] of [[390, 844], [1280, 800]]) {
  test(`${ancho}px: selector de la fila y aviso «Elegir materia» sin scroll horizontal`, async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: ancho, height: alto });
    await armar(cmPage, { filas: FILAS_VIEJAS, finales: FINALES_VIEJOS, sesiones: SESIONES });
    const sinScroll = () => cmPage.evaluate(() => {
      const ov = document.querySelector('#ov-finales');
      const mod = document.querySelector('.modal-overlay.open .modal');
      return { doc: document.documentElement.scrollWidth <= window.innerWidth + 1, ov: !ov || ov.scrollWidth <= ov.clientWidth + 1, modal: !mod || mod.scrollWidth <= mod.clientWidth + 1 };
    });
    await abrirPlan(cmPage);
    await expect(tabla(cmPage).locator('.law-aviso').first()).toBeVisible();
    expect(await sinScroll()).toEqual({ doc: true, ov: true, modal: true });
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await cmPage.screenshot({ path: `${SHOTS}/${ancho}-aviso-fila.png` }); }

    await tabla(cmPage).locator('tr', { hasText: 'Derecho ambiental' }).first().getByRole('button', { name: 'Elegir materia' }).click();
    await expect(cmPage.locator('#modal-elegir-materia')).toHaveClass(/open/);
    expect(await sinScroll()).toEqual({ doc: true, ov: true, modal: true });
    if (SHOTS) await cmPage.screenshot({ path: `${SHOTS}/${ancho}-elegir-materia.png` });
    await cmPage.locator('#modal-elegir-materia .btn-ghost').click();

    await cmPage.evaluate(() => openEditLawPlan('r1'));
    await expect(cmPage.locator('#modal-law-plan')).toHaveClass(/open/);
    expect(await sinScroll()).toEqual({ doc: true, ov: true, modal: true });
    if (SHOTS) await cmPage.screenshot({ path: `${SHOTS}/${ancho}-selector-modal.png` });
    await cmPage.locator('#lawPlanSubject').selectOption('c1');
    if (SHOTS) await cmPage.screenshot({ path: `${SHOTS}/${ancho}-selector-modal-elegida.png` });
  });
}
