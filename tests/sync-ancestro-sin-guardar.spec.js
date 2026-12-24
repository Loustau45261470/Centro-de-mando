// Bug de sync del 23/12/2026 (reproducción, ROJO hasta el arreglo). loadState, con un pendiente y la carga de la nube, combina lo local
// con la nube y agenda el saveState a 2,5 s; pero el ancestro (_lastSyncedStateStr) se actualiza EN EL ACTO a la nube nueva.
// Si la app se cierra antes de esos 2,5 s, localStorage queda: lifedash_v2 VIEJO + _pendingCloudSave + ancestro NUEVO. En el arranque
// siguiente la combinación toma lo que la copia local no tiene como «borrado acá» y el guardado se lo saca a la nube.
// Arranques REALES (recarga de la página con localStorage persistido). Datos inventados; Firestore es el mock en memoria de los fixtures,
// que se reinicia en cada recarga: este spec lo espeja en sessionStorage para que «la nube» sobreviva a las recargas.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const NUBE_K = '__cmNubeTest';

// La «nube» sobrevive a las recargas: toda escritura a appdata/lifedash_v2 se copia a sessionStorage y cada arranque la vuelve a sembrar.
// Además, antes de que corra la app, se fotografía lo que el arranque va a leer de localStorage (copia local, ancestro, pendiente).
function nubePersistente() {
  const K = '__cmNubeTest';
  try {
    const n = +(sessionStorage.getItem('__cmArranque') || 0) + 1;
    sessionStorage.setItem('__cmArranque', String(n));
    sessionStorage.setItem('__cmPre' + n, JSON.stringify({
      ls: localStorage.getItem('lifedash_v2'), base: localStorage.getItem('_lastSyncedStateStr'), pend: localStorage.getItem('_pendingCloudSave'),
    }));
  } catch (e) {}
  const fb = window.firebase; if (!fb) return;
  const orig = fb.firestore;
  const envolver = (db) => {
    const oc = db.collection;
    db.collection = (nombre) => {
      const c = oc(nombre); if (nombre !== 'appdata') return c;
      const od = c.doc;
      c.doc = (id) => {
        const r = od(id); if (id !== 'lifedash_v2') return r;
        const espejo = () => r.get().then((s) => { try { sessionStorage.setItem(K, JSON.stringify(s.data())); } catch (e) {} });
        const os = r.set, ou = r.update;
        r.set = (...a) => { const p = os(...a); espejo(); return p; };
        r.update = (...a) => { const p = ou(...a); espejo(); return p; };
        return r;
      };
      return c;
    };
    return db;
  };
  // __cmCache: sin señal. La lectura del servidor falla y get() entrega la caché del equipo (caso 3).
  const sinSenal = (db) => {
    const cache = sessionStorage.getItem('__cmCache'); if (!cache) return db;
    const oc = db.collection;
    db.collection = (nombre) => {
      const c = oc(nombre); if (nombre !== 'appdata') return c;
      const od = c.doc;
      c.doc = (id) => { const r = od(id); if (id === 'lifedash_v2') r.get = () => Promise.resolve({ exists: true, data: () => JSON.parse(cache), metadata: { fromCache: true } }); return r; };
      return c;
    };
    db.runTransaction = () => Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
    return db;
  };
  const f = function () { return sinSenal(envolver(orig.apply(this, arguments))); };
  Object.assign(f, orig);   // FieldPath / FieldValue
  fb.firestore = f;
  try { const d = sessionStorage.getItem(K); if (d) orig().collection('appdata').doc('lifedash_v2').set(JSON.parse(d)); } catch (e) {}
}

const idle = (page) => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
const ids = (o) => ({
  pagos: (o.cardPayments || []).map((x) => x.id), compras: (o.cardCharges || []).map((x) => x.id),
  cuentas: (o.accounts || []).map((x) => x.id), notas: (o.notas || []).map((x) => x.id),
});

test('cierre antes del guardado agendado: el arranque siguiente no le borra a la nube lo que trajo otro equipo', async ({ cmPage }) => {
  // Arranque 0 (el del fixture): armar el estado del celular (equipo A) y de la nube.
  await idle(cmPage);
  await cmPage.evaluate((K) => {
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const pago = (id, amount) => ({ id, key: 'manual:' + id, cardId: 'vis', date: '2026-12-05', amount, accountId: 'acc-main', kind: 'manual' });
    // O: lo último que A sincronizó (1 pago).
    const O = clone(S);
    O.cards = [{ id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'acc-main' }];
    O.cardPayments = [pago('pago-1', 10000)]; O.cardCharges = []; O.cardDues = [];
    // Lo de A sin subir: una nota nueva (queda pendiente).
    const local = clone(O); local.notas = [...(O.notas || []), { id: 'n-cel-sin-subir', categoria: 'x', titulo: 'del celular', texto: 'x', fecha: '2026-12-22' }];
    // N: lo que otro equipo subió después (un pago, una compra y una cuenta nuevos).
    const N = clone(O);
    N.cardPayments.push(pago('pago-2-pc', 20000));
    N.cardCharges.push({ id: 'compra-pc', cardId: 'vis', date: '2026-12-20', amount: 30000, mode: 'now1', installments: 1, name: 'Compra PC', category: '' });
    N.accounts.push({ id: 'cuenta-pc', name: 'Cuenta PC', type: 'bank', balance: 5000, currency: 'ARS', icon: '🏦' });
    S = clone(local);
    localStorage.setItem('lifedash_v2', JSON.stringify(local));
    localStorage.setItem('_lastSyncedStateStr', JSON.stringify(O));
    localStorage.setItem('_pendingCloudSave', '1');
    localStorage.setItem('_syncEvents', '[]');
    sessionStorage.setItem(K, JSON.stringify({ state: JSON.stringify(N), _savedAt: 2000, _wid: 'pc', _dev: 'PC' }));
  }, NUBE_K);
  await cmPage.addInitScript(nubePersistente);

  // Arranque 1: carga N con pendiente, combina, deja el ancestro en N y la app se cierra antes del saveState de los 2,5 s.
  await cmPage.reload();
  await cmPage.waitForFunction(() => typeof _estadoCargado !== 'undefined' && _estadoCargado === true, null, { timeout: 15000, polling: 20 });
  const a1 = await cmPage.evaluate(() => ({ s: (S.cardPayments || []).map((x) => x.id), ev: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'boot').map((e) => e.src + '/pend=' + e.pend) }));
  await cmPage.reload();   // cierre: el timer de 2,5 s no llegó a correr (pagehide → _fbFlush no tiene nada en espera)

  // Arranque 2: el que pierde datos. Lo que tenía localStorage justo antes de arrancar (foto del init script).
  await waitForBoot(cmPage);
  const pre = await cmPage.evaluate(() => {
    const leer = (v) => (v && v.startsWith('z1:') ? new TextDecoder().decode(fflate.gunzipSync(_b64ABytes(v.slice(3)))) : v);
    const p = JSON.parse(sessionStorage.getItem('__cmPre2'));
    return { ls: JSON.parse(p.ls), base: JSON.parse(leer(p.base)), pend: p.pend };
  });
  console.log('[arranque 1] boot:', a1.ev.join(', '), '· pagos en S tras combinar:', a1.s.join(','));
  console.log('[antes del arranque 2] pendiente:', pre.pend);
  console.log('[antes del arranque 2] copia local (lifedash_v2):', JSON.stringify(ids(pre.ls)));
  console.log('[antes del arranque 2] ancestro (_lastSyncedStateStr):', JSON.stringify(ids(pre.base)));
  await completeLoginOverlay(cmPage);
  // «Guarda»: el saveState agendado por loadState → _fbSave → la escritura a la nube.
  await expect.poll(() => cmPage.evaluate(async () => (await _DOC().get()).data()._savedAt), { timeout: 20000 }).not.toBe(2000);
  await idle(cmPage);

  const nube = await cmPage.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
  const n = ids(nube);
  console.log('[nube tras el arranque 2]', JSON.stringify(n));
  const faltan = [['pago', 'pago-2-pc', n.pagos], ['compra', 'compra-pc', n.compras], ['cuenta', 'cuenta-pc', n.cuentas]]
    .filter(([, id, lista]) => !lista.includes(id)).map(([tipo, id]) => tipo + ' ' + id);
  expect(n.notas, 'lo del celular llega a la nube').toContain('n-cel-sin-subir');
  expect(faltan, `la nube perdió ${faltan.length} de 3 ítems que había subido el otro equipo`).toEqual([]);
});

// Caso 2 de la auditoría: arranque SIN pendiente desde la nube → antes el ancestro pasaba a la nube nueva pero la copia local quedaba
// días vieja; si después algo marcaba pendiente sin reescribirla (_vigiaSdk / corte de versión) y la app se recargaba, el arranque
// siguiente tomaba lo que faltaba en la copia vieja como borrado. Ahora el arranque guarda la copia local junto con el ancestro.
test('arranque sin pendiente: la copia local queda al día junto con el ancestro; un pendiente posterior no borra nada', async ({ cmPage }) => {
  await idle(cmPage);
  await cmPage.evaluate((K) => {
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const pago = (id, amount) => ({ id, key: 'manual:' + id, cardId: 'vis', date: '2026-12-05', amount, accountId: 'acc-main', kind: 'manual' });
    const O = clone(S);
    O.cards = [{ id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'acc-main' }];
    O.cardPayments = [pago('pago-1', 10000)]; O.cardCharges = []; O.cardDues = [];
    const N = clone(O);
    N.cardPayments.push(pago('pago-2-pc', 20000));
    N.cardCharges.push({ id: 'compra-pc', cardId: 'vis', date: '2026-12-20', amount: 30000, mode: 'now1', installments: 1, name: 'Compra PC', category: '' });
    N.accounts.push({ id: 'cuenta-pc', name: 'Cuenta PC', type: 'bank', balance: 5000, currency: 'ARS', icon: '🏦' });
    S = clone(O);
    localStorage.setItem('lifedash_v2', JSON.stringify(O));
    localStorage.setItem('_lastSyncedStateStr', JSON.stringify(O));
    localStorage.removeItem('_pendingCloudSave');
    sessionStorage.setItem(K, JSON.stringify({ state: JSON.stringify(N), _savedAt: 2000, _wid: 'pc', _dev: 'PC' }));
  }, NUBE_K);
  await cmPage.addInitScript(nubePersistente);

  // Arranque 1 (sin pendiente): adopta N. Después algo marca pendiente sin reescribir la copia local, y la app se recarga.
  await cmPage.reload();
  await cmPage.waitForFunction(() => typeof _estadoCargado !== 'undefined' && _estadoCargado === true, null, { timeout: 15000, polling: 20 });
  await cmPage.evaluate(() => localStorage.setItem('_pendingCloudSave', '1'));
  await cmPage.reload();

  await waitForBoot(cmPage);
  const pre = await cmPage.evaluate(() => JSON.parse(JSON.parse(sessionStorage.getItem('__cmPre2')).ls));
  console.log('[caso 2, antes del arranque 2] copia local:', JSON.stringify(ids(pre)));
  expect(ids(pre).pagos, 'la copia local quedó al día en el arranque 1').toContain('pago-2-pc');
  await completeLoginOverlay(cmPage);
  await cmPage.waitForTimeout(3500);   // deja correr un posible saveState agendado (2,5 s)
  await idle(cmPage);
  const n = ids(JSON.parse(await cmPage.evaluate(async () => _docStateRaw((await _DOC().get()).data()))));
  console.log('[caso 2, nube tras el arranque 2]', JSON.stringify(n));
  expect(n.pagos).toContain('pago-2-pc');
  expect(n.compras).toContain('compra-pc');
  expect(n.cuentas).toContain('cuenta-pc');
});

// Caso 3: arranque SIN SEÑAL con la caché de Firestore más vieja que la copia local. Antes S pasaba a ser la caché; tras una edición la copia
// local quedaba sin el pago p-3 y con un ancestro que sí lo tenía → al volver la señal se borraba de la nube.
for (const conLocal of [true, false]) test(`sin señal con caché vieja y después con señal: no se borra nada (${conLocal ? 'con' : 'sin'} copia local)`, async ({ cmPage }) => {
  await idle(cmPage);
  await cmPage.evaluate(([K, conLocal]) => {
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const pago = (id, amount) => ({ id, key: 'manual:' + id, cardId: 'vis', date: '2026-12-05', amount, accountId: 'acc-main', kind: 'manual' });
    const O = clone(S);
    O.cards = [{ id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'acc-main' }];
    O.cardPayments = [pago('p-1', 100), pago('p-3', 300)]; O.cardCharges = []; O.cardDues = [];
    const C = clone(O); C.cardPayments = [pago('p-1', 100)];          // la caché: anterior a p-3
    const N = clone(O); N.cardPayments.push(pago('p-pc', 20));       // la nube: otro equipo sumó un pago
    if (conLocal) S = clone(O);
    localStorage.setItem('lifedash_v2', conLocal ? JSON.stringify(O) : '{}');
    localStorage.setItem('_lastSyncedStateStr', JSON.stringify(O));
    localStorage.removeItem('_pendingCloudSave');
    sessionStorage.setItem(K, JSON.stringify({ state: JSON.stringify(N), _savedAt: 2000, _wid: 'pc', _dev: 'PC' }));
    sessionStorage.setItem('__cmCache', JSON.stringify({ state: JSON.stringify(C), _savedAt: 1000, _wid: 'viejo', _dev: 'PC' }));
  }, [NUBE_K, conLocal]);
  await cmPage.addInitScript(nubePersistente);
  const cargado = () => cmPage.waitForFunction(() => typeof _estadoCargado !== 'undefined' && _estadoCargado === true, null, { timeout: 20000, polling: 20 });
  await cmPage.reload(); await cargado();
  await cmPage.evaluate(() => { S.notas = [...(S.notas || []), { id: 'n-sin-senal', categoria: 'x', titulo: 'x', texto: 'x', fecha: '2026-12-22' }]; saveState(); sessionStorage.removeItem('__cmCache'); });
  await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
  await expect.poll(() => cmPage.evaluate(async () => (await _DOC().get()).data()._savedAt), { timeout: 20000 }).not.toBe(2000);
  await idle(cmPage);
  const n = ids(await cmPage.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data()))));
  expect(n.notas, 'lo escrito sin señal llega a la nube').toContain('n-sin-senal');
  expect(n.pagos.slice().sort()).toEqual(['p-1', 'p-3', 'p-pc']);
});
