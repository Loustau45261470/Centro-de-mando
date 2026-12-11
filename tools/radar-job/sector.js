'use strict';
// ════════════════════════════════════════════════════════════════════════
// RADAR A v3 (D4) — sector-mercado.json: estadística de los múltiplos de cada sector (specs/radar-a-v3.md §1.4). Módulo PURO: no pide nada ni toca disco.
// Entra: los resúmenes (`quoteSummary`) de los miembros de cada sector de radar-manual.json. Sale: { v:1, generado, sectores:{ <id>:{ nombre, n, mult, miembros } } }.
// Los múltiplos de cada miembro salen de parsearPar (yahoo.js), los mismos que usa pares-mercado.json: un banco no tiene EV/EBITDA, EV/ventas, P/OCF ni P/EBIT.
// P/FCF y rendimiento de la caja libre no se calculan (el freeCashflow de Yahoo no es comparable): quedan en null con motivo.
// ════════════════════════════════════════════════════════════════════════
const Calc = require('../../radar-calc.js');
const Yahoo = require('./yahoo.js');

const { esNum } = Yahoo;
const MULTS = ['pe', 'pef', 'peg', 'ps', 'pebit', 'pocf', 'ev', 'evs', 'ey'];
const MIN_N = 5;                                  // con menos empresas con dato no se publica mediana ni cuartiles
const MOTIVO_POCAS = 'menos de 5 empresas con dato';
const MOTIVO_PEBIT = 'sin dato de ingresos o margen operativo en más de la mitad de las empresas';
const SIN_DATO_COMPARABLE = 'sin dato comparable';
const r2 = v => (esNum(v) ? Math.round(v * 100) / 100 : null);

// Cuantil por interpolación lineal sobre los valores ORDENADOS: p = (n−1)·q (la mediana es q = 0,5).
function cuantil(orden, q) {
  const p = (orden.length - 1) * q, i = Math.floor(p), f = p - i;
  return i + 1 < orden.length ? orden[i] + (orden[i + 1] - orden[i]) * f : orden[i];
}

// Los 9 múltiplos de un miembro a partir de su resumen de Yahoo. Sin precio no hay dato → null (el miembro «cayó»).
// → { valores: { pe, pef, peg, ps, pebit, pocf, ev, evs, ey: number|null }, motivos: { <k>: string|null } }
function miembroDe(resumen, { hoy, financiera } = {}) {
  const p = Yahoo.parsearPar(resumen, { hoy, financiera: !!financiera });
  if (!(p.precio && esNum(p.precio.valor))) return null;
  const c = { pe: p.pe_ttm, pef: p.pe_forward_ntm, peg: p.peg, ps: p.ps, pebit: p.pebit, pocf: p.pocf, ev: p.ev_ebitda, evs: p.ev_ventas };
  const valores = {}, motivos = {};
  for (const k of Object.keys(c)) { valores[k] = c[k] && esNum(c[k].valor) ? r2(c[k].valor) : null; motivos[k] = (c[k] && c[k].motivo) || null; }
  // Rendimiento de las ganancias en %: 100 / P/E (del P/E sin redondear). P/E n/s o sin dato → sin rendimiento.
  const pe = p.pe_ttm && esNum(p.pe_ttm.valor) && p.pe_ttm.valor > 0 ? p.pe_ttm.valor : null;
  valores.ey = pe ? r2(100 / pe) : null; motivos.ey = pe ? null : (p.pe_ttm && p.pe_ttm.motivo) || 'sin dato';
  return { valores, motivos };
}

// Estadística de un múltiplo sobre `vals` (uno por miembro de la lista; null = excluido o sin dato). `nLista` = tamaño de la lista.
function estadistica(vals, nLista, { pocos } = {}) {
  const orden = vals.filter(esNum).sort((a, b) => a - b), n = orden.length;
  const e = { med: null, p25: null, p75: null, min: n ? orden[0] : null, max: n ? orden[n - 1] : null, n, n_excluidos: nLista - n };
  if (pocos) e.motivo = pocos;
  else if (n >= MIN_N) { e.med = r2(cuantil(orden, 0.5)); e.p25 = r2(cuantil(orden, 0.25)); e.p75 = r2(cuantil(orden, 0.75)); }
  else e.motivo = MOTIVO_POCAS;
  return e;
}

// datos: Map ticker → miembroDe(...) | null (null = el miembro cayó esta corrida). prevSector: el mismo sector del archivo anterior (o null).
// Un miembro caído conserva su valor anterior con `stale_since` (la fecha de la primera caída); sin valor anterior no aparece y cuenta como excluido.
// → { sector, frescos }  (frescos = miembros que respondieron en esta corrida)
function construirSector({ nombre, tickers, datos, prevSector, hoy }) {
  const miembros = {}, recs = [];
  let frescos = 0;
  for (const t of tickers) {
    const d = datos.get(t) || null;
    const ant = prevSector && prevSector.miembros && prevSector.miembros[t];
    if (d) { miembros[t] = { ...d.valores, fecha: hoy }; recs.push(d); frescos++; }
    else if (ant) { const { stale_since, ...resto } = ant; miembros[t] = { ...resto, stale_since: stale_since || hoy }; recs.push({ valores: ant, motivos: {} }); }
    else recs.push({ valores: {}, motivos: {} });
  }
  const mult = {};
  for (const k of MULTS) {
    let pocos = null;
    // P/EBIT depende de ingresos × margen operativo de Yahoo (specs §8): si falta en más de la mitad de la lista, el sector no lo publica.
    if (k === 'pebit' && recs.filter(r => r.motivos[k] === 'sin dato').length > tickers.length / 2) pocos = MOTIVO_PEBIT;
    mult[k] = estadistica(recs.map(r => r.valores[k]), tickers.length, { pocos });
  }
  for (const k of ['pf', 'fy']) mult[k] = { med: null, p25: null, p75: null, min: null, max: null, n: 0, n_excluidos: tickers.length, motivo: SIN_DATO_COMPARABLE };
  return { sector: { nombre, n: tickers.length, mult, miembros }, frescos };
}

// Sectores de radar-manual.json que Tobías ya aprobó (`aprobado` con fecha) y tienen lista: [{ id, nombre, tickers }]. Sin `sectores` → [].
function sectoresAprobados(manual) {
  const s = (manual && manual.sectores) || {}, out = [];
  for (const id of Object.keys(s)) {
    const x = s[id];
    if (!x || !x.aprobado || !Array.isArray(x.miembros)) continue;
    const tickers = [...new Set(x.miembros.map(t => Calc.normalizarTicker(t)).filter(Boolean))];
    if (tickers.length) out.push({ id, nombre: x.nombre || id, tickers });
  }
  return out;
}
const tickersDe = sectores => [...new Set(sectores.flatMap(s => s.tickers))];

// → { nuevo, frescos } | null (ningún sector aprobado: no hay nada que escribir)
function construirSectorMercado({ manual, datos, prev, hoy }) {
  const sectores = sectoresAprobados(manual);
  if (!sectores.length) return null;
  const out = {}; let frescos = 0;
  for (const s of sectores) {
    const r = construirSector({ nombre: s.nombre, tickers: s.tickers, datos, prevSector: prev && prev.sectores && prev.sectores[s.id], hoy });
    out[s.id] = r.sector; frescos += r.frescos;
  }
  return { nuevo: { v: 1, generado: hoy, sectores: out }, frescos };
}

// Un archivo de sectores sirve si al menos un sector tiene algún miembro con datos.
const sectorValido = o => !!o && !!o.sectores && Object.values(o.sectores).some(s => s && s.miembros && Object.keys(s.miembros).length > 0);

module.exports = { MULTS, cuantil, miembroDe, estadistica, construirSector, construirSectorMercado, sectoresAprobados, tickersDe, sectorValido };
