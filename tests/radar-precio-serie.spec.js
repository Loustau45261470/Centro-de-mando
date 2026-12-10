// Radar v3 (ticket D1) — serie de precios (precio-<T>.json) y tasa a 10 años (tasa-10a.json) del job radar-datos.js.
// Todo con datos INVENTADOS y Yahoo/SEC/disco falsos: ningún pedido de red real.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const Datos = require(path.join(__dirname, '..', 'tools', 'radar-job', 'radar-datos.js'));
const Calc = require(path.join(__dirname, '..', 'radar-calc.js'));

const HOY = '2026-11-05';
const d = s => new Date(s + 'T00:00:00.000Z');

// Días hábiles inventados entre dos fechas ISO (lunes a viernes); close = f(índice).
function dias(desde, hasta, f) {
  const out = []; let t = Date.parse(desde + 'T00:00:00Z'); const fin = Date.parse(hasta + 'T00:00:00Z'); let i = 0;
  for (; t <= fin; t += 86400000) { const dow = new Date(t).getUTCDay(); if (dow === 0 || dow === 6) continue; const fecha = new Date(t).toISOString().slice(0, 10); out.push({ fecha, high: f(i) + 1, close: f(i) }); i++; }
  return out;
}
const resumenMin = (precio, fecha = HOY, moneda = 'USD') => ({ price: { regularMarketPrice: precio, regularMarketTime: d(fecha), currency: moneda, longName: 'Acme Test Corp' } });

// Entorno: dos empresas inventadas, Yahoo y SEC falsos (la SEC siempre cae: solo importa Yahoo para esta serie), disco en un Map.
function entorno({ archivos = [], precios, resumen, config } = {}) {
  const fs = new Map(archivos);
  const pedidos = { precios: [], resumen: [] };
  const cfg = config || { v: 1, empresas: [{ ticker: 'ACME', nombre: 'Acme', financiera: false, cotiza_desde: null }, { ticker: 'NUBO', nombre: 'Nubo', financiera: false, cotiza_desde: '2021-12-09' }] };
  const base = {
    resumen: async t => { pedidos.resumen.push(t); return (resumen || (() => resumenMin(120)))(t); },
    precios: async t => { pedidos.precios.push(t); return (precios || defecto)(t); },
    trimestralesYahoo: async () => [],
  };
  const sinSec = async () => ({ status: 404, json: null });
  return { fs, pedidos, base, args: { config: cfg, yahoo: base, fetchJson: sinSec, leer: n => (fs.has(n) ? fs.get(n) : null), escribir: (n, t) => fs.set(n, t), hoy: HOY, pausaYahooMs: 0, pausaSecMs: 0, log: () => {} } };
}
// Por defecto: ACME desde fines de 2009 hasta hoy con último cierre 120; el índice del bono con valores en % (último 4,25).
function defecto(t) {
  if (t === '^TNX') return { precios: dias('2014-01-01', HOY, i => 3 + (i % 100) / 80).slice(0, -1).concat([{ fecha: HOY, high: 4.3, close: 4.25 }]), splits: [] };
  const serie = dias('2009-12-28', HOY, i => 50 + (i % 500) / 10);
  serie[serie.length - 1] = { fecha: HOY, high: 121, close: 120 };
  return { precios: serie, splits: [] };
}

test.describe('radar v3 (D1): precio-<T>.json', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'job con IO falsa: una sola vez'); });

  test('forma del contrato: v, ticker, generado, moneda, ajuste "splits", desde y cierres ordenados; el último cierre es el precio de mercado del día', async () => {
    const e = entorno();
    const r = await Datos.procesar(e.args);
    expect(r.precio).toEqual({ ACME: 'ok', NUBO: 'ok' });
    const p = JSON.parse(e.fs.get('precio-ACME.json'));
    expect(Object.keys(p)).toEqual(['v', 'ticker', 'generado', 'moneda', 'ajuste', 'desde', 'cierres']);
    expect(p).toMatchObject({ v: 1, ticker: 'ACME', generado: HOY, moneda: 'USD', ajuste: 'splits' });
    expect(p.desde).toBe(p.cierres[0][0]);
    expect(p.cierres.at(-1)).toEqual([HOY, 120]);
    const m = JSON.parse(e.fs.get('mercado-ACME.json'));
    expect(p.cierres.at(-1)[1]).toBe(m.precio.valor);
    const fechas = p.cierres.map(c => c[0]);
    expect([...fechas].sort()).toEqual(fechas);
    expect(new Set(fechas).size).toBe(fechas.length);
    for (const [f, v] of p.cierres) { expect(f).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(typeof v).toBe('number'); expect(v).toBeGreaterThan(0); }
  });

  test('desde = max(2010-01-01, cotiza_desde, primer cierre): lo anterior a 2010 no entra y la empresa nueva arranca en su salida a bolsa', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const acme = JSON.parse(e.fs.get('precio-ACME.json'));
    expect(acme.desde).toBe('2010-01-01');               // 2010-01-01 cae viernes: en la serie inventada es hábil y es el primer día ≥ piso
    expect(acme.cierres.some(c => c[0] < '2010-01-01')).toBe(false);
    const nubo = JSON.parse(e.fs.get('precio-NUBO.json'));
    expect(nubo.desde).toBe('2021-12-09');               // cotiza_desde de la config (jueves, hábil)
    expect(nubo.cierres.some(c => c[0] < '2021-12-09')).toBe(false);
    // si el primer cierre real es posterior al piso, manda el primer cierre
    const tarde = entorno({ precios: () => ({ precios: dias('2015-03-10', HOY, i => 10 + i % 7).slice(0, -1).concat([{ fecha: HOY, high: 121, close: 120 }]), splits: [] }) });
    await Datos.procesar(tarde.args);
    expect(JSON.parse(tarde.fs.get('precio-ACME.json')).desde).toBe('2015-03-10');
  });

  test('descarta nulls, ceros, negativos y fechas malas; deja un cierre por día aunque Yahoo repita el día y ordena de más viejo a más nuevo', () => {
    const crudos = [
      { fecha: '2024-01-03', close: 12.5 }, { fecha: '2024-01-02', close: 12 }, { fecha: '2024-01-04', close: null }, { fecha: '2024-01-05', close: 0 },
      { fecha: '2024-01-08', close: -3 }, { fecha: 'mañana', close: 9 }, { fecha: '2024-01-03', close: 12.75 }, { fecha: '2024-01-09', close: NaN }, { fecha: '2024-01-10', close: 13.123456789 },
    ];
    const r = Datos.construirPrecio({ ticker: 'ACME', hist: { precios: crudos }, mercado: null, cotizaDesde: null, hoy: HOY, moneda: 'USD' });
    expect(r.nuevo.cierres).toEqual([['2024-01-02', 12], ['2024-01-03', 12.75], ['2024-01-10', 13.1235]]);
    expect(Datos.construirPrecio({ ticker: 'ACME', hist: { precios: [{ fecha: '2024-01-04', close: null }] }, mercado: null, hoy: HOY }).error).toContain('sin cierres');
    expect(Datos.construirPrecio({ ticker: 'ACME', hist: { precios: [] }, mercado: null, hoy: HOY }).error).toBe('Yahoo sin precios');
  });

  test('el close de Yahoo (ya ajustado por splits) se guarda tal cual: un split 4:1 no deja un salto en la serie', async () => {
    const serie = dias('2020-01-01', HOY, i => 100 + i * 0.01);
    serie[serie.length - 1] = { fecha: HOY, high: 121, close: 120 };
    const e = entorno({ precios: () => ({ precios: serie, splits: [{ fecha: '2022-06-06', factor: 4 }] }) });
    await Datos.procesar(e.args);
    const c = JSON.parse(e.fs.get('precio-ACME.json')).cierres;
    const saltos = c.slice(1).map((x, i) => Math.abs(x[1] / c[i][1] - 1)).filter(x => x > 0.5);
    expect(saltos).toEqual([]);                               // sin saltos mayores a 50 % de un día al otro
    expect(c.find(x => x[0] === '2022-06-06')[1]).toBeCloseTo(serie.find(x => x.fecha === '2022-06-06').close, 4);
  });

  test('serialización: un par por línea (diff chico en git) y sigue siendo JSON válido', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const txt = e.fs.get('precio-ACME.json');
    const p = JSON.parse(txt);
    const lineas = txt.split('\n');
    expect(lineas.filter(l => /^  \["\d{4}-\d{2}-\d{2}",[\d.]+\],?$/.test(l))).toHaveLength(p.cierres.length);
    expect(lineas[0]).toBe('{');
    expect(txt.endsWith('\n]\n}\n') || txt.endsWith(' ]\n}\n')).toBe(true);
    // la marca de stale también conserva el formato
    const conMarca = Datos.jsonConCierres({ ...p, stale_since: HOY, ultimo_error: 'x' });
    expect(JSON.parse(conMarca)).toEqual({ ...p, stale_since: HOY, ultimo_error: 'x' });
  });

  test('no se reescribe si no cambió: ni la segunda corrida del día ni otro día con los mismos cierres', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const antes = e.fs.get('precio-ACME.json');
    const r2 = await Datos.procesar(e.args);
    expect(r2.precio).toEqual({ ACME: 'sin_cambios', NUBO: 'sin_cambios' });
    const r3 = await Datos.procesar(Object.assign({}, e.args, { hoy: '2026-11-06' }));
    expect(r3.precio).toEqual({ ACME: 'sin_cambios', NUBO: 'sin_cambios' });
    expect(e.fs.get('precio-ACME.json')).toBe(antes);          // ni un byte distinto (el `generado` no cuenta)
  });

  test('un cierre nuevo sí reescribe y suma una sola línea', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const antes = JSON.parse(e.fs.get('precio-ACME.json')).cierres.length;
    const sig = e.base.precios;
    const yahoo = Object.assign({}, e.base, { precios: async t => { const h = await sig(t); if (t === 'ACME') h.precios.push({ fecha: '2026-11-06', high: 123, close: 122 }); return h; }, resumen: async () => resumenMin(122, '2026-11-06') });
    const r = await Datos.procesar(Object.assign({}, e.args, { yahoo, hoy: '2026-11-06' }));
    expect(r.precio.ACME).toBe('ok');
    const p = JSON.parse(e.fs.get('precio-ACME.json'));
    expect(p.cierres).toHaveLength(antes + 1);
    expect(p.cierres.at(-1)).toEqual(['2026-11-06', 122]);
  });

  test('Yahoo caído: se conserva el archivo anterior con stale_since (la primera falla) y ultimo_error; al volver, la marca desaparece', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const bueno = JSON.parse(e.fs.get('precio-ACME.json'));
    const caido = Object.assign({}, e.base, { precios: async () => { throw new Error('429 Too Many Requests'); } });
    const r = await Datos.procesar(Object.assign({}, e.args, { yahoo: caido, hoy: '2026-11-06' }));
    expect(r.precio.ACME).toBe('stale');
    await Datos.procesar(Object.assign({}, e.args, { yahoo: caido, hoy: '2026-11-07' }));
    const ahora = JSON.parse(e.fs.get('precio-ACME.json'));
    expect(ahora.stale_since).toBe('2026-11-06');
    expect(ahora.ultimo_error).toContain('429');
    const { stale_since, ultimo_error, ...resto } = ahora;
    expect(resto).toEqual(bueno);
    await Datos.procesar(Object.assign({}, e.args, { hoy: '2026-11-09' }));
    expect(JSON.parse(e.fs.get('precio-ACME.json')).stale_since).toBeUndefined();
  });

  test('sin archivo previo y sin datos: no crea archivos vacíos', async () => {
    const e = entorno({ precios: () => { throw new Error('x'); }, resumen: () => { throw new Error('x'); } });
    const r = await Datos.procesar(e.args);
    expect(r.precio).toEqual({ ACME: 'vacio', NUBO: 'vacio' });
    expect(r.tasa).toBe('vacio');
    expect([...e.fs.keys()]).toEqual([]);
  });

  test('un historial más corto que el guardado (Yahoo devolvió menos años) no pisa el archivo bueno', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const antes = JSON.parse(e.fs.get('precio-ACME.json'));
    const corto = Object.assign({}, e.base, { precios: async t => (t === 'ACME' ? { precios: dias('2025-01-01', HOY, i => 50 + i % 9).slice(0, -1).concat([{ fecha: HOY, high: 121, close: 120 }]), splits: [] } : defecto(t)) });
    const r = await Datos.procesar(Object.assign({}, e.args, { yahoo: corto, hoy: '2026-11-06' }));
    expect(r.precio.ACME).toBe('stale');
    expect(JSON.parse(e.fs.get('precio-ACME.json')).cierres).toEqual(antes.cierres);
  });

  test('si el último cierre no coincide con el precio de mercado del mismo día (más de 0,5 %), no se publica la serie nueva', async () => {
    const e = entorno({ resumen: () => resumenMin(130) });      // la serie termina en 120 el mismo día
    const r = await Datos.procesar(e.args);
    expect(r.precio).toEqual({ ACME: 'vacio', NUBO: 'vacio' });
    expect(e.fs.has('precio-ACME.json')).toBe(false);
    const tol = entorno({ resumen: () => resumenMin(120.4) });  // 0,33 %: dentro de la tolerancia
    expect((await Datos.procesar(tol.args)).precio.ACME).toBe('ok');
    const otroDia = entorno({ resumen: () => resumenMin(130, '2026-11-06') });   // el precio es de un día posterior: puede faltar ese día en la serie
    expect((await Datos.procesar(otroDia.args)).precio.ACME).toBe('ok');
  });

  test('sin pedidos nuevos a Yahoo para las empresas: precios() una sola vez por empresa y resumen() una por empresa; el único pedido extra es ^TNX', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    expect(e.pedidos.precios.filter(t => t === 'ACME')).toHaveLength(1);
    expect(e.pedidos.precios.filter(t => t === 'NUBO')).toHaveLength(1);
    expect(e.pedidos.precios.filter(t => t === '^TNX')).toHaveLength(1);
    expect(e.pedidos.precios).toHaveLength(3);
    expect(e.pedidos.resumen).toEqual(['ACME', 'NUBO']);
  });

  test('--solo mercado no toca las series; --solo historia sí; sin ticker real en el código del job', async () => {
    const m = entorno();
    const r = await Datos.procesar(Object.assign({}, m.args, { solo: 'mercado' }));
    expect(r.precio).toBeUndefined(); expect(r.tasa).toBeUndefined();
    expect([...m.fs.keys()].some(k => k.startsWith('precio-') || k === 'tasa-10a.json')).toBe(false);
    const h = entorno();
    const r2 = await Datos.procesar(Object.assign({}, h.args, { solo: 'historia' }));
    expect(r2.precio).toEqual({ ACME: 'ok', NUBO: 'ok' });
    expect(JSON.parse(h.fs.get('precio-ACME.json')).moneda).toBeNull();   // sin resumen y sin archivo previo la moneda no se inventa
    expect(Calc.normalizarTicker('acme')).toBe('ACME');
  });
});

test.describe('radar v3 (D1): tasa-10a.json (^TNX)', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'job con IO falsa: una sola vez'); });

  test('forma del contrato: v, simbolo "^TNX", unidad "%", desde y cierres en %; solo los últimos 10 años; último valor entre 0 y 20', async () => {
    const e = entorno();
    const r = await Datos.procesar(e.args);
    expect(r.tasa).toBe('ok');
    const t = JSON.parse(e.fs.get('tasa-10a.json'));
    expect(Object.keys(t)).toEqual(['v', 'simbolo', 'generado', 'unidad', 'desde', 'cierres']);
    expect(t).toMatchObject({ v: 1, simbolo: '^TNX', generado: HOY, unidad: '%' });
    expect(t.escala_original).toBeUndefined();
    expect(t.cierres.at(-1)).toEqual([HOY, 4.25]);
    expect(t.cierres.at(-1)[1]).toBeGreaterThan(0); expect(t.cierres.at(-1)[1]).toBeLessThan(20);
    expect(t.desde).toBe(t.cierres[0][0]);
    expect(t.desde >= '2016-11-05').toBe(true);                   // el pedido arrancó en 2014: se recorta a 10 años
    expect(t.cierres.some(c => c[0] < '2016-11-05')).toBe(false);
    expect(e.fs.get('tasa-10a.json').split('\n').filter(l => /^  \["/.test(l))).toHaveLength(t.cierres.length);
  });

  test('si Yahoo la entrega ×10 (42,5 en vez de 4,25) se divide por 10 y se anota escala_original: 10', () => {
    const x10 = { precios: [{ fecha: '2026-11-03', close: 41.2 }, { fecha: '2026-11-04', close: 42.1 }, { fecha: '2026-11-05', close: 42.5 }] };
    const r = Datos.construirTasa({ hist: x10, hoy: HOY });
    expect(r.nuevo.escala_original).toBe(10);
    expect(r.nuevo.cierres).toEqual([['2026-11-03', 4.12], ['2026-11-04', 4.21], ['2026-11-05', 4.25]]);
    const normal = Datos.construirTasa({ hist: { precios: [{ fecha: '2026-11-05', close: 4.25 }] }, hoy: HOY });
    expect(normal.nuevo.escala_original).toBeUndefined();
  });

  test('un valor que no es una tasa (negativo, cero o fuera de 0–20 % aun dividido) se descarta con motivo y no pisa lo anterior', async () => {
    for (const ultimo of [250, 1200, -4.2, 0]) {
      const r = Datos.construirTasa({ hist: { precios: [{ fecha: HOY, close: ultimo }] }, hoy: HOY });
      expect(r.nuevo).toBeUndefined();
      expect(r.error).toBeTruthy();
    }
    expect(Datos.construirTasa({ hist: { precios: [{ fecha: HOY, close: 250 }] }, hoy: HOY }).error).toContain('no parece un rendimiento');
    const e = entorno();
    await Datos.procesar(e.args);
    const bueno = JSON.parse(e.fs.get('tasa-10a.json'));
    const loco = Object.assign({}, e.base, { precios: async t => (t === '^TNX' ? { precios: [{ fecha: '2026-11-06', high: 999, close: 999 }], splits: [] } : defecto(t)) });
    const r = await Datos.procesar(Object.assign({}, e.args, { yahoo: loco, hoy: '2026-11-06' }));
    expect(r.tasa).toBe('stale');
    const { stale_since, ultimo_error, ...resto } = JSON.parse(e.fs.get('tasa-10a.json'));
    expect(stale_since).toBe('2026-11-06'); expect(ultimo_error).toContain('no parece un rendimiento');
    expect(resto).toEqual(bueno);
  });

  test('Yahoo cae solo para ^TNX: la tasa anterior se conserva con stale_since y las series de precio de las empresas se actualizan igual', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const tasaAntes = JSON.parse(e.fs.get('tasa-10a.json'));
    const caeTnx = Object.assign({}, e.base, { precios: async t => { if (t === '^TNX') throw new Error('Yahoo 503'); return defecto(t); } });
    const r = await Datos.procesar(Object.assign({}, e.args, { yahoo: caeTnx, hoy: '2026-11-06' }));
    expect(r.tasa).toBe('stale');
    expect(r.precio).toEqual({ ACME: 'sin_cambios', NUBO: 'sin_cambios' });
    const ahora = JSON.parse(e.fs.get('tasa-10a.json'));
    expect(ahora.stale_since).toBe('2026-11-06'); expect(ahora.ultimo_error).toContain('503');
    expect(ahora.cierres).toEqual(tasaAntes.cierres);
    await Datos.procesar(Object.assign({}, e.args, { hoy: '2026-11-09' }));
    expect(JSON.parse(e.fs.get('tasa-10a.json')).stale_since).toBeUndefined();
  });

  test('no se reescribe si no cambió; con --tickers no se pide ^TNX; la tasa caída no tira el resumen del job', async () => {
    const e = entorno();
    await Datos.procesar(e.args);
    const antes = e.fs.get('tasa-10a.json');
    expect((await Datos.procesar(Object.assign({}, e.args, { hoy: '2026-11-06' }))).tasa).toBe('sin_cambios');
    expect(e.fs.get('tasa-10a.json')).toBe(antes);
    const t = entorno();
    const r = await Datos.procesar(Object.assign({}, t.args, { tickers: ['NUBO'] }));
    expect(r.tasa).toBeUndefined();
    expect(t.pedidos.precios).toEqual(['NUBO']);
    expect(t.fs.has('tasa-10a.json')).toBe(false);
    expect([...t.fs.keys()].sort()).toEqual(['mercado-NUBO.json', 'precio-NUBO.json']);
  });
});
