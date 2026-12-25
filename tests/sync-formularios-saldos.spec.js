// Ventanas de edición que mueven saldos cuando entra un cambio del otro equipo con la ventana abierta: se aplica solo lo cambiado en
// la ventana, el saldo sigue siendo inicial + efectos de los registros, y si el registro se borró afuera se avisa sin recrearlo.
// Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-20';

// T.remoto(cambio): el otro equipo hace `cambio` sobre su copia (con las funciones de la app, sobre S) y S queda combinado con
// _mergeStates de verdad (se reemplaza entero). T.descuadre(): cuentas cuyo saldo dejó de ser inicial + efectos.
async function preparar(page) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.evaluate((hoy) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'a1', name: 'Banco', type: 'bank', balance: 10000, currency: 'ARS', icon: '🏦' },
      { id: 'a2', name: 'Caja', type: 'bank', balance: 5000, currency: 'ARS', icon: '💵' },
    ];
    S.transactions = []; S.cards = []; S.cardCharges = []; S.cardPayments = []; S.cardDues = []; S.repartos = []; S.moves = [];
    S.coverCollections = []; S.purchaseFunds = []; S.purchaseFundLog = {}; S.purchaseFundSpends = [];
    const resto = () => {
      const e = _saldosEfectos(S, new Set()).suma;
      return Object.fromEntries(S.accounts.map((a) => [a.id, Math.round(a.balance * 100) - (e.get(a.id) || 0)]));
    };
    let inicial = null;
    window.T = {
      toasts,
      fijarInicial: () => { inicial = resto(); },
      descuadre: () => Object.entries(resto()).filter(([id, v]) => v !== ((inicial || {})[id] || 0)),
      remoto: (cambio) => {
        const mio = S, base = clon(S);
        S = clon(S);
        (0, eval)('(' + cambio + ')')(S);
        const otro = S;
        S = clon(_mergeStates(base, clon(mio), otro));
      },
      // alta correcta de un movimiento (con su saldo), como lo hubiera hecho la app
      alta: (t) => { S.transactions.unshift(t); if (!t.pending) _txnSaldo(t, 1); },
      editar: (id, campos) => {
        const t = S.transactions.find((x) => x.id === id);
        if (!t.pending) _txnSaldo(t, -1);
        Object.assign(t, campos);
        if (!t.pending) _txnSaldo(t, 1);
      },
      borrar: (id) => { const t = S.transactions.find((x) => x.id === id); if (!t.pending) _txnSaldo(t, -1); S.transactions = S.transactions.filter((x) => x !== t); },
    };
    renderFinanzasTab();
  }, HOY);
}
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const toasts = (page) => page.evaluate(() => T.toasts);
const leer = (page, fn) => page.evaluate((f) => JSON.parse(JSON.stringify((0, eval)('(' + f + ')')() ?? null)), String(fn));
const saldos = (page) => leer(page, () => [S.accounts.find((a) => a.id === 'a1').balance, S.accounts.find((a) => a.id === 'a2').balance]);
const cuadra = async (page) => expect(await leer(page, () => T.descuadre())).toEqual([]);
const abierta = (page, id) => expect(page.locator('#' + id)).toHaveClass(/open/);
const cerrada = (page, id) => expect(page.locator('#' + id)).not.toHaveClass(/open/);

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

test.describe('ventana: movimiento', () => {
  const guardar = (page) => page.evaluate(() => saveEditTxn());
  const t1 = (page) => leer(page, () => S.transactions.find((t) => t.id === 't1'));
  const base = { id: 't1', date: '2026-12-10', name: 'Súper', type: 'expense', amount: 100, currency: 'ARS', accountId: 'a1', category: 'food' };
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((t) => { T.fijarInicial(); T.alta({ ...t }); openEditTxn('t1'); }, base);
  });

  test('nombre cambiado acá; monto y cuenta cambiados afuera: quedan los dos y las dos cuentas cuadran', async ({ cmPage }) => {
    await cmPage.fill('#editTxnName', 'Súper chino');
    await remoto(cmPage, () => T.editar('t1', { amount: 300, accountId: 'a2' }));
    await guardar(cmPage);
    expect(await t1(cmPage)).toEqual({ ...base, name: 'Súper chino', amount: 300, accountId: 'a2' });
    expect(await saldos(cmPage)).toEqual([10000, 4700]);
    await cuadra(cmPage);
  });

  test('monto cambiado acá; cuenta y tipo cambiados afuera: revierte lo que hay ahora y aplica lo combinado', async ({ cmPage }) => {
    await cmPage.fill('#editTxnAmount', '150');
    await remoto(cmPage, () => T.editar('t1', { accountId: 'a2', type: 'income', amount: 300 }));
    await guardar(cmPage);
    expect(await t1(cmPage)).toEqual({ ...base, type: 'income', amount: 150, accountId: 'a2' });
    expect(await saldos(cmPage)).toEqual([10000, 5150]);
    await cuadra(cmPage);
  });

  test('borrado afuera: avisa, la ventana queda abierta y no toca saldos', async ({ cmPage }) => {
    await cmPage.fill('#editTxnName', 'Lo escrito');
    await remoto(cmPage, () => T.borrar('t1'));
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este movimiento se borró en el otro equipo']);
    expect(await leer(cmPage, () => S.transactions)).toEqual([]);
    expect(await saldos(cmPage)).toEqual([10000, 5000]);
    await abierta(cmPage, 'modal-edit-txn');
    await expect(cmPage.locator('#editTxnName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#editTxnAmount', '250');
    await cmPage.selectOption('#editTxnAccount', 'a2');
    await guardar(cmPage);
    expect(await t1(cmPage)).toEqual({ ...base, amount: 250, accountId: 'a2' });
    expect(await saldos(cmPage)).toEqual([10000, 4750]);
    await cerrada(cmPage, 'modal-edit-txn');
    await cuadra(cmPage);
  });

  test('«Repartir en meses» con el monto cambiado afuera: reparte el monto de ahora', async ({ cmPage }) => {
    await cmPage.check('#editRepOn');
    await cmPage.fill('#editTxnName', 'Súper del mes');
    await remoto(cmPage, () => T.editar('t1', { amount: 300, accountId: 'a2' }));
    await guardar(cmPage);
    expect(await leer(cmPage, () => S.repartos.map((r) => [r.name, r.amount, r.accountId, r.meses]))).toEqual([['Súper del mes', 300, 'a2', 3]]);
    expect(await saldos(cmPage)).toEqual([10000, 4700]);
    await cuadra(cmPage);
  });
});

test.describe('ventana: gasto cubierto por otra persona', () => {
  const guardar = (page) => page.evaluate(() => addTransaction());
  const g1 = (page) => leer(page, () => S.transactions.find((t) => t.id === 'g1'));
  const aCobrar = (page) => leer(page, () => S.accounts.find((a) => a.id === 'p1').balance);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => {
      S.accounts.push({ id: 'p1', name: 'A cobrar · Papá', type: 'prestamo', balance: 0, currency: 'ARS', icon: '🤝' });
      T.fijarInicial();
      T.alta({ id: 'g1', date: '2026-12-10', name: 'Nafta', type: 'cover', amount: 100, currency: 'ARS', accountId: 'a1', category: '',
        cover: { accountId: 'p1', who: 'Papá', periods: [{ month: '2026-12', amount: 100, collected: 0 }] } });
      openEditTxn('g1');
    });
  });

  test('nombre cambiado acá; monto y cuenta cambiados afuera: quedan y todo cuadra', async ({ cmPage }) => {
    await cmPage.fill('#txnName', 'Nafta ruta');
    await remoto(cmPage, () => { const t = S.transactions[0]; T.editar('g1', { amount: 400, accountId: 'a2', cover: { ...t.cover, periods: [{ month: '2026-12', amount: 400, collected: 0 }] } }); });
    await guardar(cmPage);
    const t = await g1(cmPage);
    expect([t.name, t.amount, t.accountId, t.cover.periods[0].amount]).toEqual(['Nafta ruta', 400, 'a2', 400]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[10000, 4600], 400]);
    await cuadra(cmPage);
  });

  test('borrado afuera: avisa y no lo recrea', async ({ cmPage }) => {
    await cmPage.fill('#txnName', 'Lo escrito');
    await remoto(cmPage, () => T.borrar('g1'));
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este gasto se borró en el otro equipo']);
    expect(await leer(cmPage, () => S.transactions)).toEqual([]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[10000, 5000], 0]);
    await abierta(cmPage, 'modal-add-txn');
    await expect(cmPage.locator('#txnName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#txnAmount', '150');
    await guardar(cmPage);
    expect((await g1(cmPage)).amount).toBe(150);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[9850, 5000], 150]);
    await cuadra(cmPage);
  });
});

test.describe('ventana: cuenta', () => {
  const guardar = (page) => page.evaluate(() => saveEditAccount());
  const a1 = (page) => leer(page, () => S.accounts.find((a) => a.id === 'a1'));
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => openEditAccount('a1'));
  });

  test('nombre cambiado acá; saldo, ícono y tipo cambiados afuera: quedan, sin marcar ajuste', async ({ cmPage }) => {
    await cmPage.fill('#editAccName', 'Banco nuevo');
    await remoto(cmPage, (s) => { Object.assign(s.accounts[0], { balance: 8000, icon: '🪙', type: 'invest' }); });
    await guardar(cmPage);
    expect(await a1(cmPage)).toEqual({ id: 'a1', name: 'Banco nuevo', type: 'invest', balance: 8000, currency: 'ARS', icon: '🪙' });
  });

  test('saldo corregido acá con nombre cambiado afuera: solo el saldo, con ajusteTs', async ({ cmPage }) => {
    await cmPage.fill('#editAccBalance', '7000');
    await remoto(cmPage, (s) => { s.accounts[0].name = 'Galicia'; });
    await guardar(cmPage);
    const a = await a1(cmPage);
    expect([a.name, a.balance, typeof a.ajusteTs]).toEqual(['Galicia', 7000, 'number']);
  });

  test('borrada afuera: avisa, la ventana queda abierta y no la recrea', async ({ cmPage }) => {
    await cmPage.fill('#editAccName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.accounts.shift(); });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Esta cuenta se borró en el otro equipo']);
    expect(await leer(cmPage, () => S.accounts.map((a) => a.id))).toEqual(['a2']);
    await abierta(cmPage, 'modal-edit-account');
    await expect(cmPage.locator('#editAccName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#editAccName', 'Otro');
    await guardar(cmPage);
    expect(await a1(cmPage)).toEqual({ id: 'a1', name: 'Otro', type: 'bank', balance: 10000, currency: 'ARS', icon: '🏦' });
    await cerrada(cmPage, 'modal-edit-account');
  });
});

test.describe('ventana: tarjeta', () => {
  const guardar = (page) => page.evaluate(() => saveCard());
  const tj = { id: 'c1', name: 'Visa', limit: 1000, closeDay: 20, dueDay: 5, openingUsed: 100 };
  const cards = (page) => leer(page, () => S.cards);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((c) => { S.cards = [{ ...c }]; openCardModal('c1'); }, tj);
  });

  test('nombre cambiado acá; límite, cierre, Plan Z y lo usado cambiados afuera: quedan', async ({ cmPage }) => {
    await cmPage.fill('#cardName', 'Visa oro');
    await remoto(cmPage, (s) => { Object.assign(s.cards[0], { limit: 2000, closeDay: 25, planZ: true, openingUsed: 400 }); });
    await guardar(cmPage);
    expect(await cards(cmPage)).toEqual([{ ...tj, name: 'Visa oro', limit: 2000, closeDay: 25, planZ: true, openingUsed: 400 }]);
  });

  test('borrada afuera: avisa, la ventana queda abierta y no la recrea', async ({ cmPage }) => {
    await cmPage.fill('#cardName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.cards = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Esta tarjeta se borró en el otro equipo']);
    expect(await cards(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-card');
    await expect(cmPage.locator('#cardName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#cardLimit', '1500');
    await guardar(cmPage);
    expect(await cards(cmPage)).toEqual([{ ...tj, limit: 1500 }]);
    await cerrada(cmPage, 'modal-card');
  });
});

test.describe('ventana: compra con tarjeta', () => {
  const guardar = (page) => page.evaluate(() => addTransaction());
  const compras = (page) => leer(page, () => S.cardCharges);
  const gastos = (page) => leer(page, () => S.transactions.filter((t) => t.cardChargeId).map((t) => [t.name, t.amount]));
  const compra = { id: 'ch1', cardId: 'c1', date: '2026-12-10', amount: 100, mode: 'now1', category: 'food', name: 'Tele' };
  async function abrir(page, extra = {}) {
    await preparar(page);
    await page.evaluate((ch) => {
      S.cards = [{ id: 'c1', name: 'Visa', limit: 100000, closeDay: 20, dueDay: 5, openingUsed: 0 }];
      T.fijarInicial();
      S.cardCharges = [ch];
      if (ch.mode === 'advance') S.accounts.find((a) => a.id === ch.toAccountId).balance += ch.amount;
      if (ch.refund) _addRefund(S.cardCharges[0], ch.name, ch.date);
      materializeCardExpenses();
      openEditCardCharge('ch1');
    }, { ...compra, ...extra });
  }

  test('nombre cambiado acá; monto y categoría cambiados afuera: quedan, y su gasto también', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.fill('#txnName', 'Tele nueva');
    await remoto(cmPage, (s) => { Object.assign(s.cardCharges[0], { amount: 300, category: 'home' }); });
    await guardar(cmPage);
    expect(await compras(cmPage)).toEqual([{ ...compra, name: 'Tele nueva', amount: 300, category: 'home' }]);
    expect(await gastos(cmPage)).toEqual([['Tele nueva', 300]]);
    await cerrada(cmPage, 'modal-add-txn');
  });

  test('monto cambiado acá; cuotas y nombre cambiados afuera: quedan', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.fill('#txnAmount', '600');
    await remoto(cmPage, (s) => { Object.assign(s.cardCharges[0], { mode: 'nowInst', installments: 3, name: 'Tele 3 cuotas' }); });
    await guardar(cmPage);
    expect(await compras(cmPage)).toEqual([{ ...compra, amount: 600, mode: 'nowInst', installments: 3, name: 'Tele 3 cuotas' }]);
  });

  test('adelanto: cuenta de destino cambiada afuera y monto cambiado acá: las dos cuentas cuadran', async ({ cmPage }) => {
    await abrir(cmPage, { mode: 'advance', toAccountId: 'a1', category: '' });
    await cmPage.fill('#txnAmount', '250');
    await remoto(cmPage, (s) => { s.cardCharges[0].toAccountId = 'a2'; s.accounts[0].balance -= 100; s.accounts[1].balance += 100; });
    await guardar(cmPage);
    expect((await compras(cmPage))[0].toAccountId).toBe('a2');
    expect(await saldos(cmPage)).toEqual([10000, 5250]);
  });

  test('con reintegro: monto cambiado acá y destino afuera: el reintegro sigue al monto y a la cuenta', async ({ cmPage }) => {
    await abrir(cmPage, { refund: { pct: 10, amount: 10, accountId: 'a1', txnId: '' } });
    await cmPage.fill('#txnAmount', '200');
    await remoto(cmPage, () => { _removeRefundOf('ch1'); S.cardCharges[0].refund.accountId = 'a2'; _addRefund(S.cardCharges[0], 'Tele', '2026-12-10'); });
    await guardar(cmPage);
    const r = (await compras(cmPage))[0].refund;
    expect([r.pct, r.amount, r.accountId]).toEqual([10, 20, 'a2']);
    expect(await saldos(cmPage)).toEqual([10000, 5020]);
    await cuadra(cmPage);
  });

  test('borrada afuera: avisa, la ventana queda abierta y no la recrea', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.fill('#txnName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.cardCharges = []; s.transactions = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Esta compra se borró en el otro equipo']);
    expect(await compras(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-add-txn');
    await expect(cmPage.locator('#txnName')).toHaveValue('Lo escrito');
  });

  test('sacarla de la tarjeta: conserva el nombre cambiado afuera; borrada afuera avisa y no crea el gasto', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.selectOption('#txnAccount', 'a1');
    await remoto(cmPage, (s) => { Object.assign(s.cardCharges[0], { name: 'Tele del living', amount: 300 }); });
    await guardar(cmPage);
    expect(await leer(cmPage, () => S.transactions.map((t) => [t.name, t.amount, t.accountId]))).toEqual([['Tele del living', 300, 'a1']]);
    await cuadra(cmPage);
    await cmPage.evaluate(() => { S.cardCharges = [{ id: 'ch2', cardId: 'c1', date: '2026-12-10', amount: 5, mode: 'now1', category: 'food', name: 'Otra' }]; openEditCardCharge('ch2'); });
    await cmPage.selectOption('#txnAccount', 'a1');
    await remoto(cmPage, (s) => { s.cardCharges = []; });
    await guardar(cmPage);
    expect((await toasts(cmPage)).at(-1)).toBe('Esta compra se borró en el otro equipo');
    expect(await leer(cmPage, () => S.transactions.length)).toBe(1);
    await abierta(cmPage, 'modal-add-txn');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await abrir(cmPage);
    await cmPage.fill('#txnAmount', '150');
    await guardar(cmPage);
    expect(await compras(cmPage)).toEqual([{ ...compra, amount: 150 }]);
    expect(await gastos(cmPage)).toEqual([['Tele', 150]]);
  });
});

const fondo = { id: 'f1', name: 'Viaje', emoji: '✈', monthlyAmount: 1000, accountId: 'a1', condition: null, createdMonth: '2099-01' };

test.describe('ventana: fondo', () => {
  const guardar = (page) => page.evaluate(() => saveFund());
  const fondos = (page) => leer(page, () => S.purchaseFunds);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((f) => { S.purchaseFunds = [{ ...f }]; openFundModal('f1'); }, fondo);
  });

  test('nombre cambiado acá; monto, cuenta y condición cambiados afuera: quedan', async ({ cmPage }) => {
    await cmPage.fill('#fundName', 'Viaje largo');
    const condition = { type: 'habito', section: 'salud', habitId: 'h9', threshold: 60 };
    await remoto(cmPage, (s) => { Object.assign(s.purchaseFunds[0], { monthlyAmount: 2000, accountId: 'a2', condition: { type: 'habito', section: 'salud', habitId: 'h9', threshold: 60 } }); });
    await guardar(cmPage);
    expect(await fondos(cmPage)).toEqual([{ ...fondo, name: 'Viaje largo', monthlyAmount: 2000, accountId: 'a2', condition }]);
  });

  test('borrado afuera: avisa, la ventana queda abierta y no lo recrea', async ({ cmPage }) => {
    await cmPage.fill('#fundName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.purchaseFunds = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este fondo se borró en el otro equipo']);
    expect(await fondos(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-fund');
    await expect(cmPage.locator('#fundName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#fundAmount', '1500');
    await guardar(cmPage);
    expect(await fondos(cmPage)).toEqual([{ ...fondo, monthlyAmount: 1500 }]);
    await cerrada(cmPage, 'modal-fund');
  });
});

test.describe('ventana: compra contra un fondo', () => {
  const guardar = (page) => page.evaluate(() => saveFundSpend());
  const sp = { id: 's1', fundId: 'f1', date: '2026-12-10', desc: 'Pasaje', amount: 100 };
  const compras = (page) => leer(page, () => S.purchaseFundSpends);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(({ sp }) => {
      S.purchaseFunds = [{ id: 'f1', name: 'Viaje', emoji: '✈', monthlyAmount: 1000, accountId: 'a1', condition: null, createdMonth: '2099-01' }];
      S.purchaseFundLog = { f1: { '2026-11': { credited: 5000 } } };
      S.purchaseFundSpends = [{ ...sp }];
      openFundSpend('f1', 's1');
    }, { sp });
  });

  test('descripción cambiada acá; monto y fecha cambiados afuera: quedan, con el mismo id', async ({ cmPage }) => {
    await cmPage.fill('#fundSpendDesc', 'Pasaje ida');
    await remoto(cmPage, (s) => { Object.assign(s.purchaseFundSpends[0], { amount: 300, date: '2026-12-12' }); });
    await guardar(cmPage);
    expect(await compras(cmPage)).toEqual([{ ...sp, desc: 'Pasaje ida', amount: 300, date: '2026-12-12' }]);
  });

  test('borrada afuera: avisa, la ventana queda abierta y no la recrea', async ({ cmPage }) => {
    await cmPage.fill('#fundSpendDesc', 'Lo escrito');
    await remoto(cmPage, (s) => { s.purchaseFundSpends = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Esta compra se borró en el otro equipo']);
    expect(await compras(cmPage)).toEqual([]);
    await abierta(cmPage, 'modal-fund-spend');
    await expect(cmPage.locator('#fundSpendDesc')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#fundSpendAmount', '150');
    await guardar(cmPage);
    expect(await compras(cmPage)).toEqual([{ ...sp, amount: 150 }]);
    await cerrada(cmPage, 'modal-fund-spend');
  });
});
