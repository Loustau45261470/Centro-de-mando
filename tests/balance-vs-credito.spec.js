// Balance vs crédito: una compra con tarjeta con cuotas ya pagadas se puede abrir para cambiar cuándo cuenta en el balance
// (bloque «Balance»: descripción, categoría, desde qué mes y en cuántos meses) sin tocar nada de la tarjeta (bloque «Tarjeta»:
// monto, tarjeta, fecha, cuotas, descuento o reintegro, bloqueado con el motivo). Caso real: regalos ya pagados que se quieren
// contar en otro mes. Cifras ficticias; todo mockeado. "Hoy" se fija pisando getActiveDate().
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirTarjetas, cerrarTarjetas } = require('./support/tarjetas-ui');

const HOY = '2026-11-15';
const VISA = { id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' };
// Del 20/09 en 3 cuotas: vencen 10/10, 10/11 (ya pagadas solas al 15/11) y 10/12.
const REGALO = { id: 'r1', cardId: 'vis', date: '2026-09-20', amount: 90000, mode: 'nowInst', installments: 3, name: 'Regalo', category: '' };
// Del 10/11: vence el 10/12, todavía nada pagado.
const NUEVA = { id: 'n1', cardId: 'vis', date: '2026-11-10', amount: 40000, mode: 'now1', name: 'Libro', category: '' };

async function preparar(page, { compras = [REGALO], reintegro = false } = {}) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, card, compras, reintegro }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' },
      { id: 'efe', name: 'Efectivo', type: 'cash', balance: 50000, currency: 'ARS', icon: '💵' },
    ];
    S.cards = [{ ...card }]; S.cardDues = []; S.transactions = []; S.moves = []; S.cardPayments = [];
    S.cardCharges = compras.map((c) => ({ ...c }));
    if (reintegro) {   // 25% de reintegro a Efectivo, como lo deja el alta
      const ch = S.cardCharges[0];
      ch.refund = { pct: 25, amount: 22500, accountId: 'efe', txnId: '' };
      _addRefund(ch, ch.name, ch.date);
    }
    renderFinanzasTab();   // paga solos los vencimientos ya llegados (10/10 y 10/11)
  }, { hoy: HOY, card: VISA, compras, reintegro });
}
// Todo lo de la tarjeta y la plata: tiene que quedar idéntico al cambiar solo el Balance.
const foto = (page) => page.evaluate(() => JSON.stringify({
  usado: S.cards.map((c) => cardUsed(c)),
  pendiente: S.cards.map((c) => CMTarjetas.pendingDues(c, S.cardCharges, '1900-01-01', '2999-12-31', S.cardDues, S.cardPayments)),
  saldos: S.accounts.map((a) => [a.id, a.balance]),
  pagos: S.cardPayments,
  reintegros: S.transactions.filter((t) => t.refundOf),
}));
const gastoMes = (page, mk) => page.evaluate((m) => S.transactions.filter((t) => t.cardChargeId && t.date.slice(0, 7) === m).reduce((s, t) => s + t.amount, 0), mk);
async function abrirCompra(page, id) {
  await abrirTarjetas(page, 'compras');
  await page.locator(`.cc-chg[data-charge-id="${id}"] button[aria-label="Editar compra"]`).click();
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
  await expect(page.locator('#txnModalTitle')).toHaveText('Editar compra');
}
async function moverBalance(page, { mes, meses }) {
  await page.selectOption('#ccChFrom', 'pick');
  await page.fill('#ccChFromMes', mes);
  await page.fill('#ccChMonths', String(meses));
}
async function guardar(page) {
  await page.click('#txnSaveBtn');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
}

for (const ancho of [1280, 390]) {
  test.describe(`balance vs crédito (${ancho})`, () => {
    test.use({ viewport: { width: ancho, height: 900 } });

    test('(a)(b) una compra con 2 de 3 cuotas pagadas se abre en dos bloques; lo de la tarjeta queda bloqueado con el motivo', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page);
      expect(await page.evaluate(() => S.cardPayments.map((p) => p.key))).toEqual(['auto:vis:2026-10-10', 'auto:vis:2026-11-10']);
      await abrirCompra(page, 'r1');
      await expect(page.locator('#txnBlkBal')).toBeVisible();
      await expect(page.locator('#txnBlkBal')).toHaveText('Balance');
      await expect(page.locator('#txnBlkCard')).toBeVisible();
      await expect(page.locator('#txnBlkCard')).toHaveText('Tarjeta');
      await expect(page.locator('#txnCardLock')).toBeVisible();
      await expect(page.locator('#txnCardLock')).toContainText('Ya pagaste 2 cuotas de esta compra');
      await expect(page.locator('#txnCardLock')).toContainText('deshacé esos pagos en Tarjetas → Pagos');
      for (const id of ['#txnAccount', '#txnAmount', '#ccChDate', '#ccChMode', '#ccChInst']) await expect(page.locator(id), id).toBeDisabled();
      await expect(page.locator('#txnDiscount button').first()).toBeDisabled();
      for (const id of ['#txnName', '#txnCategory', '#ccChMonths', '#ccChFrom']) await expect(page.locator(id), id).toBeEnabled();
      await expect(page.locator('#ccChFrom option[value="cur"]')).toHaveText('El mes de la compra');
      // 390: el formulario no se sale de la pantalla
      const desborde = await page.evaluate(() => { const m = document.querySelector('#modal-add-txn .modal'); return m.scrollWidth - m.clientWidth; });
      expect(desborde).toBeLessThanOrEqual(1);
      expect(consoleErrors).toEqual([]);
    });

    test('(c)(e) cambiar desde qué mes, en cuántos meses y la categoría: el balance se mueve y la tarjeta y las cuentas quedan idénticas', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page);
      const antes = await foto(page);
      expect(await gastoMes(page, '2026-09')).toBe(90000);
      expect(await gastoMes(page, '2026-10')).toBe(0);
      await abrirCompra(page, 'r1');
      const cat = await page.locator('#txnCategory option').nth(1).getAttribute('value');
      await page.selectOption('#txnCategory', cat);
      await moverBalance(page, { mes: '2026-10', meses: 2 });
      await guardar(page);
      await expect(page.locator('#toast')).toContainText('cambió cuándo cuenta en el balance');
      expect(await foto(page)).toBe(antes);
      expect(await gastoMes(page, '2026-09')).toBe(0);
      expect(await gastoMes(page, '2026-10')).toBe(45000);
      expect(await gastoMes(page, '2026-11')).toBe(45000);
      expect(await page.evaluate(() => S.cardCharges[0])).toMatchObject({ category: cat, installments: 3, consumeMonths: 2, consumeFrom: '2026-10', amount: 90000, date: '2026-09-20' });
      // Chip en la lista de movimientos de octubre
      await cerrarTarjetas(page);
      await page.evaluate(() => { txnActiveMonth = '2026-10'; openHistorialOverlay(); });
      const chip = page.locator('#activityList .activity-row', { hasText: 'Regalo' }).locator('.act-amount .disc-tag', { hasText: 'cuenta oct–nov' });
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute('aria-label', 'El gasto de esta compra se reparte de octubre 2026 a noviembre 2026');
      await page.keyboard.press('Escape');
      // Reabrir: el bloque Balance muestra lo guardado
      await abrirCompra(page, 'r1');
      await expect(page.locator('#ccChFrom')).toHaveValue('pick');
      await expect(page.locator('#ccChFromMes')).toHaveValue('2026-10');
      await expect(page.locator('#ccChMonths')).toHaveValue('2');
      await expect(page.locator('#ccChInst')).toHaveValue('3');
      expect(consoleErrors).toEqual([]);
    });

    test('(d) una compra sin cuotas pagadas se sigue editando entera', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, { compras: [REGALO, NUEVA] });
      await abrirCompra(page, 'n1');
      await expect(page.locator('#txnCardLock')).toBeHidden();
      await expect(page.locator('#txnAmount')).toBeEnabled();
      await page.fill('#txnAmount', '55000');
      await guardar(page);
      expect(await page.evaluate(() => S.cardCharges.find((c) => c.id === 'n1').amount)).toBe(55000);
      expect(consoleErrors).toEqual([]);
    });

    test('(f) compra pagada con reintegro: cambiar solo el mes no toca el ingreso rf:<id> ni las cuentas', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, { reintegro: true });
      const rf = await page.evaluate(() => JSON.stringify(S.transactions.find((t) => t.id === 'rf:r1')));
      expect(rf).toContain('"amount":22500');
      const antes = await foto(page);
      await abrirCompra(page, 'r1');
      await expect(page.locator('#txnCardLock')).toBeVisible();
      await moverBalance(page, { mes: '2026-11', meses: 1 });
      await guardar(page);
      expect(await page.evaluate(() => JSON.stringify(S.transactions.find((t) => t.id === 'rf:r1')))).toBe(rf);
      expect(await foto(page)).toBe(antes);
      expect(await gastoMes(page, '2026-09')).toBe(0);
      expect(await gastoMes(page, '2026-11')).toBe(90000);
      expect(consoleErrors).toEqual([]);
    });
  });
}
