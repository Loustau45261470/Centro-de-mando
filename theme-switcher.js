/* ── THEME SWITCHER ── */
(function () {
  const THEMES = ['', 'bloomberg', 'amber', 'radar', 'infrared'];
  const FONTS  = ['', 'dm', 'outfit', 'manrope', 'jakarta'];

  window.applyTheme = function(theme) {
    const prev = localStorage.getItem('ui_theme') || '';
    THEMES.forEach(t => { if (t) document.body.classList.remove('theme-' + t); });
    if (theme) document.body.classList.add('theme-' + theme);
    if (theme !== prev && window.JARVIS && document.getElementById('login-screen')?.style.display === 'none') JARVIS.onThemeChange();
    localStorage.setItem('ui_theme', theme);
    document.querySelectorAll('.theme-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === theme);
    });
  };

  window.applyFont = function(font) {
    FONTS.forEach(f => { if (f) document.body.classList.remove('font-' + f); });
    if (font) document.body.classList.add('font-' + font);
    localStorage.setItem('ui_font', font);
    document.querySelectorAll('.font-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.font === font);
    });
  };

  // Ojo de los campos de API key del panel: alterna password↔text para poder LEER una key
  // ya guardada. Las keys son de vista única al crearlas (ElevenLabs, Groq); sin esto la
  // única forma de recuperar una era la consola del navegador. Al revelarla se selecciona
  // sola, así copiarla es un Ctrl+C. Nunca queda visible sola: arranca siempre oculta.
  window._toggleKeyVisible = function(inputId, btn) {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const revelar = inp.type === 'password';
    inp.type = revelar ? 'text' : 'password';
    if (btn) btn.textContent = revelar ? '🙈' : '👁️';
    if (revelar) { try { inp.focus(); inp.select(); } catch (e) {} }
  };

  // Restore saved preferences on load
  const savedTheme = localStorage.getItem('ui_theme') || '';
  const savedFont  = localStorage.getItem('ui_font')  || '';
  applyTheme(savedTheme);
  applyFont(savedFont);
})();
