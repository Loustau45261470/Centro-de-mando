// Radar ⇄ cartera: lo vendido sale de la franja y queda en la «Biblioteca»; lo comprado entra solo; el cliente llama a POST /radar/sincronizar.
// Worker falso (page.route) y datos INVENTADOS (tests/fixtures/radar-v2.js): nunca la cartera real. Corre en escritorio (1280) y celular (390).
// Con RADAR_SHOTS=<carpeta> también guarda capturas para mirarlas a ojo.
'use strict';
const path = require('path');
const fs = require('fs');
const { test, expect } = require('./support/fixtures');
const D = require('./fixtures/radar-v2.js');

const SHOTS = process.env.RADAR_SHOTS || '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };

// Config inventado: ACME y ZETA activas, NUBO vendida el 01/12.
function configConArchivada(archivada = '2026-12-01') {
  const c = D.config();
  c.empresas.find((e) => e.ticker === 'NUBO').archivada = archivada;
  return c;
}

async function abrir(page, over = {}) {
  const ctl = { archivos: Object.assign({}, D.archivos(over.archivos)), sync: over.sync || null, posts: [], sinRuta: !!over.sinRuta };
  await page.route('**/cdn.jsdelivr.net/npm/simple-icons@*/icons/*.svg', (r) => r.fulfill({ status: 404, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'no' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
    const m = /^\/datos\/(.+\.json)$/.exec(u.pathname);
    if (m) return ctl.archivos[m[1]] !== undefined ? json(200, ctl.archivos[m[1]]) : json(404, { error: 'not_found', message: 'Ese archivo no existe.' });
    if (u.pathname === '/radar/sincronizar') {
      ctl.posts.push(JSON.parse(req.postData() || '{}'));
      if (ctl.sinRuta) return json(404, { error: 'not_found_route', message: 'Ruta del radar inexistente.' });
      return json(200, ctl.sync || { ok: true, agregadas: [], archivadas: [], reactivadas: [], bloqueado: null, accionesSinAlta: [], pedidos: [], yaPedidos: [] });
    }
    return json(404, { error: 'not_found_route' });
  });
  await page.evaluate(() => {
    _auth.currentUser.getIdToken = async () => 'token-de-prueba';
    S.accounts = [{ id: 'inv', name: 'Inversiones', type: 'invest', balance: 1000, currency: 'ARS', icon: '📈' }];
    if (!S.radar) S.radar = { items: [], reglas: {}, tesis: {}, siguiendo: {} };
    RadarEstado.toggleSiguiendo('ZETA');
  });
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
  return ctl;
}
const pane = (page) => page.locator('#cov-pane-radar');
const franja = (page) => pane(page).locator('#rda .rda-fr button');
const sw = (page, txt) => pane(page).locator('.rda-vsw .rda-sw button', { hasText: txt });
async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, nombre + '-' + test.info().project.name + '.png') });
}

test.describe('Radar: Biblioteca de empresas vendidas', () => {
  test.beforeEach(async ({ cmPage }) => { test.setTimeout(120000); });

  test('la franja principal no muestra las archivadas; la Biblioteca sí, con «vendida dd/mm», y se abre su ficha con el rótulo «Vendida el dd/mm»', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'radar-config.json': configConArchivada() } });
    await expect(franja(page)).toHaveCount(11);
    await expect(pane(page).locator('#rda .rda-fr button[data-t="NUBO"]')).toHaveCount(0);
    await expect(sw(page, 'Empresas')).toContainText('11');
    await expect(sw(page, 'Biblioteca')).toContainText('1');
    await foto(page, 'biblioteca-0-franja');

    await sw(page, 'Biblioteca').click();
    await expect(franja(page)).toHaveCount(1);
    await expect(franja(page).first()).toContainText('NUBO');
    await expect(franja(page).first().locator('.rda-vtag')).toHaveText('vendida 01/12');
    await franja(page).first().click();
    await expect(pane(page).locator('#rda .rda-fh h2')).toHaveText('Nubo Banco');
    await expect(pane(page).locator('#rda [data-vendida]')).toHaveText('Vendida el 01/12');
    await expect(pane(page).locator('#rda .rda-vendb')).toContainText('Ya no la tenés en cartera');
    await expect(pane(page).locator('#rda .rda-fh')).not.toContainText('EN CARTERA');
    await foto(page, 'biblioteca-1-ficha');

    await sw(page, 'Empresas').click();
    await expect(franja(page)).toHaveCount(11);
  });

  test('el gráfico Crecimiento vs valuación y el conteo solo usan las empresas activas', async ({ cmPage: page }) => {
    await abrir(page, { archivos: { 'radar-config.json': configConArchivada() } });
    await page.waitForFunction(() => typeof Chart !== 'undefined' && !!Chart.getChart(document.getElementById('rd-cv')));
    const n = await page.evaluate(() => Chart.getChart(document.getElementById('rd-cv')).data.datasets[0].data.length);
    expect(n).toBeLessThanOrEqual(11);
    expect(await page.evaluate(() => [...document.querySelectorAll('.rd-tabla th[scope=row]')].some((t) => /NUBO/.test(t.textContent)))).toBe(false);
  });

  test('Biblioteca vacía: mensaje claro', async ({ cmPage: page }) => {
    await abrir(page);
    await expect(sw(page, 'Biblioteca')).toContainText('0');
    await sw(page, 'Biblioteca').click();
    await expect(pane(page).locator('#rda .rda-vacio')).toContainText('La Biblioteca está vacía');
  });

  test('al abrir el Radar llama a /radar/sincronizar con lo que estás siguiendo y toma el config nuevo (alta y archivo) sin recargar', async ({ cmPage: page }) => {
    const nuevo = D.config();
    nuevo.empresas.push({ ticker: 'ZORV', nombre: 'Zorv Industrial', kpis_especificos: [], financiera: false, agregada_auto: '2026-12-15' });
    nuevo.empresas.find((e) => e.ticker === 'E05').archivada = '2026-12-15';
    const ctl = await abrir(page, { sync: { ok: true, agregadas: ['ZORV'], archivadas: ['E05'], reactivadas: [], bloqueado: null, accionesSinAlta: [], pedidos: ['ZORV'], yaPedidos: [], config: nuevo } });
    await expect(pane(page).locator('#rda .rda-fr button[data-t="ZORV"]')).toHaveCount(1);
    await expect(pane(page).locator('#rda .rda-fr button[data-t="E05"]')).toHaveCount(0);
    await expect(sw(page, 'Biblioteca')).toContainText('1');
    await expect(pane(page).locator('[data-sinc]')).toContainText('Se sumó a tu Radar: ZORV');
    await expect(pane(page).locator('[data-sinc]')).toContainText('Pasó a la Biblioteca: E05');
    expect(ctl.posts).toHaveLength(1);
    expect(ctl.posts[0]).toEqual({ siguiendo: ['ZETA'] });   // Siguiendo viaja para que el Worker no la archive
    await foto(page, 'biblioteca-2-sincronizado');
  });

  test('volver a comprar: la empresa sale de la Biblioteca y vuelve a la franja', async ({ cmPage: page }) => {
    const sinArch = D.config();
    await abrir(page, { archivos: { 'radar-config.json': configConArchivada() }, sync: { ok: true, agregadas: [], archivadas: [], reactivadas: ['NUBO'], bloqueado: null, accionesSinAlta: [], pedidos: ['NUBO'], yaPedidos: [], config: sinArch } });
    await expect(franja(page)).toHaveCount(12);
    await expect(sw(page, 'Biblioteca')).toContainText('0');
    await expect(pane(page).locator('[data-sinc]')).toContainText('Volvió al Radar: NUBO');
  });

  test('si el Worker frena el archivo (cartera vacía) lo dice, y un Worker viejo sin la ruta no molesta', async ({ cmPage: page }) => {
    await abrir(page, { sync: { ok: true, agregadas: [], archivadas: [], reactivadas: [], bloqueado: 'cartera_vacia', accionesSinAlta: [], pedidos: [], yaPedidos: [] } });
    await expect(pane(page).locator('[data-sinc]')).toContainText('No se archivó nada: la cartera vino vacía');
    await expect(franja(page)).toHaveCount(12);
  });

  test('Worker sin la ruta nueva (todavía no desplegado): se calla, la franja sigue igual', async ({ cmPage: page }) => {
    const ctl = await abrir(page, { sinRuta: true });
    await expect(franja(page)).toHaveCount(12);
    await expect.poll(() => ctl.posts.length).toBe(1);
    await expect(pane(page).locator('[data-sinc]')).toHaveCount(0);
  });
});
