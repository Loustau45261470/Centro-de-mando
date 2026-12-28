'use strict';
// ════════════════════════════════════════════════════════════════════════
// LIBROS — overlay del abanico de Conocimiento: una ficha por libro con sus ideas prácticas, filosofía y
// lecciones, frases, cosas para aplicar y un resumen propio. Además, una "frase del día" en la pantalla Conocimiento.
//
// Estado (clave nueva de primer nivel, sincroniza como cualquier otra: el guardado serializa todo S).
// Modelo compacto: fechas ISO cortas, sin campos vacíos innecesarios y sin duplicar texto (los vínculos guardan solo ids).
//   S.libros = {
//     items: [{
//       id, titulo, autor, estado: 'por_leer'|'leyendo'|'leido', ini, fin,    // ini/fin: 'YYYY-MM-DD' o ''
//       pt: 0..5 (0 = sin puntaje), cat (texto libre; la lista sugerida es solo ayuda), creado (ms),
//       sim?, col? (símbolo y color de la portada elegidos a mano; sin ellos salen solos del título o la categoría),
//       notas:   [{ id, cat: 'ideas'|'filo'|'resumen', titulo, texto, fecha }],     // texto = formato de rich-notes.js
//       frases:  [{ id, texto, pag?, fav? }],                                       // pag y fav solo si tienen valor
//       aplicar: [{ id, texto, ok?, hab?, tar? }]                                   // hab = 'seccion|idHabito', tar = 'seccion|idTarea'
//     }]
//   }
// "Para aplicar" → Hábito crea un hábito en la sección elegida (addHabitTo, habitos.js); → Tarea crea una tarea en
// la carpeta "Libros" de esa sección de Proyectos (window.Proyectos). El ítem solo guarda el vínculo.
// ════════════════════════════════════════════════════════════════════════

const LB_ACCENT = '#6B8EFF';
const LB_ESTADOS = [
  ['por_leer', 'Por leer', '#94A3B8'],
  ['leyendo', 'Leyendo', '#38BDF8'],
  ['leido', 'Leído', '#22C55E'],
];
const LB_TABS = [['ideas', 'Ideas prácticas'], ['filo', 'Filosofía y lecciones'], ['frases', 'Frases'], ['aplicar', 'Para aplicar'], ['resumen', 'Resumen y opinión']];
const LB_NOTE_CATS = ['ideas', 'filo', 'resumen'];
const LB_NOTE_HINT = { ideas: 'Escribí la idea práctica…', filo: 'Escribí la lección o la reflexión…', resumen: 'Escribí tu resumen y tu opinión…' };
const LB_CATS = ['Finanzas', 'Filosofía', 'Fe', 'Deporte', 'Negocios', 'Derecho', 'Psicología', 'Historia', 'Ficción', 'Biografía'];
const LB_SECCIONES = [['conocimiento', 'Conocimiento'], ['vida', 'Vida'], ['salud', 'Salud'], ['finanzas', 'Finanzas'], ['ia', 'IA']];

const _lbEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const _LB_IC = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2 2 0 0 0 0-2.8l-1.2-1.2a2 2 0 0 0-2.8 0L4 16z"/><path d="M14 6.5l3.5 3.5"/></svg>',
  del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/></svg>',
  tick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
};

// ── Estado de la vista (solo en memoria) ───────────────────────────────────
function _lbViewNew() { return { screen: 'list', id: null, tab: 'ideas', fEstado: '', fCat: '', orden: 'recientes', q: '', nuevo: false, nota: null, frase: null, fp: null, aplEd: null, conv: null, portada: false }; }
let _lbV = _lbViewNew();

// ── Datos ──────────────────────────────────────────────────────────────────
function _lbData() {
  if (typeof S === 'undefined') return { items: [] };
  let d = S.libros;
  if (!d || typeof d !== 'object' || Array.isArray(d)) d = S.libros = { items: [] };
  if (!Array.isArray(d.items)) d.items = [];
  return d;
}
function _lbSave() { if (typeof saveState === 'function') saveState(); _lbRenderFraseDia(); if (window.CMFrases) CMFrases.refrescar(); }
function _lbToast(m) { if (typeof showToast === 'function') showToast(m); }
function _lbUid() { return (typeof uid === 'function') ? uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function _lbToday() { return (typeof getActiveDate === 'function') ? getActiveDate() : new Date().toISOString().slice(0, 10); }
function _lbFmt(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
}
function _lbVal(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }
function _lbFocus(id) { const el = document.getElementById(id); if (el) el.focus(); }
function _lbCur() { return _lbData().items.find(l => l.id === _lbV.id) || null; }
function _lbEstado(k) { return LB_ESTADOS.find(e => e[0] === k) || LB_ESTADOS[0]; }
function _lbSecLabel(k) { return (LB_SECCIONES.find(s => s[0] === k) || [, k])[1]; }
function _lbByDateDesc(a, b) { return (b.fecha || '').localeCompare(a.fecha || ''); }
// Sin tildes y en minúsculas, carácter a carácter (el largo no cambia: sirve para ubicar el hallazgo en el texto original).
function _lbNorm(s) {
  s = String(s == null ? '' : s); let o = '';
  for (let i = 0; i < s.length; i++) o += s[i].normalize('NFD')[0].toLowerCase()[0];
  return o;
}
const _lbCatKey = c => _lbNorm(String(c || '').trim());

// ── Apertura ───────────────────────────────────────────────────────────────
// opts opcional: { id, tab } abre directo la ficha de ese libro en esa pestaña (lo usa la frase del día).
function librosOpen(opts) {
  if (typeof CMOverlay === 'undefined') return;
  const { overlay, body } = CMOverlay.build({ id: 'ov-libros', accent: LB_ACCENT, onClose: () => { _lbV = _lbViewNew(); _lbRenderFraseDia(); } });
  if (!overlay._lbBuilt) {
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Libros');
    overlay._lbBuilt = true;
    _lbBind(body);
  }
  _lbV = _lbViewNew();
  if (opts && opts.id && _lbData().items.some(l => l.id === opts.id)) {
    _lbV.screen = 'libro'; _lbV.id = opts.id;
    _lbV.tab = LB_TABS.some(t => t[0] === opts.tab) ? opts.tab : 'ideas';
  }
  _lbEntrada = true;
  _lbRender();
  CMOverlay.open(overlay);
}
window.Libros = { open: librosOpen };
window.openLibrosOverlay = librosOpen;

function _lbBody() { const ov = document.getElementById('ov-libros'); return ov ? ov.querySelector('.cm-ov-body') : null; }
function _lbRender() {
  const body = _lbBody(); if (!body) return;
  const top = body.scrollTop;
  body.innerHTML = `<div class="lb-root" style="--nt-accent:${LB_ACCENT}">${_lbV.screen === 'libro' && _lbCur() ? _lbLibro(_lbCur()) : _lbList()}</div>`;
  neMontar(document.getElementById('lb-n-texto'));
  body.scrollTop = top;
}

// Toques que no guardan un formulario (aplicado, favorita): lo que está a medio escribir queda, con la base con la que se abrió.
function _lbRenderSinPerder() {
  const bases = [_lbV.nota, _lbV.frase, _lbV.fp].filter(Boolean).map(x => [x, x.base]), aplBase = _lbV.aplBase;
  cmRedibujarSinPerder(_lbBody(), _lbRender, '.nt-form, .lb-apl.is-edit');
  bases.forEach(([x, base]) => { x.base = base; }); _lbV.aplBase = aplBase;
}

// ── Piezas visuales ────────────────────────────────────────────────────────
function _lbChip(estado) {
  const e = _lbEstado(estado);
  return `<span class="lb-estado" style="--c:${e[2]}">${_lbEsc(e[1])}</span>`;
}
function _lbStars(pt) {
  pt = Math.max(0, Math.min(5, Number(pt) || 0));
  return `<span class="lb-stars" role="img" aria-label="${pt ? pt + ' de 5' : 'Sin puntaje'}">${'★'.repeat(pt)}<i>${'★'.repeat(5 - pt)}</i></span>`;
}
function _lbRich(texto, interactive, onSave, actual) {
  if (typeof rnRender !== 'function') return `<div class="nt-note-text">${_lbEsc(texto)}</div>`;
  return rnRender(texto || '', interactive ? { interactive: true, texto, onSave, actual, redibujar: _lbRender } : { interactive: false });
}
function _lbCatsUsadas(items) {
  const m = new Map();
  items.forEach(l => { const k = _lbCatKey(l.cat); if (k && !m.has(k)) m.set(k, String(l.cat).trim()); });
  return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
}

// ── Portadas ───────────────────────────────────────────────────────────────
// Dos estilos (holograma / clásico) para toda la biblioteca; la elección se recuerda en cada equipo. El símbolo y el color salen
// solos del título o de la categoría; si se eligen a mano quedan en el libro: sim (clave de LB_SIM) y col (clave de LB_COL).
const LB_ESTILOS = [['holo', 'Holograma'], ['cla', 'Clásico']];
const LB_COL = {   // [nombre, luz del holograma, cuero del clásico]
  ambar: ['Ámbar', '#F5B942', '#5a3512'], verde: ['Verde', '#2EE59D', '#0f4029'], oro: ['Oro y bordó', '#FFE08A', '#5b1019'], fuego: ['Fuego', '#FF7A45', '#6a2410'],
  azul: ['Azul', '#7FA8FF', '#17274f'], celeste: ['Celeste', '#5CC8FF', '#123f52'], violeta: ['Violeta', '#C28BFF', '#3a1c52'], rosa: ['Rosa', '#FF7FB2', '#57183a'],
};
const LB_SIM = {   // [nombre, color propio, dibujo 100×100, palabras del título, palabras de la categoría]
  mente: ['Mente', 'ambar', '<path d="M66 88V72c10-6 15-16 15-29C81 25 67 13 49 13S20 26 20 43l-7 13c-1 2 0 3 2 3h6v10c0 4 3 6 6 6h9v13"/><path d="M50 26l15 14-15 20-15-20z"/><path d="M35 40h30M50 26l-5 14 5 20 5-20z"/>', /\bmente\b|\bcerebro/, /mental|psico/],
  dinero: ['Dinero', 'verde', '<ellipse cx="50" cy="42" rx="28" ry="10"/><path d="M22 42v13c0 6 13 10 28 10s28-4 28-10V42"/><path d="M22 55v13c0 6 13 10 28 10s28-4 28-10V55"/><path d="M22 68v13c0 6 13 10 28 10s28-4 28-10V68"/><path d="M50 40V18"/><path d="M50 26c-9 0-14-5-14-13 9 0 14 5 14 13zM50 21c0-8 5-13 14-13 0 8-5 13-14 13z"/>', /diner|\brico|riqueza|inver[st]|ahorr/, /finan|invers|econom/],
  cruz: ['Fe', 'oro', '<path d="M50 12v50M35 27h30"/><path d="M50 72c-10-8-24-9-38-5v19c14-4 28-3 38 5 10-8 24-9 38-5V67c-14-4-28-3-38 5z"/><path d="M50 72v19"/><path d="M28 12l6 6M72 12l-6 6M20 30h7M80 30h-7M28 50l6-6M72 50l-6-6"/>', /biblia|evangelio|\bdios\b|\bcristo/, /^fe\b|relig|espirit/],
  fenix: ['Fénix', 'fuego', '<path d="M50 90C47 70 22 66 8 28c14 10 26 12 34 17-3-13 0-22 8-33 8 11 11 20 8 33 8-5 20-7 34-17C78 66 53 70 50 90z"/><path d="M50 74c-3-10-14-14-22-24M50 74c3-10 14-14 22-24"/><path d="M50 30v26"/>', /\bfenix/, null],
  sistema: ['Sistema', 'azul', '<circle cx="50" cy="17" r="8"/><circle cx="25" cy="50" r="8"/><circle cx="75" cy="50" r="8"/><circle cx="12" cy="83" r="6"/><circle cx="38" cy="83" r="6"/><circle cx="62" cy="83" r="6"/><circle cx="88" cy="83" r="6"/><path d="M45 23L30 44M55 23l15 21M22 57l-8 20M28 57l8 20M72 57l-8 20M78 57l8 20"/>', /principios/, /product|organiz/],
  amanecer: ['Amanecer', 'celeste', '<path d="M27 63a23 23 0 0 1 46 0"/><path d="M8 63h84M20 74h60M33 85h34"/><path d="M50 30V16M27 40L17 30M73 40l10-10M18 55H7M82 55h11"/>', /\b5 ?a\.?m\b|manana|habito/, /habito/],
  montana: ['Montaña', 'violeta', '<path d="M5 84l32-50 17 26 12-16 29 40z"/><path d="M27 50l7 6 5-5 7 5"/><circle cx="72" cy="22" r="10"/><path d="M14 92h72"/>', /monje|montana|camino/, null],
  columna: ['Columna', 'celeste', '<path d="M24 28h52M30 28c-9 0-12-5-10-10 2-4 9-4 9 1M70 28c9 0 12-5 10-10-2-4-9-4-9 1M29 14h42"/><path d="M34 28v48M44 28v48M56 28v48M66 28v48"/><path d="M28 76h44M22 84h56M16 92h68"/>', null, /filoso/],
  pesa: ['Pesa', 'fuego', '<path d="M36 50h28"/><path d="M28 28h8v44h-8zM64 28h8v44h-8z"/><path d="M19 35h9v30h-9zM72 35h9v30h-9z"/><path d="M19 50H9M81 50h10"/>', null, /deport|entren|salud/],
  grafico: ['Negocios', 'azul', '<path d="M12 88h76"/><path d="M20 88V64h12v24M44 88V50h12v38M68 88V34h12v54"/><path d="M14 48l22-16 14 8 32-26"/><path d="M68 13l14 1-2 14"/>', null, /negoc|empres|market|venta/],
  balanza: ['Balanza', 'violeta', '<path d="M50 14v72M32 88h36M18 28h64"/><circle cx="50" cy="12" r="4"/><path d="M22 28L10 58h24zM78 28L66 58h24z"/><path d="M10 58c2 9 22 9 24 0M66 58c2 9 22 9 24 0"/>', null, /derecho|ley|justicia|abogac/],
  reloj: ['Reloj de arena', 'ambar', '<path d="M24 10h52M24 90h52"/><path d="M30 10v14c0 12 14 18 20 26 6-8 20-14 20-26V10"/><path d="M30 90V76c0-12 14-18 20-26 6 8 20 14 20 26v14"/><path d="M38 28h24M36 82c4-9 24-9 28 0M50 54v14"/>', null, /historia/],
  planeta: ['Planeta', 'violeta', '<circle cx="50" cy="50" r="22"/><path d="M31 61C14 71 5 78 9 83c5 7 32-5 55-22s34-34 29-41c-4-5-14-2-26 5"/><path d="M34 42c8 4 18 4 28-1"/><path d="M18 16v10M13 21h10M82 74v10M77 79h10"/>', null, /ficci|novela|fantas/],
  persona: ['Persona', 'rosa', '<circle cx="50" cy="32" r="17"/><path d="M18 86c2-20 14-30 32-30s30 10 32 30z"/><path d="M50 62l-6 8 6 14 6-14z"/>', null, /biogra|memoria/],
  libro: ['Libro', '', '<path d="M50 28c-10-9-25-11-40-7v55c15-4 30-2 40 7 10-9 25-11 40-7V21c-15-4-30-2-40 7z"/><path d="M50 28v55"/><path d="M20 35c8-1 15 0 21 4M20 49c8-1 15 0 21 4M80 35c-8-1-15 0-21 4M80 49c-8-1-15 0-21 4"/>', null, null],
};
const LB_MARCO = '<svg class="lb-ma" viewBox="0 0 100 150" fill="none" stroke="currentColor" aria-hidden="true"><rect x="8" y="6" width="86" height="138" stroke-width="1.1"/><rect x="11" y="9" width="80" height="132" stroke-width=".4"/>'+[[11,9,1,1],[91,9,-1,1],[11,141,1,-1],[91,141,-1,-1]].map(([x,y,a,b])=>`<g transform="translate(${x} ${y}) scale(${a} ${b})" stroke-width=".7"><path d="M0 16C9 15 15 9 16 0M0 11c6 0 11-5 11-11"/><circle cx="5" cy="5" r="1.7" fill="currentColor"/></g>`).join('')+'<path d="M32 70h12M56 70h12" stroke-width=".6"/><path d="M50 67l3 3-3 3-3-3z" fill="currentColor"/></svg>';
const LB_ANILLO = '<svg class="lb-an" viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="50" cy="50" r="47" stroke-width="3" stroke-dasharray="1 3.1" opacity=".75"/><circle cx="50" cy="50" r="41" stroke-width=".7" stroke-dasharray="60 18" /><circle cx="50" cy="50" r="36" stroke-width="1.6" stroke-dasharray="26 200"/></svg>';
let _lbEntrada = true;   // las tapas entran con movimiento solo al abrir, volver o cambiar de estilo
function _lbEstilo() { let v = ''; try { v = localStorage.getItem('cm_libros_estilo'); } catch (e) {} return v === 'cla' ? 'cla' : 'holo'; }
function _lbTapa(l) {
  const t = _lbNorm(l.titulo), c = _lbCatKey(l.cat), ks = Object.keys(LB_SIM);
  const auto = ks.find(k => LB_SIM[k][3] && LB_SIM[k][3].test(t)) || ks.find(k => c && LB_SIM[k][4] && LB_SIM[k][4].test(c)) || 'libro';
  const sim = Object.hasOwn(LB_SIM, l.sim) ? l.sim : auto, cols = Object.keys(LB_COL);
  return { sim, col: Object.hasOwn(LB_COL, l.col) ? l.col : LB_SIM[sim][1] || cols[_lbHash(String(l.id)) % cols.length] };
}
// Tamaño del título: baja con el largo y nunca deja una palabra más ancha que la tapa.
function _lbLetra(t) {
  const n = t.length, w = Math.max(1, ...t.split(/\s+/).map(x => x.length));
  const k = n <= 10 ? 1.3 : n <= 21 ? 1.08 : n <= 26 ? .98 : n <= 32 ? .93 : n <= 42 ? .77 : n <= 60 ? .7 : n <= 90 ? .58 : .5;
  return Math.max(.42, Math.min(k, 11.3 / w)).toFixed(2);
}
function _lbDibujo(sim, w) {
  return `<svg class="lb-mo" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LB_SIM[sim][2]}</svg>`;
}
function _lbPortada(l) {
  const est = _lbEstilo(), t = l.titulo || '(sin título)', { sim, col } = _lbTapa(l);
  const ttl = `<span class="lb-card-ttl">${_lbEsc(t)}</span>`, aut = l.autor ? `<span class="lb-card-aut">${_lbEsc(l.autor)}</span>` : '';
  return `<span class="lb-cv lb-${est}" style="--c:${LB_COL[col][1]};--cu:${LB_COL[col][2]};--k:${_lbLetra(t)}">${est === 'cla'
    ? `<span class="lb-cu"></span>${LB_MARCO}${ttl}${_lbDibujo(sim, 3)}${aut}<span class="lb-oro"></span><span class="lb-lomo"></span>`
    : `<span class="lb-red"></span>${LB_ANILLO}${_lbDibujo(sim, 2.4)}<span class="lb-scan"></span><span class="lb-hud"></span>${ttl}${aut}`}</span>`;
}
function _lbEstiloBtns() {
  const act = _lbEstilo();
  return `<div class="lb-estilo" role="group" aria-label="Estilo de las portadas">${LB_ESTILOS.map(e => `<button class="nt-tagchip${act === e[0] ? ' on' : ''}" data-act="estilo" data-v="${e[0]}" aria-pressed="${act === e[0]}">${e[1]}</button>`).join('')}</div>`;
}
// Elegir símbolo y color, dentro del libro.
function _lbPortadaBox(l) {
  const { sim, col } = _lbTapa(l), on = _lbV.portada;
  const op = (campo, v, sel, nombre, dentro, st) => `<button class="lb-op lb-op-${campo}${sel ? ' on' : ''}" data-act="tapa" data-k="${campo}" data-v="${v}" aria-pressed="${sel}" aria-label="${nombre}" title="${nombre}"${st || ''}>${dentro}</button>`;
  return `<div class="lb-b lb-e-${_lbEstado(l.estado)[0]}">${_lbPortada(l)}</div>
    <button class="nt-btn lb-mini" data-act="portada" aria-expanded="${!!on}">${on ? 'Listo' : 'Cambiar portada'}</button>
    ${on ? `<div class="lb-elegir" style="--c:${LB_COL[col][1]}">
      <div class="nt-flbl">Símbolo</div><div class="lb-ops" role="group" aria-label="Símbolo">${op('sim', '', !Object.hasOwn(LB_SIM, l.sim), 'Automático', 'Auto')}${Object.keys(LB_SIM).map(k => op('sim', k, l.sim === k, LB_SIM[k][0], _lbDibujo(k, 5))).join('')}</div>
      <div class="nt-flbl">Color</div><div class="lb-ops" role="group" aria-label="Color">${op('col', '', !Object.hasOwn(LB_COL, l.col), 'Automático', 'Auto')}${Object.keys(LB_COL).map(k => op('col', k, l.col === k, LB_COL[k][0], '', ` style="--c:${LB_COL[k][1]}"`)).join('')}</div>
    </div>` : ''}`;
}
function _lbRefrescarPortada() { const l = _lbCur(), box = document.getElementById('lb-portada'); if (l && box) box.innerHTML = _lbPortadaBox(l); }

// ── Lista de libros ────────────────────────────────────────────────────────
function _lbOrdenar(items) {
  const arr = items.slice();
  if (_lbV.orden === 'puntaje') arr.sort((a, b) => (b.pt || 0) - (a.pt || 0) || (a.titulo || '').localeCompare(b.titulo || '', 'es'));
  else if (_lbV.orden === 'titulo') arr.sort((a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es'));
  else arr.sort((a, b) => (b.creado || 0) - (a.creado || 0));
  return arr;
}
function _lbCards() {
  const d = _lbData();
  const items = _lbOrdenar(d.items.filter(l => (!_lbV.fEstado || l.estado === _lbV.fEstado) && (!_lbV.fCat || _lbCatKey(l.cat) === _lbV.fCat)));
  if (!items.length) return `<div class="nt-empty">${d.items.length ? 'No hay libros con ese filtro.' : 'Todavía no cargaste libros. Sumá el primero para guardar sus ideas, frases y lo que querés aplicar.'}</div>`;
  const entra = _lbEntrada; _lbEntrada = false;
  const rejilla = lista => `<div class="lb-grid${entra ? ' lb-entra' : ''}">${lista.map((l, i) => {
    const nf = (l.frases || []).length, na = (l.aplicar || []).filter(a => !a.ok).length;
    const cuenta = [l.cat ? _lbEsc(l.cat) : '', nf ? `${nf} frase${nf === 1 ? '' : 's'}` : '', na ? `<span class="lb-poraplicar">${na} por aplicar</span>` : ''].filter(Boolean);
    return `<button class="lb-card lb-b lb-e-${_lbEstado(l.estado)[0]}" data-act="abrir" data-id="${_lbEsc(l.id)}" style="--i:${Math.min(i, 14)}">
      ${_lbPortada(l)}
      <span class="lb-card-foot">${_lbChip(l.estado)}${l.pt ? _lbStars(l.pt) : ''}</span>
      ${nf ? `<span class="lb-led" aria-hidden="true">${Array.from({ length: Math.min(nf, 24) }, (_, n) => `<i style="--n:${n}"></i>`).join('')}</span>` : ''}
      ${cuenta.length ? `<span class="lb-card-sum">${cuenta.join(' · ')}</span>` : ''}
    </button>`;
  }).join('')}</div>`;
  // Un grupo por estado. Con filtro (estado o categoría) no se agrupa: ningún resultado puede quedar plegado.
  const grupos = [['leyendo', 'Leyendo'], ['por_leer', 'Por leer'], ['leido', 'Leídos']].map(([k, n]) => [k, n, items.filter(l => _lbEstado(l.estado)[0] === k)]).filter(g => g[2].length);
  if (_lbV.fEstado || _lbV.fCat || grupos.length < 2) return rejilla(items);
  return grupos.map(([k, n, a], i) => cmGrupo('lb:' + k, n, String(a.length), a.length / items.length, i === 0, rejilla(a))).join('');
}
// Resultados del buscador: título/autor/categoría y el contenido de cada pestaña. Muestra el libro y dónde apareció.
function _lbPlano(s) { return rnPlano(s).replace(/[`*#>]/g, '').replace(/\[[ xX]?\]/g, '').replace(/\s+/g, ' ').trim(); }
function _lbSnippet(plain, nq) {
  const i = _lbNorm(plain).indexOf(nq); if (i < 0) return null;
  const a = Math.max(0, i - 40), b = Math.min(plain.length, i + nq.length + 70);
  return (a > 0 ? '…' : '') + _lbEsc(plain.slice(a, i)) + '<mark>' + _lbEsc(plain.slice(i, i + nq.length)) + '</mark>' + _lbEsc(plain.slice(i + nq.length, b)) + (b < plain.length ? '…' : '');
}
function _lbBuscar(q) {
  const nq = _lbNorm(_lbPlano(q)); if (!nq) return [];
  const out = [];
  _lbData().items.forEach(l => {
    const hits = [];
    const probar = (tab, label, textos) => {
      for (const t of textos) { const p = _lbPlano(t), s = p && _lbSnippet(p, nq); if (s) { hits.push({ tab, label, html: s }); return; } }
    };
    probar(null, 'Datos del libro', [l.titulo, l.autor, l.cat]);   // sin pestaña: abre la ficha en la primera
    LB_TABS.forEach(([k, label]) => {
      if (LB_NOTE_CATS.includes(k)) probar(k, label, (l.notas || []).filter(n => n.cat === k).flatMap(n => [n.titulo, n.texto]));
      else if (k === 'frases') probar(k, label, (l.frases || []).flatMap(f => [f.texto]));
      else probar(k, label, (l.aplicar || []).map(a => a.texto));
    });
    if (hits.length) out.push({ libro: l, hits });
  });
  return out;
}
function _lbResultados() {
  const q = _lbV.q.trim(); if (!q) return _lbCards();
  const res = _lbBuscar(q);
  if (!res.length) return `<div class="nt-empty">No encontré nada para «${_lbEsc(q)}».</div>`;
  return `<div class="lb-res">${res.map(r => `<div class="lb-resitem">
      <div class="lb-resttl"><span class="lb-card-ttl">${_lbEsc(r.libro.titulo || '(sin título)')}</span>${r.libro.autor ? `<span class="lb-muted">${_lbEsc(r.libro.autor)}</span>` : ''}</div>
      ${r.hits.map(h => `<button class="lb-hit" data-act="abrir" data-id="${_lbEsc(r.libro.id)}" data-t="${h.tab || ''}"><span class="lb-hit-tab">${_lbEsc(h.label)}</span><span class="lb-hit-txt">${h.html}</span></button>`).join('')}
    </div>`).join('')}</div>`;
}
function _lbList() {
  const d = _lbData();
  const counts = {}; d.items.forEach(l => { counts[l.estado] = (counts[l.estado] || 0) + 1; });
  const cats = _lbCatsUsadas(d.items);
  const chips = d.items.length > 1 ? `<div class="nt-tagbar lb-filtros" role="group" aria-label="Filtrar por estado">
      <button class="nt-tagchip${!_lbV.fEstado ? ' on' : ''}" data-act="f-estado" data-v="">Todos · ${d.items.length}</button>
      ${LB_ESTADOS.filter(e => counts[e[0]]).map(e => `<button class="nt-tagchip${_lbV.fEstado === e[0] ? ' on' : ''}" data-act="f-estado" data-v="${e[0]}">${_lbEsc(e[1])} · ${counts[e[0]]}</button>`).join('')}
    </div>` : '';
  const selects = d.items.length > 1 ? `<div class="lb-selects">
      ${cats.length ? `<select class="nt-input" data-chg="f-cat" aria-label="Filtrar por categoría"><option value="">Todas las categorías</option>${cats.map(([k, label]) => `<option value="${_lbEsc(k)}"${_lbV.fCat === k ? ' selected' : ''}>${_lbEsc(label)}</option>`).join('')}</select>` : ''}
      <select class="nt-input" data-chg="orden" aria-label="Ordenar libros"><option value="recientes"${_lbV.orden === 'recientes' ? ' selected' : ''}>Más recientes</option><option value="puntaje"${_lbV.orden === 'puntaje' ? ' selected' : ''}>Mejor puntaje</option><option value="titulo"${_lbV.orden === 'titulo' ? ' selected' : ''}>Por título (A-Z)</option></select>
    </div>` : '';
  const form = _lbV.nuevo ? `<div class="lb-formcard">
      <label class="nt-flbl" for="lb-nuevo-titulo">Título del libro</label>
      <input class="nt-input" id="lb-nuevo-titulo" type="text" maxlength="120" placeholder="Ej: El hombre en busca de sentido" data-enter="crear">
      <label class="nt-flbl" for="lb-nuevo-autor">Autor</label>
      <input class="nt-input" id="lb-nuevo-autor" type="text" maxlength="80" placeholder="Ej: Viktor Frankl" data-enter="crear">
      <div class="nt-form-row">
        <div><label class="nt-flbl" for="lb-nuevo-estado">Estado</label>
          <select class="nt-input" id="lb-nuevo-estado">${LB_ESTADOS.map(e => `<option value="${e[0]}">${_lbEsc(e[1])}</option>`).join('')}</select></div>
        <div><label class="nt-flbl" for="lb-nuevo-cat">Categoría</label>
          <input class="nt-input" id="lb-nuevo-cat" type="text" maxlength="40" list="lb-cats" placeholder="Elegí o escribí una" autocomplete="off"></div>
      </div>
      <div class="nt-form-acts"><button class="nt-btn nt-add" data-act="crear">Crear libro</button><button class="nt-btn" data-act="nuevo">Cancelar</button></div>
    </div>` : '';
  const buscando = !!_lbV.q.trim();
  return `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Conocimiento · Libros</div><div class="cm-ov-title">Libros</div></div>
    <datalist id="lb-cats">${_lbCatSugeridas().map(c => `<option value="${_lbEsc(c)}"></option>`).join('')}</datalist>
    <div class="lb-bar">
      ${d.items.length ? `<div class="nt-search-wrap lb-search"><svg class="nt-search-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
        <input class="nt-input nt-search" id="lb-q" type="search" maxlength="80" value="${_lbEsc(_lbV.q)}" data-inp="buscar" placeholder="Buscar en todos tus libros…" aria-label="Buscar en todos tus libros"></div>` : ''}
      <button class="nt-btn nt-add lb-addbtn" data-act="nuevo"><span class="nt-add-plus">+</span> Libro</button>
    </div>
    ${form}
    <div class="lb-filtrosw" id="lb-filtros"${buscando ? ' hidden' : ''}>${chips}${d.items.length ? _lbEstiloBtns() : ''}${selects}</div>
    <div id="lb-lista">${_lbResultados()}</div>
    ${_lbSueltas()}`;
}
// ── Frases sueltas (S.frasesPropias, las que se cargan con el «+» de la franja de frases) ──
function _lbPropias() { return (typeof S !== 'undefined' && S && Array.isArray(S.frasesPropias)) ? S.frasesPropias : []; }
function _lbSueltas() {
  const todas = _lbPropias().slice().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  const ed = _lbV.fp && _lbV.fp.id ? (_lbV.fp.base = rnBase(_lbV.fp.base, todas.find(x => x.id === _lbV.fp.id), _lbV.fp.id)) : null;
  const rows = todas.map(f => ed && ed.id === f.id ? `<div class="nt-form lb-form lb-formcard">
      <label class="nt-flbl" for="lb-fp-texto">Frase</label>
      <textarea class="nt-input nt-ta" id="lb-fp-texto" rows="4" maxlength="800">${_lbEsc(f.texto)}</textarea>
      <label class="nt-flbl" for="lb-fp-autor">Autor (opcional)</label>
      <input class="nt-input" id="lb-fp-autor" type="text" maxlength="80" value="${_lbEsc(f.autor || '')}" placeholder="Vacío = propia" data-enter="fp-guardar">
      <span class="nt-flbl">Aparece en</span>
      <div id="lb-fp-secs">${_lbSecs(f.secciones)}</div>
      <div class="nt-form-acts"><button class="nt-btn nt-add" data-act="fp-guardar">Guardar</button><button class="nt-btn" data-act="fp-cancelar">Cancelar</button></div>
    </div>` : `<div class="lb-frase-row${f.fav ? ' is-fav' : ''}" data-id="${_lbEsc(f.id)}">
      <blockquote class="lb-q">${_lbEsc(f.texto)}</blockquote>
      <div class="lb-q-foot">
        <span class="lb-q-pag">${_lbEsc(f.autor || 'Propia')}</span>${_lbMini(f.secciones)}
        <span class="nt-note-acts">
          <button class="nt-ico lb-fav${f.fav ? ' on' : ''}" data-act="fp-fav" data-id="${_lbEsc(f.id)}" title="${f.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}" aria-label="${f.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}" aria-pressed="${!!f.fav}">${_LB_IC.star}</button>
          <button class="nt-ico" data-act="fp-editar" data-id="${_lbEsc(f.id)}" title="Editar" aria-label="Editar frase suelta">${_LB_IC.edit}</button>
          <button class="nt-ico nt-del" data-act="fp-borrar" data-id="${_lbEsc(f.id)}" title="Borrar" aria-label="Borrar frase suelta">${_LB_IC.del}</button>
        </span>
      </div>
    </div>`).join('');
  return `<section class="lb-sueltas" id="lb-sueltas" aria-label="Frases sueltas">
    <div class="lb-sueltas-ttl">Frases sueltas${todas.length ? ` <span class="lb-tn">${todas.length}</span>` : ''}</div>
    ${todas.length ? `<div class="lb-frases">${rows}</div>` : '<div class="lb-sueltas-vacio">Las frases que sumes con el «+» de la franja de frases aparecen acá.</div>'}
  </section>`;
}
// Sugeridas (lista fija) + las que ya usaste, sin repetir.
function _lbCatSugeridas() {
  const seen = new Set(), out = [];
  LB_CATS.concat(_lbCatsUsadas(_lbData().items).map(c => c[1])).forEach(c => { const k = _lbCatKey(c); if (!seen.has(k)) { seen.add(k); out.push(c); } });
  return out;
}

// ── Dentro de un libro ─────────────────────────────────────────────────────
function _lbTabLabel(l, t) {
  const n = t[0] === 'frases' ? (l.frases || []).length : t[0] === 'aplicar' ? (l.aplicar || []).length : (l.notas || []).filter(x => x.cat === t[0]).length;
  return n ? `${_lbEsc(t[1])} <span class="lb-tn">${n}</span>` : _lbEsc(t[1]);
}
function _lbLibro(l) {
  const tabs = LB_TABS.map(t => `<button class="plov-tab${_lbV.tab === t[0] ? ' on' : ''}" id="lb-tab-${t[0]}" data-act="tab" data-t="${t[0]}" role="tab" aria-selected="${_lbV.tab === t[0]}" aria-controls="lb-pane">${_lbTabLabel(l, t)}</button>`).join('');
  let pane;
  if (LB_NOTE_CATS.includes(_lbV.tab)) pane = _lbNotasPane(l, _lbV.tab);
  else if (_lbV.tab === 'frases') pane = _lbFrasesPane(l);
  else pane = _lbAplicarPane(l);
  const stars = [1, 2, 3, 4, 5].map(n => `<button class="lb-star${(l.pt || 0) >= n ? ' on' : ''}" data-act="pt" data-v="${n}" aria-label="Puntaje ${n} de 5" aria-pressed="${l.pt === n}">★</button>`).join('');
  return `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Conocimiento · Libros</div></div>
    <button class="nt-btn lb-back" data-act="volver">‹ Libros</button>
    <datalist id="lb-cats">${_lbCatSugeridas().map(c => `<option value="${_lbEsc(c)}"></option>`).join('')}</datalist>
    <div class="lb-fichatop"><div class="lb-portada" id="lb-portada">${_lbPortadaBox(l)}</div><div>
    <div class="lb-titlerow">
      <input class="nt-input lb-name" id="lb-titulo" type="text" maxlength="120" value="${_lbEsc(l.titulo)}" data-chg="titulo" aria-label="Título del libro">
      <select class="nt-input lb-estado-sel" id="lb-estado" data-chg="estado" aria-label="Estado del libro" style="--c:${_lbEstado(l.estado)[2]}">${LB_ESTADOS.map(e => `<option value="${e[0]}"${l.estado === e[0] ? ' selected' : ''}>${_lbEsc(e[1])}</option>`).join('')}</select>
    </div>
    <div class="lb-datos">
      <div class="lb-f"><label class="nt-flbl" for="lb-autor">Autor</label><input class="nt-input" id="lb-autor" type="text" maxlength="80" value="${_lbEsc(l.autor)}" data-chg="autor" placeholder="Autor"></div>
      <div class="lb-f"><label class="nt-flbl" for="lb-cat">Categoría</label><input class="nt-input" id="lb-cat" type="text" maxlength="40" list="lb-cats" value="${_lbEsc(l.cat)}" data-chg="cat" placeholder="Elegí o escribí una" autocomplete="off"></div>
      <div class="lb-f"><label class="nt-flbl" for="lb-ini">Empecé</label><input class="nt-input" id="lb-ini" type="date" value="${_lbEsc(l.ini)}" data-chg="ini"></div>
      <div class="lb-f"><label class="nt-flbl" for="lb-fin">Terminé</label><input class="nt-input" id="lb-fin" type="date" value="${_lbEsc(l.fin)}" data-chg="fin"></div>
      <div class="lb-f lb-f-pt"><span class="nt-flbl">Puntaje</span><div class="lb-pt" role="group" aria-label="Puntaje del libro">${stars}</div></div>
    </div>
    </div></div>
    <div class="plov-tabs lb-tabs" role="tablist" aria-label="Secciones del libro">${tabs}</div>
    <div class="plov-pane lb-pane" id="lb-pane" role="tabpanel" aria-labelledby="lb-tab-${_lbV.tab}">${pane}</div>
    <div class="lb-foot"><button class="nt-btn lb-borrar" data-act="borrar-libro">Borrar este libro</button></div>`;
}

// ── Notas (Ideas prácticas · Filosofía y lecciones · Resumen) ──────────────
function _lbNotasPane(l, cat) {
  if (_lbV.nota && _lbV.nota.cat === cat) return _lbNotaForm(l, cat);
  const notas = (l.notas || []).map((n, i) => [n, i]).filter(p => p[0].cat === cat).sort((a, b) => _lbByDateDesc(a[0], b[0]) || b[1] - a[1]).map(p => p[0]);
  const cards = notas.map(x => `<div class="nt-note lb-note" data-id="${_lbEsc(x.id)}">
      <div class="nt-note-head"><div class="nt-note-ttl">${_lbEsc(x.titulo || '(sin título)')}</div>
        <div class="nt-note-acts">
          <button class="nt-ico" data-act="nota-editar" data-id="${_lbEsc(x.id)}" title="Editar" aria-label="Editar nota">${_LB_IC.edit}</button>
          <button class="nt-ico nt-del" data-act="nota-borrar" data-id="${_lbEsc(x.id)}" title="Borrar" aria-label="Borrar nota">${_LB_IC.del}</button>
        </div></div>
      <div class="nt-note-meta"><span class="nt-note-date">${_lbEsc(_lbFmt(x.fecha))}</span></div>
      ${x.texto ? `<div class="lb-note-body">${_lbRich(x.texto, true, t => _lbNotaTexto(l.id, x.id, t), () => (_lbNota(l.id, x.id) || {}).texto)}</div>` : ''}
    </div>`).join('');
  const label = (LB_TABS.find(t => t[0] === cat) || [, cat])[1];
  return `<div class="lb-panebar"><button class="nt-btn nt-add" data-act="nota-nueva"><span class="nt-add-plus">+</span> Nueva nota</button></div>
    <div class="nt-list">${cards}</div>
    ${notas.length ? '' : `<div class="nt-empty">Todavía no hay notas en «${_lbEsc(label)}». Creá la primera.</div>`}`;
}
function _lbNota(libroId, notaId) {
  const l = _lbData().items.find(x => x.id === libroId);
  return l && (l.notas || []).find(y => y.id === notaId);
}
function _lbNotaTexto(libroId, notaId, texto) {
  const x = _lbNota(libroId, notaId); if (!x) return;
  x.texto = texto; _lbSave();
}
function _lbNotaForm(l, cat) {
  const ed = _lbV.nota.id !== 'new' ? (_lbV.nota.base = rnBase(_lbV.nota.base, (l.notas || []).find(x => x.id === _lbV.nota.id), _lbV.nota.id)) : null;
  const v = ed || {};
  return `<div class="nt-form lb-form">
      <label class="nt-flbl" for="lb-n-titulo">Título</label>
      <input class="nt-input" id="lb-n-titulo" type="text" maxlength="120" value="${_lbEsc(v.titulo || '')}" placeholder="(sin título)">
      <div class="nt-flbl-row"><label class="nt-flbl" for="lb-n-texto">Texto</label><button type="button" class="nt-btn nt-preview-btn" data-act="nota-preview">Vista previa</button></div>
      <textarea class="nt-input nt-ta nt-ta-xl" id="lb-n-texto" rows="12" placeholder="${_lbEsc(LB_NOTE_HINT[cat])}">${_lbEsc(v.texto || '')}</textarea>
      <div class="rn-preview-box" id="lb-n-prev" style="display:none"></div>
      <div class="nt-form-acts"><button class="nt-btn nt-add" data-act="nota-guardar">Guardar</button><button class="nt-btn" data-act="nota-cancelar">Cancelar</button></div>
    </div>`;
}

// ── Frases ─────────────────────────────────────────────────────────────────
// «Aparece en»: chips de secciones (frases.js); vacío = todas.
function _lbSecs(sel) { return window.CMFrases ? CMFrases.chipsSecciones(sel) : ''; }
function _lbMini(sel) { return window.CMFrases ? CMFrases.miniSecciones(sel) : ''; }
function _lbLeerSecs(id) { return window.CMFrases ? CMFrases.leerSecciones(document.getElementById(id)) : []; }
function _lbFraseTxt(l, f) { return '«' + f.texto + '»' + ' — ' + [l.autor, l.titulo].filter(Boolean).join(', ') + (f.pag ? ' (p. ' + f.pag + ')' : ''); }
function _lbFrasesPane(l) {
  if (_lbV.frase) return _lbFraseForm(l);
  const frases = (l.frases || []).slice().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  const rows = frases.map(f => `<div class="lb-frase-row${f.fav ? ' is-fav' : ''}" data-id="${_lbEsc(f.id)}">
      <blockquote class="lb-q">${_lbEsc(f.texto)}</blockquote>
      <div class="lb-q-foot">
        <span class="lb-q-pag">${f.pag ? 'Página ' + _lbEsc(f.pag) : ''}</span>${_lbMini(f.secciones)}
        <span class="nt-note-acts">
          <button class="nt-ico lb-fav${f.fav ? ' on' : ''}" data-act="frase-fav" data-id="${_lbEsc(f.id)}" title="${f.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}" aria-label="${f.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}" aria-pressed="${!!f.fav}">${_LB_IC.star}</button>
          <button class="nt-ico" data-act="frase-copiar" data-id="${_lbEsc(f.id)}" title="Copiar" aria-label="Copiar frase">${_LB_IC.copy}</button>
          <button class="nt-ico" data-act="frase-editar" data-id="${_lbEsc(f.id)}" title="Editar" aria-label="Editar frase">${_LB_IC.edit}</button>
          <button class="nt-ico nt-del" data-act="frase-borrar" data-id="${_lbEsc(f.id)}" title="Borrar" aria-label="Borrar frase">${_LB_IC.del}</button>
        </span>
      </div>
    </div>`).join('');
  return `<div class="lb-panebar"><button class="nt-btn nt-add" data-act="frase-nueva"><span class="nt-add-plus">+</span> Nueva frase</button></div>
    <div class="lb-frases">${rows}</div>
    ${frases.length ? '' : '<div class="nt-empty">Todavía no guardaste frases de este libro. Las favoritas pueden aparecer como frase del día en Conocimiento.</div>'}`;
}
function _lbFraseForm(l) {
  const ed = _lbV.frase.id !== 'new' ? (_lbV.frase.base = rnBase(_lbV.frase.base, (l.frases || []).find(x => x.id === _lbV.frase.id), _lbV.frase.id)) : null;
  const v = ed || {};
  return `<div class="nt-form lb-form lb-formcard">
      <label class="nt-flbl" for="lb-f-texto">Frase</label>
      <textarea class="nt-input nt-ta" id="lb-f-texto" rows="4" maxlength="800" placeholder="Copiá la frase tal cual está en el libro">${_lbEsc(v.texto || '')}</textarea>
      <label class="nt-flbl" for="lb-f-pag">Página (opcional)</label>
      <input class="nt-input lb-pag" id="lb-f-pag" type="text" maxlength="12" value="${_lbEsc(v.pag || '')}" placeholder="Ej: 42" data-enter="frase-guardar">
      <span class="nt-flbl">Aparece en</span>
      <div id="lb-f-secs">${_lbSecs(v.secciones)}</div>
      <div class="nt-form-acts"><button class="nt-btn nt-add" data-act="frase-guardar">Guardar</button><button class="nt-btn" data-act="frase-cancelar">Cancelar</button></div>
    </div>`;
}

// ── Para aplicar ───────────────────────────────────────────────────────────
// Los vínculos guardan 'seccion|id'. Si lo vinculado ya no existe, el ítem vuelve a ofrecer los botones.
function _lbHabitoDe(a) {
  if (!a.hab) return null;
  const [sec, id] = a.hab.split('|');
  const h = (typeof _getHabits === 'function' ? _getHabits(sec) : ((S.habitTrackers || {})[sec] || [])).find(x => x.id === id);
  return h ? { sec, h } : null;
}
function _lbTareaDe(a) {
  if (!a.tar || !window.Proyectos) return null;
  const [sec, id] = a.tar.split('|');
  const nd = window.Proyectos.findById(sec, id);
  return nd ? { sec, nd } : null;
}
function _lbAplicarPane(l) {
  const items = (l.aplicar || []).slice().sort((a, b) => (a.ok ? 1 : 0) - (b.ok ? 1 : 0));
  const pend = items.filter(a => !a.ok).length;
  const rows = items.map(a => {
    if (_lbV.aplEd === a.id) _lbV.aplBase = rnBase(null, a, a.id);
    if (_lbV.aplEd === a.id) return `<div class="lb-apl is-edit" data-id="${_lbEsc(a.id)}"><div class="lb-addrow"><input class="nt-input" id="lb-a-ed" type="text" maxlength="200" value="${_lbEsc(a.texto)}" aria-label="Texto" data-enter="apl-guardar" data-id="${_lbEsc(a.id)}"><button class="nt-btn nt-add" data-act="apl-guardar" data-id="${_lbEsc(a.id)}">Guardar</button><button class="nt-btn" data-act="apl-cancelar">Cancelar</button></div></div>`;
    const hab = _lbHabitoDe(a), tar = _lbTareaDe(a);
    const chips = [
      hab ? `<span class="lb-link" data-link="habito">Hábito: ${_lbEsc(hab.h.name)} · ${_lbEsc(_lbSecLabel(hab.sec))}</span>` : '',
      tar ? `<span class="lb-link" data-link="tarea">Tarea${tar.nd.done ? ' hecha' : ''}: ${_lbEsc(tar.nd.label || '')} · ${_lbEsc(_lbSecLabel(tar.sec))}</span>` : '',
    ].join('');
    const conv = _lbV.conv && _lbV.conv.id === a.id ? _lbConvForm(a) : '';
    return `<div class="lb-apl${a.ok ? ' done' : ''}" data-id="${_lbEsc(a.id)}">
      <div class="lb-apl-main">
        <div class="lb-apl-txt">${_lbEsc(a.texto)}</div>
        <button class="lb-check" data-act="apl-ok" data-id="${_lbEsc(a.id)}" role="checkbox" aria-checked="${!!a.ok}" aria-label="Marcar como aplicado: ${_lbEsc(a.texto)}">${a.ok ? _LB_IC.tick : ''}</button>
      </div>
      ${chips ? `<div class="lb-links">${chips}</div>` : ''}
      <div class="lb-apl-acts">
        ${hab ? '' : `<button class="nt-btn lb-mini" data-act="conv" data-k="habito" data-id="${_lbEsc(a.id)}">→ Hábito</button>`}
        ${tar ? '' : `<button class="nt-btn lb-mini" data-act="conv" data-k="tarea" data-id="${_lbEsc(a.id)}">→ Tarea</button>`}
        <button class="nt-ico" data-act="apl-editar" data-id="${_lbEsc(a.id)}" title="Editar" aria-label="Editar">${_LB_IC.edit}</button>
        <button class="nt-ico nt-del" data-act="apl-borrar" data-id="${_lbEsc(a.id)}" title="Borrar" aria-label="Borrar">${_LB_IC.del}</button>
      </div>
      ${conv}
    </div>`;
  }).join('');
  return `<p class="lb-lead">Lo que vas a poner en práctica de este libro. Pasalo a un hábito o a una tarea para que no quede solo en el libro.</p>
    <div class="lb-addrow"><input class="nt-input" id="lb-a-nuevo" type="text" maxlength="200" placeholder="Algo que vas a aplicar…" aria-label="Nuevo ítem para aplicar" data-enter="apl-nuevo"><button class="nt-btn nt-add" data-act="apl-nuevo">Agregar</button></div>
    <div class="lb-contador">${items.length ? `${pend} por aplicar · ${items.length - pend} aplicado${items.length - pend === 1 ? '' : 's'}` : ''}</div>
    <div class="lb-aplicar" id="lb-aplicar">${rows || '<div class="nt-empty">Todavía no hay nada para aplicar.</div>'}</div>`;
}
function _lbConvForm(a) {
  const k = _lbV.conv.k;
  return `<div class="lb-conv" id="lb-conv">
      <label class="nt-flbl" for="lb-c-nombre">${k === 'habito' ? 'Nombre del hábito' : 'Texto de la tarea'}</label>
      <input class="nt-input" id="lb-c-nombre" type="text" maxlength="${k === 'habito' ? 60 : 200}" value="${_lbEsc(k === 'habito' ? a.texto.slice(0, 60) : a.texto)}" data-enter="conv-crear">
      <label class="nt-flbl" for="lb-c-sec">${k === 'habito' ? 'Sección de hábitos' : 'Sección de Proyectos (carpeta «Libros»)'}</label>
      <select class="nt-input" id="lb-c-sec">${LB_SECCIONES.map(s => `<option value="${s[0]}">${_lbEsc(s[1])}</option>`).join('')}</select>
      <div class="nt-form-acts"><button class="nt-btn nt-add" data-act="conv-crear">${k === 'habito' ? 'Crear hábito' : 'Crear tarea'}</button><button class="nt-btn" data-act="conv-cancelar">Cancelar</button></div>
    </div>`;
}
const _lbIsFolder = nd => (typeof _poIsFolder === 'function') ? _poIsFolder(nd) : (nd.tipo ? nd.tipo === 'carpeta' : !!(nd.children && nd.children.length));

// ── Eventos (delegados en el cuerpo del overlay) ───────────────────────────
function _lbBind(body) {
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b && body.contains(b)) _lbAct(b.dataset.act, b);
  });
  body.addEventListener('change', e => {
    const t = e.target.closest('[data-chg]');
    if (t && body.contains(t)) _lbChg(t.dataset.chg, t);
  });
  body.addEventListener('input', e => {
    const t = e.target;
    if (!(t.matches && t.matches('[data-inp="buscar"]'))) return;
    _lbV.q = t.value;
    const lista = document.getElementById('lb-lista'), fil = document.getElementById('lb-filtros');
    if (lista) lista.innerHTML = _lbResultados();
    if (fil) fil.hidden = !!_lbV.q.trim();
  });
  body.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (t.matches && t.matches('input[data-enter]')) { e.preventDefault(); _lbAct(t.dataset.enter, t); }
    else if (t.matches && t.matches('.lb-name')) { e.preventDefault(); t.blur(); }
  });
}

function _lbChg(what, el) {
  if (what === 'f-cat') { _lbV.fCat = el.value; _lbRefrescarLista(); return; }
  if (what === 'orden') { _lbV.orden = el.value; _lbRefrescarLista(); return; }
  const l = _lbCur(); if (!l) return;
  if (what === 'titulo') {
    const v = el.value.trim();
    if (!v) { el.value = l.titulo || ''; _lbToast('El libro necesita un título'); return; }
    l.titulo = v;
  } else if (what === 'autor') l.autor = el.value.trim();
  else if (what === 'cat') l.cat = el.value.trim();
  else if (what === 'ini' || what === 'fin') l[what] = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : '';
  else if (what === 'estado') {
    if (!LB_ESTADOS.some(e => e[0] === el.value)) return;
    l.estado = el.value; cmGrupoAbrir('lb:' + l.estado); el.style.setProperty('--c', _lbEstado(l.estado)[2]);
    // Al pasar a "Leyendo" / "Leído" se completa la fecha si estaba vacía (se puede cambiar a mano).
    const hoy = _lbToday();
    if (l.estado !== 'por_leer' && !l.ini) { l.ini = hoy; const i = document.getElementById('lb-ini'); if (i) i.value = hoy; }
    if (l.estado === 'leido' && !l.fin) { l.fin = hoy; const f = document.getElementById('lb-fin'); if (f) f.value = hoy; }
  } else return;
  _lbSave();
  // Solo la tapa: si se rehiciera también el botón, el toque que saca el foco del campo se perdería.
  const tapa = document.querySelector('#lb-portada > .lb-b');
  if (tapa && what !== 'ini' && what !== 'fin') { tapa.className = 'lb-b lb-e-' + _lbEstado(l.estado)[0]; tapa.innerHTML = _lbPortada(l); }
}
function _lbRefrescarLista() {
  const lista = document.getElementById('lb-lista'); if (lista) lista.innerHTML = _lbResultados();
}

function _lbAct(a, el) {
  const d = _lbData(), l = _lbCur();
  switch (a) {
    // Lista
    case 'nuevo': _lbV.nuevo = !_lbV.nuevo; _lbRender(); if (_lbV.nuevo) _lbFocus('lb-nuevo-titulo'); break;
    case 'crear': {
      const titulo = _lbVal('lb-nuevo-titulo');
      if (!titulo) { _lbToast('Poné el título del libro'); _lbFocus('lb-nuevo-titulo'); return; }
      const est = _lbVal('lb-nuevo-estado'), hoy = _lbToday();
      const estado = LB_ESTADOS.some(e => e[0] === est) ? est : 'por_leer';
      const nuevo = { id: _lbUid(), titulo, autor: _lbVal('lb-nuevo-autor'), estado, ini: estado === 'por_leer' ? '' : hoy, fin: estado === 'leido' ? hoy : '', pt: 0, cat: _lbVal('lb-nuevo-cat'), creado: Date.now(), notas: [], frases: [], aplicar: [] };
      d.items.push(nuevo);
      cmGrupoAbrir('lb:' + estado);
      _lbSave();
      _lbV = Object.assign(_lbViewNew(), { screen: 'libro', id: nuevo.id, tab: 'ideas' }); _lbRender(); break;
    }
    case 'f-estado': _lbV.fEstado = el.dataset.v || ''; _lbRender(); break;
    case 'abrir': {
      const q = _lbV.q;
      _lbV = Object.assign(_lbViewNew(), { screen: 'libro', id: el.dataset.id, tab: LB_TABS.some(t => t[0] === el.dataset.t) ? el.dataset.t : 'ideas', q });
      _lbRender(); break;
    }
    case 'estilo':
      try { localStorage.setItem('cm_libros_estilo', el.dataset.v); } catch (e) {}
      _lbEntrada = true; _lbRefrescarLista();
      el.parentElement.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', String(b === el)); });
      break;
    // Libro
    case 'portada': _lbV.portada = !_lbV.portada; _lbRefrescarPortada(); { const b = document.querySelector('#lb-portada [data-act="portada"]'); if (b) b.focus(); } break;
    case 'tapa': {
      if (!l) return;
      const k = el.dataset.k, v = el.dataset.v;
      if (k !== 'sim' && k !== 'col') return;
      if ((l[k] || '') !== v) { if (v) l[k] = v; else delete l[k]; _lbSave(); }
      _lbRefrescarPortada();
      const b = document.querySelector(`#lb-portada .lb-op-${k}[data-v="${v}"]`); if (b) b.focus();
      break;
    }
    case 'volver': { _lbEntrada = true; const keep = { q: _lbV.q, fEstado: _lbV.fEstado, fCat: _lbV.fCat, orden: _lbV.orden }; _lbV = Object.assign(_lbViewNew(), keep); _lbRender(); break; }
    case 'tab': _lbV.tab = el.dataset.t; _lbV.nota = null; _lbV.frase = null; _lbV.aplEd = null; _lbV.conv = null; _lbRender(); break;
    case 'pt': {
      if (!l) return;
      const v = Number(el.dataset.v) || 0, quiero = el.getAttribute('aria-pressed') === 'true' ? 0 : v;   // toque-pone-lo-que-se-ve: según lo dibujado, no según S
      if ((l.pt || 0) !== quiero) { l.pt = quiero; _lbSave(); }
      // puntaje-sin-redibujar: solo cambian las estrellas, lo que se esté escribiendo queda
      el.parentElement.querySelectorAll('.lb-star').forEach(b => { const n = Number(b.dataset.v); b.classList.toggle('on', quiero >= n); b.setAttribute('aria-pressed', String(quiero === n)); });
      break;
    }
    case 'borrar-libro':
      if (!l || !confirm('¿Borrar el libro «' + (l.titulo || '') + '» con todas sus notas, frases y pendientes? Los hábitos y tareas que ya creaste no se borran.')) return;
      d.items = d.items.filter(x => x.id !== l.id); _lbSave(); _lbV = Object.assign(_lbViewNew(), { q: _lbV.q }); _lbRender(); break;
    // Notas
    case 'nota-nueva': _lbV.nota = { cat: _lbV.tab, id: 'new' }; _lbRender(); _lbFocus('lb-n-titulo'); break;
    case 'nota-editar': _lbV.nota = { cat: _lbV.tab, id: el.dataset.id }; _lbRender(); _lbFocus('lb-n-titulo'); break;
    case 'nota-cancelar': _lbV.nota = null; _lbRender(); break;
    case 'nota-preview': {
      const box = document.getElementById('lb-n-prev'), ta = document.getElementById('lb-n-texto'); if (!box || !ta) return;
      const show = box.style.display === 'none';
      if (show) box.innerHTML = _lbRich(ta.value, false);
      box.style.display = show ? '' : 'none'; break;
    }
    case 'nota-guardar': {
      if (!l || !_lbV.nota) return;
      const titulo = _lbVal('lb-n-titulo'), ta = document.getElementById('lb-n-texto'), texto = ta ? ta.value.trim() : '';
      if (!titulo && !texto) { _lbToast('Escribí un título o un texto'); _lbFocus('lb-n-titulo'); return; }
      if (!l.notas) l.notas = [];
      if (!rnGuardarEn(l.notas, _lbV.nota.id, _lbV.nota.base, { titulo, texto }, ['texto'])) l.notas.push({ id: _lbUid(), cat: _lbV.nota.cat, titulo, texto, fecha: _lbToday() });
      _lbSave(); _lbV.nota = null; _lbRender(); break;
    }
    case 'nota-borrar':
      if (!l || !confirm('¿Seguro que querés borrar esta nota?')) return;
      l.notas = (l.notas || []).filter(x => x.id !== el.dataset.id); _lbSave(); _lbRender(); break;
    // Frases
    case 'frase-nueva': _lbV.frase = { id: 'new' }; _lbRender(); _lbFocus('lb-f-texto'); break;
    case 'frase-editar': _lbV.frase = { id: el.dataset.id }; _lbRender(); _lbFocus('lb-f-texto'); break;
    case 'frase-cancelar': _lbV.frase = null; _lbRender(); break;
    case 'frase-guardar': {
      if (!l || !_lbV.frase) return;
      const ta = document.getElementById('lb-f-texto'), texto = ta ? ta.value.trim() : '', pag = _lbVal('lb-f-pag');
      if (!texto) { _lbToast('Escribí la frase'); _lbFocus('lb-f-texto'); return; }
      if (!l.frases) l.frases = [];
      const secs = _lbLeerSecs('lb-f-secs');
      const reg = rnGuardarEn(l.frases, _lbV.frase.id, _lbV.frase.base, { texto, pag, secciones: secs }, ['texto']);
      if (reg) { if (!reg.pag) delete reg.pag; if (!(reg.secciones || []).length) delete reg.secciones; }
      else { const f = { id: _lbUid(), texto }; if (pag) f.pag = pag; if (secs.length) f.secciones = secs; l.frases.push(f); }
      _lbSave(); _lbV.frase = null; _lbRender(); break;
    }
    case 'frase-fav': {
      const f = l && (l.frases || []).find(x => x.id === el.dataset.id); if (!f) return;
      const quiero = el.getAttribute('aria-pressed') !== 'true';   // lo contrario de lo que se ve
      if (!!f.fav !== quiero) { if (quiero) f.fav = 1; else delete f.fav; _lbSave(); }
      _lbRenderSinPerder(); break;
    }
    case 'frase-copiar': {
      const f = l && (l.frases || []).find(x => x.id === el.dataset.id); if (!f) return;
      const txt = _lbFraseTxt(l, f);
      const ok = () => _lbToast('Frase copiada'), mal = () => _lbToast('No se pudo copiar');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, mal); else mal();
      break;
    }
    case 'frase-borrar':
      if (!l || !confirm('¿Seguro que querés borrar esta frase?')) return;
      l.frases = (l.frases || []).filter(x => x.id !== el.dataset.id); _lbSave(); _lbRender(); break;
    // Frases sueltas (pantalla de la lista)
    case 'fp-editar': _lbV.fp = { id: el.dataset.id }; _lbRender(); _lbFocus('lb-fp-texto'); break;
    case 'fp-cancelar': _lbV.fp = null; _lbRender(); break;
    case 'fp-guardar': {
      if (!_lbV.fp) return;
      const ta = document.getElementById('lb-fp-texto'), texto = ta ? ta.value.trim() : '', autor = _lbVal('lb-fp-autor');
      if (!texto) { _lbToast('Escribí la frase'); _lbFocus('lb-fp-texto'); return; }
      if (!Array.isArray(S.frasesPropias)) S.frasesPropias = [];
      const reg = rnGuardarEn(S.frasesPropias, _lbV.fp.id, _lbV.fp.base, { texto, autor, secciones: _lbLeerSecs('lb-fp-secs') }, ['texto']);
      if (!reg) return;
      if (!reg.autor) delete reg.autor; if (!(reg.secciones || []).length) delete reg.secciones;
      _lbSave(); _lbV.fp = null; _lbRender(); break;
    }
    case 'fp-fav': {
      const f = _lbPropias().find(x => x.id === el.dataset.id); if (!f) return;
      const quiero = el.getAttribute('aria-pressed') !== 'true';   // lo contrario de lo que se ve
      if (!!f.fav !== quiero) { if (quiero) f.fav = 1; else delete f.fav; _lbSave(); }
      _lbRenderSinPerder(); break;
    }
    case 'fp-borrar':
      if (!confirm('¿Seguro que querés borrar esta frase?')) return;
      S.frasesPropias = _lbPropias().filter(x => x.id !== el.dataset.id); _lbSave(); _lbRender(); break;
    // Para aplicar
    case 'apl-nuevo': {
      const txt = _lbVal('lb-a-nuevo'); if (!l) return;
      if (!txt) { _lbFocus('lb-a-nuevo'); return; }
      (l.aplicar || (l.aplicar = [])).push({ id: _lbUid(), texto: txt });
      _lbSave(); _lbRender(); _lbFocus('lb-a-nuevo'); break;
    }
    case 'apl-ok': {
      const it = l && (l.aplicar || []).find(x => x.id === el.dataset.id); if (!it) return;
      const quiero = el.getAttribute('aria-checked') !== 'true';   // casilla-para-aplicar-lo-que-se-ve
      if (!!it.ok !== quiero) { if (quiero) it.ok = 1; else delete it.ok; _lbSave(); }
      _lbRenderSinPerder(); break;
    }
    case 'apl-editar': _lbV.aplEd = el.dataset.id; _lbV.conv = null; _lbRender(); _lbFocus('lb-a-ed'); break;
    case 'apl-cancelar': _lbV.aplEd = null; _lbRender(); break;
    case 'apl-guardar': {
      const txt = _lbVal('lb-a-ed'); if (!l) return;
      if (!txt) { _lbToast('El texto no puede quedar vacío'); _lbFocus('lb-a-ed'); return; }
      if (!rnGuardarEn(l.aplicar || (l.aplicar = []), el.dataset.id, _lbV.aplBase, { texto: txt })) return;
      _lbSave(); _lbV.aplEd = null; _lbRender(); break;
    }
    case 'apl-borrar':
      if (!l || !confirm('¿Seguro que querés borrar este ítem? Si ya creaste un hábito o una tarea, esos no se borran.')) return;
      l.aplicar = (l.aplicar || []).filter(x => x.id !== el.dataset.id); _lbSave(); _lbRender(); break;
    case 'conv': _lbV.conv = { id: el.dataset.id, k: el.dataset.k }; _lbV.aplEd = null; _lbRender(); _lbFocus('lb-c-nombre'); break;
    case 'conv-cancelar': _lbV.conv = null; _lbRender(); break;
    case 'conv-crear': {
      if (!l || !_lbV.conv) return;
      const it = (l.aplicar || []).find(x => x.id === _lbV.conv.id); if (!it) return;
      const nombre = _lbVal('lb-c-nombre'), sec = _lbVal('lb-c-sec');
      if (!nombre) { _lbToast('Escribí un nombre'); _lbFocus('lb-c-nombre'); return; }
      if (!LB_SECCIONES.some(s => s[0] === sec)) return;
      // El otro equipo pudo convertirlo con este formulario abierto: no se crea otro. libros-no-duplica-conversion
      if (_lbV.conv.k === 'habito' ? _lbHabitoDe(it) : _lbTareaDe(it)) { _lbToast('Eso ya estaba creado: no se hizo otro'); _lbV.conv = null; _lbRender(); break; }
      if (_lbV.conv.k === 'habito') {
        if (typeof addHabitTo !== 'function') { _lbToast('Hábitos no está disponible'); return; }
        const h = addHabitTo(sec, nombre, '📚'); if (!h) { _lbToast('No se pudo crear el hábito'); return; }
        it.hab = sec + '|' + h.id;
        _lbToast('Hábito creado en ' + _lbSecLabel(sec));
      } else {
        if (!window.Proyectos) { _lbToast('Proyectos no está disponible'); return; }
        const tree = window.Proyectos.get(sec);
        let carpeta = tree.find(nd => nd && nd.label === 'Libros' && _lbIsFolder(nd));
        if (!carpeta) { carpeta = window.Proyectos.newNode('Libros', true); carpeta.icon = '📚'; tree.push(carpeta); }
        const t = window.Proyectos.newNode(nombre, false);
        t.description = 'Del libro «' + (l.titulo || '') + '»';
        (carpeta.children || (carpeta.children = [])).push(t);
        window.Proyectos.save(sec);
        it.tar = sec + '|' + t.id;
        _lbToast('Tarea creada en Proyectos · ' + _lbSecLabel(sec));
      }
      _lbV.conv = null; _lbSave(); _lbRender(); break;
    }
  }
}

// ── Frase del día (pantalla Conocimiento) ──────────────────────────────────
// Determinística por fecha: gana la frase con el hash más bajo de (fecha + id), así no depende del orden de la lista
// y agregar una frase nueva casi nunca cambia la del día. Si hay favoritas, solo participan ellas.
function _lbHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function _lbFraseDelDia(fecha) {
  const todas = [];
  _lbData().items.forEach(l => (l.frases || []).forEach(f => { if (f && f.texto) todas.push({ l, f }); }));
  if (!todas.length) return null;
  const favs = todas.filter(x => x.f.fav), pool = favs.length ? favs : todas;
  let mejor = null, mh = Infinity;
  pool.forEach(x => { const h = _lbHash(fecha + '|' + x.f.id); if (h < mh) { mh = h; mejor = x; } });
  return mejor;
}
function _lbRenderFraseDia() {
  const wrap = document.getElementById('libros-frase-wrap'); if (!wrap) return;
  const x = _lbFraseDelDia(_lbToday());
  const html = !x ? '' : `<div class="card lb-dia">
      <div class="lb-dia-lbl">Frase del día</div>
      <blockquote class="lb-dia-q">${_lbEsc(x.f.texto)}</blockquote>
      <div class="lb-dia-foot">
        <span class="lb-dia-src">— ${_lbEsc([x.l.autor, x.l.titulo].filter(Boolean).join(', '))}${x.f.pag ? ` (p. ${_lbEsc(x.f.pag)})` : ''}</span>
        <button class="btn btn-ghost btn-sm" data-lb-abrir="${_lbEsc(x.l.id)}">Abrir libro</button>
      </div>
    </div>`;
  if (wrap._lbHtml === html) return;   // sin cambios: no se rehace el nodo (no corta animaciones en curso)
  wrap._lbHtml = html; wrap.innerHTML = html;
}
(function _lbInitFraseDia() {
  const arrancar = () => {
    const wrap = document.getElementById('libros-frase-wrap');
    if (!wrap) return;
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-lb-abrir]');
      if (b) librosOpen({ id: b.dataset.lbAbrir, tab: 'frases' });
    });
    const tab = document.getElementById('tab-conocimiento');
    if (tab) new MutationObserver(() => { if (tab.classList.contains('active')) _lbRenderFraseDia(); }).observe(tab, { attributes: true, attributeFilter: ['class'] });
    // El estado llega después del arranque (login + carga): se intenta hasta que la app esté lista.
    let n = 0;
    const t = setInterval(() => {
      n++;
      if ((typeof _appBooted !== 'undefined' && _appBooted) || n > 120) { clearInterval(t); _lbRenderFraseDia(); }
    }, 500);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar); else arrancar();
})();
