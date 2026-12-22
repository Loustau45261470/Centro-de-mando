// Radar v3 · V1: esqueleto de la ficha y cabecera (radar-ficha.js + radar.js `pintarFicha` + radar-a.css), con el Worker mockeado (page.route)
// y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, HALO, NOVA…: ninguna es de la cartera real).
// Los scripts y el CSS del Radar v3 los carga index.html (INT-1): estos tests no los inyectan.
// Con RADAR_SHOTS=<carpeta> guarda además las capturas de la app y de la maqueta (RADAR_MQ=<ruta del html de la maqueta>) para compararlas.
'use strict';
const path = require('path');
const fs = require('fs');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const D = require('./fixtures/radar-a.js');
const VAL = require('../radar-valuacion.js');

const RAIZ = path.join(__dirname, '..');
const SHOTS = process.env.RADAR_SHOTS || '';
const MQ = process.env.RADAR_MQ || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const REGLA = { mult: 'pe', ventana: '5A', tramo: 'alto', desde: '2026-12-10' };   // «Optimista»: el valor justo queda por encima del precio de hoy (LEDs verdes)
const TENENCIAS = { generado: '2026-12-08T12:00:00Z', tenencias: [{ simbolo: 'KAEL', valorizado: 30000 }, { simbolo: 'NOVA', valorizado: 10000 }, { simbolo: 'ZZZZ', valorizado: 60000 }] };   // KAEL 30 %, NOVA 10 %

// opciones: regla (regla de KAEL), archivos (pisa archivos), falla (archivos que dan 500), demora (ms que tarda mercado-*.json), puerta (promesa: mercado-*.json no responde hasta que se resuelve)
async function abrir(page, o = {}) {
  const ctl = { archivos: Object.assign({ 'tenencias.json': TENENCIAS }, D.archivos(o.archivos)), falla: new Set(o.falla || []), llamadas: [] };
  await page.route('**/cdn.jsdelivr.net/npm/simple-icons@*/icons/*.svg', (r) => r.fulfill({ status: 404, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'no' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
    const m = /^\/datos\/(.+\.json)$/.exec(u.pathname);
    if (m) {
      ctl.llamadas.push(m[1]);
      if (o.demora && /^mercado-/.test(m[1])) await new Promise((x) => setTimeout(x, o.demora));
      if (o.puerta && /^mercado-/.test(m[1])) await o.puerta;
      if (ctl.falla.has(m[1])) return json(500, { error: 'boom' });
      return ctl.archivos[m[1]] !== undefined ? json(200, ctl.archivos[m[1]]) : json(404, { error: 'not_found', message: 'Ese archivo no existe.' });
    }
    return json(404, { error: 'not_found_route' });
  });
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; S.accounts = [{ id: 'inv', name: 'Inversiones', type: 'invest', balance: 1000, currency: 'ARS', icon: '📈' }]; });
  if (o.regla !== false) await page.evaluate((r) => RadarEstado.setRegla('KAEL', r), o.regla || REGLA);
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
  return ctl;
}
const pane = (page) => page.locator('#cov-pane-radar');
const emp = (page, t) => pane(page).locator(`#rda .rda-fr button[data-t="${t}"]`);
const elegir = async (page, t) => { await emp(page, t).click(); await expect(pane(page).locator('#rda .rda-id h2')).toBeVisible(); await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText(t); };
const us = (v) => 'US$ ' + v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ultimo = (T) => D.precio(T).cierres.slice(-1)[0];

// Valor justo esperado, calculado en Node con el mismo módulo puro (radar-valuacion.js) y los mismos datos.
function esperadoVJ(T, regla) {
  const emp = D.config().empresas.find((e) => e.ticker === T), h = D.historia(T), q = h.trimestres[h.trimestres.length - 1];
  const series = VAL.seriesMultiplos({ precio: D.precio(T), historia: h, mercado: D.mercado(T), peSa: D.peSa(), emp, manual: D.manual() });
  const [fecha, px] = ultimo(T);
  return VAL.valorJusto(regla, series, { precio: px, acc: q.acciones_diluidas, deudaNeta: q.deuda - q.caja, hoy: fecha });
}
const desborde = (page) => page.evaluate(() => {
  const p = document.querySelector('#cov-pane-radar'), w = document.documentElement.clientWidth;
  const fuera = [...p.querySelectorAll('#rda *')].filter((e) => {
    if (e.closest('.rda-fr') || e.closest('.rd-tabla-wrap') || e.closest('.rda-sw') || e.closest('.rd-k-f')) return false;   // se desplazan por dentro
    if (e.closest('.rda-fhs') && !e.closest('.rda-fhs.rda-show')) return false;
    if (e.classList.contains('rda-edge')) return false;                                     // brillo que recorre el borde: lo recorta el overflow:hidden de su tarjeta
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.right > w + 1 || r.left < -1);
  }).map((e) => (typeof e.className === 'string' && e.className) || e.tagName).slice(0, 6);
  const ov = document.querySelector('#ov-cartera .cm-ov-body');
  return { doc: document.documentElement.scrollWidth - w, cuerpo: ov.scrollWidth - ov.clientWidth, fuera };
});
async function foto(loc, nombre, espera = 450) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.page().waitForTimeout(espera);
  await loc.screenshot({ path: path.join(SHOTS, nombre + '.png') });
}

test.describe('ficha v3 · esqueleto y cabecera (V1)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('cabecera: monograma, nombre, chip, EN CARTERA %, precio con fecha de cierre, línea de moneda y pestañas', async ({ cmPage: page }) => {
    await abrir(page);
    await expect(pane(page).locator('#rda .rda-fr button')).toHaveCount(10);
    await expect(pane(page).locator('#rda .rda-fr .rda-dot')).toHaveCount(2);           // KAEL y NOVA están en la cartera de prueba
    await expect(emp(page, 'KAEL').locator('.rda-dot')).toHaveCount(1);
    await expect(emp(page, 'HALO').locator('.rda-dot')).toHaveCount(0);
    await elegir(page, 'KAEL');
    const c = pane(page);
    await expect(c.locator('.rda-fh .rda-lm.rda-big')).toHaveText('KA');
    await expect(c.locator('.rda-fh h2')).toHaveText('Kael Pagos');
    await expect(c.locator('.rda-fh .rda-sub')).toContainText('Redes de pago');
    await expect(c.locator('.rda-fh .rda-sub')).toContainText('EN CARTERA · 30,0%');
    const [f, px] = ultimo('KAEL');
    await expect(c.locator('.rda-fh .rda-px b')).toHaveText(us(px));
    await expect(c.locator('.rda-fh .rda-px')).toContainText('cierre del 8 dic 2026 · fuera de horario');
    await expect(c.locator('.rda-fh .rda-px')).toContainText('En horario, con 15 min de retraso');
    expect(f).toBe('2026-12-08');
    await expect(c.locator('.rda-fh .rda-px > span')).toContainText('en la rueda');
    await expect(c.locator('.rda-cur')).toContainText('Cifras y fechas según sus fuentes');
    await expect(c.locator('.rda-cur .rda-tag')).toHaveText('USD · moneda en que reporta');
    await expect(c.locator('.rda-it .rda-sw button')).toHaveText(['Resumen', 'Números', 'Valuación']);
    await expect(c.locator('.rda-it .rda-sw button.rda-on')).toHaveText('Resumen');
    // una empresa fuera de la cartera no lleva la etiqueta
    await elegir(page, 'HALO');
    await expect(c.locator('.rda-fh .rda-sub')).not.toContainText('EN CARTERA');
  });

  test('regla de valor justo: LEDs, texto y valor salen de RadarValuacion.valorJusto; sin regla dice «Sin valor justo todavía»', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    const vj = esperadoVJ('KAEL', REGLA), g = vj.distancia * 100, c = pane(page).locator('.rda-fh .rda-vj');
    expect(vj.valor).toBeGreaterThan(0);
    await expect(c.locator('.rda-t b')).toHaveText(`Hoy está ${Math.round(Math.abs(g))}% ${g < 0 ? 'abajo' : 'arriba'} de tu valor justo`);
    await expect(c.locator('.rda-t span')).toHaveText(us(vj.valor));
    await expect(c.locator('.rda-rule i')).toHaveCount(24);
    expect(await c.locator('.rda-rule i.rda-g, .rda-rule i.rda-r').count()).toBeGreaterThan(0);
    await expect(c.locator(g < 0 ? '.rda-rule i.rda-g' : '.rda-rule i.rda-r').first()).toBeVisible();
    const pos = await c.locator('.rda-rule q').evaluate((q) => parseFloat(q.style.left));
    expect(pos).toBeCloseTo(Math.min(98, Math.max(2, 50 + g / 40 * 50)), 3);
    await expect(c.locator('.rda-meta')).toContainText('10 dic 2026');
    await expect(c.locator('.rda-meta')).toContainText('P/E · promedio 5 años');
    await expect(c.locator('.rda-meta')).toContainText('Escenario Optimista');
    // escenario pesimista: el precio queda por encima del valor justo → LEDs rojos hacia la derecha
    await page.evaluate(() => RadarEstado.setRegla('KAEL', { mult: 'pe', ventana: '5A', tramo: 'bajo', desde: '2026-12-10' }));
    await elegir(page, 'HALO'); await elegir(page, 'KAEL');
    const vb = esperadoVJ('KAEL', { mult: 'pe', ventana: '5A', tramo: 'bajo' });
    await expect(c.locator('.rda-t b')).toHaveText(`Hoy está ${Math.round(vb.distancia * 100)}% arriba de tu valor justo`);
    expect(await c.locator('.rda-rule i.rda-r').count()).toBeGreaterThan(0); expect(await c.locator('.rda-rule i.rda-g').count()).toBe(0);
    // sin regla (HALO no tiene)
    await elegir(page, 'HALO');
    await expect(pane(page).locator('.rda-fh .rda-vj.rda-none .rda-t b')).toHaveText('Sin valor justo todavía');
    expect(await pane(page).locator('.rda-fh .rda-rule').count()).toBe(0);
  });

  test('una regla que hoy no se puede calcular (banco con EV/EBITDA) lo dice, no inventa un valor', async ({ cmPage: page }) => {
    await abrir(page, { regla: false });
    await page.evaluate(() => RadarEstado.setRegla('SOLM', { mult: 'ev', ventana: '5A', tramo: 'prom' }));
    await elegir(page, 'SOLM');
    await expect(pane(page).locator('.rda-fh .rda-vj.rda-none .rda-t b')).toHaveText('Tu valor justo no se puede calcular hoy');
    await expect(pane(page).locator('.rda-fh .rda-vj.rda-none')).toContainText('EV/EBITDA · promedio 5 años');
  });

  test('cambiar de empresa y de pestaña funciona; la pestaña elegida se recuerda; Resumen = precio + Lo esencial (la lista con fuente y «reportar» vive en Números)', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    const c = pane(page);
    await expect(c.locator('[data-pane] [data-res] [data-pxp]')).toBeVisible();           // V12: Resumen = gráfico de precio…
    await expect(c.locator('[data-pane] [data-res] [data-ese]')).toBeVisible();           // …y Lo esencial; ya no la lista de siempre
    await expect(c.locator('[data-pane] .rd-sec')).toHaveCount(0);
    await c.locator('.rda-it .rda-sw button', { hasText: 'Valuación' }).click();
    await expect(c.locator('.rda-it .rda-sw button.rda-on')).toHaveText('Valuación');
    await expect(c.locator('[data-pane] .rd-sec')).toHaveCount(0);
    await expect(c.locator('[data-pane] [data-val]')).toBeVisible();
    await elegir(page, 'NOVA');                                                           // la pestaña se recuerda al cambiar de empresa
    await expect(c.locator('.rda-it .rda-sw button.rda-on')).toHaveText('Valuación');
    await expect(c.locator('.rda-fh h2')).toHaveText('Nova Cloud');
    await c.locator('.rda-it .rda-sw button', { hasText: 'Resumen' }).click();
    await expect(c.locator('[data-pane] [data-res] [data-pxp]')).toBeVisible();
    await expect(c.locator('[data-pane] .rd-kpi')).toHaveCount(0);                         // la fuente y el «reportar» de cada indicador se prueban en radar-numeros-ui.spec.js (V11: Números › Todos los indicadores)
  });

  test('«Siguiendo»: la estrella guarda en S.radar.siguiendo vía RadarEstado y se sincroniza entre la cabecera y la barra fija', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    await page.evaluate(() => { window.__g = 0; const o = window.saveState; window.saveState = function () { window.__g++; return o.apply(this, arguments); }; });
    const c = pane(page), b = c.locator('.rda-cur [data-fol]');
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(b).toContainText('Siguiendo');
    expect(await page.evaluate(() => S.radar.siguiendo.KAEL)).toMatchObject({ desde: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(await page.evaluate(() => window.__g)).toBeGreaterThanOrEqual(1);
    await expect(c.locator('.rda-fhs [data-fol]')).toHaveAttribute('aria-pressed', 'true');
    // se recuerda al volver a pintar y al cambiar de empresa y volver
    await elegir(page, 'HALO'); await elegir(page, 'KAEL');
    await expect(c.locator('.rda-cur [data-fol]')).toHaveAttribute('aria-pressed', 'true');
    await c.locator('.rda-cur [data-fol]').click();
    await expect(c.locator('.rda-cur [data-fol]')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => 'KAEL' in S.radar.siguiendo)).toBe(false);
    expect(await page.evaluate(() => Array.isArray(S.radar.items))).toBe(true);           // items no se toca
  });

  test('estados: cargando, error de lectura (con Reintentar) y sin datos', async ({ cmPage: page }) => {
    // cargando: mercado no responde hasta que el test lo suelta; mientras tanto se ve el placeholder HUD.
    // (Una demora fija de 1500 ms no sirve a 390: el click tarda ~2 s en volver y el placeholder ya pasó.)
    let soltar; const puerta = new Promise((ok) => { soltar = ok; });
    await abrir(page, { puerta });
    try {
      await emp(page, 'KAEL').click();
      await expect(pane(page).locator('#rda .rd-ficha .hud-load')).toBeVisible();
    } finally { soltar(); }
    await expect(pane(page).locator('#rda .rda-fh h2')).toHaveText('Kael Pagos', { timeout: 15000 });
  });
  test('estado de error: los tres archivos fallan → aviso con Reintentar', async ({ cmPage: page }) => {
    const ctl = await abrir(page, { falla: ['mercado-KAEL.json', 'historia-KAEL.json', 'kpis-KAEL.json'] });
    await emp(page, 'KAEL').click();
    const av = pane(page).locator('#rda .rd-ficha .rda-aviso');
    await expect(av).toContainText('No se pudieron leer los datos de Kael Pagos');
    await expect(av.locator('[data-act="reintentar"]')).toBeVisible();
    ctl.falla.clear();
    await av.locator('[data-act="reintentar"]').click();
    await expect(pane(page).locator('#rda .rda-fh h2')).toHaveText('Kael Pagos');
  });
  test('estado sin datos: los tres archivos no existen → aviso en castellano, sin jerga', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'mercado-HALO.json': undefined, 'historia-HALO.json': undefined, 'kpis-HALO.json': undefined } });
    await emp(page, 'HALO').click();
    const av = pane(page).locator('#rda .rd-ficha .rda-aviso');
    await expect(av).toContainText('Todavía no hay datos de Halo Card');
    await expect(av).not.toContainText(/job|extracci|JSON|json/);
    await expect(pane(page).locator('#rda .rda-fh h2')).toHaveText('Halo Card');
  });

  test('precio atrasado: si el último cierre es anterior a los datos de mercado se muestra con su fecha y la marca «atrasado»', async ({ cmPage: page }) => {
    const p = D.precio('KAEL'), cierres = p.cierres.slice(0, -2);
    await abrir(page, { archivos: { 'precio-KAEL.json': Object.assign({}, p, { cierres }) } });
    await elegir(page, 'KAEL');
    const ult = cierres[cierres.length - 1];
    await expect(pane(page).locator('.rda-fh .rda-px b')).toHaveText(us(ult[1]));
    await expect(pane(page).locator('.rda-fh .rda-px .rda-late')).toContainText('último cierre disponible: 4 dic 2026 · atrasado');
    await expect(pane(page).locator('.rda-fh .rda-px')).not.toContainText('fuera de horario');
  });

  test('sin serie de precios todavía (precio-<T>.json no existe) usa el precio del archivo de mercado y no rompe', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'precio-KAEL.json': undefined } });
    await elegir(page, 'KAEL');
    await expect(pane(page).locator('.rda-fh .rda-px b')).toHaveText(us(D.mercado('KAEL').precio.valor));
    await expect(pane(page).locator('.rda-fh .rda-vj.rda-none')).toBeVisible();           // regla sin serie → no inventa valor
  });

  test('barra fija: aparece al bajar con empresa, precio y estrella; a 390 es compacta y no desborda', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    await elegir(page, 'KAEL');
    const barra = pane(page).locator('.rda-fhs');
    await expect(barra).not.toHaveClass(/rda-show/);
    expect(await barra.evaluate((e) => getComputedStyle(e).visibility)).toBe('hidden');
    await page.evaluate(() => { const b = document.querySelector('#ov-cartera .cm-ov-body'); b.scrollTop = 1600; });
    await expect(barra).toHaveClass(/rda-show/);
    expect(await barra.evaluate((e) => getComputedStyle(e).visibility)).toBe('visible');
    await expect(barra.locator('b').first()).toHaveText('KAEL');
    await expect(barra.locator('.rda-pxs b')).toHaveText(us(ultimo('KAEL')[1]));
    await expect(barra.locator('.rda-sh')).toBeVisible();                                  // «−NN% vs tu valor»
    await expect(barra.locator('.rda-lg').first()).toBeHidden();                           // versión larga oculta
    await expect(barra.locator('.rda-hide-m')).toBeHidden();
    await expect(barra.locator('[data-fol]')).toBeVisible();
    test.info().annotations.push({ type: 'medida', description: JSON.stringify(await page.evaluate(() => { const b = document.querySelector('#ov-cartera .cm-ov-body'), f = document.querySelector('.rda-fhs'); const cs = getComputedStyle(b); return { scrollerTop: b.getBoundingClientRect().top, barTop: f.getBoundingClientRect().top, padTop: cs.paddingTop, mask: cs.maskImage || cs.webkitMaskImage, offsetParent: f.offsetParent && f.offsetParent.className }; })) });
    const r = await barra.boundingBox(), anchoPantalla = await page.evaluate(() => document.documentElement.clientWidth);
    expect(r.x).toBeGreaterThanOrEqual(-1); expect(r.x + r.width).toBeLessThanOrEqual(anchoPantalla + 1);
    expect(r.height).toBeLessThan(60);                                                     // una sola línea
    const d = await desborde(page);
    expect(d.doc).toBeLessThanOrEqual(0); expect(d.cuerpo).toBeLessThanOrEqual(0); expect(d.fuera).toEqual([]);
    await foto(page.locator('#ov-cartera'), 'v1-app-390-barra-fija');
    // al volver arriba se esconde
    await page.evaluate(() => { document.querySelector('#ov-cartera .cm-ov-body').scrollTop = 0; });
    await expect(barra).not.toHaveClass(/rda-show/);
  });

  // Regresión: la barra estaba ANTES de la cabecera; al aparecer la empujaba hacia abajo, la cabecera volvía a verse,
  // la barra se escondía, la cabecera subía… y así sin parar en una franja de scroll (la ficha temblaba 32 px y el
  // menú de múltiplos no se podía tocar). En cada posición alrededor del umbral la barra tiene que quedarse quieta.
  test('barra fija: alrededor del umbral no titila (no empuja la cabecera)', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    const r = await page.evaluate(async () => {
      const b = document.querySelector('#ov-cartera .cm-ov-body'), fh = document.querySelector('#rda .rda-fh'), fhs = document.querySelector('#rda .rda-fhs');
      const umbral = Math.round(fh.getBoundingClientRect().bottom - b.getBoundingClientRect().top + b.scrollTop);
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const peores = [];
      for (let s = umbral - 48; s <= umbral + 48; s += 4) {
        b.scrollTop = s; await espera(300);
        let cambios = 0; const mo = new MutationObserver(() => cambios++); mo.observe(fhs, { attributes: true, attributeFilter: ['class'] });
        await espera(450); mo.disconnect();
        if (cambios) peores.push({ s, cambios });
      }
      return { umbral, peores };
    });
    expect(r.peores, `umbral ${r.umbral}`).toEqual([]);
  });

  test('390: la cabecera no desborda y todo entra en una columna', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    await elegir(page, 'KAEL');
    const d = await desborde(page);
    expect(d.doc).toBeLessThanOrEqual(0); expect(d.cuerpo).toBeLessThanOrEqual(0); expect(d.fuera).toEqual([]);
    await expect(pane(page).locator('.rda-fh .rda-px b')).toBeVisible();
  });

  test('movimiento reducido: ninguna animación corre en la ficha', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(page);
    await elegir(page, 'KAEL');
    await page.waitForTimeout(400);
    const corriendo = await page.evaluate(() => document.getElementById('rda').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length);
    expect(corriendo).toBe(0);
  });

  test('con movimiento: el anillo del monograma gira y los LED del valor justo titilan (hay animaciones corriendo)', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    await expect.poll(() => page.evaluate(() => document.getElementById('rda').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length)).toBeGreaterThan(5);
    const nombres = await page.evaluate(() => [...new Set(document.getElementById('rda').getAnimations({ subtree: true }).map((a) => a.animationName))]);
    expect(nombres).toEqual(expect.arrayContaining(['rda-spin', 'rda-ledPulse']));
  });

  test('capturas de la app (1280 y 390) para compararlas con la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    await emp(page, 'KAEL').click();
    await expect(pane(page).locator('.rda-fh h2')).toBeVisible();
    await foto(page.locator('#ov-cartera'), 'v1-app-1280-media-animacion', 250);        // a mitad de animación (LEDs entrando)
    await foto(page.locator('#ov-cartera'), 'v1-app-1280', 1800);
    await page.evaluate(() => { document.querySelector('#ov-cartera .cm-ov-body').scrollTop = 900; });
    await foto(page.locator('#ov-cartera'), 'v1-app-1280-barra-fija', 700);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { document.querySelector('#ov-cartera .cm-ov-body').scrollTop = 0; });
    await foto(page.locator('#ov-cartera'), 'v1-app-390', 1500);
    await emp(page, 'HALO').click();
    await expect(pane(page).locator('.rda-fh h2')).toHaveText('Halo Card');
    await foto(page.locator('#ov-cartera'), 'v1-app-390-sin-regla', 900);
    // maqueta
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A .fh');
      await m.waitForTimeout(250); await m.screenshot({ path: path.join(SHOTS, 'v1-mq-1280-media-animacion.png') });
      await m.waitForTimeout(1800); await m.screenshot({ path: path.join(SHOTS, 'v1-mq-1280.png') });
      await m.evaluate(() => { document.querySelector('#A .fh').scrollIntoView(); window.scrollBy(0, 400); });
      await m.waitForTimeout(700); await m.screenshot({ path: path.join(SHOTS, 'v1-mq-1280-barra-fija.png') });
      await m.setViewportSize({ width: 390, height: 844 }); await m.evaluate(() => window.scrollTo(0, 0)); await m.waitForTimeout(1200);
      await m.screenshot({ path: path.join(SHOTS, 'v1-mq-390.png') });
      await m.evaluate(() => { document.querySelector('#A .fh').scrollIntoView(); window.scrollBy(0, 400); }); await m.waitForTimeout(700);
      await m.screenshot({ path: path.join(SHOTS, 'v1-mq-390-barra-fija.png') });
      await ctx.close();
    }
  });
});

// ════════════════════════════════════════════════════════════════════════
// V2 · Datos clave (panel de instrumentos): capitalización, BPA en bloques LED, medidor del BPA esperado y dial de días con «+ Agendar».
// Los números esperados salen de RadarValuacion.datosClave en Node con los mismos datos inventados (no se recalculan a mano).
// «Hoy» de la ficha = la fecha local del navegador; por eso las fechas de resultados se arman relativas a hoy (no dependen del calendario).
// ════════════════════════════════════════════════════════════════════════
const f2d = (n) => String(n).padStart(2, '0');
const isoLocal = (d) => d.getFullYear() + '-' + f2d(d.getMonth() + 1) + '-' + f2d(d.getDate());
const enDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
const nf = (v, d) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), 1) + '%';
const mercadoCon = (T, fn) => { const m = D.mercado(T); fn(m); return { ['mercado-' + T + '.json']: m }; };
const resultadosEn = (T, fecha, estimada = true) => mercadoCon(T, (m) => { m.proximos_resultados.valor = { fecha, estimada }; });
const kx = (page, id) => pane(page).locator(`#rda .rda-kxw .rda-kx[data-kx="${id}"]`);
const esperadoDC = (T, over = {}) => {
  const h = over.historia || D.historia(T), m = over.mercado || D.mercado(T), emp = D.config().empresas.find((e) => e.ticker === T);
  return VAL.datosClave({ precio: over.precio || D.precio(T), historia: h, mercado: m, emp, hoy: isoLocal(new Date()) });
};
const bellDe = (page) => kx(page, 'res').locator('button[data-bell]');
const recordatorios = (page, T) => page.evaluate((t) => (S.reminders.finanzas || []).filter((r) => String(r.id).startsWith('rd-res-' + t + '-')).map((r) => ({ id: r.id, title: r.title, datetime: r.datetime })), T);
const quieto = (page) => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
async function recargar(page, o) { await quieto(page); await page.reload(); await waitForBoot(page); await completeLoginOverlay(page); return abrir(page, o); }

test.describe('ficha v3 · datos clave (V2)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('cuatro instrumentos con los números de datosClave: capitalización, BPA último, BPA estimado y días a resultados', async ({ cmPage: page }) => {
    const prox = enDias(30);
    await abrir(page, { archivos: resultadosEn('KAEL', prox) });
    await elegir(page, 'KAEL');
    const dc = esperadoDC('KAEL', { mercado: Object.values(resultadosEn('KAEL', prox))[0] });
    await expect(pane(page).locator('#rda .rda-kxw .rda-kx')).toHaveCount(4);
    // capitalización
    const cap = kx(page, 'cap'), mM = dc.cap.hoy / 1e9;
    await expect(cap.locator('.rda-kx-t')).toHaveText('Capitalización');
    await expect(cap.locator('.rda-kx-v')).toHaveText('US$ ' + nf(mM, mM >= 100 ? 0 : 1) + 'mil M');
    await expect(cap.locator('.rda-kx-s')).toContainText('al 8 dic 2026');
    await expect(cap.locator('.rda-kx-s')).toContainText(pct(dc.cap.var1a * 100) + ' en 1 año');
    // BPA último: 8 trimestres contables + el estimado, en bloques LED
    const bpa = kx(page, 'bpa');
    await expect(bpa.locator('.rda-kx-t')).toHaveText('BPA último · ' + dc.bpa.ult.trimestre);
    await expect(bpa.locator('.rda-kx-v')).toHaveText(us(dc.bpa.ult.v));
    await expect(bpa.locator('.rda-kx-s')).toContainText('contable');
    await expect(bpa.locator('.rda-kx-t')).not.toContainText('aproximado');
    expect(dc.bpa.hist).toHaveLength(8);
    await expect(bpa.locator('svg rect.rda-led.rda-ex').first()).toBeAttached();            // el estimado: bloques con borde de trazos
    const cols = await bpa.locator('svg rect.rda-led:not(.rda-ex)').evaluateAll((rs) => new Set(rs.map((r) => r.getAttribute('x'))).size);
    expect(cols).toBe(8);                                                                    // una columna por trimestre presentado
    // BPA estimado: valor, % vs el mismo trimestre del año anterior y medidor
    const est = kx(page, 'est');
    await expect(est.locator('.rda-kx-t')).toHaveText('BPA estimado · ' + dc.bpaEst.trimestre);
    await expect(est.locator('.rda-kx-v')).toHaveText(us(dc.bpaEst.v));
    await expect(est.locator('.rda-kx-s')).toContainText('consenso · ' + pct(dc.bpaEst.vsAnioAnterior * 100) + ' vs ' + dc.bpaEst.base.trimestre);
    await expect(est.locator('svg .rda-ndl')).toBeAttached();
    expect(await est.locator('svg path.rda-led:not(.rda-off)').count()).toBeGreaterThan(0);
    // próximos resultados
    const res = kx(page, 'res');
    expect(dc.resultados.dias).toBe(30);
    await expect(res.locator('.rda-dial-c b')).toHaveText('30');
    await expect(res.locator('.rda-kx-s')).toContainText('faltan 30 días');
    await expect(res.locator('.rda-kx-s')).toContainText('fecha estimada');
    await expect(res.locator('.rda-kx-v')).toContainText(prox.slice(8, 10).replace(/^0/, ''));
  });

  test('cada instrumento tiene su luz: esquinas HUD, línea que se dibuja, LED en secuencia, aguja y dial que gira', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    await expect(kx(page, 'cap').locator('svg path.rda-draw')).toBeAttached();
    await expect(kx(page, 'cap').locator('.rda-tipd')).toBeAttached();
    await expect(kx(page, 'bpa').locator('svg rect.rda-led').first()).toBeAttached();
    await expect(kx(page, 'res').locator('.rda-dial .rda-spin').first()).toBeAttached();
    for (const id of ['cap', 'bpa', 'est', 'res']) {
      await expect(kx(page, id).locator('.rda-ec')).toBeAttached();                          // esquina inferior; la superior es ::before
      await expect(kx(page, id).locator('i.rda-edge').first()).toBeAttached();               // brillo que recorre el borde (fxBind)
    }
    // draw / ledIn / needle son de una sola pasada (1,3-2 s) y quedan 'finished' si la máquina es lenta: sirven 'running' o 'finished'; lo que no vale es 'paused' (fuera de pantalla se pausan a propósito: rda-idle, batería): a 390 Datos clave queda bajo el pliegue, así que se lo lleva a la vista antes de medir
    await page.evaluate(() => document.querySelector('#rda .rda-kxw').scrollIntoView({ block: 'center' }));
    await expect.poll(() => page.evaluate(() => [...new Set(document.querySelectorAll('#rda .rda-kxw').length ? document.getElementById('rda').getAnimations({ subtree: true }).filter((a) => (a.playState === 'running' || a.playState === 'finished') && a.effect.target.closest('.rda-kxw')).map((a) => a.animationName) : [])].sort()))
      .toEqual(expect.arrayContaining(['rda-draw', 'rda-ledIn', 'rda-needle', 'rda-spin']));
  });

  test('movimiento reducido: los instrumentos quedan quietos pero completos (línea trazada, aguja en su valor)', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(page);
    await elegir(page, 'KAEL');
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({
      corriendo: document.getElementById('rda').getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect.target.closest('.rda-kxw')).length,
      trazo: getComputedStyle(document.querySelector('#rda .rda-kx[data-kx="cap"] path.rda-draw')).strokeDashoffset,
      aguja: getComputedStyle(document.querySelector('#rda .rda-kx[data-kx="est"] .rda-ndl')).transform,
      pulso: document.querySelectorAll('#rda .rda-kx[data-kx="cap"] .rda-pulse-run').length,
      agujaVisible: (() => { const l = document.querySelector('#rda .rda-kx[data-kx="est"] .rda-ndl line'), f = l && getComputedStyle(l.parentNode).filter; const el = document.querySelector((f.match(/#[^")]+/) || ['#x'])[0]); return !!el && el.getAttribute('filterUnits') === 'userSpaceOnUse'; })(),
    }));
    expect(r.corriendo).toBe(0);
    expect(parseFloat(r.trazo)).toBe(0);
    expect(r.aguja).not.toBe('none');
    expect(r.agujaVisible).toBe(true);                                                       // el filtro de la aguja es en unidades de usuario: con la caja de una línea vertical (ancho 0) la aguja no se dibujaba
    expect(r.pulso).toBe(0);
  });

  test('«+ Agendar» crea el recordatorio (aparece en CMDeadlines), no se duplica y vuelve a «+ Agendar» al desagendar', async ({ cmPage: page }) => {
    const prox = enDias(30);
    await abrir(page, { archivos: resultadosEn('KAEL', prox) });
    await elegir(page, 'KAEL');
    await expect(bellDe(page)).toHaveText('+ Agendar');
    expect(await recordatorios(page, 'KAEL')).toEqual([]);
    await bellDe(page).click();
    await expect(bellDe(page)).toHaveText('✓ Agendado');
    await expect(bellDe(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await recordatorios(page, 'KAEL')).toEqual([{ id: 'rd-res-KAEL-' + prox, title: 'Resultados de Kael Pagos', datetime: prox + 'T09:00' }]);
    const ids = await page.evaluate(() => CMDeadlines.collect(S, { now: Date.now(), tz: '-03:00' }).map((x) => x.id).filter((i) => String(i).startsWith('rd-res-')));
    expect(ids).toEqual(['rd-res-KAEL-' + prox]);
    await elegir(page, 'NOVA'); await elegir(page, 'KAEL');                                 // al volver a pintar sigue encendido y sin duplicar
    await expect(bellDe(page)).toHaveText('✓ Agendado');
    expect(await recordatorios(page, 'KAEL')).toHaveLength(1);
    await bellDe(page).click();
    await expect(bellDe(page)).toHaveText('+ Agendar');
    expect(await recordatorios(page, 'KAEL')).toEqual([]);
  });

  test('recarga real: «✓ Agendado» sigue encendido (recordatorio en S.reminders.finanzas)', async ({ cmPage: page }) => {
    const o = { archivos: resultadosEn('KAEL', enDias(30)) };
    await abrir(page, o);
    await elegir(page, 'KAEL');
    await bellDe(page).click();
    await expect(bellDe(page)).toHaveText('✓ Agendado');
    await recargar(page, o);
    await elegir(page, 'KAEL');
    await expect(bellDe(page)).toHaveText('✓ Agendado');
    expect((await recordatorios(page, 'KAEL')).map((r) => r.id)).toEqual(['rd-res-KAEL-' + enDias(30)]);
  });

  test('si la fecha de resultados cambió dice «la fecha cambió · reagendar» y reagendar deja un solo recordatorio con la fecha nueva', async ({ cmPage: page }) => {
    const vieja = enDias(25), nueva = enDias(32);
    await abrir(page, { archivos: resultadosEn('KAEL', nueva) });
    await page.evaluate((f) => RadarEstado.agendar('KAEL', f, 'Kael Pagos'), vieja);
    await elegir(page, 'KAEL');
    await expect(bellDe(page)).toHaveText('la fecha cambió · reagendar');
    await expect(bellDe(page)).not.toHaveAttribute('aria-pressed', 'true');
    await bellDe(page).click();
    await expect(bellDe(page)).toHaveText('✓ Agendado');
    expect((await recordatorios(page, 'KAEL')).map((r) => r.id)).toEqual(['rd-res-KAEL-' + nueva]);
  });

  test('fecha estimada se rotula «estimada»; confirmada, «confirmada»', async ({ cmPage: page }) => {
    await abrir(page, { archivos: Object.assign(resultadosEn('KAEL', enDias(40), true), resultadosEn('NOVA', enDias(40), false)) });
    await elegir(page, 'KAEL');
    await expect(kx(page, 'res').locator('.rda-kx-s .rda-est')).toHaveText('fecha estimada');
    await elegir(page, 'NOVA');
    await expect(kx(page, 'res').locator('.rda-kx-s')).toContainText('fecha confirmada');
    await expect(kx(page, 'res').locator('.rda-kx-s .rda-est')).toHaveCount(0);
  });

  test('sin fecha anunciada (la fecha ya pasó o no existe): lo dice y no ofrece agendar', async ({ cmPage: page }) => {
    await abrir(page, { archivos: Object.assign(resultadosEn('KAEL', enDias(-3)), mercadoCon('NOVA', (m) => { delete m.proximos_resultados; })) });
    await elegir(page, 'KAEL');
    await expect(kx(page, 'res').locator('.rda-kx-s')).toHaveText('sin fecha anunciada');
    await expect(kx(page, 'res').locator('button')).toHaveCount(0);
    await elegir(page, 'NOVA');
    await expect(kx(page, 'res').locator('.rda-kx-s')).toHaveText('sin fecha anunciada');
    await expect(kx(page, 'res').locator('button')).toHaveCount(0);
  });

  test('sin estimado de analistas: BPA estimado muestra «Fuente pendiente» y el medidor queda apagado', async ({ cmPage: page }) => {
    await abrir(page, { archivos: mercadoCon('KAEL', (m) => { m.estimaciones.valor.trimestre_actual = null; }) });
    await elegir(page, 'KAEL');
    const est = kx(page, 'est');
    await expect(est.locator('.rda-kx-s')).toContainText('Fuente pendiente');
    await expect(est.locator('.rda-kx-v')).toHaveText('—');
    expect(await est.locator('svg path.rda-led:not(.rda-off)').count()).toBe(0);
    await expect(kx(page, 'bpa').locator('.rda-kx-v')).toHaveText(us(esperadoDC('KAEL').bpa.ult.v));   // lo contable sigue
  });

  test('BPA aproximado: si un trimestre trae eps_aproximado el rótulo del instrumento dice «aproximado» (ganancia ÷ acciones)', async ({ cmPage: page }) => {
    const h = D.historia('KAEL'); h.trimestres[h.trimestres.length - 2].eps_aproximado = true;
    await abrir(page, { archivos: { 'historia-KAEL.json': h } });
    await elegir(page, 'KAEL');
    await expect(kx(page, 'bpa').locator('.rda-kx-t .rda-aprox')).toHaveText('aproximado');
    await expect(kx(page, 'bpa').locator('.rda-kx-s')).toContainText('ganancia ÷ acciones');
    await expect(kx(page, 'bpa').locator('svg rect[fill="#F5A623"]').first()).toBeAttached();   // el trimestre aproximado va en ámbar
    await elegir(page, 'NOVA');                                                                  // otra empresa sin el flag: nada de «aproximado»
    await expect(kx(page, 'bpa').locator('.rda-kx-t')).not.toContainText('aproximado');
  });

  test('precio atrasado: la capitalización lo marca con la fecha del dato', async ({ cmPage: page }) => {
    const p = D.precio('KAEL'), cierres = p.cierres.slice(0, -2);
    await abrir(page, { archivos: { 'precio-KAEL.json': Object.assign({}, p, { cierres }) } });
    await elegir(page, 'KAEL');
    await expect(kx(page, 'cap').locator('.rda-kx-s .rda-late')).toHaveText('precio atrasado · cierre del 4 dic 2026');
    await elegir(page, 'NOVA');
    await expect(kx(page, 'cap').locator('.rda-kx-s .rda-late')).toHaveCount(0);
  });

  test('sin serie de precios: capitalización dice «Sin dato» y el resto de los instrumentos sigue', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'precio-KAEL.json': undefined } });
    await elegir(page, 'KAEL');
    await expect(kx(page, 'cap').locator('.rda-kx-v')).toHaveText('Sin dato');
    await expect(kx(page, 'bpa').locator('.rda-kx-v')).toHaveText(us(esperadoDC('KAEL').bpa.ult.v));
  });

  test('la pestaña elegida se guarda en localStorage («rda-tab»), no en S, y sobrevive a una recarga real', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Números' }).click();
    expect(await page.evaluate(() => localStorage.getItem('rda-tab'))).toBe('num');
    expect(await page.evaluate(() => JSON.stringify(S).includes('rda-tab'))).toBe(false);
    await recargar(page);
    await elegir(page, 'KAEL');
    await expect(pane(page).locator('.rda-it .rda-sw button.rda-on')).toHaveText('Números');
    await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Resumen' }).click();
    expect(await page.evaluate(() => localStorage.getItem('rda-tab'))).toBe('res');
  });

  test('un valor guardado inválido en «rda-tab» cae en Resumen (no rompe)', async ({ cmPage: page }) => {
    await page.evaluate(() => localStorage.setItem('rda-tab', 'cualquier-cosa'));
    await abrir(page);
    await elegir(page, 'KAEL');
    await expect(pane(page).locator('.rda-it .rda-sw button.rda-on')).toHaveText('Resumen');
  });

  test('390: los cuatro instrumentos van en una columna, sin desborde y con el botón de agendar al alcance', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, { archivos: resultadosEn('KAEL', enDias(30)) });
    await elegir(page, 'KAEL');
    const cajas = await pane(page).locator('#rda .rda-kxw .rda-kx').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), w: Math.round(r.width) }; }));
    expect(cajas).toHaveLength(4);
    expect(new Set(cajas.map((c) => c.x)).size).toBe(1);                                      // una sola columna
    const d = await desborde(page);
    expect(d.doc).toBeLessThanOrEqual(0); expect(d.cuerpo).toBeLessThanOrEqual(0); expect(d.fuera).toEqual([]);
    const b = await bellDe(page).boundingBox();
    expect(b.height).toBeGreaterThanOrEqual(28);
  });

  test('capturas de los datos clave (1280 y 390) para compararlas con la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, { archivos: resultadosEn('KAEL', enDias(47)) });
    await emp(page, 'KAEL').click();
    await expect(pane(page).locator('.rda-kxw .rda-kx')).toHaveCount(4);
    await foto(pane(page).locator('.rda-kxw'), 'v2-app-1280-media-animacion', 60);          // a mitad de animación: línea a medio trazar, LED entrando, aguja barriendo
    await foto(pane(page).locator('.rda-kxw'), 'v2-app-1280', 2200);
    await foto(page.locator('#ov-cartera'), 'v2-app-1280-completa', 100);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { document.querySelector('#ov-cartera .cm-ov-body').scrollTop = 0; });
    await foto(pane(page).locator('.rda-kxw'), 'v2-app-390', 1800);
    await foto(page.locator('#ov-cartera'), 'v2-app-390-completa', 100);
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A [data-dx] .kx');
      await m.screenshot({ path: path.join(SHOTS, 'v2-mq-1280-media-animacion.png'), clip: undefined });
      await m.locator('#A [data-dx]').screenshot({ path: path.join(SHOTS, 'v2-mq-1280-media-animacion-solo.png') });
      await m.waitForTimeout(2200);
      await m.locator('#A [data-dx]').screenshot({ path: path.join(SHOTS, 'v2-mq-1280.png') });
      await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(1500);
      await m.locator('#A [data-dx]').screenshot({ path: path.join(SHOTS, 'v2-mq-390.png') });
      await ctx.close();
    }
  });
});
