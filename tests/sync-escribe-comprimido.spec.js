// Paso B del guardado comprimido: la app ESCRIBE `stateZ` (base64 de gzip del JSON UTF-8 de S) + `fmt: 2` y borra `state`.
// Sin CompressionStream escribe `state` como siempre y borra `stateZ`/`fmt`. Los topes de tamaño miden lo que se escribe.
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const zlib = require('zlib');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const PATH = 'appdata/lifedash_v2';
const tx = (id) => ({ id, date: '2026-12-01', name: id, type: 'expense', amount: 1 });
const deZ = (z) => JSON.parse(zlib.gunzipSync(Buffer.from(z, 'base64')).toString('utf8'));
const aZ = (obj) => zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64');
const leerDoc = (page, id) => page.evaluate(async (id) => { const d = await _db.collection('appdata').doc(id).get(); return d.exists ? d.data() : null; }, id || 'lifedash_v2');

// Espera el próximo "guardar-fin" tras disparar un saveState y devuelve su resultado.
// La escritura comprimida está pausada en producción (2026-12-14); estos tests la reactivan para seguir cubriéndola.
test.beforeEach(async ({ cmPage }) => { await cmPage.evaluate(() => { _ESCRITURA_Z_PAUSADA = false; }); });

async function guardarYEsperar(page) {
  await page.evaluate(() => { localStorage.setItem('_syncEvents', '[]'); saveState(); });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').some((e) => e.tipo === 'guardar-fin'), null, { timeout: 15000 });
  return page.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents')).find((e) => e.tipo === 'guardar-fin').res);
}

test('un guardado deja stateZ + fmt 2 y SIN state; descomprimido es el JSON de S', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-z', categoria: 'aprendizaje', titulo: 'Ñandú — árbol 🌳', texto: 'acentos áéíóú y emoji 🚀', fecha: '2026-12-01' }];
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    return { keys: Object.keys(d).sort(), z: d.stateZ, fmt: d.fmt, state: d.state, sync: _lastSyncedState, wid: d._wid, savedAt: d._savedAt };
  });
  expect(r.state, 'no queda el campo state').toBeUndefined();
  expect(r.fmt).toBe(2);
  expect(r.keys).toEqual(expect.arrayContaining(['stateZ', 'fmt', '_wid', '_savedAt']));
  expect(r.keys).not.toContain('state');
  const obj = deZ(r.z);   // Node lo descomprime con el gzip estándar
  expect(obj.notas.map(n => n.id)).toEqual(['n-z']);
  expect(obj.notas[0].titulo).toBe('Ñandú — árbol 🌳');
  expect(obj).toEqual(r.sync);   // lo escrito es exactamente lo que la app tiene como última versión subida
  expect(consoleErrors).toEqual([]);
});

test('doc remoto previo con state: tras guardar queda solo stateZ (state borrado)', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    await _DOC().set({ state: JSON.stringify({ transactions: Array.from({ length: 4 }, (_, i) => ({ id: 't-v-' + i, date: '2026-12-01', name: 'v', type: 'expense', amount: 1 })) }), _savedAt: 4000, _wid: 'pc', _dev: 'PC' });
    _lastSyncedSavedAt = null; _lastSyncedState = null;
    S = { transactions: [{ id: 't-local-nueva', date: '2026-12-02', name: 'y', type: 'expense', amount: 2 }] };
    await _fbDoSave();
    return await (async () => (await _DOC().get()).data())();
  });
  expect(r.state, 'el state viejo no queda (los clientes viejos leerían una versión desactualizada)').toBeUndefined();
  expect(r.fmt).toBe(2);
  const obj = deZ(r.stateZ);
  expect(obj.transactions.map(t => t.id)).toEqual(expect.arrayContaining(['t-v-0', 't-local-nueva']));
  expect(consoleErrors).toEqual([]);
});

test('sin CompressionStream: escribe state como siempre y borra stateZ/fmt', async ({ cmPage, consoleErrors }) => {
  await cmPage.addInitScript(() => { delete window.CompressionStream; });
  await cmPage.reload();
  await waitForBoot(cmPage);
  await completeLoginOverlay(cmPage);
  const st = { transactions: Array.from({ length: 4 }, (_, i) => ({ id: 't-sc-' + i, date: '2026-12-01', name: 'v', type: 'expense', amount: 1 })) };
  const r = await cmPage.evaluate(async ({ st, z }) => {
    const hay = typeof CompressionStream;
    await _DOC().set({ stateZ: z, fmt: 2, _savedAt: 4000, _wid: 'pc', _dev: 'PC' });   // un stateZ viejo NO puede quedar ganándole al state nuevo
    _lastSyncedSavedAt = 4000; _lastSyncedState = JSON.parse(JSON.stringify(st));
    S = JSON.parse(JSON.stringify(st));
    S.notas = [{ id: 'n-sin-cs', categoria: 'aprendizaje', titulo: 'sin compresión', texto: 'x', fecha: '2026-12-01' }];
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    return { hay, state: d.state, stateZ: d.stateZ, fmt: d.fmt, keys: Object.keys(d) };
  }, { st, z: aZ(st) });
  expect(r.hay).toBe('undefined');
  expect(typeof r.state).toBe('string');
  expect(JSON.parse(r.state).notas.map(n => n.id)).toContain('n-sin-cs');
  expect(r.stateZ).toBeUndefined();
  expect(r.fmt).toBeUndefined();
  expect(consoleErrors).toEqual([]);
});

test('flush (cierre / segundo plano): escribe stateZ comprimido sin streams (fflate) y sin esperar la compresión async; el guardado normal siguiente sigue en stateZ', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-flush', categoria: 'aprendizaje', titulo: 'cierre', texto: 'x', fecha: '2026-12-01' }];
    await _fbDoSave();                                    // normal: stateZ
    const normal = Object.keys((await _DOC().get()).data());
    // la compresión nunca termina (la página se congela): el flush igual tiene que escribir
    const cs0 = window._estadoZ; window._estadoZ = _estadoZ = () => new Promise(() => {});
    S.notas = [...S.notas, { id: 'n-flush-2', categoria: 'aprendizaje', titulo: 'cierre 2', texto: 'y', fecha: '2026-12-01' }];
    const dec0 = window.DecompressionStream; window.DecompressionStream = class { constructor() { throw new Error('el flush no debe usar streams'); } };   // la nube está en stateZ: se lee del memo
    const r1 = await Promise.race([_fbDoSave({ flush: true }).then(() => 'fin'), new Promise(r => setTimeout(() => r('colgado'), 3000))]);
    const d = (await _DOC().get()).data();
    const flushKeys = Object.keys(d);
    const notasFlush = d.stateZ ? JSON.parse(new TextDecoder().decode(fflate.gunzipSync(_b64ABytes(d.stateZ)))).notas.map(n => n.id) : null;
    _estadoZ = cs0; window.DecompressionStream = dec0;
    S.notas = [...S.notas, { id: 'n-flush-3', categoria: 'aprendizaje', titulo: 'cierre 3', texto: 'z', fecha: '2026-12-01' }];
    await _fbDoSave();
    const d2 = (await _DOC().get()).data();
    return { normal, r1, flushKeys, notasFlush, vuelta: Object.keys(d2), notasVuelta: d2.stateZ ? JSON.parse(await _docStateRaw(d2)).notas.map(n => n.id) : null };
  });
  expect(r.normal).toContain('stateZ');
  expect(r.r1, 'el flush no espera la compresión').toBe('fin');
  expect(r.flushKeys).toContain('stateZ');
  expect(r.flushKeys).toContain('fmt');
  expect(r.flushKeys).not.toContain('state');
  expect(r.notasFlush).toEqual(['n-flush', 'n-flush-2']);
  expect(r.vuelta).toContain('stateZ');
  expect(r.vuelta).not.toContain('state');
  expect(r.notasVuelta).toEqual(['n-flush', 'n-flush-2', 'n-flush-3']);
  expect(consoleErrors).toEqual([]);
});

test('snap_* y bak_* se escriben comprimidos; restaurarSnap, restaurarBackup y el historial los abren', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-snap', categoria: 'aprendizaje', titulo: 'para el snap', texto: 'x', fecha: '2026-12-01' }];
    const crudo = JSON.stringify(S);
    const t = Date.now() - 5000;
    await _saveSnap(crudo, t);
    localStorage.removeItem('_lastBackupDay');
    await _maybeBackup(crudo);
    const hoy = new Date().toISOString().slice(0, 10);
    const snap = (await _db.collection('appdata').doc('snap_' + t).get()).data();
    const bak = (await _db.collection('appdata').doc('bak_' + hoy).get()).data();
    return { t, hoy, snap: { z: snap.stateZ, fmt: snap.fmt, state: snap.state, savedAt: snap.savedAt }, bak: { z: bak.stateZ, fmt: bak.fmt, state: bak.state } };
  });
  for (const k of ['snap', 'bak']) {
    expect(r[k].state, k + ' sin campo state').toBeUndefined();
    expect(r[k].fmt, k).toBe(2);
    expect(deZ(r[k].z).notas.map(n => n.id), k).toEqual(['n-snap']);
  }
  expect(r.snap.savedAt).toBe(r.t);

  // restaurarSnap / restaurarBackup abren el formato nuevo
  const rest = await cmPage.evaluate(async ({ t, hoy }) => {
    window.confirm = () => true;
    _zMemo = null; _zLeido = null;   // sin los memos: se descomprime de verdad
    S = {}; _forceSaveOnce = false;
    await restaurarSnap('snap_' + t);
    for (let i = 0; i < 100 && !(S.notas || []).some(n => n.id === 'n-snap'); i++) await new Promise(r => setTimeout(r, 20));
    const dSnap = (S.notas || []).some(n => n.id === 'n-snap');
    S = {};
    await restaurarBackup(hoy);
    for (let i = 0; i < 100 && !(S.notas || []).some(n => n.id === 'n-snap'); i++) await new Promise(r => setTimeout(r, 20));
    return { dSnap, dBak: (S.notas || []).some(n => n.id === 'n-snap') };
  }, { t: r.t, hoy: r.hoy });
  expect(rest).toEqual({ dSnap: true, dBak: true });

  // el historial lista la versión comprimida y abre su detalle (la compara con lo de ahora)
  await cmPage.evaluate(() => { S.notas = []; return CMHistorial.open(); });
  await expect(cmPage.locator('#hv-overlay.open')).toBeVisible();
  const item = cmPage.locator('.hv-item').first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(cmPage.locator('.hv-cambios, .hv-igual').first()).toBeVisible();
  await expect(cmPage.locator('.hv-body')).not.toContainText('No se pudo');
  expect(consoleErrors).toEqual([]);
});

test('merge 3 vías con la nube en stateZ y otro dispositivo escribiendo en el medio: no se pierde nada', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async ({ PATH }) => {
    // 1) sesión confirmada: el primer guardado deja la nube en stateZ
    S.transactions = Array.from({ length: 8 }, (_, i) => ({ id: 't-base-' + i, date: '2026-12-01', name: 'b', type: 'expense', amount: 1 }));
    await _fbDoSave();
    const vieja = JSON.parse(JSON.stringify((await _DOC().get()).data()));   // lo que ve el iPhone (caché vieja)
    // 2) otro dispositivo escribe en el medio (también comprimido)
    const base = JSON.parse(await _docStateRaw(vieja));
    const nueva = JSON.parse(JSON.stringify(base)); nueva.transactions = [{ id: 't-pc-nueva', date: '2026-12-01', name: 'pc', type: 'expense', amount: 1 }, ...nueva.transactions];
    await _DOC().set({ stateZ: await _comprimirEstado(JSON.stringify(nueva)), fmt: 2, state: firebase.firestore.FieldValue.delete(), _wid: 'pc', _savedAt: vieja._savedAt + 5000, _dev: 'PC' }, { merge: true });
    window.__cmLecturaVieja = { [PATH]: vieja };
    // 3) cambio local con la lectura vieja → la transacción detecta que está vieja y recalcula sobre la nube real
    S.transactions = [{ id: 't-iphone', date: '2026-12-02', name: 'i', type: 'expense', amount: 1 }, ...S.transactions];
    await _fbDoSave();
    window.__cmLecturaVieja = null;
    const d = (await _DOC().get()).data();
    return { keys: Object.keys(d), z: d.stateZ, ev: JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'lectura-vieja').length };
  }, { PATH });
  await cmPage.waitForFunction(() => !_fbSaveInProgress);
  const ids = deZ(r.z).transactions.map(t => t.id);
  expect(ids, 'lo del otro dispositivo sigue').toContain('t-pc-nueva');
  expect(ids, 'lo local se subió').toContain('t-iphone');
  expect(ids).toEqual(expect.arrayContaining(['t-base-0', 't-base-7']));
  expect(r.keys).not.toContain('state');
  expect(r.ev, 'pasó por la rama de lectura vieja').toBeGreaterThan(0);
  expect(consoleErrors).toEqual([]);
});

test('recarga real tras guardar comprimido: vuelve el mismo S', async ({ cmPage, consoleErrors }) => {
  const guardado = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-recarga', categoria: 'aprendizaje', titulo: 'Ñandú 🌳', texto: 'sobrevive a la recarga', fecha: '2026-12-01' }];
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    // La copia local NO tiene la nota: si vuelve, vino de la nube comprimida.
    const loc = JSON.parse(localStorage.getItem('lifedash_v2')); loc.notas = []; localStorage.setItem('lifedash_v2', JSON.stringify(loc));
    return { doc: d, esperado: JSON.parse(JSON.stringify(S)).notas };
  });
  expect(guardado.doc.stateZ).toBeTruthy();
  expect(guardado.doc.state).toBeUndefined();
  await cmPage.addInitScript((doc) => {   // el mock vive en memoria: la "nube" reaparece tras recargar
    window.firebase.firestore().collection('appdata').doc('lifedash_v2').set(doc);
  }, guardado.doc);
  await cmPage.reload();
  await waitForBoot(cmPage);
  await completeLoginOverlay(cmPage);
  const r = await cmPage.evaluate(() => ({ src: JSON.parse(localStorage.getItem('_loadDiag')).src, notas: JSON.parse(JSON.stringify(S.notas || [])) }));
  expect(r.src).toBe('cloud');
  expect(r.notas).toEqual(guardado.esperado);
  expect(consoleErrors).toEqual([]);
});

test.describe('los topes de tamaño miden lo que se escribe (comprimido)', () => {
  test('crudo > 900000 bytes pero comprimido chico: se guarda sin bloqueo y el espacio marca poco', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(() => { S.notas = [{ id: 'n-grande', categoria: 'aprendizaje', titulo: 'grande', texto: 'ñ'.repeat(520000), fecha: '2026-12-01' }]; });
    const m = await cmPage.evaluate(async () => {
      const crudo = new TextEncoder().encode(JSON.stringify(S)).length;
      const e = await CMArchivo.medirEscrito();
      return { crudo, escrito: e.total, pct: e.pct, comprimido: e.comprimido, medirCrudo: CMArchivo.medir().total, techo: CMArchivo.BLOQUEO };
    });
    expect(m.crudo).toBeGreaterThan(m.techo);
    expect(m.medirCrudo).toBe(m.crudo);   // el reparto crudo de espacio() sigue en bytes UTF-8
    expect(m.comprimido).toBe(true);
    expect(m.escrito).toBeLessThan(20000);
    expect(m.pct).toBeLessThan(0.05);
    expect(await guardarYEsperar(cmPage)).toBe('ok');
    const d = await leerDoc(cmPage);
    expect(d.stateZ.length).toBeLessThan(20000);
    expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBeNull();
    await expect(cmPage.locator('#archivo-banner.abierto')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('comprimido por encima del tope: bloquea como hoy y el aviso usa el tamaño escrito', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(() => {
      // 750000 bytes al azar → base64 ≈ 1.0 MB de texto casi incompresible: el gzip + base64 queda sobre 900000.
      const b = new Uint8Array(750000); for (let i = 0; i < b.length; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(i + 65536, b.length)));
      let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      S.notas = [{ id: 'n-azar', categoria: 'aprendizaje', titulo: 'azar', texto: btoa(bin), fecha: '2026-12-01' }];
    });
    const antes = await leerDoc(cmPage);   // la nube ya tiene el arranque; el bloqueo no la toca
    const m = await cmPage.evaluate(async () => { const e = await CMArchivo.medirEscrito(); return { escrito: e.total, pct: e.pct, techo: CMArchivo.BLOQUEO }; });
    expect(m.escrito).toBeGreaterThan(m.techo);
    expect(await guardarYEsperar(cmPage)).toBe('bloqueado-tamano');
    expect(await cmPage.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
    expect((await leerDoc(cmPage))._savedAt, 'no se escribió nada').toBe(antes._savedAt);
    const banner = cmPage.locator('#archivo-banner.abierto');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(String(Math.round(m.pct * 100)) + '%');
    consoleErrors.length = 0;   // el console.error del bloqueo es esperado
  });

  test('espacio() informa el tamaño escrito y el crudo', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(() => { S.notas = [{ id: 'n-e', categoria: 'aprendizaje', titulo: 'e', texto: 'a'.repeat(300000), fecha: '2026-12-01' }]; });
    const r = await cmPage.evaluate(async () => {
      const logs = []; const l0 = console.log; console.log = (...a) => { logs.push(a.join(' ')); };
      const m = await window.espacio();
      console.log = l0;
      return { logs, escrito: m.total, crudo: m.crudo };
    });
    expect(r.crudo).toBeGreaterThan(300000);
    expect(r.escrito).toBeLessThan(r.crudo / 5);
    expect(r.logs.join('\n')).toMatch(/Documento: .* de 1\.00 MB/);
    expect(consoleErrors).toEqual([]);
  });
});

// El indicador de tamaño de la barra de estado (#tk-size) muestra lo que ocupa de verdad (comprimido), no el JSON crudo.
test('indicador de tamaño: muestra lo escrito comprimido, no el crudo', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(90000);   // el indicador recalcula cada 30 s
  const m = await cmPage.evaluate(async () => {
    S.relleno = Array.from({ length: 4000 }, (_, i) => ({ id: 'r' + i, texto: 'repetido repetido repetido ' + (i % 7) }));
    saveState(); await new Promise(r => setTimeout(r, 2500)); while (_fbSaveInProgress) await new Promise(r => setTimeout(r, 100));
    const x = await CMArchivo.medirEscrito();
    return { crudo: x.crudo, total: x.total };
  });
  expect(m.total).toBeLessThan(m.crudo / 3);
  const kb = n => Math.round(n / 1024) + 'K';
  await expect.poll(() => cmPage.locator('#tk-size').textContent(), { timeout: 40000 }).toBe(kb(m.total));
  expect(consoleErrors).toEqual([]);
});
