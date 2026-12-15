'use strict';
// Cartera › Historial lista TODAS las ventas: las hechas en IOL (Worker /rendimiento/operaciones) y las registradas a mano,
// sin duplicar la misma venta. Todo con datos inventados y el Worker mockeado: nunca IOL ni Firestore reales.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./support/fixtures');

const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cartera-tenencias.json'), 'utf8'));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
const RUTA = '**/cdm-push-worker.tobiasloustau11.workers.dev/**';

const op = (numero, tipo, simbolo, fecha, cantidad, precio, extra = {}) =>
  ({ numero, fecha, tipo, simbolo, mercado: 'BCBA', moneda: 'ARS', cantidad, precio, monto: cantidad * precio, comision: null, ...extra });

// ops === null → el Worker devuelve 503 (caído).
async function abrir(page, { ops, carteraTx = [] }) {
  const llamadas = [];
  await page.route(RUTA, (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    llamadas.push(u.pathname + u.search);
    if (u.pathname === '/rendimiento/operaciones' && ops) {
      return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ desde: '2024-01-01', operaciones: ops, efectivo: null, comisionesPendientes: 0 }) });
    }
    if (u.pathname === '/datos/tenencias.json') return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(FIX) });
    return r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
  });
  await page.clock.setFixedTime(new Date('2026-12-15T15:00:00-03:00'));
  await page.evaluate((tx) => {
    _auth.currentUser.getIdToken = async () => 'token-de-prueba';
    S.accounts = [{ id: 'inv', name: 'Inversiones', type: 'invest', balance: 1000000, currency: 'ARS', icon: '📈' }];
    S.transactions = []; S.moves = []; S.carteraTx = tx;
  }, carteraTx);
  await page.evaluate(() => CarteraOverlay.open());
  await page.evaluate(() => CarteraOverlay._tab('historial'));
  return llamadas;
}

const filas = (page) => page.locator('#cov-pane-historial .ten-vta-row');

test.describe('Historial con las ventas de IOL', () => {
  test('una venta hecha en IOL aparece con su resultado y marca «vendiste todo»', async ({ cmPage: page }) => {
    // El ejemplo del pedido: 100 unidades compradas a $3.000 y vendidas a $4.000
    const ll = await abrir(page, { ops: [
      op(1, 'compra', 'TESTX', '2026-06-01', 100, 3000),
      op(2, 'venta', 'TESTX', '2026-12-10', 100, 4000),
      op(3, 'dividendo', 'TESTX', '2026-12-11', null, null, { monto: 50 }),
    ] });
    await expect(filas(page)).toHaveCount(1);
    const f = filas(page).first();
    await expect(f).toContainText('TESTX');
    await expect(f).toContainText('10/12/26');
    await expect(f).toContainText('100 × $4.000');
    await expect(f).toContainText('$400.000');
    await expect(f).toContainText('+$100.000');
    await expect(f).toContainText('+33.33%');
    await expect(f).toContainText('vendiste todo');
    await expect(page.locator('#cov-pane-historial .ten-hist-aviso')).toHaveCount(0);
    // ventana estable: 1/1 de hace dos años (no rompe la caché del Worker)
    expect(ll.some((x) => x === '/rendimiento/operaciones?desde=2024-01-01')).toBe(true);
  });

  test('una venta manual y la misma de IOL son una sola fila', async ({ cmPage: page }) => {
    await abrir(page, {
      carteraTx: [{ id: 'm1', simbolo: 'TESTA', fecha: '2026-12-10', ts: Date.parse('2026-12-10T12:00:00Z'), unidades: 10, precio: 1500,
        costoUnit: 1260, costo: 12600, resultado: 2400, fechaCompra: '2026-03-10', cierra: false }],
      ops: [op(7, 'venta', 'TESTA', '2026-12-11', 10, 1500), op(8, 'venta', 'TESTB', '2026-12-12', 2, 2500)],   // TESTA ±1 día: misma venta
    });
    await expect(filas(page)).toHaveCount(2);
    await expect(filas(page).nth(0)).toContainText('TESTB');   // la más nueva primero
    await expect(filas(page).nth(1)).toContainText('TESTA');
    await expect(filas(page).nth(1)).toContainText('+$2.400');   // el costo sale de lo que registró la app
    await expect(filas(page).nth(1)).not.toContainText('vendiste todo');
  });

  test('sin costo confiable muestra «—» y no inventa el resultado', async ({ cmPage: page }) => {
    await abrir(page, { ops: [op(9, 'venta', 'TESTZ', '2026-12-09', 5, 800)] });   // sin compras en la ventana
    await expect(filas(page)).toHaveCount(1);
    const f = filas(page).first();
    await expect(f).toContainText('$4.000');
    await expect(f.locator('.ten-vta-res')).toHaveText('—');
    await expect(f).not.toContainText('vendiste todo');
  });

  test('con el Worker caído avisa y deja las ventas manuales como hoy', async ({ cmPage: page }) => {
    await abrir(page, {
      ops: null,
      carteraTx: [{ id: 'm2', simbolo: 'TESTB', fecha: '2026-12-05', ts: Date.parse('2026-12-05T12:00:00Z'), unidades: 4, precio: 2200,
        costoUnit: 1800, costo: 7200, resultado: 1600, fechaCompra: '2026-02-01', cierra: false }],
    });
    await expect(page.locator('#cov-pane-historial .ten-hist-aviso')).toContainText('No se pudieron traer las ventas de IOL');
    await expect(filas(page)).toHaveCount(1);
    await expect(filas(page).first()).toContainText('TESTB');
    await expect(filas(page).first()).toContainText('+$1.600');
  });
});
