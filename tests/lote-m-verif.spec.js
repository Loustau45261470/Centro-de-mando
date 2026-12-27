// Lote M, hallazgos del verificador ciego: «Listo» de «Recuperar lo que falta», pago de tarjeta que vuelve, cuenta que vuelve con plata,
// ventanas de la tarea y recuperar sin el estado cargado.
'use strict';
const { test, expect } = require('./support/fixtures');

const quieto = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const toast = (page, texto) => page.locator('#toast .ts', { hasText: texto });

// Guarda una versión con vieja(st) aplicada y deja la app como hoy(S) la deja.
async function preparar(page, vieja, hoy) {
  await page.evaluate(() => { saveState(); });
  await quieto(page);
  await page.evaluate(async ([vieja, hoy]) => {
    const t = Date.now() - 5 * 3600000, st = JSON.parse(JSON.stringify(S));
    new Function('st', vieja)(st);
    await _db.collection('appdata').doc('snap_' + t).set({ state: JSON.stringify(st), savedAt: t, _dev: 'Equipo A' });
    await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id: 'snap_' + t, t, dev: 'Equipo A', n: 0 }) }, { merge: true });
    new Function('st', hoy)(S);
    saveState();
  }, [vieja, hoy]);
  await quieto(page);
}
async function pedir(page, boton) {
  await page.evaluate(() => CMHistorial.open());
  await page.locator('.hv-item', { hasText: 'Equipo A' }).click();
  await page.locator(boton).click();
  await page.locator('.hv-si').click();
}
const CUENTAS = "st.accounts = [{ id: 'acc-main', name: 'Principal', type: 'bank', balance: 500, currency: 'ARS' }, { id: 'acc-b', name: 'B', type: 'bank', balance: 500, currency: 'ARS' }];";
const TXN = "st.transactions = [{ id: 'x1', date: '2026-11-20', name: 'x1', type: 'expense', amount: 100, currency: 'ARS', accountId: 'acc-main' }];";

for (const modo of ['falla', 'cuelga', 'normal']) {
  test(`recuperar, subida «${modo}»: «Listo» solo con la subida confirmada`, async ({ cmPage }) => {
    await preparar(cmPage, CUENTAS + TXN, CUENTAS + 'st.transactions = [];');
    if (modo !== 'normal') await cmPage.evaluate(modo => {
      _db.runTransaction = () => modo === 'cuelga' ? new Promise(() => {}) : Promise.reject(Object.assign(new Error('sin red'), { code: 'unavailable' }));
    }, modo);
    await pedir(cmPage, '.hv-falta');
    if (modo === 'normal') await expect(toast(cmPage, 'Listo: recuperé')).toBeVisible({ timeout: 40000 });
    else {
      await expect(toast(cmPage, 'No pude confirmar')).toBeVisible({ timeout: 40000 });
      await expect(toast(cmPage, 'Listo')).toHaveCount(0);
    }
    expect(await cmPage.evaluate(() => S.transactions.map(t => t.id))).toEqual(['x1']);   // en este equipo quedó
  });
}

const TARJETA = CUENTAS + "st.cards = [{ id: 'k', name: 'Visa', limit: 1000000, openingUsed: 0, payAccountId: 'acc-b', closeDay: 1, dueDay: 10 }]; st.ccSetAtRepair1 = true; st.transactions = []; st.cardDues = [];";
const compra = (id, date, amount) => `{ id: '${id}', cardId: 'k', date: '${date}', name: '${id}', amount: ${amount}, mode: 'now1', installments: 1 }`;
const MANUAL = monto => `{ id: 'm1', key: 'manual:m1', cardId: 'k', date: '2026-12-05', amount: ${monto}, accountId: 'acc-b', kind: 'manual' }`;
// El pago a mano que vuelve se repone siempre, también si mientras tanto el débito ya pagó ese resumen: queda a favor en la tarjeta, el
// patrimonio es exacto y se compensa en el resumen siguiente. Real: saldo 500, dos resúmenes de 100 pagados una vez cada uno → 300.
const foto = page => page.evaluate(() => ({ b: S.accounts.find(a => a.id === 'acc-b').balance, patrimonio: calcNetWorth() }));
for (const [caso, hoy] of [
  ['deshecho', "window.confirm = () => true; undoCardPayment('m1');"],
  ['perdido (la plata nunca volvió)', 'st.cardPayments = [];'],
]) {
  test(`pago a mano ${caso}: patrimonio exacto al recuperar y saldo correcto tras el resumen siguiente`, async ({ cmPage }) => {
    const c1 = `st.cardCharges = [${compra('c1', '2026-10-20', 100)}];`;
    await preparar(cmPage, TARJETA + c1 + `st.cardPayments = [${MANUAL(100)}]; st.accounts[1].balance = 400;`,
      TARJETA + c1 + `st.cardPayments = [${MANUAL(100)}]; st.accounts[1].balance = 400;`);
    const bien = (await foto(cmPage)).patrimonio;
    await cmPage.evaluate(hoy => { new Function('st', hoy)(S); cardsCatchUp(); saveState(); }, hoy);
    await quieto(cmPage);
    await pedir(cmPage, '.hv-falta');
    await expect(toast(cmPage, 'Listo: recuperé')).toBeVisible({ timeout: 40000 });
    await quieto(cmPage);
    expect((await foto(cmPage)).patrimonio).toBe(bien);
    expect(await cmPage.evaluate(() => S.cardPayments.map(p => p.id).sort())).toEqual(['auto:k:2026-11-10', 'm1']);
    await cmPage.evaluate(c2 => { S.cardCharges.push(c2); cardsCatchUp(); saveState(); },
      { id: 'c2', cardId: 'k', date: '2026-11-20', name: 'c2', amount: 100, mode: 'now1', installments: 1 });
    expect(await foto(cmPage)).toEqual({ b: 300, patrimonio: bien - 100 });   // la compra nueva es la única diferencia
  });
}

const VIEJA_850 = CUENTAS + 'st.accounts[0].balance = 850; st.transactions = [];';
const HOY_SIN_A = CUENTAS + 'st.accounts.shift(); st.transactions = [];';
for (const [nombre, hoy, saldo, avisa] of [
  ['vaciada con «Mover plata»: queda en 0, sin aviso', HOY_SIN_A + "st.accounts[0].balance = 1350; st.moves = [{ id: 'm1', date: '2026-12-01', from: 'acc-main', to: 'acc-b', amount: 850 }];", 0, false],
  ['sin movimiento que lo explique: avisa cuenta e importe', HOY_SIN_A, 850, true],
]) {
  test(`cuenta borrada que vuelve, ${nombre}`, async ({ cmPage }) => {
    await preparar(cmPage, VIEJA_850, hoy);
    await pedir(cmPage, '.hv-falta');
    await expect(toast(cmPage, 'Listo: recuperé')).toBeVisible({ timeout: 40000 });
    await expect(toast(cmPage, 'Volvió la cuenta Principal con ARS 850: revisá')).toHaveCount(avisa ? 1 : 0);
    expect(await cmPage.evaluate(() => S.accounts.find(a => a.id === 'acc-main').balance)).toBe(saldo);
  });
}

test('sin el estado cargado, «Volver» no escribe', async ({ cmPage }) => {
  await preparar(cmPage, CUENTAS + TXN, CUENTAS + 'st.transactions = [];');
  await cmPage.evaluate(() => { _estadoCargado = false; window.__tx = 0; const o = _db.runTransaction.bind(_db); _db.runTransaction = fn => { window.__tx++; return o(fn); }; });
  await pedir(cmPage, '.hv-volver');
  await expect(cmPage.locator('#hv-overlay .hv-msg')).toContainText('todavía se están cargando', { timeout: 30000 });
  expect(await cmPage.evaluate(() => ({ tx: window.__tx, n: S.transactions.length }))).toEqual({ tx: 0, n: 0 });
});

// Categoría, horario y repetir: actúan sobre la tarea tocada aunque la lista haya cambiado sin repintarse.
async function tareas(page) {
  await page.evaluate(() => {
    const hora = new Date().toTimeString().slice(0, 5);   // la de ahora: la matriz muestra la franja en curso
    const t = (id, text) => ({ id, text, done: false, priority: 'high', time: hora });
    S.goals = { [getActiveDate()]: [t('a', 'Tarea A'), t('b', 'Tarea B')] };
    saveState(); document.querySelector('.nav-btn[data-tab="vida"]').click(); renderGoals();
  });
}
const usar = (page, que, cambio) => page.evaluate(([que, cambio]) => {
  const d = getActiveDate(), copia = JSON.parse(JSON.stringify(S.goals[d]));
  const fila = [...document.querySelectorAll('.mrd-item, .goal-item')].find(f => f.textContent.includes('Tarea A') && f.querySelector(que));
  S.goals[d] = cambio === 'alta' ? [{ id: 'n', text: 'Nueva', done: false, priority: 'high' }, ...copia] : copia.filter(g => g.id !== 'a');
  const el = fila.querySelector(que);
  if (que === '.goal-q-sel') { el.value = 'ui'; el.dispatchEvent(new Event('change')); } else el.click();
  const elegida = que === '.goal-hora' ? _ghEdit && _ghEdit.g.id : que === '.goal-rep' ? _grEdit && _grEdit.g.id : null;
  return { elegida, cambiadas: S.goals[d].filter(g => g.q === 'ui').map(g => g.id) };
}, [que, cambio]);

for (const [nombre, que] of [['categoría', '.goal-q-sel'], ['horario', '.goal-hora'], ['repetir', '.goal-rep']]) {
  test(`${nombre}: con la lista corrida actúa sobre la tarea tocada`, async ({ cmPage }) => {
    await tareas(cmPage);
    expect(await usar(cmPage, que, 'alta')).toEqual(que === '.goal-q-sel' ? { elegida: null, cambiadas: ['a'] } : { elegida: 'a', cambiadas: [] });
  });
  test(`${nombre}: si la tarea ya no está, no toca otra`, async ({ cmPage }) => {
    await tareas(cmPage);
    expect(await usar(cmPage, que, 'baja')).toEqual({ elegida: null, cambiadas: [] });
    await expect(toast(cmPage, 'se borró en el otro equipo')).toBeVisible();
  });
}
