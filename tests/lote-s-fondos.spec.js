// Fondos y objetivos al cerrar mes, trimestre o año: orden de apertura, lo del último día cargado después y dos equipos con datos
// distintos (siempre en los dos órdenes de guardado). Datos inventados; reloj del navegador en enero de 2027.
'use strict';
const { test, expect, waitForBoot } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

test.beforeEach(async ({ cmPage: page }) => {
  await page.clock.install({ time: new Date(2027, 0, 1, 9, 0, 0) });
  await page.reload(); await waitForBoot(page);
  await page.evaluate(() => {
    window.saveState = () => {}; window.showToast = () => {}; window.confirm = () => true; window._syncEv = () => {};
    const clon = o => JSON.parse(JSON.stringify(o)), fabrica = clon(S);
    const X = window.X = { clon };
    X.dias = hasta => { const o = {}; for (let m = 10; m <= 12; m++) for (let d = 1; d <= (m === 11 ? 30 : m === 12 ? hasta : 31); d++) o[`2026-${m}-${String(d).padStart(2, '0')}`] = 'done'; return o; };
    // Fondos: H por hábito, D por día, T por objetivo del trimestre, M por meta del mes. `meta`: % que piden hábito y objetivos.
    X.base = (hasta, meta, cuales = 'HDTM') => {
      const link = { type: 'habit', section: 'salud', habitId: 'g', target: meta };
      const f = (id, monthlyAmount, condition) => ({ id, name: id, emoji: '', monthlyAmount, accountId: 'mp', createdMonth: '2026-12', condition });
      return Object.assign(clon(fabrica), {
        accounts: [{ id: 'mp', name: 'Cuenta', type: 'bank', balance: 100000, currency: 'ARS', icon: '🏦' }],
        transactions: [], moves: [], cards: [], cardCharges: [], cardPayments: [], cardDues: [], repartos: [], coverCollections: [], purchaseFundLog: {}, purchaseFundSpends: [],
        habitTrackers: { vida: [], finanzas: [], conocimiento: [], ia: [], salud: [{ id: 'g', name: 'Gym', emoji: '🏋', days: X.dias(hasta) }] },
        quarterlyObjectives: { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', objectives: [{ id: 1, text: 'Gym', done: false, category: 'Salud', link }] }] },
        monthlyGoals: { salud: { '2026-12': [{ id: 'm1', text: 'Gym', done: false, link: clon(link) }] } },
        purchaseFunds: [f('H', 100, { type: 'habito', section: 'salud', habitId: 'g', threshold: meta }), f('D', 0, { type: 'diario', section: 'salud', habitId: 'g', perDay: 10, milestones: [] }),
          f('T', 100, { type: 'objetivo', scope: 'trimestral', periodKey: 't4-2026', goalId: '1' }), f('M', 100, { type: 'objetivo', scope: 'mensual', section: 'salud', periodKey: '2026-12', goalId: 'm1' })].filter(x => cuales.includes(x.id)),
      });
    };
    X.equipo = (estado, ...pasos) => { S = clon(estado); pasos.forEach(p => p()); return clon(S); };
    X.finanzas = () => renderFinanzasTab();
    X.objetivos = () => renderQuarterlyObjectives();
    X.marcar = (...ds) => () => ds.forEach(d => { S.habitTrackers.salud[0].days[`2026-12-${d}`] = 'done'; });
    X.tri = s => s.quarterlyObjectives.periods.find(p => p.id === 't4-2026').objectives[0];
    X.mes = s => s.monthlyGoals.salud['2026-12'][0];
    X.ver = s => ({ saldo: s.accounts[0].balance, gastos: s.transactions.map(t => t.id.slice(3, 4) + ' ' + t.amount).sort(), hechos: [X.tri(s).done, X.mes(s).done],
      fondos: Object.fromEntries(Object.entries(s.purchaseFundLog).filter(([, l]) => l['2026-12']).map(([f, l]) => [f, l['2026-12'].credited])) });
    // Los dos órdenes de guardado, y otra vez con el equipo que faltaba enterarse: nada cambia.
    X.dos = (base, a, b) => {
      const u = (l, n) => { S = clon(l); return clon(_mergeStates(clon(base), clon(l), clon(n))); }, m1 = u(a, b), m2 = u(b, a);
      return [m1, m2, u(b, m1), u(a, m1), X.equipo(m1, X.finanzas, X.objetivos), X.equipo(m2, X.objetivos, X.finanzas)].map(X.ver);
    };
  });
});

// ── A2 ──
test('el fondo atado a un objetivo se acredita igual si se abre Finanzas antes que el objetivo', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.base(31, 90, 'TM');
    return [X.equipo(b, X.finanzas), X.equipo(b, X.finanzas, X.objetivos, X.finanzas), X.equipo(b, X.objetivos, X.finanzas)].map(X.ver);
  });
  r.forEach(x => expect(x).toEqual({ saldo: 99600, gastos: ['M 100', 'T 300'], hechos: [true, true], fondos: { T: 300, M: 100 } }));
});

test('dos equipos con hábitos distintos: el fondo del objetivo no queda en 0 según quién guarde último', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.base(24, 95, 'TM'), todos = X.marcar(25, 26, 27, 28, 29, 30, 31), res = [];
    for (const p of [X.finanzas, X.objetivos]) for (const q of [X.finanzas, X.objetivos])
      res.push(...X.dos(b, X.equipo(b, p, X.finanzas), X.equipo(b, todos, q, X.finanzas)));
    return res;
  });
  r.forEach(x => expect(x).toEqual({ saldo: 99600, gastos: ['M 100', 'T 300'], hechos: [true, true], fondos: { T: 300, M: 100 } }));
});

// ── A3 ──
test('un solo equipo: lo del 31 cargado después de abrir Finanzas cuenta una sola vez', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.base(30, 100, 'HD');
    return { antes: X.ver(X.equipo(b, X.finanzas)), despues: X.ver(X.equipo(b, X.finanzas, X.marcar(31), X.finanzas, X.finanzas)), derecho: X.ver(X.equipo(b, X.marcar(31), X.finanzas)) };
  });
  expect(r.antes).toMatchObject({ saldo: 99700, fondos: { H: 0, D: 300 } });
  expect(r.despues).toMatchObject({ saldo: 99590, gastos: ['D 310', 'H 100'], fondos: { H: 100, D: 310 } });
  expect(r.despues).toEqual(r.derecho);
});

test('el fondo ya cerrado en los dos equipos y un día distinto cargado en cada uno: se suman los dos', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.equipo(X.base(29, 100, 'HD'), X.finanzas);
    return X.dos(b, X.equipo(b, X.marcar(30), X.finanzas), X.equipo(b, X.marcar(31), X.finanzas));
  });
  r.forEach(x => expect(x).toMatchObject({ saldo: 99590, gastos: ['D 310', 'H 100'], fondos: { H: 100, D: 310 } }));
});

test('lo decidido a mano en el fondo no se pisa: anulado, monto cambiado, gasto borrado', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.equipo(X.base(30, 100, 'D'), X.finanzas), id = b.purchaseFundLog.D['2026-12'].txnId, tarde = [X.marcar(31), X.finanzas], otro = X.equipo(b, ...tarde);
    const monto = () => { S.accounts[0].balance += S.transactions[0].amount - 77; S.transactions[0].amount = 77; };
    return [() => pfCancelCredit('D', '2026-12'), monto, () => deleteTransaction(id)].map(accion =>
      [X.ver(X.equipo(b, accion, ...tarde)), ...X.dos(b, X.equipo(b, accion), otro)].map(v => [v.saldo, v.gastos.join()]));
  });
  [[100000, ''], [99923, 'D 77'], [100000, '']].forEach((q, i) => r[i].forEach(x => expect(x).toEqual(q)));
});

test('cambiar la regla del fondo en enero no acredita diciembre', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => X.ver(X.equipo(X.base(20, 100, 'H'), X.finanzas, () => {
    openFundModal('H'); document.getElementById('fundThreshold').value = '50'; saveFund();
  }, X.finanzas)));
  expect(r).toMatchObject({ saldo: 100000, gastos: [], fondos: { H: 0 } });
});

test('un equipo anula el mes y el otro cambia la regla del fondo: queda anulado y sin gasto', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.base(31, 90, 'H'), regla = () => { openFundModal('H'); document.getElementById('fundThreshold').value = '50'; saveFund(); };
    return X.dos(b, X.equipo(b, X.finanzas, () => pfCancelCredit('H', '2026-12')), X.equipo(b, X.finanzas, regla));
  });
  r.forEach(x => expect(x).toMatchObject({ saldo: 100000, gastos: [], fondos: { H: 0 } }));
});

// Lo que la app ya acreditó y se subió no baja al combinar, aunque después se desmarque un día; una decisión a mano sí manda.
test('acreditado y subido, y después se desmarca el 31: no baja, vuelva antes o después el equipo sin señal', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const u = (b, l, n) => { S = X.clon(l); return X.clon(_mergeStates(X.clon(b), X.clon(l), X.clon(n))); }, res = [];
    const desmarcar = () => { delete S.habitTrackers.salud[0].days['2026-12-31']; };
    for (const cerrado of [false, true]) {   // cerrado: los dos ya habían visto el cierre sin el 31
      const b = cerrado ? X.equipo(X.base(30, 100), X.finanzas, X.objetivos) : X.base(30, 100);
      const a = X.equipo(b, X.marcar(31), X.finanzas, X.objetivos), a2 = X.equipo(a, desmarcar, X.finanzas, X.objetivos);
      const z = X.equipo(b, X.objetivos, X.finanzas, () => { S.purchaseFundSpends.push({ id: 'c', fundId: 'D', date: '2027-01-01', desc: 'x', amount: 1 }); });
      const primero = u(b, z, a2), despues = u(a, a2, u(b, z, a));
      res.push(primero, despues, X.equipo(primero, X.finanzas, X.objetivos), u(a2, a2, primero), u(b, z, primero));
    }
    const b = X.base(30, 100), a = X.equipo(b, X.marcar(31), X.finanzas), a2 = X.equipo(a, desmarcar, X.finanzas);
    const anulado = X.equipo(b, X.finanzas, () => pfCancelCredit('D', '2026-12'));
    return { no: res.map(X.ver), aMano: X.ver(u(b, anulado, a2)).fondos.D };
  });
  r.no.forEach(x => expect(x).toEqual({ saldo: 99190, gastos: ['D 310', 'H 100', 'M 100', 'T 300'], hechos: [true, true], fondos: { H: 100, D: 310, T: 300, M: 100 } }));
  expect(r.aMano).toBe(0);
});

// ── A4 ──
test('el objetivo del trimestre y la meta del mes se marcan cuando se carga después lo del 31', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const b = X.base(30, 100, 'TM'), f = X.equipo(b, X.objetivos, X.finanzas, X.marcar(31), X.finanzas);
    return { antes: X.ver(X.equipo(b, X.objetivos)).hechos, despues: X.ver(f), fecha: X.tri(f).doneAt };
  });
  expect(r).toEqual({ antes: [false, false], fecha: '2026-12-31', despues: { saldo: 99600, gastos: ['M 100', 'T 300'], hechos: [true, true], fondos: { T: 300, M: 100 } } });
});

test('un objetivo desmarcado a mano no se vuelve a marcar, tampoco al combinar', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const quitar = () => { toggleQObj('t4-2026', 1); toggleMonthlyGoal('salud', '2026-12', 'm1'); };
    const b = X.base(31, 90, ''), cerrada = X.equipo(b, X.objetivos), a = X.equipo(b, X.objetivos, quitar), no = X.equipo(X.base(30, 100, ''), X.objetivos);
    return [X.ver(X.equipo(a, X.objetivos, X.finanzas)), ...X.dos(b, a, cerrada), ...X.dos(cerrada, X.equipo(cerrada, quitar), X.equipo(cerrada, X.finanzas)),
      X.ver(X.equipo(no, quitar, quitar, X.marcar(31), X.objetivos))].map(v => v.hechos);
  });
  r.forEach(x => expect(x).toEqual([false, false]));
});

test('pasado enero, diciembre no se revisa más', async ({ cmPage: page }) => {
  await page.clock.setSystemTime(new Date(2027, 1, 1, 9, 0, 0));
  const r = await page.evaluate(() => {
    const b = X.base(30, 100, 'HTM'); b.purchaseFundLog = Object.fromEntries(['H', 'T', 'M'].map(f => [f, { '2026-12': { credited: 0, met: false } }]));
    X.tri(b).autoEval = X.mes(b).autoEval = 'no';
    return X.ver(X.equipo(b, X.marcar(31), X.finanzas, X.objetivos));
  });
  expect(r).toEqual({ saldo: 100000, gastos: [], hechos: [false, false], fondos: { H: 0, T: 0, M: 0 } });
});
