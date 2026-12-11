// Radar A v3 — múltiplos diarios (radar-valuacion.js, ticket C1), en Node, con datos INVENTADOS (tests/fixtures/radar-a.js y casos armados acá).
// Cubre: TTM por fecha de presentación («sin mirar el futuro»), trimestres de Yahoo sin fecha (fin + 45), trimestres no consecutivos,
// EPS ≤ 0 (hueco contado, sin interpolar), split, banco, moneda distinta, P/E adelantado de Stock Analysis (trimestral) y PEG.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const V = require(path.join(__dirname, '..', 'radar-valuacion.js'));
const D = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro: una sola vez'); });

// ── casos sintéticos ──
const q = (fin, presentado, over = {}) => Object.assign({ fin, presentado, fuente: 'sec', ingresos: 100, utilidad_operativa: 30, utilidad_neta: 20, eps_diluido: 1, cfo: 40, fcf: 25, da: 5, deuda: 200, caja: 50, acciones_diluidas: 10 }, over);
// 6 trimestres de 2024-03-31 a 2025-06-30; el EPS crece: 1, 1, 1, 1, 2, 2 (así se nota cuál TTM se usó).
const SIN = () => [
  q('2024-03-31', '2024-05-05', { eps_diluido: 1 }), q('2024-06-30', '2024-08-05', { eps_diluido: 1 }), q('2024-09-30', '2024-11-05', { eps_diluido: 1 }),
  q('2024-12-31', '2025-02-05', { eps_diluido: 1 }), q('2025-03-31', '2025-05-10', { eps_diluido: 2 }), q('2025-06-30', '2025-08-10', { eps_diluido: 2 }),
];
const H = trimestres => ({ v: 1, ticker: 'TEST', trimestres });
const sumEps = (h, fecha) => V.ttmVigente(h, fecha, t => t.eps_diluido);
const dia = (s, f) => { const p = s.s.find(x => x[0] === f); return p ? p[1] : undefined; };
const precioDe = (fechas, c = 40) => ({ v: 1, ticker: 'TEST', moneda: 'USD', ajuste: 'splits', cierres: fechas.map(f => [f, typeof c === 'function' ? c(f) : c]) });

test.describe('ttmVigente (§3.1)', () => {
  test('sin mirar el futuro: un día antes de `presentado` usa el TTM anterior; el día de `presentado` ya usa el nuevo', () => {
    const h = H(SIN());
    const antes = sumEps(h, '2025-05-09'), ese = sumEps(h, '2025-05-10');
    expect(antes.v).toBe(4);                                                   // 2024-Q1…Q4 (el de 2025-03-31 todavía no se presentó)
    expect(antes.trimestres).toEqual(['2024-03-31', '2024-06-30', '2024-09-30', '2024-12-31']);
    expect(ese.v).toBe(5);                                                      // 2024-Q2…2025-Q1: 1 + 1 + 1 + 2
    expect(ese.trimestres[3]).toBe('2025-03-31');
    expect(sumEps(h, '2025-08-09').v).toBe(5);                                  // un día antes del siguiente
    expect(sumEps(h, '2025-08-10').v).toBe(6);                                  // 1 + 1 + 2 + 2
  });
  test('faltan trimestres conocidos → null con motivo (no arrastra nada)', () => {
    const h = H(SIN());
    expect(sumEps(h, '2025-01-31')).toMatchObject({ v: null, motivo: 'faltan 4 trimestres seguidos' });   // el 4.º se presenta el 2025-02-05
    expect(sumEps(h, '2025-02-05').v).toBe(4);
    expect(sumEps(H([]), '2025-01-01').v).toBeNull();
    expect(sumEps({}, '2025-01-01').v).toBeNull();
  });
  test('trimestres de Yahoo sin fecha de presentación: se conocen en fin + 45 días', () => {
    const ts = SIN().map(t => ({ ...t, presentado: null, fuente: 'yahoo' }));
    const h = H(ts);
    // 2024-12-31 + 45 = 2025-02-14
    expect(sumEps(h, '2025-02-13').v).toBeNull();
    expect(sumEps(h, '2025-02-14').v).toBe(4);
    // 2025-03-31 + 45 = 2025-05-15
    expect(sumEps(h, '2025-05-14').v).toBe(4);
    expect(sumEps(h, '2025-05-15').v).toBe(5);
  });
  test('4 conocidos pero no consecutivos (falta uno en el medio) → null', () => {
    const ts = SIN(); ts.splice(2, 1);   // sin 2024-09-30
    expect(sumEps(H(ts), '2025-05-10')).toMatchObject({ v: null, motivo: 'faltan 4 trimestres seguidos' });
  });
  test('si la base falta en alguno de los 4 → null con motivo «sin dato» (no suma 0)', () => {
    const ts = SIN(); ts[3].eps_diluido = null;
    expect(sumEps(H(ts), '2025-02-05')).toMatchObject({ v: null, motivo: 'sin dato' });
  });
  test('acepta la lista de trimestres sin el sobre, en cualquier orden', () => {
    const ts = SIN().reverse();
    expect(sumEps(ts, '2025-05-10').v).toBe(5);
  });
});

test.describe('seriesMultiplos · diarios', () => {
  const dias = ['2025-02-04', '2025-02-05', '2025-05-09', '2025-05-10', '2025-08-09', '2025-08-10'];
  const emp = { ticker: 'TEST', financiera: false };
  const merc = { ticker: 'TEST', moneda: 'USD', moneda_financiera: 'USD', eps_cagr_2a: { valor: 0.1 } };
  const arma = (over = {}) => V.seriesMultiplos(Object.assign({ precio: precioDe(dias), historia: H(SIN()), mercado: merc, peSa: null, emp }, over));

  test('el EPS de un trimestre no entra antes de su `presentado`: el P/E del día anterior usa el TTM anterior', () => {
    const r = arma();
    expect(dia(r.pe, '2025-02-04')).toBeUndefined();            // todavía no hay 4 trimestres conocidos: no hay punto (ni cero)
    expect(dia(r.pe, '2025-02-05')).toBeCloseTo(40 / 4, 10);
    expect(dia(r.pe, '2025-05-09')).toBeCloseTo(40 / 4, 10);    // un día antes de presentar 2025-Q1: sigue el TTM viejo (EPS 4)
    expect(dia(r.pe, '2025-05-10')).toBeCloseTo(40 / 5, 10);    // el día de la presentación entra el nuevo (EPS 5)
    expect(dia(r.pe, '2025-08-09')).toBeCloseTo(40 / 5, 10);
    expect(dia(r.pe, '2025-08-10')).toBeCloseTo(40 / 6, 10);
    expect(r.pe.desde).toBe('2025-02-05');
    expect(r.pe.now).toBeCloseTo(40 / 6, 10);
    expect(r.pe.now).toBe(r.pe.s[r.pe.s.length - 1][1]);
    expect(r.pe).toMatchObject({ k: 'pe', frecuencia: 'diaria', inv: false, ns: 0 });
    expect(r.pe.base).toBe('ganancia de los últimos 12 meses');
  });
  test('el balance (acciones, deuda, caja) también es el del último trimestre CONOCIDO ese día', () => {
    const ts = SIN(); ts[4].acciones_diluidas = 20; ts[4].deuda = 400;   // 2025-Q1 (se presenta el 2025-05-10)
    const r = arma({ historia: H(ts) });
    // ps = c × acc ÷ TTM(ingresos) = 40 × 10 ÷ 400 antes; 40 × 20 ÷ 400 desde la presentación
    expect(dia(r.ps, '2025-05-09')).toBeCloseTo(1, 10);
    expect(dia(r.ps, '2025-05-10')).toBeCloseTo(2, 10);
    // evs = (c × acc + deuda − caja) ÷ ingresos
    expect(dia(r.evs, '2025-05-09')).toBeCloseTo((400 + 200 - 50) / 400, 10);
    expect(dia(r.evs, '2025-05-10')).toBeCloseTo((800 + 400 - 50) / 400, 10);
  });
  test('fórmulas de cada múltiplo con cifras redondas', () => {
    const r = arma(), f = '2025-02-05';   // TTM = 4 trimestres iguales: ingresos 400, EBIT 120, CFO 160, FCF 100, EBITDA 140, EPS 4; acc 10; deuda 200; caja 50
    expect(dia(r.pe, f)).toBeCloseTo(40 / 4, 10);
    expect(dia(r.ps, f)).toBeCloseTo(400 / 400, 10);
    expect(dia(r.pebit, f)).toBeCloseTo(400 / 120, 10);
    expect(dia(r.pocf, f)).toBeCloseTo(400 / 160, 10);
    expect(dia(r.pf, f)).toBeCloseTo(400 / 100, 10);
    expect(dia(r.ev, f)).toBeCloseTo((400 + 200 - 50) / 140, 10);
    expect(dia(r.evs, f)).toBeCloseTo((400 + 200 - 50) / 400, 10);
    expect(dia(r.ey, f)).toBeCloseTo(100 / (40 / 4), 10);
    expect(dia(r.fy, f)).toBeCloseTo(100 / (400 / 100), 10);
    expect(r.ey.inv).toBe(true); expect(r.fy.inv).toBe(true);
  });
  test('EPS ≤ 0: el día queda afuera (sin interpolar), se cuenta en `ns`, y ey sigue al P/E', () => {
    const ts = SIN(); ts[4].eps_diluido = -10; ts[5].eps_diluido = -10;   // desde 2025-05-10 el TTM = 1 + 1 − 10 + ... < 0
    const r = arma({ historia: H(ts) });
    expect(dia(r.pe, '2025-05-09')).toBeCloseTo(10, 10);
    expect(dia(r.pe, '2025-05-10')).toBeUndefined();
    expect(dia(r.pe, '2025-08-10')).toBeUndefined();
    expect(r.pe.ns).toBe(3);   // 2025-05-10, 2025-08-09 y 2025-08-10
    expect(r.pe.s.map(p => p[0])).toEqual(['2025-02-05', '2025-05-09']);   // sin hueco rellenado
    expect(r.pe.now).toBeNull();                                            // el ÚLTIMO cierre (2025-08-10) es n/s: no se arrastra el 10 viejo
    expect(r.pe.nowMotivo).toBe('n/s');
    expect(dia(r.ey, '2025-05-10')).toBeUndefined();
    expect(r.ey.ns).toBe(3); expect(r.ey.now).toBeNull(); expect(r.ey.nowMotivo).toBe('n/s');
    expect(r.ps.ns).toBe(0);                                                // los demás múltiplos no se ven afectados
    expect(r.ps.now).not.toBeNull(); expect(r.ps.nowMotivo).toBeUndefined();
  });
  test('now = múltiplo del ÚLTIMO cierre: si ese día es n/s queda null con motivo, en todos los diarios (nunca el último valor viejo)', () => {
    // 2025-03-01: P/E 2,5 (EPS TTM 16). 2025-06-01: se presentó un trimestre con pérdida y el TTM pasa a −7.
    const ts = [q('2024-03-31', '2024-05-05', { eps_diluido: 4 }), q('2024-06-30', '2024-08-05', { eps_diluido: 4 }), q('2024-09-30', '2024-11-05', { eps_diluido: 4 }),
      q('2024-12-31', '2025-02-05', { eps_diluido: 4 }), q('2025-03-31', '2025-05-10', { eps_diluido: -23, utilidad_operativa: -1000, cfo: -1000, fcf: -1000, ingresos: -1000, da: 0 })]   // cifras extremas: todas las bases pasan a ≤ 0;
    const r = V.seriesMultiplos({ precio: precioDe(['2025-03-01', '2025-06-01']), historia: H(ts), mercado: merc, peSa: null, emp });
    expect(dia(r.pe, '2025-03-01')).toBeCloseTo(2.5, 10);
    expect(r.pe.s.length).toBe(1);                       // el valor viejo sigue en la serie…
    expect(r.pe.now).toBeNull();                          // …pero NO es el «hoy»
    expect(r.pe.nowMotivo).toBe('n/s');
    expect(r.pe.ns).toBe(1);
    for (const k of ['ey', 'ps', 'pebit', 'pocf', 'pf', 'ev']) { expect(r[k].now, k).toBeNull(); expect(r[k].nowMotivo, k).toBe('n/s'); expect(r[k].s.length, k).toBe(1); }
    expect(r.fy.now).toBeNull(); expect(r.fy.nowMotivo).toBe('n/s');
    // Control: con el último cierre válido, now es ese valor y no hay motivo.
    const ok = V.seriesMultiplos({ precio: precioDe(['2025-03-01', '2025-04-01']), historia: H(ts), mercado: merc, peSa: null, emp });
    expect(ok.pe.now).toBeCloseTo(2.5, 10); expect(ok.pe.nowMotivo).toBeUndefined();
  });
  test('now null con motivo también si el último cierre no tiene TTM ni dato (no solo n/s)', () => {
    const sinTtm = V.seriesMultiplos({ precio: precioDe(['2024-06-01']), historia: H(SIN()), mercado: merc, peSa: null, emp });
    expect(sinTtm.pe.now).toBeNull(); expect(sinTtm.pe.nowMotivo).toBe('faltan 4 trimestres seguidos');   // 1 trimestre conocido ese día
    const ts = SIN(); ts[3].eps_diluido = null;
    const sinDato = V.seriesMultiplos({ precio: precioDe(['2025-02-04', '2025-02-05']), historia: H(ts), mercado: merc, peSa: null, emp });
    expect(sinDato.pe.now).toBeNull(); expect(sinDato.pe.nowMotivo).toBe('sin dato');
    expect(V.seriesMultiplos({ precio: { cierres: [] }, historia: H(SIN()), mercado: merc, peSa: null, emp }).pe.nowMotivo).toBe('sin precio');
  });
  test('P/E > 500 también es n/s', () => {
    const ts = SIN().map(t => ({ ...t, eps_diluido: 0.01 }));              // TTM 0,04 → 40 / 0,04 = 1000
    const r = arma({ historia: H(ts) });
    expect(r.pe.s).toEqual([]); expect(r.pe.ns).toBe(5);   // los 5 días con 4 trimestres conocidos (el 1.º no tiene TTM y no cuenta)
     expect(r.pe.now).toBeNull(); expect(r.pe.na).toMatch(/n\/s/);
  });
  test('split: con precio y EPS ya llevados a la base actual, la serie es continua alrededor del split', () => {
    // Split 4:1 el 2025-03-01. Precio ajustado: 40 antes y después; EPS y acciones ya en base nueva (acciones ×4 en el balance posterior no importa para el P/E).
    const fechas = ['2025-02-27', '2025-02-28', '2025-03-03', '2025-03-04'];
    const r = V.seriesMultiplos({ precio: precioDe(fechas, 40), historia: H(SIN()), mercado: merc, peSa: null, emp });
    const v = fechas.map(f => dia(r.pe, f));
    expect(v.every(x => x !== undefined)).toBe(true);
    expect(Math.max(...v) - Math.min(...v)).toBeCloseTo(0, 10);
    // Contraejemplo: si el precio NO estuviera ajustado (160 antes del split) la serie saltaría 4x: el módulo no lo corrige ni lo oculta.
    const mal = V.seriesMultiplos({ precio: precioDe(fechas, f => (f < '2025-03-01' ? 160 : 40)), historia: H(SIN()), mercado: merc, peSa: null, emp });
    expect(dia(mal.pe, '2025-02-28') / dia(mal.pe, '2025-03-03')).toBeCloseTo(4, 10);
  });
  test('split en datos de fixture (KAEL 4:1 el 2022-06-06): sin saltos en los días de alrededor', () => {
    const T = 'KAEL', pr = D.precio(T), hi = D.historia(T), emp2 = D.config().empresas.find(e => e.ticker === T);
    expect(hi.splits_aplicados[0]).toMatchObject({ fecha: '2022-06-06', factor: 4 });
    const r = V.seriesMultiplos({ precio: pr, historia: hi, mercado: D.mercado(T), peSa: D.peSa(), emp: emp2 });
    const i = r.pe.s.findIndex(p => p[0] >= '2022-06-06');
    expect(i).toBeGreaterThan(5);
    for (let k = i - 5; k < i + 5; k++) expect(Math.abs(Math.log(r.pe.s[k + 1][1] / r.pe.s[k][1]))).toBeLessThan(0.1);   // un 4:1 sin ajustar movería ln 4 = 1,39
    const iEps = r.pe.s.findIndex(p => p[0] >= '2022-06-06');
    expect(r.pe.s[iEps][1]).toBeGreaterThan(5); expect(r.pe.s[iEps][1]).toBeLessThan(80);
  });
  test('banco: EV, EV/Ventas, P/FCF, rendimiento de caja, P/OCF y P/EBIT quedan en `na` con motivo; P/E, P/S y rendimiento de ganancias siguen', () => {
    const r = arma({ emp: { ticker: 'TEST', financiera: true } });
    for (const k of ['ev', 'evs', 'pf', 'fy', 'pocf', 'pebit']) {
      expect(r[k].na).toBe('No aplica a bancos: su deuda es la materia prima del negocio');
      expect(r[k].s).toEqual([]); expect(r[k].now).toBeNull();
    }
    for (const k of ['pe', 'ps', 'ey']) { expect(r[k].na).toBeUndefined(); expect(r[k].s.length).toBeGreaterThan(0); }
  });
  test('banco en fixture (SOLM): lo mismo con datos completos', () => {
    const T = 'SOLM', emp2 = D.config().empresas.find(e => e.ticker === T);
    const r = V.seriesMultiplos({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), peSa: D.peSa(), emp: emp2 });
    expect(emp2.financiera).toBe(true);
    expect(r.ev.na).toMatch(/No aplica a bancos/); expect(r.pf.na).toMatch(/No aplica a bancos/); expect(r.fy.na).toMatch(/No aplica a bancos/);
    expect(r.pe.s.length).toBeGreaterThan(1000); expect(r.pe.now).toBeGreaterThan(0);
  });
  test('moneda de las ganancias ≠ moneda del precio: todos los diarios `na` (no se mezclan)', () => {
    const r = arma({ mercado: { ...merc, moneda: 'USD', moneda_financiera: 'EUR' } });
    for (const k of ['pe', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs', 'ey', 'fy']) { expect(r[k].na).toBe('no comparable: ganancias en EUR, precio en USD'); expect(r[k].s).toEqual([]); }
  });
  test('sin 4 trimestres: la serie empieza cuando los hay (`desde`), nada antes ni interpolado (VTRA: 9 trimestres, 4 de Yahoo sin fecha)', () => {
    const T = 'VTRA', emp2 = D.config().empresas.find(e => e.ticker === T), hi = D.historia(T);
    expect(hi.trimestres.filter(t => t.presentado == null).length).toBe(4);
    const r = V.seriesMultiplos({ precio: D.precio(T), historia: hi, mercado: D.mercado(T), peSa: D.peSa(), emp: emp2 });
    // 4.º trimestre (de Yahoo) → fin + 45
    const cuarto = hi.trimestres[3].fin, d = new Date(Date.parse(cuarto + 'T00:00:00Z') + 45 * 864e5).toISOString().slice(0, 10);
    expect(r.pe.desde >= d).toBe(true);
    expect(r.pe.s.every(p => p[0] >= d)).toBe(true);
    expect(r.pe.desde).toBe(r.pe.s[0][0]);
    // fechas estrictamente crecientes y sin duplicados
    for (let k = 1; k < r.pe.s.length; k++) expect(r.pe.s[k][0] > r.pe.s[k - 1][0]).toBe(true);
  });
  test('`now` de los diarios = último cierre = último punto de `s` (fixture KAEL) y es coherente con el P/E de Yahoo del mismo día', () => {
    const T = 'KAEL', emp2 = D.config().empresas.find(e => e.ticker === T), m = D.mercado(T);
    const r = V.seriesMultiplos({ precio: D.precio(T), historia: D.historia(T), mercado: m, peSa: D.peSa(), emp: emp2 });
    for (const k of ['pe', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs', 'ey', 'fy']) {
      expect(r[k].s.length).toBeGreaterThan(1000);
      expect(r[k].now).toBe(r[k].s[r[k].s.length - 1][1]);
    }
    expect(r.pe.s[r.pe.s.length - 1][0]).toBe(D.precio(T).cierres.slice(-1)[0][0]);
    expect(Math.abs(r.pe.now / m.pe_ttm.valor - 1)).toBeLessThan(0.03);   // control D-CHK
    expect(r.ey.now).toBeCloseTo(100 / r.pe.now, 10);
  });
});

test.describe('seriesMultiplos · adelantado y PEG', () => {
  const T = 'KAEL', emp = D.config().empresas.find(e => e.ticker === T);
  const arma = over => V.seriesMultiplos(Object.assign({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), peSa: D.peSa(), emp }, over));
  test('P/E adelantado: sale de Stock Analysis (serie_completa), trimestral, y nunca del de Yahoo', () => {
    const sa = D.peSa(), m = D.mercado(T);
    m.pe_forward_ntm.valor = 999;   // si se mezclara, se vería
    const r = arma({ peSa: sa, mercado: m }), e = sa.empresas[T];
    expect(r.pef.frecuencia).toBe('trimestral');
    expect(r.pef.s).toEqual(e.serie_completa);
    expect(r.pef.now).toBe(e.actual);
    expect(r.pef.desde).toBe(e.serie_completa[0][0]);
    expect(r.pef.s.length).toBe(24); expect(e.serie.length).toBe(20);
    expect(JSON.stringify(r.pef)).not.toContain('999');
  });
  test('sin `serie_completa` usa `serie`; sin entrada de la empresa → pendiente (no inventa)', () => {
    const sa = D.peSa(); delete sa.empresas[T].serie_completa;
    expect(arma({ peSa: sa }).pef.s.length).toBe(20);
    const sin = D.peSa(); delete sin.empresas[T];
    const r = arma({ peSa: sin });
    expect(r.pef.pend).toBe('P/E adelantado: sin datos de la fuente semanal'); expect(r.pef.s).toEqual([]); expect(r.pef.now).toBeNull();
    expect(arma({ peSa: null }).pef.pend).toBeTruthy();
  });
  test('PEG de hoy = P/E adelantado ÷ (crecimiento esperado × 100); sin historia (`pend`); crecimiento ≤ 0 → na', () => {
    const sa = D.peSa(), m = D.mercado(T), r = arma({ peSa: sa, mercado: m });
    expect(r.peg.now).toBeCloseTo(sa.empresas[T].actual / (m.eps_cagr_2a.valor * 100), 10);
    expect(r.peg.s).toEqual([]); expect(r.peg.pend).toBe('la historia del PEG necesita consenso histórico');
    m.eps_cagr_2a.valor = -0.02;
    const neg = arma({ peSa: sa, mercado: m });
    expect(neg.peg.now).toBeNull(); expect(neg.peg.na).toBe('crecimiento esperado ≤ 0');
  });
  test('devuelve las 11 claves del contrato, cada una con la forma de `Serie`', () => {
    const r = arma();
    expect(Object.keys(r)).toEqual(['pe', 'pef', 'peg', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs', 'ey', 'fy']);
    for (const [k, s] of Object.entries(r)) {
      expect(s.k).toBe(k); expect(Array.isArray(s.s)).toBe(true); expect(typeof s.ns).toBe('number'); expect(typeof s.base).toBe('string');
      expect(['diaria', 'trimestral']).toContain(s.frecuencia); expect(typeof s.inv).toBe('boolean');
    }
  });
});
