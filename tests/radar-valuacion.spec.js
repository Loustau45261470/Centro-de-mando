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

// Datos de la maqueta (index-a-v3.html) volcados con su propio código: series + lo que calcularon st3/zoneOf/implied sobre ellas. Inventados (mismas empresas ficticias de la fixture).
const MQ = {"KAEL":{"p":312.4,"dnR":-0.00615804690868,"ultimo":"2026-12-08","primero":"2021-12-15","mx":{"pe":{"inv":false,"now":30.7009229514,"s":"33.751 33.551 33.242 33.017 33.72 34.253 34.527 35.93 35.809 35.849 36.845 36.205 36.009 35.611 36.504 35.568 34.568 35.242 36.161 36.432 36.991 37.477 37.425 37.746 36.871 37.618 36.588 36.464 37.281 36.13 36.491 36.132 35.651 35.428 36.148 36.047 35.806 35.539 35.958 35.955 36.649 36.985 37.033 36.432 35.848 35.697 35.299 34.879 34.975 34.437 34.839 34.006 33.534 34.112 34.193 33.971 33.789 33.523 32.965 33.656 32.812 33.38 34.149 33.36 33.499 32.872 33.239 33.776 33.752 33.299 32.765 33.251 33.618 34.818 34.367 34.455 34.279 33.066 32.525 31.25 30.806 30.825 30.781 30.165 29.677 30.288 29.228 28.813 28.927 29.516 29.156 29.138 29.491 30.122 30.79 30.278 30.537 30.629 30.925 30.799 31.355 30.28 29.913 29.585 28.453 28.083 27.85 27.671 26.792 27.187 27.368 26.971 27.828 27.954 28.465 29.215 29.026 29.054 29.04 29.053 29.469 28.621 28.181 27.899 27.902 28.711 29.46 29.076 29.247 29.542 29.752 30.055 30.586 30.572 31.026 31.807 32.235 32.47 33.159 33.74 34.603 34.682 34.729 34.652 34.758 35.341 35.099 33.08 33.419 33.502 33.94 34.481 34.107 34.775 34.582 35.137 34.745 34.951 34.502 35.26 35.163 34.895 33.647 34.322 34.863 33.948 34.869 34.19 33.644 33.657 34.062 34.142 34.535 35.124 35.8 36.176 36.56 35.749 36.461 36.279 35.451 36.741 36.376 36.084 35.869 34.507 34.14 34.702 34.545 34.088 32.976 33.792 33.403 33.759 34.434 34.345 33.606 33.369 33.01 33.889 33.401 34.489 34.545 34.411 34.643 33.575 34.364 33.934 34.01 33.924 34.029 35.21 35.309 34.159 35.115 35.865 35.862 34.642 33.823 34.404 34.126 34.196 35.285 35.18 35.539 35.401 35.32 35.397 35.616 36.645 36.231 35.808 35.09 36.23 35.834 35.48 35.302 35.782 35.175 35.851 35.1 35.431 35.686 34.778 33.898 33.914 33.724 32.265 31.85 31.75 31.954 31.36 30.295 30.894 30.763 31.315 31.787 32.68 32.22 32.193 32.698 33.076 33.658 33.302 33.246 33.049 33.351 33.012 32.44 32.333 31.68 32.073 31.702 33.377 33.555 35.268 35.732 35.119 35.525 36.451 36.567 35.759 35.296 35.102 35.351 35.487 35.933 36.116 35.509 36.04 36.352 36.263 36.46 36.3 35.387 35.097 34.615 34.774 33.979 33.466 33.519 32.675 32.886 33.948 33.134 33.011 32.676 32.858 32.808 32.616 32.267 33.263 32.032 32.255 32.79 32.717 32.651 33.011 33.212 32.374 32.43 32.799 33.065 33.745 35.314 34.74 35.134 34.113 34.073 35.265 35.703 36.103 37.027 37.109 35.88 36.53 36.459 37.226 36.349 34.957 34.786 34.231 33.172 33.361 34.124 33.52 33.061 32.89 32.961 32.893 32.648 32.77 32.457 32.251 32.81 33.051 32.509 32.417 32.388 32.816 33.125 34.187 33.541 33.692 33.763 33.982 34.07 33.431 33.267 33.862 34.264 34.957 34.446 35.572 35.892 35.751 35.166 35.104 33.98 34.243 34.787 35.114 35.964 34.222 33.892 34.27 33.837 33.465 34.427 34.367 34.364 34.563 35.08 34.892 35.605 35.3 35.593 35.427 35.045 35.529 36.604 36.005 35.087 35.268 34.728 34.316 34.26 34.218 34.559 33.879 34.296 34.94 35.253 34.907 35.581 34.662 34.285 33.847 33.334 33.551 32.849 33.007 33.377 33.67 33.76 33.164 33.368 33.669 33.963 34.487 35.158 34.761 35.281 36.01 36.247 36.953 38.356 38.617 38.447 37.148 36.956 37.198 36.587 35.888 35.047 35.116 35.357 35.68 35.982 36.769 36.196 36.573 36.715 36.721 36.798 35.899 35.178 35.947 35.97 36.108 35.446 35.01 35.2 35.699 34.873 34.181 34.161 34.823 36.055 36.191 37.797 38.009 38.233 37.68 37.54 37.941 39.008 39.435 39.243 39.196 39.234 38.895 38.773 39.574 40.135 41.58 42.753 43.002 41.936 41.815 41.782 41.779 42.025 41.798 39.968 40.131 40.476 40.198 40.248 41.31 41.375 41.167 40.194 40.706 39.834 39.959 40.306 40.14 40.002 39.14 39.062 39.744 40.177 40.68 41.429 42.245 41.37 40.532 40.423 40.276 40.219 41.245 41.343 41.185 41.414 42.087 41.755 42.824 42.062 41.34 41.515 43.102 43.026 42.79 40.148 39.481 39.614 39.755 40.15 40.151 41.052 41.716 42.645 42.886 42.684 43.018 43.61 42.325 42.264 41.464 40.811 40.812 40.05 40.002 40.284 39.477 39.544 39.752 40.885 41.103 40.928 40.744 40.99 40.167 40.491 41.991 41.166 41.319 40.844 40.915 40.082 39.152 39.641 39.577 39.147 39.144 40.267 41.405 41.63 41.947 41.032 41.051 40.975 40.912 41.301 41.07 39.896 39.185 38.235 37.96 36.975 36.504 36.262 36.55 35.334 35.012 34.797 34.707 34.638 34.443 33.639 33.932 34.701 35.039 35.513 36.076 35.353 35.809 36.297 36.935 36.487 35.96 35.588 36.041 36.08 36.921 37.364 37.204 37.847 37.289 36.205 36.597 37.133 37.789 37.847 38.319 37.706 38.087 38.294 38.079 37.594 36.98 36.291 36.33 35.969 36.02 36.112 36.327 37.368 37.804 38.571 37.548 37.446 36.749 37.079 36.435 37.12 37.455 37.203 37.624 37.54 36.971 36.486 36.386 37.572 37.798 37.889 38.2 38.017 37.513 37.282 38.123 37.887 37.097 37.7 36.91 36.837 36.689 37.841 37.834 38.022 37.712 37.739 37.323 36.41 37.036 36.448 36.267 35.255 35.705 35.76 34.984 35.128 34.747 35.171 34.339 34.858 34.775 36.133 36.72 36.873 35.564 35.815 36.278 36.778 36.333 36.575 35.419 36.23 36.231 35.973 36.894 37.422 37.814 37.745 36.548 36.356 36.484 36.271 36.395 36.405 36.991 36.466 36.578 35.449 36.104 36.568 37.166 37.308 38.689 38.984 39.136 38.149 38.528 38.905 39.193 38.597 38.215 37.02 37.047 37.56 37.233 37.669 38.04 37.862 38.397 38.662 39.061 40.136 40.777 40.983 40.538 40.377 40.823 41.179 40.765 40.845 40.249 38.629 39.644 39.406 38.836 38.545 38.806 39.389 39.474 40.261 39.982 39.202 39.237 38.045 38.285 37.288 37.944 37.938 37.514 37.88 37.261 36.301 36.543 36.587 36.846 36.24 34.963 35.158 35.303 35.219 34.95 34.387 34.806 34.089 33.586 33.396 34.008 33.395 32.232 32.282 32.295 31.896 32.301 31.726 31.896 32.292 32.092 31.255 31.975 32.038 32.616 32.599 33.515 32.965 32.932 34.056 33.399 32.746 32.433 32.391 32.031 31.57 32.838 32.503 32.184 31.284 31.359 31.173 31.039 30.831 30.431 29.89 29.662 30.205 30.59 30.412 29.837 30.029 30.167 30.511 30.21 31.373 31.364 30.871 31.063 31.926 32.825 33.32 33.124 32.419 32.289 33.112 31.027 30.037 30.87 30.737 30.799 31.266 31.982 32.37 32.449 31.677 31.24 32.744 32.969 32.228 31.043 31.242 30.467 31.002 31.405 31.422 31.06 30.507 31.053 30.644 30.641 30.469 30.029 30.121 30.54 30.215 30.658 29.595 30.002 30.394 30.416 31.244 32.273 32.332 32.584 32.943 32.674 33.347 33.626 32.686 32.686 33.234 33.197 32.072 31.677 32.491 31.977 32.071 32.65 32.294 31.349 30.644 30.362 29.618 29.65 30.12 29.903 29.474 29.527 29.086 29.174 29.345 28.691 29.101 29.351 29.08 29.404 28.693 28.737 28.745 29.736 30.196 30.932 30.344 30.91 31.177 31.248 30.166 31.442 31.811 32.508 32.489 32.3 32.576 33.673 34.327 34.28 34.186 34.308 35.49 35.444 35.767 35.571 35.484 36.02 36.86 36.805 36.384 36.814 36.189 36.006 35.749 34.78 34.819 35.647 34.984 35.603 34.342 35.304 34.782 34.625 34.47 33.98 33.271 33.34 33.307 32.877 32.946 32.99 33.546 34.429 34.315 34.68 34.655 33.646 33.425 32.744 31.942 32.274 31.664 31.933 31.801 32.528 32.398 32.5 32.8 32.985 33.043 32.852 33.558 33.339 33.721 33.734 32.859 32.793 32.592 32.222 31.938 31.162 31.592 30.536 30.461 30.174 29.601 29.409 29.881 30.455 30.332 29.886 29.626 29.726 29.882 28.798 28.725 29.166 29.637 29.283 28.886 28.815 27.926 27.773 28.236 28.458 29.038 29.424 29.579 29.869 29.965 29.887 30.359 29.809 29.811 29.824 30.015 31.365 30.722 30.618 30.523 30.832 30.464 30.28 29.521 29.575 29.719 29.89 29.767 29.95 31.002 31.074 31.209 31.437 30.91 32.008 32.386 32.568 32.655 33.325 33.181 33.12 33.115 33.575 33.076 32.216 31.999 32.169 32.826 32.645 33.446 33.753 33.416 33.225 33.359 33.139 32.63 33.179 32.426 31.826 31.676 31.399 31.045 30.636 30.082 30.266 30.01 30.176 30.017 30.608 30.637 30.507 29.816 30.856 30.355 31.38 32.327 32.258 33.383 32.615 32.913 32.996 33.216 33.453 33.629 34.28 33.392 34.153 34.053 33.632 33.491 32.816 31.61 31.945 33.227 32.763 31.658 31.784 32.032 31.968 31.915 33.148 33.29 33.397 33.323 33.538 33.339 33.13 34.001 33.528 33.671 32.535 33.165 33.857 33.46 34.109 33.657 33.665 33.211 32.164 32.452 30.878 31.586 31.187 30.635 30.071 29.824 29.875 30.217 29.921 30.841 31.333 30.856 31.164 30.806 30.859 30.168 30.499 30.463 30.129 29.817 29.596 29.623 29.236 28.515 28.154 28.019 28.401 28.099 27.94 27.825 28.427 28.506 28.998 28.184 28.07 28.52 28.414 27.73 27.499 27.418 28.261 27.383 27.98 29.381 29.159 29.262 29.24 29.669 30.379 31.823 32.664 32.566 31.626 31.096 31.68 31.5 30.876 31.316 31.687 32.207 31.513 31.675 31.133 31.002 30.533 30.594 30.641 29.774 30.465 30.623 30.643 29.91 29.509 29.493 28.914 28.24 28.218 28.193 28.502 28.647 29.15 29.432 30.044 29.379 29.232 29.402 28.975 29.718 30.048 29.889 30.165 29.707 29.329 28.975 29.47 29.083 28.96 28.825 28.208 27.981 27.482 26.905 27.082 26.558 27.274 26.406 26.609 26.963 26.943 27.099 26.984 27.366 27.783 27.949 27.895 28.392 28.449 28.348 28.152 28.698 28.855 29.095 28.746 28.73 28.444 29.001 29.262 28.392 29.155 29.156 29.226 28.703 29.132 28.813 28.815 28.855 29.609 29.476 29.398 28.734 29.4 27.971 28.231 28.096 28.294 28.197 28.456 28.285 29.137 28.685 28.863 29.619 30.768 31.015 30.449 30.629 31.065 30.978 30.719 30.988 32.058 31.055 31.463 31.313 30.084 30.558 29.924 30.586 30.701"},"ev":{"inv":false,"now":19.0345722299,"s":"20.925 20.801 20.61 20.471 20.906 21.237 21.407 22.277 22.202 22.226 22.844 22.447 22.326 22.079 22.632 22.052 21.432 21.85 22.42 22.588 22.935 23.236 23.204 23.402 22.86 23.323 22.685 22.608 23.114 22.401 22.625 22.402 22.103 21.966 22.412 22.349 22.2 22.034 22.294 22.292 22.722 22.931 22.961 22.588 22.226 22.132 21.885 21.625 21.684 21.351 21.6 21.084 20.791 21.149 21.2 21.062 20.949 20.784 20.438 20.866 20.343 20.695 21.173 20.683 20.769 20.38 20.608 20.941 20.926 20.645 20.314 20.615 20.843 21.587 21.308 21.362 21.253 20.501 20.166 19.375 19.1 19.112 19.084 18.703 18.4 18.779 18.122 17.864 17.935 18.3 18.077 18.066 18.285 18.676 19.09 18.772 18.933 18.99 19.173 19.095 19.44 18.773 18.546 18.343 17.641 17.411 17.267 17.156 16.611 16.856 16.968 16.722 17.254 17.332 17.648 18.113 17.996 18.014 18.005 18.013 18.271 17.745 17.472 17.297 17.3 17.801 18.265 18.027 18.133 18.316 18.447 18.634 18.964 18.955 19.236 19.72 19.985 20.131 20.558 20.919 21.454 21.503 21.532 21.484 21.55 21.912 21.761 20.51 20.72 20.771 21.043 21.378 21.146 21.561 21.441 21.785 21.542 21.67 21.391 21.861 21.801 21.635 20.861 21.28 21.615 21.048 21.618 21.198 20.859 20.867 21.118 21.168 21.411 21.777 22.196 22.429 22.667 22.164 22.606 22.493 21.98 22.78 22.553 22.372 22.239 21.395 21.167 21.515 21.418 21.135 20.445 20.951 20.71 20.931 21.349 21.294 20.836 20.689 20.466 21.011 20.709 21.383 21.418 21.335 21.479 20.817 21.306 21.039 21.086 21.033 21.098 21.83 21.891 21.178 21.771 22.237 22.235 21.478 20.97 21.331 21.158 21.201 21.877 21.811 22.034 21.949 21.898 21.946 22.082 22.72 22.463 22.201 21.756 22.463 22.217 21.998 21.887 22.185 21.809 22.228 21.762 21.968 22.126 21.562 21.016 21.026 20.909 20.004 19.747 19.685 19.811 19.443 18.783 19.154 19.073 19.415 19.708 20.262 19.977 19.96 20.273 20.507 20.868 20.647 20.613 20.49 20.678 20.467 20.113 20.047 19.642 19.885 19.655 20.694 20.804 21.866 22.154 21.774 22.026 22.6 22.671 22.171 21.883 21.763 21.918 22.002 22.279 22.392 22.016 22.345 22.538 22.483 22.605 22.506 21.94 21.76 21.461 21.56 21.067 20.749 20.782 20.259 20.389 21.048 20.543 20.467 20.259 20.372 20.341 20.222 20.005 20.623 19.86 19.998 20.33 20.284 20.243 20.467 20.591 20.072 20.106 20.336 20.5 20.922 21.895 21.539 21.783 21.15 21.125 21.864 22.136 22.384 22.956 23.008 22.246 22.648 22.605 23.08 22.536 21.673 21.567 21.223 20.567 20.684 21.157 20.782 20.498 20.391 20.436 20.394 20.242 20.317 20.124 19.996 20.342 20.491 20.156 20.099 20.081 20.346 20.537 21.196 20.795 20.889 20.933 21.069 21.124 20.727 20.625 20.994 21.244 21.673 21.356 22.054 22.253 22.166 21.803 21.765 21.067 21.231 21.568 21.771 22.297 21.218 21.013 21.248 20.979 20.748 21.345 21.308 21.306 21.429 21.75 21.633 22.075 21.886 22.068 21.965 21.728 22.028 22.694 22.323 21.754 21.866 21.531 21.276 21.241 21.215 21.426 21.005 21.264 21.663 21.857 21.642 22.06 21.491 21.257 20.985 20.667 20.801 20.367 20.465 20.693 20.875 20.931 20.562 20.688 20.875 21.057 21.382 21.798 21.552 21.874 22.326 22.473 22.911 23.781 23.943 23.837 23.032 22.913 23.063 22.684 22.25 21.729 21.772 21.921 22.122 22.309 22.797 22.442 22.676 22.763 22.767 22.815 22.257 21.81 22.287 22.301 22.387 21.977 21.706 21.824 22.134 21.621 21.192 21.18 21.59 22.354 22.439 23.434 23.566 23.704 23.362 23.275 23.523 24.185 24.45 24.331 24.302 24.325 24.115 24.04 24.536 24.884 25.78 26.507 26.662 26 25.925 25.905 25.903 26.056 25.915 24.78 24.881 25.095 24.923 24.954 25.612 25.652 25.523 24.92 25.238 24.697 24.774 24.99 24.887 24.801 24.267 24.218 24.641 24.91 25.222 25.686 26.192 25.649 25.13 25.062 24.971 24.936 25.572 25.633 25.535 25.677 26.094 25.888 26.551 26.078 25.631 25.739 26.723 26.676 26.53 24.892 24.478 24.561 24.648 24.893 24.893 25.453 25.864 26.44 26.589 26.464 26.671 27.038 26.241 26.204 25.707 25.303 25.304 24.831 24.801 24.976 24.476 24.517 24.646 25.349 25.484 25.375 25.261 25.414 24.904 25.105 26.034 25.523 25.618 25.323 25.367 24.851 24.275 24.577 24.538 24.271 24.269 24.965 25.671 25.81 26.007 25.44 25.452 25.404 25.366 25.607 25.463 24.736 24.295 23.706 23.535 22.925 22.633 22.482 22.661 21.907 21.707 21.574 21.518 21.475 21.355 20.856 21.038 21.514 21.724 22.018 22.367 21.919 22.201 22.504 22.9 22.622 22.295 22.065 22.345 22.37 22.891 23.165 23.066 23.465 23.119 22.447 22.69 23.023 23.429 23.465 23.758 23.378 23.614 23.742 23.609 23.308 22.928 22.501 22.525 22.301 22.333 22.389 22.523 23.168 23.438 23.914 23.28 23.216 22.784 22.989 22.589 23.014 23.222 23.066 23.327 23.275 22.922 22.621 22.559 23.295 23.435 23.491 23.684 23.57 23.258 23.115 23.636 23.49 23 23.374 22.884 22.839 22.747 23.462 23.457 23.573 23.381 23.398 23.14 22.574 22.962 22.598 22.486 21.858 22.137 22.171 21.69 21.779 21.543 21.806 21.29 21.612 21.56 22.402 22.766 22.861 22.05 22.205 22.492 22.802 22.526 22.676 21.96 22.462 22.463 22.303 22.874 23.201 23.445 23.402 22.66 22.541 22.62 22.488 22.565 22.571 22.934 22.609 22.679 21.978 22.384 22.672 23.043 23.131 23.987 24.17 24.264 23.652 23.887 24.121 24.299 23.93 23.694 22.952 22.969 23.287 23.085 23.355 23.585 23.474 23.806 23.97 24.218 24.884 25.282 25.409 25.134 25.034 25.31 25.531 25.274 25.324 24.954 23.95 24.579 24.432 24.079 23.898 24.06 24.421 24.474 24.962 24.789 24.305 24.327 23.588 23.737 23.119 23.525 23.521 23.259 23.486 23.102 22.507 22.657 22.684 22.844 22.469 21.677 21.798 21.888 21.836 21.669 21.32 21.58 21.135 20.823 20.706 21.085 20.705 19.984 20.015 20.023 19.775 20.027 19.67 19.776 20.021 19.897 19.378 19.825 19.864 20.222 20.212 20.779 20.439 20.418 21.115 20.708 20.302 20.109 20.083 19.859 19.573 20.359 20.152 19.954 19.396 19.443 19.327 19.244 19.115 18.867 18.532 18.39 18.727 18.966 18.856 18.499 18.618 18.704 18.917 18.73 19.451 19.446 19.14 19.259 19.794 20.351 20.659 20.537 20.1 20.019 20.529 19.237 18.623 19.139 19.057 19.095 19.385 19.829 20.07 20.118 19.64 19.369 20.301 20.441 19.981 19.246 19.37 18.89 19.221 19.471 19.482 19.257 18.914 19.253 18.999 18.998 18.891 18.618 18.675 18.935 18.733 19.008 18.349 18.601 18.844 18.858 19.371 20.009 20.046 20.202 20.425 20.258 20.675 20.848 20.265 20.266 20.605 20.582 19.885 19.64 20.145 19.826 19.884 20.243 20.022 19.437 18.999 18.824 18.363 18.383 18.675 18.54 18.274 18.307 18.033 18.088 18.194 17.789 18.042 18.198 18.029 18.231 17.79 17.817 17.822 18.436 18.722 19.178 18.813 19.164 19.33 19.374 18.703 19.494 19.723 20.155 20.143 20.026 20.197 20.878 21.283 21.253 21.195 21.271 22.004 21.975 22.175 22.054 22 22.332 22.853 22.819 22.558 22.825 22.437 22.324 22.165 21.563 21.588 22.101 21.69 22.074 21.292 21.889 21.565 21.467 21.371 21.067 20.628 20.67 20.651 20.384 20.427 20.454 20.798 21.346 21.275 21.501 21.486 20.861 20.723 20.301 19.804 20.01 19.632 19.799 19.716 20.168 20.087 20.15 20.336 20.451 20.487 20.368 20.806 20.67 20.907 20.915 20.372 20.332 20.207 19.977 19.802 19.32 19.587 18.932 18.886 18.708 18.353 18.234 18.526 18.882 18.806 18.529 18.368 18.43 18.527 17.854 17.809 18.083 18.375 18.155 17.909 17.865 17.314 17.22 17.506 17.644 18.003 18.243 18.339 18.519 18.578 18.53 18.823 18.482 18.483 18.491 18.609 19.447 19.047 18.983 18.924 19.116 18.888 18.773 18.303 18.336 18.425 18.532 18.456 18.569 19.221 19.266 19.349 19.491 19.164 19.845 20.079 20.192 20.246 20.662 20.572 20.534 20.531 20.816 20.507 19.974 19.839 19.945 20.352 20.24 20.736 20.927 20.718 20.599 20.683 20.546 20.231 20.571 20.104 19.732 19.639 19.467 19.248 18.994 18.651 18.765 18.606 18.709 18.611 18.977 18.995 18.914 18.486 19.13 18.82 19.455 20.043 20 20.697 20.221 20.406 20.457 20.594 20.741 20.85 21.254 20.703 21.175 21.113 20.852 20.765 20.346 19.598 19.806 20.601 20.313 19.628 19.706 19.86 19.82 19.787 20.552 20.64 20.706 20.66 20.793 20.67 20.541 21.081 20.787 20.876 20.172 20.562 20.991 20.745 21.148 20.867 20.872 20.591 19.942 20.12 19.144 19.583 19.336 18.994 18.644 18.491 18.523 18.735 18.551 19.122 19.427 19.131 19.322 19.1 19.132 18.704 18.91 18.887 18.68 18.486 18.35 18.366 18.127 17.68 17.455 17.372 17.609 17.421 17.323 17.251 17.625 17.674 17.979 17.474 17.404 17.682 17.617 17.192 17.05 16.999 17.522 16.977 17.347 18.216 18.079 18.142 18.129 18.395 18.835 19.73 20.252 20.191 19.608 19.28 19.642 19.53 19.143 19.416 19.646 19.968 19.538 19.638 19.302 19.221 18.931 18.968 18.997 18.46 18.888 18.987 18.999 18.544 18.296 18.286 17.927 17.509 17.495 17.48 17.671 17.761 18.073 18.248 18.627 18.215 18.124 18.229 17.964 18.425 18.63 18.531 18.702 18.418 18.184 17.964 18.271 18.032 17.955 17.871 17.489 17.348 17.039 16.681 16.791 16.466 16.91 16.372 16.498 16.717 16.705 16.801 16.73 16.967 17.226 17.329 17.295 17.603 17.638 17.576 17.454 17.793 17.89 18.039 17.822 17.813 17.636 17.981 18.142 17.603 18.076 18.077 18.12 17.796 18.062 17.864 17.865 17.89 18.358 18.275 18.227 17.815 18.228 17.342 17.503 17.419 17.542 17.482 17.643 17.537 18.065 17.785 17.895 18.364 19.076 19.229 18.878 18.99 19.26 19.206 19.046 19.212 19.876 19.254 19.507 19.414 18.652 18.946 18.553 18.963 19.035"},"fy":{"inv":true,"now":3.3855440753,"s":"3.08 3.098 3.127 3.148 3.082 3.034 3.01 2.893 2.903 2.899 2.821 2.871 2.886 2.919 2.847 2.922 3.007 2.949 2.874 2.853 2.81 2.773 2.777 2.754 2.819 2.763 2.841 2.85 2.788 2.877 2.848 2.877 2.915 2.934 2.875 2.883 2.903 2.925 2.891 2.891 2.836 2.81 2.807 2.853 2.899 2.912 2.945 2.98 2.972 3.018 2.983 3.057 3.1 3.047 3.04 3.06 3.076 3.101 3.153 3.088 3.168 3.114 3.044 3.116 3.103 3.162 3.127 3.077 3.079 3.121 3.172 3.126 3.092 2.985 3.024 3.017 3.032 3.143 3.196 3.326 3.374 3.372 3.377 3.446 3.502 3.432 3.556 3.607 3.593 3.521 3.565 3.567 3.524 3.451 3.376 3.433 3.404 3.394 3.361 3.375 3.315 3.433 3.475 3.513 3.653 3.701 3.732 3.756 3.879 3.823 3.798 3.854 3.735 3.718 3.651 3.558 3.581 3.577 3.579 3.578 3.527 3.632 3.688 3.726 3.725 3.62 3.528 3.575 3.554 3.518 3.493 3.458 3.398 3.4 3.35 3.268 3.224 3.201 3.135 3.081 3.004 2.997 2.993 3 2.99 2.941 2.961 3.142 3.11 3.102 3.062 3.014 3.047 2.989 3.006 2.958 2.992 2.974 3.013 2.948 2.956 2.979 3.089 3.028 2.981 3.062 2.981 3.04 3.089 3.088 3.051 3.044 3.01 2.959 2.903 2.873 2.843 2.908 2.851 2.865 2.932 2.829 2.857 2.88 2.898 3.012 3.045 2.995 3.009 3.049 3.152 3.076 3.112 3.079 3.019 3.026 3.093 3.115 3.149 3.067 3.112 3.014 3.009 3.021 3 3.096 3.025 3.063 3.056 3.064 3.054 2.952 2.944 3.043 2.96 2.898 2.898 3 3.073 3.021 3.046 3.04 2.946 2.955 2.925 2.936 2.943 2.936 2.918 2.836 2.869 2.903 2.962 2.869 2.901 2.929 2.944 2.905 2.955 2.899 2.961 2.934 2.913 2.989 3.066 3.065 3.082 3.221 3.263 3.274 3.253 3.314 3.431 3.364 3.379 3.319 3.27 3.181 3.226 3.229 3.179 3.142 3.088 3.121 3.126 3.145 3.117 3.149 3.204 3.215 3.281 3.241 3.279 3.114 3.098 2.947 2.909 2.96 2.926 2.851 2.842 2.907 2.945 2.961 2.94 2.929 2.893 2.878 2.927 2.884 2.859 2.866 2.851 2.863 2.937 2.961 3.003 2.989 3.059 3.106 3.101 3.181 3.161 3.062 3.137 3.149 3.181 3.163 3.168 3.187 3.221 3.125 3.245 3.222 3.17 3.177 3.183 3.149 3.13 3.211 3.205 3.169 3.143 3.08 2.943 2.992 2.958 3.047 3.051 2.947 2.911 2.879 2.807 2.801 2.897 2.845 2.851 2.792 2.86 2.973 2.988 3.036 3.133 3.116 3.046 3.101 3.144 3.16 3.153 3.16 3.184 3.172 3.202 3.223 3.168 3.145 3.197 3.206 3.209 3.167 3.138 3.04 3.099 3.085 3.078 3.059 3.051 3.109 3.124 3.07 3.033 2.973 3.017 2.922 2.896 2.907 2.956 2.961 3.059 3.035 2.988 2.96 2.89 3.037 3.067 3.033 3.072 3.106 3.019 3.024 3.025 3.007 2.963 2.979 2.919 2.944 2.92 2.934 2.966 2.926 2.84 2.887 2.962 2.947 2.993 3.029 3.034 3.038 3.008 3.068 3.031 2.975 2.948 2.978 2.921 2.999 3.032 3.071 3.118 3.098 3.164 3.149 3.114 3.087 3.079 3.134 3.115 3.087 3.06 3.014 2.956 2.99 2.946 2.886 2.868 2.813 2.71 2.692 2.703 2.798 2.813 2.794 2.841 2.896 2.966 2.96 2.94 2.913 2.889 2.827 2.872 2.842 2.831 2.83 2.825 2.895 2.955 2.891 2.89 2.879 2.932 2.969 2.953 2.912 2.98 3.041 3.043 2.985 2.883 2.872 2.75 2.735 2.719 2.758 2.769 2.74 2.665 2.636 2.649 2.652 2.649 2.672 2.681 2.626 2.59 2.5 2.431 2.417 2.479 2.486 2.488 2.488 2.473 2.487 2.601 2.59 2.568 2.586 2.582 2.516 2.512 2.525 2.586 2.553 2.609 2.601 2.579 2.589 2.598 2.656 2.661 2.615 2.587 2.555 2.509 2.46 2.512 2.564 2.571 2.581 2.584 2.52 2.514 2.524 2.51 2.47 2.489 2.427 2.471 2.514 2.504 2.412 2.416 2.429 2.589 2.633 2.624 2.614 2.589 2.589 2.532 2.492 2.437 2.424 2.435 2.416 2.383 2.456 2.459 2.507 2.547 2.547 2.595 2.598 2.58 2.633 2.628 2.615 2.542 2.529 2.54 2.551 2.536 2.588 2.567 2.475 2.525 2.516 2.545 2.54 2.593 2.655 2.622 2.626 2.655 2.655 2.581 2.51 2.497 2.478 2.533 2.532 2.537 2.541 2.517 2.531 2.605 2.652 2.718 2.738 2.811 2.847 2.866 2.844 2.942 2.969 2.987 2.995 3.001 3.018 3.09 3.063 2.995 2.966 2.927 2.881 2.94 2.903 2.864 2.814 2.849 2.89 2.921 2.884 2.881 2.815 2.782 2.794 2.746 2.787 2.871 2.84 2.799 2.751 2.746 2.712 2.757 2.729 2.714 2.73 2.765 2.811 2.864 2.861 2.89 2.886 2.878 2.861 2.782 2.749 2.695 2.768 2.776 2.828 2.803 2.853 2.8 2.775 2.794 2.763 2.769 2.811 2.849 2.857 2.766 2.75 2.743 2.721 2.734 2.771 2.788 2.726 2.743 2.802 2.757 2.816 2.822 2.833 2.747 2.747 2.734 2.756 2.754 2.785 2.855 2.806 2.852 2.866 2.948 2.911 2.907 2.971 2.959 2.991 2.955 3.027 2.982 2.989 2.877 2.831 2.819 2.923 2.902 2.865 2.826 2.861 2.842 2.935 2.869 2.869 2.889 2.817 2.778 2.749 2.754 2.844 2.859 2.849 2.866 2.856 2.855 2.81 2.85 2.842 2.932 2.879 2.842 2.797 2.786 2.687 2.666 2.656 2.725 2.698 2.672 2.652 2.693 2.72 2.808 2.806 2.767 2.792 2.759 2.732 2.745 2.707 2.688 2.661 2.59 2.549 2.536 2.564 2.574 2.546 2.524 2.55 2.545 2.582 2.691 2.622 2.638 2.676 2.697 2.678 2.639 2.633 2.582 2.6 2.651 2.649 2.732 2.715 2.787 2.739 2.74 2.771 2.744 2.789 2.863 2.844 2.841 2.821 2.868 2.973 2.956 2.944 2.951 2.974 3.023 2.986 3.049 3.095 3.112 3.056 3.112 3.225 3.22 3.218 3.259 3.218 3.276 3.259 3.219 3.239 3.326 3.251 3.244 3.187 3.188 3.101 3.153 3.156 3.052 3.112 3.174 3.205 3.209 3.245 3.292 3.165 3.198 3.23 3.322 3.314 3.334 3.349 3.371 3.416 3.477 3.504 3.441 3.398 3.418 3.484 3.461 3.445 3.407 3.441 3.313 3.314 3.367 3.346 3.256 3.166 3.119 3.138 3.206 3.219 3.139 3.35 3.46 3.367 3.382 3.375 3.324 3.25 3.211 3.203 3.281 3.327 3.174 3.153 3.225 3.348 3.327 3.411 3.353 3.31 3.308 3.346 3.407 3.347 3.392 3.392 3.411 3.461 3.451 3.403 3.44 3.39 3.512 3.464 3.42 3.417 3.327 3.221 3.215 3.19 3.155 3.181 3.117 3.091 3.18 3.18 3.128 3.131 3.241 3.281 3.199 3.25 3.241 3.183 3.219 3.316 3.392 3.423 3.509 3.506 3.451 3.476 3.527 3.52 3.573 3.563 3.542 3.623 3.572 3.541 3.574 3.535 3.622 3.617 3.616 3.495 3.442 3.36 3.425 3.363 3.334 3.326 3.446 3.306 3.267 3.197 3.199 3.218 3.191 3.087 3.028 3.032 3.04 3.03 2.929 2.932 2.906 2.922 2.929 2.886 2.82 2.824 2.857 2.823 2.872 2.887 2.907 2.989 2.985 2.916 2.971 2.919 3.027 2.944 2.988 3.002 3.015 3.059 3.124 3.118 3.121 3.161 3.155 3.151 3.098 3.019 3.029 2.997 2.999 3.089 3.11 3.174 3.254 3.221 3.283 3.255 3.268 3.195 3.208 3.198 3.169 3.151 3.146 3.164 3.097 3.118 3.082 3.081 3.163 3.17 3.189 3.226 3.254 3.335 3.29 3.404 3.412 3.445 3.511 3.534 3.478 3.413 3.427 3.478 3.508 3.497 3.478 3.609 3.618 3.564 3.507 3.549 3.598 3.607 3.722 3.742 3.681 3.652 3.579 3.532 3.514 3.48 3.469 3.478 3.424 3.487 3.487 3.485 3.463 3.314 3.383 3.395 3.405 3.371 3.412 3.433 3.521 3.514 3.497 3.477 3.492 3.47 3.353 3.345 3.33 3.306 3.363 3.247 3.209 3.191 3.183 3.119 3.132 3.138 3.139 3.096 3.142 3.226 3.248 3.231 3.166 3.184 3.108 3.079 3.11 3.128 3.116 3.136 3.185 3.133 3.205 3.266 3.281 3.31 3.348 3.393 3.455 3.434 3.464 3.444 3.463 3.396 3.393 3.407 3.486 3.369 3.424 3.312 3.215 3.222 3.114 3.187 3.158 3.15 3.129 3.107 3.091 3.032 3.113 3.043 3.052 3.09 3.103 3.167 3.288 3.254 3.128 3.172 3.283 3.27 3.245 3.251 3.257 3.136 3.122 3.112 3.119 3.099 3.118 3.137 3.057 3.1 3.087 3.195 3.134 3.07 3.106 3.047 3.088 3.087 3.13 3.232 3.203 3.366 3.291 3.333 3.393 3.456 3.485 3.479 3.44 3.474 3.37 3.317 3.369 3.335 3.374 3.368 3.445 3.408 3.412 3.45 3.486 3.512 3.509 3.555 3.645 3.692 3.71 3.66 3.699 3.72 3.736 3.656 3.646 3.584 3.688 3.703 3.644 3.658 3.748 3.78 3.791 3.678 3.796 3.715 3.538 3.565 3.552 3.555 3.503 3.421 3.266 3.182 3.192 3.287 3.343 3.281 3.3 3.366 3.319 3.28 3.227 3.298 3.281 3.339 3.353 3.404 3.397 3.392 3.491 3.412 3.394 3.392 3.475 3.522 3.524 3.595 3.681 3.683 3.687 3.647 3.628 3.566 3.532 3.46 3.538 3.556 3.535 3.587 3.498 3.459 3.477 3.446 3.499 3.544 3.587 3.527 3.574 3.589 3.606 3.685 3.715 3.782 3.863 3.838 3.914 3.811 3.936 3.906 3.855 3.858 3.836 3.852 3.798 3.741 3.719 3.726 3.661 3.654 3.666 3.692 3.622 3.602 3.572 3.616 3.618 3.654 3.584 3.552 3.661 3.565 3.565 3.556 3.621 3.568 3.607 3.607 3.602 3.51 3.526 3.536 3.617 3.535 3.716 3.682 3.699 3.674 3.686 3.653 3.675 3.567 3.623 3.601 3.509 3.378 3.351 3.414 3.393 3.346 3.355 3.384 3.354 3.242 3.347 3.304 3.319 3.455 3.401 3.473 3.398 3.386"}},"esp":{"pe":{"1A":{"mean":30.3760741327,"sd":0.0644358308066,"lo":28.4804940206,"hi":32.397818628,"min":26.406,"max":34.28,"imin":1236,"imax":1095,"n":252,"below":42.4603174603,"short":false,"off":1048,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":289.805825907,"prom":309.094471658,"alto":329.666914426}},"3A":{"mean":33.0024828485,"sd":0.109697199737,"lo":29.573704255,"hi":36.8287944173,"min":26.406,"max":43.61,"imin":1236,"imax":546,"n":756,"below":68.5185185185,"short":false,"off":544,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":300.929884874,"prom":335.819729531,"alto":374.754706697}},"5A":{"mean":33.6467355416,"sd":0.10539702527,"lo":30.2809564213,"hi":37.3866266593,"min":26.406,"max":43.61,"imin":1236,"imax":546,"n":1260,"below":77.3015873016,"short":false,"off":40,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":308.126592839,"prom":342.375380696,"alto":380.430978797}},"10A":{"mean":33.7108362992,"sd":0.104475282116,"lo":30.3666223272,"hi":37.4233417121,"min":26.406,"max":43.61,"imin":1236,"imax":546,"n":1300,"below":78,"short":true,"off":0,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":308.998293962,"prom":343.027643715,"alto":380.804576115}},"max":{"mean":33.7108362992,"sd":0.104475282116,"lo":30.3666223272,"hi":37.4233417121,"min":26.406,"max":43.61,"imin":1236,"imax":546,"n":1300,"below":78,"short":false,"off":0,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":308.998293962,"prom":343.027643715,"alto":380.804576115}}},"ev":{"1A":{"mean":18.8331629759,"sd":0.0644344195526,"lo":17.6579284126,"hi":20.0866160169,"min":16.372,"max":21.254,"imin":1236,"imax":1095,"n":252,"below":42.4603174603,"short":false,"off":1048,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":289.945322691,"prom":309.114778545,"alto":329.560069624}},"3A":{"mean":20.461524722,"sd":0.109696314728,"lo":18.3356997428,"hi":22.8338159887,"min":16.372,"max":27.038,"imin":1236,"imax":546,"n":756,"below":68.5185185185,"short":false,"off":544,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":301.000569021,"prom":335.675270876,"alto":374.370127314}},"5A":{"mean":20.860972498,"sd":0.10539658486,"lo":18.7741980657,"hi":23.1796943892,"min":16.372,"max":27.038,"imin":1236,"imax":546,"n":1260,"below":77.3015873016,"short":false,"off":40,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":308.152991614,"prom":342.190733191,"alto":380.011810205}},"10A":{"mean":20.9007165932,"sd":0.104474929098,"lo":18.8273107666,"hi":23.2024615477,"min":16.372,"max":27.038,"imin":1236,"imax":546,"n":1300,"below":78,"short":true,"off":0,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":309.019322139,"prom":342.839006056,"alto":380.383169297}},"max":{"mean":20.9007165932,"sd":0.104474929098,"lo":18.8273107666,"hi":23.2024615477,"min":16.372,"max":27.038,"imin":1236,"imax":546,"n":1300,"below":78,"short":false,"off":0,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":309.019322139,"prom":342.839006056,"alto":380.383169297}}},"fy":{"1A":{"mean":3.42172908451,"sd":0.0644497156628,"lo":3.20815590589,"hi":3.64952024504,"min":3.032,"max":3.936,"imin":1095,"imax":1236,"n":252,"below":57.9365079365,"short":false,"off":1048,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":329.673494728,"prom":309.096349536,"alto":289.803562691}},"3A":{"mean":3.1494365184,"sd":0.109693031418,"lo":2.82223894586,"hi":3.51456789226,"min":2.383,"max":3.936,"imin":546,"imax":1236,"n":756,"below":31.6137566138,"short":false,"off":544,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":374.753516415,"prom":335.820062715,"alto":300.931437817}},"5A":{"mean":3.08914393035,"sd":0.105391424204,"lo":2.78014360579,"hi":3.43248823642,"min":2.383,"max":3.936,"imin":546,"imax":1236,"n":1260,"below":22.7777777778,"short":false,"off":40,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":380.42781924,"prom":342.374454856,"alto":308.12748545}},"10A":{"mean":3.08326820569,"sd":0.104470175433,"lo":2.77741312724,"hi":3.42280474409,"min":2.383,"max":3.936,"imin":546,"imax":1236,"n":1300,"below":22.0769230769,"short":true,"off":0,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":380.801818337,"prom":343.026911241,"alto":308.999212109}},"max":{"mean":3.08326820569,"sd":0.104470175433,"lo":2.77741312724,"hi":3.42280474409,"min":2.383,"max":3.936,"imin":546,"imax":1236,"n":1300,"below":22.0769230769,"short":false,"off":0,"z":["Dentro de su rango habitual","var(--warn)","w"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":380.801818337,"prom":343.026911241,"alto":308.999212109}}}}},"SOLM":{"p":13.8,"dnR":0,"ultimo":"2026-12-08","primero":"2023-07-24","mx":{"pe":{"inv":false,"now":22.644935681,"s":"30.267 32.239 31.594 31.416 31.452 31.449 31.889 33.175 33.88 34.393 32.563 32.7 31.994 32.673 32.843 32.638 31.655 30.897 29.758 31.263 30.544 31.286 31.425 31.079 31.422 31.655 32.096 32.349 31.68 31.393 31.485 30.56 30.568 29.665 28.126 27.952 27.252 26.238 26.667 29.008 28.723 28.05 29.337 29.457 29.988 29.342 28.801 29.57 29.372 28.581 29.842 30.34 29.266 30.201 29.752 29.528 30.699 29.483 30.588 30.158 29.444 29.716 29.457 29.792 28.427 28.95 28.051 28.565 27.472 27.921 28.308 26.907 27.973 31.07 30.12 29.787 30.683 30.671 31.732 31.756 32.952 33.471 32.883 34.097 33.178 34.2 34.496 34.136 33.945 33.238 33.641 34.841 35.178 35.794 35.424 35.78 35.215 32.614 32.764 31.671 30.363 29.098 29.68 28.964 29.388 30.242 28.921 27.735 26.737 27.229 28.839 27.743 27.21 27.747 27.187 27.792 28.5 29.323 29.751 29.176 29.918 28.956 29.608 29.531 28.089 28.652 28.898 29.589 29.155 28.364 26.438 27.374 27.845 28.33 27.514 27.077 27.271 27.291 27.308 27.096 27.129 26.521 25.972 25.604 25.278 25.551 26.437 25.874 26.31 27.308 28.21 27.698 28.066 27.36 28.458 28.317 28.906 28.342 28.078 28.531 27.813 27.786 28.755 28.569 29.227 28.657 27.926 27.834 27.182 26.837 28.099 28.039 28.225 29.116 28.164 29.102 29.197 27.965 28.785 29.166 29.257 30.688 32.129 31.203 31.425 31.203 31.094 32.492 32.694 33.242 32.912 34.427 32.433 30.833 30.666 30.714 31.704 32.144 32.32 32.045 31.08 31.74 31.131 31.539 31.746 33.278 34.556 35.254 33.745 33.85 31.523 32.669 31.949 30.865 30.837 29.502 30.05 31.158 32.852 32.693 31.573 31.32 31.569 31.511 31.509 30.724 30.463 31.182 32.08 32.989 32.462 31.43 32.083 31.875 30.623 29.392 31.378 32.506 32.277 32.49 33.343 32.73 32.903 33.029 31.955 30.902 31.502 31.872 31.532 31.632 30.921 30.528 29.708 28.297 28.171 27.997 28.699 29.8 29.524 28.8 28.552 28.848 30.183 30.222 29.975 29.675 29.833 28.724 28.752 28.612 28.075 29.358 30.169 30.084 28.983 29.199 29.08 28.555 28.664 28.205 28.096 29.581 29.519 29.2 28.033 27.058 26.757 27.811 27.241 25.162 25.614 25.57 25.259 25.34 25.476 24.502 25.494 25.417 25.687 24.881 24.553 23.948 24.613 24.682 24.372 23.763 24.469 24.019 22.389 22.303 23.753 23.952 23.872 24.91 26.785 26.349 27.522 27.265 26.237 25.941 26.405 27.041 26.93 26.629 26.857 25.956 25.943 27.091 27.288 27.838 27.952 27.756 27.562 28.322 26.164 27.82 27.529 29.316 28.009 26.371 27.46 27.634 27.774 28.51 28.561 29.487 28.134 27.786 27.639 27.004 27.97 28.282 28.843 28.534 28.363 28.533 27.102 28.465 29.288 30.247 29.595 29.584 31.129 31.641 30.731 32.748 32.01 31.67 31.38 30.128 31.131 31.723 30.369 29.724 30.513 30.135 29.807 31.29 30.045 29.222 28.547 26.923 27.212 27.671 27.388 26.697 26.108 26.335 26.704 26.722 25.966 26.077 26.503 26.712 26.419 25.284 24.267 24.04 24.338 24.307 24.002 25.232 25.123 25.127 24.329 23.671 23.416 23.585 23.02 23.587 24.314 24.379 23.724 22.139 21.723 21.782 21.414 21.666 21.176 20.482 20.487 20.652 19.982 20.477 20.475 20.945 19.841 20.027 19.288 20.361 20.578 20.421 20.48 20.88 22.132 22.004 21.882 21.871 23.03 22.789 24.386 25.483 25.257 25.09 24.587 24.479 24.489 23.908 23.906 23.086 22.742 22.67 22.569 21.538 21.588 21.631 21.156 20.446 20.972 20.872 20.771 20.508 20.52 21.073 20.186 20.188 19.905 19.829 19.348 19.61 18.589 18.438 18.756 18.271 17.63 17.63 17.294 17.463 16.905 16.193 16.657 16.511 16.71 16.903 17.936 17.839 17.671 17.184 17.025 16.889 16.769 17.337 17.462 17.218 17.946 17.925 19.096 18.432 19.101 19.524 19.961 20.604 20.587 20.523 21.333 22.441 22.596 22.9 22.844 23.369 24.156 24.493 23.826 23.311 22.947 22.987 22.879 24.356 25.153 25.505 25.723 25.873 26.187 25.859 26.345 26.287 25.309 25.004 24.026 25.414 25.408 24.945 25.131 25.062 25.263 25.438 24.963 23.981 23.664 24.75 24.36 24.184 24.5 24.646 24.498 25.676 26.534 26.815 27.186 25.973 25.793 26.397 26.116 26.743 25.99 26.027 26.18 26.463 27.226 26.034 24.353 24.588 24.688 25.336 25.409 26.204 26.164 26.723 25.57 25.865 25.46 25.962 26.26 27.812 28.861 29.197 29.188 30.714 29.968 30.69 30.35 30.06 29.852 31.593 31.197 32.499 32.626 32.988 33.153 33.429 32.817 33.483 31.979 30.343 30.178 29.289 27.302 28.073 28.542 29.906 29.96 29.342 28.191 27.478 26.813 26.348 27.192 27.41 26.358 27.579 27.763 27.798 27.939 27.376 27.847 28.983 29.158 29.215 30.824 30.272 30.801 31.793 32.619 30.842 30.258 29.31 28.278 28.2 28.609 29.991 29.809 28.711 28.861 28.605 28.009 27.317 26.878 27.479 25.994 25.88 26.856 26.047 26.713 26.028 25.482 27.086 27.786 28.213 27.978 26.912 25.495 26.508 26.847 28.435 27.611 28.435 28.97 28.388 27.89 28.405 27.389 28.058 26.75 26.493 26.455 26.176 27.436 27.797 28.719 29.198 28.289 27.49 27.222 27.269 28.283 28.193 28.341 28.202 28.491 28.804 29.197 29.303 28.509 29.581 31.309 29.949 30.826 33.147 33.358 32.774 31.318 30.765 30.224 29.861 30.553 29.042 31.044 32.243 33.346 34.346 35.254 35.255 34.754 35.172 36.044 34.247 33.76 33.343 34.15 32.107 32.748 34.862 33.522 32.859 32.237 31.578 31.711 31.589 32.044 32.311 33.336 31.932 33.091 32.137 31.259 30.122 29.518 29.67 28.849 28.301 30.502 29.043 29.898 30.524 30.04 30.858 30.272 30.295 30.883 29.851 29.45 29.776 29.514 29.671 28.948 27.562 28.208 29.549 29.29 29.75 29.159 28.317 28.461 29.529 29.755 29.397 28.919 30.492 31.306 32.95 33.359 34.662 35.856 35.568 36.411 36.135 36.217 36.573 36.067 35.645 35.559 35.775 37.189 37.35 37.757 37.488 35.997 37.322 35.953 37.475 36.709 36.447 35.718 34.499 34.498 34.641 33.817 32.302 32.516 33.876 33.855 34.77 36.109 35.117 35.516 35.954 35.887 35.864 36.09 35.029 35.354 37.673 36.213 35.46 35.487 35.363 37.025 37.798 36.522 36.819 37.908 37.341 35.685 35.51 34.723 34.938 36.443 35.952 35.853 34.452 32.972 33.836 34.166 35.138 36.594 37.257 37.844 36.699 36.315 36.527 36.294 34.489 34.281 34.771 34.137 34.051 33.073 32.384 31.707 32.066 32.996 31.51 30.108 30.996 29.836 28.945 28.993 26.776 26.706 27.186 26.203 27.222 27.478 26.837 28.217 26.903 26.227 26.14 25.221 23.9 24.03 23.599 22.404 22.29 22.051 23.799 24.579 24.107 23.89 23.597 22.815 23.325 23.257 23.566 23.527 23.062 22.735 22.471 23.688 23.423 22.399 22.645"},"ey":{"inv":true,"now":4.41599841169,"s":"3.304 3.102 3.165 3.183 3.179 3.18 3.136 3.014 2.952 2.908 3.071 3.058 3.126 3.061 3.045 3.064 3.159 3.237 3.36 3.199 3.274 3.196 3.182 3.218 3.182 3.159 3.116 3.091 3.157 3.185 3.176 3.272 3.271 3.371 3.555 3.578 3.669 3.811 3.75 3.447 3.482 3.565 3.409 3.395 3.335 3.408 3.472 3.382 3.405 3.499 3.351 3.296 3.417 3.311 3.361 3.387 3.257 3.392 3.269 3.316 3.396 3.365 3.395 3.357 3.518 3.454 3.565 3.501 3.64 3.582 3.533 3.716 3.575 3.219 3.32 3.357 3.259 3.26 3.151 3.149 3.035 2.988 3.041 2.933 3.014 2.924 2.899 2.929 2.946 3.009 2.973 2.87 2.843 2.794 2.823 2.795 2.84 3.066 3.052 3.157 3.293 3.437 3.369 3.453 3.403 3.307 3.458 3.606 3.74 3.673 3.468 3.605 3.675 3.604 3.678 3.598 3.509 3.41 3.361 3.427 3.342 3.453 3.377 3.386 3.56 3.49 3.46 3.38 3.43 3.526 3.782 3.653 3.591 3.53 3.634 3.693 3.667 3.664 3.662 3.691 3.686 3.771 3.85 3.906 3.956 3.914 3.783 3.865 3.801 3.662 3.545 3.61 3.563 3.655 3.514 3.531 3.459 3.528 3.562 3.505 3.595 3.599 3.478 3.5 3.422 3.49 3.581 3.593 3.679 3.726 3.559 3.566 3.543 3.435 3.551 3.436 3.425 3.576 3.474 3.429 3.418 3.259 3.112 3.205 3.182 3.205 3.216 3.078 3.059 3.008 3.038 2.905 3.083 3.243 3.261 3.256 3.154 3.111 3.094 3.121 3.217 3.151 3.212 3.171 3.15 3.005 2.894 2.837 2.963 2.954 3.172 3.061 3.13 3.24 3.243 3.39 3.328 3.209 3.044 3.059 3.167 3.193 3.168 3.173 3.174 3.255 3.283 3.207 3.117 3.031 3.081 3.182 3.117 3.137 3.266 3.402 3.187 3.076 3.098 3.078 2.999 3.055 3.039 3.028 3.129 3.236 3.174 3.138 3.171 3.161 3.234 3.276 3.366 3.534 3.55 3.572 3.484 3.356 3.387 3.472 3.502 3.466 3.313 3.309 3.336 3.37 3.352 3.481 3.478 3.495 3.562 3.406 3.315 3.324 3.45 3.425 3.439 3.502 3.489 3.545 3.559 3.381 3.388 3.425 3.567 3.696 3.737 3.596 3.671 3.974 3.904 3.911 3.959 3.946 3.925 4.081 3.922 3.934 3.893 4.019 4.073 4.176 4.063 4.051 4.103 4.208 4.087 4.163 4.466 4.484 4.21 4.175 4.189 4.014 3.733 3.795 3.633 3.668 3.811 3.855 3.787 3.698 3.713 3.755 3.723 3.853 3.855 3.691 3.665 3.592 3.578 3.603 3.628 3.531 3.822 3.595 3.633 3.411 3.57 3.792 3.642 3.619 3.6 3.508 3.501 3.391 3.554 3.599 3.618 3.703 3.575 3.536 3.467 3.505 3.526 3.505 3.69 3.513 3.414 3.306 3.379 3.38 3.212 3.16 3.254 3.054 3.124 3.158 3.187 3.319 3.212 3.152 3.293 3.364 3.277 3.318 3.355 3.196 3.328 3.422 3.503 3.714 3.675 3.614 3.651 3.746 3.83 3.797 3.745 3.742 3.851 3.835 3.773 3.744 3.785 3.955 4.121 4.16 4.109 4.114 4.166 3.963 3.98 3.98 4.11 4.225 4.271 4.24 4.344 4.24 4.113 4.102 4.215 4.517 4.603 4.591 4.67 4.616 4.722 4.882 4.881 4.842 5.005 4.884 4.884 4.774 5.04 4.993 5.185 4.911 4.86 4.897 4.883 4.789 4.518 4.545 4.57 4.572 4.342 4.388 4.101 3.924 3.959 3.986 4.067 4.085 4.083 4.183 4.183 4.332 4.397 4.411 4.431 4.643 4.632 4.623 4.727 4.891 4.768 4.791 4.814 4.876 4.873 4.746 4.954 4.953 5.024 5.043 5.169 5.099 5.38 5.424 5.332 5.473 5.672 5.672 5.783 5.726 5.916 6.175 6.004 6.057 5.985 5.916 5.575 5.606 5.659 5.82 5.874 5.921 5.963 5.768 5.727 5.808 5.572 5.579 5.237 5.425 5.235 5.122 5.01 4.854 4.858 4.873 4.688 4.456 4.425 4.367 4.378 4.279 4.14 4.083 4.197 4.29 4.358 4.35 4.371 4.106 3.976 3.921 3.888 3.865 3.819 3.867 3.796 3.804 3.951 3.999 4.162 3.935 3.936 4.009 3.979 3.99 3.958 3.931 4.006 4.17 4.226 4.04 4.105 4.135 4.082 4.057 4.082 3.895 3.769 3.729 3.678 3.85 3.877 3.788 3.829 3.739 3.848 3.842 3.82 3.779 3.673 3.841 4.106 4.067 4.051 3.947 3.936 3.816 3.822 3.742 3.911 3.866 3.928 3.852 3.808 3.596 3.465 3.425 3.426 3.256 3.337 3.258 3.295 3.327 3.35 3.165 3.205 3.077 3.065 3.031 3.016 2.991 3.047 2.987 3.127 3.296 3.314 3.414 3.663 3.562 3.504 3.344 3.338 3.408 3.547 3.639 3.73 3.795 3.678 3.648 3.794 3.626 3.602 3.597 3.579 3.653 3.591 3.45 3.43 3.423 3.244 3.303 3.247 3.145 3.066 3.242 3.305 3.412 3.536 3.546 3.495 3.334 3.355 3.483 3.465 3.496 3.57 3.661 3.721 3.639 3.847 3.864 3.724 3.839 3.743 3.842 3.924 3.692 3.599 3.545 3.574 3.716 3.922 3.772 3.725 3.517 3.622 3.517 3.452 3.523 3.585 3.521 3.651 3.564 3.738 3.775 3.78 3.82 3.645 3.598 3.482 3.425 3.535 3.638 3.673 3.667 3.536 3.547 3.528 3.546 3.51 3.472 3.425 3.413 3.508 3.381 3.194 3.339 3.244 3.017 2.998 3.051 3.193 3.25 3.309 3.349 3.273 3.443 3.221 3.101 2.999 2.912 2.837 2.836 2.877 2.843 2.774 2.92 2.962 2.999 2.928 3.115 3.054 2.868 2.983 3.043 3.102 3.167 3.154 3.166 3.121 3.095 3 3.132 3.022 3.112 3.199 3.32 3.388 3.37 3.466 3.533 3.278 3.443 3.345 3.276 3.329 3.241 3.303 3.301 3.238 3.35 3.396 3.358 3.388 3.37 3.454 3.628 3.545 3.384 3.414 3.361 3.429 3.531 3.514 3.387 3.361 3.402 3.458 3.28 3.194 3.035 2.998 2.885 2.789 2.812 2.746 2.767 2.761 2.734 2.773 2.805 2.812 2.795 2.689 2.677 2.649 2.668 2.778 2.679 2.781 2.668 2.724 2.744 2.8 2.899 2.899 2.887 2.957 3.096 3.075 2.952 2.954 2.876 2.769 2.848 2.816 2.781 2.786 2.788 2.771 2.855 2.829 2.654 2.761 2.82 2.818 2.828 2.701 2.646 2.738 2.716 2.638 2.678 2.802 2.816 2.88 2.862 2.744 2.781 2.789 2.903 3.033 2.955 2.927 2.846 2.733 2.684 2.642 2.725 2.754 2.738 2.755 2.899 2.917 2.876 2.929 2.937 3.024 3.088 3.154 3.119 3.031 3.174 3.321 3.226 3.352 3.455 3.449 3.735 3.744 3.678 3.816 3.673 3.639 3.726 3.544 3.717 3.813 3.826 3.965 4.184 4.161 4.237 4.463 4.486 4.535 4.202 4.069 4.148 4.186 4.238 4.383 4.287 4.3 4.243 4.25 4.336 4.398 4.45 4.221 4.269 4.465 4.416"}},"esp":{"pe":{"1A":{"mean":30.5823477457,"sd":0.138526740681,"lo":26.6262143071,"hi":35.1262850532,"min":22.051,"max":37.908,"imin":864,"imax":810,"n":252,"below":98.0158730159,"short":false,"off":630,"z":["Bajo lo habitual","var(--ok)","g"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":16.2262221724,"prom":18.6371206718,"alto":21.4062314225}},"3A":{"mean":27.7070529546,"sd":0.169926660786,"lo":23.3771801505,"hi":32.8388958157,"min":16.193,"max":37.908,"imin":479,"imax":810,"n":756,"below":88.4920634921,"short":false,"off":126,"z":["Bajo lo habitual","var(--ok)","g"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":14.2462354772,"prom":16.884893654,"alto":20.0122786234}},"5A":{"mean":28.0836733613,"sd":0.163006489173,"lo":23.8594865972,"hi":33.0557284311,"min":16.193,"max":37.908,"imin":479,"imax":810,"n":882,"below":90.1360544218,"short":true,"off":0,"z":["Bajo lo habitual","var(--ok)","g"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":14.5401567786,"prom":17.1144090602,"alto":20.1444181064}},"10A":{"mean":28.0836733613,"sd":0.163006489173,"lo":23.8594865972,"hi":33.0557284311,"min":16.193,"max":37.908,"imin":479,"imax":810,"n":882,"below":90.1360544218,"short":true,"off":0,"z":["Bajo lo habitual","var(--ok)","g"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":14.5401567786,"prom":17.1144090602,"alto":20.1444181064}},"max":{"mean":28.0836733613,"sd":0.163006489173,"lo":23.8594865972,"hi":33.0557284311,"min":16.193,"max":37.908,"imin":479,"imax":810,"n":882,"below":90.1360544218,"short":false,"off":0,"z":["Bajo lo habitual","var(--ok)","g"],"zz":[["Bajo lo habitual","var(--ok)","g"],["Dentro de su rango habitual","var(--warn)","w"],["Sobre lo habitual","var(--danger)","r"]],"imp":{"bajo":14.5401567786,"prom":17.1144090602,"alto":20.1444181064}}},"ey":{"1A":{"mean":3.26985057526,"sd":0.138523349433,"lo":2.84687225939,"hi":3.75567352882,"min":2.638,"max":4.535,"imin":810,"imax":864,"n":252,"below":2.38095238095,"short":false,"off":630,"z":["Barato frente a lo habitual","var(--ok)","g"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":21.40622147,"prom":18.6371752099,"alto":16.2263246829}},"3A":{"mean":3.60918284432,"sd":0.169929539703,"lo":3.04515513739,"hi":4.27768051741,"min":2.638,"max":6.175,"imin":810,"imax":479,"n":756,"below":11.6402116402,"short":false,"off":126,"z":["Barato frente a lo habitual","var(--ok)","g"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":20.0123722214,"prom":16.8849240147,"alto":14.2462200796}},"5A":{"mean":3.56078512684,"sd":0.163007927034,"lo":3.02518768674,"hi":4.1912079621,"min":2.638,"max":6.175,"imin":810,"imax":479,"n":882,"below":9.97732426304,"short":true,"off":0,"z":["Barato frente a lo habitual","var(--ok)","g"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":20.1444618952,"prom":17.1144216544,"alto":14.5401465717}},"10A":{"mean":3.56078512684,"sd":0.163007927034,"lo":3.02518768674,"hi":4.1912079621,"min":2.638,"max":6.175,"imin":810,"imax":479,"n":882,"below":9.97732426304,"short":true,"off":0,"z":["Barato frente a lo habitual","var(--ok)","g"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":20.1444618952,"prom":17.1144216544,"alto":14.5401465717}},"max":{"mean":3.56078512684,"sd":0.163007927034,"lo":3.02518768674,"hi":4.1912079621,"min":2.638,"max":6.175,"imin":810,"imax":479,"n":882,"below":9.97732426304,"short":false,"off":0,"z":["Barato frente a lo habitual","var(--ok)","g"],"zz":[["Caro frente a lo habitual","var(--danger)","r"],["Dentro de su rango habitual","var(--warn)","w"],["Barato frente a lo habitual","var(--ok)","g"]],"imp":{"bajo":20.1444618952,"prom":17.1144216544,"alto":14.5401465717}}}}}};

// ════════════════════════════════════════════════════════════════════════
// C2 — stats / zona / precioImplicito / valorJusto
// ════════════════════════════════════════════════════════════════════════
const serieDe = (k, pts, over) => Object.assign({ k, s: pts, now: pts.length ? pts[pts.length - 1][1] : null, ns: 0, desde: pts.length ? pts[0][0] : null, frecuencia: 'diaria', inv: k === 'ey' || k === 'fy', base: '' }, over || {});
// Días hábiles (lunes a viernes) terminando en `ultimo`, de más viejo a más nuevo.
function diasHabilesHasta(ultimo, n) {
  const out = []; let t = Date.parse(ultimo + 'T00:00:00Z');
  while (out.length < n) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) out.push(new Date(t).toISOString().slice(0, 10)); t -= 864e5; }
  return out.reverse();
}
const conFechas = (vals, ultimo = '2026-12-08') => diasHabilesHasta(ultimo, vals.length).map((f, i) => [f, vals[i]]);
const trimestres = (n, fn) => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2020, 3 + 3 * i, 0)).toISOString().slice(0, 10), fn(i)]);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);
const COLOR = { 'var(--ok)': 'ok', 'var(--warn)': 'warn', 'var(--danger)': 'danger' };

test.describe('stats / zona / precioImplicito · paridad de FÓRMULAS con la maqueta (MQ st3, zoneOf, implied)', () => {
  // `MQ` (abajo) son series de la maqueta aprobada (KAEL: las últimas 1300 ruedas; SOLM, banco: toda su historia, 882) y lo que ESA MISMA maqueta calculó
  // sobre ellas ejecutando su código en un navegador. Las fechas son los días hábiles hasta `ultimo`.
  // La maqueta recorta por CANTIDAD de puntos (252/756/…) sobre series sin huecos; el módulo recorta por FECHA (§3.3). Por eso:
  //   · para cada ventana se aplican st3 / zoneOf / implied de la maqueta (portados tal cual, abajo) sobre el MISMO recorte por fecha que hace el módulo;
  //   · para `max` (recorte idéntico: todo) además se compara contra lo que la maqueta calculó de verdad en el navegador (`MQ[t].esp`).
  function st3MQ(q, now) {   // MQ línea 1290, sobre el recorte `q` (valores)
    const n = q.length, lq = q.map(Math.log), mu = lq.reduce((a, b) => a + b, 0) / n, sl = Math.sqrt(lq.reduce((a, b) => a + (b - mu) ** 2, 0) / n);
    let mi = 0, ma = 0; q.forEach((v, i) => { if (v < q[mi]) mi = i; if (v > q[ma]) ma = i; });
    return { mean: Math.exp(mu), sd: sl, lo: Math.exp(mu - sl), hi: Math.exp(mu + sl), min: q[mi], max: q[ma], imin: mi, imax: ma, n, below: q.filter(v => v > now).length / n * 100 };
  }
  const zoneOfMQ = (inv, S, v) => { const lo = v < S.lo, hi = v > S.hi; if (inv) return lo ? ['Caro frente a lo habitual', 'var(--danger)', 'r'] : hi ? ['Barato frente a lo habitual', 'var(--ok)', 'g'] : ['Dentro de su rango habitual', 'var(--warn)', 'w']; return lo ? ['Bajo lo habitual', 'var(--ok)', 'g'] : hi ? ['Sobre lo habitual', 'var(--danger)', 'r'] : ['Dentro de su rango habitual', 'var(--warn)', 'w']; };
  const impliedMQ = (p, dnR, k, inv, now, lvl) => { const f = inv ? now / lvl : lvl / now; return ['ev', 'evs'].includes(k) ? p * ((1 + dnR) * f - dnR) : p * f; };   // MQ línea 1840
  const ANIOS_RK = { '1A': 1, '3A': 3, '5A': 5, '10A': 10 };
  const corte = (hoy, rk) => (Number(hoy.slice(0, 4)) - ANIOS_RK[rk]) + hoy.slice(4);   // hoy − N años (fecha)
  const mas30 = f => new Date(Date.parse(f + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);
  const casos = [];
  for (const t of Object.keys(MQ)) for (const k of Object.keys(MQ[t].mx)) for (const rk of ['1A', '3A', '5A', '10A', 'max']) casos.push([t, k, rk]);
  const armar = (t, k) => {
    const m = MQ[t].mx[k], vals = m.s.split(' ').map(Number), fechas = diasHabilesHasta(MQ[t].ultimo, vals.length);
    return { serie: serieDe(k, fechas.map((f, i) => [f, vals[i]]), { now: m.now }), pts: fechas.map((f, i) => [f, vals[i]]) };
  };
  test('las fechas generadas coinciden con las de la maqueta (primer y último día)', () => {
    for (const t of Object.keys(MQ)) { const f = diasHabilesHasta(MQ[t].ultimo, Object.values(MQ[t].mx)[0].s.split(' ').length); expect(f[0]).toBe(MQ[t].primero); }
  });
  for (const [t, k, rk] of casos) {
    test(`${t} · ${k} · ${rk}: media, banda, mín/máx, n, below, short y zona = st3/zoneOf/implied de la maqueta sobre el mismo recorte por fecha`, () => {
      const { serie, pts } = armar(t, k), hoy = MQ[t].ultimo, S = V.stats(serie, rk, hoy);
      const q = rk === 'max' ? pts : pts.filter(p => p[0] > corte(hoy, rk));
      const E = st3MQ(q.map(p => p[1]), serie.now);
      for (const c of ['mean', 'sd', 'lo', 'hi', 'min', 'max']) expect(rel(S[c], E[c]), c).toBeLessThan(1e-9);
      expect(S.n).toBe(E.n); expect(rel(S.below, E.below) < 1e-9 || S.below === E.below).toBe(true);
      expect(S.fmin).toBe(q[E.imin][0]); expect(S.fmax).toBe(q[E.imax][0]);
      expect(S.desde).toBe(pts[0][0]);
      expect(S.short).toBe(rk !== 'max' && pts[0][0] > mas30(corte(hoy, rk)));
      expect(S.n).toBe(q.length); expect(S.puntos[0][0]).toBe(q[0][0]);
      const inv = MQ[t].mx[k].inv, z = V.zona(serie, S, serie.now), ez = zoneOfMQ(inv, E, serie.now);
      expect([z.texto, z.clave, z.color]).toEqual([ez[0], ez[2], COLOR[ez[1]]]);
      // zona en tres puntos: bajo la banda, en el medio, sobre la banda
      [E.lo * 0.9, E.mean, E.hi * 1.1].forEach(v => { const zz = V.zona(serie, S, v), ee = zoneOfMQ(inv, E, v); expect([zz.texto, zz.clave]).toEqual([ee[0], ee[2]]); });
      // precio implícito en los tres niveles, con deuda neta = dnR × capitalización (acc = 1 y acc = 2e9: no depende de la escala)
      for (const acc of [1, 2e9]) {
        const ctx = { precio: MQ[t].p, acc, deudaNeta: MQ[t].dnR * MQ[t].p * acc };
        const niveles = { bajo: [S.lo, E.lo], prom: [S.mean, E.mean], alto: [S.hi, E.hi] };
        for (const lv of ['bajo', 'prom', 'alto']) {
          const mio = V.precioImplicito(serie, niveles[lv][0], ctx), esp = impliedMQ(MQ[t].p, MQ[t].dnR, k, inv, serie.now, niveles[lv][1]);
          if (esp > 0) expect(rel(mio, esp), `${lv} acc=${acc}`).toBeLessThan(1e-9); else expect(mio).toBeNull();
        }
      }
    });
  }
  for (const t of Object.keys(MQ)) for (const k of Object.keys(MQ[t].mx)) {
    test(`${t} · ${k} · max: igual a lo que la maqueta calculó de verdad en el navegador (recorte idéntico: todo)`, () => {
      const { serie } = armar(t, k), esp = MQ[t].esp[k].max, S = V.stats(serie, 'max', MQ[t].ultimo);
      for (const c of ['mean', 'sd', 'lo', 'hi', 'min', 'max']) expect(rel(S[c], esp[c]), c).toBeLessThan(1e-9);
      expect(S.n).toBe(esp.n); expect(S.short).toBe(false); expect(rel(S.below, esp.below) < 1e-9 || S.below === esp.below).toBe(true);
      const z = V.zona(serie, S, serie.now); expect([z.texto, z.clave, COLOR[esp.z[1]]]).toEqual([esp.z[0], esp.z[2], z.color]);
    });
  }
  test('sanidad de la paridad: hay EV y rendimientos, un banco, ventanas cortas y las tres zonas (no es una comparación trivial)', () => {
    expect(casos.some(c => c[1] === 'ev') && casos.some(c => c[1] === 'fy') && casos.some(c => c[0] === 'SOLM')).toBe(true);
    const { serie } = armar('SOLM', 'pe'); expect(V.stats(serie, '5A', MQ.SOLM.ultimo).short).toBe(true);
    const k = armar('KAEL', 'pe'); expect(V.stats(k.serie, '5A', MQ.KAEL.ultimo).short).toBe(false); expect(V.stats(k.serie, '10A', MQ.KAEL.ultimo).short).toBe(true);
    expect(['g', 'w', 'r'].every(c => casos.some(([t, kk, rk]) => MQ[t].esp[kk][rk].z[2] === c) || casos.some(([t, kk, rk]) => MQ[t].esp[kk][rk].zz.some(z => z[2] === c)))).toBe(true);
  });
});

test.describe('stats · ventana más larga que la historia, trimestral, vacíos', () => {
  const vals = n => Array.from({ length: n }, (_, i) => 20 + Math.sin(i / 7) * 3 + i / 400);
  const HOY = '2026-12-08', corteDe = (hoy, a) => (Number(hoy.slice(0, 4)) - a) + hoy.slice(4);
  test('400 días hábiles: la ventana es por FECHA (fecha > hoy − N años); 3A y 5A usan todo con `short:true` y `desde` = primer día; `max` nunca es short', () => {
    const s = serieDe('pe', conFechas(vals(400)));
    const a1 = V.stats(s, '1A'), a3 = V.stats(s, '3A'), a5 = V.stats(s, '5A'), mx = V.stats(s, 'max');
    expect(a1.n).toBe(s.s.filter(p => p[0] > corteDe(HOY, 1)).length); expect(a1.puntos[0][0] > '2025-12-08').toBe(true); expect(s.s.some(p => p[0] === '2025-12-08')).toBe(true);
    expect(a1.short).toBe(false);
    expect(a3.n).toBe(400); expect(a3.short).toBe(true); expect(a3.desde).toBe(s.s[0][0]);
    expect(a5.n).toBe(400); expect(a5.short).toBe(true); expect(a5.desde).toBe(s.s[0][0]);
    expect(mx.n).toBe(400); expect(mx.short).toBe(false);
    expect(a3.mean).toBe(a5.mean);                               // misma ventana efectiva
    expect(a1.mean).not.toBe(a3.mean);
    expect(a3.unidad).toBe('días'); expect(a3.hay).toBe('Hay 400 días de datos');
  });
  test('`hoy` por defecto = fecha del último punto de la serie; si viene, manda el que viene', () => {
    const s = serieDe('pe', conFechas(vals(400)));
    expect(V.stats(s, '1A')).toEqual(V.stats(s, '1A', HOY));
    const antes = V.stats(s, '1A', '2026-06-30');   // ventana 2025-06-30 → … (incluye todo lo posterior: el contrato es «fecha > hoy − N años»)
    expect(antes.puntos[0][0] > '2025-06-30').toBe(true); expect(antes.n).toBeGreaterThan(V.stats(s, '1A').n);
  });
  test('`short` por fecha (§3.3): true si el primer punto es posterior a hoy − N años + 30 días; con 20 días de margen NO es short, con 40 sí', () => {
    // hoy = 2026-12-08, 1A → corte 2025-12-08; el límite del asterisco es 2026-01-07
    const justo = serieDe('pe', [['2025-12-26', 20], ...conFechas(vals(200)).filter(p => p[0] > '2025-12-26')]);
    const tarde = serieDe('pe', [['2026-02-16', 20], ...conFechas(vals(200)).filter(p => p[0] > '2026-02-16')]);
    expect(justo.s[0][0]).toBe('2025-12-26'); expect(V.stats(justo, '1A', HOY).short).toBe(false);
    expect(tarde.s[0][0]).toBe('2026-02-16'); expect(V.stats(tarde, '1A', HOY).short).toBe(true); expect(V.stats(tarde, '1A', HOY).desde).toBe('2026-02-16');
  });
  test('HUECO: serie con 400 días sin datos — 3A empieza en hoy − 3 años (no antes, ni «los últimos 756 puntos»); la media sale de la ventana por fecha', () => {
    const B = conFechas(vals(600), HOY);                                        // ≈ 2024-09 … 2026-12 (≈ 840 días)
    const finA = new Date(Date.parse(B[0][0] + 'T00:00:00Z') - 400 * 864e5).toISOString().slice(0, 10);   // hueco de 400 días entre A y B
    const A = conFechas(Array.from({ length: 300 }, (_, i) => 40 + (i % 5)), finA);   // valores MUY distintos (40-44) para que se note si se cuelan
    expect(A[A.length - 1][0] < corteDe(HOY, 3)).toBe(true);                    // A queda toda antes del corte de 3 años
    const s = serieDe('pe', [...A, ...B]), a3 = V.stats(s, '3A', HOY);
    expect(a3.n).toBe(600); expect(a3.puntos[0][0]).toBe(B[0][0]); expect(a3.puntos[0][0] > corteDe(HOY, 3)).toBe(true);
    expect(a3.mean).toBeCloseTo(V.stats(serieDe('pe', B), 'max', HOY).mean, 12);   // = la media de B sola: A no entra
    // por puntos (lo viejo) habría tomado 600 de B + 156 de A (≈ 41): la media se hubiera ido bien arriba
    const porPuntos = Math.exp([...A, ...B].slice(-756).reduce((a, p) => a + Math.log(p[1]), 0) / 756);
    expect(porPuntos / a3.mean - 1).toBeGreaterThan(0.03);
    // 5A sí alcanza a A parcialmente: el corte de 5 años es anterior al inicio de A
    const a5 = V.stats(s, '5A', HOY); expect(a5.n).toBe(900); expect(A[0][0] > '2022-01-07').toBe(true); expect(a5.short).toBe(true); expect(a5.desde).toBe(A[0][0]);
  });
  test('HUECO y `short`: lo decide solo el primer punto de la serie, no el hueco — con hueco en el medio y primer punto viejo, no es short; con primer punto reciente, sí', () => {
    const viejo = serieDe('pe', [...conFechas(vals(100), '2023-06-30'), ...conFechas(vals(300), HOY)]);
    expect(viejo.s[0][0] < corteDe(HOY, 3)).toBe(true);
    expect(V.stats(viejo, '3A', HOY).short).toBe(false);
    const reciente = serieDe('pe', [...conFechas(vals(100), '2025-06-30'), ...conFechas(vals(100), HOY)]);
    expect(reciente.s[0][0] > '2023-12-08').toBe(true); expect(V.stats(reciente, '3A', HOY).short).toBe(true); expect(V.stats(reciente, '3A', HOY).desde).toBe(reciente.s[0][0]);
  });
  test('ventana sin ningún punto (`hoy` muy posterior a la serie) → vacío con motivo, no NaN', () => {
    const s = serieDe('pe', conFechas(vals(400)));
    const r = V.stats(s, '1A', '2030-01-01'); expect(r.vacio).toBe(true); expect(r.motivo).toMatch(/ventana/i);
  });
  test('frecuencia trimestral: la ventana es por fecha igual (1A = 4 trimestres, 3A = 12, 5A = 20) y se rotula «trimestres», nunca «días»', () => {
    const s = serieDe('pef', trimestres(20, i => 18 + i * 0.3), { frecuencia: 'trimestral' });   // 2020-03-31 … 2024-12-31
    const a1 = V.stats(s, '1A'), a3 = V.stats(s, '3A'), a5 = V.stats(s, '5A'), a10 = V.stats(s, '10A');
    expect([a1.n, a3.n, a5.n, a10.n]).toEqual([4, 12, 20, 20]);
    expect([a1.short, a3.short, a5.short, a10.short]).toEqual([false, false, true, true]);   // la serie arranca 2020-03-31: más tarde que 2019-12-31 + 30 días
    expect(a10.desde).toBe(s.s[0][0]);
    expect(a5.unidad).toBe('trimestres'); expect(a5.hay).toBe('Hay 20 trimestres de datos'); expect(a5.hay).not.toContain('días');
    expect(a1.mean).toBeCloseTo(Math.exp(s.s.slice(-4).reduce((a, p) => a + Math.log(p[1]), 0) / 4), 9);
  });
  test('P/E adelantado de la fixture (trimestral, 24 puntos): unidad «trimestres», 10A es short y `desde` es el primer trimestre', () => {
    const T = 'KAEL', emp = D.config().empresas.find(e => e.ticker === T);
    const r = V.seriesMultiplos({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), peSa: D.peSa(), emp });
    const hoy = D.precio(T).cierres.slice(-1)[0][0], S = V.stats(r.pef, '10A', hoy);
    expect(S.unidad).toBe('trimestres'); expect(S.n).toBe(24); expect(S.short).toBe(true); expect(S.desde).toBe(r.pef.desde);
    expect(V.stats(r.pef, '3A', hoy).n).toBe(r.pef.s.filter(p => p[0] > corteDe(hoy, 3)).length);
  });
  test('muy poca historia → vacío con el motivo y la unidad (60 días / 8 trimestres)', () => {
    expect(V.stats(serieDe('pe', conFechas(vals(59))), '5A')).toEqual({ vacio: true, motivo: 'Hay 59 días de datos' });
    expect(V.stats(serieDe('pe', conFechas(vals(60))), '5A').vacio).toBeUndefined();
    expect(V.stats(serieDe('pef', trimestres(7, i => 20 + i), { frecuencia: 'trimestral' }), '5A')).toEqual({ vacio: true, motivo: 'Hay 7 trimestres de datos' });
    expect(V.stats(serieDe('pef', trimestres(8, i => 20 + i), { frecuencia: 'trimestral' }), '5A').vacio).toBeUndefined();
    expect(V.stats(serieDe('pe', []), '5A')).toEqual({ vacio: true, motivo: 'Hay 0 días de datos' });
  });
  test('serie apagada (`na`), pendiente (`pend`), ausente o ventana inválida → vacío con motivo; banco y PEG de la fixture', () => {
    expect(V.stats(serieDe('ev', [], { na: 'No aplica a bancos' }), '5A')).toEqual({ vacio: true, motivo: 'No aplica a bancos' });
    expect(V.stats(serieDe('peg', [], { pend: 'la historia del PEG necesita consenso histórico' }), '5A').motivo).toBe('la historia del PEG necesita consenso histórico');
    expect(V.stats(undefined, '5A').vacio).toBe(true);
    expect(V.stats(serieDe('pe', conFechas(vals(100))), '7A')).toEqual({ vacio: true, motivo: 'ventana inválida' });
    const T = 'SOLM', emp = D.config().empresas.find(e => e.ticker === T);
    const r = V.seriesMultiplos({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), peSa: D.peSa(), emp });
    expect(V.stats(r.ev, '5A').vacio).toBe(true); expect(V.stats(r.ev, '5A').motivo).toMatch(/bancos/);
    expect(V.stats(r.pe, '5A').vacio).toBeUndefined();
  });
  test('`now` null (último cierre sin múltiplo): la banda se calcula igual, pero `below` es null (nunca se compara contra 0)', () => {
    const s = serieDe('pe', conFechas(vals(300)), { now: null, nowMotivo: 'n/s' });
    const S = V.stats(s, '1A');
    expect(S.below).toBeNull(); expect(S.mean).toBeGreaterThan(0);
  });
  test('below = % de la ventana por ENCIMA de `now` (mano): now en la mediana → ~50; now en el mínimo → ~100 (excluye el propio)', () => {
    const s = serieDe('pe', conFechas(Array.from({ length: 100 }, (_, i) => 10 + i)), { now: 59.5 });
    expect(V.stats(s, 'max').below).toBe(50);
    const bajo = serieDe('pe', conFechas(Array.from({ length: 100 }, (_, i) => 10 + i)), { now: 10 });
    expect(V.stats(bajo, 'max').below).toBe(99);
  });
  test('mín y máx con su fecha (la primera si se repite)', () => {
    const v = vals(100); v[10] = 5; v[70] = 99; v[80] = 99;
    const s = serieDe('pe', conFechas(v)), S = V.stats(s, 'max');
    expect([S.min, S.fmin]).toEqual([5, s.s[10][0]]); expect([S.max, S.fmax]).toEqual([99, s.s[70][0]]);
  });
});

test.describe('zona · now null y rendimientos', () => {
  const s = serieDe('pe', conFechas(Array.from({ length: 200 }, (_, i) => 18 + (i % 10))), { now: null, nowMotivo: 'n/s' });
  const S = V.stats(s, '1A');
  test('v null (último cierre sin múltiplo) → sin zona, con el motivo; nunca «Bajo lo habitual» por tratar null como 0', () => {
    const z = V.zona(s, S, null);
    expect(z).toEqual({ texto: null, color: null, clave: null, motivo: 'n/s' });
    expect(V.zona(s, S, undefined).texto).toBeNull(); expect(V.zona(s, S, NaN).texto).toBeNull();
    expect(V.zona(serieDe('pe', conFechas([1, 2, 3]), { now: null }), S, null).motivo).toBe('sin dato');
  });
  test('estadística vacía → sin zona con el motivo de la estadística', () => {
    const corta = serieDe('pe', conFechas([1, 2, 3])), Sv = V.stats(corta, '5A');
    expect(V.zona(corta, Sv, 2)).toEqual({ texto: null, color: null, clave: null, motivo: 'Hay 3 días de datos' });
  });
  test('múltiplo normal: bajo la banda = barato (verde); sobre la banda = caro (rojo); dentro = ámbar', () => {
    expect(V.zona(s, S, S.lo * 0.9)).toEqual({ texto: 'Bajo lo habitual', color: 'ok', clave: 'g' });
    expect(V.zona(s, S, S.hi * 1.1)).toEqual({ texto: 'Sobre lo habitual', color: 'danger', clave: 'r' });
    expect(V.zona(s, S, S.mean)).toEqual({ texto: 'Dentro de su rango habitual', color: 'warn', clave: 'w' });
  });
  test('rendimiento (inv): se invierte — por encima de la banda es BARATO, por debajo CARO', () => {
    const e = serieDe('ey', conFechas(Array.from({ length: 200 }, (_, i) => 4 + (i % 10) / 5)), { now: 4 }), Se = V.stats(e, '1A');
    expect(e.inv).toBe(true);
    expect(V.zona(e, Se, Se.hi * 1.1)).toEqual({ texto: 'Barato frente a lo habitual', color: 'ok', clave: 'g' });
    expect(V.zona(e, Se, Se.lo * 0.9)).toEqual({ texto: 'Caro frente a lo habitual', color: 'danger', clave: 'r' });
    expect(V.zona(e, Se, Se.mean)).toEqual({ texto: 'Dentro de su rango habitual', color: 'warn', clave: 'w' });
  });
});

test.describe('precioImplicito', () => {
  const pe = serieDe('pe', conFechas([20, 20, 20]), { now: 20 });
  test('no-EV: precio × nivel ÷ now (a mano)', () => {
    expect(V.precioImplicito(pe, 25, { precio: 100 })).toBeCloseTo(125, 10);
    expect(V.precioImplicito(pe, 15, { precio: 100 })).toBeCloseTo(75, 10);
    expect(V.precioImplicito(serieDe('ps', [], { now: 4 }), 5, { precio: 80 })).toBeCloseTo(100, 10);
  });
  test('rendimiento (inv): precio × now ÷ nivel — un rendimiento más alto (más barato) da un precio más bajo', () => {
    const ey = serieDe('ey', [], { now: 5 });
    expect(V.precioImplicito(ey, 4, { precio: 100 })).toBeCloseTo(125, 10);   // si rindiera 4 en vez de 5, la acción valdría más
    expect(V.precioImplicito(ey, 10, { precio: 100 })).toBeCloseTo(50, 10);
  });
  test('EV/EBITDA y EV/Ventas pasan por la deuda neta (a mano): ((precio × acc + deuda) × nivel ÷ now − deuda) ÷ acc', () => {
    const ev = serieDe('ev', [], { now: 10 }), evs = serieDe('evs', [], { now: 2 });
    expect(V.precioImplicito(ev, 12, { precio: 100, acc: 10, deudaNeta: 200 })).toBeCloseTo(124, 10);
    expect(V.precioImplicito(evs, 3, { precio: 100, acc: 10, deudaNeta: -100 })).toBeCloseTo(((1000 - 100) * 1.5 + 100) / 10, 10);   // caja neta
    expect(V.precioImplicito(ev, 10, { precio: 100, acc: 10, deudaNeta: 200 })).toBeCloseTo(100, 10);   // nivel = hoy → el precio de hoy
  });
  test('EV sin acciones o sin deuda neta → null (no se inventa); resultado ≤ 0 → null', () => {
    const ev = serieDe('ev', [], { now: 10 });
    expect(V.precioImplicito(ev, 12, { precio: 100, deudaNeta: 200 })).toBeNull();
    expect(V.precioImplicito(ev, 12, { precio: 100, acc: 10 })).toBeNull();
    expect(V.precioImplicito(ev, 1, { precio: 100, acc: 10, deudaNeta: 200 })).toBeNull();   // (1200 × 0,1 − 200) ÷ 10 < 0
  });
  test('sin `now`, banco (`na`), pendiente, sin precio o nivel inválido → null; nunca 0 ni NaN', () => {
    expect(V.precioImplicito(serieDe('pe', [], { now: null, nowMotivo: 'n/s' }), 25, { precio: 100 })).toBeNull();
    expect(V.precioImplicito(serieDe('ev', [], { now: null, na: 'No aplica a bancos' }), 12, { precio: 100, acc: 10, deudaNeta: 0 })).toBeNull();
    expect(V.precioImplicito(serieDe('peg', [], { now: 1.2, pend: 'x' }), 1, { precio: 100 })).toBeNull();
    expect(V.precioImplicito(pe, 25, { precio: null })).toBeNull();
    expect(V.precioImplicito(pe, 25, {})).toBeNull(); expect(V.precioImplicito(pe, 25)).toBeNull();
    expect(V.precioImplicito(pe, null, { precio: 100 })).toBeNull(); expect(V.precioImplicito(pe, NaN, { precio: 100 })).toBeNull(); expect(V.precioImplicito(pe, 0, { precio: 100 })).toBeNull();
    expect(V.precioImplicito(null, 25, { precio: 100 })).toBeNull();
  });
});

test.describe('valorJusto', () => {
  const T = 'KAEL', emp = D.config().empresas.find(e => e.ticker === T);
  const series = V.seriesMultiplos({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), peSa: D.peSa(), emp });
  const ultimo = D.precio(T).cierres.slice(-1)[0], precio = ultimo[1], ctx = { precio, acc: 2e9, deudaNeta: 3e10, hoy: ultimo[0] };
  test('la regla elige múltiplo, ventana y tramo: valor = precio implícito del nivel de la banda; distancia = precio ÷ valor − 1; rótulo y escenario de MQ', () => {
    const regla = { mult: 'pe', ventana: '5A', tramo: 'prom', desde: '2026-12-10' }, S = V.stats(series.pe, '5A');
    const r = V.valorJusto(regla, series, ctx);
    expect(r.valor).toBeCloseTo(precio * S.mean / series.pe.now, 8);
    expect(r.distancia).toBeCloseTo(precio / r.valor - 1, 12);
    expect(r.rotulo).toBe('P/E · promedio 5 años'); expect(r.escenario).toBe('Base');
    const bajo = V.valorJusto({ ...regla, tramo: 'bajo' }, series, ctx), alto = V.valorJusto({ ...regla, tramo: 'alto' }, series, ctx);
    expect(bajo.escenario).toBe('Pesimista'); expect(alto.escenario).toBe('Optimista');
    expect(bajo.valor).toBeLessThan(r.valor); expect(r.valor).toBeLessThan(alto.valor);
  });
  test('EV/EBITDA usa la deuda neta del contexto; rendimiento invierte; adelantado trimestral rotula la ventana «todo el historial»', () => {
    const ev = V.valorJusto({ mult: 'ev', ventana: '3A', tramo: 'prom' }, series, ctx), Sev = V.stats(series.ev, '3A');
    expect(ev.valor).toBeCloseTo(((precio * ctx.acc + ctx.deudaNeta) * Sev.mean / series.ev.now - ctx.deudaNeta) / ctx.acc, 6);
    expect(ev.rotulo).toBe('EV/EBITDA · promedio 3 años');
    const ey = V.valorJusto({ mult: 'ey', ventana: '1A', tramo: 'alto' }, series, ctx), Sey = V.stats(series.ey, '1A');
    expect(ey.valor).toBeCloseTo(precio * series.ey.now / Sey.hi, 8); expect(ey.rotulo).toBe('Rendimiento de las ganancias · promedio 1 año');
    const pef = V.valorJusto({ mult: 'pef', ventana: 'max', tramo: 'prom' }, series, ctx);
    expect(pef.rotulo).toBe('P/E adelantado · promedio todo el historial'); expect(pef.valor).toBeGreaterThan(0);
  });
  test('pasa `hoy` (último cierre) a la ventana: sin `hoy` usa el último punto de la serie (mismo valor); con un `hoy` posterior a toda la serie la ventana queda vacía → null', () => {
    const regla = { mult: 'pe', ventana: '3A', tramo: 'prom' }, sinHoy = { precio, acc: ctx.acc, deudaNeta: ctx.deudaNeta };
    expect(V.valorJusto(regla, series, sinHoy).valor).toBe(V.valorJusto(regla, series, ctx).valor);
    expect(V.valorJusto(regla, series, { ...ctx, hoy: '2040-01-01' })).toBeNull();
    const S = V.stats(series.pe, '3A', ultimo[0]); expect(V.valorJusto(regla, series, ctx).valor).toBeCloseTo(precio * S.mean / series.pe.now, 8);
  });
  test('se recalcula siempre: si cambia el múltiplo de hoy (la ganancia), cambia el valor justo con la misma regla', () => {
    const regla = { mult: 'pe', ventana: '5A', tramo: 'prom' };
    const a = V.valorJusto(regla, series, ctx), otras = { ...series, pe: { ...series.pe, now: series.pe.now * 1.25 } };
    expect(V.valorJusto(regla, otras, ctx).valor).toBeCloseTo(a.valor / 1.25, 8);
  });
  test('sin valor justo (null, no 0): regla vacía, múltiplo apagado (banco), pendiente (PEG), sin historia suficiente, `now` null, precio ausente', () => {
    expect(V.valorJusto(null, series, ctx)).toBeNull(); expect(V.valorJusto({ mult: 'pe', ventana: '5A', tramo: 'prom' }, null, ctx)).toBeNull();
    expect(V.valorJusto({ mult: 'peg', ventana: '5A', tramo: 'prom' }, series, ctx)).toBeNull();
    const S = 'SOLM', empB = D.config().empresas.find(e => e.ticker === S);
    const sb = V.seriesMultiplos({ precio: D.precio(S), historia: D.historia(S), mercado: D.mercado(S), peSa: D.peSa(), emp: empB });
    expect(V.valorJusto({ mult: 'ev', ventana: '5A', tramo: 'prom' }, sb, { precio: 10, acc: 1e9, deudaNeta: 0 })).toBeNull();
    expect(V.valorJusto({ mult: 'pe', ventana: '5A', tramo: 'prom' }, { pe: serieDe('pe', conFechas([10, 11, 12])) }, ctx)).toBeNull();
    expect(V.valorJusto({ mult: 'pe', ventana: '5A', tramo: 'prom' }, { pe: { ...series.pe, now: null, nowMotivo: 'n/s' } }, ctx)).toBeNull();
    expect(V.valorJusto({ mult: 'pe', ventana: '5A', tramo: 'prom' }, series, { precio: null })).toBeNull();
    expect(V.valorJusto({ mult: 'pe', ventana: '5A', tramo: 'prom' }, series, undefined)).toBeNull();
  });
  test('la API de C1 no cambió de forma: las 11 claves y cada múltiplo con `k,s,now,ns,desde,frecuencia,inv,base`', () => {
    expect(Object.keys(series)).toEqual(V.ORDEN);
    for (const s of Object.values(series)) for (const c of ['k', 's', 'now', 'ns', 'desde', 'frecuencia', 'inv', 'base']) expect(s).toHaveProperty(c);
  });
});

// ═══ C3 · contra el sector, contra los rivales y rendimiento ═══
const cfg3 = D.config(), man3 = D.manual();
const emp3 = T => Object.assign({}, cfg3.empresas.find(e => e.ticker === T), man3.empresas[T], { mercado: D.mercado(T) });   // config + manual + mercado-<T>.json de la empresa, como lo arma el front
const ser3 = T => V.seriesMultiplos({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), peSa: D.peSa(), emp: emp3(T) });
const hoy3 = D.precio('KAEL').cierres.slice(-1)[0][0];
const SEC = D.sectorMercado(), PARES = D.paresMercado(), TASA = D.tasa10a();
const sk = (k, now, over) => serieDe(k, [], Object.assign({ now, desde: null }, over));   // serie mínima con `now` a mano

test.describe('contraSector (§3.7)', () => {
  const KAEL = emp3('KAEL'), S = ser3('KAEL');
  test('KAEL (sector «pagos» aprobado): trae mediana, cuartiles, mín/máx y n del archivo; vsMed y vsProm5 en % (empresa ÷ referencia − 1)', () => {
    const r = V.contraSector(SEC, KAEL, S.pe, hoy3), m = SEC.sectores.pagos.mult.pe, p5 = V.stats(S.pe, '5A', hoy3).mean;
    expect(r.pendiente).toBeUndefined();
    expect(r).toMatchObject({ nombre: 'Redes de pago', n: m.n, med: m.med, p25: m.p25, p75: m.p75, min: m.min, max: m.max });
    expect(r.vsMed).toBeCloseTo((S.pe.now / m.med - 1) * 100, 10);
    expect(r.prom5).toBeCloseTo(p5, 10); expect(r.vsProm5).toBeCloseTo((S.pe.now / p5 - 1) * 100, 10);
    expect(r.barato).toBe(r.vsMed < 0);
  });
  test('prom5 recibido por parámetro gana sobre el cálculo; prom5 null → vsProm5 null con motivo (nunca 0)', () => {
    expect(V.contraSector(SEC, KAEL, S.pe, hoy3, 20).vsProm5).toBeCloseTo((S.pe.now / 20 - 1) * 100, 10);
    const r = V.contraSector(SEC, KAEL, S.pe, hoy3, null);
    expect(r.vsProm5).toBeNull(); expect(r.vsProm5Motivo).toBe('sin promedio de 5 años'); expect(r.vsMed).not.toBeNull();
    const peg = V.contraSector(SEC, KAEL, S.peg, hoy3);   // PEG no tiene historia → sin promedio, pero sí sector
    expect(peg.vsProm5).toBeNull(); expect(peg.vsMed).not.toBeNull();
  });
  test('sin sector en la config → pendiente (el front pinta PEND); sector sin aprobar o sin calcular → pendiente; sin config de empresa → pendiente', () => {
    expect(V.contraSector(SEC, emp3('NOVA'), S.pe, hoy3)).toMatchObject({ pendiente: true });
    expect(V.contraSector(SEC, emp3('NOVA'), S.pe, hoy3).motivo).toMatch(/sin sector/);
    const mkt = V.contraSector(SEC, emp3('ORBX'), ser3('ORBX').pe, hoy3);   // «mkt»: aprobado null → el job no lo calcula
    expect(mkt).toEqual({ pendiente: true, motivo: 'el sector todavía no está aprobado o calculado' });
    expect(V.contraSector(SEC, null, S.pe, hoy3)).toMatchObject({ pendiente: true });
    expect(V.contraSector(null, KAEL, S.pe, hoy3)).toMatchObject({ pendiente: true });
    expect(V.contraSector(SEC, KAEL, null, hoy3)).toMatchObject({ pendiente: true });
  });
  test('mediana null (menos de 5 empresas con dato) → pendiente con el motivo del archivo, no 0 ni un vs falso', () => {
    const r = V.contraSector(SEC, KAEL, S.pebit, hoy3);
    expect(SEC.sectores.pagos.mult.pebit.med).toBeNull();
    expect(r).toEqual({ pendiente: true, motivo: 'menos de 5 empresas con dato' });
    expect(V.contraSector(SEC, KAEL, sk('pf', 20), hoy3)).toEqual({ pendiente: true, motivo: 'sin dato comparable' });   // pf/fy: el sector no los calcula
    expect(V.contraSector(SEC, KAEL, sk('ps', 5), hoy3, 5)).not.toHaveProperty('pendiente');
  });
  test('banco (múltiplo apagado en la empresa) → pendiente + noAplica con el motivo de la serie; su P/E sí se compara con bancos', () => {
    const sb = ser3('SOLM'), r = V.contraSector(SEC, emp3('SOLM'), sb.ev, hoy3);
    expect(r).toEqual({ pendiente: true, noAplica: true, motivo: sb.ev.na });
    const pe = V.contraSector(SEC, emp3('SOLM'), sb.pe, hoy3);
    expect(pe.nombre).toBe('Bancos digitales'); expect(pe.med).toBe(SEC.sectores.banco.mult.pe.med);
  });
  test('puesto: 1 = el más barato, contando solo miembros con dato y sin contar a la empresa dos veces; de = los que compiten', () => {
    const miembros = { KAEL: { pe: 99 }, A: { pe: 10 }, B: { pe: 20 }, C: { pe: null }, D: { pe: 40 }, E: { pe: 50 }, F: { pe: 60 } };
    const sec = { sectores: { z: { nombre: 'Z', n: 7, mult: { pe: { med: 40, p25: 20, p75: 50, min: 10, max: 60, n: 5, n_excluidos: 1 } }, miembros } } };
    const emp = { ticker: 'KAEL', sector: 'z' };
    const r = (now, inv) => V.contraSector(sec, emp, sk('pe', now, { inv: !!inv }), hoy3, 30);
    expect(r(5)).toMatchObject({ puesto: 1, de: 6 });       // más barato que todos
    expect(r(30)).toMatchObject({ puesto: 3, de: 6 });      // 10 y 20 por debajo; el 99 de la propia ficha NO cuenta
    expect(r(20)).toMatchObject({ puesto: 2 });             // empate con B (20): la empresa queda antes
    expect(r(70)).toMatchObject({ puesto: 6, de: 6 });
    // rendimientos (inv): el de mayor valor es el más barato
    expect(r(55, true)).toMatchObject({ puesto: 2 }); expect(r(70, true)).toMatchObject({ puesto: 1 }); expect(r(5, true)).toMatchObject({ puesto: 6 });
  });
  test('rendimiento (ey): el vsMed se interpreta invertido (por encima de la mediana = más barato)', () => {
    const e = V.contraSector(SEC, KAEL, S.ey, hoy3), m = SEC.sectores.pagos.mult.ey.med;
    expect(e.vsMed).toBeCloseTo((S.ey.now / m - 1) * 100, 10);
    expect(e.barato).toBe(e.vsMed > 0);
    const alto = V.contraSector(SEC, KAEL, sk('ey', m * 1.2, { inv: true }), hoy3, m), bajo = V.contraSector(SEC, KAEL, sk('ey', m * 0.8, { inv: true }), hoy3, m);
    expect(alto.barato).toBe(true); expect(bajo.barato).toBe(false);
    expect(alto.puesto).toBeLessThan(bajo.puesto);
  });
  test('`now` de la empresa null con nowMotivo → todas las comparaciones null con ese motivo (no 0, no puesto)', () => {
    const r = V.contraSector(SEC, KAEL, sk('pe', null, { nowMotivo: 'n/s' }), hoy3, 25);
    expect(r).toMatchObject({ vsMed: null, vsMedMotivo: 'n/s', vsProm5: null, vsProm5Motivo: 'n/s', puesto: null, de: null, barato: null, now: null });
    expect(r.med).toBe(SEC.sectores.pagos.mult.pe.med);   // la referencia del sector igual se muestra
    expect(V.contraSector(SEC, KAEL, sk('pe', null), hoy3).vsMedMotivo).toBe('sin dato');
  });
  test('paridad con MQ secRender (1922): mismos números con los mismos datos (renombrados a inventados)', () => {
    // MQ: dS=(now/med−1)*100, dO=(now/own−1)*100, cheap = inv ? dS>0 : dS<0
    for (const [now, med, own, inv] of [[22.4, 19.1, 20.0, false], [14.2, 19.1, 18.5, false], [5.4, 4.6, 5.0, true], [3.1, 4.6, 3.5, true]]) {
      const sec = { sectores: { z: { nombre: 'Z', n: 9, mult: { pe: { med, p25: med * 0.8, p75: med * 1.2, min: med * 0.5, max: med * 2, n: 9, n_excluidos: 0 } }, miembros: {} } } };
      const r = V.contraSector(sec, { ticker: 'KAEL', sector: 'z' }, sk('pe', now, { inv }), hoy3, own);
      const dS = (now / med - 1) * 100, dO = (now / own - 1) * 100;
      expect(r.vsMed).toBeCloseTo(dS, 12); expect(r.vsProm5).toBeCloseTo(dO, 12); expect(r.barato).toBe(inv ? dS > 0 : dS < 0);
      expect(r.p25).toBeCloseTo(med * 0.8, 12); expect(r.p75).toBeCloseTo(med * 1.2, 12);
    }
  });
});

test.describe('contraRivales (§3.8)', () => {
  const KAEL = emp3('KAEL'), S = ser3('KAEL'), cod = (f, k = 't') => f.map(x => x[k]);
  test('KAEL vs sus rivales: la empresa más sus pares, más barato primero, puesto 1..n; yo = true en la propia fila', () => {
    const r = V.contraRivales(PARES, KAEL, S.pe);
    expect(cod(r)).toEqual(['AXPO', 'PYRA', 'KAEL', 'HALO']);
    expect(r.map(f => f.puesto)).toEqual([1, 2, 3, 4]);
    expect(r.filter(f => f.yo).map(f => f.t)).toEqual(['KAEL']);
    expect(r.find(f => f.yo).v).toBe(S.pe.now); expect(r.find(f => f.t === 'AXPO')).toMatchObject({ v: PARES.empresas.AXPO.pe_ttm.valor, nombre: 'Axpo Express' });
    expect(r.every((f, i) => i === 0 || f.v >= r[i - 1].v)).toBe(true);
  });
  test('cada múltiplo se mapea al campo del par (pe→pe_ttm, pef→pe_forward_ntm, ev→ev_ebitda, evs→ev_ventas, ps, pebit, pocf, peg)', () => {
    const campo = { pe: 'pe_ttm', pef: 'pe_forward_ntm', ev: 'ev_ebitda', evs: 'ev_ventas', ps: 'ps', pebit: 'pebit', pocf: 'pocf', peg: 'peg' };
    for (const [k, c] of Object.entries(campo)) {
      const r = V.contraRivales(PARES, KAEL, S[k]), a = r.find(f => f.t === 'AXPO');
      expect(a.v, k).toBe(PARES.empresas.AXPO[c].valor);
    }
  });
  test('rendimientos: ey = 100 ÷ P/E del par, orden invertido (el de mayor rendimiento primero = el más barato)', () => {
    const r = V.contraRivales(PARES, KAEL, S.ey);
    expect(cod(r)).toEqual(['AXPO', 'PYRA', 'KAEL', 'HALO']);   // mismos puestos que por P/E: más rendimiento = más barato
    expect(r[0].v).toBeCloseTo(100 / PARES.empresas.AXPO.pe_ttm.valor, 10);
    expect(r.every((f, i) => i === 0 || f.v <= r[i - 1].v)).toBe(true);
    // invertido de verdad: con una serie inv cuyo now es el MAYOR, la empresa va primera
    expect(V.contraRivales(PARES, KAEL, sk('ey', 99, { inv: true }))[0]).toMatchObject({ t: 'KAEL', puesto: 1 });
    expect(V.contraRivales(PARES, KAEL, sk('pe', 99))[3]).toMatchObject({ t: 'KAEL', puesto: 4 });
  });
  test('rival con pérdida (P/E n/s): va al final, v null, motivo «n/s», sin puesto, nunca 0', () => {
    const r = V.contraRivales(PARES, emp3('VTRA'), ser3('VTRA').pe), dasl = r[r.length - 1];
    expect(cod(r)).toEqual(['TRVO', 'VTRA', 'RIDA', 'DASL']);
    expect(dasl).toMatchObject({ t: 'DASL', v: null, motivo: 'n/s', puesto: null, yo: false });
    expect(r.slice(0, 3).map(f => f.puesto)).toEqual([1, 2, 3]);
    expect(r.some(f => f.v === 0)).toBe(false);
    expect(V.contraRivales(PARES, emp3('VTRA'), ser3('VTRA').ey)[3]).toMatchObject({ t: 'DASL', v: null, motivo: 'n/s' });   // ey = 100/pe: también n/s
  });
  test('par sin dato / sin el campo / ausente del archivo / banco → «sin dato» o «no aplica (banco)», sin puesto, al final en su orden', () => {
    const pares = JSON.parse(JSON.stringify(PARES));
    delete pares.empresas.AXPO.ps; delete pares.empresas.PYRA;
    pares.empresas.HALO.ps = { valor: null, fuente: 'yahoo', fecha: null, motivo: 'sin dato' };
    const r = V.contraRivales(pares, KAEL, S.ps);
    expect(cod(r)).toEqual(['KAEL', 'HALO', 'AXPO', 'PYRA']);   // KAEL con dato; los 3 sin dato al final, en el orden de la config (emp.pares = HALO, AXPO, PYRA)
    expect(r.slice(1).every(f => f.v === null && f.motivo === 'sin dato' && f.puesto === null)).toBe(true);
    expect(r[0]).toMatchObject({ yo: true, puesto: 1 });
  });
  test('banco: los múltiplos de EV de un banco son «no aplica (banco)»; el par ausente es «sin dato»; ninguno vale 0', () => {
    const ev = sk('ev', 20);
    const r = V.contraRivales(PARES, { ticker: 'KAEL', pares: ['BANQ', 'ITAX', 'ZZZZ', 'AXPO'] }, ev);
    expect(r.find(f => f.t === 'BANQ')).toMatchObject({ v: null, motivo: 'no aplica (banco)', puesto: null });
    expect(r.find(f => f.t === 'ZZZZ')).toMatchObject({ v: null, motivo: 'sin dato', nombre: 'ZZZZ', puesto: null });
    expect(cod(r)).toEqual(['AXPO', 'KAEL', 'BANQ', 'ITAX', 'ZZZZ']);
    expect(r.filter(f => f.v === 0).length).toBe(0);
    // P/E de un banco sí aplica
    expect(V.contraRivales(PARES, { ticker: 'SOLM', pares: ['BANQ', 'ITAX'] }, sk('pe', 20))[0].t).toBe('ITAX');
  });
  test('pf/fy: los pares no tienen caja libre comparable → «sin dato comparable» (no 0)', () => {
    const r = V.contraRivales(PARES, KAEL, sk('fy', 3.5, { inv: true }));
    expect(r.filter(f => !f.yo).every(f => f.v === null && f.motivo === 'sin dato comparable')).toBe(true);
    expect(r[0]).toMatchObject({ t: 'KAEL', puesto: 1 });
  });
  test('`now` de la empresa null (con nowMotivo / na): su fila queda sin dato con ese motivo; los pares siguen ordenados', () => {
    const r = V.contraRivales(PARES, KAEL, sk('pe', null, { nowMotivo: 'n/s' })), yo = r.find(f => f.yo);
    expect(yo).toMatchObject({ v: null, motivo: 'n/s', puesto: null }); expect(r[r.length - 1]).toBe(yo);
    expect(r.slice(0, 3).map(f => f.puesto)).toEqual([1, 2, 3]);
    expect(V.contraRivales(PARES, emp3('SOLM'), ser3('SOLM').ev).find(f => f.yo).motivo).toBe(ser3('SOLM').ev.na);
  });
  test('`propio` reemplaza al now de la empresa (para comparar el P/E adelantado con la misma fuente que los pares); empate: la empresa va antes', () => {
    const r = V.contraRivales(PARES, KAEL, S.pef, PARES.empresas.PYRA.pe_forward_ntm.valor);
    expect(cod(r)).toEqual(['AXPO', 'KAEL', 'PYRA', 'HALO']);
    expect(V.contraRivales(PARES, KAEL, S.pef, null).find(f => f.yo).v).toBeNull();
  });
  test('stale_since del par se conserva en la fila; sin pares en la config → solo la empresa', () => {
    const pares = JSON.parse(JSON.stringify(PARES)); pares.empresas.HALO.stale_since = '2026-12-01';
    expect(V.contraRivales(pares, KAEL, S.pe).find(f => f.t === 'HALO').stale_since).toBe('2026-12-01');
    expect(V.contraRivales(PARES, { ticker: 'KAEL' }, S.pe)).toHaveLength(1);
    expect(V.contraRivales(null, KAEL, S.pe).filter(f => !f.yo).every(f => f.v === null && f.motivo === 'sin dato')).toBe(true);
  });
  test('paridad con MQ rivRender (1934): mismo orden `sort((a,b)=>(a.v==null)-(b.v==null)||(inv?b.v-a.v:a.v-b.v))` con los mismos datos', () => {
    const mqOrden = (vals, inv) => vals.map((v, i) => ({ t: 'T' + i, v })).sort((a, b) => (a.v == null) - (b.v == null) || (inv ? b.v - a.v : a.v - b.v)).map(x => x.t);
    for (const inv of [false, true]) {
      const vals = [24.1, 18.9, null, 31.0, 27.5];   // valores mostrados del múltiplo (en rendimientos, el ey); la empresa = índice 0
      const pares = { empresas: {} }; vals.slice(1).forEach((v, i) => { pares.empresas['T' + (i + 1)] = { nombre: 'n' + i, pe_ttm: v == null ? { valor: null, motivo: 'n/s' } : { valor: inv ? 100 / v : v } }; });
      const r = V.contraRivales(pares, { ticker: 'T0', pares: ['T1', 'T2', 'T3', 'T4'] }, sk(inv ? 'ey' : 'pe', vals[0], { inv }));
      expect(r.map(f => f.t)).toEqual(mqOrden(vals, inv));
      r.filter(f => f.v != null).forEach(f => expect(f.v).toBeCloseTo(vals[Number(f.t.slice(1))], 10));
    }
  });
});

test.describe('rendimiento (§3.9)', () => {
  const KAEL = emp3('KAEL'), S = ser3('KAEL'), bono = TASA.cierres[TASA.cierres.length - 1];
  test('ey y fy contra el bono a 10 años: spread en puntos (rendimiento − bono), bono y fecha del último cierre', () => {
    const r = V.rendimiento({ ey: S.ey, fy: S.fy, tasa10a: TASA, emp: KAEL });
    expect(r.bono).toBe(bono[1]); expect(r.bonoFecha).toBe(bono[0]);
    expect(r.ey).toMatchObject({ v: S.ey.now }); expect(r.ey.spread).toBeCloseTo(S.ey.now - bono[1], 12); expect(r.ey.sobreBono).toBe(S.ey.now > bono[1]);
    expect(r.fy.spread).toBeCloseTo(S.fy.now - bono[1], 12); expect(r.fy.mayorQueEy).toBe(S.fy.now > S.ey.now);
  });
  test('paridad con MQ yldRender (1917): ey>bono → «+»; diferencia = |ey − bono| con 1 decimal; fy>ey → «más caja que ganancia»', () => {
    for (const [ey, fy, b] of [[5.1, 6.0, 4.2], [3.4, 2.9, 4.2], [4.2, 4.2, 4.2]]) {
      const r = V.rendimiento({ ey: sk('ey', ey, { inv: true }), fy: sk('fy', fy, { inv: true }), tasa10a: { cierres: [['2026-12-08', b]] }, emp: {} });
      expect(r.ey.spread).toBeCloseTo(ey - b, 12); expect(r.ey.sobreBono).toBe(ey > b); expect(Math.abs(r.ey.spread).toFixed(1)).toBe(Math.abs(ey - b).toFixed(1));
      expect(r.fy.mayorQueEy).toBe(fy > ey);
    }
  });
  test('banco: fy «no aplica» (v null, motivo de la serie, sin spread); ey sigue', () => {
    const sb = ser3('SOLM'), r = V.rendimiento({ ey: sb.ey, fy: sb.fy, tasa10a: TASA, emp: emp3('SOLM') });
    expect(r.fy).toMatchObject({ v: null, spread: null, motivo: sb.fy.na }); expect(r.fy).not.toHaveProperty('mayorQueEy');
    expect(r.ey.v).toBe(sb.ey.now); expect(r.ey.spread).not.toBeNull();
  });
  test('sin tasa (archivo ausente, vacío o sin números) → bono null y spreads null con motivo, nunca 0; los rendimientos igual se muestran', () => {
    for (const t of [null, undefined, {}, { cierres: [] }, { cierres: [['2026-12-08', null]] }]) {
      const r = V.rendimiento({ ey: S.ey, fy: S.fy, tasa10a: t, emp: KAEL });
      expect(r.bono).toBeNull(); expect(r.bonoFecha).toBeNull(); expect(r.bonoMotivo).toBe('sin tasa a 10 años');
      expect(r.ey).toMatchObject({ v: S.ey.now, spread: null, motivo: 'sin tasa a 10 años' }); expect(r.fy.spread).toBeNull();
    }
    expect(V.rendimiento({ ey: S.ey, fy: S.fy, tasa10a: { cierres: [['2026-12-01', 4], ['2026-12-02', null]] }, emp: KAEL }).bono).toBe(4);   // el último CON número
  });
  test('ey/fy con now null → v null con el nowMotivo; series ausentes → null con motivo', () => {
    const r = V.rendimiento({ ey: sk('ey', null, { nowMotivo: 'n/s', inv: true }), fy: undefined, tasa10a: TASA, emp: KAEL });
    expect(r.ey).toMatchObject({ v: null, spread: null, motivo: 'n/s' }); expect(r.fy).toMatchObject({ v: null, spread: null }); expect(r.fy.motivo).toBeTruthy();
    expect(V.rendimiento()).toMatchObject({ bono: null, regla40: { aplica: false } });
  });
  test('Regla del 40: solo con emp.regla40 (crecimiento + margen de caja libre); sin la bandera → aplica false, valor null, con motivo', () => {
    const num = { crec: 28.5, mfcf: 14.2, mn: 9 };
    const no = V.rendimiento({ ey: S.ey, fy: S.fy, tasa10a: TASA, emp: KAEL, numeros: num }).regla40;
    expect(no).toMatchObject({ aplica: false, valor: null, pasa: null, partes: null }); expect(no.motivo).toBeTruthy();
    const si = V.rendimiento({ ey: S.ey, fy: S.fy, tasa10a: TASA, emp: emp3('QUBE'), numeros: num }).regla40;
    expect(emp3('QUBE').regla40).toBe(true);
    expect(si).toMatchObject({ aplica: true, pasa: true, partes: { crecimiento: 28.5, margen: 14.2, margenDe: 'margen de caja libre' } });
    expect(si.valor).toBeCloseTo(42.7, 12);
    expect(V.rendimiento({ emp: { regla40: true }, numeros: { crec: 10, mfcf: 12 } }).regla40).toMatchObject({ valor: 22, pasa: false });
    expect(V.rendimiento({ emp: { regla40: true }, numeros: { crec: 20, mfcf: 20 } }).regla40).toMatchObject({ valor: 40, pasa: true });   // 40 pasa (MQ: r40>=40)
  });
  test('Regla del 40 en un banco usa el margen neto (MQ: e.fin ? mn_ : fcfm); faltan cifras → null con motivo, no 0', () => {
    const b = { financiera: true, regla40: true };
    const r = V.rendimiento({ emp: b, numeros: { crec: 30, mfcf: 99, mn: 12 } }).regla40;
    expect(r.valor).toBe(42); expect(r.partes).toMatchObject({ margen: 12, margenDe: 'margen neto' });
    for (const [emp, numeros, motivo] of [[{ regla40: true }, { mfcf: 10 }, 'sin crecimiento de ingresos'], [{ regla40: true }, { crec: 10 }, 'sin margen de caja libre'],
      [b, { crec: 10, mfcf: 5 }, 'sin margen neto'], [{ regla40: true }, undefined, 'sin crecimiento de ingresos'], [{ regla40: true }, { crec: NaN, mfcf: 4 }, 'sin crecimiento de ingresos']]) {
      const x = V.rendimiento({ emp, numeros }).regla40;
      expect(x).toMatchObject({ aplica: true, valor: null, pasa: null, motivo });
    }
    // un 0 real (crecimiento 0%) es un dato, no un faltante
    expect(V.rendimiento({ emp: { regla40: true }, numeros: { crec: 0, mfcf: 0 } }).regla40.valor).toBe(0);
  });
});

// Fix C3: una comparación nunca mezcla fuentes. El P/E adelantado y el PEG de la serie de la empresa salen de Stock Analysis; el sector y los rivales, de Yahoo.
test.describe('contraRivales y contraSector · pef/peg con la MISMA fuente (SA 19 ≠ Yahoo 27,1)', () => {
  const SA = JSON.parse(JSON.stringify(D.peSa())); SA.empresas.KAEL.actual = 19;
  const KAEL = emp3('KAEL'), serie = V.seriesMultiplos({ precio: D.precio('KAEL'), historia: D.historia('KAEL'), mercado: D.mercado('KAEL'), peSa: SA, emp: KAEL });
  const sinMerc = Object.assign({}, KAEL, { mercado: undefined });
  const YAHOO_PEF = D.mercado('KAEL').pe_forward_ntm.valor, YAHOO_PEG = YAHOO_PEF / (D.mercado('KAEL').eps_cagr_2a.valor * 100);
  test('sanidad: la serie trae el de Stock Analysis (19) y Yahoo trae 27,1', () => {
    expect(serie.pef.now).toBe(19); expect(YAHOO_PEF).toBe(27.1);
  });
  test('contraRivales pef: la empresa vale lo de Yahoo (27,1) → puesto 3 (con 19 sería 2); fuente indicada', () => {
    const r = V.contraRivales(PARES, KAEL, serie.pef), yo = r.find(f => f.yo);
    expect(yo.v).toBe(27.1); expect(yo.puesto).toBe(3); expect(yo.fuente).toBe('yahoo');
    expect(r.map(f => f.t)).toEqual(['AXPO', 'PYRA', 'KAEL', 'HALO']);
    expect(r.some(f => f.v === 19)).toBe(false);
  });
  test('contraRivales pef sin dato de Yahoo de la empresa: v null, motivo «sin dato de la misma fuente», NUNCA el de Stock Analysis', () => {
    for (const e of [sinMerc, Object.assign({}, KAEL, { mercado: { pe_forward_ntm: { valor: null, motivo: 'sin dato' } } })]) {
      const r = V.contraRivales(PARES, e, serie.pef), yo = r.find(f => f.yo);
      expect(yo).toMatchObject({ v: null, motivo: 'sin dato de la misma fuente', puesto: null }); expect(r[r.length - 1]).toBe(yo);
      expect(r.slice(0, 3).map(f => f.t)).toEqual(['AXPO', 'PYRA', 'HALO']);
    }
  });
  test('contraRivales pef: `propio` sigue siendo un override explícito', () => {
    expect(V.contraRivales(PARES, KAEL, serie.pef, 10).find(f => f.yo)).toMatchObject({ v: 10, puesto: 1, fuente: 'indicado' });
  });
  test('contraRivales peg: la empresa vale pe_forward_ntm ÷ (crecimiento 2a × 100) de Yahoo, no el PEG de la serie (SA)', () => {
    expect(serie.peg.now).toBeCloseTo(19 / 12.5, 10);
    const yo = V.contraRivales(PARES, KAEL, serie.peg).find(f => f.yo);
    expect(yo.v).toBeCloseTo(YAHOO_PEG, 10); expect(yo.fuente).toBe('yahoo');
    const malo = Object.assign({}, KAEL, { mercado: Object.assign({}, D.mercado('KAEL'), { eps_cagr_2a: { valor: -0.02 } }) });
    expect(V.contraRivales(PARES, malo, serie.peg).find(f => f.yo)).toMatchObject({ v: null, motivo: 'n/s', puesto: null });
  });
  test('los múltiplos que no son de Stock Analysis siguen usando el now de la serie diaria (sin mirar emp.mercado)', () => {
    const yo = V.contraRivales(PARES, sinMerc, serie.pe).find(f => f.yo);
    expect(yo.v).toBe(serie.pe.now); expect(yo.fuente).toBe('diaria');
  });
  test('contraSector pef: vsMed y puesto con Yahoo (27,1) contra la mediana de Yahoo; vsProm5 con SA (19) contra el promedio 5A de SA; fuente por comparación', () => {
    const m = SEC.sectores.pagos.mult.pef, p5 = V.stats(serie.pef, '5A', hoy3).mean, r = V.contraSector(SEC, KAEL, serie.pef, hoy3);
    expect(r.vsMed).toBeCloseTo((27.1 / m.med - 1) * 100, 10);
    expect(r.vsProm5).toBeCloseTo((19 / p5 - 1) * 100, 10); expect(r.prom5).toBeCloseTo(p5, 10);
    expect(r.now).toBe(27.1); expect(r.nowProm5).toBe(19);
    expect(r.puesto).toBe(1 + Object.keys(SEC.sectores.pagos.miembros).filter(t => t !== 'KAEL').filter(t => SEC.sectores.pagos.miembros[t].pef < 27.1).length);
    expect(r.fuente).toEqual({ vsMed: 'yahoo', puesto: 'yahoo', vsProm5: 'stock analysis' });
    const con19 = V.contraSector(SEC, KAEL, serie.pef, hoy3, 20);   // prom5 explícito: sigue contra el 19 de SA
    expect(con19.vsProm5).toBeCloseTo((19 / 20 - 1) * 100, 10);
  });
  test('contraSector pef sin Yahoo de la empresa: vsMed y puesto null con «sin dato de la misma fuente» (no usa 19); vsProm5 sigue con SA', () => {
    const r = V.contraSector(SEC, sinMerc, serie.pef, hoy3, 20);
    expect(r).toMatchObject({ vsMed: null, vsMedMotivo: 'sin dato de la misma fuente', puesto: null, de: null, barato: null, now: null });
    expect(r.vsProm5).toBeCloseTo((19 / 20 - 1) * 100, 10);
  });
  test('contraSector peg: vsMed/puesto con el PEG de Yahoo; sin historia → vsProm5 null con motivo', () => {
    const r = V.contraSector(SEC, KAEL, serie.peg, hoy3), m = SEC.sectores.pagos.mult.peg.med;
    expect(r.vsMed).toBeCloseTo((YAHOO_PEG / m - 1) * 100, 10); expect(r.vsProm5).toBeNull(); expect(r.fuente.vsMed).toBe('yahoo');
  });
  test('contraSector peg/pef con la serie apagada o pendiente (sin SA): igual compara con Yahoo; vsProm5 null con el motivo de la serie', () => {
    const sinSA = V.seriesMultiplos({ precio: D.precio('KAEL'), historia: D.historia('KAEL'), mercado: D.mercado('KAEL'), peSa: { empresas: {} }, emp: KAEL });
    expect(sinSA.peg.na).toBeTruthy(); expect(sinSA.pef.pend).toBeTruthy();
    const peg = V.contraSector(SEC, KAEL, sinSA.peg, hoy3), pef = V.contraSector(SEC, KAEL, sinSA.pef, hoy3);
    expect(peg.pendiente).toBeUndefined(); expect(peg.vsMed).toBeCloseTo((YAHOO_PEG / SEC.sectores.pagos.mult.peg.med - 1) * 100, 10);
    expect(peg).toMatchObject({ vsProm5: null, vsProm5Motivo: sinSA.peg.na });
    expect(pef.vsMed).toBeCloseTo((27.1 / SEC.sectores.pagos.mult.pef.med - 1) * 100, 10); expect(pef).toMatchObject({ vsProm5: null, vsProm5Motivo: sinSA.pef.pend });
  });
  test('contraSector de un múltiplo diario: fuente «cálculo diario» y emp.mercado no interviene', () => {
    const S0 = ser3('KAEL'), r = V.contraSector(SEC, sinMerc, S0.pe, hoy3);
    expect(r.fuente).toEqual({ vsMed: 'cálculo diario', puesto: 'cálculo diario', vsProm5: 'cálculo diario' }); expect(r.now).toBe(S0.pe.now);
  });
});

test.describe('C3 · la API de C1/C2 no cambió', () => {
  test('exporta lo de C1/C2 y lo nuevo', () => {
    for (const f of ['ttmVigente', 'seriesMultiplos', 'stats', 'zona', 'precioImplicito', 'valorJusto', 'contraSector', 'contraRivales', 'rendimiento']) expect(typeof V[f], f).toBe('function');
    expect(V.contraSector.length).toBe(5); expect(V.stats.length).toBe(3); expect(V.valorJusto.length).toBe(3);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// C6 · datosClave (§3.10): capitalización, 8 BPA contables + estimado, días a resultados
// ════════════════════════════════════════════════════════════════════════════
test.describe('C6 · datosClave', () => {
  const HOY = D.HOY;                                                 // 2026-12-08
  const copia = o => JSON.parse(JSON.stringify(o));
  const dk = (T, over = {}) => V.datosClave(Object.assign({ precio: D.precio(T), historia: D.historia(T), mercado: D.mercado(T), hoy: HOY }, over));
  const MS_DIA_ = 86400000;
  const todosFinitos = (x, ruta = '') => {
    if (typeof x === 'number') { expect(Number.isFinite(x), ruta).toBe(true); return; }
    if (Array.isArray(x)) x.forEach((y, i) => todosFinitos(y, ruta + '[' + i + ']'));
    else if (x && typeof x === 'object') for (const k of Object.keys(x)) todosFinitos(x[k], ruta + '.' + k);
  };

  test('exporta datosClave', () => { expect(typeof V.datosClave).toBe('function'); });

  test('capitalización de hoy = último cierre × acciones del último trimestre presentado; coincide con la capitalización de Yahoo del fixture', () => {
    const r = dk('KAEL'), m = D.mercado('KAEL'), h = D.historia('KAEL');
    const acc = h.trimestres[h.trimestres.length - 1].acciones_diluidas;
    expect(r.cap.fecha).toBe(HOY); expect(r.cap.atrasado).toBe(false);
    expect(r.cap.hoy).toBeCloseTo(312.4 * acc, 0);
    expect(Math.abs(r.cap.hoy / m.capitalizacion.valor - 1)).toBeLessThan(0.005);
    expect(r.cap.serie[r.cap.serie.length - 1]).toEqual([HOY, r.cap.hoy]);
  });

  test('serie de 1 año: arranca en la fecha de hace 365 días del último cierre, orden ascendente, sin huecos inventados; var1a = último ÷ primero − 1 (paridad con MQ capSerie)', () => {
    const r = dk('KAEL'), s = r.cap.serie;
    expect(s[0][0] >= '2025-12-08').toBe(true); expect(s[0][0] <= '2025-12-12').toBe(true);
    for (let i = 1; i < s.length; i++) expect(s[i][0] > s[i - 1][0]).toBe(true);
    expect(s.length).toBeGreaterThan(240); expect(s.length).toBeLessThan(262);
    // MQ datosV1: ch = (cs[n-1]/cs[0]-1)·100  (acá en razón)
    expect(r.cap.var1a).toBeCloseTo(s[s.length - 1][1] / s[0][1] - 1, 12);
    expect(r.cap.desde).toBe(s[0][0]);
  });

  test('cada día usa las acciones del último trimestre PRESENTADO ese día (sin mirar el futuro)', () => {
    const h = H([
      q('2024-09-30', '2024-11-05', { acciones_diluidas: 10 }), q('2024-12-31', '2025-02-05', { acciones_diluidas: 10 }),
      q('2025-03-31', '2025-05-10', { acciones_diluidas: 20 }),
    ]);
    const r = V.datosClave({ precio: precioDe(['2025-05-08', '2025-05-09', '2025-05-10', '2025-05-12'], 5), historia: h, hoy: '2025-05-12' });
    expect(r.cap.serie).toEqual([['2025-05-08', 50], ['2025-05-09', 50], ['2025-05-10', 100], ['2025-05-12', 100]]);
    expect(r.cap.hoy).toBe(100);
  });

  test('día sin trimestre presentado → no entra a la serie (nada se rellena); sin acciones en el último día → hoy null con motivo', () => {
    const h = H([q('2024-12-31', '2025-02-05', { acciones_diluidas: 10 })]);
    const r = V.datosClave({ precio: precioDe(['2025-02-04', '2025-02-05'], 5), historia: h, hoy: '2025-02-05' });
    expect(r.cap.serie).toEqual([['2025-02-05', 50]]);
    const h2 = H([q('2024-12-31', '2025-02-05', { acciones_diluidas: null })]);
    const r2 = V.datosClave({ precio: precioDe(['2025-02-05'], 5), historia: h2, hoy: '2025-02-05' });
    expect(r2.cap.hoy).toBeNull(); expect(r2.cap.serie).toEqual([]); expect(r2.cap.motivo).toBeTruthy();
  });

  test('split 4:1 (KAEL, 2022-06-06): precio y acciones en la misma base → la capitalización no salta en la ventana del split', () => {
    const p = D.precio('KAEL'); p.cierres = p.cierres.filter(c => c[0] <= '2022-09-30');
    const r = V.datosClave({ precio: p, historia: D.historia('KAEL'), hoy: '2022-09-30' });
    const s = r.cap.serie, i = s.findIndex(x => x[0] >= '2022-06-06');
    expect(s[0][0] <= '2021-10-02').toBe(true); expect(i).toBeGreaterThan(10);
    let maxSalto = 0; for (let k = 1; k < s.length; k++) maxSalto = Math.max(maxSalto, Math.abs(s[k][1] / s[k - 1][1] - 1));
    expect(maxSalto).toBeLessThan(0.12);                                     // un salto de 4x daría 300%
    expect(Math.abs(s[i][1] / s[i - 1][1] - 1)).toBeLessThan(0.12);
  });

  test('precio atrasado respecto de mercado.generado → atrasado:true con la fecha del último cierre (no se presenta como de hoy)', () => {
    const p = D.precio('KAEL'); p.cierres = p.cierres.filter(c => c[0] <= '2026-12-04');
    const r = dk('KAEL', { precio: p });
    expect(r.cap.atrasado).toBe(true); expect(r.cap.fecha).toBe('2026-12-04');
    const ult = p.cierres[p.cierres.length - 1][1], acc = D.historia('KAEL').trimestres.slice(-1)[0].acciones_diluidas; expect(r.cap.hoy).toBeCloseTo(ult * acc, 0);
    expect(r.cap.serie[r.cap.serie.length - 1][0]).toBe('2026-12-04');
    // sin mercado no hay con qué comparar: no se marca
    expect(dk('KAEL', { precio: p, mercado: null }).cap.atrasado).toBe(false);
  });

  test('sin precio → cap vacío con motivo, sin romper el resto', () => {
    const r = dk('KAEL', { precio: null });
    expect(r.cap).toMatchObject({ hoy: null, serie: [], var1a: null, motivo: 'sin precio' }); expect(r.bpa.hist.length).toBe(8);
  });

  test('BPA: 8 trimestres en orden, rotulado «contable», último = el último presentado', () => {
    const r = dk('KAEL'), h = D.historia('KAEL').trimestres.slice(-8);
    expect(r.bpa.rotulo).toBe('contable'); expect(r.bpa.hist.length).toBe(8); expect(r.bpa.completo).toBe(true);
    expect(r.bpa.hist.map(x => x.fin)).toEqual(h.map(x => x.fin)); expect(r.bpa.hist.map(x => x.v)).toEqual(h.map(x => x.eps_diluido));
    expect(r.bpa.hist.map(x => x.trimestre)).toEqual(['4T 24', '1T 25', '2T 25', '3T 25', '4T 25', '1T 26', '2T 26', '3T 26']);
    expect(r.bpa.ult).toEqual(r.bpa.hist[7]); expect(r.bpa.desde).toBe('4T 24');
    // MQ: 8 barras + el estimado como novena
    expect(r.bpa.hist.length + (r.bpaEst.v != null ? 1 : 0)).toBe(9);
  });

  test('sin mirar el futuro: a una fecha anterior a la presentación del último trimestre ese trimestre no está', () => {
    const r = dk('KAEL', { hoy: '2026-10-15' });                              // el 3T 26 se presenta entre el 2026-10-30 y el 2026-11-09
    expect(r.bpa.ult.trimestre).toBe('2T 26'); expect(r.bpa.hist.length).toBe(8); expect(r.bpa.hist[0].trimestre).toBe('3T 24');
  });

  test('empresa con menos de 8 trimestres (VTRA con 5): los que haya + «desde», sin relleno', () => {
    const r = dk('VTRA', { historia: D.historia('VTRA', { n: 5 }) });
    expect(r.bpa.hist.length).toBe(5); expect(r.bpa.completo).toBe(false);
    expect(r.bpa.desde).toBe(r.bpa.hist[0].trimestre); expect(r.bpa.desde).toBe('3T 25');
    expect(r.bpa.ult.trimestre).toBe('3T 26');
  });

  test('VTRA con sus 9 trimestres (4 de Yahoo sin `presentado`): 8 barras y todo finito', () => {
    const r = dk('VTRA'); expect(r.bpa.hist.length).toBe(8); expect(r.bpa.completo).toBe(true); todosFinitos(r);
    expect(r.cap.hoy).toBeCloseTo(86.4 * D.historia('VTRA').trimestres.slice(-1)[0].acciones_diluidas, 0);
  });

  test('BPA estimado: valor del consenso, trimestre en curso y % contra el mismo trimestre del año anterior', () => {
    const r = dk('KAEL'), m = D.mercado('KAEL'), h = D.historia('KAEL').trimestres;
    const prom = m.estimaciones.valor.trimestre_actual.eps.promedio, base = h.find(t => t.fin === '2025-12-31').eps_diluido;
    expect(r.bpaEst).toMatchObject({ v: prom, trimestre: '4T 26', fin: '2026-12-31', analistas: 18 });
    expect(r.bpaEst.base).toEqual({ trimestre: '4T 25', fin: '2025-12-31', v: base });
    expect(r.bpaEst.vsAnioAnterior).toBeCloseTo(prom / base - 1, 12); expect(r.bpaEst.vsMotivo).toBeUndefined();
  });

  test('base del año anterior ≤ 0 (pérdida o cero) o faltante → «sin dato comparable»: nunca NaN ni Infinity', () => {
    const neg = dk('KAEL', { historia: D.historia('KAEL', { epsNegativo: '2025-12-31' }) });
    expect(neg.bpaEst.base.v).toBeLessThan(0); expect(neg.bpaEst.vsAnioAnterior).toBeNull(); expect(neg.bpaEst.vsMotivo).toBe('sin dato comparable');
    const h0 = copia(D.historia('KAEL')); h0.trimestres.find(t => t.fin === '2025-12-31').eps_diluido = 0;
    const cero = dk('KAEL', { historia: h0 });
    expect(cero.bpaEst.vsAnioAnterior).toBeNull(); expect(cero.bpaEst.vsMotivo).toBe('sin dato comparable');
    const hn = copia(D.historia('KAEL')); hn.trimestres.find(t => t.fin === '2025-12-31').eps_diluido = null;
    expect(dk('KAEL', { historia: hn }).bpaEst.vsMotivo).toBe('sin dato comparable');
    const corta = dk('KAEL', { historia: D.historia('KAEL', { n: 3 }) });          // no existe el trimestre de hace 4
    expect(corta.bpaEst.vsAnioAnterior).toBeNull(); expect(corta.bpaEst.vsMotivo).toBe('sin dato comparable'); expect(corta.bpaEst.base).toBeNull();
    [neg, cero, corta].forEach(x => todosFinitos(x));
  });

  test('sin estimado (mercado sin estimaciones, promedio nulo o sin mercado) → pend', () => {
    const m1 = D.mercado('KAEL'); m1.estimaciones = { valor: null, fuente: 'yahoo', fecha: HOY, motivo: 'sin dato' };
    const m2 = D.mercado('KAEL'); m2.estimaciones.valor.trimestre_actual.eps.promedio = null;
    const m3 = D.mercado('KAEL'); delete m3.estimaciones;
    for (const m of [m1, m2, m3, null]) {
      const r = dk('KAEL', { mercado: m });
      expect(typeof r.bpaEst.pend).toBe('string'); expect(r.bpaEst.v).toBeUndefined();
    }
  });

  test('próximos resultados con fecha futura: días desde hoy (con fecha estimada según la fuente) y fecha confirmada', () => {
    const k = dk('KAEL'), qb = dk('QUBE');
    expect(k.resultados).toEqual({ fecha: '2027-01-27', estimada: true, dias: 50 });
    expect(qb.resultados).toEqual({ fecha: '2026-12-17', estimada: false, dias: 9 });
    // paridad con MQ `dias`: Math.round((d − HOY)/864e5)
    expect(k.resultados.dias).toBe(Math.round((Date.parse('2027-01-27T00:00:00Z') - Date.parse(HOY + 'T00:00:00Z')) / MS_DIA_));
    const m = D.mercado('KAEL'); delete m.proximos_resultados.valor.estimada;
    expect(dk('KAEL', { mercado: m }).resultados.estimada).toBe(true);        // sin dato de la fuente: se asume estimada
  });

  test('el día de los resultados cuenta (0 días); un día antes cuenta 1; hoy se toma del parámetro, no de UTC', () => {
    expect(dk('QUBE', { hoy: '2026-12-17' }).resultados.dias).toBe(0);
    expect(dk('QUBE', { hoy: '2026-12-16' }).resultados.dias).toBe(1);
    expect(dk('KAEL', { hoy: '2027-01-26' }).resultados.dias).toBe(1);
    const d = new Date(), loc = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    expect(V.datosClave({ precio: null, historia: null, mercado: null }).hoy).toBe(loc);   // sin `hoy`: fecha LOCAL
  });

  test('sin fecha futura → «sin fecha anunciada» (fecha pasada, ausente, nula o mal formada)', () => {
    const pas = D.mercado('KAEL'); pas.proximos_resultados.valor.fecha = '2026-12-07';
    const nul = D.mercado('KAEL'); nul.proximos_resultados = { valor: null, fuente: 'yahoo', fecha: HOY, motivo: 'sin dato' };
    const aus = D.mercado('KAEL'); delete aus.proximos_resultados;
    const mal = D.mercado('KAEL'); mal.proximos_resultados.valor.fecha = 'pronto';
    for (const m of [pas, nul, aus, mal, null]) expect(dk('KAEL', { mercado: m }).resultados).toEqual({ sinFecha: true, motivo: 'sin fecha anunciada' });
  });

  test('banco (SOLM) y todas las empresas del fixture: forma completa y ningún NaN/Infinity', () => {
    for (const T of D.TICKERS) {
      const r = dk(T); todosFinitos(r, T);
      expect(r.bpa.hist.length).toBeGreaterThan(0); expect(r.cap.hoy).toBeGreaterThan(0); expect(r.bpa.rotulo).toBe('contable');
      expect(r.resultados.fecha > HOY).toBe(true);
    }
  });

  test('no muta los archivos de entrada', () => {
    const a = { precio: D.precio('KAEL'), historia: D.historia('KAEL'), mercado: D.mercado('KAEL') }, b = copia(a);
    V.datosClave(Object.assign({}, a, { hoy: HOY })); expect(a).toEqual(b);
  });
});
