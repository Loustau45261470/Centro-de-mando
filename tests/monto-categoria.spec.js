// «Registrar movimiento»: la barra de luces bajo el monto dice cuánto pesa ESTE gasto en SU categoría del mes de su fecha,
// sumado a lo que ya se gastó ahí (luces tenues = ya usado, fuertes = esta compra, rojas = lo que se pasa del plan).
// Sin plan para la categoría: lo mismo sobre el total del mes. Una compra con tarjeta suma lo mismo que va a sumar el resumen
// de presupuesto al guardarla (la parte del mes, neta de reintegro). Datos inventados, solo en memoria.
'use strict';
const { test, expect } = require('./support/fixtures');
const { cerrarTarjetas, abrirCompraDesdeMovimientos, llenarCompra, guardarCompra } = require('./support/tarjetas-ui');

const HOY = '2026-10-27';

// Plan de octubre: Mascota 100.000 y Amigos 100.000 (total 200.000). Noviembre: Mascota 50.000.
async function preparar(page, { gastos = [], extra } = {}) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, gastos, extra }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [{ id: 'efe', name: 'Efectivo', type: 'cash', balance: 500000, currency: 'ARS', icon: '💵' }];
    S.cards = [{ id: 'nar', name: 'Naranja', limit: 5000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: '' }];
    S.cardCharges = []; S.cardPayments = []; S.cardDues = []; S.moves = []; S.purchaseFunds = []; S.purchaseFundLog = {};
    S.transactions = gastos.map((g, i) => ({ id: 'g' + i, date: g.date || '2026-10-05', name: 'Gasto ' + i, type: 'expense', amount: g.amount, currency: 'ARS', accountId: '', category: g.cat }));
    S.budgets = {
      '2026-10': { fixed: [], reserved: [{ id: 'r1', name: 'Mascota', category: 'pet', amount: 100000 }, { id: 'r2', name: 'Amigos', category: 'friends', amount: 100000 }], seasonal: [] },
      '2026-11': { fixed: [], reserved: [{ id: 'r3', name: 'Mascota', category: 'pet', amount: 50000 }], seasonal: [] },
    };
    const n = new Date();
    txnActiveMonth = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;   // el gasto común usa el mes real
    if (extra) (0, eval)(extra);
    renderFinanzasTab();
  }, { hoy: HOY, gastos, extra });
}

const nota = (p) => p.locator('#txnPrint .txn-print-note');
const luces = (p, sel) => p.locator('#txnPrint .txn-print-led i' + sel);
async function abrirGasto(p) {
  await cerrarTarjetas(p);
  await p.click('#activity-card button:has-text("+ Movimiento")');
  await expect(p.locator('#modal-add-txn')).toHaveClass(/open/);
  await p.selectOption('#txnType', 'expense');
}
async function gasto(p, { monto, cat }) {
  await abrirGasto(p);
  await p.selectOption('#txnCategory', cat);
  await p.fill('#txnAmount', String(monto));
}
const filaResumen = (p, label) => p.locator('#budgetSummaryBody .bsum-cat', { hasText: label }).locator('.bsum-cat-val');

test.describe('monto: barra por categoría y acumulada', () => {
  test.use({ locale: 'es-AR' });

  test('a) categoría con plan: ya usado en tenue y esta compra en fuerte', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p, { gastos: [{ amount: 40000, cat: 'pet' }] });
    await gasto(p, { monto: 11000, cat: 'pet' });
    await expect(nota(p)).toHaveText('Mascota: ya usaste 40 % · con este gasto 51 %');
    await expect(luces(p, '.u')).toHaveCount(8);      // 40 % de 20 luces
    await expect(luces(p, '.on')).toHaveCount(2);     // hasta 51 % = 10 luces
    await expect(luces(p, '.r')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('b) si lo acumulado pasa el plan: luces rojas y cuánto se pasa', async ({ cmPage: p }) => {
    await preparar(p, { gastos: [{ amount: 90000, cat: 'pet' }] });
    await gasto(p, { monto: 20000, cat: 'pet' });
    await expect(nota(p)).toHaveText(/^Mascota: ya usaste 90 % · con este gasto 110 % · te pasás por \$\s?10\.000$/);
    await expect(luces(p, '.u')).toHaveCount(16);
    await expect(luces(p, '.on')).toHaveCount(4);
    await expect(luces(p, '.r')).toHaveCount(2);      // la parte que excede el plan
    if (process.env.SHOTS_DIR) await p.locator('#modal-add-txn .modal').screenshot({ path: process.env.SHOTS_DIR + '/pasa-' + (await p.evaluate(() => innerWidth)) + '.png' });
  });

  test('c) categoría sin plan: se mide sobre el total del mes, también acumulado', async ({ cmPage: p }) => {
    await preparar(p, { gastos: [{ amount: 40000, cat: 'pet' }, { amount: 30000, cat: 'friends' }, { amount: 5000, cat: 'home' }] });
    await gasto(p, { monto: 20000, cat: 'home' });
    // total 200.000; ya gastado 75.000 (37,5 % → 38 %); con esta compra 95.000 → 48 %
    await expect(nota(p)).toHaveText('Sin plan para Hogar / Insumos · del total del mes: ya usaste 38 % · con este gasto 48 %');
    await expect(luces(p, '.u')).toHaveCount(8);
    await expect(luces(p, '.on')).toHaveCount(2);
  });

  test('d) al editar una compra, lo que ella ya sumaba no se cuenta dos veces', async ({ cmPage: p }) => {
    await preparar(p, { gastos: [{ amount: 40000, cat: 'pet' }] });
    await abrirCompraDesdeMovimientos(p);
    await llenarCompra(p, { fecha: '2026-10-15', monto: 30000, nombre: 'Veterinaria', categoria: 'pet' });
    await guardarCompra(p);
    expect(await p.evaluate(() => _budgetCatMonth('2026-10').realByCat.pet)).toBe(70000);
    await p.evaluate(() => openEditCardCharge(S.cardCharges[0].id));
    await expect(p.locator('#modal-add-txn')).toHaveClass(/open/);
    await expect(nota(p)).toHaveText('Mascota: ya usaste 40 % · con este gasto 70 %');   // no 70 % → 100 %
    await p.fill('#txnAmount', '40000');
    await expect(nota(p)).toHaveText('Mascota: ya usaste 40 % · con este gasto 80 %');
  });

  test('e) cambiar la fecha a otro mes o la categoría cambia el cálculo, sin animar', async ({ cmPage: p }) => {
    // Seguro en 3 meses desde octubre: 10.000 en octubre y 10.000 comprometidos en noviembre (Mascota).
    await preparar(p, {
      gastos: [{ amount: 30000, cat: 'pet' }],
      extra: `S.cardCharges.push({ id: 'c0', cardId: 'nar', date: '2026-10-20', amount: 30000, mode: 'deferred', installments: 3, consumeMonths: 3, category: 'pet', name: 'Seguro' }); materializeCardExpenses();`,
    });
    await abrirCompraDesdeMovimientos(p);
    await llenarCompra(p, { fecha: '2026-10-10', monto: 12000, nombre: 'Peluquería', categoria: 'pet' });
    await expect(nota(p)).toHaveText('Mascota: ya usaste 40 % · con este gasto 52 %');
    await p.evaluate(() => { document.querySelector('#txnPrint .txn-print-ch')._marca = 1; });   // cambiar fecha o categoría no repinta los dígitos (no hay nada que caiga)
    await p.fill('#ccChDate', '2026-11-05');
    await expect(nota(p)).toHaveText('Mascota: ya usaste 20 % · con este gasto 44 %');   // plan de noviembre: 50.000; ya hay 10.000 comprometidos
    await expect(luces(p, '.u')).toHaveCount(4);
    await p.selectOption('#txnCategory', 'friends');
    await expect(nota(p)).toHaveText(/^Sin plan para Amigos · del total del mes:/);        // noviembre no tiene plan de Amigos: total 50.000
    expect(await p.evaluate(() => document.querySelector('#txnPrint .txn-print-ch')._marca)).toBe(1);
  });

  test('f) compra con tarjeta en cuotas: lo que muestra es lo que suma el resumen al guardar', async ({ cmPage: p }) => {
    await preparar(p, { gastos: [{ amount: 40000, cat: 'pet' }] });
    // 1) uso diferido en 3 meses: al mes de la compra entra solo 1/3
    await abrirCompraDesdeMovimientos(p);
    await llenarCompra(p, { fecha: '2026-10-15', monto: 60000, nombre: 'Seguro anual', categoria: 'pet', modo: 'deferred', cuotas: 3, meses: 3 });
    await expect(nota(p)).toHaveText(/^Mascota: ya usaste 40 % · con este gasto 60 % · cuota de este mes: \$\s?20\.000$/);
    await guardarCompra(p);
    await expect(filaResumen(p, 'Mascota')).toHaveText('60 %');
    // 2) en cuotas con uso inmediato: la compra entera cuenta en el mes
    await abrirCompraDesdeMovimientos(p);
    await llenarCompra(p, { fecha: '2026-10-16', monto: 30000, nombre: 'Collar', categoria: 'pet', modo: 'nowInst', cuotas: 6 });
    await expect(nota(p)).toHaveText('Mascota: ya usaste 60 % · con este gasto 90 %');
    await guardarCompra(p);
    await expect(filaResumen(p, 'Mascota')).toHaveText('90 %');
  });

  test('f2) compra con tarjeta con reintegro: suma lo mismo que el resumen, neta del reintegro', async ({ cmPage: p }) => {
    await preparar(p, { gastos: [] });
    await abrirCompraDesdeMovimientos(p);
    await llenarCompra(p, { fecha: '2026-10-15', monto: 40000, nombre: 'Alimento', categoria: 'pet', modo: 'nowInst', cuotas: 3 });
    await p.locator('#txnDiscount').getByRole('radio', { name: '25%', exact: true }).click();
    await p.locator('#txnDiscKind').getByRole('radio', { name: 'Reintegro a una cuenta', exact: true }).click();
    await p.selectOption('#txnRefundAcc', 'efe');
    await expect(nota(p)).toHaveText('Mascota: ya usaste 0 % · con este gasto 30 %');   // 40.000 − 10.000 de reintegro
    await guardarCompra(p);
    await expect(filaResumen(p, 'Mascota')).toHaveText('30 %');
  });

  test('g) ingreso, otra moneda o monto vacío: sin barra', async ({ cmPage: p }) => {
    await preparar(p, { gastos: [{ amount: 40000, cat: 'pet' }] });
    await gasto(p, { monto: 11000, cat: 'pet' });
    await expect(p.locator('#txnPrint .txn-print-led')).toBeVisible();
    await p.fill('#txnAmount', '');
    await expect(p.locator('#txnPrint .txn-print-led')).toBeHidden();
    await expect(nota(p)).toHaveText('');
    await p.fill('#txnAmount', '11000');
    await p.selectOption('#txnCurrency', 'USD');
    await expect(p.locator('#txnPrint .txn-print-led')).toBeHidden();
    await p.selectOption('#txnCurrency', 'ARS');
    await expect(p.locator('#txnPrint .txn-print-led')).toBeVisible();
    await p.selectOption('#txnType', 'income');
    await expect(p.locator('#txnPrint .txn-print-led')).toBeHidden();
  });
});
