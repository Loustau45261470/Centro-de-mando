// Venta cargada a mano sin internet, con la cuenta «Acciones» vinculada a IOL: la cuenta común se mueve en el momento y la vinculada espera
// la próxima lectura. Esa lectura tiene que reintentarse sola (volver la conexión / abrir la app), no recién mañana.
// Todo con el fixture inventado y el Worker simulado: nunca se toca el Worker real ni IOL.
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const { subpestana } = require('./support/tenencias-ui');

const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cartera-tenencias.json'), 'utf8'));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
// Antes de vender: Acciones = TESTA 150.000 + TESTB 20.000. La lectura posterior ya no trae TESTA.
const ANTES = 170000, DESPUES = 20000;
const CUENTAS = [
  { id: 'acc', name: 'Acciones', type: 'invest', balance: ANTES, currency: 'ARS', icon: '📈', fuente: 'cartera:acciones' },
  { id: 'uala', name: 'Ualá', type: 'bank', balance: 200000, currency: 'ARS', icon: '🏦' },
];
const POSTERIOR = FIX.tenencias.filter((t) => t.simbolo === 'TESTB');
const CON_ACTIVO = FIX.tenencias.filter((t) => t.simbolo === 'TESTA' || t.simbolo === 'TESTB');

// Los tiempos van con el reloj simulado de la página (pasar); `asentar` solo deja que la respuesta simulada llegue antes de afirmar que NO pasó algo.
// modo: 'sin-red' (el pedido no sale) | 'iol-caido' (502) | 'ok'. `generado` null = lectura hecha ahora. `fuente` = x-cartera-fuente.
async function simular(page, { hora } = {}) {
  await page.clock.install(hora ? { time: hora } : undefined);
  const ctl = { modo: 'sin-red', llamadas: [], generado: null, tenencias: POSTERIOR, efectivo: null, fuente: 'iol' };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (req.url().includes('/datos/tenencias.json')) return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(FIX) });
    if (!new URL(req.url()).pathname.endsWith('/cartera')) return r.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: '{}' });
    ctl.llamadas.push(new URL(req.url()).searchParams.get('fresh') === '1' ? 'fresh' : 'normal');
    if (ctl.modo === 'sin-red') return r.abort('internetdisconnected');
    if (ctl.modo === 'iol-caido') return r.fulfill({ status: 502, contentType: 'application/json', headers: CORS, body: '{}' });
    return r.fulfill({ status: 200, contentType: 'application/json',
      headers: { ...CORS, 'access-control-expose-headers': 'x-cartera-fuente', 'x-cartera-fuente': ctl.fuente },
      body: JSON.stringify({ generado: ctl.generado || new Date().toISOString(), portafolioOk: true, tenencias: ctl.tenencias,
        efectivo: ctl.efectivo == null ? null : { ARS: { saldo: ctl.efectivo } }, totales: { valorizado: 0, variacionPct: null } }) });
  });
  return ctl;
}

const conToken = (page) => page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; });
const saldo = (page, id = 'acc') => page.evaluate((i) => S.accounts.find((a) => a.id === i).balance, id);
const patrimonio = (page) => page.evaluate(() => calcNetWorth());
const conexion = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));
const volverALaApp = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const pendiente = (page) => page.evaluate(() => localStorage.getItem('cdm_carteraVentaPend'));
const marcaDeHoy = (page) => page.evaluate(() => localStorage.getItem('cdm_carteraSyncDia') === getActiveDate());
const pasar = (page, ms) => page.clock.fastForward(ms);
const asentar = (page) => page.waitForTimeout(300);
const pedidos = async (page, ctl, n) => { await expect.poll(() => ctl.llamadas.length).toBe(n); await asentar(page); };
// Deja pasar la pasada de los 35 s (sin red falla) antes de que vuelva la conexión.
const vencerCache = async (page) => { await pasar(page, 36000); await asentar(page); };
const hace = (ms) => new Date(Date.now() - ms).toISOString();

// Deja la marca «hoy ya se leyó» y abre Cartera.
async function abrir(page, cuentas = CUENTAS) {
  await conToken(page);
  await page.evaluate((c) => {
    S.accounts = JSON.parse(JSON.stringify(c));
    S.transactions = []; S.moves = []; S.carteraTx = [];
    saveState();
    localStorage.setItem('cdm_carteraSyncDia', getActiveDate());
    CarteraOverlay.open();
  }, cuentas);
  await subpestana(page, 'posiciones');
  await expect(page.locator('#cov-pane-tenencias .ten-row[data-simbolo="TESTA"]')).toBeVisible();
}

// Carga una venta total por el modal real, desde Acciones hacia `to`.
async function vender(page, ctl, { sim = 'TESTA', unidades = 100, precio = 1500, to = 'uala' } = {}) {
  const boton = page.locator(`.ten-venta-btn[data-simbolo="${sim}"]`);
  if (!(await boton.isVisible())) await page.locator(`#cov-pane-tenencias .ten-row[data-simbolo="${sim}"]`).click();
  await boton.click();
  await page.fill('#ventaUnidades', String(unidades));
  await page.fill('#ventaPrecio', String(precio));
  await page.selectOption('#ventaFrom', 'acc');
  await page.selectOption('#ventaTo', to);
  ctl.llamadas.length = 0;   // se cuenta desde la venta (abrir Cartera ya pidió una vez)
  await page.click('#ventaConfirmar');
  await expect(page.locator('#modal-venta-activo')).not.toHaveClass(/open/);
}

async function venderSinRed(page, ctl, { cuentas, ...venta } = {}) {
  await abrir(page, cuentas);
  const antes = await patrimonio(page);
  await vender(page, ctl, venta);
  await pedidos(page, ctl, 1);
  return antes;
}

const CON_EFECTIVO = [...CUENTAS, { id: 'efe', name: 'Efectivo IOL', type: 'invest', balance: 5000, currency: 'ARS', icon: '💵', fuente: 'cartera:efectivo' }];

test.describe('Venta sin internet con cuenta vinculada', () => {
  test('vuelve la conexión: se lee sola y el patrimonio queda bien, sin recargar', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    const antes = await venderSinRed(page, ctl);
    const corrido = (await patrimonio(page)) - antes;
    console.log(`patrimonio real ${antes} · mostrado sin internet ${antes + corrido} · corrido ${corrido}`);
    expect(corrido).toBe(150000);

    ctl.modo = 'ok';
    await conexion(page);   // antes de los 35 s: aplica el saldo pero todavía no confirma
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    expect(await pendiente(page)).not.toBeNull();

    await pasar(page, 36000);
    await expect.poll(() => pendiente(page)).toBeNull();
    expect(await marcaDeHoy(page)).toBe(true);
    expect(ctl.llamadas).toEqual(['fresh', 'fresh', 'fresh']);

    await conexion(page);   // ya confirmada: ningún pedido más
    await pasar(page, 120000);
    await volverALaApp(page);
    await asentar(page);
    expect(ctl.llamadas).toHaveLength(3);
  });

  test('cerrar sin internet y abrir después: la lectura sale al arrancar', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    const antes = await venderSinRed(page, ctl);
    await pasar(page, 60000);
    await asentar(page);

    ctl.modo = 'ok';
    // En la prueba el arranque no lee (navigator.webdriver): se apaga antes de recargar para que corra el disparo real de app.js.
    await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); });
    // La llave va antes de recargar: en una máquina lenta la lectura del arranque (4 s) salía antes de ponerla.
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; }));
    ctl.llamadas.length = 0;
    await page.reload();
    await waitForBoot(page);
    await completeLoginOverlay(page);
    await pasar(page, 5000);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    await expect.poll(() => pendiente(page)).toBeNull();
    expect(ctl.llamadas).toEqual(['fresh']);
  });

  test('IOL sigue caído: un pedido por aviso, sin bucle, y se resuelve al volver a la app', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);

    ctl.modo = 'iol-caido';
    await conexion(page);
    await pedidos(page, ctl, 2);
    await volverALaApp(page);   // recién intentado: no insiste
    await asentar(page);
    expect(ctl.llamadas).toHaveLength(2);
    await pasar(page, 36000);   // la pasada de los 35 s
    await pedidos(page, ctl, 3);
    await pasar(page, 600000);   // y ninguna más por sí sola
    await asentar(page);
    expect(ctl.llamadas).toHaveLength(3);
    expect(await saldo(page)).toBe(ANTES);

    ctl.modo = 'ok';
    await volverALaApp(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    await expect.poll(() => pendiente(page)).toBeNull();
    expect(ctl.llamadas).toHaveLength(4);
  });

  test('varios avisos juntos comparten un solo pedido en vuelo (más uno de repaso si falló)', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);
    ctl.modo = 'iol-caido';
    await page.evaluate(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('online')); });
    await pedidos(page, ctl, 3);
    expect(ctl.llamadas).toHaveLength(3);
  });

  test('falla 1: una lectura de 20 s antes de la venta, todavía con el activo, no la da por hecha', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await abrir(page);
    Object.assign(ctl, { modo: 'ok', tenencias: CON_ACTIVO, generado: hace(20000) });
    await vender(page, ctl);
    await pedidos(page, ctl, 1);
    expect(await saldo(page)).toBe(ANTES);

    Object.assign(ctl, { tenencias: POSTERIOR, generado: null });
    await pasar(page, 36000);
    await conexion(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('falla 2: la segunda venta recibe la lectura cacheada de la primera y no se da por hecha', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await abrir(page);
    Object.assign(ctl, { modo: 'ok', tenencias: CON_ACTIVO.filter((t) => t.simbolo === 'TESTA'), generado: hace(0) });
    await vender(page, ctl, { sim: 'TESTB', unidades: 10, precio: 2000 });
    await expect.poll(() => saldo(page)).toBe(150000);
    ctl.fuente = 'cache';
    await vender(page, ctl);
    await pedidos(page, ctl, 1);

    Object.assign(ctl, { tenencias: [], generado: null, fuente: 'iol' });
    await pasar(page, 36000);
    await conexion(page);
    await expect.poll(() => saldo(page)).toBe(0);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('falla 3: lectura sin efectivo y venta hacia Efectivo IOL: no deja el patrimonio a medias ni la da por hecha', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    const antes = await venderSinRed(page, ctl, { cuentas: CON_EFECTIVO, to: 'efe' });
    await vencerCache(page);

    ctl.modo = 'ok';
    await conexion(page);
    await asentar(page);
    expect(await saldo(page)).toBe(ANTES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    expect(await pendiente(page)).not.toBeNull();

    ctl.efectivo = 155000;
    await conexion(page);
    await expect.poll(() => saldo(page, 'efe')).toBe(155000);
    expect(await saldo(page)).toBe(DESPUES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('falla 3b: falta el efectivo pero la venta fue a otra cuenta: se aplica lo que vino y sigue pendiente', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    const antes = await venderSinRed(page, ctl, { cuentas: CON_EFECTIVO });
    await vencerCache(page);
    ctl.modo = 'ok';
    await conexion(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    expect(await patrimonio(page)).toBeCloseTo(antes, 2);
    expect(await pendiente(page)).not.toBeNull();
  });

  test('falla 4: una ventana en espera no pide ni consume el pendiente', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);
    await vencerCache(page);
    const previos = ctl.llamadas.length;

    ctl.modo = 'ok';
    await page.evaluate(() => { window._ventanaEspera = true; });
    await conexion(page);
    await pasar(page, 70000);
    await volverALaApp(page);
    await asentar(page);
    expect(ctl.llamadas).toHaveLength(previos);
    expect(await pendiente(page)).not.toBeNull();
    expect(await marcaDeHoy(page)).toBe(false);

    await page.evaluate(() => { window._ventanaEspera = false; });
    await conexion(page);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('falla 5: con el reloj del equipo adelantado 5 min el pendiente igual se confirma', async ({ cmPage: page }) => {
    const ctl = await simular(page, { hora: Date.now() + 300000 });
    await abrir(page);
    ctl.modo = 'ok';
    await vender(page, ctl);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    await pasar(page, 36000);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('caché vieja del Worker o la misma lectura de antes de vender no confirman', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    Object.assign(ctl, { modo: 'ok', tenencias: CON_ACTIVO, generado: hace(600000) });
    await abrir(page);   // lectura en vivo que ya estaba a la vista al vender
    ctl.modo = 'sin-red';
    await vender(page, ctl);
    await pedidos(page, ctl, 1);
    await pasar(page, 36000);
    await pedidos(page, ctl, 2);

    ctl.modo = 'ok';
    await conexion(page);   // la misma de antes, aunque diga venir de IOL
    await pedidos(page, ctl, 3);
    expect(await pendiente(page)).not.toBeNull();

    Object.assign(ctl, { generado: hace(500000), fuente: 'cache' });   // IOL falló y el Worker sirve lo guardado
    await conexion(page);
    await pedidos(page, ctl, 4);
    expect(await pendiente(page)).not.toBeNull();

    Object.assign(ctl, { tenencias: POSTERIOR, generado: null, fuente: 'iol' });
    await conexion(page);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('hora guardada en el futuro se confirma normal; un pendiente de más de 3 días se descarta sin pedir', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await venderSinRed(page, ctl);
    await pasar(page, 36000);
    await pedidos(page, ctl, 2);
    const mover = (ms) => page.evaluate((d) => {
      const v = JSON.parse(localStorage.getItem('cdm_carteraVentaPend'));
      v.t = Date.now() + d;
      localStorage.setItem('cdm_carteraVentaPend', JSON.stringify(v));
    }, ms);

    ctl.modo = 'ok';
    await mover(-4 * 86400000);
    await conexion(page);
    await asentar(page);
    expect(ctl.llamadas).toHaveLength(2);
    expect(await pendiente(page)).toBeNull();

    ctl.modo = 'sin-red';
    await page.evaluate(() => Tenencias.refrescarPatrimonio());
    await mover(3600000);
    ctl.modo = 'ok';
    await conexion(page);
    await expect.poll(() => pendiente(page)).toBeNull();
  });

  test('una lectura más vieja no pisa a una más nueva', async ({ cmPage: page }) => {
    const ctl = await simular(page);
    await abrir(page);
    ctl.modo = 'ok';
    await vender(page, ctl);
    await expect.poll(() => saldo(page)).toBe(DESPUES);
    await page.evaluate((g) => syncCuentasDesdeCartera({ acciones: 170000 }, g), hace(600000));
    expect(await saldo(page)).toBe(DESPUES);
  });
});
