// Plata de los fondos automáticos: un objetivo trimestral acredita una sola vez, y lo decidido a mano en dos equipos sobre el
// mismo fondo y mes queda entero (registro del mes, gasto y saldo juntos) en los dos órdenes. Datos inventados.
'use strict';
const { test, expect, waitForBoot } = require('./support/fixtures');

test.beforeEach(async ({ cmPage: page }) => {
  await page.clock.install({ time: new Date(2027, 6, 5, 9, 0, 0) });
  await page.reload(); await waitForBoot(page);
  await page.evaluate(() => {
    window.saveState = () => {}; window.showToast = () => {}; window.confirm = () => true; window._syncEv = () => {};
    const fabrica = JSON.parse(JSON.stringify(S));
    window.X = {
      base: fondos => Object.assign(JSON.parse(JSON.stringify(fabrica)), {
        accounts: [{ id: 'mp', name: 'Cuenta', type: 'bank', balance: 100000, currency: 'ARS', icon: '🏦' }],
        transactions: [], moves: [], cards: [], cardCharges: [], cardPayments: [], cardDues: [], repartos: [], coverCollections: [], purchaseFundLog: {}, purchaseFundSpends: [],
        habitTrackers: { vida: [], finanzas: [], conocimiento: [], ia: [], salud: [] }, monthlyGoals: {},
        quarterlyObjectives: { activePeriod: 't2-2027', periods: [{ id: 't4-2026', label: 'T4 2026', objectives: [{ id: 'q4', text: 'x', done: true }] },
          { id: 't1-2027', label: 'T1 2027', objectives: [{ id: 'q1', text: 'y', done: true }] }] },
        purchaseFunds: fondos,
      }),
      fondo: (id, condition, createdMonth) => ({ id, name: id, emoji: '', monthlyAmount: 100, accountId: 'mp', createdMonth, condition }),
    };
  });
});

test('el fondo de un objetivo trimestral acredita solo al cierre de ese trimestre', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const tri = (periodKey, goalId) => ({ type: 'objetivo', scope: 'trimestral', periodKey, goalId });
    S = X.base([X.fondo('viejo', tri('t4-2026', 'q4'), '2026-10'), X.fondo('nuevo', tri('t1-2027', 'q1'), '2026-10')]);
    pfCatchUp(); pfCatchUp();
    const meses = f => Object.entries(S.purchaseFundLog[f] || {}).filter(([, e]) => e.credited > 0).map(([m, e]) => `${m}:${e.credited}`);
    return { viejo: meses('viejo'), nuevo: meses('nuevo'), saldo: S.accounts[0].balance, etiqueta: _pfTagInfo(S.purchaseFunds[0]).txt };
  });
  expect(r).toEqual({ viejo: ['2026-12:300'], nuevo: ['2027-03:300'], saldo: 99400, etiqueta: expect.stringMatching(/Diciembre 2026/) });
  expect(consoleErrors).toEqual([]);
});
