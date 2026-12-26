// Auditoría 3: valor justo del Radar y «qué llevar» del final con la pantalla atrasada respecto del otro equipo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const D = require('./fixtures/radar-a.js');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));
// Con un campo de texto en foco el redibujo espera: la pantalla queda atrás. El toque va sin mover el foco (como en el iPhone).
const ocupar = (page) => page.evaluate(() => { const i = document.createElement('input'); i.id = 'aud3-foco'; document.body.appendChild(i); i.focus(); });

async function valorJusto(page) {
  const archivos = D.archivos();
  await page.route('**/cdn.jsdelivr.net/npm/simple-icons@*/icons/*.svg', (r) => r.fulfill({ status: 404, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'no' }));
  await page.route('**/cdm-push-worker.tobiasloustau11.workers.dev/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const f = /^\/datos\/(.+\.json)$/.exec(new URL(r.request().url()).pathname), body = f && archivos[f[1]];
    return r.fulfill({ status: body ? 200 : 404, contentType: 'application/json', headers: CORS, body: JSON.stringify(body || { error: 'not_found' }) });
  });
  await page.evaluate(() => { _auth.currentUser.getIdToken = async () => 'token-de-prueba'; CarteraOverlay.open(); });
  await page.locator('#ov-cartera .plov-tab[data-t="radar"]').click();
  const rda = page.locator('#cov-pane-radar #rda');
  await rda.locator('.rda-fr button[data-t="KAEL"]').click();
  await expect(rda.locator('.rda-id .rda-sub .rda-tag').first()).toHaveText('KAEL');
  await rda.locator('.rda-it .rda-sw').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await rda.locator('.rda-it .rda-sw button', { hasText: 'Valuación' }).click();
  const w = rda.locator('[data-ip]');
  await w.locator('button[data-lvl="prom"]').click();
  await expect(w.locator('button[data-lvl="prom"]')).toHaveAttribute('aria-pressed', 'true');
  return w;
}
const regla = (page) => page.evaluate(() => (S.radar.reglas.KAEL || {}).tramo || null);
const quitada = (o) => { delete o.radar.reglas.KAEL; };
const otra = (o) => { o.radar.reglas.KAEL = { mult: 'pe', ventana: '5A', tramo: 'alto', desde: '2026-12-01' }; };

test('valor justo cambiado o quitado en el otro equipo: la ficha abierta se pone al día', async ({ cmPage: page }) => {
  const w = await valorJusto(page);
  await llega(page, otra);
  await expect(w.locator('button[data-lvl="alto"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(w.locator('button[data-lvl="prom"]')).toHaveAttribute('aria-pressed', 'false');
  await llega(page, quitada);
  await expect(w.locator('button[data-lvl="alto"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(w.locator('[data-ip-quitar]')).toBeHidden();
  await expect(page.locator('#cov-pane-radar #rda .rda-fh .rda-vj')).toContainText('Sin valor justo todavía');
});

test('«Quitar mi valor justo» con la pantalla atrasada no borra la regla nueva', async ({ cmPage: page }) => {
  const w = await valorJusto(page);
  await ocupar(page);
  await llega(page, otra);
  await w.locator('[data-ip-quitar]').dispatchEvent('click');
  expect(await regla(page)).toBe('alto');
});

test('tocar la tarjeta que figura elegida, ya quitada en el otro equipo, no la revive', async ({ cmPage: page }) => {
  const w = await valorJusto(page);
  await ocupar(page);
  await llega(page, quitada);
  await w.locator('button[data-lvl="prom"]').dispatchEvent('click');
  expect(await regla(page)).toBeNull();
});

test('«Qué llevar»: tildar algo que el otro equipo ya tildó no lo destilda', async ({ cmPage: page }) => {
  await page.click('.nav-btn[data-tab="conocimiento"]');
  await page.evaluate(() => {
    if (!S.sgc) S.sgc = {};
    S.sgc.finales = [{ id: 'fx', materia: 'Materia inventada', subjectId: '', fecha: getActiveDate(), tipo: 'Final Escrito', done: false, doneEl: null }];
    Finales.renderPrincipal();
  });
  const casilla = page.locator('#t7-examen .t7-ck').first();
  await expect(casilla).not.toBeChecked();
  const k = /,'([^']+)'/.exec(await casilla.getAttribute('onchange'))[1];
  await ocupar(page);
  await llega(page, `(o) => { o.sgc.finales[0].llevar = ['${k}']; }`);
  await casilla.dispatchEvent('click');
  expect(await page.evaluate(() => S.sgc.finales[0].llevar)).toEqual([k]);
});
