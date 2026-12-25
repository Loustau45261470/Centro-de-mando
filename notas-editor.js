'use strict';
// ════════════════════════════════════════════════════════════════════════
// NOTAS-EDITOR — editor visible de las notas (maqueta, variante B): barra al seleccionar, menú «/» y «+» en celular.
//   neMontar(textarea)
// El textarea queda oculto y sigue siendo la fuente de verdad: el guardado de cada pantalla lee su .value.
// Solo se reescribe después de una edición real. Si nfSeguro(texto) es false no se monta (queda el cuadro simple).
// Deshacer es propio (fotos del HTML): los cambios de estructura no entran en el deshacer del navegador.
// ════════════════════════════════════════════════════════════════════════

const _neSvg = (d, v = 20) => `<svg viewBox="0 0 ${v} ${v}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const NE_BLOQUES = [
  ['h1', 'Título 1', 'Título grande', '<path d="M3 5v10M10 5v10M3 10h7M14 7l2-2v10"/>'],
  ['h2', 'Título 2', 'Subtítulo de sección', '<path d="M3 5v10M10 5v10M3 10h7M13.5 8a2 2 0 013.5 1.3c0 1.6-3.5 3-3.5 5.7H17"/>'],
  ['h3', 'Título 3', 'Encabezado chico', '<path d="M3 5v10M10 5v10M3 10h7M13.5 7.5h3.5l-2 2.5c1.3 0 2.2.7 2.2 1.9 0 1.3-1 2.1-2.2 2.1-1 0-1.6-.4-1.9-1"/>'],
  ['lista', 'Lista', 'Con viñetas', '<path d="M8 5h9M8 10h9M8 15h9M4 5h.01M4 10h.01M4 15h.01"/>'],
  ['numerada', 'Lista numerada', '1, 2, 3', '<path d="M8 5h9M8 10h9M8 15h9M3 3.5h1.3V7"/>'],
  ['todo', 'Tareas', 'Con casilla para tildar', '<path d="M3 6h8M3 13h8"/><rect x="13" y="4" width="4.5" height="4.5" rx="1.3"/><rect x="13" y="11" width="4.5" height="4.5" rx="1.3"/>'],
  ['tabla', 'Tabla', 'Filas y columnas', '<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M3 8h14M3 12h14M8 4v12M13 4v12"/>'],
  ['cuadro', 'Cuadro destacado', 'Nota, idea, alerta o dato', '<rect x="3" y="4" width="14" height="12" rx="2.5"/><path d="M6.5 7v6"/>'],
  ['esquema', 'Esquema plegable', 'Se abre y se cierra', '<path d="M3.5 4l2.5 2-2.5 2M8.5 6h8.5M11.5 11h5.5M11.5 15h5.5"/>'],
  ['columnas', 'Dos columnas', 'Lado a lado; en el celular se apilan', '<rect x="3" y="4" width="6" height="12" rx="1.6"/><rect x="11" y="4" width="6" height="12" rx="1.6"/>'],
  ['cita', 'Cita', 'Texto citado', '<path d="M5 5v10M9 7h8M9 11h8M9 15h5"/>'],
  ['linea', 'Separador', 'Línea divisoria', '<path d="M3 10h14"/>'],
];
const NE_COLORES_UI = [['', '#EDF4FF', 'normal'], ...Object.entries(NF_COLORES).map(([k, h]) => [k, h, k === 'ambar' ? 'ámbar' : k])];
const NE_UNIDAD = 'li, td, th, .co-b, .esq-tt, blockquote > div, h1, h2, h3, p';
const NE_TEXTO = 'p, h1, h2, h3, li, blockquote > div';   // renglones que se pueden unir entre sí
const NE_BLOQUE = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|HR|TABLE)$/;
const NE_PORTAPAPELES = 'text/x-cdm-nota';   // lo copiado en el editor: texto con marcas

// Formato de cada letra visible: sirve para saber si lo que se ve es lo que va a quedar guardado.
function _neFirma(raiz) {
  const out = [], w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const marcas = new Set();
    let color = '', letra = '', fuera = false;
    for (let e = n.parentElement; e && e !== raiz; e = e.parentElement) {
      if (e.matches('.co-ic, .esq-t')) { fuera = true; break; }
      const t = e.tagName;
      if (t === 'B' || t === 'STRONG') marcas.add('b');
      else if (t === 'I' || t === 'EM') marcas.add('i');
      else if (t === 'U') marcas.add('u');
      else if (t === 'CODE') marcas.add('c');
      if (t === 'FONT') {
        if (!color && e.getAttribute('color')) color = e.getAttribute('color').toUpperCase();
        if (!letra && e.getAttribute('face')) letra = e.getAttribute('face');
      }
    }
    if (fuera) continue;
    const c = Object.values(NF_COLORES).includes(color) ? color : '';
    const f = Object.values(RN_LETRAS).includes(letra) ? letra : '';
    const m = [...marcas].sort().join('') + c + f;
    for (const ch of n.nodeValue) if (!/\s/.test(ch)) out.push(ch + m);
  }
  return out.join('|');
}

// Lo que se ve, renglón por renglón: tipo de bloque, letras y formato. Los renglones vacíos no cuentan.
function _neVista(raiz) {
  const out = [];
  raiz.querySelectorAll(NE_UNIDAD).forEach(u => {
    const letras = _neFirma(u);
    if (!letras) return;
    let ruta = '';
    for (let e = u; e && e !== raiz; e = e.parentElement) {
      const tipo = e.matches('td, th') ? 'celda' : e.matches('.callout') ? 'cuadro-' + e.getAttribute('data-t') : e.matches('.col') ? 'col' : e.matches('li') ? (e.closest('ul.todo') ? 'tarea' + e.hasAttribute('data-done') : 'li') : e.matches('.co-b, .esq-tt, .esq, ol, blockquote, h1, h2, h3, p') ? e.tagName + e.className : '';
      if (tipo) ruta = tipo + '/' + ruta;
    }
    out.push(ruta + letras);
  });
  return out.join('\n');
}

function neMontar(ta) {
  if (!ta || ta.dataset.ne) return null;
  ta.dataset.ne = '1';
  const acento = getComputedStyle(ta).getPropertyValue('--nt-accent').trim() || '#3B82F6';
  const movil = () => window.matchMedia('(max-width: 600px), (pointer: coarse)').matches;

  const caja = document.createElement('div');
  caja.className = 'ne';
  caja.innerHTML = `<div class="ne-top"><span class="ne-estado" role="status"><i></i><span>Sin cambios</span></span><button type="button" class="ne-modo"></button></div>
    <p class="ne-aviso" role="alert" hidden></p>
    <div class="ne-marco"><i class="ne-hc tl"></i><i class="ne-hc tr"></i><i class="ne-hc bl"></i><i class="ne-hc br"></i><i class="ne-barrido" aria-hidden="true"></i>
      <p class="ne-pista">${movil() ? 'Seleccioná texto para darle formato · tocá <kbd>+</kbd> para insertar' : 'Seleccioná texto para darle formato · escribí <kbd>/</kbd> para insertar'}</p>
      <div class="ne-hoja" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Texto de la nota, con formato. Barra de formato: Alt+F10." spellcheck="true"></div></div>`;
  ta.parentNode.insertBefore(caja, ta);
  ta.parentNode.classList.add('ne-form');   // en celular deja lugar para que «Guardar» suba por encima de las barras
  const $ = s => caja.querySelector(s);
  const hoja = $('.ne-hoja'), marco = $('.ne-marco'), aviso = $('.ne-aviso'), modo = $('.ne-modo'), estado = $('.ne-estado');
  const alAbrir = ta.value;

  // Barras y menús: cuelgan de <body> (un antecesor con transform rompe position:fixed).
  const capa = document.createElement('div');
  capa.className = 'ne-capa';
  capa.style.setProperty('--ne-c', acento);
  caja.style.setProperty('--ne-c', acento);
  const bot = (attr, val, html, rotulo, cls = '') => `<button type="button" class="ne-b ${cls}" ${attr}="${val}" aria-label="${rotulo}" title="${rotulo}">${html}</button>`;
  const op = (attr, val, html) => `<button type="button" class="ne-op" role="menuitem" ${attr}="${val}">${html}</button>`;
  capa.innerHTML = `<div class="ne-bub" role="toolbar" aria-label="Formato del texto seleccionado">
      ${bot('data-ne-pop', 'estilo', 'Estilo', 'Estilo del párrafo', 'ne-ancho')}
      ${bot('data-ne-cmd', 'bold', '<b>B</b>', 'Negrita (Ctrl+B)')}${bot('data-ne-cmd', 'italic', '<i>I</i>', 'Cursiva (Ctrl+I)')}${bot('data-ne-cmd', 'underline', '<u>S</u>', 'Subrayado (Ctrl+U)')}
      ${bot('data-ne-pop', 'color', '<span class="ne-muestra"></span>', 'Color de letra')}${bot('data-ne-pop', 'letra', 'Aa', 'Letra del texto')}</div>
    <div class="ne-pop" role="menu" data-pop="estilo">${[['p', 'Texto'], ['h1', 'Título 1'], ['h2', 'Título 2'], ['h3', 'Título 3'], ['lista', 'Lista'], ['numerada', 'Lista numerada'], ['todo', 'Tareas'], ['cita', 'Cita']].map(([k, n]) => op('data-ne-blk', k, n)).join('')}</div>
    <div class="ne-pop ne-colores" role="menu" data-pop="color">${NE_COLORES_UI.map(([k, h, n]) => op('data-ne-col', k, `<span style="background:${h};color:${h}"></span>${n}`)).join('')}</div>
    <div class="ne-pop" role="menu" data-pop="letra">${op('data-ne-font', '', 'Geist <small>la de siempre</small>')}${op('data-ne-font', 'lectura', '<span class="rn-f-lectura">Newsreader</span> <small>lectura</small>')}${op('data-ne-font', 'cita', '<span class="rn-f-cita">Instrument</span> <small>cita</small>')}</div>
    <div class="ne-slash" role="listbox" aria-label="Insertar"></div><span class="ne-voz" aria-live="polite"></span>
    <div class="ne-ttools" role="toolbar" aria-label="Filas y columnas">${[['fila', '+ Fila'], ['col', '+ Columna'], ['-fila', '− Fila'], ['-col', '− Columna']].map(([k, n]) => bot('data-ne-tabla', k, n, n, 'ne-ancho')).join('')}</div>
    <button type="button" class="ne-fab" aria-label="Insertar bloque">${_neSvg('<path d="M10 4v12M4 10h12"/>')}</button>`;
  document.body.appendChild(capa);
  const enCapa = s => capa.querySelector(s);
  const bub = enCapa('.ne-bub'), slash = enCapa('.ne-slash'), tt = enCapa('.ne-ttools'), fab = enCapa('.ne-fab');

  let original = ta.value, simple = true, hist = [], hi = 0, ultimo = 0, ultimoTipo = '', enComando = false;
  let rangoGuardado = null, barraCerrada = false, menu = null, celda = null, corte = null;

  // ── selección ──
  const sel = () => window.getSelection();
  const rango = () => { const s = sel(); return s.rangeCount && hoja.contains(s.anchorNode) && hoja.contains(s.focusNode) ? s.getRangeAt(0) : null; };
  const elem = n => n && (n.nodeType === 3 ? n.parentElement : n);
  const unidad = n => { const u = elem(n) && elem(n).closest(NE_UNIDAD); return u && hoja.contains(u) && u !== hoja ? u : null; };
  const actual = () => { const r = rango(); return r ? unidad(r.startContainer) : null; };
  function caret(nodo, pos) {
    const r = document.createRange();
    r.setStart(nodo, pos); r.collapse(true);
    sel().removeAllRanges(); sel().addRange(r);
  }
  function poner(el, alFinal) {
    if (!el) return;
    hoja.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(el); r.collapse(!alFinal);
    if (alFinal && el.lastChild && el.lastChild.nodeName === 'BR') { r.setStartBefore(el.lastChild); r.collapse(true); }
    sel().removeAllRanges(); sel().addRange(r);
  }
  function enBorde(u, alInicio) {
    const r = rango(); if (!r) return false;
    const t = document.createRange();
    t.selectNodeContents(u);
    if (alInicio) t.setEnd(r.startContainer, r.startOffset); else t.setStart(r.endContainer, r.endOffset);
    return t.toString() === '';
  }
  const camino = n => { const p = []; while (n && n !== hoja) { p.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes, n)); n = n.parentNode; } return p; };
  const seguir = p => p.reduce((n, i) => n && n.childNodes[i], hoja);
  const selComoCamino = () => { const r = rango(); return r && [camino(r.startContainer), r.startOffset, camino(r.endContainer), r.endOffset]; };
  function selDesdeCamino(c) {
    if (!c) return;
    const a = seguir(c[0]), b = seguir(c[2]);
    if (!a || !b) return;
    try { const r = document.createRange(); r.setStart(a, c[1]); r.setEnd(b, c[3]); sel().removeAllRanges(); sel().addRange(r); } catch (e) { /* el nodo cambió */ }
  }

  // ── orden del HTML después de cada cambio ──
  const vacio = el => !el.textContent && !el.querySelector('br, hr, table');
  function nuevoP(clase) { const p = document.createElement('p'); p.innerHTML = '<br>'; if (clase) p.setAttribute(clase, ''); return p; }
  function normalizar() {
    hoja.querySelectorAll('[style]').forEach(e => e.removeAttribute('style'));   // el formato se guarda solo con etiquetas
    // bloques rotos por un borrado grande
    hoja.querySelectorAll('.esq').forEach(e => {
      if (!e.querySelector(':scope > .esq-h > .esq-tt')) { const b = e.querySelector(':scope > .esq-b'); e.replaceWith(...(b ? b.childNodes : e.childNodes)); }
      else if (!e.querySelector(':scope > .esq-b')) { const b = document.createElement('div'); b.className = 'esq-b'; b.setAttribute('data-ind', '  '); e.appendChild(b); }
    });
    // piezas sueltas de un plegable o un cuadro que ya no está
    hoja.querySelectorAll('.esq-t').forEach(e => { if (!e.closest('.esq')) e.remove(); });
    hoja.querySelectorAll('.co-ic').forEach(e => { if (!e.closest('.callout')) e.remove(); });
    hoja.querySelectorAll('.esq-h').forEach(e => { if (!e.closest('.esq')) e.replaceWith(...e.childNodes); });
    hoja.querySelectorAll('.cols2').forEach(c => { if (c.querySelectorAll(':scope > .col').length !== 2) c.replaceWith(...[...c.childNodes].flatMap(x => x.classList && x.classList.contains('col') ? [...x.childNodes] : [x])); });
    hoja.querySelectorAll('.callout').forEach(c => { if (!c.querySelector(':scope > .co-b') && !c.textContent) c.remove(); });
    hoja.querySelectorAll('.tw').forEach(t => { if (!t.querySelector('td, th')) t.remove(); });
    const r = rango(), marca = r && [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
    let movio = false;
    [hoja, ...hoja.querySelectorAll('.col, .esq-b')].forEach(c => {
      let p = null;
      [...c.childNodes].forEach(n => {
        if (n.nodeType === 1 && NE_BLOQUE.test(n.tagName)) { p = null; return; }
        if (n.nodeType !== 1 && !(n.nodeType === 3 && n.nodeValue)) return;
        if (!p) { p = document.createElement('p'); c.insertBefore(p, n); }
        p.appendChild(n); movio = true;
      });
      if (!c.firstElementChild) c.appendChild(nuevoP(c === hoja ? '' : 'data-vacio'));
    });
    if (movio && marca && marca[0].isConnected && marca[2].isConnected) {
      try { const x = document.createRange(); x.setStart(marca[0], marca[1]); x.setEnd(marca[2], marca[3]); sel().removeAllRanges(); sel().addRange(x); } catch (e) { /* posición movida */ }
    }
    hoja.querySelectorAll('ul, ol').forEach(l => { if (!l.querySelector('li')) l.remove(); });
    hoja.querySelectorAll('ul, ol').forEach(l => {   // dos listas iguales seguidas son una (y la numeración sigue)
      let s;
      while (l.isConnected && (s = l.nextElementSibling) && s.tagName === l.tagName && s.className === l.className && s.getAttribute('data-b') === l.getAttribute('data-b')) { l.append(...s.children); s.remove(); }
    });
    hoja.querySelectorAll('p, li, td, th, h1, h2, h3, .co-b, .esq-tt, blockquote > div').forEach(u => { if (vacio(u)) u.appendChild(document.createElement('br')); });
    // después de una tabla, cuadro, etc. hace falta un renglón donde seguir; vacío no se guarda
    const fin = hoja.lastElementChild;
    if (fin && (fin.tagName === 'HR' || fin.matches('.tw, .callout, .esq, .cols2'))) hoja.appendChild(nuevoP('data-cola'));
    decorar();
  }
  function decorar() {
    hoja.querySelectorAll('.co-ic').forEach(i => { i.setAttribute('role', 'button'); i.setAttribute('tabindex', '0'); i.setAttribute('aria-label', 'Cuadro de tipo ' + i.closest('.callout').dataset.t + '. Cambiar tipo'); });
    hoja.querySelectorAll('.esq-t').forEach(b => { b.setAttribute('tabindex', '0'); b.setAttribute('aria-expanded', String(b.closest('.esq').hasAttribute('data-open'))); });
  }

  // ── historial y textarea ──
  // ¿El texto que se guardaría muestra lo mismo que la hoja?
  function fielTexto(t) { const d = document.createElement('div'); d.innerHTML = nfAHtml(t); return _neVista(hoja) === _neVista(d); }
  const foto = t => ({ html: hoja.innerHTML, sel: selComoCamino(), fiel: fielTexto(t) });
  // Vuelve a como estaba antes de la operación que falló, y lo dice.
  function volver() {
    cerrarTodo(); restaurar(hi);
    avisar('Ese cambio no se pudo hacer sin perder algo: la nota quedó como estaba.');
  }
  const cuidado = fn => e => { try { fn(e); } catch (err) { console.error(err); e.preventDefault(); enComando = false; volver(); } };
  // La pide cada pantalla antes de guardar: nunca se guarda en silencio algo distinto de lo que se ve.
  function listo() {
    if (simple) return true;
    let igual = false;
    try { igual = nfATexto(hoja) === ta.value; } catch (e) { console.error(e); }
    if (!igual) volver();
    return igual;
  }
  function pintarEstado() {
    const cambio = ta.value !== alAbrir;
    estado.classList.toggle('sucio', cambio);
    estado.lastElementChild.textContent = cambio ? 'Sin guardar' : 'Sin cambios';
  }
  function antes() { if (hist[hi]) hist[hi].sel = selComoCamino() || hist[hi].sel; }
  function cambio(tipo) {
    normalizar();
    let t = nfATexto(hoja), f = foto(t);
    const ahora = Date.now();
    if (!f.fiel && tipo !== 'tecla') {   // dos tramos iguales que quedaron pegados («**a****b**») son uno
      const r = rango(), nodo = r && r.startContainer, pos = r && r.startOffset, quieto = r && r.collapsed;
      if (unidades(hoja).filter(fundir).length) {
        if (quieto && nodo.nodeType === 3 && nodo.isConnected) caret(nodo, Math.min(pos, nodo.length));
        t = nfATexto(hoja); f = foto(t);
      }
    }
    // Al escribir se admite que una marca tecleada a mano («- ») se lea como tal; una operación no puede cambiar lo que se ve.
    if (!f.fiel && tipo !== 'tecla' && tipo !== 'otro' && tipo !== 'formato' && hist[hi] && hist[hi].fiel) { volver(); return; }
    ta.value = t;
    avisar('');
    if (tipo === 'tecla' && ultimoTipo === 'tecla' && ahora - ultimo < 700 && hi > 0 && hi === hist.length - 1) hist[hi] = f;
    else { hist = hist.slice(0, hi + 1); hist.push(f); if (hist.length > 200) hist.shift(); hi = hist.length - 1; }
    ultimo = ahora; ultimoTipo = tipo;
    pintarEstado();
  }
  function restaurar(i) {
    hi = i; ultimoTipo = '';
    hoja.innerHTML = hist[i].html;
    hoja.focus({ preventScroll: true });
    selDesdeCamino(hist[i].sel);
    ta.value = i === 0 ? original : nfATexto(hoja);
    pintarEstado(); cerrarTodo();
  }
  const deshacer = () => { if (hi > 0) restaurar(hi - 1); };
  const rehacer = () => { if (hi < hist.length - 1) restaurar(hi + 1); };

  // ── modo ──
  function avisar(texto) { aviso.textContent = texto || ''; aviso.hidden = !texto; }
  // «Vista previa» repite lo que ya se ve en el editor: solo queda en texto simple.
  function vistaPrevia(hay) {
    const b = ta.parentNode.querySelector('.nt-preview-btn'), c = ta.parentNode.querySelector('.rn-preview-box');
    if (b) b.style.display = hay ? '' : 'none';
    if (c) c.style.display = 'none';
  }
  function aSimple(texto) {
    simple = true; cerrarTodo();
    marco.hidden = true; ta.style.display = ''; vistaPrevia(true);
    modo.textContent = 'Usar el editor';
    avisar(texto);
  }
  function aEditor() {
    if (!nfSeguro(ta.value)) { aSimple('Esta nota tiene un formato que el editor no puede conservar. Se edita como texto simple.'); return; }
    simple = false; original = ta.value;
    hoja.innerHTML = nfAHtml(original);
    normalizar();
    hist = [foto(original)]; hi = 0; ultimoTipo = ''; corte = null;
    if (hoja.querySelector('font[face]')) rnCargarLetras();
    marco.hidden = false; ta.style.display = 'none'; vistaPrevia(false);
    modo.textContent = 'Texto simple';
    avisar('');
  }

  // ── Enter, Retroceso, Suprimir ──
  function partir(u) {
    const r = rango(), x = document.createRange();
    x.setStart(r.startContainer, r.startOffset); x.setEnd(u, u.childNodes.length);
    const n = u.cloneNode(false);
    n.appendChild(x.extractContents());
    u.after(n);
    u.removeAttribute('data-vacio'); n.removeAttribute('data-vacio'); u.removeAttribute('data-cola');
    [u, n].forEach(e => { if (!e.textContent) e.innerHTML = '<br>'; });
    poner(n);
    return n;
  }
  // Renglón nuevo después de un bloque (usa el de relleno si ya está).
  function renglonTras(bloque) {
    let p = bloque.nextElementSibling;
    if (!(p && p.hasAttribute('data-cola') && !p.textContent)) { p = nuevoP(); bloque.after(p); }
    p.removeAttribute('data-cola');
    return p;
  }
  // Saca un li o un renglón de cita de su contenedor y lo convierte en párrafo, partiendo la lista si hace falta.
  function aParrafo(u) {
    const p = document.createElement('p');
    if (u.tagName === 'LI' || u.parentNode.tagName === 'BLOCKQUOTE') {
      const lista = u.parentNode, despues = [];
      for (let s = u.nextElementSibling; s; s = s.nextElementSibling) despues.push(s);
      p.append(...u.childNodes);
      lista.after(p);
      if (despues.length) { const resto = lista.cloneNode(false); resto.removeAttribute('start'); resto.append(...despues); p.after(resto); }
      u.remove();
      if (!lista.firstElementChild) lista.remove();
    } else { p.append(...u.childNodes); u.replaceWith(p); }
    if (!p.textContent) p.innerHTML = '<br>';
    return p;
  }
  function filaNueva(tr) {
    const n = document.createElement('tr');
    n.innerHTML = Array.from(tr.children, () => '<td><br></td>').join('');
    tr.after(n);
    return n;
  }
  function entrar() {
    const u = actual(); if (!u) return;
    const vacia = !u.textContent.trim();
    if (u.tagName === 'LI') {
      if (vacia) { poner(aParrafo(u)); return; }
      const n = partir(u);
      if (u.closest('ul.todo')) { n.removeAttribute('data-done'); if (/x/i.test(n.getAttribute('data-p') || '')) n.removeAttribute('data-p'); }
      return;
    }
    if (u.matches('td, th')) {
      const tr = u.parentNode, filas = [...tr.closest('table').querySelectorAll('tr')], k = Array.prototype.indexOf.call(tr.children, u);
      let sig = filas[filas.indexOf(tr) + 1];
      if (!sig) {
        if (filas.length > 1 && !tr.textContent.trim()) { const t = tr.closest('.tw') || tr.closest('table'); tr.remove(); poner(renglonTras(t)); return; }
        sig = filaNueva(tr);
      }
      poner(sig.children[Math.min(k, sig.children.length - 1)]);
      return;
    }
    if (u.classList.contains('co-b')) {
      const c = u.closest('.callout');
      if (vacia) { const p = nuevoP(); c.replaceWith(p); poner(p); return; }
      const x = document.createRange(), r = rango();
      x.setStart(r.startContainer, r.startOffset); x.setEnd(u, u.childNodes.length);
      const resto = x.extractContents(), p = renglonTras(c);
      if (resto.textContent) { p.innerHTML = ''; p.appendChild(resto); }
      poner(p);
      return;
    }
    if (u.classList.contains('esq-tt')) {
      const esq = u.closest('.esq'), b = esq.querySelector(':scope > .esq-b');
      if (vacia && !b.textContent.trim()) { const p = nuevoP(); esq.replaceWith(p); poner(p); return; }
      esq.setAttribute('data-open', '');
      let p = b.firstElementChild;
      if (!(p && p.tagName === 'P' && !p.textContent)) { p = nuevoP(); b.prepend(p); }
      p.removeAttribute('data-vacio');
      poner(p);
      return;
    }
    const padre = u.parentElement;
    if (padre.tagName === 'BLOCKQUOTE') { if (vacia) poner(aParrafo(u)); else partir(u); return; }
    // renglón vacío al final de un plegable o de una columna: se sale
    if (u.tagName === 'P' && vacia && padre.matches('.esq-b, .col') && !u.nextElementSibling) {
      const bloque = padre.closest(padre.matches('.col') ? '.cols2' : '.esq');
      if (u.previousElementSibling) u.remove(); else u.setAttribute('data-vacio', '');
      poner(renglonTras(bloque));
      return;
    }
    if (/^H\d$/.test(u.tagName)) {
      if (enBorde(u, true) && !vacia) { u.before(nuevoP()); return; }
      const n = partir(u), p = document.createElement('p');
      p.append(...n.childNodes); n.replaceWith(p); poner(p);
      return;
    }
    const cola = u.hasAttribute('data-cola'), n = partir(u);
    if (cola) n.setAttribute('data-cola', '');
  }
  // Dos tramos seguidos con el mismo formato son uno solo (si no, las marcas quedan «**a****b**» y no se leen bien).
  function fundir(u) {
    const clave = e => e && e.nodeType === 1 && /^(B|STRONG|I|EM|U|FONT)$/.test(e.tagName) ? e.tagName + '|' + (e.getAttribute('color') || '') + '|' + (e.getAttribute('face') || '') : '';
    let hubo = false;
    // un borrado deja textos y etiquetas vacíos que separan dos tramos iguales
    [...u.childNodes].forEach(n => { if (n.nodeType === 3 ? !n.nodeValue : clave(n) && !n.textContent && !n.querySelector('br')) n.remove(); });
    for (let n = u.firstChild; n; n = n.nextSibling) {
      let k;
      while (n.nodeType === 1 && (k = clave(n)) && n.nextSibling && clave(n.nextSibling) === k) { n.append(...n.nextSibling.childNodes); n.nextSibling.remove(); hubo = true; }
      if (n.nodeType === 1 && fundir(n)) hubo = true;
    }
    return hubo;
  }
  const ultimoTexto = n => { const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let t, u = n.nodeType === 3 ? n : null; while ((t = w.nextNode())) u = t; return u; };
  function unir(a, b) {
    if (a.lastChild && a.lastChild.nodeName === 'BR') a.lastChild.remove();
    if (b.lastChild && b.lastChild.nodeName === 'BR') b.lastChild.remove();
    a.removeAttribute('data-vacio'); a.removeAttribute('data-cola');
    const punto = a.childNodes.length, lista = b.parentNode, previo = ultimoTexto(a);
    a.append(...b.childNodes);
    b.remove();
    if (/^(UL|OL|BLOCKQUOTE)$/.test(lista.tagName) && !lista.firstElementChild) lista.remove();
    if (!a.textContent) a.innerHTML = '<br>';
    hoja.focus({ preventScroll: true });
    if (fundir(a) && previo) caret(previo, previo.length); else caret(a, Math.min(punto, a.childNodes.length));
  }
  const unidades = el => el.matches(NE_UNIDAD) ? [el] : [...el.querySelectorAll(NE_UNIDAD)];
  // Retroceso al principio / Suprimir al final de un renglón. true = ya está resuelto.
  function borde(atras) {
    const u = actual(); if (!u || !enBorde(u, atras)) return false;
    if (atras) {
      if (u.tagName === 'LI' || /^H\d$/.test(u.tagName) || u.parentElement.tagName === 'BLOCKQUOTE') { poner(aParrafo(u)); return true; }
      if (u.classList.contains('co-b')) { const p = document.createElement('p'); p.append(...u.childNodes); u.closest('.callout').replaceWith(p); poner(p); return true; }
      if (u.classList.contains('esq-tt')) {
        const esq = u.closest('.esq');
        if (!esq.querySelector(':scope > .esq-b').textContent.trim()) { const p = document.createElement('p'); p.append(...u.childNodes); esq.replaceWith(p); poner(p); }
        return true;
      }
      if (u.matches('td, th')) {
        const t = u.closest('.tw') || u.closest('table');
        if (!t.textContent.trim()) { const p = nuevoP(); t.replaceWith(p); poner(p); }
        return true;
      }
      const prev = u.previousElementSibling;
      if (!prev) {
        const sig = u.nextElementSibling;
        if (sig && !u.textContent) { u.remove(); poner(unidades(sig)[0]); }
        return true;
      }
      if (prev.tagName === 'HR') prev.remove();
      else if (prev.matches('p, h1, h2, h3')) unir(prev, u);
      else if (prev.matches('ul, ol, blockquote')) unir(prev.lastElementChild, u);
      else { const destino = unidades(prev).pop(); if (!u.textContent && !u.hasAttribute('data-cola')) u.remove(); poner(destino, true); }
      return true;
    }
    if (u.matches('li, blockquote > div')) { if (u.nextElementSibling) unir(u, u.nextElementSibling); return true; }
    const sig = u.nextElementSibling;
    if (u.matches('p, h1, h2, h3') && sig) {
      if (sig.matches('p, h1, h2, h3')) unir(u, sig);
      else if (sig.tagName === 'HR') sig.remove();
      else if (sig.matches('ul, ol, blockquote')) unir(u, sig.firstElementChild);
      else if (!u.textContent) { u.remove(); poner(unidades(sig)[0]); }
    }
    return true;
  }
  // Selección que abarca más de un renglón: se borra sin dejar etiquetas armadas a medias por el navegador.
  const varios = r => { const a = unidad(r.startContainer); return !a || a !== unidad(r.endContainer); };
  // Renglones enteros: desde el principio de uno hasta el principio de otro (Inicio, Shift+Abajo).
  function enteros(r) {
    const a = unidad(r.startContainer), b = unidad(r.endContainer);
    return a && b && a !== b && trozo(a, r.startContainer, r.startOffset, true) === '' && trozo(b, r.endContainer, r.endOffset, true) === '' ? [a, b] : null;
  }
  function borrarVarios(r) {
    const a = unidad(r.startContainer), b = unidad(r.endContainer), dos = enteros(r);
    if (dos) {   // se van tal cual: el de abajo no se junta con nada y conserva su casilla, título, etc.
      const x = document.createRange(); x.setStartBefore(a); x.setEndBefore(b); x.deleteContents(); poner(b);
    } else {
      r.deleteContents();
      if (a && a.isConnected && b && b.isConnected && a !== b && a.matches(NE_TEXTO) && b.matches(NE_TEXTO)) unir(a, b);
      else if (a && a.isConnected) poner(a, true);
      else if (b && b.isConnected) poner(b);
    }
    normalizar();   // un borrado grande deja bloques a medias (un plegable sin cuerpo): se arreglan antes de seguir
    if (!actual()) poner(unidades(hoja)[0]);
  }
  function insertarTexto(t) {
    const u = actual(), r = rango();
    if (!r || !t) return;
    const n = document.createTextNode(t);
    if (u && !u.textContent) { u.innerHTML = ''; u.appendChild(n); u.removeAttribute('data-vacio'); }
    else r.insertNode(n);
    caret(n, n.length);
  }

  // ── copiar y cortar: viaja el mismo texto con marcas que se guarda (tipo propio) + texto legible para afuera ──
  // Copia de la hoja recortada a la selección: conserva el título, la lista, el cuadro, etc. que la envuelve.
  function recorte(r) {
    const c = hoja.cloneNode(true);
    const par = n => camino(n).reduce((x, i) => x.childNodes[i], c);
    const a = par(r.startContainer), b = par(r.endContainer), x = document.createRange();
    x.setStart(b, r.endOffset); x.setEnd(c, c.childNodes.length); x.deleteContents();
    x.setStart(c, 0); x.setEnd(a, r.startOffset); x.deleteContents();
    c.querySelectorAll('.esq').forEach(e => { if (!e.querySelector(':scope > .esq-h > .esq-tt')) { const d = e.querySelector(':scope > .esq-b'); e.replaceWith(...(d ? d.childNodes : [])); } });
    c.querySelectorAll('.cols2').forEach(k => { const cols = k.querySelectorAll(':scope > .col'); if (cols.length !== 2) k.replaceWith(...[...cols].flatMap(x => [...x.childNodes])); });
    return c;
  }
  const trozo = (u, nodo, pos, antesDe) => {   // texto del renglón u antes o después del punto
    const y = document.createRange(); y.selectNodeContents(u);
    if (antesDe) y.setEnd(nodo, pos); else y.setStart(nodo, pos);
    return y.toString();
  };
  // { m: { t: texto con marcas, b: renglones o bloques enteros (false = un pedazo de un renglón),
  //        i / f: el primero / último es la cola / cabeza de un renglón, it: la tabla copiada tenía filas antes,
  //        n: la selección terminaba con un salto de línea },
  //   x: lo que se copió, filas: [primera, última] si se extendió a filas de tabla enteras }, o null.
  function marcasDe(r) {
    const x = r.cloneRange();
    let a = unidad(x.startContainer), b = unidad(x.endContainer);
    let salto = false;
    if (a !== b && b) {   // termina al principio del renglón siguiente: se llevó el salto, nada de ese renglón
      const todas = [...hoja.querySelectorAll(NE_UNIDAD)], prev = todas[todas.indexOf(b) - 1];
      if (trozo(b, x.endContainer, x.endOffset, true) === '' && prev) { x.setEnd(prev, prev.childNodes.length); b = prev; salto = true; }
    }
    const entero = a && a === b && x.toString() === a.textContent && a.matches('li, h1, h2, h3, blockquote > div, .co-b');
    let t, bloque = false, filas = false;
    const m = {};
    if (salto) m.n = true;
    if (a && a === b && !entero && !salto) {
      const u = recorte(x).querySelector(NE_UNIDAD);
      if (!u) return null;
      t = _nfRenglon(u);
      const d = document.createElement('div'); d.innerHTML = _nfInl(t);
      if (_neFirma(u) !== _neFirma(d)) return null;
    } else {
      const fila = n => elem(n).closest('tr');   // una tabla se copia por filas enteras
      const f = fila(x.startContainer), g = fila(x.endContainer);
      if (a !== b && (f || g)) filas = [f, g];
      if (a !== b && f) { x.setStartBefore(f); m.it = !!f.previousElementSibling; }
      if (a !== b && g) x.setEndAfter(g);
      const p = unidad(x.startContainer), q = unidad(x.endContainer);
      m.i = !!p && trozo(p, x.startContainer, x.startOffset, true) !== '';
      m.f = !!q && trozo(q, x.endContainer, x.endOffset, false) !== '';
      t = nfATexto(recorte(x)); bloque = true;
    }
    // Todo lo seleccionado tiene que estar en las marcas; si no, se copia como texto y nada más (no se pierde nada).
    const letras = s => s.replace(/\|/g, '∣').replace(/\s/g, '');
    const en = letras(t);
    let i = 0;
    for (const ch of letras(r.toString())) { i = en.indexOf(ch, i) + 1; if (!i) return null; }
    return t ? { m: Object.assign(m, { t, b: bloque }), x, filas } : null;
  }
  function copiar(e) {
    const r = rango();
    if (!r || r.collapsed || !e.clipboardData) return null;
    e.preventDefault();
    const hecho = marcasDe(r);
    e.clipboardData.setData('text/plain', sel().toString());
    if (hecho) e.clipboardData.setData(NE_PORTAPAPELES, JSON.stringify(hecho.m));
    return hecho || {};
  }
  // Se cortaron filas: se van enteras (lo mismo que se copió) y el cursor queda donde pegarlas las devuelve a su lugar.
  function cortarFilas(x, [f, g]) {
    const a = unidad(x.startContainer), b = unidad(x.endContainer);
    const tablas = [...new Set([f, g].filter(Boolean).map(tr => tr.closest('.tw') || tr.closest('table')))];
    const ant = f && f.previousElementSibling, sig = g && g.nextElementSibling;
    x.deleteContents();
    let p = null;
    tablas.forEach(t => { if (!t.querySelector('tr')) { if (!p) { p = nuevoP(); t.before(p); } t.remove(); } else cabecera(t); });
    if (a && a.isConnected) poner(a, true);
    else if (ant && ant.isConnected) poner(ant.lastElementChild, true);
    else if (b && b.isConnected) { if (p) p.remove(); poner(b); }
    else if (sig && sig.isConnected) poner(sig.firstElementChild);
    else if (p) poner(p);
  }
  function cortar(e) {
    const hecho = copiar(e);
    if (!hecho) return;
    antes();
    const previa = hist[hi], portapapeles = firmaClip(e.clipboardData);
    const r = rango();
    if (hecho.filas) cortarFilas(hecho.x, hecho.filas);
    else if (varios(r)) borrarVarios(r); else r.deleteContents();
    // se llevó todo: queda la nota vacía, no un título o una viñeta sueltos
    if (!hoja.textContent && !hoja.querySelector('hr, table, .callout, .esq, .cols2')) { hoja.innerHTML = '<p><br></p>'; poner(hoja.firstChild); }
    const i = hi;
    cambio('cortar');
    if (hi > i) corte = { previa, portapapeles, foto: hist[hi], lugar: lugar() };
  }
  const firmaClip = d => (d.getData(NE_PORTAPAPELES) || '') + '|' + d.getData('text/plain').replace(/\r\n?/g, '\n');
  // Dónde está el cursor, contado en renglones y letras (el mismo punto puede expresarse de varias formas).
  function lugar() {
    const r = rango(), u = actual();
    if (!r || !r.collapsed) return '';
    return u ? [...hoja.querySelectorAll(NE_UNIDAD)].indexOf(u) + ':' + trozo(u, r.startContainer, r.startOffset, true).length : camino(r.startContainer).join('.') + '/' + r.startOffset;
  }
  // Pegar lo recién cortado en el mismo lugar, sin nada en el medio: la nota vuelve a ser la de antes.
  function reponer(datos) {
    if (!corte || hist[hi] !== corte.foto || !corte.lugar || lugar() !== corte.lugar || firmaClip(datos) !== corte.portapapeles) return false;
    antes();
    hoja.innerHTML = corte.previa.html;
    hoja.focus({ preventScroll: true });
    selDesdeCamino(corte.previa.sel);
    const r = rango(); if (r) { r.collapse(false); sel().removeAllRanges(); sel().addRange(r); }
    corte = null;
    cambio('pegar');
    return true;
  }

  // ── pegar: lo copiado en el editor conserva el formato; lo de afuera entra como texto limpio ──
  function propio(datos) {
    try {
      const m = JSON.parse(datos.getData(NE_PORTAPAPELES));
      // nfSeguro: solo entra lo que el editor puede guardar tal cual (el texto se escapa; nunca HTML ajeno)
      return m && typeof m.t === 'string' && m.t && nfSeguro(m.t) ? m : null;
    } catch (e) { return null; }
  }
  function vaciarSeleccion() {
    const r = rango();
    if (!r.collapsed) { if (varios(r)) borrarVarios(r); else r.deleteContents(); }
  }
  // Un pedazo de renglón, con su formato. false = acá ese formato no se puede guardar.
  function pegarLinea(t) {
    const u = actual(), r = rango(), tpl = document.createElement('template');
    const eraFiel = u && fiel(u);
    tpl.innerHTML = _nfInl(t);
    const ultimoNodo = tpl.content.lastChild;
    if (!ultimoNodo) return true;
    const final = ultimoTexto(ultimoNodo);
    if (u && !u.textContent) { u.innerHTML = ''; u.appendChild(tpl.content); u.removeAttribute('data-vacio'); }
    else r.insertNode(tpl.content);
    if (u) { u.querySelectorAll('b b, b strong, strong b, i i, i em, em i, u u').forEach(e => e.replaceWith(...e.childNodes));
      u.querySelectorAll('font font').forEach(e => { const p = e.parentElement; if (p && p.tagName === 'FONT' && p.getAttribute('color') === e.getAttribute('color') && p.getAttribute('face') === e.getAttribute('face')) e.replaceWith(...e.childNodes); });
      fundir(u); }   // negrita sobre negrita
    if (final) caret(final, final.length);
    if (hoja.querySelector('font[face]')) rnCargarLetras();
    return !eraFiel || fiel(u);
  }
  function cabecera(t) {   // en una tabla la primera fila es el encabezado y las demás no
    t.querySelectorAll('tr').forEach((tr, i) => [...tr.children].forEach(c => {
      const tag = i ? 'TD' : 'TH';
      if (c.tagName !== tag) { const n = document.createElement(tag); n.append(...c.childNodes); c.replaceWith(n); }
    }));
  }
  function pegarBloques(m) {
    const t = m.t;
    let u = actual();
    if (!u) { u = unidades(hoja).pop(); poner(u, true); }
    const tpl = document.createElement('template');
    tpl.innerHTML = nfAHtml(t);
    // En un plegable no se dibujan títulos, listas, citas ni separadores: eso va después del plegable, no como marcas crudas.
    const afuera = u.closest('.esq') && !!tpl.content.querySelector('h1, h2, h3, ul, ol, blockquote, hr');
    if (!afuera && u.closest('.esq-b')) tpl.innerHTML = _nfCuerpo(t.split('\n'));
    const nuevos = [...tpl.content.children];
    if (!nuevos.length) return true;
    const primero = nuevos[0], final = nuevos[nuevos.length - 1];
    let fin = unidades(final).pop();
    const texto = x => x && x.matches(NE_TEXTO);
    if (afuera) {
      let bloque = u.closest('.esq');
      while (bloque.parentElement.closest('.esq')) bloque = bloque.parentElement.closest('.esq');
      const sigue = [...nuevos];
      if (primero.tagName === 'P' && texto(u)) { sigue.shift(); if (!pegarLinea(_nfRenglon(primero))) return false; if (primero === final) return true; }
      bloque.after(...sigue);
    } else if (u.matches('td, th') && primero.matches('.tw') && (m.it || nuevos.length === 1)) {   // filas dentro de una tabla
      const tr = u.parentNode, tabla = tr.closest('.tw') || tr.closest('table'), filas = [...primero.querySelectorAll('tr')];
      if (enBorde(tr, true)) tr.before(...filas); else tr.after(...filas);
      cabecera(tabla);
      if (nuevos.length === 1) fin = filas[filas.length - 1].lastElementChild;
      else tabla.after(...nuevos.slice(1));
    } else if (u.matches('td, th, .co-b, .esq-tt')) {   // adentro de una celda, un cuadro o un título no entran bloques
      const solas = nuevos.flatMap(unidades);
      if (solas.length === 1) return pegarLinea(_nfRenglon(solas[0]));
      let tras = arriba(u);
      if (tras.closest('.cols2') && tpl.content.querySelector('.cols2')) tras = tras.closest('.cols2');
      tras.after(...nuevos);
    } else {
      const lista = u.matches('li, blockquote > div') ? u.parentNode : null;
      const resto = partir(u);
      let cola = resto;
      if (lista) {   // la lista o la cita se parten en el cursor
        const sigue = [];
        for (let s = resto; s; s = s.nextElementSibling) sigue.push(s);
        cola = lista.cloneNode(false); cola.removeAttribute('start'); cola.append(...sigue); lista.after(cola);
      }
      const columnas = u.closest('.cols2');
      if (columnas && nuevos.some(n => n.matches('.cols2'))) columnas.after(...nuevos); else cola.before(...nuevos);
      const quitar = (el, l) => { el.remove(); if (l && !l.firstElementChild) l.remove(); };
      // Se unen los renglones cortados por la mitad (y, como siempre, texto común con texto común).
      const sinInicio = !u.textContent, sinResto = !resto.textContent, uno = unidades(primero)[0];
      if (sinInicio) quitar(u, lista);
      else if (texto(u) && texto(uno) && uno.textContent && (m.i || (!m.n && u.tagName === 'P' && uno === primero && uno.tagName === 'P'))) {
        const solo = uno === fin;
        unir(u, uno);
        if (solo) fin = u;
        if (primero !== uno && !primero.textContent) primero.remove();
      }
      if (sinResto) quitar(resto, lista && cola);
      else if (m.n) { poner(resto); hoja.querySelectorAll('.tw + .tw').forEach(x => x.before(nuevoP())); return true; }   // el salto copiado separa
      else if (texto(fin) && fin.isConnected && fin.textContent && texto(resto) && (m.f || (fin.tagName === 'P' && resto.tagName === 'P'))) {
        unir(fin, resto);
        if (lista && cola.isConnected && !cola.firstElementChild) cola.remove();
        return true;
      }
    }
    hoja.querySelectorAll('.tw + .tw').forEach(x => x.before(nuevoP()));   // dos tablas pegadas se leerían como una
    if (hoja.querySelector('font[face]')) rnCargarLetras();
    if (fin && fin.isConnected) { poner(fin, true); return true; }
    let sigue = final.nextElementSibling;   // terminó en un separador
    if (!sigue) { sigue = nuevoP('data-cola'); final.after(sigue); }
    poner(unidades(sigue)[0]);
    return true;
  }
  function pegarPropio(m, plano) {
    antes();
    vaciarSeleccion();
    if (!(m.b ? pegarBloques(m) : pegarLinea(m.t))) { restaurar(hi); antes(); pegar(plano); }
    cambio('pegar');
  }
  function pegar(t) {
    if (!rango()) return;
    vaciarSeleccion();
    const L = t.split('\n'), u = actual();
    if (L.length === 1) { insertarTexto(t); return; }
    if (u && u.tagName === 'LI') { L.forEach((l, i) => { if (i) entrar(); insertarTexto(l); }); return; }
    if (!u || u.tagName !== 'P') { insertarTexto(L.join(' ')); return; }
    const resto = partir(u), enPlegable = u.closest('.esq-b'), tpl = document.createElement('template');
    tpl.innerHTML = enPlegable ? _nfCuerpo(L) : nfSeguro(t) ? nfAHtml(t) : L.map(l => `<p>${_rnEsc(l) || '<br>'}</p>`).join('');
    const nuevos = [...tpl.content.children];
    resto.before(...nuevos);
    let fin = unidades(nuevos[nuevos.length - 1]).pop();
    if (!u.textContent) u.remove();
    if (!resto.textContent) resto.remove(); else if (fin && fin.matches('p')) { unir(fin, resto); return; }
    if (fin) poner(fin, true);
  }

  // ── bloques ──
  const arriba = u => { let n = u; while (n.parentElement !== hoja && !n.parentElement.matches('.esq-b, .col')) n = n.parentElement; return n; };
  function permitidos(u) {
    if (!u) return NE_BLOQUES.map(b => b[0]);
    const c = arriba(u).parentElement, col = !!c.closest('.col');
    // En un plegable la vista solo dibuja tablas, cuadros, columnas y otros plegables.
    if (u.closest('.esq')) return ['tabla', 'cuadro', 'esquema', 'columnas'].filter(k => !(col && (k === 'columnas' || (k === 'esquema' && c.closest('.esq-b')))));
    return NE_BLOQUES.map(b => b[0]).filter(k => !(col && k === 'columnas'));
  }
  const tipoDe = u => u.tagName === 'LI' ? (u.closest('ul.todo') ? 'todo' : u.parentElement.tagName === 'OL' ? 'numerada' : 'lista') : u.parentElement.tagName === 'BLOCKQUOTE' ? 'cita' : u.tagName.toLowerCase();
  function convertir(u, tipo) {
    const r = rango(), marca = r && [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
    const antesEra = tipoDe(u), p = u.tagName === 'P' ? u : aParrafo(u);
    let destino = p;
    p.removeAttribute('data-cola'); p.removeAttribute('data-vacio');
    if (tipo !== 'p' && tipo !== antesEra) {
      if (/^h\d$/.test(tipo)) { destino = document.createElement(tipo); destino.append(...p.childNodes); p.replaceWith(destino); }
      else {
        const lista = document.createElement(tipo === 'numerada' ? 'ol' : tipo === 'cita' ? 'blockquote' : 'ul');
        if (tipo === 'todo') lista.className = 'todo';
        destino = document.createElement(tipo === 'cita' ? 'div' : 'li');
        if (tipo === 'cita') destino.setAttribute('data-p', '> ');
        destino.append(...p.childNodes); lista.appendChild(destino); p.replaceWith(lista);
      }
    }
    hoja.focus({ preventScroll: true });
    // Al borrar el «/título» queda un texto vacío: Safari escribía afuera del título o de la cita. vacio-safari
    if (!destino.textContent) { destino.textContent = ''; destino.appendChild(document.createElement('br')); poner(destino); }
    else if (marca && marca[0].isConnected && marca[2].isConnected && destino.contains(marca[0])) {
      const x = document.createRange(); x.setStart(marca[0], marca[1]); x.setEnd(marca[2], marca[3]); sel().removeAllRanges(); sel().addRange(x);
    } else poner(destino, true);
    return destino;
  }
  function cambiarEstilo(tipo) {
    const r = rango(); if (!r) return;
    antes();
    const us = [...hoja.querySelectorAll(NE_TEXTO)].filter(u => r.intersectsNode(u) && !u.closest('.esq'));
    if (us.length > 1) { us.forEach(u => { if (tipoDe(u) !== tipo) convertir(u, tipo); }); poner(unidades(hoja)[0]); }
    else if (us.length) convertir(us[0], tipo);
    cambio('estilo');
  }
  function insertarBloque(id) {
    let u = actual() || unidades(hoja).pop();
    antes();
    if (['h1', 'h2', 'h3', 'lista', 'numerada', 'todo', 'cita'].includes(id)) {
      if (!u.matches(NE_TEXTO)) { const p = renglonTras(arriba(u)); u = p; poner(p); }
      convertir(u, id); cambio('bloque'); return;
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = id === 'linea' ? '<hr>' : nfAHtml({ tabla: '| Columna 1 | Columna 2 | Columna 3 |\n|  |  |  |\n|  |  |  |', cuadro: '!nota x', esquema: '>> x', columnas: '::: columnas\n+++\n:::' }[id]);
    const b = tpl.content.firstElementChild;
    if (id === 'cuadro') b.querySelector('.co-b').innerHTML = '<br>';
    if (id === 'esquema') b.querySelector('.esq-tt').innerHTML = '<br>';
    const t = arriba(u);
    if (t.tagName === 'P' && !t.textContent.trim()) t.replaceWith(b); else t.after(b);
    hoja.focus({ preventScroll: true });
    if (id === 'linea') { if (!(b.nextElementSibling && b.nextElementSibling.tagName === 'P')) b.after(nuevoP(b.nextElementSibling ? '' : 'data-cola')); poner(b.nextElementSibling); }
    else if (id === 'tabla') { const th = b.querySelector('th'), x = document.createRange(); x.selectNodeContents(th); sel().removeAllRanges(); sel().addRange(x); }
    else poner(b.querySelector('.co-b, .esq-tt, .col p'));
    cambio('bloque');
  }

  // ── formato de letra ──
  // Lo que se ve en un renglón tiene que ser lo que daría su texto guardado.
  const fiel = u => { const d = document.createElement('div'); d.innerHTML = _nfInl(_nfRenglon(u)); return _neFirma(u) === _neFirma(d); };
  function formato(cmd, valor) {
    if (!rango()) { if (!rangoGuardado) return; hoja.focus({ preventScroll: true }); sel().removeAllRanges(); sel().addRange(rangoGuardado); }
    if (!rango()) return;
    antes(); avisar('');
    const previo = hi;
    // Se mira solo lo tocado: un «2*3*4» escrito a mano en otro lado no tiene que trabar el formato de toda la nota.
    const tocados = [...hoja.querySelectorAll(NE_UNIDAD)].filter(u => rango().intersectsNode(u)).filter(fiel);
    enComando = true;
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(cmd, false, valor);
    enComando = false;
    normalizar();
    // p. ej. cursiva dentro de negrita: no se aplica
    if (tocados.some(u => u.isConnected && !fiel(u))) { restaurar(previo); avisar('Esos dos formatos no se pueden guardar juntos.'); return; }
    if (cmd === 'fontName' && valor !== 'Geist') rnCargarLetras();
    cambio('formato'); barra();
  }

  // ── barras y menús ──
  function cerrarPop() { capa.querySelectorAll('.ne-pop.on').forEach(p => p.classList.remove('on')); }
  function cerrarMenu() { menu = null; slash.classList.remove('on'); }
  function cerrarTodo() { cerrarMenu(); cerrarPop(); bub.classList.remove('on'); tt.classList.remove('on'); fab.classList.remove('on'); }
  const vista = () => { const v = window.visualViewport; return v ? { arriba: v.offsetTop, alto: v.height, bajo: Math.max(0, window.innerHeight - v.offsetTop - v.height) } : { arriba: 0, alto: window.innerHeight, bajo: 0 }; };
  function despejar(el) {
    const g = ta.parentNode.parentNode.querySelector('.nt-form-acts .nt-add');
    if (!g) return;
    const r = g.getBoundingClientRect(), abajo = window.innerHeight - parseFloat(el.style.bottom);
    if (abajo <= r.top || abajo - el.offsetHeight >= r.bottom || r.top < vista().arriba + 90) return;
    el.style.bottom = (window.innerHeight - r.top + 8) + 'px';
    el.style.maxHeight = Math.round(r.top - vista().arriba - 16) + 'px';
  }
  function ubicar(el, ref, preferirArriba) {
    // Celular: anclado abajo, sobre el teclado (arriba de la selección está el menú propio del iPhone).
    if (movil()) { el.classList.add('ne-abajo'); el.style.top = 'auto'; el.style.left = ''; el.style.bottom = (vista().bajo + 8) + 'px'; el.style.maxHeight = Math.round(vista().alto * .55) + 'px'; if (el !== slash) despejar(el); return; }
    el.classList.remove('ne-abajo'); el.style.bottom = 'auto';
    const w = el.offsetWidth, h = el.offsetHeight, v = vista();
    const abajo = ref.bottom + 8, encima = ref.top - h - 8;
    let top = preferirArriba ? (encima >= 8 ? encima : abajo) : (abajo + h <= v.arriba + v.alto - 8 ? abajo : encima);
    el.style.top = Math.max(8, top) + 'px';
    el.style.left = Math.max(8, Math.min(ref.left + (preferirArriba ? ref.width / 2 - w / 2 : 0), window.innerWidth - w - 8)) + 'px';
  }
  function cajaCaret() {
    const r = rango(); if (!r) return hoja.getBoundingClientRect();
    const c = r.getBoundingClientRect();
    return c.width || c.height ? c : (actual() || hoja).getBoundingClientRect();
  }
  function barra() {
    if (simple || !caja.isConnected) return;
    const r = rango(), u = actual();
    const enfocado = document.activeElement === hoja || hoja.contains(document.activeElement) || capa.contains(document.activeElement);
    const conTexto = !!r && !r.collapsed && !!r.toString() && !barraCerrada;
    bub.classList.toggle('on', conTexto && !menu);
    if (conTexto) {
      const enBloque = !u || !u.matches(NE_TEXTO) || !!u.closest('.esq');
      enCapa('[data-ne-pop="estilo"]').hidden = enBloque;
      ['bold', 'italic', 'underline'].forEach(c => { let si = false; try { si = document.queryCommandState(c); } catch (e) { /* sin soporte */ } enCapa(`[data-ne-cmd="${c}"]`).setAttribute('aria-pressed', String(si)); });
      const f = elem(r.startContainer).closest('font[color]');
      enCapa('.ne-muestra').style.background = enCapa('.ne-muestra').style.color = f && hoja.contains(f) ? f.getAttribute('color') : '#EDF4FF';
      ubicar(bub, r.getBoundingClientRect(), true);
    } else cerrarPop();
    celda = r && elem(r.startContainer).closest('td, th');
    hoja.querySelectorAll('.cellon').forEach(c => c.classList.remove('cellon'));
    tt.classList.toggle('on', !!celda && !conTexto && !menu);
    if (celda) { celda.classList.add('cellon'); if (!conTexto && !menu) ubicar(tt, celda.closest('.tw, table').getBoundingClientRect(), true); }
    fab.classList.toggle('on', movil() && enfocado && !conTexto && !menu && !celda);
    fab.style.bottom = (vista().bajo + 12) + 'px';
  }

  const sinTilde = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function pintarMenu(q) {
    const si = permitidos(actual()), k = sinTilde(q.trim());
    const porNombre = NE_BLOQUES.filter(b => si.includes(b[0]) && (!k || sinTilde(b[1]).includes(k)));
    menu.lista = porNombre.length ? porNombre : NE_BLOQUES.filter(b => si.includes(b[0]) && sinTilde(b[2]).includes(k));
    menu.sel = Math.min(menu.sel, Math.max(0, menu.lista.length - 1));
    slash.innerHTML = '<div class="ne-q">Insertar</div>' + (menu.lista.length
      ? menu.lista.map((b, i) => `<button type="button" class="ne-it${i === menu.sel ? ' sel' : ''}" role="option" data-ne-ins="${b[0]}" aria-selected="${i === menu.sel}"><span class="ne-ic">${_neSvg(b[3])}</span><span>${b[1]}<small>${b[2]}</small></span></button>`).join('')
      : '<div class="ne-nada">Nada con ese nombre. Esc para cerrar.</div>');
    slash.classList.add('on');
    anunciar();
    bub.classList.remove('on'); tt.classList.remove('on'); fab.classList.remove('on');
  }
  function marcar(i) {
    menu.sel = i;
    slash.querySelectorAll('.ne-it').forEach((b, k) => { b.classList.toggle('sel', k === i); b.setAttribute('aria-selected', String(k === i)); });
    anunciar();
  }
  // El foco sigue en la hoja: el lector de pantalla se entera por acá de la opción marcada.
  function anunciar() { const b = menu.lista[menu.sel]; enCapa('.ne-voz').textContent = b ? `${b[1]}, ${menu.sel + 1} de ${menu.lista.length}` : 'Nada con ese nombre'; }
  function abrirMenu(nodo, pos) { menu = { nodo, pos, sel: 0, lista: [] }; pintarMenu(''); ubicar(slash, cajaCaret()); }
  function seguirMenu(e) {
    const r = rango(); if (!r || !r.collapsed) return cerrarMenu();
    const n = r.startContainer, o = r.startOffset;
    if (!menu) {
      if (e.data === '/' && n.nodeType === 3 && n.nodeValue[o - 1] === '/' && (o === 1 || /\s/.test(n.nodeValue[o - 2]))) abrirMenu(n, o - 1);
      return;
    }
    if (!menu.nodo) return cerrarMenu();
    if (n !== menu.nodo || o <= menu.pos) return cerrarMenu();
    const q = n.nodeValue.slice(menu.pos + 1, o);
    if (/^\s|\s\s/.test(q) || q.length > 20) return cerrarMenu();
    pintarMenu(q);
  }
  function elegir(id) {
    const m = menu; cerrarMenu();
    if (!rango() && rangoGuardado) { hoja.focus({ preventScroll: true }); sel().removeAllRanges(); sel().addRange(rangoGuardado); }
    if (m && m.nodo && m.nodo.isConnected) {   // se borra el «/filtro» escrito
      const x = document.createRange(), r = rango();
      x.setStart(m.nodo, m.pos); x.setEnd(m.nodo, r && r.startContainer === m.nodo ? r.startOffset : m.pos + 1);
      x.deleteContents(); sel().removeAllRanges(); sel().addRange(x);
    }
    insertarBloque(id); barra();
  }

  function tabla(accion) {
    if (!celda || !celda.isConnected) return;
    const tr = celda.parentNode, filas = [...tr.closest('table').querySelectorAll('tr')], k = Array.prototype.indexOf.call(tr.children, celda);
    antes();
    if (accion === 'fila') poner(filaNueva(tr).children[0]);
    else if (accion === '-fila') { if (filas.length < 2 || tr === filas[0]) return; const prev = filas[filas.indexOf(tr) - 1]; tr.remove(); poner(prev.children[0]); }
    else if (accion === 'col') { filas.forEach((f, i) => { const c = document.createElement(i ? 'td' : 'th'); c.innerHTML = i ? '<br>' : 'Nueva'; f.children[Math.min(k, f.children.length - 1)].after(c); }); poner(tr.children[k + 1]); }
    else if (accion === '-col') { if (tr.children.length < 2) return; filas.forEach(f => f.children[k] && f.children[k].remove()); poner(tr.children[Math.max(0, k - 1)]); }
    cambio('tabla'); barra();
  }
  function tocarBloque(t) {
    const ic = t.closest('.co-ic'), flecha = t.closest('.esq-t');
    if (flecha) { const e = flecha.closest('.esq'); e.toggleAttribute('data-open'); decorar(); return true; }
    if (!ic) return false;
    const c = ic.closest('.callout'), tonos = Object.keys(RN_ICONOS), sig = tonos[(tonos.indexOf(c.dataset.t) + 1) % tonos.length];
    antes(); c.dataset.t = sig; ic.innerHTML = RN_ICONOS[sig]; cambio('tono');
    return true;
  }
  function tildar(li) { antes(); li.toggleAttribute('data-done'); cambio('casilla'); }

  // ── eventos de la hoja ──
  hoja.addEventListener('keydown', cuidado(e => {
    if (e.isComposing) return;
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    barraCerrada = false;
    if (menu) {
      if (k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault();
        const n = menu.lista.length || 1;
        marcar((menu.sel + (k === 'ArrowDown' ? 1 : n - 1)) % n);
        const b = slash.querySelector('.ne-it.sel'); if (b) b.scrollIntoView({ block: 'nearest' });
        return;
      }
      if ((k === 'Enter' || k === 'Tab') && menu.lista[menu.sel]) { e.preventDefault(); elegir(menu.lista[menu.sel][0]); return; }
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenu(); return; }
    }
    if (mod && !e.altKey) {
      const l = k.toLowerCase();
      if (l === 'z') { e.preventDefault(); if (e.shiftKey) rehacer(); else deshacer(); }
      else if (l === 'y') { e.preventDefault(); rehacer(); }
      else if (l === 'b' || l === 'i' || l === 'u') { e.preventDefault(); formato({ b: 'bold', i: 'italic', u: 'underline' }[l]); }
      else if (k === 'Enter') { e.preventDefault(); const u = actual(), li = u && u.closest('ul.todo > li'); if (li) tildar(li); }
      return;
    }
    if (e.altKey && k === 'F10') { e.preventDefault(); const b = capa.querySelector('.ne-bub.on button:not([hidden]), .ne-ttools.on button'); if (b) b.focus(); return; }
    if (k === 'Escape' && (bub.classList.contains('on') || tt.classList.contains('on'))) { e.preventDefault(); e.stopPropagation(); barraCerrada = true; cerrarPop(); bub.classList.remove('on'); tt.classList.remove('on'); return; }
    if ((k === 'Enter' || k === ' ') && e.target !== hoja && e.target.closest('.co-ic, .esq-t')) { e.preventDefault(); tocarBloque(e.target); return; }
    if (k !== 'Tab') return;
    const u = actual(); if (!u) return;
    if (u.matches('td, th')) {
      const celdas = [...u.closest('table').querySelectorAll('td, th')], i = celdas.indexOf(u) + (e.shiftKey ? -1 : 1);
      if (i < 0) return;   // desde la primera celda, Shift+Tab sale
      e.preventDefault();
      // como en Word: la celda de destino queda seleccionada; desde la última se baja al renglón siguiente
      if (celdas[i]) { poner(celdas[i]); if (celdas[i].textContent) { const x = document.createRange(); x.selectNodeContents(celdas[i]); sel().removeAllRanges(); sel().addRange(x); barraCerrada = true; } }
      else poner(unidades(arriba(u).nextElementSibling || arriba(u))[0]);
    } else if (u.tagName === 'LI') {
      e.preventDefault();
      if (e.shiftKey) { antes(); poner(aParrafo(u)); cambio('bloque'); }
    } else if (u.classList.contains('esq-tt') && !e.shiftKey) { e.preventDefault(); const esq = u.closest('.esq'); esq.setAttribute('data-open', ''); poner(esq.querySelector(':scope > .esq-b > *'), true); }
  }));
  hoja.addEventListener('beforeinput', cuidado(e => {
    const t = e.inputType;
    if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); if (t === 'historyUndo') deshacer(); else rehacer(); return; }
    if (t.startsWith('format')) {
      if (enComando) return;   // Safari también avisa por el execCommand propio: frenarlo dejaba el iPhone sin formato. formato-safari
      e.preventDefault(); const c = { formatBold: 'bold', formatItalic: 'italic', formatUnderline: 'underline' }[t]; if (c) formato(c); return;
    }
    if (t === 'insertFromDrop' || t === 'insertFromPaste') { e.preventDefault(); return; }
    if (enComando) return;
    antes();
    const r = rango(); if (!r) return;
    const enter = t === 'insertParagraph' || t === 'insertLineBreak', borra = t.startsWith('delete');
    if (!r.collapsed && (enter || borra || t.startsWith('insert')) && varios(r)) {
      e.preventDefault(); borrarVarios(r);
      if (enter) entrar(); else if (!borra) insertarTexto(e.data || (e.dataTransfer && e.dataTransfer.getData('text/plain')) || '');
      cambio('bloque'); return;
    }
    if (enter) { e.preventDefault(); if (!r.collapsed) r.deleteContents(); entrar(); cambio('bloque'); return; }
    if (borra && r.collapsed && /Backward|Forward/.test(t) && borde(/Backward/.test(t))) { e.preventDefault(); cambio('bloque'); }
  }));
  hoja.addEventListener('input', cuidado(e => {
    if (enComando) return;
    if (!hoja.querySelector('p, hr, table, li, .callout, .esq, .cols2, h1, h2, h3, blockquote') && !hoja.textContent) { hoja.innerHTML = '<p><br></p>'; poner(hoja.firstChild); }
    cambio(/^(insertText|insertCompositionText|deleteContent)/.test(e.inputType) ? 'tecla' : 'otro');
    seguirMenu(e);
  }));
  slash.addEventListener('pointermove', e => {
    const b = e.target.closest('.ne-it'), i = b ? [...slash.querySelectorAll('.ne-it')].indexOf(b) : -1;
    if (menu && i >= 0 && i !== menu.sel) marcar(i);
  });
  hoja.addEventListener('copy', cuidado(copiar));
  hoja.addEventListener('cut', cuidado(cortar));
  hoja.addEventListener('paste', cuidado(e => {
    e.preventDefault();
    if (e.clipboardData && rango() && rango().collapsed && reponer(e.clipboardData)) return;
    const t = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').replace(/\r\n?/g, '\n').replace(/[\u00a0\t]/g, ' ').replace(/[\u0000-\u0008\u000b-\u001f]/g, '');
    const m = e.clipboardData && propio(e.clipboardData);
    if (m) { pegarPropio(m, t); return; }
    if (!t) return;
    antes(); pegar(t); cambio('pegar');
  }));
  hoja.addEventListener('drop', e => e.preventDefault());
  hoja.addEventListener('dragstart', e => e.preventDefault());
  hoja.addEventListener('click', cuidado(e => {
    barraCerrada = false;
    if (tocarBloque(e.target)) { e.preventDefault(); return; }
    const li = e.target.closest('ul.todo > li');
    if (li && e.clientX > li.getBoundingClientRect().right - 40 && (!sel().toString())) tildar(li);
  }));

  // ── barras: conservan la selección ──
  capa.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') e.preventDefault(); });   // con el dedo, Safari anula el toque entero: alcanza con mousedown. toque-safari
  capa.addEventListener('mousedown', e => e.preventDefault());
  capa.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarPop(); cerrarMenu(); hoja.focus({ preventScroll: true }); if (rangoGuardado) { sel().removeAllRanges(); sel().addRange(rangoGuardado); } } });
  capa.addEventListener('click', cuidado(e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (b === fab) { if (!rango() && rangoGuardado) { hoja.focus({ preventScroll: true }); sel().removeAllRanges(); sel().addRange(rangoGuardado); } abrirMenu(null, 0); }
    else if (d.nePop) {
      const p = capa.querySelector(`.ne-pop[data-pop="${d.nePop}"]`), abierto = p.classList.contains('on');
      cerrarPop();
      if (!abierto) { p.classList.add('on'); ubicar(p, b.getBoundingClientRect()); if (movil()) { p.style.bottom = (parseFloat(bub.style.bottom) + bub.offsetHeight + 8) + 'px'; despejar(p); } }
    }
    else if (d.neCmd) formato(d.neCmd);
    else if (d.neBlk) { cerrarPop(); cambiarEstilo(d.neBlk); barra(); }
    else if (d.neCol !== undefined) { cerrarPop(); formato('foreColor', d.neCol ? NF_COLORES[d.neCol] : '#EDF4FF'); }
    else if (d.neFont !== undefined) { cerrarPop(); formato('fontName', d.neFont ? RN_LETRAS[d.neFont] : 'Geist'); }
    else if (d.neIns) elegir(d.neIns);
    else if (d.neTabla) tabla(d.neTabla);
  }));

  modo.addEventListener('click', () => { if (simple) aEditor(); else { aSimple(''); ta.focus(); } });
  ta.addEventListener('input', pintarEstado);

  // ── seguimiento de la selección, el teclado y el cierre del formulario ──
  const alSeleccionar = () => {
    if (!caja.isConnected) return limpiar();
    if (rango()) rangoGuardado = rango().cloneRange();
    else if (!capa.contains(document.activeElement) && document.activeElement !== hoja) { cerrarTodo(); return; }
    barra();
  };
  const alMover = () => { if (!caja.isConnected) return limpiar(); barra(); if (menu) ubicar(slash, cajaCaret()); };
  const alSalir = () => setTimeout(() => { if (!caja.contains(document.activeElement) && !capa.contains(document.activeElement)) cerrarTodo(); }, 150);
  const mirar = new MutationObserver(() => { if (!caja.isConnected) limpiar(); });
  function limpiar() {
    mirar.disconnect(); capa.remove();
    document.removeEventListener('selectionchange', alSeleccionar);
    document.removeEventListener('scroll', alMover, true);
    window.removeEventListener('resize', alMover);
    if (window.visualViewport) { window.visualViewport.removeEventListener('resize', alMover); window.visualViewport.removeEventListener('scroll', alMover); }
  }
  document.addEventListener('selectionchange', alSeleccionar);
  document.addEventListener('scroll', alMover, true);
  window.addEventListener('resize', alMover);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', alMover); window.visualViewport.addEventListener('scroll', alMover); }
  hoja.addEventListener('focus', () => barra());
  hoja.addEventListener('blur', alSalir);
  mirar.observe(document.body, { childList: true, subtree: true });

  ta.neListo = listo;
  aEditor();
  return caja;
}
