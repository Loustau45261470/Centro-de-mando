// Metas del año con VARIAS mediciones (g.links), cada una con su mínimo. Cubre el cálculo (tasa de días habilitados, veces por semana, materias elegidas),
// las cuatro presentaciones (card, Brújula, Mapa del año, Cierre), el editor y la compatibilidad con la meta vieja (g.link). Datos inventados.
// Reloj fijo: miércoles 1 de julio de 2026 = día 182 de 365 (181 días ya pasados + hoy), salvo donde cada test dice otra fecha.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');

const SHOTS = path.join(__dirname, '..', '.foreman', 'scratch', 'metas-multi');
const D = (y, m, d) => new Date(y, m - 1, d, 12, 0);
const HOY = D(2026, 7, 1);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);
const dia = (anio, n) => new Date(Date.UTC(anio, 0, 1 + n)).toISOString().slice(0, 10);   // n = 0 → 1 de enero

// Las tres mediciones de la maqueta: hábito «Gym» 80 % de los días, dormir 7 h el 50 % de los días y pesas 2 veces por semana (hábito propio: los días de gym son los días con el hábito marcado).
const ATLETA = () => meta('a1', 'Ser atleta', 'salud', { links: [
  { id: 'm1', type: 'habit', section: 'salud', habitId: 'hg', target: 80 },
  { id: 'm2', type: 'sleep', metric: 'hours_min', horas: 7, target: 50 },
  { id: 'm3', type: 'habit', section: 'salud', habitId: 'hp', metric: 'semana', target: 2 },
], link: { type: 'habit', section: 'salud', habitId: 'hg', target: 80 } });

async function sembrar(page, { hoy = HOY, metas = [], tab = 'salud', periodo = 't3-2026', setup = null } = {}) {
  await page.clock.setFixedTime(hoy);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await page.evaluate((t) => switchTab(t, document.querySelector(`.nav-btn[data-tab="${t}"]`)), tab);   // antes de sembrar: abrir la pestaña crea rutinas de ejemplo
  await page.evaluate(({ metas, periodo, setup }) => {
    const anio = periodo.slice(3);
    S.annualGoals = { [anio]: metas };
    S.annualClosings = {};
    S.quarterlyObjectives = { activePeriod: periodo, periods: [{ id: periodo, label: periodo, flat: false, note: null, objectives: [] }] };
    S.routineLog = {}; S.transactions = []; S.sleepLog = {}; S.lawProgress = { years: [] };
    S.habitTrackers = { salud: [{ id: 'hg', name: 'Gym', emoji: '🏋', days: {} }, { id: 'hp', name: 'Pesas', emoji: '💪', days: {} }], vida: [], conocimiento: [], ia: [], finanzas: [] };
    if (setup) (0, eval)('(' + setup + ')')();
    saveState();
  }, { metas, periodo, setup: setup ? String(setup) : null });
  await page.evaluate(() => { Object.keys(_qobjActiveMonth).forEach((k) => delete _qobjActiveMonth[k]); renderQuarterlyObjectives(); });
  await page.locator(`#qobj-wrap-${tab} .qobj-month-tab`, { hasText: 'Año' }).click();   // las metas del año viven en la vista «Año» de la card
}
const bloque = (page, tab = 'salud') => page.locator(`#qobj-wrap-${tab} .ma-annual`);
const calc = (page, anio, id) => page.evaluate(({ anio, id }) => { const g = getAnnualGoals(anio).find(x => x.id === id); return JSON.parse(JSON.stringify(annualGoalProgress(anio, g), (k, v) => (k === 'link' || k === 'p' || k === 'rt' ? undefined : v))); }, { anio, id });
const tasa = (page, link, pid = 'y-2026') => page.evaluate(({ link, pid }) => _annTasaDe(link, pid, ''), { link, pid });
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Los números exactos de la maqueta (136 de 160, 62 de 150, 44 en 26 semanas) con las tasas fijadas: lo que se prueba es la cuenta y lo que se dibuja.
function datosMaqueta() {
  window._annTasaDe = (link) => link.type === 'habit' ? { c: 136, h: 160 } : { c: 62, h: 150 };
  const days = {}; for (let i = 0; i < 44; i++) days[new Date(Date.UTC(2026, 0, 1 + i * 4)).toISOString().slice(0, 10)] = 'done';   // 44 días de pesas marcados en 26 semanas
  S.habitTrackers.salud[1].days = days;
}

test.describe('metas del año con varias mediciones: cálculo', () => {
  test('ejemplos de la maqueta: gym 85% vs 80 → 100, dormir 41,3% vs 50 → 83, pesas 1,69 vs 2 → 85, promedio 89 y «26 días seguidos»', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { metas: [ATLETA()], setup: datosMaqueta });
    const a = await calc(cmPage, '2026', 'a1');
    expect(a.meds.map((m) => Math.round(m.prog * 100) / 100)).toEqual([100, 82.67, 84.62]);
    expect(a.meds.map((m) => m.ok)).toEqual([true, false, false]);
    expect(a.pct).toBe(89);
    expect(a.bajo).toBe(2);
    expect(a.estado).toBe('curso');
    expect(a.tag).toBe('En curso · 2 bajo el mínimo');
    expect(a.meds[1].seguidos).toContain('26 días seguidos cumplidos para volver al 50%');   // (62+26)/(150+26) = 50 %
    expect(a.meds[0].seguidos).toBe('');
    const b = bloque(cmPage);
    await expect(b).toHaveClass(/ma-multi/);
    await expect(b.locator('.ma-mtt b')).toHaveText('Ser atleta');
    await expect(b.locator('.ma-hero b')).toHaveText('89%');
    await expect(b.locator('.ma-est')).toHaveText('En curso · 2 bajo el mínimo');
    const filas = b.locator('.ma-med');
    await expect(filas).toHaveCount(3);
    await expect(filas.locator('.ma-rt span')).toHaveText(['100%', '83%', '85%']);
    await expect(filas.locator('.ma-rt b')).toHaveText(['🏋 Gym · 80% de los días', 'Dormir 7 h o más · 50% de los días', '💪 Pesas · 2 veces por semana']);
    await expect(filas.nth(0).locator('.ma-why')).toHaveText('85% de los días (136 de 160) · mínimo 80%');
    await expect(filas.nth(1).locator('.ma-why').first()).toHaveText('41% de los días (62 de 150) · mínimo 50%');
    await expect(filas.nth(2).locator('.ma-why')).toHaveText('1,7 por semana (44 en 26 sem.) · mínimo 2');
    await expect(filas.nth(2).locator('.ma-st span').last()).toHaveText('barra 0–3 por sem.');
    // la raya blanca fija en el mínimo; la barra es la tasa de hoy; verde arriba, rojo abajo
    const barra = (i) => filas.nth(i).locator('.ma-bar').evaluate((e) => ({ w: parseFloat(e.querySelector('u').style.width), q: parseFloat(e.querySelector('q').style.left), c: e.style.getPropertyValue('--a') }));
    expect(await barra(0)).toMatchObject({ q: 80, c: 'var(--ok)' });
    expect((await barra(0)).w).toBeCloseTo(85, 1);
    expect(await barra(1)).toMatchObject({ q: 50, c: 'var(--danger)' });
    expect((await barra(1)).w).toBeCloseTo(41.33, 1);
    expect((await barra(2)).q).toBeCloseTo(66.67, 1);
    await expect(filas.locator('.ma-bar > em')).toHaveCount(0);      // las tasas no llevan «dónde deberías ir hoy»
    await expect(filas.nth(1).locator('.ma-why.at')).toContainText('necesitás 26 días seguidos cumplidos para volver al 50%');
    await expect(b.locator('.ma-med.late')).toHaveCount(2);
    await expect(b.locator('.ma-note')).toContainText('Se cumple solo si las 3 llegan a su mínimo');
    expect(consoleErrors).toEqual([]);
  });

  test('«N días seguidos» solo cuando es cálculo exacto: no sale si el mínimo es 100% ni si no alcanza lo que queda del año', async ({ cmPage }) => {
    await sembrar(cmPage, { hoy: D(2026, 12, 20), metas: [meta('a2', 'Dormir', 'salud', { links: [{ id: 'z1', type: 'sleep', metric: 'hours_min', horas: 7, target: 50 }, { id: 'z2', type: 'sleep', metric: 'hours_min', horas: 7, target: 100 }] })],
      setup: () => { window._annTasaDe = (l) => ({ c: 62, h: 150 }); } });
    const a = await calc(cmPage, '2026', 'a2');
    expect(a.meds[0].seguidos).toBe('');   // faltan 26 días y quedan 11: no se promete
    expect(a.meds[1].seguidos).toBe('');   // mínimo 100%: nunca se llega «volviendo»
  });

  test('hábito: los descansos no cuentan y hoy sin registro no cuenta (136 de 160 con 21 descansos)', async ({ cmPage }) => {
    const link = { type: 'habit', section: 'salud', habitId: 'hg', target: 80 };
    await sembrar(cmPage, { metas: [], setup: () => {
      const days = {};
      for (let i = 0; i < 181; i++) { const f = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10); days[f] = i < 21 ? 'rest' : i < 157 ? 'done' : undefined; }   // 21 descansos, 136 hechos, 24 sin hacer
      Object.keys(days).forEach((k) => days[k] === undefined && delete days[k]);
      S.habitTrackers.salud[0].days = days;
    } });
    expect(await tasa(cmPage, link)).toEqual({ c: 136, h: 160 });
    await cmPage.evaluate(() => { S.habitTrackers.salud[0].days['2026-07-01'] = 'done'; });   // hoy con registro → cuenta
    expect(await tasa(cmPage, link)).toEqual({ c: 137, h: 161 });
    await cmPage.evaluate(() => { S.habitTrackers.salud[0].days['2026-07-01'] = 'rest'; });   // hoy de descanso → no cuenta
    expect(await tasa(cmPage, link)).toEqual({ c: 136, h: 160 });
  });

  test('sueño: hoy sin registro no cuenta y con registro sí; un día sin registro antes de hoy cuenta como no cumplido', async ({ cmPage }) => {
    const link = { type: 'sleep', metric: 'hours_min', horas: 7, target: 50 };
    await sembrar(cmPage, { metas: [], setup: () => { for (let i = 0; i < 10; i++) S.sleepLog[new Date(Date.UTC(2026, 5, 20 + i)).toISOString().slice(0, 10)] = { bedtime: '23:00', waketime: '07:00' }; } });   // 20 al 29/6: 8 h
    expect(await tasa(cmPage, link)).toEqual({ c: 10, h: 181 });
    await cmPage.evaluate(() => { S.sleepLog['2026-07-01'] = { bedtime: '23:00', waketime: '05:00' }; });   // hoy: 6 h → cuenta como día, no cumple
    expect(await tasa(cmPage, link)).toEqual({ c: 10, h: 182 });
  });

  test('los días de gym son los del HÁBITO marcado: ni el plan de entreno ni las sesiones de rutinas cuentan; una medición gym vieja de días/semana pide elegir el hábito', async ({ cmPage }) => {
    const link = { type: 'habit', section: 'salud', habitId: 'hp', target: 60 };
    await sembrar(cmPage, { metas: [], setup: () => {
      const item = (u) => ({ [u]: { uid: u, o: 0, franja: 'manana', tipo: 'rutina', id: 'r1' } });
      S.planEntreno = { fijo: { 0: item('u0'), 2: item('u2'), 4: item('u4') }, semanas: {}, corridas: {}, pendientes: {} };
      S.routineLog = { r1: Array.from({ length: 80 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10) })) };   // 80 sesiones: no cuentan
      const days = {};
      for (let i = 0; i < 10; i++) days[new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10)] = 'done';
      for (let i = 10; i < 14; i++) days[new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10)] = 'rest';   // 4 descansos: no cuentan
      S.habitTrackers.salud[1].days = days;
    } });
    expect(await tasa(cmPage, link)).toEqual({ c: 10, h: 26 });   // el hábito cuenta desde su primer registro (1/6; dab77f3, ALTA-1): 30 días de junio − 4 descansos; lo anterior es descanso virtual y hoy sin registro no cuenta
    // gym viejo (plan/sesiones): ya no se calcula, dice qué hacer y nunca cuenta como cumplido
    const v = await cmPage.evaluate(() => ['dias', 'semana'].map((metric) => { const m = _annMedicion('2026', { id: 'z', type: 'gym', metric, target: 60 }, 'x'); return [m.sinDatos, m.ok, m.linea]; }));
    expect(v).toEqual([[true, false, 'Elegí el hábito: editá la meta'], [true, false, 'Elegí el hábito: editá la meta']]);
  });

  test('veces por semana: semanas = días transcurridos ÷ 7 con piso de 1 semana; año bisiesto cerrado = 366 días', async ({ cmPage }) => {
    const med = (id) => cmPage.evaluate((id) => { const g = getAnnualGoals('2026').find(x => x.id === id) || getAnnualGoals('2028').find(x => x.id === id); return JSON.parse(JSON.stringify(_annMedicion(g.id === 'b3' ? '2028' : '2026', g.links[0], g.text), (k, v) => (k === 'link' ? undefined : v))); }, id);
    const sem2 = [{ id: 'q1', type: 'habit', section: 'salud', habitId: 'hp', metric: 'semana', target: 2 }];
    // 3 de enero: 3 días → piso de 1 semana; 2 días = 2 por semana → llega
    await sembrar(cmPage, { hoy: D(2026, 1, 3), metas: [meta('b1', 'x', 'salud', { links: sem2 })], setup: () => { S.habitTrackers.salud[1].days = { '2026-01-01': 'done', '2026-01-02': 'done' }; } });
    expect((await med('b1')).ritmo).toBe(2); expect((await med('b1')).ok).toBe(true);
    // 15 de enero: 15 días = 2,14 semanas; 4 días = 1,87 por semana → no llega
    await cmPage.clock.setFixedTime(D(2026, 1, 15));
    await cmPage.evaluate(() => { S.habitTrackers.salud[1].days = { '2026-01-01': 'done', '2026-01-02': 'done', '2026-01-03': 'done', '2026-01-04': 'done' }; });
    const m15 = await med('b1');
    expect(m15.ritmo).toBeCloseTo(4 / (15 / 7), 5); expect(m15.ok).toBe(false); expect(m15.bajo).toBe(true);
    // 2028 bisiesto, cerrado (hoy = 10/1/2029): 366 días = 52,29 semanas → 105 días marcados llegan a 2 por semana, 104 no
    await cmPage.evaluate(() => { S.annualGoals['2028'] = [{ id: 'b3', text: 'y', area: 'salud', why: '', link: null, done: false, milestones: [], links: [{ id: 'q3', type: 'habit', section: 'salud', habitId: 'hp', metric: 'semana', target: 2 }] }]; });
    await cmPage.clock.setFixedTime(D(2029, 1, 10));
    expect(await cmPage.evaluate(() => _annDiasDe(_qobjRange('y-2028')).length)).toBe(366);
    expect(await cmPage.evaluate(() => _annDiasDe(_qobjRange('y-2026')).length)).toBe(365);
    const sesiones = (n) => cmPage.evaluate((n) => { const d = {}; for (let i = 0; i < n; i++) d[new Date(Date.UTC(2028, 0, 1 + (i * 3) % 360)).toISOString().slice(0, 10)] = 'done'; S.habitTrackers.salud[1].days = d; }, n);
    await sesiones(105); let m = await med('b3'); expect(m.ritmo).toBeCloseTo(105 / (366 / 7), 5); expect(m.ok).toBe(true);
    await sesiones(104); m = await med('b3'); expect(m.ritmo).toBeCloseTo(104 / (366 / 7), 5); expect(m.ok).toBe(false);
    // un año que no empezó: nada que medir, nada en rojo
    await cmPage.evaluate(() => { S.annualGoals['2030'] = [{ id: 'b4', text: 'z', area: 'salud', why: '', link: null, done: false, milestones: [], links: [{ id: 'q4', type: 'habit', section: 'salud', habitId: 'hp', metric: 'semana', target: 2 }] }]; });
    const f = await cmPage.evaluate(() => { const m = _annMedicion('2030', getAnnualGoals('2030')[0].links[0], 'z'); return { prog: m.prog, bajo: m.bajo, ok: m.ok }; });
    expect(f).toEqual({ prog: 0, bajo: false, ok: false });
  });

  test('materias elegidas: 7 de 8 aprobadas; una aprobada con fecha del año siguiente no cuenta; se eligen por id', async ({ cmPage, consoleErrors }) => {
    const subs = (extra) => Array.from({ length: 8 }, (_, i) => Object.assign({ id: 's' + i, name: 'Materia ' + i, done: i < 7, doneAt: i < 7 ? '2026-0' + (i + 1) + '-10' : undefined }, extra && extra[i]));
    const g = meta('c1', 'Aprobar 8 materias', 'conocimiento', { links: [{ id: 'k1', type: 'law', modo: 'elegidas', subjects: Array.from({ length: 8 }, (_, i) => ({ yearId: 'y1', subId: 's' + i })) }] });
    g.link = { type: 'law', modo: 'elegidas', subjects: g.links[0].subjects };
    await sembrar(cmPage, { tab: 'conocimiento', metas: [g], setup: () => { S.lawProgress = { years: [{ id: 'y1', label: 'Año 1', subjects: Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, name: 'Materia ' + i, done: i < 7, doneAt: i < 7 ? '2026-0' + (i + 1) + '-10' : undefined })) }] }; } });
    const a = await calc(cmPage, '2026', 'c1');
    expect(a.conteo).toBe('7 / 8'); expect(a.pct).toBe(88); expect(a.ok).toBe(false);
    const b = bloque(cmPage, 'conocimiento');
    await expect(b.locator('.ma-hero b')).toHaveText('7 / 8');
    await expect(b.locator('.ma-est')).toHaveText('Vas al día');
    await expect(b.locator('.ma-med.solo')).toHaveCount(1);          // una sola medición que cuenta: sin título repetido
    await expect(b.locator('.ma-rt')).toHaveCount(0);
    await expect(b.locator('.ma-mat > div')).toHaveCount(8);
    await expect(b.locator('.ma-mat > .d')).toHaveCount(7);
    await expect(b.locator('.ma-mat > .p em')).toHaveText('pendiente');
    await expect(b.locator('.ma-note')).toContainText('Se cumple solo si aprobás las 8');
    // aprobada con fecha de 2027: no es del 2026
    await cmPage.evaluate(() => { S.lawProgress.years[0].subjects[6].doneAt = '2027-02-01'; });
    expect((await calc(cmPage, '2026', 'c1')).conteo).toBe('6 / 8');
    // año cerrado sin cumplir: «No conseguida · 7/8» y la que faltó marcada
    await cmPage.evaluate(() => { S.lawProgress.years[0].subjects[6].doneAt = '2026-12-10'; });
    await cmPage.clock.setFixedTime(D(2027, 1, 10));
    await cmPage.evaluate(() => renderQuarterlyObjectives());
    await expect(b.locator('.ma-est')).toHaveText('No conseguida · 7/8');
    await expect(b.locator('.ma-est')).toHaveClass(/at/);
    await expect(b.locator('.ma-mat > .x em')).toHaveText('sin aprobar');
    await expect(b.locator('.ma-st .at')).toHaveText('Quedó sin aprobar 1 materia');
    // aprobar la última la cumple
    await cmPage.evaluate(() => { const s = S.lawProgress.years[0].subjects[7]; s.done = true; s.doneAt = '2026-12-20'; renderQuarterlyObjectives(); });
    await expect(b.locator('.ma-est')).toHaveText('Cumplida');
    expect(consoleErrors).toEqual([]);
  });

  test('«Cumplida» solo si todas llegan: en el año una tasa por encima del mínimo queda «en curso»; cerrado el año, sí es cumplida', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [meta('d1', 'Solo tasa', 'salud', { links: [{ id: 'd', type: 'sleep', metric: 'hours_min', horas: 7, target: 50 }] })], setup: () => { window._annTasaDe = () => ({ c: 100, h: 150 }); } });
    let a = await calc(cmPage, '2026', 'd1');
    expect(a.ok).toBe(true); expect(a.estado).toBe('curso'); expect(a.tag).toBe('En curso · todas en el mínimo'); expect(a.done).toBe(false);
    await cmPage.clock.setFixedTime(D(2027, 1, 10));
    a = await calc(cmPage, '2026', 'd1');
    expect(a.estado).toBe('cumplida'); expect(a.tag).toBe('Cumplida');
  });

  test('meta vieja (solo g.link) y meta sin mediciones: se calculan y se dibujan como antes', async ({ cmPage }) => {
    const vieja = meta('v1', 'Entrenar 200 veces', 'salud', { link: { type: 'gym', metric: 'sesiones', target: 200 } });
    const hitos = meta('v2', 'Con hitos', 'salud', { milestones: [{ id: 'h1', text: 'Uno', date: '2026-09-01', done: true }, { id: 'h2', text: 'Dos', date: '2026-10-01', done: false }] });
    await sembrar(cmPage, { metas: [vieja, hitos], setup: () => { S.routineLog = { r: Array.from({ length: 40 }, (_, i) => ({ date: '2026-03-' + String((i % 28) + 1).padStart(2, '0') })) }; } });
    expect(await cmPage.evaluate(() => _annLinks(getAnnualGoals('2026')[0]).map((l) => l.type + ':' + l.target))).toEqual(['gym:200']);
    expect(await cmPage.evaluate(() => _annEsMulti(getAnnualGoals('2026')[0]))).toBe(false);
    const a = await calc(cmPage, '2026', 'v1');
    expect(a.multi).toBeUndefined(); expect(a.pct).toBe(20);
    await expect(cmPage.locator('#qobj-wrap-salud .ma-multi')).toHaveCount(0);
    await expect(cmPage.locator('#qobj-wrap-salud .ma-annual').nth(0).locator('.ma-mtt span')).toHaveText('40 / 200');
    await expect(cmPage.locator('#qobj-wrap-salud .ma-annual').nth(1).locator('.ma-mtt span')).toHaveText('1 / 2 hitos');
  });
});

test.describe('metas del año con varias mediciones: las otras superficies', () => {
  test('Brújula del año y anillos del Consejero: el % de la meta es el promedio y dice cuántas están bajo el mínimo', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { tab: 'vida', metas: [ATLETA(), meta('a9', 'Aprobar 8', 'conocimiento', { links: [{ id: 'kk', type: 'law', modo: 'elegidas', subjects: [{ yearId: 'y1', subId: 's0' }, { yearId: 'y1', subId: 's1' }] }] })],
      setup: () => { window._annTasaDe = (link) => link.type === 'habit' ? { c: 136, h: 160 } : { c: 62, h: 150 }; const dd = {}; for (let i = 0; i < 44; i++) dd[new Date(Date.UTC(2026, 0, 1 + i * 4)).toISOString().slice(0, 10)] = 'done'; S.habitTrackers.salud[1].days = dd; S.lawProgress = { years: [{ id: 'y1', label: 'A', subjects: [{ id: 's0', name: 'A', done: true, doneAt: '2026-03-01' }, { id: 's1', name: 'B', done: false }] }] }; } });
    const d = await cmPage.evaluate(() => { const x = annualCompassData(); return x.metas.map((m) => ({ id: m.id, ancho: m.ancho, valor: m.valor, valorB: m.valorB, estado: m.estado.txt, cls: m.estado.cls, marca: m.marca, atraso: m.atraso, delta: m.delta.txt })); });
    expect(d[0]).toMatchObject({ id: 'a1', ancho: 89, valor: '89%', valorB: '89% · 3 mediciones', estado: 'En curso · 2 bajo el mínimo', cls: 'at', marca: null, atraso: null, delta: '2 bajo el mín.' });
    expect(d[1].valor).toBe('1 / 2');       // una sola acumulada (materias elegidas): como siempre, con su marca de ritmo
    expect(d[1].marca).not.toBeNull();
    await cmPage.evaluate(() => { document.getElementById('brujula-anual').innerHTML = annualCompassHTML('barras'); });   // sin filtro: las metas de este test son de Salud/Conocimiento y la Brújula de Vida solo muestra Vida + generales
    const fila = cmPage.locator('#brujula-anual .brj-mt').first();
    await expect(fila.locator('.brj-mtt span')).toHaveText('89%');
    await expect(fila.locator('.brj-st span').first()).toHaveText('En curso · 2 bajo el mínimo');
    const anillos = await cmPage.evaluate(() => annualCompassHTML('anillos'));
    expect(anillos).toContain('89% · 3 mediciones');
    expect(anillos).toContain('2 bajo el mín.');
    expect(consoleErrors).toEqual([]);
  });

  test('Cierre del año: «No conseguida · 95%» con cuáles no llegaron; arrastrar copia las mediciones con ids nuevos', async ({ cmPage, consoleErrors }) => {
    const g = ATLETA();
    await sembrar(cmPage, { hoy: D(2027, 1, 5), metas: [g], tab: 'salud', setup: () => {
      window._annTasaDe = (l) => l.type === 'habit' ? { c: 290, h: 340 } : { c: 160, h: 340 };
      const d = {}; for (let i = 0; i < 94; i++) d[new Date(Date.UTC(2026, 0, 1 + i * 3)).toISOString().slice(0, 10)] = 'done';
      S.habitTrackers.salud[1].days = d;
    } });
    const a = await calc(cmPage, '2026', 'a1');
    expect(a.estado).toBe('no'); expect(a.pct).toBe(95); expect(a.tag).toBe('No conseguida · 95%');
    const card = cmPage.locator('#cierre-anual-salud');   // el Cierre del año es por sección: la meta es de Salud
    await expect(card).toBeVisible();
    await expect(card.locator('.cax-pan').first().locator('.cax-mrow .cax-ms-l .cax-no')).toHaveText('No conseguida · 95%');
    await expect(card.locator('.cax-fl')).toHaveText('No llegó: Dormir 7 h o más · 💪 Pesas');
    // la tarjeta de la meta del año cerrado también lo dice (período activo = T4 2026)
    await cmPage.evaluate(() => { S.quarterlyObjectives.periods[0].id = 't4-2026'; S.quarterlyObjectives.activePeriod = 't4-2026'; renderQuarterlyObjectives(); selectMonthView('salud', 'anio'); });   // la meta es de Salud y la card pedida está en otra pestaña: vista «Año» de Salud
    await expect(bloque(cmPage)).toHaveCount(1);
    await expect(bloque(cmPage).locator('.ma-est')).toHaveText('No conseguida · 95%');
    await expect(bloque(cmPage).locator('.ma-sub2')).toContainText('año cerrado · sobre todos los días habilitados del año');
    await expect(bloque(cmPage).locator('.ma-note')).toContainText('No llegaron 2 de 3: Dormir 7 h o más · 💪 Pesas');
    // arrastrar y confirmar
    await card.locator('.cax-stp button').first().click();   // el borrador pudo armarse con el reloj real, antes de sembrar: arrancar desde el paso 1
    await card.locator('.cax-btn', { hasText: 'Siguiente' }).click();   // de a uno: Balance → Arrastrar → Metas → Confirmar
    await card.locator('.cax-btn', { hasText: 'Siguiente' }).click();
    await card.locator('.cax-btn', { hasText: 'Confirmar' }).click();
    const nuevas = await cmPage.evaluate(() => getAnnualGoals('2027').filter((x) => x.fromId).map((x) => ({ fromId: x.fromId, link: x.link, links: x.links.map((l) => ({ ...l })) })));
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0].fromId).toBe('a1');
    expect(nuevas[0].links.map((l) => l.type + ':' + (l.metric || l.habitId || ''))).toEqual(['habit:hg', 'sleep:hours_min', 'habit:semana']);
    expect(nuevas[0].links.map((l) => l.id).every((id) => id && !['m1', 'm2', 'm3'].includes(id))).toBe(true);
    expect(nuevas[0].link).toEqual({ type: 'habit', section: 'salud', habitId: 'hg', target: 80 });   // g.link = links[0] sin id
    expect(consoleErrors).toEqual([]);
  });

  test('«¿Aporta a una meta del año?» de un trimestral lista la meta con varias mediciones con su %', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [ATLETA()], setup: datosMaqueta });
    await cmPage.locator('#qobj-wrap-salud .qobj-month-tab', { hasText: 'Trim' }).click();   // el «+» de los trimestrales está en la vista Trim
    await cmPage.click('#qobj-wrap-salud .qobj-category-row button:has-text("+") >> nth=0');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip:not(.dash) small')).toHaveText('Salud · 89%');
    await cmPage.click('#qobj-add-annual .ma-chip:not(.dash)');
    await expect(cmPage.locator('#qobj-add-annual .ma-chip.sel')).toContainText('Ser atleta');
    await expect(cmPage.locator('#qobj-add-annual-help')).toHaveText('');   // con varias mediciones no hay un único «faltan N»
  });

  test('Mapa del año: cada casilla de una meta con varias mediciones muestra lo de ESE trimestre', async ({ cmPage }) => {
    const g = meta('a1', 'Ser atleta', 'salud', { links: [{ id: 'm1', type: 'habit', section: 'salud', habitId: 'hg', target: 50 }, { id: 'm3', type: 'habit', section: 'salud', habitId: 'hp', metric: 'semana', target: 2 }] });
    await sembrar(cmPage, { hoy: D(2026, 8, 10), metas: [g], tab: 'vida', setup: () => {
      const days = {}; for (let i = 0; i < 90; i++) days[new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)] = 'done';   // T1 entero; T2 vacío
      S.habitTrackers.salud[0].days = days;
      const d = {}; for (let i = 0; i < 26; i++) d[new Date(Date.UTC(2026, 0, 1 + i * 3)).toISOString().slice(0, 10)] = 'done';   // 26 días de pesas en T1 (2 por semana)
      S.habitTrackers.salud[1].days = d;
    } });
    const m = await cmPage.evaluate(() => { const x = annualMapData('2026').metas[0]; return { valor: x.valor, cols: x.cols.map((c) => c.items.map((i) => [i.k, i.t])) }; });
    expect(m.valor).toMatch(/%$/);
    expect(m.cols[0]).toEqual([['y', '🏋 Gym 100%'], ['y', '💪 Pesas 2 por sem.']]);
    expect(m.cols[1][0][0]).toBe('n');              // T2 cerrado sin llegar al mínimo
    expect(m.cols[1][0][1]).toBe('🏋 Gym 0%');
    expect(m.cols[3]).toEqual([]);                  // T4 todavía no empezó: vacío
  });
});

test.describe('metas del año con varias mediciones: ventana de alta y edición', () => {
  test('crear con dos mediciones (dos hábitos de la lista: % de días y veces por semana), quitar una, guardar y reabrir; g.link = la primera sin id', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { metas: [] });
    await cmPage.click('#qobj-wrap-salud .ma-add');
    await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
    await cmPage.fill('#agoal-text', 'Ser atleta');
    await expect(cmPage.locator('#modal-annual-goal .ma-med-ed')).toHaveCount(1);
    await cmPage.selectOption('#agoal-link-kind', 'habit');
    await cmPage.selectOption('#agoal-link-habit', 'hg');                // el hábito se elige de la lista (id), no se escribe
    await cmPage.fill('#agoal-link-habit-target', '80');
    await cmPage.click('.ma-addmed');
    await expect(cmPage.locator('#modal-annual-goal .ma-med-ed')).toHaveCount(2);
    await expect(cmPage.locator('#agoal-link-wrap .ma-sub')).toContainText('Mediciones · 2');
    await cmPage.selectOption('#agoal-m1-kind', 'habit');
    await cmPage.selectOption('#agoal-m1-habit', 'hp');                  // el entrenamiento se elige de la lista de hábitos
    await cmPage.selectOption('#agoal-m1-habit-modo', 'semana');
    await cmPage.fill('#agoal-m1-habit-target', '2');
    // una tercera a medias (hábito sin elegir): no deja guardar y avisa; se quita y guarda
    await cmPage.click('.ma-addmed');
    await cmPage.selectOption('#agoal-m2-kind', 'habit');
    await cmPage.click('#agoal-save-btn');
    await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
    await expect(cmPage.locator('#toast, .toast').first()).toContainText('Completá la medición 3');
    await cmPage.locator('#modal-annual-goal .ma-med-ed').nth(2).locator('.ma-rm').click();
    await expect(cmPage.locator('#modal-annual-goal .ma-med-ed')).toHaveCount(2);
    await cmPage.screenshot({ path: path.join(SHOTS, 'ventana-' + cmPage.viewportSize().width + '.png') });
    await cmPage.click('#agoal-save-btn');
    await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
    const g = await cmPage.evaluate(() => JSON.parse(JSON.stringify(getAnnualGoals('2026')[0])));
    expect(g.links).toHaveLength(2);
    expect(g.links[0]).toMatchObject({ type: 'habit', section: 'salud', habitId: 'hg', target: 80 });
    expect(g.links[1]).toMatchObject({ type: 'habit', habitId: 'hp', metric: 'semana', target: 2 });
    expect(g.links.every((l) => /^m/.test(l.id))).toBe(true);
    expect(g.link).toEqual({ type: 'habit', section: 'salud', habitId: 'hg', target: 80 });
    await expect(bloque(cmPage).locator('.ma-med')).toHaveCount(2);
    // reabrir: las dos mediciones vuelven cargadas y con los mismos ids
    await cmPage.click('#qobj-wrap-salud .ma-annual .ma-acts button >> nth=0');
    await expect(cmPage.locator('#modal-annual-goal .ma-med-ed')).toHaveCount(2);
    await expect(cmPage.locator('#agoal-link-kind')).toHaveValue('habit');
    await expect(cmPage.locator('#agoal-m1-habit-modo')).toHaveValue('semana');
    await expect(cmPage.locator('#agoal-m1-habit')).toHaveValue('hp');
    await expect(cmPage.locator('#agoal-m1-habit-target')).toHaveValue('2');
    await cmPage.click('#agoal-save-btn');
    const g2 = await cmPage.evaluate(() => JSON.parse(JSON.stringify(getAnnualGoals('2026')[0])));
    expect(g2.links.map((l) => l.id)).toEqual(g.links.map((l) => l.id));
    expect(consoleErrors).toEqual([]);
  });

  test('materias: se eligen de la lista de la carrera (casilla chica a la derecha) y se guardan como ids; la meta vieja se abre como «Medición 1»', async ({ cmPage }) => {
    const vieja = meta('v1', 'Entrenar 150 veces', 'conocimiento', { link: { type: 'gym', metric: 'sesiones', target: 150 } });
    await sembrar(cmPage, { tab: 'conocimiento', metas: [vieja], setup: () => { S.lawProgress = { years: [{ id: 'y1', label: '1.º año', subjects: [{ id: 'sa', name: 'Civil I', done: true }, { id: 'sb', name: 'Penal I', done: false }, { id: 'sc', name: 'Comercial', done: false }] }] }; } });
    // la vieja: se abre con su medición cargada y, al guardar, queda como g.links[0] con el mismo contenido
    await cmPage.click('#qobj-wrap-conocimiento .ma-annual .ma-acts button >> nth=0');
    await expect(cmPage.locator('#agoal-link-kind')).toHaveValue('gym');
    await expect(cmPage.locator('#agoal-link-cnt-target')).toHaveValue('150');
    await cmPage.click('#agoal-save-btn');
    const g = await cmPage.evaluate(() => JSON.parse(JSON.stringify(getAnnualGoals('2026')[0])));
    expect(g.links).toHaveLength(1); expect(g.links[0]).toMatchObject({ type: 'gym', metric: 'sesiones', target: 150 }); expect(g.link).toEqual({ type: 'gym', metric: 'sesiones', target: 150 });
    // nueva con materias elegidas
    await cmPage.click('#qobj-wrap-conocimiento .ma-add');
    await cmPage.fill('#agoal-text', 'Aprobar dos');
    await cmPage.selectOption('#agoal-link-kind', 'law');
    const filas = cmPage.locator('#modal-annual-goal .ma-lst .r');
    await expect(filas).toHaveCount(3);
    const lado = await filas.first().evaluate((r) => { const s = r.querySelector('span').getBoundingClientRect(), c = r.querySelector('input').getBoundingClientRect(); return c.left > s.left && c.width <= 16; });
    expect(lado).toBe(true);                                      // casilla chica, a la derecha
    await filas.nth(1).locator('input').check();
    await filas.nth(2).locator('input').check();
    await expect(cmPage.locator('#agoal-link-law-cnt')).toContainText('2 elegidas · 0 ya aprobadas');
    await cmPage.click('#agoal-save-btn');
    const g2 = await cmPage.evaluate(() => JSON.parse(JSON.stringify(getAnnualGoals('2026')[1])));
    expect(g2.links[0]).toMatchObject({ type: 'law', modo: 'elegidas', subjects: [{ yearId: 'y1', subId: 'sb' }, { yearId: 'y1', subId: 'sc' }] });
    expect(g2.link.modo).toBe('elegidas');
  });

  test('una medición gym vieja de días/semana se abre como hábito sin elegir y no deja guardar hasta elegirlo', async ({ cmPage }) => {
    const g = meta('v9', 'Entrenar', 'salud', { links: [{ id: 'old', type: 'gym', metric: 'semana', target: 3 }], link: { type: 'gym', metric: 'semana', target: 3 } });
    await sembrar(cmPage, { metas: [g] });
    await cmPage.click('#qobj-wrap-salud .ma-annual .ma-acts button >> nth=0');
    await expect(cmPage.locator('#agoal-link-kind')).toHaveValue('habit');
    await expect(cmPage.locator('#agoal-link-habit')).toHaveValue('');
    await expect(cmPage.locator('#agoal-link-habit-modo')).toHaveValue('semana');
    await expect(cmPage.locator('#agoal-link-habit-target')).toHaveValue('3');
    await cmPage.click('#agoal-save-btn');
    await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
    await cmPage.selectOption('#agoal-link-habit', 'hp');
    await cmPage.click('#agoal-save-btn');
    await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
    const l = await cmPage.evaluate(() => getAnnualGoals('2026')[0].links[0]);
    expect(l).toMatchObject({ id: 'old', type: 'habit', habitId: 'hp', metric: 'semana', target: 3 });
  });

  test('la ventana a 390 no desborda; la ✕ de cerrar es la redonda de la app', async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await sembrar(cmPage, { metas: [ATLETA()] });
    await cmPage.click('#qobj-wrap-salud .ma-annual .ma-acts button >> nth=0');
    await expect(cmPage.locator('#modal-annual-goal .ma-med-ed')).toHaveCount(3);
    expect(await sinScrollH(cmPage)).toBe(true);
    const cerrar = await cmPage.locator('#modal-annual-goal .modal-close').evaluate((e) => ({ r: getComputedStyle(e).borderRadius, w: e.getBoundingClientRect().width }));
    expect(cerrar.r).toBe('50%'); expect(cerrar.w).toBe(32);
    await cmPage.screenshot({ path: path.join(SHOTS, 'ventana-edicion-390.png') });
  });
});
