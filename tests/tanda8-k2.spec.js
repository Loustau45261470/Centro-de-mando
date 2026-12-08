// Tanda 8 · K2 «Fijos del mes»: cuáles pagaste y cuáles faltan — pestaña del overlay Presupuesto.
// Marcar un ítem pendiente SOLO abre «Registrar movimiento» precompletado; al guardar el movimiento queda con fijoId + fijoMes.
// «Pagado» se calcula de esos movimientos. Con T8K2_SHOTS=<carpeta> guarda capturas (2 pagados y 1 pendiente).
// Reloj de la app: 07/12/2026. Diciembre: Alquiler 120.000, Luz 32.000, Gimnasio 50.000. Noviembre: Alquiler 110.000 (pagado), Luz 30.000.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.T8K2_SHOTS || '';
const HOY = '2026-12-07';

async function sembrar(page, pagados) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(([hoy, pag]) => {
    window.getActiveDate = () => hoy;
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 500000, currency: 'ARS', icon: '🏦' }];
    S.cards = []; S.cardCharges = []; S.cardPayments = []; S.moves = []; S.cardDues = [];
    const it = (id, name, category, v3) => ({ id, name, category, unit: 'mes', v1: 1, v2: 1, v3 });
    S.budgets = {
      '2026-11': { fixed: [it('n-alq', 'Alquiler', 'sports', 110000), it('n-luz', 'Luz', 'clean_food', 30000)], reserved: [], touched: true },
      '2026-12': { fixed: [it('d-alq', 'Alquiler', 'sports', 120000), it('d-luz', 'Luz', 'clean_food', 32000), it('d-gim', 'Gimnasio', 'sports', 50000)], reserved: [], touched: true },
    };
    const pago = (id, fijoId, fijoMes, name, date, amount, category) => ({ id, date, name, type: 'expense', amount, currency: 'ARS', accountId: 'uala', category, fijoId, fijoMes });
    S.transactions = [pago('p-nov', 'n-alq', '2026-11', 'Alquiler', '2026-11-05', 110000, 'sports')];
    if (pag) S.transactions.unshift(pago('p-alq', 'd-alq', '2026-12', 'Alquiler', '2026-12-03', 120000, 'sports'), pago('p-gim', 'd-gim', '2026-12', 'Gimnasio', '2026-12-02', 48000, 'sports'));
    renderFinanzasTab();
  }, [HOY, pagados]);
}
async function abrirFijos(page) {
  await page.evaluate(() => openBudgetOverlay('fijos'));
  await expect(page.locator('#bd-pane-fijos .k2-card')).toBeVisible();
}
const fila = (page, nombre) => page.locator('#bd-pane-fijos .k2-row', { hasText: nombre });
const nTxn = (page) => page.evaluate(() => S.transactions.length);
const saldo = (page) => page.evaluate(() => S.accounts.find(a => a.id === 'uala').balance);

test.beforeEach(async ({ cmPage: page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
});

test('1) la pestaña vive en el overlay de Presupuesto y las cards de la sección no cambian', async ({ cmPage: page }) => {
  await sembrar(page, false);
  const antes = await page.evaluate(() => document.getElementById('budget-summary-card').outerHTML);
  await page.evaluate(() => openBudgetOverlay());
  await expect(page.locator('#ov-budget .plov-tab')).toHaveText(['Presupuestos', 'Fondos', 'Historial', 'Fijos del mes']);
  await page.locator('#ov-budget .plov-tab', { hasText: 'Fijos del mes' }).click();
  await expect(page.locator('#bd-pane-fijos .k2-card')).toBeVisible();
  await expect(page.locator('#bd-pane-fijos .k2-ttl')).toContainText('Fijos · Diciembre');
  await expect(page.locator('#bd-pane-fijos .k2-row')).toHaveCount(3);
  const despues = await page.evaluate(() => document.getElementById('budget-summary-card').outerHTML);
  expect(despues).toBe(antes);
  expect(despues).not.toContain('k2-');
  expect(await page.evaluate(() => document.querySelectorAll('#tab-finanzas .k2-card').length)).toBe(0);
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 0 de 3 · faltan $202.000');
});

test('2) la casilla abre el modal precompletado y no agrega nada hasta Guardar', async ({ cmPage: page }) => {
  await sembrar(page, false);
  await abrirFijos(page);
  const antes = await nTxn(page);
  await fila(page, 'Luz').locator('.k2-cb').click();
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  await expect(page.locator('#txnName')).toHaveValue('Luz');
  await expect(page.locator('#txnCategory')).toHaveValue('clean_food');
  await expect(page.locator('#txnAmount')).toHaveValue('32000');
  await expect(page.locator('#txnType')).toHaveValue('expense');
  expect(await nTxn(page)).toBe(antes);
  await expect(fila(page, 'Luz').locator('.k2-cb')).toHaveAttribute('aria-checked', 'false');
});

test('3) cambiar el monto y guardar deja el ítem pagado, con su resumen y el saldo igual que una carga manual', async ({ cmPage: page }) => {
  await sembrar(page, false);
  await abrirFijos(page);
  const s0 = await saldo(page);
  await fila(page, 'Luz').locator('.k2-cb').click();
  await page.selectOption('#txnAccount', 'uala');
  await page.fill('#txnAmount', '35000');
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
  const t = await page.evaluate(() => S.transactions[0]);
  expect(t).toMatchObject({ name: 'Luz', amount: 35000, category: 'clean_food', accountId: 'uala', type: 'expense', fijoId: 'd-luz', fijoMes: '2026-12' });
  const deltaK2 = s0 - await saldo(page);
  await expect(fila(page, 'Luz').locator('.k2-cb')).toHaveAttribute('aria-checked', 'true');
  await expect(fila(page, 'Luz')).toContainText('Pagado el 07/12');
  await expect(fila(page, 'Luz')).toContainText('$35.000');
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 1 de 3 · faltan $170.000');
  await expect(page.locator('#bd-pane-fijos .k2-dot.ok')).toHaveCount(2);   // una luz en la franja + la de la fila
  // carga manual con los mismos datos: mismo movimiento de saldo y SIN enlace
  const s1 = await saldo(page);
  await page.evaluate(() => openModal('modal-add-txn'));
  await page.fill('#txnName', 'Luz manual'); await page.selectOption('#txnAccount', 'uala'); await page.fill('#txnAmount', '35000');
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
  expect(s1 - await saldo(page)).toBe(deltaK2);
  const m = await page.evaluate(() => S.transactions[0]);
  expect(m.name).toBe('Luz manual'); expect(m.fijoId).toBeUndefined(); expect(m.fijoMes).toBeUndefined();
});

test('4) cancelar no deja ningún enlace colgado', async ({ cmPage: page }) => {
  await sembrar(page, false);
  await abrirFijos(page);
  const antes = await nTxn(page);
  await fila(page, 'Luz').locator('.k2-cb').click();
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  await page.evaluate(() => closeModal('modal-add-txn'));
  await expect.poll(() => page.evaluate(() => _k2Pend)).toBeNull();
  expect(await nTxn(page)).toBe(antes);
  await page.evaluate(() => openModal('modal-add-txn'));
  await page.fill('#txnName', 'Otro gasto'); await page.selectOption('#txnAccount', 'uala'); await page.fill('#txnAmount', '1000');
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
  const t = await page.evaluate(() => S.transactions[0]);
  expect(t.name).toBe('Otro gasto'); expect(t.fijoId).toBeUndefined();
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 0 de 3 · faltan $202.000');
});

test('5) borrar el movimiento enlazado devuelve el ítem a pendiente', async ({ cmPage: page }) => {
  await sembrar(page, true);
  await abrirFijos(page);
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 2 de 3 · faltan $32.000');
  await fila(page, 'Gimnasio').locator('.k2-cb').click();
  await expect(page.locator('#modal-edit-txn')).toHaveClass(/open/);
  page.once('dialog', (d) => d.accept());
  await page.click('#modal-edit-txn .btn-danger');
  await expect(page.locator('#modal-edit-txn')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => S.transactions.some(t => t.id === 'p-gim'))).toBe(false);
  await expect(fila(page, 'Gimnasio').locator('.k2-cb')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 1 de 3 · faltan $82.000');
});

test('5b) un movimiento enlazado pero pendiente (fecha futura, todavía no movió plata) no cuenta como pagado', async ({ cmPage: page }) => {
  await sembrar(page, true);
  await page.evaluate(() => { S.transactions.find(t => t.id === 'p-gim').pending = true; });
  await abrirFijos(page);
  await expect(fila(page, 'Gimnasio').locator('.k2-cb')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 1 de 3 · faltan $82.000');
});

test('6) el mes anterior muestra su propio estado', async ({ cmPage: page }) => {
  await sembrar(page, true);
  await abrirFijos(page);
  await page.click('.k2-nav button[aria-label="Mes anterior"]');
  await expect(page.locator('.k2-mes')).toHaveText('Noviembre 2026');
  await expect(page.locator('#bd-pane-fijos .k2-ttl')).toContainText('Fijos · Noviembre');
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 1 de 2 · faltan $30.000');
  await expect(fila(page, 'Alquiler').locator('.k2-cb')).toHaveAttribute('aria-checked', 'true');
  await expect(fila(page, 'Luz').locator('.k2-cb')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.k2-nav button[aria-label="Mes anterior"]')).toBeDisabled();   // no hay presupuesto antes de noviembre
  await page.click('.k2-nav button[aria-label="Mes siguiente"]');
  await expect(page.locator('#bd-pane-fijos .k2-sum')).toHaveText('Pagaste 2 de 3 · faltan $32.000');
});

test('7) un ítem pagado abre su movimiento en edición (no se desmarca solo)', async ({ cmPage: page }) => {
  await sembrar(page, true);
  await abrirFijos(page);
  const antes = await nTxn(page);
  await fila(page, 'Alquiler').locator('.k2-cb').click();
  await expect(page.locator('#modal-edit-txn')).toHaveClass(/open/);
  await expect(page.locator('#editTxnName')).toHaveValue('Alquiler');
  await expect(page.locator('#editTxnAmount')).toHaveValue('120000');
  expect(await nTxn(page)).toBe(antes);
  await page.evaluate(() => closeModal('modal-edit-txn'));
  await expect(fila(page, 'Alquiler').locator('.k2-cb')).toHaveAttribute('aria-checked', 'true');
});

test('8) a 390 no hay scroll horizontal y se ve completo', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sembrar(page, true);
  await abrirFijos(page);
  const ok = await page.evaluate(() => {
    const p = document.getElementById('bd-pane-fijos');
    return { doc: document.documentElement.scrollWidth <= window.innerWidth + 1, pane: p.scrollWidth <= p.clientWidth + 1,
      tabs: (() => { const t = document.querySelector('#ov-budget .plov-tabs'); return t.scrollWidth <= t.clientWidth + 1; })() };
  });
  expect(ok).toEqual({ doc: true, pane: true, tabs: true });
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, 'fijos-390.png') });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, 'fijos-1280.png') });
  }
});
