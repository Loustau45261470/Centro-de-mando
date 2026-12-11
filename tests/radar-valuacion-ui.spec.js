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

// ═════════ V4 · Valuación B: «Su historia» ═════════
// Esperados desde RadarValuacion en Node (stats por fecha, zona, series): la pantalla no recalcula nada.
const hist = (page) => pane(page).locator('[data-val] [data-panel="hist"]');
const periodo = (rk) => (rk === 'max' ? 'todo su historial' : rk === '1A' ? 'el último año' : 'los últimos ' + VAL.VENTANA_ROTULO[rk]);
const anios = (M, hoy) => nf((Date.parse(hoy) - Date.parse(M.s[0][0])) / (365.25 * 864e5));
async function abrirHist(page, T, o) {
  await abrir(page, o);
  await valuacion(page, T);
  const h = hist(page);
  await expect(h).toBeVisible();
  await expect(h.locator('[data-hch] svg')).toBeVisible();
  return h;
}
// puntos de la ventana donde la serie tiene hueco (algún cierre sin número entre dos puntos seguidos)
function huecos(precio, S) {
  const pos = new Map(precio.cierres.map((c, i) => [c[0], i]));
  let g = 0, dias = 0;
  for (let i = 1; i < S.puntos.length; i++) { const d = pos.get(S.puntos[i][0]) - pos.get(S.puntos[i - 1][0]); if (d > 1) { g++; dias += d - 1; } }
  return { g, dias };
}

test.describe('ficha v3 · Valuación B «Su historia» (V4)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('panel «Su historia»: titular, rango habitual y datos salen de RadarValuacion; el gráfico trae bandas, promedio, mín/máx, píldora y línea por zona', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    const h = await abrirHist(page, 'KAEL');
    const { series, hoy } = calc('KAEL'), M = series.pe, S = VAL.stats(M, '5A', hoy), z = VAL.zona(M, S, M.now);
    await expect(h.locator('.rda-pt')).toContainText('Su historia · el P/E en 5 años');
    const bajo = S.below >= 50, pc = nf(bajo ? S.below : 100 - S.below, 0);
    await expect(h.locator('.rda-hl')).toHaveText(`El P/E de hoy es ${bajo ? 'más bajo' : 'más alto'} que en el ${pc}% de los días de ${periodo('5A')}.`);
    await expect(h.locator('.rda-hl em')).toHaveClass(new RegExp('rda-' + z.clave));
    await expect(h.locator('.rda-nt').first()).toContainText(`Lo habitual está entre ${FM('pe', S.lo)} y ${FM('pe', S.hi)}`);
    const s3 = h.locator('.rda-s3 > div');
    await expect(s3).toHaveCount(3);
    await expect(s3.nth(0).locator(':scope > i')).toContainText('promedio ' + FM('pe', S.mean));
    await expect(s3.nth(1).locator('b')).toHaveText(`${FM('pe', S.min)} a ${FM('pe', S.max)}`);
    await expect(s3.nth(2).locator('b')).toHaveText(nf(S.n, 0));
    // gráfico: tres tramos de línea (uno por zona), bandas, promedio, mín y máx con punto que late, píldora de hoy
    const ch = h.locator('[data-hch]');
    await expect(ch).toHaveClass(/rda-scan/);
    await expect(ch.locator('path.rda-draw')).toHaveCount(3);
    await expect(ch.locator('rect[data-banda]')).toHaveCount(3);
    await expect(ch.locator('line[data-promedio]')).toHaveCount(1);
    await expect(ch.locator('text[data-promedio]')).toHaveText('promedio ' + FM('pe', S.mean));
    await expect(ch.locator('text[data-ext="max"]')).toContainText('Máximo ' + FM('pe', S.max));
    await expect(ch.locator('text[data-ext="min"]')).toContainText('Mínimo ' + FM('pe', S.min));
    await expect(ch.locator('circle.rda-buy')).toHaveCount(3);                                 // mín, máx y hoy laten
    await expect(ch.locator('[data-pildora] text')).toHaveText(FM('pe', M.now));
    const col = await ch.locator('path.rda-draw').evaluateAll((ps) => ps.map((p) => p.getAttribute('stroke')));
    expect(new Set(col).size).toBe(3);
    expect(col).toContain('#FF7A6E'); expect(col).toContain('#10E07C');                         // caro en rojo, barato en verde
    await expect(h.locator('.rda-lgd')).toContainText('Rango habitual');
    await expect(h.locator('.rda-src2')).toContainText('Fuente:');
    await expect(h.locator('[data-hexp]')).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('ventanas 1A/3A/5A/10A/Máx: al cambiar se recalcula todo; las que no alcanzan quedan apagadas con «Hay N años de datos»', async ({ cmPage: page }) => {
    const h = await abrirHist(page, 'KAEL');
    const { series, hoy } = calc('KAEL'), M = series.pe;
    const bs = h.locator('[data-hrk] .rda-sw button');
    await expect(bs).toHaveText(['1A', '3A', '5A', '10A', 'Máx']);
    await expect(h.locator('[data-hrk] .rda-sw button.rda-on')).toHaveText('5A');
    for (const [k, rk, rot] of [['1A', '1A', '1 año'], ['3A', '3A', '3 años'], ['Máx', 'max', 'todo el historial']]) {
      await h.locator('[data-hrk] .rda-sw button', { hasText: new RegExp('^' + k + '$') }).click();
      const S = VAL.stats(M, rk, hoy), bajo = S.below >= 50;
      await expect(h.locator('.rda-pt')).toContainText('el P/E en ' + rot);
      await expect(h.locator('.rda-hl')).toHaveText(`El P/E de hoy es ${bajo ? 'más bajo' : 'más alto'} que en el ${nf(bajo ? S.below : 100 - S.below, 0)}% de los días de ${periodo(rk)}.`);
      await expect(h.locator('.rda-s3 > div').nth(2).locator('b')).toHaveText(nf(S.n, 0));
      await expect(h.locator('[data-hch] text[data-ext="max"]')).toContainText('Máximo ' + FM('pe', S.max));
    }
    // empresa nueva en bolsa: 3A, 5A y 10A apagadas con los años que hay; arranca en «Máx»
    await pane(page).locator('#rda .rda-fr button[data-t="VTRA"]').click();
    await expect(h.locator('.rda-pt')).toContainText('Su historia');
    const V = calc('VTRA'), MV = V.series.pe, an = anios(MV, V.hoy);
    for (const k of ['3A', '5A', '10A']) {
      const b = h.locator('[data-hrk] .rda-sw button', { hasText: new RegExp('^' + k + '$') });
      await expect(b).toBeDisabled();
      await expect(b).toHaveAttribute('title', `Hay ${an} años de datos`);
    }
    await expect(h.locator('[data-hrk] .rda-sw button', { hasText: /^1A$/ })).toBeEnabled();
    await expect(h.locator('[data-hrk] .rda-sw button.rda-on')).toHaveText('Máx');
    await expect(h.locator('.rda-pt')).toContainText('todo el historial');
  });

  test('sigue al múltiplo elegido: en rendimientos los colores van al revés; en P/E adelantado cuenta trimestres', async ({ cmPage: page }) => {
    await abrirHist(page, 'KAEL');
    const p = pane(page).locator('[data-val] [data-panel="hoy"]'), h = hist(page);
    const { series, hoy } = calc('KAEL');
    await elegirMult(page, p, 'ey');
    const Y = series.ey, SY = VAL.stats(Y, '5A', hoy);
    await expect(h.locator('.rda-pt')).toContainText('el Rendimiento de las ganancias en 5 años');
    await expect(h.locator('.rda-nt').first()).toContainText(`Lo habitual está entre ${FM('ey', SY.lo)} y ${FM('ey', SY.hi)}`);
    await expect(h.locator('[data-hch] [data-pildora] text')).toHaveText(FM('ey', Y.now));
    const col = await h.locator('[data-hch] path.rda-draw').evaluateAll((ps) => ps.map((q) => q.getAttribute('stroke')));
    expect(col[0]).toBe('#10E07C');                                                           // arriba de lo habitual = barato (verde)
    await elegirMult(page, p, 'pef');
    const F = series.pef;
    expect(VAL.stats(F, '5A', hoy).vacio).toBeFalsy();
    await expect(h.locator('.rda-hl')).toContainText('de los trimestres');                   // el adelantado es trimestral: cuenta trimestres, no días
    await expect(h.locator('.rda-s3 > div').nth(2).locator(':scope > i')).toHaveText('trimestres con dato');
    await expect(h.locator('.rda-lgd')).toContainText('Cada punto es una foto trimestral');
    await elegirMult(page, p, 'peg');
    await expect(h.locator('[data-hch] svg')).toHaveCount(0);                                  // el PEG no tiene historia
    await expect(h.locator('.rda-nt', { hasText: 'la historia del PEG necesita consenso histórico' })).toBeVisible();
    await expect(h.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(1);
  });

  test('tooltip: al pasar el mouse muestra fecha, múltiplo, precio y zona del día; sin salirse del gráfico', async ({ cmPage: page }) => {
    const h = await abrirHist(page, 'KAEL');
    const { series, hoy } = calc('KAEL'), M = series.pe, S = VAL.stats(M, '5A', hoy);
    const hit = h.locator('[data-hch] .rda-hit'), tip = h.locator('[data-hch] .rda-tip');
    await expect(tip).toBeHidden();
    await hit.scrollIntoViewIfNeeded();
    const b = await hit.boundingBox();
    await page.mouse.move(b.x + b.width * .5, b.y + b.height * .5);
    await expect(tip).toBeVisible();
    const t = await tip.innerText();
    const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], ftxt = (f) => `${+f.slice(8, 10)} ${MESES[+f.slice(5, 7) - 1]} ${f.slice(0, 4)}`;
    const par = S.puntos.find((q) => t.includes(FM('pe', q[1])) && t.includes(ftxt(q[0])));
    expect(par, 'el tooltip muestra el múltiplo y el día de un punto real de la ventana').toBeTruthy();
    expect(t).toMatch(/Precio US\$/); expect(t).toMatch(/lo habitual|rango habitual/i);
    const tb = await tip.boundingBox(), sb = await h.locator('[data-hch] svg').boundingBox();
    expect(tb.x).toBeGreaterThanOrEqual(sb.x - 1); expect(tb.x + tb.width).toBeLessThanOrEqual(sb.x + sb.width + 1);
    await expect(h.locator('[data-hch] .rda-hov')).toBeVisible();
    await page.mouse.move(b.x + b.width * .02, b.y + b.height * .6);                                 // extremo izquierdo: el cartel sigue adentro
    const tb2 = await tip.boundingBox();
    expect(tb2.x).toBeGreaterThanOrEqual(sb.x - 1);
    await page.mouse.move(b.x + b.width * 2, b.y + b.height * 3);
    await expect(tip).toBeHidden();
  });

  test('390 px: se puede tocar el gráfico (el cartel queda hasta tocar afuera) y no hay desborde horizontal', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const h = await abrirHist(page, 'KAEL');
    const hit = h.locator('[data-hch] .rda-hit'), tip = h.locator('[data-hch] .rda-tip');
    const b = await hit.boundingBox();
    const toque = (tipo, fx) => hit.evaluate((el, [t, x, y]) => el.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, bubbles: true })), [tipo, b.x + b.width * fx, b.y + b.height / 2]);
    await toque('pointerdown', .97);                                                          // borde derecho: el cartel no se sale
    await toque('pointerleave', .97);
    await expect(tip).toBeVisible();
    const tb = await tip.boundingBox();
    expect(tb.x + tb.width).toBeLessThanOrEqual(391); expect(tb.x).toBeGreaterThanOrEqual(-1);
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await expect(tip).toBeHidden();
    await toque('pointerdown', .03);
    await expect(tip).toBeVisible();
    const t2 = await tip.boundingBox(); expect(t2.x).toBeGreaterThanOrEqual(-1);
    const o = await desborde(page);
    expect(o.doc).toBeLessThanOrEqual(0); expect(o.fuera).toEqual([]);
    const sb = await h.locator('[data-hch] svg').boundingBox();
    expect(sb.x + sb.width).toBeLessThanOrEqual(391);
    // las etiquetas de mín/máx quedan dentro del gráfico
    const dentro = await h.locator('[data-hch] svg text[data-ext]').evaluateAll((ts) => ts.map((t) => { const r = t.getBoundingClientRect(); return [r.left, r.right]; }));
    for (const [l, r] of dentro) { expect(l).toBeGreaterThanOrEqual(-1); expect(r).toBeLessThanOrEqual(391); }
  });

  test('días sin número (n/s) no se dibujan: la línea se corta, no se interpola, y el pie lo explica con palabras', async ({ cmPage: page }) => {
    const hh = D.historia('KAEL'); hh.trimestres[hh.trimestres.length - 10].eps_diluido = -2000;      // un trimestre con pérdida enorme: 4 trimestres de P/E sin sentido
    const h = await abrirHist(page, 'KAEL', { archivos: { 'historia-KAEL.json': hh } });
    const { series, hoy } = calc('KAEL', { historia: hh }), M = series.pe, S = VAL.stats(M, '5A', hoy), pr = D.precio('KAEL');
    const hu = huecos(pr, S);
    expect(M.ns).toBeGreaterThan(0); expect(hu.g).toBeGreaterThanOrEqual(1);
    const d = await h.locator('[data-hch] path.rda-draw').first().getAttribute('d');
    expect((d.match(/M/g) || []).length).toBe(hu.g + 1);                                        // un tramo por cada hueco
    const nota = h.locator('[data-ns]');
    await expect(nota).toContainText(`${nf(M.ns, 0)} días`);
    await expect(nota).toContainText(`${nf(hu.dias, 0)} caen en esta ventana`);
    await expect(nota).toContainText('no significativo');
    await expect(nota).toContainText('hueco');
    await expect(h.locator('[data-hch] rect[data-hueco]')).toHaveCount(hu.g);
    // sin huecos no hay nota
    await pane(page).locator('#rda .rda-fr button[data-t="NOVA"]').click();
    await expect(h.locator('.rda-pt')).toContainText('Su historia');
    await expect(h.locator('[data-ns]')).toHaveCount(calc('NOVA').series.pe.ns > 0 ? 1 : 0);
  });

  test('«Cómo se calcula» en palabras simples, Exportar SVG descarga el gráfico y el pie dice de dónde salen los datos', async ({ cmPage: page }) => {
    const h = await abrirHist(page, 'KAEL');
    const ac = h.locator('details.rda-ac');
    await expect(ac.locator('summary')).toContainText('Cómo se calcula');
    await ac.locator('summary').click();
    const txt = await ac.innerText();
    expect(txt).toMatch(/cierre de cada día/); expect(txt).toMatch(/promedio/); expect(txt).toMatch(/rango habitual/);
    expect(txt).not.toMatch(/TTM|n\/s\b(?!\))/);
    const [dl] = await Promise.all([page.waitForEvent('download'), h.locator('[data-hexp]').click()]);
    expect(dl.suggestedFilename()).toBe('historia-pe-KAEL.svg');
    const f = await dl.path(), svg = fs.readFileSync(f, 'utf8');
    expect(svg).toContain('<svg'); expect(svg).toContain('Máximo'); expect(svg).toContain('promedio');
    await expect(h.locator('.rda-src2')).toContainText('precio de cierre de cada día');
  });

  test('movimiento: el trazo se dibuja, una luz lo recorre y mín/máx laten; con movimiento reducido todo queda quieto y encendido', async ({ cmPage: page }) => {
    const h = await abrirHist(page, 'KAEL');
    const anim = (sel) => h.locator(sel).first().evaluate((e) => getComputedStyle(e).animationName);
    expect(await anim('[data-hch] path.rda-draw')).toBe('rda-draw');
    expect(await anim('[data-hch] path.rda-pulse-run')).toBe('rda-run');
    expect(await anim('[data-hch] circle.rda-buy')).toBe('rda-buy');
    expect(await h.locator('[data-hch]').evaluate((e) => getComputedStyle(e, '::before').animationName)).toBe('rda-scan');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pane(page).locator('#rda .rda-fr button[data-t="HALO"]').click();
    await expect(h.locator('[data-hch] svg')).toBeVisible();
    await expect(h.locator('[data-hch] path.rda-pulse-run')).toHaveCount(0);
    expect(await anim('[data-hch] path.rda-draw')).toBe('none');
    expect(await h.locator('[data-hch] path.rda-draw').first().evaluate((e) => getComputedStyle(e).strokeDashoffset)).toBe('0px');
    expect(await h.locator('[data-hch] circle.rda-buy').first().evaluate((e) => getComputedStyle(e).display)).toBe('none');
  });

  test('banco: el P/E tiene su historia; los múltiplos apagados no', async ({ cmPage: page }) => {
    const h = await abrirHist(page, 'SOLM');
    const { series, hoy } = calc('SOLM'), S = VAL.stats(series.pe, '5A', hoy);
    await expect(h.locator('[data-hch] text[data-ext="max"]')).toContainText('Máximo ' + FM('pe', S.max));
  });

  test('hoy sin número (ganancia de 12 meses negativa): el gráfico sigue sin píldora y el titular lo dice con palabras', async ({ cmPage: page }) => {
    const hh = D.historia('HALO'); hh.trimestres.slice(-4).forEach((q) => { q.eps_diluido = -Math.abs(q.eps_diluido) || -1; });
    const h = await abrirHist(page, 'HALO', { archivos: { 'historia-HALO.json': hh } });
    expect(calc('HALO', { historia: hh }).series.pe.now).toBeNull();
    await expect(h.locator('.rda-hl')).toContainText('Hoy el P/E no tiene número');
    await expect(h.locator('[data-hch] [data-pildora]')).toHaveCount(0);
    await expect(h.locator('[data-hch] path.rda-draw')).toHaveCount(3);
  });

  test('capturas de Su historia (1280 y 390) para compararlas con la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    await valuacion(page, 'KAEL');
    let h = hist(page);
    await h.scrollIntoViewIfNeeded();
    const lento = await page.addStyleTag({ content: '#rda .rda-draw{animation-duration:9s!important}#rda .rda-pulse-run{animation-delay:0s!important}' });   // trazo en cámara lenta solo para esta captura
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^3A$/ }).click();
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^5A$/ }).click();   // se vuelve a dibujar: la captura cae a mitad del trazo
    await foto(h, 'v4-app-1280-media-dibujo', 0);              // a mitad del dibujo: trazo a medias, luz recorriendo
    await lento.evaluate((e) => e.remove());
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^3A$/ }).click();
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^5A$/ }).click();
    await foto(h, 'v4-app-1280', 2800);
    const hit = h.locator('[data-hch] .rda-hit'); await hit.scrollIntoViewIfNeeded(); const b = await hit.boundingBox();
    await page.mouse.move(b.x + b.width * .62, b.y + b.height * .5);
    await foto(h, 'v4-app-1280-tooltip', 300);
    await page.mouse.move(0, 0);
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^1A$/ }).click();
    await foto(h, 'v4-app-1280-1a', 2800);
    await pane(page).locator('#rda .rda-fr button[data-t="VTRA"]').click();
    await foto(hist(page), 'v4-app-1280-cotiza-poco', 2800);
    await page.setViewportSize({ width: 390, height: 1700 });
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    h = hist(page);
    await h.scrollIntoViewIfNeeded();
    const lento2 = await page.addStyleTag({ content: '#rda .rda-draw{animation-duration:9s!important}#rda .rda-pulse-run{animation-delay:0s!important}' });
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^3A$/ }).click();
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^5A$/ }).click();
    await foto(h, 'v4-app-390-media-dibujo', 0);
    await lento2.evaluate((e) => e.remove());
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^3A$/ }).click();
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^5A$/ }).click();
    await foto(h, 'v4-app-390', 2800);
    await h.locator('[data-hch] .rda-hit').scrollIntoViewIfNeeded();
    const b2 = await h.locator('[data-hch] .rda-hit').boundingBox();
    await page.mouse.click(b2.x + b2.width * .7, b2.y + b2.height * .5);
    await foto(h, 'v4-app-390-tooltip', 300);
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A .fh');
      await m.locator('#A .it .sw button[data-k="val"]').click();
      const hm = m.locator('#A [data-hist]');
      await hm.waitFor();
      await m.waitForTimeout(500); await hm.screenshot({ path: path.join(SHOTS, 'v4-mq-1280-media-dibujo.png') });
      await m.waitForTimeout(2600); await hm.screenshot({ path: path.join(SHOTS, 'v4-mq-1280.png') });
      await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(1800);
      await m.locator('#A [data-hist]').screenshot({ path: path.join(SHOTS, 'v4-mq-390.png') });
      await ctx.close();
    }
  });
});
