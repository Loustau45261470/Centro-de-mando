// T97 y T104 por el camino real de guardado (_fbDoSave y red de bajas activas): lo apartado no lo repone la red. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const nube = page => page.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
const eventos = page => page.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').map(e => e.tipo));

test('el otro equipo guardó antes su débito automático y el gasto del mes de una compra que acá se borró', async ({ cmPage: p }) => {
  await idle(p);
  await p.evaluate(() => {
    window.getActiveDate = () => '2026-11-20';
    window.confirm = () => true;
    S.accounts = [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }];
    S.cards = [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'a' }];
    S.cardCharges = [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Uno' },
      { id: 'c2', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'deferred', installments: 3, consumeMonths: 3, name: 'Dos' }];
    S.cardPayments = []; S.cardDues = []; S.transactions = []; S.repartos = []; S.purchaseFunds = [];
    materializeCardExpenses();
    saveState();
  });
  await idle(p);
  expect((await nube(p)).transactions.map(t => t.id).sort()).toEqual(['cc:c1:2026-11', 'cc:c2:2026-11']);
  await p.evaluate(async () => {
    localStorage.setItem('_syncEvents', '[]');
    const enNube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    // Acá (sin haber visto lo del otro): pago adelantado a mano y borrado de la compra 2.
    window.getActiveDate = () => '2026-12-08';
    openCardPaymentModal('v');
    document.getElementById('ccPayAmount').value = '100';
    document.getElementById('ccPayAccount').value = 'a';
    saveCardPayment();
    deleteCardCharge('c2');
    // El otro equipo, sin ver nada de esto, abre el día del vencimiento y guarda primero.
    window.getActiveDate = () => '2026-12-10';
    const otro = autoRehacer(JSON.parse(JSON.stringify(enNube)));
    window._otroHizo = { pagos: otro.cardPayments.map(x => x.id), movs: otro.transactions.map(t => t.id) };
    window.getActiveDate = () => '2026-12-12';
    await _DOC().set({ state: JSON.stringify(otro), _savedAt: Date.now() + 5000, _wid: 'tel-1', _dev: 'Celular' });
  });
  const otro = await p.evaluate(() => window._otroHizo);
  expect(otro.pagos).toEqual(['auto:v:2026-12-10']);
  expect(otro.movs).toContain('cc:c2:2026-12');
  await p.evaluate(() => _fbDoSave());
  await idle(p);
  const ver = async () => {
    const n = await nube(p);
    return { saldo: n.accounts[0].balance, pagos: n.cardPayments.map(x => [x.kind, x.amount]), compras: n.cardCharges.map(c => c.id), movs: n.transactions.map(t => t.id) };
  };
  const esperado = { saldo: 900, pagos: [['manual', 100]], compras: ['c1'], movs: ['cc:c1:2026-11'] };
  expect(await ver()).toEqual(esperado);
  // Un guardado más: nada vuelve y la red no frena nada.
  await p.evaluate(() => { saveState(); });
  await idle(p);
  expect(await ver()).toEqual(esperado);
  const ev = await eventos(p);
  expect(ev).not.toContain('bajas-frenadas');
  expect(ev).not.toContain('automaticos-error');
});
