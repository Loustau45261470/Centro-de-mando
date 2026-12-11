'use strict';
// ════════════════════════════════════════════════════════════════════════
// RADAR — SERIES DE «NÚMEROS» (cálculo PURO: sin DOM, sin red, sin `S`). Lo carga el navegador (window.RadarNumeros) y los tests de Node.
// specs/radar-a-v3.md §4 y §5. Este archivo trae Resultados y Flujo de caja (C5a), Balance, Ratios y «Lo esencial» (C5b) y el Sankey «Ingresos y gastos» (C4)
// sobre el mismo catálogo (CATALOGO) y las mismas firmas.
//   serie(historia, id, per, ctx) → { id, labs, vals[subserie][período], meta[{t,c,fin}], names, unidad, fuente, per, pend?, na?, desde? }
//   kStats(serieVista, catalogo)  → { ult, vsAnt, cagr, total, txtDelta, sentido }
//   flujo(historia, anio|'ttm', ctx) → { anios[3], total, banco, nodos, flujos[{s,t,v,usd,pusd,g,gTxt,hist[3],k,nombre,que,porQue}], segmentos:null, fuente, rotulo, pend?, desde? }
//   esencial(historia, ctx)       → [{ id, nombre, unidad, barras[5], rot[5], ult, frase, pend? }]   5 ventanas de 12 meses (n−16, −12, −8, −4, n); barras[4] = último valor de serie(…,'ttm')
// Reglas que no se negocian (las mismas de radar-vista.js): un faltante es null, nunca un cero; nada se estima ni se interpola; una razón en 12 meses o anual es
// SUMA del numerador ÷ SUMA del denominador (nunca el promedio de las razones trimestrales); un período con algún trimestre sin dato en lo que suma es null.
// Una razón con denominador ≤ 0 (o faltante) es «n/s» = null, nunca un porcentaje sin sentido. Unidades de salida: montos y acciones en la unidad CRUDA de la fuente
// (el formato «miles de millones» / «millones» lo aplica la vista); `%` en puntos (12,3 = 12,3%); `x` en veces; `d` en días; `u` moneda por acción.
// Los años son AÑOS CALENDARIO (1T–4T): la historia (historia.js) no trae el cierre fiscal de la empresa. El año en curso incompleto no entra.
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
      for (let qn = minQ; qn <= maxQ; qn++) P.push({ qs: [qn], lab: rotuloQ(qn), t: `Trimestre ${triDe(qn)} del año calendario ${anioDe(qn)}`, fin: finDe(qn) });
    } else if (per === 'ttm') {
      for (let qn = minQ + 3; qn <= maxQ; qn++) P.push({ qs: [qn - 3, qn - 2, qn - 1, qn], lab: '12M ' + rotuloQ(qn), t: '12 meses al ' + rotuloQ(qn), fin: finDe(qn) });
    } else {
      for (let y = anioDe(minQ); y <= anioDe(maxQ); y++) {
        if (y * 4 < minQ || y * 4 + 3 > maxQ) continue;   // solo años con sus 4 trimestres dentro de la historia
        P.push({ qs: [y * 4, y * 4 + 1, y * 4 + 2, y * 4 + 3], lab: String(y), t: 'Año calendario ' + y, fin: finDe(y * 4 + 3) });
      }
    }
    return P;
  }

  // ── Constructores de fórmulas: cada uno devuelve (qs, X) → número | null; X = { fila(qn), kpi(qn, id) } ──
  const dato = (fn, qn, X) => { const v = fn(X.fila(qn), qn, X); return esNum(v) ? v : null; };
  const S = fn => (qs, X) => { let t = 0; for (const qn of qs) { const v = dato(fn, qn, X); if (v === null) return null; t += v; } return t; };   // suma del flujo
  const L = fn => (qs, X) => dato(fn, qs[qs.length - 1], X);                                                                                    // último saldo
  // Razón de sumas. k = escala (100 → puntos), menos1 = razón − 1. El denominador debe ser > 0: con 0, negativo o faltante es n/s = null.
  const R = (num, den, o = {}) => (qs, X) => {
    const n = S(num)(qs, X), d = S(den)(qs, X);
    if (n === null || d === null || d <= 0) return null;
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

  // ── Balance y Ratios (§4.5): las MISMAS fórmulas de radar-vista.js (roicInfo, cicloInfo, rotación, cobertura, deuda neta / EBITDA), en puntos/veces/días ──
  // Todo se mide sobre la ventana de 12 meses que TERMINA en el último trimestre del período (trimestral: los 4 que terminan ahí; 12 meses y anual: el propio período).
  const W = qs => { const e = qs[qs.length - 1]; return [e - 3, e - 2, e - 1, e]; };
  const T4 = fn => (qs, X) => S(fn)(W(qs), X);                                  // suma de los 12 meses
  const prom = fn => (qs, X) => { const e = qs[qs.length - 1], a = dato(fn, e, X), b = dato(fn, e - 4, X); return a === null || b === null ? null : (a + b) / 2; };   // saldo promedio (hoy y hace un año)
  const capInv = f => (f ? (esNum(f.capital_invertido) ? f.capital_invertido : esNum(f.deuda) && esNum(f.patrimonio) ? f.deuda + f.patrimonio : null) : null);
  const deudaN = f => (f && esNum(f.deuda) && esNum(f.caja) ? f.deuda - f.caja : null);
  const ebitdaQ = f => (f && esNum(f.utilidad_operativa) && esNum(f.da) ? f.utilidad_operativa + f.da : null);
  const ultDato = (fn, qs, X) => dato(fn, qs[qs.length - 1], X);
  // ROIC = NOPAT 12 meses ÷ capital invertido promedio; NOPAT = EBIT 12 meses × (1 − tasa efectiva); tasa = impuestos ÷ utilidad antes de impuestos (0%–50%, si no n/s).
  const roicV = (qs, X) => {
    const w = W(qs), ebit = S(g('utilidad_operativa'))(w, X), imp = S(g('impuestos'))(w, X), aai = S(g('utilidad_antes_impuestos'))(w, X);
    if (ebit === null || imp === null || aai === null || aai <= 0) return null;
    const t = imp / aai; if (t < 0 || t > 0.5) return null;
    const cap = prom(capInv)(qs, X); if (cap === null || cap <= 0) return null;
    return ebit * (1 - t) / cap * 100;
  };
  // Ciclo de conversión de caja = DSO + DIO − DPO (saldo del trimestre ÷ flujo de 12 meses × 365); sin inventario: DSO − DPO.
  const cccV = (qs, X) => {
    const w = W(qs), ing12 = S(ing)(w, X), cv = S(costo)(w, X), r = X.fila(qs[qs.length - 1]);
    if (ing12 === null || ing12 <= 0 || cv === null || cv <= 0 || !r || !esNum(r.cxc) || !esNum(r.cxp)) return null;
    const dso = r.cxc / ing12 * 365, dpo = r.cxp / cv * 365, dio = esNum(r.inventario) ? r.inventario / cv * 365 : 0;
    return dso + dio - dpo;
  };
  const cociente = (num, den) => (num === null || den === null || den <= 0 ? null : num / den);   // denominador ≤ 0 o faltante → n/s
  const dneV = (qs, X) => { const d = ultDato(deudaN, qs, X), e = T4(ebitdaQ)(qs, X); return d === null ? null : cociente(d, e); };
  const cobV = (qs, X) => cociente(T4(g('utilidad_operativa'))(qs, X), T4(g('intereses'))(qs, X));
  const roeV = (qs, X) => { const n = T4(g('utilidad_neta'))(qs, X), p = prom(g('patrimonio'))(qs, X), r = cociente(n, p); return r === null ? null : r * 100; };
  const rotV = (qs, X) => cociente(T4(ing)(qs, X), prom(g('activos_totales'))(qs, X));
  // Margen incremental = Δ resultado operativo ÷ Δ ingresos contra el mismo período del año anterior; Δ ingresos ≤ 0 → n/s.
  const mincV = (qs, X) => {
    const o = S(g('utilidad_operativa')), i = S(ing), q4 = qs.map(q => q - 4);
    const a = o(qs, X), b = o(q4, X), c = i(qs, X), d = i(q4, X);
    if (a === null || b === null || c === null || d === null) return null;
    const r = cociente(a - b, c - d); return r === null ? null : r * 100;
  };
  // Gastos operativos = ingresos − costo de ventas − resultado operativo (banco: ingresos − resultado operativo).
  const gastosOp = (f, qn, X) => (f && esNum(f.ingresos) && esNum(f.utilidad_operativa) ? (X.banco ? f.ingresos - f.utilidad_operativa : esNum(f.costo_ventas) ? f.ingresos - f.costo_ventas - f.utilidad_operativa : null) : null);
  const waccV = (qs, X) => X.wacc;

  // ── Catálogo (§5). calc: (qs, X) → valor del período. multi: subseries. ──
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
      calc: R(epsAj, g('eps_diluido'), { menos1: true }) },
    { id: 'sbc', nombre: 'Pago en acciones (% de ingresos)', unidad: '%', sub: ['res', 'cf'], agr: 'r', bueno: -1, calc: R(g('sbc'), ing) },
    { id: 'ocf', nombre: 'Flujo operativo', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1, calc: S(g('cfo')) },
    { id: 'capex', nombre: 'Inversión en activos (capex)', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1, calc: S(f => (f && esNum(f.capex) ? 0 - f.capex : null)) },   // negativo: sale plata
    { id: 'fcf', nombre: 'Caja libre (FCF)', unidad: 'B', sub: ['ese', 'cf'], agr: 's', bueno: 1, calc: S(fcf) },
    { id: 'capocf', nombre: 'Capex / flujo operativo', unidad: '%', sub: ['cf'], agr: 'r', bueno: -1, calc: R(g('capex'), g('cfo')) },
    { id: 'capv', nombre: 'Capex / ingresos', unidad: '%', sub: ['cf'], agr: 'r', bueno: -1, calc: R(g('capex'), ing) },
    { id: 'fcfni', nombre: 'Caja libre / utilidad neta', unidad: 'x', sub: ['cf'], agr: 'r', bueno: 1, calc: R(fcf, g('utilidad_neta'), { k: 1 }) },
    { id: 'fcfsbc', nombre: 'Caja libre neta de pago en acciones', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1, calc: S(f => (f && esNum(fcf(f)) && esNum(f.sbc) ? fcf(f) - f.sbc : null)) },
    { id: 'dnac', nombre: 'Depreciación vs capex', unidad: 'B', sub: ['cf'], agr: 's', bueno: 1,
      multi: [{ nombre: 'Capex', calc: S(g('capex')) }, { nombre: 'Depreciación', calc: S(g('da')) }] },
    { id: 'rec', nombre: 'Recompras de acciones', unidad: 'B', sub: ['cf', 'cap'], agr: 's', bueno: 1, calc: S(g('recompras')) },
    { id: 'div', nombre: 'Dividendos pagados', unidad: 'B', sub: ['cf', 'cap'], agr: 's', bueno: 1, calc: S(g('dividendos')) },
    { id: 'acc', nombre: 'Acciones (promedio diluido)', unidad: 'n', sub: ['cf', 'cap'], agr: 'l', bueno: -1, fuenteExtra: 'promedio diluido del trimestre', calc: L(g('acciones_diluidas')) },
    // ── Balance (saldos al cierre del período; razones sobre los 12 meses que terminan ahí) ──
    { id: 'act', nombre: 'Activos totales', unidad: 'B', sub: ['bal'], agr: 'l', bueno: 1, calc: L(g('activos_totales')) },
    { id: 'pat', nombre: 'Patrimonio', unidad: 'B', sub: ['bal'], agr: 'l', bueno: 1, calc: L(g('patrimonio')) },
    { id: 'dn', nombre: 'Deuda neta', unidad: 'B', sub: ['ese', 'bal'], agr: 'l', bueno: -1, banco: 'na', calc: L(deudaN) },   // negativo = caja neta
    { id: 'dne', nombre: 'Deuda neta / EBITDA', unidad: 'x', sub: ['ese', 'bal', 'rat'], agr: 'l', bueno: -1, banco: 'na', calc: dneV },
    { id: 'cob', nombre: 'Cobertura de intereses', unidad: 'x', sub: ['bal'], agr: 'r', bueno: 1, banco: 'na', calc: cobV },
    { id: 'liq', nombre: 'Liquidez (caja + inversiones de corto plazo)', unidad: 'B', sub: ['bal'], agr: 'l', bueno: 1, calc: L(g('caja')) },
    // ── Ratios ──
    { id: 'roe', nombre: 'Retorno sobre el patrimonio (ROE)', unidad: '%', sub: ['rat'], agr: 'r', bueno: 1, calc: roeV },
    { id: 'roic', nombre: 'Retorno sobre el capital (ROIC)', unidad: '%', sub: ['ese', 'rat'], agr: 'r', bueno: 1, banco: 'na', calc: roicV },
    { id: 'roicw', nombre: 'ROIC vs costo del capital (WACC)', unidad: '%', sub: ['rat'], agr: 'r', bueno: 1, banco: 'na', req: 'wacc', pendReq: 'sin WACC cargado en radar-manual.json',
      multi: [{ nombre: 'ROIC', calc: roicV }, { nombre: 'WACC', calc: waccV }] },
    { id: 'minc', nombre: 'Margen incremental', unidad: '%', sub: ['rat'], agr: 'r', bueno: 1, calc: mincV },
    { id: 'apal', nombre: 'Gastos vs ingresos (crecimiento a/a)', unidad: '%', sub: ['rat'], agr: 'r', bueno: 1,
      multi: [{ nombre: 'Ingresos', calc: Y(ing) }, { nombre: 'Gastos operativos', calc: Y(gastosOp) }] },
    { id: 'rot', nombre: 'Rotación de activos', unidad: 'x', sub: ['rat'], agr: 'r', bueno: 1, calc: rotV },
    { id: 'ccc', nombre: 'Ciclo de conversión de caja', unidad: 'd', sub: ['rat'], agr: 'r', bueno: -1, banco: 'na', calc: cccV },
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

  // Banco: lo dice la config; sin config se reconoce porque ninguna fila trae costo de ventas.
  const esBanco = (filas, ctx) => (ctx.emp && typeof ctx.emp.financiera === 'boolean' ? ctx.emp.financiera : ![...filas.values()].some(f => esNum(f.costo_ventas)));
  // WACC de la empresa (constante, cargado a mano): radar-manual.json → empresas[T].wacc.valor (fracción) → puntos. Sin él, null.
  function waccDe(ctx) {
    const m = ctx.manual && ctx.manual.empresas && ctx.emp ? ctx.manual.empresas[ctx.emp.ticker] : null, w = m && m.wacc;
    return w && esNum(w.valor) ? { v: w.valor * 100, fecha: typeof w.fecha_dato === 'string' && ISO.test(w.fecha_dato) ? w.fecha_dato : null } : null;
  }

  // Todo lo que serie() y esencial() comparten: definición, trimestres, contexto de cálculo. Devuelve { out } (serie vacía con su motivo) o { def, X, minQ, maxQ, hayKpi }.
  function preparar(historia, id, per, ctx) {
    ctx = ctx || {};
    const def = DEFS.find(d => d.id === id);
    if (!def) return { out: vacia(id, per, null, 'indicador no disponible todavía') };
    if (!OBJETIVO[per]) return { out: vacia(id, per, def, 'periodicidad no válida (q, a o ttm)') };
    const filas = trimestresDe(historia);
    if (!filas.size) return { out: vacia(id, per, def, 'sin datos todavía') };
    const qns = [...filas.keys()], minQ = Math.min(...qns), maxQ = Math.max(...qns);
    const banco = esBanco(filas, ctx);
    if (def.banco === 'na' && banco) return { out: vacia(id, per, def, 'no aplica a bancos', { na: true }) };
    if (def.solo && def.solo !== per) return { out: vacia(id, per, def, 'solo se mide por trimestre') };
    const kq = kpisPorQ(ctx.kpis);
    const hayKpi = k => [...kq.values()].some(o => esNum(o[k]));
    if (def.kpi && !hayKpi(def.kpi)) return { out: vacia(id, per, def, def.pendKpi) };
    const wacc = waccDe(ctx);
    if (def.req === 'wacc' && !wacc) return { out: vacia(id, per, def, def.pendReq) };
    const X = { fila: qn => filas.get(qn) || null, kpi: (qn, k) => (kq.get(qn) && esNum(kq.get(qn)[k]) ? kq.get(qn)[k] : null), banco, wacc: wacc ? wacc.v : null };
    return { def, X, minQ, maxQ, hayKpi, wacc };
  }

  function serie(historia, id, per, ctx) {
    const p0 = preparar(historia, id, per, ctx);
    if (p0.out) return p0.out;
    const { def, X, minQ, maxQ, hayKpi } = p0;

    const todos = periodos(per, minQ, maxQ);
    if (!todos.length) return vacia(id, per, def, per === 'a' ? 'sin un año calendario completo todavía' : 'menos de 12 meses de datos');
    const P = todos.slice(-OBJETIVO[per]);
    // Subseries: multi = varias; «sin ajustada → solo contable».
    const subs = (def.multi ? def.multi.filter(m => !m.kpi || hayKpi(m.kpi)) : [{ nombre: def.nombre, calc: def.calc }]);
    const vals = subs.map(s => P.map(p => s.calc(p.qs, X)));
    const fuenteBase = FUENTES[historia && historia.fuente_trimestres] || 'Estados trimestrales de la empresa';
    const out = {
      id, labs: P.map(p => p.lab), vals, meta: P.map(p => ({ t: p.t, c: fechaLarga(p.fin), fin: p.fin })), names: subs.map(s => s.nombre),
      unidad: def.unidad, fuente: fuenteBase + (def.fuenteExtra ? ' · ' + def.fuenteExtra : '') + (p0.wacc && def.multi && def.id === 'roicw' ? ' · WACC: estimación propia' + (p0.wacc.fecha ? ' del ' + fechaLarga(p0.wacc.fecha) : '') : ''), per,
    };
    if (P.length < OBJETIVO[per]) out.desde = P[0].lab;
    return out;
  }

  // ── kStats (MQ kStats/dTxt/dCls, 1731-1735) ──
  const ABSOLUTAS = new Set(['%', 'x', 'pp', 'd']);   // delta en puntos / veces / días; el resto, en % relativo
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
    const txtDelta = vsAnt === null ? SIN_COMPARABLE : abs ? signoTxt(vsAnt, unidad === 'x' ? 2 : unidad === 'd' ? 0 : 1) + (unidad === 'x' ? 'x' : unidad === 'd' ? ' días' : ' pts') : signoTxt(vsAnt, 1) + '%';
    const sentido = vsAnt === null ? 'fl' : vsAnt * bueno > 0 ? 'up' : vsAnt * bueno < 0 ? 'dn' : 'fl';
    return { ult: v, vsAnt, cagr, total, txtDelta, sentido };
  }

  // ── «Lo esencial» (§4.3): por indicador, 5 ventanas de 12 meses cerradas (n−16, −12, −8, −4, n trimestres; n = el último con dato). Misma fórmula que serie(…,'ttm'),
  //    pero sin el tope de 10 ventanas: barras[4] es SIEMPRE el último valor de serie(historia, id, 'ttm', ctx). El número grande = barras[4]. ──
  const ESENCIAL = { emp: ['crec', 'mb', 'mop', 'mfcf', 'dne', 'peg', 'roic'], banco: ['crec', 'roe', 'efi', 'mn', 'peg'] };   // «efi» (KPI propio del banco) todavía sin fuente: se omite
  const n1 = v => Math.abs(v).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const SIN_DATO = 'sin dato comparable';
  const FRASES = {
    crec: v => 'Las ventas ' + (v < 0 ? 'cayeron ' : 'crecieron ') + n1(v) + '% frente a los 12 meses anteriores.',
    mb: v => 'De cada 100 que vende, le quedan ' + n1(v) + ' después de los costos directos.',
    mop: v => 'De cada 100, quedan ' + n1(v) + ' después de todos los gastos del negocio.',
    mn: v => 'De cada 100, ' + n1(v) + ' terminan como ganancia final.',
    mfcf: v => 'De cada 100 que vende, ' + n1(v) + ' quedan como caja libre.',
    dne: v => (v < 0 ? 'Tiene más caja que deuda.' : 'Tardaría ' + n1(v) + ' años de EBITDA en pagar su deuda.'),
    peg: v => 'El P/E dividido el crecimiento esperado: ' + (v < 1 ? 'barato' : v < 2 ? 'razonable' : 'caro') + ' para lo que crece.',
    roic: v => 'Gana ' + n1(v) + ' por cada 100 invertidos en el negocio, después de impuestos.',
    roe: v => 'Gana ' + n1(v) + ' por cada 100 de capital de los accionistas.',
  };
  // PEG de hoy = P/E adelantado ÷ (crecimiento esperado del EPS a 2 años × 100); crecimiento ≤ 0 → n/s. No hay historia: solo la última barra.
  function pegHoy(ctx) {
    const m = ctx.mercado, pef = m && m.pe_forward_ntm && m.pe_forward_ntm.valor, cg = m && m.eps_cagr_2a && m.eps_cagr_2a.valor;
    return esNum(pef) && esNum(cg) && pef > 0 && cg > 0 ? pef / (cg * 100) : null;
  }
  function esencial(historia, c) {
    const ctx = c && (c.emp || c.kpis || c.mercado || c.manual) ? c : { emp: c || null };   // acepta el ctx de serie() o directamente la empresa de la config
    const filas = trimestresDe(historia);
    if (!filas.size) return [];
    const qns = [...filas.keys()], maxQ = Math.max(...qns), fines = [-16, -12, -8, -4, 0].map(d => maxQ + d);
    if (maxQ - Math.min(...qns) < 3) return [];   // menos de 12 meses de datos: no hay ninguna ventana cerrada
    const rot = fines.map(e => '12M ' + rotuloQ(e)), out = [];
    for (const id of ESENCIAL[esBanco(filas, ctx) ? 'banco' : 'emp']) {
      if (id === 'peg') {
        const v = pegHoy(ctx);
        if (v !== null) out.push({ id, nombre: 'PEG', unidad: 'x', barras: [null, null, null, null, v], rot, ult: v, frase: FRASES.peg(v), pend: 'la historia del PEG necesita consenso histórico' });
        continue;
      }
      const p = preparar(historia, id, 'ttm', ctx);
      if (p.out) continue;   // no aplica / sin fuente: se omite (MQ filtra por los disponibles)
      const calc = p.def.multi ? p.def.multi[0].calc : p.def.calc;
      const barras = fines.map(e => { const v = calc([e - 3, e - 2, e - 1, e], p.X); return esNum(v) ? v : null; });
      if (barras.every(v => v === null)) continue;
      const u = barras[4];
      out.push({ id, nombre: p.def.nombre, unidad: p.def.unidad, barras, rot, ult: u, frase: u === null ? SIN_DATO : FRASES[id](u) });
    }
    return out;
  }

  // ── «Ingresos y gastos» (§4.4, MQ skData/skFlows 1423-1429 y 1595-1606): de lo que cobra a lo que queda ──
  //    Las partes suman SIEMPRE los ingresos (cada nodo recibe lo que entrega). «Otros resultados» con signo: positivo = aporte (otr → ai), negativo = costo (otrn, sale del beneficio bruto
  //    —del ingreso en un banco— y baja lo que llega a «antes de impuestos»). Impuestos a favor (negativos) = aporte (taxf → net). Una ganancia ≤ 0 en un tramo no se dibuja: pend.
  //    Banco: sin costo de lo vendido ni beneficio bruto (ing → gop, ing → ai). Los montos están en la unidad cruda de la fuente; `v` y `hist` en % de los ingresos de su propio período.
  const NODOS = { ing: 'Ingresos', cos: 'Costo de lo vendido', bru: 'Beneficio bruto', gop: 'Gastos de operación', otr: 'Otros resultados', otrn: 'Otros resultados (costo)', ai: 'Antes de impuestos', tax: 'Impuestos', net: 'Beneficio neto' };
  const ORDEN = ['ing', 'cos', 'bru', 'gop', 'otr', 'otrn', 'ai', 'tax', 'net'];
  const pos = x => (esNum(x) && x > 0 ? x : null);
  // Importes de un período (qs = trimestres). Un campo que falta en algún trimestre es null y arrastra a lo que depende de él (nada se estima).
  const dif = (a, b) => (esNum(a) && esNum(b) ? a - b : null);
  const menor = (a, b) => (esNum(a) && esNum(b) ? Math.min(a, b) : null);
  function importes(qs, X) {
    const get = c => S(g(c))(qs, X);
    const ing = get('ingresos'), ebit = get('utilidad_operativa'), ai = get('utilidad_antes_impuestos'), tax = get('impuestos'), cos = X.banco ? 0 : get('costo_ventas');
    const bru = dif(ing, cos);
    return { ing, cos, bru, ebit, gop: dif(X.banco ? ing : bru, ebit), otros: dif(ai, ebit), ai, tax, net: dif(ai, tax) };
  }
  // Definición de cada flujo: k, origen, destino, monto (> 0 o null), nombre, qué es y por qué importa (v = % de ingresos, vp = % del año anterior o null, r = importes, gv = % vs año anterior o null).
  const cmp = (v, vp, sube, baja, igual) => (vp === null ? '' : Math.abs(v - vp) < 0.05 ? igual : v > vp ? sube : baja);
  function defsFlujo(b) {
    const bru = b ? 'ing' : 'bru';
    return [
      { k: 'mb', s: 'ing', t: 'bru', nb: 1, m: r => pos(r.bru), nombre: 'Ingresos → Beneficio bruto', que: 'Lo que queda de cada venta después de pagar lo que cuesta producirla o prestarla.',
        porQue: (v, vp) => 'Margen bruto de ' + n1(v) + '%' + (vp === null ? '' : ' (' + cmp(v, vp, 'sube ' + n1(v - vp) + ' pts', 'baja ' + n1(vp - v) + ' pts', 'sin cambios') + ' frente al año anterior)') + '. Un margen bruto alto deja espacio para invertir y aguantar la competencia.' },
      { k: 'cost', s: 'ing', t: 'cos', nb: 1, m: r => pos(r.cos), nombre: 'Ingresos → Costo de lo vendido', que: 'Lo que gasta en producir o prestar lo que vende: materiales, procesamiento, envíos.',
        porQue: (v, vp) => 'Se lleva ' + n1(v) + ' de cada 100 que cobra.' + cmp(v, vp, ' Subió: conviene ver si es pasajero.', ' Bajó: el negocio se vuelve más eficiente.', ' Sin cambios frente al año anterior.') },
      { k: 'ot', s: 'otr', t: 'ai', m: r => pos(r.otros), nombre: 'Otros resultados → Antes de impuestos', que: 'Intereses que cobra por su caja, resultados de inversiones y otros ingresos que no vienen del negocio principal.',
        porQue: v => 'Suma ' + n1(v) + ' de cada 100. No es recurrente: conviene no contar con él al valuar.' },
      { k: 'mo', s: bru, t: 'ai', m: r => pos(menor(r.ebit, r.ai)), nombre: (b ? 'Ingresos' : 'Beneficio bruto') + ' → Antes de impuestos', que: 'Lo que queda ' + (b ? 'de los ingresos' : 'del beneficio bruto') + ' después de pagar los gastos de operación' + ' (y, si los otros resultados son negativos, después de ellos).',
        porQue: (v, vp, gv, r) => (r.otros < 0 ? 'Del resultado operativo (' + n1(r.ebit / r.ing * 100) + ' de cada 100) llegan ' + n1(v) + ' una vez descontados los otros resultados negativos.'
          : 'Margen operativo de ' + n1(v) + '%' + (vp === null ? '' : ': ' + cmp(v, vp, 'mejoró ' + n1(v - vp) + ' pts', 'empeoró ' + n1(vp - v) + ' pts', 'sin cambios') + ' frente al año anterior') + '.') + ' Es la mejor medida de cuánto gana el negocio en sí.' },
      { k: 'otn', s: bru, t: 'otrn', m: r => pos(dif(0, r.otros)), nombre: (b ? 'Ingresos' : 'Beneficio bruto') + ' → Otros resultados (costo)', que: 'Resultados fuera del negocio principal que restan: por ejemplo, intereses que paga por su deuda.',
        porQue: v => 'Resta ' + n1(v) + ' de cada 100 de lo que cobra y baja la ganancia antes de impuestos.' },
      { k: 'gop', s: bru, t: 'gop', m: r => pos(r.gop), nombre: (b ? 'Ingresos' : 'Beneficio bruto') + ' → Gastos de operación', que: 'Sueldos, tecnología, marketing y administración: lo que cuesta mantener y hacer crecer el negocio.',
        porQue: (v, vp) => 'Se lleva ' + n1(v) + ' de cada 100.' + cmp(v, vp, ' Crecen más que las ventas.', ' Crecen menos que las ventas.', ' Sin cambios frente al año anterior.') },
      { k: 'net', s: 'ai', t: 'net', m: r => pos(menor(r.net, r.ai)), nombre: 'Antes de impuestos → Beneficio neto', que: 'La ganancia final, la que es de los accionistas después de pagar todo.',
        porQue: (v, vp, gv) => 'De cada 100 que cobra, ' + n1(v) + ' terminan como ganancia' + (gv === null ? '' : '; en montos ' + (gv < 0 ? 'cayó ' : 'creció ') + n1(gv) + '% frente al año anterior') + '.' },
      { k: 'tax', s: 'ai', t: 'tax', m: r => pos(r.tax), nombre: 'Antes de impuestos → Impuestos', que: 'Impuestos a las ganancias del período.',
        porQue: (v, vp, gv, r) => 'Tasa efectiva de ' + n1(r.tax / r.ai * 100) + '% sobre la ganancia antes de impuestos.' },
      { k: 'taxf', s: 'tax', t: 'net', m: r => pos(dif(0, r.tax)), nombre: 'Impuestos a favor → Beneficio neto', que: 'Impuestos a favor del período: en lugar de pagar, le suman a la ganancia.',
        porQue: v => 'Suma ' + n1(v) + ' de cada 100 que cobra a la ganancia final.' },
    ].filter(d => !(b && d.nb));
  }
  function flujo(historia, anio, ctx) {
    const vacio = (pend, ex) => Object.assign({ anios: [], total: null, banco: false, nodos: [], flujos: [], segmentos: null, fuente: '', pend }, ex || {});
    const p = preparar(historia, 'ven', 'ttm', ctx);
    if (p.out) return vacio(p.out.pend);
    const { X, minQ, maxQ } = p, banco = !!X.banco;
    const anios = periodos('a', minQ, maxQ).map(pp => anioDe(pp.qs[0])).slice(-3);   // los 3 últimos AÑOS CALENDARIO completos; el año en curso no entra
    const ex = { anios, banco };
    if (anios.length < 3 && anios.length) ex.desde = String(anios[0]);
    const ttm = anio === 'ttm', y = ttm ? null : Math.trunc(+anio);
    if (!ttm && !(isFinite(y) && y * 4 >= minQ && y * 4 + 3 <= maxQ)) return vacio('año incompleto o fuera de la historia', ex);
    if (ttm && maxQ - minQ < 3) return vacio('menos de 12 meses de datos', ex);
    const ven = qe => [qe - 3, qe - 2, qe - 1, qe], anioQ = yy => [yy * 4, yy * 4 + 1, yy * 4 + 2, yy * 4 + 3];
    const qs = ttm ? ven(maxQ) : anioQ(y), rotulo = ttm ? '12 meses al ' + rotuloQ(maxQ) + ' (año calendario móvil)' : 'Año calendario ' + y;
    const histQs = ttm ? [maxQ - 8, maxQ - 4, maxQ].map(ven) : anios.map(anioQ);   // 12 meses: las tres ventanas anuales que terminan en n−8, n−4, n
    const fuenteBase = (FUENTES[historia && historia.fuente_trimestres] || 'Estados trimestrales de la empresa') + ' · año calendario (1T–4T), no ejercicio fiscal';
    const R = importes(qs, X);
    if (['ing', 'cos', 'ebit', 'ai', 'tax'].some(c => R[c] === null)) return vacio('sin los datos completos de los 4 trimestres', Object.assign(ex, { fuente: fuenteBase, rotulo }));
    const defs = defsFlujo(banco), req = banco ? ['gop', 'mo', 'net'] : ['mb', 'cost', 'gop', 'mo', 'net'];
    if (!(R.ing > 0) || req.some(k => defs.find(d => d.k === k).m(R) === null))
      return vacio('el período cierra en pérdida (o sin costo de ventas informado): no hay un flujo de ganancias que mostrar', Object.assign(ex, { total: R.ing, fuente: fuenteBase, rotulo }));
    const P = importes(qs.map(q => q - 4), X), H = histQs.map(h => importes(h, X));
    const pct = (r, d) => { const m = r && r.ing > 0 ? d.m(r) : null; return m === null ? null : m / r.ing * 100; };
    const flujos = [];
    for (const d of defs) {
      const usd = d.m(R); if (usd === null) continue;
      const pusd = P ? d.m(P) : null, v = usd / R.ing * 100, vp = pct(P, d);
      const gg = pusd === null ? null : (usd / pusd - 1) * 100;   // base 0, negativa o faltante → null («sin dato comparable»)
      flujos.push({ s: d.s, t: d.t, v, usd, pusd, g: gg, gTxt: gg === null ? SIN_DATO : signoTxt(gg, 1) + '%', hist: H.map(r => pct(r, d)), k: d.k, nombre: d.nombre, que: d.que, porQue: d.porQue(v, vp, gg, R) });
    }
    const usados = new Set(); flujos.forEach(f => { usados.add(f.s); usados.add(f.t); });
    const nodos = ORDEN.filter(id => usados.has(id)).map(id => ({ id, nombre: NODOS[id] }));
    const inf = S(g('utilidad_neta'))(qs, X);   // la fuente informa su propia utilidad neta: si no cierra con la calculada (±0,5% de los ingresos), se anota
    const fuente = fuenteBase + (inf !== null && Math.abs(inf - R.net) > 0.005 * R.ing ? ' · ojo: la utilidad neta informada no coincide con la calculada (antes de impuestos menos impuestos)' : '');
    return Object.assign(ex, { total: R.ing, nodos, flujos, segmentos: null, fuente, rotulo });
  }

  const API = { serie, kStats, esencial, flujo, CATALOGO };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RadarNumeros = API;
})(typeof window !== 'undefined' ? window : globalThis);
