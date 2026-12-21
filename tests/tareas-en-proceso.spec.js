// Tareas del día «en proceso»: tercer estado (además de hecha / no hecha) que se marca desde el menú «⋯» de la fila.
// Campo opcional g.enProceso = true; hecha siempre gana. Una tarea en proceso NO cuenta ni como hecha ni como no hecha en ningún cálculo.
// Datos inventados; el reloj se fija con page.clock. Corre en escritorio (Planificación) y en celular (tarjeta de la sección).
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const { abrirCuadro, esMovil } = require('./support/matriz');

const HOY = '2026-11-24';
const hora = (page, d, hh, mm) => page.clock.setFixedTime(new Date(2026, 10, d, hh, mm));
const CAP = process.env.CM_CAPTURAS_PROCESO;

async function armar(page, goals, extra, hh = 11, mm = 10) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await hora(page, 24, hh, mm);
  await page.evaluate(([gs, ex]) => {
    S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'ep' + i, done: false, q: 'ui', priority: 'high', ...g }));
    if (ex && ex.ayer) S.goals[ex.ayer.fecha] = ex.ayer.tareas.map((g, i) => ({ id: 'epa' + i, done: false, q: 'ui', priority: 'high', ...g }));
    if (ex && ex.manana) S.goals[getTomorrow()] = ex.manana.map((g, i) => ({ id: 'epm' + i, done: false, q: 'ui', priority: 'high', ...g }));
    saveState(); renderGoals();
  }, [goals, extra || null]);
  await abrirLista(page);
}
async function abrirLista(page) {
  if (!esMovil(page)) {
    await page.evaluate(() => plannerOverlayOpen());
    await expect(page.locator('#ov-planner')).toHaveClass(/show/);
    await expect(page.locator('#metas-hoy-card')).toBeVisible();
  } else await expect(page.locator('#metas-readonly-card')).toBeVisible();
  await abrirCuadro(page, 'ui');
}
async function recargar(page, d, hh, mm) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await hora(page, d, hh, mm);
  await waitForBoot(page);
  await completeLoginOverlay(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate(() => renderGoals());
  await abrirLista(page);
}
const lista = (page) => esMovil(page) ? page.locator('#metas-readonly-card') : page.locator('#goalList');
const principal = (page, q = 'ui') => lista(page).locator(`.tl-q[data-q="${q}"] .tl-q-list .mrd-item`);
const textos = (page, q = 'ui') => principal(page, q).locator('.mrd-text');
const fila = (page, t, q = 'ui') => principal(page, q).filter({ hasText: t });
const menu = (page) => page.locator('.tl-menu');
const tarea = (page, t) => page.evaluate(([x, d]) => { const g = S.goals[d].find((y) => y.text === x); return g ? JSON.parse(JSON.stringify(g)) : null; }, [t, HOY]);
const cuenta = (page, t) => page.evaluate(([x, d]) => { const g = S.goals[d].find((y) => y.text === x); return CMDeadlines.tareaCuenta(g); }, [t, HOY]);
async function elegir(page, t, opcion) {
  await fila(page, t).locator('.goal-more').click();
  await expect(menu(page)).toHaveCount(1);
  await expect(menu(page)).toHaveAttribute('role', 'menu');
  await menu(page).getByRole('menuitem', { name: opcion }).click();
  await expect(menu(page)).toHaveCount(0);
}
async function shot(page, nombre) {
  if (!CAP) return;
  fs.mkdirSync(CAP, { recursive: true });
  await page.screenshot({ path: path.join(CAP, `${nombre}-${(page.viewportSize() || {}).width}.png`) });
}

const BASE = [{ text: 'Llamar al banco', time: '10:30' }, { text: 'Imprimir boleta', franja: 'm' }, { text: 'Sin hora A' }, { text: 'Sin hora B' }];

test('1) desde ⋯ se marca y se quita «En proceso»; la fila lo muestra y no cambia de lugar ni de ord', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, BASE);
  await expect(textos(cmPage)).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Sin hora A', 'Sin hora B']);
  await fila(cmPage, 'Sin hora A').locator('.goal-more').click();
  await expect(menu(cmPage).getByRole('menuitem')).toHaveText([/En proceso/, /Reprogramar/]);   // sin Quitar mientras no esté en proceso (+ Reprogramar…, T3)
  await expect(menu(cmPage).getByRole('menuitem', { name: 'Quitar en proceso' })).toHaveCount(0);
  await cmPage.keyboard.press('Escape');
  await expect(menu(cmPage)).toHaveCount(0);
  expect(await tarea(cmPage, 'Sin hora A')).not.toHaveProperty('enProceso');   // abrir y cerrar no toca nada
  await elegir(cmPage, 'Sin hora A', 'En proceso');
  const f = fila(cmPage, 'Sin hora A');
  await expect(f).toHaveClass(/proceso/);
  await expect(f.locator('.ep-tag')).toHaveText('en proceso');
  await expect(f.locator('.mrd-check')).toHaveAttribute('aria-label', /en proceso/i);
  await expect(textos(cmPage)).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Sin hora A', 'Sin hora B']);   // misma posición
  const t = await tarea(cmPage, 'Sin hora A');
  expect(t.enProceso).toBe(true); expect(t.done).toBe(false); expect(t).not.toHaveProperty('ord');
  await shot(cmPage, 'proceso');
  await fila(cmPage, 'Sin hora A').locator('.goal-more').click();
  await expect(menu(cmPage).getByRole('menuitem')).toHaveText([/Quitar en proceso/, /Reprogramar/]);
  await menu(cmPage).getByRole('menuitem', { name: 'Quitar en proceso' }).click();
  await expect(fila(cmPage, 'Sin hora A')).not.toHaveClass(/proceso/);
  await expect(fila(cmPage, 'Sin hora A').locator('.ep-tag')).toHaveCount(0);
  expect(await tarea(cmPage, 'Sin hora A')).not.toHaveProperty('enProceso');
  expect(consoleErrors).toEqual([]);
});

test('2) tocar ⋯ no arrastra ni guarda orden; sigue en proceso tras recargar y la casilla sigue marcando hecha de un toque', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, BASE);
  await elegir(cmPage, 'Sin hora B', 'En proceso');
  expect(await cmPage.evaluate((d) => S.goals[d].some((g) => 'ord' in g), HOY)).toBe(false);   // ni ⋯ ni «en proceso» numeran el cuadro
  await recargar(cmPage, 24, 11, 10);
  await expect(fila(cmPage, 'Sin hora B')).toHaveClass(/proceso/);
  await expect(textos(cmPage)).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Sin hora A', 'Sin hora B']);
  // hecha le gana: un toque en la casilla → hecha y sin «en proceso»
  await fila(cmPage, 'Sin hora B').locator('.mrd-check').click();
  const t = await tarea(cmPage, 'Sin hora B');
  expect(t.done).toBe(true); expect(t).not.toHaveProperty('enProceso');
  await lista(cmPage).locator('.tl-sel button[data-f="m"]').click();
  await lista(cmPage).locator('.tl-q[data-q="ui"] .tl-dfold').click();
  const hecha = lista(cmPage).locator('.tl-q[data-q="ui"] .tl-done-rows .mrd-item').filter({ hasText: 'Sin hora B' });
  await expect(hecha).not.toHaveClass(/proceso/);
  await expect(hecha.locator('.goal-more')).toHaveCount(0);   // una hecha no se marca en proceso
  // desmarcar hecha → vuelve a «no hecha» (no a «en proceso»)
  await hecha.locator('.mrd-check').click();
  const u = await tarea(cmPage, 'Sin hora B');
  expect(u.done).toBe(false); expect(u).not.toHaveProperty('enProceso');
  await expect(fila(cmPage, 'Sin hora B')).not.toHaveClass(/proceso/);
  expect(consoleErrors).toEqual([]);
});

test('3) contador «2 / 3 completadas · 1 en proceso», LED y barra con un tramo propio; no cuenta ni como hecha ni como no hecha', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'T uno' }, { text: 'T dos' }, { text: 'T tres' }, { text: 'T cuatro' }]);
  await cmPage.evaluate((d) => { S.goals[d][0].done = true; S.goals[d][1].done = true; S.goals[d][2].enProceso = true; saveState(); renderGoals(); }, HOY);
  const h = await cmPage.evaluate(() => ({
    card: Array.from(document.querySelector('#metas-readonly-card .mrd-prog').children).map((c) => c.textContent).join(' '),
    ledOn: document.querySelectorAll('#metas-readonly-card .tl-prog .tl-leds i.on').length,
    ledEp: document.querySelectorAll('#metas-readonly-card .tl-prog .tl-leds i.ep').length,
    ledTotal: document.querySelectorAll('#metas-readonly-card .tl-prog .tl-leds i').length,
    num: document.getElementById('goalsDoneNum').textContent, tot: document.getElementById('goalsTotalNum').textContent,
    lbl: document.getElementById('goalsLabel').textContent,
    seg: document.querySelectorAll('#goalsBar > div').length, segEp: document.querySelectorAll('#goalsBar > div.ep').length,
    ticker: document.getElementById('ticker-inner').textContent,
  }));
  expect(h.card).toBe('2 / 3 completadas · 1 en proceso');
  expect(h.ledTotal).toBe(4); expect(h.ledOn).toBe(2); expect(h.ledEp).toBe(1);
  expect(h.num).toBe('2'); expect(h.tot).toBe('/ 3'); expect(h.lbl).toBe('completadas · 1 en proceso');
  expect(h.seg).toBe(4); expect(h.segEp).toBe(1);
  expect(h.ticker).toContain('1 tarea pendiente hoy');   // «T cuatro»; la que está en proceso no es pendiente
  expect(h.ticker).not.toContain('2 tareas pendientes');
  // «por hacer» del cuadro: solo las que cuentan
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-cnt b')).toHaveText('1');
  await shot(cmPage, 'contador');
  expect(consoleErrors).toEqual([]);
});

test('4) un día con solo tareas en proceso se trata como un día sin tareas; y la racha de tareas ya no se calcula (S.streak queda intacto)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'Solo en proceso', enProceso: true }]);
  const ayer = '2026-11-23';
  await cmPage.evaluate((a) => { S.streak = { count: 3, lastDate: a }; saveState(); renderGoals(); }, ayer);
  const r = await cmPage.evaluate(() => ({ s: JSON.parse(JSON.stringify(S.streak)), tot: document.getElementById('goalsTotalNum').textContent, lbl: document.getElementById('goalsLabel').textContent, card: Array.from(document.querySelector('#metas-readonly-card .mrd-prog').children).map((c) => c.textContent).join(' ') }));
  expect(r.s).toEqual({ count: 3, lastDate: ayer });
  expect(r.tot).toBe('/ 0'); expect(r.lbl).toBe('1 en proceso');   // no dice «¡todo listo!»
  expect(r.card).toBe('0 / 0 completadas · 1 en proceso');
  // día cumplido (una hecha + el resto en proceso): antes sumaba la racha, ahora no existe ni la píldora ni el cálculo
  await cmPage.evaluate(() => { S.goals[getActiveDate()].push({ id: 'ok1', text: 'Otra', done: true, q: 'ui', priority: 'high' }); saveState(); renderGoals(); });
  expect(await cmPage.evaluate(() => S.streak)).toEqual({ count: 3, lastDate: ayer });
  await expect(cmPage.locator('#streakPill')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('5) «¡Misión cumplida!» solo con al menos una hecha y todas las que cuentan hechas (las en proceso no impiden ni dan el logro)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'M uno' }, { text: 'M dos' }, { text: 'M proceso', enProceso: true }]);
  await cmPage.evaluate(() => { window.__mision = 0; const o = window.showMissionBanner; window.showMissionBanner = function () { window.__mision++; return o.apply(this, arguments); }; });
  await fila(cmPage, 'M uno').locator('.mrd-check').click();
  expect(await cmPage.evaluate(() => window.__mision)).toBe(0);   // falta M dos
  await fila(cmPage, 'M dos').locator('.mrd-check').click();
  await expect.poll(() => cmPage.evaluate(() => window.__mision)).toBe(1);   // las que cuentan están hechas; la de en proceso no lo impide
  // solo en proceso: nada que festejar
  await cmPage.evaluate(() => { window.__mision = 0; S.goals[getActiveDate()] = [{ id: 'x1', text: 'Única', done: false, enProceso: true, q: 'ui', priority: 'high' }]; saveState(); renderGoals(); });
  expect(await cmPage.evaluate(() => { const g = S.goals[getActiveDate()]; return g.length > 0 && g.filter(CMDeadlines.tareaCuenta).length === 0; })).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('6) una hecha con en proceso a la vez (merge) se ve hecha y, al desmarcarla, no resucita «en proceso»', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'Mixta', done: true, enProceso: true }, { text: 'Otra' }]);
  expect(await cuenta(cmPage, 'Mixta')).toBe(true);
  expect(await cmPage.evaluate(() => CMDeadlines.tareaEnProceso({ done: true, enProceso: true }))).toBe(false);
  await expect(principal(cmPage).filter({ hasText: 'Mixta' })).toHaveCount(0);   // está en «hechas», no en la lista de pendientes
  await lista(cmPage).locator('.tl-sel button[data-f="m"]').click();
  await lista(cmPage).locator('.tl-q[data-q="ui"] .tl-dfold').click();
  const hecha = lista(cmPage).locator('.tl-q[data-q="ui"] .tl-done-rows .mrd-item').filter({ hasText: 'Mixta' });
  await expect(hecha).not.toHaveClass(/proceso/);
  await hecha.locator('.mrd-check').click();
  const t = await tarea(cmPage, 'Mixta');
  expect(t.done).toBe(false); expect(t).not.toHaveProperty('enProceso');
  expect(consoleErrors).toEqual([]);
});

test('7) _merge3 real: un equipo marca «en proceso» y el otro edita el texto; un equipo marca hecha y el otro «en proceso» (hecha gana)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'Tarea A' }, { text: 'Tarea B' }]);
  const r = await cmPage.evaluate(() => {
    const base = JSON.parse(JSON.stringify(S.goals[getActiveDate()]));
    const clon = () => JSON.parse(JSON.stringify(base));
    // caso 1
    const l1 = clon(); l1.find((g) => g.text === 'Tarea A').enProceso = true;
    const n1 = clon(); n1.find((g) => g.text === 'Tarea A').text = 'Tarea A editada';
    const m1 = _merge3({ goals: { x: base } }, { goals: { x: l1 } }, { goals: { x: n1 } }).goals.x;
    // caso 2 (los dos órdenes)
    const lA = clon(); const gA = lA.find((g) => g.text === 'Tarea B'); gA.done = true; delete gA.enProceso;
    const nA = clon(); nA.find((g) => g.text === 'Tarea B').enProceso = true;
    const m2 = _merge3({ goals: { x: base } }, { goals: { x: lA } }, { goals: { x: nA } }).goals.x;
    const m3 = _merge3({ goals: { x: base } }, { goals: { x: nA } }, { goals: { x: lA } }).goals.x;
    const vista = (m) => m.map((g) => ({ text: g.text, done: g.done, ep: !!g.enProceso, cuenta: CMDeadlines.tareaCuenta(g), proceso: CMDeadlines.tareaEnProceso(g) }));
    return { m1: vista(m1), m2: vista(m2), m3: vista(m3) };
  });
  expect(r.m1).toEqual([{ text: 'Tarea A editada', done: false, ep: true, cuenta: false, proceso: true }, { text: 'Tarea B', done: false, ep: false, cuenta: true, proceso: false }]);   // las dos ediciones conviven
  for (const m of [r.m2, r.m3]) {
    const b = m.find((g) => g.text === 'Tarea B');
    expect(b.done).toBe(true); expect(b.proceso).toBe(false); expect(b.cuenta).toBe(true);   // hecha gana: «en proceso» se ignora en la vista y el cálculo
  }
  expect(consoleErrors).toEqual([]);
});

test('8) al pasar de día sigue en Pendientes y en la lista, conserva «en proceso» y no cuenta; el aviso de vencimiento sigue igual', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, [{ text: 'De hoy' }, { text: 'Con aviso', time: '10:30', enProceso: true }, { text: 'Sin aviso', enProceso: true }]);
  // los avisos de vencimiento no miran «en proceso» (no está hecha)
  const av = await cmPage.evaluate(() => CMDeadlines.collect(S, { now: Date.now() }).filter((i) => i.kind === 'meta').map((i) => i.title));
  expect(av).toContain('Con aviso');
  await hora(cmPage, 25, 9, 0);
  await cmPage.evaluate(() => renderGoals());
  const pend = await cmPage.evaluate(() => Array.from(document.querySelectorAll('#pendientesCard .pend-item')).map((e) => ({ t: e.querySelector('.pend-text').textContent, ep: !!e.querySelector('.ep-tag') })));
  expect(pend.find((p) => p.t === 'Sin aviso').ep).toBe(true);
  expect(pend.find((p) => p.t === 'De hoy').ep).toBe(false);
  await lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes').click();   // «quedaron de antes»
  const arr = lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes-rows .mrd-item').filter({ hasText: 'Sin aviso' });
  await expect(arr).toHaveClass(/proceso/);
  await expect(arr).toHaveClass(/mrd-arrastrada/);
  // arrastradas: no cuentan en el progreso de hoy (ni en proceso ni no)
  expect(await cmPage.evaluate(() => document.getElementById('goalsTotalNum').textContent)).toBe('/ 0');
  // «Empujar a mañana» las lleva conservando «en proceso»
  const mov = await cmPage.evaluate((d) => { const n = _planMoverMetas(d, getTomorrow()).map((g) => ({ t: g.text, ep: !!g.enProceso })); return n; }, HOY);
  expect(mov.find((p) => p.t === 'Sin aviso').ep).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('9) Plan Mañana: la que ya viene en proceso se muestra (sin ⋯ para marcarla); Vida y la agenda del día la muestran', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'Con horario', time: '12:00', enProceso: true }, { text: 'Otra', time: '13:00' }], { manana: [{ text: 'Mañana ep', enProceso: true }, { text: 'Mañana normal' }] });
  const m = await cmPage.evaluate(() => ({
    ep: !!document.querySelector('#tomorrowList .goal-item.proceso'),
    tag: Array.from(document.querySelectorAll('#tomorrowList .goal-item.proceso .ep-tag')).map((e) => e.textContent),
    mas: document.querySelectorAll('#tomorrowList .goal-more').length,
    bloques: plannerDayAgenda(getActiveDate()).filter((t) => t._goal).map((t) => [t.text, !!t.enProceso]),
    barra: (() => { const d = document.createElement('div'); d.innerHTML = plannerDaybarHTML(getActiveDate(), true); return d.textContent.replace(/\s+/g, ' '); })(),
  }));
  expect(m.ep).toBe(true); expect(m.tag).toEqual(['en proceso']); expect(m.mas).toBe(0);
  expect(m.bloques).toEqual([['Con horario', true], ['Otra', false]]);
  expect(m.barra).toContain('0/1');            // la agenda del día no cuenta la que está en proceso
  expect(m.barra).toContain('1 en proceso');
  expect(consoleErrors).toEqual([]);
});

test('10) consumidores del Centro: JARVIS, Modo juego, cierre del día y revisión semanal ignoran las en proceso', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'C hecha', done: true }, { text: 'C pendiente' }, { text: 'C proceso', enProceso: true, debo: true }]);
  const r = await cmPage.evaluate((hoy) => {
    const o = {};
    o.snap = JARVIS_BRAIN.snapshot().match(/METAS DE HOY \((\d+)\/(\d+)\)/).slice(1).map(Number);
    o.report = JARVIS_BRAIN.execute('report_goals_today', {}).segments.map((s) => s.t).join('');
    o.cierre = JARVIS_BRAIN.execute('close_day', {}).msg;
    o.query = JARVIS_BRAIN.query({ area: 'goals', from: hoy, to: hoy }).days[0];
    o.intel = JARVIS_INTEL.insights('vida').map((x) => x.html).filter((h) => /Metas de hoy/.test(h)).join('|');
    if (!GM) GM = gmDefault(); gmBuildDailyMissions(hoy); o.gm = GM.misiones_generales.filter((x) => x.esGoal).map((x) => [x.texto, x.completada]);
    renderJarvisCore(); o.core = document.querySelector('#tab-jarvis .jstat[data-k="metas"] [data-v]').textContent;   // tarjeta de JARVIS
    o.foco = _foNumeros(hoy).metas;
    o.paso3 = _foPaso3({ ds: hoy, debo: [], flash: -1 });
    o.rsPend = CMRevisionSemanal.metasPendientes().map((x) => x.text);
    return o;
  }, HOY);
  expect(r.snap).toEqual([1, 2]);
  expect(r.report).toMatch(/\b1\b\D+\b2\b/);
  expect(r.cierre).toContain('Goals today: 1/2 done');
  expect(r.query.total).toBe(2); expect(r.query.done).toBe(1);
  expect(r.intel).toContain('<b>1/2</b>');
  expect(r.gm).toEqual([['C hecha', true], ['C pendiente', false]]);   // la en proceso no es una misión pendiente
  expect(r.core).toBe('1/2');
  expect(r.foco).toEqual({ n: 1, t: 2 });
  expect(r.paso3).toContain('C pendiente'); expect(r.paso3).not.toContain('C proceso');   // «Quedó sin hacer hoy»
  expect(r.rsPend).not.toContain('C proceso');
  expect(consoleErrors).toEqual([]);
});

test('11) JARVIS al completar una meta le quita «en proceso» (y deshacer lo devuelve)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'Para completar', enProceso: true }, { text: 'Otra' }]);
  await cmPage.evaluate(() => JARVIS_BRAIN.execute('complete_daily_goal', { search: 'Para completar' }));
  let t = await tarea(cmPage, 'Para completar');
  expect(t.done).toBe(true); expect(t).not.toHaveProperty('enProceso');
  await cmPage.evaluate(() => JARVIS_BRAIN.execute('undo_last', {}));
  t = await tarea(cmPage, 'Para completar');
  expect(t.done).toBe(false); expect(t.enProceso).toBe(true);
  expect(consoleErrors).toEqual([]);
});

// Núcleo de la revisión semanal (corre también en Node, sin globals).
test('12) revisión semanal (Node): metas de la semana, DEBO y arrastradas ignoran las en proceso', async () => {
  const c = require('../revision-semanal-calc.js');
  const dia = '2026-11-24', rango = { desde: dia, hasta: dia };
  const goals = { [dia]: [{ text: 'a', done: true, debo: true }, { text: 'b', done: false, debo: true }, { text: 'c', done: false, debo: true, enProceso: true }, { text: 'd', enProceso: true }, { text: 'e', done: true, enProceso: true }] };
  const m = c.rsMetas(goals, rango);
  expect([m.hechas, m.total]).toEqual([2, 3]);                                   // a, b, e (hecha gana); c y d fuera
  expect([m.debo.hechas, m.debo.total]).toEqual([1, 2]);
  const d = c.rsDeboSemana(goals, rango);
  expect([d.hechas, d.total]).toEqual([1, 2]); expect(d.fallidas.map((x) => x.text)).toEqual(['b']);
  const arr = c.rsArrastradas({ '2026-11-22': [{ text: 'rep', done: false }], '2026-11-23': [{ text: 'rep', done: false }], [dia]: [{ text: 'rep', done: false, enProceso: true }] }, { desde: '2026-11-22', hasta: dia }, 3);
  expect(arr).toEqual([]);                                                       // un día en proceso no cuenta como «sin hacer»
  expect(c.rsDesenlace({ '2026-11-25': [{ text: 'b', enProceso: true }] }, dia, 'b', '2026-11-25')).toBeNull();
  // sin el campo: igual que siempre
  const igual = c.rsMetas({ [dia]: [{ text: 'a', done: true }, { text: 'b', done: false }] }, rango);
  expect([igual.hechas, igual.total]).toEqual([1, 2]);
});

// ── T2-fix (hallazgos del verificador, 20/12) ────────────────────────────────────────────────────────────────
// Planificación (#goalList) a ≤600 px: reloj vacío, repetir y borrar viven DENTRO del menú «⋯» (Horario…, Repetir…, Eliminar) y se esconden de la fila,
// para que el texto tenga el ancho de la fila. En escritorio y en la tarjeta de Vida nada cambia.
async function armarPlanif(page, ancho, goals, hh = 11, mm = 10) {
  await page.setViewportSize({ width: ancho, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await hora(page, 24, hh, mm);
  await page.evaluate((gs) => {
    S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'pl' + i, done: false, q: 'ui', priority: 'high', ...g }));
    saveState(); renderGoals(); plannerOverlayOpen();
  }, goals);
  await expect(page.locator('#ov-planner')).toHaveClass(/show/);
  await expect(page.locator('#metas-hoy-card')).toBeVisible();
  await abrirCuadro(page, 'ui');
}
const planif = (page) => page.locator('#goalList');
const filaP = (page, t) => planif(page).locator('.tl-q[data-q="ui"] .tl-q-list .mrd-item').filter({ hasText: t });
const LARGO = 'Preparar el informe trimestral para el contador con todos los comprobantes del mes y la revision final'.slice(0, 100);

test('13) T2-fix 1: Planificación a 390 px — con hora y 100 caracteres el texto mide ≥180 px y se lee en renglones normales', async ({ cmPage, consoleErrors }) => {
  expect(LARGO.length).toBe(100);
  await armarPlanif(cmPage, 390, [{ text: LARGO, time: '10:30', enProceso: true }, { text: 'Corta', enProceso: true }, { text: 'Otra' }]);
  const f = filaP(cmPage, 'Preparar');
  const t = await f.locator('.mrd-text').boundingBox();
  expect(t.width).toBeGreaterThanOrEqual(180);
  // renglones normales: ningún renglón de 2-3 letras (alto total ≤ 6 renglones de ~16 px para 100 caracteres)
  const lh = await f.locator('.mrd-text').evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3);
  expect(t.height / lh).toBeLessThanOrEqual(6);
  // en la fila quedan: categoría, chip de hora, texto, ⋯ y la casilla a la derecha; lo demás se esconde
  await expect(f.locator('.goal-q-wrap')).toBeVisible();
  await expect(f.locator('button.goal-hora.mrd-time')).toBeVisible();
  await expect(f.locator('.goal-more')).toBeVisible();
  await expect(f.locator('.goal-rep')).toBeHidden();
  await expect(f.locator('.goal-del')).toBeHidden();
  await expect(filaP(cmPage, 'Otra').locator('.goal-hora-vacio')).toBeHidden();
  const cajas = await f.evaluate((row) => { const r = (s) => row.querySelector(s).getBoundingClientRect(); return { mas: r('.goal-more').right, chk: r('.mrd-check').left, fila: row.getBoundingClientRect().right, chkR: r('.mrd-check').right }; });
  expect(cajas.chk).toBeGreaterThanOrEqual(cajas.mas);   // casilla a la derecha, después del ⋯
  expect(cajas.chkR).toBeLessThanOrEqual(cajas.fila + 0.5);
  expect(await cmPage.evaluate(() => document.getElementById('goalList').scrollWidth - document.getElementById('goalList').clientWidth)).toBeLessThanOrEqual(0);
  await shot(cmPage, 'planif-largo');
  expect(consoleErrors).toEqual([]);
});

test('14) T2-fix 1: a 390 px el ⋯ de Planificación lleva Horario…, Repetir… y Eliminar (las mismas funciones de siempre); una hecha también', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armarPlanif(cmPage, 390, [{ text: 'Con hora', time: '10:30' }, { text: 'Sin hora' }, { text: 'Ya hecha', done: true }, { text: 'Para borrar' }]);
  const abrir = async (t) => { await filaP(cmPage, t).locator('.goal-more').click(); await expect(menu(cmPage)).toHaveCount(1); };
  // el menú completo de una tarea por hacer
  await abrir('Con hora');
  await expect(menu(cmPage).getByRole('menuitem')).toHaveText(['En proceso', 'Reprogramar…', 'Horario…', 'Repetir…', 'Eliminar']);
  await menu(cmPage).getByRole('menuitem', { name: 'Horario…' }).click();
  await expect(cmPage.locator('#modal-goal-hora')).toHaveClass(/open/);
  await expect(cmPage.locator('#ghText')).toHaveText('Con hora');
  await cmPage.click('#modal-goal-hora button:has-text("Cancelar")');
  await expect(cmPage.locator('#modal-goal-hora')).not.toHaveClass(/open/);
  // la tarea sin horario también llega al editor (antes: el reloj vacío)
  await abrir('Sin hora');
  await menu(cmPage).getByRole('menuitem', { name: 'Horario…' }).click();
  await expect(cmPage.locator('#ghText')).toHaveText('Sin hora');
  await cmPage.locator('#ghMode button[data-v="hora"]').click();
  await cmPage.fill('#ghTime', '08:30');
  await cmPage.click('#modal-goal-hora button:has-text("Guardar")');
  await expect(filaP(cmPage, 'Sin hora').locator('button.goal-hora.mrd-time')).toHaveText('8:30 AM');
  // repetir
  await abrir('Sin hora');
  await menu(cmPage).getByRole('menuitem', { name: 'Repetir…' }).click();
  await expect(cmPage.locator('#modal-goal-repeat')).toHaveClass(/open/);
  await expect(cmPage.locator('#goalRepText')).toHaveText('Sin hora');
  await cmPage.click('#modal-goal-repeat button:has-text("Cancelar")');
  await expect(cmPage.locator('#modal-goal-repeat')).not.toHaveClass(/open/);
  // eliminar
  await abrir('Para borrar');
  await menu(cmPage).getByRole('menuitem', { name: 'Eliminar' }).click();
  await expect(menu(cmPage)).toHaveCount(0);
  await expect(filaP(cmPage, 'Para borrar')).toHaveCount(0);
  expect(await cmPage.evaluate((d) => S.goals[d].map((g) => g.text), HOY)).toEqual(['Con hora', 'Sin hora', 'Ya hecha']);
  // una hecha no se marca en proceso, pero conserva horario / repetir / eliminar desde el ⋯
  await planif(cmPage).locator('.tl-sel button[data-f="m"]').click();
  await planif(cmPage).locator('.tl-q[data-q="ui"] .tl-dfold').click();
  const hecha = planif(cmPage).locator('.tl-q[data-q="ui"] .tl-done-rows .mrd-item').filter({ hasText: 'Ya hecha' });
  await expect(hecha.locator('.goal-rep')).toBeHidden();
  await hecha.locator('.goal-more-cel').click();
  await expect(menu(cmPage).getByRole('menuitem')).toHaveText(['Horario…', 'Repetir…', 'Eliminar']);
  await menu(cmPage).getByRole('menuitem', { name: 'Eliminar' }).click();
  expect(await cmPage.evaluate((d) => S.goals[d].map((g) => g.text), HOY)).toEqual(['Con hora', 'Sin hora']);
  expect(consoleErrors).toEqual([]);
});

test('15) T2-fix 1: en escritorio (Planificación) y en la tarjeta de Vida a 390 px nada cambia: botones en la fila y el menú solo trae «En proceso»', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  const dos = [{ text: 'Con hora', time: '10:30' }, { text: 'Sin hora' }];
  await armarPlanif(cmPage, 1280, dos);
  const f = filaP(cmPage, 'Sin hora');
  await expect(f.locator('.goal-hora-vacio')).toBeVisible();
  await expect(f.locator('.goal-rep')).toBeVisible();
  await expect(f.locator('.goal-del')).toBeVisible();
  await f.locator('.goal-more').click();
  await expect(menu(cmPage).getByRole('menuitem')).toHaveText(['En proceso', 'Reprogramar…']);
  await cmPage.keyboard.press('Escape');
  // tarjeta de la sección Vida a 390: sigue con reloj y repetir en la fila (no hay borrar ahí) y el menú no cambia
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await cmPage.evaluate(() => CMOverlay.close('ov-planner'));
  await expect(cmPage.locator('#ov-planner')).not.toHaveClass(/show/);
  await armar(cmPage, dos);
  const c = fila(cmPage, 'Sin hora');
  await expect(c.locator('.goal-hora-vacio')).toBeVisible();
  await expect(c.locator('.goal-rep')).toBeVisible();
  await c.locator('.goal-more').click();
  await expect(menu(cmPage).getByRole('menuitem')).toHaveText(['En proceso', 'Reprogramar…']);
  await cmPage.keyboard.press('Escape');
  expect(consoleErrors).toEqual([]);
});

test('15b) tarjeta de Vida a 390 px: con hora y 100 caracteres el texto va debajo del chip, a lo ancho (sin perder reloj ni repetir)', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await armar(cmPage, [{ text: LARGO, time: '10:30', enProceso: true }, { text: 'Otra' }]);
  const f = fila(cmPage, 'Preparar');
  const t = await f.locator('.mrd-text').boundingBox();
  expect(t.width).toBeGreaterThanOrEqual(170);
  await expect(f.locator('.goal-rep')).toBeVisible();
  await expect(f.locator('.goal-more')).toBeVisible();
  const cajas = await f.evaluate((row) => { const r = (s) => row.querySelector(s).getBoundingClientRect(); return { mas: r('.goal-more').right, chk: r('.mrd-check').left, chkR: r('.mrd-check').right, fila: row.getBoundingClientRect().right }; });
  expect(cajas.chk).toBeGreaterThanOrEqual(cajas.mas);
  expect(cajas.chkR).toBeLessThanOrEqual(cajas.fila + 0.5);
  await expect(fila(cmPage, 'Otra').locator('.goal-hora-vacio')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('16) T2-fix 2: «Hoy DEBO» no cuenta las en proceso («1 de 2», no «1 de 3») y la muestra como en proceso', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'D hecha', done: true, debo: true }, { text: 'D proceso', enProceso: true, debo: true }, { text: 'D pendiente', debo: true }]);
  const r = await cmPage.evaluate(() => {
    renderDeboHoy();
    const sec = document.querySelector('#debo-hoy section[aria-label="Hoy DEBO"]');
    const fila = (t) => Array.from(sec.querySelectorAll('.dh-row')).find((x) => x.querySelector('.dh-t').textContent.indexOf(t) === 0);
    return { cab: sec.querySelector('.dh-ch small').textContent, leds: sec.querySelectorAll('.dh-leds i.on').length, ep: fila('D proceso').classList.contains('ep'), tag: (fila('D proceso').querySelector('.dh-ep') || {}).textContent, otras: sec.querySelectorAll('.dh-row .dh-ep').length };
  });
  expect(r.cab).toBe('1 de 2'); expect(r.leds).toBe(1); expect(r.ep).toBe(true); expect(r.tag).toBe('en proceso'); expect(r.otras).toBe(1);
  // solo en proceso: no dice «0 de 0»
  const s = await cmPage.evaluate((d) => { S.goals[d] = [{ id: 'x1', text: 'Sola', debo: true, enProceso: true, done: false, q: 'ui', priority: 'high' }]; renderDeboHoy(); return document.querySelector('#debo-hoy section[aria-label="Hoy DEBO"] .dh-ch small').textContent; }, HOY);
  expect(s).toBe('1 en proceso');
  expect(consoleErrors).toEqual([]);
});

test('17) T2-fix 3: JARVIS «cerrar el día» distingue las pendientes de las en proceso (se mueven todas las no hechas)', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'K hecha', done: true }, { text: 'K pendiente' }, { text: 'K proceso', enProceso: true }]);
  const a = await cmPage.evaluate(() => JARVIS_BRAIN.execute('close_day', {}));
  expect(a.confirm_required).toBe(true);
  expect(a.msg).toContain('Goals today: 1/2 done');
  expect(a.msg).toContain('move the 1 pending goals to tomorrow (and 1 in progress)');
  // solo en proceso: ni «0/0 … move the 1 pending»; pregunta por las que están en proceso
  await cmPage.evaluate((d) => { S.goals[d] = [{ id: 'k1', text: 'Solo proceso', enProceso: true, done: false, q: 'ui', priority: 'high' }]; saveState(); }, HOY);
  const b = await cmPage.evaluate(() => JARVIS_BRAIN.execute('close_day', {}));
  expect(b.confirm_required).toBe(true);
  expect(b.msg).not.toContain('pending goals');
  expect(b.msg).toContain('move the 1 goal in progress to tomorrow');
  // confirmando se mueven todas las no hechas, conservando «en proceso»
  const c = await cmPage.evaluate(() => JARVIS_BRAIN.execute('close_day', { confirm: true }));
  expect(c.ok).toBe(true);
  expect(c.msg).toContain('Moved the 1 goal in progress');
  expect(await cmPage.evaluate(() => S.goals[getTomorrow()].map((g) => [g.text, !!g.enProceso]))).toEqual([['Solo proceso', true]]);
  expect(consoleErrors).toEqual([]);
});
