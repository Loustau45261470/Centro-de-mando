// Revisión semanal (informe de gestión), T3b: compromisos (04), aprendizajes (06), mantener/cambiar/probar (07), cierre (08), promesas en Inicio y pestañas B y C del celular.
// Puro (Node) + navegador. Semana 49 (lun 30/11 al dom 6/12 de 2026), domingo 6/12 21:15; la semana que entra es la 50 (lunes 7/12).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const path = require('path');
const C = require('../revision-semanal-calc.js');

const CAPS = process.env.RSB_CAPS || '';
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && (document.querySelector('#ov-revision-semana .cm-ov-body') || document.body).scrollWidth <= ((document.querySelector('#ov-revision-semana .cm-ov-body') || document.body).clientWidth + 1));

// ── datos inventados ──
const DOM = new Date(2026, 11, 6, 21, 15), LUN = new Date(2026, 11, 7, 10, 0), DOM2 = new Date(2026, 11, 13, 21, 0);
const meta = (id, text, extra) => Object.assign({ id, text, done: false }, extra);
const GOALS = {
  '2026-11-30': [meta('g1', 'Estudiar capítulo 4', { done: true, debo: true, time: '09:30' }), meta('g2', 'Llamar al contador')],
  '2026-12-01': [meta('g3', 'Pagar la luz', { debo: true }), meta('g2b', 'Llamar al contador')],
  '2026-12-02': [meta('g4', 'Llamar al contador')],
  '2026-12-03': [meta('g5', 'Pagar la luz', { done: true, debo: true })],
};
const FOCO = {
  '2026-11-30': { atencion: 4, energia: 4, nota: '', repetir: ['Estudiar con el celular en otra pieza'], noRepetir: ['Videos en el celular después de entrenar'] },
  '2026-12-02': { atencion: 3, energia: 3, nota: '', repetir: ['Estudiar con el celular en otra pieza'], noRepetir: ['Videos en el celular después de entrenar'] },
  '2026-12-04': { atencion: 2, energia: 3, nota: '', repetir: [], noRepetir: ['Videos en el celular después de entrenar'] },
};
const APR = [{ id: 'a1', fecha: '2026-12-01', registroId: 'reg_principal', respuestaId: 'x', sobre: 'actividad', etiquetas: ['celular'], queHago: 'Dejar el celular cargando en el living' }];
const PROM_PREV = [{ id: 'p1', text: 'Estudiar 2 h por día', why: 'Estudio 13 h la semana pasada', done: false }, { id: 'p2', text: 'Entrenar 4 veces', done: false }];

async function sembrar(page, reloj) {
  await page.clock.setFixedTime(reloj || DOM);
  await page.evaluate((d) => {
    S.habitTrackers = { vida: [], salud: [], conocimiento: [], finanzas: [], ia: [] }; S.goals = d.goals; S.transactions = []; S.sleepLog = {}; S.workoutLog = {}; S.comidas = { alimentos: [], registro: {} };
    S.pomodoroHistory = [{ id: 'p1', date: '2026-10-05', minutes: 600, full: true }, { id: 'p2', date: '2026-12-01', minutes: 300, full: true }];
    S.foco = { dias: d.foco, chequeos: [], pantalla: {}, config: { horas: ['11:00'] } };
    S.aprendizajes = d.apr;
    S.revisionSemanal = { '2026-W49': { hechaEl: '2026-11-29', promesas: d.prom, nota: '', movidas: [], archivadas: [] } };
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', objectives: [
      { id: 'o1', text: 'Estudiar 150 h', category: 'Conocimiento', done: false, link: { type: 'estudio', metric: 'horas', target: 150 } },
      { id: 'o2', text: 'Aprobar Obligaciones', category: 'Conocimiento', done: false }] }] };
    saveState();
  }, { goals: GOALS, foco: FOCO, apr: APR, prom: PROM_PREV });
}
const recargar = async (page, reloj) => { await page.reload(); await waitForBoot(page); if (await page.locator('#login-user').isVisible({ timeout: 5000 }).catch(() => false)) await completeLoginOverlay(page); await page.clock.setFixedTime(reloj || DOM); };
const abrir = async (page) => { await page.evaluate(() => abrirRevisionSemanalVista()); await expect(page.locator('#ov-revision-semana.show')).toBeVisible(); };
const ent = (page, k) => page.evaluate((c) => JSON.parse(JSON.stringify(S.revisionSemanal[c] || null)), k || '2026-W50');
const cerrarOv = (page) => page.evaluate(() => CMOverlay.close('ov-revision-semana'));
const foto = async (loc, nombre) => { if (CAPS) await loc.screenshot({ path: path.join(CAPS, nombre) }); };

// ════════ Puro (Node) ════════
test.describe('revision-semanal-calc.js T3b (puro, Node)', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });
  const sem = C.rsSemana('2026-12-06');

  test('DEBO de la semana: con y sin hora, qué pasó después y lo que se arrastra', () => {
    const d = C.rsDeboSemana(GOALS, sem.cerrado);
    expect([d.hechas, d.total, Math.round(d.pct)]).toEqual([2, 3, 67]);
    expect([d.conHora.hechas, d.conHora.total, d.sinHora.hechas, d.sinHora.total]).toEqual([1, 1, 1, 2]);
    expect(d.fallidas.map((f) => f.text)).toEqual(['Pagar la luz']);
    expect(C.rsDesenlace(GOALS, '2026-12-01', 'pagar la luz', '2026-12-06')).toEqual({ estado: 'hecha', fecha: '2026-12-03' });
    expect(C.rsDesenlace(GOALS, '2026-11-30', 'Llamar al contador', '2026-12-06').estado).toBe('pendiente');
    expect(C.rsDesenlace(GOALS, '2026-12-03', 'Pagar la luz', '2026-12-06')).toBeNull();
    const ar = C.rsArrastradas(GOALS, sem.cerrado, 3);
    expect(ar.map((x) => [x.texto, x.dias.length])).toEqual([['Llamar al contador', 3]]);
    expect(C.rsDeboSemana({}, sem.cerrado).total).toBe(0);
    expect(C.rsArrastradas(null, sem.cerrado, 3)).toEqual([]);
  });

  test('aprendizajes: días distintos, tema por palabras clave, lo que se repitió y los sugeridos', () => {
    const A = C.rsAprendizajes({ foco: { dias: FOCO }, aprendizajes: APR }, { desde: sem.desde, hasta: sem.hasta });
    expect([A.rep, A.nor, A.apr]).toEqual([2, 3, 1]);
    expect(A.hot).toHaveLength(1);
    expect([A.hot[0].t, A.hot[0].n, A.hot[0].on]).toEqual(['Videos en el celular después de entrenar', 3, [0, 2, 4]]);
    expect(A.temas[0].tema).toBe('Celular y pantallas');
    expect(C.rsTema('Seguir con la compu después de medianoche')).toBe('Sueño');
    expect(C.rsTema('algo suelto', ['gastos'])).toBe('Plata');
    expect(C.rsTema('algo suelto', ['yoga'])).toBe('Yoga');   // etiqueta sin regla: es el tema
    expect(C.rsTema('algo suelto')).toBe('Otros');
    const sg = C.rsSugeridos(A, ['videos en el celular después de entrenar'], { dia: (f) => f });
    expect(sg.man.map((x) => x.text)).toEqual(['Estudiar con el celular en otra pieza']);
    expect(sg.cam).toHaveLength(1);
    expect(sg.cam[0].text).toBe('Dejar el celular cargando en el living');           // el aprendizaje del mismo tema entra de reemplazo
    expect(sg.cam[0].from).toBe('Videos en el celular después de entrenar');
    expect(sg.cam[0].why).toContain('Ya estaba en Cambiar la semana pasada y no alcanzó');
    expect(sg.pro).toEqual([]);                                                          // el único aprendizaje ya se usó como reemplazo
    // los ids son estables: mismo texto, mismo id (re-generar no duplica)
    expect(C.rsSugeridos(A, [], {}).man[0].id).toBe(sg.man[0].id);
    const vacio = C.rsAprendizajes({}, { desde: sem.desde, hasta: sem.hasta });
    expect(vacio.items).toEqual([]); expect(C.rsSugeridos(vacio, [], {})).toEqual({ man: [], cam: [], pro: [] });
  });

  test('ritmo del trimestre y pregunta de la semana', () => {
    expect(C.rsRitmo('2026-10-01', '2026-12-31', '2026-12-06')).toEqual({ pct: 72.8, dia: 67, total: 92 });
    expect(C.rsRitmo('2026-10-01', '2026-12-31', '2027-02-01').pct).toBe(100);
    expect(C.RS_PREGUNTAS).toContain(C.RS_PREGUNTAS[C.rsPreguntaIdx('2026-W50')]);
    expect(C.rsPreguntaIdx('2026-W50')).not.toBe(C.rsPreguntaIdx('2026-W51'));
  });
});

// ════════ Escritorio ════════
const ir = (desk, n) => desk.locator('.rsm-toc [data-rsm-go="' + n + '"]').click();   // en la compu se ve una parte por vez
test.describe('Revisión semanal T3b: escritorio', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'usa el viewport de escritorio'); });

  test('04 a 08 muestran lo sembrado: DEBO, promesas de la semana pasada, objetivos, lo que se repitió y los sugeridos', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage); await abrir(cmPage);
    const ov = cmPage.locator('#ov-revision-semana'), desk = ov.locator('.rsm-desk');
    await expect(desk.locator('.rsm-toc button')).toHaveCount(8);
    const s4 = desk.locator('#rsm-s4');
    await expect(s4.locator('.rsm-bign')).toContainText('2 de 3 cumplidas · 67%');
    await expect(s4.locator('.rsm-facts')).toContainText('1 de 1');
    await expect(s4.locator('.rsm-ms', { hasText: 'Pagar la luz' })).toContainText('la hiciste el jueves');
    await expect(s4.locator('.rsm-mem')).toContainText('Llamar al contador');
    await expect(s4.locator('.rsm-mem')).toContainText('3 días');
    await expect(s4.locator('.rsm-tg')).toHaveCount(2);
    await expect(s4.locator('.rsm-tg').first()).toHaveClass(/sin/);                    // todavía sin marcar
    await expect(s4.locator('.rsm-pr').first()).toContainText('Cuando la prometiste: Estudio 13 h la semana pasada');
    await expect(s4.locator('.rsm-mh')).toHaveCount(4);                                // metas sin hacer
    const fila = s4.locator('.rsm-ob', { hasText: 'Estudiar 150 h' });
    await expect(fila).toContainText('de 150 h');
    await expect(fila.locator('.rsm-tag')).toHaveText('Atrasado');                     // 15 h de 150 con 73% del trimestre
    await expect(s4.locator('.rsm-ob', { hasText: 'Aprobar Obligaciones' }).locator('.rsm-tag')).toHaveText('Se marca a mano');
    await expect(desk.locator('#rsm-s6 .rsm-cnt .g')).toContainText('2');
    await expect(desk.locator('#rsm-s6 .rsm-wrow')).toContainText('3 veces');
    await expect(desk.locator('#rsm-s6 .rsm-temas .rsm-card').first()).toContainText('Celular y pantallas');
    const s7 = desk.locator('#rsm-s7');
    await expect(s7.locator('.rsm-mcp .rsm-card.g .rsm-ed')).toHaveValue('Estudiar con el celular en otra pieza');
    await expect(s7.locator('.rsm-mcp .rsm-card.r .rsm-ed')).toHaveValue('Dejar el celular cargando en el living');
    await expect(s7.locator('.rsm-mcp .rsm-card.r .from s')).toContainText('Videos en el celular');
    await expect(s7.locator('.rsm-pl.pe')).toHaveCount(3);                             // ninguna promesa elegida todavía
    await expect(desk.locator('#rsm-s8 .rsm-pq [data-pq]')).not.toBeEmpty();
    await expect(desk.locator('#rsm-s8 [data-sum="prom"]')).toHaveText('0 de 3');
    expect(await sinScrollH(cmPage)).toBe(true);
    if (CAPS) { for (const n of [4, 6, 7, 8]) { await ir(desk, n); await foto(desk.locator('#rsm-s' + n), 'semana-b-s0' + n + '-1280.png'); } }
    expect(consoleErrors).toEqual([]);
  });

  test('cerrar la semana guarda todo, sobrevive a una recarga y editar no duplica', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage); await abrir(cmPage);
    const desk = cmPage.locator('#ov-revision-semana .rsm-desk');
    // marcar la primera promesa de la semana pasada
    await ir(desk, 4);
    await desk.locator('#rsm-s4 .rsm-tg').first().click();
    await expect(desk.locator('#rsm-s4 .rsm-tg').first()).toHaveClass(/ok/);
    await expect(desk.locator('#rsm-s4 .rsm-ch', { hasText: 'Promesas de la semana pasada' })).toContainText('1 de 2 cumplidas');
    // dos promesas elegidas de las listas + una propia en Probar
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.g .rsm-gb[data-a="prom"]').first().click();
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.r .rsm-gb[data-a="prom"]').first().click();
    await ir(desk, 7);
    await desk.locator('form.rsm-add[data-k="pro"] input').fill('Simulacro del final el lunes');
    await ir(desk, 7);
    await desk.locator('form.rsm-add[data-k="pro"] input').press('Enter');
    await expect(desk.locator('#rsm-s7 .rsm-card.v .rsm-ed')).toHaveValue('Simulacro del final el lunes');
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.v .rsm-gb[data-a="prom"]').first().click();
    await expect(desk.locator('#rsm-s7 .rsm-pl:not(.pe)')).toHaveCount(3);
    await expect(desk.locator('#rsm-s7 .rsm-card.v .rsm-gb[data-a="prom"]')).toHaveCount(0);   // una vez promesa, el botón cambia
    // editar un ítem se refleja en la promesa
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.r .rsm-ed').fill('Celular cargando en el living al llegar del gym');
    await expect(desk.locator('#rsm-s7 .rsm-pl .t', { hasText: 'al llegar del gym' })).toHaveCount(1);
    // «Meta del lunes» sin hacerla promesa
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.g .rsm-gb[data-a="lun"]').first().click();
    await expect(desk.locator('#rsm-s7 .rsm-card.g .rsm-gb', { hasText: 'En el lunes' })).toBeDisabled();
    await ir(desk, 8);
    await desk.locator('#rsm-s8 .rsm-lmi').fill('Rendir bien el final');
    await ir(desk, 8);
    await desk.locator('#rsm-s8 .rsm-nota').fill('Lo que más me costó fue arrancar');
    await expect(desk.locator('#rsm-s8 [data-sum="prom"]')).toHaveText('3 de 3');
    await expect(desk.locator('#rsm-s8 [data-sum="lun"]')).toHaveText('1');
    await ir(desk, 8);
    await desk.locator('#rsm-s8 [data-a="cerrar"]').click();
    await expect(desk.locator('#rsm-s8 .rsm-done.show')).toContainText('Semana cerrada · 21:15');
    await ir(desk, 8);
    await foto(desk.locator('#rsm-s8'), 'semana-b-s08-cerrada-1280.png');
    const e1 = await ent(cmPage);
    expect(e1.hechaEl).toBe('2026-12-06');
    expect(e1.promesas.map((p) => p.text)).toEqual(['Estudiar con el celular en otra pieza', 'Celular cargando en el living al llegar del gym', 'Simulacro del final el lunes']);
    expect([e1.mantener.length, e1.cambiar.length, e1.probar.length]).toEqual([1, 1, 1]);
    expect([e1.lmi, e1.nota]).toEqual(['Rendir bien el final', 'Lo que más me costó fue arrancar']);
    expect(await cmPage.evaluate(() => S.goals['2026-12-07'].map((g) => g.text))).toEqual(['Estudiar con el celular en otra pieza']);   // la meta del lunes, sin debo
    expect(await cmPage.evaluate(() => S.goals['2026-12-07'][0].debo)).toBeFalsy();
    expect((await ent(cmPage, '2026-W49')).promesas.map((p) => [p.done, !!p.resuelta])).toEqual([[true, true], [false, false]]);
    // una recarga real
    await recargar(cmPage); await abrir(cmPage);
    const d2 = cmPage.locator('#ov-revision-semana .rsm-desk');
    await expect(d2.locator('#rsm-s7 .rsm-pl:not(.pe)')).toHaveCount(3);
    await expect(d2.locator('#rsm-s7 .rsm-card.r .rsm-ed')).toHaveValue('Celular cargando en el living al llegar del gym');
    await expect(d2.locator('#rsm-s8 .rsm-lmi')).toHaveValue('Rendir bien el final');
    await expect(d2.locator('#rsm-s8 .rsm-nota')).toHaveValue('Lo que más me costó fue arrancar');
    await expect(d2.locator('#rsm-s8 .rsm-done.show')).toContainText('Semana cerrada · 21:15');
    await expect(d2.locator('#rsm-s7 .rsm-card.g .rsm-gb', { hasText: 'En el lunes' })).toBeDisabled();
    await expect(d2.locator('#rsm-s4 .rsm-tg').first()).toHaveClass(/ok/);
    // editar y volver a cerrar no duplica nada
    await ir(d2, 7);
    await d2.locator('#rsm-s7 .rsm-card.v .rsm-ed').fill('Simulacro del final el martes');
    await ir(d2, 8);
    await d2.locator('#rsm-s8 [data-a="cerrar"]').click();
    const e2 = await ent(cmPage);
    expect(e2.promesas).toHaveLength(3);
    expect([e2.mantener.length, e2.cambiar.length, e2.probar.length]).toEqual([1, 1, 1]);
    expect(e2.promesas.map((p) => p.id)).toEqual(e1.promesas.map((p) => p.id));
    expect(e2.promesas[2].text).toBe('Simulacro del final el martes');
    expect(await cmPage.evaluate(() => S.goals['2026-12-07'].length)).toBe(1);
    await ir(d2, 7);
    await d2.locator('#rsm-s7 .rsm-card.g .rsm-gb[data-a="unprom"]').first().click();     // sacar una promesa
    await cerrarOv(cmPage);
    expect((await ent(cmPage)).promesas).toHaveLength(2);
    expect(consoleErrors).toEqual([]);
  });

  test('metas sin hacer: mover y archivar usan las funciones del ritual anterior (movidas y archivadas en la misma entrada)', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage); await abrir(cmPage);
    const desk = cmPage.locator('#ov-revision-semana .rsm-desk');
    await ir(desk, 4);
    await desk.locator('#rsm-s4 .rsm-mh', { hasText: 'Pagar la luz' }).locator('[data-a="mover"]').click();
    await expect(desk.locator('#rsm-s4 .rsm-mh')).toHaveCount(3);
    await ir(desk, 4);
    await desk.locator('#rsm-s4 .rsm-mh', { hasText: 'Llamar al contador' }).first().locator('[data-a="archivar"]').click();
    await expect(desk.locator('#rsm-s4 .rsm-mh')).toHaveCount(2);
    const e = await ent(cmPage);
    expect(e.movidas.map((m) => [m.text, m.to])).toEqual([['Pagar la luz', '2026-12-07']]);
    expect(e.archivadas.map((m) => m.text)).toEqual(['Llamar al contador']);
    expect(await cmPage.evaluate(() => S.goals['2026-12-07'].map((g) => g.text))).toEqual(['Pagar la luz']);
    await expect(desk.locator('#rsm-s8 [data-sum="lun"]')).toHaveText('1');
    expect(consoleErrors).toEqual([]);
  });

  test('la que se arrastra: «DEBO del lunes» crea la DEBO y no se repite', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage); await abrir(cmPage);
    const desk = cmPage.locator('#ov-revision-semana .rsm-desk');
    await ir(desk, 4);
    await desk.locator('#rsm-s4 [data-a="carry"][data-k="lun"]').click();
    await expect(desk.locator('#rsm-s4 .rsm-mem .rsm-gb')).toHaveText('Va como DEBO del lunes');
    expect(await cmPage.evaluate(() => S.goals['2026-12-07'].filter((g) => g.debo).map((g) => g.text))).toEqual(['Llamar al contador']);
    await cerrarOv(cmPage); await abrir(cmPage);
    await expect(cmPage.locator('#ov-revision-semana .rsm-desk #rsm-s4 .rsm-mem .rsm-gb')).toHaveText('Va como DEBO del lunes');
    expect(consoleErrors).toEqual([]);
  });

  test('las promesas aparecen el lunes en Inicio y el domingo siguiente vuelven a la 04; la tasa «Promesas cumplidas» usa esos datos', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage); await abrir(cmPage);
    const desk = cmPage.locator('#ov-revision-semana .rsm-desk');
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.g .rsm-gb[data-a="prom"]').first().click();
    await ir(desk, 7);
    await desk.locator('#rsm-s7 .rsm-card.r .rsm-gb[data-a="prom"]').first().click();
    await ir(desk, 8);
    await desk.locator('#rsm-s8 [data-a="cerrar"]').click();
    await cerrarOv(cmPage);
    // el domingo mismo todavía es la semana 49: en Inicio siguen las promesas de esa semana, no las nuevas
    await cmPage.evaluate(() => renderDeboHoy());
    await expect(cmPage.locator('#debo-hoy .dh-prom div')).toHaveCount(2);
    await expect(cmPage.locator('#debo-hoy .dh-prom div').first()).toContainText('Estudiar 2 h por día');
    // el lunes sí, al lado de las DEBO
    await cmPage.clock.setFixedTime(LUN);
    await cmPage.evaluate(() => { S.goals['2026-12-07'] = (S.goals['2026-12-07'] || []).concat([{ id: 'dd', text: 'Una DEBO', done: false, debo: true, time: null }]); renderJarvisCore(); });
    const prom = cmPage.locator('#debo-hoy .dh-card[aria-label="Promesas de la semana"]');
    await expect(prom).toBeVisible();
    await expect(prom.locator('.dh-prom div')).toHaveCount(2);
    await expect(prom.locator('.dh-prom div').first()).toContainText('Estudiar con el celular en otra pieza');
    await expect(cmPage.locator('#debo-hoy .dh-card.l')).toHaveCount(1);   // la de DEBO sigue siendo una sola
    if (CAPS) await cmPage.screenshot({ path: path.join(CAPS, 'semana-b-inicio-promesas-1280.png') });
    // sobrevive a una recarga el lunes
    await recargar(cmPage, LUN);
    await cmPage.evaluate(() => renderJarvisCore());
    await expect(cmPage.locator('#debo-hoy .dh-prom div')).toHaveCount(2);
    // el domingo siguiente vuelven a la 04 para marcar
    await cmPage.clock.setFixedTime(DOM2);
    await abrir(cmPage);
    const d2 = cmPage.locator('#ov-revision-semana .rsm-desk');
    await expect(d2.locator('#rsm-s4 .rsm-pr')).toHaveCount(2);
    await expect(d2.locator('#rsm-s4 .rsm-pr').first()).toContainText('Estudiar con el celular en otra pieza');
    await ir(d2, 4);
    await d2.locator('#rsm-s4 .rsm-tg').first().click();
    await expect(d2.locator('#rsm-s4 .rsm-ch', { hasText: 'Promesas de la semana pasada' })).toContainText('1 de 2 cumplidas');
    await expect(d2.locator('.rsm-kt tr[data-k="promesas"]')).toContainText('50%');
    await expect(d2.locator('.rsm-kt tr[data-k="promesas"]')).toContainText('1 de 2');
    expect(await cmPage.evaluate(() => S.revisionSemanal['2026-W50'].promesas.map((p) => p.done))).toEqual([true, false]);
    expect(consoleErrors).toEqual([]);
  });

  test('abrir el informe y recorrerlo NO modifica S (ni siembra las categorías de gasto)', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage);
    await cmPage.evaluate(() => {
      S.txnCategoriesSeeded = false; delete S.txnCategories;
      S.accounts = [{ id: 'acc-main', name: 'Cuenta', type: 'bank', balance: 100000, currency: 'ARS', icon: 'B' }];
      S.transactions = [{ id: 't1', date: '2026-12-01', name: 'Gasto', type: 'expense', amount: 31500, currency: 'ARS', accountId: 'acc-main', category: 'clean_food' }, { id: 't2', date: '2026-11-25', name: 'Gasto', type: 'expense', amount: 10000, currency: 'ARS', accountId: 'acc-main', category: 'clean_food' }];
      S.quarterlyObjectives.periods[0].objectives.push({ id: 'o3', text: 'Gastar poco en comida', category: 'Finanzas', done: false, link: { type: 'finance', metric: 'gasto', category: 'clean_food', target: 50000 } });
    });
    const antes = await cmPage.evaluate(() => JSON.stringify(S));
    await abrir(cmPage);
    await expect(cmPage.locator('#ov-revision-semana .rsm-desk #rsm-s4 .rsm-ob')).toHaveCount(3);
    await cmPage.evaluate(() => { document.querySelectorAll('#ov-revision-semana [data-rsm-go]').forEach((b) => b.click()); document.querySelectorAll('#ov-revision-semana [data-rsm-tab]').forEach((b) => b.click()); document.querySelector('#ov-revision-semana [data-rsm-tab="a"]').click(); });
    const despues = await cmPage.evaluate(() => JSON.stringify(S));
    expect(despues === antes).toBe(true);
    expect(await cmPage.evaluate(() => S.txnCategoriesSeeded)).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test('sin datos: las secciones abren con textos vacíos y sin errores', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await cmPage.clock.setFixedTime(DOM);
    await cmPage.evaluate(() => { S.goals = {}; S.foco = { dias: {}, chequeos: [], pantalla: {}, config: { horas: ['11:00'] } }; S.aprendizajes = []; S.revisionSemanal = {}; S.quarterlyObjectives = { activePeriod: null, periods: [] }; });
    await abrir(cmPage);
    const desk = cmPage.locator('#ov-revision-semana .rsm-desk');
    await expect(desk.locator('#rsm-s4')).toContainText('Esta semana no hubo DEBO');
    await expect(desk.locator('#rsm-s4')).toContainText('La semana pasada no dejaste promesas');
    await expect(desk.locator('#rsm-s4')).toContainText('No hay objetivos en el período en curso');
    await expect(desk.locator('#rsm-s6')).toContainText('Todavía no hay cierres del día');
    await expect(desk.locator('#rsm-s7 .rsm-mi')).toHaveCount(0);
    await ir(desk, 8);
    await desk.locator('#rsm-s8 [data-a="cerrar"]').click();            // se puede cerrar sin nada
    await expect(desk.locator('#rsm-s8 .rsm-done.show')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

// ════════ Celular ════════
test.describe('Revisión semanal T3b: celular 390', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-mobile', 'usa el viewport de celular'); });

  test('pestañas B y C llenas; se elige una promesa y se cierra desde el celular, sin scroll horizontal', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await sembrar(cmPage); await abrir(cmPage);
    const ov = cmPage.locator('#ov-revision-semana'), tabs = ov.locator('.rsm-tabs button');
    await expect(ov.locator('.rsm-desk')).toBeHidden();
    await tabs.nth(1).click();
    const b = ov.locator('.rsm-pane[data-pane="b"]');
    await expect(b).toBeVisible();
    await expect(b.locator('.rsm-pr')).toHaveCount(2);
    await expect(b.locator('.rsm-wrow')).toContainText('Videos en el celular después de entrenar');
    await expect(b.locator('.rsm-bign')).toContainText('2 de 3');
    await expect(b.locator('.rsm-mem')).toContainText('Llamar al contador');
    await expect(b.locator('.rsm-mh')).toHaveCount(4);
    await expect(b.locator('.rsm-tm').first()).toHaveAttribute('open', '');
    expect(await sinScrollH(cmPage)).toBe(true);
    await foto(ov.locator('.rsm-phone'), 'semana-b-B-390.png');
    await b.locator('.rsm-pr .rsm-tg').nth(1).click();                                  // marcar desde el celular repinta y se queda en la pestaña
    await expect(ov.locator('.rsm-pane[data-pane="b"]')).toBeVisible();
    await expect(ov.locator('.rsm-pane[data-pane="b"] .rsm-pr .rsm-tg').nth(1)).toHaveClass(/ok/);
    await ov.locator('.rsm-tabs button').nth(2).click();
    const c = ov.locator('.rsm-pane[data-pane="c"]');
    await expect(c.locator('.rsm-mi')).toHaveCount(2);
    await expect(c.locator('.rsm-obp')).toHaveCount(2);
    await expect(c.locator('.rsm-pq [data-pq]')).not.toBeEmpty();
    await c.locator('.rsm-card.r .rsm-gb[data-a="prom"]').first().click();
    await expect(c.locator('.rsm-pl:not(.pe)')).toHaveCount(1);
    await c.locator('.rsm-lmi').fill('Una sola cosa');
    await foto(ov.locator('.rsm-phone'), 'semana-b-C-390.png');
    await c.locator('[data-a="cerrar"]').click();
    await expect(c.locator('.rsm-done.show')).toContainText('Semana cerrada');
    const e = await ent(cmPage);
    expect([e.hechaEl, e.lmi, e.promesas.length]).toEqual(['2026-12-06', 'Una sola cosa', 1]);
    expect((await ent(cmPage, '2026-W49')).promesas.map((p) => p.done)).toEqual([false, true]);
    expect(await sinScrollH(cmPage)).toBe(true);
    await recargar(cmPage); await abrir(cmPage);
    await ov.locator('.rsm-tabs button').nth(2).click();
    await expect(ov.locator('.rsm-pane[data-pane="c"] .rsm-pl:not(.pe)')).toHaveCount(1);
    await expect(ov.locator('.rsm-pane[data-pane="c"] .rsm-lmi')).toHaveValue('Una sola cosa');
    expect(consoleErrors).toEqual([]);
  });
});
