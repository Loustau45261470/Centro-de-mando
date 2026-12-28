// Copia local de Cartera (cartera-copia.js): Mis tenencias, Rendimiento e Historial abren con los últimos datos buenos guardados en el
// equipo y se corrigen cuando responde IOL. Datos 100 % inventados.
'use strict';
const path = require('path');
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const { subpestana } = require('./support/tenencias-ui');

test.use({ timezoneId: 'America/Argentina/Buenos_Aires' });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization', 'access-control-expose-headers': 'x-cartera-fuente' };
const G1 = '2026-12-20T17:05:00Z';   // 20/12 14:05 en Buenos Aires
const G2 = '2026-12-21T18:30:00Z';   // 21/12 15:30
const MARCA1 = 'Datos del 20/12 14:05';
const MARCA2 = 'Datos del 21/12 15:30';

const pos = (simbolo, valorizado, extra = {}) => ({ simbolo, descripcion: simbolo + ' inventada', tipo: 'CEDEARS', cantidad: 10, comprometido: 0, precio: valorizado / 10,
  ppc: valorizado / 20, valorizado, rendimientoPct: 100, rendimientoMonto: valorizado / 2, variacionDiariaPct: 1.5,
  lotes: [{ fecha: '2026-03-10', cantidad: 10, precio: valorizado / 20 }], ...extra });
const cartera = (generado, lista, efectivo = 5000) => ({ generado, tenencias: lista, totales: { valorizado: lista.reduce((a, t) => a + t.valorizado, 0) },
  efectivo: efectivo == null ? null : { ARS: { disponible: efectivo, saldo: efectivo }, USD: { disponible: 0, saldo: 0 } } });
// Muchas posiciones: hace falta que la pantalla tenga scroll.
const RELLENO = Array.from({ length: 14 }, (_, i) => pos('REL' + i, 1000 + i));
const VIEJA = cartera(G1, [pos('TESTA', 100000), pos('TESTB', 50000), ...RELLENO]);
const NUEVA = cartera(G2, [pos('TESTA', 130000), pos('TESTB', 52000), ...RELLENO]);

const BASE_JSON = { fecha: '2026-11-04', posiciones: [{ simbolo: 'TESTA', mercado: 'BCBA', tipo: 'CEDEARS', cantidad: 10, precioIntradia: 5000 }], efectivo: { ARS: 0, USD: 0 } };
const rndCartera = (generado, valorizado) => ({ generado, tenencias: [{ simbolo: 'TESTA', cantidad: 10, valorizado }] });
const venta = (numero, simbolo) => ({ numero, fecha: '2026-11-12', tipo: 'venta', simbolo, cantidad: 4, precio: 100, monto: 400, moneda: 'ARS' });
const operaciones = (generado, lista) => ({ generado, operaciones: lista, efectivo: { ARS: { saldo: 0 }, USD: { saldo: 0 } }, comisionesPendientes: 0 });
const MERCADO = { mep: { serie: [{ fecha: '2026-11-04', venta: 1000 }], actual: { fecha: '2026-12-20', venta: 1250 } }, spy: [{ fecha: '2026-11-04', adj: 500 }, { fecha: '2026-12-18', adj: 520 }], ipc: [], cpi: [], errores: {} };

// Worker de mentira: `ctl` se cambia en caliente. ctl.frenar(ruta) deja en espera los pedidos a esa ruta hasta llamar a la función devuelta.
async function mockear(page) {
  const frenos = new Map();
  const ctl = {
    cartera: { body: VIEJA }, ten: { status: 503, body: {} }, ops: { body: operaciones(G1, [venta(1, 'VENDA')]) },
    base: { body: BASE_JSON }, mercado: { body: MERCADO }, caido: false, llamadas: [],
    frenar(ruta) { let soltar; const p = new Promise(r => { soltar = r; }); const cola = frenos.get(ruta) || []; cola.push(p); frenos.set(ruta, cola); return soltar; },
  };
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    ctl.llamadas.push(req.method() + ' ' + u.pathname);
    const tabla = { '/cartera': ctl.cartera, '/datos/tenencias.json': ctl.ten, '/rendimiento/operaciones': ctl.ops, '/datos/rendimiento-base.json': ctl.base,
      '/rendimiento/cierres': { body: { cierres: { TESTA: 5000 } } }, '/rendimiento/mercado': ctl.mercado };
    // La respuesta se fija al llegar el pedido: así un pedido frenado puede volver con datos más viejos que uno posterior.
    const x = ctl.caido ? { status: 503, body: {} } : (tabla[u.pathname] || { status: 404, body: { error: 'not_found' } });
    const cola = frenos.get(u.pathname);
    const freno = cola && cola.shift();
    if (freno) await freno;
    await r.fulfill({ status: x.status || 200, contentType: 'application/json', headers: CORS, body: x.raw !== undefined ? x.raw : JSON.stringify(x.body) }).catch(() => {});
  });
  return ctl;
}

async function preparar(page) {
  const ctl = await mockear(page);
  await page.evaluate(() => {
    _auth.currentUser.getIdToken = async () => 'token';
    S.accounts = [{ id: 'inv', name: 'Acciones', type: 'invest', balance: 1000, currency: 'ARS', icon: '📈', fuente: 'cartera:acciones' },
      { id: 'uala', name: 'Ualá', type: 'bank', balance: 2000, currency: 'ARS', icon: '🏦' }];
    S.transactions = []; S.moves = []; S.carteraTx = []; S.rendimientoFlujos = [];
  });
  return ctl;
}

const abrir = (page) => page.evaluate(() => CarteraOverlay.open());
const cerrar = (page) => page.locator('#ov-cartera .cm-ov-close').click();
const pestana = (page, t) => page.locator(`#ov-cartera .plov-tab[data-t="${t}"]`).click();
const ten = (page) => page.locator('#cov-pane-tenencias');
const rnd = (page) => page.locator('#cov-pane-rendimiento');
const his = (page) => page.locator('#cov-pane-historial');
const fila = (page, sim) => ten(page).locator(`.ten-row[data-simbolo="${sim}"]`);
const marca = (pane) => pane.locator('.cc-marca');
const copia = (page, nombre) => page.evaluate(n => CarteraCopia.leer(n), nombre);
const generadoCopia = (page, nombre) => expect.poll(async () => { const c = await copia(page, nombre); return c && c.generado; });
const limpios = (errores) => expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);

// Primera visita buena: deja la copia guardada y cierra.
async function visitaBuena(page, ctl) {
  await abrir(page);
  await expect(fila(page, 'TESTA')).toContainText('$100.000');
  await generadoCopia(page, 'tenencias').toBe(ctl.cartera.body.generado);
  await cerrar(page);
}

test.describe('Mis tenencias con copia local', () => {
  test('1 · abre al instante con lo guardado y su fecha; al responder IOL se corrige', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { body: NUEVA };
    const soltar = ctl.frenar('/cartera');
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
    soltar();
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    await expect(marca(ten(page))).toHaveCount(0);
    await expect(ten(page).locator('.ten-act-bar .ci-meta')).toContainText('En vivo');
    await generadoCopia(page, 'tenencias').toBe(G2);
    limpios(consoleErrors);
  });

  test('1b · la copia sobrevive a cerrar y volver a abrir la app', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    await page.reload();
    await waitForBoot(page);
    await completeLoginOverlay(page);
    await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token'; });
    ctl.caido = true;
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
  });

  test('2 · IOL caído o sin internet: quedan los guardados, con fecha y aviso', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.caido = true;
    await abrir(page);
    await expect(ten(page).locator('.ten-act-err')).toHaveText('IOL no responde ahora. Ves lo último guardado.');
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
    await expect(ten(page).locator('.empty-state')).toHaveCount(0);
    // «Actualizar» que falla tampoco borra nada
    await ten(page).locator('.ten-act-btn').click();
    await expect(ten(page).locator('.ten-act-btn')).toBeEnabled();
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
    await expect(marca(ten(page))).toHaveText(MARCA1);
    limpios(consoleErrors.filter(e => !/tenencias/.test(e)));
  });

  test('2b · IOL caído pero el archivo semanal es MÁS NUEVO que la copia: gana el más nuevo', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { status: 503, body: {} };
    ctl.ten = { body: NUEVA };
    await abrir(page);
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    await expect(marca(ten(page))).toHaveCount(0);
  });

  test('3 · sin copia, copia corrupta o de otro formato: igual que hoy', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    let soltar = ctl.frenar('/cartera');
    await abrir(page);
    await expect(ten(page).locator('.hud-load')).toBeVisible();
    await expect(marca(ten(page))).toHaveCount(0);
    soltar();
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
    await generadoCopia(page, 'tenencias').toBe(G1);
    await cerrar(page);
    const ensuciar = (valor) => page.evaluate(v => new Promise((ok, mal) => {
      const r = indexedDB.open('cdm_cartera_copia');
      r.onsuccess = () => { const db = r.result, tx = db.transaction('copias', 'readwrite'), st = tx.objectStore('copias');
        st.put(v, _auth.currentUser.uid + '|tenencias'); tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = mal; };
      r.onerror = mal;
    }), valor);
    const basura = ['no soy una copia', { v: 99, generado: G1, datos: VIEJA }, { v: 1, generado: 'ayer', datos: VIEJA }, { v: 1, generado: G1, datos: { tenencias: 'x' } },
      { v: 1, generado: G1, datos: { generado: G1, tenencias: [null, 7], totales: null } }];
    for (const b of basura) {
      await ensuciar(b);
      soltar = ctl.frenar('/cartera');
      await abrir(page);
      await expect(ten(page).locator('.hud-load')).toBeVisible();
      await page.waitForTimeout(150);
      await expect(marca(ten(page))).toHaveCount(0);
      soltar();
      await expect(fila(page, 'TESTA')).toContainText('$100.000');
      await cerrar(page);
    }
    limpios(consoleErrors.filter(e => !/tenencias/.test(e)));
  });

  test('3b · si IndexedDB falla, todo sigue como hoy y sin errores', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    await page.evaluate(() => { indexedDB.open = () => { throw new Error('roto'); }; });
    await abrir(page);
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-vta-row')).toContainText('VENDA');
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.rnd-det')).toBeVisible();
    await cerrar(page);
    ctl.caido = true;
    await abrir(page);
    await expect(ten(page).locator('.empty-state')).toBeVisible();
    limpios(consoleErrors.filter(e => !/tenencias/.test(e)));
  });

  test('4 · al corregir no salta la pantalla: orden, detalle abierto, scroll y sin animaciones de entrada', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { body: NUEVA };
    const soltar = ctl.frenar('/cartera');
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await subpestana(page, 'posiciones');
    await ten(page).locator('.ten-orden-chip[data-orden="rendimiento"]').click();
    await fila(page, 'REL3').click();
    await expect(ten(page).locator('.ten-detail')).toBeVisible();
    await ten(page).locator('.ten-detail').scrollIntoViewIfNeeded();
    await expect(ten(page)).not.toHaveClass(/hud-lit/);
    const scroll = () => page.evaluate(() => { let n = document.querySelector('#cov-pane-tenencias'); while (n && !n.scrollTop) n = n.parentElement; return n ? n.scrollTop : 0; });
    const antes = await scroll();
    expect(antes).toBeGreaterThan(0);
    soltar();
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    expect(Math.abs((await scroll()) - antes)).toBeLessThanOrEqual(2);
    await expect(ten(page).locator('.ten-orden-chip[data-orden="rendimiento"]')).toHaveClass(/on/);
    await expect(fila(page, 'REL3')).toHaveAttribute('aria-expanded', 'true');
    await expect(ten(page)).not.toHaveClass(/hud-lit/);
    expect(await ten(page).locator('.ten-detail-grid').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
  });

  test('4b · en Posiciones, llega la corrección de IOL: sigue ahí y no vuelve a entrar; la marca se ve en las tres', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { body: NUEVA };
    const soltar = ctl.frenar('/cartera');
    await abrir(page);
    for (const k of ['composicion', 'comparativa', 'posiciones']) {
      await subpestana(page, k);
      await expect(marca(ten(page))).toBeVisible();
    }
    soltar();
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    await expect(fila(page, 'TESTA')).toBeVisible();
    await expect(ten(page).locator('.cm-subs [data-sub="posiciones"]')).toHaveAttribute('aria-selected', 'true');
    const animacion = sel => ten(page).locator(sel).evaluate(e => getComputedStyle(e).animationName);
    expect(await animacion('.bsub-pane[data-sub="posiciones"]')).toBe('none');
    expect(await animacion('.cm-subs [data-sub="posiciones"] i')).toBe('none');
    // tocar otra pestaña sigue animando como siempre
    await subpestana(page, 'composicion');
    expect(await animacion('.bsub-pane[data-sub="composicion"]')).not.toBe('none');
  });

  test('5 · una copia nunca mueve plata: ni saldos, ni carteraGen, ni venta a mano, ni Radar', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    await abrir(page);
    await pestana(page, 'rendimiento');
    await generadoCopia(page, 'rendimiento').toBe(G1);
    await cerrar(page);
    await page.evaluate(() => {
      window.__sync = 0;
      const real = syncCuentasDesdeCartera;
      window.syncCuentasDesdeCartera = function () { window.__sync++; return real.apply(this, arguments); };
    });
    const antes = await page.evaluate(() => JSON.stringify([S.accounts, S.moves, S.transactions, S.carteraTx]));
    ctl.caido = true;
    ctl.llamadas.length = 0;
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await subpestana(page, 'posiciones');
    await fila(page, 'TESTA').click();
    const boton = ten(page).locator('.ten-venta-btn[data-simbolo="TESTA"]');
    await expect(boton).toBeDisabled();
    await boton.dispatchEvent('click');
    await boton.evaluate(b => { b.disabled = false; b.click(); });   // aunque alguien lo habilite, no abre
    await expect(page.locator('#modal-venta-activo')).not.toHaveClass(/open/);
    await ten(page).locator('.ten-act-btn').click();
    await expect(ten(page).locator('.ten-act-btn')).toBeEnabled();
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-hist-aviso')).toBeVisible();
    await pestana(page, 'rendimiento');
    await expect(marca(rnd(page))).toBeVisible();
    expect(await page.evaluate(() => window.__sync)).toBe(0);
    expect(await page.evaluate(() => JSON.stringify([S.accounts, S.moves, S.transactions, S.carteraTx]))).toBe(antes);
    expect(ctl.llamadas.filter(l => /radar/i.test(l))).toEqual([]);
    // Al volver IOL la venta se habilita otra vez.
    ctl.caido = false;
    await pestana(page, 'tenencias');
    await ten(page).locator('.ten-act-btn').click();
    await expect(boton).toBeEnabled();
    await boton.click();
    await expect(page.locator('#modal-venta-activo')).toHaveClass(/open/);
  });

  const G3 = '2026-12-22T12:00:00Z';
  const masTarde = (min) => new Date(Date.parse(G3) + min * 60000).toISOString();
  async function visitaNueva(page, ctl) {
    ctl.cartera = { body: NUEVA };
    await abrir(page);
    await generadoCopia(page, 'tenencias').toBe(G2);
    await cerrar(page);
  }
  const pedidos = (ctl) => ctl.llamadas.filter(l => l === 'GET /cartera').length;
  // Abre, espera a que la respuesta se haya procesado y devuelve la copia.
  async function abrirCon(page, ctl, respuesta) {
    ctl.cartera = respuesta;
    const antes = pedidos(ctl);
    await abrir(page);
    await expect.poll(() => pedidos(ctl)).toBeGreaterThan(antes);
    await page.waitForTimeout(300);
    return copia(page, 'tenencias');
  }

  test('6 · error, JSON roto, cuerpo vacío o respuesta más vieja: ni pisan la copia ni cambian la pantalla', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaNueva(page, ctl);
    const malas = [
      { body: { generado: G3, error: 'x', tenencias: NUEVA.tenencias } }, { body: { generado: G3 } }, { status: 502, body: { error: 'iol', message: 'IOL caído' } },
      { raw: '{"generado":"' + G3 + '","tenen' }, { raw: '' }, { raw: 'null' }, { body: VIEJA },
    ];
    for (const m of malas) {
      const c = await abrirCon(page, ctl, m);
      expect(c.generado).toBe(G2);
      expect(c.datos.tenencias).toHaveLength(NUEVA.tenencias.length);
      await expect(marca(ten(page))).toHaveText(MARCA2);
      await expect(fila(page, 'TESTA')).toContainText('$130.000');
      await expect(ten(page).locator('.ten-act-err')).toContainText('Ves lo último guardado.');
      await expect(ten(page).locator('.ten-act-err')).not.toContainText(/HTTP|worker|En vivo/);
      await cerrar(page);
    }
  });

  // `portafolioOk`: la prueba de que IOL contestó la lista de posiciones (hoy el servidor no la manda).
  const probada = (d) => ({ ...d, portafolioOk: true });

  for (const [nombre, ef] of [['sin efectivo (0)', 0], ['con efectivo', 900000]]) {
    test('vendí todo, ' + nombre + ': con la prueba de IOL reemplaza la copia', async ({ cmPage: page }) => {
      const ctl = await preparar(page);
      await visitaNueva(page, ctl);
      const c = await abrirCon(page, ctl, { body: probada(cartera(G3, [], ef)) });
      expect([c.generado, c.datos.tenencias.length]).toEqual([G3, 0]);
      await expect(ten(page).locator('.ten-row[data-simbolo]')).toHaveCount(0);
      await expect(marca(ten(page))).toHaveCount(0);
      await cerrar(page);
      ctl.caido = true;
      await abrir(page);
      await expect(marca(ten(page))).toBeVisible();
      await expect(ten(page).locator('.ten-row[data-simbolo]')).toHaveCount(0);
    });
  }

  test('vacío sin prueba: nunca pisa la copia, con o sin efectivo y aunque pase el tiempo, y lo avisa', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaNueva(page, ctl);
    for (const [g, ef] of [[G3, 900000], [masTarde(9), null], [masTarde(600), 0]]) {
      const c = await abrirCon(page, ctl, { body: cartera(g, [], ef) });
      expect([c.generado, c.datos.tenencias.length]).toEqual([G2, NUEVA.tenencias.length]);
      await expect(ten(page).locator('.ten-act-err')).toHaveText('IOL respondió sin posiciones y no se puede confirmar. Ves lo último guardado.');
      await expect(fila(page, 'TESTA')).toContainText('$130.000');
      await ten(page).locator('.ten-act-btn').click();   // «Actualizar» tampoco la borra
      await expect(ten(page).locator('.ten-act-btn')).toBeEnabled();
      await expect(fila(page, 'TESTA')).toContainText('$130.000');
      await cerrar(page);
    }
  });

  test('falta un dato secundario: lo nuevo se guarda igual y el dato se conserva solo si sigue correspondiendo', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaNueva(page, ctl);
    const sinLotes = NUEVA.tenencias.map(({ lotes, ...t }) => t.simbolo === 'TESTA' ? { ...t, valorizado: 140000 } : t);
    let c = await abrirCon(page, ctl, { body: cartera(G3, sinLotes, null) });
    const de = (c, s) => c.datos.tenencias.find(t => t.simbolo === s);
    expect(c.generado).toBe(G3);
    expect(de(c, 'TESTA').valorizado).toBe(140000);
    expect(de(c, 'TESTA').lotes).toEqual(NUEVA.tenencias[0].lotes);
    expect(c.datos.efectivo.ARS.saldo).toBe(5000);   // mismas posiciones: el efectivo sigue correspondiendo
    await cerrar(page);
    const otraCantidad = sinLotes.map(t => t.simbolo === 'TESTA' ? { ...t, cantidad: 7 } : t);
    c = await abrirCon(page, ctl, { body: cartera(masTarde(60), otraCantidad, null) });
    expect(c.generado).toBe(masTarde(60));
    expect(de(c, 'TESTA').lotes).toBeUndefined();
    expect(de(c, 'TESTB').lotes).toBeTruthy();
    expect(c.datos.efectivo).toBeNull();   // cambió una cantidad: el efectivo anterior ya no vale
  });

  test('6b · respuestas desordenadas: la del arranque que llega tarde no pisa la de «Actualizar»', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    const soltar = ctl.frenar('/cartera');   // este pedido vuelve con VIEJA
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    ctl.cartera = { body: NUEVA };
    await ten(page).locator('.ten-act-btn').click();
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    await generadoCopia(page, 'tenencias').toBe(G2);
    soltar();
    await page.waitForTimeout(300);
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    expect((await copia(page, 'tenencias')).generado).toBe(G2);
  });

  test('7 · cerrar antes de que llegue IOL: sin errores, y la próxima apertura ya trae lo nuevo', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { body: NUEVA };
    const soltar = ctl.frenar('/cartera');
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await cerrar(page);
    soltar();
    await generadoCopia(page, 'tenencias').toBe(G2);
    ctl.caido = true;
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA2);
    await expect(fila(page, 'TESTA')).toContainText('$130.000');
    limpios(consoleErrors.filter(e => !/tenencias/.test(e)));
  });

  test('8 · una posición vendida del todo desaparece de la pantalla y de la copia', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { body: cartera(G2, VIEJA.tenencias.filter(t => t.simbolo !== 'TESTB'), 55000) };
    const soltar = ctl.frenar('/cartera');
    await abrir(page);
    await subpestana(page, 'posiciones');
    await expect(fila(page, 'TESTB')).toBeVisible();
    soltar();
    await expect(fila(page, 'TESTB')).toHaveCount(0);
    await expect.poll(async () => (await copia(page, 'tenencias')).datos.tenencias.some(t => t.simbolo === 'TESTB')).toBe(false);
  });

  test('venta con /cartera caído y archivo semanal: se puede, con los datos del semanal y su fecha a la vista', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    const semanal = cartera('2026-12-14T11:00:00Z', VIEJA.tenencias.map(t => t.simbolo === 'TESTA'
      ? { ...t, cantidad: 4, valorizado: 40000, rendimientoMonto: 36000, lotes: [{ fecha: '2026-03-10', cantidad: 4, precio: 1000 }] } : t));
    ctl.cartera = { status: 502, body: { error: 'iol' } };
    ctl.ten = { body: semanal };
    await page.evaluate(() => { S.accounts = [{ id: 'inv', name: 'Inversiones', type: 'invest', balance: 100000, currency: 'ARS' }, { id: 'uala', name: 'Ualá', type: 'bank', balance: 2000, currency: 'ARS' }]; });
    await abrir(page);
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await subpestana(page, 'posiciones');
    await fila(page, 'TESTA').click();
    const boton = ten(page).locator('.ten-venta-btn[data-simbolo="TESTA"]');
    await expect(boton).toBeEnabled();
    await expect(ten(page).locator('.cc-nota')).toContainText('archivo semanal del 14/12');
    await boton.click();
    await expect(page.locator('#ventaDisp')).toHaveText('Disponibles para vender: 4 · según el archivo semanal del 14/12');
    await page.fill('#ventaUnidades', '4');
    await page.fill('#ventaPrecio', '1500');
    await page.click('#ventaConfirmar');
    await expect(page.locator('#modal-venta-activo')).not.toHaveClass(/open/);
    const tx = await page.evaluate(() => S.carteraTx);
    expect(tx).toHaveLength(1);
    expect(tx[0]).toMatchObject({ simbolo: 'TESTA', unidades: 4, costoUnit: 1000, costo: 4000, resultado: 2000 });
  });

  test('si la cuenta cambia o se cierra la sesión con un pedido en vuelo, la respuesta no se guarda', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    for (const otra of [{ uid: 'cuenta-B', getIdToken: async () => 'token' }, null]) {
      const soltar = ctl.frenar('/cartera');
      const antes = ctl.llamadas.filter(l => l === 'GET /cartera').length;
      await abrir(page);
      await expect.poll(() => ctl.llamadas.filter(l => l === 'GET /cartera').length).toBeGreaterThan(antes);
      await page.evaluate((u) => { window.__yo = _auth.currentUser; _auth.currentUser = u && { ...u, getIdToken: async () => 'token' }; }, otra && { uid: otra.uid });
      soltar();
      await subpestana(page, 'posiciones');
      await expect(fila(page, 'TESTA')).toBeVisible();
      await page.waitForTimeout(300);
      if (otra) expect(await copia(page, 'tenencias')).toBeNull();
      await page.evaluate(() => { _auth.currentUser = window.__yo; });
      expect(await copia(page, 'tenencias')).toBeNull();
      await cerrar(page);
    }
  });

  test('cerrar sesión borra las copias; otra cuenta no las ve', async ({ cmPage: page }) => {
    await page.addInitScript(() => {
      const orig = firebase.auth;
      firebase.auth = Object.assign(function () {
        const a = orig(), s = a.onAuthStateChanged;
        a.onAuthStateChanged = cb => { (window.__authCbs = window.__authCbs || []).push(cb); return s(cb); };
        return a;
      }, orig);
    });
    await page.reload();
    await waitForBoot(page);
    await completeLoginOverlay(page);
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    await page.evaluate(() => { window.__uid = _auth.currentUser.uid; _auth.currentUser.uid = 'otra-cuenta'; });
    expect(await copia(page, 'tenencias')).toBeNull();
    await page.evaluate(() => { _auth.currentUser.uid = window.__uid; });
    expect(await copia(page, 'tenencias')).not.toBeNull();
    await page.evaluate(() => window.__authCbs.forEach(cb => cb(null)));
    await expect.poll(() => copia(page, 'tenencias')).toBeNull();
  });
});

test.describe('Rendimiento e Historial con copia local', () => {
  async function rendimientoBueno(page, ctl) {
    ctl.cartera = { body: rndCartera(G1, 60000) };
    await abrir(page);
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.rnd-det .ten-hero-num')).toHaveText('$10.000');
    await generadoCopia(page, 'rendimiento').toBe(G1);
    await cerrar(page);
  }
  const hero = (page) => rnd(page).locator('.rnd-det .ten-hero-num');

  test('Rendimiento: abre con lo guardado, se corrige y conserva moneda y lo que se estaba escribiendo', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    await rendimientoBueno(page, ctl);
    ctl.cartera = { body: rndCartera(G2, 75000) };
    await abrir(page);
    await expect(fila(page, 'TESTA')).toContainText('$75.000');   // Mis tenencias ya pidió lo suyo: el freno queda para Rendimiento
    const soltar = ctl.frenar('/cartera');
    await pestana(page, 'rendimiento');
    await expect(marca(rnd(page))).toHaveText(MARCA1);
    await expect(hero(page)).toHaveText('$10.000');
    await rnd(page).locator('[data-mon="USD"]').click();
    await rnd(page).locator('.rnd-f-monto').fill('1234');
    soltar();
    await expect(rnd(page).locator('.rnd-act')).toHaveText('Actualizar');
    await expect(marca(rnd(page))).toHaveCount(0);
    await expect(rnd(page).locator('[data-mon="USD"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(rnd(page).locator('.rnd-f-monto')).toHaveValue('1234');
    await expect(rnd(page).locator('.rnd-f-monto')).toBeFocused();
    await expect(rnd(page).locator('.rnd-f-fecha')).not.toHaveValue('');
    await expect(rnd(page).locator('.rnd-det .ci-meta')).toContainText('Actualizado a las');
    await generadoCopia(page, 'rendimiento').toBe(G2);
    limpios(consoleErrors);
  });

  test('Rendimiento: sin internet quedan los guardados con aviso; una respuesta vacía o parcial no pisa la copia', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await rendimientoBueno(page, ctl);
    ctl.caido = true;
    await abrir(page);
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.cc-aviso')).toContainText('lo último guardado');
    await expect(marca(rnd(page))).toHaveText(MARCA1);
    await expect(hero(page)).toHaveText('$10.000');
    await expect(rnd(page).locator('.rnd-error')).toHaveCount(0);
    ctl.caido = false;
    ctl.cartera = { body: { generado: G2, tenencias: [] } };
    await rnd(page).locator('.rnd-act').click();
    await expect(rnd(page).locator('.rnd-act')).toHaveText('Actualizar');
    await expect(hero(page)).toHaveText('$10.000');
    expect((await copia(page, 'rendimiento')).generado).toBe(G1);
    // Parcial (no llegó el mercado): se muestra lo vivo, pero la copia completa queda.
    ctl.cartera = { body: rndCartera(G2, 75000) };
    ctl.mercado = { status: 502, body: { error: 'iol' } };
    await rnd(page).locator('.rnd-act').click();
    await expect(hero(page)).toHaveText('$25.000');
    await generadoCopia(page, 'rendimiento').toBe(G2);
    const c = await copia(page, 'rendimiento');
    expect(c.datos.mercado.mep).toEqual(MERCADO.mep);
    expect(c.datos.cierres).toEqual({ TESTA: 5000 });
  });

  test('Historial: abre con lo guardado, sin internet lo mantiene con aviso y se corrige al responder', async ({ cmPage: page, consoleErrors }) => {
    const ctl = await preparar(page);
    await abrir(page);
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-vta-row')).toContainText('VENDA');
    await generadoCopia(page, 'historial').toBe(G1);
    await cerrar(page);
    ctl.caido = true;
    await abrir(page);
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-hist-aviso')).toContainText('guardad');
    await expect(marca(his(page))).toHaveText(MARCA1);
    await expect(his(page).locator('.ten-vta-row')).toContainText('VENDA');
    ctl.caido = false;
    ctl.ops = { body: operaciones(G2, []) };   // vacía: ni pisa la copia ni borra la pantalla
    await pestana(page, 'tenencias');
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-hist-aviso')).toBeVisible();
    await expect(his(page).locator('.ten-vta-row')).toContainText('VENDA');
    expect((await copia(page, 'historial')).generado).toBe(G1);
    ctl.ops = { body: operaciones(G2, [venta(2, 'VENDB'), venta(1, 'VENDA')]) };
    const soltar = ctl.frenar('/rendimiento/operaciones');
    await pestana(page, 'tenencias');
    await pestana(page, 'historial');
    await expect(marca(his(page))).toHaveText(MARCA1);
    soltar();
    await expect(his(page).locator('.ten-vta-row')).toHaveCount(2);
    await expect(marca(his(page))).toHaveCount(0);
    await generadoCopia(page, 'historial').toBe(G2);
    limpios(consoleErrors.filter(e => !/tenencias/.test(e)));
  });

  test('corregir conserva el cursor dentro del campo que se está escribiendo', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    ctl.cartera = { body: rndCartera(G1, 60000) };
    await abrir(page);
    await pestana(page, 'rendimiento');
    await generadoCopia(page, 'rendimiento').toBe(G1);
    await cerrar(page);
    await abrir(page);
    await subpestana(page, 'posiciones');
    await expect(fila(page, 'TESTA')).toBeVisible();
    ctl.cartera = { body: rndCartera(G2, 75000) };
    const soltar = ctl.frenar('/cartera');
    await pestana(page, 'rendimiento');
    const monto = rnd(page).locator('.rnd-f-monto');
    await monto.fill('123456');
    await monto.evaluate(e => e.setSelectionRange(2, 2));
    soltar();
    await expect(rnd(page).locator('.rnd-act')).toHaveText('Actualizar');
    await page.keyboard.type('9');
    await expect(monto).toHaveValue('1293456');
  });

  test('una respuesta más vieja no hace retroceder la pantalla en Historial ni en Rendimiento', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    ctl.cartera = { body: rndCartera(G2, 75000) };
    ctl.ops = { body: operaciones(G2, [venta(2, 'VENDB'), venta(1, 'VENDA')]) };
    await abrir(page);
    await pestana(page, 'historial');
    await generadoCopia(page, 'historial').toBe(G2);
    await pestana(page, 'rendimiento');
    await generadoCopia(page, 'rendimiento').toBe(G2);
    await cerrar(page);
    ctl.cartera = { body: rndCartera(G1, 60000) };
    ctl.ops = { body: operaciones(G1, [venta(1, 'VENDA')]) };
    await abrir(page);
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-hist-aviso')).toContainText('datos anteriores');
    await expect(his(page).locator('.ten-vta-row')).toHaveCount(2);
    await expect(marca(his(page))).toHaveText(MARCA2);
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.cc-aviso')).toContainText('datos anteriores');
    await expect(marca(rnd(page))).toHaveText(MARCA2);
  });

  test('JSON roto o cuerpo vacío en Historial y Rendimiento: quedan los guardados', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await rendimientoBueno(page, ctl);
    await abrir(page);
    await pestana(page, 'historial');
    await generadoCopia(page, 'historial').toBe(G1);
    await cerrar(page);
    for (const raw of ['{"oper', '']) {
      ctl.ops = { raw };
      ctl.cartera = { raw };
      await abrir(page);
      await pestana(page, 'rendimiento');
      await expect(rnd(page).locator('.cc-aviso')).toHaveText('IOL no responde ahora. Ves lo último guardado.');
      await expect(hero(page)).toHaveText('$10.000');
      await pestana(page, 'historial');
      await expect(his(page).locator('.ten-hist-aviso')).toContainText('Ves lo último guardado.');
      await cerrar(page);
    }
    expect((await copia(page, 'rendimiento')).generado).toBe(G1);
  });

  test('capturas con la copia a la vista', async ({ cmPage: page }, info) => {
    test.skip(!process.env.CAP, 'solo cuando se piden capturas');
    const ancho = info.project.name === 'chromium-mobile' ? 390 : 1280;
    await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
    const ctl = await preparar(page);
    ctl.cartera = { body: cartera(G1, [pos('TESTA', 100000), pos('TESTB', 50000), pos('TESTC', 30000)]) };
    await abrir(page);
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-vta-row')).toContainText('VENDA');
    await generadoCopia(page, 'historial').toBe(G1);
    await pestana(page, 'rendimiento');
    await generadoCopia(page, 'rendimiento').toBe(G1);
    await cerrar(page);
    ctl.caido = true;
    await abrir(page);
    const foto = async (n) => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(process.env.CAP, `${n}-${ancho}.png`) }); };
    await expect(ten(page).locator('.ten-act-err')).toBeVisible();
    await foto('tenencias');
    await pestana(page, 'historial');
    await expect(his(page).locator('.ten-hist-aviso')).toBeVisible();
    await foto('historial');
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.cc-aviso')).toBeVisible();
    await foto('rendimiento');
  });
});

// Patrimonio: una cartera vacía sin prueba de IOL no puede dejar las cuentas en 0.
test.describe('Patrimonio ante una cartera vacía', () => {
  const CUENTAS = [
    { id: 'acc', name: 'Acciones', type: 'invest', balance: 150000, currency: 'ARS', fuente: 'cartera:acciones' },
    { id: 'bon', name: 'Bónos', type: 'invest', balance: 60000, currency: 'ARS' },
    { id: 'efe', name: 'Efectivo IOL', type: 'invest', balance: 5000, currency: 'ARS', fuente: 'cartera:efectivo' },
  ];
  const ANTES = [150000, 60000, 5000];
  const vacia = (ef, extra) => ({ body: { ...cartera(G2, [], ef), ...extra } });
  async function armar(page, cuentas = CUENTAS) {
    const ctl = await preparar(page);
    await page.evaluate((c) => {
      // el disparo automático de app.js queda neutralizado: las pruebas lo llaman a mano
      window.__diario = Tenencias.syncPatrimonioDiario; Tenencias.syncPatrimonioDiario = async () => {};
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
      localStorage.removeItem('cdm_carteraSyncDia');
      S.accounts = JSON.parse(JSON.stringify(c));
    }, cuentas);
    return ctl;
  }
  const saldos = (page) => page.evaluate(() => S.accounts.map(a => a.balance));
  async function actualizarCon(page, ctl, respuesta) {
    await abrir(page);
    await subpestana(page, 'posiciones');
    await expect(fila(page, 'TESTA')).toBeVisible();
    ctl.cartera = respuesta;
    await ten(page).locator('.ten-act-btn').click();
    await expect(ten(page).locator('.ten-act-btn')).toBeEnabled();
  }

  for (const [nombre, ef] of [['sin efectivo informado', null], ['con efectivo informado', 900000]]) {
    test('«Actualizar» con vacío sin prueba, ' + nombre + ': no toca ninguna cuenta y avisa', async ({ cmPage: page }) => {
      const ctl = await armar(page);
      await actualizarCon(page, ctl, vacia(ef));
      expect(await saldos(page)).toEqual(ANTES);
      await expect(page.locator('body')).toContainText('Patrimonio queda como estaba');
    });
  }

  test('el sync diario con vacío sin prueba no toca nada ni marca el día', async ({ cmPage: page }) => {
    const ctl = await armar(page);
    ctl.cartera = vacia(900000);
    await page.evaluate(() => window.__diario());
    expect(ctl.llamadas).toContain('GET /cartera');
    expect(await saldos(page)).toEqual(ANTES);
    expect(await page.evaluate(() => localStorage.getItem('cdm_carteraSyncDia'))).toBeNull();
  });

  test('vacío con la prueba de IOL: Acciones y Bonos quedan en 0 y el efectivo se actualiza', async ({ cmPage: page }) => {
    const ctl = await armar(page);
    await actualizarCon(page, ctl, vacia(900000, { portafolioOk: true }));
    await expect.poll(() => saldos(page)).toEqual([0, 0, 900000]);
  });

  test('sin nada en Acciones ni Bonos, una cartera vacía sigue actualizando el efectivo', async ({ cmPage: page }) => {
    const ctl = await armar(page, CUENTAS.map(a => a.id === 'efe' ? a : { ...a, balance: 0 }));
    ctl.cartera = vacia(900000);
    await page.evaluate(() => window.__diario());
    await expect.poll(() => saldos(page)).toEqual([0, 0, 900000]);
  });
});

// Casos de la verificación ciega: respuestas rotas, vacíos sin prueba, datos que faltan, textos y el formulario a medio escribir.
test.describe('Cartera ante respuestas incompletas', () => {
  const G3 = '2026-12-22T18:30:00Z';
  const hero = (page) => rnd(page).locator('.rnd-det .ten-hero-num');
  const conEfectivo = (generado, lista, saldo) => ({ ...operaciones(generado, lista), efectivo: saldo == null ? null : { ARS: { saldo }, USD: { saldo: 0 } } });
  // Primera visita: deja las copias de Mis tenencias y Rendimiento. → el resultado que se ve.
  async function visita(page, ctl) {
    await abrir(page);
    await pestana(page, 'rendimiento');
    await generadoCopia(page, 'rendimiento').toBe(ctl.cartera.body.generado);
    await expect(rnd(page).locator('.rnd-act')).toHaveText('Actualizar');
    const total = await hero(page).textContent();
    await cerrar(page);
    return total;
  }

  test('F1 · operaciones con contenido roto o vacías: sigue la copia, con su fecha y el aviso', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    ctl.cartera = { body: rndCartera(G1, 60000) };
    const total = await visita(page, ctl);
    ctl.cartera = { body: rndCartera(G2, 60000) };
    const sinRespuesta = 'IOL no responde ahora. Ves lo último guardado.';
    for (const [ops, aviso] of [[{ raw: 'null' }, sinRespuesta], [{ body: {} }, sinRespuesta],
      [{ body: operaciones(G2, [{}]) }, sinRespuesta], [{ body: operaciones(G2, [null]) }, sinRespuesta],
      [{ body: operaciones(G2, []) }, 'IOL respondió sin operaciones y no se puede confirmar. Ves lo último guardado.']]) {
      ctl.ops = ops;
      await abrir(page);
      await pestana(page, 'rendimiento');
      await expect(rnd(page).locator('.cc-aviso')).toHaveText(aviso);
      await expect(marca(rnd(page))).toHaveText(MARCA1);
      await expect(hero(page)).toHaveText(total);
      await cerrar(page);
      const c = await copia(page, 'rendimiento');
      expect([c.generado, c.datos.ops.operaciones.length]).toEqual([G1, 1]);
    }
  });

  test('F2 · /cartera caído y archivo semanal más nuevo pero vacío: sigue la copia', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    ctl.cartera = { status: 502, body: { error: 'iol' } };
    ctl.ten = { body: cartera(G3, [], null) };
    await abrir(page);
    await expect.poll(() => ctl.llamadas.includes('GET /datos/tenencias.json')).toBe(true);
    await expect(ten(page).locator('.ten-act-err')).toBeVisible();
    await page.waitForTimeout(800);   // que se procese el archivo semanal: no tiene que cambiar nada
    await expect(marca(ten(page))).toHaveText(MARCA1);
    await expect(fila(page, 'TESTA')).toContainText('$100.000');
  });

  test('F3 · llega la respuesta mientras se escribe: el formulario no se toca y se repinta al salir', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    ctl.cartera = { body: rndCartera(G1, 60000) };
    await visita(page, ctl);
    const form = rnd(page).locator('.rnd-form'), fecha = form.locator('.rnd-f-fecha'), monto = form.locator('.rnd-f-monto');
    // control: lo que queda al teclear sin que llegue nada en el medio
    await abrir(page);
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.rnd-act')).toHaveText('Actualizar');
    await fecha.focus();
    await page.keyboard.type('0310');
    const esperada = await fecha.inputValue();
    await cerrar(page);

    let valor = 60000;
    for (const campo of ['fecha', 'monto', 'tipo']) {
      await abrir(page);
      await subpestana(page, 'posiciones');
      await expect(fila(page, 'TESTA')).toBeVisible();
      ctl.cartera = { body: rndCartera(G3, valor += 5000) };
      const soltar = ctl.frenar('/cartera');
      await pestana(page, 'rendimiento');
      await expect(marca(rnd(page))).toBeVisible();
      await form.evaluate(n => { n.dataset.previo = '1'; });
      if (campo === 'fecha') { await fecha.focus(); await page.keyboard.type('03'); }
      else if (campo === 'monto') { await monto.click(); await page.keyboard.type('125'); await page.keyboard.press('ArrowLeft'); }
      else { await monto.fill('77'); await form.locator('.rnd-f-tipo').selectOption('retiro'); await form.locator('.rnd-f-tipo').focus(); }
      soltar();
      await expect(marca(rnd(page))).toHaveCount(0);                 // lo de alrededor ya es lo nuevo
      await expect(hero(page)).not.toHaveText('$10.000');
      await expect(form).toHaveAttribute('data-previo', '1');        // el mismo formulario
      if (campo === 'fecha') { await page.keyboard.type('10'); await expect(fecha).toHaveValue(esperada); }
      if (campo === 'monto') { await page.keyboard.type('9'); await expect(monto).toHaveValue('1295'); }
      await rnd(page).locator('.rnd-det .sec-label').first().click();   // sale del formulario
      await expect(form).not.toHaveAttribute('data-previo', '1');
      if (campo === 'fecha') await expect(fecha).toHaveValue(esperada);
      if (campo === 'monto') await expect(monto).toHaveValue('1295');
      if (campo === 'tipo') { await expect(form.locator('.rnd-f-tipo')).toHaveValue('retiro'); await expect(monto).toHaveValue('77'); }
      await cerrar(page);
    }
  });

  test('F4 · los errores se dicen en una frase, sin códigos ni inglés', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    const tecnico = { status: 502, body: { error: 'iol_unavailable', message: 'No se pudo consultar IOL: portafolio IOL falló (HTTP 500)' } };
    ctl.ten = { body: VIEJA };
    ctl.cartera = { status: 502, body: {} };
    await abrir(page);
    await expect(ten(page).locator('.ten-act-err')).toHaveText('En vivo no disponible: IOL no responde ahora.');
    ctl.cartera = tecnico;
    await ten(page).locator('.ten-act-btn').click();
    await expect(page.locator('#toast')).toHaveText('No se pudo actualizar: IOL no responde ahora.');
    await expect(ten(page).locator('.ten-act-err')).toHaveText('En vivo no disponible: IOL no responde ahora.');
    await page.route('**/cartera/serie**', r => r.abort());
    await subpestana(page, 'posiciones');
    await fila(page, 'TESTA').click();
    await expect(ten(page).locator('.ten-precio-msg')).toContainText('No llegó la serie de precios.');
    await expect(ten(page).locator('.ten-precio-msg')).not.toContainText('fetch');
    ctl.ops = tecnico;
    await pestana(page, 'rendimiento');
    await expect(rnd(page).locator('.rnd-error')).toContainText('IOL no responde ahora.');
    await expect(rnd(page).locator('.rnd-error')).not.toContainText('HTTP');
  });

  test('N2 · sin efectivo en la respuesta: el total no baja, lo dice y Patrimonio no cambia', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    await visitaBuena(page, ctl);
    const total = ten(page).locator('.ten-hero-num');
    await abrir(page);
    await subpestana(page, 'posiciones');
    await expect(fila(page, 'TESTA')).toBeVisible();
    const antes = await total.textContent();
    ctl.cartera = { body: cartera(G2, VIEJA.tenencias, null) };
    await ten(page).locator('.ten-act-btn').click();
    await expect(ten(page).locator('.cc-relleno')).toHaveText('Esta vez no llegó el efectivo: se usa lo guardado del 20/12 14:05.');
    await expect(total).toHaveText(antes);
    await cerrar(page);
    await abrir(page);   // también al reabrir, desde la copia
    await expect(total).toHaveText(antes);
    await expect(ten(page).locator('.cc-relleno')).toContainText('el efectivo');
  });

  test('N2 · sin efectivo y con otra cantidad: no se completa (se contaría dos veces) y se avisa, también al reabrir', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    ctl.ops = { body: conEfectivo(G1, [venta(1, 'VENDA')], 8000) };
    await visita(page, ctl);
    const aviso = 'Esta vez no llegó el efectivo y tus posiciones cambiaron: los números de abajo no lo incluyen.';
    const c2 = cartera(G2, [{ ...VIEJA.tenencias[0], cantidad: +VIEJA.tenencias[0].cantidad + 1 }], null);
    ctl.cartera = { body: c2 }; ctl.ops = { body: conEfectivo(G2, [venta(1, 'VENDA')], null) };
    for (let i = 0; i < 2; i++) {
      await abrir(page);
      await expect(marca(ten(page))).toHaveCount(0);
      await expect(ten(page).locator('.cc-sin-efectivo')).toHaveText(aviso);
      await pestana(page, 'rendimiento');
      await expect(marca(rnd(page))).toHaveCount(0);
      await expect(rnd(page).locator('.cc-sin-efectivo')).toHaveText(aviso);
      await cerrar(page);
    }
    ctl.cartera = { body: { ...c2, generado: G3, efectivo: VIEJA.efectivo } };
    await abrir(page);
    await expect(marca(ten(page))).toHaveCount(0);
    await expect(ten(page).locator('.cc-sin-efectivo')).toHaveCount(0);
  });

  test('N2 · Rendimiento sin efectivo ni S&P: el total no baja y lo dice', async ({ cmPage: page }) => {
    const ctl = await preparar(page);
    ctl.cartera = { body: rndCartera(G1, 60000) };
    ctl.ops = { body: conEfectivo(G1, [venta(1, 'VENDA')], 8000) };
    const total = await visita(page, ctl);
    ctl.cartera = { body: rndCartera(G2, 60000) };
    ctl.ops = { body: conEfectivo(G2, [venta(1, 'VENDA')], null) };
    ctl.mercado = { body: { ...MERCADO, spy: null } };
    await abrir(page);
    await pestana(page, 'rendimiento');
    await expect(marca(rnd(page))).toHaveCount(0);
    await expect(rnd(page).locator('.cc-relleno')).toHaveText('Esta vez no llegó el efectivo ni el S&P 500: se usa lo guardado del 20/12 14:05.');
    await expect(hero(page)).toHaveText(total);
    await expect(rnd(page)).not.toContainText('No llegó la cotización del S&P 500');
  });
});
