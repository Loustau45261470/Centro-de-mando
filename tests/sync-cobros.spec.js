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

// Con las funciones de la app: combinar dos cobros tiene que dar lo mismo que registrarlos uno después del otro (en alguno de los dos órdenes).
function reales(hoy) {
  window.getActiveDate = () => hoy; window.saveState = () => {}; window.renderFinanzasTab = () => {}; window.snapshotNW = () => {}; window.closeModal = () => {}; window.confirm = () => true;
  const clon = (o) => JSON.parse(JSON.stringify(o)), R = {}, M = ['2026-10', '2026-11', '2026-12', '2027-02'];
  R.vacia = clon(S);
  // c1 (tarjeta) y c2 (gasto de cuenta), los dos de «Papá»; 4 meses de 100 cada una, el último todavía no vence.
  R.base = (cuales) => {
    const s = clon(R.vacia), cover = () => ({ accountId: 'p', who: 'Papá', periods: M.map((month) => ({ month, amount: 100, collected: 0 })) });
    s.accounts = [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'b', name: 'Caja', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'p', name: 'A cobrar · Papá', type: 'prestamo', balance: 400 * cuales.length, currency: 'ARS' }, { id: 'm', name: 'A cobrar · Mamá', type: 'prestamo', balance: 0, currency: 'ARS' }];
    s.transactions = cuales.includes('c2') ? [{ id: 'c2', date: '2026-10-06', name: 'c2', type: 'cover', amount: 400, accountId: 'a', currency: 'ARS', cover: cover() }] : [];
    s.cardCharges = cuales.includes('c1') ? [{ id: 'c1', date: '2026-10-05', desc: 'c1', amount: 400, cardId: 'v', mode: 'now1', cover: cover() }] : [];
    s.moves = []; s.cardPayments = []; s.repartos = []; s.coverCollections = []; s.cards = [];
    return s;
  };
  R.en = (s, fn) => { const antes = S; S = clon(s); fn(); const r = clon(S); S = antes; return r; };
  R.cobro = (monto, cuenta) => {
    const g = (id) => document.getElementById(id);
    openCoverCollect('p'); g('cvAmount').value = String(monto).replace('.', ','); g('cvToAcc').value = cuenta || 'a'; saveCoverCollect();
    if (g('cvErr').textContent) throw new Error(g('cvErr').textContent);
  };
  R.ver = (s) => {
    const items = s.cardCharges.concat(s.transactions.filter((t) => t.type === 'cover'));
    return JSON.stringify({ meses: items.map((c) => [c.id, c.cover.periods.map((q) => [q.month, q.amount, q.collected])]).sort(), saldos: s.accounts.map((a) => [a.id, a.balance]),
      extra: Math.round(s.transactions.filter((t) => t.coverCollectionId).reduce((n, t) => n + t.amount, 0) * 100) / 100 });
  };
  R.falta = (s) => s.cardCharges.concat(s.transactions.filter((t) => t.type === 'cover')).reduce((n, c) => n + c.cover.periods.reduce((m, q) => m + Math.round((q.amount - q.collected) * 100), 0), 0);
  R.clon = clon; window.R = R;
}
const conApp = async (page, fn, a) => { await page.evaluate(reales, '2026-12-20'); await page.evaluate(() => { window._syncEv = () => {}; window.showToast = () => {}; }); return page.evaluate(fn, a); };

test('dos cobros a la vez = uno después del otro, y deshacerlos deja todo como al principio', async ({ cmPage }) => {
  const malas = await conApp(cmPage, () => {
    const malas = [], pares = [[100, 100], [250, 80], [250, 250], [500, 500], [60, 40], [50, 50], [33.33, 99.99], [300, 0.01], [120, 700]];
    for (const cuales of [['c1'], ['c2'], ['c1', 'c2']]) for (const [x, y] of pares) for (const cta of ['a', 'b']) {
      const b = R.base(cuales), A = R.en(b, () => R.cobro(x, 'a')), B = R.en(b, () => R.cobro(y, cta));
      const seg = [R.ver(R.en(A, () => R.cobro(y, cta))), R.ver(R.en(B, () => R.cobro(x, 'a')))];
      [_mergeStates(R.clon(b), R.clon(A), R.clon(B)), _mergeStates(R.clon(b), R.clon(B), R.clon(A))].forEach((m, k) => {
        const caso = [cuales, x, y, cta, k].join(' ');
        if (!seg.includes(R.ver(m))) malas.push(caso + ' → ' + R.ver(m) + ' en vez de ' + seg[0]);
        const deuda = Math.round(m.accounts[2].balance * 100); if (deuda !== R.falta(m)) malas.push(caso + ' deuda ' + deuda + ' falta ' + R.falta(m));
        // un cobro que entró entero como ingreso extra no se deshace desde la compra (igual que al registrarlo solo)
        if (m.coverCollections.every((c) => c.applied.length)) for (const inv of [false, true]) {
          const ids = m.coverCollections.map((c) => c.id), v = R.en(m, () => (inv ? ids.reverse() : ids).forEach((id) => undoCoverCollection(id)));
          if (R.ver(v) !== R.ver(b)) malas.push(caso + ' deshacer → ' + R.ver(v));
        }
        const otra = _mergeStates(R.clon(B), R.clon(m), R.clon(B)); if (R.ver(otra) !== R.ver(m)) malas.push(caso + ' no es estable');
      });
    }
    return malas;
  });
  expect(malas.slice(0, 12)).toEqual([]);
});

test('uno edita la compra (monto, meses o persona) y el otro cobra: los meses suman la compra y la deuda es lo que falta', async ({ cmPage }) => {
  const malas = await conApp(cmPage, () => {
    const malas = [], EDITA = {
      monto: (c) => { c.amount = 200; c.cover.periods.forEach((q) => { q.amount = 50; }); },
      unMes: (c) => { c.cover.periods = [{ month: '2026-12', amount: 400, collected: 0 }]; },
      otrosMeses: (c) => { c.cover.periods = [{ month: '2026-11', amount: 150, collected: 0 }, { month: '2026-12', amount: 250, collected: 0 }]; },
      persona: (c) => { c.cover.accountId = 'm'; c.cover.who = 'Mamá'; },
    };
    for (const id of ['c1', 'c2']) for (const k of Object.keys(EDITA)) for (const monto of [40, 150, 300]) {
      const b = R.base([id]);
      const A = R.en(b, () => { const c = _coverItemById(id), antes = c.amount; _coverRevert(c); if (c.type === 'cover') S.accounts[0].balance += c.amount; EDITA[k](c); if (c.type === 'cover') S.accounts[0].balance -= c.amount; _coverApply(c); });
      const B = R.en(b, () => R.cobro(monto, 'b'));
      [_mergeStates(R.clon(b), R.clon(A), R.clon(B)), _mergeStates(R.clon(b), R.clon(B), R.clon(A))].forEach((m, o) => {
        const c = m.cardCharges.concat(m.transactions.filter((t) => t.type === 'cover'))[0], caso = [id, k, monto, o].join(' ');
        const suma = c.cover.periods.reduce((n, q) => n + q.amount, 0), deuda = Math.round((m.accounts[2].balance + m.accounts[3].balance) * 100), propia = Math.round(m.accounts.find((a) => a.id === c.cover.accountId).balance * 100);
        const extra = m.transactions.filter((t) => t.coverCollectionId).reduce((n, t) => n + t.amount, 0), cobrado = c.cover.periods.reduce((n, q) => n + q.collected, 0);
        if (suma !== c.amount || deuda !== R.falta(m) || propia !== deuda || c.cover.periods.some((q) => q.collected > q.amount) || cobrado + extra !== monto || m.accounts[1].balance !== 1000 + monto) malas.push(caso + ' → ' + R.ver(m));
      });
    }
    return malas;
  });
  expect(malas.slice(0, 12)).toEqual([]);
});

test('los dos cambian los meses sin cobrar: queda un reparto entero, no una mezcla', async ({ cmPage }) => {
  const r = await conApp(cmPage, () => {
    const b = R.base(['c1']), con = (l) => R.en(b, () => { S.cardCharges[0].cover.periods = l.map(([month, amount]) => ({ month, amount, collected: 0 })); });
    const A = con([['2026-10', 150], ['2026-11', 250]]), B = con([['2026-10', 100], ['2026-12', 300]]);
    return [_mergeStates(b, A, B), _mergeStates(b, B, A)].map((m) => m.cardCharges[0].cover.periods.map((q) => q.month + ':' + q.amount).join(' '));
  });
  expect(r).toEqual(['2026-10:100 2026-12:300', '2026-10:150 2026-11:250']);
});

test('cobró uno solo, o nadie: igual que sin este paso; y combinar no toca los estados de entrada', async ({ cmPage }) => {
  const r = await conApp(cmPage, () => {
    const b = R.base(['c1', 'c2']), malas = [], real = _cobrosCombinar;
    const nota = (s) => R.en(s, () => { S.cardCharges[0].desc = 'otro nombre'; }), sinPaso = (...a) => { window._cobrosCombinar = (x, y, z, o) => o; try { return JSON.stringify(_mergeStates(...a)); } finally { window._cobrosCombinar = real; } };
    const A = R.en(b, () => R.cobro(250, 'a')), B = R.en(b, () => R.cobro(700, 'b'));
    for (const [x, y] of [[A, b], [b, A], [A, nota(b)], [nota(b), B], [nota(b), b], [A, A]]) if (JSON.stringify(_mergeStates(R.clon(b), R.clon(x), R.clon(y))) !== sinPaso(R.clon(b), R.clon(x), R.clon(y))) malas.push('cambia');
    const e = [b, A, B].map(R.clon), antes = JSON.stringify(e); _mergeStates(...e); if (JSON.stringify(e) !== antes) malas.push('mutó la entrada');
    if (sinPaso(R.clon(b), R.clon(A), R.clon(B)) === JSON.stringify(_mergeStates(R.clon(b), R.clon(A), R.clon(B)))) malas.push('el control no apaga el paso');
    return malas;
  });
  expect(r).toEqual([]);
});

test('deshacer un cobro ya sincronizado antes de recibir la combinación del otro equipo: no reaparece', async ({ cmPage }) => {
  const malas = await conApp(cmPage, () => {
    const malas = [];
    for (const [x, y] of [[250, 250], [100, 100], [300, 40], [500, 500]]) for (let n = 0; n < 6; n++) {   // ids al azar: varias vueltas
      const b = R.base(['c1', 'c2']), A = R.en(b, () => R.cobro(x, 'a')), B = R.en(b, () => R.cobro(y, 'b'));
      const nube = _mergeStates(R.clon(b), R.clon(B), R.clon(A)), id = A.coverCollections[0].id;   // A ya estaba en la nube; B combina y guarda
      if (JSON.stringify(nube.coverCollections.find((c) => c.id === id)) !== JSON.stringify(A.coverCollections[0])) malas.push(x + ' ' + y + ' cambió el cobro ya guardado');
      const A2 = R.en(A, () => undoCoverCollection(id)), m = _mergeStates(R.clon(A), R.clon(A2), R.clon(nube));
      if (m.coverCollections.some((c) => c.id === id) || Math.round(m.accounts[2].balance * 100) !== R.falta(m) || m.accounts[0].balance !== 1000 || m.accounts[1].balance !== 1000 + y) malas.push(x + ' ' + y + ' → ' + R.ver(m));
    }
    return malas;
  });
  expect(malas).toEqual([]);
});

test('repetir la combinación contra la versión de antes (confirmación perdida) no suma nada dos veces', async ({ cmPage }) => {
  const malas = await conApp(cmPage, () => {
    const malas = [];
    for (const cuales of [['c1'], ['c1', 'c2']]) for (const [x, y] of [[100, 100], [250, 250], [500, 500], [120, 700], [60, 40]]) {
      const b = R.base(cuales), A = R.en(b, () => R.cobro(x, 'a')), B = R.en(b, () => { R.cobro(y, 'b'); R.cobro(30, 'a'); }), m = _mergeStates(R.clon(b), R.clon(B), R.clon(A));
      for (const [nom, r] of [['B', _mergeStates(R.clon(b), R.clon(B), R.clon(m))], ['A', _mergeStates(R.clon(b), R.clon(A), R.clon(m))], ['al revés', _mergeStates(R.clon(b), R.clon(m), R.clon(B))]]) if (R.ver(r) !== R.ver(m)) malas.push([cuales, x, y, nom].join(' ') + ' → ' + R.ver(r) + ' en vez de ' + R.ver(m));
    }
    return malas;
  });
  expect(malas.slice(0, 8)).toEqual([]);
});

test('cambiar la persona en un equipo mientras el otro cobra: avisa que hay que revisar', async ({ cmPage }) => {
  const r = await conApp(cmPage, () => {
    const b = R.base(['c1', 'c2']), avisos = []; window.showToast = (m) => avisos.push(m);
    const A = R.en(b, () => { const c = _coverItemById('c1'); _coverRevert(c); c.cover.accountId = 'm'; c.cover.who = 'Mamá'; _coverApply(c); }), B = R.en(b, () => R.cobro(250, 'b'));
    avisos.length = 0; _mergeStates(R.clon(b), R.clon(A), R.clon(b)); const solo = avisos.length; _mergeStates(R.clon(b), R.clon(A), R.clon(B));
    return { solo, avisos };
  });
  expect(r).toEqual({ solo: 0, avisos: ['Una compra cambió de persona mientras el otro equipo la cobraba: revisá los saldos «A cobrar»'] });
});
