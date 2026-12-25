// Venta cargada a mano sin internet, con la cuenta «Acciones» vinculada a IOL: la cuenta común se mueve en el momento y la vinculada espera
// la próxima lectura. Esa lectura tiene que reintentarse sola (volver la conexión / abrir la app), no recién mañana.
// Todo con el fixture inventado y el Worker simulado: nunca se toca el Worker real ni IOL.
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cartera-tenencias.json'), 'utf8'));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
// Antes de vender: Acciones = TESTA 150.000 + TESTB 20.000. La lectura posterior ya no trae TESTA.
const ANTES = 170000, DESPUES = 20000;
const CUENTAS = [
  { id: 'acc', name: 'Acciones', type: 'invest', balance: ANTES, currency: 'ARS', icon: '📈', fuente: 'cartera:acciones' },
  { id: 'uala', name: 'Ualá', type: 'bank', balance: 200000, currency: 'ARS', icon: '🏦' },
];
const POSTERIOR = FIX.tenencias.filter((t) => t.simbolo === 'TESTB');

// modo: 'sin-red' (el pedido no sale) | 'iol-caido' (502) | 'ok'. `generado` null = lectura hecha ahora.
async function simular(page) {
  const ctl = { modo: 'sin-red', llamadas: [], generado: null, tenencias: POSTERIOR };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (req.url().includes('/datos/tenencias.json')) return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(FIX) });
    if (!new URL(req.url()).pathname.endsWith('/cartera')) return r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: '{}' });
    ctl.llamadas.push(new URL(req.url()).searchParams.get('fresh') === '1' ? 'fresh' : 'normal');
    if (ctl.modo === 'sin-red') return r.abort('internetdisconnected');
    if (ctl.modo === 'iol-caido') return r.fulfill({ status: 502, contentType: 'application/json', headers: CORS, body: '{}' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS,
      body: JSON.stringify({ generado: ctl.generado || new Date().toISOString(), tenencias: ctl.tenencias, totales: { valorizado: 0, variacionPct: null } }) });
  });
  return ctl;
}

const conToken = (page) => page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; });
const saldo = (page, id = 'acc') => page.evaluate((i) => S.accounts.find((a) => a.id === i).balance, id);
const patrimonio = (page) => page.evaluate(() => calcNetWorth());
const conexion = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));
const volverALaApp = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

// Deja la marca «hoy ya se leyó», abre Cartera y carga la venta total de TESTA por el modal real.
async function venderSinRed(page, ctl) {
  await conToken(page);
  await page.evaluate((c) => {
    S.accounts = JSON.parse(JSON.stringify(c));
    S.transactions = []; S.moves = []; S.carteraTx = [];
    saveState();
    localStorage.setItem('cdm_carteraSyncDia', getActiveDate());
    CarteraOverlay.open();
  }, CUENTAS);
  await page.locator('#cov-pane-tenencias .ten-row[data-simbolo="TESTA"]').click();
  const antes = await patrimonio(page);
  await page.locator('.ten-venta-btn[data-simbolo="TESTA"]').click();
  await page.fill('#ventaUnidades', '100');
  await page.fill('#ventaPrecio', '1500');
  await page.selectOption('#ventaFrom', 'acc');
  await page.selectOption('#ventaTo', 'uala');
  ctl.llamadas.length = 0;   // abrir Cartera ya pidió una vez: se cuenta desde la venta
  await page.click('#ventaConfirmar');
  await expect(page.locator('#modal-venta-activo')).not.toHaveClass(/open/);
  return antes;
}

test.describe('Venta sin internet con cuenta vinculada', () => {
  test('vuelve la conexión: se lee sola y el patrimonio queda bien, sin recargar', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    const antes = await venderSinRed(page, ctl);
    await expect.poll(() => ctl.llamadas.filter((x) => x === 'fresh').length).toBe(1);
    const corrido = (await patrimonio(page)) - antes;
    console.log(`patrimonio real ${antes} · mostrado sin internet ${antes + corrido} · corrido ${corrido}`);
    expect(corrido).toBe(150000);

    ctl.modo = 'ok';
    await conexion(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    expect(await page.evaluate(() => localStorage.getItem('cdm_carteraSyncDia') === getActiveDate())).toBe(true);
    expect(ctl.llamadas).toEqual(['fresh', 'fresh']);

    await conexion(page);   // ya confirmada: ningún pedido más
    await volverALaApp(page);
    await page.waitForTimeout(500);
    expect(ctl.llamadas).toEqual(['fresh', 'fresh']);
  });

  test('cerrar sin internet y abrir después: la lectura sale al arrancar', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    const antes = await venderSinRed(page, ctl);
    await expect.poll(() => ctl.llamadas.length).toBe(1);

    ctl.modo = 'ok';
    // En la prueba el arranque no lee (navigator.webdriver): se apaga antes de recargar para que corra el disparo real de app.js.
    await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); });
    await page.reload();
    await waitForBoot(page);
    await completeLoginOverlay(page);
    await conToken(page);
    await expect.poll(() => saldo(page), { timeout: 12000 }).toBe(DESPUES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    expect(ctl.llamadas).toEqual(['fresh', 'fresh']);
  });

  test('IOL sigue caído: un pedido por aviso, sin bucle, y se resuelve al volver a la app', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);
    await expect.poll(() => ctl.llamadas.length).toBe(1);

    ctl.modo = 'iol-caido';
    await conexion(page);
    await expect.poll(() => ctl.llamadas.length).toBe(2);
    await volverALaApp(page);   // recién intentado: no insiste
    await page.waitForTimeout(800);
    expect(ctl.llamadas).toHaveLength(2);
    expect(await saldo(page)).toBe(ANTES);

    ctl.modo = 'ok';
    await page.evaluate(() => { const ahora = Date.now.bind(Date); Date.now = () => ahora() + 61000; });
    await volverALaApp(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    expect(ctl.llamadas).toHaveLength(3);
  });

  test('varios avisos juntos comparten un solo pedido en vuelo (más uno de repaso si falló)', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);
    await expect.poll(() => ctl.llamadas.length).toBe(1);
    ctl.modo = 'iol-caido';
    await page.evaluate(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('online')); });
    await page.waitForTimeout(800);
    expect(ctl.llamadas).toHaveLength(3);
  });

  test('una lectura anterior a la venta no la da por hecha, y una más vieja no pisa a una más nueva', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);
    await expect.poll(() => ctl.llamadas.length).toBe(1);

    // Caché del Worker de hace 10 minutos, todavía con TESTA.
    ctl.modo = 'ok';
    ctl.tenencias = FIX.tenencias.filter((t) => t.simbolo === 'TESTA' || t.simbolo === 'TESTB');
    ctl.generado = new Date(Date.now() - 600000).toISOString();
    await conexion(page);
    await expect.poll(() => ctl.llamadas.length).toBe(2);
    await page.waitForTimeout(300);
    expect(await saldo(page)).toBe(ANTES);

    ctl.tenencias = POSTERIOR;
    ctl.generado = null;
    await conexion(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);

    await page.evaluate((g) => syncCuentasDesdeCartera({ acciones: 170000 }, g), new Date(Date.now() - 600000).toISOString());
    expect(await saldo(page)).toBe(DESPUES);
  });
});
