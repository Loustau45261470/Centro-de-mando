// Radar A v3 (ticket D4) — sector-mercado.json: tools/radar-job/sector.js (puro) + procesarSector de radar-datos.js (specs/radar-a-v3.md §1.4 y §1.5).
// Sin red ni navegador: Yahoo y disco falsos, tickers y cifras INVENTADOS. Ningún ticker real.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');
const Datos = require(path.join(__dirname, '..', 'tools', 'radar-job', 'radar-datos.js'));
const Sector = require(path.join(__dirname, '..', 'tools', 'radar-job', 'sector.js'));
const F = require('./fixtures/radar-a.js');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'cálculo puro / job con IO falsa: una sola vez'); });

const HOY = '2026-12-08';
const d = s => new Date(s + 'T00:00:00.000Z');

// Resumen INVENTADO de Yahoo: P/E = `pe` (EPS 1 → positivo; `eps` negativo → n/s). Trae freeCashflow a propósito: no debe usarse.
function resumen({ pe = 20, eps = 1, sinIngresos = false, sinTrend = false } = {}) {
  return {
    price: { regularMarketPrice: 100, regularMarketTime: d(HOY), currency: 'USD', longName: 'Inventada SA', marketCap: 20e9 },
    summaryDetail: { trailingPE: pe, priceToSalesTrailing12Months: 4 },
    defaultKeyStatistics: { trailingEps: eps, enterpriseValue: 22e9, enterpriseToEbitda: 15, enterpriseToRevenue: 4.4 },
    financialData: { totalRevenue: sinIngresos ? undefined : 5e9, operatingMargins: 0.25, grossMargins: 0.6, operatingCashflow: 1e9, revenueGrowth: 0.12, financialCurrency: 'USD', freeCashflow: 7e8 },
    earningsTrend: { trend: sinTrend ? [] : [
      { period: '0y', endDate: d('2026-12-31'), earningsEstimate: { avg: 5, yearAgoEps: 4 } },
      { period: '+1y', endDate: d('2027-12-31'), earningsEstimate: { avg: 6.25, yearAgoEps: 5 } },
    ] },
  };
}
// Map ticker → miembroDe(...) | null a partir de { T: opciones | null }
const datosDe = (o, fin = []) => new Map(Object.entries(o).map(([t, x]) => [t, x ? Sector.miembroDe(resumen(x), { hoy: HOY, financiera: fin.includes(t) }) : null]));
const manualDe = sectores => ({ v: 1, sectores });
const aprob = (nombre, miembros) => ({ nombre, miembros, aprobado: '2026-12-01' });
const sectorPuro = (tickers, datos, prev) => Sector.construirSectorMercado({ manual: manualDe({ alfa: aprob('Alfa', tickers) }), datos, prev, hoy: HOY }).nuevo.sectores.alfa;

// P/E por ticker de la lista inventada (7 miembros): ordenados 10, 12, 15, 20, 22, 30, 50
const PE = { ZAA: 50, ZAB: 10, ZAC: 30, ZAD: 15, ZAE: 22, ZAF: 12, ZAG: 20 };
const LISTA = Object.keys(PE);

test.describe('radar v3 (D4): estadística del sector (puro)', () => {
  test('n impar: mediana y cuartiles calculados a mano (interpolación lineal p = (n−1)·q)', () => {
    // ordenados [10,12,15,20,22,30,50]: n−1 = 6 → mediana idx 3 = 20 · p25 idx 1,5 = 12 + 0,5·(15−12) = 13,5 · p75 idx 4,5 = 22 + 0,5·(30−22) = 26
    const s = sectorPuro(LISTA, datosDe(Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }]))));
    expect(s.mult.pe).toEqual({ med: 20, p25: 13.5, p75: 26, min: 10, max: 50, n: 7, n_excluidos: 0 });
    expect(s).toMatchObject({ nombre: 'Alfa', n: 7 });
  });

  test('n par: mediana = promedio de los dos del medio; cuartiles interpolados', () => {
    // ordenados [10,12,15,20,22,30]: n−1 = 5 → mediana idx 2,5 = 15 + 0,5·5 = 17,5 · p25 idx 1,25 = 12 + 0,25·3 = 12,75 · p75 idx 3,75 = 20 + 0,75·2 = 21,5
    const t6 = LISTA.filter(t => t !== 'ZAA');
    const s = sectorPuro(t6, datosDe(Object.fromEntries(t6.map(t => [t, { pe: PE[t] }]))));
    expect(s.mult.pe).toEqual({ med: 17.5, p25: 12.75, p75: 21.5, min: 10, max: 30, n: 6, n_excluidos: 0 });
  });

  test('n/s (EPS ≤ 0) y miembros sin dato quedan afuera y se cuentan en n_excluidos; n del sector = tamaño de la lista', () => {
    const t8 = [...LISTA.filter(t => t !== 'ZAA'), 'ZAN', 'ZAX'];   // 6 válidos + ZAN (EPS negativo) + ZAX (sin respuesta y sin valor anterior)
    const datos = datosDe({ ...Object.fromEntries(t8.slice(0, 6).map(t => [t, { pe: PE[t] }])), ZAN: { pe: 40, eps: -2 }, ZAX: null });
    const s = sectorPuro(t8, datos);
    expect(s.n).toBe(8);
    expect(s.mult.pe).toMatchObject({ med: 17.5, n: 6, n_excluidos: 2 });
    expect(s.miembros.ZAN.pe).toBeNull(); expect(s.miembros.ZAN.ey).toBeNull();   // n/s: el rendimiento de las ganancias tampoco existe
    expect(s.miembros).not.toHaveProperty('ZAX');                                  // nunca existió: no se inventa
    expect(s.mult.ey.n_excluidos).toBe(2);
  });

  test('ey = 100 / P/E (en %)', () => {
    const s = sectorPuro(LISTA, datosDe(Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }]))));
    expect(s.miembros.ZAB.ey).toBe(10); expect(s.miembros.ZAA.ey).toBe(2); expect(s.miembros.ZAE.ey).toBe(4.55);
    expect(s.mult.ey).toMatchObject({ min: 2, max: 10, n: 7 });
  });

  test('menos de 5 empresas con dato: med/p25/p75 null con motivo, min/max sí', () => {
    const t4 = ['ZAB', 'ZAC', 'ZAD', 'ZAF'];
    const s = sectorPuro(t4, datosDe(Object.fromEntries(t4.map(t => [t, { pe: PE[t] }]))));
    expect(s.mult.pe).toEqual({ med: null, p25: null, p75: null, min: 10, max: 30, n: 4, n_excluidos: 0, motivo: 'menos de 5 empresas con dato' });
    const vacio = sectorPuro(t4, datosDe({ ZAB: null, ZAC: null, ZAD: null, ZAF: null }));
    expect(vacio.mult.pe).toMatchObject({ med: null, min: null, max: null, n: 0, n_excluidos: 4, motivo: 'menos de 5 empresas con dato' });
  });

  test('P/FCF y rendimiento de la caja libre del sector: null «sin dato comparable»; el freeCashflow de Yahoo no se usa', () => {
    const s = sectorPuro(LISTA, datosDe(Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }]))));
    for (const k of ['pf', 'fy']) expect(s.mult[k]).toEqual({ med: null, p25: null, p75: null, min: null, max: null, n: 0, n_excluidos: 7, motivo: 'sin dato comparable' });
    expect(JSON.stringify(s)).not.toMatch(/7e\+?0?8|700000000/);
    expect(Object.keys(s.miembros.ZAA)).not.toContain('pf');
  });

  test('P/EBIT sin ingresos en más de la mitad de la lista: el sector lo publica con motivo; el resto de los múltiplos no cambia', () => {
    const datos = datosDe({ ZAA: { pe: 50, sinIngresos: true }, ZAB: { pe: 10, sinIngresos: true }, ZAC: { pe: 30, sinIngresos: true }, ZAD: { pe: 15, sinIngresos: true }, ZAE: { pe: 22 }, ZAF: { pe: 12 }, ZAG: { pe: 20 } });
    const s = sectorPuro(LISTA, datos);
    expect(s.mult.pebit).toMatchObject({ med: null, p25: null, p75: null, n: 3, n_excluidos: 4 });
    expect(s.mult.pebit.motivo).toMatch(/más de la mitad/);
    expect(s.mult.pe.med).toBe(20);
    const justo = datosDe({ ZAA: { pe: 50, sinIngresos: true }, ZAB: { pe: 10, sinIngresos: true }, ZAC: { pe: 30 }, ZAD: { pe: 15 }, ZAE: { pe: 22 }, ZAF: { pe: 12 }, ZAG: { pe: 20 } });
    const pj = sectorPuro(LISTA, justo).mult.pebit;
    expect(pj).toMatchObject({ n: 5, n_excluidos: 2, med: 16 }); expect(pj).not.toHaveProperty('motivo');   // 2 de 7 faltan (no más de la mitad): sí se publica; los 5 valen 16 (20e9 / (0,25 × 5e9))
  });

  test('banco: EV/EBITDA, EV/ventas, P/OCF y P/EBIT quedan fuera (excluidos y contados); P/E, P/E adelantado y P/S sí cuentan', () => {
    const datos = datosDe(Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }])), ['ZAA']);
    const s = sectorPuro(LISTA, datos);
    expect(s.miembros.ZAA).toMatchObject({ pe: 50, ev: null, evs: null, pocf: null, pebit: null });
    expect(s.miembros.ZAA.ps).toBe(4); expect(s.miembros.ZAA.pef).toBeGreaterThan(0);
    for (const k of ['ev', 'evs', 'pocf', 'pebit']) expect(s.mult[k]).toMatchObject({ n: 6, n_excluidos: 1 });
    expect(s.mult.pe).toMatchObject({ n: 7, n_excluidos: 0 });
  });

  test('miembro caído con valor anterior: lo conserva con stale_since (la primera caída) y sigue contando; si se recupera, se limpia', () => {
    const datos1 = datosDe(Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }])));
    const prev = Sector.construirSectorMercado({ manual: manualDe({ alfa: aprob('Alfa', LISTA) }), datos: datos1, prev: null, hoy: '2026-12-07' }).nuevo;
    const caido = datosDe({ ...Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }])), ZAB: null });
    const r = Sector.construirSectorMercado({ manual: manualDe({ alfa: aprob('Alfa', LISTA) }), datos: caido, prev, hoy: HOY });
    expect(r.frescos).toBe(6);
    const s = r.nuevo.sectores.alfa;
    expect(s.miembros.ZAB).toMatchObject({ pe: 10, ps: 4, fecha: '2026-12-07', stale_since: HOY });
    expect(s.miembros.ZAA.stale_since).toBeUndefined(); expect(s.miembros.ZAA.fecha).toBe(HOY);
    expect(s.mult.pe).toMatchObject({ med: 20, min: 10, n: 7, n_excluidos: 0 });
    const otro = Sector.construirSectorMercado({ manual: manualDe({ alfa: aprob('Alfa', LISTA) }), datos: caido, prev: r.nuevo, hoy: '2026-12-09' }).nuevo.sectores.alfa;
    expect(otro.miembros.ZAB.stale_since).toBe(HOY);                                   // no se renueva: es la fecha de la primera caída
    const sano = Sector.construirSectorMercado({ manual: manualDe({ alfa: aprob('Alfa', LISTA) }), datos: datos1, prev: r.nuevo, hoy: '2026-12-10' }).nuevo.sectores.alfa;
    expect(sano.miembros.ZAB.stale_since).toBeUndefined(); expect(sano.miembros.ZAB.fecha).toBe('2026-12-10');
  });

  test('sin `sectores`, o con sectores sin aprobar: no hay nada que calcular (null)', () => {
    expect(Sector.construirSectorMercado({ manual: { v: 1, empresas: {} }, datos: new Map(), prev: null, hoy: HOY })).toBeNull();
    expect(Sector.construirSectorMercado({ manual: null, datos: new Map(), prev: null, hoy: HOY })).toBeNull();
    expect(Sector.construirSectorMercado({ manual: manualDe({ alfa: { nombre: 'Alfa', miembros: LISTA, aprobado: null } }), datos: new Map(), prev: null, hoy: HOY })).toBeNull();
    expect(Sector.sectoresAprobados({ sectores: { a: { miembros: ['zaa', 'ZAA', ' zab '], aprobado: '2026-12-01' } } })).toEqual([{ id: 'a', nombre: 'a', tickers: ['ZAA', 'ZAB'] }]);
  });

  test('la forma coincide con la del fixture sector-mercado.json (claves del sector, de mult y de cada miembro)', () => {
    const fix = F.sectorMercado().sectores.pagos;
    const s = sectorPuro(LISTA, datosDe(Object.fromEntries(LISTA.map(t => [t, { pe: PE[t] }]))));
    expect(Object.keys(s).sort()).toEqual(Object.keys(fix).sort());
    expect(Object.keys(s.mult).sort()).toEqual(Object.keys(fix.mult).sort());
    for (const k of Object.keys(fix.mult)) expect(Object.keys(s.mult[k]).filter(x => x !== 'motivo').sort()).toEqual(Object.keys(fix.mult[k]).filter(x => x !== 'motivo').sort());
    const modelo = Object.values(fix.miembros).find(m => !m.stale_since);
    expect(Object.keys(s.miembros.ZAA).sort()).toEqual(Object.keys(modelo).sort());
  });
});

// ── el job (procesar / procesarSector) con IO falsa ──
function entorno({ manual, hoy = HOY, config, resumenPor = {}, caidos = [] } = {}) {
  const fs = new Map(manual ? [['radar-manual.json', JSON.stringify(manual)]] : []);
  const pedidos = [];
  const state = { caidos: new Set(caidos) };
  const yahoo = {
    resumen: async t => { pedidos.push(t); if (state.caidos.has(t) || state.caidos.has('*')) throw new Error('Yahoo 429'); return resumen(resumenPor[t] || { pe: PE[t] || 25 }); },
    precios: async () => ({ precios: [], splits: [] }),
    trimestralesYahoo: async () => [],
  };
  const args = { config: config || { v: 1, empresas: [{ ticker: 'ZAA', nombre: 'Zaa', financiera: false }] }, yahoo, fetchJson: async () => ({ status: 404, json: null }),
    leer: n => (fs.has(n) ? fs.get(n) : null), escribir: (n, t) => fs.set(n, t), hoy, pausaYahooMs: 0, pausaSecMs: 0, log: () => {}, solo: 'mercado' };
  return { fs, pedidos, state, args, correr: (extra = {}) => Datos.procesar({ ...args, ...extra }) };
}
const MANUAL = () => ({ v: 1, sectores: { alfa: aprob('Alfa', LISTA) }, empresas: { ZAA: { pares: ['ZAB', 'ZPX'] } } });

test.describe('radar v3 (D4): el job escribe sector-mercado.json', () => {
  test('corrida completa: escribe el archivo con la estadística; un ticker que es empresa, par y miembro se pide UNA sola vez', async () => {
    const e = entorno({ manual: MANUAL() });
    const r = await e.correr();
    expect(r.sector).toBe('ok');
    const s = JSON.parse(e.fs.get('sector-mercado.json'));
    expect(s).toMatchObject({ v: 1, generado: HOY });
    expect(s.sectores.alfa.mult.pe).toEqual({ med: 20, p25: 13.5, p75: 26, min: 10, max: 50, n: 7, n_excluidos: 0 });
    expect(Object.keys(s.sectores.alfa.miembros).sort()).toEqual([...LISTA].sort());
    for (const t of [...LISTA, 'ZPX']) expect(e.pedidos.filter(x => x === t), t).toHaveLength(1);   // ZAA = empresa+miembro, ZAB = par+miembro, ZPX = solo par
    expect(e.pedidos).toHaveLength(8);
  });

  test('sin `sectores` en radar-manual.json (o sin radar-manual.json): no escribe nada y no rompe la corrida', async () => {
    const sin = entorno({ manual: { v: 1, empresas: { ZAA: { pares: ['ZAB'] } } } });
    const r = await sin.correr();
    expect(r.sector).toBeUndefined(); expect(sin.fs.has('sector-mercado.json')).toBe(false); expect(r.pares).toBe('ok');
    const nada = entorno();
    const r2 = await nada.correr();
    expect(r2.sector).toBeUndefined(); expect(nada.fs.has('sector-mercado.json')).toBe(false);
  });

  test('sector sin aprobar: no se calcula ni se piden sus miembros; con --tickers o --solo historia tampoco corre', async () => {
    const m = MANUAL(); m.sectores.alfa.aprobado = null;
    const e = entorno({ manual: m });
    const r = await e.correr();
    expect(r.sector).toBeUndefined(); expect(e.fs.has('sector-mercado.json')).toBe(false);
    expect(e.pedidos.sort()).toEqual(['ZAA', 'ZAB', 'ZPX']);                           // empresa + pares, nada de los otros miembros
    const e2 = entorno({ manual: MANUAL() });
    expect((await e2.correr({ tickers: ['ZAA'] })).sector).toBeUndefined(); expect(e2.fs.has('sector-mercado.json')).toBe(false);
  });

  test('banco: financieras_pares apaga los múltiplos de EV en el sector y en pares-mercado.json; sin la clave, lista vacía', async () => {
    const m = MANUAL(); m.financieras_pares = ['zab'];
    const e = entorno({ manual: m });
    await e.correr();
    const s = JSON.parse(e.fs.get('sector-mercado.json')).sectores.alfa;
    expect(s.miembros.ZAB).toMatchObject({ pe: 10, ev: null, evs: null, pocf: null, pebit: null });
    expect(s.mult.ev).toMatchObject({ n: 6, n_excluidos: 1 });
    const p = JSON.parse(e.fs.get('pares-mercado.json')).empresas;
    expect(p.ZAB.financiera).toBe(true); expect(p.ZAB.ev_ebitda).toMatchObject({ valor: null, motivo: 'no aplica (banco)' });
    expect(p.ZPX.financiera).toBe(false); expect(p.ZPX.ev_ebitda.valor).toBe(15);
    expect(Datos.financierasDe({ empresas: [{ ticker: 'zaa', financiera: true }] }, null)).toEqual(new Set(['ZAA']));
    expect(Datos.financierasDe(null, { v: 1 })).toEqual(new Set());
    const sinClave = entorno({ manual: MANUAL() });
    await sinClave.correr();
    expect(JSON.parse(sinClave.fs.get('pares-mercado.json')).empresas.ZAB.financiera).toBe(false);
  });

  test('miembro caído: conserva su valor anterior con stale_since de la primera caída; recuperado, se limpia; sin cambios el archivo no se reescribe', async () => {
    // sin estimaciones: el P/E adelantado depende de la fecha de hoy (días al cierre del año fiscal) y cambia solo con el calendario
    const e = entorno({ manual: MANUAL(), hoy: '2026-12-07', resumenPor: Object.fromEntries([...LISTA, 'ZPX'].map(t => [t, { pe: PE[t] || 25, sinTrend: true }])) });
    await e.correr();
    const base = e.fs.get('sector-mercado.json');
    const igual = await e.correr({ hoy: '2026-12-08' });                               // otro día, mismos datos: no se reescribe
    expect(igual.sector).toBe('sin_cambios'); expect(e.fs.get('sector-mercado.json')).toBe(base);
    e.state.caidos.add('ZAG');
    const r = await e.correr({ hoy: '2026-12-09' });
    expect(r.sector).toBe('ok');
    let s = JSON.parse(e.fs.get('sector-mercado.json')).sectores.alfa;
    expect(s.miembros.ZAG).toMatchObject({ pe: 20, fecha: '2026-12-07', stale_since: '2026-12-09' });
    expect(s.mult.pe.n).toBe(7);
    await e.correr({ hoy: '2026-12-10' });
    s = JSON.parse(e.fs.get('sector-mercado.json')).sectores.alfa;
    expect(s.miembros.ZAG.stale_since).toBe('2026-12-09');
    e.state.caidos.clear();
    await e.correr({ hoy: '2026-12-11' });
    s = JSON.parse(e.fs.get('sector-mercado.json')).sectores.alfa;
    expect(s.miembros.ZAG.stale_since).toBeUndefined(); expect(s.miembros.ZAG.fecha).toBe('2026-12-11');
  });

  test('Yahoo caído para todos: se conserva el archivo anterior marcado stale_since + ultimo_error (nunca se pisa con uno vacío); sin archivo previo → vacío', async () => {
    const e = entorno({ manual: MANUAL() });
    await e.correr();
    const antes = JSON.parse(e.fs.get('sector-mercado.json'));
    e.state.caidos.add('*');
    const r = await e.correr({ hoy: '2026-12-09' });
    expect(r.sector).toBe('stale');
    const s = JSON.parse(e.fs.get('sector-mercado.json'));
    expect(s.stale_since).toBe('2026-12-09'); expect(s.ultimo_error).toMatch(/ningún miembro/);
    expect(s.sectores).toEqual(antes.sectores);
    const nuevo = entorno({ manual: MANUAL(), caidos: ['*'] });
    expect((await nuevo.correr()).sector).toBe('vacio'); expect(nuevo.fs.has('sector-mercado.json')).toBe(false);
  });

  test('pausa entre pedidos = pausaYahooMs: solo se espera por los miembros que de verdad se piden', async () => {
    const e = entorno({ manual: manualDe({ alfa: aprob('Alfa', ['ZAA', 'ZAB', 'ZAC']) }) });
    const base = { config: e.args.config, yahoo: e.args.yahoo, leer: e.args.leer, escribir: e.args.escribir, hoy: HOY, log: () => {}, pausaYahooMs: 70 };
    const t0 = Date.now();
    await Datos.procesarSector({ ...base, resumenes: new Map() });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(190);                               // 3 pedidos × 70 ms (con holgura de timer)
    expect(e.pedidos).toHaveLength(3);
    const ya = new Map(['ZAA', 'ZAB', 'ZAC'].map(t => [t, resumen({ pe: PE[t] })]));
    const t1 = Date.now();
    await Datos.procesarSector({ ...base, resumenes: ya });
    expect(Date.now() - t1).toBeLessThan(70); expect(e.pedidos).toHaveLength(3);       // todo reutilizado: ni pedidos ni pausas
  });

  test('conteo de resultados de main(): precio, tasa y sector malos suman SOLO al aviso; el error «Ninguna fuente respondió» lo deciden mercado/historia como antes', () => {
    const ok = { mercado: { A: 'ok' }, historia: { A: 'ok' }, precio: { A: 'ok' }, tasa: 'ok', sector: 'ok', pares: 'stale' };
    expect(Datos.contarResultados(ok)).toMatchObject({ malos: 0, todosMalos: false });
    expect(Datos.contarResultados({ ...ok, sector: 'stale' }).malos).toBe(1);
    expect(Datos.contarResultados({ ...ok, tasa: 'vacio', precio: { A: 'stale' } }).malos).toBe(2);
    expect(Datos.contarResultados({ mercado: { A: 'sin_cambios' }, historia: {} }).malos).toBe(0);
    expect(Datos.contarResultados({ mercado: { A: 'stale' }, historia: { A: 'vacio' }, precio: { A: 'stale' }, tasa: 'vacio', sector: 'stale' })).toMatchObject({ malos: 5, todosMalos: true });
    expect(Datos.contarResultados({ mercado: { A: 'stale' }, historia: { A: 'stale' }, pares: 'ok' }).todosMalos).toBe(true);
    expect(Datos.contarResultados({ mercado: {}, historia: {} }).todosMalos).toBe(false);
    // todos los mercado/historia fallan y precio/tasa/sector salen bien → sigue el error (el código de salida no se relaja)
    const caidos = Datos.contarResultados({ mercado: { A: 'stale', B: 'vacio' }, historia: { A: 'stale', B: 'stale' }, precio: { A: 'ok' }, tasa: 'ok', sector: 'ok' });
    expect(caidos).toMatchObject({ malos: 4, todosMalos: true });
    expect(Datos.contarResultados({ mercado: { A: 'stale' }, historia: { A: 'stale' }, tasa: 'ok' }).todosMalos).toBe(true);
    // un mercado/historia sano evita el error aunque precio, tasa y sector estén caídos (tampoco falla en más casos que antes), pero el aviso los cuenta
    expect(Datos.contarResultados({ mercado: { A: 'ok' }, historia: { A: 'stale' }, precio: { A: 'stale' }, tasa: 'vacio', sector: 'stale' })).toMatchObject({ malos: 4, todosMalos: false });
  });
});
