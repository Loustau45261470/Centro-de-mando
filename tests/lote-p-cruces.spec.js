// Un equipo borra un gasto o una compra y el otro, sin haberlo visto, lo edita: editado gana a borrado y vuelve entero, con su reintegro.
// Siempre en los dos órdenes y combinando de nuevo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const propias = () => {
  const F = '2026-11-20', clon = o => JSON.parse(JSON.stringify(o));
  window.P = {
    F,
    // Reintegro de 25 % a la cuenta (acc) o a la tarjeta (card).
    refund: (dest, amount) => Object.assign({ pct: 25, amount, accountId: dest === 'card' ? '' : 'a', txnId: '' }, dest === 'card' ? { cardId: 'v' } : {}),
    compra: dest => H.equipo(H.base({}), F, () => {
      const ch = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 400, mode: 'nowInst', installments: 3, category: 'super', name: 'Tele' };
      if (dest) ch.refund = P.refund(dest, 100);
      S.cardCharges.push(ch); if (dest) _addRefund(ch, ch.name, ch.date); materializeCardExpenses();
    }),
    gasto: dest => H.equipo(H.base({}), F, () => {
      const t = { id: 'g1', date: '2026-11-18', name: 'Cena', type: 'expense', amount: 400, currency: 'ARS', accountId: 'a', category: 'salidas' };
      if (dest) t.refund = P.refund(dest, 100);
      S.transactions.unshift(t); S.accounts[0].balance -= 400; if (dest) _addRefund(t, t.name, t.date);
    }),
    nombre: () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign(clon(S.cardCharges[0]), { name: 'Tele living' })); },
    cuotas: () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign(clon(S.cardCharges[0]), { installments: 6 })); },
    categoria: () => { S.transactions.find(t => t.id === 'g1').category = 'comida'; },
    ver: s => { S = clon(s); return { saldo: s.accounts[0].balance, usado: cardUsed(S.cards[0]),
      compras: s.cardCharges.map(c => c.id + ' ' + c.name + ' ' + (c.installments || 1)), pagos: s.cardPayments.map(p => p.kind + ' ' + p.amount + ' ' + (p.refundOf || '')),
      movs: s.transactions.map(t => t.id + ' ' + t.amount + ' ' + (t.category || '')).sort(), repartos: s.repartos.length }; },
    // Los dos órdenes, y cada resultado combinado otra vez con cada equipo: no cambia nada.
    todos: (base, a, b) => H.dos(base, a, b).flatMap(m => [m, _mergeStates(clon(base), clon(m), clon(a)), _mergeStates(clon(base), clon(b), clon(m)), _mergeStates(clon(a), clon(m), clon(a)), _mergeStates(clon(b), clon(m), clon(b))]),
  };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

// El gasto del mes lo rehace la app al abrir Finanzas (materializeCardExpenses): acá se cuenta con ese paso hecho.
for (const dest of ['', 'acc', 'card']) {
  test(`R5: borrar la compra en uno y editarla en el otro la deja entera (reintegro: ${dest || 'no'})`, async ({ cmPage: p }) => {
    const r = await p.evaluate(dest => ['nombre', 'cuotas'].map(e => {
      const base = P.compra(dest), A = H.equipo(base, P.F, () => deleteCardCharge('c1')), B = H.equipo(base, P.F, P[e]);
      return { a: P.ver(A), b: P.ver(B), todos: P.todos(base, A, B).map(m => P.ver(H.equipo(m, P.F, () => materializeCardExpenses()))) };
    }), dest);
    r.forEach(({ a, b, todos }) => { expect(a).toMatchObject({ saldo: 1000, usado: 0 }); todos.forEach(x => expect(x).toEqual(b)); });
  });
}

for (const dest of ['acc', 'card']) {
  test(`R4: borrar un gasto en uno y editarlo en el otro lo deja con su reintegro (${dest})`, async ({ cmPage: p }) => {
    const r = await p.evaluate(dest => {
      const base = P.gasto(dest), A = H.equipo(base, P.F, () => deleteTransaction('g1')), B = H.equipo(base, P.F, P.categoria);
      return { a: P.ver(A), b: P.ver(B), todos: P.todos(base, A, B).map(P.ver) };
    }, dest);
    expect(r.a).toMatchObject({ saldo: 1000, usado: 0, movs: [], pagos: [] });
    r.todos.forEach(x => expect(x).toEqual(r.b));
  });
}

test('R3: borrar una compra que quedó sin el ingreso del reintegro también quita su pago', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const roto = P.compra('card'); roto.transactions = roto.transactions.filter(t => !t.refundOf);   // como quedaba al combinar antes del arreglo
    return P.ver(H.equipo(roto, P.F, () => deleteCardCharge('c1')));
  });
  expect(r).toMatchObject({ usado: 0, pagos: [], compras: [] });
});
