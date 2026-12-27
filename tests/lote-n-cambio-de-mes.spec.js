// Con la app abierta al cambiar de día, mes y año: Movimientos pasa al mes nuevo, el fondo atado a un objetivo no depende de qué sección se abre
// primero y lo que se tilda en Comidas va al día que se ve. Datos inventados. Los clics van por DOM: con el reloj simulado el clic con posición no llega.
'use strict';
const { test, expect, waitForBoot } = require('./support/fixtures');

const FIN_DE_ANIO = new Date(2026, 11, 31, 23, 50, 0), ANIO_NUEVO = new Date(2027, 0, 1, 0, 0, 20);
const clic = (loc) => loc.evaluate((b) => b.click());

async function arrancar(page, cuando) {
  await page.clock.install({ time: cuando });
  await page.reload(); await waitForBoot(page);
}
async function finanzas(page) {
  await page.evaluate(() => {
    ensureTxnCategories();
    S.accounts = [{ id: 'mp', name: 'Cuenta', type: 'wallet', balance: 100000, currency: 'ARS', icon: '🏦' }];
    S.transactions = [
      { id: 'dic', date: '2026-12-10', name: 'De diciembre', type: 'expense', amount: 10, currency: 'ARS', category: 'food' },
      { id: 'nov', date: '2026-11-10', name: 'De noviembre', type: 'expense', amount: 10, currency: 'ARS', category: 'food' }];
    S.cards = []; S.cardCharges = []; S.cardPayments = []; S.repartos = []; S.purchaseFunds = []; S.purchaseFundLog = {}; S.monthClosings = {};
    switchTab('finanzas', document.querySelector('.nav-btn[data-tab="finanzas"]'));
    renderFinanzasTab();
  });
}
// Abre «+ Movimiento», completa y guarda. Devuelve el aviso de la ventana, lo guardado y el saldo.
async function cargar(page, tipo = 'expense') {
  await page.evaluate(() => openModal('modal-add-txn'));
  const aviso = await page.evaluate((t) => {
    const g = (id) => document.getElementById(id);
    g('txnType').value = t; onTxnTypeChange();
    g('txnAccount').value = 'mp'; onTxnPaymentChange();
    g('txnName').value = 'Nuevo'; g('txnAmount').value = '20000';
    const n = g('txnMonthNotice'); return n.style.display === 'none' ? '' : n.textContent;
  }, tipo);
  await clic(page.locator('#modal-add-txn button[onclick="addTransaction()"]'));
  await expect.poll(() => page.evaluate(() => S.transactions.some((t) => t.name === 'Nuevo'))).toBe(true);
  return page.evaluate((a) => { const t = S.transactions.find((x) => x.name === 'Nuevo'); return { aviso: a, date: t.date, pending: !!t.pending, saldo: S.accounts[0].balance, mes: txnActiveMonth }; }, aviso);
}

for (const [tipo, saldo] of [['expense', 80000], ['income', 120000]]) {
  test(`app abierta al pasar de año: un ${tipo === 'income' ? 'ingreso' : 'gasto'} del 1/1 queda con fecha 1/1`, async ({ cmPage: page }) => {
    await arrancar(page, FIN_DE_ANIO); await finanzas(page);
    expect(await page.evaluate(() => txnActiveMonth)).toBe('2026-12');
    await page.clock.setSystemTime(ANIO_NUEVO);
    expect(await cargar(page, tipo)).toEqual({ aviso: '', date: '2027-01-01', pending: false, saldo, mes: '2027-01' });
  });
}

test('mitad de mes: queda con la fecha de hoy', async ({ cmPage: page }) => {
  await arrancar(page, new Date(2026, 11, 15, 10, 0, 0)); await finanzas(page);
  expect(await cargar(page)).toEqual({ aviso: '', date: '2026-12-15', pending: false, saldo: 80000, mes: '2026-12' });
});

test('mes futuro elegido a mano: se respeta al cambiar el año y queda programado', async ({ cmPage: page }) => {
  await arrancar(page, FIN_DE_ANIO); await finanzas(page);
  await page.evaluate(() => setTxnMonth('2027-02'));
  await page.clock.setSystemTime(ANIO_NUEVO);
  expect(await cargar(page)).toEqual({ aviso: 'Se va a cargar en Febrero 2027 · quedará pendiente hasta esa fecha.', date: '2027-02-01', pending: true, saldo: 100000, mes: '2027-02' });
});

test('mes pasado elegido a mano: se respeta, y el aviso no dice que queda pendiente', async ({ cmPage: page }) => {
  await arrancar(page, FIN_DE_ANIO); await finanzas(page);
  await page.evaluate(() => setTxnMonth('2026-11'));
  await page.clock.setSystemTime(ANIO_NUEVO);
  expect(await cargar(page)).toEqual({ aviso: 'Se va a cargar en Noviembre 2026 con fecha del día 1 · cuenta desde ahora, no queda pendiente.', date: '2026-11-01', pending: false, saldo: 80000, mes: '2026-11' });
});

test('«Marcar los que faltan» muestra diciembre, pero el gasto siguiente va a la fecha de hoy', async ({ cmPage: page }) => {
  await arrancar(page, new Date(2027, 0, 3, 10, 0, 0)); await finanzas(page);
  await page.evaluate(() => { _cmcM = { mk: '2026-12' }; cierreMesMarcar(); });
  expect(await page.evaluate(() => [txnActiveMonth, txnHistVerdictFilter])).toEqual(['2026-12', 'none']);
  expect(await cargar(page)).toEqual({ aviso: 'Se va a cargar con la fecha de hoy.', date: '2027-01-03', pending: false, saldo: 80000, mes: '2026-12' });
});

for (const cumple of [true, false]) {
  test(`fondo atado a un objetivo ${cumple ? 'cumplido se acredita una sola vez' : 'no cumplido no se acredita'}, sin importar qué se abre primero`, async ({ cmPage: page }) => {
    await arrancar(page, new Date(2027, 0, 1, 9, 0, 0));
    const correr = (orden) => page.evaluate(({ orden, cumple }) => {
      const days = {};
      for (let m = 10; m <= 12; m++) for (let d = 1; d <= (cumple ? 31 : 10); d++) days[`2026-${m}-${String(d).padStart(2, '0')}`] = 'done';
      S.habitTrackers = { vida: [], finanzas: [], conocimiento: [], ia: [], salud: [{ id: 'g', name: 'Gimnasio', emoji: '🏋️', days }] };
      S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', objectives: [{ id: 'o1', text: 'Gimnasio 80%', done: false, section: 'salud', link: { type: 'habit', section: 'salud', habitId: 'g', target: 80, metric: 'pct' } }] }] };
      S.accounts = [{ id: 'mp', name: 'Cuenta', type: 'wallet', balance: 500000, currency: 'ARS' }]; S.transactions = []; S.purchaseFundLog = {};
      S.purchaseFunds = [{ id: 'f', name: 'Notebook', monthlyAmount: 50000, accountId: 'mp', createdMonth: '2026-12', condition: { type: 'objetivo', scope: 'trimestral', periodKey: 't4-2026', goalId: 'o1' } }];
      orden.forEach((f) => window[f]());
      return [S.transactions.map((t) => t.amount), S.accounts[0].balance, S.purchaseFundLog.f['2026-12'].met];
    }, { orden, cumple });
    const esperado = cumple ? [[150000], 350000, true] : [[], 500000, false];
    expect(await correr(['pfCatchUp', 'qobjAutoCerrar', 'pfCatchUp'])).toEqual(esperado);
    expect(await correr(['qobjAutoCerrar', 'pfCatchUp', 'pfCatchUp'])).toEqual(esperado);
  });
}

const casilla = (page, comida) => page.locator(`#dietaBody .com-bloque[data-com="${comida}"] .com-row input[type="checkbox"]`);
async function comidas(page) {
  await arrancar(page, FIN_DE_ANIO);
  await page.evaluate(() => {
    S.comidas = { alimentos: [{ id: 'pavo', nombre: 'Pavo', unidad: 'g', sana: true, comidas: ['almuerzo', 'cena'] }], registro: { '2026-12-31': { almuerzo: { pavo: { ok: true, cant: 100 } } } } };
    switchTab('salud', document.querySelector('.nav-btn[data-tab="salud"]'));
    saveState(); renderDieta(); renderDietaResumen(); openDietaOverlay();
  });
  await page.clock.setSystemTime(ANIO_NUEVO);   // cambió la fecha y todavía no corrió ningún repaso
}
const registro = (page) => page.evaluate(() => S.comidas.registro);

test('Comidas después de medianoche: lo que se tilda y se destilda va al día que se ve', async ({ cmPage: page }) => {
  await comidas(page);
  await clic(casilla(page, 'cena'));
  await clic(casilla(page, 'almuerzo'));
  await expect.poll(() => registro(page)).toEqual({ '2026-12-31': { almuerzo: { pavo: { ok: false, cant: 100 } }, cena: { pavo: { ok: true, cant: null } } } });
  await expect(page.locator('#comResumenDia')).toHaveText('31/12: 1 de 4 comidas cargadas');
});

for (const como of ['repaso del minuto', 'volver a la app']) {
  test(`Comidas pasa sola al día nuevo: ${como}`, async ({ cmPage: page }) => {
    await comidas(page);
    if (como === 'volver a la app') await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    else await page.clock.runFor(61000);
    await expect(page.locator('#comResumenDia')).toHaveText('Hoy: 0 de 4 comidas cargadas');
    await clic(casilla(page, 'cena'));
    await expect.poll(() => registro(page)).toEqual({ '2026-12-31': { almuerzo: { pavo: { ok: true, cant: 100 } } }, '2027-01-01': { cena: { pavo: { ok: true, cant: null } } } });
  });
}
