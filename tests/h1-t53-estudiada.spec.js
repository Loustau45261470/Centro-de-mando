// T53: una unidad marcada como estudiada en un equipo no se mueve de día porque el otro, atrasado, la reprograme. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

// Final a 10 días con 6 unidades; la U1 era de ayer. T.equipo(fn) = lo que queda en un equipo que parte de la misma base.
const preparar = (page) => page.evaluate(() => {
  const mas = (n) => { const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + n); return localStr(d); };
  const f = { id: 'f1', materia: 'Materia inventada', fecha: mas(10), tipo: 'Final Oral', done: false, doneEl: null,
    plan: { horasSemana: 6, dias: [0, 1, 2, 3, 4, 5, 6], hora: '18:00', creado: mas(-3), totalHoras: 10 },
    unidades: Array.from({ length: 6 }, (_, i) => ({ id: 'u' + (i + 1), n: i + 1, titulo: 'Tema ' + (i + 1), estado: 'pend', dia: mas(i - 1), rep: false, hist: [] })) };
  S.sgc = S.sgc || {}; S.sgc.finales = [f]; S.pomodoroHistory = []; S.dayPlan = {};
  const clon = (o) => JSON.parse(JSON.stringify(o));
  window.T = {
    ayer: mas(-1), hoy: mas(0), base: clon(S),
    equipo: (fn) => { S = clon(T.base); fn(S.sgc.finales[0]); return clon(S); },
    combinar: (a, b) => { S = clon(_mergeStates(clon(T.base), clon(a), clon(b))); Finales.renderPrincipal(); },
    u1: () => clon(S.sgc.finales[0].unidades[0]),
    // lo que deja uMarcar('ok') cuando se hizo ayer (el día de la unidad)
    estudiadaAyer: (f) => { const u = f.unidades[0]; u.estado = 'ok'; u.hist.push({ dia: T.ayer, e: 'ok' }); },
  };
});

test('T53 el equipo atrasado reprograma solo lo «sin marcar»: la estudiada queda en su día', async ({ cmPage }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    const a = T.equipo(T.estudiadaAyer);
    const b = T.equipo(() => Finales.renderPrincipal());   // abre la app sin saber lo de A: la U1 se reprograma
    const movida = b.sgc.finales[0].unidades[0].dia;
    T.combinar(a, b); const ab = T.u1();
    T.combinar(b, a); const ba = T.u1();
    return { ayer: T.ayer, movida, ab, ba };
  });
  expect(r.movida).not.toBe(r.ayer);   // el equipo atrasado sí la había movido
  for (const u of [r.ab, r.ba]) expect([u.estado, u.dia, u.hist]).toEqual(['ok', r.ayer, [{ dia: r.ayer, e: 'ok' }]]);
});

test('T53 el equipo atrasado reacomoda el plan: la estudiada queda en su día', async ({ cmPage }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    const a = T.equipo(T.estudiadaAyer);
    const b = T.equipo(() => Finales.reacomodar('f1', true));
    T.combinar(a, b); const ab = T.u1();
    T.combinar(b, a); const ba = T.u1();
    return { ayer: T.ayer, ab, ba };
  });
  for (const u of [r.ab, r.ba]) expect([u.estado, u.dia]).toEqual(['ok', r.ayer]);
});

test('T53 marcar y deshacer en un solo equipo siguen igual', async ({ cmPage }) => {
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    S.sgc.finales[0].unidades[0].dia = T.hoy;   // sin atrasadas: el único «Deshacer» es el de la marca
    Finales.uMarcar('f1', 'u2', 'ok'); Finales.renderPrincipal();
    const u = () => S.sgc.finales[0].unidades[1];
    const marcada = [u().estado, u().dia];
    Finales.uDeshacer();
    return { hoy: T.hoy, marcada, deshecha: [u().estado, u().dia, u().hist.length] };
  });
  expect(r.marcada).toEqual(['ok', r.hoy]);
  expect(r.deshecha).toEqual(['pend', r.hoy, 0]);
});
