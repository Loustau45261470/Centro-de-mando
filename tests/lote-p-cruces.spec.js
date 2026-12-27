// Un equipo saca, reparte o borra un gasto o una compra y el otro, sin haberlo visto, lo edita. Editado gana a borrado: vuelve entero,
// con su reintegro, y la plata cuenta una sola vez. Siempre en los dos órdenes y combinando de nuevo. Datos inventados.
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
    sacar: () => {
      openEditCardCharge('c1');
      const sel = document.getElementById('txnAccount'); sel.value = 'a'; onTxnPaymentChange();
      setTxnDiscount(0); addTransaction();
    },
    repartir: () => {
      openEditTxn('g1');
      document.getElementById('editRepOn').checked = true; repUiSync('editRep'); saveEditTxn();
    },
    ver: s => { S = clon(s); return { saldo: s.accounts[0].balance, usado: cardUsed(S.cards[0]),
      compras: s.cardCharges.map(c => c.id + ' ' + c.name + ' ' + (c.installments || 1)), pagos: s.cardPayments.map(p => p.kind + ' ' + p.amount + ' ' + (p.refundOf || '')),
      movs: s.transactions.map(t => t.id + ' ' + t.amount + ' ' + (t.category || '')).sort(), repartos: s.repartos.length }; },
    // Los dos órdenes, y cada resultado combinado otra vez con cada equipo: no cambia nada.
    todos: (base, a, b) => H.dos(base, a, b).flatMap(m => [m, _mergeStates(clon(base), clon(m), clon(a)), _mergeStates(clon(base), clon(b), clon(m)), _mergeStates(clon(a), clon(m), clon(a)), _mergeStates(clon(b), clon(m), clon(b))]),
  };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

for (const dest of ['', 'acc', 'card']) {
  test(`R1: sacar la compra de la tarjeta en uno y editarla en el otro no la cobra dos veces (reintegro: ${dest || 'no'})`, async ({ cmPage: p }) => {
    const r = await p.evaluate(dest => {
      const base = P.compra(dest), A = H.equipo(base, P.F, P.sacar), B = H.equipo(base, P.F, P.nombre);
      return { a: P.ver(A), b: P.ver(B), todos: P.todos(base, A, B).map(P.ver) };
    }, dest);
    expect(r.a).toMatchObject({ saldo: 600, usado: 0, compras: [], pagos: [] });   // sacó de verdad
    r.todos.forEach(x => expect(x).toEqual(r.b));
  });

  test(`R5: borrar la compra en uno y editarla en el otro la deja entera (reintegro: ${dest || 'no'})`, async ({ cmPage: p }) => {
    const r = await p.evaluate(dest => ['nombre', 'cuotas'].map(e => {
      const base = P.compra(dest), A = H.equipo(base, P.F, () => deleteCardCharge('c1')), B = H.equipo(base, P.F, P[e]);
      return { a: P.ver(A), b: P.ver(B), todos: P.todos(base, A, B).map(P.ver) };
    }), dest);
    r.forEach(({ a, b, todos }) => { expect(a).toMatchObject({ saldo: 1000, usado: 0 }); todos.forEach(x => expect(x).toEqual(b)); });
  });
}

test('R2: repartir un gasto en uno y editarlo en el otro no lo descuenta dos veces', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const base = P.gasto(''), A = H.equipo(base, P.F, P.repartir), B = H.equipo(base, P.F, P.categoria);
    return { a: P.ver(A), b: P.ver(B), todos: P.todos(base, A, B).map(P.ver) };
  });
  expect(r.a).toMatchObject({ saldo: 600, repartos: 1 });
  r.todos.forEach(x => expect(x).toEqual(r.b));
});

test('R1 y R2: si el otro equipo no lo tocó, queda lo sacado y lo repartido', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const otro = () => { S.transactions.unshift({ id: 'z1', date: '2026-11-19', name: 'Otro', type: 'expense', amount: 10, currency: 'ARS', accountId: 'a', category: '' }); S.accounts[0].balance -= 10; };
    const c = P.compra('acc'), g = P.gasto('');
    return [[c, P.sacar], [g, P.repartir]].map(([base, f]) => H.dos(base, H.equipo(base, P.F, f), H.equipo(base, P.F, otro)).map(P.ver));
  });
  r[0].forEach(x => expect(x).toMatchObject({ saldo: 590, usado: 0, compras: [] }));
  r[1].forEach(x => expect(x).toMatchObject({ saldo: 590, repartos: 1 }));
});

test('R1: si después de sacarla se editó el gasto nuevo mientras volvía la compra, queda una sola vez', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const base = P.compra('acc'), A = H.equipo(base, P.F, P.sacar), B = H.equipo(base, P.F, P.nombre), M = H.dos(base, B, A)[0];
    const A2 = H.equipo(A, P.F, () => { S.transactions.find(t => !t.refundOf && !t.cardChargeId).category = 'hogar'; });
    return { b: P.ver(B), dos: H.dos(A, A2, M).map(P.ver) };
  });
  r.dos.forEach(x => expect(x).toEqual(r.b));
});

test('R1: compra recuperada a mano junto al gasto que salió de ella: no se toca ninguna', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const base0 = P.compra(''), base = H.equipo(base0, P.F, P.sacar);
    const A = H.equipo(base, P.F, () => { S.cardCharges.push(JSON.parse(JSON.stringify(base0.cardCharges[0]))); }), B = H.equipo(base, P.F, () => { S.transactions[0].category = 'hogar'; });
    return H.dos(base, A, B).map(P.ver);
  });
  r.forEach(x => { expect(x).toMatchObject({ saldo: 600, usado: 400 }); expect(x.movs.filter(m => m.endsWith('hogar'))).toHaveLength(1); });
});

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
