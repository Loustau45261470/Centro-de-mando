'use strict';
// Simulador de nube realista para las pruebas de sync: servidor, caché del SDK, listener y señal que sobreviven a las recargas. Datos inventados.
const fx = require('./fixtures');
// Servidor (__srv), cache del SDK (__cac) y señal (__red: ''=si, 'no') viven en sessionStorage: sobreviven recargas.
// __perdido: la transacción escribe pero da error (llega a la nube y la confirmación no).
// __miente: get() entrega la cache con fromCache=false. __sordo: el listener no recibe del servidor ni refresca la cache.
function init() {
  const SS = sessionStorage, fb = window.firebase, orig = fb.firestore, H = 'lifedash_v2', cbs = [];
  const J = k => JSON.parse(SS.getItem(k) || 'null'), red = () => SS.getItem('__red') !== 'no';
  try { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => red() || !!SS.getItem('__falsoOnline') }); } catch (e) {}
  const snap = (d, fc) => ({ exists: !!d, data: () => JSON.parse(JSON.stringify(d)), metadata: { fromCache: fc } });
  const off = () => Object.assign(new Error('offline'), { code: 'unavailable' });
  const emitir = () => { if (!red() || SS.getItem('__sordo')) return; const d = J('__srv'); if (SS.getItem('__cac') === SS.getItem('__srv')) return; SS.setItem('__cac', JSON.stringify(d)); cbs.forEach(c => c(snap(d, false))); };
  window.__senal = si => { SS.setItem('__red', si ? '' : 'no'); window.dispatchEvent(new Event(si ? 'online' : 'offline')); setTimeout(emitir, 30); };
  window.__pc = d => { SS.setItem('__srv', JSON.stringify(d)); setTimeout(emitir, 20); };
  const ap = (prev, data, m) => { const o = m && prev ? Object.assign({}, prev, data) : Object.assign({}, data); Object.keys(o).forEach(k => { if (o[k] && o[k].__fv) delete o[k]; }); return o; };
  const env = function () {
    const db = orig.apply(this, arguments), oc = db.collection, rt = db.runTransaction;
    db.collection = n => { const c = oc(n), od = c.doc; return Object.assign({}, c, { doc: id => {
      const r = od(id); if (id !== H) return r; r.__H = 1;
      r.get = async o => { const c = J('__cac'); if (o && o.source === 'cache') { if (!c) throw off(); return snap(c, true); }
        if (SS.getItem('__miente') && c) return snap(c, false);
        if (!red()) { if (!c) throw off(); return snap(c, true); }
        const d = J('__srv'); if (!SS.getItem('__sordo')) SS.setItem('__cac', JSON.stringify(d)); return snap(d, false); };
      r.set = async (d, o) => { SS.setItem('__srv', JSON.stringify(ap(J('__srv'), d, o && o.merge))); };
      r.update = async d => { if (red()) SS.setItem('__srv', JSON.stringify(ap(J('__srv'), d, true))); };
      r.onSnapshot = cb => { cbs.push(cb); const c = J('__cac'); if (c) setTimeout(() => cb(snap(c, true)), 5); setTimeout(emitir, 60); return () => {}; };
      return r; } }); };
    db.runTransaction = async function tx(fn, n) { if (!red() || SS.getItem('__txno')) throw off(); let w = null, h = 0, leida = null;
      const res = await fn({ get: async r => { if (r.__H) { h = 1; leida = SS.getItem('__srv'); return snap(J('__srv'), false); } return r.get(); }, set: (r, d, o) => { w = [r, d, o]; } });
      if (h && w && w[0].__H && SS.getItem('__srv') !== leida && !(n > 4)) return tx(fn, (n || 0) + 1);   // como Firestore: si cambió entre leer y escribir, se repite
      if (w) { if (w[0].__H) { if (!red()) throw off(); SS.setItem('__srv', JSON.stringify(ap(J('__srv'), w[1], w[2] && w[2].merge))); if (SS.getItem('__perdido')) throw off(); setTimeout(emitir, 40); } else await w[0].set(w[1], w[2]); } return res; };
    return db;
  };
  Object.assign(env, orig); fb.firestore = env;
}
const idle = p => p.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 25000, polling: 50 });
const abrir = async (p, ms = 250) => { if (process.env.CIERRE) await p.addInitScript(() => { try { sessionStorage.removeItem('_cmVentana'); } catch (e) {} }); await p.reload(); await p.waitForFunction(() => typeof _estadoCargado !== 'undefined' && _estadoCargado === true && _appBooted === true, null, { timeout: 20000, polling: 20 }); await p.waitForTimeout(ms); };
const quieto = async p => { await p.waitForTimeout(2800); await idle(p); await p.waitForTimeout(200); await idle(p); };
const P = (id, m) => ({ id, key: 'm' + id, cardId: 'vis', date: '2026-12-05', amount: m, accountId: 'acc-main', kind: 'manual' });
const ed = (p, c, a) => p.evaluate(([c, a]) => { new Function('st', 'a', 'P', c)(S, a, (id, m) => ({ id, key: 'm' + id, cardId: 'vis', date: '2026-12-05', amount: m, accountId: 'acc-main', kind: 'manual' })); saveState(); }, [c, a]);
const pc = (p, c, a) => p.evaluate(async ([c, a]) => { const d = JSON.parse(sessionStorage.getItem('__srv')), st = JSON.parse(await _docStateRaw(d)); new Function('st', 'a', 'P', c)(st, a, (id, m) => ({ id, key: 'm' + id, cardId: 'vis', date: '2026-12-05', amount: m, accountId: 'acc-main', kind: 'manual' })); const sa = Date.now(); __pc({ state: JSON.stringify(st), _savedAt: sa, _wid: 'pc' + sa + Math.random(), _dev: 'PC', _prev: window._linaje ? _linaje(d).slice(-(typeof _LINAJE_MAX === 'undefined' ? 40 : _LINAJE_MAX)) : [] }); }, [c, a]);   // _prev: como guarda la app en el otro equipo
const pag = o => (o && o.cardPayments || []).map(x => x.id + ':' + x.amount).sort().join();
const nube = async p => pag(await p.evaluate(async () => JSON.parse(await _docStateRaw(JSON.parse(sessionStorage.getItem('__srv'))))));
const ve = async p => pag(await p.evaluate(() => JSON.parse(JSON.stringify(S))));
const ss = (p, k, v) => p.evaluate(([k, v]) => v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v), [k, v]);
const senal = (p, si) => p.evaluate(si => __senal(si), si);
const evs = p => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').slice(0, 14).reverse().map(e => e.tipo + ':' + (e.res || e.rama || e.src || '')).join(' '));
// historia REAL: el equipo arranca con señal y guarda p1,p2 por la app (versión V1, ya vista por el equipo)
async function base(p) {
  await idle(p);
  await p.evaluate(() => { S.cards = [{ id: 'vis', name: 'Visa', limit: 1e6, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'acc-main' }]; S.cardPayments = []; S.cardCharges = []; S.cardDues = [];
    const s = JSON.stringify(S); localStorage.setItem('lifedash_v2', s); localStorage.removeItem('_pendingCloudSave'); localStorage.removeItem('_lastSyncedStateStr');
    sessionStorage.setItem('__srv', JSON.stringify({ state: s, _savedAt: Date.now() - 5000, _wid: 'v0', _dev: 'PC' })); });
  await p.addInitScript(init); await abrir(p); await ed(p, "st.cardPayments.push(P('p1',100),P('p2',200))"); await quieto(p);
}
// deja la caché en la version actual y despues el equipo guarda p3 (la nube y la copia local lo tienen; la caché no)
async function cacheVieja(p) { await base(p); await ss(p, '__sordo', '1'); await ed(p, "st.cardPayments.push(P('p3',300))"); await quieto(p); }
module.exports = { ...fx, init, idle, abrir, quieto, ed, pc, nube, ve, ss, senal, evs, base, cacheVieja, pag };
