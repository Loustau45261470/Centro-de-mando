// T113 · Tarea de Proyectos que vence hoy: dos equipos que la crean sin verse dejan una sola, y tildada, movida o borrada no reaparece.
'use strict';
const { test, expect } = require('./support/fixtures');

// Cada equipo parte de la misma base, hace lo suyo con las funciones reales y se combinan en los dos órdenes; después cada unión se vuelve a pintar.
const escena = (page, caso) => page.evaluate(caso => {
  window.confirm = () => true; window.showToast = () => {}; window._syncEv = () => {};
  ['showFireEffect', 'showFailBanner'].forEach(f => { window[f] = () => {}; });
  const c = o => JSON.parse(JSON.stringify(o)), hoy = getActiveDate(), man = getTomorrow();
  const nodo = { id: 'p1', label: 'Entregar TP', icon: '📄', tipo: 'tarea', open: false, description: '', notes: '', detailOpen: false, done: false, priority: '', dueDate: hoy, children: [] };
  const poner = s => { S.goals = c(s.goals); S.goalsDismissed = c(s.goalsDismissed); S.proyectos = c(s.proyectos); S.goalRepeats = []; };
  const foto = () => c({ goals: S.goals, goalsDismissed: S.goalsDismissed, proyectos: S.proyectos });
  const vacia = { goals: {}, goalsDismissed: {}, proyectos: { vida: [nodo], finanzas: [], salud: [], conocimiento: [], ia: [] } };
  const ix = () => (S.goals[hoy] || []).findIndex(g => g.fromTask === 'p1');
  const hacer = {
    nada: () => {}, tilda: () => toggleGoal(hoy, ix()), borra: () => deleteGoal(hoy, ix()),
    mueve: () => _tareaMoverUndo(hoy, S.goals[hoy][ix()].id, man, false),
  };
  let base = vacia;
  if (caso.yaSincronizada) { poner(vacia); syncDueProjectsToGoals(); base = foto(); }
  const equipo = accion => { poner(base); syncDueProjectsToGoals(); hacer[accion](); return foto(); };
  const a = equipo(caso.a), b = equipo(caso.b);
  const ver = s => ['hoy', 'man'].flatMap((n, i) => (s.goals[[hoy, man][i]] || []).filter(g => g.fromTask === 'p1').map(g => n + (g.done ? ' hecha' : '')));
  return [[a, b], [b, a]].map(([l, n]) => {
    const m = _mergeStates(c(base), c(l), c(n));
    const unido = ver(m);
    poner(m); syncDueProjectsToGoals(); syncDueProjectsToGoals();
    return { unido, pintado: ver(foto()), ids: Object.values(S.goals).flat().map(g => g.id) };
  });
}, caso);
const sinRepetidos = r => r.forEach(x => expect(new Set(x.ids).size, 'un id no está en dos días').toBe(x.ids.length));

test('los dos la crean sin verse: queda una', async ({ cmPage: page }) => {
  const r = await escena(page, { a: 'nada', b: 'nada' });
  for (const x of r) { expect(x.unido).toEqual(['hoy']); expect(x.pintado).toEqual(['hoy']); }
});
test('uno la tilda: queda una y hecha, en los dos órdenes', async ({ cmPage: page }) => {
  for (const ya of [false, true]) {
    const r = await escena(page, { a: 'tilda', b: 'nada', yaSincronizada: ya });
    for (const x of r) expect(x.pintado, 'sincronizada=' + ya).toEqual(['hoy hecha']);
  }
});
test('uno la borra a propósito: no reaparece', async ({ cmPage: page }) => {
  for (const ya of [false, true]) {
    const r = await escena(page, { a: 'borra', b: 'nada', yaSincronizada: ya });
    for (const x of r) expect(x.pintado, 'sincronizada=' + ya).toEqual([]);
  }
});
test('uno la pasa a mañana: no reaparece hoy ni queda dos veces', async ({ cmPage: page }) => {
  const r = await escena(page, { a: 'mueve', b: 'nada', yaSincronizada: true });
  for (const x of r) expect(x.pintado).toEqual(['man']);
  // Creada por separado y movida antes de sincronizar: según quién guarde primero la copia de mañana puede no quedar (vuelve sola mañana).
  const s = await escena(page, { a: 'mueve', b: 'nada' });
  for (const x of s) { expect(x.pintado.filter(v => v.startsWith('hoy'))).toEqual([]); expect(x.pintado.length).toBeLessThanOrEqual(1); }
  sinRepetidos(s);
});
test('con un id viejo ya creada no se agrega otra', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const hoy = getActiveDate();
    S.proyectos = { vida: [{ id: 'p1', label: 'Entregar TP', tipo: 'tarea', done: false, dueDate: hoy, children: [] }] };
    S.goals = { [hoy]: [{ id: 'viejo1', text: 'Entregar TP', done: false, fromTask: 'p1', fromTab: 'vida' }] }; S.goalsDismissed = {};
    syncDueProjectsToGoals();
    return S.goals[hoy].map(g => g.id);
  });
  expect(r).toEqual(['viejo1']);
});
test('con un solo equipo: empujar a mañana deja la copia allá y la de hoy vuelve como siempre, sin compartir id', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    window.confirm = () => true; window.showToast = () => {}; ['showFireEffect', 'showFailBanner'].forEach(f => { window[f] = () => {}; });
    const hoy = getActiveDate(), man = getTomorrow();
    S.proyectos = { vida: [{ id: 'p1', label: 'Entregar TP', tipo: 'tarea', done: false, dueDate: hoy, children: [] }] };
    S.goals = {}; S.goalsDismissed = {}; S.goalRepeats = [];
    syncDueProjectsToGoals(); pushRemaining();
    return { hoy: S.goals[hoy].map(g => g.id), man: S.goals[man].map(g => g.id) };
  });
  expect(r.hoy).toHaveLength(1); expect(r.man).toHaveLength(1);
  expect(r.hoy[0]).not.toBe(r.man[0]);
});
