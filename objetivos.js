// ════════════════════════════════════════════════════════
// QUARTERLY OBJECTIVES
// ════════════════════════════════════════════════════════
const QOBJ_TAB_CATS = {
  vida:         ['Vida'],
  finanzas:     ['Economía'],
  conocimiento: ['Facultad', 'Conocimiento'],
  salud:        ['Entrenamiento'],
  ia:           ['IA']
};

const _MONTH_SHORT = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

// categoría de objetivo → tab/sección (inverso de QOBJ_TAB_CATS)
const QOBJ_CAT_TO_TAB = {};
Object.entries(QOBJ_TAB_CATS).forEach(([tab, cats]) => cats.forEach(c => QOBJ_CAT_TO_TAB[c] = tab));

// Categorías de transacciones disponibles para enlazar (gasto/presupuesto)
function _qobjTxnCats() {
  if (typeof ensureTxnCategories === 'function') ensureTxnCategories();
  return Object.entries(S.txnCategories || {});
}
function _qobjCatLabel(id) {
  if (typeof ensureTxnCategories === 'function') ensureTxnCategories();
  const c = (S.txnCategories || {})[id];
  return c ? `${c.icon || ''} ${c.label}`.trim() : id;
}

// ── Enlace de objetivos con hábitos / abogacía / finanzas ────────
// o.link = null
//   | {type:'habit', section, habitId}
//   | {type:'law', subjects:[{yearId,subId}]}
//   | {type:'finance', metric:'patrimonio'|'cuenta'|'gasto'|'ingreso'|'presupuesto'|'gasto_total'|'superavit', accountId?, category?, target?, modo?:'total'|'promedio'}
//   | {type:'sleep', metric:'wake_in', desde:'HH:MM', hasta:'HH:MM', target:%} | {type:'sleep', metric:'bed_before', hora:'HH:MM', target:%} | {type:'sleep', metric:'hours_min', horas:n, target:%}
//   | {type:'gym', metric:'sesiones', target:n} | {type:'estudio', metric:'horas', target:n}
// Se calcula sobre un período: id de trimestre ('t4-2026'), de mes ('2026-11') o personalizado ('p-…', sin fechas → últimos 90 días).
function _periodDateRange(periodId) {
  const months = _periodMonths(periodId);
  if (!months.length) return null;
  const [lyr, lmn] = months[months.length - 1].split('-');
  const lastDay = new Date(parseInt(lyr), parseInt(lmn), 0).getDate();
  return [months[0] + '-01', `${months[months.length - 1]}-${String(lastDay).padStart(2, '0')}`];
}

// Alta de un objetivo (ALTA-1): el objetivo cuenta desde que se creó, lo anterior no (como un día de descanso). `creado` ('YYYY-MM-DD') lo guardan al crearse los trimestrales, mensuales y anuales
// nuevos; las metas anuales además la llevan en el id (_annNewId = prefijo + ms en base36 + 4 caracteres, se lee como el uid() de los hábitos: entre 2020 y mañana). Sin alta legible → null
// (se mide desde el inicio del período, sin cambios).
function _qobjAltaDe(o) {
  if (!o) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(o.creado || ''))) return o.creado;
  const m = /^[a-z]([0-9a-z]{8})[0-9a-z]{4}$/.exec(String(o.id == null ? '' : o.id));
  const ms = m ? parseInt(m[1], 36) : 0;
  if (!(ms >= 1577836800000 && ms <= Date.now() + 864e5)) return null;
  const d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// Inicio efectivo = el más tardío entre el inicio del período y el alta del objetivo. Un alta posterior al fin del período (objetivo cargado a posteriori) no recorta nada.
function _qobjAltaEn(alta, desde, hasta) { return alta && alta > desde && alta <= hasta ? alta : desde; }

// Rango {desde,hasta,fin} de un período; `fin` = hasta recortado a hoy. Período sin fechas (p-…) → últimos 90 días. Con `alta`, `desde` es el inicio efectivo (ALTA-1).
function _qobjRange(periodId, alta) {
  const today = getActiveDate();
  let r = _periodDateRange(periodId);
  if (!r) { const d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() - 89); r = [d.toISOString().slice(0, 10), today]; }
  return { desde: _qobjAltaEn(alta, r[0], r[1]), hasta: r[1], fin: r[1] < today ? r[1] : today };
}
function _qobjDays(rg) {
  const out = [];
  for (let d = new Date(rg.desde + 'T00:00:00'); d.toISOString().slice(0, 10) <= rg.fin; d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}
// Objetivos de PORCENTAJE (hábito con meta, sueño): se muestra «79% · meta 60%», la barra va al % real y una marca señala la meta.
// El % se calcula sobre los días que ya pasaron; el estado solo compara contra la meta (no marca nada hecho antes de que cierre el período).
function _qobjPeriodClosed(periodId) { const r = _periodDateRange(periodId); return !!(r && r[1] < getActiveDate()); }
function _qobjMetaDeTexto(text) { const m = /(\d{1,3})\s*%/.exec(text || ''); const n = m ? +m[1] : 0; return n >= 1 && n <= 100 ? n : 0; }
function _qobjPctResult(que, val, meta, periodId, extra) {
  const r = { kind: 'pct', val, meta: meta || 0, pct: Math.min(100, Math.max(0, val)), ...extra };
  if (!meta) { r.label = `${que} · ${val}% de los días`; return r; }
  const ok = val >= meta;
  r.estado = _qobjPeriodClosed(periodId) ? (ok ? 'Cumplida' : 'No se cumplió') : (ok ? 'En camino' : 'Por debajo');
  r.ok = ok;
  r.label = `${que} · ${val}% · meta ${meta}%`;
  return r;
}
function _qobjCountPct(value, target) { return target ? Math.min(100, Math.max(0, Math.round(value / target * 100))) : 0; }

function _sleepLinkProgress(link, periodId, alta) {
  const C = window.CMSueno;
  if (!C) return null;
  const rg = _qobjRange(periodId, alta), rango = { desde: rg.desde, hasta: rg.fin };
  const D = _qobjDays(rg).length;
  const log = S.sleepLog || {};
  const ns = C.noches(log, rango);
  const target = +link.target || 0;
  let pctReg, reg, que;
  if (link.metric === 'wake_in') {
    reg = ns.filter(n => n.wake != null).length; pctReg = C.pctDiasLevantarEnFranja(log, rango, link.desde, link.hasta);
    que = `😴 Levantarte ${link.desde}–${link.hasta}`;
  } else if (link.metric === 'bed_before') {
    reg = ns.filter(n => n.bed != null).length; pctReg = C.pctNochesAcostarseAntes(log, rango, link.hora);
    que = `😴 Acostarte antes de las ${link.hora}`;
  } else if (link.metric === 'hours_min') {
    reg = ns.filter(n => n.horas != null).length; pctReg = C.pctNochesHorasMin(log, rango, link.horas);
    que = `😴 Dormir ${link.horas} h o más`;
  } else return null;
  const ok = pctReg == null ? 0 : Math.round(pctReg * reg / 100);   // días que cumplen; un día sin registro cuenta como no cumplido
  const val = D ? Math.round(ok / D * 100) : 0;
  return _qobjPctResult(que, val, target, periodId, { reg, D });
}

function _gymLinkProgress(link, periodId, alta) {
  const rg = _qobjRange(periodId, alta);
  let n = 0;
  Object.values(S.routineLog || {}).forEach(arr => (Array.isArray(arr) ? arr : []).forEach(e => { if (e && e.date >= rg.desde && e.date <= rg.fin) n++; }));
  const target = +link.target || 0;
  return { label: `🏋 Entrenamientos · ${n}/${target} sesiones`, pct: _qobjCountPct(n, target), ritmo: target > 0 ? { v: n, t: target, u: 'sesión', up: 'sesiones' } : null };
}

function _estudioLinkProgress(link, periodId, alta) {
  const rg = _qobjRange(periodId, alta);
  const min = (S.pomodoroHistory || []).reduce((a, e) => (e && e.date >= rg.desde && e.date <= rg.fin) ? a + (+e.minutes || 0) : a, 0);
  const h = Math.round(min / 6) / 10, target = +link.target || 0;
  return { label: `📚 Estudio · ${h}/${target} h`, pct: _qobjCountPct(h, target), ritmo: target > 0 ? { v: h, t: target, u: 'h', up: 'h' } : null };
}

function _habitLinkProgress(link, text) {
  const habit = (S.habitTrackers?.[link.section] || []).find(h => h.id === link.habitId);
  if (!habit) return null;
  const days = habitDiasEf(habit);   // lo anterior al inicio del hábito (alta del id o primer registro) es descanso, igual que en su calendario (ALTA-1)
  const today = getActiveDate();
  const range = _periodDateRange(link.periodId);
  let start = range ? _qobjAltaEn(link.alta, range[0], range[1]) : (habitInicio(habit) || today);   // el más tardío entre el período y el alta del objetivo
  if (!range && link.alta && link.alta > start) start = link.alta;
  let end = (range && range[1] < today) ? range[1] : today;
  // Misma regla que el calendario del hábito: parcial = medio día, descanso no cuenta, y hoy solo cuenta si ya tiene registro.
  let done = 0, total = 0;
  for (let d = new Date(start + 'T00:00:00'); d <= new Date(end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
    const ds = d.toISOString().slice(0, 10);
    const v = days[ds];
    if (ds === today && !v) continue;
    if (v === 'done' || v === 'studied') { done++; total++; }
    else if (v === 'partial') { done += 0.5; total++; }
    else if (v !== 'rest') total++;
  }
  const meta = (+link.target > 0 ? Math.min(100, Math.round(+link.target)) : 0) || _qobjMetaDeTexto(text);
  if (!total) return { kind: 'pct', val: 0, meta, pct: 0, done, total, sinDias: true, label: `${habit.emoji || '📌'} ${habit.name} · sin días para medir todavía${meta ? ' · meta ' + meta + '%' : ''}` };   // ningún día habilitado: no hay % (nunca un 0% inventado), ni estado, ni «por debajo»
  return _qobjPctResult(`${habit.emoji || '📌'} ${habit.name}`, total ? Math.round(done / total * 100) : 0, meta, link.periodId, { done, total });
}

function _lawLinkProgress(link, periodId, alta) {
  // Meta anual «aprobar N materias»: cuenta los finales aprobados CON fecha dentro del período (los viejos sin fecha no se pueden atribuir).
  if (link.modo === 'aprobadas') {
    const rg = _qobjRange(periodId, alta), target = +link.target || 0;
    let n = 0;
    (S.lawProgress?.years || []).forEach(y => (y.subjects || []).forEach(sb => { if (sb.done && sb.doneAt && sb.doneAt >= rg.desde && sb.doneAt <= rg.fin) n++; }));
    return { label: `⚖ ${n}/${target} materias aprobadas`, pct: _qobjCountPct(n, target), cnt: { v: n, t: target, u: 'materia', up: 'materias' }, ritmo: target > 0 ? { v: n, t: target, u: 'materia', up: 'materias' } : null };
  }
  const years = S.lawProgress?.years || [];
  // Meta anual con materias ELEGIDAS de la carrera (link.modo 'elegidas', ids): aprobadas entre las elegidas / elegidas.
  // Período anual: las aprobadas hasta el fin del año (sin fecha = ya estaba aprobada). Trimestre (Mapa del año): las aprobadas con fecha dentro del trimestre.
  if (link.modo === 'elegidas') {
    const rg = _qobjRange(periodId, alta), anual = /^y-/.test(String(periodId));
    const vivas = (link.subjects || []).map(s => { const y = years.find(y => y.id === s.yearId); return y && (y.subjects || []).find(x => x.id === s.subId); }).filter(Boolean);
    const n = vivas.filter(sb => sb.done && (anual ? (!sb.doneAt || sb.doneAt <= rg.hasta) : (sb.doneAt && sb.doneAt >= rg.desde && sb.doneAt <= rg.fin))).length, t = vivas.length;
    return { label: `⚖ ${n}/${t} materias aprobadas`, pct: _qobjCountPct(n, t), cnt: { v: n, t, u: 'materia', up: 'materias' }, ritmo: t > 0 ? { v: n, t, u: 'materia', up: 'materias' } : null, elegidas: true };
  }
  const subs = link.subjects || [];
  const done = subs.filter(s => {
    const y = years.find(y => y.id === s.yearId);
    const sub = y && y.subjects.find(x => x.id === s.subId);
    return sub && sub.done;
  }).length;
  return { label: `⚖ ${done}/${subs.length} finales`, pct: subs.length ? Math.round(done / subs.length * 100) : 0 };
}

function _financeLinkProgress(link, periodId, alta) {
  if (link.metric === 'patrimonio') {
    const current = calcNetWorth();
    const target = +link.target || 0;
    const pct = target ? Math.round(current / target * 100) : 0;
    return { label: `💰 Patrimonio · ${fmtMoney(current,'ARS')}/${fmtMoney(target,'ARS')}`, pct: Math.min(100, pct) };
  }
  if (link.metric === 'cuenta') {
    const acc = (S.accounts || []).find(a => a.id === link.accountId);
    if (!acc) return null;
    const target = +link.target || 0;
    const pct = target ? Math.round(acc.balance / target * 100) : 0;
    return { label: `${acc.icon||'🏦'} ${acc.name} · ${fmtMoney(acc.balance,acc.currency)}/${fmtMoney(target,acc.currency)}`, pct: Math.min(100, pct) };
  }
  const range0 = _periodDateRange(periodId), range = range0 && [_qobjAltaEn(alta, range0[0], range0[1]), range0[1]];   // plata: solo lo ocurrido desde el alta del objetivo (ALTA-1)
  const inRange = t => !range || (t.date >= range[0] && t.date <= range[1]);
  // Reintegros (reintegros.js): nunca son ingreso; restan del gasto de su compra, en su categoría y mes. Devuelve lo que hay que restar.
  const reint = pred => {
    if (!window.CMReintegros) return 0;
    const vivas = new Set((S.transactions || []).map(t => t && t.id));
    return CMReintegros.partes(S).filter(p => vivas.has(p.txnId) && pred(p)).reduce((s, p) => s + p.cents, 0) / 100;
  };
  if (link.metric === 'gasto') {
    const spent = Math.round(((S.transactions || [])
      .filter(t => t.type === 'expense' && t.category === link.category && t.currency === 'ARS' && inRange(t))
      .reduce((s, t) => s + (+t.amount || 0), 0) - reint(p => p.category === link.category && inRange(p))) * 100) / 100;
    const target = +link.target || 0;
    const pct = target ? Math.round(spent / target * 100) : 0;
    return { label: `${_qobjCatLabel(link.category)} · ${fmtMoney(spent,'ARS')}/${fmtMoney(target,'ARS')} tope`, pct: Math.min(100, pct), exceeded: pct > 100 };
  }
  if (link.metric === 'gasto_total' || link.metric === 'superavit') {
    // Ingreso sin reintegros; gasto neto de reintegros.
    const sum = type => Math.round(((S.transactions || []).filter(t => t.type === type && !t.refundOf && t.currency === 'ARS' && inRange(t)).reduce((s, t) => s + (+t.amount || 0), 0)
      - (type === 'expense' ? reint(inRange) : 0)) * 100) / 100;
    const target = +link.target || 0;
    if (link.metric === 'gasto_total') {
      const spent = sum('expense'), pct = target ? Math.round(spent / target * 100) : 0;
      return { label: `🔴 Gasto total · ${fmtMoney(spent,'ARS')}/${fmtMoney(target,'ARS')} tope`, pct: Math.min(100, pct), exceeded: pct > 100 };
    }
    const neto = sum('income') - sum('expense');
    const meses = _periodMonths(periodId).filter(m => m + '-01' <= getActiveDate()).length || 1;
    const prom = link.modo === 'promedio' && meses > 1;
    const val = prom ? Math.round(neto / meses) : neto;
    return { label: `📈 Superávit${prom ? ' promedio por mes' : ''} · ${fmtMoney(val,'ARS')}/${fmtMoney(target,'ARS')}`, pct: target > 0 ? Math.min(100, Math.max(0, Math.round(val / target * 100))) : 0, ritmo: target > 0 && !prom ? { v: val, t: target, money: true } : null };
  }
  if (link.metric === 'ingreso') {
    const total = (S.transactions || [])
      .filter(t => t.type === 'income' && !t.refundOf && t.currency === 'ARS' && inRange(t))
      .reduce((s, t) => s + (+t.amount || 0), 0);
    const target = +link.target || 0;
    const pct = target ? Math.round(total / target * 100) : 0;
    return { label: `💚 Ingresos · ${fmtMoney(total,'ARS')}/${fmtMoney(target,'ARS')}`, pct: Math.min(100, pct), ritmo: target > 0 ? { v: total, t: target, money: true } : null };
  }
  if (link.metric === 'presupuesto') {
    const months = _periodMonths(periodId);
    const monthKeys = months.length ? months : [_curMonthKey()];
    let budgeted = 0;
    monthKeys.forEach(mk => {
      const b = (S.budgets || {})[mk];
      if (!b) return;
      (b.fixed || []).forEach(it => { if (it.category === link.category) budgeted += _budgetItemTotal(it); });
      (b.reserved || []).forEach(it => { if (it.category === link.category) budgeted += (+it.amount || 0); });
      (b.seasonal || []).forEach(it => { if (it.category === link.category) budgeted += (+it.amount || 0); });
    });
    const real = Math.round(((S.transactions || [])
      .filter(t => t.type === 'expense' && t.category === link.category && t.currency === 'ARS' && monthKeys.includes((t.date || '').slice(0,7)))
      .reduce((s, t) => s + (+t.amount || 0), 0) - reint(p => p.category === link.category && monthKeys.includes(p.month))) * 100) / 100;
    const pct = budgeted ? Math.round(real / budgeted * 100) : 0;
    return { label: `${_qobjCatLabel(link.category)} · ${fmtMoney(real,'ARS')}/${fmtMoney(budgeted,'ARS')} presup.`, pct: Math.min(100, pct), exceeded: pct > 100 };
  }
  return null;
}

// `alta` (opcional, 'YYYY-MM-DD' = _qobjAltaDe del objetivo): el objetivo cuenta desde ahí (ALTA-1).
function qobjLinkProgress(periodId, link, text, alta) {
  if (!link) return null;
  if (link.type === 'habit')   return _habitLinkProgress({ ...link, periodId, alta }, text);
  if (link.type === 'law')     return _lawLinkProgress(link, periodId, alta);
  if (link.type === 'finance') return _financeLinkProgress(link, periodId, alta);
  if (link.type === 'sleep')   return _sleepLinkProgress(link, periodId, alta);
  if (link.type === 'gym')     return _gymLinkProgress(link, periodId, alta);
  if (link.type === 'estudio') return _estudioLinkProgress(link, periodId, alta);
  return null;
}

// ── Marca de ritmo (J8) ──────────────────────────────────────────────────────────────────────────
// Solo trimestres calendario (t4-2026): el período tiene fechas reales de inicio y fin. Hoy cuenta como día pasado (igual que _qobjRange:
// las sesiones/horas de hoy ya suman). Fuera del período (futuro o ya cerrado) no hay marca. Se supone un ritmo parejo todo el trimestre.
// Con `alta` el ritmo se mide desde el inicio efectivo (el alta del objetivo, si cayó dentro del período) hasta el fin del período (ALTA-1).
function _qobjDiasPeriodo(periodId, alta) {
  const r = /^(t[1-4]|y)-\d{4}$/.test(String(periodId)) ? _periodDateRange(periodId) : null;
  if (!r) return null;
  const hoy = getActiveDate(), ini = _qobjAltaEn(alta, r[0], r[1]);
  if (hoy < ini || hoy > r[1]) return null;
  const ms = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return { pasados: Math.round((ms(hoy) - ms(ini)) / 864e5) + 1, total: Math.round((ms(r[1]) - ms(ini)) / 864e5) + 1 };
}
// Solo los objetivos que se cuentan hacia una meta dentro del período (sesiones, horas, ingresos, superávit total). Los de %, patrimonio, cuentas,
// topes de gasto y finales no llevan marca: no suben parejo con los días o no se pueden atribuir al período.
function _qobjRitmoDe(periodId, p, alta) {
  const d = p && p.ritmo ? _qobjDiasPeriodo(periodId, alta) : null;
  if (!d || !(p.ritmo.t > 0)) return null;
  const { v, t, money, u, up } = p.ritmo, f = d.pasados / d.total, esperado = f * t, dif = esperado - v;
  const atras = money ? dif >= 1000 : dif >= 1;
  const falta = !atras ? 0 : money ? Math.ceil(dif / 1000) * 1000 : Math.max(1, Math.round(dif));
  const num = n => (Math.round(n * 10) / 10).toLocaleString('es-AR');
  const uni = money ? '' : u === 'h' ? ' h' : ' ' + up;
  const txt = !atras ? 'Vas al día'
    : 'Atrás de la marca · para ponerte al día: ' + (money ? fmtMoney(falta, 'ARS') : falta + (u === 'h' ? ' h' : ' ' + (falta === 1 ? u : up)));
  return {
    f, atras, falta, txt, vPct: Math.max(0, Math.min(100, v / t * 100)),
    title: 'A esta altura del ' + (String(periodId).charAt(0) === 'y' ? 'año' : 'trimestre') + ' te tocaría ir en ' + (money ? fmtMoney(Math.round(esperado), 'ARS') + ' de ' + fmtMoney(t, 'ARS') : num(esperado) + ' de ' + num(t) + uni)
  };
}
function qobjRitmoCabeceraHTML(periodId, objs) {
  const d = _qobjDiasPeriodo(periodId);
  if (!d || !objs.some(o => _qobjRitmoDe(periodId, qobjLinkProgress(periodId, o.link, o.text, _qobjAltaDe(o)), _qobjAltaDe(o)))) return '';
  return `<div class="qobj-ritmo-sub">Pasaron <b>${d.pasados} de ${d.total} días</b> · La marca blanca = hoy · Se supone un ritmo parejo</div>`;
}

function qobjLinkHTML(periodId, link, text, conRitmo, alta) {
  const p = qobjLinkProgress(periodId, link, text, alta);
  if (!p) return '';
  const rt = conRitmo ? _qobjRitmoDe(periodId, p, alta) : null;
  if (rt) {
    const gap = rt.atras ? `<span class="qobj-gap" style="--g0:${rt.vPct}%;--g1:${rt.f * 100}%"></span>` : '';
    return `<div class="qobj-link-progress qobj-con-ritmo${p.exceeded?' led-low':''}">
    <span class="qobj-link-label">${escHtml(p.label)}</span>
    <div class="qobj-link-bar-wrap"><div class="qobj-link-bar${p.exceeded?' exceeded':''}" style="width:${p.pct}%"></div>${gap}<span class="qobj-ritmo" style="left:${rt.f * 100}%" title="${rt.title}"></span></div>
    <span class="qobj-ritmo-txt ${rt.atras ? 'atras' : 'ok'}">${rt.txt}</span>
  </div>`;
  }
  if (p.kind === 'pct') {
    const marca = p.meta ? `<span class="qobj-link-meta" style="left:${p.meta}%"></span>` : '';
    const est = p.estado ? `<span class="qobj-link-estado ${p.ok ? 'ok' : 'low'}">${p.estado}</span>` : '';
    // HUD #5: color de la barra LED según val/meta (rojo muy debajo, naranja, ámbar cerca, color de sección en meta/superada)
    const r = p.meta ? p.val / p.meta : 1, tier = p.sinDias ? 'near' : r >= 1 ? 'ok' : r >= .8 ? 'near' : r >= .5 ? 'mid' : 'low';
    return `<div class="qobj-link-progress led-${tier}" title="Es el % de los días que ya pasaron">
    <span class="qobj-link-label">${escHtml(p.label)}</span>
    <div class="qobj-link-bar-wrap">${marca}<div class="qobj-link-bar" style="width:${p.pct}%"></div></div>${est}
  </div>`;
  }
  return `<div class="qobj-link-progress${p.exceeded?' led-low':''}">
    <span class="qobj-link-label">${escHtml(p.label)}</span>
    <div class="qobj-link-bar-wrap"><div class="qobj-link-bar${p.exceeded?' exceeded':''}" style="width:${p.pct}%"></div></div>
  </div>`;
}

// Al cerrar el período (mes o trimestre), una sola vez: un objetivo de % con meta queda hecho si se cumplió. Si ya estaba marcado o lo desmarcás a mano, se respeta.
function qobjAutoCerrar() {
  let changed = false;
  const evalIt = (it, periodId, hasta) => {
    if (!it || !it.link || it.autoEval || (it.link.type !== 'habit' && it.link.type !== 'sleep') || !_qobjPeriodClosed(periodId)) return;
    const p = qobjLinkProgress(periodId, it.link, it.text, _qobjAltaDe(it));
    if (!p || p.kind !== 'pct' || !p.meta || p.sinDias) return;
    it.autoEval = true; changed = true;
    if (p.ok && !it.done) { it.done = true; if (periodId.charAt(0) === 't') it.doneAt = hasta; }
  };
  try {
    Object.values(S.monthlyGoals || {}).forEach(sec => Object.entries(sec || {}).forEach(([mk, arr]) => {
      if (!/^\d{4}-\d{2}$/.test(mk)) return;
      (arr || []).forEach(g => evalIt(g, mk, (_periodDateRange(mk) || [])[1]));
    }));
    ((S.quarterlyObjectives || {}).periods || []).forEach(per => (per.objectives || []).forEach(o => evalIt(o, per.id, (_periodDateRange(per.id) || [])[1])));
  } catch (e) {}
  if (changed) saveState();
}

// ── Selector de enlace (un solo selector "Enlazar a" para todas las pestañas y para metas mensuales) ──
// El prefijo 'mgoal…' identifica al modal de metas mensuales (período = mes).
const QOBJ_KIND_LABEL = { habit: 'Hábito', law: 'Materias', sleep: 'Sueño', gym: 'Entrenamiento', estudio: 'Estudio', finance: 'Finanzas' };
// Todos los tipos están en todas las pestañas; el orden pone primero los más naturales de cada una.
const QOBJ_KIND_ORDER = {
  vida:         ['habit', 'sleep', 'gym', 'estudio', 'finance', 'law'],
  salud:        ['habit', 'gym', 'sleep', 'estudio', 'finance', 'law'],
  finanzas:     ['finance', 'habit', 'sleep', 'gym', 'estudio', 'law'],
  conocimiento: ['law', 'habit', 'estudio', 'sleep', 'gym', 'finance'],
  ia:           ['habit', 'estudio', 'sleep', 'gym', 'finance', 'law']
};
const _qobjPer = idPrefix => idPrefix.indexOf('mgoal') === 0 ? 'mes' : idPrefix.indexOf('agoal') === 0 ? 'año' : 'trimestre';

// Select de hábitos de una sección
// Meta anual · mínimo de un hábito: «% de los días» (habilitados) o «veces por semana».
function _agoalHabitMinHTML(p, link) {
  const l = link && link.type === 'habit' ? link : null, sem = !!(l && l.metric === 'semana');
  return `<select class="inp" id="${p}-habit-modo" style="width:100%;margin-top:8px" onchange="_agoalHabitModo('${p}')" aria-label="Cómo se mide el hábito">
    <option value="dias" ${sem ? '' : 'selected'}>% de los días habilitados</option><option value="semana" ${sem ? 'selected' : ''}>Veces por semana</option></select>
  <div class="qobj-link-row" style="margin-top:8px"><span>Mínimo</span><input class="inp" type="number" min="1" max="${sem ? 7 : 100}" step="${sem ? 0.5 : 1}" id="${p}-habit-target" placeholder="${sem ? 'veces' : '%'}" value="${(l && l.target) || ''}"><span id="${p}-habit-unidad">${sem ? 'veces por semana' : '% de los días (vacío: 100)'}</span></div>`;
}
function _agoalHabitModo(p) {
  const sem = document.getElementById(p + '-habit-modo').value === 'semana', t = document.getElementById(p + '-habit-target');
  t.max = sem ? 7 : 100; t.step = sem ? 0.5 : 1; t.placeholder = sem ? 'veces' : '%';
  document.getElementById(p + '-habit-unidad').textContent = sem ? 'veces por semana' : '% de los días (vacío: 100)';
}
function _qobjHabitSelectHTML(idPrefix, section, link) {
  const sec = (link && link.type === 'habit' && link.section) || section;
  const habits = _getHabits(sec);
  const curId = (link && link.type === 'habit') ? link.habitId : '';
  return `<select class="inp" id="${idPrefix}-habit" data-section="${sec}" style="width:100%">
    <option value="">Elegí un hábito</option>
    ${habits.map(h => `<option value="${h.id}" ${h.id===curId?'selected':''}>${h.emoji||'📌'} ${escHtml(h.name)}</option>`).join('')}
  </select>
  ${idPrefix.indexOf('agoal') === 0 ? _agoalHabitMinHTML(idPrefix, link) : `<div class="qobj-link-row" style="margin-top:8px"><span>Meta</span><input class="inp" type="number" min="1" max="100" id="${idPrefix}-habit-target" placeholder="%" value="${(link && link.type === 'habit' && link.target) || ''}"><span>% de los días (opcional)</span></div>`}`;
}

// Sub-campos según la métrica financiera elegida (cuenta/categoría/monto meta o tope)
function qobjFinanceSubFieldsHTML(idPrefix, metric, link) {
  const accounts = (S.accounts || []).filter(a => acctVisible(a) || a.id === (link && link.accountId));
  const cats = _qobjTxnCats();
  const curAccount = (link && link.accountId) || '';
  const curCat = (link && link.category) || '';
  const curTarget = (link && link.target != null) ? link.target : '';
  const per = _qobjPer(idPrefix);
  if (metric === 'cuenta') {
    return `<select class="inp" id="${idPrefix}-fin-acc" style="width:100%;margin-bottom:8px">
      ${accounts.map(a => `<option value="${a.id}" ${a.id===curAccount?'selected':''}>${a.icon||'🏦'} ${escHtml(a.name)}</option>`).join('')}
    </select>
    <input class="inp" type="number" id="${idPrefix}-fin-target" placeholder="Monto meta" value="${curTarget}" style="width:100%">`;
  }
  if (metric === 'gasto') {
    return `<select class="inp" id="${idPrefix}-fin-cat" style="width:100%;margin-bottom:8px">
      ${cats.map(([id,c]) => `<option value="${id}" ${id===curCat?'selected':''}>${c.icon||''} ${c.label}</option>`).join('')}
    </select>
    <input class="inp" type="number" id="${idPrefix}-fin-target" placeholder="Monto tope del ${per}" value="${curTarget}" style="width:100%">`;
  }
  if (metric === 'presupuesto') {
    return `<select class="inp" id="${idPrefix}-fin-cat" style="width:100%">
      ${cats.map(([id,c]) => `<option value="${id}" ${id===curCat?'selected':''}>${c.icon||''} ${c.label}</option>`).join('')}
    </select>`;
  }
  if (metric === 'gasto_total') {
    return `<input class="inp" type="number" id="${idPrefix}-fin-target" placeholder="Tope de gasto total del ${per}" value="${curTarget}" style="width:100%">`;
  }
  if (metric === 'superavit') {
    const modo = (link && link.modo) || 'total';
    const sel = per !== 'trimestre' ? '' : `<select class="inp" id="${idPrefix}-fin-modo" style="width:100%;margin-bottom:8px">
      <option value="total" ${modo==='total'?'selected':''}>Total del trimestre</option>
      <option value="promedio" ${modo==='promedio'?'selected':''}>Promedio por mes</option>
    </select>`;
    return `${sel}<input class="inp" type="number" id="${idPrefix}-fin-target" placeholder="Superávit meta" value="${curTarget}" style="width:100%">`;
  }
  if (metric === 'patrimonio' || metric === 'ingreso') {
    return `<input class="inp" type="number" id="${idPrefix}-fin-target" placeholder="Monto meta" value="${curTarget}" style="width:100%">`;
  }
  return '';
}

function _qobjFinMetricChange(idPrefix) {
  const metric = document.getElementById(`${idPrefix}-fin-metric`).value;
  document.getElementById(`${idPrefix}-fin-sub`).innerHTML = qobjFinanceSubFieldsHTML(idPrefix, metric, null);
}

// Select de métrica + sus sub-campos (usado dentro del picker de finanzas)
function qobjFinanceMetricHTML(idPrefix, link) {
  const metric = (link && link.type === 'finance') ? link.metric : '';
  const per = _qobjPer(idPrefix);
  const opt = (v, lbl) => `<option value="${v}" ${metric===v?'selected':''}>${lbl}</option>`;
  return `<select class="inp" id="${idPrefix}-fin-metric" style="width:100%;margin-bottom:8px" onchange="_qobjFinMetricChange('${idPrefix}')">
    <option value="">Elegí una métrica</option>
    ${opt('patrimonio','💰 Patrimonio total')}
    ${opt('cuenta','🏦 Una cuenta')}
    ${opt('gasto_total','🔴 Gasto total (tope, todas las categorías)')}
    ${opt('superavit','📈 Superávit (ingresos − gastos)')}
    ${opt('gasto','🔴 Gasto por categoría (tope)')}
    ${opt('ingreso','💚 Ingresos del ' + per)}
    ${opt('presupuesto','📋 Presupuesto de una categoría')}
  </select>
  <div id="${idPrefix}-fin-sub">${qobjFinanceSubFieldsHTML(idPrefix, metric, link)}</div>`;
}

// Sueño: tres métricas, cada una con su % de días meta
function qobjSleepFieldsHTML(p, metric, l) {
  const v = (k, d) => (l && l.metric === metric && l[k] != null) ? l[k] : d;
  let f = '';
  if (metric === 'wake_in') f = `<div class="qobj-link-row"><span>Entre</span><input class="inp" type="time" id="${p}-sl-desde" value="${v('desde','07:00')}"><span>y</span><input class="inp" type="time" id="${p}-sl-hasta" value="${v('hasta','07:30')}"></div>`;
  else if (metric === 'bed_before') f = `<div class="qobj-link-row"><span>Antes de las</span><input class="inp" type="time" id="${p}-sl-hora" value="${v('hora','23:30')}"></div>`;
  else f = `<div class="qobj-link-row"><span>Al menos</span><input class="inp" type="number" min="1" max="14" step="0.5" id="${p}-sl-horas" value="${v('horas',8)}"><span>horas</span></div>`;
  return f + `<div class="qobj-link-row"><span>En el</span><input class="inp" type="number" min="1" max="100" id="${p}-sl-target" value="${(l && l.target) || 80}"><span>% de los días</span></div>`;
}
function qobjSleepSubHTML(p, link) {
  const l = (link && link.type === 'sleep') ? link : null;
  const m = l ? l.metric : 'wake_in';
  const opt = (v, t) => `<option value="${v}" ${m===v?'selected':''}>${t}</option>`;
  return `<select class="inp" id="${p}-sl-metric" style="width:100%;margin-bottom:8px" onchange="_qobjSleepMetricChange('${p}')">
    ${opt('wake_in','Levantarme en una franja horaria')}${opt('bed_before','Acostarme antes de una hora')}${opt('hours_min','Dormir un mínimo de horas')}
  </select>
  <div id="${p}-sl-sub">${qobjSleepFieldsHTML(p, m, l)}</div>`;
}
function _qobjSleepMetricChange(p) {
  document.getElementById(`${p}-sl-sub`).innerHTML = qobjSleepFieldsHTML(p, document.getElementById(`${p}-sl-metric`).value, null);
}

// Sub-HTML según el tipo de enlace elegido
function qobjKindSubHTML(p, tab, kind, link) {
  const l = (link && link.type === kind) ? link : null;
  if (kind === 'habit') return _qobjHabitSelectHTML(p, tab, l);
  if (kind === 'finance') return qobjFinanceMetricHTML(p, l);
  if (kind === 'sleep') return qobjSleepSubHTML(p, l);
  if (kind === 'law' && p.indexOf('agoal') === 0 && !(l && l.modo === 'aprobadas')) return _agoalLawListHTML(p, l);
  if (kind === 'law' && p.indexOf('agoal') === 0) return `<input class="inp" type="number" min="1" id="${p}-law-count" placeholder="Materias a aprobar en el año" value="${l && l.modo === 'aprobadas' && l.target != null ? l.target : ''}" style="width:100%">`;
  if (kind === 'law') {
    const years = S.lawProgress?.years || [];
    const checked = (yId, sId) => (l && l.subjects.some(s => s.yearId === yId && s.subId === sId)) ? 'checked' : '';
    const rows = years.map(y => `
      <div class="qobj-link-year-label">${y.label}</div>
      ${y.subjects.map(sub => `
        <label class="qobj-link-subj-row">
          <input type="checkbox" id="${p}-subj-${y.id}-${sub.id}" data-year="${y.id}" data-sub="${sub.id}" ${checked(y.id, sub.id)}>
          <span>${sub.name}${sub.done ? ' ✓' : ''}</span>
        </label>`).join('')}`).join('');
    return `<div class="qobj-link-subj-list">${rows || '<div class="empty-state" style="padding:8px 0">Sin materias cargadas</div>'}</div>`;
  }
  const cnt = { gym: 'Sesiones de entrenamiento meta', estudio: 'Horas de estudio meta' }[kind];
  if (cnt) return `<input class="inp" type="number" min="1" id="${p}-cnt-target" placeholder="${cnt}" value="${l && l.target != null ? l.target : ''}" style="width:100%">`;
  return '';
}

// Meta anual · materias: se ELIGEN de la lista de la carrera (ids), casilla chica a la derecha.
function _agoalLawListHTML(p, l) {
  const years = S.lawProgress?.years || [], sel = (yId, sId) => !!(l && (l.subjects || []).some(s => s.yearId === yId && s.subId === sId));
  const rows = years.map(y => `<div class="yl">${escHtml(y.label)}</div>${(y.subjects || []).map(sb => `<label class="r"><span>${escHtml(sb.name)}${sb.done ? ' ✓' : ''}</span><input type="checkbox" class="ma-cbs" id="${p}-subj-${y.id}-${sb.id}" data-year="${y.id}" data-sub="${sb.id}" data-done="${sb.done ? 1 : 0}" ${sel(y.id, sb.id) ? 'checked' : ''} onchange="_agoalLawCnt('${p}')" aria-label="Elegir ${escHtml(sb.name)}"></label>`).join('')}`).join('');
  let n = 0, ap = 0; years.forEach(y => (y.subjects || []).forEach(sb => { if (sel(y.id, sb.id)) { n++; if (sb.done) ap++; } }));
  return `<div class="ma-lst">${rows || '<div class="empty-state" style="padding:8px 10px">Sin materias cargadas</div>'}</div><div class="ma-cnt" id="${p}-law-cnt">${_agoalLawCntTxt(n, ap)}</div>`;
}
const _agoalLawCntTxt = (n, ap) => `<span><b>${n}</b> elegidas · <b>${ap}</b> ya aprobadas</span><span>Mínimo: aprobar ${n === 1 ? 'la elegida' : 'las ' + n}</span>`;
function _agoalLawCnt(p) {
  const cb = [...document.querySelectorAll(`[id^="${p}-subj-"]:checked`)];
  const el = document.getElementById(p + '-law-cnt'); if (el) el.innerHTML = _agoalLawCntTxt(cb.length, cb.filter(e => e.dataset.done === '1').length);
}

function _qobjLinkKindChange(idPrefix) {
  const sel = document.getElementById(`${idPrefix}-kind`);
  document.getElementById(`${idPrefix}-kind-sub`).innerHTML = qobjKindSubHTML(idPrefix, sel.dataset.tab, sel.value, null);
}

// HTML del selector de enlace dentro de los modales de agregar/editar (trimestrales y mensuales)
function qobjLinkPickerHTML(idPrefix, tabName, link) {
  const order = QOBJ_KIND_ORDER[tabName] || QOBJ_KIND_ORDER.vida;
  const cur = (link && QOBJ_KIND_LABEL[link.type]) ? link.type : '';
  return `<div class="qobj-link-picker">
    <div class="qobj-link-picker-title">Se mide con</div>
    <select class="inp" id="${idPrefix}-kind" data-tab="${tabName}" style="width:100%;margin-bottom:8px" onchange="_qobjLinkKindChange('${idPrefix}')">
      <option value="">Sin enlace</option>
      ${order.map(k => `<option value="${k}" ${cur===k?'selected':''}>${QOBJ_KIND_LABEL[k]}</option>`).join('')}
    </select>
    <div id="${idPrefix}-kind-sub">${qobjKindSubHTML(idPrefix, tabName, cur, link)}</div>
  </div>`;
}

function qobjReadLinkFromPicker(idPrefix, tabName) {
  const kind = document.getElementById(`${idPrefix}-kind`)?.value;
  const el = id => document.getElementById(`${idPrefix}-${id}`);
  if (kind === 'habit') {
    const sel = el('habit');
    if (idPrefix.indexOf('agoal') === 0 && el('habit-modo')?.value === 'semana') {   // meta anual: veces por semana (1 a 7, de a medio)
      const v = Math.min(7, Math.round((+el('habit-target')?.value || 0) * 2) / 2);
      return (sel && sel.value && v > 0) ? { type: 'habit', section: sel.dataset.section || tabName, habitId: sel.value, metric: 'semana', target: v } : null;
    }
    const t = Math.min(100, Math.round(+el('habit-target')?.value || 0));
    return (sel && sel.value) ? { type: 'habit', section: sel.dataset.section || tabName, habitId: sel.value, ...(t >= 1 ? { target: t } : {}) } : null;
  }
  if (kind === 'law' && idPrefix.indexOf('agoal') === 0 && el('law-count')) {
    const n = Math.round(+el('law-count')?.value || 0);
    return n > 0 ? { type: 'law', modo: 'aprobadas', target: n } : null;
  }
  if (kind === 'law' && idPrefix.indexOf('agoal') === 0) {   // materias ELEGIDAS de la carrera (ids)
    const subjects = [...document.querySelectorAll(`[id^="${idPrefix}-subj-"]:checked`)].map(e => ({ yearId: e.dataset.year, subId: e.dataset.sub }));
    return subjects.length ? { type: 'law', modo: 'elegidas', subjects } : null;
  }
  if (kind === 'law') {
    const subjects = [...document.querySelectorAll(`[id^="${idPrefix}-subj-"]:checked`)]
      .map(e => ({ yearId: e.dataset.year, subId: e.dataset.sub }));
    return subjects.length ? { type: 'law', subjects } : null;
  }
  if (kind === 'sleep') {
    const metric = el('sl-metric')?.value;
    const target = Math.min(100, Math.max(1, Math.round(+el('sl-target')?.value || 80)));
    if (metric === 'wake_in') { const desde = el('sl-desde')?.value, hasta = el('sl-hasta')?.value; return (desde && hasta) ? { type: 'sleep', metric, desde, hasta, target } : null; }
    if (metric === 'bed_before') { const hora = el('sl-hora')?.value; return hora ? { type: 'sleep', metric, hora, target } : null; }
    if (metric === 'hours_min') { const horas = +el('sl-horas')?.value; return horas > 0 ? { type: 'sleep', metric, horas, target } : null; }
    return null;
  }
  if (kind === 'gym' || kind === 'estudio') {
    let target = +el('cnt-target')?.value || 0;
    if (target <= 0) return null;
    return { type: kind, metric: { gym: 'sesiones', estudio: 'horas' }[kind], target };
  }
  if (kind === 'finance') {
    const metric = el('fin-metric')?.value;
    if (!metric) return null;
    const targetEl = el('fin-target');
    const target = targetEl ? (+targetEl.value || 0) : null;
    if (metric === 'cuenta') {
      const accountId = el('fin-acc')?.value;
      return accountId ? { type: 'finance', metric, accountId, target } : null;
    }
    if (metric === 'gasto' || metric === 'presupuesto') {
      const category = el('fin-cat')?.value;
      if (!category) return null;
      return metric === 'presupuesto' ? { type: 'finance', metric, category } : { type: 'finance', metric, category, target };
    }
    if (metric === 'superavit') return { type: 'finance', metric, modo: el('fin-modo')?.value || 'total', target };
    return { type: 'finance', metric, target };
  }
  return null;
}

function _periodMonths(periodId) {
  if (/^\d{4}-\d{2}$/.test(periodId)) return [periodId];
  const ya = /^y-(\d{4})$/.exec(periodId);   // año completo (metas anuales)
  if (ya) return Array.from({ length: 12 }, (_, i) => `${ya[1]}-${String(i + 1).padStart(2, '0')}`);
  const m = periodId.match(/^t([1-4])-(\d{4})$/);
  if (!m) return [];
  const q = parseInt(m[1]), yr = m[2];
  const start = (q - 1) * 3;
  return [0, 1, 2].map(i => `${yr}-${String(start + i + 1).padStart(2, '0')}`);
}

const _qobjActiveMonth = {}; // tabName → 'anio' | 'trim' | 'conex' | 'YYYY-MM'
// Al cambiar de trimestre/período: «Año» se mantiene (no depende del trimestre); un mes vuelve a «Trim». «Conexiones» ya no es una vista de la card: abre su propia ventana (_cxAbrirOv).
function _qobjResetVistas() { Object.keys(_qobjActiveMonth).forEach(k => { const v = _qobjActiveMonth[k]; _qobjActiveMonth[k] = v === 'anio' ? v : 'trim'; }); }

function selectMonthView(tabName, view) {
  _qobjActiveMonth[tabName] = view;
  renderQObjForTab(tabName);
}

// ── Metas mensuales POR SECCIÓN ──────────────────────────────
// Forma: S.monthlyGoals = { <sec>: { 'YYYY-MM': [{ id, text, done }] } }
const _MG_SECTIONS = Object.keys(QOBJ_TAB_CATS); // vida, finanzas, salud, conocimiento, ia
function _migrateMonthlyGoals() {
  if (!S.monthlyGoals || typeof S.monthlyGoals !== 'object') { S.monthlyGoals = {}; return false; }
  const keys = Object.keys(S.monthlyGoals);
  // Formato viejo (global por mes): claves 'YYYY-MM' en el primer nivel → mover a 'vida'
  if (!keys.some(k => /^\d{4}-\d{2}$/.test(k))) return false;
  const old = S.monthlyGoals, next = {};
  _MG_SECTIONS.forEach(s => next[s] = {});
  keys.forEach(k => {
    if (/^\d{4}-\d{2}$/.test(k)) next.vida[k] = old[k];
    else if (old[k] && typeof old[k] === 'object') next[k] = old[k];
  });
  S.monthlyGoals = next;
  return true;
}
function _mgSection(sec) {
  _migrateMonthlyGoals();
  if (!S.monthlyGoals[sec]) S.monthlyGoals[sec] = {};
  return S.monthlyGoals[sec];
}
function getMonthlyGoals(sec, monthKey) {
  return _mgSection(sec)[monthKey] || [];
}
function _refreshMonthly(sec) {
  renderQObjForTab(sec);
  if (window.JARVIS_INTEL) try { JARVIS_INTEL.renderCard(sec); } catch (e) {}
}

function toggleMonthlyGoal(tabName, monthKey, idx) {
  const goals = getMonthlyGoals(tabName, monthKey);
  if (!goals[idx]) return;
  goals[idx].done = !goals[idx].done;
  saveState(); _refreshMonthly(tabName);
}

function deleteMonthlyGoal(tabName, monthKey, idx) {
  const goals = getMonthlyGoals(tabName, monthKey);
  if (!goals[idx]) return;
  goals.splice(idx, 1);
  saveState(); _refreshMonthly(tabName);
}

function _quarterLabel(q, yr) { return `T${q} ${yr}`; }

function _adjacentQuarterId(periodId, dir) {
  const m = periodId.match(/^t([1-4])-(\d{4})$/);
  if (!m) return null;
  let q = parseInt(m[1]) + dir, yr = parseInt(m[2]);
  if (q > 4) { q = 1; yr++; }
  else if (q < 1) { q = 4; yr--; }
  return { id: `t${q}-${yr}`, q, yr };
}

function navQPeriod(dir) {
  const qo = S.quarterlyObjectives;
  if (!qo || !Array.isArray(qo.periods) || !qo.periods.length) return;
  const current = qo.periods.find(p => p.id === qo.activePeriod) || qo.periods[0];
  const adj = _adjacentQuarterId(current.id, dir);
  if (!adj) return;
  let period = qo.periods.find(p => p.id === adj.id);
  if (!period) {
    period = { id: adj.id, label: _quarterLabel(adj.q, adj.yr), flat: false, note: null, objectives: [] };
    const insertAt = qo.periods.findIndex(p => {
      const m = p.id.match(/^t([1-4])-(\d{4})$/);
      if (!m) return false;
      const yr = parseInt(m[2]), q = parseInt(m[1]);
      return yr > adj.yr || (yr === adj.yr && q > adj.q);
    });
    if (insertAt === -1) qo.periods.push(period);
    else qo.periods.splice(insertAt, 0, period);
  }
  qo.activePeriod = period.id;
  _qobjResetVistas();
  saveState(); renderQuarterlyObjectives();
}

let _mgoalAddTab = null, _mgoalAddMonth = null, _mgoalEditIdx = null;

function _openMonthlyGoalModal(tabName, monthKey, idx) {
  _mgoalAddTab = tabName;
  _mgoalAddMonth = monthKey;
  _mgoalEditIdx = idx;
  const g = idx == null ? null : getMonthlyGoals(tabName, monthKey)[idx];
  const [yr, mn] = monthKey.split('-');
  const secLbl = (QOBJ_TAB_CATS[tabName] || []).join(' & ') || tabName;
  document.getElementById('mgoal-modal-title').textContent =
    `${g ? 'Editar meta' : 'Meta'} de ${secLbl} — ${_MONTH_SHORT[parseInt(mn) - 1]} ${yr}`;
  document.getElementById('mgoal-input-text').value = g ? g.text : '';
  document.getElementById('mgoal-save-btn').textContent = g ? 'Guardar' : 'Agregar';
  document.getElementById('mgoal-link-wrap').innerHTML = qobjLinkPickerHTML('mgoal-link', tabName, g ? g.link : null) + _cxPickerHTML(tabName, monthKey, g ? g.qobjId : null);
  openModal('modal-add-mgoal');
}
function openAddMonthlyGoal(tabName, monthKey) { _openMonthlyGoalModal(tabName, monthKey, null); }
function openEditMonthlyGoal(tabName, monthKey, idx) { if (getMonthlyGoals(tabName, monthKey)[idx]) _openMonthlyGoalModal(tabName, monthKey, idx); }

function saveNewMonthlyGoal() {
  const text = document.getElementById('mgoal-input-text').value.trim();
  if (!text || !_mgoalAddMonth || !_mgoalAddTab) return;
  const link = qobjReadLinkFromPicker('mgoal-link', _mgoalAddTab);
  const m = _mgSection(_mgoalAddTab);
  if (!m[_mgoalAddMonth]) m[_mgoalAddMonth] = [];
  const goals = m[_mgoalAddMonth];
  if (_mgoalEditIdx != null && goals[_mgoalEditIdx]) {
    goals[_mgoalEditIdx].text = text;
    if (link) goals[_mgoalEditIdx].link = link; else delete goals[_mgoalEditIdx].link;
    _cxAplicarModal(goals[_mgoalEditIdx]);
  } else {
    const nextId = goals.length ? Math.max(...goals.map(g => g.id)) + 1 : 1;
    const nueva = link ? { id: nextId, text, done: false, link, creado: getActiveDate() } : { id: nextId, text, done: false, creado: getActiveDate() };   // creado: desde ahí cuenta (ALTA-1)
    _cxAplicarModal(nueva);
    goals.push(nueva);
  }
  saveState();
  closeModal('modal-add-mgoal');
  _refreshMonthly(_mgoalAddTab);
}

function renderQObjForTab(tabName) {
  const wrap = document.getElementById('qobj-wrap-' + tabName);
  if (!wrap) return;
  qobjAutoCerrar();
  if (tabName === 'vida') { renderBrujulaAnual(); renderCierreAnual(); if (typeof plovAnioRefrescar === 'function') plovAnioRefrescar(); }

  const qo = S.quarterlyObjectives;
  const period = qo.periods.find(p => p.id === qo.activePeriod) || qo.periods[0];
  const cats = QOBJ_TAB_CATS[tabName];
  const isVida = tabName === 'vida';

  const activeView = _qobjActiveMonth[tabName] || 'trim';
  const months = _periodMonths(period.id);

  const ddId = `qobj-dd-${tabName}`;
  const canNav = !!_adjacentQuarterId(period.id, 1);
  const navBtn = (dir, label, title) => canNav
    ? `<button class="btn btn-ghost btn-sm" onclick="navQPeriod(${dir})" title="${title}">${label}</button>`
    : `<button class="btn btn-ghost btn-sm" disabled title="Este período no es un trimestre calendario">${label}</button>`;
  const dropdownHTML = `<div id="${ddId}-box" style="display:flex;flex-direction:column;min-width:0;max-width:100%">
    <div style="display:flex;align-items:center;gap:4px">
    ${navBtn(-1, '‹', 'Trimestre anterior')}
    <div class="qobj-period-dropdown" id="${ddId}" style="margin-bottom:0">
      <button class="qobj-period-trigger" onclick="toggleQObjDropdown('${ddId}')">
        ${period.label}<span class="qobj-period-chevron">▾</span>
      </button>
    </div>
    ${navBtn(1, '›', 'Trimestre siguiente')}
    </div>
    <div class="qobj-period-menu" id="${ddId}-menu">
        ${qo.periods.map(p => `<div class="qobj-period-row"><button class="qobj-period-option${p.id===qo.activePeriod?' active':''}" title="${p.label}" onclick="selectQPeriod('${p.id}');closeQObjDropdown('${ddId}')">${p.label}</button>${_esPeriodoManual(p) ? `<button class="qobj-act-btn qobj-period-del" title="Borrar período" aria-label="Borrar período" onclick="pedirBorrarPeriodo('${p.id}')">✕</button>` : ''}</div>`).join('')}
    </div>
  </div>`;

  const tabs = [
    `<button class="qobj-month-tab${activeView==='anio'?' active':''}" onclick="selectMonthView('${tabName}','anio')">Año</button>`,
    `<button class="qobj-month-tab${activeView==='trim'?' active':''}" onclick="selectMonthView('${tabName}','trim')">Trim</button>`,
    ...months.map(m => {
      const label = _MONTH_SHORT[parseInt(m.split('-')[1]) - 1];
      return `<button class="qobj-month-tab${activeView===m?' active':''}" onclick="selectMonthView('${tabName}','${m}')">${label}</button>`;
    }),
    `<button class="qobj-month-tab ocx-tab" onclick="_cxAbrirOv('${tabName}')" aria-label="Conexiones" aria-haspopup="dialog">${_CX_ICO.cx}<span class="ocx-tab-tx">Conexiones</span></button>`
  ].join('');
  const monthTabsHTML = `<div class="qobj-month-tabs">${tabs}</div>`;

  const titleCats = cats.length === 1 ? cats[0] : cats.join(' & ');
  const delP = _qobjDelPeriodId && qo.periods.find(p => p.id === _qobjDelPeriodId && _esPeriodoManual(p));
  const nDel = delP ? (delP.objectives || []).length : 0;
  const delPeriodHTML = delP ? `<div class="qobj-del-period" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;padding:10px 12px;border:1px solid var(--border);border-radius:8px">
    <span style="flex:1;min-width:180px;font-size:var(--fs-12-5)">¿Borrar el período «${delP.label}»? ${nDel ? `Tiene ${nDel} objetivo${nDel === 1 ? '' : 's'}, se borran con él.` : 'No tiene objetivos.'}</span>
    <button class="btn btn-ghost btn-sm" onclick="cancelarBorrarPeriodo()">Cancelar</button>
    <button class="btn btn-primary btn-sm qobj-del-period-ok" onclick="borrarPeriodo('${delP.id}')">Borrar</button>
  </div>` : '';

  let contentHTML;
  if (activeView === 'anio') {
    const year = _annYearOfPeriod(period.id);
    const todas = getAnnualGoals(year), metas = todas.filter(g => _annDeSeccion(g, tabName));
    const lleno = todas.length >= QANN_MAX;
    const add = `<div class="ma-add-row"><button class="btn btn-ghost btn-sm ma-add" ${lleno ? 'disabled' : ''} onclick="openAddAnnualGoal('${tabName}')">＋ Meta del año</button>${lleno ? `<span class="ma-tope">Ya tenés ${QANN_MAX} metas para ${year}: es el máximo.</span>` : ''}</div>`;
    const bloques = metas.length
      ? metas.map(g => `<div class="ma-grupo">${_annBlockHTML(year, g)}</div>`).join('')
      : `<div class="empty-state ma-vacio">Sin metas del año para ${year} en esta sección</div>`;
    contentHTML = `${bloques}${add}`;
  } else if (activeView === 'trim') {
    const objs = (period.flat && !isVida) ? []
      : period.flat ? period.objectives
      : period.objectives.filter(o => cats.includes(o.category));

    const total = objs.length;
    const done  = objs.filter(o => o.done).length;
    const barWidth = total ? Math.round(done / total * 100) : 0;
    const noteHTML = period.note ? `<div class="qobj-note">${period.note}</div>` : '';

    let listHTML;
    if (period.flat && !isVida) {
      listHTML = `<div class="empty-state" style="font-size:var(--fs-12-5);padding:16px 0">Sin categorías en este período</div>`;
    } else if (period.flat) {
      listHTML = objs.map(o => qobjItemHTML(period.id, o)).join('');
    } else {
      listHTML = cats.map(cat => {
        const items = period.objectives.filter(o => o.category === cat);
        const bodyId = `qobj-body-${period.id}-${cat.replace(/\W+/g,'_')}`;
        return `<div class="qobj-category-row" onclick="toggleQObjCat('${bodyId}',this)">
          <span class="qobj-category-label">${cat}<span class="qobj-category-chevron">▾</span></span>
          <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation();openAddQObj('${period.id}','${cat}')">+</button>
        </div>
        <div class="qobj-category-body" id="${bodyId}">
          ${items.map(o => qobjItemHTML(period.id, o)).join('')}
        </div>`;
      }).join('');
    }

    const resumenHTML = `${noteHTML}${qobjRitmoCabeceraHTML(period.id, objs)}
    <div class="qobj-progress-row">
      <span class="qobj-progress-num">${done}</span>
      <span class="qobj-progress-den">/${total}</span>
      <div class="qobj-progress-bar-wrap">
        <div class="qobj-progress-bar" style="width:${barWidth}%"></div>
      </div>
    </div>`;
    contentHTML = `${resumenHTML}<div>${listHTML}</div>`;
  } else {
    const monthKey = activeView;
    const goals = getMonthlyGoals(tabName, monthKey);
    const mn = parseInt(monthKey.split('-')[1]) - 1;
    const yr = monthKey.split('-')[0];
    const totalM = goals.length;
    const doneM = goals.filter(g => g.done).length;
    const barWM = totalM ? Math.round(doneM / totalM * 100) : 0;

    const progressHTML = totalM ? `<div class="qobj-progress-row">
      <span class="qobj-progress-num">${doneM}</span>
      <span class="qobj-progress-den">/${totalM}</span>
      <div class="qobj-progress-bar-wrap">
        <div class="qobj-progress-bar" style="width:${barWM}%"></div>
      </div>
    </div>` : '';

    const goalsHTML = goals.length
      ? goals.map((g, i) => `<div class="monthly-goal-item${g.done?' done':''}">
          <div class="mg-body"><span class="mg-text">${escHtml(g.text)}</span>${qobjLinkHTML(monthKey, g.link, g.text, false, _qobjAltaDe(g))}</div>          <button class="mg-del" onclick="openEditMonthlyGoal('${tabName}','${monthKey}',${i})" title="Editar">✎</button>
          <button class="mg-del" onclick="deleteMonthlyGoal('${tabName}','${monthKey}',${i})">✕</button>
          <input type="checkbox" ${g.done?'checked':''} onchange="toggleMonthlyGoal('${tabName}','${monthKey}',${i})" aria-label="Marcar meta mensual">
        </div>`).join('')
      : `<div class="empty-state" style="font-size:var(--fs-12-5);padding:14px 0;text-align:center">Sin metas para ${_MONTH_SHORT[mn]} ${yr}</div>`;

    contentHTML = `${progressHTML}
    <div>${goalsHTML}</div>
    <button class="btn btn-ghost btn-sm" onclick="openAddMonthlyGoal('${tabName}','${monthKey}')" style="margin-top:8px">+ Meta mensual</button>`;
  }

  wrap.innerHTML = `<div class="card">
    <div class="card-title">🏆 Objetivos · ${titleCats}</div>
    ${delPeriodHTML}
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      ${dropdownHTML}
      ${monthTabsHTML}
    </div>
    ${contentHTML}
  </div>`;
}

function renderQuarterlyObjectives() {
  Object.keys(QOBJ_TAB_CATS).forEach(t => renderQObjForTab(t));
}

function toggleQObjDropdown(ddId) {
  const dd = document.getElementById(ddId);
  if (!dd) return;
  const menu = document.getElementById(ddId + '-menu');
  const trigger = dd.querySelector('.qobj-period-trigger');
  const isOpen = menu.classList.toggle('open');
  trigger.classList.toggle('open', isOpen);
  if (isOpen) {
    setTimeout(() => {
      document.addEventListener('click', function handler(e) {
        const box = document.getElementById(ddId + '-box');
        if (!box || !box.contains(e.target)) {
          closeQObjDropdown(ddId);
          document.removeEventListener('click', handler);
        }
      });
    }, 0);
  }
}

function closeQObjDropdown(ddId) {
  const dd = document.getElementById(ddId);
  if (!dd) return;
  document.getElementById(ddId + '-menu').classList.remove('open');
  dd.querySelector('.qobj-period-trigger').classList.remove('open');
}

function toggleQObjCat(bodyId, rowEl) {
  const body = document.getElementById(bodyId);
  if (!body) return;
  const collapsed = body.classList.toggle('collapsed');
  const chevron = rowEl.querySelector('.qobj-category-chevron');
  if (chevron) chevron.style.transform = collapsed ? 'rotate(-90deg)' : '';
}

function qobjItemHTML(periodId, o) {
  // Sin chip «↑ meta del año» (14/12: amontonaba el texto del objetivo); la unión se ve en la ventana Conexiones.
  return `<div class="qobj-item${o.done?' done':''}">
    <div class="qobj-item-body">
      <span class="qobj-item-text">${escHtml(o.text)}</span>
      ${qobjLinkHTML(periodId, o.link, o.text, true, _qobjAltaDe(o))}
    </div>
    <div class="qobj-item-actions">
      <button class="qobj-act-btn" onclick="openEditQObj('${periodId}',${o.id})" title="Editar">✎</button>
      <button class="qobj-act-btn" onclick="deleteQObj('${periodId}',${o.id})" title="Eliminar">✕</button>
    </div>
    <input type="checkbox" ${o.done?'checked':''} onchange="toggleQObj('${periodId}',${o.id})" aria-label="Marcar objetivo">
  </div>`;
}

function selectQPeriod(id) {
  S.quarterlyObjectives.activePeriod = id;
  _qobjResetVistas();
  saveState(); renderQuarterlyObjectives();
}

function toggleQObj(periodId, objId) {
  const period = S.quarterlyObjectives.periods.find(p=>p.id===periodId);
  const o = period.objectives.find(o=>o.id===objId);
  o.done = !o.done;
  if (o.done) { const n = new Date(), q = x => String(x).padStart(2, '0'); o.doneAt = n.getFullYear() + '-' + q(n.getMonth() + 1) + '-' + q(n.getDate()); } else delete o.doneAt;
  saveState(); renderQuarterlyObjectives();
  if (o.done) {
    const allDone = period.objectives.every(o => o.done);
    if (allDone) {
      showConfetti(5000);
      const el = document.createElement('div');
      el.style.cssText = `
        position:fixed; top:16%; left:50%; transform:translateX(-50%);
        background:linear-gradient(135deg,rgba(242,192,99,.2),rgba(255,183,106,.14));
        border:2px solid rgba(242,192,99,.55); border-radius:20px;
        padding:20px 36px; text-align:center; pointer-events:none; z-index:10000;
        backdrop-filter:blur(20px); box-shadow:0 0 70px rgba(242,192,99,.4),0 20px 60px rgba(0,0,0,.4);
        animation:missionBanner 4s cubic-bezier(.22,1,.36,1) forwards; white-space:nowrap;
      `;
      el.innerHTML = `
        <div style="font-size:38px;line-height:1;margin-bottom:8px">🏅</div>
        <div style="font-size:22px;font-weight:900;letter-spacing:.06em;color:#F2C063;text-shadow:0 0 35px rgba(242,192,99,.9)">¡${period.label} COMPLETADO!</div>
        <div style="font-size:var(--fs-13);color:rgba(255,255,255,.7);margin-top:6px;font-weight:600">Todos los objetivos del trimestre logrados</div>
      `;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 4200);
      showToast(`🏅 ¡${period.label} completado!`, 4000);
    } else {
      showToast('✓ Objetivo logrado');
    }
  }
}

let _qobjAddPeriod = null, _qobjAddCat = null, _qobjAddTab = null;
function openAddQObj(periodId, cat) {
  _qobjAddPeriod = periodId; _qobjAddCat = cat || null;
  _qobjAddTab = cat ? QOBJ_CAT_TO_TAB[cat] : 'vida';
  document.getElementById('qobj-input-text').value = '';
  const catSel = document.getElementById('qobj-input-cat');
  if (cat) { catSel.value = cat; catSel.style.display = 'none'; }
  else catSel.style.display = 'block';
  document.getElementById('qobj-add-link-wrap').innerHTML = qobjLinkPickerHTML('qobj-add', _qobjAddTab, null);
  document.getElementById('qobj-add-annual-wrap').innerHTML = qobjAportaHTML('qobj-add', _qobjAddTab, periodId, null);
  _qobjAnnualRefreshHelp('qobj-add'); _qobjModalHud('modal-add-qobj', 'qobj-add-title', 'Nuevo objetivo', periodId, _qobjAddTab);
  openModal('modal-add-qobj');
}
function saveNewQObj() {
  const text = document.getElementById('qobj-input-text').value.trim();
  if (!text) return;
  const period = S.quarterlyObjectives.periods.find(p=>p.id===_qobjAddPeriod);
  const nextId = period.objectives.length ? Math.max(...period.objectives.map(o=>o.id)) + 1 : 1;
  const cat = _qobjAddCat || (period.flat ? null : document.getElementById('qobj-input-cat').value);
  const link = qobjReadLinkFromPicker('qobj-add', _qobjAddTab);
  const aid = _qobjAnnualSel['qobj-add'];
  period.objectives.push({ id: nextId, text, done: false, category: cat, link, creado: getActiveDate(), ...(aid ? { annualId: aid } : {}) });   // creado: desde ahí cuenta (ALTA-1)
  saveState(); closeModal('modal-add-qobj'); renderQuarterlyObjectives();
}

let _qobjEditTab = null;
function openEditQObj(periodId, objId) {
  const o = S.quarterlyObjectives.periods.find(p=>p.id===periodId).objectives.find(o=>o.id===objId);
  document.getElementById('qobj-edit-text').value = o.text;
  document.getElementById('qobj-edit-period').value = periodId;
  document.getElementById('qobj-edit-id').value = objId;
  _qobjEditTab = o.category ? QOBJ_CAT_TO_TAB[o.category] : 'vida';
  document.getElementById('qobj-edit-link-wrap').innerHTML = qobjLinkPickerHTML('qobj-edit', _qobjEditTab, o.link);
  document.getElementById('qobj-edit-annual-wrap').innerHTML = qobjAportaHTML('qobj-edit', _qobjEditTab, periodId, o.annualId);
  _qobjAnnualRefreshHelp('qobj-edit'); _qobjModalHud('modal-edit-qobj', 'qobj-edit-title', 'Editar objetivo', periodId, _qobjEditTab);
  openModal('modal-edit-qobj');
}
function saveEditQObj() {
  const text = document.getElementById('qobj-edit-text').value.trim();
  if (!text) return;
  const periodId = document.getElementById('qobj-edit-period').value;
  const objId = parseInt(document.getElementById('qobj-edit-id').value);
  const o = S.quarterlyObjectives.periods.find(p=>p.id===periodId).objectives.find(o=>o.id===objId);
  o.text = text;
  o.link = qobjReadLinkFromPicker('qobj-edit', _qobjEditTab);
  const aid = _qobjAnnualSel['qobj-edit'];
  if (aid) o.annualId = aid; else delete o.annualId;
  saveState(); closeModal('modal-edit-qobj'); renderQuarterlyObjectives();
}

function deleteQObj(periodId, objId) {
  const period = S.quarterlyObjectives.periods.find(p=>p.id===periodId);
  const borrado = period.objectives.find(o => o.id === objId);
  if (borrado) _cxLimpiarQobjId(period, borrado);   // los ids de trimestrales se reutilizan (max+1): las mensuales que aportaban a este no pueden quedar apuntando al próximo
  period.objectives = period.objectives.filter(o=>o.id!==objId);
  if (S.principios && S.principios.extras) delete S.principios.extras['q:'+periodId+':'+objId];
  saveState(); renderQuarterlyObjectives();
}

// Períodos creados a mano (id 'p-…'; ya no hay botón para crearlos) se pueden borrar; los trimestres t1-YYYY… no.
// El borrado es una baja normal de un ítem con id: _merge3 la respeta si la nube no editó ese período (sin tombstone aparte).
let _qobjDelPeriodId = null;
function _esPeriodoManual(p) { return !!p && /^p-/.test(String(p.id)); }
function pedirBorrarPeriodo(id) { _qobjDelPeriodId = id; renderQuarterlyObjectives(); }
function cancelarBorrarPeriodo() { _qobjDelPeriodId = null; renderQuarterlyObjectives(); }
function borrarPeriodo(id) {
  const qo = S.quarterlyObjectives;
  const p = qo.periods.find(x => x.id === id);
  _qobjDelPeriodId = null;
  if (!_esPeriodoManual(p)) return renderQuarterlyObjectives();
  qo.periods = qo.periods.filter(x => x.id !== id);
  if (S.principios && S.principios.extras) Object.keys(S.principios.extras).forEach(k => { if (k.indexOf('q:' + id + ':') === 0) delete S.principios.extras[k]; });
  if (qo.activePeriod === id) {
    const n = new Date(), cur = 't' + (Math.floor(n.getMonth() / 3) + 1) + '-' + n.getFullYear();
    const trims = qo.periods.filter(x => /^t[1-4]-\d{4}$/.test(x.id));
    qo.activePeriod = (qo.periods.find(x => x.id === cur) || trims[trims.length - 1] || qo.periods[0] || {}).id;
    _qobjResetVistas();
  }
  saveState(); renderQuarterlyObjectives();
}

// ════════════════════════════════════════════════════════
// METAS ANUALES (cascada año → trimestre)
// ════════════════════════════════════════════════════════
// S.annualGoals = { 'YYYY': [ { id, text, area, why, link, links?, done, milestones:[{id, text, date:'YYYY-MM-DD', done}] } ] }
//   · links = varias mediciones (cada una con id y su mínimo); link = links[0] sin id (compatibilidad). Ver «METAS ANUALES CON VARIAS MEDICIONES» más abajo.
//   · area = sección de QOBJ_TAB_CATS (vida/finanzas/conocimiento/salud/ia). link = mismo esquema que o.link de los trimestrales (o null = a mano).
//   · Cada año queda en su clave: al cerrar el año no se borra nada (historial). Máximo QANN_MAX metas por año, entre todas las áreas.
//   · Un trimestral aporta a una meta con o.annualId = id de la meta (se elige de una lista, nunca texto libre).
//   · La medición reutiliza qobjLinkProgress sobre el período anual 'y-YYYY' (12 meses). Lectura para otras secciones:
//     getAnnualGoals(year) y annualGoalProgress(year, goal).
const QANN_MAX = 5;
const QANN_AREA = { vida: 'Vida', finanzas: 'Economía', conocimiento: 'Conocimiento', salud: 'Salud', ia: 'IA', general: 'General (todas las secciones)' };
//   · area 'general' = meta sin sección: se ve en la card de Objetivos de TODAS las secciones, en la Brújula de Vida y en los «¿Aporta a?». Una meta de otra área se ve solo en la suya.
//     Los resúmenes del año (Consejero, Mapa, Cierre) siguen mostrando todas. Para medirla se usan los hábitos de Vida (_agoalPickArea).
const _annEsGeneral = g => !!g && g.area === 'general';
const _annDeSeccion = (g, tabName) => !!g && (g.area === tabName || g.area === 'general');
const _annAreaCorta = a => a === 'general' ? 'General' : (QANN_AREA[a] || a);
const _annGenTag = g => _annEsGeneral(g) ? '<span class="ma-gen">General</span>' : '';

function _annNewId(pre) { return pre + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function _annYearOfPeriod(periodId) { const m = /^t[1-4]-(\d{4})$/.exec(String(periodId)); return m ? m[1] : String(new Date().getFullYear()); }
function _annActiveYear() {
  const qo = S.quarterlyObjectives;
  const per = qo && Array.isArray(qo.periods) ? (qo.periods.find(p => p.id === qo.activePeriod) || qo.periods[0]) : null;
  return _annYearOfPeriod(per ? per.id : '');
}
function getAnnualGoals(year) { const a = S.annualGoals && S.annualGoals[year]; return Array.isArray(a) ? a : []; }
function _annList(year) {
  if (!S.annualGoals || typeof S.annualGoals !== 'object' || Array.isArray(S.annualGoals)) S.annualGoals = {};
  if (!Array.isArray(S.annualGoals[year])) S.annualGoals[year] = [];
  return S.annualGoals[year];
}
function _annFind(id) {
  for (const y of Object.keys(S.annualGoals || {})) { const g = getAnnualGoals(y).find(x => x && x.id === id); if (g) return { year: y, goal: g }; }
  return null;
}
function _annFmtFecha(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(8) + '/' + iso.slice(5, 7) : ''; }

// Progreso de una meta anual. → { pct, p (qobjLinkProgress o null), rt (marca de ritmo anual o null), hitos:{done,total}, done, dias:{pasados,total}|null }
function annualGoalProgress(year, g) {
  if (_annEsMulti(g)) return _annProgresoMulti(year, g);
  const pid = 'y-' + year;
  const alta = _qobjAltaDe(g), p = g.link ? qobjLinkProgress(pid, g.link, g.text, alta) : null;
  const ms = Array.isArray(g.milestones) ? g.milestones : [];
  const hitos = { done: ms.filter(m => m.done).length, total: ms.length };
  const pct = p ? p.pct : hitos.total ? Math.round(hitos.done / hitos.total * 100) : (g.done ? 100 : 0);
  const done = p ? (p.exceeded === undefined && p.kind !== 'pct' && pct >= 100) : hitos.total ? hitos.done === hitos.total : !!g.done;
  return { pct, p, rt: p ? _qobjRitmoDe(pid, p, alta) : null, hitos, done, dias: _qobjDiasPeriodo(pid, alta) };
}

// ════════════════════════════════════════════════════════
// METAS ANUALES CON VARIAS MEDICIONES
// ════════════════════════════════════════════════════════
// g.links = [ { id, ...link } ]: cada medición es un enlace del mismo esquema de siempre (+ id estable; el sync une por id). g.link se mantiene = links[0] (sin id)
// para que un dispositivo con la versión vieja siga mostrando algo. Lectura compatible: sin links pero con link → [link] (_annLinks). Una meta con g.link y SIN g.links
// (anterior a esto) se calcula y se dibuja como siempre hasta que se edita; al guardar pasa a g.links.
// Clases de medición (cada una con su MÍNIMO):
//   · tasa    — «% de los días»: hábito y sueño. link.target = mínimo en % (hábito sin mínimo: el del texto, o 100). Cada entrenamiento (pesas, jiujitsu…) tiene su
//               PROPIO hábito: los días de gym son los días con ese hábito marcado (nunca el plan de entreno ni las sesiones de rutinas).
//               tasa = días cumplidos / días HABILITADOS que ya pasaron (descanso no cuenta; hoy solo cuenta si ya tiene registro; nunca contra los 365).
//               Hábito: la regla de _habitLinkProgress. Sueño: igual, un día sin registro cuenta como no cumplido. Progreso = min(100, tasa / mínimo).
//   · semana  — «N veces por semana» (hábito {metric:'semana', target:N}). ritmo = días marcados del hábito / semanas transcurridas del año. Progreso = min(100, ritmo / mínimo).
//               Criterio de semanas parciales: semanas = días transcurridos (1/1 a hoy, hoy incluido; año cerrado: todos) ÷ 7, con piso de 1 semana (al principio del
//               año un solo día marcado no dispara el ritmo). Es continuo: la semana en curso cuenta en proporción a los días que ya pasaron.
//   · acum    — acumuladas (sesiones del año {type:'gym', metric:'sesiones'} de siempre, horas, plata, materias aprobadas o ELEGIDAS): logrado / objetivo, tope 100, con la marca de ritmo anual.
//   · tope    — gasto/presupuesto: 100 si no se pasó del tope, 0 si se pasó.
// Compat: {type:'gym', metric:'dias'|'semana'} (medía con el plan/sesiones) ya no se calcula: aparece como «Elegí el hábito» y al editar se abre como hábito sin elegir.
// % de la meta = promedio de los progresos. «Cumplida» solo si TODAS llegan a 100 (y, mientras el año corre, solo si no hay tasas: una tasa por encima del mínimo en
// julio no es una meta cumplida; queda «En curso · todas en el mínimo»). «Bajo el mínimo»: tasa/semana por debajo; acumulada atrasada respecto de su marca; tope pasado.
const _annMs = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
function _annEsMulti(g) { return !!g && Array.isArray(g.links) && g.links.some(l => l && l.type); }
function _annLinks(g) {
  if (!g) return [];
  if (_annEsMulti(g)) return g.links.filter(l => l && l.type);
  return g.link && g.link.type ? [g.link] : [];
}
function _annAnio(year) { const yh = +getActiveDate().slice(0, 4); return { cerrado: +year < yh, futuro: +year > yh }; }
function _annDiasDe(rg) {   // fechas 'YYYY-MM-DD' de desde..fin (UTC: inmune a zona horaria y DST)
  const out = [];
  if (rg.fin < rg.desde) return out;
  for (let t = _annMs(rg.desde), f = _annMs(rg.fin); t <= f; t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
function _annClase(link) {
  if (link.type === 'habit') return link.metric === 'semana' ? 'semana' : 'tasa';
  if (link.type === 'sleep') return 'tasa';
  if (link.type === 'gym' && link.metric === 'dias') return 'tasa';
  if (link.type === 'gym' && link.metric === 'semana') return 'semana';
  return 'acum';
}
function _annMinTasa(link, text) {
  const t = Math.round(+link.target || 0);
  return t >= 1 ? Math.min(100, t) : (link.type === 'habit' ? _qobjMetaDeTexto(text) : 0) || 100;
}
// → { c: días cumplidos, h: días habilitados que ya pasaron } o null si lo medido no existe
function _annTasaDe(link, pid, text, alta) {
  const hoy = getActiveDate();
  if (link.type === 'habit') { const p = _habitLinkProgress({ ...link, periodId: pid, alta }, text); return p ? { c: p.done, h: p.total } : null; }
  const C = window.CMSueno;
  if (!C || link.type !== 'sleep') return null;
  const rg = _qobjRange(pid, alta), rango = { desde: rg.desde, hasta: rg.fin }, log = S.sleepLog || {}, ns = C.noches(log, rango);
  let reg, pctReg;
  if (link.metric === 'wake_in') { reg = ns.filter(n => n.wake != null).length; pctReg = C.pctDiasLevantarEnFranja(log, rango, link.desde, link.hasta); }
  else if (link.metric === 'bed_before') { reg = ns.filter(n => n.bed != null).length; pctReg = C.pctNochesAcostarseAntes(log, rango, link.hora); }
  else if (link.metric === 'hours_min') { reg = ns.filter(n => n.horas != null).length; pctReg = C.pctNochesHorasMin(log, rango, link.horas); }
  else return null;
  let h = _annDiasDe(rg).length;
  if (rg.fin === hoy && !ns.some(n => n.fecha === hoy)) h--;   // hoy solo cuenta si ya tiene registro
  return { c: pctReg == null ? 0 : Math.round(pctReg * reg / 100), h: Math.max(0, h) };
}
function _annMedNombre(link, min, p) {
  const veces = n => `${_annNum(n)} ${n === 1 ? 'vez' : 'veces'} por semana`;
  if (link.type === 'habit') {
    const hb = (S.habitTrackers?.[link.section] || []).find(h => h.id === link.habitId), nom = hb ? (hb.emoji || '📌') + ' ' + hb.name : 'Hábito';
    return link.metric === 'semana' ? `${nom} · ${veces(min)}` : `${nom} · ${min}% de los días`;
  }
  if (link.type === 'sleep') {
    const que = link.metric === 'wake_in' ? `Levantarte ${link.desde}–${link.hasta}` : link.metric === 'bed_before' ? `Acostarte antes de las ${link.hora}` : `Dormir ${link.horas} h o más`;
    return `${que} · ${min}% de los días`;
  }
  if (link.type === 'gym' && link.metric === 'dias') return `Gym · ${min}% de los días habilitados`;
  if (link.type === 'gym' && link.metric === 'semana') return `Gym · ${veces(min)}`;
  if (link.type === 'law' && link.modo === 'elegidas') return `⚖ Materias elegidas de la carrera`;
  return p ? p.label : '';
}
const _annNombreCorto = m => String(m.nombre || '').split(' · ')[0];

// Una medición de una meta del año en el año `year`. Todo número sale de acá: la card, la Brújula, el Mapa y el Cierre leen este objeto.
// → { link, id, clase, nombre, min, prog (0-100, sin redondear), ok, bajo, sinDatos, rotulo, linea, seguidos, izq, izqCls, der, barra:{w, marca, atraso, rt}, conteo, p, rt, c, h, tasa, ritmo }
function _annMedicion(year, link, text, alta) {
  const pid = 'y-' + year, an = _annAnio(year), clase = _annClase(link), hoy = getActiveDate();
  const m = { link, id: link.id || '', clase, p: null, rt: null, conteo: '', der: '', linea: '', seguidos: '', izq: '', izqCls: '', barra: { w: 0, marca: null, atraso: null, rt: null } };
  const sinDatos = () => Object.assign(m, { nombre: _annMedNombre(link, _annMinTasa(link, text)), min: 0, prog: 0, ok: false, bajo: false, sinDatos: true, rotulo: '0%', linea: link.type === 'gym' ? 'Elegí el hábito: editá la meta' : 'No encuentro lo que mide (¿lo borraste?)' });
  if (clase === 'tasa') {
    const min = _annMinTasa(link, text), tc = _annTasaDe(link, pid, text, alta);
    if (!tc) return sinDatos();
    const { c, h } = tc, tasa = h ? c / h * 100 : 0, ok = h > 0 && c * 100 >= min * h - 1e-9;
    Object.assign(m, { nombre: _annMedNombre(link, min), min, c, h, tasa, prog: h ? Math.min(100, tasa / min * 100) : 0, ok, bajo: h > 0 && !ok });
    m.rotulo = Math.round(m.prog) + '%';
    m.barra = { w: Math.min(100, tasa), marca: min, atraso: null, rt: null };
    m.izq = !h ? 'Todavía sin días para medir' : ok ? (an.cerrado ? 'Llegó al mínimo' : 'Por encima del mínimo') : (an.cerrado ? 'No llegó al mínimo' : 'Por debajo del mínimo');
    m.izqCls = !h ? '' : ok ? 'ok' : 'at';
    m.der = 'barra 0–100%';
    m.linea = h ? `${Math.round(tasa)}% de los días (${_annNum(c)} de ${h}) · mínimo ${min}%` : '';
    // «N días seguidos»: solo cuando es cálculo exacto, (c+n)/(h+n) >= mínimo, y alcanza lo que queda del año.
    if (m.bajo && !an.cerrado && min < 100) {
      const q = min / 100, n = Math.ceil((q * h - c) / (1 - q) - 1e-9), queda = Math.round((_annMs(year + '-12-31') - _annMs(hoy)) / 864e5);
      if (n > 0 && n <= queda + 1) m.seguidos = `Por debajo del mínimo: necesitás ${n} ${n === 1 ? 'día seguido cumplido' : 'días seguidos cumplidos'} para volver al ${min}%`;
    }
    return m;
  }
  if (clase === 'semana') {
    if (link.type !== 'habit') return sinDatos();   // gym «por semana» viejo (plan/sesiones): hay que elegir el hábito
    const hp = _habitLinkProgress({ ...link, periodId: pid, alta }, text);
    if (!hp) return sinDatos();
    const min = +link.target || 0, rg = _qobjRange(pid, alta), dias = _annDiasDe(rg).length, sem = Math.max(1, dias / 7), n = hp.done, ritmo = dias ? n / sem : 0;
    const ok = dias > 0 && min > 0 && ritmo >= min - 1e-9;
    Object.assign(m, { nombre: _annMedNombre(link, min), min, ritmo, prog: dias && min > 0 ? Math.min(100, ritmo / min * 100) : 0, ok, bajo: dias > 0 && !ok });
    m.rotulo = Math.round(m.prog) + '%';
    m.barra = { w: min > 0 ? Math.min(100, ritmo / (min * 1.5) * 100) : 0, marca: 100 / 1.5, atraso: null, rt: null };
    m.izq = !dias ? 'Todavía sin días para medir' : ok ? (an.cerrado ? 'Llegó al mínimo' : 'Por encima del mínimo') : (an.cerrado ? 'No llegó al mínimo' : 'Por debajo del mínimo');
    m.izqCls = !dias ? '' : ok ? 'ok' : 'at';
    m.der = `barra 0–${_annNum(min * 1.5)} por sem.`;
    m.linea = dias ? `${_annNum(ritmo)} por semana (${_annNum(n)} en ${_annNum(sem)} sem.) · mínimo ${_annNum(min)}` : '';
    return m;
  }
  const p = qobjLinkProgress(pid, link, text, alta);
  if (!p) return sinDatos();
  const tope = p.exceeded !== undefined, rt = p.ritmo ? _qobjRitmoDe(pid, p, alta) : null, c = p.cnt || p.ritmo, cuenta = !!(c && c.t > 0);
  const ok = tope ? !p.exceeded : cuenta ? c.v >= c.t : p.pct >= 100;
  const prog = tope ? (p.exceeded ? 0 : 100) : cuenta ? Math.min(100, c.v / c.t * 100) : Math.min(100, p.pct);
  const conteo = cuenta && !c.money ? `${_annNum(c.v)} / ${_annNum(c.t)}${c.u === 'h' ? ' h' : ''}` : '';
  Object.assign(m, { nombre: _annMedNombre(link, 0, p), min: cuenta ? c.t : 0, prog, ok, bajo: tope ? !!p.exceeded : an.cerrado ? !ok : !!(rt && rt.atras), p, rt, c: cuenta ? c : null, conteo, clase: tope ? 'tope' : 'acum' });
  m.rotulo = conteo || Math.round(prog) + '%';
  m.barra = { w: tope ? Math.min(100, p.pct) : cuenta ? Math.min(100, c.v / c.t * 100) : Math.min(100, p.pct), marca: rt ? rt.f * 100 : null, atraso: rt && rt.atras ? { left: rt.vPct, w: Math.max(0, rt.f * 100 - rt.vPct) } : null, rt };
  if (tope) { m.izq = p.exceeded ? 'Te pasaste del tope' : 'Dentro del tope'; m.izqCls = p.exceeded ? 'at' : 'ok'; }
  else if (an.cerrado) { m.izq = ok ? 'Lograda' : p.elegidas ? `Quedó sin aprobar ${c.t - c.v} ${c.t - c.v === 1 ? 'materia' : 'materias'}` : 'No llegó'; m.izqCls = ok ? 'ok' : 'at'; }
  else if (rt) { m.izq = rt.atras ? 'Vas atrasado' : 'Vas al día'; m.izqCls = rt.atras ? 'at' : 'ok'; }
  else if (ok) { m.izq = 'Lograda'; m.izqCls = 'ok'; }
  m.der = cuenta && !c.money && !p.elegidas ? _annDesgloseLink(year, link, text, alta) : p.elegidas ? _annProxFinal(link) : '';
  return m;
}
function _annProxFinal(link) {   // «Final de Civil III · 17/12» entre las materias elegidas que faltan
  if (!window.Finales || !Finales.proximoDe) return '';
  const years = (S.lawProgress && S.lawProgress.years) || [];
  const pend = (link.subjects || []).filter(s => { const y = years.find(y => y.id === s.yearId), sb = y && (y.subjects || []).find(x => x.id === s.subId); return sb && !sb.done; }).map(s => s.subId);
  const prox = pend.length ? Finales.proximoDe(pend) : null;
  return prox ? `Final de ${prox.materia} · ${_annFmtFecha(prox.fecha)}` : '';
}

// Progreso de una meta con varias mediciones: misma forma que annualGoalProgress de siempre (pct, p, rt, hitos, done, dias) + multi, meds, ok, bajo, estado, tag, conteo, cerrado.
function _annProgresoMulti(year, g) {
  const pid = 'y-' + year, an = _annAnio(year), ms = Array.isArray(g.milestones) ? g.milestones : [];
  const alta = _qobjAltaDe(g), meds = _annLinks(g).map(l => _annMedicion(year, l, g.text, alta));
  const pct = Math.round(meds.reduce((s, m) => s + m.prog, 0) / meds.length);
  const ok = meds.every(m => m.ok), bajo = meds.filter(m => m.bajo).length, con = meds.some(m => m.clase === 'tasa' || m.clase === 'semana');
  const estado = an.cerrado ? (ok ? 'cumplida' : 'no') : (ok && !con ? 'cumplida' : 'curso');
  const uno = meds.length === 1 ? meds[0] : null, conteo = uno && uno.conteo ? uno.conteo : '';
  const tag = estado === 'cumplida' ? 'Cumplida'
    : estado === 'no' ? `No conseguida · ${conteo ? conteo.replace(/ /g, '') : pct + '%'}`
    : bajo ? `En curso · ${bajo} bajo el mínimo` : ok ? 'En curso · todas en el mínimo' : meds.some(m => m.rt) ? 'Vas al día' : 'En curso';
  return { multi: true, meds, pct, ok, bajo, estado, tag, conteo, cerrado: an.cerrado, p: uno && uno.p || null, rt: uno && uno.rt || null,
    hitos: { done: ms.filter(m => m.done).length, total: ms.length }, done: estado === 'cumplida', dias: _qobjDiasPeriodo(pid, alta) };
}

// Materias elegidas de una medición: grilla con el estado de cada una (aprobada · final con fecha · pendiente · sin aprobar).
function _annMatListaHTML(year, link) {
  const years = (S.lawProgress && S.lawProgress.years) || [], fin = year + '-12-31', cerrado = _annAnio(year).cerrado;
  const filas = (link.subjects || []).map(s => {
    const y = years.find(y => y.id === s.yearId), sb = y && (y.subjects || []).find(x => x.id === s.subId);
    if (!sb) return '';
    if (sb.done && (!sb.doneAt || sb.doneAt <= fin)) return `<div class="d"><span>${escHtml(sb.name)}</span><em>✓ aprobada</em></div>`;
    const prox = window.Finales && Finales.proximoDe ? Finales.proximoDe([sb.id]) : null;
    return cerrado ? `<div class="x"><span>${escHtml(sb.name)}</span><em>sin aprobar</em></div>`
      : `<div class="p"><span>${escHtml(sb.name)}</span><em>${prox ? 'final ' + _annFmtFecha(prox.fecha) : 'pendiente'}</em></div>`;
  }).join('');
  return filas ? `<div class="ma-mat">${filas}</div>` : '';
}

function _annMedFilaHTML(year, m, g, solo) {
  const area = QANN_COLOR[g.area] || QANN_COLOR.vida, tasa = m.clase === 'tasa' || m.clase === 'semana';
  const col = tasa ? (m.ok ? 'var(--ok)' : 'var(--danger)') : m.clase === 'tope' && !m.ok ? 'var(--danger)' : area;
  const b = m.barra, rt = b.rt;
  const bar = `<div class="ma-bar" style="--a:${col}"${rt ? ` title="${escHtml(rt.title)}"` : ''}><u style="width:${_bp(b.w)}%"></u>${b.atraso ? `<em style="left:${_bp(b.atraso.left)}%;width:${_bp(b.atraso.w)}%"></em>` : ''}${b.marca != null ? `<q${tasa ? ' class="mk"' : ''} style="left:${_bp(b.marca)}%"></q>` : ''}</div>`;
  const rotCls = m.sinDatos ? '' : m.ok ? 'ok' : m.bajo ? 'no' : '';
  // Una sola medición que cuenta (materias, sesiones, horas): el % grande de arriba ya dice el número; la fila va sin título ni raya, como la maqueta.
  return `<div class="ma-med${m.bajo ? ' late' : ''}${solo ? ' solo' : ''}" data-med="${escHtml(m.id)}" style="--sa:${area}">${solo ? '' : '<s></s>'}<div>
    ${solo ? '' : `<div class="ma-rt"><b>${escHtml(m.nombre)}</b><span class="${rotCls}">${escHtml(m.rotulo)}</span></div>`}
    ${m.sinDatos ? '' : bar}
    ${m.izq || m.der ? `<div class="ma-st"><span class="${m.izqCls}">${escHtml(m.izq)}</span><span>${escHtml(m.der)}</span></div>` : ''}
    ${m.linea ? `<div class="ma-why">${escHtml(m.linea)}</div>` : ''}${m.seguidos ? `<div class="ma-why at">${escHtml(m.seguidos)}</div>` : ''}
    ${m.link.type === 'law' && m.link.modo === 'elegidas' ? _annMatListaHTML(year, m.link) : ''}</div></div>`;
}

// Meta con varias mediciones (g.links): título, % grande con su estado, una fila por medición, leyenda y nota. Los hitos son los de siempre.
function _annBlockMultiHTML(year, g, a) {
  const n = a.meds.length, con = a.meds.some(m => m.clase === 'tasa' || m.clase === 'semana'), d = a.dias;
  const sub = [`${n} ${n === 1 ? 'medición' : 'mediciones'}`, a.cerrado ? 'año cerrado' : d ? `día ${d.pasados} de ${d.total}` : 'todavía no empezó'];
  if (con) sub.push(a.cerrado ? 'sobre todos los días habilitados del año' : 'se mide sobre los días que van pasando');
  const cls = a.estado === 'no' ? 'at' : a.estado === 'cumplida' ? 'ok' : '';
  const big = a.conteo || a.pct + '%', bigCol = a.estado === 'no' ? '#FF8DA0' : a.estado === 'cumplida' ? 'var(--ok)' : 'var(--hud-b)';
  const fallan = a.meds.filter(m => !m.ok);
  let nota = '';
  if (n >= 2 && a.estado === 'no') nota = `<b>No llegaron ${fallan.length} de ${n}:</b> ${escHtml(fallan.map(_annNombreCorto).join(' · '))}. La meta solo se da por lograda si todas llegan a su mínimo.`;
  else if (n >= 2) nota = `El % es el promedio de las ${n} (cada una contra su mínimo, tope 100%). Se cumple <b>solo si las ${n} llegan a su mínimo</b>.`;
  else if (a.meds[0].p && a.meds[0].p.elegidas && a.estado !== 'no') nota = `Se cumple <b>solo si aprobás las ${a.meds[0].c ? a.meds[0].c.t : ''}</b>. Cada final aprobado la mueve solo.`;
  const leyenda = con ? `<div class="ma-lg"><span><i style="background:#fff"></i>mínimo de la medición</span><span><i style="background:var(--ok)"></i>por encima</span><span><i style="background:var(--danger)"></i>por debajo</span></div>` : '';
  const yr = year !== String(new Date().getFullYear()) ? ` · ${year}` : '';
  return `<div class="ma-annual ma-multi" data-annual-id="${g.id}">
    <div class="ma-head"><span class="ma-lbl">Meta del año${yr}</span>${_annGenTag(g)}
      <span class="ma-acts"><button class="qobj-act-btn" onclick="openEditAnnualGoal('${g.id}')" title="Editar" aria-label="Editar meta del año">✎</button><button class="qobj-act-btn" onclick="deleteAnnualGoal('${g.id}')" title="Eliminar" aria-label="Eliminar meta del año">✕</button></span></div>
    <div class="ma-mtt"><b ${g.why ? `title="${escHtml(g.why)}"` : ''}>${escHtml(g.text)}</b></div>
    <div class="ma-sub2">${escHtml(sub.join(' · '))}</div>
    <div class="ma-hero"><b style="color:${bigCol}">${escHtml(big)}</b><span class="ma-est ${cls}">${escHtml(a.tag)}</span></div>
    ${a.meds.map(m => _annMedFilaHTML(year, m, g, n === 1 && !!m.conteo)).join('')}${leyenda}${nota ? `<div class="ma-note">${nota}</div>` : ''}${_annHitosHTML(g)}
  </div>`;
}

// Mediciones que cuentan: «7 / 8» (el dinero y lo demás muestran %).
function _annConteo(a) { return a.p && !(a.p.ritmo && a.p.ritmo.money) ? (a.p.cnt || a.p.ritmo || null) : null; }
const _annNum = n => (Math.round(n * 10) / 10).toLocaleString('es-AR');
function _annCorto(a) {
  const c = _annConteo(a);
  return c ? `${_annNum(c.v)} / ${_annNum(c.t)}${c.u === 'h' ? ' h' : ''}` : a.pct + '%';
}
function _annMoneyCorto(v) { const a = Math.abs(v); return a >= 1e6 ? '$' + _annNum(v / 1e6) + ' M' : a >= 1e3 ? '$' + Math.round(v / 1e3) + ' k' : '$' + Math.round(v); }
// Desglose por trimestre de lo sumado («T1 2 · T2 2 · T3 2 · T4 1»): la misma medición, trimestre por trimestre. Solo hasta el trimestre en curso.
function _annDesglose(year, g) { return g.link ? _annDesgloseLink(year, g.link, g.text, _qobjAltaDe(g)) : ''; }
function _annDesgloseLink(year, link, text, alta) {
  const hoy = getActiveDate(), yh = +hoy.slice(0, 4);
  const hasta = +year < yh ? 4 : +year > yh ? 0 : Math.floor((+hoy.slice(5, 7) - 1) / 3) + 1;
  const partes = [];
  for (let q = 1; q <= hasta; q++) {
    const p = qobjLinkProgress(`t${q}-${year}`, link, text, alta), c = p && (p.cnt || p.ritmo);
    if (!c) return '';
    partes.push(`T${q} ${p.ritmo && p.ritmo.money ? _annMoneyCorto(c.v) : _annNum(c.v)}`);
  }
  return partes.join(' · ');
}

function _annHitosHTML(g) {
  const ms = Array.isArray(g.milestones) ? g.milestones : [];
  return ms.length ? `<div class="ma-hitos">${ms.slice().sort((x, y) => String(x.date).localeCompare(String(y.date))).map(m =>
    `<div class="ma-hito${m.done ? ' done' : ''}"><span class="ma-hito-t">${escHtml(m.text)}</span><small>${_annFmtFecha(m.date)}</small><input type="checkbox" ${m.done ? 'checked' : ''} onchange="toggleAnnualMilestone('${g.id}','${m.id}')" aria-label="Marcar hito"></div>`).join('')}</div>` : '';
}
function _annBlockHTML(year, g) {
  const a = annualGoalProgress(year, g);
  if (a.multi) return _annBlockMultiHTML(year, g, a);
  const p = a.p, rt = a.rt, c = _annConteo(a);
  const aMano = !p && !a.hitos.total;
  const val = p ? _annCorto(a) : a.hitos.total ? `${a.hitos.done} / ${a.hitos.total} hitos` : (g.done ? 'Lograda' : '');
  const tip = a.dias && rt ? `Día ${a.dias.pasados} de ${a.dias.total} · ${rt.title}` : '';
  const bar = `<div class="ma-bar" ${tip ? `title="${escHtml(tip)}"` : ''}><u style="width:${a.pct}%"></u>${rt && rt.atras ? `<em style="left:${rt.vPct}%;width:${Math.max(0, rt.f * 100 - rt.vPct)}%"></em>` : ''}${rt ? `<q style="left:${rt.f * 100}%"></q>` : ''}</div>`;
  let izq = '', cls = '';
  if (rt) { izq = rt.atras ? 'Vas atrasado' : 'Vas al día'; cls = rt.atras ? 'at' : 'ok'; }
  else if (p && p.kind === 'pct' && p.estado) { izq = p.estado; cls = p.ok ? 'ok' : 'at'; }
  else if (a.done) { izq = 'Lograda'; cls = 'ok'; }
  const der = c ? _annDesglose(year, g) : (p ? p.label : '');
  const hitos = _annHitosHTML(g);
  const yr = year !== String(new Date().getFullYear()) ? ` · ${year}` : '';
  return `<div class="ma-annual" data-annual-id="${g.id}">
    <div class="ma-head"><span class="ma-lbl">Meta del año${yr}</span>${_annGenTag(g)}
      <span class="ma-acts"><button class="qobj-act-btn" onclick="openEditAnnualGoal('${g.id}')" title="Editar" aria-label="Editar meta del año">✎</button><button class="qobj-act-btn" onclick="deleteAnnualGoal('${g.id}')" title="Eliminar" aria-label="Eliminar meta del año">✕</button></span></div>
    <div class="ma-mtt"><b ${g.why ? `title="${escHtml(g.why)}"` : ''}>${escHtml(g.text)}</b><span>${val}</span>${aMano ? `<input type="checkbox" ${g.done ? 'checked' : ''} onchange="toggleAnnualGoal('${g.id}')" aria-label="Marcar meta del año">` : ''}</div>
    ${p || a.hitos.total ? bar : ''}
    ${izq || der ? `<div class="ma-st"><span class="${cls}">${escHtml(izq)}</span><span>${escHtml(der)}</span></div>` : ''}${hitos}
  </div>`;
}

// Los hitos de las metas del año también viven en Recordatorios y en la cinta (deadlines.js, kind 'hito'): al tocar una meta o un hito se vuelven a dibujar.
function _annRefrescarAvisos() {
  if (typeof refreshRemindersAll === 'function') refreshRemindersAll();
  if (typeof buildTickerAlerts === 'function') buildTickerAlerts();
}

// ════════════════════════════════════════════════════════
// BRÚJULA DEL AÑO (Vida arriba de todo + versión de anillos en el Consejero)
// ════════════════════════════════════════════════════════
// Una sola lectura de datos (annualCompassData) y dos presentaciones: annualCompassHTML('barras'|'anillos'). Medidas y colores de
// .foreman/maqueta-metas-anuales.html #m1. Orden de las filas = orden de carga de las metas (no salta de lugar al cambiar el avance).
// El año es el de HOY (no el del trimestre elegido en la card de Objetivos). Sin metas del año: estado vacío con botón; sin datos inventados.
const QANN_COLOR = { general: 'var(--hud)', vida: 'var(--c-vida)', finanzas: 'var(--c-finanzas)', salud: 'var(--c-salud)', conocimiento: 'var(--c-conocimiento)', ia: 'var(--c-ia)' };
const _BRJ_MESES = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const _bp = n => Math.round(n * 100) / 100;
function _annDiasHasta(iso, hoy) { const ms = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); return Math.round((ms(iso) - ms(hoy)) / 864e5); }

// seccion (opcional): solo las metas de esa sección + las generales (Brújula de Vida). Sin parámetro: todas (Consejero).
function annualCompassData(seccion) {
  const hoy = getActiveDate(), year = hoy.slice(0, 4), dias = _qobjDiasPeriodo('y-' + year);
  const metas = getAnnualGoals(year).filter(g => g && g.text && (!seccion || _annDeSeccion(g, seccion))).map(g => {
    const a = annualGoalProgress(year, g), p = a.p, rt = a.rt, ritmo = p && p.ritmo, money = !!(ritmo && ritmo.money);
    const pctKind = !!(p && p.kind === 'pct'), metaPct = pctKind && p.meta > 0 ? p.meta : 0;
    let estado = { cls: '', txt: '' }, delta = { cls: '', txt: '' };
    if (rt && rt.atras) {
      const fl = rt.falta;
      estado = { cls: 'at', txt: money ? `Atrás · $${fmtNum(fl)} para ponerte al día` : `Atrás · faltan ${fl} ${fl === 1 ? ritmo.u : ritmo.up} para ponerte al día` };
      delta = { cls: 'at', txt: '−' + (money ? (fl >= 1e6 ? _annMoneyCorto(fl) : '$' + Math.round(fl / 1e3) + ' mil') : fl + (ritmo.u === 'h' ? ' h' : '')) };
    } else if (rt) { estado = { cls: 'ok', txt: 'Vas al día' }; delta = { cls: 'ok', txt: 'al día' }; }
    else if (pctKind) { estado = { cls: 'pc', txt: (metaPct ? `Meta ${metaPct}% · ` : '') + 'sin marca de ritmo (es un %)' }; delta = { cls: 'pc', txt: 'un %' }; }
    else if (a.done) estado = { cls: 'ok', txt: 'Lograda' };
    else if (p) estado = { cls: '', txt: 'sin marca de ritmo' };
    let valor = p ? (money ? `${_annMoneyCorto(ritmo.v)} / ${_annMoneyCorto(ritmo.t)}` : _annCorto(a))
      : a.hitos.total ? `${a.hitos.done} / ${a.hitos.total} hitos` : (g.done ? 'Lograda' : 'A mano');
    let valorB = p ? (money ? a.pct + '%' : _annCorto(a) + (metaPct ? ` · meta ${metaPct}%` : '')) : valor;
    // Meta con varias mediciones (o una sola «% de los días»): la barra es el % de la meta (promedio de los progresos); con UNA tasa, la tasa con una raya en su mínimo.
    // Una sola acumulada (materias, sesiones, plata…) sigue como siempre, con su marca de ritmo.
    const unaTasa = a.multi && a.meds.length === 1 && a.meds[0].clase !== 'acum' && a.meds[0].clase !== 'tope' ? a.meds[0] : null;
    const especial = a.multi && !(a.meds.length === 1 && a.meds[0].p && !unaTasa);
    let anchoE = null, marcaE = null;
    if (especial) {
      const n = a.meds.length;
      if (unaTasa) { anchoE = _bp(unaTasa.barra.w); marcaE = { left: _bp(unaTasa.barra.marca), hud: true }; }
      else anchoE = a.pct;
      valor = a.conteo || a.pct + '%'; valorB = n > 1 ? `${a.pct}% · ${n} mediciones` : valor;
      estado = a.estado === 'cumplida' ? { cls: 'ok', txt: 'Lograda' } : a.estado === 'no' ? { cls: 'at', txt: a.tag }
        : a.bajo ? { cls: 'at', txt: a.tag } : { cls: a.ok ? 'ok' : '', txt: a.tag };
      delta = a.estado === 'cumplida' ? { cls: 'ok', txt: 'lograda' } : a.bajo ? { cls: 'at', txt: `${a.bajo} bajo el mín.` } : { cls: 'ok', txt: 'al día' };
    }
    const m = (Array.isArray(g.milestones) ? g.milestones : []).filter(x => x && !x.done && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && x.date >= hoy)
      .sort((x, y) => x.date.localeCompare(y.date))[0];
    return {
      id: g.id, text: g.text, area: QANN_COLOR[g.area] ? g.area : 'vida', color: QANN_COLOR[g.area] || QANN_COLOR.vida,
      ancho: especial ? anchoE : _bp(rt ? rt.vPct : a.pct), marca: especial ? marcaE : rt ? { left: _bp(rt.f * 100), hud: false } : metaPct ? { left: metaPct, hud: true } : null,
      atraso: !especial && rt && rt.atras ? { left: _bp(rt.vPct), w: _bp(Math.max(0, rt.f * 100 - rt.vPct)) } : null,
      valor, valorB, estado, delta,
      hito: m ? { text: m.text || 'Hito', fecha: _annFmtFecha(m.date), dias: _annDiasHasta(m.date, hoy) } : null,
    };
  });
  const proximo = metas.filter(x => x.hito).map(x => x.hito).sort((x, y) => x.dias - y.dias)[0] || null;
  const mes = +hoy.slice(5, 7), dim = new Date(+year, mes, 0).getDate();
  return { year, dias, pctAnio: dias ? Math.round(dias.pasados / dias.total * 100) : 0, mes, fMes: _bp(+hoy.slice(8) / dim * 100), metas, proximo };
}

function _brjHitoTxt(h) { return `${escHtml(h.text)} · ${h.fecha}`; }
function annualCompassHTML(modo, seccion) {
  const d = annualCompassData(seccion), diaTxt = d.dias ? `día ${d.dias.pasados} ${modo === 'anillos' ? '/' : 'de'} ${d.dias.total}` : '';
  if (!d.metas.length) {
    if (modo === 'anillos') return '';
    return `<div class="brj-ttl">◎ Brújula ${d.year} <em>sin metas</em></div><div class="brj-vacio"><span>Todavía no cargaste metas para ${d.year}.</span><button class="btn btn-ghost btn-sm" onclick="openAddAnnualGoal('vida','${d.year}')">＋ Meta del año</button></div>`;
  }
  if (modo === 'anillos') {
    const C = 113.1;
    const rings = d.metas.map(m => `<div class="brj-ring" style="--a:${m.color}"><svg viewBox="0 0 44 44" width="52" height="52" aria-hidden="true"><circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="5"/><circle cx="22" cy="22" r="18" fill="none" style="stroke:var(--a)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(m.ancho / 100 * C).toFixed(1)} ${C}" transform="rotate(-90 22 22)"/>${m.marca && !m.marca.hud ? `<line x1="22" y1="1" x2="22" y2="8" stroke="#fff" stroke-width="2" transform="rotate(${Math.round(m.marca.left * 3.6)} 22 22)"/>` : ''}</svg><div><b title="${escHtml(m.text)}">${escHtml(m.text)}</b><div class="brj-m">${escHtml(m.valorB)}</div>${m.delta.txt ? `<div class="brj-d ${m.delta.cls}">${escHtml(m.delta.txt)}</div>` : ''}</div></div>`).join('');
    const px = d.proximo, pd = px && (px.dias === 0 ? 'es hoy' : px.dias === 1 ? 'falta 1 día' : `faltan ${px.dias} días`);
    return `<div class="brj-ttl">◎ Brújula ${d.year} <em>${diaTxt}</em></div><div class="brj-rings">${rings}</div>`
      + (px ? `<div class="brj-sub" style="margin-top:14px">Próximo hito</div><div class="brj-st"><span class="hito" style="color:var(--tp)">${_brjHitoTxt(px)} · ${pd}</span></div>` : '');
  }
  const pista = _BRJ_MESES.map((l, i) => i + 1 < d.mes ? '<i class="p"></i>' : i + 1 === d.mes ? `<i class="n" style="--f:${d.fMes}%"></i>` : '<i></i>').join('');
  const filas = d.metas.map(m => `<div class="brj-mt" style="--a:${m.color}" role="button" tabindex="0" onclick="brujulaIrA('${m.area}')" onkeydown="if(event.key==='Enter')brujulaIrA('${m.area}')"><s></s><div>
    <div class="brj-mtt"><b>${escHtml(m.text)}</b><span>${escHtml(m.valor)}</span></div>
    <div class="brj-bar"><u style="width:${m.ancho}%"></u>${m.atraso ? `<em style="left:${m.atraso.left}%;width:${m.atraso.w}%"></em>` : ''}${m.marca ? `<q style="left:${m.marca.left}%"${m.marca.hud ? ' class="hud"' : ''}></q>` : ''}</div>
    ${m.estado.txt || m.hito ? `<div class="brj-st"><span class="${m.estado.cls}">${escHtml(m.estado.txt)}</span>${m.hito ? `<span class="hito">${_brjHitoTxt(m.hito)}</span>` : ''}</div>` : ''}</div></div>`).join('');
  return `<div class="brj-ttl">◎ Brújula ${d.year} <em>${d.metas.length} ${d.metas.length === 1 ? 'meta' : 'metas'}</em></div>
    <div class="brj-yrhead"><b>${d.pctAnio}%</b><span>del año · ${diaTxt}</span></div>
    <div class="brj-yr">${pista}</div><div class="brj-yrl">${_BRJ_MESES.map(l => `<span>${l}</span>`).join('')}</div>${filas}`;
}
function renderBrujulaAnual() {
  const el = document.getElementById('brujula-anual'); if (!el) return;
  try { el.innerHTML = annualCompassHTML('barras', 'vida'); } catch (e) { console.error('brújula del año', e); el.innerHTML = ''; }
}
function brujulaIrA(area) {
  if (area === 'vida' || area === 'general') { const w = document.getElementById('qobj-wrap-vida'); if (w) w.scrollIntoView({ block: 'start' }); return; }
  const btn = document.querySelector(`.nav-btn[data-tab="${area}"]`); if (btn) switchTab(area, btn);
}
// ════════════════════════════════════════════════════════
// MAPA DEL AÑO (M3 de la maqueta de metas anuales): pestaña «Año» de Planificación (planificacion-overlay.js lo dibuja)
// ════════════════════════════════════════════════════════
// Solo lectura. Una fila por meta del año y una columna por trimestre. En cada casilla: los trimestrales que aportan a la meta (annualId) con su
// estado — y = logrado, w = en curso (trimestre actual), n = no logrado (trimestre ya cerrado), '' = planeado (trimestre futuro) — y los hitos con fecha (h).
// Si el trimestre no tiene trimestrales pero la meta se mide contando, se muestra lo sumado en ese trimestre (la misma medición que el desglose «T1 2 · T2 2»).
// Sin nada de nada en un trimestre ya empezado: «Sin plan». Un trimestre futuro sin nada queda vacío.
// → { year, qActual (0 si no es el año en curso), estado ('en curso'|'cerrado'|'próximo'), metas:[{ id, text, area, color, valor, cols:[{ q, items:[{ k, t }] }] }] }
function _annMapaNum(p) {   // «33 / 50», «$0,9 M / 1,4», «38 / 50 h»: lo que lleva un trimestral que se mide contando
  const r = p && p.ritmo;
  if (!r || !(r.t > 0)) return '';
  if (r.money) return r.t >= 1e6 ? `$${_annNum(r.v / 1e6)} M / ${_annNum(r.t / 1e6)}` : `${_annMoneyCorto(r.v)} / ${_annMoneyCorto(r.t)}`;
  return `${_annNum(r.v)} / ${_annNum(r.t)}${r.u === 'h' ? ' h' : ''}`;
}
function _annMapaSumado(link, text, periodId, alta) {   // lo sumado por la meta en un trimestre, con su unidad («2 aprobadas», «52 sesiones», «$1,3 M»); '' si es 0 o no se cuenta
  const p = qobjLinkProgress(periodId, link, text, alta), c = p && (p.cnt || p.ritmo);
  if (!c || !(c.v > 0)) return '';
  if (p.ritmo && p.ritmo.money) return c.v >= 1e5 ? `$${_annNum(c.v / 1e6)} M` : _annMoneyCorto(c.v);
  if (link.type === 'law' && (link.modo === 'aprobadas' || link.modo === 'elegidas')) return `${_annNum(c.v)} ${c.v === 1 ? 'aprobada' : 'aprobadas'}`;
  return `${_annNum(c.v)} ${c.u === 'h' ? 'h' : c.v === 1 ? c.u : c.up}`;
}
function _annMapaMed(md, text, pid, tq, alta) {
  const l = md.link, corto = _annNombreCorto(md);
  if (md.clase === 'tasa') {
    const t = _annTasaDe(l, pid, text, alta);
    if (!t || !t.h) return null;
    const v = t.c / t.h * 100, ok = t.c * 100 >= md.min * t.h - 1e-9;
    return { k: ok ? 'y' : tq === 'pasado' ? 'n' : 'w', t: `${corto} ${Math.round(v)}%` };
  }
  if (md.clase === 'semana') {
    const hp = l.type === 'habit' ? _habitLinkProgress({ ...l, periodId: pid, alta }, text) : null;
    const dias = _annDiasDe(_qobjRange(pid, alta)).length, r = hp && dias ? hp.done / Math.max(1, dias / 7) : 0;
    return hp && dias ? { k: r >= md.min - 1e-9 ? 'y' : tq === 'pasado' ? 'n' : 'w', t: `${corto} ${_annNum(r)} por sem.` } : null;
  }
  const s = _annMapaSumado(l, text, pid, alta);
  return s ? { k: 'y', t: s } : null;
}
function annualMapData(year) {
  year = String(year || getActiveDate().slice(0, 4));
  const hoy = getActiveDate(), yh = hoy.slice(0, 4);
  const qActual = year === yh ? Math.floor((+hoy.slice(5, 7) - 1) / 3) + 1 : 0;
  const tiempo = q => year < yh ? 'pasado' : year > yh ? 'futuro' : q < qActual ? 'pasado' : q === qActual ? 'actual' : 'futuro';
  const pers = (S.quarterlyObjectives && S.quarterlyObjectives.periods) || [];
  const metas = getAnnualGoals(year).filter(g => g && g.text).map(g => {
    const a = annualGoalProgress(year, g);
    const valor = a.multi && !(a.meds.length === 1 && a.p) ? (a.conteo || a.pct + '%') : a.p ? _annCorto(a) : a.hitos.total ? `${a.hitos.done} / ${a.hitos.total}` : (g.done ? 'Lograda' : 'A mano');
    const hitos = (Array.isArray(g.milestones) ? g.milestones : []).filter(m => m && /^\d{4}-\d{2}-\d{2}$/.test(m.date || '')).sort((x, y) => x.date.localeCompare(y.date));
    const cols = [1, 2, 3, 4].map(q => {
      const pid = `t${q}-${year}`, tq = tiempo(q), rg = _periodDateRange(pid);
      const per = pers.find(x => x && x.id === pid);
      const items = [];
      ((per && per.objectives) || []).filter(o => o && o.annualId === g.id).forEach(o => {
        const p = o.link ? qobjLinkProgress(pid, o.link, o.text, _qobjAltaDe(o)) : null, r = p && p.ritmo;
        const logrado = !!o.done || !!(r && r.t > 0 && r.v >= r.t) || !!(p && o.link.type === 'law' && !r && p.pct >= 100);
        items.push({ k: logrado ? 'y' : tq === 'pasado' ? 'n' : tq === 'actual' ? 'w' : '', t: _annMapaNum(p) || o.text || 'Objetivo' });
      });
      // Meta con varias mediciones: una línea por medición con lo que hizo EN ESE trimestre (tasa del trimestre, ritmo semanal, lo sumado); ● si llegó al mínimo (o es contable y sumó),
      // ○ si el trimestre ya cerró sin llegar, ◐ si es el actual. Las acumuladas sin nada sumado no ensucian la casilla.
      if (!items.length && tq !== 'futuro' && a.multi) a.meds.forEach(md => { const it = _annMapaMed(md, g.text, pid, tq, _qobjAltaDe(g)); if (it) items.push(it); });
      else if (!items.length && tq !== 'futuro' && g.link) { const s = _annMapaSumado(g.link, g.text, pid); if (s) items.push({ k: 'y', t: s }); }
      const hq = hitos.filter(m => m.date >= rg[0] && m.date <= rg[1]).map(m => ({ k: 'h', t: `${m.text || 'Hito'} · ${_annFmtFecha(m.date)}` }));
      if (!items.length && !hq.length && tq !== 'futuro') items.push({ k: '', t: 'Sin plan' });
      return { q, items: items.concat(hq) };
    });
    return { id: g.id, text: g.text, area: QANN_COLOR[g.area] ? g.area : 'vida', color: QANN_COLOR[g.area] || QANN_COLOR.vida, valor, cols };
  });
  return { year, qActual, estado: year < yh ? 'cerrado' : year > yh ? 'próximo' : 'en curso', metas };
}
// ════════════════════════════════════════════════════════
// CIERRE DEL AÑO Y ARRANQUE DEL SIGUIENTE (M4 de la maqueta de metas anuales)
// ════════════════════════════════════════════════════════
// Card «✦ Cierre YYYY → YYYY+1» en Vida, arriba de la Brújula, SOLO del 15/12 al 15/1 (en el DOM no existe fuera de esa ventana).
// Tres pasos a la vez (como la maqueta): 1 Balance (logradas / no logradas con el número final) · 2 Arrastrar (las no logradas, con el objetivo
// editable) · 3 Metas del año nuevo (sugerencias solo con datos reales). Nada se crea hasta «Confirmar N metas». El avance «paso N de 3» es solo un
// indicador de hasta dónde tocaste. Estado: S.annualClosings = { 'YYYY': { paso, descartado, confirmadoAt, creadas } } (clave de primer nivel: sincroniza
// por el camino genérico, igual que annualGoals). El borrador (qué se arrastra, con qué número, qué sugerencias) vive en memoria hasta confirmar.
// FASES (la fecha sale SIEMPRE de getActiveDate): 'dic' = 15/12–31/12 del año que se cierra: el año NO terminó, lo que no llegó es «En curso · NN%» (con lo que falta)
// y la columna 2 no propone arrastrar nada; 'ene' = 1/1–15/1: balance final («No conseguida») + arrastre. En el estado se guarda en qué fase se confirmó/descartó
// (fase:'dic'|'ene'): un confirmar/descartar de diciembre NO cierra la card de enero (vuelve UNA vez con el balance final y el arrastre); uno de enero cierra todo.
// Estados viejos (sin fase) = definitivos.
// Reglas: «lograda» = hecha a mano, o avance >= objetivo (en % de días: % >= meta; en topes de gasto: no pasarse). Las sugerencias usan la MISMA
// medición que las metas (qobjLinkProgress con el período 'y-YYYY'); sin datos de algo, no se sugiere.
function cierreAnualVentana(hoy) {   // → año que se cierra ('2026') o null
  hoy = hoy || getActiveDate();
  const y = +hoy.slice(0, 4), md = hoy.slice(5);
  return md >= '12-15' ? String(y) : md <= '01-15' ? String(y - 1) : null;
}
function _cieEstado(year, crear) {
  if (!S.annualClosings || typeof S.annualClosings !== 'object' || Array.isArray(S.annualClosings)) { if (!crear) return {}; S.annualClosings = {}; }
  if (!S.annualClosings[year] || typeof S.annualClosings[year] !== 'object') { if (!crear) return {}; S.annualClosings[year] = { paso: 1 }; }
  return S.annualClosings[year];
}
function _cieFase(year) { return +getActiveDate().slice(0, 4) === +year ? 'dic' : 'ene'; }
// ¿ya hizo su trabajo el confirmar/descartar guardado? Los de diciembre solo valen en diciembre; los de enero (y los viejos, sin fase) valen siempre.
function _cieCerrado(e, fase) { return !!(e.descartado || e.confirmadoAt) && (fase === 'dic' || e.fase !== 'dic'); }
let _cieDraft = null;   // { year, drag:{ [metaId]: { on, val } }, sug:{ [clave]: bool }, init }

// Una línea por meta del año: lograda o no, y el número final.
// Lo que falta de una meta que todavía corre («faltan 6 sesiones», «te faltan $0,2 M»); '' si no se puede calcular (varias mediciones, a mano...).
function _cieFalta(a, p) {
  if (p && p.kind === 'pct') { const n = Math.ceil(p.meta - p.val - 1e-9); return n > 0 ? `faltan ${n} ${n === 1 ? 'punto' : 'puntos'}` : ''; }
  const c = p && (p.cnt || p.ritmo);
  if (c && c.money) return c.t > c.v ? `te faltan ${_annMoneyCorto(c.t - c.v)}` : '';
  if (c && c.t > c.v) { const n = c.t - c.v; return `faltan ${_annNum(n)} ${c.u === 'h' ? 'h' : n === 1 ? c.u : c.up || c.u}`; }
  if (!p && a.hitos.total && a.hitos.done < a.hitos.total) { const n = a.hitos.total - a.hitos.done; return `faltan ${n} ${n === 1 ? 'hito' : 'hitos'}`; }
  return '';
}
function _cieBalance(year) {
  const dic = _cieFase(year) === 'dic';   // el año no terminó: lo que no llegó está «En curso»
  return getAnnualGoals(year).filter(g => g && g.text).map(g => {
    const a = annualGoalProgress(year, g), p = a.p, c = _annConteo(a);
    if (a.multi) {   // varias mediciones: lograda solo si TODAS llegaron; «No conseguida · NN%» (o 7/8) y cuáles no llegaron
      const ok = a.ok || !!g.done, num = a.conteo ? a.conteo.replace(/ /g, '') : a.pct + '%';
      if (dic && !ok) return { g, a, p, ok, curso: true, num: 'En curso · ' + a.pct + '%', fallan: a.meds.filter(m => !m.ok).map(_annNombreCorto) };
      return { g, a, p, ok, num: ok ? num + ' ✓' : 'No conseguida · ' + num, fallan: ok ? [] : a.meds.filter(m => !m.ok).map(_annNombreCorto) };
    }
    let ok;
    if (p && p.kind === 'pct') ok = p.meta > 0 ? p.val >= p.meta : false;
    else if (p && p.exceeded !== undefined) ok = !p.exceeded;
    else ok = a.done;
    ok = ok || !!g.done;
    if (dic && !ok && !(p && p.exceeded)) return { g, a, p, ok, curso: true, num: 'En curso' + (p || a.hitos.total ? ' · ' + a.pct + '%' : ''), falta: _cieFalta(a, p) };   // un tope de gasto pasado ya no se recupera: queda como no conseguida
    let num;
    if (p && p.kind === 'pct') num = p.val + '%';
    else if (p && p.ritmo && p.ritmo.money) num = _annMoneyCorto(p.ritmo.v);
    else if (c) num = (ok ? `${_annNum(c.v)} / ${_annNum(c.t)}` : _annNum(c.v)) + (c.u === 'h' ? ' h' : '');
    else if (p) num = a.pct + '%';
    else if (a.hitos.total) num = `${a.hitos.done} / ${a.hitos.total} hitos`;
    else num = ok ? 'Lograda' : 'Sin lograr';
    return { g, a, p, ok, num: num + (ok ? ' ✓' : '') };
  });
}
// Redondeo «limpio» hacia arriba. Conteos: paso 10 desde 100, 5 desde 20, 1 abajo. %: de a 5. Plata: medio escalón de su orden de magnitud (5 M → 0,5 M).
function _cieNiceStep(t, pct, money) {
  return pct ? 5 : money ? Math.pow(10, Math.floor(Math.log10(t))) / 2 : t >= 100 ? 10 : t >= 20 ? 5 : 1;
}
// Objetivo propuesto al arrastrar: lo alcanzado redondeado hacia arriba al próximo número limpio, sin pasar el objetivo original.
// Sin nada alcanzado (o sin forma de medirlo) no se inventa nada: queda el objetivo original.
function _cieDefecto(v, t, pct, money) {
  if (!(v > 0) || v >= t) return t;
  const paso = _cieNiceStep(t, pct, money);
  return Math.min(t, Math.ceil(v / paso - 1e-9) * paso);
}
// Meta nueva a partir de lo hecho: un 10 % más, redondeado hacia arriba (171 → 190, 17 → 20; de a 10 desde 100, de a 5 desde 10, de a 1 abajo).
function _cieMeta(n, money) {
  const x = n * 1.1, paso = money ? _cieNiceStep(x, false, true) : x >= 100 ? 10 : x >= 10 ? 5 : 1;
  return Math.ceil(x / paso - 1e-9) * paso;
}
function _cieKey(l) { return !l ? '' : l.type === 'finance' ? 'finance:' + l.metric : l.type; }
// Lo que se puede ajustar de una no lograda: { t, v, pct, money, esc, hs } o null (a mano, con hitos, finales sueltos...).
function _cieAjuste(r) {
  const l = r.g.link, t = l ? +l.target : 0;
  if (!l || !(t > 0)) return null;
  if (r.a && r.a.multi && !(r.a.meds.length === 1 && r.a.meds[0].clase === 'acum')) return null;   // varias mediciones, tasas o materias elegidas: se arrastran tal cual
  const p = r.p, pct = !!(p && p.kind === 'pct') || l.type === 'sleep' || l.type === 'habit', money = l.type === 'finance' && ['superavit', 'ingreso', 'gasto_total', 'gasto', 'patrimonio', 'cuenta'].includes(l.metric);
  const v = p ? (p.kind === 'pct' ? p.val : p.ritmo ? p.ritmo.v : null) : null;
  return { t, v, pct, money, esc: money && t >= 1e6 ? 1e6 : 1, hs: l.type === 'estudio' ? ' h' : '' };
}

// Sugerencias del año que arranca: solo con datos reales del año que cierra. Cada una: { key, title, small, area, link }.
function _cieSugerencias(year, excluidas) {
  const out = [], plural = (n, s, p) => n === 1 ? s : p;
  const add = s => { if (!excluidas.has(s.key)) out.push(s); };
  // Materias: promedio de finales aprobados por año calendario (desde el primer año con aprobadas hasta el que cierra).
  const porAnio = {}; let pend = 0;
  ((S.lawProgress && S.lawProgress.years) || []).forEach(y => ((y && y.subjects) || []).forEach(sb => {
    if (!sb) return;
    if (sb.done) { if (sb.doneAt) { const ay = sb.doneAt.slice(0, 4); if (+ay <= +year) porAnio[ay] = (porAnio[ay] || 0) + 1; } } else pend++;
  }));
  const ays = Object.keys(porAnio).map(Number);
  if (ays.length && pend > 0) {
    const avg = ays.reduce((s, y) => s + porAnio[y], 0) / (+year - Math.min(...ays) + 1), base = Math.max(1, Math.ceil(avg - 1e-9));
    const recibirme = pend <= base + 1, n = recibirme ? pend : Math.min(base, pend);
    add({ key: 'law', title: `${recibirme ? 'Recibirme' : 'Aprobar'}: ${n} ${plural(n, 'materia', 'materias')}`, small: `Llevás ${_annNum(avg)} por año en promedio`, area: 'conocimiento', link: { type: 'law', modo: 'aprobadas', target: n } });
  }
  // Libros leídos con fecha de fin dentro del año.
  const libros = (((S.libros && S.libros.items) || []).filter(b => b && b.estado === 'leido' && String(b.fin || '').slice(0, 4) === year)).length;
  if (libros > 0) add({ key: 'libros', title: `Leer ${_cieMeta(libros)} libros`, small: `En ${year} ${plural(libros, 'leíste 1', 'leíste ' + libros)}`, area: 'conocimiento', link: null });
  const medir = (link) => { const p = qobjLinkProgress('y-' + year, link, ''); return p && p.ritmo ? p.ritmo.v : 0; };
  const ses = medir({ type: 'gym', target: 1 });
  if (ses > 0) { const t = _cieMeta(ses); add({ key: 'gym', title: `Entrenar ${t} veces`, small: `Entrenaste ${_annNum(ses)} ${plural(ses, 'vez', 'veces')} → ¿${t}?`, area: 'salud', link: { type: 'gym', metric: 'sesiones', target: t } }); }
  const sup = medir({ type: 'finance', metric: 'superavit', target: 1 });
  if (sup > 0) { const t = _cieMeta(sup, true); add({ key: 'finance:superavit', title: `Superávit ${_annMoneyCorto(t)}`, small: `Tu superávit de ${year} fue ${_annMoneyCorto(sup)}`, area: 'finanzas', link: { type: 'finance', metric: 'superavit', target: t } }); }
  const hs = medir({ type: 'estudio', target: 1 });
  if (hs > 0) { const t = _cieMeta(hs); add({ key: 'estudio', title: `Estudiar ${t} h`, small: `En ${year} estudiaste ${_annNum(hs)} h`, area: 'conocimiento', link: { type: 'estudio', target: t } }); }
  return out;
}

function _annSinId(l) { const { id, ...resto } = l; return resto; }
function _annArrastrarLinks(g, nuevoObjetivo) {
  const years = (S.lawProgress && S.lawProgress.years) || [], out = [];
  _annLinks(g).forEach(l => {
    let c = { ..._annSinId(l), id: _annNewId('m') };
    if (l.type === 'law' && l.modo === 'elegidas') {
      const falta = (l.subjects || []).filter(s => { const y = years.find(y => y.id === s.yearId), sb = y && (y.subjects || []).find(x => x.id === s.subId); return sb && !sb.done; });
      if (!falta.length) return;
      c = { ...c, subjects: falta.map(s => ({ ...s })) };
    } else if (nuevoObjetivo != null) c.target = nuevoObjetivo;
    out.push(c);
  });
  return out;
}
// Texto de la meta con el número nuevo (si el objetivo viejo figuraba como número suelto en el texto: «Entrenar 200 veces» → «Entrenar 190 veces»).
function _cieTextoNuevo(text, viejo, nuevo) {
  if (!(viejo > 0) || viejo === nuevo) return text;
  const re = new RegExp('(^|[^\\d.,:])' + String(_annNum(viejo)).replace(/[.,]/g, '[.,]') + '(?![\\d:]|[.,]\\d)', 'g');
  return String(text).replace(re, (m, pre) => pre + _annNum(nuevo));
}

function _cieCap(y1) { return Math.max(0, QANN_MAX - getAnnualGoals(y1).length); }
// Arma (o completa) el borrador y devuelve { bal, drags, sugs, cap, n }.
function _cieModelo(year) {
  const y1 = String(+year + 1), bal = _cieBalance(year);
  if (!_cieDraft || _cieDraft.year !== year) _cieDraft = { year, drag: {}, sug: {}, init: false };
  const dr = _cieDraft, drags = [];
  const fase = _cieFase(year), noOk = bal.filter(r => !r.ok);
  bal.forEach(r => {
    if (r.ok || (fase === 'dic' && r.curso)) return;   // en diciembre no se propone arrastrar lo que todavía puede llegar
    const aj = _cieAjuste(r);
    if (!dr.drag[r.g.id]) dr.drag[r.g.id] = { on: true, val: aj ? _cieDefecto(aj.v, aj.t, aj.pct, aj.money) : null };
    drags.push({ r, aj, d: dr.drag[r.g.id] });
  });
  const excl = new Set(noOk.map(r => _cieKey(r.g.link)).filter(Boolean));
  getAnnualGoals(y1).forEach(g => { if (g && (g.sugKey || g.link)) excl.add(g.sugKey || _cieKey(g.link)); });
  const sugs = _cieSugerencias(year, excl), cap = _cieCap(y1);
  if (!dr.init) { let libre = cap - drags.filter(x => x.d.on).length; sugs.forEach(s => { dr.sug[s.key] = libre > 0; if (libre > 0) libre--; }); dr.init = true; }
  sugs.forEach(s => { s.on = !!dr.sug[s.key]; });
  return { y1, fase, bal, drags, sugs, cap, n: drags.filter(x => x.d.on).length + sugs.filter(s => s.on).length };
}

function _cieHechoHTML(year, y1, est) {
  const lista = getAnnualGoals(y1).filter(g => g && (g.fromId || g.sugKey)).map(g => `<div class="cie-ln"><span>${escHtml(g.text)}</span></div>`).join('');
  return `<div class="brj-ttl">✦ Cierre ${year} → ${y1} <em>listo</em></div>
    <div class="cie-hecho"><p class="cie-mut">Listo: creaste ${est.creadas || 0} ${est.creadas === 1 ? 'meta' : 'metas'} para ${y1}.</p>${lista}
    <div class="cie-btnrow"><button type="button" class="cie-btn" onclick="cierreAnualDescartar()">Listo</button></div></div>`;
}

function cierreAnualHTML(year) {
  const est = _cieEstado(year), y1 = String(+year + 1);
  if (est.confirmadoAt && _cieCerrado(est, _cieFase(year))) return _cieHechoHTML(year, y1, est);
  const M = _cieModelo(year), hayOk = M.bal.some(r => r.ok), dic = M.fase === 'dic';
  const paso = Math.max(est.paso || 1, M.bal.length ? 1 : 3);
  const col1 = M.bal.length
    ? M.bal.map(r => `<div class="cie-ln"><span>${escHtml(r.g.text)}${r.fallan && r.fallan.length ? `<small class="cie-falla${r.curso ? ' curso' : ''}">${r.curso ? 'Falta' : 'No llegó'}: ${escHtml(r.fallan.join(' · '))}</small>` : r.falta ? `<small class="cie-falla curso">${escHtml(r.falta)}</small>` : ''}</span><em class="${r.ok ? 'ok' : r.curso ? 'curso' : 'no'}">${escHtml(r.num)}</em></div>`).join('')
    : `<p class="cie-mut">No cargaste metas para ${year}.</p>`;
  const col2 = M.drags.map(({ r, aj, d }) => {
    const nm = escHtml(r.g.text), cb = `<input type="checkbox" class="cie-cb" ${d.on ? 'checked' : ''} onchange="cierreAnualToggleDrag('${r.g.id}')" aria-label="Pasar «${escHtml(r.g.text)}» a ${y1}">`;
    const cambio = aj
      ? `${aj.pct ? aj.t + '%' : aj.money ? _annMoneyCorto(aj.t) : _annNum(aj.t) + aj.hs} → ${aj.money ? '$' : ''}<input class="cie-in" type="number" inputmode="decimal" step="any" min="0"${aj.pct ? ' max="100"' : ''} value="${d.val / aj.esc}" style="width:${Math.max(3, String(d.val / aj.esc).length + 1)}ch" ${d.on ? '' : 'disabled'} oninput="cierreAnualVal('${r.g.id}',this.value,${aj.esc})" aria-label="Nuevo objetivo de «${escHtml(r.g.text)}»">${aj.pct ? '%' : aj.money ? (aj.esc > 1 ? ' M' : '') : aj.hs}`
      : 'igual';
    return `<div class="cie-ln${d.on ? '' : ' off'}"><span>${nm}</span><em>${cambio}</em>${cb}</div>`;
  }).join('')
    + (dic ? `<p class="cie-nota">Lo que no llegue al 31/12 lo vas a poder pasar a ${y1} desde el 1/1.</p>` : '')
    + (!dic && M.bal.length && !M.drags.length ? '<p class="cie-nota">Lograste todas: no queda nada por arrastrar.</p>' : '')
    + (!dic && hayOk ? '<p class="cie-nota">Las lograste: quedan en el historial del año.</p>' : '');
  const col3 = (M.sugs.length ? M.sugs.map(s => `<div class="cie-sug${s.on ? '' : ' off'}" data-sug="${s.key}"><div><span class="cie-sug-t">${escHtml(s.title)}</span><small>${escHtml(s.small)}</small></div><input type="checkbox" class="cie-cb" ${s.on ? 'checked' : ''} onchange="cierreAnualToggleSug('${s.key}')" aria-label="Sumar «${escHtml(s.title)}» a ${y1}"></div>`).join('')
    : `<p class="cie-mut">No hay datos de ${year} para sugerir metas.</p>`);
  const pasado = M.n > M.cap, ya = getAnnualGoals(y1).length;
  const aviso = pasado ? `<p class="cie-aviso" role="alert">Son ${M.n} y el máximo es ${QANN_MAX} por año${ya ? ` (ya tenés ${ya} en ${y1})` : ''}. Sacá ${M.n - M.cap}.</p>` : '';
  return `<div class="brj-ttl">✦ Cierre ${year} → ${y1} <span class="cie-r"><em>paso ${paso} de 3</em><button type="button" class="cie-x" onclick="cierreAnualDescartar()" title="Descartar el cierre" aria-label="Descartar el cierre">✕</button></span></div>
    <div class="cie-steps">
      <div class="cie-stp"><h4>1 · Balance ${year}</h4>${col1}</div>
      <div class="cie-stp"><h4>2 · Arrastrar a ${y1}</h4>${col2}</div>
      <div class="cie-stp"><h4>3 · Metas ${y1}</h4>${col3}${aviso}
        <div class="cie-btnrow"><button type="button" class="cie-btn" ${M.n === 0 || pasado ? 'disabled' : ''} onclick="cierreAnualConfirmar()">Confirmar ${M.n} ${M.n === 1 ? 'meta' : 'metas'}</button></div></div>
    </div>`;
}

function renderCierreAnual() {
  const ancla = document.getElementById('brujula-anual');
  let el = document.getElementById('cierre-anual');
  const year = cierreAnualVentana();
  if (!ancla || !year || (_cieEstado(year).descartado && _cieCerrado(_cieEstado(year), _cieFase(year)))) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'cierre-anual'; el.className = 'brj cie';
    el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Cierre del año');
    ancla.parentNode.insertBefore(el, ancla);
  }
  try { el.innerHTML = cierreAnualHTML(year); } catch (e) { console.error('cierre del año', e); el.remove(); }
}
function cierreAnualIr() {   // desde la Revisión semanal
  const btn = document.querySelector('.nav-btn[data-tab="vida"]'); if (btn) switchTab('vida', btn);
  renderCierreAnual();
  const el = document.getElementById('cierre-anual'); if (el) el.scrollIntoView({ block: 'start' });
}
function _cieTocar(paso) {   // sube el indicador «paso N de 3» hasta donde tocaste
  const year = cierreAnualVentana(); if (!year) return null;
  const e = _cieEstado(year, true);
  if ((e.paso || 1) < paso) { e.paso = paso; saveState(); }
  return year;
}
function cierreAnualToggleDrag(id) {
  const year = _cieTocar(2), d = year && _cieDraft && _cieDraft.drag[id]; if (!d) return;
  d.on = !d.on; renderCierreAnual();
}
function cierreAnualVal(id, raw, esc) {
  const year = _cieTocar(2), d = year && _cieDraft && _cieDraft.drag[id]; if (!d) return;
  const x = parseFloat(String(raw).replace(',', '.'));
  d.val = x > 0 ? (esc > 1 ? Math.round(x * esc) : Math.round(x * 10) / 10) : 0;
}
function cierreAnualToggleSug(key) {
  const year = _cieTocar(3); if (!year || !_cieDraft) return;
  _cieDraft.sug[key] = !_cieDraft.sug[key]; renderCierreAnual();
}
function cierreAnualDescartar() {
  const year = cierreAnualVentana(); if (!year) return;
  const e = _cieEstado(year, true), antes = !!e.descartado, antesFase = e.fase;
  e.descartado = true; e.fase = _cieFase(year); saveState(); renderCierreAnual();
  if (window.CMUndo) CMUndo.registrar({
    descripcion: 'Cierre del año descartado',
    deshacer: () => { const x = _cieEstado(year, true); x.descartado = antes; if (antesFase === undefined) delete x.fase; else x.fase = antesFase; saveState(); renderCierreAnual(); }
  });
}
function cierreAnualConfirmar() {
  const year = cierreAnualVentana(); if (!year) return;
  const M = _cieModelo(year), y1 = M.y1, nuevas = [];
  for (const { r, aj, d } of M.drags) {
    if (!d.on) continue;
    const g = r.g;
    if (r.a && r.a.multi) {   // varias mediciones: se copian con ids nuevos; de las materias elegidas pasan solo las que faltan; una sola acumulada puede cambiar de objetivo
      let v = null;
      if (aj) { v = d.val; if (!(v > 0)) { showToast(`Revisá el número de «${g.text}».`, 3000); return; } }
      const links = _annArrastrarLinks(g, v);
      nuevas.push({ id: _annNewId('a'), text: aj ? _cieTextoNuevo(g.text, Math.round(aj.t * 100) / 100 / (aj.money && aj.esc > 1 ? aj.esc : 1), v / (aj.money && aj.esc > 1 ? aj.esc : 1)) : g.text, area: g.area, why: g.why || '', link: links[0] ? _annSinId(links[0]) : null, links, done: false, milestones: [], fromId: g.id });
    } else if (aj) {
      const v = d.val;
      if (!(v > 0) || (aj.pct && v > 100)) { showToast(`Revisá el número de «${g.text}».`, 3000); return; }
      const t = Math.round(aj.t * 100) / 100, sc = aj.money && aj.esc > 1 ? aj.esc : 1;
      nuevas.push({ id: _annNewId('a'), text: _cieTextoNuevo(g.text, t / sc, v / sc), area: g.area, why: g.why || '', link: { ...g.link, target: v }, done: false, milestones: [], fromId: g.id });
    } else nuevas.push({ id: _annNewId('a'), text: g.text, area: g.area, why: g.why || '', link: g.link ? { ...g.link } : null, done: false, milestones: [], fromId: g.id });
  }
  M.sugs.forEach(s => { if (s.on) nuevas.push({ id: _annNewId('a'), text: s.title, area: s.area, why: '', link: s.link ? { ...s.link } : null, done: false, milestones: [], sugKey: s.key }); });
  if (!nuevas.length) return;
  const lista = _annList(y1);
  if (lista.length + nuevas.length > QANN_MAX) { showToast(`Son ${lista.length + nuevas.length} y el máximo es ${QANN_MAX} por año.`, 3500); return; }
  nuevas.forEach(g => lista.push(g));
  const fase = _cieFase(year), e = _cieEstado(year, true), previo = { paso: e.paso, confirmadoAt: e.confirmadoAt, creadas: e.creadas, descartado: e.descartado, fase: e.fase };
  const base = previo.confirmadoAt && previo.fase === 'dic' ? (previo.creadas || 0) : 0;   // lo ya creado en diciembre cuenta en el «Listo» de enero
  e.paso = fase === 'dic' ? 1 : 3; e.confirmadoAt = new Date().toISOString(); e.creadas = base + nuevas.length; e.fase = fase; e.descartado = false;   // paso 1 tras diciembre: enero vuelve a empezar desde el balance
  _cieDraft = null;
  saveState(); renderQuarterlyObjectives(); renderCierreAnual(); _annRefrescarAvisos();
  if (window.CMUndo) CMUndo.registrar({
    descripcion: `Cierre del año: ${nuevas.length} ${nuevas.length === 1 ? 'meta creada' : 'metas creadas'}`,
    deshacer: () => {
      const l = _annList(y1), ids = new Set(nuevas.map(g => g.id));
      for (let i = l.length - 1; i >= 0; i--) if (ids.has(l[i].id)) l.splice(i, 1);
      const x = _cieEstado(year, true); x.paso = previo.paso; x.confirmadoAt = previo.confirmadoAt; x.creadas = previo.creadas; x.descartado = previo.descartado; x.fase = previo.fase;
      if (x.confirmadoAt === undefined) { delete x.confirmadoAt; delete x.creadas; }
      if (x.descartado === undefined) delete x.descartado;
      if (x.fase === undefined) delete x.fase;
      saveState(); renderQuarterlyObjectives(); renderCierreAnual(); _annRefrescarAvisos();
    }
  });
}

function toggleAnnualGoal(id) {
  const f = _annFind(id); if (!f) return;
  f.goal.done = !f.goal.done;
  saveState(); renderQuarterlyObjectives(); _annRefrescarAvisos();
}
function toggleAnnualMilestone(id, mid) {
  const f = _annFind(id); if (!f) return;
  const m = (f.goal.milestones || []).find(x => x.id === mid); if (!m) return;
  m.done = !m.done;
  saveState(); renderQuarterlyObjectives(); _annRefrescarAvisos();
}

// ── Crear / editar / borrar ──────────────────────────────────────
let _agoalEditId = null, _agoalYear = null, _agoalArea = null, _agoalHitos = [];
const _agoalPickArea = () => _agoalArea === 'general' ? 'vida' : _agoalArea;   // una meta general se mide con los hábitos de Vida

function openAddAnnualGoal(tabName, yearArg) {
  const year = yearArg || _annActiveYear();
  if (getAnnualGoals(year).length >= QANN_MAX) { showToast(`Ya tenés ${QANN_MAX} metas para ${year}: es el máximo.`, 3500); return; }
  _openAnnualGoalModal(year, tabName, null);
}
function openEditAnnualGoal(id) { const f = _annFind(id); if (f) _openAnnualGoalModal(f.year, f.goal.area, f.goal); }
function _openAnnualGoalModal(year, area, g) {
  _agoalYear = year; _agoalEditId = g ? g.id : null; _agoalArea = area;
  _agoalHitos = g ? (g.milestones || []).map(m => ({ ...m })) : [];
  document.getElementById('agoal-title').textContent = `${g ? 'Editar meta' : 'Nueva meta'} del año · ${year}`;
  document.querySelector('#modal-annual-goal .modal').style.setProperty('--c2', 'var(--c-' + area + ', var(--hud))');
  document.getElementById('agoal-text').value = g ? g.text : '';
  document.getElementById('agoal-why').value = g ? (g.why || '') : '';
  const sel = document.getElementById('agoal-area');
  sel.innerHTML = Object.keys(QANN_AREA).map(k => `<option value="${k}" ${k === area ? 'selected' : ''}>${QANN_AREA[k]}</option>`).join('');
  // gym «% de los días» / «por semana» (medía con el plan y las sesiones): ahora se mide con el hábito de ese entrenamiento → se abre como hábito sin elegir.
  const aHabito = l => l.type === 'gym' && (l.metric === 'dias' || l.metric === 'semana') ? { type: 'habit', section: area === 'general' ? 'vida' : area, habitId: '', target: l.target, ...(l.metric === 'semana' ? { metric: 'semana' } : {}) } : l;
  _agoalMeds = g ? _annLinks(g).map(l => { const x = aHabito(l); return { id: l.id || _annNewId('m'), kind: x.type, link: x }; }) : [{ id: _annNewId('m'), kind: '', link: null }];
  _agoalRenderMeds();
  document.getElementById('agoal-save-btn').textContent = g ? 'Guardar' : 'Agregar';
  _agoalRenderHitos();
  openModal('modal-annual-goal');
}
// Mediciones de la ventana: [{ id, kind, link }] en memoria; el DOM se relee (_agoalSnapshot) antes de cada redibujo. La primera usa el prefijo 'agoal-link' de siempre.
let _agoalMeds = [];
const AGOAL_MAX_MEDS = 6;
const _agoalPref = i => i === 0 ? 'agoal-link' : 'agoal-m' + i;
function _agoalSnapshot() {
  _agoalMeds = _agoalMeds.map((m, i) => { const k = document.getElementById(_agoalPref(i) + '-kind'); if (!k) return m; return { id: m.id, kind: k.value, link: k.value ? qobjReadLinkFromPicker(_agoalPref(i), _agoalPickArea()) : null }; });
}
function _agoalMedHTML(i, m) {
  const p = _agoalPref(i), order = QOBJ_KIND_ORDER[_agoalPickArea()] || QOBJ_KIND_ORDER.vida, cur = QOBJ_KIND_LABEL[m.kind] ? m.kind : '';
  return `<div class="ma-med-ed" data-i="${i}">
    <div class="ma-med-h"><h4>Medición ${i + 1}</h4><button type="button" class="ma-rm" onclick="_agoalMedDel(${i})" aria-label="Quitar la medición ${i + 1}">Quitar ✕</button></div>
    <div class="qobj-link-picker">
      <select class="inp" id="${p}-kind" data-tab="${_agoalPickArea()}" style="width:100%;margin-bottom:8px" onchange="_qobjLinkKindChange('${p}')" aria-label="Tipo de la medición ${i + 1}">
        <option value="">Sin medición (a mano)</option>
        ${order.map(k => `<option value="${k}" ${cur === k ? 'selected' : ''}>${QOBJ_KIND_LABEL[k]}</option>`).join('')}
      </select>
      <div id="${p}-kind-sub">${qobjKindSubHTML(p, _agoalPickArea(), cur, m.link)}</div>
    </div></div>`;
}
function _agoalRenderMeds() {
  const n = _agoalMeds.length, wrap = document.getElementById('agoal-link-wrap');
  wrap.innerHTML = `<div class="ma-sub">Mediciones <span class="ma-sub-n">· ${n}</span></div>${_agoalMeds.map((m, i) => _agoalMedHTML(i, m)).join('')}
    <button type="button" class="ma-addmed" onclick="_agoalMedAdd()" ${n >= AGOAL_MAX_MEDS ? 'disabled' : ''}>＋ Agregar medición</button>
    ${n ? `<p class="ma-hint">${n > 1 ? `Se cumple <b>solo si las ${n} llegan a su mínimo</b>. El % que ves es el promedio.` : 'Se cumple cuando llega a su mínimo.'}</p><p class="ma-hint">Las de «% de los días» se miden sobre los días que van pasando, sin contar descansos.</p>` : '<p class="ma-hint">Sin mediciones: la marcás a mano o con hitos.</p>'}`;
}
function _agoalMedAdd() { _agoalSnapshot(); if (_agoalMeds.length >= AGOAL_MAX_MEDS) return; _agoalMeds.push({ id: _annNewId('m'), kind: '', link: null }); _agoalRenderMeds(); }
function _agoalMedDel(i) { _agoalSnapshot(); _agoalMeds.splice(i, 1); _agoalRenderMeds(); }
function _agoalAreaChange() {
  _agoalSnapshot();
  _agoalArea = document.getElementById('agoal-area').value;
  document.querySelector('#modal-annual-goal .modal').style.setProperty('--c2', 'var(--c-' + _agoalArea + ', var(--hud))');
  _agoalRenderMeds();
}
function _agoalRenderHitos() {
  document.getElementById('agoal-hitos').innerHTML = _agoalHitos.map((h, i) => `<div class="ma-hito-edit">
    <input class="inp" placeholder="Hito (ej: Rendir Civil III)" value="${escHtml(h.text || '')}" oninput="_agoalHitoSet(${i},'text',this.value)">
    <input class="inp" type="date" value="${h.date || ''}" oninput="_agoalHitoSet(${i},'date',this.value)" aria-label="Fecha del hito">
    <button type="button" class="qobj-act-btn" onclick="_agoalHitoDel(${i})" title="Quitar hito" aria-label="Quitar hito">✕</button>
  </div>`).join('');
}
function _agoalHitoSet(i, k, v) { if (_agoalHitos[i]) _agoalHitos[i][k] = v; }
function _agoalHitoAdd() { _agoalHitos.push({ id: _annNewId('h'), text: '', date: '', done: false }); _agoalRenderHitos(); }
function _agoalHitoDel(i) { _agoalHitos.splice(i, 1); _agoalRenderHitos(); }

function saveAnnualGoal() {
  const text = document.getElementById('agoal-text').value.trim();
  if (!text || !_agoalYear) return;
  const area = document.getElementById('agoal-area').value;
  const why = document.getElementById('agoal-why').value.trim();
  const hitos = _agoalHitos.filter(h => (h.text || '').trim());
  if (hitos.some(h => !/^\d{4}-\d{2}-\d{2}$/.test(h.date || ''))) { showToast('Poné la fecha de cada hito.', 3000); return; }
  _agoalSnapshot();
  const links = [];
  for (let i = 0; i < _agoalMeds.length; i++) {
    const m = _agoalMeds[i];
    if (!m.kind) continue;
    if (!m.link) { showToast(`Completá la medición ${i + 1}.`, 3000); return; }
    links.push({ ...m.link, id: m.id });
  }
  const link = links.length ? _annSinId(links[0]) : null;   // g.link = links[0]: un dispositivo con la versión vieja sigue mostrando algo
  const milestones = hitos.map(h => ({ id: h.id || _annNewId('h'), text: h.text.trim(), date: h.date, done: !!h.done }));
  const f = _agoalEditId ? _annFind(_agoalEditId) : null;
  if (f) {
    Object.assign(f.goal, { text, area, why, link, links, milestones });
  } else {
    const list = _annList(_agoalYear);
    if (list.length >= QANN_MAX) { showToast(`Ya tenés ${QANN_MAX} metas para ${_agoalYear}: es el máximo.`, 3500); return; }
    list.push({ id: _annNewId('a'), text, area, why, link, links, done: false, milestones, creado: getActiveDate() });   // creado: desde ahí cuenta (ALTA-1)
  }
  saveState(); closeModal('modal-annual-goal'); renderQuarterlyObjectives(); _annRefrescarAvisos();
}

function deleteAnnualGoal(id) {
  const f = _annFind(id); if (!f) return;
  const pers = (S.quarterlyObjectives && S.quarterlyObjectives.periods) || [];
  const cuelgan = [];
  pers.forEach(per => (per.objectives || []).forEach(o => { if (o.annualId === id) cuelgan.push([per.id, o.id]); }));
  if (!confirm(`¿Borrar la meta del año «${f.goal.text}»?` + (cuelgan.length ? ` Los ${cuelgan.length} objetivos trimestrales que aportan a ella quedan sueltos.` : ''))) return;
  const list = _annList(f.year), idx = list.indexOf(f.goal);
  if (idx >= 0) list.splice(idx, 1);
  cuelgan.forEach(([pid, oid]) => { const o = pers.find(p => p.id === pid).objectives.find(x => x.id === oid); if (o) delete o.annualId; });
  saveState(); renderQuarterlyObjectives(); _annRefrescarAvisos();
  if (window.CMUndo) CMUndo.registrar({
    descripcion: 'Meta del año borrada',
    deshacer: () => {
      const l = _annList(f.year);
      if (!l.some(x => x.id === id)) l.splice(Math.min(idx, l.length), 0, f.goal);
      cuelgan.forEach(([pid, oid]) => { const per = pers.find(p => p.id === pid); const o = per && per.objectives.find(x => x.id === oid); if (o) o.annualId = id; });
      saveState(); renderQuarterlyObjectives(); _annRefrescarAvisos();
    }
  });
}

// Título «NUEVO OBJETIVO · T4 2026» y color del área en las esquinas HUD del modal.
function _qobjModalHud(modalId, titleId, txt, periodId, tab) {
  const per = ((S.quarterlyObjectives || {}).periods || []).find(p => p.id === periodId);
  const t = document.getElementById(titleId); if (t) t.textContent = txt + (per ? ' · ' + per.label : '');
  const m = document.querySelector('#' + modalId + ' .modal'); if (m) m.style.setProperty('--c2', 'var(--c-' + (tab || 'vida') + ', var(--hud))');
}
// ── «Aporta a» en los modales de objetivo trimestral (chips: se elige de la lista, nunca texto libre) ──
const _qobjAnnualSel = {};   // prefijo del modal → id de meta anual | null
const _qobjAnnualCtx = {};   // prefijo → { year, q }
function qobjAportaHTML(prefix, tabName, periodId, curId) {
  const year = _annYearOfPeriod(periodId);
  const goals = getAnnualGoals(year).filter(g => _annDeSeccion(g, tabName) || g.id === curId);   // las de esta sección + generales (y la ya elegida, si es de otra)
  const qm = /^t([1-4])-/.exec(String(periodId));
  _qobjAnnualCtx[prefix] = { year, q: qm ? +qm[1] : 0, tab: tabName };
  _qobjAnnualSel[prefix] = goals.some(g => g.id === curId) ? curId : null;
  const ayuda = document.getElementById(`${prefix}-annual-help`);
  if (ayuda) ayuda.textContent = '';
  if (!goals.length) return '';
  const sel = _qobjAnnualSel[prefix];
  const orden = goals.slice().sort((a, b) => (b.area === tabName) - (a.area === tabName));
  const chips = orden.map(g => {
    const a = annualGoalProgress(year, g);
    return `<button type="button" class="ma-chip${g.id === sel ? ' sel' : ''}" data-id="${g.id}" style="--a:var(--c-${g.area},var(--hud))" onclick="_qobjPickAnnual('${prefix}','${g.id}')"><b>${escHtml(g.text)}</b><small>${_annAreaCorta(g.area)}${_annConteo(a) ? ' · ' + _annCorto(a) : a.multi ? ' · ' + a.pct + '%' : ''}</small></button>`;
  }).join('');
  return `<div class="ma-sub">¿Aporta a una meta del año?</div>
    <div class="ma-chips" id="${prefix}-annual">${chips}<button type="button" class="ma-chip dash${sel ? '' : ' sel'}" data-id="" onclick="_qobjPickAnnual('${prefix}','')"><b>Ninguna</b><small>queda suelto</small></button></div>`;
}
function _qobjAnnualHelp(prefix) {
  const ctx = _qobjAnnualCtx[prefix], id = _qobjAnnualSel[prefix];
  const g = id && ctx ? getAnnualGoals(ctx.year).find(x => x.id === id) : null;
  if (!g) return '';
  const p = annualGoalProgress(ctx.year, g).p, c = p && (p.ritmo || p.cnt);
  if (!c || !(c.t > 0)) return '';
  const falta = Math.max(0, c.t - c.v);
  if (!falta) return 'Esta meta del año ya está cumplida.';
  const fu = n => c.money ? fmtMoney(Math.ceil(n), 'ARS') : c.u === 'h' ? _annNum(n) + ' h' : _annNum(n) + ' ' + (n === 1 ? c.u : c.up);
  const m = ctx.q ? 5 - ctx.q : 0;
  if (!m) return `Para el año te faltan ${fu(falta)}.`;
  // Lo que se carga en «Se mide con», si es de la misma medición que la meta del año; si no, lo justo para ir al día.
  const l = qobjReadLinkFromPicker(prefix, ctx.tab), mismo = l && g.link && l.type === g.link.type && (l.type !== 'finance' || l.metric === g.link.metric);
  let x = mismo ? (l.type === 'law' ? (l.subjects || []).length : +l.target) : 0;
  const ritmo = falta / m;
  if (!(x > 0)) x = Math.ceil(ritmo);
  const juicio = x > ritmo + 1e-9 ? 'adelantado' : x >= ritmo - 1e-9 ? 'al día' : null;
  return `Para el año te faltan ${fu(falta)} en ${m} trimestre${m === 1 ? '' : 's'}: ${c.money ? fu(x) : _annNum(x) + (c.u === 'h' ? ' h' : '')} en T${ctx.q} ${juicio ? 'te deja ' + juicio : 'no alcanza para ir al día'}.`;
}
function _qobjAnnualRefreshHelp(prefix) { const h = document.getElementById(prefix + '-annual-help'); if (h) h.textContent = _qobjAnnualHelp(prefix); }
function _qobjPickAnnual(prefix, id) {
  _qobjAnnualSel[prefix] = id || null;
  document.querySelectorAll(`#${prefix}-annual .ma-chip`).forEach(b => b.classList.toggle('sel', b.dataset.id === (id || '')));
  _qobjAnnualRefreshHelp(prefix);
}

// ════════════════════════════════════════════════════════
// CONEXIONES (vista «Conexiones» de la card de Objetivos: meta mensual → objetivo trimestral → meta del año)
// ════════════════════════════════════════════════════════
// Una meta mensual aporta a un trimestral con g.qobjId = id numérico del trimestral (mismo patrón que o.annualId del trimestral hacia el anual).
//   · Se elige de una LISTA (ids), nunca texto libre: modal de la meta mensual (_cxPickerHTML) y botón «Unir» de la propia vista.
//   · El trimestral es el del trimestre de ESE mes y de la misma sección. Un qobjId que no lo encuentra (borrado, o de otro trimestre) se trata como «suelta».
//   · Los ids de trimestrales se reutilizan (max+1): al borrar uno (deleteQObj) se limpia el qobjId de las mensuales de ESE trimestre y ESA sección que apuntaban a él.
//   · Campo opcional: los estados viejos sin qobjId cargan igual. No toca el sync (se persiste con saveState() como el resto).
// Diseño: maqueta «V2 · Ramas» aprobada. Estilos en objetivos-conexiones.css (todo bajo .ocx / .ocx-*).
const _CX_ICO = {
  cx: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="3" cy="3" r="1.8"/><circle cx="3" cy="13" r="1.8"/><circle cx="13" cy="8" r="1.8"/><path d="M4.8 3.4C9 3.6 8 8 11.2 8M4.8 12.6C9 12.4 8 8 11.2 8"/></svg>',
  plug: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 2v4M10 2v4M4 6h8v2a4 4 0 0 1-8 0V6zM8 12v3"/></svg>'
};
const _cxSt = {};        // sección → { sel, unir, nuevo, entra, toast, tt }
const _cxModelos = {};   // sección → modelo de la última vista dibujada
const _cxLive = {};      // sección → { root, tree, svg, parts, t0, entra, w, h }
const _cxRO = {};        // sección → ResizeObserver del árbol
let _cxRaf = 0, _cxModalSel;   // _cxModalSel: trimestral elegido en el modal de la meta mensual (undefined = el modal no tiene selector)
const _cxEstado = t => _cxSt[t] || (_cxSt[t] = { sel: null, unir: null, nuevo: null, entra: false, toast: null, tt: 0 });
const _cxRM = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const _cxKA = id => 'A:' + id, _cxKT = (pid, id) => 'T:' + pid + ':' + id, _cxKM = (mk, i) => 'M:' + mk + ':' + i;
function _cxEntrar(tab) { const st = _cxEstado(tab); st.entra = true; st.sel = null; st.unir = null; st.toast = null; }

// ── ventana aparte (#ov-conexiones) ──
// El botón «Conexiones» de la card ya no cambia su vista: abre esta ventana a pantalla completa (CMOverlay, el mismo mecanismo que Crédito en Finanzas).
// Adentro vive la vista (_cxVistaHTML + _cxMontar) de la sección de la card, con TODOS los trimestres del año del período activo. Al cerrar, la card se repinta si hubo cambios.
let _cxOvTab = null, _cxOvOpener = null, _cxOvCambio = false;   // sección abierta · quién la abrió (el foco vuelve ahí) · ¿se unió/tildó algo? (la card se repinta al cerrar)
const _cxOvHost = () => document.getElementById('ocx-host');
function _cxEnsureOv() {
  if (typeof CMOverlay === 'undefined') return null;
  const { overlay, body } = CMOverlay.build({ id: 'ov-conexiones', accent: '#0FB9D6', onClose: _cxOvAlCerrar });
  if (!overlay._cxBuilt) {
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Conexiones');
    overlay.inert = true;
    body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow" id="ocx-eyebrow"></div><div class="cm-ov-title">Conexiones</div></div><div id="ocx-host"></div>`;
    overlay.addEventListener('click', e => { if (e.target === overlay) CMOverlay.close(overlay); });   // tocar afuera cierra
    overlay.addEventListener('keydown', e => {   // foco atrapado: Tab y Shift+Tab dan la vuelta dentro de la ventana
      if (e.key !== 'Tab') return;
      const f = [...overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.getClientRects().length);
      if (!f.length) return;
      const a = document.activeElement;
      if (!overlay.contains(a) || (e.shiftKey && a === f[0])) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    overlay._cxBuilt = true;
  }
  return overlay;
}
function _cxAbrirOv(tab) {
  const ov = _cxEnsureOv(), period = _cxPeriodoActivo();
  if (!ov || !period) return;
  if (!ov.classList.contains('show')) _cxOvOpener = document.activeElement;
  _cxOvTab = tab; _cxOvCambio = false;
  _cxEntrar(tab);
  _cxPintarOv();
  ov.inert = false;
  CMOverlay.open(ov);
  const x = ov.querySelector('.cm-ov-close'); if (x) x.focus({ preventScroll: true });
}
function _cxPintarOv() {   // dibuja (o redibuja) la vista adentro de la ventana, sin perder el scroll
  const tab = _cxOvTab, host = _cxOvHost(), period = _cxPeriodoActivo();
  if (!tab || !host || !period) return;
  const body = host.closest('.cm-ov-body'), y = body ? body.scrollTop : 0;
  const ov = host.closest('#ov-conexiones'), eb = ov && ov.querySelector('#ocx-eyebrow');
  if (eb) eb.textContent = `OBJETIVOS · ${(QOBJ_TAB_CATS[tab] || [tab]).join(' & ').toUpperCase()} · ${/^t[1-4]-\d{4}$/.test(period.id) ? _annYearOfPeriod(period.id) : period.label}`;   // trimestre calendario: se ve TODO el año; período plano o a medida: solo ese período
  host.innerHTML = _cxVistaHTML(tab, period);
  _cxMontar(tab);
  if (body) body.scrollTop = y;
}
function _cxOvAlCerrar(ov) {
  ov.inert = true;
  const tab = _cxOvTab, cambio = _cxOvCambio, op = _cxOvOpener;
  _cxOvTab = null; _cxOvCambio = false; _cxOvOpener = null;
  if (tab) {
    const st = _cxEstado(tab); clearTimeout(st.tt); st.toast = null; st.unir = null; st.sel = null; st.nuevo = null;
    if (_cxRO[tab]) { _cxRO[tab].disconnect(); delete _cxRO[tab]; }
    delete _cxLive[tab];   // sin árbol vivo el reloj de partículas se apaga solo
    const h = _cxOvHost(); if (h) h.innerHTML = '';
    if (cambio) renderQObjForTab(tab);   // la card (chips «↑ trimestral», progresos) refleja lo que se unió o tildó
  }
  const b = op && op.isConnected ? op : (tab && document.querySelector('#qobj-wrap-' + tab + ' .ocx-tab'));
  if (b && typeof b.focus === 'function') b.focus();
}

// ── datos ──
function _cxPeriodoActivo() {
  const qo = S.quarterlyObjectives;
  return qo && Array.isArray(qo.periods) ? (qo.periods.find(p => p.id === qo.activePeriod) || qo.periods[0] || null) : null;
}
function _cxPeriodoDeMes(mk) {   // 'YYYY-MM' → período del trimestre calendario de ese mes (t3-2026), o null
  const m = /^(\d{4})-(\d{2})$/.exec(String(mk));
  const id = m ? `t${Math.floor((+m[2] - 1) / 3) + 1}-${m[1]}` : '';
  return ((S.quarterlyObjectives && S.quarterlyObjectives.periods) || []).find(p => p.id === id) || null;
}
// Trimestrales de una sección en un período (la misma regla que la pestaña «Trim»: un período plano solo se ve en Vida).
function _cxTrimsDeSeccion(period, tab) {
  if (!period || !Array.isArray(period.objectives)) return [];
  if (period.flat) return tab === 'vida' ? period.objectives : [];
  const cats = QOBJ_TAB_CATS[tab] || [];
  return period.objectives.filter(o => cats.includes(o.category));
}
function _cxLimpiarQobjId(period, o) {   // al borrar el trimestral o del período: las mensuales de esos meses y esa sección que apuntaban a su id quedan sueltas
  const tab = period.flat ? 'vida' : QOBJ_CAT_TO_TAB[o.category];
  if (!tab) return;
  _periodMonths(period.id).forEach(mk => getMonthlyGoals(tab, mk).forEach(g => { if (g && g.qobjId === o.id) delete g.qobjId; }));
}
function _cxProgTrim(periodId, o) {   // { pct 0-100, label, done }: hecho = 100; con medición, la de siempre; a mano sin tildar = 0
  const p = o.link ? qobjLinkProgress(periodId, o.link, o.text, _qobjAltaDe(o)) : null;
  return { pct: o.done ? 100 : p ? Math.max(0, Math.min(100, +p.pct || 0)) : 0, label: p ? p.label : o.done ? 'Hecho' : 'A mano', done: !!o.done };
}
// Trimestre calendario (t1-2026…t4-2026) → el modelo es el del AÑO entero: los 4 trimestres y los 12 meses. Período plano o a medida → solo ese período.
// Los ids de trimestrales se repiten entre períodos (cada uno cuenta desde 1): la clave del nodo lleva el período (T:<período>:<id>).
function _cxModelo(tab, period) {
  const year = _annYearOfPeriod(period.id), cal = /^t[1-4]-\d{4}$/.test(period.id);
  const pers = cal
    ? ((S.quarterlyObjectives && S.quarterlyObjectives.periods) || []).filter(p => { const m = /^t([1-4])-(\d{4})$/.exec(p.id); return m && m[2] === year; }).sort((a, b) => +a.id[1] - +b.id[1])
    : [period];
  const trims = [];
  pers.forEach(p => _cxTrimsDeSeccion(p, tab).forEach(o => trims.push({ o, p })));
  const anuales = getAnnualGoals(year).filter(g => g && g.text && _annDeSeccion(g, tab));
  trims.forEach(({ o }) => {   // una meta del año de otra sección a la que ya aporta un trimestral de acá también se muestra
    if (o.annualId && !anuales.some(g => g.id === o.annualId)) { const f = _annFind(o.annualId); if (f && f.year === year && f.goal && f.goal.text) anuales.push(f.goal); }
  });
  const A = anuales.map(g => ({ k: _cxKA(g.id), lvl: 'A', g, a: annualGoalProgress(year, g) }));
  const T = trims.map(({ o, p }) => ({ k: _cxKT(p.id, o.id), lvl: 'T', o, per: p, q: (/^t([1-4])-/.exec(p.id) || [])[1] || '', pr: _cxProgTrim(p.id, o), par: o.annualId && anuales.some(g => g.id === o.annualId) ? _cxKA(o.annualId) : null }));
  const M = [];
  (cal ? _periodMonths('y-' + year) : _periodMonths(period.id)).forEach(mk => {
    const per = cal ? _cxPeriodoDeMes(mk) : period;   // un mensual solo se une a trimestrales de SU trimestre
    getMonthlyGoals(tab, mk).forEach((g, i) => {
      const t = g.qobjId != null && per ? T.find(x => x.per.id === per.id && x.o.id === g.qobjId) : null;
      M.push({ k: _cxKM(mk, i), lvl: 'M', mk, i, g, per, par: t ? t.k : null });
    });
  });
  return { tab, period, year, cal, A, T, M };
}

// ── micro-visuales ──
function _cxAnillo(p, size, n, sw, d0) {   // anillo LED segmentado (lenguaje de holo-anillos)
  p = Math.max(0, Math.min(1, p));
  const c = size / 2, r = c - sw / 2 - 3, lit = Math.round(p * n), gap = 2.4, pc = Math.round(p * 100);
  let segs = '';
  for (let i = 0; i < n; i++) {
    const a0 = (-90 + i * 360 / n + gap / 2) * Math.PI / 180, a1 = (-90 + (i + 1) * 360 / n - gap / 2) * Math.PI / 180;
    segs += `<path class="sg${i < lit ? ' on' : ''}" style="--i:${i}" stroke-width="${sw}" d="M${(c + r * Math.cos(a0)).toFixed(2)} ${(c + r * Math.sin(a0)).toFixed(2)}A${r} ${r} 0 0 1 ${(c + r * Math.cos(a1)).toFixed(2)} ${(c + r * Math.sin(a1)).toFixed(2)}"/>`;
  }
  return `<span class="ocx-rw" style="--d0:${d0 || 300}ms;--fz:${size > 50 ? 14 : 11}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle class="spin" cx="${c}" cy="${c}" r="${c - .5}"/>${size > 50 ? `<circle class="spin2" cx="${c}" cy="${c}" r="${r - sw / 2 - 3}"/>` : ''}<circle class="core" cx="${c}" cy="${c}" r="${r - sw / 2 - 1}"/>${segs}</svg>
    <b data-cnt="${pc}">${pc}${size > 40 ? '<small>%</small>' : ''}</b></span>`;
}
function _cxLed(pct, d) {
  const p = Math.max(0, Math.min(1, pct / 100));
  return `<div class="ocx-led${pct >= 100 ? ' okc' : p >= .6 ? '' : p >= .4 ? ' mid' : ' low'}" style="--p:${p};--d:${d || 0}ms"><u></u></div>`;
}

// ── nodos ──
function _cxNodoA(n, delay, hijos) {
  const a = n.a, g = n.g, rt = a.rt, p = a.p;
  const valor = a.multi && !(a.meds.length === 1 && a.p) ? (a.conteo || a.pct + '%') : p ? _annCorto(a) : a.hitos.total ? `${a.hitos.done} / ${a.hitos.total} hitos` : (g.done ? 'Lograda' : 'A mano');
  const est = a.done ? { c: 'ok', t: 'Lograda' } : rt ? (rt.atras ? { c: 'at', t: 'Atrás de la marca' } : { c: 'ok', t: 'Vas al día' }) : a.multi && a.tag ? { c: a.estado === 'no' || a.bajo ? 'at' : a.ok ? 'ok' : '', t: a.tag } : { c: '', t: '' };
  const vp = Math.max(0, Math.min(1, (rt ? rt.vPct : a.pct) / 100)), r = rt ? Math.max(vp, Math.min(1, rt.f)) : null;
  return `<div class="ocx-nd ocx-nd-a" tabindex="0" data-k="${escHtml(n.k)}" style="--nd:${delay}ms">
    ${_cxAnillo(a.pct / 100, 62, 30, 4.5, delay + 250)}
    <div class="ocx-body"><span class="ocx-lbl">Meta del año · ${escHtml(n.year)}</span><span class="ocx-tx">${escHtml(g.text)}</span>
      <div class="ocx-abar" style="--p:${vp};${r != null ? `--r:${r};` : ''}--d:${delay + 200}ms"><u></u>${r != null ? '<em></em><q></q>' : ''}</div>
      <div class="ocx-sub"><span>${escHtml(valor)}</span><span class="${est.c}">${escHtml(est.t)}</span></div>
      <div class="ocx-sub"><span>← ${hijos} trimestral${hijos === 1 ? '' : 'es'} le aporta${hijos === 1 ? '' : 'n'}</span></div></div></div>`;
}
function _cxNodoT(n, delay, ms) {
  const q = n.q;
  const loose = !n.par, hechos = ms.filter(m => m.g.done).length;
  const dots = ms.length ? `<span class="ocx-mdots" title="mensuales hechas">${ms.map(m => `<i class="${m.g.done ? 'on' : ''}"></i>`).join('')}</span><span>${hechos}/${ms.length} del mes</span>` : '<span>sin mensuales</span>';
  return `<div class="ocx-nd ocx-nd-t${loose ? ' loose' : ''}" tabindex="0" data-k="${escHtml(n.k)}" style="--nd:${delay}ms">${loose ? '<i class="ocx-port"></i>' : ''}
    ${_cxAnillo(n.pr.pct / 100, 42, 16, 3.5, delay + 250)}
    <div class="ocx-body"><span class="ocx-lbl">Trimestral${q ? ' · T' + q : ''}</span><span class="ocx-tx">${escHtml(n.o.text)}</span>${_cxLed(n.pr.pct, delay + 150)}
      <div class="ocx-sub"><span>${escHtml(n.pr.label)}</span><span style="display:inline-flex;gap:5px;align-items:center">${dots}</span></div>
      ${loose ? `<div><button type="button" class="ocx-unir" data-cx-unir="${escHtml(n.k)}">${_CX_ICO.plug}Unir a una meta del año</button></div>` : ''}</div></div>`;
}
function _cxNodoM(n, delay) {
  const loose = !n.par;
  return `<div class="ocx-nd ocx-nd-m${n.g.done ? ' done' : ''}${loose ? ' loose' : ''}" tabindex="0" data-k="${escHtml(n.k)}" style="--nd:${delay}ms">${loose ? '<i class="ocx-port"></i>' : ''}
    <span class="ocx-dot" aria-hidden="true"></span><span class="ocx-mtag">${_MONTH_SHORT[+n.mk.slice(5) - 1].toUpperCase()}</span>
    <span class="ocx-tx">${escHtml(n.g.text)}</span>
    ${loose ? `<button type="button" class="ocx-unir" data-cx-unir="${escHtml(n.k)}" aria-label="Unir a un trimestral">${_CX_ICO.plug}Unir</button>` : ''}
    <input type="checkbox" class="ocx-cb" data-cx-done="${escHtml(n.k)}" ${n.g.done ? 'checked' : ''} aria-label="Meta hecha"></div>`;
}

// ── vista ──
function _cxVistaHTML(tab, period) {
  const st = _cxEstado(tab), mo = _cxModelo(tab, period);
  _cxModelos[tab] = mo;
  const entra = st.entra && !_cxRM();
  const tc = mo.T.filter(t => t.par).length, mc = mo.M.filter(m => m.par).length, sueltos = mo.T.length - tc + mo.M.length - mc;
  if (!mo.A.length && !mo.T.length && !mo.M.length) {
    return `<div class="ocx" data-tab="${tab}"><div class="ocx-vacio">Todavía no hay metas del año, objetivos del trimestre ni metas del mes en esta sección para conectar.</div></div>`;
  }
  const dots = (n, on) => `<div class="ocx-dots">${Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on' : ''}" style="--i:${i}"></i>`).join('')}</div>`;
  const stats = `<div class="ocx-stats">
    <div class="ocx-st"><div class="ocx-st-l">Trimestrales unidos</div><div class="ocx-st-n"><span data-cnt="${tc}">${tc}</span><small>de ${mo.T.length}</small></div>${dots(mo.T.length, tc)}</div>
    <div class="ocx-st"><div class="ocx-st-l">Mensuales unidos</div><div class="ocx-st-n"><span data-cnt="${mc}">${mc}</span><small>de ${mo.M.length}</small></div>${dots(mo.M.length, mc)}</div>
    <div class="ocx-st am"><div class="ocx-st-l">Sin conexión</div><div class="ocx-st-n"><span data-cnt="${sueltos}">${sueltos}</span><small>sueltos</small></div>${dots(mo.T.length + mo.M.length, sueltos)}</div></div>`;
  const hint = `<div class="ocx-hint"><span>Tocá una meta para ver su cadena.</span><span class="ocx-leg"><span><i></i>aporta</span><span><i class="d"></i>hecha</span><span><i class="p"></i>suelta</span></span></div>`;
  const hijosDe = t => mo.M.filter(m => m.par === t.k);
  const tBlock = t => { const ms = hijosDe(t); return `<div class="ocx-t">${_cxNodoT(t, 160, ms)}${ms.length ? `<div class="ocx-kids2">${ms.map(m => _cxNodoM(m, 320)).join('')}</div>` : ''}</div>`; };
  const looseT = mo.T.filter(t => !t.par), looseM = mo.M.filter(m => !m.par);
  const qSep = q => `<div class="ocx-qsep" aria-hidden="true"><i></i><b>T${q}</b><span>${_MONTH_SHORT[(q - 1) * 3]} – ${_MONTH_SHORT[(q - 1) * 3 + 2]}</span></div>`;   // rótulo discreto de trimestre dentro de cada meta del año
  const porQ = ts => mo.cal ? ts.map((t, i) => (i && ts[i - 1].q === t.q ? '' : qSep(t.q)) + tBlock(t)).join('') : ts.map(tBlock).join('');
  const cols = mo.A.map(a => { const ts = mo.T.filter(t => t.par === a.k); return `<div class="ocx-col">${_cxNodoA(Object.assign({ year: mo.year }, a), 0, ts.length)}<div class="ocx-kids">${porQ(ts)}</div></div>`; }).join('');
  const loose = looseT.length || looseM.length
    ? `<div class="ocx-loosebox"><div class="ocx-loose-h"><i></i>Sin conexión <span>· no aportan a nada todavía</span></div>
      <div class="ocx-kids"><div class="ocx-lgrid">${looseT.map(tBlock).join('')}${looseM.map(m => _cxNodoM(m, 380)).join('')}</div></div></div>` : '';
  return `<div class="ocx${entra ? ' ocx-entra' : ''}" data-tab="${tab}">${stats}${hint}<div class="ocx-chain" role="status"></div>
    <div class="ocx-tree">${mo.A.length ? `<div class="ocx-cols">${cols}</div>` : ''}${loose}<svg class="ocx-svg" aria-hidden="true"></svg></div></div>`;
}

// ── grafo (cadena al tocar una meta) ──
const _cxNodo = (mo, k) => mo.A.find(x => x.k === k) || mo.T.find(x => x.k === k) || mo.M.find(x => x.k === k) || null;
function _cxCadena(mo, k) {
  const arriba = []; let c = _cxNodo(mo, k);
  while (c) { arriba.push(c.k); c = c.par ? _cxNodo(mo, c.par) : null; }
  const set = new Set(arriba);
  const abajo = k2 => mo.T.concat(mo.M).filter(x => x.par === k2).forEach(x => { set.add(x.k); abajo(x.k); });
  abajo(k);
  return { arriba, set };
}
function _cxVinculos(mo) {
  const L = [];
  mo.T.forEach(t => { if (t.par) L.push({ p: t.par, c: t.k, lvl: 'AT' }); });
  mo.M.forEach(m => { if (m.par) L.push({ p: m.par, c: m.k, lvl: 'TM' }); });
  return L;
}

// ── montaje: trazos de luz, partículas, resaltado, aviso ──
function _cxMontar(tab) {
  const host = _cxOvHost(), root = host && host.querySelector('.ocx'), mo = _cxModelos[tab];
  if (!root || !mo) return;
  const st = _cxEstado(tab), tree = root.querySelector('.ocx-tree');
  if (!tree) return;
  const entra = root.classList.contains('ocx-entra');
  st.unir = null; st.entra = false;
  _cxLive[tab] = { root, tree, svg: tree.querySelector('.ocx-svg'), parts: [], t0: performance.now(), entra, w: -1, h: -1 };
  if (entra) _cxContar(root);
  _cxDibujar(tab, entra);
  st.nuevo = null;
  _cxAplicarSel(tab);
  if (_cxRO[tab]) _cxRO[tab].disconnect();
  if (window.ResizeObserver) {
    _cxRO[tab] = new ResizeObserver(() => {
      const live = _cxLive[tab]; if (!live || live.tree !== tree || !tree.isConnected) return;
      const w = tree.offsetWidth, h = tree.offsetHeight;
      if (live.w === -1) { live.w = w; live.h = h; if (w) return; }   // la primera llamada solo registra el tamaño
      if (w === live.w && h === live.h) return;
      live.w = w; live.h = h;
      clearTimeout(live.rz);
      live.rz = setTimeout(() => { if (tree.isConnected) _cxDibujar(tab, performance.now() - live.t0 < 2500 && live.entra); }, 80);
    });
    _cxRO[tab].observe(tree);
  }
  if (st.toast) _cxMostrarToast(tab);
}
function _cxContar(root) {   // count-up de los números (entrada)
  if (_cxRM()) return;
  root.querySelectorAll('[data-cnt]').forEach(el => {
    const to = +el.dataset.cnt, small = el.querySelector('small'), suf = small ? small.outerHTML : '', t0 = performance.now(), dur = 1100;
    const f = now => { if (!el.isConnected) return; const u = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - u, 3); el.innerHTML = Math.round(to * e) + suf; if (u < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
}
function _cxDibujar(tab, entra) {
  const live = _cxLive[tab], mo = _cxModelos[tab];
  if (!live || !mo || !live.tree.isConnected) return;
  const { tree, svg } = live;
  if (!tree.offsetWidth) return;   // pestaña oculta: se dibuja cuando se muestre (ResizeObserver)
  const st = _cxEstado(tab), RM = _cxRM(), R = tree.getBoundingClientRect(), W = tree.scrollWidth, H = tree.scrollHeight;
  const kx = (R.width / tree.offsetWidth) || 1, ky = (R.height / tree.offsetHeight) || 1;   // la ventana entra con un scale mínimo: sin esto los trazos quedan corridos
  svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.classList.toggle('entra', !!entra && !RM);
  const els = {}; tree.querySelectorAll('.ocx-nd').forEach(e => { els[e.dataset.k] = e; });
  let out = `<defs><filter id="ocx-blur-${tab}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter></defs>`;
  const parts = [];
  _cxVinculos(mo).forEach((l, i) => {
    const P = els[l.p], C = els[l.c]; if (!P || !C) return;
    const pr = P.getBoundingClientRect(), cr = C.getBoundingClientRect();
    const port = Math.min(l.lvl === 'AT' ? 30 : 22, Math.max(8, (cr.left - pr.left) / kx - 12));
    const x1 = (pr.left - R.left) / kx + port, y1 = (pr.bottom - R.top) / ky, x2 = (cr.left - R.left) / kx, y2 = (cr.top - R.top) / ky + Math.min(cr.height / ky / 2, 22), r = 12;
    const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}V${(y2 - r).toFixed(1)}Q${x1.toFixed(1)} ${y2.toFixed(1)} ${(x1 + r).toFixed(1)} ${y2.toFixed(1)}H${x2.toFixed(1)}`;
    const col = l.lvl === 'AT' ? 'var(--cx-a)' : 'var(--cx-t)', dl = (l.lvl === 'AT' ? 380 : 700) + i * 40, nuevo = st.nuevo === l.c;
    out += `<g class="ocx-lk${nuevo && !RM ? ' nuevo' : ''}" data-p="${escHtml(l.p)}" data-c="${escHtml(l.c)}" style="--c:${col};--dl:${dl}ms"><path class="glow" filter="url(#ocx-blur-${tab})" d="${d}"/><path class="core" d="${d}"/><path class="flow" d="${d}"/>
      <circle class="end" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3.2"/><circle class="endp" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3"/>
      ${nuevo && !RM ? `<circle class="ocx-burst" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="5"/><circle class="ocx-burst b2" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="4"/>` : ''}</g>`;
    parts.push({ lvl: l.lvl, p: l.p, c: l.c, start: performance.now() + (entra ? dl + 900 : nuevo ? 1300 : 0) });
  });
  out += '<g class="ocx-pts"></g>';
  svg.innerHTML = out;
  const lks = svg.querySelectorAll('.ocx-lk');
  lks.forEach(g => g.style.setProperty('--len', g.querySelector('.core').getTotalLength().toFixed(1)));
  // partículas: el aporte sube (del hijo al padre). Sin movimiento (reduced-motion) no hay.
  if (!RM) {
    const ptsG = svg.querySelector('.ocx-pts');
    parts.forEach((q, i) => {
      q.path = lks[i].querySelector('.core'); q.len = q.path.getTotalLength(); q.dots = [];
      const n = q.lvl === 'AT' ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', q.lvl === 'AT' ? 2.2 : 1.8); c.setAttribute('class', 'ocx-pt'); c.style.opacity = 0; ptsG.appendChild(c);
        q.dots.push({ c, ph: j / n + i * .17 });
      }
    });
  }
  live.parts = RM ? [] : parts;
  _cxAplicarSel(tab);
  if (!RM && !_cxRaf) _cxRaf = requestAnimationFrame(_cxTick);
}
function _cxTick(now) {
  _cxRaf = 0;
  let vivo = false;
  Object.keys(_cxLive).forEach(tab => {
    const live = _cxLive[tab];
    if (!live.svg || !live.svg.isConnected) { delete _cxLive[tab]; return; }
    if (!live.parts.length) return;
    vivo = true;
    if (!live.tree.offsetWidth) return;
    const st = _cxEstado(tab), mo = _cxModelos[tab], lit = st.sel && mo ? _cxCadena(mo, st.sel).set : null;
    live.parts.forEach(q => {
      const on = lit ? (lit.has(q.p) && lit.has(q.c)) : !st.unir, sp = on && lit ? .65 : .32;
      q.dots.forEach(o => {
        if (now < q.start || !on) { o.c.style.opacity = 0; return; }
        const u = ((now - q.start) / 1000 * sp * (q.lvl === 'AT' ? .7 : 1) + o.ph) % 1;
        const pt = q.path.getPointAtLength(q.len * (1 - u));   // del hijo hacia el padre
        o.c.setAttribute('cx', pt.x); o.c.setAttribute('cy', pt.y);
        o.c.style.opacity = Math.min(1, Math.sin(u * Math.PI) * 1.6);
      });
    });
  });
  if (vivo) _cxRaf = requestAnimationFrame(_cxTick);
}
function _cxAplicarSel(tab) {
  const live = _cxLive[tab], mo = _cxModelos[tab]; if (!live || !mo) return;
  const st = _cxEstado(tab), { root, tree, svg } = live, ch = root.querySelector('.ocx-chain');
  if (st.sel && !_cxNodo(mo, st.sel)) st.sel = null;
  const cad = st.sel ? _cxCadena(mo, st.sel) : null, lit = cad && cad.set;
  tree.classList.toggle('has-sel', !!lit); svg.classList.toggle('has-sel', !!lit);
  tree.querySelectorAll('.ocx-nd').forEach(n => { n.classList.toggle('is-lit', !!lit && lit.has(n.dataset.k)); n.classList.toggle('is-me', n.dataset.k === st.sel); });
  svg.querySelectorAll('.ocx-lk').forEach(g => g.classList.toggle('is-lit', !!lit && lit.has(g.dataset.p) && lit.has(g.dataset.c)));
  if (!ch) return;
  if (!cad) { ch.classList.remove('on'); ch.innerHTML = ''; return; }
  const col = k => ({ A: 'var(--cx-a)', T: 'var(--cx-t)', M: 'var(--cx-m)' }[k.charAt(0)]);
  const txt = k => { const n = _cxNodo(mo, k); return n.lvl === 'A' ? n.g.text : n.lvl === 'T' ? n.o.text : n.g.text; };
  const abajo = cad.set.size - cad.arriba.length, suelto = cad.arriba.length === 1 && st.sel.charAt(0) !== 'A';
  ch.innerHTML = '<em>Cadena</em>' + cad.arriba.map((k, i) => `${i ? '<span class="ar">→</span>' : ''}<span class="ck${i ? '' : ' me'}" style="--a:${col(k)}">${escHtml(txt(k))}</span>`).join('')
    + (suelto ? '<span class="ar w">· no aporta a nada</span>' : '')
    + (abajo ? `<span class="ar s">· ${abajo} le aporta${abajo > 1 ? 'n' : ''}</span>` : '') + '<button type="button" class="x" data-cx-clear>✕ Limpiar</button>';
  ch.classList.add('on');
}

// ── «Unir» (se elige de la lista) ──
function _cxAbrirUnir(tab, k, btn) {
  _cxCerrarUnir(tab);
  const live = _cxLive[tab], mo = _cxModelos[tab], n = mo && _cxNodo(mo, k); if (!live || !n) return;
  const st = _cxEstado(tab); st.unir = k; st.sel = null;
  const esM = n.lvl === 'M';
  const opts = esM ? mo.T.filter(t => n.per && t.per.id === n.per.id).map(t => { const a = t.par && _cxNodo(mo, t.par); return { k: t.k, t: t.o.text, p: t.pr.pct / 100, sub: a ? '↑ ' + a.g.text : 'también suelto', w: !a }; })
    : mo.A.map(a => ({ k: a.k, t: a.g.text, p: a.a.pct / 100, sub: 'Meta del año · ' + (a.a.p ? _annCorto(a.a) : a.a.pct + '%') }));
  const root = live.root, pop = document.createElement('div');
  pop.className = 'ocx-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '¿A qué aporta?');
  pop.innerHTML = `<div class="ocx-pop-h">Unir · ¿a qué aporta?</div><div class="ocx-pop-t">«${escHtml(esM ? n.g.text : n.o.text)}»<small>${esM ? `Trimestrales de ${escHtml(n.per ? n.per.label : 'este trimestre')}` : `Metas del año ${escHtml(mo.year)}`}</small></div>
    ${opts.length ? opts.map((o, i) => `<button type="button" class="ocx-opt" style="--i:${i}" data-cx-pick="${escHtml(o.k)}">${_cxAnillo(o.p, 32, 12, 2.6, 100)}<span class="o-b"><b>${escHtml(o.t)}</b><small class="${o.w ? 'w' : ''}">${escHtml(o.sub)}</small></span><span class="go">→</span></button>`).join('')
      : `<div class="ocx-pop-n">${esM ? 'Todavía no hay objetivos del trimestre en esta sección.' : 'Todavía no hay metas del año en esta sección.'}</div>`}
    <div class="ocx-pop-f"><span>Se elige de la lista</span><button type="button" data-cx-cancel>Cancelar</button></div>`;
  root.appendChild(pop);
  const br = btn.getBoundingClientRect(), cr = root.getBoundingClientRect();
  let left = br.right - cr.left - pop.offsetWidth; left = Math.max(4, Math.min(left, root.clientWidth - pop.offsetWidth - 4));
  const below = br.bottom - cr.top + 8, above = br.top - cr.top - pop.offsetHeight - 8;
  pop.style.left = left + 'px'; pop.style.top = (below + pop.offsetHeight > root.clientHeight && above > 0 ? above : below) + 'px';
  if (pop.scrollIntoView) pop.scrollIntoView({ block: 'nearest' });   // el árbol de la ventana puede ser más alto que la pantalla
  btn.classList.add('open');
  live.tree.classList.add('has-cand'); live.svg.classList.add('has-cand');
  const cand = new Set(opts.map(o => o.k));
  live.tree.querySelectorAll('.ocx-nd').forEach(x => { x.classList.toggle('is-cand', cand.has(x.dataset.k)); x.classList.toggle('is-src', x.dataset.k === k); });
  _cxAplicarSel(tab);
  const first = pop.querySelector('.ocx-opt'); if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
}
function _cxCerrarUnir(tab) {
  const live = _cxLive[tab]; if (!live) return;
  const st = _cxEstado(tab); st.unir = null;
  const p = live.root.querySelector('.ocx-pop'); if (p) p.remove();
  live.tree.classList.remove('has-cand'); live.svg.classList.remove('has-cand');
  live.tree.querySelectorAll('.ocx-nd').forEach(x => x.classList.remove('is-cand', 'is-src'));
  live.root.querySelectorAll('.ocx-unir.open').forEach(b => b.classList.remove('open'));
}
function _cxDatoDe(tab, k) {   // clave del nodo → el objeto real de S (meta mensual / trimestral / meta del año)
  const p = k.split(':');
  if (p[0] === 'M') return getMonthlyGoals(tab, p[1])[+p[2]] || null;
  if (p[0] === 'T') { const pid = p.slice(1, -1).join(':'), per = ((S.quarterlyObjectives && S.quarterlyObjectives.periods) || []).find(x => x.id === pid); return per ? (per.objectives || []).find(o => String(o.id) === p[p.length - 1]) || null : null; }
  const f = _annFind(p.slice(1).join(':')); return f ? f.goal : null;
}
function _cxUnir(tab, k, par) {
  const st = _cxEstado(tab), d = _cxDatoDe(tab, k), pd = _cxDatoDe(tab, par); if (!d || !pd) return;
  const esM = k.charAt(0) === 'M';
  if (esM) { const mo = _cxModelos[tab], nm = mo && _cxNodo(mo, k), nt = mo && _cxNodo(mo, par); if (!nm || !nt || !nm.per || !nt.per || nm.per.id !== nt.per.id) return; }   // un mensual solo aporta a un trimestral de SU trimestre
  const prev = esM ? d.qobjId : d.annualId;
  if (esM) d.qobjId = pd.id; else d.annualId = pd.id;
  saveState();
  _cxCerrarUnir(tab);
  st.nuevo = k; st.sel = k; st.entra = false;
  st.toast = { k, par, prev, txt: `«${d.text}» → «${pd.text}»` };
  _cxRefrescar(tab);
  const el = document.querySelector(`#ov-conexiones .ocx-nd[data-k="${par}"]`); if (el) el.classList.add('flash');
  clearTimeout(st.tt); st.tt = setTimeout(() => { st.toast = null; const t = document.querySelector('#ov-conexiones .ocx-toast'); if (t) t.remove(); }, 6000);
}
function _cxDeshacer(tab) {
  const st = _cxEstado(tab), x = st.toast; if (!x) return;
  const d = _cxDatoDe(tab, x.k);
  if (d) { const campo = x.k.charAt(0) === 'M' ? 'qobjId' : 'annualId'; if (x.prev != null) d[campo] = x.prev; else delete d[campo]; saveState(); }
  clearTimeout(st.tt); st.toast = null; st.sel = null; st.nuevo = null; st.entra = false;
  _cxRefrescar(tab);
}
function _cxRefrescar(tab) { _cxOvCambio = true; if (_cxOvTab === tab) _cxPintarOv(); else renderQObjForTab(tab); if (window.JARVIS_INTEL) try { JARVIS_INTEL.renderCard(tab); } catch (e) {} }
function _cxMostrarToast(tab) {
  const st = _cxEstado(tab), live = _cxLive[tab]; if (!st.toast || !live) return;
  const t = document.createElement('div'); t.className = 'ocx-toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<b>Unido ✓</b><span>${escHtml(st.toast.txt)}</span><button type="button" data-cx-undo>Deshacer</button>`;
  live.root.appendChild(t);
}
function _cxTildar(tab, k, hecha) {
  const d = _cxDatoDe(tab, k); if (!d) return;
  d.done = !!hecha; saveState(); _cxRefrescar(tab);
}

// ── modal de la meta mensual: «¿Aporta a un objetivo del trimestre?» (chips: se elige de la lista) ──
function _cxPickerHTML(tab, monthKey, curId) {
  const per = _cxPeriodoDeMes(monthKey), trims = _cxTrimsDeSeccion(per, tab);
  if (!trims.length) { _cxModalSel = undefined; return ''; }
  _cxModalSel = trims.some(o => o.id === curId) ? curId : null;
  const chips = trims.map(o => {
    const a = o.annualId ? _annFind(o.annualId) : null, pr = _cxProgTrim(per.id, o);
    return `<button type="button" class="ma-chip${o.id === _cxModalSel ? ' sel' : ''}" data-id="${o.id}" onclick="_cxPickModal(${o.id})"><b>${escHtml(o.text)}</b><small>${pr.pct}%${a && a.goal && a.goal.text ? ' · ↑ ' + escHtml(a.goal.text) : ' · sin meta del año'}</small></button>`;
  }).join('');
  return `<div class="ma-sub">¿Aporta a un objetivo del trimestre?</div>
    <div class="ma-chips" id="mgoal-q" data-tab="${tab}" data-period="${escHtml(per.id)}">${chips}<button type="button" class="ma-chip dash${_cxModalSel == null ? ' sel' : ''}" data-id="" onclick="_cxPickModal('')"><b>Ninguno</b><small>queda suelta</small></button></div>
    <div class="ocx-ayuda" id="mgoal-q-help">${_cxAyudaModal()}</div>`;
}
function _cxAyudaModal() {
  const box = document.getElementById('mgoal-q');
  const per = box ? ((S.quarterlyObjectives.periods || []).find(p => p.id === box.dataset.period)) : null;
  const o = per && _cxModalSel != null ? per.objectives.find(x => x.id === _cxModalSel) : null;
  if (!o) return 'Sin unir: en «Conexiones» va a aparecer en «Sin conexión».';
  const a = o.annualId ? _annFind(o.annualId) : null;
  return `<svg class="ocx-mini" viewBox="0 0 58 30" aria-hidden="true"><path d="M4 26C20 26 18 4 54 4"/><circle cx="4" cy="26" r="3"/><circle cx="54" cy="4" r="3"/></svg><span>Suma a <b>${escHtml(o.text)}</b> (${_cxProgTrim(per.id, o).pct}%)${a && a.goal && a.goal.text ? `, que empuja <b>${escHtml(a.goal.text)}</b>` : ''}.</span>`;
}
function _cxPickModal(id) {
  _cxModalSel = id === '' ? null : id;
  document.querySelectorAll('#mgoal-q .ma-chip').forEach(b => b.classList.toggle('sel', b.dataset.id === String(id)));
  const h = document.getElementById('mgoal-q-help'); if (h) h.innerHTML = _cxAyudaModal();
}
function _cxAplicarModal(g) {   // al guardar la meta mensual: lo elegido en el selector (sin selector en el modal = no se toca)
  if (_cxModalSel === undefined) return;
  if (_cxModalSel != null) g.qobjId = _cxModalSel; else delete g.qobjId;
}

// ── eventos (una sola vez; todo delegado) ──
document.addEventListener('click', e => {
  const t = e.target; if (!t || !t.closest) return;
  const pop = document.querySelector('.ocx-pop');
  if (pop && !t.closest('.ocx-pop') && !t.closest('[data-cx-unir]')) { const r = pop.closest('.ocx'); if (r) { _cxCerrarUnir(r.dataset.tab); _cxAplicarSel(r.dataset.tab); } return; }   // un toque afuera solo cierra el selector
  const root = t.closest('.ocx'); if (!root) return;
  const tab = root.dataset.tab;
  const un = t.closest('[data-cx-unir]');
  if (un) { e.stopPropagation(); if (_cxEstado(tab).unir === un.dataset.cxUnir) { _cxCerrarUnir(tab); _cxAplicarSel(tab); } else _cxAbrirUnir(tab, un.dataset.cxUnir, un); return; }
  const pk = t.closest('[data-cx-pick]'); if (pk) { _cxUnir(tab, _cxEstado(tab).unir, pk.dataset.cxPick); return; }
  if (t.closest('[data-cx-cancel]')) { _cxCerrarUnir(tab); _cxAplicarSel(tab); return; }
  if (t.closest('[data-cx-undo]')) { _cxDeshacer(tab); return; }
  if (t.closest('[data-cx-clear]')) { _cxEstado(tab).sel = null; _cxAplicarSel(tab); return; }
  if (t.closest('.ocx-cb') || t.closest('.ocx-pop')) return;
  const st = _cxEstado(tab);
  const nd = t.closest('.ocx-nd');
  if (nd) { st.sel = st.sel === nd.dataset.k ? null : nd.dataset.k; _cxAplicarSel(tab); return; }
  if (t.closest('.ocx-tree') && st.sel) { st.sel = null; _cxAplicarSel(tab); }
});
document.addEventListener('change', e => {
  const cb = e.target && e.target.closest && e.target.closest('.ocx-cb'); if (!cb) return;
  const root = cb.closest('.ocx'); if (root) _cxTildar(root.dataset.tab, cb.dataset.cxDone, cb.checked);
});
document.addEventListener('keydown', e => {   // en captura: con el selector abierto, Esc cierra solo el selector y la ventana (CMOverlay) no se entera
  if (e.key !== 'Escape') return;
  const pop = document.querySelector('.ocx-pop');
  if (pop) { e.stopImmediatePropagation(); const r = pop.closest('.ocx'); _cxCerrarUnir(r.dataset.tab); _cxAplicarSel(r.dataset.tab); }
}, true);
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.ocx-nd')) {
    e.preventDefault();
    const root = e.target.closest('.ocx'), st = _cxEstado(root.dataset.tab);
    st.sel = st.sel === e.target.dataset.k ? null : e.target.dataset.k; _cxAplicarSel(root.dataset.tab);
  }
});
