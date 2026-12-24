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
