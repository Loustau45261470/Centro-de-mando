// Dos equipos sin verse: cierre de mes, cuenta borrada que vuelve, fondo borrado que vuelve y piezas que se combinan enteras.
// Cada caso se combina en los dos sentidos, otra vez con cada copia vieja contra el resultado, y se abre la app encima: siempre lo mismo.
'use strict';
const { test, expect, waitForBoot } = require('./support/fixtures');
const { ayudas } = require('./support/plata');

const preparar = async (page, y, m, d) => {
  await page.clock.install({ time: new Date(y, m, d, 9, 0, 0) });
  await page.reload(); await waitForBoot(page);
  await page.evaluate(ayudas);
  await page.evaluate(() => {
    window.clon = o => JSON.parse(JSON.stringify(o)); window.FAB = clon(S);
    window.renderQuarterlyObjectives = window.renderHabitsCard = window.renderBudget = window.renderFundDetail = window.renderCierreMes = window.renderBudgetSummary = () => {};
    window.B0 = x => Object.assign(clon(FAB), H.base(x));
    // Resultados distintos (sin repetir) de todas las formas de combinar; lo correcto es que quede uno solo.
    window.TODAS = (b, a, c, leer, seguir) => {
      const m = (x, y) => _mergeStates(clon(b), clon(x), clon(y)), [ab, ba] = H.dos(b, a, c);
      const abrir = s => { S = clon(s); cardsCatchUp(); pfCatchUp(); rollBudgets(); if (seguir) seguir(); return JSON.stringify(leer(S)); };
      return [...new Set([ab, ba, m(a, ab), m(ab, a), m(c, ab), m(ab, c), m(a, ba), m(ba, c), m(c, ba), m(ab, ba)].map(abrir))].map(x => JSON.parse(x));
    };
  });
};

// ── Cierre de mes ──
const armarCierre = async page => {
  await page.evaluate(() => {
    const F = '2027-01-03';
    const tx = (id, category, amount, verdict) => ({ id, date: '2026-12-10', name: id, type: 'expense', amount, currency: 'ARS', accountId: 'a', category, verdict });
    const b = B0({ transactions: [{ id: 'su', date: '2026-12-05', name: 'Sueldo', type: 'income', amount: 1000000, currency: 'ARS', accountId: 'a' }, tx('t1', 'delivery', 60000, 'good'), tx('t2', 'delivery', 30000, 'bad'), tx('t3', 'delivery', 10000),
      tx('t4', 'subs', 20000, 'good'), tx('t5', 'subs', 10000, 'bad')],
      budgets: { '2026-12': { fixed: [{ id: 'f1', name: 'Subs', category: 'subs', unit: 'u', v1: 40000, v2: 1, v3: 1 }], reserved: [{ id: 'r1', name: 'Delivery', category: 'delivery', amount: 100000 }], touched: true } },
      monthClosings: {}, seasonals: [], purchaseFunds: [], purchaseFundLog: {}, purchaseFundSpends: [] });
    b.txnCategories = Object.assign({}, FAB.txnCategories, { delivery: { label: 'Delivery', icon: 'x', color: '#38BDF8' }, subs: { label: 'Subs', icon: 'x', color: '#38BDF8' } });
    S = clon(b); H.fecha(F); rollBudgets();
    window.SIN_ENERO = b; window.ENERO = clon(S);
    const aLas = (hora, f) => { const iso = Date.prototype.toISOString; Date.prototype.toISOString = () => `2027-01-03T${hora}:00.000Z`; try { f(); } finally { Date.prototype.toISOString = iso; } };
    // solo: categorías tildadas (sin decir nada, solo delivery)
    window.cerrar = (hora, solo = ['delivery']) => aLas(hora, () => {
      rollBudgets(); _cmcDraft = null; _cmcM = _cmcModelo(cierreMesVentana()); const sel = _cmcSel(_cmcM);
      Object.keys(sel).forEach(k => { sel[k] = solo.includes(k); }); cierreMesCerrar();
    });
    window.deshacer = hora => aLas(hora, cierreMesDeshacer);
    window.aMano = n => { const e = S.budgets['2027-01']; e.reserved[0].amount = n; _touchBudget(e); };
    window.E = f => H.equipo(ENERO, F, f);
    window.ver = s => { const c = (s.monthClosings || {})['2026-12'], e = s.budgets['2027-01']; return { delivery: e.reserved.map(x => x.amount), subs: e.fixed.map(x => x.v1), cerrado: !!(c && !c.deshechoAt), topes: c && !c.deshechoAt ? c.topes.map(t => `${t.cat} ${t.antes}>${t.despues}`).sort() : [] }; };
    window.verFijo = s => Object.assign(ver(s), { deLaPersona: !!s.budgets['2027-01'].touched && !s.budgets['2027-01'].auto });
    window.conDeshacer = (b, a, c) => ({ queda: TODAS(b, a, c, ver), deshecho: TODAS(b, a, c, ver, () => { if (_cmcCierre('2026-12')) deshacer('11:00'); }) });
  });
};
test.describe('cierre de mes en los dos equipos', () => {
  test.beforeEach(async ({ cmPage: page }) => { await preparar(page, 2027, 0, 3); await armarCierre(page); });
  const ABIERTO = { delivery: [100000], subs: [40000], cerrado: false, topes: [] };
  const CERRADO = { delivery: [70000], subs: [40000], cerrado: true, topes: ['delivery 100000>70000'] };

  test('uno lo cierra y lo deshace, el otro lo cierra: queda el más nuevo, con su tope', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const A = E(() => { cerrar('10:00'); deshacer('10:05'); }), antes = E(() => cerrar('10:02')), despues = E(() => cerrar('10:10'));
      // enero todavía sin armar en el ancestro
      const F = '2027-01-03', A2 = H.equipo(SIN_ENERO, F, () => { cerrar('10:00'); deshacer('10:05'); }), B2 = t => H.equipo(SIN_ENERO, F, () => cerrar(t));
      return { deshecho: conDeshacer(ENERO, A, antes), cerrado: conDeshacer(ENERO, A, despues), otraVez: TODAS(ENERO, A, antes, ver, () => cerrar('12:00')),
        sinEnero: [conDeshacer(SIN_ENERO, A2, B2('10:02')), conDeshacer(SIN_ENERO, A2, B2('10:10'))] };
    });
    expect.soft(r.deshecho).toEqual({ queda: [ABIERTO], deshecho: [ABIERTO] });
    expect.soft(r.cerrado).toEqual({ queda: [CERRADO], deshecho: [ABIERTO] });
    expect.soft(r.otraVez).toEqual([CERRADO]);
    expect.soft(r.sinEnero[0]).toEqual({ queda: [ABIERTO], deshecho: [ABIERTO] });
    expect.soft(r.sinEnero[1]).toEqual({ queda: [CERRADO], deshecho: [ABIERTO] });
  });

  test('los dos lo cierran: se rebaja una vez; cada uno otra categoría: quedan las dos', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const uno = t => E(() => cerrar(t));
      const masMarcado = E(() => { S.transactions.find(t => t.id === 't3').verdict = 'bad'; cerrar('10:05'); });
      return { igual: conDeshacer(ENERO, uno('10:00'), uno('10:05')), distinto: conDeshacer(ENERO, uno('10:00'), masMarcado), cats: conDeshacer(ENERO, uno('10:00'), E(() => cerrar('10:05', ['subs']))),
        masDeUna: conDeshacer(ENERO, uno('10:05'), E(() => cerrar('10:00', ['subs', 'delivery']))) };
    });
    expect.soft(r.igual).toEqual({ queda: [CERRADO], deshecho: [ABIERTO] });
    expect.soft(r.distinto).toEqual({ queda: [Object.assign({}, CERRADO, { delivery: [60000], topes: ['delivery 100000>60000'] })], deshecho: [ABIERTO] });
    const dos = Object.assign({}, CERRADO, { subs: [30000], topes: ['delivery 100000>70000', 'subs 40000>30000'] });
    expect.soft(r.cats).toEqual({ queda: [dos], deshecho: [ABIERTO] });
    expect.soft(r.masDeUna).toEqual({ queda: [dos], deshecho: [ABIERTO] });
  });

  test('el tope cambiado a mano no se pierde ni se rebaja dos veces', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const CERRADO0 = E(() => cerrar('10:00')), F = '2027-01-03', C = f => H.equipo(CERRADO0, F, f);
      const subs = () => { const e = S.budgets['2027-01']; e.fixed[0].v1 = 45000; _touchBudget(e); };
      return {
        deshecho: TODAS(CERRADO0, C(() => deshacer('10:05')), C(() => aMano(80000)), verFijo),
        deshechoOtraLinea: TODAS(CERRADO0, C(() => deshacer('10:05')), C(subs), verFijo),
        cierraVsMano: conDeshacer(ENERO, E(() => cerrar('10:00')), E(() => aMano(120000))),
        manoYCierra: ['10:05', '09:55'].map(t => conDeshacer(ENERO, E(() => cerrar('10:00')), E(() => { aMano(120000); cerrar(t); }))),
        cierraYVuelveAMano: TODAS(ENERO, E(() => cerrar('10:05')), E(() => { cerrar('10:00'); aMano(100000); }), ver),
        otraLinea: conDeshacer(ENERO, E(() => cerrar('10:00')), E(subs)),
      };
    });
    expect.soft(r.deshecho).toEqual([Object.assign({}, ABIERTO, { delivery: [80000], deLaPersona: true })]);
    expect.soft(r.deshechoOtraLinea).toEqual([Object.assign({}, ABIERTO, { subs: [45000], deLaPersona: true })]);
    expect.soft(r.cierraVsMano).toEqual({ queda: [Object.assign({}, CERRADO, { delivery: [120000] })], deshecho: [Object.assign({}, ABIERTO, { delivery: [120000] })] });
    r.manoYCierra.forEach(x => expect.soft(x).toEqual({ queda: [Object.assign({}, CERRADO, { delivery: [90000], topes: ['delivery 120000>90000'] })], deshecho: [Object.assign({}, ABIERTO, { delivery: [120000] })] }));
    expect.soft(r.cierraYVuelveAMano).toEqual([Object.assign({}, CERRADO, { delivery: [100000] })]);
    expect.soft(r.otraLinea).toEqual({ queda: [Object.assign({}, CERRADO, { subs: [45000] })], deshecho: [Object.assign({}, ABIERTO, { subs: [45000] })] });
  });
});

// Recién empezado el año: enero no está en el ancestro, uno cierra (y quizás deshace) y el otro cambia topes a mano. Lo hecho a mano queda, en los dos sentidos.
test('enero sin armar en el ancestro: el tope cambiado a mano sobrevive al cierre del otro equipo', async ({ cmPage: page }) => {
  await preparar(page, 2027, 0, 3); await armarCierre(page);
  const r = await page.evaluate(() => {
    const F = '2027-01-03', Q = f => H.equipo(SIN_ENERO, F, f), out = {};
    const subs = Q(() => { rollBudgets(); const e = S.budgets['2027-01']; e.fixed[0].v1 = 46000; _touchBudget(e); }), delivery = Q(() => { rollBudgets(); aMano(120000); });
    const linea = Q(() => { rollBudgets(); const e = S.budgets['2027-01']; e.reserved.push({ id: 'n', name: 'n', category: 'food', amount: 500 }); _touchBudget(e); });
    [['delivery'], ['subs'], ['delivery', 'subs']].forEach(cats => [true, false].forEach(des => {
      const c = Q(() => { cerrar('10:00', cats); if (des) deshacer('10:05'); });
      out[cats.join('+') + (des ? ' deshecho' : '')] = [subs, delivery, linea].map(m => TODAS(SIN_ENERO, c, m, verFijo).map(v => [v.delivery.join(), v.subs.join(), v.cerrado, v.deLaPersona].join(' ')));
    }));
    return out;
  });
  const abierto = [['100000 46000 false true'], ['120000 40000 false true'], ['100000,500 40000 false true']];
  expect(r).toEqual({
    'delivery deshecho': abierto, 'subs deshecho': abierto, 'delivery+subs deshecho': abierto,
    delivery: [['70000 46000 true true'], ['120000 40000 true true'], ['70000,500 40000 true true']],
    subs: [['100000 46000 true true'], ['120000 30000 true true'], ['100000,500 30000 true true']],
    'delivery+subs': [['70000 46000 true true'], ['120000 30000 true true'], ['70000,500 30000 true true']],
  });
});

test('enero sin armar en el ancestro: lo que se edita DESPUÉS de cerrar, en el mismo equipo, tampoco se pierde', async ({ cmPage: page }) => {
  await preparar(page, 2027, 0, 3); await armarCierre(page);
  const r = await page.evaluate(() => {
    const F = '2027-01-03', Q = f => H.equipo(SIN_ENERO, F, f), ene = () => S.budgets['2027-01'];
    const subs = n => { rollBudgets(); ene().fixed[0].v1 = n; _touchBudget(ene()); };
    const luego = { linea: () => ene().reserved.push({ id: 'n', name: 'n', category: 'food', amount: 7 }), tope: () => { ene().fixed[0].v1 = 45000; }, borra: () => { ene().fixed = []; } };
    const B = Q(() => subs(46000)), D = Q(() => { rollBudgets(); aMano(120000); }), leer = s => [verFijo(s)].map(v => [v.delivery.join(), v.subs.join(), v.cerrado, v.deLaPersona].join(' '))[0];
    const A = (k, des) => Q(() => { cerrar('10:00'); if (des) deshacer('10:05'); luego[k](); _touchBudget(ene()); });
    return [false, true].map(des => [TODAS(SIN_ENERO, A('linea', des), B, leer), TODAS(SIN_ENERO, A('tope', des), D, leer), TODAS(SIN_ENERO, A('borra', des), D, leer)]);
  });
  expect(r).toEqual([
    [['70000,7 46000 true true'], ['120000 45000 true true'], ['120000  true true']],
    [['100000,7 46000 false true'], ['120000 45000 false true'], ['120000  false true']],
  ]);
});

// ── Cuenta borrada en uno y tocada en el otro ──
// En una cuenta borrada el saldo era 0 (la app no deja borrarla con plata): el total es el de hacer las dos cosas, una después de la otra.
test('cuenta borrada en uno y tocada en el otro: vuelve sin inventar plata', async ({ cmPage: page }) => {
  await preparar(page, 2026, 11, 28);
  const r = await page.evaluate(() => {
    const F = '2026-12-28', cta = id => S.accounts.find(q => q.id === id), out = {};
    const b = B0({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'x', name: 'Vieja', type: 'bank', balance: 500, currency: 'ARS' }], cards: [], purchaseFunds: [], purchaseFundLog: {}, purchaseFundSpends: [] });
    const leer = s => ({ s: Object.fromEntries(s.accounts.map(q => [q.id, q.balance])), total: Math.round(s.accounts.reduce((n, q) => n + q.balance, 0) * 100) / 100, movs: s.moves.length + s.transactions.length });
    const mov = (id, type, amount) => () => { S.transactions.unshift({ id, date: F, name: id, type, amount, currency: 'ARS', accountId: 'x', category: 'food' }); cta('x').balance += type === 'income' ? amount : -amount; };
    const pasar = (f, t, n) => _moverCuentas(cta(f), cta(t), n, '');
    const borrar = H.equipo(b, F, () => { pasar('x', 'a', 500); deleteAccount('x'); });
    const enCero = H.equipo(b, F, () => { cta('x').balance = 0; cta('x').ajusteTs = 1; deleteAccount('x'); });   // «si ese saldo está mal, editalo a 0»
    const con = (x, f, base = b) => TODAS(base, x, H.equipo(base, F, f), leer);
    out.gasto = con(borrar, mov('g', 'expense', 100));
    out.renombre = con(borrar, () => { cta('x').name = 'Vieja 2'; });
    out.ingreso = con(borrar, mov('i', 'income', 200));
    out.pase = con(borrar, () => pasar('a', 'x', 50));
    out.corregida = con(borrar, () => { cta('x').balance = 530; cta('x').ajusteTs = 5; });
    out.enCeroYGasto = con(enCero, mov('g', 'expense', 100));
    out.sinTocar = con(borrar, () => { cta('a').name = 'Banco 2'; });
    // En dólares y con gastos ya registrados de antes
    const bu = clon(b); bu.accounts.forEach(q => { q.currency = 'USD'; }); bu.accounts[1].balance = 499.9; bu.transactions = [{ id: 'v', date: '2026-12-01', name: 'v', type: 'expense', amount: 0.1, currency: 'USD', accountId: 'x' }];
    out.dolares = con(H.equipo(bu, F, () => { pasar('x', 'a', 499.9); deleteAccount('x'); }), mov('g', 'expense', 100.05), bu);
    return out;
  });
  const q = (a, x, movs) => [{ s: { a, x }, total: Math.round((a + x) * 100) / 100, movs }];
  expect.soft(r.gasto).toEqual(q(1500, -100, 2));
  expect.soft(r.renombre).toEqual(q(1500, 0, 1));
  expect.soft(r.ingreso).toEqual(q(1500, 200, 2));
  expect.soft(r.pase).toEqual(q(1450, 50, 2));
  expect.soft(r.corregida).toEqual(q(1500, 30, 1));
  expect.soft(r.enCeroYGasto).toEqual(q(1000, 400, 1));   // puesta en 0 a mano: no hay cómo distinguirla de una cuenta que desapareció, queda la plata
  expect.soft(r.sinTocar).toEqual([{ s: { a: 1500 }, total: 1500, movs: 1 }]);
  expect.soft(r.dolares).toEqual(q(1499.9, -100.05, 3));
});

test('cuenta borrada el 31/12 y débito de un fondo el 1/1 en el otro: el total cierra', async ({ cmPage: page }) => {
  await preparar(page, 2027, 0, 1);
  const r = await page.evaluate(() => {
    const cta = id => S.accounts.find(q => q.id === id);
    const b = B0({ accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }, { id: 'x', name: 'Vieja', type: 'bank', balance: 500, currency: 'ARS' }], cards: [],
      purchaseFunds: [{ id: 'f', name: 'Fondo', emoji: '', monthlyAmount: 100, accountId: 'x', createdMonth: '2026-12', condition: null }], purchaseFundLog: {}, purchaseFundSpends: [] });
    H.fecha('2026-12-31');
    const A = H.equipo(b, '2026-12-31', () => { _moverCuentas(cta('x'), cta('a'), 500, ''); deleteAccount('x'); }), B = H.equipo(b, '2027-01-01', () => pfCatchUp());
    H.fecha('2027-01-02');
    return TODAS(b, A, B, s => ({ s: Object.fromEntries(s.accounts.map(q => [q.id, q.balance])), gastos: s.transactions.map(t => t.amount), fondo: pfAccumulated('f') }));
  });
  expect(r).toEqual([{ s: { a: 1500, x: -100 }, gastos: [100], fondo: 100 }]);
});

// ── Fondo borrado en uno y editado en el otro ──
test('fondo borrado en uno y editado en el otro: vuelve con sus compras y sus meses', async ({ cmPage: page }) => {
  await preparar(page, 2026, 11, 28);
  const r = await page.evaluate(() => {
    const F = '2026-12-28', out = {};
    const b = B0({ purchaseFunds: ['f', 'o'].map(id => ({ id, name: id, emoji: '', monthlyAmount: 100, accountId: 'a', createdMonth: '2026-10', condition: null })),
      purchaseFundLog: Object.fromEntries(['f', 'o'].map(id => [id, Object.fromEntries(['2026-10', '2026-11'].map(m => [m, { credited: 100, met: true, txnId: `pf_${id}_${m}_a`, manual: false }]))])),
      purchaseFundSpends: [{ id: 's1', fundId: 'f', date: '2026-12-01', desc: 'z', amount: 100 }, { id: 'so', fundId: 'o', date: '2026-12-01', desc: 'o', amount: 30 }, { id: 's2', fundId: 'f', date: '2026-12-02', desc: 'z', amount: 80 }],
      transactions: ['f', 'o'].flatMap(id => ['2026-10', '2026-11'].map(m => ({ id: `pf_${id}_${m}_a`, date: m + '-28', name: 'Fondo', type: 'expense', amount: 100, currency: 'ARS', accountId: 'a' }))) });
    const leer = s => ({ fondos: s.purchaseFunds.map(f => f.name + ':' + pfAccumulated(f.id)).sort(), compras: s.purchaseFundSpends.map(x => x.id).sort(), meses: Object.keys(s.purchaseFundLog.f || {}).sort(), a: s.accounts[0].balance, tx: s.transactions.length });
    const borrar = H.equipo(b, F, () => deleteFund('f')), con = f => TODAS(b, borrar, H.equipo(b, F, f), leer);
    out.renombre = con(() => { S.purchaseFunds[0].name = 'Botas'; });
    out.editaYCompra = con(() => { S.purchaseFunds[0].name = 'Botas'; S.purchaseFundSpends.push({ id: 's3', fundId: 'f', date: F, desc: 'y', amount: 5 }); });
    out.editaYBorraCompra = con(() => { S.purchaseFunds[0].name = 'Botas'; S.purchaseFundSpends = S.purchaseFundSpends.filter(x => x.id !== 's1'); });
    out.sinTocar = con(() => { S.purchaseFunds[1].name = 'Otro'; });
    return out;
  });
  const vuelve = { fondos: ['Botas:20', 'o:170'], compras: ['s1', 's2', 'so'], meses: ['2026-10', '2026-11'], a: 1000, tx: 4 };
  expect.soft(r.renombre).toEqual([vuelve]);
  expect.soft(r.editaYCompra).toEqual([Object.assign({}, vuelve, { fondos: ['Botas:15', 'o:170'], compras: ['s1', 's2', 's3', 'so'] })]);
  expect.soft(r.editaYBorraCompra).toEqual([Object.assign({}, vuelve, { fondos: ['Botas:120', 'o:170'], compras: ['s2', 'so'] })]);
  expect.soft(r.sinTocar).toEqual([{ fondos: ['Otro:170'], compras: ['so'], meses: [], a: 1000, tx: 4 }]);
});

// ── Condición de un fondo y enlaces de metas: una pieza entera ──
test('condición del fondo y enlaces de metas cambiados en los dos: queda uno entero, nunca una mezcla', async ({ cmPage: page }) => {
  await preparar(page, 2026, 11, 28);
  const r = await page.evaluate(() => {
    const F = '2026-12-28', out = {}, hab = id => ({ id, name: id, days: {} });
    const viejo = { type: 'habit', section: 'vida', habitId: 'h1', target: 80 };
    const b = B0({ habitTrackers: { vida: [hab('h1'), hab('h2')], finanzas: [], salud: [], conocimiento: [], ia: [] }, purchaseFundLog: {}, purchaseFundSpends: [],
      purchaseFunds: [{ id: 'f', name: 'F', emoji: '', monthlyAmount: 100, accountId: 'a', createdMonth: '2026-12', condition: { type: 'habito', section: 'vida', habitId: 'h1', threshold: 75 } }],
      annualGoals: { 2026: [{ id: 'an1', text: 'x', area: 'vida', done: false, milestones: [], link: viejo, links: [Object.assign({ id: 'm1' }, viejo)] }] },
      quarterlyObjectives: { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [{ id: 5, text: 'q', done: false, category: 'Vida', link: viejo }] }] },
      monthlyGoals: { vida: { '2026-12': [{ id: 9, text: 'm', done: false, link: viejo }] } } });
    // Las piezas de cada estado; `de`: de quién quedó cada una en cada sentido
    const piezas = s => ({ fondo: { c: s.purchaseFunds[0].condition, n: s.purchaseFunds[0].monthlyAmount }, anual: s.annualGoals[2026][0].link, medicion: s.annualGoals[2026][0].links, trimestre: s.quarterlyObjectives.periods[0].objectives[0].link, mes: s.monthlyGoals.vida['2026-12'][0].link });
    const igual = (x, y) => _autoTexto(x) === _autoTexto(y);
    const cruzar = (A, B) => H.dos(b, A, B).map(s => { const p = piezas(s), a = piezas(A), c = piezas(B); return Object.keys(p).map(k => k + ':' + (igual(p[k], a[k]) ? 'A' : igual(p[k], c[k]) ? 'B' : 'mezcla')).join(' '); });
    const poner = (cond, n, link) => H.equipo(b, F, () => {
      Object.assign(S.purchaseFunds[0], { condition: cond, monthlyAmount: n });
      const g = S.annualGoals[2026][0]; g.link = clon(link); g.links = [Object.assign({ id: 'm1' }, link)];
      S.quarterlyObjectives.periods[0].objectives[0].link = clon(link); S.monthlyGoals.vida['2026-12'][0].link = clon(link);
    });
    const A = poner({ type: 'objetivo', scope: 'trimestral', periodKey: 't4-2026', goalId: '5' }, 100, { type: 'finance', metric: 'ahorro', target: 500000 });
    const B = poner({ type: 'diario', section: 'vida', habitId: 'h2', perDay: 50, milestones: [] }, 0, { type: 'habit', section: 'vida', habitId: 'h1', target: 60 });
    const otraCosa = H.equipo(b, F, () => { S.purchaseFunds[0].name = 'G'; S.annualGoals[2026][0].text = 'y'; S.quarterlyObjectives.periods[0].objectives[0].text = 'y'; S.monthlyGoals.vida['2026-12'][0].text = 'y'; });
    out.losDos = cruzar(A, B);
    out.unoSolo = [cruzar(A, otraCosa), cruzar(B, otraCosa)];
    // Otra vez con la copia vieja contra el resultado: la pieza sigue entera
    const [ab, ba] = H.dos(b, A, B);
    out.otraVez = [[A, ab], [B, ab], [A, ba], [B, ba]].flatMap(([v, n]) => [_mergeStates(clon(b), clon(v), clon(n)), _mergeStates(clon(b), clon(n), clon(v))])
      .map(s => { const p = piezas(s); return Object.keys(p).every(k => igual(p[k], piezas(A)[k]) || igual(p[k], piezas(B)[k])); });
    return out;
  });
  const todas = x => ['fondo', 'anual', 'medicion', 'trimestre', 'mes'].map(k => k + ':' + x).join(' ');
  expect.soft(r.losDos).toEqual([todas('B'), todas('A')]);   // cambiaron los dos: la de la nube, entera
  expect.soft(r.unoSolo).toEqual([[todas('A'), todas('A')], [todas('A'), todas('A')]]);
  expect.soft(r.otraVez).toEqual(Array(8).fill(true));
});
