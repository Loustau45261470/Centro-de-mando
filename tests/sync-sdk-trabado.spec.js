// Librería de Firestore trabada («INTERNAL ASSERTION FAILED: Unexpected state», visto en la PC el 18/12/2026 tras horas suspendida):
// cada lectura falla al instante y nada se guarda hasta recargar. La app lo detecta, deja lo pendiente marcado, avisa y se recarga
// una sola vez cuando nadie está escribiendo. Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const { test, expect } = require('./support/fixtures');

const MSG = 'FIRESTORE (9.23.0) INTERNAL ASSERTION FAILED: Unexpected state';
const eventos = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]'));

// La recarga se reemplaza por un contador.
const stubRecarga = (page) => page.evaluate(() => { window.__recargas = 0; _swRecargar = () => { window.__recargas++; }; });

// Toda lectura y transacción de la nube falla con el error dado (por defecto, el de la librería trabada).
const trabarNube = (page, msg) => page.evaluate((msg) => {
  window.__tx = 0;
  const err = () => new Error(msg);
  _db.runTransaction = () => { window.__tx++; return Promise.reject(err()); };
  const col = _db.collection.bind(_db);
  _db.collection = (n) => {
    const c = col(n), doc = c.doc.bind(c);
    c.doc = (id) => Object.assign(doc(id), { get: () => Promise.reject(err()), set: () => Promise.reject(err()) });
    return c;
  };
}, msg || MSG);

test('al guardar con la librería trabada: queda pendiente, lo local no se pierde, avisa y recarga una sola vez', async ({ cmPage }) => {
  await stubRecarga(cmPage);
  await cmPage.evaluate(() => localStorage.setItem('_syncEvents', '[]'));
  await trabarNube(cmPage);
  await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-trab', categoria: 'aprendizaje', titulo: 'trabada', texto: 'no se pierde', fecha: '2026-12-01' }];
    saveState();
    await _fbDoSave();
    await _fbDoSave();   // el reintento de cada minuto: no repite el aviso ni programa otra recarga
  });
  expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
  expect(await cmPage.evaluate(() => JSON.parse(localStorage.getItem('lifedash_v2')).notas.map(n => n.id))).toContain('n-trab');
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'sdk-trabado');
  expect(ev.length).toBe(1);
  expect(ev[0].donde).toBe('guardar');
  await expect(cmPage.locator('#toast')).toContainText('recargo el Centro para destrabarla');
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
  await cmPage.waitForTimeout(3200);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(1);
});

test('con un campo de texto en uso no recarga hasta soltarlo', async ({ cmPage }) => {
  await stubRecarga(cmPage);
  await cmPage.evaluate(() => { const i = document.createElement('textarea'); i.id = 'sdk-ocupado'; document.body.appendChild(i); i.focus(); });
  await trabarNube(cmPage);
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-oc2', categoria: 'aprendizaje', titulo: 'oc', texto: 'x', fecha: '2026-12-01' }]; await _fbDoSave(); });
  await cmPage.waitForTimeout(3500);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(0);
  await cmPage.evaluate(() => document.getElementById('sdk-ocupado').blur());
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
});

test('si ya recargó hace poco por esto: no recarga otra vez y pide cerrar y abrir', async ({ cmPage }) => {
  await stubRecarga(cmPage);
  await cmPage.evaluate(() => sessionStorage.setItem('cm_sdk_rec', String(Date.now())));
  await trabarNube(cmPage);
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-bucle2', categoria: 'aprendizaje', titulo: 'b', texto: 'x', fecha: '2026-12-01' }]; await _fbDoSave(); });
  await cmPage.waitForTimeout(3500);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(0);
  await expect(cmPage.locator('#toast')).toContainText('se volvió a trabar');
  expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
});

test('un corte de red común (sin el error interno) no recarga', async ({ cmPage }) => {
  await stubRecarga(cmPage);
  await cmPage.evaluate(() => localStorage.setItem('_syncEvents', '[]'));
  await trabarNube(cmPage, 'Failed to get document because the client is offline.');
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-red', categoria: 'aprendizaje', titulo: 'r', texto: 'x', fecha: '2026-12-01' }]; await _fbDoSave(); await _syncOnFocus(); });
  await cmPage.waitForTimeout(3200);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(0);
  expect((await eventos(cmPage)).filter(e => e.tipo === 'sdk-trabado').length).toBe(0);
  expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
});

test('al volver a la app con la librería trabada también lo detecta y recarga', async ({ cmPage }) => {
  await stubRecarga(cmPage);
  await cmPage.evaluate(() => localStorage.setItem('_syncEvents', '[]'));
  await trabarNube(cmPage);
  await cmPage.evaluate(async () => { await _syncOnFocus(); });
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'sdk-trabado');
  expect(ev.length).toBe(1);
  expect(ev[0].donde).toBe('sync');
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
});

test('si el error llega por la conexión en vivo también lo detecta', async ({ cmPage }) => {
  await stubRecarga(cmPage);
  await cmPage.evaluate(() => localStorage.setItem('_syncEvents', '[]'));
  await cmPage.evaluate((msg) => {
    const cbs = (window.__cmSnapCbs || []).filter(c => c.path === 'appdata/lifedash_v2' && c.err);
    if (!cbs.length) throw new Error('el listener de lifedash_v2 no registró su manejador de error');
    cbs.forEach(c => c.err(new Error(msg)));
  }, MSG);
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'sdk-trabado');
  expect(ev.length).toBe(1);
  expect(ev[0].donde).toBe('snapshot');
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
});
