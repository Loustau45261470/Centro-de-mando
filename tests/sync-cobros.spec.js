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
      for (const [nom, r] of [['B', _mergeStates(R.clon(b), R.clon(B), R.clon(m))], ['A', _mergeStates(R.clon(b), R.clon(A), R.clon(m))], ['guardó y no se enteró', _mergeStates(R.clon(b), R.clon(m), R.clon(m))], ['sin llegar a guardar', _mergeStates(R.clon(b), R.clon(m), R.clon(A))]]) if (R.ver(r) !== R.ver(m)) malas.push([cuales, x, y, nom].join(' ') + ' → ' + R.ver(r) + ' en vez de ' + R.ver(m));
    }
    return malas;
  });
  expect(malas.slice(0, 8)).toEqual([]);
});

const AVISO = 'Editaste en un equipo una compra que en el otro ya se cobró: quedó como estaba. Para editarla, deshacé el cobro primero.';
const EDITAR = `(() => { const pone = (c, fn) => { _coverRevert(c); if (c.type === 'cover') S.accounts[0].balance += c.amount; fn(c); if (c.type === 'cover') S.accounts[0].balance -= c.amount; _coverApply(c); };
  window.EDITA = {
    monto: (c) => pone(c, () => { c.amount = 200; c.cover.periods.forEach((q) => { q.amount = 200 / c.cover.periods.length; }); }),
    unMes: (c) => pone(c, () => { c.cover.periods = [{ month: '2026-12', amount: 400, collected: 0 }]; }),
    persona: (c) => pone(c, () => { c.cover.accountId = 'm'; c.cover.who = 'Mamá'; }),
    personaNueva: (c) => pone(c, () => { delete c.cover.accountId; c.cover.who = 'Tía'; }),
    noLaCubreNadie: (c) => { _coverRevert(c); delete c.cover; if (c.type === 'cover') c.type = 'expense'; },
  }; })()`;

test('uno edita la compra y el otro la cobra: queda como estaba, con el cobro, y avisa', async ({ cmPage }) => {
  await cmPage.evaluate(EDITAR);
  const malas = await conApp(cmPage, (AVISO) => {
    const malas = [], avisos = []; window.showToast = (m) => avisos.push(m);
    for (const id of ['c1', 'c2']) for (const k of Object.keys(EDITA)) for (const monto of [40, 150, 700]) {
      const b = R.base(['c1', 'c2']), A = R.en(b, () => EDITA[k](_coverItemById(id))), B = R.en(b, () => R.cobro(monto, 'b')), caso = [id, k, monto].join(' ');
      const ver = (s) => { const c = R.clon(s); c.accounts = c.accounts.filter((a) => a.name !== 'A cobrar · Tía' || a.balance); return R.ver(c); };
      const cobrada = B.coverCollections[0].applied.some((x) => x.chargeId === id);
      [[A, B], [B, A]].forEach(([l, c], o) => {
        avisos.length = 0; const m = _mergeStates(R.clon(b), R.clon(l), R.clon(c));
        if (!cobrada) { if (avisos.length) malas.push(caso + ' avisó de más'); return; }   // el cobro fue a otra compra: la edición queda
        if (ver(m) !== ver(B) || avisos.join() !== AVISO) malas.push([caso, o, ver(m), 'en vez de', ver(B), avisos.length].join(' '));
      });
      avisos.length = 0; _mergeStates(R.clon(b), R.clon(A), R.clon(b)); if (avisos.length) malas.push(caso + ' avisó sin cobro');
    }
    return malas;
  }, AVISO);
  expect(malas.slice(0, 8)).toEqual([]);
});

test('persona recién creada en la edición descartada: no le queda deuda, ni al repetir la combinación', async ({ cmPage }) => {
  await cmPage.evaluate(EDITAR);
  const malas = await conApp(cmPage, () => {
    const malas = [], tia = (m) => { const a = m.accounts.find((x) => x.name === 'A cobrar · Tía'); return a ? a.balance : 0; };
    for (const id of ['c1', 'c2']) {
      const b = R.base([id]), A = R.en(b, () => EDITA.personaNueva(_coverItemById(id))), B = R.en(b, () => R.cobro(40, 'b')), N = R.en(b, () => EDITA.noLaCubreNadie(_coverItemById(id)));
      const m = _mergeStates(R.clon(b), R.clon(A), R.clon(B)), r = _mergeStates(R.clon(b), R.clon(A), R.clon(m)), q = _mergeStates(R.clon(b), R.clon(A), R.clon(N)), q2 = _mergeStates(R.clon(b), R.clon(A), R.clon(q));
      malas.push([m, r, q, q2].map(tia).join(' '));
    }
    return malas;
  });
  expect(malas).toEqual(['0 0 0 0', '0 0 0 0']);
});

test('deshacer y volver a cobrar lo mismo, con el otro equipo que también deshizo: el mes queda cobrado', async ({ cmPage }) => {
  const r = await conApp(cmPage, () => {
    const b0 = R.base(['c1']), b = R.en(b0, () => R.cobro(400, 'b')), id = b.coverCollections[0].id;
    const A = R.en(b, () => undoCoverCollection(id)), B = R.en(b, () => { undoCoverCollection(id); R.cobro(400, 'b'); });
    return [_mergeStates(b, B, A), _mergeStates(b, A, B)].map((m) => [m.coverCollections.length, m.cardCharges[0].cover.periods.reduce((n, q) => n + q.collected, 0), m.coverCollections.flatMap((c) => c.applied).reduce((n, x) => n + x.amount, 0), Math.round(m.accounts[2].balance * 100) === R.falta(m)].join(' '));
  });
  expect(r[0]).toBe(r[1]);
  expect(r[0]).toMatch(/^1 (\d+) \1 true$/);
});

test('uno deshace un cobro y borra la compra, el otro la cobra: vuelve con lo cobrado que tiene registro', async ({ cmPage }) => {
  const malas = await conApp(cmPage, () => {
    const malas = [];
    for (const id of ['c1', 'c2']) {
      const b = R.en(R.base([id]), () => R.cobro(40, 'b')), cid = b.coverCollections[0].id;
      const A = R.en(b, () => R.cobro(30, 'a')), B = R.en(b, () => { undoCoverCollection(cid); S.cardCharges = S.cardCharges.filter((c) => c.id !== id); const t = S.transactions.find((x) => x.id === id); if (t) { S.accounts[0].balance += t.amount; S.transactions = S.transactions.filter((x) => x !== t); } S.accounts[2].balance -= 400; });
      [[A, B], [B, A]].forEach(([l, c], o) => { const m = _mergeStates(R.clon(b), R.clon(l), R.clon(c)), it = m.cardCharges.concat(m.transactions).find((x) => x.id === id), cob = it.cover.periods.reduce((n, q) => n + q.collected, 0); if (cob !== 30 || m.accounts[2].balance !== 370) malas.push([id, o, cob, m.accounts[2].balance].join(' ')); });
    }
    return malas;
  });
  expect(malas).toEqual([]);
});

test('uno deshace y borra la compra, el otro deshace y vuelve a cobrar lo mismo: la compra queda, con su cobro', async ({ cmPage }) => {
  const malas = await conApp(cmPage, () => {
    const malas = [];
    for (const id of ['c1', 'c2']) {
      const b = R.en(R.base([id]), () => R.cobro(40, 'b')), cid = b.coverCollections[0].id;
      const A = R.en(b, () => { undoCoverCollection(cid); R.cobro(40, 'a'); }), B = R.en(b, () => { undoCoverCollection(cid); const x = _coverItemById(id); _coverRevert(x); if (x.type === 'cover') { S.accounts[0].balance += x.amount; S.transactions = S.transactions.filter((y) => y !== x); } else S.cardCharges = S.cardCharges.filter((y) => y !== x); });
      [[A, B], [B, A]].forEach(([l, c], o) => { const m = _mergeStates(R.clon(b), R.clon(l), R.clon(c)); if (R.ver(m) !== R.ver(A)) malas.push([id, o, R.ver(m), 'en vez de', R.ver(A)].join(' ')); });
      const solo = _mergeStates(R.clon(b), R.clon(B), R.clon(b)); if (solo.cardCharges.concat(solo.transactions).some((x) => x.id === id)) malas.push(id + ' no se pudo borrar');
    }
    return malas;
  });
  expect(malas).toEqual([]);
});

test('persona recién creada, corregida a mano mientras la nube ya la tenía: queda la corrección más nueva', async ({ cmPage }) => {
  const r = await conApp(cmPage, () => {
    const b = R.base(['c1']), con = (balance, ajusteTs, tx) => { const s = R.clon(b); s.accounts.push(Object.assign({ id: 'n', name: 'A cobrar · Tía', type: 'prestamo', currency: 'ARS', balance }, ajusteTs ? { ajusteTs } : {})); if (tx) s.transactions.push({ id: 'g', date: '2026-10-05', name: 'g', type: 'expense', amount: 50, currency: 'ARS', accountId: 'n' }); return s; };
    const ve = (l, c) => { const n = _mergeStates(R.clon(b), R.clon(l), R.clon(c)).accounts.find((x) => x.id === 'n'); return n.balance + ' ' + (n.ajusteTs || '-'); };
    const N = con(700), M = con(900, 20, 1), V = con(300, 10);
    return [ve(M, N), ve(N, M), ve(M, V), ve(V, M), ve(con(650, 0, 1), N)];
  });
  expect(r).toEqual(['900 20', '900 20', '900 20', '900 20', '650 -']);
});

test('secuencias largas al azar entre dos equipos: cobrar, deshacer, editar, borrar el extra y sincronizar', async ({ cmPage }) => {
  test.setTimeout(240000);
  await cmPage.evaluate(EDITAR);
  const r = await conApp(cmPage, async (SEM) => {
    let sem = +SEM; const az = (n) => { sem = (sem * 1103515245 + 12345) % 2147483648; return Math.floor(sem / 65536) % n; };
    const malas = []; let pasos = 0, edits = 0, borradas = 0;
    for (let v = 0; v < 400; v++) {
      const ini = R.base([['c1'], ['c2'], ['c1', 'c2']][az(3)]), eq = [0, 1].map(() => ({ base: R.clon(ini), s: R.clon(ini) })), hist = [], hechos = new Map(), plata = (m) => JSON.stringify([m.accounts.map((a) => [a.id, a.balance]), m.coverCollections.map((c) => c.applied)]); let nube = R.clon(ini), repite = 0;
      const sinc = (e) => { const m = _mergeStates(R.clon(e.base), R.clon(e.s), R.clon(nube)), m2 = _mergeStates(R.clon(e.base), R.clon(e.s), R.clon(m)); const m3 = _mergeStates(R.clon(e.base), R.clon(m), R.clon(nube)); if (plata(m) !== plata(m2) || plata(m) !== plata(m3)) repite = 1; nube = R.clon(m); e.s = R.clon(m); e.base = R.clon(m); };
      for (let k = 5 + az(5); k--;) {
        const n = az(2), e = eq[n], q = az(9); pasos++;
        if (q < 4) { const x = [40, 100, 150, 250, 33.33][az(5)], cta = 'ab'[az(2)]; e.s = R.en(e.s, () => R.cobro(x, cta)); hist.push(n + ' cobra ' + x); }
        else if (q < 5) { const cs = e.s.coverCollections.filter((c) => c.applied.length); if (cs.length) { const id = cs[az(cs.length)].id; e.s = R.en(e.s, () => undoCoverCollection(id)); hechos.set(id, 1); hist.push(n + ' deshace'); } }
        else if (q < 6) { const t = _coverItems; const c = e.s.cardCharges.concat(e.s.transactions.filter((x) => x.type === 'cover')).find((x) => x.cover && !x.cover.periods.some((y) => y.collected > 0)); const como = ['monto', 'unMes', 'persona', 'personaNueva', 'noLaCubreNadie'][az(5)]; if (c && c.amount === 400) { e.s = R.en(e.s, () => EDITA[como](_coverItemById(c.id))); edits++; hist.push(n + ' edita ' + como); } }
        else if (q < 7 && az(4) === 0) { const c = e.s.cardCharges.concat(e.s.transactions).find((x) => x.cover && !x.cover.periods.some((y) => y.collected > 0)); if (c) { e.s = R.en(e.s, () => { const x = _coverItemById(c.id); _coverRevert(x); if (x.type === 'cover') { S.accounts[0].balance += x.amount; S.transactions = S.transactions.filter((y) => y !== x); } else S.cardCharges = S.cardCharges.filter((y) => y !== x); }); borradas++; hist.push(n + ' borra ' + c.id); } }
        else { sinc(e); hist.push(n + ' sincroniza'); }
      }
      sinc(eq[0]); sinc(eq[1]); sinc(eq[0]);
      const m = eq[0].s, items = m.cardCharges.concat(m.transactions).filter((x) => x.cover), mal = [];
      if (repite) mal.push('repetir cambia'); if (JSON.stringify(eq[0].s) !== JSON.stringify(eq[1].s)) mal.push('distintos');
      items.forEach((c) => { if (Math.abs(c.cover.periods.reduce((n, q) => n + q.amount, 0) - c.amount) > 0.001) mal.push('meses no suman'); c.cover.periods.forEach((q) => { if (q.collected > q.amount + 0.001) mal.push('mes excedido'); const s = m.coverCollections.flatMap((x) => x.applied).filter((x) => x.chargeId === c.id && x.month === q.month).reduce((n, x) => n + x.amount, 0); if (Math.abs(s - q.collected) > 0.001) mal.push('cobrado sin registro'); }); });
      m.accounts.filter((x) => x.type === 'prestamo').map((x) => x.id).forEach((a) => { const falta = items.filter((c) => c.cover.accountId === a).reduce((n, c) => n + c.cover.periods.reduce((w, q) => w + q.amount - q.collected, 0), 0); if (Math.abs(falta - m.accounts.find((x) => x.id === a).balance) > 0.001) mal.push('deuda de ' + a); });
      const extra = m.transactions.filter((t) => t.coverCollectionId).reduce((n, t) => n + t.amount, 0), apl = m.coverCollections.flatMap((x) => x.applied).reduce((n, x) => n + x.amount, 0), gasto = m.transactions.filter((t) => !t.coverCollectionId).reduce((n, t) => n + t.amount, 0) - ini.transactions.reduce((n, t) => n + t.amount, 0);
      if (Math.abs(m.accounts[0].balance + m.accounts[1].balance - 2000 - extra - apl + gasto) > 0.001) mal.push('cuentas');
      m.coverCollections.forEach((c) => { if (hechos.has(c.id)) mal.push('reapareció'); });
      if (mal.length) malas.push(v + ' [' + [...new Set(mal)].join(', ') + '] ' + hist.join(' · '));
      if (v % 20 === 0) await new Promise((ok) => setTimeout(ok, 0));
    }
    return { malas: malas.slice(0, 12), total: malas.length, pasos, edits, borradas };
  }, process.env.SEMC || 715);   // SEMC=<semilla> prueba otras secuencias
  console.log('SECUENCIAS', JSON.stringify({ total: r.total, pasos: r.pasos, edits: r.edits, borradas: r.borradas }));
  expect(r.malas).toEqual([]);
  expect(r.edits).toBeGreaterThan(80);
  expect(r.borradas).toBeGreaterThan(20);
});
