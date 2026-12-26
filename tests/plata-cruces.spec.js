// Plata al combinar dos equipos, cruces de fondos, presupuesto y tarjeta (T106-T108, T110-T112). Siempre en los dos órdenes y
// contra lo que da un solo equipo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
const correr = async (p, fn) => { await p.evaluate(ayudas); return p.evaluate(fn); };

// ── T110: «no cumplido» de un fondo anotado por un equipo atrasado ──
const conFondo = () => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);   // pfCatchUp usa el reloj real
  const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const dias = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${mes}-${String(i + 1).padStart(2, '0')}`, 'done']));
  const base = H.base({ purchaseFunds: [{ id: 'f1', name: 'Viaje', monthlyAmount: 100, accountId: 'a', createdMonth: mes, condition: { type: 'habito', section: 'salud', habitId: 'h1', threshold: 50 } }],
    purchaseFundLog: {}, purchaseFundSpends: [], habitTrackers: { salud: [{ id: 'h1', name: 'Gym', days: dias(3) }] } });
  const marcar = () => { S.habitTrackers.salud[0].days = dias(28); };
  const ver = s => ({ saldo: H.saldo(s), log: s.purchaseFundLog.f1 && s.purchaseFundLog.f1[mes], movs: s.transactions.length });
  return { base, mes, marcar, ver };
};
test.describe('fondos', () => {
  test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(`window.conFondo = ${conFondo.toString()}`); });

  test('T110: el equipo atrasado anota «no cumplido» y el que tiene las marcas acredita: queda acreditado', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const { base, marcar, ver } = conFondo();
      const A = H.equipo(base, '2026-12-10', () => { marcar(); pfCatchUp(); }), B = H.equipo(base, '2026-12-10', pfCatchUp);
      return { uno: ver(A), atrasado: ver(B), dos: H.dos(base, A, B).map(ver) };
    });
    expect(r.atrasado.log).toEqual({ credited: 0, met: false });
    expect(r.uno.saldo).toBe(900);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T110: un equipo marca los días y no abre el fondo, el otro anota «no cumplido»: se vuelve a evaluar', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const { base, marcar, ver } = conFondo();
      const A = H.equipo(base, '2026-12-10', marcar), B = H.equipo(base, '2026-12-10', pfCatchUp);
      return { uno: ver(H.equipo(A, '2026-12-10', pfCatchUp)), dos: H.dos(base, A, B).map(ver) };
    });
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T110: lo que la persona forzó o anuló a mano no se reevalúa', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const { base, mes, marcar, ver } = conFondo();
      const atrasado = H.equipo(base, '2026-12-10', pfCatchUp);
      const forzado = H.equipo(base, '2026-12-10', () => { pfCatchUp(); pfForceCredit('f1', mes); });
      const anulado = H.equipo(base, '2026-12-10', () => { marcar(); pfCatchUp(); pfCancelCredit('f1', mes); });
      const auto = H.equipo(base, '2026-12-10', () => { marcar(); pfCatchUp(); });
      return { forzado: H.dos(base, forzado, atrasado).map(ver), anulado: H.dos(base, anulado, auto).map(ver) };
    });
    r.forzado.forEach(x => expect([x.saldo, x.log.manual, x.movs]).toEqual([900, true, 1]));
    r.anulado.forEach(x => expect([x.saldo, x.log.manual, x.log.credited, x.movs]).toEqual([1000, true, 0, 0]));
  });
});

// ── T111 y T112: meses de presupuesto que un equipo armó solo ──
const linea = (mes, id, name, v1) => `{ id: '${mes}:${id}', name: '${name}', category: 'food', unit: 'mes', v1: ${v1}, v2: 1, v3: 1 }`;
test.describe('presupuesto', () => {
  test.beforeEach(async ({ cmPage: p }) => {
    await p.evaluate(ayudas);
    await p.evaluate(`window.P = {
      base: () => H.base({ budgets: { '2027-01': { fixed: [${linea('2027-01', 'l1', 'Súper', 100000)}, ${linea('2027-01', 'l2', 'Gimnasio', 30000)}], reserved: [], auto: false, touched: true } }, seasonals: [{ id: 's1', name: 'Regalos', month: 2, category: 'other', amount: 9000 }], monthClosings: {} }),
      abrir: () => { rollBudgets(); },
      anio: () => { ensureBudgetYear(2027); },
      cerrarEnero: () => {
        rollBudgets();
        window.renderBudget = window.renderBudgetSummary = window.renderCierreMes = () => {};
        _cmcDraft = { mk: '2027-01', sel: { food: true }, init: true };
        _cmcM = { v: { nuevoMes: '2027-02', mes: '2027-01' }, mk: '2027-01', totalBase: 130000, sugs: [{ tipo: 'sug', cat: 'food', tope: 130000, nuevo: 100000, bad: 0 }] };
        cierreMesCerrar();
      },
      ver: s => Object.fromEntries(Object.keys(s.budgets).sort().map(mk => [mk, [s.budgets[mk].fixed.map(l => l.name + ' ' + l.v1).sort(), (s.budgets[mk].seasonal || []).map(l => l.amount)]])),
    };`);
  });

  test('T111: «Cerrar mes» le gana al mes que el otro equipo armó solo', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const base = P.base(), A = H.equipo(base, '2027-02-01', P.cerrarEnero), B = H.equipo(base, '2027-02-01', P.abrir);
      return { base: P.ver(H.equipo(base, '2027-02-01', P.abrir)), uno: P.ver(A), dos: H.dos(base, A, B).map(P.ver) };
    });
    expect(r.uno['2027-02']).not.toEqual(r.base['2027-02']);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T111: la estacional sacada de un mes no vuelve con el mes que armó el otro', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const base = P.base();
      const A = H.equipo(base, '2027-02-01', () => { rollBudgets(); const b = S.budgets['2027-02']; b.skipSeasonal = ['s1']; b.seasonal = []; _touchBudget(b); });
      const B = H.equipo(base, '2027-02-01', P.abrir);
      return { uno: P.ver(A), dos: H.dos(base, A, B).map(P.ver) };
    });
    expect(r.uno['2027-02'][1]).toEqual([]);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T112: línea y estacional dadas de baja en diciembre no reviven en el año que armó el equipo atrasado', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const base = H.equipo(P.base(), '2027-01-02', () => {});
      base.budgets = { '2026-12': base.budgets['2027-01'] };
      const baja = H.equipo(base, '2026-12-30', () => {
        S.budgets['2026-12'].fixed = S.budgets['2026-12'].fixed.filter(l => l.name !== 'Gimnasio'); _touchBudget(S.budgets['2026-12']);
        S.seasonals = [];
      });
      const A = H.equipo(baja, '2027-01-01', P.anio), B = H.equipo(base, '2027-01-01', P.anio);
      return { uno: P.ver(A), atrasado: P.ver(B), dos: H.dos(base, A, B).map(P.ver) };
    });
    expect(r.atrasado['2027-02']).toEqual([['Gimnasio 30000', 'Súper 100000'], [9000]]);
    expect(r.uno['2027-02']).toEqual([['Súper 100000'], []]);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T112: la estacional sacada de un borrador le gana a la puesta al día que hizo sola la app en el otro', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const base = H.equipo(P.base(), '2027-01-02', P.anio);
      const sacar = () => { const b = S.budgets['2027-02']; b.skipSeasonal = ['s1']; b.seasonal = []; _touchBudget(b); };
      const cambiar = () => { S.seasonals[0].amount = 7000; _syncSeasonalLines('2027-01'); };
      const A = H.equipo(base, '2027-01-05', sacar), B = H.equipo(base, '2027-01-05', cambiar);
      return { uno: P.ver(H.equipo(A, '2027-01-05', cambiar)), dos: H.dos(base, A, B).map(P.ver) };
    });
    expect(r.uno['2027-02'][1]).toEqual([]);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T112: el borrador que el equipo atrasado rehizo al llegar el mes se rehace con lo editado en el otro', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const base = H.equipo(P.base(), '2027-01-02', P.anio);
      const editar = () => { S.budgets['2027-01'].fixed[0].v1 = 80000; _touchBudget(S.budgets['2027-01']); };
      const A = H.equipo(base, '2027-01-20', editar), B = H.equipo(base, '2027-02-01', P.abrir);
      return { uno: P.ver(H.equipo(A, '2027-02-01', P.abrir)), atrasado: P.ver(B), dos: H.dos(base, A, B).map(P.ver) };
    });
    expect(r.atrasado['2027-02'][0]).toContain('Súper 100000');
    expect(r.uno['2027-02'][0]).toContain('Súper 80000');
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });
});

// ── T106: un resumen pagado desde Cuotas en un equipo y a mano en el otro ──
test.describe('tarjeta', () => {
  test.beforeEach(async ({ cmPage: p }) => {
    await p.evaluate(ayudas);
    await p.evaluate(`window.T = {
      base: extra => H.base(Object.assign({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }],
        cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'nowInst', installments: 3, name: 'Tele' }] }, extra)),
      cuotas: () => { CMCuotas.toggle('c1'); },
      ver: s => ({ saldo: H.saldo(s), pagos: s.cardPayments.map(x => [x.via || x.kind, x.amount].join(' ')).sort() }),
    };`);
  });

  test('T106: queda un solo pago (el de Cuotas), avisa, y da lo mismo que un equipo', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const avisos = [];
      const base = T.base(), A = H.equipo(base, '2026-12-01', T.cuotas), B = H.equipo(base, '2026-12-02', H.pagarResumen(100));
      window.showToast = t => avisos.push(t);
      const dos = H.dos(base, A, B);
      const vence = H.equipo(dos[0], '2026-12-10', applyCardAutoPayments);
      return { uno: T.ver(A), atrasado: T.ver(B), dos: dos.map(T.ver), vence: T.ver(vence), avisos };
    });
    expect(r.uno).toEqual({ saldo: 900, pagos: ['cuotas 100'] });
    expect(r.atrasado).toEqual({ saldo: 900, pagos: ['manual 100'] });
    r.dos.forEach(x => expect(x).toEqual(r.uno));
    expect(r.vence).toEqual(r.uno);
    expect(r.avisos.length).toBe(1);   // se avisa una vez aunque se vuelva a combinar
    expect(r.avisos[0]).toContain('quedó un solo pago');
  });

  test('T106: si algo no coincide quedan los dos (parcial, otra cuenta, o el resumen alcanza para ambos)', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const base = T.base(), A = H.equipo(base, '2026-12-01', T.cuotas);
      const parcial = H.equipo(base, '2026-12-02', H.pagarResumen(40));
      const otraBase = T.base({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'b', name: 'Efectivo', type: 'bank', balance: 500, currency: 'ARS' }] });
      const otraCuenta = H.equipo(otraBase, '2026-12-02', () => { openCardPaymentModal('v'); document.getElementById('ccPayAmount').value = '100'; document.getElementById('ccPayAccount').value = 'b'; saveCardPayment(); });
      // El otro equipo cargó una compra en ese mismo resumen: debe 200 y los dos pagos de 100 lo completan.
      const conCompra = H.equipo(base, '2026-12-02', () => { S.cardCharges.push({ id: 'n', cardId: 'v', date: '2026-11-18', amount: 100, mode: 'now1', name: 'Nueva' }); H.pagarResumen(100)(); });
      // Parcial ya sincronizado y los dos completan con montos distintos.
      const conParcial = H.equipo(base, '2026-11-30', H.pagarResumen(40));
      const completaA = H.equipo(conParcial, '2026-12-01', T.cuotas), completaB = H.equipo(conParcial, '2026-12-02', H.pagarResumen(20));
      return {
        parcial: H.dos(base, A, parcial).map(T.ver),
        otraCuenta: H.dos(otraBase, H.equipo(otraBase, '2026-12-01', T.cuotas), otraCuenta).map(T.ver),
        conCompra: H.dos(base, A, conCompra).map(T.ver),
        completa: H.dos(conParcial, completaA, completaB).map(T.ver),
      };
    });
    r.parcial.forEach(x => expect(x).toEqual({ saldo: 860, pagos: ['cuotas 100', 'manual 40'] }));
    r.otraCuenta.forEach(x => expect(x).toEqual({ saldo: 900, pagos: ['cuotas 100', 'manual 100'] }));
    r.conCompra.forEach(x => expect(x).toEqual({ saldo: 800, pagos: ['cuotas 100', 'manual 100'] }));
    r.completa.forEach(x => expect(x).toEqual({ saldo: 880, pagos: ['cuotas 60', 'manual 20', 'manual 40'] }));
  });

  test('T108: la compra corregida en los dos deja un solo reintegro y el débito es el de un equipo', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const compra = { id: 'c1', cardId: 'v', date: '2026-12-01', amount: 1000, mode: 'now1', name: 'Compra', refund: { pct: 10, amount: 100, cardId: 'v', accountId: '' } };
      const base = H.equipo(H.base({ cardCharges: [compra] }), '2026-12-01', () => { _addRefund(S.cardCharges[0], 'Compra', '2026-12-01'); materializeCardExpenses(); });
      const editar = (monto, reintegro) => () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge({ ...S.cardCharges[0], amount: monto, refund: { pct: 10, amount: reintegro, cardId: 'v', accountId: '' } }); };
      const A = H.equipo(base, '2026-12-02', editar(1200, 120)), B = H.equipo(base, '2026-12-02', editar(1200, 120));
      const C = H.equipo(base, '2026-12-02', editar(1500, 150));
      const ver = s => ({ reintegros: s.cardPayments.filter(x => x.kind === 'refund').map(x => x.amount).sort(), saldo: H.saldo(H.equipo(s, '2027-01-10', applyCardAutoPayments)) });
      return { uno: ver(A), dos: H.dos(base, A, B).map(ver), distintos: H.dos(base, A, C).map(m => ver(m).reintegros) };
    });
    expect(r.uno.reintegros).toEqual([120]);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
    r.distintos.forEach(x => expect(x).toEqual([120, 150]));   // montos distintos: quedan los dos
  });

  test('T107: el mismo resumen conciliado en los dos deja un solo ajuste y se paga lo que dice el banco', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      window.renderCardsOverlay = () => {};
      const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
      const conciliar = banco => () => { document.getElementById('ccConcilIn-v') || document.body.insertAdjacentHTML('beforeend', '<input id="ccConcilIn-v">'); document.getElementById('ccConcilIn-v').value = String(banco); ccConciliar('v', true); };
      const A = H.equipo(base, '2026-12-01', conciliar(105)), B = H.equipo(base, '2026-12-01', conciliar(105)), C = H.equipo(base, '2026-12-01', conciliar(108));
      const ver = s => ({ ajustes: s.cardCharges.filter(x => x.ajuste).map(x => x.amount).sort(), gastos: s.transactions.map(t => t.amount).sort(), saldo: H.saldo(H.equipo(s, '2026-12-10', applyCardAutoPayments)) });
      return { uno: ver(A), dos: H.dos(base, A, B).map(ver), distintos: H.dos(base, A, C).map(m => ver(m).ajustes) };
    });
    expect(r.uno).toEqual({ ajustes: [5], gastos: [100, 5], saldo: 895 });
    r.dos.forEach(x => expect(x).toEqual(r.uno));
    r.distintos.forEach(x => expect(x).toEqual([5, 8]));   // diferencias distintas: quedan las dos
  });
});
