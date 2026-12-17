// 2026-12-14: una pestaña con versión vieja escribía `state` (texto) sin borrar el `stateZ` que había dejado la nueva.
// La app leía el stateZ (viejo) y en el guardado siguiente borraba lo recién cargado (gastos, tildes, registros).
// Datos inventados; Firestore es el mock en memoria de los fixtures.
// 2026-12-17: la escritura comprimida se reactivó en producción (_ESCRITURA_Z_PAUSADA = false). Los tests leen el doc en el formato
// que haya escrito la app, y el camino en texto se prueba pausando la escritura a propósito dentro del test (no globalmente).
'use strict';
const zlib = require('zlib');
const { test, expect } = require('./support/fixtures');
const aZ = (obj) => zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64');
const deZ = (z) => JSON.parse(zlib.gunzipSync(Buffer.from(z, 'base64')).toString('utf8'));
// Estado del doc sea cual sea el formato en que lo escribió la app (stateZ comprimido o state en texto).
const leerEstado = (d) => (d.stateZ ? deZ(d.stateZ) : JSON.parse(d.state));
const tx = (id, extra) => Object.assign({ id, date: '2026-12-14', name: id, type: 'expense', amount: 1 }, extra || {});

// El guardado debe fusionar con la nube y dejar un solo formato, con la escritura comprimida activa (producción) y con la pausada (camino en texto).
for (const pausada of [false, true]) {
  test(`doc con state (nuevo, de una versión vieja) y stateZ (viejo): no se borra lo cargado ni los tildes (escritura ${pausada ? 'en texto' : 'comprimida'})`, async ({ cmPage, consoleErrors }) => {
    const viejo = { transactions: [tx('t-base')] };
    const nuevo = { transactions: [tx('t-nuevo'), tx('t-base', { verdict: 'good' })] };
    const zViejo = aZ(viejo);
    const r = await cmPage.evaluate(async ({ nuevo, z, pausada }) => {
      _ESCRITURA_Z_PAUSADA = pausada;
      // Estado sincronizado = el nuevo (lo que esta pestaña ya subió en texto, como una versión vieja).
      await _DOC().set({ stateZ: z, fmt: 2, state: JSON.stringify(nuevo), _savedAt: 9000, _wid: 'w-otro-viejo', _dev: 'PC' });
      S = JSON.parse(JSON.stringify(nuevo)); S.transactions.unshift({ id: 't-local', date: '2026-12-14', name: 'local', type: 'expense', amount: 3 });
      _lastSyncedState = JSON.parse(JSON.stringify(nuevo)); _lastSyncedSavedAt = 9000;
      await _fbDoSave();
      const d = (await _DOC().get()).data();
      return { d, S: S.transactions.map(t => t.id) };
    }, { nuevo, z: zViejo, pausada });
    const est = leerEstado(r.d);
    expect(est.transactions.map(t => t.id)).toEqual(expect.arrayContaining(['t-local', 't-nuevo', 't-base']));
    expect(r.S).toEqual(expect.arrayContaining(['t-local', 't-nuevo', 't-base']));
    expect(est.transactions.find(t => t.id === 't-base').verdict).toBe('good');
    if (pausada) {
      expect(r.d.stateZ, 'la copia comprimida vieja se borra').toBeUndefined();
      expect(r.d.fmt).toBeUndefined();
    } else {
      expect(r.d.stateZ, 'la copia comprimida vieja se reemplaza por la nueva').toBeTruthy();
      expect(r.d.stateZ).not.toBe(zViejo);
      expect(r.d.fmt).toBe(2);
      expect(r.d.state, 'sin texto duplicado').toBeUndefined();
    }
    expect(consoleErrors).toEqual([]);
  });
}

test('con la escritura comprimida pausada, un guardado normal escribe texto y borra stateZ', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    _ESCRITURA_Z_PAUSADA = true;   // el camino en texto ya no es el de producción: el test lo pausa a propósito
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

test('con el valor por defecto (producción, sin tocar la bandera), un guardado normal deja stateZ y no escribe state', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    S.notas = [{ id: 'n-t', categoria: 'aprendizaje', titulo: 'Ñandú 🌳', texto: 'x', fecha: '2026-12-14' }];
    await _fbDoSave();
    return (await _DOC().get()).data();
  });
  expect(r.state).toBeUndefined();
  expect(r.fmt).toBe(2);
  expect(deZ(r.stateZ).notas.map(n => n.id)).toEqual(['n-t']);
  expect(consoleErrors).toEqual([]);
});
