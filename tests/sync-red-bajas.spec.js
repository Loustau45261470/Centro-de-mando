// Red de bajas (red-bajas.js): «nada se borra de la nube si no lo borraste en este equipo». Datos inventados; Firestore es el
// mock en memoria de los fixtures (se vacía al recargar: `recargar` siembra la «nube» y localStorage antes de que arranque la app).
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const idle = (page) => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const eventos = (page, tipo) => page.evaluate((t) => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === t), tipo);
const nube = (page) => page.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
const idsDe = (lista) => (lista || []).map((x) => x.id);
const libro = (page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('_bajasManuales') || '{}')));

function siembra() {
  const s = sessionStorage.getItem('__cmSiembra'); if (!s) return;
  sessionStorage.removeItem('__cmSiembra');
  const { nube: doc, ls } = JSON.parse(s);
  Object.keys(ls || {}).forEach((k) => localStorage.setItem(k, ls[k]));
  window.firebase.firestore().collection('appdata').doc('lifedash_v2').set(doc);
}

// Recarga real. `nubeSt` (estado) reemplaza el documento de la nube como si lo hubiera escrito otro equipo; sin él queda el actual.
async function recargar(page, { nubeSt, ls } = {}) {
  await page.evaluate(async ([st, ls]) => {
    const doc = st ? { state: JSON.stringify(st), _savedAt: 2000, _wid: 'pc', _dev: 'PC' } : (await _DOC().get()).data();
    sessionStorage.setItem('__cmSiembra', JSON.stringify({ nube: doc, ls: ls || {} }));
  }, [nubeSt || null, ls || null]);
  await page.reload();
  await waitForBoot(page);
  await completeLoginOverlay(page);
  await page.waitForFunction(() => _estadoCargado === true, null, { timeout: 20000 });
}

// Datos de partida, subidos por el camino normal. Tarjeta SIN cuenta de pago: no hay pagos automáticos que muevan nada.
async function sembrar(page) {
  await page.addInitScript(siembra);
  await idle(page);
  await page.evaluate(() => {
    const pago = (id) => ({ id, key: 'manual:' + id, cardId: 'vis', date: '2026-12-05', amount: 100, accountId: 'acc-main', kind: 'manual' });
    const mov = (id) => ({ id, date: '2026-12-05', name: id, type: 'expense', amount: 1, currency: 'ARS', accountId: null, category: 'food' });
    S.cards = [{ id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0 }];
    S.cardPayments = [pago('pago-1'), pago('pago-2')]; S.cardCharges = []; S.cardDues = [];
    S.transactions = [mov('mov-1'), mov('mov-2')];
    saveState();
  });
  await idle(page);
  await page.evaluate(() => { localStorage.removeItem('_bajasManuales'); localStorage.setItem('_syncEvents', '[]'); });
  const n = await nube(page);
  expect(idsDe(n.cardPayments)).toEqual(['pago-1', 'pago-2']);
  return n;
}

const nota = (id) => ({ id, categoria: 'x', titulo: id, texto: 'x', fecha: '2026-12-22' });

test('al guardar: un pago que falta por un ancestro equivocado se repone y queda el evento', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(async (n) => {
    S.cardPayments = S.cardPayments.filter((p) => p.id !== 'pago-2');   // se pierde sin que nadie lo borre (sin saveState)
    S.notas = [...(S.notas || []), n];
    await _fbDoSave();
  }, nota('n-nueva'));
  const n = await nube(cmPage);
  expect(idsDe(n.cardPayments)).toEqual(['pago-1', 'pago-2']);
  expect(idsDe(n.notas), 'lo nuevo no se pierde').toContain('n-nueva');
  const r = await cmPage.evaluate(() => ({ s: S.cardPayments.map((p) => p.id), l: JSON.parse(localStorage.getItem('lifedash_v2')).cardPayments.map((p) => p.id) }));
  expect(r).toEqual({ s: ['pago-1', 'pago-2'], l: ['pago-1', 'pago-2'] });
  const ev = await eventos(cmPage, 'bajas-frenadas');
  expect(ev.map((e) => ({ n: e.n, claves: e.claves }))).toEqual([{ n: 1, claves: ['cardPayments|pago-2'] }]);
  await expect(cmPage.locator('#toast')).toContainText('Evité borrar 1 registro que no borraste en este equipo (1 pago de tarjeta)');
  expect(consoleErrors).toEqual([]);
});

test('al arrancar con pendiente: copia local vieja + ancestro nuevo no le saca nada a la nube', async ({ cmPage, consoleErrors }) => {
  const N = await sembrar(cmPage);
  const local = JSON.parse(JSON.stringify(N));
  local.cardPayments = local.cardPayments.filter((p) => p.id !== 'pago-2');
  local.notas = [...(local.notas || []), nota('n-sin-subir')];
  await recargar(cmPage, { nubeSt: N, ls: { lifedash_v2: JSON.stringify(local), _lastSyncedStateStr: JSON.stringify(N), _pendingCloudSave: '1', _syncEvents: '[]' } });
  expect(await cmPage.evaluate(() => S.cardPayments.map((p) => p.id))).toEqual(['pago-1', 'pago-2']);
  expect((await eventos(cmPage, 'bajas-frenadas')).map((e) => e.donde)).toEqual(['arranque']);
  await expect.poll(async () => idsDe((await nube(cmPage)).notas), { timeout: 20000 }).toContain('n-sin-subir');
  await idle(cmPage);
  expect(idsDe((await nube(cmPage)).cardPayments)).toEqual(['pago-1', 'pago-2']);
  expect(consoleErrors).toEqual([]);
});

test('una baja hecha con el borrado de la interfaz llega a la nube; si el registro vuelve, sale del libro', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  cmPage.once('dialog', (d) => d.accept());
  await cmPage.evaluate(() => deleteTransaction('mov-2'));
  await idle(cmPage);
  expect(idsDe((await nube(cmPage)).transactions)).toEqual(['mov-1']);
  expect(await libro(cmPage)).toContain('transactions|mov-2');
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  await cmPage.evaluate(() => { S.transactions.push({ ...S.transactions[0], id: 'mov-2' }); saveState(); });
  expect(await libro(cmPage)).not.toContain('transactions|mov-2');
  expect(consoleErrors).toEqual([]);
});

test('borrar y cerrar antes de que suba (2 s): la baja llega a la nube al reabrir', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  cmPage.once('dialog', (d) => d.accept());
  await cmPage.evaluate(() => { deleteTransaction('mov-2'); clearTimeout(_fbSaveTid); _fbSaveTid = null; });   // la app muere antes de subir
  expect(idsDe((await nube(cmPage)).transactions), 'todavía no subió').toEqual(['mov-1', 'mov-2']);
  await recargar(cmPage);
  await expect.poll(async () => idsDe((await nube(cmPage)).transactions), { timeout: 20000 }).toEqual(['mov-1']);
  await idle(cmPage);
  expect(await cmPage.evaluate(() => S.transactions.map((t) => t.id))).toEqual(['mov-1']);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('una baja hecha en OTRO equipo se respeta al guardar (no revive)', async ({ cmPage, consoleErrors }) => {
  const N = await sembrar(cmPage);
  N.cardPayments = N.cardPayments.filter((p) => p.id !== 'pago-2');
  await cmPage.evaluate(async ([N, n]) => {
    S.notas = [...(S.notas || []), n];
    saveState();   // con el guardado en espera, lo que llega de la nube no se aplica encima: lo resuelve el merge
    await _DOC().set({ state: JSON.stringify(N), _savedAt: Date.now() + 1000, _wid: 'pc', _dev: 'PC' });
  }, [N, nota('n-aca')]);
  await idle(cmPage);
  const n = await nube(cmPage);
  expect(idsDe(n.cardPayments)).toEqual(['pago-1']);
  expect(idsDe(n.notas)).toContain('n-aca');
  expect(await cmPage.evaluate(() => S.cardPayments.map((p) => p.id))).toEqual(['pago-1']);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('una baja hecha en OTRO equipo se respeta al arrancar con pendiente', async ({ cmPage, consoleErrors }) => {
  const N = await sembrar(cmPage);
  const local = JSON.parse(JSON.stringify(N)); local.notas = [...(local.notas || []), nota('n-sin-subir')];
  const N2 = JSON.parse(JSON.stringify(N)); N2.cardPayments = N2.cardPayments.filter((p) => p.id !== 'pago-2');
  await recargar(cmPage, { nubeSt: N2, ls: { lifedash_v2: JSON.stringify(local), _lastSyncedStateStr: JSON.stringify(N), _pendingCloudSave: '1', _syncEvents: '[]' } });
  await expect.poll(async () => idsDe((await nube(cmPage)).notas), { timeout: 20000 }).toContain('n-sin-subir');
  await idle(cmPage);
  expect(idsDe((await nube(cmPage)).cardPayments)).toEqual(['pago-1']);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('editar una compra en cuotas (regenera los gastos por mes) no deja cuotas viejas repuestas', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  cmPage.on('dialog', (d) => d.accept());
  await cmPage.click('.nav-btn[data-tab="finanzas"]');
  await cmPage.evaluate(() => {
    window.getActiveDate = () => '2026-12-10';
    S.cardPayments = [];   // sin pagos: la compra se puede editar entera
    S.cardCharges = [{ id: 'cc-hel', cardId: 'vis', date: '2026-09-05', amount: 60000, mode: 'deferred', installments: 6, consumeMonths: 6, name: 'Heladera', category: '' }];
    materializeCardExpenses();
    saveState();
  });
  await idle(cmPage);
  const cuotas = (st) => (st.transactions || []).filter((t) => t.cardChargeId === 'cc-hel').map((t) => t.id).sort();
  expect(cuotas(await nube(cmPage))).toEqual(['09', '10', '11', '12'].map((m) => 'cc:cc-hel:2026-' + m));
  await cmPage.evaluate(() => openEditCardCharge('cc-hel'));
  await expect(cmPage.locator('#modal-add-txn')).toHaveClass(/open/);
  await cmPage.fill('#ccChDate', '2026-11-05');
  await cmPage.click('#txnSaveBtn');
  await expect(cmPage.locator('#modal-add-txn')).not.toHaveClass(/open/);
  await idle(cmPage);
  const s = cuotas(await cmPage.evaluate(() => JSON.parse(JSON.stringify(S))));
  expect(s).toEqual(['cc:cc-hel:2026-11', 'cc:cc-hel:2026-12']);
  expect(cuotas(await nube(cmPage))).toEqual(s);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('lo que pasa al archivo por año no cuenta como baja', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => {
    for (let i = 0; i < 24; i++) S.transactions.push({ id: 'v25-' + i, date: '2025-0' + (1 + (i % 9)) + '-10', name: 'viejo ' + i, type: 'expense', amount: 1, currency: 'ARS', accountId: null, category: 'food' });
    saveState();
  });
  await idle(cmPage);
  const r = await cmPage.evaluate(async () => { CMAnual.equiposAlDia = () => true; return CMAnual.archivar(2025, { confirmo: true }); });
  expect(r.ok, JSON.stringify(r)).toBeTruthy();
  await cmPage.evaluate(() => { S.notas = [{ id: 'n-post', categoria: 'x', titulo: 'x', texto: 'x', fecha: '2026-12-22' }]; saveState(); });
  await idle(cmPage);
  expect(idsDe((await nube(cmPage)).transactions).filter((i) => i.startsWith('v25-')), 'salieron de la nube').toEqual([]);
  expect(await cmPage.evaluate(() => S.transactions.filter((t) => t.id.startsWith('v25-')).length), 'siguen a la vista').toBe(24);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  expect(await eventos(cmPage, 'red-bajas-error')).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('un guardado forzado queda exento y, si la red falla, se registra y se guarda igual', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(async () => {
    S.cardPayments = S.cardPayments.filter((p) => p.id !== 'pago-2');
    _forceSaveOnce = true; await _fbDoSave();
  });
  expect(idsDe((await nube(cmPage)).cardPayments)).toEqual(['pago-1']);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  await cmPage.evaluate(async (n) => {
    CMRedBajas.faltantes = () => { throw new TypeError('rota a propósito'); };
    S.notas = [...(S.notas || []), n];
    await _fbDoSave();
  }, nota('n-con-error'));
  expect(idsDe((await nube(cmPage)).notas)).toContain('n-con-error');
  expect((await eventos(cmPage, 'red-bajas-error')).map((e) => e.donde + '/' + e.msg)).toEqual(['guardar/TypeError']);
  expect(consoleErrors).toEqual([]);
});
