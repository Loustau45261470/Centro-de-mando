// Una compra con tarjeta cambiada de mes (o de reparto) en un equipo y tocada en el otro: los gastos son los de la compra combinada, ni uno
// de más. Se prueban todos los cruces de ediciones, en los dos órdenes y juntando de nuevo con cada copia vieja. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const propias = () => {
  const clon = o => JSON.parse(JSON.stringify(o)), F = '2026-12-20';
  const editar = x => () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign(clon(S.cardCharges.find(c => c.id === 'c1')), x)); };
  const M = window.M = {
    clon, F,
    base: forma => H.equipo(H.base({}), F, () => {
      S.cardCharges.push(Object.assign({ id: 'c1', cardId: 'v', date: '2026-11-28', amount: 600, category: 'food', name: 'Tele' }, forma));
      materializeCardExpenses();
    }),
    acciones: {
      'fecha a diciembre': editar({ date: '2026-12-05' }), 'fecha a octubre': editar({ date: '2026-10-05' }), 'otro día del mismo mes': editar({ date: '2026-11-29' }),
      nombre: editar({ name: 'Tele living' }), monto: editar({ amount: 900 }), categoria: editar({ category: 'home' }),
      'en 3 meses': editar({ mode: 'deferred', installments: 3, consumeMonths: 3 }), 'en 2 meses': editar({ mode: 'deferred', installments: 3, consumeMonths: 2 }),
      'cuenta desde noviembre': editar({ mode: 'deferred', installments: 3, consumeMonths: 3, consumeFrom: '2026-11' }), 'cuenta desde diciembre': editar({ mode: 'deferred', installments: 3, consumeMonths: 1, consumeFrom: '2026-12' }),
      marca: () => { const t = S.transactions.find(q => q.cardChargeId === 'c1'); t.verdict = 'bad'; delete t.verdictAuto; },
    },
    gastos: s => s.transactions.filter(t => t.cardChargeId === 'c1').map(t => [t.id, t.date, t.name, t.amount, t.category].join(' ')).sort(),
    // Lo que la app arma desde la compra combinada, sin gastos previos.
    debe: s => M.gastos(H.equipo(Object.assign(clon(s), { transactions: [] }), F, () => materializeCardExpenses())),
    todos: (b, x, y) => {
      const m = (p, q, r) => _mergeStates(clon(p), clon(q), clon(r));
      return H.dos(b, x, y).flatMap(r => [r, m(b, r, x), m(b, y, r), m(x, r, x), m(y, r, y)]).map(r => H.equipo(r, F, () => materializeCardExpenses()));
    },
  };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

for (const [caso, forma] of [['un pago', { mode: 'now1' }], ['repartida en 2 meses', { mode: 'deferred', installments: 2, consumeMonths: 2 }]]) {
  test(`compra en ${caso}: cualquier cruce de ediciones deja solo los gastos de la compra combinada`, async ({ cmPage: p }) => {
    const mal = await p.evaluate(forma => {
      const b = M.base(forma), out = [], k = Object.keys(M.acciones);
      k.forEach((n1, i) => k.slice(i).forEach(n2 => {
        const x = H.equipo(b, M.F, M.acciones[n1]), y = H.equipo(b, M.F, M.acciones[n2]);
        M.todos(b, x, y).forEach((r, j) => { const hay = M.gastos(r), va = M.debe(r); if (JSON.stringify(hay) !== JSON.stringify(va)) out.push({ cruce: n1 + ' × ' + n2, j, hay, va }); });
      }));
      return out;
    }, forma);
    const cruces = [...new Set(mal.map(m => m.cruce))];
    if (mal.length) console.log(mal.length, cruces, JSON.stringify(mal[0], null, 1));
    expect(cruces).toEqual([]);
  });
}

test('la marca 👍/👎 puesta a mano sigue al gasto al mes nuevo, y la sacada a mano también', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const conMarca = v => () => { const t = S.transactions.find(q => q.cardChargeId === 'c1'); _marcaAMano(t, v); };
    const b = M.base({ mode: 'now1' }), marcas = (base, v) => M.todos(base, H.equipo(base, M.F, M.acciones['fecha a diciembre']), H.equipo(base, M.F, conMarca(v)))
      .map(s => s.transactions.filter(t => t.cardChargeId === 'c1').map(t => [t.id, t.verdict || '', t.verdictAuto === undefined ? '' : String(t.verdictAuto)].join(' ')));
    return { pone: marcas(b, 'bad'), saca: marcas(H.equipo(b, M.F, conMarca('bad')), '') };
  });
  r.pone.forEach(x => expect(x).toEqual(['cc:c1:2026-12 bad ']));
  r.saca.forEach(x => expect(x).toEqual(['cc:c1:2026-12  false']));
});

test('la marca de un gasto pasado a un mes que todavía no llegó espera en la compra', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const b = M.base({ mode: 'deferred', installments: 3, consumeMonths: 1 });
    const x = H.equipo(b, M.F, () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign(M.clon(S.cardCharges[0]), { consumeFrom: '2027-01' })); }), y = H.equipo(b, M.F, M.acciones.marca);
    return M.todos(b, x, y).map(s => [M.gastos(s).length, H.equipo(s, '2027-01-03', () => materializeCardExpenses()).transactions.map(t => t.id + ' ' + (t.verdict || ''))]);
  });
  r.forEach(x => expect(x).toEqual([0, ['cc:c1:2027-01 bad']]));
});

test('un gasto repartido en meses: cambiarlo en un equipo y tocarlo en el otro deja solo las partes que van', async ({ cmPage: p }) => {
  const mal = await p.evaluate(() => {
    const b = H.equipo(H.base({}), M.F, () => { S.repartos.push({ id: 'r1', date: '2026-10-05', name: 'Curso', amount: 300, meses: 3, desde: '2026-10', category: 'food', accountId: 'a' }); materializeRepartos(); });
    const editar = x => () => {
      const old = S.repartos[0], m = _marcasTomar('rp:r1:', repartoSchedule(old)), n = Object.assign({}, old, x);
      S.transactions = S.transactions.filter(t => t.repartoId !== 'r1'); S.repartos = [n]; materializeRepartos(); _marcasReponer(m, n, 'rp:r1:', repartoSchedule(n));
    };
    const acc = { desde: editar({ desde: '2026-11' }), meses: editar({ meses: 2 }), nombre: editar({ name: 'Curso de inglés' }), monto: editar({ amount: 600 }), marca: () => { S.transactions.find(t => t.id === 'rp:r1:2026-10').verdict = 'bad'; } };
    const ver = s => s.transactions.filter(t => t.repartoId).map(t => [t.id, t.date, t.name, t.amount].join(' ')).sort(), k = Object.keys(acc), out = [];
    k.forEach((n1, i) => k.slice(i).forEach(n2 => M.todos(b, H.equipo(b, M.F, acc[n1]), H.equipo(b, M.F, acc[n2])).forEach((s, j) => {
      const r = H.equipo(s, M.F, () => materializeRepartos()), va = ver(H.equipo(Object.assign(M.clon(s), { transactions: [] }), M.F, () => materializeRepartos()));
      if (JSON.stringify(ver(r)) !== JSON.stringify(va)) out.push([n1, n2, j, ver(r), va]);
    })));
    return out;
  });
  expect(mal).toEqual([]);
});

test('no toca saldos, otros gastos ni lo que un solo equipo dejó; y la red de bajas no repone el gasto del mes viejo', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const b = H.equipo(M.base({ mode: 'now1' }), M.F, () => { S.transactions.push({ id: 't1', date: '2026-11-10', name: 'Pan', type: 'expense', amount: 50, currency: 'ARS', accountId: 'a', category: 'food' });
      S.cardCharges.push({ id: 'c2', cardId: 'v', date: '2026-11-28', amount: 100, mode: 'now1', category: 'food', name: 'Vieja' }); S.transactions.push({ id: 'cc:c2:2026-11', date: '2026-11-02', name: 'Vieja con otro nombre', type: 'expense', amount: 77, currency: 'ARS', accountId: null, category: 'food', cardChargeId: 'c2' }); });
    const x = H.equipo(b, M.F, M.acciones['fecha a diciembre']), y = H.equipo(b, M.F, M.acciones.nombre), [r1, r2] = H.dos(b, x, y);
    const red = [x, y].map(z => { const m = M.clon(r1); _redDeBajas(M.clon(z), m, 'prueba'); return M.gastos(m); });
    return { saldos: [r1, r2].map(H.saldo), otros: [r1, r2].map(s => s.transactions.filter(t => t.cardChargeId !== 'c1').map(t => t.name + ' ' + t.amount).sort()), red };
  });
  expect(r.saldos).toEqual([1000, 1000]);
  r.otros.forEach(o => expect(o).toEqual(['Pan 50', 'Vieja con otro nombre 77']));
  r.red.forEach(g => expect(g).toEqual(['cc:c1:2026-12 2026-12-05 Tele living 600 food']));
});

test('la fecha de uno con el «cuenta desde» anterior del otro: la compra sigue válida, con sus gastos y sus cuotas', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const b = M.base({ mode: 'now1' }), x = H.equipo(b, M.F, M.acciones['fecha a diciembre']), y = H.equipo(b, M.F, M.acciones['cuenta desde noviembre']);
    return M.todos(b, x, y).map(s => [CMTarjetas.validateCharge(s.cardCharges[0]).ok, M.gastos(s).length, CMTarjetas.installmentSchedule(s.cards[0], s.cardCharges[0]).reduce((n, q) => n + q.amount, 0)]);
  });
  r.forEach(x => expect(x).toEqual([true, 1, 600]));
});

test('la última marca a mano gana aunque su mes todavía no haya llegado, también contra una copia vieja', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const marcar = v => () => _marcaAMano(S.transactions.find(t => t.id === 'cc:c1:2026-12'), v), de = (...l) => s => l.reduce((q, f) => H.equipo(q, M.F, f), s);
    const fecha = M.acciones['fecha a diciembre'], b = de(marcar('good'))(M.base({ mode: 'deferred', installments: 3, consumeMonths: 2 }));
    const enero = (x, y) => [...new Set(M.todos(b, x, y).map(s => H.equipo(s, '2027-01-03', () => materializeCardExpenses()).transactions.filter(t => t.id === 'cc:c1:2027-01').map(t => t.verdict || '-').join()))];
    return { mismo: enero(de(marcar('bad'), fecha)(b), de(M.acciones.nombre)(b)), otro: enero(de(marcar('bad'))(b), de(fecha)(b)), saca: enero(de(marcar(''))(b), de(fecha)(b)) };
  });
  expect(r).toEqual({ mismo: ['bad'], otro: ['bad'], saca: ['-'] });
});

test('un nombre o una categoría puestos en el gasto, y no en la compra, no se pierden cuando el otro la mueve o la cambia', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const b = M.base({ mode: 'now1' }), nota = c => () => Object.assign(S.transactions.find(t => t.cardChargeId === 'c1'), c);
    return ['fecha a diciembre', 'monto', 'en 2 meses'].flatMap(k => [{ category: 'ocio' }, { name: 'Regalo' }].map(c => [k, Object.keys(c)[0],
      [...new Set(M.todos(b, H.equipo(b, M.F, M.acciones[k]), H.equipo(b, M.F, nota(c))).map(s => s.transactions.filter(t => t.cardChargeId === 'c1').sort((x, y) => (x.id < y.id ? -1 : 1))[0][Object.keys(c)[0]]))]]));
  });
  r.forEach(([, k, v]) => expect(v).toEqual([k === 'name' ? 'Regalo' : 'ocio']));
});
