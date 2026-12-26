// T52: «Reacomodar» en los dos equipos sin verse no duplica los bloques del planner al combinar. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

// Final a 8 días con su plan armado por el camino real (planGuardar). T.equipo(base, fn) = lo que queda en un equipo que parte de `base`.
const preparar = (page) => page.evaluate(() => {
  const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + 8);
  S.sgc = S.sgc || {}; S.sgc.finales = [{ id: 'f1', materia: 'Materia inventada', fecha: localStr(d), tipo: 'Final Oral', done: false, doneEl: null }];
  S.pomodoroHistory = []; S.dayPlan = {};
  Finales.planAbrir('f1');
  document.getElementById('plan-horas').value = '7';
  document.querySelectorAll('#modal-plan-estudio .fin-plan-dias input').forEach((i) => { i.checked = true; });
  document.getElementById('plan-hora').value = '23:59';   // hoy queda o no según la hora: igual en los dos equipos
  Finales.planGuardar();
  const clon = (o) => JSON.parse(JSON.stringify(o));
  window.T = {
    base: clon(S),
    equipo: (fn) => { S = clon(T.base); fn(); return clon(S); },
    combinar: (a, b) => { S = clon(_mergeStates(clon(T.base), clon(a), clon(b))); },
    bloques: (st) => Object.keys(st.dayPlan || {}).sort().flatMap((f) => st.dayPlan[f].tasks.filter((t) => t.studyPlan === 'f1').map((t) => Object.assign({ fecha: f }, t))),
  };
});

test('T52 los dos equipos reacomodan: queda un bloque por día', async ({ cmPage }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    const a = T.equipo(() => Finales.reacomodar('f1', true));
    const b = T.equipo(() => Finales.reacomodar('f1', true));
    const fechas = (st) => T.bloques(st).map((t) => t.fecha);
    T.combinar(a, b); const ab = fechas(S);
    T.combinar(b, a); const ba = fechas(S);
    return { antes: fechas(T.base), a: fechas(a), ab, ba };
  });
  expect(r.a.length).toBeGreaterThan(3);
  expect(r.ab).toEqual(r.a);
  expect(r.ba).toEqual(r.a);
});

test('T52 lo marcado como hecho en un equipo no se pierde si el otro reacomoda', async ({ cmPage }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    const dia = T.bloques(T.base)[0].fecha;
    const a = T.equipo(() => { S.dayPlan[dia].tasks.find((t) => t.studyPlan === 'f1').done = true; });
    const b = T.equipo(() => Finales.reacomodar('f1', true));
    T.combinar(a, b); const ab = T.bloques(S).filter((t) => t.fecha === dia).map((t) => t.done);
    T.combinar(b, a); const ba = T.bloques(S).filter((t) => t.fecha === dia).map((t) => t.done);
    return { ab, ba };
  });
  expect(r).toEqual({ ab: [true], ba: [true] });
});
