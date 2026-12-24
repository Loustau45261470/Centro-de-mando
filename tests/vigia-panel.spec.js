// Vigilante, panel de la app (vigia-panel.js): recuperar lo que desapareció de la nube. Datos inventados; la nube del estado es la
// de nube-realista.js (sobrevive a recargar) y appdata/vigia_perdidos se simula acá igual, con borrado campo por campo.
// Capturas del panel: CAPTURAS=<carpeta> (corre además a 390 px).
'use strict';
const path = require('path');
const N = require('./support/nube-realista');
const { completeLoginOverlay } = require('./support/fixtures');
const { vigilar } = require('../vigia-nube.js');

const { test, expect, idle, quieto, base, pc, nube, ve, ss, senal } = N;

function initPerdidos() {
  const fb = window.firebase, orig = fb.firestore, K = '__perdidos';
  const env = function () {
    const db = orig.apply(this, arguments), oc = db.collection;
    db.collection = (n) => { const c = oc(n), od = c.doc; return Object.assign({}, c, { doc: (id) => {
      const r = od(id);
      if (id !== 'vigia_perdidos') return r;
      const leer = () => JSON.parse(sessionStorage.getItem(K) || 'null');
      r.get = async () => { const d = leer(); return { exists: !!d, data: () => d, metadata: { fromCache: false } }; };
      r.set = async (data, o) => {
        if (!o || !o.merge) throw new Error('la app no puede reescribir vigia_perdidos');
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

const P2 = { id: 'p2', key: 'mp2', cardId: 'vis', date: '2026-12-05', amount: 200, accountId: 'acc-main', kind: 'manual' };
const KP = 'cardPayments|p2';
const perdidos = (p) => p.evaluate(() => Object.keys((JSON.parse(sessionStorage.getItem('__perdidos') || 'null') || {}).items || {}).sort());
const anotar = (p, items) => ss(p, '__perdidos', JSON.stringify({ items }));
const entrada = (r, l) => ({ r, l: l || 'etiqueta', at: Date.now() });
const panel = (p) => p.locator('#vp-overlay');
const tarjetas = (p) => p.locator('#vp-overlay .vp-card');
const msg = (p) => p.locator('#vp-overlay .vp-msg');
const abrirPanel = (p) => p.evaluate(() => CMVigiaPanel.open());
const quitarDeNube = (p, id) => pc(p, 'st.cardPayments = st.cardPayments.filter((x) => x.id !== a)', id);
const veces = (lista, parte) => lista.split(',').filter((x) => x === parte).length;
const copias = (p) => p.evaluate(async () => { const d = await _db.collection('appdata').doc('snapidx').get(); return ((d.data() || {}).items || []).filter((i) => i.dev === 'antes de restaurar').length; });

// Tras recargar vuelve la pantalla de ingreso, que queda POR ENCIMA del panel: se ingresa como siempre.
const ingresar = async (p) => { if (await p.locator('#login-screen').count()) await completeLoginOverlay(p); };
const abrir = async (p, ms) => { await N.abrir(p, ms); await ingresar(p); };

// Base: p1 y p2 guardados por la app y en la nube. `perder` saca p2 de la nube (como otro equipo) y lo deja anotado.
async function preparar(p) {
  await p.addInitScript(initPerdidos);
  await base(p);
  await ingresar(p);
  await quieto(p);
}
async function perder(p) {
  await quitarDeNube(p, 'p2');
  await expect.poll(() => ve(p)).toBe('p1:100');
  await idle(p);
  await anotar(p, { [KP]: entrada(P2) });
}

// appdata en memoria para correr el vigilante de la nube (lado Node) contra la nube de la página.
function servidor() {
  const docs = new Map(), avisos = [];
  const ref = (id) => ({ get: async () => ({ data: () => docs.get(id) }), set: async (d) => { docs.set(id, JSON.parse(JSON.stringify(d))); } });
  const col = { doc: ref, where: () => ({ where: () => ({ get: async () => ({ docs: [] }) }) }) };
  const db = { collection: () => col, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d) }) };
  let ahora = Date.now();
  const correr = async (page) => {
    ahora += 5 * 60000;
    const data = await page.evaluate(() => JSON.parse(sessionStorage.getItem('__srv')));
    await vigilar({ data, db, now: ahora, enviar: async (title, body, tag, url) => { avisos.push({ title, body, url }); return true; } });
  };
  return { docs, avisos, correr };
}

test.describe('lógica', () => {
  test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

  test('vuelta completa: se pierde, avisa, se recupera idéntico, sobrevive a recargar y no vuelve a avisar', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    const s = servidor();
    await s.correr(p);
    const antes = await p.evaluate(() => JSON.parse(JSON.stringify(S.cardPayments.find((x) => x.id === 'p2'))));
    await quitarDeNube(p, 'p2');
    await expect.poll(() => ve(p)).toBe('p1:100');
    await s.correr(p);
    await s.correr(p);
    expect(s.avisos).toEqual([{ title: 'Desapareció algo del Centro', body: 'Falta en la nube: 1 pago de tarjeta. Tocá para recuperarlo.', url: '#recuperar' }]);
    await ss(p, '__perdidos', JSON.stringify(s.docs.get('vigia_perdidos')));

    // Tocar el aviso con la app cerrada: abre con '#recuperar'.
    await p.goto('/index.html#recuperar');
    await p.waitForFunction(() => typeof _estadoCargado !== 'undefined' && _estadoCargado === true, null, { timeout: 20000 });
    await expect(tarjetas(p)).toHaveCount(1);
    // El panel queda debajo de la pantalla de ingreso: nada de la nube se ve antes de entrar.
    expect(await p.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#login-screen'))).toBe(true);
    await ingresar(p);
    await expect(panel(p)).toContainText('Pago de tarjeta');
    await expect(panel(p)).toContainText('05/12/2026');
    await expect(panel(p)).toContainText('ARS 200');
    await expect(panel(p)).toContainText('revisá el de la cuenta relacionada');
    expect(await p.evaluate(() => location.hash)).toBe('');
    await expect(panel(p).locator('.vp-todo')).toHaveCount(0);

    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('Revisá el saldo');
    await expect(tarjetas(p)).toHaveCount(0);
    expect(await perdidos(p)).toEqual([]);
    expect(await copias(p)).toBe(1);
    await quieto(p);
    expect(await nube(p)).toBe('p1:100,p2:200');
    expect(await p.evaluate(() => JSON.parse(JSON.stringify(S.cardPayments.filter((x) => x.id === 'p2'))))).toEqual([antes]);

    await abrir(p);
    await quieto(p);
    expect(await ve(p)).toBe('p1:100,p2:200');
    expect(await nube(p)).toBe('p1:100,p2:200');
    await expect(panel(p)).toHaveCount(0);

    await s.correr(p);
    await s.correr(p);
    expect(s.avisos).toHaveLength(1);
    expect(consoleErrors).toEqual([]);
  });

  test('al arrancar muestra lo pendiente; sin pendientes no molesta; el aviso con la app abierta lo abre', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await abrir(p, 800);
    await expect(panel(p)).toHaveCount(0);
    await perder(p);
    await abrir(p, 100);
    await expect(tarjetas(p)).toHaveCount(1);
    await panel(p).locator('.sdiag-x').click();
    await expect(panel(p)).toBeHidden();
    await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { tipo: 'abrir-destino', url: location.origin + '/#recuperar' } })));
    await expect(panel(p)).toBeVisible();
    await expect(tarjetas(p)).toHaveCount(1);
    expect(consoleErrors).toEqual([]);
  });

  test('«Lo borré yo»: solo sale de la lista; un doble toque no se lleva el de al lado', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await perder(p);
    await anotar(p, { [KP]: entrada(P2), 'cursada|c9': { r: { id: 'c9', titulo: 'Parcial', fecha: '2026-12-01' }, l: 'Parcial', at: 1 } });
    await abrirPanel(p);
    await expect(tarjetas(p)).toHaveCount(2);
    await tarjetas(p).first().locator('.vp-yo').dblclick();
    await expect(tarjetas(p)).toHaveCount(1);
    await p.waitForTimeout(700);
    expect(await perdidos(p)).toEqual(['cursada|c9']);
    expect(await ve(p)).toBe('p1:100');
    expect(await nube(p)).toBe('p1:100');
    expect(await copias(p)).toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('«Recuperar todo»: cada cosa a su lista (también cursada) y sale del libro de bajas; doble toque no duplica', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await perder(p);
    const cur = { id: 'c9', tipo: 'parcial', titulo: 'Parcial de prueba', fecha: '2026-12-01', done: false, doneEl: null };
    await anotar(p, { [KP]: entrada(P2), 'cursada|c9': entrada(cur) });
    await p.evaluate((k) => localStorage.setItem('_bajasManuales', JSON.stringify({ [k]: Date.now(), 'cards|otra': Date.now() })), KP);
    await abrirPanel(p);
    await panel(p).locator('.vp-todo').dblclick();
    await expect(msg(p)).toContainText('recuperé 2');
    await p.evaluate(() => CMVigiaPanel.recuperar(['cardPayments|p2']));
    await quieto(p);
    expect(await nube(p)).toBe('p1:100,p2:200');
    expect(veces(await ve(p), 'p2:200')).toBe(1);
    expect(await p.evaluate(() => S.cursada.filter((x) => x.id === 'c9'))).toEqual([cur]);
    expect(await perdidos(p)).toEqual([]);
    expect(await copias(p)).toBe(1);
    expect(await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('_bajasManuales'))))).toEqual(['cards|otra']);
    expect(consoleErrors).toEqual([]);
  });

  test('dos equipos con el panel abierto: lo ya resuelto en el otro no se duplica ni revive', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await perder(p);
    await abrirPanel(p);
    await expect(tarjetas(p)).toHaveCount(1);
    // El otro equipo lo recupera mientras este panel sigue abierto (y este todavía no se enteró).
    await ss(p, '__sordo', '1');
    await pc(p, 'st.cardPayments.push(a)', P2);
    await anotar(p, {});
    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('otro equipo');
    await quieto(p);
    expect(await nube(p)).toBe('p1:100,p2:200');
    expect(veces(await ve(p), 'p2:200')).toBe(1);
    expect(await copias(p)).toBe(0);
    // Y si en el otro tocaron «Lo borré yo», acá «Recuperar» no lo trae.
    await ss(p, '__sordo', null);
    await perder(p);
    await abrirPanel(p);
    await expect(tarjetas(p)).toHaveCount(1);
    await anotar(p, {});
    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('otro equipo');
    await quieto(p);
    expect(await nube(p)).toBe('p1:100');
    expect(await ve(p)).toBe('p1:100');
    expect(consoleErrors).toEqual([]);
  });

  test('pérdida grande: «Recuperar todo» trae los 150 registros', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    const items = {};
    for (let i = 0; i < 150; i++) items['transactions|g' + i] = { r: JSON.stringify({ id: 'g' + i, name: 'Gasto ' + i, date: '2026-12-01', amount: i }), l: 'x', at: 1 };
    await anotar(p, items);
    await abrirPanel(p);
    await expect(tarjetas(p)).toHaveCount(150);
    await panel(p).locator('.vp-todo').click();
    await expect(tarjetas(p)).toHaveCount(0);
    await quieto(p);
    expect(await p.evaluate(() => S.transactions.filter(t => /^g\d+$/.test(t.id)).length)).toBe(150);
    expect(consoleErrors).toEqual([]);
  });

  test('lo que ya reapareció se saca solo; un equipo atrasado no lo da por recuperado', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await anotar(p, { [KP]: entrada(P2) });
    await abrir(p, 100);
    await expect.poll(() => perdidos(p)).toEqual([]);
    await expect(panel(p)).toHaveCount(0);
    // La nube ya no lo tiene pero este equipo todavía sí (no le llegó): se muestra, no se descarta, y al recuperar vuelve a la nube.
    await ss(p, '__sordo', '1');
    await quitarDeNube(p, 'p2');
    await anotar(p, { [KP]: entrada(P2) });
    expect(await ve(p)).toBe('p1:100,p2:200');
    await abrirPanel(p);
    await expect(tarjetas(p)).toHaveCount(1);
    expect(await perdidos(p)).toEqual([KP]);
    await panel(p).locator('.vp-rec').click();
    await expect(tarjetas(p)).toHaveCount(0);
    await quieto(p);
    expect(await nube(p)).toBe('p1:100,p2:200');
    expect(consoleErrors).toEqual([]);
  });

  test('sin señal no recupera: lo dice y queda pendiente; con señal sí', async ({ cmPage: p }) => {
    await preparar(p);
    await perder(p);
    await abrirPanel(p);
    await senal(p, false);
    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('queda pendiente');
    expect(await ve(p)).toBe('p1:100');
    expect(await perdidos(p)).toEqual([KP]);
    await senal(p, true);
    await idle(p);
    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('Listo');
    await quieto(p);
    expect(await nube(p)).toBe('p1:100,p2:200');
  });

  test('si falla la copia previa no se toca nada; si no se puede guardar en el equipo sigue pendiente', async ({ cmPage: p }) => {
    await preparar(p);
    await perder(p);
    await abrirPanel(p);
    await p.evaluate(() => {
      const orig = window.__col = _db.collection;
      _db.collection = (n) => { const c = orig(n); return Object.assign({}, c, { doc: (id) => (id.startsWith('snap_') ? Object.assign({}, c.doc(id), { set: () => Promise.reject(new Error('sin permiso')) }) : c.doc(id)) }); };
    });
    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('no se tocó nada');
    expect(await ve(p)).toBe('p1:100');
    expect(await perdidos(p)).toEqual([KP]);
    await p.evaluate(() => {
      _db.collection = window.__col;
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'lifedash_v2') throw new DOMException('lleno', 'QuotaExceededError'); return set.call(this, k, v); };
    });
    await panel(p).locator('.vp-rec').click();
    await expect(msg(p)).toContainText('sigue pendiente');
    expect(await perdidos(p)).toEqual([KP]);
    await expect(tarjetas(p)).toHaveCount(1);
  });

  test('sin copia completa: ofrece «Historial y restaurar» y no recupera', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    await perder(p);
    await anotar(p, { [KP]: entrada(null, '2026-12-05 · 200') });
    await abrirPanel(p);
    await expect(panel(p)).toContainText('2026-12-05 · 200');
    await expect(panel(p).locator('.vp-rec, .vp-todo')).toHaveCount(0);
    await tarjetas(p).locator('.vp-hist').click();
    await expect(p.locator('#hv-overlay')).toBeVisible();
    await expect(panel(p)).toBeHidden();
    expect(await perdidos(p)).toEqual([KP]);
    expect(consoleErrors).toEqual([]);
  });

  test('nombres con HTML se ven como texto', async ({ cmPage: p, consoleErrors }) => {
    await preparar(p);
    const malo = '<img src=x onerror="window.__xss=1">';
    await anotar(p, {
      'transactions|"><b id=xss1>': { r: { id: '"><b id=xss1>', name: malo, date: malo, amount: 5 }, l: 'x', at: 2 },
      'orders|o1': { r: null, l: malo, at: 1 },
    });
    await abrirPanel(p);
    await expect(tarjetas(p)).toHaveCount(2);
    await expect(panel(p)).toContainText(malo);
    expect(await panel(p).locator('img, #xss1').count()).toBe(0);
    await tarjetas(p).first().locator('.vp-rec').click();
    await expect(msg(p)).toContainText('Listo');
    expect(await p.evaluate(() => window.__xss)).toBeUndefined();
    expect(consoleErrors).toEqual([]);
  });
});

test('capturas del panel', async ({ cmPage: p }, info) => {
  test.skip(!process.env.CAPTURAS, 'solo con CAPTURAS=<carpeta>');
  await preparar(p);
  await perder(p);
  await anotar(p, {
    [KP]: entrada(P2),
    'transactions|t1': entrada({ id: 't1', name: 'Libros de la facultad', date: '2026-12-18', type: 'expense', amount: 48350.5, currency: 'ARS', accountId: 'acc-main' }),
    'cursada|c9': entrada({ id: 'c9', titulo: 'Parcial de Contratos', fecha: '2026-12-20' }),
    'cardCharges|z': { r: null, l: 'Cuota gimnasio · 2026-11-30 · 32000', at: 1 },
  });
  await abrirPanel(p);
  await expect(tarjetas(p)).toHaveCount(4);
  await p.waitForTimeout(1400);
  await p.screenshot({ path: path.join(process.env.CAPTURAS, 'vigia-panel-' + (info.project.name.includes('mobile') ? '390' : '1280') + '.png') });
  expect(await p.evaluate(() => document.querySelector('#vp-overlay .sdiag-panel').scrollWidth <= window.innerWidth)).toBe(true);
  // Resultado de recuperar el último de la lista: el mensaje queda a la vista aunque se haya bajado.
  await tarjetas(p).nth(2).locator('.vp-rec').click();
  await expect(msg(p)).toContainText('Listo');
  await expect(msg(p)).toBeInViewport();
  await p.screenshot({ path: path.join(process.env.CAPTURAS, 'vigia-panel-listo-' + (info.project.name.includes('mobile') ? '390' : '1280') + '.png') });
});
