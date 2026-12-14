// Pre-mortem 14/12/2026 (H3): finishRtnSession no es idempotente. Si la sesión se reabre (por el motivo que sea:
// un merge de sync que la devuelve, un doble toque) y se finaliza de nuevo, la misma sesión queda dos veces en
// routineLog (ids distintos) y duplicada en exerciseHistory. El comportamiento correcto es una sola entrada.
'use strict';
const { test, expect } = require('./support/fixtures');

test('finalizar dos veces la misma sesión (reabierta) deja UNA entrada en routineLog y sin duplicados en exerciseHistory', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    initRoutines();
    const rtn = S.routines[0];
    rtn.exercises = rtn.exercises.slice(0, 2);
    S.routines = [rtn]; S.routineLog = {}; S.exerciseHistory = {}; S.activeRtnSession = null;
    rtn.exercises.forEach((e, i) => { if (!e.libId) e.libId = 'lib-test-' + i; });
    startRutinaSession(rtn.id);
    const sess = S.activeRtnSession;
    sess.exOrder.forEach(id => { sess.exSets[id] = [{ weight: 60, reps: 8, done: true }, { weight: 60, reps: 6, done: true }]; });
    renderRutinas();                                            // el DOM de la sesión refleja lo cargado (finish lo relee)
    const previa = JSON.parse(JSON.stringify(S.activeRtnSession));
    finishRtnSession();
    const trasPrimera = { log: (S.routineLog[rtn.id] || []).length, ses: S.activeRtnSession };
    S.activeRtnSession = JSON.parse(JSON.stringify(previa));    // la sesión vuelve a estar abierta (misma sesión: mismo startedAt)
    renderRutinas();
    finishRtnSession();
    const hist = {};
    Object.entries(S.exerciseHistory).forEach(([k, v]) => { hist[k] = v.length; });
    return { trasPrimera, log: (S.routineLog[rtn.id] || []).map(e => ({ id: e.id, date: e.date, sets: e.sets })), hist, ses: S.activeRtnSession };
  });
  expect(r.trasPrimera.log, 'la primera finalización guarda una entrada').toBe(1);
  expect(r.ses, 'la sesión queda cerrada').toBeNull();
  expect(r.log, 'la misma sesión finalizada dos veces es UNA sola entrada en routineLog').toHaveLength(1);
  expect(Object.values(r.hist), 'exerciseHistory no duplica la misma sesión').toEqual(Object.values(r.hist).map(() => 1));
  expect(Object.keys(r.hist).length, 'hay historial por ejercicio').toBeGreaterThan(0);
  expect(consoleErrors).toEqual([]);
});
