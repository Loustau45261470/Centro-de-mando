// POST /radar/sincronizar del Worker (src/index.js): el Radar sigue a la cartera. Sin red: el texto del Worker se evalúa en Node con fetch
// falso (IOL y GitHub inventados), storage en memoria para CarteraGate y env.CARTERA falso (mismo método que serie.test.mjs).
// Tickers y nombres INVENTADOS: nunca los de la cartera real. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
const ORIGEN = 'https://cdm-push-worker.test';
const OWNER = 'owner-uid';
const hoyAr = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');

const emp = (ticker, extra = {}) => ({ ticker, nombre: 'Empresa ' + ticker, ir_url: 'https://example.test/' + ticker.toLowerCase(), financiera: false, kpis_especificos: [{ id: 'k1', nombre: 'KPI propio', unidad: '%' }], ...extra });
const posicion = (simbolo, tipo = 'CEDEARS', extra = {}) => ({ titulo: { simbolo, descripcion: 'Descripcion ' + simbolo, tipo }, cantidad: 10, valorizado: 1000, ultimoPrecio: 100, ...extra });

function armar({ empresas = [], activos = [], iolFalla = false, sinConfig = false, descarga = 'ok' } = {}) {
  let src = SRC
    .replace(/^import .*$/m, "const buildPushPayload = () => { throw new Error('no se usa'); };")
    .replace('export class TimerAlarm', 'class TimerAlarm')
    .replace('export class CarteraGate', 'class CarteraGate')
    .replace('export default', 'const __worker =')
    .replace('async function verifyFirebaseIdToken(', 'async function __verifyOriginal(');
  src += `
async function verifyFirebaseIdToken(token) {
  if (token === 'tok-owner') return '${OWNER}';
  if (token === 'tok-otro') return 'otro-uid';
  throw new Error('firma inválida');
}
return { worker: __worker, CarteraGate };`;

  const almacen = new Map();
  const storage = {
    async get(k) { return almacen.has(k) ? structuredClone(almacen.get(k)) : undefined; },
    async put(k, v) { almacen.set(k, structuredClone(v)); },
    async delete(k) { return almacen.delete(k); },
    async list({ prefix = '' } = {}) { return new Map([...almacen].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))); },
  };

  const gh = { texto: JSON.stringify({ v: 1, empresas, kpis_generales: [] }, null, 2) + '\n', sha: 'sha-1', n: 1, puts: [], dispatches: [], descargas: [], gets: 0, forzar409: 0 };
  const iol = { portafolio: 0, token: 0 };
  const fetchFalso = async (url, init = {}) => {
    const u = String(url), m = init.method || 'GET';
    if (u.endsWith('/token')) { iol.token++; return new Response(JSON.stringify({ access_token: 'acc' }), { status: 200 }); }
    if (u.endsWith('/api/v2/portafolio/argentina')) {
      iol.portafolio++;
      if (iolFalla) return new Response('{}', { status: 500 });
      return new Response(JSON.stringify({ activos }), { status: 200 });
    }
    if (u.includes('invertironline.com')) return new Response('{}', { status: 404 });   // operaciones / estado de cuenta: fail-soft
    if (u.endsWith('/contents/radar-config.json') && m === 'GET') {
      gh.gets++;
      if (sinConfig) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify({ sha: gh.sha, content: b64(gh.texto) }), { status: 200 });
    }
    if (u.endsWith('/contents/radar-config.json') && m === 'PUT') {
      const body = JSON.parse(init.body);
      if (gh.forzar409 > 0) { gh.forzar409--; return new Response('{}', { status: 409 }); }
      if (body.sha !== gh.sha) return new Response('{}', { status: 409 });
      gh.puts.push({ message: body.message, texto: Buffer.from(body.content, 'base64').toString('utf8') });
      gh.texto = Buffer.from(body.content, 'base64').toString('utf8'); gh.n++; gh.sha = 'sha-' + gh.n;
      return new Response('{}', { status: 200 });
    }
    if (u.endsWith('/actions/workflows/radar-datos.yml/dispatches')) { gh.dispatches.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (u.endsWith('/actions/workflows/comunicados-descarga.yml/dispatches')) {
      if (descarga === 'red') throw new Error('red caída');
      if (descarga === '404') return new Response('{}', { status: 404 });
      gh.descargas.push({ ...JSON.parse(init.body), auth: init.headers.Authorization }); return new Response(null, { status: 204 });
    }
    if (/api\.github\.com\/repos\/[^/]+\/[^/]+$/.test(u)) return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200 });
    throw new Error('fetch inesperado: ' + m + ' ' + u);
  };
  const { worker, CarteraGate } = new Function('fetch', 'console', src)(fetchFalso, { error() {}, warn() {}, log() {} });
  const env = { OWNER_UID: OWNER, IOL_USER: 'u', IOL_PASS: 'p', GH_DATA_TOKEN: 'token-falso' };
  const gate = new CarteraGate({ storage }, env);
  env.CARTERA = { idFromName: (n) => n, get: () => ({ fetch: (url, init) => gate.fetch(new Request(url, init)) }) };
  const sync = (body = {}, tok = 'tok-owner', metodo = 'POST') => worker.fetch(
    new Request(`${ORIGEN}/radar/sincronizar`, { method: metodo, headers: { ...(tok ? { Authorization: `Bearer ${tok}` } : {}), 'content-type': 'application/json' }, body: metodo === 'POST' ? JSON.stringify(body) : undefined }), env);
  const config = () => JSON.parse(gh.texto);
  return { sync, gh, iol, config, almacen };
}

test('alta: el nombre sale limpio de la descripción de IOL (sin «Cedear» ni la forma societaria)', async () => {
  const d = (simbolo, descripcion) => ({ ...posicion(simbolo), titulo: { simbolo, descripcion, tipo: 'CEDEARS' } });
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), d('VSTX', 'Cedear Vistra Corporation'), d('MUX', 'Cedear Micron Technology Inc'), d('ZED', 'Cedear Zeta Holdings Ltd.'), d('CORP', 'Cedear Corp')] });
  assert.equal((await w.sync({})).status, 200);
  const nombre = (t) => w.config().empresas.find((e) => e.ticker === t).nombre;
  assert.deepEqual(['VSTX', 'MUX', 'ZED', 'CORP'].map(nombre), ['Vistra', 'Micron Technology', 'Zeta Holdings', 'Corp']);
});

test('alta: una compra nueva (CEDEAR) entra al config con los campos mínimos y se pide su dato', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')] });
  const res = await w.sync({});
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.deepEqual(j.agregadas, ['NOVA']);
  assert.deepEqual(j.archivadas, []);
  assert.equal(w.gh.puts.length, 1);
  const nueva = w.config().empresas.find((e) => e.ticker === 'NOVA');
  assert.deepEqual(nueva, { ticker: 'NOVA', nombre: 'Descripcion NOVA', kpis_especificos: [], financiera: false, agregada_auto: hoyAr() });
  assert.deepEqual(w.config().empresas[0], emp('KAEL'));     // la existente no se toca
  assert.deepEqual(w.gh.dispatches.map((d) => d.inputs.tickers), ['NOVA']);
  assert.deepEqual(j.pedidos, ['NOVA']);
  assert.ok(j.config && j.config.empresas.some((e) => e.ticker === 'NOVA'), 'devuelve el config nuevo para que la app no dependa de la caché');
});

test('archivo: una venta total marca archivada con fecha, sin borrar la entrada', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO')], activos: [posicion('KAEL')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.archivadas, ['HALO']);
  assert.equal(w.gh.puts.length, 1);
  const halo = w.config().empresas.find((e) => e.ticker === 'HALO');
  assert.deepEqual(halo, { ...emp('HALO'), archivada: hoyAr() });
  assert.equal(w.config().empresas.length, 2);
  assert.equal(w.config().empresas.find((e) => e.ticker === 'KAEL').archivada, undefined);
  assert.equal(w.gh.dispatches.length, 0, 'archivar no pide datos');
});

test('reactivar: volver a comprar una archivada la saca de la Biblioteca y pide su dato', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO', { archivada: '2026-11-01' })], activos: [posicion('KAEL'), posicion('HALO')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.reactivadas, ['HALO']);
  assert.deepEqual(j.agregadas, []);
  assert.equal(w.config().empresas.length, 2);
  assert.equal('archivada' in w.config().empresas.find((e) => e.ticker === 'HALO'), false);
  assert.deepEqual(w.gh.dispatches.map((d) => d.inputs.tickers), ['HALO']);
});

test('sin cambios: no hay commit ni pedido (idempotente), también al repetir', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO', { archivada: '2026-11-01' })], activos: [posicion('KAEL')] });
  for (let i = 0; i < 2; i++) {
    const res = await w.sync({});
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.deepEqual([j.agregadas, j.archivadas, j.reactivadas], [[], [], []]);
    assert.equal(j.config, undefined);
  }
  assert.equal(w.gh.puts.length, 0);
  assert.equal(w.gh.dispatches.length, 0);
});

test('alta y luego repetir: el segundo llamado ya no cambia nada ni vuelve a commitear', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')] });
  await w.sync({});
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.agregadas, []);
  assert.equal(w.gh.puts.length, 1);
  assert.equal(w.gh.dispatches.length, 1);
});

test('cartera vacía (0 posiciones): no se archiva nada', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO')], activos: [] });
  const j = await (await w.sync({})).json();
  assert.equal(j.bloqueado, 'cartera_vacia');
  assert.deepEqual(j.archivadas, []);
  assert.equal(w.gh.puts.length, 0);
});

test('IOL falla: 502 y no se toca el config', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO')], activos: [posicion('KAEL')], iolFalla: true });
  const res = await w.sync({});
  assert.equal(res.status, 502);
  assert.equal(w.gh.puts.length, 0);
});

test('freno: archivar más de la mitad de golpe se bloquea (altas y reactivaciones sí pasan)', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO'), emp('QUBE'), emp('ZORV')], activos: [posicion('KAEL'), posicion('NOVA')] });
  const j = await (await w.sync({})).json();
  assert.equal(j.bloqueado, 'freno_mitad');
  assert.deepEqual(j.archivadas, []);
  assert.deepEqual(j.agregadas, ['NOVA']);
  assert.ok(w.config().empresas.every((e) => e.archivada === undefined));
});

test('freno: justo la mitad sí se archiva', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO'), emp('QUBE'), emp('ZORV')], activos: [posicion('KAEL'), posicion('HALO')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.archivadas, ['QUBE', 'ZORV']);
  assert.equal(j.bloqueado, null);
});

test('Siguiendo: una empresa marcada como Siguiendo no se archiva aunque no se tenga', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO'), emp('QUBE')], activos: [posicion('KAEL'), posicion('HALO')] });
  const j = await (await w.sync({ siguiendo: ['qube'] })).json();
  assert.deepEqual(j.archivadas, []);
  assert.equal(w.gh.puts.length, 0);
});

test('ACCIONES: una acción que no está en el config no se agrega sola; una que sí está cuenta como tenida', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO')], activos: [posicion('KAEL', 'ACCIONES'), posicion('HALO'), posicion('ZORV', 'ACCIONES'), posicion('TIT1', 'TIT. PUBLICOS')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.agregadas, []);
  assert.deepEqual(j.archivadas, []);
  assert.deepEqual(j.accionesSinAlta, ['ZORV']);
  assert.equal(w.gh.puts.length, 0);
});

test('ticker con guion en el config (QZP-A) y símbolo sin guion en IOL (QZPA): son la misma empresa', async () => {
  const w = armar({ empresas: [emp('QZP-A'), emp('KAEL')], activos: [posicion('QZPA'), posicion('KAEL')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual([j.agregadas, j.archivadas], [[], []]);
  assert.equal(w.gh.puts.length, 0);
});

test('conflicto 409 de GitHub: se relee y se reintenta una vez', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')] });
  w.gh.forzar409 = 1;
  const res = await w.sync({});
  assert.equal(res.status, 200);
  assert.equal(w.gh.puts.length, 1);
  assert.equal(w.gh.gets, 2);
});

test('seguridad: sin token 401, otro usuario 403, GET 405; nada de eso toca IOL ni GitHub', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('NOVA')] });
  assert.equal((await w.sync({}, null)).status, 401);
  assert.equal((await w.sync({}, 'tok-otro')).status, 403);
  assert.equal((await w.sync({}, 'tok-owner', 'GET')).status, 405);
  assert.equal(w.iol.portafolio + w.gh.gets, 0);
});

test('radar-config.json ilegible o ausente: 502 y no se escribe', async () => {
  const w = armar({ activos: [posicion('NOVA')], sinConfig: true });
  const res = await w.sync({});
  assert.equal(res.status, 502);
  assert.equal(w.gh.puts.length, 0);
});

test('el commit conserva la sangría del archivo y no filtra el token', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')] });
  const res = await w.sync({});
  const cuerpo = await res.text();
  assert.ok(!cuerpo.includes('token-falso'));
  assert.match(w.gh.puts[0].texto, /\n {2}"empresas": \[/);
  assert.ok(w.gh.puts[0].texto.endsWith('\n'));
});

test('ETF o fondo (por la descripción de IOL): no se da de alta y se informa en etfSinAlta; una empresa común sí entra', async () => {
  const etf = (sim, d) => ({ ...posicion(sim), titulo: { simbolo: sim, descripcion: d, tipo: 'CEDEARS' } });
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), etf('QETA', 'Fondo Indexado Sector Tecnologia ETF'), etf('QETB', 'iShares Trust Inventado'), etf('QETC', 'Vanguard Total Inventado'), etf('NOVA', 'Nova Software Corp')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.agregadas, ['NOVA']);
  assert.deepEqual(j.etfSinAlta, ['QETA', 'QETB', 'QETC']);
  assert.ok(!w.config().empresas.some((e) => e.ticker.startsWith('QET')));
  assert.deepEqual(w.gh.dispatches.map((d) => d.inputs.tickers), ['NOVA']);
});

test('un ETF que ya está en el config se trata como cualquier empresa: no se archiva mientras se tenga', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('QETA'), emp('HALO')], activos: [posicion('KAEL'), posicion('HALO'), { ...posicion('QETA'), titulo: { simbolo: 'QETA', descripcion: 'Sector ETF Inventado', tipo: 'CEDEARS' } }] });
  const j = await (await w.sync({})).json();
  assert.deepEqual([j.agregadas, j.archivadas, j.etfSinAlta], [[], [], []]);
  assert.equal(w.gh.puts.length, 0);
});

test('Siguiendo reactiva una archivada aunque no se tenga (vuelve a la franja y se pide su dato)', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO', { archivada: '2026-11-01' })], activos: [posicion('KAEL')] });
  const j = await (await w.sync({ siguiendo: ['halo'] })).json();
  assert.deepEqual(j.reactivadas, ['HALO']);
  assert.equal('archivada' in w.config().empresas.find((e) => e.ticker === 'HALO'), false);
  assert.deepEqual(w.gh.dispatches.map((d) => d.inputs.tickers), ['HALO']);
  // y el siguiente sync, con Siguiendo todavía marcado, no la vuelve a archivar
  const j2 = await (await w.sync({ siguiendo: ['HALO'] })).json();
  assert.deepEqual([j2.archivadas, j2.reactivadas], [[], []]);
  assert.equal(w.gh.puts.length, 1);
});

test('descarga en el momento: sumar una empresa lanza la descarga de comunicados (y por ende la extracción) para ese ticker, además de radar-datos', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')] });
  const j = await (await w.sync({})).json();
  assert.deepEqual(j.agregadas, ['NOVA']);
  assert.deepEqual(w.gh.dispatches.map((d) => d.inputs.tickers), ['NOVA']);           // radar-datos, como antes
  assert.equal(w.gh.descargas.length, 1);
  assert.deepEqual(w.gh.descargas[0].inputs, { tickers: 'NOVA' });
  assert.equal(w.gh.descargas[0].ref, 'main');
  assert.equal(w.gh.descargas[0].auth, 'Bearer token-falso');
  assert.deepEqual(j.descarga, { lanzada: true, tickers: ['NOVA'] });
});

test('descarga en el momento: reactivar una archivada también la lanza; archivar o no cambiar nada, no', async () => {
  const w = armar({ empresas: [emp('KAEL'), emp('HALO', { archivada: '2026-11-01' })], activos: [posicion('KAEL'), posicion('HALO')] });
  await w.sync({});
  assert.deepEqual(w.gh.descargas.map((d) => d.inputs.tickers), ['HALO']);
  const v = armar({ empresas: [emp('KAEL'), emp('HALO')], activos: [posicion('KAEL')] });          // venta total: archiva
  const j = await (await v.sync({})).json();
  assert.deepEqual(j.archivadas, ['HALO']);
  assert.equal(v.gh.descargas.length, 0);
  assert.equal(j.descarga, undefined);
});

test('descarga en el momento: si GitHub rechaza (404) o no hay red, la respuesta sigue siendo 200 con el alta y radar-datos lanzado, y el fallo queda anotado', async () => {
  for (const modo of ['404', 'red']) {
    const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')], descarga: modo });
    const res = await w.sync({});
    assert.equal(res.status, 200, modo);
    const j = await res.json();
    assert.deepEqual(j.agregadas, ['NOVA'], modo);
    assert.deepEqual(j.pedidos, ['NOVA'], modo);                                                     // radar-datos salió igual
    assert.equal(j.descarga.lanzada, false, modo);
    assert.match(j.descarga.error, /descarga de comunicados|GitHub/, modo);
    assert.equal(j.pedidoError, undefined, modo);
    assert.equal(w.config().empresas.some((e) => e.ticker === 'NOVA'), true, modo);                 // el config ya quedó escrito
  }
});

test('descarga en el momento: respeta el freno de 10 min de /radar/pedir (la misma empresa no dispara dos descargas seguidas)', async () => {
  const w = armar({ empresas: [emp('KAEL')], activos: [posicion('KAEL'), posicion('NOVA')] });
  await w.sync({});
  await w.sync({});
  assert.equal(w.gh.descargas.length, 1);
});
