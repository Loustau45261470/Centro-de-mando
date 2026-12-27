// Corte de versión: el estado se escribe con _cv/_cvAt (lo que exigen las reglas de Firestore); si las reglas rechazan el guardado
// (permission-denied) o la nube trae un _cv mayor, esta pestaña deja de escribir, conserva lo pendiente, avisa y se recarga.
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const { test, expect } = require('./support/fixtures');

const leerDoc = (page) => page.evaluate(async () => { const d = await _DOC().get(); return d.exists ? d.data() : null; });
const eventos = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]'));

// Cuenta las transacciones de guardado y, si se pide, las hace fallar con un código de Firestore.
const espiarTransacciones = (page, codigo) => page.evaluate((codigo) => {
  localStorage.setItem('_lastBackupDay', new Date().toISOString().slice(0, 10));   // la copia diaria también va por transacción: acá se cuenta solo el guardado
  window.__tx = 0;
  const orig = _db.runTransaction.bind(_db);
  _db.runTransaction = (fn) => {
    window.__tx++;
    if (codigo) return Promise.reject(Object.assign(new Error('simulado ' + codigo), { code: codigo }));
    return orig(fn);
  };
}, codigo);

// La recarga y el service worker se reemplazan: contamos las llamadas en vez de recargar de verdad.
const stubsSW = (page) => page.evaluate(() => {
  window.__recargas = 0; window.__upd = 0;
  _swRecargar = () => { window.__recargas++; };
  _swReg = { update: () => { window.__upd++; return Promise.resolve(); }, installing: null, waiting: null };
});

test('la versión de corte es 291 y el guardado normal (transacción) lleva _cv y _cvAt == _savedAt', async ({ cmPage, consoleErrors }) => {
  expect(await cmPage.evaluate(() => CM_CORTE)).toBe(291);
  const d = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-cv-1', categoria: 'aprendizaje', titulo: 'cv', texto: 'x', fecha: '2026-12-01' }];
    await _fbDoSave();
    return (await _DOC().get()).data();
  });
  expect(d._cv).toBe(291);
  expect(typeof d._savedAt).toBe('number');
  expect(d._cvAt).toBe(d._savedAt);
  expect(consoleErrors).toEqual([]);
});

test('el guardado forzado (set directo) también lleva _cv y _cvAt == _savedAt', async ({ cmPage, consoleErrors }) => {
  const d = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-cv-2', categoria: 'aprendizaje', titulo: 'forzado', texto: 'x', fecha: '2026-12-01' }];
    _forceSaveOnce = true;
    await _fbDoSave();
    return (await _DOC().get()).data();
  });
  expect(d._cv).toBe(291);
  expect(d._cvAt).toBe(d._savedAt);
  expect(consoleErrors).toEqual([]);
});

test('el bootstrap de login (nube vacía) escribe _cv y _cvAt == _savedAt', async ({ cmPage }) => {
  // login.js hace exactamente este set cuando la nube no tiene estado; se ejercita con el mismo código fuente.
  const fuente = await cmPage.evaluate(async () => (await (await fetch('login.js')).text()));
  const sets = fuente.match(/_DOC\(\)\.set\(\{ state: localRaw[^)]*\)/g) || [];
  expect(sets.length).toBe(2);
  for (const s of sets) {
    expect(s).toContain('_cv: CM_CORTE');
    expect(s).toContain('_cvAt: _t');
    expect(s).toContain('_savedAt: _t');
  }
});

test('permission-denied: no hay bucle de reintentos, lo pendiente queda, avisa y recarga una vez', async ({ cmPage }) => {
  await stubsSW(cmPage);
  await espiarTransacciones(cmPage, 'permission-denied');
  await cmPage.evaluate(() => { localStorage.setItem('_syncEvents', '[]'); });
  const r = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-pend', categoria: 'aprendizaje', titulo: 'pendiente', texto: 'no se pierde', fecha: '2026-12-01' }];
    saveState();            // lo deja en localStorage y programa el guardado
    await _fbDoSave();      // intento real: las reglas lo rechazan
    return { pend: localStorage.getItem('_pendingCloudSave'), tx: window.__tx };
  });
  expect(r.pend).toBe('1');
  expect(r.tx).toBe(1);
  // Otros disparadores de guardado (debounce, reintento de 60 s, "online", snapshot con pendiente) ya no escriben.
  await cmPage.evaluate(async () => { _fbSave(); await _fbDoSave(); await _fbDoSave({ flush: true }); window.dispatchEvent(new Event('online')); });
  await cmPage.waitForTimeout(2600);   // más que el debounce de 2 s
  expect(await cmPage.evaluate(() => window.__tx)).toBe(1);
  expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
  expect(await cmPage.evaluate(() => JSON.parse(localStorage.getItem('lifedash_v2')).notas.map(n => n.id))).toContain('n-pend');
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'corte-version');
  expect(ev.length).toBe(1);
  expect(ev[0].motivo).toBe('permission-denied');
  await expect(cmPage.locator('#toast')).toContainText('Hay una versión nueva del Centro: recargando…');
  // Busca versión nueva y recarga cuando no está ocupada (una sola vez).
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
  expect(await cmPage.evaluate(() => window.__upd)).toBeGreaterThanOrEqual(1);
  await cmPage.waitForTimeout(2000);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(1);
});

test('permission-denied con la pestaña ocupada (campo de texto enfocado): no recarga hasta soltarlo', async ({ cmPage }) => {
  await stubsSW(cmPage);
  await espiarTransacciones(cmPage, 'permission-denied');
  await cmPage.evaluate(() => { const i = document.createElement('textarea'); i.id = 'cv-ocupado'; document.body.appendChild(i); i.focus(); });
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-oc', categoria: 'aprendizaje', titulo: 'oc', texto: 'x', fecha: '2026-12-01' }]; await _fbDoSave(); });
  await cmPage.waitForTimeout(3500);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(0);
  await cmPage.evaluate(() => document.getElementById('cv-ocupado').blur());
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
});

test('si ya se recargó hace poco por un corte y sigue cortada: no recarga otra vez (sin bucle de recargas)', async ({ cmPage }) => {
  await stubsSW(cmPage);
  await cmPage.evaluate(() => sessionStorage.setItem('cm_corte_rec', String(Date.now())));
  await espiarTransacciones(cmPage, 'permission-denied');
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-bucle', categoria: 'aprendizaje', titulo: 'b', texto: 'x', fecha: '2026-12-01' }]; await _fbDoSave(); });
  await cmPage.waitForTimeout(3500);
  expect(await cmPage.evaluate(() => window.__recargas)).toBe(0);
  await expect(cmPage.locator('#toast')).toContainText('cerrá la app y volvé a abrirla');
});

test('snapshot con _cv mayor al de esta versión: deja de escribir el estado, avisa y recarga', async ({ cmPage }) => {
  await stubsSW(cmPage);
  await espiarTransacciones(cmPage);
  await cmPage.evaluate(() => { localStorage.setItem('_syncEvents', '[]'); });
  await cmPage.evaluate(() => {
    const cbs = (window.__cmSnapCbs || []).filter(c => c.path === 'appdata/lifedash_v2');
    if (!cbs.length) throw new Error('el listener de lifedash_v2 no está registrado');
    cbs.forEach(c => c.cb({ exists: true, data: () => ({ _cv: 999, _savedAt: 1 }), metadata: { fromCache: false } }));
  });
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'corte-version');
  expect(ev.length).toBe(1);
  expect(ev[0].motivo).toBe('cv-mayor');
  expect(ev[0].nube).toBe(999);
  // Ya no escribe el estado, aunque haya cambios.
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-mayor', categoria: 'aprendizaje', titulo: 'm', texto: 'x', fecha: '2026-12-01' }]; saveState(); await _fbDoSave(); });
  await cmPage.waitForTimeout(2600);
  expect(await cmPage.evaluate(() => window.__tx)).toBe(0);
  expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
  await expect(cmPage.locator('#toast')).toContainText('Hay una versión nueva del Centro');
  await expect.poll(() => cmPage.evaluate(() => window.__recargas), { timeout: 8000 }).toBe(1);
});

test('un _cv igual o menor al de esta versión no corta nada', async ({ cmPage }) => {
  await espiarTransacciones(cmPage);
  await cmPage.evaluate(() => {
    (window.__cmSnapCbs || []).filter(c => c.path === 'appdata/lifedash_v2')
      .forEach(c => c.cb({ exists: true, data: () => ({ _cv: 291, _savedAt: 1 }), metadata: { fromCache: false } }));
  });
  await cmPage.evaluate(async () => { S.notas = [{ id: 'n-igual', categoria: 'aprendizaje', titulo: 'i', texto: 'x', fecha: '2026-12-01' }]; await _fbDoSave(); });
  expect(await cmPage.evaluate(() => window.__tx)).toBe(1);
  expect((await leerDoc(cmPage))._cv).toBe(291);
});

test('al volver a primer plano busca versión nueva del service worker (update)', async ({ cmPage }) => {
  await stubsSW(cmPage);
  await cmPage.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await cmPage.evaluate(() => window.__upd)).toBeGreaterThanOrEqual(1);
});

test('además busca versión nueva cada 30 minutos', async ({ cmPage }) => {
  // Se verifica el código fuente de la app: un setInterval de 30 min que llama a _swBuscarNueva (probarlo en tiempo real tardaría 30 min).
  const fuente = await cmPage.evaluate(async () => (await (await fetch('app.js')).text()));
  expect(fuente).toContain('setInterval(_swBuscarNueva, 30 * 60000)');
});
