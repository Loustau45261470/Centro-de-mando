// T16: la misma tarea quedaba en dos días si un equipo la movía y el otro, atrasado, la completaba o la movía a otro día
// (la combinación trabaja fecha por fecha). Queda una sola: donde se completó; si no, donde se movió; si la movieron los dos, la nube.
'use strict';
const { test, expect } = require('./support/fixtures');

test('una tarea movida en un equipo y tocada en el otro queda en un solo día, con los cambios de los dos', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const A = '2026-12-20', B = '2026-12-21', C = '2026-12-22';
    const t = (mas) => Object.assign({ id: 't1', text: 'Tarea', done: false }, mas), otra = { id: 'o', text: 'Otra', done: false };
    const base = { goals: { [A]: [t(), otra] } };
    const m = (l, n, b) => { const g = _mergeStates(b || base, { goals: l }, { goals: n }).goals;
      return Object.keys(g).sort().flatMap(d => g[d].filter(x => x.id === 't1').map(x => [d, x.done, x.text])); };
    const congelar = o => { Object.values(o).forEach(v => v && typeof v === 'object' && congelar(v)); return Object.freeze(o); };
    return {
      movidaYHecha: [m({ [A]: [otra], [B]: [t()] }, { [A]: [t({ done: true }), otra] }), m({ [A]: [t({ done: true }), otra] }, { [A]: [otra], [B]: [t()] })],
      dosMovidas: m({ [A]: [otra], [B]: [t()] }, { [A]: [otra], [C]: [t()] }),
      movidaYEditada: [m({ [A]: [otra], [B]: [t()] }, { [A]: [t({ text: 'Nueva' }), otra] }), m({ [A]: [t({ text: 'Nueva' }), otra] }, { [A]: [otra], [B]: [t()] })],
      movidaYHechaAlla: m({ [A]: [otra], [B]: [t({ done: true })] }, { [A]: [otra], [C]: [t({ text: 'Nueva' })] }),
      yaRepetida: m({ [A]: [t(), otra], [B]: [t()], [C]: [] }, { [A]: [t(), otra], [B]: [t({ text: 'X' })] }, { goals: { [A]: [t(), otra], [B]: [t()] } }),
      resto: (() => { const l = congelar({ [A]: [otra], [B]: [t()] }), n = congelar({ [A]: [t({ done: true }), otra, { id: 'z', text: 'Alta' }] });
        return _mergeStates(base, { goals: l }, { goals: n }).goals[A].map(x => x.id); })(),
    };
  });
  expect(r.movidaYHecha).toEqual([[['2026-12-20', true, 'Tarea']], [['2026-12-20', true, 'Tarea']]]);
  expect(r.dosMovidas).toEqual([['2026-12-22', false, 'Tarea']]);
  expect(r.movidaYEditada).toEqual([[['2026-12-21', false, 'Nueva']], [['2026-12-21', false, 'Nueva']]]);
  expect(r.movidaYHechaAlla).toEqual([['2026-12-21', true, 'Nueva']]);
  expect(r.yaRepetida.map(x => x[0]), 'si ya estaba en dos días en un equipo, no se toca').toEqual(['2026-12-20', '2026-12-21']);
  expect(r.resto).toEqual(['t1', 'o', 'z']);
  expect(consoleErrors).toEqual([]);
});
