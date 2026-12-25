'use strict';
// ════════════════════════════════════════════════════════════════════════
// RICH NOTES — parser/renderer de formato enriquecido estilo Notion sobre
// el texto plano ya guardado en cada módulo de notas (notas-intelecto.js,
// notas-estudio.js, finanzas-notas.js, salud-notas.js). NO cambia el schema:
// sigue siendo un string; esto solo lo interpreta para mostrarlo con estilo.
//
// Sintaxis soportada (por inicio de línea):
//   # / ## / ###      → encabezados h1/h2/h3
//   - texto / * texto → lista con viñetas
//   1. texto          → lista numerada
//   [] texto / [x] texto → checklist (clickeable si es interactivo)
//   > texto           → cita
//   >> Título         → bloque desplegable (toggle); líneas siguientes
//                       indentadas con espacio/tab = contenido colapsable
//                       (usa <details>/<summary> nativo del navegador)
//   ---               → separador
//   **negrita** *cursiva* `code` → inline
//   __subrayado__     → inline
//   {color:texto}     → color: celeste verde ambar rojo violeta gris azul
//   {lectura:texto} / {cita:texto} → otra letra (se baja solo si una nota la usa)
//   | a | b |         → tabla (líneas seguidas; la primera fila es el encabezado)
//   !nota / !idea / !alerta / !dato texto → cuadro destacado
//   ::: columnas … +++ … ::: → dos columnas
//   Una marca incompleta o desconocida queda como texto.
//   cualquier otra línea → párrafo
//
// API pública:
//   rnRender(texto, opts) → string HTML
//     opts.interactive (default true)
//     opts.texto        → texto original (para el toggle de checkboxes)
//     opts.onSave(nuevoTexto) → callback al tildar/destildar un checkbox
//   rnToggleCheckLine(el, lineIndex) → invocado desde el onclick del checkbox
//   rnPlano(texto)    → el texto sin las marcas nuevas, para vistas previas
//   El editor (notas-formato.js) reusa de acá las listas y el reconocimiento de bloques.
// ════════════════════════════════════════════════════════════════════════

const _rnRegistry = {};
let _rnCounter = 0;

const _rnEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Listas fijas: ningún atributo sale del texto de la nota.
const RN_COLORES = ['celeste', 'verde', 'ambar', 'rojo', 'violeta', 'gris', 'azul'];
const RN_LETRAS = { lectura: 'Newsreader', cita: 'Instrument Serif' };
const _rnEsLetra = k => Object.prototype.hasOwnProperty.call(RN_LETRAS, k);
const _rnIco = d => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const RN_ICONOS = {
  nota: _rnIco('<circle cx="8" cy="8" r="6" stroke-width="1.5"/><path d="M8 7v4M8 4.8v.1" stroke-width="1.7"/>'),
  idea: _rnIco('<path d="M5.5 10.5a4 4 0 115 0c-.6.5-.8 1-.8 1.5H6.3c0-.5-.2-1-.8-1.5zM6.5 14h3" stroke-width="1.5"/>'),
  alerta: _rnIco('<path d="M8 2.5l6 11H2z" stroke-width="1.5"/><path d="M8 6.5v3.2M8 11.6v.1" stroke-width="1.7"/>'),
  dato: _rnIco('<path d="M3 13V8M8 13V3M13 13V6" stroke-width="2"/>'),
};

// Una marca nueva que cruza a otra (**{ambar:x**}) no se convierte: quedaría HTML mal armado.
function _rnBalanceado(h) {
  const pila = [], re = /<(\/?)([a-z]+)[^>]*>/g;
  let m;
  while ((m = re.exec(h))) { if (!m[1]) pila.push(m[2]); else if (pila.pop() !== m[2]) return false; }
  return !pila.length;
}
// Subrayado, color y letra sobre texto YA escapado; `codigo` marca lo que no se toca.
function _rnMarcas(t, marca, codigo) {
  const guardado = [];
  t = t.replace(codigo, m => `<#${guardado.push(m) - 1}>`);   // «<» no existe en el texto escapado: no se puede falsificar
  let antes;
  do {
    antes = t;
    t = t.replace(/(^|[^_])__([^_]+)__(?!_)/g, (m, p, v) => _rnBalanceado(v) ? p + marca('u', v) : m)   // «______» no es subrayado
      .replace(/\{([a-zñ]+):([^{}]+)\}/g, (m, k, v) => (RN_COLORES.includes(k) || _rnEsLetra(k)) && _rnBalanceado(v) ? marca(k, v) : m);
  } while (t !== antes);
  return t.replace(/<#(\d+)>/g, (m, n) => guardado[n]);
}
function _rnMarcaVista(k, v) {
  if (k === 'u') return `<u>${v}</u>`;
  const c = _rnEsLetra(k) ? 'rn-f' : 'rn-c';
  return `<span class="${c} ${c}-${k}">${v}</span>`;
}

function rnInline(text, marca) {
  let t = _rnEsc(text);
  t = t.replace(/`([^`]+)`/g, '<code class="rn-code">$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return _rnMarcas(t, marca || _rnMarcaVista, /<code class="rn-code">[\s\S]*?<\/code>/g);
}

// ── Reconocimiento de bloques (lo comparten la vista, rnPlano y el editor) ──
const _rnInd = l => /^[ \t]*/.exec(l)[0].length;
const _rnEsFila = t => /^\|.*\|$/.test(t) && (/^\|\s(.*\s)?\|$/.test(t) || t.split('|').length > 3);   // «|x|» no es tabla
const _rnEsDivisoria = t => /^\|(\s*:?-{3,}:?\s*\|)+$/.test(t);   // estilo markdown, solo como segundo renglón
const _rnCallout = t => /^!(nota|idea|alerta|dato)\s+(.*)$/.exec(t);

function _rnTabla(lines, i, hasta) {
  const filas = [];
  let j = i;
  for (; j < hasta; j++) {
    const t = lines[j].trim();
    if (j === i + 1 && filas.length && _rnEsDivisoria(t)) continue;
    if (!_rnEsFila(t)) break;
    filas.push(t.slice(1, -1).split('|').map(c => c.trim()));
  }
  return filas.length ? { filas, fin: j } : null;
}
// Necesita cierre y exactamente un «+++», con la misma sangría que la apertura; si no, es texto.
function _rnColumnas(lines, i, hasta) {
  if (lines[i].trim() !== '::: columnas') return null;
  const ind = _rnInd(lines[i]);
  let sep = -1;
  for (let j = i + 1; j < hasta; j++) {
    if (_rnInd(lines[j]) !== ind) continue;
    const t = lines[j].trim();
    if (t === '::: columnas') return null;
    if (t === '+++') { if (sep >= 0) return null; sep = j; }
    else if (t === ':::') return sep < 0 ? null : { sep, fin: j };
  }
  return null;
}
// Dentro de un desplegable, «>> Título» es otro desplegable solo si le sigue algo con más sangría.
function _rnFinSub(lines, i, hasta) {
  let j = i + 1;
  while (j < hasta && _rnInd(lines[j]) > _rnInd(lines[i])) j++;
  return j;
}

function _rnToggle(titulo, cuerpo) {
  return `<details class="rn-toggle"><summary class="rn-toggle-summary">${rnInline(titulo)}</summary><div class="rn-toggle-body">${cuerpo}</div></details>`;
}
// Tabla, cuadro o columnas que empiecen en la línea i → { html, fin } (fin = línea siguiente), o null.
function _rnBloqueNuevo(lines, i, hasta, interactive, rnId) {
  const t = lines[i].trim();
  const c = _rnColumnas(lines, i, hasta);
  if (c) {
    const col = (a, b) => `<div class="rn-col">${_rnParse(lines, interactive, rnId, a, b)}</div>`;
    return { html: `<div class="rn-cols">${col(i + 1, c.sep)}${col(c.sep + 1, c.fin)}</div>`, fin: c.fin + 1 };
  }
  const tb = _rnTabla(lines, i, hasta);
  if (tb) {
    const filas = tb.filas.map((f, k) => `<tr>${f.map(x => k ? `<td>${rnInline(x)}</td>` : `<th>${rnInline(x)}</th>`).join('')}</tr>`).join('');
    return { html: `<div class="rn-tw"><table class="rn-table"><tbody>${filas}</tbody></table></div>`, fin: tb.fin };
  }
  const m = _rnCallout(t);
  if (m) return { html: `<div class="rn-callout rn-callout-${m[1]}" role="note" aria-label="${m[1]}"><span class="rn-co-ic" aria-hidden="true">${RN_ICONOS[m[1]]}</span><div class="rn-co-b">${rnInline(m[2])}</div></div>`, fin: i + 1 };
  return null;
}
// Cuerpo de un desplegable: líneas como texto (igual que siempre) y, entre ellas, los bloques nuevos.
function _rnCuerpo(lines, desde, hasta, quita, interactive, rnId) {
  let out = '', texto = [];
  const soltar = () => { out += texto.join('<br>'); texto = []; };
  for (let i = desde; i < hasta;) {
    const m = /^>>\s?(.*)$/.exec(lines[i].trim());
    const sub = m ? _rnFinSub(lines, i, hasta) : 0;   // sin contenido también es desplegable: nunca se ve el «>>»
    let b = null;
    if (sub) b = { html: _rnToggle(m[1], _rnCuerpo(lines, i + 1, sub, _rnInd(lines[i]) + 1, interactive, rnId)), fin: sub };
    else b = _rnBloqueNuevo(lines, i, hasta, interactive, rnId);
    if (b) { soltar(); out += b.html; i = b.fin; }
    else texto.push(rnInline(lines[i++].slice(quita)));
  }
  soltar();
  return out;
}

function _rnParse(lines, interactive, rnId, desde = 0, hasta = lines.length) {
  const out = [];
  let listType = null;   // 'ul' | 'ol' | 'todo'
  let listBuf = [];
  let quoteBuf = [];

  const flushList = () => {
    if (!listType) return;
    const cls = listType === 'todo' ? 'rn-todo-list' : listType === 'ol' ? 'rn-numbered-list' : 'rn-bullet-list';
    const tag = listType === 'ol' ? 'ol' : 'ul';
    out.push(`<${tag} class="rn-list ${cls}">${listBuf.join('')}</${tag}>`);
    listBuf = []; listType = null;
  };
  const flushQuote = () => {
    if (!quoteBuf.length) return;
    out.push(`<blockquote class="rn-quote">${quoteBuf.join('<br>')}</blockquote>`);
    quoteBuf = [];
  };

  let i = desde;
  while (i < hasta) {
    const line = lines[i];
    const trimmed = line.trim();
    let m;

    // Toggle / bloque desplegable: ">> Título" + líneas indentadas
    if ((m = /^>>\s?(.*)$/.exec(trimmed))) {
      flushList(); flushQuote();
      let j = i + 1;
      while (j < hasta && /^[ \t]+\S/.test(lines[j])) j++;
      out.push(_rnToggle(m[1], _rnCuerpo(lines, i + 1, j, 1, interactive, rnId)));
      i = j;
      continue;
    }

    const nuevo = _rnBloqueNuevo(lines, i, hasta, interactive, rnId);
    if (nuevo) { flushList(); flushQuote(); out.push(nuevo.html); i = nuevo.fin; continue; }

    if (trimmed === '') { flushList(); flushQuote(); i++; continue; }

    if (/^-{3,}$/.test(trimmed)) { flushList(); flushQuote(); out.push('<hr class="rn-divider">'); i++; continue; }

    if ((m = /^(#{1,3})\s+(.*)$/.exec(trimmed))) {
      flushList(); flushQuote();
      const lvl = m[1].length;
      out.push(`<h${lvl} class="rn-h${lvl}">${rnInline(m[2])}</h${lvl}>`);
      i++; continue;
    }

    if ((m = /^\[( |x|X)?\]\s+(.*)$/.exec(trimmed))) {
      flushQuote();
      if (listType !== 'todo') { flushList(); listType = 'todo'; }
      const checked = /x/i.test(m[1] || '');
      const check = (interactive && rnId)
        ? `<input type="checkbox" class="rn-todo-check" ${checked ? 'checked' : ''} onclick="rnToggleCheckLine(this, ${i})">`
        : `<span class="rn-todo-check-static${checked ? ' checked' : ''}"></span>`;
      listBuf.push(`<li class="rn-todo-item${checked ? ' rn-todo-done' : ''}"><span class="rn-todo-text">${rnInline(m[2])}</span>${check}</li>`);
      i++; continue;
    }

    if ((m = /^[-*]\s+(.*)$/.exec(trimmed))) {
      flushQuote();
      if (listType !== 'ul') { flushList(); listType = 'ul'; }
      listBuf.push(`<li class="rn-bullet-item">${rnInline(m[1])}</li>`);
      i++; continue;
    }

    if ((m = /^\d+\.\s+(.*)$/.exec(trimmed))) {
      flushQuote();
      if (listType !== 'ol') { flushList(); listType = 'ol'; }
      listBuf.push(`<li class="rn-numbered-item">${rnInline(m[1])}</li>`);
      i++; continue;
    }

    if ((m = /^>\s?(.*)$/.exec(trimmed))) {
      flushList();
      quoteBuf.push(rnInline(m[1]));
      i++; continue;
    }

    flushList(); flushQuote();
    out.push(`<p class="rn-p">${rnInline(trimmed)}</p>`);
    i++;
  }
  flushList(); flushQuote();
  return out.join('');
}

/**
 * Renderiza texto plano estilo Notion.
 * @param {string} texto
 * @param {{interactive?: boolean, texto?: string, onSave?: (nuevo:string)=>void, actual?: ()=>string, redibujar?: ()=>void}} [opts]
 *   actual: el texto del registro en S AHORA (puede haber llegado otro desde que se dibujó).
 * @returns {string} HTML
 */
function rnRender(texto, opts) {
  opts = opts || {};
  const interactive = opts.interactive !== false;
  const rawTexto = opts.texto != null ? opts.texto : texto;
  const lines = String(texto == null ? '' : texto).split('\n');

  let rnId = null;
  if (interactive && typeof opts.onSave === 'function') {
    rnId = 'rn' + (_rnCounter++);
    _rnRegistry[rnId] = { texto: rawTexto, onSave: opts.onSave, actual: opts.actual, redibujar: opts.redibujar };
  }

  const inner = _rnParse(lines, interactive, rnId);
  if (inner.includes('class="rn-f rn-f-')) rnCargarLetras();   // las comillas del texto van escapadas: solo lo dice una marca
  return `<div class="rn-content"${rnId ? ` data-rn-id="${rnId}"` : ''}>${inner}</div>`;
}

/**
 * Invocado desde el onclick de un checkbox generado por rnRender.
 * Invierte [ ]/[x] sobre el texto ACTUAL del registro y llama a onSave. Si la línea tocada no se puede ubicar
 * con certeza (cambió o se borró en el otro equipo) no escribe nada.
 */
function rnToggleCheckLine(el, lineIndex) {
  const container = el.closest && el.closest('[data-rn-id]');
  if (!container) return;
  const entry = _rnRegistry[container.dataset.rnId];
  if (!entry) return;
  const dibujadas = entry.texto.split('\n');
  const line = dibujadas[lineIndex];
  if (line == null) return;
  const m = /^(\s*)\[( |x|X)?\](.*)$/.exec(line);
  if (!m) return;
  const actual = entry.actual ? entry.actual() : entry.texto;   // sync-textos: nunca el texto del momento del dibujo
  const lines = actual == null ? [] : actual.split('\n');
  let i = lineIndex;
  if (actual !== entry.texto) {   // cambió desde que se dibujó: el índice ya no alcanza, aunque ahí haya una línea igual
    const unaSola = l => l.indexOf(line) === l.lastIndexOf(line);
    i = unaSola(dibujadas) && unaSola(lines) ? lines.indexOf(line) : -1;
  }
  if (i < 0) {
    if (typeof showToast === 'function') showToast('Esa línea cambió en el otro equipo. No tildé nada.');
    if (entry.redibujar) entry.redibujar();
    return;
  }
  const cambio = actual !== entry.texto;
  lines[i] = dibujadas[lineIndex] = `${m[1]}[${/x/i.test(m[2] || '') ? '' : 'x'}]${m[3]}`;
  entry.texto = dibujadas.join('\n');   // los índices siguen siendo los de lo que está en pantalla
  entry.onSave(lines.join('\n'));
  if (cambio && entry.redibujar) entry.redibujar();
}

// Las dos letras extra se piden recién cuando una nota las usa.
function rnCargarLetras() {
  if (document.getElementById('rn-letras')) return;
  const l = document.createElement('link');
  l.id = 'rn-letras'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&family=Instrument+Serif:ital@0;1&display=swap';
  document.head.appendChild(l);
}

// Texto para vistas previas y resúmenes: saca SOLO las marcas nuevas (lo demás se ve como siempre).
function rnPlano(texto) {
  const lines = String(texto == null ? '' : texto).split('\n'), fuera = new Set(), out = [];
  const limpio = s => _rnMarcas(_rnEsc(s), (k, v) => v, /`[^`]+`/g)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  for (let i = 0; i < lines.length; i++) {
    const c = _rnColumnas(lines, i, lines.length);
    if (c) fuera.add(i).add(c.sep).add(c.fin);
  }
  for (let i = 0; i < lines.length; i++) {
    if (fuera.has(i)) continue;
    const tb = _rnTabla(lines, i, lines.length);
    if (tb) { tb.filas.forEach(f => out.push(limpio(f.filter(Boolean).join(' · ')))); i = tb.fin - 1; continue; }
    const m = _rnCallout(lines[i].trim());
    out.push(limpio(m ? m[2] : lines[i]));
  }
  return out.join('\n');
}

// ── Guardar un formulario sin pisar lo que llegó del otro equipo (sync-textos) ──  La marca RN_OTRA_VERSION está en app.js.
const _rnVal = v => v == null || (Array.isArray(v) && !v.length) ? ''
  : Array.isArray(v) ? JSON.stringify(v.map(String).sort())
  : typeof v === 'object' ? JSON.stringify(v) : String(v).replace(/\r\n/g, '\n').trim();

// Copia del registro tal como lo muestra el formulario. Si se vuelve a dibujar y ya no está, queda la anterior.
function rnBase(previa, actual, id) {
  if (actual) return JSON.parse(JSON.stringify(actual));
  return previa && previa.id === id ? previa : null;
}

// base = como se abrió · mio = campos del formulario · actual = el registro de S ahora (nada si se borró).
// defecto = lo que el formulario muestra cuando el registro no trae ese campo (no cuenta como cambio mío).
// Campo por campo: lo que no toqué queda como está; un texto largo cambiado en los dos lados conserva ambos.
function rnCombinar(base, mio, actual, largos, defecto) {
  if (!actual) return Object.assign({}, base, mio);   // se borró allá: vuelve con el mismo id y su categoría
  const out = Object.assign({}, actual);
  let choque = false;
  Object.keys(mio).forEach(k => {
    const tenia = _rnVal(base && base[k]), antes = tenia || _rnVal(defecto && defecto[k]), yo = _rnVal(mio[k]), otro = _rnVal(actual[k]);
    if (yo === antes) { if (!tenia && !otro && yo) out[k] = mio[k]; return; }
    if (!(largos || []).includes(k) || otro === antes || otro === yo) { out[k] = mio[k]; return; }
    choque = true;
    if (yo) out[k] = otro ? `${mio[k]}\n\n${RN_OTRA_VERSION}\n${actual[k]}` : mio[k];
  });
  if (choque && typeof showToast === 'function') showToast('Ese texto también cambió en el otro equipo: quedaron las dos versiones', 6000);
  return out;
}

// Guarda el formulario en su lista. Devuelve null si es un alta nueva (la arma quien llama).
function rnGuardarEn(lista, id, base, mio, largos, defecto) {
  const i = lista.findIndex(x => x.id === id), b = base && base.id === id ? base : null;
  if (i < 0 && !b) return null;
  const reg = rnCombinar(b, mio, lista[i], largos, defecto);
  if (i >= 0) lista[i] = reg; else lista.push(reg);
  return reg;
}
