'use strict';
// ════════════════════════════════════════════════════════════════════════
// POMODORO — cronómetro de ciclos automáticos para la Sesión de estudio.
// Config editable (estudio / descanso / ciclos, tope 6) persistida en
// localStorage. Ciclos automáticos: estudio → descanso → … → estudio (sin
// descanso tras el último). Aviso al fin de cada bloque: beep + toast + voz.
// El Pomodoro en curso se guarda en S.pomodoroRun (sobrevive a recargas y a iOS matando la app); se pausa al cerrar
// solo en el equipo que lo inició o reanudó (el que solo lo mira cierra sin tocar nada).
// Con dos equipos manda S.pomodoroRun: antes de avanzar o actuar se mira si el otro lo cambió (ver alDia).
// Cada sesión puede llevar la materia del plan de carrera (subjectId + nombre);
// `horasPorMateria` suma las horas estudiadas por materia en un rango de fechas.
// ════════════════════════════════════════════════════════════════════════

const Pomodoro = (() => {
  const CFG_KEY = 'cdm_pomodoro_cfg';
  const DEF = { study: 25, brk: 5, cycles: 4 };
  const MAX_CYCLES = 6;
  const MAT_KEY = 'cdm_pomodoro_materia';   // última materia elegida (conveniencia por dispositivo)

  let cfg = loadCfg();
  let phase = 'idle';          // 'idle' | 'study' | 'break' | 'done'
  let cycle = 1;               // bloque de estudio actual (1..cfg.cycles)
  let remaining = 0;           // segundos restantes del bloque (derivado de phaseEndsAt, no se decrementa a mano)
  let phaseEndsAt = 0;         // timestamp ms absoluto de fin del bloque actual — la cuenta real vive acá
  let paused = false;
  let timer = null;
  let container = null;
  let sessionBlocks = 0;       // bloques de estudio COMPLETOS en la sesión actual
  let sessionMinutes = 0;      // minutos totales registrados en la sesión actual (completos + parcial de cierre)
  let sessionEarly = false;    // true si se cortó con "Finalizar sesión" antes de los N ciclos
  let histContainer = null;    // bitácora de sesiones
  let statsContainer = null;   // pulso hoy/7 días/mes + gráfico
  let histView = 'day';       // 'day' | 'week' | 'month'
  let histChartInst = null;
  let materiaSel = null;       // materia elegida en el selector (null = todavía no eligió: se sugiere una)
  let runSubjectId = '';       // materia de la sesión en curso (fijada al iniciar)
  let runMateria = '';         // y su nombre
  let run = null;              // Pomodoro en curso, persistido en S.pomodoroRun (ver «Pomodoro en curso, persistido»)
  let visto = '';              // cómo dejó este equipo S.pomodoroRun (huella); null = todavía sin guardar
  let equipo = '';             // id estable de este equipo (ver miId)
  let abierta = false;         // la ventana del Pomodoro está abierta en este equipo
  let resetAsk = null;         // minutos pendientes de decidir al tocar «Reiniciar» (null = sin pregunta)
  let editMatId = null;        // sesión de la bitácora cuya materia se está editando
  let cargando = false;        // formulario «+ Cargar estudio» abierto
  let draft = null;            // borrador del formulario { materiaId, date, min }

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(CFG_KEY));
      if (raw) return { study: clampMin(raw.study, DEF.study), brk: clampMin(raw.brk, DEF.brk), cycles: clampCycles(raw.cycles) };
    } catch (e) {}
    return { ...DEF };
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} }
  const clampMin = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 1 ? n : d; };
  const clampCycles = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(1, Math.min(MAX_CYCLES, n)) : DEF.cycles; };

  // ── Materia (opcional) ──
  function loadMateria() { try { return localStorage.getItem(MAT_KEY) || ''; } catch (e) { return ''; } }
  function saveMateria(v) { try { localStorage.setItem(MAT_KEY, v || ''); } catch (e) {} }
  const planMaterias = () => (window.Correlativas && Correlativas.materiasDelPlan) ? Correlativas.materiasDelPlan(false) : [];
  const materiasPend = () => planMaterias().filter(m => !m.done);
  // Materia del selector: la elegida; si no eligió, la del próximo final activo con materia del plan,
  // o la última elegida. Solo vale si la materia sigue sin aprobar. '' = sin materia.
  function materiaActual() {
    const pend = materiasPend();
    const ok = id => !!id && pend.some(m => m.id === id);
    if (materiaSel !== null) return ok(materiaSel) ? materiaSel : '';
    if (window.Finales && Finales.activos) {
      // Solo finales de hoy en adelante: uno vencido sin cerrar no es «el próximo» (Finales.activos() lo incluye).
      const hoy = todayH();
      for (const f of Finales.activos()) { if (!f.fecha || f.fecha < hoy) continue; const sid = Finales.subjectIdDe(f); if (ok(sid)) return sid; }
    }
    const last = loadMateria();
    return ok(last) ? last : '';
  }
  function setMateria(v) { materiaSel = v || ''; saveMateria(materiaSel); render(); }

  // Horas estudiadas en una materia entre dos fechas ISO (inclusive; null = sin límite). Puro: lee solo S.pomodoroHistory.
  function horasPorMateria(subjectId, desdeISO, hastaISO) {
    if (!subjectId || typeof S === 'undefined' || !Array.isArray(S.pomodoroHistory)) return 0;
    const min = S.pomodoroHistory.reduce((a, e) => {
      if (!e || e.subjectId !== subjectId) return a;
      if (desdeISO && e.date < desdeISO) return a;
      if (hastaISO && e.date > hastaISO) return a;
      return a + (e.minutes || 0);
    }, 0);
    return min / 60;
  }

  // ── Avisos ──
  let _ac = null;
  function beep() {
    try {
      _ac = _ac || new (window.AudioContext || window.webkitAudioContext)();
      if (_ac.state === 'suspended') _ac.resume();
      const o = _ac.createOscillator(), g = _ac.createGain();
      o.type = 'sine'; o.frequency.value = 820; o.connect(g); g.connect(_ac.destination);
      g.gain.setValueAtTime(0.0001, _ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, _ac.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, _ac.currentTime + 0.5);
      o.start(); o.stop(_ac.currentTime + 0.52);
    } catch (e) {}
  }
  function announce(toast, voice) {
    beep();
    if (typeof showToast === 'function') showToast(toast, 3500);
    try { if (window.JARVIS && typeof JARVIS.speak === 'function') JARVIS.speak(voice); } catch (e) {}
  }

  // ── Hábito de estudio + historial de sesiones ──
  // Día de estudio de un instante: el cierre del día es a las 04:00 (igual que foco.js, foHoyCierre) —
  // un bloque arrancado entre las 00:00 y las 03:59 cuenta para el día anterior.
  const diaDeEstudio = ts => (typeof foHoyCierre === 'function') ? foHoyCierre(ts)
    : (typeof localStr === 'function' ? localStr(new Date(ts - 4 * 3600e3)) : new Date(ts - 4 * 3600e3).toISOString().slice(0, 10));
  const toastError = msg => { try { if (typeof showToast === 'function') showToast(msg, 9000); } catch (e) {} };
  const toastInfo = msg => { try { if (typeof showToast === 'function') showToast(msg, 5000); } catch (e) {} };

  function markHabitDay(state, today) {
    try {
      const habit = (S.habitTrackers && S.habitTrackers.conocimiento || []).find(h => h.id === 'habit-estudio');
      if (!habit) return;
      if (!today) today = typeof getActiveDate === 'function' ? getActiveDate() : new Date().toISOString().slice(0, 10);
      if (state === 'partial' && (habit.days[today] === 'done' || habit.days[today] === 'rest')) return; // no bajar de categoría ni pisar descanso
      habit.days[today] = state;
      saveState();
      if (typeof renderHabitsCard === 'function') try { renderHabitsCard('conocimiento'); } catch (e) {}
    } catch (e) { toastError('No se pudo marcar el hábito de estudio: ' + ((e && e.message) || e)); }
  }
  // Guarda una sesión. Con `id` fijo no duplica: si ya existe esa sesión (otra apertura de la app u otro dispositivo
  // cerró el mismo bloque) no agrega otra. Devuelve true si la sesión quedó guardada.
  let _ultimoAvisoFallo = 0;
  function logSesion(id, day, minutes, full, ts, r, extra) {
    try {
      if (typeof S === 'undefined') throw new Error('estado no disponible');
      S.pomodoroHistory = S.pomodoroHistory || [];
      if (id && S.pomodoroHistory.some(e => e && e.id === id)) return true;
      S.pomodoroHistory.push(Object.assign({ id: id || uid(), date: day, minutes, full: !!full, ts, subjectId: (r && r.materiaId) || null, materia: (r && r.materia) || null }, extra || {}));
      saveState(); // no depender de que markHabitDay llegue a guardar
    } catch (e) {
      if (Date.now() - _ultimoAvisoFallo > 20000) { _ultimoAvisoFallo = Date.now(); toastError('No se pudo guardar la sesión: ' + ((e && e.message) || e)); }
      return false;
    }
    try { if (window.Finales) Finales.renderPrincipal(); } catch (e) {} // horas estudiadas por materia (solo vista)
    return true;
  }
  function deleteSession(id) {
    if (!confirm('¿Eliminar esta sesión del historial?')) return;
    if (typeof S === 'undefined' || !Array.isArray(S.pomodoroHistory)) return;
    S.pomodoroHistory = S.pomodoroHistory.filter(e => e.id !== id);
    saveState();
    renderHistory();
  }

  // ── Pomodoro en curso, persistido (S.pomodoroRun) ──
  // Si la app se recarga o iOS la mata, el bloque no se pierde: al abrir se registra lo que ya terminó y se retoma lo que sigue en curso.
  // Forma: { id, study, brk, cycles, cycle, fase:'study'|'break', faseInicio, faseFin (ms), pausadoRestante (seg) | null, pausadoEn, materiaId, materia, bloques, minutos }.
  // Cada bloque de estudio se guarda con id 'pm-<run.id>-<ciclo>' → cerrar el mismo bloque dos veces (dos aperturas, dos dispositivos) no duplica.
  const PAUSA_MAX_MS = 6 * 3600e3;   // una pausa más vieja que esto se cierra sola guardando lo estudiado
  const bloqueId = r => 'pm-' + r.id + '-' + r.cycle;
  function persistRun() {
    if (typeof S === 'undefined') return;
    S.pomodoroRun = run ? JSON.parse(JSON.stringify(run)) : null;
    visto = cargado() ? huella(S.pomodoroRun) : null;
    try { saveState(); } catch (e) {}
  }
  // ── Dos equipos ──
  // El sync no aplica encima una copia vieja mientras hay algo sin subir: si S.pomodoroRun ya no está como lo dejó este
  // equipo, lo cambió el otro. Entonces se suelta la copia local sin anotar nada y se toma lo que diga S.
  const huella = g => g ? JSON.stringify(Object.keys(g).sort().map(k => [k, g[k]])) : '';
  const cargado = () => typeof _estadoCargado === 'undefined' || _estadoCargado === true;
  // true = cambió algo de afuera: la acción que se estaba por hacer se descarta (la pantalla ya muestra lo real).
  function alDia() { // pomodoro-dos-equipos
    if (!run || typeof S === 'undefined') return false;
    if (visto === null) {   // iniciado antes de que cargara el estado: la carga no lo tiene, se guarda ahora
      if (!cargado()) return false;
      if (!S.pomodoroRun) { persistRun(); return false; }
    }
    if (huella(S.pomodoroRun) === visto) return false;
    const g = S.pomodoroRun;
    if (!g || g.id !== run.id || g.pausadoRestante != null) cancelPush();   // el aviso agendado es por equipo: se da de baja el propio
    if (!S.pomodoroRun) toastInfo('⏹ El Pomodoro se cerró en el otro equipo');
    stopTick(); run = null; phase = 'idle'; cycle = 1; remaining = 0; paused = false; resetAsk = null;
    recuperar(); render(); renderHistory();
    return true;
  }
  // Al combinar dos equipos (app.js, _mergeStatesIn): queda UNA sesión entera, nunca campos de una y de otra.
  // Si la cambió uno solo, esa. Misma sesión cambiada en los dos: la más avanzada (ciclo, después fase); empate, la de la nube.
  // Sesiones distintas: una nueva gana; si no hay nueva, uno de los dos cerró la anterior y queda cerrada.
  function sesionQueQueda(base, local, nube) {
    const id = g => (g && g.id) || null, paso = g => g.cycle * 2 + (g.fase === 'break' ? 1 : 0);
    if (huella(local) === huella(base)) return nube;
    if (huella(nube) === huella(base)) return local;
    if (id(local) && id(local) === id(nube)) return paso(local) > paso(nube) ? local : nube;
    if (id(nube) && id(nube) !== id(base)) return nube;
    if (id(local) && id(local) !== id(base)) return local;
    return null;
  }
  // ── Dueño de la sesión ──
  // Un solo dueño, escrito en la sesión (`dueno`): el último equipo que la hizo correr (iniciar o reanudar).
  // Sin `dueno` la sesión es de una versión anterior: no se sabe de quién es y se trata como propia.
  const miId = () => equipo || (equipo = _pushDeviceId());   // en memoria: con localStorage lleno _pushDeviceId cambia en cada llamada
  const esMio = r => !!r && (!r.dueno || r.dueno === miId()); // pomodoro-solo-el-dueno
  function aplicarRun() {
    if (!run) return;
    phase = run.fase; cycle = run.cycle; paused = run.pausadoRestante != null; phaseEndsAt = run.faseFin;
    runSubjectId = run.materiaId || ''; runMateria = run.materia || '';
    sessionBlocks = run.bloques || 0; sessionMinutes = run.minutos || 0; sessionEarly = false;
    if (paused) remaining = run.pausadoRestante; else syncRemaining();
  }
  // Avanza el run según el reloj real hasta `ahora`: cada bloque de estudio terminado se registra con su fecha y sus minutos
  // (hasta faseFin, nunca más). Devuelve { trans: última fase iniciada | null, fin: {bloques, minutos} | null }.
  function alinear(ahora) {
    const out = { trans: null, fin: null };
    while (run && run.pausadoRestante == null && ahora >= run.faseFin) {
      if (run.fase === 'study') {
        const dia = diaDeEstudio(run.faseInicio);
        if (!logSesion(bloqueId(run), dia, run.study, true, run.faseFin, run)) break;   // no se pudo guardar: no avanza, se reintenta
        markHabitDay('done', dia);
        run.bloques = (run.bloques || 0) + 1; run.minutos = (run.minutos || 0) + run.study;
        if (run.cycle < run.cycles) { run.fase = 'break'; run.faseInicio = run.faseFin; run.faseFin += run.brk * 60000; out.trans = 'break'; }
        else { out.fin = { bloques: run.bloques, minutos: run.minutos }; run = null; }
      } else {
        run.cycle++; run.fase = 'study'; run.faseInicio = run.faseFin; run.faseFin += run.study * 60000; out.trans = 'study';
      }
    }
    return out;
  }
  // Aplica al estado visible lo que hizo alinear(). `vivo` = el usuario está con la app abierta (avisos); si no, solo se guarda.
  function avanzar(vivo) {
    if (!run || run.pausadoRestante != null || Date.now() < run.faseFin) return null;
    const r = alinear(Date.now());
    persistRun();
    if (r.fin) {
      stopTick(); phase = 'done'; paused = false; sessionEarly = false; sessionBlocks = r.fin.bloques; sessionMinutes = r.fin.minutos;
      if (vivo) announce('✅ Pomodoro completo — ' + r.fin.bloques + ' ciclos', 'Pomodoro complete, sir. Well done.');
      renderHistory(); render();
    } else if (r.trans) {
      aplicarRun();
      if (vivo) {
        if (r.trans === 'break') { announce('☕ Descanso — bloque ' + run.cycle + ' completo', 'Study block complete, sir. Take a break.'); scheduleBreakPush(); }
        else { announce('📚 Estudio — ciclo ' + run.cycle + '/' + run.cycles, 'Break over, sir. Back to work.'); scheduleStudyPush(); }
      }
      renderHistory(); render();
    }
    return r;
  }
  // Cierra un run: limpia memoria y estado guardado.
  function soltarRun() { run = null; persistRun(); }

  // Un run guardado a medias o dañado (otra versión, sync parcial) no se puede avanzar con el reloj: se descarta y se avisa,
  // en vez de dejar el temporizador en NaN o en un bucle.
  function runValido(g) {
    const ent = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, num = v => typeof v === 'number' && Number.isFinite(v);
    return !!g && typeof g === 'object' && !Array.isArray(g) && !!g.id && (g.fase === 'study' || g.fase === 'break')
      && ent(g.study, 1, 720) && ent(g.brk, 1, 720) && ent(g.cycles, 1, MAX_CYCLES) && ent(g.cycle, 1, g.cycles)
      && num(g.faseFin) && num(g.faseInicio) && g.faseFin > g.faseInicio
      && (g.pausadoRestante == null || (num(g.pausadoRestante) && g.pausadoRestante >= 0));
  }
  // Al abrir la app / volver a ella: registra lo que terminó mientras no estaba y retoma lo que sigue en curso.
  function recuperar() {
    try {
      if (typeof S === 'undefined' || alDia() || run) return;
      const g = S.pomodoroRun;
      if (!g) return;
      if (!runValido(g)) { persistRun(); toastError('Había un Pomodoro guardado incompleto y no se pudo retomar. Si estudiaste, cargalo con «+ Cargar estudio».'); return; }
      run = JSON.parse(JSON.stringify(g)); visto = huella(g);
      if (run.pausadoRestante != null) {
        if (Date.now() - (run.pausadoEn || 0) > PAUSA_MAX_MS) { cerrarPausaVieja(); return; }
        aplicarRun(); startTick(); render();   // el tick en pausa mira si el otro equipo lo reanudó o cerró
        toastInfo('⏸ Tenés un Pomodoro en pausa — ' + fmt(remaining) + ' restantes');
        return;
      }
      const r = Date.now() >= run.faseFin ? alinear(Date.now()) : { trans: null, fin: null };
      if (r.trans || r.fin) persistRun();   // sin avance no hay nada propio que subir
      if (r.fin) {
        stopTick(); phase = 'idle'; paused = false;
        toastInfo('✅ Tu Pomodoro terminó mientras no estabas: se guardaron ' + r.fin.minutos + ' min de estudio');
        renderHistory(); render();
      } else if (run) {
        aplicarRun(); startTick();
        if (r.trans) renderHistory();
        render();
        toastInfo('⏱ Retomé tu Pomodoro — ' + (phase === 'study' ? 'estudio' : 'descanso') + ', quedan ' + fmt(remaining));
      }
    } catch (e) { toastError('No se pudo recuperar el Pomodoro en curso: ' + ((e && e.message) || e)); }
  }
  // Pausa que quedó abierta demasiado tiempo: se guarda lo estudiado hasta la pausa y se cierra.
  function cerrarPausaVieja() {
    let min = 0;
    if (run.fase === 'study') {
      min = Math.floor((run.study * 60 - run.pausadoRestante) / 60);
      if (min >= 1) {
        const dia = diaDeEstudio(run.faseInicio);
        if (!logSesion(bloqueId(run), dia, min, false, run.pausadoEn || Date.now(), run)) { run = null; return; }   // run sigue guardado: se reintenta al abrir
        markHabitDay('partial', dia);
      }
    }
    stopTick(); phase = 'idle'; paused = false;
    soltarRun(); renderHistory(); render();
    toastInfo(min >= 1 ? '⏸ Tu Pomodoro quedó en pausa: se guardaron ' + min + ' min de estudio' : '⏸ Se cerró un Pomodoro que quedó en pausa');
  }

  // ── Timer ──
  // La cuenta se recalcula siempre desde phaseEndsAt (timestamp absoluto), nunca
  // decrementando de a 1 por tick — el navegador achica/pausa setInterval en pestañas
  // en segundo plano, y decrementar por tick hacía que el estudio/descanso se
  // "estirara" cuando el usuario miraba otra pestaña o app. Con timestamp absoluto,
  // aunque el tick llegue tarde o salteado, el tiempo mostrado sigue siendo el real.
  function syncRemaining() { remaining = Math.max(0, Math.ceil((phaseEndsAt - Date.now()) / 1000)); }

  // ── Aviso preciso (Cloudflare Worker) — llega aunque la pestaña esté de fondo o
  // el celular con otra app. Se reprograma en cada transición de fase; el aviso
  // local (announce()) ya cubre el caso con la pestaña activa, así que al completar
  // una fase EN VIVO se cancela el push pendiente para no duplicar el aviso.
  // Dos timers distintos del Worker (fin de estudio / fin de descanso): al pasar de fase en vivo NO se cancela el que acaba
  // de vencer — su aviso les llega igual a los otros dispositivos — y como el siguiente usa OTRO id no lo pisa.
  // En este dispositivo el aviso del Worker (tag 'pomo') es la única notificación del sistema: no se duplica.
  function scheduleStudyPush() {
    if (!run) return;
    const isLast = cycle >= run.cycles;
    if (typeof _schedulePushAlarm === 'function') {
      _schedulePushAlarm('pomo-e', remaining,
        isLast ? '✅ Pomodoro completo' : '☕ ¡Descanso!',
        isLast ? `${run.cycles} ciclos completos — buen trabajo.` : `Bloque ${cycle} completo — tomate ${run.brk} min.`,
        'pomo');
    }
  }
  function scheduleBreakPush() {
    if (!run) return;
    if (typeof _schedulePushAlarm === 'function') {
      _schedulePushAlarm('pomo-d', remaining, '📚 ¡A estudiar!', `Descanso terminado — arrancá el ciclo ${cycle}/${run.cycles}.`, 'pomo');
    }
  }
  // Solo cuando el usuario pausa, corta o resetea a propósito (nunca al vencer la fase).
  function cancelPush() { if (typeof _cancelPushAlarm === 'function') { _cancelPushAlarm('pomo-e'); _cancelPushAlarm('pomo-d'); } }

  function startTick() { stopTick(); timer = setInterval(tick, 1000); }
  function stopTick() { if (timer) { clearInterval(timer); timer = null; } }

  function tick() {
    if (alDia() || paused || (!abierta && !esMio(run))) return;   // cerrada y solo mirando: no avanza, no anota ni agenda avisos
    syncRemaining();
    if (remaining <= 0) { avanzar(true); return; }
    render();
  }

  // Minutos de estudio efectivos del bloque en curso (la pausa no cuenta: si está pausado, vale el restante congelado).
  function minutosDelBloque() {
    if (!run || run.fase !== 'study') return 0;
    let rest;
    if (run.pausadoRestante != null) rest = run.pausadoRestante; else { syncRemaining(); rest = remaining; }
    return Math.max(0, Math.floor((run.study * 60 - rest) / 60));
  }
  // Guarda como parcial lo estudiado del bloque en curso. Devuelve los minutos guardados (0 = nada que guardar, -1 = falló).
  function guardarParcial() {
    const min = minutosDelBloque();
    if (min < 1) return 0;
    const dia = diaDeEstudio(run.faseInicio);
    if (!logSesion(bloqueId(run), dia, min, false, Date.now(), run)) return -1;
    markHabitDay('partial', dia);
    run.minutos = (run.minutos || 0) + min;
    return min;
  }

  function endSession() {
    if (alDia() || !run || (phase !== 'study' && phase !== 'break')) return;
    if (!paused) { avanzar(true); if (!run) return; }   // si el bloque ya había vencido, se registra completo
    cancelPush();
    if (phase === 'study' && guardarParcial() < 0) return;   // no se pudo guardar: no cierra la sesión (ya se avisó)
    stopTick();
    sessionBlocks = run.bloques || 0; sessionMinutes = run.minutos || 0;
    phase = 'done'; paused = false; sessionEarly = true; resetAsk = null;
    soltarRun();
    announce(
      sessionMinutes ? '🏁 Sesión finalizada — ' + sessionMinutes + ' min estudiados' : '🏁 Sesión finalizada',
      sessionMinutes ? 'Session ended, sir. ' + sessionMinutes + ' minutes logged.' : 'Session ended, sir.'
    );
    render(); renderHistory();
  }

  // ── Controles ──
  function bump(field, delta) {
    if (field === 'cycles') cfg.cycles = clampCycles(cfg.cycles + delta);
    else if (field === 'study') cfg.study = Math.max(1, cfg.study + delta);
    else if (field === 'brk') cfg.brk = Math.max(1, cfg.brk + delta);
    saveCfg(); render();
  }
  function start() {
    // Uno en curso (de acá o del otro equipo) no se pisa: se sigue con ese.
    recuperar();
    if (run) {
      if (!timer) startTick();
      render();
      toastInfo('⏱ Ya había un Pomodoro en curso' + (paused ? ' (en pausa)' : '') + ': seguís con ese');
      return;
    }
    saveCfg();
    const sid = materiaActual();
    const now = Date.now();
    resetAsk = null;
    run = {
      id: uid(), study: cfg.study, brk: cfg.brk, cycles: cfg.cycles, cycle: 1, fase: 'study',
      faseInicio: now, faseFin: now + cfg.study * 60000, pausadoRestante: null, pausadoEn: null,
      materiaId: sid || null, materia: sid ? ((planMaterias().find(m => m.id === sid) || {}).name || '') : '', bloques: 0, minutos: 0, dueno: miId(),
    };
    aplicarRun();
    persistRun();   // el hábito pasa a «parcial» recién cuando hay minutos guardados
    startTick(); render();
    scheduleStudyPush();
  }
  function pausar() {
    if (!run || paused) return;
    syncRemaining(); paused = true; run.pausadoRestante = remaining; run.pausadoEn = Date.now();
    cancelPush(); persistRun();
  }
  function togglePause() {
    if (alDia() || (phase !== 'study' && phase !== 'break')) return;
    if (!paused) { avanzar(true); if (!run) return; pausar(); }
    else {
      resetAsk = null;
      run.dueno = miId();
      run.faseFin = Date.now() + run.pausadoRestante * 1000; run.pausadoRestante = null; run.pausadoEn = null;
      paused = false; phaseEndsAt = run.faseFin; syncRemaining(); persistRun();
      if (!timer) startTick();
      if (phase === 'study') scheduleStudyPush(); else scheduleBreakPush();
    }
    render();
  }
  // «Reiniciar»: con ≥1 min estudiado en el bloque pregunta si se guarda (el cronómetro queda en pausa mientras decide).
  function reset() {
    if (alDia()) return;
    if (!run) { cancelPush(); stopTick(); phase = 'idle'; cycle = 1; remaining = 0; paused = false; render(); return; }
    if (!paused) { avanzar(true); if (!run) return; }
    const min = minutosDelBloque();
    if (phase === 'study' && min >= 1) { if (!paused) pausar(); resetAsk = min; render(); return; }
    resetCerrar();
  }
  function resetCerrar() {
    cancelPush(); stopTick(); resetAsk = null;
    phase = 'idle'; cycle = 1; remaining = 0; paused = false;
    soltarRun(); render(); renderHistory();
  }
  function resetGuardar() {
    if (alDia() || !run) return;
    const min = guardarParcial();
    if (min < 0) return;
    resetCerrar();
    if (min > 0) toastInfo('💾 Se guardaron ' + min + ' min de estudio');
  }
  function resetDescartar() { if (!alDia()) resetCerrar(); }
  function resetSeguir() { if (paused) togglePause(); else { resetAsk = null; render(); } }
  // Al cerrar el overlay: cortar el intervalo (no dejar timer corriendo en background).
  function pauseOnHide() {
    abierta = false;
    alDia();
    if (run && !esMio(run)) cancelPush();   // solo miraba: no pausa ni guarda, y no deja agendado un aviso propio
    else if (run && (phase === 'study' || phase === 'break') && !paused) { avanzar(true); if (run) { pausar(); render(); } }
    stopTick();
  }
  function onShow() { abierta = true; recuperar(); if ((phase === 'study' || phase === 'break') && !timer) startTick(); render(); renderHistory(); }
  // Al volver a la pestaña: recalcular al toque en vez de esperar al próximo tick
  // (que el navegador puede demorar bastante si venía de estar en segundo plano). También recupera un run guardado.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    recuperar();
    if ((phase === 'study' || phase === 'break') && !paused) tick();
  });
  // Arranque de la app: cuando el estado ya cargó, se recupera el Pomodoro que haya quedado en curso.
  (function esperarEstado() {
    let n = 0;
    const iv = setInterval(() => {
      n++;
      try { if (typeof _estadoCargado !== 'undefined' && _estadoCargado === true && typeof S !== 'undefined') { clearInterval(iv); recuperar(); return; } } catch (e) {}
      if (n > 240) clearInterval(iv);
    }, 500);
  })();

  // ── Render ──
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = s => { const m = Math.floor(Math.max(0, s) / 60), ss = Math.max(0, s) % 60; return String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0'); };
  const stepper = (field, label, unit, val) => `
    <div class="pomo-stepper">
      <div class="pomo-stepper-lbl">${label}</div>
      <div class="pomo-stepper-row">
        <button class="pomo-stepper-btn" onclick="Pomodoro.bump('${field}',-1)" aria-label="menos">−</button>
        <div class="pomo-stepper-val">${val}</div>
        <button class="pomo-stepper-btn" onclick="Pomodoro.bump('${field}',1)" aria-label="más">+</button>
      </div>
      <div class="pomo-stepper-lbl" style="opacity:.55">${unit}</div>
    </div>`;

  function mount(el) { container = el; render(); }

  // Estado del plan de estudio de la materia elegida (solo si su final activo tiene plan).
  function planLineHtml(sid) {
    const e = (sid && window.Finales && Finales.estadoPlanDe) ? Finales.estadoPlanDe(sid) : null;
    return e ? `<div class="pomo-plan-line"><span class="${e.atrasado ? 'fin-plan-atraso' : 'fin-plan-ok'}">${esc(e.texto)}</span></div>` : '';
  }

  // Final de la materia (tanda 7 · J5 recortado): «Final en N días» y el avance hacia las horas sugeridas de su plan de estudio.
  // Sin final de esa materia no muestra nada; sin plan de estudio no inventa horas. Lee Finales.resumenFinalDe (no guarda nada).
  function finalLineHtml(sid) {
    const r = (sid && window.Finales && Finales.resumenFinalDe) ? Finales.resumenFinalDe(sid) : null;
    if (!r) return '';
    const cuando = r.dias === 0 ? 'Final hoy' : r.dias === 1 ? 'Final mañana' : 'Final en ' + r.dias + ' días';
    if (r.sug == null) return `<div class="t7-pomo-final"><b>${cuando}</b><span class="t7-pomo-sin">sin plan de estudio</span></div>`;
    const fh = h => (Math.round(h * 10) / 10).toString().replace('.', ',');
    const pct = r.sug > 0 ? Math.min(1, r.est / r.sug) : 0, N = 20, lit = Math.round(pct * N);
    let led = '';
    for (let i = 0; i < N; i++) led += '<i' + (i < lit ? ' class="on"' : '') + '></i>';
    return `<div class="t7-pomo-final"><b>${cuando}</b><span class="t7-pomo-leds" aria-hidden="true">${led}</span><span class="t7-pomo-h">${fh(r.est)} de ${fh(r.sug)} h sugeridas</span></div>`;
  }

  // Plan por unidades (L8): «Hoy toca U1 U2» del final de la materia y, al terminar la sesión, la pregunta de cómo quedó cada una.
  const unidadesHoyHtml = (sid, preguntar) => ((sid && window.Finales && Finales.uPomoHtml) ? Finales.uPomoHtml(sid, preguntar) : '');

  // Opciones del selector de materia (el mismo en el Pomodoro, en la bitácora y en «Cargar estudio»).
  // `extraId`: una materia ya aprobada que igual hay que poder mostrar/elegir (sesión vieja de una materia que ya se rindió).
  function opcionesMateriaHtml(sel, extraId) {
    const pend = materiasPend();
    const extra = extraId && !pend.some(m => m.id === extraId) ? planMaterias().find(m => m.id === extraId) : null;
    // Arriba "Próximos exámenes" (por fecha); abajo el resto por año, sin repetir lo de arriba.
    const { proximos, resto } = Correlativas.agruparPorFecha(pend, false);
    const grupos = [];
    resto.forEach(m => {
      let g = grupos.find(x => x.anio === m.anio);
      if (!g) { g = { anio: m.anio, label: m.yearLabel, items: [] }; grupos.push(g); }
      g.items.push(m);
    });
    const op = (m, suf) => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(suf ? m.name + ' · ' + suf : m.name)}</option>`;
    const top = proximos.length ? `<optgroup label="Próximos exámenes">${proximos.map(p => op(p.m, p.texto)).join('')}</optgroup>` : '';
    const apr = extra ? `<optgroup label="Ya aprobada">${op(extra)}</optgroup>` : '';
    return `<option value="" ${sel ? '' : 'selected'}>Sin materia</option>` + top + grupos.map(g => `<optgroup label="${esc(g.label)}">${g.items.map(m => op(m)).join('')}</optgroup>`).join('') + apr;
  }
  function selectorMateriaHtml() {
    if (!materiasPend().length) return '';
    const sel = materiaActual();
    return `<div class="pomo-materia">
      <label class="pomo-materia-lbl" for="pomo-materia-sel">Materia</label>
      <select id="pomo-materia-sel" class="inp" onchange="Pomodoro.setMateria(this.value)">${opcionesMateriaHtml(sel)}</select>
    </div>${planLineHtml(sel)}${finalLineHtml(sel)}${unidadesHoyHtml(sel, phase === 'done' && sessionMinutes > 0)}`;
  }

  const POMO_SEGS = 60;
  function render() {
    if (!container) return;
    if (phase === 'idle' || phase === 'done') {
      const doneHtml = phase === 'done' ? `<div class="pomo-done">
          ${sessionEarly ? '🏁 Sesión finalizada' : '✅ Pomodoro completo'}
          ${sessionMinutes ? ` · ${sessionBlocks} bloque${sessionBlocks === 1 ? '' : 's'} completo${sessionBlocks === 1 ? '' : 's'} · ${sessionMinutes} min estudiados` : ' · sin estudio registrado'}
        </div>` : '';
      container.innerHTML = `
        ${doneHtml}
        <div class="pomo-config">
          ${stepper('study', 'Estudio', 'min', cfg.study)}
          ${stepper('brk', 'Descanso', 'min', cfg.brk)}
          ${stepper('cycles', 'Ciclos', '1–' + MAX_CYCLES, cfg.cycles)}
        </div>
        ${selectorMateriaHtml()}
        <div style="text-align:center"><button class="pomo-start" onclick="Pomodoro.start()">▶ Iniciar Pomodoro</button></div>`;
      return;
    }
    const isStudy = phase === 'study';
    const rs = run || cfg, blockTotal = (isStudy ? rs.study : rs.brk) * 60;
    const p = blockTotal > 0 ? Math.min(1, (blockTotal - remaining) / blockTotal) : 0;
    // Anillo en bloques: POMO_SEGS segmentos en círculo; se encienden por tiempo transcurrido (p), el actual lleva el cabezal.
    const lit = Math.min(POMO_SEGS, Math.floor(p * POMO_SEGS));
    let segs = '';
    for (let i = 0; i < POMO_SEGS; i++) segs += `<i class="pomo-blk${i < lit ? ' on' : ''}${i === lit && lit < POMO_SEGS ? ' cur' : ''}" style="--i:${i}"></i>`;
    container.innerHTML = `
      <div class="pomo-run ${isStudy ? 'study' : 'break'} ${paused ? 'paused' : ''}" style="--p:${p.toFixed(3)}">
        <div class="pomo-dial" data-lit="${lit}" data-segs="${POMO_SEGS}">
          <div class="pomo-segs" aria-hidden="true">${segs}</div>
          <div class="pomo-dial-inner">
            <div class="pomo-phase">${isStudy ? '📚 Estudio' : '☕ Descanso'}</div>
            <div class="pomo-time">${fmt(remaining)}</div>
            <div class="pomo-cyc">Ciclo ${cycle}/${rs.cycles}</div>
            ${paused ? '<div class="pomo-paused-tag">⏸ EN PAUSA</div>' : ''}
          </div>
        </div>
        ${runMateria ? `<div class="pomo-materia-tag">📖 ${esc(runMateria)}</div>` : ''}${finalLineHtml(runSubjectId)}${unidadesHoyHtml(runSubjectId, false)}
        ${resetAsk ? `<div class="pomo-reset-ask" role="alertdialog" aria-label="Guardar lo estudiado">
          <div class="pomo-reset-q">¿Guardar los ${resetAsk} min que llevás?</div>
          <div class="pomo-controls">
            <button class="pomo-start" onclick="Pomodoro.resetGuardar()">Guardar</button>
            <button class="btn btn-ghost btn-sm" onclick="Pomodoro.resetDescartar()">Descartar</button>
            <button class="btn btn-ghost btn-sm" onclick="Pomodoro.resetSeguir()">Seguir</button>
          </div>
        </div>` : `<div class="pomo-controls">
          <button class="pomo-start" onclick="Pomodoro.togglePause()">${paused ? '▶ Reanudar' : '⏸ Pausar'}</button>
          <button class="btn btn-ghost btn-sm" onclick="Pomodoro.reset()">■ Reiniciar</button>
          <button class="btn btn-ghost btn-sm" onclick="Pomodoro.endSession()">🏁 Finalizar sesión</button>
        </div>`}
      </div>`;
  }

  // ── Historial de sesiones (día / semana / mes) ──
  const addDiasH = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  // Estadísticas (pulso + gráfico) y bitácora de sesiones viven en contenedores separados (pestañas distintas).
  function mountStats(el) { statsContainer = el; renderStats(); }
  function mountHistory(el) { histContainer = el; renderLog(); }
  function renderHistory() { renderStats(); renderLog(); }

  function setHistView(v) { histView = v; renderStats(); }

  const fmtDur = m => {
    const h = Math.floor((m || 0) / 60), mm = (m || 0) % 60;
    return h ? `${h}<span class="u">h</span>${mm ? ' ' + mm + '<span class="u">′</span>' : ''}` : `${m || 0}<span class="u">′</span>`;
  };

  const histData = () => (typeof S !== 'undefined' && Array.isArray(S.pomodoroHistory)) ? S.pomodoroHistory : [];
  const sumMin = arr => arr.reduce((a, e) => a + (e.minutes || 0), 0);
  const todayH = () => (typeof getActiveDate === 'function' ? getActiveDate() : new Date().toISOString().slice(0, 10));

  // ── Estadísticas: pulso (hoy / 7 días / este mes) + gráfico de tendencia ──
  function renderStats() {
    if (!statsContainer) return;
    if (histChartInst) { histChartInst.destroy(); histChartInst = null; }
    const hist = histData();
    if (!hist.length) {
      statsContainer.innerHTML = `<div class="pomo-empty">
        <div class="pomo-empty-ico">🍅</div>
        <div class="pomo-empty-t">Sin sesiones todavía</div>
        <div class="pomo-empty-s">Arrancá un pomodoro arriba y acá vas a ver tus estadísticas.</div>
      </div>`;
      return;
    }
    const today = todayH();

    // ── Pulso: hoy / 7 días / este mes, hoy como héroe ──
    const hoyE = hist.filter(h => h.date === today);
    const semDesde = addDiasH(today, -6);
    const semE = hist.filter(h => h.date >= semDesde && h.date <= today);
    const mesPref = today.slice(0, 7);
    const mesE = hist.filter(h => h.date.slice(0, 7) === mesPref);
    const pulseCell = (n, lbl, hero) => `<div class="pomo-pulse-cell${hero ? ' is-hero' : ''}">
      <div class="pomo-pulse-lbl">${lbl}</div>
      <div class="pomo-pulse-val">${fmtDur(sumMin(n))}</div>
      <div class="pomo-pulse-sub">${n.length} sesion${n.length === 1 ? '' : 'es'}</div>
    </div>`;
    const pulseHtml = `<div class="pomo-pulse">
      ${pulseCell(hoyE, 'Hoy', true)}
      ${pulseCell(semE, '7 días', false)}
      ${pulseCell(mesE, 'Este mes', false)}
    </div>`;

    // ── Módulo de tendencia: datos del gráfico + promedios, sobre la MISMA ventana
    // que muestran las barras (14 días / 8 semanas / 6 meses) — coherentes entre sí. ──
    const horas = arr => Math.round(sumMin(arr) / 60 * 10) / 10;
    let labels = [], data = [], totalMin = 0, totalSes = 0, nBuckets = 0;
    if (histView === 'day') {
      nBuckets = 14;
      for (let i = 13; i >= 0; i--) {
        const d = addDiasH(today, -i);
        const es = hist.filter(h => h.date === d);
        labels.push(d.slice(8, 10) + '/' + d.slice(5, 7));
        data.push(horas(es));
        totalMin += sumMin(es); totalSes += es.length;
      }
    } else if (histView === 'week') {
      nBuckets = 8;
      for (let w = 7; w >= 0; w--) {
        const desde = addDiasH(today, -7 * (w + 1) + 1), hasta = addDiasH(today, -7 * w);
        const es = hist.filter(h => h.date >= desde && h.date <= hasta);
        labels.push(desde.slice(8, 10) + '/' + desde.slice(5, 7));
        data.push(horas(es));
        totalMin += sumMin(es); totalSes += es.length;
      }
    } else {
      nBuckets = 6;
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const pref = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        const es = hist.filter(h => h.date.slice(0, 7) === pref);
        labels.push(typeof CAL_MONTHS !== 'undefined' ? CAL_MONTHS[d.getMonth()].slice(0, 3) : pref.slice(5, 7));
        data.push(horas(es));
        totalMin += sumMin(es); totalSes += es.length;
      }
    }

    const vistaLbl = { day: 'día', week: 'semana', month: 'mes' }[histView];
    const avgMinSesion = totalSes ? Math.round(totalMin / totalSes) : 0;
    const avgSesBucket = Math.round(totalSes / nBuckets * 10) / 10;
    const avgMinBucket = Math.round(totalMin / nBuckets);

    const modHtml = `<div class="pomo-mod">
      <div class="pomo-mod-head">
        <div class="pomo-mod-title">Tiempo por ${vistaLbl}</div>
        <div class="pomo-seg">
          <button class="${histView === 'day' ? 'active' : ''}" onclick="Pomodoro.setHistView('day')">Día</button>
          <button class="${histView === 'week' ? 'active' : ''}" onclick="Pomodoro.setHistView('week')">Semana</button>
          <button class="${histView === 'month' ? 'active' : ''}" onclick="Pomodoro.setHistView('month')">Mes</button>
        </div>
      </div>
      <div class="pomo-chart"><canvas id="pomo-hist-canvas"></canvas></div>
      <div class="pomo-mod-foot">
        <span class="pomo-avg"><b>${avgMinSesion || '—'}′</b> por sesión</span>
        <span class="pomo-avg"><b>${avgSesBucket}</b> sesiones por ${vistaLbl}</span>
        <span class="pomo-avg"><b>${avgMinBucket}′</b> por ${vistaLbl}</span>
      </div>
    </div>`;

    statsContainer.innerHTML = pulseHtml + modHtml;

    const canvas = document.getElementById('pomo-hist-canvas');
    if (!canvas || typeof Chart === 'undefined') return;

    const _f = n => (typeof _cfs === 'function' ? _cfs(n) : n);
    histChartInst = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: data.map((_, i) => i === data.length - 1 ? '#6B8EFF' : 'rgba(107,142,255,.34)'),
          hoverBackgroundColor: '#8AA6FF',
          borderRadius: 5, maxBarThickness: 22
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(8,14,26,.94)', borderColor: 'rgba(107,142,255,.35)', borderWidth: 1,
            titleColor: '#EDF4FF', bodyColor: '#8BA5C0', padding: 9, displayColors: false,
            callbacks: { label: c => fmtDur(Math.round(c.parsed.y * 60)).replace(/<\/?span[^>]*>/g, '') }
          }
        },
        scales: {
          x: { grid: { display: false }, border: { display: false },
               ticks: { color: '#8BA5C0', font: { size: _f(11.5) }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
          y: { min: 0, grid: { color: 'rgba(107,142,255,.09)' }, border: { display: false },
               ticks: { color: '#8BA5C0', font: { size: _f(11.5) }, maxTicksLimit: 4, callback: v => v + 'h' } }
        }
      }
    });
  }

  // ── Bitácora: sesiones agrupadas por día, más nuevo primero ──
  // Cada sesión muestra su materia y se puede cambiar eligiendo de la lista; «+ Cargar estudio» agrega estudio hecho sin Pomodoro.
  function editarMateria(id) { editMatId = id || null; renderLog(); }
  // Solo cambia la materia (subjectId + nombre) de la sesión elegida; el resto de la sesión no se toca.
  function setSesionMateria(id, sid) {
    const e = histData().find(x => x && x.id === id);
    if (!e) { editMatId = null; renderLog(); return; }
    try {
      const m = sid ? planMaterias().find(x => x.id === sid) : null;
      e.subjectId = m ? m.id : null;
      e.materia = m ? m.name : null;
      saveState();
    } catch (err) { toastError('No se pudo guardar la materia: ' + ((err && err.message) || err)); return; }
    editMatId = null;
    try { if (window.Finales) Finales.renderPrincipal(); } catch (err) {}
    renderLog();
  }
  function abrirCarga() {
    cargando = true;
    if (!draft) draft = { materiaId: materiaActual() || '', date: todayH(), min: '' };
    renderLog();
  }
  function cerrarCarga() { cargando = false; draft = null; renderLog(); }
  function borrador(campo, valor, repintar) {
    if (!draft) return;
    draft[campo] = valor;
    if (repintar) renderLog();
  }
  function guardarCarga() {
    if (!draft) return;
    const min = parseInt(draft.min, 10), hoy = todayH();
    if (!(min >= 1 && min <= 720)) { toastError('Poné los minutos estudiados (entre 1 y 720).'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date || '') || draft.date > hoy) { toastError('Elegí una fecha de hoy o anterior.'); return; }
    const m = draft.materiaId ? planMaterias().find(x => x.id === draft.materiaId) : null;
    const fecha = draft.date;
    if (!logSesion(uid(), fecha, min, true, Date.now(), { materiaId: m ? m.id : null, materia: m ? m.name : null }, { manual: true })) return;
    markHabitDay('done', fecha);
    cargando = false; draft = null;
    renderHistory();
    toastInfo('💾 Se cargaron ' + min + ' min de estudio');
  }
  function formCargaHtml() {
    const hoy = todayH(), d = draft || { materiaId: '', date: hoy, min: '' };
    const chips = [25, 45, 60, 90].map(n => `<button type="button" class="pomo-chip${+d.min === n ? ' on' : ''}" onclick="Pomodoro.borrador('min',${n},true)">${n}′</button>`).join('');
    return `<div class="pomo-form">
      <label class="pomo-f"><span class="pomo-f-l">Materia</span><select id="pomo-man-mat" class="inp" onchange="Pomodoro.borrador('materiaId',this.value)">${opcionesMateriaHtml(d.materiaId || '', d.materiaId)}</select></label>
      <label class="pomo-f"><span class="pomo-f-l">Fecha</span><input id="pomo-man-fecha" class="inp" type="date" max="${hoy}" value="${esc(d.date)}" onchange="Pomodoro.borrador('date',this.value)"></label>
      <label class="pomo-f"><span class="pomo-f-l">Minutos</span><input id="pomo-man-min" class="inp" type="number" inputmode="numeric" min="1" max="720" step="1" value="${esc(d.min)}" oninput="Pomodoro.borrador('min',this.value)"></label>
      <div class="pomo-chips">${chips}</div>
      <div class="pomo-form-btns">
        <button class="btn btn-ghost btn-sm" onclick="Pomodoro.cerrarCarga()">Cancelar</button>
        <button class="pomo-start" id="pomo-man-ok" onclick="Pomodoro.guardarCarga()">Guardar</button>
      </div>
    </div>`;
  }
  function renderLog() {
    if (!histContainer) return;
    const hist = histData();
    const totEl = document.getElementById('pomo-hist-tot');
    const today = todayH();
    const cabecera = cnt => `<div class="pomo-log-head">
        <div class="pomo-log-title">Bitácora</div>
        <div class="pomo-log-right">${cnt ? `<div class="pomo-log-count">${cnt}</div>` : ''}<button class="pomo-add" onclick="Pomodoro.${cargando ? 'cerrarCarga' : 'abrirCarga'}()" aria-expanded="${cargando}">${cargando ? '✕ Cerrar' : '+ Cargar estudio'}</button></div>
      </div>${cargando ? formCargaHtml() : ''}`;
    if (!hist.length) {
      if (totEl) totEl.textContent = '';
      histContainer.innerHTML = `${cabecera('')}<div class="pomo-empty">
        <div class="pomo-empty-ico">🍅</div>
        <div class="pomo-empty-t">Sin sesiones todavía</div>
        <div class="pomo-empty-s">Arrancá un pomodoro y acá vas a ver tu historial.</div>
      </div>`;
      return;
    }
    if (totEl) totEl.textContent = `${hist.length} ${hist.length === 1 ? 'sesión' : 'sesiones'} · ${Math.round(sumMin(hist) / 60 * 10) / 10}h`;
    const ayer = addDiasH(today, -1);
    const dayLbl = d => d === today ? 'Hoy' : d === ayer ? 'Ayer' : (typeof fmtDate === 'function' ? fmtDate(d) : d);
    const maxMin = Math.max(25, ...hist.map(e => e.minutes || 0));
    const byDay = {};
    hist.forEach(e => (byDay[e.date] = byDay[e.date] || []).push(e));
    const days = Object.keys(byDay).sort().reverse();

    const matLine = e => editMatId === e.id
      ? `<div class="pomo-row-mat-line"><select class="inp pomo-mat-sel" aria-label="Materia de la sesión" onchange="Pomodoro.setSesionMateria('${e.id}', this.value)">${opcionesMateriaHtml(e.subjectId || '', e.subjectId)}</select><button class="pomo-mat-x" onclick="Pomodoro.editarMateria(null)" aria-label="Cancelar">✕</button></div>`
      : `<div class="pomo-row-mat-line"><button class="pomo-row-mat${e.materia ? '' : ' is-empty'}" onclick="Pomodoro.editarMateria('${e.id}')" aria-label="Cambiar materia de la sesión">${e.materia ? '📖 ' + esc(e.materia) : 'Asignar materia'}</button></div>`;
    const sessionRow = e => `<div class="pomo-sess"><div class="pomo-row${e.full ? '' : ' is-cut'}">
      <span class="pomo-row-tick"></span>
      <span class="pomo-row-min">${e.minutes}′</span>
      <span class="pomo-row-bar" style="--w:${Math.max(6, Math.round((e.minutes || 0) / maxMin * 100))}%"></span>
      ${e.full ? '' : '<span class="pomo-tag-cut">Parcial</span>'}
      ${e.manual ? '<span class="pomo-tag-cut">Manual</span>' : `<span class="pomo-row-time">${new Date(e.ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</span>`}
      <button class="pomo-row-del" onclick="Pomodoro.deleteSession('${e.id}')" aria-label="Eliminar sesión">🗑</button>
    </div>${matLine(e)}</div>`;
    const dayBlock = d => `<div class="pomo-day${d === today ? ' is-today' : ''}">
        <span class="pomo-day-lbl">${dayLbl(d)}</span>
        <span class="pomo-day-line"></span>
        <span class="pomo-day-tot">${fmtDur(sumMin(byDay[d]))}</span>
      </div>${byDay[d].slice().sort((a, b) => b.ts - a.ts).map(sessionRow).join('')}`;

    histContainer.innerHTML = `${cabecera(`${hist.length} ${hist.length === 1 ? 'sesión' : 'sesiones'}`)}
      <div class="pomo-log" id="pomo-log-scroll">${days.map(dayBlock).join('')}</div>`;

    const logEl = document.getElementById('pomo-log-scroll');
    if (logEl && logEl.scrollHeight <= logEl.clientHeight) logEl.classList.add('is-short');
  }

  return { render, mount, start, bump, togglePause, reset, resetGuardar, resetDescartar, resetSeguir, endSession, pauseOnHide, onShow, recuperar, mountStats, mountHistory, setHistView, deleteSession, setMateria, horasPorMateria, editarMateria, setSesionMateria, abrirCarga, cerrarCarga, borrador, guardarCarga, sesionQueQueda };
})();
window.Pomodoro = Pomodoro;
window.horasPorMateria = Pomodoro.horasPorMateria; // helper puro (lo usa el plan de estudio)
