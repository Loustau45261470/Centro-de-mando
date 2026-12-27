// Red ampliada, tareas del día, proyectos, metas del mes y trimestrales: entran en la red de bajas, el vigilante de la nube y el
// panel, sin que vuelva ni avise algo borrado, movido o completado a propósito. Datos inventados.
'use strict';
const zlib = require('zlib');
const R = require('../red-bajas.js');
const { vigilar } = require('../vigia-nube.js');
const N = require('./support/nube-realista');
const { completeLoginOverlay } = require('./support/fixtures');

const { test, expect, idle, quieto, base } = N;

const it = (id, extra) => Object.assign({ id }, extra);
const copia = (o) => JSON.parse(JSON.stringify(o));
const ids = (l) => (l || []).map((x) => x.id);
const claves = (f) => f.map((x) => x.k).sort();
const nodo = (id, children) => it(id, { label: 'Nodo ' + id, description: '', notes: '', done: false, dueDate: '', children: children || [] });

const todo = () => ({
  goals: { '2026-12-01': [it('g1', { text: 'Tarea uno' }), { text: 'vieja sin id' }], '2026-12-02': [it('rep:r1:2026-12-02', { text: 'Repetida', repId: 'r1' })] },
  proyectos: { vida: [nodo('P', [nodo('C', [nodo('D')])]), nodo('Q')], finanzas: null },
  monthlyGoals: { vida: { '2026-12': [it(1, { text: 'Meta del mes' })] }, ia: { '2026-12': [it(1, { text: 'Otra meta' })] } },
  quarterlyObjectives: { activePeriod: 't1-2026', periods: [
    { id: 't1-2026', label: 'T1 2026', objectives: [it(1, { text: 'Objetivo T1' })] },
    { id: 't2-2026', label: 'T2 2026', objectives: [it(1, { text: 'Objetivo T2' })] },
  ] },
});
const CLAVES = ['goals|g1', 'goals|rep:r1:2026-12-02', 'monthlyGoals|ia|2026-12|1', 'monthlyGoals|vida|2026-12|1', 'proyectos|C', 'proyectos|D',
  'proyectos|P', 'proyectos|Q', 'qPeriodos|t1-2026', 'qPeriodos|t2-2026', 'quarterlyObjectives|t1-2026|1', 'quarterlyObjectives|t2-2026|1'];
const vacio = () => ({ goals: {}, proyectos: { vida: null, finanzas: null }, monthlyGoals: {} });

test.describe('puro', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('claves sin fecha ni padre; nombres; nada es plata', () => {
    expect([...R.ids(todo()).keys()].sort()).toEqual(CLAVES);
    for (const k of CLAVES) {
      expect(R.resumen([k]), k).not.toMatch(/^1 (goals|proyectos|monthlyGoals|quarterlyObjectives|qPeriodos)/);
      expect(R.esPrincipal(k), k).toBe(false);
    }
    expect(R.ids(todo()).get('proyectos|P').children, 'el nodo no repite su subárbol').toEqual([]);
  });

  test('todo perdido: cada cosa a su día, su padre y su período, sin duplicar', () => {
    const nube = todo(), local = vacio(), antes = JSON.stringify([local, nube]);
    const f = R.faltantes(nube, local, {});
    expect(claves(f)).toEqual(CLAVES);
    const out = R.reponer(local, nube, f), esperado = todo();
    esperado.goals['2026-12-01'].pop();
    expect(out.goals).toEqual(esperado.goals);
    expect(out.proyectos).toEqual(esperado.proyectos);
    expect(out.monthlyGoals).toEqual(esperado.monthlyGoals);
    expect(out.quarterlyObjectives.periods).toEqual(esperado.quarterlyObjectives.periods);
    expect(JSON.stringify([local, nube]), 'las entradas no cambian').toBe(antes);
    expect(R.reponer(out, nube, f), 'reponer dos veces no duplica').toEqual(out);
  });

  test('mover de día, de padre o de sección y renombrar q→t no es borrar ni faltar', () => {
    const a = todo(), b = todo();
    a.quarterlyObjectives.periods[0].id = 'q1-2026';
    b.goals = { '2026-12-09': b.goals['2026-12-01'].concat(b.goals['2026-12-02']) };
    const [P, Q] = b.proyectos.vida;
    Q.children.push(P.children.pop());
    b.proyectos.vida = [Q]; b.proyectos.finanzas = [P];
    expect(R.anotar({}, R.ids(a), R.ids(b), 1).cambio).toBe(false);
    expect(R.faltantes(a, b, {})).toEqual([]);
    expect(R.faltantes(b, a, {})).toEqual([]);
  });

  test('lo perdido vuelve bajo su padre aunque el padre se haya mudado', () => {
    const nube = todo(), local = todo();
    const P = local.proyectos.vida.shift(); P.children = [];
    local.proyectos.ia = [P];
    const out = R.reponer(local, nube, R.faltantes(nube, local, {}));
    expect(ids(out.proyectos.ia[0].children)).toEqual(['C']);
    expect(ids(out.proyectos.ia[0].children[0].children)).toEqual(['D']);
    expect(ids(out.proyectos.vida)).toEqual(['Q']);
  });

  test('borrar una carpeta es baja de todo lo de adentro, incluso lo que sumó otro equipo', () => {
    const nube = todo(), local = todo();
    local.proyectos.vida.shift();
    const { bajas } = R.anotar({}, R.ids(nube), R.ids(local), 1);
    expect(Object.keys(bajas).sort()).toEqual(['proyectos|C', 'proyectos|D', 'proyectos|P']);
    nube.proyectos.vida[0].children[0].children.push(nodo('NUEVO', [nodo('MAS')]));
    expect(R.faltantes(nube, local, bajas)).toEqual([]);
  });

  test('borrar un período manual cuenta sus metas; una meta borrada no vuelve con su período', () => {
    const nube = todo(), local = todo();
    local.quarterlyObjectives.periods.shift();
    expect(R.faltantes(nube, local, R.anotar({}, R.ids(nube), R.ids(local), 1).bajas)).toEqual([]);
    const out = R.reponer(local, nube, R.faltantes(nube, local, { 'quarterlyObjectives|t1-2026|1': 1 }));
    expect(out.quarterlyObjectives.periods.map((p) => [p.id, ids(p.objectives)])).toEqual([['t1-2026', []], ['t2-2026', [1]]]);
  });

  test('carpeta de fábrica: con otro id en cada equipo no se repone; con algo adentro sí', () => {
    const fab = (id, hijos) => ({ proyectos: { vida: [it(id, { label: 'Proyectos personales', description: '', notes: '', children: hijos || [] })] } });
    expect(R.faltantes(fab('viejo'), fab('nuevo'), {})).toEqual([]);
    expect(claves(R.faltantes(fab('viejo', [nodo('h')]), fab('nuevo'), {}))).toEqual(['proyectos|h', 'proyectos|viejo']);
    expect(claves(R.faltantes(fab('viejo'), { proyectos: { vida: null } }, {}))).toEqual(['proyectos|viejo']);
    const lleno = fab('viejo', [nodo('h')]);   // el vigilante tampoco la calla
    expect(R.fabricaRepetida('proyectos|viejo', R.ids(lleno).get('proyectos|viejo'), fab('nuevo'), R.rutas(lleno))).toBe(false);
  });
});

// ── Vigilante de la nube ──
function servidor() {
  const docs = new Map(), avisos = [];
  const ref = (id) => ({ get: async () => ({ data: () => (docs.has(id) ? copia(docs.get(id)) : undefined) }), set: async (d) => { docs.set(id, copia(d)); } });
  const col = { doc: ref, where: (_c, _o, desde) => ({ where: (_c2, _o2, hasta) => ({ get: async () => ({ docs: [...docs.keys()]
    .filter((k) => k >= desde && k < hasta).map((k) => ({ id: k, data: () => copia(docs.get(k)) })) }) }) }) };
  const db = { collection: () => col, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d) }) };
  let ahora = Date.UTC(2026, 11, 24, 12), ver = 0;
  const correr = async (st) => {
    ahora += 5 * 60000; if (st) ver++;
    if (st) docs.set('__nube', { state: JSON.stringify(st), _wid: 'w' + ver, _savedAt: ver });
    await vigilar({ data: docs.get('__nube'), db, now: ahora, enviar: async (title, body) => { avisos.push(body); return true; } });
  };
  return { docs, avisos, correr, perdidos: () => (docs.get('vigia_perdidos') || {}).items || {} };
}
const gz = (o) => zlib.gzipSync(Buffer.from(JSON.stringify(o))).toString('base64');

test.describe('vigilante', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('memoria de la versión anterior: lo recién protegido no avisa', async () => {
    const s = servidor();
    s.docs.set('vigia_estado', { f: 2, v: 'x', n: 0, z: gz({ ids: {}, sos: {}, avisados: [], en: {} }) });
    await s.correr(todo()); await s.correr();
    expect(s.avisos).toEqual([]);
  });

  test('movido, renombrado, borrado en un equipo o archivado por año: no avisa', async () => {
    const s = servidor();
    const antes = todo();
    antes.goals['2025-03-01'] = [it('viejo', { text: 'De otro año' })];
    await s.correr(antes);
    const st = todo();
    st.goals = { '2026-12-09': st.goals['2026-12-01'].concat(st.goals['2026-12-02']) };
    st.proyectos = { vida: [st.proyectos.vida[1]], ia: null };   // P y todo lo de adentro, borrados
    s.docs.set('vigia_bajas_pc', { b: { 'proyectos|P': Date.UTC(2026, 11, 24, 12) } });   // solo la carpeta: lo de adentro queda explicado con ella
    s.docs.set('archive_2025', { fmt: 2, stateZ: gz({ d: { goals: [['2025-03-01', antes.goals['2025-03-01']]] } }) });
    await s.correr(st); await s.correr(); await s.correr();
    expect(s.avisos).toEqual([]);
    expect(s.perdidos()).toEqual({});
  });

  test('desaparecen: avisa y guarda la copia con el día y el padre', async () => {
    const s = servidor();
    await s.correr(todo());
    const st = todo(); delete st.goals['2026-12-01']; st.proyectos.vida[0].children = []; st.monthlyGoals.ia = {};
    await s.correr(st); await s.correr();
    expect(s.avisos).toHaveLength(1);
    expect(s.avisos[0]).toContain('1 tarea del día');
    expect(s.avisos[0]).toContain('2 proyectos o tareas de proyecto');
    const p = s.perdidos();
    expect(Object.keys(p).sort()).toEqual(['goals|g1', 'monthlyGoals|ia|2026-12|1', 'proyectos|C', 'proyectos|D']);
    expect(p['goals|g1'].en).toBe('goals.2026-12-01');
    expect([p['proyectos|C'].en, p['proyectos|D'].en]).toEqual(['proyectos.vida.P', 'proyectos.vida.C']);
    expect(JSON.parse(p['proyectos|C'].r).children).toEqual([]);
  });
});

// ── En la app: se borra, mueve y completa con las funciones de cada pantalla ──
const nube = (p) => p.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
const bajas = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('_bajasManuales') || '{}')).sort());
const eventos = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'bajas-frenadas'));
const forma = (st) => {
  const arbol = (l) => (l || []).map((n) => [n.id, arbol(n.children)]);
  const dias = {};
  Object.entries(st.goals).forEach(([f, l]) => { if (l.length) dias[f] = l.map((g) => g.text).sort(); });
  return {
    dias, vida: arbol(st.proyectos.vida), ia: arbol(st.proyectos.ia),
    mes: Object.fromEntries(['vida', 'ia'].map((s) => [s, ids((st.monthlyGoals[s] || {})['2026-12'])])),
    trimestres: st.quarterlyObjectives.periods.map((x) => [x.id, ids(x.objectives)]),
  };
};

// Fechas relativas al día activo de la app: ayer, hoy, mañana y pasado.
async function sembrarApp(p) {
  await idle(p);
  const d = await p.evaluate(() => {
    const dia = (n) => { const x = new Date(getActiveDate() + 'T00:00:00'); x.setDate(x.getDate() + n); return localStr(x); };
    const d = { ayer: dia(-1), hoy: dia(0), man: dia(1), pas: dia(2) };
    const t = (id, extra) => Object.assign({ id, text: 'T ' + id, done: false, priority: 'mid', q: 'ni' }, extra);
    const n = (id, children, extra) => Object.assign({ id, label: 'Nodo ' + id, icon: '📄', description: '', notes: '', detailOpen: false, done: false, priority: '', dueDate: '', children: children || [] }, extra);
    S.goals = {
      [d.ayer]: [t('a1'), t('a2'), t('a3'), t('a4')],
      [d.hoy]: [t('h1'), t('h2'), t('h3'), t('h4'), t('h5', { fromTask: 'F', fromTab: 'vida' })],
      [d.man]: [t('m1')],
    };
    S.goalRepeats = [];
    S.proyectos = { vida: [n('P', [n('C', [n('D')]), n('E')]), n('Q'), n('F', [], { dueDate: d.hoy, tipo: 'tarea' })], finanzas: null, salud: null, conocimiento: null, ia: [n('I')] };
    S.monthlyGoals = { vida: { '2026-12': [{ id: 11, text: 'uno', done: false }, { id: 12, text: 'dos', done: false }] }, ia: { '2026-12': [{ id: 11, text: 'tres', done: false }] } };
    S.quarterlyObjectives = { activePeriod: 't1-2027', periods: [
      { id: 'q4-2026', label: 'Q4 2026', objectives: [{ id: 1, text: 'viejo', done: false, category: null }] },
      { id: 't1-2027', label: 'T1 2027', objectives: [{ id: 1, text: 'uno', done: false, category: null }, { id: 2, text: 'dos', done: false, category: null }] },
      { id: 'p-x', label: 'Manual', objectives: [{ id: 1, text: 'manual', done: false, category: null }] },
    ] };
    saveState();
    return d;
  });
  await idle(p);
  await p.evaluate(() => { localStorage.removeItem('_bajasManuales'); localStorage.setItem('_syncEvents', '[]'); });
  return d;
}

test.describe('app', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('lo que se pierde sin borrarlo se repone al guardar, en su lugar', async ({ cmPage: p, consoleErrors }) => {
    const d = await sembrarApp(p);
    const antes = forma(await nube(p));
    await p.evaluate(async (d) => {   // se pierden sin que nadie los borre (sin saveState)
      delete S.goals[d.ayer];
      S.goals[d.hoy] = S.goals[d.hoy].filter((x) => x.id !== 'h1');
      S.proyectos.vida[0].children = [];
      S.proyectos.ia = null;
      S.monthlyGoals = {};
      S.quarterlyObjectives.periods.splice(1, 1);
      S.quarterlyObjectives.periods[0].objectives = [];
      _bajasRetomar();   // como un reemplazo que no hizo el usuario
      await _fbDoSave();
    }, d);
    expect(forma(await nube(p))).toEqual(antes);
    expect((await eventos(p)).length).toBe(1);
    expect(consoleErrors).toEqual([]);
  });

  test('completar, borrar, mover y deshacer con la app no vuelve, no duplica ni avisa', async ({ cmPage: p, consoleErrors }) => {
    const d = await sembrarApp(p);
    p.on('dialog', (x) => x.accept());
    await p.evaluate(async (d) => {
      const idx = (f, id) => S.goals[f].findIndex((g) => g.id === id);
      toggleGoal(d.hoy, idx(d.hoy, 'h1'));
      toggleGoal(d.ayer, idx(d.ayer, 'a1'));                 // arrastrada hecha: pasa a hoy
      pendConfirmar(d.ayer, 'a2');                           // después pushRemaining la pasa a mañana con su mismo id
      _tareaMoverUndo(d.ayer, 'a3', d.pas, false);
      pendDescartar(d.ayer, 'a4');
      deleteGoal(d.hoy, idx(d.hoy, 'h2'));
      openGoalRepeat(d.hoy, idx(d.hoy, 'h4'));
      _grFillDays('goalRepDays', [0, 1, 2, 3, 4, 5, 6]); saveGoalRepeat();   // h4 pasa a 'rep:…'
      renderGoals();                                          // crea la instancia de mañana
      openGoalRepeat(d.hoy, S.goals[d.hoy].findIndex((g) => g.repId)); stopGoalRepeat();
      Proyectos.findById('vida', 'F').dueDate = d.pas; Proyectos.save('vida');   // la limpieza automática saca h5 de hoy
      renderGoals();
      pushRemaining();                                        // todo lo pendiente de hoy, a mañana
      CMRevisionSemanal.moverMeta(d.man, 'm1');              // revisión semanal: mueve con su mismo id
      Proyectos.openMove('vida', 'C'); [...document.querySelectorAll('.proy-move-sec')].find((b) => b.textContent === 'IA').click(); proyMoveConfirm();
      Proyectos.openMove('vida', 'E'); [...document.querySelectorAll('.proy-move-item')].find((b) => b.textContent.includes('Nodo Q')).click(); proyMoveConfirm();
      Proyectos.removeById('vida', 'P');
      PROY_VOICE.deleteProject('Nodo I');
      deleteMonthlyGoal('vida', '2026-12', 0);
      toggleMonthlyGoal('ia', '2026-12', 0);
      deleteQObj('t1-2027', 2);
      toggleQObj('t1-2027', 1);
      borrarPeriodo('p-x');
      _migrateQToT(); saveState();
    }, d);
    await idle(p);
    const st = await nube(p), queda = forma(st);
    expect(queda.vida).toEqual([['Q', [['E', []]]], ['F', []]]);
    expect(queda.ia).toEqual([['C', [['D', []]]]]);
    expect(queda.mes).toEqual({ vida: [12], ia: [11] });
    expect(queda.trimestres).toEqual([['t4-2026', [1]], ['t1-2027', [1]]]);
    const todas = Object.values(st.goals).flat();
    expect(new Set(todas.map((g) => g.id)).size, 'sin duplicados').toBe(todas.length);
    for (const id of ['a4', 'h2', 'h5']) expect(todas.map((g) => g.id), id).not.toContain(id);
    expect(await eventos(p)).toEqual([]);
    const libro = await bajas(p);
    for (const id of ['a1', 'a2', 'a3', 'h1', 'm1']) expect(libro, 'mover de día no es baja').not.toContain('goals|' + id);
    expect(libro).toEqual(expect.arrayContaining(['goals|a4', 'goals|h2', 'goals|h5', 'monthlyGoals|vida|2026-12|11', 'proyectos|P', 'proyectos|I',
      'quarterlyObjectives|t1-2027|2', 'qPeriodos|p-x', 'quarterlyObjectives|p-x|1']));
    expect(libro).not.toContain('proyectos|C');
    expect(consoleErrors).toEqual([]);
  });

  test('deshacer una reprogramación no deja la tarea en dos días', async ({ cmPage: p, consoleErrors }) => {
    const d = await sembrarApp(p);
    await p.evaluate((d) => { _tareaMoverUndo(d.hoy, 'h1', d.pas, false); }, d);
    await idle(p);
    await p.evaluate(() => CMUndo.deshacerUltimo());
    await idle(p);
    const st = await nube(p);
    expect(Object.entries(st.goals).filter(([, l]) => l.some((g) => g.id === 'h1')).map(([f]) => f)).toEqual([d.hoy]);
    expect(await eventos(p)).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

// ── Panel ──
function initPerdidos() {
  const fb = window.firebase, orig = fb.firestore, K = '__perdidos';
  const env = function () {
    const db = orig.apply(this, arguments), oc = db.collection;
    db.collection = (n) => { const c = oc(n), od = c.doc; return Object.assign({}, c, { doc: (id) => {
      const r = od(id);
      if (id !== 'vigia_perdidos') return r;
      const leer = () => JSON.parse(sessionStorage.getItem(K) || 'null');
      r.get = async () => { const d = leer(); return { exists: !!d, data: () => d, metadata: { fromCache: false } }; };
      r.set = async (data) => {
        const d = leer() || { items: {} };
        Object.keys(data.items).forEach((k) => { if (data.items[k] && data.items[k].__fv === 'delete') delete d.items[k]; else d.items[k] = data.items[k]; });
        sessionStorage.setItem(K, JSON.stringify(d));
      };
      return r;
    } }); };
    return db;
  };
  Object.assign(env, orig); fb.firestore = env;
}
async function panel(p, casos) {
  await p.addInitScript(initPerdidos);
  await base(p);
  if (await p.locator('#login-screen').count()) await completeLoginOverlay(p);
  await quieto(p);
  await p.evaluate((casos) => {
    const items = {};
    casos.forEach(([k, r, en]) => { items[k] = Object.assign({ r: JSON.stringify(r), l: 'x', at: Date.now() }, en ? { en } : {}); });
    sessionStorage.setItem('__perdidos', JSON.stringify({ items }));
    S.goals = {};
    S.proyectos = { vida: [{ id: 'G', label: 'Carpeta que sigue', children: [] }], finanzas: null, salud: null, conocimiento: null, ia: null };
    S.monthlyGoals = {};
    S.quarterlyObjectives = { activePeriod: 't1-2027', periods: [{ id: 't1-2027', label: 'T1 2027', objectives: [] }] };
    CMVigiaPanel.open();
  }, casos);
  return p.locator('#vp-overlay');
}
const enNube = async (p) => JSON.parse(await p.evaluate(async () => _docStateRaw(JSON.parse(sessionStorage.getItem('__srv')))));
const pendientes = (p) => p.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem('__perdidos')).items).sort());

test.describe('panel', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  const CASOS = [
    ['goals|g9', { id: 'g9', text: 'Tarea perdida' }, 'goals.2026-12-20', 'Tarea del día', 'Tarea perdida'],
    ['proyectos|D9', { id: 'D9', label: 'Nieto perdido', children: [] }, 'proyectos.vida.C9', 'Proyecto o tarea de proyecto', 'Nieto perdido'],
    ['proyectos|C9', { id: 'C9', label: 'Hijo perdido', children: [] }, 'proyectos.vida.P9', 'Proyecto o tarea de proyecto', 'Hijo perdido'],
    ['proyectos|P9', { id: 'P9', label: 'Padre perdido', children: [] }, 'proyectos.vida', 'Proyecto o tarea de proyecto', 'Padre perdido'],
    ['proyectos|H9', { id: 'H9', label: 'Hoja perdida', children: [] }, 'proyectos.vida.G', 'Proyecto o tarea de proyecto', 'Hoja perdida'],
    ['monthlyGoals|ia|2026-12|7', { id: 7, text: 'Meta del mes perdida' }, '', 'Meta del mes', 'Meta del mes perdida'],
    ['quarterlyObjectives|t1-2027|3', { id: 3, text: 'Trimestral perdida' }, '', 'Meta trimestral', 'Trimestral perdida'],
    ['qPeriodos|t2-2027', { id: 't2-2027', label: 'T2 2027', objectives: [] }, '', 'Trimestre de metas', 'T2 2027'],
    ['quarterlyObjectives|t2-2027|1', { id: 1, text: 'Del trimestre perdido' }, '', 'Meta trimestral', 'Del trimestre perdido'],
  ];

  test('muestra tipo, nombre y lugar, y «Recuperar todo» devuelve cada cosa', async ({ cmPage: p, consoleErrors }) => {
    const ov = await panel(p, CASOS);
    await expect(ov.locator('.vp-card')).toHaveCount(CASOS.length);
    const card = (k) => ov.locator('.vp-card[data-k="' + k + '"]');
    for (const [k, , , tipo, nombre] of CASOS) {
      await expect(card(k).locator('.sdiag-chip')).toHaveText(tipo);
      await expect(card(k).locator('.vp-nombre')).toContainText(nombre);
    }
    await expect(card('goals|g9')).toContainText('20/12/2026');
    await expect(card('proyectos|C9')).toContainText('En «Padre perdido»');
    await expect(card('proyectos|H9')).toContainText('En «Carpeta que sigue»');
    await expect(card('monthlyGoals|ia|2026-12|7')).toContainText('IA · 12/2026');
    await expect(card('quarterlyObjectives|t2-2027|1')).toContainText('En «T2 2027»');
    await ov.locator('.vp-todo').click();
    await expect(ov.locator('.vp-msg')).toHaveText('Listo, recuperé 9.');
    await quieto(p);
    const st = await enNube(p);
    expect(ids(st.goals['2026-12-20'])).toEqual(['g9']);
    const [G, P9] = [st.proyectos.vida.find((n) => n.id === 'G'), st.proyectos.vida.find((n) => n.id === 'P9')];
    expect([ids(G.children), ids(P9.children), ids(P9.children[0].children)]).toEqual([['H9'], ['C9'], ['D9']]);
    expect(st.proyectos.vida).toHaveLength(2);
    expect(ids(st.monthlyGoals.ia['2026-12'])).toEqual([7]);
    expect(st.quarterlyObjectives.periods.map((x) => [x.id, ids(x.objectives)]).sort()).toEqual([['t1-2027', [3]], ['t2-2027', [1]]]);
    expect(await pendientes(p)).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('sin el padre lo dice y queda pendiente; recuperar la carpeta trae lo de adentro; «Lo borré yo» se lo lleva', async ({ cmPage: p, consoleErrors }) => {
    const ov = await panel(p, [CASOS[1], CASOS[2], CASOS[3], ['proyectos|X8', { id: 'X8', label: 'Huérfana', children: [] }, 'proyectos.vida.NO']]);
    const card = (k) => ov.locator('.vp-card[data-k="' + k + '"]');

    await card('proyectos|D9').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toContainText('el proyecto donde estaba no está');
    await card('proyectos|X8').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toContainText('el proyecto donde estaba no está');
    await card('proyectos|P9').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toHaveText('Listo, recuperé 3.');
    await quieto(p);
    const P9 = (await enNube(p)).proyectos.vida.find((n) => n.id === 'P9');
    expect([ids(P9.children), ids(P9.children[0].children)]).toEqual([['C9'], ['D9']]);
    expect(await pendientes(p)).toEqual(['proyectos|X8']);
    expect(consoleErrors).toEqual([]);
  });

  test('«Lo borré yo» en una carpeta se lleva todo lo de adentro', async ({ cmPage: p }) => {
    const ov = await panel(p, [CASOS[1], CASOS[2], CASOS[3]]);
    await ov.locator('.vp-card[data-k="proyectos|P9"] .vp-yo').click();
    await expect(ov.locator('.vp-card')).toHaveCount(0);
    expect(await pendientes(p)).toEqual([]);
  });
});
