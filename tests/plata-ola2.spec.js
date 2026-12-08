// Ola 2 de la auditoría de plata: elegir la cuenta de pago de una tarjeta pregunta antes de cobrar vencimientos pasados;
// editar una cuenta no pisa el saldo; montos <= 0 o de otra moneda no se guardan; la casilla de Cuotas confirma con el
// total real del resumen; no se borra una tarjeta con deuda ni una cuenta en uso; y el aviso de la card Crédito cuando lo que
// debés en una tarjeta no cuadra. Cifras ficticias; todo mockeado. "Hoy" se fija pisando getActiveDate().
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirTarjetas, cerrarTarjetas } = require('./support/tarjetas-ui');

const HOY = '2026-12-01';
const RESET = Date.UTC(2026, 10, 5, 12);   // arranque 05/11/2026
const id = (ms) => ms.toString(36) + 'abcd';
const VISA = { id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0 };   // sin cuenta de pago ni arranque
const CUOTAS = { id: 'c1', cardId: 'vis', date: '2026-08-20', amount: 120000, mode: 'nowInst', installments: 4, name: 'Bicicleta' };   // vence 10/09, 10/10, 10/11 y 10/12

async function preparar(page, { cards = [VISA], compras = [], pagos = [], dues = [] } = {}) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, cards, compras, pagos, dues }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' },
      { id: 'efe', name: 'Efectivo', type: 'cash', balance: 0, currency: 'ARS', icon: '💵' },
    ];
    S.cards = cards.map((c) => ({ ...c }));
    S.cardDues = dues.map((d) => ({ ...d }));
    S.transactions = []; S.moves = [];
    S.cardCharges = compras.map((c) => ({ category: '', ...c }));
    S.cardPayments = pagos.map((p) => ({ ...p }));
    renderFinanzasTab();
  }, { hoy: HOY, cards, compras, pagos, dues });
}
const saldo = (p, i = 'uala') => p.evaluate((x) => S.accounts.find((a) => a.id === x).balance, i);
const fila = (p, name) => p.locator('#tj-pane-tarjetas .cc-row', { hasText: name });
async function elegirCuentaDePago(page, cuenta) {
  await abrirTarjetas(page, 'tarjetas');
  await fila(page, 'Visa').locator('button[aria-label="Editar tarjeta"]').click();
  await expect(page.locator('#modal-card')).toHaveClass(/open/);
  await page.selectOption('#cardPayAccount', cuenta);
  await page.click('#modal-card button:has-text("Guardar")');
  await expect(page.locator('#modal-card')).not.toHaveClass(/open/);
}

test('cuenta de pago: pregunta antes de cobrar vencimientos pasados; «no» los deja vencidos sin cobrar y no vuelve a preguntar', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page, { compras: [CUOTAS] });
  const msgs = [];
  page.on('dialog', (d) => { msgs.push(d.message()); d.dismiss(); });
  await elegirCuentaDePago(page, 'uala');
  expect(msgs).toHaveLength(1);
  for (const t of ['10/09/2026: $30.000', '10/10/2026: $30.000', '10/11/2026: $30.000', 'Total: $90.000', '"Ualá"']) expect(msgs[0]).toContain(t);
  expect(await saldo(page)).toBe(1000000);
  expect(await page.evaluate(() => S.cards[0].payAccountId)).toBe('uala');
  await page.click('#tj-tab-calendario');
  await expect(page.locator('#tj-pane-calendario .cc-due-venc')).toHaveCount(3);
  await expect(page.locator('#tj-pane-calendario .cc-due-venc').first()).toContainText('Vencido el 10/09 sin pagar');
  // La lista Pagos lo cuenta como no cobrado (sin Deshacer).
  await page.click('#tj-tab-tarjetas');
  const d = fila(page, 'Visa').locator('details.cc-pays');
  await d.locator('summary').click();
  await expect(d.locator('.cc-pay', { hasText: 'No cobrado' })).toHaveCount(3);
  await expect(d.locator('.cc-pay-undo')).toHaveCount(0);
  // Volver a guardar la tarjeta no pregunta de nuevo ni cobra.
  await elegirCuentaDePago(page, 'uala');
  await page.evaluate(() => renderFinanzasTab());
  expect(msgs).toHaveLength(1);
  expect(await saldo(page)).toBe(1000000);
  expect(consoleErrors).toEqual([]);
});

test('cuenta de pago: «sí» cobra los vencimientos pasados', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page, { compras: [CUOTAS] });
  page.once('dialog', (d) => d.accept());
  await elegirCuentaDePago(page, 'uala');
  expect(await saldo(page)).toBe(910000);
  expect(consoleErrors).toEqual([]);
});

test('editar una cuenta: guardar solo el nombre no pisa un saldo que cambió con la ventana abierta; vacío no lo deja en 0', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page);
  await page.locator('#accountList .account-row', { hasText: 'Ualá' }).locator('.icon-btn').first().click();
  await expect(page.locator('#modal-edit-account')).toHaveClass(/open/);
  await page.evaluate(() => { S.accounts[0].balance = 800000; });   // entró un pago mientras la ventana estaba abierta
  await page.fill('#editAccName', 'Ualá sueldo');
  await page.click('#modal-edit-account button:has-text("Guardar")');
  expect(await saldo(page)).toBe(800000);
  await page.evaluate(() => openEditAccount('uala'));
  await page.fill('#editAccBalance', '');
  await page.click('#modal-edit-account button:has-text("Guardar")');
  expect(await saldo(page)).toBe(800000);
  expect(consoleErrors).toEqual([]);
});

test('movimientos: monto negativo o en otra moneda que la cuenta no se guardan', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page);
  for (const [monto, moneda, aviso] of [['-5000', 'ARS', 'El monto tiene que ser mayor a 0'], ['50', 'USD', 'es una cuenta en ARS']]) {
    await page.click('#activity-card button:has-text("+ Movimiento")');
    await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
    await page.selectOption('#txnType', 'expense');
    await page.fill('#txnName', 'Prueba');
    await page.fill('#txnAmount', monto);
    await page.selectOption('#txnCurrency', moneda);
    await page.selectOption('#txnAccount', 'uala');
    await page.click('#modal-add-txn button:has-text("Registrar")');
    await expect(page.locator('#toast')).toContainText(aviso);
    await page.evaluate(() => closeModal('modal-add-txn'));
  }
  expect(await page.evaluate(() => S.transactions.length)).toBe(0);
  expect(await saldo(page)).toBe(1000000);
  expect(consoleErrors).toEqual([]);
});

test('Cuotas: la casilla confirma con el total del resumen (con otras compras) y «no» no paga', async ({ cmPage: page, consoleErrors }) => {
  const cards = [{ ...VISA, payAccountId: 'uala' }];
  const compras = [{ id: 'q1', cardId: 'vis', date: '2026-11-20', amount: 36000, mode: 'nowInst', installments: 6, name: 'Auriculares' },
    { id: 'q2', cardId: 'vis', date: '2026-11-21', amount: 396000, mode: 'now1', name: 'Notebook' }];
  await preparar(page, { cards, compras });
  await page.locator('#ccCuotasOpen').click();
  await expect(page.locator('#ov-cuotas')).toHaveClass(/show/);
  let msg = '';
  page.once('dialog', (d) => { msg = d.message(); d.dismiss(); });
  await page.locator('.cq-row[data-charge-id="q1"] .cq-ck').click();
  expect(msg).toContain('Se descuentan $402.000 de "Ualá"');
  expect(msg).toContain('no es solo esta cuota ($6.000)');
  expect(msg).toContain('$396.000 de otras compras');
  expect(await saldo(page)).toBe(1000000);
  page.once('dialog', (d) => d.accept());
  await page.locator('.cq-row[data-charge-id="q1"] .cq-ck').click();
  expect(await saldo(page)).toBe(598000);
  await expect(page.locator('.cq-row[data-charge-id="q1"] .cq-ck')).toHaveAttribute('aria-checked', 'true');
  expect(consoleErrors).toEqual([]);
});

test('no se borra una tarjeta con deuda ni la cuenta de pago de una tarjeta; dice qué falta', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page, { cards: [{ ...VISA, openingUsed: 75000, payAccountId: 'uala' }] });
  await abrirTarjetas(page, 'tarjetas');
  await fila(page, 'Visa').locator('button[aria-label="Eliminar tarjeta"]').click();
  await expect(page.locator('#toast')).toContainText('todavía debés $75.000');
  expect(await page.evaluate(() => S.cards.length)).toBe(1);
  await cerrarTarjetas(page);
  await page.locator('#accountList .account-row', { hasText: 'Ualá' }).locator('.icon-btn').nth(1).click();
  await expect(page.locator('#toast')).toContainText('es la cuenta de pago de "Visa"');
  await expect(page.locator('#toast')).toContainText('Mover plata');
  expect(await page.evaluate(() => S.accounts.some((a) => a.id === 'uala'))).toBe(true);
  // Una cuenta vacía y sin uso se sigue borrando con confirmación.
  page.once('dialog', (d) => d.accept());
  await page.locator('#accountList .account-row', { hasText: 'Efectivo' }).locator('.icon-btn').nth(1).click();
  expect(await page.evaluate(() => S.accounts.some((a) => a.id === 'efe'))).toBe(false);
  expect(consoleErrors).toEqual([]);
});

test('descuento: arranca en el último tipo usado con esa tarjeta y la vista previa dice qué queda en una línea', async ({ cmPage: page, consoleErrors }) => {
  const MP = { id: 'mp', name: 'Mercado Pago', limit: 500000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' };
  const conReintegro = { id: 'r1', cardId: 'vis', date: '2026-11-20', amount: 10000, mode: 'now1', name: 'Súper', refund: { pct: 25, amount: 2500, accountId: 'uala', txnId: 'rf:r1' } };
  await preparar(page, { cards: [{ ...VISA, payAccountId: 'uala' }, MP], compras: [conReintegro] });
  const elegirPct = async (cardId) => {
    await page.click('#activity-card button:has-text("+ Movimiento")');
    await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
    await page.selectOption('#txnType', 'expense');
    await page.selectOption('#txnAccount', `card:${cardId}`);
    await page.fill('#txnName', 'Compra');
    await page.fill('#txnAmount', '7550');
    await page.locator('#txnDiscount').getByRole('radio', { name: '25%', exact: true }).click();
  };
  const tipo = (n) => page.locator('#txnDiscKind').getByRole('radio', { name: n, exact: true });
  await elegirPct('vis');   // con Visa la última vez fue reintegro
  await expect(tipo('Reintegro a una cuenta')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#txnDiscountPreview')).toHaveText('En la tarjeta: $7.550 · Te devuelven $1.887,50 en Ualá');
  await page.evaluate(() => closeModal('modal-add-txn'));
  await elegirPct('mp');    // Mercado Pago no tiene historial: descuento en el precio
  await expect(tipo('Descuento en el precio')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#txnDiscountPreview')).toHaveText('En la tarjeta: $5.662,50');
  await page.evaluate(() => closeModal('modal-add-txn'));
  expect(consoleErrors).toEqual([]);
});

test('aviso en la card Crédito: nada si cuadra; si lo que debés no coincide con el calendario, la diferencia y qué revisar', async ({ cmPage: page, consoleErrors }) => {
  const card = { ...VISA, openingUsed: 100000, payAccountId: 'uala', resetAt: RESET, resetDay: '2026-11-05' };
  const dues = [{ id: 'cd:vis:2026-12-10', cardId: 'vis', due: '2026-12-10', amount: 100000, setAt: '2026-11-05' }];
  await preparar(page, { cards: [card], dues, compras: [{ id: id(RESET + 6e4), cardId: 'vis', date: '2026-11-20', amount: 30000, mode: 'now1', name: 'Libro' }] });
  await expect(page.locator('#creditBody .cc-check')).toHaveCount(0);
  await page.evaluate(() => { S.cardDues.push({ id: 'x', cardId: 'vis', due: '2027-01-10', amount: 25000 }); renderFinanzasTab(); });
  const av = page.locator('#creditBody .cc-check');
  await expect(av).toHaveCount(1);
  await expect(av).toBeVisible();
  await expect(av).toContainText('Visa: lo que debés ($130.000) no coincide con lo que falta pagar en el calendario ($155.000). Diferencia: $25.000.');
  await abrirTarjetas(page, 'tarjetas');
  await expect(fila(page, 'Visa').locator('.cc-check')).toContainText('Diferencia: $25.000');
  // Las esquinas decorativas del boton ghost (D4: ::before/::after solo con mouse, 4px fuera del boton, invisibles en reposo) inflan scrollWidth sin ser contenido: se apagan para medir solo el contenido real.
  await page.addStyleTag({ content: '.btn-ghost::before,.btn-ghost::after{display:none!important}' });
  const desborde = await page.evaluate(() => {
    const b = document.querySelector('#ov-tarjetas .cm-ov-body');
    return { ov: b.scrollWidth - b.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(desborde.ov).toBeLessThanOrEqual(0);
  expect(desborde.doc).toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});
