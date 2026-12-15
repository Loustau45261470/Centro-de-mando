// Paso A del guardado comprimido: TODO lector entiende el campo `stateZ` (base64 de gzip del JSON UTF-8 de S,
// junto con `fmt: 2`) además del `state` de siempre. (La escritura comprimida del paso B se prueba en sync-escribe-comprimido.spec.js.)
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const zlib = require('zlib');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
// La escritura comprimida está pausada en producción (2026-12-14); este archivo la reactiva para cubrir el formato.
test.beforeEach(async ({ cmPage }) => { await cmPage.evaluate(() => { _ESCRITURA_Z_PAUSADA = false; }); });

const PATH = 'appdata/lifedash_v2';
const estadoNube = () => ({
  notas: [{ id: 'n-comprimida', categoria: 'aprendizaje', titulo: 'Ñandú — árbol 🌳', texto: 'acentos áéíóú y emoji 🚀', fecha: '2026-12-01' }],
  transactions: Array.from({ length: 12 }, (_, i) => ({ id: 't-z-' + i, date: '2026-12-01', name: 'x', type: 'expense', amount: i + 1 })),
});
const aZ = (obj) => zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64');

// Devuelve S (tras cargar) con el doc de la nube en el formato pedido.
async function cargarCon(page, forma, st, stZ) {
  return page.evaluate(async ({ forma, st, stZ }) => {
    const doc = forma === 'z' ? { stateZ: stZ, fmt: 2, _savedAt: 5000, _wid: 'pc', _dev: 'PC' } : { state: JSON.stringify(st), _savedAt: 5000, _wid: 'pc', _dev: 'PC' };
    await _DOC().set(doc);
    _lastSyncedSavedAt = null; _lastSyncedState = null;
    await loadState();
    return { S: JSON.parse(JSON.stringify(S)), src: JSON.parse(localStorage.getItem('_loadDiag')).src, last: _lastSyncedSavedAt };
  }, { forma, st, stZ });
}

test('arranque: un doc con solo stateZ se carga igual que uno con state', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const viejo = await cargarCon(cmPage, 'state', st, null);
  const nuevo = await cargarCon(cmPage, 'z', st, aZ(st));
  expect(viejo.src).toBe('cloud');
  expect(nuevo.src, 'se leyó de la nube, no de la copia local').toBe('cloud');
  expect(nuevo.last).toBe(5000);
  expect(nuevo.S.notas.map(n => n.id)).toContain('n-comprimida');
  expect(nuevo.S).toEqual(viejo.S);
  expect(consoleErrors).toEqual([]);
});

test('listener en vivo: stateZ se aplica igual que state; con state sigue siendo síncrono', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const r = await cmPage.evaluate(async ({ st, z }) => {
    const cb = (window.__cmSnapCbs || []).filter(x => x.path === 'appdata/lifedash_v2').pop().cb;
    _lastSyncedSavedAt = 5000000;   // las versiones de abajo son posteriores (sin esto, una más vieja que el arranque real se ignora)
    const snap = (data) => ({ exists: true, metadata: { fromCache: false }, data: () => data });
    // 1) formato viejo: se aplica dentro de la misma llamada (nada de await de por medio)
    cb(snap({ state: JSON.stringify(st), _savedAt: 6000000, _wid: 'w-viejo', _dev: 'PC' }));
    const sincrono = (S.notas || []).some(n => n.id === 'n-comprimida');
    const viejo = JSON.parse(JSON.stringify(S));
    // 2) formato nuevo con otro contenido de notas
    const st2 = JSON.parse(JSON.stringify(st)); st2.notas[0].id = 'n-comprimida-2';
    const z2 = await _comprimirEstado(JSON.stringify(st2));
    cb(snap({ stateZ: z2, fmt: 2, _savedAt: 7000000, _wid: 'w-nuevo', _dev: 'PC' }));
    for (let i = 0; i < 100 && !(S.notas || []).some(n => n.id === 'n-comprimida-2'); i++) await new Promise(r => setTimeout(r, 20));
    return { sincrono, viejo, nuevoId: (S.notas || []).map(n => n.id), last: _lastSyncedSavedAt, z };
  }, { st, z: aZ(st) });
  expect(r.sincrono, 'con state el apply ocurre sin esperar').toBe(true);
  expect(r.nuevoId).toContain('n-comprimida-2');
  expect(r.last).toBe(7000000);
  expect(consoleErrors).toEqual([]);
});

test('_syncOnFocus y restaurarSnap leen stateZ', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const r = await cmPage.evaluate(async ({ st, z }) => {
    await _DOC().set({ stateZ: z, fmt: 2, _savedAt: 8000000, _wid: 'pc-z', _dev: 'PC' });
    _lastSyncedSavedAt = 1000; _lastSyncedState = JSON.parse(JSON.stringify(S));
    await _syncOnFocus();
    const enfoque = (S.notas || []).some(n => n.id === 'n-comprimida');
    await _db.collection('appdata').doc('snap_123').set({ stateZ: z, fmt: 2 });
    S = {}; window.confirm = () => true; _forceSaveOnce = false;
    await restaurarSnap('snap_123');
    for (let i = 0; i < 100 && !(S.notas || []).some(n => n.id === 'n-comprimida'); i++) await new Promise(r => setTimeout(r, 20));
    return { enfoque, snap: (S.notas || []).some(n => n.id === 'n-comprimida') };
  }, { st, z: aZ(st) });
  expect(r.enfoque).toBe(true);
  expect(r.snap).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('guardar con la nube en stateZ: el merge ve lo de la nube (y desde el paso B se vuelve a escribir stateZ)', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const r = await cmPage.evaluate(async ({ z }) => {
    await _DOC().set({ stateZ: z, fmt: 2, _savedAt: 9000, _wid: 'pc-z', _dev: 'PC' });
    _lastSyncedSavedAt = null; _lastSyncedState = null;
    S = { transactions: [{ id: 't-local-nueva', date: '2026-12-02', name: 'y', type: 'expense', amount: 2 }] };   // arranque con un cambio propio real: rescate + merge
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    const ds = d.stateZ ? JSON.parse(await _docStateRaw(d)) : null;
    return { tieneState: typeof d.state, tieneZ: typeof d.stateZ, notas: ds && (ds.notas || []).map(n => n.id), tx: ds && (ds.transactions || []).map(t => t.id) };
  }, { z: aZ(st) });
  expect(r.tieneZ, 'la escritura es stateZ (paso B)').toBe('string');
  expect(r.tieneState, 'y el state viejo ya no está').toBe('undefined');
  expect(r.notas, 'lo de la nube (comprimido) no se perdió').toContain('n-comprimida');
  expect(r.tx).toEqual(expect.arrayContaining(['t-z-0', 't-local-nueva']));
  expect(consoleErrors).toEqual([]);
});

test('login: con stateZ la nube NO está vacía (no se sube la copia local encima)', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const z = aZ(st);
  await cmPage.addInitScript((z) => {   // corre después del mock de firebase, en cada carga: siembra la nube y registra cada set()
    const fs0 = window.firebase.firestore;
    const envuelta = function () {
      const f = fs0.apply(this, arguments), c0 = f.collection;
      f.collection = (n) => { const c = c0(n), d0 = c.doc; c.doc = (id) => { const d = d0(id), s0 = d.set; d.set = (data, o) => { (window.__sets = window.__sets || []).push({ id, keys: Object.keys(data) }); return s0(data, o); }; return d; }; return c; };
      return f;
    };
    Object.assign(envuelta, fs0);
    window.firebase.firestore = envuelta;
    fs0().collection('appdata').doc('lifedash_v2').set({ stateZ: z, fmt: 2, _savedAt: 111, _wid: 'pc-z', _dev: 'PC' });
  }, z);
  await cmPage.reload();
  await waitForBoot(cmPage);
  await completeLoginOverlay(cmPage);
  await cmPage.waitForTimeout(500);
  const r = await cmPage.evaluate(async () => ({ sets: window.__sets || [], fuente: JSON.parse(localStorage.getItem('_loadDiag')).src, notas: (S.notas || []).map(n => n.id) }));
  // El arranque ya leyó el stateZ de la nube (no cayó a la copia local) y el login NO hizo el bootstrap {state, _savedAt} de "nube vacía".
  expect(r.fuente).toBe('cloud');
  expect(r.notas).toContain('n-comprimida');
  expect(r.sets.filter(x => x.keys.join() === 'state,_savedAt'), 'bootstrap de login sobre una nube que no está vacía').toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('ida y vuelta: _comprimirEstado → _docStateRaw devuelve exactamente el mismo string', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    const crudo = JSON.stringify({ a: 'Ñandú — áéíóú ü ¿¡? 日本語 🌳🚀', n: Array.from({ length: 3000 }, (_, i) => ({ i, t: 'línea ' + i })) });
    const z = await _comprimirEstado(crudo);
    const vuelta = await _docStateRaw({ stateZ: z, fmt: 2 });
    return { igual: vuelta === crudo, len: crudo.length, zlen: z.length, base64: /^[A-Za-z0-9+/]+=*$/.test(z), viejo: await _docStateRaw({ state: 'abc' }), nada: await _docStateRaw({}), nul: await _docStateRaw(null) };
  });
  expect(r.igual).toBe(true);
  expect(r.base64).toBe(true);
  expect(r.zlen).toBeLessThan(r.len / 2);
  expect(r.viejo).toBe('abc');
  expect(r.nada).toBeNull();
  expect(r.nul).toBeNull();
  // el formato es el estándar: Node lo descomprime igual
  const z = aZ({ k: 'ñ🌳' });
  const dentro = await cmPage.evaluate(async (z) => _docStateRaw({ stateZ: z }), z);
  expect(dentro).toBe(JSON.stringify({ k: 'ñ🌳' }));
  expect(consoleErrors).toEqual([]);
});

test('sin DecompressionStream y doc solo stateZ: no se aplica nada, hay aviso visible y evento en el diario', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const r = await cmPage.evaluate(async ({ z }) => {
    delete window.DecompressionStream;
    S.notas = [{ id: 'n-local-intacta', categoria: 'aprendizaje', titulo: 'local', texto: 'x', fecha: '2026-12-01' }];
    const antes = JSON.stringify(S);
    await _DOC().set({ stateZ: z, fmt: 2, _savedAt: 9000000, _wid: 'pc-z', _dev: 'PC' });
    _lastSyncedSavedAt = 1000; _lastSyncedState = JSON.parse(antes);
    await _syncOnFocus();
    const cb = (window.__cmSnapCbs || []).filter(x => x.path === 'appdata/lifedash_v2').pop().cb;
    cb({ exists: true, metadata: { fromCache: false }, data: () => ({ stateZ: z, fmt: 2, _savedAt: 9100000, _wid: 'pc-z2', _dev: 'PC' }) });
    await new Promise(r => setTimeout(r, 200));
    await _fbDoSave();   // la lectura de la nube no se entiende: no escribe (queda pendiente)
    const d = (await _DOC().get()).data();
    const ev = JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === 'stateZ-sin-soporte');
    return { igual: JSON.stringify(S) === antes, last: _lastSyncedSavedAt, ev: ev.length, doc: { state: typeof d.state, savedAt: d._savedAt } };
  }, { z: aZ(st) });
  expect(r.igual, 'S no se tocó').toBe(true);
  expect(r.last).toBe(1000);
  expect(r.ev, 'evento en el diario de sync').toBeGreaterThan(0);
  expect(r.doc, 'la nube no se pisó').toEqual({ state: 'undefined', savedAt: 9000000 });
  await expect(cmPage.locator('#toast')).toContainText('no puede leer el guardado nuevo');
  consoleErrors.length = 0;   // el aviso es esperado; lo que importa es lo de arriba
});

test('doc viejo (state): se lee y se mergea igual que antes; al guardar migra a stateZ (paso B)', async ({ cmPage, consoleErrors }) => {
  const st = estadoNube();
  const r = await cmPage.evaluate(async ({ st }) => {
    await _DOC().set({ state: JSON.stringify(st), _savedAt: 4000, _wid: 'pc', _dev: 'PC' });
    _lastSyncedSavedAt = null; _lastSyncedState = null;
    S = { transactions: [{ id: 't-local-nueva', date: '2026-12-02', name: 'y', type: 'expense', amount: 2 }] };
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    const ds = JSON.parse(await _docStateRaw(d));
    return { z: typeof d.stateZ, st: typeof d.state, notas: (ds.notas || []).map(n => n.id), tx: (ds.transactions || []).map(t => t.id) };
  }, { st });
  expect(r.z, 'migra a stateZ').toBe('string');
  expect(r.st, 'sin state').toBe('undefined');
  expect(r.notas).toContain('n-comprimida');
  expect(r.tx).toEqual(expect.arrayContaining(['t-z-0', 't-local-nueva']));
  expect(consoleErrors).toEqual([]);
});
