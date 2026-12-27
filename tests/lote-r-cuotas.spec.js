// Tarjeta sin arranque: un equipo paga el resumen desde Cuotas y el otro, sin verlo, borra, saca o achica una de sus compras. Lo que se pagó
// de más queda a favor y baja el resumen siguiente. Un débito automático repetido no: sigue a la vista con su aviso. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const propias = () => {
  const c0 = { id: 'c0', cardId: 'v', date: '2026-11-15', amount: 200, mode: 'nowInst', installments: 2, category: '', name: 'Otra' };
  const c1 = { id: 'c1', cardId: 'v', date: '2026-11-15', amount: 400, mode: 'now1', category: '', name: 'Tele' };
  const auto = (d, amount, x) => Object.assign({ id: 'auto:v:' + d, key: 'auto:v:' + d, cardId: 'v', date: d, amount, accountId: 'a', kind: 'auto' }, x);
  window.R = {
    c0, c1, auto,
    base: () => H.equipo(H.base({ cardCharges: [c0, c1] }), '2026-11-20', () => cardsCatchUp()),
    cuotas: s => H.equipo(s, '2026-11-28', () => CMCuotas.toggle('c0', null)),
    acciones: {
      borrar: () => deleteCardCharge('c1'),
      sacar: () => { openEditCardCharge('c1'); document.getElementById('txnAccount').value = 'a'; onTxnPaymentChange(); addTransaction(); },
      bajar: () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign(JSON.parse(JSON.stringify(S.cardCharges.find(c => c.id === 'c1'))), { amount: 250 })); },
    },
    // Compra nueva de 500 y se llega al vencimiento de enero.
    nueva: s => H.equipo(s, '2026-12-12', () => { S.cardCharges.push({ id: 'n1', cardId: 'v', date: '2026-12-12', amount: 500, mode: 'now1', category: '', name: 'Nueva' }); cardsCatchUp(); }),
    enero: s => H.equipo(s, '2027-01-10', () => cardsCatchUp()),
    ver: s => { S = JSON.parse(JSON.stringify(s)); const k = S.cards[0]; return { cobra: s.cardPayments.filter(p => p.key === 'auto:v:2027-01-10').reduce((n, p) => n + p.amount, 0), usado: cardUsed(k), aviso: _ccChequeo(k), saldo: H.saldo(s) }; },
  };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

for (const [accion, cobra, saldo] of [['borrar', 200, 300], ['sacar', 200, -100], ['bajar', 450, 50]]) {
  test(`pagado desde Cuotas en un equipo y ${accion} la compra en el otro: lo que sobró baja el resumen siguiente`, async ({ cmPage: p }) => {
    const r = await p.evaluate(accion => {
      const base = R.base(), B = R.cuotas(base), A = H.equipo(base, '2026-11-28', R.acciones[accion]);
      return { pagado: B.cardPayments.map(x => x.via + ' ' + x.amount), todos: H.dos(base, A, B).flatMap(m => {
        const n = R.nueva(m), e = R.enero(n), otro = R.enero(H.equipo(n, '2026-12-13', () => { S.transactions.unshift({ id: 'z1', date: '2026-12-13', name: 'Otro', type: 'expense', amount: 0, currency: 'ARS', accountId: 'a', category: '' }); }));
        return [e, ...H.dos(n, e, otro)].map(R.ver);   // y con el débito de enero hecho en los dos equipos
      }) };
    }, accion);
    expect(r.pagado).toEqual(['cuotas 500']);
    r.todos.forEach(x => expect(x).toEqual({ cobra, usado: 0, aviso: '', saldo }));
  });
}

test('si era la única compra de ese resumen, lo pagado también queda a favor', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const s = H.base({ cardPayments: [R.auto('2026-12-10', 400, { via: 'cuotas' })] }); S = JSON.parse(JSON.stringify(s));
    return { antes: _ccFavorHtml(S.cards[0], cardUsed(S.cards[0])), aviso: _ccChequeo(S.cards[0]), enero: R.ver(R.enero(R.nueva(s))) };
  });
  expect(r.antes).toContain('$400 a favor'); expect(r.aviso).toBe('');
  expect(r.enero).toMatchObject({ cobra: 100, usado: 0, aviso: '' });
});

test('un débito automático repetido no se vuelve plata a favor: se cobra lo de siempre y queda el aviso', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const D = '2026-12-10', cu = { via: 'cuotas' }, casos = {
      'la misma clave dos veces': [[R.c0, R.c1], [R.auto(D, 500), R.auto(D, 500)]],
      'Cuotas y después el automático': [[R.c0, R.c1], [R.auto(D, 500, cu), R.auto(D, 500)]],
      'automático y después Cuotas': [[R.c0, R.c1], [R.auto(D, 500), R.auto(D, 500, cu)]],
      'otra fecha': [[R.c0, R.c1], [R.auto(D, 500), R.auto('2026-12-05', 500)]],
      'Cuotas en una fecha que no es vencimiento': [[R.c0, R.c1], [R.auto(D, 500), R.auto('2026-12-05', 500, cu)]],
    };
    return Object.entries(casos).map(([n, [cardCharges, cardPayments]]) => [n, R.ver(R.enero(R.nueva(H.base({ cardCharges, cardPayments }))))]);
  });
  expect(r).toHaveLength(5);
  r.forEach(([n, x]) => { expect(x.cobra, n).toBe(600); expect(x.aviso, n).toMatch(/no coincide|menos que cero/); });
});

test('un débito automático único y de más queda a favor, igual que en una tarjeta con arranque', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => [{}, { resetAt: Date.UTC(2026, 10, 1), resetDay: '2026-11-01' }].map(x => R.ver(R.enero(R.nueva(H.base({ cards: [Object.assign(H.base().cards[0], x)], cardCharges: [R.c0], cardPayments: [R.auto('2026-12-10', 500)] }))))));
  r.forEach(x => expect(x).toMatchObject({ cobra: 200, usado: 0, aviso: '' }));   // 100 de la cuota + 500 nuevos - 400 de más
});

test('pagado desde Cuotas en uno y débito automático del mismo resumen en el otro: cuenta una sola vez', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const base = R.base(), B = R.cuotas(base), A = H.equipo(base, '2026-12-10', () => cardsCatchUp());
    return H.dos(base, A, B).map(m => R.ver(R.enero(R.nueva(m))));
  });
  r.forEach(x => expect(x).toMatchObject({ cobra: 600, usado: 0, aviso: '', saldo: -100 }));
});

// [cobra enero, usado] sin corregir; corregido a lo que debía; corregido y después sobran 100 más; corregido a 50 más de lo que debía.
// Con arranque, lo de siempre (control): el cambio es solo para tarjetas sin arranque.
for (const [arranque, esperado] of [[false, [[400, 0], [700, 0], [600, 0], [700, 50]]], [true, [[400, 0], [400, 300], [300, 300], [400, 350]]]]) {
  test(arranque ? 'con arranque, corregir «Lo que debés hoy» sigue dando lo mismo que antes' : 'sin arranque, lo corregido en «Lo que debés hoy» manda: el sobrante anterior no se descuenta otra vez y el posterior sí', async ({ cmPage: p }) => {
    const r = await p.evaluate(arranque => {
      const card = Object.assign(H.base().cards[0], arranque ? { resetAt: Date.UTC(2026, 10, 1), resetDay: '2026-11-01' } : {});
      const corregir = (s, a) => H.equipo(s, '2026-12-11', () => { openCardModal('v'); document.getElementById('cardOpeningUsed').value = String(a); saveCard(); });
      // Diciembre se pagó 500 desde Cuotas y vale 200: sobran 300.
      const viejo = H.base({ cards: [card], cardCharges: [Object.assign({}, R.c0, { amount: 400 })], cardPayments: [R.auto('2026-12-10', 500, { via: 'cuotas' })] });
      const fin = s => { const v = R.ver(R.enero(R.nueva(s))); return [[v.cobra, v.usado], v.aviso]; };
      const mas = s => H.equipo(s, '2026-12-11', () => { S.cardPayments[0].amount += 100; });   // después de corregir sobran 100 más
      return [viejo, corregir(viejo, 200), mas(corregir(viejo, 200)), corregir(viejo, 250)].map(fin);
    }, arranque);
    // Enero: 200 de la cuota y 500 de la compra nueva.
    expect(r.map(x => x[0])).toEqual(esperado);
    if (!arranque) r.forEach(x => expect(x[1]).toBe(''));
  });
}
