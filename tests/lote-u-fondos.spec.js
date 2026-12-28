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

// Un fondo de junio ya acreditado por la app en los dos; después cada equipo decide sin ver al otro. Se combina en los dos órdenes,
// otra vez con la copia vieja contra el resultado y se abre Finanzas: siempre lo mismo y cerrando las cuentas.
const cruzar = (page, pasosA, pasosB, sinHora) => page.evaluate(([pa, pb, sinHora]) => {
  const clon = o => JSON.parse(JSON.stringify(o));
  S = X.base([X.fondo('f', null, '2027-06')]); pfCatchUp();
  const base = clon(S);
  const pasos = {
    anular: () => pfCancelCredit('f', '2027-06'),
    forzar: () => pfForceCredit('f', '2027-06'),
    cambiar: () => { const t = S.transactions[0]; S.accounts[0].balance += t.amount - 70; t.amount = 70; },
    borrar: () => deleteTransaction(S.transactions[0].id),
    renombrar: () => { S.transactions[0].name = 'Mi ahorro'; },
  };
  const real = Date.now;
  const equipo = lista => {
    S = clon(base);
    lista.forEach(([paso, hora]) => { Date.now = () => hora; pasos[paso](); });
    Date.now = real;
    if (sinHora) Object.values(S.purchaseFundLog.f).forEach(e => delete e.manualTs);
    return clon(S);
  };
  const A = equipo(pa), B = equipo(pb);
  const unir = (b, l, c) => { S = clon(_mergeStates(clon(b), clon(l), clon(c))); pfCatchUp(); return clon(S); };
  const ab = unir(base, A, B), ba = unir(base, B, A), otraVez = unir(base, A, ab), mas = unir(base, B, otraVez), visto = unir(A, A, ab);
  return [ab, ba, otraVez, mas, visto].map(s => ({
    fondo: s.purchaseFundLog.f['2027-06'].credited,
    gastos: s.transactions.map(t => `${t.amount} ${t.name}`),
    saldo: s.accounts[0].balance,
    repone: !!_redDeBajas(clon(B), clon(s), 'prueba') || !!_redDeBajas(clon(A), clon(s), 'prueba'),
  }));
}, [pasosA, pasosB, !!sinHora]);
const nada = { fondo: 0, gastos: [], saldo: 100000, repone: false };
const con = (monto, nombre = 'Fondo: f', fondo = monto) => ({ fondo, gastos: [`${monto} ${nombre}`], saldo: 100000 - monto, repone: false });
const todos = (r, v) => r.forEach(x => expect(x).toEqual(v));

test('uno anula y vuelve a forzar, el otro anula: gana la decisión más nueva y el gasto va con el crédito', async ({ cmPage: page, consoleErrors }) => {
  todos(await cruzar(page, [['anular', 1000], ['forzar', 2000]], [['anular', 3000]]), nada);
  todos(await cruzar(page, [['anular', 1000], ['forzar', 4000]], [['anular', 3000]]), con(100));
  expect(consoleErrors).toEqual([]);
});

test('sin hora guardada gana el que acredita, sin importar el orden', async ({ cmPage: page }) => {
  todos(await cruzar(page, [['anular', 1000], ['forzar', 2000]], [['anular', 3000]], true), con(100));
});

test('anular contra cambiar el monto, borrar o renombrar el gasto: nunca queda un gasto sin crédito', async ({ cmPage: page, consoleErrors }) => {
  todos(await cruzar(page, [['anular', 1000]], [['cambiar', 0]]), con(70, 'Fondo: f', 100));
  todos(await cruzar(page, [['anular', 1000]], [['borrar', 0]]), nada);
  todos(await cruzar(page, [['anular', 1000]], [['renombrar', 0]]), nada);
  expect(consoleErrors).toEqual([]);
});
