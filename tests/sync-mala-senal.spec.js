// Pre-mortem 14/12/2026 (revisor del fix 6a26ae6): hallazgos H1, H2, H4, H5 y H6 del sync con señal mala.
// Cada prueba afirma el comportamiento CORRECTO: si hoy falla, el hallazgo es real. H3 (finalizar de nuevo) está en
// tests/rutina-finalizar-una-vez.spec.js.
'use strict';
const { test, expect } = require('./support/fixtures');

const tx = (id) => ({ id, date: '2026-12-14', name: id, type: 'expense', amount: 1 });

// H1 — un guardado propio llega a la nube pero su ack no llega (timeout de 15 s): su _wid nunca se marca. El
// siguiente guardado lee esa versión como si fuera de otro dispositivo, hace merge 3 vías con una base más vieja y,
// donde ambos lados cambiaron, «gana la nube» (la versión propia anterior): la sesión finalizada se reabre.
test('un guardado propio sin confirmar no reabre la sesión finalizada ni deshace lo hecho después', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.routineLog = S.routineLog || {};
    S.activeRtnSession = { routineId: 'rtn_x', startedAt: 1000, exSets: { e1: [{ weight: 60, reps: 8, done: true }, { weight: 0, reps: 0, done: false }] } };
    await _fbDoSave();                                                  // v0: sesión abierta (vista y confirmada)
    // W1 (propio, camino real): se marca una serie más y se guarda; la escritura llega a la nube pero la confirmación
    // nunca vuelve (señal mala) → corte de 15 s (acortado a 30 ms en la prueba).
    S.activeRtnSession.exSets.e1[1] = { weight: 60, reps: 8, done: true };
    const origTx = _db.runTransaction.bind(_db), origST = window.setTimeout;
    _db.runTransaction = (fn) => { origTx(fn); return new Promise(() => {}); };
    window.setTimeout = (f, ms, ...a) => origST(f, ms === 15000 ? 30 : ms, ...a);
    try { await _fbDoSave(); } finally { _db.runTransaction = origTx; window.setTimeout = origST; }
    await new Promise(r => setTimeout(r, 50));
    const w1 = (await _DOC().get()).data();
    if (!JSON.parse(await _docStateRaw(w1)).activeRtnSession.exSets.e1[1].done) throw new Error('precondición: W1 no llegó a la nube');
    // el usuario finaliza la sesión (en este dispositivo) y se guarda
    S.routineLog.rtn_x = [{ id: 'ses-1', date: '2026-12-14', sets: 2 }];
    S.activeRtnSession = null;
    await _fbDoSave();
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { localSes: S.activeRtnSession, localLog: S.routineLog.rtn_x, nubeSes: nube.activeRtnSession ?? null, nubeLog: nube.routineLog && nube.routineLog.rtn_x };
  });
  expect(r.localSes, 'la rutina no vuelve a abrirse en el dispositivo').toBeNull();
  expect(r.localLog, 'la sesión finalizada sigue en el dispositivo').toEqual([{ id: 'ses-1', date: '2026-12-14', sets: 2 }]);
  expect(r.nubeSes, 'la rutina no vuelve a abrirse en la nube').toBeNull();
  expect(r.nubeLog, 'la sesión finalizada sigue en la nube').toEqual([{ id: 'ses-1', date: '2026-12-14', sets: 2 }]);
  expect(consoleErrors).toEqual([]);
});

// H2 — una versión de OTRO dispositivo que entra por la rama de merge no se marca como vista (_marcarWid). Si después
// el get() devuelve esa versión (caché vieja), no se reconoce como vieja y el merge borra lo que este dispositivo ya había subido.
test('una versión de otro dispositivo ya combinada y superada no se vuelve a mergear cuando reaparece como lectura vieja', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.transactions = []; _bajasAnotar();
    await _fbDoSave();                                                  // v0 propio
    // v1: otro dispositivo (PC) agrega una transacción
    const st = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    st.transactions = [{ id: 't-pc', date: '2026-12-14', name: 't-pc', type: 'expense', amount: 1 }, ...(st.transactions || [])];
    await new Promise(r => setTimeout(r, 20));
    const v1 = { state: JSON.stringify(st), _wid: 'pc', _savedAt: Date.now(), _dev: 'PC' };
    await _DOC().set(v1);
    // este dispositivo agrega la suya y guarda: merge 3 vías (rama merge) → v2 con las dos
    S.transactions = [{ id: 't-local', date: '2026-12-14', name: 't-local', type: 'expense', amount: 1 }, ...(S.transactions || [])];
    await new Promise(r => setTimeout(r, 20));
    await _fbDoSave();
    const v2 = JSON.parse(await _docStateRaw((await _DOC().get()).data())).transactions.map(t => t.id).sort();
    // el próximo get() devuelve la v1 (caché vieja del iPhone, fromCache=false); cambio local en otra clave
    window.__cmLecturaVieja = { 'appdata/lifedash_v2': v1 };
    S.notaH2 = 'cambio posterior';
    await _fbDoSave();
    window.__cmLecturaVieja = null;
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { v2, tx: (nube.transactions || []).map(t => t.id).sort(), nota: nube.notaH2, localTx: (S.transactions || []).map(t => t.id).sort() };
  });
  expect(r.v2, 'precondición: la v2 combinada tiene las dos').toEqual(['t-local', 't-pc']);
  expect(r.tx, 'la nube conserva lo de la PC y lo de este dispositivo').toEqual(['t-local', 't-pc']);
  expect(r.localTx, 'este dispositivo no pierde lo que ya había subido').toEqual(['t-local', 't-pc']);
  expect(r.nota).toBe('cambio posterior');
  expect(consoleErrors).toEqual([]);
});

// H4 — las series no tienen id: _merge3 las trata como conjunto de valores. Una serie editada en los dos lados
// (60×8 en la nube, 60×10 acá, partiendo de 0×0) debería quedar como UNA fila, no dos (serie fantasma).
test('merge de series sin id: una serie editada en los dos lados no genera una serie fantasma', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    const ses = sets => ({ activeRtnSession: { routineId: 'rtn_x', startedAt: 1, exSets: { e1: sets } } });
    const base = ses([{ weight: 0, reps: 0, done: false }]);
    const cloud = ses([{ weight: 60, reps: 8, done: true }]);
    const local = ses([{ weight: 60, reps: 10, done: true }]);
    const out = _mergeStates(base, local, cloud);
    return out.activeRtnSession.exSets.e1;
  });
  expect(r, 'una serie editada en ambos lados sigue siendo una sola serie').toHaveLength(1);
});

// H5 — el listener (o volver a la app) recibe una escritura PROPIA cuya confirmación no llegó: no debe reemplazar S
// (lo local es más nuevo: lo editado después se perdía). Una propia ya superada tampoco se aplica. Una versión de OTRO
// equipo con el reloj algo atrasado SÍ se sigue aplicando (por eso el criterio es «propia», no la hora).
test('listener en vivo: una escritura propia sin confirmar no hace retroceder lo editado después; una de otro equipo sí se aplica', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.transactions = []; _bajasAnotar();
    await _fbDoSave();
    S.transactions = [{ id: 't-w1', date: '2026-12-14', name: 't-w1', type: 'expense', amount: 1 }];
    const origTx = _db.runTransaction.bind(_db), origST = window.setTimeout;
    _db.runTransaction = (fn) => { origTx(fn); return new Promise(() => {}); };
    window.setTimeout = (f, ms, ...a) => origST(f, ms === 15000 ? 30 : ms, ...a);
    try { await _fbDoSave(); } finally { _db.runTransaction = origTx; window.setTimeout = origST; }
    await new Promise(r => setTimeout(r, 50));
    S.notaDespues = 'editado después de W1';                          // edición local posterior
    localStorage.removeItem('_pendingCloudSave');
    const w1 = (await _DOC().get()).data();
    const cb = (window.__cmSnapCbs || []).filter(x => x.path === 'appdata/lifedash_v2').pop().cb;
    await cb({ exists: true, metadata: { fromCache: false }, data: () => w1 });
    const propia = { nota: S.notaDespues, tx: S.transactions.map(t => t.id), last: _lastSyncedSavedAt, w1sa: w1._savedAt };
    // otra versión, de OTRO equipo, con hora 1 min anterior: se aplica
    const st = JSON.parse(await _docStateRaw(w1)); st.transactions = [{ id: 't-pc', date: '2026-12-14', name: 't-pc', type: 'expense', amount: 1 }, ...st.transactions];
    await cb({ exists: true, metadata: { fromCache: false }, data: () => ({ state: JSON.stringify(st), _savedAt: _lastSyncedSavedAt - 60000, _wid: 'pc-reloj-atrasado', _dev: 'PC' }) });
    return { propia, otraAplicada: (S.transactions || []).some(t => t.id === 't-pc') };
  });
  expect(r.propia.nota, 'lo editado después de la escritura propia sigue').toBe('editado después de W1');
  expect(r.propia.tx).toEqual(['t-w1']);
  expect(r.otraAplicada, 'una versión de otro equipo con el reloj atrasado se sigue aplicando').toBe(true);
  expect(consoleErrors).toEqual([]);
});

// H6 — si _mergeStates lanza, app.js loguea y sigue con toSave = localObj: sube lo local entero y pisa lo que el otro
// dispositivo había escrito. Lo correcto: no escribir (queda pendiente) y conservar lo del otro dispositivo.
test('si el merge falla, no se pisa la nube: lo del otro dispositivo se conserva y el guardado queda pendiente', async ({ cmPage, consoleErrors }) => {
  const avisos = [];
  cmPage.on('console', m => { if (m.type() === 'warning') avisos.push(m.text()); });
  const r = await cmPage.evaluate(async () => {
    S.transactions = []; _bajasAnotar();
    await _fbDoSave();                                                  // v0 propio, confirmado
    const st = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    st.transactions = [{ id: 't-otro-disp', date: '2026-12-14', name: 't-otro-disp', type: 'expense', amount: 1 }, ...(st.transactions || [])];
    await new Promise(r => setTimeout(r, 20));
    await _DOC().set({ state: JSON.stringify(st), _wid: 'otro-disp', _savedAt: Date.now(), _dev: 'PC' });   // la nube divergió
    S.transactions = [{ id: 't-local', date: '2026-12-14', name: 't-local', type: 'expense', amount: 1 }, ...(S.transactions || [])];
    const orig = window._mergeStates;
    window._mergeStates = function () { throw new Error('merge roto (prueba)'); };
    try { await _fbDoSave(); } finally { window._mergeStates = orig; }
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { tx: (nube.transactions || []).map(t => t.id).sort(), pendiente: localStorage.getItem('_pendingCloudSave') };
  });
  expect(avisos.some(a => a.includes('[sync merge]')), 'precondición: el merge roto se ejecutó y fue tragado por el catch').toBe(true);
  expect(r.tx, 'la nube conserva lo que escribió el otro dispositivo').toContain('t-otro-disp');
  expect(r.pendiente, 'el cambio local queda pendiente de subir').toBe('1');
  expect(consoleErrors).toEqual([]);
});

// H1 por recarga — el guardado propio llegó a la nube sin confirmación y la app se recargó (iOS la cierra, o versión nueva)
// con cambios pendientes. El merge de la carga usaba el ancestro viejo: lo cambiado dos veces volvía al valor de la nube.
test('recarga con una escritura propia sin confirmar: lo editado después no vuelve atrás', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.cfgPrueba = { v: 0 };
    await _fbDoSave();                                                  // v0 confirmada (ancestro guardado en _lastSyncedStateStr)
    S.cfgPrueba = { v: 1 };
    const origTx = _db.runTransaction.bind(_db), origST = window.setTimeout;
    _db.runTransaction = (fn) => { origTx(fn); return new Promise(() => {}); };
    window.setTimeout = (f, ms, ...a) => origST(f, ms === 15000 ? 30 : ms, ...a);
    try { await _fbDoSave(); } finally { _db.runTransaction = origTx; window.setTimeout = origST; }
    await new Promise(r => setTimeout(r, 50));
    S.cfgPrueba = { v: 2 };                                             // cambiado otra vez, sin subir
    localStorage.setItem('lifedash_v2', JSON.stringify(S)); localStorage.setItem('_pendingCloudSave', '1');
    await loadState();                                                  // la recarga
    return S.cfgPrueba;
  });
  expect(r, 'queda el último valor puesto en el dispositivo').toEqual({ v: 2 });
  expect(consoleErrors).toEqual([]);
});

// Dos ventanas en la misma PC comparten localStorage: lo que escribió la OTRA ventana no cuenta como propio de esta
// (su estado no lo contiene); si lo tomara como propio, pisaría los cambios de la otra ventana.
test('lo escrito por otra ventana del mismo equipo no se toma como escritura propia', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    localStorage.setItem('_widsPropios:otraventana', JSON.stringify({ t: Date.now(), w: [['wid-de-la-otra', Date.now()]] }));
    _lastSyncedSavedAt = 1000;
    const ajena = _versionPropia({ _wid: 'wid-de-la-otra', _savedAt: Date.now() });
    _anotarWidPropio('wid-mio', Date.now());
    const mia = _versionPropia({ _wid: 'wid-mio', _savedAt: Date.now() + 5 });
    return { ajena, mia, clave: _widsKey };
  });
  expect(r.ajena).toBeNull();
  expect(r.mia).toBe('nueva');
  expect(r.clave).not.toBe('_widsPropios:otraventana');
  expect(consoleErrors).toEqual([]);
});

// Misma sesión de gym tocada en la PC y en el iPhone a la vez (verificación 14/12): cada equipo conserva lo suyo.
test('sesión de gym en dos equipos: cada serie tocada se conserva; las agregadas en cada lado quedan; finalizar gana', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    const s = (w, r2, d) => ({ weight: w, reps: r2, done: d });
    const ses = (sets) => ({ activeRtnSession: { routineId: 'rtn_x', startedAt: 77, exSets: { e1: sets } } });
    const base = ses([s(0, 0, false), s(0, 0, false)]);
    const pc = ses([s(50, 10, true), s(0, 0, false)]), iph = ses([s(0, 0, false), s(40, 12, true)]);
    const dos = _mergeStates(base, iph, pc).activeRtnSession.exSets.e1;
    const agrega = _mergeStates(base, ses([s(0, 0, false), s(0, 0, false), s(30, 5, true)]), ses([s(0, 0, false), s(0, 0, false), s(20, 6, true)])).activeRtnSession.exSets.e1;
    const fin = _mergeStates(base, { activeRtnSession: null }, pc).activeRtnSession;
    return { dos, agrega, fin };
  });
  expect(r.dos, 'la serie de la PC y la del iPhone quedan las dos').toEqual([{ weight: 50, reps: 10, done: true }, { weight: 40, reps: 12, done: true }]);
  expect(r.agrega).toHaveLength(4);
  expect(r.fin, 'finalizada en el equipo que guarda: queda cerrada').toBeNull();
  expect(consoleErrors).toEqual([]);
});
