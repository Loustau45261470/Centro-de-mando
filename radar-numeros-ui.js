// Radar v3 · V9 · pestaña «Números»: sub-pestañas, periodicidad y tarjetas con su gráfico (window.RadarNumerosUI).
// Acá no se calcula ningún indicador: todo sale de RadarNumeros (specs/radar-a-v3.md §4 y §5): serie() da los períodos, kStats() el número, «vs año anterior», el compuesto y el
// cambio total, y CATALOGO el nombre, la unidad, los grupos y el sentido (bueno = +1 / −1). Este archivo solo dibuja, da formato y escribe la frase de cada tarjeta.
// Luz y movimiento (referencia: tenencias-graficos.js —barras con degradé y resplandor que crecen— y holo-anillos.js —esquinas que titilan, borde con luz que corre—): cada tarjeta
// tiene esquinas HUD con halo, brillo que le recorre el borde, número que cuenta hasta su valor, barras que crecen de a una (la última late), trazo que se dibuja en las líneas y un
// punto de luz verde/rojo/gris según si lo que cambió es para mejor o para peor. Con prefers-reduced-motion nada se mueve y el número aparece de una vez (lo apaga radar-a.css).
// Color por sentido del indicador: «bajar deuda» es verde y «subir la brecha contable» es rojo (CATALOGO[id].bueno). Barras: azul en general; ámbar si el indicador es de los que
// conviene que bajen; un valor negativo es rojo, o verde si bajar es lo bueno (la deuda neta negativa es caja).
// Maqueta: index-a-v3.html nChart/nBindTip/nCard/numerosRender 1736-1799 y CSS 611-660.
// V10: menú «···» por tarjeta (Barras / Línea / Área / Apiladas / Composición / Ocultar gráfica; Apiladas y Composición solo con varias series), «Elegir gráficas» (casillas chicas a la
// derecha: muestran u ocultan la tarjeta en su lugar, sin repintar la grilla) y vista ampliada ⤢ (modal «n de N», respeta el tipo elegido, Copiar, Exportar, marca de agua; Esc cierra y ← → navegan).
// Lo elegido se guarda en localStorage (rda-num-tipo, rda-num-ocultas): RadarEstado/S.radar no tienen dónde guardar preferencias de pantalla y no se toca S.
// V11: debajo de la grilla, `[data-tbl]` = tabla de estados financieros (grupos con contador, filtro, orden, Ajustes valores/variación, CSV, escudo por período, fuente) y «Todos los indicadores (con fuente)»
// (la lista de siempre de radar.js, vía ctx.legacy). Se monta con RadarFicha.registrarPanel('num', …). Segmentos y KPIs queda apagada hasta la tanda 2.
// Orden de carga: radar-hud.js → radar-numeros.js → radar-ficha.js → radar-numeros-ui.js.
(function () {
  'use strict';
  if (window.RadarNumerosUI || !window.RadarHUD || !window.RadarNumeros) return;

  const H = window.RadarHUD, RN = window.RadarNumeros, CAT = RN.CATALOGO;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const nf = H.nf, esc = H.esc, f2 = H.f2;
  const sg = v => (v < 0 ? '−' : '');
  const pn = v => nf(v, 1) + '%';
  const P = v => H.P(v, 1);

  const NSUB = [['ese', 'Lo esencial'], ['res', 'Resultados'], ['bal', 'Balance'], ['cf', 'Flujo de caja'],
    ['seg', 'Segmentos y KPIs', 'Llega en la próxima entrega: los segmentos y los indicadores propios de cada empresa'], ['rat', 'Ratios']];
  const PERS = [['q', 'Trimestral'], ['a', 'Anual'], ['ttm', '12 meses móviles']];
  const SCOL = ['#3D6FE8', '#12B0C6', '#CC8418', '#B06AD8', '#8FA31C'];   // una por serie cuando una tarjeta compara varias
  const LINEA = new Set(['%', 'x', 'd']);                                 // porcentajes, veces y días van en línea; los montos, en barras

  let _sub = 'ese', _per = 'q';   // lo elegido se conserva al cambiar de empresa y al volver a pintar

  // ── formato ──
  // Montos y acciones llegan en la unidad CRUDA de la fuente: se muestran en «miles de millones» o «millones» según el tamaño de la serie.
  function escala(vals) {
    const m = Math.max(0, ...vals.filter(esNum).map(Math.abs));
    return m >= 1e9 ? { d: 1e9, s: 'mil M', l: 'miles de millones' } : m >= 1e6 ? { d: 1e6, s: 'M', l: 'millones' } : { d: 1, s: '', l: '' };
  }
  const monedaDe = ctx => { const m = ctx && ctx.modelo && ctx.modelo.moneda && ctx.modelo.moneda.rep; return m || 'USD'; };
  // fmt(unidad, v, { esc, cur, short }): short = el rótulo del gráfico (sin unidad larga).
  function fmt(u, v, o) {
    if (!esNum(v)) return '—';
    const a = Math.abs(v), cur = o.cur === 'USD' ? 'US$' : o.cur;
    if (u === 'B') { const x = a / o.esc.d; return sg(v) + (o.short ? '' : cur + ' ') + nf(x, x >= 100 ? 0 : 1) + (o.short || !o.esc.s ? '' : ' ' + o.esc.s); }
    if (u === '%') return sg(v) + nf(a, a < 1 ? 2 : 1) + '%';
    if (u === 'x') return sg(v) + nf(a, 2) + 'x';
    if (u === 'd') return sg(v) + nf(a, 0) + (o.short ? '' : ' días');
    if (u === 'n') { const x = a / 1e6; return sg(v) + nf(x, x >= 100 ? 0 : 1) + (o.short ? '' : ' M'); }
    if (u === 'u') return sg(v) + (o.short ? '' : cur + ' ') + nf(a, 2);
    return sg(v) + nf(a, 1);
  }
  const unitLine = (u, o) => (u === 'B' ? o.cur + (o.esc.l ? ' · ' + o.esc.l : '') : u === '%' ? '%' : u === 'x' ? 'veces' : u === 'd' ? 'días' : u === 'n' ? 'millones de acciones' : u === 'u' ? o.cur + ' por acción' : '');
  // Diferencia entre dos valores: puntos / veces / días en las razones; % relativo con el signo de la base en el resto (MQ dTxt).
  function dif(u, v, b) {
    if (!esNum(v) || !esNum(b)) return null;
    if (LINEA.has(u)) { const d = v - b, r = Math.round(Math.abs(d) * 100) / 100; return (r === 0 ? '' : d > 0 ? '+' : '−') + nf(Math.abs(d), u === 'x' ? 2 : u === 'd' ? 0 : 1) + (u === 'x' ? 'x' : u === 'd' ? ' días' : ' pts'); }
    return Math.abs(b) > 1e-9 ? P((v / b - 1) * 100 * (b < 0 ? -1 : 1)) : 'sin base';
  }
  const cdir = (x, bueno) => (!esNum(x) ? 'fl' : x * bueno > 0 ? 'up' : x * bueno < 0 ? 'dn' : 'fl');
  const clsDe = d => (d === 'up' ? 'rda-up' : d === 'dn' ? 'rda-dn' : 'rda-fl');

  // ── la frase de cada tarjeta (lenguaje simple; MQ KDEF 1336-1371) ──
  const SIN_COMP = (yy, si, no) => (yy === null ? no : si(yy));
  const FR = {
    ven: (v, yy, vl, f) => 'Vendió ' + f.m(v) + SIN_COMP(yy, y => '; ' + (y >= 0 ? 'creció ' : 'cayó ') + pn(Math.abs(y)) + ' contra el mismo período del año anterior.', '.'),
    crec: v => 'Las ventas ' + (v < 0 ? 'cayeron ' : 'crecieron ') + pn(Math.abs(v)) + ' frente al mismo período del año anterior.',
    crecq: v => 'Contra el trimestre anterior, las ventas ' + (v < 0 ? 'bajaron ' : 'subieron ') + pn(Math.abs(v)) + '.',
    crecmc: v => 'Sin el efecto del tipo de cambio ' + (v < 0 ? 'habría caído ' : 'habría crecido ') + pn(Math.abs(v)) + '.',
    ub: (v, yy, vl, f) => 'Después de los costos directos le quedaron ' + f.m(v) + '.',
    mb: v => 'De cada 100 que vende, le quedan ' + nf(v, 1) + ' después de los costos directos.',
    mop: v => 'De cada 100, quedan ' + nf(v, 1) + ' después de todos los gastos del negocio.',
    mn: v => 'De cada 100, ' + nf(v, 1) + ' terminan como ganancia final.',
    mfcf: v => 'De cada 100 que vende, ' + nf(v, 1) + ' quedan como caja libre.',
    ni: (v, yy, vl, f) => (v < 0 ? 'Perdió ' + f.m(-v) : 'Ganó ' + f.m(v)) + SIN_COMP(yy, y => ', ' + P(y) + ' contra un año antes.', '.'),
    eps: (v, yy, vl, f) => (vl.length > 1 && esNum(vl[1]) ? 'La ajustada (' + f.u(vl[0]) + ') y la contable (' + f.u(vl[1]) + ') difieren en lo que paga en acciones y en gastos extraordinarios.' : 'Ganancia contable por acción: ' + f.u(vl[0]) + '.'),
    gap: v => 'La ganancia ajustada es ' + pn(Math.abs(v)) + (v < 0 ? ' más baja' : ' más alta') + ' que la contable. ' + (v > 15 ? 'Brecha grande: mirar qué excluye.' : 'Brecha razonable.'),
    sbc: v => 'Paga ' + nf(v, 1) + ' de cada 100 que vende en acciones a sus empleados: es un costo real aunque no salga de la caja.',
    act: (v, yy, vl, f) => 'Todo lo que tiene suma ' + f.m(v) + '.',
    pat: (v, yy, vl, f) => 'Lo que es de los accionistas: ' + f.m(v) + '.',
    dn: (v, yy, vl, f) => (v < 0 ? 'Tiene ' + f.m(-v) + ' más de caja que de deuda.' : 'Debe ' + f.m(v) + ' más de lo que tiene en caja.'),
    dne: v => (v < 0 ? 'Tiene más caja que deuda.' : 'Tardaría ' + nf(v, 1) + ' años de EBITDA en pagar su deuda.'),
    cob: v => 'Su ganancia operativa paga ' + nf(v, 1) + ' veces los intereses de la deuda.',
    liq: (v, yy, vl, f) => 'Tiene ' + f.m(v) + ' disponibles casi en el acto.',
    ocf: (v, yy, vl, f) => (v < 0 ? 'El negocio consumió ' + f.m(-v) + ' de caja antes de invertir.' : 'El negocio generó ' + f.m(v) + ' de caja antes de invertir.'),
    capex: (v, yy, vl, f) => 'Invirtió ' + f.m(Math.abs(v)) + ' en equipos, instalaciones y otros activos.',
    fcf: (v, yy, vl, f) => (v < 0 ? 'Gastó ' + f.m(-v) + ' más de lo que generó' : 'Le quedaron ' + f.m(v) + ' de caja libre') + SIN_COMP(yy, y => ', ' + P(y) + ' contra un año antes.', '.'),
    capocf: v => 'Reinvierte ' + nf(v, 1) + ' de cada 100 que genera la operación.',
    capv: v => 'Invierte ' + nf(v, 1) + ' de cada 100 que vende.',
    fcfni: v => (v >= 1 ? 'Convierte en caja ' + nf(v, 2) + ' veces lo que gana: ganancia de calidad.' : 'Solo ' + nf(v, 2) + ' de cada 1 de ganancia llega a la caja: mirar por qué.'),
    fcfsbc: (v, yy, vl, f) => 'Restando lo que paga en acciones, la caja libre es ' + f.m(v) + '.',
    dnac: (v, yy, vl, f) => (vl.length > 1 && esNum(vl[1]) ? (vl[0] > vl[1] ? 'Invierte más (' + f.m(vl[0]) + ') de lo que se desgasta (' + f.m(vl[1]) + '): sus activos crecen.' : 'Invierte menos de lo que se desgasta.') : 'Inversión del período: ' + f.m(vl[0]) + '.'),
    rec: (v, yy, vl, f) => 'Recompró acciones por ' + f.m(v) + '.',
    div: (v, yy, vl, f) => (v === 0 ? 'No paga dividendos: reinvierte todo o recompra.' : 'Repartió ' + f.m(v) + ' en dividendos.'),
    acc: (v, yy) => nf(v / 1e6, v / 1e6 >= 100 ? 0 : 1) + ' millones de acciones' + SIN_COMP(yy, y => '; ' + (y < 0 ? 'bajaron ' : 'subieron ') + pn(Math.abs(y)) + ' en un año (' + (y < 0 ? 'cada acción vale una parte mayor' : 'cada acción vale una parte menor') + ').', '.'),
    roe: v => 'Gana ' + nf(v, 1) + ' por cada 100 de capital de los accionistas.',
    roic: v => 'Gana ' + nf(v, 1) + ' por cada 100 invertidos en el negocio, después de impuestos.',
    roicw: (v, yy, vl) => (vl.length > 1 && esNum(vl[1]) ? 'Gana ' + nf(Math.abs(vl[0] - vl[1]), 1) + ' puntos ' + (vl[0] >= vl[1] ? 'más' : 'menos') + ' de lo que le cuesta el capital: ' + (vl[0] >= vl[1] ? 'crea valor' : 'destruye valor') + '.' : 'Gana ' + nf(vl[0], 1) + ' por cada 100 invertidos.'),
    minc: v => 'De cada 100 de ventas nuevas, ' + nf(v, 1) + ' llegaron a ganancia operativa.',
    apal: (v, yy, vl) => (vl.length > 1 && esNum(vl[0]) && esNum(vl[1]) ? (vl[1] < vl[0] ? 'Los gastos crecen menos que los ingresos (' + pn(vl[1]) + ' contra ' + pn(vl[0]) + '): cada venta nueva deja más ganancia.' : 'Los gastos crecen más rápido que los ingresos (' + pn(vl[1]) + ' contra ' + pn(vl[0]) + ').') : 'Crecimiento de los ingresos: ' + pn(vl[0]) + '.'),
    rot: v => 'Vende ' + nf(v, 2) + ' por cada 1 de activos al año.',
    ccc: v => (v < 0 ? 'Cobra ' + nf(-v, 0) + ' días antes de pagarle a sus proveedores: financia con plata ajena.' : 'Tarda ' + nf(v, 0) + ' días desde que paga hasta que cobra.'),
  };
  function frase(def, S, st, X) {
    const vl = S.vals.map(s => (s.length ? s[s.length - 1] : null));
    if (!esNum(st.ult)) return 'Sin dato en el último período.';
    const f = {};
    f.m = v => sg(v) + (X.cur === 'USD' ? 'US$' : X.cur) + ' ' + nf(Math.abs(v) / X.esc.d, Math.abs(v) / X.esc.d >= 100 ? 0 : 1) + (X.esc.s ? ' ' + X.esc.s : '');
    f.u = v => (esNum(v) ? (X.cur === 'USD' ? 'US$' : X.cur) + ' ' + nf(v, 2) : '—');
    try { return (FR[def.id] || (() => def.nombre + ': ' + fmt(S.unidad, st.ult, X) + '.'))(st.ult, st.vsAnt, vl, f); } catch (_) { return def.nombre + '.'; }
  }

  // ── lo elegido en cada tarjeta (se guarda en este dispositivo, NO en S: es una preferencia de pantalla, como la pestaña elegida de la ficha) ──
  // rda-num-tipo = { <id indicador>: 'bar'|'line'|'area'|'stack'|'comp'|'hide' } · rda-num-ocultas = { <id indicador>: true } (las que se sacan con «Elegir gráficas»).
  const KT = 'rda-num-tipo', KO = 'rda-num-ocultas';
  const TIPOS = [['bar', 'Barras', '▮▮'], ['line', 'Línea', '╱'], ['area', 'Área', '◢'], ['stack', 'Apiladas', '▤'], ['comp', 'Composición', '◔']];
  const NOMBRE_TIPO = { bar: 'Barras', line: 'Línea', area: 'Área', stack: 'Apiladas', comp: 'Composición', hide: 'Oculta' };
  const SOLO_VARIAS = 'Solo con varias series';
  const leerLS = (k, ok) => { try { const o = JSON.parse(localStorage.getItem(k)); const r = {}; if (o && typeof o === 'object' && !Array.isArray(o)) for (const id of Object.keys(o)) if (ok(o[id])) r[id] = o[id]; return r; } catch (_) { return {}; } };
  const guardarLS = (k, o) => { try { localStorage.setItem(k, JSON.stringify(o)); } catch (_) { /* sin almacenamiento: queda en memoria */ } };
  let _tipo = leerLS(KT, v => v === 'hide' || TIPOS.some(t => t[0] === v)), _off = leerLS(KO, v => v === true);
  const defTipo = S => (S.vals.length > 1 || LINEA.has(S.unidad) ? 'line' : 'bar');
  // Tipo que se dibuja: el elegido si se puede (apiladas y composición piden varias series), si no el de siempre.
  const tipoDe = c => { const t = _tipo[c.id]; return t === 'hide' ? 'hide' : (t === 'stack' || t === 'comp') && c.S.vals.length < 2 ? defTipo(c.S) : t || defTipo(c.S); };

  // ── gráfico (MQ nChart 1743-1769): barras, línea, área, apiladas o composición; el último período resaltado ──
  // S = serie() · def = CATALOGO[id] · X = { esc, cur, type?, big?, w? }. big = vista ampliada (más alto, eje a la derecha, todo rotulado; w = ancho real en px).
  // Devuelve un <svg> con data-n/-w/-h/-pl/-pr para el tooltip. La composición reparte el último período entre las subseries (no hay tooltip por barra: cada porción trae su <title>).
  function chart(S, def, X) {
    const big = !!X.big, WW = X.w || 300, HH = big ? 320 : 132, PL = big ? 8 : 4, PR = big ? 52 : 4, PT = big ? 26 : 18, PB = big ? 26 : 20, fs = big ? 10.5 : 9;
    const n = S.labs.length, multi = S.vals.length > 1, bueno = def.bueno === -1 ? -1 : 1, id = H.uid(), all = S.vals.flat().filter(esNum);
    const aria = 'Gráfico de ' + def.nombre + (n ? ', de ' + S.labs[0] + ' a ' + S.labs[n - 1] : '');
    if (!all.length) return `<svg viewBox="0 0 ${WW} ${HH}" role="img" aria-label="${esc(aria)}: sin datos"><text x="${WW / 2}" y="${HH / 2}" text-anchor="middle" fill="#6F83A0" font-size="11">Sin datos en este período</text></svg>`;
    const type = X.type && X.type !== 'hide' ? X.type : defTipo(S), fm = (v, short) => fmt(S.unidad, v, { esc: X.esc, cur: X.cur, short });
    if (type === 'comp') {
      const last = S.vals.map(s => (esNum(s[n - 1]) ? Math.max(0, s[n - 1]) : 0)), tot = last.reduce((a, b) => a + b, 0);
      if (!(tot > 0)) return `<svg viewBox="0 0 ${WW} ${HH}" role="img" aria-label="${esc(aria)}: sin datos"><text x="${WW / 2}" y="${HH / 2}" text-anchor="middle" fill="#6F83A0" font-size="11">Sin datos en el último período</text></svg>`;
      const cx = WW / 2, cy = HH / 2, R = Math.min(WW, HH) / 2 - 14; let a0 = -Math.PI / 2, g = `<defs>${H.glowF(id, 1.8)}</defs>`;
      last.forEach((v, i) => { const a1 = a0 + v / tot * Math.PI * 2; if (v > 0) g += `<path class="rda-cp" style="--i:${i}" d="${H.sector(cx, cy, R * 0.6, R, a0, a1 - 0.02)}" fill="${SCOL[i % 5]}" filter="url(#${id})"><title>${esc(S.names[i])}: ${nf(v / tot * 100, 1)}%</title></path>`; a0 = a1; });
      g += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#EDF4FF" font-size="11" font-weight="700">${esc(S.labs[n - 1])}</text>`;
      return `<svg viewBox="0 0 ${WW} ${HH}" role="img" aria-label="${esc(aria)}" data-comp="1">${g}</svg>`;
    }
    const stack = type === 'stack' && multi;
    let mn = Math.min(...all), mx = Math.max(...all);
    if (stack) { mn = 0; mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, S.vals.reduce((a, s) => a + (esNum(s[i]) ? Math.max(0, s[i]) : 0), 0)); }
    else if (type === 'bar') { mn = Math.min(0, mn); mx = Math.max(0, mx); } else { const p = (mx - mn) * 0.18 || 1; mn -= p; mx += p; }
    const Y = v => PT + (HH - PT - PB) * (1 - (v - mn) / ((mx - mn) || 1));
    const Xi = i => PL + (WW - PL - PR) * (i + 0.5) / n, bw = Math.min(big ? 34 : 16, (WW - PL - PR) / n * 0.62);
    const todas = big || n <= 7;   // pocos períodos (anual) o vista ampliada: se rotulan todos; si no, uno por medio
    const lb = (i, v, y, c, force) => (force || todas || i % 2 === (n - 1) % 2 ? `<text x="${f2(Xi(i))}" y="${f2(y)}" text-anchor="middle" fill="${i === n - 1 ? '#fff' : c || '#9CB3CC'}" font-size="${fs}" font-weight="${i === n - 1 ? 800 : 600}">${esc(fm(v, true))}</text>` : '');
    let g = `<defs>${H.glowF(id, 1.8)}${S.vals.map((s, i) => `<linearGradient id="${id}a${i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${multi ? SCOL[i % 5] : '#5EA8FF'}" stop-opacity=".34"/><stop offset="1" stop-color="${multi ? SCOL[i % 5] : '#5EA8FF'}" stop-opacity="0"/></linearGradient>`).join('')}</defs>`;
    if (big) for (let i = 0; i < 4; i++) { const v = mn + (mx - mn) * (i + 0.5) / 4; g += `<line x1="${PL}" x2="${WW - PR}" y1="${f2(Y(v))}" y2="${f2(Y(v))}" stroke="rgba(100,155,220,.08)"/><text x="${WW - PR + 6}" y="${f2(Y(v) + 3)}" fill="#6F83A0" font-size="10">${esc(fm(v, true))}</text>`; }
    if (mn < 0 && mx > 0) g += `<line x1="${PL}" x2="${WW - PR}" y1="${f2(Y(0))}" y2="${f2(Y(0))}" stroke="rgba(255,255,255,.25)"/>`;
    if (stack) {
      const acc = Array(n).fill(0);
      S.vals.forEach((s, si) => { for (let i = 0; i < n; i++) { if (!esNum(s[i])) continue; const v = Math.max(0, s[i]), y1 = Y(acc[i] + v), y0 = Y(acc[i]); g += `<rect class="rda-nb${i === n - 1 ? ' rda-nb-last' : ''}" style="--i:${i}" x="${f2(Xi(i) - bw / 2)}" y="${f2(y1)}" width="${f2(bw)}" height="${f2(Math.max(1, y0 - y1 - 1.5))}" rx="2" fill="${SCOL[si % 5]}" fill-opacity="${i === n - 1 ? 1 : 0.72}"/>`; acc[i] += v; } });
      for (let i = 0; i < n; i++) if (acc[i] > 0) g += lb(i, acc[i], Y(acc[i]) - 4);
    } else if (type === 'bar') {
      const ns = S.vals.length, bs = bw / ns;
      S.vals.forEach((s, si) => {
        for (let i = 0; i < n; i++) {
          const v = s[i]; if (!esNum(v)) continue;
          const y = Y(Math.max(0, v)), h = Math.abs(Y(v) - Y(0)), neg = v < 0, last = i === n - 1;
          const fill = multi ? SCOL[si % 5] : neg ? (bueno < 0 ? '#10E07C' : '#FF3B30') : bueno < 0 ? (last ? '#FFD69A' : '#F5A623') : last ? '#9CF3FF' : '#3D6FE8';
          g += `<rect class="rda-nb${neg ? ' rda-nb-neg' : ''}${last ? ' rda-nb-last' : ''}" style="--i:${i}" x="${f2(Xi(i) - bw / 2 + si * bs)}" y="${f2(y)}" width="${f2(Math.max(1.5, bs - (ns > 1 ? 1 : 0)))}" height="${f2(Math.max(1.5, h))}" rx="2.5" fill="${fill}" fill-opacity="${last ? 1 : multi ? 0.78 : 0.6}"${last && !multi ? ` filter="url(#${id})"` : ''}/>`
            + (multi ? '' : lb(i, v, neg ? Y(v) + 11 : y - 4, neg ? (bueno < 0 ? '#7CE8B0' : '#FF9F94') : null));
        }
      });
    } else {
      S.vals.forEach((s, si) => {
        const c = multi ? SCOL[si % 5] : '#5EA8FF'; let d = '', corte = true, ini = -1, fin = -1;
        s.forEach((v, i) => { if (!esNum(v)) { corte = true; return; } d += (corte ? 'M' : 'L') + f2(Xi(i)) + ' ' + f2(Y(v)); corte = false; if (ini < 0) ini = i; fin = i; });
        if (d && type === 'area' && s.every((v, i) => esNum(v) || i < ini || i > fin)) g += `<path d="${d}L${f2(Xi(fin))} ${f2(HH - PB)}L${f2(Xi(ini))} ${f2(HH - PB)}Z" fill="url(#${id}a${si})" class="rda-area"/>`;
        if (d) g += `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" filter="url(#${id})" pathLength="1" class="rda-draw"/>`;
        s.forEach((v, i) => { if (!esNum(v)) return; g += `<circle cx="${f2(Xi(i))}" cy="${f2(Y(v))}" r="${i === n - 1 ? 3.6 : 2.2}" fill="${i === n - 1 ? '#fff' : c}"/>`; if (todas || (i + si) % 2 === (n - 1) % 2) g += lb(i, v, si % 2 ? Y(v) + 13 : Y(v) - 7, multi ? c : null, 1); });
      });
    }
    const ev = big ? 1 : 3;
    for (let i = 0; i < n; i++) if (todas || i % ev === (n - 1) % ev) g += `<text x="${f2(Xi(i))}" y="${HH - 5}" text-anchor="middle" fill="${i === n - 1 ? '#9CF3FF' : '#6F83A0'}" font-size="${big ? 10 : 8.5}">${esc(S.labs[i].replace('12M ', ''))}</text>`;
    g += `<g class="rda-hov" style="display:none"><rect class="rda-band" y="${PT - 6}" width="${f2((WW - PL - PR) / n)}" height="${HH - PT - PB + 6}" fill="rgba(94,168,255,.12)" stroke="rgba(156,195,255,.3)"/><line class="rda-gl" x1="${PL}" x2="${WW - PR}" stroke="rgba(255,255,255,.45)" stroke-dasharray="2 3"/></g><rect class="rda-hit" x="${PL}" y="0" width="${WW - PL - PR}" height="${HH}" fill="transparent"/>`;
    return `<svg viewBox="0 0 ${WW} ${HH}" role="img" aria-label="${esc(aria)}" data-n="${n}" data-pl="${PL}" data-pr="${PR}" data-w="${WW}" data-h="${HH}">${g}</svg>`;
  }

  // Tooltip (MQ nBindTip 1770-1783): período, cierre, valor de cada serie y las comparaciones del período señalado. Interanual = mismo período del año anterior
  // (4 atrás en trimestral y en 12 meses móviles; 1 atrás en anual); «Trimestral» solo en vista trimestral.
  function bindTip(host, S, def, X) {
    const sv = host.querySelector('svg'), hit = sv && sv.querySelector('.rda-hit'); if (!hit) return;
    const tip = host.querySelector('.rda-tip'), hv = sv.querySelector('.rda-hov'), band = hv.querySelector('.rda-band'), gl = hv.querySelector('.rda-gl');
    const n = +sv.dataset.n, W = +sv.dataset.w, pl = +sv.dataset.pl, pr = +sv.dataset.pr, h = +sv.dataset.h, per = S.per || 'q', u = S.unidad, multi = S.vals.length > 1;
    const mv = ev => {
      const r = sv.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width, i = H.clamp(Math.floor((x - pl) / ((W - pl - pr) / n)), 0, n - 1), m = S.meta[i];
      hv.style.display = ''; band.setAttribute('x', pl + (W - pl - pr) * i / n);
      const gy = (ev.clientY - r.top) * h / r.height; gl.setAttribute('y1', gy); gl.setAttribute('y2', gy);
      const ia = per === 'a' ? i - 1 : i - 4;
      const rows = S.vals.map((s, si) => {
        const v = s[i], dot = multi ? `<span style="color:${SCOL[si % 5]}">●</span> ${esc(S.names[si])} ` : '';
        if (!esNum(v)) return `<div>${dot}<b>sin dato</b></div>`;
        const cmp = (j, lab) => { if (j < 0) return ''; const t = dif(u, v, s[j]); return t === null ? '' : `<small>${lab} ${esc(S.labs[j])} ${t}</small>`; };
        return `<div>${dot}<b>${esc(fmt(u, v, X))}</b></div>${per === 'q' ? cmp(i - 1, 'Trimestral vs') : ''}${cmp(ia, 'Interanual vs')}`;
      }).join('');
      tip.innerHTML = `<small>${esc(m.t)} · cierre el ${esc(m.c)}</small>${rows}<small>${esc(unitLine(u, X))}</small>`;
      tip.style.display = 'block';
      const hr = host.getBoundingClientRect(), tw = Math.min(220, hr.width); tip.style.width = tw + 'px';
      tip.style.left = H.clamp(ev.clientX - hr.left - tw / 2, 0, hr.width - tw) + 'px'; tip.style.top = Math.max(0, ev.clientY - hr.top - tip.offsetHeight - 16) + 'px';
    };
    hit.addEventListener('pointermove', mv); hit.addEventListener('pointerdown', mv);
    hit.addEventListener('pointerleave', () => { hv.style.display = 'none'; tip.style.display = 'none'; });
  }

  // El gráfico de una tarjeta (o de la vista ampliada) con su tooltip: se dibuja y se engancha en el mismo paso.
  function pintarGrafico(host, c, extra) {
    const t = tipoDe(c), X = Object.assign({}, c.X, { type: t === 'hide' ? null : t }, extra || {});
    host.dataset.tipo = t === 'hide' ? defTipo(c.S) : t;
    host.innerHTML = chart(c.S, c.def, X) + '<div class="rda-tip"></div>';
    bindTip(host, c.S, c.def, c.X);
  }

  // ── tarjeta (MQ nCard 1784-1795) ──
  const EDGES = '<i class="rda-edge"></i><i class="rda-edge rda-b"></i>';
  const mono = t => String(t || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  function menuHTML(c) {
    const multi = c.S.vals.length > 1, ex = _tipo[c.id];
    return `<div class="rda-ncm" role="menu" aria-label="Tipo de gráfica"><h6>Tipo de gráfica</h6>${TIPOS.map(([t, l, ic]) => { const off = (t === 'stack' || t === 'comp') && !multi; return `<button type="button" role="menuitem" data-ct="${t}" class="${ex === t ? 'rda-on' : ''}" aria-pressed="${ex === t}"${off ? ` disabled title="${SOLO_VARIAS}"` : ''}><span>${ic} ${l}${off ? `<small>${SOLO_VARIAS}</small>` : ''}</span></button>`; }).join('')}<h6></h6><button type="button" role="menuitem" data-ct="hide" class="${ex === 'hide' ? 'rda-on' : ''}" aria-pressed="${ex === 'hide'}"><span>⊘ Ocultar gráfica</span></button></div>`;
  }
  function cardHTML(c, cu) {
    const { id, def, S, X } = c, nm = esc(def.nombre), off = _off[id] ? ' rda-nc-off' : '';
    if (S.pend) return `<div class="rda-nc rda-nc-p${off}" data-k="${id}" data-s="fl" style="--c:${cu.n}"><div class="rda-nc-h"><b>${nm}</b>${H.PEND}<span class="rda-nc-x"></span></div><p class="rda-nc-pend">${esc(S.pend)}</p>${EDGES}</div>`;
    const st = RN.kStats(S, CAT), bueno = def.bueno === -1 ? -1 : 1, last = S.labs[S.labs.length - 1], multi = S.vals.length > 1;
    const i = cu.l.length; cu.l.push({ u: S.unidad, v: st.ult, X });
    const dir = /^[+−]/.test(st.txtDelta) ? st.sentido : 'fl', dtot = cdir(st.total, bueno), dcg = cdir(st.cagr, bueno);
    const totTxt = st.total === null ? 'sin dato comparable' : LINEA.has(S.unidad) ? (dif(S.unidad, st.total, 0)) : P(st.total);
    const legend = multi ? `<div class="rda-lgd">${S.names.map((x, j) => `<span><i class="rda-b" style="--l:${SCOL[j % 5]}"></i>${esc(x)}</span>`).join('')}</div>` : '';
    const t = tipoDe(c), hid = t === 'hide' ? ' rda-nc-nochart' : '';
    return `<div class="rda-nc${off}${hid}" data-k="${id}" data-s="${dir}" style="--c:${cu.n}"><div class="rda-nc-h"><b>${nm}</b><i class="rda-nc-led" title="${dir === 'up' ? 'Mejoró frente al año anterior' : dir === 'dn' ? 'Empeoró frente al año anterior' : 'Sin cambio o sin dato comparable'}"></i><span class="rda-nc-x"><button type="button" class="rda-ib" data-menu aria-label="Tipo de gráfica" aria-haspopup="menu" aria-expanded="false">···</button><button type="button" class="rda-ib" data-exp aria-label="Ampliar">⤢</button></span></div>${menuHTML(c)}
      <div class="rda-nc-v"><span class="rda-nc-vn" data-cu="${i}">${esc(fmt(S.unidad, st.ult, X))}</span><small>${multi ? esc(S.names[0]) + ' · ' : ''}${esc(last)}</small></div>
      <div class="rda-nc-d"><span data-d="ant">vs año anterior <b class="${clsDe(dir)}">${esc(st.txtDelta)}</b></span>${st.cagr !== null ? `<span data-d="cagr">Crecimiento anual compuesto <b class="${clsDe(dcg)}">${P(st.cagr)}</b></span>` : ''}<span data-d="tot">Cambio total <b class="${clsDe(dtot)}">${esc(totTxt)}</b></span></div>
      <div class="rda-ch rda-nch" style="margin-top:6px"></div>${legend}
      <p class="rda-nc-f">${esc(frase(def, S, st, X))}</p>${EDGES}</div>`;
  }

  // El número de cada tarjeta cuenta desde cero hasta su valor (el HTML ya trae el valor final: sin movimiento o sin JS queda igual).
  function contar(box, lista) {
    if (H.RM || !lista.length) return;
    const els = lista.map((it, i) => box.querySelector(`[data-cu="${i}"]`));
    const t0 = performance.now(), dur = 900;
    const pinta = k => lista.forEach((it, i) => { const el = els[i]; if (el && el.isConnected && esNum(it.v)) el.textContent = fmt(it.u, it.v * k, it.X); });
    pinta(0);
    const step = now => { const k = Math.min(1, (now - t0) / dur); pinta(1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ── vista ampliada (MQ openModal 1800-1813): modal oscuro «n de N» con el gráfico grande, Copiar, Exportar y marca de agua ──
  // Recorre solo las tarjetas visibles y con datos. Respeta el tipo elegido en la tarjeta. Esc cierra, ← → navegan, un clic afuera cierra.
  let _mdl = null;   // { el, onKey, volver }
  function cerrarModal(devolverFoco) {
    if (!_mdl) return;
    document.removeEventListener('keydown', _mdl.onKey, true);
    const v = _mdl.volver; if (_mdl.pane) _mdl.pane.classList.remove('rda-mdl-up'); _mdl.el.remove(); _mdl = null;
    if (devolverFoco && v && v.isConnected) try { v.focus({ preventScroll: true }); } catch (_) { /* sin foco */ }
  }
  const visibles = box => (box._cards || []).filter(c => !c.S.pend && !_off[c.id]);
  function abrirModal(box, ctx, id, volver) {
    const L = visibles(box); let i = L.findIndex(c => c.id === id); if (i < 0) { cerrarModal(true); return; }
    const c = L[i], { S, def, X } = c, st = RN.kStats(S, CAT), bueno = def.bueno === -1 ? -1 : 1, emp = ctx.emp, multi = S.vals.length > 1;
    const dir = /^[+−]/.test(st.txtDelta) ? st.sentido : 'fl', dtot = cdir(st.total, bueno), dcg = cdir(st.cagr, bueno);
    const totTxt = st.total === null ? 'sin dato comparable' : LINEA.has(S.unidad) ? dif(S.unidad, st.total, 0) : P(st.total);
    const perL = (PERS.find(p => p[0] === _per) || PERS[0])[1], rango = S.labs[0] + ' a ' + S.labs[S.labs.length - 1];
    const t = tipoDe(c), tl = NOMBRE_TIPO[t === 'hide' ? defTipo(S) === 'line' ? 'line' : 'bar' : t];
    const prev = _mdl && _mdl.volver; cerrarModal(false);
    const host = box.closest('#rda') || document.body, el = document.createElement('div');
    el.className = 'rda-mdl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', def.nombre + ' · vista ampliada');
    el.innerHTML = `<div class="rda-apw"><div class="rda-halo"></div><div class="rda-ap" style="--c2:var(--lux)"><div class="rda-mh"><span class="rda-row"><button type="button" class="rda-ib" data-mp aria-label="Anterior">‹</button><b data-mt>${esc(def.nombre)}</b><span data-mn>${i + 1} de ${L.length}</span><button type="button" class="rda-ib" data-ms aria-label="Siguiente">›</button></span>
      <span class="rda-row"><span data-mper>${H.ddHTML([['PERIODICIDAD', PERS.map(([p, l]) => [p, l, ''])]], _per, { r: 1, pre: '▣ ' })}</span><button type="button" class="rda-btn" data-mcp>Copiar</button><button type="button" class="rda-btn rda-g" data-mex>Exportar</button><button type="button" class="rda-ib" data-mx aria-label="Cerrar">✕</button></span></div>
      <div class="rda-row rda-mv"><span class="rda-lm">${esc(mono(emp.ticker))}</span><b class="rda-mvn">${esc(fmt(S.unidad, st.ult, X))}</b><span class="${clsDe(dir)} rda-mvd">${esc(st.txtDelta)} vs año anterior</span><span class="rda-hint">${esc(emp.nombre || emp.ticker)} · ${esc(S.labs[S.labs.length - 1])}</span></div>
      <div class="rda-ch rda-mch" data-tipo="${t === 'hide' ? defTipo(S) : t}" style="margin-top:8px"></div>
      <div class="rda-ft2"><span>Cambio total <b class="${clsDe(dtot)}">${esc(totTxt)}</b></span>${st.cagr !== null ? `<span>Crecimiento anual compuesto <b class="${clsDe(dcg)}">${P(st.cagr)}</b></span>` : ''}<span style="color:var(--tt)">${esc(perL)} · ${esc(rango)} · ${esc(unitLine(S.unidad, X))} · ${esc(tl)}</span></div>
      ${multi ? `<div class="rda-lgd">${S.names.map((x, j) => `<span><i class="rda-b" style="--l:${SCOL[j % 5]}"></i>${esc(x)}</span>`).join('')}</div>` : ''}
      <p class="rda-nc-f" style="color:var(--ts)">${esc(frase(def, S, st, X))}</p><span class="rda-wm">CENTRO DE MANDO · RADAR</span></div></div>`;
    host.appendChild(el);
    // El panel de Cartera (.plov-pane) anima su entrada y por eso forma su propio nivel de apilamiento: sin esto, las pestañas de Cartera (z-index 2) se pintarían encima de la ventana.
    const pane = box.closest('.plov-pane'); if (pane) pane.classList.add('rda-mdl-up');
    const ch = el.querySelector('.rda-mch');
    pintarGrafico(ch, c, { big: true, w: Math.max(300, ch.clientWidth) });
    const go = j => abrirModal(box, ctx, L[(j + L.length) % L.length].id, volver || prev);
    el.querySelector('[data-mp]').onclick = () => go(i - 1);
    el.querySelector('[data-ms]').onclick = () => go(i + 1);
    el.querySelector('[data-mx]').onclick = () => cerrarModal(true);
    el.addEventListener('click', ev => { if (ev.target === el) cerrarModal(true); });
    H.ddInit(el.querySelector('[data-mper]'), k => { _per = k; pintar(box, ctx); abrirModal(box, ctx, id, volver || prev); });
    el.querySelector('[data-mcp]').onclick = () => {
      const d = S.unidad === 'B' || S.unidad === 'n' ? X.esc.d : 1, cab = ['Período'].concat(S.names.map(x => x + ' (' + unitLine(S.unidad, X) + ')'));
      const txt = [cab].concat(S.labs.map((l, j) => [l].concat(S.vals.map(s => (esNum(s[j]) ? nf(s[j] / d, 2) : 'sin dato'))))).map(r => r.join('\t')).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => H.toast('Datos copiados'), () => H.toast('No se pudo copiar'));
    };
    el.querySelector('[data-mex]').onclick = () => {
      const sv = ch.querySelector('svg'); if (!sv) return;
      const cl = sv.cloneNode(true); cl.querySelectorAll('.rda-hov,.rda-hit').forEach(x => x.remove()); cl.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); cl.setAttribute('font-family', 'Geist, system-ui, sans-serif');
      const [, , vw, vh] = cl.getAttribute('viewBox').split(' ').map(Number);
      cl.insertAdjacentHTML('afterbegin', `<rect x="0" y="0" width="${vw}" height="${vh}" fill="#060C16"/>`);
      cl.insertAdjacentHTML('beforeend', `<text x="${vw - 8}" y="${vh - 8}" text-anchor="end" fill="rgba(156,195,255,.3)" font-size="10" font-weight="700" letter-spacing="2">CENTRO DE MANDO · RADAR</text>`);
      H.dlSVG(cl, c.id + '-' + emp.ticker);
    };
    const onKey = ev => {
      if (ev.key === 'Escape') { if (el.querySelector('.rda-dd.rda-open')) { el.querySelector('.rda-dd.rda-open').classList.remove('rda-open'); } else cerrarModal(true); ev.stopPropagation(); ev.preventDefault(); }
      else if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.target.closest('.rda-dd')) { ev.stopPropagation(); ev.preventDefault(); go(i + (ev.key === 'ArrowLeft' ? -1 : 1)); }
      else if (ev.key === 'Tab') { const f = [...el.querySelectorAll('button:not([disabled])')].filter(b => b.offsetParent !== null); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (!el.contains(document.activeElement)) { ev.preventDefault(); a.focus(); } else if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
    };
    document.addEventListener('keydown', onKey, true);
    _mdl = { el, onKey, volver: volver || prev, pane };
    H.fxBind(el);
    el.querySelector('[data-mx]').focus({ preventScroll: true });
  }

  // ── V11 · tabla de estados financieros (maqueta: tablaRender 1814-1831, CSS 648-660 y 740-742) ──
  // Una fila por indicador (y por serie si compara varias) con los últimos 8 períodos de la periodicidad elegida; todo sale de las mismas series() que las tarjetas.
  const GRUPOS_T = [['Montos', u => u === 'B'], ['Porcentajes', u => u === '%'], ['Otras medidas (veces, días, millones, US$)', u => u !== 'B' && u !== '%']];
  const SUF_U = { x: 'veces', d: 'días', n: 'millones', u: 'por acción' };
  const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fcorta = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? +m[3] + ' ' + MES3[+m[2] - 1] + ' ' + m[1] : ''; };
  // Preferencias de la tabla de esta pantalla (no se guardan: se arma de nuevo cada vez). open[g] === false = grupo contraído. sort = rótulo del período; dir −1 = de mayor a menor.
  const _tb = { q: '', open: {}, sort: null, dir: -1, pct: false };
  let _ro = null, _todosOpen = false;
  // «Escudo» de cada período: verde si todos los trimestres que lo forman vienen de la presentación oficial (fuente «sec»); apagado si alguno viene de Yahoo Finance u otra fuente.
  function oficiales(hist, meta, per) {
    const tr = (hist && Array.isArray(hist.trimestres) ? hist.trimestres : []).slice().sort((a, b) => (a.fin < b.fin ? -1 : a.fin > b.fin ? 1 : 0));
    return meta.map(m => { const k = tr.findIndex(t => t.fin === m.fin), ini = per === 'q' ? k : k - 3; return k >= 0 && ini >= 0 && tr.slice(ini, k + 1).every(t => t.fuente === 'sec'); });
  }
  function tabla(host, cards, ctx, sv) {
    if (_ro) { _ro.disconnect(); _ro = null; }
    const hist = (ctx.datos || {}).historia, emp = ctx.emp, cur = monedaDe(ctx), labs = sv.labs.slice(-8), ok8 = oficiales(hist, sv.meta.slice(-8), _per);
    const filas = [];
    cards.forEach(c => {
      const S = c.S; if (S.pend || !S.labs.length) return;
      S.vals.forEach((v, i) => filas.push({ id: c.id, n: S.vals.length > 1 ? c.def.nombre + ' · ' + S.names[i] : c.def.nombre, u: S.unidad, bueno: c.def.bueno === -1 ? -1 : 1, full: v, labsFull: S.labs, v: labs.map(l => { const k = S.labs.indexOf(l); return k < 0 ? null : v[k]; }) }));
    });
    if (!filas.length) { host.innerHTML = ''; return; }
    const bd = escala(filas.filter(f => f.u === 'B').flatMap(f => f.v)), FM = { esc: bd, cur, short: true };
    const subn = (NSUB.find(s => s[0] === _sub) || ['', ''])[1], perL = (PERS.find(p => p[0] === _per) || PERS[0])[1];
    const fuentes = [...new Set(cards.filter(c => !c.S.pend && c.S.fuente).map(c => c.S.fuente.split(' · ')[0]))];
    const nOf = (f, i) => { const k = f.labsFull.indexOf(labs[i]); return { v: k < 0 ? null : f.full[k], b: k > 0 ? f.full[k - 1] : null }; };
    // variación contra el período anterior (aunque ese período quede fuera de la vista): puntos / veces / días en las razones, % relativo en el resto
    const varNum = (f, i) => { const { v, b } = nOf(f, i); if (!esNum(v) || !esNum(b)) return null; return LINEA.has(f.u) ? v - b : Math.abs(b) > 1e-9 ? (v / b - 1) * (b < 0 ? -1 : 1) : null; };
    const varTxt = (f, i) => { const { v, b } = nOf(f, i), t = dif(f.u, v, b); return t === null || t === 'sin base' ? '—' : t; };
    const idxS = () => (_tb.sort ? labs.indexOf(_tb.sort) : -1);
    const clave = (f, i) => (_tb.pct ? varNum(f, i) : f.v[i]);
    const ordenar = rows => {
      const i = idxS(); if (i < 0) return rows;
      return rows.map((f, k) => [f, k]).sort((a, b) => { const x = clave(a[0], i), y = clave(b[0], i), nx = !esNum(x), ny = !esNum(y); if (nx || ny) return nx && ny ? a[1] - b[1] : nx ? 1 : -1; return _tb.dir * (x - y) || a[1] - b[1]; }).map(p => p[0]);
    };
    const grupos = () => GRUPOS_T.map(([g, oku]) => [g, ordenar(filas.filter(f => oku(f.u) && (!_tb.q || f.n.toLowerCase().includes(_tb.q.toLowerCase()))))]).filter(x => x[1].length);
    const celda = (f, i, mx) => {
      if (_tb.pct) return `<td class="rda-tv ${clsDe(cdir(varNum(f, i), f.bueno))}">${esc(varTxt(f, i))}</td>`;
      const v = f.v[i], neg = esNum(v) && v < 0 ? (f.bueno < 0 ? 'rda-up' : 'rda-dn') : '', w = esNum(v) && mx > 0 ? Math.max(3, Math.round(Math.abs(v) / mx * 100)) : 0;
      return `<td class="rda-tv${i === labs.length - 1 ? ' rda-tl' : ''}${neg ? ' ' + neg : ''}" style="--w:${w}%">${esc(fmt(f.u, v, FM))}</td>`;
    };
    host.innerHTML = `<div class="rda-pn rda-tbp" style="--a:var(--cy-hi)" data-in><div class="rda-pt"><span>Estados financieros · <em>${esc(subn)}</em> ${H.info('Cada columna es un período. El escudo verde indica que ese período viene de la presentación oficial de la empresa; apagado, que alguna parte viene de otra fuente (Yahoo Finance) y no se cruzó con el comunicado.')}</span>
      <span class="rda-row"><input class="rda-srch" type="search" placeholder="Filtrar partida…" aria-label="Filtrar partidas" value="${esc(_tb.q)}" data-tq><button type="button" class="rda-btn" data-tall></button><button type="button" class="rda-btn" data-tset></button><button type="button" class="rda-btn rda-g" data-tdl>⤓ Descargar</button></span></div>
      <p class="rda-nt rda-tnote" data-tnote></p><div class="rda-tbw" data-tw></div><p class="rda-nt" data-tvacio hidden></p>
      <details class="rda-ac" data-fuente><summary>Fuente</summary><div>${esc(fuentes.length ? fuentes.join(' · ') : 'Estados trimestrales de la empresa')}${hist && hist.generado ? ', datos guardados · corte ' + esc(fcorta(hist.generado)) : ''}. Los montos de cada período se toman como se publicaron; si la empresa corrige un período anterior, la columna lo marca. ⛨ = período tomado de la presentación oficial.</div></details></div>`;
    const pn = host.querySelector('.rda-tbp'), wrap = host.querySelector('[data-tw]'), nota = host.querySelector('[data-tnote]'), vacio = host.querySelector('[data-tvacio]');
    const bAll = host.querySelector('[data-tall]'), bSet = host.querySelector('[data-tset]');
    let tocada = false;   // si la persona la deslizó, no se la vuelve a llevar al final
    const ajustar = () => { wrap.style.setProperty('--rda-pw', Math.max(70, Math.floor((wrap.clientWidth - 112 - 2) / 2)) + 'px'); if (!tocada) wrap.scrollLeft = wrap.scrollWidth; };
    const pintarT = () => {
      const G = grupos(), total = G.reduce((a, g) => a + g[1].length, 0), si = idxS(), sl = wrap.scrollLeft;
      let n = 0;
      const head = `<thead><tr><th class="rda-tn">Partida</th>${labs.map((l, i) => `<th aria-sort="${si === i ? (_tb.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" class="rda-tsb" data-ts="${esc(l)}">${esc(l)}${si === i ? `<i class="rda-sa">${_tb.dir < 0 ? '↓' : '↑'}</i>` : ''}</button><span class="rda-esc ${ok8[i] ? 'rda-v' : 'rda-nv'}" title="${ok8[i] ? 'Verificado: este período viene de la presentación oficial de la empresa.' : 'Sin cruzar con el comunicado oficial: este período viene, en parte o del todo, de Yahoo Finance.'}">⛨</span></th>`).join('')}</tr></thead>`;
      const body = G.map(([g, rows]) => {
        const cerrado = _tb.open[g] === false;
        return `<tr class="rda-tg"><td class="rda-tn"><button type="button" class="rda-tgb" data-g="${esc(g)}" aria-expanded="${!cerrado}"><i>${cerrado ? '▸' : '▾'}</i><span class="rda-tgt">${esc(g.split(' (')[0])}</span>${g.includes(' (') ? `<small class="rda-tgs">(${esc(g.split(' (').slice(1).join(' ('))}</small>` : ''}<span class="rda-tgn">${rows.length}</span></button></td>${labs.map(() => '<td></td>').join('')}</tr>` + (cerrado ? '' : rows.map(f => {
          const mx = Math.max(0, ...f.v.filter(esNum).map(Math.abs));
          return `<tr class="rda-tr" data-id="${esc(f.id)}" data-g="${esc(g)}" style="--i:${n++}"><td class="rda-tn">${esc(f.n)}${SUF_U[f.u] ? `<small>${SUF_U[f.u]}</small>` : ''}</td>${labs.map((l, i) => celda(f, i, mx)).join('')}</tr>`;
        }).join(''));
      }).join('');
      wrap.innerHTML = `<table class="rda-tb">${head}<tbody>${body}</tbody></table>`;
      wrap.scrollLeft = sl;
      nota.textContent = total + (total === 1 ? ' partida' : ' partidas') + ' · ' + perL + ' · ' + labs[0] + ' a ' + labs[labs.length - 1] + (filas.some(f => f.u === 'B') ? ' · montos en ' + cur + (bd.l ? ', ' + bd.l : '') : '');
      bAll.textContent = G.some(g => _tb.open[g[0]] === false) ? 'Expandir todo' : 'Contraer todo';
      bSet.textContent = 'Ajustes · ' + (_tb.pct ? 'variación' : 'valores'); bSet.setAttribute('aria-pressed', _tb.pct); bSet.classList.toggle('rda-on', _tb.pct);
      bSet.title = 'Ajustes: mostrar los valores o la variación contra el período anterior';
      vacio.hidden = total > 0; vacio.textContent = total ? '' : 'Ninguna partida coincide con «' + _tb.q + '».';
    };
    pintarT(); ajustar(); wrap.scrollLeft = wrap.scrollWidth;   // en el celular se ve primero lo más nuevo
    if (typeof ResizeObserver !== 'undefined') { _ro = new ResizeObserver(ajustar); _ro.observe(wrap); }
    setTimeout(() => pn.removeAttribute('data-in'), 1800);      // la entrada de filas se anima una sola vez
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(e => wrap.addEventListener(e, () => { tocada = true; }, { passive: true }));
    host.querySelector('[data-tq]').addEventListener('input', ev => { _tb.q = ev.target.value; pintarT(); });
    bAll.addEventListener('click', () => { const G = grupos(), cerrar = !G.some(g => _tb.open[g[0]] === false); G.forEach(g => { _tb.open[g[0]] = cerrar ? false : true; }); pintarT(); });
    bSet.addEventListener('click', () => { _tb.pct = !_tb.pct; pintarT(); });
    wrap.addEventListener('click', ev => {
      const g = ev.target.closest('[data-g].rda-tgb'), t = ev.target.closest('[data-ts]');
      if (g) { _tb.open[g.dataset.g] = _tb.open[g.dataset.g] === false; pintarT(); }
      else if (t) { const l = t.dataset.ts; if (_tb.sort !== l) { _tb.sort = l; _tb.dir = -1; } else if (_tb.dir < 0) _tb.dir = 1; else _tb.sort = null; pintarT(); }
    });
    host.querySelector('[data-tdl]').addEventListener('click', () => {
      const u = f => (f.u === 'B' ? unitLine('B', FM) : unitLine(f.u, FM)), d = f => (f.u === 'B' ? bd.d : f.u === 'n' ? 1e6 : 1);
      const rows = grupos().flatMap(g => g[1]).map(f => [f.n, u(f)].concat(f.v.map(v => (esNum(v) ? nf(v / d(f), 2) : 'sin dato'))));
      H.dlCSV([['Partida', 'Unidad'].concat(labs)].concat(rows), 'estados-' + emp.ticker + '-' + _sub);
    });
  }
  // «Todos los indicadores (con fuente)»: la lista de siempre de radar.js (fuente, historial y «reportar»), la misma función que le pasa a la ficha en ctx.legacy: no se copia, se llama.
  function todos(box, ctx) {
    if (typeof ctx.legacy !== 'function') return;
    const det = document.createElement('details'); det.className = 'rda-ac rda-todos'; det.setAttribute('data-todos', '');
    det.innerHTML = '<summary>Todos los indicadores (con fuente)</summary><div data-todos-body></div>';
    box.appendChild(det);
    const body = det.querySelector('[data-todos-body]');
    const llenar = () => { if (!body.dataset.l) { body.dataset.l = '1'; body.innerHTML = ctx.legacy(); } };
    det.addEventListener('toggle', () => { _todosOpen = det.open; if (det.open) llenar(); });
    if (_todosOpen) { det.open = true; llenar(); }
  }

  // ── panel ──
  function actualizarOcultas(box) {
    const n = box.querySelectorAll('.rda-nc.rda-nc-off').length, t = box.querySelector('[data-offn]');
    if (t) { t.textContent = n ? n + (n === 1 ? ' gráfica oculta' : ' gráficas ocultas') + ' con «Elegir gráficas».' : ''; t.hidden = !n; }
  }
  function cerrarMenus(salvo) { document.querySelectorAll('#rda .rda-ncm.rda-open').forEach(m => { if (m === salvo) return; m.classList.remove('rda-open'); const b = m.parentElement && m.parentElement.querySelector('[data-menu]'); if (b) b.setAttribute('aria-expanded', 'false'); }); }
  function cerrarPick() { document.querySelectorAll('#rda .rda-pick.rda-open').forEach(p => { p.classList.remove('rda-open'); const b = document.querySelector('#rda [data-pickb]'); if (b) b.setAttribute('aria-expanded', 'false'); }); }
  // Un clic afuera o Esc cierran el menú de tipo y «Elegir gráficas» (se registra una sola vez).
  document.addEventListener('click', ev => {
    if (!ev.target.closest || !ev.target.closest('.rda-ncm,[data-menu]')) cerrarMenus(null);
    if (!ev.target.closest('.rda-pick,[data-pickb]')) cerrarPick();
  });
  // Esc cierra primero lo que esté abierto (captura + stopPropagation: si no, el Esc también cerraría la ventana de Cartera entera).
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || _mdl) return;
    if (!document.querySelector('#rda .rda-ncm.rda-open,#rda .rda-pick.rda-open')) return;
    cerrarMenus(null); cerrarPick(); ev.stopPropagation(); ev.preventDefault();
  }, true);

  function pintar(box, ctx) {
    cerrarMenus(null);
    const d = ctx.datos || {}, emp = ctx.emp, cur = monedaDe(ctx), sc = { emp, kpis: d.kpis, manual: d.manual, mercado: d.mercado }, hist = d.historia;
    const ser = (id, per) => RN.serie(hist, id, per, sc);
    // rango de cada periodicidad, tomado de las ventas (todas las empresas las tienen)
    const rango = per => { const s = ser('ven', per); return s.labs.length ? s.labs[0].replace('12M ', '') + ' a ' + s.labs[s.labs.length - 1].replace('12M ', '') : ''; };
    const sv = ser('ven', _per), vacio = !sv.labs.length;
    const cards = [];
    let cuerpo = '', pick = '';
    const cu = { l: [], n: 0 };
    if (vacio) {
      cuerpo = sv.pend === 'sin datos todavía'
        ? `<div class="rda-pn rda-aviso" style="--a:var(--warn)"><p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Todavía no llegaron los estados financieros.</b></p><p class="rda-nt">Sin ellos no se puede armar esta sección; no se muestra nada inventado.</p></div>`
        : `<div class="rda-pn rda-aviso" style="--a:var(--warn)"><p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Con esta periodicidad no hay datos suficientes.</b></p><p class="rda-nt">${esc(sv.pend || '')}. Probá con otra periodicidad.</p></div>`;
    } else {
      const banco = ser('dn', 'q').na === true;
      const ids = Object.keys(CAT).filter(id => (CAT[id].sub.includes(_sub) || (banco && _sub === 'ese' && id === 'roe')) && !(CAT[id].solo && CAT[id].solo !== _per));
      ids.forEach(id => {
        const S = ser(id, _per); if (S.na) return;
        const X = { esc: S.unidad === 'n' ? { d: 1e6, s: 'M', l: 'millones' } : escala(S.vals.flat()), cur };
        S.per = _per; cu.n = cards.length;
        const c = { id, def: CAT[id], S, X }; cards.push(c);
        c.html = cardHTML(c, cu);
      });
      cuerpo = cards.length ? `<div class="rda-ng">${cards.map(c => c.html).join('')}</div><p class="rda-nt" data-offn hidden></p>` : `<div class="rda-pn rda-aviso" style="--a:var(--tt)"><p class="rda-nt">No hay indicadores de este grupo para esta empresa.</p></div>`;
      if (cards.length) pick = `<button type="button" class="rda-btn" data-pickb aria-haspopup="true" aria-expanded="false">▦ Elegir gráficas</button><div class="rda-pick" role="group" aria-label="Gráficas que se muestran">${cards.map(c => `<label>${esc(c.def.nombre)}<input type="checkbox" data-pk="${c.id}"${_off[c.id] ? '' : ' checked'}></label>`).join('')}</div>`;
    }
    box._lista = cu.l; box._cards = cards;
    const barra = `<div class="rda-nbar">${H.sw(NSUB, _sub, 1)}<span class="rda-row"><span class="rda-row" data-nx>${pick}</span><span data-perdd>${H.ddHTML([['PERIODICIDAD', PERS.map(([p, l]) => [p, l, rango(p) || 'sin datos'])]], _per, { r: 1, pre: '▣ ' })}</span><span class="rda-hint">${esc(vacio ? '' : rango(_per))}</span></span></div>`;
    box.innerHTML = barra + cuerpo + '<div class="rda-mt" data-tbl></div>';
    const nb = box.querySelector('.rda-nbar');
    H.swInit(nb.querySelector('.rda-sw'), k => { _sub = k; pintar(box, ctx); });
    H.ddInit(nb, k => { _per = k; pintar(box, ctx); });
    // «Elegir gráficas»: las casillas muestran u ocultan la tarjeta en su lugar (sin volver a pintar nada: la grilla no salta) y se recuerdan.
    const pb = nb.querySelector('[data-pickb]'), pk = nb.querySelector('.rda-pick');
    if (pb) {
      pb.addEventListener('click', ev => { ev.stopPropagation(); const ab = pk.classList.toggle('rda-open'); pb.setAttribute('aria-expanded', ab); });
      pk.querySelectorAll('[data-pk]').forEach(ck => ck.addEventListener('change', () => {
        const id = ck.dataset.pk, el = box.querySelector(`.rda-nc[data-k="${id}"]`);
        if (ck.checked) delete _off[id]; else _off[id] = true;
        guardarLS(KO, _off); if (el) el.classList.toggle('rda-nc-off', !ck.checked); actualizarOcultas(box);
      }));
    }
    box.querySelectorAll('.rda-nc').forEach(el => {
      const c = cards.find(x => x.id === el.dataset.k); if (!c || c.S.pend) return;
      const host = el.querySelector('.rda-nch'); pintarGrafico(host, c);
      const menu = el.querySelector('.rda-ncm'), btn = el.querySelector('[data-menu]');
      btn.addEventListener('click', ev => { ev.stopPropagation(); cerrarPick(); cerrarMenus(menu); const ab = menu.classList.toggle('rda-open'); btn.setAttribute('aria-expanded', ab); });
      menu.querySelectorAll('[data-ct]').forEach(b => b.addEventListener('click', ev => {
        ev.stopPropagation(); if (b.disabled) return;
        const t = b.dataset.ct; if (_tipo[c.id] === t) delete _tipo[c.id]; else _tipo[c.id] = t;
        guardarLS(KT, _tipo);
        el.classList.toggle('rda-nc-nochart', tipoDe(c) === 'hide'); pintarGrafico(host, c);
        menu.querySelectorAll('[data-ct]').forEach(x => { const on = _tipo[c.id] === x.dataset.ct; x.classList.toggle('rda-on', on); x.setAttribute('aria-pressed', on); });
        menu.classList.remove('rda-open'); btn.setAttribute('aria-expanded', 'false'); btn.focus({ preventScroll: true });
      }));
      el.querySelector('[data-exp]').addEventListener('click', ev => { ev.stopPropagation(); cerrarMenus(null); abrirModal(box, ctx, c.id, ev.currentTarget); });
    });
    actualizarOcultas(box);
    if (cards.length) tabla(box.querySelector('[data-tbl]'), cards, ctx, sv); else if (_ro) { _ro.disconnect(); _ro = null; }
    todos(box, ctx);
    H.fxBind(box);
    contar(box, box._lista || []);
  }

  function montar(host, ctx) {
    if (!ctx || !ctx.emp) return;
    cerrarModal(false);
    host.innerHTML = '<div data-num></div>';
    pintar(host.querySelector('[data-num]'), ctx);
  }

  window.RadarNumerosUI = { montar, chart, fmt, escala, NSUB, PERS, TIPOS };
  if (window.RadarFicha && window.RadarFicha.registrarPanel) window.RadarFicha.registrarPanel('num', montar);
})();
