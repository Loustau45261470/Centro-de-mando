// Radar v3 · D6 — historia trimestral: fecha de presentación, escisiones y EPS faltante (tools/radar-job/historia.js + radar-calc.js `leer`).
// Todo con companyfacts y filas de Yahoo INVENTADOS (ZETA / NUBO), sin red ni disco. Cubre:
//  1. `presentado` = PRIMERA presentación del período aunque la empresa lo repita como comparativo (el valor sigue siendo el más nuevo, reexpresado).
//  2. Un «split» de Yahoo con factor ~1,0x (escisión) se ignora y queda anotado; un split de verdad (×4, 5:4) se sigue aplicando.
//  3. EPS que ni la SEC ni Yahoo informan: se aproxima con utilidad neta ÷ acciones de Yahoo (marcado) y, si no hay ni eso, queda null con nota.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const Historia = require(path.join(__dirname, '..', 'tools', 'radar-job', 'historia.js'));

const M = 1e6;
const HOY = '2026-03-10';
const d = s => new Date(s + 'T00:00:00.000Z');
const ent = (start, end, val, filed, form) => ({ start, end, val, filed, form: form || '10-Q', accn: '0000000000-00-000000', fy: Number(end.slice(0, 4)), fp: 'Q' });
const facts = (defs) => ({ 'us-gaap': Object.fromEntries(defs.map(([n, u, e]) => [n, { label: n, units: { [u]: e } }])) });

// ZETA: trimestres de 2024 y 2025, cada 10-Q de 2025 repite el trimestre de 2024 como comparativo (con el valor reexpresado y `filed` más nuevo).
// Ingresos 2024: Q1 100 (reexpresado 101) · Q2 110 · Q3 120 · año 460 (reexpresado 462 en el 10-K siguiente) → Q4 derivado. 2025: 140 · 150 · 160 · año 600.
function cfZeta({ conEps = true } = {}) {
  const ingresos = [
    ent('2024-01-01', '2024-03-31', 100, '2024-05-02'), ent('2024-01-01', '2024-03-31', 101, '2025-05-02'),
    ent('2024-04-01', '2024-06-30', 110, '2024-08-01'), ent('2024-04-01', '2024-06-30', 110, '2025-08-01'),
    ent('2024-07-01', '2024-09-30', 120, '2024-10-31'), ent('2024-07-01', '2024-09-30', 120, '2025-10-31'),
    ent('2024-01-01', '2024-12-31', 460, '2025-02-14', '10-K'), ent('2024-01-01', '2024-12-31', 462, '2026-02-13', '10-K'),
    ent('2025-01-01', '2025-03-31', 140, '2025-05-02'), ent('2025-04-01', '2025-06-30', 150, '2025-08-01'), ent('2025-07-01', '2025-09-30', 160, '2025-10-31'),
    ent('2025-01-01', '2025-12-31', 600, '2026-02-13', '10-K'),
  ];
  const eps = [
    ent('2024-01-01', '2024-03-31', 1.0, '2024-05-02'), ent('2024-04-01', '2024-06-30', 1.1, '2024-08-01'), ent('2024-07-01', '2024-09-30', 1.2, '2024-10-31'), ent('2024-01-01', '2024-12-31', 4.8, '2025-02-14', '10-K'),
    ent('2025-01-01', '2025-03-31', 1.4, '2025-05-02'), ent('2025-04-01', '2025-06-30', 1.5, '2025-08-01'), ent('2025-07-01', '2025-09-30', 1.6, '2025-10-31'), ent('2025-01-01', '2025-12-31', 6.2, '2026-02-13', '10-K'),
  ];
  const defs = [['RevenueFromContractWithCustomerExcludingAssessedTax', 'USD', ingresos.map(e => ({ ...e, val: e.val * M }))]];
  if (conEps) defs.push(['EarningsPerShareDiluted', 'USD/shares', eps]);
  return { cik: 1, entityName: 'Zeta Test Corp', facts: facts(defs) };
}
const preciosZeta = [{ fecha: '2025-12-31', high: 50, close: 50 }];
const hist = (splits) => ({ precios: preciosZeta, splits });
const construir = (cf, splits, filas) => Historia.construirHistoria({ ticker: 'ZETA', cf, yahooFilas: filas || [], hist: hist(splits || []), cotizaDesde: null, hoy: HOY });
const q = (h, fin) => h.trimestres.find(x => x.fin === fin);

test.describe('Radar D6 — presentado = primera presentación del período', () => {
  test('el trimestre repetido como comparativo conserva la fecha del 10-Q original y el valor reexpresado', () => {
    const t = Historia.serieSec(cfZeta(), []);
    const q1 = t.find(x => x.fin === '2024-03-31');
    expect(q1.ingresos).toBe(101 * M);                 // valor = el más nuevo (reexpresado)
    expect(q1.presentado).toBe('2024-05-02');          // presentado = el primero (no 2025-05-02)
    expect(t.find(x => x.fin === '2024-06-30').presentado).toBe('2024-08-01');
    expect(t.find(x => x.fin === '2025-06-30').presentado).toBe('2025-08-01');
  });

  test('Q4 derivado (año − Q1..Q3): presentado = primera presentación del anual (10-K), no la del comparativo del año siguiente', () => {
    const q4 = Historia.serieSec(cfZeta(), []).find(x => x.fin === '2024-12-31');
    expect(q4.derivado_q4).toBe(true);
    expect(q4.ingresos).toBe((462 - 101 - 110 - 120) * M);
    expect(q4.presentado).toBe('2025-02-14');
  });
});

test.describe('Radar D6 — escisión vs split', () => {
  test('factorSplits: ×1,043 (escisión) no cuenta; ×4 y 5:4 (×1,25) sí', () => {
    expect(Historia.factorSplits([{ fecha: '2026-08-17', factor: 1.043 }], '2025-01-01')).toBe(1);
    expect(Historia.factorSplits([{ fecha: '2026-08-17', factor: 0.95 }], '2025-01-01')).toBe(1);
    expect(Historia.factorSplits([{ fecha: '2026-03-01', factor: 4 }, { fecha: '2026-08-17', factor: 1.043 }], '2025-01-01')).toBe(4);
    expect(Historia.factorSplits([{ fecha: '2026-03-01', factor: 1.25 }], '2025-01-01')).toBe(1.25);
    expect(Historia.factorSplits([{ fecha: '2026-03-01', factor: 0.1 }], '2025-01-01')).toBeCloseTo(0.1, 12);   // split inverso 1:10
  });

  test('solo una escisión ×1,043: el EPS queda como lo informó la empresa, no figura en splits_aplicados y queda la nota', () => {
    const h = construir(cfZeta(), [{ fecha: '2026-08-17', factor: 1.043 }]);
    expect(q(h, '2025-06-30').eps_diluido).toBe(1.5);
    expect(q(h, '2025-12-31').eps_diluido).toBe(1.7);   // 6,2 − 1,4 − 1,5 − 1,6
    expect(h.splits_aplicados).toEqual([]);
    expect(h.notas.some(n => n.includes('2026-08-17') && n.includes('×1,043') && n.includes('ignorado'))).toBe(true);
  });

  test('split ×4 + escisión ×1,043 juntos: el EPS se divide solo por 4, splits_aplicados trae solo el ×4', () => {
    const h = construir(cfZeta(), [{ fecha: '2026-03-01', factor: 4 }, { fecha: '2026-08-17', factor: 1.043 }]);
    expect(q(h, '2025-06-30').eps_diluido).toBeCloseTo(1.5 / 4, 4);
    expect(h.splits_aplicados).toEqual([{ fecha: '2026-03-01', factor: 4 }]);
    expect(h.notas.filter(n => n.includes('ignorado')).length).toBe(1);
  });
});

test.describe('Radar D6 — EPS que falta', () => {
  // Yahoo sin dilutedEPS ni acciones promedio (como hoy), pero con utilidad neta a comunes y acciones de cierre.
  const filasSinEps = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'].map((f, i) => ({ date: d(f), periodType: '3M', netIncomeCommonStockholders: (200 + 10 * i) * M, ordinarySharesNumber: 100 * M }));

  test('emisor sin EPS en la SEC y Yahoo sin dilutedEPS: EPS = utilidad neta ÷ acciones de Yahoo, marcado, con nota y EPS TTM', () => {
    const h = construir(cfZeta({ conEps: false }), [], filasSinEps);
    const ult = q(h, '2025-12-31');
    expect(ult.eps_diluido).toBeCloseTo(2.3, 4);
    expect(ult.eps_aproximado).toBe(true);
    expect(ult.campos_yahoo).toContain('eps_diluido');
    expect(ult.acciones_diluidas).toBeNull();           // no se inventan acciones diluidas
    expect(ult.eps_ttm).toBeCloseTo(2.0 + 2.1 + 2.2 + 2.3, 4);
    expect(ult.pe_ttm).toBeCloseTo(50 / 8.6, 1);
    expect(h.notas.some(n => n.includes('aproximado'))).toBe(true);
  });

  test('emisor sin trimestres en la SEC (solo Yahoo): mismo cálculo, fuente yahoo', () => {
    const h = construir(null, [], filasSinEps);
    expect(h.fuente_trimestres).toBe('yahoo');
    expect(q(h, '2025-09-30')).toMatchObject({ eps_diluido: 2.2, eps_aproximado: true });
    expect(q(h, '2025-12-31').eps_ttm).toBeCloseTo(8.6, 4);
  });

  test('si Yahoo SÍ trae dilutedEPS se usa ese, sin marca de aproximado (no pisa lo bueno)', () => {
    const filas = filasSinEps.map((r, i) => ({ ...r, dilutedEPS: 3 + i }));
    const h = construir(cfZeta({ conEps: false }), [], filas);
    expect(q(h, '2025-09-30')).toMatchObject({ eps_diluido: 5 });
    expect(q(h, '2025-09-30').eps_aproximado).toBeUndefined();
  });

  test('un EPS de la SEC nunca se reemplaza por la aproximación', () => {
    const h = construir(cfZeta(), [], filasSinEps);
    expect(q(h, '2025-06-30').eps_diluido).toBe(1.5);
    expect(q(h, '2025-06-30').eps_aproximado).toBeUndefined();
  });

  test('Yahoo sin nada utilizable (sin utilidad neta ni acciones): eps_diluido null, sin EPS TTM y con nota clara', () => {
    const vacias = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'].map(f => ({ date: d(f), periodType: '3M', totalRevenue: 100 * M }));
    const h = construir(cfZeta({ conEps: false }), [], vacias);
    const ult = q(h, '2025-12-31');
    expect(ult.eps_diluido).toBeNull();
    expect(ult.eps_ttm).toBeNull();
    expect(ult.pe_ttm).toBeNull();
    expect(h.notas.some(n => n.includes('Sin EPS diluido'))).toBe(true);
  });
});
