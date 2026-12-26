// La ficha del Radar abierta se entera sola de «Seguir» y «Agendar» tocados en el otro equipo (llega por _applyRemoteState, como de verdad).
// Worker simulado y datos inventados (tests/fixtures/radar-a.js).
'use strict';
const { test, expect } = require('./support/fixtures');
const D = require('./fixtures/radar-a.js');

// Los 404 son de archivos del Worker que esta prueba no siembra (no hacen falta para los botones).
test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors.filter((e) => !/404/.test(e))).toEqual([]); });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const PROX = (() => { const d = new Date(); d.setDate(d.getDate() + 30); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
const ID = 'rd-res-KAEL-' + PROX;

async function abrir(page) {
  const m = D.mercado('KAEL');
  m.proximos_resultados.valor = { fecha: PROX, estimada: true };
  const archivos = D.archivos({ 'mercado-KAEL.json': m });
  await page.route('**/cdn.jsdelivr.net/npm/simple-icons@*/icons/*.svg', (r) => r.fulfill({ status: 404, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'no' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const f = /^\/datos\/(.+\.json)$/.exec(new URL(r.request().url()).pathname), body = f && archivos[f[1]];
    return r.fulfill({ status: body === undefined || body === null ? 404 : 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body || { error: 'not_found', message: 'Ese archivo no existe.' }) });
  });
  // T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
  await page.evaluate(() => {
    _auth.currentUser.getIdToken = async () => 'token-de-prueba';
    const clon = (o) => JSON.parse(JSON.stringify(o));
    window.T = { remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
    CarteraOverlay.open();
  });
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
  await page.locator('#cov-pane-radar #rda .rda-fr button[data-t="KAEL"]').click();
  await expect(campana(page)).toBeVisible();
}
const campana = (page) => page.locator('#cov-pane-radar #rda button[data-bell]');
const estrella = (page) => page.locator('#cov-pane-radar #rda .rda-cur [data-fol]');
const avisos = (page) => page.evaluate(() => (S.reminders.finanzas || []).filter((r) => String(r.id).startsWith('rd-res-KAEL-')).map((r) => [r.id, r.title]));
const sigue = (page) => page.evaluate(() => (S.radar.siguiendo || {}).KAEL || null);
const remoto = (page, fn, arg) => page.evaluate(([f, a]) => T.remoto(`(s) => (${f})(s, ${JSON.stringify(a)})`), [String(fn), arg === undefined ? null : arg]);


const llega = (page, fn, arg) => page.evaluate(([f, a]) => { const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o, a); _applyRemoteState(JSON.stringify(o), Date.now()); }, [String(fn), arg === undefined ? null : arg]);
const seguir = (s) => { s.radar.siguiendo = { KAEL: { desde: '2026-12-01' } }; };

test('seguir y dejar de seguir en el otro equipo se ve con la ficha abierta, sin tocar nada', async ({ cmPage: page }) => {
  await abrir(page);
  await expect(estrella(page)).toHaveAttribute('aria-pressed', 'false');
  await llega(page, seguir);
  await expect(estrella(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(estrella(page)).toContainText('★');
  await llega(page, (s) => { delete s.radar.siguiendo.KAEL; });
  await expect(estrella(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(estrella(page)).toContainText('☆');
});

test('agendar y sacar en el otro equipo se ve con la ficha abierta', async ({ cmPage: page }) => {
  await abrir(page);
  await expect(campana(page)).toHaveAttribute('aria-pressed', 'false');
  await llega(page, (s, id) => { (s.reminders.finanzas = s.reminders.finanzas || []).push({ id, title: 'Kael', datetime: id.slice(-10) + 'T09:00', priority: 'medium', origen: 'radar' }); }, ID);
  await expect(campana(page)).toHaveAttribute('aria-pressed', 'true');
  await llega(page, (s) => { s.reminders.finanzas = s.reminders.finanzas.filter((r) => !String(r.id).startsWith('rd-res-')); });
  await expect(campana(page)).toHaveAttribute('aria-pressed', 'false');
});

test('si llega con otra empresa abierta no cambia su estrella, y al volver a la primera está bien', async ({ cmPage: page }) => {
  await abrir(page);
  const otra = await page.locator('#cov-pane-radar #rda .rda-fr button[data-t]').evaluateAll((l) => l.map((b) => b.dataset.t).find((x) => x !== 'KAEL'));
  await page.locator('#cov-pane-radar #rda .rda-fr button[data-t="' + otra + '"]').click();
  await llega(page, seguir);
  const de = page.locator('#cov-pane-radar #rda .rda-cur [data-fol]');
  if (await de.count()) await expect(de).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#cov-pane-radar #rda .rda-fr button[data-t="KAEL"]').click();
  await expect(estrella(page)).toHaveAttribute('aria-pressed', 'true');
});

test('cerrar Cartera, que llegue el cambio y volver a abrirla: se ve lo nuevo', async ({ cmPage: page }) => {
  await abrir(page);
  await page.evaluate(() => { const o = document.getElementById('ov-cartera'); (o.querySelector('.cm-ov-close, .plov-close, [aria-label^="Cerrar"]')).click(); });
  await expect(page.locator('#ov-cartera')).not.toHaveClass(/open/);
  await llega(page, seguir);
  await page.evaluate(() => CarteraOverlay.open());
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
  await expect(estrella(page)).toHaveAttribute('aria-pressed', 'true');
});
