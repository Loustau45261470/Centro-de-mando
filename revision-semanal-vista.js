'use strict';
// ════════════════════════════════════════════════════════════════════════
// REVISIÓN SEMANAL (informe de gestión) — vista. T3a: Resumen ejecutivo, Indicadores por área, Día por día y Energía y foco.
// Solo LEE datos (no escribe en S). Los cálculos viven en revision-semanal-calc.js (puro) y reusan reportes.js / sueno-stats.js / registros.js / foco.js.
// En escritorio es un informe en secciones; en celular son 3 pestañas (A Números, B Lo aprendido, C Próxima semana: B y C quedan vacías para T3b).
// Entrada: abrirRevisionSemanalVista() (paleta de comandos). El ritual de 4 pasos de revision-semanal.js sigue aparte hasta que T3b lo absorba.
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

  function modelo(hoy) {
    const c = C(), sem = c.rsSemana(hoy), D = armar(sem), deps = crearDeps(D, sem);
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
  function gastoBloque(M) {
    const rep = R(), s = M.sem, D = M.D, deps = M.deps;
    const act = M.dias.map(d => d.gas), antDias = []; for (let i = 0; i < 7; i++) antDias.push(deps.gastoDia(rep.repSumarDias(s.anterior.desde, i)));
    if (act.every(x => x == null)) return null;
    const e = deps.eco({ desde: s.desde, hasta: s.hasta }, { desde: s.anterior.desde, hasta: s.anterior.hasta });
    const cats = (e.gastos.porCategoria || []).filter(c => c.valor || c.anterior).slice(0, 7).map(c => ({ nombre: typeof _qobjCatLabel === 'function' ? _qobjCatLabel(c.categoria) : c.categoria, v: c.valor, a: c.anterior == null ? null : c.anterior }));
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

  // ── Armado ──
  const NUM = { 1: '01', 2: '02', 3: '03', 5: '05' };   // la numeración es la de la maqueta: 04 (Compromisos) y 06 a 08 llegan con T3b
  const sec = (n, titulo, sub, cuerpo) => '<section class="rsm-sec" id="rsm-s' + n + '" data-s="' + n + '"><div class="rsm-sh"><span class="sn">' + NUM[n] + '</span><h3>' + titulo + '</h3><small>' + sub + '</small></div>' + cuerpo + '</section>';
  function render(M) {
    const s = M.sem, G = gastoBloque(M);
    const ahora = new Date(), hh = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
    const head = '<div class="cm-ov-head rsm-head"><div class="cm-ov-eyebrow">VIDA · REVISIÓN SEMANAL</div><div class="cm-ov-title">Semana ' + s.num + ' · ' + DIAS[1] + ' ' + dm(s.desde) + ' al domingo ' + dm(s.hasta) + '</div>'
      + '<div class="rsm-sub">Se compara con la semana ' + s.numAnterior + ' y con el promedio de las semanas ' + s.numPrevias[0] + ' a ' + s.numPrevias[1] + '</div>'
      + '<div class="rsm-pills">' + (s.enCurso ? '<span class="rsm-pill live">Domingo en curso</span>' : '') + '<span class="rsm-pill">Abierta el ' + DIAS[parse(s.hoy).getDay()] + ' ' + dm(s.hoy) + ' · ' + hh + '</span>'
      + '<button type="button" class="rsm-pill btn" data-rsm-ritual>Hacer el cierre de la semana</button></div></div>';
    const dMobile = '<div class="rsm-phone"><div class="rsm-tabs" role="tablist" aria-label="Partes de la revisión">'
      + [['a', 'Números'], ['b', 'Aprendido'], ['c', 'Próxima']].map(([k, l], i) => '<button type="button" role="tab" class="' + (i ? '' : 'on') + '" aria-selected="' + (i ? 'false' : 'true') + '" data-rsm-tab="' + k + '">' + l + '</button>').join('') + '</div>'
      + '<div class="rsm-pane" data-pane="a" role="tabpanel">'
      + '<div class="rsm-card"><div class="rsm-ch">El hallazgo</div><p class="rsm-hall">' + esc(hallazgo(M)) + '</p></div>' + indiceCard(M)
      + '<div class="rsm-card"><div class="rsm-ch">Indicadores<small>vs. semana ' + s.numAnterior + '</small></div>' + listaCelular(M) + '</div>'
      + '<div class="rsm-card"><div class="rsm-ch">Día por día</div>' + gridCelular(M) + '</div>'
      + (G ? '<div class="rsm-card flat"><div class="rsm-ch">Gasto<small>sin cuotas del día 1</small></div>' + graficoGasto(G, s) + tablaCategorias(G, s) + (G.cuotas ? '<p class="rsm-note">Las cuotas de tarjeta del día 1 (' + esc(money(G.cuotas)) + ') no están en estos números.</p>' : '') + '</div>' : '')
      + '</div><div class="rsm-pane" data-pane="b" data-slot="t3b-aprendido" role="tabpanel" hidden></div><div class="rsm-pane" data-pane="c" data-slot="t3b-proxima" role="tabpanel" hidden></div></div>';
    const desk = '<div class="rsm-desk">'
      + '<nav class="rsm-toc" aria-label="Secciones de la revisión">' + [[1, 'Resumen'], [2, 'Indicadores'], [3, 'Día por día'], [5, 'Energía y foco']].map(([n, l]) => '<button type="button" data-rsm-go="' + n + '"><b>' + NUM[n] + '</b>' + l + '</button>').join('') + '</nav>'
      + sec(1, 'Resumen ejecutivo', 'Si leés una sola cosa, que sea esta', '<div class="rsm-exec"><div class="rsm-hallc"><div class="rsm-eb">El hallazgo de la semana</div><h4 class="rsm-hall">' + esc(hallazgo(M)) + '</h4>' + bullets(M) + '</div>' + indiceCard(M) + '</div>')
      + sec(2, 'Indicadores por área', 'Semana · contra la anterior · contra tu promedio de 4 semanas', tablaIndicadores(M)
        + '<div class="rsm-two">' + (G ? '<div class="rsm-card"><div class="rsm-ch">Gasto por día<small>esta semana contra la anterior, en miles de pesos</small></div>' + graficoGasto(G, s)
          + '<div class="rsm-leg"><span><i class="sw c"></i>semana ' + s.num + '</span><span><i class="sw gh"></i>semana ' + s.numAnterior + '</span>' + (s.enCurso ? '<span>Domingo: hasta ahora</span>' : '') + '</div>' + tablaCategorias(G, s)
          + (G.cuotas ? '<p class="rsm-note">Las <b>cuotas de tarjeta del día 1</b> (' + esc(money(G.cuotas)) + ') no están en estos números: son compras de otros meses, no gasto de esta semana.</p>' : '') + '</div>' : '') + repartoCard(M) + '</div>' + presupuestoCard(M))
      + sec(3, 'Día por día', 'Mejor y peor día según el índice del día', tablaDias(M))
      + sec(5, 'Energía y foco', 'Los cruces que ya calcula Foco, con tus días de esta semana encima', energiaFoco(M))
      + '<div class="rsm-slot" data-slot="t3b" hidden></div>'
      + '<div class="rsm-notas"><h4>Notas de cómo se calcula</h4><ol>'
      + '<li><b>Promedio de 4 semanas</b>: las cuatro anteriores a la semana anterior (' + dm(s.previas[0].desde) + ' al ' + dm(s.previas[3].hasta) + '). Si un dato no existía en alguna de ellas, no se promedia y aparece «—».</li>'
      + '<li><b>Domingo en curso</b>: hábitos, metas, DEBO, comida sana, atención y energía del domingo entran cuando cierres el día. Esas tasas van de lunes a sábado en todas las semanas que se comparan. Estudio, gasto, entrenos y sueño ya registrado incluyen el domingo hasta ahora.</li>'
      + '<li><b>Hábitos</b>: parcial vale medio punto; los días de descanso no cuentan como posibles, y un hábito cuenta desde su primer registro.</li>'
      + '<li><b>Gasto</b>: en pesos, sin reintegros, sin movimientos entre cuentas, sin ventas de la cartera y sin las cuotas de tarjeta del día 1. Es el mismo cálculo del reporte semanal.</li>'
      + '<li><b>Presupuesto</b>: es mensual. No se inventa un presupuesto semanal: se muestra cuánto del mes ya usaste.</li>'
      + '<li><b>Cruces</b>: necesitan 10 días con cierre y 3 en cada grupo. Muestran qué coincide con qué, no qué causa qué.</li>'
      + '<li><b>Índice de cumplimiento</b>: promedio simple de las tasas de la semana que tengan datos; cada una pesa lo mismo.</li></ol></div></div>';
    return head + desk + dMobile;
  }

  let _ov = null;
  function abrir() {
    if (typeof CMOverlay === 'undefined' || !window.CMRevSem || !window.CMReportes) { if (typeof showToast === 'function') showToast('La revisión semanal no está disponible'); return; }
    const hoy = typeof getActiveDate === 'function' ? getActiveDate() : R().repFecha(new Date());
    const { overlay, body } = CMOverlay.build({ id: 'ov-revision-semana', accent: '#00D4FF' });
    _ov = overlay;
    let html;
    try { html = render(modelo(hoy)); } catch (e) { console.error('[revision-semanal-vista]', e); html = '<div class="cm-ov-head"><div class="cm-ov-eyebrow">VIDA · REVISIÓN SEMANAL</div><div class="cm-ov-title">Revisión semanal</div></div><p class="rsm-vacio">No se pudo armar la revisión. Probá de nuevo más tarde.</p>'; }
    body.innerHTML = html;
    body.querySelectorAll('[data-rsm-tab]').forEach(b => b.addEventListener('click', () => {
      body.querySelectorAll('[data-rsm-tab]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
      body.querySelectorAll('.rsm-pane').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.rsmTab; });
    }));
    body.querySelectorAll('[data-rsm-go]').forEach(b => b.addEventListener('click', () => { const t = body.querySelector('#rsm-s' + b.dataset.rsmGo); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    const rit = body.querySelector('[data-rsm-ritual]');
    if (rit) rit.addEventListener('click', () => { if (typeof abrirRevisionSemanal === 'function') abrirRevisionSemanal(); });
    CMOverlay.open(overlay);
    body.scrollTop = 0;
  }

  window.RevisionSemanalVista = { abrir, modelo, render };
  window.abrirRevisionSemanalVista = abrir;
})();
