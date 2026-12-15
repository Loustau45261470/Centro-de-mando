// Blindaje de sync, bloque A (pre-mortem 14/12/2026): tres pérdidas de datos del guardado. Cada prueba afirma el
// comportamiento CORRECTO; la 4.ª falla (push-reminders con state+stateZ) está en tests/push-reminders-statez.node.js.
'use strict';
const { test, expect } = require('./support/fixtures');

const tx = (id) => ({ id, date: '2026-12-14', name: id, type: 'expense', amount: 1 });
const DOC = (st, wid, sa) => ({ state: JSON.stringify(st), _wid: wid, _savedAt: sa, _dev: 'otro' });

// A1 — merge de 3 vías: se actualizaba _lastSyncedSavedAt pero no el ancestro. Si la transacción aborta (cm-stale) y
// la nube pasa a V2 (que deshizo lo de V1), el reintento mergeaba (base vieja, S-con-V1, V2) y lo deshecho revivía.
test('A1: tras un merge de 3 vías cuya escritura aborta, lo que la nube deshizo después no revive', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.transactions = []; S.notaA1 = 'base';
    await _fbDoSave();                                                   // base confirmada
    const base = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    const sa0 = _lastSyncedSavedAt;
    const v1 = JSON.parse(JSON.stringify(base)); v1.transactions = [{ id: 't-X', date: '2026-12-14', name: 'X', type: 'expense', amount: 1 }]; v1.verdictA1 = { ok: true };
    await _DOC().set({ state: JSON.stringify(v1), _wid: 'pc-v1', _savedAt: sa0 + 5000, _dev: 'PC' });
    const v2 = JSON.parse(JSON.stringify(base)); v2.notaOtro = 'v2';   // V2: sin X y sin verdict
    S.notaLocal = 'cambio local';                                        // algo propio que subir
    const origTx = _db.runTransaction.bind(_db);
    let abortos = 0;
    _db.runTransaction = (fn) => {
      if (abortos++ === 0) return _DOC().set({ state: JSON.stringify(v2), _wid: 'pc-v2', _savedAt: sa0 + 10000, _dev: 'PC' }).then(() => origTx(fn));   // la nube cambia entre la lectura y la escritura → cm-stale
      return origTx(fn);
    };
    try { await _fbDoSave(); } finally { _db.runTransaction = origTx; }
    await new Promise(r => setTimeout(r, 30));
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { abortos, localTx: (S.transactions || []).map(t => t.id), localVerdict: S.verdictA1 ?? null, nubeTx: (nube.transactions || []).map(t => t.id), nubeVerdict: nube.verdictA1 ?? null, nubeLocal: nube.notaLocal, nubeOtro: nube.notaOtro };
  });
  expect(r.abortos, 'hubo un aborto y un reintento').toBe(2);
  expect(r.nubeLocal, 'lo propio se subió').toBe('cambio local');
  expect(r.nubeOtro, 'lo de V2 se conserva').toBe('v2');
  expect(r.nubeTx, 'el ítem que V2 borró no vuelve (nube)').not.toContain('t-X');
  expect(r.nubeVerdict, 'el verdict que V2 quitó no vuelve (nube)').toBeNull();
  expect(r.localTx).not.toContain('t-X');
  expect(r.localVerdict).toBeNull();
  expect(consoleErrors).toEqual([]);
});

// A2 — rescue sin ancestro: fijaba _lastSyncedSavedAt pero no _lastSyncedState. Si esa escritura falla, el siguiente
// guardado tiene sesión confirmada sin ancestro → no detecta divergencia → sube lo local sin merge y pisa lo de otro equipo.
test('A2: el rescate sin ancestro deja ancestro: si su escritura falla, el siguiente guardado no pisa lo de otro dispositivo', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    const cloud = JSON.parse(JSON.stringify(S));
    cloud.transactions = Array.from({ length: 10 }, (_, i) => ({ id: 't-n' + i, date: '2026-12-14', name: 'n', type: 'expense', amount: 1 }));
    await _DOC().set({ state: JSON.stringify(cloud), _wid: 'dev1', _savedAt: 5000, _dev: 'otro' });
    S = { transactions: [{ id: 't-local', date: '2026-12-14', name: 'l', type: 'expense', amount: 1 }], notaA2: 'local' };
    _lastSyncedSavedAt = null; _lastSyncedState = null; localStorage.removeItem('_lastSyncedStateStr');   // arranque sin confirmar
    const origTx = _db.runTransaction.bind(_db);
    _db.runTransaction = () => Promise.reject(Object.assign(new Error('sin red'), { code: 'unavailable' }));   // la escritura del rescate falla
    try { await _fbDoSave(); } finally { _db.runTransaction = origTx; }
    const tras = { conf: _lastSyncedSavedAt, ancestro: !!_lastSyncedState };
    // otro dispositivo escribe Y
    const y = JSON.parse(JSON.stringify(cloud)); y.transactions = [{ id: 't-Y', date: '2026-12-14', name: 'Y', type: 'expense', amount: 1 }, ...y.transactions];
    await _DOC().set({ state: JSON.stringify(y), _wid: 'dev2', _savedAt: 9000, _dev: 'otro2' });
    S.notaA2b = 'otro cambio local';
    await _fbDoSave();
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { tras, nubeTx: (nube.transactions || []).map(t => t.id), nubeNota: nube.notaA2b, localTx: (S.transactions || []).map(t => t.id) };
  });
  expect(r.nubeTx, 'lo que escribió el otro dispositivo se conserva').toContain('t-Y');
  expect(r.nubeNota, 'lo propio también se subió').toBe('otro cambio local');
  expect(r.localTx).toContain('t-Y');
  expect(r.tras.conf, 'la sesión quedó confirmada con la nube').toBe(5000);
  expect(r.tras.ancestro, 'y con ancestro').toBe(true);
  expect(consoleErrors).toEqual([]);
});

// A3 — reloj desfasado: con un wid desconocido, «versión vieja» se decidía por la hora (-10 min). En el guardado eso
// salteaba el merge: una PC con el reloj 15 min adelantado tomaba lo que escribió el iPhone por «versión vieja» y subía su S sin ello.
test('A3: reloj adelantado + wid desconocido: el guardado combina y no pisa lo del otro dispositivo', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.transactions = [];
    await _fbDoSave();                                                   // base confirmada
    const base = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    const miHora = _lastSyncedSavedAt;
    const iph = JSON.parse(JSON.stringify(base)); iph.transactions = [{ id: 't-Z', date: '2026-12-14', name: 'Z', type: 'expense', amount: 1 }];
    // el iPhone escribe con SU reloj, 15 min atrás del de esta PC; su wid esta PC nunca lo vio
    await _DOC().set({ state: JSON.stringify(iph), _wid: 'iphone-desconocido', _savedAt: miHora - 900000, _dev: 'iPhone' });
    S.notaA3 = 'cambio local';
    await _fbDoSave();
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { nubeTx: (nube.transactions || []).map(t => t.id), nubeNota: nube.notaA3, localTx: (S.transactions || []).map(t => t.id) };
  });
  expect(r.nubeNota, 'lo propio se subió').toBe('cambio local');
  expect(r.nubeTx, 'lo del otro dispositivo sigue en la nube').toContain('t-Z');
  expect(r.localTx).toContain('t-Z');
  expect(consoleErrors).toEqual([]);
});
