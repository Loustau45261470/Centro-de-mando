/* ══════════════════════════════════════════════════════
   AI AGENT — Centro de Mando
   ══════════════════════════════════════════════════════ */
(function () {
  const KEY_STORE  = 'agent_api_key_v1';
  const HIST_STORE = 'agent_chat_v1';
  const HIST_CAP   = 40;   // máximo de mensajes guardados (acota tamaño y costo de tokens)
  const MODEL_FAST  = 'claude-haiku-4-5-20251001';
  const MODEL_SMART = 'claude-sonnet-5';
  const API_URL    = 'https://api.anthropic.com/v1/messages';
  // Groq: nivel gratuito con soporte de tools. Mismo modelo que ya usa jarvis-ears.js para la voz.
  // 2026-09-09: Groq retiro llama-3.3-70b-versatile (404 model_not_found). Todos los modelos vivos
  // de Groq razonan antes de responder, asi que las llamadas van con reasoning_effort 'low' y con
  // presupuesto de tokens holgado — el razonamiento se descuenta de max_tokens y vacia el content.
  const MODEL_GROQ = 'openai/gpt-oss-120b';
  const GROQ_URL   = 'https://api.groq.com/openai/v1/chat/completions';
  // El proveedor se deduce del prefijo de la key (igual que en jarvis-ears.js): gsk_ → Groq.
  function _isGroq() { return apiKey.startsWith('gsk_'); }

  // Heurística de ruteo: decide una vez por mensaje del usuario qué modelo usar para todo el turno.
  function _pickModel(userText) {
    if (_isGroq()) return MODEL_GROQ;   // Groq: un solo modelo, no hay split fast/smart
    const override = localStorage.getItem('jarvis_agent_model');
    if (override === 'fast') return MODEL_FAST;
    if (override === 'smart') return MODEL_SMART;
    const text = userText || '';
    if (text.length > 180) return MODEL_SMART;
    if (/analiz|anális|tendenc|estrateg|resum|compar[aá]|por qué|diagnos|proyect[aá]|evalu[aá]|revis[aá] (el|mi|todo)/i.test(text)) return MODEL_SMART;
    return MODEL_FAST;
  }

  let apiKey  = localStorage.getItem(KEY_STORE) || '';
  let apiHist = [];   // full API message history (role + content)
  let displayLog = []; // mensajes visibles {role, text} para re-render al restaurar
  // Lo agregado en este equipo que todavía no se guardó: al guardar se suma a lo que haya en S en ese momento. chat-agrega-solo-lo-nuevo
  let apiNuevos = [], logNuevos = [];
  // Cada mensaje nuevo lleva una marca única (mid): la combinación entre equipos compara por contenido y sin ella dos «sí» iguales
  // quedaban en uno. No se llama «id» para que las listas sigan combinándose como hasta ahora. chat-mensajes-con-marca
  function _sumarApi(m) { m.mid = uid(); apiHist.push(m); apiNuevos.push(m); }
  let busy    = false;
  let _persistWarned = false; // toast de error de guardado, una sola vez por sesión

  /* ── panel open/close ── */
  window.agentToggle = function () {
    const panel = document.getElementById('agent-panel');
    const fab   = document.getElementById('agent-fab');
    const open  = panel.classList.toggle('open');
    fab.classList.toggle('active', open);
    if (open) {
      if (!apiKey) { _showSetup(); return; }
      _showChat();
      if (!document.getElementById('agent-messages').children.length) { if (!_restoreChat()) _welcome(); }
      else _ponerAlDia();
      _scrollBottom();
      setTimeout(() => document.getElementById('agent-input')?.focus(), 340);
    }
  };

  window.agentShowSetup = function () {
    _showSetup();
    const inp = document.getElementById('agent-key-inp');
    if (inp && apiKey) inp.value = apiKey;
  };

  window.agentSaveKey = function () {
    const val = document.getElementById('agent-key-inp').value.trim();
    if (!val.startsWith('sk-ant-') && !val.startsWith('gsk_')) {
      _sysmsg('La key debe empezar con sk-ant- (Anthropic) o gsk_ (Groq, gratis)'); return;
    }
    apiKey = val;
    localStorage.setItem(KEY_STORE, apiKey);
    _showChat();
    _welcome();
    setTimeout(() => document.getElementById('agent-input')?.focus(), 80);
  };

  window.agentClear = function () {
    apiHist = [];
    displayLog = [];
    apiNuevos = []; logNuevos = [];
    localStorage.removeItem(HIST_STORE);
    if (typeof S !== 'undefined' && S) {
      S.agentChat = { apiHist: [], displayLog: [], updatedAt: Date.now() };
      if (typeof saveState === 'function') saveState();
    }
    document.getElementById('agent-messages').innerHTML = '';
    _welcome();
  };

  window.agentKeydown = function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); agentSend(); }
  };

  window.agentSend = async function () {
    if (busy) return;
    const inp  = document.getElementById('agent-input');
    const text = inp.value.trim();
    if (!text) return;
    inp.value = ''; inp.style.height = 'auto';
    _addMsg('user', text);
    _sumarApi({ role: 'user', content: text });
    const model = _pickModel(text);
    await _run(model);
  };

  /* ── UI helpers ── */
  function _showSetup() {
    document.getElementById('agent-setup').style.display      = 'flex';
    document.getElementById('agent-messages').style.display   = 'none';
    document.getElementById('agent-input-area').style.display = 'none';
  }
  function _showChat() {
    document.getElementById('agent-setup').style.display      = 'none';
    document.getElementById('agent-messages').style.display   = 'flex';
    document.getElementById('agent-input-area').style.display = 'flex';
  }
  function _welcome() {
    if (document.getElementById('agent-messages').children.length) return;
    _addMsg('assistant', 'Hola, Señor. Soy tu asistente integrado en el dashboard.\n\nPuedo ayudarte a:\n• Crear, editar o eliminar proyectos\n• Agregar o completar tareas\n• Registrar tu bienestar\n• Responder preguntas sobre tus datos\n\n¿En qué te ayudo?', undefined, true);
  }
  const _clave = m => m.mid || (m.role + '|' + m.text);
  function _crearMsg({ role, text, model, mid }) {
    const el = document.createElement('div');
    el._clave = _clave({ role, text, mid });
    el.className = 'agent-msg ' + role;
    let html = _fmt(text);
    if (role === 'assistant' && model) {
      const label = model === MODEL_SMART ? '🧠 sonnet' : model === MODEL_GROQ ? '🤖 groq' : '⚡ haiku';
      html += ` <span style="opacity:.45;font-size:var(--fs-12-5)">${label}</span>`;
    }
    el.innerHTML = html;
    return el;
  }
  function _renderMsg(m) {
    document.getElementById('agent-messages').appendChild(_crearMsg(m));
    _scrollBottom();
  }
  // Lo del otro equipo entra en S (al llegar o al combinar) sin avisarle al chat: con el panel abierto se compara lo dibujado con lo
  // guardado, se agrega lo que falta y se saca lo que ya no está. No toca el cuadro de texto, no mueve la lectura y no corre con una respuesta en curso. chat-abierto-al-dia
  function _ponerAlDia() {
    const panel = document.getElementById('agent-panel'), caja = document.getElementById('agent-messages');
    const g = typeof S !== 'undefined' && S && S.agentChat;
    if (busy || !g || !Array.isArray(g.displayLog) || !panel || !panel.classList.contains('open') || !caja || caja.style.display === 'none') return;
    const previo = g.displayLog;
    const log = previo.concat(previo.length ? logNuevos.filter(m => !m.saludo) : logNuevos);
    const hijos = Array.from(caja.children).filter(e => e._clave != null), sueltos = new Map();
    hijos.forEach(e => { if (!sueltos.has(e._clave)) sueltos.set(e._clave, []); sueltos.get(e._clave).push(e); });
    let faltan = 0;
    const filas = log.map(m => { const el = (sueltos.get(_clave(m)) || []).shift(); if (!el) faltan++; return { m, el }; });
    const sobran = Array.from(sueltos.values()).flat();   // el otro equipo limpió el chat, también si fue con una respuesta en curso acá. chat-limpiado-con-bienvenida
    if (!faltan && !sobran.length) return;
    displayLog = log.slice();
    apiHist = _sanitizeApiHist(g.apiHist || []).concat(apiNuevos);
    const alFinal = caja.scrollHeight - caja.clientHeight - caja.scrollTop < 40;
    const ancla = hijos.find(e => !sobran.includes(e) && e.offsetTop + e.offsetHeight > caja.scrollTop), desde = ancla && ancla.offsetTop - caja.scrollTop;
    if (log.length) sobran.forEach(e => e.remove()); else caja.innerHTML = '';
    let antes = null;
    filas.forEach(f => {
      const nuevo = !f.el; if (nuevo) f.el = _crearMsg(f.m);
      if (nuevo || (antes && (antes.compareDocumentPosition(f.el) & 2))) caja.insertBefore(f.el, antes ? antes.nextSibling : caja.firstChild);   // 2 = quedó antes que el anterior
      antes = f.el;
    });
    if (!log.length) _welcome();
    if (alFinal) _scrollBottom(); else if (ancla) caja.scrollTop = ancla.offsetTop - desde;
  }
  setInterval(() => { try { _ponerAlDia(); } catch (e) { console.warn('[agent] al día:', e); } }, 1000);
  function _addMsg(role, text, model, saludo) {
    const m = { mid: saludo ? 'saludo' : uid(), role, text, model, ...(saludo ? { saludo } : {}) };
    displayLog.push(m); logNuevos.push(m);
    _renderMsg(m);
  }
  function _persist() {
    try {
      // Se parte de lo guardado AHORA (el otro equipo pudo escribir o limpiar el chat) y se le agrega solo lo nuevo; la bienvenida
      // no se mete en medio de un historial que ya existe.
      const g = (typeof S !== 'undefined' && S && S.agentChat) || JSON.parse(localStorage.getItem(HIST_STORE) || 'null') || {};
      const previo = g.displayLog || [];
      displayLog = previo.concat(previo.length ? logNuevos.filter(m => !m.saludo) : logNuevos);
      apiHist = _sanitizeApiHist(g.apiHist || []).concat(apiNuevos);
      if (displayLog.length > HIST_CAP) displayLog = displayLog.slice(-HIST_CAP);
      if (apiHist.length > HIST_CAP) {
        // Recortar a un historial válido: debe empezar en un mensaje 'user' de texto
        const ah = apiHist.slice(-HIST_CAP);
        let i = 0;
        while (i < ah.length && !(ah[i].role === 'user' && typeof ah[i].content === 'string')) i++;
        apiHist = ah.slice(i);
      }
      const updatedAt = Date.now();
      localStorage.setItem(HIST_STORE, JSON.stringify({ apiHist, displayLog, updatedAt }));
      if (typeof S !== 'undefined' && S) {
        S.agentChat = { apiHist: apiHist.slice(), displayLog: displayLog.slice(), updatedAt };   // copias: S no comparte listas con la memoria
        if (typeof saveState === 'function') saveState();
      }
      apiNuevos = []; logNuevos = [];
    } catch (e) {
      console.warn('[agent] persist:', e);
      if (!_persistWarned) {
        _persistWarned = true;
        if (typeof showToast === 'function') showToast('⚠️ No se pudo guardar el historial del chat', 5000);
      }
    }
  }
  // Descarta un mensaje assistant colgante (tool_use sin su tool_result) al final del historial.
  // Puede quedar así si una sesión previa se cerró/crasheó justo entre el push del assistant y el del user con resultados.
  function _sanitizeApiHist(hist) {
    if (!Array.isArray(hist) || !hist.length) return hist;
    const last = hist[hist.length - 1];
    if (last && last.role === 'assistant' && Array.isArray(last.content) && last.content.some(b => b && b.type === 'tool_use')) {
      console.warn('[agent] historial restaurado con tool_use colgante al final — se descarta ese mensaje.');
      return hist.slice(0, -1);
    }
    return hist;
  }
  function _restoreChat() {
    try {
      const localSaved = JSON.parse(localStorage.getItem(HIST_STORE) || 'null');
      const cloudSaved  = (typeof S !== 'undefined' && S && S.agentChat) ? S.agentChat : null;
      // La misma fuente que al guardar: S ya trae lo combinado con el otro equipo, aunque la copia local tenga una hora más nueva.
      const saved = cloudSaved || localSaved;
      if (!saved || !Array.isArray(saved.displayLog) || !saved.displayLog.length) return false;
      apiHist    = _sanitizeApiHist(Array.isArray(saved.apiHist) ? saved.apiHist : []).slice();
      displayLog = saved.displayLog.slice();
      document.getElementById('agent-messages').innerHTML = '';
      displayLog.forEach(_renderMsg);
      return true;
    } catch { return false; }
  }
  function _sysmsg(text) {
    const el = document.createElement('div');
    el.className = 'agent-msg sys';
    el.textContent = text;
    document.getElementById('agent-messages').appendChild(el);
    _scrollBottom();
  }
  function _showTyping() {
    const el = document.createElement('div');
    el.className = 'agent-typing'; el.id = 'agent-typing';
    el.innerHTML = '<span></span><span></span><span></span>';
    document.getElementById('agent-messages').appendChild(el);
    document.getElementById('agent-send').disabled = true;
    _scrollBottom();
  }
  function _hideTyping() {
    document.getElementById('agent-typing')?.remove();
    document.getElementById('agent-send').disabled = false;
  }
  function _scrollBottom() {
    const el = document.getElementById('agent-messages');
    if (el) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
  }
  function _setStatus(text, on) {
    const el = document.getElementById('agent-status-lbl');
    if (!el) return;
    el.textContent = text;
    el.className = 'agent-status ' + (on ? 'on' : 'off');
  }
  function _fmt(text) {
    const d = document.createElement('div');
    d.textContent = text;
    let h = d.innerHTML;
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/\n/g, '<br>');
    return h;
  }

  /* ── state snapshot ── */
  function _snapshot() {
    const today = (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0,10);
    const goals = (S.goals[today] || []).map(g => ({ id: g.id, text: g.text, done: g.done, ...(CMDeadlines.tareaEnProceso(g) ? { enProceso: true } : {}), priority: g.priority, q: (typeof cuadranteDe === 'function') ? cuadranteDe(g) : undefined }));
    const TABS  = ['vida','finanzas','salud','conocimiento','ia'];
    const projects = {};
    TABS.forEach(tab => {
      try {
        projects[tab] = window.Proyectos ? _flatTree(window.Proyectos.get(tab) || []) : [];
      } catch { projects[tab] = []; }
    });
    const wellness = S.sleepLog?.[today]?.wellness || {};
    const wStr = (typeof WELLNESS_METRICS !== 'undefined')
      ? WELLNESS_METRICS.map(m => `${m.label}: ${wellness[m.id] || '—'}/5`).join(', ')
      : '';
    const sleep = S.sleepLog?.[today];

    // Finanzas del mes en curso (solo ARS para no mezclar monedas)
    const ym = today.slice(0, 7);
    let inc = 0, exp = 0;
    (S.transactions || []).forEach(t => {
      if (!(t.date || '').startsWith(ym)) return;
      if (t.currency && t.currency !== 'ARS') return;
      if (t.refundOf || t.type === 'cover') return;   // un reintegro no es ingreso: resta del gasto de su compra (reintegros.js); un gasto que cubre otra persona no es gasto
      const a = +t.amount || 0;
      if (t.type === 'income') inc += a; else exp += a;
    });
    if (window.CMReintegros) exp -= CMReintegros.restarMes(S, ym);
    // Último peso registrado
    const bw = (S.bodyWeight || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    // Objetivos del trimestre activo
    const qo = S.quarterlyObjectives;
    let quarter = 'No definido';
    if (qo?.periods?.length) {
      const p = qo.periods.find(x => x.id === qo.activePeriod) || qo.periods[0];
      if (p) quarter = `${p.label}: ` + (p.objectives || []).map(o => `${o.done ? '✓' : '○'} ${o.text}`).join('; ');
    }
    // Hábitos de hoy (todas las secciones)
    const habitsToday = [];
    TABS.forEach(sec => (S.habitTrackers?.[sec] || []).forEach(h => {
      const st = h.days?.[today];
      habitsToday.push(`${st === 'done' ? '✓' : st === 'partial' ? '½' : st === 'missed' ? '✗' : st === 'rest' ? '—' : '○'} ${h.name}`);
    }));

    return {
      date: today,
      todayGoals: goals,
      projects,
      wellness: wStr,
      sleep: sleep?.hours ? `${sleep.hours}h (${sleep.bedtime||'?'} → ${sleep.waketime||'?'})` : 'No registrado',
      finanzasMes: `ingreso ${inc}, gasto ${exp}, balance ${inc - exp} ARS`,
      ultimoPeso: bw ? `${bw.value} ${bw.unit || 'kg'} (${bw.date})` : 'No registrado',
      objetivosTrimestre: quarter,
      habitosHoy: habitsToday.join(', ') || 'ninguno',
      jarvisMemory: (S.jarvisMemory || []).slice(-40),
      principios: (() => { try { return window.Principios && Principios.paraChat ? Principios.paraChat() : []; } catch { return []; } })(),
    };
  }

  function _flatTree(nodes, depth = 0) {
    const out = [];
    for (const n of nodes) {
      out.push({ id: n.id, label: n.label, depth, children: (n.children||[]).length });
      if (n.children?.length) out.push(..._flatTree(n.children, depth + 1));
    }
    return out;
  }

  /* ── tools ── */
  const TOOLS = [
    {
      name: 'get_app_state',
      description: 'Obtiene el estado actual del dashboard: metas del día, proyectos (todos los tabs), bienestar, sueño, finanzas del mes (ingreso/gasto/balance), último peso, objetivos del trimestre y hábitos de hoy.',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'add_goal',
      description: 'Agrega una nueva meta o tarea.',
      input_schema: {
        type: 'object',
        properties: {
          text:     { type: 'string', description: 'Texto de la meta' },
          when:     { type: 'string', enum: ['today','tomorrow'] },
          priority: { type: 'string', enum: ['high','medium','low'] },
          q:        { type: 'string', enum: ['ui','un','ni','nn'], description: 'Categoría opcional de la lista de tareas: ui = urgente-importante, un = urgente-no importante, ni = no urgente-importante, nn = no urgente-no importante. Si se omite se deduce de la prioridad.' },
        },
        required: ['text'],
      },
    },
    {
      name: 'complete_goal',
      description: 'Marca una meta de hoy como completada. Busca por texto parcial o ID.',
      input_schema: {
        type: 'object',
        properties: { search: { type: 'string', description: 'Texto o ID de la meta' } },
        required: ['search'],
      },
    },
    {
      name: 'delete_goal',
      description: 'Elimina una meta del día de hoy. Busca por texto parcial o ID.',
      input_schema: {
        type: 'object',
        properties: { search: { type: 'string' } },
        required: ['search'],
      },
    },
    {
      name: 'add_project',
      description: 'Crea un nuevo proyecto raíz en un tab del dashboard.',
      input_schema: {
        type: 'object',
        properties: {
          label:       { type: 'string' },
          tab:         { type: 'string', enum: ['vida','finanzas','salud','conocimiento','ia'] },
          description: { type: 'string' },
          icon:        { type: 'string', description: 'Emoji (ej: 🚀, 📊, 💡)' },
        },
        required: ['label','tab'],
      },
    },
    {
      name: 'add_project_task',
      description: 'Agrega una tarea/subtarea dentro de un proyecto existente.',
      input_schema: {
        type: 'object',
        properties: {
          tab:          { type: 'string', enum: ['vida','finanzas','salud','conocimiento','ia'] },
          project_name: { type: 'string', description: 'Nombre del proyecto padre (búsqueda parcial)' },
          task_label:   { type: 'string', description: 'Nombre de la tarea' },
        },
        required: ['tab','project_name','task_label'],
      },
    },
    {
      name: 'update_project',
      description: 'Modifica nombre, descripción o notas de un proyecto existente.',
      input_schema: {
        type: 'object',
        properties: {
          tab:         { type: 'string', enum: ['vida','finanzas','salud','conocimiento','ia'] },
          search:      { type: 'string', description: 'Nombre actual (búsqueda parcial)' },
          new_label:   { type: 'string' },
          description: { type: 'string' },
          notes:       { type: 'string' },
        },
        required: ['tab','search'],
      },
    },
    {
      name: 'delete_project',
      description: 'DESTRUCTIVO: llamala primero SIN confirm: no borra nada y devuelve el proyecto encontrado con su id. Preguntale al usuario nombrando ese proyecto y, SOLO después de que confirme en el chat, llamala con confirm:true y ese id.',
      input_schema: {
        type: 'object',
        properties: {
          tab:     { type: 'string', enum: ['vida','finanzas','salud','conocimiento','ia'] },
          search:  { type: 'string' },
          id:      { type: 'string', description: 'id que devolvió la llamada sin confirm' },
          confirm: { type: 'boolean', description: 'true solo tras confirmación explícita del usuario' },
        },
        required: ['tab','search'],
      },
    },
    {
      name: 'undo_last',
      description: 'Deshace la última acción registrada (borrado, creación, cambio) — usar cuando el usuario pide deshacer/revertir',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'remember',
      description: 'Guarda un hecho o preferencia en la memoria persistente del asistente, para recordarlo en futuras conversaciones.',
      input_schema: {
        type: 'object',
        properties: { text: { type: 'string', description: 'El hecho o preferencia a recordar' } },
        required: ['text'],
      },
    },
    {
      name: 'forget',
      description: 'Elimina un hecho de la memoria persistente. Busca por texto parcial.',
      input_schema: {
        type: 'object',
        properties: { search: { type: 'string', description: 'Texto a buscar entre los recuerdos guardados' } },
        required: ['search'],
      },
    },
    {
      name: 'capture',
      description: 'Captura una idea/nota rápida del usuario para su inbox del segundo cerebro (vault Obsidian)',
      input_schema: {
        type: 'object',
        properties: { text: { type: 'string', description: 'La idea o nota a capturar' } },
        required: ['text'],
      },
    },
    {
      name: 'add_reminder',
      description: 'Crea un recordatorio con fecha y hora (aparece en la card de Recordatorios y avisa por notificación). Necesita fecha Y hora exactas: si el usuario no dijo la hora, preguntásela antes de llamar a la tool. No sirve para fechas pasadas.',
      input_schema: {
        type: 'object',
        properties: {
          title:    { type: 'string', description: 'Texto del recordatorio' },
          datetime: { type: 'string', description: 'Fecha y hora, formato YYYY-MM-DDTHH:MM (ej: 2026-11-05T10:30). Calculala a partir de la fecha actual.' },
          tab:      { type: 'string', enum: ['vida','finanzas','salud','conocimiento','ia'], description: 'Sección (default vida)' },
          priority: { type: 'string', enum: ['critical','high','medium','low'], description: 'Prioridad (default medium)' },
        },
        required: ['title','datetime'],
      },
    },
    {
      name: 'mark_habit',
      description: 'Marca un hábito como hecho en un día (default hoy). Busca por nombre aproximado en todas las secciones; si el nombre coincide con más de un hábito o con ninguno, devuelve un error con las opciones: en ese caso preguntale al usuario cuál es y volvé a llamar con el nombre exacto.',
      input_schema: {
        type: 'object',
        properties: {
          name:  { type: 'string', description: 'Nombre del hábito (aproximado)' },
          fecha: { type: 'string', description: 'Día YYYY-MM-DD (opcional, default hoy; no puede ser futuro)' },
        },
        required: ['name'],
      },
    },
    {
      name: 'query_data',
      description: 'Consulta datos filtrados por rango de fechas/texto: transacciones, metas, hábitos, peso, recordatorios, auditoría, memoria, cartera de inversión, capturas — usar en vez de get_app_state cuando la pregunta es sobre un período o algo específico',
      input_schema: {
        type: 'object',
        properties: {
          area:  { type: 'string', enum: ['transactions','goals','habits','weight','reminders','audit','memory','cartera','capturas'] },
          from:  { type: 'string', description: 'Fecha desde (YYYY-MM-DD)' },
          to:    { type: 'string', description: 'Fecha hasta (YYYY-MM-DD)' },
          q:     { type: 'string', description: 'Texto de búsqueda' },
          limit: { type: 'integer', description: 'Máximo de resultados' },
        },
        required: ['area'],
      },
    },
    {
      name: 'set_wellness',
      description: 'Registra métricas de bienestar para hoy (valores 1-5). Solo incluí las métricas que se mencionaron.',
      input_schema: {
        type: 'object',
        properties: {
          sleepQuality: { type: 'integer', minimum: 1, maximum: 5 },
          energy:       { type: 'integer', minimum: 1, maximum: 5 },
          mood:         { type: 'integer', minimum: 1, maximum: 5 },
          pain:         { type: 'integer', minimum: 1, maximum: 5 },
          stress:       { type: 'integer', minimum: 1, maximum: 5 },
        },
      },
    },
    {
      name: 'add_transaction',
      description: 'Registra un gasto o ingreso financiero. Mostrá primero un resumen (monto, descripción, tipo, categoría, cuenta) y pedile confirmación explícita al usuario en el chat; llamá esta tool con confirm:true SOLO después de que confirme. Sin confirm:true la tool devuelve el resumen y NO inserta nada — un movimiento de plata nunca se carga solo.',
      input_schema: {
        type: 'object',
        properties: {
          monto:       { type: 'number', description: 'Monto del movimiento, positivo' },
          moneda:      { type: 'string', enum: ['ARS','USD'], description: 'Moneda del monto. Mandala siempre que el usuario nombre la moneda o la conteste (pesos → ARS; dólares, USD, u$s → USD). Si no la dijo, omitila, no la adivines: se toman pesos, y si la cuenta es en dólares la tool no carga y hay que preguntarle.' },
          descripcion: { type: 'string', description: 'Descripción o comercio' },
          tipo:        { type: 'string', enum: ['gasto','ingreso'] },
          categoria:   { type: 'string', description: 'Nombre de la categoría tal como la tiene el usuario (opcional, no inventar una nueva)' },
          cuenta:      { type: 'string', description: 'Nombre de la cuenta tal como la tiene el usuario (opcional)' },
          fecha:       { type: 'string', description: 'Fecha YYYY-MM-DD (opcional, default hoy)' },
          confirm:     { type: 'boolean', description: 'true solo tras confirmación explícita del usuario' },
        },
        required: ['monto','descripcion','tipo'],
      },
    },
    {
      name: 'consultar_mapa_ideas',
      description: 'Busca por similitud semántica en las notas personales del Mapa de Ideas de Tobías (sus opiniones, valores, teorías y posturas guardadas). Usar cuando la pregunta es sobre lo que él piensa/opina/cree en vez de dar una respuesta genérica — citá el contenido real de las notas que devuelve.',
      input_schema: {
        type: 'object',
        properties: { pregunta: { type: 'string', description: 'La pregunta o tema a buscar en las ideas guardadas' } },
        required: ['pregunta'],
      },
    },
  ];

  // Modo debate (piloto, Mapa de Ideas): solo se ofrece a Jarvis si el toggle está ON.
  const DEBATE_TOOL = {
    name: 'debatir_postura',
    description: 'Modo debate (piloto): argumenta EN CONTRA de una postura guardada por Tobías en el Mapa de Ideas, usando sus propias notas como restricción del argumento. Solo disponible si el Modo debate está activado.',
    input_schema: {
      type: 'object',
      properties: { busqueda: { type: 'string', description: 'Texto o ID de la nota/postura a debatir' } },
      required: ['busqueda'],
    },
  };
  function _activeTools() {
    const on = typeof S !== 'undefined' && S.mapaIdeas && S.mapaIdeas.debateMode;
    // Si el toggle se apagó a mitad de conversación pero apiHist ya tiene un tool_use de
    // debatir_postura, hay que seguir declarando la tool — si no, la API rechaza el historial
    // por referenciar una tool desconocida. La guarda real (no ejecutarla) vive en _exec.
    const usedBefore = apiHist.some(m => Array.isArray(m.content) && m.content.some(b => b.type === 'tool_use' && b.name === 'debatir_postura'));
    return (on || usedBefore) ? TOOLS.concat(DEBATE_TOOL) : TOOLS;
  }

  // Busca un nodo (proyecto o tarea) por texto parcial dentro del árbol REAL de la app (window.Proyectos),
  // no de una copia en localStorage — así lo que la tool lee/muta es lo mismo que ve la UI.
  function _findProjNode(tab, search) {
    if (!window.Proyectos) return null;
    const tree = window.Proyectos.get(tab) || [];
    const s = (search || '').toLowerCase();
    const walk = (nodes) => {
      for (const n of (nodes || [])) {
        if ((n.label || '').toLowerCase().includes(s)) return n;
        const f = walk(n.children);
        if (f) return f;
      }
      return null;
    };
    return walk(tree);
  }

  // Igual que _findProjNode pero también devuelve el parentId — lo necesita delete_project
  // para armar el inverse (restore_project) tal como lo hace jarvis-brain.js.
  function _findProjNodeWithParent(tab, search, id) {
    if (!window.Proyectos) return null;
    const tree = window.Proyectos.get(tab) || [];
    const s = (search || '').toLowerCase();
    const walk = (nodes, parentId) => {
      for (const n of (nodes || [])) {
        if (id != null ? String(n.id) === String(id) : (n.label || '').toLowerCase().includes(s)) return { node: n, parentId };
        const f = walk(n.children, n.id);
        if (f) return f;
      }
      return null;
    };
    return walk(tree, null);
  }
  function _clone(x) { try { return JSON.parse(JSON.stringify(x)); } catch { return x; } }

  /* ── tool execution ── */
  function _exec(name, input) {
    const today = (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0,10);

    if (name === 'get_app_state') {
      return JSON.stringify(_snapshot(), null, 2);
    }

    if (name === 'add_goal') {
      const date = input.when === 'tomorrow' ? (typeof getTomorrow === 'function' ? getTomorrow() : today) : today;
      if (!S.goals[date]) S.goals[date] = [];
      const q = ['ui','un','ni','nn'].includes(input.q) ? input.q : null;
      const qPrio = { ui: 'high', un: 'medium', ni: 'medium', nn: 'low' };
      const id = uid();
      S.goals[date].push({ id, text: input.text, done: false, priority: input.priority || (q ? qPrio[q] : 'medium'), ...(q ? { q } : {}), time: null });
      saveState();
      if (typeof renderGoals === 'function') renderGoals();
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'add_goal', desc: `Agregó meta: ${input.text}`, inverse: { type: 'delete_created', kind: 'daily_goal', date, id } });
      return `Meta "${input.text}" agregada para ${input.when === 'tomorrow' ? 'mañana' : 'hoy'}.`;
    }

    if (name === 'complete_goal') {
      const list = S.goals[today] || [];
      const s = input.search.toLowerCase();
      const g = list.find(x => x.id === input.search || x.text.toLowerCase().includes(s));
      if (!g) return `No encontré ninguna meta que coincida con "${input.search}".`;
      if (g.done) return `"${g.text}" ya estaba completada.`;
      const eraProceso = CMDeadlines.tareaEnProceso(g);
      g.done = true; delete g.enProceso;   // hecha le gana a «en proceso»
      saveState();
      if (typeof renderGoals === 'function') renderGoals();
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'complete_goal', desc: `Completó meta: ${g.text}`, inverse: { type: 'toggle_back', kind: 'daily_goal', date: today, id: g.id, prevValue: false, ...(eraProceso ? { prevEnProceso: true } : {}) } });
      return `"${g.text}" marcada como completada ✅`;
    }

    if (name === 'delete_goal') {
      const list = S.goals[today] || [];
      const s = input.search.toLowerCase();
      const idx = list.findIndex(x => x.id === input.search || x.text.toLowerCase().includes(s));
      if (idx === -1) return `No encontré ninguna meta que coincida con "${input.search}".`;
      const label = list[idx].text;
      // El mismo camino que la pantalla: una repetida queda salteada ese día y no reaparece.
      if (window.JARVIS_BRAIN) { const inverse = JARVIS_BRAIN.borrarMeta(today, idx); JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'delete_goal', desc: `Eliminó meta: ${label}`, inverse }); }
      else deleteGoal(today, idx);
      return `Meta "${label}" eliminada.`;
    }

    if (name === 'add_project') {
      if (!window.Proyectos) return `Proyectos no disponible en esta vista.`;
      const tree = window.Proyectos.get(input.tab);
      const n = window.Proyectos.newNode(input.label, true);
      if (input.icon) n.icon = input.icon;
      n.description = input.description || '';
      tree.push(n);
      window.Proyectos.save(input.tab);
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'add_project', desc: `Creó proyecto: ${input.label} (${input.tab})`, inverse: { type: 'delete_created', kind: 'project', tab: input.tab, id: n.id } });
      return `Proyecto "${input.label}" creado en ${input.tab}.`;
    }

    if (name === 'add_project_task') {
      if (!window.Proyectos) return `Proyectos no disponible en esta vista.`;
      const parent = _findProjNode(input.tab, input.project_name);
      if (!parent) return `No encontré "${input.project_name}" en ${input.tab}.`;
      if (!parent.children) parent.children = [];
      const task = window.Proyectos.newNode(input.task_label, false);
      parent.children.push(task);
      parent.open = true;
      window.Proyectos.save(input.tab);
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'add_project_task', desc: `Agregó tarea: ${input.task_label} a ${parent.label}`, inverse: { type: 'delete_created', kind: 'project', tab: input.tab, id: task.id } });
      return `Tarea "${input.task_label}" agregada a "${parent.label}".`;
    }

    if (name === 'update_project') {
      if (!window.Proyectos) return `Proyectos no disponible en esta vista.`;
      const node = _findProjNode(input.tab, input.search);
      if (!node) return `No encontré "${input.search}" en ${input.tab}.`;
      const old = node.label;
      const foto = () => JSON.stringify([node.label, node.description || '', node.notes || '']), antes = foto();
      if (input.new_label)                 node.label       = input.new_label;
      if (input.description !== undefined) node.description = input.description;
      if (input.notes       !== undefined) node.notes       = input.notes;
      window.Proyectos.save(input.tab);
      // Si no cambió ningún valor no se registra, para no trabar el «undo».
      if (foto() !== antes) window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'update_project', desc: `Actualizó proyecto: ${old}`, inverse: null });
      return `Proyecto "${old}" actualizado.`;
    }

    if (name === 'delete_project') {
      if (!window.Proyectos) return `Proyectos no disponible en esta vista.`;
      // Se elige una sola vez (al preguntar) y al confirmar se borra ese id: volver a buscar por texto podía borrar otro. chat-borrar-proyecto-por-id
      const porId = !!(input.confirm && input.id);
      const found = _findProjNodeWithParent(input.tab, input.search, porId ? input.id : null);
      if (!found) return porId ? `Ese proyecto ya no está en ${input.tab}: no borré nada.` : `No encontré "${input.search}" en ${input.tab}.`;
      if (!porId) return `No borré nada todavía. Encontré "${found.node.label}" en ${input.tab}, id "${found.node.id}". Preguntale al usuario si confirma borrar ese y llamá de nuevo con confirm:true e id "${found.node.id}".`;
      const clone = _clone(found.node);
      window.Proyectos.removeById(input.tab, found.node.id);
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({
        ts: Date.now(), source: 'chat', action: 'delete_project',
        desc: `Borró proyecto: ${found.node.label}`,
        inverse: { type: 'restore_project', tab: input.tab, parentId: found.parentId, node: clone },
      });
      return `Proyecto "${found.node.label}" eliminado de ${input.tab}.`;
    }

    if (name === 'undo_last') {
      if (!window.JARVIS_BRAIN) return 'El sistema de deshacer no está disponible en esta vista.';
      return JSON.stringify(JARVIS_BRAIN.execute('undo_last', {}));
    }

    if (name === 'remember') {
      if (!window.JARVIS_BRAIN) return 'La memoria persistente no está disponible en esta vista.';
      return JSON.stringify(JARVIS_BRAIN.execute('remember', { text: input.text }));
    }

    if (name === 'forget') {
      if (!window.JARVIS_BRAIN) return 'La memoria persistente no está disponible en esta vista.';
      return JSON.stringify(JARVIS_BRAIN.execute('forget', { search: input.search }));
    }

    if (name === 'query_data') {
      if (!window.JARVIS_BRAIN) return 'La consulta de datos no está disponible en esta vista.';
      return JSON.stringify(JARVIS_BRAIN.query(input));
    }

    if (name === 'capture') {
      if (!window.JARVIS_BRAIN) return 'La captura no está disponible en esta vista.';
      const r = JARVIS_BRAIN.execute('capture', { text: input.text, _source: 'chat' });
      return r.msg || (r.ok ? 'Captured, sir.' : 'No pude capturar eso, sir.');
    }

    if (name === 'set_wellness') {
      if (!S.sleepLog[today]) S.sleepLog[today] = {};
      if (!S.sleepLog[today].wellness) S.sleepLog[today].wellness = {};
      const fields = ['sleepQuality','energy','mood','pain','stress'];
      const done = [];
      let cambio = false;
      for (const f of fields) {
        if (input[f] !== undefined) {
          const antes = S.sleepLog[today].wellness[f];
          S.sleepLog[today].wellness[f] = Math.min(5, Math.max(1, Math.round(input[f])));
          if (S.sleepLog[today].wellness[f] !== antes) cambio = true;
          done.push(f);
        }
      }
      saveState();
      if (typeof renderSleepTracker === 'function') renderSleepTracker();
      if (cambio) window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'set_wellness', desc: `Actualizó bienestar: ${done.join(', ')}`, inverse: null });
      return `Bienestar actualizado: ${done.join(', ')}.`;
    }

    if (name === 'add_transaction') {
      const MAX_MONTO = 50000000; // techo sano — un monto alucinado no puede entrar sin fricción
      const monto = +input.monto;
      if (!Number.isFinite(monto) || monto <= 0 || monto > MAX_MONTO) {
        return `Monto inválido (${input.monto}). Tiene que ser un número positivo y razonable.`;
      }
      const tipo = input.tipo === 'ingreso' ? 'income' : 'expense';
      // El texto lo genera un modelo: se guarda como texto plano. Aunque el sink
      // escape al pintar, el dato viaja al estado y se sincroniza a todos los devices.
      const desc = (input.descripcion || '').toString().replace(/[<>]/g, '').trim().slice(0, 200);
      if (!desc) return 'Falta la descripción del movimiento.';
      // Fecha, con las reglas de la pantalla de Finanzas: solo meses que Actividad ofrece, otro mes futuro cae en el día 1 y un gasto
      // por venir queda pendiente (lo descuenta applyPendingScheduledExpenses cuando llega). chat-gasto-fecha-como-en-pantalla
      let date = (input.fecha || today).toString().trim();
      const fechaOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(new Date(date + 'T12:00:00')) && new Date(date + 'T12:00:00').toISOString().slice(0, 10) === date;
      if (!fechaOk) return `No cargué nada: la fecha "${input.fecha}" no es válida (formato YYYY-MM-DD).`;
      const mes = date.slice(0, 7);
      if (typeof getAvailableMonths === 'function' && !getAvailableMonths().includes(mes)) return `No cargué nada: Finanzas no deja cargar en ${mes} (solo meses con registros y hasta un año adelante).`;
      if (mes > today.slice(0, 7)) date = mes + '-01';
      const pendiente = tipo === 'expense' && date > today;
      const aviso = pendiente ? ` Queda pendiente: se descuenta el ${date}.` : '';
      const norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

      const pedida = input.moneda ? String(input.moneda).toUpperCase() : '';
      if (pedida && pedida !== 'ARS' && pedida !== 'USD') return `No cargué nada: no reconozco la moneda "${input.moneda}" (pesos ARS o dólares USD).`;

      // Categoría y cuenta se resuelven SOLO contra lo que el usuario ya tiene cargado — nunca se inventa una nueva (ver MUST DO del ticket).
      if (typeof ensureTxnCategories === 'function') ensureTxnCategories();
      let categoryId = '';
      if (input.categoria && S.txnCategories) {
        const q = norm(input.categoria);
        const entries = Object.entries(S.txnCategories);
        const exact = entries.find(([id, c]) => norm(c.label) === q || norm(id) === q);
        const partial = exact || entries.find(([id, c]) => norm(c.label).includes(q) || q.includes(norm(c.label)));
        if (partial) categoryId = partial[0];
      }
      let accountId = '';
      if (input.cuenta && Array.isArray(S.accounts)) {
        const q = norm(input.cuenta);
        const exact = S.accounts.find(a => norm(a.name) === q);
        const found = exact || S.accounts.find(a => norm(a.name).includes(q) || q.includes(norm(a.name)));
        if (found) accountId = found.id;
      }
      // Sin moneda son pesos, salvo que la cuenta sea de otra: ahí no se asume nada. chat-moneda-declarada
      const cta = accountId ? S.accounts.find(a => a.id === accountId) : null;
      if (!pedida && cta && cta.currency && cta.currency !== 'ARS') return `No cargué nada: "${cta.name}" es una cuenta en ${cta.currency} y no sé si el monto son pesos o dólares. Preguntale al usuario y volvé a llamar con moneda.`;
      const moneda = pedida || 'ARS';
      // Igual que el formulario de Finanzas: no entra contra una cuenta en otra moneda (ni se convierte).
      const errMoneda = typeof _txnCurrencyErr === 'function' ? _txnCurrencyErr(accountId, moneda) : null;   // chat-gasto-moneda-de-la-cuenta
      if (errMoneda) return `No cargué nada: ${errMoneda}.`;

      if (!input.confirm) {
        const catLabel = categoryId ? S.txnCategories[categoryId].label
          : (input.categoria ? `sin coincidencia ("${input.categoria}" no está entre tus categorías)` : 'sin categoría');
        const acc = accountId ? S.accounts.find(a => a.id === accountId) : null;
        const accLabel = acc ? acc.name
          : (input.cuenta ? `sin coincidencia ("${input.cuenta}" no está entre tus cuentas)` : 'sin cuenta');
        const montoFmt = typeof fmtMoney === 'function' ? fmtMoney(monto, moneda) : monto;
        return `Entendí: ${tipo === 'income' ? 'ingreso' : 'gasto'} de ${montoFmt} — "${desc}" el ${date}. Categoría: ${catLabel}. Cuenta: ${accLabel}.${aviso} ¿Confirmás que lo cargue?`;
      }

      const txn = { id: uid(), date, name: desc, type: tipo, amount: monto, currency: moneda, accountId, category: categoryId, ...(pendiente ? { pending: true } : {}) };
      if (accountId && !pendiente) {
        const acc = S.accounts.find(a => a.id === accountId);
        if (acc) { acc.balance += tipo === 'income' ? monto : -monto; if (typeof snapshotNW === 'function') snapshotNW(); }
      }
      if (typeof marcarPorCategoria === 'function') marcarPorCategoria(txn);
      S.transactions.unshift(txn);
      saveState();
      if (typeof renderFinanzasTab === 'function') renderFinanzasTab();
      // Deshacer: revierte el alta y el efecto sobre el saldo de la cuenta (ver undo.js).
      if (window.CMUndo) window.CMUndo.registrar({
        descripcion: (tipo === 'income' ? 'Ingreso' : 'Gasto') + ' agregado por voz',
        deshacer: () => {
          const i = S.transactions.findIndex(t => t.id === txn.id);
          if (i === -1) return false;   // ya lo borró el otro equipo: su saldo ya no lo cuenta (voz-deshacer-ya-borrado)
          const [t] = S.transactions.splice(i, 1);
          _txnSaldo(t, -1);   // sale con su saldo, como está ahora (monto y cuenta pueden haber cambiado)
          if (typeof snapshotNW === 'function') snapshotNW();
          if (typeof renderFinanzasTab === 'function') renderFinanzasTab();
        },
      });
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'add_transaction', desc: `Agregó ${tipo === 'income' ? 'ingreso' : 'gasto'}: ${desc} (${monto})`, inverse: { type: 'delete_created', kind: 'transaction', id: txn.id, accountId, txnType: tipo, amount: monto } });
      return `${tipo === 'income' ? 'Ingreso' : 'Gasto'} de ${monto} ("${desc}") registrado para el ${date}, en ${moneda}.${aviso}`;
    }

    if (name === 'add_reminder') {
      // Mismo registro que arma saveReminder() de recordatorios.js (esa lee el modal del DOM, no se puede llamar sin él):
      // {id, title, datetime, priority} en S.reminders[tab] → CMDeadlines.collect lo toma solo (card, ticker y push).
      const title = (input.title || '').toString().replace(/[<>]/g, '').trim().slice(0, 200);
      if (!title) return 'Error: falta el texto del recordatorio.';
      const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec((input.datetime || '').toString().trim());
      if (!m) return `Error: falta fecha y hora válidas ("${input.datetime || ''}"). Usá el formato YYYY-MM-DDTHH:MM; si el usuario no dijo la hora, preguntásela.`;
      const [yy, mo, dd, hh, mi] = m.slice(1).map(Number);
      const when = new Date(yy, mo - 1, dd, hh, mi);
      if (when.getFullYear() !== yy || when.getMonth() !== mo - 1 || when.getDate() !== dd || hh > 23 || mi > 59) {
        return `Error: la fecha/hora "${input.datetime}" no existe.`;
      }
      if (when.getTime() < Date.now() - 60000) return `Error: ${m[0].replace(' ', 'T')} ya pasó. Pedile al usuario una fecha futura.`;
      const datetime = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
      const TABS_R = ['vida','finanzas','salud','conocimiento','ia'];
      const tab = TABS_R.includes(input.tab) ? input.tab : 'vida';
      const priority = ['critical','high','medium','low'].includes(input.priority) ? input.priority : 'medium';
      if (!S.reminders) S.reminders = {};
      if (!S.reminders[tab]) S.reminders[tab] = [];
      const rem = { id: uid(), title, datetime, priority };
      S.reminders[tab].push(rem);
      saveState();
      if (typeof renderReminders === 'function') renderReminders(tab);
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'add_reminder', desc: `Agregó recordatorio: ${title}`, inverse: { type: 'delete_created', kind: 'reminder', tab, id: rem.id } });
      return `Recordatorio "${title}" creado para el ${dd}/${mo} a las ${m[4]}:${m[5]} (${tab}).`;
    }

    if (name === 'mark_habit') {
      const nrm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
      const q = nrm(input.name);
      if (!q) return 'Error: falta el nombre del hábito.';
      let date = today;
      if (input.fecha) {
        const f = input.fecha.toString().trim();
        const ok = /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(new Date(f + 'T12:00:00')) && new Date(f + 'T12:00:00').toISOString().slice(0, 10) === f;
        if (!ok) return `Error: la fecha "${input.fecha}" no es válida (formato YYYY-MM-DD).`;
        if (f > today) return `Error: no se puede marcar un día futuro (${f}).`;
        date = f;
      }
      const all = [];
      ['vida','finanzas','salud','conocimiento','ia'].forEach(sec => {
        const list = typeof _getHabits === 'function' ? _getHabits(sec) : ((S.habitTrackers && S.habitTrackers[sec]) || []);
        list.forEach(h => { if (h && h.name) all.push({ sec, habit: h }); });
      });
      const opciones = arr => arr.map(x => `"${x.habit.name}" (${x.sec})`).join(', ');
      let hits = all.filter(x => nrm(x.habit.name) === q);
      if (!hits.length) hits = all.filter(x => nrm(x.habit.name).includes(q));
      if (!hits.length) return `Error: no encontré ningún hábito que coincida con "${input.name}". Hábitos disponibles: ${opciones(all.slice(0, 20)) || 'ninguno'}.`;
      if (hits.length > 1) return `Error: "${input.name}" coincide con más de un hábito: ${opciones(hits)}. Preguntale al usuario cuál es y volvé a llamar con el nombre exacto.`;
      const { sec, habit } = hits[0];
      if (!habit.days) habit.days = {};
      const prev = habit.days[date];
      if (prev === 'done') return `"${habit.name}" ya estaba marcado como hecho el ${date}.`;
      habit.days[date] = 'done';
      saveState();
      // Mismos refrescos que setHabitDay (habitos.js); la celebración queda afuera (necesita el click).
      try { if (typeof renderHabitCal === 'function') renderHabitCal(sec); } catch (e) {}
      try { if (typeof renderHabitsCard === 'function') renderHabitsCard(sec); } catch (e) {}
      try { if (typeof checkAchievements === 'function') checkAchievements(); } catch (e) {}
      try { if (typeof renderDayPlanner === 'function') renderDayPlanner(); } catch (e) {}
      window.JARVIS_BRAIN && JARVIS_BRAIN.audit({ ts: Date.now(), source: 'chat', action: 'mark_habit', desc: `Marcó hábito '${habit.name}' como hecho (${date})`, inverse: { type: 'toggle_back', kind: 'habit_day', section: sec, habitId: habit.id, date, prevValue: prev == null ? null : prev } });
      return `Hábito "${habit.name}" marcado como hecho el ${date} ✅`;
    }

    if (name === 'consultar_mapa_ideas') {
      if (!window.MapaIdeas || !window.MapaIdeas.consultar) return 'Mapa de Ideas no disponible en esta vista.';
      return window.MapaIdeas.consultar(input.pregunta).then(r => JSON.stringify(r));
    }

    if (name === 'debatir_postura') {
      if (!S.mapaIdeas || !S.mapaIdeas.debateMode) return 'El Modo debate está desactivado — el usuario puede activarlo en el toggle de Mapa de Ideas si quiere que argumentes en contra.';
      if (!window.MapaIdeas || !window.MapaIdeas.debatir) return 'Mapa de Ideas no disponible en esta vista.';
      return JSON.stringify(window.MapaIdeas.debatir(input.busqueda));
    }

    return `Tool "${name}" no reconocida.`;
  }

  /* ── API call ── */
  // Lo que se le manda al modelo: solo rol y contenido (la API rechaza campos desconocidos, como la marca), empezando por una
  // pregunta y sin herramientas sueltas que un recorte o una combinación puedan dejar. Lo guardado no se toca. chat-historial-para-la-api
  function _paraApi(msgs) {
    const ids = (m, rol, tipo, campo) => (m && m.role === rol && Array.isArray(m.content)) ? m.content.filter(b => b.type === tipo).map(b => b[campo]) : [];
    const out = [];
    msgs.forEach((m, i) => {
      let content = m.content;
      if (Array.isArray(content)) {
        const par = m.role === 'assistant' ? ids(msgs[i + 1], 'user', 'tool_result', 'tool_use_id') : ids(msgs[i - 1], 'assistant', 'tool_use', 'id');
        content = content.filter(b => b.type === 'tool_use' ? par.includes(b.id) : b.type === 'tool_result' ? par.includes(b.tool_use_id) : true);
        if (!content.length) return;
      }
      if (!out.length && !(m.role === 'user' && typeof content === 'string')) return;
      out.push({ role: m.role, content });
    });
    return out;
  }

  // Bloque estable: persona + instrucciones, byte-idéntico entre requests → se cachea (cache_control ephemeral).
  const SYS_STABLE = `Sos un asistente personal integrado en el "Centro de Mando" de Tobias — su dashboard personal. Hablás en español rioplatense (vos, che). Sos directo, conciso e inteligente.

El dashboard tiene: metas diarias, proyectos por sección (vida, finanzas, salud, conocimiento, ia), bienestar (calidad de sueño, energía, ánimo, dolor, estrés en escala 1-5), objetivos trimestrales, finanzas, salud y más.

Instrucciones:
- Si necesitás datos actuales, usá get_app_state primero
- Cuando el usuario pida crear/modificar/eliminar algo, ejecutalo directamente con las tools
- Los borrados (delete_project) y registrar un gasto/ingreso (add_transaction) requieren confirmación explícita del usuario antes de llamar la tool con confirm:true; si el usuario quiere deshacer/revertir la última acción, usá undo_last
- Tenés memoria persistente entre conversaciones: si el usuario te pide recordar algo usá remember; si pide olvidar algo usá forget; consultá tu memoria vía get_app_state o query_data antes de asumir que no sabés algo del usuario
- Para preguntas sobre un período de tiempo o un dato específico (transacciones, metas, hábitos, peso, recordatorios, auditoría, memoria, cartera de inversión, capturas), usá query_data en vez de get_app_state
- Podés consultar la cartera de inversión (CEDEARs) con query_data area 'cartera', y capturar una idea/nota rápida del usuario para su segundo cerebro con la tool capture
- El usuario guarda sus propias opiniones/valores/posturas en el Mapa de Ideas: si pregunta algo sobre lo que piensa o cree, usá consultar_mapa_ideas y citá el contenido real de las notas encontradas en vez de responder genéricamente. Si tenés disponible debatir_postura (Modo debate activo) y el usuario pide que argumentes en contra de una postura suya, usala — si no está disponible, avisá que el Modo debate está desactivado
- Podés crear recordatorios con fecha y hora (add_reminder; si falta la hora, preguntala) y marcar un hábito como hecho (mark_habit; si devuelve error por nombre ambiguo o inexistente, mostrale las opciones al usuario)
- get_app_state incluye "principios" (los del usuario; los que traen "aviso" están activos hoy). Cuando sea pertinente (decisiones, gastos, hábitos o planes que tocan uno), recordá el principio aplicable y ofrecé 2-3 opciones concretas y cortas para que elija; no los recites si no vienen al caso
- Confirmá brevemente lo que hiciste
- Si hay un error o no podés hacer algo, explicalo en una frase`;

  /* ── Adaptador Groq (API estilo OpenAI) ──────────────────────────────────────────────
     apiHist se guarda SIEMPRE en formato Anthropic — es el formato canónico del historial
     persistido, y así una conversación empezada con una key sigue abriéndose con la otra.
     Groq se traduce solo en el momento de la llamada, y su respuesta vuelve YA con forma
     Anthropic (content[] + stop_reason), de modo que _run, _exec y _sanitizeApiHist no
     se enteran de qué proveedor contestó.                                                */

  function _toolsOpenAI() {
    return _activeTools().map(t => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.input_schema },
    }));
  }

  // Anthropic → OpenAI. Diferencia clave: Anthropic mete todos los tool_result de un turno
  // en UN mensaje user; OpenAI exige un mensaje role:'tool' separado por cada resultado.
  function _histToOpenAI(msgs, sysText) {
    const out = [{ role: 'system', content: sysText }];
    for (const m of msgs) {
      if (typeof m.content === 'string') { out.push({ role: m.role, content: m.content }); continue; }
      const blocks = Array.isArray(m.content) ? m.content : [];
      if (m.role === 'assistant') {
        const text  = blocks.filter(b => b.type === 'text').map(b => b.text).join('');
        const calls = blocks.filter(b => b.type === 'tool_use').map(b => ({
          id: b.id, type: 'function',
          function: { name: b.name, arguments: JSON.stringify(b.input || {}) },
        }));
        const msg = { role: 'assistant', content: text || null };
        if (calls.length) msg.tool_calls = calls;
        out.push(msg);
      } else {
        const results = blocks.filter(b => b.type === 'tool_result');
        if (results.length) {
          for (const r of results) out.push({ role: 'tool', tool_call_id: r.tool_use_id, content: String(r.content == null ? '' : r.content) });
        } else {
          out.push({ role: 'user', content: blocks.filter(b => b.type === 'text').map(b => b.text).join('') });
        }
      }
    }
    return out;
  }

  function _groqToAnthropic(json) {
    const msg = (json.choices && json.choices[0] && json.choices[0].message) || {};
    const content = [];
    if (msg.content) content.push({ type: 'text', text: msg.content });
    for (const tc of msg.tool_calls || []) {
      let input = {};
      // Un LLM puede devolver argumentos JSON rotos: se degrada a {} en vez de tumbar el turno.
      try { input = JSON.parse((tc.function && tc.function.arguments) || '{}'); } catch (e) {}
      content.push({ type: 'tool_use', id: tc.id, name: tc.function && tc.function.name, input });
    }
    return {
      content,
      stop_reason: (msg.tool_calls && msg.tool_calls.length) ? 'tool_use' : 'end_turn',
      usage: {
        input_tokens:  (json.usage && json.usage.prompt_tokens)     || 0,
        output_tokens: (json.usage && json.usage.completion_tokens) || 0,
      },
    };
  }

  async function _callGroq(msgs, model, today) {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify({
        model: model || MODEL_GROQ,
        max_tokens: 2048,
        reasoning_effort: 'low',
        messages: _histToOpenAI(msgs, SYS_STABLE + `\n\nFecha actual: ${today}.`),
        tools: _toolsOpenAI(),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err.error && err.error.message) || `HTTP ${res.status}`);
    }
    const data = _groqToAnthropic(await res.json());
    // free=true: el nivel gratuito de Groq no cobra — se cuentan tokens pero el costo va en $0.
    try { window.JARVIS && JARVIS.addApiUsage && JARVIS.addApiUsage(model || MODEL_GROQ, data.usage.input_tokens, data.usage.output_tokens, true); } catch (e) {}
    return data;
  }

  async function _call(msgs, model) {
    // Bloque dinámico: lo único que cambia por turno/día va DESPUÉS del breakpoint de caching.
    const today = (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0, 10);
    msgs = _paraApi(msgs);
    if (_isGroq()) return _callGroq(msgs, model, today);   // el prompt caching es solo de Anthropic
    const sys = [
      { type: 'text', text: SYS_STABLE, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: `Fecha actual: ${today}.` },
    ];

    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: model || MODEL_FAST, max_tokens: 1024, system: sys, tools: _activeTools(), messages: msgs }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || `HTTP ${res.status}`);
    }
    const data = await res.json();
    try { window.JARVIS && JARVIS.addApiUsage && JARVIS.addApiUsage(model || MODEL_FAST, data.usage?.input_tokens || 0, data.usage?.output_tokens || 0); } catch (e) {}
    return data;
  }

  /* ── agent loop ── */
  async function _run(model) {
    busy = true;
    _showTyping();
    _setStatus('● PROCESANDO', false);

    try {
      let data = await _call(apiHist, model);

      // tool-use loop
      while (data.stop_reason === 'tool_use') {
        // add assistant turn (may include tool_use blocks)
        _sumarApi({ role: 'assistant', content: data.content });

        const results = [];
        for (const blk of data.content) {
          if (blk.type !== 'tool_use') continue;
          try {
            const out = await _exec(blk.name, blk.input);
            results.push({ type: 'tool_result', tool_use_id: blk.id, content: out });
          } catch (e) {
            console.error('[agent] tool_use falló:', blk.name, e);
            results.push({
              type: 'tool_result',
              tool_use_id: blk.id,
              content: JSON.stringify({ ok: false, error: String(e && e.message || e) }),
              is_error: true,
            });
          }
        }
        // Este push debe correr SIEMPRE que hubo bloques tool_use (incluso si _exec tiró),
        // para que el historial nunca quede con un tool_use sin su tool_result (400 en toda llamada futura).
        _sumarApi({ role: 'user', content: results });
        data = await _call(apiHist, model);
      }

      // final text
      const txt = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
      if (txt) {
        _sumarApi({ role: 'assistant', content: txt });
        _hideTyping();
        _addMsg('assistant', txt, model);
      } else {
        _hideTyping();
      }
    } catch (err) {
      _hideTyping();
      const msg = err.message || '';
      if (msg.includes('401') || msg.includes('invalid') || msg.includes('auth')) {
        _sysmsg('❌ API key inválida — actualizala en ⚙️');
        agentShowSetup();
      } else {
        _sysmsg('❌ ' + (msg || 'Error de conexión'));
      }
    }

    _persist();
    busy = false;
    _setStatus('● LISTO', true);
  }

  // Punto de entrada para tests: ejecuta una tool directo, sin pasar por el modelo.
  window.JARVIS_AGENT = { exec: _exec, tools: TOOLS };
})();
