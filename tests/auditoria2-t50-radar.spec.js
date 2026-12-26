// T50: ficha del Radar abierta y el otro equipo toca «Agendar» o la estrella: el botón de acá (que quedó viejo) hace lo que muestra.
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

const agendarAfuera = (s, a) => { (s.reminders.finanzas = s.reminders.finanzas || []).push({ id: a.id, title: a.title, datetime: a.id.slice(-10) + 'T09:00', priority: 'medium', origen: 'radar' }); };

test('T50 agendado en el otro equipo y acá dice «+ Agendar»: queda agendado, uno solo y sin pisar lo que se editó allá', async ({ cmPage }) => {
  await abrir(cmPage);
  await expect(campana(cmPage)).toHaveText('+ Agendar');
  await remoto(cmPage, agendarAfuera, { id: ID, title: 'Kael: mirar el margen' });
  await campana(cmPage).click();
  await expect(campana(cmPage)).toHaveText('✓ Agendado');
  expect(await avisos(cmPage)).toEqual([[ID, 'Kael: mirar el margen']]);
});

test('T50 desagendado en el otro equipo y acá dice «✓ Agendado»: queda sin agendar', async ({ cmPage }) => {
  await abrir(cmPage);
  await campana(cmPage).click();
  await expect(campana(cmPage)).toHaveText('✓ Agendado');
  await remoto(cmPage, (s) => { s.reminders.finanzas = s.reminders.finanzas.filter((r) => !String(r.id).startsWith('rd-res-')); });
  await campana(cmPage).click();
  await expect(campana(cmPage)).toHaveText('+ Agendar');
  expect(await avisos(cmPage)).toEqual([]);
});

test('T50 seguida en el otro equipo y acá dice «Seguir»: queda seguida, con su fecha', async ({ cmPage }) => {
  await abrir(cmPage);
  await expect(estrella(cmPage)).toHaveAttribute('aria-pressed', 'false');
  await remoto(cmPage, (s) => { s.radar.siguiendo = { KAEL: { desde: '2026-12-01' } }; });
  await estrella(cmPage).click();
  await expect(estrella(cmPage)).toHaveAttribute('aria-pressed', 'true');
  expect(await sigue(cmPage)).toEqual({ desde: '2026-12-01' });
});

test('T50 dejada de seguir en el otro equipo y acá dice «Siguiendo»: queda sin seguir', async ({ cmPage }) => {
  await abrir(cmPage);
  await estrella(cmPage).click();
  await expect(estrella(cmPage)).toHaveAttribute('aria-pressed', 'true');
  await remoto(cmPage, (s) => { delete s.radar.siguiendo.KAEL; });
  await estrella(cmPage).click();
  await expect(estrella(cmPage)).toHaveAttribute('aria-pressed', 'false');
  expect(await sigue(cmPage)).toBeNull();
});
