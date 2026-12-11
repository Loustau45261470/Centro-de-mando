// Radar v3 · V3 · Valuación A: selector de múltiplo, «Hoy pagás» con su zona y promedios de 1, 3 y 5 años (radar-ficha.js + radar-a.css),
// con el Worker mockeado (page.route) y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, HALO, SOLM, VTRA…: ninguna es de la cartera real).
// Los números esperados salen de RadarValuacion en Node con los mismos datos (seriesMultiplos, stats, zona): la pantalla no recalcula nada.
// Todavía no están en index.html/sw.js (lo hace INT-1): acá se inyectan con addScriptTag/addStyleTag antes de abrir la pestaña Radar.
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
const SCRIPTS = ['radar-calc.js', 'radar-vista.js', 'radar-valuacion.js', 'radar-numeros.js', 'radar-estado.js', 'radar-hud.js', 'radar-ficha.js'];

async function abrir(page, o = {}) {
  const archivos = Object.assign({}, D.archivos(o.archivos));
  await page.route('**/cdn.jsdelivr.net/npm/simple-icons@*/icons/*.svg', (r) => r.fulfill({ status: 404, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'no' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
    const m = /^\/datos\/(.+\.json)$/.exec(u.pathname);
    if (m) return archivos[m[1]] !== undefined ? json(200, archivos[m[1]]) : json(404, { error: 'not_found', message: 'Ese archivo no existe.' });
    return json(404, { error: 'not_found_route' });
  });
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; S.accounts = [{ id: 'inv', name: 'Inversiones', type: 'invest', balance: 1000, currency: 'ARS', icon: '📈' }]; });
  for (const f of SCRIPTS) await page.addScriptTag({ path: path.join(RAIZ, f) });
  await page.addStyleTag({ path: path.join(RAIZ, 'radar-a.css') });
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
}
const pane = (page) => page.locator('#cov-pane-radar');
// Elige la empresa y abre la pestaña Valuación; devuelve el panel «Hoy pagás».
async function valuacion(page, T) {
  await pane(page).locator(`#rda .rda-fr button[data-t="${T}"]`).click();
  await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText(T);
  await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Valuación' }).click();
  const p = pane(page).locator('[data-val] [data-panel="hoy"]');
  await expect(p).toBeVisible();
  return p;
}
const elegirMult = async (page, p, k) => {
  await p.locator('[data-vdd] .rda-ddb').click();
  await p.locator(`[data-vdd] .rda-ddm button[data-k="${k}"]`).click();
};

// ── esperados (Node, mismo módulo puro y mismos datos) ──
const nf = (v, d = 1) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const isY = (k) => k === 'ey' || k === 'fy';
const FM = (k, v) => (isY(k) ? nf(v) + '%' : nf(v) + 'x');
const P = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v)) + '%';
function calc(T, over = {}) {
  const emp = D.config().empresas.find((e) => e.ticker === T), p = D.precio(T);
  const series = VAL.seriesMultiplos({ precio: p, historia: over.historia || D.historia(T), mercado: over.mercado || D.mercado(T), peSa: D.peSa(), emp, manual: D.manual() });
  return { series, hoy: p.cierres[p.cierres.length - 1][0], emp };
}
const desborde = (page) => page.evaluate(() => {
  const p = document.querySelector('#cov-pane-radar [data-val]'), w = document.documentElement.clientWidth;
  const fuera = [...p.querySelectorAll('*')].filter((e) => {
    if (e.closest('.rda-ddm') || e.classList.contains('rda-edge')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.right > w + 1 || r.left < -1);
  }).map((e) => (typeof e.className === 'string' && e.className) || e.tagName).slice(0, 6);
  return { doc: document.documentElement.scrollWidth - w, fuera };
});
async function foto(loc, nombre, espera = 450) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.page().waitForTimeout(espera);
  await loc.screenshot({ path: path.join(SHOTS, nombre + '.png') });
}

test.describe('ficha v3 · Valuación A (V3)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('P/E es la opción inicial: «Hoy pagás» con su zona y las 3 tarjetas de promedio salen de RadarValuacion; el P/E tiene fuente (sin PEND)', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page);
    const p = await valuacion(page, 'KAEL');
    const { series, hoy } = calc('KAEL'), M = series.pe, S5 = VAL.stats(M, '5A', hoy), z = VAL.zona(M, S5, M.now);
    expect(M.now).toBeGreaterThan(0); expect(z.texto).toBeTruthy();
    await expect(p.locator('[data-vdd] .rda-ddb')).toHaveText('Múltiplo · P/E');
    await expect(p.locator('.rda-hoy small')).toHaveText('Hoy pagás');
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('pe', M.now));                  // espera a que termine de contar
    await expect(p.locator('.rda-hoy .rda-tag[data-zona]')).toHaveText(z.texto);
    await expect(p.locator('.rda-hoy .rda-tag[data-zona]')).toHaveAttribute('data-zona', z.clave);
    await expect(p.locator('.rda-hoy')).toContainText('Por cada US$ 1 de ganancia de los últimos 12 meses, pagás US$ ' + nf(M.now));
    await expect(p.locator('.rda-hoy')).toContainText('Relación con lo habitual medida sobre 5 años.');
    // micro-visual de la zona: tres tramos, marcador HOY y PROM con sus valores
    await expect(p.locator('.rda-sem i')).toHaveCount(3);
    await expect(p.locator('.rda-sem q')).toHaveAttribute('data-v', FM('pe', M.now));
    await expect(p.locator('.rda-sem s')).toHaveAttribute('data-v', FM('pe', S5.mean));
    await expect(p.locator('.rda-seml')).toContainText('mín. ' + FM('pe', S5.min));
    await expect(p.locator('.rda-seml')).toContainText('máx. ' + FM('pe', S5.max));
    // tarjetas: promedio, diferencia de hoy, frase del percentil, mini gráfico con banda
    await expect(p.locator('.rda-av')).toHaveCount(3);
    for (const [rk, rot] of [['1A', '1 año'], ['3A', '3 años'], ['5A', '5 años']]) {
      const S = VAL.stats(M, rk, hoy), d = (M.now / S.mean - 1) * 100, dx = M.now - S.mean, c = p.locator(`.rda-av[data-av="${rk}"]`);
      expect(S.vacio).toBeFalsy();
      await expect(c.locator('small')).toContainText('Promedio ' + rot);
      await expect(c.locator('.rda-v')).toHaveText(FM('pe', S.mean));
      await expect(c.locator('.rda-d')).toContainText(P(d));
      await expect(c.locator('.rda-d')).toContainText(`${dx >= 0 ? '+' : '−'}${nf(Math.abs(dx))}x hoy vs promedio`);
      const bajo = S.below >= 50;
      await expect(c.locator('.rda-p')).toContainText(`más ${bajo ? 'bajo' : 'alto'} que el ${nf(bajo ? S.below : 100 - S.below, 0)}% de los días`);
      await expect(c.locator('.rda-avs path.rda-draw')).toHaveCount(1);
      await expect(c.locator('.rda-avs rect')).toHaveCount(1);                                // banda habitual
      await expect(c.locator('.rda-avs .rda-tipd')).toHaveCount(1);                           // punto de hoy
    }
    await expect(p.locator('.rda-av small', { hasText: '*' })).toHaveCount(0);               // KAEL cotiza hace más de 5 años
    await expect(p.locator('[data-nota-corta]')).toHaveCount(0);
    // el P/E de 12 meses tiene fuente: nada de FUENTE PENDIENTE
    await expect(p.locator('.rda-src2')).toContainText('Fuente: precio de cierre de cada día + resultados de cada trimestre');
    await expect(p.locator('.rda-src2')).not.toContainText('FUENTE PENDIENTE');
    await expect(p.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('selector agrupado: 4 grupos con descripción, ✓ en la opción elegida; al cambiar de múltiplo todo se recalcula (rendimiento = «Hoy rinde» en %)', async ({ cmPage: page }) => {
    await abrir(page);
    const p = await valuacion(page, 'KAEL');
    const { series, hoy } = calc('KAEL');
    await p.locator('[data-vdd] .rda-ddb').click();
    const menu = p.locator('[data-vdd] .rda-ddm');
    await expect(menu).toBeVisible();
    await expect(menu.locator('h6')).toHaveText(['Resultados', 'Flujo de caja', 'Múltiplos de mercado', '% sobre valor de mercado']);
    await expect(menu.locator('button')).toHaveCount(11);
    await expect(menu.locator('button[data-k="pe"] small')).toHaveText('Precio / ganancia de los últimos 12 meses');
    await expect(menu.locator('button[data-k="ev"] small')).toHaveText('Valor de empresa / EBITDA');
    await expect(menu.locator('button[data-k="pe"]')).toHaveClass(/rda-on/);
    expect(await menu.locator('button[data-k="pe"]').evaluate((b) => getComputedStyle(b, '::after').content)).toBe('"✓"');
    expect(await menu.locator('button[data-k="pf"]').evaluate((b) => getComputedStyle(b, '::after').content)).not.toBe('"✓"');
    await menu.locator('button[data-k="ey"]').click();
    const M = series.ey, S5 = VAL.stats(M, '5A', hoy), z = VAL.zona(M, S5, M.now);
    expect(M.inv).toBe(true);
    await expect(p.locator('[data-vdd] .rda-ddb')).toHaveText('Múltiplo · Rendimiento de las ganancias');
    await expect(p.locator('.rda-hoy small')).toHaveText('Hoy rinde');
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('ey', M.now));
    await expect(p.locator('.rda-hoy .rda-tag[data-zona]')).toHaveText(z.texto);
    await expect(p.locator('.rda-hoy')).toContainText('Por cada US$ 100 que pagás por la acción, la empresa ganó US$ ' + nf(M.now) + ' en 12 meses.');
    await expect(p.locator('.rda-sem')).toHaveClass(/rda-inv/);                                // en rendimientos los colores van al revés
    const S1 = VAL.stats(M, '1A', hoy), d1 = (M.now / S1.mean - 1) * 100;
    await expect(p.locator('.rda-av[data-av="1A"] .rda-v')).toHaveText(FM('ey', S1.mean));
    await expect(p.locator('.rda-av[data-av="1A"] .rda-d')).toContainText(`${P(d1)}`);
    await expect(p.locator('.rda-av[data-av="1A"] .rda-d')).toContainText(' pts hoy vs promedio');
    // P/FCF
    await elegirMult(page, p, 'pf');
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('pf', series.pf.now));
    await expect(p.locator('.rda-hoy')).toContainText('Por cada US$ 1 de caja libre de un año, pagás US$ ' + nf(series.pf.now));
    await expect(p.locator('[data-vdd] .rda-ddb')).toHaveText('Múltiplo · P/FCF');
  });

  test('banco: EV/EBITDA, EV/Ventas, P/FCF, rendimiento de la caja libre, P/OCF y P/EBIT quedan apagados con su motivo; P/E sigue andando', async ({ cmPage: page }) => {
    await abrir(page);
    const p = await valuacion(page, 'SOLM');
    const { series } = calc('SOLM');
    await expect(p.locator('[data-vdd] .rda-ddb')).toHaveText('Múltiplo · P/E');
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('pe', series.pe.now));
    await p.locator('[data-vdd] .rda-ddb').click();
    expect(VAL.APAGADOS_BANCO.slice().sort()).toEqual(['ev', 'evs', 'fy', 'pebit', 'pf', 'pocf']);
    for (const k of VAL.APAGADOS_BANCO) {
      const b = p.locator(`[data-vdd] .rda-ddm button[data-k="${k}"]`);
      await expect(b).toBeDisabled();
      await expect(b).toHaveAttribute('title', 'No aplica a bancos: su deuda es la materia prima del negocio');
      await expect(b.locator('small')).toHaveText('No aplica a bancos: su deuda es la materia prima del negocio');
    }
    for (const k of ['pe', 'pef', 'ps', 'ey']) await expect(p.locator(`[data-vdd] .rda-ddm button[data-k="${k}"]`)).toBeEnabled();
    // un clic en una opción apagada no cambia nada
    await p.locator('[data-vdd] .rda-ddm button[data-k="ev"]').click({ force: true });
    await expect(p.locator('[data-vdd] .rda-ddb')).toHaveText('Múltiplo · P/E');
  });

  test('empresa que cotiza hace poco: 3 y 5 años llevan «*» y la nota dice desde cuándo cotiza; el P/E de 1 año no', async ({ cmPage: page }) => {
    await abrir(page);
    const p = await valuacion(page, 'VTRA');
    const { series, hoy } = calc('VTRA'), M = series.pe;
    const st = { '1A': VAL.stats(M, '1A', hoy), '3A': VAL.stats(M, '3A', hoy), '5A': VAL.stats(M, '5A', hoy) };
    expect([st['1A'].short, st['3A'].short, st['5A'].short]).toEqual([false, true, true]);
    await expect(p.locator('.rda-av[data-av="1A"] small')).toHaveText('Promedio 1 año');
    await expect(p.locator('.rda-av[data-av="3A"] small')).toHaveText('Promedio 3 años *');
    await expect(p.locator('.rda-av[data-av="5A"] small')).toHaveText('Promedio 5 años *');
    await expect(p.locator('.rda-av[data-av="3A"] .rda-v')).toHaveText(FM('pe', st['3A'].mean));
    const nota = p.locator('[data-nota-corta]');
    await expect(nota).toContainText('* Vetra cotiza desde 12 sep 2024');
    await expect(nota).toContainText('el promedio usa todo lo que hay');
    await expect(nota).toContainText('se indica con asterisco');
    await expect(p.locator('.rda-hoy')).toContainText('Relación con lo habitual medida sobre 5 años (desde que cotiza).');
  });

  test('PEND solo donde corresponde: P/E adelantado diario y PEG histórico; los múltiplos con fuente no lo llevan', async ({ cmPage: page }) => {
    await abrir(page);
    const p = await valuacion(page, 'KAEL');
    const { series, hoy } = calc('KAEL');
    // P/E adelantado: hay serie de la fuente semanal (trimestral) → número y banda; lo pendiente es la historia DIARIA
    await elegirMult(page, p, 'pef');
    const F = series.pef; expect(F.now).toBeGreaterThan(0);
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('pef', F.now));
    await expect(p.locator('.rda-src2 .rda-tag')).toHaveText('FUENTE PENDIENTE');
    await expect(p.locator('.rda-src2')).toContainText('historia diaria del P/E adelantado');
    const S3 = VAL.stats(F, '3A', hoy);
    if (!S3.vacio) await expect(p.locator('.rda-av[data-av="3A"] .rda-v')).toHaveText(FM('pef', S3.mean));
    else await expect(p.locator('.rda-av[data-av="3A"] .rda-p')).toContainText(S3.motivo);
    // PEG: hoy tiene número; el promedio histórico es PEND en las 3 tarjetas
    await elegirMult(page, p, 'peg');
    const G = series.peg; expect(G.now).toBeGreaterThan(0);
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('peg', G.now));
    await expect(p.locator('.rda-hoy')).toContainText('veces el P/E adelantado por cada punto de crecimiento esperado');
    await expect(p.locator('.rda-av[data-vacio]')).toHaveCount(3);
    await expect(p.locator('.rda-av .rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(3);
    await expect(p.locator('.rda-av[data-av="5A"]')).toContainText('la historia del PEG necesita consenso histórico');
    await expect(p.locator('.rda-src2')).toContainText('historia del PEG');
    await expect(p.locator('.rda-hoy .rda-tag[data-zona="sin"]')).toBeVisible();              // sin banda no hay zona inventada
    // vuelve a un múltiplo con fuente: sin PEND
    await elegirMult(page, p, 'ps');
    await expect(p.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(0);
  });

  test('si hoy el múltiplo no tiene número (ganancia de 12 meses negativa) se dice con palabras, no se muestra un número viejo', async ({ cmPage: page }) => {
    const h = D.historia('HALO'); h.trimestres.slice(-4).forEach((q) => { q.eps_diluido = -Math.abs(q.eps_diluido) || -1; });
    await abrir(page, { archivos: { 'historia-HALO.json': h } });
    const p = await valuacion(page, 'HALO');
    const { series } = calc('HALO', { historia: h });
    expect(series.pe.now).toBeNull(); expect(series.pe.nowMotivo).toBe('n/s');
    await expect(p.locator('[data-hoy="sin"]')).toBeVisible();
    await expect(p.locator('.rda-hoy > b')).toHaveText('No significativo');
    await expect(p.locator('.rda-hoy')).toContainText('No significativo hoy: no hay ganancia de los últimos 12 meses positiva para dividir.');
    await expect(p.locator('.rda-hoy')).not.toContainText(/\dx/);
    await expect(p.locator('.rda-sem')).toHaveCount(0);
    await expect(p.locator('.rda-av[data-av="5A"] .rda-d')).toContainText('hoy sin número para comparar');
    await expect(p.locator('.rda-av[data-av="5A"] .rda-avs')).toHaveCount(0);                  // sin punto de hoy no hay gráfico engañoso
  });

  test('cifras en otra moneda: los múltiplos diarios quedan apagados («no se puede comparar») y el selector cae en uno que sí se puede', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'mercado-KAEL.json': D.mercado('KAEL', { monedaFinanciera: 'BRL' }) } });
    const p = await valuacion(page, 'KAEL');
    const { series } = calc('KAEL', { mercado: D.mercado('KAEL', { monedaFinanciera: 'BRL' }) });
    expect(series.pe.na).toMatch(/^no comparable/);
    await expect(p.locator('[data-vdd] .rda-ddb')).toHaveText('Múltiplo · P/E adelantado');
    await p.locator('[data-vdd] .rda-ddb').click();
    const pe = p.locator('[data-vdd] .rda-ddm button[data-k="pe"]');
    await expect(pe).toBeDisabled();
    await expect(pe).toHaveAttribute('title', 'No se puede comparar: las ganancias están en BRL y el precio en USD');
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('pef', series.pef.now));
  });

  test('movimiento: el trazo se dibuja y una luz lo recorre; con movimiento reducido todo queda quieto y encendido', async ({ cmPage: page }) => {
    await abrir(page);
    const p = await valuacion(page, 'KAEL');
    const anim = (sel) => p.locator(sel).first().evaluate((e) => getComputedStyle(e).animationName);
    expect(await anim('.rda-av[data-av="5A"] path.rda-draw')).toBe('rda-draw');
    expect(await anim('.rda-av[data-av="5A"] path.rda-pulse-run')).toBe('rda-run');
    expect(await anim('.rda-sem q')).toBe('rda-seek');
    expect(await p.locator('.rda-av').first().evaluate((e) => getComputedStyle(e, '::after').animationName)).toBe('rda-sweepY');
    // reducido
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pane(page).locator('#rda .rda-fr button[data-t="HALO"]').click();
    await expect(pane(page).locator('#rda .rda-id h2')).toHaveText('Halo Card');
    await expect(p).toBeVisible();
    const { series } = calc('HALO');
    await expect(p.locator('.rda-hoy > b')).toHaveText(FM('pe', series.pe.now));
    await expect(p.locator('.rda-pulse-run')).toHaveCount(0);
    expect(await anim('.rda-av[data-av="5A"] path.rda-draw')).toBe('none');
    expect(await p.locator('.rda-av[data-av="5A"] path.rda-draw').first().evaluate((e) => getComputedStyle(e).strokeDashoffset)).toBe('0px');
    expect(await anim('.rda-sem q')).toBe('none');
    expect(await p.locator('.rda-av').first().evaluate((e) => getComputedStyle(e, '::after').display)).toBe('none');
    expect(await p.locator('.rda-sem i').first().evaluate((e) => getComputedStyle(e, "::after").display)).toBe("none");
  });

  test('sin precio no se inventa nada; a 390 px no hay desborde horizontal', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'precio-ORBX.json': undefined } });
    await page.setViewportSize({ width: 390, height: 844 });
    const p = await valuacion(page, 'KAEL');
    await expect(p.locator('.rda-av')).toHaveCount(3);
    await expect(p.locator('.rda-sem')).toHaveCount(1);
    const o = await desborde(page);
    expect(o.doc).toBeLessThanOrEqual(0); expect(o.fuera).toEqual([]);
    await p.locator('[data-vdd] .rda-ddb').click();
    await expect(p.locator('[data-vdd] .rda-ddm')).toBeVisible();
    const m = await p.locator('[data-vdd] .rda-ddm').boundingBox();
    expect(m.x).toBeGreaterThanOrEqual(-1); expect(m.x + m.width).toBeLessThanOrEqual(391);
    await page.keyboard.press('Escape');
    // empresa sin archivo de precios: avisa con palabras
    await page.evaluate(() => document.body.click());
    await pane(page).locator('#rda .rda-fr button[data-t="ORBX"]').dispatchEvent('click');
    await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText('ORBX');
    await expect(pane(page).locator('[data-val]')).toContainText('Todavía no llegó la serie de precios de Orbex');
  });

  test('capturas de Valuación A (1280 y 390) para compararlas con la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    let p = await valuacion(page, 'KAEL');
    await foto(p, 'v3-app-1280-media-animacion', 70);          // a mitad de animación: trazos a medio dibujar, marcador viajando, números contando
    await foto(p, 'v3-app-1280', 2600);
    await p.locator('[data-vdd] .rda-ddb').click();
    await foto(pane(page).locator('[data-val]'), 'v3-app-1280-menu', 400);
    await page.evaluate(() => document.body.click());
    await elegirMult(page, p, 'ey');
    await foto(p, 'v3-app-1280-rendimiento', 2600);
    p = await valuacion(page, 'SOLM');
    await p.locator('[data-vdd] .rda-ddb').click();
    await foto(pane(page).locator('[data-val]'), 'v3-app-1280-banco-menu', 400);
    await page.evaluate(() => document.body.click());
    p = await valuacion(page, 'VTRA');
    await foto(p, 'v3-app-1280-cotiza-poco', 2600);
    await page.setViewportSize({ width: 390, height: 1700 });
    p = await valuacion(page, 'KAEL');
    await foto(pane(page).locator('[data-val]'), 'v3-app-390-media-animacion', 70);
    await foto(pane(page).locator('[data-val]'), 'v3-app-390', 2600);
    await page.evaluate(() => document.querySelector('#ov-cartera .cm-ov-body').scrollTo(0, 0));
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A .fh');
      await m.locator('#A .it .sw button[data-k="val"]').click();
      const pm = m.locator('#A [data-val] > .pn').first();
      await pm.waitFor();
      await m.waitForTimeout(380); await pm.screenshot({ path: path.join(SHOTS, 'v3-mq-1280-media-animacion.png') });
      await m.waitForTimeout(2300); await pm.screenshot({ path: path.join(SHOTS, 'v3-mq-1280.png') });
      await pm.locator('[data-vdd] .ddb').click(); await m.waitForTimeout(300);
      await m.locator('#A [data-val]').screenshot({ path: path.join(SHOTS, 'v3-mq-1280-menu.png') });
      await m.setViewportSize({ width: 390, height: 844 }); await m.keyboard.press('Escape'); await m.mouse.click(5, 5); await m.waitForTimeout(1800);
      await m.locator('#A [data-val] > .pn').first().screenshot({ path: path.join(SHOTS, 'v3-mq-390.png') });
      await ctx.close();
    }
  });
});
