'use strict';
// Revisiones unificadas: selector, mes, trimestre, semestre y año, preguntas, guardado y dos equipos. Todos los datos son inventados.
const { test, expect } = require('./support/fixtures');

const CAP = process.env.CAPTURAS || '';   // carpeta donde dejar capturas (solo a pedido)
const OV = '#ov-revision-periodo', SEM = '#ov-revision-semana';
const HOY = new Date(2027, 0, 3, 12, 0);   // domingo: diciembre y 2026 recién cerrados

// 17 meses de uso con una forma parecida a la de la maqueta: diciembre se parte en dos el 17, hay finales, cuotas y ventas.
function semilla(desde) {
  let s = 4242; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, q = n => String(n).padStart(2, '0');
  const f = d => d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate()), hm = m => q(Math.floor(m / 60) % 24) + ':' + q(Math.floor(m % 60));
  const nivel = [.78, .74, .7, .72, .66, .8, .62, .5, .7, .76, .84, .8], dias = [], A = {};
  for (let t = new Date(desde + 'T12:00'); f(t) <= '2027-01-02'; t.setDate(t.getDate() + 1)) dias.push(f(t));
  const mal = d => d >= '2026-12-17' && d < '2027-01-01', hab = (id, name, emoji, p, ini) => ({ id, name, emoji, p, days: {}, ini: ini || desde });
  A.habitTrackers = { vida: [hab('h1', 'Rezar', '🙏', 1.18), hab('h2', 'Leer', '📖', .85)], salud: [hab('h3', 'Entrenar', '🥊', .95), hab('h4', 'Dormir antes de las 00:30', '🌙', .62)],
    conocimiento: [hab('habit-estudio', 'Estudio', '📚', 1)], finanzas: [hab('h6', 'Anotar gastos', '💵', 1.1)], ia: [hab('h7', 'Una hora de práctica', '🤖', .5, '2026-09-10')] };
  Object.assign(A, { goals: {}, sleepLog: {}, workoutLog: {}, pomodoroHistory: [], transactions: [], budgets: {}, accountHistory: [], nwHistory: [], carteraTx: [], registros: [], registroRespuestas: [], aprendizajes: [], revisionSemanal: {}, monthlyGoals: {} });
  A.comidas = { alimentos: [{ id: 'a', nombre: 'Pollo', sana: true }, { id: 'b', nombre: 'Pizza', sana: false }], registro: {} };
  A.foco = { dias: {}, chequeos: [], pantalla: {}, config: { horas: ['11:00'] } };
  A.accounts = [{ id: 'c1', type: 'bank', name: 'Banco', balance: 2400000, currency: 'ARS', icon: '🏦' }, { id: 'i1', type: 'invest', name: 'Bonos', balance: 1800000, currency: 'ARS', icon: '📈' }];
  let n = 0, nw = 3100000;
  dias.forEach((d, i) => {
    const m = +d.slice(5, 7) - 1, dow = new Date(d + 'T12:00').getDay(), base = mal(d) ? .42 : Math.min(.95, nivel[m] + (dow === 0 ? -.16 : dow === 2 ? .1 : 0));
    Object.values(A.habitTrackers).forEach(l => l.forEach(h => { if (d < h.ini) return; const u = rnd(), p = Math.min(.97, base * h.p); h.days[d] = u < p ? 'done' : u < p + .07 ? 'partial' : u < p + .11 ? 'rest' : 'missed'; }));
    A.goals[d] = [0, 1, 2, 3].map(k => ({ id: 'g' + (n++), text: k === 0 && i % 6 === 0 ? 'Llamar al contador' : ['Repasar apuntes', 'Ordenar papeles', 'Salir a caminar', 'Preparar la semana'][k], done: !(k === 0 && i % 6 === 0) && rnd() < base + (k === 1 ? .15 : -.02), debo: k < 2, time: k === 1 ? '10:00' : null }));
    const bed = 1440 + (mal(d) ? 95 : 35) + Math.floor(rnd() * 50) - 25, dur = 440 - (mal(d) ? 45 : 0) + Math.floor(rnd() * 80) - 40, h = dur / 60;
    A.sleepLog[d] = { bedtime: hm(bed), waketime: hm(bed + dur), hours: h };
    if (dow && rnd() < base) A.workoutLog[d] = { sentadilla: [{ reps: 5, weight: 80 }, { reps: 5, weight: 80 }] };
    A.comidas.registro[d] = { almuerzo: { a: { ok: true } }, cena: rnd() < base + .1 ? { a: { ok: true } } : { b: { ok: true } } };
    const ses = Math.round((mal(d) ? 1 : base * 5) * rnd() * 1.6); for (let j = 0; j < ses; j++) A.pomodoroHistory.push({ id: 'p' + (n++), date: d, minutes: 40, full: true });
    const at = Math.max(1, Math.min(5, Math.round(2.2 + (h - 6) * .9 + rnd() * 1.4))), en = Math.max(1, Math.min(5, Math.round(2.4 + (A.workoutLog[d] ? .8 : 0) + rnd() * 1.6)));
    A.foco.dias[d] = { atencion: at, energia: en, nota: '', repetir: rnd() < .09 ? ['Estudiar sin el celular cerca'] : [], noRepetir: rnd() < .11 ? ['Celular en la cama'] : rnd() < .04 ? ['Dejar todo para la noche'] : [] };
    if (rnd() < .8) A.transactions.push({ id: 't' + (n++), type: 'expense', amount: 6000 + Math.floor(rnd() * 16000) + (d.startsWith('2026-12') && dow === 6 ? 52000 : 0), date: d, name: 'Gasto', category: d.startsWith('2026-12') && dow === 6 ? 'friends' : ['clean_food', 'home', 'books', 'sports', 'girlfriend'][Math.floor(rnd() * 5)], currency: 'ARS', accountId: 'c1', verdict: rnd() < .7 ? (rnd() < .22 ? 'bad' : 'good') : undefined });
    if (d.endsWith('-01')) { A.transactions.push({ id: 't' + (n++), type: 'expense', amount: 88000, date: d, name: 'Heladera (2/12)', category: 'home', currency: 'ARS', accountId: 'c1', cardChargeId: 'cc1' }); A.budgets[d.slice(0, 7)] = { fixed: [{ v1: 1, v2: 1, v3: 180000, category: 'home' }], reserved: [{ amount: 120000, category: 'clean_food' }, { amount: 90000, category: 'friends' }], seasonal: [{ amount: 160000, category: 'books' }] }; }
    if (d.endsWith('-05')) A.transactions.push({ id: 't' + (n++), type: 'income', amount: 980000, date: d, name: 'Sueldo', category: 'salary', currency: 'ARS', accountId: 'c1' });
    nw += Math.floor(rnd() * 26000) - 5000; A.nwHistory.push({ date: d, value: nw, c: 1 });
    A.accountHistory.push({ date: d, accountId: 'c1', balance: 2000000 + i * 700 }, { date: d, accountId: 'i1', balance: 1800000 });
    if (dow === 0) A.foco.pantalla[d] = Math.round((14 + rnd() * 8 + (mal(d) ? 6 : 0)) * 10) / 10;
  });
  A.sgc = { semanas: {}, finales: [['2026-02-20', 'Civil I', 1], ['2026-07-14', 'Penal I', 1], ['2026-07-28', 'Procesal', 0], ['2026-12-04', 'Constitucional', 1], ['2026-12-16', 'Comercial', 1]].map(([fecha, materia, ok], i) => ({ id: 'f' + i, fecha, materia, done: true, aprobo: !!ok })) };
  A.carteraTx = [['2026-03-10', 42000], ['2026-05-22', -18000], ['2026-08-12', 65000], ['2026-10-02', 31000], ['2026-12-10', 54000], ['2026-12-18', -12000]].map(([fecha, resultado], i) => ({ id: 'v' + i, simbolo: ['GGAL', 'YPFD', 'AL30'][i % 3], fecha, resultado, cantidad: 10, precio: 12000 }));
  A.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: '4.º trimestre 2026', objectives: [{ id: 'q1', text: 'Estudiar 120 horas', done: false, link: { type: 'estudio', target: 120 } }, { id: 'q2', text: 'Rendir dos finales', done: true, doneAt: '2026-12-16' }] }] };
  A.principios = { reglas: [], categorias: [{ id: 'k1', nombre: 'Carrera', seccion: 'Conocimiento' }, { id: 'k2', nombre: 'Entrenamiento', seccion: 'Salud' }], extras: {}, objetivos: ['2026-02-20', '2026-05-10', '2026-07-14', '2026-09-30', '2026-10-20', '2026-11-08', '2026-12-04', '2026-12-16'].map((c, i) => ({ id: 'o' + i, texto: ['Aprobar un final', 'Subir la sentadilla', 'Terminar un curso'][i % 3], seccion: i % 3 === 1 ? 'Salud' : 'Conocimiento', categoria: i % 3 === 1 ? 'k2' : 'k1', horizonte: 'mensual', estado: 'cumplido', cumplidoEl: c })) };
  const pr = (id, l) => l.map(([text, done], i) => ({ id: id + i, text, done: !!done, de: '' }));
  const item = (periodo, clave, x) => { A.reportes.items[periodo + ':' + clave] = Object.assign(CMReportes.repItemNuevo(periodo, clave), { editadoEn: '2026-12-01T10:00:00.000Z' }, x); };
  A.reportes = { items: {}, config: { cuentasLiquidas: [], preguntas: [] } };
  ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].forEach((m, i) => item('mensual', m, { promesas: pr('pm' + m, [['Estudiar antes del mediodía', i % 2], ['Entrenar cuatro veces por semana', 1], ['Celular fuera del cuarto', 0]]) }));
  // Textos escritos con la pantalla vieja.
  item('mensual', '2026-10', { agradecimientos: 'Por la salud de mi familia', estancamientos: { Vida: '', Salud: '', Conocimiento: 'No avancé con la tesis', 'Economía': '', IA: '' }, promesas: A.reportes.items['mensual:2026-10'].promesas });
  item('semanal', '2026-W50', { agradecimientos: 'Por el viaje con amigos', aprendizajes: [{ id: 'aw', seccion: 'Vida', error: 'Dejé todo para el final', aprendizaje: 'Conviene empezar antes', propuesta: '', convertidoA: null }] });
  Object.assign(S, A);
}
const VACIO = () => { ['goals', 'sleepLog', 'workoutLog', 'revisionSemanal', 'budgets'].forEach(k => { S[k] = {}; }); ['pomodoroHistory', 'transactions', 'nwHistory', 'accountHistory', 'carteraTx', 'registros', 'registroRespuestas', 'aprendizajes', 'accounts'].forEach(k => { S[k] = []; }); S.habitTrackers = { vida: [], salud: [], conocimiento: [], finanzas: [], ia: [] }; S.foco = { dias: {}, chequeos: [], pantalla: {} }; S.comidas = { alimentos: [], registro: {} }; S.sgc = { semanas: {}, finales: [] }; S.quarterlyObjectives = { activePeriod: null, periods: [] }; S.principios = { reglas: [], objetivos: [], categorias: [], extras: {} }; S.monthlyGoals = {}; S.reportes = { items: {}, config: {} }; };

const foto = page => page.evaluate(() => Object.fromEntries(Object.entries(S).map(([k, v]) => [k, JSON.stringify(v)])));
const cambios = (page, antes) => page.evaluate(a => [...new Set(Object.keys(a).concat(Object.keys(S)))].filter(k => a[k] !== JSON.stringify(S[k])), antes);   // qué partes de S cambiaron
const item = (page, k) => page.evaluate(k => (S.reportes.items || {})[k] || null, k);
const abrir = async (page, p, c) => { await page.evaluate(([p, c]) => RevisionPeriodo.abrir(p, c), [p, c]); await expect(page.locator((p === 'semanal' ? SEM : OV) + '.show')).toBeVisible(); };
// En la compu se ve una parte por vez: si el campo no está a la vista, se toca la pestaña de su parte, como haría una persona.
async function ir(page, sel) {
  const campo = page.locator(sel).first();
  const n = await campo.evaluate(e => e.closest('.rvp-viejos') ? '8' : ((e.closest('section[id^="rvp-s"], section[id^="rsm-s"]') || {}).id || '').slice(5));   // lo del reporte viejo va con Cierre
  const tab = page.locator('.cm-overlay.show .rsm-toc [data-x="go"][data-k="' + n + '"], .cm-overlay.show .rsm-toc [data-rsm-go="' + n + '"]');
  if (!(await campo.isVisible()) && await tab.isVisible()) await tab.click();
}
// Lo del otro equipo queda también en la nube simulada: si no, el guardado automático de acá lee una nube sin eso y lo toma por borrado (máquinas lentas).
const remoto = (page, fn, arg) => page.evaluate(async ([f, a]) => {
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o, a);
  const d = firebase.firestore().collection('appdata').doc('lifedash_v2'), v = (await d.get()).data() || {}, t = Math.max(Date.now(), (v._savedAt || 0) + 1), str = JSON.stringify(o);
  await d.set({ state: str, _savedAt: t, _wid: 'otro-' + t, _dev: 'otro', ...(v._cv ? { _cv: v._cv } : {}) }); _applyRemoteState(str, t);
}, [fn.toString(), arg]);
const sinDesborde = page => page.evaluate(() => {
  const ov = document.querySelector('.cm-overlay.show'), b = ov.querySelector('.cm-ov-body'), W = innerWidth, malos = [];
  b.querySelectorAll('.rvp *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1 && !e.closest('.tr, svg, .hist')) malos.push(e.className + ' ' + Math.round(r.right)); });
  return { doc: document.documentElement.scrollWidth <= W, malos: malos.slice(0, 5) };
});
const textoRaro = async (page, sel) => expect(await page.locator(sel + ' .cm-ov-body').innerText()).not.toMatch(/\bNaN\b|\bnull\b|undefined|Infinity|\[object/);
test.beforeEach(async ({ cmPage }) => { await cmPage.setViewportSize({ width: 1280, height: 900 }); await cmPage.clock.setFixedTime(HOY); await cmPage.evaluate(semilla, '2025-08-01'); });

test.describe('Revisiones: mirar', () => {
  for (const ancho of [1280, 390]) test('abrir cada período no guarda nada, sin desborde ni errores a ' + ancho, async ({ cmPage, consoleErrors }) => {
    test.setTimeout(120000);
    await cmPage.setViewportSize({ width: ancho, height: 844 });
    await cmPage.evaluate(() => { window.__g = 0; const g = saveState; window.saveState = function () { window.__g++; return g.apply(this, arguments); }; saveState = window.saveState; });
    const antes = await foto(cmPage);
    for (const [p, c, n] of [['mensual', '2026-12', 8], ['trimestral', '2026-T4', 8], ['semestral', '2026-S2', 8], ['anual', '2026', 8], ['mensual', '2027-01', 0], ['mensual', '2025-09', 8], ['semanal', '2026-W50', 0]]) {
      await abrir(cmPage, p, c);
      const o = p === 'semanal' ? SEM : OV;
      if (n) await expect(cmPage.locator(o + ' .rsm-sec[data-t]'), p + c).toHaveCount(n);
      await textoRaro(cmPage, o);
      if (ancho === 390 && n) for (const t of ['b', 'c']) { await cmPage.locator(o + ' .tabsm [data-k="' + t + '"]').click(); const d = await sinDesborde(cmPage); expect(d, p + t).toEqual({ doc: true, malos: [] }); }
      expect(await sinDesborde(cmPage), p + c).toEqual({ doc: true, malos: [] });
    }
    await cmPage.keyboard.press('Escape');
    expect(await cambios(cmPage, antes)).toEqual([]);
    expect(await cmPage.evaluate(() => window.__g)).toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('una sola entrada: selector, flechas, fila y «Hechas» llevan de un período a otro', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual');   // sin clave: enero lleva 3 días, se abre diciembre
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('Diciembre 2026');
    await cmPage.keyboard.press('ArrowLeft');
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('Noviembre 2026');
    await cmPage.locator(OV + ' [data-x="tipo"][data-k="anual"]').click();
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('Año 2026');
    await cmPage.locator(OV + ' [data-x="tipo"][data-k="semanal"]').click();
    await expect(cmPage.locator(SEM + '.show .cm-ov-title')).toContainText('Semana 53');
    await expect(cmPage.locator(OV + '.show')).toHaveCount(0);
    await cmPage.locator(SEM + ' .riel > [data-x="ir"]').first().click();
    await expect(cmPage.locator(SEM + ' .cm-ov-title')).toContainText('Semana 52');
    await cmPage.locator(SEM + ' [data-x="tipo"][data-k="trimestral"]').click();
    await expect(cmPage.locator(OV + '.show .cm-ov-title')).toHaveText('4.º trimestre 2026');
    await cmPage.locator(OV + ' [data-x="hist"]').click();
    await cmPage.locator(OV + ' .hr', { hasText: 'Octubre 2026' }).locator('button').click();
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('Octubre 2026');
    await cmPage.keyboard.press('Escape');
    await expect(cmPage.locator('.cm-overlay.show')).toHaveCount(0);
  });

  test('las entradas viejas a Reportes abren esta pantalla', async ({ cmPage }) => {
    await cmPage.evaluate(() => Principios.abrir('revisiones'));
    await cmPage.locator('#ov-principios .rv-ver').click();
    await expect(cmPage.locator(OV + '.show')).toBeVisible();
    await cmPage.keyboard.press('Escape');
    await expect(cmPage.locator('#ov-principios.show')).toBeVisible();
    await expect(cmPage.locator('#ov-principios .rv-ver')).toBeFocused();
    await cmPage.evaluate(() => ReportesVista.verSemana('2026-W51'));
    await expect(cmPage.locator(SEM + '.show .cm-ov-title')).toContainText('Semana 51');
  });

  test('el gasto grande es sin cuotas y al lado dice cuánto van aparte', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2026-12');
    const g = await cmPage.evaluate(() => { const r = CMReportes.repRango('mensual', '2026-12'), d = _rvDatos(r, null, '2027-01-03'), a = CMReportes.repGastos(d, r, true), M = RevisionPeriodo.modelo('mensual', '2026-12'); return { sin: a.total, con: CMReportes.repGastos(d, r, false).total, plata: M.plata.gasto, fila: M.indicadores.find(f => f.id === 'gasto') }; });
    expect(g.con - g.sin).toBe(88000);
    expect(g.plata).toBe(g.sin); expect(g.fila.actual).toBe(g.sin);
    const fila = cmPage.locator(OV + ' .kr', { has: cmPage.locator('.n b', { hasText: /^Gasto$/ }) });
    await expect(fila.locator('.n small')).toHaveText('cuotas aparte: $ 88 mil');
  });

  test('año archivado: lo dice simple y deja escribir', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S._archivo = { anios: [2025] }; if (window.CMAnual) CMAnual.faltan = () => [2025]; });
    await abrir(cmPage, 'anual', '2025');
    await expect(cmPage.locator(OV + ' .cm-ov-body')).toContainText('Los números de 2025 todavía no están cargados');
    await expect(cmPage.locator(OV + ' .pq')).toBeVisible();
  });
});

test.describe('Revisiones: períodos con pocos datos', () => {
  test('sin nada cargado: frases simples, sin ceros inventados ni flechas', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(VACIO);
    for (const [p, c] of [['mensual', '2026-12'], ['anual', '2026'], ['semanal', null]]) {
      await abrir(cmPage, p, c); await textoRaro(cmPage, p === 'semanal' ? SEM : OV);
      if (p !== 'semanal') { await expect(cmPage.locator(OV + ' .cm-ov-body')).toContainText('no hay nada registrado'); await expect(cmPage.locator(OV + ' .cm-ov-body')).not.toContainText('$ 0'); await expect(cmPage.locator(OV + ' .rsm-d.bien, ' + OV + ' .rsm-d.mal')).toHaveCount(0); }
    }
    expect(consoleErrors).toEqual([]);
  });

  test('casi vacío: cinco días de un hábito y un gasto suelto', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(VACIO);
    await cmPage.evaluate(() => {
      S.habitTrackers.vida = [{ id: 'h', name: 'Rezar', emoji: '🙏', days: { '2026-12-26': 'done', '2026-12-27': 'done', '2026-12-28': 'missed', '2026-12-29': 'done', '2026-12-30': 'done' } }];
      S.transactions = [{ id: 't', type: 'expense', amount: 1500, date: '2026-12-28', name: 'Café', category: 'friends', currency: 'ARS', accountId: 'x' }];
    });
    for (const w of [1280, 390]) {
      await cmPage.setViewportSize({ width: w, height: 900 });
      await abrir(cmPage, 'mensual', '2026-12'); await textoRaro(cmPage, OV);
      await expect(cmPage.locator(OV + ' .rsm-d.bien, ' + OV + ' .rsm-d.mal')).toHaveCount(0);
      expect(await sinDesborde(cmPage)).toEqual({ doc: true, malos: [] });
      await capturar(cmPage, 'casi-vacio-' + w);
    }
    expect(consoleErrors).toEqual([]);
  });

  test('en curso: con 3 días no concluye nada; con 14 compara los mismos días', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2027-01');
    await expect(cmPage.locator(OV + ' .curso')).toContainText('Van 3 días: todavía no hay nada que concluir');
    await expect(cmPage.locator(OV + ' .rsm-sec')).toHaveCount(0);
    await capturar(cmPage, 'en-curso-3-dias-1280');
    await cmPage.keyboard.press('Escape');
    await cmPage.clock.setFixedTime(new Date(2026, 11, 14, 12, 0));
    for (const w of [1280, 390]) {
      await cmPage.setViewportSize({ width: w, height: 900 });
      await abrir(cmPage, 'mensual', '2026-12'); await textoRaro(cmPage, OV);
      await expect(cmPage.locator(OV + ' .rsm-pill.live')).toContainText('En curso · van 14 de 31 días');
      const f = cmPage.locator(OV + ' .kr', { has: cmPage.locator('.n b', { hasText: /^Promesas/ }) }).first();
      await expect(f.locator('.v')).toHaveText('1 de 3');
      await expect(f).toContainText('Mes en curso');
      await capturar(cmPage, 'en-curso-14-dias-' + w);
    }
  });

  test('índice con partes distintas: usa la diferencia del cálculo y dice qué quedó afuera', async ({ cmPage }) => {
    await cmPage.evaluate(() => { delete S.reportes.items['mensual:2026-11']; });
    await abrir(cmPage, 'mensual', '2026-12');
    const ix = await cmPage.evaluate(() => RevisionPeriodo.modelo('mensual', '2026-12').resumen.indice);
    expect(ix.comparado.afuera).toEqual(['Promesas']);
    await expect(cmPage.locator(OV + ' .ixd')).toContainText('comparado sin promesas');
    await expect(cmPage.locator(OV + ' .ixd')).toContainText(String(Math.abs(ix.delta)));
  });
});

test.describe('Revisiones: escribir y guardar', () => {
  test('escribir, cerrar y reabrir conserva; el ítem nace recién ahí', async ({ cmPage }) => {
    await abrir(cmPage, 'trimestral', '2026-T4');
    expect(await item(cmPage, 'trimestral:2026-T4')).toBeNull();
    await ir(cmPage, OV + ' [data-w="man"]');
    await cmPage.locator(OV + ' [data-w="man"]').fill('Buen trimestre en general');
    await cmPage.locator(OV + ' [data-w="agr"]').fill('Mi familia');
    await cmPage.keyboard.press('Escape');   // sin esperar: cerrar guarda lo tecleado
    expect((await item(cmPage, 'trimestral:2026-T4')).veredicto.manual.texto).toBe('Buen trimestre en general');
    await abrir(cmPage, 'trimestral', '2026-T4');
    await expect(cmPage.locator(OV + ' [data-w="man"]')).toHaveValue('Buen trimestre en general');
    await expect(cmPage.locator(OV + ' [data-w="agr"]')).toHaveValue('Mi familia');
    // las flechas no cambian de período mientras se escribe
    await ir(cmPage, OV + ' [data-w="agr"]');
    await cmPage.locator(OV + ' [data-w="agr"]').press('ArrowLeft');
    await expect(cmPage.locator(OV + ' .cm-ov-title')).toHaveText('4.º trimestre 2026');
  });

  test('entrar a un campo y salir, o escribir y borrar, no crea nada', async ({ cmPage }) => {
    const antes = await foto(cmPage);
    await abrir(cmPage, 'semestral', '2026-S2');
    const c = cmPage.locator(OV + ' [data-w="agr"]');
    await ir(cmPage, OV + ' [data-w="agr"]');
    await c.click(); await c.evaluate(e => { for (const v of ['a', 'ab', 'a', '']) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });   // de una: tecla por tecla, una máquina lenta llega a autoguardar en el medio
    await cmPage.locator(OV + ' [data-w="man"]').click();
    await cmPage.keyboard.press('Escape');
    expect(await cambios(cmPage, antes)).toEqual([]);
  });

  test('preguntas: agregar, contestar, editar, ordenar, quitar y ver la respuesta anterior', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S.reportes.config.preguntas = [{ id: 'q1', periodo: 'mensual', texto: '¿Qué fue lo mejor?', orden: 0 }]; S.reportes.items['mensual:2026-11'].respuestas = { q1: { pregunta: '¿Qué fue lo mejor?', texto: 'Aprobar' } }; });
    await abrir(cmPage, 'mensual', '2026-12');
    const pq = cmPage.locator(OV + ' [data-h="preg"]');
    await expect(pq.locator('.ayer')).toContainText('En noviembre 2026 pusiste'); await expect(pq.locator('.ayer')).toContainText('Aprobar');
    await ir(cmPage, OV + ' [data-h="preg"] [data-w="qr"]');
    await pq.locator('[data-w="qr"]').fill('Terminar el curso');
    await pq.locator('.sug [data-x="qs"]').first().click();
    await expect(pq.locator('.pqi .ac b')).toHaveText('2');
    await expect(pq.locator('.pqc')).toHaveText('1 de 2 contestadas');
    expect((await item(cmPage, 'mensual:2026-12')).respuestas.q1.texto).toBe('Terminar el curso');
    await pq.locator('[data-x="edit"]').click();
    await expect(pq.locator('.pqe .f')).toHaveCount(2);
    await pq.locator('form input').fill('¿Qué dejaría de hacer?'); await pq.locator('form button').click();
    await expect(pq.locator('.pqe .f')).toHaveCount(3);
    await pq.locator('[data-w="qt"]').first().fill('¿Qué fue lo mejor del mes?');
    await pq.locator('[data-x="qm"][data-id="q1"][data-d="1"]').click();
    const lista = () => cmPage.evaluate(() => CMReportes.repPreguntas(S.reportes.config, 'mensual').map(q => q.texto));
    expect((await lista())[1]).toBe('¿Qué fue lo mejor del mes?');
    await pq.locator('[data-x="qx"]').last().click();
    expect(await lista()).toHaveLength(2);
    await pq.locator('[data-x="qx"][data-id="q1"]').click();
    await pq.locator('[data-x="edit"]').click();
    await expect(pq.locator('details')).toContainText('de preguntas que ya no hacés');   // la respuesta no se pierde
    expect(await cmPage.evaluate(() => ReportesVista.textosParaIA(S.reportes.items['mensual:2026-12']).some(t => t.texto === 'Terminar el curso'))).toBe(true);
  });

  // tus-preguntas-b: la lista al costado y la hoja que crece con lo escrito.
  for (const [ancho, alto] of [[1397, 800], [390, 844]]) test(`tus preguntas a ${ancho}: la hoja crece sin barra, la lista se enciende y nada se pierde al pasar de una a otra`, async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: ancho, height: alto });
    await cmPage.evaluate(() => { S.reportes.config.preguntas = ['¿Qué aprendí este año que no quiero olvidar?', '¿Qué haría distinto si empezara de nuevo?', '¿De qué estoy más orgulloso?'].map((texto, i) => ({ id: 'q' + i, periodo: 'anual', texto, orden: i }));
      S.reportes.items['anual:2026'] = Object.assign(CMReportes.repItemNuevo('anual', '2026'), { respuestas: { q0: { pregunta: '¿Qué aprendí este año que no quiero olvidar?', texto: '\nUna línea' } } }); });
    await abrir(cmPage, 'anual', '2026');
    const pq = cmPage.locator(OV + ' [data-h="preg"]'), ta = pq.locator('[data-w="qr"]'), bot = pq.locator('.pqi button');
    await ir(cmPage, OV + ' [data-h="preg"] [data-w="qr"]');
    if (ancho < 700) await cmPage.locator(OV + ' .tabsm [data-k="c"]').click();
    await expect(bot).toHaveCount(3);
    await expect(ta).toHaveValue('\nUna línea');   // el salto del principio no se come
    await bot.nth(2).click();
    await expect(pq.locator('.pqg')).toHaveText('¿De qué estoy más orgulloso?');
    const medir = () => ta.evaluate(e => ({ alto: e.clientHeight, sobra: e.scrollHeight - e.clientHeight }));
    const antes = await medir(); expect(antes.alto).toBeGreaterThanOrEqual(265);
    const largo = Array.from({ length: 24 }, (_, i) => 'Renglón ' + i + ' con bastante texto para que ocupe más de una línea en el celular.').join('\n');
    await ta.fill(largo);
    const luego = await medir(); expect(luego.alto).toBeGreaterThan(antes.alto + 200); expect(luego.sobra).toBeLessThanOrEqual(1);
    await expect(pq.locator('.gua')).toHaveText('Guardado');
    await expect(bot.nth(2)).toHaveClass(/ok/); await expect(pq.locator('.pqc')).toHaveText('2 de 3 contestadas'); await expect(pq.locator('.anl path.ok')).toHaveCount(2);
    await bot.nth(1).click(); await expect(ta).toHaveValue(''); await ta.pressSequentially('Hola');
    await bot.nth(2).click(); await expect(ta).toHaveValue(largo);   // de una a otra sin esperar el guardado
    expect((await item(cmPage, 'anual:2026')).respuestas.q1.texto).toBe('Hola');
    if (ancho < 700) await expect.poll(() => pq.locator('.pqi').evaluate(e => { const b = e.querySelector('.ac').getBoundingClientRect(), r = e.getBoundingClientRect(); return b.left >= r.left - 2 && b.right <= r.right + 2; })).toBe(true);
    expect(await cmPage.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (CAP) { await ta.fill('Que las cosas importantes se hacen temprano. Cada vez que dejé el estudio para la noche, terminó pasando para el día siguiente.\n\nTambién aprendí a decir que no sin dar tantas explicaciones.'); await cmPage.waitForTimeout(1200); await pq.scrollIntoViewIfNeeded(); await pq.screenshot({ path: CAP + '/preguntas-b-' + ancho + '.png' }); }
  });

  test('mantener, cambiar, probar: sugeridos sin guardar hasta tocarlos; promesas al período siguiente; cerrar', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2026-12');
    const mcp = cmPage.locator(OV + ' [data-h="mcp"]');
    expect((await item(cmPage, 'mensual:2026-12')).mantener).toBeUndefined();
    await ir(cmPage, OV + ' [data-h="mcp"] [data-w="ed"]');
    await mcp.locator('[data-w="ed"]').first().fill('Rezar todos los días');
    await mcp.locator('[data-x="prom"]').first().click();
    const sig = await item(cmPage, 'mensual:2027-01');
    expect(sig.promesas.map(p => p.text)).toEqual(['Rezar todos los días']);
    await mcp.locator('form[data-k="pro"] input').fill('Leer a la mañana'); await mcp.locator('form[data-k="pro"] button').click();
    await expect(mcp.locator('form[data-k="pro"] input')).toBeFocused();
    await mcp.locator('[data-x="lun"]').first().click();
    expect(await cmPage.evaluate(() => (S.goals['2027-01-04'] || []).map(g => g.text))).toContain('Rezar todos los días');
    const n = await mcp.locator('.rsm-mi').count(), saco = mcp.locator('.rsm-mi').last(); await saco.locator('[data-x="mx"]').click();
    await expect(mcp.locator('.rsm-mi')).toHaveCount(n - 1);
    await ir(cmPage, OV + ' [data-w="lmi"]');
    await cmPage.locator(OV + ' [data-w="lmi"]').fill('Empezar bien el año');
    await cmPage.locator(OV + ' [data-x="cerrar"]').click();
    const it = await item(cmPage, 'mensual:2026-12');
    expect(it.cerradaEl).toBe('2027-01-03'); expect(it.lmi).toBe('Empezar bien el año');
    expect(it.mantener.concat(it.cambiar, it.probar)).toHaveLength(n - 1);
    await expect(cmPage.locator(OV + ' .rsm-done.show')).toContainText('Revisión cerrada');
    await cmPage.keyboard.press('Escape');
    await abrir(cmPage, 'mensual', '2026-12');
    await expect(cmPage.locator(OV + ' [data-h="mcp"] .rsm-mi')).toHaveCount(n - 1);
    // las promesas aparecen en el mes siguiente para marcarlas
    await abrir(cmPage, 'mensual', '2027-01');
    await cmPage.locator(OV + ' [data-x="tg"]').click();
    expect((await item(cmPage, 'mensual:2027-01')).promesas[0].done).toBe(true);
  });

  test('los textos de la pantalla vieja se ven y se editan, también los semanales', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2026-10');
    await expect(cmPage.locator(OV + ' [data-w="agr"]')).toHaveValue('Por la salud de mi familia');
    await ir(cmPage, OV + ' [data-x="area"][data-k="Conocimiento"]');
    await cmPage.locator(OV + ' [data-x="area"][data-k="Conocimiento"]').click();
    await expect(cmPage.locator(OV + ' [data-w="est"]')).toHaveValue('No avancé con la tesis');
    await abrir(cmPage, 'semanal', '2026-W50');
    const v = cmPage.locator(SEM + ' .rvp-viejos');
    await expect(v.locator('[data-w="agr"]')).toHaveValue('Por el viaje con amigos');
    await expect(v.locator('[data-w="apr"]').first()).toHaveValue('Dejé todo para el final');
    await ir(cmPage, SEM + ' .rvp-viejos [data-w="agr"]');
    await v.locator('[data-w="agr"]').fill('Por el viaje'); await cmPage.keyboard.press('Escape');
    expect((await item(cmPage, 'semanal:2026-W50')).agradecimientos).toBe('Por el viaje');
    await abrir(cmPage, 'semanal', '2026-W49');
    await expect(cmPage.locator(SEM + ' .rvp-viejos')).toHaveCount(0);
  });

  test('una semana elegida en el selector guarda en su lugar y no en la actual', async ({ cmPage }) => {
    await abrir(cmPage, 'semanal', '2026-W50');
    await ir(cmPage, SEM + ' .rsm-desk .rsm-lmi');
    await cmPage.locator(SEM + ' .rsm-desk .rsm-lmi').first().fill('De la 50');
    await cmPage.locator(SEM + ' .riel > [data-x="ir"]').last().click();   // sin esperar el guardado
    await expect(cmPage.locator(SEM + ' .cm-ov-title')).toContainText('Semana 51');
    const r = await cmPage.evaluate(() => Object.fromEntries(Object.entries(S.revisionSemanal).map(([k, v]) => [k, v.lmi])));
    expect(r).toEqual({ '2026-W51': 'De la 50' });
  });

  test('año: enlaza al cierre existente y marca metas para el que viene', async ({ cmPage }) => {
    await abrir(cmPage, 'anual', '2026');
    await ir(cmPage, OV + ' [data-x="meta"]');
    await cmPage.locator(OV + ' [data-x="meta"]').first().click();
    await expect(cmPage.locator(OV + ' [data-h="metassig"]')).toContainText('Marcaste para 2027');
    await cmPage.evaluate(() => { window.__c = 0; window.cierreAnualIr = cierreAnualIr = () => { window.__c++; }; });
    await ir(cmPage, OV + ' .por [data-x="anual"]');
    await cmPage.locator(OV + ' .por [data-x="anual"]').click();
    expect(await cmPage.evaluate(() => window.__c)).toBe(1);
    await expect(cmPage.locator(OV + '.show')).toHaveCount(0);
  });
});

test.describe('Revisiones: dos equipos', () => {
  test('campos distintos: entran los dos, sin mover el cursor ni pisar lo que se escribe', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2026-12');
    const man = cmPage.locator(OV + ' [data-w="man"]');
    await ir(cmPage, OV + ' [data-w="man"]');
    await man.click(); await man.pressSequentially('Un mes');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.agradecimientos = 'Desde el otro equipo'; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    await cmPage.evaluate(() => { const t = document.querySelector('#ov-revision-periodo [data-w="man"]'); t.setSelectionRange(2, 2); });
    await man.pressSequentially('X');
    await expect(cmPage.locator(OV + ' [data-otro]')).toBeVisible({ timeout: 8000 });
    expect(await man.evaluate(t => [t.value, t.selectionStart, document.activeElement === t])).toEqual(['UnX mes', 3, true]);
    await expect(cmPage.locator(OV + ' [data-w="agr"]')).toHaveValue('Desde el otro equipo');
    await cmPage.keyboard.press('Escape');
    const it = await item(cmPage, 'mensual:2026-12');
    expect([it.veredicto.manual.texto, it.agradecimientos]).toEqual(['UnX mes', 'Desde el otro equipo']);
  });

  test('misma lista y mismo texto: no se pierde nada de ninguno', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S.reportes.items['mensual:2026-12'].probar = [{ id: 'z1', text: 'Leer antes de dormir', why: '', from: '' }]; S.reportes.items['mensual:2026-12'].agradecimientos = 'uno\ndos'; });
    await abrir(cmPage, 'mensual', '2026-12');
    const mcp = cmPage.locator(OV + ' [data-h="mcp"]'), agr = cmPage.locator(OV + ' [data-w="agr"]');
    await ir(cmPage, OV + ' [data-w="agr"]');
    await agr.click(); await agr.press('Control+End'); await agr.pressSequentially('\ntres');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.probar.push({ id: 'z2', text: 'Del otro equipo', why: '', from: '' }); it.agradecimientos = 'cero\nuno\ndos'; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    await ir(cmPage, OV + ' [data-h="mcp"] form[data-k="pro"] input');
    await mcp.locator('form[data-k="pro"] input').fill('De este equipo'); await mcp.locator('form[data-k="pro"] button').click();
    const it = await item(cmPage, 'mensual:2026-12');
    expect(it.probar.map(x => x.text).filter(t => /equipo|dormir/.test(t)).sort()).toEqual(['De este equipo', 'Del otro equipo', 'Leer antes de dormir']);
    expect(it.agradecimientos.split('\n')).toEqual(['cero', 'uno', 'dos', 'tres']);
    // editar un elemento que el otro equipo movió de lugar: va por id
    await remoto(cmPage, o => { o.reportes.items['mensual:2026-12'].probar.reverse(); o.reportes.items['mensual:2026-12'].editadoEn = '2027-01-03T19:00:00.000Z'; });
    await mcp.locator('[data-w="ed"][data-id="z1"]').fill('Leer 20 minutos'); await cmPage.keyboard.press('Escape');
    expect((await item(cmPage, 'mensual:2026-12')).probar.find(x => x.id === 'z1').text).toBe('Leer 20 minutos');
    expect((await item(cmPage, 'mensual:2026-12')).probar.find(x => x.id === 'z2').text).toBe('Del otro equipo');
  });

  test('respuesta a una pregunta que el otro equipo sacó mientras tanto: queda guardada', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S.reportes.config.preguntas = [{ id: 'q1', periodo: 'anual', texto: '¿Qué aprendí?', orden: 0 }]; });
    await abrir(cmPage, 'anual', '2026');
    await ir(cmPage, OV + ' [data-w="qr"]');
    const c = cmPage.locator(OV + ' [data-w="qr"]'); await c.click(); await c.pressSequentially('Paciencia');
    await remoto(cmPage, o => { o.reportes.config.preguntas = []; });
    await cmPage.keyboard.press('Escape');
    const r = (await item(cmPage, 'anual:2026')).respuestas.q1;
    expect([r.pregunta, r.texto]).toEqual(['¿Qué aprendí?', 'Paciencia']);
  });
});

test('movimiento reducido: todo visible y quieto', async ({ cmPage }) => {
  await cmPage.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(cmPage, 'mensual', '2026-12');
  const r = await cmPage.evaluate(() => { const b = document.querySelector('#ov-revision-periodo .cm-ov-body'); return { ocultos: [...b.querySelectorAll('.rvp .rv')].filter(e => getComputedStyle(e).opacity !== '1').length, corriendo: b.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length }; });
  expect(r).toEqual({ ocultos: 0, corriendo: 0 });
});

// ── Guardado cuando los dos equipos tocan lo mismo ──
const ITEM = 'mensual:2026-12';
// Combina con la función real del sync (ancestro + los dos lados), en los dos órdenes, y devuelve el ítem combinado de cada orden.
const combinar = (page, preparar, a, b) => page.evaluate(([pre, a, b, K]) => {
  const cl = o => JSON.parse(JSON.stringify(o)), base = cl(S), f = t => (0, eval)('(' + t + ')');
  f(pre)(base.reportes.items[K]);
  const x = cl(base), y = cl(base); f(a)(x.reportes.items[K]); f(b)(y.reportes.items[K]);
  return [[x, y], [y, x]].map(([l, c]) => _mergeStates(cl(base), cl(l), cl(c)).reportes.items[K]);
}, [preparar.toString(), a.toString(), b.toString(), ITEM]);

const AMBOS = (a, b) => new RegExp('(?=[\\s\\S]*' + a + ')(?=[\\s\\S]*' + b + ')');
const PRONTO = { timeout: 1800 };   // lo tecleado se guarda a los 450 ms; más tarde el guardado real de la prueba ya relee la nube falsa

test.describe('Revisiones: los dos equipos tocan lo mismo', () => {
  test('1a: el mismo renglón de mantener, cambiar o probar editado en los dos no pierde ninguno', async ({ cmPage }) => {
    const r = await combinar(cmPage, it => { it.mantener = [{ id: 'm1', text: 'Base', why: '', from: '' }]; it.cambiar = []; it.probar = [{ id: 'l_pro_v1.5', text: 'Con punto', why: '', from: '' }]; },
      it => { it.mantener[0].text = 'AAA'; it.cambiar.push({ id: 'p_cam_sueno', text: 'Sugerido AAA', why: '', from: '' }); it.probar[0].text = 'Punto AAA'; },
      it => { it.mantener[0].text = 'BBB'; it.cambiar.push({ id: 'p_cam_sueno', text: 'Sugerido BBB', why: '', from: '' }); it.probar[0].text = 'Punto BBB'; });
    for (const it of r) for (const l of [it.mantener, it.cambiar, it.probar]) { expect(l).toHaveLength(1); expect(l[0].text).toContain('AAA'); expect(l[0].text).toContain('BBB'); }
  });

  test('1c: «Mi veredicto» vaciado en uno y editado en el otro: queda lo editado, en los dos órdenes', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S.reportes.items['mensual:2026-12'].veredicto.manual = { texto: 'base', el: '2026-12-01T00:00:00Z' }; });
    // acá se vacía y allá llega editado con la ventana abierta
    await abrir(cmPage, 'mensual', '2026-12');
    await ir(cmPage, OV + ' [data-w="man"]');
    await cmPage.locator(OV + ' [data-w="man"]').fill('');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.veredicto.manual = { texto: 'editado allá', el: 'x' }; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    await cmPage.locator(OV + ' [data-w="agr"]').focus();
    await expect.poll(async () => ((await item(cmPage, ITEM)).veredicto.manual || {}).texto).toBe('editado allá');
    await cmPage.keyboard.press('Escape');
    // vaciado guardado antes de sincronizar: lo que queda en S tiene que perder contra lo editado al combinar
    await abrir(cmPage, 'mensual', '2026-12');
    await ir(cmPage, OV + ' [data-w="man"]');
    await cmPage.locator(OV + ' [data-w="man"]').fill(''); await cmPage.keyboard.press('Escape');
    const vacio = (await item(cmPage, ITEM)).veredicto.manual;
    const r = await cmPage.evaluate(([v, K]) => {
      const cl = o => JSON.parse(JSON.stringify(o)), base = cl(S); base.reportes.items[K].veredicto.manual = { texto: 'base', el: 'a' };
      const x = cl(base), y = cl(base); x.reportes.items[K].veredicto.manual = v; y.reportes.items[K].veredicto.manual = { texto: 'BBB', el: 'b' };
      return [[x, y], [y, x]].map(([l, c]) => (_mergeStates(cl(base), cl(l), cl(c)).reportes.items[K].veredicto.manual || {}).texto);
    }, [vacio, ITEM]);
    expect(r).toEqual(['BBB', 'BBB']);
  });

  test('1b: ventana abierta: mantener se combina con lo que llega, sin repetirse al seguir escribiendo', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S.reportes.items['mensual:2026-12'].mantener = [{ id: 'm1', text: 'Base', why: '', from: '' }]; });
    await abrir(cmPage, 'mensual', '2026-12');
    const c = cmPage.locator(OV + ' [data-w="ed"][data-id="m1"]');
    await ir(cmPage, OV + ' [data-w="ed"][data-id="m1"]');
    await c.fill('MIO');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.mantener[0].text = 'DEL OTRO'; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    const txt = async () => (await item(cmPage, ITEM)).mantener[0].text;
    await expect.poll(txt, PRONTO).toMatch(AMBOS('MIO', 'DEL OTRO'));
    await c.fill('MIO largo');
    await expect.poll(txt).toContain('MIO largo');
    expect((await txt()).match(/MIO/g)).toHaveLength(1); expect((await txt()).match(/DEL OTRO/g)).toHaveLength(1);
    await expect(cmPage.locator(OV + ' [data-otro]')).toBeVisible({ timeout: 8000 });
    await ir(cmPage, OV + ' [data-w="agr"]');
    await cmPage.locator(OV + ' [data-w="agr"]').focus();
    await expect(c).toHaveValue(/MIO largo[\s\S]*DEL OTRO/);
  });

  test('1b: ventana abierta: «Lo más importante» junta los dos en un renglón', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2026-12');
    const c = cmPage.locator(OV + ' [data-w="lmi"]');
    await ir(cmPage, OV + ' [data-w="lmi"]');
    await c.fill('MIO');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.lmi = 'DEL OTRO'; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    const txt = async () => (await item(cmPage, ITEM)).lmi;
    await expect.poll(txt, PRONTO).toMatch(AMBOS('MIO', 'DEL OTRO'));
    await c.fill('MIO largo'); await expect.poll(txt).toContain('MIO largo');
    await cmPage.locator(OV + ' [data-w="agr"]').focus();
    await expect(c).toHaveValue('MIO largo · DEL OTRO');
    await c.fill('MIO largo · DEL OTRO ya');
    await cmPage.keyboard.press('Escape');
    expect(await txt()).toBe('MIO largo · DEL OTRO ya');
    await abrir(cmPage, 'mensual', '2026-12'); await expect(c).toHaveValue('MIO largo · DEL OTRO ya');
  });

  test('1b: ventana abierta: el texto de una pregunta renombrada en los dos conserva ambos', async ({ cmPage }) => {
    await cmPage.evaluate(() => { S.reportes.config.preguntas = [{ id: 'q1', periodo: 'mensual', texto: 'Base', orden: 1 }]; });
    await abrir(cmPage, 'mensual', '2026-12');
    await ir(cmPage, OV + ' [data-x="edit"]');
    await cmPage.locator(OV + ' [data-x="edit"]').click();
    const c = cmPage.locator(OV + ' [data-w="qt"]').first();
    await c.fill('MIA');
    await remoto(cmPage, o => { o.reportes.config.preguntas[0].texto = 'OTRA'; });
    const txt = () => cmPage.evaluate(() => S.reportes.config.preguntas[0].texto);
    await expect.poll(txt, PRONTO).toMatch(AMBOS('MIA', 'OTRA'));
    await c.fill('MIA larga'); await expect.poll(txt).toContain('MIA larga');
    expect((await txt()).match(/MIA/g)).toHaveLength(1);
    await cmPage.locator(OV + ' [data-x="edit"]').click(); await cmPage.locator(OV + ' [data-x="edit"]').click();
    await expect(c).toHaveValue('MIA larga · OTRA');
  });

  test('1b: lo que el otro equipo sacó mientras se escribía acá vuelve con lo escrito', async ({ cmPage }) => {
    await cmPage.evaluate(() => { const it = S.reportes.items['mensual:2026-12']; it.mantener = [{ id: 'm1', text: 'Base', why: '', from: '' }]; it.aprendizajes = [{ id: 'a1', seccion: 'Salud', error: '', aprendizaje: '', propuesta: '', convertidoA: null }]; });
    await abrir(cmPage, 'mensual', '2026-12');
    await ir(cmPage, OV + ' [data-w="ed"][data-id="m1"]');
    await cmPage.locator(OV + ' [data-w="ed"][data-id="m1"]').fill('MIO');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.mantener = []; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    await expect.poll(async () => ((await item(cmPage, ITEM)).mantener[0] || {}).text, PRONTO).toBe('MIO');
    await ir(cmPage, OV + ' [data-w="apr"]');
    await cmPage.locator(OV + ' [data-w="apr"]').first().fill('No dormir tarde');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.aprendizajes = []; it.editadoEn = '2027-01-03T19:00:00.000Z'; });
    await expect.poll(async () => ((await item(cmPage, ITEM)).aprendizajes[0] || {}).error).toBe('No dormir tarde');
    expect((await item(cmPage, ITEM)).aprendizajes[0].seccion).toBe('Salud');
  });

  test('1b: el aviso de «ya se juntó» no sale si acá no se escribió nada', async ({ cmPage }) => {
    await abrir(cmPage, 'mensual', '2026-12');
    await remoto(cmPage, o => { const it = o.reportes.items['mensual:2026-12']; it.agradecimientos = 'Solo allá'; it.editadoEn = '2027-01-03T18:00:00.000Z'; });
    await expect(cmPage.locator(OV + ' [data-w="agr"]')).toHaveValue('Solo allá', { timeout: 8000 });
    await expect(cmPage.locator(OV + ' [data-otro]')).toBeHidden();
  });
});

test.describe('Revisiones: semana en curso, año guardado aparte y celular', () => {
  test('2: desde «Hechas» se abre el reporte de la semana en curso y entrar normal no cambia', async ({ cmPage, consoleErrors }) => {
    await cmPage.clock.setFixedTime(new Date(2027, 0, 6, 12, 0));
    await cmPage.evaluate(() => { const x = CMReportes.repItemNuevo('semanal', '2027-W01'); x.agradecimientos = 'De la semana en curso'; x.editadoEn = '2027-01-05T10:00:00.000Z'; S.reportes.items['semanal:2027-W01'] = x; });
    await abrir(cmPage, 'mensual', '2026-12');
    await cmPage.locator(OV + ' [data-x="hist"]').click();
    await cmPage.locator(OV + ' .hr [data-t="semanal"][data-k="2027-W01"]').click();
    await expect(cmPage.locator(SEM + '.show .cm-ov-title')).toContainText('Semana 1 ·');
    await expect(cmPage.locator(SEM + ' [data-w="agr"]')).toHaveValue('De la semana en curso');
    await cmPage.locator(SEM + ' [data-w="agr"]').fill('Editado'); await cmPage.keyboard.press('Escape');
    expect((await item(cmPage, 'semanal:2027-W01')).agradecimientos).toBe('Editado');
    expect(await cmPage.evaluate(() => Object.keys(S.revisionSemanal))).toEqual([]);
    await cmPage.evaluate(() => RevisionPeriodo.abrir('semanal'));
    await expect(cmPage.locator(SEM + '.show .cm-ov-title')).toContainText('Semana 53');
    expect(consoleErrors).toEqual([]);
  });

  test('5: año guardado aparte: se ve lo decidido, lo más importante y las promesas', async ({ cmPage, consoleErrors }) => {
    await cmPage.evaluate(() => {
      const x = CMReportes.repItemNuevo('anual', '2026');
      Object.assign(x, { editadoEn: '2027-01-02T00:00:00Z', mantener: [{ id: 'm', text: 'MANTXT', why: '', from: '' }], cambiar: [{ id: 'c', text: 'CAMTXT' }], probar: [{ id: 'p', text: 'PROTXT' }], lmi: 'LMITXT', promesas: [{ id: 'v', text: 'VIEJATXT', done: true, resuelta: true }] });
      S.reportes.items['anual:2026'] = x;
      const y = CMReportes.repItemNuevo('anual', '2027'); y.promesas = [{ id: 'm', text: 'PROMTXT', done: false }]; y.editadoEn = 'x'; S.reportes.items['anual:2027'] = y;
      // como lo entrega el cálculo con el año sin cargar: solo la cabecera, sin números ni sugeridos
      const M = window.CMRevPer; window.CMRevPer = Object.assign({}, M, { rpRevision: (...a) => { const m = M.rpRevision(...a); return { periodo: m.periodo, clave: m.clave, etiqueta: m.etiqueta, rango: m.rango, comparaCon: m.comparaCon, enCurso: false, diasTotales: m.diasTotales, diasPasados: m.diasPasados, sinCargar: { anios: [2026] } }; } });
    });
    await abrir(cmPage, 'anual', '2026');
    const b = cmPage.locator(OV + ' .cm-ov-body');
    await expect(b).toContainText('Los números de 2026 todavía no están cargados');
    await expect(b.locator('[data-w="ed"]')).toHaveCount(3);
    for (const [k, v] of [['man', 'MANTXT'], ['cam', 'CAMTXT'], ['pro', 'PROTXT']]) await expect(b.locator('[data-w="ed"][data-k="' + k + '"]')).toHaveValue(v);
    await expect(b.locator('[data-w="lmi"]')).toHaveValue('LMITXT');
    await expect(b.locator('[data-h="propias"]')).toContainText('VIEJATXT');
    await expect(b.locator('[data-h="prom"]')).toContainText('PROMTXT');
    await textoRaro(cmPage, OV);
    await capturar(cmPage, 'guardado-aparte-' + cmPage.viewportSize().width, true);
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await capturar(cmPage, 'guardado-aparte-390', true);
    expect(consoleErrors).toEqual([]);
  });

  test('3: a 390 «Dónde estuvo el tiempo» no pisa la barra ni deja renglones sueltos', async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await cmPage.evaluate(() => {
      const M = window.CMRevPer; window.CMRevPer = Object.assign({}, M, { rpRevision: (...a) => { const m = M.rpRevision(...a); m.energiaFoco.reparto = { respondidos: 200, sinRespuesta: 2, filas: [
        { id: 'pantalla', nombre: 'Pantalla/distracción', pct: 38, antPct: 17 }, { id: 'f', nombre: 'Tiempo con la familia y amigos de la fac', pct: 12, antPct: 13 }, { id: 'g', nombre: 'Gym', pct: 11, antPct: 18 }] }; return m; } });
    });
    await abrir(cmPage, 'mensual', '2026-12');
    await cmPage.locator(OV + ' .tabsm [data-k="b"]').click();
    const filas = await cmPage.evaluate(() => [...document.querySelectorAll('#ov-revision-periodo [data-s="5"] .cat')].filter(f => f.children.length === 4 && f.querySelector('.bar')).map(f => {
      const [n, bar, pc, d] = f.children, r = document.createRange(); r.selectNodeContents(n);
      const t = [...r.getClientRects()], B = bar.getBoundingClientRect(), a = n.getBoundingClientRect(), mismo = e => { const q = e.getBoundingClientRect(); return q.top < a.bottom && q.bottom > a.top; };
      return { pisa: t.some(q => q.right > B.left - 2 && q.bottom > B.top && q.top < B.bottom), juntos: [bar, pc, d].every(mismo) };
    }));
    expect(filas).toHaveLength(3);
    for (const f of filas) expect(f).toEqual({ pisa: false, juntos: true });
    if (CAP) { const h = cmPage.locator(OV + ' [data-s="5"] .hx', { hasText: 'de tu tiempo' }).first(); await h.scrollIntoViewIfNeeded(); await cmPage.waitForTimeout(2200); await h.screenshot({ path: CAP + '/tiempo-390.png' }); }
  });

  test('4b: a 390 la semana tiene las pestañas y «Cerrar el año» de 44 px de alto', async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await cmPage.evaluate(() => RevisionPeriodo.abrir('semanal')); await expect(cmPage.locator(SEM + '.show')).toBeVisible();
    const b = cmPage.locator(SEM + ' .rsm-tabs button:visible, ' + SEM + ' [data-a="cierre-anual"]:visible');
    await expect(cmPage.locator(SEM + ' [data-a="cierre-anual"]')).toBeVisible();
    const altos = await b.evaluateAll(l => l.map(e => e.offsetHeight));
    expect(altos.length).toBeGreaterThanOrEqual(4); expect(Math.min(...altos)).toBeGreaterThanOrEqual(44);
  });

  test('4: a 390 cada botón tiene 44×44 de toque propio, sin superponerse', async ({ cmPage }) => {
    test.setTimeout(120000);
    await cmPage.emulateMedia({ reducedMotion: 'reduce' });
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await cmPage.evaluate(() => {
      S.reportes.config.preguntas = [1, 2, 3].map(i => ({ id: 'q' + i, periodo: 'mensual', texto: 'Pregunta ' + i, orden: i }));
      const x = CMReportes.repItemNuevo('mensual', '2027-01'); x.promesas = [1, 2, 3].map(i => ({ id: 'a' + i, text: 'Promesa ' + i, done: false })); S.reportes.items['mensual:2027-01'] = x;
      const it = S.reportes.items['mensual:2026-12']; it.mantener = [{ id: 'm1', text: 'Uno', why: '', from: '' }, { id: 'm2', text: 'Dos', why: '', from: '' }];
      it.aprendizajes = [{ id: 'a1', seccion: 'Vida', error: 'x', aprendizaje: 'y', propuesta: 'z', convertidoA: null }];
    });
    await abrir(cmPage, 'mensual', '2026-12');
    // 44×44 centrado en el control: los bordes del medio y las esquinas (metidas lo que come el redondeo) caen en él; si dos zonas se pisaran, alguno caería en la otra.
    const medir = () => cmPage.evaluate(() => {
      const ov = document.querySelector('#ov-revision-periodo'), malos = [];
      const puntos = [[0, 0], [-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5], [-15, -15], [15, -15], [-15, 15], [15, 15]];
      for (const e of ov.querySelectorAll('button, summary, select, input[type=checkbox]')) {
        if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
        const caja = e.closest('details'); if (caja && !e.matches('summary')) caja.open = true;
        const toca = e.matches('input') ? e.closest('label') || e : e;
        if (!e.matches('.cm-ov-close')) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });   // la X es fija
        const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const falla = puntos.some(([dx, dy]) => { const q = document.elementFromPoint(cx + dx, cy + dy); return !(q && (q === toca || toca.contains(q))); });
        if (falla && !(e.closest('.tr') && (cx < 90 || cx > innerWidth - 90))) malos.push((e.className || e.tagName) + '/' + (e.dataset.x || e.textContent.trim().slice(0, 20)) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' → ' + puntos.map(([dx, dy]) => { const q = document.elementFromPoint(cx + dx, cy + dy); return q && (q === toca || toca.contains(q)) ? '' : dx + ',' + dy + ':' + (q && (q.className || q.tagName)); }).filter(Boolean).join(' '));
      }
      return [...new Set(malos)];
    });
    const todo = {};
    await cmPage.locator(OV + ' [data-x="hist"]').click(); await expect(cmPage.locator(OV + ' .hist .hr').first()).toBeVisible();
    todo.numeros = await medir();
    await cmPage.locator(OV + ' [data-x="hist"]').click(); await expect(cmPage.locator(OV + ' .hist .hr')).toHaveCount(0);
    await cmPage.locator(OV + ' .tabsm [data-k="b"]').click(); todo.aprendido = await medir();
    await cmPage.locator(OV + ' .tabsm [data-k="c"]').click(); todo.sigue = await medir();
    await cmPage.locator(OV + ' [data-x="edit"]').click(); todo.preguntas = await medir();
    expect(todo).toEqual({ numeros: [], aprendido: [], sigue: [], preguntas: [] });
    if (CAP) for (const [n, s] of [['toque-preguntas-390', '[data-h="preg"]'], ['toque-mcp-390', '[data-h="mcp"]'], ['toque-promesas-390', '[data-h="prom"]']]) await cmPage.locator(OV + ' ' + s).screenshot({ path: CAP + '/' + n + '.png' });
  });
});

// ── Capturas (solo con CAPTURAS=<carpeta>) ──
async function capturar(page, nombre, todo) {
  if (!CAP) return;
  await page.evaluate(() => document.querySelectorAll('.cm-overlay.show .rv').forEach(e => e.classList.add('in')));
  await page.waitForTimeout(2600);
  if (!todo) return page.screenshot({ path: CAP + '/' + nombre + '.png' });
  const vp = page.viewportSize(), h = await page.evaluate(() => { const b = document.querySelector('.cm-overlay.show .cm-ov-body'); return b.scrollHeight + 90; });
  await page.setViewportSize({ width: vp.width, height: Math.min(15000, h) }); await page.waitForTimeout(1200);
  await page.screenshot({ path: CAP + '/' + nombre + '.png' }); await page.setViewportSize(vp);
}
for (const [p, c, nom] of [['mensual', '2026-12', 'mes-12'], ['anual', '2026', 'anio-2026'], ['trimestral', '2026-T4', 'tri-T4'], ['semestral', '2026-S2', 'smt-S2'], ['semanal', '2026-W53', 'sem-W53']]) {
  test('captura ' + nom, async ({ cmPage }) => {
    test.skip(!CAP, 'solo a pedido'); test.setTimeout(120000);
    await cmPage.evaluate(() => { S.reportes.config.preguntas = ['mensual', 'anual', 'trimestral', 'semestral'].flatMap(p => CMReportes.REP_PREGUNTAS_SUGERIDAS[p].slice(0, 4).map((texto, i) => ({ id: p + i, periodo: p, texto, orden: i }))); S.reportes.items['anual:2026'] = Object.assign(CMReportes.repItemNuevo('anual', '2026'), { respuestas: { anual0: { pregunta: 'x', texto: 'Terminar lo que empiezo.' } } }); });
    await cmPage.setViewportSize({ width: 1280, height: 900 });
    await cmPage.evaluate(([p, c]) => { RevisionPeriodo.abrir(p, c); }, [p, c]);
    if (nom === 'mes-12' || nom === 'anio-2026') { await cmPage.waitForTimeout(550); await cmPage.screenshot({ path: CAP + '/mitad-animacion-' + nom + '-1280.png' }); }
    await capturar(cmPage, nom + '-1280', true);
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await abrir(cmPage, p, c);
    if (p === 'semanal') return capturar(cmPage, nom + '-390', true);
    for (const t of ['a', 'b', 'c']) { await cmPage.locator(OV + ' .tabsm [data-k="' + t + '"]').click(); await capturar(cmPage, nom + '-390-' + t, true); }
  });
}
