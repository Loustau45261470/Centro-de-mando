// T16: la misma tarea quedaba en dos días si un equipo la movía y el otro, atrasado, la completaba o la movía a otro día
// (la combinación trabaja fecha por fecha). Queda una sola: donde se completó; si no, donde se movió; si la movieron los dos, la nube.
'use strict';
const { test, expect } = require('./support/fixtures');

test('una tarea movida en un equipo y tocada en el otro queda en un solo día, con los cambios de los dos', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const A = '2026-12-20', B = '2026-12-21', C = '2026-12-22';
    const t = (mas) => Object.assign({ id: 't1', text: 'Tarea', done: false }, mas), otra = { id: 'o', text: 'Otra', done: false };
    const base = { goals: { [A]: [t(), otra] } };
    const ver = g => Object.keys(g).sort().flatMap(d => g[d].filter(x => x.id === 't1').map(x => [d, x.done, x.text]));
    const m = (l, n, b) => ver(_mergeStates(b || base, { goals: l }, { goals: n }).goals);
    const dos = (l, n) => [m(l, n), m(n, l)];   // en los dos sentidos
    const movida = x => ({ [A]: [otra], [B]: [t(x)] }), quieta = x => ({ [A]: [t(x), otra] });
    const congelar = o => { Object.values(o).forEach(v => v && typeof v === 'object' && congelar(v)); return Object.freeze(o); };
    return {
      movidaYHecha: dos(movida(), quieta({ done: true })),
      dosMovidas: m(movida(), { [A]: [otra], [C]: [t()] }),
      movidaYEditada: dos(movida(), quieta({ text: 'Nueva' })),
      movidaYHechaAlla: m(movida({ done: true }), { [A]: [otra], [C]: [t({ text: 'Nueva' })] }),
      mismoDiaUnaHecha: dos(movida(), movida({ done: true })),
      mismoDiaCadaUnoLoSuyo: dos(movida({ text: 'Nueva' }), movida({ done: true })),
      movidaYBorrada: dos(movida(), { [A]: [otra] }),
      borradaConElDia: dos({ [B]: [t()] }, {}),
      sinAncestro: ver(_mergeStates(null, { goals: movida({ done: true }) }, { goals: quieta() }).goals),
      yaRepetida: m({ [A]: [t(), otra], [B]: [t()], [C]: [] }, { [A]: [t(), otra], [B]: [t({ text: 'X' })] }, { goals: { [A]: [t(), otra], [B]: [t()] } }),
      resto: (() => { const l = congelar(movida()), n = congelar({ [A]: [t({ done: true }), otra, { id: 'z', text: 'Alta' }] });
        return _mergeStates(base, { goals: l }, { goals: n }).goals[A].map(x => x.id); })(),
      // Se perdió la confirmación o se volvió a combinar: el resultado combinado contra la misma nube no cambia.
      repetir: [[movida(), quieta({ text: 'Nueva' })], [movida(), quieta({ done: true })], [movida(), { [A]: [otra], [C]: [t({ done: true })] }]].map(([l, n]) => {
        const r1 = _mergeStates(base, { goals: l }, { goals: n }), r2 = _mergeStates(base, r1, { goals: n });
        return JSON.stringify(ver(r1.goals)) === JSON.stringify(ver(r2.goals));
      }),
      sinMudanza: (() => { const l = { [A]: [t({ text: 'L' }), otra, { id: 'l', text: 'alta' }] }, n = { [A]: [otra, t({ done: true })] };
        return [JSON.stringify(_mergeStates(base, { goals: l }, { goals: n }).goals), JSON.stringify(_merge3(base.goals, l, n, 'goals'))]; })(),
    };
  });
  const hecha = [['2026-12-20', true, 'Tarea']], editada = [['2026-12-21', false, 'Nueva']], enB = [['2026-12-21', false, 'Tarea']];
  expect(r.movidaYHecha).toEqual([hecha, hecha]);
  expect(r.dosMovidas).toEqual([['2026-12-22', false, 'Tarea']]);
  expect(r.movidaYEditada).toEqual([editada, editada]);
  expect(r.movidaYHechaAlla).toEqual([['2026-12-21', true, 'Nueva']]);
  expect(r.mismoDiaUnaHecha).toEqual([[['2026-12-21', true, 'Tarea']], [['2026-12-21', true, 'Tarea']]]);
  expect(r.mismoDiaCadaUnoLoSuyo).toEqual([[['2026-12-21', true, 'Nueva']], [['2026-12-21', true, 'Nueva']]]);
  expect(r.movidaYBorrada, 'mover es editar: le gana al borrado').toEqual([enB, enB]);
  expect(r.borradaConElDia).toEqual([enB, enB]);
  expect(r.sinAncestro, 'sin ancestro no se sabe quién cambió: donde dice la nube').toEqual([['2026-12-20', false, 'Tarea']]);
  expect(r.yaRepetida.map(x => x[0]), 'si ya estaba en dos días en un equipo, no se toca').toEqual(['2026-12-20', '2026-12-21']);
  expect(r.resto).toEqual(['t1', 'o', 'z']);
  expect(r.repetir).toEqual([true, true, true]);
  expect(r.sinMudanza[0], 'sin nada movido, igual que antes').toBe(r.sinMudanza[1]);
  expect(consoleErrors).toEqual([]);
});

// Con las funciones de la app: cada caso, en los dos sentidos.
const mover = (p, caso) => p.evaluate(caso => {
  window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {};
  ['showFireEffect', 'showFailBanner'].forEach(f => { window[f] = () => {}; });
  const c = o => JSON.parse(JSON.stringify(o)), hoy = getActiveDate(), man = getTomorrow(), rep = 'rep:r1:' + hoy;
  // La regla cae solo hoy: mañana no genera su propia instancia.
  const b = { goals: { [hoy]: [caso.rep ? { id: rep, repId: 'r1', text: 'T', done: false, priority: 'vj' } : { id: 'g1', text: 'T', done: false, priority: 'vj' }] },
    goalRepeats: caso.rep ? [{ id: 'r1', text: 'T', q: 'vj', priority: 'vj', byDays: [new Date(hoy + 'T00:00:00').getDay()], startDate: hoy, skips: [] }] : [] };
  const equipo = f => { S.goals = c(b.goals); S.goalRepeats = c(b.goalRepeats); f(); return c({ goals: S.goals, goalRepeats: S.goalRepeats }); };
  const mueve = () => (caso.empuja ? pushRemaining() : _tareaMoverUndo(hoy, S.goals[hoy][0].id, man, false));
  const x = equipo(mueve), y = equipo({ tilda: () => toggleGoal(hoy, 0), edita: () => { S.goals[hoy][0].text = 'T2'; }, mueve }[caso.otro]);
  const ver = m => ['hoy', 'man'].flatMap((n, i) => (m.goals[[hoy, man][i]] || []).map(g => n + ' ' + g.text + (g.done ? ' hecha' : '') + (g.repId ? ' rep' : '')));
  const m = _mergeStates(c(b), c(x), c(y));
  return [m, _mergeStates(c(b), c(y), c(x)), _mergeStates(c(b), c(m), c(m)), _mergeStates(c(b), c(x), c(m))].map(ver);
}, caso);
[
  ['tarea común: «Empujar restantes» y tildada en el otro', { empuja: 1, otro: 'tilda' }, 'hoy T hecha'],
  ['tarea común: «Empujar restantes» y editada en el otro', { empuja: 1, otro: 'edita' }, 'man T2'],
  ['tarea común: «Empujar restantes» en los dos', { empuja: 1, otro: 'mueve' }, 'man T'],
  ['repetida movida solo esta vez y tildada en el otro', { rep: 1, otro: 'tilda' }, 'hoy T hecha rep'],
  ['repetida movida solo esta vez y editada en el otro', { rep: 1, otro: 'edita' }, 'man T2'],
  ['repetida: «Empujar restantes» y tildada en el otro', { rep: 1, empuja: 1, otro: 'tilda' }, 'hoy T hecha rep'],
  ['repetida: «Empujar restantes» en los dos', { rep: 1, empuja: 1, otro: 'mueve' }, 'man T'],
].forEach(([nombre, caso, queda]) => test(nombre, async ({ cmPage: p }) => {
  expect(await mover(p, caso)).toEqual([[queda], [queda], [queda], [queda]]);
}));

test('empujar: si la misma tarea ya está mañana con otro texto, quedan las dos', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    window.confirm = () => true; ['showFireEffect', 'showFailBanner', 'showToast'].forEach(f => { window[f] = () => {}; });
    const hoy = getActiveDate(), man = getTomorrow();
    S.goals = { [hoy]: [{ id: 't1', text: 'de hoy', done: false }], [man]: [{ id: 't1', text: 'de mañana', done: false }] };
    pushRemaining();
    return { textos: S.goals[man].map(g => g.text).sort(), ids: new Set(S.goals[man].map(g => g.id)).size, hoy: S.goals[hoy].length };
  });
  expect(r).toEqual({ textos: ['de hoy', 'de mañana'], ids: 2, hoy: 0 });
});

test('repetida movida: dejar de repetir en el otro equipo no revive el vínculo, y combinar otra vez no cambia nada', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    window._syncEv = () => {}; const c = o => JSON.parse(JSON.stringify(o)), g = (id, x) => Object.assign({ id, text: 'T', done: false }, x);
    const b = { goals: { a: [g('rep:r1:a', { repId: 'r1' })] } }, movio = { goals: { a: [], b: [g('mv:rep:r1:a')] } };
    const paro = { goals: { a: [g('rep:r1:a', { done: true })] } }, volvio = { goals: { a: [g('mv:rep:r1:a', { text: 'V' })] } };
    const m1 = _mergeStates(c(b), c(movio), c(paro)), m2 = _mergeStates(c(b), c(paro), c(movio));
    return { m1: m1.goals, m2: m2.goals, otra: _mergeStates(c(b), c(m1), c(m1)).goals, igual: _mergeStates(c(b), c(volvio), c(volvio)).goals };
  });
  const hecha = { a: [{ id: 'rep:r1:a', text: 'T', done: true }], b: [] };
  const sinVacios = o => Object.assign({ b: [] }, o);
  expect([r.m1, r.m2, r.otra].map(sinVacios)).toEqual([hecha, hecha, hecha]);
  expect(r.igual).toEqual({ a: [{ id: 'mv:rep:r1:a', text: 'V', done: false }] });
});

test('repetida que fue y volvió a su día, borrada en el otro equipo: queda, aunque se combine otra vez', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    window._syncEv = () => {}; const c = o => JSON.parse(JSON.stringify(o));
    const b = { goals: { a: [{ id: 'rep:r1:a', text: 'T', done: false, repId: 'r1' }] } }, borro = { goals: { a: [] } }, volvio = { goals: { a: [{ id: 'mv:rep:r1:a', text: 'T', done: false }] } };
    return [[borro, volvio], [volvio, borro]].flatMap(([l, n]) => { const m = _mergeStates(c(b), c(l), c(n)); return [m, _mergeStates(c(b), c(l), c(m)), _mergeStates(c(b), c(m), c(n)), _mergeStates(c(b), c(m), c(m))]; }).map(m => m.goals.a.map(g => g.text));
  });
  expect(r).toEqual(Array(8).fill(['T']));
});
