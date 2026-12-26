// T78: «Guardar plan» (o reactivar un final) en los dos equipos sin verse no deja los bloques del planner repetidos. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// Final a 8 días. T.equipo(fn) = lo que queda en un equipo que parte de T.base; T.combinar y dibujar el planner, como en la app.
const preparar = (page, { conPlan }) => page.evaluate((conPlan) => {
  const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + 8);
  S.sgc = S.sgc || {}; S.sgc.finales = [{ id: 'f1', materia: 'Materia inventada', fecha: localStr(d), tipo: 'Final Oral', done: false, doneEl: null }];
  S.pomodoroHistory = []; S.dayPlan = {};
  const clon = (o) => JSON.parse(JSON.stringify(o));
  window.T = {
    guardar: (horas) => {
      Finales.planAbrir('f1');
      document.getElementById('plan-horas').value = horas || '7';
      document.querySelectorAll('#modal-plan-estudio .fin-plan-dias input').forEach((i) => { i.checked = true; });
      document.getElementById('plan-hora').value = '23:59';
      Finales.planGuardar();
    },
    equipo: (fn) => { S = clon(T.base); fn(); return clon(S); },
    combinar: (a, b) => { S = clon(_mergeStates(clon(T.base), clon(a), clon(b))); renderDayPlanner(); },
    fijar: () => { T.base = clon(S); },
    bloques: (st) => Object.keys((st || S).dayPlan || {}).sort().flatMap((f) => (st || S).dayPlan[f].tasks.filter((t) => t.studyPlan === 'f1').map((t) => Object.assign({ fecha: f }, t))),
    fechas: (st) => T.bloques(st).map((t) => t.fecha),
  };
  if (conPlan) T.guardar();
  T.fijar();
}, conPlan);
const dosEquipos = (page, accion) => page.evaluate((accion) => {
  const fn = (0, eval)(accion);
  const a = T.equipo(fn), b = T.equipo(fn);
  T.combinar(a, b); const ab = T.fechas();
  T.combinar(b, a); const ba = T.fechas();
  return { a: T.fechas(a), ab, ba };
}, accion);
const unaPorDia = (r) => {
  expect(r.a.length).toBeGreaterThan(3);
  expect(r.ab).toEqual(r.a);
  expect(r.ba).toEqual(r.a);
};

test('T78 «Guardar plan» en los dos equipos sobre un plan que ya existía', async ({ cmPage }) => {
  await preparar(cmPage, { conPlan: true });
  unaPorDia(await dosEquipos(cmPage, "() => T.guardar('9')"));
});

test('T78 armar el plan por primera vez en los dos equipos', async ({ cmPage }) => {
  await preparar(cmPage, { conPlan: false });
  unaPorDia(await dosEquipos(cmPage, '() => T.guardar()'));
});

test('T78 reactivar el final en los dos equipos', async ({ cmPage }) => {
  await preparar(cmPage, { conPlan: true });
  await cmPage.evaluate(() => { const f = S.sgc.finales[0]; f.done = true; f.doneEl = getActiveDate(); S.dayPlan = {}; T.fijar(); });
  unaPorDia(await dosEquipos(cmPage, "() => Finales.reactivar('f1')"));
});

test('T78 lo que no es un gemelo exacto queda a la vista: hecho en un equipo, u otras horas', async ({ cmPage }) => {
  await preparar(cmPage, { conPlan: false });
  const r = await cmPage.evaluate(() => {
    const dia = (st, f) => T.bloques(st).filter((t) => t.fecha === f);
    const a = T.equipo(() => { T.guardar(); const t = T.bloques()[0]; S.dayPlan[t.fecha].tasks.find((x) => x.id === t.id).done = true; });
    const b = T.equipo(() => T.guardar());
    const primero = T.fechas(a)[0];
    T.combinar(a, b); const hecho = dia(null, primero).map((t) => t.done).sort();
    const c = T.equipo(() => T.guardar('14'));
    T.combinar(b, c); const horas = dia(null, primero).length;
    return { hecho, horas };
  });
  expect(r).toEqual({ hecho: [false, true], horas: 2 });
});

test('T78 un bloque pasado a mano a un día que ya tenía uno igual no se borra', async ({ cmPage }) => {
  await preparar(cmPage, { conPlan: true });
  const r = await cmPage.evaluate(() => {
    const [x, y] = T.bloques();
    S.dayPlan[x.fecha].tasks = S.dayPlan[x.fecha].tasks.filter((t) => t.id !== x.id);
    const movido = Object.assign({}, x); delete movido.fecha;
    S.dayPlan[y.fecha].tasks.push(movido);
    renderDayPlanner(); Finales.renderPrincipal();
    return T.bloques().filter((t) => t.fecha === y.fecha).length;
  });
  expect(r).toBe(2);
});

test('T78 «Guardar plan» o «Reacomodar» con repetidos sin limpiar, mientras el otro los limpia: ningún día queda vacío', async ({ cmPage }) => {
  await preparar(cmPage, { conPlan: false });
  const r = await cmPage.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o)), a = T.equipo(() => T.guardar()), b = T.equipo(() => T.guardar()), out = {};
    for (const [quien, x, y] of [['ab', a, b], ['ba', b, a]]) {
      const nube = clon(_mergeStates(clon(T.base), clon(x), clon(y)));
      const hacer = { guardar: () => T.guardar(), reacomodar: () => Finales.reacomodar('f1') };
      for (const k in hacer) {
        S = clon(nube); hacer[k](); const uno = clon(S);
        S = clon(nube); renderDayPlanner(); const otro = clon(S);
        out[quien + k] = [_mergeStates(clon(nube), clon(uno), clon(otro)), _mergeStates(clon(nube), clon(otro), clon(uno))].map((s) => T.fechas(s).length);
      }
    }
    return { dias: T.fechas(a).length, repetidos: T.fechas(_mergeStates(clon(T.base), clon(a), clon(b))).length, out };
  });
  expect(r.repetidos).toBe(r.dias * 2);
  for (const k in r.out) expect(r.out[k], k).toEqual([r.dias, r.dias]);
});
