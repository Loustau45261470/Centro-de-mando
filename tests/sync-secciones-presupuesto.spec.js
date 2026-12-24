// T3 (auditoría 24/12/2026): dos equipos que arman por su cuenta el mismo mes o año de presupuesto creaban cada
// línea con un id al azar; al combinar quedaban dos veces y los topes se duplicaban.
'use strict';
const { test, expect } = require('./support/fixtures');

const fx = (id, name, v3) => ({ id, name, category: 'food', unit: 'kg', v1: 1, v2: 1, v3 });
const rs = (id, name, amount) => ({ id, name, category: 'food', amount });
const BASE = {
  budgets: { '2026-12': { fixed: [fx('abc1', 'Alquiler', 500000), fx('abc2', 'Carne', 14000)], reserved: [rs('res1', 'Seguro', 50000)], auto: false, touched: false } },
  seasonals: [{ id: 'est1', name: 'Regalos', month: 1, amount: 30000, category: 'food' }],
};

// Dos equipos parten de la misma base ya sincronizada; `equipoA` y `equipoB` son lo que hace cada uno sin ver al otro.
// A sube primero a la nube; B combina al guardar (camino real: _fbDoSave → merge de 3 vías).
async function dosEquipos(page, { base, hoy, equipoA, equipoB }) {
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
  return page.evaluate(async ({ base, hoy, equipoA, equipoB }) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const guardar = window.saveState; window.saveState = () => {};
    window.getActiveDate = () => hoy;
    const comun = { ...clon(S), ...clon(base) };
    const armar = (pasos) => { S = clon(comun); (0, eval)(pasos); return clon(S); };
    const a = armar(equipoA), b = armar(equipoB);
    window.saveState = guardar;
    await _DOC().set({ state: JSON.stringify(a), _wid: 'otro-equipo', _savedAt: 2000, _dev: 'PC' });
    window.__cmLecturaVieja = null;
    _lastSyncedSavedAt = 1000; _lastSyncedState = clon(comun);
    S = clon(comun); _bajasRetomar(); S = b; _bajasAnotar();
    await _fbDoSave();
    const nube = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
    return { nube: nube.budgets, local: clon(S.budgets) };
  }, { base, hoy, equipoA, equipoB });
}
const nombres = (b) => ({
  fixed: (b.fixed || []).map((l) => l.name).sort(),
  reserved: (b.reserved || []).map((l) => l.name).sort(),
  seasonal: (b.seasonal || []).map((l) => l.name).sort(),
});
const UNA = { fixed: ['Alquiler', 'Carne'], reserved: ['Seguro'] };
const meses2027 = Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0'));

test('los dos equipos arman 2027 por su cuenta y combinan: cada línea una vez y los topes correctos', async ({ cmPage, consoleErrors }) => {
  const r = await dosEquipos(cmPage, { base: BASE, hoy: '2027-01-01', equipoA: 'ensureBudgetYear(2027)', equipoB: 'ensureBudgetYear(2027)' });
  for (const lado of [r.nube, r.local]) {
    for (const mk of meses2027) expect(nombres(lado[mk]), mk).toEqual({ ...UNA, seasonal: mk === '2027-01' ? ['Regalos'] : [] });
  }
  const tope = await cmPage.evaluate(() => _limitsSummary(S.budgets['2027-03']).total);
  expect(tope).toBe(564000);
  expect(consoleErrors).toEqual([]);
});

test('el día 1 los dos equipos rehacen el mismo borrador: cada línea una vez', async ({ cmPage, consoleErrors }) => {
  const base = { ...BASE, budgets: { ...BASE.budgets, '2027-01': { fixed: [fx('viejoA', 'Alquiler', 500000), fx('viejoC', 'Carne', 14000)], reserved: [rs('viejoS', 'Seguro', 50000)], auto: true } } };
  const r = await dosEquipos(cmPage, { base, hoy: '2027-01-01', equipoA: 'rollBudgets()', equipoB: 'rollBudgets()' });
  expect(nombres(r.nube['2027-01'])).toEqual({ ...UNA, seasonal: ['Regalos'] });
  expect(consoleErrors).toEqual([]);
});

test('el id de línea no crece mes a mes y dos líneas de origen con la misma raíz no chocan', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    window.saveState = () => {};
    window.getActiveDate = () => '2027-01-01';
    S.budgets = { '2026-12': { fixed: [{ id: 'abc', name: 'A', v1: 1, v2: 1, v3: 1 }, { id: '2026-12:abc', name: 'B', v1: 1, v2: 1, v3: 2 }], reserved: [], auto: false, touched: false } };
    S.seasonals = [];
    ensureBudgetYear(2027);
    return { ene: S.budgets['2027-01'].fixed.map((l) => l.id), dic: S.budgets['2027-12'].fixed.map((l) => l.id) };
  });
  expect(new Set(r.ene).size).toBe(2);
  expect(r.ene).toEqual(['2027-01:abc', '2027-01:abc~2']);
  expect(r.dic).toEqual(['2027-12:abc', '2027-12:abc~2']);
  expect(consoleErrors).toEqual([]);
});

// Caso mixto: un equipo todavía con la versión anterior (ids al azar) arma el año y el otro con ids fijos.
const VIEJO = `ensureBudgetYear(2027); Object.values(S.budgets).forEach(b => { if (b.base || b.auto) ['fixed','reserved','seasonal'].forEach(k => (b[k] || []).forEach(l => { l.id = uid(); })); });`;

test('mixto (versión vieja con ids al azar + versión nueva): la próxima pasada deja cada línea una vez', async ({ cmPage, consoleErrors }) => {
  await dosEquipos(cmPage, { base: BASE, hoy: '2027-01-01', equipoA: VIEJO, equipoB: 'ensureBudgetYear(2027)' });
  const r = await cmPage.evaluate(() => { window.saveState = () => {}; window.getActiveDate = () => '2027-01-01'; rollBudgets(); return S.budgets; });
  for (const mk of meses2027) expect(nombres(r[mk]), mk).toEqual({ ...UNA, seasonal: mk === '2027-01' ? ['Regalos'] : [] });
  expect(consoleErrors).toEqual([]);
});

test('líneas repetidas a propósito: un mes editado a mano no se toca y dos iguales de origen siguen siendo dos', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    window.saveState = () => {};
    window.getActiveDate = () => '2027-01-01';
    S.seasonals = [];
    S.budgets = {
      '2026-11': { fixed: [{ id: '2026-11:x', name: 'Gym', v1: 1, v2: 1, v3: 1 }, { id: 'aMano', name: 'Gym', v1: 1, v2: 1, v3: 1 }], reserved: [], touched: true },
      '2026-12': { fixed: [{ id: 'g1', name: 'Gym', v1: 1, v2: 1, v3: 1 }, { id: 'g2', name: 'Gym', v1: 1, v2: 1, v3: 1 }], reserved: [], auto: false, touched: false },
    };
    ensureBudgetYear(2027);
    return { nov: S.budgets['2026-11'].fixed.length, dic: S.budgets['2026-12'].fixed.length, ene: S.budgets['2027-01'].fixed.length };
  });
  expect(r).toEqual({ nov: 2, dic: 2, ene: 2 });
  expect(consoleErrors).toEqual([]);
});

test('una línea cargada a mano idéntica a otra no se borra, aunque el mes figure sin editar', async ({ cmPage, consoleErrors }) => {
  const agregar = `rollBudgets(); (() => { const b = S.budgets['2027-01'], l = b.fixed.find(x => x.name === 'Carne'); b.fixed.push({ ...l, id: uid() }); b.touched = true; })()`;
  await dosEquipos(cmPage, { base: BASE, hoy: '2027-01-01', equipoA: 'rollBudgets()', equipoB: agregar });
  const r = await cmPage.evaluate(() => {
    window.saveState = () => {}; window.getActiveDate = () => '2027-01-01';
    S.budgets['2027-01'].touched = false;   // así queda cuando el que combina es el que la agregó
    rollBudgets(); rollBudgets();
    return S.budgets['2027-01'].fixed.map((l) => l.name).sort();
  });
  expect(r).toEqual(['Alquiler', 'Carne', 'Carne']);
  expect(consoleErrors).toEqual([]);
});
