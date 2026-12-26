// Vista Cuotas abierta con datos viejos (el otro equipo pagó o deshizo): el toque hace lo que la casilla mostraba, nunca lo contrario.
// El cambio llega por _applyRemoteState; `_redibujarRemoto` se apaga para que la ventana quede sin enterarse. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-11-28';   // Visa ya cerró el 27/11 (vence 10/12)
const VISA = { id: 'visa', name: 'Visa', limit: 5000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'banco' };
const COMPRAS = [
  { id: 'q1', cardId: 'visa', date: '2026-11-01', amount: 1200000, mode: 'nowInst', installments: 12, name: 'Heladera' },
  { id: 'q3', cardId: 'visa', date: '2026-11-25', amount: 1200000, mode: 'nowInst', installments: 12, name: 'Notebook' },
];
const KEY = 'auto:visa:2026-12-10';

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

async function preparar(page) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, compras, card }) => {
    window.T = { toasts: [], guardados: 0 };
    window.showToast = (m) => T.toasts.push(String(m));
    window.saveState = () => { T.guardados++; };   // no sube nada: la nube de prueba no tiene lo del otro equipo
    window.getActiveDate = () => hoy;
    S.accounts = [{ id: 'banco', name: 'Banco', type: 'bank', balance: 5000000, currency: 'ARS', icon: '🏦' }];
    S.cards = [card];
    S.transactions = []; S.cardCharges = compras.map((c) => ({ category: '', ...c })); S.cardPayments = []; S.cardDues = []; S.moves = [];
    renderFinanzasTab();
  }, { hoy: HOY, compras: COMPRAS, card: VISA });
  await page.locator('#ccCuotasOpen').click();
  await expect(page.locator('#ov-cuotas')).toHaveClass(/show/);
}
const dialogos = (page) => { const l = []; page.on('dialog', (d) => { l.push(d.message()); d.accept(); }); return l; };
const plata = (page) => page.evaluate(() => ({ saldo: S.accounts[0].balance, pagos: S.cardPayments.length, pendiente: CMCuotas.datos().total }));
const casilla = (page, id = 'q1') => page.locator(`#ov-cuotas .cq-row[data-charge-id="${id}"] .cq-ck`);
// El otro equipo hace `cambio` y llega acá; la ventana no se entera (como con el redibujo en espera).
const llegaSinRedibujar = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};   // un guardado en espera contra la nube de prueba (sin lo del otro equipo) lo desharía
  window._redibujarRemoto = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
  T.toasts.length = 0; T.guardados = 0;
}, String(cambio));
const pagadoAlla = (s) => { s.cardPayments.push({ id: 'auto:visa:2026-12-10', key: 'auto:visa:2026-12-10', cardId: 'visa', date: '2026-12-10', amount: 200000, accountId: 'banco', kind: 'auto', via: 'cuotas' }); s.accounts[0].balance -= 200000; };
const deshechoAlla = (s) => { s.cardPayments = []; s.accounts[0].balance += 200000; };

const SIN_PAGAR = { saldo: 5000000, pagos: 0, pendiente: 2400000 };
const PAGADO = { saldo: 4800000, pagos: 1, pendiente: SIN_PAGAR.pendiente - 200000 };

test('pagado en el otro equipo: tocar la casilla todavía vacía NO deshace el pago', async ({ cmPage: page }) => {
  await preparar(page);
  const d = dialogos(page);
  expect(await plata(page)).toEqual(SIN_PAGAR);
  await llegaSinRedibujar(page, pagadoAlla);
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'false');
  await casilla(page).focus();
  await page.keyboard.press('Enter');
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'true');
  expect(await plata(page)).toEqual(PAGADO);
  expect(await page.evaluate(() => T)).toEqual({ toasts: ['Ese resumen ya se pagó en el otro equipo'], guardados: 0 });
  await expect(casilla(page)).toBeFocused();
  expect(d).toEqual([]);
});

test('deshecho en el otro equipo: tocar la casilla todavía tildada NO vuelve a pagar', async ({ cmPage: page }) => {
  await preparar(page);
  const d = dialogos(page);
  await casilla(page).click();   // pago normal desde acá
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'true');
  expect(await plata(page)).toEqual(PAGADO);
  await llegaSinRedibujar(page, deshechoAlla);
  d.length = 0;
  await casilla(page).click();
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'false');
  expect(await plata(page)).toEqual(SIN_PAGAR);
  expect(await page.evaluate(() => T)).toEqual({ toasts: ['Ese pago ya se deshizo en el otro equipo'], guardados: 0 });
  expect(d).toEqual([]);
});

test('anulado desde Pagos en el otro equipo: la casilla tildada no lo vuelve a pagar', async ({ cmPage: page }) => {
  await preparar(page);
  const d = dialogos(page);
  await casilla(page).click();
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'true');
  await llegaSinRedibujar(page, (s) => { Object.assign(s.cardPayments[0], { amount: 0, anulado: true }); s.accounts[0].balance += 200000; });
  d.length = 0;
  await casilla(page).click();
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'false');
  expect(await plata(page)).toEqual({ saldo: 5000000, pagos: 1, pendiente: SIN_PAGAR.pendiente });
  expect(await page.evaluate(() => T.guardados)).toBe(0);
  expect(d).toEqual([]);
});

test('la casilla de un resumen anterior (cerró otro con la ventana abierta) no paga el nuevo de un toque', async ({ cmPage: page }) => {
  await preparar(page);
  const d = dialogos(page);
  await casilla(page).click();
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => { window.getActiveDate = () => '2026-12-28'; T.toasts.length = 0; T.guardados = 0; });   // cerró el resumen que vence el 10/01
  d.length = 0;
  await casilla(page).click();
  await expect(casilla(page)).toHaveAttribute('aria-checked', 'false');   // ya muestra el resumen nuevo
  expect(await plata(page)).toEqual(PAGADO);
  expect(d).toEqual([]);
});

test('usos normales: pagar, deshacer y volver a pagar mueven lo mismo que antes', async ({ cmPage: page }) => {
  await preparar(page);
  const d = dialogos(page);
  for (const [esperado, tildada] of [[PAGADO, 'true'], [SIN_PAGAR, 'false'], [PAGADO, 'true']]) {
    await casilla(page).click();
    await expect(casilla(page)).toHaveAttribute('aria-checked', tildada);
    expect(await plata(page)).toEqual(esperado);
    await expect(casilla(page)).toBeFocused();
  }
  expect(d.length).toBe(2);   // confirma al pagar, no al deshacer
  expect(await page.evaluate((k) => S.cardPayments.map((p) => [p.key, p.amount]), KEY)).toEqual([[KEY, 200000]]);
});
