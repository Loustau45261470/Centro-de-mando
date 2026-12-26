// Auditoría 4: plata con dos equipos, uno atrasado o sin señal. Cada acción corre la función real de la app sobre una copia del
// estado y después se combina en los dos órdenes (quién guarda primero). Cada prueba trae su control con un solo equipo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

function ayudas() {
  const clon = o => JSON.parse(JSON.stringify(o));
  window._syncEv = () => {}; window.showToast = () => {}; window.confirm = () => true;
  window.saveState = () => {}; window.renderFinanzasTab = () => {}; window.snapshotNW = () => {};
  let hoy = '2026-11-20'; window.getActiveDate = () => hoy;
  const H = {};
  H.base = extra => Object.assign({
    accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }],
    cards: [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'a' }],
    cardCharges: [], cardDues: [], cardPayments: [], transactions: [], moves: [], repartos: [], coverCollections: [], txnCategories: {}, ccSetAtRepair1: true,
  }, extra);
  // Un equipo: parte de `estado`, con su fecha, hace `accion` y devuelve su copia.
  H.equipo = (estado, fecha, accion) => { S = clon(estado); hoy = fecha; accion(); return clon(S); };
  H.dos = (base, a, b) => [_mergeStates(clon(base), clon(a), clon(b)), _mergeStates(clon(base), clon(b), clon(a))];
  H.saldo = s => s.accounts.find(x => x.id === 'a').balance;
  H.pagarResumen = (monto) => () => {
    openCardPaymentModal('v');
    document.getElementById('ccPayAmount').value = String(monto);
    document.getElementById('ccPayAccount').value = 'a';
    saveCardPayment();
  };
  window.H = H;
}
const correr = async (p, fn) => { await p.evaluate(ayudas); return p.evaluate(fn); };

test('pago adelantado del resumen en un equipo y débito automático en el otro atrasado: se paga una sola vez', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const uno = H.equipo(H.equipo(base, '2026-12-08', H.pagarResumen(100)), '2026-12-10', applyCardAutoPayments);
    const A = H.equipo(base, '2026-12-08', H.pagarResumen(100));
    const B = H.equipo(base, '2026-12-10', applyCardAutoPayments);   // sin señal: no vio el pago de A
    return { control: H.saldo(uno), dos: H.dos(base, A, B).map(H.saldo), pagos: H.dos(base, A, B)[0].cardPayments.map(x => [x.kind, x.amount]) };
  });
  expect(r.control).toBe(900);
  expect(r.dos, JSON.stringify(r.pagos)).toEqual([900, 900]);
});

test('compra borrada en un equipo antes de vencer: el otro atrasado no cobra su resumen', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const borrar = () => deleteCardCharge('c1');
    const uno = H.equipo(H.equipo(base, '2026-12-08', borrar), '2026-12-10', applyCardAutoPayments);
    const A = H.equipo(base, '2026-12-08', borrar);
    const B = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    return { control: H.saldo(uno), dos: H.dos(base, A, B).map(H.saldo) };
  });
  expect(r.control).toBe(1000);
  expect(r.dos).toEqual([1000, 1000]);
});

test('gasto programado borrado en un equipo: el otro atrasado no lo revive ni lo debita', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ transactions: [{ id: 't1', date: '2026-12-01', name: 'Programado', type: 'expense', amount: 100, currency: 'ARS', accountId: 'a', category: '', pending: true }] });
    const borrar = () => deleteTransaction('t1');
    const uno = H.equipo(H.equipo(base, '2026-11-30', borrar), '2026-12-01', applyPendingScheduledExpenses);
    const A = H.equipo(base, '2026-11-30', borrar);
    const B = H.equipo(base, '2026-12-01', applyPendingScheduledExpenses);
    const res = s => [H.saldo(s), s.transactions.length];
    return { control: res(uno), dos: H.dos(base, A, B).map(res) };
  });
  expect(r.control).toEqual([1000, 0]);
  expect(r.dos).toEqual([[1000, 0], [1000, 0]]);
});

test('compra en cuotas borrada en un equipo: el mes nuevo armado en el otro no deja un gasto huérfano', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const ch = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'deferred', installments: 3, consumeMonths: 3, name: 'Compra' };
    const base = H.equipo(H.base({ cardCharges: [ch] }), '2026-11-20', materializeCardExpenses);
    const borrar = () => deleteCardCharge('c1');
    const uno = H.equipo(H.equipo(base, '2026-11-30', borrar), '2026-12-01', materializeCardExpenses);
    const A = H.equipo(base, '2026-11-30', borrar);
    const B = H.equipo(base, '2026-12-01', materializeCardExpenses);
    const ids = s => s.transactions.map(t => t.id);
    return { base: ids(base), control: ids(uno), dos: H.dos(base, A, B).map(ids) };
  });
  expect(r.base).toEqual(['cc:c1:2026-11']);
  expect(r.control).toEqual([]);
  expect(r.dos).toEqual([[], []]);
});

test('gasto repartido borrado en un equipo: el mes nuevo armado en el otro no deja una parte huérfana', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const rep = { id: 'r1', date: '2026-11-15', name: 'Seguro', amount: 300, accountId: 'a', meses: 3, desde: '2026-11', category: '' };
    const base = H.equipo(H.base({ repartos: [rep], accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 700, currency: 'ARS' }] }), '2026-11-20', materializeRepartos);
    const borrar = () => _repRemove('r1');
    const uno = H.equipo(H.equipo(base, '2026-11-30', borrar), '2026-12-01', materializeRepartos);
    const A = H.equipo(base, '2026-11-30', borrar);
    const B = H.equipo(base, '2026-12-01', materializeRepartos);
    const res = s => [H.saldo(s), s.transactions.map(t => t.id)];
    return { base: res(base), control: res(uno), dos: H.dos(base, A, B).map(res) };
  });
  expect(r.base).toEqual([700, ['rp:r1:2026-11']]);
  expect(r.control).toEqual([1000, []]);
  expect(r.dos).toEqual([[1000, []], [1000, []]]);
});

test('monto de una compra en cuotas corregido en un equipo: el gasto del mes nuevo no queda con el monto viejo', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const ch = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'deferred', installments: 3, consumeMonths: 3, name: 'Compra' };
    const base = H.equipo(H.base({ cardCharges: [ch] }), '2026-11-20', materializeCardExpenses);
    const corregir = () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge({ ...ch, amount: 600 }); };
    const A = H.equipo(base, '2026-12-01', corregir);
    const B = H.equipo(base, '2026-12-01', materializeCardExpenses);
    const dic = s => [s.cardCharges[0].amount, s.transactions.find(t => t.id === 'cc:c1:2026-12').amount];
    return { control: dic(A), dos: H.dos(base, A, B).map(dic) };
  });
  expect(r.control).toEqual([600, 200]);
  expect(r.dos).toEqual([[600, 200], [600, 200]]);
});

test('compra pagada borrada «a favor» en los dos equipos: la plata queda a favor una sola vez', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const ch = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' };
    const base = H.equipo(H.base({ cardCharges: [ch] }), '2026-12-10', () => { materializeCardExpenses(); applyCardAutoPayments(); });
    const borrar = () => { deleteCardCharge('c1'); confirmDeleteCardCharge('favor'); };
    const A = H.equipo(base, '2026-12-12', borrar);
    const B = H.equipo(base, '2026-12-12', borrar);
    const res = s => [H.saldo(s), s.cardPayments.filter(x => x.amount > 0).reduce((t, x) => t + x.amount, 0)];
    return { base: H.saldo(base), control: res(A), dos: H.dos(base, A, B).map(res) };
  });
  expect(r.base).toBe(900);
  expect(r.control).toEqual([900, 100]);
  expect(r.dos).toEqual([[900, 100], [900, 100]]);
});

test('fondo de compra borrado en un equipo: el otro atrasado no lo acredita ni debita la cuenta', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    const previo = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;   // pfCatchUp usa el reloj real
    const base = H.base({ purchaseFunds: [{ id: 'f1', name: 'Viaje', monthlyAmount: 100, amount: 100, accountId: 'a', createdMonth: previo, condition: null }], purchaseFundLog: {}, purchaseFundSpends: [] });
    const borrar = () => deleteFund('f1');
    const uno = H.equipo(H.equipo(base, '2026-11-30', borrar), '2026-12-01', pfCatchUp);
    const A = H.equipo(base, '2026-11-30', borrar);
    const B = H.equipo(base, '2026-12-01', pfCatchUp);
    const res = s => [H.saldo(s), s.transactions.length];
    return { control: res(uno), dos: H.dos(base, A, B).map(res) };
  });
  expect(r.control).toEqual([1000, 0]);
  expect(r.dos).toEqual([[1000, 0], [1000, 0]]);
});

test('compra nueva en un equipo: el débito automático del otro atrasado no deja el resumen pagado a medias', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const c1 = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra 1' };
    const base = H.base({ cardCharges: [c1] });
    const comprar = () => { S.cardCharges.push({ id: 'c2', cardId: 'v', date: '2026-11-20', amount: 50, mode: 'now1', name: 'Compra 2' }); };
    const uno = H.equipo(H.equipo(base, '2026-11-20', comprar), '2026-12-10', applyCardAutoPayments);
    const A = H.equipo(H.equipo(base, '2026-11-20', comprar), '2026-12-10', applyCardAutoPayments);
    const B = H.equipo(base, '2026-12-10', applyCardAutoPayments);   // atrasado: no vio la compra 2
    // Después de combinar, cada equipo vuelve a correr el automático (lo que hace al dibujar Finanzas).
    const dos = H.dos(base, A, B).map(m => H.saldo(H.equipo(m, '2026-12-11', applyCardAutoPayments)));
    return { control: H.saldo(uno), dos };
  });
  expect(r.control).toBe(850);
  expect(r.dos).toEqual([850, 850]);
});

test('gasto programado pasado a otro mes en un equipo: el otro atrasado no lo debita antes', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ transactions: [{ id: 't1', date: '2026-12-01', name: 'Programado', type: 'expense', amount: 100, currency: 'ARS', accountId: 'a', category: '', pending: true }] });
    const posponer = () => {
      openEditTxn('t1');
      const sel = document.getElementById('editTxnMonth');
      if (![...sel.options].some(o => o.value === '2027-01')) sel.add(new Option('2027-01', '2027-01'));
      sel.value = '2027-01';
      saveEditTxn();
    };
    const uno = H.equipo(H.equipo(base, '2026-11-30', posponer), '2026-12-01', applyPendingScheduledExpenses);
    const A = H.equipo(base, '2026-11-30', posponer);
    const B = H.equipo(base, '2026-12-01', applyPendingScheduledExpenses);
    const res = s => [H.saldo(s), s.transactions[0].date, !!s.transactions[0].pending];
    return { control: res(uno), dos: H.dos(base, A, B).map(res) };
  });
  expect(r.control).toEqual([1000, '2027-01-01', true]);
  expect(r.dos).toEqual([r.control, r.control]);
});

test('el mismo ajuste de monto de una compra hecho en los dos equipos cuenta una sola vez', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const ajustar = () => {
      _txnEditChargeId = 'c1';
      document.getElementById('txnAjusteMonto').value = '120';
      saveCcAjusteCompra();
    };
    const A = H.equipo(base, '2026-11-20', ajustar);
    const B = H.equipo(base, '2026-11-20', ajustar);
    const usado = s => H.equipo(s, '2026-11-20', () => {}).cardCharges.reduce((t, c) => t + c.amount, 0);
    return { control: usado(A), dos: H.dos(base, A, B).map(usado) };
  });
  expect(r.control).toBe(120);
  expect(r.dos).toEqual([120, 120]);
});
