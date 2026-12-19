// Compra con tarjeta que se usa más adelante (caso real 19/12/2026: comprada en diciembre, se consume en enero). En el alta,
// «Para cuántos meses rinde» y «Desde qué mes cuenta el gasto» se ven en toda compra que es gasto (antes solo con "uso diferido",
// fuera de la vista y con 3 meses por defecto). La tarjeta no cambia: misma fecha, mismo resumen y vencimiento. Cifras ficticias.
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirCompraDesdeMovimientos, llenarCompra, guardarCompra } = require('./support/tarjetas-ui');

const TJ = { id: 'tg', name: 'Visa', limit: 900000, closeDay: 27, dueDay: 8, openingUsed: 0, payAccountId: 'cta' };
async function preparar(page) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate((card) => {
    window.getActiveDate = () => '2026-12-18';
    S.accounts = [{ id: 'cta', name: 'Banco', type: 'bank', balance: 500000, currency: 'ARS', icon: '🏦' }];
    S.cards = [{ ...card }]; S.transactions = []; S.cardCharges = []; S.cardPayments = []; S.moves = []; S.cardDues = [];
    renderFinanzasTab();
  }, TJ);
}
const cargos = (page) => page.evaluate(() => S.cardCharges);
const vence = (page) => page.evaluate(() => CMTarjetas.pendingDues(S.cards[0], S.cardCharges, '1900-01-01', '2999-12-31', S.cardDues, S.cardPayments)
  .map((d) => [d.statementKey, d.dueDate, d.amount]));
const gastoPorMes = (page) => page.evaluate(() => CMTarjetas.expenseSchedule(S.cardCharges[0]));

test('1 pago: los campos del mes del gasto se ven sin elegir "uso diferido" y arrancan en 1 mes y el mes de la compra', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await abrirCompraDesdeMovimientos(cmPage);
  await llenarCompra(cmPage, { fecha: '2026-12-18', monto: 30000, nombre: 'Carne' });
  await expect(cmPage.locator('#ccChMonthsRow')).toBeVisible();
  await expect(cmPage.locator('#ccChFromRow')).toBeVisible();
  await expect(cmPage.locator('#ccChMonths')).toHaveValue('1');
  await expect(cmPage.locator('#ccChFrom')).toHaveValue('cur');
  expect(consoleErrors).toEqual([]);
});

test('1 pago sin tocar el mes: se guarda igual que siempre (gasto en diciembre)', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirCompraDesdeMovimientos(cmPage);
  await llenarCompra(cmPage, { fecha: '2026-12-18', monto: 30000, nombre: 'Carne' });
  await guardarCompra(cmPage);
  const [ch] = await cargos(cmPage);
  expect(ch).toMatchObject({ date: '2026-12-18', amount: 30000, mode: 'now1' });
  expect(ch.consumeFrom).toBeUndefined();
  expect(await gastoPorMes(cmPage)).toEqual([{ month: '2026-12', amount: 30000 }]);
  expect(await vence(cmPage)).toEqual([['2026-12', '2027-01-08', 30000]]);
});

test('1 pago con «Mes siguiente»: el gasto cuenta en enero y la tarjeta sigue en el resumen de diciembre (vence 08/01)', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirCompraDesdeMovimientos(cmPage);
  await llenarCompra(cmPage, { fecha: '2026-12-18', monto: 30000, nombre: 'Carne' });
  await cmPage.selectOption('#ccChFrom', 'next');
  await expect(cmPage.locator('#ccChPreview')).toContainText('enero 2027');
  await guardarCompra(cmPage);
  const [ch] = await cargos(cmPage);
  expect(ch).toMatchObject({ date: '2026-12-18', amount: 30000, mode: 'deferred', installments: 1, consumeMonths: 1, consumeFrom: '2027-01' });
  expect(await gastoPorMes(cmPage)).toEqual([{ month: '2027-01', amount: 30000 }]);
  expect(await vence(cmPage)).toEqual([['2026-12', '2027-01-08', 30000]]);
});

test('en cuotas con 2 meses desde el siguiente: las cuotas no cambian y el gasto se reparte en enero y febrero', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirCompraDesdeMovimientos(cmPage);
  await llenarCompra(cmPage, { fecha: '2026-12-18', monto: 30000, nombre: 'Carne', modo: 'nowInst', cuotas: 3 });
  await cmPage.fill('#ccChMonths', '2');
  await cmPage.selectOption('#ccChFrom', 'next');
  await guardarCompra(cmPage);
  const [ch] = await cargos(cmPage);
  expect(ch).toMatchObject({ mode: 'deferred', installments: 3, consumeMonths: 2, consumeFrom: '2027-01' });
  expect(await gastoPorMes(cmPage)).toEqual([{ month: '2027-01', amount: 15000 }, { month: '2027-02', amount: 15000 }]);
  expect((await vence(cmPage)).map((v) => v[2])).toEqual([10000, 10000, 10000]);
});

test('"plata de un tercero" y "la cubre otra persona" no muestran los campos del mes del gasto', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirCompraDesdeMovimientos(cmPage);
  await llenarCompra(cmPage, { fecha: '2026-12-18', monto: 30000, nombre: 'X' });
  await cmPage.selectOption('#ccChMode', 'advance');
  await expect(cmPage.locator('#ccChFromRow')).toBeHidden();
  await cmPage.selectOption('#ccChMode', 'now1');
  await expect(cmPage.locator('#ccChFromRow')).toBeVisible();
  await cmPage.check('#ccChCover');
  await expect(cmPage.locator('#ccChFromRow')).toBeHidden();
});
