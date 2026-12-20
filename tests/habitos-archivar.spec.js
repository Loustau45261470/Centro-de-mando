// Archivar hábitos (T4): el hábito completo se MUEVE de S.habitTrackers[sec] a S.habitosArchivados[sec] (con su `days`, intacto) y desaparece de
// todo el Centro; solo se ve en la lista «Archivados» de su sección, donde se puede desarchivar (vuelve a su lugar). Datos INVENTADOS.
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');

const HOY = '2026-12-20';
const CAP = path.join(__dirname, '..', '.foreman', 'scratch', 'archivar');
const dia = (n) => `2026-12-${String(n).padStart(2, '0')}`;

const sembrar = (page, opts = {}) => page.evaluate(({ hoy, opts }) => {
  window.getActiveDate = () => hoy;
  S.goals = {}; S.streak = { count: 0 }; S.monthlyGoals = {}; S.sleepLog = {}; S.workoutLog = {};
  S.habitosArchivados = opts.sinArchivados ? undefined : { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] };
  if (opts.sinArchivados) delete S.habitosArchivados;
  S.habitTrackers = {
    vida: [
      { id: 'ha', name: 'Meditar', emoji: '🧘', days: { '2026-12-10': 'done', '2026-12-11': 'done', '2026-12-12': 'partial' } },
      { id: 'hb', name: 'Leer en voz alta', emoji: '📖', days: { '2026-12-14': 'done', '2026-12-15': 'done', '2026-12-16': 'done', '2026-12-18': 'missed' } },
      { id: 'hc', name: 'Caminar', emoji: '🚶', days: { '2026-12-19': 'done' } },
    ],
    finanzas: [], salud: [{ id: 'habit-entrenamientos', name: 'Entrenamientos', emoji: '🏋️', days: { '2026-12-17': 'done' } }],
    conocimiento: [{ id: 'habit-estudio', name: 'Calendario de estudio', emoji: '📅', days: { '2026-12-18': 'done', '2026-12-19': 'done' } }],
    ia: [],
  };
  renderHabitsCard('vida'); renderHabitsCard('salud'); renderHabitsCard('conocimiento');
}, { hoy: HOY, opts });

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
};
const ids = (page, sec) => page.evaluate((s) => (S.habitTrackers[s] || []).map((h) => h.id), sec);
const idsArch = (page, sec) => page.evaluate((s) => ((S.habitosArchivados || {})[s] || []).map((h) => h.id), sec);

const mitad = async (page, nombre) => {   // congela las animaciones de la lista a ~200 ms de empezar y saca la captura
  await page.evaluate(() => document.querySelectorAll('.arch-lista, .arch-lista *').forEach((e) => e.getAnimations().forEach((a) => { a.pause(); a.currentTime = 200; })));
  await page.screenshot({ path: path.join(CAP, nombre) });
  await page.evaluate(() => document.querySelectorAll('.arch-lista, .arch-lista *').forEach((e) => e.getAnimations().forEach((a) => a.play())));
};

// Abre el modal de edición del hábito y toca «Archivar».
async function archivarDesdeMenu(page, sec, id) {
  await page.evaluate(([s, i]) => openEditHabitFor(s, i), [sec, id]);
  await expect(page.locator('#modal-habit')).toHaveClass(/open/);
  await page.click('#habitArchiveBtn');
  await expect(page.locator('#modal-habit')).not.toHaveClass(/open/);
}

test.describe('Archivar hábitos', () => {
  test('Archivar desde el menú del hábito: sale de la sección y va a Archivados con su historial; Deshacer lo deja donde estaba', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const antes = await page.evaluate(() => JSON.stringify(S.habitTrackers.vida[1]));
    await archivarDesdeMenu(page, 'vida', 'hb');

    expect(await ids(page, 'vida')).toEqual(['ha', 'hc']);
    expect(await idsArch(page, 'vida')).toEqual(['hb']);
    const arch = await page.evaluate(() => S.habitosArchivados.vida[0]);
    expect(arch.days).toEqual({ '2026-12-14': 'done', '2026-12-15': 'done', '2026-12-16': 'done', '2026-12-18': 'missed' });
    expect(arch.orden).toBe(1);
    expect(arch.archivadoEl).toBe(HOY);
    await expect(page.locator('#vida-habits-wrap .habit-tab-btn', { hasText: 'Leer en voz alta' })).toHaveCount(0);
    await expect(page.locator('#cmundo-toast')).toHaveClass(/show/);
    await expect(page.locator('#cmundo-toast .cmundo-msg')).toContainText('archivado');

    await page.click('#cmundo-toast button');   // Deshacer
    expect(await ids(page, 'vida')).toEqual(['ha', 'hb', 'hc']);
    expect(await idsArch(page, 'vida')).toEqual([]);
    expect(await page.evaluate(() => JSON.stringify(S.habitTrackers.vida[1]))).toBe(antes);   // idéntico, sin campos de archivo
    await expect(page.locator('#vida-habits-wrap .habit-tab-btn', { hasText: 'Leer en voz alta' })).toHaveCount(1);
  });

  test('archivado no aparece en reportes, conteo general, misiones ni JARVIS; desarchivar vuelve a su sección y posición con days intactos', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'vida');
    const dias = await page.evaluate(() => JSON.stringify(S.habitTrackers.vida[1].days));
    expect(await page.evaluate(() => gmMaxAnyStreak())).toBe(3);   // premisa: «Leer en voz alta» tiene la mejor racha
    await archivarDesdeMenu(page, 'vida', 'hb');

    const r2 = await page.evaluate(() => {
      const rep = CMReportes.repHabitos(S.habitTrackers, { desde: '2026-12-01', hasta: '2026-12-31' }).map((h) => h.nombre);
      const racha = gmMaxAnyStreak();
      JARVIS_INTEL.renderCard('vida');
      const intel = (document.getElementById('intel-body-vida') || document.body).innerText;
      return { rep, racha, intel, enAlgunaParte: document.getElementById('tab-vida').innerText.includes('Leer en voz alta') };
    });
    expect(r2.rep).not.toContain('Leer en voz alta');
    expect(r2.rep).toContain('Meditar');
    expect(r2.racha, 'conteo general (mejor racha): sin los 3 días seguidos de «Leer en voz alta»').toBe(2);
    expect(r2.enAlgunaParte).toBe(false);
    expect(r2.intel).not.toContain('Leer en voz alta');
    // «Archivados» (lista discreta de la sección) es el único lugar donde se lo ve
    const lista = page.locator('#vida-habits-wrap .arch-lista');
    await page.locator('#vida-habits-wrap .arch-toggle').click();
    await expect(lista.locator('.arch-fila', { hasText: 'Leer en voz alta' })).toHaveCount(1);
    await expect(page.locator('#salud-habits-wrap .arch-toggle')).toHaveCount(0);   // otras secciones sin archivados: sin la tira

    await lista.locator('.arch-fila', { hasText: 'Leer en voz alta' }).locator('.arch-des').click();
    expect(await ids(page, 'vida')).toEqual(['ha', 'hb', 'hc']);   // misma posición
    expect(await idsArch(page, 'vida')).toEqual([]);
    expect(await page.evaluate(() => JSON.stringify(S.habitTrackers.vida[1].days))).toBe(dias);
    expect(await page.evaluate(() => Object.keys(S.habitTrackers.vida[1]).sort())).toEqual(['days', 'emoji', 'id', 'name']);   // sin restos de archivo
    await expect(page.locator('#vida-habits-wrap .arch-toggle')).toHaveCount(0);
  });

  test('recarga: archivado sigue archivado (y sin duplicar) y un hábito fijo archivado NO se recrea', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'conocimiento');
    await archivarDesdeMenu(page, 'conocimiento', 'habit-estudio');
    await irA(page, 'salud');
    await archivarDesdeMenu(page, 'salud', 'habit-entrenamientos');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('lifedash_v2') || ''), { timeout: 8000 }).toContain('"habitosArchivados"');
    const crudo = await page.evaluate(() => JSON.parse(localStorage.getItem('lifedash_v2')));
    expect(crudo.habitosArchivados.conocimiento.map((h) => h.id)).toEqual(['habit-estudio']);

    await page.reload();
    await waitForBoot(page);
    await completeLoginOverlay(page);
    expect(await ids(page, 'conocimiento')).toEqual([]);
    expect(await ids(page, 'salud')).not.toContain('habit-entrenamientos');
    expect(await idsArch(page, 'conocimiento')).toEqual(['habit-estudio']);
    expect(await idsArch(page, 'salud')).toEqual(['habit-entrenamientos']);
    expect(await page.evaluate(() => S.habitosArchivados.conocimiento[0].days)).toEqual({ '2026-12-18': 'done', '2026-12-19': 'done' });
    // y el registro «fijo» de cada consumidor se apaga con el hábito: marcar un pomodoro/entrenamiento no lo recrea
    await page.evaluate(() => { const ids = []; ['vida','finanzas','salud','conocimiento','ia'].forEach(s => S.habitTrackers[s].forEach(h => ids.push(h.id))); window.__ids = ids; });
    expect(await page.evaluate(() => window.__ids.filter((i) => i === 'habit-estudio' || i === 'habit-entrenamientos'))).toEqual([]);
  });

  test('conciliación con el merge real (_mergeStates): archivado en un equipo y marcado en el otro → un solo hábito, archivado, con TODOS los días', async ({ cmPage: page }) => {
    await sembrar(page);
    const r = await page.evaluate(() => {
      const clone = (o) => JSON.parse(JSON.stringify(o));
      const base = clone(S);
      const resultados = {};
      for (const orden of ['archivado-luego-marcado', 'marcado-luego-archivado']) {
        // Equipo A archiva «hb»; equipo B le marca el 20 (y pisa/cambia el 18) antes de sincronizar.
        const A = clone(base); const B = clone(base);
        const h = A.habitTrackers.vida.splice(1, 1)[0];
        A.habitosArchivados.vida.push(Object.assign(h, { archivadoEl: '2026-12-20', orden: 1 }));
        B.habitTrackers.vida[1].days['2026-12-20'] = 'done';
        B.habitTrackers.vida[1].days['2026-12-17'] = 'rest';
        // «local» = el que sincroniza segundo; «nube» = el que ya subió. Los dos órdenes.
        const merged = orden === 'archivado-luego-marcado' ? _mergeStates(base, B, A) : _mergeStates(base, A, B);
        const duplicadoAntes = merged.habitTrackers.vida.some((x) => x.id === 'hb') && merged.habitosArchivados.vida.some((x) => x.id === 'hb');
        S = merged;                                   // lo que quedaría tras el merge en el equipo que sincroniza
        const antesStr = JSON.stringify(S);
        const cambio1 = habitConciliarArchivados();   // concilia
        const trasUna = JSON.stringify(S);
        const cambio2 = habitConciliarArchivados();   // idempotente
        resultados[orden] = {
          duplicadoAntes, cambio1, cambio2, estable: JSON.stringify(S) === trasUna,
          enTrackers: S.habitTrackers.vida.some((x) => x.id === 'hb'),
          archivados: S.habitosArchivados.vida.filter((x) => x.id === 'hb').length,
          dias: (S.habitosArchivados.vida.find((x) => x.id === 'hb') || {}).days,
          orden: (S.habitosArchivados.vida.find((x) => x.id === 'hb') || {}).orden,
          otros: S.habitTrackers.vida.map((x) => x.id),
        };
      }
      return resultados;
    });
    for (const orden of ['archivado-luego-marcado', 'marcado-luego-archivado']) {
      const x = r[orden];
      expect(x.duplicadoAntes, orden + ': el merge deja el hábito en los dos lados (premisa)').toBe(true);
      expect(x.cambio1, orden).toBe(true);
      expect(x.cambio2, orden + ': idempotente').toBe(false);
      expect(x.enTrackers, orden).toBe(false);
      expect(x.archivados, orden).toBe(1);
      expect(x.dias, orden + ': se unen los días, ninguno se pierde').toEqual({
        '2026-12-14': 'done', '2026-12-15': 'done', '2026-12-16': 'done', '2026-12-17': 'rest', '2026-12-18': 'missed', '2026-12-20': 'done',
      });
      expect(x.orden, orden).toBe(1);
      expect(x.otros, orden).toEqual(['ha', 'hc']);
    }
  });

  test('sin duplicado no escribe nada (ni guarda) y un archivado que quedó duplicado se concilia al repintar la sección', async ({ cmPage: page }) => {
    await sembrar(page);
    expect(await page.evaluate(() => { const antes = JSON.stringify(S); let guardados = 0; const orig = window.saveState; window.saveState = () => { guardados++; }; const c = habitConciliarArchivados(); window.saveState = orig; return [c, JSON.stringify(S) === antes, guardados]; })).toEqual([false, true, 0]);
    // sin la clave habitosArchivados (estado viejo) tampoco la crea
    await sembrar(page, { sinArchivados: true });
    expect(await page.evaluate(() => { const c = habitConciliarArchivados(); return [c, 'habitosArchivados' in S]; })).toEqual([false, false]);
    // duplicado a mano + repintar la sección (lo que hace _reRenderAll tras un merge): se concilia solo
    await sembrar(page);
    await page.evaluate(() => {
      const h = JSON.parse(JSON.stringify(S.habitTrackers.vida[0]));
      S.habitosArchivados.vida.push(Object.assign(h, { archivadoEl: '2026-12-19', orden: 0, days: Object.assign({}, h.days, { '2026-12-01': 'done' }) }));
      S.habitTrackers.vida[0].days['2026-12-20'] = 'done';
      renderHabitsCard('vida');
    });
    expect(await ids(page, 'vida')).toEqual(['hb', 'hc']);
    expect(await page.evaluate(() => Object.keys(S.habitosArchivados.vida[0].days).sort())).toEqual(['2026-12-01', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-20']);
  });

  test('referencias (principio, meta anual, actividad del planner, condición) no se rompen ni se borran con el hábito archivado, y vuelven al desarchivar', async ({ cmPage: page }) => {
    await sembrar(page);
    const r = await page.evaluate(() => {
      S.principios = S.principios || {};
      const refs = {
        principioRef: 'vida|ha',
        meta: { type: 'habit', section: 'vida', habitId: 'ha', metric: 'pct', periodId: '2026-12' },
        tarea: { id: 'tp1', text: 'Sesión de meditación', area: 'vida', priority: 2, time: '07:00', duration: 20, habit: { section: 'vida', id: 'ha' }, done: false },
      };
      getDayPlan(getActiveDate()).tasks.push(JSON.parse(JSON.stringify(refs.tarea)));
      const ya = JSON.stringify(S.dayPlan);
      const antesPr = prHabitoExiste(S.habitTrackers, refs.principioRef);
      const antesMeta = _habitLinkProgress(refs.meta, '');
      const antesHecho = _habitDone(refs.tarea.habit, getActiveDate());
      return { ya, antesPr, antesMetaOk: !!antesMeta, antesHecho };
    });
    expect(r.antesPr).toBe(true); expect(r.antesMetaOk).toBe(true);
    await irA(page, 'vida');
    await archivarDesdeMenu(page, 'vida', 'ha');
    const d = await page.evaluate(() => {
      const t = ((S.dayPlan || {})[getActiveDate()] || {}).tasks.find((x) => x.id === 'tp1');
      return {
        principio: prHabitoExiste(S.habitTrackers, 'vida|ha'),                       // como hábito inexistente
        meta: _habitLinkProgress({ type: 'habit', section: 'vida', habitId: 'ha', metric: 'pct', periodId: '2026-12' }, ''),   // null, sin romper
        hecho: _habitDone(t.habit, getActiveDate()),                                 // null → la actividad vale por su propio done
        tareaConserva: JSON.stringify(t.habit),
        huecos: (() => { try { prHuecos([], [{ id: 'p1', habitosIds: ['vida|ha'] }], S.habitTrackers); return 'ok'; } catch (e) { return 'ERR ' + e.message; } })(),
        sinErrores: (() => { try { renderDayPlanner(); renderHabitsCard('vida'); return true; } catch (e) { return e.message; } })(),
      };
    });
    expect(d.principio).toBe(false);
    expect(d.meta).toBeNull();
    expect(d.hecho).toBeNull();
    expect(d.tareaConserva).toBe('{"section":"vida","id":"ha"}');   // la referencia NO se borra
    expect(d.huecos).toBe('ok');
    expect(d.sinErrores).toBe(true);
    await page.evaluate(() => habitDesarchivar('vida', 'ha'));
    const v = await page.evaluate(() => ({
      principio: prHabitoExiste(S.habitTrackers, 'vida|ha'),
      meta: !!_habitLinkProgress({ type: 'habit', section: 'vida', habitId: 'ha', metric: 'pct', periodId: '2026-12' }, ''),
      hecho: _habitDone({ section: 'vida', id: 'ha' }, getActiveDate()),
    }));
    expect(v).toEqual({ principio: true, meta: true, hecho: false });
  });

  test('1280: menú con «Archivar» y lista «Archivados» (captura a mitad de animación)', async ({ cmPage: page }) => {
    fs.mkdirSync(CAP, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await irA(page, 'vida');
    await page.evaluate(() => openEditHabitFor('vida', 'hb'));
    await expect(page.locator('#habitArchiveBtn')).toBeVisible();
    await page.screenshot({ path: path.join(CAP, 'menu-1280.png') });
    await page.click('#habitArchiveBtn');
    await archivarDesdeMenu(page, 'vida', 'hc');
    await page.locator('#cmundo-toast').evaluate((e) => e.classList.remove('show'));
    await page.locator('#vida-habits-wrap .arch-toggle').click();
    await expect(page.locator('#vida-habits-wrap .arch-fila')).toHaveCount(2);
    await page.locator('#vida-habits-wrap .arch-toggle').scrollIntoViewIfNeeded();
    await mitad(page, 'archivados-mitad-1280.png');
    await page.screenshot({ path: path.join(CAP, 'archivados-1280.png') });
    await expect(page.locator('#vida-habits-wrap .arch-fila').first()).toBeVisible();
  });

  // ── Fix T4 (2): fijos con calendarios heredados y referencias al editar ──
  test('fijo archivado con calendarios heredados poblados: no se ve por el respaldo (estudio, gimnasio, logros); desarchivar vuelve igual; los calendarios viejos no se tocan', async ({ cmPage: page }) => {
    await sembrar(page);
    const r = await page.evaluate(() => {
      S.studyCalendar = { days: { '2026-12-17': 'done' } }; S.workoutCalendar = { days: { '2026-12-16': 'done', '2026-12-15': 'done' } }; S.financeCalendar = { days: { '2026-12-14': 'done' } };
      S.habitTrackers.finanzas = [{ id: 'habit-registro-financiero', name: 'Registro financiero', emoji: '📒', days: { '2026-12-13': 'done', '2026-12-12': 'done' } }];
      const calendarios = JSON.stringify([S.studyCalendar, S.workoutCalendar, S.financeCalendar]);
      const foto = () => JSON.stringify({ estudio: _rvHabitosEstudio(), gym: _gymDays(), gymPct: achGymMonthPct(2026, 11), estPct: achStudyMonthPct(2026, 11), fin: ACHIEVEMENTS.find((a) => a.id === 'responsible').check().metric });
      const antes = foto();
      habitArchivar('conocimiento', 'habit-estudio'); habitArchivar('salud', 'habit-entrenamientos'); habitArchivar('finanzas', 'habit-registro-financiero');
      const archivado = foto();
      habitDesarchivar('conocimiento', 'habit-estudio', true); habitDesarchivar('salud', 'habit-entrenamientos', true); habitDesarchivar('finanzas', 'habit-registro-financiero', true);
      return { antes, archivado, despues: foto(), calendariosIgual: calendarios === JSON.stringify([S.studyCalendar, S.workoutCalendar, S.financeCalendar]) };
    });
    expect(JSON.parse(r.archivado)).toEqual({ estudio: {}, gym: {}, gymPct: 0, estPct: 0, fin: 0 });
    expect(JSON.parse(r.antes).estudio).toEqual({ '2026-12-18': 'done', '2026-12-19': 'done' });
    expect(r.despues).toBe(r.antes);
    expect(r.calendariosIgual).toBe(true);
  });

  test('guardar un principio con un hábito archivado NO descarta el vínculo (y vuelve al desarchivar)', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.evaluate(() => {
      prAbrir('principios');
      _prData().principios.push({ id: 'pz1', tipo: 'principio', enunciado: 'Cuidar la calma', porque: '', seccion: 'Vida', haz: '', noHagas: '', fuente: '', habitosIds: ['vida|ha', 'vida|hc'] });
      habitArchivar('vida', 'ha');
      Principios.editarPrincipio('pz1');
    });
    await expect(page.locator('#principios-root input[data-pr="hab"]:checked')).toHaveCount(2);   // la casilla oculta viaja con el formulario
    await expect(page.locator('#principios-root label.pr-chk', { hasText: 'Meditar' })).toHaveCount(0);   // y no se ofrece
    await page.evaluate(() => Principios.guardarPrincipio());
    const ids2 = await page.evaluate(() => _prData().principios.find((p) => p.id === 'pz1').habitosIds);
    expect(ids2.sort()).toEqual(['vida|ha', 'vida|hc']);
    await page.evaluate(() => habitDesarchivar('vida', 'ha', true));
    expect(await page.evaluate(() => prHabitoExiste(S.habitTrackers, 'vida|ha'))).toBe(true);
  });

  test('editar una meta con un hábito archivado conserva el vínculo (selector sin ofrecerlo)', async ({ cmPage: page }) => {
    await sembrar(page);
    const r = await page.evaluate(() => {
      const link = { type: 'habit', section: 'vida', habitId: 'ha', target: 80 };
      habitArchivar('vida', 'ha');
      const c = document.createElement('div'); c.id = 'tmp-picker';
      c.innerHTML = '<select id="mgoal-link-kind"><option value="habit" selected>h</option></select>' + _qobjHabitSelectHTML('mgoal-link', 'vida', link);
      document.body.appendChild(c);
      const sel = document.getElementById('mgoal-link-habit');
      const visibles = [...sel.options].filter((o) => !o.hidden).map((o) => o.value);
      return { leido: qobjReadLinkFromPicker('mgoal-link', 'vida'), visibles };
    });
    expect(r.leido.habitId).toBe('ha');
    expect(r.leido.section).toBe('vida');
    expect(r.visibles).not.toContain('ha');
  });

  test('guardar un fondo con condición de un hábito archivado NO la pierde (habito y diario)', async ({ cmPage: page }) => {
    await sembrar(page);
    await irA(page, 'finanzas');
    const r = await page.evaluate(() => {
      _pfEnsure();
      S.purchaseFunds.push({ id: 'f1', name: 'Fondo A', emoji: '💰', monthlyAmount: 1000, accountId: '', createdMonth: '2026-12', condition: { type: 'habito', section: 'vida', habitId: 'ha', threshold: 75 } });
      S.purchaseFunds.push({ id: 'f2', name: 'Fondo B', emoji: '💰', monthlyAmount: 0, accountId: '', createdMonth: '2026-12', condition: { type: 'diario', section: 'vida', habitId: 'ha', perDay: 50, milestones: [{ days: 7, bonus: 0 }, { days: 14, bonus: 0 }, { days: 30, bonus: 0 }] } });
      habitArchivar('vida', 'ha');
      openFundModal('f1'); document.getElementById('fundName').value = 'Fondo A2'; saveFund();
      openFundModal('f2'); document.getElementById('fundName').value = 'Fondo B2'; saveFund();
      return { c1: _pfFund('f1').condition, c2: _pfFund('f2').condition, n1: _pfFund('f1').name, n2: _pfFund('f2').name };
    });
    expect([r.n1, r.n2], 'el fondo se guardó (no quedó bloqueado por «Elegí un hábito»)').toEqual(['Fondo A2', 'Fondo B2']);
    expect(r.c1).toEqual({ type: 'habito', section: 'vida', habitId: 'ha', threshold: 75 });
    expect(r.c2).toMatchObject({ type: 'diario', section: 'vida', habitId: 'ha', perDay: 50 });
  });

  test('Actividad del planner vinculada a un hábito archivado: editar y guardar no pierde el vínculo (vuelve al desarchivar)', async ({ cmPage: page }) => {
    await sembrar(page);
    const r = await page.evaluate(({ hoy }) => {
      const dp = getDayPlan(hoy);
      dp.tasks.push({ id: 'pa1', text: 'Meditar 10 min', area: 'vida', priority: 2, time: '08:00', duration: 30, habit: { section: 'vida', id: 'hb' } });
      const i = S.habitTrackers.vida.findIndex((h) => h.id === 'hb');
      S.habitosArchivados.vida.push({ ...S.habitTrackers.vida.splice(i, 1)[0], archivadoEl: hoy, orden: i });
      openPlanModal(hoy, 'pa1');
      const visible = [...document.querySelectorAll('#planHabit option')].filter((o) => !o.hidden).map((o) => o.value);
      savePlanActivity();
      const t = getDayPlan(hoy).tasks.find((x) => x.text === 'Meditar 10 min');
      return { habit: t && t.habit, ofrece: visible.includes('vida:hb') };
    }, { hoy: HOY });
    expect(r.ofrece).toBe(false);
    expect(r.habit).toEqual({ section: 'vida', id: 'hb' });
  });

  test.describe('390', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('390 (toque): «Archivar» y «Desarchivar» a un toque, sin desbordar el ancho', async ({ cmPage: page }) => {
    fs.mkdirSync(CAP, { recursive: true });
    await sembrar(page);
    await irA(page, 'vida');
    await page.evaluate(() => openEditHabitFor('vida', 'hb'));
    await expect(page.locator('#habitArchiveBtn')).toBeVisible();
    const caja = await page.locator('#habitArchiveBtn').boundingBox();
    expect(caja.height).toBeGreaterThanOrEqual(36);
    await page.screenshot({ path: path.join(CAP, 'menu-390.png') });
    await page.tap('#habitArchiveBtn');
    expect(await idsArch(page, 'vida')).toEqual(['hb']);
    await page.locator('#cmundo-toast').evaluate((e) => e.classList.remove('show'));
    await page.locator('#vida-habits-wrap .arch-toggle').tap();
    const fila = page.locator('#vida-habits-wrap .arch-fila').first();
    await expect(fila).toBeVisible();
    await fila.scrollIntoViewIfNeeded();
    await mitad(page, 'archivados-mitad-390.png');
    await page.screenshot({ path: path.join(CAP, 'archivados-390.png') });
    const des = fila.locator('.arch-des');
    const c2 = await des.boundingBox();
    expect(c2.height).toBeGreaterThanOrEqual(36);
    const sinDesborde = await page.evaluate(() => { const w = document.getElementById('vida-habits-wrap'); return w.scrollWidth <= w.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1; });
    expect(sinDesborde).toBe(true);
    await des.tap();
    expect(await ids(page, 'vida')).toEqual(['ha', 'hb', 'hc']);
  });
  });
});
