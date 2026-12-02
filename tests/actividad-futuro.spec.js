// Actividad en un mes FUTURO: las compras con tarjeta y las partes de gastos repartidos de ese mes se ven como vista previa
// («Pendiente»), se pueden abrir para moverlas, suman en el resumen y nunca se guardan en S.transactions.
// Los datos de ejemplo viven solo acá; los meses salen del reloj real de la máquina.
'use strict';
const { test, expect } = require('./support/fixtures');

const MK = (off) => { const d = new Date(); const t = new Date(d.getFullYear(), d.getMonth() + off, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
const TJ = { id: 'tj', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' };
const fila = (page, nombre) => page.locator('#activityList .activity-row', { hasText: nombre });

async function preparar(page, { cargos = [], repartos = [] } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ tj, cargos, repartos }) => {
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' }];
    S.cards = [tj]; S.cardCharges = cargos; S.cardPayments = []; S.cardDues = []; S.transactions = []; S.repartos = repartos; S.moves = [];
    renderFinanzasTab();
  }, { tj: TJ, cargos, repartos });
}
const verMes = (page, m) => page.evaluate((x) => setTxnMonth(x), m);
const cargo = (o) => ({ id: 'c1', cardId: 'tj', date: `${MK(0)}-05`, amount: 60000, name: 'Notebook', category: '', mode: 'deferred', installments: 1, consumeMonths: 1, consumeFrom: MK(1), ...o });

for (const [ancho, alto] of [[390, 844], [1280, 800]]) {
  test.describe(`${ancho}px`, () => {
    test.use({ viewport: { width: ancho, height: alto } });

    test('(a)(e)(f) compra deferred del mes que viene: aparece Pendiente con su monto solo ese mes, suma en el resumen y no toca S.transactions', async ({ cmPage, consoleErrors }) => {
      await preparar(cmPage, { cargos: [cargo()] });
      const antes = await cmPage.evaluate(() => S.transactions.length);
      await verMes(cmPage, MK(0));
      await expect(fila(cmPage, 'Notebook')).toHaveCount(0);
      await verMes(cmPage, MK(1));
      const f = fila(cmPage, 'Notebook');
      await expect(f).toHaveCount(1);
      await expect(f.locator('.txn-pending-badge')).toHaveText(/Pendiente/);
      await expect(f.locator('.act-amount')).toContainText('60.000');
      await expect(cmPage.locator('#txnSumExpense')).toContainText('60.000');
      await verMes(cmPage, MK(2));
      await expect(fila(cmPage, 'Notebook')).toHaveCount(0);
      await verMes(cmPage, MK(1));
      await cmPage.evaluate(() => { renderActivity(); renderActivity(); });
      expect(await cmPage.evaluate(() => S.transactions.length)).toBe(antes);
      expect(await cmPage.evaluate(() => S.transactions.some((t) => t.preview))).toBe(false);
      await cmPage.evaluate(() => openHistorialOverlay());
      await expect(fila(cmPage, 'Notebook')).toBeVisible();
      await cmPage.screenshot({ path: `test-results/actividad-futuro-${ancho}.png` });
      expect(consoleErrors).toEqual([]);
    });

    test('(b) tocarla abre el editor; pasarla al mes actual la crea una sola vez y desaparece del futuro', async ({ cmPage }) => {
      await preparar(cmPage, { cargos: [cargo()] });
      await verMes(cmPage, MK(1));
      await fila(cmPage, 'Notebook').locator('button[title="Editar"]').dispatchEvent('click');
      await expect(cmPage.locator('#modal-add-txn')).toHaveClass(/open/);
      await expect(cmPage.locator('#txnModalTitle')).toHaveText('Editar compra');
      await expect(cmPage.locator('#ccChFromMes')).toHaveValue(MK(1));
      await cmPage.selectOption('#ccChFrom', 'cur');
      await cmPage.click('#txnSaveBtn');
      await expect(cmPage.locator('#modal-add-txn')).not.toHaveClass(/open/);
      await verMes(cmPage, MK(1));
      await expect(fila(cmPage, 'Notebook')).toHaveCount(0);
      await verMes(cmPage, MK(0));
      await expect(fila(cmPage, 'Notebook')).toHaveCount(1);
      await expect(fila(cmPage, 'Notebook').locator('.txn-pending-badge')).toHaveCount(0);
      const reales = await cmPage.evaluate(() => S.transactions.filter((t) => t.cardChargeId === 'c1').map((t) => t.id));
      expect(reales).toEqual([`cc:c1:${MK(0)}`]);
    });

    test('(c) compra en 3 meses que empieza el mes próximo: cada mes futuro muestra su parte (i/3)', async ({ cmPage }) => {
      await preparar(cmPage, { cargos: [cargo({ consumeMonths: 3, name: 'Heladera', amount: 90000 })] });
      for (let i = 1; i <= 3; i++) {
        await verMes(cmPage, MK(i));
        const f = fila(cmPage, `Heladera (${i}/3)`);
        await expect(f).toHaveCount(1);
        await expect(f.locator('.act-amount')).toContainText('30.000');
      }
      await verMes(cmPage, MK(4));
      await expect(fila(cmPage, 'Heladera')).toHaveCount(0);
    });

    test('(d) reparto de 3 meses: las partes futuras se ven y abren el editor de reparto', async ({ cmPage }) => {
      const r = { id: 'r1', date: `${MK(0)}-05`, name: 'Zapatillas', amount: 90000, accountId: 'uala', category: '', desde: MK(1), meses: 3 };
      await preparar(cmPage, { repartos: [r] });
      await verMes(cmPage, MK(2));
      const f = fila(cmPage, 'Zapatillas (2/3)');
      await expect(f).toHaveCount(1);
      await expect(f.locator('.txn-pending-badge')).toHaveText(/Pendiente/);
      await expect(f.locator('.act-amount')).toContainText('30.000');
      await f.locator('button[title="Editar"]').dispatchEvent('click');
      await expect(cmPage.locator('#modal-reparto')).toHaveClass(/open/);
      await expect(cmPage.locator('#repEdName')).toHaveValue('Zapatillas');
      expect(await cmPage.evaluate(() => S.transactions.length)).toBe(0);
    });

    test('(e) el resumen del mes futuro suma compras y partes juntas', async ({ cmPage }) => {
      const r = { id: 'r1', date: `${MK(0)}-05`, name: 'Zapatillas', amount: 90000, accountId: 'uala', category: '', desde: MK(1), meses: 3 };
      await preparar(cmPage, { cargos: [cargo()], repartos: [r] });
      await verMes(cmPage, MK(1));
      await expect(cmPage.locator('#txnSumExpense')).toContainText('90.000');   // 60.000 + 30.000
    });

    test('(g) una compra con cover no aparece', async ({ cmPage }) => {
      await preparar(cmPage, { cargos: [cargo({ cover: true, name: 'Cubierta' })] });
      await verMes(cmPage, MK(1));
      await expect(fila(cmPage, 'Cubierta')).toHaveCount(0);
    });
  });
}
