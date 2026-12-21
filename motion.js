'use strict';
// ════════════════════════════════════════════════════════════════════════
// MOTION — sistema único de movimiento de Centro de Mando.
// Tokens (duraciones/easings) en styles.css :root (--dur-*, --ease-out-quart, --motion-rise,
// --motion-stagger): este archivo los lee de ahí, no define números propios.
// Solo opacity/transform. Todo se apaga con prefers-reduced-motion (se chequea en cada llamada).
//
//   CMMotion.enterPanel(panel)   entrada en cascada de las tarjetas visibles (≤8) al cambiar de sección
//   CMMotion.countUp(el, {from}) count-up corto (≤400 ms) de un número; termina en el texto exacto original
//   CMMotion.numFrom(texto)      valor numérico del primer número del texto (o null)
//   CMMotion.quiet(ms)           ventana en la que las listas no animan altas (render masivo de sección/overlay)
//   (automático) marcar casilla → pop + destello con el color de la sección · botón principal → onda · alta de 1-2 filas en una lista → entrada de la fila · totales → descifrado (descifrar.js)
// ════════════════════════════════════════════════════════════════════════
const CMMotion = (() => {
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(mq && mq.matches);
  const canAnimate = () => !reduced() && typeof Element.prototype.animate === 'function';

  // ── Tokens (leídos una vez de :root) ──
  let _tok = null;
  function tok() {
    if (_tok) return _tok;
    const cs = getComputedStyle(document.documentElement);
    const ms = (n, d) => { const v = parseFloat(cs.getPropertyValue(n)); return isFinite(v) ? v : d; };
    _tok = {
      fast: ms('--dur-fast', 150), base: ms('--dur-base', 220), slow: ms('--dur-slow', 300),
      rise: ms('--motion-rise', 8), stagger: ms('--motion-stagger', 28),
      ease: (cs.getPropertyValue('--ease-out-quart') || '').trim() || 'cubic-bezier(0.25, 1, 0.5, 1)',
    };
    return _tok;
  }

  let _quietUntil = 0;
  // Mientras dura, <html> lleva .mo-in: habilita las animaciones de dibujo (medidor/barras de Presupuesto) que no deben repetirse en re-renders.
  let _quietTimer = 0, _win = 0;
  const quiet = ms => {
    _quietUntil = Math.max(_quietUntil, performance.now() + ms);
    const root = document.documentElement; if (!root.classList.contains('mo-in')) _win++;   // ventana de entrada nueva
    root.classList.add('mo-in');
    clearTimeout(_quietTimer);
    _quietTimer = setTimeout(() => root.classList.remove('mo-in'), Math.max(0, _quietUntil - performance.now()) + 50);
  };
  const isQuiet = () => performance.now() < _quietUntil;
  // Dibujos de entrada (medidor/barras de Presupuesto): devuelve los ms transcurridos desde el 1.er dibujo de `key` en esta ventana de entrada
  // (0 la primera vez) o null fuera de la ventana. El render que repite el DOM dentro de la ventana (la sección se pinta dos veces al entrar)
  // retoma la animación donde iba (animation-delay negativo = --age), así no reinicia; fuera de la ventana (guardados) no anima.
  const _seen = {}, _t0 = {};
  const drawAge = key => {
    if (!document.documentElement.classList.contains('mo-in')) return null;
    const now = performance.now();
    if (_seen[key] !== _win) { _seen[key] = _win; _t0[key] = now; return 0; }
    const age = now - _t0[key];
    return age < 900 ? Math.round(age) : null;
  };
  quiet(2500); // arranque: el primer render de todo no se anima

  // ── 1. Entrada en cascada de sección (HUD C2, fiel a la maqueta) ─────
  // Sin fantasma de salida (2026-11-24: el clon de la sección vieja no copiaba el scroll de #app y tapaba la nueva).
  // Pieza por pieza, como la maqueta pero más corta (la sección tiene que verse enseguida):
  //   cabecera (título, frase, título, frase): entra desde la izquierda (-12 px, 320 ms), 55 ms entre piezas;
  //   tarjetas visibles (≤8): suben 16 px con el borde y el brillo del color de la sección (card-cascade en styles.css),
  //   desde los 110 ms y 55 ms entre una y otra (tope 385 ms); a los ~230 ms de arrancar cada una ya está opaca.
  // Las de bajo el pliegue no se escalonan (las revela el scroll). Un re-render posterior no re-anima: .cx-in se quita al terminar.
  const MAX_ENTER = 8, HD_STEP = 55, HD_MS = 320, CX_BASE = 110, CX_STEP = 55, CX_CAP = 385, CX_MS = 620;
  const HD_SEL = ':scope > .page-header, :scope > .tab-header, :scope > .affirmation-strip';
  function enterPanel(panel) {
    quiet(700);
    const tk = panel && panel.id ? panel.id.replace('tab-', '') : '';   // tarjeta Tendencias (D5): se dibuja al entrar a su sección
    const vida = !!panel && !!TEND_CFG[tk];
    if (!panel || !canAnimate()) { if (vida) renderTendencias(tk, false); return 0; }
    const vh = window.innerHeight || document.documentElement.clientHeight;
    // La cascada aplica SOLO a los nodos presentes ahora: .cx-in (con su --cx-d) se quita al terminar; un re-render posterior no re-anima.
    clearTimeout(panel._cxT);
    panel.querySelectorAll('.card.cx-in').forEach(c => { c.classList.remove('cx-in'); c.style.removeProperty('--cx-d'); });
    if (panel._hdA) panel._hdA.forEach(a => a.cancel());
    const hd = [], els = [];
    for (const el of panel.querySelectorAll(HD_SEL)) { const r = el.getBoundingClientRect(); if (r.width && r.height && r.top < vh) hd.push(el); }
    for (const el of panel.querySelectorAll('.card')) {
      if (els.length >= MAX_ENTER) break;
      if (el.parentElement && el.parentElement.closest('.card')) continue; // tarjeta anidada
      if (el.classList.contains('sr-armed') && !el.classList.contains('sr-in')) continue; // bajo el pliegue: la revela el scroll
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.top > vh * 0.92) continue;
      els.push(el);
    }
    panel._hdA = hd.map((el, i) => el.animate(
      [{ opacity: 0, transform: 'translateX(-12px)' }, { opacity: 1, transform: 'none' }],
      { duration: HD_MS, delay: i * HD_STEP, easing: 'ease-out', fill: 'backwards' }));
    els.forEach((el, i) => { el.style.setProperty('--cx-d', Math.min(CX_CAP, CX_BASE + i * CX_STEP) + 'ms'); el.classList.add('cx-in'); });
    const cx = els;
    if (cx.length) panel._cxT = setTimeout(() => cx.forEach(c => { c.classList.remove('cx-in'); c.style.removeProperty('--cx-d'); }), CX_CAP + CX_MS + 150);   // la animación más larga + margen
    // Lo que mide o dibuja (Tendencias, totales que se descifran, mini gráficos) arranca después del primer cuadro pintado: así no frena
    // la aparición de la sección, y en ese cuadro sus tarjetas/tira todavía están en opacidad 0 (la cascada), así que no se ve el cambio.
    const tot = new Map([...panel.querySelectorAll(NUM_SEL)].map(el => [el, el._dx ? el._dx.final : el.textContent]));   // valor al entrar
    requestAnimationFrame(() => setTimeout(() => {
      if (!panel.classList.contains('active')) return;   // ya se fue a otra sección
      // Primero la tarjeta Tendencias: su alto (hasta 4 métricas) mueve lo que tiene debajo, y el descifrado de los totales decide si el número
      // está en pantalla midiendo su posición; con el layout ya armado no empieza un descifrado que después queda bajo el pliegue.
      if (vida) renderTendencias(tk, true);
      // Totales: descifrado completo al entrar (descifrar.js).
      // Si en el medio se escribió un valor nuevo (guardar, sync), ese ya hizo su propio descifrado: no se lo vuelve a cifrar.
      for (const [el, v0] of tot) if (el.isConnected && el.getClientRects().length && (el._dx ? el._dx.final : el.textContent) === v0) { if (window.cmDescifrar) cmDescifrar(el, el.textContent, { full: true }); else countUp(el, { from: 0 }); }
    }, 0));
    return els.length;
  }

  // ── 1c. Tarjetas «Tendencias» por sección (HUD D5, fiel a la maqueta) ────
  // Una tarjeta en cada sección, con la MISMA función de dibujo y animación y distintas series (TEND_CFG):
  //   Finanzas: Patrimonio, Balance del mes, Ingreso, Gasto diario, Rendimiento de cartera y Hábitos de finanzas · Conocimiento: Horas de estudio y Hábitos de estudio
  //   · Vida: % de hábitos de Vida cumplidos por día (30 días) · IA: Hábitos de IA
  //   · Salud: % de hábitos de salud por día (30 días), entrenamientos por semana (8 semanas), Energía y Sueño (30 días).
  //   Estas tarjetas reemplazaron a las tiras de 4 KPIs chicos de cada sección: lo que la tira mostraba y la tarjeta no, vive ahora acá
  //   (hábitos, balance, energía, sueño); lo que ya estaba en otro lado (gasto vs promedio, objetivos del mes, tareas vencidas) no se repite.
  // Cada fila tiene número grande, comparación y un mini gráfico que se dibuja de izquierda a derecha con una luz en la punta;
  // al pasar el mouse o apoyar el dedo muestra fecha y valor. Solo datos con fecha propia dentro del período, sin rellenos:
  // patrimonio = registros diarios (S.nwHistory, solo los del cálculo actual c:1);
  // gasto = movimientos por día con la misma regla que Reportes (_repGastos: neto de reintegros, sin cuotas de tarjeta del día 1);
  // estudio = minutos del Pomodoro (S.pomodoroHistory);
  // ingreso = ingresos de los 30 días acumulados día a día (misma regla que Reportes: _repEsIngreso);
  // rendimiento de cartera = serie diaria de IOL (Rendimiento.serieIol, en pesos), 30 días, sin tocar aportes/retiros;
  // balance del mes = ingresos − gastos hasta hoy (JARVIS_INTEL.monthBalanceTrend → _monthlyFin), comparado con el mes anterior hasta el mismo día;
  //   energía y sueño = registro diario del bienestar (_wbVal), promedio de los 30 días con registro;
  //   hábitos = habitHeatDay (mismo criterio que el mapa de calor: un día sin hábitos programados no tiene punto, no es 0 %);
  // entrenamientos = días marcados «hecho» en el hábito de entrenamiento de Salud (_gymDays, el mismo registro que usa la sección).
  // La comparación con el tramo anterior solo aparece si hay registros de ese tramo (si no, compararía contra días sin registrar).
  // Se pinta al ENTRAR a la sección (enterPanel) y al volver a la app; guardar no la re-anima. La luz late solo mientras la tarjeta
  // está en pantalla; con «reducir movimiento» queda quieta.
  const TEND_N = 30, TEND_DRAW = 1500, TEND_STAG = 180;
  const TEND_CFG = {
    vida: { datos: () => tendHabitos(), per: 'últimos 30 días' },
    finanzas: { datos: () => tendFinanzas(), per: 'últimos 30 días' },
    conocimiento: { datos: () => tendEstudio(), per: 'últimos 30 días' },
    ia: { datos: () => tendIA(), per: 'últimos 30 días' },
    salud: { datos: () => tendSalud(), per: 'últimas 8 semanas' },
  };
  const TEND_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const tFecha = d => (+d.slice(8, 10)) + ' ' + TEND_MES[+d.slice(5, 7) - 1];
  const tPesos = v => (v < 0 ? '-$' : '$') + fmtNum(Math.abs(Math.round(v)));
  const tHoras = v => fmtNum(v, Math.abs(v) >= 100 ? 0 : 1) + ' h';
  const tPct = v => fmtNum(v, 0) + '%';
  const tHex = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
  const tEase = x => { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); };
  const tRango = (a, d) => (a.slice(5, 7) === d.slice(5, 7) ? String(+a.slice(8, 10)) : tFecha(a)) + '–' + tFecha(d);

  // Contexto del período de 30 días (desde/hoy, 30 días anteriores y la lista de días).
  function tendCtx() {
    const R = window.CMReportes, hoy = getActiveDate();
    const desde = R.repSumarDias(hoy, -(TEND_N - 1)), pDesde = R.repSumarDias(hoy, -(2 * TEND_N - 1)), pHasta = R.repSumarDias(hoy, -TEND_N);
    const dias = []; for (let i = 0; i < TEND_N; i++) dias.push(R.repSumarDias(desde, i));
    return { R, hoy, desde, pDesde, pHasta, dias };
  }
  // Gasto y estudio: promedio por día. Se cuenta desde el primer registro (antes no se registraba: no son días en cero).
  // Cada punto del gráfico = promedio por día de la semana que termina ese día (solo semanas enteras con registro).
  function tendPorDia(x, o, valDia, prim, antTot, fmt, bueno) {
    const { R, hoy, desde, pDesde, dias } = x;
    if (!prim || prim > hoy) return Object.assign(o, { pts: [], val: '—', vacio: o.sinDatos });
    const base = prim > desde ? prim : desde, nDias = R.repDiasEntre(base, hoy) + 1;
    let tot = 0; dias.forEach(d => { if (d >= base) tot += valDia(d); });
    const prom = tot / nDias;
    o.val = fmt(prom); o.unidad = '/día'; o.aria = ' (promedio por día de cada semana)';
    o.pts = dias.filter(d => R.repSumarDias(d, -6) >= prim).map(d => {
      const a = R.repSumarDias(d, -6); let s = 0; for (let i = 0; i < 7; i++) s += valDia(R.repSumarDias(a, i));
      return { d, v: s / 7, tip: tRango(a, d) + ' · ' + fmt(s / 7) + '/día' };
    });
    if (!(tot > 0)) o.vacio = o.sinDatos;
    else if (o.pts.length < 2) o.vacio = 'Con una semana de registros se dibuja la tendencia';
    if (tot > 0 && prim <= pDesde && antTot() > 0) {
      const ant = antTot() / TEND_N;
      o.dl = o.k === 'gas' ? { n: (prom - ant) / ant * 100, txt: fmtNum(Math.abs((prom - ant) / ant * 100), 1) + '%' } : { n: Math.round((prom - ant) * 10) / 10, txt: fmt(Math.abs(prom - ant)) };
      o.dl.sub = 'vs 30 días previos'; o.dl.bueno = bueno(o.dl.n);
    }
    return o;
  }
  function tendFinanzas() {
    const x = tendCtx(), { R, hoy, desde, pDesde, pHasta } = x;
    // Patrimonio: cada punto es un registro diario.
    const nw = (S.nwHistory || []).filter(p => p && p.c === 1 && p.date >= desde && p.date <= hoy && isFinite(+p.value))
      .slice().sort((a, b) => a.date.localeCompare(b.date)).map(p => ({ d: p.date, v: +p.value, tip: tFecha(p.date) + ' · ' + tPesos(+p.value) }));
    const pat = { k: 'pat', lbl: 'Patrimonio', col: '#16B364', pts: nw, fmt: tPesos, val: nw.length ? tPesos(nw[nw.length - 1].v) : '—', dl: null,
      desc: 'Tu patrimonio total de cada día que lo registraste; el número es el último valor.' };
    if (nw.length >= 2) {
      const a = nw[0].v, b = nw[nw.length - 1].v;
      pat.dl = a > 0 ? { n: (b - a) / a * 100, txt: fmtNum(Math.abs((b - a) / a * 100), 1) + '%' } : { n: b - a, txt: tPesos(Math.abs(b - a)).replace('-', '') };
      pat.dl.sub = 'desde el ' + tFecha(nw[0].d); pat.dl.bueno = pat.dl.n >= 0;
    } else pat.vacio = nw.length ? 'Falta otro día de registro para ver la tendencia' : 'Todavía no hay registros del patrimonio en estos 30 días';
    const gd = { transactions: S.transactions || [], cardCharges: S.cardCharges || [] }, gMap = {};
    const gDia = d => (d in gMap) ? gMap[d] : (gMap[d] = _repGastos(gd, { desde: d, hasta: d }, true).total);
    const gPrim = typeof _repGastos === 'function' ? gd.transactions.reduce((m, t) => (_repEsGasto(t) && t.date && (!m || t.date < m)) ? t.date : m, null) : null;
    const gas = tendPorDia(x, { k: 'gas', lbl: 'Gasto diario', col: '#F43F5E', fmt: tPesos, dl: null, sinDatos: 'No hay gastos registrados en los últimos 30 días',
      desc: 'Lo que gastaste por día, promedio desde tu primer gasto registrado; cada punto es el promedio de esa semana. Descuenta reintegros y no incluye las cuotas de tarjeta del día 1.' },
      gDia, gPrim, () => _repGastos(gd, { desde: pDesde, hasta: pHasta }, true).total, tPesos, n => n <= 0);
    // Orden pensado para la cuadrícula 2×3: Patrimonio | Balance · Ingreso | Gasto · Rendimiento | Hábitos (ingreso y gasto, lado a lado).
    return [pat, tendBalance(x), tendIngreso(x, gd), gas, tendRend(x)].concat(tendHabOpc(x, 'habf', 'Hábitos de finanzas', '#F59E0B', 'finanzas'));
  }
  // Ingreso: lo ingresado en los 30 días, con la misma regla de Reportes (_repEsIngreso: en pesos, sin reintegros ni ventas de cartera).
  // Llega en pocos días grandes → no es un promedio por día (sería una línea casi plana): cada punto es el ACUMULADO hasta ese día y el número es el
  // total, como el Balance del mes. Se compara contra los 30 días previos solo si ya había registros antes de ese tramo (si no, compararía contra días sin anotar).
  function tendIngreso(x, gd) {
    const { dias, pDesde, pHasta } = x, porDia = {};
    let prim = null;
    gd.transactions.forEach(t => {
      if (!t || !t.date || !(_repEsIngreso(t) || _repEsGasto(t))) return;
      if (!prim || t.date < prim) prim = t.date;
      if (_repEsIngreso(t)) porDia[t.date] = (porDia[t.date] || 0) + (+t.amount || 0);
    });
    const o = { k: 'ing', lbl: 'Ingreso', col: '#A3E635', fmt: tPesos, dl: null, pts: [], val: '—', prevTxt: 'sin datos de los 30 días previos',
      desc: 'Lo que ingresó en los últimos 30 días (sueldos, cobros; sin reintegros ni ventas de cartera). Cada punto es lo acumulado hasta ese día; el número es el total.' };
    let acu = 0; o.pts = dias.map(d => { acu += porDia[d] || 0; return { d, v: acu, tip: tFecha(d) + ' · ' + tPesos(acu) }; });
    if (!(acu > 0)) { o.pts = []; o.vacio = 'No hay ingresos registrados en los últimos 30 días'; return o; }
    o.val = tPesos(acu);
    let ant = 0; for (const d in porDia) if (d >= pDesde && d <= pHasta) ant += porDia[d];
    if (prim && prim <= pDesde) { const dn = acu - ant; o.dl = { n: dn, txt: tPesos(Math.abs(dn)).replace('-', ''), sub: 'vs 30 días previos', bueno: dn >= 0 }; }
    return o;
  }
  // Rendimiento de cartera de los últimos 30 días, EN PESOS, desde la serie diaria de IOL (rendimiento-iol.json: [fecha, rendimiento acumulado ponderado
  // por tiempo desde el 1/1], así que los aportes y retiros no lo mueven). Cada punto: (1+r_día)/(1+r_inicio)−1, con r_inicio = el punto de hace 30 días.
  // El archivo lo lee Rendimiento.serieIol() (rendimiento.js, una sola lectura compartida); acá solo se guarda el resultado. Si no llegó, la fila lo dice:
  // ni 0 % ni rellenos. Al llegar la serie se repinta la tarjeta UNA vez (sin animar); la lectura se renueva como mucho cada 10 min (1 min si falló).
  let _tendRend = null;   // { t, cargando, serie }
  function tendRendPedir() {
    const R = window.Rendimiento, e = _tendRend, ahora = Date.now();
    if (!R || !R.serieIol) return;
    if (e && (e.cargando || ahora - e.t < (e.serie ? 600000 : 60000))) return;
    const ent = _tendRend = { t: ahora, cargando: true, serie: e ? e.serie : null };
    R.serieIol().then(s => {
      const cambio = !ent.listo || (s && s !== ent.serie);
      ent.cargando = false; ent.listo = true; ent.t = Date.now(); if (s) ent.serie = s;
      const p = document.getElementById('tab-finanzas');
      if (cambio && p && p.classList.contains('active')) renderTendencias('finanzas', false);
    });
  }
  const tRet = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 2) + '%';
  function tendRend(x) {
    const { R, hoy, desde } = x;
    const o = { k: 'ren', lbl: 'Rendimiento de cartera', col: '#A78BFA', fmt: tRet, dl: null, pts: [], val: '—', prevTxt: 'sin datos de los 30 días previos',
      desc: 'Lo que rindió tu cartera en pesos en los últimos 30 días, con la serie diaria de IOL (no lo mueven los aportes ni los retiros). Cada punto es lo ganado desde el inicio del período.' };
    tendRendPedir();
    const e = _tendRend, ars = e && e.serie && e.serie.ARS;
    if (!ars) { o.vacio = (e && e.cargando) ? 'Cargando la serie de IOL…' : 'Todavía no llegó la serie de IOL'; return o; }
    const s = ars.puntos.filter(p => Array.isArray(p) && /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && p[0] <= hoy && isFinite(+p[1]) && p[1] !== null).map(p => [p[0], +p[1]]).sort((a, b) => a[0].localeCompare(b[0]));
    // último punto hasta una fecha, solo si está a menos de 5 días de ella (un hueco mayor no es «el valor de ese día»)
    const en = f => { let r = null; for (const p of s) if (p[0] <= f) r = p; return r && R.repDiasEntre(r[0], f) <= 5 ? r : null; };
    const fin = s[s.length - 1], p0 = en(R.repSumarDias(hoy, -TEND_N));
    if (!fin) { o.vacio = 'Todavía no llegó la serie de IOL'; return o; }
    if (R.repDiasEntre(fin[0], hoy) > 6) { o.vacio = 'La serie de IOL no está al día (último dato: ' + tFecha(fin[0]) + ')'; return o; }
    if (!p0 || !(1 + p0[1] > 0)) { o.vacio = 'La serie de IOL todavía no cubre los últimos 30 días'; return o; }
    const rel = (a, b) => ((1 + a) / (1 + b) - 1) * 100;
    o.pts = s.filter(p => p[0] >= desde).map(p => { const v = rel(p[1], p0[1]); return { d: p[0], v, tip: tFecha(p[0]) + ' · ' + tRet(v) + ' en pesos' }; });
    o.val = tRet(rel(fin[1], p0[1]));
    if (o.pts.length < 2) o.vacio = 'Con dos días de serie se dibuja la tendencia';
    const p60 = en(R.repSumarDias(hoy, -2 * TEND_N));
    if (p60 && 1 + p60[1] > 0) {
      const dn = rel(fin[1], p0[1]) - rel(p0[1], p60[1]);
      o.dl = { n: Math.round(dn * 10) / 10, txt: fmtNum(Math.abs(dn), 1) + ' puntos', sub: 'vs 30 días previos', bueno: dn >= 0 };
    }
    return o;
  }
  // Balance del mes: ingresos − gastos de lo que va del mes. Cada punto = el balance acumulado de ese día; la comparación es contra el
  // mes anterior hasta el mismo día (un mes entero contra uno a medias no es comparable).
  function tendBalance(x) {
    const o = { k: 'bal', lbl: 'Balance del mes', col: '#38BDF8', fmt: tPesos, dl: null, pts: [], val: '—', prevTxt: 'sin movimientos del mes pasado a esta fecha',
      desc: 'Lo que ingresó menos lo que gastaste en lo que va del mes (descuenta reintegros). Cada punto es el balance acumulado de ese día; se compara con el mes pasado hasta el mismo día.' };
    const j = window.JARVIS_INTEL && JARVIS_INTEL.monthBalanceTrend && JARVIS_INTEL.monthBalanceTrend();
    if (!j || !(j.cur.inc || j.cur.exp)) { o.vacio = 'No hay movimientos registrados este mes'; return o; }
    o.val = tPesos(j.cur.bal);
    o.pts = j.serie.map(p => ({ d: p.d, v: p.bal, tip: tFecha(p.d) + ' · ' + tPesos(p.bal) }));
    if (o.pts.length < 2) o.vacio = 'Con dos días del mes se dibuja la tendencia';
    if (j.prev.inc || j.prev.exp) {
      const dn = j.cur.bal - j.prev.bal;
      o.dl = { n: dn, txt: tPesos(Math.abs(dn)).replace('-', ''), sub: 'vs el mes pasado a esta fecha', bueno: dn >= 0 };
    }
    return o;
  }
  function tendEstudio() {
    const x = tendCtx(), { pDesde, pHasta } = x;
    const min = {}; let ePrim = null;
    (S.pomodoroHistory || []).forEach(e => { if (!e || !e.date) return; min[e.date] = (min[e.date] || 0) + (+e.minutes || 0); if (!ePrim || e.date < ePrim) ePrim = e.date; });
    return [tendPorDia(x, { k: 'est', lbl: 'Horas de estudio', col: '#3B82F6', fmt: tHoras, dl: null, sinDatos: 'No hay sesiones de Pomodoro en los últimos 30 días',
      desc: 'Las horas que estudiaste con el Pomodoro, promedio por día desde tu primera sesión; cada punto es el promedio de esa semana.' },
      d => (min[d] || 0) / 60, ePrim, () => { let s = 0; for (const d in min) if (d >= pDesde && d <= pHasta) s += min[d] / 60; return s; }, tHoras, n => n >= 0)]
      .concat(tendHabOpc(x, 'habe', 'Hábitos de estudio', '#2DD4BF', 'conocimiento'));
  }
  // % de hábitos cumplidos por día: habitHeatDay (hechos / hábitos que aplican, descansos fuera). Sin hábitos programados = sin punto.
  function tendHabRow(x, k, lbl, col, habits, desc) {
    const o = { k, lbl, col, fmt: tPct, dl: null, pts: [], val: '—', desc, prevTxt: 'sin datos de los 30 días previos' };
    const tramo = (ds) => { let p = 0, d = 0, n = 0; ds.forEach(f => { const h = habitHeatDay(habits, f, x.hoy); if (h.den > 0) { p += h.pts; d += h.den; n++; } }); return { p, d, n }; };
    o.pts = x.dias.map(f => ({ f, h: habitHeatDay(habits, f, x.hoy) })).filter(e => e.h.den > 0)
      .map(e => ({ d: e.f, v: e.h.pts / e.h.den * 100, tip: tFecha(e.f) + ' · ' + tPct(e.h.pts / e.h.den * 100) + ' (' + fmtNum(e.h.pts, e.h.pts % 1 ? 1 : 0) + ' de ' + e.h.den + ')' }));
    const t = tramo(x.dias);
    if (!t.n) { o.vacio = 'No hay hábitos programados en los últimos 30 días'; return o; }
    o.val = tPct(t.p / t.d * 100);
    if (o.pts.length < 2) o.vacio = 'Con dos días de registro se dibuja la tendencia';
    const prev = []; for (let i = 0; i < TEND_N; i++) prev.push(x.R.repSumarDias(x.pDesde, i));
    const a = tramo(prev);
    if (a.n >= 7) {
      const dn = t.p / t.d * 100 - a.p / a.d * 100;
      o.dl = { n: Math.round(dn * 10) / 10, txt: fmtNum(Math.abs(dn), 1) + ' puntos', sub: 'vs 30 días previos', bueno: dn >= 0 };
    }
    return o;
  }
  // Cada sección muestra solo SUS hábitos: Vida los de Vida; los de Salud van en la tarjeta de Salud (con los entrenamientos).
  const tendHabDesc = (que) => 'El % de ' + que + ' del día que marcaste hechos en los últimos 30 días (los de descanso no cuentan). Un día sin hábitos programados no tiene punto.';
  // Hábitos de una sección que no es Vida: la fila aparece solo si la sección tiene hábitos cargados.
  const tendHabOpc = (x, k, lbl, col, sec) => { const h = _getHabits(sec); return h.length ? [tendHabRow(x, k, lbl, col, h, tendHabDesc('tus hábitos de ' + sec.replace('conocimiento', 'estudio').replace('ia', 'IA')))] : []; };
  function tendIA() { return tendHabOpc(tendCtx(), 'habi', 'Hábitos de IA', '#C4D0E4', 'ia'); }
  // Métrica de registro diario (energía, sueño): promedio de los días CON registro, un punto por día registrado, comparación contra los
  // 30 días previos solo si ese tramo tiene al menos una semana de registros.
  function tendDiario(x, o, valDia) {
    const tramo = ds => { let s = 0, n = 0; ds.forEach(d => { const v = valDia(d); if (v != null) { s += v; n++; } }); return { s, n }; };
    Object.assign(o, { dl: null, val: '—', prevTxt: 'sin datos de los 30 días previos', aria: ' (por día)' });
    o.pts = x.dias.map(d => ({ d, v: valDia(d) })).filter(e => e.v != null).map(e => ({ d: e.d, v: e.v, tip: tFecha(e.d) + ' · ' + o.fmt(e.v) }));
    const t = tramo(x.dias);
    if (!t.n) { o.vacio = o.sinDatos; return o; }
    o.val = o.fmt(t.s / t.n);
    if (o.pts.length < 2) o.vacio = 'Con dos días de registro se dibuja la tendencia';
    const prev = []; for (let i = 0; i < TEND_N; i++) prev.push(x.R.repSumarDias(x.pDesde, i));
    const a = tramo(prev);
    if (a.n >= 7) {
      const dn = t.s / t.n - a.s / a.n;
      o.dl = { n: Math.round(dn * 10) / 10, txt: o.fmt(Math.abs(dn)), sub: 'vs 30 días previos', bueno: dn >= 0 };
    }
    return o;
  }
  const tendBien = (x, id, o) => tendDiario(x, o, d => (typeof _wbVal === 'function' && S.sleepLog && S.sleepLog[d]) ? _wbVal(S.sleepLog[d], id) : null);
  function tendHabitos() {
    return [tendHabRow(tendCtx(), 'hab', 'Hábitos cumplidos', '#16B364', _getHabits('vida'), tendHabDesc('tus hábitos de Vida'))];
  }
  function tendSalud() {
    const sal = _getHabits('salud');
    return (sal.length ? [Object.assign(tendHabRow(tendCtx(), 'habs', 'Hábitos de salud', '#F43F5E', sal, tendHabDesc('tus hábitos de salud')), { per: 'últimos 30 días' })] : [])
      .concat(tendEntrenos(), tendBienestar());
  }
  function tendBienestar() {
    const x = tendCtx();
    return [tendBien(x, 'energy', { k: 'ene', lbl: 'Energía', col: '#C084FC', fmt: v => fmtNum(v, 1) + '/5', sinDatos: 'No cargaste tu energía en los últimos 30 días',
      desc: 'Cómo anotaste tu energía cada día (de 1 a 5); el número es el promedio de los días que la anotaste.' }),
      tendBien(x, 'hours', { k: 'sue', lbl: 'Sueño', col: '#5EEAD4', fmt: v => fmtNum(v, 1) + ' h', sinDatos: 'No cargaste horas de sueño en los últimos 30 días',
        desc: 'Las horas que dormiste cada noche anotada; el número es el promedio de las noches que cargaste.' })];
  }
  // Entrenamientos por semana: 8 bloques de 7 días que terminan hoy; solo semanas enteras desde el primer registro.
  function tendEntrenos() {
    const R = window.CMReportes, hoy = getActiveDate(), days = typeof _gymDays === 'function' ? _gymDays() : {};
    const fechas = Object.keys(days).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort(), prim = fechas[0] || null;
    const o = { k: 'ent', lbl: 'Entrenamientos', col: '#F59E0B', dl: null, pts: [], val: '—', aria: ' (por semana)', prevTxt: 'sin datos de las 8 semanas previas',
      fmt: v => fmtNum(v, Number.isInteger(v) ? 0 : 1), desc: 'Los días que marcaste «hecho» en tu hábito de entrenamiento, contados por semana (7 días hasta hoy). Cuenta solo semanas enteras desde tu primer registro.' };
    const sem = j => { const fin = R.repSumarDias(hoy, -7 * j), ini = R.repSumarDias(fin, -6); let n = 0; for (let i = 0; i < 7; i++) if (days[R.repSumarDias(ini, i)] === 'done') n++; return { ini, fin, n }; };
    if (!prim) { o.vacio = 'Todavía no hay entrenamientos registrados'; return o; }
    for (let j = 7; j >= 0; j--) { const w = sem(j); if (w.ini >= prim) o.pts.push({ d: w.fin, v: w.n, tip: tRango(w.ini, w.fin) + ' · ' + w.n + (w.n === 1 ? ' entrenamiento' : ' entrenamientos') }); }
    if (!o.pts.length) { o.vacio = 'Todavía no hay una semana entera de registros'; return o; }
    o.val = fmtNum(o.pts.reduce((s, p) => s + p.v, 0) / o.pts.length, 1); o.unidad = '/semana';
    if (o.pts.length < 2) o.vacio = 'Con dos semanas de registro se dibuja la tendencia';
    const ant = []; for (let j = 8; j < 16; j++) ant.push(sem(j));
    if (ant.every(w => w.ini >= prim)) {
      const dn = o.pts.reduce((s, p) => s + p.v, 0) / o.pts.length - ant.reduce((s, w) => s + w.n, 0) / 8;
      o.dl = { n: Math.round(dn * 10) / 10, txt: fmtNum(Math.abs(dn), 1) + ' por semana', sub: 'vs 8 semanas previas', bueno: dn >= 0 };
    }
    return o;
  }

  const tEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function tendHTML(r, per) {
    const dl = r.dl ? `<div class="tend-dl ${r.dl.n === 0 ? 'neu' : r.dl.bueno ? 'ok' : 'mal'}">${r.dl.n > 0 ? '+' : r.dl.n < 0 ? '−' : ''}${tEsc(r.dl.txt)} <span>${tEsc(r.dl.sub)}</span></div>`
      : `<div class="tend-dl neu"><span>${r.vacio ? '' : tEsc(r.prevTxt || 'sin datos de los 30 días previos')}</span></div>`;
    const ini = r.pts.length ? r.fmt(r.pts[0].v) : '', fin = r.pts.length ? r.fmt(r.pts[r.pts.length - 1].v) : '';
    const graf = r.vacio ? `<div class="tend-vacio">${tEsc(r.vacio)}</div>`
      : `<div class="tend-graf"><canvas role="img" aria-label="${tEsc(r.lbl)}${tEsc(r.aria || '')}, ${tEsc(per)}: de ${tEsc(ini)} a ${tEsc(fin)}"></canvas></div>`;
    return `<div class="tend-row" data-k="${r.k}" style="--tc:${r.col}"><div class="tend-txt"><div class="tend-lbl" title="${tEsc(r.desc)}">${tEsc(r.lbl)}</div>`
      + `<div class="tend-val">${tEsc(r.val)}${r.unidad ? `<small>${tEsc(r.unidad)}</small>` : ''}</div>${dl}</div>${graf}</div>`;
  }

  // Estado de cada tarjeta (expuesto en card._tend para los tests): filas, inicio del dibujo, rAF del loop, fila/punto bajo el puntero.
  let _tendIO = null;
  function renderTendencias(key, animar) {
    const cfg = TEND_CFG[key], card = document.querySelector(`.tend-card[data-tend="${key}"]`), box = card && card.querySelector('.tend-rows');
    if (!cfg || !card || !box || !window.CMReportes || typeof S === 'undefined') return;
    let filas; try { filas = cfg.datos(); } catch (e) { return; }
    const st = card._tend || (card._tend = { card, t0: 0, raf: 0, vis: true, hov: null });
    card.style.display = filas.length ? '' : 'none';   // sin filas (p. ej. IA sin hábitos): la tarjeta no se muestra
    box.style.setProperty('--tn', filas.length); box.dataset.n = filas.length;
    box.innerHTML = filas.map(r => tendHTML(r, r.per || cfg.per)).join('');
    st.filas = filas.map((r, i) => Object.assign(r, { i, cv: box.querySelector(`.tend-row[data-k="${r.k}"] canvas`) }));
    st.t0 = animar && !reduced() ? 0 : -1;   // 0 = arranca al primer cuadro visible; -1 = completo (sin dibujo)
    st.hov = null;
    st.font = getComputedStyle(card).fontFamily || 'sans-serif';
    st.filas.forEach(r => { if (r.cv) tendPointer(st, r); });
    if (!_tendIO && 'IntersectionObserver' in window) _tendIO = new IntersectionObserver(es => { for (const e of es) { const s = e.target._tend; if (s) { s.vis = e.isIntersecting; tendLoop(s); } } });
    if (_tendIO && !card._tendObs) { card._tendObs = 1; _tendIO.observe(card); }
    if (!card._tendRO && 'ResizeObserver' in window) { card._tendRO = new ResizeObserver(() => tendPintar(st, performance.now())); card._tendRO.observe(box); }
    tendPintar(st, performance.now());
    tendLoop(st);
  }
  const tendActiva = st => !!(st.card && st.card.getClientRects().length);
  // El loop corre solo con la tarjeta en pantalla, la app visible y su sección activa; con «reducir movimiento» no corre.
  function tendLoop(st) {
    const debe = st.vis && !document.hidden && tendActiva(st) && !reduced() && st.filas && st.filas.some(r => r.cv);
    if (!debe) { if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0; return; }
    if (st.raf) return;
    const f = now => { st.raf = 0; tendPintar(st, now); tendLoop(st); };
    st.raf = requestAnimationFrame(f);
  }
  // Progreso del dibujo de la fila i (0..1).
  function tendProg(st, i, now) {
    if (st.t0 < 0) return 1;
    if (st.t0 === 0) return 0;
    return tEase((now - st.t0 - i * TEND_STAG) / TEND_DRAW);
  }
  function tendPintar(st, now) {
    if (!st.filas) return;
    if (!st.hov) st.tip = null;
    if (st.t0 === 0 && st.vis && !document.hidden && tendActiva(st)) st.t0 = now;
    if (st.t0 > 0 && now - st.t0 > TEND_DRAW + TEND_STAG * 3) st.t0 = -1;   // terminó: ya no hay dibujo pendiente
    for (const r of st.filas) if (r.cv) tendFila(st, r, now);
  }
  // Coordenadas de la serie: X por fecha (huecos entre registros respetados), Y normalizada al mínimo/máximo de la fila.
  function tendGeo(r, W, H) {
    const pad = 11, T = 11, B = H - 8, L = 4, Rx = W - pad;   // margen para que el halo de la punta (radio 9) no se recorte
    const day = d => Date.parse(d + 'T00:00:00Z') / 86400000;
    const d0 = day(r.pts[0].d), d1 = day(r.pts[r.pts.length - 1].d) || d0 + 1;
    const vs = r.pts.map(p => p.v), mn = Math.min(...vs), mx = Math.max(...vs);
    const X = k => L + (Rx - L) * (d1 > d0 ? (day(r.pts[k].d) - d0) / (d1 - d0) : k / Math.max(1, r.pts.length - 1));
    const Y = k => mx > mn ? B - (B - T) * (r.pts[k].v - mn) / (mx - mn) : (T + B) / 2;
    return { L, R: Rx, T, B, X, Y };
  }
  function tendFila(st, r, now) {
    const cv = r.cv, dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const g = tendGeo(r, W, H), n = r.pts.length, p = tendProg(st, r.i, now), m = p * (n - 1);
    const pts = []; for (let k = 0; k <= Math.floor(m); k++) pts.push([g.X(k), g.Y(k)]);
    let tip = pts[pts.length - 1];
    if (m < n - 1 && p > 0) { const k = Math.floor(m), f = m - k; tip = [g.X(k) + (g.X(k + 1) - g.X(k)) * f, g.Y(k) + (g.Y(k + 1) - g.Y(k)) * f]; pts.push(tip); }
    if (p <= 0 || !pts.length) return;
    const path = () => { c.beginPath(); pts.forEach((q, k) => k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); };
    path(); c.lineTo(tip[0], g.B); c.lineTo(pts[0][0], g.B); c.closePath();
    const gr = c.createLinearGradient(0, g.T, 0, g.B); gr.addColorStop(0, tHex(r.col, .28)); gr.addColorStop(1, tHex(r.col, 0)); c.fillStyle = gr; c.fill();
    c.shadowColor = r.col; c.shadowBlur = 8; c.strokeStyle = r.col; c.lineWidth = 2; c.lineJoin = 'round'; c.lineCap = 'round'; path(); c.stroke(); c.shadowBlur = 0;
    // luz en la punta: viaja mientras se dibuja y late al terminar (quieta con «reducir movimiento»)
    const done = p >= 1, pl = reduced() ? .5 : .5 + .5 * Math.sin(now / 1000 * 4);
    c.fillStyle = tHex(r.col, done ? .18 + .18 * pl : .3); c.beginPath(); c.arc(tip[0], tip[1], 5 + (done ? 4 * pl : 3), 0, Math.PI * 2); c.fill();
    c.shadowColor = '#fff'; c.shadowBlur = 8; c.fillStyle = '#fff'; c.beginPath(); c.arc(tip[0], tip[1], 2.6, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
    // valor del punto bajo el puntero
    if (st.hov && st.hov.r === r && done) {
      const k = st.hov.k, hx = g.X(k), hy = g.Y(k);
      c.strokeStyle = 'rgba(190,240,255,.5)'; c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(hx, g.T - 4); c.lineTo(hx, g.B + 4); c.stroke(); c.setLineDash([]);
      c.shadowColor = r.col; c.shadowBlur = 10; c.fillStyle = '#fff'; c.beginPath(); c.arc(hx, hy, 3.4, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
      const txt = r.pts[k].tip, fs = 11;
      c.font = '600 ' + fs + 'px ' + st.font;
      const w = c.measureText(txt).width + 14, h = fs + 9;
      const bx = Math.max(1, Math.min(W - w - 1, hx - w / 2)), by = hy - h - 8 >= 1 ? hy - h - 8 : Math.min(H - h - 1, hy + 8);
      c.beginPath(); if (c.roundRect) c.roundRect(bx, by, w, h, 5); else c.rect(bx, by, w, h);
      c.fillStyle = 'rgba(2,8,16,.94)'; c.fill(); c.strokeStyle = tHex(r.col, .8); c.lineWidth = 1; c.stroke();
      c.fillStyle = '#EDF4FF'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, bx + w / 2, by + h / 2 + 1);
      st.tip = txt;
    }
  }
  function tendPointer(st, r) {
    const cv = r.cv;
    const mover = e => {
      const b = cv.getBoundingClientRect(), g = tendGeo(r, b.width, b.height), x = e.clientX - b.left;
      let k = 0, best = Infinity; for (let i = 0; i < r.pts.length; i++) { const d = Math.abs(g.X(i) - x); if (d < best) { best = d; k = i; } }
      st.hov = { r, k }; tendPintar(st, performance.now());
    };
    const salir = () => { if (st.hov && st.hov.r === r) { st.hov = null; st.tip = null; tendPintar(st, performance.now()); } };
    cv.addEventListener('pointermove', mover);
    cv.addEventListener('pointerdown', mover);
    cv.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') salir(); });
    cv.addEventListener('pointerleave', salir);
    cv.addEventListener('pointercancel', salir);
  }
  document.addEventListener('visibilitychange', () => {
    for (const k in TEND_CFG) {
      const c = document.querySelector('.tend-card[data-tend="' + k + '"]');
      if (!c || !c._tend) continue;
      if (!document.hidden && tendActiva(c._tend)) renderTendencias(k, false);   // al volver a la app: datos frescos, sin re-dibujar
      else tendLoop(c._tend);
    }
  });

  // ── 2. Count-up ─────────────────────────────────────────────────────
  // Interpreta el primer número del texto respetando el formato (separador de miles/decimal, es-AR o en-US).
  const NUM_RX = /\d[\d.,]*\d|\d/;
  function parse(txt) {
    const m = NUM_RX.exec(txt); if (!m) return null;
    const tk = m[0], pre = txt.slice(0, m.index), suf = txt.slice(m.index + tk.length);
    if (/\d/.test(pre) || /\d/.test(suf)) return null; // fechas, 3/4, 07:30…: no son un número solo
    const dots = (tk.match(/\./g) || []).length, commas = (tk.match(/,/g) || []).length;
    let th = '', dec = '', decimals = 0, num;
    const asThousands = (sep, n) => { const g = tk.split(sep); return g.length === n + 1 && g[0] !== '0' && g[0].length <= 3 && g.slice(1).every(x => x.length === 3); };
    if (dots && commas) {
      const ld = tk.lastIndexOf('.'), lc = tk.lastIndexOf(',');
      dec = ld > lc ? '.' : ','; th = dec === '.' ? ',' : '.';
    } else if (dots) {
      if (asThousands('.', dots)) th = '.'; else if (dots === 1) dec = '.'; else return null;
    } else if (commas) {
      if (asThousands(',', commas)) th = ','; else if (commas === 1) dec = ','; else return null;
    }
    const clean = th ? tk.split(th).join('') : tk;
    const parts = dec ? clean.split(dec) : [clean];
    if (parts.length > 2) return null;
    decimals = parts[1] ? parts[1].length : 0;
    num = parseFloat(parts[0] + (parts[1] ? '.' + parts[1] : ''));
    if (!isFinite(num)) return null;
    return { pre, suf, value: num, th, dec, decimals };
  }
  const numFrom = txt => { const p = parse(String(txt == null ? '' : txt)); return p ? p.value : null; };
  function fmt(p, v) {
    const s = Math.abs(v).toFixed(p.decimals), [i, f] = s.split('.');
    const ip = p.th ? i.replace(/\B(?=(\d{3})+(?!\d))/g, p.th) : i;
    return p.pre + ip + (f ? p.dec + f : '') + p.suf;
  }
  const COUNT_MS = 360;
  function countUp(el, opts) {
    if (!el || !canAnimate() || el.children.length) return false;
    const txt = el.textContent, p = parse(txt); if (!p) return false;
    const from = opts && opts.from != null && isFinite(opts.from) ? opts.from : 0;
    if (from === p.value) return false;
    if (el._cmCU) el._cmCU.stopped = true;
    const st = { stopped: false, last: txt }; el._cmCU = st; el._cmSeen = txt;
    const t0 = performance.now(), first = fmt(p, from);
    el.textContent = first; st.last = first;
    const frame = now => {
      if (st.stopped) return;
      if (el.textContent !== st.last) { st.stopped = true; return; } // alguien escribió un valor nuevo: no lo pisamos
      const k = Math.min(1, (now - t0) / COUNT_MS);
      if (k >= 1) { el.textContent = txt; st.stopped = true; el._cmCU = null; return; } // termina en el texto exacto original
      const s = fmt(p, from + (p.value - from) * (1 - Math.pow(1 - k, 3)));
      el.textContent = s; st.last = s;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    return true;
  }

  // Totales con id fijo: al entrar a la sección se descifran; sus cambios los escribe cada render con cmDescifrar.
  const NUM_SEL = '#nwTotal, #nwCash, #txnSumIncome, #txnSumExpense, #txnSumBalance';

  // ── 3. Marcar como hecho: pop de la casilla (transform, no mueve el layout) ──
  const CHECK_SEL = '.check-box, .law-check, .mrd-check, .po-check, .rn-todo-check, .ng-check, .gm-check, .pe-ck, .lb-check, .study-cal-dot, input[type="checkbox"]';
  const isOn = el => el.matches('input') ? el.checked
    : (el.classList.contains('checked') || el.getAttribute('aria-checked') === 'true' || el.classList.contains('pe-ck-on') || el.classList.contains('studied') || !!el.closest('.done, .done-row, .rn-todo-done, .checked'));
  function rowOf(el) { // el ancestro que contiene solo esta casilla
    let r = el;
    for (let i = 0; i < 6 && r.parentElement; i++) {
      if (r.parentElement.querySelectorAll(CHECK_SEL).length > 1) break;
      r = r.parentElement;
    }
    return r;
  }
  function pop(el) {
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)', offset: 0.45 }, { transform: 'scale(1)' }],
      { duration: tok().base, easing: tok().ease });
  }
  // Destello al tildar (HUD D1): el tilde se dibuja, chispas, anillo y un barrido de luz por la fila, todo con el color de la sección
  // (--card-accent de la tarjeta donde está; fuera de una tarjeta, --accent). Son capas fijas en <body> (no tocan el layout ni la casilla); duran <0,8 s.
  const NOFX = '.gm-toggle, .fin-plan-dia, .rep-opt, .pr-chk';   // interruptores de ajustes: no son "tildar algo hecho"
  const FX_MS = 800, FX_ANG = [0, 45, 90, 135, 180, 225, 270, 315];
  function burst(el) {
    if (!canAnimate() || !el.isConnected || (el.closest && el.closest(NOFX))) return;
    // fuera de una pestaña (overlays de la sección: dieta, entreno, proyectos…) toma el color de la pestaña activa
    const cs = getComputedStyle(el.closest('.tab-panel') ? el : (document.querySelector('.tab-panel.active') || el));
    const col =(cs.getPropertyValue('--card-accent') || cs.getPropertyValue('--accent') || '').trim() || '#38BDF8';
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const layer = [];
    const row = el.closest(ROW_SEL + ', .rn-todo-item, li, tr') || el.parentElement;
    const rr = row ? row.getBoundingClientRect() : null;
    if (rr && rr.width >= 60 && rr.height >= 18 && rr.height <= 120) {
      const f = document.createElement('div'); f.className = 'ckfx';
      f.style.cssText = '--fx:' + col + ';left:' + rr.left + 'px;top:' + rr.top + 'px;width:' + rr.width + 'px;height:' + rr.height + 'px;border-radius:' + getComputedStyle(row).borderRadius;
      layer.push(f);
    }
    const p = document.createElement('div'); p.className = 'ckfx-pt';
    p.style.cssText = '--fx:' + col + ';left:' + (r.left + r.width / 2) + 'px;top:' + (r.top + r.height / 2) + 'px';
    p.innerHTML = '<svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9"/></svg>' + FX_ANG.map(a => '<i style="--a:' + a + 'deg"></i>').join('');
    layer.push(p);
    layer.forEach(n => { n.setAttribute('aria-hidden', 'true'); document.body.appendChild(n); });
    setTimeout(() => layer.forEach(n => n.remove()), FX_MS);
  }

  // Onda al tocar el botón principal (HUD D4): capa fija recortada al botón; el pulso suave es CSS (.btn-primary).
  function onPrimaryClick(e) {
    if (!canAnimate() || !e.target.closest) return;
    const b = e.target.closest('.btn-primary'); if (!b || b.disabled) return;
    const r = b.getBoundingClientRect(); if (!r.width || !r.height) return;
    const w = document.createElement('div'); w.className = 'cm-rpl'; w.setAttribute('aria-hidden', 'true');
    const x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;
    w.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;border-radius:' + getComputedStyle(b).borderRadius;
    w.innerHTML = '<i style="left:' + (x - r.left) + 'px;top:' + (y - r.top) + 'px"></i>';
    document.body.appendChild(w); setTimeout(() => w.remove(), 650);
  }

  function onCheckClick(e) {
    if (!canAnimate() || !e.target.closest) return;
    const el = e.target.closest(CHECK_SEL); if (!el) return;
    const alwaysPop = el.classList.contains('fin-check'); // se desmarca solo: la acción es siempre "marcar"
    if (!alwaysPop && (el.matches('input') ? !el.checked : isOn(el))) return; // solo al marcar, no al desmarcar
    const anchor = (el.parentElement || el).closest('[id]'), aid = anchor && anchor.id;
    const idx = anchor ? Array.prototype.indexOf.call(anchor.querySelectorAll(CHECK_SEL), el) : -1;
    const txt = rowOf(el).textContent;
    requestAnimationFrame(() => {
      let t = el.isConnected ? el : null;
      if (!t && aid) { // el render reemplazó el nodo: buscar su equivalente
        const a = document.getElementById(aid);
        if (a) { const list = Array.from(a.querySelectorAll(CHECK_SEL)); t = list.find(x => rowOf(x).textContent === txt) || list[idx] || null; }
      }
      if (t && (alwaysPop || isOn(t))) { pop(t); burst(t); }
    });
  }

  // ── 4. Altas en listas: entra la fila nueva (1-2 filas nuevas respecto del render anterior) ──
  const ROW_SEL = '.goal-item, .pcal-row, .rem-item, .mrd-item, .po-task, .activity-row, .curs-item, .fin-item, .monthly-goal-item, .qobj-item, .law-subject-row, .diet-rule';
  const keyOf = n => (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  function collect(n, out) {
    if (n.nodeType !== 1) return;
    if (n.matches(ROW_SEL)) out.push(n);
    else if (n.firstElementChild) for (const x of n.querySelectorAll(ROW_SEL)) out.push(x);
  }
  function onMutations(records) {
    if (isQuiet() || !canAnimate()) return;
    const added = [], removed = [];
    for (const r of records) {
      for (const n of r.addedNodes) collect(n, added);
      if (added.length) for (const n of r.removedNodes) collect(n, removed);
    }
    if (!added.length || added.length > 40) return; // render masivo: no es un alta
    const prev = new Map();
    for (const n of removed) { const k = keyOf(n); prev.set(k, (prev.get(k) || 0) + 1); }
    const fresh = added.filter(n => { const k = keyOf(n), c = prev.get(k) || 0; if (c > 0) { prev.set(k, c - 1); return false; } return true; });
    if (!fresh.length || fresh.length > 2) return;
    const t = tok();
    for (const n of fresh) {
      if (!n.isConnected || !n.getClientRects().length) continue;
      n.animate([{ opacity: 0, transform: `translateY(${t.rise}px)` }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: t.base, easing: t.ease, fill: 'backwards' });
    }
  }

  function init() {
    document.addEventListener('click', onCheckClick, true);
    document.addEventListener('click', onPrimaryClick);
    // cambiar de pestaña (nav, pestañas internas, hábitos) re-renderiza listas enteras: no son altas
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.nav-btn, .plov-tab, .habit-tab-btn, .rail-btn')) quiet(600); }, true);
    new MutationObserver(onMutations).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  return { enterPanel, countUp, numFrom, quiet, drawAge, reduced, burst };
})();
window.CMMotion = CMMotion;

// ═══════════════════════════════════════════════════════════
// CMViz — pausa lo que no se ve (rendimiento; no cambia nada de lo que se ve).
// Un solo IntersectionObserver compartido. Cada elemento con una animación CSS infinita (se detecta por 'animationstart',
// más un barrido inicial) se observa; fuera de pantalla (o en una pestaña/overlay oculto) lleva [data-fuera] y styles.css
// le pone animation-play-state: paused a él, a sus hijos y a sus ::before/::after. Al volver a verse, sigue donde estaba.
//   CMViz.en(el)  true si el elemento está en pantalla (los bucles de lienzo no dibujan si da false); lo observa la primera vez.
// ═══════════════════════════════════════════════════════════
const CMViz = (() => {
  const IO = 'IntersectionObserver' in window;
  const vistos = new WeakSet();
  const io = IO ? new IntersectionObserver(es => {
    for (const e of es) { const el = e.target; el._vizEn = e.isIntersecting; el.toggleAttribute('data-fuera', !e.isIntersecting); }
  }, { rootMargin: '80px' }) : null;
  function mirar(el) { if (io && el && el.nodeType === 1 && !vistos.has(el)) { vistos.add(el); io.observe(el); } }
  const infinita = (el, ps) => { try { return getComputedStyle(el, ps || null).animationIterationCount.indexOf('infinite') >= 0; } catch (e) { return false; } };
  function barrido() { try { document.getAnimations().forEach(a => { const t = a.effect && a.effect.target; if (t && a.effect.getTiming().iterations === Infinity) mirar(t); }); } catch (e) {} }
  if (io) {
    document.addEventListener('animationstart', e => { const t = e.target; if (t && !vistos.has(t) && infinita(t, e.pseudoElement)) mirar(t); }, true);
    if (document.readyState === 'complete') barrido(); else window.addEventListener('load', barrido);
    // pseudo-elementos con retardo (p. ej. brillos de las filas de objetivos) pueden no emitir 'animationstart' a tiempo: se repasa tras cada clic
    let _bt = 0; document.addEventListener('click', () => { clearTimeout(_bt); _bt = setTimeout(barrido, 800); }, true);
    // 'animationstart' casi nunca llega (21/12: 8 eventos en toda una visita con datos reales) y el repaso del clic corre antes de que
    // la sección termine de dibujarse: también se repasa tras cada tanda de elementos NUEVOS (no por cambios de texto), como mucho cada 700 ms.
    let _mt = 0;
    if ('MutationObserver' in window) new MutationObserver(rs => {
      if (_mt) return;
      for (const r of rs) for (const n of r.addedNodes) if (n.nodeType === 1) { _mt = setTimeout(() => { _mt = 0; barrido(); }, 700); return; }
    }).observe(document.body, { childList: true, subtree: true });
  }
  return { en(el) { if (!io || !el) return true; mirar(el); return el._vizEn !== false; } };
})();
window.CMViz = CMViz;
