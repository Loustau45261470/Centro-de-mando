// Lo que la app crea con id fijo (meta del cierre, meta de una tarea de Proyectos) y dos equipos crean sin verse: no se pierde lo cargado. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const ENE = new Date(2027, 0, 2, 12, 0);

// Meta del cierre. `a` y `b` son lo que hace cada equipo después de confirmar (código); devuelve las dos combinaciones (a guarda 2º, a guarda 1º).
const cierre = (page, caso) => page.evaluate(([a, b]) => {
  window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {};
  const c = o => JSON.parse(JSON.stringify(o)), meta = (id, text, extra = {}) => Object.assign({ id, text, area: 'finanzas', why: '', link: null, done: false, milestones: [] }, extra);
  S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
  S.annualGoals = { '2026': [meta('gT', 'Gastar menos de 1000', { link: { type: 'finance', metric: 'gasto_total', target: 1000 } })] }; S.annualClosings = {};
  S.transactions = [{ id: 't1', type: 'expense', amount: 1500, currency: 'ARS', date: '2026-06-01', category: 'Varios' }];
  const foto = () => c({ annualGoals: S.annualGoals, annualClosings: S.annualClosings }), base = foto();
  const equipo = (elegido, despues) => {
    S.annualGoals = c(base.annualGoals); S.annualClosings = c(base.annualClosings); _cieDraft = {};
    if (elegido) { _cieModelo('2026', 'finanzas'); _cieDraft.finanzas.drag.gT.val = elegido; }   // lo que se tipea en el panel
    cierreAnualConfirmar('finanzas');
    const g = S.annualGoals['2027'].find(x => x.fromId === 'gT'); (0, eval)('(' + despues + ')')(g); return foto();
  };
  const x = equipo(a.elegido, a.hace), y = equipo(b.elegido, b.hace);
  return [_mergeStates(c(base), c(x), c(y)), _mergeStates(c(base), c(y), c(x))]
    .map(m => (m.annualGoals['2027'] || []).filter(g => g.fromId === 'gT').map(g => ({ text: g.text, why: g.why, done: g.done, meta: g.link.target, hitos: g.milestones.length })));
}, caso);
const nada = { hace: 'g => {}' };

test('editada en un equipo y sin tocar en el otro: queda la edición, guarde quien guarde primero', async ({ cmPage: page }) => {
  await page.clock.setFixedTime(ENE);
  const r = await cierre(page, [{ hace: "g => { g.text = 'Gastar menos, editado'; g.why = 'ahorro'; g.done = true; g.link.target = 777; g.milestones.push({ id: 'h1', text: 'abril', done: true }); }" }, nada]);
  for (const x of r) expect(x).toEqual([{ text: 'Gastar menos, editado', why: 'ahorro', done: true, meta: 777, hitos: 1 }]);
});

test('cada uno cambia un campo distinto: quedan los dos', async ({ cmPage: page }) => {
  await page.clock.setFixedTime(ENE);
  const r = await cierre(page, [{ hace: "g => { g.why = 'ahorro'; }" }, { hace: 'g => { g.done = true; }' }]);
  for (const x of r) expect(x).toMatchObject([{ why: 'ahorro', done: true }]);
});

test('el objetivo elegido al confirmar le gana al propuesto del otro equipo', async ({ cmPage: page }) => {
  await page.clock.setFixedTime(ENE);
  const r = await cierre(page, [{ elegido: 800, hace: 'g => {}' }, nada]);
  for (const x of r) expect(x).toMatchObject([{ meta: 800 }]);
});

test('los dos cambian el mismo campo: queda lo de la nube', async ({ cmPage: page }) => {
  await page.clock.setFixedTime(ENE);
  const r = await cierre(page, [{ hace: "g => { g.why = 'de A'; }" }, { hace: "g => { g.why = 'de B'; }" }]);
  expect(r[0][0].why).toContain('de B');
  expect(r[1][0].why).toContain('de A');
});

// Tarea de Proyectos que vence hoy: cada equipo la crea; A además le carga datos (y B no).
const proyecto = (page, hace) => page.evaluate(hace => {
  window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {};
  const c = o => JSON.parse(JSON.stringify(o)), hoy = getActiveDate(), man = getTomorrow();
  const nodo = { id: 'p1', label: 'Entregar TP', tipo: 'tarea', done: false, priority: '', dueDate: hoy, children: [] };
  const base = { goals: {}, goalsDismissed: {}, proyectos: { vida: [nodo], finanzas: [], salud: [], conocimiento: [], ia: [] }, goalRepeats: [] };
  const poner = s => ['goals', 'goalsDismissed', 'proyectos', 'goalRepeats'].forEach(k => { S[k] = c(s[k]); });
  const foto = () => c({ goals: S.goals, goalsDismissed: S.goalsDismissed, proyectos: S.proyectos, goalRepeats: S.goalRepeats });
  const equipo = f => { poner(base); syncDueProjectsToGoals(); (0, eval)('(' + f + ')')(S.goals[hoy].find(g => g.fromTask === 'p1'), hoy, man); return foto(); };
  const a = equipo(hace), b = equipo('() => {}');
  return [[a, b], [b, a]].map(([l, n]) => {
    poner(_mergeStates(c(base), c(l), c(n))); syncDueProjectsToGoals();
    return [hoy, man].map(d => (S.goals[d] || []).filter(g => g.fromTask === 'p1').map(g => ({ text: g.text, time: g.time, priority: g.priority })));
  });
}, hace);
const CARGAR = "g.text = 'Entregar TP con anexos'; g.time = '15:30'; g.priority = 'high';";
const CARGADA = { text: 'Entregar TP con anexos', time: '15:30', priority: 'high' };

test('hora, texto y prioridad cargados en un equipo no vuelven a los de fábrica', async ({ cmPage: page }) => {
  const r = await proyecto(page, `g => { ${CARGAR} }`);
  for (const x of r) expect(x).toEqual([[CARGADA], []]);
});

test('cargada y pasada a mañana: queda en mañana con lo cargado y no vuelve a crearse hoy', async ({ cmPage: page }) => {
  const r = await proyecto(page, `(g, hoy, man) => { ${CARGAR} _tareaMoverUndo(hoy, g.id, man, false); }`);
  for (const x of r) expect(x).toEqual([[], [CARGADA]]);
});

// Cierre confirmado en los dos, ya combinado: Deshacer y volver a confirmar. Si falta una meta no se sabe si la borró la persona o la sacó el «Deshacer»
// del otro equipo: se vuelve a ofrecer (darla por borrada la perdía).
for (const aMano of [false, true]) {
  test('deshacer y volver a confirmar después de juntar los dos equipos' + (aMano ? ': la que ya no estaba también se vuelve a ofrecer' : ''), async ({ cmPage: page }) => {
    await page.clock.setFixedTime(ENE);
    const r = await page.evaluate(aMano => {
      window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {};
      const c = o => JSON.parse(JSON.stringify(o)), meta = (id, text) => ({ id, text, area: 'salud', why: '', link: null, done: false, milestones: [] });
      const pila = [], deshacerApp = window.CMUndo; window.CMUndo = { registrar: o => pila.push(o) };
      S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
      const foto = () => c({ annualGoals: S.annualGoals, annualClosings: S.annualClosings });
      const poner = s => { S.annualGoals = c(s.annualGoals); S.annualClosings = c(s.annualClosings); _cieDraft = {}; };
      const base = { annualGoals: { '2026': [meta('g2', 'Maraton'), meta('g6', 'Nadar')] }, annualClosings: {} };
      const ids = () => (S.annualGoals['2027'] || []).map(g => g.fromId).sort();
      try {
        return [0, 1].map(orden => {
          poner(base); pila.length = 0; cierreAnualConfirmar('salud'); const a = foto(), mio = pila.pop();
          poner(base); cierreAnualConfirmar('salud'); const b = foto(); b.annualClosings['2026'].secciones.salud.confirmadoAt = '2027-01-02T18:00:00.000Z';
          poner(orden ? _mergeStates(c(base), c(b), c(a)) : _mergeStates(c(base), c(a), c(b)));
          if (aMano) S.annualGoals['2027'] = S.annualGoals['2027'].filter(g => g.fromId !== 'g2');
          mio.deshacer(); const tras = ids(); _cieDraft = {}; cierreAnualConfirmar('salud');
          return { tras, despues: ids() };
        });
      } finally { window.CMUndo = deshacerApp; }
    }, aMano);
    for (const x of r) expect(x).toEqual({ tras: [], despues: ['g2', 'g6'] });
  });
}

// A confirma sin una meta (sugerencia o arrastrada) que B sí creó; ya juntados, se borra a mano; A deshace y vuelve a confirmar: no revive.
for (const fuera of ['gym', 'g6']) {
  test('lo que creó solo el otro equipo y se borró a mano no revive al deshacer y volver a confirmar (' + fuera + ')', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(ENE);
    const r = await page.evaluate(fuera => {
      window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {};
      const c = o => JSON.parse(JSON.stringify(o)), meta = (id, text) => ({ id, text, area: 'salud', why: '', link: null, done: false, milestones: [] });
      const pila = [], deshacerApp = window.CMUndo; window.CMUndo = { registrar: o => pila.push(o) };
      S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
      S.routineLog = { r1: [{ date: '2026-03-01' }, { date: '2026-03-02' }] };
      const foto = () => c({ annualGoals: S.annualGoals, annualClosings: S.annualClosings });
      const poner = s => { S.annualGoals = c(s.annualGoals); S.annualClosings = c(s.annualClosings); _cieDraft = {}; };
      const base = { annualGoals: { '2026': [meta('g2', 'Maraton'), meta('g6', 'Nadar')] }, annualClosings: {} };
      const ids = () => (S.annualGoals['2027'] || []).map(g => g.fromId || g.sugKey).sort();
      const confirmar = sin => { _cieModelo('2026', 'salud'); if (sin === 'gym') _cieDraft.salud.sug.gym = false; else if (sin) _cieDraft.salud.drag[sin].on = false; cierreAnualConfirmar('salud'); return foto(); };
      try {
        return [0, 1].flatMap(orden => ['primero', 'segundo'].map(cuando => {
          poner(base); pila.length = 0; const a = confirmar(fuera), mio = pila.pop();
          poner(base); const b = confirmar(); b.annualClosings['2026'].secciones.salud.confirmadoAt = cuando === 'primero' ? '2027-01-02T09:00:00.000Z' : '2027-01-02T18:00:00.000Z';
          poner(orden ? _mergeStates(c(base), c(b), c(a)) : _mergeStates(c(base), c(a), c(b)));
          const junto = ids();
          S.annualGoals['2027'] = S.annualGoals['2027'].filter(g => (g.fromId || g.sugKey) !== fuera);
          mio.deshacer(); const tras = ids(); _cieDraft = {}; cierreAnualConfirmar('salud');
          return { junto, tras, despues: ids() };
        }));
      } finally { window.CMUndo = deshacerApp; }
    }, fuera);
    for (const x of r) expect(x).toEqual({ junto: ['g2', 'g6', 'gym'], tras: [], despues: ['g2', 'g6', 'gym'].filter(k => k !== fuera) });
  });
}

test('creada en los dos, pasada a mañana en uno y tildada en el otro: queda una sola, hecha, visible y con lo cargado', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {}; ['showFireEffect', 'showFailBanner'].forEach(f => { window[f] = () => {}; });
    const c = o => JSON.parse(JSON.stringify(o)), hoy = getActiveDate(), man = getTomorrow();
    const nodo = { id: 'p1', label: 'Entregar TP', tipo: 'tarea', done: false, priority: '', dueDate: hoy, children: [] };
    const base = { goals: {}, goalsDismissed: {}, proyectos: { vida: [nodo], finanzas: [], salud: [], conocimiento: [], ia: [] }, goalRepeats: [] };
    const poner = s => ['goals', 'goalsDismissed', 'proyectos', 'goalRepeats'].forEach(k => { S[k] = c(s[k]); });
    const foto = () => c({ goals: S.goals, goalsDismissed: S.goalsDismissed, proyectos: S.proyectos, goalRepeats: S.goalRepeats });
    const equipo = f => { poner(base); syncDueProjectsToGoals(); const i = S.goals[hoy].findIndex(g => g.fromTask === 'p1'); f(S.goals[hoy][i], i); return foto(); };
    const pasada = equipo(g => { g.text = 'Entregar TP con anexos'; g.time = '15:30'; _tareaMoverUndo(hoy, g.id, man, false); });
    const tildada = equipo((g, i) => toggleGoal(hoy, i));
    const ver = () => [hoy, man].map(d => (S.goals[d] || []).filter(g => g.fromTask === 'p1').map(g => ({ text: g.text, time: g.time, done: g.done })));
    return [[pasada, tildada], [tildada, pasada]].map(([l, n]) => {
      const m = _mergeStates(c(base), c(l), c(n)); poner(m); syncDueProjectsToGoals(); const una = ver();
      // Segundo guardado, ya con esa unión como ancestro, y el reintento de uno sin confirmar.
      const mismo = foto(); poner(_mergeStates(c(m), c(m), c(m))); syncDueProjectsToGoals(); const dos = ver();
      poner(_mergeStates(c(base), c(l), c(m))); syncDueProjectsToGoals();
      return { una, dos, reintento: ver() };
    });
  });
  const bien = [[], [{ text: 'Entregar TP con anexos', time: '15:30', done: true }]];
  for (const x of r) expect(x).toEqual({ una: bien, dos: bien, reintento: bien });
});
