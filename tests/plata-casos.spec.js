// Plata al combinar dos equipos: casos que no se pueden romper con los automáticos apartados (T97–T105). Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
const correr = async (p, fn) => { await p.evaluate(ayudas); return p.evaluate(fn); };
const C1 = "{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }";

test('los dos equipos pagan solos el mismo resumen: un solo pago, y combinar de nuevo no cambia nada', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const A = H.equipo(base, '2026-12-10', applyCardAutoPayments), B = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    const [m1, m2] = H.dos(base, A, B);
    const otra = _mergeStates(JSON.parse(JSON.stringify(B)), JSON.parse(JSON.stringify(m1)), JSON.parse(JSON.stringify(B)));
    const cruz = _mergeStates(JSON.parse(JSON.stringify(base)), JSON.parse(JSON.stringify(m1)), JSON.parse(JSON.stringify(B)));
    return [m1, m2, otra, cruz].map(H.resumen);
  });
  r.forEach(x => expect(x).toEqual({ saldos: { a: 900 }, pagos: ['auto:v:2026-12-10 100'], movs: [] }));
});

test('pago adelantado parcial a mano y débito automático en el otro: el automático paga solo lo que falta', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const A = H.equipo(base, '2026-12-08', H.pagarResumen(40)), B = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    return H.dos(base, A, B).map(m => [H.saldo(m), m.cardPayments.map(x => [x.kind, x.amount]).sort()]);
  });
  r.forEach(x => expect(x).toEqual([900, [['auto', 60], ['manual', 40]]]));
});

test('pago a mano en un equipo y saldo corregido a mano en el otro: vale la corrección', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const corregir = () => { S.accounts[0].balance = 850; S.accounts[0].ajusteTs = 5000; };
    const A = H.equipo(base, '2026-12-08', H.pagarResumen(100));
    const B = H.equipo(base, '2026-12-08', corregir);
    const conAuto = H.equipo(H.equipo(base, '2026-12-10', applyCardAutoPayments), '2026-12-10', corregir);   // el banco ya mostraba el débito
    return { sin: H.dos(base, A, B).map(H.saldo), con: H.dos(base, A, conAuto).map(H.saldo) };
  });
  // Sin automático: 850 corregido menos el pago a mano. Con el automático corregido encima: lo mismo que decía la corrección.
  expect(r.sin).toEqual([750, 750]);
  expect(r.con).toEqual([850, 850]);
});

test('cuenta de Cartera: no se le suma ni se le resta sobre una lectura nueva', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ accounts: [{ id: 'a', name: 'IOL', type: 'bank', balance: 1000, currency: 'ARS', carteraGen: '2026-12-01T00:00:00Z' }],
      cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const lectura = () => { S.accounts[0].balance = 700; S.accounts[0].carteraGen = '2026-12-11T00:00:00Z'; };
    const auto = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    const A = H.equipo(base, '2026-12-11', lectura);
    const manual = H.equipo(base, '2026-12-08', H.pagarResumen(100));
    return { lectura: H.dos(base, A, auto).map(H.saldo), manual: H.dos(base, manual, auto).map(H.saldo), dos: H.dos(base, auto, H.equipo(auto, '2026-12-10', () => { S.transactions.push({ id: 'z', date: '2026-12-10', type: 'expense', amount: 1, accountId: '' }); })).map(H.saldo) };
  });
  expect(r.lectura).toEqual([700, 700]);
  expect(r.manual).toEqual([900, 900]);
  expect(r.dos).toEqual([900, 900]);
});

test('compra cubierta por otra persona: paga el resumen una vez y la deuda de la persona no cambia', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'p', name: 'A cobrar · Papá', type: 'prestamo', balance: 100, currency: 'ARS' }],
      cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra', cover: { accountId: 'p', who: 'Papá', periods: [{ month: '2026-11', amount: 100, collected: 0 }] } }] });
    const A = H.equipo(base, '2026-12-08', H.pagarResumen(100)), B = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    return H.dos(base, A, B).map(m => [H.saldo(m), m.accounts.find(x => x.id === 'p').balance, m.transactions.length]);
  });
  r.forEach(x => expect(x).toEqual([900, 100, 0]));
});

test('gasto del mes de una compra al que le cambiaron la categoría o marcaron 👎: queda lo que puso la persona', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'deferred', installments: 3, consumeMonths: 3, name: 'Compra' }] });
    const A = H.equipo(base, '2026-12-01', () => { materializeCardExpenses(); const t = S.transactions.find(x => x.id === 'cc:c1:2026-12'); t.category = 'comida'; t.verdict = 'bad'; });
    const B = H.equipo(base, '2026-12-01', materializeCardExpenses);
    return H.dos(base, A, B).map(m => { const t = m.transactions.filter(x => x.id === 'cc:c1:2026-12'); return [t.length, t[0].category, t[0].verdict]; });
  });
  r.forEach(x => expect(x).toEqual([1, 'comida', 'bad']));
});

test('gasto programado aplicado y además editado: la edición vale y se debita una vez', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ transactions: [{ id: 't1', date: '2026-12-01', name: 'Programado', type: 'expense', amount: 100, currency: 'ARS', accountId: 'a', category: '', pending: true }] });
    const A = H.equipo(base, '2026-12-01', () => { applyPendingScheduledExpenses(); S.transactions[0].name = 'Editado'; });
    const B = H.equipo(base, '2026-12-01', applyPendingScheduledExpenses);
    return H.dos(base, A, B).map(m => [H.saldo(m), m.transactions.map(t => [t.name, !!t.pending])]);
  });
  r.forEach(x => expect(x).toEqual([900, [['Editado', false]]]));
});

test('tarjeta sin cuenta de pago, sin ancestro y un solo equipo: igual que antes', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const ch = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' };
    const sin = H.base({ cards: [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: '' }], cardCharges: [ch] });
    const s = H.equipo(sin, '2026-12-10', () => { applyCardAutoPayments(); materializeCardExpenses(); });
    const t = H.equipo(sin, '2026-12-10', () => { materializeCardExpenses(); S.moves.push({ id: 'm', from: 'a', to: 'x', amount: 1 }); });
    const base = H.base({ cardCharges: [ch] });
    const A = H.equipo(base, '2026-12-10', applyCardAutoPayments), B = H.equipo(base, '2026-12-08', H.pagarResumen(100));
    const cl = o => JSON.parse(JSON.stringify(o));
    const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    return {
      sinCuenta: H.dos(sin, s, t).map(m => [H.saldo(m), m.cardPayments.length, m.transactions.length]),
      sinAncestro: _autoCombinar(null, cl(A), cl(B)) === null && _autoCombinar({}, cl(A), cl(B)) === null,
      uno: [_autoCombinar(cl(base), cl(A), cl(base)), _autoCombinar(cl(base), cl(base), cl(A)), _autoCombinar(cl(base), cl(A), cl(A))].map(x => x === null),
      igual: eq(_mergeStates(cl(base), cl(A), cl(base)), A),
    };
  });
  expect(r.sinCuenta).toEqual([[1000, 0, 1], [1000, 0, 1]]);
  expect(r.sinAncestro).toBe(true);
  expect(r.uno).toEqual([true, true, true]);
  expect(r.igual).toBe(true);
});

test('dos ajustes distintos, o dos del mismo equipo, quedan los dos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const aj = (...montos) => () => montos.forEach(m => { _txnEditChargeId = 'c1'; document.getElementById('txnAjusteMonto').value = String(m); saveCcAjusteCompra(); });
    const total = m => m.cardCharges.filter(c => c.ajuste).map(c => c.amount).sort((a, b) => a - b);
    return {
      distintos: H.dos(base, H.equipo(base, '2026-11-20', aj(120)), H.equipo(base, '2026-11-20', aj(130))).map(total),
      mismoEquipo: H.dos(base, H.equipo(base, '2026-11-20', aj(120, 140)), H.equipo(base, '2026-11-20', aj(120))).map(total),
    };
  });
  expect(r.distintos).toEqual([[20, 30], [20, 30]]);
  r.mismoEquipo.forEach(x => expect(x).toEqual([20, 20, 20]));
});

test('si apartar falla, vale la combinación de siempre y no se traba', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const A = H.equipo(base, '2026-12-08', H.pagarResumen(100)), B = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    const real = window.autoRehacer, antes = S, eventos = [];
    window._syncEv = e => eventos.push(e);
    window.autoRehacer = () => { throw new Error('x'); };
    const m = H.dos(base, A, B)[0];
    window.autoRehacer = real;
    window.CMAnual.completo = () => false;
    const n = H.dos(base, A, B)[0];
    return { s: [H.saldo(m), H.saldo(n)], eventos: [...new Set(eventos)].sort(), mismoS: S === antes };
  });
  expect(r.s).toEqual([800, 800]);
  expect(r.eventos).toEqual(['automaticos-error', 'automaticos-sin-apartar']);
  expect(r.mismoS).toBe(true);
});
