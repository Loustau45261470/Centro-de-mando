(function(){
  'use strict';
  function _date(){ try { return getActiveDate(); } catch(e){ return new Date().toISOString().slice(0,10); } }
  function _money(n){ try { return '$' + Math.round(n).toLocaleString('es-AR'); } catch(e){ return '$' + Math.round(n||0); } }
  function setStat(k, val, pct){
    const el = document.querySelector('#tab-jarvis .jstat[data-k="' + k + '"]');
    if (!el) return;
    const v = el.querySelector('[data-v]'); if (v) v.textContent = val;
    const fg = el.querySelector('.jr-fg');
    if (fg){ const C = 119.38, p = Math.max(0, Math.min(1, pct || 0)); fg.style.strokeDashoffset = (C * (1 - p)).toFixed(1); }
  }
  // ── «Hoy DEBO» (arriba de todo en Inicio) ─────────────────────────────────────────────────────────
  // Las DEBO son metas de HOY con debo:true (las crea el cierre del día de anoche, foco.js). La casilla tilda LA MISMA meta que
  // Metas del día (toggleGoalById): una sola fuente de verdad. Abajo, lo primero que anoche se dijo «Repetí» y «Evitá».
  const _esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function _ayer(d){ const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - 1); return localStr(x); }
  function renderDeboHoy(){
    const host = document.getElementById('debo-hoy'); if (!host) return;
    let St; try { St = S; } catch(e){ St = null; }
    const hoy = _date();
    const debo = ((St && St.goals && St.goals[hoy]) || []).filter(g => g && g.debo && String(g.text || '').trim());
    const reg = (St && St.foco && St.foco.dias && St.foco.dias[_ayer(hoy)]) || {};
    const primero = l => (Array.isArray(l) ? l : []).map(x => String(x || '').trim()).find(Boolean) || '';
    const rep = primero(reg.repetir), nor = primero(reg.noRepetir);
    let h = '';
    // Cumpleaños de hoy (S.fichero, vía deadlines.js): una tarjeta chica con borde del color de Vida y una línea de la ficha como tema de charla.
    let cumples = []; try { cumples = (window.CMDeadlines && St) ? window.CMDeadlines.cumplesDeHoy(St, hoy) : []; } catch(e){ cumples = []; }
    if (cumples.length){
      h += '<section class="dh-card dh-cumple" aria-label="Cumpleaños de hoy">' + cumples.map(c => '<div class="dh-cu"><b>🎂 Hoy cumple ' + _esc(c.nombre) + '</b>'
        + (c.edad ? '<small>' + c.edad + (c.edad === 1 ? ' año' : ' años') + '</small>' : '') + (c.gusto ? '<span>' + (/^le gusta/i.test(c.gusto) ? '' : 'Le gusta: ') + _esc(c.gusto) + '</span>' : '') + '</div>').join('') + '</section>';
    }
    if (debo.length){
      const cuentan = debo.filter(g => window.CMDeadlines.tareaCuenta(g)), n = cuentan.filter(g => g.done).length, ep = debo.length - cuentan.length;   // en proceso: fuera del «N de M» (ni hecha ni no hecha)
      h += '<section class="dh-card l" aria-label="Hoy DEBO"><div class="dh-ch"><span>Hoy DEBO</span><small>' + (cuentan.length ? n + ' de ' + cuentan.length : ep + ' en proceso') + '</small></div>'
        + '<div class="dh-leds" aria-hidden="true">' + [0, 1, 2].map(i => '<i' + (i < n ? ' class="on"' : '') + '></i>').join('') + '</div>'
        + debo.map(g => '<label class="dh-row' + (g.done ? ' ok' : '') + (window.CMDeadlines.tareaEnProceso(g) ? ' ep' : '') + '"><span class="dh-t">' + _esc(g.text) + (window.CMDeadlines.tareaEnProceso(g) ? '<small class="dh-ep">en proceso</small>' : '') + '</span>'
          + '<span class="dh-h">' + (/^\d{2}:\d{2}/.test(g.time || '') ? _esc(g.time.slice(0, 5)) : '') + '</span>'
          + '<input type="checkbox" class="dh-ck" data-id="' + _esc(g.id) + '"' + (g.done ? ' checked' : '') + ' aria-label="Hecho: ' + _esc(g.text) + '"></label>').join('')
        + '</section>';
    }
    // Promesas de la semana (hasta 3), elegidas en la revisión semanal del domingo: revision-semanal.js las guarda en S.revisionSemanal[<semana ISO>].promesas
    let prom = []; try { prom = ((window.CMRevisionSemanal && window.CMRevisionSemanal.promesasVigentes()) || []).filter(p => p && String(p.text || '').trim()).slice(0, 3); } catch(e){ prom = []; }
    if (prom.length){
      h += '<section class="dh-card" aria-label="Promesas de la semana"><div class="dh-ch"><span>Tus promesas de la semana</span><small>' + prom.length + (prom.length === 1 ? ' promesa' : ' promesas') + '</small></div><div class="dh-prom">'
        + prom.map((p, i) => '<div><b>' + (i + 1) + '</b><span>' + _esc(p.text) + '</span></div>').join('') + '</div></section>';
    }
    if (rep || nor){
      h += '<section class="dh-card" aria-label="Lo que te dejaste dicho"><div class="dh-ch"><span>Lo que te dejaste dicho</span></div><div class="dh-said">'
        + (rep ? '<div><em class="rep">Repetí</em><span>' + _esc(rep) + '</span></div>' : '')
        + (nor ? '<div><em class="nor">Evitá</em><span>' + _esc(nor) + '</span></div>' : '')
        + '</div></section>';
    }
    if (host._h === h) return;   // sin cambios: no se toca el DOM (se re-pinta cada 10 s y no debe robar el foco a la casilla)
    host._h = h; host.innerHTML = h; host.hidden = !h;
  }
  window.renderDeboHoy = renderDeboHoy;
  document.addEventListener('change', e => {
    const c = e.target && e.target.closest && e.target.closest('#debo-hoy .dh-ck'); if (!c) return;
    toggleGoalById(_date(), c.dataset.id);
    renderDeboHoy();
  });

  window.renderJarvisCore = function(){
    try { renderDeboHoy(); } catch(e){ console.warn('debo hoy', e); }
    let St; try { St = S; } catch(e){ St = {}; }
    if (!St) St = {};
    const d = _date();
    const g = (St.goals && St.goals[d]) || [];
    const cn = CMDeadlines.tareasConteo(g), md = cn.hechas, mt = cn.total;   // en proceso: ni hecha ni no hecha
    const streak = (St.streak && St.streak.count) || 0;
    let nw = 0; try { nw = calcNetWorth(); } catch(e){}
    let sleep = St.sleepLog && St.sleepLog[d] && St.sleepLog[d].hours;
    if (sleep == null){ const ks = Object.keys(St.sleepLog || {}).sort(); sleep = ks.length ? (St.sleepLog[ks[ks.length-1]].hours || 0) : 0; }
    let ld = 0, lt = 0;
    ((St.lawProgress && St.lawProgress.years) || []).forEach(y => (y.subjects || []).forEach(s => { lt++; if (s.done) ld++; }));
    const lawPct = lt ? Math.round(ld / lt * 100) : 0;
    const now = new Date(); const dayPct = Math.round(((now.getHours()*60 + now.getMinutes()) / 1440) * 100);
    setStat('streak', streak, Math.min(streak / 30, 1));
    setStat('metas', md + '/' + mt, mt ? md / mt : 0);
    setStat('dia', dayPct + '%', dayPct / 100);
    setStat('patrimonio', _money(nw), nw > 0 ? 1 : 0.04);
    setStat('sueno', (Math.round((sleep || 0) * 10) / 10) + 'h', Math.min((sleep || 0) / 9, 1));
    setStat('law', lawPct + '%', lawPct / 100);
  };
  // Montar la red neuronal JARVIS real (FX) confinada en la sección
  function isJarvisActive(){ const t = document.getElementById('tab-jarvis'); return !!(t && t.classList.contains('active')); }
  function dockJarvis(){
    const host = document.getElementById('jarvis-net');
    if (host && window.JARVIS_FX && JARVIS_FX.dock){
      if (!host.clientWidth) { setTimeout(dockJarvis, 150); return; }
      JARVIS_FX.dock(host);
    }
  }
  function undockJarvis(){ if (window.JARVIS_FX && JARVIS_FX.undock && JARVIS_FX.isDocked && JARVIS_FX.isDocked()) JARVIS_FX.undock(); }

  // Reflejar estado de escucha/voz en los botones + en el FX
  window.jSyncVoiceBar = function(){
    let wake = false, voice = false;
    try { wake = localStorage.getItem('jarvis_wake') === '1'; } catch(e){}
    try { voice = localStorage.getItem('jarvis_enabled') === '1'; } catch(e){}
    const wb = document.getElementById('jcore-wake');
    if (wb){ wb.classList.toggle('on', wake); wb.textContent = wake ? '🎙️ "Hey Jarvis" · activo' : '🎙️ "Hey Jarvis"'; }
    const vb = document.getElementById('jcore-voice');
    if (vb){ vb.classList.toggle('on', voice); vb.textContent = voice ? '🔊 Voz · activa' : '🔊 Voz'; }
    if (window.JARVIS_FX && JARVIS_FX.isDocked && JARVIS_FX.isDocked()) JARVIS_FX.setState(wake ? 'command' : 'passive');
  };

  function embedChat(){
    const panel = document.getElementById('agent-panel');
    const host = document.getElementById('jarvis-console');
    if (panel && host && panel.parentElement !== host){
      host.appendChild(panel);
      panel.classList.add('embedded');
      try { if (typeof agentToggle === 'function' && !panel.classList.contains('open')) agentToggle(); }
      catch(e){ console.warn('jarvis chat init', e); }
      setTimeout(() => { const inp = document.getElementById('agent-input'); if (inp) inp.blur(); const app = document.getElementById('app'); if (app) app.scrollTop = 0; }, 480);
    }
  }
  function boot(){
    embedChat();
    renderJarvisCore();
    jSyncVoiceBar();
    if (isJarvisActive()) dockJarvis();
    setInterval(renderJarvisCore, 10000);
    if (typeof window.switchTab === 'function' && !window._jSwitchPatched){
      const o = window.switchTab;
      window.switchTab = function(t, b){
        const wasJarvis = isJarvisActive();
        o(t, b);
        if (t === 'jarvis'){ renderJarvisCore(); jSyncVoiceBar(); dockJarvis(); }
        else if (wasJarvis){ undockJarvis(); }
      };
      window._jSwitchPatched = true;
    }
    if (typeof window._bootApp === 'function' && !window._jBootPatched){
      const ob = window._bootApp;
      window._bootApp = function(){ ob.apply(this, arguments); setTimeout(() => { renderJarvisCore(); jSyncVoiceBar(); if (isJarvisActive()) dockJarvis(); }, 800); };
      window._jBootPatched = true;
    }
  }
  if (document.readyState === 'complete') setTimeout(boot, 700);
  else window.addEventListener('load', () => setTimeout(boot, 700));
})();
