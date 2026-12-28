// Una misma compra tocada en los dos equipos sin verse. Se combina en los dos órdenes, otra vez con cada copia vieja y con varias idas y
// vueltas: los dos quedan iguales, la compra se debe una vez y el reintegro cuenta a lo sumo una. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const propias = () => {
  const clon = o => JSON.parse(JSON.stringify(o)), F = '2026-11-20';
  window.U = {
    F,
    base: ({ arranque, dest, cuotas }) => H.equipo(H.base({}), F, () => {
      if (arranque) Object.assign(S.cards[0], { resetAt: Date.parse('2026-11-01T12:00:00'), resetDay: '2026-11-01' });
      S.cardCharges.push({ id: 'c0', cardId: 'v', date: '2026-11-15', amount: 200, mode: 'nowInst', installments: 2, category: '', name: 'Otra' });
      const ch = Object.assign({ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 400, category: '', name: 'Tele' }, cuotas ? { mode: 'nowInst', installments: cuotas } : { mode: 'now1' });
      if (dest) ch.refund = Object.assign({ pct: 25, amount: 100, accountId: dest === 'card' ? '' : 'a', txnId: '' }, dest === 'card' ? { cardId: 'v' } : {});
      S.cardCharges.push(ch); if (dest) _addRefund(ch, ch.name, ch.date);
      materializeCardExpenses();
    }),
    editar: x => { _txnEditChargeId = 'c1'; const o = clon(S.cardCharges.find(c => c.id === 'c1')); _saveEditedCardCharge(Object.assign(o, typeof x === 'function' ? x(o) : x)); },
    sacar: () => { openEditCardCharge('c1'); document.getElementById('txnAccount').value = 'a'; onTxnPaymentChange(); setTxnDiscount(0); addTransaction(); },
    pagar: () => CMCuotas.toggle('c0', null),
    ver: s => { S = clon(s); return { saldo: H.saldo(s), usado: cardUsed(S.cards[0]), compras: s.cardCharges.map(c => [c.id, c.name, c.amount, c.installments || 1, c.refund ? c.refund.amount : 0].join(' ')).sort(),
      pagos: s.cardPayments.map(p => p.kind + ' ' + p.amount).sort(), movs: s.transactions.map(t => [t.name, t.amount, t.accountId || ''].join(' ')).sort() }; },
    // Todas las formas de juntarse; el gasto del mes lo rehace la app al abrir Finanzas.
    todos: (base, a, b) => {
      const m = (x, y, z) => _mergeStates(clon(x), clon(y), clon(z));
      return H.dos(base, a, b).flatMap(r => [r, m(base, r, a), m(base, b, r), m(a, r, a), m(b, r, b), m(base, m(base, r, a), b), m(base, m(base, m(base, r, a), b), a)])
        .map(r => H.equipo(r, F, () => materializeCardExpenses()));
    },
  };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

// ── Sacada de la tarjeta en uno; en el otro, editada y con el resumen pagado desde Cuotas ──
for (const arranque of [false, true]) {
  test(`sacar contra editar y pagar desde Cuotas (${arranque ? 'con' : 'sin'} arranque): se debe una vez y lo pagado de más baja el resumen siguiente`, async ({ cmPage: p }) => {
    const r = await p.evaluate(arranque => {
      const base = U.base({ arranque }), A = H.equipo(base, U.F, U.sacar), B = H.equipo(H.equipo(base, U.F, () => U.editar({ name: 'Tele living' })), '2026-11-28', U.pagar);   // pagable desde el cierre
      const enero = s => H.equipo(H.equipo(s, '2026-12-12', () => { S.cardCharges.push({ id: 'n1', cardId: 'v', date: '2026-12-12', amount: 600, mode: 'now1', category: '', name: 'Nueva' }); cardsCatchUp(); }), '2027-01-10', () => cardsCatchUp());
      return { pagado: B.cardPayments.map(x => x.via + ' ' + x.amount), ya: U.todos(base, A, B).map(U.ver), enero: U.todos(base, A, B).map(enero).map(U.ver) };
    }, arranque);
    expect(r.pagado).toEqual(['cuotas 500']);
    r.ya.forEach(x => expect(x).toEqual({ saldo: 100, usado: -300, compras: ['c0 Otra 200 2 0'], pagos: ['auto 500'], movs: ['Otra 200 ', 'Tele living 400 a'] }));
    // Enero: 100 de la cuota + 600 de la nueva − 400 a favor. Gastado en total: 200 + 400 + 600.
    r.enero.forEach(x => expect(x).toMatchObject({ usado: 0, saldo: -200, pagos: ['auto 300', 'auto 500'] }));
  });
}

// ── Reintegro quitado en uno y la compra editada en el otro ──
const sinReintegro = () => U.editar({ refund: undefined });
for (const dest of ['acc', 'card']) for (const cuotas of [0, 3]) {
  test(`quitar el reintegro (${dest}, ${cuotas || 1} cuota/s) contra editar la compra: queda editada y sin reintegro`, async ({ cmPage: p }) => {
    const r = await p.evaluate(([dest, cuotas, sin]) => {
      const quitar = (0, eval)('(' + sin + ')'), base = U.base({ dest, cuotas }), A = H.equipo(base, U.F, quitar);
      const edita = { monto: o => ({ amount: 800, refund: Object.assign({}, o.refund, { amount: 200 }) }), cuotas: { mode: 'nowInst', installments: 6 }, nombre: { name: 'Tele living' } };
      return Object.entries(edita).map(([k, x]) => {
        const B = H.equipo(base, U.F, () => U.editar(x)), todos = U.todos(base, A, B);
        // Lo mismo hecho en un solo equipo: editar y después quitar.
        return { k, reintB: B.transactions.filter(t => t.refundOf).length, solo: U.ver(H.equipo(B, U.F, quitar)), todos: todos.map(U.ver), repone: k !== 'nombre' && todos.some(m => !!_redDeBajas(JSON.parse(JSON.stringify(B)), JSON.parse(JSON.stringify(m)), 'prueba')) };   // con solo el nombre no hay registro nuevo: esa baja la anota el guardado del que quitó
      });
    }, [dest, cuotas, sinReintegro.toString()]);
    r.forEach(({ reintB, solo, todos, repone }) => {
      expect(reintB).toBe(1); expect(solo).toMatchObject({ saldo: 1000, pagos: [] });
      todos.forEach(x => expect(x).toEqual(solo)); expect(repone).toBe(false);
    });
  });
}

test('quitar el reintegro contra pasarlo a otro destino: queda el que se cambió, entero y una sola vez', async ({ cmPage: p }) => {
  const r = await p.evaluate(sin => {
    const quitar = (0, eval)('(' + sin + ')'), base = U.base({ dest: 'acc' }), A = H.equipo(base, U.F, quitar);
    const B = H.equipo(base, U.F, () => U.editar({ refund: { pct: 25, amount: 100, accountId: '', cardId: 'v', txnId: '' } }));
    return { b: U.ver(B), todos: U.todos(base, A, B).map(U.ver) };
  }, sinReintegro.toString());
  expect(r.b).toMatchObject({ saldo: 1000, usado: 500, pagos: ['refund 100'] });
  r.todos.forEach(x => expect(x).toEqual(r.b));
});

test('pasar el reintegro de la tarjeta a la cuenta contra cambiar el monto: cuenta una sola vez', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const base = U.base({ dest: 'card' }), A = H.equipo(base, U.F, () => U.editar({ refund: { pct: 25, amount: 100, accountId: 'a', txnId: '' } }));
    const B = H.equipo(base, U.F, () => U.editar(o => ({ amount: 800, refund: Object.assign({}, o.refund, { amount: 200 }) })));
    return U.todos(base, A, B).map(U.ver);
  });
  r.forEach(x => expect(x).toMatchObject({ saldo: 1200, usado: 1000, pagos: [], compras: ['c0 Otra 200 2 0', 'c1 Tele 800 1 200'] }));
});
