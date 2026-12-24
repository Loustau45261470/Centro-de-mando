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
//   cualquier otra línea → párrafo
//
// API pública:
//   rnRender(texto, opts) → string HTML
//     opts.interactive (default true)
//     opts.texto        → texto original (para el toggle de checkboxes)
//     opts.onSave(nuevoTexto) → callback al tildar/destildar un checkbox
//   rnToggleCheckLine(el, lineIndex) → invocado desde el onclick del checkbox
// ════════════════════════════════════════════════════════════════════════

const _rnRegistry = {};
let _rnCounter = 0;

const _rnEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function rnInline(text) {
  let t = _rnEsc(text);
  t = t.replace(/`([^`]+)`/g, '<code class="rn-code">$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return t;
}

function _rnParse(lines, interactive, rnId) {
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

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    let m;

    // Toggle / bloque desplegable: ">> Título" + líneas indentadas
    if ((m = /^>>\s?(.*)$/.exec(trimmed))) {
      flushList(); flushQuote();
      const body = [];
      let j = i + 1;
      while (j < lines.length && /^[ \t]+\S/.test(lines[j])) { body.push(lines[j].replace(/^[ \t]/, '')); j++; }
      out.push(`<details class="rn-toggle"><summary class="rn-toggle-summary">${rnInline(m[1])}</summary><div class="rn-toggle-body">${body.map(b => rnInline(b)).join('<br>')}</div></details>`);
      i = j;
      continue;
    }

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

// ── Guardar un formulario sin pisar lo que llegó del otro equipo (sync-textos) ──
const RN_OTRA_VERSION = '— Versión del otro equipo —';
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
