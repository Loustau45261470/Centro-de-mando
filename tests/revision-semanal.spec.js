// Revisión semanal (informe de gestión), T3a: cálculos puros (Node) + overlay (navegador).
'use strict';
const { test, expect } = require('./support/fixtures');
const C = require('../revision-semanal-calc.js');

const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && (document.querySelector('#ov-revision-semana .cm-ov-body') || document.body).scrollWidth <= (document.querySelector('#ov-revision-semana .cm-ov-body') || document.body).clientWidth + 1);

// ── Datos sembrados: semana 49 (lun 30/11 a dom 6/12 de 2026), con el domingo en curso ──
const dias = (desde, hasta) => { const o = []; for (let t = new Date(desde + 'T12:00:00'); t <= new Date(hasta + 'T12:00:00'); t.setDate(t.getDate() + 1)) o.push(t.toISOString().slice(0, 10)); return o; };
function datosSemana() {
  const days = {}; dias('2026-10-26', '2026-12-06').forEach((d) => { days[d] = 'done'; });
  days['2026-12-02'] = 'missed'; days['2026-12-06'] = 'missed';   // el domingo (en curso) NO debe contar
  const gs = (done, debo) => ({ id: Math.random().toString(36).slice(2), text: 'm', done, debo });
  const pomo = (date, minutes, i) => ({ id: 'p' + i, date, minutes, full: true });
  const gasto = (date, amount, i) => ({ id: 'g' + i, date, name: 'Gasto', type: 'expense', amount, currency: 'ARS', accountId: 'acc-main', category: 'food' });
  const foco = {}; [['2026-11-30', 4, 4], ['2026-12-01', 4, 4], ['2026-12-02', 3, 3], ['2026-12-03', 2, 3], ['2026-12-04', 2, 2], ['2026-12-05', 4, 4]].forEach(([d, a, e]) => { foco[d] = { atencion: a, energia: e, nota: '' }; });
  return {
    habitTrackers: { vida: [{ id: 'h1', name: 'Rezar', emoji: '•', days }], salud: [], conocimiento: [], finanzas: [], ia: [] },
    goals: { '2026-11-30': [gs(true, false), gs(true, true)], '2026-12-01': [gs(false, true)], '2026-12-06': [gs(true, false)] },
    pomodoroHistory: [pomo('2026-11-02', 600, 1), pomo('2026-11-09', 540, 2), pomo('2026-11-16', 660, 3), pomo('2026-11-23', 600, 4), pomo('2026-12-01', 300, 5), pomo('2026-12-06', 480, 6)],
    sleepLog: { '2026-12-01': { hours: 7.5 }, '2026-12-02': { hours: 6.5 }, '2026-12-03': { hours: 6.5 }, '2026-12-04': { hours: 6.5 }, '2026-12-05': { hours: 7.5 }, '2026-12-06': { hours: 7.5 } },
    transactions: [gasto('2026-11-25', 100000, 1), gasto('2026-12-01', 31500, 2), gasto('2026-12-03', 18400, 3), gasto('2026-12-05', 48700, 4)],
    foco,
  };
}
async function sembrar(page, fecha) {
  await page.clock.setFixedTime(fecha || new Date(2026, 11, 6, 21, 15));
  await page.evaluate((d) => {
    S.habitTrackers = d.habitTrackers; S.goals = d.goals; S.pomodoroHistory = d.pomodoroHistory; S.sleepLog = d.sleepLog; S.transactions = d.transactions;
    S.accounts = [{ id: 'acc-main', name: 'Cuenta', type: 'bank', balance: 100000, currency: 'ARS', icon: '🏦' }];
    S.foco = { dias: d.foco, chequeos: [], pantalla: {}, config: { horas: ['11:00'] } };
    S.revisionSemanal = {}; S.workoutLog = {}; S.comidas = { alimentos: [], registro: {} };
  }, datosSemana());
}
const abrir = async (page) => { await page.evaluate(() => abrirRevisionSemanalVista()); await expect(page.locator('#ov-revision-semana.show')).toBeVisible(); };

// ════════ Puro (Node) ════════
test.describe('revision-semanal-calc.js (puro, Node)', () => {
  test('límites de la semana: lunes a domingo, domingo en curso, día de semana y cambio de año', () => {
    const dom = C.rsSemana('2026-12-06');
    expect([dom.desde, dom.hasta, dom.clave, dom.num, dom.enCurso]).toEqual(['2026-11-30', '2026-12-06', '2026-W49', 49, true]);
    expect(dom.cerrado).toEqual({ desde: '2026-11-30', hasta: '2026-12-05' });   // el domingo en curso queda afuera de las tasas
    expect(dom.previas.map((w) => w.clave)).toEqual(['2026-W45', '2026-W46', '2026-W47', '2026-W48']);
    expect(dom.serie).toHaveLength(8);
    const lun = C.rsSemana('2026-12-07');   // el lunes se revisa la semana que cerró: ya no está «en curso»
    expect([lun.desde, lun.hasta, lun.enCurso, lun.cerrado.hasta]).toEqual(['2026-11-30', '2026-12-06', false, '2026-12-06']);
    expect(C.rsSemana('2026-12-02').desde).toBe('2026-11-23');   // a mitad de semana se revisa la anterior
    const anio = C.rsSemana('2027-01-03');
    expect([anio.desde, anio.hasta, anio.clave]).toEqual(['2026-12-28', '2027-01-03', '2026-W53']);
  });

  test('domingo en curso: las tasas van de lunes a sábado; con la semana cerrada entra el domingo', () => {
    const D = { habitTrackers: datosSemana().habitTrackers };
    const fila = (sem) => C.rsIndicadores(D, sem, {}).find((f) => f.id === 'habitos');
    expect(Math.round(fila(C.rsSemana('2026-12-06')).actual)).toBe(83);   // 5 de 6 (lunes a sábado)
    expect(Math.round(fila(C.rsSemana('2026-12-07')).actual)).toBe(71);   // 5 de 7: la semana ya cerró, el domingo cuenta
    const metas = C.rsMetas(datosSemana().goals, C.rsSemana('2026-12-06').cerrado);
    expect([metas.hechas, metas.total, metas.debo.hechas, metas.debo.total]).toEqual([2, 3, 1, 2]);   // la meta del domingo no entra
  });

  test('comparación vs semana anterior y vs promedio de las 4 previas; sin dato en alguna → sin promedio', () => {
    const sem = C.rsSemana('2026-12-06');
    const est = C.rsIndicadores({ pomodoroHistory: datosSemana().pomodoroHistory }, sem, {}).find((f) => f.id === 'estudio');
    expect(est.valores).toEqual([null, null, null, 10, 9, 11, 10, 13]);   // sin ningún Pomodoro registrado todavía, la semana no tiene dato (no es un 0)
    expect([est.actual, est.anterior, est.prom4]).toEqual([13, 10, 10]);
    expect(est.vsAnt).toEqual({ tono: 'bien', delta: 3, pct: 30 });
    expect(est.vsProm.tono).toBe('bien');
    // un hábito que empieza en la semana 47: las semanas 45 y 46 no tienen dato → no se promedia (nada inventado)
    const days = {}; dias('2026-11-16', '2026-12-05').forEach((d) => { days[d] = 'done'; });
    const hab = C.rsIndicadores({ habitTrackers: { vida: [{ id: 'x', days }] } }, sem, {}).find((f) => f.id === 'habitos');
    expect(hab.valores).toEqual([null, null, null, null, null, 100, 100, 100]);
    expect(hab.prom4).toBeNull();
    expect(hab.vsProm.tono).toBe('na');
    // menos es mejor (gasto)
    const g = C.rsIndicadores({}, sem, { gasto: (w) => ({ total: w.clave === '2026-W49' ? 90 : 100, utilPct: null, pctClas: 0 }) }).find((f) => f.id === 'gasto');
    expect([g.vsAnt.tono, g.vsAnt.delta]).toEqual(['bien', -10]);
    expect(C.rsComparar(5, 5, {}).tono).toBe('igual');
    expect(C.rsComparar(5.04, 5, { dec: 1 }).tono).toBe('igual');   // igual a la precisión que se muestra
  });

  test('objetivos: lo avanzado en la semana es el valor de este domingo menos el del domingo anterior', () => {
    expect(C.rsDeltaDomingos(118, 103.5)).toBe(14.5);
    expect(C.rsDeltaDomingos(37, 33)).toBe(4);
    expect(C.rsDeltaDomingos(64, null)).toBeNull();   // sin el valor del domingo anterior no se inventa
    const datos = { pomodoroHistory: [{ date: '2026-10-05', minutes: 600 }, { date: '2026-11-30', minutes: 300 }, { date: '2026-12-04', minutes: 120 }, { date: '2026-12-07', minutes: 60 }] };
    const link = { type: 'estudio' };
    const hoy = C.rsAvanceObjetivo(link, datos, '2026-10-01', '2026-12-06'), antes = C.rsAvanceObjetivo(link, datos, '2026-10-01', '2026-11-29');
    expect([hoy, antes, C.rsDeltaDomingos(hoy, antes)]).toEqual([17, 10, 7]);   // lo posterior al domingo no cuenta
    expect(C.rsAvanceObjetivo({ type: 'finance' }, datos, '2026-10-01', '2026-12-06')).toBeNull();
  });

  test('mejor y peor día excluyen el domingo en curso; semana sin datos → nada inventado', () => {
    const d = (f, idx, enCurso) => ({ fecha: f, idx, enCurso: !!enCurso });
    expect(C.rsMejorPeor([d('a', 80), d('b', 40), d('c', 100, true), d('d', 60)])).toEqual({ mejor: 'a', peor: 'b' });
    expect(C.rsMejorPeor([d('a', 50), d('b', 50)])).toEqual({ mejor: null, peor: null });
    expect(C.rsMejorPeor([d('a', 50)])).toEqual({ mejor: null, peor: null });
    const vacio = C.rsSemana('2026-12-06');
    expect(C.rsIndicadores({}, vacio, {})).toEqual([]);
    expect(C.rsIndice([null, null])).toBeNull();
    expect(C.rsIndice([100, 50, null, 0])).toBe(50);
    const ds = C.rsDias({}, vacio, {});
    expect(ds).toHaveLength(7);
    expect(ds.every((x) => x.idx === null && x.hab === null)).toBe(true);
    expect(C.rsMejorPeor(ds)).toEqual({ mejor: null, peor: null });
  });
});

// ════════ Navegador ════════
test.describe('Revisión semanal (informe): overlay', () => {
  test('Ctrl+K → «Revisión semanal» abre el informe y muestra los valores sembrados (escritorio 1280)', async ({ cmPage, consoleErrors }, testInfo) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await sembrar(cmPage);
    await cmPage.keyboard.press('Control+k');
    await cmPage.fill('#cmdk-input', 'revision semanal');
    await cmPage.locator('.cmdk-item').filter({ has: cmPage.locator('.ci-lbl', { hasText: /^Revisión semanal$/ }) }).click();
    await expect(cmPage.locator('#ov-revision-semana.show')).toBeVisible();
    const ov = cmPage.locator('#ov-revision-semana');
    await expect(ov.locator('.cm-ov-title')).toContainText('Semana 49 · lunes 30/11 al domingo 6/12');
    await expect(ov.locator('.rsm-pill.live')).toHaveText('Domingo en curso');
    await expect(ov.locator('.rsm-sub')).toContainText('promedio de las semanas 45 a 48');
    const desk = ov.locator('.rsm-desk');
    await expect(desk).toBeVisible();
    await expect(ov.locator('.rsm-phone')).toBeHidden();
    const k = (id) => desk.locator('.rsm-kt tr[data-k="' + id + '"]');
    await expect(k('estudio')).toContainText('13,0 h');
    await expect(k('estudio')).toContainText('+3,0 h (+30%)');
    await expect(k('estudio')).toContainText('2 Pomodoros');
    await expect(k('habitos')).toContainText('83%');          // lunes a sábado: 5 de 6
    await expect(k('habitos')).toContainText('lunes a sábado');
    await expect(k('gasto')).toContainText('$ 98.600');
    await expect(k('gasto')).toContainText('$ 1.400');         // bajó contra los $ 100.000 de la anterior
    await expect(k('atencion')).toContainText('3,2');
    await expect(k('sueno')).toContainText('7 h 00');
    await expect(k('sueno')).toContainText('3 de 6 noches debajo de 7 h');
    await expect(k('debo')).toContainText('1 de 2');
    // Día por día: el domingo en curso está marcado y no compite; mejor = lunes, peor = miércoles
    await expect(desk.locator('.rsm-dg thead th.live')).toContainText('en curso');
    await expect(desk.locator('.rsm-dg thead th.best')).toContainText('Lun');
    await expect(desk.locator('.rsm-dg thead th.worst')).toContainText('Mié');
    await expect(desk.locator('#rsm-s1 .rsm-hall')).not.toBeEmpty();
    expect(await sinScrollH(cmPage)).toBe(true);
    await cmPage.screenshot({ path: testInfo.outputPath('revision-semana-1280.png') });
    expect(consoleErrors).toEqual([]);
  });

  test('celular 390: pestaña Números, B y C con su contenido (T3b), sin scroll horizontal', async ({ cmPage, consoleErrors }, testInfo) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await sembrar(cmPage);
    await abrir(cmPage);
    const ov = cmPage.locator('#ov-revision-semana');
    await expect(ov.locator('.rsm-phone')).toBeVisible();
    await expect(ov.locator('.rsm-desk')).toBeHidden();
    const tabs = ov.locator('.rsm-tabs button');
    await expect(tabs).toHaveText(['Números', 'Aprendido', 'Próxima']);
    await expect(ov.locator('.rsm-pane[data-pane="a"]')).toBeVisible();
    await expect(ov.locator('.rsm-phone .rsm-kr[data-k="estudio"]')).toContainText('13,0 h');
    await expect(ov.locator('.rsm-mg7 > div')).toHaveCount(7);
    expect(await sinScrollH(cmPage)).toBe(true);
    await cmPage.screenshot({ path: testInfo.outputPath('revision-semana-390.png') });
    await tabs.nth(1).click();
    await expect(ov.locator('.rsm-pane[data-pane="b"]')).not.toHaveAttribute('hidden', /.*/);
    await expect(ov.locator('.rsm-pane[data-pane="b"]')).not.toBeEmpty();   // T3b la llena (detalle en revision-semanal-b.spec.js)
    await expect(ov.locator('.rsm-pane[data-pane="a"]')).toHaveAttribute('hidden', '');
    await tabs.nth(2).click();
    await expect(ov.locator('.rsm-pane[data-pane="c"]')).not.toBeEmpty();
    expect(await sinScrollH(cmPage)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('sin datos: abre sin errores y no inventa números', async ({ cmPage, consoleErrors }) => {
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await cmPage.clock.setFixedTime(new Date(2026, 11, 6, 21, 15));
    await cmPage.evaluate(() => { S.habitTrackers = { vida: [], salud: [], conocimiento: [], finanzas: [], ia: [] }; S.goals = {}; S.pomodoroHistory = []; S.sleepLog = {}; S.transactions = []; S.foco = { dias: {}, chequeos: [], pantalla: {}, config: { horas: ['11:00'] } }; S.revisionSemanal = {}; S.workoutLog = {}; });
    await abrir(cmPage);
    const desk = ((p) => p.locator('#ov-revision-semana .rsm-desk'))(cmPage);
    // los indicadores sin dato en las 8 semanas se omiten (solo puede quedar Registros: sus avisos sin responder sí existen)
    for (const id of ['habitos', 'metas', 'debo', 'promesas', 'entreno', 'comida', 'sueno', 'bed', 'estudio', 'gasto', 'inutil', 'atencion', 'energia']) await expect(desk.locator('.rsm-kt tr[data-k="' + id + '"]')).toHaveCount(0);
    await expect(desk.locator('.rsm-dg')).toHaveCount(0);   // sin datos día por día: texto en vez de tabla vacía
    await expect(desk.locator('#rsm-s3')).toContainText('Sin datos de la semana');
    expect(await sinScrollH(cmPage)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });
});
