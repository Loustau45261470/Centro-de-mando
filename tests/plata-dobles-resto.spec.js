// Reintegros y pagos dobles al combinar dos equipos: lo que faltaba de T106 a T108. Primero casos sueltos (y los que NO se pueden
// quitar), después por el camino real de guardado (_fbDoSave, transacción y red de bajas). Corre en compu y celular. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');

function ayudasResto() {
  const compra = (id, date) => ({ id, cardId: 'v', date: date || '2026-12-01', amount: 1000, mode: 'now1', name: id, refund: { pct: 10, amount: 100, cardId: 'v', accountId: '' } });
  window.R = {
    base: (...ids) => H.equipo(H.base({ cardCharges: ids.map(id => compra(id)) }), '2026-12-01', () => {
      S.cardCharges.forEach(c => _addRefund(c, c.name, c.date)); materializeCardExpenses();
    }),
    editar: (id, cambios) => { _txnEditChargeId = id; _saveEditedCardCharge(Object.assign({}, S.cardCharges.find(c => c.id === id), cambios)); },
    otro: (id, cuanto) => S.cardPayments.push({ id: 'extra' + cuanto, key: 'refund:' + id + ':2', cardId: 'v', date: '2026-12-02', amount: 100, kind: 'refund', refundOf: id, note: 'otro' }),
    ver: s => s.cardPayments.filter(p => p.kind === 'refund').map(p => p.refundOf + ' ' + p.amount).sort(),
    saldo: s => H.saldo(H.equipo(s, '2027-01-10', applyCardAutoPayments)),
  };
}
const preparar = async p => { await p.evaluate(ayudas); await p.evaluate(ayudasResto); };

test('T108: los dos cambian la fecha de la compra sin cambiar el reintegro: queda uno, como en un equipo', async ({ cmPage: p }) => {
  await preparar(p);
  const r = await p.evaluate(() => {
    const base = R.base('c1');
    const A = H.equipo(base, '2026-12-03', () => R.editar('c1', { date: '2026-12-02' })), B = H.equipo(base, '2026-12-03', () => R.editar('c1', { date: '2026-12-03' }));
    const ver = s => ({ reintegros: R.ver(s), saldo: R.saldo(s) });
    return { uno: ver(A), dos: H.dos(base, A, B).map(ver) };
  });
  expect(r.uno).toEqual({ reintegros: ['c1 100'], saldo: 100 });
  r.dos.forEach(x => expect(x).toEqual(r.uno));
});

test('T108: no quita reintegros legítimos', async ({ cmPage: p }) => {
  await preparar(p);
  const r = await p.evaluate(() => {
    const fecha = (id, d) => () => R.editar(id, { date: d });
    const los = (base, a, b) => H.dos(base, H.equipo(base, '2026-12-03', a), H.equipo(base, '2026-12-03', b)).map(R.ver);
    const uno = R.base('c1'), dos = R.base('c1', 'c2');
    const conDos = H.equipo(uno, '2026-12-02', () => R.otro('c1', 1));
    return {
      // dos compras distintas con el mismo reintegro
      ambas: los(dos, () => { fecha('c1', '2026-12-02')(); fecha('c2', '2026-12-02')(); }, () => { fecha('c1', '2026-12-03')(); fecha('c2', '2026-12-03')(); }),
      cruzadas: los(dos, fecha('c1', '2026-12-02'), fecha('c2', '2026-12-03')),
      // dos reintegros reales de la misma compra, ya sincronizados
      yaDos: los(conDos, () => { S.txnCategories.x = 'a'; }, () => { S.txnCategories.y = 'b'; }),
      // el del ancestro sigue vivo en los dos lados y cada uno agrega otro
      vivo: los(uno, () => R.otro('c1', 2), () => R.otro('c1', 3)),
      // un lado lo recrea y el otro conserva el del ancestro y agrega un segundo
      unoVivo: los(uno, fecha('c1', '2026-12-02'), () => R.otro('c1', 4)),
      // borrado y recreado en un solo equipo
      unSolo: los(uno, fecha('c1', '2026-12-02'), () => { S.txnCategories.y = 'b'; }),
      // los dos le ponen montos distintos
      montos: los(uno, () => R.editar('c1', { refund: { pct: 12, amount: 120, cardId: 'v', accountId: '' } }), () => R.editar('c1', { refund: { pct: 15, amount: 150, cardId: 'v', accountId: '' } })),
    };
  });
  const cada = (lados, esperado) => lados.forEach(x => expect(x).toEqual(esperado));
  cada(r.ambas, ['c1 100', 'c2 100']);
  cada(r.cruzadas, ['c1 100', 'c2 100']);
  cada(r.yaDos, ['c1 100', 'c1 100']);
  cada(r.vivo, ['c1 100', 'c1 100', 'c1 100']);
  cada(r.unoVivo, ['c1 100', 'c1 100']);
  cada(r.unSolo, ['c1 100']);
  cada(r.montos, ['c1 120', 'c1 150']);
});

test('T106: volver a combinar lo mismo no repite el aviso', async ({ cmPage: p }) => {
  await preparar(p);
  const n = await p.evaluate(() => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'nowInst', installments: 3, name: 'Tele' }] });
    const A = H.equipo(base, '2026-12-01', () => CMCuotas.toggle('c1')), B = H.equipo(base, '2026-12-02', H.pagarResumen(100));
    const avisos = [];
    window.showToast = t => avisos.push(String(t));
    for (let i = 0; i < 3; i++) H.dos(base, A, B);
    return avisos.filter(t => t.includes('un solo pago')).length;
  });
  expect(n).toBe(1);
});
