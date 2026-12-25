'use strict';
// ════════════════════════════════════════════════════════════════════════
// NOTAS-FORMATO — convertidor texto ↔ HTML editable de las notas (base del editor). Puro: no toca S ni la pantalla.
// La sintaxis y el reconocimiento de bloques son los de rich-notes.js (se carga antes).
//   nfAHtml(texto)  → HTML para un contenteditable
//   nfATexto(nodo)  → texto con marcas, a partir del DOM
//   nfSeguro(texto) → true solo si texto → DOM → texto devuelve exactamente lo mismo.
//                     Una nota que no es segura se edita en el cuadro de texto simple.
// Atributos que guardan cómo estaba escrito: data-i (sangría), data-p (prefijo), data-b (viñeta «*»),
// data-ind (sangría del cuerpo de un desplegable), data-vacio (renglón de relleno: no se guarda).
// ════════════════════════════════════════════════════════════════════════

const NF_COLORES = { celeste: '#7DD3FC', verde: '#4ADE80', ambar: '#FBBF24', rojo: '#FB7185', violeta: '#C4B5FD', gris: '#8BA5C0', azul: '#93C5FD' };
const _NF_CHEV = '<svg viewBox="0 0 14 14"><path d="M5 3l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const _NF_VACIO = '<p data-vacio><br></p>';
// Las mismas reglas que _rnParse: un renglón con un «\r» suelto adentro no es desplegable ni cita.
const _NF_DESPLEGABLE = /^>>\s?(.*)$/, _NF_CITA = /^>\s?(.*)$/;
const _NF_TAREA = /^\[( |x|X)?\]\s+(.*)$/, _NF_VINETA = /^[-*]\s+(.*)$/, _NF_NUMERO = /^\d+\.\s+(.*)$/;

// ── texto → HTML ─────────────────────────────────────────────────────────
function _nfMarca(k, v) {
  if (k === 'u') return `<u>${v}</u>`;
  return _rnEsLetra(k) ? `<font face="${RN_LETRAS[k]}">${v}</font>` : `<font color="${NF_COLORES[k]}">${v}</font>`;
}
const _nfInl = t => rnInline(t, _nfMarca);
const _nfSang = l => l.slice(0, _rnInd(l));
const _nfAttr = (n, v) => v ? ` ${n}="${_rnEsc(v)}"` : '';
const _nfP = t => `<p>${t ? _nfInl(t) : '<br>'}</p>`;

// Lo que sigue al prefijo canónico, tal cual se escribió (con sus espacios); si el prefijo es otro, lo que ve la vista.
function _nfResto(linea, re, visto) {
  const resto = linea.slice(_rnInd(linea)), p = re.exec(resto);
  return p ? resto.slice(p[0].length) : visto;
}

function _nfEsq(L, i, fin) {
  const m = _NF_DESPLEGABLE.exec(L[i].trim()), cuerpo = L.slice(i + 1, fin);
  const sang = cuerpo.length ? cuerpo.map(_nfSang).reduce((a, b) => b.length < a.length ? b : a) : '  ';
  const titulo = _nfInl(_nfResto(L[i], /^>> /, m[1])) || '<br>';
  const dentro = _nfCuerpo(cuerpo.map(l => l.slice(sang.length))) || _NF_VACIO;
  return `<div class="esq" data-open${_nfAttr('data-i', _nfSang(L[i]))}><div class="esq-h"><button type="button" class="esq-t" contenteditable="false" tabindex="-1" aria-label="Plegar o desplegar">${_NF_CHEV}</button><span class="esq-tt">${titulo}</span></div><div class="esq-b" data-ind="${_rnEsc(sang)}">${dentro}</div></div>`;
}
// Cuerpo de un desplegable: como la vista, renglones de texto + bloques nuevos.
function _nfCuerpo(L) {
  let out = '';
  for (let i = 0; i < L.length;) {
    const sub = _NF_DESPLEGABLE.test(L[i].trim()) ? _rnFinSub(L, i, L.length) : 0;
    const b = sub ? { html: _nfEsq(L, i, sub), fin: sub } : _nfBloqueNuevo(L, i, L.length);
    if (b) { out += b.html; i = b.fin; } else out += _nfP(L[i++]);
  }
  return out;
}
function _nfBloqueNuevo(L, i, hasta) {
  const c = _rnColumnas(L, i, hasta);
  if (c) {
    const col = (a, b) => `<div class="col">${_nfBloques(L, a, b) || _NF_VACIO}</div>`;
    return { html: `<div class="cols2">${col(i + 1, c.sep)}${col(c.sep + 1, c.fin)}</div>`, fin: c.fin + 1 };
  }
  const tb = _rnTabla(L, i, hasta);
  if (tb) {
    const filas = tb.filas.map((f, k) => `<tr>${f.map(x => { const h = _nfInl(x) || '<br>'; return k ? `<td>${h}</td>` : `<th>${h}</th>`; }).join('')}</tr>`).join('');
    return { html: `<div class="tw"><table><tbody>${filas}</tbody></table></div>`, fin: tb.fin };
  }
  const m = _rnCallout(L[i].trim());
  if (!m) return null;
  const cuerpo = _nfInl(_nfResto(L[i], /^!(nota|idea|alerta|dato) /, m[2])) || '<br>';
  return { html: `<div class="callout" data-t="${m[1]}"${_nfAttr('data-i', _nfSang(L[i]))}><span class="co-ic" contenteditable="false" title="Cambiar tipo">${RN_ICONOS[m[1]]}</span><div class="co-b">${cuerpo}</div></div>`, fin: i + 1 };
}

// Mismo orden de reconocimiento que _rnParse.
function _nfBloques(L, desde, hasta) {
  let out = '', i = desde, m;
  const lista = (re, li) => {
    let h = '';
    for (; i < hasta && (m = re.exec(L[i].trim())); i++) h += li(L[i], m);
    return h;
  };
  while (i < hasta) {
    const raw = L[i], t = raw.trim(), sang = _nfSang(raw);
    if (_NF_DESPLEGABLE.test(t)) {
      let j = i + 1;
      while (j < hasta && /^[ \t]+\S/.test(L[j])) j++;
      out += _nfEsq(L, i, j); i = j; continue;
    }
    const b = _nfBloqueNuevo(L, i, hasta);
    if (b) { out += b.html; i = b.fin; continue; }
    if (t === '') { out += `<p>${raw ? _rnEsc(raw) : '<br>'}</p>`; i++; continue; }
    if (/^-{3,}$/.test(t)) { out += `<hr${_nfAttr('data-p', raw === '---' ? '' : raw)}>`; i++; continue; }
    if ((m = /^(#{1,3})\s+(.*)$/.exec(t))) {
      const n = m[1].length;
      out += `<h${n}${_nfAttr('data-i', sang)}>${_nfInl(_nfResto(raw, /^#{1,3} /, m[2]))}</h${n}>`; i++; continue;
    }
    if (_NF_TAREA.test(t)) {
      out += `<ul class="todo">${lista(_NF_TAREA, (l, x) => {
        const re = /^\[[ xX]?\]\s/, p = re.exec(l.slice(_rnInd(l)));
        return `<li${/x/i.test(x[1] || '') ? ' data-done' : ''}${_nfAttr('data-p', p && p[0])}${_nfAttr('data-i', _nfSang(l))}>${_nfInl(_nfResto(l, re, x[2]))}</li>`;
      })}</ul>`;
      continue;
    }
    if (_NF_VINETA.test(t)) {
      const marca = t[0], h = lista(new RegExp('^\\' + marca + '\\s+(.*)$'), (l, x) => `<li${_nfAttr('data-i', _nfSang(l))}>${_nfInl(_nfResto(l, /^[-*] /, x[1]))}</li>`);
      out += `<ul${marca === '*' ? ' data-b="*"' : ''}>${h}</ul>`;
      continue;
    }
    if (_NF_NUMERO.test(t)) {
      const n = parseInt(t, 10);
      out += `<ol${n === 1 ? '' : ` start="${n}"`}>${lista(_NF_NUMERO, (l, x) => `<li${_nfAttr('data-i', _nfSang(l))}>${_nfInl(_nfResto(l, /^\d+\. /, x[1]))}</li>`)}</ol>`;
      continue;
    }
    if (_NF_CITA.test(t)) {
      let h = '';
      for (; i < hasta && _NF_CITA.test(L[i].trim()) && !_NF_DESPLEGABLE.test(L[i].trim()); i++) {
        const q = /^([ \t]*> ?)([\s\S]*)$/.exec(L[i]);
        h += `<div data-p="${_rnEsc(q ? q[1] : '> ')}">${(q && _nfInl(q[2])) || '<br>'}</div>`;
      }
      out += `<blockquote>${h}</blockquote>`; continue;
    }
    out += _nfP(raw); i++;
  }
  return out;
}

function nfAHtml(texto) {
  const L = String(texto == null ? '' : texto).split('\n');
  return _nfBloques(L, 0, L.length);
}

// ── DOM → texto ──────────────────────────────────────────────────────────
const _NF_BLOQUE = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|HR|TABLE|TBODY|THEAD|TR|TD|TH|PRE|SECTION|ARTICLE)$/;
const _nfEsBloque = n => n.nodeType === 1 && _NF_BLOQUE.test(n.tagName);

function _nfHex(c) {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || '');
  return m ? '#' + m.slice(1, 4).map(x => (+x).toString(16).padStart(2, '0')).join('') : (c || '');
}
// Texto con marcas de un nodo en línea.
function _nfInline(n) {
  if (n.nodeType === 3) return n.nodeValue.replace(/\u00a0/g, ' ');
  if (n.nodeType !== 1 || n.matches('.co-ic, .esq-t, script, style')) return '';
  const tag = n.tagName;
  if (tag === 'BR') return '\n';
  const dentro = _nfHijos(n);
  // La marca no cruza renglones: se abre y se cierra en cada uno.
  const cada = f => dentro.split('\n').map(x => x.trim() ? f(x) : x).join('\n');
  if (tag === 'B' || tag === 'STRONG') return cada(x => `**${x}**`);
  if (tag === 'I' || tag === 'EM') return cada(x => `*${x}*`);
  if (tag === 'U') return cada(x => `__${x}__`);
  if (tag === 'CODE') return cada(x => '`' + x + '`');
  if (tag !== 'FONT' && tag !== 'SPAN') return dentro;
  const hex = _nfHex(n.getAttribute('color') || n.style.color).toUpperCase();
  const color = RN_COLORES.find(k => NF_COLORES[k] === hex || n.classList.contains('rn-c-' + k));
  const cara = (n.getAttribute('face') || '').replace(/["']/g, '');
  const letra = Object.keys(RN_LETRAS).find(k => RN_LETRAS[k] === cara || n.classList.contains('rn-f-' + k));
  return cada(x => { const c = color ? `{${color}:${x}}` : x; return letra ? `{${letra}:${c}}` : c; });
}
function _nfHijos(n) {
  let s = '';
  n.childNodes.forEach(c => {
    const x = _nfInline(c);
    if (_nfEsBloque(c)) s += (s && !s.endsWith('\n') ? '\n' : '') + x.replace(/\n$/, '') + '\n';
    else s += x;
  });
  return s;
}
const _nfContenido = el => _nfHijos(el).replace(/\n$/, '');   // el último <br> es de relleno
const _nfRenglon = el => el ? _nfContenido(el).replace(/\n/g, ' ') : '';

function _nfLista(lista) {
  const out = [], todo = lista.classList.contains('todo'), vineta = lista.getAttribute('data-b') === '*' ? '* ' : '- ';
  let num = Number(lista.getAttribute('start') || 1);
  Array.from(lista.children).forEach(li => {
    if (/^(UL|OL)$/.test(li.tagName)) { out.push(..._nfLista(li).map(l => '  ' + l)); return; }
    let p = vineta;
    if (lista.tagName === 'OL') p = (num++) + '. ';
    else if (todo) {
      const hecha = li.hasAttribute('data-done'), g = li.getAttribute('data-p') || '';
      p = /^\[[ xX]?\]\s$/.test(g) && /x/i.test(g) === hecha ? g : hecha ? '[x] ' : '[ ] ';
    }
    const propio = li.cloneNode(true);
    propio.querySelectorAll(':scope > ul, :scope > ol').forEach(s => s.remove());
    const renglon = _nfRenglon(propio);   // un ítem vacío no se puede escribir: queda como renglón en blanco, no como «-»
    out.push(renglon.trim() ? (li.getAttribute('data-i') || '') + p + renglon : '');
    li.querySelectorAll(':scope > ul, :scope > ol').forEach(s => out.push(..._nfLista(s).map(l => '  ' + l)));
  });
  return out;
}
function _nfCita(q) {
  const out = [];
  let suelto = '';
  const poner = (s, p) => s.replace(/\n$/, '').split('\n').forEach(l => out.push(p + l));
  const cerrar = () => { if (suelto.trim()) poner(suelto, '> '); suelto = ''; };
  q.childNodes.forEach(c => {
    if (_nfEsBloque(c)) { cerrar(); poner(_nfContenido(c), c.getAttribute('data-p') || '> '); }
    else suelto += _nfInline(c);
  });
  cerrar();
  return out;
}
// Texto que al editar quedó fuera de las partes conocidas de un bloque: sale como renglones, no se pierde.
function _nfSueltos(n, conocidas) {
  return Array.from(n.childNodes).filter(c => !conocidas.includes(c) && c.textContent.trim())
    .flatMap(c => _nfEsBloque(c) ? _nfBloque(c) : _nfInline(c).split('\n').filter(x => x.trim()));
}
function _nfBloque(n) {
  const tag = n.tagName, cl = n.classList, sang = n.getAttribute('data-i') || '';
  if (tag === 'P' && n.hasAttribute('data-vacio') && n.parentNode.children.length === 1 && !n.textContent) return [];
  if (tag === 'P' && n.hasAttribute('data-cola') && !n.nextElementSibling && !n.textContent) return [];   // renglón de relleno del editor
  if (/^H[1-6]$/.test(tag)) return [_nfRenglon(n).trim() ? sang + '#'.repeat(Math.min(3, +tag[1])) + ' ' + _nfRenglon(n) : ''];
  if (tag === 'UL' || tag === 'OL') return _nfLista(n);
  if (tag === 'BLOCKQUOTE') return _nfCita(n);
  if (tag === 'HR') return [n.getAttribute('data-p') || '---'];
  if (cl.contains('callout')) {
    const tono = Object.keys(RN_ICONOS).find(k => k === n.getAttribute('data-t')) || 'nota';
    const b = n.querySelector(':scope > .co-b');
    const renglon = _nfRenglon(b || n);
    return [renglon.trim() ? sang + '!' + tono + ' ' + renglon : '', ...(b ? _nfSueltos(n, [b, n.querySelector(':scope > .co-ic')]) : [])];
  }
  if (cl.contains('esq')) {
    const b = n.querySelector(':scope > .esq-b'), dentro = (b && b.getAttribute('data-ind')) || '  ';
    // En el cuerpo no hay renglones vacíos: cortarían el desplegable.
    const h = n.querySelector(':scope > .esq-h');
    return [sang + '>> ' + _nfRenglon(h && h.querySelector(':scope > .esq-tt')),
      ...(h ? _nfSueltos(h, [h.querySelector(':scope > .esq-tt'), h.querySelector(':scope > .esq-t')]) : []).map(l => dentro + l),
      ...(b ? _nfLineas(b).filter(l => l.trim()).map(l => dentro + l) : []), ..._nfSueltos(n, [h, b])];
  }
  if (cl.contains('cols2')) {
    const [a, b] = n.querySelectorAll(':scope > .col');
    return ['::: columnas', ...(a ? _nfLineas(a) : []), '+++', ...(b ? _nfLineas(b) : []), ':::', ..._nfSueltos(n, [a, b])];
  }
  if (tag === 'TABLE' || cl.contains('tw')) {
    // La sintaxis no tiene escape para «|»: en una celda se guarda como «∣».
    const t = tag === 'TABLE' ? n : n.querySelector(':scope > table');
    return [...Array.from(n.querySelectorAll('tr'), tr => '| ' + Array.from(tr.children, c => _nfRenglon(c).replace(/\|/g, '∣').trim()).join(' | ') + ' |'), ...(t && t !== n ? _nfSueltos(n, [t]) : [])];
  }
  return Array.from(n.children).some(_nfEsBloque) ? _nfLineas(n) : _nfContenido(n).split('\n');
}
function _nfLineas(cont) {
  const out = [];
  let suelto = '';   // texto e inline sueltos entre bloques forman un solo renglón
  const cerrar = () => { if (suelto.trim()) out.push(...suelto.replace(/\n$/, '').split('\n')); suelto = ''; };
  cont.childNodes.forEach(n => {
    if (_nfEsBloque(n)) {
      cerrar();
      const ls = _nfBloque(n), ant = n.previousElementSibling;
      // Un renglón con sangría después de un desplegable se leería adentro de él: el espacio inicial no se guarda.
      if (n.tagName === 'P' && ls.length && ant && ant.classList.contains('esq')) ls[0] = ls[0].replace(/^\s+(?=\S)/, '');
      out.push(...ls);
    }
    else suelto += _nfInline(n);
  });
  cerrar();
  return out;
}

function nfATexto(nodo) { return _nfLineas(nodo).join('\n'); }

function nfSeguro(texto) {
  if (typeof texto !== 'string' || texto.includes('\r')) return false;
  try { return nfATexto(new DOMParser().parseFromString(nfAHtml(texto), 'text/html').body) === texto; }
  catch (e) { return false; }
}
