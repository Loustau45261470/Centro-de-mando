// Pagos de tarjeta (ola 1 de la auditoría de plata): lista "Pagos" con Deshacer, "Registrar pago de resumen" sin tarjeta
// elegida y con confirmaciones, borrar una compra ya pagada (vuelve a la cuenta o queda a favor) y el motor
// (compra cargada tarde en un resumen ya pagado, cuotas anteriores al arranque, saldo a favor, pago automático anulado).
// Cifras ficticias; todo mockeado. "Hoy" se fija pisando getActiveDate().
'use strict';
const { test, expect } = require('./support/fixtures');
const M = require('../tarjetas-motor.js');
const { abrirTarjetas, cerrarTarjetas } = require('./support/tarjetas-ui');

const HOY = '2026-12-01';
const RESET = Date.UTC(2026, 10, 5, 12);   // arranque 05/11/2026
const VISA = { id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 200000, payAccountId: 'uala', resetAt: RESET, resetDay: '2026-11-05' };
const MP = { id: 'mp', name: 'Mercado Pago', limit: 500000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala', resetAt: RESET, resetDay: '2026-11-05' };
const id = (ms) => ms.toString(36) + 'abcd';

async function preparar(page, { hoy = HOY, cards = [VISA, MP], compras = [], pagos = [] } = {}) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, cards, compras, pagos }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' }];
    S.cards = cards.map((c) => ({ ...c }));
    S.cardDues = cards.filter((c) => c.id === 'vis').map((c) => ({ id: 'cd:vis:2026-12-10', cardId: c.id, due: '2026-12-10', amount: 200000, setAt: '2026-11-05' }));
    S.transactions = []; S.moves = [];
    S.cardCharges = compras.map((c) => ({ category: '', ...c }));
    S.cardPayments = pagos.map((p) => ({ ...p }));
    renderFinanzasTab();
  }, { hoy, cards, compras, pagos });
}
const saldo = (p) => p.evaluate(() => S.accounts[0].balance);
const usado = (p, c = 'vis') => p.evaluate((i) => cardUsed(S.cards.find((x) => x.id === i)), c);
const pendiente = (p, c = 'vis') => p.evaluate((i) => {
  const card = S.cards.find((x) => x.id === i);
  return CMTarjetas.pendingDues(card, S.cardCharges, '1900-01-01', '2999-12-31', S.cardDues, S.cardPayments).map((d) => [d.dueDate, d.amount]);
}, c);
const irA = (p, hoy) => p.evaluate((h) => { window.getActiveDate = () => h; renderFinanzasTab(); }, hoy);
const fila = (p, name) => p.locator('#tj-pane-tarjetas .cc-row', { hasText: name });
async function abrirPagos(page, name) {
  await abrirTarjetas(page, 'tarjetas');
  const d = fila(page, name).locator('details.cc-pays');
  if (!(await d.evaluate((e) => e.open))) await d.locator('summary').click();
  return d;
}

test('lista Pagos: muestra fecha, monto, cuenta y tipo; Deshacer de un pago a mano devuelve la plata y lo borra', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page, { pagos: [{ id: id(RESET + 6e4), key: 'manual:' + id(RESET + 6e4), cardId: 'vis', date: '2026-11-20', amount: 50000, accountId: 'uala', kind: 'manual' }] });
  const d = await abrirPagos(page, 'Visa');
  const fila1 = d.locator('.cc-pay');
  await expect(fila1).toHaveCount(1);
  await expect(fila1).toContainText('20/11/2026');
  await expect(fila1).toContainText('$50.000');
  await expect(fila1).toContainText('A mano · Ualá');
  expect(await usado(page)).toBe(150000);
  let msg = '';
  page.once('dialog', (x) => { msg = x.message(); x.accept(); });
  await fila1.locator('button:has-text("Deshacer")').click();
  expect(msg).toContain('vuelven a "Ualá"');
  expect(await saldo(page)).toBe(1050000);
  expect(await usado(page)).toBe(200000);
  expect(await page.evaluate(() => S.cardPayments.length)).toBe(0);
  // La lista queda abierta tras redibujar.
  await expect(fila(page, 'Visa').locator('details.cc-pays')).toHaveAttribute('open', '');
  expect(consoleErrors).toEqual([]);
});

test('Deshacer un pago automático: vuelve la plata, queda "Deshecho" en $0, el vencimiento figura vencido y no se cobra de nuevo', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page, { hoy: '2026-12-10' });
  expect(await page.evaluate(() => S.cardPayments.map((p) => [p.key, p.amount]))).toEqual([['auto:vis:2026-12-10', 200000]]);
  expect(await saldo(page)).toBe(800000);
  const d = await abrirPagos(page, 'Visa');
  await expect(d.locator('.cc-pay')).toContainText('Automático · Ualá');
  let msg = '';
  page.once('dialog', (x) => { msg = x.message(); x.accept(); });
  await d.locator('button:has-text("Deshacer")').click();
  expect(msg).toContain('NO se cobra solo');
  expect(await saldo(page)).toBe(1000000);
  expect(await page.evaluate(() => S.cardPayments.map((p) => [p.key, p.amount, p.anulado]))).toEqual([['auto:vis:2026-12-10', 0, true]]);
  await expect(d.locator('.cc-pay')).toContainText('Deshecho');   // en lugar del monto
  await expect(d.locator('.cc-pay button')).toHaveCount(0);
  await irA(page, '2026-12-15');
  expect(await saldo(page)).toBe(1000000);   // no se recobra
  expect(await pendiente(page)).toEqual([['2026-12-10', 200000]]);
  expect(await usado(page)).toBe(200000);
  await abrirTarjetas(page, 'calendario');
  await expect(page.locator('#tj-pane-calendario .cc-due-card', { hasText: 'Visa' })).toContainText('Vencido el 10/12 sin pagar: $200.000');
  expect(consoleErrors).toEqual([]);
});

test('Registrar pago de resumen: sin tarjeta elegida y con lo que debe cada una; desde una tarjeta viene elegida', async ({ cmPage: page, consoleErrors }) => {
  await preparar(page);
  await abrirTarjetas(page, 'tarjetas');
  await page.click('#tj-pane-tarjetas button:has-text("Registrar pago de resumen")');
  await expect(page.locator('#ccPayCard')).toHaveValue('');
  await expect(page.locator('#ccPayCard option').nth(0)).toHaveText('— Elegí una tarjeta —');
  await expect(page.locator('#ccPayCard option').nth(1)).toHaveText('Visa · debés $200.000');
  await expect(page.locator('#ccPayCard option').nth(2)).toHaveText('Mercado Pago · debés $0');
  await page.fill('#ccPayAmount', '1000');
  await page.click('#modal-card-payment .btn-primary');
  await expect(page.locator('#ccPayErr')).toHaveText('Elegí una tarjeta.');
  await page.click('#modal-card-payment .btn-ghost');
  const d = await abrirPagos(page, 'Mercado Pago');
  await d.locator('button:has-text("Registrar pago")').click();
  await expect(page.locator('#ccPayCard')).toHaveValue('mp');
  await expect(page.locator('#ccPayAccount')).toHaveValue('uala');
  expect(consoleErrors).toEqual([]);
});

test('Registrar pago de resumen: si ese resumen ya se pagó pregunta (cuándo y cuánto); si supera lo usado también', async ({ cmPage: page }) => {
  await preparar(page, { hoy: '2026-12-11' });   // el 10/12 se pagó solo (200.000)
  await abrirTarjetas(page, 'tarjetas');
  await page.click('#tj-pane-tarjetas button:has-text("Registrar pago de resumen")');
  await page.selectOption('#ccPayCard', 'vis');
  await page.fill('#ccPayAmount', '200000');
  let msg = '';
  page.once('dialog', (x) => { msg = x.message(); x.dismiss(); });
  await page.click('#modal-card-payment .btn-primary');
  expect(msg).toContain('automático el 10/12/2026 por $200.000');
  expect(msg).toContain('Es más de lo que debés en Visa');
  await expect(page.locator('#modal-card-payment')).toHaveClass(/open/);
  expect(await saldo(page)).toBe(800000);
  page.once('dialog', (x) => x.accept());
  await page.click('#modal-card-payment .btn-primary');
  await expect(page.locator('#modal-card-payment')).not.toHaveClass(/open/);
  expect(await saldo(page)).toBe(600000);
  // Lo pagado de más queda a favor y lo dice.
  await expect(fila(page, 'Visa')).toContainText('Tenés $200.000 a favor');
});

for (const destino of ['cuenta', 'favor']) {
  test(`borrar una compra pagada desde Cuotas antes del vencimiento: pregunta y ${destino === 'cuenta' ? 'devuelve la plata' : 'la deja a favor'}`, async ({ cmPage: page, consoleErrors }) => {
    const c = { id: id(RESET + 6e4), cardId: 'mp', date: '2026-11-20', amount: 90000, mode: 'nowInst', installments: 3, name: 'Zapatillas' };
    await preparar(page, { compras: [c] });
    page.once('dialog', (x) => x.accept());   // la casilla confirma con el total del resumen (plata-ola2.spec.js)
    await page.evaluate((i) => CMCuotas.toggle(i), c.id);
    expect(await saldo(page)).toBe(970000);
    // Editar: se abre con lo de la tarjeta bloqueado (balance-vs-credito.spec.js); la tarjeta no se puede cambiar.
    await page.evaluate((i) => openEditCardCharge(i), c.id);
    await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
    await expect(page.locator('#txnCardLock')).toContainText('Ya pagaste 1 cuota de esta compra');
    await expect(page.locator('#txnAccount')).toBeDisabled();
    await page.evaluate(() => closeModal('modal-add-txn'));
    await abrirTarjetas(page, 'compras');
    await page.locator('.cc-chg', { hasText: 'Zapatillas' }).locator('button[aria-label="Borrar compra"]').click();
    const v = page.locator('#modal-cc-borrar');
    await expect(v).toHaveClass(/open/);
    await expect(v).toContainText('De esta compra ya pagaste $30.000');
    await v.locator(destino === 'cuenta' ? '#ccDelCuenta' : '#ccDelFavor').click();
    await expect(v).not.toHaveClass(/open/);
    expect(await page.evaluate(() => S.cardCharges.length)).toBe(0);
    expect(await saldo(page)).toBe(destino === 'cuenta' ? 1000000 : 970000);
    expect(await usado(page, 'mp')).toBe(destino === 'cuenta' ? 0 : -30000);
    // Lo que queda a favor se usa en lo próximo.
    await page.evaluate((u) => { S.cardCharges.push({ id: uid(), cardId: 'mp', date: '2026-12-01', amount: 50000, mode: 'now1', name: 'Libro', category: '' }); renderFinanzasTab(); });
    expect(await pendiente(page, 'mp')).toEqual([['2027-01-10', destino === 'cuenta' ? 50000 : 20000]]);   // cierra el 27/12
    expect(consoleErrors).toEqual([]);
  });
}

test('Cuotas: un pago automático anulado cuenta como no pagado y la casilla lo vuelve a pagar', async ({ cmPage: page, consoleErrors }) => {
  const c = { id: id(RESET + 6e4), cardId: 'mp', date: '2026-11-01', amount: 90000, mode: 'nowInst', installments: 3, name: 'Kimono' };
  await preparar(page, { hoy: '2026-11-28', compras: [c],
    pagos: [{ id: 'auto:mp:2026-11-10', key: 'auto:mp:2026-11-10', cardId: 'mp', date: '2026-11-10', amount: 0, anulado: true, accountId: 'uala', kind: 'auto' }] });
  expect(await saldo(page)).toBe(1000000);   // anulado: no se cobra solo
  const est = await page.evaluate((i) => CMCuotas.datos().items.find((x) => x.ch.id === i).est, c.id);
  expect(est[0]).not.toBe('pagada');
  page.once('dialog', (x) => x.accept());
  await page.evaluate((i) => CMCuotas.toggle(i), c.id);   // la casilla del último resumen cerrado (vence 10/12)
  expect(await page.evaluate(() => S.cardPayments.filter((p) => p.key === 'auto:mp:2026-12-10').map((p) => p.amount))).toEqual([30000]);
  expect(consoleErrors).toEqual([]);
});

test('390: la lista Pagos y la ventana de borrar no tienen scroll horizontal', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const c = { id: id(RESET + 6e4), cardId: 'vis', date: '2026-11-20', amount: 90000, mode: 'now1', name: 'Una compra con un nombre bastante largo para probar' };
  await preparar(page, { hoy: '2026-12-10', compras: [c] });
  const d = await abrirPagos(page, 'Visa');
  await expect(d.locator('.cc-pay')).toHaveCount(1);
  const pane = await page.evaluate(() => { const b = document.querySelector('#ov-tarjetas .cm-ov-body'); return b.scrollWidth - b.clientWidth; });
  expect(pane).toBeLessThanOrEqual(1);   // 1 px: el marco decorativo ::after (right:-4px) de .btn-ghost en pantallas con mouse; ningún elemento real se sale (mismo criterio que budgets.spec)
  const btn = await d.locator('.cc-pay button').boundingBox();
  const li = await d.locator('.cc-pay').boundingBox();
  expect(btn.x + btn.width).toBeGreaterThan(li.x + li.width - 4);   // el botón va a la derecha
  await abrirTarjetas(page, 'compras');
  await page.locator('.cc-chg button[aria-label="Borrar compra"]').click();
  const m = page.locator('#modal-cc-borrar .modal');
  await expect(m).toBeVisible();
  await m.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const ov = await m.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
  expect(ov.sw).toBeLessThanOrEqual(ov.cw + 1);
  const b = await m.boundingBox();
  expect(b.x + b.width).toBeLessThanOrEqual(391);
  await page.locator('#modal-cc-borrar button:has-text("Cancelar")').click();
});

test.describe('motor (Node)', () => {
  const t0 = Date.UTC(2026, 10, 5, 12), ID = (ms) => ms.toString(36) + 'abcd';
  // Caso real: arranque 05/11 (cierra el 5, vence el 10), compra del 01/11 cargada después del pago automático del 10/11,
  // y un pago a mano fechado 01/12.
  const card = { id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 5, dueDay: 10, openingUsed: 198737, resetAt: t0, resetDay: '2026-11-05' };
  const dues = [{ id: 'cd:nar:2026-11-10', cardId: 'nar', due: '2026-11-10', amount: 98737 }, { id: 'cd:nar:2026-12-10', cardId: 'nar', due: '2026-12-10', amount: 100000 }];
  const auto = { id: 'auto:nar:2026-11-10', key: 'auto:nar:2026-11-10', cardId: 'nar', date: '2026-11-10', amount: 98737, kind: 'auto' };
  const compra = { id: ID(t0 + 6 * 864e5), cardId: 'nar', date: '2026-11-01', amount: 40900, mode: 'now1' };
  const sumP = (pd) => Math.round(pd.reduce((s, d) => s + d.amount, 0) * 100) / 100;
  const chk = (charges, pays) => {
    const u = M.used(card, charges, pays), pd = M.pendingDues(card, charges, '1900-01-01', '2999-12-31', dues, pays);
    expect(Math.max(0, u)).toBe(sumP(pd));
    return { u, pd: pd.map((d) => [d.dueDate, d.amount]) };
  };

  test('caso real: Usado = Σ pendientes en cada paso', () => {
    expect(chk([], [])).toEqual({ u: 198737, pd: [['2026-11-10', 98737], ['2026-12-10', 100000]] });
    expect(chk([], [auto])).toEqual({ u: 100000, pd: [['2026-12-10', 100000]] });
    // La compra del 01/11 cae en el resumen del 10/11, que ya se pagó: queda pendiente (no desaparece)
    expect(chk([compra], [auto])).toEqual({ u: 140900, pd: [['2026-11-10', 40900], ['2026-12-10', 100000]] });
    // El pago a mano del 01/12 cubre primero lo que quedó del 10/11, después el 10/12
    const pago = (amount) => ({ id: ID(t0 + 26 * 864e5), key: 'manual:x', cardId: 'nar', date: '2026-12-01', amount, kind: 'manual' });
    expect(chk([compra], [auto, pago(50000)])).toEqual({ u: 90900, pd: [['2026-12-10', 90900]] });
    expect(chk([compra], [auto, pago(140900)])).toEqual({ u: 0, pd: [] });
    // De más: saldo a favor (usado negativo, nada pendiente) que se usa en la compra siguiente
    expect(chk([compra], [auto, pago(211650)])).toEqual({ u: -70750, pd: [] });
    const otra = { id: ID(t0 + 27 * 864e5), cardId: 'nar', date: '2026-12-02', amount: 100000, mode: 'now1' };
    expect(chk([compra, otra], [auto, pago(211650)])).toEqual({ u: 29250, pd: [['2026-12-10', 29250]] });
  });

  test('cuotas que vencían antes del arranque no suman al Usado ni al calendario', () => {
    const vieja = { id: ID(t0 + 864e5), cardId: 'nar', date: '2026-07-01', amount: 120000, mode: 'nowInst', installments: 12 };
    const r = chk([vieja], []);
    expect(r.u).toBe(198737 + 80000);   // vencen desde el 10/11: 8 de 12 cuotas (jul a oct ya pasaron)
  });

  test('el automático que pagó de más (compra borrada) queda a favor; un automático anulado deja su vencimiento pendiente', () => {
    const autoDic = { id: 'auto:nar:2026-12-10', key: 'auto:nar:2026-12-10', cardId: 'nar', date: '2026-12-10', amount: 140000, kind: 'auto' };
    expect(chk([], [auto, autoDic])).toEqual({ u: -40000, pd: [] });
    const otra = { id: ID(t0 + 40 * 864e5), cardId: 'nar', date: '2026-12-15', amount: 60000, mode: 'now1' };
    expect(chk([otra], [auto, autoDic])).toEqual({ u: 20000, pd: [['2027-01-10', 20000]] });
    const anulado = { ...auto, amount: 0, anulado: true };
    expect(chk([], [anulado])).toEqual({ u: 198737, pd: [['2026-11-10', 98737], ['2026-12-10', 100000]] });
    // Sin arranque también: el anulado no cierra su vencimiento
    const sin = { ...card, resetAt: undefined, resetDay: undefined, openingUsed: 0 };
    const c1 = { id: 'c1', cardId: 'nar', date: '2026-11-01', amount: 5000, mode: 'now1' };
    expect(M.pendingDues(sin, [c1], '1900-01-01', '2999-12-31', [], [anulado]).map((d) => [d.dueDate, d.amount])).toEqual([['2026-11-10', 5000]]);
    expect(M.pendingDues(sin, [c1], '1900-01-01', '2999-12-31', [], [auto]).map((d) => [d.dueDate, d.amount])).toEqual([]);
  });
});
