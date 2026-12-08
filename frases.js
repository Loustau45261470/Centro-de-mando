'use strict';
// ════════════════════════════════════════════════════════════════════════
// FRASES — sistema único de frases del Centro. Una franja arriba de cada pestaña principal (jarvis, vida, finanzas,
// conocimiento, salud, ia) y la cabecera del overlay de Cartera muestran cada una la frase de SU sección (campo opcional `secciones` de la frase; vacío = todas; Cartera = 'finanzas'): rota cada 5 minutos
// (turno = floor(Date.now() / 5 min), así coinciden todas las pestañas y dispositivos). Tocar la frase pasa a la siguiente
// (avance local solo de esa sección; el turno siguiente lo borra).
// Pool = frases de libros (S.libros.items[].frases; texto + «Autor, Título»; fav = ★) + un respaldo chico fijo (RESPALDO).
// Prioridad: de cada 4 frases mostradas, 3 son favoritas y la 4ª no favorita. Sin favoritas o sin no-favoritas → todas
// iguales. Se recorre el pool entero (barajado determinístico) antes de repetir y nunca sale la misma dos veces seguidas.
// `elegir(pool, turno)` es pura (sin DOM ni S): la usa el test Node además del navegador. Archivo cargable por <script> y require().
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const TURNO_MS = 300000; // 5 min
  const PANELES = ['jarvis', 'vida', 'finanzas', 'conocimiento', 'salud', 'ia'];
  // Secciones donde puede aparecer una frase (nombres de la barra de navegación). Cada frase puede traer `secciones: [ids]`;
  // sin el campo (o vacío) va en TODAS. Cartera usa la sección 'finanzas'.
  const SECCIONES = [['jarvis', 'Core'], ['vida', 'Vida'], ['finanzas', 'Finanzas'], ['conocimiento', 'Conocimiento'], ['salud', 'Salud'], ['ia', 'IA']];

  // Respaldo (no favoritas) para cuando no hay frases de libros o para la 4ª de cada ciclo. Para sumar una: { t, a? }.
  const RESPALDO = [
    { t: 'Planificá tu tiempo y tu concentración.' },
    { t: 'Actuar sin planear es la causa de cada fracaso.' },
    { t: 'Lista de 3: trabajá con máximo 3 tareas importantes al día; lo demás es secundario.' },
    { t: "If you're not willing to react with equanimity to a market price decline of 50%, you're not fit to be a common shareholder.", a: 'Charlie Munger' },
    { t: 'I did not succeed in life by intelligence. I succeeded because I have a long attention span.', a: 'Charlie Munger' },
    { t: "We don't have to be smarter than the rest. We have to be more disciplined than the rest.", a: 'Warren Buffett' },
  ].map((x, i) => ({ id: 'r' + i, t: x.t, a: x.a || '', fav: false }));

  function _hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Orden barajado del ciclo k (determinístico, sin depender de ciclos anteriores salvo su último plano). Con 2 elementos
  // el orden fijo ya alterna sin repetir; con ≥3, si el primero repite al último del ciclo anterior se intercambian los dos
  // primeros (el último no cambia, así que la comparación contra el barajado plano del ciclo previo es exacta).
  function _plano(lista, k) {
    return lista.slice().sort((x, y) => (_hash(x.id + '|' + k) - _hash(y.id + '|' + k)) || (x.id < y.id ? -1 : 1));
  }
  function _orden(lista, k) {
    if (lista.length < 3) return lista.slice().sort((x, y) => (x.id < y.id ? -1 : 1));
    const ord = _plano(lista, k);
    if (k > 0 && ord[0].id === _plano(lista, k - 1)[lista.length - 1].id) { const x = ord[0]; ord[0] = ord[1]; ord[1] = x; }
    return ord;
  }
  function _nth(lista, n) { return _orden(lista, Math.floor(n / lista.length))[n % lista.length]; }

  // Frase del turno `turno` (entero ≥ 0) o null si el pool está vacío. Pool: [{ id, t, a?, fav? }].
  function elegir(pool, turno) {
    const p = (pool || []).filter(x => x && x.t && x.id != null);
    if (!p.length) return null;
    const t = Math.max(0, Math.floor(turno) || 0);
    const fav = p.filter(x => x.fav), no = p.filter(x => !x.fav);
    if (!fav.length || !no.length) return _nth(p, t);
    const blk = Math.floor(t / 4), slot = t % 4;
    return slot < 3 ? _nth(fav, blk * 3 + slot) : _nth(no, blk);
  }

  // Limpia una lista de secciones: solo ids válidos, sin repetir, en el orden de la barra.
  function _secs(a) { return Array.isArray(a) ? SECCIONES.map(x => x[0]).filter(id => a.includes(id)) : []; }
  const _conS = a => (_secs(a).length ? { s: _secs(a) } : {});
  // Pool de una sección: las frases sin `s` (todas las secciones) + las que la incluyen; si queda vacío, el respaldo.
  function delSeccion(p, sec) {
    const f = (p || []).filter(x => !x.s || !x.s.length || x.s.includes(sec));
    return f.length ? f : RESPALDO;
  }

  function pool() {
    const out = [];
    try {
      const it = (typeof S !== 'undefined' && S && S.libros && Array.isArray(S.libros.items)) ? S.libros.items : [];
      it.forEach(l => (l.frases || []).forEach(f => {
        if (f && f.texto) out.push(Object.assign({ id: 'l' + l.id + ':' + f.id, t: String(f.texto), a: [l.autor, l.titulo].filter(Boolean).join(', '), fav: !!f.fav }, _conS(f.secciones)));
      }));
    } catch (e) { /* sin libros: queda el respaldo */ }
    try {   // frases sueltas cargadas a mano (S.frasesPropias): sin autor figuran como «Propia»
      const pr = (typeof S !== 'undefined' && S && Array.isArray(S.frasesPropias)) ? S.frasesPropias : [];
      pr.forEach(f => { if (f && f.texto && f.id != null) out.push(Object.assign({ id: 'p' + f.id, t: String(f.texto), a: f.autor ? String(f.autor) : 'Propia', fav: !!f.fav }, _conS(f.secciones))); });
    } catch (e) { /* sin propias */ }
    return out.concat(RESPALDO);
  }

  const api = { elegir, pool, delSeccion, TURNO_MS, RESPALDO, SECCIONES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  // ── Navegador ────────────────────────────────────────────────────────────
  const _esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let _base = null;
  const _off = {}, _html = {};   // por sección: avance local por toques y huella de la frase vigente (para no repintar)
  const _subs = new Set();   // { fn, sec }
  const turno = () => Math.floor(Date.now() / TURNO_MS);
  const _sec = s => (PANELES.includes(s) ? s : 'jarvis');

  // Frase de la sección `sec` (sin sección: 'jarvis'). Mismo turno en todos los dispositivos; el avance por toque es solo local.
  function actual(sec) {
    sec = _sec(sec);
    const t = turno();
    if (_base !== t) { _base = t; PANELES.forEach(n => { _off[n] = 0; }); }
    return elegir(delSeccion(pool(), sec), t + (_off[sec] || 0));
  }
  function _render() {
    if (typeof _appBooted !== 'undefined' && !_appBooted) return;
    PANELES.forEach(sec => {
      const f = actual(sec);
      const h = f ? f.id + '|' + f.t + '|' + f.a + '|' + (f.fav ? 1 : 0) : '';
      if (h === _html[sec]) return;
      _html[sec] = h;
      const el = document.querySelector('#tab-' + sec + ' > .cm-frase');
      if (el) {
        el.hidden = !f;
        if (f) {
          el.title = '«' + f.t + '»' + (f.a ? ' — ' + f.a : '');
          el.querySelector('.cm-frase-star').hidden = !f.fav;
          el.querySelector('.cm-frase-t').textContent = f.t;
          el.querySelector('.cm-frase-a').textContent = f.a ? '— ' + f.a : '';
          el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
        }
      }
      _subs.forEach(o => { if (o.sec === sec) { try { o.fn(f); } catch (e) { /* un suscriptor roto no frena a los demás */ } } });
    });
  }
  function siguiente(sec) { sec = _sec(sec); actual(sec); _off[sec] = (_off[sec] || 0) + 1; _render(); }
  function onCambio(fn, sec) { const o = { fn, sec: _sec(sec) }; _subs.add(o); return () => _subs.delete(o); }

  function _montar() {
    PANELES.forEach(n => {
      const p = document.getElementById('tab-' + n);
      if (!p || p.querySelector(':scope > .cm-frase')) return;
      const el = document.createElement('div');
      el.className = 'cm-frase'; el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-label', 'Siguiente frase'); el.hidden = true;
      el.innerHTML = '<span class="cm-frase-star" aria-label="Favorita" hidden>★</span><span class="cm-frase-body"><span class="cm-frase-t"></span> <span class="cm-frase-a"></span></span><button type="button" class="cm-frase-add" aria-label="Agregar frase" title="Agregar frase">+</button>';
      el.addEventListener('click', e => { if (e.target.closest('.cm-frase-add')) { e.stopPropagation(); abrirAgregar(n); return; } siguiente(n); });
      el.addEventListener('keydown', e => { if (e.target !== el) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); siguiente(n); } });
      p.insertBefore(el, p.firstChild);
    });
  }
    function refrescar() { PANELES.forEach(n => { _html[n] = ''; }); _render(); }

  // Selector «Aparece en» (chips de las 6 secciones; ninguna marcada = en todas). Lo usan el alta de acá y los editores de libros.js.
  const _hintSecs = on => (on.length ? 'Aparece solo en: ' + on.map(id => SECCIONES.find(x => x[0] === id)[1]).join(', ') : 'En todas');
  function chipsSecciones(sel) {
    const on = _secs(sel);
    return '<div class="fr-secs" data-fr-secs><div class="fr-secs-chips" role="group" aria-label="Aparece en">' +
      SECCIONES.map(x => `<button type="button" class="fr-sec${on.includes(x[0]) ? ' on' : ''}" data-sec="${x[0]}" aria-pressed="${on.includes(x[0])}" onclick="CMFrases.toggleSec(this)">${x[1]}</button>`).join('') +
      `</div><div class="fr-secs-hint">${_hintSecs(on)}</div></div>`;
  }
  function leerSecciones(box) { return _secs([...(box ? box.querySelectorAll('.fr-sec.on') : [])].map(b => b.dataset.sec)); }
  function toggleSec(btn) {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on);
    const box = btn.closest('[data-fr-secs]'); box.querySelector('.fr-secs-hint').textContent = _hintSecs(leerSecciones(box));
  }
  // Chips mini para la fila de una frase (vacío si va en todas).
  function miniSecciones(sel) {
    const on = _secs(sel);
    return on.length ? '<span class="fr-mini" aria-label="Aparece en">' + on.map(id => `<span class="fr-mini-c">${_esc(SECCIONES.find(x => x[0] === id)[1])}</span>`).join('') + '</span>' : '';
  }

  // Alta rápida de una frase suelta (modal #modal-frase-propia en index.html). La edición/borrado vive en Biblioteca (libros.js).
  function abrirAgregar(sec) {
    const sl = document.getElementById('fp-secs');
    if (sl) sl.innerHTML = chipsSecciones(PANELES.includes(sec) ? [sec] : []);
    ['fp-texto', 'fp-autor'].forEach(id => { const x = document.getElementById(id); if (x) x.value = ''; });
    const c = document.getElementById('fp-fav'); if (c) c.checked = false;
    openModal('modal-frase-propia');
    const t = document.getElementById('fp-texto'); if (t) t.focus();
  }
  function guardarPropia() {
    const texto = (document.getElementById('fp-texto').value || '').trim();
    if (!texto) { if (typeof showToast === 'function') showToast('Escribí la frase'); document.getElementById('fp-texto').focus(); return; }
    const autor = (document.getElementById('fp-autor').value || '').trim();
    if (!Array.isArray(S.frasesPropias)) S.frasesPropias = [];
    const f = { id: (typeof uid === 'function') ? uid() : Date.now().toString(36), texto, creada: (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0, 10) };
    if (autor) f.autor = autor;
    if (document.getElementById('fp-fav').checked) f.fav = 1;
    const secs = leerSecciones(document.getElementById('fp-secs')); if (secs.length) f.secciones = secs;
    S.frasesPropias.push(f);
    closeModal('modal-frase-propia');
    if (typeof saveState === 'function') saveState();
    refrescar();
    if (typeof showToast === 'function') showToast('Frase guardada');
  }

  Object.assign(api, { actual, siguiente, onCambio, refrescar, abrirAgregar, guardarPropia, chipsSecciones, toggleSec, leerSecciones, miniSecciones });
  root.CMFrases = api;

  function _arrancar() {
    _montar();
    _render();
    // Un solo reloj global: la comparación de turno es barata y el render solo toca el DOM si la frase cambió.
    setInterval(() => { if (!document.hidden) _render(); }, 2000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) _render(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _arrancar); else _arrancar();
})(typeof window !== 'undefined' ? window : null);
