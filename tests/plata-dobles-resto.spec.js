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

test('T108: editada en los dos con otro monto o fecha: un ingreso y un reintegro, los de la compra combinada', async ({ cmPage: p }) => {
  await preparar(p);
  const r = await p.evaluate(() => {
    const base = R.base('c1'), monto = m => ({ amount: m, refund: { pct: 10, amount: m / 10, cardId: 'v', accountId: '' } });
    const caso = (a, b) => {
      const A = H.equipo(base, '2026-12-28', () => R.editar('c1', a)), B = H.equipo(base, '2026-12-28', () => R.editar('c1', b));
      const ver = m => {
        const c = m.cardCharges[0], de = x => [x.amount, x.date];
        return { compra: [c.amount, c.date], ingresos: m.transactions.filter(t => t.refundOf).map(de), pagos: m.cardPayments.map(de), saldo: R.saldo(m) };
      };
      const dos = H.dos(base, A, B);
      return { dos: dos.map(ver), otraVez: [ver(H.dos(base, dos[0], B)[0]), ver(H.dos(base, A, dos[0])[0])], unos: [A, B].map(ver) };
    };
    // El resumen cierra el 27: el 28 cae en el siguiente.
    return { montos: caso(monto(3000), monto(4000)), fechaYmonto: caso({ date: '2026-12-28' }, monto(3000)), fechas: caso({ date: '2026-12-02' }, { date: '2026-12-28' }) };
  });
  const uno = (monto, fecha, saldo) => ({ compra: [monto, fecha], ingresos: [[monto / 10, fecha]], pagos: [[monto / 10, fecha]], saldo });
  const m3 = uno(3000, '2026-12-01', -1700), m4 = uno(4000, '2026-12-01', -2600), f2 = uno(1000, '2026-12-02', 100), f28 = uno(1000, '2026-12-28', 1000), fm = uno(3000, '2026-12-28', 1000);
  expect(r.montos.unos).toEqual([m3, m4]);
  expect(r.montos.dos).toEqual([m4, m3]);   // el mismo dato cambiado distinto: manda la nube, como en toda la compra
  expect(r.fechas.unos).toEqual([f2, f28]);
  expect(r.fechas.dos).toEqual([f28, f2]);
  expect(r.fechaYmonto.dos).toEqual([fm, fm]);
  expect(r.fechaYmonto.otraVez).toEqual([fm, fm]);
  r.montos.otraVez.concat(r.fechas.otraVez).forEach(x => expect(x).toEqual(uno(x.compra[0], x.compra[1], x.saldo)));   // siempre uno y coherente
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
    };
  });
  const cada = (lados, esperado) => lados.forEach(x => expect(x).toEqual(esperado));
  cada(r.ambas, ['c1 100', 'c2 100']);
  cada(r.cruzadas, ['c1 100', 'c2 100']);
  cada(r.yaDos, ['c1 100', 'c1 100']);
  cada(r.vivo, ['c1 100', 'c1 100', 'c1 100']);
  cada(r.unoVivo, ['c1 100', 'c1 100']);
  cada(r.unSolo, ['c1 100']);
});

// La combinación anota en el libro de bajas lo que decidió no rehacer. Si eso vuelve a aparecer (guardado que no llegó, otro equipo que
// lo sube después), la anotación se saca en el momento: no puede tapar una pérdida posterior.
test('libro de bajas: una baja decidida al combinar deja de contar si el registro reaparece', async ({ cmPage: p }) => {
  await preparar(p);
  const r = await p.evaluate(() => {
    const base = H.base({ cardCharges: [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }] });
    const A = H.equipo(base, '2026-12-08', H.pagarResumen(100)), B = H.equipo(base, '2026-12-10', applyCardAutoPayments);
    const id = 'auto:v:2026-12-10', repone = (nube, mio) => ((_redDeBajas(nube, mio, 'prueba') || {}).faltan || []).map(f => f.k);
    localStorage.setItem('_bajasManuales', '{}');
    const m = H.dos(base, A, B)[0];
    S = m; _bajasRetomar();
    const trasCombinar = repone(B, m), reintento = repone(B, m);   // el guardado no llegó y se reintenta: sigue sin reponerse
    const conPago = JSON.parse(JSON.stringify(m)); conPago.cardPayments.push(B.cardPayments[0]);
    S = conPago; _bajasRetomar();   // reaparece por la nube, sin ningún cambio de la persona
    return { trasCombinar, reintento, seFue: !m.cardPayments.some(x => x.id === id), trasReaparecer: repone(conPago, m) };
  });
  expect(r).toEqual({ trasCombinar: [], reintento: [], seFue: true, trasReaparecer: ['cardPayments|auto:v:2026-12-10'] });
});

// ── Por el camino real de guardado ──
const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
function casos() {
  const cuenta = () => {
    window.confirm = () => true;
    S.accounts = [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }];
    S.cards = [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'a' }];
    S.cardCharges = []; S.cardPayments = []; S.cardDues = []; S.transactions = []; S.repartos = []; S.purchaseFunds = [];
  };
  const aMano = () => {
    openCardPaymentModal('v');
    document.getElementById('ccPayAmount').value = '100';
    document.getElementById('ccPayAccount').value = 'a';
    saveCardPayment();
  };
  const conciliar = () => {
    if (!document.getElementById('ccConcilIn-v')) document.body.insertAdjacentHTML('beforeend', '<input id="ccConcilIn-v">');
    document.getElementById('ccConcilIn-v').value = '105';
    ccConciliar('v', true);
  };
  const conReintegro = () => {
    cuenta();
    S.cardCharges = [{ id: 'c1', cardId: 'v', date: '2026-12-01', amount: 1000, mode: 'now1', name: 'Compra', refund: { pct: 10, amount: 100, cardId: 'v', accountId: '' } }];
    _addRefund(S.cardCharges[0], 'Compra', '2026-12-01'); materializeCardExpenses();
  };
  const editar = cambios => () => { _txnEditChargeId = 'c1'; _saveEditedCardCharge(Object.assign({}, S.cardCharges[0], cambios)); };
  const monto = editar({ amount: 1200, refund: { pct: 10, amount: 120, cardId: 'v', accountId: '' } });
  window.C = {
    T106: { fechaBase: '2026-11-20', base: () => { cuenta(); S.cardCharges = [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 300, mode: 'nowInst', installments: 3, name: 'Tele' }]; materializeCardExpenses(); },
      A: ['2026-12-01', () => CMCuotas.toggle('c1')], B: ['2026-12-02', aMano], vence: '2026-12-10' },
    T107: { fechaBase: '2026-11-20', base: () => { cuenta(); S.cardCharges = [{ id: 'c1', cardId: 'v', date: '2026-11-15', amount: 100, mode: 'now1', name: 'Compra' }]; materializeCardExpenses(); },
      A: ['2026-12-01', conciliar], B: ['2026-12-01', conciliar], vence: '2026-12-10' },
    'T108 monto': { fechaBase: '2026-12-01', base: conReintegro, A: ['2026-12-02', monto], B: ['2026-12-02', monto], vence: '2027-01-10' },
    'T108 fecha': { fechaBase: '2026-12-01', base: conReintegro, A: ['2026-12-03', editar({ date: '2026-12-02' })], B: ['2026-12-03', editar({ date: '2026-12-03' })], vence: '2027-01-10' },
  };
}
const ESPERADO = {
  // Uno pagado desde Cuotas y otro a mano: nada prueba que sean el mismo pago, quedan los dos.
  T106: { antes: { saldo: 800, pagos: ['cuotas 100', 'manual 100'], ajustes: [], movs: 1 }, vencido: 800 },
  T107: { antes: { saldo: 1000, pagos: [], ajustes: [5], movs: 2 }, vencido: 895 },
  'T108 monto': { antes: { saldo: 1000, pagos: ['refund 120'], ajustes: [], movs: 2 }, vencido: -80 },
  'T108 fecha': { antes: { saldo: 1000, pagos: ['refund 100'], ajustes: [], movs: 2 }, vencido: 100 },
};
const ver = page => page.evaluate(async () => {
  const n = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
  return { saldo: n.accounts[0].balance, pagos: n.cardPayments.map(x => `${x.via || x.kind} ${x.amount}`).sort(), ajustes: n.cardCharges.filter(c => c.ajuste).map(c => c.amount), movs: n.transactions.length };
});

for (const nombre of Object.keys(ESPERADO)) for (const aca of ['A', 'B']) {
  test(`${nombre} por el guardado real, acá el equipo ${aca}: queda lo que corresponde y la red de bajas no lo repone`, async ({ cmPage: p }) => {
    await idle(p);
    await p.evaluate(casos);
    await p.evaluate(nombre => {
      let hoy = C[nombre].fechaBase;
      window.getActiveDate = () => hoy; window.ponerFecha = f => { hoy = f; };
      C[nombre].base(); saveState();
    }, nombre);
    await idle(p);
    await p.evaluate(async ({ nombre, aca }) => {
      localStorage.setItem('_syncEvents', '[]');
      const caso = C[nombre], enNube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
      // El otro equipo parte de lo mismo, hace lo suyo sin ver lo de acá y guarda primero.
      const mio = S, guardar = saveState;
      S = enNube; window.saveState = () => {};
      const [fo, hacerOtro] = caso[aca === 'A' ? 'B' : 'A']; ponerFecha(fo); hacerOtro();
      const otro = S; S = mio; window.saveState = guardar;
      const [f, hacer] = caso[aca]; ponerFecha(f); hacer();
      await _DOC().set({ state: JSON.stringify(otro), _savedAt: Date.now() + 5000, _wid: 'tel-1', _dev: 'Celular' });
      await _fbDoSave();
    }, { nombre, aca });
    await idle(p);
    const esp = ESPERADO[nombre];
    expect(await ver(p)).toEqual(esp.antes);
    await p.evaluate(() => saveState());   // un guardado más: nada vuelve
    await idle(p);
    expect(await ver(p)).toEqual(esp.antes);
    await p.evaluate(nombre => { ponerFecha(C[nombre].vence); applyCardAutoPayments(); saveState(); }, nombre);
    await idle(p);
    expect((await ver(p)).saldo).toBe(esp.vencido);
    const ev = await p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').map(e => e.tipo));
    expect(ev).not.toContain('bajas-frenadas');
    expect(ev).not.toContain('automaticos-error');
  });
}
