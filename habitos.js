// ════════════════════════════════════════════════════════
// HABIT CALENDARS  (Estudio · Entrenamientos · Contable)
// ════════════════════════════════════════════════════════
const CAL_MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                    'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

const habitCalState = {
  studyCalendar:   { year: new Date().getFullYear(), month: new Date().getMonth() },
  workoutCalendar: { year: new Date().getFullYear(), month: new Date().getMonth() },
  financeCalendar: { year: new Date().getFullYear(), month: new Date().getMonth() },
  vida:            { year: new Date().getFullYear(), month: new Date().getMonth() },
  finanzas:        { year: new Date().getFullYear(), month: new Date().getMonth() },
  salud:           { year: new Date().getFullYear(), month: new Date().getMonth() },
  conocimiento:    { year: new Date().getFullYear(), month: new Date().getMonth() },
  ia:              { year: new Date().getFullYear(), month: new Date().getMonth() },
};

// Etiqueta de cada calendario fijo en el mini festejo
const CAL_CELEBRATE = {
  studyCalendar:   { name: 'ESTUDIADO',  emoji: '📚' },
  workoutCalendar: { name: 'ENTRENADO',  emoji: '🏋️' },
  financeCalendar: { name: 'REGISTRADO', emoji: '📒' },
};

function calDateStr(y, m, d) {
  return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

// ── Un hábito cuenta desde que existe (ALTA-1) ──────────────────────────────────────────────────────────────────────────────────
// No hay campo de alta, pero el id de los hábitos que crea el usuario es uid() de app.js = Date.now().toString(36) + 4 caracteres: los 8 primeros son la hora de alta.
// Solo se lee con 12 caracteres [0-9a-z], fecha entre 2020 y mañana (los ids fijos de la app, habit-estudio…, no la tienen). Sin alta legible → el primer registro; con las dos manda
// la más temprana (un registro anterior al alta: los datos dicen otra cosa). Los calendarios fijos (S.studyCalendar…) no tienen id: cuentan desde su primer registro.
// Todo día anterior al inicio se trata como un día marcado 'rest' (no suma ni resta, no corta rachas), pero es VIRTUAL: nunca se escribe en S. Sin alta ni registros no hay días habilitados.
function habitAlta(h) {
  const id = String((h && h.id) || ''); if (!/^[0-9a-z]{12}$/.test(id)) return null;
  const ms = parseInt(id.slice(0, 8), 36);
  if (!(ms >= 1577836800000 && ms <= Date.now() + 864e5)) return null;
  const d = new Date(ms);
  return calDateStr(d.getFullYear(), d.getMonth(), d.getDate());
}
function habitInicio(h) {
  let reg = null;
  for (const k in ((h && h.days) || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (reg === null || k < reg)) reg = k;
  const alta = habitAlta(h);
  return alta && reg ? (alta < reg ? alta : reg) : (alta || reg);
}
// Valor de un día: el registrado, o 'rest' si es anterior al inicio del hábito.
function habitDiaEf(h, ds) {
  const ini = habitInicio(h);
  return ini == null || ds < ini ? 'rest' : ((h && h.days) || {})[ds];
}
// Vista de solo lectura de h.days con la misma regla (para los bucles que leen days[ds] muchas veces). Object.keys sigue devolviendo solo los registros reales;
// leer una fecha anterior al inicio da 'rest'. El inicio se calcula al crear la vista: no guardarla, crearla en cada render.
function habitDiasEf(h) {
  const real = (h && h.days) || {}, ini = habitInicio(h);
  return new Proxy(real, { get: (t, k) => (typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && (ini == null || k < ini)) ? 'rest' : t[k] });
}

// Racha actual de un mapa de días: hacia atrás desde hoy; hecho suma, descanso es neutro,
// incumplido corta, y el día de hoy sin registrar no corta (todavía se puede cumplir).
function habitCurrentStreak(days, today) {
  const isDone = ds => days[ds] === 'done' || days[ds] === 'studied';
  let current = 0;
  for (let i = 0; i < 730; i++) {
    const d = new Date(today + 'T00:00:00');
    d.setDate(d.getDate() - i);
    const ds = d.toISOString().slice(0, 10);
    if (isDone(ds))                 current++;
    else if (days[ds] === 'rest')   { /* neutral */ }
    else if (days[ds] === 'missed') break;
    else if (ds === today)          { /* not logged yet — don't break */ }
    else                            break;
  }
  return current;
}

function computeCalStreaks(calKey) {
  const days = habitDiasEf(S[calKey]);
  const today = getActiveDate();
  const isDone = ds => days[ds] === 'done' || days[ds] === 'studied';

  const current = habitCurrentStreak(days, today);

  // Best streak: forward from first done day; rest=neutral, missed=reset
  const allDone = Object.keys(days).filter(isDone).sort();
  if (!allDone.length) return { current, best: current };
  const start = new Date(allDone[0] + 'T00:00:00');
  const end   = new Date(today + 'T00:00:00');
  let best = 0, run = 0;
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const ds = d.toISOString().slice(0, 10);
    if (isDone(ds))               { run++; best = Math.max(best, run); }
    else if (days[ds] === 'rest') { /* neutral */ }
    else if (ds <= today)         run = 0;
  }
  return { current, best: Math.max(best, current) };
}

function renderHabitCalendar(calKey, wrapId, title, labelPlural, labelSingle) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;

  const today = getActiveDate();
  const { year: y, month: m } = habitCalState[calKey];
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  let startDow = new Date(y, m, 1).getDay();
  startDow = startDow === 0 ? 6 : startDow - 1; // Mon-based

  const real = S[calKey].days, days = habitDiasEf(S[calKey]);   // days: lo anterior al primer registro se ve como descanso (ALTA-1); real: solo las marcas
  const isDone = ds => days[ds] === 'done' || days[ds] === 'studied';
  let nDone = 0, nPartial = 0, nRest = 0, nMissed = 0, nUnlogged = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = calDateStr(y, m, d);
    if (isDone(ds))                  nDone++;
    else if (days[ds] === 'partial') nPartial++;
    else if (days[ds] === 'missed')  nMissed++;
    else if (days[ds] === 'rest')    { if (real[ds] === 'rest') nRest++; }   // «Descansos» cuenta lo marcado, no lo anterior al inicio
    else if (ds < today)             nUnlogged++;
  }
  const nPoints = nDone + nPartial * 0.5;

  // ── Streaks ──
  const streaks = computeCalStreaks(calKey);

  // ── Weekly breakdown (past days of displayed month) ──
  const weeks = [];
  let week = { done: 0, active: 0 };   // active = días no-descanso hasta hoy
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = calDateStr(y, m, d);
    if (ds <= today && days[ds] !== 'rest') {   // los descansos no cuentan
      week.active++;
      if (isDone(ds))                week.done++;
      else if (days[ds]==='partial') week.done += 0.5;
    }
    if ((startDow + d - 1) % 7 === 6 || d === daysInMonth) {
      if (week.active > 0) weeks.push({ ...week });
      week = { done: 0, active: 0 };
    }
  }
  const weekBarsHTML = weeks.map((w, i) => {
    const donePct = Math.round(w.done / w.active * 100);
    return `<div class="cal-week-row">
      <span class="cal-week-lbl">S${i + 1}</span>
      <div class="cal-week-bar-wrap">
        <div class="cal-week-bar-done" style="width:${donePct}%"></div>
      </div>
      <span class="cal-week-num">${w.done}/${w.active}</span>
    </div>`;
  }).join('');

  // ── Monthly comparison (3 months ending at displayed month) ──
  const monthComp = [];
  for (let i = 2; i >= 0; i--) {
    let cy = y, cm = m - i;
    while (cm < 0) { cm += 12; cy--; }
    const dim = new Date(cy, cm + 1, 0).getDate();
    let mdone = 0, mtotal = 0;
    for (let d = 1; d <= dim; d++) {
      const ds = calDateStr(cy, cm, d);
      if (ds > today) continue;
      if (days[ds] === 'rest') continue;   // los descansos no cuentan
      mtotal++;
      if (isDone(ds))                      mdone++;
      else if (days[ds] === 'partial')     mdone += 0.5;
    }
    if (mtotal > 0) monthComp.push({
      label: CAL_MONTHS[cm].slice(0, 3),
      pct: Math.round(mdone / mtotal * 100),
      done: mdone, total: mtotal
    });
  }
  const monthBarsHTML = monthComp.length > 1 ? monthComp.map(mc =>
    `<div class="cal-month-row">
      <span class="cal-month-lbl">${mc.label}</span>
      <div class="cal-month-bar-wrap"><div class="cal-month-bar-fill" style="width:${mc.pct}%"></div></div>
      <span class="cal-month-pct">${mc.pct}%</span>
    </div>`).join('') : '';

  // ── Grid cells ──
  let cells = '';
  for (let i = 0; i < startDow; i++) {
    cells += `<div class="study-cal-day empty"><div class="study-cal-num"></div><div class="study-cal-dot"></div></div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = calDateStr(y, m, d);
    const st = days[ds];
    const isFuture = ds > today;
    const isToday  = ds === today;
    const colIndex = (startDow + d - 1) % 7;

    let dotCls = '', txt = '';
    if (isDone(ds))            { dotCls = 'studied'; txt = '✓'; }
    else if (st === 'partial') { dotCls = 'partial'; txt = '½'; }
    else if (st === 'missed')  { dotCls = 'missed';  txt = '✗'; }
    else if (st === 'rest')    { dotCls = 'rest';    txt = '—'; }
    else if (!isFuture)        { dotCls = 'unlogged'; }
    else                       { dotCls = 'future'; }

    let dayCls = '';
    if (colIndex >= 5) dayCls += ' weekend';
    if (isToday)       dayCls += ' today-cell';

    cells += `<div class="study-cal-day${dayCls}">
      <div class="study-cal-num">${d}</div>
      <div class="study-cal-dot ${dotCls}" onclick="cycleHabitDay('${calKey}','${ds}',event)">${txt}</div>
    </div>`;
  }

  const weekdayHdrs = ['L','M','X','J','V','S','D']
    .map((w, i) => `<div class="study-cal-weekday${i>=5?' weekend':''}">${w}</div>`)
    .join('');

  wrap.innerHTML = `<div class="card">
    <div class="card-title">${title}</div>
    <div class="study-cal-header">
      <button class="study-cal-nav" onclick="prevHabitMonth('${calKey}')">◀</button>
      <span class="study-cal-title">${CAL_MONTHS[m]} ${y}</span>
      <button class="study-cal-nav" onclick="nextHabitMonth('${calKey}')">▶</button>
    </div>
    <div class="study-cal-weekdays">${weekdayHdrs}</div>
    <div class="study-cal-grid">${cells}</div>
    <div class="study-cal-stats">
      <div class="study-cal-stat">
        <span class="study-cal-stat-num" style="color:var(--accent)">${nPoints}</span>
        <span class="study-cal-stat-label">${labelPlural}</span>
      </div>
      <div class="study-cal-stat">
        <span class="study-cal-stat-num" style="color:var(--ts)">${nRest}</span>
        <span class="study-cal-stat-label">Descansos</span>
      </div>
      <div class="study-cal-stat">
        <span class="study-cal-stat-num" style="color:var(--danger)">${nMissed}</span>
        <span class="study-cal-stat-label">Incumplidos</span>
      </div>
      <div class="study-cal-stat">
        <span class="study-cal-stat-num" style="color:var(--tt)">${nUnlogged}</span>
        <span class="study-cal-stat-label">Sin registro</span>
      </div>
      <div class="study-cal-stat">
        <span class="study-cal-stat-num" style="color:var(--accent)">${streaks.current}</span>
        <span class="study-cal-stat-label">🔥 Racha</span>
      </div>
    </div>
    ${weekBarsHTML ? `<div class="cal-chart-section">
      <div class="cal-chart-title">Desglose semanal</div>
      ${weekBarsHTML}
    </div>` : ''}
    ${monthBarsHTML ? `<div class="cal-chart-section">
      <div class="cal-chart-title">Comparativa mensual</div>
      <div class="cal-best-streak">Mejor racha histórica: <strong>${streaks.best} días</strong></div>
      ${monthBarsHTML}
    </div>` : ''}
    <div class="study-cal-legend">
      <div class="study-cal-legend-item">
        <div class="study-cal-legend-dot" style="background:var(--accent)"></div>${labelSingle} (1 toque)
      </div>
      <div class="study-cal-legend-item">
        <div class="study-cal-legend-dot" style="background:linear-gradient(to right,var(--ok) 50%,var(--danger) 50%)"></div>Parcial (2 toques)
      </div>
      <div class="study-cal-legend-item">
        <div class="study-cal-legend-dot" style="background:rgba(244,63,94,.75);border:1px solid rgba(244,63,94,.9)"></div>Incumplido (3 toques)
      </div>
      <div class="study-cal-legend-item">
        <div class="study-cal-legend-dot" style="background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3)"></div>Descanso (4 toques)
      </div>
      <div class="study-cal-legend-item">
        <div class="study-cal-legend-dot" style="background:transparent;border:1.5px dashed rgba(255,255,255,.25)"></div>Sin registro
      </div>
    </div>
  </div>`;
}

function renderStudyCalendar()   { renderHabitCalendar('studyCalendar',   'study-cal-wrap',   '📅 Calendario de Estudio',    'Estudiados',  'Estudiado'); }
function renderWorkoutCalendar() { renderHabitCalendar('workoutCalendar', 'workout-cal-wrap', '🏋️ Entrenamientos',           'Entrenados',  'Entrenado'); }
function renderFinanceCalendar() { renderHabitCalendar('financeCalendar', 'finance-cal-wrap', '📒 Registro Contable',        'Registrados', 'Registrado'); }

// ════════════════════════════════════════════════════════
// HABIT TRACKERS  —  multi-hábito, todas las secciones
// ════════════════════════════════════════════════════════

const HABIT_CFG = {
  vida:         { title:'🌱 Hábitos de Vida',         wrap:'vida-habits-wrap'         },
  finanzas:     { title:'📒 Hábitos Contables',         wrap:'finanzas-habits-wrap'     },
  salud:        { title:'❤️ Hábitos de Salud',         wrap:'salud-habits-wrap'        },
  conocimiento: { title:'📚 Hábitos de Aprendizaje',  wrap:'conocimiento-habits-wrap' },
  ia:           { title:'🤖 Hábitos de IA',            wrap:'ia-habits-wrap'           },
};

let _habitActiveId = { vida:null, finanzas:null, salud:null, conocimiento:null, ia:null };
let _habitView = { vida:'month', finanzas:'month', salud:'month', conocimiento:'month', ia:'month' };
let _habitHeatSel = {};   // mapa del año: 'all' o id de hábito
let _habitHeatOff = {};   // semanas hacia atrás respecto de la ventana más reciente

function _getHabits(section) {
  const ht = S.habitTrackers;
  if (!ht) return [];
  if (Array.isArray(ht)) return section === 'vida' ? ht : [];
  return ht[section] || [];
}

function renderHabitsCard(section) {
  const cfg  = HABIT_CFG[section];
  if (!cfg) return;
  const wrap = document.getElementById(cfg.wrap);
  if (!wrap) return;
  habitConciliarArchivados();   // tras un merge entre equipos puede haber un id en los dos lados (ver habitConciliarArchivados)
  const habits = _getHabits(section);
  _sortableSoltar(wrap, '.habit-tabs');   // antes de rehacer las pestañas (ver app.js)

  if (!_habitActiveId[section] || !habits.find(h => h.id === _habitActiveId[section]))
    _habitActiveId[section] = habits[0]?.id || null;

  if (!habits.length) {
    wrap.innerHTML = `<div class="card">
      <div class="card-title">${cfg.title}
        <button class="btn btn-ghost btn-sm" onclick="openAddHabitFor('${section}')">+ Hábito</button>
      </div>
      <div class="empty-state" style="padding:24px 0">Agrega tu primer hábito para comenzar el seguimiento</div>
      <div id="arch-${section}"></div>
    </div>`;
    _habArchRender(section);
    return;
  }

  const PENCIL = `<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;

  const tabsHTML = habits.map(h =>
    `<button class="habit-tab-btn${h.id===_habitActiveId[section]?' active':''}"
      data-id="${h.id}"
      onclick="setHabit('${section}','${h.id}')">
      ${h.emoji||'📌'} ${h.name}
    </button>`).join('');

  wrap.innerHTML = `<div class="card">
    <div class="card-title">${cfg.title}
      <div style="display:flex;gap:6px;align-items:center">
        <button class="icon-btn" onclick="openEditHabitFor('${section}','${_habitActiveId[section]}')" title="Editar">${PENCIL}</button>
        <button class="btn btn-ghost btn-sm" onclick="openHabitBulkMenu(this,'${section}','today')">Marcar todos hoy</button>
        <button class="btn btn-ghost btn-sm" onclick="openAddHabitFor('${section}')">+ Hábito</button>
      </div>
    </div>
    <div class="habit-tabs">${tabsHTML}</div>
    ${(() => { const ah = habits.find(h => h.id === _habitActiveId[section]); return ah && ah.auto ? `<div class="habit-auto-tag">${ah.auto.type === 'comidas' ? '🍽️' : '🌙'} ${habitAutoTexto(ah.auto)}</div>` : ''; })()}
    <div id="habit-stats-${section}"></div>
    <div id="habit-cal-${section}"></div>
    <div id="habit-heat-${section}"></div>
    <div id="habit-chart-wrap-${section}" style="height:120px;margin:12px 0 4px;display:none">
      <canvas id="habit-chart-${section}"></canvas>
    </div>
    <div id="arch-${section}"></div>
  </div>`;
  _habArchRender(section);

  // Permite recorrer los tabs con la rueda del mouse en desktop (sin esto,
  // con muchos hábitos no se llega a los de la derecha porque la rueda
  // solo scrollea vertical).
  const tabsEl = wrap.querySelector('.habit-tabs');
  if (tabsEl) tabsEl.addEventListener('wheel', e => {
    if (e.deltaY === 0) return;
    e.preventDefault();
    tabsEl.scrollLeft += e.deltaY;
  }, { passive: false });

  if (tabsEl && typeof Sortable !== 'undefined') {
    Sortable.create(tabsEl, {
      animation: 150,
      onEnd: (ev) => {
        // Uses live state (not the render-time closure) to avoid re-entrant corruption.
        const cur = _getHabits(section);
        const de = el => cur.find(x => x.id === el.dataset.id);
        const h = de(ev.item), cambio = !!h && !habits.includes(h);   // habits = lo pintado: si no está, S se reemplazó (otro equipo)
        // Nunca se rearma la lista desde la pantalla: podía faltar un alta del otro equipo y se perdía. soltar-habito-conserva
        if (h && !(cambio && ev.oldIndex === ev.newIndex)) {
          let V = Array.from(ev.to.querySelectorAll('.habit-tab-btn[data-id]')).map(de).filter(Boolean);
          if (cambio) V = _tlVecino(V, h, cur);
          const newArr = _tlOrdenNueva(cur.map(x => ({ g: x })), V, h);
          if (Array.isArray(S.habitTrackers)) {
            S.habitTrackers = newArr;
          } else {
            S.habitTrackers[section] = newArr;
          }
          saveState();
        }
        setTimeout(() => renderHabitsCard(section), 0);
      }
    });
  }

  renderHabitCal(section);
}

// Alias para backward compat

// ════════════════════════════════════════════════════════
// HÁBITOS SEGÚN LA HORA (L9) — cada hábito puede tener un «momento del día»
//   habit.momento = 'manana' | 'mediodia' | 'tarde' | 'noche' | 'hora'   (ausente = «Cualquiera»: no aparece en la línea de tiempo)
//   habit.hora    = 'HH:MM'  (solo con momento 'hora': cae en la franja que contiene esa hora y se ordena por hora)
// Las franjas son las de la barra del día (app.js: cmInicioDiaMin / DAY_CUTS / SLEEP): el día arranca a las 5 o cuando se abrió el Centro;
// «Hora de dormir» (el último 10 %) cuenta como Noche.
// Los hábitos con momento viven en «Planificación del día» (card de Vida y vista Día del panel): con hora exacta, en su hora; con franja, al inicio de la franja.
// ════════════════════════════════════════════════════════
const HABIT_MOMENTOS = [['manana', 'Mañana'], ['mediodia', 'Mediodía'], ['tarde', 'Tarde'], ['noche', 'Noche']];

// Franjas de hoy: [{ k, n, a, b }] en minutos desde medianoche.
function habitFranjas() {
  const T0 = cmInicioDiaMin(), T1 = SLEEP * 60, cut = [0, 1, 2, 3, 5].map(i => T0 + DAY_CUTS[i] * (T1 - T0));
  return HABIT_MOMENTOS.map(([k, n], i) => ({ k, n, a: cut[i], b: cut[i + 1] }));
}
function _habHoraMin(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; }
function _habHoraTxt(s) { const m = _habHoraMin(s); return m == null ? '' : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }
// Índice de franja (0-3) de un minuto del día; antes del inicio del día cae en la primera.
function habitFranjaDe(min, F) { if (min < F[0].a) return 0; const i = F.findIndex(f => min < f.b); return i < 0 ? 3 : i; }
// Franja (0-3, o -1 = Cualquiera) y minuto exacto (o null) de un hábito.
function habitMomentoDe(h, F) {
  if (h.momento === 'hora') { const m = _habHoraMin(h.hora); if (m != null) return { fi: habitFranjaDe(m, F), min: m }; }
  const i = HABIT_MOMENTOS.findIndex(x => x[0] === h.momento);
  return { fi: i, min: null };
}
// Clasifica los hábitos de una sección para hoy. Devuelve { F, cur (franja actual, -1 = antes del inicio del día), items[], hechos }.
function habitHoyModelo(section, ahoraMin) {
  const F = habitFranjas(), hoy = getActiveDate();
  const cur = ahoraMin < F[0].a ? -1 : habitFranjaDe(ahoraMin, F);
  const items = _getHabits(section).map((h, ord) => {
    const mo = habitMomentoDe(h, F), est = (h.days || {})[hoy] || '';
    const hecho = est === 'done' || est === 'studied';
    let tipo = 'any';
    if (mo.fi >= 0) {
      const pasadoHora = mo.min != null && mo.min <= ahoraMin;
      if (mo.fi < cur) tipo = est ? 'dn' : 'late';
      else if (mo.fi > cur) tipo = 'fut';
      else tipo = pasadoHora && !est ? 'late' : 'now';
    }
    return { h, ord, fi: mo.fi, min: mo.min, est, hecho, tipo, tarde: tipo === 'late' };
  });
  items.sort((a, b) => (a.fi - b.fi) || ((a.min == null ? 1e4 : a.min) - (b.min == null ? 1e4 : b.min)) || (a.ord - b.ord));
  return { F, cur, items, hechos: items.filter(x => x.hecho).length };
}

function _habAhoraMin() { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); }

// Casilla de hoy (Planificación del día): sin marca → hecho; hecho → la saca; con otra marca (parcial, descanso, no lo hice) abre el menú del día.
function habitHoyToggle(section, id, ev) {
  const h = _getHabits(section).find(x => x.id === id);
  if (!h) return;
  const hoy = getActiveDate(), est = (h.days || {})[hoy];
  if (est && est !== 'done' && est !== 'studied') { openHabitDayMenu(ev && ev.currentTarget, section, id, hoy, ev); return; }
  setHabitDay(section, id, hoy, est ? '' : 'done', ev);
}
// ── Hábitos de hoy con momento, para «Planificación del día» ──
// Solo hoy, de las 5 secciones. «Cualquiera» no entra. pos = minuto donde cae en la línea de tiempo; lateAt = desde qué minuto, sin marca, pasa a ámbar
// (hora exacta: su hora; solo franja: cuando termina la franja). Lo pinta app.js (lista de la card y grilla del panel) con las funciones de abajo.
function plannerHabitosHoy() {
  const ahora = _habAhoraMin(), out = [];
  Object.keys(HABIT_CFG).forEach(sec => {
    const M = habitHoyModelo(sec, ahora);
    M.items.forEach(x => {
      if (x.fi < 0) return;
      const lateAt = x.min != null ? x.min : M.F[x.fi].b;
      out.push({ sec, h: x.h, est: x.est, hecho: x.hecho, pos: x.min != null ? x.min : M.F[x.fi].a, lateAt, late: !x.est && ahora >= lateAt, label: x.min != null ? _habHoraTxt(x.h.hora) : HABIT_MOMENTOS[x.fi][1] });
    });
  });
  return out.sort((a, b) => a.pos - b.pos);   // estable: a igual minuto, el orden de sección y de la lista
}
function _habDiaHTML(x, cls, style) {
  const id = escHtml(x.h.id), nom = escHtml(x.h.name), color = (typeof PLANNER_AREAS !== 'undefined' && PLANNER_AREAS[x.sec] || { cssVar: '--hud' }).cssVar;
  const mark = x.hecho ? '✓' : x.est === 'partial' ? '½' : x.est === 'missed' ? '✗' : x.est === 'rest' ? '—' : '';
  const tit = x.hecho ? 'Hecho hoy: tocá para desmarcar' : x.est ? 'Cambiar la marca de hoy' : 'Marcar hecho hoy';
  return `<div class="${cls}${x.hecho ? ' hecho' : ''}${x.late ? ' late' : ''}" data-hab="${id}" data-sec="${x.sec}" data-pos="${x.pos}" data-lateat="${x.lateAt}" style="${style}--area-c:var(${color})" title="${nom} · hábito de hoy · ${escHtml(x.label)}">`
    + `<span class="pcal-row-time">${escHtml(x.label)}</span><div class="pcal-text">${escHtml(x.h.emoji || '📌')} ${nom}</div>`
    + `<button type="button" class="pcal-hab-cb${x.hecho ? ' on' : x.est ? ' otro' : ''}" aria-label="${tit} · ${nom}" title="${tit}" onclick="event.stopPropagation();habitHoyToggle('${x.sec}','${id}',event)">${mark}</button></div>`;
}
// Fila de la lista (card Planificación del día).
function habitDiaRowHTML(x) { return _habDiaHTML(x, 'pcal-row pcal-hab', ''); }
// Carril de hábitos al costado de la grilla de la vista Día: cada uno a su hora (si se pisan, el siguiente baja un poco).
function habitDiaLaneHTML(hourPx, startMin, endMin) {
  const hs = plannerHabitosHoy();
  if (!hs.length) return '';
  let prev = -1e9;
  const chips = hs.map(x => {
    const top = Math.max((Math.min(Math.max(x.pos, startMin), endMin - 15) - startMin) / 60 * hourPx, prev + 30);
    prev = top;
    return _habDiaHTML(x, 'pcal-hab pcal-hab-chip', `top:${top.toFixed(1)}px;`);
  }).join('');
  return `<div class="pcal-hab-lane" aria-label="Hábitos de hoy" style="background-size:100% ${hourPx}px">${chips}</div>`;
}

// ── Selector «Momento del día» de la ventana de editar hábito ──
function habitMomSet(v) {
  v = HABIT_MOMENTOS.some(x => x[0] === v) || v === 'hora' ? v : '';
  document.getElementById('habitMomento').value = v;
  document.querySelectorAll('#habitMomChips .hm-chip').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); });
  document.getElementById('habitMomHoraWrap').hidden = v !== 'hora';
}
function _habitMomCargar(h) {
  habitMomSet(h && h.momento || '');
  document.getElementById('habitMomHora').value = (h && h.momento === 'hora' && _habHoraMin(h.hora) != null) ? String(h.hora).padStart(5, '0') : '07:00';
}
// Lee el selector → { momento, hora? } ({} = Cualquiera) o undefined si falta la hora (ya avisó con un toast).
function _habitMomLeer() {
  const v = document.getElementById('habitMomento').value;
  if (v === 'hora') {
    const t = document.getElementById('habitMomHora').value;
    if (_habHoraMin(t) == null) { showToast('Poné la hora exacta del hábito'); return undefined; }
    return { momento: 'hora', hora: t };
  }
  return v ? { momento: v } : {};
}

function setHabit(section, id) {
  _habitActiveId[section] = id;
  _habitHeatSel[section] = id;   // el mapa del año acompaña al hábito elegido (se puede pasar a «Todos» con el chip)
  renderHabitsCard(section);
}

function renderHabitCal(section) {
  const calEl   = document.getElementById(`habit-cal-${section}`);
  const statsEl = document.getElementById(`habit-stats-${section}`);
  if (!calEl) return;
  renderHabitHeat(section);

  const activeId = _habitActiveId[section];
  if (!activeId) return;
  const habit = _getHabits(section).find(h => h.id === activeId);
  if (!habit) return;

  const cs    = habitCalState[section];
  const y = cs.year, m = cs.month;
  const days  = habitDiasEf(habit);   // lo anterior al inicio del hábito se ve y cuenta como descanso (ALTA-1)
  const today = getActiveDate();
  const dim   = new Date(y, m+1, 0).getDate();
  let startDow = new Date(y, m, 1).getDay();
  startDow = startDow === 0 ? 6 : startDow - 1;

  const isDone = ds => days[ds] === 'done' || days[ds] === 'studied';

  // ── Stats (los días de descanso no cuentan en el denominador) ──
  let nDone = 0, nPartial = 0, nMissed = 0, nRest = 0, nUnlogged = 0;
  for (let d = 1; d <= dim; d++) {
    const ds = calDateStr(y, m, d);
    if (isDone(ds))                nDone++;
    else if (days[ds]==='partial') nPartial++;
    else if (days[ds]==='missed')  nMissed++;
    else if (days[ds]==='rest')    { if ((habit.days || {})[ds] === 'rest') nRest++; }
    else if (!days[ds] && ds < today) nUnlogged++;
  }
  const nPoints = nDone + nPartial * 0.5;
  // Denominador = días transcurridos (1..ayer, y hoy solo si ya tiene registro) menos descansos.
  let denom = 0;
  for (let d = 1; d <= dim; d++) {
    const ds = calDateStr(y, m, d);
    if (ds > today || (ds === today && !days[ds])) break;
    if (days[ds] !== 'rest') denom++;
  }
  const monthPct = denom ? Math.round(nPoints / denom * 100) : null;
  const pctTxt = monthPct === null ? '—' : monthPct + '%';

  // Current streak
  const curStreak = habitCurrentStreak(days, today);

  // Best streak
  const allDone = Object.keys(days).filter(isDone).sort();
  let bestStreak = curStreak;
  if (allDone.length) {
    const st = new Date(allDone[0] + 'T00:00:00');
    const en = new Date(today + 'T00:00:00');
    let run = 0;
    for (let d = new Date(st); d <= en; d.setDate(d.getDate() + 1)) {
      const ds = d.toISOString().slice(0, 10);
      if (isDone(ds))            { run++; bestStreak = Math.max(bestStreak, run); }
      else if (days[ds]==='rest') { /* neutral */ }
      else if (ds <= today)       run = 0;
    }
  }

  // ── Summary stats (estilos finanzas) ────────────────
  if (statsEl) {
    const pctClamped = monthPct === null ? 0 : Math.max(0, Math.min(100, monthPct));
    // Anillo "Reactor" (reactor-habitos.js): canvas + el % como texto encima (el texto queda legible para lectores y tests).
    statsEl.innerHTML = `
    <div class="habit-ring-row" style="margin:10px 0 6px">
      <div class="habit-reactor">
        <canvas class="habit-reactor-cv" role="img" aria-label="${pctTxt} del mes · racha ${curStreak} · mejor racha ${bestStreak}"></canvas>
        <span class="habit-ring-txt">${pctTxt}</span>
      </div>
      <div class="hs-row">
        <div class="hs" style="--c:var(--ok)">
          <div class="hs-l">Racha</div>
          <div class="hs-n">${curStreak}<small>${curStreak === 1 ? 'día' : 'días'}</small></div>
          <div class="hs-bar" aria-hidden="true"><u style="width:${bestStreak ? Math.round(curStreak / bestStreak * 100) : 0}%"></u></div>
          <div class="hs-s">${!bestStreak ? 'sin racha todavía' : curStreak === bestStreak ? 'en tu récord' : 'a ' + (bestStreak - curStreak) + (bestStreak - curStreak === 1 ? ' día' : ' días') + ' del récord'}</div>
        </div>
        <div class="hs" style="--c:var(--card-accent,var(--accent))">
          <div class="hs-l">Completados</div>
          <div class="hs-n">${denom ? nPoints.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '<small>/' + denom + '</small>' : '—'}</div>
          <div class="hs-bar" aria-hidden="true"><u style="width:${pctClamped}%"></u></div>
          <div class="hs-s">este mes</div>
        </div>
        <div class="hs" style="--c:var(--warn)">
          <div class="hs-l">Mejor racha</div>
          <div class="hs-n">${bestStreak}<small>${bestStreak === 1 ? 'día' : 'días'}</small></div>
          <div class="hs-s">récord</div>
        </div>
      </div>
    </div>`;
    if (window.ReactorHabitos) ReactorHabitos.mount(statsEl.querySelector('.habit-reactor-cv'), { key: section, pct: pctClamped, racha: curStreak, mejor: bestStreak, dim });
  }

  // ── Calendar grid ────────────────────────────────────
  let cells = '';
  for (let i = 0; i < startDow; i++)
    cells += `<div class="study-cal-day empty"><div class="study-cal-num"></div><div class="study-cal-dot"></div></div>`;

  for (let d = 1; d <= dim; d++) {
    const ds = calDateStr(y, m, d);
    const isFuture = ds > today, isToday = ds === today;
    const colIndex = (startDow + d - 1) % 7;
    const st = days[ds];
    let dotCls = '', txt = '';
    if (isDone(ds))           { dotCls='studied'; txt='✓'; }
    else if (st==='partial')  { dotCls='partial'; txt='½'; }
    else if (st==='missed')   { dotCls='missed';  txt='✗'; }
    else if (st==='rest')     { dotCls='rest';    txt='—'; }
    else if (!isFuture)       { dotCls='unlogged'; }
    else                      { dotCls='future'; }
    let dayCls = '';
    if (colIndex >= 5) dayCls += ' weekend';
    if (isToday)       dayCls += ' today-cell';
    cells += `<div class="study-cal-day${dayCls}">
      <div class="study-cal-num">${d}</div>
      <div class="study-cal-dot ${dotCls}"
        ${!isFuture?`onclick="openHabitDayMenu(this,'${section}','${habit.id}','${ds}',event)"`:''}>${txt}</div>
    </div>`;
  }

  const view = _habitView[section] || 'month';
  const toggle = `<div class="habit-view-toggle">
    <button class="${view==='month'?'active':''}" onclick="_setHabitView('${section}','month')">Mes</button>
    <button class="${view==='year'?'active':''}" onclick="_setHabitView('${section}','year')">Año</button>
    ${view==='month' ? `<button class="habit-bulk-btn" onclick="openHabitBulkMenu(this,'${section}','month')">Completar mes</button>` : ''}
  </div>`;

  if (view === 'year') {
    calEl.innerHTML = toggle;   // el mapa vive en #habit-heat-<sección>, justo debajo (renderHabitHeat)
    const cw = document.getElementById(`habit-chart-wrap-${section}`);
    if (cw) cw.style.display = 'none';
    return;
  }

  const WD = ['L','M','X','J','V','S','D'];
  calEl.innerHTML = toggle + `
    <div class="study-cal-header" style="margin-top:8px">
      <button class="study-cal-nav" onclick="_habitMonthNav('${section}',-1)">‹</button>
      <div class="study-cal-title">${CAL_MONTHS[m]} ${y}</div>
      <button class="study-cal-nav" onclick="_habitMonthNav('${section}',1)">›</button>
    </div>
    <div class="study-cal-weekdays">
      ${WD.map(w=>`<div class="study-cal-weekday${w==='S'||w==='D'?' weekend':''}">${w}</div>`).join('')}
    </div>
    <div class="study-cal-grid">${cells}</div>
    <div class="study-cal-legend" style="margin-top:10px">
      <div class="study-cal-legend-item"><div class="study-cal-legend-dot" style="background:var(--accent)"></div>Hecho</div>
      <div class="study-cal-legend-item"><div class="study-cal-legend-dot" style="background:linear-gradient(to right,var(--ok) 50%,var(--danger) 50%)"></div>Parcial</div>
      <div class="study-cal-legend-item"><div class="study-cal-legend-dot" style="background:rgba(244,63,94,.75);border:1px solid rgba(244,63,94,.9)"></div>Incumplido</div>
      <div class="study-cal-legend-item"><div class="study-cal-legend-dot" style="background:rgba(255,255,255,.15);border:1.5px solid rgba(255,255,255,.22)"></div>Descanso</div>
      <div class="study-cal-legend-item"><div class="study-cal-legend-dot" style="background:transparent;border:1.5px dashed rgba(255,255,255,.25)"></div>Sin registro</div>
    </div>`;

  // ── Monthly chart (últimos 6 meses) ─────────────────
  _renderHabitChart(section, habit);
}

function _setHabitView(section, view) {
  _habitView[section] = view;
  if (view === 'year') { _habitHeatSel[section] = _habitActiveId[section] || 'all'; _habitHeatOff[section] = 0; }
  renderHabitCal(section);
}

// ── Mapa de calor de la sección (HUD D6): un cuadradito por día, intensidad = hechos / (hábitos que aplican − descansos),
//    usando SOLO los hábitos de esa sección. Mismos criterios que el calendario: 'done'/'studied' = 1, 'partial' = 0,5,
//    'rest' no cuenta ni arriba ni abajo; el resto (sin registro, incumplido) cuenta en el denominador.
//    Un hábito "aplica" desde su inicio (habitInicio: alta leída del id o primer registro, el más temprano) y nunca en el futuro.
//    Devuelve { n: nivel 0-4, o -1 si el día es neutro (todo en descanso / nada aplica), pts, den, rest }.
function habitHeatDay(habits, ds, today) {
  let pts = 0, den = 0, rest = 0;
  if (ds <= today) {
    for (const h of habits) {
      const days = h.days || {}, st = days[ds];
      const ini = habitInicio(h);   // alta (id) o primer registro, el más temprano (ALTA-1)
      if (!ini || ds < ini) continue;
      if (st === 'rest') { rest++; continue; }
      den++;
      if (st === 'done' || st === 'studied') pts++;
      else if (st === 'partial') pts += 0.5;
    }
  }
  const n = den === 0 ? -1 : pts === 0 ? 0 : Math.min(4, Math.ceil(pts / den * 4));
  return { n, pts, den, rest };
}

// Mapa unificado (pestaña «Año»): el año en curso (hasta HEAT_MAX_WEEKS = 52 semanas) con celdas de al menos HEAT_MIN_CELL px.
// Si el ancho no alcanza (celu) muestra las últimas N semanas que entran y se pagina hacia atrás con ‹ › — nunca hay scroll horizontal.
// Chips: «Todos» = intensidad por día (habitHeatDay); un hábito = estado del día (hecho/parcial/incumplido/descanso/sin registro).
const HEAT_MAX_WEEKS = 52, HEAT_MIN_CELL = 10;
function _habitHeatWeeks(el) {
  const w = (el.clientWidth || Math.min(window.innerWidth - 60, 560)) - 16 - 14;   // menos el padding de .hh y la columna de días
  return Math.max(13, Math.min(HEAT_MAX_WEEKS, Math.floor(w / (HEAT_MIN_CELL + 3))));   // + el gap de .hh-grid
}
function habitHeatSel(section, id) {
  _habitHeatSel[section] = id;
  renderHabitHeat(section);
}
function _habitHeatPage(section, dir) {
  _habitHeatOff[section] = Math.max(0, (_habitHeatOff[section] || 0) + dir);
  renderHabitHeat(section);
}
const _HEAT_ESTADO = { done: 'Hecho', studied: 'Hecho', partial: 'Parcial', missed: 'Incumplido', rest: 'Descanso' };
const _HEAT_CLS = { done: 'done', studied: 'done', partial: 'partial', missed: 'missed', rest: 'rest' };
function renderHabitHeat(section) {
  const el = document.getElementById(`habit-heat-${section}`);
  if (!el) return;
  const habits = _getHabits(section);
  if (!habits.length || (_habitView[section] || 'month') !== 'year') { el.innerHTML = ''; return; }
  if (!el._hro && typeof ResizeObserver !== 'undefined') {   // al mostrarse la pestaña o girar el celu, recalcula cuántas semanas entran
    el._hro = new ResizeObserver(() => { if (el.isConnected && el.clientWidth && _habitHeatWeeks(el) !== el._hn) renderHabitHeat(section); });
    el._hro.observe(el);
  }
  const N = _habitHeatWeeks(el);
  el._hn = N;
  const maxOff = HEAT_MAX_WEEKS - N;
  const off = Math.min(maxOff, _habitHeatOff[section] || 0);
  _habitHeatOff[section] = off;
  let sel = _habitHeatSel[section] || 'all';
  const hab = sel === 'all' ? null : habits.find(h => h.id === sel);
  if (sel !== 'all' && !hab) sel = _habitHeatSel[section] = 'all';
  const habDias = hab ? habitDiasEf(hab) : null;   // lo anterior al inicio del hábito se pinta como descanso (ALTA-1)
  const today = getActiveDate();
  const t0 = new Date(today + 'T00:00:00');
  let dow = t0.getDay(); dow = dow === 0 ? 6 : dow - 1;
  const d = new Date(t0);
  d.setDate(d.getDate() - dow - (N - 1 + off) * 7);   // lunes de la primera columna
  const MON = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const WD = ['L','','X','','V','','D'];
  const f = v => String(v).replace('.', ',');
  let html = '<span class="hh-corner"></span>' + WD.map(w => `<span class="hh-wd">${w}</span>`).join('');
  for (let c = 0; c < N; c++) {
    html += `<span class="hh-mon">${d.getDate() <= 7 && c < N - 2 ? MON[d.getMonth()] : ''}</span>`;   // sin rótulo en las 2 últimas columnas: no cabe y se saldría de la grilla
    for (let r = 0; r < 7; r++) {
      const ds = calDateStr(d.getFullYear(), d.getMonth(), d.getDate());
      let cls = 'hh-cell', info = '';
      if (ds > today) cls += ' fut';
      else {
        const fecha = d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
        if (ds === today) cls += ' hh-today';
        if (hab) {
          const st = habDias[ds];
          cls += ' on s-' + (_HEAT_CLS[st] || 'none');
          info = `${fecha} · ${_HEAT_ESTADO[st] || 'Sin registro'}`;
        } else {
          const x = habitHeatDay(habits, ds, today);
          cls += x.n < 0 ? ' neu' : ` on l${x.n}`;
          info = `${fecha} · ` + (x.n < 0 ? 'sin hábitos que cuenten' : `${f(x.pts)} de ${x.den}`) + (x.rest ? ` · ${x.rest} en descanso` : '');
        }
      }
      html += `<span class="${cls}" style="--hc:${c};--hr:${r}"${info ? ` data-i="${escHtml(info)}" title="${escHtml(info)}"` : ''}></span>`;
      d.setDate(d.getDate() + 1);
    }
  }
  const chips = `<button type="button" class="hh-chip${sel === 'all' ? ' sel' : ''}" data-h="all" aria-pressed="${sel === 'all'}">Todos</button>`
    + habits.map(h => `<button type="button" class="hh-chip${h.id === sel ? ' sel' : ''}" data-h="${escHtml(h.id)}" aria-pressed="${h.id === sel}"><span class="hh-em" aria-hidden="true">${escHtml(h.emoji || '📌')}</span> ${escHtml(h.name)}</button>`).join('');
  const nav = maxOff > 0 ? `<span class="hh-nav"><button type="button" class="hh-pg" data-pg="1" aria-label="Semanas anteriores"${off >= maxOff ? ' disabled' : ''}>‹</button><button type="button" class="hh-pg" data-pg="-1" aria-label="Semanas más recientes"${off <= 0 ? ' disabled' : ''}>›</button></span>` : '';
  const leg = hab
    ? `<span class="hh-leg hh-leg-st"><span><i class="hh-cell on s-done"></i>Hecho</span><span><i class="hh-cell on s-partial"></i>Parcial</span><span><i class="hh-cell on s-missed"></i>Incumplido</span><span><i class="hh-cell on s-rest"></i>Descanso</span><span><i class="hh-cell on s-none"></i>Sin registro</span></span>`
    : `<span class="hh-leg">Menos<i class="hh-cell on l0"></i><i class="hh-cell on l1"></i><i class="hh-cell on l2"></i><i class="hh-cell on l3"></i><i class="hh-cell on l4"></i>Más</span>`;
  const chipsX = el.querySelector('.hh-chips')?.scrollLeft || 0;   // la fila de chips se desliza: al repintar se queda donde estaba
  el.innerHTML = `<div class="hh" role="group" aria-label="Mapa de calor de hábitos de las últimas ${N} semanas">
    <div class="hh-chips" aria-label="Hábito del mapa">${chips}</div>
    <div class="hh-title"><span>Mapa de calor <em>· ${N} semanas</em></span>${nav}</div>
    <div class="hh-grid" role="img" aria-label="${hab ? escHtml(hab.name) : 'Todos los hábitos'}" style="grid-template-columns:14px repeat(${N},minmax(0,1fr))">${html}</div>
    <div class="hh-foot"><span class="hh-info">Tocá un día</span>${leg}</div>
  </div>`;
  const row = el.querySelector('.hh-chips'), pick = row.querySelector('.hh-chip.sel');
  row.scrollLeft = chipsX;
  if (pick) { const r = row.getBoundingClientRect(), p = pick.getBoundingClientRect(); if (p.left < r.left || p.right > r.right - 22) row.scrollLeft += p.left - r.left - (r.width - p.width) / 2; }   // el chip elegido siempre a la vista
  const info = el.querySelector('.hh-info');
  const show = e => { const c = e.target.closest('.hh-cell[data-i]'); if (c) info.textContent = c.dataset.i; };
  el.querySelector('.hh-grid').addEventListener('mouseover', show);
  el.querySelector('.hh-grid').addEventListener('click', show);
  el.querySelectorAll('.hh-chip').forEach(b => b.addEventListener('click', () => habitHeatSel(section, b.dataset.h)));
  el.querySelectorAll('.hh-pg').forEach(b => b.addEventListener('click', () => _habitHeatPage(section, +b.dataset.pg * N)));
}

// Gráfico del año (pestaña Mes, bajo el calendario): 12 columnas LED, una por mes, con el % de los días cumplidos del hábito elegido.
// Mismo cálculo de siempre (descansos fuera, parcial = 0,5, lo anterior al alta es descanso); en el mes en curso solo cuentan los días que ya pasaron.
// Un mes sin días que cuenten es null («sin datos»), nunca un 0 inventado.
function habitYearData(habit) {
  const today = getActiveDate(), now = new Date(today + 'T00:00:00'), dEf = habitDiasEf(habit), out = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y2 = d.getFullYear(), m2 = d.getMonth(), dim = new Date(y2, m2 + 1, 0).getDate();
    let done = 0, den = 0;
    for (let dd = 1; dd <= dim; dd++) {
      const ds = _dStr(y2, m2, dd);
      if (ds > today) break;                // los días que todavía no pasaron no cuentan
      const st = dEf[ds];
      if (st === 'rest') continue;          // los descansos no cuentan (incluye lo anterior al inicio, ALTA-1)
      den++;
      if (st === 'done' || st === 'studied') done++;
      else if (st === 'partial') done += 0.5;
    }
    out.push({ y: y2, m: m2, lbl: CAL_MONTHS[m2].slice(0, 3), done, den, pct: den ? Math.round(done / den * 100) : null, cur: i === 0 });
  }
  return out;
}
const _vphF = n => String(Math.round(n * 10) / 10).replace('.', ',');
function _vphTip(rows, sel) {
  const r = rows[sel];
  const det = r.pct == null ? 'sin datos: no hay días que cuenten en este mes'
    : `${r.pct} % · ${_vphF(r.done)} de ${r.den} días${r.cur ? ' que ya pasaron' : ''} (sin contar descansos)`;
  const N = 24, on = r.pct == null ? 0 : Math.round(r.pct / 100 * N);
  const leds = r.pct == null ? '' : `<span class="vph-leds" aria-hidden="true">${Array.from({ length: N }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</span>`;
  return `<b>${r.lbl} ${r.y}${r.cur ? ' (en curso)' : ''}</b><span>${det}</span>${leds}`;
}
function _renderHabitChart(section, habit) {
  const wrapEl = document.getElementById(`habit-chart-wrap-${section}`);
  if (!wrapEl) return;
  const rows = habitYearData(habit), N = 20;
  const ok = rows.filter(r => r.pct != null && r.pct > 0), avg = ok.length ? Math.round(ok.reduce((a, r) => a + r.pct, 0) / ok.length) : 0;
  const hay = rows.some(r => r.pct != null && r.pct > 0);
  wrapEl.style.display = ''; wrapEl.style.height = 'auto'; wrapEl.style.margin = '';
  wrapEl.className = 'vph-hy-wrap';
  wrapEl.style.setProperty('--vph-c', `var(--c-${section}, var(--c-vida))`);
  const sel = rows.length - 1;
  const cols = rows.map((r, i) => {
    const nd = r.pct == null, on = nd ? 0 : Math.round(r.pct / 100 * N);
    const leds = Array.from({ length: N }, (_, k) => `<i class="${k < on ? 'on' : ''}${k === on - 1 ? ' top' : ''}" style="--i:${k}"></i>`).join('');
    return `<button type="button" class="vph-col${nd ? ' nd' : ''}${r.cur ? ' cur' : ''}${!nd && r.pct < 50 ? ' lo' : ''}${i === sel ? ' sel' : ''}" data-i="${i}" style="--m:${i};--h:${nd ? 40 : r.pct}" aria-label="${r.lbl} ${r.y}: ${nd ? 'sin datos' : r.pct + ' %'}">${leds}<span class="vph-v">${nd ? '' : r.pct + ' %'}</span></button>`;
  }).join('');
  const yax = [100, 75, 50, 25, 0].map(v => `<span style="top:calc(20px + (100% - 20px) * ${(100 - v) / 100})">${v}</span>`).join('');
  let lead = 0; while (lead < rows.length && rows[lead].pct == null) lead++;   // meses sin datos al principio: un solo rótulo que los abarca
  const ndLbl = lead ? `<span class="vph-nd" style="--k:${lead}">sin datos</span>` : '';
  const avgLn = hay ? `<div class="vph-avg" style="bottom:calc((100% - 20px) * ${avg / 100})"><span>promedio ${avg} %</span></div>` : '';
  const tail = hay ? `<div class="vph-tip" aria-live="polite">${_vphTip(rows, sel)}</div>`
    : `<div class="vph-empty"><span class="vph-ring" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg"></i>`).join('')}</span><p><b>Este gráfico se llena con los días que marcás.</b> Marcá hoy en el calendario de arriba y se enciende la barra de este mes; cada mes cuenta solo los días que ya pasaron, sin los de descanso.</p></div>`;
  wrapEl.innerHTML = `<i class="vph-hc tl"></i><i class="vph-hc tr"></i><i class="vph-hc bl"></i><i class="vph-hc br"></i>
    <div class="vph-hy-h"><b>Cómo viene cada mes</b><small>% de los días cumplidos · últimos 12 meses</small></div>
    <div class="vph-hy"><div class="vph-hy-y" aria-hidden="true">${yax}</div><div class="vph-hy-c">${avgLn}${ndLbl}${cols}</div></div>
    <div class="vph-hy-x" aria-hidden="true">${rows.map(r => `<span class="${r.cur ? 'cur' : ''}">${r.lbl}</span>`).join('')}</div>${tail}`;
  if (!hay) return;
  const tip = wrapEl.querySelector('.vph-tip');
  wrapEl.querySelectorAll('.vph-col').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.i;
    wrapEl.querySelectorAll('.vph-col.sel').forEach(x => x.classList.remove('sel'));
    b.classList.add('sel'); tip.innerHTML = _vphTip(rows, i);
  }));
}

// Aplica un estado a un día del hábito: 'done' | 'partial' | 'missed' | 'rest' | null (borrar).
// El festejo salta solo al pasar a "hecho" en el día activo (no al rellenar días viejos).
function setHabitDay(section, habitId, ds, estado, ev) {
  const habit = _getHabits(section).find(h => h.id === habitId);
  if (!habit) return;
  if (!habit.days) habit.days = {};
  const prev = habit.days[ds];
  if (estado) habit.days[ds] = estado; else delete habit.days[ds];
  saveState(); renderHabitCal(section); checkAchievements();
  const eraHecho = prev==='done'||prev==='studied';
  if (estado==='done' && !eraHecho && ds===getActiveDate() && typeof celebrateHabit==='function')
    celebrateHabit(habit.name, habit.emoji, habitCurrentStreak(habit.days, ds), ev);
  // Las actividades del planner vinculadas a este hábito muestran su estado: repintar.
  if (typeof renderDayPlanner === 'function') renderDayPlanner();
}

// ── Menú de un día del calendario de hábitos ─────────────────
// Un toque abre el menú (popover anclado a la celda; hoja inferior en pantallas angostas);
// elegir aplica el estado y cierra. Un solo menú a la vez.
const HABIT_DAY_OPTS = [
  { st:'done',    label:'Hecho',      sw:'hdm-sw-done',    txt:'✓' },
  { st:'partial', label:'Parcial',    sw:'hdm-sw-partial', txt:'½' },
  { st:'missed',  label:'No lo hice', sw:'hdm-sw-missed',  txt:'✗' },
  { st:'rest',    label:'Descanso',   sw:'hdm-sw-rest',    txt:'—' },
];
let _hdm = null;   // menú abierto: { el, back, key, onOutside, onKey, onClose }

function closeHabitDayMenu() {
  if (!_hdm) return;
  document.removeEventListener('pointerdown', _hdm.onOutside, true);
  document.removeEventListener('keydown', _hdm.onKey, true);
  window.removeEventListener('resize', _hdm.onClose);
  window.removeEventListener('scroll', _hdm.onClose, true);
  _hdm.el.remove();
  if (_hdm.back) _hdm.back.remove();
  _hdm = null;
}

function openHabitDayMenu(anchor, section, habitId, ds, ev) {
  const key = section + '|' + habitId + '|' + ds;
  if (_hdm && _hdm.key === key) { closeHabitDayMenu(); return; }   // volver a tocar la celda cierra
  closeHabitDayMenu();
  const habit = _getHabits(section).find(h => h.id === habitId);
  if (!habit || ds > getActiveDate()) return;
  const cur = (habit.days || {})[ds];
  const curNorm = cur === 'studied' ? 'done' : cur;
  const sheet = window.matchMedia('(max-width: 480px)').matches;

  const el = document.createElement('div');
  el.className = 'hdm-menu' + (sheet ? ' hdm-sheet' : '');
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', 'Marcar ' + habit.name + ' · ' + fmtDate(ds));
  const item = (st, label, swCls, txt) => {
    const on = st !== '' && st === curNorm;
    return `<button type="button" role="menuitem" class="hdm-item${on?' is-current':''}${st===''?' hdm-clear':''}" data-st="${st}"${on?' aria-current="true"':''}>
      <span class="hdm-sw ${swCls}">${txt}</span><span class="hdm-label">${label}</span>${on?'<span class="hdm-check">●</span>':''}
    </button>`;
  };
  el.innerHTML = `<div class="hdm-title">${escHtml(habit.emoji||'')} ${escHtml(habit.name)} · ${escHtml(fmtDate(ds))}</div>`
    + HABIT_DAY_OPTS.map(o => item(o.st, o.label, o.sw, o.txt)).join('')
    + (cur ? item('', 'Borrar', 'hdm-sw-clear', '⌫') : '');

  let back = null;
  if (sheet) { back = document.createElement('div'); back.className = 'hdm-back'; document.body.appendChild(back); }
  document.body.appendChild(el);

  const rect0 = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
  el.addEventListener('click', e => {
    const b = e.target.closest('.hdm-item');
    if (!b) return;
    const st = b.dataset.st || null;
    closeHabitDayMenu();
    // El festejo (destello) sale de la celda: la celda vieja se repinta, así que se le pasa su posición.
    setHabitDay(section, habitId, ds, st, rect0 ? { currentTarget: { getBoundingClientRect: () => rect0 } } : null);
  });

  const onOutside = e => {
    if (el.contains(e.target)) return;
    if (anchor && anchor.contains && anchor.contains(e.target)) return;   // el click de la celda lo resuelve (cierra)
    closeHabitDayMenu();
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); closeHabitDayMenu(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...el.querySelectorAll('.hdm-item')];
    const i = items.indexOf(document.activeElement);
    const n = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[n].focus();
  };
  // Popover: si la celda se mueve (scroll/resize, o el scroll suave que sigue a un cambio de pestaña) el menú
  // la acompaña; solo se cierra si la celda desaparece o sale de la pantalla. La hoja inferior es modal y no la sigue.
  const place = () => {
    const r = anchor.getBoundingClientRect(), m = 8;
    const w = el.offsetWidth, h = el.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const left = Math.max(m, Math.min(r.left + r.width / 2 - w / 2, vw - w - m));
    let top = r.bottom + 6;
    if (top + h > vh - m) top = r.top - h - 6;      // no entra abajo: arriba
    top = Math.max(m, Math.min(top, vh - h - m));
    el.style.left = left + 'px'; el.style.top = top + 'px';
  };
  const onClose = e => {
    if (e && e.target && e.target !== window && e.target !== document && el.contains(e.target)) return;
    if (!anchor || !anchor.isConnected) { closeHabitDayMenu(); return; }
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { closeHabitDayMenu(); return; }
    place();
  };
  _hdm = { el, back, key, onOutside, onKey, onClose };
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  if (!sheet) {
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
  }

  if (!sheet && anchor && anchor.getBoundingClientRect) place();
  const first = el.querySelector('.hdm-item.is-current') || el.querySelector('.hdm-item');
  if (first) first.focus({ preventScroll: true });
}

// ── Atajos de llenado ────────────────────────────────────────
// 'month': completa los días SIN registro del mes visible (1..hoy) del hábito activo.
// 'today': marca HOY en los hábitos de la sección que no tienen registro hoy.
// Nunca toca días futuros ni pisa un registro existente. Un solo saveState y un solo repintado.
function openHabitBulkMenu(anchor, section, modo) {
  const key = 'bulk|' + section + '|' + modo;
  if (_hdm && _hdm.key === key) { closeHabitDayMenu(); return; }
  closeHabitDayMenu();
  const sheet = window.matchMedia('(max-width: 480px)').matches;
  const el = document.createElement('div');
  el.className = 'hdm-menu' + (sheet ? ' hdm-sheet' : '');
  el.setAttribute('role', 'menu');
  el.innerHTML = `<div class="hdm-title">${modo === 'month' ? 'Completar los días vacíos con…' : 'Marcar hoy con…'}</div>`
    + HABIT_DAY_OPTS.map(o => `<button type="button" role="menuitem" class="hdm-item" data-st="${o.st}">
      <span class="hdm-sw ${o.sw}">${o.txt}</span><span class="hdm-label">${o.label}</span></button>`).join('');
  let back = null;
  if (sheet) { back = document.createElement('div'); back.className = 'hdm-back'; document.body.appendChild(back); }
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const b = e.target.closest('.hdm-item');
    if (!b) return;
    closeHabitDayMenu();
    if (modo === 'month') habitFillMonth(section, b.dataset.st);
    else habitMarkAllToday(section, b.dataset.st);
  });
  const onOutside = e => {
    if (el.contains(e.target) || (anchor && anchor.contains(e.target))) return;
    closeHabitDayMenu();
  };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); closeHabitDayMenu(); } };
  // Popover: acompaña al botón si se mueve (scroll/resize); solo se cierra si el botón desaparece o sale de la pantalla.
  const place = () => {
    const r = anchor.getBoundingClientRect(), m = 8;
    const w = el.offsetWidth, h = el.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    el.style.left = Math.max(m, Math.min(r.right - w, vw - w - m)) + 'px';
    let top = r.bottom + 6;
    if (top + h > vh - m) top = r.top - h - 6;
    el.style.top = Math.max(m, Math.min(top, vh - h - m)) + 'px';
  };
  const onClose = e => {
    if (e && e.target && e.target !== window && e.target !== document && el.contains(e.target)) return;
    if (!anchor.isConnected) { closeHabitDayMenu(); return; }
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { closeHabitDayMenu(); return; }
    place();
  };
  _hdm = { el, back, key, onOutside, onKey, onClose };
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  if (!sheet) {
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    place();
  }
  const first = el.querySelector('.hdm-item');
  if (first) first.focus({ preventScroll: true });
}

// Aplica [{habit, ds}] con `estado` y registra el deshacer. Un solo guardado y repintado.
function _habitBulkApply(section, items, estado, descripcion) {
  items.forEach(({ habit, ds }) => { if (!habit.days) habit.days = {}; habit.days[ds] = estado; });
  const repintar = () => {
    saveState(); renderHabitCal(section); checkAchievements();
    if (typeof renderDayPlanner === 'function') renderDayPlanner();
  };
  repintar();
  const marcas = items.map(({ habit, ds }) => ({ id: habit.id, ds }));
  const deshacer = () => {
    // Cada hábito se busca de nuevo por id (un cambio del otro equipo reemplaza S entero: bloque-deshacer-por-id).
    // Solo revierte lo que sigue igual a lo que se puso (no pisa ediciones posteriores).
    let n = 0;
    marcas.forEach(({ id, ds }) => {
      const h = _getHabits(section).find(x => x.id === id) || habitArchivado(id, section);
      if (h && h.days && h.days[ds] === estado) { delete h.days[ds]; n++; }
    });
    if (!n) return false;
    repintar();
  };
  if (window.CMUndo) CMUndo.registrar({ descripcion, deshacer });
  else showToast(descripcion, 4000);
}

function habitFillMonth(section, estado) {
  const habit = _getHabits(section).find(h => h.id === _habitActiveId[section]);
  if (!habit || !HABIT_DAY_OPTS.some(o => o.st === estado)) return;
  const cs = habitCalState[section], today = getActiveDate();
  const dim = new Date(cs.year, cs.month + 1, 0).getDate();
  const items = [], ini = habitInicio(habit);
  for (let d = 1; d <= dim; d++) {
    const ds = calDateStr(cs.year, cs.month, d);
    if (ds > today) break;
    if (ini != null && ds < ini) continue;   // lo anterior al inicio del hábito queda como descanso: «completar» no lo marca (ALTA-1)
    if (!(habit.days || {})[ds]) items.push({ habit, ds });
  }
  if (!items.length) { showToast('No hay días vacíos para completar'); return; }
  _habitBulkApply(section, items, estado,
    'Se completaron ' + items.length + (items.length === 1 ? ' día' : ' días'));
}

function habitMarkAllToday(section, estado) {
  if (!HABIT_DAY_OPTS.some(o => o.st === estado)) return;
  const today = getActiveDate();
  const items = _getHabits(section).filter(h => !(h.days || {})[today]).map(habit => ({ habit, ds: today }));
  if (!items.length) { showToast('Todos los hábitos ya tienen registro hoy'); return; }
  _habitBulkApply(section, items, estado,
    items.length + (items.length === 1 ? ' hábito marcado' : ' hábitos marcados'));
}

function _habitMonthNav(section, dir) {
  const s = habitCalState[section];
  if (!s) return;
  s.month += dir;
  if (s.month < 0)  { s.month=11; s.year--; }
  if (s.month > 11) { s.month=0;  s.year++; }
  renderHabitCal(section);
}

function openAddHabitFor(section) {
  document.getElementById('habitModalTitle').textContent = 'Nuevo hábito';
  document.getElementById('habitSection').value = section;
  document.getElementById('habitId').value      = '';
  document.getElementById('habitName').value    = '';
  document.getElementById('habitEmoji').value   = '';
  document.getElementById('habitDeleteBtn').style.display = 'none';
  document.getElementById('habitArchiveBtn').style.display = 'none';
  _habitAutoCargar(null);
  _habitMomCargar(null);
  openModal('modal-habit');
}

function openEditHabitFor(section, id) {
  if (!id) return;
  const habit = _getHabits(section).find(h => h.id === id);
  if (!habit) return;
  document.getElementById('habitModalTitle').textContent = 'Editar hábito';
  document.getElementById('habitSection').value = section;
  document.getElementById('habitId').value      = id;
  document.getElementById('habitName').value    = habit.name;
  document.getElementById('habitEmoji').value   = habit.emoji||'';
  document.getElementById('habitDeleteBtn').style.display = '';
  document.getElementById('habitArchiveBtn').style.display = '';
  _habitAutoCargar(habit.auto);
  _habitMomCargar(habit);
  const au = _habitAutoLeer(), mom = _habitMomLeer();
  _habitVista = { id, orig: _habitDeS(habit), vista: au === undefined || mom === undefined ? _habitDeS(habit) : _habitForma(habit.name.trim(), (habit.emoji || '').trim() || '📌', au, mom) };
  openModal('modal-habit');
}

// ── Hábito que se marca solo con el sueño: habit.auto = { type:'sleep', metric:'wake_in'|'bed_before'|'hours_min', desde?, hasta?, hora?, horas? } (ausente = apagado)
function _habitAutoCargar(a) {
  const on = !!(a && a.type === 'sleep');
  const $ = id => document.getElementById(id);
  const co = !!(a && a.type === 'comidas');
  $('habitAutoComidasOn').checked = co;
  $('habitComidasMin').value = (co && a.minComidas) || 3;
  $('habitComidasPct').value = co && a.pctSano != null ? a.pctSano : 90;
  habitComidasToggle();
  $('habitAutoOn').checked = on;
  $('habitAutoMetric').value = on ? a.metric : 'wake_in';
  $('habitAutoDesde').value = (on && a.desde) || '06:45';
  $('habitAutoHasta').value = (on && a.hasta) || '07:15';
  $('habitAutoHora').value  = (on && a.hora)  || '00:30';
  $('habitAutoHoras').value = (on && a.horas) || 7;
  habitAutoToggle();
}
function habitComidasToggle() {
  const $ = id => document.getElementById(id);
  $('habitComidasBody').style.display = $('habitAutoComidasOn').checked ? '' : 'none';
  $('habitComidasNota').textContent = 'Se marca si cargaste al menos ' + (Number($('habitComidasMin').value) || 3) + ' comidas y el ' + ($('habitComidasPct').value === '' ? 90 : Number($('habitComidasPct').value)) + '% de lo que comiste es sano';
}
function habitAutoToggle() {
  const $ = id => document.getElementById(id);
  $('habitAutoBody').style.display = $('habitAutoOn').checked ? '' : 'none';
  const m = $('habitAutoMetric').value;
  document.querySelectorAll('#habitAutoBody .habit-auto-vals').forEach(el => { el.style.display = el.dataset.m === m ? '' : 'none'; });
}
// Lee el formulario → objeto `auto` limpio, null si está apagado, o undefined si hay un valor inválido (ya avisó con un toast).
function _habitAutoLeer() {
  const v = id => document.getElementById(id).value;
  if (document.getElementById('habitAutoComidasOn').checked) {
    const mn = Number(v('habitComidasMin')), pc = Number(v('habitComidasPct'));
    if (!Number.isInteger(mn) || mn < 1 || mn > 4) { showToast('Comidas mínimas: un número entero de 1 a 4'); return undefined; }
    if (v('habitComidasPct') === '' || !Number.isInteger(pc) || pc < 0 || pc > 100) { showToast('% mínimo sano: un entero de 0 a 100'); return undefined; }
    return { type: 'comidas', minComidas: mn, pctSano: pc };
  }
  if (!document.getElementById('habitAutoOn').checked) return null;
  const C = window.CMSueno, m = v('habitAutoMetric');
  if (m === 'wake_in') {
    if (C.horaAMin(v('habitAutoDesde')) == null || C.horaAMin(v('habitAutoHasta')) == null) { showToast('Completá las dos horas de la franja'); return undefined; }
    return { type: 'sleep', metric: m, desde: v('habitAutoDesde'), hasta: v('habitAutoHasta') };
  }
  if (m === 'bed_before') {
    if (C.horaAMin(v('habitAutoHora')) == null) { showToast('Completá la hora de acostarte'); return undefined; }
    return { type: 'sleep', metric: m, hora: v('habitAutoHora') };
  }
  const hs = parseDecimal(v('habitAutoHoras'));
  if (!(hs >= 1 && hs <= 14)) { showToast('Poné las horas de sueño (entre 1 y 14)'); return undefined; }
  return { type: 'sleep', metric: 'hours_min', horas: hs };
}
function habitAutoTexto(a) {
  if (a && a.type === 'comidas') return 'Se marca solo: ≥' + (a.minComidas || 3) + ' comidas y ' + (a.pctSano != null ? a.pctSano : 90) + '% sano';
  if (!a || a.type !== 'sleep') return '';
  const n = x => String(x).replace('.', ',');
  if (a.metric === 'wake_in') return 'Se marca solo si te levantás entre ' + a.desde + ' y ' + a.hasta;
  if (a.metric === 'bed_before') return 'Se marca solo si te acostás antes de las ' + a.hora;
  return 'Se marca solo si dormís al menos ' + n(a.horas) + ' horas';
}
// 'done' si ese día cumple, y lo saca si dejó de cumplir. Nunca pisa 'partial', 'rest' ni 'missed' puestos a mano;
// sin el dato que el criterio necesita no toca nada. Devuelve true si cambió algo (no guarda: lo hace quien llama, una sola vez).
function _habitSleepSyncDia(h, ds) {
  if (!h || !h.auto || h.auto.type !== 'sleep' || !window.CMSueno) return false;
  const ok = window.CMSueno.cumpleCriterio((S.sleepLog || {})[ds], h.auto);
  if (ok === null) return false;
  if (!h.days) h.days = {};
  if (ok && !h.days[ds]) { h.days[ds] = 'done'; return true; }
  if (!ok && h.days[ds] === 'done') { delete h.days[ds]; return true; }
  return false;
}
// Recalcula los últimos `dias` días (por defecto 60) de un hábito, o de todos los hábitos auto si `solo` es null. Devuelve true si cambió algo.
function _habitSleepSyncAll(solo, dias) {
  const hoy = getActiveDate(); let cambio = false;
  const hs = solo ? [solo] : Object.keys(S.habitTrackers || {}).reduce((a, sec) => a.concat(S.habitTrackers[sec] || []), []);
  hs.forEach(h => {
    if (!h || !h.auto || h.auto.type !== 'sleep') return;
    for (let i = 0; i < (dias || 60); i++) {
      const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() - i);
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      if (_habitSleepSyncDia(h, ds)) cambio = true;
    }
  });
  return cambio;
}

// ── Hábito que se marca solo con el registro de comidas: habit.auto = { type:'comidas', minComidas:3, pctSano:90 } (la regla vive en comDiaCumple, comidas.js).
// Igual que el de sueño: 'done' si cumple, lo saca si dejó de cumplir, nunca pisa 'partial'/'rest'/'missed'. Sin registro ese día (null) no toca nada,
// salvo con `forzar` (el día que se está editando: al desmarcar todo el registro del día desaparece y el 'done' no debe quedar colgado).
function _habitComidasSyncDia(h, ds, forzar) {
  if (!h || !h.auto || h.auto.type !== 'comidas' || typeof comDiaCumple !== 'function') return false;
  let ok = comDiaCumple(ds, h.auto);
  if (ok === null) { if (!forzar) return false; ok = false; }
  if (!h.days) h.days = {};
  if (ok && !h.days[ds]) { h.days[ds] = 'done'; return true; }
  if (!ok && h.days[ds] === 'done') { delete h.days[ds]; return true; }
  return false;
}
// Recalcula los últimos `dias` días (60 por defecto) de un hábito, o de todos los de comidas si `solo` es null. Devuelve true si cambió algo.
function _habitComidasSyncAll(solo, dias, forzar) {
  const hoy = getActiveDate(); let cambio = false;
  const hs = solo ? [solo] : Object.keys(S.habitTrackers || {}).reduce((a, sec) => a.concat(S.habitTrackers[sec] || []), []);
  hs.forEach(h => {
    if (!h || !h.auto || h.auto.type !== 'comidas') return;
    for (let i = 0; i < (dias || 60); i++) {
      const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() - i);
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      if (_habitComidasSyncDia(h, ds, forzar)) cambio = true;
    }
  });
  return cambio;
}

// Ventana de hábito y el otro equipo: momento y marcado automático son una pieza cada uno.
const _habitForma = (name, emoji, auto, mom) => ({ name, emoji, auto: JSON.stringify(auto || null), mom: JSON.stringify(mom || {}) });
const _habitDeS = h => _habitForma(h.name, h.emoji || '📌', h.auto, h.momento === 'hora' ? { momento: 'hora', hora: h.hora } : h.momento ? { momento: h.momento } : {});
let _habitVista = null;   // { id, orig: lo que había al abrir, vista: lo que mostró la ventana }

function saveHabit() {
  const section = document.getElementById('habitSection').value;
  const id      = document.getElementById('habitId').value;
  const name    = document.getElementById('habitName').value.trim();
  const emoji   = document.getElementById('habitEmoji').value.trim()||'📌';
  if (!name) { showToast('Escribe el nombre del hábito'); return; }
  const arr = S.habitTrackers[section];
  if (!arr) return;
  const auto = _habitAutoLeer();
  if (auto === undefined) return;
  const mom = _habitMomLeer();
  if (mom === undefined) return;
  let hab;
  if (id) {
    const h = arr.find(h => h.id===id);
    if (!h) { showToast('Este hábito se borró o se archivó en el otro equipo. Lo que escribiste sigue en la ventana para copiarlo.', 7000); return; }
    let r = _habitForma(name, emoji, auto, mom);
    // Solo lo tocado: lo demás queda como está ahora. habito-ventana-solo-lo-tocado
    if (_habitVista && _habitVista.id === id) r = _combinarEdicion(_habitVista.orig, _habitDeS(h), _habitVista.vista, r);
    const au = JSON.parse(r.auto);
    h.name = r.name; h.emoji = r.emoji; if (au) h.auto = au; else delete h.auto; delete h.momento; delete h.hora; Object.assign(h, JSON.parse(r.mom)); hab = h;
  } else {
    const newH = { id:uid(), name, emoji, days:{} };
    if (auto) newH.auto = auto;
    Object.assign(newH, mom);
    arr.push(newH);
    _habitActiveId[section] = newH.id;
    hab = newH;
  }
  if (hab && hab.auto) { _habitSleepSyncAll(hab, 60); _habitComidasSyncAll(hab, 60); }
  saveState(); closeModal('modal-habit'); renderHabitsCard(section);
  if (typeof renderDayPlanner === 'function') renderDayPlanner();   // el momento del hábito cambia dónde aparece en Planificación del día
}

// Crea un hábito sin pasar por el modal (lo usa libros.js al pasar un ítem "Para aplicar" a hábito). Mismo formato que saveHabit.
function addHabitTo(section, name, emoji) {
  name = String(name || '').trim();
  const arr = S.habitTrackers && S.habitTrackers[section];
  if (!arr || !name) return null;
  const h = { id:uid(), name, emoji:emoji||'📌', days:{} };
  arr.push(h);
  _habitActiveId[section] = h.id;
  saveState(); renderHabitsCard(section);
  return h;
}

function deleteHabit(id) {
  const section = document.getElementById('habitSection').value;
  if (!id || !confirm('¿Eliminar este hábito y todos sus registros?')) return;
  const arr = S.habitTrackers[section];
  if (!arr) return;
  const idx = arr.findIndex(h => h.id===id);
  const habit = idx > -1 ? arr[idx] : null;
  const wasActive = _habitActiveId[section]===id;
  S.habitTrackers[section] = arr.filter(h => h.id!==id);
  if (window.CMAnual) CMAnual.borrarGrupo('habitos', section + '|' + id);   // también sus días de años archivados
  if (wasActive)
    _habitActiveId[section] = S.habitTrackers[section][0]?.id||null;
  saveState(); closeModal('modal-habit'); renderHabitsCard(section);
  if (typeof renderDayPlanner === 'function') renderDayPlanner();
  if (window.CMUndo && habit) CMUndo.registrar({
    descripcion: 'Hábito eliminado',
    deshacer: () => {
      const todos = S.habitTrackers || (S.habitTrackers = {}), lista = todos[section] || (todos[section] = []);
      const volvio = lista.some(h => h.id === id) || !!habitArchivado(id, section);   // lo editó o archivó el otro equipo: no se duplica
      if (!volvio) lista.splice(idx, 0, habit);
      if (wasActive && lista.some(h => h.id === id)) _habitActiveId[section] = id;
      renderHabitsCard(section);
      return !volvio;
    }
  });
}

// ════════════════════════════════════════════════════════
// ARCHIVAR HÁBITOS (T4) — S.habitosArchivados = { seccion: [hábito completo + archivadoEl + orden] }
// El hábito se MUEVE entero (con su `days`) fuera de S.habitTrackers[sec]: para el resto del Centro (reportes, conteos, rachas, logros,
// planner, JARVIS…) es como si no existiera, sin tocar ninguno de esos consumidores. Solo se ve en la lista «Archivados» de su sección,
// donde «Desarchivar» lo devuelve a su sección y posición con `days` intacto. Nunca se borra nada: las referencias por id (principios,
// objetivos, actividades del planner, condiciones) quedan como están y vuelven a resolver al desarchivar.
// ════════════════════════════════════════════════════════
let _habArchAbierto = {};   // sección → lista desplegada

// Lista de archivados de una sección. Sin `crear` no toca S (un estado viejo sin la clave sigue sin ella).
function _habArchLista(sec, crear) {
  let A = S.habitosArchivados;
  if (!A || typeof A !== 'object' || Array.isArray(A)) { if (!crear) return []; A = S.habitosArchivados = {}; }
  if (!Array.isArray(A[sec])) { if (!crear) return []; A[sec] = []; }
  return A[sec];
}

// Hábito archivado con ese id (en la sección `sec` si se da; si no, en cualquiera) o null. Lo usan los respaldos de los hábitos fijos
// (calendarios heredados) y los selectores de vínculos para NO soltar una referencia a un hábito archivado.
function habitArchivado(id, sec) {
  const A = S.habitosArchivados;
  if (!A || typeof A !== 'object' || Array.isArray(A) || id == null) return null;
  const secs = sec ? [sec] : Object.keys(A);
  for (const s of secs) { const h = (Array.isArray(A[s]) ? A[s] : []).find(x => x && x.id === id); if (h) return h; }
  return null;
}

function habitArchivar(section, id) {
  const arr = S.habitTrackers && S.habitTrackers[section];
  if (!Array.isArray(arr)) return false;
  const idx = arr.findIndex(h => h && h.id === id);
  if (idx < 0) return false;
  const habit = arr.splice(idx, 1)[0];
  habit.archivadoEl = getActiveDate();
  habit.orden = idx;
  _habArchLista(section, true).push(habit);
  if (_habitActiveId[section] === id) _habitActiveId[section] = (arr[Math.min(idx, arr.length - 1)] || {}).id || null;
  saveState(); renderHabitsCard(section);
  if (typeof renderDayPlanner === 'function') renderDayPlanner();
  const nombre = habit.name || 'Hábito';
  if (window.CMUndo) CMUndo.registrar({ descripcion: 'Hábito «' + nombre + '» archivado', deshacer: () => habitDesarchivar(section, id, true) });
  else showToast('Hábito «' + nombre + '» archivado', 4000);
  return true;
}

function habitDesarchivar(section, id, sinAviso) {
  const lista = _habArchLista(section);
  const i = lista.findIndex(h => h && h.id === id);
  if (i < 0) return false;
  const h = lista.splice(i, 1)[0];
  const orden = +h.orden || 0;
  delete h.archivadoEl; delete h.orden;
  if (!Array.isArray(S.habitTrackers[section])) S.habitTrackers[section] = [];
  const arr = S.habitTrackers[section];
  const ya = arr.find(x => x && x.id === id);
  if (ya) ya.days = Object.assign({}, h.days, ya.days);   // ya estaba de vuelta (otro equipo): se unen los días, ninguno se pierde
  else arr.splice(Math.min(Math.max(orden, 0), arr.length), 0, h);
  _habitActiveId[section] = id;
  const hab = ya || h;
  if (hab.auto) { _habitSleepSyncAll(hab, 60); _habitComidasSyncAll(hab, 60); }   // se pone al día lo que pasó mientras estuvo archivado
  saveState(); renderHabitsCard(section);
  if (typeof renderDayPlanner === 'function') renderDayPlanner();
  if (!sinAviso) showToast('Hábito «' + (hab.name || 'Hábito') + '» desarchivado', 3500);
  return true;
}

// Archivado en un equipo + marcado en el otro antes de sincronizar: el merge por hábito (app.js) deja el mismo id en habitTrackers Y en
// habitosArchivados. Acá se concilia (sin tocar el merge): gana archivado, se UNEN los `days` (si un día difiere, vale el del hábito vivo:
// es el marcado más reciente) y el vivo se quita. Idempotente: sin id repetido no cambia ni guarda nada. Devuelve true si cambió algo.
function habitConciliarArchivados() {
  const A = S.habitosArchivados;
  if (!A || typeof A !== 'object' || Array.isArray(A) || !S.habitTrackers || Array.isArray(S.habitTrackers)) return false;
  let cambio = false;
  Object.keys(A).forEach(sec => {
    const lista = A[sec], vivos = S.habitTrackers[sec];
    if (!Array.isArray(lista) || !lista.length || !Array.isArray(vivos) || !vivos.length) return;
    lista.forEach(a => {
      if (!a || a.id == null) return;
      const i = vivos.findIndex(h => h && h.id === a.id);
      if (i < 0) return;
      a.days = Object.assign({}, a.days, vivos[i].days);
      vivos.splice(i, 1);
      cambio = true;
    });
  });
  if (cambio) saveState();
  return cambio;
}

function habitArchivarDesdeModal() {
  const section = document.getElementById('habitSection').value;
  const id = document.getElementById('habitId').value;
  if (!id) return;
  closeModal('modal-habit');
  habitArchivar(section, id);
}

const _HAB_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function _habArchFecha(ds) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || ''); return m ? (+m[3]) + ' ' + _HAB_MES[+m[2] - 1] + ' ' + m[1] : ''; }
// 12 barras LED: días hechos por mes en el último año de registros del hábito (alto relativo al mejor mes).
function _habArchLed(h) {
  const porMes = {};
  Object.keys(h.days || {}).forEach(ds => { const v = h.days[ds]; if (v === 'done' || v === 'studied') { const k = ds.slice(0, 7); porMes[k] = (porMes[k] || 0) + 1; } });
  const fin = (h.archivadoEl || getActiveDate()).slice(0, 7).split('-').map(Number);
  const ms = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(fin[0], fin[1] - 1 - i, 1); ms.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
  const max = Math.max(1, ...ms.map(k => porMes[k] || 0));
  return ms.map((k, i) => { const n = porMes[k] || 0; return `<i${n ? ' class="on"' : ''} style="--h:${Math.round(14 + 86 * n / max)}%;--i:${i}"></i>`; }).join('');
}

function _habArchRender(sec) {
  const box = document.getElementById('arch-' + sec);
  if (!box) return;
  const lista = _habArchLista(sec);
  if (!lista.length) { box.innerHTML = ''; box.className = ''; return; }
  const abierto = !!_habArchAbierto[sec];
  const esc = typeof escHtml === 'function' ? escHtml : (s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  box.className = 'arch' + (abierto ? ' open' : '');
  box.innerHTML = `<button type="button" class="arch-toggle" aria-expanded="${abierto}" onclick="habitArchToggle('${sec}')"><span class="arch-flecha" aria-hidden="true">›</span> Archivados <b class="arch-n">${lista.length}</b></button>`
    + (abierto ? `<div class="arch-lista">` + lista.map((h, i) => {
      const hechos = Object.values(h.days || {}).filter(v => v === 'done' || v === 'studied').length;
      return `<div class="arch-fila" style="--i:${i}">
        <span class="arch-em" aria-hidden="true">${esc(h.emoji || '📌')}</span>
        <div class="arch-tx"><b>${esc(h.name)}</b><small>${h.archivadoEl ? 'archivado el ' + _habArchFecha(h.archivadoEl) + ' · ' : ''}${hechos} ${hechos === 1 ? 'día hecho' : 'días hechos'}</small></div>
        <div class="arch-led" aria-hidden="true">${_habArchLed(h)}</div>
        <button type="button" class="btn btn-ghost btn-sm arch-des" onclick="habitDesarchivar('${sec}','${String(h.id).replace(/'/g, "\\'")}')">Desarchivar</button>
      </div>`;
    }).join('') + `</div>` : '');
}

function habitArchToggle(sec) { _habArchAbierto[sec] = !_habArchAbierto[sec]; _habArchRender(sec); }

function cycleHabitDay(calKey, ds, ev) {
  if (ds > getActiveDate() || !S[calKey]?.days) return;
  const st = S[calKey].days[ds];
  if (!st)                              S[calKey].days[ds] = 'done';
  else if (st==='done'||st==='studied') S[calKey].days[ds] = 'partial';
  else if (st==='partial')              S[calKey].days[ds] = 'missed';
  else if (st==='missed')               S[calKey].days[ds] = 'rest';
  else                                   delete S[calKey].days[ds];
  saveState();
  const renderFns = { studyCalendar: renderStudyCalendar, workoutCalendar: renderWorkoutCalendar, financeCalendar: renderFinanceCalendar };
  if (renderFns[calKey]) renderFns[calKey]();
  if (S[calKey].days[ds]==='done' && ds===getActiveDate() && typeof celebrateHabit==='function')
    celebrateHabit(CAL_CELEBRATE[calKey].name, CAL_CELEBRATE[calKey].emoji, habitCurrentStreak(S[calKey].days, ds), ev);
}
