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

  // ── C2 · estadística de la serie, zona, precio implícito y valor justo ──
  // Nombres de pantalla (MQ `MXD`, línea 1263) y ventanas (MQ `RGL`, línea 1265).
  const NOMBRE = {
    pe: 'P/E', pef: 'P/E adelantado', peg: 'PEG', ps: 'P/S', pebit: 'P/EBIT', pocf: 'P/OCF', pf: 'P/FCF', ev: 'EV/EBITDA', evs: 'EV/Ventas',
    ey: 'Rendimiento de las ganancias', fy: 'Rendimiento de la caja libre',
  };
  const VENTANA_ROTULO = { '1A': '1 año', '3A': '3 años', '5A': '5 años', '10A': '10 años', max: 'todo el historial' };
  const ANIOS = { '1A': 1, '3A': 3, '5A': 5, '10A': 10, max: Infinity };
  const MIN_DIARIO = 60, MIN_TRIMESTRAL = 8;   // menos que esto no alcanza para una banda habitual
  const ESCENARIO = { bajo: 'Pesimista', prom: 'Base', alto: 'Optimista' };

  // hoy − N años como fecha ISO (29-feb → 28-feb: solo se usa para comparar fechas como texto).
  const restarAnios = (f, n) => (Number(f.slice(0, 4)) - n) + (f.slice(4) === '-02-29' ? '-02-28' : f.slice(4));
  const esFecha = f => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f);

  /**
   * Banda habitual de una serie sobre el LOGARITMO (simétrica en proporción): media geométrica ± 1 desvío de ln(múltiplo). Misma fórmula que MQ `st3` (1290).
   * Ventana POR FECHA (§3.3): los puntos con fecha > hoy − N años (diaria y trimestral por igual); `max` = todos. Las series tienen huecos (días n/s, sin TTM),
   * así que contar puntos haría que «1 año» cubra más de un año. `hoy` por defecto = fecha del último punto de la serie.
   * `short` = true si el primer punto de la serie es posterior a hoy − N años + 30 días (el asterisco «cotiza desde…»); `desde` = primera fecha de la serie.
   * `below` = % de puntos de la ventana con valor MAYOR que `serie.now` (null si `now` es null: no se compara contra nada).
   */
  function stats(serie, ventana, hoy) {
    if (!serie) return { vacio: true, motivo: 'sin serie' };
    if (serie.na || serie.pend) return { vacio: true, motivo: serie.na || serie.pend };
    const anios = ANIOS[ventana];
    if (anios == null) return { vacio: true, motivo: 'ventana inválida' };
    const trim = serie.frecuencia === 'trimestral', unidad = trim ? 'trimestres' : 'días';
    const todo = (Array.isArray(serie.s) ? serie.s : []).filter(p => Array.isArray(p) && esNum(p[1]) && p[1] > 0);
    const L = todo.length;
    if (L < (trim ? MIN_TRIMESTRAL : MIN_DIARIO)) return { vacio: true, motivo: 'Hay ' + L + ' ' + unidad + ' de datos' };
    const fin = esFecha(hoy) ? hoy : todo[L - 1][0];
    const corte = anios === Infinity ? null : restarAnios(fin, anios);
    const q = corte == null ? todo : todo.filter(p => p[0] > corte), n = q.length;
    if (!n) return { vacio: true, motivo: 'Sin datos en la ventana de ' + VENTANA_ROTULO[ventana] };
    const ln = q.map(p => Math.log(p[1])), mu = ln.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(ln.reduce((a, b) => a + (b - mu) ** 2, 0) / n);
    let imin = 0, imax = 0; q.forEach((p, i) => { if (p[1] < q[imin][1]) imin = i; if (p[1] > q[imax][1]) imax = i; });
    return {
      mean: Math.exp(mu), sd, lo: Math.exp(mu - sd), hi: Math.exp(mu + sd),
      min: q[imin][1], max: q[imax][1], fmin: q[imin][0], fmax: q[imax][0],
      n, below: esNum(serie.now) ? q.filter(p => p[1] > serie.now).length / n * 100 : null,
      short: corte != null && todo[0][0] > iso(ms(corte) + 30 * MS_DIA), desde: todo[0][0], unidad, ventana, hay: 'Hay ' + L + ' ' + unidad + ' de datos', puntos: q,
    };
  }

  /** Dónde está `v` frente a la banda (MQ `zoneOf`, 1841): en rendimientos se invierte (más alto = más barato). Sin `v` → todo null + `motivo`. */
  function zona(serie, S, v) {
    const sin = motivo => ({ texto: null, color: null, clave: null, motivo });
    if (!esNum(v)) return sin((serie && serie.nowMotivo) || 'sin dato');
    if (!S || S.vacio || !esNum(S.lo) || !esNum(S.hi)) return sin((S && S.motivo) || 'sin estadística');
    const bajo = v < S.lo, alto = v > S.hi;
    if (serie && serie.inv) return bajo ? { texto: 'Caro frente a lo habitual', color: 'danger', clave: 'r' } : alto ? { texto: 'Barato frente a lo habitual', color: 'ok', clave: 'g' } : { texto: 'Dentro de su rango habitual', color: 'warn', clave: 'w' };
    return bajo ? { texto: 'Bajo lo habitual', color: 'ok', clave: 'g' } : alto ? { texto: 'Sobre lo habitual', color: 'danger', clave: 'r' } : { texto: 'Dentro de su rango habitual', color: 'warn', clave: 'w' };
  }

  /**
   * Precio al que la acción valdría si el múltiplo estuviera en `nivel` (MQ `implied`, 1840). Rendimientos: precio × now ÷ nivel.
   * ev/evs: se pasa por el valor de empresa con la deuda neta: ((precio × acc + deudaNeta) × nivel ÷ now − deudaNeta) ÷ acc. Banco / sin `now` / resultado ≤ 0 → null.
   */
  function precioImplicito(serie, nivel, { precio, acc, deudaNeta } = {}) {
    if (!serie || serie.na || serie.pend || !esNum(serie.now) || serie.now <= 0 || !esNum(nivel) || nivel <= 0 || !esNum(precio) || precio <= 0) return null;
    let r;
    if (serie.k === 'ev' || serie.k === 'evs') {
      if (!esNum(acc) || acc <= 0 || !esNum(deudaNeta)) return null;
      r = ((precio * acc + deudaNeta) * nivel / serie.now - deudaNeta) / acc;
    } else r = serie.inv ? precio * serie.now / nivel : precio * nivel / serie.now;
    return esNum(r) && r > 0 ? r : null;
  }

  /** Valor justo de la regla del usuario (`S.radar.reglas[T]`): el nivel de la banda del múltiplo elegido, llevado a precio. Se recalcula siempre. `ctx.hoy` = último cierre del precio (ancla de la ventana por fecha). */
  function valorJusto(regla, series, ctx) {
    if (!regla || !series) return null;
    const serie = series[regla.mult], S = stats(serie, regla.ventana, ctx && ctx.hoy);
    if (S.vacio) return null;
    const nivel = { bajo: S.lo, prom: S.mean, alto: S.hi }[regla.tramo];
    const valor = precioImplicito(serie, nivel, ctx || {});
    if (valor == null) return null;
    return { valor, distancia: ctx.precio / valor - 1, rotulo: NOMBRE[regla.mult] + ' · promedio ' + VENTANA_ROTULO[regla.ventana], escenario: ESCENARIO[regla.tramo] };
  }

  const API = { ttmVigente, seriesMultiplos, stats, zona, precioImplicito, valorJusto, BASE, ORDEN, APAGADOS_BANCO, PE_MAX, NOMBRE, VENTANA_ROTULO };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RadarValuacion = API;
})(typeof window !== 'undefined' ? window : globalThis);
