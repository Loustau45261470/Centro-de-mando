'use strict';
// ════════════════════════════════════════════════════════════════════════
// REVISIÓN SEMANAL (informe de gestión) — vista. Secciones 01 a 08 (T3a: resumen, indicadores, día por día, energía y foco; T3b: compromisos, aprendizajes, mantener/cambiar/probar y cierre).
// T3a solo LEE; T3b escribe en S.revisionSemanal (ver el bloque «T3b»). Los cálculos viven en revision-semanal-calc.js (puro) y reusan reportes.js / sueno-stats.js / registros.js / foco.js.
// En escritorio es un informe en secciones; en celular son 3 pestañas (A Números, B Lo aprendido, C Próxima semana).
// Entrada: abrirRevisionSemanalVista() (paleta de comandos y campanita). Es LA revisión semanal: el ritual de 4 pasos de revision-semanal.js solo aporta sus funciones de datos.
// ════════════════════════════════════════════════════════════════════════
(function () {
  const C = () => window.CMRevSem, R = () => window.CMReportes;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (n, d) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const money = n => '$ ' + nf(Math.round(n));
  const hm = m => { m = Math.round(m); return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const reloj = m => window.CMSueno.fmtHora(m);
  const MENOS = '−';
  const sg = d => (d > 0 ? '+' : d < 0 ? MENOS : '');
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const DIA3 = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], DIA2 = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const parse = ds => R().repParse(ds);
  const dm = ds => { const d = parse(ds); return d.getDate() + '/' + (d.getMonth() + 1); };
  const diaLargo = ds => DIAS[parse(ds).getDay()] + ' ' + dm(ds);
  const dia3 = ds => DIA3[parse(ds).getDay()];

  // ── formato por tipo de indicador ──
  const T = {
    pct: { v: x => nf(x) + '%', d: x => nf(Math.abs(x)) + ' pp' },
    n1: { v: x => nf(x, 1), d: x => nf(Math.abs(x), 1) },
    int: { v: x => nf(x), d: x => nf(Math.abs(x), Number.isInteger(x) ? 0 : 1) },
    h1: { v: x => nf(x, 1) + ' h', d: x => nf(Math.abs(x), 1) + ' h', pct: true },
    min: { v: hm, d: x => nf(Math.abs(x)) + ' min' },
    bed: { v: reloj, d: x => nf(Math.abs(x)) + ' min', tarde: true },
    money: { v: money, d: x => money(Math.abs(x)), pct: true },
  };
  // Cambio contra una base: flecha + signo + valor (y % si corresponde). `compacto` (celular): solo el % cuando existe.
  function deltaHtml(k, cmp, compacto) {
    if (!cmp || cmp.tono === 'na') return '<span class="rsm-d na">—</span>';
    if (cmp.tono === 'igual') return '<span class="rsm-d eq"><i>=</i>igual</span>';
    const f = T[k.tipo], pc = f.pct && cmp.pct != null ? sg(cmp.delta) + nf(Math.abs(cmp.pct)) + '%' : '';
    let txt;
    if (compacto && pc) txt = pc;
    else if (f.tarde) txt = f.d(cmp.delta) + (compacto ? (cmp.delta > 0 ? ' tarde' : ' antes') : (cmp.delta > 0 ? ' más tarde' : ' más temprano'));
    else txt = sg(cmp.delta) + f.d(cmp.delta) + (pc ? ' (' + pc + ')' : '');
    return '<span class="rsm-d ' + cmp.tono + '"><i>' + (cmp.delta > 0 ? '▲' : '▼') + '</i>' + esc(txt) + '</span>';
  }
  const valHtml = (k, x) => (x == null ? '<span class="rsm-na">—</span>' : esc(T[k.tipo].v(x)));

  function spark(v, prom, w, h) {
    w = w || 120; h = h || 30;
    const ys = v.filter(y => y != null); if (ys.length < 2) return '';
    let mn = Math.min.apply(null, ys), mx = Math.max.apply(null, ys); if (prom != null) { mn = Math.min(mn, prom); mx = Math.max(mx, prom); }
    const rg = (mx - mn) || 1, X = i => 3 + i * (w - 6) / (v.length - 1), Y = y => h - 4 - (y - mn) / rg * (h - 8);
    let pts = '', ult = null;
    v.forEach((y, i) => { if (y != null) { pts += (pts ? ' ' : '') + X(i).toFixed(1) + ',' + Y(y).toFixed(1); ult = [X(i), Y(y)]; } });
    return '<svg class="rsm-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">'
      + (prom != null ? '<line x1="2" x2="' + (w - 2) + '" y1="' + Y(prom).toFixed(1) + '" y2="' + Y(prom).toFixed(1) + '" class="pr"/>' : '')
      + '<polyline points="' + pts + '" class="ln"/><circle cx="' + ult[0].toFixed(1) + '" cy="' + ult[1].toFixed(1) + '" r="2.6" class="pt"/></svg>';
  }

  // ── datos ──
  function ahoraStr() { return typeof rgAhoraStr === 'function' ? rgAhoraStr() : ''; }
  function armar(sem) {
    const rango = { desde: sem.serie[0].desde, hasta: sem.hasta };
    const eco = typeof _rvDatos === 'function' ? _rvDatos(rango, null, sem.hoy) : { hoy: sem.hoy, transactions: S.transactions || [], cuentas: S.accounts || [], cardCharges: S.cardCharges || [], budgets: S.budgets || {} };
    const hayRg = typeof rgEntradas === 'function';
    const entradas = hayRg ? rgEntradas(S, sem.serie[2].desde, sem.hasta, '') : [];   // 6 semanas, solo lo respondido
    return { habitTrackers: S.habitTrackers || {}, goals: S.goals || {}, revisionSemanal: S.revisionSemanal || {}, workoutLog: S.workoutLog || {}, comidas: S.comidas || {},
      sleepLog: S.sleepLog || {}, pomodoroHistory: S.pomodoroHistory || [], foco: S.foco || {}, eco, entradas, hayRg };
  }
  function crearDeps(D, sem) {
    const cache = {}, rep = R(), primera = (S.transactions || []).filter(t => t && t.type === 'expense' && t.date).map(t => t.date).sort()[0] || null;
    const eco = (r, ant) => rep.repKpiEconomia(D.eco, r, ant || null);
    const gasto = w => {
      if (!primera || w.hasta < primera) return null;
      const k = 'g' + w.desde; if (cache[k] !== undefined) return cache[k];
      const e = eco({ desde: w.desde, hasta: w.hasta });
      return (cache[k] = { total: e.gastos.valor, utilPct: e.utilidad.valor, pctClas: e.utilidad.pctClasificado });
    };
    const foco = r => {
      const f = rep.repFoco({ foco: D.foco, sleepLog: D.sleepLog, workoutLog: D.workoutLog }, r, null, {});
      return { atencion: f.atencion.valor, energia: f.energia.valor, dias: f.atencion.dias || 0 };
    };
    const registros = w => {
      if (!D.hayRg) return null;
      const k = 'r' + w.desde; if (cache[k] !== undefined) return cache[k];
      const en = rgEntradas(S, w.desde, w.hasta, ahoraStr()), res = rgResumen(en);
      return (cache[k] = { respuestas: res.respuestas, sin: res.sinRespuesta, up: res.upAct + res.upPen, dn: res.downAct + res.downPen });
    };
    const gastoDia = f => { if (!primera || f < primera) return null; return eco({ desde: f, hasta: f }).gastos.valor; };
    return { gasto, foco, registros, gastoDia, eco };
  }

  function indiceSemana(D, w, sem) {
    const c = C(), m = c.rsMetas(D.goals, w.cerrado), h = c.rsHabitos(D.habitTrackers, w.cerrado), p = c.rsPromesas(D.revisionSemanal, w.clave);
    const comps = [['Hábitos', h.pct], ['Metas sin DEBO', m.sinDebo.pct], ['DEBO', m.debo.pct], ['Promesas', p.pct]];
    return { comps, valor: c.rsIndice(comps.map(x => x[1])) };
  }

  // La semana a revisar: la última que terminó, o la que se eligió en el selector (ya cerrada: se arma desde el lunes que la sigue).
  function semanaDe(hoy, clave) {
    const sem = C().rsSemana(hoy); if (!clave || clave === sem.clave) return sem;
    const rg = R().repRango('semanal', clave); if (!rg || rg.hasta > sem.hasta) return sem;
    return Object.assign(C().rsSemana(R().repSumarDias(rg.hasta, 1)), { hoy });
  }
  // Para el selector: las últimas 53 semanas con su índice, sin las anteriores a tus primeros datos.
  function semanas(hoy) {
    const ult = C().rsSemana(hoy), D = armar(ult), out = [];
    for (let i = 0, d = hoy; i < 7; i++, d = R().repSumarDias(ult.hasta, 1 - 56 * i)) {
      out.unshift(...C().rsSemana(d).serie.map(w => { const e = RS().entrada(R().repClaveDe('semanal', R().repSumarDias(w.hasta, 1)), false); return { clave: w.clave, indice: indiceSemana(D, w, ult).valor, enCurso: ult.enCurso && w.clave === ult.clave, cerrada: !!(e && e.hechaEl) }; }));
    }
    const l = out.slice(-53), p = l.findIndex(w => w.indice != null); return p < 0 ? l.slice(-1) : l.slice(p);
  }

  function modelo(hoy, clave) {
    const c = C(), sem = semanaDe(hoy, clave), D = armar(sem), deps = crearDeps(D, sem);
    const filas = c.rsIndicadores(D, sem, deps);
    const dias = c.rsDias(D, sem, { gastoDia: deps.gastoDia });
    const mp = c.rsMejorPeor(dias);
    const idxs = sem.serie.map(w => indiceSemana(D, w, sem).valor), idx = indiceSemana(D, sem, sem);
    const fila = id => filas.find(f => f.id === id) || null;
    // cruces de Foco (los mismos de la pestaña Foco: mínimo 10 días y 3 por grupo)
    const cruces = typeof foArmarCruces === 'function' ? foArmarCruces({ dias: D.foco.dias || {} }, { sleepLog: D.sleepLog, workoutLog: D.workoutLog }) : [];
    return { sem, D, deps, filas, fila, dias, mejor: mp.mejor, peor: mp.peor, idx: { valor: idx.valor, comps: idx.comps, ant: idxs[6], prom4: c.rsPromedio4(idxs) }, cruces };
  }

  // ── Resumen ejecutivo ──
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  function esMejorDe8(f) { return f.actual != null && f.valores.slice(0, 7).some(x => x != null) && f.valores.slice(0, 7).every(x => x == null || (f.menos ? f.actual <= x : f.actual >= x)) && f.vsAnt.tono === 'bien'; }
  function hallazgo(M) {
    const con = M.filas.filter(f => f.vsAnt.tono === 'bien' || f.vsAnt.tono === 'mal');
    const mag = f => (f.vsAnt.pct != null ? Math.abs(f.vsAnt.pct) : 0);
    const mejor = con.filter(f => f.vsAnt.tono === 'bien').sort((a, b) => mag(b) - mag(a))[0];
    const peor = con.filter(f => f.vsAnt.tono === 'mal').sort((a, b) => mag(b) - mag(a))[0];
    const corto = f => f.corto.replace(' 👎', ' marcado como inútil').toLowerCase();
    const cambio = f => { return deltaHtml(f, f.vsAnt, true).replace(/<[^>]+>/g, '').replace(/[▲▼]/g, ''); };
    if (mejor && peor) return 'Lo que más mejoró: ' + corto(mejor) + ' (' + cambio(mejor) + '). Lo que más empeoró: ' + corto(peor) + ' (' + cambio(peor) + ').';
    if (mejor) return 'Lo que más mejoró: ' + corto(mejor) + ' (' + cambio(mejor) + '). Nada empeoró contra la semana anterior.';
    if (peor) return 'Lo que más empeoró: ' + corto(peor) + ' (' + cambio(peor) + '). Nada mejoró contra la semana anterior.';
    return M.filas.length ? 'Una semana sin cambios marcados contra la anterior.' : 'Todavía no hay datos suficientes para armar el hallazgo de la semana.';
  }
  function bullets(M) {
    const out = [], b = (t, p) => out.push('<li><span>' + t + '</span><p>' + p + '</p></li>');
    const est = M.fila('estudio');
    if (est && est.actual != null) {
      const ds = deltaHtml(est, est.vsAnt, true);
      b('Estudio', '<b>' + esc(T.h1.v(est.actual)) + '</b> cronometradas' + (esMejorDe8(est) ? ': la mejor de las últimas 8 semanas' : '') + (est.vsAnt.tono !== 'na' ? ', ' + ds + ' contra la anterior' : '') + '.');
    }
    const su = M.fila('sueno');
    if (su && su.actual != null) {
      let p = '<b>' + esc(hm(su.actual)) + '</b> de promedio' + (su.vsAnt.tono !== 'na' && su.vsAnt.tono !== 'igual' ? ', ' + esc(nf(Math.abs(su.vsAnt.delta))) + ' minutos ' + (su.vsAnt.delta < 0 ? 'menos' : 'más') : '');
      const s7 = C().rsSueno(M.D.sleepLog, M.sem);
      if (s7.noches) p += ', con <b>' + s7.cortas + ' ' + (s7.cortas === 1 ? 'noche' : 'noches') + ' debajo de 7 h</b>';
      p += '.';
      const cr = M.cruces.find(x => x.clave === 'sueno');
      if (cr && cr.comparable && cr.r.a.atencion != null && cr.r.b.atencion != null)
        p += ' En tu historial, los días que dormiste menos de 7 h tu atención promedió <b>' + nf(cr.r.b.atencion, 1) + ' contra ' + nf(cr.r.a.atencion, 1) + '</b>. <span class="rsm-cnc">Coincide, no causa.</span>';
      b('Sueño', p);
    }
    const debo = M.fila('debo'), prom = M.fila('promesas');
    if (debo || prom) {
      const m = C().rsMetas(M.D.goals, M.sem.cerrado), pr = C().rsPromesas(M.D.revisionSemanal, M.sem.clave), partes = [];
      if (m.debo.total) partes.push('<b>' + m.debo.hechas + ' de ' + m.debo.total + '</b> DEBO');
      if (pr.total) partes.push('<b>' + pr.hechas + ' de ' + pr.total + '</b> promesas');
      if (partes.length) b('Compromisos', partes.join(' y ') + '.');
    }
    const ga = M.fila('gasto');
    if (ga && ga.actual != null) {
      let p = '<b>' + esc(money(ga.actual)) + '</b>' + (ga.vsAnt.tono !== 'na' && ga.vsAnt.pct != null ? ', ' + deltaHtml(ga, ga.vsAnt, true) + ' contra la anterior' : '');
      const g = M.gastoCat;
      if (g && g.top) p += ': casi toda la diferencia es ' + esc(g.top.nombre) + ' (' + sg(g.top.dif) + esc(money(Math.abs(g.top.dif))) + ')';
      p += '.';
      if (g && g.cuotas) p += ' Las cuotas de tarjeta del día 1 van aparte.';
      b('Plata', p);
    }
    return out.length ? '<ol class="rsm-bul">' + out.join('') + '</ol>' : '<p class="rsm-vacio">Todavía no hay datos de la semana para resumir.</p>';
  }
  function indiceCard(M) {
    const x = M.idx; if (x.valor == null) return '<div class="rsm-card rsm-idx"><div class="rsm-ch">Índice de cumplimiento</div><p class="rsm-vacio">Sin hábitos, metas, DEBO ni promesas en la semana.</p></div>';
    const cmp = C().rsComparar(x.valor, x.ant, {}), cmp4 = C().rsComparar(x.valor, x.prom4, {});
    const d = (cm, base) => (cm.tono === 'na' ? '' : cm.tono === 'igual' ? '<span class="rsm-d eq"><i>=</i>igual</span> ' + base : '<span class="rsm-d ' + cm.tono + '"><i>' + (cm.delta > 0 ? '▲' : '▼') + '</i>' + sg(cm.delta) + nf(Math.abs(cm.delta)) + ' pts</span> ' + base);
    const comps = x.comps.filter(c => c[1] != null);
    return '<div class="rsm-card rsm-idx"><div class="rsm-ch">Índice de cumplimiento<small>' + comps.length + ' tasas</small></div>'
      + '<div class="rsm-idxn"><b>' + x.valor + '</b><small>de 100</small></div>'
      + '<div class="rsm-idxd">' + [d(cmp, 'vs. semana anterior'), d(cmp4, 'vs. promedio de 4')].filter(Boolean).join('<br>') + '</div>'
      + '<div class="rsm-comps">' + comps.map(c => '<div><span>' + esc(c[0]) + '</span><i><u style="width:' + Math.max(2, Math.min(100, c[1])) + '%"></u></i><b>' + nf(c[1]) + '%</b></div>').join('') + '</div>'
      + '<p class="rsm-note">Promedio simple de las tasas de la semana: cada una pesa lo mismo. Si una no tiene datos, no entra.</p></div>';
  }

  // ── Indicadores por área ──
  const AREA_C = { Vida: 'var(--c-vida)', Salud: 'var(--c-salud)', Conocimiento: 'var(--c-conocimiento)', Finanzas: 'var(--c-finanzas)', Foco: '#7FDBEA' };
  function tablaIndicadores(M) {
    if (!M.filas.length) return '<p class="rsm-vacio">Sin datos de indicadores en las últimas 8 semanas.</p>';
    const s = M.sem; let area = null, h = '<div class="rsm-tw"><table class="rsm-kt"><thead><tr><th>Indicador</th><th>Semana ' + s.num + '</th><th>vs. semana ' + s.numAnterior + '</th><th>vs. prom. 4 sem.</th><th>Últimas 8 semanas</th></tr></thead><tbody>';
    M.filas.forEach(f => {
      if (f.area !== area) { area = f.area; h += '<tr class="rsm-ar" style="--ac:' + AREA_C[area] + '"><td colspan="5">' + esc(area) + '</td></tr>'; }
      h += '<tr data-k="' + f.id + '"><td><b>' + esc(f.nombre) + '</b>' + (f.det ? '<small>' + esc(f.det) + '</small>' : '') + '</td><td class="v">' + valHtml(f, f.actual) + '</td><td>' + deltaHtml(f, f.vsAnt) + '</td><td>'
        + (f.prom4 == null ? '<span class="rsm-na" title="Falta el dato en alguna de las 4 semanas">—</span>' : deltaHtml(f, f.vsProm) + '<small>prom. ' + esc(T[f.tipo].v(f.prom4)) + '</small>') + '</td><td>' + spark(f.valores, f.prom4) + '</td></tr>';
    });
    return h + '</tbody></table></div><div class="rsm-leg"><span><b class="ok">▲ +</b> mejor</span><span><b class="bad">▼ −</b> peor</span><span><b class="eq">=</b> igual</span><span>En gasto y hora de acostarte, bajar es mejor</span><span>Línea punteada: promedio de las 4 semanas anteriores</span></div>';
  }
  function listaCelular(M) {
    if (!M.filas.length) return '<p class="rsm-vacio">Sin datos de indicadores en las últimas 8 semanas.</p>';
    let area = null, h = '<div class="rsm-kp">';
    M.filas.forEach(f => {
      if (f.area !== area) { area = f.area; h += '<div class="rsm-ar" style="--ac:' + AREA_C[area] + '">' + esc(area) + '</div>'; }
      h += '<div class="rsm-kr" data-k="' + f.id + '"><span class="n">' + esc(f.corto) + '</span><span class="v">' + valHtml(f, f.actual) + '</span><span class="c">' + deltaHtml(f, f.vsAnt, true)
        + (f.prom4 != null && f.vsProm.tono !== 'na' ? '<small>vs 4 sem. ' + deltaHtml(f, f.vsProm, true) + '</small>' : '') + '</span><span class="s">' + spark(f.valores, f.prom4, 64, 24) + '</span></div>';
    });
    return h + '</div>';
  }

  // Gasto por día (esta semana contra la anterior) + categorías + cuotas del día 1.
  // Etiqueta de categoría SIN tocar S (_qobjCatLabel siembra S.txnCategories al llamarla): la de S, si no la de fábrica, si no el id.
  function catEtiqueta(id) {
    const c = (S.txnCategories || {})[id] || (typeof _defaultTxnCategories === 'function' ? _defaultTxnCategories()[id] : null);
    return c ? ((c.icon || '') + ' ' + c.label).trim() : id;
  }
  function gastoBloque(M) {
    const rep = R(), s = M.sem, D = M.D, deps = M.deps;
    const act = M.dias.map(d => d.gas), antDias = []; for (let i = 0; i < 7; i++) antDias.push(deps.gastoDia(rep.repSumarDias(s.anterior.desde, i)));
    if (act.every(x => x == null)) return null;
    const e = deps.eco({ desde: s.desde, hasta: s.hasta }, { desde: s.anterior.desde, hasta: s.anterior.hasta });
    const cats = (e.gastos.porCategoria || []).filter(c => c.valor || c.anterior).slice(0, 7).map(c => ({ nombre: catEtiqueta(c.categoria), v: c.valor, a: c.anterior == null ? null : c.anterior }));
    const tot = e.gastos.valor, totA = e.gastos.anterior;
    let top = null; if (totA != null && tot - totA > 0) { const c = cats.filter(x => x.a != null).sort((x, y) => (y.v - y.a) - (x.v - x.a))[0]; if (c && (c.v - c.a) >= 0.6 * (tot - totA)) top = { nombre: c.nombre.replace(/^\S+\s/, ''), dif: c.v - c.a }; }
    const cu = e.gastos.cuotasTarjetaDia1 && e.gastos.cuotasTarjetaDia1.valor ? e.gastos.cuotasTarjetaDia1.valor : 0;
    M.gastoCat = { top, cuotas: cu };
    return { act, antDias, cats, cuotas: cu };
  }
  function graficoGasto(G, s) {
    const W = 360, H = 170, base = 140, mx = Math.max.apply(null, G.act.concat(G.antDias).filter(x => x != null).concat([1])), bw = 15, gw = W / 7;
    let h = '<svg class="rsm-gch" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gasto por día, esta semana contra la anterior">';
    for (let i = 0; i < 7; i++) {
      const x0 = i * gw + gw / 2, hy = v => Math.max(1, v / mx * 110);
      if (G.antDias[i] != null) h += '<rect class="gh" x="' + (x0 - bw - 1) + '" y="' + (base - hy(G.antDias[i])) + '" width="' + bw + '" height="' + hy(G.antDias[i]) + '" rx="2"/>';
      if (G.act[i] != null) {
        const live = s.enCurso && i === 6;
        h += '<rect class="gb' + (live ? ' live' : '') + '" x="' + (x0 + 1) + '" y="' + (base - hy(G.act[i])) + '" width="' + bw + '" height="' + hy(G.act[i]) + '" rx="2"/>'
          + '<text x="' + (x0 + 1 + bw / 2) + '" y="' + (base - hy(G.act[i]) - 4) + '" class="gv">' + nf(G.act[i] / 1000, 1) + '</text>';
      }
      h += '<text x="' + x0 + '" y="' + (base + 16) + '" class="gl">' + DIA2[(i + 1) % 7] + '</text>';
    }
    return h + '</svg>';
  }
  function tablaCategorias(G, s) {
    if (!G.cats.length) return '';
    return '<table class="rsm-mt"><thead><tr><th>Categoría</th><th>Sem. ' + s.num + '</th><th>Sem. ' + s.numAnterior + '</th><th>Diferencia</th></tr></thead><tbody>'
      + G.cats.map(c => { const d = c.a == null ? null : c.v - c.a; return '<tr><td>' + esc(c.nombre) + '</td><td>' + esc(money(c.v)) + '</td><td>' + (c.a == null ? '—' : esc(money(c.a))) + '</td><td>'
        + (d == null ? '—' : '<span class="rsm-d ' + (d === 0 ? 'eq' : d < 0 ? 'bien' : 'mal') + '">' + (d === 0 ? '=' : sg(d) + esc(money(Math.abs(d)))) + '</span>') + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  function presupuestoCard(M) {
    const rep = R(), s = M.sem, mk = s.hasta.slice(0, 7), r = rep.repRango('mensual', mk);
    const p = M.deps.eco(r).presupuesto; if (!p || p.valor == null) return '';
    const ref = s.hoy.slice(0, 7) === mk ? s.hoy : s.hasta, dMes = +r.hasta.slice(8), dia = +ref.slice(8), pasado = Math.round(dia / dMes * 100);
    return '<div class="rsm-card flat"><div class="rsm-ch">Presupuesto de ' + MESES[+mk.slice(5) - 1] + '<small>contexto: es mensual y no se parte en semanas</small></div>'
      + '<div class="rsm-bud"><div><span class="num">' + esc(money(p.gastado)) + '</span> <span class="lbl">de ' + esc(money(p.presupuestado)) + ' · usaste el ' + nf(p.valor) + '%</span>'
      + '<p class="rsm-note">Al principio del mes vas siempre adelantado: el alquiler y las cuotas caen los primeros días. Se evalúa al cerrar el mes.</p></div>'
      + '<div><div class="rsm-track"><div class="fill" style="width:' + Math.min(100, p.valor) + '%"></div><span class="rt" style="left:' + pasado + '%"></span></div>'
      + '<div class="rsm-scale"><span>0</span><span>pasó el ' + pasado + '% del mes (' + dia + ' de ' + dMes + ' días)</span><span>100%</span></div></div></div></div>';
  }
  function repartoCard(M) {
    if (!M.D.hayRg) return '';
    const s = M.sem, cur = rgResumen(rgEntradas(S, s.desde, s.hasta, '')), ant = rgResumen(rgEntradas(S, s.anterior.desde, s.anterior.hasta, ''));
    const rp = C().rsReparto(cur, ant); if (!rp) return '';
    const cuenta = M.filas.find(f => f.id === 'registros'), hs = Math.round(rp.totalMin / 6) / 10;
    return '<div class="rsm-card"><div class="rsm-ch">Reparto del tiempo<small>según tus respuestas a Registros</small></div><div class="rsm-tr hd"><span>Actividad</span><span>Parte del tiempo</span><span>Horas</span><span>vs. sem. ' + s.numAnterior + '</span></div>'
      + rp.filas.map(f => { const d = f.antPct == null ? null : f.pct - f.antPct;
        return '<div class="rsm-tr"><span>' + esc(f.nombre) + '</span><span class="b"><i><u style="width:' + Math.max(1, f.pct) + '%"></u></i><b>' + f.pct + '%</b></span><span>' + nf(f.minutos / 60, 1) + ' h</span><span>'
          + (d == null ? '—' : d === 0 ? '<span class="rsm-d eq"><i>=</i></span>' : '<span class="rsm-d na">' + sg(d) + nf(Math.abs(d)) + ' pp</span>') + '</span></div>'; }).join('')
      + '<p class="rsm-note">Cubre las <b>' + nf(hs, 1) + ' h</b> que respondiste' + (cuenta && cuenta.det ? ' (' + esc(cuenta.det.split(' · ')[0]) + ')' : '') + ', no las 24 horas del día; por eso se compara la <b>parte del tiempo</b> y no las horas. El estudio de acá sale de lo que contestaste, el cronometrado sale del reloj: no tienen por qué coincidir.</p></div>';
  }

  // ── Día por día ──
  const alpha = (p, a) => 'rgba(15,185,214,' + (0.08 + 0.36 * Math.max(0, Math.min(1, p / 100)) * a).toFixed(2) + ')';
  function celdaPct(par, d, nomalo) {
    if (!par) return '<td class="na">—</td>';
    const p = par[1] ? par[0] / par[1] * 100 : null; if (p == null) return '<td class="na">—</td>';
    return '<td' + (p < 50 && !nomalo ? ' class="bad"' : '') + ' style="background:' + (p < 50 && !nomalo ? '' : alpha(p, 1)) + '">' + nf(par[0], par[0] % 1 ? 1 : 0) + '/' + par[1] + '</td>';
  }
  function tablaDias(M) {
    const ds = M.dias; if (!ds.some(d => d.hab || d.met || d.sueMin != null || d.estMin || d.gas || d.at != null)) return '<p class="rsm-vacio">Sin datos de la semana día por día.</p>';
    const th = ds.map(d => '<th class="' + (d.enCurso ? 'live' : '') + (d.fecha === M.mejor ? ' best' : d.fecha === M.peor ? ' worst' : '') + '" scope="col">' + dia3(d.fecha) + '<small>' + dm(d.fecha) + '</small>'
      + (d.enCurso ? '<em>en curso</em>' : d.fecha === M.mejor ? '<em>mejor</em>' : d.fecha === M.peor ? '<em>peor</em>' : '') + '</th>').join('');
    const mxG = Math.max.apply(null, ds.map(d => d.gas || 0).concat([1]));
    const fila = (n, fn, vis) => (vis === false ? '' : '<tr><th scope="row">' + n + '</th>' + ds.map(fn).join('') + '</tr>');
    const any = k => ds.some(d => d[k] != null && d[k] !== false);
    let h = '<div class="rsm-tw"><table class="rsm-dg"><thead><tr><th></th>' + th + '</tr></thead><tbody>';
    h += fila('Índice del día', d => '<td class="idx' + (d.fecha === M.mejor ? ' best' : d.fecha === M.peor ? ' worst' : '') + (d.enCurso ? ' live' : '') + '">' + (d.idx == null ? '—' : d.idx) + '</td>', any('idx'));
    h += fila('Hábitos', d => celdaPct(d.hab, d), any('hab'));
    h += fila('Metas', d => celdaPct(d.met, d), any('met'));
    h += fila('DEBO', d => { if (!d.debo) return '<td class="na">—</td>'; const todo = d.debo[0] === d.debo[1]; return '<td class="' + (todo ? 'deb' : d.debo[0] / d.debo[1] < 0.5 ? 'bad' : '') + '">' + d.debo[0] + '/' + d.debo[1] + '</td>'; }, any('debo'));
    h += fila('Comida sana', d => (d.sana == null ? '<td class="na">—</td>' : '<td style="background:' + alpha(d.sana, 1) + '">' + nf(d.sana) + '%</td>'), any('sana'));
    h += fila('Entreno', d => '<td>' + (d.entreno ? '●' : '<span class="rsm-na">·</span>') + '</td>', M.D.workoutLog && C().rsHayEntrenos(M.D.workoutLog, M.sem.hasta));
    h += fila('Sueño', d => (d.sueMin == null ? '<td class="na">—</td>' : '<td class="' + (d.sueMin < C().HORAS_BUEN_SUENO * 60 ? 'warn' : '') + '">' + esc(hm(d.sueMin)) + '</td>'), any('sueMin'));
    h += fila('Estudio', d => (d.estMin ? '<td>' + esc(hm(d.estMin)) + '</td>' : '<td class="na">·</td>'), ds.some(d => d.estMin));
    h += fila('Gasto', d => (d.gas == null ? '<td class="na">—</td>' : '<td class="gas"><i style="width:' + Math.round(d.gas / mxG * 100) + '%"></i><span>' + esc(money(d.gas)) + '</span></td>'), any('gas'));
    h += fila('Atención', d => (d.at == null ? '<td class="na">—</td>' : '<td class="' + (d.at <= 2 ? 'warn' : '') + '">' + d.at + '</td>'), any('at'));
    h += fila('Energía', d => (d.en == null ? '<td class="na">—</td>' : '<td>' + d.en + '</td>'), any('en'));
    h += fila('👍 / 👎', d => (d.up || d.dn ? '<td>' + d.up + ' / ' + d.dn + '</td>' : '<td class="na">·</td>'), ds.some(d => d.up || d.dn));
    return h + '</tbody></table></div><div class="rsm-leg"><span><i class="sw"></i>más luz, mejor</span><span><i class="sw w"></i>ojo: dormiste menos de 7 h o atención 2 o menos</span><span><i class="sw b"></i>menos de la mitad</span><span><i class="sw d"></i>todas las DEBO</span><span>Domingo en curso: no entra en el mejor ni el peor día</span></div>'
      + '<p class="rsm-note">El <b>índice del día</b> promedia hábitos, metas (sin DEBO) y DEBO de ese día; no incluye promesas porque son de la semana. El gasto va como barra gris: gastar más un día no es bueno ni malo por sí solo.</p>';
  }
  function gridCelular(M) {
    return '<div class="rsm-mg7">' + M.dias.map(d => '<div class="' + (d.enCurso ? 'live ' : '') + (d.fecha === M.mejor ? 'best' : d.fecha === M.peor ? 'worst' : '') + '"><span>' + DIA2[parse(d.fecha).getDay()] + '</span><b>' + (d.idx == null ? '—' : d.idx) + '</b><small>'
      + (d.hab ? nf(d.hab[0], d.hab[0] % 1 ? 1 : 0) + '/' + d.hab[1] : '') + '</small></div>').join('') + '</div><p class="rsm-note">Verde: mejor día. Rojo: peor. Rayado: en curso. Número grande: índice del día; abajo, hábitos.</p>';
  }

  // ── Energía y foco ──
  function scatterSueno(M, cr) {
    const foco = M.D.foco.dias || {}, sl = M.D.sleepLog, W = 340, H = 190, pts = [];
    Object.keys(foco).forEach(f => {
      const e = foco[f], at = Math.round(Number(e && e.atencion)), hs = sl[f] && sl[f].hours;
      if (!(at >= 1 && at <= 5) || typeof hs !== 'number' || !(hs > 0)) return;
      pts.push({ f, at, hs, sem: f >= M.sem.desde && f <= M.sem.hasta });
    });
    if (!pts.length) return '';
    const X = h => 30 + (Math.max(3, Math.min(10, h)) - 3) / 7 * (W - 44), Y = a => H - 28 - (a - 1) / 4 * (H - 50);
    let s = '<svg class="rsm-gch" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Atención según horas dormidas">';
    for (let a = 1; a <= 5; a++) s += '<line x1="30" x2="' + (W - 14) + '" y1="' + Y(a) + '" y2="' + Y(a) + '" class="gr"/><text x="22" y="' + (Y(a) + 4) + '" class="gl r">' + a + '</text>';
    for (let h = 4; h <= 10; h += 2) s += '<text x="' + X(h) + '" y="' + (H - 10) + '" class="gl">' + h + ' h</text>';
    s += '<line x1="' + X(7) + '" x2="' + X(7) + '" y1="' + (Y(5) - 6) + '" y2="' + Y(1) + '" class="cut"/>';
    pts.filter(p => !p.sem).forEach(p => { s += '<circle cx="' + X(p.hs) + '" cy="' + Y(p.at) + '" r="4" class="pa"/>'; });
    pts.filter(p => p.sem).forEach(p => { s += '<circle cx="' + X(p.hs) + '" cy="' + Y(p.at) + '" r="5.5" class="ps"><title>' + esc(diaLargo(p.f) + ': ' + nf(p.hs, 1) + ' h, atención ' + p.at) + '</title></circle>'; });
    return s + '</svg><div class="rsm-leg"><span><i class="sw c"></i>días de esta semana</span><span><i class="sw gh"></i>días anteriores</span><span>Línea: 7 horas</span></div>';
  }
  function barrasCmp(filas) {
    const mx = 5;
    return '<div class="rsm-cmp">' + filas.map(f => '<div class="row"><span class="n">' + esc(f.n) + (f.sub ? '<em>' + esc(f.sub) + '</em>' : '') + '</span><span class="v">' + nf(f.v, 1) + '</span><i class="bar"><u class="' + (f.dim ? 'dim' : '') + '" style="width:' + Math.round(f.v / mx * 100) + '%"></u></i></div>').join('') + '</div>';
  }
  function energiaFoco(M) {
    const c = C(), cr = Object.fromEntries(M.cruces.map(x => [x.clave, x])), partes = [];
    // Atención según cuánto dormiste
    const cs = cr.sueno;
    if (cs && cs.comparable) {
      partes.push('<div class="rsm-card"><div class="rsm-ch">Atención según cuánto dormiste<small>' + cs.r.n + ' días con cierre</small></div>' + scatterSueno(M, cs)
        + barrasCmp([{ n: 'Menos de 7 h', sub: cs.r.b.n + ' días', v: cs.r.b.atencion, dim: true }, { n: '7 h o más', sub: cs.r.a.n + ' días', v: cs.r.a.atencion }])
        + '<p class="rsm-note"><span class="rsm-cnc">Coincide, no causa.</span> Se muestra porque hay 10 días o más con cierre y al menos 3 en cada grupo.</p></div>');
    } else if (cs) partes.push('<div class="rsm-card flat"><div class="rsm-ch">Atención según cuánto dormiste</div><p class="rsm-vacio">' + esc(cs.texto) + '</p></div>');
    // Energía según la hora
    const fr = c.rsEnergiaPorHora(M.D.entradas, 3), mp = c.rsMejorPeorHora(fr);
    if (fr.length) partes.push('<div class="rsm-card"><div class="rsm-ch">Energía según la hora<small>respuestas de las últimas 6 semanas</small></div>'
      + '<div class="rsm-cmp">' + fr.map(f => '<div class="row"><span class="n">' + f.hora + ' h<em>' + f.n + ' resp.</em></span><span class="v">' + nf(f.energia, 1) + '</span><i class="bar"><u class="' + (mp && f === mp.peor ? 'dim' : '') + '" style="width:' + Math.round(f.energia / 5 * 100) + '%"></u></i></div>').join('') + '</div>'
      + (mp ? '<div class="rsm-read">Tu mejor hora es <b>las ' + mp.mejor.hora + '</b> (' + nf(mp.mejor.energia, 1) + '). La peor, <b>las ' + mp.peor.hora + '</b> (' + nf(mp.peor.energia, 1) + ').</div>' : '') + '</div>');
    // Energía según lo que estabas haciendo
    const nomCat = id => (typeof rgCategoriaNombre === 'function' ? rgCategoriaNombre(id) : id);
    const fc = c.rsEnergiaPorCategoria(M.D.entradas, nomCat, 3);
    if (fc.length) partes.push('<div class="rsm-card flat"><div class="rsm-ch">Energía según lo que estabas haciendo<small>Registros · 6 semanas</small></div>'
      + barrasCmp(fc.map(f => ({ n: f.nombre, sub: f.n + ' resp.', v: f.energia }))) + '<p class="rsm-note"><span class="rsm-cnc">Coincide, no causa:</span> puede que agarres el celular porque ya estás cansado, y no al revés.</p></div>');
    // Entrenar y energía
    const ce = cr.entreno;
    if (ce && ce.comparable) partes.push('<div class="rsm-card flat"><div class="rsm-ch">Entrenar y energía<small>' + ce.r.n + ' días con cierre</small></div>'
      + barrasCmp([{ n: 'Días que entrenaste', sub: ce.r.a.n + ' días', v: ce.r.a.energia }, { n: 'Días sin entreno', sub: ce.r.b.n + ' días', v: ce.r.b.energia, dim: true }]) + '<p class="rsm-note">Energía promedio a la noche.</p></div>');
    else if (ce) partes.push('<div class="rsm-card flat"><div class="rsm-ch">Entrenar y energía</div><p class="rsm-vacio">' + esc(ce.texto) + '</p></div>');
    // Lo que deja esta semana
    const cortas = M.dias.filter(d => d.sueMin != null && d.sueMin < c.HORAS_BUEN_SUENO * 60), bajas = M.dias.filter(d => d.at != null && d.at <= 2), lista = a => a.map(d => dia3(d.fecha).toLowerCase()).join(', ');
    const fr2 = [];
    if (cortas.length >= 2) fr2.push('tuviste <b>' + cortas.length + ' noches debajo de 7 h</b> (' + lista(cortas) + ')');
    if (bajas.length) fr2.push('cerraste con atención 2 o menos ' + (bajas.length === 1 ? 'el ' : 'los ') + lista(bajas));
    const juntos = cortas.filter(d => bajas.some(b => b.fecha === d.fecha));
    const lee = fr2.length ? '<div class="rsm-read">Lo que deja esta semana: ' + fr2.join('; ') + '.' + (juntos.length ? ' <span class="rsm-cnc">Coinciden ' + (juntos.length === 1 ? 'el ' : 'los ') + lista(juntos) + '; coincide, no causa.</span>' : '') + '</div>' : '';
    if (!partes.length && !lee) return '<p class="rsm-vacio">Todavía no hay cierres del día ni respuestas de Registros para cruzar.</p>';
    return '<div class="rsm-two">' + partes.join('') + '</div>' + lee;
  }

  // ════ T3b · compromisos, aprendizajes, decidir la semana que viene y cerrar ════
  // Todo lo que se guarda va a S.revisionSemanal[<clave de la semana que entra>] (la MISMA entrada del ritual de 4 pasos: promesas, nota, movidas, archivadas, hechaEl)
  // más campos nuevos en esa entrada: mantener / cambiar / probar [{id,text,why,from}], lunes {itemId:{date,id}}, arrastre {texto:'lun'|'soltar'}, pregunta, lmi, hechaHora.
  // Las promesas son los ítems elegidos de Mantener/Cambiar/Probar (por id, no por texto); el domingo siguiente se marcan en la 04 sobre S.revisionSemanal[<esta semana>].promesas.
  const RS = () => window.CMRevisionSemanal;
  const parecidoFn = () => (typeof foParecido === 'function' ? foParecido : null);
  const KTXT = { man: 'Mantener', cam: 'Cambiar', pro: 'Probar' }, KDESC = { man: 'lo que funcionó', cam: 'lo que se repitió mal', pro: 'algo nuevo' };
  const KCOL = { man: 'g', cam: 'r', pro: 'v' };
  const LET = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  let X = null, _ovBody = null, _tmr = null;
  const nrm = s => C().rsNorm(s);
  const todos = () => X.L.man.concat(X.L.cam, X.L.pro);
  const itemDe = id => todos().find(x => x.id === id);
  const nuevoId = () => (typeof uid === 'function' ? uid() : 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const copia = l => l.map(x => ({ id: x.id, text: x.text, why: x.why || '', from: x.from || '' }));
  // promesa-sin-id-no-se-pierde: las muy viejas no traen id y todo acá va por id. Se les da uno que sale igual en los dos equipos (al azar, al
  // combinar se repetían) y sobre una copia: abrir la ventana no cambia los datos. Queda fijo al guardar, aunque después se edite el texto.
  const conTexto = e => {
    const veces = {};
    return ((e && e.promesas) || []).filter(p => p && String(p.text || '').trim()).map(p => {
      if (p.id) return p;
      const n = veces[p.text] = (veces[p.text] || 0) + 1;
      return { ...p, id: 'vieja-' + n + '-' + escape(p.text) };
    });
  };
  // promesas del ritual viejo (sin ítem): quedan como ítems de Probar para poder verlas y editarlas
  function sumarSueltas(L, promesas) {
    promesas.forEach(p => { if (!L.man.concat(L.cam, L.pro).some(x => x.id === p.id)) L.pro.push({ id: p.id, text: p.text, why: 'De tu revisión anterior.', from: '' }); });
  }

  function crearX(M) {
    const r = R(), sem = M.sem, lunes = r.repSumarDias(sem.hasta, 1), claveSig = r.repClaveDe('semanal', lunes), hoy = sem.hoy;
    const e = RS().entrada(claveSig, false), prev = (S.revisionSemanal || {})[sem.clave] || null;
    const par = parecidoFn(), A = C().rsAprendizajes({ foco: M.D.foco, aprendizajes: S.aprendizajes || [] }, { desde: sem.desde, hasta: sem.hasta }, { parecido: par });
    const prevCam = ((prev && prev.cambiar) || []).map(x => x.text);
    const L = e && Array.isArray(e.mantener) ? { man: copia(e.mantener), cam: copia(e.cambiar || []), pro: copia(e.probar || []) }
      : C().rsSugeridos(A, prevCam, { parecido: par, dia: f => DIAS[parse(f).getDay()] });
    const viejas = conTexto(e), prom = viejas.map(p => p.id);
    sumarSueltas(L, viejas);
    X = { M, sem, hoy, lunes, diaLunes: lunes > hoy ? lunes : hoy, claveSig, A, prevCam, L, prom,
      pregunta: (e && e.pregunta) || C().RS_PREGUNTAS[C().rsPreguntaIdx(claveSig)], nota: (e && e.nota) || '', lmi: (e && e.lmi) || '' };
    X.base = formaX();
    X.arr = C().rsArrastradas(M.D.goals, sem.cerrado, 3).slice(0, 1);
    X.agenda = agendaSemana();
  }
  function agendaSemana() {
    const r = R(), filas = []; let chip = null;
    if (typeof foAgendaDelDia !== 'function') return { filas, chip };
    for (let i = 0; i < 7; i++) {
      const f = r.repSumarDias(X.lunes, i);
      foAgendaDelDia(S, f, Date.now()).filter(a => a.o !== '99:~').forEach(a => {
        const hora = /^\d{2}:\d{2}$/.test(a.h) ? ' · ' + a.h : '', t = a.h === 'Vence' ? 'Vence: ' + a.t : a.t + hora;
        filas.push({ b: dia3(f) + ' ' + dm(f), t });
        if (!chip && /^Final de /.test(a.t)) chip = { texto: a.t.replace(/ · .*$/, '') + ' · ' + DIAS[parse(f).getDay()] + ' ' + dm(f), valor: 'Rendir bien el final de ' + a.t.replace(/^Final de /, '').replace(/ · .*$/, '') };
      });
    }
    return { filas: filas.slice(0, 8), chip };
  }

  // ── guardado ──
  // revision-guarda-combinando: `X.base` es lo que se abrió (o lo último que se escribió), X lo que hay acá y la entrada de S lo que hay ahora, quizás con lo
  // del otro equipo. Se guarda la combinación: lo tocado acá gana y lo no tocado queda como está en S; las listas van ítem por ítem, por id.
  const conId = ids => ids.map(id => ({ id }));
  const formaX = () => ({ man: copia(X.L.man), cam: copia(X.L.cam), pro: copia(X.L.pro), prom: conId(X.prom), pregunta: X.pregunta, nota: X.nota, lmi: X.lmi });
  function formaDe(e, base) {   // la entrada de S en la misma forma; lo que todavía no tiene guardado cuenta como sin cambios
    if (!e) return base;
    const de = (campo, k) => copia(Array.isArray(e.mantener) ? e[campo] || [] : base[k]);
    const L = { man: de('mantener', 'man'), cam: de('cambiar', 'cam'), pro: de('probar', 'pro') };
    const viejas = conTexto(e), prom = conId(viejas.map(p => p.id));
    sumarSueltas(L, viejas);
    return { man: L.man, cam: L.cam, pro: L.pro, prom, pregunta: e.pregunta || base.pregunta, nota: e.nota ?? base.nota, lmi: e.lmi ?? base.lmi };
  }
  function guardar() {
    clearTimeout(_tmr); _tmr = null;
    if (!X) return;
    const mio = formaX(), r = _combinarEdicion(X.base, formaDe(RS().entrada(X.claveSig, false), X.base), X.base, mio);
    X.L = { man: copia(r.man), cam: copia(r.cam), pro: copia(r.pro) };
    X.prom = r.prom.map(p => p.id).filter(itemDe);
    X.pregunta = r.pregunta; X.nota = r.nota; X.lmi = r.lmi;
    const e = RS().entrada(X.claveSig, true), antes = new Map(conTexto(e).map(p => [p.id, p]));
    e.mantener = copia(X.L.man); e.cambiar = copia(X.L.cam); e.probar = copia(X.L.pro);
    e.promesas = X.prom.map(id => { const it = itemDe(id), a = antes.get(id); return it && String(it.text || '').trim() ? { id, text: it.text, why: it.why || '', done: !!(a && a.done), resuelta: !!(a && a.resuelta) } : null; }).filter(Boolean);
    e.pregunta = X.pregunta; e.nota = X.nota; e.lmi = X.lmi;
    X.base = formaDe(e, formaX());
    saveState();
    mostrarCombinado(mio);
  }
  // Si entró algo del otro equipo, se muestra: con la pantalla vieja, lo próximo que se escriba ahí lo volvería a pisar.
  function mostrarCombinado(mio) {
    const ahora = formaX();
    if (!_ovBody || _eq(mio, ahora)) return;
    const armado = f => JSON.stringify([f.man, f.cam, f.pro].map(l => l.map(x => [x.id, x.why, x.from])).concat(f.prom.map(p => p.id)));
    if (armado(mio) !== armado(ahora)) repintarListas();
    const poner = (sel, v) => _ovBody.querySelectorAll(sel).forEach(el => { if (el.value !== v) el.value = v; });
    todos().forEach(it => poner('.rsm-ed[data-id="' + it.id + '"]', it.text));
    poner('.rsm-nota', X.nota); poner('.rsm-lmi', X.lmi);
    _ovBody.querySelectorAll('[data-pq]').forEach(el => { el.textContent = X.pregunta; });
    pintar('prom');
  }
  function repintarListas() {   // las tres columnas, sin perder lo escrito a medias en «agregar», el foco ni el cursor
    const lista = sel => Array.from(_ovBody.querySelectorAll(sel)), a = _ovBody.contains(document.activeElement) ? document.activeElement : null;
    const sel = !a ? '' : a.matches('.rsm-ed') ? '.rsm-ed[data-id="' + a.dataset.id + '"]' : a.matches('.rsm-add input') ? '.rsm-add input' : '';
    const i = sel ? lista(sel).indexOf(a) : -1, desde = sel && a.selectionStart, hasta = sel && a.selectionEnd;
    const escrito = lista('.rsm-add input').map(x => x.value);
    pintar('mcp', 'hot');
    lista('.rsm-add input').forEach((x, n) => { x.value = escrito[n] || ''; });
    const f = i >= 0 && lista(sel)[i];
    if (f) { f.focus({ preventScroll: true }); f.setSelectionRange(desde, hasta); }
  }
  function diferido() { clearTimeout(_tmr); _tmr = setTimeout(guardar, 500); }

  // ── 04 · compromisos ──
  const wk = (on, c) => '<div class="rsm-wk ' + c + '">' + LET.map((d, i) => '<span class="' + (on.includes(i) ? 'on' : '') + '"><i></i><b>' + d + '</b></span>').join('') + '</div>';
  function deboHtml() {
    const c = C(), M = X.M, d = c.rsDeboSemana(M.D.goals, X.sem.cerrado);
    if (!d.total) return '<div class="rsm-card rsm-deb"><div class="rsm-ch">DEBO<small>lo que iba sí o sí</small></div><p class="rsm-vacio">Esta semana no hubo DEBO. Las crea el cierre del día: hasta 3, para el día siguiente.</p></div>';
    const nl = Math.max(3, Math.max.apply(null, M.dias.map(x => (x.debo ? x.debo[1] : 0))));
    const leds = M.dias.map((x, i) => '<span>' + Array.from({ length: nl }, (_, k) => '<i class="' + (x.debo && k < x.debo[0] ? 'on' : x.debo && k < x.debo[1] ? '' : 'no') + '"></i>').join('') + '<b>' + LET[i] + '</b></span>').join('');
    const pc = o => (o.total ? o.hechas / o.total * 100 : null), a = pc(d.conHora), b = pc(d.sinHora);
    const nota = a != null && b != null && d.conHora.total >= 3 && d.sinHora.total >= 3 && Math.abs(a - b) >= 10 ? '<p class="rsm-note">Las que tenían hora se cumplieron ' + (a > b ? 'más' : 'menos') + '. <span class="rsm-cnc">Coincide, no causa.</span></p>' : '';
    const fal = d.fallidas.slice(0, 6).map(f => { const z = c.rsDesenlace(M.D.goals, f.fecha, f.text, X.hoy);
      return '<div class="rsm-ms"><b>' + dia3(f.fecha) + '</b><span>' + esc(f.text) + '</span><em' + (z && z.estado === 'pendiente' ? ' class="p"' : '') + '>' + (z ? (z.estado === 'hecha' ? 'la hiciste el ' + DIAS[parse(z.fecha).getDay()] : 'sigue pendiente') : '') + '</em></div>'; }).join('');
    const ar = X.arr[0], est = ar && ((RS().entrada(X.claveSig, false) || {}).arrastre || {})[nrm(ar.texto)];
    const mem = ar ? '<div class="rsm-mem"><b>«' + esc(ar.texto) + '» se arrastra:</b> estuvo sin hacer ' + ar.dias.length + ' días (' + ar.dias.map(f => DIAS[parse(f).getDay()]).join(', ') + ').<div class="rsm-btns">'
      + (est ? '<button type="button" class="rsm-gb ' + (est === 'lun' ? 'l' : '') + '" disabled>' + (est === 'lun' ? 'Va como DEBO del lunes' : 'Soltada: sale de tus metas') + '</button>'
        : '<button type="button" class="rsm-gb l" data-a="carry" data-k="lun">DEBO del lunes</button><button type="button" class="rsm-gb" data-a="carry" data-k="soltar">Soltarla</button>') + '</div></div>' : '';
    return '<div class="rsm-card rsm-deb"><div class="rsm-ch">DEBO<small>lo que iba sí o sí</small></div><div class="rsm-bign">' + d.hechas + ' <small>de ' + d.total + ' cumplidas · ' + nf(d.pct) + '%</small></div><div class="rsm-dgrid">' + leds + '</div>'
      + '<div class="rsm-facts"><div><span>Con hora</span><b>' + d.conHora.hechas + ' de ' + d.conHora.total + '</b></div><div><span>Sin hora</span><b>' + d.sinHora.hechas + ' de ' + d.sinHora.total + '</b></div></div>' + nota
      + (fal ? '<div class="rsm-sublbl">No se cumplieron</div>' + fal : '') + mem + '</div>';
  }
  function ppHtml() {
    const prev = (S.revisionSemanal || {})[X.sem.clave], l = conTexto(prev);
    const ok = l.filter(p => p.done).length;
    let h = '<div class="rsm-card"><div class="rsm-ch">Promesas de la semana pasada<small>' + (l.length ? ok + ' de ' + l.length + ' cumplidas' : '') + '</small></div>';
    if (!l.length) return h + '<p class="rsm-vacio">La semana pasada no dejaste promesas. Las que anotes en esta revisión se marcan el domingo que viene.</p></div>';
    h += l.map(p => { const est = p.done ? 'ok' : p.resuelta ? 'no' : 'sin';
      return '<div class="rsm-pr"><button type="button" class="rsm-tg ' + est + '" data-a="pp" data-id="' + esc(p.id) + '" aria-pressed="' + (est === 'ok') + '" aria-label="' + (est === 'ok' ? 'Cumplida' : est === 'no' ? 'No cumplida' : 'Sin marcar') + '. Tocá para cambiar">' + (est === 'ok' ? '✓' : est === 'no' ? '✗' : '·') + '</button>'
        + '<div><div class="t">' + esc(p.text) + '</div>' + (p.why ? '<div class="ev">Cuando la prometiste: ' + esc(p.why) + '</div>' : '') + '</div></div>'; }).join('');
    return h + '<p class="rsm-note">La marca la ponés vos (tocá para cambiarla). «·» es que todavía no la marcaste y cuenta como no cumplida.</p></div>';
  }
  function sinHtml() {
    const l = RS().metasPendientes();
    const h = '<div class="rsm-card flat"><div class="rsm-ch">Metas que quedaron sin hacer<small>' + (l.length ? l.length + (l.length > 6 ? ' · se ven 6' : '') : '') + '</small></div>';
    if (!l.length) return h + '<p class="rsm-vacio">No quedó ninguna meta del día sin marcar esta semana.</p></div>';
    return h + l.slice(0, 6).map(m => '<div class="rsm-mh"><b>' + dia3(m.date) + '</b><span>' + esc(m.text) + '</span><div class="rsm-btns"><button type="button" class="rsm-gb v" data-a="mover" data-d="' + m.date + '" data-id="' + esc(m.id) + '">Al lunes</button><button type="button" class="rsm-gb" data-a="archivar" data-d="' + m.date + '" data-id="' + esc(m.id) + '">Archivar</button></div></div>').join('')
      + '<p class="rsm-note">Mover a la semana que viene o archivar; lo que dejás queda como está. Lo que movés o archivás ya no cuenta en los números de esta semana.</p></div>';
  }
  function objFilas() {
    const qo = S.quarterlyObjectives, c = C(), sem = X.sem;
    const per = qo && Array.isArray(qo.periods) ? qo.periods.find(p => p.id === qo.activePeriod) : null;
    if (!per || !Array.isArray(per.objectives) || !per.objectives.length) return null;
    const rg = typeof _periodDateRange === 'function' ? _periodDateRange(per.id) : null, ritmo = rg ? c.rsRitmo(rg[0], rg[1], X.hoy) : null;
    const datos = { pomodoroHistory: S.pomodoroHistory || [], routineLog: S.routineLog || {} };
    const filas = per.objectives.map(o => {
      const l = o.link, f = { t: o.text, sub: 'Sin avance medible en la semana', kind: 'na', vtxt: '', w: null, st: o.done ? ['ok', 'Cumplido'] : ['neu', 'Se marca a mano'] };
      if (l && (l.type === 'estudio' || l.type === 'gym') && rg && +l.target > 0) {
        const v = c.rsAvanceObjetivo(l, datos, rg[0], sem.hasta), a = c.rsAvanceObjetivo(l, datos, rg[0], sem.anterior.hasta), meta = +l.target;
        if (v != null) {
          const w = c.rsDeltaDomingos(v, a), u = l.type === 'estudio' ? ' h' : '';
          Object.assign(f, { kind: 'acum', pct: v / meta * 100, ritmo: ritmo && ritmo.pct, vtxt: nf(v, l.type === 'estudio' ? 1 : 0) + ' de ' + nf(meta) + u, sub: l.type === 'estudio' ? 'Estudio cronometrado' : 'Rutinas', w: w == null ? null : (w < 0 ? MENOS : '+') + nf(Math.abs(w), l.type === 'estudio' ? 1 : 0) + u });
          f.st = o.done || f.pct >= 100 ? ['ok', 'Cumplido'] : ritmo ? (f.pct >= ritmo.pct ? ['ok', 'Adelantado'] : ['bad', 'Atrasado']) : ['neu', 'En curso'];
        }
      } else if (l && typeof qobjLinkProgress === 'function') {
        let p = null;
        const sembrada = S.txnCategoriesSeeded, cats = S.txnCategories;   // qobjLinkProgress de plata siembra las categorías: al abrir no se toca S
        try { p = qobjLinkProgress(per.id, l, o.text, typeof _qobjAltaDe === 'function' ? _qobjAltaDe(o) : null); } catch (e) { p = null; }
        if (!sembrada && S.txnCategoriesSeeded) { S.txnCategoriesSeeded = sembrada; if (cats === undefined) delete S.txnCategories; else S.txnCategories = cats; }
        if (p) {
          Object.assign(f, { kind: p.kind === 'pct' ? 'pct' : 'acum', pct: p.pct, meta: p.meta, ritmo: ritmo && ritmo.pct, vtxt: p.kind === 'pct' ? p.val + '%' : '', sub: p.label });
          f.st = o.done ? ['ok', 'Cumplido'] : p.estado ? [p.ok ? 'ok' : 'bad', p.estado] : p.exceeded ? ['bad', 'Por encima del presupuesto'] : ['neu', 'En curso'];
        }
      }
      return f;
    });
    const ml = rg ? MESES[+rg[0].slice(5, 7) - 1] + ' a ' + MESES[+rg[1].slice(5, 7) - 1] : '';
    return { filas, titulo: ml ? ml + (ritmo ? ' · pasó el ' + nf(ritmo.pct) + '% (día ' + ritmo.dia + ' de ' + ritmo.total + ')' : '') : '' };
  }
  function bul(f) {
    if (f.kind === 'na') return '<div class="rsm-bul2 na"></div>';
    return '<div class="rsm-bul2"><div class="fill' + (f.st[0] === 'bad' ? ' bad' : '') + '" style="width:' + Math.min(100, Math.max(0, f.pct)).toFixed(1) + '%"></div>'
      + (f.kind === 'pct' && f.meta ? '<span class="mk" style="left:' + f.meta + '%"></span>' : f.ritmo != null ? '<span class="rt" style="left:' + f.ritmo + '%"></span>' : '') + '</div>';
  }
  function objHtml(phone) {
    const o = objFilas();
    if (!o) return '<div class="rsm-card"><div class="rsm-ch">Objetivos del trimestre</div><p class="rsm-vacio">No hay objetivos en el período en curso.</p></div>';
    const tag = f => '<span class="rsm-tag ' + f.st[0] + '">' + esc(f.st[1]) + '</span>';
    const wtxt = f => (f.w ? '<span class="rsm-d ' + (f.w.charAt(0) === MENOS ? 'mal' : 'bien') + '">' + esc(f.w) + '</span>' : '<span class="rsm-d na">—</span>');
    if (phone) return '<div class="rsm-card flat"><div class="rsm-ch">Objetivos del trimestre<small>' + esc(o.titulo) + '</small></div>' + o.filas.map(f => '<div class="rsm-obp"><div class="t"><span>' + esc(f.t) + '</span><b>' + esc(f.vtxt) + '</b></div>' + bul(f) + '<div class="rsm-obs">' + tag(f) + '<small>' + esc(f.sub) + '</small></div></div>').join('') + '</div>';
    return '<div class="rsm-card"><div class="rsm-ch">Objetivos del trimestre<small>' + esc(o.titulo) + '</small></div><div class="rsm-obh"><span>Objetivo</span><span>Avance</span><span>Valor</span><span>Esta semana</span><span>Estado</span></div>'
      + o.filas.map(f => '<div class="rsm-ob"><div class="t">' + esc(f.t) + '<small>' + esc(f.sub) + '</small></div><div class="b">' + bul(f) + '</div><div class="v">' + esc(f.vtxt) + '</div><div class="w">' + wtxt(f) + '</div><div class="s">' + tag(f) + '</div></div>').join('')
      + '<div class="rsm-oblg"><span><i class="m"></i>meta</span><span><i class="r"></i>donde tendrías que estar hoy si fueras parejo</span></div><p class="rsm-note">«Esta semana» es lo de este domingo menos lo del domingo anterior; solo se mide en objetivos de estudio y de entrenamiento. En el resto aparece «—» porque no se puede atribuir a la semana.</p></div>';
  }

  // ── 06 · aprendizajes ──
  const apHtml = g => '<div class="rsm-ap' + (g.k === 'nor' && g.n >= 2 ? ' hot' : '') + '"><span class="rsm-kb ' + g.k + '">' + ({ rep: 'Repetir', nor: 'No repetir', apr: 'Aprendizaje' })[g.k] + '</span><span class="t">' + esc(g.t)
    + (g.k === 'apr' && g.fecha ? '<span class="src">Registro del ' + DIAS[parse(g.fecha).getDay()] + '</span>' : '') + '</span><span class="x2">' + (g.n ? '×' + g.n : '') + '</span>' + wk(g.on, ({ rep: 'g', nor: 'r', apr: 'v' })[g.k]) + '</div>';
  const vecesTxt = n => n + (n === 1 ? ' vez' : ' veces');
  function enCambiar(t) { const par = parecidoFn() || ((a, b) => nrm(a) === nrm(b)); return X.L.cam.some(x => par(x.text, t) || (x.from && par(x.from, t))); }
  function hotHtml() {
    const hot = X.A.hot;
    if (!hot.length) return '<p class="rsm-vacio">Ningún «no repetir» volvió 2 veces o más esta semana.</p>';
    const par = parecidoFn() || ((a, b) => nrm(a) === nrm(b));
    return hot.map((g, i) => { const ya = enCambiar(g.t), previo = X.prevCam.some(p => par(p, g.t));
      return '<div class="rsm-wrow"><div class="t">' + esc(g.t) + ' <span>' + g.n + ' veces</span></div>' + wk(g.on, 'r')
        + '<div class="rsm-srow"><span>' + (previo ? 'Ya lo tenías en Cambiar la semana pasada y no alcanzó.' : '') + '</span>'
        + (ya ? '<button type="button" class="rsm-gb" disabled>Está en Cambiar</button>' : '<button type="button" class="rsm-gb v" data-a="llevar" data-i="' + i + '">Llevar a Cambiar</button>') + '</div></div>'; }).join('');
  }
  function temasHtml(phone) {
    const A = X.A; if (!A.temas.length) return '<p class="rsm-vacio">Todavía no hay cierres del día ni aprendizajes de Registros esta semana.</p>';
    if (phone) return '<div class="rsm-card flat"><div class="rsm-ch">Por tema<small>' + A.items.length + ' entradas</small></div>' + A.temas.map((t, i) => '<details class="rsm-tm"' + (i === 0 ? ' open' : '') + '><summary>' + esc(t.tema) + '<span>' + vecesTxt(t.veces) + '</span></summary><div>' + t.items.map(apHtml).join('') + '</div></details>').join('') + '</div>';
    return '<div class="rsm-temas">' + A.temas.map(t => '<div class="rsm-card flat"><div class="rsm-ch">' + esc(t.tema) + '<small>' + vecesTxt(t.veces) + '</small></div>' + t.items.map(apHtml).join('') + '</div>').join('') + '</div>';
  }

  // ── 07 · mantener, cambiar, probar ──
  function lunesDe(id) { const e = RS().entrada(X.claveSig, false), m = e && e.lunes && e.lunes[id]; return !!(m && ((S.goals || {})[m.date] || []).some(g => g && g.id === m.id)); }
  function miHtml(k, it) {
    const p = X.prom.includes(it.id), l = lunesDe(it.id);
    return '<div class="rsm-mi' + (p ? ' prom' : '') + '" data-id="' + esc(it.id) + '">' + (it.from ? '<div class="from">En vez de: <s>' + esc(it.from) + '</s></div>' : '')
      + '<textarea class="rsm-ed" rows="2" maxlength="140" data-id="' + esc(it.id) + '" aria-label="' + KTXT[k] + '">' + esc(it.text) + '</textarea>' + (it.why ? '<p class="why">' + esc(it.why) + '</p>' : '')
      + '<div class="ma">' + (p ? '<button type="button" class="rsm-gb l" data-a="unprom" data-id="' + esc(it.id) + '">Es promesa ✓</button>' : '<button type="button" class="rsm-gb l" data-a="prom" data-id="' + esc(it.id) + '">Hacer promesa</button>')
      + (l ? '<button type="button" class="rsm-gb v" disabled>En el lunes</button>' : '<button type="button" class="rsm-gb v" data-a="lun" data-id="' + esc(it.id) + '">Meta del lunes</button>') + '</div>'
      + '<button type="button" class="rsm-x" data-a="del" data-id="' + esc(it.id) + '" aria-label="Sacar">×</button></div>';
  }
  function mcpHtml() {
    return '<div class="rsm-mcp">' + ['man', 'cam', 'pro'].map(k => '<div class="rsm-card ' + KCOL[k] + '"><div class="rsm-ch">' + KTXT[k] + '<small>' + KDESC[k] + '</small></div>'
      + (X.L[k].map(it => miHtml(k, it)).join('') || '<p class="rsm-vacio">Vacío.</p>')
      + '<form class="rsm-add" data-k="' + k + '"><input class="rsm-in" maxlength="140" placeholder="Algo para ' + KTXT[k].toLowerCase() + '" aria-label="Agregar a ' + KTXT[k] + '"><button class="rsm-addb" aria-label="Agregar a ' + KTXT[k] + '">+</button></form></div>').join('') + '</div>';
  }
  function promHtml() {
    return '<div class="rsm-card l"><div class="rsm-ch">Promesas de la semana ' + (+X.claveSig.slice(-2)) + '<small>' + X.prom.length + ' de 3</small></div><div class="rsm-promwrap"><div>'
      + [0, 1, 2].concat(X.prom.map((_, i) => i).slice(3)).map(i => { const it = itemDe(X.prom[i]);   // al combinar pueden quedar más de 3: se ven todas para sacar la que sobra
        return it ? '<div class="rsm-pl"><span class="dn">' + (i + 1) + '</span><span class="t">' + esc(it.text) + '</span><button type="button" class="rsm-x" data-a="unprom" data-id="' + esc(it.id) + '" aria-label="Sacar de promesas">×</button></div>'
        : '<div class="rsm-pl pe"><span class="dn">' + (i + 1) + '</span><span class="t">Elegí desde Mantener, Cambiar o Probar</span></div>'; }).join('')
      + '</div><p class="rsm-note" style="margin:0">Hasta 3. El lunes aparecen en Inicio, al lado de tus DEBO, y el domingo que viene vuelven a la sección 04 para ver si se cumplieron. «Meta del lunes» la pone en tus metas del día, sin hacerla promesa.</p></div></div>';
  }

  // ── 08 · cierre ──
  const agendaHtml = () => (X.agenda.filas.length ? X.agenda.filas.map(a => '<div class="rsm-ag"><b>' + esc(a.b) + '</b><span>' + esc(a.t) + '</span></div>').join('') : '<p class="rsm-vacio">No hay nada con fecha cargado para esa semana.</p>');
  function preguntaHtml() {
    return '<div class="rsm-card flat"><div class="rsm-ch">Pregunta de la semana<small>se puede saltear</small></div><div class="rsm-pq"><span data-pq>' + esc(X.pregunta) + '</span><button type="button" class="rsm-gb v" data-a="otra">Otra</button></div>'
      + '<textarea class="rsm-in rsm-nota" rows="4" maxlength="600" placeholder="Lo que te salga. No hace falta ordenarlo." aria-label="Respuesta a la pregunta de la semana">' + esc(X.nota) + '</textarea></div>';
  }
  function lmiHtml() {
    return '<div class="rsm-card"><div class="rsm-ch">Lo más importante de la próxima semana</div><input class="rsm-in rsm-lmi" maxlength="120" placeholder="Una sola cosa" aria-label="Lo más importante de la próxima semana" value="' + esc(X.lmi) + '">'
      + (X.agenda.chip ? '<div style="margin:10px 0 4px"><button type="button" class="rsm-chip" data-a="lmi" data-v="' + esc(X.agenda.chip.valor) + '">' + esc(X.agenda.chip.texto) + '</button></div>' : '')
      + '<div class="rsm-sublbl">La semana que viene ya tiene</div>' + agendaHtml() + '</div>';
  }
  function cierreHtml() {
    const e = RS().entrada(X.claveSig, false), hecha = !!(e && e.hechaEl);
    return '<div class="rsm-closebar"><div class="rsm-card flat" style="margin:0"><div class="rsm-ch">Se guarda</div><div class="rsm-sum"><span>Promesas de la semana ' + (+X.claveSig.slice(-2)) + '</span><b data-sum="prom"></b><span>Mantener · cambiar · probar</span><b data-sum="mcp"></b>'
      + '<span>Metas que van al lunes</span><b data-sum="lun"></b><span>Lo más importante</span><b data-sum="lmi"></b></div></div><div><button type="button" class="rsm-go p" data-a="cerrar">' + (hecha ? 'Guardar de nuevo' : 'Cerrar la semana') + '</button>'
      + '<div class="rsm-done' + (hecha ? ' show' : '') + '" aria-live="polite"><div class="t">' + (hecha ? 'Semana cerrada' + (e.hechaHora ? ' · ' + esc(e.hechaHora) : '') : '') + '</div><p>Tus promesas te esperan el lunes en Inicio.</p></div></div></div>';
  }
  function sumUpdate() {
    if (!_ovBody || !X) return;
    const e = RS().entrada(X.claveSig, false), nl = todos().filter(x => lunesDe(x.id)).length + ((e && e.movidas) || []).length;
    const v = { prom: X.prom.length + ' de 3', mcp: X.L.man.length + ' · ' + X.L.cam.length + ' · ' + X.L.pro.length, lun: String(nl), lmi: X.lmi.trim() || '—' };
    _ovBody.querySelectorAll('[data-sum]').forEach(el => { el.textContent = v[el.dataset.sum]; });
  }

  // ── pintado por bloques (el escritorio y el celular comparten los mismos) ──
  const HOSTS = { deb: deboHtml, pp: ppHtml, sin: sinHtml, obj: () => objHtml(false), objp: () => objHtml(true), hot: hotHtml, temas: () => temasHtml(false), temasp: () => temasHtml(true), mcp: mcpHtml, prom: promHtml, preg: preguntaHtml, lmi: lmiHtml, cierre: cierreHtml };
  const host = n => '<div data-h="' + n + '">' + HOSTS[n]() + '</div>';
  function pintar() {
    if (!_ovBody) return;
    Array.from(arguments).forEach(n => _ovBody.querySelectorAll('[data-h="' + n + '"]').forEach(h => { h.innerHTML = HOSTS[n](); }));
    sumUpdate();
  }
  function repintar() {   // los números cambian (se marcó una promesa, se movió una meta...): se arma de nuevo conservando dónde estabas
    if (!_ovBody) return;
    const top = _ovBody.scrollTop, tab = (_ovBody.querySelector('[data-rsm-tab].on') || { dataset: {} }).dataset.rsmTab;
    guardar(); X.M = modelo(X.hoy, X.sem.clave);
    _ovBody.innerHTML = conSelector(X.sem.clave, render(X.M)); enlazar(); RevisionPeriodo.semanalMonta(_ov, _ovBody, X.sem.clave);
    if (tab && tab !== 'a') { const b = _ovBody.querySelector('[data-rsm-tab="' + tab + '"]'); if (b) b.click(); }
    _ovBody.scrollTop = top;
  }
  function mensaje(t) { if (typeof showToast === 'function') showToast(t); }

  function accion(b) {
    const a = b.dataset.a, id = b.dataset.id;
    if (a === 'pp') {
      const prev = (S.revisionSemanal || {})[X.sem.clave], i = conTexto(prev).findIndex(x => x.id === id), p = i < 0 ? null : prev.promesas.filter(x => x && String(x.text || '').trim())[i];
      // Va por id (conTexto se lo da a las viejas sobre una copia; se marca la original) y hace lo que mostraba la casilla (sin ✓ → cumplida; con ✓ → no), aunque el otro equipo ya la haya cambiado.
      if (p) { p.done = b.getAttribute('aria-pressed') !== 'true'; p.resuelta = true; saveState(); }
      repintar(); return;
    }
    if (a === 'mover' || a === 'archivar') { guardar(); RS()[a === 'mover' ? 'moverMeta' : 'archivarMeta'](b.dataset.d, id); repintar(); return; }
    if (a === 'carry') { carry(b.dataset.k); return; }
    if (a === 'llevar') {
      const g = X.A.hot[+b.dataset.i]; if (!g || enCambiar(g.t)) return;
      X.L.cam.push({ id: nuevoId(), text: g.t, from: '', why: 'Lo trajiste desde Aprendizajes: pasó ' + g.n + ' veces esta semana.' });
      guardar(); pintar('hot', 'mcp', 'prom'); return;
    }
    if (a === 'prom') {
      if (X.prom.length >= 3) { b.textContent = 'Ya hay 3: sacá una'; setTimeout(() => { if (b.isConnected) b.textContent = 'Hacer promesa'; }, 1800); return; }
      if (!X.prom.includes(id)) X.prom.push(id);
      guardar(); pintar('mcp', 'prom'); return;
    }
    if (a === 'unprom') { X.prom = X.prom.filter(x => x !== id); guardar(); pintar('mcp', 'prom'); return; }
    if (a === 'del') {
      ['man', 'cam', 'pro'].forEach(k => { X.L[k] = X.L[k].filter(x => x.id !== id); });
      X.prom = X.prom.filter(x => x !== id); guardar(); pintar('mcp', 'prom', 'hot'); return;
    }
    if (a === 'lun') { const it = itemDe(id); if (it) metaLunes(it); return; }
    if (a === 'otra') {
      const P = C().RS_PREGUNTAS, i = (P.indexOf(X.pregunta) + 1) % P.length; X.pregunta = P[i];
      _ovBody.querySelectorAll('[data-pq]').forEach(el => { el.textContent = X.pregunta; }); diferido(); return;
    }
    if (a === 'lmi') { X.lmi = b.dataset.v; _ovBody.querySelectorAll('.rsm-lmi').forEach(el => { el.value = X.lmi; }); sumUpdate(); diferido(); return; }
    if (a === 'cierre-anual') { if (_ov && window.CMOverlay) CMOverlay.close(_ov); if (typeof cierreAnualIr === 'function') cierreAnualIr(); return; }
    if (a === 'cerrar') cerrar();
  }
  // «Meta del lunes»: una meta común (no promesa) en el primer día de la semana que entra (o en hoy si ese lunes ya pasó); no duplica.
  function metaLunes(it) {
    const f = X.diaLunes; if (!S.goals) S.goals = {};
    const dia = S.goals[f] = Array.isArray(S.goals[f]) ? S.goals[f] : [], txt = String(it.text || '').trim(); if (!txt) return;
    let g = dia.find(x => x && !x.archived && nrm(x.text) === nrm(txt));
    if (!g) { g = { id: nuevoId(), text: txt, done: false, priority: (typeof GOAL_QUAD_PRIO !== 'undefined' && GOAL_QUAD_PRIO.ni) || 'low', q: 'ni', time: null }; dia.push(g); }
    guardar(); const e = RS().entrada(X.claveSig, true); (e.lunes = e.lunes || {})[it.id] = { date: f, id: g.id }; saveState();
    pintar('mcp'); mensaje('Meta puesta el ' + DIAS[parse(f).getDay()] + ' ' + dm(f));
  }
  // La que se arrastra: «DEBO del lunes» crea la DEBO (misma función que el cierre del día) y «Soltarla» la saca de hoy en adelante; el pasado no se toca.
  function carry(k) {
    const ar = X.arr[0]; if (!ar) return;
    if (k === 'lun') {
      const f = X.diaLunes, ya = ((S.goals || {})[f] || []).filter(g => g && g.debo && !g.archived);
      if (ya.length >= 3 && !ya.some(g => nrm(g.text) === nrm(ar.texto))) { mensaje('Ese día ya tiene 3 DEBO'); return; }
      if (typeof foSincronizarDebo === 'function') foSincronizarDebo(S, f, [{ texto: ar.texto, hora: '', goalId: '' }], [], nuevoId);
    } else {
      Object.keys(S.goals || {}).forEach(f => { if (f >= X.hoy) (S.goals[f] || []).forEach(g => { if (g && !g.done && !g.repId && nrm(g.text) === nrm(ar.texto)) g.archived = true; }); });
    }
    guardar(); const e = RS().entrada(X.claveSig, true); (e.arrastre = e.arrastre || {})[nrm(ar.texto)] = k; saveState(); pintar('deb');
  }
  function cerrar() {
    guardar();
    const e = RS().entrada(X.claveSig, true), n = new Date();
    e.hechaEl = X.hoy; e.hechaHora = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
    saveState(); try { RS().avisar(); } catch (er) {}
    try { if (typeof renderDeboHoy === 'function') renderDeboHoy(); } catch (er) {}
    pintar('cierre'); mensaje('Revisión semanal guardada');
  }

  function irParte(n) {
    const desk = _ovBody.querySelector('.rsm-desk'), s = desk && desk.querySelector('#rsm-s' + n); if (!s) return;
    _parte = n; desk.dataset.parte = n;
    desk.querySelectorAll('[data-rsm-go]').forEach(b => { const on = +b.dataset.rsmGo === n; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    desk.querySelectorAll('[data-s]').forEach(x => { x.hidden = +x.dataset.s !== n; });
    // el índice sigue a la vista: si se venía desde más abajo, se vuelve al comienzo de la parte
    const d = s.getBoundingClientRect().top - desk.querySelector('.rsm-toc').getBoundingClientRect().bottom - 8;
    if (d < 0) _ovBody.scrollTop += d;
  }
  function enlazar() {
    const body = _ovBody;
    body.querySelectorAll('[data-rsm-tab]').forEach(b => b.addEventListener('click', () => {
      body.querySelectorAll('[data-rsm-tab]').forEach(x => { const on = x.dataset.rsmTab === b.dataset.rsmTab; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
      body.querySelectorAll('.rsm-pane').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.rsmTab; });
    }));
    body.querySelectorAll('[data-rsm-go]').forEach(b => b.addEventListener('click', () => irParte(+b.dataset.rsmGo)));
    sumUpdate();
  }
  function eventos(body) {
    body.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-a]'); if (b && body.contains(b) && X) accion(b); });
    body.addEventListener('input', e => {
      const t = e.target; if (!X || !t.classList) return;
      if (t.classList.contains('rsm-ed')) {
        const it = itemDe(t.dataset.id); if (!it) return; it.text = t.value;
        body.querySelectorAll('.rsm-ed[data-id="' + t.dataset.id + '"]').forEach(o => { if (o !== t) o.value = t.value; });
        pintar('prom'); diferido(); return;
      }
      if (t.classList.contains('rsm-lmi')) { X.lmi = t.value; body.querySelectorAll('.rsm-lmi').forEach(o => { if (o !== t) o.value = t.value; }); sumUpdate(); diferido(); return; }
      if (t.classList.contains('rsm-nota')) { X.nota = t.value; body.querySelectorAll('.rsm-nota').forEach(o => { if (o !== t) o.value = t.value; }); diferido(); }
    });
    body.addEventListener('submit', e => {
      const f = e.target.closest && e.target.closest('form.rsm-add'); if (!f || !X) return;
      e.preventDefault(); const inp = f.querySelector('input'), v = inp.value.trim(); if (!v) return;
      X.L[f.dataset.k].push({ id: nuevoId(), text: v, from: '', why: 'Lo agregaste vos.' }); inp.value = ''; guardar(); pintar('mcp');
    });
  }

  function sueloCmp(M) {
    const cs = M.cruces.find(x => x.clave === 'sueno');
    if (!cs || !cs.comparable) return '';
    return '<div class="rsm-card flat"><div class="rsm-ch">Atención según el sueño</div>' + barrasCmp([{ n: 'Menos de 7 h', sub: cs.r.b.n + ' días', v: cs.r.b.atencion, dim: true }, { n: '7 h o más', sub: cs.r.a.n + ' días', v: cs.r.a.atencion }])
      + '<p class="rsm-note"><span class="rsm-cnc">Coincide, no causa.</span></p></div>';
  }
  // ── Armado ──
  const NUM = { 1: '01', 2: '02', 3: '03', 4: '04', 5: '05', 6: '06', 7: '07', 8: '08' };   // la numeración es la de la maqueta
  // En la compu el índice son pestañas: se ve una parte por vez. La elegida queda en memoria mientras la ventana sigue en la misma semana.
  let _parte = 1;
  const sec = (n, titulo, sub, cuerpo) => '<section class="rsm-sec" id="rsm-s' + n + '" data-s="' + n + '" role="tabpanel" aria-labelledby="rsm-t' + n + '"' + (n === _parte ? '' : ' hidden') + '><div class="rsm-sh"><span class="sn">' + NUM[n] + '</span><h3>' + titulo + '</h3><small>' + sub + '</small></div>' + cuerpo + '</section>';
  function render(M) {
    if (!X || X.sem.desde !== M.sem.desde) crearX(M); else X.M = M;
    const s = M.sem, G = gastoBloque(M);
    const ahora = new Date(), hh = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
    const head = '<div class="cm-ov-head rsm-head"><div class="cm-ov-eyebrow">Vida · Revisión semanal</div><div class="cm-ov-title">Semana ' + s.num + ' · ' + DIAS[1] + ' ' + dm(s.desde) + ' al domingo ' + dm(s.hasta) + '</div>'
      + '<div class="rsm-sub">Se compara con la semana ' + s.numAnterior + ' y con el promedio de las semanas ' + s.numPrevias[0] + ' a ' + s.numPrevias[1] + '</div>'
      + (typeof cierreAnualVentana === 'function' && cierreAnualVentana(s.hoy) ? '<div class="rsm-sub"><button type="button" class="rsm-gb v" data-a="cierre-anual">✦ Cerrar el año ' + cierreAnualVentana(s.hoy) + ' y armar el ' + (+cierreAnualVentana(s.hoy) + 1) + '</button></div>' : '')
      + '<div class="rsm-pills">' + (s.enCurso ? '<span class="rsm-pill live">Domingo en curso</span>' : '') + '<span class="rsm-pill">Abierta el ' + DIAS[parse(s.hoy).getDay()] + ' ' + dm(s.hoy) + ' · ' + hh + '</span></div></div>';
    const dMobile = '<div class="rsm-phone"><div class="rsm-tabs" role="tablist" aria-label="Partes de la revisión">'
      + [['a', 'Números'], ['b', 'Aprendido'], ['c', 'Próxima']].map(([k, l], i) => '<button type="button" role="tab" class="' + (i ? '' : 'on') + '" aria-selected="' + (i ? 'false' : 'true') + '" data-rsm-tab="' + k + '">' + l + '</button>').join('') + '</div>'
      + '<div class="rsm-pane" data-pane="a" role="tabpanel">'
      + '<div class="rsm-card"><div class="rsm-ch">El hallazgo</div><p class="rsm-hall">' + esc(hallazgo(M)) + '</p></div>' + indiceCard(M)
      + '<div class="rsm-card"><div class="rsm-ch">Indicadores<small>vs. semana ' + s.numAnterior + '</small></div>' + listaCelular(M) + '</div>'
      + '<div class="rsm-card"><div class="rsm-ch">Día por día</div>' + gridCelular(M) + '</div>'
      + (G ? '<div class="rsm-card flat"><div class="rsm-ch">Gasto<small>sin cuotas del día 1</small></div>' + graficoGasto(G, s) + tablaCategorias(G, s) + (G.cuotas ? '<p class="rsm-note">Las cuotas de tarjeta del día 1 (' + esc(money(G.cuotas)) + ') no están en estos números.</p>' : '') + '</div>' : '')
      + '</div><div class="rsm-pane" data-pane="b" role="tabpanel" hidden>' + host('pp') + '<div class="rsm-card r"><div class="rsm-ch">Se repitió</div>' + host('hot') + '</div>' + host('deb') + host('sin') + host('temasp') + sueloCmp(M)
      + '</div><div class="rsm-pane" data-pane="c" role="tabpanel" hidden>' + host('mcp') + host('prom') + host('objp') + host('lmi') + host('preg') + host('cierre') + '</div></div>';
    const desk = '<div class="rsm-desk" data-parte="' + _parte + '">'
      + '<nav class="rsm-toc" role="tablist" aria-label="Secciones de la revisión">' + [[1, 'Resumen'], [2, 'Indicadores'], [3, 'Día por día'], [4, 'Compromisos'], [5, 'Energía y foco'], [6, 'Aprendizajes'], [7, 'Mantener y cambiar'], [8, 'Cierre']].map(([n, l]) => '<button type="button" role="tab" id="rsm-t' + n + '" aria-controls="rsm-s' + n + '" aria-selected="' + (n === _parte) + '" class="' + (n === _parte ? 'on' : '') + '" data-rsm-go="' + n + '"><b>' + NUM[n] + '</b>' + l + '</button>').join('') + '</nav>'
      + sec(1, 'Resumen ejecutivo', 'Si leés una sola cosa, que sea esta', '<div class="rsm-exec"><div class="rsm-hallc"><div class="rsm-eb">El hallazgo de la semana</div><h4 class="rsm-hall">' + esc(hallazgo(M)) + '</h4>' + bullets(M) + '</div>' + indiceCard(M) + '</div>')
      + sec(2, 'Indicadores por área', 'Semana · contra la anterior · contra tu promedio de 4 semanas', tablaIndicadores(M)
        + '<div class="rsm-two">' + (G ? '<div class="rsm-card"><div class="rsm-ch">Gasto por día<small>esta semana contra la anterior, en miles de pesos</small></div>' + graficoGasto(G, s)
          + '<div class="rsm-leg"><span><i class="sw c"></i>semana ' + s.num + '</span><span><i class="sw gh"></i>semana ' + s.numAnterior + '</span>' + (s.enCurso ? '<span>Domingo: hasta ahora</span>' : '') + '</div>' + tablaCategorias(G, s)
          + (G.cuotas ? '<p class="rsm-note">Las <b>cuotas de tarjeta del día 1</b> (' + esc(money(G.cuotas)) + ') no están en estos números: son compras de otros meses, no gasto de esta semana.</p>' : '') + '</div>' : '') + repartoCard(M) + '</div>' + presupuestoCard(M))
      + sec(3, 'Día por día', 'Mejor y peor día según el índice del día', tablaDias(M))
      + sec(4, 'Compromisos', 'Lo que te propusiste y qué pasó', '<div class="rsm-cgrid">' + host('deb') + '<div>' + host('pp') + host('sin') + '</div></div>' + host('obj'))
      + sec(5, 'Energía y foco', 'Los cruces que ya calcula Foco, con tus días de esta semana encima', energiaFoco(M))
      + sec(6, 'Aprendizajes', 'De tus cierres y de Registros, agrupados por tema', '<div class="rsm-cnt"><span class="g"><b>' + X.A.rep + '</b>para repetir</span><span class="r"><b>' + X.A.nor + '</b>para no repetir</span><span class="v"><b>' + X.A.apr + '</b>aprendizajes de Registros</span></div>'
        + '<div class="rsm-card r"><div class="rsm-ch">Se repitió aunque no querías<small>2 veces o más esta semana</small></div>' + host('hot') + '</div>' + host('temas') + '<p class="rsm-note">Agrupa por las etiquetas de tus aprendizajes y por frases parecidas: puede juntar de más o de menos.</p>')
      + sec(7, 'Mantener, cambiar, probar', 'Sugeridos desde tus datos. Editalos, borralos o sumá los tuyos', host('mcp') + host('prom'))
      + sec(8, 'Cierre', 'Una pregunta y una línea', '<div class="rsm-two" style="margin-top:0">' + host('preg') + host('lmi') + '</div>' + host('cierre'))
      + '<div class="rsm-notas" data-s="2"' + (_parte === 2 ? '' : ' hidden') + '><h4>Notas de cómo se calcula</h4><ol>'
      + '<li><b>Promedio de 4 semanas</b>: las cuatro anteriores a la semana anterior (' + dm(s.previas[0].desde) + ' al ' + dm(s.previas[3].hasta) + '). Si un dato no existía en alguna de ellas, no se promedia y aparece «—».</li>'
      + '<li><b>Domingo en curso</b>: hábitos, metas, DEBO, comida sana, atención y energía del domingo entran cuando cierres el día. Esas tasas van de lunes a sábado en todas las semanas que se comparan. Estudio, gasto, entrenos y sueño ya registrado incluyen el domingo hasta ahora.</li>'
      + '<li><b>Hábitos</b>: parcial vale medio punto; los días de descanso no cuentan como posibles, y un hábito cuenta desde su primer registro.</li>'
      + '<li><b>Gasto</b>: en pesos, sin reintegros, sin movimientos entre cuentas, sin ventas de la cartera y sin las cuotas de tarjeta del día 1. Es el mismo cálculo del reporte semanal.</li>'
      + '<li><b>Presupuesto</b>: es mensual. No se inventa un presupuesto semanal: se muestra cuánto del mes ya usaste.</li>'
      + '<li><b>Cruces</b>: necesitan 10 días con cierre y 3 en cada grupo. Muestran qué coincide con qué, no qué causa qué.</li>'
      + '<li><b>Promesas</b>: las marcás vos el domingo siguiente; una sin marcar cuenta como no cumplida. Entran en el índice y en la tasa «Promesas cumplidas».</li>'
      + '<li><b>Objetivos</b>: «esta semana» es el valor de este domingo menos el del domingo anterior; solo se puede reconstruir en estudio y en entrenamientos.</li>'
      + '<li><b>Índice de cumplimiento</b>: promedio simple de las tasas de la semana que tengan datos; cada una pesa lo mismo.</li></ol></div></div>';
    return head + desk + dMobile;
  }

  // El selector de períodos va arriba y, al final, lo que se escribió en el viejo reporte de esa semana (revision-periodo-vista.js).
  const conSelector = (clave, html) => RevisionPeriodo.cabecera('semanal', clave) + html + RevisionPeriodo.semanalTextos(clave);

  // Semana elegida que todavía no terminó (desde «Hechas»): no hay números que revisar, pero lo escrito en Reportes para ella se ve y se edita.
  function enCursoConTexto(hoy, clave) {
    const rg = clave ? R().repRango('semanal', clave) : null, it = S.reportes && S.reportes.items && S.reportes.items['semanal:' + clave];
    return rg && rg.desde <= hoy && rg.hasta > C().rsSemana(hoy).hasta && R().repItemTieneContenido(it) ? rg : null;
  }
  function renderEnCurso(hoy, clave, rg) {
    const dm = f => +f.slice(8) + '/' + +f.slice(5, 7), van = R().repDiasEntre(rg.desde, hoy) + 1;
    return '<div class="cm-ov-head"><div class="cm-ov-eyebrow">Vida · Revisión semanal</div><div class="cm-ov-title">Semana ' + +clave.slice(-2) + ' · lunes ' + dm(rg.desde) + ' al domingo ' + dm(rg.hasta) + '</div></div>'
      + '<div class="rvp"><div class="hx rv" style="--ac:#F5A623"><h4>Esta semana todavía no terminó</h4><p class="ctx">Los números se ven desde el domingo ' + dm(rg.hasta) + '. Lo que escribiste en ella está acá abajo.</p><div class="leds" role="img" aria-label="Van ' + van + ' de 7 días">'
      + [0, 1, 2, 3, 4, 5, 6].map(i => '<i class="' + (i < van ? 'on' : '') + '" style="--i:' + i + '"></i>').join('') + '</div></div></div>';
  }

  let _ov = null;
  function abrir(clave) {
    if (typeof CMOverlay === 'undefined' || !window.CMRevSem || !window.CMReportes) { if (typeof showToast === 'function') showToast('La revisión semanal no está disponible'); return; }
    const hoy = typeof getActiveDate === 'function' ? getActiveDate() : R().repFecha(new Date());
    if (_tmr) guardar();   // al pasar a otra semana, lo que se estaba escribiendo se guarda en la suya
    X = null; _parte = 1; const pedida = typeof clave === 'string' ? clave : '', abierta = enCursoConTexto(hoy, pedida); clave = abierta ? pedida : semanaDe(hoy, pedida).clave;
    const { overlay, body } = CMOverlay.build({ id: 'ov-revision-semana', accent: '#00D4FF', onClose: ov => { if (_tmr) guardar(); RevisionPeriodo.alCerrar(ov); } });
    _ov = overlay; _ovBody = body;
    let html;
    try { html = abierta ? renderEnCurso(hoy, clave, abierta) : render(modelo(hoy, clave)); } catch (e) { console.error('[revision-semanal-vista]', e); X = null; html = '<div class="cm-ov-head"><div class="cm-ov-eyebrow">Vida · Revisión semanal</div><div class="cm-ov-title">Revisión semanal</div></div><p class="rsm-vacio">No se pudo armar la revisión. Probá de nuevo más tarde.</p>'; }
    body.innerHTML = conSelector(clave, html);
    if (!body.dataset.rsmEv) { body.dataset.rsmEv = '1'; eventos(body); }
    enlazar(); RevisionPeriodo.semanalMonta(overlay, body, clave);
    if (!overlay.classList.contains('show')) document.body.appendChild(overlay);   // siempre encima de la ventana desde la que se abrió
    CMOverlay.open(overlay);
    body.scrollTop = 0; RevisionPeriodo.semanalMonta(overlay, body, clave);
  }

  window.RevisionSemanalVista = { abrir, modelo, render, semanas };
  window.abrirRevisionSemanalVista = abrir;
})();
