'use strict';
// ════════════════════════════════════════════════════════════════════════
// FINALES — fechas de finales de materias (Conocimiento).
// El overlay se llama "Plan de materias" y tiene dos pestañas: el Plan de Materias (tabla de abogacia.js, donde se cargan
// fecha y tipo de examen de cada final) e Historial (finales rendidos). Los activos se reflejan en la sección principal
// como "Materia · días restantes" ordenado por urgencia. Vencidos se marcan; el check "done" los pasa a historial.
// La materia se elige del plan de carrera (S.lawProgress, no aprobadas) y se guarda
// con `subjectId`; al aprobar el final se pide la nota y se marca la materia en la
// carrera. No hay texto libre: un dato viejo sin materia de la carrera se enlaza con "Elegir materia" (el usuario confirma).
// Plan de estudio por final (f.plan): bloques en el planner hasta el día antes, progreso con el Pomodoro y "Reacomodar".
// Plan de Materias (S.lawPlan, abogacia.js) ↔ Finales: una fila con día+mes+año crea su final (f.lawPlanId = fila.id) y las
// fechas/tipo se reflejan en ambos sentidos; ver "Plan de Materias" más abajo.
// Datos en S.sgc.finales — no toca la lógica de sync.
// ════════════════════════════════════════════════════════════════════════

const Finales = (() => {
  const TIPOS = ['Final Escrito', 'Final Oral', 'Final MC', 'Final Mixto'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => (typeof getActiveDate === 'function' ? getActiveDate() : new Date().toISOString().slice(0, 10));
  const diasRest = fecha => Math.round((new Date(fecha + 'T12:00:00') - new Date(hoy() + 'T12:00:00')) / 86400000);
  const fmtF = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—';
  const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const fmtHoras = h => (Math.round(h * 10) / 10).toString().replace('.', ',');
  const notify = m => (typeof showToast === 'function' ? showToast(m) : alert(m));

  let _editId = null;   // id del final en edición dentro del overlay
  let _notaId = null;   // id del final que espera la nota en el modal

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim();

  // Materias del plan de carrera (todas, con `done`); [] si el plan no está disponible.
  const plan = () => (window.Correlativas && Correlativas.materiasDelPlan) ? Correlativas.materiasDelPlan(false) : [];

  // Materia del plan a la que apunta un final: por subjectId, o (finales viejos) por nombre
  // exacto normalizado (tildes/mayúsculas). null si no coincide — el final sigue como texto libre.
  function subjectIdDe(f) {
    if (!f) return null;
    const mats = plan();
    // Final vinculado a una fila del Plan de materias: manda la materia elegida en la fila.
    const fila = f.lawPlanId ? filaDe(f) : null;
    if (fila && fila.subjectId && mats.some(m => m.id === fila.subjectId)) return fila.subjectId;
    if (f.subjectId && mats.some(m => m.id === f.subjectId)) return f.subjectId;
    const n = norm(f.materia);
    if (!n) return null;
    const m = mats.find(x => norm(x.name) === n);
    return m ? m.id : null;
  }

  // Materia de la carrera de una fila del plan: por su subjectId, o (filas viejas) por nombre exacto. null si no se reconoce.
  function filaSid(r) {
    if (!r) return null;
    if (r.subjectId && plan().some(m => m.id === r.subjectId)) return r.subjectId;
    return subjectIdDe({ materia: r.subject });
  }
  const materiaDe = sid => plan().find(m => m.id === sid) || null;

  // ══════════ Elegir materia (enlazar datos viejos / selector del plan) ══════════
  // <option> de las materias no aprobadas, con "Próximos exámenes" arriba y el resto por año (igual que el Pomodoro).
  // `sid` = materia actual (se mantiene aunque ya esté aprobada). `todas` = también las aprobadas (Notas de estudio). Sin texto libre.
  function opcionesMateria(sid, todas) {
    const mats = plan().filter(m => todas || !m.done || m.id === sid);
    const { proximos, resto } = Correlativas.agruparPorFecha(mats, false);
    const grupos = [];
    resto.forEach(m => {
      let g = grupos.find(x => x.anio === m.anio);
      if (!g) { g = { anio: m.anio, label: m.yearLabel, items: [] }; grupos.push(g); }
      g.items.push(m);
    });
    const op = (m, suf) => `<option value="${esc(m.id)}" ${m.id === sid ? 'selected' : ''}>${esc(suf ? m.name + ' · ' + suf : m.name)}</option>`;
    const top = proximos.length ? `<optgroup label="Próximos exámenes">${proximos.map(p => op(p.m, p.texto)).join('')}</optgroup>` : '';
    return `<option value="" ${sid ? '' : 'selected'}>Elegí la materia…</option>` + top
      + grupos.map(g => `<optgroup label="${esc(g.label)}">${g.items.map(m => op(m)).join('')}</optgroup>`).join('');
  }

  // Sugerencia: la materia no aprobada de la carrera con más palabras en común con alguno de los `textos` ('' si ninguna se parece).
  const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'a', 'al', 'o', 'u', 'para', 'por', 'con']);
  const palabras = s => norm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w && !PALABRAS_VACIAS.has(w)).map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
  function sugerir(textos) {
    let mejor = '', mejorP = 0.4;
    plan().filter(m => !m.done).forEach(m => {
      const pm = palabras(m.name);
      textos.forEach(t => {
        const pt = palabras(t);
        const comunes = pm.filter(w => pt.includes(w));
        if (!comunes.some(w => w !== 'derecho')) return;   // solo "derecho" en común no alcanza
        const dice = 2 * comunes.length / (pm.length + pt.length);
        if (dice > mejorP) { mejorP = dice; mejor = m.id; }
      });
    });
    return mejor;
  }

  // Aviso en la fila del plan (rowId) o en un final suelto (finalId) cuando no está enlazado a una materia de la carrera.
  function avisoHtml(finalId, rowId) {
    const arg = finalId ? `'${finalId}'` : `null,'${rowId}'`;
    return `<div class="law-aviso"><span>No está enlazada a una materia de tu carrera.</span> <button class="btn btn-ghost btn-sm" onclick="Finales.elegirMateria(${arg})">Elegir materia</button></div>`;
  }
  function avisoFila(r) {
    if (estadoFila(r.id)) return '';   // final ya rendido
    const fa = activoDeFila(r.id);
    return (!filaSid(r) || (fa && !subjectIdDe(fa))) ? avisoHtml(null, r.id) : '';
  }
  const avisoSuelto = f => (subjectIdDe(f) ? '' : avisoHtml(f.id));

  let _pick = null;   // { finalId, rowId } o { alElegir } del selector abierto
  function elegirMateria(finalId, rowId) {
    const f = finalId ? ensureF().find(x => x.id === finalId) : activoDeFila(rowId);
    const r = rowId ? filasPlan().find(x => x.id === rowId) : filaDe(f);
    if (!f && !r) return;
    _pick = { finalId: f ? f.id : null, rowId: r ? r.id : null };
    abrirPicker([f && f.materia, r && r.subject].filter(Boolean), 'Elegí a cuál corresponde para que cuente el estudio del Pomodoro.');
  }
  // Mismo selector para otras secciones (Cursada, Notas de estudio): `texto` = lo que figura hoy; `alElegir(sid)` recibe la materia elegida.
  function elegirMateriaPara(texto, alElegir, ayuda, todas) {
    _pick = { alElegir };
    abrirPicker([texto].filter(Boolean), ayuda || 'Elegí a cuál corresponde.', 'Figura', todas);
  }
  function abrirPicker(textos, ayuda, figura, todas) {
    const sug = sugerir(textos), m = sug && materiaDe(sug);
    let ov = document.getElementById('modal-elegir-materia');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'modal-overlay'; ov.id = 'modal-elegir-materia';
      ov.addEventListener('click', e => { if (e.target === ov) pickCerrar(); });
      document.body.appendChild(ov);
    }
    ov.innerHTML = `<div class="modal">
      <div class="modal-handle"></div>
      <div class="modal-title">Elegir materia</div>
      <div class="fin-pick-txt">${figura || 'En tu plan figura'} «${esc(textos[0] || '')}», que no es una materia de tu carrera. ${esc(ayuda)}</div>
      <div class="field"><label for="fin-pick-sel">Materia de la carrera</label><select class="inp" id="fin-pick-sel">${opcionesMateria(sug, todas)}</select></div>
      ${m ? `<div class="fin-pick-sug">Sugerida: ${esc(m.name)}. Confirmala o elegí otra.</div>` : ''}
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="Finales.pickCerrar()">Cancelar</button>
        <button class="btn btn-primary" id="fin-pick-ok" onclick="Finales.pickConfirmar()">Enlazar</button>
      </div>
    </div>`;
    ov.classList.add('open');
  }
  function pickCerrar() { document.getElementById('modal-elegir-materia')?.classList.remove('open'); _pick = null; }
  function pickConfirmar() {
    const sid = document.getElementById('fin-pick-sel')?.value || '';
    if (!sid) { notify('Elegí la materia'); return; }
    const p = _pick; pickCerrar();
    if (p && p.alElegir) p.alElegir(sid);
    else if (p) enlazar(p.finalId, p.rowId, sid);
  }
  // Enlaza la fila y/o el final activo a la materia `sid` de la carrera (nombre + subjectId). No toca el Pomodoro ni sus sesiones:
  // el progreso del plan cuenta las que ya tenían ese subjectId.
  function enlazar(finalId, rowId, sid) {
    const m = materiaDe(sid); if (!m) return false;
    const f = finalId ? ensureF().find(x => x.id === finalId) : null;
    const r = rowId ? filasPlan().find(x => x.id === rowId) : null;
    if (!f && !r) return false;
    if (f) cambiarMateriaFinal(f, m);
    if (r) { r.subject = m.name; r.subjectId = m.id; }
    saveState();
    notify('🔗 Enlazada con ' + m.name);
    refresh(); refrescarPlanner();
    return true;
  }
  // Pasa un final a la materia `m` de la carrera conservando plan de estudio, fecha y demás; los bloques del planner cambian de texto.
  function cambiarMateriaFinal(f, m) {
    bloquesDe(f).forEach(b => { if (b.task.text === 'Estudiar ' + f.materia) b.task.text = 'Estudiar ' + m.name; });
    if (f.subjectId !== m.id) delete f.codigo;
    f.materia = m.name; f.subjectId = m.id;
  }
  // La fila guardada manda: su materia elegida pasa al final vinculado activo (true si cambió algo).
  function propagarMateria(r, f) {
    const m = r.subjectId && materiaDe(r.subjectId);
    if (!m || f.subjectId === m.id) return false;
    cambiarMateriaFinal(f, m);
    return true;
  }

  function ensureF() {
    if (!S.sgc) S.sgc = {};
    if (!Array.isArray(S.sgc.finales)) S.sgc.finales = [];
    return S.sgc.finales;
  }
  const activos = () => ensureF().filter(f => !f.done).slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
  const historial = () => ensureF().filter(f => f.done).slice().sort((a, b) => b.fecha.localeCompare(a.fecha));

  // ══════════ Plan de estudio ══════════
  // f.plan = { horasSemana, dias:[0-6, 0=domingo], hora:'HH:MM', creado:'YYYY-MM-DD', totalHoras, ajuste?, faltan? }.
  // Los bloques viven en el planner (S.dayPlan) marcados con `studyPlan: f.id`; nunca se tocan otras actividades.
  // `ajuste` = { fecha, estudiadas } lo deja "Reacomodar": lo atrasado hasta ese día ya se repartió de nuevo.
  const TOPE_DIA_MIN = 360;   // tope por día al reacomodar: 6 h
  const DIAS_PLAN = [['L', 1], ['M', 2], ['X', 3], ['J', 4], ['V', 5], ['S', 6], ['D', 0]];
  const dow = iso => new Date(iso + 'T12:00:00').getDay();
  const plannerOk = () => typeof getDayPlan === 'function' && typeof _pid === 'function' && typeof _timeToMin === 'function';
  const refrescarPlanner = () => { if (typeof renderDayPlanner === 'function') renderDayPlanner(); };

  // Bloques del plan de un final, ordenados por fecha: [{ date, duration, task }]
  function bloquesDe(f) {
    const out = [];
    Object.keys(S.dayPlan || {}).forEach(date => {
      ((S.dayPlan[date] || {}).tasks || []).forEach(t => { if (t.studyPlan === f.id) out.push({ date, duration: t.duration || 30, task: t }); });
    });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  // Borra los bloques del plan de ese final desde `desde` (inclusive) en adelante; limpia días que quedan vacíos.
  function borrarBloques(f, desde) {
    Object.keys(S.dayPlan || {}).forEach(date => {
      if (date < desde) return;
      const d = S.dayPlan[date]; if (!d || !Array.isArray(d.tasks)) return;
      const antes = d.tasks.length;
      d.tasks = d.tasks.filter(t => t.studyPlan !== f.id);
      if (d.tasks.length !== antes && !d.tasks.length && Object.keys(d).every(k => k === 'tasks')) delete S.dayPlan[date];
    });
  }
  // fecha → id del bloque que ese día ya tiene: rehacerlo con el mismo id hace que, si los dos equipos lo rehacen, al combinar quede uno.
  // Con varios, el menor, como en quitarRepetidos: si acá quedara otro, cada equipo borraría el que conservó el otro. plan-mismo-que-queda
  function idsDe(f) {
    const ids = new Map();
    bloquesDe(f).forEach(b => { if (!ids.has(b.date) || String(b.task.id) < String(ids.get(b.date))) ids.set(b.date, b.task.id); });
    return ids;
  }
  // Dos equipos que arman el plan sin verse (alta, días nuevos, reactivar) crean cada uno sus bloques y al combinar quedan los dos. Se saca el
  // repetido solo si es idéntico en todo menos el id y los dos siguen en el día para el que el plan los creó (planDia): no se pierde nada.
  // Lo que difiera (hecho, otra duración, movido a mano) queda a la vista. Queda el de id menor, el mismo en los dos equipos. plan-gemelo-exacto
  function quitarRepetidos() {
    const huella = t => JSON.stringify(Object.keys(t).filter(k => k !== 'id').sort().map(k => [k, t[k]]));
    let n = 0;
    Object.keys(S.dayPlan || {}).forEach(date => {
      const d = S.dayPlan[date]; if (!d || !Array.isArray(d.tasks)) return;
      const delPlan = t => !!t.studyPlan && t.planDia === date, queda = new Map();
      d.tasks.filter(delPlan).forEach(t => { const h = huella(t), ya = queda.get(h); if (!ya || String(t.id) < String(ya.id)) queda.set(h, t); });
      const sin = d.tasks.filter(t => !delPlan(t) || queda.get(huella(t)) === t);
      if (sin.length !== d.tasks.length) { n += d.tasks.length - sin.length; d.tasks = sin; }
    });
    if (n) saveState();
  }
  function horaPasada(hora) {
    const n = new Date();
    return _timeToMin(hora) <= n.getHours() * 60 + n.getMinutes();
  }
  // Días del plan desde hoy hasta el día antes del final (hoy solo si la hora de inicio todavía no pasó).
  function fechasPlan(f, p) {
    const out = [], ult = addDias(f.fecha, -1);
    for (let d = hoy(), n = 0; d <= ult && n < 800; d = addDias(d, 1), n++) {
      if (!p.dias.includes(dow(d))) continue;
      if (d === hoy() && horaPasada(p.hora)) continue;
      out.push(d);
    }
    return out;
  }
  // Un bloque por fecha, con su duración en minutos (múltiplos de 5); el inicio se corre si no entra antes de medianoche.
  function crearBloques(f, p, fechas, mins, ids) {
    const t0 = _timeToMin(p.hora);
    fechas.forEach((date, i) => {
      const dur = mins[i]; if (!(dur >= 5)) return;
      const ini = Math.max(PCAL_START_MIN, Math.min(t0, PCAL_END_MIN - dur));
      getDayPlan(date).tasks.push({ id: (ids && ids.get(date)) || _pid(), text: 'Estudiar ' + f.materia, area: 'conocimiento', priority: 2, time: _minToTime(ini), duration: dur, habit: null, done: false, studyPlan: f.id, planDia: date });
    });
  }
  // Horas estudiadas desde que arrancó el plan vs. las que tocaba llevar hasta ayer.
  function progreso(f) {
    const p = f.plan, h = hoy(), sid = subjectIdDe(f);
    const est = (sid && window.Pomodoro) ? Pomodoro.horasPorMateria(sid, p.creado, h) : 0;
    const base = p.ajuste || { fecha: p.creado, estudiadas: 0 };
    const esp = base.estudiadas + bloquesDe(f).filter(b => b.date >= base.fecha && b.date < h).reduce((a, b) => a + b.duration / 60, 0);
    return { sid, est, esp, atraso: esp - est };
  }

  function planHtml(f) {
    const p = f.plan;
    if (!p) return `<div class="fin-item-plan"><button class="btn btn-ghost btn-sm" onclick="Finales.planAbrir('${f.id}')">Armar plan de estudio</button></div>`;
    const pr = progreso(f);
    let estado;
    if (!pr.sid) estado = `<span class="fin-plan-aviso">Este final no está enlazado a una materia de tu carrera</span> <button class="btn btn-ghost btn-sm" onclick="Finales.elegirMateria('${f.id}')">Elegir materia</button>`;
    else if (pr.atraso > 0.5) estado = `<span class="fin-plan-atraso">Vas ${fmtHoras(pr.atraso)} h atrasado</span> · <button class="btn btn-ghost btn-sm" onclick="Finales.reacomodar('${f.id}')">Reacomodar</button>`;
    else estado = `<span class="fin-plan-ok">Vas al día · ${fmtHoras(pr.est)} de ${fmtHoras(p.totalHoras)} h</span>`;
    const falta = p.faltan > 0 ? `<div class="fin-plan-atraso">No te alcanza el tiempo: faltan ${fmtHoras(p.faltan)} h. Sumá días u horas por semana</div>` : '';
    return `<div class="fin-item-plan"><div>${estado} <button class="btn btn-ghost btn-sm" onclick="Finales.planAbrir('${f.id}')">Plan de estudio</button> <button class="btn btn-ghost btn-sm" onclick="Finales.uAbrir('${f.id}')">${hayU(f) ? 'Plan por unidades' : 'Cargar programa'}</button></div>${falta}</div>`;
  }

  // Estado corto del plan de la materia `sid` (su final activo con plan) para la línea del Pomodoro; null si no hay.
  function estadoPlanDe(sid) {
    if (!sid) return null;
    const f = activos().find(x => x.plan && subjectIdDe(x) === sid); if (!f) return null;
    const pr = progreso(f);
    return pr.atraso > 0.5 ? { atrasado: true, texto: 'Plan: vas ' + fmtHoras(pr.atraso) + ' h atrasado' } : { atrasado: false, texto: 'Plan: vas al día' };
  }

  // Plan en la forma de la ventana (ver _combinarEdicion): `_planBase` es lo que mostró al abrirse.
  let _planBase = null;
  const planForma = p => ({ horas: String(p.horasSemana), dias: JSON.stringify(DIAS_PLAN.map(d => d[1]).filter(n => p.dias.includes(n))), hora: p.hora });
  function planLeer(ov) {
    return { horas: document.getElementById('plan-horas')?.value || '',
      dias: JSON.stringify(Array.from(ov.querySelectorAll('.fin-plan-dias input:checked')).map(i => parseInt(i.value, 10))),
      hora: document.getElementById('plan-hora')?.value || '' };
  }
  function planAbrir(id) {
    const f = ensureF().find(x => x.id === id); if (!f) return;
    const p = f.plan || { horasSemana: '', dias: [1, 2, 3, 4, 5], hora: '18:00' };
    let ov = document.getElementById('modal-plan-estudio');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'modal-overlay'; ov.id = 'modal-plan-estudio';
      ov.addEventListener('click', e => { if (e.target === ov) planCerrar(); });
      document.body.appendChild(ov);
    }
    ov.dataset.id = id;
    ov.innerHTML = `<div class="modal">
      <div class="modal-handle"></div>
      <div class="modal-title">Plan de estudio · ${esc(f.materia)}</div>
      <div class="field"><label>Horas por semana</label>
        <input class="inp" id="plan-horas" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej: 6" value="${esc(p.horasSemana)}"></div>
      <div class="field"><label>Días disponibles</label>
        <div class="fin-plan-dias">${DIAS_PLAN.map(([l, n]) => `<label class="fin-plan-dia"><input type="checkbox" value="${n}" ${p.dias.includes(n) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
      <div class="field"><label>Hora de inicio</label>
        <input class="inp" id="plan-hora" type="time" value="${esc(p.hora)}"></div>
      <div class="modal-actions" style="flex-wrap:wrap">
        <button class="btn btn-ghost" onclick="Finales.planCerrar()">Cancelar</button>
        ${f.plan ? `<button class="btn btn-ghost" onclick="Finales.planBorrar('${f.id}')">Borrar plan</button>` : ''}
        <button class="btn btn-primary" onclick="Finales.planGuardar()">Guardar plan</button>
      </div>
    </div>`;
    _planBase = planLeer(ov);
    ov.classList.add('open');
  }
  function planCerrar() { document.getElementById('modal-plan-estudio')?.classList.remove('open'); }

  function planGuardar() {
    const ov = document.getElementById('modal-plan-estudio'); if (!ov) return;
    const f = ensureF().find(x => x.id === ov.dataset.id); if (!f) { planCerrar(); return; }
    if (f.done) { planCerrar(); notify('Este final ya se cargó en el otro equipo'); return; }   // sin bloques de estudio para algo ya rendido. plan-final-ya-cerrado
    if (!plannerOk()) { notify('El planificador no está disponible'); return; }
    // Lo que no se tocó en la ventana queda como está ahora (lo pudo cambiar el otro equipo). plan-estudio-solo-lo-tocado
    const mio = planLeer(ov), r = f.plan ? _combinarEdicion(_planBase, planForma(f.plan), _planBase, mio) : mio;
    const horasSemana = parseDecimal(r.horas);
    const dias = JSON.parse(r.dias);
    const hora = r.hora;
    if (!(horasSemana > 0) || horasSemana > 40) { notify('Poné las horas por semana (entre 0,5 y 40)'); return; }
    if (!dias.length) { notify('Elegí al menos un día'); return; }
    // Cada día entra como mucho TOPE_DIA_MIN: más horas por semana que días × tope no se pueden repartir.
    const maxSem = dias.length * TOPE_DIA_MIN / 60;
    if (horasSemana > maxSem) { notify(`Con ${dias.length} ${dias.length === 1 ? 'día' : 'días'} el máximo es ${fmtHoras(maxSem)} h por semana (tope de ${TOPE_DIA_MIN / 60} h por día). Sumá días o bajá las horas`); return; }
    if (!/^\d{2}:\d{2}$/.test(hora)) { notify('Elegí la hora de inicio'); return; }
    const dEnd = diasRest(f.fecha);
    if (dEnd < 1) { notify('El final es hoy o ya pasó: no queda ningún día para estudiar'); return; }
    const p = { horasSemana: Math.round(horasSemana * 10) / 10, dias, hora, creado: hoy(), totalHoras: Math.round(horasSemana * dEnd / 7 * 2) / 2 };
    const fechas = fechasPlan(f, p);
    if (!fechas.length) { notify('Con esos días no queda ninguno antes del final'); return; }
    const ids = idsDe(f);   // plan-guardar-mismo-bloque
    borrarBloques(f, hoy());
    f.plan = p;
    const dur = Math.min(TOPE_DIA_MIN, Math.max(5, Math.round(horasSemana * 60 / dias.length / 5) * 5));
    crearBloques(f, p, fechas, fechas.map(() => dur), ids);
    if (hayU(f)) { repartirUnidades(f); uBloques(f); }
    saveState(); planCerrar();
    notify('📚 Plan armado: ' + fechas.length + ' bloques en el planificador');
    refresh(); refrescarPlanner();
  }
  function planBorrar(id) {
    const f = ensureF().find(x => x.id === id); if (!f) return;
    borrarBloques(f, hoy());
    delete f.plan;
    if (hayU(f)) pendU(f).forEach(u => { u.dia = null; });
    saveState(); planCerrar();
    notify('🗑 Plan de estudio borrado');
    refresh(); refrescarPlanner();
  }
  // Rehace los bloques de hoy en adelante con las horas que faltan (total − estudiadas), tope 6 h por día.
  // Solo muta el estado (sin guardar ni repintar) y devuelve el aviso. Final con fecha ya pasada: no toca nada.
  function repartir(f) {
    if (diasRest(f.fecha) < 0) return '⏳ El final ya pasó: el plan de estudio no se reacomodó';
    const p = f.plan, pr = progreso(f);
    const rest = Math.max(0, p.totalHoras - pr.est);
    // El bloque de un día que ya tenía uno sigue siendo el mismo (conserva su id): si los dos equipos reacomodan, al combinar queda uno y no dos. reacomodar-mismo-bloque
    const ids = idsDe(f);
    borrarBloques(f, hoy());
    const fechas = fechasPlan(f, p);
    p.ajuste = { fecha: hoy(), estudiadas: pr.est };
    p.faltan = 0;
    let aviso;
    if (rest <= 0) aviso = '✅ Ya cumpliste las horas del plan';
    else {
      const totalMin = Math.round(rest * 60 / 5) * 5;
      const colocar = Math.min(totalMin, TOPE_DIA_MIN * fechas.length);
      p.faltan = Math.round((totalMin - colocar) / 60 * 10) / 10;
      if (fechas.length) {
        const u = colocar / 5, base = Math.floor(u / fechas.length), extra = u % fechas.length;
        crearBloques(f, p, fechas, fechas.map((_, i) => (base + (i < extra ? 1 : 0)) * 5), ids);
      }
      aviso = p.faltan > 0 ? `No te alcanza el tiempo: faltan ${fmtHoras(p.faltan)} h. Sumá días u horas por semana` : '📚 Plan reacomodado: ' + fmtHoras(rest) + ' h repartidas en ' + fechas.length + ' días';
    }
    if (hayU(f)) { const au = repartirUnidades(f); uBloques(f); if (au) aviso += ' · ' + au; }
    return aviso;
  }
  // `sinAviso`: el que llama muestra el aviso (lo devuelve). Un final reactivado con plan recupera sus bloques con esto mismo.
  function reacomodar(id, sinAviso) {
    const f = ensureF().find(x => x.id === id); if (!f || !f.plan) return '';
    if (!plannerOk()) { notify('El planificador no está disponible'); return ''; }
    const aviso = repartir(f);
    saveState();
    if (!sinAviso) notify(aviso);
    refresh(); refrescarPlanner();
    return aviso;
  }

  // ══════════ Plan por unidades del programa (L8) ══════════
  // f.unidades = [{ id, n, titulo, estado:'pend'|'ok', dia:'YYYY-MM-DD'|null, rep:bool, hist:[{dia, e:'ok'|'rp'|'sm'}] }] (aditivo; el sync une por id).
  // f.repasoDias = días de repaso general al final (0..N, por defecto 2). No hay un plan paralelo: las unidades se reparten en los días
  // del f.plan de siempre y el bloque del planner pasa a decir «Estudiar X · U1, U2». Los repasos generales no se guardan: se calculan.
  // «Reajuste» = el mismo disparador que las horas: repartir() (reacomodar, fecha movida, plan guardado) vuelve a repartir las pendientes.
  const U_TOPE = 3;                         // unidades por día al reprogramar
  const U_REPASO_DEF = 2;
  const DIAS_CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const fmtDiaU = iso => DIAS_CORTO[dow(iso)] + ' ' + (+iso.slice(8, 10));
  const hayU = f => !!(f && Array.isArray(f.unidades) && f.unidades.length);
  const pendU = f => (f.unidades || []).filter(u => u.estado !== 'ok');
  const porN = (a, b) => a.n - b.n;
  // «Deshacer» de una reprogramación por días sin marcar: esas unidades quedan marcables hoy (f.undoPas = hoy) y no se vuelven a mover hasta mañana.
  const esDeHoy = (f, u) => !!u.dia && (u.dia === hoy() || (u.dia < hoy() && f.undoPas === hoy()));
  const clonU = f => JSON.parse(JSON.stringify(f.unidades || []));
  const repasoDe = f => (Number.isInteger(f.repasoDias) && f.repasoDias >= 0 ? Math.min(f.repasoDias, 9) : U_REPASO_DEF);
  let _avisoU = null;   // { fid, titulo, detalle, snap, hecho } — último aviso (con «Deshacer»); solo en memoria
  let _u = null;        // estado de la ventana: { fid, vista:'carga'|'revision'|'plan', borrador, msg, leyendo, nombre }

  // Días de estudio desde hoy hasta el día antes del final (hoy incluido si es día del plan, aunque la hora ya pasó).
  function diasU(f) {
    const p = f.plan, out = [];
    if (!p) return out;
    const ult = addDias(f.fecha, -1);
    for (let d = hoy(), n = 0; d <= ult && n < 800; d = addDias(d, 1), n++) if (p.dias.includes(dow(d))) out.push(d);
    return out;
  }
  // Los últimos `repasoDias` días son de repaso general; siempre queda al menos un día para estudiar.
  function partU(f) {
    const dias = diasU(f), r = Math.max(0, Math.min(repasoDe(f), dias.length - 1));
    return { estudio: dias.slice(0, dias.length - r), repaso: dias.slice(dias.length - r), maxRepaso: Math.max(0, dias.length - 1) };
  }
  // Reparte las pendientes (en orden) en los días de estudio: las ya estudiadas no se tocan. Devuelve un aviso ('' si todo entra).
  function repartirUnidades(f) {
    const pend = pendU(f).sort(porN);
    if (!pend.length) return '';
    const { estudio, repaso } = partU(f), dest = estudio.length ? estudio : repaso;
    if (!dest.length) { pend.forEach(u => { u.dia = null; }); return 'No quedan días para estudiar las unidades'; }
    let i = 0, max = 0;
    dest.forEach((d, k) => {
      const c = Math.ceil((k + 1) * pend.length / dest.length) - Math.ceil(k * pend.length / dest.length);
      max = Math.max(max, c);
      for (let j = 0; j < c; j++) pend[i++].dia = d;
    });
    return max > U_TOPE ? `No te alcanzan los días: hay ${max} unidades por día. Sumá días de estudio` : '';
  }
  // Próximo día (después de hoy, nunca hoy ni de repaso) con menos unidades; si empatan, el más cercano. Tope 3 por día.
  // Si no entra en ninguno va al repaso general. Devuelve { dia, aviso }.
  function destinoU(f, u) {
    const h = hoy(), { estudio, repaso } = partU(f);
    const carga = d => (f.unidades || []).filter(x => x !== u && x.estado !== 'ok' && x.dia === d).length;
    const cand = estudio.filter(d => d > h && carga(d) < U_TOPE);
    if (cand.length) return { dia: cand.reduce((a, d) => (carga(d) < carga(a) ? d : a)), aviso: '' };
    const rg = repaso.filter(d => d > h);
    if (rg.length) return { dia: rg[0], aviso: 'No te alcanzan los días: pasó al repaso general' };
    const lib = estudio.filter(d => d > h);
    if (lib.length) return { dia: lib.reduce((a, d) => (carga(d) < carga(a) ? d : a)), aviso: 'No te alcanzan los días: ese día queda con más de ' + U_TOPE };
    return { dia: null, aviso: 'No quedan más días antes del final: queda para el último repaso' };
  }
  // Las pendientes de un día que ya pasó sin marcar se reprograman como «A repasar». Devuelve el título del aviso o ''.
  function reprogramarPasadas(f) {
    const h = hoy();
    if (f.undoPas === h) return '';
    const atr = pendU(f).filter(u => u.dia && u.dia < h).sort((a, b) => a.dia.localeCompare(b.dia) || porN(a, b));
    if (!atr.length) return '';
    const snap = clonU(f), partes = [];
    atr.forEach(u => {
      const d = destinoU(f, u);
      u.hist.push({ dia: u.dia, e: 'sm' });
      u.dia = d.dia;
      partes.push('U' + u.n + (d.dia ? ' pasó al ' + fmtDiaU(d.dia) : ' queda para el último repaso'));
    });
    _avisoU = { hecho: clonU(f), fid: f.id, titulo: atr.length === 1 ? 'Quedó 1 unidad sin marcar' : 'Quedaron ' + atr.length + ' unidades sin marcar', detalle: partes.join(' · '), snap, pas: true };
    return _avisoU.titulo;
  }
  // Día de estudio sin unidad nueva (más días que unidades): repasa lo ya programado antes, o adelanta la próxima. '' si no aplica.
  function textoVisto(f, d) {
    if (!hayU(f) || !f.plan || d < hoy() || !partU(f).estudio.includes(d)) return '';
    if (f.unidades.some(u => u.dia === d)) return '';
    const ant = f.unidades.filter(u => u.dia && u.dia < d).map(u => u.n);
    if (ant.length) { const a = Math.min(...ant), z = Math.max(...ant); return 'Repaso de lo visto · U' + a + (z > a ? '–U' + z : ''); }
    const sig = f.unidades.filter(u => u.estado !== 'ok' && u.dia && u.dia > d).map(u => u.n);
    return sig.length ? 'Adelantá la próxima: U' + Math.min(...sig) : '';
  }
  // Texto de los bloques del planner: «Estudiar X · U1, U2» (y «Repaso general» en esos días). `limpiar` = vuelve al texto de siempre.
  function uBloques(f, limpiar) {
    if (!plannerOk() || !f.plan) return;
    const rep = partU(f).repaso;
    bloquesDe(f).forEach(b => {
      const us = hayU(f) && !limpiar ? f.unidades.filter(u => u.dia === b.date).sort(porN).map(u => 'U' + u.n) : [];
      if (!limpiar && hayU(f) && rep.includes(b.date)) us.push('Repaso general');
      const vis = limpiar ? '' : textoVisto(f, b.date);
      b.task.text = 'Estudiar ' + f.materia + (us.length ? ' · ' + us.join(', ') : vis ? ' · ' + vis : '');
    });
  }
  // Tras cualquier cambio en las unidades: guarda y repinta todo lo que las muestra.
  function uRefrescar(f) {
    saveState(); uBloques(f); refrescarPlanner(); renderPrincipal(); uRender();
  }
  // Una unidad estudiada queda en el día en que se marcó. Un equipo atrasado la podía mover (reacomodar, o darla por «sin marcar») y al
  // combinar quedaba estudiada en un día posterior: vuelve a su día y sale ese «sin marcar» falso. unidad-estudiada-en-su-dia
  function fijarEstudiadas(f) {
    let cambio = false;
    f.unidades.forEach(u => {
      if (u.estado !== 'ok') return;
      const dia = (u.hist || []).filter(x => x.e === 'ok').map(x => x.dia).sort().pop();
      if (!dia || (u.dia && u.dia <= dia)) return;
      u.dia = dia; u.hist = u.hist.filter(x => !(x.e === 'sm' && x.dia >= dia)); cambio = true;
    });
    return cambio;
  }
  // En cada pasada de render: reprograma lo que quedó sin marcar en días anteriores (idempotente: sin atrasadas no hace nada).
  function uRevisarPasadas() {
    let aviso = '', cambio = false;
    quitarRepetidos();
    activos().forEach(f => {
      if (!hayU(f)) return;
      const fijo = fijarEstudiadas(f), a = f.plan ? reprogramarPasadas(f) : '';
      if (a) aviso = a;
      if (fijo || a) { cambio = true; uBloques(f); }
    });
    if (cambio) { saveState(); refrescarPlanner(); }
    if (aviso) notify('📚 ' + aviso + ': se reprogramaron solas');
  }
  // Marca una unidad de hoy: e = 'ok' (estudiada) | 'rp' (a repasar → otro día).
  function uMarcar(fid, uid, e, desde) {
    const f = ensureF().find(x => x.id === fid), u = f && (f.unidades || []).find(x => x.id === uid);
    if (!u || u.estado === 'ok' || !esDeHoy(f, u) || (e !== 'ok' && e !== 'rp')) return;
    const snap = clonU(f);
    if (e === 'ok') { u.estado = 'ok'; u.hist.push({ dia: hoy(), e: 'ok' }); _avisoU = { fid, titulo: 'U' + u.n + ' estudiada', detalle: '', snap }; }
    else {
      const d = destinoU(f, u);
      u.hist.push({ dia: hoy(), e: 'rp' }); u.rep = true; u.dia = d.dia;
      _avisoU = { fid, titulo: d.dia ? `U${u.n} pasa al ${fmtDiaU(d.dia)}` : `U${u.n} queda para el último repaso`, detalle: d.aviso || 'Es el próximo día con menos carga antes del repaso general', snap };
    }
    _avisoU.hecho = clonU(f);
    uRefrescar(f);
    if (desde === 'pomo' && window.Pomodoro && Pomodoro.render) Pomodoro.render();
  }
  function uDeshacer() {
    const a = _avisoU; if (!a) return;
    const f = ensureF().find(x => x.id === a.fid);
    // Campo por campo sobre las unidades de ahora: lo que marcó el otro equipo no se pisa ni se resucita lo que quitó (unidades-deshacer-solo-lo-propio).
    let n = 0;
    ((f && f.unidades) || []).forEach(u => {
      const antes = a.snap.find(x => x.id === u.id), hecho = a.hecho.find(x => x.id === u.id);
      if (antes && hecho && _revertirCampos(u, antes, hecho)) n++;
    });
    _avisoU = null;
    if (!n) { notify('No quedaba nada por deshacer'); if (_u && f && !hayU(f)) _u.vista = 'carga'; renderPrincipal(); uRender(); return; }
    if (a.pas) f.undoPas = hoy();
    uRefrescar(f);
    if (window.Pomodoro && Pomodoro.render) Pomodoro.render();
  }
  function uCerrarAviso() { _avisoU = null; renderPrincipal(); uRender(); }
  function uRepaso(fid, delta) {
    const f = ensureF().find(x => x.id === fid); if (!f || !f.plan) return;
    const nuevo = Math.max(0, Math.min(partU(f).maxRepaso, repasoDe(f) + delta));
    if (nuevo === repasoDe(f) && f.repasoDias != null) return;
    f.repasoDias = nuevo;
    const a = repartirUnidades(f);
    uRefrescar(f);
    if (a) notify(a);
  }

  // Repaso general por días: reparte U1..Un en `repaso.length` tramos seguidos.
  function repasoTramos(f) {
    const rg = partU(f).repaso, n = f.unidades.length, out = [];
    rg.forEach((d, i) => {
      const a = Math.floor(i * n / rg.length) + 1, b = Math.floor((i + 1) * n / rg.length);
      out.push({ dia: d, txt: 'Repaso general' + (b >= a ? ' · ' + (a === b ? 'U' + a : 'U' + a + ' a U' + b) : '') });
    });
    return out;
  }
  const chipU = (u, cls) => `<span class="fu-u ${cls || ''}" title="${esc(u.titulo)}">U${u.n} ${cls === 'rpin' ? '· repaso' : esc(u.titulo)}</span>`;
  // Fichas de un día: pendientes/estudiadas que caen ese día, tachadas las que se marcaron «a repasar» o quedaron sin marcar, y el repaso general.
  function chipsDia(f, d, tramos) {
    let h = '';
    f.unidades.slice().sort(porN).forEach(u => {
      if (u.dia === d) h += chipU(u, u.estado === 'ok' ? 'ok' : (u.rep ? 'rpin' : ''));
      u.hist.forEach(x => { if (x.dia === d && x.e !== 'ok') h += `<span class="fu-u rp" title="${esc(u.titulo)}">U${u.n} ${esc(u.titulo)}</span>`; });
    });
    tramos.filter(t => t.dia === d).forEach(t => { h += `<span class="fu-u gen">${esc(t.txt)}</span>`; });
    const vis = textoVisto(f, d); if (vis) h += `<span class="fu-u vis">${esc(vis)}</span>`;
    if (d === f.fecha) { const hr = horaDe(f); h += `<span class="fu-u fn">Final · ${esc(f.tipo.replace(/^Final\s*/, '').toLowerCase())}${hr ? ' ' + hr.hora : ''}</span>`; }
    return h;
  }
  // Días a dibujar en la lista: los del plan desde hoy, los que ya tienen actividad y el del final.
  function diasMostrar(f, tramos) {
    const set = new Set(diasU(f));
    f.unidades.forEach(u => { if (u.dia) set.add(u.dia); u.hist.forEach(x => set.add(x.dia)); });
    tramos.forEach(t => set.add(t.dia)); set.add(f.fecha);
    return Array.from(set).filter(d => d <= f.fecha).sort();
  }
  const ledsU = (h, t) => { let s = ''; const n = Math.min(t, 30); for (let i = 0; i < n; i++) s += '<i' + (i < Math.round(h * n / t) ? ' class="on"' : '') + '></i>'; return `<div class="led" aria-hidden="true">${s}</div>`; };
  function progU(f) { const t = f.unidades.length, h = f.unidades.filter(u => u.estado === 'ok').length, rp = f.unidades.filter(u => u.estado !== 'ok' && u.rep).length; return { t, h, rp }; }
  const progHtml = f => { const p = progU(f); return `<div class="fu-prog">${ledsU(p.h, p.t)}<span class="fu-prog-n">${p.h} de ${p.t} estudiadas${p.rp ? ' · ' + p.rp + ' a repasar' : ''}</span></div>`; };
  function avisoUHtml(f) {
    const a = _avisoU; if (!a || a.fid !== f.id) return '';
    return `<div class="fu-toast" role="status"><div><b>${esc(a.titulo)}</b>${a.detalle ? `<small>${esc(a.detalle)}</small>` : ''}</div><div class="fu-toast-b"><button type="button" class="btn btn-ghost btn-sm" data-fu-deshacer onclick="Finales.uDeshacer()">Deshacer</button><button type="button" class="fu-x" aria-label="Cerrar aviso" onclick="Finales.uCerrarAviso()">✕</button></div></div>`;
  }
  // Unidades de hoy: las que caen hoy y las que se marcaron hoy (aunque «a repasar» ya las haya movido).
  const unidadesHoy = f => (hayU(f) ? f.unidades.filter(u => esDeHoy(f, u) || u.hist.some(x => x.dia === hoy() && x.e !== 'sm')).sort(porN) : []);

  // Bloque de la card de Finales (Conocimiento): progreso, lo de hoy y el acceso al plan por unidades.
  function uCardHtml(f) {
    if (!hayU(f)) return '';
    const hoyU = f.unidades.filter(u => esDeHoy(f, u)).sort(porN);
    return `<div class="fu-card" data-fu-card="${f.id}">${progHtml(f)}
      ${hoyU.length ? `<div class="fu-today"><small>Hoy</small>${hoyU.map(u => chipU(u, u.estado === 'ok' ? 'ok' : '')).join('')}</div>` : ''}
      ${avisoUHtml(f)}
      <button class="btn btn-ghost btn-sm fu-open" onclick="Finales.uAbrir('${f.id}')">Plan por unidades</button></div>`;
  }
  // Pomodoro: «Hoy toca U1 U2» y, al terminar, la pregunta de cómo quedó cada una.
  function uPomoHtml(sid, preguntar) {
    const f = sid ? activos().find(x => hayU(x) && x.plan && subjectIdDe(x) === sid) : null; if (!f) return '';
    const us = unidadesHoy(f);
    if (!us.length) { const vis = textoVisto(f, hoy()); return vis ? `<div class="fu-today fu-pomo"><small>Hoy toca</small><span class="fu-u vis">${esc(vis)}</span></div>` : ''; }
    let h = `<div class="fu-today fu-pomo"><small>Hoy toca</small>${us.map(u => chipU(u, u.estado === 'ok' ? 'ok' : (esDeHoy(f, u) ? '' : 'rp'))).join('')}</div>`;
    if (preguntar) {
      h += us.filter(u => u.estado !== 'ok' && esDeHoy(f, u)).map(u => `<div class="fu-q" data-fu-q="${u.id}"><span>¿U${u.n} quedó estudiada o a repasar?</span><span class="fu-ch"><button type="button" class="ok" onclick="Finales.uMarcar('${f.id}','${u.id}','ok','pomo')">Estudiada</button><button type="button" onclick="Finales.uMarcar('${f.id}','${u.id}','rp','pomo')">A repasar</button></span></div>`).join('');
    }
    return h;
  }
  // Día de examen: las que quedaron «a repasar» (y cuántas nunca se llegaron a estudiar), para el último repaso.
  function uExamenHtml(f) {
    const pend = hayU(f) ? pendU(f).sort(porN) : [];
    if (!pend.length) return '';
    const rp = pend.filter(u => u.rep), sin = pend.length - rp.length;
    return `<div class="fu-today fu-examen"><small>Último repaso</small>${rp.map(u => `<span class="fu-u rpin" title="${esc(u.titulo)}">U${u.n}</span>`).join('')}${rp.length ? '<span class="fu-nota">quedaron a repasar</span>' : ''}${sin ? `<span class="fu-nota">${rp.length ? '· ' : ''}${sin} sin estudiar</span>` : ''}</div>`;
  }

  // ── Leer el PDF del programa (solo en el navegador; pdf.js se baja de cdnjs al abrir la ventana, no en el arranque) ──
  const PDFJS_V = '3.11.174', PDFJS_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/' + PDFJS_V + '/';
  let _pdfCarga = null, _extractor = null;
  function cargarPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (_pdfCarga) return _pdfCarga;
    _pdfCarga = new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = PDFJS_BASE + 'pdf.min.js';
      s.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'pdf.worker.min.js'; ok(window.pdfjsLib); } catch (e) { _pdfCarga = null; mal(e); } };
      s.onerror = () => { _pdfCarga = null; mal(new Error('sin conexión')); };
      document.head.appendChild(s);
    });
    return _pdfCarga;
  }
  // Devuelve { paginas, lineas:[texto por renglón] }. Reemplazable (setExtractor) para probar sin bajar la librería.
  async function extraerPdf(file, progreso) {
    if (_extractor) return _extractor(file, progreso);
    const lib = await cargarPdfJs();
    const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    const lineas = [];
    for (let p = 1; p <= doc.numPages; p++) {
      if (progreso) progreso(p, doc.numPages);
      const tc = await (await doc.getPage(p)).getTextContent();
      let y = null, cur = '';
      tc.items.forEach(it => {
        const yy = it.transform ? it.transform[5] : 0;
        if (y !== null && Math.abs(yy - y) > 2) { lineas.push(cur); cur = ''; }
        cur += it.str; y = yy;
        if (it.hasEOL) { lineas.push(cur); cur = ''; y = null; }
      });
      if (cur) lineas.push(cur);
    }
    return { paginas: doc.numPages, lineas };
  }
  const setExtractor = fn => { _extractor = fn || null; };

  // ── Texto → unidades: «Unidad N», «U N», «Bolilla/Tema/Módulo/Capítulo N», luego «1.» y «I.»; si no hay nada, un renglón = una unidad ──
  const RE_KW = /^\s*(?:unidad(?:es)?|unid\.?|bolilla|tema|m[oó]dulo|cap[ií]tulo|u)\s*(?:n[°ºo.]?\s*)?(\d{1,2}|[ivxl]{1,6})(?=[\s.:)\-–—]|$)\s*[.:)\-–—]*\s*(.*)$/i;
  const RE_NUM = /^\s*(\d{1,2})\s*[.)\-–—]\s*(\S.*)$/;
  const RE_ROM = /^\s*([IVXL]{1,6})\s*[.)\-–—:]\s*(\S.*)$/;
  const RE_NO_UNIDAD = /^(bibliograf|evaluaci|r[eé]gimen|objetivos|metodolog|carga horaria|contenidos? m[ií]nimos|criterios|modalidad|aprobaci)/i;
  function limpiarTitulo(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    const dot = t.search(/\.\s/); if (dot > 5) t = t.slice(0, dot);
    t = t.replace(/[.:;,\s\-–—]+$/, '');
    return t.length > 90 ? t.slice(0, 89).trimEnd() + '…' : t;
  }
  function parsearUnidades(lineas) {
    const L = (lineas || []).map(s => String(s).replace(/\s+/g, ' ').trim()).filter(s => s.length > 1);
    // Una sola coincidencia no alcanza para dar por buena una estrategia (un «U n…» suelto no anula la numeración ni los renglones);
    // solo un único «Unidad N» explícito vale como último recurso, antes de caer en «un renglón = una unidad».
    const hitsDe = re => { const hits = []; L.forEach((s, i) => { const m = re.exec(s); if (m) hits.push({ i, resto: (m[2] || '').trim() }); }); return hits; };
    const cand = [RE_KW, RE_NUM, RE_ROM].map(hitsDe);
    const elegida = cand.find(h => h.length >= 2) || (cand[0].length === 1 && /^\s*(unidad|bolilla|tema|m[oó]dulo|cap[ií]tulo|unid)/i.test(L[cand[0][0].i]) ? cand[0] : null);
    {
      const hits = elegida;
      if (hits) {
        const marca = new Set(hits.map(h => h.i)), usada = new Set();
        const us = hits.map(h => {
          let t = h.resto;
          if (!t && L[h.i + 1] && !marca.has(h.i + 1)) { t = L[h.i + 1]; usada.add(h.i + 1); }
          t = limpiarTitulo(t) || 'Sin título';
          return { i: h.i, titulo: t, borrada: RE_NO_UNIDAD.test(t) };
        });
        // Los renglones de «Bibliografía», «Evaluación»… entre unidades se ofrecen ya borrados (se pueden recuperar).
        L.forEach((s, i) => { if (!marca.has(i) && !usada.has(i) && RE_NO_UNIDAD.test(s)) us.push({ i, titulo: limpiarTitulo(s), borrada: true }); });
        return us.sort((a, c) => a.i - c.i).map(x => ({ titulo: x.titulo, borrada: x.borrada }));
      }
    }
    return L.map(s => { const t = limpiarTitulo(s); return { titulo: t, borrada: RE_NO_UNIDAD.test(t) }; }).filter(x => x.titulo);
  }
  const uid8 = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ── Ventana: carga del PDF → revisión → plan ──
  function uAbrir(fid) {
    const f = ensureF().find(x => x.id === fid); if (!f) return;
    if (!f.plan) { notify('Armá primero el plan de estudio del final (días y horas)'); planAbrir(fid); return; }
    let ov = document.getElementById('modal-unidades');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'modal-overlay'; ov.id = 'modal-unidades';
      ov.addEventListener('click', e => { if (e.target === ov) uCerrar(); });
      document.body.appendChild(ov);
    }
    _u = { fid, vista: hayU(f) ? 'plan' : 'carga', borrador: [], msg: '', leyendo: null, nombre: '' };
    uRender(); ov.classList.add('open');
  }
  function uCerrar() { document.getElementById('modal-unidades')?.classList.remove('open'); _u = null; }
  const uFinal = () => (_u ? ensureF().find(x => x.id === _u.fid) || null : null);
  function uCambiarPrograma() { if (_u) { _u.vista = 'carga'; _u.msg = ''; uRender(); } }
  function uVolver() { const f = uFinal(); if (!_u || !f) return; _u.vista = hayU(f) ? 'plan' : 'carga'; _u.msg = ''; uRender(); }
  async function uArchivo(input) {
    const file = input && input.files && input.files[0]; if (!file || !_u) return;
    const mio = _u;
    mio.nombre = file.name; mio.msg = ''; mio.leyendo = { p: 0, t: 0 }; uRender();
    try {
      const r = await extraerPdf(file, (p, t) => { if (_u === mio) { mio.leyendo = { p, t }; uRender(); } });
      if (_u !== mio) return;
      mio.leyendo = null;
      const lineas = (r && r.lineas) || [];
      if (lineas.join('').replace(/\s/g, '').length < 40) { mio.msg = 'sin-texto'; mio.vista = 'carga'; uRender(); return; }
      mio.borrador = parsearUnidades(lineas); mio.vista = 'revision'; uRender();
    } catch (e) {
      if (_u !== mio) return;
      mio.leyendo = null; mio.vista = 'carga'; mio.msg = 'error'; mio.err = (e && e.message) || String(e); uRender();
    }
  }
  function uAMano() { if (!_u) return; _u.borrador = []; _u.vista = 'revision'; _u.msg = ''; uRender(); }
  const uCuenta = n => n + ' ' + (n === 1 ? 'unidad' : 'unidades');
  function uEditar(i, v) {
    if (!_u || !_u.borrador[i]) return;
    _u.borrador[i].titulo = v;
    const n = _u.borrador.filter(x => !x.borrada && x.titulo.trim()).length, b = document.getElementById('u8-confirmar'), t = document.getElementById('u8-rev-n');
    if (b) { b.disabled = !n; b.textContent = 'Repartir ' + uCuenta(n); }
    if (t) t.textContent = uCuenta(n) + (n === 1 ? ' encontrada' : ' encontradas');
  }
  function uBorrarFila(i) { if (_u && _u.borrador[i]) { _u.borrador[i].borrada = !_u.borrador[i].borrada; uRender(); } }
  function uUnir(i) {
    if (!_u) return;
    const b = _u.borrador; let j = i + 1; while (j < b.length && b[j].borrada) j++;
    if (!b[i] || j >= b.length) return;
    b[i].titulo = [b[i].titulo.trim(), b[j].titulo.trim()].filter(Boolean).join(' · ');
    b.splice(j, 1); uRender();
  }
  function uAgregar() { if (!_u) return; _u.borrador.push({ titulo: '', borrada: false }); uRender(); const els = document.querySelectorAll('#modal-unidades .fu-rv-t'); if (els.length) els[els.length - 1].focus(); }
  function uConfirmar() {
    const f = uFinal(); if (!_u || !f) return;
    const nuevas = _u.borrador.filter(x => !x.borrada && x.titulo.trim());
    if (!nuevas.length) { notify('Agregá al menos una unidad'); return; }
    const fid = f.id;
    const aplicar = () => {
      // El cartel no frena la página: S pudo reemplazarse con el otro equipo, se busca de nuevo al aceptar (unidades-cartel-final-de-ahora).
      const f = ensureF().find(x => x.id === fid);
      if (!f || !f.plan) { notify(f ? 'El plan de estudio de este final se borró en el otro equipo' : 'Este final se borró en el otro equipo'); uCerrar(); return; }
      f.unidades = nuevas.map((x, i) => ({ id: uid8() + i, n: i + 1, titulo: limpiarTitulo(x.titulo) || x.titulo.trim(), estado: 'pend', dia: null, rep: false, hist: [] }));
      const a = repartirUnidades(f);
      _avisoU = null; if (_u) { _u.vista = 'plan'; _u.msg = ''; }
      uRefrescar(f);
      notify(a || '📚 ' + f.unidades.length + ' unidades repartidas en tu plan de estudio');
    };
    if (hayU(f) && f.unidades.some(u => u.estado === 'ok')) confirmar({ titulo: 'Reemplazar el programa', texto: 'Se pierde lo que ya marcaste como estudiado. ¿Reemplazar las unidades?', okTxt: 'Reemplazar', peligro: true, alOk: aplicar });
    else aplicar();
  }
  function uBorrarTodo() {
    const fid = uFinal()?.id; if (!fid) return;
    confirmar({ titulo: 'Quitar el programa', texto: 'Se borran las unidades de este final. El plan de estudio por horas queda como está.', okTxt: 'Quitar', peligro: true, alOk: () => {
      const f = ensureF().find(x => x.id === fid);   // el de ahora, no el de cuando se abrió el cartel (quitar-programa-final-de-ahora)
      if (!f) { notify('Este final se borró en el otro equipo'); uCerrar(); return; }
      delete f.unidades; _avisoU = null; uBloques(f, true); if (_u) _u.vista = 'carga'; saveState(); refrescarPlanner(); renderPrincipal(); uRender();
    } });
  }
  function uEditarPlan() { const id = _u && _u.fid; uCerrar(); if (id) planAbrir(id); }

  function uRender() {
    const ov = document.getElementById('modal-unidades'); if (!ov || !_u) return;
    const f = uFinal(); if (!f || !f.plan) { uCerrar(); return; }   // el otro equipo pudo borrar el final o su plan (programa-sin-plan-se-cierra)
    const cuerpo = _u.vista === 'carga' ? uCargaHtml(f) : _u.vista === 'revision' ? uRevisionHtml(f) : uPlanVistaHtml(f);
    const foco = document.activeElement && document.activeElement.id;
    ov.innerHTML = `<div class="modal fu-modal"><div class="modal-handle"></div>${cuerpo}</div>`;
    if (foco && foco !== 'u8-file') document.getElementById(foco)?.focus();
  }
  function uCargaHtml(f) {
    const m = _u.msg;
    return `<div class="modal-title">Programa · ${esc(f.materia)}</div>
      <p class="fu-sub">Subí el PDF del programa de la materia. Se lee en este dispositivo y no se sube a ningún lado. La app separa las unidades y vos las revisás antes de repartirlas.</p>
      <div class="fu-drop">
        ${_u.leyendo ? `<div class="fu-file"><b>PDF</b><div><span>${esc(_u.nombre)}</span><small>${_u.leyendo.t ? 'Leyendo · página ' + _u.leyendo.p + ' de ' + _u.leyendo.t : 'Preparando la lectura…'}</small></div></div>
          <div class="fu-read"><i style="width:${_u.leyendo.t ? Math.round(_u.leyendo.p / _u.leyendo.t * 100) : 5}%"></i></div>`
        : `<label class="btn btn-primary fu-pick" for="u8-file">Elegir el PDF del programa</label>
          <input type="file" id="u8-file" class="fu-file-inp" accept="application/pdf,.pdf" onchange="Finales.uArchivo(this)">`}
      </div>
      ${m === 'sin-texto' ? `<div class="fu-warn" role="alert" id="u8-aviso"><b>Este PDF no tiene texto que se pueda leer</b><small>Parece una foto escaneada y la app no puede leerla sin un servicio pago. Cargá las unidades a mano.</small><button type="button" class="btn btn-ghost btn-sm" onclick="Finales.uAMano()">Cargar a mano</button></div>` : ''}
      ${m === 'error' ? `<div class="fu-warn" role="alert" id="u8-aviso"><b>No se pudo leer el PDF</b><small>${esc(_u.err || 'Error desconocido')}. Revisá la conexión (la primera vez se baja el lector) o cargá las unidades a mano.</small><button type="button" class="btn btn-ghost btn-sm" onclick="Finales.uAMano()">Cargar a mano</button></div>` : ''}
      <div class="fu-warn fu-warn-i"><b>Si el PDF es una foto escaneada</b><small>No tiene texto adentro y no se puede leer: la app te lo dice y podés cargar las unidades a mano.</small></div>
      <div class="modal-actions" style="flex-wrap:wrap"><button class="btn btn-ghost" onclick="Finales.uCerrar()">Cerrar</button>${hayU(f) ? `<button class="btn btn-ghost" onclick="Finales.uVolver()">Volver al plan</button>` : `<button class="btn btn-ghost" onclick="Finales.uAMano()">Cargar a mano</button>`}</div>`;
  }
  function uRevisionHtml(f) {
    const b = _u.borrador; let k = 0;
    const filas = b.map((x, i) => {
      if (!x.borrada) k++;
      return `<div class="fu-rv ${x.borrada ? 'borrada' : ''}" data-i="${i}"><span class="fu-rv-n">${x.borrada ? '—' : 'U' + k}</span><input class="fu-rv-t" type="text" value="${esc(x.titulo)}" placeholder="Nombre de la unidad" aria-label="Nombre de la unidad ${k}" ${x.borrada ? 'disabled' : ''} oninput="Finales.uEditar(${i},this.value)">
        ${x.borrada ? `<em>borrada</em>` : `<button type="button" class="fu-ib" title="Unir con la de abajo" aria-label="Unir con la de abajo" onclick="Finales.uUnir(${i})">⤓</button>`}<button type="button" class="fu-ib" title="${x.borrada ? 'Recuperar' : 'Borrar'}" aria-label="${x.borrada ? 'Recuperar' : 'Borrar'}" onclick="Finales.uBorrarFila(${i})">${x.borrada ? '↺' : '✕'}</button></div>`;
    }).join('');
    const n = b.filter(x => !x.borrada && x.titulo.trim()).length;
    return `<div class="modal-title"><span id="u8-rev-n">${uCuenta(n)} ${n === 1 ? 'encontrada' : 'encontradas'}</span> <span class="fu-rev">revisá</span></div>
      <div class="fu-rvs">${filas || '<div class="fu-vacio">No hay unidades todavía. Agregalas con el botón de abajo.</div>'}</div>
      <p class="fu-sub">Tocá un nombre para corregirlo · ⤓ une con la de abajo · ✕ borra</p>
      <button type="button" class="btn btn-ghost btn-sm" id="u8-agregar" onclick="Finales.uAgregar()">+ Agregar unidad</button>
      <div class="modal-actions" style="flex-wrap:wrap"><button class="btn btn-ghost" onclick="Finales.uVolver()">Atrás</button><button class="btn btn-primary" id="u8-confirmar" ${n ? '' : 'disabled'} onclick="Finales.uConfirmar()">Repartir ${uCuenta(n)}</button></div>`;
  }
  function uMarcarHtml(f) {
    const us = unidadesHoy(f); if (!us.length) return '';
    return `<div class="fu-mark" id="u8-hoy"><div class="fu-sec">Hoy · ${esc(f.materia)} <em>${esc(f.plan.hora)}</em></div>${us.map(u => {
      const ok = u.estado === 'ok', rp = !ok && !esDeHoy(f, u), marcada = ok || rp;
      return `<div class="fu-mk" data-u="${u.id}"><div><b>U${u.n} · ${esc(u.titulo)}</b><small>${u.rep || rp ? 'a repasar' : 'nueva'}</small></div><div class="fu-ch"><button type="button" class="${ok ? 'on ok' : ''}" ${marcada ? 'disabled' : ''} onclick="Finales.uMarcar('${f.id}','${u.id}','ok')">Estudiada</button><button type="button" class="${rp ? 'on rp' : ''}" ${marcada ? 'disabled' : ''} onclick="Finales.uMarcar('${f.id}','${u.id}','rp')">A repasar</button></div></div>`;
    }).join('')}<p class="fu-sub">«Estudiada» la saca del plan. «A repasar» la manda a otro día.</p></div>`;
  }
  function uPlanVistaHtml(f) {
    const tramos = repasoTramos(f), dias = diasMostrar(f, tramos), h = hoy(), pa = partU(f), rd = repasoDe(f);
    const lista = dias.map(d => {
      const c = chipsDia(f, d, tramos), cls = (d === h ? 'hoy' : '') + (tramos.some(t => t.dia === d) ? ' rg' : '') + (d === f.fecha ? ' fin' : '') + (d < h ? ' past' : '');
      return `<div class="fu-d ${cls}" data-dia="${d}"><div class="fu-dl">${d === h ? '<span class="fu-ahora">Hoy</span>' : `<small>${DIAS_CORTO[dow(d)]}</small>`}<b>${d === h ? DIAS_CORTO[dow(d)] + ' ' : ''}${+d.slice(8, 10)}</b></div><div class="fu-us">${c || '<span class="fu-vacio">—</span>'}</div></div>`;
    }).join('');
    // Calendario (compu): semanas de lunes a domingo, desde el primer día mostrado hasta la semana del final.
    const ini = dias[0] || h, lun = addDias(ini, -((dow(ini) + 6) % 7));
    let celdas = '';
    for (let d = lun, n = 0; n < 200; d = addDias(d, 1), n++) {
      if (d > f.fecha && dow(d) === 1) break;
      const c = chipsDia(f, d, tramos), delPlan = d >= h && d <= f.fecha && f.plan.dias.includes(dow(d));
      const cls = (d === h ? 'hoy ' : '') + (d < h ? 'past ' : '') + (tramos.some(t => t.dia === d) ? 'rg ' : '') + (d === f.fecha ? 'fin ' : '') + (!c && !delPlan ? 'off' : '');
      celdas += `<div class="fu-c ${cls}" data-dia="${d}"><b>${+d.slice(8, 10)}${d === h ? ' <span class="fu-ahora">Hoy</span>' : ''}</b>${c}</div>`;
    }
    const nd = diasRest(f.fecha);
    return `<div class="modal-title">◆ ${esc(f.materia)} · final ${DIAS_CORTO[dow(f.fecha)]} ${fmtF(f.fecha)} <em class="fu-dd">${nd <= 0 ? 'hoy' : nd + (nd === 1 ? ' día' : ' días')}</em></div>
      <div class="fu-cfg"><span>Días</span><span class="fu-dw">${DIAS_PLAN.map(([l, n]) => `<i class="${f.plan.dias.includes(n) ? 'on' : ''}">${l}</i>`).join('')}</span></div>
      <div class="fu-cfg"><span>Repaso general</span><span class="fu-step"><button type="button" id="u8-rep-menos" aria-label="Un día de repaso menos" ${rd <= 0 ? 'disabled' : ''} onclick="Finales.uRepaso('${f.id}',-1)">−</button><b id="u8-rep-n" aria-live="polite">${pa.repaso.length}</b><small>${pa.repaso.length === 1 ? 'día' : 'días'}</small><button type="button" id="u8-rep-mas" aria-label="Un día de repaso más" ${rd >= pa.maxRepaso ? 'disabled' : ''} onclick="Finales.uRepaso('${f.id}',1)">+</button></span></div>
      ${progHtml(f)}${avisoUHtml(f)}${uMarcarHtml(f)}
      <div class="fu-list fu-days" id="u8-lista">${lista}</div>
      <div class="fu-calw" id="u8-cal"><div class="fu-cal">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(x => `<span class="fu-wh">${x}</span>`).join('')}${celdas}</div></div>
      <div class="fu-leg"><span><i class="l1"></i>unidad nueva</span><span><i class="l2"></i>a repasar</span><span><i class="l3"></i>estudiada</span><span><i class="l4"></i>repaso general</span></div>
      <div class="modal-actions" style="flex-wrap:wrap"><button class="btn btn-ghost" onclick="Finales.uCerrar()">Cerrar</button><button class="btn btn-ghost" onclick="Finales.uEditarPlan()">Días y horas</button><button class="btn btn-ghost" onclick="Finales.uCambiarPrograma()">Cambiar programa</button><button class="btn btn-ghost" onclick="Finales.uBorrarTodo()">Quitar programa</button></div>`;
  }

  // ══════════ Plan de Materias ↔ Finales ══════════
  // Fila de S.lawPlan: { id, subject, target (texto libre), comision?, tipo?, finalOff? }. Una fila con día+mes+año
  // (_lawTargetISO, abogacia.js) tiene un final activo vinculado por f.lawPlanId. Borrar ese final deja finalOff=true
  // en la fila para no recrearlo; cambiar la fecha de la fila borra la marca (lo hace abogacia.js al guardar).
  const filasPlan = () => (typeof S !== 'undefined' && Array.isArray(S.lawPlan) ? S.lawPlan : []);
  const filaDe = f => (f && f.lawPlanId ? filasPlan().find(r => r.id === f.lawPlanId) || null : null);
  const mismaMateria = (f, r, sid) => (sid ? subjectIdDe(f) === sid : norm(f.materia) === norm(r.subject));
  const rerender = () => { if (typeof renderLawPlan === 'function') renderLawPlan(true); };

  // Comisión de la fila vinculada a un final ('' si no tiene).
  function comisionDe(f) { const r = filaDe(f); return r && r.comision ? r.comision : ''; }
  const comisionTxt = c => (c ? (c === 'Unificada' ? 'Unificada' : 'Com. ' + c) : '');

  // Final activo vinculado a una fila del plan (null si no hay).
  const activoDeFila = rowId => ensureF().find(x => x.lawPlanId === rowId && !x.done) || null;
  // Finales activos sin fila en el plan (cargados a mano antes del Plan de materias, o cuya fila se borró): la tabla del
  // plan los muestra como filas extra para que sigan accesibles.
  const sueltos = () => activos().filter(f => !filaDe(f));
  // "Editar" un final suelto: se le crea su fila en el plan (misma materia, fecha y tipo) y se abre el modal normal de esa fila.
  function editarSuelto(id) {
    const f = ensureF().find(x => x.id === id); if (!f || f.done) return;
    let fila = filaDe(f);
    if (!fila) {
      const c = { fechaTipo: 'exacta', fecha: f.fecha };   // campos de fecha del plan (abogacia.js); target se deriva
      const sid = subjectIdDe(f), mat = sid && materiaDe(sid);
      const target = typeof _lawTargetDeCampos === 'function' ? _lawTargetDeCampos(c) : 'Sin fecha';
      // ¿La materia ya tiene fila en el plan? Se usa esa (por subjectId; por nombre solo si el final no está enlazado): no se duplica.
      const existente = filasPlan().find(r => (sid ? filaSid(r) === sid : norm(r.subject) === norm(f.materia)));
      if (existente && activoDeFila(existente.id)) {
        notify('Esa materia ya tiene su fila en el plan: editala desde ahí');
        if (typeof openEditLawPlan === 'function') openEditLawPlan(existente.id);
        return;
      }
      if (existente) {
        // Sin final activo propio: la fila adopta este final y toma su fecha y tipo (el final es lo que se está editando).
        ['fechaTipo', 'fecha', 'mes', 'hora', 'durMin', 'sem', 'anio'].forEach(k => delete existente[k]);
        Object.assign(existente, c, { target });
        if (TIPOS.includes(f.tipo)) existente.tipo = f.tipo;
        if (sid && !existente.subjectId) existente.subjectId = sid;
        delete existente.finalOff;
        fila = existente;
      } else {
        fila = { id: uid(), subject: mat ? mat.name : f.materia, ...(mat ? { subjectId: sid } : {}), ...c, target };
        if (TIPOS.includes(f.tipo)) fila.tipo = f.tipo;
        filasPlan().push(fila);
      }
      f.lawPlanId = fila.id;
      saveState();
      rerender();
    }
    if (typeof openEditLawPlan === 'function') openEditLawPlan(fila.id);
  }

  // Para la fila del plan: null si su final vinculado no está rendido; si lo está, { nota } (nota de la carrera o null).
  function estadoFila(rowId) {
    const vs = ensureF().filter(x => x.lawPlanId === rowId);
    if (!vs.length || vs.some(x => !x.done)) return null;   // con un final activo la fila no figura rendida
    const f = vs.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    const sid = subjectIdDe(f);
    let nota = null;
    ((S.lawProgress && S.lawProgress.years) || []).forEach(y => (y.subjects || []).forEach(s => {
      if (s.id === sid && s.done && s.grade != null && s.grade !== '') nota = s.grade;
    }));
    return { nota };
  }

  // Lleva la fila `r` a Finales. `guardado` = la acaba de guardar el usuario (actualiza el final ya vinculado);
  // `fechaNueva` = además cambió su fecha (adopta un final suelto de la misma materia aunque tenga otra fecha).
  // Devuelve true si tocó algo (el que llama guarda).
  function sincronizarFila(r, guardado, fechaNueva) {
    const arr = ensureF();
    // Final vinculado ACTIVO; si no hay, el último cerrado (rendido / sin nota): ese ya no bloquea a la fila.
    const vincs = arr.filter(x => x.lawPlanId === r.id);
    const vinc = vincs.find(x => !x.done) || null;
    const cerrado = vinc ? null : vincs.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))[0] || null;
    // Cambiar la materia de la fila vinculada cambia la materia del final (aunque la fila no tenga fecha completa).
    const cambioMateria = !!(vinc && guardado && !vinc.done && propagarMateria(r, vinc));
    const iso = typeof _lawTargetISO === 'function' ? _lawTargetISO(r.target) : null;
    if (!iso) return cambioMateria;   // sin día, mes y año no se crea nada (y un final ya vinculado se deja como está)
    const mover = (f) => {
      const movio = f.fecha !== iso;
      if (!movio && (!r.tipo || f.tipo === r.tipo)) return false;
      f.fecha = iso; if (r.tipo) f.tipo = r.tipo;
      if (movio && f.plan) reacomodar(f.id);
      return true;
    };
    if (vinc) { const movio = guardado && !vinc.done ? mover(vinc) : false; return movio || cambioMateria; }
    // Final vinculado ya cerrado: la fila lo da por rendido hasta que se le cargue una fecha nueva (y la materia siga sin aprobar).
    if (cerrado && (!fechaNueva || cerrado.aprobo)) return false;
    if (r.finalOff) return false;
    const sid = filaSid(r);
    const mat = sid && plan().find(x => x.id === sid);
    if (mat && mat.done) return false;   // materia ya aprobada en la carrera
    // La fila toma su final nuevo: el cerrado queda en el historial sin vínculo (si no, la fila seguiría diciendo «Rendida»).
    const soltarCerrado = () => { if (cerrado) delete cerrado.lawPlanId; };
    // Un suelto vencido y sin cerrar no se adopta (ni bloquea): sigue aparte para que lo cierren.
    const suelto = arr.find(x => !x.done && !x.lawPlanId && mismaMateria(x, r, sid) && (x.fecha === iso || diasRest(x.fecha) >= 0));
    if (suelto) {
      if (suelto.fecha === iso) { suelto.lawPlanId = r.id; soltarCerrado(); return true; }
      if (!fechaNueva) return false;   // al iniciar no se pisa un final cargado a mano con otra fecha
      suelto.lawPlanId = r.id; soltarCerrado(); mover(suelto);
      return true;
    }
    if (iso < hoy()) return false;
    soltarCerrado();
    // id fijo por fila y fecha: si dos dispositivos lo crean a la vez, es el mismo final y no se duplica
    // (si ya hay otro con ese id —uno viejo cerrado de esa misma fecha— se numera de forma determinística).
    let nid = 'lp_' + r.id + '_' + iso;
    for (let n = 2; arr.some(x => x.id === nid); n++) nid = 'lp_' + r.id + '_' + iso + '_' + n;
    arr.push({ id: nid, materia: mat ? mat.name : r.subject, subjectId: sid, fecha: iso, tipo: r.tipo || TIPOS[0], done: false, doneEl: null, lawPlanId: r.id });
    return true;
  }
  // Al iniciar / cada vez que se dibuja el Plan de Materias: crea los finales que falten. Idempotente.
  function sincronizarDesdePlan() {
    let cambio = false;
    filasPlan().forEach(r => { if (sincronizarFila(r, false, false)) cambio = true; });
    if (cambio) { saveState(); renderPrincipal(); renderList(); }
    return cambio;
  }
  // Tras guardar una fila en el modal del plan (el que llama guarda y redibuja el plan).
  function alGuardarFila(rowId, fechaNueva) {
    const r = filasPlan().find(x => x.id === rowId);
    if (r && sincronizarFila(r, true, !!fechaNueva)) { renderPrincipal(); renderList(); }
  }

  // ══════════ Apartado en la sección principal ══════════
  // Bloque de conteo (número-héroe de días o badge VENCIDO) según urgencia.
  function conteo(d) {
    if (d < 0) return { urgent: true, html: `<span class="fin-venc-badge">VENCIDO</span>` };
    const isUrgent = d <= 3;
    const cd = d === 0 || d <= 3 ? 'var(--danger)' : d <= 7 ? 'var(--warn)' : 'var(--ts, #8BA5C0)';
    const glow = isUrgent ? 'rgba(255,51,88,.5)' : d <= 7 ? 'rgba(245,166,35,.4)' : 'transparent';
    const num = d === 0 ? 'HOY' : d;
    const lbl = d === 0 ? '' : `<div class="fin-count-lbl">${d === 1 ? 'día' : 'días'}</div>`;
    return { urgent: isUrgent || d === 0, html: `<div class="fin-count-num" style="--cd:${cd};--cd-glow:${glow}">${num}</div>${lbl}` };
  }

  // Horas estudiadas de la materia del final en el mes calendario en curso ('' si el final no está ligado a una materia del plan).
  function estudioMesHtml(f) {
    const sid = subjectIdDe(f);
    if (!sid || !window.Pomodoro) return '';
    const h = hoy();
    return `<div class="fin-item-estudio">${fmtHoras(Pomodoro.horasPorMateria(sid, h.slice(0, 7) + '-01', h))} h estudiadas este mes</div>`;
  }

  // Pestaña "Preparación de finales" de la Sesión de estudio (secciones-fab.js crea #ov-prep-finales): finales activos + su plan.
  function renderPrep() {
    const el = document.getElementById('ov-prep-finales'); if (!el) return;
    const list = activos();
    if (!list.length) { el.innerHTML = '<div class="empty-state" style="padding:12px 0">No tenés finales cargados. Cargá la fecha en el Plan de materias.</div>'; return; }
    el.innerHTML = '<div class="fin-list">' + list.map(f => {
      const c = conteo(diasRest(f.fecha));
      return `<div class="fin-item ${c.urgent ? 'urgent' : ''}">
        <div class="fin-item-main">
          <div class="fin-item-name">${esc(f.materia)}</div>
          <div class="fin-item-meta"><span class="fin-tipo-badge">${esc(f.tipo)}</span><span>${fmtF(f.fecha)}</span>${comisionDe(f) ? `<span>${esc(comisionTxt(comisionDe(f)))}</span>` : ''}</div>
          ${estudioMesHtml(f)}
          ${planHtml(f)}
        </div>
        <div class="fin-count">${c.html}</div>
      </div>`;
    }).join('') + '</div>';
  }

  function renderPrincipal() {
    uRevisarPasadas();
    renderPrep(); renderExamen();
    const el = document.getElementById('finales-wrap-conocimiento'); if (!el) return;
    // Primero los 3 no rendidos NO vencidos más cercanos (el resto está en "Ir a Finales / Plan de materias");
    // debajo, TODOS los vencidos sin rendir, a la vista. Las horas estudiadas viven en la Sesión de estudio.
    const todos = activos();
    const proximos = todos.filter(f => diasRest(f.fecha) >= 0).slice(0, 3);
    const vencidos = todos.filter(f => diasRest(f.fecha) < 0);
    let idx = 0;
    const fila = f => {
      const c = conteo(diasRest(f.fecha));
      return `<div class="fin-item ${c.urgent ? "urgent" : ""}" style="animation-delay:${idx++ * 60}ms">
          <div class="fin-item-main">
            <div class="fin-item-name">${esc(f.materia)}</div>
            <div class="fin-item-meta"><span class="fin-tipo-badge">${esc(f.tipo)}</span><span>${fmtF(f.fecha)}</span>${comisionDe(f) ? `<span>${esc(comisionTxt(comisionDe(f)))}</span>` : ""}</div>
            ${uCardHtml(f)}
          </div>
          <div class="fin-count">${c.html}</div>
          <input type="checkbox" class="fin-check" onclick="Finales.done('${f.id}');this.checked=false" title="Marcar como rendido" aria-label="Marcar ${esc(f.materia)} como rendido">
        </div>`;
    };
    let rows = proximos.length
      ? '<div class="fin-list fin-next">' + proximos.map(fila).join("") + "</div>"
      : `<div class="empty-state" style="padding:12px 0">Sin finales próximos. ${vencidos.length ? "" : "Cargalos en el Plan de materias."}</div>`;
    if (vencidos.length) rows += `<div class="rnotif-group is-overdue">Vencidos · ${vencidos.length}</div><div class="fin-list fin-over">` + vencidos.map(fila).join("") + "</div>";
    el.innerHTML = `<div class="card"><div class="card-title">🎓 Finales <span style="font-size:var(--fs-12-5);font-weight:400;color:var(--tt)">días restantes</span><button class="btn btn-ghost btn-sm" id="fin-ir-plan" onclick="Finales.open('plan')">Ir a Finales / Plan de materias</button></div>${rows}</div>`;
  }

  // ══════════ Día de examen (J6) — tanda 7 (la card «Próximo final» J3 se sacó a pedido del usuario) ══════════
  // J6: el día del final (getActiveDate) la card toma la cabecera de Conocimiento: hora de salida, qué llevar y «¿Cómo te fue?».
  // Lee: S.sgc.finales (+ f.lawPlanId → hora en S.lawPlan vía CMDeadlines.finalHora).
  // Escribe: f.llevar (casillas de «qué llevar», por final).
  // La nota y el cierre van por el camino de siempre (registrarNota / desaprobar → cerrar); no hay campo nuevo para eso.
  const T7_SALIDA_MIN = 60;               // «Salí a las»: margen fijo de 1 h antes del examen (no hay dato de traslado)
  const T7_LLEVAR = [['dni', 'DNI'], ['libreta', 'Libreta universitaria'], ['lapicera', 'Lapicera de repuesto'], ['material', 'Código o material permitido'], ['agua', 'Agua y algo para comer']];
  let _t7Rendi = null;   // id del final que se marcó «Ya rendí» a mano (sin hora cargada no hay otra forma de saberlo)
  const p2 = n => String(n).padStart(2, '0');
  const minDe = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
  const hhmm = m => p2(Math.floor(m / 60)) + ':' + p2(m % 60);
  const ahoraMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const horaDe = f => (window.CMDeadlines && CMDeadlines.finalHora ? CMDeadlines.finalHora(S, f) : null);
  const msFinal = (f, hr) => new Date(f.fecha + 'T' + hr.hora + ':00').getTime();

  const partesMs = ms => { let s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); return { d, h, m, s: s - m * 60 }; };

  // ── J6: día de examen ──
  function renderExamen() {
    const el = document.getElementById('t7-examen'), tab = document.getElementById('tab-conocimiento');
    if (!el) return;
    const f = activos().find(x => x.fecha === hoy());
    if (tab) tab.classList.toggle('t7-dia-examen', !!f);
    if (!f) { el.innerHTML = ''; el.hidden = true; _t7Rendi = null; return; }
    el.hidden = false;
    const hr = horaDe(f), ini = hr ? minDe(hr.hora) : null, fin = hr ? ini + hr.durMin : null;
    const despues = _t7Rendi === f.id || (fin != null && ahoraMin() >= fin);
    const com = comisionDe(f), tipo = esc(f.tipo);
    let cuerpo;
    if (!despues) {
      let der = '';
      if (hr) {
        const ms = msFinal(f, hr) - Date.now();
        const sal = ini - T7_SALIDA_MIN, pasada = ahoraMin() >= sal;
        der = ms > 0
          ? `<div class="t7-xcd" data-t7-ms="${msFinal(f, hr)}"><span class="big t7-xbig"><b class="t7-h">${Math.floor(partesMs(ms).h + partesMs(ms).d * 24)}</b><small>h</small><b class="t7-m">${p2(partesMs(ms).m)}</b><small>min</small></span><div class="${pasada ? 't7-tarde' : ''}">Salí a las <b>${hhmm(sal)}</b> · margen de 1 h</div></div>`
          : `<div class="t7-xcd"><div class="t7-tarde"><b>Ya empezó</b></div></div>`;
      } else der = `<div class="t7-xcd"><div>Sin hora cargada</div></div>`;
      const marc = new Set(Array.isArray(f.llevar) ? f.llevar : []);
      const llevo = T7_LLEVAR.filter(([k]) => marc.has(k)).length;
      cuerpo = `<div class="t7-xrow"><div><div class="t7-xmat">${esc(f.materia)}</div><div class="t7-xmeta">${hr ? hr.hora : 'Sin hora cargada'}${com ? ' · ' + esc(comisionTxt(com)) : ''}</div></div>${der}</div>
        ${uExamenHtml(f)}
        <div class="t7-xll"><span class="t7-xllt">Qué llevar · ${llevo} de ${T7_LLEVAR.length}</span>
        <div class="t7-xck">${T7_LLEVAR.map(([k, n]) => `<label>${esc(n)}<input type="checkbox" class="t7-ck" ${marc.has(k) ? 'checked' : ''} onchange="Finales.t7Llevar('${f.id}','${k}',this.checked)"></label>`).join('')}</div></div>
        <div class="t7-xpie"><button class="btn btn-ghost btn-sm" onclick="Finales.t7Rendi('${f.id}',true)">Ya rendí</button></div>`;
    } else {
      cuerpo = `<div class="t7-xq">¿Cómo te fue en ${esc(f.materia)}?</div>
        <div class="t7-xopts">
          <select class="inp t7-nota-sel" id="t7-nota" aria-label="Nota"><option value="">Nota</option>${[4, 5, 6, 7, 8, 9, 10].map(n => `<option value="${n}">${n}</option>`).join('')}</select>
          <button class="btn btn-primary btn-sm" onclick="Finales.t7Aprobe('${f.id}')">Aprobé</button>
          <button class="btn btn-ghost btn-sm" onclick="Finales.rendirSinAprobar('${f.id}')">Desaprobé / no rendí</button>
          ${_t7Rendi === f.id ? `<button class="btn btn-ghost btn-sm" onclick="Finales.t7Rendi('${f.id}',false)">Todavía no rendí</button>` : ''}
        </div>
        <div class="t7-xnota">Se guarda en tu plan de materias y el final pasa al historial.</div>`;
    }
    el.innerHTML = `<div class="t7-xhero"><div class="t7-xey"><span class="t7-dot"></span>Hoy rindés · ${tipo}</div>${cuerpo}</div>`;
  }
  function t7Llevar(fid, k, marcada) {
    const f = ensureF().find(x => x.id === fid); if (!f || !T7_LLEVAR.some(x => x[0] === k)) return;
    const a = Array.isArray(f.llevar) ? f.llevar : [];
    // La casilla deja lo que muestra: si la pantalla estaba atrás, alternar deshacía lo del otro equipo. llevar-como-la-casilla
    const on = typeof marcada === 'boolean' ? marcada : !a.includes(k);
    f.llevar = on ? (a.includes(k) ? a : a.concat(k)) : a.filter(x => x !== k);
    saveState(); renderExamen();
  }
  function t7Rendi(fid, on) { _t7Rendi = on ? fid : null; renderExamen(); }
  function t7Aprobe(fid) {
    const v = document.getElementById('t7-nota')?.value || '';
    if (!v) { notify('Elegí la nota'); return; }
    cerrarConNota(fid, v);
  }
  // Reloj en vivo: solo actualiza los dígitos; si pasó la hora (o el fin del examen) vuelve a dibujar.
  function t7Tick() {
    if (document.hidden) return;   // con la app de fondo no hay nada que mostrar; al volver, el próximo tick lo pone al día
    const ahora = Date.now();
    document.querySelectorAll('[data-t7-ms]').forEach(c => {
      const ms = +c.dataset.t7Ms - ahora;
      if (ms <= 0) { renderExamen(); return; }
      const t = partesMs(ms), q = s => c.querySelector(s);
      if (q('.t7-d')) { q('.t7-d').textContent = t.d; q('.t7-h').textContent = p2(t.h); } else q('.t7-h').textContent = Math.floor(t.h + t.d * 24);
      q('.t7-m').textContent = p2(t.m);
      if (q('.t7-s')) q('.t7-s').textContent = p2(t.s);
    });
    const x = document.querySelector('#t7-examen .t7-xhero');
    if (x && x.querySelector('.t7-xll')) { const f = activos().find(y => y.fecha === hoy()), hr = f && horaDe(f); if (hr && ahoraMin() >= minDe(hr.hora) + hr.durMin) renderExamen(); }
  }
  setInterval(t7Tick, 1000);

  // Resumen para el Pomodoro (J5 recortado): días hasta el final de la materia y avance hacia sus horas sugeridas. null si no hay final.
  function resumenFinalDe(sid) {
    if (!sid) return null;
    const f = activos().find(x => diasRest(x.fecha) >= 0 && subjectIdDe(x) === sid); if (!f) return null;
    const dias = diasRest(f.fecha);
    if (!f.plan) return { dias, sug: null, est: null };
    return { dias, sug: f.plan.totalHoras, est: progreso(f).est };
  }

  // ══════════ Overlay ══════════
  // "Plan de materias": pestaña Plan (la tabla de renderLawPlan, abogacia.js, en #law-plan-wrap) e Historial (#ov-finales-list).
  const TABS = ['plan', 'historial'];
  const TAB_KEY = 'cdm_plan_materias_tab';
  function setTab(t, persist) {
    const ov = document.getElementById('ov-finales'); if (!ov) return;
    if (!TABS.includes(t)) t = 'plan';
    ov.querySelectorAll('.plov-tab').forEach(b => {
      const on = b.dataset.t === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    ov.querySelector('.plov-tabs').dataset.on = t;
    TABS.forEach(k => { const p = ov.querySelector('#fin-pane-' + k); if (p) p.hidden = k !== t; });
    if (persist) { try { localStorage.setItem(TAB_KEY, t); } catch (e) {} }
  }
  function ensureOverlay() {
    if (typeof CMOverlay === 'undefined') return null;
    const { overlay, body } = CMOverlay.build({ id: 'ov-finales', accent: '#6B8EFF' });
    if (!overlay._fBuilt) {
      body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Conocimiento · Plan de materias</div><div class="cm-ov-title">Plan de materias</div></div>
        <div class="plov-tabs" data-on="plan" role="tablist" aria-label="Secciones de Plan de materias">
          <button class="plov-tab on" id="fin-tab-plan" data-t="plan" role="tab" aria-selected="true" aria-controls="fin-pane-plan">Plan de materias</button>
          <button class="plov-tab" id="fin-tab-historial" data-t="historial" role="tab" aria-selected="false" aria-controls="fin-pane-historial">Historial</button>
          <span class="plov-tab-ink"></span>
        </div>
        <div class="plov-pane" id="fin-pane-plan" role="tabpanel" aria-labelledby="fin-tab-plan"><div id="law-plan-wrap"></div></div>
        <div class="plov-pane" id="fin-pane-historial" role="tabpanel" aria-labelledby="fin-tab-historial" hidden><div id="ov-finales-list"></div></div>`;
      body.querySelectorAll('.plov-tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.t, true)));
      overlay._fBuilt = true;
    }
    return overlay;
  }

  // `tab` ('plan' | 'historial') fuerza la pestaña; sin él, abre la última que se usó (por defecto el Plan de materias).
  function open(tab) {
    const ov = ensureOverlay(); if (!ov) return;
    _editId = null;
    let t = TABS.includes(tab) ? tab : null;
    if (!t) { try { t = localStorage.getItem(TAB_KEY); } catch (e) {} }
    setTab(t, TABS.includes(tab));
    renderList(); rerender();
    CMOverlay.open(ov);
  }

  // Selector de materia (plan no aprobado, ordenado por año) + "Otra (escribir)" con texto libre.
  // `sid` = materia actual (se mantiene en la lista aunque ya esté aprobada); `cod` = código de la opción
  // elegida si la fila es compartida (seminarios). Sin plan → solo texto.
  function selectorMateria(pre, sid, texto, inp, cod) {
    const mats = plan().filter(m => !m.done || m.id === sid);
    if (!mats.length) return `<input id="${pre}-materia" value="${esc(texto)}" placeholder="Materia" style="${inp};flex:1;min-width:140px">`;
    // Arriba "Próximos exámenes" (por fecha); abajo el resto por año, sin repetir lo de arriba.
    const { proximos, resto } = Correlativas.agruparPorFecha(mats, true);
    const grupos = [];
    resto.forEach(m => {
      let g = grupos.find(x => x.anio === m.anio);
      if (!g) { g = { anio: m.anio, label: m.yearLabel, items: [] }; grupos.push(g); }
      g.items.push(m);
    });
    const fuera = id => proximos.filter(p => p.m.id === id && p.cod).map(p => p.cod);
    const top = proximos.length ? `<optgroup label="Próximos exámenes">${proximos.map(p => opcionesHtml(p.m, sid, cod, { solo: p.cod, suf: p.texto })).join('')}</optgroup>` : '';
    const opts = top + grupos.map(g => `<optgroup label="${esc(g.label)}">${g.items.map(m => opcionesHtml(m, sid, cod, { fuera: fuera(m.id) })).join('')}</optgroup>`).join('');
    return `<select id="${pre}-materia-sel" aria-label="Materia" style="${inp};flex:1;min-width:140px;max-width:100%">
        <option value="" ${sid ? '' : 'selected'}>Elegí la materia…</option>${opts}
      </select>
      <input type="hidden" id="${pre}-materia" value="${esc(texto)}">`;   // texto viejo que no es de la carrera: se conserva si no se elige otra
  }
  // <option> de una materia del plan. Fila compartida (seminarios): una opción por código, con su nombre
  // (value = "idFila#código"). Final viejo de fila compartida sin código: se conserva la genérica hasta que elija.
  // `op` (opcional, grupo "Próximos exámenes"): solo = código único a mostrar, suf = fecha al lado del nombre,
  // fuera = códigos que ya subieron al grupo de arriba.
  function opcionesHtml(m, sid, cod, op) {
    op = op || {};
    const suf = op.suf ? ' · ' + op.suf : '';
    const ops = (window.Correlativas && Correlativas.opcionesDeFila) ? Correlativas.opcionesDeFila(m.id) : [];
    if (!ops.length) return `<option value="${esc(m.id)}" ${m.id === sid ? 'selected' : ''}>${esc(m.name + suf)}</option>`;
    const generica = !op.solo && m.id === sid && !ops.some(o => o.code === cod) ? `<option value="${esc(m.id)}" selected>${esc(m.name)}</option>` : '';
    const lista = ops.filter(o => op.solo ? o.code === op.solo : !(op.fuera || []).includes(o.code));
    return generica + lista.map(o => `<option value="${esc(m.id)}#${esc(o.code)}" ${m.id === sid && o.code === cod ? 'selected' : ''}>${esc(o.nombre + ' (' + o.code + ')' + suf)}</option>`).join('');
  }
  // Lee el selector: { materia, subjectId, codigo? } o null si falta elegir (ya avisó).
  function leerMateria(pre) {
    const sel = document.getElementById(pre + '-materia-sel');
    const texto = (document.getElementById(pre + '-materia')?.value || '').trim();
    if (sel && sel.value) {
      const [sid, codigo] = sel.value.split('#');
      const m = plan().find(x => x.id === sid);
      if (m && codigo) {
        const o = Correlativas.opcionesDeFila(sid).find(x => x.code === codigo);
        if (o) return { materia: o.nombre, subjectId: sid, codigo };
      }
      if (m) return { materia: m.name, subjectId: m.id };
    }
    // Sin elegir: un final viejo conserva su texto (no se pierde); lo nuevo tiene que elegir.
    if (!texto) { notify(sel ? 'Elegí la materia' : 'Escribí el nombre de la materia'); return null; }
    return { materia: texto, subjectId: subjectIdDe({ materia: texto }) };
  }

  // Hora y duración del final en edición: viven en la fila vinculada del plan (mismos campos que el modal del plan).
  function filaHoraEdit(f, inp) {
    const fila = filaDe(f);
    if (!fila || typeof _lawFilaCampos !== 'function') return '';
    const c = _lawFilaCampos(fila), dur = c.durMin || _LAW_DUR_MIN;
    const durs = _LAW_DURS.includes(dur) ? _LAW_DURS : _LAW_DURS.concat(dur).sort((a, b) => a - b);
    return `<input id="fin-e-hora" type="time" step="300" value="${c.hora && c.fecha === f.fecha ? c.hora : ''}" aria-label="Hora (opcional)" title="Hora (opcional)" style="${inp};color-scheme:dark">
      <select id="fin-e-dur" aria-label="Duración" title="Duración" style="${inp}">${durs.map(m => `<option value="${m}" ${m === dur ? 'selected' : ''}>${_lawDurTxt(m)}</option>`).join('')}</select>`;
  }
  function filaEdit(f) {
    const inp = 'background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:6px 8px;font-size:var(--fs-12-5);color:inherit';
    return `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:8px;border:1px solid var(--accent,#6B8EFF);border-radius:8px;margin-bottom:6px">
      ${selectorMateria('fin-e', subjectIdDe(f), f.materia, inp, f.codigo)}
      <input id="fin-e-fecha" type="date" value="${f.fecha}" aria-label="Fecha" style="${inp};color-scheme:dark">
      ${filaHoraEdit(f, inp)}
      <select id="fin-e-tipo" style="${inp}">${TIPOS.map(t => `<option value="${t}" ${t === f.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn btn-sm" onclick="Finales.saveEdit('${f.id}')">Guardar</button>
      <button class="btn btn-ghost btn-sm" onclick="Finales.cancelEdit()">Cancelar</button>
    </div>`;
  }

  // Final en la forma que se combina (ver _combinarEdicion), en tres piezas: materia, cuándo (fecha + hora + duración) y tipo, cada una con
  // lo que copia en su fila del plan. En S y en la ventana se escriben distinto a propósito: el resultado es igual al de la ventana solo
  // cuando hay que escribirlo.
  function finalDeS(f) {
    const r = filaDe(f) || {};
    return { materia: JSON.stringify([f.materia, f.subjectId, f.codigo, r.subject, r.subjectId]),
      cuando: JSON.stringify(['S', f.fecha, !!f.done, r.target, r.fechaTipo, r.fecha, r.hora, r.durMin]), tipo: JSON.stringify([f.tipo, r.tipo]) };
  }
  function finalLeer() {
    const v = id => document.getElementById(id)?.value || '', hora = v('fin-e-hora');
    return { materia: JSON.stringify([v('fin-e-materia-sel'), v('fin-e-materia')]), cuando: JSON.stringify([v('fin-e-fecha'), hora, hora ? v('fin-e-dur') : '']), tipo: v('fin-e-tipo') };
  }
  let _finEd = null;   // { orig, base } del final abierto

  // `nota` = nota de la carrera; solo la lleva el final más reciente de esa materia (los anteriores no fueron la aprobación).
  function filaHist(f, nota) {
    if (_editId === f.id) return filaEdit(f);
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;font-size:var(--fs-12-5);color:var(--tt);border-bottom:1px solid rgba(255,255,255,.05)">
      <span>✅ <b>${esc(f.materia)}</b> · ${esc(f.tipo)} · ${fmtF(f.fecha)}${nota != null ? ` · <b class="fin-hist-nota" style="color:var(--ok)">Nota ${esc(String(nota))}</b>` : ''}</span>
      <span style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" style="padding:2px 6px" onclick="Finales.edit('${f.id}')" title="Editar fecha / reactivar">✎</button>
        <button class="btn btn-ghost btn-sm" style="padding:2px 6px" onclick="Finales.reactivar('${f.id}')" title="Reactivar">↩</button>
        <button class="btn btn-ghost btn-sm" style="padding:2px 6px;opacity:.6" onclick="Finales.del('${f.id}')">🗑</button></span>
    </div>`;
  }

  // Nota de la carrera para `f` si es el final más reciente de su materia en el historial (`hist`, ordenado del más nuevo).
  function notaHist(f, hist) {
    const sid = subjectIdDe(f);
    if (!sid || hist.find(x => subjectIdDe(x) === sid) !== f) return null;
    let nota = null;
    ((S.lawProgress && S.lawProgress.years) || []).forEach(y => (y.subjects || []).forEach(s => {
      if (s.id === sid && s.done && s.grade != null && s.grade !== '') nota = s.grade;
    }));
    return nota;
  }

  // Pestaña Historial: los finales rendidos. Un final activo en edición (solo por API: la UI edita los activos desde el
  // modal del plan) se muestra arriba.
  function renderList() {
    const el = document.getElementById('ov-finales-list'); if (!el) return;
    const hist = historial();
    const editando = _editId && activos().find(f => f.id === _editId);
    const head = 'font-size:var(--fs-12-5);font-weight:800;letter-spacing:.02em;color:var(--tt);margin-bottom:6px';
    el.innerHTML = `${editando ? filaEdit(editando) : ''}
      <div style="${head}">Historial (${hist.length})</div>
      ${hist.length ? hist.map(f => filaHist(f, notaHist(f, hist))).join('') : '<div class="empty-state" style="padding:8px 0">Todavía no rendiste ningún final.</div>'}`;
    const abierto = _editId && ensureF().find(x => x.id === _editId);
    if (abierto && document.getElementById('fin-e-fecha')) _finEd = { orig: finalDeS(abierto), base: finalLeer() };
  }

  // También repinta Progreso de carrera: su línea "Próximo final" sale de los finales activos.
  function refresh() { renderList(); renderPrincipal(); rerender(); if (typeof renderLawProgress === 'function') renderLawProgress(); if (typeof refreshRemindersView === 'function') refreshRemindersView('conocimiento'); }

  // ══════════ CRUD ══════════
  function edit(id) { _editId = id; setTab('historial', false); renderList(); }
  function cancelEdit() { _editId = null; renderList(); }
  function saveEdit(id) {
    const f = ensureF().find(x => x.id === id);
    if (!f) { notify('Este final se borró en el otro equipo'); return; }   // ventana-final-solo-lo-cambiado
    const fecha = document.getElementById('fin-e-fecha')?.value || '';
    const tipo = document.getElementById('fin-e-tipo')?.value || f.tipo;
    const m = leerMateria('fin-e'); if (!m) return;
    if (!fecha) { notify('Elegí una fecha'); return; }
    const fechaAntes = f.fecha;
    // Solo lo cambiado en la ventana; lo demás (acá y en la fila del plan), como está ahora.
    const mio = finalLeer(), r = _combinarEdicion(_finEd.orig, finalDeS(f), _finEd.base, mio);
    const deAca = k => r[k] === mio[k];
    const cuandoAca = mio.cuando !== _finEd.base.cuando;   // sin tocar fecha ni hora no se escriben: un aprobado antes de fecha perdía la programada. final-fecha-sin-tocar
    if (deAca('materia')) { f.materia = m.materia; f.subjectId = m.subjectId; if (m.codigo) f.codigo = m.codigo; else delete f.codigo; }
    if (cuandoAca) { f.fecha = fecha; delete f.fechaProg; }   // la fecha la eligió el usuario: ya no hay fecha previa que restaurar
    if (deAca('tipo')) f.tipo = tipo;
    // Cambiar la fecha reactiva un final vencido/rendido; corregir otro dato, no (aunque la fecha sea de hoy o futura). final-rendido-queda-rendido
    const reactivado = f.done && diasRest(f.fecha) >= 0 && fecha !== JSON.parse(_finEd.base.cuando)[0];
    if (reactivado) { f.done = false; f.doneEl = null; delete f.aprobo; }
    // Final vinculado al Plan de Materias: la fila copia fecha y tipo; si tiene plan de estudio y cambió la fecha, se reacomoda.
    const movio = f.fecha !== fechaAntes;
    const fila = filaDe(f);
    if (fila) {
      // Misma forma que el modal del plan: fechaTipo/fecha/hora/durMin + target derivado (la hora no se pierde al editar acá).
      if (cuandoAca && typeof _lawTargetDeCampos === 'function') {
        // Sin campo de hora en la ventana (se vinculó afuera después de abrirla): se conserva la de la fila.
        const campo = document.getElementById('fin-e-hora');
        const hora = campo ? campo.value : fila.hora || '';
        const c = { fechaTipo: 'exacta', fecha: f.fecha };
        if (/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) { c.hora = hora; c.durMin = +(campo ? document.getElementById('fin-e-dur')?.value : fila.durMin) || _LAW_DUR_MIN; }
        ['fechaTipo', 'fecha', 'mes', 'hora', 'durMin', 'sem', 'anio'].forEach(k => delete fila[k]);
        Object.assign(fila, c, { target: _lawTargetDeCampos(c) });
      }
      if (deAca('tipo')) fila.tipo = f.tipo;
      // La materia elegida también es la de la fila (subjectIdDe da prioridad a la fila vinculada).
      const mat = deAca('materia') && m.subjectId && materiaDe(m.subjectId);
      if (mat) { fila.subject = mat.name; fila.subjectId = mat.id; }
    }
    saveState(); _editId = null;
    // Con plan de estudio: fecha movida o final reactivado (sin bloques) → se reparten de nuevo; fecha ya pasada → avisa y no toca.
    const avisoPlan = (movio || reactivado) && f.plan && !f.done ? reacomodar(f.id, true) : '';
    notify('✏️ Final actualizado' + (avisoPlan ? ' · ' + avisoPlan : ''));
    refresh();
  }
  // Pasa el final al historial. `aviso` reemplaza al toast por defecto.
  // `aprobo` = el cierre es la aprobación de la materia (la marca permite reactivarlo si después se desmarca la materia).
  function cerrar(f, aviso, aprobo) {
    f.done = true; f.doneEl = hoy();
    if (aprobo) f.aprobo = true; else delete f.aprobo;
    if (f.plan) borrarBloques(f, hoy());
    saveState();
    notify(aviso || ('✅ ' + f.materia + ' → historial'));
    refresh(); if (f.plan) refrescarPlanner();
  }
  // Final con materia del plan todavía no aprobada → pide la nota (modal); si no, solo historial.
  // Final de texto libre (sin materia de la carrera): el modal también pide la nota y deja elegir a qué materia corresponde.
  function done(id) {
    const f = ensureF().find(x => x.id === id); if (!f || f.done) return;
    const sid = subjectIdDe(f);
    const m = sid && plan().find(x => x.id === sid);
    if (m && !m.done) { pedirNota(f, m); return; }
    if (!sid && plan().length) { pedirNota(f, null); return; }
    cerrar(f);
  }

  // ── Modal de nota (reusa .modal-overlay/.modal; z-index por encima de los overlays) ──
  // Seminarios: ¿la opción aprobada ya está elegida en la carrera (S.carrera.pick)?
  const pickValido = sid => { const pk = S.carrera && S.carrera.pick && S.carrera.pick[sid]; return Correlativas.opcionesDeFila(sid).some(o => o.code === pk); };
  function pedirNota(f, m, nota) {
    let ov = document.getElementById('modal-final-nota');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'modal-overlay'; ov.id = 'modal-final-nota';
      ov.addEventListener('click', e => { if (e.target === ov) cerrarModalNota(); });   // tocar afuera solo cierra el modal, el final queda activo
      document.body.appendChild(ov);
    }
    _notaId = f.id;
    // Elegir de una lista, nunca escribir: texto libre → materia de la carrera; seminario sin opción elegida → cuál de las opciones.
    let extra = '';
    if (!m) {
      extra = `<div class="field"><label for="fin-nota-mat">¿A qué materia de tu carrera corresponde?</label><select class="inp" id="fin-nota-mat">${opcionesMateria('')}</select></div>`;
    } else if (compartidaSid(m.id) && !f.codigo) {
      const ops = Correlativas.opcionesDeFila(m.id);
      if (!pickValido(m.id)) extra = `<div class="field"><label for="fin-nota-sem">¿Cuál seminario aprobaste?</label><select class="inp" id="fin-nota-sem"><option value="">Elegí el seminario…</option>${ops.map(o => `<option value="${esc(o.code)}">${esc(o.nombre + ' (' + o.code + ')')}</option>`).join('')}</select></div>`;
    }
    ov.innerHTML = `<div class="modal">
      <div class="modal-handle"></div>
      <div class="modal-title">${esc(m ? m.name : f.materia)}</div>
      ${extra}
      <div class="field"><label>Si aprobaste, ¿con qué nota? (1 a 10)</label>
        <input class="inp" id="fin-nota" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej: 8" value="${nota == null ? '' : esc(nota)}" onkeydown="if(event.key==='Enter')Finales.notaGuardar()"></div>
      <div class="modal-actions" style="flex-wrap:wrap">
        <button class="btn btn-ghost" onclick="Finales.notaMasTarde()">Sin cargar nota</button>
        <button class="btn btn-ghost" onclick="Finales.notaDesaprobe()">Desaprobé / no rendí</button>
        <button class="btn btn-primary" onclick="Finales.notaGuardar()">Guardar nota</button>
      </div>
    </div>`;
    ov.classList.add('open');
    setTimeout(() => document.getElementById('fin-nota')?.focus(), 50);
  }
  function cerrarModalNota() {
    document.getElementById('modal-final-nota')?.classList.remove('open');
    const id = _notaId; _notaId = null;
    return ensureF().find(x => x.id === id);
  }
  // Con la ventana abierta, el final se pudo cerrar o borrar en el otro equipo: ningún botón cambia nada. nota-final-ya-cerrado
  function finalDeLaNota() {
    if (_notaId == null) return null;
    const f = ensureF().find(x => x.id === _notaId);
    if (f && !f.done) return f;
    cerrarModalNota();
    notify('Este final ya se cargó en el otro equipo');
    return null;
  }
  function notaGuardar() {
    const f = finalDeLaNota(); if (!f) return;
    const n = parseDecimal(document.getElementById('fin-nota')?.value);
    if (isNaN(n) || n < 1 || n > 10) { notify('Poné una nota entre 1 y 10'); return; }
    let sid = subjectIdDe(f);
    // Se valida todo ANTES de cerrar el modal: si falta elegir algo, el modal sigue abierto y la nota no se pierde.
    const selMat = document.getElementById('fin-nota-mat'), selSem = document.getElementById('fin-nota-sem');
    let elegida = null;
    if (!sid && selMat) {
      elegida = materiaDe(selMat.value);
      if (!elegida) { notify('Elegí la materia de la carrera para guardar la nota'); return; }
    }
    const opSem = selSem ? Correlativas.opcionesDeFila(sid).find(o => o.code === selSem.value) : null;
    if (selSem && !opSem) { notify('Elegí cuál seminario aprobaste'); return; }
    if (elegida) {
      enlazar(f.id, f.lawPlanId || null, elegida.id); sid = elegida.id;
      // Eligió una fila de seminarios: falta saber cuál opción; el modal se vuelve a armar con esa lista y la nota ya escrita.
      if (compartidaSid(sid) && !pickValido(sid)) { pedirNota(f, elegida, n); notify('Elegí cuál seminario aprobaste'); return; }
    }
    cerrarModalNota();
    registrarNota(f, n, sid, opSem);
  }
  // Aprueba el final `f` con la nota `n` (todo ya validado). Un solo camino: lo usan el modal de nota y la card de día de examen.
  function registrarNota(f, n, sid, opSem) {
    if (opSem) { f.codigo = opSem.code; f.materia = opSem.nombre; }
    if (!sid) { cerrar(f); return; }
    // finalId: este final lo cierra `cerrar` más abajo (no lo cierra la carrera → sin bucle); fecha: cuándo se aprobó.
    if (!Correlativas.aprobarMateria(sid, n, f.codigo, { fecha: f.fecha, finalId: f.id })) {
      // Fila compartida (seminarios) sin saber cuál opción se aprobó: no se adivina, la carrera no se toca.
      const compartida = Correlativas.opcionesDeFila(sid).length > 0;
      cerrar(f, compartida ? '✅ ' + f.materia + ' → historial. Elegí cuál seminario aprobaste en el plan' : undefined);
      return;
    }
    f.subjectId = sid;
    const av = Correlativas.avisoDesbloqueo();
    cerrar(f, '🎓 ' + f.materia + ' aprobada con ' + (Math.round(n * 10) / 10) + ' → carrera actualizada' + (av ? ' · ' + av : ''), true);
  }
  // «¿Cómo te fue?» de la card de día de examen: misma regla que `done` + el modal, con la nota ya elegida. Si falta elegir algo
  // de una lista (materia de la carrera, seminario), abre el modal de nota con el valor puesto; nada se escribe a ciegas.
  function cerrarConNota(id, nota) {
    const f = ensureF().find(x => x.id === id); if (!f || f.done) return;
    const n = parseFloat(String(nota).replace(',', '.'));
    if (isNaN(n) || n < 1 || n > 10) { notify('Poné una nota entre 1 y 10'); return; }
    const sid = subjectIdDe(f), m = sid && plan().find(x => x.id === sid);
    if (!sid && plan().length) { pedirNota(f, null, n); return; }
    if (!m || m.done) { cerrar(f); return; }
    if (compartidaSid(sid) && !f.codigo && !pickValido(sid)) { pedirNota(f, m, n); return; }
    registrarNota(f, n, sid, null);
  }

  // ── Conexión con la carrera (Progreso de carrera / Plan de carrera aprueban sin pasar por el modal de nota) ──
  // Cierran / reactivan finales SIN guardar ni repintar: quien llama (Correlativas) lo hace una sola vez.
  // Fila compartida (seminarios): solo se tocan los finales de la opción `code`; sin opción conocida no se toca ninguno.
  const compartidaSid = sid => !!(window.Correlativas && Correlativas.opcionesDeFila(sid).length);
  function alAprobar(sid, code, exceptoId) {
    const comp = compartidaSid(sid);
    let plan = false;
    activos().forEach(f => {
      if (f.id === exceptoId || subjectIdDe(f) !== sid) return;
      if (comp && (!code || f.codigo !== code)) return;
      f.done = true; f.doneEl = hoy(); f.aprobo = true;
      // Aprobada por la carrera antes de la fecha del final (p. ej. promoción): queda la fecha real de aprobación, no la
      // del examen que nunca se rindió (Reportes cuenta por f.fecha). La fecha cargada se guarda para restaurarla.
      if (f.fecha > hoy()) { f.fechaProg = f.fecha; f.fecha = hoy(); }
      if (f.plan) { borrarBloques(f, hoy()); plan = true; }
    });
    if (plan) refrescarPlanner();
  }
  // Devuelve a un final reactivado la fecha cargada que alAprobar cambió por la de aprobación.
  function restaurarFecha(f) { if (f.fechaProg) { f.fecha = f.fechaProg; delete f.fechaProg; } }
  // Un final reactivado con plan de estudio recupera sus bloques en el planner (el cierre los borró). Sin guardar ni repintar.
  function rearmarBloques(f) {
    if (!f.plan || f.done || !plannerOk()) return false;
    repartir(f);
    return true;
  }
  // Reactiva el final más reciente que cerró la aprobación de esa materia (marca `aprobo`). true si reactivó alguno.
  function alDesaprobar(sid, code) {
    const comp = compartidaSid(sid);
    const f = historial().filter(x => x.aprobo && subjectIdDe(x) === sid && (!comp || !code || x.codigo === code))
      .sort((a, b) => ((b.doneEl || '') + b.fecha).localeCompare((a.doneEl || '') + a.fecha))[0];
    if (!f) return false;
    f.done = false; f.doneEl = null; delete f.aprobo;
    restaurarFecha(f);
    if (rearmarBloques(f)) refrescarPlanner();
    return true;
  }
  // Final activo más cercano (de hoy en adelante) entre las materias `ids` (ids de S.lawProgress): { materia, fecha, dias } o null.
  function proximoDe(ids) {
    const set = new Set(ids);
    for (const f of activos()) {   // ya vienen por fecha ascendente
      const sid = subjectIdDe(f), dias = diasRest(f.fecha);
      if (sid && set.has(sid) && dias >= 0) return { materia: f.materia, fecha: f.fecha, dias };
    }
    return null;
  }
  // Sin nota o desaprobado: el final pasa al historial y la carrera no se toca.
  function notaMasTarde() {
    if (!finalDeLaNota()) return;
    const f = cerrarModalNota();
    cerrar(f, '✅ ' + f.materia + ' → historial (la carrera no se tocó; cargala desde el plan)');
  }
  function notaDesaprobe() {
    if (!finalDeLaNota()) return;
    const f = cerrarModalNota();
    desaprobar(f);
  }
  const rendirSinAprobar = id => { const f = ensureF().find(x => x.id === id); if (f && !f.done) desaprobar(f); };
  function desaprobar(f) {
    // Desaprobado: se desvincula del Plan de Materias (la fila no figura "Rendida") y la fila no lo recrea con
    // la misma fecha; al cargarle una fecha nueva se borra finalOff y aparece el final nuevo.
    if (f.lawPlanId) {
      const r = filasPlan().find(x => x.id === f.lawPlanId);
      if (r) r.finalOff = true;
      delete f.lawPlanId;
    }
    cerrar(f, '✅ ' + f.materia + ' → historial (sin cambios en la carrera)');
    if (typeof renderLawPlan === 'function') renderLawPlan(true);
  }
  function reactivar(id) {
    const f = ensureF().find(x => x.id === id); if (!f) return;
    f.done = false; f.doneEl = null; delete f.aprobo;
    restaurarFecha(f);
    const bloques = rearmarBloques(f);
    saveState();
    notify('↩ ' + f.materia + ' reactivado (si ya figura aprobada en la carrera, se cambia desde el plan)');
    refresh(); if (bloques) refrescarPlanner();
  }
  // Confirmación genérica (mismo modal que el de borrar un final; tocar afuera solo lo cierra).
  // o = { titulo, texto, okTxt, peligro, alOk, ovId?, okId? } — `texto` es texto plano.
  let _confirmCb = null;
  function confirmar(o) {
    const ovId = o.ovId || 'modal-confirmar';
    let ov = document.getElementById(ovId);
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'modal-overlay'; ov.id = ovId;
      ov.addEventListener('click', e => { if (e.target === ov) confirmarCerrar(ovId); });
      document.body.appendChild(ov);
    }
    _confirmCb = o.alOk;
    ov.innerHTML = `<div class="modal">
      <div class="modal-handle"></div>
      <div class="modal-title">${esc(o.titulo)}</div>
      <div class="fin-pick-txt">${esc(o.texto)}</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="Finales.confirmarCerrar('${ovId}')">Cancelar</button>
        <button class="btn ${o.peligro ? 'btn-danger' : 'btn-primary'}" id="${o.okId || 'fin-confirmar-ok'}" onclick="Finales.confirmarOk('${ovId}')">${esc(o.okTxt || 'Aceptar')}</button>
      </div>
    </div>`;
    ov.classList.add('open');
  }
  function confirmarCerrar(ovId) { document.getElementById(ovId || 'modal-confirmar')?.classList.remove('open'); _confirmCb = null; }
  function confirmarOk(ovId) { const cb = _confirmCb; confirmarCerrar(ovId); if (cb) cb(); }
  // Borrar un final pide confirmación.
  function del(id) {
    const f = ensureF().find(x => x.id === id); if (!f) return;
    confirmar({ ovId: 'modal-final-borrar', okId: 'fin-borrar-ok', titulo: '¿Eliminar este final?', peligro: true, okTxt: 'Eliminar',
      texto: `${f.materia} · ${fmtF(f.fecha)}. No se puede deshacer${f.plan ? ' y se borra su plan de estudio' : ''}.`, alOk: () => borrar(id) });
  }
  const delCerrar = () => confirmarCerrar('modal-final-borrar');
  const delConfirmar = () => confirmarOk('modal-final-borrar');
  function borrar(id) {
    const arr = ensureF(); const i = arr.findIndex(x => x.id === id);
    if (i < 0) return;
    const nombre = arr[i].materia, tenia = !!arr[i].plan;
    const fila = filaDe(arr[i]);
    if (fila) fila.finalOff = true;   // la fila conserva su fecha pero no recrea el final
    if (tenia) borrarBloques(arr[i], hoy());
    arr.splice(i, 1);
    saveState(); if (_editId === id) _editId = null;
    notify('🗑 ' + nombre + ' eliminado');
    refresh(); if (tenia) refrescarPlanner();
  }

  return { refresh, alAprobar, alDesaprobar, proximoDe, renderPrincipal, renderPrep, estadoPlanDe, open, edit, cancelEdit, saveEdit, done, reactivar, del, subjectIdDe, filaSid, materiaDe, opcionesMateria, avisoFila, avisoSuelto, elegirMateria, elegirMateriaPara, confirmar, confirmarCerrar, confirmarOk, pickCerrar, pickConfirmar, enlazar, notaGuardar, delCerrar, delConfirmar, notaMasTarde, notaDesaprobe, activos, planAbrir, planCerrar, planGuardar, planBorrar, reacomodar, bloquesDe, progreso, TIPOS, estadoFila, cerrarConNota, rendirSinAprobar, resumenFinalDe, t7Llevar, t7Rendi, t7Aprobe, t7Tick, sincronizarDesdePlan, uAbrir, uCerrar, uArchivo, uAMano, uEditar, uBorrarFila, uUnir, uAgregar, uConfirmar, uBorrarTodo, uEditarPlan, uVolver, uCambiarPrograma, uMarcar, uDeshacer, uCerrarAviso, uRepaso, uPomoHtml, U: { textoVisto, uBloques, parsearUnidades, partU, diasU, repartirUnidades, destinoU, reprogramarPasadas, setExtractor, repasoTramos },
    sincronizarDesdePlan, alGuardarFila, activoDeFila, sueltos, editarSuelto, quitarRepetidos };
})();
window.Finales = Finales;
// Los repetidos se ven en el planificador: se limpian antes de dibujarlo, sin esperar a que se dibuje Finales.
if (typeof window.renderDayPlanner === 'function') {
  const dibujarPlanner = window.renderDayPlanner;
  window.renderDayPlanner = function () { try { Finales.quitarRepetidos(); } catch (e) { console.warn('[plan] repetidos:', e); } return dibujarPlanner.apply(this, arguments); };
}
window.openFinalesOverlay = Finales.open;
