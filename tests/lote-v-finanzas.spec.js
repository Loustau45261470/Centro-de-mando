// Dos arreglos de Finanzas: cambiar desde Movimientos el monto del gasto que registró un fondo cambia también lo acreditado (con uno y con dos
// equipos), y borrar una compra que pagó el saldo a favor lo dice y destaca «Queda a favor». Con las ventanas reales. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');

const propias = () => {
  const G = 'pf_f_2026-10_a', F = '2026-11-20', clon = o => JSON.parse(JSON.stringify(o));
  window.V = {
    G, F,
    base: (gastado, extra) => H.base({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 700, currency: 'ARS' }, { id: 'b', name: 'Otra', type: 'bank', balance: 500, currency: 'ARS' }],
      purchaseFunds: [{ id: 'f', name: 'Viaje', emoji: '', monthlyAmount: 300, accountId: 'a', createdMonth: '2026-10' }],
      purchaseFundLog: { f: { '2026-10': { credited: 300, met: true, txnId: G, manual: false } } }, purchaseFundSpends: gastado ? [{ id: 's1', fundId: 'f', desc: 'Pasaje', amount: gastado, date: '2026-11-03' }] : [],
      transactions: [Object.assign({ id: G, date: '2026-10-31', name: 'Fondo: Viaje', type: 'expense', amount: 300, currency: 'ARS', accountId: 'a' }, extra)] }),
    editar: campos => { openEditTxn(G); Object.entries(campos).forEach(([k, v]) => { document.getElementById('editTxn' + k).value = v; }); saveEditTxn(); closeModal('modal-edit-txn'); },
    ver: s => ({ saldos: s.accounts.map(a => a.balance).join(' '), credito: s.purchaseFundLog.f['2026-10'].credited, gasto: s.transactions.filter(t => t.id === G).map(t => t.amount).join(' ') }),
    // Las dos formas de juntarse, y otra vez con cada copia vieja.
    todos: (b, x, y) => { const m = (p, q, r) => _mergeStates(clon(p), clon(q), clon(r)); return H.dos(b, x, y).flatMap(r => [r, m(b, r, x), m(b, y, r), m(x, r, x), m(y, r, y)]); },
  };
  window.__avisos = []; window.showToast = t => { window.__avisos.push(t); };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

test('cambiar el monto del gasto de un fondo cambia lo acreditado; anular después devuelve lo justo', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const b = V.base(), e = c => H.equipo(b, V.F, () => V.editar(c)), baja = e({ Amount: '70' });
    return { baja: V.ver(baja), sube: V.ver(e({ Amount: '450,50' })), nombre: V.ver(e({ Name: 'Ahorro' })), cuenta: V.ver(e({ Amount: '70', Account: 'b' })),
      anulado: V.ver(H.equipo(baja, V.F, () => pfCancelCredit('f', '2026-10'))), aviso: window.__avisos[0], manual: baja.purchaseFundLog.f['2026-10'].manual };
  });
  expect(r).toMatchObject({ baja: { saldos: '930 500', credito: 70, gasto: '70' }, sube: { saldos: '549.5 500', credito: 450.5, gasto: '450.5' },
    nombre: { saldos: '700 500', credito: 300, gasto: '300' }, cuenta: { saldos: '1000 430', credito: 70, gasto: '70' }, anulado: { saldos: '1000 500', credito: 0, gasto: '' }, manual: true });
  expect(r.aviso).toBe('Movimiento actualizado. En el fondo "Viaje" ese mes queda en $70.');
});

test('no baja de lo ya gastado, y tipo, mes o repartir no se cambian desde acá', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const e = (g, c) => { window.__avisos.length = 0; const s = H.equipo(V.base(g), V.F, () => V.editar(c)); return { ...V.ver(s), aviso: window.__avisos.join(' ') }; };
    return { gastado: e(200, { Amount: '199,99' }), justo: e(200, { Amount: '200' }), tipo: e(0, { Type: 'income' }), mes: e(0, { Month: '2026-12' }) };
  });
  const igual = { saldos: '700 500', credito: 300, gasto: '300' };
  expect(r.gastado).toMatchObject(igual); expect(r.gastado.aviso).toContain('ya se gastó del fondo "Viaje"');
  expect(r.justo).toMatchObject({ saldos: '800 500', credito: 200, gasto: '200' });
  for (const k of ['tipo', 'mes']) { expect(r[k]).toMatchObject(igual); expect(r[k].aviso).toContain('anulá la acreditación en el fondo'); }
});

test('gasto y fondo que ya venían distintos: al cambiar el monto quedan iguales', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => { const b = V.base(0, { amount: 100 }); b.accounts[0].balance = 900; return V.ver(H.equipo(b, V.F, () => V.editar({ Amount: '250' }))); });
  expect(r).toEqual({ saldos: '750 500', credito: 250, gasto: '250' });
});

test('monto cambiado en un equipo contra otra novedad en el otro: gasto, fondo y saldo quedan juntos', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const b = V.base(), A = H.equipo(b, V.F, () => V.editar({ Amount: '70' }));
    const otro = { nada: () => {}, nombre: () => V.editar({ Name: 'Ahorro' }), cuenta: () => V.editar({ Account: 'b' }), monto: () => V.editar({ Amount: '500' }), anula: () => pfCancelCredit('f', '2026-10') };
    return Object.entries(otro).map(([k, f]) => ({ k, v: V.todos(b, A, H.equipo(b, V.F, f)).map(V.ver) }));
  });
  for (const { k, v } of r) for (const x of v) {
    expect(+x.gasto || 0, k).toBe(x.credito);
    const [a, b] = x.saldos.split(' ').map(Number);
    expect(a + b, k).toBe(1500 - x.credito);
    if (k === 'nada' || k === 'nombre' || k === 'cuenta') expect(x.credito, k).toBe(70);
  }
});

// ── Borrar una compra ya pagada ──
const compra = () => {
  window.B = {
    // La tarjeta tiene `favor` a favor de antes (pago marcado o pago de más) y se compra por 1000; o se paga después desde la cuenta.
    hacer: (como, arranque) => {
      const s = H.base({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 5000, currency: 'ARS' }] });
      if (arranque) Object.assign(s.cards[0], { resetAt: Date.parse('2026-11-01T12:00:00Z'), resetDay: '2026-11-01' });
      if (como !== 'despues') s.cardPayments.push(Object.assign({ id: 'p0', key: 'manual:p0', cardId: 'v', date: '2026-11-05', amount: 3000, accountId: 'a', kind: 'manual' }, como === 'marcado' ? { favor: true } : {}));
      return H.equipo(s, '2026-11-20', () => {
        S.cardCharges.push({ id: 'c1', cardId: 'v', date: '2026-11-20', amount: 1000, mode: 'now1', category: '', name: 'Prueba' });
        materializeCardExpenses();
        if (como === 'despues') { H.fecha('2026-11-21'); H.pagarResumen(1000)(); }
      });
    },
    abrir: s => { S = JSON.parse(JSON.stringify(s)); H.fecha('2026-11-21'); deleteCardCharge('c1'); },
    leer: () => { const c = id => document.getElementById(id); return { txt: c('ccDelTxt').textContent, favor: c('ccDelFavor').className, cuenta: c('ccDelCuenta').className, abierta: c('modal-cc-borrar').classList.contains('open') }; },
  };
};
for (const [como, arranque] of [['marcado', false], ['marcado', true], ['demas', true]]) {
  test(`la compra que pagó el saldo a favor (${como}, ${arranque ? 'con' : 'sin'} arranque) lo dice y destaca «Queda a favor»`, async ({ cmPage: p }) => {
    await p.evaluate(compra);
    const antes = await p.evaluate(([c, a]) => { const s = B.hacer(c, a); B.abrir(s); return { ...B.leer(), usado: cardUsed(S.cards[0]) }; }, [como, arranque]);
    expect(antes.abierta).toBe(true);
    expect(antes.txt).toContain('Esta compra la pagó el saldo a favor que ya tenías en Visa: por ella no salió plata de tus cuentas.');
    expect(antes.txt).not.toContain('ya pagaste');
    expect(antes.favor).toContain('btn-primary'); expect(antes.cuenta).toContain('btn-ghost'); expect(antes.cuenta).not.toContain('btn-primary');
    await p.locator('#ccDelFavor').click();
    expect(await p.evaluate(() => ({ usado: cardUsed(S.cards[0]), saldo: H.saldo(S), compras: S.cardCharges.length }))).toEqual({ usado: antes.usado - 1000, saldo: 5000, compras: 0 });
  });
}
test('la compra pagada después desde una cuenta sigue ofreciendo devolverla primero', async ({ cmPage: p }) => {
  await p.evaluate(compra);
  const r = await p.evaluate(() => { B.abrir(B.hacer('marcado')); closeModal('modal-cc-borrar'); B.abrir(B.hacer('despues')); return B.leer(); });
  expect(r.txt).toContain('De esta compra ya pagaste $1.000. ¿Qué hacemos con esa plata?');
  expect(r.cuenta).toContain('btn-primary'); expect(r.favor).toContain('btn-ghost'); expect(r.favor).not.toContain('btn-primary');
});
