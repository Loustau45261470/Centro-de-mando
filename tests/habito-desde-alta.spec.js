// ALTA-1: los hábitos y los objetivos cuentan desde su creación; todo lo anterior se trata como «descanso» (como si esos días no contasen).
// Tratamiento VIRTUAL: nunca se escribe 'rest' en S. Datos INVENTADOS; «hoy» se fija pisando getActiveDate().
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-11-20';
const MES = '2026-11';
const d = (n) => `${MES}-${String(n).padStart(2, '0')}`;
// id con la forma de uid() de app.js: Date.now().toString(36) + 4 caracteres → alta = ese día (a las 10 h, hora local)
const idAlta = (y, m, dd) => new Date(y, m - 1, dd, 10, 0).getTime().toString(36) + 'k3x9';
const idMeta = (pre, y, m, dd) => pre + idAlta(y, m, dd);   // _annNewId = prefijo + base36 ms + 4

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
};

// Hábito nuevo: alta el 10/11, registros desde el 12: 12-16 hecho (5), 17 medio, 18 incumplido, 19 sin registro; hoy (20) sin marcar.
// Días habilitados que ya pasaron: 10..19 = 10 → (5 + 0,5) / 10 = 55 %.
const NUEVO_ID = idAlta(2026, 11, 10);
const nuevo = () => ({
  id: NUEVO_ID, name: 'Hábito nuevo', emoji: '🌱',
  days: { [d(12)]: 'done', [d(13)]: 'done', [d(14)]: 'done', [d(15)]: 'done', [d(16)]: 'done', [d(17)]: 'partial', [d(18)]: 'missed' },
});

const sembrar = (page, vida) => page.evaluate(({ hoy, vida }) => {
  window.getActiveDate = () => hoy;
  S.goals = {}; S.streak = { count: 0 }; S.monthlyGoals = {}; S.transactions = []; S.sleepLog = {};
  S.habitTrackers = { vida, finanzas: [], salud: [], conocimiento: [], ia: [] };
}, { hoy: HOY, vida });

test.describe('Hábitos y objetivos cuentan desde su creación (ALTA-1)', () => {
  test('hábito con alta el 10 y registros desde el 12: el MISMO % (55) en calendario, objetivo vinculado, reportes y Análisis; días 1–9 como descanso', async ({ cmPage: page }) => {
    await sembrar(page, [nuevo()]);

    // 1) calendario del hábito (Hábitos de Vida): anillo 55 %, «Completados» 5,5/10 y los días 1–9 con el estilo de descanso
    await irA(page, 'vida');
    await page.evaluate((id) => { habitCalState.vida = { year: 2026, month: 10 }; _habitView.vida = 'month'; setHabit('vida', id); }, NUEVO_ID);
    await expect(page.locator('#habit-stats-vida .habit-ring-txt')).toHaveText('55%');
    await expect(page.locator('#habit-stats-vida .hs-n').nth(1)).toHaveText('5,5/10');
    const celdas = page.locator('#habit-cal-vida .study-cal-grid .study-cal-day:not(.empty)');
    await expect(celdas).toHaveCount(30);
    await expect(page.locator('#habit-cal-vida .study-cal-dot.rest')).toHaveCount(9);   // 1..9
    for (let n = 1; n <= 9; n++) await expect(celdas.nth(n - 1).locator('.study-cal-dot'), 'día ' + n).toHaveClass(/\brest\b/);
    await expect(celdas.nth(9).locator('.study-cal-dot'), 'día 10 (alta)').toHaveClass(/unlogged/);   // ya existía y no lo marcó

    // 2) objetivo vinculado (mensual de noviembre): mismo número, denominador = días 10..19
    const ob = await page.evaluate((id) => { const p = _habitLinkProgress({ type: 'habit', section: 'vida', habitId: id, periodId: '2026-11' }, ''); return { val: p.val, done: p.done, total: p.total }; }, NUEVO_ID);
    expect(ob).toEqual({ val: 55, done: 5.5, total: 10 });

    // 3) reportes: puntos del período = el mismo numerador (5,5)
    const rp = await page.evaluate(() => CMReportes.repHabitos(S.habitTrackers, { desde: '2026-11-01', hasta: '2026-11-30' }).find((h) => h.nombre === 'Hábito nuevo').puntos);
    expect(rp).toBe(5.5);

    // 4) Análisis: mismo 55 y los días 1–9 con la clase de descanso en la tira
    await page.evaluate(() => JARVIS_INTEL.renderCard('vida'));
    const t = page.locator('.intel-card:has(#intel-body-vida) button.hb', { hasText: 'Hábito nuevo' });
    await expect(t.locator('.pc .cu')).toHaveText('55');
    await expect(t.locator('.strip i.r')).toHaveCount(9);
    await expect(t.locator('.strip i.n')).toHaveCount(0);
    await expect(t.locator('.strip i.x')).toHaveCount(4);   // 10, 11 y 19 sin marcar + el 18 incumplido: ya existía y no lo hizo → «sin hacer» real, no descanso
  });

  test('calendario fijo (S.studyCalendar) con primer registro el día 5: los días 1–4 no cuentan', async ({ cmPage: page }) => {
    await page.evaluate(({ hoy, d5, d6, d7 }) => {
      window.getActiveDate = () => hoy;
      S.studyCalendar.days = { [d5]: 'done', [d6]: 'done', [d7]: 'missed' };
      habitCalState.studyCalendar = { year: 2026, month: 10 };
    }, { hoy: '2026-11-10', d5: d(5), d6: d(6), d7: d(7) });
    await irA(page, 'conocimiento');
    // el calendario fijo ya no tiene contenedor en la página (los hábitos migraron a Hábitos): se le da uno para ejercitar la cuenta
    await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="study-cal-wrap"></div>'); renderStudyCalendar(); });
    const wrap = page.locator('#study-cal-wrap');
    await expect(wrap.locator('.study-cal-dot.rest')).toHaveCount(4);   // 1..4
    // «Sin registro» = 8 y 9 (hoy, el 10, no cuenta como pasado); «Descansos» cuenta lo marcado, no lo anterior al inicio
    const stat = async (rotulo) => (await wrap.locator('.study-cal-stat', { hasText: rotulo }).locator('.study-cal-stat-num').innerText()).trim();
    expect(await stat('Sin registro')).toBe('2');
    expect(await stat('Descansos')).toBe('0');
    expect(await stat('Estudiados')).toBe('2');
    // desglose semanal: S2 = 5..8 (2 de 4) y S3 = 9 y hoy (0 de 2); el 1/11 (domingo) y el 2..4 no cuentan: antes no había hábito
    await expect(wrap.locator('.cal-week-num')).toHaveText(['2/4', '0/2']);
  });

  test('renderizar Hábitos, Objetivos y Análisis no cambia JSON.stringify(S) ni escribe «rest»', async ({ cmPage: page }) => {
    await sembrar(page, [nuevo(), { id: 'habit-estudio', name: 'Estudio', emoji: '📚', days: { [d(8)]: 'done' } }, { id: 'sin-datos', name: 'Sin datos', emoji: '❔', days: {} }]);
    await irA(page, 'vida');
    // una pasada de calentamiento: lo que la app crea sola al abrir las pestañas (estructuras vacías) no es lo que se mide acá
    await page.evaluate(() => { renderHabitsCard('vida'); renderQuarterlyObjectives(); JARVIS_INTEL.renderCard(); });
    const antes = await page.evaluate(() => JSON.stringify(S));
    await page.evaluate(() => {
      habitCalState.vida = { year: 2026, month: 10 }; _habitView.vida = 'month';
      ['vida'].forEach((s) => { _getHabits(s).forEach((h) => { setHabit(s, h.id); }); });
      _habitView.vida = 'year'; renderHabitCal('vida'); _habitView.vida = 'month'; renderHabitCal('vida');
      renderQuarterlyObjectives(); JARVIS_INTEL.renderCard();
      renderStudyCalendar && renderStudyCalendar();
    });
    const despues = await page.evaluate(() => JSON.stringify(S));
    expect(despues).toBe(antes);
    // y ninguna marca 'rest' inventada en los hábitos de prueba
    const rest = await page.evaluate(() => S.habitTrackers.vida.filter((h) => Object.values(h.days).includes('rest')).length);
    expect(rest).toBe(0);
  });

  test('meta anual con id de alta a mitad de año: el ritmo se mide desde el alta y el hábito cuenta desde el más tardío entre el alta de la meta y el inicio del hábito', async ({ cmPage: page }) => {
    const r = await page.evaluate(({ idGoal1, idGoal2, idHab }) => {
      window.getActiveDate = () => '2026-12-10';
      const ds = (t) => new Date(t).toISOString().slice(0, 10);
      const rango = (desde, hasta, f) => { const o = {}; for (let t = Date.UTC(...desde); t <= Date.UTC(...hasta); t += 864e5) o[ds(t)] = f(ds(t)); return o; };
      // hábito viejo (id fijo → primer registro el 1/1): incumplido antes del 1/7, hecho desde el 1/7 hasta ayer
      const viejo = { id: 'habit-viejo', name: 'Viejo', emoji: '🧓', days: rango([2026, 0, 1], [2026, 11, 9], (f) => (f < '2026-07-01' ? 'missed' : 'done')) };
      // hábito nuevo: id uid con alta el 10/5, hecho todos los días desde el 10/5
      const nuevoH = { id: idHab, name: 'Nuevo', emoji: '🆕', days: rango([2026, 4, 10], [2026, 11, 9], () => 'done') };
      S.habitTrackers = { vida: [viejo, nuevoH], finanzas: [], salud: [], conocimiento: [], ia: [] };
      S.pomodoroHistory = [{ date: '2026-03-01', minutes: 600 }, { date: '2026-08-01', minutes: 300 }];   // 10 h antes del alta, 5 h después
      S.annualGoals = { 2026: [
        { id: idGoal1, text: 'Estudiar 100 h', area: 'vida', link: { type: 'estudio', metric: 'horas', target: 100 }, done: false, milestones: [] },
        { id: idGoal1.slice(0, -4) + 'zzzz', text: 'Viejo 2', area: 'vida', links: [{ id: 'm1', type: 'habit', section: 'vida', habitId: 'habit-viejo', target: 50 }], link: { type: 'habit', section: 'vida', habitId: 'habit-viejo', target: 50 }, done: false, milestones: [] },
        { id: idGoal2, text: 'Nuevo 2', area: 'vida', links: [{ id: 'm2', type: 'habit', section: 'vida', habitId: idHab, target: 50 }], link: { type: 'habit', section: 'vida', habitId: idHab, target: 50 }, done: false, milestones: [] },
      ] };
      const g = S.annualGoals[2026];
      const a1 = annualGoalProgress(2026, g[0]), a2 = annualGoalProgress(2026, g[1]), a3 = annualGoalProgress(2026, g[2]);
      return {
        alta1: _qobjAltaDe(g[0]), alta2: _qobjAltaDe(g[2]),
        dias: a1.dias, f: a1.rt && a1.rt.f, ritmoV: a1.p.ritmo.v,
        viejo: { c: a2.meds[0].c, h: a2.meds[0].h },
        nuevo: { c: a3.meds[0].c, h: a3.meds[0].h },
      };
    }, { idGoal1: idMeta('a', 2026, 7, 1), idGoal2: idMeta('a', 2026, 3, 1), idHab: idAlta(2026, 5, 10) });
    expect(r.alta1).toBe('2026-07-01');
    expect(r.alta2).toBe('2026-03-01');
    // ritmo: 1/7 → 31/12 = 184 días, hoy (10/12) es el 163.º; sin alta serían 344 de 365
    expect(r.dias).toEqual({ pasados: 163, total: 184 });
    expect(r.f).toBeCloseTo(163 / 184, 6);
    expect(r.ritmoV).toBe(5);   // solo las 5 h desde el alta (las 10 h de marzo no cuentan)
    // meta del 1/7 con hábito viejo: cuenta desde el 1/7 hasta el 9/12 = 162 días, todos hechos (los incumplidos de antes del alta no cuentan)
    expect(r.viejo).toEqual({ c: 162, h: 162 });
    // meta del 1/3 con hábito que empezó el 10/5: manda el más tardío (el hábito): 10/5 → 9/12 = 214 días
    expect(r.nuevo).toEqual({ c: 214, h: 214 });
  });

  test('crear un objetivo trimestral y una meta mensual nuevos guarda «creado»', async ({ cmPage: page }) => {
    await page.evaluate(() => {
      window.getActiveDate = () => '2026-11-20';
      const qo = S.quarterlyObjectives;
      if (!qo.periods.find((p) => p.id === 't4-2026')) qo.periods.push({ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] });
      qo.activePeriod = 't4-2026';
      S.monthlyGoals = {};
    });
    await irA(page, 'vida');
    await page.evaluate(() => openAddQObj('t4-2026', QOBJ_TAB_CATS.vida[0]));
    await page.fill('#qobj-input-text', 'Objetivo nuevo de prueba');
    await page.click('#modal-add-qobj button:has-text("Guardar")');
    const o = await page.evaluate(() => S.quarterlyObjectives.periods.find((p) => p.id === 't4-2026').objectives.find((x) => x.text === 'Objetivo nuevo de prueba'));
    expect(o.creado).toBe('2026-11-20');

    await page.evaluate(() => openAddMonthlyGoal('vida', '2026-11'));
    await page.fill('#mgoal-input-text', 'Meta mensual de prueba');
    await page.evaluate(() => saveNewMonthlyGoal());
    const m = await page.evaluate(() => (S.monthlyGoals.vida['2026-11'] || []).find((x) => x.text === 'Meta mensual de prueba'));
    expect(m.creado).toBe('2026-11-20');

    // y un trimestral con alta a mitad de período mide solo desde ese día: gimnasio con sesiones antes y después
    const n = await page.evaluate(() => {
      S.routineLog = { r1: [{ date: '2026-10-05' }, { date: '2026-11-18' }, { date: '2026-11-19' }] };
      const link = { type: 'gym', metric: 'sesiones', target: 10 };
      return { sin: qobjLinkProgress('t4-2026', link, '').ritmo.v, con: qobjLinkProgress('t4-2026', link, '', '2026-11-18').ritmo.v };
    });
    expect(n).toEqual({ sin: 3, con: 2 });
  });

  test('un hábito sin alta ni registros no muestra 0 %: «—» en el calendario y en Análisis, y sin % inventado en el objetivo', async ({ cmPage: page }) => {
    await sembrar(page, [{ id: 'sin-datos', name: 'Sin datos', emoji: '❔', days: {} }]);
    await irA(page, 'vida');
    await page.evaluate(() => { habitCalState.vida = { year: 2026, month: 10 }; _habitView.vida = 'month'; setHabit('vida', 'sin-datos'); });
    await expect(page.locator('#habit-stats-vida .habit-ring-txt')).toHaveText('—');
    await expect(page.locator('#habit-stats-vida .hs-n').nth(1)).toHaveText('—');
    await page.evaluate(() => JARVIS_INTEL.renderCard('vida'));
    const t = page.locator('.intel-card:has(#intel-body-vida) button.hb', { hasText: 'Sin datos' });
    await expect(t.locator('.pc')).toContainText('—');
    await expect(t.locator('.pc .cu')).toHaveCount(0);
    const p = await page.evaluate(() => _habitLinkProgress({ type: 'habit', section: 'vida', habitId: 'sin-datos', periodId: '2026-11' }, 'meta 80%'));
    expect(p.total).toBe(0);
    expect(p.label).toContain('sin días para medir');
    expect(p.label).not.toContain('0% de los días');
    expect(p.val).toBe(0);   // sin días: ningún porcentaje que mostrar (el rótulo no lo trae) ni «Por debajo»
    expect(p.estado).toBeUndefined();
  });
});

test.describe('Reportes y Revisión semanal también cuentan desde la creación (ALTA-2)', () => {
  test('Reportes: el minicalendario del hábito pinta como descanso los días previos al alta (1–9) y no inventa «rest» en S', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 20, 12, 0));
    await sembrar(page, [nuevo()]);
    const antes = await page.evaluate(() => JSON.stringify(S.habitTrackers));
    await page.evaluate(() => { Principios.abrir('revisiones'); ReportesVista.ver('mensual', '2026-11'); });
    await expect(page.locator('#ov-reporte.show')).toBeVisible();
    const hab = page.locator('#ov-reporte .rv-hab', { hasText: 'Hábito nuevo' });
    await expect(hab.locator('.rv-mm .rv-c')).toHaveCount(30);
    // 1..9 = descanso (antes del alta); 10, 11 y 19 sin registro; 12–16 hecho; 17 parcial; 18 incumplido
    await expect(hab.locator('.rv-c.rv-r')).toHaveCount(9);
    for (let n = 1; n <= 9; n++) await expect(hab.locator('.rv-c[data-d="' + d(n) + '"]'), 'día ' + n).toHaveClass(/\brv-r\b/);
    await expect(hab.locator('.rv-c[data-d="' + d(10) + '"]')).toHaveClass(/\brv-n\b/);
    await expect(hab.locator('.rv-c.rv-d')).toHaveCount(5);
    await expect(hab.locator('.rv-c.rv-m')).toHaveCount(1);
    expect(await page.evaluate(() => JSON.stringify(S.habitTrackers))).toBe(antes);
  });

  test('Revisión semanal: un objetivo con alta muestra el mismo % que la card de Objetivos (antes medía desde el inicio del período)', async ({ cmPage: page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 20, 21, 15));
    // hábito viejo (id fijo → primer registro el 5/10): incumplido hasta el 9/11, desde el 10/11 hecho salvo 17–19. El objetivo se creó el 10/11.
    const dias = {};
    for (let t = Date.UTC(2026, 9, 5); t <= Date.UTC(2026, 10, 19); t += 864e5) { const f = new Date(t).toISOString().slice(0, 10); dias[f] = f < '2026-11-10' ? 'missed' : f >= '2026-11-17' ? 'missed' : 'done'; }
    await page.evaluate(({ hoy, dias }) => {
      window.getActiveDate = () => hoy;
      S.goals = {}; S.monthlyGoals = {}; S.transactions = []; S.sleepLog = {};
      S.habitTrackers = { vida: [{ id: 'habit-viejo', name: 'Viejo', emoji: '🧓', days: dias }], finanzas: [], salud: [], conocimiento: [], ia: [] };
      const qo = S.quarterlyObjectives;
      let per = qo.periods.find((p) => p.id === 't4-2026');
      if (!per) { per = { id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }; qo.periods.push(per); }
      per.objectives = [{ id: 'ob1', text: 'Cumplir el hábito viejo', category: QOBJ_TAB_CATS.vida[0], done: false, creado: '2026-11-10', link: { type: 'habit', section: 'vida', habitId: 'habit-viejo' } }];
      qo.activePeriod = 't4-2026';
    }, { hoy: HOY, dias });
    await irA(page, 'vida');
    await page.evaluate(() => renderQuarterlyObjectives());
    // card de Objetivos: desde el 10/11 hasta el 19/11 = 10 días, 7 hechos
    const card = page.locator('#qobj-wrap-vida .qobj-link-label', { hasText: 'Viejo' });
    await expect(card).toHaveText('🧓 Viejo · 70% de los días');
    await page.evaluate(() => abrirRevisionSemanalVista());
    await expect(page.locator('#ov-revision-semana.show')).toBeVisible();
    const fila = page.locator('#ov-revision-semana .rsm-desk .rsm-ob', { hasText: 'Cumplir el hábito viejo' });
    await expect(fila.locator('.v')).toHaveText('70%');
    await expect(fila.locator('.t small')).toHaveText('🧓 Viejo · 70% de los días');
  });
});
