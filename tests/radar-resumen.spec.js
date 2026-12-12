// Radar v3 · V12 · pestaña «Resumen»: gráfico de precio (rangos, métricas, medir un tramo, pantalla completa, Exportar, 3 datos) y «Lo esencial» (radar-ficha.js + radar-a.css),
// con el Worker mockeado (page.route) y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, SOLM, VTRA, ORBX… ninguna es de la cartera real).
// Los esperados se calculan en Node con los mismos datos (cierres, historia, RadarNumeros.esencial/serie/kStats): la pantalla solo dibuja lo que esas fuentes entregan.
// Todavía no está en index.html/sw.js (lo hace INT-1): se inyecta con addScriptTag/addStyleTag antes de abrir la pestaña Radar.
// Con RADAR_SHOTS=<carpeta> guarda además las capturas de la app y de la maqueta (RADAR_MQ=<ruta del html de la maqueta>) para compararlas.
'use strict';
const path = require('path');
const fs = require('fs');
const { test, expect } = require('./support/fixtures');
const D = require('./fixtures/radar-a.js');
const RN = require('../radar-numeros.js');

const RAIZ = path.join(__dirname, '..');
const SHOTS = process.env.RADAR_SHOTS || '';
const MQ = process.env.RADAR_MQ || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const REGLA = { mult: 'pe', ventana: '5A', tramo: 'alto', desde: '2026-12-10' };
const SCRIPTS = ['radar-calc.js', 'radar-vista.js', 'radar-valuacion.js', 'radar-numeros.js', 'radar-estado.js', 'radar-hud.js', 'radar-ficha.js', 'radar-sankey.js', 'radar-numeros-ui.js'];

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
  if (o.ls) await page.evaluate((ls) => { for (const k of Object.keys(ls)) localStorage.setItem(k, ls[k]); }, o.ls);   // preferencias que Números lee al cargar
  for (const f of SCRIPTS) await page.addScriptTag({ path: path.join(RAIZ, f) });
  await page.addStyleTag({ path: path.join(RAIZ, 'radar-a.css') });
  await page.evaluate((r) => { localStorage.setItem('rda-tab', 'res'); RadarEstado.setRegla('KAEL', r); }, REGLA);
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
}
const pane = (page) => page.locator('#cov-pane-radar');
const emp = (T) => D.config().empresas.find((e) => e.ticker === T);
// Elige la empresa (la pestaña inicial es Resumen) y devuelve el panel del precio.
async function resumen(page, T) {
  await pane(page).locator(`#rda .rda-fr button[data-t="${T}"]`).click();
  await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText(T);
  const r = pane(page).locator('[data-res]');
  await expect(r).toBeVisible();
  return r;
}
const px = (r) => r.locator('[data-pxp]');

// ── formato esperado (el mismo de la pantalla) ──
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nf = (v, d = 1) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sg = (v) => (v < 0 ? '−' : '');
const P = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d) + '%';
const U = (v, d = 2) => 'US$ ' + nf(v, d);
const fd = (iso) => +iso.slice(8, 10) + ' ' + MES[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4);
const ms = (iso) => Date.parse(iso + 'T00:00:00Z');
const cierres = (T) => D.precio(T).cierres;
const MESES = { '1M': 1, '3M': 3, '6M': 6, '1A': 12, '3A': 36, '5A': 60, '10A': 120 };
// Regla de cada rango: desde (último cierre − N meses) hasta el último cierre; YTD arranca del último cierre del año anterior.
function corte(T, k) {
  const c = cierres(T), t = c.map((x) => ms(x[0])), ult = c.length - 1;
  if (k === 'Máx') return [0, ult];
  if (k === 'YTD') { const y = new Date(t[ult]).getUTCFullYear(); let i0 = 0; for (let i = ult; i >= 0; i--) if (new Date(t[i]).getUTCFullYear() < y) { i0 = i; break; } return [i0, ult]; }
  const a = new Date(t[ult]); a.setUTCMonth(a.getUTCMonth() - MESES[k]);
  return [Math.max(0, t.findIndex((x) => x >= a.getTime())), ult];
}
const tr = (T) => D.historia(T).trimestres.filter((q) => typeof q.acciones_diluidas === 'number' && q.acciones_diluidas > 0).sort((a, b) => (a.fin < b.fin ? -1 : 1)).pop();
const capTxt = (v) => (v >= 1e9 ? U(v / 1e9, v / 1e9 >= 100 ? 0 : 1) + ' mil M' : v >= 1e6 ? U(v / 1e6, 0) + ' M' : U(v, 0));
const sc = (T) => ({ emp: emp(T), kpis: D.kpis(T), manual: D.manual(), mercado: D.mercado(T) });
const fmtE = (u, v) => (u === '%' ? sg(v) + nf(Math.abs(v), Math.abs(v) < 1 ? 2 : 1) + '%' : sg(v) + nf(Math.abs(v), 2) + 'x');
// Los 3 datos: sobre toda la serie.
function tres(T) {
  const c = cierres(T), v = c.map((x) => x[1]), n = c.length, last = v[n - 1];
  const hi = Math.max(...v), hiI = v.indexOf(hi);
  let mx = 0, mdd = 0; v.forEach((x) => { mx = Math.max(mx, x); mdd = Math.min(mdd, x / mx - 1); });
  const a = new Date(ms(c[n - 1][0])); a.setUTCFullYear(a.getUTCFullYear() - 1);
  const w = c.filter((x) => ms(x[0]) >= a.getTime()).map((x) => x[1]), lo = Math.min(...w), h52 = Math.max(...w);
  return { dist: (last / hi - 1) * 100, hi, hiF: c[hiI][0], mdd: mdd * 100, pos: (last - lo) / (h52 - lo) * 100, lo, h52 };
}

test.describe('ficha v3 · Resumen: precio (V12)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('KAEL: panel de precio + Lo esencial (sin la lista vieja), rangos con 1D y 5D apagados con PEND, nada de tanda 2', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL');
    await expect(r.locator('.rd-sec')).toHaveCount(0);
    await expect(pane(page).locator('[data-pane] .rd-sec')).toHaveCount(0);
    await expect(px(r)).toBeVisible();
    await expect(r.locator('[data-ese]')).toBeVisible();
    await expect(px(r).locator('[data-pxn]')).toHaveText('Precio');
    await expect(px(r).locator('[data-pxr] button')).toHaveText(['1D', '5D', '1M', '3M', '6M', 'YTD', '1A', '3A', '5A', '10A', 'Máx']);
    await expect(px(r).locator('[data-pxr] button[data-k="1D"]')).toBeDisabled();
    await expect(px(r).locator('[data-pxr] button[data-k="5D"]')).toBeDisabled();
    await expect(px(r).locator('[data-pxr] button[data-k="1M"]')).toBeEnabled();
    await expect(px(r).locator('[data-pxr] button.rda-on')).toHaveText('1A');
    await expect(px(r)).toContainText('FUENTE PENDIENTE');          // el precio dentro del día todavía no tiene fuente
    await expect(px(r).locator('[data-pxcmp]')).toHaveCount(0);     // «+ Añadir empresa o ETF» llega en la tanda 2
    await expect(px(r)).not.toContainText('Añadir empresa');
    await expect(px(r)).not.toContainText('Tus compras');
    await expect(px(r)).not.toContainText('tus compras');
    // número grande = último cierre; el gráfico dibuja la serie y la regla de valor justo
    const c = cierres('KAEL'), last = c[c.length - 1][1];
    await expect(px(r).locator('[data-pxbig] b').first()).toHaveText(U(last));
    await expect(px(r).locator('[data-px] svg path.rda-draw')).toHaveCount(1);
    await expect(px(r).locator('[data-pxlg]')).toContainText('KAEL');
    await expect(px(r).locator('[data-pxlg]')).toContainText('Tu valor justo');
    expect(await px(r).locator('[data-px] svg text', { hasText: 'TU VALOR JUSTO' }).count()).toBe(1);
    await expect(px(r).locator('[data-pxsrc]')).toContainText('Fuente:');
    expect(errores).toEqual([]);
  });

  test('los rangos recortan la serie con su regla (Período completo: fechas, inicio, final y variación)', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), c = cierres('KAEL');
    for (const k of ['1M', '3M', '6M', 'YTD', '1A', '3A', '5A', '10A', 'Máx']) {
      await px(r).locator(`[data-pxr] button[data-k="${k}"]`).click();
      await expect(px(r).locator('[data-pxr] button.rda-on')).toHaveText(k);
      const [i0, i1] = corte('KAEL', k), va = c[i0][1], vb = c[i1][1];
      const card = px(r).locator('[data-pxmeas] > div').first();
      await expect(card).toContainText('Período completo');
      await expect(card).toContainText(`${fd(c[i0][0])} → ${fd(c[i1][0])}`);
      await expect(card).toContainText(`Inicio ${U(va)} → Final ${U(vb)}`);
      await expect(card).toContainText(P((vb / va - 1) * 100));
      await expect(px(r).locator('[data-pxl]')).toContainText(P((vb / va - 1) * 100) + ' en el período');
    }
    // 1M cubre un mes de calendario (28 a 35 días entre el primer y el último cierre), no un número fijo de filas
    const [a, b] = corte('KAEL', '1M'), dias = (ms(c[b][0]) - ms(c[a][0])) / 864e5;
    expect(dias).toBeGreaterThanOrEqual(28); expect(dias).toBeLessThanOrEqual(35);
    // Máx arranca en el primer cierre que existe
    expect(corte('KAEL', 'Máx')[0]).toBe(0);
  });

  test('Desde / Hasta: un tramo propio recorta la serie y apaga el rango elegido; un tramo sin cierres no lo rompe', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), c = cierres('KAEL'), t = c.map((x) => ms(x[0]));
    const f = px(r).locator('[data-pxf]'), h = px(r).locator('[data-pxt]');
    await expect(f).toHaveAttribute('min', c[0][0]); await expect(h).toHaveAttribute('max', c[c.length - 1][0]);
    await f.fill('2024-03-04'); await h.fill('2024-09-13');
    const i0 = t.findIndex((x) => x >= ms('2024-03-04')); let i1 = -1; for (let i = t.length - 1; i >= 0; i--) if (t[i] <= ms('2024-09-13')) { i1 = i; break; }
    await expect(px(r).locator('[data-pxr] button.rda-on')).toHaveCount(0);
    const card = px(r).locator('[data-pxmeas] > div').first();
    await expect(card).toContainText(`${fd(c[i0][0])} → ${fd(c[i1][0])}`);
    await expect(card).toContainText(`Inicio ${U(c[i0][1])} → Final ${U(c[i1][1])}`);
    // vuelve a un rango
    await px(r).locator('[data-pxr] button[data-k="3M"]').click();
    await expect(px(r).locator('[data-pxr] button.rda-on')).toHaveText('3M');
    // tramo invertido (Hasta antes que Desde): no se rompe y avisa; se conserva el rango anterior
    await h.fill('2020-01-02'); await f.fill('2024-03-04');
    await expect(px(r).locator('[data-px] svg')).toBeVisible();
    await expect(px(r).locator('[data-pxl]')).toContainText('en el período');
  });

  test('selector de métrica: ícono y ✓ en la elegida; el título y el número grande siguen a la métrica', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), c = cierres('KAEL'), [i0, i1] = corte('KAEL', '1A'), v0 = c[i0][1], last = c[i1][1];
    const q = tr('KAEL'), acc = q.acciones_diluidas, dn = q.deuda - q.caja;
    const dd = px(r).locator('[data-pxm]');
    await dd.locator('.rda-ddb').click();
    await expect(dd.locator('.rda-ddm h6')).toHaveText(['LA ACCIÓN', 'TU INVERSIÓN', 'LA EMPRESA ENTERA']);
    await expect(dd.locator('.rda-ddm button')).toHaveCount(6);
    await expect(dd.locator('.rda-ddm button.rda-on .rda-ck')).toHaveText('✓');
    await expect(dd.locator('.rda-ck')).toHaveCount(1);
    await dd.locator('.rda-ddm button[data-k="precio"]').click();     // cierra el menú
    const casos = [
      ['var', 'Variación', '% Variación', P((last / v0 - 1) * 100)],
      ['dd', 'Caída desde máximos', '↘ Caída desde máximos', null],
      ['k10', 'Crecimiento de US$ 10.000', '↗ Crecimiento de US$ 10.000', 'US$ ' + nf(1e4 * last / v0, 0)],
      ['cap', 'Valor en bolsa', '▦ Valor en bolsa', capTxt(last * acc)],
      ['ev', 'Valor de empresa', '⌂ Valor de empresa', capTxt(last * acc + dn)],
      ['precio', 'Precio', '$ Precio', U(last)],
    ];
    for (const [k, titulo, rotulo, grande] of casos) {
      await dd.locator('.rda-ddb').click();
      await dd.locator(`.rda-ddm button[data-k="${k}"]`).click();
      await expect(px(r).locator('[data-pxn]')).toHaveText(titulo);
      await expect(dd.locator('.rda-ddb')).toHaveText(rotulo);
      if (grande) await expect(px(r).locator('[data-pxbig] b').first()).toHaveText(grande);
      await dd.locator('.rda-ddb').click();
      await expect(dd.locator(`.rda-ddm button[data-k="${k}"] .rda-ck`)).toHaveText('✓');
      await expect(dd.locator('.rda-ck')).toHaveCount(1);
      await dd.locator(`.rda-ddm button[data-k="${k}"]`).click();
    }
    // caída desde máximos: el último valor es la distancia al máximo histórico de la serie completa
    await dd.locator('.rda-ddb').click(); await dd.locator('.rda-ddm button[data-k="dd"]').click();
    const hi = Math.max(...c.map((x) => x[1]));
    await expect(px(r).locator('[data-pxbig] b').first()).toHaveText(P((last / hi - 1) * 100));
    // el gráfico sigue la métrica: sin la regla de valor justo (solo va con el precio)
    await expect(px(r).locator('[data-pxlg]')).not.toContainText('Tu valor justo');
  });

  test('medir un tramo arrastrando: «Período completo» y «Tramo medido» con sus precios y variación; un clic lo quita', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), c = cierres('KAEL'), [i0, i1] = corte('KAEL', '1A'), n = i1 - i0 + 1;
    await expect(px(r).locator('[data-pxmeas] > div')).toHaveCount(1);
    const hit = px(r).locator('[data-px] .rda-hit');
    await expect(hit).toBeVisible();
    await expect.poll(async () => (await hit.boundingBox()).width).toBeGreaterThan(300);
    const bb = await hit.boundingBox(), y = bb.y + bb.height / 2;
    await page.mouse.move(bb.x + bb.width * 0.3, y); await page.mouse.down();
    await page.mouse.move(bb.x + bb.width * 0.6, y, { steps: 8 });
    await expect(px(r).locator('[data-px] .rda-msr')).toBeVisible();   // la regla verde sigue al puntero mientras se arrastra
    await page.mouse.up();
    const cards = px(r).locator('[data-pxmeas] > div');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(1)).toHaveClass(/rda-sel/);
    const txt = await cards.nth(1).innerText();
    expect(txt).toMatch(/tramo medido/i);   // el rótulo va en mayúsculas por estilo
    const m = /(\d+ \w{3} \d{4}) → (\d+ \w{3} \d{4})/.exec(txt); expect(m).toBeTruthy();
    const ia = c.findIndex((x, i) => i >= i0 && fd(x[0]) === m[1]), ib = c.findIndex((x, i) => i >= i0 && fd(x[0]) === m[2]);
    expect(ia).toBeGreaterThanOrEqual(i0); expect(ib).toBeGreaterThan(ia);
    expect(Math.abs((ia - i0) - 0.3 * (n - 1))).toBeLessThanOrEqual(4);
    expect(Math.abs((ib - i0) - 0.6 * (n - 1))).toBeLessThanOrEqual(4);
    expect(txt).toContain(`Inicio ${U(c[ia][1])} → Final ${U(c[ib][1])}`);
    expect(txt).toContain(P((c[ib][1] / c[ia][1] - 1) * 100));
    expect(txt).toMatch(/\d+ días/);
    await expect(cards.first()).toContainText('Período completo');
    // un clic (sin arrastrar) lo quita
    await page.mouse.click(bb.x + bb.width * 0.8, y);
    await expect(cards).toHaveCount(1);
    await expect(px(r).locator('[data-px] .rda-msr')).toBeHidden();
  });

  test('el cartel del gráfico muestra la fecha y el valor del punto', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), hit = px(r).locator('[data-px] .rda-hit');
    await expect.poll(async () => (await hit.boundingBox()).width).toBeGreaterThan(300);
    const bb = await hit.boundingBox();
    await page.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height / 2);
    const tip = px(r).locator('[data-px] .rda-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('KAEL');
    await expect(tip).toContainText(/US\$ \d/);
    await expect(tip.locator('small')).toHaveText(/^\d+ \w{3} \d{4}$/);
  });

  test('los 3 datos: distancia al máximo, caída máxima y rango de 52 semanas, calculados sobre toda la serie', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), t = tres('KAEL'), k = px(r).locator('[data-pxk] > div');
    await expect(k).toHaveCount(3);
    await expect(k.nth(0).locator('small')).toHaveText('Distancia al máximo histórico');
    await expect(k.nth(0).locator('b')).toHaveText(P(t.dist));
    await expect(k.nth(0).locator(':scope > i')).toContainText('máximo ' + U(t.hi, 0));
    await expect(k.nth(1).locator('small')).toHaveText('Caída máxima desde un pico');
    await expect(k.nth(1).locator('b')).toHaveText(P(t.mdd));
    await expect(k.nth(2).locator('small')).toHaveText('Rango de 52 semanas');
    await expect(k.nth(2).locator('b')).toHaveText(`${nf(t.pos, 0)} de 100`);
    await expect(k.nth(2).locator(':scope > i')).toContainText(`${U(t.lo, 0)} a ${U(t.h52, 0)}`);
    await expect(k.locator('.rda-mm')).toHaveCount(3);              // cada dato lleva su medidor LED
    // no dependen del rango elegido
    await px(r).locator('[data-pxr] button[data-k="1M"]').click();
    await expect(k.nth(1).locator('b')).toHaveText(P(t.mdd));
  });

  test('pantalla completa (⤢) agranda el panel y el gráfico; Esc la cierra sin cerrar Cartera', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), box = px(r), svg = box.locator('[data-px] svg');
    const h0 = (await svg.boundingBox()).height;
    expect(h0).toBeCloseTo(250, 0);
    await box.locator('[data-pxfull]').click();
    await expect(box).toHaveClass(/rda-pfull/);
    expect((await box.evaluate((el) => getComputedStyle(el).position))).toBe('fixed');
    await expect.poll(async () => (await svg.boundingBox()).height).toBeGreaterThan(h0 + 50);
    const bb = await box.boundingBox();
    expect(bb.width).toBeGreaterThan(1200); expect(bb.height).toBeGreaterThan(800);
    await page.keyboard.press('Escape');
    await expect(box).not.toHaveClass(/rda-pfull/);
    await expect.poll(async () => (await svg.boundingBox()).height).toBeCloseTo(250, 0);
    await expect(page.locator('#ov-cartera')).toBeVisible();
    // el botón también la cierra
    await box.locator('[data-pxfull]').click(); await expect(box).toHaveClass(/rda-pfull/);
    await box.locator('[data-pxfull]').click(); await expect(box).not.toHaveClass(/rda-pfull/);
  });

  test('Exportar baja el gráfico como SVG sin el cursor ni el pulso de luz', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL');
    const [dl] = await Promise.all([page.waitForEvent('download'), px(r).locator('[data-pxexp]').click()]);
    expect(dl.suggestedFilename()).toBe('KAEL-precio.svg');
    const txt = fs.readFileSync(await dl.path(), 'utf8');
    expect(txt).toContain('<svg'); expect(txt).toContain('CENTRO DE MANDO');
    expect(txt).not.toContain('rda-hit'); expect(txt).not.toContain('rda-pulse-run');
  });

  test('una empresa que cotiza hace poco (VTRA): 10A usa lo que hay y lo dice; Máx empieza en su primer cierre', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'VTRA'), c = cierres('VTRA');
    await px(r).locator('[data-pxr] button[data-k="10A"]').click();
    await expect(px(r).locator('[data-pxmeas] > div').first()).toContainText(`${fd(c[0][0])} →`);
    await expect(px(r).locator('[data-pxnota]')).toContainText(fd(c[0][0]));
    await px(r).locator('[data-pxr] button[data-k="1M"]').click();
    await expect(px(r).locator('[data-pxnota]')).toHaveCount(0);
  });

  test('banco (SOLM): «Valor de empresa» queda apagado con su motivo; «Valor en bolsa» sí anda', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'SOLM'), dd = px(r).locator('[data-pxm]');
    await dd.locator('.rda-ddb').click();
    await expect(dd.locator('.rda-ddm button[data-k="ev"]')).toBeDisabled();
    await expect(dd.locator('.rda-ddm button[data-k="ev"]')).toContainText('banco');
    await expect(dd.locator('.rda-ddm button[data-k="cap"]')).toBeEnabled();
    await dd.locator('.rda-ddm button[data-k="cap"]').click();
    const c = cierres('SOLM'), acc = tr('SOLM').acciones_diluidas;
    await expect(px(r).locator('[data-pxbig] b').first()).toHaveText(capTxt(c[c.length - 1][1] * acc));
  });

  test('sin serie de precios (ORBX): el panel lo dice con FUENTE PENDIENTE, no dibuja nada inventado y Lo esencial sigue', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page, { archivos: { 'precio-ORBX.json': undefined } });
    const r = await resumen(page, 'ORBX');
    await expect(px(r)).toContainText('FUENTE PENDIENTE');
    await expect(px(r)).toContainText('serie de precios');
    await expect(px(r).locator('svg')).toHaveCount(0);
    await expect(r.locator('[data-ese] .rda-kc2').first()).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('con movimiento reducido el gráfico no lleva el pulso de luz y el panel queda quieto', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL');
    await expect(px(r).locator('[data-px] svg')).toBeVisible();
    await expect(px(r).locator('[data-px] .rda-pulse-run')).toHaveCount(0);
    const c = cierres('KAEL');
    await expect(px(r).locator('[data-pxbig] b').first()).toHaveText(U(c[c.length - 1][1]));
  });

  test('a 390 px el panel no se sale de la pantalla y los rangos pasan a otra fila', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await abrir(page);
    const r = await resumen(page, 'KAEL');
    await expect(px(r).locator('[data-px] svg')).toBeVisible();
    const b = await px(r).boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(391);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    expect(await px(r).locator('[data-pxk] > div').count()).toBe(3);
  });
});

test.describe('ficha v3 · Resumen: Lo esencial (V12)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });
  const lista = (T) => RN.esencial(D.historia(T), sc(T));

  test('KAEL: una tarjeta por indicador de RadarNumeros.esencial, con su número, su variación, 5 barras y su frase', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1600 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), L = lista('KAEL'), ese = r.locator('[data-ese]');
    expect(L.length).toBeGreaterThan(4);
    await expect(ese.locator('.rda-kc2')).toHaveCount(L.length);
    await expect(ese.locator('.rda-kc2 h5 > span:first-child')).toHaveText(L.map((x) => x.nombre));
    for (const it of L) {
      const k = ese.locator(`.rda-kc2[data-k="${it.id}"]`);
      await expect(k.locator('[data-v]')).toHaveText(fmtE(it.unidad, it.ult));
      await expect(k.locator('.rda-bars > div')).toHaveCount(5);
      await expect(k.locator('.rda-bars .rda-last')).toHaveCount(1);
      await expect(k.locator('p').first()).toHaveText(it.frase);
      await expect(k.locator('[data-vd]')).toHaveText('Ver detalle ›');
      if (it.id !== 'peg') {
        const st = RN.kStats(RN.serie(D.historia('KAEL'), it.id, 'ttm', sc('KAEL')), RN.CATALOGO);
        await expect(k.locator('.rda-v small')).toContainText(st.txtDelta);
        await expect(k.locator('.rda-bars u')).toHaveCount(5);
      } else {
        await expect(k.locator('.rda-bars u')).toHaveCount(1);   // el PEG no tiene historia: solo hoy
        await expect(k).toContainText('FUENTE PENDIENTE');
      }
    }
  });

  test('paridad con Números: el número de cada tarjeta es el último valor de 12 meses móviles de la tarjeta de Números', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1600 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), L = lista('KAEL').filter((x) => x.id !== 'peg');
    const valores = {};
    for (const it of L) { const v = r.locator(`[data-ese] .rda-kc2[data-k="${it.id}"] [data-v]`); await expect(v).toHaveText(fmtE(it.unidad, it.ult)); valores[it.id] = (await v.innerText()).trim(); }   // espera a que termine de contar
    await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Números' }).click();
    const n = pane(page).locator('[data-num]');
    await expect(n).toBeVisible();
    await n.locator('.rda-nbar .rda-sw button', { hasText: 'Lo esencial' }).click();
    await n.locator('.rda-nbar [data-perdd] .rda-ddb').click();
    await n.locator('.rda-nbar [data-perdd] .rda-ddm button', { hasText: '12 meses móviles' }).click();
    let comparadas = 0;
    for (const it of L) {
      const c = n.locator(`.rda-nc[data-k="${it.id}"] .rda-nc-vn`);
      if (!(await c.count())) continue;
      comparadas++;
      await expect(c).toHaveText(valores[it.id]);
    }
    expect(comparadas).toBeGreaterThan(3);
  });

  test('«Ver detalle» abre la vista ampliada de Números (V10) con ese indicador en 12 meses móviles', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), mb = r.locator('[data-ese] .rda-kc2[data-k="mb"]');
    const it = lista('KAEL').find((x) => x.id === 'mb'); await expect(mb.locator('[data-v]')).toHaveText(fmtE(it.unidad, it.ult));
    const valor = (await mb.locator('[data-v]').innerText()).trim();
    await mb.locator('[data-vd]').click();
    const m = pane(page).locator('.rda-mdl');
    await expect(m).toBeVisible();
    await expect(m.locator('[data-mt]')).toHaveText(RN.CATALOGO.mb.nombre);
    await expect(m.locator('.rda-mvn')).toHaveText(valor);
    await page.keyboard.press('Escape');
    await expect(m).toHaveCount(0);
    // también con un indicador que no está en «Lo esencial» de Números (banco: margen neto vive en Resultados)
    await pane(page).locator('#rda .rda-fr button[data-t="SOLM"]').click();
    await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText('SOLM');
    await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Resumen' }).click();
    const ids = lista('SOLM').map((x) => x.id);
    expect(ids).toContain('roe'); expect(ids).not.toContain('mb');
    const k = pane(page).locator('[data-res] [data-ese] .rda-kc2[data-k="roe"]');
    await expect(k).toBeVisible();
    await k.locator('[data-vd]').click();
    await expect(pane(page).locator('.rda-mdl [data-mt]')).toHaveText(RN.CATALOGO.roe.nombre);
  });

  test('«Ver detalle» del PEG lleva a Valuación con el PEG elegido', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    const r = await resumen(page, 'KAEL');
    await r.locator('[data-ese] .rda-kc2[data-k="peg"] [data-vd]').click();
    await expect(pane(page).locator('.rda-it .rda-sw button.rda-on')).toHaveText('Valuación');
    await expect(pane(page).locator('[data-val] [data-vdd] .rda-ddb')).toContainText('PEG');
    await expect(pane(page).locator('.rda-mdl')).toHaveCount(0);
  });

  test('si Números ocultó esa gráfica con «Elegir gráficas», «Ver detalle» la vuelve a mostrar y abre igual', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page, { ls: { 'rda-num-ocultas': JSON.stringify({ mop: true }) } });
    const r = await resumen(page, 'KAEL');
    await r.locator('[data-ese] .rda-kc2[data-k="mop"] [data-vd]').click();
    await expect(pane(page).locator('.rda-mdl [data-mt]')).toHaveText(RN.CATALOGO.mop.nombre);
  });

  test('empresa sin estados financieros: Lo esencial dice FUENTE PENDIENTE y no inventa tarjetas', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page, { archivos: { 'historia-NOVA.json': undefined } });
    const r = await resumen(page, 'NOVA');
    await expect(r.locator('[data-ese]')).toContainText('FUENTE PENDIENTE');
    await expect(r.locator('[data-ese] .rda-kc2')).toHaveCount(0);
    await expect(px(r).locator('[data-px] svg')).toBeVisible();   // el precio no depende de los estados financieros
  });

  // El celular scrollea dentro del contenedor de Cartera (#cm-ov-body), no la página. Las tarjetas entran con una animación que se pausa fuera de pantalla (H.fxBind observa los bloques);
  // si esa pausa las dejara en opacidad 0, una captura entera, un lector de pantalla o quien salta de un golpe al final verían huecos.
  test('390: scrolleando el contenedor de Cartera hasta Lo esencial, TODAS las tarjetas terminan con opacidad 1 y a la vista', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    const r = await resumen(page, 'KAEL'), L = lista('KAEL'), cards = r.locator('[data-ese] .rda-kc2');
    await expect(cards).toHaveCount(L.length);
    const op = (loc) => loc.evaluate((el) => +getComputedStyle(el).opacity);
    const dentro = async (loc) => { const b = await loc.boundingBox(); return !!b && b.y >= -1 && b.y + Math.min(b.height, 200) <= 845 && b.x >= -1 && b.x + b.width <= 391; };
    // ninguna tarjeta queda invisible solo por estar fuera de pantalla (sin scrollear todavía)
    for (const it of L) await expect.poll(() => op(r.locator(`[data-ese] .rda-kc2[data-k="${it.id}"]`)), { message: 'sin scroll: ' + it.id }).toBe(1);
    // y al llevar cada una a la vista del contenedor que scrollea: opacidad 1 y dentro de la pantalla
    for (const it of L) {
      const k = r.locator(`[data-ese] .rda-kc2[data-k="${it.id}"]`);
      await k.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await expect.poll(() => op(k), { message: 'con scroll: ' + it.id }).toBe(1);
      await expect.poll(() => dentro(k), { message: 'a la vista: ' + it.id }).toBe(true);
      await expect(k.locator('[data-v]')).toHaveText(fmtE(it.unidad, it.ult));
    }
    // volver arriba tampoco las apaga
    await r.locator('[data-pxp]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    for (const it of L) await expect.poll(() => op(r.locator(`[data-ese] .rda-kc2[data-k="${it.id}"]`))).toBe(1);
  });

  test('el Sankey sigue debajo de Lo esencial (extra de la pestaña)', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 2000 });
    await abrir(page);
    const r = await resumen(page, 'KAEL');
    await expect(pane(page).locator('[data-pane] [data-sk]')).toBeVisible();
    const a = await r.locator('[data-ese]').boundingBox(), b = await pane(page).locator('[data-pane] [data-sk]').boundingBox();
    expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  });
});

test.describe('ficha v3 · Resumen: capturas (V12)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(180000); cmPage.on('dialog', (d) => d.accept()); });

  test('capturas (con RADAR_SHOTS): 1280 y 390, a mitad de animación y con un tramo medido, contra la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 1500 });
    await abrir(page);
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await expect(pane(page).locator('[data-res]')).toBeVisible();
    const r = pane(page).locator('[data-res]');
    await page.waitForTimeout(450);
    await r.screenshot({ path: path.join(SHOTS, 'v12-app-1280-resumen-media-animacion.png') });
    await page.waitForTimeout(3200);
    await r.screenshot({ path: path.join(SHOTS, 'v12-app-1280-resumen.png') });
    const hit = px(r).locator('[data-px] .rda-hit'), bb = await hit.boundingBox(), y = bb.y + bb.height / 2;
    await page.mouse.move(bb.x + bb.width * 0.35, y); await page.mouse.down(); await page.mouse.move(bb.x + bb.width * 0.72, y, { steps: 10 });
    await page.mouse.up(); await expect(px(r).locator('[data-pxmeas] > div')).toHaveCount(2);
    await page.mouse.move(bb.x + bb.width * 0.55, y); await page.waitForTimeout(500);
    await px(r).screenshot({ path: path.join(SHOTS, 'v12-app-1280-tramo-medido.png') });
    const dd = px(r).locator('[data-pxm]'); await dd.locator('.rda-ddb').click(); await page.waitForTimeout(350);
    await px(r).screenshot({ path: path.join(SHOTS, 'v12-app-1280-metricas.png') });
    await dd.locator('.rda-ddm button[data-k="k10"]').click(); await page.waitForTimeout(3000);
    await px(r).screenshot({ path: path.join(SHOTS, 'v12-app-1280-crecimiento-10000.png') });
    await page.setViewportSize({ width: 390, height: 3600 });   // alto para que el panel entre entero en la captura
    await page.waitForTimeout(600);
    await pane(page).locator('#rda .rda-fr button[data-t="NOVA"]').click(); await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await expect(pane(page).locator('[data-res]')).toBeVisible(); await page.waitForTimeout(3600);
    await r.screenshot({ path: path.join(SHOTS, 'v12-app-390-resumen.png') });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500);
    await r.locator('[data-ese] .rda-kc2[data-k="mop"]').evaluate((el) => el.scrollIntoView({ block: 'start' })); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(SHOTS, 'v12-app-390-esencial-scroll.png') });
    await page.setViewportSize({ width: 390, height: 3600 }); await page.waitForTimeout(400);
    if (MQ) {
      const abrirMQ = async (w, h) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h } }), m = await ctx.newPage();
        await m.goto('file:///' + MQ.replace(/\\/g, '/'));
        await m.waitForSelector('#A .fh');
        await m.locator('#A .it .sw button[data-k="res"]').click().catch(() => {});
        await m.locator('#A [data-pxp]').waitFor();
        return { ctx, m };
      };
      let { ctx, m } = await abrirMQ(1280, 1500);
      await m.waitForTimeout(450);
      await m.locator('#A [data-pxp]').screenshot({ path: path.join(SHOTS, 'v12-mq-1280-precio-media-animacion.png') });
      await m.waitForTimeout(3200);
      await m.locator('#A [data-pxp]').screenshot({ path: path.join(SHOTS, 'v12-mq-1280-precio.png') });
      const h = m.locator('#A [data-px] .hit'), b = await h.boundingBox(), yy = b.y + b.height / 2;
      await m.mouse.move(b.x + b.width * 0.35, yy); await m.mouse.down(); await m.mouse.move(b.x + b.width * 0.72, yy, { steps: 10 }); await m.mouse.up(); await m.waitForTimeout(400);
      await m.locator('#A [data-pxp]').screenshot({ path: path.join(SHOTS, 'v12-mq-1280-tramo-medido.png') });
      await m.locator('#A .kg').first().scrollIntoViewIfNeeded().catch(() => {});
      const ese = m.locator('#A .pn:has(.kc2)').first();
      await ese.screenshot({ path: path.join(SHOTS, 'v12-mq-1280-esencial.png') }).catch(() => {});
      await ctx.close();
      ({ ctx, m } = await abrirMQ(390, 900));
      await m.waitForTimeout(3600);
      await m.locator('#A [data-pxp]').screenshot({ path: path.join(SHOTS, 'v12-mq-390-precio.png') });
      await ctx.close();
    }
    await page.setViewportSize({ width: 1280, height: 1500 });
    await page.waitForTimeout(500);
    await r.locator('[data-ese]').screenshot({ path: path.join(SHOTS, 'v12-app-1280-esencial.png') });
  });
});
