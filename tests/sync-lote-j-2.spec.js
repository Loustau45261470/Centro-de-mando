// Lote J, segunda vuelta: cinco fallas de dos equipos (ventana de actividad, etiquetas, actividad movida de día, horas de sueño). Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

// ── 1 y 2 · Ventana de actividad ──
const abrirSuelta = async (page) => {
  await page.evaluate(() => {
    const d = getActiveDate();
    S.dayPlan = { [d]: { tasks: [{ id: 't1', text: 'Estudiar', area: 'vida', priority: 2, time: '10:00', duration: 60, habit: null, done: false }] } };
    S.planRecurring = []; openPlanModal(d, 't1');
  });
  await avisos(page);
};
const abrirSerie = async (page) => {
  await page.evaluate(() => {
    S.dayPlan = {};
    S.planRecurring = [{ id: 'r1', text: 'Gym', area: 'salud', priority: 2, time: '10:00', duration: 60, habit: null, startDate: '2026-01-01', repeat: { freq: 'daily', byDays: [] }, exceptions: {} }];
    openPlanModal(getActiveDate(), 'r1@' + getActiveDate());
  });
  await avisos(page);
};
const guardar = (page) => page.locator('#modal-plan-activity button', { hasText: 'Guardar' }).click();
const alcance = (page, s) => page.evaluate((s) => _recScopePick(s), s);
// Solo las actividades: el dibujado del calendario crea días vacíos por su cuenta.
const estado = (page) => page.evaluate(() => JSON.parse(JSON.stringify({ d: Object.entries(S.dayPlan).flatMap(([d, p]) => p.tasks.map((t) => [d, t])), r: S.planRecurring })));

test('1 · suelta: la hora del otro equipo más la duración de acá no entra: avisa y no guarda', async ({ cmPage: page }) => {
  await abrirSuelta(page);
  await page.locator('#planDur').fill('180');
  await llega(page, (o) => { o.dayPlan[getActiveDate()].tasks[0].time = '22:30'; });
  const antes = await estado(page);
  await guardar(page);
  expect(await estado(page)).toEqual(antes);
  expect(await dichos(page)).toContain('entre 05:00 y 00:00');
  await expect(page.locator('#planText')).toBeVisible();
});

for (const scope of ['day', 'all']) {
  test(`1 · repetida (${scope}): el horario combinado no entra: avisa y no guarda`, async ({ cmPage: page }) => {
    await abrirSerie(page);
    await page.locator('#planDur').fill('180');
    await llega(page, (o, s) => {
      if (s === 'day') o.planRecurring[0].exceptions[getActiveDate()] = { time: '22:30' };
      else o.planRecurring[0].time = '22:30';
    }, scope);
    const antes = await estado(page);
    await guardar(page);
    await alcance(page, scope);
    await expect.poll(() => dichos(page)).toContain('entre 05:00 y 00:00');
    expect(await estado(page)).toEqual(antes);
    await expect(page.locator('#planText')).toBeVisible();
  });
}

test('2 · solo ese día, y allá lo borraron o movieron: avisa, no revive y deja lo escrito', async ({ cmPage: page }) => {
  await abrirSerie(page);
  await page.locator('#planText').fill('Gym piernas');
  await llega(page, (o) => { o.planRecurring[0].exceptions[getActiveDate()] = { deleted: true }; });
  const antes = await estado(page);
  await guardar(page);
  await alcance(page, 'day');
  await expect.poll(() => dichos(page)).toMatch(/borró/);
  expect(await estado(page)).toEqual(antes);
  await expect(page.locator('#planText')).toBeVisible();
  await expect(page.locator('#planText')).toHaveValue('Gym piernas');
});

// ── 3 · Actividad suelta movida de día ──
const A = '2026-12-26', B = '2026-12-30', C = '2027-01-05';
const T = (id, x) => Object.assign({ id, text: id, area: 'vida', priority: 2, time: '10:00', duration: 60, habit: null, done: false }, x);
const dp = (dias) => ({ dayPlan: Object.fromEntries(Object.entries(dias).map(([d, tasks]) => [d, { tasks }])) });
const mezcla = (page, base, local, nube) => page.evaluate(([b, l, c]) => {
  const antes = JSON.stringify([b, l, c]), r = _mergeStates(b, l, c).dayPlan;
  return {
    plan: Object.keys(r).sort().flatMap((d) => (r[d].tasks || []).map((t) => [d, t.id, t.text, t.time])),
    intacto: JSON.stringify([b, l, c]) === antes,
  };
}, [base, local, nube]);

test('3 · uno la edita y el otro la pasa de día (en los dos sentidos): queda una, en el día nuevo, con todo', async ({ cmPage: page }) => {
  const base = dp({ [A]: [T('t1'), T('t2')] });
  const edita = dp({ [A]: [T('t1', { text: 'editada' }), T('t2')] });
  const mueve = dp({ [A]: [T('t2')], [B]: [T('t1', { time: '16:00' })] });
  const esperado = [[A, 't2', 't2', '10:00'], [B, 't1', 'editada', '16:00']];
  for (const [l, c] of [[edita, mueve], [mueve, edita]]) {
    const r = await mezcla(page, base, l, c);
    expect(r.plan).toEqual(esperado);
    expect(r.intacto).toBe(true);
  }
});

test('3 · mover sin edición ajena sobre esa actividad', async ({ cmPage: page }) => {
  const base = dp({ [A]: [T('t1'), T('t2')] });
  const r = await mezcla(page, base, dp({ [A]: [T('t2')], [B]: [T('t1')] }), dp({ [A]: [T('t1'), T('t2', { text: 'otra' })] }));
  expect(r.plan).toEqual([[A, 't2', 'otra', '10:00'], [B, 't1', 't1', '10:00']]);
  expect(r.intacto).toBe(true);
});

test('3 · los dos la mueven: a días distintos gana la nube; al mismo día se juntan los cambios', async ({ cmPage: page }) => {
  const base = dp({ [A]: [T('t1')] });
  let r = await mezcla(page, base, dp({ [A]: [], [B]: [T('t1', { text: 'editada' })] }), dp({ [A]: [], [C]: [T('t1', { time: '12:00' })] }));
  expect(r.plan).toEqual([[C, 't1', 'editada', '12:00']]);
  expect(r.intacto).toBe(true);
  r = await mezcla(page, base, dp({ [A]: [], [B]: [T('t1', { text: 'editada' })] }), dp({ [A]: [], [B]: [T('t1', { time: '12:00' })] }));
  expect(r.plan).toEqual([[B, 't1', 'editada', '12:00']]);
});

test('3 · borrada en un lado y movida en el otro, reordenar, y sin ancestro: como antes', async ({ cmPage: page }) => {
  const base = dp({ [A]: [T('t1'), T('t2')] });
  const borra = dp({ [A]: [T('t2')] });
  const mueve = dp({ [A]: [T('t2')], [B]: [T('t1')] });
  for (const [l, c] of [[borra, mueve], [mueve, borra]]) {
    expect((await mezcla(page, base, l, c)).plan).toEqual([[A, 't2', 't2', '10:00'], [B, 't1', 't1', '10:00']]);
  }
  const r = await mezcla(page, base, dp({ [A]: [T('t2'), T('t1')] }), dp({ [A]: [T('t1', { text: 'editada' }), T('t2')] }));
  expect(r.plan.map((x) => [x[0], x[1], x[2]])).toEqual([[A, 't1', 'editada'], [A, 't2', 't2']]);
  expect(r.intacto).toBe(true);
  const s = await mezcla(page, {}, dp({ [A]: [T('t1')] }), mueve);
  expect(s.plan.filter((x) => x[1] === 't1').map((x) => x[0])).toEqual([A, B]);
});

// ── 4 · Etiquetas de una idea ──
const abrirIdea = async (page, tags) => {
  await page.evaluate((tags) => {
    openMapaIdeasOverlay();
    S.mapaIdeas.notes = [{ id: 'n1', texto: 'Idea', tags, creado: 1, editado: 1 }];
    miOpenNote('n1'); miEditNote('n1');
  }, tags);
};
const guardarIdea = (page) => page.locator('#mi-overlay button', { hasText: 'Guardar' }).click();
const etiquetas = (page) => page.evaluate(() => S.mapaIdeas.notes[0].tags);

test('4 · cada equipo agrega y saca etiquetas distintas: quedan combinadas', async ({ cmPage: page }) => {
  await abrirIdea(page, ['a', 'b', 'c']);
  await page.locator('#mi-edit-tags').fill('a, c, aca');
  await llega(page, (o) => { o.mapaIdeas.notes[0].tags = ['a', 'b', 'alla']; });
  await guardarIdea(page);
  expect(await etiquetas(page)).toEqual(['a', 'alla', 'aca']);
});

test('4 · con un solo equipo se respeta el orden y lo quitado', async ({ cmPage: page }) => {
  await abrirIdea(page, ['a', 'b', 'c']);
  await page.locator('#mi-edit-tags').fill('c, a');
  await guardarIdea(page);
  expect(await etiquetas(page)).toEqual(['c', 'a']);
});

test('4 · con un solo equipo, cambiar solo el orden también se guarda', async ({ cmPage: page }) => {
  await abrirIdea(page, ['a', 'b']);
  await page.locator('#mi-edit-tags').fill('b, a');
  await guardarIdea(page);
  expect(await etiquetas(page)).toEqual(['b', 'a']);
});

// ── 5 · Horas de sueño ──
const sueno = (page, base, local, nube) => page.evaluate(([b, l, c]) => {
  const antes = JSON.stringify([b, l, c]), r = _mergeStates({ sleepLog: b }, { sleepLog: l }, { sleepLog: c }).sleepLog;
  return { log: r, intacto: JSON.stringify([{ sleepLog: b }, { sleepLog: l }, { sleepLog: c }].map((x) => x.sleepLog)) === antes };
}, [base, local, nube]);

test('5 · cada equipo carga una hora: la duración se calcula', async ({ cmPage: page }) => {
  const r = await sueno(page, {}, { [A]: { waketime: '07:00' } }, { [A]: { bedtime: '23:30' } });
  expect(r.log[A]).toMatchObject({ bedtime: '23:30', waketime: '07:00', hours: 7.5 });
  expect(r.intacto).toBe(true);
});

test('5 · cada equipo corrige una hora distinta: la duración se rehace; lo demás no se toca', async ({ cmPage: page }) => {
  const viejo = { hours: 6 }, igual = { bedtime: '23:00', waketime: '07:00', hours: 99 };
  const base = { [A]: { bedtime: '23:00', waketime: '07:00', hours: 8 }, [B]: viejo, [C]: igual };
  const local = { [A]: { bedtime: '23:00', waketime: '06:00', hours: 7 }, [B]: { hours: 6, wellness: { mood: 4 } }, [C]: igual };
  const nube = { [A]: { bedtime: '22:00', waketime: '07:00', hours: 9 }, [B]: viejo, [C]: Object.assign({ wellness: { mood: 2 } }, igual) };
  const r = await sueno(page, base, local, nube);
  expect(r.log[A]).toMatchObject({ bedtime: '22:00', waketime: '06:00', hours: 8 });
  expect(r.log[B]).toEqual({ hours: 6, wellness: { mood: 4 } });
  expect(r.log[C].hours).toBe(99);
  expect(r.intacto).toBe(true);
});

test('5 · la pareja final es la de un equipo pero la duración venía del otro: se rehace, en los dos órdenes', async ({ cmPage: page }) => {
  const casos = [
    ['23:00', '07:00', 8, '23:30', '07:30', 8, '23:00', '07:30', 8.5],
    ['22:00', '07:30', 9.5, '22:00', '06:00', 8, '22:00', '07:00', 9],
  ].map((c) => [0, 3, 6].map((i) => ({ [A]: { bedtime: c[i], waketime: c[i + 1], hours: c[i + 2] } })));
  for (const [base, uno, otro] of casos) for (const [l, n] of [[uno, otro], [otro, uno]]) {
    const e = (await sueno(page, base, l, n)).log[A];
    expect(e.hours, JSON.stringify(e)).toBe(await page.evaluate((x) => _sleepCalcHours(x.bedtime, x.waketime), e));
  }
});
