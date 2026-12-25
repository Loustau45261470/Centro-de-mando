// T29: cobros de una compra que cubre otra persona, registrados en los dos equipos. Los meses de `cover.periods` no tienen id y lo cobrado de
// cada mes tiene que ser la suma de los cobros que quedaron. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

function ayudas() {
  const clon = (o) => JSON.parse(JSON.stringify(o)), r2 = (n) => Math.round(n * 100) / 100, C = {};
  // `tipo`: 'cardCharges' (tarjeta) o 'transactions' (gasto de una cuenta).
  C.base = (tipo, previo) => {
    const s = { accounts: ['a', 'p'].map((id) => ({ id, name: id, type: id === 'p' ? 'prestamo' : 'bank', balance: 1000, currency: 'ARS' })), transactions: [], moves: [], cardPayments: [], repartos: [], cardCharges: [], coverCollections: [] };
    const cover = { accountId: 'p', periods: [{ month: '2026-11', amount: 100, collected: previo ? 5 : 0 }, { month: '2026-12', amount: 100, collected: 0 }] };   // 5 = cobrado de antes, sin su cobro guardado
    s[tipo].push(tipo === 'cardCharges' ? { id: 'c1', date: '2026-11-10', amount: 200, mode: 'now1', cover } : { id: 'c1', date: '2026-11-10', type: 'cover', amount: 200, accountId: 'a', currency: 'ARS', cover });
    s.accounts[1].balance = previo ? 195 : 200;
    return s;
  };
  const item = (s) => s.cardCharges.concat(s.transactions).find((x) => x.id === 'c1');
  C.cobro = (s, id, month, amount) => {
    const p = item(s).cover.periods.find((x) => x.month === month); p.collected = r2(p.collected + amount);
    s.coverCollections.push({ id, date: '2026-12-11', accountId: 'p', toAccountId: 'a', applied: [{ chargeId: 'c1', month, amount }] });
    s.accounts[0].balance = r2(s.accounts[0].balance + amount); s.accounts[1].balance = r2(s.accounts[1].balance - amount);
  };
  C.deshacer = (s, id) => {
    const c = s.coverCollections.find((x) => x.id === id); s.coverCollections = s.coverCollections.filter((x) => x !== c);
    c.applied.forEach((x) => { const p = item(s).cover.periods.find((q) => q.month === x.month); p.collected = r2(p.collected - x.amount); s.accounts[0].balance = r2(s.accounts[0].balance - x.amount); s.accounts[1].balance = r2(s.accounts[1].balance + x.amount); });
  };
  C.ver = (s) => ({ meses: item(s).cover.periods.map((p) => [p.month, p.amount, p.collected]), cobros: s.coverCollections.map((c) => c.id).sort(), debe: s.accounts[1].balance });
  // Combina en los dos órdenes (quién guarda primero).
  C.dos = (b, eqA, eqB, sinBase) => { const x = clon(b), y = clon(b); eqA(x); eqB(y); const B = () => (sinBase ? null : clon(b)); return [_mergeStates(B(), clon(x), clon(y)), _mergeStates(B(), clon(y), clon(x))]; };
  C.clon = clon;
  window.C = C;
}
const correr = async (p, fn, a) => { await p.evaluate(ayudas); await p.evaluate(() => { window._syncEv = () => {}; window.showToast = () => {}; }); return p.evaluate(fn, a); };

for (const tipo of ['cardCharges', 'transactions']) {
  test.describe(tipo === 'cardCharges' ? 'compra con tarjeta' : 'gasto de una cuenta', () => {
    const esperar = (r, esp) => { expect(r[0]).toEqual(esp); expect(r[1]).toEqual(esp); };
    test('los dos cobran el mismo mes: un solo mes, con la suma', async ({ cmPage }) => {
      const r = await correr(cmPage, (t) => C.dos(C.base(t), (s) => C.cobro(s, 'k1', '2026-11', 60), (s) => C.cobro(s, 'k2', '2026-11', 40)).map(C.ver), tipo);
      esperar(r, { meses: [['2026-11', 100, 100], ['2026-12', 100, 0]], cobros: ['k1', 'k2'], debe: 100 });
    });
    test('los dos cobran el mismo monto del mismo mes', async ({ cmPage }) => {
      const r = await correr(cmPage, (t) => C.dos(C.base(t), (s) => C.cobro(s, 'k1', '2026-11', 50), (s) => C.cobro(s, 'k2', '2026-11', 50)).map(C.ver), tipo);
      esperar(r, { meses: [['2026-11', 100, 100], ['2026-12', 100, 0]], cobros: ['k1', 'k2'], debe: 100 });
    });
    test('cada uno cobra un mes distinto', async ({ cmPage }) => {
      const r = await correr(cmPage, (t) => C.dos(C.base(t), (s) => C.cobro(s, 'k1', '2026-11', 100), (s) => C.cobro(s, 'k2', '2026-12', 30.55)).map(C.ver), tipo);
      esperar(r, { meses: [['2026-11', 100, 100], ['2026-12', 100, 30.55]], cobros: ['k1', 'k2'], debe: 69.45 });
    });
    test('uno deshace un cobro y el otro cobra; lo cobrado de antes sin su registro se conserva', async ({ cmPage }) => {
      const r = await correr(cmPage, (t) => { const b = C.base(t, true); C.cobro(b, 'k0', '2026-11', 20); return C.dos(b, (s) => C.deshacer(s, 'k0'), (s) => C.cobro(s, 'k2', '2026-11', 30)).map(C.ver); }, tipo);
      esperar(r, { meses: [['2026-11', 100, 35], ['2026-12', 100, 0]], cobros: ['k2'], debe: 165 });
    });
    test('un cobro en uno y otra cosa en el otro: queda igual que siempre', async ({ cmPage }) => {
      const r = await correr(cmPage, (t) => C.dos(C.base(t), (s) => C.cobro(s, 'k1', '2026-11', 60), (s) => { s.cardCharges.concat(s.transactions).find((x) => x.id === 'c1').name = 'Nombre'; }).map(C.ver), tipo);
      esperar(r, { meses: [['2026-11', 100, 60], ['2026-12', 100, 0]], cobros: ['k1'], debe: 140 });
    });
    test('sin versión en común (rescate): no se duplican los meses', async ({ cmPage }) => {
      const r = await correr(cmPage, (t) => C.dos(C.base(t), (s) => C.cobro(s, 'k1', '2026-11', 60), (s) => C.cobro(s, 'k2', '2026-11', 40), true).map(C.ver).map((x) => [x.meses, x.cobros]), tipo);
      esperar(r, [[['2026-11', 100, 100], ['2026-12', 100, 0]], ['k1', 'k2']]);
    });
  });
}

test('400 mezclas al azar: lo cobrado es la suma de los cobros y la deuda, lo que falta', async ({ cmPage }) => {
  const malas = await correr(cmPage, () => {
    let sem = 20261225; const az = (n) => { sem = (sem * 1103515245 + 12345) % 2147483648; return Math.floor(sem / 65536) % n; };
    const malas = []; let k = 0;
    const jugar = (s) => { for (let i = az(3) + 1; i--;) { const cs = s.coverCollections; if (cs.length && az(3) === 0) C.deshacer(s, cs[az(cs.length)].id); else C.cobro(s, 'k' + (++k), az(2) ? '2026-11' : '2026-12', (az(3000) + 1) / 100); } };
    for (let n = 0; n < 400; n++) {
      const b = C.base(az(2) ? 'cardCharges' : 'transactions', !!az(2)); if (az(2)) jugar(b);
      const antes = C.ver(b).meses[0][2], ini = b.coverCollections.flatMap((c) => c.applied).filter((x) => x.month === '2026-11').reduce((t, x) => t + x.amount, 0), resto = Math.round((antes - ini) * 100);
      C.dos(b, jugar, jugar).forEach((s, i) => {
        const v = C.ver(s), suma = (m) => Math.round(s.coverCollections.flatMap((c) => c.applied).filter((x) => x.month === m).reduce((t, x) => t + x.amount, 0) * 100);
        const esp = [resto + suma('2026-11'), suma('2026-12')], debe = 20000 - esp[0] - esp[1];
        if (v.meses.length !== 2 || v.meses.some((m, j) => Math.round(m[2] * 100) !== esp[j]) || Math.round(v.debe * 100) !== debe) malas.push([n, i, JSON.stringify(v), esp.join()].join(' '));
      });
    }
    return malas;
  });
  expect(malas).toEqual([]);
});
