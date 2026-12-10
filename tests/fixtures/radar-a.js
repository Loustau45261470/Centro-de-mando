'use strict';
// Datos INVENTADOS de la ficha Radar A v3 (specs/radar-a-v3.md §1 y §6). Empresas, tickers y cifras ficticios: ninguno existe ni es de la cartera real.
// Misma forma que los archivos del repo privado de datos: precio-<T>.json, historia-<T>.json, mercado-<T>.json, kpis-<T>.json, pares-mercado.json,
// sector-mercado.json, pe-forward-sa.json, radar-manual.json, radar-config.json y tasa-10a.json.
// Todo es determinista: un PRNG con semilla fija (mulberry32) por ticker; nada de Math.random. Cada función devuelve una copia nueva (se puede mutar).
// «Hoy» de los datos = 2026-12-08; último trimestre informado = 2026-09-30.

const GENERALES = require('./radar-v2.js').GENERALES;

const HOY = '2026-12-08';
const ULT_FIN = '2026-09-30';
const DESDE_PRECIO = '2014-12-08';   // 12 años de cierres
const DESDE_TASA = '2016-12-08';     // 10 años

// ── utilidades ───────────────────────────────────────────────────────────────
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = seed => mulberry32(seed);
function gauss(r) { let u = 0; while (!u) u = r(); const v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const hash = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const redond = (x, d = 2) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const clon = o => JSON.parse(JSON.stringify(o));
const ms = f => Date.parse(f + 'T00:00:00Z');
const iso = t => new Date(t).toISOString().slice(0, 10);
const sumarDias = (f, n) => iso(ms(f) + n * 864e5);
const diasEntre = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
const suma = a => a.reduce((x, y) => x + y, 0);

// Feriados de la bolsa de EE.UU. (sin Viernes Santo): quedan como huecos entre los días hábiles.
function nEsimo(y, mes0, dsem, n) { let d = new Date(Date.UTC(y, mes0, 1)); let k = 0; while (true) { if (d.getUTCDay() === dsem && ++k === n) return iso(d); d = new Date(d.getTime() + 864e5); } }
function ultimoLunesMayo(y) { let d = new Date(Date.UTC(y, 4, 31)); while (d.getUTCDay() !== 1) d = new Date(d.getTime() - 864e5); return iso(d); }
const FERIADOS = new Set();
for (let y = 2014; y <= 2027; y++) {
  [`${y}-01-01`, nEsimo(y, 0, 1, 3), nEsimo(y, 1, 1, 3), ultimoLunesMayo(y), `${y}-07-04`, nEsimo(y, 8, 1, 1), nEsimo(y, 10, 4, 4), `${y}-12-25`].forEach(f => FERIADOS.add(f));
}
function diasHabiles(desde, hasta) {
  const out = [];
  for (let t = ms(desde); t <= ms(hasta); t += 864e5) { const d = new Date(t); const w = d.getUTCDay(); if (w === 0 || w === 6) continue; const f = iso(t); if (!FERIADOS.has(f)) out.push(f); }
  return out;
}

// ── empresas inventadas ──────────────────────────────────────────────────────
// precio hoy, P/E adelantado (pef), CAGR de EPS esperado a 2 años (cagr), acciones diluidas hoy (acc), margen bruto (mb) y operativo (mo) de hoy, crecimiento anual de ingresos
// en la historia (gH), variación anual de acciones (dil), % de la utilidad que paga en dividendos (pay), capex/sbc/da como % de ingresos, intereses como % de ingresos (int),
// deuda y caja y activos como múltiplos de los ingresos anualizados (deu, cj, act), P/E medio ÷ P/E de hoy (pm), volatilidad diaria del múltiplo (vol), próximo resultado [mes0, día].
const EMP = {
  KAEL: { nombre: 'Kael Pagos', precio: 312.40, pef: 27.1, cagr: 0.125, acc: 2.0e9, mb: 0.78, mo: 0.58, gH: 0.10, dil: -0.012, pay: 0.18, capex: 0.03, sbc: 0.03, da: 0.04, deu: 0.35, cj: 0.25, act: 2.4, pm: 1.125, vol: 0.012, seed: 11, prox: [0, 27], sector: 'pagos', riv: ['HALO', 'AXPO', 'PYRA'], split: { fecha: '2022-06-06', factor: 4 } },
  HALO: { nombre: 'Halo Card', precio: 528.60, pef: 32.4, cagr: 0.13, acc: 0.94e9, mb: 0.80, mo: 0.56, gH: 0.10, dil: -0.015, pay: 0.20, capex: 0.03, sbc: 0.02, da: 0.03, deu: 0.30, cj: 0.22, act: 2.2, pm: 0.957, vol: 0.012, seed: 101, prox: [0, 22], sector: 'pagos', riv: ['KAEL', 'AXPO', 'PYRA'] },
  NOVA: { nombre: 'Nova Cloud', precio: 184.20, pef: 21.4, cagr: 0.168, acc: 12.3e9, mb: 0.57, mo: 0.32, gH: 0.14, dil: -0.02, pay: 0.05, capex: 0.14, sbc: 0.09, da: 0.08, deu: 0.12, cj: 0.45, act: 1.5, pm: 1.047, vol: 0.013, seed: 23, prox: [1, 3], riv: ['ZENT', 'TESR', 'ORBX'] },
  ORBX: { nombre: 'Orbex', precio: 221.70, pef: 33.8, cagr: 0.224, acc: 10.6e9, mb: 0.48, mo: 0.11, gH: 0.16, dil: 0.005, pay: 0, capex: 0.12, sbc: 0.05, da: 0.10, deu: 0.22, cj: 0.20, act: 1.1, pm: 1.243, vol: 0.014, seed: 37, prox: [0, 29], sector: 'mkt', riv: ['TRYX', 'CARV', 'NOVA'], inv: 35 },
  QUBE: { nombre: 'Qube Semis', precio: 148.90, pef: 29.5, cagr: 0.31, acc: 24.4e9, mb: 0.72, mo: 0.55, gH: 0.28, dil: -0.002, pay: 0.01, capex: 0.03, sbc: 0.06, da: 0.03, deu: 0.08, cj: 0.20, act: 1.3, pm: 1.186, vol: 0.016, seed: 41, prox: [11, 17], riv: ['ARKN', 'SILX', 'VOLT'], inv: 130 },
  ZENT: { nombre: 'Zenta', precio: 602.30, pef: 23.9, cagr: 0.142, acc: 2.5e9, mb: 0.81, mo: 0.40, gH: 0.17, dil: -0.01, pay: 0, capex: 0.22, sbc: 0.10, da: 0.07, deu: 0.20, cj: 0.30, act: 1.8, pm: 0.858, vol: 0.013, seed: 53, prox: [0, 28], riv: ['NOVA', 'PIXL', 'CHRP'] },
  SOLM: { nombre: 'Solmar', precio: 13.80, pef: 18.2, cagr: 0.285, acc: 4.8e9, mb: null, mo: 0.46, int: 0.22, gH: 0.35, dil: 0.01, pay: 0, capex: 0.01, sbc: 0.02, da: 0.01, deu: 3.0, cj: 3.2, act: 15, pm: 1.43, vol: 0.015, seed: 67, prox: [1, 24], sector: 'banco', fin: true, riv: ['BANQ', 'ITAX', 'TRYX'] },
  VTRA: { nombre: 'Vetra', precio: 86.40, pef: 25.6, cagr: 0.26, acc: 2.1e9, mb: 0.40, mo: 0.10, gH: 0.22, dil: 0.015, pay: 0, capex: 0.02, sbc: 0.08, da: 0.03, deu: 0.35, cj: 0.30, act: 1.2, pm: 1.406, vol: 0.016, seed: 71, prox: [1, 4], riv: ['RIDA', 'DASL', 'TRVO'], n: 9, cotiza: '2024-09-12', yahoo: 4 },
  LUMA: { nombre: 'Lumen Índices', precio: 498.10, pef: 31.2, cagr: 0.11, acc: 0.31e9, mb: 0.73, mo: 0.43, gH: 0.09, dil: -0.01, pay: 0.22, capex: 0.03, sbc: 0.03, da: 0.05, deu: 0.55, cj: 0.12, act: 1.9, pm: 0.897, vol: 0.011, seed: 83, prox: [1, 10], riv: ['MOVA', 'INDX', 'FACT'] },
  TRYX: { nombre: 'Tryx', precio: 1940.00, pef: 38.5, cagr: 0.29, acc: 0.05e9, mb: 0.50, mo: 0.13, gH: 0.30, dil: 0.004, pay: 0, capex: 0.06, sbc: 0.04, da: 0.04, deu: 0.20, cj: 0.25, act: 1.6, pm: 1.35, vol: 0.016, seed: 97, prox: [1, 19], sector: 'mkt', riv: ['SHPX', 'SOLM', 'ORBX'] },
};
const TICKERS = Object.keys(EMP);
const SPLITS = { KAEL: EMP.KAEL.split };
const COTIZA_DESDE = { VTRA: EMP.VTRA.cotiza };
const RIVALES = Object.fromEntries(TICKERS.map(t => [t, EMP[t].riv.slice()]));
const PAGOS_RIV = ['AXPO', 'PYRA'];
const ESPECIFICOS = {   // 2 indicadores propios por empresa: [id, nombre, unidad, últimos 5 trimestres 2025-Q3 … 2026-Q3]
  KAEL: [['volumen_de_pagos_a_a', 'Volumen de pagos a/a', '%', [11, 13, 9, 10, 9.4]], ['pagos_internacionales_a_a', 'Pagos internacionales a/a', '%', [16, 24, 15, 13, 12.1]]],
  NOVA: [['ingresos_de_la_nube_a_a', 'Ingresos de la nube a/a', '%', [37, 26, 28, 31, 33.5]], ['margen_operativo_de_la_nube', 'Margen operativo de la nube', '%', [-3, 5, 17, 22, 24.1]]],
  ORBX: [['ingresos_de_la_nube_a_a', 'Ingresos de la nube a/a', '%', [37, 29, 13, 19, 19.6]], ['publicidad_a_a', 'Publicidad a/a', '%', [32, 21, 24, 19, 22.0]]],
  QUBE: [['centros_de_datos_a_a', 'Centros de datos a/a', '%', [58, 41, 217, 142, 61.0]], ['dias_de_inventario', 'Días de inventario', 'd', [94, 148, 116, 121, 132]]],
  ZENT: [['usuarios_diarios_a_a', 'Usuarios diarios a/a', '%', [8, 4, 6, 5, 6.2]], ['ingreso_por_usuario_a_a', 'Ingreso por usuario a/a', '%', [23, -4, 14, 15, 11.8]]],
  SOLM: [['clientes_a_a', 'Clientes a/a', '%', [52, 41, 26, 23, 21.0]], ['mora_mas_de_90_dias', 'Mora de más de 90 días', '%', [3.8, 4.6, 4.4, 4.2, 4.6]]],
  VTRA: [['reservas_brutas_a_a', 'Reservas brutas a/a', '%', [56, 19, 21, 18, 19.4]], ['socios_del_plan_mensual_a_a', 'Socios del plan mensual a/a', '%', [0, 46, 60, 58, 55.0]]],
  LUMA: [['emisiones_calificadas_a_a', 'Emisiones calificadas a/a', '%', [18, -37, 13, 33, 12.0]], ['ingresos_recurrentes', 'Ingresos recurrentes', '%', [68, 72, 74, 73, 74.5]]],
  TRYX: [['volumen_vendido_a_a', 'Volumen vendido a/a', '%', [38, 19, 22, 20, 26.0]], ['cartera_de_creditos_a_a', 'Cartera de créditos a/a', '%', [92, 71, 46, 77, 82.0]]],
  HALO: [['volumen_de_pagos_a_a', 'Volumen de pagos a/a', '%', [17, 14, 12, 11, 11.6]], ['pagos_internacionales_a_a', 'Pagos internacionales a/a', '%', [23, 48, 21, 18, 16.0]]],
};

// Rivales y miembros de sector (sin serie propia): [nombre, P/E adelantado, crecimiento de EPS esperado en %, margen operativo %, margen bruto %, crecimiento de ingresos %, banco 0|1, override]
const OTROS = {
  AXPO: ['Axpo Express', 17.5, 9, 21, 62, 8, 0], PYRA: ['Pyra Pay', 22.4, 14, 17, 48, 13, 0], TESR: ['Tessera Soft', 29.8, 13, 44, 69, 14, 0], CARV: ['Carvo Retail', 24.1, 9, 5, 26, 5, 0],
  ARKN: ['Arkan Micro', 27.2, 24, 11, 51, 18, 0], SILX: ['Silex Chips', 19.8, 16, 29, 58, 11, 0], VOLT: ['Voltec', 33.5, 28, 22, 63, 27, 0], PIXL: ['Pixla', 21.6, 17, 14, 81, 15, 0],
  CHRP: ['Chirpa', 41.0, 31, 6, 74, 22, 0], BANQ: ['Banquo Digital', 9.8, 14, 31, 0, 16, 1], ITAX: ['Itaxa Banco', 7.6, 8, 28, 0, 7, 1], RIDA: ['Rida', 35.0, 34, 3, 41, 24, 0],
  DASL: ['Dashly', 48.5, 38, 4, 46, 21, 0, { pe: null }],   // pérdida en los últimos 12 meses: P/E n/s
  TRVO: ['Travo', 19.4, 12, 28, 82, 9, 0], MOVA: ['Movara Ratings', 27.0, 11, 45, 73, 8, 0], INDX: ['Indexa', 28.6, 12, 52, 76, 9, 0], FACT: ['Factum Data', 24.9, 10, 24, 62, 6, 0], SHPX: ['Shopix', 44.0, 29, 8, 44, 26, 0],
  // miembros del sector «pagos» (sin P/EBIT: Yahoo no trae el margen operativo → quedan menos de 5 con dato)
  QZPA: ['Qizpa Pay', 24.0, 15, 26, 64, 12, 0, { pebit: null }], VXLN: ['Vexlan', 30.2, 18, 35, 71, 16, 0, { pebit: null }], ZRMO: ['Zermo Wallet', 36.5, 26, 9, 55, 24, 0, { pebit: null }],
  BLQX: ['Blaquex', 19.1, 10, 18, 49, 7, 0, { pebit: null }], TWYQ: ['Twyq Cobros', 28.4, 17, 23, 60, 14, 0, { pebit: null }], HNZR: ['Henzar', 21.7, 12, 20, 52, 9, 0, { pebit: null }],
  CXDV: ['Cxdev', 26.3, 19, 15, 45, 17, 0, { pebit: null }],
  YLPQ: ['Yelpaq', 41.0, 35, -3, 38, 30, 0, { pe: null, pebit: null, ev: null, ps: 5.4, pocf: 18.0, evs: 4.8 }],   // pérdida: P/E n/s, EBITDA ≤ 0
  // miembros del sector «banco»
  WRKZ: ['Warkiz Banco', 11.5, 12, 29, 0, 11, 1], NMVQ: ['Numeva', 8.9, 9, 33, 0, 8, 1], GPLX: ['Gaplex Fin', 13.4, 15, 27, 0, 14, 1], DRQN: ['Drakon Bank', 7.2, 6, 35, 0, 5, 1],
  FJZA: ['Fijaza', 10.6, 11, 30, 0, 9, 1], OVXT: ['Ovexta', 14.8, 17, 24, 0, 13, 1],
};
const STALE = { CHRP: '2026-12-04', FJZA: '2026-12-03' };   // última vez que el job pudo bajar al par/miembro
const SECTORES = {
  pagos: { nombre: 'Redes de pago', miembros: ['KAEL', 'HALO', 'AXPO', 'PYRA', 'QZPA', 'VXLN', 'ZRMO', 'BLQX', 'TWYQ', 'HNZR', 'CXDV', 'YLPQ'], aprobado: '2026-11-20' },
  banco: { nombre: 'Bancos digitales', miembros: ['SOLM', 'BANQ', 'ITAX', 'WRKZ', 'NMVQ', 'GPLX', 'DRQN', 'FJZA', 'OVXT'], aprobado: '2026-11-20' },
  mkt: { nombre: 'Comercio electrónico y pagos en Latinoamérica', miembros: ['TRYX', 'ORBX', 'SHPX', 'CARV', 'RZQT', 'JLVX', 'MNQZ', 'PXTD', 'GWBQ', 'UZKL'], aprobado: null },   // sin aprobar: el job no lo calcula
};
const SECTORES_CON_DATOS = ['pagos', 'banco'];

// ── base de cada empresa: 48 trimestres, serie diaria de precios ─────────────
const FINES = (() => { const a = []; let y = 2014, m = 12; for (let i = 0; i < 48; i++) { a.push(iso(Date.UTC(y, m, 0))); m += 3; if (m > 12) { m -= 12; y++; } } return a; })();
const trimDe = fin => Math.floor((+fin.slice(5, 7) - 1) / 3);   // 0..3
const claveTrim = fin => `${fin.slice(0, 4)}-Q${trimDe(fin) + 1}`;
const ESTACION = [0.96, 0.99, 1, 1.06];

const CACHE = {};
function base(T) {
  if (CACHE[T]) return CACHE[T];
  const E = EMP[T];
  if (!E) throw new Error('Ticker no inventado en radar-a.js: ' + T);
  const r = rng(E.seed * 7919 + 3), N = 48, banco = !!E.fin, intRate = E.int != null ? E.int : 0.004;
  // Ingresos: crecen a gH anual con estacionalidad; escalados para que la utilidad de los últimos 12 meses dé el P/E de hoy ≈ pef × (1 + cagr × 0,9).
  const peTtm = E.pef * (1 + E.cagr * 0.9), epsT = E.precio / peTtm, niT = epsT * E.acc, revT = niT / ((E.mo - intRate) * 0.79);
  const q = Math.pow(1 + E.gH, 0.25);
  const crudo = FINES.map((f, i) => Math.pow(q, i - (N - 1)) * ESTACION[trimDe(f)]);
  const escala = revT / suma(crudo.slice(-4));
  const filas = FINES.map((fin, i) => {
    const yb = (N - 1 - i) / 4, rampa = Math.min(1, yb / 8), ing = Math.round(crudo[i] * escala);
    const mo = E.mo * (1 - 0.30 * rampa) * (1 + 0.02 * gauss(r));
    const mbi = banco ? null : E.mb * (1 - 0.08 * rampa) * (1 + 0.005 * gauss(r));
    const ebit = Math.round(ing * mo), intereses = Math.round(ing * intRate * (1 + 0.03 * gauss(r)));
    const uai = ebit - intereses, imp = Math.round(uai * 0.21), ni = uai - imp;
    const acc = Math.round(E.acc * Math.pow(1 + E.dil, -yb)), da = Math.round(ing * E.da * (1 + 0.03 * gauss(r))), sbc = Math.round(ing * E.sbc);
    const cfo = Math.round(banco ? ni * 1.15 : (ni + da + sbc) * (1 + 0.04 * gauss(r))), capex = Math.round(ing * E.capex * (1 + 0.08 * gauss(r)));
    const anual = ing * 4;
    return {
      fin, ingresos: ing, utilidad_operativa: ebit, utilidad_neta: ni,
      eps_basico: redond(ni / acc * 1.012, 4), eps_diluido: redond(ni / acc, 4),
      cfo, capex, fcf: cfo - capex, sbc, da,
      deuda: Math.round(anual * E.deu), caja: Math.round(anual * E.cj), acciones_diluidas: acc, acciones_circulacion: Math.round(acc * 0.985),
      dividendos: E.pay ? Math.round(ni * E.pay) : null, recompras: E.dil < 0 ? Math.round(ni * 0.4) : null,
      costo_ventas: banco ? null : Math.round(ing * (1 - mbi)), impuestos: imp, utilidad_antes_impuestos: uai, intereses,
      activos_totales: Math.round(anual * E.act), patrimonio: Math.round(anual * E.act * (banco ? 0.09 : 0.45)), capital_invertido: null,
      cxc: banco ? null : Math.round(ing * 0.45), cxp: banco ? null : Math.round(ing * 0.33), inventario: E.inv && !banco ? Math.round(ing * (1 - mbi) * (E.inv / 90)) : null,
      derivado_q4: false,
    };
  });
  // Presentado = fin + 30..40 días (determinista, no depende de cuántos trimestres se pidan).
  const rp = rng(E.seed * 31 + 5);
  filas.forEach(f => { f.presentado = sumarDias(f.fin, 30 + Math.floor(rp() * 11)); });
  // EPS TTM «limpio» (sin la pérdida puntual de 2020): marca la tendencia de la que sale el precio.
  const epsTtm = filas.map((_, i) => (i >= 3 ? suma(filas.slice(i - 3, i + 1).map(f => f.eps_diluido)) : (suma(filas.slice(0, i + 1).map(f => f.eps_diluido)) * 4) / (i + 1)));
  const ln = FINES.map((f, i) => [ms(f), Math.log(epsTtm[i])]);
  const lnEps = t => { let k = 0; while (k < ln.length - 2 && t > ln[k + 1][0]) k++; const [t0, v0] = ln[k], [t1, v1] = ln[k + 1]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); };
  // Precio diario = EPS de tendencia × P/E (proceso que vuelve a su media) con un puente final para terminar exactamente en el precio de hoy.
  const D = diasHabiles(E.cotiza && E.cotiza > DESDE_PRECIO ? E.cotiza : DESDE_PRECIO, HOY), n = D.length, rr = rng(E.seed * 131 + 9);
  const peFin = E.precio / Math.exp(lnEps(ms(HOY))), mu = Math.log(peFin * E.pm);
  let x = mu + 0.1 * gauss(rr); const xs = [];
  for (let k = 0; k < n; k++) { x += 0.004 * (mu - x) + E.vol * gauss(rr); xs.push(x); }
  const ajuste = Math.log(peFin) - xs[n - 1];
  const px = v => (v >= 10 ? redond(v, 2) : redond(v, 4));
  const cierres = D.map((d, k) => [d, k === n - 1 ? E.precio : px(Math.exp(lnEps(ms(d)) + xs[k] + ajuste * clamp((k - (n - 160)) / 160, 0, 1)))]);
  return (CACHE[T] = { E, filas, cierres });
}

function cierreEn(cierres, fecha) {   // último cierre en o antes de `fecha`; null si es anterior al primero
  let lo = 0, hi = cierres.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (cierres[m][0] <= fecha) { r = m; lo = m + 1; } else hi = m - 1; }
  return r < 0 ? null : cierres[r][1];
}

// ── precio-<T>.json ──────────────────────────────────────────────────────────
// 12 años de cierres diarios hábiles, ajustados por splits (KAEL tiene un 4:1 el 2022-06-06: la serie es continua, sin salto), con los feriados como huecos.
// o.stale = 'YYYY-MM-DD' → marca stale_since.
function precio(T, o = {}) {
  const B = base(T), c = B.cierres;
  const p = { v: 1, ticker: T, generado: HOY, moneda: 'USD', ajuste: 'splits', desde: c[0][0], cierres: clon(c) };
  if (o.stale) { p.stale_since = o.stale; p.ultimo_error = 'Yahoo no respondió'; }
  return p;
}

// ── historia-<T>.json ────────────────────────────────────────────────────────
// 48 trimestres (2014-12-31 … 2026-09-30) con presentado = fin + 30..40 días. Por defecto: un trimestre con EPS negativo (2020-06-30, pérdida puntual), un Q4 derivado (2025-12-31).
// SOLM = banco (costo_ventas null). VTRA = 9 trimestres (cotiza desde 2024-09-12): los 4 más viejos vienen de Yahoo (fuente 'yahoo', presentado null).
// Opciones: n (cantidad de trimestres, los últimos), epsNegativo ('YYYY-MM-DD' | false), derivado (array de fin con derivado_q4), yahoo (cuántos trimestres viejos son de Yahoo).
const CAMPOS_YAHOO = ['ingresos', 'utilidad_operativa', 'utilidad_neta', 'eps_diluido', 'cfo', 'capex'];
function historia(T, o = {}) {
  const { E, filas, cierres } = base(T);
  const n = Math.min(48, o.n || E.n || 48), nY = o.yahoo != null ? o.yahoo : E.yahoo || 0;
  const negativo = o.epsNegativo === undefined ? '2020-06-30' : o.epsNegativo, derivado = o.derivado || ['2025-12-31'];
  const sel = filas.slice(-n).map(f => ({ ...f }));
  sel.forEach((f, i) => {
    if (negativo && f.fin === negativo) {   // pérdida puntual (deterioro de un activo): utilidad neta = −25% de la normal; el EBIT sale de ahí
      f.utilidad_neta = -Math.round(f.utilidad_neta * 0.25);
      f.utilidad_antes_impuestos = Math.round(f.utilidad_neta / 0.79);
      f.impuestos = f.utilidad_antes_impuestos - f.utilidad_neta;
      f.utilidad_operativa = f.utilidad_antes_impuestos + f.intereses;
      f.eps_diluido = redond(f.utilidad_neta / f.acciones_diluidas, 4); f.eps_basico = f.eps_diluido;
    }
  });
  const trimestres = sel.map((f, i) => {
    const yah = i < nY, r = { fin: f.fin, fuente: yah ? 'yahoo' : 'sec', presentado: yah ? null : f.presentado };
    Object.assign(r, f, { presentado: r.presentado, fuente: r.fuente });
    if (yah) { r.acciones_circulacion = null; r.dividendos = null; r.campos_yahoo = CAMPOS_YAHOO.slice(); }
    r.derivado_q4 = derivado.includes(f.fin);
    r.precio_cierre = cierreEn(cierres, f.fin);
    r.eps_ttm = i >= 3 ? redond(suma(sel.slice(i - 3, i + 1).map(g => g.eps_diluido)), 4) : null;
    if (r.eps_ttm == null) r.pe_ttm = null;
    else if (r.precio_cierre == null) { r.pe_ttm = null; r.pe_motivo = 'sin precio'; }
    else if (r.eps_ttm <= 0 || r.precio_cierre / r.eps_ttm > 500) { r.pe_ttm = null; r.pe_motivo = 'n/s'; }
    else r.pe_ttm = redond(r.precio_cierre / r.eps_ttm, 2);
    return r;
  });
  const medias = {};
  for (const [k, w] of [['5y', 20], ['10y', 40], ['15y', 60]]) {
    const ult = trimestres.slice(-w), val = ult.map(t => t.pe_ttm).filter(v => typeof v === 'number');
    const m = { valor: val.length >= 4 ? redond(suma(val) / val.length, 2) : null, desde: ult[0].fin, hasta: ult[ult.length - 1].fin, trimestres: val.length, completo: trimestres.length >= w };
    if (!m.completo) m.nota = E.cotiza ? `desde la salida a bolsa (${E.cotiza})` : `con los ${trimestres.length} trimestres disponibles`;
    medias[k] = m;
  }
  const notas = []; if (trimestres.length < 12) notas.push(`Menos de 12 trimestres disponibles (${trimestres.length}).`);
  const nYah = trimestres.filter(t => t.fuente === 'yahoo').length;
  return {
    v: 1, ticker: T, generado: HOY, cotiza_desde: E.cotiza || null, fuente_trimestres: nYah === 0 ? 'sec' : nYah < trimestres.length ? 'sec+yahoo' : 'yahoo',
    trimestres, medias_pe_ttm: medias, splits_aplicados: E.split ? [{ ...E.split }] : [], notas,
  };
}

// ── cifras de los últimos 12 meses de una empresa con serie propia ───────────
function ttm(T) {
  const { E, filas } = base(T), u = filas.slice(-4), a = filas.slice(-8, -4), banco = !!E.fin, ult = filas[filas.length - 1];
  const rev = suma(u.map(f => f.ingresos)), ebit = suma(u.map(f => f.utilidad_operativa)), da = suma(u.map(f => f.da)), ni = suma(u.map(f => f.utilidad_neta)), cfo = suma(u.map(f => f.cfo));
  const eps = suma(u.map(f => f.eps_diluido)), cap = E.precio * ult.acciones_diluidas, deudaNeta = ult.deuda - ult.caja, ev = cap + deudaNeta, ebitda = ebit + da;
  const patProm = (ult.patrimonio + filas[filas.length - 5].patrimonio) / 2;
  return {
    eps, rev, ebit, ebitda, ni, cfo, cap, deudaNeta, ev, banco, roe: ni / patProm,
    crecIng: rev / suma(a.map(f => f.ingresos)) - 1, mb: banco ? null : 1 - suma(u.map(f => f.costo_ventas)) / rev, mo: ebit / rev, mn: ni / rev,
    pe: E.precio / eps, ps: cap / rev, pebit: banco ? null : cap / ebit, pocf: banco ? null : cap / cfo, ev_ebitda: banco ? null : ev / ebitda, evs: banco ? null : ev / rev,
  };
}

// ── mercado-<T>.json ─────────────────────────────────────────────────────────
const campo = (valor, fecha = HOY, extra = {}) => Object.assign({ valor, fuente: 'yahoo', fecha }, extra);
const nulo = (motivo, fecha = HOY) => ({ valor: null, fuente: 'yahoo', fecha, motivo });
const PROX = t => { const [m, d] = EMP[t].prox; return `${m === 11 ? 2026 : 2027}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
const SORPRESA = { KAEL: 0.04, HALO: 0.02, NOVA: 0.06, ORBX: 0.09, QUBE: -0.02, ZENT: 0.05, SOLM: 0.03, VTRA: 0.07, LUMA: 0.01, TRYX: 0.04 };

// Opciones: stale ('YYYY-MM-DD'), monedaFinanciera (por defecto igual a la de cotización), pef: null → P/E adelantado n/s, epsTtmNegativo: true → P/E TTM n/s.
function mercado(T, o = {}) {
  const { E, cierres } = base(T), m12 = ttm(T), p = E.precio, w = 23 / 365, banco = !!E.fin;
  const ath = cierres.reduce((a, c) => (c[1] > a[1] ? c : a), cierres[0]);
  let pico = cierres[0], dd = 0, picoDd = cierres[0][0], valleDd = cierres[0][0];
  for (const c of cierres) { if (c[1] > pico[1]) pico = c; const d = c[1] / pico[1] - 1; if (d < dd) { dd = d; picoDd = pico[0]; valleDd = c[0]; } }
  const u52 = cierres.slice(-252).map(c => c[1]), mn = Math.min(...u52), mx = Math.max(...u52);
  const epsNtm = p / E.pef, act = m12.eps * 1.045, sig = (epsNtm - w * act) / (1 - w), base1 = m12.eps;
  const noAplica = nulo('no aplica (banco)');
  const m = {
    v: 1, ticker: T, nombre: E.nombre, moneda: 'USD', moneda_financiera: o.monedaFinanciera || 'USD', generado: HOY,
    precio: campo(p, HOY), capitalizacion: campo(Math.round(m12.cap), HOY),
    ath: campo(ath[1], ath[0], { ath_yahoo: ath[1] }), distancia_ath: campo(redond(p / ath[1] - 1, 4), HOY),
    drawdown_maximo: campo(redond(dd, 4), HOY, { pico: picoDd, valle: valleDd }),
    rango_52s: campo({ min: mn, max: mx, posicion: redond((p - mn) / (mx - mn), 4) }, HOY),
    pe_ttm: o.epsTtmNegativo ? nulo('n/s') : campo(redond(p / m12.eps, 2)), eps_ttm_gaap: campo(o.epsTtmNegativo ? -0.4 : redond(m12.eps, 4)),
    earnings_yield: o.epsTtmNegativo ? nulo('n/s') : campo(redond(m12.eps / p, 4)), ultimo_trimestre_yahoo: ULT_FIN,
    estimaciones: campo({
      trimestre_actual: { fin: '2026-12-31', eps: { promedio: redond(act / 4, 4), analistas: 18, hace_un_anio: redond(base1 / 4, 4) } },
      trimestre_proximo: { fin: '2027-03-31', eps: { promedio: redond(sig / 4, 4), analistas: 17, hace_un_anio: redond(base1 / 4, 4) } },
      anio_actual: { fin: '2026-12-31', eps: { promedio: redond(act, 4), analistas: 20, hace_un_anio: redond(base1, 4) } },
      anio_proximo: { fin: '2027-12-31', eps: { promedio: redond(sig, 4), analistas: 18, hace_un_anio: redond(act, 4) } },
    }),
    eps_forward_ntm: o.pef === null ? nulo('n/s') : campo(redond(epsNtm, 4)),
    pe_forward_ntm: o.pef === null ? nulo('n/s') : campo(E.pef, HOY, { eps_ntm: redond(epsNtm, 4), peso_fy_actual: redond(w, 4), fin_fy_actual: '2026-12-31', eps_fy_actual: redond(act, 4), eps_fy_siguiente: redond(sig, 4), base: 'EPS estimado de los próximos 12 meses' }),
    pe_forward: campo(redond(p / act, 2), HOY, { base: 'EPS estimado del año fiscal en curso' }), pe_forward_siguiente: campo(redond(p / sig, 2)),
    eps_cagr_2a: campo(E.cagr, HOY, { eps_base: redond(base1, 4), eps_final: redond(sig, 4) }),
    sorpresa_ultimo_trimestre: campo((() => { const real = base(T).filas[47].eps_diluido, s = SORPRESA[T], est = real / (1 + s); return { trimestre: ULT_FIN, eps_real: real, eps_estimado: redond(est, 4), diferencia: redond(real - est, 4), sorpresa_pct: s, ingresos: null }; })(), ULT_FIN),
    revisiones_eps: campo({ anio_actual: { actual: redond(act, 4), variacion_30d: 0.01, variacion_90d: 0.03, analistas_al_alza_30d: 5, analistas_a_la_baja_30d: 2 } }),
    precio_objetivo: campo({ promedio: redond(p * 1.12, 2), alto: redond(p * 1.4, 2), bajo: redond(p * 0.82, 2), mediana: redond(p * 1.1, 2), analistas: 24, potencial: 0.12 }),
    recomendaciones: campo({ compra_fuerte: 9, compra: 11, mantener: 5, venta: 1, venta_fuerte: 0, media: 1.9, clave: 'buy' }),
    insiders: campo({ transacciones_recientes: [], periodo: '6m', compras_n: 2, ventas_n: 4, neto_acciones: -15000 }),
    institucional: campo({ pct: 0.78, cantidad: 1100, neto_compra_pct: -0.01, principales: [] }, '2026-09-30'),
    short_interest: campo({ pct_float: 0.025, dias_para_cubrir: 2.1 }, '2026-11-30'),
    proximos_resultados: campo({ fecha: PROX(T), estimada: T === 'QUBE' ? false : true }),
    deuda_neta: campo(Math.round(m12.deudaNeta)), margenes: campo({ bruto: m12.mb == null ? null : redond(m12.mb, 4), operativo: redond(m12.mo, 4), neto: redond(m12.mn, 4) }),
    roe: campo(redond(m12.roe, 4)), beta: campo(redond(0.8 + (hash(T) % 60) / 100, 2)),
    ev: banco ? noAplica : campo(Math.round(m12.ev)), ebitda: banco ? noAplica : campo(Math.round(m12.ebitda)),
    ev_ebitda: banco ? noAplica : campo(redond(m12.ev_ebitda, 2)), ev_ventas: banco ? noAplica : campo(redond(m12.evs, 2)),
  };
  if (o.stale) { m.stale_since = o.stale; m.ultimo_error = 'Yahoo no respondió'; }
  return m;
}

// ── pe-forward-sa.json ───────────────────────────────────────────────────────
// serie = últimos 20 trimestres (sin cambios del job); serie_completa = 24 trimestres (VTRA: solo los 9 que cotiza).
function peSa() {
  const empresas = {};
  for (const T of TICKERS) {
    const E = EMP[T], r = rng(E.seed * 17 + 1), nT = E.n || 24;   // FINES.slice(-24) → 2020-12-31 … 2026-09-30
    const fines = FINES.slice(-nT), mu = Math.log(E.pef * E.pm);
    let x = mu + 0.05 * gauss(r); const v = [];
    for (let k = 0; k < nT; k++) { x += 0.3 * (mu - x) + 0.07 * gauss(r); v.push(Math.exp(x)); }
    const ajuste = Math.log(E.pef) - Math.log(v[nT - 1]);
    const completa = fines.map((f, k) => [f, redond(v[k] * Math.exp(ajuste * clamp((k - (nT - 5)) / 4, 0, 1)), 2)]);
    const serie = completa.slice(-20), val = serie.map(p => p[1]), orden = val.slice().sort((a, b) => a - b), med = orden.length % 2 ? orden[(orden.length - 1) / 2] : (orden[orden.length / 2 - 1] + orden[orden.length / 2]) / 2;
    empresas[T] = { actual: E.pef, actual_fecha: HOY, serie, serie_completa: completa, media_5a: redond(suma(val) / val.length, 2), mediana_5a: redond(med, 2), desde: serie[0][0], trimestres: serie.length, url: `https://example.test/pe-forward/${T.toLowerCase()}` };
  }
  return { v: 1, fuente: 'stockanalysis', generado: HOY, empresas };
}

// ── fichas de múltiplos (principales y rivales) ──────────────────────────────
function ficha(T) {
  if (EMP[T]) {
    const E = EMP[T], m = ttm(T);
    return { nombre: E.nombre, precio: E.precio, fin: !!E.fin, pe: m.pe, pef: E.pef, peg: E.pef / (E.cagr * 100), ps: m.ps, pebit: m.pebit, pocf: m.pocf, ev: m.ev_ebitda, evs: m.evs, eg: E.cagr, eg1: E.cagr * 0.9, revG: m.crecIng, mb: m.mb, mo: m.mo };
  }
  const row = OTROS[T];
  if (!row) throw new Error('Ticker no inventado en radar-a.js: ' + T);
  const [nombre, pef, eg, mo, mb, revG, banco, ov = {}] = row;
  const pe = pef * (1 + eg / 100 * 0.9), nm = mo * 0.78 / 100, ps = pe * nm, ev = pe * 0.62;
  const f = { nombre, precio: redond(20 + rng(hash(T))() * 380, 2), fin: !!banco, pe, pef, peg: eg > 0 ? pef / eg : null, ps: banco ? pe * 0.3 : ps, pebit: banco ? null : ps / (mo / 100), pocf: banco ? null : ps / ((mo + 8) / 100), ev: banco ? null : ev, evs: banco ? null : ev * (mo + 7) / 100, eg: eg / 100, eg1: eg / 100 * (0.9 + (hash(T) % 20) / 100), revG: revG / 100, mb: banco ? null : mb / 100, mo: mo / 100 };
  return Object.assign(f, ov);
}
const num2 = v => (v == null ? null : redond(v, 2));

// ── pares-mercado.json (ampliado, §1.3) ──────────────────────────────────────
function par(T) {
  const f = ficha(T), fecha = STALE[T] || HOY, cp = (v, motivo) => (v == null ? nulo(motivo || 'sin dato', fecha) : campo(num2(v), fecha));
  const noApl = nulo('no aplica (banco)', fecha);
  const p = {
    nombre: f.nombre, moneda: 'USD', moneda_financiera: 'USD', precio: campo(f.precio, fecha),
    pe_ttm: f.pe == null ? nulo('n/s', fecha) : campo(num2(f.pe), fecha), pe_forward_ntm: campo(num2(f.pef), fecha),
    ev_ebitda: f.fin ? noApl : cp(f.ev), crecimiento_eps_2a: campo(redond(f.eg, 4), fecha), crecimiento_eps_1a: campo(redond(f.eg1, 4), fecha),
    ps: cp(f.ps), pocf: f.fin ? noApl : cp(f.pocf), pebit: f.fin ? noApl : cp(f.pebit, 'sin dato'), ev_ventas: f.fin ? noApl : cp(f.evs),
    peg: f.peg == null ? nulo('n/s', fecha) : campo(num2(f.peg), fecha), pf: nulo('sin dato comparable', fecha),
    crec_ingresos: campo(redond(f.revG, 4), fecha), margen_bruto: f.fin ? noApl : campo(redond(f.mb, 4), fecha), margen_operativo: campo(redond(f.mo, 4), fecha), financiera: f.fin,
  };
  if (STALE[T]) p.stale_since = STALE[T];
  return p;
}
function paresMercado() {
  const set = new Set(); TICKERS.forEach(t => EMP[t].riv.forEach(p => set.add(p)));
  const empresas = {}; [...set].sort().forEach(t => { empresas[t] = par(t); });
  return { v: 1, generado: HOY, empresas };
}

// ── sector-mercado.json (§1.4) ───────────────────────────────────────────────
const MULTS = ['pe', 'pef', 'peg', 'ps', 'pebit', 'pocf', 'ev', 'evs', 'ey'];
function cuantil(orden, q) { const p = (orden.length - 1) * q, i = Math.floor(p), f = p - i; return i + 1 < orden.length ? orden[i] + (orden[i + 1] - orden[i]) * f : orden[i]; }
function miembro(T) {
  const f = ficha(T), fecha = STALE[T] || HOY;
  const m = { pe: num2(f.pe), pef: num2(f.pef), peg: num2(f.peg), ps: num2(f.ps), pebit: num2(f.pebit), pocf: num2(f.pocf), ev: num2(f.ev), evs: num2(f.evs), ey: f.pe == null ? null : num2(100 / f.pe), fecha };
  if (STALE[T]) m.stale_since = STALE[T];
  return m;
}
function sectorMercado() {
  const sectores = {};
  for (const id of SECTORES_CON_DATOS) {
    const S = SECTORES[id], miembros = {}; S.miembros.forEach(t => { miembros[t] = miembro(t); });
    const mult = {};
    for (const k of MULTS) {
      const val = S.miembros.map(t => miembros[t][k]).filter(v => typeof v === 'number').sort((a, b) => a - b), n = val.length;
      const e = { med: null, p25: null, p75: null, min: n ? val[0] : null, max: n ? val[n - 1] : null, n, n_excluidos: S.miembros.length - n };
      if (n >= 5) { e.med = num2(cuantil(val, 0.5)); e.p25 = num2(cuantil(val, 0.25)); e.p75 = num2(cuantil(val, 0.75)); } else e.motivo = 'menos de 5 empresas con dato';
      mult[k] = e;
    }
    for (const k of ['pf', 'fy']) mult[k] = { med: null, p25: null, p75: null, min: null, max: null, n: 0, n_excluidos: S.miembros.length, motivo: 'sin dato comparable' };
    sectores[id] = { nombre: S.nombre, n: S.miembros.length, mult, miembros };
  }
  return { v: 1, generado: HOY, sectores };
}

// ── radar-manual.json (§1.5) y radar-config.json ─────────────────────────────
function manual() {
  const sectores = {}; for (const id of Object.keys(SECTORES)) sectores[id] = { nombre: SECTORES[id].nombre, miembros: SECTORES[id].miembros.slice(), aprobado: SECTORES[id].aprobado };
  const empresas = {};
  for (const T of TICKERS) {
    const E = EMP[T], e = { pares: E.riv.slice(), pares_fecha: '2026-11-14' };
    if (E.sector) e.sector = E.sector;
    if (['KAEL', 'HALO', 'NOVA'].includes(T)) e.wacc = { valor: redond(0.078 + (hash(T) % 15) / 1000, 4), rango: { bajo: 0.07, alto: 0.095 }, metodo: 'CAPM con beta de 5 años', fuente: 'estimación propia', fecha_dato: '2026-11-14' };
    if (['QUBE', 'VTRA', 'TRYX'].includes(T)) e.regla40 = true;
    empresas[T] = e;
  }
  return { v: 1, sectores, financieras_pares: ['BANQ', 'ITAX', 'WRKZ', 'NMVQ', 'GPLX', 'DRQN', 'FJZA', 'OVXT'], empresas };
}
function config() {
  const empresas = TICKERS.map(T => {
    const E = EMP[T];
    return { ticker: T, nombre: E.nombre, ir_url: `https://example.test/${T.toLowerCase()}`, cotiza_desde: E.cotiza || null, financiera: !!E.fin, icono: null, notas: 'Empresa inventada para pruebas.',
      kpis_especificos: ESPECIFICOS[T].map(([id, nombre, unidad]) => ({ id, nombre, unidad })) };
  });
  return { v: 1, _convenciones: 'inventado', empresas, kpis_generales: clon(GENERALES) };
}

// ── tasa-10a.json (§1.2): rendimiento a 10 años de EE.UU. inventado, en % ────
function tasa10a() {
  const A = [['2016-12-08', 2.45], ['2018-10-05', 3.20], ['2020-03-09', 0.55], ['2021-03-31', 1.74], ['2022-06-14', 3.50], ['2023-10-19', 4.99], ['2024-09-16', 3.65], ['2025-04-25', 4.35], ['2026-06-01', 4.40], [HOY, 4.21]];
  const D = diasHabiles(DESDE_TASA, HOY), r = rng(4321); let ruido = 0;
  const cierres = D.map((d, k) => {
    let j = 0; while (j < A.length - 2 && d > A[j + 1][0]) j++;
    const t = clamp((ms(d) - ms(A[j][0])) / (ms(A[j + 1][0]) - ms(A[j][0])), 0, 1);
    ruido = 0.97 * ruido + 0.012 * gauss(r);
    return [d, k === D.length - 1 ? 4.21 : redond(Math.max(0.3, A[j][1] + (A[j + 1][1] - A[j][1]) * t + ruido), 3)];
  });
  return { v: 1, simbolo: '^TNX', generado: HOY, unidad: '%', desde: cierres[0][0], cierres };
}

// ── kpis-<T>.json ────────────────────────────────────────────────────────────
// 5 trimestres (2025-Q3 … 2026-Q3) con eps_ajustado (siempre por encima del EPS contable), crecimiento de ingresos a moneda constante y 2 indicadores propios.
function kpis(T) {
  const { filas } = base(T), url = `https://example.test/${T.toLowerCase()}-resultados.htm`;
  const f = (pagina, cita, tipo = 'comunicado') => ({ tipo, url, pagina_o_slide: pagina, cita });
  const trimestres = {};
  filas.slice(-5).forEach((fila, k) => {
    const i = filas.indexOf(fila), yoy = (fila.ingresos / filas[i - 4].ingresos - 1) * 100, kp = {};
    kp.eps_ajustado = { valor: redond(fila.eps_diluido * (1.05 + 0.01 * (k % 3)), 2), unidad: 'USD', fuente: f('p. 3, tabla de resultados', 'Adjusted diluted EPS') };
    kp.crecimiento_de_ingresos_a_moneda_constante = { valor: redond(yoy + 0.8, 1), unidad: '%', fuente: f('p. 6, tabla de métricas clave', 'Constant currency revenue growth') };
    for (const [id, , unidad, vals] of ESPECIFICOS[T]) kp[id] = { valor: vals[k], unidad, fuente: f('slide 14', id.replace(/_/g, ' '), 'presentacion') };
    trimestres[claveTrim(fila.fin)] = { fecha_fin: fila.fin, kpis: kp };
  });
  return { v: 1, ticker: T, actualizado: '2026-11-07T01:00:00Z', trimestres };
}

// Mapa de archivos como los sirve el Worker (nombre → contenido). Lo que no está responde 404 «sin datos todavía».
function archivos(over = {}) {
  const a = { 'radar-config.json': config(), 'radar-manual.json': manual(), 'pares-mercado.json': paresMercado(), 'sector-mercado.json': sectorMercado(), 'pe-forward-sa.json': peSa(), 'tasa-10a.json': tasa10a() };
  for (const T of TICKERS) Object.assign(a, { [`precio-${T}.json`]: precio(T), [`historia-${T}.json`]: historia(T), [`mercado-${T}.json`]: mercado(T), [`kpis-${T}.json`]: kpis(T) });
  return Object.assign(a, over);
}

module.exports = {
  precio, historia, mercado, peSa, paresMercado, sectorMercado, manual, config, tasa10a, kpis, archivos,
  TICKERS, RIVALES, SPLITS, COTIZA_DESDE, SECTORES, FINES, FERIADOS, HOY, ULT_FIN,
};
