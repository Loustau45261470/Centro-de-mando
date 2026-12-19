// Paso 3a (19/12/2026): la base del merge 3 vías (_lastSyncedStateStr) se guarda comprimida en localStorage ('z1:' + base64 de gzip):
// eran dos copias crudas del estado (~850 KB cada una). Se lee siempre con _lsLeerBase(); una base vieja en texto sigue sirviendo,
// una ilegible da null (sin base el arranque usa el rescate, que solo suma). Datos inventados; Firestore es el mock de los fixtures.
'use strict';
const { test, expect } = require('./support/fixtures');

const t = (id) => ({ id, date: '2026-12-01', name: id, type: 'expense', amount: 1 });
const nube = (page) => page.evaluate(async () => { const d = await _DOC().get(); return JSON.parse(await _docStateRaw(d.data())).transactions.map((x) => x.id); });

test.beforeEach(async ({ cmPage }) => { await cmPage.evaluate(() => { _ESCRITURA_Z_PAUSADA = false; localStorage.setItem('_syncEvents', '[]'); }); });

test('tras un guardado la base queda comprimida, se lee idéntica a lo sincronizado y reusa lo ya comprimido', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async (tx) => {
    S.transactions = [tx, ...(S.transactions || [])];
    await _fbDoSave();
    const v = localStorage.getItem('_lastSyncedStateStr');
    return { pref: v.slice(0, 3), largo: v.length, crudo: JSON.stringify(_lastSyncedState).length, igual: _lsLeerBase() === JSON.stringify(_lastSyncedState),
      reuso: _zMemo && v === 'z1:' + _zMemo.z };
  }, t('t-base'));
  expect(r.pref).toBe('z1:');
  expect(r.igual).toBe(true);
  expect(r.reuso).toBe(true);
  expect(r.largo).toBeLessThan(r.crudo);
  const ev = await cmPage.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'comprimir-fallo' || e.tipo === 'base-ilegible'));
  expect(ev).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('merge sin sesión confirmada con la base comprimida: junta lo de la PC y lo local', async ({ cmPage }) => {
  await cmPage.evaluate(async ([a, b]) => {
    const base = JSON.parse(JSON.stringify(S));
    _lsBase(JSON.stringify(base));
    if (!localStorage.getItem('_lastSyncedStateStr').startsWith('z1:')) throw new Error('la base no quedó comprimida');
    const otro = JSON.parse(JSON.stringify(base)); otro.transactions = [a, ...(otro.transactions || [])];
    await _DOC().set({ state: JSON.stringify(otro), _savedAt: 2000, _wid: 'pc', _dev: 'PC' });
    _lastSyncedSavedAt = null; _lastSyncedState = null;
    S = JSON.parse(JSON.stringify(base)); S.transactions = [b, ...(S.transactions || [])];
    await _fbDoSave();
  }, [t('t-pc-off'), t('t-cel-off')]);
  expect(await nube(cmPage)).toEqual(expect.arrayContaining(['t-pc-off', 't-cel-off']));
});

test('una base vieja en texto se sigue leyendo; una ilegible da null y avisa en el registro', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    localStorage.setItem('_lastSyncedStateStr', '{"vieja":true}');
    const texto = _lsLeerBase();
    localStorage.setItem('_lastSyncedStateStr', 'z1:' + btoa('esto no es gzip'));
    const rota = _lsLeerBase();
    return { texto, rota, ev: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'base-ilegible').length };
  });
  expect(r.texto).toBe('{"vieja":true}');
  expect(r.rota).toBeNull();
  expect(r.ev).toBe(1);
});

test('sin fflate la base se guarda en texto, como antes', async ({ cmPage }) => {
  const v = await cmPage.evaluate(() => { const ff = window.fflate; window.fflate = undefined; _zMemo = null; _zLeido = null; _lsBase('{"x":1}'); window.fflate = ff; return localStorage.getItem('_lastSyncedStateStr'); });
  expect(v).toBe('{"x":1}');
});

test('si la copia local no se pudo escribir, la base se borra igual que antes (falla cerrado)', async ({ cmPage }) => {
  const v = await cmPage.evaluate(() => { window._lsEstadoFallo = true; localStorage.setItem('_lastSyncedStateStr', 'algo'); const ok = _lsBase('{"x":1}'); window._lsEstadoFallo = false; return { ok, base: localStorage.getItem('_lastSyncedStateStr') }; });
  expect(v.ok).toBe(false);
  expect(v.base).toBeNull();
});

test('recarga real: la base comprimida sobrevive y el arranque la lee', async ({ cmPage }) => {
  await cmPage.evaluate(async (tx) => { S.transactions = [tx, ...(S.transactions || [])]; await _fbDoSave(); }, t('t-recarga'));
  expect(await cmPage.evaluate(() => localStorage.getItem('_lastSyncedStateStr').slice(0, 3))).toBe('z1:');
  await cmPage.reload();
  await expect.poll(() => cmPage.evaluate(() => { try { return typeof S !== 'undefined' && !!S && typeof _lsLeerBase === 'function'; } catch (e) { return false; } }), { timeout: 90000 }).toBe(true);
  const r = await cmPage.evaluate(() => { const b = _lsLeerBase(); let ids = null; try { ids = (JSON.parse(b).transactions || []).map((x) => x.id); } catch (e) {} return { ids, ev: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'base-ilegible').length }; });
  expect(r.ev).toBe(0);
  expect(r.ids).toContain('t-recarga');
});
