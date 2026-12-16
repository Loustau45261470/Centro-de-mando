// Semilla inventada (solo en memoria) para las piezas de Finanzas de la vara T2. Mes de referencia: diciembre 2026, día 15.
'use strict';
const HOY = '2026-12-15', MES = '2026-12';
async function sembrar(page, opts = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  await page.evaluate(({ hoy, mes, opts }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'bco', name: 'Banco Galicia', type: 'bank', balance: 1300000, currency: 'ARS', icon: '🏦' },
      { id: 'efe', name: 'Efectivo', type: 'cash', balance: 200000, currency: 'ARS', icon: '💵' },
    ];
    S.cards = opts.sinTarjetas ? [] : [
      { id: 'vis', name: 'Visa Galicia', limit: 1500000, closeDay: 18, dueDay: 28, openingUsed: 456000, payAccountId: 'bco' },
      { id: 'mas', name: 'Master BBVA', limit: 800000, closeDay: 26, dueDay: 6, openingUsed: 610000, payAccountId: 'bco' },
    ];
    S.cardCharges = [{ id: 'c1', cardId: 'vis', date: '2026-12-10', amount: 186000, mode: 'now1', installments: 1, name: 'Zapatillas' }]; S.cardPayments = []; S.moves = []; S.nwHistory = []; S.accountHistory = [];
    const gastos = opts.sinGastos ? [] : [['Súper', 'study', 168000], ['Casa', 'home', 240000], ['Salidas', 'friends', 96000], ['Salud', 'health', 62000], ['Taxi', 'ai', 41000]];
    S.transactions = [{ id: 'in1', date: mes + '-01', name: 'Salario', type: 'income', amount: 1450000, currency: 'ARS', accountId: 'bco', category: 'salary' }]
      .concat(gastos.map((g, i) => ({ id: 'g' + i, date: mes + '-' + String(2 + i * 2).padStart(2, '0'), name: g[0], type: 'expense', amount: g[2], currency: 'ARS', accountId: 'bco', category: g[1] })));
    S.budgets = opts.sinPresupuesto ? {} : { [mes]: { fixed: [], reserved: [
      { id: 'r1', name: 'Súper', category: 'study', amount: 300000 }, { id: 'r2', name: 'Casa', category: 'home', amount: 260000 },
      { id: 'r3', name: 'Salidas', category: 'friends', amount: 120000 }, { id: 'r4', name: 'Salud', category: 'health', amount: 50000 },
      { id: 'r5', name: 'Transporte', category: 'ai', amount: 305000 } ] } };
    S.wishlist = [
      { id: 'w1', name: 'Bici de ruta', amount: 1350000, currency: 'ARS', category: 'sport', priority: 'high', score: 5 },
      { id: 'w2', name: 'Monitor 27 pulgadas', amount: 420000, currency: 'ARS', category: 'tech', priority: 'normal', score: 4 },
      { id: 'w3', name: 'Zapatillas de trail', amount: 140, currency: 'USD', category: 'sport', priority: 'low', score: 2 } ];
    S.finObjectives = [
      { id: 'o1', date: '07/25', label: 'Julio', real: 1100000, expected: 1000000 },
      { id: 'o2', date: '01/26', label: 'Enero', real: 2900000, expected: 2600000 },
      { id: 'o3', date: '07/26', label: 'Julio', real: 4800000, expected: 6000000 },
      { id: 'o4', date: '01/27', label: 'Enero', real: null, expected: 10000000 } ];
    S.reminders = S.reminders || {};
    budgetActiveMonth = null; budgetActiveYear = null;
    renderFinanzasTab();
  }, { hoy: HOY, mes: MES, opts });
}
module.exports = { sembrar, HOY, MES };
