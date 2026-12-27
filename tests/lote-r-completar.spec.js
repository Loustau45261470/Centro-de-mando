// Resumen ya debitado, compra que entra tarde y se completa desde Cuotas: el pago sigue siendo el del débito (sin `via`). Si el otro equipo
// borra esa compra, lo que se pagó de más queda a favor y baja el resumen siguiente, con o sin arranque. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

test.beforeEach(async ({ cmPage: p }) => {
  await p.evaluate(ayudas);
  await p.evaluate(() => {
    const compra = (id, date, amount, installments) => ({ id, cardId: 'v', date, amount, mode: installments ? 'nowInst' : 'now1', ...(installments ? { installments } : {}), category: '', name: id });
    const enero = s => H.equipo(s, '2027-01-10', () => cardsCatchUp());
    window.R = {
      compra, enero,
      tarjeta: arranque => Object.assign(H.base().cards[0], arranque ? { resetAt: Date.UTC(2026, 10, 1), resetDay: '2026-11-01' } : {}),
      nueva: s => H.equipo(s, '2026-12-12', () => { S.cardCharges.push(compra('n1', '2026-12-12', 500)); cardsCatchUp(); }),
      ver: s => { S = JSON.parse(JSON.stringify(s)); const k = S.cards[0]; return { cobra: s.cardPayments.filter(p => p.key === 'auto:v:2027-01-10').reduce((n, p) => n + p.amount, 0), usado: cardUsed(k), aviso: _ccChequeo(k), saldo: H.saldo(s) }; },
    };
  });
});

for (const arranque of [false, true]) {
  test(`completado desde Cuotas en un equipo y la compra borrada en el otro: el sobrante baja el resumen siguiente (${arranque ? 'con' : 'sin'} arranque)`, async ({ cmPage: p }) => {
    const r = await p.evaluate(arranque => {
      let base = H.equipo(H.base({ cards: [R.tarjeta(arranque)], cardCharges: [R.compra('c0', '2026-11-15', 100)] }), '2026-12-10', () => cardsCatchUp());
      base = H.equipo(base, '2026-12-11', () => { S.cardCharges.push(R.compra('t1', '2026-11-20', 400, 2)); });
      const A = H.equipo(base, '2026-12-11', () => CMCuotas.toggle('t1', null)), B = H.equipo(base, '2026-12-11', () => deleteCardCharge('t1'));
      const pago = A.cardPayments.map(x => [x.key, x.amount, x.via || '']), quedan = B.cardCharges.map(c => c.id);
      const unidos = H.dos(base, A, B), otra = unidos.flatMap(m => H.dos(base, m, B));   // y combinado otra vez
      return { pago, quedan, todos: [...unidos, ...otra].map(m => R.ver(R.enero(R.nueva(m)))) };
    }, arranque);
    expect(r.pago).toEqual([['auto:v:2026-12-10', 300, '']]);
    expect(r.quedan).toEqual(['c0']);
    // Salieron 100 + 200 en diciembre y 300 en enero.
    r.todos.forEach(x => expect(x).toEqual({ cobra: 300, usado: 0, aviso: '', saldo: 400 }));
  });
}

test('un pago guardado de antes, sin `via` y con sobrante: baja el resumen siguiente, y si ya se corrigió en Editar no', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const D = '2026-12-10', viejo = H.base({ cardCharges: [R.compra('c0', '2026-11-15', 100)], cardPayments: [{ id: 'auto:v:' + D, key: 'auto:v:' + D, cardId: 'v', date: D, amount: 300, accountId: 'a', kind: 'auto' }] });
    const corregido = H.equipo(viejo, '2026-12-11', () => { openCardModal('v'); document.getElementById('cardOpeningUsed').value = '0'; saveCard(); });
    return [viejo, corregido].map(s => R.ver(R.enero(R.nueva(s))));
  });
  expect(r[0]).toMatchObject({ cobra: 300, usado: 0, aviso: '' });
  expect(r[1]).toMatchObject({ cobra: 500, usado: 0, aviso: '' });
});
