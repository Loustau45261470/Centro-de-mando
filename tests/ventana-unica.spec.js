// Una sola ventana ACTIVA por dispositivo (ventana-unica.js). Dos páginas del MISMO context comparten localStorage y candados,
// igual que dos pestañas del mismo navegador. El Firestore de cada página es un mock en memoria (no compartido), por eso lo que
// cruza de una ventana a la otra es lo que viaja por localStorage, como en un equipo real.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { test, expect, completeLoginOverlay, waitForBoot, ESTADO_BASE } = require('./support/fixtures');
const { buildInitScript } = require('./support/mock-firebase');

const CAPT = path.join(__dirname, '..', '.foreman');
const LOGIN_HASH = crypto.createHash('sha256').update('usuario-de-prueba:clave-de-prueba', 'utf8').digest('hex');

// Segunda ventana del mismo context, preparada igual que cmPage (fixtures.js) + contadores de escrituras.
async function abrirSegunda(ctx) {
  const p = await ctx.newPage();
  for (const pat of ['**/*gstatic.com/firebasejs/**']) await p.route(pat, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '// mocked in tests' }));
  for (const pat of ['**/*.googleapis.com/**', '**/*recaptcha*/**', '**/*firebaseapp.com/**', 'https://api.anthropic.com/**', 'https://api.groq.com/**', 'https://api.elevenlabs.io/**', 'https://openrouter.ai/**', 'https://api.voyageai.com/**'])
    await p.route(pat, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.route('**/login.js*', async route => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace(/const _CM_LOGIN_HASH = '[0-9a-f]{64}';/, `const _CM_LOGIN_HASH = '${LOGIN_HASH}';`) });
  });
  await p.addInitScript({ content: buildInitScript(ESTADO_BASE) });
  await p.addInitScript(() => { try { localStorage.setItem('cdm_avisoNotifDia', new Date().toLocaleDateString('sv-SE')); } catch (e) {} });
  // Contadores (solo observan): escrituras al "Firestore" y a las claves del estado en localStorage.
  await p.addInitScript(() => {
    window.__cmEsc = { fs: 0, tx: 0, ls: 0 };
    const orig = firebase.firestore;
    const fsw = function () {
      const d = orig.apply(this, arguments), rt = d.runTransaction, col = d.collection;
      d.runTransaction = function () { window.__cmEsc.tx++; return rt.apply(this, arguments); };
      d.collection = function () {
        const c = col.apply(this, arguments), doc = c.doc;
        c.doc = function () { const r = doc.apply(this, arguments); ['set', 'update', 'delete'].forEach(k => { const f = r[k]; r[k] = function () { window.__cmEsc.fs++; return f.apply(this, arguments); }; }); return r; };
        return c;
      };
      return d;
    };
    fsw.FieldPath = orig.FieldPath; fsw.FieldValue = orig.FieldValue;
    firebase.firestore = fsw;
    const si = Storage.prototype.setItem, ri = Storage.prototype.removeItem;
    const clave = k => k === 'lifedash_v2' || k === '_pendingCloudSave' || k === '_lastSyncedStateStr';
    Storage.prototype.setItem = function (k) { if (clave(k)) window.__cmEsc.ls++; return si.apply(this, arguments); };
    Storage.prototype.removeItem = function (k) { if (clave(k)) window.__cmEsc.ls++; return ri.apply(this, arguments); };
  });
  await p.goto('/');
  await waitForBoot(p);
  // El aviso «otra ventana» puede aparecer antes de que la prueba toque «Entrar» y taparlo: el login se completa con un clic directo en el DOM, no por coordenadas.
  await p.fill('#login-user', 'usuario-de-prueba');
  await p.fill('#login-pass', 'clave-de-prueba');
  await p.evaluate(() => document.getElementById('login-btn').click());
  await p.locator('#login-screen').waitFor({ state: 'detached', timeout: 15000 });
  // login.js (pantalla de ingreso, antes de la app) siembra la nube desde localStorage solo si está VACÍA; no es el guardado del estado: se cuenta desde acá.
  await p.evaluate(() => { window.__cmEsc.fs = 0; window.__cmEsc.tx = 0; window.__cmEsc.ls = 0; });
  return p;
}

const estadoLocal = p => p.evaluate(() => ({ s: localStorage.getItem('lifedash_v2'), pend: localStorage.getItem('_pendingCloudSave'), base: localStorage.getItem('_lastSyncedStateStr') }));
const eventos = p => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').map(e => e.tipo));
const esActiva = p => p.waitForFunction(() => window.CMVentana && CMVentana.activa && !document.getElementById('cm-ventana-aviso') && _estadoCargado === true, null, { timeout: 15000 });

test('la segunda ventana queda en espera con el aviso y no escribe nada', async ({ cmPage: p1, consoleErrors }, info) => {
  await esActiva(p1);
  const antes = await estadoLocal(p1);
  const p2 = await abrirSegunda(p1.context());
  await expect(p2.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  await expect(p2.locator('#cm-ventana-aviso h2')).toHaveText('El Centro está abierto en otra ventana');
  await expect(p2.locator('#cm-ventana-usar')).toHaveText('Usar acá');
  const r = await p2.evaluate(async () => {
    // intenta todo lo que escribiría: guardar, programar guardado, guardar ya, volver a primer plano, aplicar un estado remoto
    S.notaIntrusa = 'x'; saveState(); _fbSave(); await _fbDoSave(); await _syncOnFocus(); _applyRemoteState('{"notaRemota":1}', 1);
    await new Promise(r => setTimeout(r, 2600));   // más que el debounce de 2 s
    return { espera: window._ventanaEspera, cargado: _estadoCargado, snaps: (window.__cmSnapCbs || []).length, esc: window.__cmEsc, remota: S.notaRemota };
  });
  expect(r.espera).toBe(true);
  expect(r.cargado, 'no cargó el estado').toBe(false);
  expect(r.snaps, 'no arrancó el listener en vivo').toBe(0);
  expect(r.esc, 'ni una escritura al Firestore ni a las claves del estado').toEqual({ fs: 0, tx: 0, ls: 0 });
  expect(r.remota, 'no aplicó el estado remoto').toBeUndefined();
  expect(await estadoLocal(p1), 'localStorage del estado intacto').toEqual(antes);
  expect(await p1.evaluate(() => !!document.getElementById('cm-ventana-aviso'))).toBe(false);   // la primera sigue activa y sin aviso
  expect(await eventos(p1)).toEqual(expect.arrayContaining(['ventana-activa', 'ventana-espera']));
  // el aviso tapa y bloquea: un clic en el fondo no llega a la app
  const arriba = await p2.evaluate(() => document.elementFromPoint(innerWidth / 2, 10).closest('#cm-ventana-aviso') !== null);
  expect(arriba).toBe(true);
  // capturas del aviso (1280 y 390)
  await p2.setViewportSize({ width: 1280, height: 800 });
  await p2.waitForTimeout(700);
  await p2.screenshot({ path: path.join(CAPT, 'scratch-ventana-1280.png') });
  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: path.join(CAPT, 'scratch-ventana-390.png') });
  const cabe = await p2.evaluate(() => { const c = document.querySelector('#cm-ventana-aviso .vu-card').getBoundingClientRect(); return c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight; });
  expect(cabe, 'a 390 el aviso entra entero').toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('«Usar acá»: la activa sube lo pendiente y pasa a espera; la que pidió recarga y queda activa con ese dato', async ({ cmPage: p1, consoleErrors }) => {
  await esActiva(p1);
  const p2 = await abrirSegunda(p1.context());
  await expect(p2.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  await p2.evaluate(() => { window.__antesDeRecargar = true; });
  // p1 tiene un cambio sin subir (debounce de 2 s en curso) justo cuando p2 pide la ventana
  await p1.evaluate(() => { S.notaVentana = 'dato-de-la-primera'; saveState(); });
  expect(await p1.evaluate(() => !!_fbSaveTid), 'precondición: hay un guardado pendiente').toBe(true);
  await p2.click('#cm-ventana-usar');
  // la primera: aviso, sin pendiente, y lo pendiente llegó a su nube
  await expect(p1.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  await p1.waitForFunction(() => window._ventanaEspera === true);
  const r1 = await p1.evaluate(async () => ({
    timer: !!_fbSaveTid, vuelo: _fbSaveInProgress, pend: localStorage.getItem('_pendingCloudSave'),
    nube: JSON.parse(await _docStateRaw((await _DOC().get()).data())).notaVentana, activa: CMVentana.activa,
  }));
  expect(r1).toEqual({ timer: false, vuelo: false, pend: null, nube: 'dato-de-la-primera', activa: false });
  // la segunda recargó (la marca previa desapareció) y quedó activa con el dato de la primera
  await p2.waitForFunction(() => !window.__antesDeRecargar && window.CMVentana && CMVentana.activa && _estadoCargado === true, null, { timeout: 15000 });
  expect(await p2.evaluate(() => S.notaVentana)).toBe('dato-de-la-primera');
  expect(await p2.evaluate(() => !!document.getElementById('cm-ventana-aviso'))).toBe(false);
  const ev = await eventos(p1);
  expect(ev).toEqual(expect.arrayContaining(['ventana-cede', 'ventana-espera', 'ventana-activa']));
  // y ahora la primera, en espera, no escribe aunque lo intente
  const esc = await p1.evaluate(async () => { const s0 = localStorage.getItem('lifedash_v2'); S.otraCosa = 1; saveState(); await _fbDoSave(); return localStorage.getItem('lifedash_v2') === s0; });
  expect(esc, 'la ventana en espera no escribe el estado').toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('si la ventana activa se cierra, la que espera toma el candado, recarga y queda activa', async ({ cmPage: p1, consoleErrors }) => {
  await esActiva(p1);
  const p2 = await abrirSegunda(p1.context());
  await expect(p2.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  await p2.evaluate(() => { window.__antesDeRecargar = true; });
  await p1.close();
  await p2.waitForFunction(() => !window.__antesDeRecargar && window.CMVentana && CMVentana.activa && _estadoCargado === true, null, { timeout: 15000 });
  expect(await p2.evaluate(() => !!document.getElementById('cm-ventana-aviso'))).toBe(false);
  expect(consoleErrors).toEqual([]);
});

test('recargar la única ventana no la deja en espera (el candado de la página anterior se suelta a tiempo)', async ({ cmPage: p1 }) => {
  await esActiva(p1);
  await p1.reload();
  await waitForBoot(p1);
  await esActiva(p1);
  expect(await p1.evaluate(() => window._ventanaEspera)).toBe(false);
});

// D2-2: carrera al ceder. La que cedió NO debe pedir el candado hasta el 'tomada' de la nueva activa (o 20 s): si lo pedía enseguida,
// al recargar la que pidió soltaba el candado un instante y la que cedió lo ganaba (la que pidió volvía a ver el aviso).
test('10 traspasos seguidos: siempre queda activa la que pidió', async ({ cmPage: p1, consoleErrors }) => {
  test.setTimeout(150000);
  await esActiva(p1);
  const p2 = await abrirSegunda(p1.context());
  await expect(p2.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  let activa = p1, espera = p2;
  for (let i = 0; i < 10; i++) {
    const pidio = espera, cedio = activa;
    await pidio.evaluate(() => { window.__antesDeRecargar = true; });
    await cedio.evaluate(() => { window.__nuncaRecarga = true; });
    await pidio.click('#cm-ventana-usar');
    await pidio.waitForFunction(() => !window.__antesDeRecargar && window.CMVentana && CMVentana.activa && _estadoCargado === true, null, { timeout: 20000 });
    // la que cedió quedó con el aviso y NO ganó el candado tras la recarga (se le da tiempo para equivocarse)
    await expect(cedio.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
    await pidio.waitForTimeout(400);
    expect(await pidio.evaluate(() => ({ a: CMVentana.activa, esp: window._ventanaEspera, aviso: !!document.getElementById('cm-ventana-aviso') })), `traspaso ${i + 1}: la que pidió sigue activa`).toEqual({ a: true, esp: false, aviso: false });
    expect(await cedio.evaluate(() => ({ esp: window._ventanaEspera, mismaPagina: window.__nuncaRecarga === true })), `traspaso ${i + 1}: la que cedió sigue en espera y no tomó el candado ni recargó`).toEqual({ esp: true, mismaPagina: true });
    // la que cedió ya recibió el 'tomada' y dejó su pedido en cola (para el próximo traspaso / si la activa se cierra)
    await pidio.waitForFunction(async () => (await navigator.locks.query()).pending.length === 1, null, { timeout: 10000 });
    activa = pidio; espera = cedio;
  }
  expect(consoleErrors).toEqual([]);
});

test('si la que pidió se cierra sin llegar a tomar, la que cedió vuelve a quedar activa', async ({ cmPage: p1, consoleErrors }) => {
  await esActiva(p1);
  const p2 = await abrirSegunda(p1.context());
  await expect(p2.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  await p1.evaluate(() => { CMVentana.tomadaMs = 2500; window.__antesDeRecargar = true; });   // plazo corto solo para no esperar 20 s en la prueba
  await p2.click('#cm-ventana-usar');
  await expect(p1.locator('#cm-ventana-aviso')).toBeVisible({ timeout: 10000 });
  await p2.close();   // la que pidió se cierra (tomó el candado o no): nadie manda 'tomada'
  await p1.waitForFunction(() => !window.__antesDeRecargar && window.CMVentana && CMVentana.activa && _estadoCargado === true, null, { timeout: 20000 });
  expect(await p1.evaluate(() => !!document.getElementById('cm-ventana-aviso'))).toBe(false);
  expect(consoleErrors).toEqual([]);
});
