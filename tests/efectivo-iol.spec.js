// Efectivo de la cuenta IOL: aparece en Mis tenencias y en Patrimonio (cuenta «Efectivo IOL», pesos y dólares).
// Todo mockeado: nunca se toca el Worker real ni IOL.
'use strict';
const { test, expect } = require('./support/fixtures');
const { subpestana } = require('./support/tenencias-ui');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization', 'access-control-expose-headers': 'x-cartera-fuente' };
const t = (simbolo, tipo, valorizado) => ({ simbolo, descripcion: simbolo, tipo, cantidad: 1, comprometido: 0, precio: valorizado, variacionDiariaPct: 0, valorizado, ppc: valorizado, rendimientoPct: 0, rendimientoMonto: 0 });
const TENENCIAS = [t('A1', 'CEDEARS', 100000), t('B1', 'TIT. PUBLICOS', 100000)];
const efectivo = (ars, usd = 0) => ({ ARS: { disponible: ars, saldo: ars }, USD: { disponible: usd, saldo: usd } });
const resp = (generado, ef) => ({ generado, tenencias: TENENCIAS, totales: { valorizado: 200000, variacionPct: null }, efectivo: ef });
const GEN = '2026-12-15T15:00:00Z';
const CUENTAS = [
  { id: 'a', name: 'Acciones', type: 'invest', balance: 1, currency: 'ARS', icon: '📈' },
  { id: 'c', name: 'Ualá', type: 'bank', balance: 300, currency: 'ARS', icon: '🏦' },
];

async function preparar(page, { cuentas = CUENTAS, cuerpo = resp(GEN, efectivo(400000)) } = {}) {
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (req.url().includes('/datos/')) return r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: '{}' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });
  });
  await page.evaluate((c) => {
    _auth.currentUser.getIdToken = async () => 'token-de-prueba';
    S.accounts = JSON.parse(JSON.stringify(c));
    S.nwHistory = [];
  }, cuentas);
}
const sync = (page, tot, gen = GEN) => page.evaluate(([x, g]) => syncCuentasDesdeCartera(x, g), [tot, gen]);
const cuentas = (page) => page.evaluate(() => S.accounts.map((a) => ({ name: a.name, balance: a.balance, currency: a.currency, type: a.type, fuente: a.fuente || null })));
const nw = (page) => page.evaluate(() => calcNetWorth());

test.describe('Efectivo de IOL en Cartera y Patrimonio', () => {
  test('con efectivo 400.000 se crea la cuenta Efectivo IOL y el patrimonio sube 400.000', async ({ cmPage: page }) => {
    await preparar(page);
    const antes = await nw(page);
    // Acciones 1 → 100.000 (+99.999) por la misma sincronización; el resto del salto es el efectivo
    expect(await sync(page, await page.evaluate((d) => Tenencias.totalesPorGrupo(d), resp(GEN, efectivo(400000))))).toBe(true);
    const ef = (await cuentas(page)).filter((a) => a.name === 'Efectivo IOL');
    expect(ef).toEqual([{ name: 'Efectivo IOL', balance: 400000, currency: 'ARS', type: 'invest', fuente: 'cartera:efectivo' }]);
    expect(await nw(page)).toBe(antes + 99999 + 400000);
  });

  test('una cuenta manual «Efectivo IOL» ya existente se vincula y no se duplica', async ({ cmPage: page }) => {
    await preparar(page, { cuentas: [...CUENTAS, { id: 'm', name: '  Efectivo IOL ', type: 'bank', balance: 10, currency: 'ARS', icon: '🏦' }] });
    await sync(page, { acciones: 0, bonos: 0, efectivoARS: 400000, efectivoUSD: 0 });
    const lista = await cuentas(page);
    expect(lista).toHaveLength(3);
    const m = lista.find((a) => a.fuente === 'cartera:efectivo');
    expect(m.balance).toBe(400000);
    expect(m.type).toBe('bank');
  });

  test('con efectivo null las cuentas de efectivo no cambian', async ({ cmPage: page }) => {
    await preparar(page, { cuentas: [...CUENTAS, { id: 'm', name: 'Efectivo IOL', type: 'invest', balance: 777, currency: 'ARS', icon: '💵', fuente: 'cartera:efectivo' }] });
    const tot = await page.evaluate((d) => Tenencias.totalesPorGrupo(d), resp(GEN, null));
    expect(tot.efectivoARS).toBeNull();
    expect(tot.efectivoUSD).toBeNull();
    await sync(page, tot);
    const lista = await cuentas(page);
    expect(lista).toHaveLength(3);
    expect(lista.find((a) => a.name === 'Efectivo IOL').balance).toBe(777);
    // y sin cuenta previa, tampoco se crea
    await page.evaluate(() => { S.accounts = S.accounts.filter((a) => a.id !== 'm'); });
    await sync(page, tot, '2026-12-15T16:00:00Z');
    expect(await page.evaluate(() => S.accounts.length)).toBe(2);
  });

  test('un dato más viejo no pisa uno más nuevo', async ({ cmPage: page }) => {
    await preparar(page);
    await sync(page, { acciones: 0, bonos: 0, efectivoARS: 400000, efectivoUSD: null }, '2026-12-15T15:00:00Z');
    await sync(page, { acciones: 0, bonos: 0, efectivoARS: 1, efectivoUSD: null }, '2026-12-15T09:00:00Z');
    expect((await cuentas(page)).find((a) => a.name === 'Efectivo IOL').balance).toBe(400000);
    await sync(page, { acciones: 0, bonos: 0, efectivoARS: 0, efectivoUSD: null }, '2026-12-15T18:00:00Z');   // retiró todo: baja a 0
    expect((await cuentas(page)).find((a) => a.name === 'Efectivo IOL').balance).toBe(0);
  });

  test('dólares: no se crea sola (el patrimonio no convierte monedas); si existe una cuenta USD «Efectivo IOL USD» se actualiza', async ({ cmPage: page }) => {
    await preparar(page);
    await sync(page, { acciones: 0, bonos: 0, efectivoARS: 400000, efectivoUSD: 250.5 }, '2026-12-15T16:00:00Z');
    expect((await cuentas(page)).filter((a) => a.currency === 'USD')).toHaveLength(0);
    await page.evaluate(() => { S.accounts.push({ id: 'usdm', name: 'Efectivo IOL USD', type: 'invest', balance: 0, currency: 'USD' }); });
    await sync(page, { acciones: 0, bonos: 0, efectivoARS: 400000, efectivoUSD: 250.5 }, '2026-12-15T17:00:00Z');
    const usd = (await cuentas(page)).filter((a) => a.currency === 'USD');
    expect(usd).toHaveLength(1);
    expect(usd[0]).toMatchObject({ name: 'Efectivo IOL USD', balance: 250.5, fuente: 'cartera:efectivo-usd' });
  });
  test('la fila «Efectivo en IOL» aparece en Mis tenencias y el % cartera suma 100 con el efectivo', async ({ cmPage: page }) => {
    await preparar(page, { cuerpo: resp(GEN, efectivo(400000, 120)) });
    await page.evaluate(() => CarteraOverlay.open());
    await subpestana(page, 'posiciones');
    const card = page.locator('#cov-pane-tenencias .ten-efectivo');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Efectivo en IOL');
    await expect(card).toContainText('400.000');
    await expect(card).toContainText('US$ 120');
    // total del encabezado = posiciones (200.000) + efectivo (400.000)
    await expect(page.locator('#cov-pane-tenencias .ten-hero-num')).toContainText('600.000');
    // A1 pesa 100.000 de 600.000 = 16,7 %
    await expect(page.locator('#cov-pane-tenencias .ten-row[data-simbolo="A1"]')).toContainText('16.7%');
  });
});
