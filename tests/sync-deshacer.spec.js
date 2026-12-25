// «Deshacer» cuando entra un cambio del otro equipo entre la acción y el toque: S se reemplaza entero (y lo borrado puede
// haber vuelto por la combinación). El deshacer busca todo de nuevo por id y revierte solo lo que hizo la acción.
'use strict';
const { test, expect } = require('./support/fixtures');

// T.remoto(base, cambioDelOtro, guardoPrimero): S queda como después de combinar con el otro equipo, con _mergeStates de verdad.
async function preparar(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    const remoto = (base, cambio, guardoPrimero) => {
      const otro = clon(base); cambio(otro);
      S = clon(guardoPrimero ? _mergeStates(base, clon(S), otro) : _mergeStates(base, otro, clon(S)));
    };
    const plata = () => {
      const hoy = getActiveDate();
      S.accounts = [{ id: 'c1', name: 'Caja', balance: 900, currency: 'ARS' }, { id: 'c2', name: 'Banco', balance: 500, currency: 'ARS' }];
      S.transactions = [{ id: 't1', date: hoy, name: 'Súper', type: 'expense', amount: 100, currency: 'ARS', accountId: 'c1', category: '' }];
      S.cardPayments = []; S.repartos = [];
      return clon(S);
    };
    window.T = { clon, toasts, remoto, plata, deshacer: () => CMUndo.deshacerUltimo(),
      saldo: (id) => S.accounts.find((a) => a.id === (id || 'c1')).balance,
      ultimo: () => toasts[toasts.length - 1] };
  });
}
test.beforeEach(async ({ cmPage }) => { await preparar(cmPage); });
test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// ── T24: plata ──
test('movimiento borrado sin cambios remotos: vuelve igual, en su lugar y con su saldo', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    T.plata(); S.transactions.push({ id: 't0', date: getActiveDate(), name: 'Otro', type: 'expense', amount: 1, currency: 'ARS', accountId: 'c2', category: '' });
    const antes = JSON.stringify([S.transactions, S.accounts]);
    deleteTransaction('t1'); T.deshacer();
    return { igual: JSON.stringify([S.transactions, S.accounts]) === antes, toast: T.ultimo() };
  });
  expect(r).toEqual({ igual: true, toast: 'Deshecho: Movimiento eliminado' });
});

for (const primero of [true, false]) {
  const quien = primero ? 'el otro guardó primero' : 'este equipo guardó primero';
  test(`movimiento borrado que volvió con otro nombre (${quien}): no se duplica y el saldo lo cuenta una vez`, async ({ cmPage }) => {
    const r = await cmPage.evaluate((primero) => {
      const base = T.plata(); deleteTransaction('t1');
      T.remoto(base, (o) => { o.transactions[0].name = 'Súper chino'; }, primero);
      T.deshacer();
      return [S.transactions.map((t) => t.name), T.saldo()];
    }, primero);
    expect(r).toEqual([['Súper chino'], 900]);
  });
  test(`movimiento borrado que volvió con otro monto (${quien}): no se duplica y el saldo queda con el monto nuevo`, async ({ cmPage }) => {
    const r = await cmPage.evaluate((primero) => {
      const base = T.plata(); deleteTransaction('t1');
      T.remoto(base, (o) => { o.transactions[0].amount = 150; o.accounts[0].balance = 850; }, primero);
      T.deshacer();
      return [S.transactions.map((t) => t.amount), T.saldo()];
    }, primero);
    expect(r).toEqual([[150], 850]);
  });
  test(`movimiento borrado que volvió en otra cuenta (${quien}): no se toca ningún saldo de más`, async ({ cmPage }) => {
    const r = await cmPage.evaluate((primero) => {
      const base = T.plata(); deleteTransaction('t1');
      T.remoto(base, (o) => { o.transactions[0].accountId = 'c2'; o.accounts[0].balance = 1000; o.accounts[1].balance = 400; }, primero);
      T.deshacer();
      return [S.transactions.length, T.saldo('c1'), T.saldo('c2'), T.ultimo()];
    }, primero);
    expect(r).toEqual([1, 1000, 400, 'No quedaba nada por deshacer']);
  });
}

test('movimiento con reintegros (a cuenta y a tarjeta): lo que volvió no se duplica y lo que falta se repone', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const caso = (cambio) => {
      T.plata(); const hoy = getActiveDate();
      S.accounts[0].balance = 930;
      S.transactions.push({ id: 'rf1', date: hoy, name: 'Reintegro', type: 'income', amount: 30, currency: 'ARS', accountId: 'c1', category: '', refundOf: 't1' },
        { id: 'rf2', date: hoy, name: 'Reintegro tarjeta', type: 'income', amount: 20, currency: 'ARS', accountId: '', category: '', refundOf: 't1', refundCardId: 'k1' });
      S.cardPayments = [{ id: 'p1', key: 'refund:t1', cardId: 'k1', date: hoy, amount: 20, kind: 'refund', refundOf: 't1' }];
      const base = T.clon(S); deleteTransaction('t1');
      T.remoto(base, cambio, false); T.deshacer();
      return [S.transactions.map((t) => t.id).sort(), S.cardPayments.length, T.saldo()];
    };
    return {
      todoVolvio: caso((o) => { o.transactions.forEach((t) => { t.name += ' !'; }); o.cardPayments[0].note = 'x'; }),
      soloElGasto: caso((o) => { o.transactions[0].name = 'Súper chino'; }),
    };
  });
  expect(r.todoVolvio).toEqual([['rf1', 'rf2', 't1'], 1, 930]);
  expect(r.soloElGasto).toEqual([['rf1', 'rf2', 't1'], 1, 930]);
});

test('movimiento borrado y el otro equipo cargó otro gasto: se repone el borrado y el nuevo queda', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const base = T.plata(); deleteTransaction('t1');
    T.remoto(T.clon(S), (o) => { o.transactions.unshift({ id: 't9', date: getActiveDate(), name: 'Nafta', type: 'expense', amount: 10, currency: 'ARS', accountId: 'c1', category: '' }); o.accounts[0].balance = 990; }, true);
    T.deshacer();
    return [S.transactions.map((t) => t.id).sort(), T.saldo()];
  });
  expect(r).toEqual([['t1', 't9'], 890]);
});

// Con los saldos recalculados al combinar (T4), el saldo ya cuenta los registros que quedaron: deshacer un borrado solo mueve
// plata por el registro que repone. La cuenta arrancó en 1000.
const otroGasto = (o, id, type, amount) => { o.transactions.unshift({ id, date: getActiveDate(), name: id, type, amount, currency: 'ARS', accountId: 'c1', category: '' }); o.accounts[0].balance += type === 'income' ? amount : -amount; };
for (const [caso, esperado, conReintegro, aca, otro] of [
  ['A: acá se carga otro de 10 y el otro renombra', 890, false, true, (o) => { o.transactions.find((t) => t.id === 't1').name = 'Súper chino'; }],
  ['B: el otro renombra e ingresa 100', 1000, false, false, (o) => { o.transactions.find((t) => t.id === 't1').name = 'Súper chino'; otroGasto(o, 't9', 'income', 100); }],
  ['C: con reintegro de 30, el otro renombra y gasta 10', 920, true, false, (o) => { o.transactions.find((t) => t.id === 't1').name = 'Súper chino'; otroGasto(o, 't9', 'expense', 10); }],
  ['D: con reintegro de 30, el otro lo cambia a 150', 880, true, false, (o) => { o.transactions.find((t) => t.id === 't1').amount = 150; o.accounts[0].balance -= 50; }],
]) {
  test(`saldo igual a los registros que quedan, secuencia ${caso}`, async ({ cmPage }) => {
    const r = await cmPage.evaluate(({ conReintegro, aca, otro, ayuda }) => {
      window.otroGasto = (0, eval)(ayuda);
      T.plata();
      if (conReintegro) { S.transactions.unshift({ id: 'rf1', date: getActiveDate(), name: 'Reintegro', type: 'income', amount: 30, currency: 'ARS', accountId: 'c1', category: '', refundOf: 't1' }); S.accounts[0].balance = 930; }
      const base = T.clon(S); deleteTransaction('t1');
      if (aca) otroGasto(S, 't2', 'expense', 10);
      T.remoto(base, (0, eval)(otro), true);
      T.deshacer();
      return [T.saldo(), S.transactions.filter((t) => t.id === 't1').length, S.transactions.filter((t) => t.id === 'rf1').length];
    }, { conReintegro, aca, otro: `(${otro})`, ayuda: `(${otroGasto})` });
    expect(r).toEqual([esperado, 1, conReintegro ? 1 : 0]);
  });
}

// El alta por voz que el otro equipo borró, con saldo también movido acá (antes ganaba el saldo de acá, con el gasto ya borrado).
for (const primero of [true, false]) {
  test(`alta por voz borrada por el otro equipo (${primero ? 'el otro' : 'este equipo'} guardó primero): deshacer no toca el saldo y los dos coinciden`, async ({ cmPage }) => {
    const r = await cmPage.evaluate((primero) => {
      T.plata(); JARVIS_AGENT.exec('add_transaction', { tipo: 'gasto', monto: 100, descripcion: 'Voz', cuenta: 'Caja', confirm: true });
      const base = T.clon(S), voz = S.transactions[0].id;
      S.transactions.push({ id: 't9', date: getActiveDate(), name: 'Kiosco', type: 'expense', amount: 10, currency: 'ARS', accountId: 'c1', category: '' }); S.accounts[0].balance -= 10;
      T.remoto(base, (o) => { o.transactions = o.transactions.filter((t) => t.id !== voz); o.accounts[0].balance += 100; }, primero);
      const antes = T.saldo();
      T.deshacer();
      const nube = _mergeStates(base, T.clon(S), T.clon(base));   // la siguiente vuelta, contra un equipo que no tocó nada más
      return [antes, T.saldo(), nube.accounts[0].balance, S.transactions.map((t) => t.id).sort(), T.ultimo()];
    }, primero);
    expect(r).toEqual([890, 890, 890, ['t1', 't9'], 'No quedaba nada por deshacer']);
  });
}

test('borrar un alta por voz que el otro equipo pasó a otra cuenta: se saca de donde está ahora', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    T.plata(); JARVIS_AGENT.exec('add_transaction', { tipo: 'gasto', monto: 100, descripcion: 'Voz', cuenta: 'Caja', confirm: true });
    T.remoto(T.clon(S), (o) => { o.transactions[0].accountId = 'c2'; o.accounts[0].balance += 100; o.accounts[1].balance -= 100; }, true);
    T.deshacer();
    return [T.saldo('c1'), T.saldo('c2'), S.transactions.map((t) => t.id)];
  });
  expect(r).toEqual([900, 500, ['t1']]);
});

test('movimiento con reintegro: al deshacer, la lista queda en el orden de antes, con y sin cambios remotos', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const armar = () => {
      T.plata(); const hoy = getActiveDate(), t = (id, x) => ({ id, date: hoy, name: id, type: 'expense', amount: 1, currency: 'ARS', accountId: 'c2', category: '', ...x });
      S.transactions = [t('x0'), t('rf1', { type: 'income', accountId: 'c1', refundOf: 't1' }), t('x1'), S.transactions[0], t('x2')];
      return T.clon(S);
    };
    const orden = () => S.transactions.map((x) => x.id).join(' ');
    armar(); deleteTransaction('t1'); T.deshacer(); const solo = orden();
    const remotos = [(o) => { o.transactions[3].name = 'otro nombre'; }, (o) => { o.transactions[1].name = 'otro nombre'; }].map((cambio) => {
      const base = armar(); deleteTransaction('t1'); T.remoto(base, cambio, true); T.deshacer(); return orden();
    });
    return [solo, ...remotos];
  });
  expect(r).toEqual(Array(3).fill('x0 rf1 x1 t1 x2'));
});

test('deseo borrado que volvió: no se duplica', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    S.wishlist = [{ id: 'w1', name: 'Bici', amount: 1, currency: 'ARS', priority: 'normal' }];
    const base = T.clon(S); deleteWish('w1');
    T.remoto(base, (o) => { o.wishlist[0].name = 'Bici de ruta'; }, true);
    T.deshacer();
    const volvio = [S.wishlist.map((w) => w.name), T.ultimo()];
    deleteWish('w1'); S = T.clon(S); delete S.wishlist; T.deshacer();
    return { volvio, sinLista: S.wishlist.map((w) => w.id) };
  });
  expect(r).toEqual({ volvio: [['Bici de ruta'], 'No quedaba nada por deshacer'], sinLista: ['w1'] });
});

test('hábito borrado que volvió (o que el otro equipo archivó): no se duplica', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const borrar = () => {
      S.habitTrackers.vida = [{ id: 'h1', name: 'Leer', days: {} }]; S.habitosArchivados = {};
      const base = T.clon(S); document.getElementById('habitSection').value = 'vida'; deleteHabit('h1'); return base;
    };
    T.remoto(borrar(), (o) => { o.habitTrackers.vida[0].name = 'Leer 20'; }, true); T.deshacer();
    const volvio = [S.habitTrackers.vida.map((h) => h.name), T.ultimo()];
    T.remoto(borrar(), (o) => { o.habitosArchivados = { vida: [o.habitTrackers.vida.pop()] }; }, true); T.deshacer();
    return { volvio, archivado: [S.habitTrackers.vida.length, S.habitosArchivados.vida.length] };
  });
  expect(r).toEqual({ volvio: [['Leer 20'], 'No quedaba nada por deshacer'], archivado: [0, 1] });
});

test('alta por voz que el otro equipo ya borró: no se devuelve el saldo dos veces; si la editó, se devuelve su monto', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const alta = () => { T.plata(); JARVIS_AGENT.exec('add_transaction', { tipo: 'gasto', monto: 100, descripcion: 'Voz', cuenta: 'Caja', confirm: true }); return T.clon(S); };
    T.remoto(alta(), (o) => { o.transactions.shift(); o.accounts[0].balance = 900; }, true); T.deshacer();
    const borrada = [S.transactions.map((t) => t.id), T.saldo(), T.ultimo()];
    T.remoto(alta(), (o) => { o.transactions[0].amount = 150; o.accounts[0].balance = 750; }, true); T.deshacer();
    return { borrada, editada: [S.transactions.map((t) => t.id), T.saldo()] };
  });
  expect(r).toEqual({ borrada: [['t1'], 900, 'No quedaba nada por deshacer'], editada: [['t1'], 900] });
});

test('reparto borrado que volvió: no se duplica ni se vuelve a debitar; sin cambios remotos, igual que antes', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const armar = () => { T.plata(); _repCreate({ id: 'r1', date: getActiveDate(), name: 'Seguro', amount: 300, accountId: 'c1', category: '', desde: '2026-12', meses: 3 }); return T.clon(S); };
    const foto = () => [S.repartos.map((x) => x.name), S.transactions.map((t) => t.id), T.saldo()];
    let base = armar(); const antes = foto();
    deleteReparto('r1'); T.deshacer();
    const solo = JSON.stringify(foto()) === JSON.stringify(antes);
    const volvio = [true, false].map((primero) => {
      base = armar(); deleteReparto('r1');
      T.remoto(base, (o) => { o.repartos[0].name = 'Seguro auto'; }, primero); T.deshacer();
      return foto();
    });
    return { solo, volvio };
  });
  const esperado = [['Seguro auto'], ['rp:r1:2026-12', 't1'], 600];
  expect(r).toEqual({ solo: true, volvio: [esperado, esperado] });
});

test('cierre del año: deshacer «descartar» o «confirmar» no borra lo que confirmó el otro equipo', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const sec = () => ((S.annualClosings || {})[2026] || {}).secciones;
    S.annualClosings = {}; cierreAnualDescartar('vida'); T.deshacer();
    const solo = JSON.stringify(sec());
    cierreAnualDescartar('vida');
    S = T.clon(S); Object.assign(sec().vida, { descartado: false, confirmadoAt: 'del-otro', creadas: 2, fase: 'dic' });
    T.deshacer();
    const descartar = [sec().vida.confirmadoAt, sec().vida.creadas, sec().vida.fase, T.ultimo()];
    S.annualClosings = {}; S.annualGoals = {};
    _cieBorrador('2026', 'vida'); _cieDraft.vida.sug = {};
    const real = window._cieModelo;
    window._cieModelo = () => (window._cieModelo = real, { y1: 2027, drags: [], sugs: [{ on: true, key: 'k', title: 'Sugerida', area: 'vida' }] });
    cierreAnualConfirmar('vida');
    S = T.clon(S); Object.assign(sec().vida, { confirmadoAt: 'del-otro', creadas: 5 });
    T.deshacer();
    return { solo, descartar, confirmar: [S.annualGoals[2027].length, sec().vida.confirmadoAt, sec().vida.creadas] };
  });
  expect(r).toEqual({ solo: '{}', descartar: ['del-otro', 2, 'dic', 'No quedaba nada por deshacer'], confirmar: [0, 'del-otro', 5] });
});


// ── T19: hábitos en bloque ──
for (const [nombre, hacer] of [['Completar mes', 'habitFillMonth'], ['Marcar hoy', 'habitMarkAllToday']]) {
  test(`deshacer «${nombre}» después de un cambio remoto quita las marcas y deja lo demás`, async ({ cmPage }) => {
    const r = await cmPage.evaluate((hacer) => {
      S.habitTrackers.vida = [{ id: 'h1', name: 'Leer', days: {} }];
      _habitActiveId.vida = 'h1'; habitCalState.vida = { year: 2026, month: 11 };
      window[hacer]('vida', HABIT_DAY_OPTS[0].st);
      S = T.clon(S); S.habitTrackers.vida[0].days['2026-11-30'] = 'otro';
      T.deshacer();
      const uno = [T.clon(S.habitTrackers.vida[0].days), T.ultimo().split(':')[0]];
      window[hacer]('vida', HABIT_DAY_OPTS[0].st);
      S = T.clon(S); S.habitTrackers.vida = []; T.deshacer();
      return { uno, sinHabito: T.ultimo() };
    }, hacer);
    expect(r).toEqual({ uno: [{ '2026-11-30': 'otro' }, 'Deshecho'], sinHabito: 'No quedaba nada por deshacer' });
  });
}

// ── T21: meta del año ──
test('meta del año borrada: al deshacer vuelven los trimestrales enlazados, sin pisar un enlace nuevo', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    S.annualGoals = { 2026: [{ id: 'a1', text: 'Meta', area: 'vida', done: false, milestones: [] }] };
    S.quarterlyObjectives = { activePeriod: 'p', periods: [{ id: 'p', label: 'T4', flat: true, objectives: [{ id: 1, text: 'uno', annualId: 'a1' }, { id: 2, text: 'dos', annualId: 'a1' }] }] };
    deleteAnnualGoal('a1');
    S = T.clon(S); S.quarterlyObjectives.periods[0].objectives[1].annualId = 'a2';
    T.deshacer();
    return [S.annualGoals[2026].map((g) => g.id), S.quarterlyObjectives.periods[0].objectives.map((o) => o.annualId)];
  });
  expect(r).toEqual([['a1'], ['a1', 'a2']]);
});

// ── T22: planificador ──
const METAS = () => { const hoy = getActiveDate(); S.goals = { [hoy]: [{ id: 'g0', text: 'Cero', done: false }, { id: 'g1', text: 'Uno', done: false }] }; return T.clon(S); };

test('tarea reprogramada: al deshacer conserva lo que el otro equipo le cambió (en el destino o en el origen)', async ({ cmPage }) => {
  const r = await cmPage.evaluate((metas) => {
    const armar = (0, eval)(metas), hoy = getActiveDate(), man = getTomorrow();
    const foto = () => [S.goals[hoy].map((g) => [g.id, g.text, g.done, g.q || '']), (S.goals[man] || []).length];
    armar(); const antes = JSON.stringify(S.goals[hoy]);
    _tareaMoverUndo(hoy, 'g1', man, true); T.deshacer();
    const solo = JSON.stringify(S.goals[hoy]) === antes;
    armar(); _tareaMoverUndo(hoy, 'g1', man, true);
    S = T.clon(S); S.goals[man][0].text = 'Editada allá'; T.deshacer();
    const enDestino = foto();
    const base = armar(); _tareaMoverUndo(hoy, 'g1', man, false);
    T.remoto(base, (o) => { o.goals[hoy][1].q = 'q1'; }, true); T.deshacer();
    const enOrigen = foto();
    armar(); _tareaMoverUndo(hoy, 'g1', man, false);
    S = T.clon(S); S.goals[man] = []; T.deshacer();
    return { solo, enDestino, enOrigen, borrada: [foto(), T.ultimo()] };
  }, `(${METAS})`);
  expect(r).toEqual({
    solo: true,
    enDestino: [[['g0', 'Cero', false, ''], ['g1', 'Editada allá', false, '']], 0],
    enOrigen: [[['g0', 'Cero', false, ''], ['g1', 'Uno', false, 'q1']], 0],
    borrada: [[[['g0', 'Cero', false, '']], 0], 'No quedaba nada por deshacer'],
  });
});

const PLAN = () => {
  const hoy = getActiveDate(), t = (id, time) => ({ id, text: id, time, duration: 30, area: 'vida', done: false });
  S.goals = {}; S.dayPlan = { [hoy]: { tasks: [t('p1', '10:00'), t('p2', '11:00')] } };
  S.planRecurring = [{ id: 'r1', text: 'fija', time: '15:00', duration: 30, area: 'vida', startDate: hoy, repeat: { freq: 'daily' } }];
  return T.clon(S);
};
const foto = () => { const hoy = getActiveDate(); return [S.dayPlan[hoy].tasks.map((t) => [t.id, t.text, t.time]), (S.planRecurring[0].exceptions || {})[hoy] || null]; };

test('atajos del día sin cambios remotos: deshacer deja el plan como estaba', async ({ cmPage }) => {
  const r = await cmPage.evaluate((plan) => {
    const armar = (0, eval)(plan), ver = () => JSON.stringify([S.dayPlan, S.planRecurring]);
    armar(); const antes = ver();
    plannerShiftToday(60); T.deshacer(); const correr = ver() === antes;
    plannerShiftToday(13 * 60 + 30); T.deshacer(); const fuera = ver() === antes;
    plannerClearToday(); T.deshacer();
    return [correr, fuera, ver() === antes];
  }, `(${PLAN})`);
  expect(r).toEqual([true, true, true]);
});

test('correr el día y deshacer: conserva lo agregado, editado y marcado en el otro equipo', async ({ cmPage }) => {
  const r = await cmPage.evaluate(({ plan, foto }) => {
    const armar = (0, eval)(plan), ver = (0, eval)(foto), hoy = getActiveDate();
    armar(); plannerShiftToday(60);
    S = T.clon(S);
    S.dayPlan[hoy].tasks[0].text = 'p1 editada';
    S.dayPlan[hoy].tasks.push({ id: 'p3', text: 'p3', time: '18:00', duration: 30, area: 'vida' });
    S.planRecurring[0].exceptions[hoy].done = true;
    T.deshacer();
    return ver();
  }, { plan: `(${PLAN})`, foto: `(${foto})` });
  expect(r).toEqual([[['p1', 'p1 editada', '10:00'], ['p2', 'p2', '11:00'], ['p3', 'p3', '18:00']], { done: true }]);
});

test('vaciar el día y deshacer: lo que volvió no se duplica y lo agregado queda', async ({ cmPage }) => {
  const r = await cmPage.evaluate(({ plan, foto }) => {
    const armar = (0, eval)(plan), ver = (0, eval)(foto), hoy = getActiveDate();
    const base = armar(); plannerClearToday();
    T.remoto(base, (o) => { o.dayPlan[hoy].tasks[1].text = 'p2 editada'; o.dayPlan[hoy].tasks.push({ id: 'p3', text: 'p3', time: '18:00', duration: 30, area: 'vida' }); }, true);
    T.deshacer();
    return ver();
  }, { plan: `(${PLAN})`, foto: `(${foto})` });
  expect([r[0].slice().sort(), r[1]]).toEqual([[['p1', 'p1', '10:00'], ['p2', 'p2 editada', '11:00'], ['p3', 'p3', '18:00']], null]);
  expect(r[0]).toHaveLength(3);
});

// ── «Deshacé lo último» por voz (JARVIS_BRAIN, undo_last): la misma regla ──
const VOZ = async (page, fn) => page.evaluate(async (src) => {
  localStorage.removeItem('jarvis_audit_v1');
  const decir = (accion, datos) => JARVIS_BRAIN.execute(accion, { confirm: true, ...datos });
  const deshacer = async () => (await decir('undo_last', {})).msg;
  return (0, eval)(src)(decir, deshacer);
}, `(${fn})`);

test('voz, alta de movimiento: si ya no está no toca el saldo; si está sale con el saldo que tiene ahora', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    const alta = async () => { T.plata(); await decir('add_transaction', { name: 'Voz', amount: 100, account: 'Caja' }); };
    await alta(); S = T.clon(S); S.transactions.shift(); S.accounts[0].balance = 900;   // el otro equipo lo borró
    const msg = await deshacer(), borrado = [S.transactions.map((t) => t.id), T.saldo(), msg];
    await alta(); S = T.clon(S); S.transactions[0].amount = 150; S.accounts[0].balance = 750;
    await deshacer();
    return { borrado, editado: [S.transactions.map((t) => t.id), T.saldo()] };
  });
  expect(r).toEqual({ borrado: [['t1'], 900, 'That transaction is already gone, sir: nothing to undo.'], editado: [['t1'], 900] });
});

test('voz, baja de movimiento: si ya volvió no se duplica ni toca el saldo; si falta vuelve con su saldo', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    T.plata(); await decir('delete_transaction', { search: 'Súper' }); await deshacer();
    const solo = [S.transactions.map((t) => t.id), T.saldo()];
    T.plata(); const base = T.clon(S); await decir('delete_transaction', { search: 'Súper' });
    T.remoto(base, (o) => { o.transactions[0].name = 'Súper chino'; }, true);
    const msg = await deshacer();
    return { solo, volvio: [S.transactions.map((t) => t.id), T.saldo(), msg] };
  });
  expect(r).toEqual({ solo: [['t1'], 900], volvio: [['t1'], 900, "The transaction 'Súper chino' is already there, sir: nothing to undo."] });
});

test('voz, baja de hábito y de proyecto anidado: lo que ya volvió no se duplica; lo que falta se repone', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    const armar = () => {
      S.habitTrackers.vida = [{ id: 'h1', name: 'Leer', days: {} }]; S.habitosArchivados = {};
      const arbol = Proyectos.get('vida');
      arbol.length = 0; arbol.push({ id: 'pa', label: 'Mudanza', done: false, children: [{ id: 'hi', label: 'Embalar', done: false, children: [] }] });
      Proyectos.save('vida');
    };
    const habitos = () => S.habitTrackers.vida.map((h) => h.id), hijos = () => Proyectos.findById('vida', 'pa').children.map((n) => n.id);
    const probar = async (accion, buscar, volver, ver) => {
      armar(); await decir(accion, { search: buscar }); const sin = ver(); await deshacer(); const solo = ver();
      armar(); await decir(accion, { search: buscar }); volver(); const msg = await deshacer();
      return [sin, solo, ver(), /nothing to undo/.test(msg)];
    };
    return {
      habito: await probar('delete_habit', 'Leer', () => { S = T.clon(S); S.habitTrackers.vida.push({ id: 'h1', name: 'Leer 20', days: {} }); }, habitos),
      proyecto: await probar('delete_project', 'Embalar', () => { Proyectos.findById('vida', 'pa').children.push({ id: 'hi', label: 'Embalar', done: false, children: [] }); Proyectos.save('vida'); }, hijos),
    };
  });
  expect(r).toEqual({ habito: [[], ['h1'], ['h1'], true], proyecto: [[], ['hi'], ['hi'], true] });
});


for (const primero of [true, false]) {
  test(`voz, cierre del día: la meta que ya volvió a hoy no queda dos veces (${primero ? 'el otro' : 'este equipo'} guardó primero)`, async ({ cmPage }) => {
    const r = await cmPage.evaluate((primero) => {
      localStorage.removeItem('jarvis_audit_v1');
      const hoy = getActiveDate(), man = getTomorrow();
      S.goals = { [hoy]: [{ id: 'g1', text: 'Leer', done: false }, { id: 'g2', text: 'Correr', done: false }] };
      const base = T.clon(S);
      JARVIS_BRAIN.execute('close_day', { confirm: true });
      T.remoto(base, (o) => { o.goals[hoy][0].text = 'Leer 10'; }, primero);
      const antes = [(S.goals[hoy] || []).map((g) => g.id), S.goals[man].map((g) => g.id)];
      const msg = JARVIS_BRAIN.execute('undo_last', {}).msg;
      return { antes, hoy: S.goals[hoy].map((g) => [g.id, g.text]).sort(), man: S.goals[man].length, msg };
    }, primero);
    expect(r).toEqual({ antes: [['g1'], ['g1', 'g2']], hoy: [['g1', 'Leer 10'], ['g2', 'Correr']], man: 0, msg: 'Moved 1 goals back, sir.' });
  });
}

// ── Lo último lo hizo el chat: se deshace eso, no una acción anterior ──
test('chat, gasto: «undo» saca el gasto y deja la meta anterior; el siguiente saca la meta', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    T.plata(); S.goals = {};
    const metas = () => (S.goals[getActiveDate()] || []).map((g) => g.text);
    await decir('add_daily_goal', { text: 'Anterior' });
    JARVIS_AGENT.exec('add_transaction', { tipo: 'gasto', monto: 10, descripcion: 'Café', cuenta: 'Caja', confirm: true });
    const cargado = T.saldo();
    await deshacer();
    const uno = [T.saldo(), S.transactions.map((t) => t.id), metas()];
    await deshacer();
    return { cargado, uno, dos: [T.saldo(), metas()] };
  });
  expect(r).toEqual({ cargado: 890, uno: [900, ['t1'], ['Anterior']], dos: [900, []] });
});

test('chat, meta: «undo» revierte el alta, el completado y el borrado, de a uno', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    S.goals = {};
    const metas = () => (S.goals[getActiveDate()] || []).map((g) => [g.text, g.done, !!g.enProceso]);
    await decir('add_daily_goal', { text: 'Anterior' });
    JARVIS_AGENT.exec('add_goal', { text: 'Del chat', when: 'today' });
    S.goals[getActiveDate()][1].enProceso = true;
    JARVIS_AGENT.exec('complete_goal', { search: 'Del chat' });
    JARVIS_AGENT.exec('delete_goal', { search: 'Del chat' });
    const pasos = [metas()];
    for (let i = 0; i < 3; i++) { await deshacer(); pasos.push(metas()); }
    return pasos;
  });
  const ant = ['Anterior', false, false];
  expect(r).toEqual([[ant], [ant, ['Del chat', true, false]], [ant, ['Del chat', false, true]], [ant]]);
});

test('chat, proyecto y tarea: «undo» saca la tarea y después el proyecto', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    S.goals = {};
    const arbol = () => Proyectos.get('vida').map((n) => [n.label, (n.children || []).map((h) => h.label)]);
    Proyectos.get('vida').length = 0; Proyectos.save('vida');
    await decir('add_daily_goal', { text: 'Anterior' });
    JARVIS_AGENT.exec('add_project', { tab: 'vida', label: 'Mudanza' });
    JARVIS_AGENT.exec('add_project_task', { tab: 'vida', project_name: 'Mudanza', task_label: 'Embalar' });
    const pasos = [arbol()];
    for (let i = 0; i < 2; i++) { await deshacer(); pasos.push(arbol()); }
    return { pasos, metas: S.goals[getActiveDate()].map((g) => g.text) };
  });
  expect(r).toEqual({ pasos: [[['Mudanza', ['Embalar']]], [['Mudanza', []]], []], metas: ['Anterior'] });
});

for (const [caso, hacer] of [
  ['editar un proyecto', () => JARVIS_AGENT.exec('update_project', { tab: 'vida', search: 'Mudanza', new_label: 'Mudanza 2' })],
  ['bienestar por chat', () => JARVIS_AGENT.exec('set_wellness', { energy: 4 })],
  ['bienestar por voz', () => JARVIS_BRAIN.execute('set_wellness', { metric: 'energia', value: 4 })],
]) {
  test(`«undo» después de ${caso}: avisa que no se puede y no deshace otra cosa`, async ({ cmPage }) => {
    const r = await VOZ(cmPage, `async (decir, deshacer) => {
      S.goals = {}; S.sleepLog = {};
      Proyectos.get('vida').length = 0; Proyectos.get('vida').push({ id: 'pa', label: 'Mudanza', done: false, children: [] }); Proyectos.save('vida');
      await decir('add_daily_goal', { text: 'Anterior' });
      (${hacer})();
      const foto = () => JSON.stringify([S.goals, S.sleepLog, Proyectos.get('vida')]);
      const antes = foto(), uno = await deshacer(), dos = await deshacer();
      return { msgs: [uno, dos], igual: foto() === antes };
    }`);
    const msg = "I can't undo that last one, sir.";
    expect(r).toEqual({ msgs: [msg, msg], igual: true });
  });
}

test('chat: una llamada que no cambia datos no traba el «undo»', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    S.goals = {}; S.sleepLog = {};
    Proyectos.get('vida').length = 0; Proyectos.get('vida').push({ id: 'pa', label: 'Mudanza', done: false, children: [] }); Proyectos.save('vida');
    await decir('add_daily_goal', { text: 'Anterior' });
    JARVIS_AGENT.exec('update_project', { tab: 'vida', search: 'Mudanza' });
    JARVIS_AGENT.exec('set_wellness', {});
    await decir('log_sleep', {});
    await deshacer();
    return (S.goals[getActiveDate()] || []).length;
  });
  expect(r).toBe(0);
});

// ── La meta borrada vuelve a su lugar ──
for (const [quien, borrar] of [
  ['chat', () => JARVIS_AGENT.exec('delete_goal', { search: 'Leer' })],
  ['voz', () => JARVIS_BRAIN.execute('delete_daily_goal', { search: 'Leer', confirm: true })],
]) {
  test(`meta borrada por ${quien}: «undo» la devuelve a su posición`, async ({ cmPage }) => {
    const r = await VOZ(cmPage, `async (decir, deshacer) => {
      const metas = () => S.goals[getActiveDate()].map((g) => g.text);
      S.goals = { [getActiveDate()]: [{ id: 'g1', text: 'Leer', done: false, ord: 1 }, { id: 'g2', text: 'Correr', done: false }] };
      (${borrar})();
      await deshacer();
      const enSuLugar = [metas(), S.goals[getActiveDate()][0].ord];
      (${borrar})(); S.goals[getActiveDate()] = []; await deshacer();   // la lista se achicó
      return { enSuLugar, acotada: metas() };
    }`);
    expect(r).toEqual({ enSuLugar: [['Leer', 'Correr'], 1], acotada: ['Leer'] });
  });
}

test('meta borrada con una inversa vieja (sin posición): vuelve al final', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    S.goals = { [getActiveDate()]: [{ id: 'g2', text: 'Correr', done: false }] };
    JARVIS_BRAIN.audit({ action: 'delete_daily_goal', inverse: { type: 'restore_goal', date: getActiveDate(), item: { id: 'g1', text: 'Leer', done: false } } });
    await deshacer();
    return S.goals[getActiveDate()].map((g) => g.text);
  });
  expect(r).toEqual(['Correr', 'Leer']);
});

// ── Lo que no cambió ningún valor no se registra ──
for (const [caso, repetir] of [
  ['editar un proyecto con su mismo nombre', () => JARVIS_AGENT.exec('update_project', { tab: 'vida', search: 'Padre', new_label: 'Padre', notes: '' })],
  ['el mismo bienestar por chat', () => JARVIS_AGENT.exec('set_wellness', { energy: 4 })],
  ['el mismo bienestar por voz', () => JARVIS_BRAIN.execute('set_wellness', { metric: 'energia', value: 4 })],
  ['el mismo sueño', () => JARVIS_BRAIN.execute('log_sleep', { hours: 7, bedtime: '23:00' })],
  ['el mismo peso', () => JARVIS_BRAIN.execute('log_bodyweight', { value: 80 })],
]) {
  test(`${caso} no traba el «undo»`, async ({ cmPage }) => {
    const r = await VOZ(cmPage, `async (decir, deshacer) => {
      const hoy = getActiveDate();
      S.goals = {}; S.sleepLog = { [hoy]: { hours: 7, bedtime: '23:00', wellness: { energy: 4 } } };
      S.bodyWeight = [{ id: 'b1', date: hoy, value: 80, unit: 'kg' }];
      Proyectos.get('vida').length = 0; Proyectos.get('vida').push({ id: 'pa', label: 'Padre', done: false, children: [] }); Proyectos.save('vida');
      JARVIS_AGENT.exec('add_goal', { text: 'n1' });
      (${repetir})();
      await deshacer();
      return (S.goals[hoy] || []).length;
    }`);
    expect(r).toBe(0);
  });
}

test('un peso o un sueño distinto sí queda como lo último y no se puede deshacer', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    const hoy = getActiveDate();
    S.sleepLog = { [hoy]: { hours: 7 } }; S.bodyWeight = [{ id: 'b1', date: hoy, value: 80, unit: 'kg' }];
    await decir('log_bodyweight', { value: 81 }); const peso = await deshacer();
    await decir('log_sleep', { hours: 8 }); return [peso, await deshacer()];
  });
  expect(r).toEqual(Array(2).fill("I can't undo that last one, sir."));
});

// ── Lo que se iba a revertir ya no existe: avisa, consume la entrada y el siguiente sigue ──
for (const [que, armar, hacer, borrar] of [
  ['goal', () => { S.goals[getActiveDate()] = [{ id: 'g1', text: 'Leer', done: false }]; },
    () => JARVIS_AGENT.exec('complete_goal', { search: 'Leer' }), () => { S.goals[getActiveDate()] = S.goals[getActiveDate()].filter((g) => g.id !== 'g1'); }],
  ['goal', () => { S.goals[getActiveDate()] = [{ id: 'g1', text: 'Leer', done: false }]; },
    () => JARVIS_BRAIN.execute('complete_daily_goal', { search: 'Leer' }), () => { S.goals[getActiveDate()] = S.goals[getActiveDate()].filter((g) => g.id !== 'g1'); }],
  ['objective', () => { S.quarterlyObjectives = { activePeriod: 'p', periods: [{ id: 'p', label: 'T4', flat: true, objectives: [{ id: 1, text: 'Leer', done: false }] }] }; },
    () => JARVIS_BRAIN.execute('toggle_quarterly', { search: 'Leer' }), () => { S.quarterlyObjectives.periods[0].objectives = []; }],
  ['monthly goal', () => { _mgSection('vida')['2026-12'] = [{ id: 1, text: 'Leer', done: false }]; },
    () => JARVIS_BRAIN.execute('complete_monthly_goal', { search: 'Leer', section: 'vida' }), () => { _mgSection('vida')['2026-12'] = []; }],
  ['task', () => { Proyectos.get('vida').push({ id: 'pa', label: 'Leer', done: false, children: [] }); Proyectos.save('vida'); },
    () => JARVIS_BRAIN.execute('complete_task', { search: 'Leer' }), () => { Proyectos.removeById('vida', 'pa'); }],
  ['habit', () => { S.habitTrackers.vida = [{ id: 'h1', name: 'Leer', days: {} }]; },
    () => JARVIS_BRAIN.execute('mark_habit', { search: 'Leer' }), () => { S.habitTrackers.vida = []; }],
  ['subject', () => { S.lawProgress = { years: [{ id: 'y1', label: '1', subjects: [{ id: 's1', name: 'Leer', done: false }] }] }; },
    () => JARVIS_BRAIN.execute('toggle_law_subject', { search: 'Leer' }), () => { S.lawProgress.years[0].subjects = []; }],
]) {
  const origen = String(hacer).includes('JARVIS_AGENT') ? 'chat' : 'voz';
  test(`«undo» de algo que ya no existe (${que}, ${origen}): avisa una vez y el siguiente sigue con lo anterior`, async ({ cmPage }) => {
    const r = await VOZ(cmPage, `async (decir, deshacer) => {
      S.goals = {}; Proyectos.get('vida').length = 0;
      (${armar})();
      await decir('add_reminder', { tab: 'vida', title: 'n1' });
      (${hacer})();
      (${borrar})();
      const uno = await deshacer(), quedaba = S.reminders.vida.filter((x) => x.title === 'n1').length;
      await deshacer();
      return { uno, quedaba, queda: S.reminders.vida.filter((x) => x.title === 'n1').length };
    }`);
    expect(r).toEqual({ uno: `I couldn't find that ${que} anymore, sir.`, quedaba: 1, queda: 0 });
  });
}

test('meta completada que después se pasó a otro día: «undo» la revierte donde está', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    const hoy = getActiveDate(), man = getTomorrow();
    S.goals = { [hoy]: [{ id: 'g1', text: 'Leer', done: false }] };
    JARVIS_AGENT.exec('complete_goal', { search: 'Leer' });
    S.goals[man] = S.goals[hoy]; S.goals[hoy] = [];
    await deshacer();
    return S.goals[man].map((g) => g.done);
  });
  expect(r).toEqual([false]);
});

test('«undo» que falla por otra causa no consume la entrada', async ({ cmPage }) => {
  const r = await VOZ(cmPage, async (decir, deshacer) => {
    Proyectos.get('vida').length = 0; Proyectos.get('vida').push({ id: 'pa', label: 'Leer', done: false, children: [] }); Proyectos.save('vida');
    await decir('complete_task', { search: 'Leer' });
    const real = window.Proyectos; window.Proyectos = null;
    const sin = await deshacer(); window.Proyectos = real;
    await deshacer();
    return [sin, Proyectos.findById('vida', 'pa').done];
  });
  expect(r).toEqual(['Projects unavailable, sir.', false]);
});
