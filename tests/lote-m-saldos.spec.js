// Lote M (T128): «Recuperar lo que falta» vuelve a mover los saldos por lo que recupera. «Volver a esta versión» trae los suyos.
'use strict';
const { test, expect } = require('./support/fixtures');

const quieto = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });

async function preparar(page) {
  await page.evaluate(() => {
    S.accounts = [...S.accounts.filter(a => a.id === 'acc-main'), { id: 'acc-b', name: 'B', type: 'bank', balance: 100, currency: 'ARS' },
      { id: 'acc-c', name: 'Cartera', type: 'inversion', balance: 500, currency: 'ARS', fuente: 'cartera:x', carteraGen: '2026-11-01T00:00:00Z' }];
    S.accounts[0].balance = 10000;
    saveState();
  });
  await quieto(page);
  // Versión vieja: lo de hoy + registros que hoy faltan (y una cuenta que hoy no está).
  await page.evaluate(async () => {
    const t = Date.now() - 5 * 3600000, st = JSON.parse(JSON.stringify(S)), date = '2026-11-20';
    const tx = (id, type, amount, accountId, extra) => ({ id, date, name: id, type, amount, currency: 'ARS', accountId, ...extra });
    st.transactions.push(tx('v-gasto', 'expense', 300, 'acc-main'), tx('v-ingreso', 'income', 1000, 'acc-main'),
      tx('v-prog', 'expense', 777, 'acc-main', { pending: true, date: '2028-01-01' }), tx('v-cartera', 'expense', 50, 'acc-c'),
      tx('v-huerfana', 'expense', 9, 'acc-no-existe'), tx('v-borrada', 'expense', 10, 'acc-d'));
    st.moves = [...(st.moves || []), { id: 'v-mov', date, from: 'acc-main', to: 'acc-b', amount: 200 }];
    st.cardPayments = [...(st.cardPayments || []), { id: 'v-pago', date, cardId: 'card-x', accountId: 'acc-main', amount: 40, month: '2026-11' }];
    st.repartos = [...(st.repartos || []), { id: 'v-rep', date, accountId: 'acc-b', amount: 30, name: 'reparto', parts: [] }];
    st.coverCollections = [...(st.coverCollections || []), { id: 'v-cob', date, accountId: 'acc-main', toAccountId: 'acc-b', applied: [{ amount: 5 }] }];
    st.accounts.push({ id: 'acc-d', name: 'D', type: 'bank', balance: 80, currency: 'ARS' });
    window.__vieja = st.accounts.map(a => [a.id, a.balance]);
    await _db.collection('appdata').doc('snap_' + t).set({ state: JSON.stringify(st), savedAt: t, _dev: 'Equipo A' });
    await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id: 'snap_' + t, t, dev: 'Equipo A', n: 0 }) }, { merge: true });
  });
}

async function recuperar(page, boton) {
  await page.evaluate(() => CMHistorial.open());
  await page.locator('.hv-item', { hasText: 'Equipo A' }).click();
  await page.locator(boton).click();
  await page.locator('.hv-si').click();
  await expect(page.locator('#hv-overlay')).not.toHaveClass(/open/, { timeout: 30000 });
  await quieto(page);
}
const saldos = page => page.evaluate(() => Object.fromEntries(S.accounts.map(a => [a.id, a.balance])));

test('«Recuperar lo que falta» ajusta cada cuenta por lo que vuelve (Cartera y cuentas recuperadas no)', async ({ cmPage }) => {
  await preparar(cmPage);
  await recuperar(cmPage, '.hv-falta');
  expect(await saldos(cmPage)).toEqual({ 'acc-main': 10000 - 300 + 1000 - 200 - 40 - 5, 'acc-b': 100 + 200 - 30 + 5, 'acc-c': 500, 'acc-d': 80 });
  // Recuperar otra vez lo mismo no cuenta nada de nuevo.
  await recuperar(cmPage, '.hv-falta');
  expect((await saldos(cmPage))['acc-main']).toBe(10455);
});

test('«Volver a esta versión» deja los saldos de esa versión tal cual', async ({ cmPage }) => {
  await preparar(cmPage);
  await recuperar(cmPage, '.hv-volver');
  expect(await saldos(cmPage)).toEqual(Object.fromEntries(await cmPage.evaluate(() => window.__vieja)));
});
