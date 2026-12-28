'use strict';
// ════════════════════════════════════════════════════════════════════════
// SECCIONES-FAB — wiring del speed-dial por sección del Centro de Mando.
// Conocimiento: cerebro 🧠 → abanico [ Notas, Proyectos ].
// Proyectos se abre reubicando su árbol ya renderizado dentro de un overlay
// inmersivo (no reescribe la lógica existente; al cerrar lo devuelve).
// ════════════════════════════════════════════════════════════════════════

const _SF_ICONS = {
  brain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 3.2A2.8 2.8 0 0 0 6.7 6a2.7 2.7 0 0 0-1.9 4.6A2.8 2.8 0 0 0 6 15.6a2.8 2.8 0 0 0 3.5 2.4z"/><path d="M14.5 3.2A2.8 2.8 0 0 1 17.3 6a2.7 2.7 0 0 1 1.9 4.6 2.8 2.8 0 0 1-1.2 5 2.8 2.8 0 0 1-3.5 2.4z"/><path d="M9.5 3.2v15.2M14.5 3.2v15.2M9.5 8.5H7M17 8.5h-2.5M9.5 12.5H7.5M16.5 12.5h-2"/></svg>`,
  notas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.5" width="13" height="17" rx="2.3"/><path d="M8.5 3.5v17"/><path d="M11 8.5h4M11 12h4"/></svg>`,
  proy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h3.4a2 2 0 0 1 1.4.6L11 7h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 11h18"/></svg>`,
  // Íconos principales por sección (coherentes con la nav)
  vida: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.58-7 8-7s8 3 8 7"/></svg>`,
  salud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  finanzas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`,
  ia: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 5V2.5M15 5V2.5M9 21.5V19M15 21.5V19M5 9H2.5M5 15H2.5M21.5 9H19M21.5 15H19"/></svg>`,
  // Íconos de items del abanico
  principios: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/></svg>`,
  gym: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11M17.5 6.5v11M4 9v6M20 9v6M6.5 12h11"/></svg>`,
  wellness: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 6-7 10-7 10z"/><path d="M12 12v-2"/></svg>`,
  pastilla: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="8.4" width="18.4" height="7.2" rx="3.6" transform="rotate(-45 12 12)"/><path d="m9.5 9.5 5 5"/></svg>`,
  goals: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l-1 11.5a1 1 0 0 1-1 .9H8a1 1 0 0 1-1-.9z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>`,
  budget: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8 7h8"/><path d="M8 11h2M11 11h2M14 11h2M8 14.5h2M11 14.5h2M14 14.5v3"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/></svg>`,
  tenencias: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="2.3"/><path d="M7.5 9h9M7.5 13h6M7.5 17h4"/></svg>`,
  fichero: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="2.4"/><path d="M4 8h16M4 16h16"/><circle cx="12" cy="12" r="1.8"/></svg>`,
  timer: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 13V9M12 5V3M9.5 3h5"/></svg>`,
  grad: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2 9l10 5 10-5z"/><path d="M6 11v5c0 1.1 2.7 2.5 6 2.5s6-1.4 6-2.5v-5"/></svg>`,
  mapaIdeas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="12" cy="18" r="2.6"/><path d="M8.2 7.4 10.4 16M15.8 7.4 13.6 16M8.6 6h6.8"/></svg>`,
  libros: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5C10.5 5.3 8.2 4.8 4.5 5v12.5c3.7-.2 6 .3 7.5 1.5 1.5-1.2 3.8-1.7 7.5-1.5V5c-3.7-.2-6 .3-7.5 1.5z"/><path d="M12 6.5V19"/></svg>`,
  negocios: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7.5" width="17" height="12" rx="2.3"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5"/><path d="M3.5 12.5h17"/></svg>`,
};

// ── Presupuesto: un solo overlay con tres pestañas (Presupuestos · Fondos · Historial) ──
// Reemplaza a los dos overlays anteriores (Presupuesto e Historial). Mismo patrón de pestañas que Tarjetas
// (.plov-tabs). El armazón se arma UNA vez al arrancar y reubica de forma permanente, dentro de su pestaña,
// las tarjetas que antes vivían en la pantalla: #budget-card, #fondos-card y la lista de movimientos
// (#activityColHdr/#activityList/#activityEmpty). Los render* siguen pintando por id. Los filtros del historial
// se limpian al cerrar el overlay.
const _SF_BD_TABS = ['presupuestos', 'fondos', 'historial'];
function _sfPopulateHistCatFilter() {
  const sel = document.getElementById('txnHistCatFilter');
  if (!sel || typeof TXN_CATEGORIES === 'undefined') return;
  const opts = Object.entries(TXN_CATEGORIES).map(([key, c]) => `<option value="${key}">${c.icon} ${c.label}</option>`).join('');
  sel.innerHTML = `<option value="">Todas las categorías</option>${opts}`;
  sel.value = typeof txnHistCatFilter !== 'undefined' ? txnHistCatFilter : '';
  const sortSel = document.getElementById('txnHistSortSel');
  if (sortSel && typeof txnHistSort !== 'undefined') sortSel.value = txnHistSort;
  const verdictSel = document.getElementById('txnHistVerdictSel');
  if (verdictSel && typeof txnHistVerdictFilter !== 'undefined') verdictSel.value = txnHistVerdictFilter;
}
function _sfBdTab(t) {
  const ov = document.getElementById('ov-budget');
  if (!ov) return;
  if (!_SF_BD_TABS.includes(t)) t = 'presupuestos';
  ov.querySelectorAll('.plov-tab').forEach(b => {
    const on = b.dataset.t === t;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  ov.querySelector('.plov-tabs').dataset.on = t;
  _SF_BD_TABS.forEach(k => { const p = ov.querySelector('#bd-pane-' + k); if (p) p.hidden = k !== t; });
  if (t === 'historial' && typeof renderActivity === 'function') renderActivity();
}
// Subpestañas (estilo Presupuesto) sobre bloques ya dibujados: solo los reparte, no los toca por dentro. Elección solo en memoria.
const _cmSub = {};
function cmSubSel(id, k) { _cmSub[id] = k; }
function cmSubtabs(id, grupos, clasePane) {
  const g = grupos.map(x => [x[0], x[1], x[2], x[3].filter(Boolean)]).filter(x => x[3].length);
  if (g.length < 2) return;
  if (!g.some(x => x[0] === _cmSub[id])) _cmSub[id] = g[0][0];
  const barra = document.createElement('div');
  barra.className = 'bsub cm-subs'; barra.style.setProperty('--n', g.length); barra.setAttribute('role', 'tablist');
  g[0][3][0].before(barra);
  let antes = barra;
  g.forEach(([k, label, color, nodos]) => {
    const b = document.createElement('button'), p = document.createElement('div');
    b.type = 'button'; b.className = 'bsub-b'; b.dataset.sub = k; b.setAttribute('role', 'tab'); b.style.cssText = '--ac:' + color + ';--w:100%';
    b.innerHTML = label + '<i></i>';
    p.className = 'bsub-pane' + (clasePane ? ' ' + clasePane : ''); p.dataset.sub = k; p.setAttribute('role', 'tabpanel');
    antes.after(p); antes = p; p.append(...nodos); barra.append(b);
    b.addEventListener('click', () => { _cmSub[id] = k; poner(); });
  });
  const paneles = []; for (let p = barra.nextElementSibling; p && paneles.length < g.length; p = p.nextElementSibling) paneles.push(p);
  function poner() {
    barra.querySelectorAll('.bsub-b').forEach(b => { const on = b.dataset.sub === _cmSub[id]; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    paneles.forEach(p => { p.hidden = p.dataset.sub !== _cmSub[id]; });
  }
  poner();
}

// Grupo plegable de una lista larga. Lo que se abre o cierra a mano se recuerda mientras la app está abierta.
// Se anota en el click (no en "toggle", que también salta al dibujarlo abierto) y el click llega antes del cambio.
const _cmAbiertos = new Map();
function cmGrupoAbrir(k) { _cmAbiertos.set(k, true); }   // lo recién guardado queda a la vista
function cmGrupoTocar(el) { _cmAbiertos.set(el.dataset.k, !el.open); }
function cmGrupo(k, titulo, detalle, peso, abierto, cuerpo) {
  const e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const on = _cmAbiertos.has(k) ? _cmAbiertos.get(k) : abierto;
  return '<details class="grp" data-k="' + e(k) + '"' + (on ? ' open' : '') + '><summary class="grp-hd" onclick="cmGrupoTocar(this.parentNode)"><span>' + e(titulo) + '</span><small>' + e(detalle)
    + '</small><i style="--w:' + Math.round(peso * 100) + '%"></i></summary>' + cuerpo + '</details>';
}

// Historial en dos subpestañas (mismo estilo que las de Presupuesto). Solo en memoria.
function _sfHistSub(k) {
  const ov = document.getElementById('ov-budget');
  if (!ov) return;
  ov.querySelectorAll('#histSubs .bsub-b').forEach(b => { const on = b.dataset.sub === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  ['movimientos', 'acumulado'].forEach(x => { ov.querySelector('#hist-pane-' + x).hidden = x !== k; });
  // el acumulado no se dibuja mientras está oculto (no tiene medidas): se dibuja al mostrarlo
  if (k === 'acumulado' && typeof renderGastoAcumulado === 'function') renderGastoAcumulado();
}
function _sfBdOnClose() {
  if (typeof txnHistCatFilter === 'undefined') return;
  txnHistCatFilter = ''; txnHistSort = 'date'; txnHistVerdictFilter = ''; txnHistCardFilter = '';
  _sfPopulateHistCatFilter();
  if (typeof renderActivity === 'function') renderActivity();
}
function _sfEnsureBudget() {
  if (typeof CMOverlay === 'undefined') return null;
  const { overlay, body } = CMOverlay.build({ id: 'ov-budget', accent: '#22C55E', onClose: _sfBdOnClose });
  if (!overlay._sfBuilt) {
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Presupuesto');
    body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Finanzas · Presupuesto</div><div class="cm-ov-title">Presupuesto</div></div>
      <div class="plov-tabs" data-on="presupuestos" role="tablist" aria-label="Secciones de Presupuesto">
        <button class="plov-tab on" id="bd-tab-presupuestos" data-t="presupuestos" role="tab" aria-selected="true" aria-controls="bd-pane-presupuestos">Presupuestos</button>
        <button class="plov-tab" id="bd-tab-fondos" data-t="fondos" role="tab" aria-selected="false" aria-controls="bd-pane-fondos">Fondos</button>
        <button class="plov-tab" id="bd-tab-historial" data-t="historial" role="tab" aria-selected="false" aria-controls="bd-pane-historial">Historial</button>
        <span class="plov-tab-ink"></span>
      </div>
      <div class="plov-pane cm-ov-host" id="bd-pane-presupuestos" role="tabpanel" aria-labelledby="bd-tab-presupuestos"></div>
      <div class="plov-pane cm-ov-host" id="bd-pane-fondos" role="tabpanel" aria-labelledby="bd-tab-fondos" hidden></div>
      <div class="plov-pane" id="bd-pane-historial" role="tabpanel" aria-labelledby="bd-tab-historial" hidden>
        <div class="bsub bsub-2" id="histSubs" role="tablist" aria-label="Partes del historial">
          <button type="button" class="bsub-b on" style="--ac:#22C55E;--w:100%" id="hist-tab-movimientos" data-sub="movimientos" role="tab" aria-selected="true" aria-controls="hist-pane-movimientos">Movimientos<i></i></button>
          <button type="button" class="bsub-b" style="--ac:#3DE8FF;--w:100%" id="hist-tab-acumulado" data-sub="acumulado" role="tab" aria-selected="false" aria-controls="hist-pane-acumulado">Acumulado<i></i></button>
        </div>
        <div class="bsub-pane" id="hist-pane-acumulado" data-sub="acumulado" role="tabpanel" aria-labelledby="hist-tab-acumulado" hidden>
        <div class="gacc-card" id="gacc-card">
          <div class="gacc-head"><span class="gacc-title">Acumulado de gastos</span><span class="gacc-total" id="gaccTotal"></span></div>
          <div class="gacc-chips" id="gaccChips" role="group" aria-label="Período del acumulado"></div>
          <div id="gaccBody">
            <div class="gacc-charts">
              <div class="gacc-donut"><canvas id="gaccDonut" role="img" aria-label="Gasto acumulado por categoría"></canvas></div>
              <div class="gacc-bars"><canvas id="gaccBars" role="img" aria-label="Gasto acumulado por mes"></canvas></div>
            </div>
            <div class="gacc-table-wrap"><table class="gacc-table" id="gaccTable"></table></div>
          </div>
          <div class="gacc-empty" id="gaccEmpty" hidden>Sin gastos en este período.</div>
          <details class="gacc-sincat" id="gaccSinCat" hidden></details>
          <div class="gacc-note">Solo gastos en ARS · incluye el mes en curso · sin programados pendientes.</div>
        </div>
        </div>
        <div class="bsub-pane" id="hist-pane-movimientos" data-sub="movimientos" role="tabpanel" aria-labelledby="hist-tab-movimientos">
        <div class="txn-hist-filters">
          <div class="txn-month-filter" id="txnHistMonthFilter"></div>
          <select class="txn-hist-cat-filter" id="txnHistCatFilter" aria-label="Filtrar por categoría" onchange="setTxnHistCat(this.value)"></select>
          <select class="txn-hist-cat-filter" id="txnHistSortSel" aria-label="Ordenar movimientos" onchange="setTxnHistSort(this.value)">
            <option value="date">Por fecha</option>
            <option value="amount">Monto: mayor a menor</option>
          </select>
          <select class="txn-hist-cat-filter" id="txnHistVerdictSel" aria-label="Filtrar por veredicto del gasto" onchange="setTxnHistVerdict(this.value)">
            <option value="">Todos los gastos</option>
            <option value="good">👍 Valen la pena</option>
            <option value="bad">👎 Recortables</option>
            <option value="none">Sin clasificar</option>
          </select>
          <select class="txn-hist-cat-filter" id="txnHistCardSel" aria-label="Filtrar por tarjeta" onchange="setTxnHistCard(this.value)" style="display:none"></select>
          <span class="txn-hist-bad-total" id="txnHistBadTotal" style="display:none"></span>
        </div>
        <div class="cm-ov-host" id="ov-historial-host"></div>
        </div>
      </div>`;
    body.querySelectorAll('.plov-tab').forEach(b => b.addEventListener('click', () => _sfBdTab(b.dataset.t)));
    body.querySelectorAll('#histSubs .bsub-b').forEach(b => b.addEventListener('click', () => _sfHistSub(b.dataset.sub)));
    overlay._sfBuilt = true;
    _sfPopulateHistCatFilter();
    // Reubicación permanente de las piezas (viven por id; los render* no necesitan saber dónde están).
    const into = (pane, ids) => ids.forEach(id => { const el = document.getElementById(id); if (el && pane) pane.appendChild(el); });
    into(body.querySelector('#bd-pane-presupuestos'), ['budget-card']);
    const trendOv = document.createElement('div');   // no es .card a propósito: el panel solo tiene a #budget-card como tarjeta
    trendOv.id = 'bsum-trend-ov'; trendOv.className = 'bsum-trend-ov';
    body.querySelector('#bd-pane-presupuestos').appendChild(trendOv);
    if (typeof renderBudgetTrend === 'function') renderBudgetTrend();
    into(body.querySelector('#bd-pane-fondos'), ['fondos-card']);
    into(body.querySelector('#ov-historial-host'), ['activityColHdr', 'activityList', 'activityEmpty']);
    if (typeof renderActivity === 'function') renderActivity();
  }
  return overlay;
}
function _sfOpenBudget(tab) {
  const overlay = _sfEnsureBudget();
  if (!overlay) return;
  if (tab === 'historial') _sfHistSub('movimientos');   // entrar al historial desde afuera: siempre en Movimientos
  _sfBdTab(_SF_BD_TABS.includes(tab) ? tab : 'presupuestos');
  CMOverlay.open(overlay);
}
window.openBudgetOverlay = _sfOpenBudget;
window.openHistorialOverlay = () => _sfOpenBudget('historial');

// ── Tarjetas: overlay con Compras, Calendario y Tarjetas ──
// Mismo patrón que Cartera (pestañas .plov-tabs). El armazón se crea una sola vez; finanzas.js
// (renderCardsOverlay) pinta cada pestaña cada vez que cambia el estado. Cerrado queda `inert`
// (sin foco ni lectura) y al cerrar el foco vuelve a lo que lo abrió.
const _SF_TJ_TABS = ['compras', 'calendario', 'tarjetas'];
let _sfTjOpener = null;
function _sfTjTab(t) {
  const ov = document.getElementById('ov-tarjetas');
  if (!ov) return;
  ov.querySelectorAll('.plov-tab').forEach(b => {
    const on = b.dataset.t === t;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  ov.querySelector('.plov-tabs').dataset.on = t;
  _SF_TJ_TABS.forEach(k => { const p = ov.querySelector('#tj-pane-' + k); if (p) p.hidden = k !== t; });
}
function _sfTjOnClose(ov) {
  ov.inert = true;
  const o = _sfTjOpener; _sfTjOpener = null;
  if (o && o.isConnected && typeof o.focus === 'function') o.focus();
}
function _sfEnsureTarjetas() {
  if (typeof CMOverlay === 'undefined') return null;
  const { overlay, body } = CMOverlay.build({ id: 'ov-tarjetas', accent: '#22C55E', onClose: _sfTjOnClose });
  if (!overlay._sfBuilt) {
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Tarjetas');
    overlay.inert = true;
    body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Finanzas · Tarjetas</div><div class="cm-ov-title">Tarjetas</div></div>
      <div class="plov-tabs" data-on="compras" role="tablist" aria-label="Secciones de Tarjetas">
        <button class="plov-tab on" id="tj-tab-compras" data-t="compras" role="tab" aria-selected="true" aria-controls="tj-pane-compras">Compras</button>
        <button class="plov-tab" id="tj-tab-calendario" data-t="calendario" role="tab" aria-selected="false" aria-controls="tj-pane-calendario">Calendario</button>
        <button class="plov-tab" id="tj-tab-tarjetas" data-t="tarjetas" role="tab" aria-selected="false" aria-controls="tj-pane-tarjetas">Tarjetas</button>
        <span class="plov-tab-ink"></span>
      </div>
      <div class="plov-pane" id="tj-pane-compras" role="tabpanel" aria-labelledby="tj-tab-compras"></div>
      <div class="plov-pane" id="tj-pane-calendario" role="tabpanel" aria-labelledby="tj-tab-calendario" hidden></div>
      <div class="plov-pane" id="tj-pane-tarjetas" role="tabpanel" aria-labelledby="tj-tab-tarjetas" hidden></div>`;
    body.querySelectorAll('.plov-tab').forEach(b => b.addEventListener('click', () => _sfTjTab(b.dataset.t)));
    // Foco atrapado: Tab y Shift+Tab dan la vuelta dentro del overlay.
    overlay.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const f = [...overlay.querySelectorAll('button, summary, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter(el => !el.disabled && !el.closest('[hidden]') && el.getClientRects().length);
      if (!f.length) return;
      const a = document.activeElement;
      if (!overlay.contains(a) || (e.shiftKey && a === f[0])) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    overlay._sfBuilt = true;
  }
  return overlay;
}
function _sfOpenTarjetas(tab) {
  const overlay = _sfEnsureTarjetas();
  if (!overlay) return;
  if (typeof renderCardsOverlay === 'function') renderCardsOverlay();
  _sfTjTab(_SF_TJ_TABS.includes(tab) ? tab : 'compras');
  if (!overlay.classList.contains('show')) _sfTjOpener = document.activeElement;
  overlay.inert = false;
  CMOverlay.open(overlay);
  const on = overlay.querySelector('.plov-tab.on');
  if (on) on.focus();
}
window.openTarjetasOverlay = _sfOpenTarjetas;

// ── Sesión de estudio: overlay con tres pestañas (Pomodoro + estadísticas · Preparación de finales · Historial) ──
// Mismo patrón de pestañas que Tarjetas (.plov-tabs). La pestaña activa se recuerda por dispositivo.
const _SF_SE_TABS = ['pomodoro', 'finales', 'historial'];
const _SF_SE_KEY = 'cdm_sesion_estudio_tab';
function _sfSeTab(t, persist) {
  const ov = document.getElementById('ov-sesion-estudio');
  if (!ov) return;
  if (!_SF_SE_TABS.includes(t)) t = 'pomodoro';
  ov.querySelectorAll('.plov-tab').forEach(b => {
    const on = b.dataset.t === t;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  ov.querySelector('.plov-tabs').dataset.on = t;
  _SF_SE_TABS.forEach(k => { const p = ov.querySelector('#se-pane-' + k); if (p) p.hidden = k !== t; });
  if (persist) { try { localStorage.setItem(_SF_SE_KEY, t); } catch (e) {} }
  // Repinta lo que depende del resto (plan de estudio, horas, gráfico) al volver a mostrarlo.
  if (t === 'finales' && window.Finales && Finales.renderPrep) Finales.renderPrep();
  else if (t === 'pomodoro' && window.Pomodoro) Pomodoro.onShow();
}
function _sfEnsureSesionEstudio() {
  if (typeof CMOverlay === 'undefined') return null;
  const { overlay, body } = CMOverlay.build({
    id: 'ov-sesion-estudio', accent: '#6B8EFF',
    onClose: () => { if (window.Pomodoro) Pomodoro.pauseOnHide(); },
  });
  if (!overlay._sfBuilt) {
    body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Conocimiento · Sesión de estudio</div><div class="cm-ov-title">Sesión de estudio</div></div>
      <div class="plov-tabs" data-on="pomodoro" role="tablist" aria-label="Secciones de Sesión de estudio">
        <button class="plov-tab on" id="se-tab-pomodoro" data-t="pomodoro" role="tab" aria-selected="true" aria-controls="se-pane-pomodoro">Pomodoro</button>
        <button class="plov-tab" id="se-tab-finales" data-t="finales" role="tab" aria-selected="false" aria-controls="se-pane-finales">Preparación de finales</button>
        <button class="plov-tab" id="se-tab-historial" data-t="historial" role="tab" aria-selected="false" aria-controls="se-pane-historial">Historial</button>
        <span class="plov-tab-ink"></span>
      </div>
      <div class="plov-pane" id="se-pane-pomodoro" role="tabpanel" aria-labelledby="se-tab-pomodoro">
        <div class="card" style="margin-bottom:12px"><div class="card-title">⏱ Pomodoro</div><div id="ov-pomodoro"></div></div>
        <div class="card"><div class="card-title">📊 Estadísticas de estudio</div><div id="ov-pomo-stats"></div></div>
      </div>
      <div class="plov-pane" id="se-pane-finales" role="tabpanel" aria-labelledby="se-tab-finales" hidden>
        <div class="card"><div class="card-title">🎓 Preparación de finales</div><div id="ov-prep-finales"></div></div>
      </div>
      <div class="plov-pane" id="se-pane-historial" role="tabpanel" aria-labelledby="se-tab-historial" hidden>
        <div class="card"><div class="card-title">🗂 Historial de estudio<span id="pomo-hist-tot"></span></div><div id="ov-pomo-hist"></div></div>
      </div>`;
    body.querySelectorAll('.plov-tab').forEach(b => b.addEventListener('click', () => _sfSeTab(b.dataset.t, true)));
    overlay._sfBuilt = true;
    if (window.Pomodoro) {
      Pomodoro.mount(document.getElementById('ov-pomodoro'));
      Pomodoro.mountStats(document.getElementById('ov-pomo-stats'));
      Pomodoro.mountHistory(document.getElementById('ov-pomo-hist'));
    }
    if (window.Finales && Finales.renderPrep) Finales.renderPrep();
    let t = 'pomodoro';
    try { t = localStorage.getItem(_SF_SE_KEY) || 'pomodoro'; } catch (e) {}
    _sfSeTab(t, false);
  }
  return overlay;
}
function _sfOpenSesionEstudio() {
  const overlay = _sfEnsureSesionEstudio();
  if (overlay) { CMOverlay.open(overlay); if (window.Pomodoro) Pomodoro.onShow(); }
}
window.openSesionEstudioOverlay = _sfOpenSesionEstudio;

// ── Bienestar: overlay con historial día/semana/mes de sueño y métricas ──
function _sfEnsureBienestarHist() {
  if (typeof CMOverlay === 'undefined') return null;
  const { overlay, body } = CMOverlay.build({
    id: 'ov-bienestar-hist', accent: '#7C8EE8',
    onClose: () => { if (_wbHistChart) { _wbHistChart.destroy(); _wbHistChart = null; } },
  });
  if (!overlay._sfBuilt) {
    body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Salud · Bienestar</div><div class="cm-ov-title">Historial de bienestar</div></div>
      <div class="cm-ov-host" id="ov-bienestar-hist-host"></div>`;
    overlay._sfBuilt = true;
    if (typeof mountBienestarHistory === 'function') mountBienestarHistory(document.getElementById('ov-bienestar-hist-host'));
  }
  return overlay;
}
function _sfOpenBienestarHist() {
  const overlay = _sfEnsureBienestarHist();
  if (overlay) { CMOverlay.open(overlay); if (typeof renderBienestarHistory === 'function') renderBienestarHistory(); }
}
window.openBienestarHistOverlay = _sfOpenBienestarHist;

// ── Montaje ───────────────────────────────────────────────────────────────
function _sfMount() {
  if (typeof CMSpeedDial === 'undefined') return;
  const tabConoc = document.getElementById('tab-conocimiento');

  // Openers de overlays inmersivos por reubicación del contenido existente.
  const R = (CMOverlay && CMOverlay.relocate) ? CMOverlay.relocate : () => () => {};
  const openRem = tab => R({ id: 'ov-rem-' + tab, accent: '#7DD3FC', eyebrow: 'VENCIMIENTOS', title: 'Vencimientos', sourceId: 'reminders-wrap-' + tab });
  // Panel de Vencimientos: se abre desde la tarjeta de cada sección (patrón .cc-card-link); ya no hay entrada en el abanico.
  window.openRemindersOverlay = tab => openRem(tab)();
  const mapaIdeasItem = { icon: _SF_ICONS.mapaIdeas, label: 'Mapa de ideas', accent: '#8B5CF6', onClick: () => { if (window.MapaIdeasUI) MapaIdeasUI.open(); } };

  CMSpeedDial.create({
    id: 'sd-conocimiento',
    accent: '#6B8EFF',
    ariaLabel: 'Acciones de Conocimiento',
    mainIcon: _SF_ICONS.brain,
    items: [
      { icon: _SF_ICONS.notas, label: 'Notas', accent: '#6B8EFF', onClick: () => { if (typeof notasOpen === 'function') notasOpen(); } },
      { icon: _SF_ICONS.libros, label: 'Libros', accent: '#6B8EFF', onClick: () => { if (window.Libros) Libros.open(); } },
      { icon: _SF_ICONS.timer, label: 'Sesión de estudio', accent: '#6B8EFF', onClick: _sfOpenSesionEstudio },
      { icon: _SF_ICONS.grad, label: 'Plan de materias', accent: '#6B8EFF', onClick: () => { if (window.Finales) Finales.open(); } },
      { icon: _SF_ICONS.grad, label: 'Plan de carrera', accent: '#3B82F6', onClick: () => { if (window.Correlativas) Correlativas.open(); } },
      { icon: _SF_ICONS.proy, label: 'Proyectos', accent: '#38BDF8', onClick: () => { if (window.ProyectosOverlay) ProyectosOverlay.open('conocimiento'); } },
      mapaIdeasItem,
    ],
    observeEl: tabConoc,
    visibleWhen: () => !!(tabConoc && tabConoc.classList.contains('active')),
  });

  const openGym = R({ id: 'ov-gym', accent: '#F43F5E', eyebrow: 'Salud · Entrenamiento', title: 'Entrenamiento', sourceId: 'rutinas-wrap' });
  window.openGymOverlay = openGym;
  const openDieta = R({ id: 'ov-dieta', accent: '#10E07C', eyebrow: 'Salud · Dieta', title: 'Dieta', sourceId: 'dieta-card' });
  window.openDietaOverlay = openDieta;
  const verSupl = R({ id: 'ov-supl', accent: '#F43F5E', eyebrow: 'Salud · Suplementos', title: 'Suplementos', sourceId: 'sp-reg-card' });
  const openSupl = () => { if (window.Suplementos) Suplementos.alAbrir(); verSupl(); };
  window.openSuplementosOverlay = openSupl;
  // Objetivos de adquisición: se abre desde la tarjeta Top 5 de Finanzas (patrón .cc-card-link); ya no hay entrada en el abanico.
  const openGoals = R({ id: 'ov-goals', accent: '#F5A623', eyebrow: 'Finanzas · Adquisición', title: 'Objetivos de adquisición', sourceId: 'wishlist-card' });
  window.openAdquisicionOverlay = openGoals;
  const openBudget = () => _sfOpenBudget('presupuestos');
  // Historial de objetivos financieros: se abre desde el botón de la card, no del abanico.
  window.openFinObjHistorial = R({ id: 'ov-finobj', accent: '#22C55E', eyebrow: 'Finanzas · Objetivos', title: 'Historial de objetivos', sourceId: 'finobj-hist-card' });
  // Historial de Seguimiento de Avance (Conocimiento): se abre desde el botón de la card.
  window.openLawMsHistorial = R({ id: 'ov-lawms', accent: '#3B82F6', eyebrow: 'Conocimiento · Carrera', title: 'Seguimiento de avance', sourceId: 'lawms-hist-card' });
  const proyItem = tab => ({ icon: _SF_ICONS.proy, label: 'Proyectos', accent: '#38BDF8', onClick: () => { if (window.ProyectosOverlay) ProyectosOverlay.open(tab); } });

  const sections = [
    { tab: 'vida', accent: '#00D4FF', icon: _SF_ICONS.vida, name: 'Vida', items: [
      proyItem('vida'),
      { icon: _SF_ICONS.fichero, label: 'Fichero', accent: '#5EEAD4', onClick: () => { if (typeof ficheroOpen === 'function') ficheroOpen(); } },
      { icon: _SF_ICONS.principios, label: 'Principios', accent: '#6B8EFF', onClick: () => { if (window.Principios) Principios.abrir(); } },
      { icon: _SF_ICONS.history, label: 'Revisiones', accent: '#38BDF8', onClick: () => { if (window.ReportesVista) ReportesVista.abrir(); } },
    ] },
    { tab: 'salud', accent: '#F43F5E', icon: _SF_ICONS.salud, name: 'Salud', items: [
      proyItem('salud'),
      { icon: _SF_ICONS.gym, label: 'Entrenamiento', accent: '#F43F5E', onClick: openGym },
      { icon: _SF_ICONS.wellness, label: 'Dieta', accent: '#10E07C', onClick: openDieta },
      { icon: _SF_ICONS.pastilla, label: 'Suplementos', accent: '#F43F5E', onClick: openSupl },
      { icon: _SF_ICONS.history, label: 'Historial de bienestar', accent: '#7C8EE8', onClick: _sfOpenBienestarHist },
      { icon: _SF_ICONS.notas, label: 'Notas', accent: '#10E07C', onClick: () => { if (typeof saludNotasOpen === 'function') saludNotasOpen(); } },
    ] },
    { tab: 'finanzas', accent: '#22C55E', icon: _SF_ICONS.finanzas, name: 'Finanzas', items: [
      { icon: _SF_ICONS.budget, label: 'Presupuesto', accent: '#22C55E', onClick: openBudget },
      { icon: _SF_ICONS.tenencias, label: 'Cartera', accent: '#22C55E', onClick: () => { if (window.CarteraOverlay) CarteraOverlay.open(); } },
      { icon: _SF_ICONS.negocios, label: 'Negocios', accent: '#22C55E', onClick: () => { if (window.Negocios) Negocios.open(); } },
    ] },
    { tab: 'ia', accent: '#C4D0E4', icon: _SF_ICONS.ia, name: 'IA', items: [proyItem('ia'), mapaIdeasItem] },
  ];
  sections.forEach(s => {
    const el = document.getElementById('tab-' + s.tab);
    CMSpeedDial.create({
      id: 'sd-' + s.tab, accent: s.accent, ariaLabel: 'Acciones de ' + s.name, mainIcon: s.icon,
      items: s.items,
      observeEl: el,
      visibleWhen: () => !!(el && el.classList.contains('active')),
    });
  });

  // Arma el overlay de Presupuesto (Presupuestos · Fondos · Historial) y le reubica sus tarjetas desde el arranque.
  _sfEnsureBudget();
  // Arma el armazón del overlay de Tarjetas (queda cerrado hasta que se abre).
  _sfEnsureTarjetas();
  // Arma el overlay de Sesión de estudio (Pomodoro + historial) desde el arranque.
  _sfEnsureSesionEstudio();
  // Arma el overlay de Historial de bienestar desde el arranque.
  _sfEnsureBienestarHist();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _sfMount);
else _sfMount();
