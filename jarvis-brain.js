/* ══════════════════════════════════════════════════════
   JARVIS BRAIN — conocimiento + acciones para el asistente de voz
   Da a JARVIS (voz) acceso de lectura a TODO el estado del centro de
   mando y la capacidad de crear/marcar/editar/eliminar cualquier cosa.
   Reusa las funciones globales verificadas; cuando la función original
   lee de inputs del DOM, muta S directamente + render.
   ══════════════════════════════════════════════════════ */
(function () {
  const TABS = ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'];
  const THEMES = { '': '', original: '', normal: '', clasico: '', bloomberg: 'bloomberg', ambar: 'amber', amber: 'amber', radar: 'radar', infrarrojo: 'infrared', infrared: 'infrared' };

  // Cartera de inversión (CEDEARs) — cargada una vez desde el JSON publicado por la routine cloud IOL (vía CMDatos, repo privado).
  let _cartera = null;
  try {
    CMDatos.cartera('latest.json')
      .then(j => { _cartera = j; })
      .catch(() => {});
  } catch (e) {}

  // Timers hablados: viven en memoria del dispositivo — si se cierra la página, mueren (aceptado).
  const _timers = [];

  const _norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const _today = () => (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0, 10);
  const _qMatch = (str, q) => !q || _norm(str).includes(_norm(q));

  // Busca el item cuyo texto contiene la consulta (prioriza el nombre más corto = match más específico)
  function _find(list, q, key) {
    key = key || 'text'; q = _norm(q);
    if (!q || !Array.isArray(list)) return null;
    let best = null;
    list.forEach((it, idx) => {
      const v = _norm(it[key]);
      if (v && v.includes(q) && (!best || (it[key] || '').length < (best.item[key] || '').length)) best = { item: it, idx };
    });
    return best;
  }

  // Lo que se va a borrar: al preguntar se busca por texto; al confirmar (a._id) se toma ESE id, aunque entretanto haya llegado algo
  // que coincida mejor. Si ya no existe no se borra nada. borrar-por-voz-el-elegido
  function _elegido(list, a, key) {
    if (a._id == null) return _find(list, a.search, key);
    const idx = (list || []).findIndex(x => x && x.id === a._id);
    return idx < 0 ? null : { item: list[idx], idx };
  }
  const _preguntar = (item, summary, msg) => ({ ok: false, confirm_required: true, summary, msg, confirmArgs: { _id: item.id } });

  // Busca un nodo de proyecto/tarea por label en todas las secciones (mismo algoritmo que PROY_VOICE:
  // mejor match = label más corto que contiene la query). Usado para capturar refs ANTES de mutar
  // (auditoría/inverse) sin duplicar la mutación real, que sigue haciendo PROY_VOICE.
  function _findProjectNode(q, onlyNotDone) {
    q = _norm(q); if (!q || !window.Proyectos) return null;
    let best = null;
    TABS.forEach(tab => {
      const tree = window.Proyectos.get(tab) || [];
      (function walk(nodes, parentId) {
        (nodes || []).forEach(n => {
          const label = _norm(n.label);
          if (label && label.includes(q) && (!onlyNotDone || !n.done) && (!best || (n.label || '').length < (best.node.label || '').length)) best = { tab, node: n, parentId };
          walk(n.children, n.id);
        });
      })(tree, null);
    });
    return best;
  }

  function _projectNodeById(id) {
    let res = null;
    TABS.forEach(tab => {
      (function walk(nodes, parentId) {
        (nodes || []).forEach(n => { if (n.id === id) res = { tab, node: n, parentId }; walk(n.children, n.id); });
      })(window.Proyectos.get(tab) || [], null);
    });
    return res;
  }

  // Busca un hábito por nombre en todas las secciones (mismo algoritmo que PROY_VOICE.markHabit).
  function _findHabitByName(q) {
    q = _norm(q); if (!q || typeof _getHabits !== 'function') return null;
    let best = null;
    TABS.forEach(sec => {
      _getHabits(sec).forEach(h => {
        const name = _norm(h.name);
        if (name && name.includes(q) && (!best || (h.name || '').length < (best.habit.name || '').length)) best = { sec, habit: h };
      });
    });
    return best;
  }

  // Período trimestral activo de forma segura (evita crashear si no hay objetivos cargados)
  function _activePeriod() {
    const qo = S && S.quarterlyObjectives;
    if (!qo || !Array.isArray(qo.periods) || !qo.periods.length) return null;
    return qo.periods.find(x => x.id === qo.activePeriod) || qo.periods[0];
  }

  // El trimestre donde se hizo la acción (deshacer no va al que esté activo ahora). Sin id: entradas anotadas antes. voz-deshacer-su-trimestre
  function _periodoDe(id) {
    if (!id) return _activePeriod();
    return ((S.quarterlyObjectives || {}).periods || []).find(x => x.id === id) || null;
  }

  // Suma/resta días a una fecha 'YYYY-MM-DD' (aritmética en UTC para evitar corrimientos de huso)
  function _addDays(dateStr, delta) {
    const d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  // Racha de un hábito: días consecutivos 'done'/'partial' hasta hoy, saltando 'rest' (no corta), hoy vacío no corta.
  function _habitStreak(days, today) {
    let streak = 0;
    for (let i = 0; i < 400; i++) {
      const ds = _addDays(today, -i);
      const v = (days || {})[ds];
      if (v === 'done' || v === 'partial') streak++;
      else if (v === 'rest') continue;
      else if (v === 'missed') break;
      else { if (i === 0) continue; break; }
    }
    return streak;
  }

  // Parte un string con placeholders {{campo}} en segmentos [{d:false,t:"estático"},{d:true,t:"valor"}].
  // d=false → texto estático, siempre cacheable en TTS; d=true → valor dinámico, no garantizado cacheable.
  function _buildSegments(template, values) {
    values = values || {};
    return (template || '').split(/(\{\{\w+\}\})/g).filter(s => s !== '').map(s => {
      const m = s.match(/^\{\{(\w+)\}\}$/);
      if (m) return { d: true, t: String(values[m[1]] != null ? values[m[1]] : '') };
      return { d: false, t: s };
    });
  }

  /* ── Tendencias compactas: contexto temporal más allá de la foto de hoy ── */
  function _trends() {
    if (typeof S === 'undefined' || !S) return [];
    const today = _today();
    const T = [];

    // Rachas de hábitos
    try {
      const habLines = [];
      TABS.forEach(sec => ((S.habitTrackers && S.habitTrackers[sec]) || []).forEach(h => {
        habLines.push(`${h.name} ${_habitStreak(h.days, today)}d`);
      }));
      if (habLines.length) T.push('Rachas hábitos: ' + habLines.join(' | '));
    } catch (e) {}

    // Finanzas: mes actual vs mes anterior
    try {
      const mk = today.slice(0, 7);
      let [py, pm] = mk.split('-').map(Number); pm--; if (pm < 1) { pm = 12; py--; }
      const pmk = py + '-' + String(pm).padStart(2, '0');
      let inc = 0, exp = 0, pinc = 0, pexp = 0;
      (S.transactions || []).forEach(t => {
        if (t.refundOf || t.type === 'cover') return;   // un reintegro no es ingreso: resta del gasto de su compra (reintegros.js); lo que cubre otra persona no es gasto
        const tm = (t.date || '').slice(0, 7), amt = +t.amount || 0;
        if (tm === mk) { if (t.type === 'income') inc += amt; else exp += amt; }
        else if (tm === pmk) { if (t.type === 'income') pinc += amt; else pexp += amt; }
      });
      if (window.CMReintegros) { exp -= CMReintegros.restarMes(S, mk); pexp -= CMReintegros.restarMes(S, pmk); }
      if (inc || exp || pinc || pexp) {
        const pct = (cur, prev) => prev ? (Math.round((cur - prev) / prev * 100) + '%') : (cur ? '+100%' : '0%');
        T.push(`Finanzas mes: ingresos ${inc} (Δ${pct(inc, pinc)}) · gastos ${exp} (Δ${pct(exp, pexp)}) vs mes ant.`);
      }
    } catch (e) {}

    // Peso corporal: último valor y delta vs ~7 y ~30 días atrás
    try {
      const bw = S.bodyWeight || [];
      if (bw.length) {
        const last = bw[bw.length - 1];
        const near = (n, tol) => {
          const target = _addDays(today, -n);
          let best = null, bestDiff = Infinity;
          bw.forEach(e => {
            if (e.date === last.date) return;
            const diff = Math.abs((new Date(e.date) - new Date(target)) / 86400000);
            if (diff <= tol && diff < bestDiff) { best = e; bestDiff = diff; }
          });
          return best;
        };
        const w7 = near(7, 3), w30 = near(30, 8);
        let s = `Peso: ${last.value}${last.unit} (${last.date})`;
        if (w7) { const d = Math.round((last.value - w7.value) * 10) / 10; s += ` · Δ7d ${d >= 0 ? '+' : ''}${d}${last.unit}`; }
        if (w30) { const d = Math.round((last.value - w30.value) * 10) / 10; s += ` · Δ30d ${d >= 0 ? '+' : ''}${d}${last.unit}`; }
        T.push(s);
      }
    } catch (e) {}

    // Metas diarias completadas: últimos 7 días vs 7 anteriores
    try {
      let d1 = 0, t1 = 0, d2 = 0, t2 = 0;
      for (let i = 0; i < 7; i++) { const g = ((S.goals && S.goals[_addDays(today, -i)]) || []).filter(CMDeadlines.tareaCuenta); t1 += g.length; d1 += g.filter(x => x.done).length; }   // en proceso: fuera
      for (let i = 7; i < 14; i++) { const g = ((S.goals && S.goals[_addDays(today, -i)]) || []).filter(CMDeadlines.tareaCuenta); t2 += g.length; d2 += g.filter(x => x.done).length; }
      if (t1 || t2) {
        const rate = (d, t) => t ? (Math.round(d / t * 100) + '%') : 'n/d';
        T.push(`Metas diarias: ${rate(d1, t1)} últimos 7d (${d1}/${t1}) vs ${rate(d2, t2)} 7d previos (${d2}/${t2})`);
      }
    } catch (e) {}

    return T;
  }

  /* ── Anomalías: señales que merecen atención, no solo la foto de hoy ── */
  function _anomalies() {
    const out = [];
    if (typeof S === 'undefined' || !S) return out;
    const today = _today();
    const yesterday = _addDays(today, -1);
    const twoDaysAgo = _addDays(today, -2);

    // (a) rachas de hábitos en riesgo: eran ≥5 hace 2 días y hoy/ayer quedaron sin marcar
    try {
      TABS.forEach(sec => {
        ((S.habitTrackers && S.habitTrackers[sec]) || []).forEach(h => {
          try {
            const days = h.days || {};
            const streak2 = _habitStreak(days, twoDaysAgo);
            if (streak2 >= 5) {
              if (days[today] === 'missed' || days[yesterday] === 'missed') {
                out.push(`✗ Racha de ${h.name} cortada (era ${streak2}d)`);
              } else {
                const atRisk = v => v !== 'done' && v !== 'partial' && v !== 'rest';
                if (atRisk(days[today]) || atRisk(days[yesterday])) {
                  out.push(`⚠ Racha de ${h.name} en riesgo (era ${streak2}d)`);
                }
              }
            }
          } catch (e) {}
        });
      });
    } catch (e) {}

    // (b) gastos del mes ya 30%+ arriba del total del mes anterior completo
    try {
      const mk = today.slice(0, 7);
      let [py, pm] = mk.split('-').map(Number); pm--; if (pm < 1) { pm = 12; py--; }
      const pmk = py + '-' + String(pm).padStart(2, '0');
      let exp = 0, pexp = 0;
      (S.transactions || []).forEach(t => {
        if (t.type === 'income' || t.type === 'cover') return;   // lo que cubre otra persona no es gasto
        const tm = (t.date || '').slice(0, 7);
        if (tm === mk) exp += (+t.amount || 0);
        else if (tm === pmk) pexp += (+t.amount || 0);
      });
      if (window.CMReintegros) { exp -= CMReintegros.restarMes(S, mk); pexp -= CMReintegros.restarMes(S, pmk); }   // gasto neto de reintegros
      if (pexp > 0 && exp > pexp * 1.3) out.push('⚠ Gastos del mes 30%+ arriba del anterior');
    } catch (e) {}

    // (c) variación de peso en 7 días > 1.5kg
    try {
      const bw = S.bodyWeight || [];
      if (bw.length) {
        const last = bw[bw.length - 1];
        const target = _addDays(today, -7);
        let best = null, bestDiff = Infinity;
        bw.forEach(e => {
          if (e.date === last.date) return;
          const diff = Math.abs((new Date(e.date) - new Date(target)) / 86400000);
          if (diff <= 3 && diff < bestDiff) { best = e; bestDiff = diff; }
        });
        if (best) {
          const d = Math.round((last.value - best.value) * 10) / 10;
          if (Math.abs(d) > 1.5) out.push(`⚠ Peso varió ${d >= 0 ? '+' : ''}${d}${last.unit} en 7 días`);
        }
      }
    } catch (e) {}

    return out;
  }

  /* ── Snapshot legible del estado completo ── */
  function snapshot() {
    if (typeof S === 'undefined' || !S) return 'Estado no disponible.';
    const today = _today();
    const L = ['FECHA DE HOY: ' + today];
    const _activeTab = (typeof currentTab !== 'undefined' && currentTab)
      || (((document.querySelector('.tab-panel.active') || {}).id) || '').replace('tab-', '');
    if (_activeTab) L.push('TAB ACTIVO: ' + _activeTab);

    // Alertas (anomalías detectadas)
    const anomalies = _anomalies();
    if (anomalies.length) L.push('\nALERTAS:\n' + anomalies.map(x => '  ' + x).join('\n'));

    // Objetivos del trimestre (período activo) — la falla original
    const qo = S.quarterlyObjectives;
    if (qo && qo.periods) {
      const p = qo.periods.find(x => x.id === qo.activePeriod) || qo.periods[0];
      if (p) {
        L.push('\nOBJETIVOS DEL TRIMESTRE [' + p.label + ']' + (p.note ? ' (' + p.note + ')' : '') + ':');
        (p.objectives || []).forEach(o => L.push(`  [${o.done ? 'HECHO' : 'pendiente'}] ${o.text}${o.category ? ' — ' + o.category : ''}`));
      }
    }

    // Metas del mes (por sección)
    const mk = today.slice(0, 7);
    Object.keys(QOBJ_TAB_CATS).forEach(sec => {
      const mg = (typeof getMonthlyGoals === 'function') ? getMonthlyGoals(sec, mk) : [];
      if (mg.length) { L.push('\nMETAS DEL MES — ' + sec.toUpperCase() + ' [' + mk + ']:'); mg.forEach(g => L.push(`  [${g.done ? 'HECHO' : 'pendiente'}] ${g.text}`)); }
    });

    // Metas de hoy
    const dg = (S.goals && S.goals[today]) || [];
    L.push('\nMETAS DE HOY (' + dg.filter(g => g.done).length + '/' + dg.filter(CMDeadlines.tareaCuenta).length + '):');   // en proceso: ni hecha ni no hecha
    dg.forEach(g => L.push(`  [${g.done ? 'HECHO' : CMDeadlines.tareaEnProceso(g) ? 'en proceso' : 'pendiente'}] ${g.text}`));

    // Hábitos y su estado de hoy
    const habLines = [];
    TABS.forEach(sec => {
      const hs = (S.habitTrackers && S.habitTrackers[sec]) || [];
      hs.forEach(h => habLines.push(`  ${h.name} [${sec}]: ${(h.days || {})[today] || 'sin marcar'}`));
    });
    if (habLines.length) L.push('\nHÁBITOS (estado de hoy):\n' + habLines.join('\n'));

    // Proyectos (raíz, pendientes) por sección
    const projLines = [];
    TABS.forEach(tab => {
      try {
        const raw = localStorage.getItem('proyectos_' + tab + '_v1');
        const tree = raw ? JSON.parse(raw) : [];
        const names = tree.filter(n => !n.done).map(n => n.label);
        if (names.length) projLines.push('  ' + tab + ': ' + names.slice(0, 10).join(', '));
      } catch (e) {}
    });
    if (projLines.length) L.push('\nPROYECTOS:\n' + projLines.join('\n'));

    // Finanzas
    if (S.accounts && S.accounts.length) {
      L.push('\nCUENTAS:');
      S.accounts.forEach(ac => L.push(`  ${ac.name}: ${ac.balance} ${ac.currency || ''}`));
    }
    let inc = 0, exp = 0;
    (S.transactions || []).forEach(t => { if (t.refundOf || t.type === 'cover') return; if ((t.date || '').slice(0, 7) === mk) { if (t.type === 'income') inc += (+t.amount || 0); else exp += (+t.amount || 0); } });
    if (window.CMReintegros) exp -= CMReintegros.restarMes(S, mk);   // un reintegro no es ingreso: resta del gasto de su compra (reintegros.js)
    L.push('MOVIMIENTOS DEL MES: ingresos ' + inc + ' · gastos ' + exp);
    if (S.wishlist && S.wishlist.length) L.push('OBJETIVOS DE ADQUISICIÓN: ' + S.wishlist.map(w => `${w.name} (${w.amount} ${w.currency || ''})`).join(', '));

    // Salud
    const healthBits = [];
    if (S.bodyWeight && S.bodyWeight.length) { const last = S.bodyWeight[S.bodyWeight.length - 1]; healthBits.push('peso: ' + last.value + last.unit + ' (' + last.date + ')'); }
    // Sueño y bienestar de hoy
    const sl = (S.sleepLog && S.sleepLog[today]) || {};
    if (sl.hours) healthBits.push('dormí ' + sl.hours + 'h' + (sl.bedtime ? ' (' + sl.bedtime + '→' + (sl.waketime || '?') + ')' : ''));
    if (sl.wellness) {
      const w = sl.wellness, ws = [];
      if (w.energy) ws.push('energía ' + w.energy + '/5');
      if (w.mood) ws.push('ánimo ' + w.mood + '/5');
      if (w.sleepQuality) ws.push('calidad sueño ' + w.sleepQuality + '/5');
      if (w.stress) ws.push('estrés ' + w.stress + '/5');
      if (w.pain) ws.push('dolor ' + w.pain + '/5');
      if (ws.length) healthBits.push('bienestar: ' + ws.join(', '));
    }
    L.push('\nSALUD: ' + healthBits.join(' · '));

    // Facultad
    if (S.lawProgress && S.lawProgress.years) {
      let done = 0, total = 0;
      S.lawProgress.years.forEach(y => (y.subjects || []).forEach(s => { total++; if (s.done) done++; }));
      L.push('\nFACULTAD (Derecho): ' + done + '/' + total + ' materias aprobadas');
    }

    // Recordatorios
    const rem = [];
    TABS.forEach(tab => ((S.reminders && S.reminders[tab]) || []).forEach(r => rem.push(r.title + (r.datetime ? ' (' + r.datetime + ')' : ''))));
    if (rem.length) L.push('\nRECORDATORIOS: ' + rem.slice(0, 12).join(' · '));

    // Tendencias (contexto temporal, no solo hoy)
    const trendLines = _trends();
    if (trendLines.length) L.push('\nTENDENCIAS:\n' + trendLines.map(t => '  ' + t).join('\n'));

    // Memoria persistente de JARVIS
    if (S.jarvisMemory && S.jarvisMemory.length) {
      // En el estado quedan todas (nada se borra solo); a la IA van las 40 más nuevas para no agrandar el pedido. memorias-sin-tope
      L.push('\nMEMORIA DE JARVIS:\n' + S.jarvisMemory.slice(-40).map(m => `  - [${m.fecha}] ${m.text}`).join('\n'));
    }

    // Cartera de inversión (CEDEARs)
    if (_cartera && Array.isArray(_cartera.cedears) && _cartera.cedears.length) {
      L.push('\nCARTERA (CEDEARs, mes ' + _cartera.mes + '):');
      _cartera.cedears.slice(0, 12).forEach(c => {
        L.push(`  ${c.simbolo}: $${c.precio} (m/m ${c.variacionPct >= 0 ? '+' : ''}${c.variacionPct}% · 12m ${c.rend12m >= 0 ? '+' : ''}${c.rend12m}%)`);
      });
    }

    // Capturas pendientes para el vault
    if (S.capturas && S.capturas.length) {
      L.push('\nCAPTURAS PARA EL VAULT: ' + S.capturas.length + ' pendientes');
    }

    // Timers activos
    if (_timers.length) {
      L.push('\nTIMERS ACTIVOS:\n' + _timers.map(t => `  ${t.label}: ${Math.max(0, Math.round((t.endsAt - Date.now()) / 60000))} min restantes`).join('\n'));
    }

    // Últimas acciones (audit log local)
    try {
      const log = auditLog();
      if (log.length) {
        const last3 = log.slice(-3).reverse();
        L.push('\nÚLTIMAS ACCIONES:\n' + last3.map(e => {
          let ts; try { ts = new Date(e.ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); } catch (err) { ts = String(e.ts); }
          return `  [${ts}] ${e.desc || e.action}${e.undone ? ' (deshecha)' : ''}`;
        }).join('\n'));
      }
    } catch (e) {}

    return L.join('\n');
  }

  /* ── Audit log (localStorage, device-local, cap 50) ── */
  const AUDIT_KEY = 'jarvis_audit_v1';

  function _auditLoad() {
    try {
      const raw = localStorage.getItem(AUDIT_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function _auditSave(arr) {
    try { localStorage.setItem(AUDIT_KEY, JSON.stringify(arr)); } catch (e) {}
  }
  // API pública: registra una entrada (usada por el chat también). Devuelve la entrada normalizada.
  function audit(entry) {
    try {
      const log = _auditLoad();
      const e = Object.assign({ ts: Date.now(), source: 'voice', undone: false }, entry || {});
      log.push(e);
      while (log.length > 50) log.shift();
      _auditSave(log);
      return e;
    } catch (e) { return null; }
  }
  function auditLog() { return _auditLoad(); }
  // Helper interno: arma la entrada a partir del arg de la acción (a._source) y la registra.
  function _logAudit(a, action, desc, inverse) {
    audit({ source: (a && a._source) || 'voice', action, desc, inverse: inverse || null });
  }
  function _clone(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; } }

  // Borra una meta por el mismo camino que la pantalla (deleteGoal: saltea la repetición de ese día y descarta la que viene de un
  // proyecto) y devuelve lo necesario para deshacerlo. borrar-meta-como-en-pantalla
  function borrarMeta(date, idx) {
    const g = S.goals[date][idx], item = _clone(g);
    const regla = g.repId && (S.goalRepeats || []).find(r => r.id === g.repId);
    const skip = regla && !(regla.skips || []).includes(date) ? { id: regla.id, fecha: date } : null;
    deleteGoal(date, idx);
    return { type: 'restore_goal', date, item, idx, ...(skip ? { skip } : {}), ...(item.fromTask ? { dismissed: item.fromTask } : {}) };
  }

  /* ── Deshacer: aplica el inverse guardado en una entrada de audit ── */
  // Deshacer un borrado o un cierre le devuelve a la regla el día que se le había salteado.
  function _sinSaltear(s) { const r = (S.goalRepeats || []).find(x => x.id === s.id); if (r) r.skips = (r.skips || []).filter(d => d !== s.fecha); }
  // Lo borrado puede haber vuelto ya (lo editó el otro equipo): no se duplica ni se mueve plata (voz-deshacer-ya-esta).
  // ok:true para que la entrada quede consumida y el próximo «undo» siga con la anterior.
  const _esta = (lista, item) => !!item && item.id != null && (lista || []).some(x => x && x.id === item.id);
  const _yaEsta = (que, nombre) => ({ ok: true, msg: `The ${que} '${nombre}' is already there, sir: nothing to undo.` });
  // Lo que se iba a revertir ya no existe: se avisa y la entrada se consume, para no trabar las anteriores (voz-deshacer-ya-no-existe).
  const _yaNoEsta = (que) => ({ ok: true, msg: `I couldn't find that ${que} anymore, sir.` });
  function _applyInverse(inv) {
    if (!inv || !inv.type) return { ok: false };
    try {
      switch (inv.type) {
        case 'move_goals_back': {
          if (!S.goals[inv.toDate]) S.goals[inv.toDate] = [];
          if (!S.goals[inv.fromDate]) S.goals[inv.fromDate] = [];
          const moved = [], enOrigen = new Set(S.goals[inv.fromDate].map(g => g.id));
          S.goals[inv.toDate] = S.goals[inv.toDate].filter(g => {
            if (!(inv.ids || []).includes(g.id)) return true;
            const par = (inv.pares || []).find(p => p[1] === g.id), o = par && (inv.items || []).find(x => x.id === par[0]);
            // una repetida cambia de id al moverse: vuelve con el de antes y su regla
            const v = o && o.id !== g.id ? Object.assign({}, g, { id: o.id }, o.repId ? { repId: o.repId } : {}) : g;
            if (!enOrigen.has(v.id)) moved.push(v);   // la que ya volvió al origen (la editó el otro equipo) se queda esa (voz-deshacer-cierre-sin-repetir)
            return false;
          });
          // las que no se copiaron porque mañana ya tenía una igual vuelven desde la foto
          (inv.items || []).forEach(o => { if (!enOrigen.has(o.id) && !(inv.pares || []).some(p => p[0] === o.id)) moved.push(o); });
          (inv.skips || []).forEach(_sinSaltear);
          S.goals[inv.fromDate] = S.goals[inv.fromDate].concat(moved);
          saveState(); if (typeof renderGoals === 'function') renderGoals();
          return { ok: true, msg: `Moved ${moved.length} goals back, sir.` };
        }
        case 'restore_goal': {
          if (!S.goals[inv.date]) S.goals[inv.date] = [];
          if (Object.values(S.goals).some(l => _esta(l, inv.item))) return _yaEsta('goal', inv.item.text);   // también si la movieron de día
          S.goals[inv.date].splice(inv.idx == null ? S.goals[inv.date].length : inv.idx, 0, inv.item);   // a su lugar; splice acota al largo (voz-deshacer-meta-en-su-lugar)
          if (inv.skip) _sinSaltear(inv.skip);
          if (inv.dismissed && (S.goalsDismissed || {})[inv.date]) S.goalsDismissed[inv.date] = S.goalsDismissed[inv.date].filter(x => x !== inv.dismissed);
          saveState(); if (typeof renderGoals === 'function') renderGoals();
          return { ok: true, msg: `Restored the goal '${inv.item.text}', sir.` };
        }
        case 'restore_reminder': {
          if (!S.reminders[inv.tab]) S.reminders[inv.tab] = [];
          if (_esta(S.reminders[inv.tab], inv.item)) return _yaEsta('reminder', inv.item.title);
          S.reminders[inv.tab].push(inv.item);
          saveState(); if (typeof renderReminders === 'function') renderReminders(inv.tab);
          return { ok: true, msg: `Restored the reminder '${inv.item.title}', sir.` };
        }
        case 'restore_wishlist': {
          if (_esta(S.wishlist, inv.item)) return _yaEsta('wishlist item', inv.item.name);
          S.wishlist.push(inv.item);
          saveState(); if (typeof renderWishlist === 'function') renderWishlist();
          return { ok: true, msg: `Restored the wishlist item '${inv.item.name}', sir.` };
        }
        case 'restore_transaction': {
          const ya = (S.transactions || []).find(x => x && x.id === inv.item.id);
          if (ya) return _yaEsta('transaction', ya.name);
          S.transactions.unshift(inv.item);
          if (inv.item.accountId && !inv.item.pending) { const acc = (S.accounts || []).find(x => x.id === inv.item.accountId); if (acc) acc.balance += inv.item.type === 'income' ? inv.item.amount : -inv.item.amount; }
          if (typeof snapshotNW === 'function') snapshotNW();
          saveState(); if (typeof renderFinanzasTab === 'function') renderFinanzasTab();
          return { ok: true, msg: `Restored the transaction '${inv.item.name}', sir.` };
        }
        case 'restore_habit': {
          if (!S.habitTrackers[inv.section]) S.habitTrackers[inv.section] = [];
          if (_esta(S.habitTrackers[inv.section], inv.item) || (typeof habitArchivado === 'function' && habitArchivado(inv.item.id, inv.section))) return _yaEsta('habit', inv.item.name);
          S.habitTrackers[inv.section].push(inv.item);
          saveState(); if (typeof renderHabitsCard === 'function') renderHabitsCard(inv.section);
          return { ok: true, msg: `Restored the habit '${inv.item.name}', sir.` };
        }
        case 'restore_monthly_goal': {
          if (typeof _mgSection !== 'function') return { ok: false, msg: 'Monthly goals unavailable, sir.' };
          const m = _mgSection(inv.section);
          if (!m[inv.month]) m[inv.month] = [];
          if (_esta(m[inv.month], inv.item)) return _yaEsta('monthly goal', inv.item.text);
          m[inv.month].push(inv.item);
          saveState(); if (typeof renderQObjForTab === 'function') renderQObjForTab(inv.section);
          return { ok: true, msg: `Restored the monthly goal '${inv.item.text}', sir.` };
        }
        case 'restore_quarterly': {
          const p = _periodoDe(inv.periodId);
          if (!p) return { ok: false, msg: 'No quarter set up yet, sir.' };
          if (_esta(p.objectives, inv.item)) return _yaEsta('quarterly objective', inv.item.text);
          p.objectives.push(inv.item);
          saveState(); if (typeof renderQuarterlyObjectives === 'function') renderQuarterlyObjectives();
          return { ok: true, msg: `Restored the quarterly objective '${inv.item.text}', sir.` };
        }
        case 'restore_memory': {
          if (!S.jarvisMemory) S.jarvisMemory = [];
          if (_esta(S.jarvisMemory, inv.item)) return _yaEsta('memory', inv.item.text);
          const idx = Math.min(inv.idx == null ? S.jarvisMemory.length : inv.idx, S.jarvisMemory.length);
          S.jarvisMemory.splice(idx, 0, inv.item);
          saveState();
          return { ok: true, msg: `Restored the memory '${inv.item.text}', sir.` };
        }
        case 'restore_project': {
          if (!window.Proyectos) return { ok: false, msg: 'Projects unavailable, sir.' };
          const arr = window.Proyectos.get(inv.tab);
          if (window.Proyectos.findById(inv.tab, inv.node.id)) return _yaEsta('project', inv.node.label);
          let placed = false;
          if (inv.parentId) { const parent = window.Proyectos.findById(inv.tab, inv.parentId); if (parent) { parent.children = parent.children || []; parent.children.push(inv.node); placed = true; } }
          if (!placed) arr.push(inv.node);
          window.Proyectos.save(inv.tab);
          return { ok: true, msg: `Restored the project '${inv.node.label}', sir.` };
        }
        case 'delete_created': {
          switch (inv.kind) {
            case 'daily_goal': S.goals[inv.date] = (S.goals[inv.date] || []).filter(x => x.id !== inv.id); saveState(); if (typeof renderGoals === 'function') renderGoals(); break;
            case 'quarterly': { const p = _periodoDe(inv.periodId); if (p) p.objectives = p.objectives.filter(x => x.id !== inv.id); saveState(); if (typeof renderQuarterlyObjectives === 'function') renderQuarterlyObjectives(); break; }
            case 'monthly_goal': { if (typeof _mgSection !== 'function') return { ok: false, msg: 'Monthly goals unavailable, sir.' }; const m = _mgSection(inv.section); if (m[inv.month]) m[inv.month] = m[inv.month].filter(x => x.id !== inv.id); saveState(); if (typeof renderQObjForTab === 'function') renderQObjForTab(inv.section); break; }
            case 'project': if (window.Proyectos) window.Proyectos.removeById(inv.tab, inv.id); break;
            case 'habit': S.habitTrackers[inv.section] = (S.habitTrackers[inv.section] || []).filter(h => h.id !== inv.id); if (window.CMAnual) CMAnual.borrarGrupo('habitos', inv.section + '|' + inv.id); saveState(); if (typeof renderHabitsCard === 'function') renderHabitsCard(inv.section); break;
            case 'transaction': {
              const t = (S.transactions || []).find(x => x.id === inv.id);
              if (!t) return { ok: true, msg: 'That transaction is already gone, sir: nothing to undo.' };
              _txnSaldo(t, -1);   // sale con su saldo, como está ahora
              S.transactions = S.transactions.filter(x => x !== t); if (typeof snapshotNW === 'function') snapshotNW(); saveState(); if (typeof renderFinanzasTab === 'function') renderFinanzasTab(); break;
            }
            case 'wishlist': S.wishlist = (S.wishlist || []).filter(x => x.id !== inv.id); saveState(); if (typeof renderWishlist === 'function') renderWishlist(); break;
            case 'reminder': S.reminders[inv.tab] = (S.reminders[inv.tab] || []).filter(x => x.id !== inv.id); saveState(); if (typeof renderReminders === 'function') renderReminders(inv.tab); break;
            case 'memory': S.jarvisMemory = (S.jarvisMemory || []).filter(x => x.id !== inv.id); saveState(); break;
            case 'capture': S.capturas = (S.capturas || []).filter(x => x.id !== inv.id); saveState(); break;
            default: return { ok: false, msg: "I couldn't undo that, sir." };
          }
          return { ok: true, msg: 'Removed what I created, sir.' };
        }
        case 'toggle_back': {
          switch (inv.kind) {
            case 'daily_goal': { const it = ((S.goals || {})[inv.date] || []).concat(...Object.values(S.goals || {})).find(x => x && x.id === inv.id); if (!it) return _yaNoEsta('goal'); it.done = inv.prevValue; if (inv.prevEnProceso && !it.done) it.enProceso = true; saveState(); if (typeof renderGoals === 'function') renderGoals(); return { ok: true, msg: `Reverted the goal '${it.text}', sir.` }; }
            case 'quarterly': { const p = (S.quarterlyObjectives && S.quarterlyObjectives.periods || []).find(x => x.id === inv.periodId); const it = p && p.objectives.find(x => x.id === inv.id); if (!it) return _yaNoEsta('objective'); it.done = inv.prevValue; if (inv.prevDoneAt) it.doneAt = inv.prevDoneAt; else delete it.doneAt; saveState(); if (typeof renderQuarterlyObjectives === 'function') renderQuarterlyObjectives(); return { ok: true, msg: `Reverted the quarterly objective '${it.text}', sir.` }; }
            case 'monthly_goal': { if (typeof _mgSection !== 'function') return { ok: false, msg: 'Monthly goals unavailable, sir.' }; const m = _mgSection(inv.section); const it = ((m && m[inv.month]) || []).find(x => x.id === inv.id); if (!it) return _yaNoEsta('monthly goal'); it.done = inv.prevValue; saveState(); if (typeof renderQObjForTab === 'function') renderQObjForTab(inv.section); return { ok: true, msg: `Reverted the monthly goal '${it.text}', sir.` }; }
            case 'task': { if (!window.Proyectos) return { ok: false, msg: 'Projects unavailable, sir.' }; const node = window.Proyectos.findById(inv.tab, inv.id); if (!node) return _yaNoEsta('task'); node.done = inv.prevValue; window.Proyectos.save(inv.tab); return { ok: true, msg: `Reverted the task '${node.label}', sir.` }; }
            case 'habit_day': { const habit = (typeof _getHabits === 'function' ? _getHabits(inv.section) : []).find(h => h.id === inv.habitId); if (!habit) return _yaNoEsta('habit'); habit.days = habit.days || {}; if (habit.days[inv.date] !== (inv.newValue || 'done')) return { ok: true, msg: `The habit '${habit.name}' changed after I marked it, sir. I left it as it is.` };   /* deshacer-habito-solo-si-sigue (el chat marca siempre 'done') */ if (inv.prevValue == null) delete habit.days[inv.date]; else habit.days[inv.date] = inv.prevValue; saveState(); if (typeof renderHabitCal === 'function') renderHabitCal(inv.section); if (typeof renderHabitsCard === 'function') renderHabitsCard(inv.section); return { ok: true, msg: `Reverted the habit '${habit.name}', sir.` }; }
            case 'law_subject': { const y = (S.lawProgress && S.lawProgress.years || []).find(x => x.id === inv.yearId); const sub = y && y.subjects.find(x => x.id === inv.subId); if (!sub) return _yaNoEsta('subject'); if (window.Correlativas) { if (inv.prevValue) Correlativas.aprobarMateria(sub.id, null, null, { sinOpcion: true }); else Correlativas.desaprobarMateria(sub.id); }   // el camino normal: fecha de aprobación y final vinculado
            else { sub.done = inv.prevValue; saveState(); if (typeof renderLawProgress === 'function') renderLawProgress(); }
            return { ok: true, msg: `Reverted the subject '${sub.name}', sir.` }; }
            default: return { ok: false, msg: "I couldn't undo that, sir." };
          }
        }
        default:
          return { ok: false, msg: "I couldn't undo that, sir." };
      }
    } catch (e) {
      console.error('[JARVIS_BRAIN] undo', e);
      return { ok: false, msg: "I couldn't undo that, sir." };
    }
  }

  /* ── Catálogo de acciones (para el prompt) ── */
  const ACTIONS_HELP = [
    'NOTA: toda acción delete_*  requiere confirm:true — pedí confirmación en lenguaje natural al usuario y esperá su sí antes de reintentar con confirm:true.',
    'switch_tab {tab}  — tab: vida|finanzas|salud|conocimiento|ia',
    'set_theme {theme}  — theme: original|bloomberg|amber(ámbar)|radar|infrared(infrarrojo)',
    'add_daily_goal {text, when?(today|tomorrow), priority?(high|medium|low)}',
    'complete_daily_goal {search}  — busca en metas de hoy y de mañana',
    'delete_daily_goal {search}  — busca en metas de hoy y de mañana',
    'toggle_quarterly {search}  — marca/desmarca un objetivo del trimestre activo',
    'add_quarterly {text, category?(Vida|Economía|Facultad|Conocimiento|Entrenamiento|IA)}',
    'delete_quarterly {search}',
    'add_monthly_goal {text, section?(vida|finanzas|salud|conocimiento|ia), month?(YYYY-MM)}',
    'complete_monthly_goal {search, section?(vida|finanzas|salud|conocimiento|ia)}',
    'add_project {tab, name}',
    'complete_task {search}',
    'mark_habit {search, status?(done|partial|missed|rest)}',
    'add_habit {section, name, emoji?}',
    'add_transaction {name, type(income|expense), amount(>0), currency (ARS|USD, only if the user said it, never guess it; optional), account (ask the user which one if they have more than one)}',
    'add_wishlist {name, amount, currency?}',
    'add_reminder {tab, title, datetime(YYYY-MM-DDTHH:MM), priority?(critical|high|medium|low)}',
    'log_bodyweight {value, unit?(kg|lb)}',
    'log_sleep {hours?, bedtime?(HH:MM), waketime?(HH:MM)}  — registra el sueño de hoy',
    'set_wellness {metric(energia|animo|dolor|estres|calidad_sueno), value(1-5)}  — bienestar de hoy',
    'toggle_law_subject {search}',
    'delete_reminder {search}',
    'delete_wishlist {search}',
    'delete_transaction {search}  — revierte el saldo de la cuenta',
    'delete_habit {search}',
    'delete_project {search}  — borra el proyecto o subtarea (y su contenido)',
    'delete_monthly_goal {search, section?}',
    'remember {text}  — guarda un hecho para recordar siempre (ej: "acordate que prefiero entrenar a la mañana"). Sincroniza entre dispositivos.',
    'forget {search}  — borra una memoria guardada, buscando por texto',
    'capture {text}  — guarda una idea/nota rápida para el inbox del segundo cerebro',
    'start_timer {minutes, label?}  — inicia un timer hablado (minutes puede ser fraccionario)',
    'cancel_timer {search?}  — cancela un timer por label, o el último si no se especifica',
    'start_pomodoro {}  — inicia el Pomodoro (fases fijas, sin duración custom)',
    'undo_last {}  — deshace la última acción reversible del log de auditoría',
    'close_day {}  — cierre del día: resume y ofrece pasar pendientes a mañana',
    'report_balance {}  — informa el saldo de las cuentas (respuesta con plantilla fija, no necesitás redactar el reply)',
    'report_goals_today {}  — informa cuántas metas de hoy están completadas (respuesta con plantilla fija, no necesitás redactar el reply)',
    'report_habits {}  — informa cuántos hábitos están marcados hoy (respuesta con plantilla fija, no necesitás redactar el reply)'
  ].join('\n- ');

  /* ── Ejecutor de acciones ── */
  function execute(action, a) {
    a = a || {};
    try {
      switch (action) {
        case 'switch_tab': {
          const btn = document.querySelector(`.nav-btn[data-tab="${_norm(a.tab)}"]`);
          if (!btn) return { ok: false, msg: 'Unknown section, sir.' };
          btn.click(); return { ok: true };
        }
        case 'set_theme': {
          const th = THEMES[_norm(a.theme)];
          if (th === undefined) return { ok: false, msg: 'Unknown theme, sir.' };
          if (typeof applyTheme === 'function') applyTheme(th);
          return { ok: true };
        }
        case 'add_daily_goal': {
          const date = a.when === 'tomorrow' ? (typeof getTomorrow === 'function' ? getTomorrow() : _today()) : _today();
          if (!S.goals[date]) S.goals[date] = [];
          const ng = { id: uid(), text: a.text || '', done: false, priority: a.priority || 'medium', time: null };
          S.goals[date].push(ng);
          saveState(); if (typeof renderGoals === 'function') renderGoals();
          _logAudit(a, action, `Agregó meta diaria: ${ng.text}`, { type: 'delete_created', kind: 'daily_goal', date, id: ng.id });
          return { ok: true };
        }
        case 'complete_daily_goal': {
          const td = _today(), tm = (typeof getTomorrow === 'function' ? getTomorrow() : td);
          let date = td, f = _find(S.goals[td] || [], a.search, 'text');
          if (!f) { f = _find(S.goals[tm] || [], a.search, 'text'); if (f) date = tm; }
          if (!f) return { ok: false, msg: "I couldn't find that goal, sir." };
          if (!f.item.done) {
            const eraProceso = CMDeadlines.tareaEnProceso(f.item);
            f.item.done = true; delete f.item.enProceso; saveState(); if (typeof renderGoals === 'function') renderGoals();   // hecha le gana a «en proceso»
            _logAudit(a, action, `Completó meta diaria: ${f.item.text}`, { type: 'toggle_back', kind: 'daily_goal', date, id: f.item.id, prevValue: false, ...(eraProceso ? { prevEnProceso: true } : {}) });
          }
          return { ok: true };
        }
        case 'delete_daily_goal': {
          const td = _today(), tm = (typeof getTomorrow === 'function' ? getTomorrow() : td);
          let date = td, f = _elegido(S.goals[td] || [], a, 'text');
          if (!f) { f = _elegido(S.goals[tm] || [], a, 'text'); if (f) date = tm; }
          if (!f) return { ok: false, msg: "I couldn't find that goal, sir." };
          if (!a.confirm) return _preguntar(f.item, f.item.text, `Shall I delete the goal '${f.item.text}', sir?`);
          const inverso = borrarMeta(date, f.idx);
          _logAudit(a, action, `Borró meta diaria: ${inverso.item.text}`, inverso);
          return { ok: true };
        }
        case 'toggle_quarterly': {
          const p = _activePeriod();
          if (!p) return { ok: false, msg: 'No quarter set up yet, sir.' };
          const f = _find(p.objectives, a.search, 'text');
          if (!f) return { ok: false, msg: "I couldn't find that quarterly objective, sir." };
          const prevValue = !!f.item.done, prevDoneAt = f.item.doneAt || null;
          if (typeof toggleQObj === 'function') toggleQObj(p.id, f.item.id);
          else { f.item.done = !f.item.done; saveState(); if (typeof renderQuarterlyObjectives === 'function') renderQuarterlyObjectives(); }
          _logAudit(a, action, `Cambió objetivo trimestral: ${f.item.text} → ${f.item.done ? 'hecho' : 'pendiente'}`, { type: 'toggle_back', kind: 'quarterly', periodId: p.id, id: f.item.id, prevValue, prevDoneAt });
          return { ok: true, done: f.item.done };
        }
        case 'add_quarterly': {
          const p = _activePeriod();
          if (!p) return { ok: false, msg: 'No quarter set up yet, sir.' };
          const nq = { id: _idObj(), text: a.text || '', done: false, category: a.category || null };
          p.objectives.push(nq);
          saveState(); if (typeof renderQuarterlyObjectives === 'function') renderQuarterlyObjectives();
          _logAudit(a, action, `Agregó objetivo trimestral: ${nq.text}`, { type: 'delete_created', kind: 'quarterly', periodId: p.id, id: nq.id });
          return { ok: true };
        }
        case 'delete_quarterly': {
          const p = _activePeriod();
          if (!p) return { ok: false, msg: 'No quarter set up yet, sir.' };
          const f = _elegido(p.objectives, a, 'text');
          if (!f) return { ok: false, msg: "I couldn't find that objective, sir." };
          if (!a.confirm) return _preguntar(f.item, f.item.text, `Shall I delete the quarterly objective '${f.item.text}', sir?`);
          const clone = _clone(f.item);
          if (typeof deleteQObj === 'function') deleteQObj(p.id, f.item.id);
          else { p.objectives.splice(f.idx, 1); saveState(); if (typeof renderQuarterlyObjectives === 'function') renderQuarterlyObjectives(); }
          _logAudit(a, action, `Borró objetivo trimestral: ${clone.text}`, { type: 'restore_quarterly', periodId: p.id, item: clone });
          return { ok: true };
        }
        case 'add_monthly_goal': {
          const mk = a.month || _today().slice(0, 7);
          let sec = _norm(a.section || a.tab || 'vida'); if (!TABS.includes(sec)) sec = 'vida';
          if (typeof _mgSection !== 'function') return { ok: false, msg: 'Monthly goals unavailable, sir.' };
          const m = _mgSection(sec);
          if (!m[mk]) m[mk] = [];
          const g = m[mk];
          const ng = { id: _idObj(), text: a.text || '', done: false };
          g.push(ng);
          saveState();
          if (typeof renderQObjForTab === 'function') renderQObjForTab(sec);
          if (window.JARVIS_INTEL) try { JARVIS_INTEL.renderCard(sec); } catch (e) {}
          _logAudit(a, action, `Agregó meta mensual: ${ng.text}`, { type: 'delete_created', kind: 'monthly_goal', section: sec, month: mk, id: ng.id });
          return { ok: true };
        }
        case 'complete_monthly_goal': {
          if (typeof _mgSection !== 'function') return { ok: false, msg: 'Monthly goals unavailable, sir.' };
          const mk2 = a.month || _today().slice(0, 7);
          const sec0 = _norm(a.section || a.tab || '');
          const secs = TABS.includes(sec0) ? [sec0] : TABS;
          for (const s of secs) {
            const m = _mgSection(s);
            const f = _find((m && m[mk2]) || [], a.search, 'text');
            if (f) {
              if (!f.item.done) {
                f.item.done = true; saveState(); if (typeof renderQObjForTab === 'function') renderQObjForTab(s); if (window.JARVIS_INTEL) try { JARVIS_INTEL.renderCard(s); } catch (e) {}
                _logAudit(a, action, `Completó meta mensual: ${f.item.text}`, { type: 'toggle_back', kind: 'monthly_goal', section: s, month: mk2, id: f.item.id, prevValue: false });
              }
              return { ok: true };
            }
          }
          return { ok: false, msg: "I couldn't find that monthly goal, sir." };
        }
        case 'add_project': {
          if (!window.PROY_VOICE) return { ok: false, msg: 'Projects unavailable, sir.' };
          let tab = _norm(a.tab); if (!TABS.includes(tab)) tab = 'vida';
          PROY_VOICE.addProject(tab, a.name || a.label || '');
          const arr = window.Proyectos ? window.Proyectos.get(tab) : [];
          const created = arr[arr.length - 1];
          if (created) _logAudit(a, action, `Agregó proyecto: ${created.label}`, { type: 'delete_created', kind: 'project', tab, id: created.id });
          return { ok: true };
        }
        case 'complete_task': {
          if (!window.PROY_VOICE) return { ok: false, msg: 'Projects unavailable, sir.' };
          const found = _findProjectNode(a.search || a.name || '', true);
          const r = PROY_VOICE.completeTask(a.search || a.name || '');
          if (!r) return { ok: false, msg: "I couldn't find that task, sir." };
          if (found) _logAudit(a, action, `Completó tarea: ${r}`, { type: 'toggle_back', kind: 'task', tab: found.tab, id: found.node.id, prevValue: false });
          return { ok: true };
        }
        case 'mark_habit': {
          if (!window.PROY_VOICE) return { ok: false, msg: 'Habits unavailable, sir.' };
          const status = a.status || 'done';
          const today = getActiveDate ? getActiveDate() : _today();
          const foundHabit = _findHabitByName(a.search || a.name || '');
          const prevValue = foundHabit ? (foundHabit.habit.days || {})[today] : undefined;
          const r = PROY_VOICE.markHabit(a.search || a.name || '', status);
          if (!r) return { ok: false, msg: "I couldn't find that habit, sir." };
          if (foundHabit) _logAudit(a, action, `Marcó hábito '${r}' como ${status}`, { type: 'toggle_back', kind: 'habit_day', section: foundHabit.sec, habitId: foundHabit.habit.id, date: today, prevValue: prevValue == null ? null : prevValue, newValue: (foundHabit.habit.days || {})[today] });
          return { ok: true };
        }
        case 'add_habit': {
          let sec = _norm(a.section); if (!TABS.includes(sec)) sec = 'vida';
          if (!S.habitTrackers[sec]) S.habitTrackers[sec] = [];
          const nh = { id: uid(), name: a.name || '', emoji: a.emoji || '📌', days: {} };
          S.habitTrackers[sec].push(nh);
          saveState();
          if (typeof renderHabitsCard === 'function') renderHabitsCard(sec);
          if (typeof renderHabitCal === 'function') renderHabitCal(sec);
          _logAudit(a, action, `Agregó hábito: ${nh.name}`, { type: 'delete_created', kind: 'habit', section: sec, id: nh.id });
          return { ok: true };
        }
        case 'add_transaction': {
          const amt = parseFloat(a.amount);
          if (!isFinite(amt) || amt <= 0) return { ok: false, msg: 'I need an amount greater than zero, sir.' };
          // La cuenta nunca se elige en silencio: si no se nombró (o no existe) y hay más de una, se pregunta.
          const accs = S.accounts || [], accNames = accs.slice(0, 8).map(x => x.name).join(', ');
          let acc0 = null;
          if (a._accId) { acc0 = accs.find(x => x.id === a._accId); if (!acc0) return { ok: false, msg: "I couldn't find that account anymore, sir: nothing was added." }; }
          else if (a.account) { const af = _find(accs, a.account, 'name'); if (!af) return { ok: false, msg: `I couldn't find an account called '${a.account}', sir. Which one: ${accNames}?` }; acc0 = af.item; }
          else if (accs.length === 1) acc0 = accs[0];
          else if (accs.length > 1) return { ok: false, msg: `From which account, sir? ${accNames}.` };
          const accId = acc0 ? acc0.id : null;
          // Sin moneda son pesos, salvo que la cuenta sea de otra: ahí no se asume nada y se pregunta. voz-movimiento-sin-moneda-pregunta
          if (!a.currency && acc0 && acc0.currency && acc0.currency !== 'ARS') return { ok: false, ask_currency: true, confirmArgs: { _accId: accId }, msg: `The account '${acc0.name}' is in ${acc0.currency}, sir. Is that pesos or dollars?` };
          const cur = a.currency ? String(a.currency).toUpperCase() : 'ARS';
          if (acc0 && acc0.currency && cur !== acc0.currency) return { ok: false, msg: `The account '${acc0.name}' is in ${acc0.currency}, not ${cur}, sir. Which account should I use?` };
          const nt = { id: uid(), date: _today(), name: a.name || '', type: a.type === 'income' ? 'income' : 'expense', amount: amt, currency: cur, accountId: accId, category: (() => { if (typeof ensureTxnCategories === 'function') ensureTxnCategories(); const q = _norm(a.category); const es = q && S.txnCategories ? Object.entries(S.txnCategories) : []; const hit = es.find(([id, c]) => _norm(c.label) === q || _norm(id) === q) || es.find(([id, c]) => _norm(c.label).includes(q) || q.includes(_norm(c.label))); return hit ? hit[0] : ''; })() };
          if (accId) { const acc = (S.accounts || []).find(x => x.id === accId); if (acc) { acc.balance += nt.type === 'income' ? amt : -amt; if (typeof snapshotNW === 'function') snapshotNW(); } }
          if (typeof marcarPorCategoria === 'function') marcarPorCategoria(nt);
          S.transactions.unshift(nt);
          saveState(); if (typeof renderFinanzasTab === 'function') renderFinanzasTab();
          _logAudit(a, action, `Agregó movimiento: ${nt.name}`, { type: 'delete_created', kind: 'transaction', id: nt.id, accountId: nt.accountId, txnType: nt.type, amount: nt.amount });
          return { ok: true };
        }
        case 'add_wishlist': {
          const nw = { id: uid(), name: a.name || '', amount: parseFloat(a.amount) || 0, currency: a.currency || 'ARS' };
          S.wishlist.push(nw);
          saveState(); if (typeof renderWishlist === 'function') renderWishlist();
          _logAudit(a, action, `Agregó objetivo de adquisición: ${nw.name}`, { type: 'delete_created', kind: 'wishlist', id: nw.id });
          return { ok: true };
        }
        case 'add_reminder': {
          let tab = _norm(a.tab); if (!TABS.includes(tab)) tab = 'vida';
          if (!S.reminders[tab]) S.reminders[tab] = [];
          const nr = { id: uid(), title: a.title || '', datetime: a.datetime || '', priority: a.priority || 'medium' };
          S.reminders[tab].push(nr);
          saveState(); if (typeof renderReminders === 'function') renderReminders(tab);
          _logAudit(a, action, `Agregó recordatorio: ${nr.title}`, { type: 'delete_created', kind: 'reminder', tab, id: nr.id });
          return { ok: true };
        }
        case 'log_bodyweight': {
          const v = parseFloat(a.value);
          if (isNaN(v)) return { ok: false, msg: 'I need a valid weight, sir.' };
          const date = _today();
          const antes = (S.bodyWeight || []).find(e => e.date === date);
          S.bodyWeight = (S.bodyWeight || []).filter(e => e.date !== date);
          // peso-id-fijo: un registro por día también entre equipos; el que ya había de hoy conserva su id.
          // peso-en-su-unidad: el registro del día conserva su unidad y lo dictado se convierte; dictado sin unidad,
          // está en la del registro (peso-sin-unidad). Si cambiaban valor y unidad, la
          // combinación (campo por campo) podía dejar el número de un equipo con la unidad del otro.
          const unidad = antes ? antes.unit || 'kg' : a.unit || 'kg', dicha = a.unit || unidad, enLb = u => /^(lb|libra|pound)/i.test(u || '');
          const valor = enLb(dicha) === enLb(unidad) ? v : Math.round((enLb(dicha) ? v * 0.45359237 : v / 0.45359237) * 10) / 10;
          S.bodyWeight.push({ id: (antes && antes.id) || 'bw-' + date, date, value: valor, unit: unidad });
          S.bodyWeight.sort((x, y) => x.date.localeCompare(y.date));
          saveState(); if (typeof renderBodyWeight === 'function') renderBodyWeight();
          if (!antes || antes.value !== valor) _logAudit(a, action, `Registró peso: ${v}${dicha}`, null);
          return { ok: true };
        }
        case 'log_sleep': {
          const date = _today();
          if (!S.sleepLog) S.sleepLog = {};
          if (!S.sleepLog[date]) S.sleepLog[date] = {};
          const foto = () => JSON.stringify([S.sleepLog[date].hours, S.sleepLog[date].bedtime, S.sleepLog[date].waketime]), antes = foto();
          if (a.hours != null) { const h = parseFloat(a.hours); if (!isNaN(h)) S.sleepLog[date].hours = h; }
          if (a.bedtime) S.sleepLog[date].bedtime = a.bedtime;
          if (a.waketime) S.sleepLog[date].waketime = a.waketime;
          if (typeof _habitSleepSyncAll === 'function' && _habitSleepSyncAll(null, 1) && typeof renderHabitsCard === 'function') ['vida', 'salud', 'conocimiento'].forEach(sec => renderHabitsCard(sec));
          saveState(); if (typeof renderSleepTracker === 'function') renderSleepTracker();
          if (foto() !== antes) _logAudit(a, action, `Registró sueño (${date})`, null);
          return { ok: true };
        }
        case 'set_wellness': {
          const date = _today();
          if (!S.sleepLog) S.sleepLog = {};
          if (!S.sleepLog[date]) S.sleepLog[date] = {};
          if (!S.sleepLog[date].wellness) S.sleepLog[date].wellness = {};
          const M = { energia: 'energy', energy: 'energy', animo: 'mood', humor: 'mood', mood: 'mood', dolor: 'pain', pain: 'pain', estres: 'stress', stress: 'stress', sueno: 'sleepQuality', calidad: 'sleepQuality', calidad_sueno: 'sleepQuality', sleepquality: 'sleepQuality', sleep: 'sleepQuality' };
          const key = M[_norm(a.metric).replace(/\s+/g, '_')] || M[_norm(a.metric)];
          const val = parseInt(a.value, 10);
          if (!key || isNaN(val)) return { ok: false, msg: 'Which metric and value from 1 to 5, sir?' };
          const antes = S.sleepLog[date].wellness[key];
          S.sleepLog[date].wellness[key] = Math.max(1, Math.min(5, val));
          saveState(); if (typeof renderSleepTracker === 'function') renderSleepTracker();
          if (S.sleepLog[date].wellness[key] !== antes) _logAudit(a, action, `Bienestar: ${key} = ${S.sleepLog[date].wellness[key]}`, null);
          return { ok: true };
        }
        case 'toggle_law_subject': {
          let found = null;
          (S.lawProgress && S.lawProgress.years || []).forEach(y => {
            if (found) return;
            const f = _find(y.subjects, a.search, 'name');
            if (f) found = { yearId: y.id, subId: f.item.id, item: f.item };
          });
          if (!found) return { ok: false, msg: "I couldn't find that subject, sir." };
          const prevValue = !!found.item.done;
          if (typeof toggleLawSubject === 'function') toggleLawSubject(found.yearId, found.subId);
          _logAudit(a, action, `Cambió materia: ${found.item.name} → ${found.item.done ? 'aprobada' : 'pendiente'}`, { type: 'toggle_back', kind: 'law_subject', yearId: found.yearId, subId: found.subId, prevValue });
          return { ok: true };
        }
        case 'delete_reminder': {
          for (const tab of TABS) {
            const f = _elegido((S.reminders && S.reminders[tab]) || [], a, 'title');
            if (f) {
              if (!a.confirm) return _preguntar(f.item, f.item.title, `Shall I delete the reminder '${f.item.title}', sir?`);
              const clone = _clone(f.item);
              if (typeof deleteReminder === 'function') deleteReminder(tab, f.item.id);
              else { S.reminders[tab].splice(f.idx, 1); saveState(); if (typeof renderReminders === 'function') renderReminders(tab); }
              _logAudit(a, action, `Borró recordatorio: ${clone.title}`, { type: 'restore_reminder', tab, item: clone });
              return { ok: true };
            }
          }
          return { ok: false, msg: "I couldn't find that reminder, sir." };
        }
        case 'delete_wishlist': {
          const f = _elegido(S.wishlist || [], a, 'name');
          if (!f) return { ok: false, msg: "I couldn't find that wishlist item, sir." };
          if (!a.confirm) return _preguntar(f.item, f.item.name, `Shall I delete the wishlist item '${f.item.name}', sir?`);
          const clone = _clone(f.item);
          S.wishlist.splice(f.idx, 1); saveState(); if (typeof renderWishlist === 'function') renderWishlist();
          _logAudit(a, action, `Borró objetivo de adquisición: ${clone.name}`, { type: 'restore_wishlist', item: clone });
          return { ok: true };
        }
        case 'delete_transaction': {
          const f = _elegido(S.transactions || [], a, 'name');
          if (!f) return { ok: false, msg: "I couldn't find that transaction, sir." };
          // Atados a una compra con tarjeta, un reintegro, un reparto o un gasto que cubre otra persona (type 'cover', mueve también
          // su cuenta «A cobrar»): borrarlos sueltos descuadra la tarjeta o las cuentas.
          if (f.item.cardChargeId || f.item.refundOf || f.item.refund || f.item.repartoId || f.item.type === 'cover') return { ok: false, msg: `'${f.item.name}' is tied to a card purchase, a refund, a split expense or a cost someone else covers, sir: please delete it from Finanzas so the card and the accounts stay right.` };
          if (!a.confirm) return _preguntar(f.item, f.item.name, `Shall I delete the transaction '${f.item.name}', sir?`);
          const clone = _clone(f.item);
          const txn = f.item;
          // un gasto programado (pending) todavía no salió de la cuenta: no hay nada que devolver
          if (txn.accountId && !txn.pending) { const acc = (S.accounts || []).find(x => x.id === txn.accountId); if (acc) acc.balance -= txn.type === 'income' ? txn.amount : -txn.amount; }
          S.transactions = S.transactions.filter(x => x.id !== txn.id);
          if (typeof snapshotNW === 'function') snapshotNW();
          saveState(); if (typeof renderFinanzasTab === 'function') renderFinanzasTab();
          _logAudit(a, action, `Borró movimiento: ${clone.name}`, { type: 'restore_transaction', item: clone });
          return { ok: true };
        }
        case 'delete_habit': {
          for (const sec of TABS) {
            const f = _elegido((S.habitTrackers && S.habitTrackers[sec]) || [], a, 'name');
            if (f) {
              if (!a.confirm) return _preguntar(f.item, f.item.name, `Shall I delete the habit '${f.item.name}', sir?`);
              const clone = _clone(f.item);
              S.habitTrackers[sec] = S.habitTrackers[sec].filter(h => h.id !== f.item.id);
              if (window.CMAnual) CMAnual.borrarGrupo('habitos', sec + '|' + f.item.id);   // también sus días de años archivados
              if (typeof _habitActiveId !== 'undefined' && _habitActiveId[sec] === f.item.id) _habitActiveId[sec] = (S.habitTrackers[sec][0] || {}).id || null;
              saveState(); if (typeof renderHabitsCard === 'function') renderHabitsCard(sec);
              _logAudit(a, action, `Borró hábito: ${clone.name}`, { type: 'restore_habit', section: sec, item: clone });
              return { ok: true };
            }
          }
          return { ok: false, msg: "I couldn't find that habit, sir." };
        }
        case 'delete_project': {
          if (!window.PROY_VOICE || !PROY_VOICE.deleteProject || !window.Proyectos) return { ok: false, msg: 'Projects unavailable, sir.' };
          const found = a._id == null ? _findProjectNode(a.search || a.name || '') : _projectNodeById(a._id);
          if (!found) return { ok: false, msg: "I couldn't find that project, sir." };
          if (!a.confirm) return _preguntar(found.node, found.node.label, `Shall I delete the project '${found.node.label}', sir?`);
          const clone = _clone(found.node), r = found.node.label;
          if (typeof showToast === 'function') showToast(`🎙️ [diag] Voz borró proyecto: "${r}"`, 8000);
          window.Proyectos.removeById(found.tab, found.node.id);   // por id: PROY_VOICE.deleteProject vuelve a buscar por texto
          if (window.JARVIS) try { JARVIS.onDeleteProject(); } catch (e) {}
          _logAudit(a, action, `Borró proyecto: ${r}`, { type: 'restore_project', tab: found.tab, parentId: found.parentId, node: clone });
          return { ok: true };
        }
        case 'delete_monthly_goal': {
          if (typeof _mgSection !== 'function') return { ok: false, msg: 'Monthly goals unavailable, sir.' };
          const mk3 = a.month || _today().slice(0, 7);
          const sec1 = _norm(a.section || a.tab || '');
          const secs2 = TABS.includes(sec1) ? [sec1] : TABS;
          for (const s of secs2) {
            const m = _mgSection(s);
            const f = _elegido((m && m[mk3]) || [], a, 'text');
            if (f) {
              if (!a.confirm) return _preguntar(f.item, f.item.text, `Shall I delete the monthly goal '${f.item.text}', sir?`);
              const clone = _clone(f.item);
              m[mk3].splice(f.idx, 1); saveState(); if (typeof renderQObjForTab === 'function') renderQObjForTab(s); if (window.JARVIS_INTEL) try { JARVIS_INTEL.renderCard(s); } catch (e) {}
              _logAudit(a, action, `Borró meta mensual: ${clone.text}`, { type: 'restore_monthly_goal', section: s, month: mk3, item: clone });
              return { ok: true };
            }
          }
          return { ok: false, msg: "I couldn't find that monthly goal, sir." };
        }
        case 'remember': {
          const text = (a.text || '').toString().trim();
          if (!text) return { ok: false, msg: 'What should I remember, sir?' };
          if (!S.jarvisMemory) S.jarvisMemory = [];
          const nm = { id: uid(), text, fecha: _today() };
          S.jarvisMemory.push(nm);
          saveState();
          _logAudit(a, action, `Guardó memoria: ${nm.text}`, { type: 'delete_created', kind: 'memory', id: nm.id });
          return { ok: true };
        }
        case 'forget': {
          if (!S.jarvisMemory) S.jarvisMemory = [];
          const f = _find(S.jarvisMemory, a.search, 'text');
          if (!f) return { ok: false, msg: "I couldn't find that memory, sir." };
          const clone = _clone(f.item);
          S.jarvisMemory.splice(f.idx, 1);
          saveState();
          _logAudit(a, action, `Olvidó memoria: ${clone.text}`, { type: 'restore_memory', item: clone, idx: f.idx });
          return { ok: true };
        }
        case 'capture': {
          const text = (a.text || '').toString().trim();
          if (!text) return { ok: false, msg: 'What should I capture, sir?' };
          if (!S.capturas) S.capturas = [];
          const nc = { id: uid(), text, fecha: _today() };
          S.capturas.push(nc);
          saveState();
          _logAudit(a, action, `Capturó idea: ${nc.text}`, { type: 'delete_created', kind: 'capture', id: nc.id });
          return { ok: true, msg: 'Captured, sir.' };
        }
        case 'start_timer': {
          const minutes = parseFloat(a.minutes);
          if (isNaN(minutes) || minutes <= 0) return { ok: false, msg: 'I need a valid number of minutes, sir.' };
          const label = (a.label || '').toString().trim() || 'Timer';
          const id = uid();
          const endsAt = Date.now() + minutes * 60000;
          const timer = { id, label, endsAt, handle: null };
          timer.handle = setTimeout(() => {
            const idx = _timers.findIndex(t => t.id === id);
            if (idx !== -1) _timers.splice(idx, 1);
            if (typeof showToast === 'function') showToast('⏰ ' + label + ' terminado', 10000);
            if (window.JARVIS && JARVIS.speak) JARVIS.speak('Sir, your timer is up.', { dynamic: true });   // sin la etiqueta: viene en español y se ve en el aviso
          }, minutes * 60000);
          _timers.push(timer);
          return { ok: true, msg: `Timer set for ${minutes} minutes, sir.` };
        }
        case 'cancel_timer': {
          if (!_timers.length) return { ok: false, msg: 'No timers running, sir.' };
          let idx = -1;
          if (a.search) {
            const f = _find(_timers, a.search, 'label');
            if (f) idx = f.idx;
          } else {
            idx = _timers.length - 1;
          }
          if (idx === -1) return { ok: false, msg: "I couldn't find that timer, sir." };
          const t = _timers[idx];
          clearTimeout(t.handle);
          _timers.splice(idx, 1);
          return { ok: true, msg: `Cancelled the '${t.label}' timer, sir.` };
        }
        case 'start_pomodoro': {
          if (!window.Pomodoro) return { ok: false, msg: 'Pomodoro unavailable, sir.' };
          window.Pomodoro.start();
          return { ok: true };
        }
        case 'undo_last': {
          const log = auditLog();
          let idx = -1;
          for (let i = log.length - 1; i >= 0; i--) { if (log[i] && !log[i].undone) { idx = i; break; } }
          if (idx === -1) return { ok: false, msg: 'Nothing to undo, sir.' };
          const entry = log[idx];
          if (!entry.inverse) return { ok: false, msg: "I can't undo that last one, sir." };   // nunca se deshace en su lugar una acción anterior (voz-deshacer-solo-lo-ultimo)
          const r = _applyInverse(entry.inverse);
          if (!r.ok) return { ok: false, msg: r.msg || "I couldn't undo that, sir." };
          entry.undone = true;
          _auditSave(log);
          return { ok: true, msg: r.msg || 'Undone, sir.' };
        }
        case 'close_day': {
          const today = _today();
          const tomorrow = (typeof getTomorrow === 'function') ? getTomorrow() : _addDays(today, 1);
          const dg = (S.goals && S.goals[today]) || [];
          const doneCount = dg.filter(g => g.done).length;
          const totalCount = dg.filter(CMDeadlines.tareaCuenta).length;   // en proceso: ni hecha ni no hecha (igual pasan a mañana, conservándolo)
          const pending = dg.filter(g => !g.done);
          const unmarkedHabits = [];
          TABS.forEach(sec => {
            ((S.habitTrackers && S.habitTrackers[sec]) || []).forEach(h => {
              if (!(h.days || {})[today]) unmarkedHabits.push(h.name);
            });
          });
          const bits = [`Goals today: ${doneCount}/${totalCount} done.`];
          if (unmarkedHabits.length) bits.push(`Unmarked habits: ${unmarkedHabits.slice(0, 5).join(', ')}.`);
          const summaryMsg = bits.join(' ');
          const N = pending.length, M = pending.filter(g => !CMDeadlines.tareaCuenta(g)).length, nC = N - M, enProc = M ? ` (and ${M} in progress)` : '';   // se mueven todas las no hechas; el texto separa las que cuentan de las en proceso
          if (N > 0) {
            if (!a.confirm) return { ok: false, confirm_required: true, summary: 'move ' + N + ' goals', msg: `${summaryMsg} ${nC ? `Shall I move the ${nC} pending goals to tomorrow${enProc}, sir?` : `Shall I move the ${M} goal${M === 1 ? "" : "s"} in progress to tomorrow, sir?`}` };
            // Mismo camino que «Empujar pendientes» (app.js): una repetida se mueve y no se vuelve a crear en su día. cierre-por-voz-mueve-repetidas
            const antes = new Set((S.goals[tomorrow] || []).map(g => g.id)), items = _clone(pending), pares = [];   // pares: [id en hoy, id en mañana]
            const skips = pending.filter(g => g.repId && (S.goalRepeats || []).some(r => r.id === g.repId && !(r.skips || []).includes(today))).map(g => ({ id: g.repId, fecha: today }));
            _moverMetasPendientes(today, tomorrow);
            S.goals[tomorrow].filter(c => !antes.has(c.id)).forEach(c => {
              const libres = pending.filter(g => !pares.some(p => p[0] === g.id));
              const o = libres.find(g => g.id === c.id) || libres.find(g => g.repId && g.text === c.text) || libres.find(g => g.text === c.text);
              if (o) pares.push([o.id, c.id]);
            });
            saveState(); if (typeof renderGoals === 'function') renderGoals();
            _logAudit(a, action, `Cierre del día: movió ${N} metas a mañana`, { type: 'move_goals_back', fromDate: today, toDate: tomorrow, ids: pares.map(p => p[1]), pares, items, skips });
            return { ok: true, msg: `${summaryMsg} ${nC ? `Moved ${nC} goals to tomorrow${enProc}.` : `Moved the ${M} goal${M === 1 ? "" : "s"} in progress to tomorrow.`} Good night, sir.` };
          }
          return { ok: true, msg: `${summaryMsg} Nothing pending. Good night, sir.` };
        }
        case 'report_balance': {
          const accs = typeof visibleAccounts === 'function' ? visibleAccounts() : (S.accounts || []);
          if (!accs.length) return { ok: false, msg: 'You have no accounts set up, sir.' };
          const intros = ['You currently have:', "Here's where things stand, sir:", 'Your account balances, sir:'];
          let segments = [{ d: false, t: intros[Math.floor(Math.random() * intros.length)] + ' ' }];
          let totalARS = 0;
          accs.forEach(acc => {
            const amount = Math.round(acc.balance || 0).toLocaleString('en-US');
            segments = segments.concat(_buildSegments('{{name}}: {{amount}} {{currency}}. ', { name: acc.name, amount, currency: acc.currency }));
            if (acc.currency === 'ARS') totalARS += (+acc.balance || 0);
          });
          const closers = ['Total: {{total}} ARS, sir.', 'That brings the total to {{total}} ARS, sir.'];
          const closer = closers[Math.floor(Math.random() * closers.length)];
          segments = segments.concat(_buildSegments(closer, { total: Math.round(totalARS).toLocaleString('en-US') }));
          return { ok: true, segments };
        }
        case 'report_goals_today': {
          const dg = (S.goals && S.goals[_today()]) || [];
          const total = dg.filter(CMDeadlines.tareaCuenta).length, done = dg.filter(g => g.done).length;   // en proceso: fuera
          const variants = [
            "You've completed {{done}} of {{total}} goals today, sir.",
            '{{done}} out of {{total}} tasks are done today, sir.',
            "Today's board shows {{done}} of {{total}} completed, sir."
          ];
          return { ok: true, segments: _buildSegments(variants[Math.floor(Math.random() * variants.length)], { done, total }) };
        }
        case 'report_habits': {
          const today = _today();
          let total = 0, done = 0;
          TABS.forEach(sec => {
            _getHabits(sec).forEach(h => { total++; if ((h.days || {})[today] === 'done') done++; });
          });
          const variants = [
            '{{done}} of {{total}} habits checked off today, sir.',
            "You're at {{done}} out of {{total}} habits today, sir.",
            "Today's habit count: {{done}} of {{total}}, sir."
          ];
          return { ok: true, segments: _buildSegments(variants[Math.floor(Math.random() * variants.length)], { done, total }) };
        }
        default:
          return { ok: false, msg: 'Unknown action, sir.' };
      }
    } catch (e) {
      console.error('[JARVIS_BRAIN] ' + action, e);
      return { ok: false, msg: 'That action failed, sir.', error: String(e && e.message || e) };
    }
  }

  /* ── Motor de consulta de datos: filtros por rango/texto sobre el estado ── */
  function query(params) {
    params = params || {};
    const area = params.area;
    const from = params.from || null;
    const to = params.to || null;
    const q = params.q || '';
    const limit = params.limit || 50;
    const st = (typeof S !== 'undefined' && S) ? S : {};
    const _inRange = d => { if (!d) return false; if (from && d < from) return false; if (to && d > to) return false; return true; };
    try {
      switch (area) {
        case 'transactions': {
          let total_income = 0, total_expense = 0;
          const items = [];
          (st.transactions || []).forEach(t => {
            if (!_inRange(t.date)) return;
            if (!_qMatch(t.name, q)) return;
            if (!t.refundOf && t.type !== 'cover') { if (t.type === 'income') total_income += (+t.amount || 0); else total_expense += (+t.amount || 0); }   // reintegro: ni ingreso ni gasto (se resta abajo)
            items.push(t.refundOf ? { date: t.date, name: t.name, type: t.type, amount: t.amount, reintegro: true } : { date: t.date, name: t.name, type: t.type, amount: t.amount });
          });
          if (window.CMReintegros) {   // el reintegro resta del gasto de su compra (reintegros.js)
            const vivas = new Map((st.transactions || []).map(t => [t && t.id, t]));
            CMReintegros.partes(st).forEach(p => { const tx = vivas.get(p.txnId); if (tx && _inRange(p.date) && _qMatch(tx.name, q)) total_expense -= p.cents / 100; });
            total_expense = Math.round(total_expense * 100) / 100;
          }
          return { total_income, total_expense, count: items.length, items: items.slice(0, limit) };
        }
        case 'goals': {
          const days = [];
          const gobj = st.goals || {};
          Object.keys(gobj).sort().forEach(date => {
            if (!_inRange(date)) return;
            const arr = gobj[date] || [];
            days.push({ date, done: arr.filter(g => g.done).length, total: arr.filter(CMDeadlines.tareaCuenta).length, items: arr.map(g => ({ text: g.text, done: !!g.done, ...(CMDeadlines.tareaEnProceso(g) ? { enProceso: true } : {}) })) });   // en proceso: fuera del total
          });
          return { days: days.slice(0, limit) };
        }
        case 'habits': {
          const habits = [];
          TABS.forEach(sec => {
            ((st.habitTrackers && st.habitTrackers[sec]) || []).forEach(h => {
              if (!_qMatch(h.name, q)) return;
              const days = {};
              Object.keys(h.days || {}).forEach(d => { if (_inRange(d)) days[d] = h.days[d]; });
              habits.push({ name: h.name, section: sec, days });
            });
          });
          return { habits: habits.slice(0, limit) };
        }
        case 'weight': {
          const items = (st.bodyWeight || []).filter(e => _inRange(e.date)).map(e => ({ date: e.date, value: e.value, unit: e.unit }));
          return { items: items.slice(0, limit) };
        }
        case 'reminders': {
          const items = [];
          TABS.forEach(tab => {
            ((st.reminders && st.reminders[tab]) || []).forEach(r => {
              if (!_qMatch(r.title, q)) return;
              items.push({ tab, title: r.title, datetime: r.datetime, priority: r.priority, done: !!r.done });
            });
          });
          return { items: items.slice(0, limit) };
        }
        case 'audit': {
          const log = auditLog();
          const items = log.slice(-limit).reverse().map(e => {
            let ts; try { ts = new Date(e.ts).toLocaleString('es-AR'); } catch (err) { ts = String(e.ts); }
            return { ts, source: e.source, action: e.action, desc: e.desc, undone: !!e.undone };
          });
          return { items };
        }
        case 'memory': {
          return { items: (st.jarvisMemory || []).slice(-40) };
        }
        case 'cartera': {
          if (!_cartera) return { mes: null, generado: null, items: [] };
          return { mes: _cartera.mes, generado: _cartera.generado, items: _cartera.cedears || [] };
        }
        case 'capturas': {
          return { items: (st.capturas || []).slice(-100) };
        }
        default:
          return { error: 'unknown area' };
      }
    } catch (e) {
      console.error('[JARVIS_BRAIN] query', e);
      return { items: [] };
    }
  }

  window.JARVIS_BRAIN = { snapshot, execute, ACTIONS_HELP, audit, auditLog, query, borrarMeta };
})();
