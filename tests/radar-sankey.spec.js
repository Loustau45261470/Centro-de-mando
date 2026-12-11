// Radar v3 · V7 · «Ingresos y gastos» (Sankey) en escritorio (radar-sankey.js + radar-a.css), con el Worker mockeado (page.route)
// y los datos INVENTADOS de tests/fixtures/radar-a.js (KAEL, SOLM… ninguna es de la cartera real).
// Los esperados salen de RadarNumeros.flujo() en Node con los mismos datos: la pantalla solo dibuja lo que ese contrato entrega (nada se recalcula acá).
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
const SCRIPTS = ['radar-calc.js', 'radar-vista.js', 'radar-valuacion.js', 'radar-numeros.js', 'radar-estado.js', 'radar-hud.js', 'radar-ficha.js', 'radar-sankey.js'];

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
const flujo = (T, anio, historia) => RN.flujo(historia || D.historia(T), anio, { emp: emp(T), kpis: D.kpis(T) });
// Elige la empresa (Resumen es la pestaña inicial) y devuelve el panel del Sankey.
async function sankey(page, T) {
  await pane(page).locator(`#rda .rda-fr button[data-t="${T}"]`).click();
  await expect(pane(page).locator('#rda .rda-id .rda-sub .rda-tag').first()).toHaveText(T);
  await pane(page).locator('.rda-it .rda-sw button', { hasText: 'Resumen' }).click();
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
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); cmPage.on('dialog', (d) => d.accept()); });

  test('KAEL: 5 columnas, años y cintas son los de flujo(); lo que entra a un nodo es lo que sale; segmentos = un solo nodo + FUENTE PENDIENTE', async ({ cmPage: page }) => {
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
    await expect(s.locator('svg text.rda-skh2')).toHaveText(['QUIÉN LE PAGA', 'LO QUE COBRA', 'EL SERVICIO', 'LA OPERACIÓN', 'LO QUE QUEDA']);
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
    await expect(s.locator('[data-pend="segmentos"]')).toContainText('FUENTE PENDIENTE');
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
    await expect(s.locator('svg text.rda-skh2')).toHaveText(['QUIÉN LE PAGA', 'LO QUE COBRA', 'LA OPERACIÓN', 'LO QUE QUEDA']);   // sin nodos en la columna del medio, sin su encabezado
  });

  test('período en pérdida (pend): panel con FUENTE PENDIENTE y la explicación, sin flujos falsos; otro año sí dibuja', async ({ cmPage: page }) => {
    const h = JSON.parse(JSON.stringify(D.historia('KAEL')));
    for (const q of h.trimestres) if (q.fin.startsWith('2025')) { q.utilidad_operativa = -Math.abs(q.utilidad_operativa) / 4; q.utilidad_antes_impuestos = q.utilidad_operativa; }
    const r = flujo('KAEL', 2025, h);
    expect(r.pend).toBeTruthy();
    const errores = []; page.on('pageerror', (e) => errores.push(String(e)));
    await abrir(page, { archivos: { 'historia-KAEL.json': h } });
    const s = await sankey(page, 'KAEL');
    await expect(s.locator('[data-pend]').first()).toContainText('FUENTE PENDIENTE');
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
