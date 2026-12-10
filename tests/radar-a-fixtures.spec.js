// Radar A v3 — forma de los fixtures inventados (tests/fixtures/radar-a.js) contra los contratos de specs/radar-a-v3.md (§1 y §6).
// Sin navegador: solo require del fixture. Todos los tickers son inventados.
'use strict';
const { test, expect } = require('@playwright/test');
const F = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'datos puros: una sola vez'); });

const esNum = v => typeof v === 'number' && isFinite(v);
const esFecha = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + 'T00:00:00Z'));
const dias = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const ascendente = fechas => fechas.every((f, i) => i === 0 || f > fechas[i - 1]);
const esCampo = c => c && typeof c === 'object' && 'valor' in c && c.fuente === 'yahoo' && (c.fecha === null || esFecha(c.fecha)) && (c.valor !== null || typeof c.motivo === 'string');
const CLAVES_TRIM = ['fin', 'fuente', 'presentado', 'ingresos', 'utilidad_operativa', 'utilidad_neta', 'eps_basico', 'eps_diluido', 'cfo', 'capex', 'fcf', 'sbc', 'da', 'deuda', 'caja', 'acciones_diluidas', 'acciones_circulacion', 'dividendos', 'recompras', 'costo_ventas', 'impuestos', 'utilidad_antes_impuestos', 'intereses', 'activos_totales', 'patrimonio', 'capital_invertido', 'cxc', 'cxp', 'inventario', 'derivado_q4', 'precio_cierre', 'eps_ttm', 'pe_ttm'];
const CLAVES_PAR_VIEJAS = ['nombre', 'moneda', 'moneda_financiera', 'precio', 'pe_ttm', 'pe_forward_ntm', 'ev_ebitda', 'crecimiento_eps_2a', 'crecimiento_eps_1a'];
const CLAVES_PAR_NUEVAS = ['ps', 'pocf', 'pebit', 'ev_ventas', 'peg', 'pf', 'crec_ingresos', 'margen_bruto', 'margen_operativo'];
const MULT = ['pe', 'pef', 'peg', 'ps', 'pebit', 'pocf', 'ev', 'evs', 'ey'];

test('los diez tickers son los de la maqueta y ninguno es real', () => {
  expect(F.TICKERS).toEqual(['KAEL', 'HALO', 'NOVA', 'ORBX', 'QUBE', 'ZENT', 'SOLM', 'VTRA', 'LUMA', 'TRYX']);
  expect(() => F.precio('NOPE')).toThrow();
});

test('precio-<T>.json: forma, orden, hábiles con huecos de feriados y 12 años', () => {
  for (const T of F.TICKERS) {
    const p = F.precio(T);
    expect(Object.keys(p).sort(), T).toEqual(['ajuste', 'cierres', 'desde', 'generado', 'moneda', 'ticker', 'v']);
    expect(p.v).toBe(1); expect(p.ticker).toBe(T); expect(p.ajuste).toBe('splits'); expect(p.moneda).toBe('USD'); expect(p.generado).toBe(F.HOY);
    expect(p.desde).toBe(p.cierres[0][0]);
    expect(ascendente(p.cierres.map(c => c[0])), T + ' fechas ascendentes sin duplicados').toBe(true);
    expect(p.cierres.every(c => esFecha(c[0]) && esNum(c[1]) && c[1] > 0), T + ' cierres numéricos > 0').toBe(true);
    expect(p.cierres.every(c => { const w = new Date(c[0] + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6; }), T + ' solo días hábiles').toBe(true);
    for (const f of ['2025-12-25', '2026-01-01', '2025-07-04', '2024-11-28', '2026-12-26']) expect(p.cierres.some(c => c[0] === f), `${T} sin ${f}`).toBe(false);
    expect(p.cierres[p.cierres.length - 1][0]).toBe(F.HOY);
  }
  const k = F.precio('KAEL');
  expect(k.desde).toBe('2014-12-08');
  expect(dias(k.desde, F.HOY)).toBeGreaterThan(12 * 365);
  expect(k.cierres.length).toBeGreaterThan(2900);
  expect(k.cierres.some(c => c[0] === '2025-12-24') && k.cierres.some(c => c[0] === '2025-12-26')).toBe(true);   // hueco de un solo día
  expect(F.precio('KAEL', { stale: '2026-12-05' }).stale_since).toBe('2026-12-05');
});

test('split 4:1 de KAEL ya ajustado: la serie no tiene salto y la historia lo declara', () => {
  const sp = F.SPLITS.KAEL;
  expect(sp).toEqual({ fecha: '2022-06-06', factor: 4 });
  const c = F.precio('KAEL').cierres, i = c.findIndex(x => x[0] >= sp.fecha);
  expect(i).toBeGreaterThan(0);
  expect(Math.abs(c[i][1] / c[i - 1][1] - 1)).toBeLessThan(0.15);   // sin ajustar sería −75%
  for (let k = 1; k < c.length; k++) expect(Math.abs(c[k][1] / c[k - 1][1] - 1), 'salto diario ' + c[k][0]).toBeLessThan(0.25);
  const h = F.historia('KAEL');
  expect(h.splits_aplicados).toEqual([sp]);
  const a = h.trimestres.find(t => t.fin === '2022-03-31'), b = h.trimestres.find(t => t.fin === '2022-06-30');
  expect(b.eps_diluido / a.eps_diluido).toBeLessThan(1.5); expect(b.eps_diluido / a.eps_diluido).toBeGreaterThan(0.67);   // EPS y acciones ya en la base nueva
  expect(b.acciones_diluidas / a.acciones_diluidas).toBeLessThan(1.1);
  for (const T of F.TICKERS.filter(t => t !== 'KAEL')) expect(F.historia(T).splits_aplicados).toEqual([]);
});

test('historia-<T>.json: 48 trimestres, presentado, EPS negativo, Q4 derivado y coherencia', () => {
  for (const T of F.TICKERS.filter(t => t !== 'VTRA')) {
    const h = F.historia(T), ts = h.trimestres;
    expect(Object.keys(h).sort(), T).toEqual(['cotiza_desde', 'fuente_trimestres', 'generado', 'medias_pe_ttm', 'notas', 'splits_aplicados', 'ticker', 'trimestres', 'v']);
    expect(ts.length, T).toBe(48);
    expect(h.fuente_trimestres).toBe('sec'); expect(h.cotiza_desde).toBeNull();
    expect(ts[0].fin).toBe('2014-12-31'); expect(ts[47].fin).toBe(F.ULT_FIN);
    expect(ascendente(ts.map(t => t.fin))).toBe(true);
    for (const t of ts) {
      for (const k of CLAVES_TRIM) expect(t, `${T} ${t.fin} tiene ${k}`).toHaveProperty(k);
      expect(esFecha(t.fin) && esFecha(t.presentado)).toBe(true);
      const d = dias(t.fin, t.presentado); expect(d, `${T} ${t.fin} presentado`).toBeGreaterThanOrEqual(30); expect(d).toBeLessThanOrEqual(40);
      expect(t.fuente).toBe('sec'); expect(t.capex).toBeGreaterThan(0); expect(t.fcf).toBe(t.cfo - t.capex);
      expect(t.ingresos).toBeGreaterThan(0); expect(t.acciones_diluidas).toBeGreaterThan(0);
    }
    // exactamente un trimestre con EPS negativo y un Q4 derivado
    expect(ts.filter(t => t.eps_diluido < 0).map(t => t.fin), T).toEqual(['2020-06-30']);
    const neg = ts.find(t => t.fin === '2020-06-30'); expect(neg.utilidad_neta).toBeLessThan(0);
    expect(ts.filter(t => t.derivado_q4).map(t => t.fin), T).toEqual(['2025-12-31']);
    // EPS TTM = suma de los últimos 4; P/E = cierre ÷ EPS TTM (o null con motivo si EPS ≤ 0 / P/E > 500)
    ts.forEach((t, i) => {
      if (i < 3) { expect(t.eps_ttm).toBeNull(); expect(t.pe_ttm).toBeNull(); return; }
      const e = ts.slice(i - 3, i + 1).reduce((a, x) => a + x.eps_diluido, 0);
      expect(Math.abs(t.eps_ttm - e), `${T} ${t.fin} eps_ttm`).toBeLessThan(0.002);
      expect(t.precio_cierre).toBeGreaterThan(0);
      if (t.pe_ttm == null) expect(t.pe_motivo).toBeTruthy();
      else { expect(t.pe_ttm).toBeGreaterThan(3); expect(t.pe_ttm).toBeLessThan(500); expect(Math.abs(t.pe_ttm - t.precio_cierre / t.eps_ttm)).toBeLessThan(0.01); }
    });
    const ult = ts[47].pe_ttm; expect(ult, T + ' P/E de hoy plausible').toBeGreaterThan(10); expect(ult).toBeLessThan(80);
    // medias del P/E
    for (const k of ['5y', '10y', '15y']) { expect(h.medias_pe_ttm[k]).toHaveProperty('valor'); expect(typeof h.medias_pe_ttm[k].completo).toBe('boolean'); }
    expect(h.medias_pe_ttm['5y'].completo).toBe(true); expect(h.medias_pe_ttm['15y'].completo).toBe(false);
    // ingresos > bruto > EBIT en todos los trimestres (menos el banco, que no tiene costo de ventas)
    if (T !== 'SOLM') for (const t of ts) { const bruto = t.ingresos - t.costo_ventas; expect(t.costo_ventas, `${T} ${t.fin}`).toBeGreaterThan(0); expect(t.ingresos).toBeGreaterThan(bruto); expect(bruto).toBeGreaterThan(t.utilidad_operativa); }
  }
  // opciones
  expect(F.historia('KAEL', { n: 12 }).trimestres.length).toBe(12);
  expect(F.historia('KAEL', { epsNegativo: false }).trimestres.every(t => t.eps_diluido > 0)).toBe(true);
  expect(F.historia('KAEL', { derivado: ['2024-12-31', '2025-12-31'] }).trimestres.filter(t => t.derivado_q4).length).toBe(2);
  const y = F.historia('KAEL', { yahoo: 3 }).trimestres; expect(y.slice(0, 3).every(t => t.fuente === 'yahoo' && t.presentado === null)).toBe(true); expect(y[3].fuente).toBe('sec');
});

test('KAEL, VTRA y SOLM: empresa normal, 9 trimestres con 2 años en bolsa y banco', () => {
  // banco: sin costo de ventas, sin cuentas comerciales; el resto de los insumos sigue
  const sol = F.historia('SOLM').trimestres;
  expect(sol.every(t => t.costo_ventas === null && t.cxc === null && t.inventario === null)).toBe(true);
  expect(sol.every(t => t.utilidad_operativa !== null && t.intereses > 0)).toBe(true);
  expect(F.config().empresas.find(e => e.ticker === 'SOLM').financiera).toBe(true);
  expect(F.config().empresas.filter(e => e.financiera).map(e => e.ticker)).toEqual(['SOLM']);
  // VTRA: 9 trimestres, cotiza desde hace ~2 años, los 4 más viejos de Yahoo sin fecha de presentación
  const v = F.historia('VTRA');
  expect(v.trimestres.length).toBe(9); expect(v.cotiza_desde).toBe(F.COTIZA_DESDE.VTRA); expect(v.fuente_trimestres).toBe('sec+yahoo');
  expect(dias(v.cotiza_desde, F.HOY) / 365).toBeGreaterThan(2); expect(dias(v.cotiza_desde, F.HOY) / 365).toBeLessThan(2.5);
  expect(v.trimestres.slice(0, 4).every(t => t.fuente === 'yahoo' && t.presentado === null && Array.isArray(t.campos_yahoo))).toBe(true);
  expect(v.trimestres.slice(4).every(t => t.fuente === 'sec' && esFecha(t.presentado))).toBe(true);
  expect(v.notas.join(' ')).toMatch(/9/);
  expect(v.medias_pe_ttm['5y'].completo).toBe(false); expect(v.medias_pe_ttm['5y'].nota).toMatch(/2024-09-12/);
  expect(v.trimestres[0].fin).toBe('2024-09-30');
  const p = F.precio('VTRA');
  expect(p.desde).toBe(F.COTIZA_DESDE.VTRA); expect(p.cierres.length).toBeLessThan(600); expect(p.cierres.length).toBeGreaterThan(540);
  expect(F.precio('KAEL').cierres.length).toBeGreaterThan(5 * p.cierres.length);
  // KAEL: empresa normal con sus 3 rivales
  expect(F.RIVALES.KAEL).toEqual(['HALO', 'AXPO', 'PYRA']);
  expect(F.manual().empresas.KAEL.pares).toEqual(['HALO', 'AXPO', 'PYRA']);
});

test('mercado-<T>.json: forma de radar-v2 + moneda_financiera, coherente con historia y precio', () => {
  for (const T of F.TICKERS) {
    const m = F.mercado(T), p = F.precio(T), h = F.historia(T).trimestres, ult = h[h.length - 1];
    expect(m.v).toBe(1); expect(m.ticker).toBe(T); expect(m.moneda).toBe('USD'); expect(m.moneda_financiera).toBe('USD'); expect(m.generado).toBe(F.HOY);
    for (const k of ['precio', 'capitalizacion', 'ath', 'distancia_ath', 'drawdown_maximo', 'rango_52s', 'pe_ttm', 'eps_ttm_gaap', 'earnings_yield', 'estimaciones', 'pe_forward', 'pe_forward_ntm', 'eps_forward_ntm', 'eps_cagr_2a', 'sorpresa_ultimo_trimestre', 'revisiones_eps', 'precio_objetivo', 'recomendaciones', 'insiders', 'institucional', 'short_interest', 'proximos_resultados', 'ev', 'ebitda', 'ev_ebitda', 'ev_ventas', 'deuda_neta', 'margenes', 'roe', 'beta']) expect(esCampo(m[k]), `${T}.${k}`).toBe(true);
    for (const k of ['trimestre_actual', 'trimestre_proximo', 'anio_actual', 'anio_proximo']) expect(m.estimaciones.valor).toHaveProperty(k);
    expect(typeof m.ultimo_trimestre_yahoo).toBe('string'); expect(typeof m.nombre).toBe('string');
    expect(m.proximos_resultados.valor.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(typeof m.proximos_resultados.valor.estimada).toBe('boolean');
    // último cierre = precio de mercado (invariante de §1.1); P/E TTM = precio ÷ EPS TTM de la historia (tolerancia 3%, control D-CHK)
    expect(p.cierres[p.cierres.length - 1][1]).toBe(m.precio.valor);
    expect(Math.abs(m.pe_ttm.valor / (m.precio.valor / ult.eps_ttm) - 1), T + ' P/E vs historia').toBeLessThan(0.03);
    expect(m.pe_forward_ntm.valor).toBeLessThan(m.pe_ttm.valor);
    expect(m.distancia_ath.valor).toBeLessThanOrEqual(0); expect(m.drawdown_maximo.valor).toBeLessThan(0); expect(m.drawdown_maximo.valor).toBeLessThanOrEqual(m.distancia_ath.valor);
    expect(m.rango_52s.valor.min).toBeLessThanOrEqual(m.precio.valor); expect(m.rango_52s.valor.max).toBeGreaterThanOrEqual(m.precio.valor);
  }
  const b = F.mercado('SOLM'); expect(b.ev_ebitda.valor).toBeNull(); expect(b.ev_ebitda.motivo).toBe('no aplica (banco)'); expect(b.margenes.valor.bruto).toBeNull();
  expect(F.mercado('KAEL').ev_ebitda.valor).toBeGreaterThan(5);
  expect(F.mercado('KAEL', { monedaFinanciera: 'BRL' }).moneda_financiera).toBe('BRL');
  expect(F.mercado('KAEL', { pef: null }).pe_forward_ntm.valor).toBeNull();
  expect(F.mercado('KAEL', { epsTtmNegativo: true }).pe_ttm.motivo).toBe('n/s');
  expect(F.mercado('KAEL', { stale: '2026-12-01' }).stale_since).toBe('2026-12-01');
});

test('pares-mercado.json ampliado: 3 pares por empresa, campos viejos y nuevos', () => {
  const pm = F.paresMercado(), man = F.manual();
  expect(pm.v).toBe(1); expect(pm.generado).toBe(F.HOY);
  for (const T of F.TICKERS) {
    expect(man.empresas[T].pares.length, T).toBe(3);
    for (const q of man.empresas[T].pares) expect(pm.empresas[q], `${T} → par ${q}`).toBeTruthy();
  }
  for (const [t, p] of Object.entries(pm.empresas)) {
    for (const k of CLAVES_PAR_VIEJAS.concat(CLAVES_PAR_NUEVAS)) expect(p, `${t}.${k}`).toHaveProperty(k);
    for (const k of CLAVES_PAR_VIEJAS.filter(x => !['nombre', 'moneda', 'moneda_financiera'].includes(x)).concat(CLAVES_PAR_NUEVAS)) expect(esCampo(p[k]), `${t}.${k}`).toBe(true);
    expect(typeof p.financiera).toBe('boolean');
    expect(p.pf.valor).toBeNull(); expect(p.pf.motivo).toBe('sin dato comparable');
    if (p.financiera) for (const k of ['ev_ebitda', 'ev_ventas', 'pf', 'pocf', 'pebit', 'margen_bruto']) { expect(p[k].valor, `${t}.${k}`).toBeNull(); expect(p[k].motivo).toBe(k === 'pf' ? 'sin dato comparable' : 'no aplica (banco)'); }
    else { expect(p.ps.valor).toBeGreaterThan(0); expect(p.margen_bruto.valor).toBeGreaterThan(p.margen_operativo.valor); }
  }
  expect(pm.empresas.BANQ.financiera).toBe(true); expect(pm.empresas.SOLM.financiera).toBe(true); expect(pm.empresas.HALO.financiera).toBe(false);
  expect(pm.empresas.DASL.pe_ttm.valor).toBeNull(); expect(pm.empresas.DASL.pe_ttm.motivo).toBe('n/s');   // un par con n/s
  expect(pm.empresas.CHRP.stale_since).toBe('2026-12-04');   // un par que el job no pudo bajar hoy
  expect(pm.empresas.HALO.pe_ttm.valor).toBe(F.mercado('HALO').pe_ttm.valor);
});

test('sector-mercado.json: 2 sectores (12 y 9 miembros), cuartiles, n/s, menos de 5 y stale', () => {
  const s = F.sectorMercado();
  expect(s.v).toBe(1); expect(s.generado).toBe(F.HOY); expect(Object.keys(s.sectores)).toEqual(['pagos', 'banco']);
  const cuant = (v, q) => { const o = v.slice().sort((a, b) => a - b), p = (o.length - 1) * q, i = Math.floor(p); return i + 1 < o.length ? o[i] + (o[i + 1] - o[i]) * (p - i) : o[i]; };
  for (const [id, n] of [['pagos', 12], ['banco', 9]]) {
    const S = s.sectores[id];
    expect(typeof S.nombre).toBe('string'); expect(S.n).toBe(n); expect(Object.keys(S.miembros).length).toBe(n);
    for (const [t, m] of Object.entries(S.miembros)) { for (const k of MULT) expect(m, `${id}.${t}.${k}`).toHaveProperty(k); expect(esFecha(m.fecha)).toBe(true); }
    for (const k of MULT.concat(['pf', 'fy'])) {
      const e = S.mult[k];
      expect(Object.keys(e)).toEqual(expect.arrayContaining(['med', 'p25', 'p75', 'min', 'max', 'n', 'n_excluidos']));
      expect(e.n + e.n_excluidos, `${id}.${k}`).toBe(n);
      if (k === 'pf' || k === 'fy') { expect(e).toMatchObject({ med: null, p25: null, p75: null, min: null, max: null, n: 0, n_excluidos: n, motivo: 'sin dato comparable' }); continue; }
      const val = Object.values(S.miembros).map(m => m[k]).filter(esNum);
      expect(e.n).toBe(val.length);
      if (e.n >= 5) {
        expect(e.motivo).toBeUndefined();
        expect(Math.abs(e.med - cuant(val, 0.5))).toBeLessThan(0.006); expect(Math.abs(e.p25 - cuant(val, 0.25))).toBeLessThan(0.006); expect(Math.abs(e.p75 - cuant(val, 0.75))).toBeLessThan(0.006);
        expect(e.min).toBeLessThanOrEqual(e.p25); expect(e.p25).toBeLessThanOrEqual(e.med); expect(e.med).toBeLessThanOrEqual(e.p75); expect(e.p75).toBeLessThanOrEqual(e.max);
      } else { expect([e.med, e.p25, e.p75]).toEqual([null, null, null]); expect(e.motivo).toBe('menos de 5 empresas con dato'); }
    }
  }
  const P = s.sectores.pagos, B = s.sectores.banco;
  expect(P.mult.pe.n_excluidos).toBe(1); expect(P.miembros.YLPQ.pe).toBeNull(); expect(P.miembros.YLPQ.ey).toBeNull();   // el n/s
  expect(P.mult.pebit.n).toBeLessThan(5); expect(P.mult.pebit.med).toBeNull();                                          // menos de 5 con dato
  expect(P.mult.pe.n).toBe(11); expect(P.mult.pe.med).not.toBeNull();
  expect(Object.values(P.miembros).filter(m => m.stale_since).length).toBe(0);
  expect(Object.entries(B.miembros).filter(([, m]) => m.stale_since).map(([t]) => t)).toEqual(['FJZA']);                // el stale_since
  for (const k of ['ev', 'evs', 'pocf', 'pebit']) { expect(B.mult[k].n).toBe(0); expect(B.mult[k].motivo).toBe('menos de 5 empresas con dato'); }   // bancos: sin EV
  expect(B.miembros.SOLM.ev).toBeNull();
  expect(P.miembros.KAEL.pe).toBe(F.mercado('KAEL').pe_ttm.valor); expect(P.miembros.KAEL.pef).toBe(F.mercado('KAEL').pe_forward_ntm.valor);
  expect(Math.abs(P.miembros.KAEL.ey - 100 / P.miembros.KAEL.pe)).toBeLessThan(0.01);
  // los miembros salen de las listas de radar-manual.json
  const man = F.manual();
  expect(Object.keys(P.miembros)).toEqual(man.sectores.pagos.miembros); expect(Object.keys(B.miembros)).toEqual(man.sectores.banco.miembros);
});

test('radar-manual.json y radar-config.json: sectores (uno sin aprobar), bancos y pares', () => {
  const m = F.manual(), c = F.config();
  expect(m.v).toBe(1);
  expect(m.sectores.pagos.aprobado).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(m.sectores.mkt.aprobado).toBeNull();
  for (const [id, S] of Object.entries(m.sectores)) { expect(S.miembros.length).toBeGreaterThanOrEqual(id === 'banco' ? 9 : 10);   // §1.5 pide 10 a 30; §6 pide un sector de 9 a propósito (borde)
     expect(S.miembros.length).toBeLessThanOrEqual(30); expect(typeof S.nombre).toBe('string'); }
  expect(m.empresas.KAEL.sector).toBe('pagos'); expect(m.empresas.TRYX.sector).toBe('mkt'); expect(m.sectores[m.empresas.SOLM.sector]).toBeTruthy();
  expect(m.sectores.pagos.miembros).toContain('KAEL');
  expect(m.empresas.KAEL.wacc.valor).toBeGreaterThan(0); expect(m.empresas.KAEL.wacc.valor).toBeLessThan(0.2); expect(m.empresas.KAEL.wacc.fecha_dato).toMatch(/^\d{4}-/);
  expect(m.empresas.QUBE.regla40).toBe(true);
  expect(m.financieras_pares).toEqual(expect.arrayContaining(['BANQ', 'ITAX'])); expect(m.financieras_pares).not.toContain('KAEL');
  expect(c.empresas.length).toBe(10); expect(c.kpis_generales.length).toBeGreaterThan(30);
  for (const e of c.empresas) { expect(e.kpis_especificos.length).toBe(2); expect(/^[A-Z]{2,5}$/.test(e.ticker)).toBe(true); }
});

test('pe-forward-sa.json: serie de 20 y serie_completa de 24 trimestres', () => {
  const sa = F.peSa();
  expect(sa.v).toBe(1); expect(esFecha(sa.generado)).toBe(true);
  for (const T of F.TICKERS) {
    const e = sa.empresas[T], n = T === 'VTRA' ? 9 : 24;
    expect(e.actual, T).toBe(F.mercado(T).pe_forward_ntm.valor);
    expect(e.serie_completa.length, T).toBe(n); expect(e.serie).toEqual(e.serie_completa.slice(-20));
    expect(ascendente(e.serie_completa.map(p => p[0]))).toBe(true); expect(e.serie_completa.every(p => esFecha(p[0]) && p[1] > 0)).toBe(true);
    expect(e.serie_completa[n - 1][0]).toBe(F.ULT_FIN); expect(Math.abs(e.serie_completa[n - 1][1] / e.actual - 1)).toBeLessThan(0.1);
    expect(e.media_5a).toBeGreaterThan(0); expect(e.mediana_5a).toBeGreaterThan(0); expect(e.trimestres).toBe(e.serie.length); expect(e.desde).toBe(e.serie[0][0]);
  }
});

test('tasa-10a.json: % diario de 10 años, último valor entre 0 y 20', () => {
  const t = F.tasa10a();
  expect(Object.keys(t).sort()).toEqual(['cierres', 'desde', 'generado', 'simbolo', 'unidad', 'v']);
  expect(t.simbolo).toBe('^TNX'); expect(t.unidad).toBe('%'); expect(t.generado).toBe(F.HOY); expect(t.desde).toBe(t.cierres[0][0]);
  expect(ascendente(t.cierres.map(c => c[0]))).toBe(true); expect(t.cierres.every(c => esFecha(c[0]) && esNum(c[1]) && c[1] > 0 && c[1] < 20)).toBe(true);
  expect(dias(t.desde, F.HOY)).toBeGreaterThanOrEqual(10 * 365);
  const u = t.cierres[t.cierres.length - 1]; expect(u[0]).toBe(F.HOY); expect(u[1]).toBeGreaterThan(0); expect(u[1]).toBeLessThan(20);
  expect(t.cierres.every(c => c[0] !== '2025-12-25')).toBe(true);
});

test('kpis-<T>.json: eps_ajustado y crecimiento a moneda constante por trimestre', () => {
  for (const T of F.TICKERS) {
    const k = F.kpis(T), h = F.historia(T).trimestres, claves = Object.keys(k.trimestres);
    expect(k.v).toBe(1); expect(k.ticker).toBe(T); expect(claves).toEqual(['2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3']);
    for (const c of claves) {
      const q = k.trimestres[c], fila = h.find(t => t.fin === q.fecha_fin);
      expect(fila, `${T} ${c}`).toBeTruthy();
      expect(q.kpis.eps_ajustado.valor).toBeGreaterThan(fila.eps_diluido); expect(q.kpis.eps_ajustado.unidad).toBe('USD');
      expect(esNum(q.kpis.crecimiento_de_ingresos_a_moneda_constante.valor)).toBe(true); expect(q.kpis.crecimiento_de_ingresos_a_moneda_constante.unidad).toBe('%');
      expect(Object.keys(q.kpis).length).toBe(4);
      for (const kp of Object.values(q.kpis)) { expect(kp.fuente.url).toMatch(/^https:\/\/example\.test\//); expect(kp.fuente.cita).toBeTruthy(); }
    }
    expect(Object.keys(k.trimestres['2026-Q3'].kpis)).toEqual(expect.arrayContaining(F.config().empresas.find(e => e.ticker === T).kpis_especificos.map(x => x.id)));
  }
});

test('determinismo: dos llamadas dan lo mismo y lo devuelto se puede mutar sin afectar a la siguiente', () => {
  const a = F.precio('NOVA'), b = F.precio('NOVA'); expect(a).toEqual(b);
  a.cierres[0][1] = -1; a.cierres.pop();
  expect(F.precio('NOVA')).toEqual(b);
  const h = F.historia('ZENT'); h.trimestres[5].ingresos = 1; expect(F.historia('ZENT').trimestres[5].ingresos).not.toBe(1);
  expect(F.sectorMercado()).toEqual(F.sectorMercado()); expect(F.paresMercado()).toEqual(F.paresMercado()); expect(F.peSa()).toEqual(F.peSa());
  const arch = F.archivos();
  expect(Object.keys(arch)).toEqual(expect.arrayContaining(['radar-config.json', 'radar-manual.json', 'pares-mercado.json', 'sector-mercado.json', 'pe-forward-sa.json', 'tasa-10a.json', 'precio-KAEL.json', 'historia-VTRA.json', 'mercado-SOLM.json', 'kpis-HALO.json']));
  expect(Object.keys(arch).every(n => /^[A-Za-z0-9_-]+\.json$/.test(n))).toBe(true);
});
