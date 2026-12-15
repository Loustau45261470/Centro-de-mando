// 2026-12-14: una pestaña con versión vieja escribía `state` (texto) sin borrar el `stateZ` que había dejado la nueva.
// La app leía el stateZ (viejo) y en el guardado siguiente borraba lo recién cargado (gastos, tildes, registros).
// Datos inventados; Firestore es el mock en memoria de los fixtures.
'use strict';
const zlib = require('zlib');
const { test, expect } = require('./support/fixtures');
const aZ = (obj) => zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64');
const tx = (id, extra) => Object.assign({ id, date: '2026-12-14', name: id, type: 'expense', amount: 1 }, extra || {});

test('doc con state (nuevo, de una versión vieja) y stateZ (viejo): no se borra lo cargado ni los tildes', async ({ cmPage, consoleErrors }) => {
  const viejo = { transactions: [tx('t-base')] };
  const nuevo = { transactions: [tx('t-nuevo'), tx('t-base', { verdict: 'good' })] };
  const r = await cmPage.evaluate(async ({ viejo, nuevo, z }) => {
    // Estado sincronizado = el nuevo (lo que esta pestaña ya subió en texto, como una versión vieja).
    await _DOC().set({ stateZ: z, fmt: 2, state: JSON.stringify(nuevo), _savedAt: 9000, _wid: 'w-otro-viejo', _dev: 'PC' });
    S = JSON.parse(JSON.stringify(nuevo)); S.transactions.unshift({ id: 't-local', date: '2026-12-14', name: 'local', type: 'expense', amount: 3 });
    _lastSyncedState = JSON.parse(JSON.stringify(nuevo)); _lastSyncedSavedAt = 9000;
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    return { ids: JSON.parse(d.state).transactions.map(t => t.id), verdict: JSON.parse(d.state).transactions.find(t => t.id === 't-base').verdict, stateZ: d.stateZ, fmt: d.fmt, S: S.transactions.map(t => t.id) };
  }, { viejo, nuevo, z: aZ(viejo) });
  expect(r.ids).toEqual(expect.arrayContaining(['t-local', 't-nuevo', 't-base']));
  expect(r.S).toEqual(expect.arrayContaining(['t-local', 't-nuevo', 't-base']));
  expect(r.verdict).toBe('good');
  expect(r.stateZ, 'la copia comprimida vieja se borra').toBeUndefined();
  expect(r.fmt).toBeUndefined();
  expect(consoleErrors).toEqual([]);
});

test('con la escritura comprimida pausada, un guardado normal escribe texto y borra stateZ', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-t', categoria: 'aprendizaje', titulo: 'Ñandú 🌳', texto: 'x', fecha: '2026-12-14' }];
    await _fbDoSave();
    const d = (await _DOC().get()).data();
    return { state: !!d.state, stateZ: d.stateZ, notas: JSON.parse(d.state).notas.map(n => n.id) };
  });
  expect(r.state).toBe(true);
  expect(r.stateZ).toBeUndefined();
  expect(r.notas).toEqual(['n-t']);
  expect(consoleErrors).toEqual([]);
});
