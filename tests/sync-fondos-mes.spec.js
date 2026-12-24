// T23: al cambiar de mes, los dos equipos acreditaban el mismo fondo con ids al azar: quedaban dos gastos «Fondo: X».
'use strict';
const { test, expect } = require('./support/fixtures');

test('los dos equipos acreditan el mes cerrado sin verse: queda un solo gasto y el saldo baja una vez', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const hoy = new Date(), mes = _pfMonthKey(hoy), previo = _pfMonthKey(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1));
    S.accounts = [{ id: 'c1', name: 'Caja', balance: 1000, currency: 'ARS' }];
    S.transactions = [];
    S.purchaseFunds = [{ id: 'f1', name: 'Viaje', monthlyAmount: 100, amount: 100, accountId: 'c1', createdMonth: previo, condition: null }];
    S.purchaseFundLog = {};
    const base = JSON.parse(JSON.stringify(S)), copia = () => JSON.parse(JSON.stringify(S));
    const equipo = () => { S = JSON.parse(JSON.stringify(base)); pfCatchUp(); return copia(); };
    const A = equipo(), B = equipo(), m = _mergeStates(base, A, B);
    S = m; pfCatchUp(); pfCatchUp();
    const t = S.transactions.filter(x => /^Fondo: /.test(x.name)), log = S.purchaseFundLog.f1[previo];
    const uno = { n: t.length, monto: t[0].amount, saldo: S.accounts[0].balance, apunta: log.txnId === t[0].id, mesActual: S.purchaseFundLog.f1[mes] };
    // el registro del mes se perdió pero el gasto está: no se vuelve a debitar
    S.purchaseFundLog = {}; pfCatchUp();
    return { uno, sinRegistro: [S.transactions.length, S.accounts[0].balance, S.purchaseFundLog.f1[previo].credited] };
  });
  expect(r.uno.monto).toBeGreaterThan(0);
  expect(r.uno).toEqual({ n: 1, monto: r.uno.monto, saldo: 1000 - r.uno.monto, apunta: true, mesActual: undefined });
  expect(r.sinRegistro).toEqual([1, 1000 - r.uno.monto, r.uno.monto]);
  expect(consoleErrors).toEqual([]);
});

test('el fondo tiene otra cuenta en cada equipo: cada débito queda con su gasto, en los dos órdenes', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const hoy = new Date(), previo = _pfMonthKey(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1));
    S.accounts = [{ id: 'c1', name: 'Caja', balance: 1000, currency: 'ARS' }, { id: 'c2', name: 'Banco', balance: 1000, currency: 'ARS' }];
    S.transactions = [];
    S.purchaseFunds = [{ id: 'f1', name: 'Viaje', monthlyAmount: 100, amount: 100, accountId: 'c1', createdMonth: previo, condition: null }];
    S.purchaseFundLog = {};
    const base = JSON.parse(JSON.stringify(S));
    const equipo = cta => { S = JSON.parse(JSON.stringify(base)); S.purchaseFunds[0].accountId = cta; pfCatchUp(); return JSON.parse(JSON.stringify(S)); };
    const cuadra = m => { S = m; pfCatchUp(); return S.accounts.map(a => a.balance + S.transactions.filter(t => t.accountId === a.id).reduce((s, t) => s + t.amount, 0)); };
    const out = [];
    [['c2', 'c1'], ['', 'c1']].forEach(([x, y]) => {
      const A = equipo(x), B = equipo(y), c = o => JSON.parse(JSON.stringify(o));
      out.push(cuadra(_mergeStates(base, c(A), c(B))), cuadra(_mergeStates(base, c(B), c(A))));
    });
    return out;
  });
  expect(r).toEqual([[1000, 1000], [1000, 1000], [1000, 1000], [1000, 1000]]);
  expect(consoleErrors).toEqual([]);
});
