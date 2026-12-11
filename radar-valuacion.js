'use strict';
// ════════════════════════════════════════════════════════════════════════
// RADAR — VALUACIÓN (cálculo PURO: sin DOM, sin red, sin `S`). Lo carga el navegador (window.RadarValuacion) y los tests de Node.
// Contratos: specs/radar-a-v3.md §3. Hoy lleva el ticket C1 (múltiplos diarios); C2, C3 y C6 agregan acá sus funciones (stats, zona, precioImplicito,
// valorJusto, contraSector, contraRivales, rendimiento, datosClave) sin cambiar la firma de lo que ya está.
// Reglas que no se negocian:
//   · Sin mirar el futuro: el resultado de un trimestre entra en el múltiplo de un día recién cuando ya se había presentado ese día
//     (`presentado`; si no hay fecha —trimestres de Yahoo— se usa fin + 45 días).
//   · Nada se interpola ni se rellena: un día con ganancia ≤ 0 (o múltiplo > 500) queda afuera y se cuenta en `ns`.
//   · El P/E adelantado viene SOLO de Stock Analysis (trimestral); nunca se mezcla con el de Yahoo.
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const esNum = v => typeof v === 'number' && isFinite(v);
  const MS_DIA = 86400000;
  const ms = f => Date.parse(f + 'T00:00:00Z');
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const sumarDias = (f, n) => iso(ms(f) + n * MS_DIA);
  const dias = (a, b) => Math.round((ms(b) - ms(a)) / MS_DIA);

  const PE_MAX = 500;            // P/E > 500 = n/s (igual que historia.js)
  const GAP_MIN = 75, GAP_MAX = 110;   // días entre `fin` de dos trimestres seguidos
  const DIAS_SIN_PRESENTAR = 45;       // trimestres sin `presentado`: se conocen en fin + 45

  const MSG_BANCO = 'No aplica a bancos: su deuda es la materia prima del negocio';
  const APAGADOS_BANCO = ['ev', 'evs', 'pf', 'fy', 'pocf', 'pebit'];
  const INVERSOS = { ey: true, fy: true };
  // Denominador en palabras (MQ `DEN`, línea 1839; pebit/ey/fy agregados).
  const BASE = {
    pe: 'ganancia de los últimos 12 meses', pef: 'ganancia esperada para los próximos 12 meses',
    peg: 'punto de crecimiento esperado (sobre el P/E adelantado)', ps: 'ventas de un año', pebit: 'ganancia operativa de un año',
    pocf: 'flujo operativo de un año', pf: 'caja libre de un año', ev: 'EBITDA de un año (en valor de empresa)', evs: 'ventas de un año (en valor de empresa)',
    ey: 'ganancia de 12 meses sobre el valor en bolsa (la inversa del P/E)', fy: 'caja libre de 12 meses sobre el valor en bolsa (la inversa del P/FCF)',
  };
  const ORDEN = ['pe', 'pef', 'peg', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs', 'ey', 'fy'];

  // ── Trimestres y TTM vigente ──
  // Acepta el archivo `historia-<T>.json` entero ({trimestres}) o directamente la lista.
  const listaTrimestres = h => (Array.isArray(h) ? h : h && Array.isArray(h.trimestres) ? h.trimestres : []);
  const conocidoDesde = q => (typeof q.presentado === 'string' && q.presentado ? q.presentado : sumarDias(q.fin, DIAS_SIN_PRESENTAR));
  const ordenados = h => listaTrimestres(h).filter(q => q && typeof q.fin === 'string').slice().sort((a, b) => (a.fin < b.fin ? -1 : a.fin > b.fin ? 1 : 0));
  const conocidos = (h, fecha) => ordenados(h).filter(q => conocidoDesde(q) <= fecha);

  /** TTM de `f` con lo que se sabía en `fecha`: suma de los 4 últimos trimestres ya presentados (y consecutivos). */
  function ttmVigente(historia, fecha, f) {
    const c = conocidos(historia, fecha);
    if (c.length < 4) return { v: null, trimestres: [], motivo: 'faltan 4 trimestres seguidos' };
    const u = c.slice(-4), fines = u.map(q => q.fin);
    for (let i = 1; i < 4; i++) { const g = dias(fines[i - 1], fines[i]); if (g < GAP_MIN || g > GAP_MAX) return { v: null, trimestres: fines, motivo: 'faltan 4 trimestres seguidos' }; }
    let s = 0;
    for (const q of u) { const x = f(q); if (!esNum(x)) return { v: null, trimestres: fines, motivo: 'sin dato' }; s += x; }
    return { v: s, trimestres: fines };
  }

  // ── Series diarias ──
  const nuevaSerie = (k, extra) => Object.assign({ k, s: [], now: null, ns: 0, desde: null, frecuencia: 'diaria', inv: !!INVERSOS[k], base: BASE[k] }, extra || {});
  const apagada = (k, na) => nuevaSerie(k, { na });

  const F = {
    eps: q => q.eps_diluido, ing: q => q.ingresos, ebit: q => q.utilidad_operativa, cfo: q => q.cfo, fcf: q => q.fcf,
    ebitda: q => (esNum(q.utilidad_operativa) && esNum(q.da) ? q.utilidad_operativa + q.da : null),
  };

  // Foto de lo que se sabe a partir de la fecha en que se presentó algo nuevo (TTM de cada base + balance del último trimestre conocido).
  function foto(historia, fecha) {
    const c = conocidos(historia, fecha), u = c[c.length - 1] || {};
    const t = {}, m = {}; for (const n of Object.keys(F)) { const r = ttmVigente(historia, fecha, F[n]); t[n] = r.v; m[n] = r.motivo; }
    return { t, m, acc: u.acciones_diluidas, deuda: u.deuda, caja: u.caja };
  }

  function diarios(precio, historia, claves) {
    const out = {}; claves.forEach(k => { out[k] = nuevaSerie(k, { nowMotivo: 'sin precio' }); });
    const cierres = precio && Array.isArray(precio.cierres) ? precio.cierres : [];
    const eventos = [...new Set(listaTrimestres(historia).filter(q => q && typeof q.fin === 'string').map(conocidoDesde))].sort();
    const cache = {};
    let idx = 0;
    for (const par of cierres) {
      const d = par[0], c = par[1];
      if (!esNum(c)) continue;
      while (idx < eventos.length && eventos[idx] <= d) idx++;
      // Motivo con el que ESTE día quedaría sin múltiplo; el de la última fecha es el que explica un `now` nulo.
      for (const k of claves) out[k].nowMotivo = idx === 0 ? 'faltan 4 trimestres seguidos' : 'sin dato';
      if (idx === 0) continue;
      const ft = cache[idx] || (cache[idx] = foto(historia, eventos[idx - 1]));
      const porAccion = (k, base) => {
        const den = ft.t[base];
        if (!out[k]) return;
        if (!esNum(den)) { out[k].nowMotivo = ft.m[base] || 'sin dato'; return; }
        if (den <= 0) { out[k].ns++; out[k].nowMotivo = 'n/s'; return; }
        const v = c / den;
        if (v > PE_MAX) { out[k].ns++; out[k].nowMotivo = 'n/s'; } else { out[k].s.push([d, v]); out[k].nowMotivo = null; }
      };
      porAccion('pe', 'eps');
      const conAcc = esNum(ft.acc) && ft.acc > 0;
      const cap = conAcc ? c * ft.acc : null;
      const mult = (k, num, base) => {
        const den = ft.t[base];
        if (!out[k] || !esNum(num)) return;
        if (!esNum(den)) { out[k].nowMotivo = ft.m[base] || 'sin dato'; return; }
        if (den <= 0) { out[k].ns++; out[k].nowMotivo = 'n/s'; return; }
        out[k].s.push([d, num / den]); out[k].nowMotivo = null;
      };
      if (conAcc) { mult('ps', cap, 'ing'); mult('pebit', cap, 'ebit'); mult('pocf', cap, 'cfo'); mult('pf', cap, 'fcf'); }
      if (conAcc && esNum(ft.deuda) && esNum(ft.caja)) { const ev = cap + ft.deuda - ft.caja; mult('ev', ev, 'ebitda'); mult('evs', ev, 'ing'); }
    }
    return out;
  }

  // ey / fy: la inversa del P/E / P/FCF día por día, en %. Los días excluidos del origen quedan excluidos (mismo `ns`).
  function inversa(k, origen) {
    const r = nuevaSerie(k);
    r.s = origen.s.map(p => [p[0], 100 / p[1]]); r.ns = origen.ns; r.nowMotivo = origen.nowMotivo;
    return r;
  }

  function cerrar(r, sinDatos) {
    if (r.na || r.pend) return r;
    r.desde = r.s.length ? r.s[0][0] : null;
    // `now` = el múltiplo del ÚLTIMO cierre del precio. Si ese día no tiene (n/s, sin TTM, sin datos) → null + `nowMotivo`; nunca el último valor viejo.
    if (r.nowMotivo == null && r.s.length) { r.now = r.s[r.s.length - 1][1]; delete r.nowMotivo; }
    else { r.now = null; r.nowMotivo = r.nowMotivo || 'sin dato'; }
    if (!r.s.length) r.na = r.ns > 0 ? 'no significativo (n/s) en todo el período: la ganancia es ≤ 0' : (sinDatos || 'sin datos suficientes');
    return r;
  }

  /** Todos los múltiplos de una empresa: diarios (Yahoo/SEC + precio) más el adelantado (Stock Analysis) y el PEG. */
  function seriesMultiplos({ precio, historia, mercado, peSa, emp, manual } = {}) {
    const ticker = (emp && emp.ticker) || (mercado && mercado.ticker) || (precio && precio.ticker) || null;
    const banco = !!(emp && emp.financiera);
    const m = mercado || {};
    const monedaMal = typeof m.moneda === 'string' && typeof m.moneda_financiera === 'string' && m.moneda !== m.moneda_financiera
      ? 'no comparable: ganancias en ' + m.moneda_financiera + ', precio en ' + m.moneda : null;
    const res = {};

    const base = ['pe', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs'];
    const d = diarios(precio, historia, base.filter(k => !(banco && APAGADOS_BANCO.includes(k))));
    for (const k of base) res[k] = d[k] ? cerrar(d[k]) : apagada(k, MSG_BANCO);
    res.ey = inversa('ey', res.pe);
    res.fy = banco ? apagada('fy', MSG_BANCO) : inversa('fy', res.pf);
    cerrar(res.ey); if (!banco) cerrar(res.fy);
    if (monedaMal) for (const k of ['pe', 'ps', 'pebit', 'pocf', 'pf', 'ev', 'evs', 'ey', 'fy']) if (!banco || !APAGADOS_BANCO.includes(k)) res[k] = apagada(k, monedaMal);

    // P/E adelantado: solo Stock Analysis, trimestral. Nunca `mercado.pe_forward_ntm` (Yahoo).
    const sa = peSa && peSa.empresas && ticker ? peSa.empresas[ticker] : null;
    const saSerie = sa ? (Array.isArray(sa.serie_completa) && sa.serie_completa.length ? sa.serie_completa : Array.isArray(sa.serie) ? sa.serie : null) : null;
    if (saSerie) {
      const s = saSerie.filter(p => Array.isArray(p) && esNum(p[1])).map(p => [p[0], p[1]]);
      res.pef = nuevaSerie('pef', { s, now: esNum(sa.actual) ? sa.actual : (s.length ? s[s.length - 1][1] : null), frecuencia: 'trimestral', desde: s.length ? s[0][0] : null });
    } else res.pef = nuevaSerie('pef', { frecuencia: 'trimestral', pend: 'P/E adelantado: sin datos de la fuente semanal' });

    // PEG: hoy = P/E adelantado ÷ crecimiento esperado a 2 años (en puntos). Sin historia: necesita consenso histórico.
    const cagr = m.eps_cagr_2a && m.eps_cagr_2a.valor, actual = sa && sa.actual;
    const peg = nuevaSerie('peg', { frecuencia: 'trimestral', pend: 'la historia del PEG necesita consenso histórico' });
    if (esNum(actual) && actual > 0 && esNum(cagr) && cagr > 0) peg.now = actual / (cagr * 100);
    else peg.na = esNum(actual) ? 'crecimiento esperado ≤ 0' : 'sin P/E adelantado de la fuente semanal';
    res.peg = peg;

    const ordenado = {}; ORDEN.forEach(k => { ordenado[k] = res[k]; });
    return ordenado;
  }

  const API = { ttmVigente, seriesMultiplos, BASE, ORDEN, APAGADOS_BANCO, PE_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RadarValuacion = API;
})(typeof window !== 'undefined' ? window : globalThis);
