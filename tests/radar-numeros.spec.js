// Radar A v3 · ticket C5a — series de Números (Resultados y Flujo de caja) de radar-numeros.js, en Node, con datos INVENTADOS de tests/fixtures/radar-a.js.
// Cubre: ventanas q/a/ttm y rótulos, capex negativo, razón de sumas (no promedio de razones), faltantes = null, «datos desde», banco, EPS ajustada,
// crecimiento, n/s con utilidad ≤ 0 y kStats (vs año anterior, CAGR, «pts», «sin dato comparable», sentido).
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const N = require(path.join(__dirname, '..', 'radar-numeros.js'));
const F = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro: una sola vez'); });

const clon = o => JSON.parse(JSON.stringify(o));
const suma = a => a.reduce((x, y) => x + y, 0);
const ult = a => a[a.length - 1];
const kp = T => ({ emp: F.config().empresas.find(e => e.ticker === T), kpis: F.kpis(T), manual: F.manual(), mercado: F.mercado(T) });
const H = {}; const hist = T => (H[T] = H[T] || F.historia(T));
const filas = T => hist(T).trimestres;
const en = (T, anio) => filas(T).filter(t => t.fin.startsWith(String(anio)));
const IDS = ['ven', 'crec', 'crecq', 'crecmc', 'ub', 'mb', 'mop', 'mn', 'ni', 'eps', 'gap', 'sbc', 'mfcf', 'ocf', 'capex', 'fcf', 'capocf', 'capv', 'fcfni', 'fcfsbc', 'dnac', 'rec', 'div', 'acc'];

test('API: serie, kStats y catálogo con los ids de Resultados y Flujo de caja', () => {
  expect(typeof N.serie).toBe('function'); expect(typeof N.kStats).toBe('function');
  for (const id of IDS) { const c = N.CATALOGO[id]; expect(c, id).toBeTruthy(); expect(c.id).toBe(id); expect([1, -1]).toContain(c.bueno); expect(typeof c.nombre).toBe('string'); expect(Array.isArray(c.sub)).toBe(true); }
  expect(N.CATALOGO.ven.unidad).toBe('B'); expect(N.CATALOGO.mb.unidad).toBe('%'); expect(N.CATALOGO.fcfni.unidad).toBe('x'); expect(N.CATALOGO.eps.unidad).toBe('u'); expect(N.CATALOGO.acc.unidad).toBe('n');
  expect(N.CATALOGO.capex.sub).toEqual(['cf']); expect(N.CATALOGO.ven.sub).toEqual(['ese', 'res']);
});

test('trimestral: 13 trimestres, rótulos «3T 26», metadatos con fecha de cierre y valores = el campo del trimestre', () => {
  const s = N.serie(hist('KAEL'), 'ven', 'q', kp('KAEL')), f = filas('KAEL').slice(-13);
  expect(s.id).toBe('ven'); expect(s.labs.length).toBe(13); expect(s.labs[0]).toBe('3T 23'); expect(ult(s.labs)).toBe('3T 26');
  expect(s.vals.length).toBe(1); expect(s.vals[0]).toEqual(f.map(t => t.ingresos)); expect(s.names).toEqual(['Ventas']);
  expect(s.meta.length).toBe(13); expect(ult(s.meta)).toEqual({ t: 'Trimestre 3 del año fiscal 2026', c: '30 sep 2026', fin: '2026-09-30' });
  expect(s.unidad).toBe('B'); expect(typeof s.fuente).toBe('string'); expect(s.fuente.length).toBeGreaterThan(0); expect(s.pend).toBeUndefined(); expect(s.desde).toBeUndefined();
});

test('anual: 5 ejercicios completos (4 trimestres del mismo año), el año en curso no entra', () => {
  const s = N.serie(hist('KAEL'), 'ven', 'a', kp('KAEL'));
  expect(s.labs).toEqual(['2021', '2022', '2023', '2024', '2025']);
  expect(ult(s.vals[0])).toBe(suma(en('KAEL', 2025).map(t => t.ingresos)));
  expect(s.vals[0][0]).toBe(suma(en('KAEL', 2021).map(t => t.ingresos)));
  expect(ult(s.meta)).toEqual({ t: 'Ejercicio 2025', c: '31 dic 2025', fin: '2025-12-31' });
  const ni = N.serie(hist('KAEL'), 'ni', 'a', kp('KAEL'));
  expect(ni.vals[0][4]).toBe(suma(en('KAEL', 2025).map(t => t.utilidad_neta)));
});

test('12 meses móviles: 10 ventanas, rótulo «12M 3T 26», cada una = suma de 4 trimestres', () => {
  const s = N.serie(hist('KAEL'), 'ocf', 'ttm', kp('KAEL')), f = filas('KAEL');
  expect(s.labs.length).toBe(10); expect(s.labs[0]).toBe('12M 2T 24'); expect(ult(s.labs)).toBe('12M 3T 26');
  expect(ult(s.vals[0])).toBe(suma(f.slice(-4).map(t => t.cfo)));
  expect(s.vals[0][0]).toBe(suma(f.slice(-13, -9).map(t => t.cfo)));
  expect(ult(s.meta)).toEqual({ t: '12 meses al 3T 26', c: '30 sep 2026', fin: '2026-09-30' });
});

test('capex se muestra NEGATIVO (inversión) en las tres periodicidades; «Depreciación vs capex» compara en positivo', () => {
  const f = filas('KAEL');
  const q = N.serie(hist('KAEL'), 'capex', 'q', kp('KAEL'));
  expect(q.vals[0]).toEqual(f.slice(-13).map(t => 0 - t.capex)); expect(q.vals[0].every(v => v < 0)).toBe(true);
  expect(ult(N.serie(hist('KAEL'), 'capex', 'ttm', kp('KAEL')).vals[0])).toBe(0 - suma(f.slice(-4).map(t => t.capex)));
  expect(ult(N.serie(hist('KAEL'), 'capex', 'a', kp('KAEL')).vals[0])).toBe(0 - suma(en('KAEL', 2025).map(t => t.capex)));
  const d = N.serie(hist('KAEL'), 'dnac', 'ttm', kp('KAEL'));
  expect(d.names).toEqual(['Capex', 'Depreciación']); expect(d.vals.length).toBe(2);
  expect(ult(d.vals[0])).toBe(suma(f.slice(-4).map(t => t.capex))); expect(ult(d.vals[1])).toBe(suma(f.slice(-4).map(t => t.da)));
});

test('el margen en 12 meses y anual es SUMA / SUMA, no el promedio de los márgenes trimestrales', () => {
  const f = filas('KAEL'), u = f.slice(-4);
  const m = N.serie(hist('KAEL'), 'mop', 'ttm', kp('KAEL')), esperado = suma(u.map(t => t.utilidad_operativa)) / suma(u.map(t => t.ingresos)) * 100;
  expect(ult(m.vals[0])).toBeCloseTo(esperado, 9);
  const promedio = suma(u.map(t => t.utilidad_operativa / t.ingresos * 100)) / 4;
  expect(Math.abs(ult(m.vals[0]) - promedio)).toBeGreaterThan(1e-6);
  const a = N.serie(hist('KAEL'), 'mn', 'a', kp('KAEL')), y = en('KAEL', 2025);
  expect(ult(a.vals[0])).toBeCloseTo(suma(y.map(t => t.utilidad_neta)) / suma(y.map(t => t.ingresos)) * 100, 9);
  const q = N.serie(hist('KAEL'), 'mb', 'q', kp('KAEL')), l = ult(f);
  expect(ult(q.vals[0])).toBeCloseTo((l.ingresos - l.costo_ventas) / l.ingresos * 100, 9);
  const g = N.serie(hist('KAEL'), 'sbc', 'ttm', kp('KAEL'));
  expect(ult(g.vals[0])).toBeCloseTo(suma(u.map(t => t.sbc)) / suma(u.map(t => t.ingresos)) * 100, 9);
  expect(ult(N.serie(hist('KAEL'), 'mfcf', 'ttm', kp('KAEL')).vals[0])).toBeCloseTo(suma(u.map(t => t.fcf)) / suma(u.map(t => t.ingresos)) * 100, 9);
});

test('otras fórmulas del catálogo (ub, capex/ocf, capex/ingresos, fcf neto de SBC, recompras, dividendos, acciones)', () => {
  const f = filas('KAEL'), u = f.slice(-4), L = ult(f), c = kp('KAEL');
  expect(ult(N.serie(hist('KAEL'), 'ub', 'ttm', c).vals[0])).toBe(suma(u.map(t => t.ingresos - t.costo_ventas)));
  expect(ult(N.serie(hist('KAEL'), 'capocf', 'ttm', c).vals[0])).toBeCloseTo(suma(u.map(t => t.capex)) / suma(u.map(t => t.cfo)) * 100, 9);
  expect(ult(N.serie(hist('KAEL'), 'capv', 'q', c).vals[0])).toBeCloseTo(L.capex / L.ingresos * 100, 9);
  expect(ult(N.serie(hist('KAEL'), 'fcf', 'ttm', c).vals[0])).toBe(suma(u.map(t => t.fcf)));
  expect(ult(N.serie(hist('KAEL'), 'fcfsbc', 'ttm', c).vals[0])).toBe(suma(u.map(t => t.fcf - t.sbc)));
  expect(ult(N.serie(hist('KAEL'), 'rec', 'ttm', c).vals[0])).toBe(suma(u.map(t => t.recompras)));
  expect(ult(N.serie(hist('KAEL'), 'div', 'ttm', c).vals[0])).toBe(suma(u.map(t => t.dividendos)));
  expect(ult(N.serie(hist('KAEL'), 'fcfni', 'ttm', c).vals[0])).toBeCloseTo(suma(u.map(t => t.fcf)) / suma(u.map(t => t.utilidad_neta)), 9);
  expect(ult(N.serie(hist('KAEL'), 'ni', 'q', c).vals[0])).toBe(L.utilidad_neta);
  // «acciones» es un saldo (promedio diluido del trimestre): en 12 meses y anual toma el del último trimestre, no la suma
  const a = N.serie(hist('KAEL'), 'acc', 'ttm', c); expect(ult(a.vals[0])).toBe(L.acciones_diluidas);
  expect(ult(N.serie(hist('KAEL'), 'acc', 'a', c).vals[0])).toBe(en('KAEL', 2025)[3].acciones_diluidas);
  expect(a.fuente).toMatch(/promedio diluido/);
});

test('con menos de 5 períodos: menos barras y «desde» (VTRA, 9 trimestres; los 4 viejos vienen de Yahoo)', () => {
  const c = kp('VTRA');
  const q = N.serie(hist('VTRA'), 'ven', 'q', c);
  expect(q.labs.length).toBe(9); expect(q.vals[0].length).toBe(9); expect(q.meta.length).toBe(9); expect(q.desde).toBe('3T 24'); expect(q.labs[0]).toBe('3T 24');
  const t = N.serie(hist('VTRA'), 'ven', 'ttm', c);
  expect(t.labs.length).toBe(6); expect(t.desde).toBe('12M 2T 25');
  const a = N.serie(hist('VTRA'), 'ven', 'a', c);
  expect(a.labs).toEqual(['2025']); expect(a.desde).toBe('2025');
  expect(N.serie(hist('KAEL'), 'ven', 'q', kp('KAEL')).desde).toBeUndefined();
});

test('menos de un año de datos: anual y 12 meses quedan pendientes, trimestral sigue; sin historia no hay números', () => {
  const h = clon(hist('KAEL')); h.trimestres = h.trimestres.slice(-3);
  const q = N.serie(h, 'ven', 'q', kp('KAEL')); expect(q.labs.length).toBe(3); expect(q.desde).toBe('1T 26');
  const a = N.serie(h, 'ven', 'a', kp('KAEL')); expect(typeof a.pend).toBe('string'); expect(a.labs).toEqual([]);
  const t = N.serie(h, 'ven', 'ttm', kp('KAEL')); expect(typeof t.pend).toBe('string'); expect(t.labs).toEqual([]);
  for (const sinH of [null, undefined, {}, { trimestres: [] }]) { const s = N.serie(sinH, 'ven', 'q', {}); expect(typeof s.pend).toBe('string'); expect(s.labs).toEqual([]); expect(s.vals[0]).toEqual([]); }
});

test('faltante = null (nunca cero): un trimestre sin flujo operativo anula su barra y las ventanas que lo incluyen', () => {
  const h = clon(hist('KAEL')), f = h.trimestres, i = f.length - 3; f[i].cfo = null; f[i].fcf = null;
  const q = N.serie(h, 'ocf', 'q', kp('KAEL')); expect(q.vals[0][q.vals[0].length - 3]).toBeNull(); expect(q.vals[0].filter(v => v === null).length).toBe(1);
  const t = N.serie(h, 'ocf', 'ttm', kp('KAEL'));
  expect(t.vals[0].slice(-3)).toEqual([null, null, null]);   // las 3 ventanas que terminan en ese trimestre o después lo contienen
  expect(t.vals[0][t.vals[0].length - 4]).not.toBeNull();     // la que termina justo antes no lo contiene
  const y = N.serie(h, 'fcf', 'q', kp('KAEL')); expect(y.vals[0][y.vals[0].length - 3]).toBeNull();
  const r = N.serie(h, 'capocf', 'q', kp('KAEL')); expect(r.vals[0][r.vals[0].length - 3]).toBeNull();
  // los dividendos de los trimestres de Yahoo no vienen: sin dato, no «no paga»
  const d = N.serie(hist('VTRA'), 'div', 'q', kp('VTRA')); expect(d.vals[0].slice(0, 4)).toEqual([null, null, null, null]);
  // un hueco de calendario (falta un trimestre entero) también es null y no corre las barras
  const g = clon(hist('KAEL')); g.trimestres.splice(g.trimestres.length - 2, 1);
  const s = N.serie(g, 'ven', 'q', kp('KAEL')); expect(s.labs.length).toBe(13); expect(s.labs[11]).toBe('2T 26'); expect(s.vals[0][11]).toBeNull(); expect(ult(s.labs)).toBe('3T 26');
});

test('banco (SOLM): sin costo de ventas → utilidad bruta y margen bruto «no aplica»; el resto sigue', () => {
  const c = kp('SOLM');
  for (const id of ['ub', 'mb']) { const s = N.serie(hist('SOLM'), id, 'ttm', c); expect(typeof s.pend, id).toBe('string'); expect(s.na, id).toBe(true); expect(s.labs).toEqual([]); }
  const m = N.serie(hist('SOLM'), 'mop', 'ttm', c); expect(m.pend).toBeUndefined(); expect(m.vals[0].length).toBe(10);
  // sin ctx.emp se reconoce al banco porque ninguna fila trae costo de ventas
  expect(N.serie(hist('SOLM'), 'mb', 'q', {}).na).toBe(true);
  expect(N.serie(hist('KAEL'), 'mb', 'q', {}).pend).toBeUndefined();
});

test('EPS: ajustada (comunicados) vs contable; sin ajustada queda solo la contable; brecha pendiente sin ajustada', () => {
  const c = kp('KAEL'), f = filas('KAEL'), L = ult(f), k = c.kpis.trimestres['2026-Q3'].kpis.eps_ajustado.valor;
  const e = N.serie(hist('KAEL'), 'eps', 'q', c);
  expect(e.names).toEqual(['Ajustada', 'Contable (GAAP)']); expect(e.vals.length).toBe(2);
  expect(ult(e.vals[0])).toBe(k); expect(ult(e.vals[1])).toBe(L.eps_diluido);
  expect(e.vals[0][0]).toBeNull();   // los comunicados cubren 5 trimestres, no 13
  expect(e.vals[1].every(v => typeof v === 'number')).toBe(true);
  const et = N.serie(hist('KAEL'), 'eps', 'ttm', c); expect(ult(et.vals[1])).toBeCloseTo(suma(f.slice(-4).map(t => t.eps_diluido)), 9);
  const sin = N.serie(hist('KAEL'), 'eps', 'q', {}); expect(sin.names).toEqual(['Contable (GAAP)']); expect(sin.vals.length).toBe(1); expect(ult(sin.vals[0])).toBe(L.eps_diluido);
  const g = N.serie(hist('KAEL'), 'gap', 'q', c); expect(ult(g.vals[0])).toBeCloseTo((k / L.eps_diluido - 1) * 100, 9); expect(g.vals[0][0]).toBeNull();
  const gs = N.serie(hist('KAEL'), 'gap', 'q', {}); expect(typeof gs.pend).toBe('string'); expect(gs.labs).toEqual([]);
});

test('crecimiento a/a: contra el mismo período del año anterior; t/t y moneda constante solo trimestral', () => {
  const c = kp('KAEL'), f = filas('KAEL'), n = f.length;
  const q = N.serie(hist('KAEL'), 'crec', 'q', c); expect(ult(q.vals[0])).toBeCloseTo((f[n - 1].ingresos / f[n - 5].ingresos - 1) * 100, 9);
  expect(q.vals[0][0]).toBeCloseTo((f[n - 13].ingresos / f[n - 17].ingresos - 1) * 100, 9);   // usa historia anterior a la ventana
  const t = N.serie(hist('KAEL'), 'crec', 'ttm', c); expect(ult(t.vals[0])).toBeCloseTo((suma(f.slice(-4).map(x => x.ingresos)) / suma(f.slice(-8, -4).map(x => x.ingresos)) - 1) * 100, 9);
  const a = N.serie(hist('KAEL'), 'crec', 'a', c); expect(ult(a.vals[0])).toBeCloseTo((suma(en('KAEL', 2025).map(x => x.ingresos)) / suma(en('KAEL', 2024).map(x => x.ingresos)) - 1) * 100, 9);
  const tt = N.serie(hist('KAEL'), 'crecq', 'q', c); expect(ult(tt.vals[0])).toBeCloseTo((f[n - 1].ingresos / f[n - 2].ingresos - 1) * 100, 9);
  for (const id of ['crecq', 'crecmc']) for (const per of ['a', 'ttm']) { const s = N.serie(hist('KAEL'), id, per, c); expect(typeof s.pend, id + per).toBe('string'); expect(s.labs).toEqual([]); }
  const mc = N.serie(hist('KAEL'), 'crecmc', 'q', c); expect(ult(mc.vals[0])).toBe(c.kpis.trimestres['2026-Q3'].kpis.crecimiento_de_ingresos_a_moneda_constante.valor); expect(mc.vals[0][0]).toBeNull();
  expect(typeof N.serie(hist('KAEL'), 'crecmc', 'q', {}).pend).toBe('string');
  // con 4 trimestres de historia no hay año anterior: crec es null, no cero
  const h = clon(hist('KAEL')); h.trimestres = h.trimestres.slice(-4);
  expect(N.serie(h, 'crec', 'q', c).vals[0]).toEqual([null, null, null, null]);
});

test('caja libre / utilidad neta: con utilidad ≤ 0 es n/s (null); el trimestre con pérdida puntual no se divide', () => {
  const c = kp('KAEL'), f = filas('KAEL'), i = f.findIndex(t => t.fin === '2020-06-30'); expect(f[i].utilidad_neta).toBeLessThan(0);
  const h = clon(hist('KAEL')); h.trimestres = h.trimestres.slice(i - 4, i + 6);   // 10 trimestres con la pérdida
  const s = N.serie(h, 'fcfni', 'q', c), pos = s.labs.indexOf('2T 20'); expect(pos).toBeGreaterThanOrEqual(0);
  expect(s.vals[0][pos]).toBeNull(); expect(s.vals[0].filter(v => v === null).length).toBe(1);
  const g = clon(hist('KAEL')); g.trimestres.slice(-4).forEach(t => { t.utilidad_neta = -Math.abs(t.utilidad_neta); });
  expect(ult(N.serie(g, 'fcfni', 'ttm', c).vals[0])).toBeNull();
});

test('id desconocido o de otro ticket (Balance/Ratios) y periodicidad inválida: pendiente, sin romper', () => {
  for (const id of ['roic', 'ccc', 'dn', 'noexiste']) { const s = N.serie(hist('KAEL'), id, 'q', kp('KAEL')); expect(s.id).toBe(id); expect(typeof s.pend, id).toBe('string'); expect(s.labs).toEqual([]); }
  expect(typeof N.serie(hist('KAEL'), 'ven', 'mensual', kp('KAEL')).pend).toBe('string');
});

test('todas las empresas × ids × periodicidades: formas coherentes y ningún NaN/Infinity', () => {
  for (const T of F.TICKERS) for (const id of IDS) for (const per of ['q', 'a', 'ttm']) {
    const s = N.serie(hist(T), id, per, kp(T)), tag = `${T}/${id}/${per}`;
    expect(s.id, tag).toBe(id); expect(Array.isArray(s.labs) && Array.isArray(s.vals) && Array.isArray(s.meta) && Array.isArray(s.names), tag).toBe(true);
    expect(s.vals.length, tag).toBe(s.names.length || 1);
    for (const v of s.vals) { expect(v.length, tag).toBe(s.labs.length); for (const x of v) expect(x === null || (typeof x === 'number' && isFinite(x)), tag + ' ' + x).toBe(true); }
    expect(s.meta.length, tag).toBe(s.labs.length); s.meta.forEach(m => { expect(typeof m.t).toBe('string'); expect(m.c).toMatch(/^\d{1,2} [a-z]{3} \d{4}$/); expect(m.fin).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
    if (!s.pend) expect(s.labs.length, tag).toBeGreaterThan(0);
  }
});

test('es puro: no modifica la historia ni los comunicados de entrada', () => {
  const h = clon(hist('KAEL')), c = kp('KAEL'), h0 = JSON.stringify(h), c0 = JSON.stringify(c);
  const congelar = o => { if (o && typeof o === 'object') { Object.values(o).forEach(congelar); Object.freeze(o); } return o; };
  congelar(h); congelar(c);
  for (const id of IDS) for (const per of ['q', 'a', 'ttm']) N.serie(h, id, per, c);
  expect(JSON.stringify(h)).toBe(h0); expect(JSON.stringify(c)).toBe(c0);
  expect(JSON.stringify(N.serie(h, 'eps', 'q', c))).toBe(JSON.stringify(N.serie(clon(hist('KAEL')), 'eps', 'q', kp('KAEL'))));
});

// ── kStats ──────────────────────────────────────────────────────────────────
const sv = (vals, extra = {}) => Object.assign({ id: 'x', labs: vals.map((_, i) => `${i % 4 + 1}T ${20 + Math.floor(i / 4)}`), vals: [vals], meta: [], names: ['x'], unidad: 'B', fuente: '', per: 'q' }, extra);
const cat = (unidad, bueno = 1) => ({ unidad, bueno });

test('kStats en montos: último, vs el mismo trimestre del año anterior, CAGR y cambio total en %', () => {
  const v = [100, 101, 102, 103, 110, 111, 112, 113, 120, 121, 122, 123, 130];   // 13 trimestres
  const k = N.kStats(sv(v), cat('B'));
  expect(k.ult).toBe(130); expect(k.vsAnt).toBeCloseTo((130 / 120 - 1) * 100, 9);   // n−5 = mismo trimestre del año anterior
  expect(k.total).toBeCloseTo(30, 9); expect(k.cagr).toBeCloseTo((Math.pow(1.3, 1 / 3) - 1) * 100, 9);
  expect(k.txtDelta).toBe('+8,3%'); expect(k.sentido).toBe('up');
  // anual: vs el ejercicio anterior (n−2) y 4 años de CAGR
  const a = N.kStats(sv([100, 110, 121, 133.1, 146.41], { per: 'a', labs: ['2021', '2022', '2023', '2024', '2025'] }), cat('B'));
  expect(a.vsAnt).toBeCloseTo(10, 9); expect(a.cagr).toBeCloseTo(10, 9); expect(a.total).toBeCloseTo(46.41, 9);
  // 12 meses: vs la ventana de hace 4 trimestres, 10 ventanas = 2,25 años
  const m = N.kStats(sv([...Array(10)].map((_, i) => 100 * Math.pow(1.02, i)), { per: 'ttm', labs: [...Array(10)].map((_, i) => '12M ' + i) }), cat('B'));
  expect(m.vsAnt).toBeCloseTo((Math.pow(1.02, 4) - 1) * 100, 9); expect(m.cagr).toBeCloseTo((Math.pow(Math.pow(1.02, 9), 1 / 2.25) - 1) * 100, 9);
});

test('kStats en % y en x: deltas en puntos / veces, sin compuesto', () => {
  const p = N.kStats(sv([20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32], { unidad: '%' }), cat('%'));
  expect(p.ult).toBe(32); expect(p.vsAnt).toBeCloseTo(4, 9); expect(p.total).toBeCloseTo(12, 9); expect(p.cagr).toBeNull(); expect(p.txtDelta).toBe('+4,0 pts');
  const bajo = N.kStats(sv([30, 0, 0, 0, 0, 0, 0, 0, 30, 0, 0, 0, 28.5], { unidad: '%' }), cat('%'));
  expect(bajo.vsAnt).toBeCloseTo(-1.5, 9); expect(bajo.txtDelta).toBe('−1,5 pts');
  const x = N.kStats(sv([1, 1, 1, 1, 1.1, 1, 1, 1, 1.25, 1, 1, 1, 1.5], { unidad: 'x' }), cat('x'));
  expect(x.vsAnt).toBeCloseTo(0.25, 9); expect(x.cagr).toBeNull(); expect(x.txtDelta).toBe('+0,25x');
});

test('kStats: base cero, base faltante o sin año anterior → «sin dato comparable»', () => {
  const cero = N.kStats(sv([0, 1, 1, 1, 5, 1, 1, 1, 0, 1, 1, 1, 7]), cat('B'));
  expect(cero.vsAnt).toBeNull(); expect(cero.txtDelta).toBe('sin dato comparable'); expect(cero.sentido).toBe('fl'); expect(cero.ult).toBe(7);
  const nulo = N.kStats(sv([1, 1, 1, 1, 1, 1, 1, 1, null, 1, 1, 1, 7]), cat('B'));
  expect(nulo.vsAnt).toBeNull(); expect(nulo.txtDelta).toBe('sin dato comparable');
  const corto = N.kStats(sv([10, 11, 12, 13]), cat('B'));   // 4 trimestres: no hay el mismo trimestre del año anterior
  expect(corto.vsAnt).toBeNull(); expect(corto.txtDelta).toBe('sin dato comparable'); expect(corto.total).toBeCloseTo(30, 9);
  const ultNulo = N.kStats(sv([1, 2, 3, 4, 5, null]), cat('B')); expect(ultNulo.ult).toBeNull(); expect(ultNulo.vsAnt).toBeNull();
  const pend = N.kStats({ id: 'roic', labs: [], vals: [[]], meta: [], names: [], unidad: null, fuente: '', pend: 'x' }, cat('%'));
  expect(pend).toEqual({ ult: null, vsAnt: null, cagr: null, total: null, txtDelta: 'sin dato comparable', sentido: 'fl' });
});

test('kStats: base negativa (capex) cambia de signo como la maqueta; sentido respeta «bueno» del catálogo', () => {
  const capex = N.kStats(sv([-10, -10, -10, -10, -10, -10, -10, -10, -10, -10, -10, -10, -15]), cat('B', 1));
  expect(capex.vsAnt).toBeCloseTo(-50, 9); expect(capex.txtDelta).toBe('−50,0%'); expect(capex.sentido).toBe('dn');
  const sbcSube = N.kStats(sv([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6], { unidad: '%' }), cat('%', -1)); expect(sbcSube.vsAnt).toBeCloseTo(1, 9); expect(sbcSube.sentido).toBe('dn');
  const sbcBaja = N.kStats(sv([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4], { unidad: '%' }), cat('%', -1)); expect(sbcBaja.sentido).toBe('up');
  const igual = N.kStats(sv([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5], { unidad: '%' }), cat('%')); expect(igual.sentido).toBe('fl');
});

test('kStats sobre una serie real y con el catálogo como mapa (por id) o como entrada', () => {
  const s = N.serie(hist('KAEL'), 'sbc', 'q', kp('KAEL')), a = N.kStats(s, N.CATALOGO.sbc), b = N.kStats(s, N.CATALOGO), c = N.kStats(s);
  expect(b).toEqual(a); expect(c).toEqual(a); expect(a.ult).toBe(ult(s.vals[0])); expect(a.txtDelta).toMatch(/ pts$/); expect(a.cagr).toBeNull();
  const v = N.serie(hist('KAEL'), 'ven', 'a', kp('KAEL')), kv = N.kStats(v, N.CATALOGO.ven);
  expect(kv.vsAnt).toBeCloseTo((v.vals[0][4] / v.vals[0][3] - 1) * 100, 9); expect(kv.cagr).toBeCloseTo((Math.pow(v.vals[0][4] / v.vals[0][0], 1 / 4) - 1) * 100, 9);
});
