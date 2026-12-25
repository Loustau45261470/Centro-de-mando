// Ventanas de edición que mueven saldos cuando entra un cambio del otro equipo con la ventana abierta: se aplica solo lo cambiado en
// la ventana, el saldo sigue siendo inicial + efectos de los registros, y si el registro se borró afuera se avisa sin recrearlo.
// Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-20';

// T.remoto(cambio): el otro equipo hace `cambio` sobre su copia (con las funciones de la app, sobre S) y S queda combinado con
// _mergeStates de verdad (se reemplaza entero). T.descuadre(): cuentas cuyo saldo dejó de ser inicial + efectos.
async function preparar(page) {
  // El arranque deja un guardado en espera (2 s). Si sale a mitad de la prueba, la red de bajas ve que faltan los datos de ejemplo que acá
  // se reemplazan y los repone. Con la carga terminada y ningún guardado en vuelo, se cancela el que espera y se aísla la sync.
  await page.waitForFunction(() => {
    if (!_estadoCargado || _fbSaveInProgress) return false;
    clearTimeout(_fbSaveTid); _fbSaveTid = null;
    window._fbSave = () => {}; window._fbDoSave = async () => {};
    return true;
  });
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

  test('pasado a gasto cubierto afuera: no guarda ni mueve saldos, abre la ventana de gasto cubierto', async ({ cmPage }) => {
    await cmPage.fill('#editTxnAmount', '250');
    await remoto(cmPage, (s) => {
      s.accounts.push({ id: 'p1', name: 'A cobrar · Papá', type: 'prestamo', balance: 0, currency: 'ARS', icon: '🤝' });
      const t = S.transactions[0];
      Object.assign(t, { type: 'cover', category: '', cover: { accountId: 'p1', who: 'Papá', periods: [{ month: '2026-12', amount: 100, collected: 0 }] } });
      _coverApply(t);
    });
    const antes = await leer(cmPage, () => [S.accounts, S.transactions]);
    await guardar(cmPage);
    expect(await leer(cmPage, () => [S.accounts, S.transactions])).toEqual(antes);
    await cuadra(cmPage);
    await cerrada(cmPage, 'modal-edit-txn');
    await abierta(cmPage, 'modal-add-txn');
    await expect(cmPage.locator('#txnAmount')).toHaveValue('100');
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

  const AVISO_CAMBIADO = 'Este gasto cambió en el otro equipo: cerrá la ventana y volvé a abrirlo';
  for (const destildado of [false, true]) {
    test(`pasado a gasto común afuera, casilla ${destildado ? 'destildada' : 'tildada'}: avisa y no guarda nada`, async ({ cmPage }) => {
      await cmPage.fill('#txnName', 'Lo escrito');
      if (destildado) await cmPage.uncheck('#ccChCover');
      await remoto(cmPage, () => { const t = S.transactions[0]; _coverRevert(t); t.type = 'expense'; delete t.cover; });
      const antes = await leer(cmPage, () => [S.accounts, S.transactions]);
      await guardar(cmPage);
      expect(await toasts(cmPage)).toEqual([AVISO_CAMBIADO]);
      expect(await leer(cmPage, () => [S.accounts, S.transactions])).toEqual(antes);
      expect(await aCobrar(cmPage)).toBe(0);
      await cuadra(cmPage);
      await abierta(cmPage, 'modal-add-txn');
      await expect(cmPage.locator('#txnName')).toHaveValue('Lo escrito');
    });
  }

  test('nombre cambiado acá; monto y cuenta cambiados afuera: quedan y todo cuadra', async ({ cmPage }) => {
    await cmPage.fill('#txnName', 'Nafta ruta');
    await remoto(cmPage, () => { const t = S.transactions[0]; T.editar('g1', { amount: 400, accountId: 'a2', cover: { ...t.cover, periods: [{ month: '2026-12', amount: 400, collected: 0 }] } }); });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Gasto actualizado']);   // si no guardó, que se vea el motivo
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

  // Destildar «la cubre otra persona» convierte ESE gasto en uno común (antes caía en el alta y quedaban los dos).
  const movs = (page) => leer(page, () => S.transactions.map((t) => [t.id, t.type, t.name, t.amount, t.accountId, !!t.cover, t.date]));

  test('destildado: queda un solo gasto común, con el mismo id y fecha, y la deuda se va', async ({ cmPage }) => {
    await cmPage.uncheck('#ccChCover');
    await guardar(cmPage);
    expect(await movs(cmPage)).toEqual([['g1', 'expense', 'Nafta', 100, 'a1', false, '2026-12-10']]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[9900, 5000], 0]);
    await cerrada(cmPage, 'modal-add-txn');
    await cuadra(cmPage);
  });

  test('destildado con monto y cuenta cambiados afuera: usa los de ahora', async ({ cmPage }) => {
    await cmPage.uncheck('#ccChCover');
    await cmPage.fill('#txnName', 'Nafta mía');
    await remoto(cmPage, () => { const t = S.transactions[0]; T.editar('g1', { amount: 400, accountId: 'a2', cover: { ...t.cover, periods: [{ month: '2026-12', amount: 400, collected: 0 }] } }); });
    await guardar(cmPage);
    expect(await movs(cmPage)).toEqual([['g1', 'expense', 'Nafta mía', 400, 'a2', false, '2026-12-10']]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[10000, 4600], 0]);
    await cuadra(cmPage);
  });

  test('destildado y borrado afuera: avisa y no lo recrea', async ({ cmPage }) => {
    await cmPage.uncheck('#ccChCover');
    await remoto(cmPage, () => T.borrar('g1'));
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este gasto se borró en el otro equipo']);
    expect(await movs(cmPage)).toEqual([]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[10000, 5000], 0]);
    await abierta(cmPage, 'modal-add-txn');
  });

  test('destildado con un dato que no pasa: el gasto cubierto queda como estaba', async ({ cmPage }) => {
    await cmPage.uncheck('#ccChCover');
    await cmPage.fill('#txnName', '');
    await guardar(cmPage);
    expect(await movs(cmPage)).toEqual([['g1', 'cover', 'Nafta', 100, 'a1', true, '2026-12-10']]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[9900, 5000], 100]);
    await cuadra(cmPage);
  });

  test('«Repartir en meses» o pasarlo a una tarjeta desde esta ventana: no crea un segundo registro', async ({ cmPage }) => {
    await cmPage.uncheck('#ccChCover');
    await cmPage.check('#txnRepOn');
    await guardar(cmPage);
    await cmPage.evaluate(() => {
      S.cards = [{ id: 'c1', name: 'Visa', limit: 100000, used: 0, closingDay: 25, dueDay: 5 }];
      closeModal('modal-add-txn'); openEditTxn('g1');
      fillTxnPaymentSelect('card:c1'); onTxnPaymentChange();
    });
    await guardar(cmPage);
    // Con la casilla tildada, pasar a dólares tampoco convierte ni duplica.
    await cmPage.evaluate(() => {
      S.accounts.push({ id: 'u1', name: 'Dólares', type: 'bank', balance: 0, currency: 'USD', icon: '💵' });
      closeModal('modal-add-txn'); openEditTxn('g1');
      fillTxnPaymentSelect('u1'); document.getElementById('txnCurrency').value = 'USD'; onTxnPaymentChange();
    });
    await guardar(cmPage);
    expect(await movs(cmPage)).toEqual([['g1', 'cover', 'Nafta', 100, 'a1', true, '2026-12-10']]);
    expect(await leer(cmPage, () => [S.repartos.length, S.cardCharges.length])).toEqual([0, 0]);
    expect([await saldos(cmPage), await aCobrar(cmPage)]).toEqual([[9900, 5000], 100]);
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

  // Sacarla de la tarjeta con plata cambiada afuera: monto, descuento y reintegro que acá no se tocaron son los de ahora.
  const mil = { amount: 1000 }, con10 = { amount: 900, discountPct: 10, amountOriginal: 1000 };
  const reint = { amount: 1000, refund: { pct: 10, amount: 100, accountId: 'a1', txnId: '' } };
  const sacar = async (page, cambio) => {
    await page.selectOption('#txnAccount', 'a1');
    await remoto(page, cambio);
    await guardar(page);
  };
  // [gasto, descuento, total antes del descuento, [% de reintegro, monto, cuenta]]
  const comun = (page) => leer(page, () => S.transactions.filter((t) => !t.refundOf)
    .map((t) => [t.amount, t.discountPct || 0, t.amountOriginal || 0, t.refund ? [t.refund.pct, t.refund.amount, t.refund.accountId] : null]));
  const casos = [
    ['descuento puesto afuera', mil, (s) => { Object.assign(s.cardCharges[0], { amount: 900, discountPct: 10, amountOriginal: 1000 }); }, [900, 10, 1000, null], [9100, 5000]],
    ['descuento quitado afuera', con10, (s) => { const c = s.cardCharges[0]; c.amount = 1000; delete c.discountPct; delete c.amountOriginal; }, [1000, 0, 0, null], [9000, 5000]],
    ['reintegro puesto afuera', mil, () => { S.cardCharges[0].refund = { pct: 20, amount: 200, accountId: 'a2', txnId: '' }; _addRefund(S.cardCharges[0], 'Tele', '2026-12-10'); }, [1000, 0, 0, [20, 200, 'a2']], [9000, 5200]],
    ['reintegro cambiado afuera', reint, () => { _removeRefundOf('ch1'); S.cardCharges[0].refund = { pct: 20, amount: 200, accountId: 'a2', txnId: '' }; _addRefund(S.cardCharges[0], 'Tele', '2026-12-10'); }, [1000, 0, 0, [20, 200, 'a2']], [9000, 5200]],
    ['reintegro quitado afuera', reint, () => { _removeRefundOf('ch1'); delete S.cardCharges[0].refund; }, [1000, 0, 0, null], [9000, 5000]],
    ['reintegro cambiado por descuento afuera', reint, () => { _removeRefundOf('ch1'); const c = S.cardCharges[0]; delete c.refund; Object.assign(c, { amount: 900, discountPct: 10, amountOriginal: 1000 }); }, [900, 10, 1000, null], [9100, 5000]],
    ['sin cambios afuera, con reintegro', reint, () => {}, [1000, 0, 0, [10, 100, 'a1']], [9100, 5000]],
    ['sin cambios afuera, con descuento', con10, () => {}, [900, 10, 1000, null], [9100, 5000]],
  ];
  for (const [nombre, extra, cambio, gasto, quedan] of casos) {
    test(`sacarla de la tarjeta, ${nombre}: el gasto común sale con lo de ahora`, async ({ cmPage }) => {
      await abrir(cmPage, extra);
      await sacar(cmPage, cambio);
      expect(await comun(cmPage)).toEqual([gasto]);
      expect(await compras(cmPage)).toEqual([]);
      expect(await saldos(cmPage)).toEqual(quedan);
      await cuadra(cmPage);
    });
  }

  test('sacarla de la tarjeta, monto cambiado acá y reintegro afuera: quedan los dos', async ({ cmPage }) => {
    await abrir(cmPage, reint);
    await cmPage.fill('#txnAmount', '2000');
    await sacar(cmPage, () => { _removeRefundOf('ch1'); S.cardCharges[0].refund = { pct: 20, amount: 200, accountId: 'a2', txnId: '' }; _addRefund(S.cardCharges[0], 'Tele', '2026-12-10'); });
    expect(await comun(cmPage)).toEqual([[2000, 0, 0, [20, 400, 'a2']]]);
    expect(await saldos(cmPage)).toEqual([8000, 5400]);
    await cuadra(cmPage);
  });

  // Descuento y reintegro no van juntos: si uno se puso acá y el otro afuera, monto, descuento y reintegro son los de la ventana.
  const ponerAca = async (page, clase) => {
    await page.click('#txnDiscount button[data-pct="10"]');
    await page.click(`#txnDiscKind button[data-kind="${clase}"]`);
    if (clase === 'refund') await page.selectOption('#txnRefundAcc', 'a1');
  };
  const plata = async (page) => (await compras(page)).map((c) => [c.amount, c.discountPct || 0, c.amountOriginal || 0, c.refund ? [c.refund.pct, c.refund.amount, c.refund.accountId] : null]);

  test('reintegro puesto acá y descuento puesto afuera: queda solo el reintegro de acá', async ({ cmPage }) => {
    await abrir(cmPage, { amount: 1000 });
    await ponerAca(cmPage, 'refund');
    await remoto(cmPage, (s) => { Object.assign(s.cardCharges[0], { amount: 900, discountPct: 10, amountOriginal: 1000 }); });
    await guardar(cmPage);
    expect(await plata(cmPage)).toEqual([[1000, 0, 0, [10, 100, 'a1']]]);
    expect(await gastos(cmPage)).toEqual([['Tele', 1000]]);
    expect(await saldos(cmPage)).toEqual([10100, 5000]);
    await cuadra(cmPage);
  });

  test('descuento puesto acá y reintegro puesto afuera: queda solo el descuento de acá', async ({ cmPage }) => {
    await abrir(cmPage, { amount: 1000 });
    await ponerAca(cmPage, 'price');
    await remoto(cmPage, () => { S.cardCharges[0].refund = { pct: 20, amount: 200, accountId: 'a2', txnId: '' }; _addRefund(S.cardCharges[0], 'Tele', '2026-12-10'); });
    await guardar(cmPage);
    expect(await plata(cmPage)).toEqual([[900, 10, 1000, null]]);
    expect(await gastos(cmPage)).toEqual([['Tele', 900]]);
    expect(await saldos(cmPage)).toEqual([10000, 5000]);
    await cuadra(cmPage);
  });

  test('reintegro puesto acá y monto cambiado afuera: quedan los dos', async ({ cmPage }) => {
    await abrir(cmPage, { amount: 1000 });
    await ponerAca(cmPage, 'refund');
    await remoto(cmPage, (s) => { s.cardCharges[0].amount = 2000; });
    await guardar(cmPage);
    expect(await plata(cmPage)).toEqual([[2000, 0, 0, [10, 200, 'a1']]]);
    expect(await saldos(cmPage)).toEqual([10200, 5000]);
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

  test('condición por hábito puesta acá y «por día» afuera: queda por hábito con su monto mensual', async ({ cmPage }) => {
    await cmPage.evaluate(() => {
      document.getElementById('fundCondType').value = 'habito'; pfToggleCondFields();
      const sel = document.getElementById('fundHabitSel'); sel.add(new Option('Correr', 'salud|h9')); sel.value = 'salud|h9';
    });
    await remoto(cmPage, (s) => { Object.assign(s.purchaseFunds[0], { monthlyAmount: 0, condition: { type: 'diario', section: 'salud', habitId: 'h8', perDay: 50, milestones: [] } }); });
    await guardar(cmPage);
    const f = (await fondos(cmPage))[0];
    expect([f.condition.type, f.monthlyAmount]).toEqual(['habito', fondo.monthlyAmount]);
  });
  test('nombre cambiado acá; monto, cuenta y condición cambiados afuera: quedan', async ({ cmPage }) => {
    await cmPage.fill('#fundName', 'Viaje largo');
    const condition = { type: 'habito', section: 'salud', habitId: 'h9', threshold: 60 };
    await remoto(cmPage, (s) => { Object.assign(s.purchaseFunds[0], { monthlyAmount: 2000, accountId: 'a2', condition: { type: 'habito', section: 'salud', habitId: 'h9', threshold: 60 } }); });
    await guardar(cmPage);
    expect(await fondos(cmPage)).toEqual([{ ...fondo, name: 'Viaje largo', monthlyAmount: 2000, accountId: 'a2', condition }]);
  });

  test('pasado a «por día» afuera y monto mensual cambiado acá: queda por día, sin monto mensual', async ({ cmPage }) => {
    await cmPage.fill('#fundAmount', '1500');
    await remoto(cmPage, (s) => { Object.assign(s.purchaseFunds[0], { monthlyAmount: 0, condition: { type: 'diario', section: 'salud', habitId: 'h9', perDay: 50, milestones: [] } }); });
    await guardar(cmPage);
    expect(await fondos(cmPage)).toEqual([{ ...fondo, monthlyAmount: 0, condition: { type: 'diario', section: 'salud', habitId: 'h9', perDay: 50, milestones: [] } }]);
    await cerrada(cmPage, 'modal-fund');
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

test.describe('ventana: reparto', () => {
  const guardar = (page) => page.evaluate(() => saveReparto());
  const rep = (page) => leer(page, () => S.repartos.map((r) => [r.id, r.name, r.amount, r.accountId, r.meses]));
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => {
      T.fijarInicial();
      _repCreate({ id: 'r1', date: '2026-12-10', name: 'Seguro', amount: 300, accountId: 'a1', category: 'home', desde: '2026-12', meses: 3 });
      openReparto('r1');
    });
  });

  test('nombre cambiado acá; monto, cuenta y meses cambiados afuera: quedan y las dos cuentas cuadran', async ({ cmPage }) => {
    await cmPage.fill('#repEdName', 'Seguro auto');
    await remoto(cmPage, () => { const r = { ...S.repartos[0] }; _repRemove('r1'); _repCreate({ ...r, amount: 600, accountId: 'a2', meses: 6 }); });
    await guardar(cmPage);
    expect(await rep(cmPage)).toEqual([['r1', 'Seguro auto', 600, 'a2', 6]]);
    expect(await saldos(cmPage)).toEqual([10000, 4400]);
    expect(await leer(cmPage, () => S.transactions.map((t) => [t.name, t.amount]))).toEqual([['Seguro auto (1/6)', 100]]);
    await cuadra(cmPage);
  });

  test('borrado afuera: avisa, la ventana queda abierta y no toca saldos', async ({ cmPage }) => {
    await cmPage.fill('#repEdName', 'Lo escrito');
    await remoto(cmPage, () => { _repRemove('r1'); });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este reparto se borró en el otro equipo']);
    expect(await rep(cmPage)).toEqual([]);
    expect(await saldos(cmPage)).toEqual([10000, 5000]);
    await abierta(cmPage, 'modal-reparto');
    await expect(cmPage.locator('#repEdName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre', async ({ cmPage }) => {
    await cmPage.fill('#repEdAmount', '900');
    await guardar(cmPage);
    expect(await rep(cmPage)).toEqual([['r1', 'Seguro', 900, 'a1', 3]]);
    expect(await saldos(cmPage)).toEqual([9100, 5000]);
    await cerrada(cmPage, 'modal-reparto');
    await cuadra(cmPage);
  });
});

// 400 secuencias al azar (semilla fija) sobre movimientos, gastos cubiertos y repartos: abrir, cambio ajeno, tocar algo acá, guardar.
test('al azar: el saldo sigue siendo inicial + efectos, lo no tocado queda como afuera y lo borrado no vuelve', async ({ cmPage }) => {
  test.setTimeout(360000);   // en las máquinas lentas de GitHub pasó de 3 minutos
  await preparar(cmPage);
  const r = await cmPage.evaluate(() => {
    let sem = 7;
    const az = (n) => { sem = (sem * 1103515245 + 12345) % 2147483648; return Math.floor(sem / 2147483648 * n); };
    const uno = (l) => l[az(l.length)];
    const monto = () => (1 + az(900)) + uno([0, 0.5]);
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const ctas = () => uno(['a1', 'a2']);
    S.accounts.push({ id: 'p1', name: 'A cobrar · Papá', type: 'prestamo', balance: 0, currency: 'ARS', icon: '🤝' });
    T.fijarInicial();
    const fallas = [], n = { mov: 0, cubierto: 0, reparto: 0, borrados: 0, ajenos: 0 };
    const cubre = (t, amount) => ({ ...t.cover, periods: [{ month: '2026-12', amount, collected: 0 }] });
    for (let i = 0; i < 400; i++) {
      const clase = uno(['mov', 'mov', 'cubierto', 'reparto']); n[clase]++;
      const id = 'x' + i, amount = monto(), accountId = ctas();
      if (clase === 'reparto') _repCreate({ id, date: '2026-12-10', name: 'R', amount, accountId, category: 'home', desde: '2026-12', meses: 1 + az(4) });
      else if (clase === 'cubierto') T.alta({ id, date: '2026-12-10', name: 'G', type: 'cover', amount, currency: 'ARS', accountId, category: '', cover: { accountId: 'p1', who: 'Papá', periods: [{ month: '2026-12', amount, collected: 0 }] } });
      else T.alta({ id, date: '2026-12-10', name: 'M', type: uno(['expense', 'income']), amount, currency: 'ARS', accountId, category: '' });
      const hay = () => (clase === 'reparto' ? S.repartos.find((x) => x.id === id) : S.transactions.find((x) => x.id === id));
      if (clase === 'reparto') openReparto(id); else openEditTxn(id);
      if (clase === 'mov') set('editTxnCategory', document.getElementById('editTxnCategory').value);
      const campos = { name: az(2), amount: az(2), accountId: az(2) };
      const borra = az(8) === 0;
      let afuera = null;
      T.remoto(String(() => {}));
      const otro = { name: az(2) ? 'Ajeno' + i : null, amount: az(2) ? monto() : null, accountId: az(2) ? ctas() : null };
      const mio = S, base = JSON.parse(JSON.stringify(S));
      S = JSON.parse(JSON.stringify(S));
      const q = hay();
      const nuevos = Object.fromEntries(Object.entries(otro).filter(([, v]) => v !== null));
      if (borra) { if (clase === 'reparto') _repRemove(id); else T.borrar(id); n.borrados++; }
      else if (Object.keys(nuevos).length) {
        n.ajenos++;
        if (clase === 'reparto') { const c = { ...q, ...nuevos }; _repRemove(id); _repCreate(c); }
        else T.editar(id, clase === 'cubierto' ? { ...nuevos, cover: cubre(q, nuevos.amount || q.amount) } : nuevos);
      }
      if (az(3) === 0) T.alta({ id: 'o' + i, date: '2026-12-11', name: 'Otro', type: 'expense', amount: monto(), currency: 'ARS', accountId: ctas(), category: '' });
      const delOtro = S;
      S = JSON.parse(JSON.stringify(_mergeStates(base, JSON.parse(JSON.stringify(mio)), delOtro)));
      afuera = hay() ? JSON.parse(JSON.stringify(hay())) : null;
      const escrito = { name: 'Mio' + i, amount: monto(), accountId: ctas() };
      const pre = clase === 'reparto' ? 'repEd' : clase === 'cubierto' ? 'txn' : 'editTxn';
      const abierto = { accountId: document.getElementById(pre + 'Account').value };
      if (campos.name) set(pre + 'Name', escrito.name);
      if (campos.amount) set(pre + 'Amount', montoTxt(escrito.amount));
      if (campos.accountId) set(pre + 'Account', escrito.accountId);
      const cambioCuenta = campos.accountId && escrito.accountId !== abierto.accountId;
      const antes = JSON.stringify([S.accounts, S.transactions, S.repartos]);
      if (clase === 'reparto') saveReparto(); else if (clase === 'cubierto') addTransaction(); else saveEditTxn();
      const mal = T.descuadre();
      if (mal.length) fallas.push({ i, clase, que: 'saldo', mal });
      if (!afuera) {
        if (JSON.stringify([S.accounts, S.transactions, S.repartos]) !== antes) fallas.push({ i, clase, que: 'tocó algo borrado' });
      } else {
        const fin = hay();
        const quiero = { name: campos.name ? escrito.name : afuera.name, amount: campos.amount ? escrito.amount : afuera.amount, accountId: cambioCuenta ? escrito.accountId : afuera.accountId };
        Object.keys(quiero).forEach((k) => { if (!fin || fin[k] !== quiero[k]) fallas.push({ i, clase, que: k, fin: fin && fin[k], quiero: quiero[k] }); });
      }
      document.querySelectorAll('.modal-overlay.open').forEach((m) => closeModal(m.id));
      if (fallas.length > 5) break;
    }
    return { fallas, n };
  });
  console.log('AZAR', JSON.stringify(r.n));
  expect(r.fallas).toEqual([]);
});
