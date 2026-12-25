// Archivo por año con DOS equipos de verdad: dos contextos del navegador (localStorage, IndexedDB y caché propios) con el código real de la
// app, contra una nube común que vive en este proceso (transacciones con control de versión, aviso en vivo, señal que se corta).
// Datos inventados. El año archivado es siempre el anterior al actual.
//   ANUAL_ROJO=<carpeta>  sirve desde ahí anual.js, app.js, etc. (para ver las pruebas en rojo con el código de antes)
//   SEM=1,2,3 | N=40      semillas de la prueba al azar · PASOS=22 · TRAZA=1
'use strict';
const fs = require('fs'), path = require('path');
const base = require('@playwright/test');
const { buildInitScript } = require('./support/mock-firebase');
const { test, expect } = base;
const ESTADO_BASE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'estado-base.json'), 'utf8'));

test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
const HOY = new Date().getFullYear(), Y = HOY - 1, H = 'appdata/lifedash_v2';
const copia = o => JSON.parse(JSON.stringify(o));
const p2 = n => String(n).padStart(2, '0');

// ── La nube ──
class Nube {
  constructor(estado) { this.docs = new Map(); this.v = 0; this.equipos = []; this.escribir([[H, { state: JSON.stringify(estado), _savedAt: Date.now() - 60000, _wid: 'v0', _dev: 'PC' }]]); }
  leer(p) { const d = this.docs.get(p); return d ? { data: copia(d.data), v: d.v } : { data: null, v: 0 }; }
  escribir(l) { l.forEach(([p, data]) => { if (data === null) this.docs.delete(p); else this.docs.set(p, { data: copia(data), v: ++this.v }); }); if (l.some(x => x[0] === H)) this.equipos.forEach(e => e.avisar()); }
  // Transacción: solo entra si nada de lo leído cambió.
  confirmar(leidos, l) { if (leidos.some(([p, v]) => (this.docs.get(p) || { v: 0 }).v !== v)) return false; this.escribir(l); return true; }
  listar(col) { return [...this.docs].filter(([p]) => p.startsWith(col + '/')).map(([p, d]) => ({ p, data: copia(d.data) })); }
}

// Reemplaza el firestore del mock por uno que habla con la nube de arriba. La caché del SDK (__cac) vive en sessionStorage.
function cliente() {
  const SS = sessionStorage, H = 'appdata/lifedash_v2', orig = window.firebase.firestore, cbs = [];
  const red = () => SS.getItem('__red') !== 'no';
  try { Object.defineProperty(navigator, 'onLine', { configurable: true, get: red }); } catch (e) {}
  const off = p => Object.assign(new Error('offline ' + (p || '')), { code: 'unavailable' });
  const foto = (d, fc) => ({ exists: !!d, data: () => (d ? JSON.parse(JSON.stringify(d)) : undefined), metadata: { fromCache: !!fc } });
  const cac = () => JSON.parse(SS.getItem('__cac') || 'null');
  const resolver = (prev, data, merge) => {
    const o = merge && prev ? Object.assign({}, prev) : {};
    Object.keys(data).forEach(k => { const v = data[k]; if (v && v.__fv === 'delete') delete o[k]; else if (v && v.__fv) { const cur = Array.isArray(prev && prev[k]) ? prev[k] : [], s = x => JSON.stringify(x); o[k] = v.__fv === 'union' ? cur.concat(v.els.filter(e => !cur.some(c => s(c) === s(e)))) : cur.filter(c => !v.els.some(e => s(c) === s(e))); } else o[k] = v; });
    return o;
  };
  const caido = p => SS.getItem('__archivoCaido') && /archive_/.test(p);
  const leer = async p => { if (!red() || caido(p)) throw off(p); if (/archive_/.test(p)) await new Promise(z => setTimeout(z, 120)); /* la red siempre tarda más que la copia local */ const r = await window.__nube('leer', p); if (!red()) throw off(p); return r; };
  const ref = p => ({ id: p.split('/').pop(), __p: p,
    get: async o => {
      if (p === H && ((o && o.source === 'cache') || !red())) { const c = cac(); if (!c) throw off(); return foto(c, true); }
      const r = await leer(p); if (p === H) SS.setItem('__cac', JSON.stringify(r.data)); return foto(r.data, false); },
    set: async (d, o) => { if (/\/perf_/.test(p)) return; /* métricas (perf-monitor.js): el SDK real las encola sin señal, no rechaza */ const r = await leer(p); await window.__nube('escribir', [[p, resolver(r.data, d, o && o.merge)]]); },
    update: async d => { const r = await leer(p); await window.__nube('escribir', [[p, resolver(r.data, d, true)]]); },
    delete: async () => { if (!red()) throw off(); await window.__nube('escribir', [[p, null]]); },
    onSnapshot: cb => { cbs.push(cb); const c = cac(); if (c) setTimeout(() => cb(foto(c, true)), 5); setTimeout(window.__emitir, 40); return () => {}; } });
  const col = (n, fs) => ({ doc: id => ref(n + '/' + id), where: (c, op, v) => col(n, fs.concat([[op, v]])),
    get: async () => { if (!red()) throw off(); const l = await window.__nube('listar', n); return { docs: l.map(x => ({ id: x.p.split('/').pop(), data: () => x.data, ref: ref(x.p) })).filter(d => fs.every(f => (f[0] === '>=' ? d.id >= f[1] : f[0] === '<' ? d.id < f[1] : true))) }; } });
  window.__emitir = async () => { if (!red() || SS.getItem('__sordo')) return; const r = await window.__nube('leer', H), t = JSON.stringify(r.data); if (SS.getItem('__cac') === t || !red()) return; SS.setItem('__cac', t); cbs.forEach(c => c(foto(r.data, false))); };
  window.__senal = si => { SS.setItem('__red', si ? '' : 'no'); window.dispatchEvent(new Event(si ? 'online' : 'offline')); if (si) setTimeout(window.__emitir, 20); };
  const env = () => ({ collection: n => col(n, []), enablePersistence: async () => {},
    runTransaction: async fn => {
      for (let i = 0; i < 6; i++) {
        const leidos = [], w = [], vistos = {};
        const res = await fn({ get: async r => { const x = await leer(r.__p); leidos.push([r.__p, x.v]); vistos[r.__p] = x.data; return foto(x.data, false); },
          set: (r, d, o) => { w.push([r.__p, d, o && o.merge]); } });
        if (!w.length) return res;
        const l = []; for (const [p, d, m] of w) l.push([p, resolver(m ? (p in vistos ? vistos[p] : (await leer(p)).data) : null, d, m)]);
        if (!red()) throw off();
        if (await window.__nube('confirmar', leidos, l)) { if (SS.getItem('__perdido')) { SS.removeItem('__perdido'); throw off(); } return res; }
      }
      throw Object.assign(new Error('contención'), { code: 'aborted' });
    } });
  Object.assign(env, orig);
  window.firebase.firestore = env;
}

// ── Un equipo ──
class Equipo {
  constructor(nombre, nube) { this.nombre = nombre; this.nube = nube; this.errores = []; }
  async abrirPor1ra(browser, baseURL) {
    this.ctx = await browser.newContext({ baseURL, serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 900, height: 600 } });
    const p = this.p = await this.ctx.newPage();
    p.on('pageerror', e => this.errores.push(String(e.stack || e.message)));
    p.on('dialog', d => d.accept());
    for (const u of ['**/*gstatic.com/firebasejs/**', '**/*recaptcha*/**']) await p.route(u, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '//' }));
    for (const u of ['**/*.googleapis.com/**', '**/*firebaseapp.com/**', 'https://**']) await p.route(u, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    if (process.env.ANUAL_ROJO) for (const f of fs.readdirSync(process.env.ANUAL_ROJO)) await p.route('**/' + f + '*', r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: fs.readFileSync(path.join(process.env.ANUAL_ROJO, f), 'utf8') }));
    await p.exposeFunction('__nube', (op, ...a) => this.nube[op](...a));
    await p.addInitScript({ content: buildInitScript(ESTADO_BASE) });
    await p.addInitScript(cliente);
    // Solo importa la lógica: sin pintar nada la prueba va varias veces más rápido.
    await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body>*:not(#hv-overlay){display:none!important}*{animation:none!important;transition:none!important;backdrop-filter:none!important}'; document.head.appendChild(st); }));
    this.nube.equipos.push(this);
    await p.goto('/');
    await this.lista();
  }
  avisar() { if (this.p && !this.p.isClosed()) this.p.evaluate(() => window.__emitir && window.__emitir()).catch(() => {}); }
  async lista() {
    await this.p.waitForFunction(() => typeof _estadoCargado !== 'undefined' && _estadoCargado === true && _appBooted === true, null, { timeout: 25000, polling: 20 });
    await this.p.evaluate(() => { CMAnual.equiposAlDia = () => true; });
  }
  // Cerrar y abrir la app. opts.senal: con o sin señal al abrir.
  async reabrir(senal) { if (senal !== undefined) await this.p.evaluate(s => sessionStorage.setItem('__red', s ? '' : 'no'), senal); await this.p.reload(); await this.lista(); }
  marca(k, v) { return this.p.evaluate(([k, v]) => { if (v) sessionStorage.setItem(k, '1'); else sessionStorage.removeItem(k); }, [k, v]); }
  senal(si) { return this.p.evaluate(si => __senal(si), si); }
  // Edita S como la app (fn corre en la página) y llama a saveState. Queda en este equipo; subir() lo manda.
  editar(fn, a) { return this.p.evaluate(([c, a]) => { (0, eval)('(' + c + ')')(S, a); saveState(); }, [fn.toString(), a]); }
  // Termina los guardados en curso o en espera sin aguardar los 2 s de la app.
  subir() { return this.p.evaluate(async () => { const z = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0, q = 0; i < 400 && q < 3; i++) { if (_fbSaveTid) { clearTimeout(_fbSaveTid); _fbSaveTid = null; q = 0; await _fbDoSave(); } else if (_fbSaveInProgress) { q = 0; await z(15); } else { q++; await z(15); } } }); }
  async sincronizar() { await this.subir(); await this.p.evaluate(() => _syncOnFocus()); await this.subir(); }
  async archivar(anio) { const r = await this.p.evaluate(a => CMAnual.archivar(a, { confirmo: true }), anio); await this.subir(); return r; }
  async conciliar() { const r = await this.p.evaluate(() => CMAnual.conciliar()); await this.subir(); return r; }
  leer(fn, a) { return this.p.evaluate(([c, a]) => { const r = (0, eval)('(' + c + ')')(S, a); return r === undefined ? null : JSON.parse(JSON.stringify(r)); }, [fn.toString(), a]); }
  eventos(tipo) { return this.p.evaluate(t => JSON.parse(localStorage.getItem('_syncEvents') || '[]').filter(e => e.tipo === t), tipo); }
  // Cuántos registros del año archivado lleva escritos el documento principal de la nube.
  enPrincipal() { return this.p.evaluate(async Y => { const d = await __nube('leer', 'appdata/lifedash_v2'), st = JSON.parse(await _docStateRaw(d.data)); let n = 0;
    CMAnual.TIPOS.forEach(T => { if (T.tipo === 'lista') (st[T.k] || []).forEach(e => { if (String(e.date || e.fecha).startsWith(Y)) n++; });
      else if (T.tipo === 'grupos') Object.values(st[T.k] || {}).forEach(l => (l || []).forEach(e => { if (String(e.date).startsWith(Y)) n++; }));
      else if (T.tipo === 'habitos') ['habitTrackers', 'habitosArchivados'].forEach(R => Object.values(st[R] || {}).forEach(l => l.forEach(h => Object.keys(h.days || {}).forEach(f => { if (f.startsWith(Y)) n++; }))));
      else { const v = T.ruta ? (st[T.ruta[0]] || {})[T.ruta[1]] : st[T.k]; Object.keys(v || {}).forEach(f => { if (f.startsWith(Y)) n++; }); } }); return n; }, String(Y)); }
}

// Estado de partida: el año Y entero (cantidades holgadas para que el 5 % del freno sea realista) y algo del año en curso.
function estado() {
  const st = copia(ESTADO_BASE);
  const f = (y, i) => { const d = new Date(Date.UTC(y, 0, 1 + i)); return d.toISOString().slice(0, 10); };
  st.accounts = [{ id: 'acc-main', name: 'Cuenta', balance: 100000, currency: 'ARS' }, { id: 'acc-vieja', name: 'Vieja', balance: 0, currency: 'ARS' }];
  st.cards = []; st.cardCharges = []; st.cardPayments = []; st.cardDues = []; st.subscriptions = [];
  const tx = (id, date, amount) => ({ id, date, name: 'gasto ' + id, type: 'expense', amount, currency: 'ARS', accountId: 'acc-main', category: 'food' });
  st.transactions = [];
  for (let i = 0; i < 12; i++) st.transactions.push(tx('n' + i, HOY + '-01-' + p2(1 + i), 10 + i));
  for (let i = 0; i < 160; i++) st.transactions.push(tx('t' + i, f(Y, 360 - i * 2), 100));
  st.sleepLog = {}; for (let i = 0; i < 80; i++) st.sleepLog[f(Y, i * 4)] = { hours: 7, feeling: 3 };
  st.goals = {}; for (let i = 0; i < 40; i++) st.goals[f(Y, 5 + i * 5)] = [{ id: 'g' + i, text: 'tarea ' + i, done: false }];
  const dias = () => { const d = {}; for (let i = 0; i < 90; i++) d[f(Y, i * 3)] = 'done'; return d; };
  st.habitTrackers = { vida: [{ id: 'h1', name: 'Leer', emoji: 'L', days: dias() }, { id: 'h2', name: 'Correr', emoji: 'C', days: dias() }], finanzas: [], salud: [], conocimiento: [], ia: [] };
  st.habitosArchivados = {};
  st.routines = [{ id: 'rt1', name: 'Empuje', icon: 'E', exercises: [] }, { id: 'rt2', name: 'Tirón', icon: 'T', exercises: [] }];
  st.routineLog = { rt1: [], rt2: [] }; for (let i = 0; i < 60; i++) st.routineLog[i % 2 ? 'rt1' : 'rt2'].push({ id: 'l' + i, date: f(Y, i * 6), sets: 10, vol: 100, duration: 60, exSets: {} });
  st.nwHistory = []; st.accountHistory = [];
  for (let i = 0; i < 50; i++) { st.nwHistory.push({ date: f(Y, i * 7), value: 1000 + i }); st.accountHistory.push({ date: f(Y, i * 7), accountId: 'acc-main', balance: 900 + i }, { date: f(Y, i * 7), accountId: 'acc-vieja', balance: 5 }); }
  return st;
}
const abrir = async (browser, baseURL, n = 2) => { const nube = new Nube(estado()), l = []; for (let i = 0; i < n; i++) { const e = new Equipo('AB'[i], nube); await e.abrirPor1ra(browser, baseURL); await e.sincronizar(); l.push(e); } for (const e of l) await e.sincronizar(); return { nube, A: l[0], B: l[1] }; };
const cerrar = async (...l) => { for (const e of l) if (e && e.ctx) await e.ctx.close(); };
const monto = id => [(S, id) => (S.transactions.find(t => t.id === id) || {}).amount, id];
const cuenta = (S, Y) => S.transactions.filter(t => t.date.startsWith(Y)).length;
// Todo lo que se ve, sin depender del orden de las listas.
const foto = e => e.leer((S) => ({
  tx: S.transactions.map(t => [t.id, t.date, t.amount, t.category].join('|')).sort(), sueno: Object.keys(S.sleepLog).sort().map(f => f + '|' + S.sleepLog[f].hours + '|' + S.sleepLog[f].feeling),
  tareas: Object.keys(S.goals).sort().map(f => f + ':' + (S.goals[f] || []).map(g => g.id + (g.done ? '+' : '-') + g.text).sort().join()).filter(x => !x.endsWith(':')),
  habitos: ['habitTrackers', 'habitosArchivados'].flatMap(R => Object.keys(S[R] || {}).flatMap(s => S[R][s].map(h => h.id + ':' + Object.keys(h.days).sort().map(f => f + '=' + h.days[f]).join()))).sort(),
  gym: Object.keys(S.routineLog).sort().flatMap(r => S.routineLog[r].map(l => r + '|' + l.id + '|' + l.vol)).sort(), saldos: S.accountHistory.map(h => [h.date, h.accountId, h.balance].join('|')).sort(),
  cuentas: S.accounts.map(a => a.id + '|' + a.balance).sort() }));
async function igualesTodos(browser, baseURL, nube, A, B) {
  for (let i = 0; i < 2; i++) for (const e of [A, B]) { await e.sincronizar(); await e.conciliar(); }
  await A.sincronizar(); await B.sincronizar();
  const C = new Equipo('C', nube); await C.abrirPor1ra(browser, baseURL); await C.sincronizar(); await A.sincronizar(); await B.sincronizar();
  const [a, b, c] = [await foto(A), await foto(B), await foto(C)];
  await cerrar(C);
  return { a, b, c };
}

test.describe('fallas reproducidas', () => {
  test.setTimeout(180000);
  let A, B, nube;
  test.beforeEach(async ({ browser, baseURL }) => { ({ A, B, nube } = await abrir(browser, baseURL)); });
  test.afterEach(async () => { const err = [...A.errores, ...B.errores]; await cerrar(A, B); expect(err).toEqual([]); });

  test('H1. año corregido en la PC y conciliado: el iPhone reabre con su copia vieja del archivo y no lo revierte', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true);
    await B.reabrir(true); await B.sincronizar();   // el iPhone ya tiene el archivo en su copia local
    await B.senal(false);   // y queda cerrado
    await A.editar(S => { S.transactions.find(t => t.id === 't3').amount = 999; });
    await A.subir(); expect((await A.conciliar()).escritos.length).toBe(1);
    await B.reabrir(true); await B.p.waitForTimeout(400);
    expect(await B.leer(...monto('t3')), 'el iPhone ve lo corregido').toBe(999);
    await B.editar(S => { S.transactions.find(t => t.id === 'n1').amount = 77; }); await B.subir(); await B.conciliar();
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.tx.find(t => t.startsWith('t3|'))).toContain('|999|'); expect(b).toEqual(a); expect(c).toEqual(a);
    expect(await A.enPrincipal()).toBe(0);
  });

  test('H2a. los dos abiertos: primer archivado de la PC; en el iPhone el año no desaparece ni vuelve al documento principal', async ({ browser, baseURL }) => {
    const antes = await B.leer(cuenta, String(Y));
    expect((await A.archivar(Y)).ok).toBe(true);
    await expect.poll(() => B.leer(S => (S._archivo || {}).anios || []), { timeout: 8000 }).toEqual([Y]);   // le llegó en vivo
    expect(await B.leer(cuenta, String(Y)), 'nada desaparece de la pantalla').toBe(antes);
    await B.editar(S => { S.transactions.find(t => t.id === 'n1').amount = 77; }); await B.subir();
    expect(await B.enPrincipal(), 'el año no vuelve al documento principal').toBe(0);
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.tx.length).toBe(172); expect(b).toEqual(a); expect(c).toEqual(a);
  });

  test('H2b. los dos abiertos: la PC corrige y concilia; el iPhone lo ve sin recargar y al guardar no sube el año viejo', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    await A.editar(S => { S.transactions.find(t => t.id === 't3').amount = 999; S.transactions = S.transactions.filter(t => t.id !== 't4'); });
    await A.subir(); await A.conciliar();
    await expect.poll(() => B.leer(...monto('t3')), { timeout: 8000 }).toBe(999);
    await expect.poll(() => B.leer(S => S._archivo.ver), { timeout: 8000 }).toEqual({ [Y]: 2 });
    await B.editar(S => { S.transactions.find(t => t.id === 'n1').amount = 77; }); await B.subir();
    expect(await B.enPrincipal()).toBe(0);
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.tx.find(t => t.startsWith('t3|'))).toContain('|999|'); expect(a.tx.some(t => t.startsWith('t4|'))).toBe(false); expect(b).toEqual(a); expect(c).toEqual(a);
  });

  test('H2c. llega la nube nueva pero su archivo no se puede bajar: no se aplica, nada desaparece, y al volver se completa', async ({ browser, baseURL }) => {
    await B.marca('__archivoCaido', true);
    const antes = await B.leer(cuenta, String(Y));
    expect((await A.archivar(Y)).ok).toBe(true); await B.p.waitForTimeout(500);
    expect(await B.leer(cuenta, String(Y))).toBe(antes);
    await B.editar(S => { S.transactions.find(t => t.id === 't5').amount = 55; S.transactions.find(t => t.id === 'n1').amount = 77; }); await B.subir();
    expect(await A.enPrincipal(), 'sin el archivo no se sube').toBe(0);
    expect(await B.p.evaluate(() => localStorage.getItem('_pendingCloudSave'))).toBe('1');
    await B.reabrir(); await B.subir();   // recarga con el archivo todavía caído: los cambios siguen
    expect(await B.leer(...monto('t5'))).toBe(55); expect(await B.leer(cuenta, String(Y))).toBe(antes);
    await B.marca('__archivoCaido', false); await B.senal(true);
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.tx.find(t => t.startsWith('t5|'))).toContain('|55|'); expect(a.tx.find(t => t.startsWith('n1|'))).toContain('|77|'); expect(b).toEqual(a); expect(c).toEqual(a);
  });

  const cambiosSinSenal = (S, Y) => {
    S.sleepLog[Y + '-01-05'].hours = 5; S.goals[Y + '-01-06'][0].done = true; S.habitTrackers.vida[0].days[Y + '-01-04'] = 'missed'; S.transactions.find(t => t.id === 't7').amount = 777;
    S.transactions = S.transactions.filter(t => t.id !== 't8' && t.id !== 't9'); S.transactions.unshift({ id: 'tarde', date: Y + '-12-30', name: 'tarde', type: 'expense', amount: 3, currency: 'ARS', accountId: 'acc-main', category: 'food' }); };
  const revisar = ({ a, b, c }) => {
    expect(a.sueno.find(x => x.startsWith(Y + '-01-05'))).toContain('|5|'); expect(a.tareas.find(x => x.startsWith(Y + '-01-06'))).toContain('g0+'); expect(a.habitos.find(x => x.startsWith('h1:'))).toContain(Y + '-01-04=missed');
    expect(a.tx.find(t => t.startsWith('t7|'))).toContain('|777|'); expect(a.tx.some(t => /^t[89]\|/.test(t)), 'lo borrado no revive').toBe(false); expect(a.tx.filter(t => t.startsWith('tarde|')).length).toBe(1);
    expect(a.tx.length).toBe(171); expect(b).toEqual(a); expect(c).toEqual(a); };
  for (const recarga of [false, true]) test('H3. iPhone sin señal edita y borra del año; la PC lo archiva; al volver no se pierde nada' + (recarga ? ' (cierra y reabre la app)' : ''), async ({ browser, baseURL }) => {
    await B.senal(false); await B.editar(cambiosSinSenal, String(Y)); await B.subir();
    expect((await A.archivar(Y)).ok).toBe(true);
    if (recarga) await B.reabrir(true); else await B.senal(true);
    await B.p.waitForTimeout(600);
    revisar(await igualesTodos(browser, baseURL, nube, A, B)); expect(await A.enPrincipal()).toBe(0);
  });
  test('H3. al revés: la PC archiva y edita sin señal; el iPhone corrige otro campo del mismo registro', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    await A.senal(false); await A.editar(cambiosSinSenal, String(Y)); await A.editar((S, Y) => { S.sleepLog[Y + '-01-09'].hours = 4; }, String(Y)); await A.subir();
    await B.editar((S, Y) => { S.sleepLog[Y + '-01-09'].feeling = 1; S.transactions.find(t => t.id === 't7').category = 'home'; }, String(Y)); await B.subir(); await B.conciliar();
    await A.reabrir(false); await A.senal(true); await A.p.waitForTimeout(300);
    const r = await igualesTodos(browser, baseURL, nube, A, B); revisar(r);
    expect(r.a.sueno.find(x => x.startsWith(Y + '-01-09'))).toBe(Y + '-01-09|4|1'); expect(r.a.tx.find(t => t.startsWith('t7|'))).toContain('|777|home');
  });

  // Hallado por la prueba al azar (semilla 41104): entre que se escribe el archivo del año y sube el documento principal pasan unos segundos.
  test('H3. el iPhone borra y corrige justo entre que la PC escribe el archivo y sube el documento principal', async ({ browser, baseURL }) => {
    expect((await A.p.evaluate(Y => CMAnual.archivar(Y, { confirmo: true }), Y)).ok).toBe(true);   // sin subir: el documento principal espera sus 2 s
    await B.editar((S, Y) => { S.transactions = S.transactions.filter(t => !/^t[2-4]\d$/.test(t.id)); S.routineLog.rt2 = S.routineLog.rt2.filter(l => l.id !== 'l10'); delete S.sleepLog[Y + '-01-05']; S.transactions.find(t => t.id === 't7').amount = 777; }, String(Y));
    await B.subir(); await A.subir();
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.tx.length).toBe(142); expect(a.gym.some(g => g.includes('|l10|'))).toBe(false); expect(a.sueno.length).toBe(79); expect(a.tx.find(t => t.startsWith('t7|'))).toContain('|777|');
    expect(b).toEqual(a); expect(c).toEqual(a); expect(await A.enPrincipal()).toBe(0);
  });

  test('H4. borrar un hábito, una rutina y una cuenta con cientos de registros archivados: no vuelven ni arrastran otros borrados', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    await A.p.evaluate(() => { S.transactions = S.transactions.filter(t => t.id !== 't8'); document.getElementById('habitSection').value = 'vida'; window.confirm = () => true; deleteHabit('h1'); deleteRoutineById('rt1', true); deleteAccount('acc-vieja'); });
    await A.subir(); await A.reabrir(true); await A.sincronizar();
    const ver = async e => { const f = await foto(e); return [f.habitos.some(h => h.startsWith('h1:')), f.habitos.length, f.gym.some(g => g.startsWith('rt1|')), f.saldos.some(s => s.includes('acc-vieja')), f.tx.some(t => t.startsWith('t8|'))]; };
    expect(await ver(A)).toEqual([false, 1, false, false, false]);
    expect(await A.eventos('archivo-borrado-masivo-bloqueado')).toEqual([]);
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(b).toEqual(a); expect(c).toEqual(a); expect(await ver(B)).toEqual([false, 1, false, false, false]);
  });
  test('H4. deshacer el borrado de un hábito archivado lo devuelve con todos sus días', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    const antes = await foto(A);
    await A.p.evaluate(() => { document.getElementById('habitSection').value = 'vida'; window.confirm = () => true; window.__reg = CMUndo.registrar; CMUndo.registrar = o => { window.__undo = o; }; deleteHabit('h1'); CMUndo.registrar = window.__reg; });
    await A.subir(); await A.conciliar(); await A.p.evaluate(() => { __undo.deshacer(); saveState(); }); await A.subir(); await A.conciliar();
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.habitos).toEqual(antes.habitos); expect(b).toEqual(a); expect(c).toEqual(a); expect(await A.enPrincipal()).toBe(0);
  });
  test('H4+H3. el hábito y 30 gastos se borran sin señal, antes de saber que el año se archivó', async ({ browser, baseURL }) => {
    await B.senal(false);
    await B.p.evaluate(() => { document.getElementById('habitSection').value = 'vida'; window.confirm = () => true; deleteHabit('h1'); });
    await B.editar(S => { S.transactions = S.transactions.filter(t => !/^t[1-3]\d$/.test(t.id)); });
    expect((await A.archivar(Y)).ok).toBe(true); await B.senal(true); await B.p.waitForTimeout(500);
    const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B);
    expect(a.habitos.some(h => h.startsWith('h1:'))).toBe(false); expect(a.tx.length).toBe(142); expect(b).toEqual(a); expect(c).toEqual(a);
  });
  test('el freno sigue: 30 registros archivados que desaparecen sin borrado explícito no se dan por borrados', async () => {
    expect((await A.archivar(Y)).ok).toBe(true);
    await A.editar(S => { Object.keys(S.sleepLog).slice(0, 30).forEach(f => delete S.sleepLog[f]); }); await A.subir(); await A.conciliar(); await A.reabrir(true);
    expect(await A.leer(S => Object.keys(S.sleepLog).length)).toBe(80);
  });

  test('H5. copia inicial que no se pisa, y el aviso en «Historial y restaurar»', async () => {
    expect((await A.archivar(Y)).ok).toBe(true);
    const ini = nube.leer('appdata/inicial_archive_' + Y).data; expect(ini.ver).toBe(1); expect(ini.stateZ).toBe(nube.leer('appdata/archive_' + Y).data.stateZ);
    for (const m of [201, 202]) { await A.editar((S, m) => { S.transactions.find(t => t.id === 't3').amount = m; }, m); await A.subir(); expect((await A.conciliar()).escritos.length).toBe(1); }
    expect(nube.leer('appdata/inicial_archive_' + Y).data).toEqual(ini); expect(nube.leer('appdata/archive_' + Y + '_bak').data.ver).toBe(2);
    await A.p.evaluate(() => { CMHistorial.open(); }); await A.p.waitForTimeout(600);
    await A.p.evaluate(() => { const b = document.querySelector('#hv-overlay .hv-body button:not(.hv-back)'); b.click(); });
    await expect(A.p.locator('#hv-overlay .hv-anios')).toContainText('Lo de ' + Y + ' está guardado en su propio archivo');
    expect((await A.p.evaluate(Y => CMAnual.restaurarArchivo(Y, { inicial: true }), Y)).ok).toBe(true); await A.subir();
    expect(await A.leer(...monto('t3'))).toBe(100); await B.sincronizar(); expect(await B.leer(...monto('t3')), 'el otro equipo también lo ve').toBe(100);
  });
});

// ── Sin ningún año archivado (lo que pasa hoy en producción) ──
test('sin años archivados nada de esto corre: mismos objetos, cero combinaciones por vistas, cero lecturas de archivo, y la nube es JSON de S', async ({ browser, baseURL }) => {
  test.setTimeout(180000);
  const { nube, A, B } = await abrir(browser, baseURL), pedidos = [], leer = nube.leer.bind(nube);
  nube.leer = p => { if (/archive_/.test(p)) pedidos.push(p); return leer(p); };
  const espiar = e => e.p.evaluate(() => { window.__usos = []; ['combinar3', 'rebasar', 'puedeCombinar', 'traer', 'arrancar', 'frenado', 'escribirAnio', 'cargarAnio'].forEach(k => { const f = CMAnual[k]; CMAnual[k] = function () { __usos.push(k); return f.apply(this, arguments); }; }); });
  for (const e of [A, B]) await espiar(e);
  await B.senal(false); await B.editar((S, Y) => { S.sleepLog[Y + '-01-05'].hours = 5; S.transactions = S.transactions.filter(t => t.id !== 't8'); }, String(Y)); await B.subir();
  await A.editar((S, Y) => { S.sleepLog[Y + '-01-05'].feeling = 1; S.transactions.find(t => t.id === 't7').amount = 777; }, String(Y)); await A.subir();
  await B.senal(true); await B.p.waitForTimeout(300); await B.sincronizar(); await A.sincronizar();
  await A.p.evaluate(() => { document.getElementById('habitSection').value = 'vida'; window.confirm = () => true; deleteHabit('h1'); }); await A.subir(); await A.conciliar(); await B.sincronizar();
  for (const e of [A, B]) expect(await e.p.evaluate(async () => { const raw = await _docStateRaw((await __nube('leer', 'appdata/lifedash_v2')).data), o = { _archivo: undefined };
    return { usos: __usos, diario: CMAnual.diario(S) === S, con: CMAnual.conArchivo(S) === S, plena: _plena(S) === S, archivo: '_archivo' in S || raw.includes('"_archivo"'), nube: raw === JSON.stringify(S), bajar: _anualBajar(raw), directo: _combinarDiarios(o, S, o, (b, l, c) => l === S && b === o && c === o) }; }))
    .toEqual({ usos: [], diario: true, con: true, plena: true, archivo: false, nube: true, bajar: null, directo: true });
  await B.reabrir(true); await B.sincronizar(); expect(await foto(B)).toEqual(await foto(A));
  expect((await foto(B)).sueno.find(x => x.startsWith(Y + '-01-05'))).toBe(Y + '-01-05|5|1');
  expect(pedidos).toEqual([]); expect([...nube.docs.keys()].filter(p => /archive_/.test(p))).toEqual([]);
  await cerrar(A, B);
});

// ── Propiedad general, al azar ──
// Dos equipos editan, borran, agregan, archivan, concilian, recargan, pierden señal y la recuperan en cualquier orden. Cada dato lo toca un
// solo equipo (así el resultado correcto es uno solo, sin «gana el último»), pero comparten registros (campos distintos del mismo gasto o
// noche), días de tareas y hábitos. Después de cada paso cada equipo ve lo suyo tal como lo dejó; al final los dos, y un tercero que abre
// de cero, ven exactamente el modelo, sin repetidos y sin nada del año archivado en el documento principal.
const SEMILLAS = process.env.SEM ? process.env.SEM.split(',').map(Number) : Array.from({ length: +process.env.N || 6 }, (_, i) => (+process.env.DESDE || 0) + 1009 + i * 7919);
for (const semilla of SEMILLAS) test('al azar ' + semilla, async ({ browser, baseURL }) => {
  test.setTimeout(240000);
  let r = semilla; const rnd = n => (r = (r * 48271) % 2147483647) % n, uno = l => l[rnd(l.length)];
  const { nube, A, B } = await abrir(browser, baseURL), traza = [];
  // Modelo: 'tipo|clave|campo' → valor (null = borrado). dueño: 0 = A, 1 = B.
  const ini = await A.leer(S => ({ tx: S.transactions, sueno: S.sleepLog, tareas: S.goals, hab: S.habitTrackers.vida, gym: S.routineLog }));
  const M = { tx: new Map(ini.tx.map(t => [t.id, t])), sueno: new Map(Object.entries(ini.sueno)), tareas: new Map(Object.entries(ini.tareas).flatMap(([f, l]) => l.map(g => [g.id, { f, done: g.done }]))),
    hab: new Map(ini.hab.map(h => [h.id, h.days])), gym: new Map(Object.entries(ini.gym).flatMap(([g, l]) => l.map(x => [x.id, { g, vol: x.vol }]))) };
  const num = id => +id.replace(/\D/g, ''), de = (id, q) => (/^[AB]/.test(id) ? id[0] === 'AB'[q] : num(id) % 2 === q), comp = id => /^t1[2-5]\d$/.test(id);
  let k = 0, ediciones = 0;
  const t0 = Date.now();
  const ed = { };
  // Cada una devuelve [fn, dato] para la página y actualiza el modelo.
  ed.monto = q => { const id = uno([...M.tx.keys()].filter(x => (comp(x) ? q === 0 : de(x, q)))), v = rnd(9000) + 1; M.tx.get(id).amount = v; return [(S, [id, v]) => { S.transactions.find(t => t.id === id).amount = v; }, [id, v]]; };
  ed.categoria = () => { const id = 't' + (120 + rnd(40)), v = uno(['home', 'food', 'ocio']); M.tx.get(id).category = v; return [(S, [id, v]) => { S.transactions.find(t => t.id === id).category = v; }, [id, v]]; };
  ed.bajaTx = q => { const id = uno([...M.tx.keys()].filter(x => !comp(x) && de(x, q))); M.tx.delete(id); return [(S, id) => { S.transactions = S.transactions.filter(t => t.id !== id); }, id]; };
  ed.altaTx = q => { const t = { id: 'AB'[q] + 't' + k++, date: (rnd(3) ? Y : HOY) + '-0' + (1 + rnd(9)) + '-1' + rnd(9), name: 'alta', type: 'expense', amount: rnd(500) + 1, currency: 'ARS', accountId: 'acc-main', category: 'food' }; M.tx.set(t.id, copia(t)); return [(S, t) => { S.transactions.unshift(t); }, t]; };
  ed.noche = q => { const l = [...M.sueno.keys()], f = uno(l.slice(40)), c = q ? 'feeling' : 'hours', v = 1 + rnd(9); M.sueno.get(f)[c] = v; return [(S, [f, c, v]) => { S.sleepLog[f][c] = v; }, [f, c, v]]; };
  ed.bajaNoche = q => { const l = [...M.sueno.keys()].filter(f => ini.sueno[f] && Object.keys(ini.sueno).indexOf(f) < 40 && Object.keys(ini.sueno).indexOf(f) % 2 === q); if (!l.length) return ed.monto(q); const f = uno(l); M.sueno.delete(f); return [(S, f) => { delete S.sleepLog[f]; }, f]; };
  ed.tarea = q => { const l = [...M.tareas].filter(([id]) => de(id, q)); if (!l.length) return ed.monto(q); const [id, g] = uno(l); g.done = !g.done; return [(S, [f, id, v]) => { S.goals[f].find(g => g.id === id).done = v; }, [g.f, id, g.done]]; };
  ed.altaTarea = q => { const f = uno(Object.keys(ini.tareas).slice(0, 8)), id = 'AB'[q] + 'g' + k++; M.tareas.set(id, { f, done: false }); return [(S, [f, id]) => { (S.goals[f] = S.goals[f] || []).push({ id, text: id, done: false }); }, [f, id]]; };
  ed.dia = q => { const vivos = [...M.hab.keys()], h = uno(vivos), i = rnd(60) * 2 + q, f = new Date(Date.UTC(Y, 3, 1 + i)).toISOString().slice(0, 10), v = uno(['done', 'missed', 'partial', null]), d = M.hab.get(h); if (v) d[f] = v; else delete d[f]; return [(S, [h, f, v]) => { const d = S.habitTrackers.vida.find(x => x.id === h).days; if (v) d[f] = v; else delete d[f]; }, [h, f, v]]; };
  ed.gym = q => { const l = [...M.gym].filter(([id]) => de(id, q)), o = rnd(3); if (o && l.length) { const [id, x] = uno(l); if (o === 1) { M.gym.delete(id); return [(S, [g, id]) => { S.routineLog[g] = S.routineLog[g].filter(x => x.id !== id); }, [x.g, id]]; } x.vol = rnd(999); return [(S, [g, id, v]) => { S.routineLog[g].find(x => x.id === id).vol = v; }, [x.g, id, x.vol]]; }
    const id = 'AB'[q] + 'l' + k++, x = { g: uno(['rt1', 'rt2']), vol: 5 }; M.gym.set(id, x); return [(S, [g, id, d]) => { S.routineLog[g].push({ id, date: d, sets: 1, vol: 5, duration: 1, exSets: {} }); }, [x.g, id, Y + '-07-0' + (1 + rnd(9))]]; };
  const esperado = () => ({ tx: [...M.tx.values()].map(t => [t.id, t.date, t.amount, t.category].join('|')).sort(), sueno: [...M.sueno].map(([f, s]) => f + '|' + s.hours + '|' + s.feeling).sort(),
    tareas: [...M.tareas].map(([id, g]) => g.f + '|' + id + '|' + g.done).sort(), hab: [...M.hab].map(([h, d]) => h + ':' + Object.keys(d).sort().map(f => f + '=' + d[f]).join()).sort(), gym: [...M.gym].map(([id, x]) => x.g + '|' + id + '|' + x.vol).sort() });
  const ve = e => e.leer(S => ({ tx: S.transactions.map(t => [t.id, t.date, t.amount, t.category].join('|')).sort(), sueno: Object.keys(S.sleepLog).map(f => f + '|' + S.sleepLog[f].hours + '|' + S.sleepLog[f].feeling).sort(),
    tareas: Object.keys(S.goals).flatMap(f => (S.goals[f] || []).map(g => f + '|' + g.id + '|' + g.done)).sort(), hab: S.habitTrackers.vida.map(h => h.id + ':' + Object.keys(h.days).sort().map(f => f + '=' + h.days[f]).join()).sort(), gym: Object.keys(S.routineLog).flatMap(g => S.routineLog[g].map(x => g + '|' + x.id + '|' + x.vol)).sort() }));
  // Lo que es de cada equipo tiene que verse en él siempre, pase lo que pase con la señal.
  const propio = (f, q) => ({ tx: f.tx.map(x => x.split('|')).filter(x => comp(x[0]) || de(x[0], q)).map(x => (comp(x[0]) ? [x[0], q ? x[3] : x[2]] : x).join('|')), gym: f.gym.filter(x => de(x.split('|')[1], q)), tareas: f.tareas.filter(x => de(x.split('|')[1], q)),
    dias: f.hab.flatMap(x => x.slice(3).split(',').filter(Boolean).map(d => x.slice(0, 3) + d)).filter(d => { const i = Math.round((Date.parse(d.slice(3, 13)) - Date.UTC(Y, 3, 1)) / 864e5); return i >= 0 && i < 120 && i % 2 === q; }).sort() });
  const nombres = Object.keys(ed), eq = [A, B];
  let archivado = false; const desde = 2 + rnd(8);   // desde ese paso se intenta archivar hasta lograrlo: el resto de la secuencia corre con el año archivado
  const paso = async i => {
    const q = rnd(2), e = eq[q], azar = rnd(20), x = !archivado && i >= desde && rnd(2) ? 17 : azar; let t;
    if (x < 9) { let n = uno(nombres); if (n === 'categoria' && q === 0) n = 'monto'; const [fn, a] = ed[n](q); ediciones++; await e.editar(fn, a); t = n + ' ' + JSON.stringify(a).slice(0, 60); if (rnd(3)) { await e.subir(); t += ' subir'; } }
    else if (x === 9) { t = 'subir'; await e.subir(); }
    else if (x <= 11) { const s = !!rnd(3); t = 'señal ' + s; await e.senal(s); await e.p.waitForTimeout(uno([0, 60, 200])); }
    else if (x === 12) { const s = !rnd(2); t = 'sordo ' + s; await e.marca('__sordo', s); }
    else if (x === 13) { const s = !rnd(2); t = 'archivo caído ' + s; await e.marca('__archivoCaido', s); }
    else if (x === 14) { t = 'se pierde la próxima confirmación'; await e.marca('__perdido', true); }
    else if (x <= 16) { const s = !!rnd(3); t = 'reabre ' + (s ? 'con' : 'sin') + ' señal'; await e.reabrir(s); await e.p.waitForTimeout(uno([0, 80, 300])); }
    else if (x === 17) { t = 'archivar'; if (await e.p.evaluate(() => !!CMAnual.confirmado())) { const z = await e.archivar(Y); archivado = archivado || z.ok; t += ' ' + JSON.stringify(z); } }
    else { t = 'conciliar ' + JSON.stringify(await e.conciliar()).slice(0, 120); }
    traza.push('AB'[q] + ' ' + t); if (process.env.TRAZA) console.log(((Date.now() - t0) / 1000).toFixed(1), 'AB'[q], t);
    const m = esperado(); for (const z of [0, 1]) expect(propio(await ve(eq[z]), z), 'equipo ' + 'AB'[z] + ' ve lo suyo').toEqual(propio(m, z));
  };
  try {
    for (let i = 0, n = +process.env.PASOS || 22; i < n; i++) await paso(i);
    for (const e of eq) for (const m of ['__sordo', '__archivoCaido', '__perdido']) await e.marca(m, false);
    if (rnd(2)) { await A.senal(true); await B.senal(true); } else { await B.reabrir(true); await A.reabrir(true); }
    for (const e of eq) await e.sincronizar();
    await A.sincronizar(); traza.push('fin: archivar ' + JSON.stringify(await A.archivar(Y)));
    const antes = await A.enPrincipal(); expect(antes, 'el año no vuelve entero').toBeLessThanOrEqual(ediciones);
    for (let i = 0; i < 2; i++) for (const e of eq) { await e.sincronizar(); await e.conciliar(); }
    for (const e of eq) await e.sincronizar();
    const C = new Equipo('C', nube); await C.abrirPor1ra(browser, baseURL); await C.sincronizar();
    const m = esperado(), vs = [await ve(A), await ve(B), await ve(C)], n = await A.enPrincipal(); await cerrar(C);
    vs.forEach((v, i) => expect(v, 'ABC'[i] + ' ve el modelo').toEqual(m));
    expect(n, 'nada del año archivado en el documento principal').toBe(0);
    expect([...A.errores, ...B.errores]).toEqual([]);
  } catch (e) { e.message = 'semilla ' + semilla + '\n' + traza.join('\n') + '\n' + e.message; throw e; }
  finally { await cerrar(A, B); }
});
