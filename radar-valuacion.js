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

  // ── C3 · contra el sector, contra los rivales y rendimiento para el accionista ──
  // `emp` = lo que el front arma con config + manual de UNA empresa: { ticker, nombre?, financiera?, sector? (id), pares?: [T…], regla40? }.
  // `mult` = la Serie de seriesMultiplos() del múltiplo elegido (trae `k`, `now`, `nowMotivo`, `inv`, `na`, `pend`).
  const pct = (a, b) => (esNum(a) && esNum(b) && b > 0 ? (a / b - 1) * 100 : null);   // empresa ÷ referencia − 1, en % (MQ `dS`/`dO`)
  const motivoNow = m => (m && (m.na || m.pend || m.nowMotivo)) || 'sin dato';
  const SIN_MISMA_FUENTE = 'sin dato de la misma fuente';
  // Regla: una comparación nunca mezcla fuentes. El sector y los pares son de Yahoo; la serie de la empresa para pef y peg sale de Stock Analysis
  // (peg = P/E de SA ÷ crecimiento). Para comparar contra el sector/pares, esos dos múltiplos valen lo de YAHOO de la propia empresa (`emp.mercado`, mercado-<T>.json).
  const DE_SA = ['pef', 'peg'];
  /** Valor de Yahoo de la empresa para pef/peg (misma fórmula que el par: peg = pe_forward_ntm ÷ (eps_cagr_2a × 100)) → { v } o { v: null, motivo }. */
  function valorYahooEmpresa(k, mercado) {
    const m = mercado || {}, pef = valorCampo(m.pe_forward_ntm);
    if (!m.pe_forward_ntm) return { v: null, motivo: SIN_MISMA_FUENTE };
    if (k === 'pef') return pef.v == null ? { v: null, motivo: pef.motivo === 'sin dato' ? SIN_MISMA_FUENTE : pef.motivo } : pef;
    const g = m.eps_cagr_2a && m.eps_cagr_2a.valor;
    if (pef.v == null) return { v: null, motivo: pef.motivo === 'sin dato' ? SIN_MISMA_FUENTE : pef.motivo };
    if (!esNum(g)) return { v: null, motivo: SIN_MISMA_FUENTE };
    return g > 0 ? { v: pef.v / (g * 100) } : { v: null, motivo: 'n/s' };
  }

  /**
   * Contra el sector (MQ `secRender`, 1922). Sin sector en la config, sector sin aprobar/sin calcular o mediana null (menos de 5 con dato) → `{ pendiente: true, motivo }`.
   * `vsMed` y `vsProm5` en % (empresa ÷ referencia − 1; null con `*Motivo` si falta `now` o la referencia: nunca 0). `prom5` = promedio de 5 años ya calculado;
   * si no se pasa se saca de `stats(mult, '5A', hoy).mean`. `puesto` = 1 es el más barato (en rendimientos, el de mayor valor), contando solo miembros con dato,
   * sin contar a la propia empresa dos veces; el empate favorece a la empresa. `de` = cuántos compiten (miembros con dato + la empresa).
   * Misma fuente: para pef y peg, `vsMed`/`puesto`/`now` usan el valor de YAHOO de la empresa (`emp.mercado`) contra la mediana de Yahoo; `vsProm5` usa el `now` de
   * la serie (Stock Analysis, `nowProm5`) contra el promedio 5A de esa misma serie. Sin Yahoo de la empresa → null con «sin dato de la misma fuente» (nunca el de SA).
   * `fuente` dice de dónde sale cada comparación. `emp.mercado` no se mira en los demás múltiplos.
   */
  function contraSector(sectorMercado, emp, mult, hoy, prom5) {
    const pend = motivo => ({ pendiente: true, motivo });
    const k = mult && mult.k;
    if (!emp || !emp.sector) return pend('sin sector asignado: la fuente del sector está pendiente');
    if (!mult || !k) return pend('sin múltiplo');
    if (mult.na && !DE_SA.includes(k)) return { pendiente: true, noAplica: true, motivo: mult.na };   // pef/peg se comparan con el dato de Yahoo, que no depende de la serie
    const sec = sectorMercado && sectorMercado.sectores && sectorMercado.sectores[emp.sector];
    if (!sec) return pend('el sector todavía no está aprobado o calculado');
    const s = sec.mult && sec.mult[k];
    if (!s) return pend('sin dato del sector para este múltiplo');
    if (!esNum(s.med)) return pend(s.motivo || 'menos de 5 empresas con dato');
    const inv = !!mult.inv, deSA = DE_SA.includes(k);
    const nowProm5 = esNum(mult.now) ? mult.now : null;
    const yo = deSA ? valorYahooEmpresa(k, emp.mercado) : (nowProm5 != null ? { v: nowProm5 } : { v: null, motivo: motivoNow(mult) });
    const now = yo.v;
    let p5 = prom5;
    if (p5 === undefined) { const S = stats(mult, '5A', hoy); p5 = S.vacio ? null : S.mean; }
    p5 = esNum(p5) ? p5 : null;
    const fuente = deSA ? { vsMed: 'yahoo', puesto: 'yahoo', vsProm5: 'stock analysis' } : { vsMed: 'cálculo diario', puesto: 'cálculo diario', vsProm5: 'cálculo diario' };
    const r = { nombre: sec.nombre, n: s.n, nExcluidos: s.n_excluidos, med: s.med, p25: s.p25, p75: s.p75, min: s.min, max: s.max, prom5: p5, now, nowProm5, fuente };
    r.vsMed = pct(now, s.med); r.barato = r.vsMed == null ? null : inv ? r.vsMed > 0 : r.vsMed < 0;
    if (now == null) { r.vsMedMotivo = yo.motivo; r.puesto = null; r.de = null; r.puestoMotivo = yo.motivo; }
    r.vsProm5 = pct(nowProm5, p5);
    if (r.vsProm5 == null) r.vsProm5Motivo = nowProm5 == null ? motivoNow(mult) : 'sin promedio de 5 años';
    if (now != null) {
      const otros = Object.keys(sec.miembros || {}).filter(t => t !== emp.ticker).map(t => sec.miembros[t] && sec.miembros[t][k]).filter(esNum);
      r.puesto = 1 + otros.filter(v => (inv ? v > now : v < now)).length;
      r.de = otros.length + 1;
    }
    return r;
  }

  const PAR_CAMPO = { pe: 'pe_ttm', pef: 'pe_forward_ntm', peg: 'peg', ps: 'ps', pebit: 'pebit', pocf: 'pocf', pf: 'pf', ev: 'ev_ebitda', evs: 'ev_ventas' };
  // Un campo del par → { v } o { v: null, motivo }. Sin dato, n/s o no aplica NUNCA es 0.
  function valorCampo(c) {
    if (!c) return { v: null, motivo: 'sin dato' };
    if (esNum(c.valor)) return c.valor > 0 ? { v: c.valor } : { v: null, motivo: 'n/s' };
    return { v: null, motivo: c.motivo || 'sin dato' };
  }
  function valorPar(par, k) {
    if (!par) return { v: null, motivo: 'sin dato' };
    if (par.financiera && APAGADOS_BANCO.includes(k)) return { v: null, motivo: 'no aplica (banco)' };
    if (k === 'ey' || k === 'fy') { const r = valorCampo(par[k === 'ey' ? 'pe_ttm' : 'pf']); return r.v == null ? r : { v: 100 / r.v }; }
    return valorCampo(par[PAR_CAMPO[k]]);
  }

  /**
   * Contra los rivales (MQ `rivRender`, 1934): la empresa (`yo`) más los `emp.pares`, con el múltiplo elegido. Con dato primero y el más barato primero
   * (rendimientos: el de mayor valor); sin dato al final, en su orden. `puesto` solo para los que tienen dato; el empate respeta el orden (la empresa antes que sus pares).
   * Misma fuente: los pares son de Yahoo; para pef y peg la empresa vale lo de YAHOO (`emp.mercado`), no el `now` de la serie (Stock Analysis); sin ese dato → v null con
   * «sin dato de la misma fuente». Los demás múltiplos usan `mult.now`. `propio` (opcional) es un override explícito del valor de la empresa. La fila `yo` trae `fuente`.
   */
  function contraRivales(paresMercado, emp, mult, propio) {
    const k = mult && mult.k, inv = !!(mult && mult.inv), pares = (paresMercado && paresMercado.empresas) || {};
    let yo;
    if (propio !== undefined) yo = esNum(propio) ? { v: propio, fuente: 'indicado' } : { v: null, motivo: motivoNow(mult), fuente: 'indicado' };
    else if (DE_SA.includes(k)) yo = Object.assign(valorYahooEmpresa(k, emp && emp.mercado), { fuente: 'yahoo' });
    else yo = esNum(mult && mult.now) ? { v: mult.now, fuente: 'diaria' } : { v: null, motivo: motivoNow(mult), fuente: 'diaria' };
    const yoV = yo.v;
    const filas = [{ t: emp && emp.ticker, nombre: (emp && (emp.nombre || emp.ticker)) || null, v: yoV, yo: true, fuente: yo.fuente }];
    if (yoV == null) filas[0].motivo = yo.motivo;
    for (const t of (emp && Array.isArray(emp.pares) ? emp.pares : [])) {
      const par = pares[t], r = k ? valorPar(par, k) : { v: null, motivo: 'sin múltiplo' };
      const f = { t, nombre: (par && par.nombre) || t, v: r.v, yo: false };
      if (r.v == null) f.motivo = r.motivo;
      if (par && par.stale_since) f.stale_since = par.stale_since;
      filas.push(f);
    }
    const con = filas.filter(f => f.v != null).map((f, i) => ({ f, i })).sort((a, b) => (inv ? b.f.v - a.f.v : a.f.v - b.f.v) || a.i - b.i).map(x => x.f);
    con.forEach((f, i) => { f.puesto = i + 1; });
    const sin = filas.filter(f => f.v == null); sin.forEach(f => { f.puesto = null; });
    return con.concat(sin);
  }

  /**
   * Rendimiento para el accionista (MQ `yldRender`, 1917). `ey`/`fy` = Series de seriesMultiplos(); `tasa10a` = tasa-10a.json (en %); `numeros` = último valor TTM, en %,
   * de radar-numeros: { crec (crecimiento de ingresos a/a), mfcf (margen de caja libre), mn (margen neto) }. Regla del 40 solo si `emp.regla40`
   * (crecimiento + margen de caja libre; banco: margen neto). Spreads en puntos (rendimiento − bono). Lo que falta → null con `motivo`, nunca 0.
   */
  function rendimiento({ ey, fy, tasa10a, emp, numeros } = {}) {
    const cierres = tasa10a && Array.isArray(tasa10a.cierres) ? tasa10a.cierres.filter(p => Array.isArray(p) && esNum(p[1])) : [];
    const ult = cierres[cierres.length - 1], bono = ult ? ult[1] : null, bonoFecha = ult ? ult[0] : null;
    const una = (serie, vacio) => {
      if (!serie) return { v: null, spread: null, motivo: vacio };
      const v = esNum(serie.now) ? serie.now : null, o = { v, spread: null };
      if (v == null) { o.motivo = motivoNow(serie); return o; }
      if (bono == null) { o.motivo = 'sin tasa a 10 años'; return o; }
      o.spread = v - bono; o.sobreBono = o.spread > 0; return o;
    };
    const rEy = una(ey, 'sin rendimiento de las ganancias'), rFy = una(fy, 'sin rendimiento de la caja libre');
    if (rEy.v != null && rFy.v != null) rFy.mayorQueEy = rFy.v > rEy.v;
    const n = numeros || {}, banco = !!(emp && emp.financiera);
    const r40 = { aplica: !!(emp && emp.regla40), valor: null, pasa: null, partes: null };
    if (!r40.aplica) r40.motivo = 'solo para empresas de alto crecimiento de tu lista';
    else {
      const crec = esNum(n.crec) ? n.crec : null, marg = esNum(banco ? n.mn : n.mfcf) ? (banco ? n.mn : n.mfcf) : null;
      r40.partes = { crecimiento: crec, margen: marg, margenDe: banco ? 'margen neto' : 'margen de caja libre' };
      if (crec == null) r40.motivo = 'sin crecimiento de ingresos';
      else if (marg == null) r40.motivo = 'sin ' + r40.partes.margenDe;
      else { r40.valor = crec + marg; r40.pasa = r40.valor >= 40; }
    }
    return { ey: rEy, fy: rFy, bono, bonoFecha, bonoMotivo: bono == null ? 'sin tasa a 10 años' : undefined, regla40: r40 };
  }

  // ── Datos clave (§3.10, MQ `datosV1` 1201-1235) ──
  const rotuloTrim = fin => Math.ceil(+fin.slice(5, 7) / 3) + 'T ' + fin.slice(2, 4);   // '2026-09-30' → '3T 26' (trimestre calendario del cierre)
  const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const SIN_COMPARABLE = 'sin dato comparable';
  const SIN_FECHA = 'sin fecha anunciada';

  /**
   * Los cuatro instrumentos de «Datos clave». `hoy` = 'YYYY-MM-DD' en hora local del que mira (si falta se toma la fecha local; nunca UTC).
   *   · cap: último cierre × acciones del último trimestre PRESENTADO a esa fecha (misma regla que los múltiplos: no mira el futuro); serie = 1 año hasta el último cierre.
   *     Precio y acciones ya vienen en la base actual (splits) → sin salto. `atrasado` = el último cierre es anterior a `mercado.generado`: se muestra con su fecha, no como de hoy.
   *     `var1a` es una razón (0,10 = +10%).
   *   · bpa: hasta 8 trimestres presentados, EPS diluido contable (GAAP). Con menos de 8 → los que haya (`desde` dice cuál es el primero).
   *   · bpaEst: consenso del trimestre en curso; sin estimado → { pend }. `vsAnioAnterior` es razón contra el mismo trimestre del año anterior; base ≤ 0 o faltante → null + `vsMotivo`.
   *   · resultados: próxima fecha ≥ hoy (con `estimada` según la fuente) o { sinFecha:true } si no hay o ya pasó.
   */
  function datosClave({ precio, historia, mercado, emp, hoy } = {}) {
    const fHoy = esFecha(hoy) ? hoy : hoyLocal();
    // Capitalización
    const cierres = precio && Array.isArray(precio.cierres) ? precio.cierres.filter(p => Array.isArray(p) && esFecha(p[0]) && esNum(p[1]) && p[1] > 0) : [];
    const ord = ordenados(historia), cap = { hoy: null, fecha: null, atrasado: false, serie: [], desde: null, var1a: null };
    if (cierres.length) {
      const ultima = cierres[cierres.length - 1][0], corte = sumarDias(ultima, -365);
      let acc = null;
      for (const [d, c] of cierres) {
        if (d < corte) continue;
        const vig = ord.filter(q => conocidoDesde(q) <= d), u = vig[vig.length - 1];
        acc = u && esNum(u.acciones_diluidas) && u.acciones_diluidas > 0 ? u.acciones_diluidas : null;
        if (acc != null) cap.serie.push([d, c * acc]);
      }
      cap.fecha = ultima;
      const fin = cap.serie[cap.serie.length - 1];
      if (fin && fin[0] === ultima) cap.hoy = fin[1];
      if (cap.serie.length > 1 && cap.serie[0][1] > 0) { cap.var1a = cap.serie[cap.serie.length - 1][1] / cap.serie[0][1] - 1; cap.desde = cap.serie[0][0]; }
      cap.atrasado = !!(mercado && esFecha(mercado.generado) && ultima < mercado.generado);
      if (cap.hoy == null) cap.motivo = 'sin acciones del último trimestre presentado';
    } else cap.motivo = 'sin precio';

    // BPA contable: los últimos 8 trimestres ya presentados a `hoy`
    const conoc = conocidos(historia, fHoy), ult8 = conoc.slice(-8);
    const hist = ult8.map(t => ({ trimestre: rotuloTrim(t.fin), fin: t.fin, v: esNum(t.eps_diluido) ? t.eps_diluido : null }));
    const bpa = { ult: hist.length ? hist[hist.length - 1] : null, hist, rotulo: 'contable', desde: hist.length ? hist[0].trimestre : null, completo: hist.length === 8 };
    if (!hist.length) bpa.motivo = 'sin trimestres presentados';

    // BPA estimado (consenso del trimestre en curso)
    const est = mercado && mercado.estimaciones && mercado.estimaciones.valor && mercado.estimaciones.valor.trimestre_actual;
    const prom = est && est.eps && est.eps.promedio;
    let bpaEst;
    if (!est || !esNum(prom) || !esFecha(est.fin)) bpaEst = { pend: 'sin estimado de analistas para el trimestre en curso' };
    else {
      bpaEst = { v: prom, trimestre: rotuloTrim(est.fin), fin: est.fin, analistas: est.eps && esNum(est.eps.analistas) ? est.eps.analistas : null, vsAnioAnterior: null, base: null };
      // mismo trimestre del año anterior = el que cerró ~12 meses antes del estimado (±15 días)
      const objetivo = sumarDias(est.fin, -365), prev = ord.filter(t => Math.abs(dias(objetivo, t.fin)) <= 15).sort((a, b) => Math.abs(dias(objetivo, a.fin)) - Math.abs(dias(objetivo, b.fin)))[0];
      const base = prev && esNum(prev.eps_diluido) ? prev.eps_diluido : null;
      if (prev) bpaEst.base = { trimestre: rotuloTrim(prev.fin), fin: prev.fin, v: base };
      const r = base != null && base > 0 ? prom / base - 1 : null;
      if (esNum(r)) bpaEst.vsAnioAnterior = r; else bpaEst.vsMotivo = SIN_COMPARABLE;
    }

    // Próximos resultados
    const pr = mercado && mercado.proximos_resultados && mercado.proximos_resultados.valor;
    let resultados = { sinFecha: true, motivo: SIN_FECHA };
    if (pr && esFecha(pr.fecha) && pr.fecha >= fHoy) resultados = { fecha: pr.fecha, estimada: pr.estimada !== false, dias: dias(fHoy, pr.fecha) };

    return { cap, bpa, bpaEst, resultados, hoy: fHoy };
  }

  const API = { ttmVigente, seriesMultiplos, stats, zona, precioImplicito, valorJusto, contraSector, contraRivales, rendimiento, datosClave, BASE, ORDEN, APAGADOS_BANCO, PE_MAX, NOMBRE, VENTANA_ROTULO };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RadarValuacion = API;
})(typeof window !== 'undefined' ? window : globalThis);
