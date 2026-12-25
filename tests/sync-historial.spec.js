// Historial de patrimonio (nwHistory) y por cuenta (accountHistory): un solo punto por día al combinar dos equipos. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

function ayudas() {
  const clon = o => JSON.parse(JSON.stringify(o));
  window._syncEv = () => {}; window.showToast = () => {};
  const CLAVES = ['accounts', 'transactions', 'nwHistory', 'accountHistory', 'cards', 'cardCharges', 'cardPayments'];
  const poner = e => CLAVES.forEach(k => { S[k] = clon(e[k] || []); });
  const foto = () => clon(Object.fromEntries(CLAVES.map(k => [k, S[k]])));
  const H = { clon, hoy: '2026-12-25' };
  window.getActiveDate = () => H.hoy;
  H.base = () => ({ accounts: [{ id: 'u', name: 'Ualá', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'e', name: 'Efectivo', type: 'cash', balance: 500, currency: 'ARS' }],
    transactions: [], nwHistory: [{ date: '2026-12-20', value: 1500, c: 1 }],
    accountHistory: [{ date: '2026-12-20', accountId: 'u', balance: 1000 }, { date: '2026-12-20', accountId: 'e', balance: 500 }] });
  // Un equipo gasta `monto` de la cuenta `cta` el día `dia`.
  H.gastar = (estado, id, cta, monto, dia) => {
    poner(estado); H.hoy = dia || '2026-12-25';
    S.transactions.push({ id, date: H.hoy, amount: monto, type: 'expense', currency: 'ARS', accountId: cta, name: id });
    S.accounts.find(a => a.id === cta).balance -= monto;
    snapshotNW(); const f = foto(); H.hoy = '2026-12-25'; return f;
  };
  H.combinar = (b, l, c) => _mergeStates(clon(b), clon(l), clon(c));
  H.ver = (e, dia) => ({
    saldos: e.accounts.map(a => a.balance),
    total: e.nwHistory.filter(h => h.date === (dia || '2026-12-25')).map(h => h.value),
    cuentas: ['u', 'e'].map(id => e.accountHistory.filter(h => h.date === (dia || '2026-12-25') && h.accountId === id).map(h => h.balance)),
  });
  window.H = H;
}
const correr = async (p, fn, arg) => { await p.evaluate(ayudas); return p.evaluate(fn, arg); };
const DOS = { saldos: [700, 500], total: [1200], cuentas: [[700], [500]] };

test('los dos registran el mismo día: queda un punto, con el patrimonio y los saldos combinados', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(), x = H.gastar(b, 'x', 'u', 100), y = H.gastar(b, 'y', 'u', 200);
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => H.ver(m));
  });
  expect(r).toEqual([DOS, DOS]);
});

test('el día ya tenía punto y lo cambian los dos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.gastar(H.base(), 'antes', 'e', 50), x = H.gastar(b, 'x', 'u', 100), y = H.gastar(b, 'y', 'u', 200);
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => H.ver(m));
  });
  const esperado = { saldos: [700, 450], total: [1150], cuentas: [[700], [450]] };
  expect(r).toEqual([esperado, esperado]);
});

test('los dos gastan lo mismo: el punto cuenta los dos gastos', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base();
    return H.ver(H.combinar(b, H.gastar(b, 'x', 'u', 100), H.gastar(b, 'y', 'u', 100)));
  });
  expect(r).toEqual({ saldos: [800, 500], total: [1300], cuentas: [[800], [500]] });
});

test('gastan de cuentas distintas y uno usa la tarjeta', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(); b.cards = [{ id: 't', name: 'Visa', limit: 9000, closeDay: 20, dueDay: 5, openingUsed: 0 }];
    const x = H.gastar(b, 'x', 'u', 100), y = H.gastar(b, 'y', 'e', 200);
    y.cardCharges.push({ id: 'cc', cardId: 't', date: '2026-12-25', amount: 40, mode: 'now1', installments: 1, name: 'c' });
    y.nwHistory[1].value -= 40;
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => H.ver(m));
  });
  const esperado = { saldos: [900, 300], total: [1160], cuentas: [[900], [300]] };
  expect(r).toEqual([esperado, esperado]);
});

test('volver a combinar no cambia nada y no se toca el estado de la app', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(), x = H.gastar(b, 'x', 'u', 100), y = H.gastar(b, 'y', 'u', 200);
    const m = H.combinar(b, x, y), antesS = S, texto = JSON.stringify(S);
    const l = H.clon(x), c = H.clon(y), l0 = JSON.stringify(l), c0 = JSON.stringify(c);
    _mergeStates(b, l, c);
    return { iguales: [H.combinar(b, x, m), H.combinar(m, m, m), H.combinar(y, m, m), H.combinar(b, m, y)].map(o => JSON.stringify(H.ver(o)) === JSON.stringify(H.ver(m))),
      intacto: S === antesS && JSON.stringify(S) === texto && JSON.stringify(l) === l0 && JSON.stringify(c) === c0 };
  });
  expect(r).toEqual({ iguales: [true, true, true, true], intacto: true });
});

test('un día anterior registrado por los dos queda con un solo punto, y el de hoy con el total real', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(), x = H.gastar(b, 'x', 'u', 100, '2026-12-24');
    const y = H.gastar(H.gastar(b, 'y', 'u', 200, '2026-12-24'), 'z', 'e', 10);
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => ({ ayer: H.ver(m, '2026-12-24').total.length, ctaAyer: H.ver(m, '2026-12-24').cuentas.map(c => c.length), hoy: H.ver(m),
      orden: m.nwHistory.map(h => h.date).join() }));
  });
  const esperado = { ayer: 1, ctaAyer: [1, 1], hoy: { saldos: [700, 490], total: [1190], cuentas: [[700], [490]] }, orden: '2026-12-20,2026-12-24,2026-12-25' };
  expect(r).toEqual([esperado, esperado]);
});

test('si registra uno solo, sus puntos quedan como estaban', async ({ cmPage: p }) => {
  const r = await correr(p, () => {
    const b = H.base(), x = H.gastar(b, 'x', 'u', 100), otro = H.clon(b); otro.transactions = [];
    return [H.combinar(b, x, otro), H.combinar(b, otro, x)].map(m => JSON.stringify([m.nwHistory, m.accountHistory]) === JSON.stringify([x.nwHistory, x.accountHistory]));
  });
  expect(r).toEqual([true, true]);
});
