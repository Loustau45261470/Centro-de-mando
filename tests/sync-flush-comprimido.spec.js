// Paso 2 (19/12/2026): el guardado del cierre (flush: pagehide / app a segundo plano) va comprimido SIN streams (fflate síncrono).
// En texto el estado ya rozaba el tope de 900 KB. Lo comprimido se comprueba (ida y vuelta) antes de escribirse; si no se puede
// comprimir, va en texto como antes y, si el texto no entra, queda pendiente SIN la alarma de «espacio lleno».
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const zlib = require('zlib');
const { test, expect } = require('./support/fixtures');

const deZ = (z) => JSON.parse(zlib.gunzipSync(Buffer.from(z, 'base64')).toString('utf8'));
const eventos = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]'));
const nota = (id) => ({ id, categoria: 'aprendizaje', titulo: id, texto: 'ñandú 🚀', fecha: '2026-12-01' });

test.beforeEach(async ({ cmPage }) => { await cmPage.evaluate(() => { _ESCRITURA_Z_PAUSADA = false; localStorage.setItem('_syncEvents', '[]'); }); });

test('fflate está cargado y su gzip lo lee zlib (el mismo formato que CompressionStream)', async ({ cmPage }) => {
  const z = await cmPage.evaluate(() => _estadoZSync(JSON.stringify({ a: 'ñandú 🚀', n: [1, 2, 3] })));
  expect(typeof z).toBe('string');
  expect(deZ(z)).toEqual({ a: 'ñandú 🚀', n: [1, 2, 3] });
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'flush-z');
  expect(ev.length).toBe(1);
  expect(typeof ev[0].ms).toBe('number');
});

test('flush con la nube escrita por OTRO dispositivo (sin memo): la lee sin streams, combina y escribe stateZ', async ({ cmPage, consoleErrors }) => {
  const r2 = await cmPage.evaluate(async ([a, b]) => {
    S.notas = [a];
    await _fbDoSave();
    _zMemo = null; _zLeido = null;
    const dec0 = window.DecompressionStream;
    window.DecompressionStream = class { constructor() { throw new Error('el flush no debe usar streams'); } };
    S.notas = [...S.notas, b];
    saveState();                                          // programa el guardado (debounce) → el flush lo adelanta
    const fin = await Promise.race([_fbDoSave({ flush: true }).then(() => 'fin'), new Promise(r => setTimeout(() => r('colgado'), 4000))]);
    window.DecompressionStream = dec0;
    const d = (await _DOC().get()).data();
    return { fin, keys: Object.keys(d), z: d.stateZ, pend: localStorage.getItem('_pendingCloudSave') };
  }, [nota('n-a'), nota('n-b')]);
  expect(r2.fin).toBe('fin');
  expect(r2.keys).toContain('stateZ');
  expect(r2.keys).not.toContain('state');
  expect(deZ(r2.z).notas.map(n => n.id)).toEqual(['n-a', 'n-b']);
  expect((await eventos(cmPage)).some(e => e.tipo === 'stateZ-ilegible')).toBe(false);
  expect(consoleErrors).toEqual([]);
});

test('si la ida y vuelta no da idéntico: no usa lo comprimido y el flush escribe texto como antes', async ({ cmPage }) => {
  const r = await cmPage.evaluate(async (a) => {
    S.notas = [a];
    await _fbDoSave();
    const g0 = fflate.gunzipSync; fflate.gunzipSync = (b) => new TextEncoder().encode('{"roto":true}');
    S.notas = [...S.notas, { ...a, id: 'n-txt' }];
    await _fbDoSave({ flush: true });
    const base = localStorage.getItem('_lastSyncedStateStr');
    fflate.gunzipSync = g0;
    const d = (await _DOC().get()).data();
    return { keys: Object.keys(d), notas: d.state ? JSON.parse(d.state).notas.map(n => n.id) : null, baseZ: base.startsWith('z1:') };
  }, nota('n-1'));
  expect(r.keys).toContain('state');
  expect(r.keys).not.toContain('stateZ');
  expect(r.notas).toEqual(['n-1', 'n-txt']);
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'comprimir-fallo');
  // uno del flush y uno de la base local (que tampoco usa lo comprimido y queda en texto)
  expect(ev.filter(e => !e.base).length).toBe(1);
  expect(ev.filter(e => e.base).length).toBe(1);
  expect(ev.every(e => e.msg === 'ida-y-vuelta')).toBe(true);
  expect(r.baseZ).toBe(false);
});

test('sin fflate y el texto pasa el tope: el flush queda pendiente, SIN alarma de espacio lleno; el guardado normal lo sube', async ({ cmPage }) => {
  const r = await cmPage.evaluate(async (a) => {
    S.notas = [a];
    await _fbDoSave();
    const ff = window.fflate; window.fflate = undefined;
    const techo0 = window.CMArchivo && window.CMArchivo.BLOQUEO;
    if (window.CMArchivo) window.CMArchivo.BLOQUEO = 200;   // el texto (cientos de bytes) pasa el tope; comprimido no
    let alarma = 0; const ac0 = window.CMArchivo && window.CMArchivo.alertaCritica; if (window.CMArchivo) window.CMArchivo.alertaCritica = () => { alarma++; };
    S.notas = [...S.notas, { ...a, id: 'n-pend' }];
    await _fbDoSave({ flush: true });
    const tras = { pend: localStorage.getItem('_pendingCloudSave'), toast: (document.getElementById('toast') || {}).textContent || '', alarma };
    window.fflate = ff;
    if (window.CMArchivo) { window.CMArchivo.BLOQUEO = techo0; window.CMArchivo.alertaCritica = ac0; }
    await _fbDoSave();                                    // guardado normal: comprimido, sube lo pendiente
    const d = (await _DOC().get()).data();
    return { tras, z: d.stateZ, pendFin: localStorage.getItem('_pendingCloudSave'), hayArchivo: !!window.CMArchivo };
  }, nota('n-0'));
  expect(r.hayArchivo).toBe(true);
  expect(r.tras.pend).toBe('1');
  expect(r.tras.alarma).toBe(0);
  expect(r.tras.toast).not.toContain('espacio está lleno');
  const ev = (await eventos(cmPage)).filter(e => e.tipo === 'flush-z-sin-lib');
  expect(ev.length).toBe(1);
  expect(ev[0].lib).toBe(false);
  expect(deZ(r.z).notas.map(n => n.id)).toEqual(['n-0', 'n-pend']);
  expect(r.pendFin).toBeNull();
});

test('stateZ dañado en la nube leído sin streams: no se escribe nada y queda pendiente (nunca «nube vacía»)', async ({ cmPage }) => {
  const r = await cmPage.evaluate(async (a) => {
    S.notas = [a];
    await _fbDoSave();
    const antes = (await _DOC().get()).data()._savedAt;
    await _DOC().set({ stateZ: btoa('esto no es gzip'), fmt: 2 }, { merge: true });
    _zMemo = null; _zLeido = null;
    S.notas = [...S.notas, { ...a, id: 'n-x' }];
    await _fbDoSave({ flush: true });
    const d = (await _DOC().get()).data();
    return { mismoSavedAt: d._savedAt === antes, z: d.stateZ, pend: localStorage.getItem('_pendingCloudSave') };
  }, nota('n-ok'));
  expect(r.mismoSavedAt).toBe(true);
  expect(r.z).toBe(btoaNode('esto no es gzip'));
  expect(r.pend).toBe('1');
  expect((await eventos(cmPage)).some(e => e.tipo === 'stateZ-ilegible' && e.sinStreams)).toBe(true);
});
function btoaNode(s) { return Buffer.from(s, 'binary').toString('base64'); }
