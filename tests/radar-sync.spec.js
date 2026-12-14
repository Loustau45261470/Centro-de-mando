// Radar v3 · ticket S1: estado S.radar = { items, reglas, tesis, siguiendo } en Firestore.
// (1) quien tenía radar:{items:[]} recibe las claves nuevas al cargar sin perder items;
// (2) una regla guardada sobrevive a una recarga real de la página;
// (3) dos dispositivos que editan reglas de empresas distintas conservan las dos tras el merge.
// Tickers inventados (KAEL, ZORV).
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const idle = page => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
const REGLA_K = { mult: 'pe', ventana: '5A', tramo: 'prom', desde: '2026-12-10' };
const REGLA_Z = { mult: 'ps', ventana: '3A', tramo: 'alto', desde: '2026-12-11' };

test('DEFAULT_STATE.radar trae las 4 claves', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => JSON.parse(JSON.stringify(DEFAULT_STATE.radar)));
  expect(r).toEqual({ items: [], reglas: {}, tesis: {}, siguiendo: {} });
});

test('carga desde la nube con radar:{items:[…]} viejo: aparecen reglas/tesis/siguiendo y los items siguen', async ({ cmPage }) => {
  const r = await cmPage.evaluate(async () => {
    const st = JSON.parse(JSON.stringify(S));
    st.radar = { items: [{ id: 'it-viejo', nota: 'previo' }] };
    await _DOC().set({ state: JSON.stringify(st), _savedAt: 5000, _wid: 'otro', _dev: 'PC' });
    await loadState();
    return JSON.parse(JSON.stringify(S.radar));
  });
  expect(r).toEqual({ items: [{ id: 'it-viejo', nota: 'previo' }], reglas: {}, tesis: {}, siguiendo: {} });
});

test('carga con radar ausente en la nube: queda el default completo', async ({ cmPage }) => {
  const r = await cmPage.evaluate(async () => {
    const st = JSON.parse(JSON.stringify(S)); delete st.radar;
    await _DOC().set({ state: JSON.stringify(st), _savedAt: 5000, _wid: 'otro', _dev: 'PC' });
    await loadState();
    return JSON.parse(JSON.stringify(S.radar));
  });
  expect(r).toEqual({ items: [], reglas: {}, tesis: {}, siguiendo: {} });
});

test('carga con radar a medias: no pisa lo que ya tiene (regla existente) y completa lo que falta', async ({ cmPage }) => {
  const r = await cmPage.evaluate(async (R) => {
    const st = JSON.parse(JSON.stringify(S));
    st.radar = { items: [], reglas: { KAEL: R } };   // sin tesis ni siguiendo
    await _DOC().set({ state: JSON.stringify(st), _savedAt: 5000, _wid: 'otro', _dev: 'PC' });
    await loadState();
    return JSON.parse(JSON.stringify(S.radar));
  }, REGLA_K);
  expect(r).toEqual({ items: [], reglas: { KAEL: REGLA_K }, tesis: {}, siguiendo: {} });
});

test('recarga real: una regla guardada se conserva; y un radar viejo en localStorage se completa al arrancar', async ({ cmPage }) => {
  await idle(cmPage);
  // 1) regla guardada → reload → sigue
  await cmPage.evaluate((R) => { S.radar.reglas = S.radar.reglas || {}; S.radar.reglas.KAEL = R; saveState(); }, REGLA_K);
  expect(await cmPage.evaluate(() => JSON.parse(localStorage.getItem('lifedash_v2')).radar.reglas.KAEL)).toEqual(REGLA_K);
  await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
  expect(await cmPage.evaluate(() => JSON.parse(JSON.stringify(S.radar.reglas.KAEL)))).toEqual(REGLA_K);

  // 2) localStorage con la forma vieja {items:[…]} → reload → se completa y el item sigue
  await cmPage.evaluate(() => { const st = JSON.parse(localStorage.getItem('lifedash_v2')); st.radar = { items: [{ id: 'it-ls' }] }; localStorage.setItem('lifedash_v2', JSON.stringify(st)); });
  await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
  expect(await cmPage.evaluate(() => JSON.parse(JSON.stringify(S.radar)))).toEqual({ items: [{ id: 'it-ls' }], reglas: {}, tesis: {}, siguiendo: {} });
});

test('dos dispositivos, reglas de empresas distintas, por el guardado real (_fbDoSave): quedan las dos', async ({ cmPage }) => {
  await idle(cmPage);
  const fin = await cmPage.evaluate(async ([RK, RZ]) => {
    const clone = o => JSON.parse(JSON.stringify(o));
    const base = clone(S); base.radar = { items: [], reglas: {}, tesis: {}, siguiendo: {} };
    const nube = clone(base); nube.radar.reglas.ZORV = RZ; nube.radar.siguiendo.ZORV = { desde: '2026-12-11' };   // PC
    const local = clone(base); local.radar.reglas.KAEL = RK;                                                      // iPhone
    await _DOC().set({ state: JSON.stringify(nube), _wid: 'otro', _savedAt: 2000, _dev: 'PC' });
    _lastSyncedSavedAt = 1000; _lastSyncedState = clone(base); S = clone(local);
    await _fbDoSave();
    return { nube: JSON.parse(await _docStateRaw((await _DOC().get()).data())).radar, S: clone(S.radar) };
  }, [REGLA_K, REGLA_Z]);
  for (const r of [fin.nube, fin.S]) {
    expect(r.reglas.KAEL).toEqual(REGLA_K);
    expect(r.reglas.ZORV).toEqual(REGLA_Z);
    expect(r.siguiendo.ZORV).toEqual({ desde: '2026-12-11' });
  }
});

test('merge con un dispositivo que todavía tiene radar:{items:[]} (versión vieja) y otro con reglas: conserva la regla', async ({ cmPage }) => {
  const r = await cmPage.evaluate(([RK, RZ]) => {
    const base = { radar: { items: [] } };
    const local = { radar: { items: [], reglas: { KAEL: RK }, tesis: {}, siguiendo: {} } };
    const nube = { radar: { items: [], reglas: { ZORV: RZ }, tesis: {}, siguiendo: {} } };
    return {
      tres: _mergeStates(base, local, nube).radar,
      sinAncestro: _rescueLocal(nube, local).radar,
      viejoVsNuevo: _mergeStates(base, base, nube).radar,
    };
  }, [REGLA_K, REGLA_Z]);
  expect(r.tres.reglas).toEqual({ KAEL: REGLA_K, ZORV: REGLA_Z });
  expect(r.sinAncestro.reglas).toEqual({ KAEL: REGLA_K, ZORV: REGLA_Z });
  expect(r.viejoVsNuevo.reglas).toEqual({ ZORV: REGLA_Z });
});

test('mismo ticker editado en los dos lados: gana la nube y la regla queda entera (no mezcla campos de dos reglas)', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const reg = { mult: 'pe', ventana: '5A', tramo: 'prom', desde: '2026-12-01' };
    const base = { radar: { items: [], reglas: { KAEL: reg }, tesis: {}, siguiendo: {} } };
    const local = JSON.parse(JSON.stringify(base)); local.radar.reglas.KAEL = { ...reg, tramo: 'bajo', desde: '2026-12-10' };
    const nube = JSON.parse(JSON.stringify(base)); nube.radar.reglas.KAEL = { ...reg, ventana: '1A', desde: '2026-12-11' };
    return _mergeStates(base, local, nube).radar.reglas.KAEL;
  });
  // el merge es campo por campo: tramo (solo local) y ventana (solo nube) se conservan; en `desde` (ambos) gana la nube
  expect(r).toEqual({ mult: 'pe', ventana: '1A', tramo: 'bajo', desde: '2026-12-11' });
});
