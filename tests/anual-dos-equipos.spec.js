// Archivo por año con DOS equipos de verdad: dos contextos del navegador (localStorage, IndexedDB y caché propios) con el código real de la
// app, contra una nube común que vive en este proceso (transacciones con control de versión, aviso en vivo, señal que se corta).
// Datos inventados. El año archivado es siempre el anterior al actual.
//   ANUAL_ROJO=<carpeta>  sirve desde ahí anual.js, app.js, etc. (para ver las pruebas en rojo con el código de antes)
//   SEM=1,2,3 | N=40      semillas de la prueba al azar · PASOS=30 · TRAZA=1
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
  // Microcortes: con __micro = n, una de cada n lecturas o escrituras falla (antes de llegar, o llega y se pierde la respuesta).
  const micro = () => { const n = +SS.getItem('__micro'); if (!n) return false; const s = ((+SS.getItem('__ms') || 7) * 48271) % 2147483647; SS.setItem('__ms', s); return s % n === 0; };
  const caido = p => SS.getItem('__archivoCaido') && /archive_/.test(p);
  const leer = async p => { if (!red() || caido(p) || micro()) throw off(p); if (/archive_/.test(p)) await new Promise(z => setTimeout(z, +SS.getItem('__lento') || 120)); /* la red siempre tarda más que la copia local */ const r = await window.__nube('leer', p); if (!red() || micro()) throw off(p); return r; };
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
        if (!red() || micro()) throw off();
        if (await window.__nube('confirmar', leidos, l)) { if (micro()) throw off(); if (SS.getItem('__perdido')) { SS.removeItem('__perdido'); throw off(); } return res; }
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
  marca(k, v) { return this.p.evaluate(([k, v]) => { if (v) sessionStorage.setItem(k, v === true ? '1' : String(v)); else sessionStorage.removeItem(k); }, [k, v]); }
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
  // El navegador borra solo IndexedDB (la copia local del archivo).
  sinIdb() { return this.p.evaluate(() => new Promise(r => { const q = indexedDB.open('cm-archivo', 1); q.onupgradeneeded = () => q.result.createObjectStore('anios'); q.onsuccess = () => { const t = q.result.transaction(['anios'], 'readwrite'); t.objectStore('anios').clear(); t.oncomplete = () => { q.result.close(); r(); }; }; })); }
  completo() { return this.p.evaluate(() => CMAnual.completo()); }
  // ¿Se repuso una copia anterior y todavía se espera la última? (según este equipo)
  esperando() { return this.p.evaluate(Y => !!((S._archivo || {}).espera || {})[Y], Y); }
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
const abrir = async (browser, baseURL, n = 2) => { const nube = new Nube(estado()), l = []; for (let i = 0; i < n; i++) { const e = new Equipo('ABC'[i], nube); await e.abrirPor1ra(browser, baseURL); await e.sincronizar(); l.push(e); } for (const e of l) await e.sincronizar(); return { nube, A: l[0], B: l[1], l }; };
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
  const C = new Equipo('D', nube); await C.abrirPor1ra(browser, baseURL); await C.sincronizar(); await A.sincronizar(); await B.sincronizar();
  const [a, b, c] = [await foto(A), await foto(B), await foto(C)];
  await cerrar(C);
  return { a, b, c };
}

test.describe('fallas reproducidas', () => {
  test.setTimeout(180000);
  let A, B, nube;
  test.beforeEach(async ({ browser, baseURL }) => { ({ A, B, nube } = await abrir(browser, baseURL)); });
  test.afterEach(async () => { if (!A) return; const err = [...A.errores, ...B.errores]; await cerrar(A, B); expect(err).toEqual([]); });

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
  // (Desde el 25/12 se escriben juntos: la prueba queda para que esa ventana no vuelva.)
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

  // ── Verificación ciega del 25/12 (V1–V6) ──
  const pon = (e, id, v) => e.editar((S, [id, v]) => { S.transactions.find(t => t.id === id).amount = v; }, [id, v]);
  const borrar = (e, l) => e.editar((S, l) => { S.transactions = S.transactions.filter(t => !l.includes(t.id)); }, l);
  const esp = ms => new Promise(z => setTimeout(z, ms)), AR = 'appdata/archive_' + Y;
  const verPrincipal = async () => A.p.evaluate(async () => JSON.parse(await _docStateRaw((await __nube('leer', 'appdata/lifedash_v2')).data))._archivo.ver);
  const convergen = async (browser, baseURL) => { const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B); expect(b).toEqual(a); expect(c).toEqual(a); expect(await verPrincipal()).toEqual({ [Y]: nube.leer(AR).data.ver }); return a; };
  const mt = (f, id) => (f.tx.find(t => t.startsWith(id + '|')) || '').split('|')[2];

  for (const como of ['aviso en vivo', 'al volver a la app']) test('V1. mientras baja el archivo se edita y ese guardado falla: lo cargado no se pisa (' + como + ')', async ({ browser, baseURL }) => {
    if (como !== 'aviso en vivo') await B.marca('__sordo', true);
    await B.marca('__lento', 1500); expect((await A.archivar(Y)).ok).toBe(true);
    if (como !== 'aviso en vivo') await B.p.evaluate(() => { _syncOnFocus(); });
    await esp(500);   // el iPhone está bajando el archivo
    await B.editar((S, HOY) => { S.transactions.find(t => t.id === 't6').amount = 222; S.transactions.unshift({ id: 'nuevo', date: HOY + '-03-03', name: 'x', type: 'expense', amount: 9, currency: 'ARS', accountId: 'acc-main', category: 'food' }); }, HOY);
    await B.p.evaluate(async () => { clearTimeout(_fbSaveTid); _fbSaveTid = null; sessionStorage.setItem('__micro', '1'); const p = _fbDoSave(); await new Promise(z => setTimeout(z, 150)); sessionStorage.removeItem('__micro'); await p; });
    expect(await B.p.evaluate(() => [localStorage.getItem('_pendingCloudSave'), _fbSaveTid])).toEqual(['1', null]);
    for (let i = 0; i < 24; i++) { expect(await B.leer(S => [S.transactions.find(t => t.id === 't6').amount, S.transactions.some(t => t.id === 'nuevo')])).toEqual([222, true]); await esp(150); }
    await B.marca('__lento', false); await B.marca('__sordo', false);
    const a = await convergen(browser, baseURL); expect(mt(a, 't6')).toBe('222'); expect(mt(a, 'nuevo')).toBe('9');
  });

  test('V2. volver un dato archivado al valor que tenía, justo cuando el otro equipo acaba de conciliar', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    await A.editar((S, Y) => { S.transactions.find(t => t.id === 't3').amount = 999; delete S.habitTrackers.vida[0].days[Y + '-01-04']; }, String(Y)); await A.subir(); await B.sincronizar();
    await A.p.evaluate(() => CMAnual.conciliar());   // y el documento principal todavía espera sus 2 s
    await B.editar((S, Y) => { S.transactions.find(t => t.id === 't3').amount = 100; S.habitTrackers.vida[0].days[Y + '-01-04'] = 'done'; }, String(Y)); await B.subir(); await A.subir();
    const a = await convergen(browser, baseURL); expect(mt(a, 't3')).toBe('100'); expect(a.habitos.find(h => h.startsWith('h1:'))).toContain(Y + '-01-04=done');
  });
  for (const muere of ['antes', 'después']) test('V2. la PC muere ' + muere + ' de escribir el archivo; el iPhone vuelve el dato a su valor original', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); await pon(A, 't3', 999); await A.subir(); await B.sincronizar();
    const conf = nube.confirmar.bind(nube); let llego = false;
    nube.confirmar = (l, w) => { if (!llego && w.some(x => x[0] === AR)) { llego = true; if (muere === 'después') conf(l, w); return new Promise(() => {}); } return conf(l, w); };
    await A.p.evaluate(() => { CMAnual.conciliar(); }); await expect.poll(() => llego).toBe(true); await A.senal(false);
    await B.sincronizar(); await pon(B, 't3', 100); await B.subir(); await A.reabrir(true);
    const a = await convergen(browser, baseURL); expect(mt(a, 't3')).toBe('100');
  });
  test('V2. los dos archivan a la vez y uno muere; el otro vuelve el dato a su valor original', async ({ browser, baseURL }) => {
    const [ra] = await Promise.all([A.p.evaluate(Y => CMAnual.archivar(Y, { confirmo: true }), Y), B.p.evaluate(Y => { CMAnual.archivar(Y, { confirmo: true }); }, Y)]);
    await B.senal(false); await A.subir(); if (!ra.ok) { await A.sincronizar(); await A.archivar(Y); }
    await pon(A, 't3', 999); await A.subir(); await A.conciliar(); await B.reabrir(true); await B.sincronizar(); await pon(B, 't3', 100); await B.subir();
    expect(mt(await convergen(browser, baseURL), 't3')).toBe('100');
  });

  test('V3. borrar a mano 60 gastos archivados de a uno, y 25 de una vez: ninguno revive', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); const id = (n, d) => Array.from({ length: n }, (_, i) => 't' + (d + i));
    for (const x of id(60, 20)) await borrar(A, [x]);
    await A.subir(); await borrar(B, id(25, 100)); await B.subir(); await A.reabrir(true); await A.sincronizar();
    // Y 30 sesiones de entrenamiento con sus series.
    await A.editar(S => { S.routineLog.rt1 = []; }); await A.subir();
    const a = await convergen(browser, baseURL); expect(a.tx.length).toBe(172 - 85); expect(a.gym.length).toBe(30);
    for (const e of [A, B]) expect(await e.eventos('archivo-borrado-masivo-bloqueado')).toEqual([]);
  });
  test('V3. la pérdida accidental (sin borrar nada a mano) de más de 20 se sigue frenando', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); const antes = await foto(A);
    await A.p.evaluate(() => { const c = JSON.parse(JSON.stringify(S)); c.transactions = c.transactions.slice(0, 40); S = CMAnual.conArchivo(S); S.transactions = c.transactions; _bajasRetomar(); saveState(); });
    await A.subir(); await A.conciliar(); await A.reabrir(true);
    expect(await convergen(browser, baseURL)).toEqual(antes);
  });

  test('V4. un hábito borrado desde JARVIS, desde el chat o deshaciendo un alta no deja sus días archivados', async ({ browser, baseURL }) => {
    await A.editar((S, Y) => { S.habitTrackers.salud.push({ id: 'h3', name: 'Dormir', emoji: 'D', days: Object.assign({}, S.habitTrackers.vida[1].days) }); }); await A.sincronizar(); await B.sincronizar();
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    expect((await A.p.evaluate(() => JARVIS_BRAIN.execute('delete_habit', { search: 'Leer', confirm: true }))).ok).toBe(true);
    await A.editar(S => { S.habitTrackers.vida = S.habitTrackers.vida.filter(h => h.id !== 'h2'); });   // cualquier otro camino que lo saque sin avisar al archivo
    await A.subir(); await A.reabrir(true);
    const a = await convergen(browser, baseURL); expect(a.habitos.map(h => h.split(':')[0])).toEqual(['h3']);
  });

  for (const idb of ['solo se pierde la copia', 'y además el otro equipo concilió dos veces']) test('V5. el iPhone pierde IndexedDB con cambios sin subir: ' + idb, async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); await B.senal(false);
    await pon(B, 't3', 333); await borrar(B, ['t4']); await B.editar((S, Y) => { S.sleepLog[Y + '-01-05'].hours = 1; delete S.habitTrackers.vida[0].days[Y + '-01-04']; }, String(Y)); await B.subir(); await B.sinIdb();
    if (idb[0] === 'y') for (const v of [555, 556]) { await pon(A, 't5', v); await A.editar((S, [Y, v]) => { S.sleepLog[Y + '-01-05'].feeling = v; }, [String(Y), v]); await A.subir(); expect((await A.conciliar()).escritos.length).toBe(1); }
    await B.reabrir(true); const a = await convergen(browser, baseURL);
    expect(mt(a, 't3')).toBe('333'); expect(a.tx.some(t => t.startsWith('t4|'))).toBe(false); expect(a.habitos.find(h => h.startsWith('h1:'))).not.toContain(Y + '-01-04');
    expect(a.sueno.find(x => x.startsWith(Y + '-01-05'))).toBe(Y + '-01-05|1|' + (idb[0] === 'y' ? 556 : 3)); expect(mt(a, 't5')).toBe(idb[0] === 'y' ? '556' : '100');
  });

  for (const pierde of [false, true]) test('se vuelve a una versión de antes de archivar mientras el iPhone edita sin señal' + (pierde ? ' y pierde su copia del archivo' : ''), async ({ browser, baseURL }) => {
    const raw = await A.p.evaluate(() => JSON.stringify(S)); expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); await B.senal(false);
    await pon(B, 't3', 333); await borrar(B, ['t4']); await B.subir(); if (pierde) await B.sinIdb();
    await A.p.evaluate(raw => { _forceSaveOnce = true; _applyRemoteState(raw, Date.now()); saveState(); }, raw); await A.subir();
    await B.reabrir(true); const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B); expect(b).toEqual(a); expect(c).toEqual(a);
    expect(a.tx.length).toBe(171); expect(mt(a, 't3')).toBe('333'); expect(a.sueno.length).toBe(80); expect(await A.leer(S => (S._archivo || {}).anios || [])).toEqual([]);
  });

  for (const caso of ['borrado', 'dañado']) for (const op of [{ inicial: true }, undefined, { mejor: true }]) test('V6. archivo ' + caso + ' en la nube y repuesto con ' + JSON.stringify(op || 'respaldo') + ': los tres equipos iguales', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
    for (const v of [201, 202, 203]) { await pon(A, 't3', v); await A.subir(); expect((await A.conciliar()).ok).toBe(true); } await B.sincronizar();
    const d = nube.docs.get(AR); if (caso === 'borrado') nube.docs.delete(AR); else { d.data.stateZ = d.data.stateZ.slice(0, 400) + 'AAAA' + d.data.stateZ.slice(404); d.v = ++nube.v; }
    const C = new Equipo('C', nube); await C.abrirPor1ra(browser, baseURL);
    let aviso = ''; for (let i = 0; i < 40 && !/dañados/.test(aviso); i++) { aviso = await C.p.evaluate(() => document.getElementById('toast').textContent); await esp(100); }
    expect(await C.leer(cuenta, String(HOY)), 'lo de este año se ve igual').toBe(12);
    const z = await (op && op.mejor ? A : B).p.evaluate(([Y, op]) => CMAnual.restaurarArchivo(Y, op || undefined), [Y, op || null]); expect(z.ok).toBe(true);
    for (const e of [C, A, B]) await e.sincronizar(); const a = await convergen(browser, baseURL); expect(await foto(C)).toEqual(a); await cerrar(C);
    expect(mt(a, 't3')).toBe(op && op.mejor ? '203' : op ? '100' : '202'); expect(a.tx.length).toBe(172);
    expect(aviso).toContain('están dañados o faltan en la nube');
  });
  test('V6. el botón del aviso repone la mejor copia; sin conexión el aviso es otro y sin botón', async ({ browser, baseURL }) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); await pon(A, 't3', 201); await A.subir(); await A.conciliar(); await B.sincronizar();
    await B.sinIdb(); await B.reabrir(false); await expect.poll(() => B.p.evaluate(() => document.getElementById('toast').textContent), { timeout: 8000 }).toContain('Faltan cargar los datos de ' + Y + ' (sin conexión)');
    expect(await B.p.evaluate(() => document.querySelectorAll('#toast button').length)).toBe(0);
    nube.docs.delete(AR); await B.reabrir(true); await expect.poll(() => B.p.evaluate(() => document.querySelectorAll('#toast button').length), { timeout: 8000 }).toBe(1);
    // B solo encuentra el respaldo, que es anterior: el botón repone recién en el segundo toque. A conserva la última y la recupera.
    for (const re of ['^Reponer ' + Y, '^Reponer igual']) { await expect.poll(() => B.p.evaluate(re => { const b = [...document.querySelectorAll('#toast button')].find(b => new RegExp(re).test(b.textContent)); if (b) b.click(); return !!b; }, re), { timeout: 8000 }).toBe(true); }
    await expect.poll(() => B.p.evaluate(() => document.getElementById('toast').textContent), { timeout: 8000 }).toContain('Repuse los datos de ' + Y); await esp(900);
    const f = await convergen(browser, baseURL); expect(f.tx.length).toBe(172); expect(mt(f, 't3')).toBe('201');
  });

  // ── Reponer desde un equipo que no tiene la última copia ──
  const danar = () => { const d = nube.docs.get(AR); d.data.stateZ = d.data.stateZ.slice(0, 400) + 'AAAA' + d.data.stateZ.slice(404); d.v = ++nube.v; };
  const cartel = e => e.p.evaluate(() => document.getElementById('toast').textContent);
  const boton = async (e, re) => { await expect.poll(() => e.p.evaluate(re => [...document.querySelectorAll('#toast button')].filter(b => !b.disabled && new RegExp(re).test(b.textContent)).length, re), { timeout: 8000 }).toBe(1); await e.p.evaluate(re => [...document.querySelectorAll('#toast button')].find(b => new RegExp(re).test(b.textContent)).click(), re); };
  const espera = () => A.p.evaluate(async Y => { const st = JSON.parse(await _docStateRaw((await __nube('leer', 'appdata/lifedash_v2')).data)); return ((st._archivo || {}).espera || {})[Y] || 0; }, Y);
  // A corrige t3 y t5 y borra t6, todo conciliado; el archivo se daña y abre D, que no tiene copia. El respaldo es la versión anterior (t5 = 100, con t6).
  const sinUltima = async (browser, baseURL, antes) => {
    expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar(); await pon(A, 't3', 203); await A.subir(); expect((await A.conciliar()).ok).toBe(true);
    await pon(A, 't5', 505); await borrar(A, ['t6']); await A.subir(); expect((await A.conciliar()).ok).toBe(true); await B.sincronizar();
    if (antes) await antes(); danar(); const D = new Equipo('D', nube); await D.abrirPor1ra(browser, baseURL); return D; };
  const primerToque = async D => { const v = nube.leer(AR).v, h = nube.leer(H).v; await boton(D, '^Reponer ' + Y); await expect.poll(() => cartel(D), { timeout: 8000 }).toContain('no tiene la última copia'); expect([nube.leer(AR).v, nube.leer(H).v], 'el primer toque no escribe nada').toEqual([v, h]); };
  const segundoToque = async D => { await boton(D, '^Reponer igual con la copia del \\d+/\\d+'); await expect.poll(() => cartel(D), { timeout: 8000 }).toMatch(/Repuse los datos de \d+ con la copia del \d+\/\d+: puede faltar lo último/); expect(await cartel(D)).not.toContain('Listo'); };
  const todos = async (...l) => { for (let i = 0; i < 2; i++) { for (const e of l) { await e.sincronizar(); await e.conciliar(); } await esp(700); } for (const e of l) await e.sincronizar(); const f = []; for (const e of l) f.push(await foto(e)); f.forEach((x, i) => expect(x, 'equipo ' + l[i].nombre + ' igual al primero').toEqual(f[0])); return f[0]; };
  const v356 = f => [mt(f, 't3'), mt(f, 't5'), mt(f, 't6')];

  test('REP. un equipo sin la última copia repone con los otros abiertos: el primer toque no escribe, y lo último no se pierde', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL); await primerToque(D); await segundoToque(D);
    const f = await todos(A, B, D); expect(v356(f)).toEqual(['203', '505', undefined]); expect(f.tx.length).toBe(171); expect(await espera()).toBe(0); expect(D.errores).toEqual([]); await cerrar(D);
  });
  test('REP. el que tiene la última estaba apagado: vuelve más tarde con cambios sin subir, y se conserva también lo editado después de reponer', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL, async () => { await B.senal(false); await A.senal(false); }); await pon(D, 'n1', 77); await D.subir(); await primerToque(D); await segundoToque(D); await D.subir();
    expect(v356(await foto(D))).toEqual(['203', '100', '100']);
    await pon(D, 't7', 707); await borrar(D, ['t9']); await D.subir(); await D.conciliar(); await pon(D, 't10', 1); await D.subir(); await pon(D, 't10', 100); await D.subir(); await D.conciliar();
    await pon(A, 't8', 88); await pon(A, 't5', 100); await borrar(A, ['t11']); await A.subir(); await A.reabrir(true); await B.senal(true);   // A volvió t5 a su valor de antes: vale lo último que hizo
    const f = await todos(A, B, D); expect(v356(f)).toEqual(['203', '100', undefined]); expect(['t7', 't8', 't9', 't10', 't11', 'n1'].map(i => mt(f, i))).toEqual(['707', '88', undefined, '100', undefined, '77']);
    expect(f.tx.length).toBe(169); expect(await espera()).toBe(0); expect(await A.enPrincipal()).toBe(0); await cerrar(D);
  });
  test('REP. nadie conserva la última: se repone la anterior con el aviso claro, y los equipos quedan iguales y se pueden seguir editando', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL, async () => { for (const e of [A, B]) { await e.senal(false); await e.sinIdb(); } }); await primerToque(D); await segundoToque(D);
    for (const e of [A, B]) await e.reabrir(true); await pon(B, 't7', 707); await B.subir(); await pon(D, 't8', 88); await D.subir();
    const f = await todos(A, B, D); expect(v356(f)).toEqual(['203', '100', '100']); expect([mt(f, 't7'), mt(f, 't8')]).toEqual(['707', '88']); expect(f.tx.length).toBe(172); await cerrar(D);
  });
  test('REP. solo el primer toque: al abrir el equipo que tiene la última, el archivo se repone solo y completo', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL, async () => { await B.senal(false); await A.senal(false); }); await primerToque(D);
    await A.reabrir(true); await expect.poll(() => cartel(A), { timeout: 8000 }).toContain('epuse'); await B.senal(true);
    const f = await todos(A, B, D); expect(v356(f)).toEqual(['203', '505', undefined]); await cerrar(D);
  });
  test('REP. el que tiene la última no llega a recuperarla (cortes), se cierra, y otro vuelve a reponer la anterior: igual la recupera', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL, async () => { await B.senal(false); await A.senal(false); }); await primerToque(D); await segundoToque(D); await D.subir();
    const op = A.nube, real = op.confirmar; op.confirmar = function (l, w) { if (w.some(x => x[0] === AR)) throw new Error('unavailable'); return real.call(this, l, w); };
    await A.reabrir(true); await A.sincronizar(); await esp(900); expect(v356(await foto(A)), 'sigue viendo lo último').toEqual(['203', '505', undefined]); await A.senal(false);
    op.confirmar = real; danar(); const E = new Equipo('E', nube); await E.abrirPor1ra(browser, baseURL); await boton(E, '^Reponer ' + Y); await esp(600); if (/no tiene la última/.test(await cartel(E))) await boton(E, '^Reponer igual'); await expect.poll(() => cartel(E), { timeout: 8000 }).toMatch(/Repuse los datos de .* puede faltar lo último/); await E.subir();
    await A.reabrir(true); const f = await todos(A, D, E); expect(v356(f)).toEqual(['203', '505', undefined]); await cerrar(D, E);
  });
  test('REP. la última se recupera antes de que el que repuso termine de comprobar: el cartel no dice que falló', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL); await primerToque(D); await D.marca('__lento', 1200); await boton(D, '^Reponer igual'); await expect.poll(() => cartel(D), { timeout: 20000 }).toMatch(/epuse los datos de/); expect(await cartel(D)).not.toContain('No pude'); await D.marca('__lento', false);
    const f = await todos(A, B, D); expect(v356(f)).toEqual(['203', '505', undefined]); await cerrar(D);
  });
  test('REP. mientras se espera la última copia de un año, conciliar otro año no mezcla ni pierde lo editado', async ({ browser, baseURL }) => {
    const V = Y - 1; await A.editar((S, V) => { for (let i = 0; i < 30; i++) S.transactions.push({ id: 'v' + i, date: V + '-03-0' + (1 + i % 9), name: 'v', type: 'expense', amount: 10, currency: 'ARS', accountId: 'acc-main', category: 'food' }); }, String(V)); await A.subir(); expect((await A.archivar(V)).ok).toBe(true);
    const D = await sinUltima(browser, baseURL, async () => { await B.senal(false); await A.senal(false); }); await primerToque(D); await segundoToque(D); await D.subir();
    await pon(D, 't5', 101); await D.subir(); await pon(D, 't5', 100); await pon(D, 'v3', 33); await D.subir(); const c = await D.conciliar(); expect(c.escritos.map(x => x.anio)).toEqual([V]);
    await A.reabrir(true); await B.senal(true); const f = await todos(A, B, D); expect(v356(f)).toEqual(['203', '100', undefined]); expect(mt(f, 'v3')).toBe('33'); expect(f.tx.length).toBe(201); expect(await A.enPrincipal()).toBe(0); await cerrar(D);
  });

  for (const juntos of [false, true]) test('REP. dos equipos sin la última reponen ' + (juntos ? 'a la vez' : 'uno después del otro') + ': se sigue esperando, ninguno dice «Listo», y vuelve completa', async ({ browser, baseURL }) => {
    const D = await sinUltima(browser, baseURL, async () => { await B.senal(false); await A.senal(false); }), E = new Equipo('E', nube); await E.abrirPor1ra(browser, baseURL); await primerToque(D); await primerToque(E);
    const pedia = nube.leer(AR).data.ver; await E.marca('__sordo', true);   // E no se entera de lo que repuso D
    const seg = e => boton(e, '^Reponer igual'); if (juntos) await Promise.all([seg(D), seg(E)]); else { await seg(D); await expect.poll(() => cartel(D), { timeout: 8000 }).toContain('Repuse los datos'); await seg(E); }
    for (const e of [D, E]) { await expect.poll(() => cartel(e), { timeout: 8000 }).toMatch(/Repuse los datos de .* puede faltar lo último/); expect(await cartel(e)).not.toContain('Listo'); }
    expect(await espera(), 'se espera la misma versión').toBe(pedia);
    const v = nube.leer(AR).v; const r = await D.p.evaluate(Y => CMAnual.restaurarArchivo(Y, { mejor: true, igual: true }), Y); expect([r.ok, r.vieja, nube.leer(AR).v]).toEqual([true, true, v]);   // con la anterior ya repuesta no se vuelve a escribir
    await E.marca('__sordo', false); await pon(E, 't7', 707); await E.subir(); await A.reabrir(true); await B.senal(true);
    const f = await todos(A, B, D, E); expect(v356(f)).toEqual(['203', '505', undefined]); expect(mt(f, 't7')).toBe('707'); expect(f.tx.length).toBe(171); expect(await espera()).toBe(0); await cerrar(D, E);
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
  const espiar = e => e.p.evaluate(() => { window.__usos = []; ['combinar3', 'puedeCombinar', 'puedeAplicar', 'traer', 'arrancar', 'frenado', 'alinear', 'cargarAnio', 'restaurarArchivo'].forEach(k => { const f = CMAnual[k]; CMAnual[k] = function () { __usos.push(k); return f.apply(this, arguments); }; }); });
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
// Tres equipos editan, borran (de a uno y de a muchos), agregan, vuelven a valores anteriores, archivan, concilian, recargan, pierden señal o
// la copia local del archivo, sufren microcortes en cualquier lectura o escritura, y a veces el archivo de la nube se daña y se repone (DANO=1:
// mucho más seguido), también desde un equipo que solo encuentra una copia anterior: el que conserva la última la recupera. Cada
// dato lo toca un solo equipo por vez (así el resultado correcto es uno solo, sin «gana el último»; t100 a t109 pasan de mano en mano), pero comparten registros (campos distintos del mismo gasto o
// noche), días de tareas y hábitos. Después de cada paso cada equipo ve lo suyo tal como lo dejó; al final los tres, y un cuarto que abre
// de cero, ven exactamente el modelo, sin repetidos y sin nada del año archivado en el documento principal.
const SEMILLAS = process.env.SEM ? process.env.SEM.split(',').map(Number) : Array.from({ length: +process.env.N || 6 }, (_, i) => (+process.env.DESDE || 0) + 1009 + i * 7919);
for (const semilla of SEMILLAS) test('al azar ' + semilla, async ({ browser, baseURL }) => {
  test.setTimeout(300000);
  let r = semilla; const rnd = n => (r = (r * 48271) % 2147483647) % n, uno = l => l[rnd(l.length)];
  const NE = 3, { nube, A, B, l: eq } = await abrir(browser, baseURL, NE), traza = [], L3 = 'ABC';
  // Modelo: 'tipo|clave|campo' → valor (null = borrado). dueño: 0 = A, 1 = B, 2 = C.
  const ini = await A.leer(S => ({ tx: S.transactions, sueno: S.sleepLog, tareas: S.goals, hab: S.habitTrackers.vida, gym: S.routineLog }));
  const M = { tx: new Map(ini.tx.map(t => [t.id, t])), sueno: new Map(Object.entries(ini.sueno)), tareas: new Map(Object.entries(ini.tareas).flatMap(([f, l]) => l.map(g => [g.id, { f, done: g.done }]))),
    hab: new Map(ini.hab.map(h => [h.id, h.days])), gym: new Map(Object.entries(ini.gym).flatMap(([g, l]) => l.map(x => [x.id, { g, vol: x.vol }]))) };
  const num = id => +id.replace(/\D/g, ''), comp = id => /^t1[2-5]\d$/.test(id), pasa = id => /^t10\d$/.test(id), de = (id, q) => (/^[ABC]/.test(id) ? id[0] === L3[q] : pasa(id) ? q === mano : num(id) % NE === q);
  let mano = 0;   // quién tiene ahora t100 a t109
  let k = 0, ediciones = 0;
  const t0 = Date.now();
  // Un valor nuevo o, una de cada tres veces, uno que ese dato ya tuvo (deshacer a mano).
  const antes = new Map(), valor = (clave, ini, nuevo) => { const l = antes.get(clave) || [ini]; antes.set(clave, l); const v = rnd(3) ? nuevo : uno(l); l.push(v); return v; };
  const ed = { };
  // Cada una devuelve [fn, dato] para la página y actualiza el modelo.
  ed.monto = q => { const id = uno([...M.tx.keys()].filter(x => (comp(x) ? q === 0 : de(x, q)))); if (!id) return ed.altaTx(q); /* borró todos los suyos */ const v = valor('m' + id, M.tx.get(id).amount, rnd(9000) + 1); M.tx.get(id).amount = v; return [(S, [id, v]) => { S.transactions.find(t => t.id === id).amount = v; }, [id, v]]; };
  ed.dePaso = q => { if (q !== mano) return ed.monto(q); const id = 't10' + rnd(10), v = uno([100, 5, 999]); M.tx.get(id).amount = v; return [(S, [id, v]) => { S.transactions.find(t => t.id === id).amount = v; }, [id, v]]; };
  ed.categoria = () => { const id = 't' + (120 + rnd(40)), v = uno(['home', 'food', 'ocio']); M.tx.get(id).category = v; return [(S, [id, v]) => { S.transactions.find(t => t.id === id).category = v; }, [id, v]]; };
  ed.bajaTx = q => { const id = uno([...M.tx.keys()].filter(x => !comp(x) && !pasa(x) && de(x, q))); if (!id) return ed.altaTx(q); M.tx.delete(id); return [(S, id) => { S.transactions = S.transactions.filter(t => t.id !== id); }, id]; };
  ed.altaTx = q => { const t = { id: L3[q] + 't' + k++, date: (rnd(3) ? Y : HOY) + '-0' + (1 + rnd(9)) + '-1' + rnd(9), name: 'alta', type: 'expense', amount: rnd(500) + 1, currency: 'ARS', accountId: 'acc-main', category: 'food' }; M.tx.set(t.id, copia(t)); return [(S, t) => { S.transactions.unshift(t); }, t]; };
  ed.noche = q => { if (q === 2) return ed.monto(q); const f = uno(Object.keys(ini.sueno).slice(40)), c = q ? 'feeling' : 'hours', v = valor('n' + f + c, q ? 3 : 7, 1 + rnd(9)); M.sueno.get(f)[c] = v; return [(S, [f, c, v]) => { S.sleepLog[f][c] = v; }, [f, c, v]]; };
  ed.bajaNoche = q => { const l = [...M.sueno.keys()].filter(f => ini.sueno[f] && Object.keys(ini.sueno).indexOf(f) < 40 && Object.keys(ini.sueno).indexOf(f) % NE === q); if (!l.length) return ed.monto(q); const f = uno(l); M.sueno.delete(f); return [(S, f) => { delete S.sleepLog[f]; }, f]; };
  ed.tarea = q => { const l = [...M.tareas].filter(([id]) => de(id, q)); if (!l.length) return ed.monto(q); const [id, g] = uno(l); g.done = !g.done; return [(S, [f, id, v]) => { S.goals[f].find(g => g.id === id).done = v; }, [g.f, id, g.done]]; };
  ed.altaTarea = q => { const f = uno(Object.keys(ini.tareas).slice(0, 8)), id = L3[q] + 'g' + k++; M.tareas.set(id, { f, done: false }); return [(S, [f, id]) => { (S.goals[f] = S.goals[f] || []).push({ id, text: id, done: false }); }, [f, id]]; };
  ed.dia = q => { const vivos = [...M.hab.keys()], h = uno(vivos), i = rnd(40) * NE + q, f = new Date(Date.UTC(Y, 3, 1 + i)).toISOString().slice(0, 10), v = uno(['done', 'missed', 'partial', null]), d = M.hab.get(h); if (v) d[f] = v; else delete d[f]; return [(S, [h, f, v]) => { const d = S.habitTrackers.vida.find(x => x.id === h).days; if (v) d[f] = v; else delete d[f]; }, [h, f, v]]; };
  ed.gym = q => { const l = [...M.gym].filter(([id]) => de(id, q)), o = rnd(3); if (o && l.length) { const [id, x] = uno(l); if (o === 1) { M.gym.delete(id); return [(S, [g, id]) => { S.routineLog[g] = S.routineLog[g].filter(x => x.id !== id); }, [x.g, id]]; } x.vol = rnd(999); return [(S, [g, id, v]) => { S.routineLog[g].find(x => x.id === id).vol = v; }, [x.g, id, x.vol]]; }
    const id = L3[q] + 'l' + k++, x = { g: uno(['rt1', 'rt2']), vol: 5 }; M.gym.set(id, x); return [(S, [g, id, d]) => { S.routineLog[g].push({ id, date: d, sets: 1, vol: 5, duration: 1, exSets: {} }); }, [x.g, id, Y + '-07-0' + (1 + rnd(9))]]; };
  const esperado = () => ({ tx: [...M.tx.values()].map(t => [t.id, t.date, t.amount, t.category].join('|')).sort(), sueno: [...M.sueno].map(([f, s]) => f + '|' + s.hours + '|' + s.feeling).sort(),
    tareas: [...M.tareas].map(([id, g]) => g.f + '|' + id + '|' + g.done).sort(), hab: [...M.hab].map(([h, d]) => h + ':' + Object.keys(d).sort().map(f => f + '=' + d[f]).join()).sort(), gym: [...M.gym].map(([id, x]) => x.g + '|' + id + '|' + x.vol).sort() });
  const ve = e => e.leer(S => ({ tx: S.transactions.map(t => [t.id, t.date, t.amount, t.category].join('|')).sort(), sueno: Object.keys(S.sleepLog).map(f => f + '|' + S.sleepLog[f].hours + '|' + S.sleepLog[f].feeling).sort(),
    tareas: Object.keys(S.goals).flatMap(f => (S.goals[f] || []).map(g => f + '|' + g.id + '|' + g.done)).sort(), hab: S.habitTrackers.vida.map(h => h.id + ':' + Object.keys(h.days).sort().map(f => f + '=' + h.days[f]).join()).sort(), gym: Object.keys(S.routineLog).flatMap(g => S.routineLog[g].map(x => g + '|' + x.id + '|' + x.vol)).sort() }));
  // Lo que es de cada equipo tiene que verse en él siempre, pase lo que pase con la señal.
  const propio = (f, q) => ({ tx: f.tx.map(x => x.split('|')).filter(x => comp(x[0]) || de(x[0], q)).map(x => (comp(x[0]) ? (q === 2 ? [x[0]] : [x[0], q ? x[3] : x[2]]) : x).join('|')), gym: f.gym.filter(x => de(x.split('|')[1], q)), tareas: f.tareas.filter(x => de(x.split('|')[1], q)),
    dias: f.hab.flatMap(x => x.slice(3).split(',').filter(Boolean).map(d => x.slice(0, 3) + d)).filter(d => { const i = Math.round((Date.parse(d.slice(3, 13)) - Date.UTC(Y, 3, 1)) / 864e5); return i >= 0 && i < 120 && i % NE === q; }).sort() });
  const nombres = Object.keys(ed);
  let archivado = false, danado = false, guarda = -1, viejas = 0;   // guarda: el equipo que conserva la última copia mientras se la espera
  const desde = 2 + rnd(8);   // desde ese paso se intenta archivar hasta lograrlo: el resto de la secuencia corre con el año archivado
  const paso = async i => {
    const q = rnd(NE), e = eq[q], azar = rnd(27), x = !archivado && i >= desde && rnd(2) ? 17 : archivado && process.env.DANO && !rnd(6) ? 26 : azar; let t;
    const entero = await e.completo();   // sin el archivo (perdió su copia y no hay señal) no ve el año: no puede editarlo
    const atras = await e.esperando(); if ((x === 20 && atras) || (x === 22 && guarda === q)) { t = 'nada: se espera la última copia'; }   // el que conserva la última no la pierde
    else if ((x < 9 || x === 20 || x === 21) && !entero) { t = 'no edita: le falta el archivo'; }
    else if (x < 9 || x === 21) { let n = uno(nombres); if (n === 'categoria' && q !== 1) n = 'monto'; if (atras) n = uno(['altaTx', 'altaTarea']);   /* con la copia anterior no ve todo lo suyo */ const [fn, a] = ed[n](q); ediciones++; await e.editar(fn, a); t = n + ' ' + JSON.stringify(a).slice(0, 60); if (rnd(3)) { await e.subir(); t += ' subir'; } }
    else if (x === 9) { t = 'subir'; await e.subir(); }
    else if (x <= 11) { const s = !!rnd(3); t = 'señal ' + s; await e.senal(s); await e.p.waitForTimeout(uno([0, 60, 200])); }
    else if (x === 12) { const s = !rnd(2); t = 'sordo ' + s; await e.marca('__sordo', s); }
    else if (x === 13) { const s = !rnd(2); t = 'archivo caído ' + s; await e.marca('__archivoCaido', s); }
    else if (x === 14) { t = 'se pierde la próxima confirmación'; await e.marca('__perdido', true); }
    else if (x <= 16) { const s = !!rnd(3); t = 'reabre ' + (s ? 'con' : 'sin') + ' señal'; await e.reabrir(s); await e.p.waitForTimeout(uno([0, 80, 300])); }
    else if (x === 19) { const n = uno([0, 3, 5, 9]); t = 'microcortes 1/' + n; await e.marca('__ms', 1 + rnd(99999)); await e.marca('__micro', n); }
    else if (x === 20) { const l = [...M.tx.keys()].filter(z => !comp(z) && !pasa(z) && de(z, q)).slice(0, 8 + rnd(20)); t = 'borra ' + l.length + ' de a uno'; for (const id of l) { M.tx.delete(id); await e.editar((S, id) => { S.transactions = S.transactions.filter(t => t.id !== id); }, id); } if (rnd(2)) await e.subir(); }
    else if (x === 22) { t = 'pierde IndexedDB'; await e.sinIdb(); if (rnd(3)) { const s = !!rnd(4); t += ' y reabre ' + (s ? 'con' : 'sin') + ' señal'; await e.reabrir(s); await e.p.waitForTimeout(uno([0, 80, 300])); } }
    else if (x === 23) { const ms = uno([0, 400, 900]); t = 'archivo lento ' + ms; await e.marca('__lento', ms); }
    else if (x === 24 || x === 25) {   // t100 a t109 cambian de dueño, si el nuevo ya los ve al día
      const n = (mano + 1 + rnd(NE - 1)) % NE; t = 't10x a ' + L3[n]; for (const z of [mano, n]) await eq[z].sincronizar();
      const v = await eq[n].leer(S => S.transactions.filter(t => /^t10\d$/.test(t.id)).map(t => t.id + '|' + t.amount).sort());
      if (JSON.stringify(v) === JSON.stringify([...M.tx.values()].filter(t => pasa(t.id)).map(t => t.id + '|' + t.amount).sort())) mano = n; else t += ' (todavía no)'; }
    else if (x === 26 && archivado && guarda >= 0) { await e.sincronizar(); t = 'archivo dañado (no: se espera la última copia)'; }
    else if (x === 26 && archivado) {   // el archivo de la nube se daña o se borra, y un equipo que está al día repone la mejor copia
      await e.sincronizar(); const AR = 'appdata/archive_' + Y, d = nube.docs.get(AR), al = await e.p.evaluate(async Y => { const st = JSON.parse(await _docStateRaw((await __nube('leer', 'appdata/lifedash_v2')).data)); return CMAnual.completo() && !!st._archivo && !!S._archivo && st._archivo.ver[Y] === S._archivo.ver[Y]; }, Y);
      t = 'archivo dañado'; if (!al || !d) t += ' (no: ' + L3[q] + ' no está al día)'; else { if (rnd(2)) nube.docs.delete(AR); else { d.data.stateZ = d.data.stateZ.slice(0, 300) + 'AAAA' + d.data.stateZ.slice(304); d.v = ++nube.v; } danado = true; await e.senal(true); await e.marca('__archivoCaido', false); }
      if (danado && rnd(2)) {   // repone otro, que perdió su copia y quizás solo encuentra el respaldo
        const n = (q + 1 + rnd(NE - 1)) % NE, o = eq[n]; guarda = q; for (const m of ['__archivoCaido', '__micro', '__perdido']) await o.marca(m, false); await o.senal(true); await o.subir(); await o.sinIdb(); await o.reabrir(true);
        let z = await o.p.evaluate(Y => CMAnual.restaurarArchivo(Y, { mejor: true }), Y); t += ' y repuesto por ' + L3[n] + ' ' + JSON.stringify(z);
        if (z.motivo === 'copia-vieja') { viejas++; z = await o.p.evaluate(Y => CMAnual.restaurarArchivo(Y, { mejor: true, igual: true }), Y); t += ' ' + JSON.stringify(z); } expect(z.ok || t + ' v' + nube.leer(AR).data.ver, 'repuesto por otro').toBe(true); danado = false; }
      for (let i = 0; danado && i < 31; i++) { if (i === 30) await e.marca('__micro', false);   /* con 1 corte cada 3 operaciones puede no salir nunca: al volver la red sale a la primera */ const z = await e.p.evaluate(Y => CMAnual.restaurarArchivo(Y, { mejor: true }), Y); if (z.ok || z.motivo === 'verificacion-fallida') { danado = false; t += ' y repuesto ' + JSON.stringify(z); } } expect(danado, 'repuesto').toBe(false); }
    else if (x === 17) { t = 'archivar'; if (await e.p.evaluate(() => !!CMAnual.confirmado())) { const z = await e.archivar(Y); archivado = archivado || z.ok; t += ' ' + JSON.stringify(z); } }
    else { t = 'conciliar ' + JSON.stringify(await e.conciliar()).slice(0, 120); }
    traza.push(L3[q] + ' ' + t); if (process.env.TRAZA) console.log(((Date.now() - t0) / 1000).toFixed(1), L3[q], t);
    if (guarda >= 0 && !(await A.p.evaluate(async Y => { const st = JSON.parse(await _docStateRaw((await __nube('leer', 'appdata/lifedash_v2')).data)); return !!((st._archivo || {}).espera || {})[Y]; }, Y))) guarda = -1;
    const m = esperado(); for (let z = 0; z < NE; z++) if (await eq[z].completo() && !(await eq[z].esperando())) { const v = await ve(eq[z]); if (await eq[z].completo()) expect(propio(v, z), 'equipo ' + L3[z] + ' ve lo suyo').toEqual(propio(m, z)); }
  };
  try {
    for (let i = 0, n = +process.env.PASOS || 30; i < n; i++) await paso(i);
    for (const e of eq) for (const m of ['__sordo', '__archivoCaido', '__perdido', '__micro', '__lento']) await e.marca(m, false);
    if (rnd(2)) for (const e of eq) await e.senal(true); else for (const e of eq.slice().reverse()) await e.reabrir(true);
    for (const e of eq) await e.sincronizar();
    if (guarda >= 0) await expect.poll(async () => { for (const e of eq) { await e.p.evaluate(() => CMAnual.revisar()); await e.sincronizar(); } return (await Promise.all(eq.map(e => e.esperando()))).some(Boolean); }, { message: 'se recupera la última copia', timeout: 20000 }).toBe(false);
    if (process.env.TRAZA || process.env.DANO) console.log('\nsemilla', semilla, 'repuestas con copia anterior:', viejas);
    await A.sincronizar(); traza.push('fin: archivar ' + JSON.stringify(await A.archivar(Y)));
    const antes = await A.enPrincipal(); expect(antes, 'el año no vuelve entero').toBeLessThanOrEqual(ediciones);
    for (let i = 0; i < 2; i++) for (const e of eq) { await e.sincronizar(); await e.conciliar(); }
    for (const e of eq) await e.sincronizar();
    const D = new Equipo('D', nube); await D.abrirPor1ra(browser, baseURL); await D.sincronizar();
    const m = esperado(), vs = []; for (const e of [...eq, D]) vs.push(await ve(e)); const n = await A.enPrincipal(); await cerrar(D);
    vs.forEach((v, i) => expect(v, 'ABCD'[i] + ' ve el modelo').toEqual(m));
    expect(n, 'nada del año archivado en el documento principal').toBe(0);
    expect(eq.flatMap(e => e.errores)).toEqual([]);
  } catch (e) { e.message = 'semilla ' + semilla + '\n' + traza.join('\n') + '\n' + e.message; throw e; }
  finally { await cerrar(...eq); }
});

// Compra del año archivado pasada a otro mes en un equipo y tocada en el otro: los gastos del año viejo también se corrigen. gastos-de-la-compra-combinada
test('compra de un año archivado cambiada de fecha en uno y editada en el otro: un solo gasto por mes', async ({ browser, baseURL }) => {
  const { nube, A, B } = await abrir(browser, baseURL);
  await A.editar((S, y) => {
    S.cards = [{ id: 'v', name: 'Visa', limit: 1e6, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'acc-main', resetAt: Date.now(), resetDay: new Date().toISOString().slice(0, 10) }];
    S.cardCharges = [['c1', 1], ['c2', 2], ['c3', 1]].map(([id, n]) => ({ id, cardId: 'v', date: y + '-11-20', amount: 600, name: id, category: 'food', mode: 'deferred', installments: 3, consumeMonths: n })); materializeCardExpenses();
  }, Y);
  await A.sincronizar(); await B.sincronizar();
  expect((await A.archivar(Y)).ok).toBe(true); await B.sincronizar();
  const editar = (S, l) => l.forEach(([id, x]) => { _mkEstado.txn = null; _txnEditChargeId = id; _saveEditedCardCharge(Object.assign(JSON.parse(JSON.stringify(S.cardCharges.find(q => q.id === id))), x)); });
  await A.senal(false); await B.senal(false);
  await A.editar(editar, [['c1', { date: HOY + '-01-01' }], ['c2', { date: Y + '-09-05' }]]);
  await B.editar(editar, [['c1', { name: 'Uno' }], ['c2', { amount: 900 }]]);
  await A.senal(true); await A.sincronizar(); await B.senal(true); await B.sincronizar(); await A.sincronizar();
  const { a, b, c } = await igualesTodos(browser, baseURL, nube, A, B), errores = [...A.errores, ...B.errores];
  await cerrar(A, B);
  expect(b).toEqual(a); expect(c).toEqual(a); expect(errores).toEqual([]);
  expect(a.tx.filter(t => t.startsWith('cc:')).map(t => t.split('|').slice(0, 3).join(' '))).toEqual(
    ['cc:c1:' + HOY + '-01 ' + HOY + '-01-01 600', 'cc:c2:' + Y + '-09 ' + Y + '-09-05 450', 'cc:c2:' + Y + '-10 ' + Y + '-10-01 450', 'cc:c3:' + Y + '-11 ' + Y + '-11-20 600']);
});
