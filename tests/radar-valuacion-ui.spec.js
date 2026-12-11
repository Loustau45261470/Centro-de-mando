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
  // centrada, para que la barra fija (aparece al bajar) no tape las pestañas
  await pane(page).locator('.rda-it .rda-sw').evaluate(e => e.scrollIntoView({ block: 'center' }));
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

// ═════════ V5 · Valuación C: contra su sector, contra su competencia directa y rendimiento para el accionista ═════════
// Esperados desde RadarValuacion y RadarNumeros en Node (contraSector, contraRivales, rendimiento) con los mismos datos: la pantalla no recalcula nada.
const NUM = require('../radar-numeros.js');
const RIVALES_FUENTE = 'Yahoo Finance';
const sec = (page) => pane(page).locator('[data-val] [data-panel="sec"]');
const riv = (page) => pane(page).locator('[data-val] [data-panel="riv"]');
const yld = (page) => pane(page).locator('[data-val] [data-panel="yld"]');
function v5(T, k) {
  const { series, hoy, emp } = calc(T), man = D.manual();
  const e2 = Object.assign({}, emp, man.empresas[T], { mercado: D.mercado(T) });
  const ult = (id) => { const s = NUM.serie(D.historia(T), id, 'ttm', { emp: e2, kpis: D.kpis(T) }); const v = s.vals && s.vals[0]; return v && v.length && typeof v[v.length - 1] === 'number' ? v[v.length - 1] : null; };
  return {
    series, hoy, e2, sec: VAL.contraSector(D.sectorMercado(), e2, series[k], hoy), riv: VAL.contraRivales(D.paresMercado(), e2, series[k]),
    rend: VAL.rendimiento({ ey: series.ey, fy: series.fy, tasa10a: D.tasa10a(), emp: e2, numeros: { crec: ult('crec'), mfcf: ult('mfcf'), mn: ult('mn') } }),
  };
}
const fechaCorta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return +m[3] + ' ' + ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][+m[2] - 1]; };
async function abrirV5(page, T, o) { await abrir(page, o); return valuacion(page, T); }

test.describe('ficha v3 · Valuación C «sector, competencia y rendimiento» (V5)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('contra su sector (P/E): regla con cuartiles, mediana, su promedio 5A y hoy; los 3 datos salen de contraSector; los rivales entran como puntos', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrirV5(page, 'KAEL');
    const { sec: r } = v5('KAEL', 'pe');
    expect(r.pendiente).toBeFalsy(); expect(r.n).toBeGreaterThanOrEqual(5);
    const s = sec(page);
    await expect(s).toBeVisible();
    await expect(s.locator('.rda-pt')).toContainText('Contra su sector');
    await expect(s.locator('.rda-pt em')).toHaveText(r.nombre);
    if (Math.abs(r.vsMed) < 1) await expect(s.locator('.rda-hl')).toContainText('casi igual que la mediana del sector');
    else await expect(s.locator('.rda-hl')).toContainText(`${nf(Math.abs(r.vsMed), 0)}% ${r.vsMed > 0 ? 'más caro' : 'más barato'} que la mediana del sector`);
    await expect(s.locator('.rda-hl')).toContainText(`(${FM('pe', r.med)})`);
    await expect(s.locator('.rda-ruler')).toHaveCount(1);
    await expect(s.locator('.rda-ruler .rda-iq')).toHaveCount(1);                          // cuartil 1 a 3 iluminado
    await expect(s.locator('.rda-ruler .rda-mk')).toHaveCount(3);                          // mediana, su promedio 5A y hoy
    await expect(s.locator('.rda-ruler .rda-mk.rda-me span')).toHaveText('HOY ' + FM('pe', r.now));
    await expect(s.locator('.rda-ruler .rda-mk.rda-lo').first().locator('span')).toHaveText('MEDIANA ' + FM('pe', r.med));
    await expect(s.locator('.rda-ruler .rda-mk.rda-lo').nth(1).locator('span')).toHaveText('SU PROM. 5A ' + FM('pe', r.prom5));
    await expect(s.locator('.rda-ruler .rda-rd')).toHaveCount(3);                          // HALO, AXPO, PYRA
    // 3 datos
    await expect(s.locator('.rda-s3 > div')).toHaveCount(3);
    await expect(s.locator('.rda-s3 > div').nth(0).locator('b')).toHaveText(P(r.vsMed));
    await expect(s.locator('.rda-s3 > div').nth(1).locator('b')).toHaveText(P(r.vsProm5));
    await expect(s.locator('.rda-s3 > div').nth(2).locator('b')).toHaveText(`${r.puesto} de ${r.de}`);
    await expect(s.locator('.rda-s3 > div').nth(0).locator(':scope > i')).toHaveText('mediana ' + FM('pe', r.med));
    await expect(s.locator('.rda-s3 > div .rda-mm')).toHaveCount(3);                       // micro-visual en cada dato
    // fuente: de dónde sale cada lado de la comparación
    await expect(s.locator('.rda-src2')).toContainText(RIVALES_FUENTE);
    await expect(s.locator('.rda-src2')).toContainText('cálculo diario');
    await expect(s.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('sector sin aprobar o sin lista → FUENTE PENDIENTE con «Falta la lista de comparables del sector» (y sin regla ni números inventados)', async ({ cmPage: page }) => {
    await abrirV5(page, 'ORBX');                                                           // sector «mkt»: aprobado null
    expect(D.manual().sectores.mkt.aprobado).toBeNull();
    let s = sec(page);
    await expect(s.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(1);
    await expect(s).toContainText('Falta la lista de comparables del sector');
    await expect(s.locator('.rda-ruler:not(.rda-ghost)')).toHaveCount(0);
    await expect(s.locator('.rda-s3')).toHaveCount(0);
    await pane(page).locator('#rda .rda-fr button[data-t="NOVA"]').click();                // NOVA no tiene sector asignado
    await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText('NOVA');
    s = sec(page);
    await expect(s).toContainText('Falta la lista de comparables del sector');
    await expect(s).toContainText('todavía no tiene un sector asignado');
    await expect(s.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(1);
    // y los otros dos paneles siguen andando
    await expect(yld(page)).toBeVisible(); await expect(riv(page)).toBeVisible();
  });

  test('mediana con menos de 5 miembros con dato: no se muestra, dice cuántos hay (P/EBIT de KAEL)', async ({ cmPage: page }) => {
    const p = await abrirV5(page, 'KAEL');
    await elegirMult(page, p, 'pebit');
    const m = D.sectorMercado().sectores.pagos.mult.pebit;
    expect(m.med).toBeNull(); expect(m.n).toBeLessThan(5);
    const s = sec(page);
    await expect(s).toContainText(`hay ${m.n} con dato; hacen falta 5`);
    await expect(s.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(1);
    await expect(s.locator('.rda-ruler:not(.rda-ghost)')).toHaveCount(0);
    await expect(s.locator('.rda-s3')).toHaveCount(0);
    await expect(s).not.toContainText('MEDIANA');
  });

  test('miembros caídos (stale_since) y excluidos se dicen con su fecha; el P/E adelantado compara Yahoo contra Yahoo y lo rotula', async ({ cmPage: page }) => {
    const p = await abrirV5(page, 'SOLM');                                                 // sector «banco»: FJZA con stale_since
    const stale = D.sectorMercado().sectores.banco.miembros.FJZA.stale_since;
    expect(stale).toBeTruthy();
    const s = sec(page);
    await expect(s.locator('[data-stale]')).toContainText('FJZA');
    await expect(s.locator('[data-stale]')).toContainText('al ' + fechaCorta(stale));
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText('KAEL');
    await elegirMult(page, p, 'pef');
    const r = v5('KAEL', 'pef').sec;
    expect(r.fuente.vsMed).toBe('yahoo');
    await expect(sec(page).locator('.rda-ruler .rda-mk.rda-me span')).toHaveText('HOY ' + FM('pef', r.now));
    await expect(sec(page).locator('.rda-src2')).toContainText('Stock Analysis');          // su promedio de 5 años de esa misma fuente
    await expect(sec(page).locator('.rda-src2')).toContainText('Yahoo Finance');
  });

  test('competencia directa: barras ordenadas del más barato al más caro, mediana del sector, tabla de P/E, P/E adel., crecimiento y PEG; sigue al múltiplo', async ({ cmPage: page }) => {
    const p = await abrirV5(page, 'KAEL');
    const { riv: filas, series } = v5('KAEL', 'pe');
    const r = riv(page);
    await expect(r).toBeVisible();
    await expect(r.locator('.rda-pt')).toContainText('Contra su competencia directa');
    await expect(r.locator('.rda-pt .rda-tag')).toHaveText('sigue al múltiplo elegido');
    await expect(r.locator('.rda-rvl > div')).toHaveCount(filas.length);                   // KAEL + HALO, AXPO, PYRA
    for (let i = 0; i < filas.length; i++) {
      const fila = r.locator('.rda-rvl > div').nth(i);
      await expect(fila.locator('span').first()).toHaveText(filas[i].t);
      await expect(fila.locator('b')).toHaveText(filas[i].v == null ? /no aplica|n\/s|sin dato/ : FM('pe', filas[i].v));
      if (filas[i].v != null) await expect(fila.locator('i u')).toHaveCount(1);
    }
    await expect(r.locator('.rda-rvl .rda-me')).toHaveCount(2);                            // ticker y valor de la empresa de la ficha
    await expect(r.locator('.rda-rvl i s').first()).toBeVisible();                         // marca punteada de la mediana del sector
    const primera = filas[0];
    await expect(r.locator('.rda-hl')).toContainText(primera.yo ? 'es la más barata' : primera.nombre);
    // tabla
    const pe = v5('KAEL', 'pef').riv, peg = v5('KAEL', 'peg').riv;
    await expect(r.locator('.rda-mt3 thead th')).toHaveText(['Empresa', 'P/E', 'P/E adel.', 'Crec. ganancias', 'PEG']);
    await expect(r.locator('.rda-mt3 tbody tr')).toHaveCount(filas.length);
    const yo = r.locator('.rda-mt3 tbody tr.rda-me');
    await expect(yo).toHaveCount(1);
    await expect(yo.locator('td').nth(0)).toHaveText('KAEL');
    await expect(yo.locator('td').nth(1)).toContainText(FM('pe', series.pe.now));
    await expect(yo.locator('td').nth(2)).toContainText(FM('pef', pe.find((x) => x.yo).v));   // el de Yahoo, no el de Stock Analysis
    await expect(yo.locator('td').nth(4)).toContainText(nf(peg.find((x) => x.yo).v, 2));
    const halo = r.locator('.rda-mt3 tbody tr', { hasText: 'HALO' });
    await expect(halo.locator('td').nth(2)).toContainText(FM('pef', pe.find((x) => x.t === 'HALO').v));
    await expect(halo.locator('td').nth(3)).toContainText(nf(D.paresMercado().empresas.HALO.crecimiento_eps_2a.valor * 100, 1) + '%');
    await expect(r.locator('.rda-src2')).toContainText('Yahoo Finance');
    // sigue al múltiplo elegido
    await elegirMult(page, p, 'ps');
    const ps = v5('KAEL', 'ps').riv;
    await expect(riv(page).locator('.rda-pt em')).toHaveText(V_NOMBRE('ps'));
    await expect(riv(page).locator('.rda-rvl > div').first().locator('span').first()).toHaveText(ps[0].t);
    await expect(riv(page).locator('.rda-rvl > div').first().locator('b')).toHaveText(FM('ps', ps[0].v));
  });
  const V_NOMBRE = (k) => VAL.NOMBRE[k];

  test('un rival que es banco no tiene EV/EBITDA: «no aplica» en palabras simples y sin ningún número; competidor caído lleva su fecha', async ({ cmPage: page }) => {
    const p = await abrirV5(page, 'TRYX');                                                 // sus rivales: SHPX, SOLM (banco), ORBX
    await p.locator('[data-vdd] .rda-ddb').evaluate((e) => e.scrollIntoView({ block: 'center' }));   // centrado: la barra fija (aparece al bajar) no se mueve mientras se hace clic
    await elegirMult(page, p, 'ev');
    const f = v5('TRYX', 'ev').riv, solm = f.find((x) => x.t === 'SOLM');
    expect(solm.v).toBeNull(); expect(solm.motivo).toBe('no aplica (banco)');
    const r = riv(page), fila = r.locator('.rda-rvl > div', { hasText: 'SOLM' });
    await expect(fila.locator('b')).toHaveText('no aplica');
    await expect(fila.locator('i u')).toHaveCount(0);
    await expect(r.locator('[data-nota-sin]')).toContainText('SOLM: no aplica a bancos');
    expect(await fila.innerText()).not.toMatch(/\d+[,.]\d+\s*x/);
    // ZENT tiene de rival a CHRP (caído)
    await pane(page).locator('#rda .rda-fr button[data-t="ZENT"]').click();
    await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText('ZENT');
    const stale = D.paresMercado().empresas.CHRP.stale_since;
    expect(stale).toBeTruthy();
    await expect(riv(page).locator('[data-stale]')).toContainText('CHRP');
    await expect(riv(page).locator('[data-stale]')).toContainText('al ' + fechaCorta(stale));
  });

  test('sin archivo de competidores o sin lista de rivales → FUENTE PENDIENTE, nada inventado', async ({ cmPage: page }) => {
    await abrirV5(page, 'KAEL', { archivos: { 'pares-mercado.json': undefined } });
    const r = riv(page);
    await expect(r.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(1);
    await expect(r).toContainText('Todavía no llegaron los datos de mercado de los competidores');
    await expect(r.locator('.rda-rvl')).toHaveCount(0);
    await expect(sec(page)).toBeVisible();
  });

  test('rendimiento para el accionista: ganancias y caja libre contra el bono a 10 años (con su fecha); Regla del 40 solo si la empresa la tiene', async ({ cmPage: page }) => {
    await abrirV5(page, 'KAEL');
    const { rend } = v5('KAEL', 'pe');
    expect(rend.bono).toBeGreaterThan(0); expect(rend.regla40.aplica).toBe(false);
    const y = yld(page);
    await expect(y).toBeVisible();
    await expect(y.locator('.rda-pt')).toContainText('Rendimiento para el accionista');
    await expect(y.locator('.rda-av')).toHaveCount(2);                                     // sin Regla del 40
    const ey = y.locator('.rda-av[data-y="ey"]'), fy = y.locator('.rda-av[data-y="fy"]');
    await expect(ey.locator('.rda-v')).toHaveText(nf(rend.ey.v) + '%');
    await expect(ey.locator('.rda-d')).toContainText(`${rend.ey.spread >= 0 ? '+' : '−'}${nf(Math.abs(rend.ey.spread))} pts`);
    await expect(ey.locator('.rda-d')).toContainText(`bono del Tesoro a 10 años (${nf(rend.bono)}% al ${fechaCorta(rend.bonoFecha)})`);
    expect(rend.fy.v).not.toBeNull();
    await expect(fy.locator('.rda-v')).toHaveText(nf(rend.fy.v) + '%');
    await expect(ey.locator('.rda-mmw .rda-mm i')).toHaveCount(24);                        // medidor LED con la marca del bono
    await expect(ey.locator('.rda-mmw .rda-bn')).toHaveCount(1);
    await expect(y.locator('.rda-av[data-y="r40"]')).toHaveCount(0);
    await expect(y.locator('.rda-src2')).toContainText('bono del Tesoro de EE.UU. a 10 años');
    await expect(y.locator('.rda-src2')).toContainText(fechaCorta(rend.bonoFecha));
  });

  test('Regla del 40 solo con regla40 (VTRA): crecimiento + margen de caja libre; pasa o no llega a 40', async ({ cmPage: page }) => {
    await abrirV5(page, 'VTRA');
    const { rend } = v5('VTRA', 'pe');
    expect(rend.regla40.aplica).toBe(true); expect(rend.regla40.valor).not.toBeNull();
    const y = yld(page);
    await expect(y.locator('.rda-av')).toHaveCount(3);
    const r40 = y.locator('.rda-av[data-y="r40"]');
    await expect(r40.locator('.rda-v')).toHaveText(nf(rend.regla40.valor));
    await expect(r40.locator('.rda-d')).toContainText(rend.regla40.pasa ? 'Pasa el 40' : 'No llega al 40');
    await expect(r40.locator('.rda-d')).toContainText(`crecimiento ${nf(rend.regla40.partes.crecimiento, 1)}%`);
    await expect(r40.locator('.rda-d')).toContainText('margen de caja libre');
    await expect(r40.locator('.rda-mmw .rda-mm i')).toHaveCount(24);
  });

  test('banco: la caja libre «no aplica» en palabras simples y sin número; el rendimiento de las ganancias sí; sin Regla del 40', async ({ cmPage: page }) => {
    await abrirV5(page, 'SOLM');
    const y = yld(page), { rend } = v5('SOLM', 'pe');
    expect(rend.fy.v).toBeNull(); expect(rend.regla40.aplica).toBe(false);
    await expect(y.locator('.rda-av')).toHaveCount(2);
    const fy = y.locator('.rda-av[data-y="fy"]');
    await expect(fy.locator('.rda-v')).toHaveText('No aplica');
    await expect(fy).toContainText('En bancos la caja libre no mide lo mismo');
    expect(await fy.innerText()).not.toMatch(/\d+[,.]\d\s*%/);
    await expect(fy.locator('.rda-mm')).toHaveCount(0);
    await expect(y.locator('.rda-av[data-y="ey"] .rda-v')).toHaveText(nf(rend.ey.v) + '%');
  });

  test('sin tasa a 10 años: el rendimiento de las ganancias se muestra y el bono queda FUENTE PENDIENTE (no se inventa uno)', async ({ cmPage: page }) => {
    await abrirV5(page, 'KAEL', { archivos: { 'tasa-10a.json': undefined } });
    const y = yld(page), { series } = v5('KAEL', 'pe');
    await expect(y.locator('.rda-av[data-y="ey"] .rda-v')).toHaveText(nf(series.ey.now) + '%');
    await expect(y.locator('.rda-av[data-y="ey"] .rda-d')).toContainText('sin bono para comparar');
    await expect(y.locator('.rda-tag', { hasText: 'FUENTE PENDIENTE' })).toHaveCount(1);
    await expect(y.locator('.rda-mmw .rda-bn')).toHaveCount(0);
  });

  test('rendimientos como múltiplo elegido: el sector y la competencia hablan de «rinde» y los mejores son los de mayor rendimiento', async ({ cmPage: page }) => {
    const p = await abrirV5(page, 'KAEL');
    await elegirMult(page, p, 'ey');
    const { sec: r, riv: filas } = v5('KAEL', 'ey');
    await expect(sec(page).locator('.rda-hl')).toContainText('Rinde');
    await expect(sec(page).locator('.rda-ruler .rda-mk.rda-lo').first().locator('span')).toHaveText('MEDIANA ' + FM('ey', r.med));
    await expect(sec(page).locator('.rda-s3 > div').nth(2).locator(':scope > i')).toContainText('1 = el que más rinde');
    await expect(riv(page).locator('.rda-rvl > div').first().locator('b')).toHaveText(FM('ey', filas[0].v));
    for (let i = 1; i < filas.length; i++) if (filas[i].v != null && filas[i - 1].v != null) expect(filas[i - 1].v).toBeGreaterThanOrEqual(filas[i].v);
  });

  test('movimiento: cuartiles que se iluminan, rivales que entran en secuencia, barras que crecen y medidores LED; con movimiento reducido todo queda quieto y encendido', async ({ cmPage: page }) => {
    await abrirV5(page, 'KAEL');
    const anim = (loc) => loc.first().evaluate((e) => getComputedStyle(e).animationName);
    const animAfter = (loc) => loc.first().evaluate((e) => getComputedStyle(e, '::after').animationName);
    expect(await anim(sec(page).locator('.rda-ruler .rda-iq'))).toBe('rda-growX');
    expect(await animAfter(sec(page).locator('.rda-ruler .rda-iq'))).toBe('rda-sweepX');
    expect(await anim(sec(page).locator('.rda-ruler .rda-rd'))).toBe('rda-pop');
    const delays = await sec(page).locator('.rda-ruler .rda-rd').evaluateAll((es) => es.map((e) => parseFloat(getComputedStyle(e).animationDelay)));
    expect(delays[1]).toBeGreaterThan(delays[0]); expect(delays[2]).toBeGreaterThan(delays[1]);   // entran uno detrás de otro
    expect(await anim(riv(page).locator('.rda-rvl i u'))).toBe('rda-growX');
    expect(await anim(yld(page).locator('.rda-mm i.rda-on'))).toBe('rda-ledIn');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pane(page).locator('#rda .rda-fr button[data-t="HALO"]').click();
    await expect(pane(page).locator('#rda .rda-id h2')).toHaveText('Halo Card');
    await expect(sec(page).locator('.rda-ruler .rda-rd')).toHaveCount(3);
    for (const loc of [sec(page).locator('.rda-ruler .rda-iq'), sec(page).locator('.rda-ruler .rda-rd'), riv(page).locator('.rda-rvl i u'), yld(page).locator('.rda-mm i.rda-on')]) expect(await anim(loc)).toBe('none');
    expect(await animAfter(sec(page).locator('.rda-ruler .rda-iq'))).toBe('none');
    // todo encendido y a su tamaño (no queda nada a medio entrar)
    expect(await riv(page).locator('.rda-rvl i u').first().evaluate((e) => getComputedStyle(e).transform)).toBe('none');
  });

  test('390 px: sin desborde horizontal en ninguno de los tres paneles (incluida la tabla de rivales)', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirV5(page, 'KAEL');
    await expect(riv(page).locator('.rda-mt3')).toBeVisible();
    let o = await desborde(page);
    expect(o.doc).toBeLessThanOrEqual(0); expect(o.fuera).toEqual([]);
    await pane(page).locator('#rda .rda-fr button[data-t="VTRA"]').click();
    await expect(yld(page).locator('.rda-av[data-y="r40"]')).toBeVisible();
    o = await desborde(page);
    expect(o.doc).toBeLessThanOrEqual(0); expect(o.fuera).toEqual([]);
    const cajas = await yld(page).locator('.rda-av').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().width));
    expect(Math.min(...cajas)).toBeGreaterThan(250);                                       // una debajo de otra
  });

  test('capturas de Valuación C (1280 y 390) para compararlas con la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    const foto5 = async (loc, nombre, espera) => { await loc.scrollIntoViewIfNeeded(); await foto(loc, nombre, espera); };   // las animaciones se pausan fuera de vista: se hace scroll antes
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    await valuacion(page, 'KAEL');
    const bloque = async (nombre, espera) => {
      const y = yld(page), s = sec(page).locator('xpath=..');
      await y.scrollIntoViewIfNeeded();
      await foto5(y, nombre + '-rendimiento', espera);
      await s.scrollIntoViewIfNeeded();
      await foto5(s, nombre + '-sector-competencia', espera);
    };
    // a mitad de animación: se vuelve a pintar (cambio de empresa) y se captura enseguida, con el scroll ya hecho
    await pane(page).locator('#rda .rda-fr button[data-t="HALO"]').click();
    await yld(page).scrollIntoViewIfNeeded();
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await foto5(sec(page).locator('xpath=..'), 'v5-app-1280-media-animacion', 380);
    await bloque('v5-app-1280', 2800);
    await foto5(riv(page), 'v5-app-1280-competencia', 0);
    await pane(page).locator('#rda .rda-fr button[data-t="VTRA"]').click();
    await foto5(yld(page), 'v5-app-1280-regla40', 2800);
    await pane(page).locator('#rda .rda-fr button[data-t="ORBX"]').click();
    await foto5(sec(page), 'v5-app-1280-sector-pendiente', 2200);
    await pane(page).locator('#rda .rda-fr button[data-t="SOLM"]').click();
    await foto5(yld(page), 'v5-app-1280-banco', 2200);
    await page.setViewportSize({ width: 390, height: 1700 });
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await yld(page).scrollIntoViewIfNeeded();
    await foto5(sec(page).locator('xpath=..'), 'v5-app-390-media-animacion', 380);
    await bloque('v5-app-390', 2800);
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A .fh');
      await m.locator('#A .it .sw button[data-k="val"]').click();
      const my = m.locator('#A [data-yld]').locator('xpath=..'), ms = m.locator('#A .sw3');
      await my.waitFor();
      await my.scrollIntoViewIfNeeded(); await m.waitForTimeout(380); await ms.scrollIntoViewIfNeeded(); await ms.screenshot({ path: path.join(SHOTS, 'v5-mq-1280-media-animacion.png') });
      await m.waitForTimeout(2600);
      await my.scrollIntoViewIfNeeded(); await my.screenshot({ path: path.join(SHOTS, 'v5-mq-1280-rendimiento.png') });
      await ms.scrollIntoViewIfNeeded(); await ms.screenshot({ path: path.join(SHOTS, 'v5-mq-1280-sector-competencia.png') });
      await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(1800);
      await my.scrollIntoViewIfNeeded(); await my.screenshot({ path: path.join(SHOTS, 'v5-mq-390-rendimiento.png') });
      await ms.scrollIntoViewIfNeeded(); await ms.screenshot({ path: path.join(SHOTS, 'v5-mq-390-sector-competencia.png') });
      await ctx.close();
    }
  });
});

// ═════════ V6 · Valuación D: elegir tu valor justo ═════════
// Tocar una tarjeta (Pesimista / Base / Optimista) guarda la REGLA con RadarEstado.setRegla (nunca se escribe en S directo): múltiplo, ventana y tramo.
// Los precios y el valor justo esperados salen de RadarValuacion en Node (precioImplicito, valorJusto) con los mismos datos: la pantalla no recalcula nada.
const { completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const ipw = (page) => hist(page).locator('[data-ip]');
const cab = (page) => pane(page).locator('.rda-fh .rda-vj');
const idle = (page) => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
const U2 = (v) => 'US$ ' + nf(v, 2);
const NIVEL = { bajo: 'Parte baja del rango', prom: 'Promedio', alto: 'Parte alta del rango' };
const ESCN = { bajo: 'Pesimista', prom: 'Base', alto: 'Optimista' };
function v6(T, k, rk, historia) {
  const { series, hoy } = calc(T, historia ? { historia } : {}), M = series[k], S = VAL.stats(M, rk, hoy);
  const q = (historia || D.historia(T)).trimestres.filter((t) => t.acciones_diluidas > 0).sort((a, b) => (a.fin < b.fin ? -1 : 1)).pop();
  const cierres = D.precio(T).cierres, precio = cierres[cierres.length - 1][1], ctx = { precio, acc: q.acciones_diluidas, deudaNeta: q.deuda - q.caja };
  const nivel = { bajo: S.lo, prom: S.mean, alto: S.hi };
  const px = {}; for (const l of Object.keys(nivel)) px[l] = VAL.precioImplicito(M, nivel[l], ctx);
  return { M, S, precio, ctx, px, nivel, hoy, vj: (tramo) => VAL.valorJusto({ mult: k, ventana: rk, tramo }, series, Object.assign({ hoy }, ctx)) };
}
const tit = (g) => (Math.round(Math.abs(g)) === 0 ? 'Hoy está en tu valor justo' : `Hoy está ${nf(Math.abs(g), 0)}% ${g < 0 ? 'abajo' : 'arriba'} de tu valor justo`);
const reglaS = (page) => page.evaluate(() => (S.radar && S.radar.reglas && S.radar.reglas.KAEL) || null);

test.describe('ficha v3 · Valuación D «elegir tu valor justo» (V6)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('3 tarjetas Pesimista / Base / Optimista con el precio implícito de la ventana y el múltiplo elegidos; sin regla, la cabecera dice «Sin valor justo todavía»', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page);
    await valuacion(page, 'KAEL');
    const e = v6('KAEL', 'pe', '5A'), w = ipw(page);
    await expect(w.locator('button[data-lvl]')).toHaveCount(3);
    for (const l of ['bajo', 'prom', 'alto']) {
      const b = w.locator(`button[data-lvl="${l}"]`), gg = (e.px[l] / e.precio - 1) * 100;
      expect(e.px[l]).toBeGreaterThan(0);
      await expect(b.locator('small')).toHaveText(`${NIVEL[l]} · ${FM('pe', e.nivel[l])}`);
      await expect(b.locator('b')).toHaveText(U2(e.px[l]));                               // espera a que termine de contar
      await expect(b.locator(':scope > span:not(.rda-mm)')).toHaveText(`KAEL estaría ahí: ${P(gg)} vs hoy`);
      await expect(b.locator('em')).toHaveText(`Usar como mi valor justo (${ESCN[l]})`);
      await expect(b).toHaveAttribute('aria-pressed', 'false');
      await expect(b).not.toHaveClass(/rda-on/);
      await expect(b.locator('.rda-mm')).toHaveCount(1);                                  // micro-visual: medidor LED de cuánto se aleja de hoy
    }
    // luz por escenario: verde / ámbar / rojo como la maqueta
    const col = await w.locator('button[data-lvl]').evaluateAll((bs) => bs.map((b) => b.style.getPropertyValue('--a')));
    expect(col).toEqual(['var(--ok)', 'var(--warn)', 'var(--danger)']);
    await expect(cab(page)).toContainText('Sin valor justo todavía');
    await expect(w.locator('[data-ip-estado]')).toContainText('Todavía no elegiste tu valor justo');
    await expect(w.locator('[data-ip-quitar]')).toBeHidden();
    expect(await reglaS(page)).toBeNull();
    expect(errores).toEqual([]);
  });

  test('tocar una tarjeta guarda la regla por RadarEstado, la marca «Es tu valor justo» y actualiza cabecera y barra fija sin recargar; «Quitar mi valor justo» vuelve a «Sin valor justo todavía»', async ({ cmPage: page }) => {
    await abrir(page);
    await valuacion(page, 'KAEL');
    const w = ipw(page), e = v6('KAEL', 'pe', '5A');
    await page.evaluate(() => { window.__v6marca = 1; window.__setReglaN = 0; const o = RadarEstado.setRegla; RadarEstado.setRegla = function () { window.__setReglaN++; return o.apply(this, arguments); }; });
    // Base
    await w.locator('button[data-lvl="prom"]').click();
    const r1 = await reglaS(page);
    expect(r1).toMatchObject({ mult: 'pe', ventana: '5A', tramo: 'prom' });
    expect(r1.desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await page.evaluate(() => window.__setReglaN)).toBe(1);                       // pasó por RadarEstado.setRegla
    const vj = e.vj('prom'), g = vj.distancia * 100;
    await expect(w.locator('button[data-lvl="prom"]')).toHaveClass(/rda-on/);
    await expect(w.locator('button[data-lvl="prom"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(w.locator('button[data-lvl="prom"] em')).toHaveText('Es tu valor justo · escenario Base');
    for (const l of ['bajo', 'alto']) { await expect(w.locator(`button[data-lvl="${l}"]`)).not.toHaveClass(/rda-on/); await expect(w.locator(`button[data-lvl="${l}"] em`)).toHaveText(`Usar como mi valor justo (${ESCN[l]})`); }
    await expect(w.locator('button[data-lvl="prom"] b')).toHaveText(U2(vj.valor));       // la tarjeta y la cabecera dicen lo mismo
    await expect(cab(page).locator('.rda-t b')).toHaveText(tit(g));
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(vj.valor));
    await expect(cab(page).locator('.rda-meta')).toContainText('Escenario Base');
    await expect(cab(page).locator('.rda-meta')).toContainText('P/E · promedio 5 años');
    await expect(cab(page)).not.toContainText('Sin valor justo todavía');
    await expect(pane(page).locator('.rda-fhs > .rda-tag')).toContainText(`${nf(Math.abs(g), 0)}% ${g < 0 ? 'abajo' : 'arriba'} de tu valor justo`);
    await expect(w.locator('[data-ip-estado]')).toContainText('Tu valor justo: P/E · promedio 5 años · escenario Base');
    await expect(w.locator('[data-ip-quitar]')).toBeVisible();
    // Optimista: se mueve la marca y cambia el valor
    await w.locator('button[data-lvl="alto"]').click();
    expect(await reglaS(page)).toMatchObject({ mult: 'pe', ventana: '5A', tramo: 'alto' });
    const vj2 = e.vj('alto');
    expect(vj2.valor).not.toBeCloseTo(vj.valor, 2);
    await expect(w.locator('button[data-lvl="alto"]')).toHaveClass(/rda-on/);
    await expect(w.locator('button[data-lvl="prom"]')).not.toHaveClass(/rda-on/);
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(vj2.valor));
    await expect(cab(page).locator('.rda-meta')).toContainText('Escenario Optimista');
    // tocar la que ya es tuya no vuelve a escribir (conserva la fecha en que la elegiste)
    const antes = await page.evaluate(() => window.__setReglaN);
    await w.locator('button[data-lvl="alto"]').click();
    expect(await page.evaluate(() => window.__setReglaN)).toBe(antes);
    // quitar
    await w.locator('[data-ip-quitar]').click();
    expect(await reglaS(page)).toBeNull();
    await expect(cab(page)).toContainText('Sin valor justo todavía');
    await expect(pane(page).locator('.rda-fhs > .rda-tag')).toHaveCount(0);
    await expect(w.locator('button[data-lvl="alto"]')).not.toHaveClass(/rda-on/);
    await expect(w.locator('[data-ip-quitar]')).toBeHidden();
    await expect(w.locator('[data-ip-estado]')).toContainText('Todavía no elegiste tu valor justo');
    expect(await page.evaluate(() => window.__v6marca)).toBe(1);                         // nada recargó la página
  });

  test('recarga REAL: la regla sigue y el valor justo se recalcula con la ganancia de ese día (cambia el valor, no la regla)', async ({ cmPage: page }) => {
    await abrir(page);
    await valuacion(page, 'KAEL');
    await ipw(page).locator('button[data-lvl="prom"]').click();
    const v1 = v6('KAEL', 'pe', '5A').vj('prom');
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(v1.valor));
    const regla1 = await reglaS(page);
    await idle(page);
    // ganancia nueva: los últimos 4 trimestres ganan 40% menos
    const h2 = D.historia('KAEL'); h2.trimestres.slice(-4).forEach((q) => { q.eps_diluido = q.eps_diluido * 0.6; });
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    await abrir(page, { archivos: { 'historia-KAEL.json': h2 } });
    await valuacion(page, 'KAEL');
    expect(await reglaS(page)).toEqual(regla1);                                          // la regla sigue idéntica
    const v2 = v6('KAEL', 'pe', '5A', h2).vj('prom');
    expect(Math.abs(v2.valor / v1.valor - 1)).toBeGreaterThan(0.15);                     // la ganancia cambió: el valor tiene que cambiar
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(v2.valor));
    await expect(cab(page).locator('.rda-meta')).toContainText('Escenario Base');
    await expect(ipw(page).locator('button[data-lvl="prom"]')).toHaveClass(/rda-on/);
    await expect(ipw(page).locator('button[data-lvl="prom"] b')).toHaveText(U2(v2.valor));
  });

  test('la regla guarda múltiplo y ventana: en otra ventana u otro múltiplo ninguna tarjeta queda marcada, la cabecera conserva tu regla y los precios siguen la vista (EV con deuda neta)', async ({ cmPage: page }) => {
    await abrir(page);
    const p = await valuacion(page, 'KAEL');
    const w = ipw(page), h = hist(page);
    await w.locator('button[data-lvl="prom"]').click();
    const base = v6('KAEL', 'pe', '5A').vj('prom');
    // otra ventana: 3A
    await h.locator('[data-hrk] .rda-sw button', { hasText: /^3A$/ }).click();
    const e3 = v6('KAEL', 'pe', '3A');
    await expect(w.locator('button[data-lvl="prom"] b')).toHaveText(U2(e3.px.prom));
    for (const l of ['bajo', 'prom', 'alto']) await expect(w.locator(`button[data-lvl="${l}"]`)).not.toHaveClass(/rda-on/);
    await expect(w.locator('[data-ip-estado]')).toContainText('Tu valor justo actual: P/E · promedio 5 años · escenario Base');
    await expect(w.locator('[data-ip-quitar]')).toBeVisible();
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(base.valor));
    // elegir acá la reemplaza (misma clave, una sola regla por empresa)
    await w.locator('button[data-lvl="bajo"]').click();
    expect(await reglaS(page)).toMatchObject({ mult: 'pe', ventana: '3A', tramo: 'bajo' });
    await expect(cab(page).locator('.rda-meta')).toContainText('P/E · promedio 3 años');
    await expect(cab(page).locator('.rda-meta')).toContainText('Escenario Pesimista');
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(e3.vj('bajo').valor));
    // otro múltiplo: EV/EBITDA lleva el precio por el valor de empresa con la deuda neta
    await p.locator('[data-vdd] .rda-ddb').evaluate((e) => e.scrollIntoView({ block: 'center' }));   // centrado: la barra fija (aparece al bajar) no se mueve mientras se hace clic
    await elegirMult(page, p, 'ev');
    const ev = v6('KAEL', 'ev', '3A');   // la ventana elegida (3A) se conserva al cambiar de múltiplo
    expect(ev.px.prom).toBeGreaterThan(0);
    for (const l of ['bajo', 'prom', 'alto']) await expect(ipw(page).locator(`button[data-lvl="${l}"] b`)).toHaveText(U2(ev.px[l]));
    for (const l of ['bajo', 'prom', 'alto']) await expect(ipw(page).locator(`button[data-lvl="${l}"]`)).not.toHaveClass(/rda-on/);
    await ipw(page).locator('button[data-lvl="alto"]').click();
    expect(await reglaS(page)).toMatchObject({ mult: 'ev', ventana: '3A', tramo: 'alto' });
    await expect(cab(page).locator('.rda-t > span')).toHaveText(U2(ev.vj('alto').valor));
    await expect(cab(page).locator('.rda-meta')).toContainText('EV/EBITDA · promedio 3 años');
  });

  test('múltiplo sin base: las tarjetas quedan apagadas con su motivo y sin botón (ganancia negativa, PEG); Quitar sigue disponible si ya había una regla', async ({ cmPage: page }) => {
    const h = D.historia('HALO'); h.trimestres.slice(-4).forEach((q) => { q.eps_diluido = -Math.abs(q.eps_diluido) || -1; });
    await abrir(page, { archivos: { 'historia-HALO.json': h } });
    const p = await valuacion(page, 'HALO');
    expect(calc('HALO', { historia: h }).series.pe.now).toBeNull();
    const w = ipw(page);
    await expect(w.locator('[data-ip-off]')).toBeVisible();
    await expect(w.locator('button[data-lvl]')).toHaveCount(0);
    await expect(w.locator('[data-ip-motivo]')).toContainText('No significativo hoy: no hay ganancia de los últimos 12 meses positiva para dividir');
    await expect(w.locator('.rda-ipc')).toHaveCount(3);
    await expect(w.locator('.rda-ipc b')).toHaveText(['—', '—', '—']);                  // nunca un precio inventado
    // PEG: sin historia propia → apagadas con su motivo; si había una regla en otro múltiplo se puede quitar desde acá
    await page.evaluate(() => RadarEstado.setRegla('HALO', { mult: 'ps', ventana: '5A', tramo: 'prom' }));
    await elegirMult(page, p, 'peg');
    await expect(ipw(page).locator('[data-ip-off]')).toBeVisible();
    await expect(ipw(page).locator('button[data-lvl]')).toHaveCount(0);
    await expect(ipw(page).locator('[data-ip-motivo]')).toContainText('PEG');
    await expect(ipw(page).locator('[data-ip-quitar]')).toBeVisible();
    await ipw(page).locator('[data-ip-quitar]').click();
    expect(await page.evaluate(() => (S.radar.reglas || {}).HALO || null)).toBeNull();
    await expect(cab(page)).toContainText('Sin valor justo todavía');
  });

  test('movimiento: la elegida late y entra con un destello, el precio cuenta hasta su valor; con movimiento reducido todo queda quieto', async ({ cmPage: page }) => {
    await abrir(page);
    await valuacion(page, 'KAEL');
    const w = ipw(page), anim = (loc) => loc.first().evaluate((e) => getComputedStyle(e).animationName);
    expect(await w.locator('button[data-lvl="prom"] b').evaluate((b) => b.dataset.cu)).toBe('1');   // cuenta hasta su valor
    const pick = await w.locator('button[data-lvl="prom"]').evaluate((b) => { b.click(); return b.classList.contains('rda-pick'); });
    expect(pick).toBe(true);                                                                       // destello de entrada
    await expect(w.locator('button[data-lvl="prom"]')).toHaveClass(/rda-on/);
    await expect.poll(() => anim(w.locator('button[data-lvl="prom"]'))).toContain('rda-ipPulse');
    expect(await anim(w.locator('button[data-lvl="bajo"]'))).toBe('none');
    await expect(w.locator('button[data-lvl="prom"]')).not.toHaveClass(/rda-pick/, { timeout: 4000 });
    expect(await cab(page).evaluate((e) => getComputedStyle(e, '::after').animationName)).toBe('rda-breathe');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await pane(page).locator('#rda .rda-fr button[data-t="HALO"]').click();
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await expect(pane(page).locator('#rda .rda-id h2')).toHaveText('Kael Pagos');
    await expect(w.locator('button[data-lvl="prom"]')).toHaveClass(/rda-on/);                      // la regla sigue al volver a la empresa
    expect(await anim(w.locator('button[data-lvl="prom"]'))).toBe('none');
    expect(await w.locator('button[data-lvl="prom"] b').evaluate((b) => b.dataset.cu)).toBeUndefined();   // sin contador: el número ya está
    await w.locator('button[data-lvl="alto"]').click();
    await expect(w.locator('button[data-lvl="alto"]')).toHaveClass(/rda-on/);
    expect(await anim(w.locator('button[data-lvl="alto"]'))).toBe('none');
  });

  test('390 px: las tarjetas van una debajo de otra y no hay desborde horizontal, con y sin valor justo elegido', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    await valuacion(page, 'KAEL');
    let o = await desborde(page);
    expect(o.doc).toBeLessThanOrEqual(0); expect(o.fuera).toEqual([]);
    await ipw(page).locator('button[data-lvl="prom"]').click();
    await expect(ipw(page).locator('button[data-lvl="prom"]')).toHaveClass(/rda-on/);
    o = await desborde(page);
    expect(o.doc).toBeLessThanOrEqual(0); expect(o.fuera).toEqual([]);
    const cajas = await ipw(page).locator('button[data-lvl]').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().width));
    expect(Math.min(...cajas)).toBeGreaterThan(250);
  });

  test('capturas de Valuación D (1280 y 390) para compararlas con la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    const foto6 = async (loc, nombre, espera) => { await loc.scrollIntoViewIfNeeded(); await foto(loc, nombre, espera); };
    const panel = (pg) => pane(pg).locator('[data-val] [data-panel="hist"]');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    await valuacion(page, 'KAEL');
    await ipw(page).scrollIntoViewIfNeeded();
    await foto6(ipw(page), 'v6-app-1280-antes', 2600);
    await ipw(page).locator('button[data-lvl="prom"]').click();
    await foto6(ipw(page), 'v6-app-1280-media-animacion', 260);
    await foto6(ipw(page), 'v6-app-1280-despues', 2600);
    await foto6(pane(page).locator('.rda-fh'), 'v6-app-1280-cabecera-despues', 600);
    await foto6(pane(page).locator('#rda .rda-fr button[data-t="HALO"]'), 'v6-app-1280-franja', 0);
    await ipw(page).locator('[data-ip-quitar]').click();
    await foto6(pane(page).locator('.rda-fh .rda-vj'), 'v6-app-1280-cabecera-sin-regla', 1200);
    await page.setViewportSize({ width: 390, height: 1700 });
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await ipw(page).scrollIntoViewIfNeeded();
    await foto6(ipw(page), 'v6-app-390-antes', 2600);
    await ipw(page).locator('button[data-lvl="prom"]').click();
    await foto6(ipw(page), 'v6-app-390-media-animacion', 260);
    await foto6(ipw(page), 'v6-app-390-despues', 2600);
    await foto6(pane(page).locator('.rda-fh .rda-vj'), 'v6-app-390-cabecera-despues', 600);
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A .fh');
      await m.locator('#A .it .sw button[data-k="val"]').click();
      const ip = m.locator('#A [data-hist] .ip'), vj = m.locator('#A .fh .vj');
      await ip.waitFor(); await ip.scrollIntoViewIfNeeded();
      await m.waitForTimeout(2600); await ip.screenshot({ path: path.join(SHOTS, 'v6-mq-1280-antes.png') });
      await m.locator('#A [data-hist] .ip button[data-lvl="alto"]').click();
      await m.waitForTimeout(260); await m.locator('#A [data-hist] .ip').screenshot({ path: path.join(SHOTS, 'v6-mq-1280-media-animacion.png') });
      await m.waitForTimeout(2400); await m.locator('#A [data-hist] .ip').screenshot({ path: path.join(SHOTS, 'v6-mq-1280-despues.png') });
      await m.locator('#A .fh').scrollIntoViewIfNeeded(); await m.waitForTimeout(800); await vj.screenshot({ path: path.join(SHOTS, 'v6-mq-1280-cabecera-despues.png') });
      await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(1800);
      const ip2 = m.locator('#A [data-hist] .ip'); await ip2.scrollIntoViewIfNeeded(); await m.waitForTimeout(1200);
      await ip2.screenshot({ path: path.join(SHOTS, 'v6-mq-390-despues.png') });
      await ctx.close();
    }
  });
});
