// T2 (auditoría 24/12/2026): la meta del mes y el objetivo trimestral nuevos tomaban «el mayor + 1» como id: las altas
// hechas en dos equipos sin sincronizar recibían el mismo número y al combinar quedaba una sola.
'use strict';
const { test, expect } = require('./support/fixtures');

const MES = '2026-12';
const POR_PANTALLA = (mensual, trimestral) => `
  openAddMonthlyGoal('vida', '${MES}'); document.getElementById('mgoal-input-text').value = '${mensual}'; saveNewMonthlyGoal();
  openAddQObj(S.quarterlyObjectives.activePeriod, null); document.getElementById('qobj-input-text').value = '${trimestral}'; saveNewQObj();`;
const POR_VOZ = (mensual, trimestral) => `
  JARVIS_BRAIN.execute('add_monthly_goal', { text: '${mensual}', section: 'vida', month: '${MES}' });
  JARVIS_BRAIN.execute('add_quarterly', { text: '${trimestral}' });`;

// Los dos equipos parten de la misma base sincronizada (con ids numéricos ya guardados); A sube y B combina al guardar.
async function dosEquipos(page, equipoA, equipoB) {
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
  return page.evaluate(async ({ equipoA, equipoB, MES }) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const guardar = window.saveState; window.saveState = () => {};
    const comun = clon(S);
    comun.monthlyGoals = { vida: { [MES]: [{ id: 1, text: 'Mensual vieja', done: false }] } };
    comun.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: true, note: null, objectives: [{ id: 1, text: 'Trimestral viejo', done: false, category: null }] }] };
    const armar = (pasos) => { S = clon(comun); (0, eval)(pasos); return clon(S); };
    const a = armar(equipoA), b = armar(equipoB);
    window.saveState = guardar;
    await _DOC().set({ state: JSON.stringify(a), _wid: 'otro-equipo', _savedAt: 2000, _dev: 'PC' });
    window.__cmLecturaVieja = null;
    _lastSyncedSavedAt = 1000; _lastSyncedState = clon(comun);
    S = clon(comun); _bajasRetomar(); S = b; _bajasAnotar();
    await _fbDoSave();
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    const textos = (s) => ({ mes: s.monthlyGoals.vida[MES].map((g) => g.text).sort(), trim: s.quarterlyObjectives.periods[0].objectives.map((o) => o.text).sort() });
    return { nube: textos(nube), local: textos(S) };
  }, { equipoA, equipoB, MES });
}

for (const [nombre, armarA, armarB] of [['pantalla', POR_PANTALLA, POR_PANTALLA], ['JARVIS', POR_VOZ, POR_VOZ], ['pantalla y JARVIS', POR_PANTALLA, POR_VOZ]]) {
  test(`altas en los dos equipos (${nombre}): quedan las dos`, async ({ cmPage, consoleErrors }) => {
    const r = await dosEquipos(cmPage, armarA('Ahorrar 200 mil', 'Rendir Civil'), armarB('Leer 3 libros', 'Correr 10k'));
    const esperado = { mes: ['Ahorrar 200 mil', 'Leer 3 libros', 'Mensual vieja'], trim: ['Correr 10k', 'Rendir Civil', 'Trimestral viejo'] };
    expect(r.nube).toEqual(esperado);
    expect(r.local).toEqual(esperado);
    expect(consoleErrors).toEqual([]);
  });
}

test('el objetivo nuevo se edita, se marca y se borra igual que los de siempre, y los ids viejos también', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate((pasos) => {
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: true, note: null, objectives: [{ id: 1, text: 'Viejo', done: false, category: null }] }] };
    (0, eval)(pasos);
    const objs = () => S.quarterlyObjectives.periods[0].objectives;
    const nuevo = objs().find((o) => o.text === 'Nuevo').id;
    // Los botones arman `openEditQObj('t4-2026',<id>)` sin comillas: se ejecuta igual que el onclick.
    for (const id of [1, nuevo]) {
      (0, eval)(`openEditQObj('t4-2026',${id})`);
      document.getElementById('qobj-edit-text').value = 'Editado ' + (id === 1 ? 'viejo' : 'nuevo'); saveEditQObj();
      (0, eval)(`toggleQObj('t4-2026',${id})`);
    }
    const despues = objs().map((o) => [o.text, o.done]);
    (0, eval)(`deleteQObj('t4-2026',${nuevo})`);
    return { numero: Number.isSafeInteger(nuevo), despues, quedan: objs().map((o) => o.id) };
  }, POR_PANTALLA('m', 'Nuevo'));
  expect(r).toEqual({ numero: true, despues: [['Editado viejo', true], ['Editado nuevo', true]], quedan: [1] });
  expect(consoleErrors).toEqual([]);
});
