// Red ampliada, listas anidadas: libros, negocios, principios, metas del año, sesiones de rutina, finales e ideas entran en la red
// de bajas, el vigilante de la nube y el panel, sin que vuelva algo borrado a propósito. Datos inventados.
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

const libro = (id, extra) => it(id, Object.assign({ titulo: 'Libro ' + id, notas: [it(id + 'n', { cat: 'ideas', titulo: 'Nota ' + id })],
  frases: [it(id + 'f', { texto: 'Frase ' + id })], aplicar: [it(id + 'a', { texto: 'Aplicar ' + id })] }, extra));
const negocio = (id) => it(id, { nombre: 'Negocio ' + id, notas: [it(id + 'n', { cat: 'ideas', titulo: 'Nota ' + id })],
  eco: [it(id + 'm', { concepto: 'Venta ' + id, monto: 1500, moneda: 'ARS', fecha: '2026-12-01', tipo: 'venta' })] });
const sesion = (id) => it(id, { date: '2026-12-02', exSets: {}, vol: 0, sets: 0, duration: 60 });

const todo = () => ({
  libros: { items: [libro('L1'), libro('L2')] },
  negocios: { items: [negocio('G1')], sueltas: [it('s1', { titulo: 'Idea suelta', texto: 'x' })] },
  principios: { principios: [it('p1', { enunciado: 'Principio uno' })], objetivos: [it('o1', { texto: 'Objetivo uno' })], categorias: [], extras: {} },
  annualGoals: { 2026: [it('a1', { text: 'Meta uno' })], 2027: [] },
  routineLog: { rtn_push: [sesion('log_push_ref'), sesion('ses-1')], rtn_x: [sesion('ses-2')] },
  sgc: { finales: [it('lp_f_2026-12-30', { materia: 'Materia inventada', fecha: '2026-12-30' })], otra: 1 },
  mapaIdeas: { notes: [it('i1', { texto: 'Idea uno' })], debateMode: false },
});
const CLAVES_TODO = ['annualGoals|a1', 'finales|lp_f_2026-12-30', 'ideas|i1',
  'librosAplicar|L1|L1a', 'librosAplicar|L2|L2a', 'librosFrases|L1|L1f', 'librosFrases|L2|L2f', 'librosNotas|L1|L1n', 'librosNotas|L2|L2n',
  'libros|L1', 'libros|L2', 'negociosEco|G1|G1m', 'negociosNotas|G1|G1n', 'negociosSueltas|s1', 'negocios|G1',
  'principiosObjetivos|o1', 'principios|p1', 'routineLog|rtn_push|ses-1', 'routineLog|rtn_x|ses-2'].sort();
const vacio = () => ({ libros: { items: [] }, negocios: { items: [], sueltas: [] }, principios: { principios: [], objetivos: [], categorias: [], extras: {} },
  annualGoals: {}, routineLog: {}, sgc: { otra: 1 }, mapaIdeas: { notes: [], debateMode: false } });

// ── Funciones puras ──
test.describe('puro', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('claves, nombres, plata y registros de muestra', () => {
    expect([...R.ids(todo()).keys()].sort()).toEqual(CLAVES_TODO);
    for (const k of CLAVES_TODO) expect(R.resumen([k]), k).not.toMatch(/^1 (libros|negocios|principios|finales|ideas|annualGoals|routineLog)/);
    expect(['negocios|G1', 'negociosEco|G1|m'].map(R.esPrincipal)).toEqual([true, true]);
    expect(['libros|L1', 'librosNotas|L1|n', 'negociosNotas|G1|n'].map(R.esPrincipal)).toEqual([false, false, false]);
    expect(R.ids(todo()).get('libros|L1').notas, 'el registro del libro no repite lo de adentro').toEqual([]);
    expect(R.titulo({ concepto: 'Venta' }) + R.titulo({ enunciado: 'P' }) + R.titulo({ materia: 'M' })).toBe('VentaPM');
  });

  test('todo perdido: vuelve a su lugar, entero y sin duplicar', () => {
    const nube = todo(), local = vacio(), antes = JSON.stringify([local, nube]);
    const f = R.faltantes(nube, local, {});
    expect(claves(f)).toEqual(CLAVES_TODO);
    const out = R.reponer(local, nube, f);
    const esperado = todo();
    esperado.routineLog.rtn_push = [sesion('ses-1')];   // la de muestra la pone initRoutines, no la red
    esperado.annualGoals = { 2026: esperado.annualGoals[2026] };
    expect(out).toEqual(esperado);
    expect(JSON.stringify([local, nube]), 'las entradas no cambian').toBe(antes);
    expect(R.reponer(out, nube, f), 'reponer dos veces no duplica').toBe(out);
  });

  test('perdido solo lo de adentro: vuelve a su libro o negocio', () => {
    const nube = todo(), local = todo();
    local.libros.items[0].notas = []; delete local.libros.items[1].frases; local.negocios.items[0].eco = [];
    const antes = JSON.stringify(local);
    const out = R.reponer(local, nube, R.faltantes(nube, local, {}));
    expect(ids(out.libros.items[0].notas)).toEqual(['L1n']);
    expect(ids(out.libros.items[1].frases)).toEqual(['L2f']);
    expect(ids(out.negocios.items[0].eco)).toEqual(['G1m']);
    expect(JSON.stringify(local)).toBe(antes);
  });

  test('borrar un libro o negocio entero cuenta lo de adentro; nada vuelve', () => {
    const nube = todo(), local = todo();
    local.libros.items.shift(); local.negocios.items = [];
    const { bajas } = R.anotar({}, R.ids(nube), R.ids(local), 1);
    expect(Object.keys(bajas).sort()).toEqual(['librosAplicar|L1|L1a', 'librosFrases|L1|L1f', 'librosNotas|L1|L1n', 'libros|L1',
      'negociosEco|G1|G1m', 'negociosNotas|G1|G1n', 'negocios|G1']);
    expect(R.faltantes(nube, local, bajas)).toEqual([]);
    nube.libros.items[0].notas.push(it('nueva', { titulo: 'Sumada en otro equipo' }));
    expect(R.faltantes(nube, local, bajas), 'nota de un libro que acá se borró: ni aviso ni reposición').toEqual([]);
  });

  test('un libro perdido vuelve sin lo que se había borrado de él', () => {
    const nube = todo(), local = todo();
    local.libros.items.shift();   // se perdió el libro…
    const f = R.faltantes(nube, local, { 'librosNotas|L1|L1n': 1 });   // …y la nota ya se había borrado a propósito
    const l1 = R.reponer(local, nube, f).libros.items[0];
    expect([l1.id, ids(l1.notas), ids(l1.frases), ids(l1.aplicar)]).toEqual(['L1', [], ['L1f'], ['L1a']]);
  });

  test('cambiar de año una meta no es borrar', () => {
    const a = { annualGoals: { 2026: [it('a1')] } }, b = { annualGoals: { 2026: [], 2027: [it('a1')] } };
    expect(R.anotar({}, R.ids(a), R.ids(b), 1).cambio).toBe(false);
    expect(R.faltantes(a, b, {})).toEqual([]);
  });

  test('forma inesperada o padre ausente: no pisa ni rompe', () => {
    const nube = todo(), local = { libros: 'raro', negocios: { items: { x: 1 } }, sgc: null };
    const out = R.reponer(local, nube, R.faltantes(nube, local, {}));
    expect([out.libros, out.negocios.items]).toEqual(['raro', { x: 1 }]);
    expect(ids(out.sgc.finales)).toEqual(['lp_f_2026-12-30']);
    expect(R.reponer({}, nube, [{ k: 'librosNotas|L1|L1n' }]), 'sin libro no hay dónde').toEqual({});
  });

  test('lo publicado no cambia de clave', () => {
    expect([...R.ids({ notas: [it('a')], cursada: { clases: [it('b')] }, reminders: { vida: [it('c')] }, habitosArchivados: { salud: [it('d')] } }).keys()])
      .toEqual(['cursada.clases|b', 'notas|a', 'reminders|c', 'habitTrackers|d']);
    expect(R.rutas(todo())).toEqual({ 'annualGoals|a1': 'annualGoals.2026' });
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
  const gunzip = (z) => JSON.parse(zlib.gunzipSync(Buffer.from(z, 'base64')).toString('utf8'));
  return { docs, avisos, correr, memoria: () => gunzip(docs.get('vigia_estado').z), perdidos: () => (docs.get('vigia_perdidos') || {}).items || {} };
}
const gz = (o) => zlib.gzipSync(Buffer.from(JSON.stringify(o))).toString('base64');

test.describe('vigilante', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('memoria de la versión anterior: lo recién protegido no avisa', async () => {
    const s = servidor();
    s.docs.set('vigia_estado', { f: 2, v: 'x', n: 0, z: gz({ ids: { 'notas|n': it('n') }, sos: {}, avisados: [], en: {} }) });
    const st = Object.assign(todo(), { notas: [it('n')] });
    await s.correr(st); await s.correr(); await s.correr(st);
    expect(s.avisos).toEqual([]);
    expect(Object.keys(s.memoria().ids).sort()).toEqual(CLAVES_TODO.concat('notas|n').sort());
  });

  test('borrados en un equipo, archivo por año y cambio de año: no avisa', async () => {
    const s = servidor();
    await s.correr(todo());
    const st = todo();
    st.libros.items.shift();
    st.annualGoals = { 2026: [], 2027: [it('a1', { text: 'Meta uno' })] };
    st.routineLog.rtn_x = [];
    s.docs.set('vigia_bajas_pc', { b: { 'libros|L1': Date.UTC(2026, 11, 24, 12) } });   // solo el libro: lo de adentro queda explicado con él
    s.docs.set('archive_2026', { fmt: 2, stateZ: gz({ d: { routineLog: [['rtn_x|ses-2', sesion('ses-2')]] } }) });
    await s.correr(st); await s.correr(); await s.correr();
    expect(s.avisos).toEqual([]);
    expect(s.perdidos()).toEqual({});
  });

  test('desaparecen: avisa, con copia del movimiento, del negocio y del libro', async () => {
    const s = servidor();
    await s.correr(todo());
    const st = todo(); st.negocios.items = []; st.libros.items.shift();
    await s.correr(st); await s.correr();
    expect(s.avisos).toHaveLength(1);
    expect(s.avisos[0]).toContain('1 negocio');
    expect(s.avisos[0]).toContain('1 movimiento de negocio');
    const p = s.perdidos();
    expect(Object.keys(p).sort()).toEqual(['librosAplicar|L1|L1a', 'librosFrases|L1|L1f', 'librosNotas|L1|L1n', 'libros|L1',
      'negociosEco|G1|G1m', 'negociosNotas|G1|G1n', 'negocios|G1']);
    expect(JSON.parse(p['negociosEco|G1|G1m'].r)).toEqual(todo().negocios.items[0].eco[0]);
    expect(JSON.parse(p['libros|L1'].r).notas).toEqual([]);
    expect(p['negociosEco|G1|G1m'].l).toBe('Venta G1 · 2026-12-01 · 1500');
  });
});

// ── En la app: se borra y se mueve con las funciones de cada pantalla ──
const nube = (p) => p.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
const bajas = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('_bajasManuales') || '{}')).sort());
const eventos = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'bajas-frenadas'));
const estado = (p) => p.evaluate(() => JSON.parse(JSON.stringify(S)));
const forma = (st) => ({
  libros: st.libros.items.map((l) => [l.id, ids(l.notas), ids(l.frases), ids(l.aplicar)]),
  negocios: st.negocios.items.map((n) => [n.id, (n.notas || []).map((x) => x.titulo), ids(n.eco)]),
  sueltas: ids(st.negocios.sueltas), principios: ids(st.principios.principios), objetivos: ids(st.principios.objetivos),
  metas: [ids(st.annualGoals['2026']), ids(st.annualGoals['2027'])],
  sesiones: [ids(st.routineLog.rtn_a), ids(st.routineLog.rtn_b)],
  finales: ids(st.sgc.finales), ideas: ids(st.mapaIdeas.notes),
});

async function sembrarApp(p) {
  await idle(p);
  await p.evaluate(([l1, l2, g1]) => {
    const ses = (id) => ({ id, date: '2026-12-02', exSets: {}, vol: 0, sets: 0, duration: 60 });
    initRoutines();
    S.libros = { items: [l1, l2] };
    S.negocios = { items: [g1], sueltas: [{ id: 's1', titulo: 'Idea suelta', texto: 'x' }, { id: 's2', titulo: 'Otra', texto: 'y' }] };
    const pr = (id) => ({ id, tipo: 'principio', enunciado: 'Principio ' + id, seccion: 'vida', habitosIds: [] });
    const ob = (id) => ({ id, texto: 'Objetivo ' + id, horizonte: 'anual', seccion: 'vida', principiosIds: [], habitosIds: [] });
    S.principios = Object.assign({}, S.principios, { principios: [pr('p1'), pr('p2')], objetivos: [ob('o1'), ob('o2')], extras: {} });
    const meta = (id) => ({ id, text: 'Meta ' + id, area: 'vida', done: false, milestones: [] });
    S.annualGoals = { 2026: [meta('a1'), meta('a2')] };
    S.routines.push({ id: 'rtn_a', name: 'A', exercises: [] }, { id: 'rtn_b', name: 'B', exercises: [] });
    S.routineLog.rtn_a = [ses('ses-a1'), ses('ses-a2')]; S.routineLog.rtn_b = [ses('ses-b1')];
    const fin = (id) => ({ id, materia: 'Materia ' + id, fecha: '2027-03-01', tipo: 'Final', done: false, doneEl: null });
    S.sgc = Object.assign({}, S.sgc, { finales: [fin('f1'), fin('f2')] });
    const idea = (id) => ({ id, texto: 'Idea ' + id, tags: [], creado: 1, editado: 1, links: [] });
    S.mapaIdeas = Object.assign({}, S.mapaIdeas, { notes: [idea('i1'), idea('i2')] });
    saveState();
  }, [libro('L1'), libro('L2'), negocio('G1')]);
  await idle(p);
  await p.evaluate(() => { localStorage.removeItem('_bajasManuales'); localStorage.setItem('_syncEvents', '[]'); });
}

test.describe('app', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('lo que se pierde sin borrarlo se repone al guardar', async ({ cmPage: p, consoleErrors }) => {
    await sembrarApp(p);
    const antes = forma(await estado(p));
    await p.evaluate(async () => {   // se pierden sin que nadie los borre (sin saveState)
      S.libros.items = S.libros.items.filter((x) => x.id !== 'L1');
      S.libros.items[0].frases = [];
      S.negocios.items[0].eco = [];
      S.negocios.sueltas = [];
      S.principios.principios = []; S.principios.objetivos = [];
      S.annualGoals = {};
      delete S.routineLog.rtn_a;
      S.sgc.finales = []; S.mapaIdeas.notes = [];
      _bajasRetomar();   // como un reemplazo que no hizo el usuario
      await _fbDoSave();
    });
    expect(forma(await nube(p))).toEqual(antes);
    expect(forma(await estado(p))).toEqual(antes);
    expect((await eventos(p)).length).toBe(1);
    expect(consoleErrors).toEqual([]);
  });

  test('borrar y mover con la interfaz no vuelve ni avisa; deshacer lo saca del libro', async ({ cmPage: p, consoleErrors }) => {
    await sembrarApp(p);
    p.on('dialog', (d) => d.accept());
    await p.evaluate(() => {
      Libros.open(); _lbV.screen = 'libro'; _lbV.id = 'L2';
      _lbAct('nota-borrar', { dataset: { id: 'L2n' } });
      _lbAct('frase-borrar', { dataset: { id: 'L2f' } });
      _lbAct('apl-borrar', { dataset: { id: 'L2a' } });
      _lbV.id = 'L1';
      _lbAct('borrar-libro', { dataset: {} });
      Negocios.open(); _ngV.screen = 'negocio'; _ngV.id = 'G1';
      _ngChg('suelta-mover', { dataset: { id: 's1' }, value: 'G1' });
      _ngAct('suelta-borrar', { dataset: { id: 's2' } });
      _ngAct('mov-borrar', { dataset: { id: 'G1m' } });
      Principios.borrarPrincipio('p2'); Principios.borrarObjetivo('o2');
      deleteAnnualGoal('a2');
      S.annualGoals['2027'] = S.annualGoals['2026'].splice(0, 1); saveState();   // a1 cambia de año (no hay pantalla para esto)
      deleteRoutineById('rtn_a');
      Finales.del('f2'); Finales.delConfirmar();
      miDeleteNote('i2');
    });
    await idle(p);
    const st = await nube(p), queda = forma(st);
    expect(queda).toEqual({ libros: [['L2', [], [], []]], negocios: [['G1', ['Nota G1', 'Idea suelta'], []]], sueltas: [],
      principios: ['p1'], objetivos: ['o1'], metas: [[], ['a1']], sesiones: [[], ['ses-b1']], finales: ['f1'], ideas: ['i1'] });
    expect(await bajas(p)).toEqual(['annualGoals|a2', 'finales|f2', 'ideas|i2', 'librosAplicar|L1|L1a', 'librosAplicar|L2|L2a',
      'librosFrases|L1|L1f', 'librosFrases|L2|L2f', 'librosNotas|L1|L1n', 'librosNotas|L2|L2n', 'libros|L1', 'negociosEco|G1|G1m',
      'negociosSueltas|s1', 'negociosSueltas|s2', 'principiosObjetivos|o2', 'principios|p2', 'routineLog|rtn_a|ses-a1', 'routineLog|rtn_a|ses-a2', 'routines|rtn_a']);
    expect(await eventos(p)).toEqual([]);
    await p.evaluate(() => CMUndo.deshacerUltimo());   // lo último con deshacer: la meta del año
    await idle(p);
    expect(forma(await nube(p)).metas).toEqual([['a2'], ['a1']]);
    expect(await bajas(p)).not.toContain('annualGoals|a2');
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
    S.libros = { items: [{ id: 'L0', titulo: 'Libro que sigue', notas: [] }] };
    S.negocios = { items: [], sueltas: [] };
    initRoutines();
    S.routines.push({ id: 'rtn_a', name: 'Empuje A', exercises: [] });
    CMVigiaPanel.open();
  }, casos);
  return p.locator('#vp-overlay');
}
const enNube = async (p) => JSON.parse(await p.evaluate(async () => _docStateRaw(JSON.parse(sessionStorage.getItem('__srv')))));
const pendientes = (p) => p.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem('__perdidos')).items).sort());

test.describe('panel', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  const CASOS = [
    ['libros|L9', { id: 'L9', titulo: 'Libro perdido', notas: [], frases: [], aplicar: [] }, '', 'Libro', 'Libro perdido'],
    ['librosNotas|L9|n9', { id: 'n9', cat: 'ideas', titulo: 'Nota del perdido' }, '', 'Nota de libro', 'Nota del perdido'],
    ['librosFrases|L0|f0', { id: 'f0', texto: 'Frase del que sigue' }, '', 'Frase de libro', 'Frase del que sigue'],
    ['negocios|G9', { id: 'G9', nombre: 'Negocio perdido', notas: [], eco: [] }, '', 'Negocio', 'Negocio perdido'],
    ['negociosEco|G9|m9', { id: 'm9', concepto: 'Venta inventada', monto: 1500, moneda: 'ARS', fecha: '2026-12-01' }, '', 'Movimiento de negocio', 'Venta inventada'],
    ['negociosSueltas|s9', { id: 's9', titulo: 'Idea suelta perdida' }, '', 'Idea suelta de negocios', 'Idea suelta perdida'],
    ['principios|p9', { id: 'p9', enunciado: 'Principio inventado' }, '', 'Principio', 'Principio inventado'],
    ['principiosObjetivos|o9', { id: 'o9', texto: 'Objetivo inventado' }, '', 'Objetivo de Principios', 'Objetivo inventado'],
    ['annualGoals|a9', { id: 'a9', text: 'Meta inventada' }, 'annualGoals.2027', 'Meta del año', 'Meta inventada'],
    ['routineLog|rtn_a|ses-9', { id: 'ses-9', date: '2026-12-02', exSets: {} }, '', 'Sesión de entrenamiento', 'Sesión de entrenamiento'],
    ['finales|f9', { id: 'f9', materia: 'Materia inventada', fecha: '2027-03-01' }, '', 'Final', 'Materia inventada'],
    ['ideas|i9', { id: 'i9', texto: 'Idea del mapa inventada', links: [] }, '', 'Idea del mapa', 'Idea del mapa inventada'],
  ];

  test('muestra nombre y tipo, y «Recuperar todo» devuelve cada cosa a su lugar', async ({ cmPage: p, consoleErrors }) => {
    const ov = await panel(p, CASOS);
    await expect(ov.locator('.vp-card')).toHaveCount(CASOS.length);
    const card = (k) => ov.locator('.vp-card[data-k="' + k + '"]');
    for (const [k, , , tipo, nombre] of CASOS) {
      await expect(card(k).locator('.sdiag-chip')).toHaveText(tipo);
      await expect(card(k).locator('.vp-nombre')).toContainText(nombre);
    }
    await expect(card('librosNotas|L9|n9')).toContainText('En «Libro perdido»');
    await expect(card('librosFrases|L0|f0')).toContainText('En «Libro que sigue»');
    await expect(card('routineLog|rtn_a|ses-9')).toContainText('En «Empuje A»');
    await expect(card('negociosEco|G9|m9').locator('.vp-monto')).toContainText('1.500');
    await ov.locator('.vp-todo').click();
    await expect(ov.locator('.vp-msg')).toHaveText('Listo, recuperé 12.');
    await quieto(p);
    const st = await enNube(p);
    const l9 = st.libros.items.filter((x) => x.id === 'L9'), g9 = st.negocios.items.filter((x) => x.id === 'G9');
    expect([l9.length, ids(l9[0].notas), ids(st.libros.items.find((x) => x.id === 'L0').frases)]).toEqual([1, ['n9'], ['f0']]);
    expect([g9.length, ids(g9[0].eco), ids(st.negocios.sueltas)]).toEqual([1, ['m9'], ['s9']]);
    expect([ids(st.principios.principios), ids(st.principios.objetivos)].map((l) => l.filter((x) => /9$/.test(x)))).toEqual([['p9'], ['o9']]);
    expect([ids(st.annualGoals['2027']), ids(st.routineLog.rtn_a), ids(st.sgc.finales), ids(st.mapaIdeas.notes)]).toEqual([['a9'], ['ses-9'], ['f9'], ['i9']]);
    expect(await pendientes(p)).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('«Recuperar» un libro lo trae entero; sin el padre lo dice y queda pendiente', async ({ cmPage: p, consoleErrors }) => {
    const ov = await panel(p, [
      CASOS[0], CASOS[1],
      ['librosNotas|NO|n8', { id: 'n8', titulo: 'Nota huérfana' }],
      ['routineLog|rtn_no|ses-8', { id: 'ses-8', date: '2026-12-02', exSets: {} }],
    ]);
    const card = (k) => ov.locator('.vp-card[data-k="' + k + '"]');
    await card('librosNotas|L9|n9').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toHaveText('No lo puedo devolver: el libro donde estaba no está. Recuperá primero el libro o usá «Historial y restaurar».');
    await card('librosNotas|NO|n8').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toContainText('el libro donde estaba no está');
    await card('routineLog|rtn_no|ses-8').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toContainText('la rutina donde estaba no está');
    await card('libros|L9').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toHaveText('Listo, recuperé 2.');
    await expect(ov.locator('.vp-card')).toHaveCount(2);
    await quieto(p);
    const st = await enNube(p);
    expect(st.libros.items.filter((x) => x.id === 'L9').map((l) => ids(l.notas))).toEqual([['n9']]);
    expect(ids(st.libros.items)).not.toContain('NO');
    expect((st.routineLog || {}).rtn_no).toBeUndefined();
    expect(await pendientes(p)).toEqual(['librosNotas|NO|n8', 'routineLog|rtn_no|ses-8']);
    expect(consoleErrors).toEqual([]);
  });

  test('«Lo borré yo» en un negocio se lleva lo de adentro; lo resuelto en otro equipo no vuelve con su libro', async ({ cmPage: p, consoleErrors }) => {
    const ov = await panel(p, [CASOS[0], CASOS[1], CASOS[3], CASOS[4]]);
    const card = (k) => ov.locator('.vp-card[data-k="' + k + '"]');
    await expect(ov.locator('.vp-card')).toHaveCount(4);
    await p.evaluate(() => {   // en otro equipo se tocó «Lo borré yo» en la nota
      const d = JSON.parse(sessionStorage.getItem('__perdidos'));
      delete d.items['librosNotas|L9|n9'];
      sessionStorage.setItem('__perdidos', JSON.stringify(d));
    });
    await card('libros|L9').locator('.vp-rec').click();
    await expect(ov.locator('.vp-msg')).toHaveText('Listo, lo recuperé.');
    await quieto(p);
    expect((await enNube(p)).libros.items.filter((x) => x.id === 'L9').map((l) => ids(l.notas))).toEqual([[]]);
    await card('negocios|G9').locator('.vp-yo').click();
    await expect(ov.locator('.vp-card')).toHaveCount(0);
    expect(await pendientes(p)).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
