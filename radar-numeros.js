'use strict';
// ════════════════════════════════════════════════════════════════════════
// RADAR — SERIES DE «NÚMEROS» (cálculo PURO: sin DOM, sin red, sin `S`). Lo carga el navegador (window.RadarNumeros) y los tests de Node.
// specs/radar-a-v3.md §4 y §5. Este archivo trae Resultados y Flujo de caja (ticket C5a); Balance, Ratios, «Lo esencial» y el Sankey se agregan en otros tickets
// sobre el mismo catálogo (CATALOGO) y las mismas firmas.
//   serie(historia, id, per, ctx) → { id, labs, vals[subserie][período], meta[{t,c,fin}], names, unidad, fuente, per, pend?, na?, desde? }
//   kStats(serieVista, catalogo)  → { ult, vsAnt, cagr, total, txtDelta, sentido }
// Reglas que no se negocian (las mismas de radar-vista.js): un faltante es null, nunca un cero; nada se estima ni se interpola; una razón en 12 meses o anual es
// SUMA del numerador ÷ SUMA del denominador (nunca el promedio de las razones trimestrales); un período con algún trimestre sin dato en lo que suma es null.
// Unidades de salida: montos y acciones en la unidad CRUDA de la fuente (el formato «miles de millones» / «millones» lo aplica la vista); `%` en puntos (12,3 = 12,3%);
// `x` en veces; `u` moneda por acción. Los ejercicios son años calendario (la historia no trae el cierre fiscal): el año en curso incompleto no entra.
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const esNum = v => typeof v === 'number' && isFinite(v);
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const ISO = /^\d{4}-\d{2}-\d{2}/;

  // ── Calendario de trimestres: un número entero por trimestre calendario (año × 4 + 0..3), así «hace un año» = −4 y los huecos se ven ──
  const qnDe = fin => +fin.slice(0, 4) * 4 + Math.floor((+fin.slice(5, 7) - 1) / 3);
  const anioDe = qn => Math.floor(qn / 4);
  const triDe = qn => (qn % 4) + 1;
  const finDe = qn => new Date(Date.UTC(anioDe(qn), triDe(qn) * 3, 0)).toISOString().slice(0, 10);
  const fechaLarga = iso => +iso.slice(8, 10) + ' ' + MESES[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4);
  const rotuloQ = qn => triDe(qn) + 'T ' + String(anioDe(qn)).slice(2);

  // ── Períodos ──
  const OBJETIVO = { q: 13, a: 5, ttm: 10 };   // MQ view(): últimos 13 trimestres · 5 ejercicios · 10 ventanas de 12 meses
  function periodos(per, minQ, maxQ) {
    const P = [];
    if (per === 'q') {
      for (let qn = minQ; qn <= maxQ; qn++) P.push({ qs: [qn], lab: rotuloQ(qn), t: `Trimestre ${triDe(qn)} del año fiscal ${anioDe(qn)}`, fin: finDe(qn) });
    } else if (per === 'ttm') {
      for (let qn = minQ + 3; qn <= maxQ; qn++) P.push({ qs: [qn - 3, qn - 2, qn - 1, qn], lab: '12M ' + rotuloQ(qn), t: '12 meses al ' + rotuloQ(qn), fin: finDe(qn) });
    } else {
      for (let y = anioDe(minQ); y <= anioDe(maxQ); y++) {
        if (y * 4 < minQ || y * 4 + 3 > maxQ) continue;   // solo ejercicios con sus 4 trimestres dentro de la historia
        P.push({ qs: [y * 4, y * 4 + 1, y * 4 + 2, y * 4 + 3], lab: String(y), t: 'Ejercicio ' + y, fin: finDe(y * 4 + 3) });
      }
    }
    return P;
  }

  // ── Constructores de fórmulas: cada uno devuelve (qs, X) → número | null; X = { fila(qn), kpi(qn, id) } ──
  const dato = (fn, qn, X) => { const v = fn(X.fila(qn), qn, X); return esNum(v) ? v : null; };
  const S = fn => (qs, X) => { let t = 0; for (const qn of qs) { const v = dato(fn, qn, X); if (v === null) return null; t += v; } return t; };   // suma del flujo
  const L = fn => (qs, X) => dato(fn, qs[qs.length - 1], X);                                                                                    // último saldo
  // Razón de sumas. k = escala (100 → puntos), menos1 = razón − 1, denPos = el denominador debe ser > 0 (si no, n/s = null).
  const R = (num, den, o = {}) => (qs, X) => {
    const n = S(num)(qs, X), d = S(den)(qs, X);
    if (n === null || d === null || (o.denPos ? d <= 0 : d === 0)) return null;
    return (n / d - (o.menos1 ? 1 : 0)) * (o.k === undefined ? 100 : o.k);
  };
  // Crecimiento contra el mismo período del año anterior (−4 trimestres): base ≤ 0 o faltante → null.
  const Y = fn => (qs, X) => { const a = S(fn)(qs, X), b = S(fn)(qs.map(q => q - 4), X); return a === null || b === null || b <= 0 ? null : (a / b - 1) * 100; };

  // ── Campos del trimestre (nombres de historia.js) ──
  const g = c => f => (f ? f[c] : null);
  const ing = g('ingresos');
  const costo = g('costo_ventas');
  const bruta = f => (f && esNum(f.ingresos) && esNum(f.costo_ventas) ? f.ingresos - f.costo_ventas : null);
  const fcf = f => (f ? (esNum(f.fcf) ? f.fcf : esNum(f.cfo) && esNum(f.capex) ? f.cfo - f.capex : null) : null);
  const epsAj = (f, qn, X) => (f ? X.kpi(qn, 'eps_ajustado') : null);
  const crecMcKpi = (f, qn, X) => (f ? X.kpi(qn, 'crecimiento_de_ingresos_a_moneda_constante') : null);

  // ── Catálogo (§5, solo Resultados y Flujo de caja). calc: (qs, X) → valor del período. multi: subseries. ──
  // solo: 'q' → solo existe por trimestre · banco: 'na' → no aplica a bancos · kpi: id del comunicado que exige (sin él, pendiente) · fuenteExtra: se agrega a la fuente.
  const DEFS = [
    { id: 'ven', nombre: 'Ventas', unidad: 'B', sub: ['ese', 'res'], agr: 's', bueno: 1, calc: S(ing) },
    { id: 'crec', nombre: 'Crecimiento de ingresos a/a', unidad: '%', sub: ['ese', 'res'], agr: 'r', bueno: 1, calc: Y(ing) },
    { id: 'crecq', nombre: 'Crecimiento trimestral (t/t)', unidad: '%', sub: ['res'], agr: 'r', bueno: 1, solo: 'q', calc: (qs, X) => { const a = dato(ing, qs[0], X), b = dato(ing, qs[0] - 1, X); return a === null || b === null || b <= 0 ? null : (a / b - 1) * 100; } },
    { id: 'crecmc', nombre: 'Crecimiento a moneda constante', unidad: '%', sub: ['res'], agr: '—', bueno: 1, solo: 'q', kpi: 'crecimiento_de_ingresos_a_moneda_constante', pendKpi: 'sin crecimiento a moneda constante en los comunicados', fuenteExtra: 'comunicados de resultados', calc: L(crecMcKpi) },
    { id: 'ub', nombre: 'Utilidad bruta', unidad: 'B', sub: ['res'], agr: 's', bueno: 1, banco: 'na', calc: S(bruta) },
    { id: 'mb', nombre: 'Margen bruto', unidad: '%', sub: ['ese', 'res'], agr: 'r', bueno: 1, banco: 'na', calc: R(bruta, ing) },
    { id: 'mop', nombre: 'Margen operativo', unidad: '%', sub: ['ese', 'res'], agr: 'r', bueno: 1, calc: R(g('utilidad_operativa'), ing) },
    { id: 'mn', nombre: 'Margen neto', unidad: '%', sub: ['res'], agr: 'r', bueno: 1, calc: R(g('utilidad_neta'), ing) },
    { id: 'mfcf', nombre: 'Margen de caja libre', unidad: '%', sub: ['ese', 'cf'], agr: 'r', bueno: 1, calc: R(fcf, ing) },
    { id: 'ni', nombre: 'Utilidad neta', unidad: 'B', sub: ['res'], agr: 's', bueno: 1, calc: S(g('utilidad_neta')) },
    { id: 'eps', nombre: 'Ganancia por acción: contable vs ajustada', unidad: 'u', sub: ['res'], agr: 's', bueno: 1, fuenteExtra: 'comunicados de resultados (EPS ajustada)',
      multi: [{ nombre: 'Ajustada', calc: S(epsAj), kpi: 'eps_ajustado' }, { nombre: 'Contable (GAAP)', calc: S(g('eps_diluido')) }] },
    { id: 'gap', nombre: 'Brecha contable vs ajustada', unidad: '%', sub: ['res'], agr: 'r', bueno: -1, kpi: 'eps_ajustado', pendKpi: 'sin EPS ajustado en los comunicados', fuenteExtra: 'comunicados de resultados',
      calc: R(epsAj, g('eps_diluido'), { menos1: true, denPos: true }) },
    { id: 'sbc', nombre: 'Pago en acciones (% de ingresos)', unidad: '%', sub: ['res', 'cf'], agr: 'r', bueno: -1, calc: R(g('sbc'), ing) },
    { id: 'ocf', nombre: 'Flujo operativo', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1, calc: S(g('cfo')) },
    { id: 'capex', nombre: 'Inversión en activos (capex)', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1, calc: S(f => (f && esNum(f.capex) ? 0 - f.capex : null)) },   // negativo: sale plata
    { id: 'fcf', nombre: 'Caja libre (FCF)', unidad: 'B', sub: ['ese', 'cf'], agr: 's', bueno: 1, calc: S(fcf) },
    { id: 'capocf', nombre: 'Capex / flujo operativo', unidad: '%', sub: ['cf'], agr: 'r', bueno: -1, calc: R(g('capex'), g('cfo')) },
    { id: 'capv', nombre: 'Capex / ingresos', unidad: '%', sub: ['cf'], agr: 'r', bueno: -1, calc: R(g('capex'), ing) },
    { id: 'fcfni', nombre: 'Caja libre / utilidad neta', unidad: 'x', sub: ['cf'], agr: 'r', bueno: 1, calc: R(fcf, g('utilidad_neta'), { denPos: true, k: 1 }) },
    { id: 'fcfsbc', nombre: 'Caja libre neta de pago en acciones', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1, calc: S(f => (f && esNum(fcf(f)) && esNum(f.sbc) ? fcf(f) - f.sbc : null)) },
    { id: 'dnac', nombre: 'Depreciación vs capex', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1,
      multi: [{ nombre: 'Capex', calc: S(g('capex')) }, { nombre: 'Depreciación', calc: S(g('da')) }] },
    { id: 'rec', nombre: 'Recompras de acciones', unidad: 'B', sub: ['cf', 'cap'], agr: 's', bueno: 1, calc: S(g('recompras')) },
    { id: 'div', nombre: 'Dividendos pagados', unidad: 'B', sub: ['cf', 'cap'], agr: 's', bueno: 1, calc: S(g('dividendos')) },
    { id: 'acc', nombre: 'Acciones (promedio diluido)', unidad: 'n', sub: ['cf', 'cap'], agr: 'l', bueno: -1, fuenteExtra: 'promedio diluido del trimestre', calc: L(g('acciones_diluidas')) },
  ];
  const CATALOGO = {};
  DEFS.forEach(d => { CATALOGO[d.id] = { id: d.id, nombre: d.nombre, unidad: d.unidad, sub: d.sub.slice(), agr: d.agr, bueno: d.bueno, banco: d.banco || null, solo: d.solo || null }; });

  // ── Entradas ──
  // historia = historia-<T>.json (o directamente su lista de trimestres). Ordenada por cierre, sin duplicados, solo filas con fecha válida.
  function trimestresDe(historia) {
    const lista = Array.isArray(historia) ? historia : historia && Array.isArray(historia.trimestres) ? historia.trimestres : [];
    const por = new Map();
    for (const f of lista) if (f && typeof f.fin === 'string' && ISO.test(f.fin)) por.set(qnDe(f.fin), f);
    return por;
  }
  // kpis-<T>.json → Map(trimestre calendario → { kpi_id: valor })
  function kpisPorQ(kpis) {
    const m = new Map(), t = kpis && kpis.trimestres && typeof kpis.trimestres === 'object' ? kpis.trimestres : {};
    for (const clave of Object.keys(t)) {
      const q = t[clave], fin = q && (q.fecha_fin || (/^\d{4}-Q[1-4]$/.test(clave) ? finDe(+clave.slice(0, 4) * 4 + (+clave[6] - 1)) : null));
      if (!fin || !ISO.test(fin) || !q.kpis) continue;
      const o = {};
      for (const id of Object.keys(q.kpis)) { const k = q.kpis[id], v = k && typeof k === 'object' ? k.valor : k; if (esNum(v)) o[id] = v; }
      m.set(qnDe(fin), o);
    }
    return m;
  }
  const FUENTES = { sec: 'SEC (presentaciones oficiales de la empresa)', yahoo: 'Yahoo Finance', 'sec+yahoo': 'SEC y Yahoo Finance' };

  function vacia(id, per, def, pend, extra) {
    const names = def ? (def.multi ? def.multi.map(m => m.nombre) : [def.nombre]) : [];
    return Object.assign({ id, labs: [], vals: (names.length ? names : [0]).map(() => []), meta: [], names, unidad: def ? def.unidad : null, fuente: '', per, pend }, extra || {});
  }

  function serie(historia, id, per, ctx) {
    ctx = ctx || {};
    const def = DEFS.find(d => d.id === id);
    if (!def) return vacia(id, per, null, 'indicador no disponible todavía');
    if (!OBJETIVO[per]) return vacia(id, per, def, 'periodicidad no válida (q, a o ttm)');
    const filas = trimestresDe(historia);
    if (!filas.size) return vacia(id, per, def, 'sin datos todavía');
    const qns = [...filas.keys()], minQ = Math.min(...qns), maxQ = Math.max(...qns);
    // Banco: lo dice la config; sin config se reconoce porque ninguna fila trae costo de ventas.
    const banco = ctx.emp && typeof ctx.emp.financiera === 'boolean' ? ctx.emp.financiera : ![...filas.values()].some(f => esNum(f.costo_ventas));
    if (def.banco === 'na' && banco) return vacia(id, per, def, 'no aplica a bancos', { na: true });
    if (def.solo && def.solo !== per) return vacia(id, per, def, 'solo se mide por trimestre');
    const kq = kpisPorQ(ctx.kpis);
    const hayKpi = k => [...kq.values()].some(o => esNum(o[k]));
    if (def.kpi && !hayKpi(def.kpi)) return vacia(id, per, def, def.pendKpi);
    const X = { fila: qn => filas.get(qn) || null, kpi: (qn, k) => (kq.get(qn) && esNum(kq.get(qn)[k]) ? kq.get(qn)[k] : null) };

    const todos = periodos(per, minQ, maxQ);
    if (!todos.length) return vacia(id, per, def, per === 'a' ? 'sin un ejercicio completo todavía' : 'menos de 12 meses de datos');
    const P = todos.slice(-OBJETIVO[per]);
    // Subseries: multi = varias; «sin ajustada → solo contable».
    const subs = (def.multi ? def.multi.filter(m => !m.kpi || hayKpi(m.kpi)) : [{ nombre: def.nombre, calc: def.calc }]);
    const vals = subs.map(s => P.map(p => s.calc(p.qs, X)));
    const fuenteBase = FUENTES[historia && historia.fuente_trimestres] || 'Estados trimestrales de la empresa';
    const out = {
      id, labs: P.map(p => p.lab), vals, meta: P.map(p => ({ t: p.t, c: fechaLarga(p.fin), fin: p.fin })), names: subs.map(s => s.nombre),
      unidad: def.unidad, fuente: fuenteBase + (def.fuenteExtra ? ' · ' + def.fuenteExtra : ''), per,
    };
    if (P.length < OBJETIVO[per]) out.desde = P[0].lab;
    return out;
  }

  // ── kStats (MQ kStats/dTxt/dCls, 1731-1735) ──
  const ABSOLUTAS = new Set(['%', 'x', 'pp']);   // delta en puntos / veces; el resto, en % relativo
  function perDe(sv) { if (sv.per) return sv.per; const l = sv.labs && sv.labs[0] || ''; return /^12M/.test(l) ? 'ttm' : /^\d{4}$/.test(l) ? 'a' : 'q'; }
  const signoTxt = (x, d) => { const r = Math.round(Math.abs(x) * Math.pow(10, d)) / Math.pow(10, d), s = r === 0 ? '' : x > 0 ? '+' : '−'; return s + Math.abs(x).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  const SIN_COMPARABLE = 'sin dato comparable';
  function kStats(sv, catalogo) {
    const vacio = { ult: null, vsAnt: null, cagr: null, total: null, txtDelta: SIN_COMPARABLE, sentido: 'fl' };
    if (!sv || !Array.isArray(sv.vals) || !sv.vals[0] || !sv.vals[0].length) return vacio;
    // catalogo = la entrada del indicador, o el mapa por id (CATALOGO); sin nada, se usa el de la propia serie.
    const cat = (catalogo && catalogo.unidad !== undefined ? catalogo : catalogo && catalogo[sv.id]) || CATALOGO[sv.id] || {};
    const unidad = cat.unidad || sv.unidad, bueno = cat.bueno === -1 ? -1 : 1, s = sv.vals[0], n = s.length, per = perDe(sv), abs = ABSOLUTAS.has(unidad);
    const v = esNum(s[n - 1]) ? s[n - 1] : null;
    const iAnt = per === 'a' ? n - 2 : n - 5;   // mismo período del año anterior
    const pv = iAnt >= 0 && esNum(s[iAnt]) ? s[iAnt] : null;
    const i0 = s.findIndex(esNum), v0 = i0 >= 0 ? s[i0] : null;
    // Diferencia (puntos / veces) o variación relativa con el signo de la base (MQ): base 0 o faltante → null.
    const delta = (a, b) => (a === null || b === null ? null : abs ? a - b : Math.abs(b) > 1e-6 ? (a / b - 1) * 100 * (b < 0 ? -1 : 1) : null);
    const vsAnt = delta(v, pv), total = i0 >= 0 && i0 < n - 1 ? delta(v, v0) : null;
    const anios = (n - 1 - i0) / (per === 'a' ? 1 : 4);
    const cagr = !abs && v !== null && v0 !== null && v0 > 0 && v > 0 && anios > 0 ? (Math.pow(v / v0, 1 / anios) - 1) * 100 : null;
    const txtDelta = vsAnt === null ? SIN_COMPARABLE : abs ? signoTxt(vsAnt, unidad === 'x' ? 2 : 1) + (unidad === 'x' ? 'x' : ' pts') : signoTxt(vsAnt, 1) + '%';
    const sentido = vsAnt === null ? 'fl' : vsAnt * bueno > 0 ? 'up' : vsAnt * bueno < 0 ? 'dn' : 'fl';
    return { ult: v, vsAnt, cagr, total, txtDelta, sentido };
  }

  const API = { serie, kStats, CATALOGO };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RadarNumeros = API;
})(typeof window !== 'undefined' ? window : globalThis);
