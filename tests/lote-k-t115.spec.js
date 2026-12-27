// T115 · La copia diaria bak_<fecha> es la primera del día: otro equipo (u otro arranque) no la pisa. Dos páginas sobre la misma nube simulada.
'use strict';
const { test, expect, ESTADO_BASE } = require('./support/fixtures');
const { buildInitScript } = require('./support/mock-firebase');

// Los documentos bak_* y snapidx viven en Node: los ven las dos páginas. La transacción repite si el documento cambió desde que lo leyó (como Firestore).
function nube() {
  const docs = new Map(), ver = new Map();
  const unir = (prev, data) => { const o = Object.assign({}, prev || {}); for (const [k, v] of Object.entries(data)) {
    if (v && v.__fv === 'union') o[k] = [...(o[k] || []), ...v.els]; else if (v && v.__fv === 'remove') o[k] = (o[k] || []).filter(x => !v.els.some(y => JSON.stringify(x) === JSON.stringify(y))); else o[k] = v; } return o; };
  return {
    docs,
    leer: id => ({ d: docs.has(id) ? docs.get(id) : null, v: ver.get(id) || 0 }),
    escribir: (id, data, merge) => { docs.set(id, unir(merge ? docs.get(id) : null, data)); ver.set(id, (ver.get(id) || 0) + 1); },
    borrar: id => { docs.delete(id); ver.set(id, (ver.get(id) || 0) + 1); },
    confirmar: (id, visto, data) => { if ((ver.get(id) || 0) !== visto) return false; docs.set(id, data); ver.set(id, visto + 1); return true; },
  };
}
async function conectar(page, n) {
  await page.exposeFunction('__nLeer', n.leer); await page.exposeFunction('__nEscribir', n.escribir);
  await page.exposeFunction('__nBorrar', n.borrar); await page.exposeFunction('__nConfirmar', n.confirmar);
  await page.evaluate(() => {
    const compartido = id => /^bak_|^snapidx$/.test(id), col = _db.collection.bind(_db), rt = _db.runTransaction.bind(_db);
    window.__red = true;
    const hayRed = () => { if (!window.__red) throw Object.assign(new Error('offline'), { code: 'unavailable' }); };
    const snap = d => ({ exists: d !== null, data: () => d, metadata: { fromCache: false } });
    const ref = id => ({ id, __comp: true,
      get: async () => { hayRed(); return snap((await __nLeer(id)).d); },
      set: async (d, o) => { hayRed(); await __nEscribir(id, d, !!(o && o.merge)); },
      delete: async () => { hayRed(); await __nBorrar(id); } });
    _db.collection = c => { const real = col(c); return Object.assign({}, real, { doc: id => compartido(id) ? ref(id) : real.doc(id) }); };
    _db.runTransaction = async function tx(fn) {
      let w = null, visto = null, propia = false;
      const res = await rt(async t => fn({
        get: async r => { if (!r.__comp) return t.get(r); propia = true; hayRed(); const x = await __nLeer(r.id); visto = x.v; return snap(x.d); },
        set: (r, d, o) => { if (r.__comp) w = [r.id, d]; else t.set(r, d, o); },
        update: (r, d) => t.update(r, d),
      }));
      if (propia && w && !(await __nConfirmar(w[0], visto, w[1]))) return tx(fn);
      return res;
    };
  });
}
// Segundo equipo: otra página con su propio almacenamiento.
async function otroEquipo(browser, n) {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.route('**/*gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('**/*.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.addInitScript({ content: buildInitScript(ESTADO_BASE) });
  await page.goto('/');
  await page.waitForFunction(() => typeof _maybeBackup === 'function' && typeof _estadoZ === 'function');
  await conectar(page, n);
  return { page, cerrar: () => ctx.close() };
}
const copiar = (page, gastos) => page.evaluate(g => _maybeBackup(JSON.stringify({ expenses: g.map(id => ({ id })) })), gastos);
const hoyUTC = () => new Date().toISOString().slice(0, 10);
const contenido = async (page, n) => { const d = n.docs.get('bak_' + hoyUTC()); if (!d) return null;
  return page.evaluate(async d => JSON.parse(await _docStateRaw(d)).expenses.map(x => x.id).join(), d); };
const entradas = n => ((n.docs.get('snapidx') || {}).items || []).filter(i => i.id === 'bak_' + hoyUTC()).length;
// El arranque pudo dejar la marca del día puesta: cada equipo empieza sin ella.
const sinMarca = page => page.evaluate(() => localStorage.removeItem('_lastBackupDay'));

for (const orden of ['compu-primero', 'celu-primero']) test(`dos equipos: la copia del día es la del primero (${orden})`, async ({ cmPage: a, browser }) => {
  const n = nube(); await conectar(a, n);
  const b = await otroEquipo(browser, n);
  const [uno, dos] = orden === 'compu-primero' ? [a, b.page] : [b.page, a];
  await sinMarca(uno); await sinMarca(dos);
  await copiar(uno, ['sano1', 'sano2']);
  await copiar(dos, ['danado']);
  await expect.poll(() => contenido(a, n)).toBe('sano1,sano2');
  expect(entradas(n)).toBe(1);
  expect(await dos.evaluate(() => localStorage.getItem('_lastBackupDay'))).toBe(hoyUTC());   // no lo vuelve a intentar
  await b.cerrar();
});

test('dos equipos a la vez: una sola copia y una sola entrada en el índice', async ({ cmPage: a, browser }) => {
  const n = nube(); await conectar(a, n);
  const b = await otroEquipo(browser, n);
  await sinMarca(a); await sinMarca(b.page);
  await Promise.all([copiar(a, ['compu']), copiar(b.page, ['celu'])]);
  expect(['compu', 'celu']).toContain(await contenido(a, n));
  expect(entradas(n)).toBe(1);
  await b.cerrar();
});

test('sin señal no escribe nada y lo intenta en el próximo guardado', async ({ cmPage: a }) => {
  const n = nube(); await conectar(a, n); await sinMarca(a);
  await a.evaluate(() => { window.__red = false; });
  await copiar(a, ['uno']);
  expect(await a.evaluate(() => localStorage.getItem('_lastBackupDay'))).toBeNull();
  expect(n.docs.size).toBe(0);
  await a.evaluate(() => { window.__red = true; });
  await copiar(a, ['dos']);
  await expect.poll(() => contenido(a, n)).toBe('dos');
});

test('con un solo equipo: crea la copia, la anota en el índice y borra la de hace 15 días', async ({ cmPage: a }) => {
  const n = nube(); await conectar(a, n); await sinMarca(a);
  const vieja = 'bak_' + new Date(Date.now() - 15 * 86400000).toISOString().slice(0, 10);
  n.escribir(vieja, { state: '{}' }); n.escribir('snapidx', { items: [{ id: vieja, t: 1 }] });
  await copiar(a, ['uno']);
  await expect.poll(() => contenido(a, n)).toBe('uno');
  await expect.poll(() => n.docs.has(vieja)).toBe(false);
  await expect.poll(() => (n.docs.get('snapidx').items || []).map(i => i.id)).toEqual(['bak_' + hoyUTC()]);
});

test('una copia diaria que no contesta no frena el guardado principal', async ({ cmPage: a }) => {
  await sinMarca(a);
  await a.evaluate(() => {
    const rt = _db.runTransaction.bind(_db), col = _db.collection.bind(_db);
    _db.collection = c => { const real = col(c); return Object.assign({}, real, { doc: id => /^bak_/.test(id) ? { id, __colgado: true, set: () => new Promise(() => {}), get: () => new Promise(() => {}), delete: async () => {} } : real.doc(id) }); };
    _db.runTransaction = fn => rt(async t => fn({ get: r => r.__colgado ? new Promise(() => {}) : t.get(r), set: (r, d, o) => t.set(r, d, o), update: (r, d) => t.update(r, d) }));
    S.notas = [{ id: 'z1', categoria: 'x', titulo: 'guardado', texto: 'x', fecha: getActiveDate() }]; saveState();
  });
  await expect.poll(() => a.evaluate(async () => { const s = await _DOC().get(); return s.exists ? (await _docStateRaw(s.data())).includes('"z1"') : false; }), { timeout: 15000 }).toBe(true);
});
