// Sesión de gimnasio en dos equipos: cada serie tiene id propio (se ubica y se combina sin adivinar) y las hojas abiertas sobreviven al redibujo.
// Casos de la revisión de la v719 (F1 a F5). Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));
async function empezar(page, desde = 'salud') {
  await page.click(`.nav-btn[data-tab="${desde}"]`);
  await page.evaluate(() => {
    S.exerciseLibrary = [{ id: 'l1', name: 'Press inventado', equipment: 'Barra', muscle: 'Pecho', defaultRestSecs: 90, defaultSets: 2 },
      { id: 'l2', name: 'Remo inventado', equipment: 'Barra', muscle: 'Espalda', defaultRestSecs: 90, defaultSets: 2 }];
    S.routines = [{ id: 'r1', name: 'Rutina A', icon: 'A', exercises: [{ id: 'e1', libId: 'l1', restSecs: 90, sets: 2 }, { id: 'e2', libId: 'l2', restSecs: 90, sets: 2 }] }];
    S.exerciseHistory = {};
    S.routineLog = { r1: [{ id: 'x', date: '2026-12-01', exSets: { e1: [{ weight: 40, reps: 10, done: true }, { weight: 50, reps: 8, done: true }] }, vol: 800, sets: 2, duration: 60 }] };
    _entAbrir('plan'); startRutinaSession('r1');
  });
  await expect(page.locator('#rtn-sets-e1 .ses-row')).toHaveCount(2);
}
const series = (page) => page.evaluate(() => S.activeRtnSession.exSets.e1.map((s) => `${s.weight || 0}x${s.reps || 0}${s.done ? ' hecha' : ''}`));
const kilos = (page, i) => page.locator('#rtn-sets-e1 input[data-f=w]').nth(i);

test('F1: escribir en una serie que el otro equipo borró no cae en otra, y avisa', async ({ cmPage: page }) => {
  await empezar(page);
  await kilos(page, 0).fill('45');
  await llega(page, (o) => { const l = o.activeRtnSession.exSets.e1; l.shift(); l[0].done = true; l.push({ weight: 60, reps: 5, id: 'nueva' }); });
  await kilos(page, 0).blur();
  await expect(page.locator('#rtn-sets-e1 .ses-row')).toHaveCount(2);
  expect(await series(page)).toEqual(['50x8 hecha', '60x5']);
});

for (const desde of ['vida', 'salud']) {
  test(`F2 y F3, desde ${desde}: un cambio del otro equipo no cierra la nota ni «Terminar sesión», y no pierde lo escrito`, async ({ cmPage: page }) => {
    await empezar(page, desde);
    await page.evaluate(() => EntrenoNotas.abrir());
    await page.locator('#eno-n-txt').fill('Nota a medio escribir');
    await page.locator('#eno-n-txt').blur();
    await llega(page, (o) => { o.activeRtnSession.exSets.e1[1].done = true; });
    await expect(page.locator('#rtn-sets-e1 .ses-row').nth(1)).toHaveClass(/ses-row-done/);   // sí se redibujó
    await expect(page.locator('#eno-n-txt')).toHaveValue('Nota a medio escribir');
    await page.locator('#ses-hoja button', { hasText: 'Guardar nota' }).click();
    expect(await page.evaluate(() => S.activeRtnSession.notas.map((n) => n.texto))).toEqual(['Nota a medio escribir']);
    await expect(page.locator('#ses-hoja')).toHaveCount(0);
    await page.evaluate(() => sesFinalizar());
    await page.locator('#ses-d-int').fill('8');
    await page.locator('#ses-d-int').blur();
    await llega(page, (o) => { o.activeRtnSession.exSets.e1[0].done = true; });
    await expect(page.locator('#rtn-sets-e1 .ses-row').nth(0)).toHaveClass(/ses-row-done/);
    await expect(page.locator('#ses-d-int')).toHaveValue('8');
    await expect(page.locator('.ses-sheet')).toHaveCount(1);
  });
}

test('F4: si el otro equipo ya terminó la sesión, «Guardar sesión» avisa', async ({ cmPage: page }) => {
  await empezar(page);
  await page.evaluate(() => { window.__t = []; const o = showToast; window.showToast = (m, ...r) => { __t.push(m); return o(m, ...r); }; sesFinalizar(); });
  await page.locator('#ses-d-int').fill('8');
  await llega(page, (o) => { o.activeRtnSession = null; });
  await page.evaluate(() => sesGuardar());
  expect((await page.evaluate(() => __t)).join()).toContain('ya se terminó en el otro equipo');
  await expect(page.locator('.ses-sheet')).toHaveCount(0);
});

test('F5: combinar por id: lo borrado no revive, lo editado no se duplica y lo agregado en los dos queda', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const s = (id, weight, reps = 10) => ({ weight, reps, id }), ses = (e1, m = {}) => ({ activeRtnSession: { routineId: 'r1', startedAt: 5, exOrder: ['e1', 'e2'], exMeta: { e1: { libId: 'l1' }, e2: { libId: 'l2' } }, exSets: { e1, e2: [s('z', 5)] }, ...m } });
    const b = () => [s('a', 10), s('b', 20), s('c', 30)];
    const pesos = (l, c) => _mergeStates(ses(b()), ses(l), ses(c)).activeRtnSession.exSets.e1.map((x) => x.weight + 'x' + x.reps);
    const de = (o, f) => { const x = ses(b()); f(x.activeRtnSession); return x; };
    const mio = de(0, (x) => { x.exOrder = ['e1', 'e2', 'n1']; x.exMeta.n1 = { libId: 'l3' }; x.exSets.n1 = [s('n', 1)]; });
    const suyo = de(0, (x) => { x.exOrder = ['e1', 'n2']; delete x.exMeta.e2; delete x.exSets.e2; x.exMeta.n2 = { libId: 'l4' }; x.exSets.n2 = [s('m', 2)]; });
    const j = _mergeStates(ses(b()), mio, suyo).activeRtnSession;
    return { borra3edita1: pesos([s('a', 11), s('b', 20), s('c', 30)], [s('a', 10), s('b', 20)]), borra1edita3: pesos([s('a', 10), s('b', 20), s('c', 35)], [s('b', 20), s('c', 30)]),
      borraAca: pesos([s('b', 20), s('c', 30)], [s('a', 10), s('b', 20), s('c', 30), s('d', 40)]), campos: pesos([s('a', 11), s('b', 20), s('c', 30)], [s('a', 10, 12), s('b', 20), s('c', 30)]),
      ejercicios: [j.exOrder, Object.keys(j.exMeta).sort(), Object.keys(j.exSets).sort()] };
  });
  expect(r).toEqual({ borra3edita1: ['11x10', '20x10'], borra1edita3: ['20x10', '35x10'], borraAca: ['20x10', '30x10', '40x10'], campos: ['11x12', '20x10', '30x10'],
    ejercicios: [['e1', 'n1', 'n2'], ['e1', 'n1', 'n2'], ['e1', 'n1', 'n2']] });
});

test('el id de la serie no pasa al historial y dibujar no lo agrega', async ({ cmPage: page }) => {
  await empezar(page);
  await kilos(page, 0).fill('42,5'); await kilos(page, 0).blur();
  await page.locator('#ses-ex-e1 .ses-addset').click();
  const ids = await page.evaluate(() => Object.values(S.activeRtnSession.exSets).flat().map((s) => s.id));
  expect([ids.length, new Set(ids).size, ids.every(Boolean)]).toEqual([4, 4, true]);
  await page.evaluate(() => finishRtnSession());
  expect(await page.evaluate(() => S.routineLog.r1.at(-1).exSets.e1)).toEqual([{ weight: 42.5, reps: 10, done: false }, { weight: 50, reps: 8, done: false }, { weight: 0, reps: 0, done: false }]);
  expect(await page.evaluate(() => JSON.stringify([S.routineLog, S.exerciseHistory]).includes('"id":"ses-') && !/"done":(true|false),"id"/.test(JSON.stringify([S.routineLog, S.exerciseHistory])))).toBe(true);
  await page.evaluate(() => { S.activeRtnSession = { routineId: 'r1', startedAt: 9, exOrder: ['e1'], exMeta: { e1: { libId: 'l1', restSecs: 90 } }, exSets: { e1: [{ weight: 1, reps: 1 }] } }; renderRutinas(); });
  expect(await page.evaluate(() => S.activeRtnSession.exSets.e1)).toEqual([{ weight: 1, reps: 1 }]);
});

test('G1 a G3: sacar un ejercicio que allá se cargó lo deja a la vista; borrar una serie cada uno no revive; notas y medidas de los dos quedan', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const s = (id, weight, x = {}) => ({ weight, reps: 10, id, ...x }), n = (id) => ({ id, t: 1, instId: null, texto: 'Nota ' + id });
    const ses = (f = () => {}) => { const x = { routineId: 'r1', startedAt: 5, exOrder: ['e1', 'e2', 'e3'], exMeta: { e1: { libId: 'l1' }, e2: { libId: 'l2' }, e3: { libId: 'l3' } }, exSets: { e1: [s('a', 10), s('b', 20)], e2: [s('c', 5)], e3: [s('d', 6)] }, notas: [n('0')] }; f(x); return { activeRtnSession: x }; };
    const une = (l, c) => _mergeStates(ses(), ses(l), ses(c)).activeRtnSession;
    const saca = (x) => { x.exOrder = ['e1', 'e3']; delete x.exMeta.e2; delete x.exSets.e2; }, marca = (x) => { x.exSets.e2[0].done = true; };
    const ver = (j) => [j.exOrder, Object.keys(j.exMeta).sort(), Object.keys(j.exSets).sort()];
    const j = une((x) => { x.notas.push(n('A')); x.exMedidas = { e1: { int: 7 } }; }, (x) => { x.notas.push(n('B')); x.exMedidas = { e2: { con: 4 } }; });
    return { acaSaca: ver(une(saca, marca)), allaSaca: ver(une(marca, saca)), sinTocar: ver(une(saca, () => {})),
      dosBorradas: une((x) => { x.exSets.e1.shift(); }, (x) => { x.exSets.e1.pop(); }).exSets.e1, notas: j.notas.map((x) => x.id).sort(), med: j.exMedidas };
  });
  const todo = [['e1', 'e2', 'e3'], ['e1', 'e2', 'e3'], ['e1', 'e2', 'e3']], sin = [['e1', 'e3'], ['e1', 'e3'], ['e1', 'e3']];
  expect(r).toEqual({ acaSaca: todo, allaSaca: todo, sinTocar: sin, dosBorradas: [], notas: ['0', 'A', 'B'], med: { e1: { int: 7 }, e2: { con: 4 } } });
});

test('G2: un ejercicio que quedó sin series se dibuja y deja agregar una', async ({ cmPage: page }) => {
  await empezar(page);
  await page.evaluate(() => { S.activeRtnSession.exSets.e1 = []; renderRutinas(); });
  await page.locator('#ses-ex-e1 .ses-addset').click();
  expect(await series(page)).toEqual(['0x0']);
  await expect(page.locator('#rtn-sets-e1 .ses-row')).toHaveCount(1);
});

test('G4: la hoja abierta no pisa lo que cargó el otro equipo', async ({ cmPage: page }) => {
  await empezar(page);
  await page.evaluate(() => { S.activeRtnSession.notas = [{ id: 'n1', t: 1, instId: null, texto: 'Vieja' }, { id: 'n2', t: 2, instId: null, texto: 'Otra' }]; EntrenoNotas.ficha('e1'); });
  await llega(page, (o) => { o.activeRtnSession.exMedidas = { e1: { int: 7 } }; });
  await expect(page.locator('#ses-hoja .eno-mb.on')).toHaveText('7');   // la hoja muestra lo vigente
  await expect(page.locator('#ses-hoja')).toHaveCount(1);
  const guardar = () => page.locator('#ses-hoja .pe-pri').click();
  const soltar = () => page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => EntrenoNotas.abrir('', 'n1')); await soltar();
  await llega(page, (o) => { o.activeRtnSession.notas[0].texto = 'Nueva de allá'; });
  await guardar();
  await page.evaluate(() => EntrenoNotas.abrir('', 'n2')); await soltar();
  await llega(page, (o) => { o.activeRtnSession.notas.pop(); });
  await guardar();
  expect(await page.evaluate(() => S.activeRtnSession.notas.map((n) => n.texto))).toEqual(['Nueva de allá']);
  await page.evaluate(() => EntrenoNotas.pro()); await soltar();
  await llega(page, (o) => { o.activeRtnSession.proposito = 'El de allá'; });
  await guardar();
  expect(await page.evaluate(() => S.activeRtnSession.proposito)).toBe('El de allá');
  // Terminar con un propósito escrito acá mientras allá fijaron otro: quedan los dos.
  await page.evaluate(() => { delete S.activeRtnSession.proposito; sesFinalizar(); });
  await page.locator('#ses-d-pro').fill('El de acá'); await soltar();
  await llega(page, (o) => { o.activeRtnSession.proposito = 'El de allá'; });
  await page.evaluate(() => sesGuardar());
  expect(await page.evaluate(() => S.routineLog.r1.at(-1).proposito)).toBe('El de allá · El de acá');
});

test('G5: si un equipo con la versión vieja reescribió la serie sin id, lo escrito se guarda igual', async ({ cmPage: page }) => {
  await empezar(page);
  await kilos(page, 1).fill('55');
  await llega(page, (o) => { delete o.activeRtnSession.exSets.e1[1].id; });
  await kilos(page, 1).blur();
  expect(await series(page)).toEqual(['40x10', '55x8']);
});

test('H1 y H2: «Cómo salió» cuenta como cargado, y un ejercicio reemplazado allá conserva a qué historial va', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const ses = (f = () => {}) => { const x = { routineId: 'r1', startedAt: 5, exOrder: ['e1', 'e2'], exMeta: { e1: { libId: 'l1' }, e2: { libId: 'l2' } }, exSets: { e1: [{ id: 'a', weight: 10, reps: 5 }], e2: [{ id: 'c', weight: 5, reps: 5 }] }, exMedidas: { e2: { con: 3 } } }; f(x); return { activeRtnSession: x }; };
    const saca = (id) => (x) => { x.exOrder = x.exOrder.filter((k) => k !== id); delete x.exMeta[id]; delete x.exSets[id]; delete x.exMedidas[id]; };
    const mide = (id) => (x) => { x.exMedidas[id] = { ...x.exMedidas[id], int: 8 }; };
    const cambia = (x) => { x.exSets.e1[0].done = true; x.exOrder[0] = 'n'; x.exMeta.n = { libId: 'l3' }; x.exSets.n = [{ id: 'n1', weight: 1, reps: 1 }]; };
    const ver = (l, c, id) => { const j = _mergeStates(ses(), ses(l), ses(c)).activeRtnSession; return [j.exOrder, !!j.exSets[id], (j.exMeta[id] || {}).libId, j.exMedidas[id]]; };
    return { h1: ver(saca('e1'), mide('e1'), 'e1'), h1rev: ver(mide('e1'), saca('e1'), 'e1'), conPrevia: ver(saca('e2'), mide('e2'), 'e2'), sinTocar: ver(saca('e2'), () => {}, 'e2'),
      serie: ver(saca('e2'), (x) => { x.exSets.e2[0].done = true; }, 'e2'), serieRev: ver((x) => { x.exSets.e2[0].done = true; }, saca('e2'), 'e2'),
      h2: ver(saca('e1'), cambia, 'e1'), h2rev: ver(cambia, saca('e1'), 'e1') };
  });
  const v = [['e1', 'e2'], true, 'l1', { int: 8 }];
  expect(r.h1).toEqual(v); expect(r.h1rev).toEqual(v);
  expect(r.conPrevia).toEqual([['e1', 'e2'], true, 'l2', { con: 3, int: 8 }]);
  // Con la medida ya sincronizada: el ejercicio que vuelve porque allá le cargaron una serie, vuelve con ella.
  for (const k of ['serie', 'serieRev']) expect(r[k]).toEqual([['e1', 'e2'], true, 'l2', { con: 3 }]);
  expect(r.sinTocar.slice(0, 2)).toEqual([['e1'], false]);
  for (const k of ['h2', 'h2rev']) { expect([...r[k][0]].sort()).toEqual(['e2', 'n']); expect(r[k].slice(1, 3)).toEqual([true, 'l1']); }
});

test('H3: con series reescritas sin id, lo escrito nunca cae en otra serie', async ({ cmPage: page }) => {
  await empezar(page);
  await kilos(page, 0).fill('45');
  await llega(page, (o) => { o.activeRtnSession.exSets.e1 = [{ weight: 50, reps: 8, done: true }, { weight: 60, reps: 5 }]; });
  await kilos(page, 0).blur();
  await expect(page.locator('#rtn-sets-e1 .ses-row')).toHaveCount(2);
  expect(await series(page)).toEqual(['50x8 hecha', '60x5']);
});
