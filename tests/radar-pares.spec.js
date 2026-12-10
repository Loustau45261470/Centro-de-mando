// Radar A v3 (ticket D3) — pares con todos los múltiplos: parsearPar de tools/radar-job/yahoo.js (specs/radar-a-v3.md §1.3).
// Sin red ni navegador: resúmenes de Yahoo INVENTADOS. Ningún ticker real.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const Yahoo = require(path.join(__dirname, '..', 'tools', 'radar-job', 'yahoo.js'));
const F = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro: una sola vez'); });

const HOY = '2026-12-08';
const d = s => new Date(s + 'T00:00:00.000Z');
const CLAVES_NUEVAS = ['ps', 'pocf', 'pebit', 'ev_ventas', 'peg', 'pf', 'crec_ingresos', 'margen_bruto', 'margen_operativo'];
const CAMPOS = ['precio', 'pe_ttm', 'pe_forward_ntm', 'ev_ebitda', 'crecimiento_eps_2a', 'crecimiento_eps_1a', ...CLAVES_NUEVAS];

// Resumen INVENTADO de una no financiera: cap 20e9, ingresos 5e9, margen operativo 25% (EBIT 1,25e9), flujo operativo 1e9.
function resumen(mod = {}) {
  const r = {
    price: { regularMarketPrice: 100, regularMarketTime: d(HOY), currency: 'USD', longName: 'Acme Par SA', marketCap: 20e9 },
    summaryDetail: { trailingPE: 25, priceToSalesTrailing12Months: 4 },
    defaultKeyStatistics: { trailingEps: 4, enterpriseValue: 22e9, enterpriseToEbitda: 15, enterpriseToRevenue: 4.4 },
    financialData: { totalRevenue: 5e9, operatingMargins: 0.25, grossMargins: 0.6, operatingCashflow: 1e9, revenueGrowth: 0.12, financialCurrency: 'USD', freeCashflow: 7e8 },
    earningsTrend: { trend: [
      { period: '0y', endDate: d('2026-12-31'), earningsEstimate: { avg: 5, yearAgoEps: 4 } },
      { period: '+1y', endDate: d('2027-12-31'), earningsEstimate: { avg: 6.25, yearAgoEps: 5 } },
    ] },
  };
  for (const [k, v] of Object.entries(mod)) r[k] = v === null ? undefined : { ...r[k], ...v };
  return r;
}
const par = (mod, opts) => Yahoo.parsearPar(resumen(mod), { hoy: HOY, ...opts });
const campo = c => { expect(c).toBeTruthy(); expect(c).toHaveProperty('valor'); expect(c.fuente).toBe('yahoo'); expect(c).toHaveProperty('fecha'); return c; };
const sinDato = (c, motivo) => { expect(c.valor).toBeNull(); expect(c.motivo).toBe(motivo); };

test.describe('radar v3 (D3): pares con todos los múltiplos', () => {
  test('una no financiera trae todos los campos del contrato, cada uno con la forma campo(valor, fecha, motivo)', () => {
    const p = par();
    for (const k of CAMPOS) campo(p[k]);
    expect(p.financiera).toBe(false);
    expect(p.nombre).toBe('Acme Par SA'); expect(p.moneda).toBe('USD');
    expect(p.pe_ttm.valor).toBe(25);
    expect(p.pe_forward_ntm.valor).toBeGreaterThan(0);
    expect(p.ev_ebitda.valor).toBe(15);
    expect(p.ev_ventas.valor).toBe(4.4);
    expect(p.ps.valor).toBe(4);
    expect(p.crec_ingresos.valor).toBe(0.12);
    expect(p.margen_bruto.valor).toBe(0.6);
    expect(p.margen_operativo.valor).toBe(0.25);
  });

  test('P/OCF = capitalización / flujo operativo; P/EBIT = capitalización / (margen operativo × ingresos)', () => {
    const p = par();
    expect(p.pocf.valor).toBe(20);                // 20e9 / 1e9
    expect(p.pebit.valor).toBe(16);               // 20e9 / (0,25 × 5e9)
    expect(p.pocf.fecha).toBe(HOY);
  });

  test('PEG = P/E adelantado NTM / (crecimiento anual del EPS a 2 años × 100)', () => {
    const p = par();
    // base 4 (año anterior del año en curso) → 6,25 dos años después: CAGR = sqrt(6,25/4) − 1 = 25 %
    expect(p.crecimiento_eps_2a.valor).toBeCloseTo(0.25, 6);
    expect(p.peg.valor).toBeCloseTo(p.pe_forward_ntm.valor / 25, 3);
    expect(p.peg.valor).toBeGreaterThan(0);
  });

  test('P/FCF queda siempre null «sin dato comparable»: no se usa el freeCashflow de Yahoo', () => {
    const p = par();   // el resumen trae freeCashflow 7e8
    sinDato(p.pf, 'sin dato comparable');
    expect(JSON.stringify(p)).not.toContain('7e+08');
    expect(Object.keys(p)).not.toContain('fcf');
  });

  test('banco: EV/EBITDA, EV/ventas, P/OCF, P/EBIT y margen bruto → null «no aplica (banco)»; P/FCF sigue «sin dato comparable»; lo demás se calcula', () => {
    const p = par({ financialData: { grossMargins: 0 } }, { financiera: true });
    expect(p.financiera).toBe(true);
    for (const k of ['ev_ebitda', 'ev_ventas', 'pocf', 'pebit', 'margen_bruto']) sinDato(campo(p[k]), 'no aplica (banco)');
    sinDato(p.pf, 'sin dato comparable');
    expect(p.ps.valor).toBe(4);
    expect(p.pe_ttm.valor).toBe(25);
    expect(p.pe_forward_ntm.valor).toBeGreaterThan(0);
    expect(p.peg.valor).toBeGreaterThan(0);
    expect(p.margen_operativo.valor).toBe(0.25);
    expect(p.crec_ingresos.valor).toBe(0.12);
  });

  test('EPS ≤ 0: P/E TTM, P/E adelantado y PEG → null «n/s», nunca un número', () => {
    const p = par({
      defaultKeyStatistics: { trailingEps: -1.2 },
      earningsTrend: { trend: [
        { period: '0y', endDate: d('2026-12-31'), earningsEstimate: { avg: -0.5, yearAgoEps: -1 } },
        { period: '+1y', endDate: d('2027-12-31'), earningsEstimate: { avg: -0.1, yearAgoEps: -0.5 } },
      ] },
    });
    sinDato(p.pe_ttm, 'n/s'); sinDato(p.pe_forward_ntm, 'n/s'); sinDato(p.peg, 'n/s');
    sinDato(p.crecimiento_eps_2a, 'n/s');
  });

  test('crecimiento del EPS ≤ 0 con P/E adelantado válido: PEG → «n/s»', () => {
    const p = par({ earningsTrend: { trend: [
      { period: '0y', endDate: d('2026-12-31'), earningsEstimate: { avg: 3, yearAgoEps: 4 } },
      { period: '+1y', endDate: d('2027-12-31'), earningsEstimate: { avg: 2.5, yearAgoEps: 3 } },
    ] } });
    expect(p.pe_forward_ntm.valor).toBeGreaterThan(0);
    expect(p.crecimiento_eps_2a.valor).toBeLessThan(0);
    sinDato(p.peg, 'n/s');
  });

  test('denominador ≤ 0 (flujo operativo, EBIT, EBITDA, ventas) → «n/s», no un múltiplo negativo', () => {
    const p = par({
      financialData: { operatingCashflow: -2e8, operatingMargins: -0.1 },
      defaultKeyStatistics: { enterpriseToEbitda: -35, enterpriseToRevenue: -2 },
      summaryDetail: { priceToSalesTrailing12Months: -1 },
    });
    sinDato(p.pocf, 'n/s'); sinDato(p.pebit, 'n/s'); sinDato(p.ev_ebitda, 'n/s'); sinDato(p.ev_ventas, 'n/s'); sinDato(p.ps, 'n/s');
    expect(p.margen_operativo.valor).toBe(-0.1);   // un margen negativo SÍ es un dato
  });

  test('faltantes → null «sin dato»; nunca 0 por faltante (resumen vacío incluido)', () => {
    const p = Yahoo.parsearPar({}, { hoy: HOY });
    for (const k of ['ps', 'pocf', 'pebit', 'crec_ingresos', 'margen_bruto', 'margen_operativo', 'peg']) { campo(p[k]); expect(p[k].valor).toBeNull(); expect(p[k].motivo).toBeTruthy(); }
    sinDato(p.ps, 'sin dato'); sinDato(p.pocf, 'sin dato'); sinDato(p.pebit, 'sin dato'); sinDato(p.crec_ingresos, 'sin dato');
    sinDato(p.margen_bruto, 'sin dato'); sinDato(p.margen_operativo, 'sin dato'); sinDato(p.peg, 'sin dato');
    for (const k of CAMPOS) expect(p[k].valor).not.toBe(0);
  });

  test('margen bruto 0 en una no financiera es el vacío de Yahoo: «sin dato», no 0 %', () => {
    sinDato(par({ financialData: { grossMargins: 0 } }).margen_bruto, 'sin dato');
  });

  test('falta solo uno de los dos insumos del P/EBIT (o la capitalización): «sin dato»', () => {
    sinDato(par({ financialData: { totalRevenue: null } }).pebit, 'sin dato');
    sinDato(par({ price: { marketCap: null } }).pocf, 'sin dato');
  });

  test('ADR con moneda de reporte distinta de la del precio: los múltiplos mezclados → «no comparable», los cocientes puros se conservan', () => {
    const p = par({ financialData: { financialCurrency: 'CNY' } });
    const motivo = 'no comparable: EPS en CNY, precio en USD';
    for (const k of ['ps', 'pocf', 'pebit', 'ev_ventas', 'ev_ebitda', 'peg']) sinDato(p[k], motivo);
    expect(p.crec_ingresos.valor).toBe(0.12);
    expect(p.margen_operativo.valor).toBe(0.25);
  });

  test('el EPS en cero o ausente no produce 0 ni NaN en ningún campo', () => {
    const p = par({ defaultKeyStatistics: { trailingEps: null } });
    for (const k of CAMPOS) { const v = p[k].valor; expect(v === null || (typeof v === 'number' && isFinite(v))).toBe(true); }
  });

  test('contrato: las claves del par son las del par de los fixtures (specs §1.3) y cada campo trae motivo si es null', () => {
    const fix = F.paresMercado().empresas;
    const modelo = Object.values(fix)[0];
    for (const f of [par(), par({}, { financiera: true }), Yahoo.parsearPar({}, { hoy: HOY })]) {
      expect(Object.keys(f).sort()).toEqual(Object.keys(modelo).sort());
      for (const k of CAMPOS.filter(c => c !== 'precio')) if (f[k].valor === null) expect(f[k].motivo).toBeTruthy();   // sin precio el par se descarta aguas arriba (radar-datos.js)
    }
    // el banco de los fixtures y el calculado coinciden en qué campos son «no aplica (banco)»
    const bancoFix = Object.values(fix).find(x => x.financiera);
    const noAplFix = Object.keys(bancoFix).filter(k => bancoFix[k] && bancoFix[k].motivo === 'no aplica (banco)').sort();
    const b = par({}, { financiera: true });
    expect(CAMPOS.filter(k => b[k].motivo === 'no aplica (banco)').sort()).toEqual(noAplFix);
  });

  test('parsearMercado de la empresa principal no cambia: sigue sin P/FCF y con motivo de financiera', () => {
    const m = Yahoo.parsearMercado(resumen(), null, { hoy: HOY, financiera: true });
    expect(m.ev_ebitda.motivo).toBe('no aplica (financiera)');
    expect(m).not.toHaveProperty('p_fcf');
    expect(Object.keys(m)).not.toContain('pf');
  });
});
