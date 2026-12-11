// Radar A v3 · ticket C4 — «Ingresos y gastos» (Sankey) de radar-numeros.js: flujo(historia, anio|'ttm', ctx), en Node, con datos INVENTADOS de tests/fixtures/radar-a.js.
// Cubre: las partes suman los ingresos (tolerancia explícita), banco sin bruto, «Otros resultados» positivo = aporte y negativo = costo, los 3 años del selector,
// año incompleto fuera, paridad de montos 12 meses con serie(), base 0/faltante = «sin dato comparable» (nunca 0/NaN/Infinity) y pérdida = pend.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const N = require(path.join(__dirname, '..', 'radar-numeros.js'));
const F = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro: una sola vez'); });

const TOL = 1;   // una unidad cruda de la fuente: las sumas son de enteros, así que lo único que puede sobrar es error de coma flotante (la fuente se tolera a 0,5% solo para la utilidad neta informada)
const clon = o => JSON.parse(JSON.stringify(o));
const suma = a => a.reduce((x, y) => x + y, 0);
const ult = a => a[a.length - 1];
const kp = T => ({ emp: F.config().empresas.find(e => e.ticker === T), kpis: F.kpis(T), manual: F.manual(), mercado: F.mercado(T) });
const hist = T => F.historia(T);
const en = (h, anio) => h.trimestres.filter(t => t.fin.startsWith(String(anio)));
const fl = (r, k) => r.flujos.find(f => f.k === k);
const usd = (r, k) => { const f = fl(r, k); return f ? f.usd : 0; };
// Reescribe los trimestres de un año: otros resultados = `otros` (antes de impuestos = operativo + otros), impuestos 20%, neta = antes de impuestos − impuestos.
function conOtros(h, anio, otros) {
  const c = clon(h);
  for (const t of c.trimestres) if (t.fin.startsWith(String(anio))) { t.utilidad_antes_impuestos = t.utilidad_operativa + otros(t); t.impuestos = Math.round(t.utilidad_antes_impuestos * 0.2); t.utilidad_neta = t.utilidad_antes_impuestos - t.impuestos; }
  return c;
}
// Cada nodo con entrada Y salida entrega lo que recibe; y los ingresos = destinos finales − aportes (otros resultados y impuestos a favor).
function cierra(r) {
  const ent = {}, sal = {};
  for (const f of r.flujos) { sal[f.s] = (sal[f.s] || 0) + f.usd; ent[f.t] = (ent[f.t] || 0) + f.usd; }
  for (const id of Object.keys(ent)) if (sal[id] !== undefined) expect(Math.abs(ent[id] - sal[id]), 'nodo ' + id).toBeLessThanOrEqual(TOL);
  const finales = ['cos', 'gop', 'otrn', 'tax', 'net'].reduce((a, id) => a + (ent[id] || 0), 0), aportes = (sal.otr || 0) + (sal.tax || 0);
  expect(Math.abs(finales - aportes - r.total), 'ingresos = destinos − aportes').toBeLessThanOrEqual(TOL);
  expect(Math.abs(suma(r.flujos.filter(f => f.s === 'ing').map(f => f.usd)) - r.total), 'lo que sale de ingresos').toBeLessThanOrEqual(TOL);
  for (const f of r.flujos) expect(Math.abs(f.v - f.usd / r.total * 100)).toBeLessThan(1e-9);
}
function finito(x, ruta) {   // nada de NaN / Infinity en ningún lado de la salida
  if (typeof x === 'number') expect(isFinite(x), ruta).toBe(true);
  else if (Array.isArray(x)) x.forEach((v, i) => finito(v, ruta + '[' + i + ']'));
  else if (x && typeof x === 'object') for (const k of Object.keys(x)) finito(x[k], ruta + '.' + k);
}

test('forma: nodos, flujos con v/usd/pusd/g/hist(3)/k/nombre/que/porQue, segmentos null, rótulo «año calendario» y fuente', () => {
  const r = N.flujo(hist('KAEL'), 2025, kp('KAEL'));
  expect(typeof N.flujo).toBe('function');
  expect(r.pend).toBeUndefined(); expect(r.banco).toBe(false); expect(r.segmentos).toBeNull();
  expect(r.anios).toEqual([2023, 2024, 2025]); expect(r.desde).toBeUndefined(); expect(r.rotulo).toBe('Año calendario 2025');
  expect(r.total).toBe(suma(en(hist('KAEL'), 2025).map(t => t.ingresos)));
  expect(r.fuente).toContain('año calendario');
  expect(r.nodos.map(n => n.id)).toEqual(['ing', 'cos', 'bru', 'gop', 'otrn', 'ai', 'tax', 'net']);
  for (const n of r.nodos) expect(typeof n.nombre).toBe('string');
  expect(r.flujos.map(f => f.k).sort()).toEqual(['cost', 'gop', 'mb', 'mo', 'net', 'otn', 'tax']);
  for (const f of r.flujos) {
    expect(r.nodos.map(n => n.id)).toEqual(expect.arrayContaining([f.s, f.t]));
    expect(f.hist.length).toBe(3); expect(f.usd).toBeGreaterThan(0); expect(f.v).toBeGreaterThan(0);
    for (const t of [f.nombre, f.que, f.porQue, f.gTxt]) { expect(typeof t).toBe('string'); expect(t.length).toBeGreaterThan(0); }
  }
  finito(r, 'r');
});

test('las partes suman exactamente los ingresos: costo + bruto, gastos op + operativo, otros con signo hasta la neta (empresa, banco y empresa corta)', () => {
  for (const [T, a] of [['KAEL', 2025], ['KAEL', 2023], ['KAEL', 'ttm'], ['SOLM', 2025], ['SOLM', 'ttm'], ['VTRA', 2025], ['VTRA', 'ttm']]) {
    const h = hist(T), r = N.flujo(h, a, kp(T));
    expect(r.pend, T + ' ' + a).toBeUndefined(); cierra(r);
    const ing = r.total, ebit = ing - (r.banco ? 0 : usd(r, 'cost')) - usd(r, 'gop');
    if (!r.banco) expect(Math.abs(usd(r, 'cost') + usd(r, 'mb') - ing), T + ' costo + bruto').toBeLessThanOrEqual(TOL);
    const bruto = r.banco ? ing : usd(r, 'mb');
    expect(Math.abs(usd(r, 'gop') + ebit - bruto), T + ' gastos + operativo').toBeLessThanOrEqual(TOL);
    const ai = ebit + usd(r, 'ot') - usd(r, 'otn');   // otros resultados con signo
    expect(Math.abs(usd(r, 'tax') + usd(r, 'net') - ai), T + ' impuestos + neta').toBeLessThanOrEqual(TOL);
    finito(r, T);
  }
  // año calendario puntual contra las filas de la historia
  const h = hist('KAEL'), q = en(h, 2025), r = N.flujo(h, 2025, kp('KAEL'));
  expect(r.total).toBe(suma(q.map(t => t.ingresos)));
  expect(usd(r, 'cost')).toBe(suma(q.map(t => t.costo_ventas)));
  expect(usd(r, 'tax')).toBe(suma(q.map(t => t.impuestos)));
  expect(usd(r, 'net')).toBe(suma(q.map(t => t.utilidad_antes_impuestos)) - suma(q.map(t => t.impuestos)));
});

test('banco: sin costo de lo vendido ni beneficio bruto (ingresos → gastos, ingresos → antes de impuestos)', () => {
  const r = N.flujo(hist('SOLM'), 2025, kp('SOLM'));
  expect(r.banco).toBe(true);
  expect(r.nodos.map(n => n.id)).not.toContain('cos'); expect(r.nodos.map(n => n.id)).not.toContain('bru');
  expect(r.flujos.map(f => f.k)).not.toContain('mb'); expect(r.flujos.map(f => f.k)).not.toContain('cost');
  const gop = fl(r, 'gop'), mo = fl(r, 'mo');
  expect([gop.s, gop.t]).toEqual(['ing', 'gop']); expect([mo.s, mo.t]).toEqual(['ing', 'ai']);
  const q = en(hist('SOLM'), 2025);
  expect(gop.usd).toBe(suma(q.map(t => t.ingresos)) - suma(q.map(t => t.utilidad_operativa)));
  for (const f of r.flujos) expect(f.nombre).not.toMatch(/bruto/i);
  cierra(r);
});

test('«Otros resultados»: positivo = aporte que entra a antes de impuestos; negativo = costo que sale (nodo otrn); cero = ninguno', () => {
  const base = hist('KAEL');
  const pos = N.flujo(conOtros(base, 2025, t => 0.02 * t.ingresos), 2025, kp('KAEL'));
  expect(pos.nodos.map(n => n.id)).toContain('otr'); expect(pos.nodos.map(n => n.id)).not.toContain('otrn');
  const ot = fl(pos, 'ot'); expect([ot.s, ot.t]).toEqual(['otr', 'ai']); expect(fl(pos, 'otn')).toBeUndefined();
  expect(ot.usd).toBeCloseTo(0.02 * pos.total, 0); expect(fl(pos, 'mo').usd).toBe(pos.total - usd(pos, 'cost') - usd(pos, 'gop'));   // lo operativo llega entero
  cierra(pos);
  const neg = N.flujo(conOtros(base, 2025, t => -0.02 * t.ingresos), 2025, kp('KAEL'));
  expect(neg.nodos.map(n => n.id)).toContain('otrn'); expect(neg.nodos.map(n => n.id)).not.toContain('otr');
  const on = fl(neg, 'otn'); expect([on.s, on.t]).toEqual(['bru', 'otrn']); expect(fl(neg, 'ot')).toBeUndefined();
  expect(on.usd).toBeCloseTo(0.02 * neg.total, 0);
  expect(fl(neg, 'mo').usd).toBeCloseTo(usd(neg, 'tax') + usd(neg, 'net'), 0);   // a antes de impuestos llega lo operativo MENOS el costo
  cierra(neg);
  const cero = N.flujo(conOtros(base, 2025, () => 0), 2025, kp('KAEL'));
  expect(fl(cero, 'ot')).toBeUndefined(); expect(fl(cero, 'otn')).toBeUndefined(); cierra(cero);
  // banco con otros negativo: el costo sale de los ingresos
  const b = N.flujo(hist('SOLM'), 2025, kp('SOLM')), bn = fl(b, 'otn');
  expect(bn).toBeTruthy(); expect([bn.s, bn.t]).toEqual(['ing', 'otrn']);
});

test('impuestos a favor (negativos) entran como aporte a la neta y todo sigue cerrando', () => {
  const c = clon(hist('KAEL'));
  for (const t of en(c, 2025)) { t.impuestos = -Math.round(0.05 * t.utilidad_antes_impuestos); }
  const r = N.flujo(c, 2025, kp('KAEL')), tf = fl(r, 'taxf');
  expect(tf).toBeTruthy(); expect([tf.s, tf.t]).toEqual(['tax', 'net']); expect(fl(r, 'tax')).toBeUndefined();
  cierra(r); finito(r, 'r');
});

test('los 3 años disponibles para el selector; el año en curso incompleto no entra; con menos de 3, los que haya y «desde»', () => {
  const k = N.flujo(hist('KAEL'), 'ttm', kp('KAEL'));
  expect(k.anios).toEqual([2023, 2024, 2025]); expect(k.desde).toBeUndefined();
  expect(N.flujo(hist('KAEL'), 2026, kp('KAEL')).pend).toMatch(/incompleto/);   // 2026 solo tiene 3 trimestres
  expect(N.flujo(hist('KAEL'), 2026, kp('KAEL')).anios).toEqual([2023, 2024, 2025]);
  const v = N.flujo(hist('VTRA'), 2025, kp('VTRA'));   // 9 trimestres desde 3T 24: un solo año calendario completo
  expect(v.anios).toEqual([2025]); expect(v.desde).toBe('2025'); expect(v.pend).toBeUndefined();
  for (const f of v.flujos) { expect(f.hist.length).toBe(1); }
  const v24 = N.flujo(hist('VTRA'), 2024, kp('VTRA'));
  expect(v24.pend).toMatch(/incompleto/); expect(v24.flujos).toEqual([]);
  for (const a of [2023, 2024, 2025, 'ttm']) { const r = N.flujo(hist('KAEL'), a, kp('KAEL')); r.flujos.forEach(f => expect(f.hist.length).toBe(3)); }
});

test('mini barras (hist) = % de ingresos de cada año; «vs año anterior» = monto contra el mismo período del año anterior', () => {
  const h = hist('KAEL'), r = N.flujo(h, 2025, kp('KAEL')), y = a => en(h, a);
  const mb = a => suma(y(a).map(t => t.ingresos - t.costo_ventas)) / suma(y(a).map(t => t.ingresos)) * 100;
  const f = fl(r, 'mb');
  [2023, 2024, 2025].forEach((a, i) => expect(f.hist[i]).toBeCloseTo(mb(a), 9));
  expect(f.v).toBeCloseTo(f.hist[2], 9);
  expect(f.pusd).toBe(suma(y(2024).map(t => t.ingresos - t.costo_ventas)));
  expect(f.g).toBeCloseTo((f.usd / f.pusd - 1) * 100, 9);
  expect(f.gTxt).toMatch(/^[+−]\d/);
  // el año seleccionado no mueve las mini barras; 2023 no tiene año anterior en el selector pero sí en la historia
  expect(N.flujo(h, 2023, kp('KAEL')).flujos.find(x => x.k === 'mb').hist).toEqual(f.hist);
  expect(N.flujo(h, 2023, kp('KAEL')).flujos.find(x => x.k === 'mb').pusd).toBe(suma(y(2022).map(t => t.ingresos - t.costo_ventas)));
  // 12 meses: las 3 ventanas anuales que terminan en n−8, n−4 y n
  const t = N.flujo(h, 'ttm', kp('KAEL')), q = h.trimestres, w = i => q.slice(q.length - 4 - i, q.length - i);
  const ing = i => suma(w(i).map(x => x.ingresos));
  expect(fl(t, 'cost').hist[2]).toBeCloseTo(suma(w(0).map(x => x.costo_ventas)) / ing(0) * 100, 9);
  expect(fl(t, 'cost').hist[0]).toBeCloseTo(suma(w(8).map(x => x.costo_ventas)) / ing(8) * 100, 9);
  expect(t.rotulo).toContain('12 meses al 3T 26');
});

test('paridad con serie(…, ttm): ingresos, resultado operativo y neta de «12 meses» son los de las series (una sola fuente)', () => {
  for (const T of ['KAEL', 'VTRA']) {
    const h = hist(T), c = kp(T), r = N.flujo(h, 'ttm', c);
    expect(r.total).toBe(ult(N.serie(h, 'ven', 'ttm', c).vals[0]));
    expect(Math.abs(usd(r, 'net') - ult(N.serie(h, 'ni', 'ttm', c).vals[0]))).toBeLessThanOrEqual(TOL);
    const ebit = r.total - usd(r, 'cost') - usd(r, 'gop');
    expect(ebit / r.total * 100).toBeCloseTo(ult(N.serie(h, 'mop', 'ttm', c).vals[0]), 9);
    expect(usd(r, 'mb') / r.total * 100).toBeCloseTo(ult(N.serie(h, 'mb', 'ttm', c).vals[0]), 9);
  }
  const b = N.flujo(hist('SOLM'), 'ttm', kp('SOLM'));
  expect(b.total).toBe(ult(N.serie(hist('SOLM'), 'ven', 'ttm', kp('SOLM')).vals[0]));
  expect((b.total - usd(b, 'gop')) / b.total * 100).toBeCloseTo(ult(N.serie(hist('SOLM'), 'mop', 'ttm', kp('SOLM')).vals[0]), 9);
});

test('base 0 o faltante: g = null y «sin dato comparable», nunca 0 / NaN / Infinity; hist null donde no hay dato', () => {
  // 2024 sin otros resultados (base 0) y 2025 con aporte → el flujo existe pero no se compara
  let c = conOtros(hist('KAEL'), 2024, () => 0); c = conOtros(c, 2025, t => 0.02 * t.ingresos);
  const r = N.flujo(c, 2025, kp('KAEL')), ot = fl(r, 'ot');
  expect(ot.pusd).toBeNull(); expect(ot.g).toBeNull(); expect(ot.gTxt).toBe('sin dato comparable'); expect(ot.hist[1]).toBeNull(); expect(ot.hist[2]).toBeGreaterThan(0);
  expect(fl(r, 'mb').g).not.toBeNull();   // el resto sigue comparándose
  finito(r, 'r');
  // otros pasó de costo a aporte: el costo del año anterior no es base de un aporte
  const s = N.flujo(conOtros(conOtros(hist('KAEL'), 2024, t => -0.01 * t.ingresos), 2025, t => 0.02 * t.ingresos), 2025, kp('KAEL'));
  expect(fl(s, 'ot').g).toBeNull();
  // faltante: sin impuestos en un trimestre de 2024 → ni pusd ni hist de 2024; no se inventa nada
  const f = clon(hist('KAEL')); en(f, 2024)[1].impuestos = null;
  const rf = N.flujo(f, 2025, kp('KAEL')), tx = fl(rf, 'tax');
  expect(tx.pusd).toBeNull(); expect(tx.g).toBeNull(); expect(tx.gTxt).toBe('sin dato comparable'); expect(tx.hist[1]).toBeNull();
  expect(fl(rf, 'mb').pusd).toBeGreaterThan(0);   // el bruto de 2024 sí está completo
  finito(rf, 'rf');
  // faltante en el período pedido: no se dibuja nada
  const m = N.flujo(f, 2024, kp('KAEL')); expect(m.flujos).toEqual([]); expect(typeof m.pend).toBe('string'); expect(m.total).toBeNull();
  // el texto de «vs año anterior» no aparece en la explicación cuando no hay base
  expect(fl(rf, 'net').porQue).not.toMatch(/NaN|Infinity|undefined/);
});

test('un período con pérdida (resultado operativo o antes de impuestos ≤ 0) no se dibuja: pend con el total de ingresos', () => {
  const c = clon(hist('KAEL'));
  for (const t of en(c, 2025)) { t.utilidad_antes_impuestos = -Math.abs(t.utilidad_antes_impuestos); t.impuestos = 0; t.utilidad_neta = t.utilidad_antes_impuestos; }
  const r = N.flujo(c, 2025, kp('KAEL'));
  expect(r.flujos).toEqual([]); expect(r.nodos).toEqual([]); expect(r.pend).toMatch(/pérdida/); expect(r.total).toBe(suma(en(c, 2025).map(t => t.ingresos)));
  // y el año siguiente no usa esa base como comparación: queda «sin dato comparable»
  const s = N.flujo(c, 2026, kp('KAEL')); expect(s.pend).toBeTruthy();
  const d = clon(hist('KAEL')); for (const t of en(d, 2024)) { t.utilidad_antes_impuestos = -1; t.impuestos = 0; t.utilidad_neta = -1; }
  const e = N.flujo(d, 2025, kp('KAEL')); expect(fl(e, 'net').g).toBeNull(); expect(fl(e, 'net').hist[1]).toBeNull(); finito(e, 'e');
});

test('textos «qué es / por qué importa»: con el dato y sin jerga; la utilidad neta informada que no cierra queda anotada en la fuente', () => {
  const r = N.flujo(hist('KAEL'), 2025, kp('KAEL'));
  for (const f of r.flujos) { expect(f.que + ' ' + f.porQue).not.toMatch(/EBIT|apalanc|\bNaN\b|undefined|Infinity/i); expect(f.porQue).toMatch(/\d/); }
  expect(fl(r, 'mb').porQue).toContain('Margen bruto de ' + Math.abs(fl(r, 'mb').v).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  expect(r.fuente).not.toContain('no coincide');
  const c = clon(hist('KAEL')); for (const t of en(c, 2025)) t.utilidad_neta = Math.round(t.utilidad_neta * 0.9);
  expect(N.flujo(c, 2025, kp('KAEL')).fuente).toContain('no coincide');
});

test('entradas inválidas: sin historia, año no válido y 12 meses con menos de un año no rompen ni inventan', () => {
  for (const h of [null, undefined, {}, [], { trimestres: [] }]) { const r = N.flujo(h, 2025, {}); expect(r.flujos).toEqual([]); expect(r.nodos).toEqual([]); expect(typeof r.pend).toBe('string'); expect(r.segmentos).toBeNull(); }
  for (const a of [undefined, null, 'x', NaN, 1990]) expect(N.flujo(hist('KAEL'), a, kp('KAEL')).flujos).toEqual([]);
  const corta = clon(hist('KAEL')); corta.trimestres = corta.trimestres.slice(-3);
  expect(N.flujo(corta, 'ttm', {}).pend).toMatch(/12 meses/);
});
