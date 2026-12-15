'use strict';
// Registrar una venta a mano no debe tocar el saldo de las cuentas que reescribe el sync con IOL (fuente 'cartera:*'):
// si el sync ya trajo la venta, moverlas cuenta dos veces. Con cuentas comunes todo sigue igual que siempre.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./support/fixtures');

const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cartera-tenencias.json'), 'utf8'));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
const CUENTAS = [
  { id: 'acc', name: 'Acciones', type: 'invest', balance: 150000, currency: 'ARS', icon: '📈', fuente: 'cartera:acciones' },
  { id: 'efe', name: 'Efectivo IOL', type: 'invest', balance: 400000, currency: 'ARS', icon: '💵', fuente: 'cartera:efectivo' },
  { id: 'uala', name: 'Ualá', type: 'bank', balance: 200000, currency: 'ARS', icon: '🏦' },
  { id: 'inv', name: 'Inversiones', type: 'invest', balance: 1000000, currency: 'ARS', icon: '📈' },
];

async function preparar(page) {
  const llamadas = [];
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    llamadas.push(u.pathname + u.search);
    return r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
  });
  await page.evaluate((c) => {
    _auth.currentUser.getIdToken = async () => 'token-de-prueba';
    S.accounts = JSON.parse(JSON.stringify(c));
    S.transactions = []; S.moves = []; S.carteraTx = [];
  }, CUENTAS);
  return llamadas;
}

// TESTA: 10 unidades, costo 1.260 → costo 12.600; a 1.500 se cobran 15.000; resultado +2.400
const vender = (page, fromId, toId) => page.evaluate(([t, g, f, d]) =>
  registrarVentaCartera({ t, generado: g, unidades: 10, precio: 1500, fromId: f, toId: d }), [FIX.tenencias[0], FIX.generado, fromId, toId]);
const saldos = (page) => page.evaluate(() => Object.fromEntries(S.accounts.map((a) => [a.id, a.balance])));

test.describe('Venta a mano y cuentas del sync con IOL', () => {
  test('con destino Efectivo IOL (ya sincronizado) el patrimonio no sube dos veces', async ({ cmPage: page }) => {
    const llamadas = await preparar(page);
    const nwAntes = await page.evaluate(() => calcNetWorth());
    const r = await vender(page, 'acc', 'efe');
    expect(r.ok).toBe(true);
    expect(await saldos(page)).toEqual({ acc: 150000, efe: 400000, uala: 200000, inv: 1000000 });
    expect(await page.evaluate(() => calcNetWorth())).toBe(nwAntes);
    // el registro de la venta y su movimiento de resultado se mantienen
    expect(await page.evaluate(() => S.carteraTx.length)).toBe(1);
    expect(await page.evaluate(() => S.transactions.map((t) => [t.name, t.type, t.amount, t.accountId]))).toEqual([['Venta TESTA', 'income', 2400, 'efe']]);
    // y se pidió la cartera fresca para que el sync deje los saldos reales
    await expect.poll(() => llamadas.includes('/cartera?fresh=1')).toBe(true);
  });

  test('con origen del sync y destino una cuenta común, la común recibe lo cobrado', async ({ cmPage: page }) => {
    await preparar(page);
    const r = await vender(page, 'acc', 'uala');
    expect(r.ok).toBe(true);
    expect(await saldos(page)).toEqual({ acc: 150000, efe: 400000, uala: 200000 + 12600 + 2400, inv: 1000000 });
  });

  test('con dos cuentas comunes queda exactamente como antes', async ({ cmPage: page }) => {
    const llamadas = await preparar(page);
    const r = await vender(page, 'inv', 'uala');
    expect(r.ok).toBe(true);
    expect(await saldos(page)).toEqual({ acc: 150000, efe: 400000, uala: 200000 + 12600 + 2400, inv: 1000000 - 12600 });
    await page.waitForTimeout(500);
    expect(llamadas.includes('/cartera?fresh=1')).toBe(false);   // sin cuentas del sync no hay refresco
  });
});
