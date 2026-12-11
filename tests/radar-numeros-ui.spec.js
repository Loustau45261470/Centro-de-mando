// Radar v3 · V9 y V10 · pestaña «Números»: sub-pestañas, periodicidad y tarjetas; V10: menú de tipo de gráfica, «Elegir gráficas» y vista ampliada (radar-numeros-ui.js + radar-a.css), con el Worker mockeado (page.route)
// y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, SOLM… ninguna es de la cartera real).
// Los esperados salen de RadarNumeros (serie / kStats / CATALOGO) en Node con los mismos datos: la pantalla solo dibuja lo que esa API entrega.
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
  for (const f of SCRIPTS) await page.addScriptTag({ path: path.join(RAIZ, f) });
  await page.addStyleTag({ path: path.join(RAIZ, 'radar-a.css') });
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
}
const pane = (page) => page.locator('#cov-pane-radar');
const emp = (T) => D.config().empresas.find((e) => e.ticker === T);
const ctxDe = (T, kpis) => ({ emp: emp(T), kpis: kpis || D.kpis(T), manual: D.manual() });
const serie = (T, id, per, historia) => RN.serie(historia || D.historia(T), id, per, ctxDe(T));
// Elige la empresa, abre la pestaña Números y devuelve el panel.
async function numeros(page, T) {
  await pane(page).locator(`#rda .rda-fr button[data-t="${T}"]`).click();
  await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText(T);
  await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Números' }).click();
  const n = pane(page).locator('[data-num]');
  await expect(n).toBeVisible();
  return n;
}
const sub = (n, txt) => n.locator('.rda-nbar .rda-sw button', { hasText: txt });
const per = async (n, txt) => { await n.locator('.rda-nbar [data-perdd] .rda-ddb').click(); await n.locator('.rda-nbar [data-perdd] .rda-ddm button', { hasText: txt }).click(); };
const card = (n, id) => n.locator(`.rda-nc[data-k="${id}"]`);
const idsDe = (T, subId, perId = 'q', historia) => {
  const banco = RN.serie(historia || D.historia(T), 'dn', 'q', ctxDe(T)).na === true;
  return Object.values(RN.CATALOGO).filter((c) => (c.sub.includes(subId) || (banco && subId === 'ese' && c.id === 'roe')) && !(c.solo && c.solo !== perId))
    .filter((c) => !serie(T, c.id, perId, historia).na).map((c) => c.id);
};

// ── formato esperado (el mismo de la pantalla) ──
const nf = (v, d = 1) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sg = (v) => (v < 0 ? '−' : '');
const P = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v)) + '%';
const miles = (v) => sg(v) + 'US$ ' + nf(Math.abs(v) / 1e9, Math.abs(v) / 1e9 >= 100 ? 0 : 1) + ' mil M';
const clsDe = (x, bueno) => (x === null || x === undefined ? 'rda-fl' : x * bueno > 0 ? 'rda-up' : x * bueno < 0 ? 'rda-dn' : 'rda-fl');
const cols = (page, loc) => loc.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
async function foto(loc, nombre, espera = 450) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.page().waitForTimeout(espera);
  await loc.screenshot({ path: path.join(SHOTS, nombre + '.png') });
}

test.describe('ficha v3 · Números: sub-pestañas y tarjetas (V9)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('KAEL: sub-pestañas, Lo esencial = las tarjetas del catálogo, grilla de 3 columnas y sin errores', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    await expect(n.locator('.rda-nbar .rda-sw button')).toHaveText(['Lo esencial', 'Resultados', 'Balance', 'Flujo de caja', 'Segmentos y KPIs', 'Ratios']);
    await expect(sub(n, 'Segmentos y KPIs')).toBeDisabled();
    await expect(n.locator('.rda-nbar .rda-sw button.rda-on')).toHaveText('Lo esencial');
    const ids = idsDe('KAEL', 'ese');
    expect(ids.length).toBeGreaterThan(5);
    await expect(n.locator('.rda-nc')).toHaveCount(ids.length);
    await expect(n.locator('.rda-nc .rda-nc-h b')).toHaveText(ids.map((id) => RN.CATALOGO[id].nombre));
    expect(await cols(page, n.locator('.rda-ng'))).toBe(3);
    // cada tarjeta trae su número, su comparación, su gráfico y su frase
    for (const id of ids) {
      const c = card(n, id);
      await expect(c.locator('.rda-nc-v')).toBeVisible();
      await expect(c.locator('.rda-nc-d')).toContainText('vs año anterior');
      await expect(c.locator('.rda-nch svg')).toBeVisible();
      await expect(c.locator('.rda-nc-f')).not.toBeEmpty();
    }
    // la grilla deja el slot de la tabla (V11) y el de los controles (V10)
    await expect(n.locator('[data-tbl]')).toHaveCount(1);
    expect(errores).toEqual([]);
  });

  test('números, deltas y colores salen de serie()/kStats(); el color sigue el sentido del indicador (bajar deuda es verde)', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    // Ventas (monto): último valor, vs año anterior, compuesto y cambio total
    const sv = serie('KAEL', 'ven', 'q'), k = RN.kStats(sv, RN.CATALOGO), c = card(n, 'ven');
    await expect(c.locator('.rda-nc-v')).toContainText(miles(k.ult));
    await expect(c.locator('.rda-nc-v small')).toHaveText(sv.labs[sv.labs.length - 1]);
    await expect(c.locator('.rda-nc-d [data-d="ant"] b')).toHaveText(k.txtDelta);
    await expect(c.locator('.rda-nc-d [data-d="ant"] b')).toHaveClass(/rda-up/);
    await expect(c.locator('.rda-nc-d [data-d="cagr"] b')).toHaveText(P(k.cagr));
    await expect(c.locator('.rda-nc-d [data-d="tot"] b')).toHaveText(P(k.total));
    // un margen (puntos): sin compuesto
    const sm = serie('KAEL', 'mb', 'q'), km = RN.kStats(sm, RN.CATALOGO);
    await expect(card(n, 'mb').locator('.rda-nc-v')).toContainText(nf(km.ult) + '%');
    await expect(card(n, 'mb').locator('.rda-nc-d [data-d="ant"] b')).toHaveText(km.txtDelta);
    await expect(card(n, 'mb').locator('.rda-nc-d [data-d="cagr"]')).toHaveCount(0);
    // deuda neta / EBITDA: baja = mejora → verde aunque el número sea negativo
    const sd = serie('KAEL', 'dne', 'q'), kd = RN.kStats(sd, RN.CATALOGO);
    expect(kd.vsAnt).toBeLessThan(0); expect(kd.sentido).toBe('up');
    await expect(card(n, 'dne').locator('.rda-nc-d [data-d="ant"] b')).toHaveText(kd.txtDelta);
    await expect(card(n, 'dne').locator('.rda-nc-d [data-d="ant"] b')).toHaveClass(/rda-up/);
    // brecha contable vs ajustada (Resultados): sube = empeora → rojo
    await sub(n, 'Resultados').click();
    const sg2 = serie('KAEL', 'gap', 'q'), kg = RN.kStats(sg2, RN.CATALOGO);
    expect(kg.vsAnt).toBeGreaterThan(0); expect(kg.sentido).toBe('dn');
    await expect(card(n, 'gap').locator('.rda-nc-d [data-d="ant"] b')).toHaveClass(/rda-dn/);
    await expect(card(n, 'gap').locator('.rda-nc-d [data-d="tot"] b')).toHaveClass(new RegExp(clsDe(kg.total, -1)));
    // dos series (ganancia por acción): el número es el de la primera y la leyenda nombra las dos
    const se = serie('KAEL', 'eps', 'q');
    await expect(card(n, 'eps').locator('.rda-lgd span')).toHaveText(se.names);
    await expect(card(n, 'eps').locator('.rda-nc-v')).toContainText(nf(se.vals[0][se.vals[0].length - 1], 2));
  });

  test('barras: una por período con dato (el faltante no se dibuja), la última resaltada; con gráfico de línea para los porcentajes', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    const h = D.historia('KAEL'); const filas = h.trimestres.slice().sort((a, b) => (a.fin < b.fin ? -1 : 1));
    filas[filas.length - 3].ingresos = null;
    await abrir(page, { archivos: { 'historia-KAEL.json': h } });
    const n = await numeros(page, 'KAEL');
    const sv = serie('KAEL', 'ven', 'q', h), validos = sv.vals[0].filter((v) => v !== null).length;
    expect(validos).toBe(sv.vals[0].length - 1);
    const c = card(n, 'ven');
    await expect(c.locator('svg rect.rda-nb')).toHaveCount(validos);
    await expect(c.locator('svg rect.rda-nb.rda-nb-last')).toHaveCount(1);
    // el período sin dato lo dice el tooltip
    const i = sv.vals[0].length - 3, box = await c.locator('svg').first().evaluate((s) => { const r = s.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, vw: +s.dataset.w, pl: +s.dataset.pl, pr: +s.dataset.pr, n: +s.dataset.n }; });
    await c.locator('svg').first().scrollIntoViewIfNeeded();
    const x = box.l + (box.pl + (box.vw - box.pl - box.pr) * (i + 0.5) / box.n) * box.w / box.vw;
    const b2 = await c.locator('svg').first().boundingBox();
    await page.mouse.move(x, b2.y + b2.height / 2);
    const tip = c.locator('.rda-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(sv.meta[i].t);
    await expect(tip).toContainText('sin dato');
    // porcentaje → línea (con su trazo que se dibuja y un punto por dato)
    const sm = serie('KAEL', 'mb', 'q', h), cm = card(n, 'mb');
    await expect(cm.locator('svg path.rda-draw')).toHaveCount(1);
    await expect(cm.locator('svg circle')).toHaveCount(sm.vals[0].filter((v) => v !== null).length);
  });

  test('tooltip: período, cierre, valor y comparaciones (trimestral e interanual) del período señalado', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const sv = serie('KAEL', 'ven', 'q'), c = card(n, 'ven'), N = sv.labs.length, i = N - 2;
    await c.locator('svg').first().scrollIntoViewIfNeeded();
    const box = await c.locator('svg').first().evaluate((s) => { const r = s.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, vw: +s.dataset.w, pl: +s.dataset.pl, pr: +s.dataset.pr, n: +s.dataset.n }; });
    expect(box.n).toBe(N);
    await page.mouse.move(box.l + (box.pl + (box.vw - box.pl - box.pr) * (i + 0.5) / box.n) * box.w / box.vw, box.t + box.h / 2);
    const tip = c.locator('.rda-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(sv.meta[i].t + ' · cierre el ' + sv.meta[i].c);
    await expect(tip).toContainText(miles(sv.vals[0][i]));
    await expect(tip).toContainText('Trimestral vs ' + sv.labs[i - 1] + ' ' + P((sv.vals[0][i] / sv.vals[0][i - 1] - 1) * 100));
    await expect(tip).toContainText('Interanual vs ' + sv.labs[i - 4] + ' ' + P((sv.vals[0][i] / sv.vals[0][i - 4] - 1) * 100));
    await expect(tip).toContainText('miles de millones');
    await expect(c.locator('svg .rda-hov')).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(tip).toBeHidden();
  });

  test('periodicidad: Anual y 12 meses móviles cambian las barras, el rango y el número; los períodos son los de serie()', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const rango = (s) => s.labs[0].replace('12M ', '') + ' a ' + s.labs[s.labs.length - 1].replace('12M ', '');
    await expect(n.locator('.rda-nbar .rda-hint')).toHaveText(rango(serie('KAEL', 'ven', 'q')));
    await per(n, 'Anual');
    const sa = serie('KAEL', 'ven', 'a'), ka = RN.kStats(sa, RN.CATALOGO);
    await expect(n.locator('.rda-nbar .rda-hint')).toHaveText(rango(sa));
    await expect(card(n, 'ven').locator('svg rect.rda-nb')).toHaveCount(sa.labs.length);
    await expect(card(n, 'ven').locator('.rda-nc-v small')).toHaveText(sa.labs[sa.labs.length - 1]);
    await expect(card(n, 'ven').locator('.rda-nc-d [data-d="ant"] b')).toHaveText(ka.txtDelta);
    await per(n, '12 meses');
    const st = serie('KAEL', 'ven', 'ttm'), kt = RN.kStats(st, RN.CATALOGO);
    await expect(n.locator('.rda-nbar .rda-hint')).toHaveText(rango(st));
    await expect(card(n, 'ven').locator('.rda-nc-v small')).toHaveText(st.labs[st.labs.length - 1]);
    await expect(card(n, 'ven').locator('.rda-nc-d [data-d="ant"] b')).toHaveText(kt.txtDelta);
    // «crecimiento trimestral» solo existe por trimestre: en Resultados desaparece con Anual
    await sub(n, 'Resultados').click();
    await expect(card(n, 'crecq')).toHaveCount(0);
    await per(n, 'Trimestral');
    await expect(card(n, 'crecq')).toHaveCount(1);
  });

  test('sub-pestañas: Resultados, Balance, Flujo de caja y Ratios muestran las tarjetas de su grupo; lo que no se puede medir va con FUENTE PENDIENTE y su motivo', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'ORBX');
    for (const [txt, id] of [['Resultados', 'res'], ['Balance', 'bal'], ['Flujo de caja', 'cf'], ['Ratios', 'rat']]) {
      await sub(n, txt).click();
      await expect(n.locator('.rda-nbar .rda-sw button.rda-on')).toHaveText(txt);
      const ids = idsDe('ORBX', id);
      await expect(n.locator('.rda-nc')).toHaveCount(ids.length);
      await expect(n.locator('.rda-nc .rda-nc-h b')).toHaveText(ids.map((x) => RN.CATALOGO[x].nombre));
    }
    // Ratios (ORBX no tiene WACC cargado): ROIC vs costo del capital → tarjeta con el motivo, sin gráfico
    const sw = serie('ORBX', 'roicw', 'q'); expect(sw.pend).toBeTruthy();
    const c = card(n, 'roicw');
    await expect(c.locator('.rda-tag')).toHaveText('FUENTE PENDIENTE');
    await expect(c.locator('.rda-nc-pend')).toContainText(sw.pend);
    await expect(c.locator('svg')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('banco (SOLM): Lo esencial trae el ROE y deja afuera lo que no aplica a bancos', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'SOLM');
    const ids = idsDe('SOLM', 'ese');
    expect(ids).toContain('roe'); expect(ids).not.toContain('dn'); expect(ids).not.toContain('roic');
    await expect(n.locator('.rda-nc .rda-nc-h b')).toHaveText(ids.map((x) => RN.CATALOGO[x].nombre));
    await expect(card(n, 'dn')).toHaveCount(0);
  });

  test('menos de 13 trimestres (VTRA): dibuja los que hay y dice desde cuándo', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'VTRA');
    const sv = serie('VTRA', 'ven', 'q');
    expect(sv.labs.length).toBeLessThan(13);
    await expect(card(n, 'ven').locator('svg rect.rda-nb')).toHaveCount(sv.vals[0].filter((v) => v !== null).length);
    await expect(n.locator('.rda-nbar .rda-hint')).toContainText(sv.labs[0]);
  });

  test('sin historia todavía: aviso honesto y ninguna tarjeta inventada', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page, { archivos: { 'historia-KAEL.json': undefined } });
    const n = await numeros(page, 'KAEL');
    await expect(n.locator('[data-pend]')).toContainText('estados financieros');
    await expect(n.locator('.rda-nc')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('390: una columna, sin desborde horizontal; las sub-pestañas se deslizan y el tooltip entra en la tarjeta', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 1700 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    expect(await cols(page, n.locator('.rda-ng'))).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const ids = idsDe('KAEL', 'ese');
    await expect(n.locator('.rda-nc')).toHaveCount(ids.length);
    const c = card(n, 'ven'), svg = c.locator('svg').first();
    await svg.scrollIntoViewIfNeeded();
    const cb = await c.boundingBox(), b = await svg.boundingBox();
    await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2);
    const tip = c.locator('.rda-tip');
    await expect(tip).toBeVisible();
    const tb = await tip.boundingBox();
    expect(tb.x).toBeGreaterThanOrEqual(cb.x - 1); expect(tb.x + tb.width).toBeLessThanOrEqual(cb.x + cb.width + 1);
    // a 390 el selector de sub-pestañas no ensancha la página
    const sc = await n.locator('.rda-nbar .rda-sw').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    expect(sc.cw).toBeLessThanOrEqual(390);
  });

  test('prefers-reduced-motion: las barras no crecen y el número aparece de una vez', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const c = card(n, 'ven'), k = RN.kStats(serie('KAEL', 'ven', 'q'), RN.CATALOGO);
    await expect(c.locator('.rda-nc-v')).toContainText(miles(k.ult), { timeout: 600 });
    expect(await c.locator('rect.rda-nb').first().evaluate((r) => getComputedStyle(r).animationName)).toBe('none');
    expect(await c.evaluate((el) => getComputedStyle(el, '::before').animationName)).toBe('none');
  });

  test('capturas (con RADAR_SHOTS): 1280 y 390, con tooltip y a mitad de animación, contra la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 2300 });
    await abrir(page);
    let n = await numeros(page, 'KAEL');
    await page.waitForTimeout(3000);
    await sub(n, 'Balance').click();
    await foto(n, 'v9-app-1280-media-animacion', 90);
    await sub(n, 'Lo esencial').click();
    await page.waitForTimeout(3800);
    await foto(n, 'v9-app-1280-reposo', 100);
    const c = card(n, 'ven'), svg = c.locator('svg').first();
    await svg.scrollIntoViewIfNeeded();
    const b = await svg.boundingBox();
    await page.mouse.move(b.x + b.width * 0.82, b.y + b.height * 0.55);
    await foto(c, 'v9-app-1280-tooltip', 350);
    await page.mouse.move(5, 5);
    await sub(n, 'Resultados').click(); await foto(n, 'v9-app-1280-resultados', 3000);
    await sub(n, 'Ratios').click(); await foto(n, 'v9-app-1280-ratios', 3000);
    await page.setViewportSize({ width: 390, height: 3400 });
    n = await numeros(page, 'KAEL');
    await sub(n, 'Lo esencial').click();
    await foto(n, 'v9-app-390-reposo', 3500);
    const c2 = card(n, 'ven'), s2 = c2.locator('svg').first();
    await s2.scrollIntoViewIfNeeded();
    const b2 = await s2.boundingBox();
    await page.mouse.move(b2.x + b2.width * 0.7, b2.y + b2.height * 0.5);
    await foto(c2, 'v9-app-390-tooltip', 350);
    if (MQ) {
      const abrirMQ = async (w, h) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h } }), m = await ctx.newPage();
        await m.goto('file:///' + MQ.replace(/\\/g, '/'));
        await m.waitForSelector('#A .fh');
        await m.locator('#A .it .sw button[data-k="num"]').click();
        const nm = m.locator('#A [data-num]'); await nm.waitFor();
        return { ctx, m, nm };
      };
      let { ctx, m, nm } = await abrirMQ(1280, 2300);
      await m.waitForTimeout(3500); await m.locator('#A [data-num] .nbar .sw button[data-k="bal"]').click();
      await m.waitForTimeout(90); await nm.screenshot({ path: path.join(SHOTS, 'v9-mq-1280-media-animacion.png') });
      await m.locator('#A [data-num] .nbar .sw button[data-k="ese"]').click();
      await m.waitForTimeout(3800); await nm.screenshot({ path: path.join(SHOTS, 'v9-mq-1280-reposo.png') });
      const ch = m.locator('#A [data-num] .nc .ch svg').first(); await ch.scrollIntoViewIfNeeded();
      const q = await ch.boundingBox(); await m.mouse.move(q.x + q.width * 0.82, q.y + q.height * 0.55); await m.waitForTimeout(350);
      await m.locator('#A [data-num] .nc').first().screenshot({ path: path.join(SHOTS, 'v9-mq-1280-tooltip.png') });
      await ctx.close();
      ({ ctx, m, nm } = await abrirMQ(390, 3400));
      await m.waitForTimeout(3800); await nm.screenshot({ path: path.join(SHOTS, 'v9-mq-390-reposo.png') });
      await ctx.close();
    }
  });
});

// ═════════ V10 · tipo de gráfica, «Elegir gráficas» y vista ampliada ═════════
const vis = (n) => n.locator('.rda-nc:not(.rda-nc-off)');
const menu = (n, id) => card(n, id).locator('.rda-ncm');
async function abrirMenu(n, id) { await card(n, id).locator('[data-menu]').click(); await expect(menu(n, id)).toBeVisible(); }
async function elegirTipo(n, id, txt) { await abrirMenu(n, id); await menu(n, id).locator('button', { hasText: txt }).click(); await expect(menu(n, id)).toBeHidden(); }
// Marca los nodos de las tarjetas: si después de una acción siguen marcadas, no se volvió a pintar la grilla (no hay salto ni se reinician las animaciones).
const marcar = (n) => n.evaluate((el) => el.querySelectorAll('.rda-nc').forEach((c) => { c._marca = 1; }));
const marcadas = (n) => n.evaluate((el) => [...el.querySelectorAll('.rda-nc')].filter((c) => c._marca).length);
const pos = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), w: Math.round(r.width) }; });
const modal = (page) => page.locator('#rda .rda-mdl');

test.describe('ficha v3 · Números: tipo de gráfica, Elegir gráficas y vista ampliada (V10)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('menú «···»: Barras, Línea, Área, Apiladas, Composición y Ocultar; Apiladas y Composición apagadas con motivo si hay una sola serie', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    await abrirMenu(n, 'ven');
    const m = menu(n, 'ven');
    await expect(m.locator('button')).toHaveText([/Barras/, /Línea/, /Área/, /Apiladas/, /Composición/, /Ocultar gráfica/]);
    await expect(m.locator('button[data-ct="stack"]')).toBeDisabled();
    await expect(m.locator('button[data-ct="comp"]')).toBeDisabled();
    await expect(m.locator('button[data-ct="stack"]')).toContainText('Solo con varias series');
    await expect(m.locator('button[data-ct="comp"]')).toHaveAttribute('title', 'Solo con varias series');
    // un clic afuera y Esc lo cierran
    await page.mouse.click(5, 5); await expect(m).toBeHidden();
    await abrirMenu(n, 'ven'); await page.keyboard.press('Escape'); await expect(m).toBeHidden();
    await expect(pane(page)).toBeVisible();   // el Esc cerró solo el menú, no la ventana de Cartera
    // con varias series (ganancia por acción: ajustada y contable) sí se ofrecen
    await sub(n, 'Resultados').click();
    expect(serie('KAEL', 'eps', 'q').vals.length).toBe(2);
    await abrirMenu(n, 'eps');
    await expect(menu(n, 'eps').locator('button[data-ct="stack"]')).toBeEnabled();
    await expect(menu(n, 'eps').locator('button[data-ct="comp"]')).toBeEnabled();
    expect(errores).toEqual([]);
  });

  test('cada tipo dibuja lo suyo, se recuerda (rda-num-tipo) y elegirlo otra vez vuelve al de siempre; la grilla no se repinta', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    await marcar(n);
    const total = await n.locator('.rda-nc').count();
    const sv = serie('KAEL', 'ven', 'q'), validos = sv.vals[0].filter((v) => v !== null).length, c = card(n, 'ven');
    await expect(c.locator('svg rect.rda-nb')).toHaveCount(validos);
    await elegirTipo(n, 'ven', 'Línea');
    await expect(c.locator('.rda-nch')).toHaveAttribute('data-tipo', 'line');
    await expect(c.locator('svg path.rda-draw')).toHaveCount(1); await expect(c.locator('svg rect.rda-nb')).toHaveCount(0);
    await expect(c.locator('svg circle')).toHaveCount(validos);
    await elegirTipo(n, 'ven', 'Área');
    await expect(c.locator('.rda-nch')).toHaveAttribute('data-tipo', 'area');
    await expect(c.locator('svg path.rda-area')).toHaveCount(1); await expect(c.locator('svg path.rda-draw')).toHaveCount(1);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rda-num-tipo')))).toEqual({ ven: 'area' });
    // un porcentaje que va en línea pasa a barras
    await elegirTipo(n, 'mb', 'Barras');
    await expect(card(n, 'mb').locator('svg rect.rda-nb')).toHaveCount(serie('KAEL', 'mb', 'q').vals[0].filter((v) => v !== null).length);
    // apiladas y composición (dos series)
    await sub(n, 'Resultados').click();
    const se = serie('KAEL', 'eps', 'q'), ce = card(n, 'eps');
    await elegirTipo(n, 'eps', 'Apiladas');
    await expect(ce.locator('svg rect.rda-nb')).toHaveCount(se.vals.flat().filter((v) => v !== null && v > 0).length);
    await elegirTipo(n, 'eps', 'Composición');
    await expect(ce.locator('svg path.rda-cp')).toHaveCount(2);
    await expect(ce.locator('svg')).toContainText(se.labs[se.labs.length - 1]);
    // elegir otra vez el mismo tipo → el de siempre (líneas para dos series)
    await elegirTipo(n, 'eps', 'Composición');
    await expect(ce.locator('.rda-nch')).toHaveAttribute('data-tipo', 'line');
    await expect(ce.locator('svg path.rda-draw')).toHaveCount(2);
    // el tipo elegido se conserva al cambiar de sub-pestaña y volver
    await sub(n, 'Lo esencial').click();
    await expect(card(n, 'ven').locator('.rda-nch')).toHaveAttribute('data-tipo', 'area');
    expect(await n.locator('.rda-nc').count()).toBeGreaterThan(0); expect(total).toBeGreaterThan(0);
  });

  test('Ocultar gráfica: la tarjeta queda con su número y su frase, vuelve con el menú, y nada se repinta ni se corre de columna', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const antes = await Promise.all(['ven', 'crec', 'mb', 'mop'].map((id) => pos(card(n, id))));
    await marcar(n);
    const total = await n.locator('.rda-nc').count();
    await elegirTipo(n, 'crec', 'Ocultar gráfica');
    await expect(card(n, 'crec').locator('.rda-nch')).toBeHidden();
    await expect(card(n, 'crec').locator('.rda-nc-v')).toBeVisible();
    await expect(card(n, 'crec').locator('.rda-nc-f')).toBeVisible();
    expect(await marcadas(n)).toBe(total);
    const despues = await Promise.all(['ven', 'crec', 'mb', 'mop'].map((id) => pos(card(n, id))));
    expect(despues).toEqual(antes);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rda-num-tipo')))).toEqual({ crec: 'hide' });
    await abrirMenu(n, 'crec');
    await expect(menu(n, 'crec').locator('button[data-ct="hide"]')).toHaveClass(/rda-on/);
    await menu(n, 'crec').locator('button[data-ct="hide"]').click();
    await expect(card(n, 'crec').locator('.rda-nch svg')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('rda-num-tipo'))).toBe('{}');
  });

  test('«Elegir gráficas»: casillas chicas a la DERECHA, sacan y ponen la tarjeta en su lugar, se recuerdan y no repintan la grilla', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const ids = idsDe('KAEL', 'ese');
    await n.locator('[data-pickb]').click();
    const pick = n.locator('.rda-pick');
    await expect(pick).toBeVisible();
    await expect(pick.locator('label')).toHaveText(ids.map((x) => RN.CATALOGO[x].nombre));
    await expect(pick.locator('input:checked')).toHaveCount(ids.length);
    // casilla chica y al final de la fila, a la derecha del texto
    const fila = await pick.locator('label').first().evaluate((l) => { const lr = l.getBoundingClientRect(), ir = l.querySelector('input').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(l.firstChild); const tr = r.getBoundingClientRect(); return { lr: lr.right, il: ir.left, ir: ir.right, w: ir.width, tr: tr.right }; });
    expect(fila.w).toBeLessThanOrEqual(18);
    expect(fila.il).toBeGreaterThan(fila.tr);
    expect(fila.lr - fila.ir).toBeLessThanOrEqual(12);
    await marcar(n);
    const antes = await Promise.all(['ven', 'mop'].map((id) => pos(card(n, id))));
    await pick.locator('label', { hasText: 'Margen bruto' }).locator('input').uncheck();
    await expect(card(n, 'mb')).toBeHidden();
    await expect(vis(n)).toHaveCount(ids.length - 1);
    await expect(n.locator('[data-offn]')).toHaveText(/1 gráfica oculta/);
    await expect(pick).toBeVisible();   // el selector sigue abierto: no se repintó la barra
    expect(await marcadas(n)).toBe(ids.length);
    expect(await pos(card(n, 'ven'))).toEqual(antes[0]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rda-num-ocultas')))).toEqual({ mb: true });
    await pick.locator('label', { hasText: 'Margen bruto' }).locator('input').check();
    await expect(card(n, 'mb')).toBeVisible();
    await expect(n.locator('[data-offn]')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('rda-num-ocultas'))).toBe('{}');
    // un clic afuera y Esc lo cierran
    await page.mouse.click(5, 5); await expect(pick).toBeHidden();
    await n.locator('[data-pickb]').click(); await expect(pick).toBeVisible(); await page.keyboard.press('Escape'); await expect(pick).toBeHidden();
  });

  test('lo elegido se recuerda entre visitas: tipo y gráficas ocultas se leen de rda-num-* al abrir el Radar', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.evaluate(() => { localStorage.setItem('rda-num-tipo', JSON.stringify({ ven: 'area', mb: 'hide', eps: 'zzz' })); localStorage.setItem('rda-num-ocultas', JSON.stringify({ mop: true })); });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    await expect(card(n, 'ven').locator('svg path.rda-area')).toHaveCount(1);
    await expect(card(n, 'mb').locator('.rda-nch')).toBeHidden();
    await expect(card(n, 'mop')).toBeHidden();
    await n.locator('[data-pickb]').click();
    await expect(n.locator('.rda-pick label', { hasText: 'Margen operativo' }).locator('input')).not.toBeChecked();
  });

  test('vista ampliada: «n de N», respeta el tipo elegido, las flechas navegan, Esc cierra y el foco vuelve al botón; salta las gráficas ocultas', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const ids = idsDe('KAEL', 'ese');
    await elegirTipo(n, 'ven', 'Línea');
    await n.locator('[data-pickb]').click();
    await n.locator('.rda-pick label', { hasText: 'Crecimiento de ingresos a/a' }).locator('input').uncheck();
    await page.mouse.click(5, 5);
    const lista = ids.filter((x) => x !== 'crec'), N = lista.length;
    await card(n, 'ven').locator('[data-exp]').click();
    const m = modal(page);
    await expect(m).toBeVisible();
    await expect(m.locator('[data-mn]')).toHaveText('1 de ' + N);
    await expect(m.locator('[data-mt]')).toHaveText(RN.CATALOGO.ven.nombre);
    await expect(m.locator('.rda-mch')).toHaveAttribute('data-tipo', 'line');
    const sv = serie('KAEL', 'ven', 'q'), k = RN.kStats(sv, RN.CATALOGO);
    await expect(m.locator('.rda-mch svg path.rda-draw')).toHaveCount(1);
    await expect(m.locator('.rda-mch svg rect.rda-nb')).toHaveCount(0);
    await expect(m.locator('.rda-mvn')).toHaveText(miles(k.ult));
    await expect(m.locator('.rda-wm')).toHaveText('CENTRO DE MANDO · RADAR');
    await expect(m.getByRole('button', { name: 'Copiar' })).toBeVisible(); await expect(m.getByRole('button', { name: 'Exportar' })).toBeVisible();
    // gráfico grande: rotula todos los períodos y el tooltip funciona
    await expect(m.locator('.rda-mch svg')).toHaveAttribute('data-h', '320');
    const b = await m.locator('.rda-mch svg').boundingBox();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
    await expect(m.locator('.rda-mch .rda-tip')).toBeVisible();
    await page.mouse.move(5, 5);
    // flechas: el siguiente salta «Crecimiento de ingresos a/a» (oculta)
    await page.keyboard.press('ArrowRight');
    await expect(m.locator('[data-mn]')).toHaveText('2 de ' + N);
    await expect(m.locator('[data-mt]')).toHaveText(RN.CATALOGO[lista[1]].nombre);
    await expect(m.locator('.rda-mch')).toHaveAttribute('data-tipo', RN.CATALOGO[lista[1]].unidad === '%' ? 'line' : 'bar');
    await page.keyboard.press('ArrowLeft');
    await expect(m.locator('[data-mn]')).toHaveText('1 de ' + N);
    await page.keyboard.press('ArrowLeft');   // da la vuelta
    await expect(m.locator('[data-mn]')).toHaveText(N + ' de ' + N);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(m).toHaveCount(0);
    await expect(card(n, 'ven').locator('[data-exp]')).toBeFocused();
    // el botón ✕ y un clic afuera también cierran
    await card(n, 'ven').locator('[data-exp]').click(); await m.locator('[data-mx]').click(); await expect(m).toHaveCount(0);
    await card(n, 'ven').locator('[data-exp]').click(); await m.click({ position: { x: 4, y: 300 } }); await expect(m).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('vista ampliada: Composición y Apiladas se respetan con varias series; Copiar y Exportar; la periodicidad se cambia adentro', async ({ cmPage: page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    await sub(n, 'Resultados').click();
    const se = serie('KAEL', 'eps', 'q');
    await elegirTipo(n, 'eps', 'Composición');
    await card(n, 'eps').locator('[data-exp]').click();
    const m = modal(page);
    await expect(m.locator('.rda-mch')).toHaveAttribute('data-tipo', 'comp');
    await expect(m.locator('.rda-mch svg path.rda-cp')).toHaveCount(2);
    await expect(m.locator('.rda-lgd span')).toHaveText(se.names);
    await m.locator('[data-mx]').click();
    await elegirTipo(n, 'eps', 'Apiladas');
    await card(n, 'eps').locator('[data-exp]').click();
    await expect(m.locator('.rda-mch')).toHaveAttribute('data-tipo', 'stack');
    await expect(m.locator('.rda-mch svg rect.rda-nb')).toHaveCount(se.vals.flat().filter((v) => v !== null && v > 0).length);
    // Copiar
    await m.getByRole('button', { name: 'Copiar' }).click();
    await expect(page.locator('#rda-toast')).toBeVisible();
    const txt = await page.evaluate(() => navigator.clipboard.readText().catch(() => null));
    if (txt !== null) { expect(txt.split('\n')[0]).toContain('Período'); expect(txt.split('\n').length).toBe(se.labs.length + 1); expect(txt).toContain(se.labs[0]); }
    // Exportar
    const [dl] = await Promise.all([page.waitForEvent('download'), m.getByRole('button', { name: 'Exportar' }).click()]);
    expect(dl.suggestedFilename()).toBe('eps-KAEL.svg');
    const svg = fs.readFileSync(await dl.path(), 'utf8');
    expect(svg).toContain('CENTRO DE MANDO · RADAR'); expect(svg).not.toContain('rda-hit');
    // periodicidad dentro de la ampliada
    await m.locator('[data-mper] .rda-ddb').click();
    await m.locator('[data-mper] .rda-ddm button', { hasText: 'Anual' }).click();
    const sa = serie('KAEL', 'eps', 'a');
    await expect(m.locator('.rda-mch')).toHaveAttribute('data-tipo', 'stack');
    await expect(m.locator('.rda-mch svg')).toHaveAttribute('data-n', String(sa.labs.length));
    await expect(n.locator('.rda-nbar [data-perdd] .rda-ddb')).toContainText('Anual');
    await page.keyboard.press('Escape');
    await expect(m).toHaveCount(0);
  });

  test('390: el menú, «Elegir gráficas» y la vista ampliada caben en la pantalla', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 1100 });
    await abrir(page);
    const n = await numeros(page, 'KAEL');
    const c = card(n, 'ven'); await c.scrollIntoViewIfNeeded();
    await abrirMenu(n, 'ven');
    const mb = await menu(n, 'ven').boundingBox();
    expect(mb.x).toBeGreaterThanOrEqual(0); expect(mb.x + mb.width).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');
    await n.locator('[data-pickb]').scrollIntoViewIfNeeded(); await n.locator('[data-pickb]').click();
    const pb = await n.locator('.rda-pick').boundingBox();
    expect(pb.x).toBeGreaterThanOrEqual(0); expect(pb.x + pb.width).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');
    await c.locator('[data-exp]').scrollIntoViewIfNeeded(); await c.locator('[data-exp]').click();
    const m = modal(page);
    await expect(m).toBeVisible();
    const ap = await m.locator('.rda-ap').boundingBox();
    expect(ap.x).toBeGreaterThanOrEqual(0); expect(ap.x + ap.width).toBeLessThanOrEqual(390);
    expect(await m.locator('.rda-ap').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(m.locator('.rda-mch svg')).toBeVisible();
    const sb = await m.locator('.rda-mch svg').boundingBox();
    expect(sb.x + sb.width).toBeLessThanOrEqual(390);
    for (const b of ['Copiar', 'Exportar']) { const r = await m.getByRole('button', { name: b }).boundingBox(); expect(r.x + r.width).toBeLessThanOrEqual(390); }
  });

  test('capturas V10 (con RADAR_SHOTS): menú abierto, Elegir gráficas, ampliada a 1280 y a 390 y una a mitad de animación, contra la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 1400 });
    await abrir(page);
    let n = await numeros(page, 'KAEL');
    await page.waitForTimeout(3500);
    await sub(n, 'Resultados').click(); await page.waitForTimeout(3000);
    await abrirMenu(n, 'eps'); await foto(n, 'v10-app-1280-menu', 400);
    await menu(n, 'eps').locator('button', { hasText: 'Composición' }).click();
    await page.waitForTimeout(150); await foto(card(n, 'eps'), 'v10-app-1280-media-animacion-tipo', 10);
    await page.waitForTimeout(1500);
    await sub(n, 'Lo esencial').click(); await page.waitForTimeout(2500);
    await n.locator('[data-pickb]').click(); await foto(n, 'v10-app-1280-elegir', 400);
    await page.mouse.click(5, 5);
    await elegirTipo(n, 'ven', 'Línea');
    await card(n, 'ven').locator('[data-exp]').click(); await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOTS, 'v10-app-1280-ampliada-media-animacion.png') });
    await page.waitForTimeout(3000); await page.screenshot({ path: path.join(SHOTS, 'v10-app-1280-ampliada.png') });
    const b = await modal(page).locator('.rda-mch svg').boundingBox(); await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.5); await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, 'v10-app-1280-ampliada-tooltip.png') });
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 900 });
    await card(n, 'ven').locator('[data-exp]').scrollIntoViewIfNeeded(); await card(n, 'ven').locator('[data-exp]').click(); await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(SHOTS, 'v10-app-390-ampliada.png') });
    await page.keyboard.press('Escape');
    await abrirMenu(n, 'ven'); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, 'v10-app-390-menu.png') });
    if (MQ) {
      const abrirMQ = async (w, h) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h } }), m = await ctx.newPage();
        await m.goto('file:///' + MQ.replace(/\\/g, '/'));
        await m.waitForSelector('#A .fh');
        await m.locator('#A .it .sw button[data-k="num"]').click();
        await m.locator('#A [data-num]').waitFor(); await m.waitForTimeout(3500);
        return { ctx, m, nm: m.locator('#A [data-num]') };
      };
      let { ctx, m, nm } = await abrirMQ(1280, 1400);
      await m.locator('#A [data-num] .nbar .sw button[data-k="res"]').click(); await m.waitForTimeout(3000);
      await m.locator('#A [data-num] .nc[data-k="eps"] [data-menu]').click(); await m.waitForTimeout(300);
      await nm.screenshot({ path: path.join(SHOTS, 'v10-mq-1280-menu.png') });
      await m.locator('#A [data-num] .nc[data-k="eps"] [data-ct="comp"]').click({ force: true }); await m.waitForTimeout(150);
      await m.locator('#A [data-num] .nc[data-k="eps"]').screenshot({ path: path.join(SHOTS, 'v10-mq-1280-media-animacion-tipo.png') });
      await m.locator('#A [data-num] .nbar .sw button[data-k="ese"]').click(); await m.waitForTimeout(2500);
      await m.locator('#A [data-num] [data-pickb]').click(); await m.waitForTimeout(300);
      await nm.screenshot({ path: path.join(SHOTS, 'v10-mq-1280-elegir.png') });
      await m.mouse.click(5, 5);
      await m.locator('#A [data-num] .nc').first().locator('[data-exp]').click({ force: true }); await m.waitForTimeout(150);
      await m.screenshot({ path: path.join(SHOTS, 'v10-mq-1280-ampliada-media-animacion.png') });
      await m.waitForTimeout(3000); await m.screenshot({ path: path.join(SHOTS, 'v10-mq-1280-ampliada.png') });
      await ctx.close();
      ({ ctx, m, nm } = await abrirMQ(390, 900));
      await m.locator('#A [data-num] .nc').first().locator('[data-exp]').scrollIntoViewIfNeeded(); await m.locator('#A [data-num] .nc').first().locator('[data-exp]').click(); await m.waitForTimeout(3000);
      await m.screenshot({ path: path.join(SHOTS, 'v10-mq-390-ampliada.png') });
      await ctx.close();
    }
  });
});
