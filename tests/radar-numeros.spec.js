// Radar A v3 · tickets C5a y C5b — series de Números (Resultados, Flujo de caja, Balance y Ratios) y «Lo esencial» de radar-numeros.js, en Node, con datos INVENTADOS de tests/fixtures/radar-a.js.
// Cubre: ventanas q/a/ttm y rótulos, capex negativo, razón de sumas (no promedio de razones), faltantes = null, «datos desde», banco, EPS ajustada,
// crecimiento, n/s con utilidad ≤ 0 y kStats (vs año anterior, CAGR, «pts», «sin dato comparable», sentido).
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const N = require(path.join(__dirname, '..', 'radar-numeros.js'));
const V = require(path.join(__dirname, '..', 'radar-vista.js'));   // solo para comparar ROIC, ciclo de caja, rotación, cobertura y deuda neta/EBITDA contra la ficha
const F = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro: una sola vez'); });

const clon = o => JSON.parse(JSON.stringify(o));
const suma = a => a.reduce((x, y) => x + y, 0);
const ult = a => a[a.length - 1];
const kp = T => ({ emp: F.config().empresas.find(e => e.ticker === T), kpis: F.kpis(T), manual: F.manual(), mercado: F.mercado(T) });
const H = {}; const hist = T => (H[T] = H[T] || F.historia(T));
const filas = T => hist(T).trimestres;
const en = (T, anio) => filas(T).filter(t => t.fin.startsWith(String(anio)));
const IDS = ['ven', 'crec', 'crecq', 'crecmc', 'ub', 'mb', 'mop', 'mn', 'ni', 'eps', 'gap', 'sbc', 'mfcf', 'ocf', 'capex', 'fcf', 'capocf', 'capv', 'fcfni', 'fcfsbc', 'dnac', 'rec', 'div', 'acc', 'act', 'pat', 'dn', 'dne', 'cob', 'liq', 'roe', 'roic', 'roicw', 'minc', 'apal', 'rot', 'ccc'];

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
  expect(s.meta.length).toBe(13); expect(ult(s.meta)).toEqual({ t: 'Trimestre 3 del año calendario 2026', c: '30 sep 2026', fin: '2026-09-30' });
  expect(s.unidad).toBe('B'); expect(typeof s.fuente).toBe('string'); expect(s.fuente.length).toBeGreaterThan(0); expect(s.pend).toBeUndefined(); expect(s.desde).toBeUndefined();
});

test('anual: 5 años calendario completos (4 trimestres del mismo año), el año en curso no entra', () => {
  const s = N.serie(hist('KAEL'), 'ven', 'a', kp('KAEL'));
  expect(s.labs).toEqual(['2021', '2022', '2023', '2024', '2025']);
  expect(ult(s.vals[0])).toBe(suma(en('KAEL', 2025).map(t => t.ingresos)));
  expect(s.vals[0][0]).toBe(suma(en('KAEL', 2021).map(t => t.ingresos)));
  expect(ult(s.meta)).toEqual({ t: 'Año calendario 2025', c: '31 dic 2025', fin: '2025-12-31' });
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

test('id desconocido (o no definido todavía) y periodicidad inválida: pendiente, sin romper', () => {
  for (const id of ['noexiste', 'conc', 'efi']) { const s = N.serie(hist('KAEL'), id, 'q', kp('KAEL')); expect(s.id).toBe(id); expect(typeof s.pend, id).toBe('string'); expect(s.labs).toEqual([]); }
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

// ════════════════════════════════════════════════════════════════════════════
// Ticket C5b — Balance, Ratios, «Lo esencial» y los arrastres de C5a
// ════════════════════════════════════════════════════════════════════════════
const aTodos = (id, per, T = 'KAEL', h = hist(T)) => N.serie(h, id, per, kp(T));
const vistaDe = T => { const config = F.config(); return V.vista({ config, emp: config.empresas.find(e => e.ticker === T), mercado: F.mercado(T), historia: F.historia(T), kpis: F.kpis(T), manual: F.manual() }); };
const itemDe = (v, id) => { for (const s of v.secciones) { const i = s.items.find(x => x.id === id); if (i) return i; } return null; };
const sinBasura = (s, tag) => { for (const v of s.vals) for (const x of v) expect(x === null || (typeof x === 'number' && isFinite(x)), tag + ' ' + x).toBe(true); };

test('arrastre 1 · capex / flujo operativo con flujo operativo ≤ 0 es n/s (null), igual que caja libre / utilidad neta; mismo criterio en los demás % con denominador', () => {
  const g = clon(hist('KAEL')), u = g.trimestres.slice(-4);
  u.forEach(t => { t.cfo = -Math.abs(t.cfo); });   // flujo operativo negativo: capex ÷ cfo daba −40%, −160%
  expect(ult(aTodos('capocf', 'ttm', 'KAEL', g).vals[0])).toBeNull();
  expect(aTodos('capocf', 'q', 'KAEL', g).vals[0].slice(-4)).toEqual([null, null, null, null]);
  const y = clon(hist('KAEL')); y.trimestres.filter(t => t.fin.startsWith('2025')).forEach(t => { t.cfo = -Math.abs(t.cfo); });   // el último año completo es 2025
  expect(ult(aTodos('capocf', 'a', 'KAEL', y).vals[0])).toBeNull();
  u[3].cfo = 0; expect(ult(aTodos('capocf', 'q', 'KAEL', g).vals[0])).toBeNull();   // cero también
  const ok = aTodos('capocf', 'q', 'KAEL'); expect(ult(ok.vals[0])).toBeGreaterThan(0);
  // los demás con denominador: ingresos ≤ 0 → null (margen, capex/ingresos, pago en acciones, caja libre); EPS contable ≤ 0 → brecha null; utilidad ≤ 0 → fcfni null
  const h = clon(hist('KAEL')), l = h.trimestres[h.trimestres.length - 1]; l.ingresos = -5; l.eps_diluido = -1; l.utilidad_neta = -3;
  for (const id of ['mb', 'mop', 'mn', 'mfcf', 'sbc', 'capv']) expect(ult(aTodos(id, 'q', 'KAEL', h).vals[0]), id).toBeNull();
  expect(ult(aTodos('gap', 'q', 'KAEL', h).vals[0])).toBeNull(); expect(ult(aTodos('fcfni', 'q', 'KAEL', h).vals[0])).toBeNull();
});

test('arrastre 2 · los años y los trimestres se rotulan «año calendario» (la historia no trae el cierre fiscal); nada dice «fiscal»', () => {
  for (const T of ['KAEL', 'VTRA']) for (const per of ['q', 'a', 'ttm']) for (const m of aTodos('ven', per, T).meta) expect(m.t, T + per).not.toMatch(/fiscal|[Ee]jercicio/);
  expect(aTodos('ven', 'a').meta[0].t).toBe('Año calendario 2021'); expect(aTodos('ven', 'q').meta[0].t).toBe('Trimestre 3 del año calendario 2023');
  const h = clon(hist('KAEL')); h.trimestres = h.trimestres.slice(-3);
  expect(aTodos('ven', 'a', 'KAEL', h).pend).toMatch(/año calendario/);
  // la historia real no trae año fiscal: ni el job (historia.js) ni el fixture dan fy/fp/mes de cierre
  for (const t of hist('KAEL').trimestres) for (const k of ['fy', 'fp', 'fiscal', 'anio_fiscal', 'cierre_fiscal']) expect(t[k]).toBeUndefined();
});

test('Balance: deuda neta, deuda neta / EBITDA (12 meses), cobertura de intereses, liquidez, activos y patrimonio', () => {
  const f = filas('KAEL'), u = f.slice(-4), L = ult(f), a = f.slice(-8, -4);
  expect(ult(aTodos('dn', 'q').vals[0])).toBe(L.deuda - L.caja); expect(ult(aTodos('dn', 'ttm').vals[0])).toBe(L.deuda - L.caja);
  expect(ult(aTodos('dn', 'a').vals[0])).toBe(en('KAEL', 2025)[3].deuda - en('KAEL', 2025)[3].caja);   // saldo al cierre del año, no suma
  expect(ult(aTodos('liq', 'q').vals[0])).toBe(L.caja); expect(ult(aTodos('act', 'ttm').vals[0])).toBe(L.activos_totales); expect(ult(aTodos('pat', 'q').vals[0])).toBe(L.patrimonio);
  const ebitda = suma(u.map(t => t.utilidad_operativa + t.da));
  expect(ult(aTodos('dne', 'ttm').vals[0])).toBeCloseTo((L.deuda - L.caja) / ebitda, 9);
  expect(ult(aTodos('dne', 'q').vals[0])).toBeCloseTo((L.deuda - L.caja) / ebitda, 9);   // trimestral: igual, con los 4 trimestres que terminan ahí
  const ap = ult(a);
  expect(aTodos('dne', 'ttm').vals[0][5]).toBeCloseTo((ap.deuda - ap.caja) / suma(a.map(t => t.utilidad_operativa + t.da)), 9);
  expect(ult(aTodos('cob', 'ttm').vals[0])).toBeCloseTo(suma(u.map(t => t.utilidad_operativa)) / suma(u.map(t => t.intereses)), 9);
  expect(N.CATALOGO.dn.unidad).toBe('B'); expect(N.CATALOGO.dne.unidad).toBe('x'); expect(N.CATALOGO.dne.bueno).toBe(-1); expect(N.CATALOGO.cob.bueno).toBe(1);
  // EBITDA ≤ 0 → n/s; intereses 0 o faltantes → sin dato; falta la deuda → null (nunca cero)
  const h = clon(hist('KAEL')), z = h.trimestres.slice(-4); z.forEach(t => { t.utilidad_operativa = -Math.abs(t.utilidad_operativa) * 10; });
  expect(ult(aTodos('dne', 'ttm', 'KAEL', h).vals[0])).toBeNull();
  const i0 = clon(hist('KAEL')); i0.trimestres.slice(-4).forEach(t => { t.intereses = 0; }); expect(ult(aTodos('cob', 'ttm', 'KAEL', i0).vals[0])).toBeNull();
  const i1 = clon(hist('KAEL')); i1.trimestres[i1.trimestres.length - 2].intereses = null; expect(ult(aTodos('cob', 'ttm', 'KAEL', i1).vals[0])).toBeNull(); expect(ult(aTodos('cob', 'a', 'KAEL', i1).vals[0])).not.toBeNull();
  const d0 = clon(hist('KAEL')); d0.trimestres[d0.trimestres.length - 1].deuda = null; expect(ult(aTodos('dn', 'q', 'KAEL', d0).vals[0])).toBeNull(); expect(ult(aTodos('dne', 'q', 'KAEL', d0).vals[0])).toBeNull();
  // caja neta (deuda < caja): negativo, y es un valor válido (no n/s)
  const cn = clon(hist('KAEL')); cn.trimestres[cn.trimestres.length - 1].caja = L.deuda + 1000; expect(ult(aTodos('dn', 'q', 'KAEL', cn).vals[0])).toBe(-1000); expect(ult(aTodos('dne', 'q', 'KAEL', cn).vals[0])).toBeLessThan(0);
});

test('Ratios: ROE, rotación de activos y margen incremental con las fórmulas del contrato', () => {
  const f = filas('KAEL'), n = f.length, u = f.slice(-4), a = f.slice(-8, -4), L = ult(f);
  expect(ult(aTodos('roe', 'ttm').vals[0])).toBeCloseTo(suma(u.map(t => t.utilidad_neta)) / ((L.patrimonio + f[n - 5].patrimonio) / 2) * 100, 9);
  expect(ult(aTodos('rot', 'ttm').vals[0])).toBeCloseTo(suma(u.map(t => t.ingresos)) / ((L.activos_totales + f[n - 5].activos_totales) / 2), 9);
  expect(ult(aTodos('minc', 'ttm').vals[0])).toBeCloseTo((suma(u.map(t => t.utilidad_operativa)) - suma(a.map(t => t.utilidad_operativa))) / (suma(u.map(t => t.ingresos)) - suma(a.map(t => t.ingresos))) * 100, 9);
  expect(ult(aTodos('minc', 'q').vals[0])).toBeCloseTo((L.utilidad_operativa - f[n - 5].utilidad_operativa) / (L.ingresos - f[n - 5].ingresos) * 100, 9);
  // Δ ingresos ≤ 0 → n/s (null, no cero ni Infinity); base de patrimonio ≤ 0 → ROE n/s
  const h = clon(hist('KAEL')); h.trimestres.slice(-4).forEach((t, i) => { t.ingresos = h.trimestres[h.trimestres.length - 8 + i].ingresos; });
  expect(ult(aTodos('minc', 'ttm', 'KAEL', h).vals[0])).toBeNull(); expect(ult(aTodos('minc', 'q', 'KAEL', h).vals[0])).toBeNull();
  const p = clon(hist('KAEL')); p.trimestres.forEach(t => { t.patrimonio = -Math.abs(t.patrimonio); }); expect(ult(aTodos('roe', 'ttm', 'KAEL', p).vals[0])).toBeNull();
  const w = clon(hist('KAEL')); w.trimestres[w.trimestres.length - 5].activos_totales = null; expect(ult(aTodos('rot', 'ttm', 'KAEL', w).vals[0])).toBeNull();
  expect(N.CATALOGO.rot.unidad).toBe('x'); expect(N.CATALOGO.ccc.unidad).toBe('d'); expect(N.CATALOGO.ccc.bueno).toBe(-1); expect(N.CATALOGO.roe.unidad).toBe('%');
});

test('apalancamiento operativo: crecimiento a/a de ingresos vs de gastos operativos (ingresos − costo de ventas − resultado operativo; banco sin costo de ventas)', () => {
  const f = filas('KAEL'), n = f.length, gasto = t => t.ingresos - t.costo_ventas - t.utilidad_operativa;
  const s = aTodos('apal', 'ttm'); expect(s.names).toEqual(['Ingresos', 'Gastos operativos']); expect(s.vals.length).toBe(2);
  expect(ult(s.vals[0])).toBeCloseTo((suma(f.slice(-4).map(t => t.ingresos)) / suma(f.slice(-8, -4).map(t => t.ingresos)) - 1) * 100, 9);
  expect(ult(s.vals[1])).toBeCloseTo((suma(f.slice(-4).map(gasto)) / suma(f.slice(-8, -4).map(gasto)) - 1) * 100, 9);
  const q = aTodos('apal', 'q'); expect(ult(q.vals[1])).toBeCloseTo((gasto(f[n - 1]) / gasto(f[n - 5]) - 1) * 100, 9);
  const b = filas('SOLM'), m = b.length, gb = t => t.ingresos - t.utilidad_operativa;
  expect(ult(aTodos('apal', 'q', 'SOLM').vals[1])).toBeCloseTo((gb(b[m - 1]) / gb(b[m - 5]) - 1) * 100, 9);
});

test('ROIC vs WACC: dos subseries, WACC constante cargado a mano y rotulado; sin WACC queda pendiente', () => {
  const T = 'KAEL', w = F.manual().empresas[T].wacc, s = aTodos('roicw', 'ttm', T);
  expect(s.names).toEqual(['ROIC', 'WACC']); expect(s.vals.length).toBe(2); expect(s.vals[0]).toEqual(aTodos('roic', 'ttm', T).vals[0]);
  expect(s.vals[1].every(v => v === +(w.valor * 100).toFixed(10) || Math.abs(v - w.valor * 100) < 1e-9)).toBe(true); expect(s.vals[1].length).toBe(10);
  expect(s.fuente).toMatch(/WACC: estimación propia del 14 nov 2026/);
  const sin = aTodos('roicw', 'ttm', 'QUBE'); expect(F.manual().empresas.QUBE.wacc).toBeUndefined();
  expect(typeof sin.pend).toBe('string'); expect(sin.labs).toEqual([]); expect(sin.names).toEqual(['ROIC', 'WACC']);
});

test('ciclo de conversión de caja: DSO + DIO − DPO con flujos de 12 meses; sin inventario, DSO − DPO; sin costo de ventas o sin cuentas, null', () => {
  const f = filas('KAEL'), u = f.slice(-4), L = ult(f), ing = suma(u.map(t => t.ingresos)), cv = suma(u.map(t => t.costo_ventas));
  expect(L.inventario).toBeNull();
  expect(ult(aTodos('ccc', 'ttm').vals[0])).toBeCloseTo(L.cxc / ing * 365 - L.cxp / cv * 365, 9);
  const fo = filas('ORBX'), uo = fo.slice(-4), Lo = ult(fo), ci = suma(uo.map(t => t.costo_ventas));
  expect(Lo.inventario).not.toBeNull();
  expect(ult(aTodos('ccc', 'ttm', 'ORBX').vals[0])).toBeCloseTo(Lo.cxc / suma(uo.map(t => t.ingresos)) * 365 + Lo.inventario / ci * 365 - Lo.cxp / ci * 365, 9);
  const h = clon(hist('KAEL')); h.trimestres[h.trimestres.length - 1].cxp = null; expect(ult(aTodos('ccc', 'q', 'KAEL', h).vals[0])).toBeNull();
  const k = clon(hist('KAEL')); k.trimestres[k.trimestres.length - 2].costo_ventas = null; expect(ult(aTodos('ccc', 'q', 'KAEL', k).vals[0])).toBeNull();
});

test('PARIDAD con la ficha: ROIC y ciclo de caja (y rotación, cobertura y deuda neta/EBITDA) = los de radar-vista.js con el mismo fixture', () => {
  let comparados = 0;
  for (const T of F.TICKERS.filter(t => t !== 'SOLM')) {
    const v = vistaDe(T), c = kp(T);
    const roic = itemDe(v, 'roic'), ccc = itemDe(v, 'ciclo_de_conversion_de_caja'), rot = itemDe(v, 'rotacion_de_activos'), cob = itemDe(v, 'cobertura_de_intereses'), dne = itemDe(v, 'deuda_neta_ebitda');
    for (const per of ['ttm', 'q']) {
      const par = [['roic', roic, 100], ['ccc', ccc, 1], ['rot', rot, 1], ['cob', cob, 1], ['dne', dne, 1]];
      for (const [id, it, k] of par) {
        const val = ult(N.serie(hist(T), id, per, c).vals[0]);
        if (it && it.estado === 'ok') { expect(val, `${T}/${id}/${per}`).toBeCloseTo(it.num * k, 6); comparados++; }
        else { expect(val, `${T}/${id}/${per}`).toBeNull(); }   // la ficha dice sin datos / n/s → serie también null
      }
    }
  }
  expect(comparados).toBeGreaterThanOrEqual(40);
  // las dos con inventario / sin inventario quedan cubiertas
  expect(itemDe(vistaDe('ORBX'), 'ciclo_de_conversion_de_caja').estado).toBe('ok'); expect(itemDe(vistaDe('KAEL'), 'ciclo_de_conversion_de_caja').estado).toBe('ok');
  // n/s de la ficha (tasa efectiva fuera de 0%–50%) también es n/s acá
  const h = clon(hist('KAEL')); h.trimestres.slice(-4).forEach(t => { t.impuestos = Math.round(t.utilidad_antes_impuestos * 0.8); });
  const config = F.config(), vv = V.vista({ config, emp: config.empresas.find(e => e.ticker === 'KAEL'), mercado: F.mercado('KAEL'), historia: h, kpis: F.kpis('KAEL'), manual: F.manual() });
  expect(itemDe(vv, 'roic').estado).toBe('ns'); expect(ult(N.serie(h, 'roic', 'ttm', kp('KAEL')).vals[0])).toBeNull();
});

test('banco (SOLM): deuda, cobertura, ROIC, ROIC vs WACC y ciclo de caja «no aplican»; ROE, rotación y margen incremental sí', () => {
  for (const id of ['dn', 'dne', 'cob', 'roic', 'roicw', 'ccc']) { const s = aTodos(id, 'ttm', 'SOLM'); expect(s.na, id).toBe(true); expect(s.labs, id).toEqual([]); expect(typeof s.pend, id).toBe('string'); }
  for (const id of ['roe', 'rot', 'minc', 'liq', 'act', 'pat', 'apal']) { const s = aTodos(id, 'ttm', 'SOLM'); expect(s.na, id).toBeUndefined(); expect(s.pend, id).toBeUndefined(); expect(s.labs.length, id).toBe(10); }
  const f = filas('SOLM'), n = f.length, u = f.slice(-4);
  expect(ult(aTodos('roe', 'ttm', 'SOLM').vals[0])).toBeCloseTo(suma(u.map(t => t.utilidad_neta)) / ((f[n - 1].patrimonio + f[n - 5].patrimonio) / 2) * 100, 9);
  expect(itemDe(vistaDe('SOLM'), 'roic').estado).toBe('no_aplica');   // misma decisión que la ficha
});

test('«Lo esencial»: 5 barras de 12 meses cerrados (n−16, −12, −8, −4, n); la última = el último valor TTM de Números', () => {
  const c = kp('KAEL'), e = N.esencial(hist('KAEL'), c), f = filas('KAEL'), n = f.length;
  expect(e.map(x => x.id)).toEqual(['crec', 'mb', 'mop', 'mfcf', 'dne', 'peg', 'roic']);
  for (const x of e) {
    expect(x.barras.length, x.id).toBe(5); expect(x.rot.length, x.id).toBe(5); expect(typeof x.frase, x.id).toBe('string'); expect(x.frase.length).toBeGreaterThan(5);
    expect(x.ult, x.id).toBe(x.barras[4]);
    if (x.id === 'peg') continue;
    const s = N.serie(hist('KAEL'), x.id, 'ttm', c), v = s.vals[0];
    expect(x.barras[4], x.id).toBe(ult(v));                     // PARIDAD: una sola fuente
    expect(x.barras[3], x.id).toBe(v[v.length - 5]);            // n−4 está dentro de las 10 ventanas de Números
    expect(x.barras[2], x.id).toBe(v[v.length - 9]);            // n−8
    expect(x.nombre).toBe(N.CATALOGO[x.id].nombre); expect(x.unidad).toBe(N.CATALOGO[x.id].unidad);
  }
  expect(e[0].rot).toEqual(['12M 3T 22', '12M 3T 23', '12M 3T 24', '12M 3T 25', '12M 3T 26']);
  // n−12 y n−16 quedan fuera de las 10 ventanas de serie(): se comprueban con la suma a mano
  const mop = e.find(x => x.id === 'mop'), s4 = (a, b) => suma(f.slice(a, b).map(t => t.utilidad_operativa)) / suma(f.slice(a, b).map(t => t.ingresos)) * 100;
  expect(mop.barras[0]).toBeCloseTo(s4(n - 20, n - 16), 9); expect(mop.barras[1]).toBeCloseTo(s4(n - 16, n - 12), 9); expect(mop.barras[4]).toBeCloseTo(s4(n - 4, n), 9);
  const crec = e.find(x => x.id === 'crec'); expect(crec.barras[0]).toBeCloseTo((suma(f.slice(n - 20, n - 16).map(t => t.ingresos)) / suma(f.slice(n - 24, n - 20).map(t => t.ingresos)) - 1) * 100, 9);
  // el número grande y la frase salen de la barra encendida
  const m = e.find(x => x.id === 'mb'); expect(m.frase).toContain((Math.round(m.ult * 10) / 10).toLocaleString('es-AR', { minimumFractionDigits: 1 }));
  // PEG: solo hoy
  const peg = e.find(x => x.id === 'peg'); expect(peg.barras.slice(0, 4)).toEqual([null, null, null, null]); expect(peg.ult).toBeCloseTo(c.mercado.pe_forward_ntm.valor / (c.mercado.eps_cagr_2a.valor * 100), 9); expect(typeof peg.pend).toBe('string');
});

test('«Lo esencial» en un banco: ROE en lugar de margen bruto, sin deuda neta / EBITDA ni ROIC; la última barra = TTM de Números', () => {
  const c = kp('SOLM'), e = N.esencial(hist('SOLM'), c);
  expect(e.map(x => x.id)).toEqual(['crec', 'roe', 'mn', 'peg']);
  for (const id of ['mb', 'dne', 'roic', 'mfcf', 'mop']) expect(e.find(x => x.id === id), id).toBeUndefined();
  for (const x of e.filter(x => x.id !== 'peg')) expect(x.barras[4], x.id).toBe(ult(N.serie(hist('SOLM'), x.id, 'ttm', c).vals[0]));
  // sin ctx.emp se reconoce al banco por la historia (sin costo de ventas); también acepta la empresa de la config directamente
  expect(N.esencial(hist('SOLM'), { mercado: c.mercado }).map(x => x.id)).toEqual(['crec', 'roe', 'mn', 'peg']);
  expect(N.esencial(hist('SOLM'), c.emp).map(x => x.id)).toEqual(['crec', 'roe', 'mn']);   // sin mercado no hay PEG
  expect(N.esencial(hist('KAEL'), F.config().empresas.find(e => e.ticker === 'KAEL')).map(x => x.id)).toEqual(['crec', 'mb', 'mop', 'mfcf', 'dne', 'roic']);
});

test('«Lo esencial» con poca historia, faltantes y sin historia: barras null (nunca 0), «sin dato comparable», sin NaN ni Infinity', () => {
  const v = N.esencial(hist('VTRA'), kp('VTRA')), mop = v.find(x => x.id === 'mop');
  expect(mop.barras.slice(0, 3)).toEqual([null, null, null]); expect(typeof mop.barras[3]).toBe('number'); expect(typeof mop.barras[4]).toBe('number');
  const h = clon(hist('KAEL')); h.trimestres[h.trimestres.length - 1].utilidad_operativa = null;
  const m = N.esencial(h, kp('KAEL')).find(x => x.id === 'mop'); expect(m.ult).toBeNull(); expect(m.barras[4]).toBeNull(); expect(m.frase).toBe('sin dato comparable'); expect(m.barras[0]).not.toBeNull();
  for (const sinH of [null, undefined, {}, { trimestres: [] }]) expect(N.esencial(sinH, {})).toEqual([]);
  const corto = clon(hist('KAEL')); corto.trimestres = corto.trimestres.slice(-3); expect(N.esencial(corto, kp('KAEL'))).toEqual([]);
  for (const T of F.TICKERS) for (const x of N.esencial(hist(T), kp(T))) { expect(x.barras.length).toBe(5); for (const b of x.barras) expect(b === null || (typeof b === 'number' && isFinite(b)), `${T}/${x.id}`).toBe(true); expect(x.frase).not.toMatch(/NaN|Infinity|undefined/); }
  // puro: no modifica lo que recibe
  const hh = clon(hist('KAEL')), s0 = JSON.stringify(hh); N.esencial(hh, kp('KAEL')); expect(JSON.stringify(hh)).toBe(s0);
});

test('kStats en días (ciclo de caja): delta absoluto en «días», sin compuesto; cambia de signo de bueno', () => {
  const s = N.serie(hist('KAEL'), 'ccc', 'ttm', kp('KAEL')), k = N.kStats(s, N.CATALOGO.ccc), v = s.vals[0];
  expect(k.ult).toBe(ult(v)); expect(k.vsAnt).toBeCloseTo(ult(v) - v[v.length - 5], 9); expect(k.cagr).toBeNull(); expect(k.txtDelta).toMatch(/ días$/);
  const baja = N.kStats(sv([40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 30], { unidad: 'd' }), cat('d', -1)); expect(baja.vsAnt).toBeCloseTo(-10, 9); expect(baja.txtDelta).toBe('−10 días'); expect(baja.sentido).toBe('up');
  const neg = N.kStats(sv([-10, -10, -10, -10, -10, -10, -10, -10, -10, -10, -10, -10, -20], { unidad: 'd' }), cat('d', -1)); expect(neg.vsAnt).toBeCloseTo(-10, 9); expect(neg.sentido).toBe('up');
});
