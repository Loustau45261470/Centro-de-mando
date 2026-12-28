// Un equipo saca, reparte o borra un gasto o una compra y el otro, sin haberlo visto, lo edita. Editado gana a borrado: vuelve entero, con
// su reintegro. Sacar y repartir es convertir: queda lo convertido con lo que el otro editó, y se avisa lo que no se pudo pasar. Siempre en los dos órdenes y combinando de nuevo. Datos inventados.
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
    sacar: (campos, conReintegro) => {
      openEditCardCharge('c1');
      const sel = document.getElementById('txnAccount'); sel.value = 'a'; onTxnPaymentChange();
      if (!conReintegro) setTxnDiscount(0);
      Object.entries(campos || {}).forEach(([k, v]) => { document.getElementById(k).value = v; });
      addTransaction();
    },
    repartir: campos => {
      openEditTxn('g1');
      Object.entries(campos || {}).forEach(([k, v]) => { document.getElementById(k).value = v; });
      document.getElementById('editRepOn').checked = true; repUiSync('editRep'); saveEditTxn();
    },
    editar: x => () => { _txnEditChargeId = 'c1'; const o = clon(S.cardCharges.find(c => c.id === 'c1')); _saveEditedCardCharge(Object.assign(o, typeof x === 'function' ? x(o) : x)); },
    enGasto: x => () => { openEditTxn('g1'); Object.entries(x).forEach(([k, v]) => { document.getElementById(k).value = v; }); saveEditTxn(); },
    // Lo convertido, sin ids al azar, y los avisos que dejó cada combinación.
    conv: s => { S = clon(s); const g = s.transactions.filter(t => t.vieneDe).map(t => [t.name, t.amount, t.category || '', t.verdict || '', t.date].join('|')), r = s.repartos.map(t => [t.name, t.amount, t.category || '', t.accountId, t.meses].join('|'));
      return { saldo: s.accounts[0].balance, usado: cardUsed(S.cards[0]), originales: s.cardCharges.filter(c => c.id === 'c1').length + s.transactions.filter(t => t.id === 'g1' || t.cardChargeId === 'c1').length, conv: g.concat(r),
        reint: s.transactions.filter(t => t.refundOf).map(t => t.amount).concat(s.cardPayments.map(p => -p.amount)) }; },
    cruce: (base, a, b) => { localStorage.removeItem('_avisosCombinar'); const todos = P.todos(base, a, b).map(P.conv), av = JSON.parse(localStorage.getItem('_avisosCombinar') || '[]').map(x => x.txt); return { r: todos[0], iguales: todos.every(x => JSON.stringify(x) === JSON.stringify(todos[0])), avisos: av }; },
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
    r.todos.forEach(x => expect(x).toEqual(r.a));   // el nombre se ve en las pruebas de abajo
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
  r.todos.forEach(x => expect(x).toEqual({ ...r.a, movs: r.a.movs.map(m => m.replace('salidas', 'comida')) }));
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

test('R1: si después de sacarla se siguió editando el gasto nuevo, queda uno solo con lo de los dos', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const base = P.compra('acc'), A = H.equipo(base, P.F, P.sacar), B = H.equipo(base, P.F, P.nombre), M = H.dos(base, B, A)[0];
    const A2 = H.equipo(A, P.F, () => { S.transactions.find(t => !t.refundOf && !t.cardChargeId).category = 'hogar'; });
    return H.dos(A, A2, M).map(P.conv);
  });
  r.forEach(x => expect(x).toMatchObject({ saldo: 600, usado: 0, originales: 0, conv: ['Tele living|400|hogar||2026-11-15'] }));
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

// ── Convertido en uno, editado en el otro ──
const cruce = (p, o) => p.evaluate(o => { const f = (0, eval)('(' + o + ')')(); return P.cruce(f.base, H.equipo(f.base, P.F, f.a), H.equipo(f.base, P.F, f.b)); }, o.toString());
const uno = async (p, o, conv, saldo, avisos) => {
  const x = await cruce(p, o);
  expect(x.r).toMatchObject({ saldo, usado: 0, originales: 0, conv: [conv] }); expect(x.iguales).toBe(true); expect(x.avisos).toEqual(avisos);
  return x;
};
test('R1 con categoría cambiada en el otro equipo: queda el gasto sacado, con esa categoría y sin aviso', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.compra('acc'), a: P.sacar, b: P.editar({ category: 'hogar' }) }), 'Tele|400|hogar||2026-11-15', 600, []);
});
test('R1 con el monto cambiado solo en el otro equipo: el saldo baja por ese monto, una vez', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.compra(''), a: P.sacar, b: P.editar({ amount: 500 }) }), 'Tele|500|super||2026-11-15', 500, []);
});
test('R1 con el monto cambiado en los dos: queda el del gasto sacado y avisa el otro', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.compra(''), a: () => P.sacar({ txnAmount: '350', txnName: 'Tele efectivo' }), b: P.editar({ amount: 500, name: 'Tele living' }) }), 'Tele efectivo|350|super||2026-11-15', 650,
    ['«Tele efectivo»: quedó como gasto sin tarjeta por $350 (Banco). En el otro equipo le habías puesto el nombre «Tele living» y $500.']);
});
test('R1: las cuotas cambiadas en el otro equipo no entran en un gasto común: avisa', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.compra(''), a: P.sacar, b: P.editar({ installments: 6 }) }), 'Tele|400|super||2026-11-15', 600,
    ['«Tele»: quedó como gasto sin tarjeta por $400 (Banco). En el otro equipo la habías pasado a 6 cuotas.']);
});
test('R1: el 👎 puesto en el gasto del mes pasa al gasto sacado, y ese gasto del mes no queda suelto', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.compra(''), a: P.sacar, b: () => toggleTxnVerdict('cc:c1:2026-11', 'bad') }), 'Tele|400|super|bad|2026-11-15', 600, []);
});
for (const dest of ['acc', 'card']) test('R1 sacada con su reintegro (' + dest + ') y monto cambiado en el otro: el reintegro sigue al monto', async ({ cmPage: p }) => {
  const r = await p.evaluate(dest => { const base = P.compra(dest); return P.cruce(base, H.equipo(base, P.F, () => P.sacar(null, true)), H.equipo(base, P.F, P.editar(o => ({ amount: 800, refund: Object.assign({}, o.refund, { amount: 200 }) })))); }, dest);
  expect(r).toMatchObject({ iguales: true, avisos: [], r: { originales: 0, conv: ['Tele|800|super||2026-11-15'] } });
  expect(r.r).toMatchObject(dest === 'acc' ? { saldo: 400, usado: 0, reint: [200] } : { saldo: 200, usado: -200, reint: [200, -200] });
});
test('R1: si en el otro equipo se le cambió el reintegro, queda la compra y avisa lo que no quedó', async ({ cmPage: p }) => {
  const x = await cruce(p, () => ({ base: P.compra('acc'), a: P.sacar, b: P.editar(() => ({ refund: P.refund('card', 100) })) }));
  expect(x.r).toMatchObject({ saldo: 1000, usado: 300, conv: [] }); expect(x.iguales).toBe(true);
  expect(x.avisos).toEqual([expect.stringMatching(/^«Tele»: quedó en la tarjeta por \$400, porque .* No quedó como gasto sin tarjeta por \$400 \(Banco\)\.$/)]);
});
// Lo pagado a la tarjeta y los reintegros de otras compras no son de esta compra: no frenan la conversión. solo-lo-atado-a-esa-compra
const otra = "(id => { const ch = { id, cardId: 'v', date: '2026-11-16', amount: 1200, mode: 'nowInst', installments: 6, category: 'super', name: 'Heladera', refund: P.refund('card', 300) }; S.cardCharges.push(ch); _addRefund(ch, ch.name, ch.date); materializeCardExpenses(); })";
const conOtra = async (p, armar) => {   // P.todos ya combina en los dos órdenes y otra vez; acá, además, una tercera
  const x = await p.evaluate(([o, armar]) => { window.otra = (0, eval)(o); const f = (0, eval)('(' + armar + ')')(), clon = v => JSON.parse(JSON.stringify(v));
    const r = P.cruce(f.base, f.A, f.B), tres = P.todos(f.base, f.A, f.B).flatMap(m => [_mergeStates(clon(f.base), clon(m), clon(f.A)), _mergeStates(clon(f.base), clon(f.B), clon(m))]).map(P.conv);
    return { ...r, tres: tres.every(t => JSON.stringify(t) === JSON.stringify(r.r)) }; }, [otra, armar.toString()]);
  expect(x).toMatchObject({ iguales: true, tres: true, avisos: [] });
  return x.r;
};
test('R1: el otro equipo carga otra compra con reintegro a la tarjeta y le cambia el nombre a esta: queda el gasto sacado', async ({ cmPage: p }) => {
  const r = await conOtra(p, () => { const base = P.compra(''); return { base, A: H.equipo(base, P.F, P.sacar), B: H.equipo(base, P.F, () => { otra('c9'); P.editar({ name: 'NN' })(); }) }; });
  expect(r).toMatchObject({ saldo: 600, usado: 900, originales: 0, conv: ['NN|400|super||2026-11-15'] });
});
test('R1: este equipo borra otra compra con reintegro a la tarjeta y después saca esta: queda el gasto sacado', async ({ cmPage: p }) => {
  const r = await conOtra(p, () => { const base = H.equipo(P.compra(''), P.F, () => otra('c2')); return { base, A: H.equipo(H.equipo(base, P.F, () => deleteCardCharge('c2')), P.F, P.sacar), B: H.equipo(base, P.F, P.editar({ name: 'NN' })) }; });
  expect(r).toMatchObject({ saldo: 600, usado: 0, originales: 0, conv: ['NN|400|super||2026-11-15'] });
});
test('R1: un pago a cuenta de la tarjeta en el otro equipo no frena la conversión: queda a favor en la tarjeta', async ({ cmPage: p }) => {
  const r = await conOtra(p, () => { const base = P.compra(''); return { base, A: H.equipo(base, P.F, P.sacar), B: H.equipo(base, P.F, () => { P.editar({ name: 'NN' })(); H.pagarResumen(400)(); }) }; });
  expect(r).toMatchObject({ saldo: 200, usado: -400, originales: 0, conv: ['NN|400|super||2026-11-15'] });
});
test('R1: si en el otro equipo se le hizo un ajuste a esa misma compra, queda la compra y avisa', async ({ cmPage: p }) => {
  const x = await cruce(p, () => ({ base: P.compra(''), a: P.sacar, b: () => { S.cardCharges.push({ id: 'aj', cardId: 'v', date: P.F, amount: 50, mode: 'now1', category: 'super', name: 'Ajuste: Tele', ajuste: 'compra', ref: 'c1' }); _ccRecalcCorregido('c1'); materializeCardExpenses(); } }));
  expect(x.r).toMatchObject({ saldo: 1000, usado: 450, conv: [] }); expect(x.iguales).toBe(true); expect(x.avisos).toHaveLength(1);
});
test('R2 con nombre nuevo al repartir contra categoría en el otro: quedan los dos cambios', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.gasto(''), a: () => P.repartir({ editTxnName: 'Seguro anual' }), b: P.categoria }), 'Seguro anual|400|comida|a|3', 600, []);
});
test('R2 con monto y nombre cambiados: el reparto queda como estaba y avisa', async ({ cmPage: p }) => {
  await uno(p, () => ({ base: P.gasto(''), a: () => P.repartir({ editTxnName: 'Seguro anual' }), b: P.enGasto({ editTxnName: 'Seguro auto', editTxnAmount: '900' }) }), 'Seguro anual|400|salidas|a|3', 600,
    ['«Seguro anual»: quedó repartido en 3 meses por $400. En el otro equipo le habías puesto el nombre «Seguro auto» y $900.']);
});
test('R1 y R2: renombrar la categoría en el otro equipo no hace desaparecer nada ni avisa', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => [[P.compra(''), P.sacar], [P.gasto(''), P.repartir]].map(([base, a]) => {
    base.txnCategories = { super: { label: 'Súper' }, salidas: { label: 'Salidas' } };
    return P.cruce(base, H.equipo(base, P.F, a), H.equipo(base, P.F, () => { S.txnCategories.super.label = 'Mercado'; S.txnCategories.salidas.label = 'Afuera'; }));
  }));
  r.forEach(x => { expect(x).toMatchObject({ iguales: true, avisos: [], r: { saldo: 600, usado: 0, originales: 0 } }); expect(x.r.conv).toHaveLength(1); });
});
