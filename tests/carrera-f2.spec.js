// Lote F2 de la auditoría de la carrera: registrar y guardar con el menor tipeo posible. Una prueba por hallazgo
// (#8 promedio único, #9/#10 confirmar al desaprobar, #11 deshacer de JARVIS, #13/#25 elegir materia, #17 cursada vencida,
// #24 fecha del seguimiento, #27 borrados, #29 escape, #30 ensureCarrera, #16 plan por id). Materias y fechas inventadas.
'use strict';
const { test, expect } = require('./support/fixtures');

const MODAL = '#modal-confirmar';
const EN_PAGE = `
  window.__mas = (n) => { const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + n); return localStr(d); };
`;

// Carrera inventada: Alfa aprobada (8, 15/07), Beta aprobada sin nota, Gamma sin aprobar con un 2 suelto, Delta aprobada (6).
async function armar(page, extra) {
  await page.evaluate(EN_PAGE);
  await page.evaluate((extra) => {
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [
      { id: 'a1', name: 'Alfa', done: true, grade: 8, doneAt: '2026-07-15' },
      { id: 'a2', name: 'Beta', done: true, grade: '', doneAt: '2026-08-01' },
      { id: 'a3', name: 'Gamma', done: false, grade: 2 },
      { id: 'a4', name: 'Delta', done: true, grade: 6, doneAt: '2026-09-01' },
    ] }] };
    S.carrera = { regular: {}, pick: {} };
    S.dayPlan = {}; S.pomodoroHistory = []; S.lawPlan = []; S.cursada = [];
    S.sgc = S.sgc || {}; S.sgc.finales = [];
    if (extra) (0, eval)('(' + extra + ')')();
    saveState();
    renderLawProgress();
  }, extra || null);
}
const sub = (page, id) => page.evaluate((i) => { for (const y of S.lawProgress.years) { const s = y.subjects.find((x) => x.id === i); if (s) return { done: !!s.done, doneAt: s.doneAt ?? null, ant: s.doneAtAnterior ?? null }; } return null; }, id);
const casilla = (page, nombre) => page.evaluate((n) => {
  const row = [...document.querySelectorAll('#law-progress-wrap .law-subject-row')].find((r) => r.querySelector('.law-subject-name').textContent === n);
  row.querySelector('.law-check').click();
}, nombre);
const modalAbierto = (page) => expect(page.locator(MODAL)).toHaveClass(/open/);

test('#8 el promedio es uno solo: solo aprobadas con nota válida; una nota vacía no cuenta como 0', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  const r = await cmPage.evaluate(() => {
    const rango = CMReportes.repRango('mensual', '2026-12');
    const k = CMReportes.repKpiConocimiento({ lawProgress: S.lawProgress, finales: [], pomodoroHistory: [], studyDays: {} }, rango, null);
    return { gm: gmCareerAvg(), rep: k.promedioCarrera.valor, txt: document.querySelector('#law-progress-wrap .law-total-caption').textContent };
  });
  expect(r.gm).toBe(7);          // (8 + 6) / 2: Beta sin nota y Gamma sin aprobar no entran
  expect(r.rep).toBe(7);
  expect(r.txt).toContain('Promedio carrera: 7.00');
  expect(consoleErrors).toEqual([]);
});

test('#9 desaprobar desde la casilla pide confirmación; cancelar no cambia nada; al volver a aprobar se restaura la fecha de antes', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await casilla(cmPage, 'Alfa');
  await modalAbierto(cmPage);
  await cmPage.click(MODAL + ' .btn-ghost');
  expect(await sub(cmPage, 'a1')).toMatchObject({ done: true, doneAt: '2026-07-15' });

  await casilla(cmPage, 'Alfa');
  await modalAbierto(cmPage);
  await cmPage.click(MODAL + ' .btn-danger');
  expect(await sub(cmPage, 'a1')).toEqual({ done: false, doneAt: null, ant: '2026-07-15' });

  await casilla(cmPage, 'Alfa');      // aprobar es directo, sin confirmación
  expect(await sub(cmPage, 'a1')).toEqual({ done: true, doneAt: '2026-07-15', ant: null });
  await expect(cmPage.locator(MODAL)).not.toHaveClass(/open/);
  expect(consoleErrors).toEqual([]);
});

test('#9 lo mismo desde el Plan de carrera: el botón de aprobada pide confirmación y la fecha se restaura', async ({ cmPage, consoleErrors }) => {
  await cmPage.evaluate(() => {
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [{ id: 's1_1', name: 'Introducción a la filosofía', done: true, doneAt: '2026-07-15' }] }] };
    S.carrera = { regular: {}, pick: {} };
    S.sgc = S.sgc || {}; S.sgc.finales = [];
    saveState();
  });
  await cmPage.evaluate(() => Correlativas.open());
  await cmPage.locator('#cr-tab-materias').click();
  const btn = cmPage.locator("#corr-list button[onclick*=\"'5-100','aprobada'\"]");
  await btn.click();                                   // toggle a «No cursada»: pregunta
  await modalAbierto(cmPage);
  await cmPage.click(MODAL + ' .btn-ghost');
  expect(await sub(cmPage, 's1_1')).toMatchObject({ done: true, doneAt: '2026-07-15' });
  await btn.click();
  await cmPage.click(MODAL + ' .btn-danger');
  expect(await sub(cmPage, 's1_1')).toEqual({ done: false, doneAt: null, ant: '2026-07-15' });
  await btn.click();                                   // volver a aprobar: directo, con la fecha de antes
  expect(await sub(cmPage, 's1_1')).toEqual({ done: true, doneAt: '2026-07-15', ant: null });
  expect(consoleErrors).toEqual([]);
});

test('#10 en seminarios, cambiar de opción con la fila aprobada pide confirmación y cancelar deja todo igual', async ({ cmPage, consoleErrors }) => {
  await cmPage.evaluate(() => {
    S.lawProgress = { years: [{ id: 'y3', label: 'Tercer Año', subjects: [{ id: 's3_9', name: 'Seminario electivo I', done: true, doneAt: '2026-07-15' }] }] };
    S.carrera = { regular: {}, pick: { s3_9: '60-4970' } };
    S.sgc = S.sgc || {}; S.sgc.finales = [];
    saveState();
  });
  await cmPage.evaluate(() => Correlativas.setEstado('60-4960', 'regular'));
  await modalAbierto(cmPage);
  await cmPage.click(MODAL + ' .btn-ghost');
  const est = () => cmPage.evaluate(() => ({ done: S.lawProgress.years[0].subjects[0].done, pick: S.carrera.pick.s3_9, reg: { ...S.carrera.regular } }));
  expect(await est()).toEqual({ done: true, pick: '60-4970', reg: {} });

  await cmPage.evaluate(() => Correlativas.setEstado('60-4960', 'aprobada'));   // elegir la otra opción también pregunta
  await modalAbierto(cmPage);
  await cmPage.click(MODAL + ' .btn-ghost');
  expect(await est()).toEqual({ done: true, pick: '60-4970', reg: {} });

  await cmPage.evaluate(() => Correlativas.setEstado('60-4960', 'aprobada'));
  await modalAbierto(cmPage);
  await cmPage.click(MODAL + ' .btn-danger');
  expect(await est()).toMatchObject({ done: true, pick: '60-4960' });
  expect(consoleErrors).toEqual([]);
});

test('#11 el deshacer de JARVIS sobre una materia pasa por el camino normal: fecha limpia y final reabierto', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.lawProgress.years[0].subjects.push({ id: 'a5', name: 'Epsilon', done: false });
    S.sgc.finales = [{ id: 'f5', materia: 'Epsilon', subjectId: 'a5', fecha: __mas(5), tipo: 'Final Escrito', done: false, doneEl: null }];
    saveState();
  });
  await cmPage.evaluate(() => JARVIS_BRAIN.execute('toggle_law_subject', { search: 'Epsilon' }));
  const hoy = await cmPage.evaluate(() => getActiveDate());
  expect(await sub(cmPage, 'a5')).toMatchObject({ done: true, doneAt: hoy });
  expect(await cmPage.evaluate(() => S.sgc.finales[0].done)).toBe(true);

  const r = await cmPage.evaluate(() => JARVIS_BRAIN.execute('undo_last', {}));
  expect(r.ok).toBe(true);
  expect(await sub(cmPage, 'a5')).toMatchObject({ done: false, doneAt: null });
  expect(await cmPage.evaluate(() => ({ done: S.sgc.finales[0].done, aprobo: !!S.sgc.finales[0].aprobo }))).toEqual({ done: false, aprobo: false });
  expect(consoleErrors).toEqual([]);
});

test('#11 deshacer una desaprobación de JARVIS vuelve a aprobar con la fecha de antes', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => JARVIS_BRAIN.execute('toggle_law_subject', { search: 'Alfa' }));   // JARVIS desaprueba sin modal
  expect(await sub(cmPage, 'a1')).toMatchObject({ done: false, doneAt: null });
  await cmPage.evaluate(() => JARVIS_BRAIN.execute('undo_last', {}));
  expect(await sub(cmPage, 'a1')).toMatchObject({ done: true, doneAt: '2026-07-15' });
  expect(consoleErrors).toEqual([]);
});

test('#13 Cursada: la materia se elige de la lista y se guarda su id; sin elegir no se agrega', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => Cursada.open());
  await expect(cmPage.locator('select#curs-materia')).toBeVisible();
  await cmPage.click('#ov-cursada-form .btn');
  expect(await cmPage.evaluate(() => S.cursada.length)).toBe(0);
  await cmPage.selectOption('#curs-materia', 'a3');
  await cmPage.fill('#curs-titulo', 'Clase uno');
  await cmPage.click('#ov-cursada-form .btn');
  expect(await cmPage.evaluate(() => S.cursada.map((c) => ({ m: c.materia, sid: c.subjectId, t: c.titulo })))).toEqual([{ m: 'Gamma', sid: 'a3', t: 'Clase uno' }]);
  expect(consoleErrors).toEqual([]);
});

test('#13 Cursada: datos viejos con texto libre no se pierden; el nombre exacto se enlaza solo y el resto pide «Elegir materia»', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.cursada = [
      { id: 'c1', tipo: 'clase', materia: ' gamma ', titulo: 'T1', fecha: __mas(2), hora: '', repeat: 'none', done: false },
      { id: 'c2', tipo: 'tp', materia: 'Materia rara', titulo: 'T2', fecha: __mas(3), hora: '', repeat: 'none', done: false },
    ];
    saveState(); Cursada.open();
  });
  const filas = cmPage.locator('#ov-cursada-list .curs-row');
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0)).not.toContainText('Elegir materia');
  await expect(filas.nth(0)).toContainText('Gamma');
  await expect(filas.nth(1)).toContainText('Materia rara');
  await expect(filas.nth(1)).toContainText('Elegir materia');
  await filas.nth(1).locator('text=Elegir materia').click();
  await expect(cmPage.locator('#modal-elegir-materia')).toHaveClass(/open/);
  await cmPage.selectOption('#fin-pick-sel', 'a3');
  await cmPage.click('#fin-pick-ok');
  expect(await cmPage.evaluate(() => S.cursada.map((c) => [c.id, c.materia, c.subjectId || null]))).toEqual([['c1', ' gamma ', null], ['c2', 'Gamma', 'a3']]);
  await expect(cmPage.locator('#ov-cursada-list')).not.toContainText('Elegir materia');
  expect(consoleErrors).toEqual([]);
});

test('#13 Cursada: editar un ítem viejo sin materia reconocida se puede guardar sin elegir (se conserva el texto)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.cursada = [{ id: 'c2', tipo: 'tp', materia: 'Materia rara', titulo: 'T2', fecha: __mas(3), hora: '', repeat: 'none', done: false }];
    saveState(); Cursada.open(); Cursada.edit('c2');
  });
  await expect(cmPage.locator('select#curs-e-materia')).toBeVisible();
  await cmPage.fill('#curs-e-titulo', 'T2 nuevo');
  await cmPage.click('#ov-cursada-list .btn:has-text("Guardar")');
  expect(await cmPage.evaluate(() => S.cursada[0])).toMatchObject({ materia: 'Materia rara', titulo: 'T2 nuevo' });
  expect(consoleErrors).toEqual([]);
});

test('#17 una clase semanal vencida hace semanas salta a la primera fecha de hoy en adelante', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  const r = await cmPage.evaluate(() => {
    S.cursada = [{ id: 'c1', tipo: 'clase', materia: 'Gamma', subjectId: 'a3', titulo: '', fecha: __mas(-17), hora: '', repeat: 'weekly', hechas: 0, done: false }];
    saveState();
    Cursada.done('c1');
    const c = S.cursada[0];
    return { fecha: c.fecha, hechas: c.hechas, hoy: getActiveDate(), esperada: __mas(4) };
  });
  expect(r.fecha).toBe(r.esperada);   // -17 + 7*3 = +4
  expect(r.hechas).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('#24 el seguimiento usa un campo de fecha; las fechas viejas DD/MM/AA se leen bien y «1/8/2026» no es el año 4026', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.lawMilestones = [
      { id: 'm1', date: '01/08/26', label: 'Ago 26', real: null, expected: 5 },
      { id: 'm2', date: '1/8/2026', label: 'Ago 26 b', real: null, expected: 6 },
    ];
    saveState(); renderLawMilestones();
  });
  expect(await cmPage.evaluate(() => _parseMilestoneDate('1/8/2026').getFullYear())).toBe(2026);
  expect(await cmPage.evaluate(() => _parseMilestoneDate('01/08/26').getFullYear())).toBe(2026);
  await cmPage.evaluate(() => openEditMilestone('m1'));
  await expect(cmPage.locator('#lmDate')).toHaveAttribute('type', 'date');
  await expect(cmPage.locator('#lmDate')).toHaveValue('2026-08-01');
  await cmPage.fill('#lmDate', '2026-09-15');
  await cmPage.click('#modal-law-milestone .btn-primary');
  expect(await cmPage.evaluate(() => S.lawMilestones.map((m) => m.date))).toEqual(['15/09/26', '1/8/2026']);   // el dato viejo de m2 queda como estaba
  await cmPage.evaluate(() => openEditMilestone('m2'));
  await expect(cmPage.locator('#lmDate')).toHaveValue('2026-08-01');
  expect(consoleErrors).toEqual([]);
});

test('#25 Notas de estudio: la materia se elige de la carrera (id) y no acepta vacío; las carpetas viejas se conservan', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.estudioMaterias = [{ id: 'e1', nombre: 'gamma', anio: '2026' }, { id: 'e2', nombre: 'Cosa suelta', anio: '2025' }];
    S.estudioPaginas = []; saveState();
    notasOpen(); estudioOpenHome();
  });
  const cards = cmPage.locator('#notas-body .es-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: 'Cosa suelta' })).toContainText('Sin enlazar');
  await expect(cards.filter({ hasText: 'gamma' })).not.toContainText('Sin enlazar');

  await cmPage.evaluate(() => estudioNewMateria());
  await expect(cmPage.locator('select#es-f-first')).toBeVisible();
  await cmPage.click('#notas-body .nt-form .nt-add');          // sin elegir: rechaza
  expect(await cmPage.evaluate(() => S.estudioMaterias.length)).toBe(2);
  await cmPage.selectOption('#es-f-first', 'a1');
  await cmPage.click('#notas-body .nt-form .nt-add');
  expect(await cmPage.evaluate(() => S.estudioMaterias[2])).toMatchObject({ nombre: 'Alfa', subjectId: 'a1' });

  await cmPage.evaluate(() => estudioOpenMateria('e2'));     // la carpeta vieja: desde su vista se enlaza con un toque
  await cmPage.locator('#notas-body .law-aviso button').click();
  await expect(cmPage.locator('#modal-elegir-materia')).toHaveClass(/open/);
  await cmPage.selectOption('#fin-pick-sel', 'a4');             // también se puede elegir una ya aprobada
  await cmPage.click('#fin-pick-ok');
  expect(await cmPage.evaluate(() => S.estudioMaterias.map((m) => [m.nombre, m.subjectId || null]))).toEqual([['gamma', null], ['Delta', 'a4'], ['Alfa', 'a1']]);
  expect(consoleErrors).toEqual([]);
});

test('#27 borrar un ítem de Cursada, un punto del seguimiento o una fila del plan pide confirmación', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.cursada = [{ id: 'c1', tipo: 'clase', materia: 'Gamma', subjectId: 'a3', titulo: 'X', fecha: __mas(2), hora: '', repeat: 'none', done: false }];
    S.lawMilestones = [{ id: 'm1', date: '01/08/26', label: 'Ago 26', real: null, expected: 5 }];
    S.lawPlan = [{ id: 'r1', subject: 'Gamma', subjectId: 'a3', target: 'Sin fecha' }];
    saveState();
  });
  const casos = [
    ['Cursada.del("c1")', () => S.cursada.length],
    ['deleteMilestone("m1")', () => S.lawMilestones.length],
    ['deleteLawPlan("r1")', () => S.lawPlan.length],
  ];
  for (const [llamada, cuenta] of casos) {
    const n = () => cmPage.evaluate(`(${cuenta.toString()})()`);
    await cmPage.evaluate(llamada);
    await modalAbierto(cmPage);
    await cmPage.click(MODAL + ' .btn-ghost');
    expect(await n(), 'cancelar conserva: ' + llamada).toBe(1);
    await cmPage.evaluate(llamada);
    await modalAbierto(cmPage);
    await cmPage.click(MODAL + ' .btn-danger');
    expect(await n(), 'confirmar borra: ' + llamada).toBe(0);
  }
  expect(consoleErrors).toEqual([]);
});

test('#29 los nombres de materias con HTML se escapan en Progreso', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => {
    S.lawProgress.years[0].subjects[0].name = '<img id="xss1" src="x"> Alfa';
    S.lawProgress.years[0].label = 'Año <b id="xss2">1</b>';
    saveState(); renderLawProgress();
  });
  expect(await cmPage.evaluate(() => !!document.getElementById('xss1') || !!document.getElementById('xss2'))).toBe(false);
  await expect(cmPage.locator('#law-progress-wrap')).toContainText('<img id="xss1" src="x"> Alfa');
  expect(consoleErrors).toEqual([]);
});

test('#30 ensureCarrera no duplica s4_10 aunque la fila tenga otro nombre', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    S.lawProgress = { years: [{ id: 'y4', label: 'Cuarto Año', subjects: [{ id: 's4_10', name: 'Procesal penal 1 (otro nombre)', done: false }] }] };
    Correlativas.ensureCarrera();
    return S.lawProgress.years[0].subjects.filter((s) => s.id === 's4_10').length + '/' + S.lawProgress.years[0].subjects.length;
  });
  expect(r).toBe('1/1');
  expect(consoleErrors).toEqual([]);
});

test('#16 el Plan de materias se enlaza por id: una fila con otro texto igual aparece en «Próximos exámenes» de su materia', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  const r = await cmPage.evaluate(() => {
    S.lawPlan = [{ id: 'r1', subject: 'Gamma (escrito distinto)', subjectId: 'a3', target: _lawTargetDeISO(__mas(10)) }];
    const mats = Correlativas.materiasDelPlan(true);
    const g = Correlativas.agruparPorFecha(mats, false);
    return g.proximos.map((p) => p.m.id);
  });
  expect(r).toEqual(['a3']);
  expect(consoleErrors).toEqual([]);
});
