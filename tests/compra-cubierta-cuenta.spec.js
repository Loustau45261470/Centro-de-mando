// «La cubre otra persona» en un gasto pagado desde una CUENTA (Ualá), no solo con tarjeta: specs/compra-cubierta.md → «Desde una cuenta».
// El gasto se guarda como transacción type:'cover': la cuenta baja por el total, «A cobrar · <quién>» sube por lo mismo y no cuenta como gasto.
// Los datos de ejemplo viven solo acá.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const { cerrarTarjetas, abrirCompraDesdeMovimientos, llenarCompra, guardarCompra } = require('./support/tarjetas-ui');

const HOY = '2026-10-27';
const MES = '2026-10';
const BASE_UALA = 1000000;
const TOTAL = 570000;

async function preparar(page) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, base }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'uala', name: 'Ualá', type: 'bank', balance: base, currency: 'ARS', icon: '🏦' },
      { id: 'efe', name: 'Efectivo', type: 'cash', balance: 50000, currency: 'ARS', icon: '💵' },
    ];
    S.cards = [{ id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' }];
    S.transactions = []; S.cardCharges = []; S.cardPayments = []; S.moves = []; S.coverCollections = [];
    txnActiveMonth = hoy.slice(0, 7);
    renderFinanzasTab();
  }, { hoy: HOY, base: BASE_UALA });
}

const saldo = (page, id) => page.evaluate((i) => S.accounts.find((a) => a.id === i).balance, id);
const aCobrar = (page) => page.evaluate(() => { const a = S.accounts.find((x) => x.name === 'A cobrar · Papá'); return a ? a.balance : null; });
const patrimonio = (page) => page.evaluate(() => calcNetWorth());
const txns = (page) => page.evaluate(() => S.transactions.map((t) => ({ ...t })));
const cobros = (page) => page.evaluate(() => JSON.parse(JSON.stringify(S.coverCollections || [])));
const modal = (page) => page.locator('#modal-add-txn');
// Todo lo que suma como gasto del mes por cada vía: resumen, presupuesto/categorías, objetivos y reportes.
const gastos = (page) => page.evaluate((mk) => ({
  spent: _spentMonth(mk),
  porCat: _budgetCatMonth(mk).realByCat,
  nExpense: S.transactions.filter((t) => t.type === 'expense').length,
  rep: CMReportes.repKpiEconomia(_rvDatos(CMReportes.repRango('mensual', mk), null, getActiveDate()), CMReportes.repRango('mensual', mk), null).tasaAhorro.gastos,
  resumen: document.getElementById('txnSumExpense').textContent,
}), MES);

// Gasto común por el formulario: «+ Movimiento», gasto, medio de pago = una cuenta, tilda «La cubre otra persona».
async function cargarGastoCubierto(page, { nombre = 'Cuota facultad', monto = TOTAL, cuenta = 'uala', persona = null } = {}) {
  await cerrarTarjetas(page);
  await page.click('#activity-card button:has-text("+ Movimiento")');
  await expect(modal(page)).toHaveClass(/open/);
  await page.selectOption('#txnType', 'expense');
  await page.selectOption('#txnAccount', cuenta);
  await page.fill('#txnName', nombre);
  await page.fill('#txnAmount', String(monto));
  await expect(page.locator('#ccCoverRow')).toBeVisible();
  await page.check('#ccChCover');
  await expect(page.locator('#ccCoverBox')).toBeVisible();
  if (persona) await page.selectOption('#ccCoverWho', persona);
  else if ((await page.locator('#ccCoverWho').inputValue()) !== '__new__') await page.selectOption('#ccCoverWho', '__new__');
  if (!persona) await page.fill('#ccCoverNew', 'Papá');
  await guardarCompra(page);
}

async function cobrar(page, monto, cuenta = 'uala') {
  await cerrarTarjetas(page);
  await page.locator('#accountList .acc-cobro:not(.acc-cobro-undo)').click();
  await expect(page.locator('#modal-cover-collect')).toHaveClass(/open/);
  await page.fill('#cvAmount', String(monto));
  await page.selectOption('#cvToAcc', cuenta);
  return page.locator('#cvPreview');
}
async function confirmarCobro(page) {
  await page.click('#cvSaveBtn');
  await expect(page.locator('#modal-cover-collect')).not.toHaveClass(/open/);
}

test('1) gasto de 570.000 desde Ualá que cubre Papá (persona nueva): Ualá baja, a cobrar sube, patrimonio igual y no cuenta como gasto', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  const nw0 = await patrimonio(cmPage);
  const g0 = await gastos(cmPage);
  await cargarGastoCubierto(cmPage);

  expect(await saldo(cmPage, 'uala')).toBe(BASE_UALA - TOTAL);
  expect(await aCobrar(cmPage)).toBe(TOTAL);
  expect(await patrimonio(cmPage)).toBe(nw0);
  const acc = await cmPage.evaluate(() => S.accounts.find((a) => a.name === 'A cobrar · Papá'));
  expect(acc).toMatchObject({ type: 'prestamo', currency: 'ARS' });
  const [t] = await txns(cmPage);
  expect(t).toMatchObject({ type: 'cover', amount: TOTAL, currency: 'ARS', accountId: 'uala', name: 'Cuota facultad', date: HOY });
  expect(t.cover).toEqual({ accountId: acc.id, who: 'Papá', periods: [{ month: MES, amount: TOTAL, collected: 0 }] });
  // No es gasto en ningún lado.
  expect(await gastos(cmPage)).toEqual(g0);
  // Se ve en la lista con su etiqueta, sin sumar en el resumen.
  await cmPage.evaluate((mk) => { txnActiveMonth = mk; renderFinanzasTab(); }, MES);   // el reloj de la prueba es el de HOY, no el real
  const fila = cmPage.locator('#activityList .activity-row', { hasText: 'Cuota facultad' });
  await expect(fila).toContainText('La cubre Papá');
  await expect(fila).toContainText(/−\s*ARS 570[.,]000|−.*570[.,]000/);
  expect(consoleErrors).toEqual([]);
});

test('2) cobro de 450.000: 450.000 aplicados, 0 extra, a cobrar 120.000; cobro de 200.000: 120.000 aplicados + 80.000 de ingreso «Extra · Papá»; deshacer vuelve', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cargarGastoCubierto(cmPage);
  const nw1 = await patrimonio(cmPage);

  const p1 = await cobrar(cmPage, 450000);
  await expect(p1).toContainText(/\$450[.,]?000 cubren parte de la cuota de octubre 2026/);
  await confirmarCobro(cmPage);
  expect(await aCobrar(cmPage)).toBe(120000);
  await expect(cmPage.locator('#accountList [data-undo-cobro]')).toBeVisible();   // con saldo pendiente, «Deshacer último cobro» está en la cuenta a cobrar
  expect(await saldo(cmPage, 'uala')).toBe(BASE_UALA - TOTAL + 450000);
  expect((await txns(cmPage)).filter((t) => t.type === 'income')).toHaveLength(0);
  expect(await patrimonio(cmPage)).toBe(nw1);
  const [t] = (await txns(cmPage)).filter((x) => x.type === 'cover');
  expect(t.cover.periods[0].collected).toBe(450000);

  const p2 = await cobrar(cmPage, 200000);
  await expect(p2).toContainText(/\$120[.,]?000 cubren .* \$80[.,]?000 entran como ingreso/);
  await confirmarCobro(cmPage);
  expect(await aCobrar(cmPage)).toBe(0);
  expect(await saldo(cmPage, 'uala')).toBe(BASE_UALA - TOTAL + 650000);
  const extra = (await txns(cmPage)).filter((x) => x.type === 'income');
  expect(extra).toHaveLength(1);
  expect(extra[0]).toMatchObject({ name: 'Extra · Papá', amount: 80000, accountId: 'uala' });
  expect(await patrimonio(cmPage)).toBe(nw1 + 80000);
  expect(await cobros(cmPage)).toHaveLength(2);

  // Con la deuda saldada la cuenta «A cobrar» se oculta: se deshace desde el propio gasto (vuelve el cobro de 200.000 y se va el ingreso extra).
  cmPage.once('dialog', (d) => d.accept());
  await cmPage.evaluate((id) => openEditTxn(id), t.id);
  await expect.poll(() => aCobrar(cmPage)).toBe(120000);
  expect(await saldo(cmPage, 'uala')).toBe(BASE_UALA - TOTAL + 450000);
  expect((await txns(cmPage)).filter((x) => x.type === 'income')).toHaveLength(0);
  expect(await cobros(cmPage)).toHaveLength(1);
  const [t2] = (await txns(cmPage)).filter((x) => x.type === 'cover');
  expect(t2.cover.periods[0].collected).toBe(450000);
  expect(await patrimonio(cmPage)).toBe(nw1);
  expect(consoleErrors).toEqual([]);
});

test('3) con cobros no se edita ni se borra; sin cobros, borrar devuelve todo exacto', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  const nw0 = await patrimonio(cmPage);
  await cargarGastoCubierto(cmPage, { nombre: 'Con cobro' });
  await cobrar(cmPage, 100000);
  await confirmarCobro(cmPage);
  const [con] = (await txns(cmPage)).filter((t) => t.type === 'cover');

  // Con cobros: editar y borrar bloqueados (mismo mensaje que la compra con tarjeta).
  await cmPage.evaluate((id) => openEditTxn(id), con.id);
  await expect(cmPage.locator('#toast')).toContainText('Deshacé los cobros primero');
  await expect(modal(cmPage)).not.toHaveClass(/open/);
  await cmPage.evaluate((id) => deleteTransaction(id), con.id);
  await expect(cmPage.locator('#toast')).toContainText('deshacé los cobros primero');
  expect((await txns(cmPage)).filter((t) => t.type === 'cover')).toHaveLength(1);

  // Otro gasto cubierto, sin cobros: se borra y todo vuelve exacto.
  const sU = await saldo(cmPage, 'uala'), sA = await aCobrar(cmPage), nw1 = await patrimonio(cmPage);
  await cargarGastoCubierto(cmPage, { nombre: 'Sin cobro', monto: 80000, persona: await cmPage.evaluate(() => S.accounts.find((a) => a.name === 'A cobrar · Papá').id) });
  expect(await saldo(cmPage, 'uala')).toBe(sU - 80000);
  expect(await aCobrar(cmPage)).toBe(sA + 80000);
  const [sin] = (await txns(cmPage)).filter((t) => t.name === 'Sin cobro');
  cmPage.once('dialog', (d) => d.accept());
  await cmPage.evaluate((id) => deleteTransaction(id), sin.id);
  await expect.poll(async () => (await txns(cmPage)).filter((t) => t.name === 'Sin cobro').length).toBe(0);
  expect(await saldo(cmPage, 'uala')).toBe(sU);
  expect(await aCobrar(cmPage)).toBe(sA);
  expect(await patrimonio(cmPage)).toBe(nw1);
  expect(nw1).toBe(nw0);
  expect(consoleErrors).toEqual([]);
});

test('4) editar sin cobros: precarga persona y cuenta; la cuenta de origen y la a cobrar se ajustan por la diferencia; el patrimonio no cambia', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  const nw0 = await patrimonio(cmPage);
  await cargarGastoCubierto(cmPage);

  await cmPage.evaluate((id) => openEditTxn(id), (await txns(cmPage))[0].id);
  await expect(modal(cmPage)).toHaveClass(/open/);
  await expect(cmPage.locator('#ccChCover')).toBeChecked();
  await expect(cmPage.locator('#ccCoverWho option:checked')).toHaveText('Papá');
  await expect(cmPage.locator('#txnAccount')).toHaveValue('uala');
  await expect(cmPage.locator('#txnAmount')).toHaveValue(/570/);
  // Baja el monto a 400.000 y lo pasa a Efectivo.
  await cmPage.fill('#txnAmount', '400000');
  await cmPage.selectOption('#txnAccount', 'efe');
  await page_guardar(cmPage);
  expect(await saldo(cmPage, 'uala')).toBe(BASE_UALA);
  expect(await saldo(cmPage, 'efe')).toBe(50000 - 400000);
  expect(await aCobrar(cmPage)).toBe(400000);
  expect(await patrimonio(cmPage)).toBe(nw0);
  const [t] = await txns(cmPage);
  expect(t).toMatchObject({ type: 'cover', amount: 400000, accountId: 'efe' });
  expect(t.cover.periods).toEqual([{ month: MES, amount: 400000, collected: 0 }]);
  expect(consoleErrors).toEqual([]);
});
async function page_guardar(page) { await page.click('#modal-add-txn .btn-primary'); await expect(modal(page)).not.toHaveClass(/open/); }

test('5) mezcla: un cargo de tarjeta cubierto y un gasto de cuenta cubierto de la misma persona; el cobro se reparte del más viejo al más nuevo', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  // Cargo de tarjeta que cubre Papá: 300.000 que corresponden a septiembre (el mes más viejo).
  await abrirCompraDesdeMovimientos(cmPage);
  await llenarCompra(cmPage, { monto: 300000, nombre: 'Cuota vieja', fecha: '2026-10-15', modo: 'now1' });
  await cmPage.check('#ccChCover');
  await cmPage.selectOption('#ccCoverWho', '__new__');
  await cmPage.fill('#ccCoverNew', 'Papá');
  await cmPage.locator('#ccCoverRows .cc-cover-m').fill('2026-09');
  await guardarCompra(cmPage);
  // Gasto de cuenta (octubre, el mes en curso) que también cubre Papá: 200.000.
  const papa = await cmPage.evaluate(() => S.accounts.find((a) => a.name === 'A cobrar · Papá').id);
  await cargarGastoCubierto(cmPage, { nombre: 'Gasto octubre', monto: 200000, persona: papa });
  expect(await aCobrar(cmPage)).toBe(500000);

  // Cobro de 350.000: 300.000 cancelan septiembre (tarjeta) y 50.000 octubre (cuenta).
  const prev = await cobrar(cmPage, 350000);
  await expect(prev).toContainText(/\$350[.,]?000 cubren/);
  await confirmarCobro(cmPage);
  const r = await cmPage.evaluate(() => ({
    tarjeta: S.cardCharges[0].cover.periods.map((p) => p.collected),
    cuenta: S.transactions.find((t) => t.type === 'cover').cover.periods.map((p) => p.collected),
    applied: S.coverCollections[0].applied.map((x) => [x.month, x.amount]),
  }));
  expect(r.tarjeta).toEqual([300000]);
  expect(r.cuenta).toEqual([50000]);
  expect(r.applied).toEqual([['2026-09', 300000], ['2026-10', 50000]]);
  expect(await aCobrar(cmPage)).toBe(150000);
  expect(consoleErrors).toEqual([]);
});

test('6) lo cubierto sobrevive a recargar la página y sigue sin ser gasto', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cargarGastoCubierto(cmPage);
  await cobrar(cmPage, 450000);
  await confirmarCobro(cmPage);
  // El guardado va a localStorage con un pequeño retardo: se espera a que ya esté el gasto cubierto.
  await expect.poll(() => cmPage.evaluate(() => (localStorage.getItem('lifedash_v2') || '').includes('"type":"cover"'))).toBe(true);

  await cmPage.reload();
  await waitForBoot(cmPage);
  await completeLoginOverlay(cmPage);
  const r = await cmPage.evaluate(() => ({
    cover: S.transactions.filter((t) => t.type === 'cover').map((t) => ({ amount: t.amount, collected: t.cover.periods[0].collected, accountId: t.accountId })),
    uala: S.accounts.find((a) => a.id === 'uala').balance,
    aCobrar: S.accounts.find((a) => a.name === 'A cobrar · Papá').balance,
    cobros: (S.coverCollections || []).length,
    gastoMes: _spentMonth(new Date().toISOString().slice(0, 7)) + _spentMonth('2026-10'),
  }));
  expect(r.cover).toEqual([{ amount: TOTAL, collected: 450000, accountId: 'uala' }]);
  expect(r.uala).toBe(BASE_UALA - TOTAL + 450000);
  expect(r.aCobrar).toBe(120000);
  expect(r.cobros).toBe(1);
  expect(r.gastoMes).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test('7) la casilla aparece con una cuenta en pesos, no con dólares ni en un ingreso, y no se combina con descuento; las capturas del modal', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cerrarTarjetas(cmPage);
  await cmPage.click('#activity-card button:has-text("+ Movimiento")');
  await expect(modal(cmPage)).toHaveClass(/open/);
  await cmPage.selectOption('#txnType', 'expense');
  await cmPage.selectOption('#txnAccount', 'uala');
  await expect(cmPage.locator('#ccCoverRow')).toBeVisible();
  // Con una cuenta la casilla no está dentro del bloque de la tarjeta (que está oculto).
  expect(await cmPage.evaluate(() => !!document.getElementById('ccCoverRow').closest('#txnCardPanel'))).toBe(false);
  await cmPage.selectOption('#txnCurrency', 'USD');
  await expect(cmPage.locator('#ccCoverRow')).toBeHidden();
  await cmPage.selectOption('#txnCurrency', 'ARS');
  await expect(cmPage.locator('#ccCoverRow')).toBeVisible();
  await cmPage.selectOption('#txnType', 'income');
  await expect(cmPage.locator('#ccCoverRow')).toBeHidden();
  await cmPage.selectOption('#txnType', 'expense');
  await cmPage.selectOption('#txnAccount', 'uala');
  // Con tarjeta vuelve a su lugar dentro del bloque de la tarjeta.
  await cmPage.selectOption('#txnAccount', 'card:nar');
  await expect(cmPage.locator('#ccCoverRow')).toBeVisible();
  expect(await cmPage.evaluate(() => !!document.getElementById('ccCoverRow').closest('#txnCardPanel'))).toBe(true);
  await cmPage.selectOption('#txnAccount', 'uala');
  await cmPage.fill('#txnName', 'Cuota facultad');
  await cmPage.fill('#txnAmount', String(TOTAL));
  await cmPage.check('#ccChCover');
  await expect(cmPage.locator('#ccCoverSum')).toContainText('No cuenta como gasto');
  await cmPage.screenshot({ path: '.foreman/scratch/cubre-cuenta-modal-1280.png' });
  expect(consoleErrors).toEqual([]);
});

test('JARVIS no borra suelto un gasto que cubre otra persona (descuadraría «A cobrar» y el patrimonio)', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cargarGastoCubierto(cmPage);
  const nw = await patrimonio(cmPage);
  const r = await cmPage.evaluate(() => window.JARVIS_BRAIN.execute('delete_transaction', { search: 'Cuota facultad', confirm: true }));
  expect(r.ok).toBe(false);
  expect(r.confirm_required).toBeFalsy();
  expect((await txns(cmPage)).filter((t) => t.type === 'cover')).toHaveLength(1);
  expect(await saldo(cmPage, 'uala')).toBe(BASE_UALA - TOTAL);
  expect(await aCobrar(cmPage)).toBe(TOTAL);
  expect(await patrimonio(cmPage)).toBe(nw);
  expect(consoleErrors).toEqual([]);
});
