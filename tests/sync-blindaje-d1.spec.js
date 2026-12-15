// Bloque D1 del blindaje de sync. Tres fallas, cada una con su prueba (rojo antes del arreglo, verde después):
//  1) guardados forzados (restaurar, poda, historial, «Aceptar» del achique) escribían con set() directo: sin red quedaba en la cola de
//     IndexedDB y salía horas después pisando todo. Ahora «forzado» solo saltea los controles; la escritura va SIEMPRE por la transacción.
//  2) localStorage lleno: si falla escribir la base (_lastSyncedStateStr) tiene que borrarse (falla cerrado), no quedar de otro momento.
//  3) rescate sin nube confirmada: con base, combina en 3 vías (antes solo sumaba ítems nuevos y perdía ediciones de ítems existentes).
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const { test, expect } = require('./support/fixtures');

const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });

// Cuenta transacciones y sets directos (fuera de transacción). `modo`: 'cambia' = otro dispositivo escribe justo antes de confirmar.
const espiar = (page, modo) => page.evaluate((modo) => {
  window.__sinRed = (modo === 'sin-red'); window.__tx = 0; window.__sets = 0; window.__inTx = 0; window.__toasts = [];
  const oTx = _db.runTransaction.bind(_db);
  _db.runTransaction = async (fn) => {
    window.__tx++;
    if (modo === 'cambia') {
      const cur = (await _DOC().get()).data();
      const st = JSON.parse(await _docStateRaw(cur)); st.notas = [...(st.notas || []), { id: 'n-otro-dispositivo', categoria: 'x', titulo: 'otro', texto: 'x', fecha: '2026-12-01' }];
      window.__sets = -1;   // este set lo hace el "otro dispositivo": no cuenta
      await _DOC().set({ state: JSON.stringify(st), _savedAt: 9999, _wid: 'otro', _dev: 'otro' });
      window.__sets = 0;
    }
    window.__inTx++;
    try { return await oTx(fn); } finally { window.__inTx--; }
  };
  const oc = _db.collection.bind(_db);
  _db.collection = (n) => {
    const c = oc(n), od = c.doc;
    return Object.assign({}, c, { doc: (id) => {
      const r = od(id), os = r.set, og = r.get;
      r.set = (...a) => { if (id === 'lifedash_v2' && !window.__inTx && window.__sets >= 0) window.__sets++; return os(...a); };
      if (modo === 'sin-red' && id === 'lifedash_v2') { r.get = () => (window.__sinRed ? Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' })) : og()); }
      return r;
    } });
  };
  const oT = window.showToast; window.showToast = (m, ...r) => { window.__toasts.push(String(m)); return oT(m, ...r); };
}, modo);

// Nube y ancestro iguales a S (sesión confirmada, sin divergencia).
const sembrarNube = (page) => page.evaluate(async () => {
  const st = JSON.parse(JSON.stringify(S));
  await _DOC().set({ state: JSON.stringify(st), _savedAt: 1000, _wid: 'pc', _dev: 'PC' });
  _lastSyncedSavedAt = 1000; _lastSyncedState = JSON.parse(JSON.stringify(st));
  localStorage.setItem('_lastSyncedStateStr', JSON.stringify(st));
});
const nubeEstado = (page) => page.evaluate(async () => { const d = (await _DOC().get()).data(); return { savedAt: d._savedAt, st: JSON.parse(await _docStateRaw(d)) }; });

test.describe('D1.1 guardado forzado siempre por la transacción', () => {
  test('restaurar con red: escribe, por la transacción y sin set directo', async ({ cmPage, consoleErrors }) => {
    await idle(cmPage); await sembrarNube(cmPage); await espiar(cmPage);
    await cmPage.evaluate(async () => {
      S.notas = [{ id: 'n-restaurada', categoria: 'x', titulo: 'restaurada', texto: 'x', fecha: '2026-12-01' }];
      _forceSaveOnce = true; await _fbDoSave();
    });
    const r = await cmPage.evaluate(() => ({ tx: window.__tx, sets: window.__sets }));
    expect((await nubeEstado(cmPage)).st.notas.map(n => n.id)).toContain('n-restaurada');
    expect(r.tx, 'transacciones').toBeGreaterThanOrEqual(1);
    expect(r.sets, 'sets directos (los que quedan en la cola sin red)').toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('restaurar con la nube cambiada en el medio: no pisa y avisa', async ({ cmPage }) => {
    await idle(cmPage); await sembrarNube(cmPage); await espiar(cmPage, 'cambia');
    await cmPage.evaluate(async () => {
      S.notas = [{ id: 'n-restaurada', categoria: 'x', titulo: 'restaurada', texto: 'x', fecha: '2026-12-01' }];
      _forceSaveOnce = true; await _fbDoSave();
    });
    const n = await nubeEstado(cmPage);
    expect(n.savedAt, 'la nube sigue en la versión del otro dispositivo').toBe(9999);
    expect(n.st.notas.map(x => x.id)).toEqual(['n-otro-dispositivo']);
    const t = await cmPage.evaluate(() => window.__toasts.join(' | '));
    expect(t).toContain('La nube cambió mientras restaurabas: volvé a intentarlo');
    expect(await cmPage.evaluate(() => window.__tx), 'sin reintento automático').toBe(1);
    expect(await cmPage.evaluate(() => _forceSaveOnce), 'el forzado se consumió').toBe(false);
  });

  test('restaurar sin red: no escribe ni deja nada en cola', async ({ cmPage }) => {
    await idle(cmPage); await sembrarNube(cmPage); await espiar(cmPage, 'sin-red');
    await cmPage.evaluate(async () => {
      S.notas = [{ id: 'n-restaurada', categoria: 'x', titulo: 'restaurada', texto: 'x', fecha: '2026-12-01' }];
      _forceSaveOnce = true; await _fbDoSave();
    });
    const r = await cmPage.evaluate(() => ({ tx: window.__tx, sets: window.__sets, toasts: window.__toasts.join(' | '), f: _forceSaveOnce }));
    expect(r.sets, 'sets directos').toBe(0);
    expect(r.tx, 'transacciones').toBe(0);
    expect(r.toasts).toContain('Sin conexión');
    expect(r.f).toBe(false);
    await cmPage.evaluate(() => { window.__sinRed = false; });   // vuelve la red solo para poder mirar la nube
    expect((await nubeEstado(cmPage)).st.notas || []).toEqual([]);
  });

  test('la poda de archivo.js usa el guardado normal (no fuerza) y la nube queda podada', async ({ cmPage, consoleErrors }) => {
    await idle(cmPage);
    await cmPage.evaluate(() => {
      const tx = (id, date) => ({ id, date, name: 'mov ' + id, type: 'expense', amount: 5, currency: 'ARS', accountId: 'acc-main' });
      S.transactions = [tx('t-2025-a', '2025-03-01'), tx('t-2025-b', '2025-04-01'), tx('t-2026-a', '2026-11-01')];
    });
    await sembrarNube(cmPage); await espiar(cmPage);
    const r = await cmPage.evaluate(async () => {
      const res = await CMArchivo.archivar(2025, { sinConfirmar: true });
      return { ok: res && res.ok, forzado: _forceSaveOnce, enS: S.transactions.map(t => t.id) };
    });
    expect(r.ok).toBe(true);
    expect(r.forzado, 'la poda no pide guardado forzado').toBe(false);
    expect(r.enS).toEqual(['t-2026-a']);
    await cmPage.waitForFunction(() => !!_fbSaveTid || !_fbSaveInProgress, null, { timeout: 20000 });
    await cmPage.waitForTimeout(2600); await idle(cmPage);
    expect((await nubeEstado(cmPage)).st.transactions.map(t => t.id), 'la nube quedó podada').toEqual(['t-2026-a']);
    expect(consoleErrors).toEqual([]);
  });

  test('«Recuperar lo que falta» del historial no fuerza y lo recuperado llega a la nube', async ({ cmPage, consoleErrors }) => {
    await idle(cmPage); await sembrarNube(cmPage);
    const t = Date.now() - 5 * 3600000;
    await cmPage.evaluate(async (tt) => {
      const st = JSON.parse(JSON.stringify(S));
      st.goals = st.goals || {};
      st.goals['2026-11-21'] = [{ id: 'viejo-1', text: 'Tarea vieja uno', done: false }, { id: 'viejo-2', text: 'Tarea vieja dos', done: false }];
      await _db.collection('appdata').doc('snap_' + tt).set({ state: JSON.stringify(st), savedAt: tt, _dev: 'Equipo A' });
      await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id: 'snap_' + tt, t: tt, dev: 'Equipo A', n: 0 }) }, { merge: true });
      S.transactions = [...S.transactions, { id: 'txn-despues', date: '2026-11-22', name: 'Claude', type: 'expense', amount: 40000, currency: 'ARS', accountId: 'acc-main' }];
    }, t);
    // la nube ya tiene lo de ahora (como en la vida real: lo cargado después ya se había subido)
    await cmPage.evaluate(async () => { const st = JSON.parse(JSON.stringify(S)); await _DOC().set({ state: JSON.stringify(st), _savedAt: 1500, _wid: 'pc', _dev: 'PC' }); _lastSyncedSavedAt = 1500; _lastSyncedState = JSON.parse(JSON.stringify(st)); localStorage.setItem('_lastSyncedStateStr', JSON.stringify(st)); });
    await cmPage.evaluate(() => CMHistorial.open());
    await cmPage.locator('.hv-item', { hasText: 'Equipo A' }).click();
    await cmPage.locator('.hv-falta').click();
    await cmPage.locator('.hv-si').click();
    expect(await cmPage.evaluate(() => _forceSaveOnce), 'no pide guardado forzado').toBe(false);
    await cmPage.waitForTimeout(2600); await idle(cmPage);
    const n = (await nubeEstado(cmPage)).st;
    expect((n.goals['2026-11-21'] || []).map(g => g.id), 'lo recuperado está en la nube').toEqual(['viejo-1', 'viejo-2']);
    expect(n.transactions.some(x => x.id === 'txn-despues'), 'lo nuevo sigue').toBe(true);
    expect(consoleErrors).toEqual([]);
  });
});
