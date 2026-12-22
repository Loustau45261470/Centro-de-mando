// Radar v3 · V7 · «Ingresos y gastos» (Sankey) en escritorio (radar-sankey.js + radar-a.css), con el Worker mockeado (page.route)
// y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, SOLM… ninguna es de la cartera real).
// Los esperados salen de RadarNumeros.flujo() en Node con los mismos datos: la pantalla solo dibuja lo que ese contrato entrega (nada se recalcula acá).
// Los scripts y el CSS del Radar v3 los carga index.html (INT-1): estos tests no los inyectan.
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
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
}
const pane = (page) => page.locator('#cov-pane-radar');
const emp = (T) => D.config().empresas.find((e) => e.ticker === T);
const flujo = (T, anio, historia) => RN.flujo(historia || D.historia(T), anio, { emp: emp(T), kpis: D.kpis(T) });
// Elige la empresa (Resumen es la pestaña inicial) y devuelve el panel del Sankey.
async function sankey(page, T) {
  await pane(page).locator(`#rda .rda-fr button[data-t="${T}"]`).click();
  await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText(T);
  const tabRes = pane(page).locator('.rda-it .rda-sw button', { hasText: 'Resumen' });
  await tabRes.evaluate((e) => e.scrollIntoView({ block: 'center' }));   // a 390 la barra fija (.rda-fhs, sticky) tapa lo que queda pegado al borde de arriba: se lo centra, como lo haría un dedo
  await tabRes.click();
  const s = pane(page).locator('[data-extra="res"] [data-sk]');
  await expect(s).toBeVisible();
  await s.scrollIntoViewIfNeeded();
  return s;
}

// ── esperados (mismo formato que la pantalla) ──
const nf = (v, d = 1) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const P = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v)) + '%';
const dinero = (v) => { const a = Math.abs(v); return (v < 0 ? '−' : '') + 'US$ ' + (a >= 1e9 ? nf(a / 1e9, a / 1e9 >= 100 ? 0 : 1) + ' mil M' : a >= 1e6 ? nf(a / 1e6, a / 1e6 >= 100 ? 0 : 1) + ' M' : nf(a, 0)); };
const netDe = (r) => r.flujos.filter((f) => f.t === 'net').reduce((a, f) => a + f.v, 0);
const nodoV = (r, id) => Math.max(r.flujos.filter((f) => f.t === id).reduce((a, f) => a + f.v, 0), r.flujos.filter((f) => f.s === id).reduce((a, f) => a + f.v, 0));
const lbl = (s, n) => s.locator(`text.rda-fl-v[data-n="${n}"]`);

// Punto medio (en pantalla) de la línea central de una cinta: ahí seguro hay cinta y nada encima.
async function medio(page, i) {
  return page.evaluate((i) => {
    const p = document.querySelector(`#cov-pane-radar [data-sk] .rda-skl[data-i="${i}"]`), c = p.nextElementSibling, pt = c.getPointAtLength(c.getTotalLength() / 2), m = c.getScreenCTM();
    return { x: m.a * pt.x + m.e, y: m.d * pt.y + m.f };
  }, i);
}
const desborde = (page) => page.evaluate(() => { const h = document.querySelector('#cov-pane-radar [data-sk] .rda-sk-sc'); return h ? h.scrollWidth - h.clientWidth : 0; });
async function foto(loc, nombre, espera = 450) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.page().waitForTimeout(espera);
  await loc.screenshot({ path: path.join(SHOTS, nombre + '.png') });
}

test.describe('ficha v3 · Sankey «Ingresos y gastos» (V7)', () => {
  // V7 = la forma de ESCRITORIO (≥640 px). En el proyecto de 390 px el gráfico sería el vertical (V8, más abajo), con otras medidas y rótulos: estos tests fijan el escritorio.
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); await cmPage.setViewportSize({ width: 1280, height: 900 }); cmPage.on('dialog', (d) => d.accept()); });

  test('KAEL: 5 columnas, años y cintas son los de flujo(); lo que entra a un nodo es lo que sale; segmentos = un solo nodo + Fuente pendiente', async ({ cmPage: page }) => {
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const r = flujo('KAEL', 2025);
    expect(r.pend).toBeUndefined(); expect(r.flujos.length).toBeGreaterThan(5);
    await expect(s.locator('[data-skc] .rda-sw').first().locator('button')).toHaveText(r.anios.map(String));
    await expect(s.locator('[data-skc] .rda-sw').first().locator('button.rda-on')).toHaveText('2025');
    await expect(s.locator('[data-skc] .rda-sw').nth(1).locator('button')).toHaveText(['En %', 'Montos']);
    // titular: el neto sobre los ingresos
    await expect(s.locator('.rda-hl em')).toHaveText(nf(netDe(r)) + '%');
    await expect(s.locator('.rda-hl')).toContainText('El beneficio neto de Kael');
    // 5 encabezados de columna
    await expect(s.locator('svg text.rda-skh2')).toHaveText(['Quién le paga', 'Lo que cobra', 'El servicio', 'La operación', 'Lo que queda']);
    // una cinta por flujo, con su nombre y su % (accesible)
    const cintas = s.locator('svg .rda-skl[data-i]');
    await expect(cintas).toHaveCount(r.flujos.length);
    for (let i = 0; i < r.flujos.length; i++) {
      await expect(cintas.nth(i)).toHaveAttribute('aria-label', `${r.flujos[i].nombre}: ${nf(r.flujos[i].v)}% de los ingresos`);
      await expect(cintas.nth(i)).toHaveAttribute('data-k', r.flujos[i].k);
    }
    // nodos = los de flujo() + el único nodo de segmentos
    await expect(s.locator('svg rect.rda-skn')).toHaveCount(r.nodos.length + 1);
    for (const n of r.nodos) await expect(s.locator(`svg rect.rda-skn[data-n="${n.id}"]`)).toHaveCount(1);
    // alto de cada nodo proporcional a su peso (3,2 px por punto de ingresos); lo que entra = lo que sale
    for (const n of r.nodos) {
      const h = await s.locator(`svg rect.rda-skn[data-n="${n.id}"]`).getAttribute('height');
      expect(+h).toBeCloseTo(Math.max(2, nodoV(r, n.id) * 3.2), 1);
    }
    const ent = (id) => r.flujos.filter((f) => f.t === id).reduce((a, f) => a + f.v, 0), sal = (id) => r.flujos.filter((f) => f.s === id).reduce((a, f) => a + f.v, 0);
    for (const id of ['bru', 'ai']) expect(Math.abs(ent(id) - sal(id))).toBeLessThan(0.01);
    expect(100 - sal('ing')).toBeCloseTo(0, 5);
    // segmentos: sin inventar el desglose
    await expect(s.locator('svg rect.rda-skn[data-n="seg"]')).toHaveCount(1);
    await expect(s.locator('svg text[data-n="seg"]').first()).toHaveText('Ingresos');
    await expect(s.locator('svg')).toContainText('sin desglose por negocio');
    await expect(s.locator('[data-pend="segmentos"]')).toContainText('Fuente pendiente');
    await expect(s.locator('[data-pend="segmentos"]')).toContainText('segmentos');
    await expect(s.locator('[data-banco]')).toHaveCount(0);
    await expect(s.locator('.rda-src2')).toContainText(r.fuente.split(' · ')[0]);
    expect(await desborde(page)).toBeLessThanOrEqual(1);
    expect(errores).toEqual([]);
  });

  test('En % / Montos y selector de año: las etiquetas siguen a lo elegido', async ({ cmPage: page }) => {
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const r25 = flujo('KAEL', 2025), r24 = flujo('KAEL', 2024), mb = (r) => r.flujos.find((f) => f.k === 'mb'), cost = (r) => r.flujos.find((f) => f.k === 'cost');
    await expect(lbl(s, 'cos')).toHaveText(nf(cost(r25).v) + '%');
    await expect(lbl(s, 'bru')).toHaveText(nf(mb(r25).v) + '%');
    await s.locator('[data-skc] .rda-sw').nth(1).locator('button', { hasText: 'Montos' }).click();
    await expect(lbl(s, 'cos')).toHaveText(dinero(cost(r25).usd));
    await expect(lbl(s, 'bru')).toHaveText(dinero(mb(r25).usd));
    await expect(s.locator('.rda-sub2')).toContainText('cobró ' + dinero(r25.total));
    await s.locator('[data-skc] .rda-sw').first().locator('button', { hasText: '2024' }).click();
    await expect(s.locator('[data-skc] .rda-sw').first().locator('button.rda-on')).toHaveText('2024');
    await expect(s.locator('[data-skc] .rda-sw').nth(1).locator('button.rda-on')).toHaveText('Montos');   // el formato elegido se conserva
    await expect(lbl(s, 'cos')).toHaveText(dinero(cost(r24).usd));
    await expect(s.locator('.rda-sub2')).toContainText('Año calendario 2024');
    await s.locator('[data-skc] .rda-sw').nth(1).locator('button', { hasText: 'En %' }).click();
    await expect(lbl(s, 'cos')).toHaveText(nf(cost(r24).v) + '%');
    await expect(s.locator('.rda-hl em')).toHaveText(nf(netDe(r24)) + '%');
    expect(netDe(r24)).not.toBeCloseTo(netDe(r25), 3);
  });

  test('hover: atenúa el resto, línea punteada que corre y tooltip con %, chip vs año anterior y US$; al salir todo vuelve', async ({ cmPage: page }) => {
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const r = flujo('KAEL', 2025), i = r.flujos.findIndex((f) => f.k === 'gop'), f = r.flujos[i];
    await expect(s.locator('svg .rda-skl[data-i]').first()).toBeVisible();
    await page.waitForTimeout(1300);                                    // que termine de dibujarse (0,9 s + 0,28 s por columna)
    const pt = await medio(page, i);
    await page.mouse.move(pt.x, pt.y);
    await expect(s.locator('svg.rda-sk')).toHaveClass(/rda-skhov/);
    await expect(s.locator('svg .rda-skl.rda-on')).toHaveCount(1);
    await expect(s.locator('svg .rda-skl.rda-on')).toHaveAttribute('data-k', 'gop');
    await expect(s.locator('svg rect.rda-skn.rda-on')).toHaveCount(2);                   // origen y destino
    const op = (sel) => s.locator(sel).first().evaluate((e) => +getComputedStyle(e).opacity);
    await expect.poll(() => op('svg rect.rda-skn:not(.rda-on)')).toBeLessThan(0.5);      // el resto, atenuado (con su transición)
    await expect.poll(() => op('svg .rda-skl:not(.rda-on)')).toBeLessThan(0.5);
    await expect.poll(() => op('svg .rda-skt:not(.rda-on)')).toBeLessThan(0.5);
    const punteada = s.locator('svg .rda-skl.rda-on + .rda-skc');
    await expect(punteada).toHaveCSS('animation-name', 'rda-dashmv');
    expect(await punteada.evaluate((e) => +getComputedStyle(e).opacity)).toBeGreaterThan(0.5);
    const tip = s.locator('.rda-sktip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(f.nombre);
    await expect(tip.locator('b')).toContainText(nf(f.v) + '%');
    await expect(tip.locator('.rda-chip')).toHaveText(P(f.g) + ' vs 2024');
    await expect(tip.locator('.rda-chip')).toHaveClass(f.g > 0 ? /rda-up/ : /rda-dn/);
    await expect(tip).toContainText(dinero(f.usd));
    await expect(tip).toContainText(f.que);
    await page.mouse.move(5, 5);
    await expect(s.locator('svg.rda-sk')).not.toHaveClass(/rda-skhov/);
    await expect(s.locator('svg .rda-skl.rda-on')).toHaveCount(0);
    await expect(tip).toBeHidden();
  });

  test('partículas: salen recién cuando la cinta de su columna ya se dibujó (ocultas antes); con movimiento reducido no hay ninguna y todo queda quieto', async ({ cmPage: page }) => {
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const pts = s.locator('svg circle.rda-skp');
    expect(await pts.count()).toBeGreaterThan(5);
    const datos = await page.evaluate(() => [...document.querySelectorAll('#cov-pane-radar [data-sk] circle.rda-skp')].map((c) => {
      const am = c.querySelector('animateMotion'), g = [...document.querySelectorAll('#cov-pane-radar [data-sk] .rda-skc')].find((p) => p.getAttribute('d') === am.getAttribute('path')).parentElement;
      return { vis: c.getAttribute('visibility'), setBegin: parseFloat(c.querySelector('set').getAttribute('begin')), begin: parseFloat(am.getAttribute('begin')), entrada: parseFloat(g.style.getPropertyValue('--d')) + 0.9 };
    }));
    for (const d of datos) { expect(d.vis).toBe('hidden'); expect(d.setBegin).toBe(d.begin); expect(d.begin).toBeGreaterThan(d.entrada); }   // nada se ve antes de que su cinta termine de entrar
    // cintas y nodos entran de a una columna por vez (izquierda → derecha)
    const delays = await s.locator('svg .rda-skin').evaluateAll((gs) => gs.map((g) => parseFloat(g.style.getPropertyValue('--d'))));
    expect(Math.max(...delays)).toBeGreaterThan(Math.min(...delays));
    await expect(s.locator('svg .rda-skin').first()).toHaveCSS('animation-name', 'rda-skIn');
    // movimiento reducido
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await s.locator('[data-skc] .rda-sw').first().locator('button', { hasText: '2024' }).click();
    await expect(s.locator('svg .rda-skl[data-i]').first()).toBeVisible();
    await expect(s.locator('svg circle.rda-skp')).toHaveCount(0);
    await expect(s.locator('svg .rda-skin').first()).toHaveCSS('animation-name', 'none');
    await expect(s.locator('svg rect.rda-sknet')).toHaveCSS('animation-name', 'none');
    const pt = await medio(page, 0);
    await page.mouse.move(pt.x, pt.y);
    await expect(s.locator('svg .rda-skl.rda-on + .rda-skc')).toHaveCSS('display', 'none');   // sin recorrido punteado animado
    await expect(s.locator('.rda-sktip')).toBeVisible();                                      // el tooltip sí
  });

  test('«Otros resultados» positivo entra como aporte a «antes de impuestos» (nodo propio, cintas que cierran)', async ({ cmPage: page }) => {
    const h = JSON.parse(JSON.stringify(D.historia('KAEL')));
    for (const q of h.trimestres) if (q.fin.startsWith('2025')) q.utilidad_antes_impuestos = Math.round(q.utilidad_operativa * 1.04);   // intereses a favor: aporte
    const r = flujo('KAEL', 2025, h), ot = r.flujos.find((f) => f.k === 'ot');
    expect(ot).toBeTruthy(); expect(r.flujos.some((f) => f.k === 'otn')).toBe(false);
    await abrir(page, { archivos: { 'historia-KAEL.json': h } });
    const s = await sankey(page, 'KAEL');
    await expect(s.locator('svg rect.rda-skn[data-n="otr"]')).toHaveCount(1);
    await expect(s.locator('svg rect.rda-skn[data-n="otrn"]')).toHaveCount(0);
    await expect(s.locator('svg .rda-skl[data-k="ot"]')).toHaveAttribute('aria-label', `${ot.nombre}: ${nf(ot.v)}% de los ingresos`);
    await expect(s.locator('svg .rda-skl[data-i]')).toHaveCount(r.flujos.length);
    const ai = r.flujos.filter((f) => f.t === 'ai').reduce((a, f) => a + f.v, 0), aiSal = r.flujos.filter((f) => f.s === 'ai').reduce((a, f) => a + f.v, 0);
    expect(Math.abs(ai - aiSal)).toBeLessThan(0.01);
    const hAi = +(await s.locator('svg rect.rda-skn[data-n="ai"]').getAttribute('height'));
    expect(hAi).toBeCloseTo(ai * 3.2, 1);
  });

  test('banco (sin costo de ventas): sin «ganancia bruta», arranca en los ingresos y lo dice en palabras simples', async ({ cmPage: page }) => {
    await abrir(page);
    const s = await sankey(page, 'SOLM');
    const r = flujo('SOLM', 2025);
    expect(r.banco).toBe(true);
    await expect(s.locator('svg rect.rda-skn[data-n="cos"]')).toHaveCount(0);
    await expect(s.locator('svg rect.rda-skn[data-n="bru"]')).toHaveCount(0);
    await expect(s.locator('svg .rda-skl[data-i]')).toHaveCount(r.flujos.length);
    await expect(s.locator('svg')).not.toContainText('Costo de lo vendido');
    await expect(s.locator('svg')).not.toContainText('Beneficio bruto');
    await expect(s.locator('[data-banco]')).toContainText('Esta empresa no informa costo de ventas');
    await expect(s.locator('[data-banco]')).toContainText('el gráfico arranca en sus ingresos y gastos');
    await expect(s.locator('[data-banco]')).not.toContainText('o sin costo de ventas');
    await expect(s.locator('.rda-hl em')).toHaveText(nf(netDe(r)) + '%');
    for (const f of r.flujos) await expect(s.locator(`svg .rda-skl[data-k="${f.k}"]`)).toHaveAttribute('aria-label', `${f.nombre}: ${nf(f.v)}% de los ingresos`);
    await expect(s.locator('svg text.rda-skh2')).toHaveText(['Quién le paga', 'Lo que cobra', 'La operación', 'Lo que queda']);   // sin nodos en la columna del medio, sin su encabezado
  });

  test('período en pérdida (pend): panel con Fuente pendiente y la explicación, sin flujos falsos; otro año sí dibuja', async ({ cmPage: page }) => {
    const h = JSON.parse(JSON.stringify(D.historia('KAEL')));
    for (const q of h.trimestres) if (q.fin.startsWith('2025')) { q.utilidad_operativa = -Math.abs(q.utilidad_operativa) / 4; q.utilidad_antes_impuestos = q.utilidad_operativa; }
    const r = flujo('KAEL', 2025, h);
    expect(r.pend).toBeTruthy();
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page, { archivos: { 'historia-KAEL.json': h } });
    const s = await sankey(page, 'KAEL');
    await expect(s.locator('[data-pend]').first()).toContainText('Fuente pendiente');
    await expect(s.locator('[data-pend]').first()).toContainText('pérdida');
    await expect(s).toContainText('no se dibuja nada estimado');
    await expect(s.locator('svg')).toHaveCount(0);
    await expect(s.locator('.rda-sktip')).toHaveCount(0);
    await expect(s.locator('[data-skc] .rda-sw')).toHaveCount(1);                       // solo el selector de año (no hay % / Montos que elegir)
    await s.locator('[data-skc] .rda-sw button', { hasText: '2024' }).click();
    const r24 = flujo('KAEL', 2024, h);
    await expect(s.locator('svg .rda-skl[data-i]')).toHaveCount(r24.flujos.length);
    await expect(s.locator('.rda-hl em')).toHaveText(nf(netDe(r24)) + '%');
    expect(errores).toEqual([]);
  });

  test('sin historia todavía: aviso honesto y nada dibujado', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'historia-KAEL.json': undefined } });
    await pane(page).locator('#rda .rda-fr button[data-t="KAEL"]').click();
    await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText('KAEL');
    await expect(pane(page).locator('[data-extra="res"] [data-sk] svg')).toHaveCount(0);
  });

  test('capturas (con RADAR_SHOTS): reposo, a mitad de entrada y con hover, contra la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    await foto(s, 'v7-app-1280-reposo', 3800);
    await s.locator('[data-skc] .rda-sw').first().locator('button', { hasText: '2024' }).click();
    await foto(s, 'v7-app-1280-media-entrada', 520);
    await s.locator('[data-skc] .rda-sw').first().locator('button', { hasText: '2025' }).click();
    await page.waitForTimeout(3800);
    const r = flujo('KAEL', 2025), pt = await medio(page, r.flujos.findIndex((f) => f.k === 'gop'));
    await page.mouse.move(pt.x, pt.y);
    await foto(s, 'v7-app-1280-hover', 450);
    await page.mouse.move(5, 5);
    await s.locator('[data-skc] .rda-sw').nth(1).locator('button', { hasText: 'Montos' }).click();
    await foto(s, 'v7-app-1280-montos', 3800);
    const sb = await sankey(page, 'SOLM');
    await foto(sb, 'v7-app-1280-banco', 3800);
    if (MQ) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }), m = await ctx.newPage();
      await m.goto('file:///' + MQ.replace(/\\/g, '/'));
      await m.waitForSelector('#A .fh');
      const sk = m.locator('#A [data-sk]');
      await sk.waitFor(); await sk.scrollIntoViewIfNeeded();
      await m.waitForTimeout(3800); await sk.screenshot({ path: path.join(SHOTS, 'v7-mq-1280-reposo.png') });
      await sk.locator('[data-skc] .sw button[data-k="2024"]').click();
      await m.waitForTimeout(520); await sk.screenshot({ path: path.join(SHOTS, 'v7-mq-1280-media-entrada.png') });
      await sk.locator('[data-skc] .sw button[data-k="2025"]').click(); await m.waitForTimeout(3800);
      const q = await m.evaluate(() => { const p = [...document.querySelectorAll('#A [data-sk] .skl')].find((x) => /Gastos de operación/.test(x.getAttribute('aria-label'))), c = p.nextElementSibling, pt = c.getPointAtLength(c.getTotalLength() / 2), mm = c.getScreenCTM(); return { x: mm.a * pt.x + mm.e, y: mm.d * pt.y + mm.f }; });
      await m.mouse.move(q.x, q.y); await m.waitForTimeout(450); await sk.screenshot({ path: path.join(SHOTS, 'v7-mq-1280-hover.png') });
      await ctx.close();
    }
  });
});

// ═════════ V8 · versión vertical (celular), panel «n de N», la cuenta, «Ver en tabla» y «Cómo leer» ═════════
const rotulos = (page) => page.evaluate(() => [...document.querySelectorAll('#cov-pane-radar [data-sk] svg text.rda-skt')].map((t) => { const b = t.getBoundingClientRect(); return { n: t.dataset.n, l: b.left, r: b.right, t: b.top, b: b.bottom }; }));
const solapan = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 2 && b.t < a.b - 2;   // 2 px de aire vertical: la caja de un texto incluye su interlínea
const hOtros = () => { const h = JSON.parse(JSON.stringify(D.historia('KAEL'))); for (const q of h.trimestres) if (q.fin.startsWith('2025')) q.utilidad_antes_impuestos = Math.round(q.utilidad_operativa * 1.04); return h; };
const cuentaDe = (r) => {
  const ap = r.flujos.filter((f) => f.k === 'ot' || f.k === 'taxf').reduce((a, f) => a + f.v, 0), net = netDe(r);
  return `La cuenta de 2025: 100,0% ingresos${ap > 0.05 ? ` + ${nf(ap)}% otros aportes` : ''} − ${nf(100 + ap - net)}% gastos e impuestos = ${nf(net)}% ganancia final.`;
};
const ancho = (page) => page.evaluate(() => { const h = document.querySelector('#cov-pane-radar [data-sk] .rda-sk-sc'), sv = h.querySelector('svg'); return { scroll: h.scrollWidth - h.clientWidth, svg: sv.getBoundingClientRect().width, host: h.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });

test.describe('ficha v3 · Sankey vertical y panel de detalle (V8)', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  for (const [T, titulo, over] of [['KAEL', 'KAEL', null], ['SOLM', 'banco (SOLM)', null], ['KAEL', 'otros resultados a favor', 'otros']]) {
    test(`390: ${titulo} va en vertical, sin scroll horizontal, con cada rótulo bajo su barra y nada pisado`, async ({ cmPage: page }) => {
      await page.setViewportSize({ width: 390, height: 1700 });
      const h = over === 'otros' ? hOtros() : null;
      await abrir(page, h ? { archivos: { 'historia-KAEL.json': h } } : {});
      const s = await sankey(page, T);
      const r = flujo(T, 2025, h || undefined);
      await expect(s.locator('svg.rda-sk')).toHaveClass(/rda-sk-v/);
      await expect(s.locator('svg .rda-skl[data-i]')).toHaveCount(r.flujos.length);
      await expect(s.locator('svg text.rda-skh2')).toHaveCount(r.banco ? 4 : 5);
      const a = await ancho(page);
      expect(a.scroll).toBeLessThanOrEqual(1); expect(a.doc).toBeLessThanOrEqual(1); expect(a.svg).toBeLessThanOrEqual(a.host + 1);
      // mismo aire a los dos lados: ninguna barra llega a menos de 12 px del borde del contenedor
      // (las barras entran con una animación: se mide cuando se asentaron)
      await expect.poll(async () => {
        const c = await s.locator('[data-skb]').evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right }; });
        return s.locator('svg rect.rda-skn').evaluateAll((rs, c) => rs.map((e) => { const b = e.getBoundingClientRect(); return { n: e.dataset.n, izq: b.left - c.l, der: c.r - b.right }; }).filter((q) => q.izq < 11.5 || q.der < 11.5).map((q) => `${q.n}: izq ${q.izq.toFixed(1)}, der ${q.der.toFixed(1)}`), c);
      }, { message: 'ninguna barra a menos de 12 px del borde' }).toEqual([]);
      // nodos: filas que bajan (una por columna); en una misma fila no se montan
      const nodos = await s.locator('svg rect.rda-skn').evaluateAll((rs) => rs.map((e) => ({ n: e.dataset.n, x: +e.getAttribute('x'), y: +e.getAttribute('y'), w: +e.getAttribute('width'), h: +e.getAttribute('height') })));
      expect(nodos.length).toBe(r.nodos.length + 1);
      for (const n of nodos) { expect(n.h).toBe(10); expect(n.x).toBeGreaterThanOrEqual(0); }
      for (const x of nodos) for (const y of nodos) if (x.n < y.n && x.y === y.y) expect(x.x + x.w <= y.x + 0.5 || y.x + y.w <= x.x + 0.5, `${x.n} y ${y.n} se montan`).toBe(true);
      const sv = await s.locator('svg.rda-sk').boundingBox(), ls = await rotulos(page);
      expect(ls.length).toBeGreaterThanOrEqual(r.nodos.length + 1);
      for (const l of ls) { expect(l.l).toBeGreaterThanOrEqual(sv.x - 1); expect(l.r).toBeLessThanOrEqual(sv.x + sv.width + 1); }   // ninguno se sale
      for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) expect(solapan(ls[i], ls[j]), `${ls[i].n} pisa a ${ls[j].n}`).toBe(false);
      // cada rótulo va bajo su barra (el de la primera fila, sobre ella)
      // (se mide cuando terminó la entrada: durante la animación las barras todavía se están acomodando)
      await expect.poll(async () => {
        const rect = await s.locator('svg rect.rda-skn').evaluateAll((rs) => Object.fromEntries(rs.map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.n, { t: b.top, b: b.bottom }]; })));
        return (await rotulos(page)).filter((l) => !(l.b <= rect[l.n].t + 1 || l.t >= rect[l.n].b - 3)).map((l) => `${l.n}: rótulo ${l.t.toFixed(1)}-${l.b.toFixed(1)}, barra ${rect[l.n].t.toFixed(1)}-${rect[l.n].b.toFixed(1)}`);
      }, { message: 'cada rótulo va sobre (primera fila) o bajo su barra' }).toEqual([]);
      // lo del panel completo también cabe: tabla y cuenta sin desborde
      await s.locator('[data-tabla] summary').click();
      const tb = await s.locator('.rda-sktab').evaluate((t) => ({ t: t.scrollWidth, c: t.parentElement.clientWidth }));
      expect(tb.t).toBeLessThanOrEqual(tb.c + 1);
      expect((await ancho(page)).doc).toBeLessThanOrEqual(1);
    });
  }

  test('si la ventana cruza los 640 px el gráfico cambia de forma (escritorio ⇄ vertical)', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });   // parte de escritorio también en el proyecto de 390 px
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    await expect(s.locator('svg.rda-sk')).not.toHaveClass(/rda-sk-v/);
    await page.setViewportSize({ width: 390, height: 1700 });
    await expect(s.locator('svg.rda-sk')).toHaveClass(/rda-sk-v/);
    expect((await ancho(page)).scroll).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(s.locator('svg.rda-sk')).not.toHaveClass(/rda-sk-v/);
  });

  test('tocar un flujo abre el panel «n de N»; las flechas recorren todos los flujos y cierran en el primero; Volver y Esc lo cierran', async ({ cmPage: page }) => {
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const r = flujo('KAEL', 2025), N = r.flujos.length, i0 = r.flujos.findIndex((f) => f.k === 'gop'), f0 = r.flujos[i0];
    await page.waitForTimeout(1300);
    const pt = await medio(page, i0);
    await page.mouse.move(pt.x, pt.y);
    await expect(s.locator('.rda-sktip')).toContainText('Tocá para entenderla');
    await page.mouse.click(pt.x, pt.y);
    const pn = s.locator('.rda-skpn');
    await expect(pn).toBeVisible();
    await expect(s.locator('.rda-sktip')).toBeHidden();
    await expect(pn.locator('[data-skn]')).toHaveText(`${i0 + 1} de ${N}`);
    await expect(pn.locator('h5')).toHaveText(f0.nombre);
    await expect(pn.locator('.rda-big')).toHaveText(nf(f0.v) + '%');
    await expect(pn.locator('.rda-hint')).toContainText('de sus ingresos 2025 · ' + dinero(f0.usd));
    await expect(pn.locator('.rda-hint')).toContainText(P(f0.g) + ' vs 2024');
    // mini barras de los años disponibles (el último, encendido)
    await expect(pn.locator('.rda-mb3 > div')).toHaveCount(r.anios.length);
    await expect(pn.locator('.rda-mb3 small')).toHaveText(r.anios.map(String));
    await expect(pn.locator('.rda-mb3 b')).toHaveText(f0.hist.map((v) => nf(v) + '%'));
    await expect(pn.locator('.rda-mb3 > div').last()).toHaveClass(/rda-last/);
    await expect(pn.locator('h6')).toHaveText(['Qué es', 'Por qué importa']);
    await expect(pn).toContainText(f0.que);
    await expect(pn).toContainText(f0.porQue);
    await expect(pn).toContainText('Fuente: ' + r.fuente.split(' · ')[0]);
    await expect(s.locator('svg .rda-skl.rda-on')).toHaveAttribute('data-k', 'gop');
    // mover el mouse a otra cinta no cambia lo resaltado mientras el panel está abierto
    const otro = await medio(page, 0); await page.mouse.move(otro.x, otro.y); await page.mouse.move(otro.x + 2, otro.y + 1);
    await expect(s.locator('svg .rda-skl.rda-on')).toHaveAttribute('data-k', 'gop');
    await expect(s.locator('.rda-sktip')).toBeHidden();   // con el panel abierto no flota el tooltip de otro flujo
    await page.mouse.move(5, 5);
    // › recorre todos, en orden, y vuelve al primero
    const nombres = [];
    for (let k = 0; k < N; k++) { const i = (i0 + k) % N; await expect(s.locator('.rda-sktip')).toBeHidden(); await expect(pn.locator('h5')).toHaveText(r.flujos[i].nombre); await expect(pn.locator('[data-skn]')).toHaveText(`${i + 1} de ${N}`); await expect(s.locator('svg .rda-skl.rda-on')).toHaveAttribute('data-k', r.flujos[i].k); nombres.push(r.flujos[i].nombre); await pn.locator('[data-sks]').click(); }
    expect(new Set(nombres).size).toBe(N);
    await expect(pn.locator('h5')).toHaveText(f0.nombre);
    await pn.locator('[data-skp]').click();
    await expect(pn.locator('h5')).toHaveText(r.flujos[(i0 - 1 + N) % N].nombre);
    // formato: el panel sigue abierto; año: se cierra
    await s.locator('[data-skc] .rda-sw').nth(1).locator('button', { hasText: 'Montos' }).click();
    await expect(s.locator('.rda-skpn')).toBeVisible();
    await s.locator('.rda-skpn [data-skx]').click();
    await expect(s.locator('.rda-skpn')).toHaveCount(0);
    await expect(s.locator('svg.rda-sk')).not.toHaveClass(/rda-skhov/);
    await expect(s.locator('.rda-sktip')).toBeHidden();
    // ya cerrado, el hover vuelve a funcionar normal
    await s.locator(`svg .rda-skl[data-i="${i0}"]`).evaluate((e) => e.scrollIntoView({ block: 'center' }));   // la cinta tiene que estar a la vista para pasarle el mouse
    const p2 = await medio(page, i0); await page.mouse.move(5, 5); await page.mouse.move(p2.x + 3, p2.y); await page.mouse.move(p2.x, p2.y);
    await expect(s.locator('.rda-sktip')).toBeVisible();
    await expect(s.locator('svg .rda-skl.rda-on')).toHaveAttribute('data-k', 'gop');
    await page.mouse.move(5, 5);
    // teclado: Enter abre, Esc cierra
    await s.locator('svg .rda-skl[data-k="net"]').focus();
    await page.keyboard.press('Enter');
    await expect(s.locator('.rda-skpn h5')).toHaveText(r.flujos.find((f) => f.k === 'net').nombre);
    await page.keyboard.press('Escape');
    await expect(s.locator('.rda-skpn')).toHaveCount(0);
    await s.locator('svg .rda-skl[data-k="net"]').click({ force: true });
    await expect(s.locator('.rda-skpn')).toBeVisible();
    await s.locator('[data-skc] .rda-sw').first().locator('button', { hasText: '2024' }).click();
    await expect(s.locator('.rda-skpn')).toHaveCount(0);
  });

  for (const [ancho, alto, sentido] of [[1280, 900, 'izquierda a derecha'], [390, 1700, 'arriba hacia abajo']]) test(`${ancho}: la cuenta con signos, «Ver en tabla» y «Cómo leer» salen de flujo()`, async ({ cmPage: page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const r = flujo('KAEL', 2025);
    await expect(s.locator('[data-cuenta]')).toHaveText(cuentaDe(r));
    const t = s.locator('[data-tabla]');
    await expect(t).not.toHaveAttribute('open', '');
    await t.locator('summary').click();
    await expect(t).toHaveAttribute('open', '');
    await expect(t.locator('thead th')).toHaveText(['Flujo', '% ingresos', 'Monto', 'vs 2024']);
    await expect(t.locator('tbody tr')).toHaveCount(r.flujos.length);
    for (const f of r.flujos) {
      const tr = t.locator(`tbody tr[data-k="${f.k}"]`);
      await expect(tr.locator('td').nth(0)).toHaveText(f.nombre);
      await expect(tr.locator('td').nth(1)).toHaveText(nf(f.v) + '%');
      await expect(tr.locator('td').nth(2)).toHaveText(dinero(f.usd));
      await expect(tr.locator('td').nth(3)).toHaveText(f.g == null ? '—' : P(f.g));
    }
    await expect(s.locator('[data-leer] summary')).toHaveText('Cómo leer este gráfico');
    await s.locator('[data-leer] summary').click();
    await expect(s.locator('[data-leer]')).toContainText('Se lee de ' + sentido);
    await expect(s.locator('[data-leer]')).toContainText('El servicio');
  });

  test('la cuenta suma «otros aportes» cuando son a favor y no inventa «El servicio» en un banco', async ({ cmPage: page }) => {
    const h = hOtros();
    await abrir(page, { archivos: { 'historia-KAEL.json': h } });
    let s = await sankey(page, 'KAEL');
    const r = flujo('KAEL', 2025, h);
    expect(r.flujos.some((f) => f.k === 'ot')).toBe(true);
    await expect(s.locator('[data-cuenta]')).toHaveText(cuentaDe(r));
    await expect(s.locator('[data-cuenta]')).toContainText('otros aportes');
    s = await sankey(page, 'SOLM');
    const rb = flujo('SOLM', 2025);
    await expect(s.locator('[data-cuenta]')).toHaveText(cuentaDe(rb));
    await s.locator('[data-leer] summary').click();
    await expect(s.locator('[data-leer]')).not.toContainText('El servicio');
  });

  test('390: tocar un flujo abre el panel debajo del gráfico, sin desborde, y las flechas funcionan', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 1700 });
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    const r = flujo('KAEL', 2025), i = r.flujos.findIndex((f) => f.k === 'mb');
    await page.waitForTimeout(1500);
    const pt = await medio(page, i);
    await page.mouse.move(pt.x, pt.y);
    await expect(s.locator('.rda-sktip')).toBeVisible();
    const tp = await s.locator('.rda-sktip').boundingBox(), w = await s.locator('.rda-skw').boundingBox();
    expect(tp.x).toBeGreaterThanOrEqual(w.x - 1); expect(tp.x + tp.width).toBeLessThanOrEqual(w.x + w.width + 1);   // el tooltip entra en el ancho
    await page.mouse.click(pt.x, pt.y);
    const pn = s.locator('.rda-skpn');
    await expect(pn).toBeVisible();
    const pb = await pn.boundingBox(), sc = await s.locator('.rda-sk-sc').boundingBox();
    expect(pb.y).toBeGreaterThanOrEqual(sc.y + sc.height - 1);                      // debajo del gráfico, no encima
    expect(pb.x).toBeGreaterThanOrEqual(0); expect(pb.x + pb.width).toBeLessThanOrEqual(390.5);
    expect((await ancho(page)).doc).toBeLessThanOrEqual(1);
    await expect(pn.locator('h5')).toHaveText(r.flujos[i].nombre);
    await pn.locator('[data-sks]').click();
    await expect(pn.locator('h5')).toHaveText(r.flujos[i + 1].nombre);
    expect((await ancho(page)).doc).toBeLessThanOrEqual(1);
  });

  test('movimiento reducido en vertical: sin partículas, sin entrada animada, sin recorrido punteado', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 1700 });
    await abrir(page);
    const s = await sankey(page, 'KAEL');
    await expect(s.locator('svg.rda-sk-v')).toBeVisible();
    await expect(s.locator('svg circle.rda-skp')).toHaveCount(0);
    await expect(s.locator('svg .rda-skin-v').first()).toHaveCSS('animation-name', 'none');
    await s.locator('svg .rda-skl[data-k="net"]').click({ force: true });
    await expect(s.locator('.rda-skpn')).toBeVisible();
    await expect(s.locator('.rda-skpn')).toHaveCSS('animation-name', 'none');
  });

  test('capturas V8 (con RADAR_SHOTS): 390 en reposo, con toque y con panel; 1280 con panel y con la tabla abierta; contra la maqueta', async ({ cmPage: page, browser }) => {
    test.skip(!SHOTS, 'solo con RADAR_SHOTS');
    const r = flujo('KAEL', 2025), iGop = r.flujos.findIndex((f) => f.k === 'gop'), iMb = r.flujos.findIndex((f) => f.k === 'mb');
    await page.setViewportSize({ width: 390, height: 1900 });
    await abrir(page);
    let s = await sankey(page, 'KAEL');
    await foto(s, 'v8-app-390-reposo', 3800);
    let pt = await medio(page, iMb);
    await page.mouse.move(pt.x, pt.y);
    await foto(s, 'v8-app-390-toque', 600);
    await page.mouse.click(pt.x, pt.y);
    await foto(s, 'v8-app-390-panel', 700);
    await page.mouse.move(5, 5);
    await s.locator('.rda-skpn [data-skx]').click();
    await s.locator('[data-tabla] summary').click();
    await foto(s, 'v8-app-390-tabla', 400);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await expect(s.locator('svg.rda-sk')).not.toHaveClass(/rda-sk-v/);
    await s.scrollIntoViewIfNeeded(); await page.waitForTimeout(2800);
    pt = await medio(page, iGop);
    await page.mouse.move(pt.x, pt.y); await page.mouse.click(pt.x, pt.y);
    await page.mouse.move(5, 5);
    await foto(s, 'v8-app-1280-panel', 700);
    await s.locator('.rda-skpn [data-skx]').click();
    await s.locator('[data-tabla] summary').click();
    await s.locator('[data-tabla]').scrollIntoViewIfNeeded();
    await foto(s, 'v8-app-1280-tabla', 400);
    if (MQ) {
      const abrirMQ = async (w, h) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h } }), m = await ctx.newPage();
        await m.goto('file:///' + MQ.replace(/\\/g, '/'));
        await m.waitForSelector('#A .fh');
        const sk = m.locator('#A [data-sk]'); await sk.waitFor(); await sk.scrollIntoViewIfNeeded();
        return { ctx, m, sk };
      };
      const punto = (m, nombre) => m.evaluate((nom) => { const p = [...document.querySelectorAll('#A [data-sk] .skl')].find((x) => x.getAttribute('aria-label').startsWith(nom)), c = p.nextElementSibling, q = c.getPointAtLength(c.getTotalLength() / 2), mm = c.getScreenCTM(); return { x: mm.a * q.x + mm.e, y: mm.d * q.y + mm.f }; }, nombre);
      let { ctx, m, sk } = await abrirMQ(390, 1900);
      await m.waitForTimeout(3800); await sk.screenshot({ path: path.join(SHOTS, 'v8-mq-390-reposo.png') });
      let q = await punto(m, 'Ingresos → Beneficio bruto');
      await m.mouse.move(q.x, q.y); await m.waitForTimeout(600); await sk.screenshot({ path: path.join(SHOTS, 'v8-mq-390-toque.png') });
      await m.mouse.click(q.x, q.y); await m.waitForTimeout(700); await sk.screenshot({ path: path.join(SHOTS, 'v8-mq-390-panel.png') });
      await ctx.close();
      ({ ctx, m, sk } = await abrirMQ(1280, 1000));
      await m.waitForTimeout(3000);
      q = await punto(m, 'Beneficio bruto → Gastos de operación');
      await m.mouse.move(q.x, q.y); await m.mouse.click(q.x, q.y); await m.mouse.move(5, 5); await m.waitForTimeout(700);
      await sk.screenshot({ path: path.join(SHOTS, 'v8-mq-1280-panel.png') });
      await m.locator('#A [data-sk] [data-skx]').click();
      await m.locator('#A [data-sk] details.ac summary').first().click(); await m.waitForTimeout(400);
      await m.locator('#A [data-sk] details.ac').first().scrollIntoViewIfNeeded();
      await sk.screenshot({ path: path.join(SHOTS, 'v8-mq-1280-tabla.png') });
      await ctx.close();
    }
  });
});
