'use strict';
// ════════════════════════════════════════════════════════════════════════
// REVISIONES UNIFICADAS — núcleo PURO por período (mes, trimestre, semestre, año). Sin DOM; no escribe en el estado.
// Reusa reportes.js (plata, estudio, sueño, foco, objetivos, preguntas) y revision-semanal-calc.js (hábitos, metas, DEBO, índice,
// entrenos, comida, aprendizajes, sugeridos): el mismo dato da igual que en Reportes y en la semanal.
//
// Reglas:
//  · Tasas (%): solo días CERRADOS (hasta ayer). Sumas (plata, estudio, entrenos) y sueño: hasta hoy. Igual que la semanal.
//  · Un número que no se puede atribuir: valor null + motivo. Sin comparación si el dato no existía o empezó a mitad del período
//    anterior (más de 4 días después de su inicio), o si ese año está archivado y sin cargar.
//  · Un cruce exige 10 días con los dos datos y 3 por grupo, y es «Coincide, no causa».
//  · Fechas locales 'YYYY-MM-DD'; nunca toISOString.
// Navegador: window.CMRevPer. Node: module.exports. Todo lo que depende de globales de la app entra por `deps` (ver rpDeps).
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const unaVez = fn => { let v; return () => v || (v = fn()); };   // require() repetido pesa en un año entero
  const R = unaVez(() => (isNode ? require('./reportes.js') : root.CMReportes));
  const C = unaVez(() => (isNode ? require('./revision-semanal-calc.js') : root.CMRevSem));
  const SU = unaVez(() => (isNode ? require('./sueno-stats.js') : root.CMSueno));
  const DL = unaVez(() => (isNode ? require('./deadlines.js') : root.CMDeadlines));

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const AREAS = [['vida', 'Vida'], ['salud', 'Salud'], ['conocimiento', 'Conocimiento'], ['finanzas', 'Finanzas'], ['ia', 'IA']];   // clave de S.habitTrackers, nombre
  const TRAMO = { mensual: 7, trimestral: 14, semestral: 28, anual: 28 };
  const COINCIDE = 'Coincide, no causa';
  const TOLERANCIA_INICIO = 4;

  const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const red = (n, d) => { const k = Math.pow(10, d || 0); return Math.round(n * k) / k; };
  const prom = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const suma = a => a.reduce((x, y) => x + y, 0);
  const pct = (a, b) => (b > 0 ? a / b * 100 : null);
  const dm = f => +f.slice(8) + '/' + +f.slice(5, 7);
  const nf = n => String(red(n, 1)).replace('.', ',');
  const mesDe = mk => MESES[+mk.slice(5, 7) - 1];

  function rpEtiqueta(periodo, clave) {
    if (periodo === 'mensual') return cap(mesDe(clave)) + ' ' + clave.slice(0, 4);
    if (periodo === 'trimestral') return clave.slice(-1) + '.º trimestre ' + clave.slice(0, 4);
    if (periodo === 'semestral') return clave.slice(-1) + '.º semestre ' + clave.slice(0, 4);
    return 'Año ' + clave;
  }
  const _dias = new Map();   // las fechas de un rango no cambian: se arman una vez (la lista no se modifica)
  function dias(rango) {
    if (!rango) return [];
    const k = rango.desde + rango.hasta; let out = _dias.get(k);
    if (!out) { const r = R(); out = []; for (let f = rango.desde; f <= rango.hasta; f = r.repSumarDias(f, 1)) out.push(f); if (_dias.size > 500) _dias.clear(); _dias.set(k, out); }
    return out;
  }
  const corta = (rango, tope) => (rango.desde > tope ? null : { desde: rango.desde, hasta: rango.hasta < tope ? rango.hasta : tope });
  const anios = rango => { const o = []; for (let y = +rango.desde.slice(0, 4); y <= +rango.hasta.slice(0, 4); y++) o.push(y); return o; };

  // ── Dependencias de la app (todas opcionales; en el navegador salen de las globales) ──
  function rpDeps(estado, deps) {
    const d = Object.assign({}, deps || {});
    const nodo = (archivo, nombre) => (isNode ? require(archivo)[nombre] : root[nombre]);
    const glob = n => (typeof root[n] === 'function' ? root[n] : undefined);
    d.foArmarCruces = d.foArmarCruces || (isNode ? require('./foco.js').foArmarCruces : glob('foArmarCruces'));
    d.parecido = d.parecido || nodo('./foco.js', 'foParecido');
    d.rgEntradas = d.rgEntradas || nodo('./registros.js', 'rgEntradas');
    d.rgResumen = d.rgResumen || nodo('./registros.js', 'rgResumen');
    d.habitInicio = d.habitInicio || (typeof habitInicio === 'function' ? habitInicio : null);
    if (!d.vista) {
      const P = estado.principios || {};
      d.vista = typeof root._prVista === 'function' && typeof S !== 'undefined' && estado === S ? root._prVista()   // S es un `let` global: no cuelga de window
        : (isNode ? require('./principios.js').prVistaObjetivos : root.prVistaObjetivos)(P, estado.quarterlyObjectives);
    }
    d.categoriasGasto = d.categoriasGasto || (typeof TXN_CATEGORIES !== 'undefined' ? TXN_CATEGORIES : estado.txnCategories) || {};
    d.categorias = d.categorias || (estado.principios && estado.principios.categorias) || [];
    if (!d.tiposCash && typeof root.acctTypes === 'function') d.tiposCash = root.acctTypes().filter(t => t.cash).map(t => t.id);
    if (d.creditoUsado === undefined) d.creditoUsado = typeof root.calcCreditUsed === 'function' ? root.calcCreditUsed() : null;
    d.fondosMes = d.fondosMes || (typeof root._pfBudgetTotal === 'function' ? root._pfBudgetTotal : () => 0);
    if (!d.aniosFaltantes) d.aniosFaltantes = root.CMAnual ? root.CMAnual.faltan() : ((estado._archivo && estado._archivo.anios) || []);
    d.aniosFaltantes = d.aniosFaltantes.map(Number);
    return d;
  }

  // Mismo armado que _rvDatos (reportes-vista.js).
  function rpDatos(estado, hoy, deps, meses) {
    const fondosMes = {};
    meses.forEach(m => { const v = deps.fondosMes(m); if (v) fondosMes[m] = v; });
    const h = ((estado.habitTrackers && estado.habitTrackers.conocimiento) || []).find(x => x.id === 'habit-estudio');
    const arch = typeof root.habitArchivado === 'function' && root.habitArchivado('habit-estudio');
    return {
      hoy, tiposCash: deps.tiposCash, cuentas: estado.accounts || [], nwHistory: estado.nwHistory || [], accountHistory: estado.accountHistory || [], transactions: estado.transactions || [],
      carteraTx: estado.carteraTx || [], budgets: estado.budgets || {}, fondosMes, creditoUsado: deps.creditoUsado,
      config: (estado.reportes && estado.reportes.config) || {}, cardCharges: estado.cardCharges || [],
      cards: (estado.cards || []).map(k => ({ id: k.id, resetAt: k.resetAt, resetDay: k.resetDay })),
      lawProgress: estado.lawProgress, finales: (estado.sgc && estado.sgc.finales) || [], pomodoroHistory: estado.pomodoroHistory || [],
      studyDays: (h && h.days) || (!arch && estado.studyCalendar && estado.studyCalendar.days) || {},
      foco: estado.foco, sleepLog: estado.sleepLog || {}, workoutLog: estado.workoutLog || {},
    };
  }

  // Recorte de movimientos para no recorrer todo el historial en cada cuenta: los de esos meses más todo lo atado a un reintegro
  // (los reintegros, sus gastos de origen y las cuotas de una compra reintegrada). Da lo mismo que con la lista entera.
  function indexarMovimientos(txs) {
    const reint = new Set(txs.filter(t => t && t.refundOf).map(t => t.refundOf)), fijos = [], porMes = new Map();
    txs.forEach(t => {
      if (!t) return;
      if (t.refundOf || reint.has(t.id) || (t.cardChargeId && reint.has(t.cardChargeId))) { fijos.push(t); return; }
      const m = String(t.date).slice(0, 7); let l = porMes.get(m); if (!l) porMes.set(m, l = []); l.push(t);
    });
    return { fijos, porMes };
  }
  function datosDe(X, desde, hasta) {
    return memo(X, 't' + desde.slice(0, 7) + hasta.slice(0, 7), () => {
      const partes = X.r.repMeses({ desde, hasta }).map(m => X.mov.porMes.get(m) || []);
      return Object.assign({}, X.datos, { transactions: X.mov.fijos.concat(...partes) });
    });
  }
  const gastos = (X, rg, sinCuotas) => X.r.repGastos(datosDe(X, rg.desde, rg.hasta), rg, sinCuotas);
  // repKpiEconomia mira además los 3 meses previos (cobertura) y el registro de patrimonio anterior al inicio.
  function economia(X, rg, comp) {
    const d = comp && comp.desde < rg.desde ? comp.desde : rg.desde;
    let mk = d.slice(0, 7); for (let i = 0; i < 3; i++) mk = X.r.repAnterior('mensual', mk);
    return X.r.repKpiEconomia(datosDe(X, mk + '-01', rg.hasta), rg, comp || null);
  }

  // Lo mismo para sueño, estudio y foco: las funciones reusadas ordenan o filtran todo el historial en cada llamada.
  function indexarDiarios(S) {
    const mapa = o => { const m = new Map(); Object.keys(o || {}).forEach(f => { const k = f.slice(0, 7); let l = m.get(k); if (!l) m.set(k, l = []); l.push([f, o[f]]); }); return m; };
    const pomo = new Map();
    (S.pomodoroHistory || []).forEach(e => { if (!e) return; const k = String(e.date).slice(0, 7); let l = pomo.get(k); if (!l) pomo.set(k, l = []); l.push(e); });
    return { sueno: mapa(S.sleepLog), foco: mapa(S.foco && S.foco.dias), pomo };
  }
  function trozo(X, rg) {   // { sleepLog, focoDias, pomodoroHistory } de los meses que toca el rango
    const a = rg.desde.slice(0, 7), b = rg.hasta.slice(0, 7);
    return memo(X, 'z' + a + b, () => {
      const meses = a <= b ? X.r.repMeses({ desde: a + '-01', hasta: b + '-01' }) : [];
      const obj = m => Object.fromEntries([].concat(...meses.map(k => m.get(k) || [])));
      return { sleepLog: obj(X.idx.sueno), focoDias: obj(X.idx.foco), pomodoroHistory: [].concat(...meses.map(k => X.idx.pomo.get(k) || [])) };
    });
  }
  const focoDe = (X, rg) => X.r.repFoco({ foco: Object.assign({}, X.estado.foco, { dias: trozo(X, rg).focoDias }) }, rg, null, {});

  // ── Hábitos ── misma regla que rsHabitos (posible desde el inicio; descanso no; hecho 1, parcial ½), con el inicio calculado una sola vez.
  function prepararHabitos(trackers, deps) {
    const out = [];
    Object.keys(trackers || {}).forEach(sec => (Array.isArray(trackers[sec]) ? trackers[sec] : []).forEach(h => {
      if (!h) return;
      const days = h.days || {};
      let ini = null;
      if (deps.habitInicio) ini = deps.habitInicio(h);
      else for (const k in days) if (ini === null || k < ini) ini = k;
      out.push({ sec, id: h.id, nombre: h.name || h.nombre || '', emoji: h.emoji || '', days, ini });
    }));
    return out;
  }
  function habitosEn(lista, fechas) {
    let puntos = 0, posibles = 0;
    lista.forEach(h => {
      if (h.ini == null) return;
      for (let i = 0; i < fechas.length; i++) {
        const f = fechas[i]; if (f < h.ini) continue;
        const v = h.days[f]; if (v === 'rest') continue;
        posibles++; if (v === 'done' || v === 'studied') puntos++; else if (v === 'partial') puntos += 0.5;
      }
    });
    return { puntos, posibles, pct: pct(puntos, posibles) };
  }

  // rsMetas de un rango = suma de rsMetas día por día; cada día se calcula una sola vez.
  function metasEn(X, rango) {
    const t = [0, 0, 0, 0];
    dias(rango).forEach(f => {
      const d = memo(X, 'g' + f, () => { const m = X.c.rsMetas(X.estado.goals, { desde: f, hasta: f }); return [m.hechas, m.total, m.debo.hechas, m.debo.total]; });
      for (let i = 0; i < 4; i++) t[i] += d[i];
    });
    const par = (hechas, total) => ({ hechas, total, pct: pct(hechas, total) });
    return Object.assign(par(t[0], t[1]), { debo: par(t[2], t[3]), sinDebo: par(t[0] - t[2], t[1] - t[3]) });
  }

  // ── Contexto de un cálculo ──
  function contexto(estado, hoy, deps, meses) {
    const d = rpDeps(estado, deps), r = R();
    const X = { estado, hoy, deps: d, r, c: C(), ayer: r.repSumarDias(hoy, -1), datos: rpDatos(estado, hoy, d, meses), habitos: prepararHabitos(estado.habitTrackers, d), memo: new Map() };
    X.mov = indexarMovimientos(estado.transactions || []);
    X.idx = indexarDiarios(estado);
    X.desde = desdeCuando(X);
    return X;
  }
  const memo = (X, k, fn) => { if (!X.memo.has(k)) X.memo.set(k, fn()); return X.memo.get(k); };
  const faltan = (X, rango) => anios(rango).filter(y => X.deps.aniosFaltantes.includes(y));

  // Primer día con registro de cada dato.
  function desdeCuando(X) {
    const S = X.estado, min = (l, f) => l.reduce((m, x) => { const v = f(x); return v && (!m || v < m) ? v : m; }, null);
    const llaves = (o, ok) => min(Object.keys(o || {}).filter(k => !ok || ok(o[k])), k => k);
    const tareas = l => Array.isArray(l) && l.some(g => g && !g.archived);
    const tx = S.transactions || [];
    const habit = min(X.habitos, h => h.ini);
    const o = {
      habitos: habit,
      metas: llaves(S.goals, tareas), debo: llaves(S.goals, l => Array.isArray(l) && l.some(g => g && g.debo && !g.archived)),
      sueno: llaves(S.sleepLog), comida: llaves(S.comidas && S.comidas.registro), entreno: llaves(S.workoutLog), foco: llaves(S.foco && S.foco.dias),
      estudio: min(S.pomodoroHistory || [], e => e && e.date), finales: min((S.sgc && S.sgc.finales) || [], e => e && e.fecha),
      gasto: min(tx, t => t && t.type === 'expense' && t.date), ingreso: min(tx, t => t && t.type === 'income' && t.date),
      util: min(tx, t => t && t.verdict && t.date), pantalla: llaves(S.foco && S.foco.pantalla),
      ia: min(X.habitos.filter(h => h.sec === 'ia'), h => h.ini), objetivos: min(X.deps.vista, x => x.cumplidoEl),
    };
    return o;
  }
  // ¿El dato de `fuente` cubre este rango como para compararlo? null = sí; si no, el motivo.
  function incompleto(X, fuente, rango) {
    const f = faltan(X, rango); if (f.length) return 'El año ' + f.join(', ') + ' está archivado y sin cargar';
    if (!fuente) return null;
    const d = X.desde[fuente];
    if (!d || d > rango.hasta) return 'Todavía no se registraba';
    if (d > X.r.repSumarDias(rango.desde, TOLERANCIA_INICIO)) return 'Se registra desde el ' + dm(d) + ': ese período está a medias';
    return null;
  }

  // ── Indicadores ── [área, id, nombre, tipo, fuente(desde), principal, menos, neutro]
  const IND = [
    ['Vida', 'habitos', 'Hábitos cumplidos', 'pct', 'habitos', 1], ['Vida', 'metas', 'Metas del día', 'pct', 'metas', 1], ['Vida', 'debo', 'DEBO', 'pct', 'debo', 1], ['Vida', 'promesas', 'Promesas', 'pct', null, 1],
    ['Salud', 'sueno', 'Sueño promedio', 'min', 'sueno', 1], ['Salud', 'bed', 'Hora de acostarte', 'bed', 'sueno', 1, 1], ['Salud', 'cortas', 'Noches debajo de 7 h', 'pct', 'sueno', 1, 1], ['Salud', 'entrenos', 'Entrenos', 'int', 'entreno', 1],
    ['Salud', 'regularidad', 'Regularidad al acostarte', 'dur', 'sueno', 0, 1], ['Salud', 'wake', 'Hora de levantarte', 'bed', 'sueno', 0, 0, 1], ['Salud', 'comida', 'Comida sana', 'pct', 'comida', 0],
    ['Conocimiento', 'estudio', 'Horas de estudio', 'h', 'estudio', 1], ['Conocimiento', 'finales', 'Finales aprobados', 'int', null, 1], ['Conocimiento', 'racha', 'Racha más larga', 'int', 'habitos', 1], ['Conocimiento', 'avance', 'Avance de la carrera', 'pct', null, 1],
    ['Conocimiento', 'sesiones', 'Sesiones Pomodoro', 'int', 'estudio', 0], ['Conocimiento', 'nota', 'Promedio de notas', 'n2', null, 0], ['Conocimiento', 'promedioCarrera', 'Promedio de la carrera', 'n2', null, 0], ['Conocimiento', 'horasExamen', 'Horas por examen', 'h', 'estudio', 0, 0, 1],
    ['Finanzas', 'gasto', 'Gasto', 'plata', 'gasto', 1, 1], ['Finanzas', 'ahorro', 'Tasa de ahorro', 'pct', 'ingreso', 1], ['Finanzas', 'inutil', 'Gasto inútil', 'pct', 'util', 1, 1], ['Finanzas', 'cobertura', 'Meses que podés cubrir', 'meses', null, 1],
    ['Finanzas', 'presupuesto', 'Presupuesto usado', 'pct', null, 0, 1], ['Finanzas', 'patrimonio', 'Cambio del patrimonio', 'plata', null, 0], ['Finanzas', 'ventas', 'Ganancia de lo vendido', 'plata', null, 0],
    ['Finanzas', 'disponible', 'Plata disponible', 'plata', null, 0], ['Finanzas', 'deudaNeta', 'Deuda de tarjeta menos disponible', 'plata', null, 0, 1],
    ['IA', 'ia', 'Hábitos de IA', 'pct', 'ia', 1], ['IA', 'objetivosIA', 'Objetivos de IA cumplidos', 'int', 'objetivos', 1],
    ['Foco', 'atencion', 'Atención', 'n1', 'foco', 1], ['Foco', 'energia', 'Energía', 'n1', 'foco', 1], ['Foco', 'pantalla', 'Pantalla por semana', 'h', 'pantalla', 1, 1],
  ].map(([area, id, nombre, tipo, fuente, principal, menos, neutro]) => ({ area, id, nombre, tipo, fuente, principal: !!principal, menos: !!menos, neutro: !!neutro }));
  const DEC = { pct: 0, int: 0, min: 0, bed: 0, dur: 0, plata: 0, h: 1, n1: 1, n2: 2, meses: 1 };
  const SIN_MEJOR = ['wake', 'horasExamen', 'avance', 'promedioCarrera', 'disponible', 'deudaNeta', 'patrimonio'];

  // Promesas del período = las de las revisiones MENSUALES de sus meses (estructura propuesta: items['mensual:YYYY-MM'].promesas).
  function promesasDe(X, clave) {
    const it = ((X.estado.reportes && X.estado.reportes.items) || {})[clave];
    const l = it && Array.isArray(it.promesas) ? it.promesas.filter(p => p && String(p.text || '').trim()) : [];
    const hechas = l.filter(p => p.done).length;
    return { hechas, total: l.length, lista: l.map(p => ({ id: p.id, text: p.text, done: !!p.done })) };
  }
  function promesasMeses(X, rango) {
    // Solo meses enteros dentro del rango: la promesa es del mes, no de una parte.
    const meses = X.r.repMeses(rango).filter(m => m + '-01' >= rango.desde).map(m => Object.assign({ mes: m }, promesasDe(X, 'mensual:' + m)));
    return { hechas: suma(meses.map(m => m.hechas)), total: suma(meses.map(m => m.total)), porMes: meses.filter(m => m.total) };
  }

  // Todos los indicadores de un rango: rs = sumas (hasta hoy), rt = tasas (hasta ayer; puede ser null).
  function valores(X, rs, tope) {
    const hasta = tope || X.ayer;
    return memo(X, 'v' + rs.desde + rs.hasta + hasta, () => {
      const { r, c, estado: S, datos } = X, rt = corta(rs, hasta), o = {};
      const pon = (k, v, det, motivo) => { o[k] = v == null || !isFinite(v) ? { v: null, motivo: motivo || 'Sin registros', det: '' } : { v, det: det || '' }; };
      const sinCargar = faltan(X, rs);
      if (sinCargar.length) { IND.forEach(f => pon(f.id, null, '', 'El año ' + sinCargar.join(', ') + ' está archivado y sin cargar')); return o; }
      const ft = dias(rt), cero = { desde: '9999-12-31', hasta: '9999-12-30' }, t = rt || cero;
      const hab = habitosEn(X.habitos, ft);
      pon('habitos', hab.pct, nf(hab.puntos) + ' de ' + hab.posibles + ' posibles');
      const me = metasEn(X, t);
      pon('metas', me.pct, me.hechas + ' de ' + me.total + ', DEBO incluidas');
      pon('debo', me.debo.pct, me.debo.hechas + ' de ' + me.debo.total);
      const pr = promesasMeses(X, rs);
      pon('promesas', pct(pr.hechas, pr.total), pr.hechas + ' de ' + pr.total, 'No hay promesas guardadas en el período');
      const tz = trozo(X, rs), su = c.rsSueno(tz.sleepLog, rs), res = SU().resumen(tz.sleepLog, rs), nHoras = SU().noches(tz.sleepLog, rs).filter(n => n.horas != null).length;
      pon('sueno', su.minutos, su.noches + (su.noches === 1 ? ' noche registrada' : ' noches registradas'));
      pon('bed', su.bedMin, su.bedN + ' noches');
      pon('cortas', pct(su.cortas, nHoras), su.cortas + ' de ' + nHoras);
      pon('regularidad', res.desvio, res.desvio == null ? '' : SU().textoRegularidad(res.desvio), 'Hacen falta al menos ' + SU().MIN_REGULARIDAD + ' noches con horario');
      pon('wake', res.wakeMin);
      if (c.rsHayEntrenos(S.workoutLog, rs.hasta)) { const en = c.rsEntreno(S.workoutLog, rs); pon('entrenos', en.sesiones, en.series + ' series'); } else pon('entrenos', null);
      const co = c.rsComidaSana(S.comidas, t); pon('comida', co.pct, 'de lo clasificado');
      const est = c.rsEstudio(tz.pomodoroHistory, rs), hayEst = !!X.desde.estudio && X.desde.estudio <= rs.hasta;
      const diasEst = new Set(tz.pomodoroHistory.filter(e => e && e.date >= rs.desde && e.date <= rs.hasta && +e.minutes > 0).map(e => e.date)).size;
      pon('estudio', hayEst ? est.horas : null, diasEst + (diasEst === 1 ? ' día con estudio' : ' días con estudio'));
      pon('sesiones', hayEst ? est.sesiones : null);
      const k = r.repKpiConocimiento(Object.assign({}, datos, { pomodoroHistory: tz.pomodoroHistory }), rs, null), rendidos = k.examenes.valor;
      pon('finales', k.finalesAprobados.valor, rendidos ? rendidos + ' rendidos' : 'sin exámenes en el período');
      pon('racha', k.rachaEstudio.valor || null, 'días seguidos');
      const materias = ((S.lawProgress && S.lawProgress.years) || []).reduce((a, y) => a.concat(y.subjects || []), []);
      const aprob = materias.filter(s => s.done && (!s.doneAt || s.doneAt <= rs.hasta)).length;
      pon('avance', k.avanceCarrera.valor, aprob + ' de ' + materias.length + ' materias', k.avanceCarrera.motivo);
      pon('nota', k.promedioPeriodo.valor, '', k.promedioPeriodo.motivo);
      pon('promedioCarrera', k.promedioCarrera.valor, '', k.promedioCarrera.motivo);
      pon('horasExamen', rendidos && hayEst ? red(est.horas / rendidos, 1) : null, '', 'Sin exámenes en el período');
      const e = economia(X, rs, null), hayGasto = !!X.desde.gasto && X.desde.gasto <= rs.hasta;
      const cuotas = gastos(X, rs, true).cuotasDia1;
      pon('gasto', hayGasto ? e.gastos.valor : null, cuotas ? 'incluye cuotas de tarjeta del día 1' : '');
      pon('ahorro', e.tasaAhorro.valor, e.tasaAhorro.ingresos != null ? 'ingresos ' + e.tasaAhorro.ingresos : '', e.tasaAhorro.motivo);
      pon('inutil', e.utilidad.valor, e.utilidad.pctClasificado != null ? 'del ' + e.utilidad.pctClasificado + '% que clasificaste' : '', e.utilidad.motivo);
      pon('cobertura', e.cobertura.valor, '', e.cobertura.motivo);
      pon('presupuesto', e.presupuesto.valor, '', e.presupuesto.motivo);
      pon('patrimonio', e.patrimonio.valor, '', e.patrimonio.motivo);
      pon('ventas', e.inversiones.valor, '', e.inversiones.motivo);
      const hayCuentas = !!(S.accounts || []).length;
      pon('disponible', hayCuentas ? e.activosLiquidos.valor : null, '', e.activosLiquidos.motivo || 'No hay cuentas cargadas');
      pon('deudaNeta', hayCuentas ? e.pasivoMenosLiquidos.valor : null, '', e.pasivoMenosLiquidos.motivo || 'No hay cuentas cargadas');
      o.eco = e; o.cuotas = cuotas;
      const ia = habitosEn(X.habitos.filter(h => h.sec === 'ia'), ft);
      pon('ia', ia.pct, nf(ia.puntos) + ' de ' + ia.posibles + ' posibles', 'No hay hábitos en IA');
      const obj = X.deps.vista.filter(x => x.estado === 'cumplido' && x.seccion === 'IA' && x.cumplidoEl >= rs.desde && x.cumplidoEl <= rs.hasta).length;
      pon('objetivosIA', X.desde.objetivos && X.desde.objetivos <= rs.hasta ? obj : null);
      const fo = focoDe(X, t);
      const pa = r.repFoco({ foco: S.foco }, rs, null, {}).pantalla;   // la pantalla es por semana completa: mira hasta hoy
      pon('atencion', fo.atencion.valor, (fo.atencion.dias || 0) + ' cierres del día');
      pon('energia', fo.energia.valor, (fo.energia.dias || 0) + ' cierres del día');
      pon('pantalla', pa.valor, pa.semanas ? pa.semanas + ' semanas completas' : '', pa.motivo);
      return o;
    });
  }

  // Índice del período: mismas tasas que la semanal (hábitos, metas SIN DEBO, DEBO, promesas).
  function rpIndice(X, rs, tope) {
    return memo(X, 'i' + rs.desde + rs.hasta + (tope || X.ayer), () => {
      const rt = corta(rs, tope || X.ayer), sinCargar = faltan(X, rs);
      if (sinCargar.length) return { valor: null, comps: [], motivo: 'El año ' + sinCargar.join(', ') + ' está archivado y sin cargar' };
      const t = rt || { desde: '9999-12-31', hasta: '9999-12-30' }, m = metasEn(X, t), h = habitosEn(X.habitos, dias(rt)), p = promesasMeses(X, rs);
      const comps = [['Hábitos', h.pct], ['Metas sin DEBO', m.sinDebo.pct], ['DEBO', m.debo.pct], ['Promesas', pct(p.hechas, p.total)]].filter(x => x[1] != null).map(x => ({ nombre: x[0], pct: x[1] }));
      return { valor: X.c.rsIndice(comps.map(x => x.pct)), comps, motivo: comps.length ? null : 'Sin hábitos ni metas registrados en el período' };
    });
  }

  function diaADia(X, rs) {
    return memo(X, 'd' + rs.desde + rs.hasta, () => dias(rs).map(f => {
      const vacio = f >= X.hoy || faltan(X, { desde: f, hasta: f }).length;
      if (vacio) return { fecha: f, idx: null, hab: null, met: null, debo: null, futuro: f >= X.hoy };
      const h = habitosEn(X.habitos, [f]), m = metasEn(X, { desde: f, hasta: f });
      const d = { fecha: f, hab: h.posibles ? [h.puntos, h.posibles] : null, met: m.total ? [m.hechas, m.total] : null,
        debo: m.debo.total ? [m.debo.hechas, m.debo.total] : null, sinDebo: m.sinDebo.total ? [m.sinDebo.hechas, m.sinDebo.total] : null };
      d.idx = X.c.rsIndiceDia(d);
      return d;
    }));
  }

  // Mejor y peor tramo de n días con índice (hacen falta al menos 2n).
  function tramos(serie, n) {
    const v = serie.filter(d => d.idx != null); if (v.length < n * 2) return null;
    let s = suma(v.slice(0, n).map(d => d.idx)), hi = [s, 0], lo = [s, 0];
    for (let i = n; i < v.length; i++) { s += v[i].idx - v[i - n].idx; if (s > hi[0]) hi = [s, i - n + 1]; if (s < lo[0]) lo = [s, i - n + 1]; }
    if (hi[0] === lo[0]) return null;
    const mk = z => ({ desde: v[z[1]].fecha, hasta: v[z[1] + n - 1].fecha, indice: Math.round(z[0] / n) });
    return { dias: n, mejor: mk(hi), peor: mk(lo) };
  }
  // El día que mejor parte el mes en dos: mínimo 7 días de cada lado y 12 puntos de diferencia.
  function quiebre(serie) {
    const v = serie.filter(d => d.idx != null); if (v.length < 20) return null;
    let best = null;
    for (let i = 7; i <= v.length - 7; i++) {
      const a = prom(v.slice(0, i).map(d => d.idx)), b = prom(v.slice(i).map(d => d.idx)), w = Math.abs(a - b) * Math.sqrt(i * (v.length - i));
      if (!best || w > best.w) best = { w, a, b, fecha: v[i].fecha };
    }
    return Math.abs(best.a - best.b) < 12 ? null : { fecha: best.fecha, antes: Math.round(best.a), despues: Math.round(best.b) };
  }

  // Sueño, estudio y entrenos de un tramo, por día.
  function perfil(X, rango) {
    const v = valores(X, rango), n = dias(rango).length;
    return { desde: rango.desde, hasta: rango.hasta, sueno: v.sueno.v, bed: v.bed.v,
      estudioPorDia: v.estudio.v == null ? null : red(v.estudio.v * 60 / n), entrenosPorSemana: v.entrenos.v == null ? null : red(v.entrenos.v / n * 7, 1) };
  }

  // En curso, las tasas del anterior también dejan afuera su último día («hoy» tampoco cuenta acá).
  const topeComp = (X, rango, comp) => (X.r.repParcial(rango, X.hoy) ? X.r.repSumarDias(comp.hasta, -1) : comp.hasta);
  function comparar(X, f, actual, base) {
    if (actual == null || base == null) return { valor: base == null ? null : base, delta: null, pct: null, tono: 'na' };
    const c = X.c.rsComparar(actual, base, { dec: DEC[f.tipo], menosEsMejor: f.menos });
    if (['min', 'bed', 'dur'].includes(f.tipo) && Math.abs(actual - base) < 5) return { valor: base, delta: 0, pct: 0, tono: 'igual' };
    return { valor: base, delta: c.delta, pct: ['int', 'plata', 'h', 'n1', 'n2', 'meses'].includes(f.tipo) && base > 0 ? c.pct : null, tono: c.delta === 0 ? 'igual' : f.neutro ? 'neutro' : c.tono };
  }

  // Meses (claves) de la serie de 12: termina en el último mes del período que ya empezó.
  function meses12(X, rango) {
    const fin = rango.hasta < X.hoy ? rango.hasta : X.hoy, out = [];
    let mk = fin.slice(0, 7);
    for (let i = 0; i < 12; i++) { out.unshift(mk); mk = X.r.repAnterior('mensual', mk); }
    return out;
  }
  function valorMes(X, f, mk) {
    const rg = X.r.repRango('mensual', mk), rs = corta(rg, X.hoy);
    if (!rs) return null;
    if (incompleto(X, f.fuente, rs)) return null;
    return valores(X, rs)[f.id].v;
  }

  function indicadores(X, periodo, rango, rs, comp, clave) {
    const act = valores(X, rs), ant = valores(X, comp, topeComp(X, rango, comp)), m12 = meses12(X, rango);
    const semestres = periodo === 'anual' ? [X.r.repRango('semestral', clave + '-S1'), X.r.repRango('semestral', clave + '-S2')] : null;
    const enCurso = X.r.repParcial(rango, X.hoy);
    return IND.map(f => {
      const a = act[f.id], fila = Object.assign({}, f, { actual: a.v, motivo: a.v == null ? a.motivo : null, det: a.det || '' });
      const no = incompleto(X, f.fuente, comp), b = no ? null : ant[f.id].v;
      fila.vsAnterior = Object.assign(comparar(X, f, a.v, b), { modo: 'anterior', motivo: no || (b == null ? ant[f.id].motivo : null) });
      // Año sin año anterior: 2.º semestre contra el 1.º (solo tasas y promedios, con el año cerrado).
      if (semestres && !enCurso && fila.vsAnterior.tono === 'na' && a.v != null && !['int', 'plata', 'h'].includes(f.tipo) && !f.neutro && !SIN_MEJOR.includes(f.id)) {
        const [s1, s2] = semestres;
        if (!incompleto(X, f.fuente, s1) && !incompleto(X, f.fuente, s2)) {
          const v1 = valores(X, s1)[f.id].v, v2 = valores(X, s2)[f.id].v;
          if (v1 != null && v2 != null) fila.vsAnterior = Object.assign(comparar(X, f, v2, v1), { modo: 'semestres', motivo: null });
        }
      }
      fila.serie12 = m12.map(mk => ({ mes: mk, v: valorMes(X, f, mk) }));
      let mejor = null;
      if (!f.neutro && !SIN_MEJOR.includes(f.id)) {
        const l = fila.serie12.filter(x => x.v != null);
        if (l.length > 1) mejor = l.reduce((x, y) => (f.menos ? y.v < x.v : y.v > x.v) ? y : x);
      }
      fila.mejorMes = mejor;
      if (periodo === 'mensual') {
        const previos = []; let mk = clave; for (let i = 0; i < 3; i++) { mk = X.r.repAnterior('mensual', mk); previos.push(valorMes(X, f, mk)); }
        const p3 = previos.every(v => v != null) && !SIN_MEJOR.includes(f.id) && !['finales', 'nota'].includes(f.id) ? prom(previos) : null;
        fila.vsPrevios = p3 == null ? null : Object.assign(comparar(X, f, a.v, p3), { promedio: p3 });
      } else fila.vsPrevios = null;
      return fila;
    }).filter(f => f.actual != null || f.serie12.some(x => x.v != null));
  }

  const magnitud = f => { const c = f.vsAnterior; return c.pct != null ? Math.abs(c.pct) : f.tipo === 'pct' ? Math.abs(c.delta) : 0; };
  function extremos(filas) {
    const l = filas.filter(f => f.principal && (f.vsAnterior.tono === 'bien' || f.vsAnterior.tono === 'mal')).sort((a, b) => magnitud(b) - magnitud(a));
    const pick = t => { const f = l.find(x => x.vsAnterior.tono === t); return f ? { id: f.id, nombre: f.nombre, tipo: f.tipo, delta: f.vsAnterior.delta, pct: f.vsAnterior.pct } : null; };
    return { mejoro: pick('bien'), empeoro: pick('mal') };
  }
  const cambioTexto = x => x.nombre + ' (' + (x.delta > 0 ? '+' : '−') + nf(Math.abs(x.pct != null ? x.pct : x.delta)) + (x.pct != null ? '%' : x.tipo === 'pct' ? ' pp' : ['min', 'bed', 'dur'].includes(x.tipo) ? ' min' : '') + ')';

  function hallazgo(periodo, clave, q, porMes, filas) {
    if (q) return { tipo: 'quiebre', datos: q, texto: cap(mesDe(clave)) + ' se partió en dos el ' + dm(q.fecha) + ': ' + q.antes + ' de índice antes, ' + q.despues + ' después.' };
    if (periodo !== 'mensual' && porMes.mejor) {
      const a = porMes.mejor, b = porMes.peor;
      return { tipo: 'meses', datos: { mejor: a, peor: b }, texto: 'Tu mejor mes fue ' + mesDe(a.mes) + ', con ' + a.indice + '. El más flojo, ' + mesDe(b.mes) + ', con ' + b.indice + '.' };
    }
    const e = extremos(filas);
    if (!e.mejoro || !e.empeoro) return null;
    return { tipo: 'cambios', datos: e, texto: 'Lo que más mejoró: ' + cambioTexto(e.mejoro) + '. Lo que más empeoró: ' + cambioTexto(e.empeoro) + '.' };
  }

  // ── Plata ──
  function plata(X, periodo, rango, rs, comp) {
    const { r, datos, estado: S } = X;
    if (faltan(X, rs).length) return null;
    const conAnt = !incompleto(X, 'gasto', comp);
    const e = economia(X, rs, conAnt ? comp : null), sinC = gastos(X, rs, true);
    const cats = X.deps.categoriasGasto, nombre = c => (cats[c] && cats[c].label) || (c === 'other' ? 'Otros' : cap(c));
    const categorias = e.gastos.porCategoria.map(c => ({ id: c.categoria, nombre: nombre(c.categoria), actual: c.valor, anterior: conAnt ? c.anterior : null, delta: conAnt ? red(c.valor - c.anterior, 2) : null }))
      .sort((a, b) => Math.abs(b.delta != null ? b.delta : b.actual) - Math.abs(a.delta != null ? a.delta : a.actual));
    const meses = r.repMeses(rs).map(mk => {
      const m = corta(r.repRango('mensual', mk), X.hoy);
      if (!m || faltan(X, m).length) return { mes: mk, gasto: null, ingresos: null, cuotas: null, presupuestoUsado: null };
      const v = valores(X, m);
      return { mes: mk, gasto: v.gasto.v, ingresos: v.eco.tasaAhorro.ingresos != null ? v.eco.tasaAhorro.ingresos : null, cuotas: v.cuotas, presupuestoUsado: v.presupuesto.v };
    });
    // Tope por categoría (mismas partes que _repPresupuesto); solo si todos los meses tienen presupuesto.
    const topes = {};
    if (e.presupuesto.valor != null) r.repMeses(rs).forEach(mk => {
      const b = (datos.budgets || {})[mk] || {};
      (b.fixed || []).forEach(it => { if (it.category) topes[it.category] = (topes[it.category] || 0) + (+it.v1 || 0) * (+it.v2 || 0) * (+it.v3 || 0); });
      ['reserved', 'seasonal'].forEach(k => (b[k] || []).forEach(it => { if (it.category) topes[it.category] = (topes[it.category] || 0) + (+it.amount || 0); }));
    });
    const porCat = {}; e.gastos.porCategoria.forEach(c => { porCat[c.categoria] = c.valor; });
    const ventas = (S.carteraTx || []).filter(x => x && x.fecha >= rs.desde && x.fecha <= rs.hasta).map(x => ({ id: x.id, simbolo: x.simbolo, fecha: x.fecha, resultado: +x.resultado || 0 })).sort((a, b) => a.fecha.localeCompare(b.fecha));
    return {
      gasto: e.gastos.valor, gastoAnterior: conAnt ? e.gastos.anterior : null, sinCuotas: sinC.total, cuotasDia1: sinC.cuotasDia1,
      categorias, porMes: meses,
      patrimonio: e.patrimonio, ahorro: e.tasaAhorro,
      presupuesto: Object.assign({}, e.presupuesto, { porCategoria: Object.keys(topes).map(c => ({ id: c, nombre: nombre(c), tope: red(topes[c], 2), gastado: porCat[c] || 0 })).sort((a, b) => b.gastado / (b.tope || 1) - a.gastado / (a.tope || 1)) }),
      cobertura: e.cobertura, disponible: e.activosLiquidos, deudaNeta: e.pasivoMenosLiquidos, deudaTarjeta: X.deps.creditoUsado != null && rs.hasta >= X.hoy ? X.deps.creditoUsado : null,
      cuentasElegibles: (S.accounts || []).filter(a => (!a.currency || a.currency === 'ARS') && !(X.deps.tiposCash || ['cash', 'bank', 'prestamo']).includes(a.type))
        .map(a => ({ id: a.id, nombre: a.name || 'Cuenta', marcada: ((datos.config.cuentasLiquidas) || []).includes(a.id) })),
      utilidad: e.utilidad, inversiones: e.inversiones, ventas,
    };
  }

  // ── Calendarios de hábitos ──
  const estadoDia = v => (v === 'done' || v === 'studied' ? 'd' : v === 'partial' ? 'p' : v === 'missed' ? 'm' : v === 'rest' ? 'r' : 'n');
  function lecturaHabito(periodo, faltas, h, porMes, q) {
    const f = faltas.length;
    if (f < 3) return f ? 'Casi perfecto: ' + f + (f === 1 ? ' falta' : ' faltas') + ' en todo el período.' : 'Sin una sola falta.';
    if (periodo === 'mensual') { if (q) { const d = faltas.filter(x => x >= q.fecha).length; if (d / f >= 0.68) return d + ' de ' + f + ' faltas fueron desde el ' + dm(q.fecha) + '.'; } }
    else {
      const pm = porMes.filter(x => x.posibles > 8).sort((a, b) => b.pct - a.pct);
      if (pm.length > 1 && pm[0].pct - pm[pm.length - 1].pct >= 18) return 'Mejor ' + mesDe(pm[0].mes) + ' (' + red(pm[0].pct) + '%), peor ' + mesDe(pm[pm.length - 1].mes) + ' (' + red(pm[pm.length - 1].pct) + '%).';
    }
    if (h.pct < 45) return 'Menos de la mitad de los días. Tal como está planteado, no está funcionando.';
    const w = {};
    h.posiblesLista.forEach(x => { const k = X_wd(x); w[k] = w[k] || [0, 0]; w[k][1]++; });
    faltas.forEach(x => { w[X_wd(x)][0]++; });
    const t = Object.keys(w).filter(k => w[k][1] >= 3).sort((a, b) => w[b][0] / w[b][1] - w[a][0] / w[a][1])[0];
    if (t && w[t][0] >= 3 && w[t][0] / w[t][1] > f / h.posiblesLista.length * 1.5) return 'Se cae los ' + DIAS[t].replace(/([^s])$/, '$1s') + ': ' + w[t][0] + ' de ' + w[t][1] + ' sin hacer.';
    return f + ' faltas repartidas, sin un día que se repita.';
  }
  const X_wd = ds => R().repParse(ds).getDay();
  function calendarios(X, periodo, rango, comp, q) {
    const rt = corta(rango, X.ayer), ft = dias(rt), ftAnt = dias(corta(comp, topeComp(X, rango, comp))), todos = dias(rango);
    return AREAS.reduce((out, [sec, area]) => out.concat(X.habitos.filter(h => h.sec === sec).map(h => {
      const a = habitosEn([h], ft); if (!a.posibles) return null;
      const lista = ft.filter(f => h.ini != null && f >= h.ini && h.days[f] !== 'rest');
      const faltas = lista.filter(f => !['done', 'studied', 'partial'].includes(h.days[f]));
      const b = habitosEn([h], ftAnt), hayAnt = !faltan(X, comp).length && b.posibles >= a.posibles * 0.8;
      const porMes = rt ? X.r.repMeses(rt).map(mk => Object.assign({ mes: mk }, habitosEn([h], ft.filter(f => f.startsWith(mk))))) : [];
      return { id: h.id, seccion: sec, area, nombre: h.nombre, emoji: h.emoji, empezoEl: h.ini > rango.desde ? h.ini : null,
        puntos: a.puntos, posibles: a.posibles, pct: a.pct, deltaPp: hayAnt ? Math.round(a.pct) - Math.round(b.pct) : null,
        dias: todos.map(f => ({ fecha: f, estado: f >= X.hoy && !h.days[f] ? 'n' : h.ini == null || f < h.ini ? 'r' : estadoDia(h.days[f]) })),
        lectura: lecturaHabito(periodo, faltas, { pct: a.pct, posiblesLista: lista }, porMes, q) };
    }).filter(Boolean)), []);
  }

  // ── Evolución ──
  function semanas(X, rango) {   // tramos lunes–domingo recortados al período
    const out = []; let a = rango.desde;
    while (a <= rango.hasta) {
      let b = a; while (X.r.repParse(b).getDay() !== 0 && b < rango.hasta) b = X.r.repSumarDias(b, 1);
      out.push({ desde: a, hasta: b }); a = X.r.repSumarDias(b, 1);
    }
    return out;
  }
  function filaTramo(X, etiqueta, rg) {
    const rs = corta(rg, X.hoy); if (!rs) return null;
    const v = valores(X, rs), serie = diaADia(X, rs).map(d => d.idx).filter(x => x != null);
    return { etiqueta, desde: rg.desde, hasta: rg.hasta, dias: serie.length, indice: rpIndice(X, rs).valor, indiceDias: serie.length ? Math.round(prom(serie)) : null,
      sueno: v.sueno.v, estudio: v.estudio.v, entrenos: v.entrenos.v, gasto: v.gasto.v, finales: dias(rs).length ? X.datos.finales.filter(f => f && f.fecha >= rs.desde && f.fecha <= rs.hasta).length : 0 };
  }
  function evolucion(X, periodo, rango, rs, serie) {
    const S = X.estado, finales = X.datos.finales.filter(f => f && f.fecha >= rango.desde && f.fecha <= rango.hasta).map(f => {
      const d = X.r.repSumarDias(f.fecha, -21), previas = X.c.rsEstudio(trozo(X, { desde: d, hasta: f.fecha }).pomodoroHistory, { desde: d, hasta: X.r.repSumarDias(f.fecha, -1) });
      return { id: f.id, fecha: f.fecha, materia: f.materia || f.nombre || f.name || '', rendido: !!f.done, aprobado: !!f.aprobo, horasPrevias: X.desde.estudio && X.desde.estudio <= d ? previas.horas : null };
    }).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const porDia = periodo === 'mensual';
    const gastoDia = f => (X.desde.gasto && f >= X.desde.gasto ? gastos(X, { desde: f, hasta: f }, false).total : null);
    const punto = rg => {
      const d = dias(rg), idx = diaADia(X, rg).map(x => x.idx).filter(x => x != null);
      const tz = trozo(X, rg), su = X.c.rsSueno(tz.sleepLog, rg), est = X.c.rsEstudio(tz.pomodoroHistory, rg), at = focoDe(X, rg).atencion.valor;
      return { desde: rg.desde, hasta: rg.hasta, idx: idx.length ? Math.round(prom(idx)) : null, sueno: su.minutos, estudio: X.desde.estudio && X.desde.estudio <= rg.hasta ? est.horas : null,
        entrenos: X.c.rsHayEntrenos(S.workoutLog, rg.hasta) ? X.c.rsEntreno(S.workoutLog, rg).sesiones : null,
        gasto: X.desde.gasto && X.desde.gasto <= rg.hasta ? gastos(X, rg, false).total / d.length : null, atencion: at };
    };
    let puntos = [];
    if (rs && !faltan(X, rs).length) puntos = porDia ? dias(rs).map(f => Object.assign(punto({ desde: f, hasta: f }), { gasto: gastoDia(f) }))
      : semanas(X, rs).filter(w => dias(w).length >= 4).map(punto);
    const filas = (porDia ? semanas(X, rango).map(w => filaTramo(X, dm(w.desde) + ' al ' + dm(w.hasta), w)) : X.r.repMeses(rango).map(mk => filaTramo(X, cap(mesDe(mk)), X.r.repRango('mensual', mk)))).filter(Boolean);
    const conIdx = filas.filter(f => f.indiceDias != null && f.dias > 3).sort((a, b) => b.indiceDias - a.indiceDias);
    let diasSemana = null;
    if (porDia) {
      const w = {}; serie.forEach(d => { if (d.idx != null) (w[X_wd(d.fecha)] = w[X_wd(d.fecha)] || []).push(d.idx); });
      const l = Object.keys(w).filter(k => w[k].length >= 3).map(k => ({ dia: DIAS[k], promedio: Math.round(prom(w[k])), n: w[k].length })).sort((a, b) => b.promedio - a.promedio);
      if (l.length > 1 && l[0].promedio > l[l.length - 1].promedio) diasSemana = { mejor: l[0], peor: l[l.length - 1], lista: l };
    }
    return { paso: porDia ? 'dia' : 'semana', puntos, finales, tramos: filas,
      mejorTramo: conIdx.length > 1 ? conIdx[0].etiqueta : null, peorTramo: conIdx.length > 1 ? conIdx[conIdx.length - 1].etiqueta : null, diasSemana };
  }

  // ── Compromisos y objetivos ──
  function objetivos(X, periodo, rango, comp) {
    const V = X.deps.vista, r = X.r, mg = X.estado.monthlyGoals || {};
    const de = rg => r.repObjetivosPorCategoria(V, rg);
    const act = de(rango), ant = de(comp), ma = r.repMetasMensuales(mg, rango), mb = r.repMetasMensuales(mg, comp);
    const hayAnt = !incompleto(X, 'objetivos', comp) && !r.repParcial(rango, X.hoy);
    const textos = k => V.filter(o => o.estado === 'cumplido' && o.cumplidoEl >= rango.desde && o.cumplidoEl <= rango.hasta && (o.categoriaId || ('sin:' + (o.seccion || ''))) === k).map(o => o.texto);
    const claves = new Set([].concat(Object.keys(act.porCategoria), Object.keys(ma.porCategoria), Object.keys(ant.porCategoria), Object.keys(mb.porCategoria)).map(k => {
      const s = k.startsWith('sin:') ? AREAS.find(a => a[0] === k.slice(4)) : null; return s ? 'sin:' + s[1] : k;
    }));
    const cuenta = (o, m, k) => { const s = k.startsWith('sin:') ? AREAS.find(a => a[1] === k.slice(4)) : null; return (o.porCategoria[k] || 0) + (s ? (m.porCategoria['sin:' + s[0]] || 0) : 0); };
    const categorias = [...claves].map(k => {
      const cat = X.deps.categorias.find(c => c.id === k), n = cuenta(act, ma, k), a = hayAnt ? cuenta(ant, mb, k) : null;
      return { id: k, nombre: cat ? cat.nombre : 'Sin categoría', seccion: cat ? cat.seccion : k.slice(4), n, anterior: a, delta: a == null ? null : n - a, textos: textos(k) };
    }).filter(c => c.n || c.anterior).sort((a, b) => b.n - a.n || (a.delta || 0) - (b.delta || 0));
    const porMes = r.repMeses(rango).map(mk => { const m = r.repRango('mensual', mk); const o = de(m), x = r.repMetasMensuales(mg, m); return { mes: mk, n: suma(Object.values(o.porCategoria)) + suma(Object.values(x.porCategoria)) }; });
    return { total: suma(categorias.map(c => c.n)), totalAnterior: hayAnt ? suma(categorias.map(c => c.anterior || 0)) : null, categorias,
      sinFecha: act.sinFecha.filter(o => o.estado === 'cumplido').map(o => o.texto), metasMensualesNoAtribuibles: ma.noAtribuibles, porMes };
  }
  // Metas del trimestre o del año con cuánto faltó. Avance: deps.qobjProgress (app) o, en Node/sin él, solo estudio y gym (atribuibles por fecha).
  function metasPeriodo(X, periodo, rango, rs) {
    if (periodo === 'mensual' || !rs) return null;
    const id = periodo === 'trimestral' ? 't' + Math.ceil(+rango.desde.slice(5, 7) / 3) + '-' + rango.desde.slice(0, 4) : 'y-' + rango.desde.slice(0, 4);
    const qo = X.estado.quarterlyObjectives, per = qo && Array.isArray(qo.periods) ? qo.periods.find(p => p.id === id) : null;
    if (!per || !Array.isArray(per.objectives) || !per.objectives.length) return null;
    const desde = rango.desde.slice(0, periodo === 'trimestral' ? 10 : 4) + (periodo === 'trimestral' ? '' : '-01-01');
    const logs = { pomodoroHistory: X.estado.pomodoroHistory || [], routineLog: X.estado.routineLog || {} };
    const filas = per.objectives.map(o => {
      const l = o.link, f = { id: o.id, texto: o.text, fuente: l ? l.type : 'manual', valor: null, meta: null, pct: null, cumplido: !!o.done, motivo: 'Se marca a mano' };
      if (l && (l.type === 'estudio' || l.type === 'gym') && +l.target > 0) {
        const v = X.c.rsAvanceObjetivo(l, logs, desde, rs.hasta);
        if (v != null) Object.assign(f, { valor: v, meta: +l.target, pct: v / +l.target * 100, motivo: null, cumplido: !!o.done || v >= +l.target });
      } else if (l && X.deps.qobjProgress) {
        const p = X.deps.qobjProgress(id, l, o.text, o);
        if (p) Object.assign(f, { valor: p.val != null ? p.val : null, meta: p.meta != null ? p.meta : null, pct: p.pct, motivo: null });
      } else if (l) f.motivo = 'No se puede atribuir al período';
      return f;
    });
    return { periodoId: id, alcance: periodo === 'trimestral' ? 'trimestre' : 'año', filas, cumplidas: filas.filter(f => f.cumplido).length };
  }
  function compromisos(X, periodo, clave, rango, rs, comp) {
    const c = X.c, S = X.estado, rt = rs && corta(rs, X.ayer), vacio = { desde: '9999-12-31', hasta: '9999-12-30' };
    const ok = rt && !faltan(X, rt).length;
    const deb = c.rsDeboSemana(S.goals, ok ? rt : vacio);
    const porTramo = ok ? (periodo === 'mensual' ? semanas(X, rt).map(w => ({ etiqueta: dm(w.desde) + ' al ' + +w.hasta.slice(8), w })) : X.r.repMeses(rt).map(mk => ({ etiqueta: mesDe(mk).slice(0, 3), w: corta(X.r.repRango('mensual', mk), X.ayer) })))
      .map(t => ({ etiqueta: t.etiqueta, pct: c.rsDeboSemana(S.goals, t.w).pct })).filter(t => t.pct != null) : [];
    const debAnt = incompleto(X, 'debo', comp) ? null : c.rsDeboSemana(S.goals, corta(comp, topeComp(X, rango, comp)) || vacio).pct;
    const sin = ok ? metasEn(X, rt) : null;
    const arrastradas = ok ? c.rsArrastradas(S.goals, rt, 3).map(a => ({ id: c.rsNorm(a.texto), texto: a.texto, dias: a.dias.length, meses: new Set(a.dias.map(d => d.slice(0, 7))).size, debo: a.debo, ids: a.ids })) : [];
    const deboDif = deb.conHora.total >= 3 && deb.sinHora.total >= 3 && (deb.conHora.total + deb.sinHora.total) >= 10
      ? { conHoraPct: pct(deb.conHora.hechas, deb.conHora.total), sinHoraPct: pct(deb.sinHora.hechas, deb.sinHora.total), aviso: COINCIDE } : null;
    return {
      debo: { hechas: deb.hechas, total: deb.total, pct: deb.pct, anteriorPct: debAnt, conHora: deb.conHora, sinHora: deb.sinHora, cruceHora: deboDif, porTramo },
      promesas: { propias: promesasDe(X, X.r.repItemKey(periodo, clave)), porMes: promesasMeses(X, rango) },
      metasSinHacer: sin ? sin.total - sin.hechas : null, arrastradas,
      objetivos: objetivos(X, periodo, rango, comp), metas: metasPeriodo(X, periodo, rango, rs),
    };
  }

  // ── Energía y foco ──
  function cruceFoco(X, rt, clave) {
    if (!rt || !X.deps.foArmarCruces) return null;
    const F = (X.estado.foco && X.estado.foco.dias) || {}, ds = {};
    dias(rt).forEach(f => { if (F[f]) ds[f] = F[f]; });
    const it = X.deps.foArmarCruces({ dias: ds }, { sleepLog: X.estado.sleepLog || {}, workoutLog: X.estado.workoutLog || {} }).find(x => x.clave === clave);
    if (!it) return null;
    return it.comparable ? { a: it.r.a, b: it.r.b, textoA: it.a, textoB: it.b, texto: it.texto, aviso: COINCIDE, motivo: null } : { a: null, b: null, texto: null, aviso: null, motivo: it.texto };
  }
  function energiaFoco(X, periodo, rango, rs, comp) {
    const S = X.estado, c = X.c, r = X.r, ok = rs && !faltan(X, rs).length, rt = ok ? corta(rs, X.ayer) : null;
    const noches = ok ? SU().noches(S.sleepLog || {}, rs) : [];
    const agrupa = l => ({ bed: prom(l.map(n => n.bed).filter(x => x != null)), wake: prom(l.map(n => n.wake).filter(x => x != null)), horas: prom(l.map(n => n.horas).filter(x => x != null)) });
    const horarios = !ok ? [] : periodo === 'mensual' ? noches : semanas(X, rs).map(w => Object.assign({ fecha: w.desde }, agrupa(noches.filter(n => n.fecha >= w.desde && n.fecha <= w.hasta)), { n: noches.filter(n => n.fecha >= w.desde && n.fecha <= w.hasta).length })).filter(x => x.n > 2);
    const dd = [], wd = {};
    dias(rt).forEach(f => {
      const e = ((S.foco && S.foco.dias) || {})[f]; if (!e) return;
      const at = +e.atencion, en = +e.energia, s = (S.sleepLog || {})[f];
      if (en >= 1 && en <= 5) (wd[X_wd(f)] = wd[X_wd(f)] || []).push(en);
      if (s && at >= 1 && at <= 5) { const n = SU().noches({ [f]: s }, { desde: f, hasta: f })[0]; if (n && n.horas != null) dd.push({ fecha: f, horas: n.horas, atencion: at }); }
    });
    const diaSemana = Object.keys(wd).filter(k => wd[k].length >= 3).map(k => ({ dia: DIAS[k], n: wd[k].length, energia: red(prom(wd[k]), 1) }));
    let reparto = null, porHora = [], porCategoria = [], mejorPeorHora = null;
    if (ok && X.deps.rgEntradas && X.deps.rgResumen) {
      const ahora = X.hoy + ' 00:00';
      const en = X.deps.rgEntradas(S, rs.desde, rs.hasta, ahora), cur = X.deps.rgResumen(en);
      let ant = null;
      if (!faltan(X, comp).length) { const a = X.deps.rgResumen(X.deps.rgEntradas(S, comp.desde, comp.hasta, ahora)); if (a.respuestas) ant = a; }
      reparto = c.rsReparto(cur, ant);
      if (reparto) Object.assign(reparto, { respondidos: cur.respuestas, sinRespuesta: cur.sinRespuesta });
      porHora = c.rsEnergiaPorHora(en); mejorPeorHora = c.rsMejorPeorHora(porHora);
      porCategoria = c.rsEnergiaPorCategoria(en);
    }
    const pantalla = meses12(X, rango).map(mk => { const m = corta(r.repRango('mensual', mk), X.hoy); return { mes: mk, horas: m && !faltan(X, m).length ? r.repFoco({ foco: S.foco }, m, null, {}).pantalla.valor : null }; });
    return {
      horarios, suenoAtencion: dd.length >= 10 ? { puntos: dd } : { puntos: [], motivo: 'Hay ' + dd.length + ' días con los dos datos: hacen falta 10' },
      cruceSueno: cruceFoco(X, rt, 'sueno'), cruceEntreno: cruceFoco(X, rt, 'entreno'), diaSemana, reparto, porHora, mejorPeorHora, porCategoria, avisoRegistros: porHora.length || porCategoria.length ? COINCIDE : null, pantalla,
    };
  }

  // ── Aprendizajes ──
  function aprendizajes(X, periodo, clave, rango, rs, filas) {
    const S = X.estado, it = ((S.reportes && S.reportes.items) || {})[X.r.repItemKey(periodo, clave)] || null;
    const ok = rs && !faltan(X, rs).length;
    const A = X.c.rsAprendizajes({ foco: S.foco || {}, aprendizajes: S.aprendizajes || [] }, ok ? rs : { desde: '9999-12-31', hasta: '9999-12-30' }, { parecido: X.deps.parecido });
    const fechas = dias(ok ? rs : null);
    const fila = g => { const porMes = {}; g.on.forEach(i => { const m = fechas[i].slice(0, 7); porMes[m] = (porMes[m] || 0) + 1; }); return { texto: g.t, veces: g.n, tema: g.tema, porMes }; };
    const porArea = {};
    AREAS.map(a => a[1]).forEach(area => {
      const sec = area === 'Finanzas' ? 'Economía' : area;
      porArea[area] = { estancamiento: (it && it.estancamientos && it.estancamientos[sec]) || '', deterioro: (it && it.deterioro && it.deterioro[sec]) || '',
        pistas: filas.filter(f => f.area === area && f.vsAnterior.tono === 'mal').slice(0, 3).concat(filas.filter(f => f.area === area && f.vsAnterior.tono === 'igual').slice(0, 2)).map(f => ({ id: f.id, nombre: f.nombre, tono: f.vsAnterior.tono, delta: f.vsAnterior.delta, pct: f.vsAnterior.pct })) };
    });
    return {
      seRepitio: A.items.filter(g => g.k === 'nor' && g.n >= 2).sort((a, b) => b.n - a.n).map(fila),
      teSirvio: A.items.filter(g => g.k === 'rep' && g.n >= 2).sort((a, b) => b.n - a.n).map(fila),
      temas: A.temas.map(t => ({ tema: t.tema, veces: t.veces })), cuenta: { repetir: A.rep, noRepetir: A.nor, registros: A.apr },
      filas: (it && Array.isArray(it.aprendizajes)) ? it.aprendizajes.map(f => Object.assign({}, f)) : [],
      porArea, _A: A,
    };
  }

  // ── Mantener, cambiar, probar ──
  function sugerencias(X, periodo, clave, A, cal, plataR, q) {
    const antIt = ((X.estado.reportes && X.estado.reportes.items) || {})[X.r.repItemKey(periodo, X.r.repAnterior(periodo, clave))];
    const L = X.c.rsSugeridos(A, ((antIt && antIt.cambiar) || []).map(x => x.text), { parecido: X.deps.parecido, dia: dm });
    ['man', 'cam', 'pro'].forEach(k => L[k].forEach(s => { s.why = s.why.replace('esta semana', 'en este período').replace('la semana pasada', 'el período anterior'); }));
    const hb = cal.filter(h => h.posibles > 9).sort((a, b) => b.pct - a.pct);
    if (hb[0] && hb[0].pct >= 50) L.man.unshift({ id: 'p_man_' + hb[0].id, text: hb[0].nombre, why: 'Lo cumpliste el ' + red(hb[0].pct) + '% de los días, más que ningún otro hábito.' });
    const w = hb[hb.length - 1];
    if (w && w.pct < 50) L.pro.unshift({ id: 'p_pro_' + w.id, text: w.nombre + ', en una versión más chica', why: 'Como está planteado se cumple el ' + red(w.pct) + '%.' });
    if (q) {
      const a = valores(X, { desde: q.desde, hasta: X.r.repSumarDias(q.fecha, -1) }).bed.v, b = valores(X, { desde: q.fecha, hasta: q.hasta }).bed.v;
      if (a != null && b != null && b - a >= 15) L.cam.unshift({ id: 'p_cam_sueno', text: 'Volver al horario de acostarme de antes', why: 'Desde el ' + dm(q.fecha) + ' te acostaste ' + red(b - a) + ' minutos más tarde.' });
    }
    if (periodo === 'mensual' && plataR && plataR.gastoAnterior > 0) {
      const up = plataR.categorias.filter(c => c.delta > plataR.gastoAnterior * 0.05).sort((a, b) => b.delta - a.delta)[0];
      if (up) L.pro.push({ id: 'p_pro_cat_' + up.id, text: 'Un tope para ' + up.nombre.toLowerCase() + ' antes de empezar el mes', why: 'Subió ' + Math.round(up.delta) + ' pesos contra el mes anterior.' });
    }
    return { man: L.man.slice(0, 3), cam: L.cam.slice(0, 3), pro: L.pro.slice(0, 3) };
  }

  // ── Preguntas, cierre ──
  function preguntas(X, periodo, clave) {
    const r = X.r, cfg = (X.estado.reportes && X.estado.reportes.config) || {}, items = (X.estado.reportes && X.estado.reportes.items) || {};
    const it = items[r.repItemKey(periodo, clave)] || null, antClave = r.repAnterior(periodo, clave), ant = items[r.repItemKey(periodo, antClave)];
    const lista = r.repPreguntasDelReporte(cfg, it, periodo).map(p => {
      const a = ant && ant.respuestas && ant.respuestas[p.id];
      return Object.assign({}, p, { anterior: a && String(a.texto || '').trim() ? { periodo: rpEtiqueta(periodo, antClave), pregunta: a.pregunta, texto: a.texto } : null });
    });
    const propias = r.repPreguntas(cfg, periodo).map(p => String(p.texto).toLowerCase().trim());
    return { lista, contestadas: lista.filter(p => !p.quitada && p.texto.trim()).length, total: lista.filter(p => !p.quitada).length,
      sugeridas: r.REP_PREGUNTAS_SUGERIDAS[periodo].filter(t => !propias.includes(t.toLowerCase())) };
  }
  function yaTieneFecha(X, periodo, clave) {
    const r = X.r, rg = r.repRango(periodo, clave), prox = r.repRango(periodo, r.repClaveDe(periodo, r.repSumarDias(rg.hasta, 1)));
    let l = [];
    try { l = DL().collect(X.estado, { now: r.repParse(X.hoy).getTime() }); } catch (e) { return null; }
    return l.filter(x => x.date >= prox.desde && x.date <= prox.hasta && x.date >= X.hoy && ['final', 'tarjeta', 'proy', 'rec', 'actividad', 'pedido'].includes(x.kind))
      .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8).map(x => ({ fecha: x.date, tipo: x.kind, titulo: x.title }));
  }
  function cierre(X, periodo, clave, preg, apr) {
    const r = X.r, items = (X.estado.reportes && X.estado.reportes.items) || {}, it = items[r.repItemKey(periodo, clave)] || {};
    const rg = r.repRango(periodo, clave), sig = r.repClaveDe(periodo, r.repSumarDias(rg.hasta, 1)), prox = promesasDe(X, r.repItemKey(periodo, sig));
    const v = it.veredicto || {}, lista = k => (Array.isArray(it[k]) ? it[k].map(x => Object.assign({}, x)) : []);
    const veredicto = { ia: v.ia ? Object.assign({}, v.ia) : null, conformidad: v.conformidad || null, manual: v.manual ? Object.assign({}, v.manual) : null };
    const lmi = it.lmi || '';
    const partes = [preg.contestadas > 0, prox.total > 0, apr.filas.length > 0, !!lmi, !!(veredicto.conformidad || (veredicto.manual && String(veredicto.manual.texto || '').trim()))];
    return { cerradaEl: it.cerradaEl || null, hechas: partes.filter(Boolean).length, de: partes.length, partes,
      siguiente: { clave: sig, etiqueta: rpEtiqueta(periodo, sig), promesas: prox }, mantener: lista('mantener'), cambiar: lista('cambiar'), probar: lista('probar'),
      lmi, agradecimientos: it.agradecimientos || '', veredicto, yaTieneFecha: yaTieneFecha(X, periodo, clave) };
  }

  function mesesNecesarios(periodo, rango) {
    const out = [], a = +rango.desde.slice(0, 4) - 2, b = +rango.hasta.slice(0, 4);
    for (let y = a; y <= b; y++) for (let m = 1; m <= 12; m++) out.push(y + '-' + String(m).padStart(2, '0'));
    return out;
  }

  // ════ Principal ════
  function rpRevision(estado, periodo, clave, hoy, deps) {
    const r = R(), rango = r.repRango(periodo, clave);
    if (!TRAMO[periodo] || !rango) return null;
    const X = contexto(estado, hoy, deps, mesesNecesarios(periodo, rango));
    const antClave = r.repAnterior(periodo, clave), anterior = r.repRango(periodo, antClave);
    const comp = r.repRangoComparable(rango, anterior, hoy), rs = corta(rango, hoy);
    const enCurso = r.repParcial(rango, hoy), total = r.repDiasEntre(rango.desde, rango.hasta) + 1;
    const base = { periodo, clave, etiqueta: rpEtiqueta(periodo, clave), rango, comparaCon: { clave: antClave, etiqueta: rpEtiqueta(periodo, antClave), rango: comp },
      enCurso, futuro: rango.desde > hoy, diasTotales: total, diasPasados: rs ? r.repDiasEntre(rs.desde, rs.hasta) + 1 : 0, sinCargar: null };
    if (!rs) return base;
    const f = faltan(X, rango);
    if (f.length) return Object.assign(base, { sinCargar: { anios: f, motivo: 'El año ' + f.join(', ') + ' está archivado y todavía no se cargó' } });

    const serie = diaADia(X, rango), idx = rpIndice(X, rs), idxAnt = incompleto(X, 'habitos', comp) ? null : rpIndice(X, comp, topeComp(X, rango, comp)).valor;
    const q = periodo === 'mensual' ? quiebre(serie) : null;
    const porMes = { lista: periodo === 'mensual' ? [] : r.repMeses(rs).map(mk => { const m = corta(r.repRango('mensual', mk), hoy); return { mes: mk, indice: rpIndice(X, m).valor, dias: serie.filter(d => d.fecha.startsWith(mk) && d.idx != null).length }; }), mejor: null, peor: null };
    const cm = porMes.lista.filter(m => m.indice != null && m.dias >= 7).sort((a, b) => b.indice - a.indice);
    if (cm.length > 1 && cm[0].indice > cm[cm.length - 1].indice) { porMes.mejor = cm[0]; porMes.peor = cm[cm.length - 1]; }
    const filas = indicadores(X, periodo, rango, rs, comp, clave);
    const tr = tramos(serie, TRAMO[periodo]);

    // Qué cambió: antes/después del quiebre, mejor/peor mes, o nada.
    let queCambio = null;
    if (q) queCambio = { entre: 'quiebre', a: perfil(X, { desde: rango.desde, hasta: r.repSumarDias(q.fecha, -1) }), b: perfil(X, { desde: q.fecha, hasta: rs.hasta }) };
    else if (porMes.mejor) queCambio = { entre: 'meses', a: perfil(X, r.repRango('mensual', porMes.mejor.mes)), b: perfil(X, corta(r.repRango('mensual', porMes.peor.mes), hoy)) };

    const plataR = plata(X, periodo, rango, rs, comp);
    const cal = calendarios(X, periodo, rango, comp, q);
    const comprom = compromisos(X, periodo, clave, rango, rs, comp);
    const evo = evolucion(X, periodo, rango, rs, serie);
    const apr = aprendizajes(X, periodo, clave, rango, rs, filas);
    const sug = sugerencias(X, periodo, clave, apr._A, cal, plataR, q ? Object.assign({ desde: rango.desde, hasta: rs.hasta }, q) : null);
    delete apr._A;
    const preg = preguntas(X, periodo, clave);
    const lectura = {};
    AREAS.map(a => a[1]).concat('Foco').forEach(area => { const l = filas.filter(x => x.area === area); if (l.length) lectura[area] = extremos(l); });

    return Object.assign(base, {
      resumen: {
        indice: { valor: idx.valor, comps: idx.comps, motivo: idx.motivo, anterior: idxAnt, delta: idx.valor != null && idxAnt != null ? idx.valor - idxAnt : null },
        serie: serie.map(d => ({ fecha: d.fecha, idx: d.idx })), tramos: tr, quiebre: q, porMes,
        hallazgo: hallazgo(periodo, clave, q, porMes, filas), queCambio,
        finales: evo.finales, destacadas: { mantener: sug.man[0] || null, cambiar: sug.cam[0] || null, probar: sug.pro[0] || null },
      },
      indicadores: filas, lecturaPorArea: lectura, plata: plataR,
      evolucion: Object.assign(evo, { habitos: cal }),
      compromisos: comprom, energiaFoco: energiaFoco(X, periodo, rango, rs, comp),
      aprendizajes: apr, sugerencias: sug, preguntas: preg,
      cierre: cierre(X, periodo, clave, preg, apr),
    });
  }

  // Períodos disponibles (del primer registro a hoy), con su índice y si están cerrados.
  function rpPeriodos(estado, periodo, hoy, deps) {
    const r = R(); if (!TRAMO[periodo]) return [];
    const X = contexto(estado, hoy, deps, []);
    const primero = Object.values(X.desde).concat(X.deps.aniosFaltantes.map(y => y + '-01-01')).filter(f => f && f <= hoy).sort()[0] || hoy;
    const out = [], items = (estado.reportes && estado.reportes.items) || {};
    for (let clave = r.repClaveDe(periodo, hoy), n = 0; n < 240; clave = r.repAnterior(periodo, clave), n++) {
      const rg = r.repRango(periodo, clave); if (rg.hasta < primero) break;
      const rs = corta(rg, hoy), it = items[r.repItemKey(periodo, clave)], i = rpIndice(X, rs);
      out.unshift({ clave, etiqueta: rpEtiqueta(periodo, clave), indice: i.valor, sinCargar: faltan(X, rg).length > 0, enCurso: r.repParcial(rg, hoy),
        cerrada: !!(it && it.cerradaEl), conTextos: !!it && r.repItemTieneContenido(it) });
    }
    return out;
  }

  const API = { rpRevision, rpPeriodos, rpEtiqueta, RP_INDICADORES: IND };
  if (isNode) module.exports = API; else root.CMRevPer = API;
})(typeof window !== 'undefined' ? window : globalThis);
