// Red ampliada: notas, estudio, recordatorios, hábitos y otras listas simples entran en la red de bajas, el vigilante de la nube
// y el panel de recuperación, sin que vuelva algo borrado a propósito. Datos inventados.
'use strict';
const zlib = require('zlib');
const crypto = require('crypto');
const R = require('../red-bajas.js');
const { vigilar, TOPE_Z } = require('../vigia-nube.js');
const N = require('./support/nube-realista');
const { completeLoginOverlay } = require('./support/fixtures');

const { test, expect, idle, quieto, base } = N;

const RAIZ = ['notas', 'notasSalud', 'estudioMaterias', 'estudioPaginas', 'goalRepeats', 'planRecurring', 'frasesPropias', 'registros',
  'registroRespuestas', 'aprendizajes', 'wishlist', 'fichero', 'lawPlan'];
const it = (id, extra) => Object.assign({ id }, extra);
const copia = (o) => JSON.parse(JSON.stringify(o));
const ids = (l) => (l || []).map((x) => x.id);
const claves = (f) => f.map((x) => x.k).sort();
const habito = (id, extra) => it(id, Object.assign({ name: 'Hábito ' + id, days: { '2026-12-01': 'done' } }, extra));

// ── Funciones puras ──
test.describe('puro', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('cada lista simple: lo que desaparece se repone y tiene nombre', () => {
    for (const k of RAIZ) {
      const nube = { [k]: [it('a'), it('b'), it('c')] }, local = { [k]: [it('a'), it('c')] };
      const f = R.faltantes(nube, local, {});
      expect(claves(f), k).toEqual([k + '|b']);
      expect(ids(R.reponer(local, nube, f)[k]), k).toEqual(['a', 'b', 'c']);
      expect(R.resumen([k + '|b']), k).not.toBe('1 ' + k);
    }
  });

  test('recordatorios y hábitos: la clave no lleva sección y vuelven a la lista de la nube', () => {
    const nube = { reminders: { vida: [it('r1'), it('r2')], salud: [it('r3')] },
      habitTrackers: { vida: [habito('h1')], salud: [] }, habitosArchivados: { salud: [habito('h2', { orden: 0 })] } };
    const local = { reminders: { vida: [it('r1')], salud: [] }, habitTrackers: { vida: [], salud: [] } };
    const antes = JSON.stringify([local, nube]);
    const f = R.faltantes(nube, local, {});
    expect(claves(f)).toEqual(['habitTrackers|h1', 'habitTrackers|h2', 'reminders|r2', 'reminders|r3']);
    const out = R.reponer(local, nube, f);
    expect(ids(out.reminders.vida)).toEqual(['r1', 'r2']);
    expect(ids(out.reminders.salud)).toEqual(['r3']);
    expect(ids(out.habitTrackers.vida)).toEqual(['h1']);
    expect(out.habitTrackers.salud).toEqual([]);
    expect(out.habitosArchivados).toEqual({ salud: [habito('h2', { orden: 0 })] });
    expect(JSON.stringify([local, nube]), 'las entradas no cambian').toBe(antes);
    expect(R.resumen(claves(f))).toBe('2 hábitos, 2 recordatorios');
  });

  test('archivar, desarchivar y mover de sección no es borrar', () => {
    const a = { reminders: { vida: [it('r1')] }, habitTrackers: { salud: [habito('h1')] } };
    const b = { reminders: { vida: [], ia: [it('r1')] }, habitTrackers: { salud: [] }, habitosArchivados: { salud: [habito('h1')] } };
    for (const [x, y] of [[a, b], [b, a]]) {
      expect(R.faltantes(x, y, {})).toEqual([]);
      expect(R.anotar({}, R.ids(x), R.ids(y), 1)).toEqual({ bajas: {}, cambio: false });
      expect(R.reponer(y, x, R.faltantes(x, y, {}))).toBe(y);
    }
  });

  test('borrado a propósito no vuelve; deshacer lo saca del libro; las claves viejas valen igual', () => {
    const con = { notas: [it('n1'), it('n2')], reminders: { vida: [it('r1')] }, habitTrackers: { vida: [habito('h1')] }, transactions: [it('t1')] };
    const sinNada = { notas: [it('n1')], reminders: { vida: [] }, habitTrackers: { vida: [] }, transactions: [] };
    const viejo = { 'transactions|t1': 1000 };   // libro escrito por la versión anterior
    const r = R.anotar(viejo, R.ids(con), R.ids(sinNada), 2000);
    expect(Object.keys(r.bajas).sort()).toEqual(['habitTrackers|h1', 'notas|n2', 'reminders|r1', 'transactions|t1']);
    expect(R.faltantes(con, sinNada, r.bajas)).toEqual([]);
    expect(R.anotar(r.bajas, R.ids(sinNada), R.ids(con), 3000).bajas).toEqual({});
    expect([...R.ids({ cursada: { clases: [it('a')] } }).keys()]).toEqual(['cursada.clases|a']);
    expect(R.ids({ capturas: [it('x')], jarvisMemory: [it('y')] }).size, 'con tope automático: afuera').toBe(0);
  });
});

// ── Vigilante de la nube ──
function servidor() {
  const docs = new Map(), avisos = [];
  const ref = (id) => ({ get: async () => ({ data: () => (docs.has(id) ? copia(docs.get(id)) : undefined) }), set: async (d) => { docs.set(id, copia(d)); } });
  const col = { doc: ref, where: () => ({ where: () => ({ get: async () => ({ docs: [] }) }) }) };
  const db = { collection: () => col, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d) }) };
  let ahora = Date.UTC(2026, 11, 24, 12), ver = 0;
  const correr = async (st) => {
    ahora += 5 * 60000; if (st) ver++;
    if (st) docs.set('__nube', { state: JSON.stringify(st), _wid: 'w' + ver, _savedAt: ver });
    await vigilar({ data: docs.get('__nube'), db, now: ahora, enviar: async (title, body) => { avisos.push(body); return true; } });
  };
  const gunzip = (z) => JSON.parse(zlib.gunzipSync(Buffer.from(z, 'base64')).toString('utf8'));
  return { docs, avisos, correr,
    memoria: () => gunzip(docs.get('vigia_estado').z),
    z: () => docs.get('vigia_estado').z.length,
    perdidos: () => (docs.get('vigia_perdidos') || {}).items || {} };
}

const plata = () => ({ transactions: [it('t1', { name: 'Súper', date: '2026-12-01', amount: 5 })] });
const todo = () => Object.assign(plata(), {
  notas: [it('n1', { texto: 'Comprar   pilas\npara el control remoto del living y avisar', fecha: '2026-12-02' })],
  reminders: { vida: [it('r1', { title: 'Turno', datetime: '2026-12-30T10:00' })] },
  habitTrackers: { salud: [habito('h1')] }, habitosArchivados: { salud: [habito('h2')] },
});

test.describe('vigilante', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('memoria de la versión anterior (solo plata): lo recién protegido no genera avisos', async () => {
    const s = servidor();
    const z = zlib.gzipSync(Buffer.from(JSON.stringify({ ids: { 'transactions|t1': plata().transactions[0] }, sos: {}, avisados: [] }))).toString('base64');
    s.docs.set('vigia_estado', { f: 2, v: 'x', n: 0, z });
    await s.correr(todo()); await s.correr(); await s.correr(todo());
    expect(s.avisos).toEqual([]);
    expect(Object.keys(s.memoria().ids).sort()).toEqual(['habitTrackers|h1', 'habitTrackers|h2', 'notas|n1', 'reminders|r1', 'transactions|t1']);
  });

  test('archivar y mover de sección no avisa', async () => {
    const s = servidor();
    await s.correr(todo());
    const st = todo();
    st.reminders = { vida: [], finanzas: st.reminders.vida };
    st.habitTrackers = { salud: st.habitosArchivados.salud }; st.habitosArchivados = { salud: [habito('h1')] };
    await s.correr(st); await s.correr(); await s.correr();
    expect(s.avisos).toEqual([]);
    expect(s.perdidos()).toEqual({});
  });

  test('desaparecen: avisa, guarda la copia, el nombre y de qué lista era', async () => {
    const s = servidor();
    await s.correr(todo());
    const st = todo(); st.notas = []; st.reminders.vida = []; st.habitosArchivados.salud = [];
    await s.correr(st); await s.correr();
    expect(s.avisos).toEqual(['Falta en la nube: 1 nota, 1 recordatorio, 1 hábito. Tocá para recuperarlo.']);
    const p = s.perdidos();
    expect(JSON.parse(p['notas|n1'].r)).toEqual(todo().notas[0]);
    expect(p['notas|n1'].l).toContain('Comprar pilas para el control');
    expect(p['reminders|r1'].en).toBe('reminders.vida');
    expect(p['habitTrackers|h2'].en).toBe('habitosArchivados.salud');
  });

  // 800 registros de plata + 300 notas de 3000 caracteres que no comprimen (peor caso) + 60 hábitos con un año de marcas.
  const grande = () => {
    const dia = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const days = () => Object.fromEntries(Array.from({ length: 365 }, (_, i) => [dia(i), Math.random() < 0.7 ? 'done' : 'missed']));
    return {
      transactions: Array.from({ length: 800 }, (_, i) => it('mov-' + i, { name: 'gasto ' + i, date: dia(i % 365), amount: i * 37, currency: 'ARS', category: 'food', accountId: 'acc-main' })),
      notas: Array.from({ length: 300 }, (_, i) => it('n' + i, { titulo: 'Nota ' + i, texto: crypto.randomBytes(2250).toString('base64') })),
      habitTrackers: { salud: Array.from({ length: 60 }, (_, i) => habito('h' + i, { days: days() })) },
    };
  };
  const conCopia = (mem, pre) => Object.entries(mem).filter(([k, v]) => k.startsWith(pre) && typeof v === 'object').length;

  test('textos largos: la memoria no pasa el tope y la plata conserva su copia', async () => {
    const s = servidor(), g = grande();
    await s.correr(g);
    expect(s.z()).toBeLessThanOrEqual(TOPE_Z);
    const m = s.memoria().ids;
    console.log('[medida] memoria comprimida', s.z(), 'de', TOPE_Z, '· con copia: plata', conCopia(m, 'transactions|'), 'notas', conCopia(m, 'notas|'), 'hábitos', conCopia(m, 'habitTrackers|'));
    expect(conCopia(m, 'transactions|')).toBe(800);
    expect(conCopia(m, 'habitTrackers|'), 'los hábitos comprimen bien: no pierden la copia por las notas').toBe(60);
    expect(conCopia(m, 'notas|'), 'se achica solo lo necesario').toBeGreaterThan(100);
  });

  test('se vacía todo: la plata entra primero en el panel, con copia, y el documento no pasa 1 MiB', async () => {
    const s = servidor(), g = grande();
    g.registroRespuestas = Array.from({ length: 1500 }, (_, i) => it('resp-' + i, { actividad: 'x'.repeat(100) }));
    await s.correr(g);
    await s.correr({ foco: {} }); await s.correr();
    const p = s.perdidos(), bytes = Buffer.byteLength(JSON.stringify(s.docs.get('vigia_perdidos')));
    console.log('[medida] vigia_perdidos', bytes, 'bytes · entradas', Object.keys(p).length, '· con copia', Object.values(p).filter((x) => x.r).length, '· memoria', s.z());
    expect(Object.entries(p).filter(([k, v]) => k.startsWith('transactions|') && v.r).length).toBe(800);
    expect(bytes).toBeLessThan(1000000);
    expect(s.z()).toBeLessThanOrEqual(TOPE_Z);
  });
});

// ── En la app ──
const nube = (p) => p.evaluate(async () => JSON.parse(await _docStateRaw((await _DOC().get()).data())));
const libro = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('_bajasManuales') || '{}')).sort());
const eventos = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter((e) => e.tipo === 'bajas-frenadas'));
const resumenDe = (st) => ({ n: (st.notas || []).map((x) => x.id), r: ((st.reminders || {}).vida || []).map((x) => x.id),
  h: ((st.habitTrackers || {}).salud || []).map((x) => x.id).filter((x) => x.startsWith('hx')), a: ((st.habitosArchivados || {}).salud || []).map((x) => x.id) });

async function sembrarApp(p) {
  await idle(p);
  await p.evaluate(() => {
    const h = (id) => ({ id, name: 'Hábito ' + id, emoji: '📌', days: { '2026-12-01': 'done' } });
    S.notas = ['n1', 'n2'].map((id) => ({ id, categoria: 'x', titulo: id, texto: 'x', fecha: '2026-12-22' }));
    S.reminders.vida = ['r1', 'r2'].map((id) => ({ id, title: id, datetime: '', priority: 'medium' }));
    S.habitTrackers.salud.push(h('hx1'), h('hx2'));
    saveState();
  });
  await idle(p);
  await p.evaluate(() => { localStorage.removeItem('_bajasManuales'); localStorage.setItem('_syncEvents', '[]'); });
}

test.describe('app', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('lo que se pierde sin borrarlo se repone al guardar; archivar y desarchivar no', async ({ cmPage: p, consoleErrors }) => {
    await sembrarApp(p);
    await p.evaluate(() => habitArchivar('salud', 'hx1'));
    await idle(p);
    expect(resumenDe(await nube(p))).toMatchObject({ h: ['hx2'], a: ['hx1'] });
    await p.evaluate(() => habitDesarchivar('salud', 'hx1'));
    await idle(p);
    await p.evaluate(() => habitArchivar('salud', 'hx2'));
    await idle(p);
    expect(await libro(p)).toEqual([]);
    expect(await eventos(p)).toEqual([]);
    await p.evaluate(async () => {   // se pierden sin que nadie los borre (sin saveState)
      S.notas = S.notas.filter((x) => x.id !== 'n2');
      S.reminders.vida = S.reminders.vida.filter((x) => x.id !== 'r2');
      S.habitosArchivados.salud = [];
      _bajasRetomar();   // como un reemplazo que no hizo el usuario (fixtures.js anota como baja cualquier otro cambio)
      await _fbDoSave();
    });
    const esperado = { n: ['n1', 'n2'], r: ['r1', 'r2'], h: ['hx1'], a: ['hx2'] };
    expect(resumenDe(await nube(p))).toEqual(esperado);
    expect(resumenDe(await p.evaluate(() => JSON.parse(JSON.stringify(S))))).toEqual(esperado);
    expect((await eventos(p)).map((e) => e.claves.slice().sort())).toEqual([['habitTrackers|hx2', 'notas|n2', 'reminders|r2']]);
    expect(consoleErrors).toEqual([]);
  });

  test('borrar con la interfaz no vuelve; «deshacer» lo saca del libro', async ({ cmPage: p, consoleErrors }) => {
    await sembrarApp(p);
    p.on('dialog', (d) => d.accept());
    await p.evaluate(() => {
      notasDelete('n2'); deleteReminder('vida', 'r2');
      document.getElementById('habitSection').value = 'salud'; deleteHabit('hx2');
    });
    await idle(p);
    expect(resumenDe(await nube(p))).toEqual({ n: ['n1'], r: ['r1'], h: ['hx1'], a: [] });
    expect(await libro(p)).toEqual(['habitTrackers|hx2', 'notas|n2', 'reminders|r2']);
    expect(await eventos(p)).toEqual([]);
    await p.evaluate(() => CMUndo.deshacerUltimo());
    await idle(p);
    expect(resumenDe(await nube(p)).h).toEqual(['hx1', 'hx2']);
    expect(await libro(p)).not.toContain('habitTrackers|hx2');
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

test.describe('panel', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('muestra nombre y tipo, y «Recuperar todo» devuelve cada cosa a su lista', async ({ cmPage: p, consoleErrors }) => {
    await p.addInitScript(initPerdidos);
    await base(p);
    if (await p.locator('#login-screen').count()) await completeLoginOverlay(p);
    await quieto(p);
    const casos = [
      ['notas|zn', { id: 'zn', titulo: '', texto: 'Primeras palabras de una nota muy larga que sigue y sigue sin terminar nunca más' }, '', 'Nota', 'Primeras palabras'],
      ['reminders|zr', { id: 'zr', title: 'Turno médico', datetime: '2026-12-30T10:00' }, 'reminders.salud', 'Recordatorio', 'Turno médico'],
      ['habitTrackers|zh', { id: 'zh', name: 'Meditar', days: {} }, 'habitosArchivados.salud', 'Hábito', 'Meditar'],
      ['lawPlan|zl', { id: 'zl', subject: 'Materia inventada', target: 'Junio 2027' }, '', 'Materia del plan', 'Materia inventada'],
      ['fichero|zf', { id: 'zf', nombre: 'Ana', apellido: 'Prueba' }, '', 'Persona del fichero', 'Ana Prueba'],
      ['registroRespuestas|zq', { id: 'zq', fecha: '2026-12-03', actividad: 'Estudiar contratos' }, '', 'Respuesta de Registros', 'Estudiar contratos'],
    ];
    await p.evaluate((casos) => {
      const items = {};
      casos.forEach(([k, r, en]) => { items[k] = Object.assign({ r: JSON.stringify(r), l: 'x', at: Date.now() }, en ? { en } : {}); });
      sessionStorage.setItem('__perdidos', JSON.stringify({ items }));
      delete S.habitosArchivados;
      CMVigiaPanel.open();
    }, casos);
    const panel = p.locator('#vp-overlay');
    await expect(panel.locator('.vp-card')).toHaveCount(casos.length);
    for (const [k, , , tipo, nombre] of casos) {
      const c = panel.locator('.vp-card[data-k="' + k + '"]');
      await expect(c.locator('.sdiag-chip')).toHaveText(tipo);
      await expect(c.locator('.vp-nombre')).toContainText(nombre);
    }
    expect((await panel.locator('.vp-card[data-k="notas|zn"] .vp-nombre').textContent()).length).toBeLessThanOrEqual(60);
    await expect(panel).not.toContainText('saldos');
    await panel.locator('.vp-todo').click();
    await expect(panel.locator('.vp-msg')).toHaveText('Listo, recuperé 6.');
    await quieto(p);
    const st = JSON.parse(await p.evaluate(async () => _docStateRaw(JSON.parse(sessionStorage.getItem('__srv')))));
    const tiene = (l, id) => (l || []).filter((x) => x.id === id).length;
    expect([tiene(st.notas, 'zn'), tiene(st.reminders.salud, 'zr'), tiene(st.habitosArchivados.salud, 'zh'), tiene(st.lawPlan, 'zl'), tiene(st.fichero, 'zf'), tiene(st.registroRespuestas, 'zq')]).toEqual([1, 1, 1, 1, 1, 1]);
    expect(await p.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem('__perdidos')).items))).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
