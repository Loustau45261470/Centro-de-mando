// Hallazgos funcionales F1-F4 y F9 de la auditoría (2026-12-15): negativos en $, fechas que derivan su etiqueta,
// «Quién la cubre» elegido de una lista de cuentas (por id) y el recuadro HOY del historial de bienestar.
// Los datos de ejemplo viven solo acá; el código de producción no trae ninguno.
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirTarjetas, cerrarTarjetas, abrirCompraDesdeMovimientos, llenarCompra, guardarCompra } = require('./support/tarjetas-ui');

const SHOTS = process.env.SHOTS_DIR || '';
const foto = async (page, nombre) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/${nombre}.png` }); } };

// ── F1 · $ con negativos ──
test('F1) _fmtARSShort con negativos: signo delante y mismo formato que los positivos', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => [-1200000, 1200000, -2500, 2500, -500, 500, 0, -10000000].map(_fmtARSShort));
  expect(r).toEqual(['−$1,2M', '$1,2M', '−$3k', '$3k', '−$500', '$500', '$0', '−$10M']);
  expect(consoleErrors).toEqual([]);
});

test('F1) «vs esperado» de Objetivos financieros con diferencia negativa muestra −$1,2M', async ({ cmPage, consoleErrors }) => {
  await cmPage.click('.nav-btn[data-tab="finanzas"]');
  await cmPage.evaluate(() => {
    S.finObjectives = [{ id: 'o1', date: '01/26', label: 'Ene 26', real: 3800000, expected: 5000000 }];
    renderFinObjectives();
  });
  const nums = cmPage.locator('#fin-objectives-wrap .law-lag-num');
  await expect(nums.nth(2)).toHaveText('−$1,2M');
  await expect(cmPage.locator('#fin-objectives-wrap td.diff').first()).toHaveText('−$1,2M');
  expect(consoleErrors).toEqual([]);
});

// ── F2 · Objetivos financieros: fecha por selector de mes, etiqueta derivada ──
test('F2) la fecha del objetivo es un selector de mes y la etiqueta se deriva (no se escribe)', async ({ cmPage, consoleErrors }) => {
  await cmPage.click('.nav-btn[data-tab="finanzas"]');
  await cmPage.evaluate(() => { S.finObjectives = []; openAddFinObjective(); });
  await expect(cmPage.locator('#modal-fin-objective')).toHaveClass(/open/);
  await expect(cmPage.locator('#foDate')).toHaveAttribute('type', 'month');
  await expect(cmPage.locator('#foLabel')).toHaveCount(0);
  await cmPage.fill('#foDate', '2026-07');
  await cmPage.fill('#foExpected', '6000000');
  await foto(cmPage, `f2-alta-${cmPage.viewportSize().width}`);
  await cmPage.click('#modal-fin-objective .btn-primary');
  await expect(cmPage.locator('#modal-fin-objective')).not.toHaveClass(/open/);
  const o = await cmPage.evaluate(() => S.finObjectives.map(x => ({ date: x.date, label: x.label, expected: x.expected, real: x.real })));
  expect(o).toEqual([{ date: '07/26', label: 'Jul 26', expected: 6000000, real: null }]);
  expect(consoleErrors).toEqual([]);
});

test('F2) un objetivo guardado con el formato viejo se abre y se muestra igual, sin reescribirlo al cargar', async ({ cmPage, consoleErrors }) => {
  await cmPage.click('.nav-btn[data-tab="finanzas"]');
  await cmPage.evaluate(() => {
    S.finObjectives = [{ id: 'v1', date: '09/27', label: 'Setiembre 27', real: null, expected: 7000000 }];
    renderFinObjectives();
  });
  await expect(cmPage.locator('#fin-objectives-wrap')).toContainText('09/27');
  await expect(cmPage.locator('#fin-objectives-wrap')).toContainText('meta Setiembre 27');
  await cmPage.evaluate(() => openEditFinObjective('v1'));
  await expect(cmPage.locator('#foDate')).toHaveValue('2027-09');
  await expect(cmPage.locator('#foExpected')).toHaveValue('7000000');
  await foto(cmPage, `f2-editar-${cmPage.viewportSize().width}`);
  expect(await cmPage.evaluate(() => S.finObjectives[0])).toEqual({ id: 'v1', date: '09/27', label: 'Setiembre 27', real: null, expected: 7000000 });
  await cmPage.fill('#foReal', '6500000');
  await cmPage.click('#modal-fin-objective .btn-primary');
  expect(await cmPage.evaluate(() => S.finObjectives[0])).toEqual({ id: 'v1', date: '09/27', label: 'Sep 27', real: 6500000, expected: 7000000 });
  expect(consoleErrors).toEqual([]);
});

test('F2) guardar sin fecha avisa y no guarda', async ({ cmPage }) => {
  await cmPage.click('.nav-btn[data-tab="finanzas"]');
  await cmPage.evaluate(() => { S.finObjectives = []; openAddFinObjective(); });
  await cmPage.click('#modal-fin-objective .btn-primary');
  await expect(cmPage.locator('#modal-fin-objective')).toHaveClass(/open/);
  expect(await cmPage.evaluate(() => S.finObjectives.length)).toBe(0);
});

// ── F3 · Seguimiento de avance (hitos de carrera): etiqueta derivada de la fecha ──
test('F3) el hito no pide etiqueta: se deriva de la fecha («Ago 26»)', async ({ cmPage, consoleErrors }) => {
  await cmPage.evaluate(() => { S.lawMilestones = []; openAddMilestone(); });
  await expect(cmPage.locator('#modal-law-milestone')).toHaveClass(/open/);
  await expect(cmPage.locator('#lmLabel')).toHaveCount(0);
  await cmPage.fill('#lmDate', '2026-08-15');
  await cmPage.fill('#lmExpected', '10');
  await cmPage.click('#modal-law-milestone .btn-primary');
  await expect(cmPage.locator('#modal-law-milestone')).not.toHaveClass(/open/);
  const m = await cmPage.evaluate(() => S.lawMilestones.map(x => ({ date: x.date, label: x.label, expected: x.expected })));
  expect(m).toEqual([{ date: '15/08/26', label: 'Ago 26', expected: 10 }]);
  expect(consoleErrors).toEqual([]);
});

test('F3) un hito viejo con etiqueta escrita se sigue mostrando igual y solo cambia al guardarlo', async ({ cmPage, consoleErrors }) => {
  await cmPage.evaluate(() => {
    S.lawMilestones = [{ id: 'h1', date: '10/03/26', label: 'Marzo', real: null, expected: 4 }];
    renderLawMilestones();
    openEditMilestone('h1');
  });
  await expect(cmPage.locator('#lmDate')).toHaveValue('2026-03-10');
  expect(await cmPage.evaluate(() => S.lawMilestones[0].label)).toBe('Marzo');
  await cmPage.click('#modal-law-milestone .btn-primary');
  expect(await cmPage.evaluate(() => S.lawMilestones[0].label)).toBe('Mar 26');
  expect(consoleErrors).toEqual([]);
});

// ── F9 · Historial de bienestar: recuadro HOY ──
test('F9) el recuadro HOY sin registro dice «Sin registro hoy» y con registro «1 día registrado»', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    const hoy = getActiveDate(), ayer = _wbAddDias(hoy, -1);
    const host = document.createElement('div'); document.body.appendChild(host);
    S.sleepLog = { [ayer]: { hours: 7 } };
    mountBienestarHistory(host);
    const sinHoy = host.querySelector('.wb-pulse-cell.is-hero .wb-pulse-sub').textContent.trim();
    S.sleepLog = { [ayer]: { hours: 7 }, [hoy]: { hours: 8 } };
    renderBienestarHistory();
    const conHoy = host.querySelector('.wb-pulse-cell.is-hero .wb-pulse-sub').textContent.trim();
    const sem = host.querySelectorAll('.wb-pulse-cell .wb-pulse-sub')[1].textContent.trim();
    return { sinHoy, conHoy, sem };
  });
  expect(r.sinHoy).toBe('Sin registro hoy');
  expect(r.conHoy).toBe('1 día registrado');
  expect(r.sem).toBe('2 días registrados');
  expect(consoleErrors).toEqual([]);
});

// ── F4 · Compra cubierta: «Quién» se elige de una lista de cuentas «A cobrar» ──
const HOY = '2026-10-27';
async function preparar(page, { conPapa = true } = {}) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, conPapa }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [
      { id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' },
      ...(conPapa ? [
        { id: 'ap', name: 'A cobrar · Papá', type: 'prestamo', balance: 100000, currency: 'ARS', icon: '🤝' },
        { id: 'at', name: 'A cobrar · Tía', type: 'prestamo', balance: 0, currency: 'ARS', icon: '🤝' },
        { id: 'pr', name: 'Préstamo hipotecario', type: 'prestamo', balance: -5000, currency: 'ARS', icon: '🏠' },
      ] : []),
    ];
    S.cards = [{ id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' }];
    S.transactions = []; S.cardCharges = []; S.cardPayments = []; S.moves = []; S.coverCollections = [];
    txnActiveMonth = hoy.slice(0, 7);
    renderFinanzasTab();
  }, { hoy: HOY, conPapa });
}
async function abrirCubierta(page, monto = 300000) {
  await abrirCompraDesdeMovimientos(page);
  await llenarCompra(page, { monto, nombre: 'Cuota', fecha: '2026-10-15', modo: 'nowInst', cuotas: 3 });
  await page.check('#ccChCover');
  await expect(page.locator('#ccCoverBox')).toBeVisible();
}
const cuentas = (page) => page.evaluate(() => S.accounts.map((a) => ({ id: a.id, name: a.name, balance: a.balance })));

test('F4) «Quién» es un selector con las cuentas «A cobrar» (por id) y «+ Nueva persona»; elegir una no crea cuentas', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await abrirCubierta(cmPage);
  const sel = cmPage.locator('#ccCoverWho');
  expect(await sel.evaluate((e) => e.tagName)).toBe('SELECT');
  expect(await sel.locator('option').evaluateAll((os) => os.map((o) => [o.value, o.textContent]))).toEqual([['ap', 'Papá'], ['at', 'Tía'], ['__new__', '+ Nueva persona']]);
  await expect(sel).toHaveValue('ap');
  await expect(cmPage.locator('#ccCoverNewRow')).toBeHidden();
  await foto(cmPage, `f4-elegir-${cmPage.viewportSize().width}`);
  await sel.selectOption('at');
  await guardarCompra(cmPage);
  const ch = await cmPage.evaluate(() => S.cardCharges[0].cover);
  expect(ch).toMatchObject({ accountId: 'at', who: 'Tía' });
  const c = await cuentas(cmPage);
  expect(c.length).toBe(4);
  expect(c.find((a) => a.id === 'at').balance).toBe(300000);
  expect(c.find((a) => a.id === 'ap').balance).toBe(100000);
  expect(consoleErrors).toEqual([]);
});

test('F4) «+ Nueva persona» pide el nombre y crea la cuenta «A cobrar · nombre»', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await abrirCubierta(cmPage);
  await cmPage.selectOption('#ccCoverWho', '__new__');
  await expect(cmPage.locator('#ccCoverNewRow')).toBeVisible();
  await foto(cmPage, `f4-nueva-${cmPage.viewportSize().width}`);
  await cmPage.fill('#ccCoverNew', 'Abuela');
  await guardarCompra(cmPage);
  const c = await cuentas(cmPage);
  const nueva = c.find((a) => a.name === 'A cobrar · Abuela');
  expect(nueva).toBeTruthy();
  expect(nueva.balance).toBe(300000);
  expect(await cmPage.evaluate(() => S.cardCharges[0].cover.accountId)).toBe(nueva.id);
  expect(c.length).toBe(5);
  expect(consoleErrors).toEqual([]);
});

test('F4) escribir en «Nueva persona» un nombre que ya existe (Papa / papá) no crea una segunda cuenta: pide elegirla de la lista', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await abrirCubierta(cmPage);
  await cmPage.selectOption('#ccCoverWho', '__new__');
  await cmPage.fill('#ccCoverNew', 'papa');
  await cmPage.click('#modal-add-txn .btn-primary');
  await expect(cmPage.locator('#ccChErr')).toContainText('Ya existe');
  await expect(cmPage.locator('#modal-add-txn')).toHaveClass(/open/);
  expect((await cuentas(cmPage)).length).toBe(4);
  expect(await cmPage.evaluate(() => S.cardCharges.length)).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test('F4) sin ninguna cuenta «A cobrar»: queda «+ Nueva persona» con el nombre a escribir', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, { conPapa: false });
  await abrirCubierta(cmPage);
  await expect(cmPage.locator('#ccCoverWho')).toHaveValue('__new__');
  await expect(cmPage.locator('#ccCoverNewRow')).toBeVisible();
  await cmPage.fill('#ccCoverNew', 'Papá');
  await guardarCompra(cmPage);
  expect((await cuentas(cmPage)).find((a) => a.name === 'A cobrar · Papá').balance).toBe(300000);
  expect(consoleErrors).toEqual([]);
});

test('F4) una compra vieja que solo guardó el nombre (sin id) se vincula a su cuenta al editarla', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await abrirCubierta(cmPage);
  await guardarCompra(cmPage);   // alta normal: queda cover { accountId:'ap', who:'Papá' }
  await cmPage.evaluate(() => { const c = S.cardCharges[0].cover; c.accountId = ''; c.who = 'papá'; });   // dato viejo: solo el nombre, con otra grafía
  await abrirTarjetas(cmPage, 'compras');
  await cmPage.locator('#cardChargeList .cc-chg').first().getByRole('button', { name: 'Editar compra' }).click();
  await expect(cmPage.locator('#modal-add-txn')).toHaveClass(/open/);
  await expect(cmPage.locator('#ccCoverWho')).toHaveValue('ap');
  expect(consoleErrors).toEqual([]);
});
