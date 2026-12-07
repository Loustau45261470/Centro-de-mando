// Tanda 8 · K1 «Los gastos de siempre, de un toque» — Finanzas → Registrar movimiento (#modal-add-txn).
// Fichas arriba del formulario (hasta 6 movimientos repetidos en los últimos 60 días) y sugerencias al escribir la descripción.
// Elegir una SOLO autocompleta (descripción, categoría, medio de pago y monto): nunca guarda. Con T8K1_SHOTS=<carpeta> guarda capturas.
// Reloj de la app: 07/12/2026. Historial sembrado (todo en pesos):
//   Café       ×4  Comida Chatarra  Efectivo  último 2.500     → ficha 1
//   Uber       ×3  Amigos           Ualá      último 4.800 (los otros dos, 4.000) → ficha 2
//   Súper      ×2  Alimentación Sana  tarjeta Naranja 28.000 (compras con tarjeta) → ficha 3
//   Ubatuba    ×1  Amigos           Efectivo  12.000             → sin ficha (no se repite), sí sugerencia con «ub»
//   Gym viejo  ×5  hace más de 60 días                           → sin ficha
//   Sueldo     ×2  ingreso                                       → solo con tipo Ingreso
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.T8K1_SHOTS || '';
const HOY = '2026-12-07';

async function sembrar(page) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate((hoy) => {
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'uala', name: 'Ualá', type: 'bank', balance: 500000, currency: 'ARS', icon: '🏦' },
      { id: 'efe', name: 'Efectivo', type: 'cash', balance: 50000, currency: 'ARS', icon: '💵' },
    ];
    S.cards = [{ id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' }];
    S.cardPayments = []; S.moves = []; S.cardDues = [];
    let n = 0;
    const t = (name, date, amount, accountId, category, extra) => Object.assign({ id: 'k1-' + (++n), date, name, type: 'expense', amount, currency: 'ARS', accountId, category }, extra || {});
    S.transactions = [
      t('Café', '2026-12-06', 2500, 'efe', 'junk_food'), t('café', '2026-12-03', 2400, 'efe', 'junk_food'),
      t('CAFÉ', '2026-11-28', 2300, 'efe', 'junk_food'), t('Cafe', '2026-11-20', 2200, 'efe', 'junk_food'),
      t('Uber', '2026-12-05', 4800, 'uala', 'friends'), t('Uber', '2026-11-30', 4000, 'uala', 'friends'), t('Uber', '2026-11-22', 4000, 'uala', 'friends'),
      t('Ubatuba', '2026-11-25', 12000, 'efe', 'friends'),
      ...[1, 2, 3, 4, 5].map(i => t('Gym viejo', '2026-08-0' + i, 30000, 'uala', 'sports')),
      t('Sueldo', '2026-12-01', 900000, 'uala', 'business', { type: 'income' }), t('Sueldo', '2026-11-01', 880000, 'uala', 'business', { type: 'income' }),
    ];
    S.cardCharges = [
      { id: 'cc1', cardId: 'nar', date: '2026-12-04', amount: 28000, mode: 'now1', installments: 1, consumeMonths: 1, category: 'clean_food', name: 'Súper' },
      { id: 'cc2', cardId: 'nar', date: '2026-11-27', amount: 25000, mode: 'now1', installments: 1, consumeMonths: 1, category: 'clean_food', name: 'Súper' },
    ];
    renderFinanzasTab();
  }, HOY);
}
async function abrir(page) {
  await page.click('#activity-card button:has-text("+ Movimiento")');
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
}
async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(1600);   // que termine el barrido
  await page.locator('#modal-add-txn .modal').screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}
const nTxn = (page) => page.evaluate(() => S.transactions.length + S.cardCharges.length);
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.beforeEach(async ({ cmPage: page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  await sembrar(page);
  await abrir(page);
});

test('1) las fichas muestran los repetidos del tipo elegido, por frecuencia, con ícono y último monto', async ({ cmPage: page }) => {
  const fichas = page.locator('#txnK1 .txn-k1-chip');
  await expect(fichas).toHaveCount(3);   // Ubatuba (1 vez) y Gym viejo (fuera de los 60 días) no entran
  await expect(fichas.nth(0)).toContainText('Café');
  await expect(fichas.nth(0)).toContainText('2.500');
  await expect(fichas.nth(0)).toContainText('🍟');
  await expect(fichas.nth(1)).toContainText('Uber');
  await expect(fichas.nth(1)).toContainText('4.800');   // el monto de la última vez, no el de las anteriores
  await expect(fichas.nth(2)).toContainText('Súper');
  await foto(page, 'fichas');
  await page.selectOption('#txnType', 'income');
  await expect(fichas).toHaveCount(1);
  await expect(fichas.nth(0)).toContainText('Sueldo');
  await expect(fichas.nth(0)).toContainText('900.000');
});

test('2) tocar una ficha completa los 4 campos, la fecha queda en hoy y no se guarda nada', async ({ cmPage: page }) => {
  const antes = await nTxn(page);
  await page.locator('#txnK1 .txn-k1-chip', { hasText: 'Uber' }).click();
  await expect(page.locator('#txnName')).toHaveValue('Uber');
  await expect(page.locator('#txnCategory')).toHaveValue('friends');
  await expect(page.locator('#txnAccount')).toHaveValue('uala');
  await expect(page.locator('#txnAmount')).toHaveValue('4800');
  await expect(page.locator('#ccChDate')).toHaveValue(HOY);
  await expect(page.locator('#txnDiscount [aria-checked="true"]')).toHaveAttribute('data-pct', '0');
  // el foco queda en el monto, con el texto seleccionado
  expect(await page.evaluate(() => { const a = document.activeElement; return a.id === 'txnAmount' && a.value === '4800'; })).toBe(true);
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  expect(await nTxn(page)).toBe(antes);   // nada guardado hasta apretar «Registrar»
  await foto(page, 'ficha-aplicada');
  // la ficha de tarjeta completa el medio de pago como tarjeta y deja las cuotas por defecto
  await page.locator('#txnK1 .txn-k1-chip', { hasText: 'Súper' }).click();
  await expect(page.locator('#txnAccount')).toHaveValue('card:nar');
  await expect(page.locator('#ccChMode')).toHaveValue('now1');
  await expect(page.locator('#txnAmount')).toHaveValue('28000');
  expect(await nTxn(page)).toBe(antes);
});

test('3) se cambia el monto, se guarda y queda el monto cambiado con categoría y cuenta por id', async ({ cmPage: page }) => {
  const antes = await page.evaluate(() => S.accounts.find(a => a.id === 'uala').balance);
  await page.locator('#txnK1 .txn-k1-chip', { hasText: 'Uber' }).click();
  await page.fill('#txnAmount', '5100');
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
  const t = await page.evaluate(() => S.transactions[0]);
  expect(t).toMatchObject({ name: 'Uber', amount: 5100, accountId: 'uala', category: 'friends', type: 'expense', currency: 'ARS', date: HOY });
  expect(t.discountPct).toBeUndefined();
  expect(await page.evaluate(() => S.accounts.find(a => a.id === 'uala').balance)).toBe(antes - 5100);
});

test('3b) una ficha de tarjeta guarda la compra con esa tarjeta y su categoría', async ({ cmPage: page }) => {
  await page.locator('#txnK1 .txn-k1-chip', { hasText: 'Súper' }).click();
  await page.fill('#txnAmount', '31000');
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
  const nuevo = await page.evaluate(() => S.cardCharges.filter(c => c.id !== 'cc1' && c.id !== 'cc2'));
  expect(nuevo).toHaveLength(1);
  expect(nuevo[0]).toMatchObject({ name: 'Súper', cardId: 'nar', category: 'clean_food', amount: 31000, date: HOY, mode: 'now1' });
});

test('4) la sugerencia aparece con «ub» y se elige con Enter', async ({ cmPage: page }) => {
  await page.locator('#txnName').click();
  await page.keyboard.type('u');
  await expect(page.locator('#txnK1Sug')).toBeHidden();   // desde 2 letras
  await page.keyboard.type('b');
  const filas = page.locator('#txnK1Sug .txn-k1-row');
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0)).toContainText('Uber');
  await expect(filas.nth(0)).toContainText('Amigos');
  await expect(filas.nth(0)).toContainText('Ualá');
  await expect(filas.nth(0)).toContainText('4.800');
  await expect(filas.nth(1)).toContainText('Ubatuba');
  await foto(page, 'sugerencias');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.locator('#txnName')).toHaveValue('Uber');
  await expect(page.locator('#txnAccount')).toHaveValue('uala');
  await expect(page.locator('#txnAmount')).toHaveValue('4800');
  await expect(page.locator('#txnK1Sug')).toBeHidden();
  expect(await page.evaluate(() => document.activeElement.id)).toBe('txnAmount');
  // Esc cierra la lista sin completar nada; el toque (clic) sobre una fila también completa
  await page.fill('#txnName', '');
  await page.locator('#txnName').pressSequentially('uba');
  await expect(page.locator('#txnK1Sug .txn-k1-row')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#txnK1Sug')).toBeHidden();
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  await page.fill('#txnName', '');
  await page.locator('#txnName').pressSequentially('uba');
  await page.locator('#txnK1Sug .txn-k1-row').first().click();
  await expect(page.locator('#txnName')).toHaveValue('Ubatuba');
  await expect(page.locator('#txnAccount')).toHaveValue('efe');
  await expect(page.locator('#txnAmount')).toHaveValue('12000');
});

test('5) en edición de una compra no hay fichas ni sugerencias; si la cuenta ya no existe, ese campo queda como estaba', async ({ cmPage: page }) => {
  await page.evaluate(() => closeModal('modal-add-txn'));
  await page.evaluate(() => openEditCardCharge('cc1'));
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  await expect(page.locator('#txnModalTitle')).toHaveText('Editar compra');
  await expect(page.locator('#txnK1')).toBeHidden();
  await page.locator('#txnName').click();
  await page.locator('#txnName').pressSequentially('caf');
  await expect(page.locator('#txnK1Sug')).toBeHidden();
  // al volver al alta, vuelven las fichas
  await page.evaluate(() => closeModal('modal-add-txn'));
  await abrir(page);
  await expect(page.locator('#txnK1 .txn-k1-chip')).toHaveCount(3);
  // la cuenta del último Uber ya no existe: se completa lo demás y el medio de pago queda como estaba
  await page.evaluate(() => { S.accounts = S.accounts.filter(a => a.id !== 'uala'); fillTxnPaymentSelect('efe'); });
  await page.locator('#txnK1 .txn-k1-chip', { hasText: 'Uber' }).click();
  await expect(page.locator('#txnName')).toHaveValue('Uber');
  await expect(page.locator('#txnCategory')).toHaveValue('friends');
  await expect(page.locator('#txnAccount')).toHaveValue('efe');
});

test('6) sin scroll horizontal a 390 y las fichas no empujan el modal', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#txnK1 .txn-k1-chip')).toHaveCount(3);
  expect(await sinScrollH(page)).toBe(true);
  const caja = await page.locator('#txnK1').boundingBox(), modal = await page.locator('#modal-add-txn .modal').boundingBox();
  expect(caja.x + caja.width).toBeLessThanOrEqual(modal.x + modal.width + 1);
  await page.locator('#txnName').pressSequentially('ub');
  await expect(page.locator('#txnK1Sug .txn-k1-row')).toHaveCount(2);
  expect(await sinScrollH(page)).toBe(true);
  await foto(page, 'sugerencias-390');
});
