// Radar v3 · V1: esqueleto de la ficha y cabecera (radar-ficha.js + radar.js `pintarFicha` + radar-a.css), con el Worker mockeado (page.route)
// y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, HALO, NOVA…: ninguna es de la cartera real).
// Todavía no están en index.html/sw.js (lo hace INT-1): acá se inyectan con addScriptTag/addStyleTag y recién después se abre la pestaña Radar.
// Con RADAR_SHOTS=<carpeta> guarda además las capturas de la app y de la maqueta (RADAR_MQ=<ruta del html de la maqueta>) para compararlas.
'use strict';
const path = require('path');
const fs = require('fs');
const { test, expect } = require('./support/fixtures');
const D = require('./fixtures/radar-a.js');
const VAL = require('../radar-valuacion.js');

const RAIZ = path.join(__dirname, '..');
const SHOTS = process.env.RADAR_SHOTS || '';
const MQ = process.env.RADAR_MQ || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const REGLA = { mult: 'pe', ventana: '5A', tramo: 'alto', desde: '2026-12-10' };   // «Optimista»: el valor justo queda por encima del precio de hoy (LEDs verdes)
const TENENCIAS = { generado: '2026-12-08T12:00:00Z', tenencias: [{ simbolo: 'KAEL', valorizado: 30000 }, { simbolo: 'NOVA', valorizado: 10000 }, { simbolo: 'ZZZZ', valorizado: 60000 }] };   // KAEL 30 %, NOVA 10 %
const SCRIPTS = ['radar-calc.js', 'radar-vista.js', 'radar-valuacion.js', 'radar-numeros.js', 'radar-estado.js', 'radar-hud.js', 'radar-ficha.js'];

// opciones: nuevos (carga la ficha v3, por defecto sí), regla (regla de KAEL), archivos (pisa archivos), falla (archivos que dan 500), demora (ms que tarda mercado-*.json)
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
      if (ctl.falla.has(m[1])) return json(500, { error: 'boom' });
      return ctl.archivos[m[1]] !== undefined ? json(200, ctl.archivos[m[1]]) : json(404, { error: 'not_found', message: 'Ese archivo no existe.' });
    }
    return json(404, { error: 'not_found_route' });
  });
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; S.accounts = [{ id: 'inv', name: 'Inversiones', type: 'invest', balance: 1000, currency: 'ARS', icon: '📈' }]; });
  if (o.nuevos !== false) {
    for (const f of SCRIPTS) await page.addScriptTag({ path: path.join(RAIZ, f) });
    await page.addStyleTag({ path: path.join(RAIZ, 'radar-a.css') });
    if (o.regla !== false) await page.evaluate((r) => RadarEstado.setRegla('KAEL', r), o.regla || REGLA);
  }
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

  test('sin radar-ficha.js la ficha anterior sigue igual (producción no se rompe antes de INT-1)', async ({ cmPage: page }) => {
    await abrir(page, { nuevos: false });
    await expect(pane(page).locator('.rd-emp')).toHaveCount(10);
    await expect(pane(page).locator('#rda')).toHaveCount(0);
    await pane(page).locator('.rd-emp[data-t="KAEL"]').click();
    await expect(pane(page).locator('.rd-fn')).toContainText('KAEL');
    await expect(pane(page).locator('.rd-sec').first()).toBeVisible();
  });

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

  test('cambiar de empresa y de pestaña funciona; la pestaña elegida se recuerda; Resumen conserva los indicadores con su fuente', async ({ cmPage: page }) => {
    await abrir(page);
    await elegir(page, 'KAEL');
    const c = pane(page);
    await expect(c.locator('[data-pane] .rd-sec').first()).toBeVisible();                 // Resumen = indicadores de siempre
    await c.locator('.rda-it .rda-sw button', { hasText: 'Valuación' }).click();
    await expect(c.locator('.rda-it .rda-sw button.rda-on')).toHaveText('Valuación');
    await expect(c.locator('[data-pane] .rd-sec')).toHaveCount(0);
    await expect(c.locator('[data-pane]')).toContainText('Próximamente');
    await elegir(page, 'NOVA');                                                           // la pestaña se recuerda al cambiar de empresa
    await expect(c.locator('.rda-it .rda-sw button.rda-on')).toHaveText('Valuación');
    await expect(c.locator('.rda-fh h2')).toHaveText('Nova Cloud');
    await c.locator('.rda-it .rda-sw button', { hasText: 'Resumen' }).click();
    const k = c.locator('[data-pane] .rd-kpi').first();
    await k.locator('.rd-k-v').click();
    await expect(k.locator('.rd-k-f')).toBeVisible();                                     // abrir la fuente sigue andando
    await expect(k.locator('[data-act="rep"]').first()).toBeVisible();                    // y el botón de reportar también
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
    // cargando: mercado tarda; mientras tanto se ve el placeholder HUD
    await abrir(page, { demora: 1500 });
    await emp(page, 'KAEL').click();
    await expect(pane(page).locator('#rda .rd-ficha .hud-load')).toBeVisible();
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
