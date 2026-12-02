// Tarjeta con "Usado" negativo: (A) el form de editar muestra y guarda lo que se debe HOY, no la apertura;
// (B) una compra cuyo vencimiento ya pasó pide confirmación antes de guardarse (se pagaría sola al instante).
// Cifras ficticias; todo mockeado.
'use strict';
const { test, expect } = require('./support/fixtures');
const { cerrarTarjetas, abrirCompraDesdeMovimientos, llenarCompra } = require('./support/tarjetas-ui');

const HOY = '2026-12-01';

async function preparar(page) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate((hoy) => {
    window.getActiveDate = () => hoy;
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 500000, currency: 'ARS', icon: '🏦' }];
    S.cards = [{ id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 5, dueDay: 10, openingUsed: 198737, payAccountId: 'uala' }];
    S.transactions = []; S.moves = []; S.cardDues = [];
    S.cardCharges = [{ id: 'c1', cardId: 'nar', date: '2026-11-20', amount: 40900, mode: 'now1', name: 'Previa' }];
    S.cardPayments = [{ id: 'p1', key: 'manual:p1', cardId: 'nar', date: '2026-11-25', amount: 211650 }];
    txnActiveMonth = hoy.slice(0, 7);
    renderFinanzasTab();
  }, HOY);
}

const usado = (p) => p.evaluate(() => cardUsed(S.cards[0]));
const apertura = (p) => p.evaluate(() => S.cards[0].openingUsed);
async function editarTarjeta(p, { usado: u, limite }) {
  await p.evaluate(() => openCardModal('nar'));
  if (limite !== undefined) await p.fill('#cardLimit', String(limite));
  if (u !== undefined) await p.fill('#cardOpeningUsed', String(u));
  await p.evaluate(() => saveCard());
}

test('A1) editar muestra lo que se debe hoy y escribir 60000 deja el usado en 60000', async ({ cmPage }) => {
  await preparar(cmPage);
  expect(await usado(cmPage)).toBe(27987);
  await cmPage.evaluate(() => openCardModal('nar'));
  await expect(cmPage.locator('#cardOpeningUsed')).toHaveValue('27987');
  await expect(cmPage.locator('#cardOpeningUsedLabel')).toHaveText('Lo que debés hoy en esta tarjeta');
  await expect(cmPage.locator('#cardOpeningUsedHelp')).toBeVisible();
  await cmPage.evaluate(() => closeModal('modal-card'));
  await editarTarjeta(cmPage, { usado: 60000 });
  expect(await usado(cmPage)).toBe(60000);
  expect(await apertura(cmPage)).toBe(198737 + 60000 - 27987);
});

test('A2) editar solo el límite no mueve openingUsed (ni con usado negativo)', async ({ cmPage }) => {
  await preparar(cmPage);
  await editarTarjeta(cmPage, { limite: 900000 });
  expect(await apertura(cmPage)).toBe(198737);
  await cmPage.evaluate(() => { S.cards[0].openingUsed = 10; });
  expect(await usado(cmPage)).toBe(-170740);
  await editarTarjeta(cmPage, { limite: 800000 });
  expect(await apertura(cmPage)).toBe(10);
  expect(await cmPage.evaluate(() => S.cards[0].limit)).toBe(800000);
  await expect(cmPage.locator('#cardErr')).toHaveText('');
});

test('A3) un usado negativo se corrige escribiendo el valor real, y tarjeta nueva sigue igual', async ({ cmPage }) => {
  await preparar(cmPage);
  await cmPage.evaluate(() => { S.cards[0].openingUsed = 0; });
  expect(await usado(cmPage)).toBe(-170750);
  await editarTarjeta(cmPage, { usado: 60000 });
  expect(await usado(cmPage)).toBe(60000);
  expect(await apertura(cmPage)).toBe(230750);
  // nueva: el valor es la apertura y no admite negativos
  await cmPage.evaluate(() => openCardModal());
  await cmPage.fill('#cardName', 'Nueva'); await cmPage.fill('#cardLimit', '1000');
  await cmPage.fill('#cardCloseDay', '5'); await cmPage.fill('#cardDueDay', '10');
  await cmPage.fill('#cardOpeningUsed', '-5');
  await cmPage.evaluate(() => saveCard());
  await expect(cmPage.locator('#cardErr')).toContainText('no puede ser negativo');
  await cmPage.fill('#cardOpeningUsed', '300');
  await cmPage.evaluate(() => saveCard());
  expect(await cmPage.evaluate(() => S.cards.find((c) => c.name === 'Nueva').openingUsed)).toBe(300);
});

async function intentarCompra(page, fecha, decision) {
  const msgs = [];
  page.on('dialog', (d) => { msgs.push(d.message()); decision === 'ok' ? d.accept() : d.dismiss(); });
  await abrirCompraDesdeMovimientos(page);
  await llenarCompra(page, { monto: 32000, nombre: 'Compra', fecha });
  await page.click('#modal-add-txn .btn-primary');
  await page.waitForTimeout(300);
  return msgs;
}
const nCompras = (p) => p.evaluate(() => S.cardCharges.filter((c) => c.name === 'Compra').length);
const saldo = (p) => p.evaluate(() => S.accounts[0].balance);

test('B1) compra con vencimiento ya pasado pregunta; cancelar no guarda y deja el form abierto', async ({ cmPage }) => {
  await preparar(cmPage);
  const msgs = await intentarCompra(cmPage, '2026-11-01', 'cancel');
  expect(msgs).toHaveLength(1);
  expect(msgs[0]).toContain('10/11/2026');
  expect(msgs[0]).toContain('32.000');
  expect(msgs[0]).toContain('Ualá');
  expect(await nCompras(cmPage)).toBe(0);
  expect(await saldo(cmPage)).toBe(500000);
  await expect(cmPage.locator('#modal-add-txn')).toHaveClass(/open/);
  await expect(cmPage.locator('#ccChDate')).toHaveValue('2026-11-01');
});

test('B2) aceptar guarda y se paga sola', async ({ cmPage }) => {
  await preparar(cmPage);
  const msgs = await intentarCompra(cmPage, '2026-11-01', 'ok');
  expect(msgs).toHaveLength(1);
  expect(await nCompras(cmPage)).toBe(1);
  expect(await saldo(cmPage)).toBe(468000);
});

test('B3) una compra normal de hoy NO pregunta', async ({ cmPage }) => {
  await preparar(cmPage);
  const msgs = await intentarCompra(cmPage, HOY, 'cancel');
  expect(msgs).toHaveLength(0);
  expect(await nCompras(cmPage)).toBe(1);
  expect(await saldo(cmPage)).toBe(500000);
});

test('B4) editar una compra moviendo la fecha a un vencimiento pasado pregunta; sin cambiar fecha no', async ({ cmPage }) => {
  await preparar(cmPage);
  // Sin el pago a mano de $211.650: ese pago cubre el resumen del 10/12, y una compra ya cubierta no se edita (pagos-tarjeta.spec.js).
  await cmPage.evaluate(() => { S.cardPayments = []; renderFinanzasTab(); });
  await intentarCompra(cmPage, HOY, 'cancel');
  const msgs = [];
  cmPage.removeAllListeners('dialog');
  cmPage.on('dialog', (d) => { msgs.push(d.message()); d.dismiss(); });
  const id = await cmPage.evaluate(() => S.cardCharges.find((c) => c.name === 'Compra').id);
  await cmPage.evaluate((i) => openEditCardCharge(i), id);
  await cmPage.click('#modal-add-txn .btn-primary');   // sin tocar la fecha
  await expect(cmPage.locator('#modal-add-txn')).not.toHaveClass(/open/);
  expect(msgs).toHaveLength(0);
  await cmPage.evaluate((i) => openEditCardCharge(i), id);
  await cmPage.fill('#ccChDate', '2026-11-01');
  await cmPage.click('#modal-add-txn .btn-primary');
  await cmPage.waitForTimeout(300);
  expect(msgs).toHaveLength(1);
  await expect(cmPage.locator('#modal-add-txn')).toHaveClass(/open/);
  expect(await cmPage.evaluate((i) => S.cardCharges.find((c) => c.id === i).date, id)).toBe(HOY);
});

// Caso real: tarjeta con arranque (resetAt) y compra fechada ANTES del arranque pero registrada después → el motor la cuenta por el
// momento de registro y su vencimiento (posterior al arranque) se pagaría solo. La simulación tiene que usar un id real.
test('B5) con arranque, una compra de fecha anterior al arranque también pregunta', async ({ cmPage }) => {
  await preparar(cmPage);
  await cmPage.evaluate(() => { Object.assign(S.cards[0], { resetAt: Date.UTC(2026, 10, 5, 12), resetDay: '2026-11-05' }); S.cardCharges = []; S.cardPayments = []; window.uid = ((o) => () => (Date.UTC(2026, 11, 1, 12)).toString(36) + o().slice(-4))(uid); });
  const msgs = await intentarCompra(cmPage, '2026-11-01', 'cancel');
  expect(msgs).toHaveLength(1);
  expect(await nCompras(cmPage)).toBe(0);
  expect(await saldo(cmPage)).toBe(500000);
});

test('A4) dejar vacío lo que debés al editar no cambia nada', async ({ cmPage }) => {
  await preparar(cmPage);
  await editarTarjeta(cmPage, { usado: '', limite: 900000 });
  expect(await apertura(cmPage)).toBe(198737);
  expect(await usado(cmPage)).toBe(27987);
});
