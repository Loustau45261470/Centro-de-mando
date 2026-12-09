// GET /cartera/serie del Worker (src/index.js). Sin red: el texto del Worker se evalúa en Node con fetch falso (IOL inventado),
// un storage en memoria para CarteraGate y un env.CARTERA falso que enruta siempre a la misma instancia (mismo método que
// tests/worker-cartera.spec.js). La verificación del ID token de Firebase se reemplaza por un stub. Todos los números son inventados.
// Correr: npm test  (node --test, sin dependencias nuevas)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
const ORIGEN = 'https://cdm-push-worker.test';
const OWNER = 'owner-uid';
const DIA = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const hoyAr = () => iso(Date.now() - 3 * 3600 * 1000);
const hace = (n) => iso(Date.parse(hoyAr() + 'T00:00:00Z') - n * DIA);

function armar() {
  let src = SRC
    .replace(/^import .*$/m, "const buildPushPayload = () => { throw new Error('no se usa'); };")
    .replace('export class TimerAlarm', 'class TimerAlarm')
    .replace('export class CarteraGate', 'class CarteraGate')
    .replace('export default', 'const __worker =')
    .replace('async function verifyFirebaseIdToken(', 'async function __verifyOriginal(');
  assert.ok(src.includes('const __worker =') && src.includes('class CarteraGate') && src.includes('async function __verifyOriginal('));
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

  // `serie` es lo que IOL devuelve para seriehistorica; `status` fuerza un HTTP de error.
  const iol = { token: 0, series: [], urls: [], serie: [], status: 200 };
  const fetchFalso = async (url) => {
    const u = String(url);
    if (u.endsWith('/token')) { iol.token++; return new Response(JSON.stringify({ access_token: 'acc' }), { status: 200 }); }
    if (u.includes('/seriehistorica/')) {
      iol.series.push(u); iol.urls.push(u);
      if (iol.status !== 200) return new Response('{}', { status: iol.status });
      return new Response(JSON.stringify(iol.serie), { status: 200 });
    }
    throw new Error('fetch inesperado: ' + u);
  };
  const { worker, CarteraGate } = new Function('fetch', 'console', src)(fetchFalso, { error() {}, warn() {}, log() {} });
  const env = { OWNER_UID: OWNER, IOL_USER: 'u', IOL_PASS: 'p' };
  const gate = new CarteraGate({ storage }, env);
  env.CARTERA = { idFromName: (n) => n, get: () => ({ fetch: (url, init) => gate.fetch(new Request(url, init)) }) };
  const pedir = (qs, tok = 'tok-owner', metodo = 'GET') => worker.fetch(
    new Request(`${ORIGEN}/cartera/serie${qs}`, { method: metodo, headers: tok ? { Authorization: `Bearer ${tok}` } : {} }), env);
  return { pedir, iol, almacen, env, worker };
}

// Una barra de IOL: solo los campos que usa el Worker, más el resto con el mismo nombre que devuelve IOL.
const barra = (fecha, hora, ultimoPrecio) => ({ ultimoPrecio, fechaHora: `${fecha}T${hora}`, apertura: 1, maximo: 2, minimo: 1, volumenNominal: 10 });

test('200: forma de la respuesta, puntos ascendentes, un punto por día (el último) y sin duplicados', async () => {
  const w = armar();
  const [d1, d2, d3, d4] = [hace(10), hace(9), hace(8), hace(7)];
  // Desordenada a propósito: un día con dos barras (gana la de hora más tarde), una con precio 0 y una de fecha futura.
  w.iol.serie = [
    barra(d3, '17:00:00', 130.5), barra(d1, '17:00:00', 100.25), barra(d2, '11:00:00', 110), barra(d2, '17:00:00', 111.75),
    barra(d4, '17:00:00', 0), barra(hace(-2), '17:00:00', 999),
  ];
  const res = await w.pedir(`?simbolo=abcd&desde=${d1}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://loustau45261470.github.io');
  const j = await res.json();
  assert.deepEqual(Object.keys(j), ['simbolo', 'mercado', 'desde', 'hasta', 'fuente', 'ajuste', 'generado', 'puntos']);
  assert.equal(j.simbolo, 'ABCD');
  assert.equal(j.mercado, 'bCBA');
  assert.equal(j.desde, d1);
  assert.equal(j.hasta, hoyAr());
  assert.equal(j.fuente, 'IOL');
  assert.equal(j.ajuste, 'sinAjustar');
  assert.ok(!isNaN(Date.parse(j.generado)));
  assert.deepEqual(j.puntos, [{ fecha: d1, cierre: 100.25 }, { fecha: d2, cierre: 111.75 }, { fecha: d3, cierre: 130.5 }]);
  // Se pidió a IOL la serie sin ajustar del símbolo en mayúsculas, de bCBA, desde `desde`.
  assert.match(w.iol.urls[0], new RegExp(`/bCBA/Titulos/ABCD/Cotizacion/seriehistorica/${d1}/\\d{4}-\\d{2}-\\d{2}/sinAjustar$`));
});

test('400: símbolo o desde inválidos (y no se llama a IOL)', async () => {
  const w = armar();
  const ok = hace(5);
  const malos = [
    `?desde=${ok}`, `?simbolo=&desde=${ok}`, `?simbolo=AB-CD&desde=${ok}`, `?simbolo=AB%2FCD&desde=${ok}`, `?simbolo=${'A'.repeat(16)}&desde=${ok}`,
    '?simbolo=ABCD', '?simbolo=ABCD&desde=', '?simbolo=ABCD&desde=2025-13-01', '?simbolo=ABCD&desde=2025-02-30', '?simbolo=ABCD&desde=ayer',
    `?simbolo=ABCD&desde=${hace(-1)}`, `?simbolo=ABCD&desde=${hace(3660)}`,
  ];
  for (const qs of malos) {
    const res = await w.pedir(qs);
    assert.equal(res.status, 400, qs);
    const j = await res.json();
    assert.equal(j.error, 'bad_param', qs);
    assert.equal(typeof j.mensaje, 'string');
  }
  // Bordes válidos: hoy, un símbolo con punto y de 15 caracteres.
  w.iol.serie = [barra(hace(0), '17:00:00', 50)];
  assert.equal((await w.pedir(`?simbolo=BRK.B&desde=${hoyAr()}`)).status, 200);
  assert.equal((await w.pedir(`?simbolo=${'A'.repeat(15)}&desde=${hace(3640)}`)).status, 200);
  assert.equal(w.iol.series.length, 2);
});

test('404 sin_serie: IOL devuelve lista vacía, 404 o 400; 502 si IOL falla', async () => {
  const w = armar();
  const qs = `?simbolo=FCIX&desde=${hace(30)}`;
  w.iol.serie = [];
  let res = await w.pedir(qs);
  assert.equal(res.status, 404);
  let j404 = await res.json();
  assert.equal(j404.error, 'sin_serie');
  assert.equal(typeof j404.mensaje, 'string');
  w.iol.status = 404;
  res = await w.pedir(qs);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'sin_serie');
  w.iol.status = 400;
  assert.equal((await w.pedir(qs)).status, 404);
  w.iol.status = 500;
  res = await w.pedir(qs);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, 'iol_unavailable');
  assert.equal(w.almacen.size > 0, true); // solo el token; ninguna serie guardada
  assert.deepEqual([...w.almacen.keys()].filter(k => k.startsWith('serie:')), []);
});

test('auth denegada: sin token 401, token inválido 401, otro usuario 403; OPTIONS 204; método distinto 405; ninguna llamada a IOL', async () => {
  const w = armar();
  const qs = `?simbolo=ABCD&desde=${hace(30)}`;
  assert.equal((await w.pedir(qs, null)).status, 401);
  assert.equal((await w.pedir(qs, 'tok-basura')).status, 401);
  assert.equal((await w.pedir(qs, 'tok-otro')).status, 403);
  const op = await w.pedir(qs, null, 'OPTIONS');
  assert.equal(op.status, 204);
  assert.equal(op.headers.get('access-control-allow-origin'), 'https://loustau45261470.github.io');
  assert.equal((await w.pedir(qs, 'tok-owner', 'POST')).status, 405);
  assert.equal(w.iol.series.length, 0);
  assert.equal(w.iol.token, 0);
});

test('caché: la segunda llamada del mismo día sale del storage (IOL una sola vez); otro símbolo o desde sí consulta; un día nuevo purga lo viejo', async () => {
  const w = armar();
  const d = hace(20);
  w.iol.serie = [barra(d, '17:00:00', 10), barra(hace(19), '17:00:00', 11)];
  const r1 = await (await w.pedir(`?simbolo=ABCD&desde=${d}`)).json();
  const r2 = await w.pedir(`?simbolo=abcd&desde=${d}`); // mismo símbolo en minúsculas: misma clave
  assert.equal(w.iol.series.length, 1);
  assert.deepEqual(await r2.json(), r1);
  assert.equal(w.iol.token, 1);

  // Pedidos simultáneos idénticos comparten una sola consulta.
  const w2 = armar();
  w2.iol.serie = [barra(d, '17:00:00', 10)];
  await Promise.all([1, 2, 3].map(() => w2.pedir(`?simbolo=ABCD&desde=${d}`)));
  assert.equal(w2.iol.series.length, 1);

  await w.pedir(`?simbolo=EFGH&desde=${d}`);
  await w.pedir(`?simbolo=ABCD&desde=${hace(21)}`);
  assert.equal(w.iol.series.length, 3);

  // Entradas de otro día: se purgan al guardar la próxima serie nueva y las de hoy se conservan.
  w.almacen.set('serie:2000-01-01:ABCD:1999-01-01', '{}');
  await w.pedir(`?simbolo=IJKL&desde=${d}`);
  const claves = [...w.almacen.keys()].filter(k => k.startsWith('serie:'));
  assert.equal(claves.length, 4);
  assert.ok(claves.every(k => k.startsWith(`serie:${hoyAr()}:`)), claves.join(','));
});

test('/cartera sigue siendo exacto: /cartera/serie no cae en handleCartera y /cartera/otra no matchea', async () => {
  const w = armar();
  const res = await w.worker.fetch(new Request(`${ORIGEN}/cartera/otra`, { headers: { Authorization: 'Bearer tok-owner' } }), w.env);
  assert.equal(res.status, 404);
});
