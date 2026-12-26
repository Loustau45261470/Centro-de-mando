/* ── JARVIS EARS — wake word "Hey Jarvis" + comandos de voz ──
   Toda la config vive en localStorage (por dispositivo): no toca S ni Firebase,
   por lo que no interfiere con la sincronización entre PC y celular. */
(function () {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const WAKE_RE = /\b(jarvis|yarvis|harvis|jarbis|garvis|charvis|jervis|yarbis|harbis|jarviz|j[aá]rbis|gervis)\b/i;
  const TABS_VOICE = { vida:'vida', finanzas:'finanzas', salud:'salud', conocimiento:'conocimiento', inteligencia:'ia', ia:'ia' };
  let wakeOn = localStorage.getItem('jarvis_wake') === '1';
  let rec = null, mode = 'off'; // off | passive (espera wake word) | command (espera orden)
  let cmdTimer = null, recStartedAt = 0;
  const LISTEN_MS = 32000; // ventana de escucha muy amplia, para charlas largas sin repetir "Jarvis"
  let restartTimes = [], restartTimer = null; // anti-tormenta de reinicios
  let _recConfirmed = false; // true solo cuando el motor confirmó (onstart) que el mic está realmente escuchando

  // ── Métricas honestas de reconocimiento (NO es "precisión" — no hay ground truth) ──
  // Solo cuentan eventos observables: cuántos resultados finales llegaron, cuántos quedaron
  // vacíos tras sacar la wake word, y cuántos comandos no matchearon ningún patrón hardcodeado
  // y cayeron al fallback IA. Diagnóstico consultable por consola vía JARVIS_EARS.getRecStats().
  const REC_KEYS = { total: 'jarvis_rec_total', empty: 'jarvis_rec_empty', toLlm: 'jarvis_rec_to_llm' };
  function _recMetric(key) {
    try {
      const k = REC_KEYS[key];
      if (!k) return;
      const cur = parseInt(localStorage.getItem(k) || '0', 10) || 0;
      localStorage.setItem(k, String(cur + 1));
    } catch (e) {}
  }
  function getRecStats() {
    let total = 0, empty = 0, toLlm = 0;
    try {
      total = parseInt(localStorage.getItem(REC_KEYS.total) || '0', 10) || 0;
      empty = parseInt(localStorage.getItem(REC_KEYS.empty) || '0', 10) || 0;
      toLlm = parseInt(localStorage.getItem(REC_KEYS.toLlm) || '0', 10) || 0;
    } catch (e) {}
    return { total, empty, toLlm };
  }

  // ── Confirmación por voz para acciones destructivas ──
  // Cuando JARVIS_BRAIN.execute() devuelve confirm_required, se guarda acá la acción pendiente
  // y se pregunta en voz alta. La SIGUIENTE frase final en modo comando se intercepta como
  // respuesta a esa pregunta (sí → reintenta con confirm:true; cualquier otra cosa → cancela),
  // en vez de mandarse como comando nuevo.
  let _pendingConfirm = null; // {action, args, ts}
  const CONFIRM_WINDOW_MS = 45000;
  // \b es ASCII-only: falla tras una vocal acentuada ("sí") y no reconoce formas planas
  // como "confirmado" — se usa un lookahead de espacio/puntuación/fin de cadena en su lugar,
  // y un lookahead negativo para que "si no..." no se confunda con una afirmación.
  const CONFIRM_AFFIRM_RE = /^(s[ií](?!\s*,?\s*no\b)|yes|yep|sure|ok(?:ay)?|dale|confirm(?:o|ado)|hacelo|adelante|do it|affirmative)(?=[\s,.!?]|$)/i;

  // La respuesta a «¿pesos o dólares?» es solo la moneda: una orden que la nombra de paso no cuenta.
  const MONEDA_RE = /^(?:(?:en|son|es|eran|fueron)\s+)?(d[oó]lar(?:es)?|usd|pesos|ars)(?:\s+(?:estadounidenses|argentinos))?[\s,.!?]*$/i;

  // Resuelve la frase como respuesta a una confirmación pendiente, si corresponde.
  // Devuelve true si la consumió (no debe procesarse como comando nuevo).
  function _tryConsumePendingConfirm(raw) {
    if (!_pendingConfirm) return false;
    const pc = _pendingConfirm; _pendingConfirm = null;
    if (Date.now() - pc.ts > CONFIRM_WINDOW_MS) return false; // expiró: descartar y seguir como comando normal
    const trimmed = (raw || '').trim();
    const moneda = pc.currency ? trimmed.match(MONEDA_RE) : null;
    if (pc.currency && !moneda) return false;   // no contestó la moneda: es otra orden
    if (moneda) _convo.push({ role: 'user', text: trimmed });
    if (moneda || CONFIRM_AFFIRM_RE.test(trimmed)) {
      let res;
      const extra = moneda ? { currency: /^(d|usd)/i.test(moneda[1]) ? 'USD' : 'ARS' } : { confirm: true };
      try { res = window.JARVIS_BRAIN ? JARVIS_BRAIN.execute(pc.action, Object.assign({}, pc.args, extra, { _source: 'voice' })) : null; }
      catch (e) { res = { ok: false, msg: "I'm afraid something went wrong, sir." }; }
      const spoken = (res && res.ok === false) ? (res.msg || "I couldn't do that, sir.") : 'Done, sir.';
      _convo.push({ role: 'model', text: spoken }); if (_convo.length > 12) _convo = _convo.slice(-12);
      say(spoken, true);
    } else {
      say('Cancelled, sir.', true);
    }
    return true;
  }

  // ── Anti-eco: NUNCA escuchar la propia voz de JARVIS ──
  // Mientras habla, se aborta el reconocimiento (descarta el buffer de audio, así su voz jamás
  // se transcribe). Tras terminar, se espera un cooldown antes de reabrir, para tragar la cola
  // que el reconocedor finaliza un instante después. Esto rompe el loop TTS→mic→comando.
  const ECHO_COOLDOWN = 1400; // ms tras terminar de hablar
  let _micSuppressed = false, _suppressedAt = 0;
  function _jarvisTalking() { try { return !!(window.JARVIS && JARVIS.isSpeaking()); } catch(e){ return false; } }
  // ¿es (o acaba de ser) su propia voz? — guarda a nivel de resultado, por si algo se filtra
  function _selfEcho() {
    try { return !!(window.JARVIS && (JARVIS.isSpeaking() || (JARVIS.recentlySpoke && JARVIS.recentlySpoke(ECHO_COOLDOWN)))); }
    catch(e){ return false; }
  }
  setInterval(() => {
    if (mode === 'off') { _micSuppressed = false; return; }
    const talking = _jarvisTalking();
    if (talking && !_micSuppressed) {
      // JARVIS empezó a hablar → apagar el micrófono para no oírse a sí mismo
      _micSuppressed = true; _suppressedAt = Date.now();
      if (rec) { try { rec.onend = null; rec.abort(); } catch(e){} rec = null; _recConfirmed = false; }
      if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    } else if (_micSuppressed && (!_selfEcho() || Date.now() - _suppressedAt > 8000)) {
      // terminó de hablar (o safety: 8s máx) → reabrir el micrófono fresco
      _micSuppressed = false;
      _scheduleRestart();
    }
  }, 150);

  function _ui() {
    if (window.JARVIS_FX) JARVIS_FX.setState(mode === 'off' ? 'off' : mode);
    _updateWakeBtn();
  }

  /* ── Motor de reconocimiento (es-AR) ── */
  function startRec() {
    if (!SR || rec || mode === 'off' || _micSuppressed) return;
    rec = new SR();
    rec.lang = 'es-AR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = (e.results[i][0].transcript || '').trim();
        if (!text) continue;

        if (!e.results[i].isFinal) {
          if (mode === 'command') {
            if (_selfEcho()) continue; // no reaccionar a su propia voz (ni a su eco reciente)
            // Seguís hablando: extender la ventana y mostrar transcripción en vivo
            clearTimeout(cmdTimer); cmdTimer = setTimeout(commandTimeout, LISTEN_MS);
            if (typeof showToast === 'function') showToast('🎙️ ' + text + '…');
          } else if (mode === 'passive' && WAKE_RE.test(text) && !_selfEcho()) {
            // Wake word en resultado parcial: reaccionar ya (los finales a veces tardan o no llegan)
            const after = text.replace(WAKE_RE, '').replace(/^[,.\s]+/, '').trim();
            enterCommand();
            if (!after && window.JARVIS) JARVIS.speak('Yes, sir?');
          } else if (mode === 'dictado') {
            if (_selfEcho()) continue; // no reaccionar a su propia voz
            if (typeof showToast === 'function') showToast('📝 ' + text + '…'); // feedback en vivo, NO extiende timer ni es comando
          }
          continue;
        }

        // Resultado final
        if (mode === 'command') {
          _recMetric('total'); // resultado final capturado en modo comando (métrica honesta, no "precisión")
          if (_selfEcho()) continue; // descartar el eco de su propia voz (incluye el cooldown posterior)
          // Quitar el wake word si vino pegado a la orden ("jarvis cambiá a finanzas")
          const cmd = text.replace(WAKE_RE, '').replace(/^[,.\s]+/, '').trim();
          if (!cmd) { _recMetric('empty'); continue; } // era solo "jarvis" — seguir esperando la orden
          clearTimeout(cmdTimer);                                   // pausar el cierre mientras procesa y responde
          if (_tryConsumePendingConfirm(cmd)) { followUp(); continue; } // era la respuesta a "¿borro X?", no un comando nuevo
          Promise.resolve(handleCommand(cmd)).finally(followUp);    // tras responder, sigue escuchando (charla continua)
        } else if (mode === 'passive') {
          if (_selfEcho()) continue; // no escucharse a sí mismo (ni su eco reciente)
          const m = text.match(WAKE_RE);
          if (!m) continue;
          const after = text.slice(text.search(WAKE_RE) + m[0].length).replace(/^[,.\s]+/, '').trim();
          if (after.split(/\s+/).filter(Boolean).length >= 2) { enterCommand(); Promise.resolve(handleCommand(after)).finally(followUp); } // orden directa + abrir la charla
          else { enterCommand(); if (window.JARVIS) JARVIS.speak('Yes, sir?'); }
        } else if (mode === 'dictado') {
          if (_selfEcho()) continue; // no procesar la propia voz de JARVIS como dictado
          _dictadoHandleFinal(text); // NO dispara wake word, NO matchea comandos, NO cae al LLM — solo acumula/cierra/cancela
        }
      }
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        wakeOn = false; localStorage.setItem('jarvis_wake', '0');
        mode = 'off'; stopRec(); _ui(); _updateWakeBtn();
        if (typeof showToast === 'function') showToast('🎙️ Chrome bloqueó el micrófono — clic en el candado de la barra de direcciones → permitir Micrófono', 7000);
      } else if (e.error === 'audio-capture') {
        mode = 'off'; stopRec(); _ui();
        if (typeof showToast === 'function') showToast('🎙️ No se detectó micrófono — revisá que esté conectado y sea el predeterminado en Windows', 7000);
      } else if (e.error === 'network' && mode === 'command') {
        if (typeof showToast === 'function') showToast('🎙️ Sin conexión con el servicio de voz de Google', 5000);
      }
      // 'no-speech' y 'aborted' son normales — el reinicio automático de onend los cubre
    };
    rec.onend = () => {
      rec = null; _recConfirmed = false;
      _scheduleRestart(); // reinicio automático (Chrome corta la sesión solo)
    };
    rec.onstart = () => { _recConfirmed = true; _ui(); }; // confirma que el mic quedó realmente escuchando
    try { rec.start(); recStartedAt = Date.now(); restartTimes.push(recStartedAt); }
    catch(e) { rec = null; restartTimes.push(Date.now()); _scheduleRestart(); }
  }

  // Reinicio resiliente: espaciado normal, pero si Chrome entra en bucle de cortes
  // (throttling o micrófono perdido) se frena para darle tiempo a recuperarse en lugar
  // de tormentear reinicios — que es justo lo que dejaba la escucha intermitente.
  function _scheduleRestart() {
    if (mode === 'off' || restartTimer || _micSuppressed) return;
    const now = Date.now();
    restartTimes = restartTimes.filter(t => now - t < 30000);
    if (restartTimes.length >= 8) {
      // 8 reinicios en 30s pese a la desaceleración de abajo: el mic no logra mantenerse activo — apagar honestamente
      restartTimes = [];
      wakeOn = false; localStorage.setItem('jarvis_wake', '0');
      mode = 'off'; stopRec(); _ui(); _updateWakeBtn();
      if (typeof showToast === 'function') showToast('🎤 No pude mantener el micrófono activo — wake word desactivado', 7000);
      return;
    }
    const delay = restartTimes.filter(t => now - t < 10000).length >= 5 ? 2000 : 250;
    restartTimer = setTimeout(() => { restartTimer = null; startRec(); }, delay);
  }

  function stopRec() {
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    if (!rec) return;
    const r = rec; rec = null; _recConfirmed = false;
    try { r.onend = null; r.stop(); } catch(e) {}
  }

  // Watchdog: cubre dos fallas de Chrome que dejaban a JARVIS sordo de forma intermitente.
  // (1) onend nunca disparó y no quedó reconocimiento vivo → reiniciar.
  // (2) "zombie": el reconocimiento sigue vivo pero Chrome dejó de capturar sin avisar
  //     (no dispara onend). Las sesiones continuas largas se degradan; reciclarlas en
  //     reposo cada ~50s mantiene la escucha sana y mata cualquier sesión zombie.
  setInterval(() => {
    if (mode === 'off') return;
    if (!rec) { _scheduleRestart(); return; }
    if (mode === 'passive' && Date.now() - recStartedAt > 50000) {
      stopRec();          // corta la sesión vieja…
      _scheduleRestart(); // …y arranca una fresca
    }
  }, 4000);

  // El cierre por silencio NO corre mientras JARVIS está hablando: la charla queda viva y
  // te da la ventana completa recién cuando terminó de hablar y te quedaste callado.
  function commandTimeout(tries) {
    tries = tries || 0;
    // Esperar a que termine de hablar, pero con tope (~30s) por si isSpeaking quedara trabado.
    if (tries < 20 && window.JARVIS && JARVIS.isSpeaking()) { cmdTimer = setTimeout(() => commandTimeout(tries + 1), 1500); return; }
    exitCommand();
  }
  // Tras responder una orden, reabrir la ventana para seguir la conversación sin repetir "Jarvis".
  function followUp() {
    if (mode !== 'command') return;        // si saliste manualmente, no reabrir
    clearTimeout(cmdTimer);
    cmdTimer = setTimeout(commandTimeout, LISTEN_MS);
  }

  function enterCommand() {
    mode = 'command'; _ui();
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; } // no dejar un reinicio del watchdog pisando el arranque
    clearTimeout(cmdTimer);
    cmdTimer = setTimeout(commandTimeout, LISTEN_MS); // si te quedás en silencio, vuelve a reposo
    _checkMic();
    _startMeter();
    if (typeof showToast === 'function') showToast('🎙️ Te escucho — hablá ahora');
    startRec();
  }

  // ── Medidor de nivel: el botón brilla según cuán fuerte capta el micrófono ──
  // Sirve para calibrar la amplificación de Windows viendo la señal en vivo
  let _meterCtx = null, _meterStream = null, _meterRaf = null;
  async function _startMeter() {
    if (_meterStream || !navigator.mediaDevices?.getUserMedia) return;
    try {
      _meterStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      _meterCtx = new (window.AudioContext || window.webkitAudioContext)();
      try { _meterCtx.resume(); } catch(e) {}
      const src = _meterCtx.createMediaStreamSource(_meterStream);
      const an = _meterCtx.createAnalyser(); an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let max = 0;
        for (let i = 0; i < buf.length; i++) { const d = Math.abs(buf[i] - 128); if (d > max) max = d; }
        const lvl = Math.min(1, max / 50);
        if (window.JARVIS_FX) JARVIS_FX.setLevel(lvl); // alimenta la red neuronal con el nivel de voz en vivo
        _meterRaf = requestAnimationFrame(tick);
      };
      tick();
    } catch(e) {}
  }
  function _stopMeter() {
    if (_meterRaf) { cancelAnimationFrame(_meterRaf); _meterRaf = null; }
    if (_meterStream) { _meterStream.getTracks().forEach(t => t.stop()); _meterStream = null; }
    if (_meterCtx) { try { _meterCtx.close(); } catch(e) {} _meterCtx = null; }
    if (window.JARVIS_FX) JARVIS_FX.setLevel(0);
  }

  async function _checkMic() {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      if (!devs.some(d => d.kind === 'audioinput')) {
        if (typeof showToast === 'function') showToast('🎙️ Windows no reporta ningún micrófono conectado — revisá Configuración → Sistema → Sonido', 7000);
      }
    } catch(e) {}
  }

  function exitCommand() {
    clearTimeout(cmdTimer);
    _stopMeter();
    mode = wakeOn ? 'passive' : 'off'; _ui();
    if (mode === 'off') stopRec();
  }

  /* ── Modo DICTADO — habla libre que se acumula en un buffer y se guarda como captura ──
     Aditivo: no toca command/passive/off ni sus timers/transiciones existentes. Se entra
     desde modo command (patrón de voz normal, ver DICTADO_ENTER_RE en _handleCommandInner)
     y no está sujeto al commandTimeout — solo se sale por cierre, cancelación o el tope de
     caracteres. */
  // Cierre/cancelación con lookahead en vez de \b de cierre: \b es ASCII-only (ver CONFIRM_AFFIRM_RE
  // más arriba) y varias alternativas terminan en vocal acentuada ("terminé", "cancelá", "guardá").
  const DICTADO_ENTER_RE = /\b(tom[aá] nota|modo dictado|dictado|dictar|anot[aá] esto|quiero dictar)\b/i;
  const DICTADO_CLOSE_RE = /\b(listo|termin[eé]|termin[aá]|fin del dictado|guard[aá]( eso)?|eso es todo|dej[aá] de dictar)(?=[\s,.!?]|$)/i;
  const DICTADO_CANCEL_RE = /\b(cancel[aá]|olvidalo|borr[aá] eso|dej[aá]lo)(?=[\s,.!?]|$)/i;
  const DICTADO_MAX_CHARS = 5000;
  let dictadoBuffer = '';
  let dictadoPrevMode = 'off'; // modo antes de entrar (siempre 'command' en uso real); el restore usa wakeOn, igual que exitCommand

  function enterDictado() {
    dictadoPrevMode = mode;
    mode = 'dictado';
    dictadoBuffer = '';
    clearTimeout(cmdTimer); // el dictado no se corta por el timeout de silencio de modo comando
    _ui();
    say("Dictation mode on, sir. Tell me when you're done.", true);
  }

  function exitDictado() {
    mode = wakeOn ? 'passive' : 'off'; // mismo criterio que exitCommand
    _ui();
    if (mode === 'off') stopRec();
  }

  // Hook de test/depuración: estado legible del modo dictado.
  function getDictadoState() { return { active: mode === 'dictado', buffer: dictadoBuffer }; }

  // Procesa un transcript FINAL mientras se está en modo dictado. Factorizado en función nombrada
  // (en vez de vivir inline en onresult) para poder testearlo sin SpeechRecognition real.
  function _dictadoHandleFinal(text) {
    text = (text || '').trim();
    if (!text) return;
    const closeM = text.match(DICTADO_CLOSE_RE);
    if (closeM) {
      const before = text.slice(0, closeM.index).trim();
      if (before) dictadoBuffer = (dictadoBuffer ? dictadoBuffer + ' ' : '') + before;
      const toSave = dictadoBuffer.trim();
      dictadoBuffer = '';
      exitDictado();
      if (toSave) {
        try { window.JARVIS_BRAIN && JARVIS_BRAIN.execute('capture', { text: toSave, _source: 'voice' }); } catch (e) {}
        say('Noted, sir.', true);
      } else {
        say('Nothing to save, sir.', true);
      }
      return;
    }
    const cancelM = text.match(DICTADO_CANCEL_RE);
    if (cancelM) {
      dictadoBuffer = '';
      exitDictado();
      say('Discarded, sir.', true);
      return;
    }
    dictadoBuffer = (dictadoBuffer ? dictadoBuffer + ' ' : '') + text;
    if (dictadoBuffer.length > DICTADO_MAX_CHARS) {
      const toSave = dictadoBuffer.trim();
      dictadoBuffer = '';
      exitDictado();
      try { window.JARVIS_BRAIN && JARVIS_BRAIN.execute('capture', { text: toSave, _source: 'voice' }); } catch (e) {}
      say("That's a lot, sir — saving what we have.", true);
    }
  }

  // Hook de test/depuración: simula un resultado FINAL de reconocimiento en modo dictado
  // (no hace nada si no se está en modo dictado, igual que el handler real de onresult).
  function feedDictado(text) {
    if (mode !== 'dictado') return;
    _dictadoHandleFinal(text);
  }

  /* ── Router de comandos (español) ── */
  function _norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function say(text, dynamic) { if (window.JARVIS) JARVIS.speak(text, dynamic ? { dynamic: true } : undefined); }

  // Traduce a inglés un texto generado localmente en español (briefing/insights del centro de mando),
  // para que JARVIS lo HABLE en inglés aunque la tarjeta en pantalla siga en español.
  // Sin key de IA o ante cualquier error → devuelve null (el llamador usa un respaldo en inglés: JARVIS
  // NUNCA lee el español con la voz inglesa).
  let _translateWarned = false; // toast de degradación una sola vez por sesión, no en cada llamada
  async function _translateEN(text) {
    const key = localStorage.getItem('jarvis_gemini_key');
    if (!key || !text) return null;
    const sysT = 'Translate the user message into natural, fluent English. Keep it concise and faithful. Reply with ONLY the English translation — no quotes, no notes, no preamble.';
    const headers = { 'Content-Type': 'application/json' };
    let url, body, parse;
    try {
      if (key.startsWith('gsk_') || key.startsWith('sk-or-')) {
        const isGroq = key.startsWith('gsk_');
        url = isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
        headers['Authorization'] = 'Bearer ' + key;
        body = { model: isGroq ? 'openai/gpt-oss-120b' : 'meta-llama/llama-3.3-70b-instruct:free',
          messages: [{ role: 'system', content: sysT }, { role: 'user', content: text }], max_tokens: isGroq ? 700 : 300, temperature: 0 };
        if (isGroq) body.reasoning_effort = 'low';   // gpt-oss razona: sin techo holgado la traduccion vuelve vacia
        parse = d => d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
      } else {
        url = key.startsWith('AQ.')
          ? 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent'
          : 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
        headers['x-goog-api-key'] = key;
        body = { systemInstruction: { parts: [{ text: sysT }] }, contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: { maxOutputTokens: 300, temperature: 0, thinkingConfig: { thinkingBudget: 0 } } };
        parse = d => d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts[0].text;
      }
      const ctrl = new AbortController();
      const tout = setTimeout(() => ctrl.abort(), 5000);
      let res;
      try { res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal }); }
      finally { clearTimeout(tout); }
      if (!res.ok) return null;
      const data = await res.json();
      return ((parse(data) || '') + '').trim() || null;
    } catch (e) {
      console.warn('JARVIS translate error:', e.message);
      if (!_translateWarned) {
        _translateWarned = true;
        if (typeof showToast === 'function') showToast('🌐 Traducción no disponible — JARVIS dirá un aviso corto en inglés', 5000);
      }
      return null;
    }
  }
  // Hablar en inglés un texto que puede venir en español (traduce y luego habla)
  // Sin traducción disponible → respaldo genérico en inglés (en:''), nunca el español.
  // pre/post: frases ya en inglés que rodean al texto (saludo, metas) y se dicen igual aunque falle la traducción.
  function sayEN(text, pre, post) {
    const wrap = s => [pre, s, post].filter(Boolean).join(' ');
    _translateEN(text).then(en => { if (en) say(wrap(en), true); else if (window.JARVIS) JARVIS.speak(text, { dynamic: true, en: wrap(JARVIS.GENERIC_EN) }); });
  }
  // Nombres de sección (ids internos en español) → inglés, para que la voz no diga "finanzas".
  const _TAB_EN = { vida: 'Life', finanzas: 'Finance', salud: 'Health', conocimiento: 'Knowledge', ia: 'Intelligence' };
  window.JARVIS_EARS_sayEN = sayEN;   // reutilizable desde otros módulos (p. ej. paleta de comandos)

  let _cmdBusy = false, _cmdBusyTimer = null;
  function _setCmdBusy(v) { _cmdBusy = v; _updateWakeBtn(); }
  async function handleCommand(raw) {
    if (_cmdBusy) { if (typeof showToast === 'function') showToast('⚙️ Procesando tu comando anterior…', 2000); return; }
    _setCmdBusy(true);
    // Watchdog: si _handleCommandInner no liberara (cuelgue imprevisto), auto-resetear a los 25s.
    // Sin esto, un comando colgado deja _cmdBusy trabado y bloquea TODOS los comandos siguientes.
    clearTimeout(_cmdBusyTimer);
    _cmdBusyTimer = setTimeout(() => _setCmdBusy(false), 25000);
    try { return await _handleCommandInner(raw); }
    finally { clearTimeout(_cmdBusyTimer); _setCmdBusy(false); }
  }
  async function _handleCommandInner(raw) {
    const t = _norm(raw);
    if (typeof showToast === 'function') showToast('🎙️ ' + raw);

    // silenciar
    if (/\b(silencio|callate|basta|pará de hablar|para de hablar)\b/.test(t)) {
      if (window.JARVIS) JARVIS.stopSpeaking();
      return;
    }

    // cambiar de pestaña
    if (/\b(anda|abri|cambia|mostra|pone|vamos|lleva|ir|pestana|seccion)\b/.test(t)) {
      for (const [word, tab] of Object.entries(TABS_VOICE)) {
        // Límite de palabra en vez de includes: la clave 'ia' (2 letras) matcheaba dentro de
        // "cambia"/"guardia"/etc y mandaba a la pestaña Inteligencia por accidente. t está
        // normalizado (sin acentos, minúsculas) y las claves son ASCII → \b se comporta bien.
        if (new RegExp('\\b' + word + '\\b').test(t)) {
          const btn = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
          if (btn) { btn.click(); say(`Switching to ${_TAB_EN[tab] || 'that section'}, sir.`, true); return; }
        }
      }
    }

    // crear proyecto: "creá un proyecto llamado X [en finanzas]"
    let m = raw.match(/cre[aá]\w*\s+(?:un\s+)?proyecto\s+(?:llamado\s+|que se llame\s+)?(.+)/i);
    if (m && window.PROY_VOICE) {
      let name = m[1].trim(), tab = 'vida';
      const mt = _norm(name).match(/\s+en\s+(vida|finanzas|salud|conocimiento|inteligencia|ia)\s*$/);
      if (mt) { tab = TABS_VOICE[mt[1]]; name = name.slice(0, mt.index).trim(); }
      if (name) {
        PROY_VOICE.addProject(tab, name.charAt(0).toUpperCase() + name.slice(1));
        _translateEN(name).then(n => say(`Project ${n ? '"' + n + '" ' : ''}created in ${_TAB_EN[tab] || 'that section'}, sir. I'll keep an eye on it.`, true));
        return;
      }
    }

    // marcar hábito: "marcá el hábito de lectura", "registré entrenamientos", "marcá lectura como parcial/descanso"
    if ((/\bhabito\b/.test(t) || /\bregistr/.test(t)) && window.PROY_VOICE) {
      let status = 'done';
      if (/\bparcial\b/.test(t)) status = 'partial';
      else if (/\bincumpl\w*\b/.test(t) || /\bno\s+(lo\s+)?(hice|cumpl\w*|entren\w*|fui|pude)\b/.test(t) || /\bme\s+lo\s+salte[eé]\w*\b/.test(t) || /\bfalt[eé]\w*\b/.test(t)) status = 'missed';
      else if (/\bdescans/.test(t)) status = 'rest';
      const name = raw
        .replace(/\b(marc[aá]\w*|registr[aáeéó]\w*|complet[aá]\w*|anot[aá]\w*|tild[aá]\w*|pon[eé]\w*)\b/gi, ' ')
        .replace(/\b(el|la|los|las|un|una|unos|unas|mi|mis|de|del|hoy|como|hecho|hecha|completo|completa|completado|completada|parcial|incumpl[ií]\w*|incumplido|incumplida|no|lo|me|hice|cumpl[ií]\w*|entren[eé]\w*|fui|pude|salte[eé]\w*|falt[eé]\w*|descanso|descans[eé]|h[aá]bito|h[aá]bitos)\b/gi, ' ')
        .replace(/\s+/g, ' ').trim();
      const marked = PROY_VOICE.markHabit(name, status);
      if (marked) {
        const w = status === 'partial' ? 'logged as partial' : status === 'missed' ? 'marked as missed' : status === 'rest' ? 'marked as a rest day' : 'marked as done';
        _translateEN(marked).then(n => say(n ? `"${n}" ${w} for today, sir.` : `Habit ${w} for today, sir.`, true));
      } else say(`I couldn't find a habit matching that, sir.`, true);
      return;
    }

    // completar tarea: "marcá como hecha X" / "completá X"  (si no es tarea, prueba como hábito)
    m = raw.match(/(?:marc[aá]\w*|complet[aá]\w*|termin[aá]\w*|tild[aá]\w*)\s+(?:como\s+(?:hecha|hecho|completa|completada|completado)\s+)?(?:la\s+tarea\s+)?(.+)/i);
    if (m && window.PROY_VOICE) {
      const done = PROY_VOICE.completeTask(m[1].trim());
      if (done) { _translateEN(done).then(n => say(n ? `"${n}" marked as complete, sir. Well done.` : 'Task marked as complete, sir. Well done.', true)); return; }
      const h = PROY_VOICE.markHabit(m[1].trim(), 'done');
      if (h) { _translateEN(h).then(n => say(n ? `"${n}" marked as done for today, sir.` : 'Habit marked as done for today, sir.', true)); return; }
      // ni tarea ni hábito → que lo resuelva el cerebro IA (puede ser objetivo trimestral, meta del día, etc.)
    }

    // pendientes / vencidas
    if (/\b(pendiente|pendientes|vencid\w+|atrasad\w+)\b/.test(t) && window.PROY_VOICE) {
      const s = PROY_VOICE.stats();
      say(`You have ${s.pending} pending tasks, ${s.overdue} of them overdue, sir.`, true);
      return;
    }

    // hora / fecha
    if (/que hora/.test(t)) {
      const d = new Date();
      say(`It's ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}, sir.`, true);
      return;
    }
    if (/que dia/.test(t)) {
      say(`Today is ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, sir.`, true);
      return;
    }

    // tema visual
    if (/\b(tema|modo)\b/.test(t) && typeof applyTheme === 'function') {
      const map = { bloomberg:'bloomberg', ambar:'amber', radar:'radar', infrarrojo:'infrared', normal:'', clasico:'' };
      for (const [w, th] of Object.entries(map)) {
        if (t.includes(w)) { applyTheme(th); say('Theme changed, sir.', true); return; }
      }
    }

    // principio del día (principios.js): el texto exacto queda en pantalla (español); la voz dice el aviso en inglés
    if (/\b(principio del dia|principio de hoy|que principio|cual principio)\b/.test(t) && window.Principios && Principios.delDia) {
      const dd = Principios.delDia(); if (dd) { Principios.mostrarDelDia(dd); Principios.decirDelDia(dd); } else { if (typeof showToast === 'function') showToast('No tenés principios para recordar hoy.'); if (window.JARVIS) JARVIS.speak('No tenés principios para recordar hoy.', { lang: 'es', en: "You have no principles to recall today, sir." }); }
      return;
    }

    // briefing / informe del sistema (motor de inteligencia)
    if (/\b(briefing|informe|como voy|como vengo|como vamos)\b/.test(t) && window.JARVIS_INTEL) {
      const c = document.querySelector('.intel-card'); if (c) { JARVIS_INTEL.renderCard(); c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      sayEN(JARVIS_INTEL.briefing());   // datos en español → hablado en inglés
      return;
    }

    // modo dictado: habla libre que se acumula y se guarda como nota al cerrar (ver DICTADO_* arriba)
    if (DICTADO_ENTER_RE.test(t)) {
      enterDictado();
      return;
    }

    // pedido a Claude Code: "pedile/decile/preguntale a claude que X" o "claude, que X"
    // encola la tarea en Firestore (jarvis-bridge.js la levanta el poller local) y confirma corto.
    if (/\b(pedile?|decile?|deci|preguntale?)\s+a\s+claude\b/i.test(raw) || /\bclaude\b[,\s]+que\b/i.test(raw)) {
      const cm = raw.match(/claude[,\s]+(?:que\s+)?(.+)/i);
      const tarea = cm && cm[1] ? cm[1].trim() : '';
      if (window.JARVIS_BRIDGE && tarea) {
        JARVIS_BRIDGE.enqueue(tarea, 'voz');
        say("On it, sir. I'll let you know when Claude is done.", true);
        return;
      }
      // sin puente disponible o sin tarea extraída → no interceptar, sigue el flujo normal
    }

    // fallback → cerebro IA: responde sobre cualquier dato y ejecuta cualquier acción del centro de mando
    _recMetric('toLlm');
    if (window.JARVIS_FX) JARVIS_FX.setState('thinking');
    try {
      const ans = await askGemini(raw);
      if (ans) _handleBrain(ans);
    } catch (e) {
      console.warn('JARVIS brain error:', e.message);
      say("I'm afraid my reasoning engine is offline, sir.", true);
    } finally { _ui(); }
  }

  let _convo = [];   // memoria conversacional corta (multi-turno) para askGemini

  // Extrae el primer objeto JSON balanceado (tolera texto antes o después del JSON)
  function _extractJSON(raw) {
    let s = ('' + raw).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = s.indexOf('{');
    if (start < 0) return null;
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { if (--depth === 0) { try { return JSON.parse(s.slice(start, i + 1)); } catch (e) { return null; } } }
    }
    return null;
  }

  // Interpreta la respuesta JSON del cerebro: ejecuta la acción (si hay) y habla la confirmación.
  // Siempre registra exactamente un turno de respuesta en _convo (balanceado con el del usuario).
  function _handleBrain(raw) {
    const parsed = _extractJSON(raw);
    // en = lo que se HABLA (inglés); es = lo que se MUESTRA (español). Los mensajes armados en código ya son inglés.
    let en = '', es = '';
    let codeEN = false;    // true → en viene de código (plantilla inglesa), no del LLM
    let segments = null;   // set cuando la acción devuelve una respuesta con plantilla fija (ver jarvis-brain.js _buildSegments)
    const fromLLM = () => { const bi = JARVIS.parseBilingual(parsed); es = bi.es; en = bi.en; if (!es && !en) { en = 'Done, sir.'; codeEN = true; } };
    if (!parsed) {
      // no vino como JSON: no se lee (puede ser español o JSON cortado) → respaldo genérico; se muestra si es texto legible
      const t = ('' + raw).trim(); es = t.charAt(0) === '{' ? '' : t;
      // JSON cortado: no queda nada que mostrar → al menos la frase de respaldo en voz (antes quedaba mudo)
      if (!es) { en = (window.JARVIS && JARVIS.GENERIC_EN) || "Sir, I've put the details on screen."; codeEN = true; }
    } else if (parsed.action && parsed.action !== 'none' && window.JARVIS_BRAIN) {
      const res = JARVIS_BRAIN.execute(parsed.action, Object.assign({}, parsed.args || {}, { _source: 'voice' }));
      if (res && (res.confirm_required || res.ask_currency)) {
        _pendingConfirm = { action: parsed.action, args: Object.assign({}, parsed.args || {}, res.confirmArgs), ts: Date.now(), currency: !!res.ask_currency };   // con el id de lo elegido
        en = res.msg || 'Shall I proceed, sir?'; codeEN = true;
      } else if (res && Array.isArray(res.segments)) {
        // Plantilla fija ya armada en código (report_balance/report_goals_today/report_habits):
        // ignoramos reply/res.msg para el habla, en solo alimenta la memoria conversacional.
        segments = res.segments;
        en = segments.map(s => s.t).join(''); codeEN = true;
      } else if (res && res.ok === false) {
        en = res.msg || "I couldn't do that, sir."; codeEN = true;
      } else fromLLM();
    } else fromLLM();
    _convo.push({ role: 'model', text: en || es || 'Done, sir.' });
    if (_convo.length > 12) _convo = _convo.slice(-12);
    if (es && !codeEN && typeof showToast === 'function') showToast('🤖 ' + es, 7000);   // pantalla en español
    if (segments && window.JARVIS && typeof JARVIS.speakSegments === 'function') JARVIS.speakSegments(segments);
    else if (codeEN) say(en, true);
    else if (window.JARVIS) JARVIS.speak(es || en, { dynamic: true, en });   // en '' → respaldo genérico, nunca el español
  }

  /* ── Gemini (free tier) — key por dispositivo, nunca en el repo ── */
  async function askGemini(question) {
    const key = localStorage.getItem('jarvis_gemini_key');
    if (!key) {
      say('I need a Gemini API key to answer that, sir. You can add one in the appearance panel.', true);
      if (typeof showToast === 'function') showToast('🔑 Falta la API key de Gemini (panel de temas)');
      return null;
    }
    let snap = '', actions = '';
    try { if (window.JARVIS_BRAIN) { snap = JARVIS_BRAIN.snapshot(); actions = JARVIS_BRAIN.ACTIONS_HELP; } } catch(e) {}
    let isNight = false;
    try { isNight = !!(window.JARVIS && JARVIS.isNight && JARVIS.isNight()); } catch(e) {}
    let sys =
'You are JARVIS, the AI butler of this personal command center. The user speaks Spanish (rioplatense). Every reply has TWO versions of the same content: "reply" in natural Spanish (rioplatense, shown on screen) and "say_en" in natural, fluent English (spoken aloud by a British voice), addressing him as "sir", precise with a touch of dry wit. Today is ' + new Date().toDateString() + '.\n\n' +
'IMPORTANT — LANGUAGE: All the command center DATA in CONTEXT (task names, project names, goals, subjects, reminders, notes, etc.) is written in Spanish. In "say_en" TRANSLATE it naturally into English — never put Spanish text there. For example a task "Comprar leche" must be said as "Buy milk". "say_en" must be entirely fluent English, including every item name you mention, with no emojis, markdown or URLs, and amounts written plainly (e.g. "about 7.9 million pesos"). (You still match items against the Spanish CONTEXT internally for actions.)\n\n' +
'You can READ the full state of the command center (CONTEXT below) AND act on it (create, mark/complete, edit, delete). ' +
'Respond with ONLY a single JSON object — no markdown, no text around it:\n' +
'{"action":"<an action name below, or none>","args":{...},"reply":"<your reply in Spanish for the screen, max 2 sentences>","say_en":"<the same reply in English, spoken aloud, max 2 sentences>"}\n' +
'If the user only asks something, use "action":"none" and answer in "reply"/"say_en" using the CONTEXT (e.g. the quarterly objectives are listed there). ' +
'If he asks to create/mark/complete/edit/delete anything, choose the matching action, fill args, and confirm in "reply"/"say_en". ' +
'For "search"/"name" args use a short distinctive fragment of the item so it can be matched.\n\n' +
'CRITICAL SAFETY RULES — obey strictly:\n' +
'1. Choose a MUTATING action (create/add/mark/complete/edit/delete/log/toggle) ONLY when THIS user message is a clear, explicit, intentional command to do exactly that.\n' +
'2. If the message is a question, a request to list/show/tell, a greeting, ambiguous, fragmented, nonsensical, or it merely repeats or echoes something you just said, you MUST use "action":"none" and only answer or acknowledge — change NOTHING.\n' +
'3. NEVER mark, complete, toggle or delete anything as a side effect of answering. Listing today\'s tasks must NEVER complete them.\n' +
'4. When in any doubt, use "action":"none". Acting without an explicit request is a serious error; doing nothing is always safe.\n\n' +
'NOTE ON DELETIONS: for delete_* actions the system itself asks the user to confirm and waits for their next reply — you do not need to ask for confirmation yourself, add "confirm":true, or retry. Just pick the delete action normally, once, and let the system handle the confirm/cancel.\n\n' +
'NOTE ON BALANCE/GOALS/HABITS REPORTS: if the user asks how much money he has / his account balance, how many goals are left today, or how many habits he has done today, use the action "report_balance", "report_goals_today" or "report_habits" respectively with args:{} — the system builds the spoken answer itself from a fixed template, so you can leave "reply":"" and "say_en":"" empty.\n\n' +
'AVAILABLE ACTIONS:\n- ' + actions + '\n\n' +
'CONTEXT (live state of the command center):\n' + snap;
    if (isNight) sys += '\n\nNIGHT MODE: it is late; keep every reply to one short sentence.';

    // Proveedor según el formato de la key — todas se pegan en el mismo campo:
    //   AIza… → Gemini (AI Studio)    AQ.… → Gemini (Vertex express, requiere API + billing)
    //   gsk_… → Groq                  sk-or-… → OpenRouter (modelos gratis)
    let url, body, parse;
    const headers = { 'Content-Type': 'application/json' };
    if (key.startsWith('sk-ant-')) {
      // Anthropic (Claude) — misma key sk-ant- que el chat de texto (jarvis-agent.js).
      url = 'https://api.anthropic.com/v1/messages';
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
      body = {
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 800,
        system: sys,
        messages: [..._convo.map(mm => ({ role: mm.role === 'model' ? 'assistant' : 'user', content: mm.text })), { role: 'user', content: question }]
      };
      parse = d => d.content?.[0]?.text;
    } else if (key.startsWith('gsk_') || key.startsWith('sk-or-')) {
      const isGroq = key.startsWith('gsk_');
      url = isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
      headers['Authorization'] = 'Bearer ' + key;
      body = {
        model: isGroq ? 'openai/gpt-oss-120b' : 'meta-llama/llama-3.3-70b-instruct:free',
        messages: [{ role: 'system', content: sys }, ..._convo.map(mm => ({ role: mm.role === 'model' ? 'assistant' : 'user', content: mm.text })), { role: 'user', content: question }],
        max_tokens: isGroq ? 1600 : 800, temperature: 0.2
      };
      if (isGroq) body.reasoning_effort = 'low';   // gpt-oss razona: sin techo holgado la respuesta vuelve vacia
      parse = d => d.choices?.[0]?.message?.content;
    } else {
      url = key.startsWith('AQ.')
        ? 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent'
        : 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
      headers['x-goog-api-key'] = key;
      body = {
        systemInstruction: { parts: [{ text: sys }] },
        contents: [..._convo.map(mm => ({ role: mm.role === 'model' ? 'model' : 'user', parts: [{ text: mm.text }] })), { role: 'user', parts: [{ text: question }] }],
        generationConfig: { maxOutputTokens: 800, temperature: 0.2, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } }
      };
      parse = d => d.candidates?.[0]?.content?.parts?.[0]?.text;
    }

    let res;
    // Timeout duro: sin esto, si la IA no responde, askGemini queda colgado para siempre y
    // _cmdBusy nunca se libera → JARVIS bloquea TODOS los comandos siguientes ("procesando…").
    const _aiCtrl = new AbortController();
    const _aiTout = setTimeout(() => _aiCtrl.abort(), 20000);
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: _aiCtrl.signal });
    } catch (e) {
      // fetch lanzó antes de llegar al servidor: red caída, CORS bloqueado, o timeout (abort)
      const msg = e.name === 'AbortError' ? 'la IA tardó demasiado (timeout)' : ('red o CORS: ' + e.message);
      if (typeof showToast === 'function') showToast('🤖 No se pudo contactar a la IA (' + msg + ')', 8000);
      throw e;
    } finally { clearTimeout(_aiTout); }
    if (!res.ok) {
      let detail = '';
      try {
        const err = await res.json();
        detail = err.error?.message || err.error || '';
        if (typeof detail !== 'string') detail = JSON.stringify(detail);
      } catch(e) {}
      if (typeof showToast === 'function') {
        const hint = (res.status === 401 || res.status === 403)
          ? ' — esa key no sirve; probá con una de Groq (console.groq.com/keys, gratis sin tarjeta)'
          : (res.status === 429 ? ' — límite de uso alcanzado, esperá un rato' : '');
        showToast('🤖 La IA rechazó el pedido (HTTP ' + res.status + ')' + (detail ? ': ' + detail.slice(0, 140) : '') + hint, 10000);
      }
      throw new Error('AI ' + res.status + ' ' + detail);
    }
    const data = await res.json();
    try {
      if (window.JARVIS && JARVIS.addApiUsage) {
        if (key.startsWith('sk-ant-')) {
          JARVIS.addApiUsage('claude-haiku-4-5-20251001', data.usage?.input_tokens || 0, data.usage?.output_tokens || 0);
        } else if (key.startsWith('gsk_') || key.startsWith('sk-or-')) {
          // Groq/OpenRouter: free/casi-free — se cuentan los tokens pero el costo se fuerza a $0.
          JARVIS.addApiUsage(body.model, data.usage?.prompt_tokens || 0, data.usage?.completion_tokens || 0, true);
        } else {
          // Gemini free tier no trae usage — solo se registra el llamado, sin costo.
          JARVIS.addApiUsage(null, 0, 0);
        }
      }
    } catch (e) {}
    const out = ((parse(data) || '') + '').trim() || null;
    if (out) { _convo.push({ role: 'user', text: question }); if (_convo.length > 12) _convo = _convo.slice(-12); }
    return out;
  }

  /* ── Toggle wake word + guardado de keys (todo por dispositivo) ── */
  function toggleWake() {
    if (!wakeOn && !SR) {
      // este navegador no tiene SpeechRecognition (p. ej. Firefox) — no fingir que quedó escuchando
      wakeOn = false; localStorage.setItem('jarvis_wake', '0'); mode = 'off';
      _ui(); _updateWakeBtn();
      if (typeof showToast === 'function') showToast('🎤 Este navegador no soporta reconocimiento de voz (usá Chrome/Edge)', 6000);
      return;
    }
    wakeOn = !wakeOn;
    localStorage.setItem('jarvis_wake', wakeOn ? '1' : '0'); // solo este dispositivo — no sincroniza
    if (wakeOn) { mode = 'passive'; startRec(); say('Listening for your call, sir.'); }
    else { mode = 'off'; stopRec(); }
    _ui(); _updateWakeBtn();
  }

  function _updateWakeBtn() {
    const b = document.getElementById('jarvis-wake-btn');
    if (!b) return;
    if (mode === 'command' && _cmdBusy) {
      b.textContent = '⚙️ Procesando…';
      b.style.color = 'rgba(255,200,0,0.95)'; b.style.borderColor = 'rgba(255,200,0,0.3)';
    } else if (mode === 'command') {
      b.textContent = '🎙️ Escuchando…';
      b.style.color = 'rgba(0,255,136,1)'; b.style.borderColor = 'rgba(0,255,136,0.4)';
    } else if (mode === 'passive' && !_recConfirmed) {
      b.textContent = '🎙️ Iniciando…';
      b.style.color = 'rgba(0,200,255,0.5)'; b.style.borderColor = 'rgba(0,200,255,0.15)';
    } else if (mode === 'passive') {
      b.textContent = '👁️ Esperando "Jarvis"…';
      b.style.color = 'rgba(0,200,255,0.75)'; b.style.borderColor = 'rgba(0,200,255,0.25)';
    } else if (mode === 'dictado') {
      b.textContent = '📝 Dictando…';
      b.style.color = 'rgba(255,200,0,0.95)'; b.style.borderColor = 'rgba(255,200,0,0.35)';
    } else {
      b.textContent = '🎙️ "Hey Jarvis" apagado';
      b.style.color = 'rgba(255,255,255,0.28)'; b.style.borderColor = 'rgba(255,255,255,0.08)';
    }
  }

  function saveKey(name, val) {
    val = (val || '').trim();
    if (val) localStorage.setItem(name, val); else localStorage.removeItem(name);
    if (typeof showToast === 'function') showToast(val ? '🔑 Key guardada en este dispositivo' : '🔑 Key eliminada');
  }

  function _initInputs() {
    const g = document.getElementById('jarvis-gemini-key');
    const el = document.getElementById('jarvis-el-key');
    const vy = document.getElementById('mi-voyage-key');
    if (g) g.value = localStorage.getItem('jarvis_gemini_key') || '';
    if (el) el.value = localStorage.getItem('jarvis_el_key') || '';
    if (vy) vy.value = localStorage.getItem('voyage_api_key_v1') || '';
  }
  setTimeout(() => { _updateWakeBtn(); _initInputs(); }, 400);

  if (window.JARVIS_FX) JARVIS_FX.onExit = exitCommand; // clic en el HUD a pantalla completa = salir del modo comando

  if (wakeOn && SR) { mode = 'passive'; startRec(); }
  _ui();

  window.JARVIS_EARS = {
    toggleWake, saveKey, handleCommand, sayEN, getRecStats,
    // Hooks de test/depuración del modo dictado (ver bloque "Modo DICTADO" arriba) — no usar en producción.
    getDictadoState, feedDictado
  };
})();
