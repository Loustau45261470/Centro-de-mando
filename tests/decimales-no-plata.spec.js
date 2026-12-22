// Campos con decimales que NO son plata (incremento de ejercicio, horas de un hábito, cantidad de comida, nota de una materia, nota de un final):
// con el navegador en inglés un <input type="number"> descarta la coma («72,5» → vacío). Pasaron a texto con teclado decimal y un lector único
// (parseDecimal, app.js): coma o punto = decimal. Se prueba con locale en-US, que es el caso que fallaba.
'use strict';
const { test, expect } = require('./support/fixtures');

test.use({ locale: 'en-US' });

// Escribe como lo haría un navegador que descarta la coma de un <input type=number> en inglés: se asigna el texto y se avisa con input/change.
// En un campo de texto el valor queda tal cual; en uno numérico la coma lo vacía (así falla antes del arreglo).
const escribir = (loc, t) => loc.evaluate((el, x) => { el.focus(); el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, t);

test('parseDecimal: coma o punto es decimal, sin miles; basura = NaN', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => ['72,5', '72.5', ' 7 ', '.5', '-1,5', '1.250', '', 'abc', '1,2,3', '1.2.3', null].map((x) => parseDecimal(x)));
  expect(r).toEqual([72.5, 72.5, 7, 0.5, -1.5, 1.25, NaN, NaN, NaN, NaN, NaN]);
});

for (const [escrito, esperado] of [['2,5', 2.5], ['2.5', 2.5]]) {
  test(`incremento de ejercicio «${escrito}» se guarda ${esperado} (alta y edición)`, async ({ cmPage: page, consoleErrors }) => {
    await page.evaluate(() => { window.renderExercises = () => {}; S.exercises = []; document.getElementById('exName').value = 'Press de ejemplo'; openModal('modal-add-exercise'); });
    const inc = page.locator('#exIncrement');
    await expect(inc).toHaveAttribute('inputmode', 'decimal');
    await escribir(inc, escrito);
    await expect(inc).toHaveValue(escrito);                       // la coma no se pierde al escribir
    await page.evaluate(() => addExercise());
    expect(await page.evaluate(() => S.exercises.map((e) => e.increment))).toEqual([esperado]);

    const id = await page.evaluate(() => S.exercises[0].id);
    await page.evaluate((i) => openEditExercise(i), id);
    const ed = page.locator('#editExIncrement');
    await escribir(ed, escrito === '2,5' ? '1,5' : '1.5');
    await page.evaluate(() => saveEditExercise());
    expect(await page.evaluate(() => S.exercises[0].increment)).toBe(1.5);
    expect(consoleErrors).toEqual([]);
  });
}

for (const [escrito, esperado] of [['7,5', 7.5], ['7.5', 7.5]]) {
  test(`horas de un hábito de sueño «${escrito}» se guardan ${esperado}`, async ({ cmPage: page }) => {
    await page.click('.nav-btn[data-tab="salud"]');
    await page.evaluate(() => openAddHabitFor('salud'));
    const m = page.locator('#modal-habit');
    await m.locator('#habitName').fill('Dormir lo suficiente');
    await m.locator('#habitAutoOn').check();
    await m.locator('#habitAutoMetric').selectOption('hours_min');
    const hs = m.locator('#habitAutoHoras');
    await escribir(hs, escrito);
    await expect(hs).toHaveValue(escrito);
    await m.getByRole('button', { name: 'Guardar' }).click();
    const auto = await page.evaluate(() => S.habitTrackers.salud[S.habitTrackers.salud.length - 1].auto);
    expect(auto).toEqual({ type: 'sleep', metric: 'hours_min', horas: esperado });
  });
}

for (const [escrito, esperado] of [['1,5', 1.5], ['1.5', 1.5]]) {
  test(`cantidad de comida «${escrito}» se guarda ${esperado}`, async ({ cmPage: page }) => {
    await page.click('.nav-btn[data-tab="salud"]');
    await page.evaluate(() => { S.comidas = { alimentos: [], registro: {} }; renderDieta(); renderDietaResumen(); openDietaOverlay(); });
    await page.click('#dietaBody button:has-text("+ Alimento")');
    await page.fill('#comAlimNombre', 'Arroz de ejemplo');
    await page.click('#comAlimUnidad .com-chip[data-v="u"]');
    await page.click('#comAlimSana .com-chip[data-v="true"]');
    await page.click('#comAlimComidas .com-chip[data-v="almuerzo"]');
    await page.click('#modal-comida-alimento button:has-text("Guardar")');
    const cant = page.locator('#dietaBody .com-bloque[data-com="almuerzo"] .com-row', { hasText: 'Arroz de ejemplo' }).locator('.com-cant');
    await escribir(cant, escrito);
    const v = await page.evaluate(() => { const r = S.comidas.registro, d = Object.values(r)[0]; return d && d.almuerzo ? Object.values(d.almuerzo)[0].cant : null; });
    expect(v).toBe(esperado);
  });
}

test('nota de una materia en la carrera «7,5» y «8.5» se guardan 7.5 y 8.5', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [{ id: 's1', name: 'Materia A', done: false }, { id: 's2', name: 'Materia B', done: false }] }] };
    saveState(); renderLawProgress();
  });
  // el campo es de texto con teclado decimal; se escribe y se suelta como en la pantalla
  const nota = await page.evaluate(() => {
    const out = [];
    for (const [i, t] of [[0, '7,5'], [1, '8.5']]) {
      const el = document.querySelectorAll('.law-grade')[i]; el.value = t; el.dispatchEvent(new Event('change', { bubbles: true }));
      out.push(S.lawProgress.years[0].subjects[i].grade);
    }
    return out;
  });
  expect(nota).toEqual([7.5, 8.5]);
});

test('nota de un final «8,5» se guarda 8.5 en la carrera', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [{ id: 's1', name: 'Constitución de ejemplo', done: false }] }] };
    S.carrera = { regular: {}, pick: {} }; S.sgc = S.sgc || {};
    S.sgc.finales = [{ id: 'f1', materia: 'Constitución de ejemplo', subjectId: 's1', fecha: getActiveDate(), tipo: 'Final Escrito', done: false, doneEl: null }];
    saveState();
    Finales.done('f1');
  });
  const nota = page.locator('#fin-nota');
  await expect(nota).toHaveAttribute('inputmode', 'decimal');
  await escribir(nota, '8,5');
  await expect(nota).toHaveValue('8,5');
  await page.click('#modal-final-nota .btn-primary');
  expect(await page.evaluate(() => S.lawProgress.years[0].subjects[0].grade)).toBe(8.5);
});


test('objetivos: horas de sueño y veces por semana de un hábito aceptan coma', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const w = document.createElement('div'); document.body.appendChild(w);
    w.innerHTML = '<select id="tx-kind"><option value="sleep" selected>s</option></select><select id="tx-sl-metric"><option value="hours_min" selected>h</option></select>'
      + qobjSleepFieldsHTML('tx', 'hours_min', null);
    const horas = document.getElementById('tx-sl-horas'); horas.value = '7,5';
    const sueno = qobjReadLinkFromPicker('tx', 'salud');
    w.innerHTML = '<select id="agoalx-kind"><option value="habit" selected>h</option></select><select id="agoalx-habit"><option value="h1" selected>h</option></select>'
      + '<select id="agoalx-habit-modo"><option value="semana" selected>s</option></select><input id="agoalx-habit-target" value="3,5">';
    const hab = qobjReadLinkFromPicker('agoalx', 'salud');
    w.remove();
    return { sueno, tipoHoras: horas.type, hab };
  });
  expect(r.tipoHoras).toBe('text');
  expect(r.sueno).toMatchObject({ type: 'sleep', metric: 'hours_min', horas: 7.5 });
  expect(r.hab).toMatchObject({ type: 'habit', metric: 'semana', target: 3.5 });
});
