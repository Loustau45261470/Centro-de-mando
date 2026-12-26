// Auditoría 3: ventanas de categorías (cuentas y movimientos) abiertas mientras el otro equipo cambia lo mismo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));

async function finanzas(page) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.evaluate(() => {
    S.accountTypes = [{ id: 'bank', label: 'Cuentas', icon: 'B', color: '#6be3a4', cash: true }, { id: 'at_ahorro', label: 'Ahorro', icon: 'A', color: '#111111', cash: false }];
    S.accounts = [{ id: 'a1', name: 'Caja inventada', type: 'at_ahorro', balance: 100000, currency: 'ARS' }];
    ensureTxnCategories();
    S.txnCategories.zz = { label: 'Prueba', icon: 'P', color: '#222222', section: 'vida' };
    renderFinanzasTab();
  });
}

test('categoría de cuenta: cambiar el color acá no revierte «cuenta como cash» puesto en el otro equipo (cambia el Cash disponible)', async ({ cmPage: page }) => {
  await finanzas(page);
  await page.evaluate(() => { openAcctTypes(); editAcctType('at_ahorro'); });
  await llega(page, (o) => { const t = o.accountTypes.find((x) => x.id === 'at_ahorro'); t.cash = true; t.label = 'Ahorro líquido'; });
  expect(await page.evaluate(() => calcCash())).toBe(100000);
  await page.fill('#atColor', '#ff0000');
  await page.click('#atSave');
  const r = await page.evaluate(() => ({ t: S.accountTypes.find((x) => x.id === 'at_ahorro'), cash: calcCash() }));
  expect([r.t.label, r.t.cash, r.cash]).toEqual(['Ahorro líquido', true, 100000]);
});

test('categoría de movimiento: cambiar el color acá no pisa el nombre cambiado en el otro equipo', async ({ cmPage: page }) => {
  await finanzas(page);
  await page.evaluate(() => { openCatManager(); openCatEdit('zz'); });
  await llega(page, (o) => { o.txnCategories.zz.label = 'Nombre del celular'; });
  await page.fill('#catEditColor', '#ff0000');
  await page.evaluate(() => saveTxnCategory());
  expect(await page.evaluate(() => S.txnCategories.zz.label)).toBe('Nombre del celular');
});

test('categoría de movimiento borrada en el otro equipo: guardar la ventana abierta no la revive sin avisar', async ({ cmPage: page }) => {
  await finanzas(page);
  await page.evaluate(() => { openCatManager(); openCatEdit('zz'); });
  await llega(page, (o) => { delete o.txnCategories.zz; });
  await page.evaluate(() => saveTxnCategory());
  expect(await page.evaluate(() => S.txnCategories.zz || null)).toBeNull();
});
