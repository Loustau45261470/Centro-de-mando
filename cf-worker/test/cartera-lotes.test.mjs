// GET /cartera del Worker (src/index.js): `lotes` y `ppcConfianza` EN VIVO con /api/v2/operaciones (pila LIFO por símbolo).
// Sin red: el texto del Worker se evalúa en Node con fetch falso (IOL inventado), storage en memoria y env.CARTERA falso que
// enruta siempre a la misma instancia (mismo método que serie.test.mjs). Todos los números y símbolos son inventados.
// Correr: npm test  (node --test, sin dependencias nuevas)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
const ORIGEN = 'https://cdm-push-worker.test';
const OWNER = 'owner-uid';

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

  // `activos` = portafolio de IOL; `ops` = lista de /operaciones; `opsStatus` fuerza un HTTP de error en /operaciones.
  const iol = { token: 0, portafolio: 0, ops: 0, urls: [], activos: [], lista: [], opsStatus: 200 };
  const fetchFalso = async (url) => {
    const u = String(url);
    if (u.endsWith('/token')) { iol.token++; return new Response(JSON.stringify({ access_token: 'acc' }), { status: 200 }); }
    if (u.includes('/portafolio/')) { iol.portafolio++; return new Response(JSON.stringify({ activos: iol.activos }), { status: 200 }); }
    if (u.includes('/operaciones?')) {
      iol.ops++; iol.urls.push(u);
      if (iol.opsStatus !== 200) return new Response('{}', { status: iol.opsStatus });
      return new Response(JSON.stringify(iol.lista), { status: 200 });
    }
    throw new Error('fetch inesperado: ' + u);
  };
  const { worker, CarteraGate } = new Function('fetch', 'console', src)(fetchFalso, { error() {}, warn() {}, log() {} });
  const env = { OWNER_UID: OWNER, IOL_USER: 'u', IOL_PASS: 'p' };
  const gate = new CarteraGate({ storage }, env);
  env.CARTERA = { idFromName: (n) => n, get: () => ({ fetch: (url, init) => gate.fetch(new Request(url, init)) }) };
  const pedir = (qs = '') => worker.fetch(new Request(`${ORIGEN}/cartera${qs}`, { headers: { Authorization: 'Bearer tok-owner' } }), env);
  const ruta = (e, r) => worker.fetch(new Request(ORIGEN + r, { headers: { Authorization: 'Bearer tok-owner' } }), e);
  return { pedir, iol, almacen, env, ruta };
}

// Una posición del portafolio de IOL (solo los campos que usa el Worker).
const activo = (simbolo, cantidad, ultimoPrecio, { tipo = 'ACCIONES', valorizado = cantidad * ultimoPrecio } = {}) => ({
  titulo: { simbolo, descripcion: 'Papel inventado ' + simbolo, tipo }, cantidad, comprometido: 0, ultimoPrecio, variacionDiaria: 0.5,
  valorizado, ppc: ultimoPrecio, gananciaPorcentaje: 1, gananciaDinero: 2,
});
let _n = 0;
// Una operación de IOL. `fecha` va a fechaOrden y fechaOperada; el resto con el mismo nombre que devuelve IOL.
const op = (simbolo, tipo, fecha, cantidad, precio, extra = {}) => ({
  numero: 1000 + (++_n), tipo, estado: 'Terminada', simbolo, mercado: 'bCBA', moneda: 'peso_Argentino',
  fechaOrden: fecha + 'T10:00:00', fechaOperada: fecha + 'T10:00:01', cantidadOperada: cantidad, precioOperado: precio,
  montoOperado: cantidad * precio, ...extra,
});
const tenencia = (j, simbolo) => j.tenencias.find(t => t.simbolo === simbolo);
const vsHoy = (t) => (t.precio / t.lotes[0].precio - 1) * 100; // la misma cuenta que tenencias.js (columna «vs hoy»)

test('LIFO: compra, compra y venta parcial dejan los lotes exactos (del más reciente al más antiguo); una venta que cruza lotes sigue con el siguiente', async () => {
  const w = armar();
  w.iol.activos = [activo('ABCD', 12, 130), activo('EFGH', 7, 200)];
  w.iol.lista = [
    // Desordenadas a propósito: el orden lo da la fecha, no la posición en la lista.
    op('ABCD', 'Venta', '2026-03-10', 4, 125),
    op('ABCD', 'Compra', '2026-03-01', 10, 100),
    op('ABCD', 'Compra', '2026-03-05', 6, 120),
    op('EFGH', 'Compra', '2026-02-01', 10, 150),
    op('EFGH', 'Compra', '2026-02-02', 6, 160),
    op('EFGH', 'Venta', '2026-02-03', 9, 170), // consume los 6 más nuevos y 3 de los viejos
  ];
  const res = await w.pedir();
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.deepEqual(tenencia(j, 'ABCD').lotes, [{ fecha: '2026-03-05', cantidad: 2, precio: 120 }, { fecha: '2026-03-01', cantidad: 10, precio: 100 }]);
  assert.equal(tenencia(j, 'ABCD').ppcConfianza, 'alta');
  assert.deepEqual(tenencia(j, 'EFGH').lotes, [{ fecha: '2026-02-01', cantidad: 7, precio: 150 }]);
  assert.equal(tenencia(j, 'EFGH').ppcConfianza, 'alta');
  // Lo que ya salía de IOL no cambia.
  assert.equal(tenencia(j, 'ABCD').ppc, 130);
  assert.equal(tenencia(j, 'ABCD').rendimientoPct, 1);
  assert.equal(tenencia(j, 'ABCD').rendimientoMonto, 2);
  // Un solo pedido de operaciones, de todo el historial, terminadas y sin importar cuántos símbolos hay.
  assert.equal(w.iol.ops, 1);
  assert.match(w.iol.urls[0], /filtro\.estado=terminadas&filtro\.fechaDesde=2000-01-01&filtro\.fechaHasta=\d{4}-\d{2}-\d{2}&filtro\.pais=argentina$/);
});

test('dividendo en acciones: «Pago de Dividendos» con cantidad > 0 es un lote a precio 0; en efectivo (cantidad 0) y canceladas se ignoran', async () => {
  const w = armar();
  w.iol.activos = [activo('IJKL', 11, 80)];
  w.iol.lista = [
    op('IJKL', 'Compra', '2026-01-10', 10, 50),
    op('IJKL', 'Pago de Dividendos', '2026-02-20', 1, 0, { montoOperado: 0 }),
    op('IJKL', 'Pago de Dividendos', '2026-02-21', 0, 0, { cantidadOperada: 0, montoOperado: 15.5 }),
    op('IJKL', 'Compra', '2026-03-01', 99, 60, { estado: 'Cancelada' }),
    op('IJKL', 'Venta', '2026-03-02', 5, 90, { estado: 'Iniciada' }),
  ];
  const t = tenencia(await (await w.pedir()).json(), 'IJKL');
  assert.deepEqual(t.lotes, [{ fecha: '2026-02-20', cantidad: 1, precio: 0 }, { fecha: '2026-01-10', cantidad: 10, precio: 50 }]);
  assert.equal(t.ppcConfianza, 'alta');
});

test('confianza: venta sin compras o cantidad que no coincide → no se publican lotes en vivo (cae al snapshot); coincide dentro de max(0,5; 1 %) → alta', async () => {
  const w = armar();
  w.iol.activos = [activo('MNOP', 3, 10), activo('QRST', 20, 10), activo('UVWX', 100, 10), activo('YZAB', 100, 10), activo('CDEF', 2, 10)];
  w.iol.lista = [
    op('MNOP', 'Venta', '2026-01-05', 5, 9),                       // venta sin compras que la cubran
    op('QRST', 'Compra', '2026-01-05', 10, 9),                     // faltan 10 respecto de la posición real
    op('UVWX', 'Compra', '2026-01-05', 100.4, 9),                  // diferencia 0,4 < max(0,5; 1) → alta
    op('YZAB', 'Compra', '2026-01-05', 98.9, 9),                   // diferencia 1,1 ≥ 1 → aproximada
    op('CDEF', 'Compra', '2026-01-05', 2.4, 9),                    // diferencia 0,4 < 0,5 → alta
  ];
  const j = await (await w.pedir()).json();
  assert.ok(!('lotes' in tenencia(j, 'MNOP')) && !('ppcConfianza' in tenencia(j, 'MNOP')));   // aproximada: no se publica, el front usa el snapshot
  assert.ok(!('lotes' in tenencia(j, 'QRST')) && !('ppcConfianza' in tenencia(j, 'QRST')));   // aproximada: no se publica, el front usa el snapshot
  assert.equal(tenencia(j, 'UVWX').ppcConfianza, 'alta');
  assert.ok(!('lotes' in tenencia(j, 'YZAB')) && !('ppcConfianza' in tenencia(j, 'YZAB')));   // aproximada: no se publica, el front usa el snapshot
  assert.equal(tenencia(j, 'CDEF').ppcConfianza, 'alta');
});

test('un símbolo sin operaciones sale SIN lotes ni ppcConfianza (el front cae al snapshot, no a una lista vacía)', async () => {
  const w = armar();
  w.iol.activos = [activo('ABCD', 5, 10), activo('SINOPS', 5, 10)];
  w.iol.lista = [op('ABCD', 'Compra', '2026-01-05', 5, 9)];
  const j = await (await w.pedir()).json();
  assert.equal(tenencia(j, 'ABCD').lotes.length, 1);
  assert.ok(!('lotes' in tenencia(j, 'SINOPS')) && !('ppcConfianza' in tenencia(j, 'SINOPS')));
});

test('escala: «vs hoy» da el mismo % en una acción y en un bono, venga el precio de la cartera por unidad o cada 100 nominales', async () => {
  // Acción: 100 a 100 → hoy 105. Bono: 1000 nominales; IOL opera cada 100 (precioOperado 100, monto = 1000 × 100 / 100 = 1000).
  const bono = (extra) => op('BONO1', 'Compra', '2026-01-05', 1000, 100, { montoOperado: 1000, ...extra });
  const accion = () => op('ACC1', 'Compra', '2026-01-05', 100, 100);

  // Mundo A: la cartera trae el precio del bono POR UNIDAD (1,05; valorizado = 1000 × 1,05).
  let w = armar();
  w.iol.activos = [activo('ACC1', 100, 105), activo('BONO1', 1000, 1.05, { tipo: 'TitulosPublicos' })];
  w.iol.lista = [accion(), bono()];
  let j = await (await w.pedir()).json();
  assert.deepEqual(tenencia(j, 'BONO1').lotes, [{ fecha: '2026-01-05', cantidad: 1000, precio: 1 }]);
  assert.equal(tenencia(j, 'BONO1').lotes[0].cantidad, tenencia(j, 'BONO1').cantidad);
  assert.ok(Math.abs(vsHoy(tenencia(j, 'BONO1')) - 5) < 1e-9);
  assert.ok(Math.abs(vsHoy(tenencia(j, 'ACC1')) - 5) < 1e-9);
  assert.equal(tenencia(j, 'BONO1').ppcConfianza, 'alta');

  // Mundo B: la cartera trae el precio del bono CADA 100 (105; valorizado = 1000 × 105 / 100).
  w = armar();
  w.iol.activos = [activo('ACC1', 100, 105), activo('BONO1', 1000, 105, { tipo: 'TitulosPublicos', valorizado: 1050 })];
  w.iol.lista = [accion(), bono()];
  j = await (await w.pedir()).json();
  assert.deepEqual(tenencia(j, 'BONO1').lotes, [{ fecha: '2026-01-05', cantidad: 1000, precio: 100 }]);
  assert.ok(Math.abs(vsHoy(tenencia(j, 'BONO1')) - 5) < 1e-9);

  // Sin monto en la operación: decide el tipo de la posición (bono → cada 100) y da lo mismo.
  w = armar();
  w.iol.activos = [activo('BONO1', 1000, 1.05, { tipo: 'TitulosPublicos' })];
  w.iol.lista = [bono({ montoOperado: null })];
  j = await (await w.pedir()).json();
  assert.deepEqual(tenencia(j, 'BONO1').lotes, [{ fecha: '2026-01-05', cantidad: 1000, precio: 1 }]);
  assert.ok(Math.abs(vsHoy(tenencia(j, 'BONO1')) - 5) < 1e-9);
});

test('fail-soft: con las operaciones caídas /cartera responde 200 igual, sin lotes ni ppcConfianza, y reintenta pronto', async () => {
  const w = armar();
  w.iol.activos = [activo('ABCD', 10, 10)];
  w.iol.lista = [op('ABCD', 'Compra', '2026-01-05', 10, 9)];
  w.iol.opsStatus = 500;
  const res = await w.pedir();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-cartera-fuente'), 'iol');
  const j = await res.json();
  assert.equal(j.tenencias.length, 1);
  assert.equal(tenencia(j, 'ABCD').cantidad, 10);
  assert.equal(tenencia(j, 'ABCD').ppc, 10);
  assert.ok(!('lotes' in tenencia(j, 'ABCD')) && !('ppcConfianza' in tenencia(j, 'ABCD')));
  assert.equal(w.almacen.has('ops:meta'), false); // un fallo no deja nada en la caché de operaciones

  // Lista que no es una lista → también fail-soft.
  const w2 = armar();
  w2.iol.activos = [activo('ABCD', 10, 10)];
  w2.iol.lista = { mensaje: 'algo raro' };
  const r2 = await w2.pedir();
  assert.equal(r2.status, 200);
  assert.ok(!('lotes' in tenencia(await r2.json(), 'ABCD')));

  // «Actualizar» (?fresh=1) reintenta: con IOL ya sano aparecen los lotes.
  w.iol.opsStatus = 200;
  const j3 = await (await w.pedir('?fresh=1')).json();
  assert.equal(tenencia(j3, 'ABCD').lotes.length, 1);
});

test('caché: dos /cartera seguidos = un pedido de operaciones; con la cartera vencida se reusan las operaciones; ?fresh=1 las vuelve a pedir; 10 min las vence', async () => {
  const w = armar();
  w.iol.activos = [activo('ABCD', 10, 10)];
  w.iol.lista = [op('ABCD', 'Compra', '2026-01-05', 10, 9)];
  const j1 = await (await w.pedir()).json();
  const r2 = await w.pedir();
  assert.equal(r2.headers.get('x-cartera-fuente'), 'cache');
  assert.deepEqual(await r2.json(), j1);
  assert.equal(w.iol.ops, 1);
  assert.equal(w.iol.portafolio, 1);

  // La cartera (15 min) vence: IOL se consulta de nuevo, las operaciones (10 min) salen del storage.
  w.almacen.delete('portafolio');
  const j3 = await (await w.pedir()).json();
  assert.equal(w.iol.portafolio, 2);
  assert.equal(w.iol.ops, 1);
  assert.deepEqual(tenencia(j3, 'ABCD').lotes, tenencia(j1, 'ABCD').lotes);

  // Pasados 10 min las operaciones se piden otra vez.
  const meta = w.almacen.get('ops:meta');
  w.almacen.set('ops:meta', { ...meta, at: Date.now() - 11 * 60 * 1000 });
  w.almacen.delete('portafolio');
  await w.pedir();
  assert.equal(w.iol.ops, 2);

  // ?fresh=1 (sin el freno de 30 s activo) salta ambas cachés; con el freno activo responde lo cacheado.
  w.iol.lista = [op('ABCD', 'Compra', '2026-01-05', 10, 9), op('ABCD', 'Compra', '2026-02-05', 1, 9)];
  w.iol.activos = [activo('ABCD', 11, 10)];   // la cartera ya refleja la compra nueva: los lotes cuadran
  const rf = await w.pedir('?fresh=1');
  assert.equal(rf.headers.get('x-cartera-fuente'), 'iol');
  assert.equal(w.iol.ops, 3);
  assert.equal(tenencia(await rf.json(), 'ABCD').lotes.length, 2);
  const rf2 = await w.pedir('?fresh=1');
  assert.equal(rf2.headers.get('x-cartera-fuente'), 'cache');
  assert.equal(w.iol.ops, 3);
});

test('caché con historial largo: más de un trozo de filas se guarda y se lee completo', async () => {
  const w = armar();
  const dia = (i) => new Date(Date.UTC(2024, 0, 1) + i * 86400000).toISOString().slice(0, 10);
  w.iol.activos = [activo('ABCD', 850, 10)];
  w.iol.lista = Array.from({ length: 850 }, (_, i) => op('ABCD', 'Compra', dia(i), 1, 5 + i));
  const j1 = await (await w.pedir()).json();
  assert.equal(tenencia(j1, 'ABCD').lotes.length, 850);
  assert.equal(tenencia(j1, 'ABCD').ppcConfianza, 'alta');
  assert.equal(w.almacen.get('ops:meta').n, 3);
  w.almacen.delete('portafolio');
  const j2 = await (await w.pedir()).json();
  assert.equal(w.iol.ops, 1);
  assert.deepEqual(tenencia(j2, 'ABCD').lotes, tenencia(j1, 'ABCD').lotes);
});

test('sin posiciones: la lista vacía de IOL sale con la prueba; una respuesta sin lista es una falla, no una cartera vacía', async () => {
  const w = armar();
  const vacia = await w.pedir(), j = await vacia.json();
  assert.equal(vacia.status, 200); assert.deepEqual(j.tenencias, []); assert.equal(j.portafolioOk, true);
  for (const rara of [undefined, null, {}]) {
    const x = armar(); x.iol.activos = rara;
    const r = await x.pedir();
    assert.equal(r.status, 502); assert.equal(x.almacen.has('portafolio'), false);
  }
});

test('/rendimiento/operaciones: una respuesta de IOL que no es lista da 502 y no se guarda; una lista vacía de verdad sale bien', async () => {
  const { iol, env, ruta } = armar();
  const pedirOps = () => ruta(env, '/rendimiento/operaciones?desde=2026-11-04');
  for (const rara of [{}, null, { mensaje: 'x' }]) {
    iol.lista = rara;
    const r = await pedirOps();
    assert.equal(r.status, 502);
    assert.equal((await r.json()).operaciones, undefined);
  }
  iol.lista = [];
  const r = await pedirOps();
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).operaciones, []);
});
