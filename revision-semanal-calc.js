'use strict';
// ════════════════════════════════════════════════════════════════════════
// REVISIÓN SEMANAL (informe de gestión) — núcleo PURO. Sin DOM ni `S` global: todo llega por parámetro.
// Reusa los cálculos de reportes.js (gasto, 👎, atención/energía, estudio) y sueno-stats.js: la revisión y el reporte semanal nunca muestran cifras distintas.
// Fechas SIEMPRE locales ('YYYY-MM-DD'). Semana = lunes a domingo (la ISO de reportes.js); el «día» es el de getActiveDate() (fecha local, sin corte propio).
//
// Reglas de datos (contrato de la maqueta aprobada):
//  · La semana revisada es la que termina en el domingo más reciente (hoy incluido), igual que el ritual de revision-semanal.js.
//  · «Domingo en curso» (hoy es ese domingo): las TASAS de días cerrados (hábitos, metas, DEBO, comida sana, atención, energía) van de lunes a sábado,
//    en esta semana y en las que se comparan. Las SUMAS (estudio, gasto, entrenos) y el sueño ya registrado incluyen el domingo «hasta ahora».
//  · Se compara con la semana anterior y con el promedio de las 4 anteriores a esa. Si a alguna de las 4 le falta el dato, no se promedia (null).
//  · Objetivos: «esta semana» = valor de este domingo menos el del domingo anterior (rsDeltaDomingos).
// Navegador: window.CMRevSem. Node: module.exports (mismo patrón que reportes.js).
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const R = () => (isNode ? require('./reportes.js') : root.CMReportes);
  const SU = () => (isNode ? require('./sueno-stats.js') : root.CMSueno);
  const DL = () => (isNode ? require('./deadlines.js') : root.CMDeadlines);   // «en proceso»: DL().tareaCuenta

  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const r1 = n => Math.round(n * 10) / 10;
  const pctDe = (a, b) => (b > 0 ? a / b * 100 : null);
  const HORAS_BUEN_SUENO = 7;   // mismo umbral que foco.js (FO_HORAS_BUEN_SUENO)

  // ── Semanas ────────────────────────────────────────────────────────────
  function _semanaDe(lunes, enCurso) {
    const r = R(), hasta = r.repSumarDias(lunes, 6);
    return { desde: lunes, hasta, cerrado: { desde: lunes, hasta: enCurso ? r.repSumarDias(lunes, 5) : hasta }, clave: r.repClaveDe('semanal', lunes) };
  }
  // Semana revisada para el día `hoy`. serie = las últimas 8 semanas (índice 7 = esta, 6 = anterior, 3..6 = las 4 que se promedian).
  function rsSemana(hoy) {
    const r = R(), dow = (r.repParse(hoy).getDay() + 6) % 7;   // lunes = 0
    const hasta = dow === 6 ? hoy : r.repSumarDias(hoy, -(dow + 1));   // domingo más reciente, hoy incluido
    const lunes = r.repSumarDias(hasta, -6), enCurso = hoy === hasta;
    const serie = []; for (let i = 7; i >= 0; i--) serie.push(_semanaDe(r.repSumarDias(lunes, -7 * i), enCurso));
    const num = c => +c.slice(-2);
    return Object.assign({}, serie[7], { hoy, enCurso, num: num(serie[7].clave), serie, anterior: serie[6], previas: serie.slice(3, 7),
      numAnterior: num(serie[6].clave), numPrevias: [num(serie[3].clave), num(serie[6].clave)] });
  }

  // ── Comparaciones ──────────────────────────────────────────────────────
  // Promedio de las 4 semanas previas: null si a alguna le falta el dato (no se inventa).
  function rsPromedio4(valores8) {
    const w = (valores8 || []).slice(3, 7);
    return w.length === 4 && w.every(v => v != null && isFinite(v)) ? mean(w) : null;
  }
  // Compara con la precisión de lo que se muestra (decimales): igual si la diferencia redondeada es 0. tono: 'bien' | 'mal' | 'igual' | 'na'.
  function rsComparar(actual, base, opts) {
    const o = opts || {}, dec = o.dec == null ? 0 : o.dec, p = Math.pow(10, dec);
    if (actual == null || base == null || !isFinite(actual) || !isFinite(base)) return { tono: 'na', delta: null, pct: null };
    const delta = Math.round((actual - base) * p) / p;
    if (delta === 0) return { tono: 'igual', delta: 0, pct: 0 };
    const pct = base ? Math.round((actual - base) / Math.abs(base) * 100) : null;
    return { tono: (o.menosEsMejor ? delta < 0 : delta > 0) ? 'bien' : 'mal', delta, pct };
  }
  // Objetivos: lo avanzado en la semana = valor de este domingo menos el del domingo anterior. null si falta cualquiera de los dos.
  function rsDeltaDomingos(valorEsteDomingo, valorDomingoAnterior) {
    if (valorEsteDomingo == null || valorDomingoAnterior == null || !isFinite(valorEsteDomingo) || !isFinite(valorDomingoAnterior)) return null;
    return Math.round((valorEsteDomingo - valorDomingoAnterior) * 100) / 100;
  }
  // Avance acumulado de un objetivo vinculado AL cierre de `fecha` (desde el inicio del período). Solo los tipos que se pueden reconstruir
  // por fecha: 'estudio' (horas, pomodoroHistory) y 'gym' (sesiones, routineLog). El resto → null (no se puede atribuir a la semana).
  function rsAvanceObjetivo(link, datos, desde, fecha) {
    if (!link || fecha < desde) return null;
    if (link.type === 'estudio') {
      const min = (datos.pomodoroHistory || []).reduce((a, e) => (e && e.date >= desde && e.date <= fecha ? a + (+e.minutes || 0) : a), 0);
      return Math.round(min / 6) / 10;
    }
    if (link.type === 'gym') {
      let n = 0;
      Object.values(datos.routineLog || {}).forEach(arr => (Array.isArray(arr) ? arr : []).forEach(e => { if (e && e.date >= desde && e.date <= fecha) n++; }));
      return n;
    }
    return null;
  }

  // ── Hábitos, metas, DEBO, promesas ─────────────────────────────────────
  // trackers = S.habitTrackers. Un hábito cuenta como «posible» desde su primer registro; el descanso no es posible; hecho = 1, parcial = ½.
  function _habitoPorDia(trackers, fecha) {
    let p = 0, n = 0;
    Object.keys(trackers || {}).forEach(sec => (trackers[sec] || []).forEach(h => {
      const days = (h && h.days) || {}, v = days[fecha];
      // «posible» desde que el hábito existe: alta leída del id o primer registro, el más temprano (habitInicio, habitos.js; ALTA-2). Sin habitos.js (Node) → el primer registro.
      const ks = Object.keys(days).sort(), ini = typeof habitInicio === 'function' ? habitInicio(h) : (ks[0] || null);
      if (ini == null || fecha < ini) return;
      if (v === 'rest') return;
      n++; if (v === 'done' || v === 'studied') p++; else if (v === 'partial') p += 0.5;
    }));
    return [p, n];
  }
  function _dias(rango) { const r = R(), out = []; for (let f = rango.desde; f <= rango.hasta; f = r.repSumarDias(f, 1)) out.push(f); return out; }
  function rsHabitos(trackers, rango) {
    let puntos = 0, posibles = 0;
    _dias(rango).forEach(f => { const [p, n] = _habitoPorDia(trackers, f); puntos += p; posibles += n; });
    return { puntos, posibles, pct: pctDe(puntos, posibles) };
  }
  // goals = S.goals { fecha: [{done, archived, debo}] }. Las archivadas no cuentan.
  function _metasDia(goals, fecha) {
    const o = { hechas: 0, total: 0, deboHechas: 0, deboTotal: 0 };
    ((goals || {})[fecha] || []).forEach(g => {
      if (!g || g.archived || !DL().tareaCuenta(g)) return;   // en proceso: ni hecha ni no hecha
      o.total++; if (g.done) o.hechas++;
      if (g.debo) { o.deboTotal++; if (g.done) o.deboHechas++; }
    });
    return o;
  }
  function rsMetas(goals, rango) {
    const t = { hechas: 0, total: 0, deboHechas: 0, deboTotal: 0 };
    _dias(rango).forEach(f => { const m = _metasDia(goals, f); Object.keys(t).forEach(k => { t[k] += m[k]; }); });
    return { hechas: t.hechas, total: t.total, pct: pctDe(t.hechas, t.total),
      debo: { hechas: t.deboHechas, total: t.deboTotal, pct: pctDe(t.deboHechas, t.deboTotal) },
      sinDebo: { hechas: t.hechas - t.deboHechas, total: t.total - t.deboTotal, pct: pctDe(t.hechas - t.deboHechas, t.total - t.deboTotal) } };
  }
  // Promesas de la semana `clave`: las que se anotaron al cerrar la semana anterior viven bajo la clave de ESTA semana (revision-semanal.js).
  function rsPromesas(revisionSemanal, clave) {
    const e = revisionSemanal && revisionSemanal[clave], l = e && Array.isArray(e.promesas) ? e.promesas.filter(p => p && String(p.text || '').trim()) : [];
    const hechas = l.filter(p => p.done).length;
    return { hechas, total: l.length, pct: pctDe(hechas, l.length), lista: l };
  }

  // ── Salud ──────────────────────────────────────────────────────────────
  // workoutLog = S.workoutLog { fecha: { ejercicio: [{weight, reps}] } }. Día de entreno = al menos una serie con reps o peso (misma regla que foco.js).
  function rsEntreno(workoutLog, rango) {
    const lleno = v => v != null && String(v).trim() !== '';
    const dias = []; let series = 0;
    _dias(rango).forEach(f => {
      const w = (workoutLog || {})[f]; if (!w) return;
      let n = 0; Object.keys(w).forEach(ex => { if (Array.isArray(w[ex])) n += w[ex].filter(x => x && (lleno(x.reps) || lleno(x.weight))).length; });
      if (n) { dias.push(f); series += n; }
    });
    return { sesiones: dias.length, series, dias };
  }
  // ¿Hay alguna serie cargada hasta esa fecha? Sin eso, «0 entrenos» no se distingue de «no cargué nada».
  function rsHayEntrenos(workoutLog, hasta) {
    return Object.keys(workoutLog || {}).some(f => f <= hasta && rsEntreno(workoutLog, { desde: f, hasta: f }).sesiones > 0);
  }
  // comidas = S.comidas { alimentos:[{id, sana}], registro:{ fecha:{ comida:{ alimentoId:{ok} } } } }. % sano = sanos / clasificados (lo sin clasificar no cuenta).
  function rsComidaSana(comidas, rango) {
    const al = {}; ((comidas && comidas.alimentos) || []).forEach(a => { if (a) al[a.id] = a; });
    let sanos = 0, clasificados = 0;
    _dias(rango).forEach(f => {
      const d = ((comidas && comidas.registro) || {})[f]; if (!d) return;
      Object.keys(d).forEach(c => Object.keys(d[c] || {}).forEach(id => {
        const e = d[c][id], a = al[id];
        if (!e || !e.ok || !a) return;
        if (a.sana === true) { sanos++; clasificados++; } else if (a.sana === false) clasificados++;
      }));
    });
    return { sanos, clasificados, pct: pctDe(sanos, clasificados) };
  }
  // Sueño: minutos promedio de sueño, noches debajo de 7 h y hora de acostarse promedio (minutos del día corrido desde el mediodía).
  function rsSueno(sleepLog, rango) {
    const s = SU().resumen(sleepLog || {}, rango);
    const hs = SU().noches(sleepLog || {}, rango).map(n => n.horas).filter(h => h != null);
    return { noches: s.noches, minutos: s.horasProm == null ? null : Math.round(s.horasProm * 60), cortas: hs.filter(h => h < HORAS_BUEN_SUENO).length,
      bedMin: s.bedMin, bedN: s.bedN };
  }
  function rsEstudio(pomodoroHistory, rango) {
    const l = (pomodoroHistory || []).filter(e => e && e.date >= rango.desde && e.date <= rango.hasta);
    return { horas: r1(l.reduce((s, e) => s + (+e.minutes || 0), 0) / 60), sesiones: l.length };
  }

  // ── Índice de cumplimiento ─────────────────────────────────────────────
  // Promedio simple de las tasas que existan (cada una pesa lo mismo). null si ninguna.
  function rsIndice(tasas) {
    const v = (tasas || []).filter(x => x != null && isFinite(x));
    return v.length ? Math.round(mean(v)) : null;
  }
  // Índice del día: hábitos, metas sin DEBO y DEBO de ese día (las promesas son de la semana, no entran).
  function rsIndiceDia(d) { return rsIndice([d.hab && pctDe(d.hab[0], d.hab[1]), d.sinDebo && pctDe(d.sinDebo[0], d.sinDebo[1]), d.debo && pctDe(d.debo[0], d.debo[1])]); }
  // Mejor y peor día entre los CERRADOS (el domingo en curso no compite). Con menos de 2 días con índice no se marca nada.
  function rsMejorPeor(dias) {
    const c = dias.filter(d => !d.enCurso && d.idx != null);
    if (c.length < 2) return { mejor: null, peor: null };
    let mejor = c[0], peor = c[0];
    c.forEach(d => { if (d.idx > mejor.idx) mejor = d; if (d.idx < peor.idx) peor = d; });
    if (mejor.idx === peor.idx) return { mejor: null, peor: null };
    return { mejor: mejor.fecha, peor: peor.fecha };
  }

  // ── Día por día ────────────────────────────────────────────────────────
  // D = { habitTrackers, goals, workoutLog, comidas, sleepLog, pomodoroHistory, eco (datos de reportes.js), foco, entradas (Registros del rango) }.
  function rsDias(D, sem, deps) {
    const r = R(), out = [];
    _dias(sem).forEach(f => {
      const enCurso = sem.enCurso && f === sem.hasta;
      const [hp, hn] = _habitoPorDia(D.habitTrackers, f), m = _metasDia(D.goals, f);
      const sana = rsComidaSana(D.comidas, { desde: f, hasta: f }), sue = rsSueno(D.sleepLog, { desde: f, hasta: f });
      const e = (D.foco && D.foco.dias && D.foco.dias[f]) || null;
      const at = e && Number(e.atencion) >= 1 && Number(e.atencion) <= 5 ? Math.round(e.atencion) : null;
      const en = e && Number(e.energia) >= 1 && Number(e.energia) <= 5 ? Math.round(e.energia) : null;
      const gas = deps && deps.gastoDia ? deps.gastoDia(f) : null;
      const ent = (D.entradas || []).filter(x => x.fecha === f && (x.tipo === 'respuesta' || x.tipo === 'foco'));
      const d = { fecha: f, enCurso, hab: hn ? [hp, hn] : null, met: m.total ? [m.hechas, m.total] : null,
        debo: m.deboTotal ? [m.deboHechas, m.deboTotal] : null, sinDebo: m.total - m.deboTotal ? [m.hechas - m.deboHechas, m.total - m.deboTotal] : null,
        sana: sana.pct, entreno: rsEntreno(D.workoutLog, { desde: f, hasta: f }).sesiones > 0, sueMin: sue.minutos,
        estMin: Math.round(rsEstudio(D.pomodoroHistory, { desde: f, hasta: f }).horas * 60), gas, at, en,
        up: ent.reduce((s, x) => s + (x.valAct === 1 ? 1 : 0) + (x.valPen === 1 ? 1 : 0), 0), dn: ent.reduce((s, x) => s + (x.valAct === -1 ? 1 : 0) + (x.valPen === -1 ? 1 : 0), 0) };
      d.idx = rsIndiceDia(d);
      out.push(d);
    });
    return out;
  }

  // ── Registros: reparto del tiempo y energía ────────────────────────────
  // cur/ant = rgResumen(...) de esta semana y de la anterior. Se compara la PARTE del tiempo (no las horas): cubre solo lo que se respondió.
  function rsReparto(cur, ant) {
    if (!cur || !cur.categorias || !cur.categorias.length) return null;
    const prev = {}; ((ant && ant.categorias) || []).forEach(c => { prev[c.id] = c; });
    const total = cur.categorias.reduce((s, c) => s + (c.minutos || 0), 0);
    return { totalMin: total, filas: cur.categorias.map(c => ({ id: c.id, nombre: c.nombre, pct: c.pct, minutos: c.minutos, antPct: prev[c.id] ? prev[c.id].pct : (ant && ant.categorias && ant.categorias.length ? 0 : null) })) };
  }
  // Energía promedio por hora del día a partir de entradas de Registros (respuesta/foco con energía). Solo horas con al menos `minGrupo` respuestas.
  function rsEnergiaPorHora(entradas, minGrupo) {
    const por = {}, min = minGrupo || 3;
    (entradas || []).forEach(e => {
      if (!e || (e.tipo !== 'respuesta' && e.tipo !== 'foco') || !(e.energia >= 1 && e.energia <= 5)) return;
      const m = /^(\d{1,2}):/.exec(e.hora || ''); if (!m) return;
      (por[+m[1]] = por[+m[1]] || []).push(+e.energia);
    });
    return Object.keys(por).map(Number).sort((a, b) => a - b).filter(h => por[h].length >= min).map(h => ({ hora: h, n: por[h].length, energia: r1(mean(por[h])) }));
  }
  // Energía promedio por categoría de actividad (la respuesta cuenta en cada categoría que tenga). `nombre` = (id) => texto.
  function rsEnergiaPorCategoria(entradas, nombre, minGrupo) {
    const por = {}, min = minGrupo || 3;
    (entradas || []).forEach(e => {
      if (!e || (e.tipo !== 'respuesta' && e.tipo !== 'foco') || !(e.energia >= 1 && e.energia <= 5)) return;
      (e.categorias || []).forEach(c => { (por[c] = por[c] || []).push(+e.energia); });
    });
    return Object.keys(por).filter(c => por[c].length >= min).map(c => ({ id: c, nombre: nombre ? nombre(c) : c, n: por[c].length, energia: r1(mean(por[c])) })).sort((a, b) => b.energia - a.energia);
  }
  // Mejor y peor franja (hora) de una lista de rsEnergiaPorHora; con menos de 2 franjas o sin diferencia no se afirma nada.
  function rsMejorPeorHora(franjas) {
    if (!franjas || franjas.length < 2) return null;
    let mejor = franjas[0], peor = franjas[0];
    franjas.forEach(f => { if (f.energia > mejor.energia) mejor = f; if (f.energia < peor.energia) peor = f; });
    return mejor.energia === peor.energia ? null : { mejor, peor };
  }

  // ── Indicadores por área ───────────────────────────────────────────────
  // deps = { gasto(w) → {total, utilPct, pctClas}|null (reportes.js, semana completa), foco(rango) → {atencion, energia, dias} (repFoco),
  //          registros(w) → {respuestas, sin, up, dn}|null (Registros) }. Devuelve filas con 8 valores (índice 7 = esta semana); sin ningún dato → se omite la fila.
  const DEC = { pct: 0, n1: 1, int: 0, h1: 1, min: 0, bed: 0, money: 0 };
  const nf = x => String(Math.round(x * 10) / 10).replace('.', ',');
  function rsIndicadores(D, sem, deps) {
    deps = deps || {};
    const cola = sem.enCurso ? 'lunes a sábado' : 'lunes a domingo';
    const defs = [
      { area: 'Vida', id: 'habitos', nombre: 'Hábitos cumplidos', corto: 'Hábitos', tipo: 'pct',
        f: w => { const h = rsHabitos(D.habitTrackers, w.cerrado); return { v: h.pct, det: nf(h.puntos) + ' de ' + nf(h.posibles) + ' puntos · ' + cola }; } },
      { area: 'Vida', id: 'metas', nombre: 'Metas del día', corto: 'Metas', tipo: 'pct',
        f: w => { const m = rsMetas(D.goals, w.cerrado); return { v: m.pct, det: m.hechas + ' de ' + m.total + ', DEBO incluidas' }; } },
      { area: 'Vida', id: 'debo', nombre: 'DEBO cumplidas', corto: 'DEBO', tipo: 'pct',
        f: w => { const m = rsMetas(D.goals, w.cerrado).debo; return { v: m.pct, det: m.hechas + ' de ' + m.total }; } },
      { area: 'Vida', id: 'promesas', nombre: 'Promesas cumplidas', corto: 'Promesas', tipo: 'pct',
        f: w => { const p = rsPromesas(D.revisionSemanal, w.clave); return { v: p.pct, det: p.hechas + ' de ' + p.total }; } },
      { area: 'Salud', id: 'entreno', nombre: 'Entrenamientos', corto: 'Entreno', tipo: 'int',
        f: w => { if (!rsHayEntrenos(D.workoutLog, w.hasta)) return { v: null }; const e = rsEntreno(D.workoutLog, w); return { v: e.sesiones, det: e.series + ' series' }; } },
      { area: 'Salud', id: 'comida', nombre: 'Comida sana', corto: 'Comida sana', tipo: 'pct',
        f: w => { const c = rsComidaSana(D.comidas, w.cerrado); return { v: c.pct, det: 'de lo que comiste, sin lo no clasificado' }; } },
      { area: 'Salud', id: 'sueno', nombre: 'Sueño promedio', corto: 'Sueño', tipo: 'min',
        f: w => { const s = rsSueno(D.sleepLog, w); return { v: s.minutos, det: s.noches ? s.cortas + ' de ' + s.noches + ' noches debajo de ' + HORAS_BUEN_SUENO + ' h' : '' }; } },
      { area: 'Salud', id: 'bed', nombre: 'Hora de acostarte', corto: 'A dormir', tipo: 'bed', menos: true,
        f: w => { const s = rsSueno(D.sleepLog, w); return { v: s.bedMin, det: s.bedN ? 'promedio de ' + s.bedN + ' noches' : '' }; } },
      { area: 'Conocimiento', id: 'estudio', nombre: 'Estudio cronometrado', corto: 'Estudio', tipo: 'h1',
        f: w => { if (!(D.pomodoroHistory || []).some(e => e && e.date <= w.hasta)) return { v: null }; const e = rsEstudio(D.pomodoroHistory, w); return { v: e.horas, det: e.sesiones + ' Pomodoros' }; } },
      { area: 'Finanzas', id: 'gasto', nombre: 'Gasto de la semana', corto: 'Gasto', tipo: 'money', menos: true,
        f: w => { const g = deps.gasto && deps.gasto(w); return g ? { v: g.total, det: 'sin reintegros ni cuotas del día 1' } : { v: null }; } },
      { area: 'Finanzas', id: 'inutil', nombre: 'Gasto marcado como inútil', corto: 'Gasto 👎', tipo: 'pct', menos: true,
        f: w => { const g = deps.gasto && deps.gasto(w); return g && g.utilPct != null ? { v: g.utilPct, det: '👎 sobre lo que marcaste (' + g.pctClas + '% del gasto)' } : { v: null }; } },
      { area: 'Foco', id: 'atencion', nombre: 'Atención', corto: 'Atención', tipo: 'n1',
        f: w => { const f = deps.foco && deps.foco(w.cerrado); return f && f.atencion != null ? { v: f.atencion, det: 'promedio de ' + f.dias + ' cierres, de 1 a 5' } : { v: null }; } },
      { area: 'Foco', id: 'energia', nombre: 'Energía', corto: 'Energía', tipo: 'n1',
        f: w => { const f = deps.foco && deps.foco(w.cerrado); return f && f.energia != null ? { v: f.energia, det: 'promedio de ' + f.dias + ' cierres, de 1 a 5' } : { v: null }; } },
      { area: 'Foco', id: 'registros', nombre: 'Registros respondidos', corto: 'Registros', tipo: 'pct',
        f: w => { const g = deps.registros && deps.registros(w); const t = g ? g.respuestas + g.sin : 0;
          return t ? { v: pctDe(g.respuestas, t), det: g.respuestas + ' de ' + t + ' avisos · ' + g.up + ' 👍 · ' + g.dn + ' 👎' } : { v: null }; } },
    ];
    const filas = [];
    defs.forEach(d => {
      const res = sem.serie.map(w => d.f(w)), v = res.map(x => (x.v == null || !isFinite(x.v) ? null : x.v));
      if (v.every(x => x == null)) return;   // sin datos en ninguna de las 8 semanas: se omite
      const dec = DEC[d.tipo], opts = { dec, menosEsMejor: !!d.menos }, prom4 = rsPromedio4(v);
      filas.push({ area: d.area, id: d.id, nombre: d.nombre, corto: d.corto, tipo: d.tipo, menos: !!d.menos, valores: v, det: res[7].det || '', actual: v[7], anterior: v[6], prom4,
        vsAnt: rsComparar(v[7], v[6], opts), vsProm: rsComparar(v[7], prom4, opts) });
    });
    return filas;
  }

  // ── T3b · Compromisos, aprendizajes, sugeridos ─────────────────────────
  const norm = t => String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const conHora = g => /^\d{2}:\d{2}/.test((g && g.time) || '');
  // DEBO de la semana (rango = sem.cerrado): cuántas, con/sin hora y cuáles quedaron sin hacer. Las archivadas no cuentan.
  function rsDeboSemana(goals, rango) {
    const con = { hechas: 0, total: 0 }, sin = { hechas: 0, total: 0 }, fallidas = []; let h = 0, t = 0;
    _dias(rango).forEach(f => ((goals || {})[f] || []).forEach(g => {
      if (!g || g.archived || !g.debo || !DL().tareaCuenta(g)) return;
      t++; if (g.done) h++;
      const k = conHora(g) ? con : sin; k.total++; if (g.done) k.hechas++;
      if (!g.done) fallidas.push({ fecha: f, id: g.id, text: String(g.text || ''), time: g.time || null });
    }));
    return { hechas: h, total: t, pct: pctDe(h, t), conHora: con, sinHora: sin, fallidas };
  }
  // ¿Qué pasó después con una meta que no se cumplió? La misma meta (mismo texto) en los días siguientes hasta hoy: 'hecha' (con fecha) o 'pendiente'. null si no reapareció.
  function rsDesenlace(goals, fecha, texto, hoy) {
    const r = R(), k = norm(texto); let res = null;
    for (let d = r.repSumarDias(fecha, 1); d <= hoy; d = r.repSumarDias(d, 1)) {
      const g = ((goals || {})[d] || []).find(x => x && !x.archived && DL().tareaCuenta(x) && norm(x.text) === k);   // una en proceso no es ni hecha ni pendiente
      if (g) { if (g.done) return { estado: 'hecha', fecha: d }; res = { estado: 'pendiente', fecha: d }; }
    }
    return res;
  }
  // Metas (no repetitivas) que quedaron sin hacer en `minDias` días distintos o más: «se arrastra». Más días primero.
  function rsArrastradas(goals, rango, minDias) {
    const por = {};
    _dias(rango).forEach(f => ((goals || {})[f] || []).forEach(g => {
      if (!g || g.archived || g.done || g.repId || !DL().tareaCuenta(g) || !String(g.text || '').trim()) return;
      const k = norm(g.text), e = (por[k] = por[k] || { texto: String(g.text).trim(), dias: [], ids: [], debo: false });
      if (!e.dias.includes(f)) e.dias.push(f); e.ids.push({ fecha: f, id: g.id }); if (g.debo) e.debo = true;
    }));
    return Object.keys(por).map(k => por[k]).filter(e => e.dias.length >= (minDias || 3)).sort((a, b) => b.dias.length - a.dias.length);
  }

  // Tema de una frase por palabras clave (reglas fijas; puede juntar de más o de menos).
  const TEMAS = [['Celular y pantallas', /celular|pantalla|video|redes|instagram|tiktok|youtube|scroll/], ['Sueño', /sue[ñn]|dorm|medianoche|madrugad|desvel|acost/],
    ['Estudio', /estudi|final|apunte|examen|leer|lectura|pomodoro|resum|materia|facu/], ['Entreno', /gym|entren|rutina|pesas|correr|boxeo|jiu/],
    ['Trabajo', /trabaj|propuesta|cliente|reunion|mail|correo|automat/], ['Plata', /plata|gast|delivery|compra|super|presupuesto|tarjeta|cuota/],
    ['Comida', /comi|dieta|cena|almuerzo|desayun|azucar|snack/], ['Social', /social|amig|famil|cumple|salida|pareja/]];
  function rsTema(texto, etiquetas) {
    const por = t => { const n = norm(t); const x = TEMAS.find(a => a[1].test(n)); return x ? x[0] : null; };
    for (const e of (etiquetas || [])) { const t = por(e); if (t) return t; }
    const t = por(texto); if (t) return t;
    const e0 = (etiquetas || []).map(x => String(x || '').trim()).find(Boolean);
    return e0 ? e0.charAt(0).toUpperCase() + e0.slice(1) : 'Otros';
  }
  // Repetir / No repetir de los cierres del día (S.foco.dias[].repetir/noRepetir) y aprendizajes de Registros (S.aprendizajes) de la semana, agrupados por tema.
  // D = { foco:{dias}, aprendizajes:[] }; opts.parecido(a,b) = frases parecidas (foParecido en el navegador; sin eso, texto igual).
  // Un «repetir/no repetir» cuenta los DÍAS distintos en que apareció (n); los aprendizajes de Registros no se agrupan.
  function rsAprendizajes(D, rango, opts) {
    const par = (opts && opts.parecido) || ((a, b) => norm(a) === norm(b)), dias = _dias(rango), items = [];
    dias.forEach((f, i) => {
      const e = ((D.foco && D.foco.dias) || {})[f]; if (!e) return;
      [['rep', e.repetir], ['nor', e.noRepetir]].forEach(([k, l]) => (Array.isArray(l) ? l : []).forEach(x => {
        const t = String(x == null ? '' : x).trim(); if (!t) return;
        let g = items.find(y => y.k === k && par(y.t, t));
        if (!g) { g = { k, t, on: [], entradas: 0 }; items.push(g); }
        if (!g.on.includes(i)) g.on.push(i);
        g.entradas++;
      }));
    });
    (D.aprendizajes || []).forEach(a => {
      const t = String((a && a.queHago) || '').trim(); if (!a || !t || a.fecha < rango.desde || a.fecha > rango.hasta) return;
      const i = dias.indexOf(a.fecha); items.push({ k: 'apr', t, on: i >= 0 ? [i] : [], entradas: 1, fecha: a.fecha, etiquetas: a.etiquetas || [] });
    });
    items.forEach(g => { g.n = g.k === 'apr' ? 0 : g.on.length; g.tema = rsTema(g.t, g.etiquetas); });
    const temas = {}; items.forEach(g => { (temas[g.tema] = temas[g.tema] || { tema: g.tema, veces: 0, items: [] }); temas[g.tema].veces += g.k === 'apr' ? 1 : g.n; temas[g.tema].items.push(g); });
    const ord = { rep: 0, nor: 1, apr: 2 };
    const lista = Object.keys(temas).map(k => temas[k]).sort((a, b) => b.veces - a.veces || a.tema.localeCompare(b.tema));
    lista.forEach(t => t.items.sort((a, b) => b.n - a.n || ord[a.k] - ord[b.k]));
    const cuenta = k => items.filter(g => g.k === k).reduce((s, g) => s + g.entradas, 0);
    return { items, temas: lista, hot: items.filter(g => g.k === 'nor' && g.n >= 2).sort((a, b) => b.n - a.n), rep: cuenta('rep'), nor: cuenta('nor'), apr: cuenta('apr') };
  }

  // Sugeridos de Mantener / Cambiar / Probar (reglas fijas sobre los aprendizajes; el dueño los edita, borra o suma los suyos).
  //  · Mantener: lo que anotaste en «repetir» 2 o más días (si no hay, lo más repetido).
  //  · Cambiar: lo que anotaste en «no repetir» 2 o más días; si en Registros ya aprendiste algo del mismo tema, ese aprendizaje va como reemplazo.
  //  · Probar: aprendizajes de Registros que todavía no se usaron como reemplazo.
  // prevCambiar = textos del Cambiar de la semana anterior (si se repite, se avisa que no alcanzó). dia(fecha) → nombre del día.
  function _hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  const _id = (k, t) => 's_' + k + '_' + _hash(norm(t));
  function rsSugeridos(A, prevCambiar, opts) {
    const par = (opts && opts.parecido) || ((a, b) => norm(a) === norm(b)), dia = (opts && opts.dia) || (f => f), vez = n => n + (n === 1 ? ' día' : ' días');
    const usados = new Set(), man = [], cam = [], pro = [];
    const reps = A.items.filter(g => g.k === 'rep').sort((a, b) => b.n - a.n), dobles = reps.filter(g => g.n >= 2);
    (dobles.length ? dobles : reps).slice(0, 3).forEach(g => man.push({ id: _id('man', g.t), text: g.t, why: 'Lo anotaste para repetir ' + vez(g.n) + ' esta semana.' }));
    A.hot.slice(0, 3).forEach(g => {
      const rem = A.items.find(a => a.k === 'apr' && a.tema === g.tema && !usados.has(a));
      const ya = (prevCambiar || []).some(p => par(p, g.t));
      let why = 'Lo anotaste para no repetir ' + vez(g.n) + ' esta semana.' + (ya ? ' Ya estaba en Cambiar la semana pasada y no alcanzó.' : '');
      if (rem) { usados.add(rem); why += ' Reemplazo: lo que aprendiste el ' + dia(rem.fecha) + ' en Registros.'; }
      cam.push({ id: _id('cam', g.t), text: rem ? rem.t : g.t, from: rem ? g.t : '', why });
    });
    A.items.filter(g => g.k === 'apr' && !usados.has(g)).slice(0, 2).forEach(g => pro.push({ id: _id('pro', g.t), text: g.t, why: 'Lo aprendiste el ' + dia(g.fecha) + ' en Registros.' }));
    const uniq = l => l.filter((x, i) => l.findIndex(y => y.id === x.id) === i);
    return { man: uniq(man), cam: uniq(cam), pro: uniq(pro) };
  }

  const RS_PREGUNTAS = ['¿Qué hiciste esta semana que querés que se vuelva costumbre?', '¿Qué te costó más de lo que esperabas, y por qué?', '¿En qué se te fue energía que no volvió?',
    '¿Qué decisión venís postergando?', '¿Qué le dirías a vos mismo el lunes pasado?'];
  // Pregunta de partida de la semana (la clave ISO decide cuál, así no es siempre la misma).
  const rsPreguntaIdx = clave => (+String(clave || '').slice(-2) || 0) % RS_PREGUNTAS.length;
  // Cuánto del período pasó (0 a 100) y qué día es: para comparar el avance de un objetivo contra «ir parejo».
  function rsRitmo(desde, hasta, hoy) {
    const r = R(), total = r.repDiasEntre(desde, hasta) + 1, dia = Math.max(0, Math.min(total, r.repDiasEntre(desde, hoy < hasta ? hoy : hasta) + 1));
    return { pct: total ? Math.round(dia / total * 1000) / 10 : 0, dia, total };
  }

  const API = { rsSemana, rsPromedio4, rsComparar, rsDeltaDomingos, rsAvanceObjetivo, rsHabitos, rsMetas, rsPromesas, rsEntreno, rsHayEntrenos, rsComidaSana, rsSueno, rsEstudio,
    rsIndice, rsIndiceDia, rsMejorPeor, rsDias, rsIndicadores, rsReparto, rsEnergiaPorHora, rsEnergiaPorCategoria, rsMejorPeorHora, HORAS_BUEN_SUENO,
    rsDeboSemana, rsDesenlace, rsArrastradas, rsTema, rsAprendizajes, rsSugeridos, RS_PREGUNTAS, rsPreguntaIdx, rsRitmo, rsNorm: norm };
  if (isNode) module.exports = API; else root.CMRevSem = API;
})(typeof window !== 'undefined' ? window : globalThis);
