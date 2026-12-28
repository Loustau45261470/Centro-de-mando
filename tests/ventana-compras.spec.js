// Compras con tarjeta agrupadas por mes: el actual abierto, el resto plegado. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirTarjetas } = require('./support/tarjetas-ui');

const CARDS = [
  { id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0 },
  { id: 'mp', name: 'Mercado Pago', limit: 500000, closeDay: 5, dueDay: 10, openingUsed: 0 },
];
const c = (id, date, cardId = 'nar') => ({ id, cardId, date, amount: 1000, mode: 'now1', name: 'Compra ' + id });
// Desordenadas a propósito; una fechada el mes que viene (no debe robarle el lugar al mes actual).
const CARGOS = [c('a1', '2026-08-03'), c('o1', '2026-10-02'), c('s1', '2026-09-20', 'mp'), c('o2', '2026-10-14'), c('n1', '2026-11-01'), c('s2', '2026-09-01'), c('a2', '2026-08-30')];

async function preparar(page, cargos = CARGOS) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.evaluate(({ cards, cargos }) => {
    window.getActiveDate = () => '2026-10-15';
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 100000, currency: 'ARS', icon: '🏦' }];
    S.cards = JSON.parse(JSON.stringify(cards)); S.cardCharges = JSON.parse(JSON.stringify(cargos));
    S.transactions = []; S.cardPayments = []; S.moves = [];
    renderFinanzasTab();
  }, { cards: CARDS, cargos });
  await abrirTarjetas(page, 'compras');
}

const grupos = (page) => page.locator('#cardChargeList > details.grp');
const grupo = (page, m) => page.locator(`#cardChargeList > details.grp[data-k="compras:${m}"]`);
const abiertos = (page) => page.evaluate(() => [...document.querySelectorAll('#cardChargeList > details.grp[open]')].map((d) => d.dataset.k.slice(8)));
const ids = (page) => page.evaluate(() => [...document.querySelectorAll('#cardChargeList .cc-chg')].map((e) => e.dataset.chargeId));
const remoto = (page, fn) => page.evaluate(async (f) => {
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o);
  const d = firebase.firestore().collection('appdata').doc('lifedash_v2'), v = (await d.get()).data() || {}, t = Math.max(Date.now(), (v._savedAt || 0) + 1), str = JSON.stringify(o);
  await d.set({ state: str, _savedAt: t, _wid: 'otro-' + t, _dev: 'otro', ...(v._cv ? { _cv: v._cv } : {}) }); _applyRemoteState(str, t);
}, String(fn));

test('un grupo por mes, solo el actual abierto, y ninguna compra desaparece; no escribe en S', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page);
  const antes = await page.evaluate(() => JSON.stringify(S));
  await expect(grupos(page)).toHaveCount(4);
  await expect(grupos(page).locator('> summary > span')).toHaveText([/noviembre/, /octubre/, /septiembre/, /agosto/]);
  await expect(grupos(page).locator('> summary > small')).toHaveText(['1 compra', '2 compras', '2 compras', '2 compras']);
  expect(await abiertos(page)).toEqual(['2026-10']);
  // La suma de los grupos es la lista completa, en el mismo orden de siempre (la más nueva arriba).
  expect(await ids(page)).toEqual(['n1', 'o2', 'o1', 's1', 's2', 'a2', 'a1']);
  await expect(page.locator('.cc-chg[data-charge-id="a1"]')).toBeHidden();
  await grupo(page, '2026-08').locator('> summary').click();
  await expect(page.locator('.cc-chg[data-charge-id="a1"]')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(S))).toBe(antes);
  expect(consoleErrors).toEqual([]);
});

test('lo abierto o plegado a mano se conserva al redibujar y cuando llega un cambio del otro equipo', async ({ cmPage: page }) => {
  await preparar(page);
  await grupo(page, '2026-08').locator('> summary').click();
  await grupo(page, '2026-10').locator('> summary').click();
  await expect.poll(() => abiertos(page)).toEqual(['2026-08']);
  await page.selectOption('#tj-pane-compras .cc-card-filter', 'mp');
  await page.selectOption('#tj-pane-compras .cc-card-filter', '');
  await expect.poll(() => abiertos(page)).toEqual(['2026-08']);
  await remoto(page, (o) => { o.cardCharges.push({ id: 'r1', cardId: 'nar', date: '2026-09-25', amount: 500, mode: 'now1', name: 'Del otro equipo' }); });
  await page.evaluate(() => renderCardsOverlay());
  await expect(page.locator('.cc-chg[data-charge-id="r1"]')).toHaveCount(1);
  await expect(grupo(page, '2026-09').locator('> summary > small')).toHaveText('3 compras');
  expect(await abiertos(page)).toEqual(['2026-08']);
});

test('sin compras este mes se abre el último mes anterior', async ({ cmPage: page }) => {
  await preparar(page, CARGOS.filter((x) => !x.date.startsWith('2026-10')));
  expect(await abiertos(page)).toEqual(['2026-09']);
});

test('una compra a la que se le cambia la fecha queda a la vista en su mes', async ({ cmPage: page }) => {
  await preparar(page);
  await page.locator('.cc-chg[data-charge-id="o1"]').getByRole('button', { name: /editar/i }).first().click();
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  await page.fill('#ccChDate', '2026-09-10');
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
  await expect(grupo(page, '2026-09').locator('.cc-chg[data-charge-id="o1"]')).toBeVisible();
  expect(await abiertos(page)).toEqual(['2026-10', '2026-09']);
});
