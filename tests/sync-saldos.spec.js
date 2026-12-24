// T4: saldos al combinar dos equipos. El saldo de cada cuenta tiene que corresponder a los registros que quedaron. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

// Ayudas inyectadas: cada una hace lo mismo que la app (registro + saldo).
function ayudas() {
  const clon = o => JSON.parse(JSON.stringify(o));
  const H = {};
  H.base = () => ({
    accounts: ['a', 'b', 'p'].map(id => ({ id, name: id, type: id === 'p' ? 'prestamo' : 'bank', balance: 1000, currency: 'ARS' })),
    transactions: [], moves: [], cardPayments: [], repartos: [], cardCharges: [], coverCollections: [],
  });
  H.s = (s, id, d) => { const a = s.accounts.find(x => x.id === id); a.balance = Math.round((a.balance + d) * 100) / 100; };
  H.tx = (s, id, acc, amount, extra) => {
    const t = Object.assign({ id, date: '2026-12-10', name: id, type: 'expense', amount, currency: 'ARS', accountId: acc }, extra);
    s.transactions.push(t);
    if (!t.pending && !t.cardChargeId && !t.repartoId) H.s(s, acc, t.type === 'income' ? amount : -amount);
  };
  const efecto = t => (t.type === 'income' ? t.amount : -t.amount);
  H.borrar = (s, id) => { const t = s.transactions.find(x => x.id === id); if (!t.pending) H.s(s, t.accountId, -efecto(t)); s.transactions = s.transactions.filter(x => x !== t); };
  H.editar = (s, id, cambio) => { const t = s.transactions.find(x => x.id === id); if (!t.pending) H.s(s, t.accountId, -efecto(t)); Object.assign(t, cambio); if (!t.pending) H.s(s, t.accountId, efecto(t)); };
  H.mover = (s, id, de, a, amount) => { s.moves.push({ id, date: '2026-12-10', from: de, to: a, amount }); H.s(s, de, -amount); H.s(s, a, amount); };
  H.pagar = (s, id, acc, amount) => { s.cardPayments.push({ id, key: id, cardId: 'v', date: '2026-12-10', amount, accountId: acc, kind: 'auto' }); H.s(s, acc, -amount); };
  H.anular = (s, id) => { const p = s.cardPayments.find(x => x.id === id); H.s(s, p.accountId, p.amount); p.amount = 0; p.anulado = true; };
  H.reparto = (s, id, acc, amount) => { s.repartos.push({ id, date: '2026-12-10', amount, accountId: acc, meses: 2, desde: '2026-12' }); H.s(s, acc, -amount); };
  H.cubierta = (s, id, amount) => { s.cardCharges.push({ id, date: '2026-12-10', amount, mode: 'now1', cover: { accountId: 'p', periods: [{ month: '2026-12', amount, collected: 0 }] } }); H.s(s, 'p', amount); };
  H.cobro = (s, id, chargeId, amount) => { s.coverCollections.push({ id, date: '2026-12-11', accountId: 'p', toAccountId: 'a', applied: [{ chargeId, month: '2026-12', amount }] }); H.s(s, 'a', amount); H.s(s, 'p', -amount); };
  H.adelanto = (s, id, acc, amount) => { s.cardCharges.push({ id, date: '2026-12-10', amount, mode: 'advance', toAccountId: acc }); H.s(s, acc, amount); };
  H.saldos = s => Object.fromEntries(s.accounts.map(a => [a.id, a.balance]));
  // Combina en los dos órdenes (quién guarda primero) partiendo de `inicio` (registros previos ya sincronizados).
  H.dos = (inicio, eqA, eqB) => {
    const b = H.base(); if (inicio) inicio(b);
    const x = clon(b), y = clon(b); eqA(x); eqB(y);
    return [_mergeStates(clon(b), clon(x), clon(y)), _mergeStates(clon(b), clon(y), clon(x))].map(H.saldos);
  };
  H.clon = clon;
  H.corregir = (s, id, valor, ts) => { const a = s.accounts.find(x => x.id === id); a.balance = valor; a.ajusteTs = ts; };   // como saveEditAccount
  window.H = H;
}
const correr = async (p, fn) => { await p.evaluate(ayudas); await p.evaluate(() => { window._syncEv = () => {}; window.showToast = () => {}; }); return p.evaluate(fn); };
const iguales = (r, esp) => { expect(r[0]).toEqual(esp); expect(r[1]).toEqual(esp); };

test('movimientos distintos en cada equipo se suman', async ({ cmPage: p }) => {
  const r = await correr(p, () => H.dos(null, s => H.tx(s, 't1', 'a', 100), s => H.tx(s, 't2', 'a', 30.55)));
  iguales(r, { a: 869.45, b: 1000, p: 1000 });
});

test('el mismo registro creado en los dos descuenta una sola vez (fondo y débito automático)', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const eq = s => { H.tx(s, 'pf_f_2026-11_a', 'a', 100); H.pagar(s, 'auto:v:2026-12-05', 'b', 200); };
    return H.dos(null, eq, eq);
  });
  iguales(r, { a: 900, b: 800, p: 1000 });
});

test('borrado en un equipo y editado en el otro: el movimiento que queda tiene su débito', async ({ cmPage: p }) => {
  const r = await correr(p, () => H.dos(s => H.tx(s, 't1', 'a', 100), s => H.borrar(s, 't1'), s => H.editar(s, 't1', { name: 'otro' })));
  iguales(r, { a: 900, b: 1000, p: 1000 });
});

test('monto en un equipo, cuenta o nombre en el otro', async ({ cmPage: p }) => {
  const r = await correr(p, () => [
    H.dos(s => H.tx(s, 't1', 'a', 100), s => H.editar(s, 't1', { amount: 150 }), s => H.editar(s, 't1', { name: 'n' })),
    H.dos(s => H.tx(s, 't1', 'a', 100), s => H.editar(s, 't1', { amount: 150 }), s => H.editar(s, 't1', { accountId: 'b' })),
  ]);
  iguales(r[0], { a: 850, b: 1000, p: 1000 });
  iguales(r[1], { a: 1000, b: 850, p: 1000 });
});

test('transferencias, pagos de tarjeta y deshacer, repartos, reintegro y adelanto', async ({ cmPage: p }) => {
  const r = await correr(p, () => [
    H.dos(s => H.pagar(s, 'm1', 'a', 200), s => { H.anular(s, 'm1'); H.mover(s, 'mv1', 'a', 'b', 50); }, s => { H.reparto(s, 'r1', 'a', 300); H.mover(s, 'mv2', 'b', 'a', 10); }),
    H.dos(s => H.pagar(s, 'm1', 'a', 200), s => H.anular(s, 'm1'), s => H.anular(s, 'm1')),
    H.dos(null, s => { H.tx(s, 't1', 'a', 100); H.tx(s, 'rf:t1', 'a', 20, { type: 'income', refundOf: 't1' }); }, s => H.adelanto(s, 'c1', 'a', 500)),
  ]);
  iguales(r[0], { a: 660, b: 1040, p: 1000 });
  iguales(r[1], { a: 1000, b: 1000, p: 1000 });
  iguales(r[2], { a: 1420, b: 1000, p: 1000 });
});

test('compras cubiertas, sus cobros y los gastos cubiertos desde una cuenta', async ({ cmPage: p }) => {
  const r = await correr(p, () => [
    H.dos(s => H.cubierta(s, 'c1', 400), s => H.cobro(s, 'k1', 'c1', 100), s => H.cubierta(s, 'c2', 50)),
    H.dos(null, s => { H.tx(s, 'g1', 'a', 70, { type: 'cover', cover: { accountId: 'p' } }); H.s(s, 'a', 0); H.s(s, 'p', 70); }, s => H.tx(s, 't1', 'a', 5)),
  ]);
  iguales(r[0], { a: 1100, b: 1000, p: 1350 });
  iguales(r[1], { a: 925, b: 1000, p: 1070 });
});

test('gasto programado que se aplica en los dos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const aplicar = s => { s.transactions[0].pending = false; H.s(s, 'a', -100); };
    return H.dos(s => H.tx(s, 't1', 'a', 100, { pending: true }), s => { aplicar(s); H.tx(s, 't2', 'a', 1); }, aplicar);
  });
  iguales(r, { a: 899, b: 1000, p: 1000 });
});

test('resto cambiado sin corrección marcada (cuentas sin ajusteTs): con movimiento, el mismo en los dos, o se suman', async ({ cmPage: p }) => {
  const r = await correr(p, () => [
    H.dos(null, s => H.s(s, 'a', 500), s => H.tx(s, 't1', 'a', 100)),
    H.dos(null, s => H.s(s, 'a', 500), s => H.s(s, 'a', 500)),
    H.dos(null, s => H.s(s, 'a', 500), s => H.s(s, 'a', -30)),
  ]);
  iguales(r[0], { a: 1400, b: 1000, p: 1000 });
  iguales(r[1], { a: 1500, b: 1000, p: 1000 });
  iguales(r[2], { a: 1470, b: 1000, p: 1000 });
});

test('varias rondas seguidas: el saldo no se corre', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    let nube = H.base();
    const eq = [0, 1].map(() => ({ s: H.base(), anc: H.base() }));
    const sync = e => { const n = H.clon(nube), m = _mergeStates(e.anc, H.clon(e.s), H.clon(n)); nube = H.clon(m); e.s = H.clon(m); e.anc = H.clon(m); };
    for (let v = 0; v < 6; v++) {
      H.tx(eq[0].s, 'x' + v, 'a', 0.1); H.tx(eq[1].s, 'y' + v, 'a', 0.2); H.mover(eq[v % 2].s, 'm' + v, 'a', 'b', 1);
      sync(eq[v % 2]); sync(eq[1 - v % 2]);
    }
    sync(eq[0]); sync(eq[1]);
    return [H.saldos(nube), H.saldos(eq[0].s), H.saldos(eq[1].s)];
  });
  r.forEach(x => expect(x).toEqual({ a: 992.2, b: 1006, p: 1000 }));
});

test('sin conflicto queda idéntico; datos raros no rompen; Cartera manda la más nueva', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(); b.accounts[0].balance = 1000.0000000001;
    const l = H.clon(b); l.transactions.push({ id: 'q', type: 'expense', amount: 5, accountId: 'a' }); l.accounts[0].balance = 995.0000000001;
    const uno = [JSON.stringify(_mergeStates(H.clon(b), H.clon(l), H.clon(b))) === JSON.stringify(l), JSON.stringify(_mergeStates(H.clon(b), H.clon(b), H.clon(l))) === JSON.stringify(l)];
    const raros = [
      H.dos(null, s => { s.transactions.push({ id: 'x', type: 'expense', amount: '100', accountId: 'a' }); H.s(s, 'a', -100); }, s => H.tx(s, 't', 'a', 1)),
      H.dos(null, s => { s.transactions.push({ id: 'x', type: 'expense', amount: NaN, accountId: 'a' }, { id: 'z', amount: 3 }, null); H.s(s, 'a', -7); }, s => H.tx(s, 't', 'a', 1)),
      H.dos(null, s => { s.accounts = s.accounts.filter(a => a.id !== 'b'); }, s => H.mover(s, 'm', 'a', 'b', 10)),
    ].map(x => x.length);
    const cartera = H.dos(s => { s.accounts[0].fuente = 'cartera:bonos'; s.accounts[0].carteraGen = '2026-12-01T00:00:00Z'; },
      s => { s.accounts[0].balance = 5000; s.accounts[0].carteraGen = '2026-12-03T00:00:00Z'; },
      s => { s.accounts[0].balance = 4000; s.accounts[0].carteraGen = '2026-12-02T00:00:00Z'; });
    return { uno, raros, cartera: cartera.map(x => x.a) };
  });
  expect(r).toEqual({ uno: [true, true], raros: [2, 2, 2], cartera: [5000, 5000] });
});

test('corrección a mano en los dos equipos: gana la más nueva, no se suman', async ({ cmPage: p }) => {
  const r = await correr(p, () => [
    H.dos(null, s => H.corregir(s, 'a', 950, 1), s => H.corregir(s, 'a', 940, 2)),
    H.dos(null, s => H.corregir(s, 'a', 950, 2), s => H.corregir(s, 'a', 940, 1)),
    H.dos(null, s => { H.corregir(s, 'a', 950, 1); H.mover(s, 'm1', 'a', 'b', 1); }, s => { H.corregir(s, 'a', 940, 2); H.tx(s, 't2', 'a', 2); }),
  ]);
  iguales(r[0], { a: 940, b: 1000, p: 1000 });
  iguales(r[1], { a: 950, b: 1000, p: 1000 });
  iguales(r[2], { a: 937, b: 1001, p: 1000 });
});

test('corrección en un equipo y movimiento en el otro: quedan las dos cosas; sin corrección no se agrega el campo', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(), l = H.clon(b), c = H.clon(b);
    H.corregir(l, 'a', 950, 1); H.tx(c, 't', 'a', 10);
    const x = H.clon(b); H.tx(x, 'u', 'a', 5);
    return { s: H.dos(null, s => H.corregir(s, 'a', 950, 1), s => H.tx(s, 't', 'a', 10)),
      ts: [_mergeStates(H.clon(b), H.clon(l), H.clon(c)), _mergeStates(H.clon(b), H.clon(c), H.clon(l))].map(m => m.accounts[0].ajusteTs),
      sin: _mergeStates(H.clon(b), H.clon(c), H.clon(x)).accounts.some(a => 'ajusteTs' in a) };
  });
  iguales(r.s, { a: 940, b: 1000, p: 1000 });
  expect(r.ts).toEqual([1, 1]);
  expect(r.sin).toBe(false);
});

test('movimientos de un año archivado en los dos equipos se suman', async ({ cmPage: p }) => {
  const r = await correr(p, () => H.dos(s => { s._archivo = { anios: [2025] }; }, s => H.tx(s, 'x', 'a', 100, { date: '2025-05-01' }), s => H.tx(s, 'y', 'a', 30, { date: '2025-06-01' })));
  iguales(r, { a: 870, b: 1000, p: 1000 });
});

test('correcciones en los dos y tres rondas más: no se corre', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    let nube = H.base();
    const eq = [0, 1].map(() => ({ s: H.base(), anc: H.base() }));
    const sync = e => { const m = _mergeStates(e.anc, H.clon(e.s), H.clon(nube)); nube = H.clon(m); e.s = H.clon(m); e.anc = H.clon(m); };
    H.corregir(eq[0].s, 'a', 950, 1); H.corregir(eq[1].s, 'a', 940, 2);
    sync(eq[0]); sync(eq[1]);
    const fotos = [H.saldos(nube).a];
    for (let v = 0; v < 3; v++) { H.tx(eq[0].s, 'x' + v, 'a', 1); H.tx(eq[1].s, 'y' + v, 'a', 2); sync(eq[0]); sync(eq[1]); sync(eq[0]); fotos.push(H.saldos(nube).a, H.saldos(eq[0].s).a); }
    return fotos;
  });
  expect(r).toEqual([940, 937, 937, 934, 934, 931, 931]);
});

test('al corregir el saldo en la app se marca ajusteTs solo si cambió', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    window.showToast = () => {};
    S.accounts.push({ id: 'aj', name: 'Prueba', type: 'bank', balance: 1000, currency: 'ARS', icon: 'x' });
    const guardar = (saldo, nombre) => { openEditAccount('aj'); document.getElementById('editAccName').value = nombre; if (saldo !== null) document.getElementById('editAccBalance').value = saldo; saveEditAccount(); return S.accounts.find(a => a.id === 'aj'); };
    const sin = 'ajusteTs' in guardar(null, 'Otra'), igual = 'ajusteTs' in guardar('1000', 'Otra'), t0 = Date.now(), a = guardar('950', 'Otra');
    return { sin, igual, saldo: a.balance, marcado: a.ajusteTs >= t0 && a.ajusteTs <= Date.now() };
  });
  expect(r).toEqual({ sin: false, igual: false, saldo: 950, marcado: true });
});
