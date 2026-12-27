// Bloque D1 del blindaje de sync. Tres fallas, cada una con su prueba (rojo antes del arreglo, verde después):
//  1) guardados forzados (restaurar, poda, historial, «Aceptar» del achique) escribían con set() directo: sin red quedaba en la cola de
//     IndexedDB y salía horas después pisando todo. Ahora «forzado» solo saltea los controles; la escritura va SIEMPRE por la transacción.
//  2) localStorage lleno: si falla escribir la base (_lastSyncedStateStr) tiene que borrarse (falla cerrado), no quedar de otro momento.
//  3) rescate sin nube confirmada: con base, combina en 3 vías (antes solo sumaba ítems nuevos y perdía ediciones de ítems existentes).
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });

// Cuenta transacciones y sets directos (fuera de transacción). `modo`: 'cambia' = otro dispositivo escribe justo antes de confirmar.
const espiar = (page, modo) => page.evaluate((modo) => {
  localStorage.setItem('_lastBackupDay', new Date().toISOString().slice(0, 10));   // la copia diaria también va por transacción: acá se cuenta solo el guardado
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
    // Lo restaurado NO queda en este dispositivo ni pendiente: el guardado normal siguiente no lo mete sobre lo nuevo.
    const d = await cmPage.evaluate(() => ({ ids: (S.notas || []).map(x => x.id), pend: localStorage.getItem('_pendingCloudSave') }));
    expect(d.ids).not.toContain('n-restaurada');
    expect(d.pend).toBeNull();
    await cmPage.evaluate(async () => { saveState(); await _fbDoSave(); });
    expect(((await nubeEstado(cmPage)).st.notas || []).map(x => x.id)).not.toContain('n-restaurada');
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
    const d = await cmPage.evaluate(() => ({ ids: (S.notas || []).map(x => x.id), pend: localStorage.getItem('_pendingCloudSave') }));
    expect(d.ids, 'lo forzado no escrito se deshace en este dispositivo').not.toContain('n-restaurada');
    expect(d.pend).toBeNull();
    await cmPage.evaluate(async () => { saveState(); await _fbDoSave(); });
    expect(((await nubeEstado(cmPage)).st.notas || []).map(x => x.id)).not.toContain('n-restaurada');
  });

  // S4b: archivar (CMArchivo → CMAnual) nunca poda S; lo que deja afuera es el DIARIO que se escribe (lo idéntico en archive_2025).
  test('archivar usa el guardado normal (no fuerza): S sigue con todo y la nube recibe el diario sin 2025', async ({ cmPage, consoleErrors }) => {
    await idle(cmPage);
    await cmPage.evaluate(() => {
      const tx = (id, date) => ({ id, date, name: 'mov ' + id, type: 'expense', amount: 5, currency: 'ARS', accountId: 'acc-main' });
      S.transactions = [tx('t-2025-a', '2025-03-01'), tx('t-2025-b', '2025-04-01'), tx('t-2026-a', '2026-11-01')];
    });
    await sembrarNube(cmPage); await espiar(cmPage);
    const r = await cmPage.evaluate(async () => {
      CMAnual.equiposAlDia = () => true;   // el corte de versión todavía no llegó a 292: la prueba abre la compuerta
      const res = await CMArchivo.archivar(2025, { sinConfirmar: true });
      return { ok: res && res.ok, forzado: _forceSaveOnce, enS: S.transactions.map(t => t.id).sort() };
    });
    expect(r.ok).toBe(true);
    expect(r.forzado, 'archivar no pide guardado forzado').toBe(false);
    expect(r.enS, 'S en memoria no se poda').toEqual(['t-2025-a', 't-2025-b', 't-2026-a']);
    await cmPage.waitForFunction(() => !!_fbSaveTid || !_fbSaveInProgress, null, { timeout: 20000 });
    await cmPage.waitForTimeout(2600); await idle(cmPage);
    const n = (await nubeEstado(cmPage)).st;
    expect(n.transactions.map(t => t.id), 'la nube lleva el diario (sin lo idéntico de 2025)').toEqual(['t-2026-a']);
    expect(n._archivo.anios).toEqual([2025]);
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

// ── D1.2 localStorage lleno ──────────────────────────────────────────────────
const llenar = (page, claves) => page.evaluate((claves) => {
  const o = Storage.prototype.setItem;
  window.__setItemOrig = o;
  Storage.prototype.setItem = function (k, v) {
    if (claves.includes(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return o.call(this, k, v);
  };
}, claves);
const vaciar = (page) => page.evaluate(() => { Storage.prototype.setItem = window.__setItemOrig; });
const recargarConNube = async (cmPage) => {
  await cmPage.addInitScript(() => {
    try { const d = localStorage.getItem('__testCloudDoc'); if (d && window.firebase) window.firebase.firestore().collection('appdata').doc('lifedash_v2').set(JSON.parse(d)); } catch (e) {}
  });
  await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
};

test.describe('D1.2 localStorage lleno falla cerrado', () => {
  test('no se puede escribir la base: se borra, queda el evento y la recarga no pierde nada de la nube', async ({ cmPage, consoleErrors }) => {
    await idle(cmPage); await sembrarNube(cmPage);
    await llenar(cmPage, ['_lastSyncedStateStr']);
    await cmPage.evaluate(async () => {
      S.notas = [{ id: 'n-local', categoria: 'x', titulo: 'local', texto: 'x', fecha: '2026-12-01' }];
      await _fbDoSave();
    });
    const r = await cmPage.evaluate(() => ({ base: localStorage.getItem('_lastSyncedStateStr'), ev: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'ls-lleno').length }));
    expect(r.base, 'sin base (el arranque usa el rescate, que solo suma)').toBeNull();
    expect(r.ev, 'evento ls-lleno').toBeGreaterThanOrEqual(1);
    await vaciar(cmPage);
    // La nube quedó con lo local; otro dispositivo agrega una nota más y entonces recargamos.
    await cmPage.evaluate(async () => {
      const d = (await _DOC().get()).data(); const st = JSON.parse(await _docStateRaw(d));
      st.notas.push({ id: 'n-otro', categoria: 'x', titulo: 'otro', texto: 'x', fecha: '2026-12-02' });
      const doc = { state: JSON.stringify(st), _savedAt: d._savedAt + 10, _wid: 'otro', _dev: 'otro' };
      await _DOC().set(doc); localStorage.setItem('__testCloudDoc', JSON.stringify(Object.assign({}, d, doc)));
      localStorage.setItem('_pendingCloudSave', '1');
    });
    await recargarConNube(cmPage);
    await idle(cmPage);
    const ids = await cmPage.evaluate(() => (S.notas || []).map(n => n.id).sort());
    expect(ids, 'no se pierde nada de la nube ni de lo local').toEqual(['n-local', 'n-otro']);
    expect(consoleErrors.filter(e => !/quota|Quota/.test(e))).toEqual([]);
  });

  test('no se puede escribir lifedash_v2: evento, aviso una sola vez y la base no queda más nueva que la copia local', async ({ cmPage }) => {
    await idle(cmPage); await sembrarNube(cmPage); await espiar(cmPage);
    await llenar(cmPage, ['lifedash_v2']);
    await cmPage.evaluate(async () => {
      S.notas = [{ id: 'n-1', categoria: 'x', titulo: 'uno', texto: 'x', fecha: '2026-12-01' }];
      saveState(); S.notas.push({ id: 'n-2', categoria: 'x', titulo: 'dos', texto: 'x', fecha: '2026-12-01' }); saveState();
      await new Promise(r => setTimeout(r, 2600));
    });
    await idle(cmPage);
    const r = await cmPage.evaluate(() => ({ base: localStorage.getItem('_lastSyncedStateStr'), ev: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'ls-lleno').length, avisos: window.__toasts.filter(t => /memoria del dispositivo/.test(t)).length }));
    expect(r.ev).toBeGreaterThanOrEqual(1);
    expect(r.avisos, 'aviso una sola vez').toBe(1);
    expect(r.base, 'la base no queda más nueva que lo local').toBeNull();
    expect((await nubeEstado(cmPage)).st.notas.map(n => n.id), 'la nube sigue siendo la fuente').toEqual(['n-1', 'n-2']);
    await vaciar(cmPage);
  });
});

// ── D1.3 rescate sin nube confirmada con ancestro: 3 vías ───────────────────────
test('D1.3 rescate con ancestro: la nube trae 5 ítems nuevos Y la edición local de un ítem existente se conserva', async ({ cmPage, consoleErrors }) => {
  await idle(cmPage);
  const r = await cmPage.evaluate(async () => {
    const clone = o => JSON.parse(JSON.stringify(o));
    const tx = (id, amount) => ({ id, date: '2026-11-20', name: 'mov ' + id, type: 'expense', amount, currency: 'ARS', accountId: 'acc-main' });
    const base = clone(S); base.transactions = [tx('t-1', 10), tx('t-2', 20), tx('t-3', 30)];
    const local = clone(base); local.transactions[1].amount = 999;                       // edición de un ítem existente
    const cloud = clone(base); cloud.transactions = [...cloud.transactions, ...[...Array(5)].map((_, i) => tx('t-pc-' + i, 1))];
    await _DOC().set({ state: JSON.stringify(cloud), _savedAt: 2000, _wid: 'pc', _dev: 'PC' });
    localStorage.setItem('_lastSyncedStateStr', JSON.stringify(base));
    _lastSyncedSavedAt = null; _lastSyncedState = null;   // la carga falló: sesión sin confirmar
    S = clone(local);
    await _fbDoSave();
    const rama = (JSON.parse(localStorage.getItem('_saveDiag') || '[]')[0] || {}).branch;
    const enNube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { rama, nube: enNube.transactions.map(t => t.id + ':' + t.amount), s: S.transactions.map(t => t.id + ':' + t.amount) };
  });
  expect(r.nube).toEqual(expect.arrayContaining(['t-1:10', 't-2:999', 't-3:30', 't-pc-0:1', 't-pc-1:1', 't-pc-2:1', 't-pc-3:1', 't-pc-4:1']));
  expect(r.nube.length).toBe(8);
  expect(r.s.length).toBe(8);
  expect(r.rama).toBe('rescue-unconfirmed');
  expect(consoleErrors).toEqual([]);
});

// Recorrido real de la UI del historial («Volver a esta versión»): restaurar pasa por _applyRemoteState con savedAt, que reemplaza el
// ancestro por lo restaurado. Si el forzado no se escribe, la pantalla tiene que volver a lo de ANTES (foto _preForzado), no quedar en lo restaurado.
test.describe('D1.4 restaurar desde el historial que no se puede escribir vuelve a lo de antes', () => {
  async function prep(cmPage) {
    await idle(cmPage);
    await cmPage.evaluate(async () => {
      S.notas = [{ id: 'n-actual', categoria: 'x', titulo: 'actual', texto: 'x', fecha: '2026-12-01' }];
      const st = JSON.parse(JSON.stringify(S));
      await _DOC().set({ state: JSON.stringify(st), _savedAt: 1000, _wid: 'pc', _dev: 'PC' });
      _lastSyncedSavedAt = 1000; _lastSyncedState = JSON.parse(JSON.stringify(st));
      localStorage.setItem('_lastSyncedStateStr', JSON.stringify(st));
      const t = Date.now() - 5 * 3600000;
      const v = JSON.parse(JSON.stringify(S)); v.notas = [{ id: 'n-vieja', categoria: 'x', titulo: 'vieja', texto: 'x', fecha: '2026-10-01' }];
      await _db.collection('appdata').doc('snap_' + t).set({ state: JSON.stringify(v), savedAt: t, _dev: 'Equipo A' });
      await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id: 'snap_' + t, t, dev: 'Equipo A', n: 0 }) }, { merge: true });
    });
  }
  async function volver(cmPage) {
    await cmPage.evaluate(() => CMHistorial.open());
    await cmPage.locator('.hv-item', { hasText: 'Equipo A' }).click();
    await cmPage.locator('.hv-volver').click();
  }
  const estado = (cmPage) => cmPage.evaluate(() => ({ s: (S.notas || []).map(x => x.id), ls: (JSON.parse(localStorage.getItem('lifedash_v2')).notas || []).map(x => x.id), pend: localStorage.getItem('_pendingCloudSave') }));

  test('con red: la nube queda en la versión restaurada', async ({ cmPage }) => {
    await prep(cmPage); await espiar(cmPage);
    await volver(cmPage); await cmPage.locator('.hv-si').click();
    await expect.poll(async () => (await nubeEstado(cmPage)).st.notas.map(x => x.id), { timeout: 20000 }).toEqual(['n-vieja']);
  });

  test('sin red: aviso, nada en la nube, la pantalla vuelve a lo de antes y el guardado siguiente no sube lo restaurado', async ({ cmPage }) => {
    await prep(cmPage); await espiar(cmPage, 'sin-red');
    await volver(cmPage);
    await cmPage.evaluate(() => { window.__sinRed = true; });
    await cmPage.locator('.hv-si').click();
    await expect.poll(() => cmPage.evaluate(() => window.__toasts.join(' | ')), { timeout: 20000 }).toContain('Sin conexión');
    await expect.poll(() => estado(cmPage), { timeout: 10000 }).toEqual({ s: ['n-actual'], ls: ['n-actual'], pend: null });
    expect(await cmPage.evaluate(() => [window.__tx, window.__sets])).toEqual([0, 0]);
    await cmPage.evaluate(() => { window.__sinRed = false; });
    await cmPage.evaluate(async () => { S.notas.push({ id: 'n-nueva', categoria: 'x', titulo: 'n', texto: 'x', fecha: '2026-12-02' }); saveState(); await _fbDoSave(); });
    await expect.poll(async () => (await nubeEstado(cmPage)).st.notas.map(x => x.id).sort(), { timeout: 20000 }).toEqual(['n-actual', 'n-nueva']);
  });

  test('la nube cambió en el medio: no pisa, la pantalla no queda en lo restaurado', async ({ cmPage }) => {
    await prep(cmPage); await espiar(cmPage, 'cambia');
    await volver(cmPage); await cmPage.locator('.hv-si').click();
    await expect.poll(() => cmPage.evaluate(() => window.__toasts.join(' | ')), { timeout: 20000 }).toContain('La nube cambió mientras restaurabas');
    await expect.poll(async () => (await estado(cmPage)).s, { timeout: 15000 }).not.toContain('n-vieja');
    expect((await nubeEstado(cmPage)).st.notas.map(x => x.id)).not.toContain('n-vieja');
  });
});
