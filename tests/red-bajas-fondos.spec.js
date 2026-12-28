// Red de bajas: fondos de compra, sus compras, flujos de Rendimiento, estacionales, rutinas y alimentos. Datos inventados.
'use strict';
const R = require('../red-bajas.js');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const copia = (o) => JSON.parse(JSON.stringify(o));
const ids = (l) => (l || []).map((x) => x.id);
const claves = (f) => f.map((x) => x.k).sort();

// [clave, cómo leer la lista, raíz del estado con esos tres registros]
const LISTAS = ['purchaseFunds', 'purchaseFundSpends', 'rendimientoFlujos', 'seasonals', 'routines', 'alimentos', 'suplementos', 'sesionesEntreno'];
const leer = (st, k) => (k === 'alimentos' ? (st.comidas || {}).alimentos : k === 'suplementos' ? (st.suplementos || {}).items : st[k]);
const UNO = { purchaseFunds: '1 fondo de compra', purchaseFundSpends: '1 compra de un fondo', rendimientoFlujos: '1 aporte, retiro o cobro de inversiones',
  seasonals: '1 gasto estacional', routines: '1 rutina', alimentos: '1 alimento', suplementos: '1 suplemento', sesionesEntreno: '1 registro de entrenamiento' };
const armarEstado = (k, l) => (k === 'alimentos' ? { comidas: { alimentos: l, registro: { '2026-12-01': {} } } } : k === 'suplementos' ? { suplementos: { items: l, registro: {} } } : { [k]: l });

test.describe('puro', () => {
  test('cada lista: lo que desaparece vuelve a su lugar; lo borrado no; deshacer lo deja una vez', () => {
    for (const k of LISTAS) {
      const con = armarEstado(k, [{ id: 'a' }, { id: 'b' }, { id: 'c' }]), sin = armarEstado(k, [{ id: 'a' }, { id: 'c' }]);
      const f = R.faltantes(con, sin, {});
      expect(claves(f), k).toEqual([k + '|b']);
      const out = R.reponer(sin, con, f);
      expect(ids(leer(out, k)), k).toEqual(['a', 'b', 'c']);
      if (k === 'alimentos') expect(out.comidas.registro).toEqual({ '2026-12-01': {} });
      const r = R.anotar({}, R.ids(con), R.ids(sin), 1000);
      expect(Object.keys(r.bajas), k).toEqual([k + '|b']);
      expect(R.faltantes(con, sin, r.bajas), k).toEqual([]);
      expect(R.anotar(r.bajas, R.ids(sin), R.ids(out), 2000).bajas, k).toEqual({});
      expect(R.resumen([k + '|b']), k).toBe(UNO[k]);
    }
  });

  test('la plata es principal y el resto no', () => {
    for (const k of LISTAS) expect(R.esPrincipal(k + '|a'), k).toBe(['purchaseFunds', 'purchaseFundSpends', 'rendimientoFlujos'].includes(k));
  });

  const meses = { '2026-10': { credited: 0, met: false }, '2026-11': { credited: 100, met: true, txnId: 't' } };
  const conFondo = () => ({ purchaseFunds: [{ id: 'f1', name: 'Bici' }], purchaseFundLog: { f1: copia(meses) },
    purchaseFundSpends: [{ id: 's1', fundId: 'f1', amount: 5 }] });
  const sinFondo = () => ({ purchaseFunds: [], purchaseFundLog: {}, purchaseFundSpends: [] });

  test('un fondo perdido vuelve con sus compras y sus meses ya evaluados', () => {
    const nube = conFondo(), local = sinFondo();
    const out = R.reponer(local, nube, R.faltantes(nube, local, {}));
    expect(out.purchaseFunds).toEqual(nube.purchaseFunds);
    expect(out.purchaseFundSpends).toEqual(nube.purchaseFundSpends);
    expect(out.purchaseFundLog).toEqual({ f1: meses });
    expect(local, 'no muta la entrada').toEqual(sinFondo());
    // lo que este equipo tiene de un mes manda sobre la nube
    const nuevo = Object.assign(sinFondo(), { purchaseFundLog: { f1: { '2026-10': { credited: 7, met: true } } } });
    expect(R.reponer(nuevo, nube, R.faltantes(nube, nuevo, {})).purchaseFundLog.f1).toEqual({ '2026-10': { credited: 7, met: true }, '2026-11': meses['2026-11'] });
  });

  test('desde el panel (copia suelta del registro) el fondo también vuelve con sus meses, sin campos de más', () => {
    const reg = R.ids(conFondo()).get('purchaseFunds|f1');
    const nube = R.armar([['purchaseFunds|f1', reg]]), local = sinFondo();
    const out = R.reponer(local, nube, R.faltantes(nube, local, {}));
    expect(out.purchaseFunds).toEqual([{ id: 'f1', name: 'Bici' }]);
    expect(out.purchaseFundLog).toEqual({ f1: meses });
  });

  test('compra de un fondo borrado acá, sumada por otro equipo: no vuelve', () => {
    const nube = conFondo();
    expect(R.faltantes(nube, sinFondo(), { 'purchaseFunds|f1': 1 })).toEqual([]);
  });
});

// ── En la app ──
const idle = (page) => page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 30000 });
const nube = (page) => page.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
const libro = (page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('_bajasManuales') || '{}')).sort());
const eventos = (page, tipo) => page.evaluate((t) => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === t), tipo);
const listas = (st) => ({
  purchaseFunds: ids(st.purchaseFunds), purchaseFundSpends: ids(st.purchaseFundSpends), rendimientoFlujos: ids(st.rendimientoFlujos),
  seasonals: ids(st.seasonals), routines: ids(st.routines), alimentos: ids((st.comidas || {}).alimentos),
});
const TODO = { purchaseFunds: ['fon-1', 'fon-2'], purchaseFundSpends: ['com-1', 'com-2'], rendimientoFlujos: ['flu-1', 'flu-2'],
  seasonals: ['est-1', 'est-2'], routines: ['rtn-1', 'rtn-2'], alimentos: ['ali-1', 'ali-2'] };
const QUEDA = Object.fromEntries(Object.entries(TODO).map(([k, v]) => [k, [v[0]]]));
const BAJAS = ['alimentos|ali-2', 'purchaseFundSpends|com-1', 'purchaseFundSpends|com-2', 'purchaseFunds|fon-2', 'rendimientoFlujos|flu-2',
  'routines|rtn-2', 'seasonals|est-2'];

async function sembrar(page) {
  // El fixture envuelve la red fuera de los specs sync-* (anota como baja todo lo que falte): al recargar queda la red real de la app.
  await page.reload();
  await waitForBoot(page);
  await completeLoginOverlay(page);
  await page.waitForFunction(() => _estadoCargado === true, null, { timeout: 20000 });
  await idle(page);
  await page.evaluate(() => {
    const mk = _pfMonthKey(new Date()), hoy = mk + '-01';
    const fondo = (id) => ({ id, name: id, emoji: '', monthlyAmount: 1000, accountId: '', condition: null, createdMonth: mk });
    S.purchaseFunds = [fondo('fon-1'), fondo('fon-2')];
    S.purchaseFundLog = { 'fon-2': { [mk]: { credited: 500, met: true } } };
    S.purchaseFundSpends = [{ id: 'com-1', fundId: 'fon-2', date: hoy, desc: 'a', amount: 1 }, { id: 'com-2', fundId: 'fon-1', date: hoy, desc: 'b', amount: 1 }];
    S.rendimientoFlujos = ['flu-1', 'flu-2'].map((id) => ({ id, fecha: hoy, tipo: 'aporte', monto: 10, moneda: 'ARS' }));
    S.seasonals = ['est-1', 'est-2'].map((id) => ({ id, name: id, month: 3, amount: 10, category: 'food' }));
    S.routines = ['rtn-1', 'rtn-2'].map((id) => ({ id, name: id, icon: 'x', exercises: [] }));
    S.routineLog = {};
    S.comidas = { alimentos: ['ali-1', 'ali-2'].map((id) => ({ id, nombre: id, unidad: 'u', sana: true, comidas: ['cena'] })), registro: {} };
    saveState();
  });
  await idle(page);
  await page.evaluate(() => { localStorage.removeItem('_bajasManuales'); localStorage.setItem('_syncEvents', '[]'); });
  const n = await nube(page);
  expect(listas(n)).toEqual(TODO);
  return n;
}

// Los borrados de verdad de la app, todos en el mismo paso.
const borrarTodo = () => {
  deleteFundSpend('com-1');   // del fondo que se borra y del que queda
  deleteFund('fon-2');
  deleteFundSpend('com-2');
  const box = document.createElement('div');
  Rendimiento.renderInto(box).catch(() => {});
  box.insertAdjacentHTML('beforeend', '<button class="rnd-flujo-del" data-id="flu-2">x</button>');
  box.querySelector('[data-id="flu-2"]').click();
  deleteSeasonal('est-2');
  deleteRoutineById('rtn-2');
  comBorrar('ali-2');
};
const SOLO_COM = { purchaseFundSpends: [] };

test('en la app: lo que se pierde sin borrarlo vuelve a la nube, con los meses del fondo', async ({ cmPage }) => {
  const N = await sembrar(cmPage);
  await cmPage.evaluate(async () => {
    const sin = (l) => l.slice(0, 1);
    S.purchaseFunds = sin(S.purchaseFunds); S.purchaseFundLog = {}; S.purchaseFundSpends = sin(S.purchaseFundSpends);
    S.rendimientoFlujos = sin(S.rendimientoFlujos); S.seasonals = sin(S.seasonals); S.routines = sin(S.routines);
    S.comidas.alimentos = sin(S.comidas.alimentos);
    await _fbDoSave();
  });
  const n = await nube(cmPage);
  expect(listas(n)).toEqual(TODO);
  expect(n.purchaseFundLog).toEqual(N.purchaseFundLog);
  expect(listas(await cmPage.evaluate(() => JSON.parse(JSON.stringify(S))))).toEqual(TODO);
  expect((await eventos(cmPage, 'bajas-frenadas')).map((e) => e.n)).toEqual([6]);
  expect(await eventos(cmPage, 'red-bajas-error')).toEqual([]);
});

test('en la app: lo borrado con los botones de la app no vuelve y queda anotado', async ({ cmPage }) => {
  const N = await sembrar(cmPage);
  cmPage.on('dialog', (d) => d.accept());
  await cmPage.evaluate(borrarTodo);
  await idle(cmPage);
  const despues = Object.assign({}, QUEDA, SOLO_COM);
  expect(listas(await nube(cmPage))).toEqual(despues);
  expect(await libro(cmPage)).toEqual(BAJAS);
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
  expect(await eventos(cmPage, 'red-bajas-error')).toEqual([]);
});

test('en la app: borrado acá mientras otro equipo guarda encima: al combinar no vuelve', async ({ cmPage }) => {
  const N = await sembrar(cmPage);
  cmPage.on('dialog', (d) => d.accept());
  N.notas = [{ id: 'n-pc', categoria: 'x', titulo: 'x', texto: 'x', fecha: '2026-12-22' }];
  // se borra acá y, antes de que suba, llega el guardado del otro equipo (que todavía tiene todo): lo resuelve el merge
  await cmPage.evaluate(async ([N, borrar]) => {
    eval('(' + borrar + ')')();
    await _DOC().set({ state: JSON.stringify(N), _savedAt: Date.now() + 1000, _wid: 'pc', _dev: 'PC' });
  }, [N, borrarTodo.toString()]);
  await idle(cmPage);
  const n = await nube(cmPage);
  expect(ids(n.notas), 'lo del otro equipo entra').toContain('n-pc');
  expect(listas(n)).toEqual(Object.assign({}, QUEDA, SOLO_COM));
  expect(listas(await cmPage.evaluate(() => JSON.parse(JSON.stringify(S))))).toEqual(listas(n));
  expect(await eventos(cmPage, 'bajas-frenadas')).toEqual([]);
});

test('en la app: deshacer un borrado lo deja una sola vez', async ({ cmPage }) => {
  const N = await sembrar(cmPage);
  cmPage.on('dialog', (d) => d.accept());
  await cmPage.evaluate(borrarTodo);
  await idle(cmPage);
  await cmPage.evaluate(async (N) => {
    ['purchaseFunds', 'purchaseFundLog', 'purchaseFundSpends', 'rendimientoFlujos', 'seasonals', 'routines'].forEach((k) => { S[k] = N[k]; });
    S.comidas.alimentos = N.comidas.alimentos;
    saveState();
  }, N);
  await idle(cmPage);
  expect(listas(await nube(cmPage))).toEqual(TODO);
  expect(await libro(cmPage)).toEqual([]);
});
