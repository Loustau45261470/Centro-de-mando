'use strict';
// ════════════════════════════════════════════════════════════════════════
// REPORTES — VISTA (Etapa B, T2b de specs/principios-y-revisiones.md). Solo lectura de `S` y render.
// Todo el cálculo vive en reportes.js (window.CMReportes): acá solo se arma `datos` desde `S` y se dibuja.
// La pantalla de las revisiones es revision-periodo-vista.js. Acá quedan los datos y resúmenes que usan esa pantalla, la semanal, Finanzas y el Consejero,
// y la entrada desde la pestaña «Revisiones» de Principios.
// Único dato propio: S.reportes.config.cuentasLiquidas (ids de cuentas en pesos que cuentan como líquidas).
// ════════════════════════════════════════════════════════════════════════

const RV_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const RV_MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const RV_DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const RV_SECCIONES = [['vida', 'Vida', 'Vida'], ['salud', 'Salud', 'Salud'], ['conocimiento', 'Conocimiento', 'Conocimiento'], ['finanzas', 'Economía', 'Economía'], ['ia', 'IA', 'IA']];   // [clave de S.habitTrackers, nombre, sección de Principios]
const _rvEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _rvN = (n, d) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 0 : d });
const _rvMoney = n => (n < 0 ? '−' : '') + '$ ' + _rvN(Math.abs(n));
const _rvPct = n => _rvN(n, 1) + '%';
const _rvCant = n => _rvN(n, 0);
const _rvPts = n => _rvN(n, 1) + ' pts';
const _rvHoras = n => _rvN(n, 1) + ' h';
const _rvDec = n => _rvN(n, 2);
const _rvMeses = n => _rvN(n, 1) + ' meses';
const _rvCap = s => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
function _rvFechaCorta(ds) { const d = CMReportes.repParse(ds); return d.getDate() + ' ' + RV_MES3[d.getMonth()]; }
function _rvMesAnio(mk) { const [y, m] = mk.split('-').map(Number); return RV_MESES[m - 1] + ' ' + y; }
// Un motivo nunca muestra claves técnicas ('2026-09' → 'septiembre 2026') y arranca con mayúscula.
function _rvMotivo(s) { return _rvCap(String(s || '').replace(/\b(\d{4}-(?:0[1-9]|1[0-2]))\b/g, m => _rvMesAnio(m))); }

function _rvEtiqueta(periodo, clave) {
  const r = CMReportes.repRango(periodo, clave); if (!r) return clave;
  if (periodo === 'semanal') return 'Semana ' + Number(clave.slice(-2)) + ' · ' + _rvFechaCorta(r.desde) + ' al ' + _rvFechaCorta(r.hasta) + ' ' + r.hasta.slice(0, 4);
  if (periodo === 'mensual') return _rvCap(_rvMesAnio(clave));
  if (periodo === 'trimestral') return clave.slice(-1) + '.º trimestre ' + clave.slice(0, 4);
  if (periodo === 'semestral') return clave.slice(-1) + '.º semestre ' + clave.slice(0, 4);
  return clave;
}
const _rvHoy = () => CMReportes.repFecha(new Date());

// ── Datos: se arman desde S siguiendo el contrato documentado en reportes.js ──
function _rvHabitosEstudio() {   // mismo criterio que app.js: el hábito migrado manda; studyCalendar es el respaldo
  const h = ((S.habitTrackers && S.habitTrackers.conocimiento) || []).find(x => x.id === 'habit-estudio');
  return (h && h.days) || (!habitArchivado('habit-estudio') && S.studyCalendar && S.studyCalendar.days) || {};
}
function _rvDatos(rango, rangoAnt, hoy) {
  const meses = {};
  [rango, rangoAnt].forEach(r => { if (r) CMReportes.repMeses(r).forEach(m => { meses[m] = 1; }); });
  const fondosMes = {};
  if (typeof _pfBudgetTotal === 'function') Object.keys(meses).forEach(m => { const v = _pfBudgetTotal(m); if (v) fondosMes[m] = v; });
  return {
    hoy, tiposCash: typeof acctTypes === 'function' ? acctTypes().filter(t => t.cash).map(t => t.id) : undefined, cuentas: S.accounts || [], nwHistory: S.nwHistory || [], accountHistory: S.accountHistory || [], transactions: S.transactions || [],
    carteraTx: S.carteraTx || [], budgets: S.budgets || {}, fondosMes, creditoUsado: typeof calcCreditUsed === 'function' ? calcCreditUsed() : null,
    config: (S.reportes && S.reportes.config) || {}, cardCharges: S.cardCharges || [],
    cards: (S.cards || []).map(k => ({ id: k.id, resetAt: k.resetAt, resetDay: k.resetDay })),
    lawProgress: S.lawProgress, finales: (S.sgc && S.sgc.finales) || [], pomodoroHistory: S.pomodoroHistory || [], studyDays: _rvHabitosEstudio(),
    foco: S.foco, sleepLog: S.sleepLog || {}, workoutLog: S.workoutLog || {}, 
  };
}

// ── Comparaciones y fichas ──
const _rvClaseTono = { verde: 'rv-ok', azul: 'rv-eq', rojo: 'rv-bad' };
// Siempre signo y número (el color nunca es la única señal). Con pct null (o conPct falso) solo el absoluto; sin cambio: "= 0" (empate, en azul).
// palabras = [texto si baja, texto si sube] (ej. horas de reloj: ['más temprano', 'más tarde']); reemplaza al porcentaje.
function _rvChip(comp, valor, fmt, conPct, palabras) {
  if (!comp || comp.abs == null) return '';
  let t;
  if (comp.abs === 0) t = '= ' + fmt(0);
  else if (palabras) t = (comp.abs > 0 ? '+' : '−') + fmt(Math.abs(comp.abs)) + ' · ' + palabras[comp.abs > 0 ? 1 : 0];
  else t = (comp.abs > 0 ? '+' : '−') + fmt(Math.abs(comp.abs)) + (conPct !== false && comp.pct != null ? ' · ' + (comp.pct > 0 ? '+' : comp.pct < 0 ? '−' : '') + Math.abs(comp.pct) + '%' : '');
  return '<span class="rv-chip ' + (_rvClaseTono[comp.tono] || 'rv-eq') + '">' + _rvEsc(t) + '</span>';
}

// k = KPI de reportes.js ({valor, comparacion?, anterior?, motivo?, aviso?...}). subs = líneas chicas debajo.
function _rvFicha(titulo, k, fmt, o) {
  o = o || {};
  if (!k) return '';
  const nulo = k.valor == null;
  let h = '<div class="rv-ficha"><div class="rv-fl">' + _rvEsc(titulo) + '</div>';
  h += '<div class="rv-fv' + (nulo ? ' rv-nulo' : '') + '">' + (nulo ? '—' : _rvEsc(fmt(k.valor)) + (o.unidad ? ' <small>' + _rvEsc(o.unidad) + '</small>' : '')) + '</div>';
  if (!nulo) {
    const comp = k.comparacion || (k.anterior != null && o.comparar !== false ? CMReportes.repComparar(k.valor, k.anterior, o.opts) : null);
    if (comp) h += '<div class="rv-fc">' + _rvChip(comp, k.valor, o.fmtAbs || fmt, o.conPct, o.palabras) + '</div>';
    else if (k.anterior === null) h += '<div class="rv-fm">' + _rvEsc(k.motivoAnterior ? 'Período anterior: ' + _rvMotivo(k.motivoAnterior).toLowerCase() : 'Sin dato del período anterior') + '</div>';
  }
  (o.subs || []).forEach(s => { if (s) h += '<div class="rv-fs">' + _rvEsc(s) + '</div>'; });
  if (nulo && k.motivo) h += '<div class="rv-fm">' + _rvEsc(_rvMotivo(k.motivo)) + '</div>';
  else if (!nulo && k.motivo && o.motivo !== false) h += '<div class="rv-fm">' + _rvEsc(_rvMotivo(k.motivo)) + '</div>';
  const av = (k.comparacion && k.comparacion.aviso) || k.aviso || o.aviso;
  if (av) h += '<div class="rv-fa">' + _rvEsc(_rvMotivo(av)) + '</div>';
  return h + '</div>';
}
const _rvFichas = arr => '<div class="rv-fichas">' + arr.join('') + '</div>';

// Al cerrar una revisión el foco vuelve a donde estaba (CMOverlay.close no lo devuelve).
function _rvDevolverFoco(el) {
  const visible = x => x && x.isConnected && !x.disabled && !!(x.offsetWidth || x.offsetHeight || x.getClientRects().length) && !x.closest('[hidden]');
  setTimeout(() => {   // después de que CMOverlay.close oculte el reporte
    // body/html no cuentan como foco a devolver (un toque en iPhone no enfoca el botón): seguir al fallback
    if (el && el !== document.body && el !== document.documentElement && visible(el) && !el.closest('.cm-overlay:not(.show)')) { el.focus(); return; }
    const ovs = Array.from(document.querySelectorAll('.cm-overlay.show'));
    const top = ovs[ovs.length - 1];
    const f = top && Array.from(top.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).find(visible);
    if (f) f.focus(); else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }, 0);
}

// ── Resumen compacto de una semana (lo usa el paso 1 de la Revisión semanal): mismos cálculos que el reporte semanal; las fichas son un subconjunto ──
function _rvResumenSemanal(clave) {
  const R = CMReportes, hoy = _rvHoy();
  const rango = R.repRango('semanal', clave); if (!rango) return '';
  const ant = R.repRango('semanal', R.repAnterior('semanal', clave)), comp = R.repRangoComparable(rango, ant, hoy);
  const trackers = S.habitTrackers && !Array.isArray(S.habitTrackers) ? S.habitTrackers : {};
  const datos = _rvDatos(rango, comp, hoy);
  const hab = R.repHabitosComparados(trackers, rango, comp);
  const tot = hab.reduce((a, h) => a + h.puntos, 0), totAnt = hab.reduce((a, h) => a + h.anterior, 0);
  const kHab = hab.length ? { valor: tot, anterior: totAnt, comparacion: R.repComparar(tot, totAnt) } : { valor: null, motivo: 'No hay hábitos cargados' };
  const eco = R.repKpiEconomia(datos, rango, comp);
  const fo = R.repFoco(datos, rango, comp, { foArmarCruces: typeof foArmarCruces === 'function' ? foArmarCruces : null });
  const con = R.repKpiConocimiento(datos, rango, comp);
  const f = _rvFicha, m = _rvMoney, deCinco = v => _rvN(v, 1) + ' / 5';
  return '<div class="rv-rs">' + _rvFichas([
    f('Hábitos (suma de puntos)', kHab, v => _rvN(v, 1), { unidad: 'pts', subs: ['Suma de ' + hab.length + ' hábitos activos'], fmtAbs: _rvPts, conPct: false }),
    f('Gastos', eco.gastos, m, { opts: { menosEsMejor: true } }),
    f('Tasa de ahorro', eco.tasaAhorro, _rvPct, { conPct: false, fmtAbs: _rvPts }),
    f('Atención promedio', fo.atencion, deCinco),
    f('Energía promedio', fo.energia, deCinco),
    f('Horas de estudio', con.horasEstudio, v => _rvN(v, 1), { unidad: 'h cronometradas', fmtAbs: _rvHoras, motivo: false }),
  ]) + '<button type="button" class="btn btn-ghost rv-rs-ver" onclick="ReportesVista.verSemana(\'' + _rvEsc(clave) + '\')">Ver reporte completo</button></div>';
}

// ── Resumen del período para la IA (consejero.js: consulta del mes en curso y veredicto del reporte) ──
// Mismos cálculos que el reporte (CMReportes sobre _rvDatos), ya formateados como texto. Sin cuentas en dólares ni dumps de S.
function _rvResumenIA(periodo, clave) {
  const R = CMReportes, hoy = _rvHoy(), rango = R.repRango(periodo, clave); if (!rango) return null;
  const antClave = R.repAnterior(periodo, clave), comp = R.repRangoComparable(rango, R.repRango(periodo, antClave), hoy);
  const trackers = S.habitTrackers && !Array.isArray(S.habitTrackers) ? S.habitTrackers : {};
  const datos = _rvDatos(rango, comp, hoy);
  const eco = R.repKpiEconomia(datos, rango, comp), con = R.repKpiConocimiento(datos, rango, comp);
  const fo = R.repFoco(datos, rango, comp, { foArmarCruces: typeof foArmarCruces === 'function' ? foArmarCruces : null });
  const kpis = [], add = (seccion, nombre, k, fmt) => { if (k && k.valor != null) kpis.push({ seccion, nombre, valor: fmt(k.valor), anterior: k.anterior != null ? fmt(k.anterior) : null }); };
  const m = _rvMoney, p1 = v => _rvN(v, 1), de5 = v => _rvN(v, 1) + ' / 5';
  add('Economía', 'Patrimonio (variación)', eco.patrimonio, m); add('Economía', 'Ganancia de inversiones vendidas', eco.inversiones, m); add('Economía', 'Gastos', eco.gastos, m);
  add('Economía', 'Presupuesto usado', eco.presupuesto, _rvPct); add('Economía', 'Gasto inútil (del clasificado)', eco.utilidad, _rvPct); add('Economía', 'Activos líquidos', eco.activosLiquidos, m);
  add('Economía', 'Deudas de tarjeta menos líquidos', eco.pasivoMenosLiquidos, m); add('Economía', 'Tasa de ahorro', eco.tasaAhorro, _rvPct); add('Economía', 'Meses de cobertura', eco.cobertura, _rvMeses);
  add('Conocimiento', 'Exámenes del período', { valor: con.examenes.valor }, _rvCant); add('Conocimiento', 'Materias finalizadas', con.materiasFinalizadas, _rvCant); add('Conocimiento', 'Horas de estudio cronometradas', con.horasEstudio, _rvHoras);
  add('Conocimiento', 'Sesiones Pomodoro', con.sesionesPomodoro, _rvCant); add('Conocimiento', 'Finales aprobados', con.finalesAprobados, _rvCant); add('Conocimiento', 'Promedio de notas del período', con.promedioPeriodo, _rvDec);
  add('Conocimiento', 'Racha máxima de estudio (días)', con.rachaEstudio, _rvCant); add('Conocimiento', 'Avance de la carrera', con.avanceCarrera, _rvPct);
  add('Foco', 'Atención promedio', fo.atencion, de5); add('Foco', 'Energía promedio', fo.energia, de5); add('Foco', 'Tiempo de pantalla por semana', fo.pantalla, _rvHoras);
  return {
    periodo, etiqueta: _rvEtiqueta(periodo, clave), desde: rango.desde, hasta: rango.hasta, parcial: R.repParcial(rango, hoy), comparadoCon: _rvEtiqueta(periodo, antClave),
    habitos: R.repHabitosComparados(trackers, rango, comp).map(h => ({ seccion: (RV_SECCIONES.find(s => s[0] === h.seccion) || [0, h.seccion])[1], nombre: h.nombre, puntos: p1(h.puntos), anterior: p1(h.anterior) })),
    kpis, gastosPorCategoria: (eco.gastos.porCategoria || []).slice(0, 8).map(c => ({ categoria: (typeof TXN_CATEGORIES !== 'undefined' && TXN_CATEGORIES[c.categoria]) ? TXN_CATEGORIES[c.categoria].label : _rvCap(c.categoria === 'other' ? 'otros' : c.categoria), valor: m(c.valor) })),
  };
}

// ── Veredicto con IA (consejero.js): arma el prompt con los KPIs del reporte abierto + los textos del usuario y guarda veredicto.ia ──
function _rvTextosParaIA(it) {
  const t = [];
  CMReportes.REP_SECCIONES.forEach(s => { t.push({ titulo: 'Estancamientos de ' + s, texto: it.estancamientos[s] }, { titulo: 'Deterioro de ' + s, texto: it.deterioro[s] }); });
  t.push({ titulo: 'Agradecimientos', texto: it.agradecimientos });
  it.aprendizajes.forEach(f => t.push({ titulo: 'Aprendizaje (' + f.seccion + ')', texto: [f.error && 'Error: ' + f.error, f.aprendizaje && 'Aprendizaje: ' + f.aprendizaje, f.propuesta && 'Propuesta: ' + f.propuesta].filter(Boolean).join('. ') }));
  Object.values(it.respuestas || {}).forEach(r => { if (r && String(r.texto || '').trim()) t.push({ titulo: r.pregunta || 'Respuesta', texto: r.texto }); });
  if (it.veredicto.manual && it.veredicto.manual.texto) t.unshift({ titulo: 'Su propio veredicto', texto: it.veredicto.manual.texto });
  return t;
}

// ── Pestaña «Revisiones» de la ventana de Principios: lleva a la pantalla de revisiones ──
function rvHtmlSub() {
  return '<div class="pr-card rv-sel"><div class="pr-card-h"><span class="pr-chip pr-chip-h">Revisiones</span></div>'
    + '<div class="pr-nota">Semana, mes, trimestre, semestre y año están en una sola pantalla, con tus números y todo lo que escribiste.</div>'
    + '<button type="button" class="pr-btn pr-btn-p rv-ver" onclick="ReportesVista.abrir()">Abrir las revisiones</button></div>';
}

const ReportesVista = {
  htmlSub: rvHtmlSub,
  resumenSemanalHtml: _rvResumenSemanal,
  resumenIA: _rvResumenIA,
  textosParaIA: _rvTextosParaIA,
  ver(periodo, clave) { RevisionPeriodo.abrir(periodo, clave); },
  verSemana(clave) { RevisionPeriodo.abrir('semanal', clave); },
  liquida(id, on) {
    if (!S.reportes || typeof S.reportes !== 'object') S.reportes = {};
    if (!S.reportes.config || typeof S.reportes.config !== 'object') S.reportes.config = {};
    const l = Array.isArray(S.reportes.config.cuentasLiquidas) ? S.reportes.config.cuentasLiquidas : (S.reportes.config.cuentasLiquidas = []);
    const i = l.indexOf(id);
    if (on && i < 0) l.push(id); else if (!on && i >= 0) l.splice(i, 1);
    if (typeof saveState === 'function') saveState();
  },
  abrir(periodo, clave) { RevisionPeriodo.abrir(periodo, clave); },
};
window.ReportesVista = ReportesVista;

