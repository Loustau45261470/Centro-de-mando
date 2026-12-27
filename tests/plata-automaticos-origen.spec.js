// Automáticos de plata al combinar dos equipos, cuando el equipo atrasado hace algo más DESPUÉS del automático (carga una compra vieja,
// paga otra cosa, marca un 👎). El automático se reconoce por su origen y se rehace una sola vez con lo combinado.
// Cada caso corre las funciones reales de la app y combina en los dos órdenes de guardado. Siempre tiene que cerrar la plata:
// lo pagado + lo pendiente = lo comprado, y saldo = inicial − lo que salió. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');

function ayudasOrigen() {
  const c1 = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Uno' }, c2 = { id: 'c2', cardId: 'v', date: '2026-11-15', amount: 200, mode: 'now1', name: 'Dos' };
  const O = { c1, c2 };
  O.cuotas = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'deferred', installments: 3, consumeMonths: 3, name: 'Compra' };
  O.abrir = () => { applyPendingScheduledExpenses(); materializeCardExpenses(); materializeRepartos(); applyCardAutoPayments(); };
  O.tarde = () => { S.cardCharges.push({ id: 'late', cardId: 'v', date: '2026-11-20', amount: 30, mode: 'now1', name: 'Tarde' }); materializeCardExpenses(); };
  O.pagar = monto => { document.getElementById('modal-card-payment').classList.remove('open'); H.pagarResumen(monto)(); };
  O.borrar = (id, destino) => { deleteCardCharge(id); if (destino) confirmDeleteCardCharge(destino); };
  O.nota = () => S.transactions.unshift({ id: 'nota', date: '2026-12-08', name: 'Nota', type: 'expense', amount: 0, currency: 'ARS', accountId: '', category: '' });
  O.marcar = (id, campos) => Object.assign(S.transactions.find(t => t.id === id), campos);
  O.monto = (id, amount) => { _txnEditChargeId = id; _saveEditedCardCharge(Object.assign({}, S.cardCharges.find(c => c.id === id), { amount })); };
  const ver = s => ({
    saldos: Object.fromEntries(s.accounts.map(a => [a.id, a.balance])),
    pagos: s.cardPayments.map(x => `${x.kind}${x.anulado ? ' anulado' : ''}${x.favor ? ' favor' : ''} ${x.amount} ${x.accountId}`).sort(),
    movs: s.transactions.filter(t => t.id !== 'nota').map(t => [t.id, t.amount, t.category, t.verdict, t.pending && 'pendiente ' + t.date].filter(Boolean).join(' ')).sort(),
  });
  // Dos equipos desde `base`, en los dos órdenes. Devuelve lo combinado, si cierra la plata y si un segundo guardado cambia algo.
  O.caso = (base, fa, A, fb, B, fin) => {
    const a = H.equipo(base, fa, A), b = H.equipo(base, fb, B), inicial = base.accounts.reduce((n, x) => n + x.balance, 0);
    H.fecha(fin || '2026-12-12');
    const clon = o => JSON.parse(JSON.stringify(o)), igual = (x, y) => JSON.stringify(ver(x)) === JSON.stringify(ver(y));
    return H.dos(base, a, b).map((m, i) => {
      const nube = i ? a : b, antes = S, cent = n => Math.round(n * 100) / 100;
      const v = (m.cards || [])[0];
      const pagado = m.cardPayments.reduce((n, p) => n + p.amount, 0), prog = m.transactions.filter(t => !t.pending && t.accountId).reduce((n, t) => n + t.amount, 0), rep = (m.repartos || []).reduce((n, r) => n + r.amount, 0);
      const comprado = m.cardCharges.reduce((n, c) => n + c.amount, 0) + (v ? v.openingUsed || 0 : 0);
      const pendiente = v ? CMTarjetas.pendingDues(v, m.cardCharges, '1900-01-01', '2999-12-31', m.cardDues, m.cardPayments).reduce((n, d) => n + d.amount, 0) : 0;
      const cierra = {
        saldo: cent(m.accounts.reduce((n, x) => n + x.balance, 0)) === cent(inicial - pagado - prog - rep),
        tarjeta: !v || (pagado <= comprado ? cent(pagado + pendiente) === cent(comprado) : pendiente === 0),
      };
      const otra = [_mergeStates(clon(nube), clon(m), clon(nube)), _mergeStates(clon(nube), clon(nube), clon(m)), _mergeStates(clon(base), clon(m), clon(nube)), _mergeStates(clon(base), clon(nube), clon(m)), autoRehacer(clon(m))];
      S = antes;
      return Object.assign(ver(m), { pendiente: cent(pendiente), cierra: cierra.saldo && cierra.tarjeta, segundoGuardadoIgual: otra.map(x => igual(x, m)) });
    });
  };
  window.O = O;
}
const correr = async (p, fn) => { await p.evaluate(ayudas); await p.evaluate(ayudasOrigen); return p.evaluate(fn); };
// Los dos órdenes dan lo esperado, cierran y no cambian con otro guardado.
const espera = (r, e) => r.forEach((x, i) => expect(x, 'orden ' + (i + 1)).toMatchObject(Object.assign({ cierra: true, segundoGuardadoIgual: [true, true, true, true, true] }, e)));

test('F1 y F2: resumen pagado a mano en un equipo; en el atrasado, débito automático y después otra compra u otro pago', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1] }), a = H.pagarResumen(100);
    return {
      f1: O.caso(base, '2026-12-08', a, '2026-12-10', () => { O.abrir(); O.tarde(); }),
      f2: O.caso(base, '2026-12-08', a, '2026-12-10', () => { O.abrir(); O.pagar(20); }),
    };
  });
  espera(r.f1, { saldos: { a: 870 }, pagos: ['auto 30 a', 'manual 100 a'], pendiente: 0 });   // paga la compra atrasada, no el resumen de nuevo
  espera(r.f2, { saldos: { a: 880 }, pagos: ['manual 100 a', 'manual 20 a'], pendiente: 0 });
});

test('F3 y F4: compra borrada o cargada en un equipo; en el atrasado, débito automático y después una compra vieja', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = () => { O.abrir(); O.tarde(); };
    return {
      f3: O.caso(H.base({ cardCharges: [O.c1, O.c2] }), '2026-12-08', () => O.borrar('c1'), '2026-12-10', b),
      f4: O.caso(H.base({ cardCharges: [O.c1] }), '2026-12-08', () => { S.cardCharges.push(O.c2); materializeCardExpenses(); }, '2026-12-10', b),
    };
  });
  espera(r.f3, { saldos: { a: 800 }, pagos: ['auto 200 a'], pendiente: 30 });   // lo cargado después del débito queda pendiente, como en un solo equipo
  espera(r.f4, { saldos: { a: 700 }, pagos: ['auto 300 a'], pendiente: 30 });
});

test('F5 y F6: compra en cuotas borrada o corregida en un equipo; en el atrasado, el gasto del mes nuevo queda con 👎 o con categoría', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.equipo(H.base({ cardCharges: [O.cuotas] }), '2026-11-20', materializeCardExpenses);
    const b = campos => () => { O.abrir(); O.marcar('cc:c1:2026-12', campos); };
    const seis = () => O.monto('c1', 600);
    return {
      f5: O.caso(base, '2026-11-30', () => O.borrar('c1'), '2026-12-01', b({ verdict: 'bad' }), '2026-12-02'),
      f6: O.caso(base, '2026-11-30', seis, '2026-12-01', b({ verdict: 'bad' }), '2026-12-02'),
      categoria: O.caso(base, '2026-11-30', seis, '2026-12-01', b({ category: 'ocio' }), '2026-12-02'),
      los_dos: O.caso(base, '2026-12-01', () => { seis(); O.abrir(); O.marcar('cc:c1:2026-12', { category: 'ocio' }); }, '2026-12-01', b({ verdict: 'bad' }), '2026-12-02'),
      sin_nada_del_otro: O.caso(base, '2026-11-30', O.nota, '2026-12-01', b({ verdict: 'bad' }), '2026-12-02'),
    };
  });
  espera(r.f5, { movs: [], saldos: { a: 1000 } });
  espera(r.f6, { movs: ['cc:c1:2026-11 200', 'cc:c1:2026-12 200 bad'] });
  espera(r.categoria, { movs: ['cc:c1:2026-11 200', 'cc:c1:2026-12 200 ocio'] });
  espera(r.los_dos, { movs: ['cc:c1:2026-11 200', 'cc:c1:2026-12 200 ocio bad'] });
  espera(r.sin_nada_del_otro, { movs: ['cc:c1:2026-11 100', 'cc:c1:2026-12 100 bad'] });
});

test('gasto repartido borrado o corregido en un equipo; en el atrasado, la parte del mes nuevo queda con 👎', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const rep = amount => ({ id: 'r1', date: '2026-11-02', name: 'Seguro', amount, accountId: 'a', meses: 3, desde: '2026-11', category: '' });
    const base = H.equipo(H.base(), '2026-11-20', () => _repCreate(rep(90)));
    base.accounts[0].balance = 1000;   // «inicial»: lo que había antes de comprar
    const conSaldo = JSON.parse(JSON.stringify(base)); conSaldo.accounts[0].balance = 910;
    const b = () => { O.abrir(); O.marcar('rp:r1:2026-12', { verdict: 'bad' }); };
    const f = A => H.dos(conSaldo, H.equipo(conSaldo, '2026-11-30', A), H.equipo(conSaldo, '2026-12-01', b)).map(s => H.resumen(s).saldos.a + ' ' + s.transactions.map(t => `${t.id} ${t.amount} ${t.verdict || ''}`.trim()).sort().join(', '));
    return { borrado: f(() => _repRemove('r1')), corregido: f(() => { _repRemove('r1'); _repCreate(rep(120)); }) };
  });
  expect(r.borrado).toEqual(['1000 ', '1000 ']);
  expect(r.corregido).toEqual(Array(2).fill('880 rp:r1:2026-11 40, rp:r1:2026-12 40 bad'));
});

test('F7: gasto programado borrado, movido o corregido en un equipo; en el atrasado, se aplica y solo le cambian la categoría', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ transactions: [{ id: 't1', date: '2026-12-01', name: 'Prog', type: 'expense', amount: 100, currency: 'ARS', accountId: 'a', category: '', pending: true }] });
    const b = () => { O.abrir(); O.marcar('t1', { category: 'comida' }); }, f = A => O.caso(base, '2026-11-30', A, '2026-12-01', b, '2026-12-02');
    return { borrado: f(() => deleteTransaction('t1')), movido: f(() => O.marcar('t1', { date: '2027-02-01' })), monto: f(() => O.marcar('t1', { amount: 150 })) };
  });
  espera(r.borrado, { movs: ['t1 100 comida'], saldos: { a: 900 } });   // borrar contra editar: gana lo editado, una sola vez
  espera(r.movido, { movs: ['t1 100 comida pendiente 2027-02-01'], saldos: { a: 1000 } });
  espera(r.monto, { movs: ['t1 150 comida'], saldos: { a: 850 } });
});

test('crédito de un fondo con 👎 en el atrasado: sin fondo no vuelve; con otro monto se rehace y conserva el 👎', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const base = H.base({ purchaseFunds: [{ id: 'f1', name: 'Viaje', monthlyAmount: 70, amount: 70, accountId: 'a', createdMonth: mes, condition: null }], purchaseFundLog: {}, purchaseFundSpends: [] });
    const b = () => { pfCatchUp(); O.marcar(S.purchaseFundLog.f1[mes].txnId, { verdict: 'bad' }); };
    const f = A => H.dos(base, H.equipo(base, '2026-12-01', A), H.equipo(base, '2026-12-01', b)).map(s => [H.saldo(s), s.transactions.filter(t => t.id !== 'nota').map(t => `${t.amount} ${t.verdict || ''}`)]);
    return { borrado: f(() => deleteFund('f1')), monto: f(() => { S.purchaseFunds[0].monthlyAmount = S.purchaseFunds[0].amount = 90; }), igual: f(O.nota) };
  });
  expect(r.borrado).toEqual([[1000, []], [1000, []]]);
  expect(r.monto).toEqual([[910, ['90 bad']], [910, ['90 bad']]]);
  expect(r.igual).toEqual([[930, ['70 bad']], [930, ['70 bad']]]);
});

test('tarjeta o cuenta de pago borrada, cambiada o sacada: el débito del atrasado no se pierde ni se duplica', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const cuentas = [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'b', name: 'Otro', type: 'bank', balance: 500, currency: 'ARS' }];
    const base = H.base({ accounts: cuentas, cardCharges: [O.c1] }), b = () => { O.abrir(); O.tarde(); };
    const otra = v => () => { S.cards[0].payAccountId = v; };
    return {
      tarjeta_borrada: O.caso(base, '2026-12-08', () => { O.pagar(100); deleteCard('v'); }, '2026-12-10', () => { O.abrir(); O.pagar(20); }),
      tarjeta_borrada_en_el_atrasado: O.caso(base, '2026-12-08', O.nota, '2026-12-10', () => { O.abrir(); deleteCard('v'); }),
      otra_cuenta: O.caso(base, '2026-12-08', otra('b'), '2026-12-10', b),
      otra_cuenta_despues_del_debito: O.caso(base, '2026-12-08', O.nota, '2026-12-10', () => { O.abrir(); otra('b')(); }),
      sin_cuenta: O.caso(base, '2026-12-08', otra(''), '2026-12-10', b),
      // Los dos debitaron y uno sacó después la cuenta o la tarjeta: el pago se hizo, tiene que quedar.
      cuenta_borrada_despues: O.caso(base, '2026-12-10', O.abrir, '2026-12-12', () => { O.abrir(); S.accounts = S.accounts.filter(x => x.id !== 'a'); }),
      tarjeta_borrada_despues: O.caso(base, '2026-12-10', O.abrir, '2026-12-12', () => { O.abrir(); deleteCard('v'); }),
      tarjeta_borrada_sin_abrir: O.caso(base, '2026-12-10', O.abrir, '2026-12-12', () => { S.cards = []; }),
      cuenta_borrada: O.caso(base, '2026-12-08', () => { otra('b')(); S.moves.push({ id: 'm1', date: '2026-12-08', from: 'a', to: 'b', amount: 1000 }); S.accounts[0].balance = 0; S.accounts[1].balance = 1500; deleteAccount('a'); }, '2026-12-10', b),
    };
  });
  // Pagada a mano y borrada en uno, debitada en el otro: no se sabe si se borró antes o después del débito, así que no se quita nada.
  espera(r.tarjeta_borrada, { saldos: { a: 780, b: 500 }, pagos: ['auto 100 a', 'manual 100 a', 'manual 20 a'] });
  espera(r.tarjeta_borrada_en_el_atrasado, { saldos: { a: 900, b: 500 }, pagos: ['auto 100 a'] });
  espera(r.otra_cuenta, { saldos: { a: 1000, b: 400 }, pagos: ['auto 100 b'], pendiente: 30 });
  espera(r.otra_cuenta_despues_del_debito, { saldos: { a: 900, b: 500 }, pagos: ['auto 100 a'] });
  espera(r.sin_cuenta, { saldos: { a: 900, b: 500 }, pagos: ['auto 100 a'], pendiente: 30 });   // el débito ya hecho queda
  espera(r.cuenta_borrada_despues, { saldos: { a: 900, b: 500 }, pagos: ['auto 100 a'], pendiente: 0 });
  espera(r.tarjeta_borrada_despues, { saldos: { a: 900, b: 500 }, pagos: ['auto 100 a'] });
  espera(r.tarjeta_borrada_sin_abrir, { saldos: { a: 900, b: 500 }, pagos: ['auto 100 a'] });
  espera(r.cuenta_borrada, { saldos: { b: 1400 }, pagos: ['auto 100 b'], pendiente: 30 });
});

test('débito automático achicado al borrar una compra pagada: se conserva, y se cruza bien con lo del otro equipo', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1, O.c2] }), b = destino => () => { O.abrir(); O.borrar('c1', destino); };
    const desdeCuotas = () => S.cardPayments.push({ id: 'auto:v:2026-12-10', key: 'auto:v:2026-12-10', cardId: 'v', date: '2026-12-10', amount: 300, accountId: 'a', kind: 'auto', via: 'cuotas' }) && (S.accounts[0].balance -= 300);
    return {
      desde_cuotas: O.caso(base, '2026-12-08', desdeCuotas, '2026-12-10', b('cuenta')),
      desde_cuotas_y_tarde: O.caso(base, '2026-12-08', desdeCuotas, '2026-12-10', () => { O.abrir(); O.tarde(); }),
      igual: O.caso(base, '2026-12-08', O.nota, '2026-12-10', b('cuenta')),
      favor: O.caso(base, '2026-12-08', O.nota, '2026-12-10', b('favor')),
      pagado: O.caso(base, '2026-12-08', H.pagarResumen(200), '2026-12-10', b('cuenta')),
      en_cero: O.caso(H.base({ cardCharges: [O.c1] }), '2026-12-08', O.nota, '2026-12-10', () => { O.abrir(); O.tarde(); O.borrar('c1', 'cuenta'); S.accounts[0].balance = 1000; S.cardPayments[0].amount = 0; }),
    };
  });
  // El otro equipo ya lo había pagado desde Cuotas: es un pago de la persona, no se recalcula. Con dos montos para el mismo pago manda la nube.
  expect(r.desde_cuotas.map(x => [x.saldos.a, x.pagos, x.cierra])).toEqual([[800, ['auto 200 a'], true], [700, ['auto 300 a'], true]]);
  espera(r.desde_cuotas_y_tarde, { saldos: { a: 700 }, pagos: ['auto 300 a'], pendiente: 30 });
  espera(r.igual, { saldos: { a: 800 }, pagos: ['auto 200 a'], pendiente: 0 });
  espera(r.favor, { saldos: { a: 700 }, pagos: ['auto 200 a', 'manual favor 100 a'], pendiente: 0 });
  espera(r.pagado, { saldos: { a: 800 }, pagos: ['manual 200 a'], pendiente: 0 });
  // En $0, como lo deja la app (confirmDeleteCardCharge) cuando ese vencimiento todavía tiene otras compras.
  espera(r.en_cero, { saldos: { a: 1000 }, pagos: ['auto 0 a'], pendiente: 30 });   // ese vencimiento ya se cobró: lo cargado tarde no se debita solo
});

test('compra pagada borrada «a favor» en un equipo y cuenta de pago cambiada en el otro: el pago y lo que quedó a favor salen de la misma cuenta', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const cuentas = [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'b', name: 'Otro', type: 'bank', balance: 1000, currency: 'ARS' }];
    const base = H.base({ accounts: cuentas, cardCharges: [O.c1, O.c2] }), otra = () => { S.cards[0].payAccountId = 'b'; O.abrir(); };
    const favor = antes => () => { antes(); O.abrir(); O.borrar('c1', 'favor'); }, nada = () => {};
    const sinOrigen = () => { favor(nada)(); S.cardPayments.forEach(x => { delete x.de; }); };
    return {
      favor: O.caso(base, '2026-12-12', favor(nada), '2026-12-10', otra),
      favor_en_los_dos: O.caso(base, '2026-12-12', favor(nada), '2026-12-12', () => { otra(); O.borrar('c1', 'favor'); }),
      // El otro además lo había adelantado a mano: no queda débito, y lo que quedó a favor sigue en la cuenta de la que salió.
      adelantado: O.caso(base, '2026-12-12', favor(nada), '2026-12-10', () => { O.pagar(200); otra(); }),
      misma_cuenta: O.caso(base, '2026-12-12', favor(nada), '2026-12-10', O.abrir),
      // La plata a favor salió de dos pagos distintos, o la anotó una versión anterior: no se sabe a cuál sigue. Igual que la combinación de siempre.
      sinOrigen: O.caso(base, '2026-12-12', sinOrigen, '2026-12-10', otra).map(x => [x.saldos, x.pagos]),
      // El mismo día del vencimiento, con una compra que solo cargó el otro.
      mismo_dia: O.caso(base, '2026-12-10', favor(nada), '2026-12-12', () => { S.cardCharges.push({ id: 'n', cardId: 'v', date: '2026-11-16', amount: 100, mode: 'now1', name: 'Nueva' }); materializeCardExpenses(); O.abrir(); }),
    };
  });
  espera(r.favor, { saldos: { a: 1000, b: 700 }, pagos: ['auto 200 b', 'manual favor 100 b'], pendiente: 0 });
  espera(r.favor_en_los_dos, { saldos: { a: 1000, b: 700 }, pagos: ['auto 200 b', 'manual favor 100 b'], pendiente: 0 });
  espera(r.adelantado, { saldos: { a: 700, b: 1000 }, pagos: ['manual 200 a', 'manual favor 100 a'], pendiente: 0 });
  espera(r.misma_cuenta, { saldos: { a: 700, b: 1000 }, pagos: ['auto 200 a', 'manual favor 100 a'], pendiente: 0 });
  expect(r.sinOrigen).toEqual([[{ a: 900, b: 700 }, ['auto 300 b', 'manual favor 100 a']], [{ a: 700, b: 1000 }, ['auto 200 a', 'manual favor 100 a']]]);
  espera(r.mismo_dia, { saldos: { a: 600, b: 1000 }, pagos: ['auto 300 a', 'manual favor 100 a'], pendiente: 0 });
});

test('compra pagada, borrada «a favor» en un equipo y corregida en el otro: vuelve la compra y no se paga dos veces', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1, O.c2] }), favor = () => { O.abrir(); O.borrar('c1', 'favor'); };
    const ajuste = monto => { _txnEditChargeId = 'c1'; document.getElementById('txnAjusteMonto').value = String(monto); saveCcAjusteCompra(); _txnEditChargeId = null; };
    const nombre = () => { S.cardCharges.find(c => c.id === 'c1').name = 'Otro nombre'; };
    return {
      nombre: O.caso(base, '2026-12-12', () => { O.abrir(); nombre(); }, '2026-12-12', favor),
      nombre_sin_abrir: O.caso(base, '2026-12-01', nombre, '2026-12-12', favor),
      mismo_dia: O.caso(base, '2026-12-12', () => { O.abrir(); nombre(); }, '2026-12-10', favor),
      ajuste_antes: O.caso(base, '2026-12-01', () => ajuste(80), '2026-12-12', favor),
      ajuste_despues: O.caso(base, '2026-12-12', () => { O.abrir(); ajuste(130); }, '2026-12-12', favor),
      sin_tocar: O.caso(base, '2026-12-12', () => { O.abrir(); O.nota(); }, '2026-12-12', favor),
      // Corregida con otra fecha: pasa al vencimiento que viene, y lo que quedó a favor la cubre.
      otro_mes: O.caso(base, '2026-12-06', () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign({}, S.cardCharges.find(c => c.id === 'c1'), { date: '2026-12-06' })); }, '2026-12-12', favor),
    };
  });
  const pagada = { saldos: { a: 700 }, pagos: ['auto 200 a', 'manual favor 100 a'], pendiente: 0 };
  ['nombre', 'nombre_sin_abrir', 'mismo_dia', 'sin_tocar', 'otro_mes'].forEach(k => espera(r[k], pagada));
  espera(r.ajuste_antes, pagada);   // el ajuste entra el mes que viene: los 20 quedan a favor
  espera(r.ajuste_despues, { saldos: { a: 700 }, pagos: ['auto 200 a', 'manual favor 100 a'], pendiente: 30 });
});

test('resumen adelantado desde otra cuenta y cuenta de pago cambiada: lo que quedó «a favor» no pasa a una cuenta que no pagó, tampoco al combinar de nuevo', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const cuentas = ['a', 'b', 'd'].map(id => ({ id, name: id, type: 'bank', balance: 1000, currency: 'ARS' }));
    const base = H.base({ accounts: cuentas, cardCharges: [O.c1, O.c2] });
    const adelanta = () => { S.cardPayments.push({ id: 'm1', key: 'manual:m1', cardId: 'v', date: '2026-12-01', amount: 200, accountId: 'b', kind: 'manual' }); S.accounts[1].balance -= 200; O.abrir(); S.cards[0].payAccountId = 'd'; };
    return O.caso(base, '2026-12-12', adelanta, '2026-12-12', () => { O.abrir(); O.borrar('c1', 'favor'); });
  });
  espera(r, { saldos: { a: 900, b: 800, d: 1000 }, pagos: ['manual 200 b', 'manual favor 100 a'], pendiente: 0 });
});

test('plata «a favor» que no dice de qué pago salió y cuenta de pago cambiada: otro guardado no cambia nada', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const cuentas = ['a', 'b'].map(id => ({ id, name: id, type: 'bank', balance: 1000, currency: 'ARS' })), base = H.base({ accounts: cuentas, cardCharges: [O.c1, O.c2] });
    const vieja = () => { O.abrir(); O.borrar('c1', 'favor'); S.cardPayments.forEach(x => { delete x.de; }); S.cards[0].payAccountId = 'b'; };
    return O.caso(base, '2026-12-12', vieja, '2026-12-01', () => O.monto('c2', 400));
  });
  r.forEach(x => expect(x.segundoGuardadoIgual.slice(0, 4)).toEqual([true, true, true, true]));
});

test('compra en cuotas pagada y borrada en un equipo; en el otro, un ajuste a la baja que entra recién el mes que viene: el débito ya hecho no se achica', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.cuotas, O.c2] });
    const ajuste = () => { _txnEditChargeId = 'c2'; document.getElementById('txnAjusteMonto').value = '130'; saveCcAjusteCompra(); _txnEditChargeId = null; };
    return O.caso(base, '2026-12-12', () => { O.abrir(); O.borrar('c1', 'cuenta'); }, '2026-11-28', ajuste);
  });
  r.forEach(x => { expect(x.saldos).toEqual({ a: 800 }); expect(x.pagos).toEqual(['auto 200 a']); expect(x.segundoGuardadoIgual).toEqual([true, true, true, true, true]); });
});

test('los dos debitaron y cada uno hizo después otro pago del mismo monto: quedan el débito y los dos pagos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1] }), b = monto => () => { O.abrir(); O.pagar(monto); };
    // Montos que se compensan justo: lo combinado debe lo mismo que ve un equipo, pero los dos aportaron algo distinto.
    const dos = H.base({ cardCharges: [O.c1, O.c2] }), nueva = { id: 'n', cardId: 'v', date: '2026-11-16', amount: 200, mode: 'now1', name: 'Nueva' };
    const compensa = O.caso(dos, '2026-12-10', () => { S.cardCharges.push(nueva); materializeCardExpenses(); O.abrir(); O.borrar('c1', 'favor'); }, '2026-12-10', () => { O.abrir(); O.tarde(); });
    // La misma compra corregida con otro monto en cada uno antes de vencer, y después cada uno hizo algo.
    const corrige = (m, luego) => () => { O.monto('c1', m); O.abrir(); luego(); };
    const conflicto = O.caso(dos, '2026-12-10', corrige(400, () => O.pagar(100)), '2026-12-10', corrige(300, O.tarde));
    return { compensa, conflicto, iguales: O.caso(base, '2026-12-10', b(100), '2026-12-10', b(100)), distintos: O.caso(base, '2026-12-10', b(100), '2026-12-10', b(30)) };
  });
  espera(r.iguales, { saldos: { a: 700 }, pagos: ['auto 100 a', 'manual 100 a', 'manual 100 a'] });
  espera(r.compensa, { saldos: { a: 500 }, pagos: ['auto 400 a', 'manual favor 100 a'], pendiente: 0 });   // los 30 los cubre lo que quedó a favor
  expect(r.conflicto.map(x => [x.saldos.a, x.pagos, x.cierra])).toEqual([[400, ['auto 500 a', 'manual 100 a'], true], [300, ['auto 600 a', 'manual 100 a'], true]]);
  espera(r.distintos, { saldos: { a: 770 }, pagos: ['auto 100 a', 'manual 100 a', 'manual 30 a'] });
});

test('día de vencimiento cambiado en un equipo: el débito del atrasado no se paga dos veces, y si de él salió plata a favor queda como está', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1, O.c2] }), venc = () => { S.cards[0].dueDay = 15; };
    const luego = B => { const b = H.equipo(base, '2026-12-10', B), a = H.equipo(base, '2026-11-25', venc); H.fecha('2026-12-12'); return H.dos(base, a, b).map(m => [H.saldo(m), H.saldo(H.equipo(m, '2026-12-16', O.abrir))]); };
    return { solo: luego(O.abrir), favor: luego(() => { O.abrir(); O.borrar('c1', 'favor'); }) };
  });
  expect(r.solo).toEqual([[1000, 700], [1000, 700]]);
  expect(r.favor.map(x => x[0])).toEqual([700, 700]);
});

test('sin nada del otro equipo que lo toque, el débito y lo que vino después quedan como estaban', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1] }), f = B => O.caso(base, '2026-12-08', O.nota, '2026-12-10', () => { O.abrir(); B(); });
    const ajuste = () => { _txnEditChargeId = 'c1'; document.getElementById('txnAjusteMonto').value = '130'; saveCcAjusteCompra(); };
    const con = H.base({ cardCharges: [O.c1] }), a = H.equipo(con, '2026-11-25', ajuste), b = H.equipo(H.equipo(con, '2026-11-25', ajuste), '2026-12-10', O.abrir);
    H.fecha('2026-12-12');
    const mismo_ajuste = H.dos(con, a, b).concat(H.dos(con, b, a)).map(s => [H.saldo(s), s.cardPayments.map(x => x.amount), s.cardCharges.length]);
    return { mismo_ajuste, tarde: f(O.tarde), otro_pago: f(() => O.pagar(20)), anulado: O.caso(base, '2026-12-10', () => { O.abrir(); undoCardPayment(S.cardPayments[0].id); }, '2026-12-10', () => { O.abrir(); O.tarde(); }) };
  });
  expect(r.mismo_ajuste).toEqual(Array(4).fill([870, [130], 2]));   // el mismo ajuste de monto en los dos, antes del débito: cuenta una vez
  espera(r.tarde, { saldos: { a: 900 }, pagos: ['auto 100 a'], pendiente: 30 });
  espera(r.otro_pago, { saldos: { a: 880 }, pagos: ['auto 100 a', 'manual 20 a'], pendiente: 0 });
  espera(r.anulado, { saldos: { a: 1000 }, pagos: ['auto anulado 0 a'], pendiente: 130 });   // deshecho a mano en un equipo: queda deshecho
});

test('tarjeta con arranque: resumen pagado a mano en un equipo y débito más otro pago en el atrasado', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const cards = [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 100, payAccountId: 'a', resetAt: Date.UTC(2026, 10, 1), resetDay: '2026-11-01' }];
    return O.caso(H.base({ cards, cardDues: [{ id: 'd1', cardId: 'v', due: '2026-12-10', amount: 100 }] }), '2026-12-08', H.pagarResumen(100), '2026-12-10', () => { O.abrir(); O.pagar(20); });
  });
  espera(r, { saldos: { a: 880 }, pagos: ['manual 100 a', 'manual 20 a'], pendiente: 0 });
});

test('cuenta de Cartera con una lectura nueva: manda la lectura y el resumen no queda pagado dos veces', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const base = H.base({ cardCharges: [O.c1], accounts: [{ id: 'a', name: 'IOL', type: 'bank', balance: 1000, currency: 'ARS', fuente: 'cartera:x', carteraGen: '2026-12-01T10:00:00Z' }] });
    const a = H.equipo(base, '2026-12-08', () => { O.pagar(100); Object.assign(S.accounts[0], { balance: 777, carteraGen: '2026-12-08T10:00:00Z' }); });
    const b = H.equipo(base, '2026-12-10', () => { O.abrir(); O.pagar(20); });
    H.fecha('2026-12-12');
    return H.dos(base, a, b).map(s => [H.saldo(s), s.cardPayments.map(x => `${x.kind} ${x.amount}`).sort()]);
  });
  expect(r).toEqual([[777, ['manual 100', 'manual 20']], [777, ['manual 100', 'manual 20']]]);
});
