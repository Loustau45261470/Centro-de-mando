// ════════════════════════════════════════════════════════
// FINANCE TAB
// ════════════════════════════════════════════════════════
// Patrimonio (etapa 7). Una sola definición: calcNetWorth() = calcBalanceReal(); todo lo que lee el patrimonio llama a calcNetWorth.
//   Cash disponible = cuentas de categorías marcadas "cuenta como cash" (de fábrica: efectivo, banco y deudas a favor). Sin tarjetas ni inversiones.
//   Balance real    = Cash − Crédito usado + Inversiones (invest) + cuentas de otra categoría (other, las no-cash y cualquier tipo no reconocido).
// Se suma el saldo de cada cuenta tal cual, sin distinguir moneda (por ahora solo importan los pesos).

// ── Categorías de cuentas (S.accountTypes: [{ id, label, icon, color, cash }]) ──
// Las 5 de fábrica conservan sus claves (la lógica de negocio depende de ellas: 'prestamo' = cuentas "A cobrar", 'invest' = cartera,
// 'other' = destino seguro al borrar). Esas tres no se pueden borrar ni cambiar su regla de cash. S.accountTypes vacío = las de fábrica.
const _ACCT_BUILTIN = [
  { id: 'bank',     label: 'Cuentas',   icon: '🏦', color: '#6BE3A4', cash: true },
  { id: 'cash',     label: 'Efectivo',  icon: '💵', color: '#5EC8E5', cash: true },
  { id: 'invest',   label: 'Inversión', icon: '📈', color: '#7C8EE8', cash: false },
  { id: 'prestamo', label: 'Préstamo',  icon: '🤝', color: '#F2C063', cash: true },
  { id: 'other',    label: 'Otros',     icon: '💼', color: '#FF6B6B', cash: false },
];
const _ACCT_PROTECTED = ['invest', 'prestamo', 'other'];
function acctTypes() {
  const cur = (Array.isArray(S.accountTypes) ? S.accountTypes : []).filter(t => t && t.id);
  const out = cur.length ? cur.slice() : _ACCT_BUILTIN.map(t => ({ ...t }));
  _ACCT_BUILTIN.filter(b => _ACCT_PROTECTED.includes(b.id) && !out.some(t => t.id === b.id)).forEach(b => out.push({ ...b }));
  return out;
}
function acctType(id) { return acctTypes().find(t => t.id === id) || null; }
// Categoría real de una cuenta: su type si existe; si no (se borró en otro dispositivo) cae en 'other'.
function acctTypeId(a) { return a && acctType(a.type) ? a.type : 'other'; }
function acctTypeLabel(id) { const t = acctType(id); return t ? t.label : 'Otros'; }
function acctIsCash(a) { const t = a && acctType(a.type); return !!(t && t.cash); }
// Cuenta de deuda ya cobrada (saldo 0): no se muestra en ninguna lista, pero no se borra ni se toca (reaparece sola si el saldo cambia).
function acctVisible(a) { return !(a && a.type === 'prestamo' && Math.abs(+a.balance || 0) < 0.005); }
function visibleAccounts() { return (S.accounts || []).filter(acctVisible); }
function acctTypeOptionsHtml(selected) {
  const ts = acctTypes();
  const list = selected && !ts.some(t => t.id === selected) ? ts.concat([{ id: selected, label: 'Otros', icon: '💼' }]) : ts;
  return list.map(t => `<option value="${escHtml(t.id)}"${t.id === selected ? ' selected' : ''}>${escHtml(t.icon || '')} ${escHtml(t.label)}</option>`).join('');
}
function fillAccountTypeSelects() {
  ['accType', 'editAccType'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = acctTypeOptionsHtml(el.value || 'bank');
  });
}
function _nwParts() {
  const sum = (f) => (S.accounts || []).filter(f).reduce((s, a) => s + (+a.balance || 0), 0);
  const cash = sum(a => acctIsCash(a));
  const invest = sum(a => a.type === 'invest' && !acctIsCash(a));
  const other = sum(a => !acctIsCash(a) && a.type !== 'invest');
  return { cash, invest, other, credit: calcCreditUsed() };
}
function calcCash() { return Math.round(_nwParts().cash * 100) / 100; }
function calcCreditUsed() {
  return Math.round((Array.isArray(S.cards) ? S.cards : []).reduce((s, c) => s + cardUsed(c), 0) * 100) / 100;
}
function calcBalanceReal() {
  const p = _nwParts();
  return Math.round((p.cash - p.credit + p.invest + p.other) * 100) / 100;
}
function calcNetWorth() { return calcBalanceReal(); }

// Patrimonio ← Cartera: las cuentas "Acciones", "Bonos" y "Efectivo IOL" (pesos y dólares) toman el total real de la cartera (tenencias.js totalesPorGrupo).
// Se vinculan por `acc.fuente` ('cartera:acciones' | 'cartera:bonos'); la primera vez se buscan por nombre y queda grabado,
// así renombrar la cuenta no rompe nada. `acc.carteraGen` evita que un dato más viejo pise a uno más nuevo.
// Devuelve false si no pudo evaluar (estado sin cargar / dato inválido), true si evaluó (haya escrito o no).
// Ojo: registrarVentaCartera mueve saldo entre cuentas al vender; el próximo sync deja de nuevo el saldo en el valor real de la cartera
// (si el destino de la venta es la cuenta Efectivo IOL, ese saldo lo reescribe el sync con el saldo real de IOL: no hay doble conteo).
let _avisoCtaUsd = false;
function syncCuentasDesdeCartera(totales, generado, opts) {
  if (!_estadoCargado || !totales || !Array.isArray(S.accounts)) return false;
  const gen = Date.parse(generado);
  if (!isFinite(gen)) return false;
  const norm = x => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const manual = !!(opts && opts.manual);
  let cambioSaldo = false, cambioVinculo = false;
  // Efectivo de IOL: cuenta propia en pesos (se crea si no existe y hay saldo > 0) y en dólares (solo si el usuario ya tiene una cuenta USD con ese nombre: el patrimonio no convierte monedas). Si el Worker no lo trajo
  // (totales.efectivoARS/USD null o ausente) esas cuentas no se tocan: nunca se ponen en 0 por falta de dato.
  const VINCULOS = [
    { k: 'acciones', fuente: 'cartera:acciones', nombres: ['acciones'], cur: 'ARS' },
    { k: 'bonos', fuente: 'cartera:bonos', nombres: ['bonos'], cur: 'ARS' },
    { k: 'efectivoARS', fuente: 'cartera:efectivo', nombres: ['efectivo iol', 'iol efectivo', 'efectivo en iol'], cur: 'ARS', crear: { name: 'Efectivo IOL', icon: '💵' } },
    { k: 'efectivoUSD', fuente: 'cartera:efectivo-usd', nombres: ['efectivo iol usd', 'efectivo iol dolares'], cur: 'USD', crear: { name: 'Efectivo IOL USD', icon: '💵', auto: false } }
  ];
  VINCULOS.forEach(({ k, fuente, nombres, cur, crear }) => {
    if (crear && (totales[k] == null || !isFinite(+totales[k]))) return;
    let acc = S.accounts.find(a => a.fuente === fuente);
    if (!acc) {
      acc = S.accounts.find(a => !a.fuente && nombres.includes(norm(a.name)));
      if (!acc) {
        if (!crear || crear.auto === false || !(+totales[k] > 0)) return;   // la de dólares no se crea sola: el patrimonio suma saldos sin convertir moneda
        // iol-cuenta-id-fijo: el id sale de la fuente; si dos equipos la crean antes de sincronizar, al combinar queda una sola.
        acc = { id: fuente.replace(':', '-'), name: crear.name, type: 'invest', balance: 0, currency: cur, icon: crear.icon, fuente };
        S.accounts.push(acc); cambioVinculo = true;
      } else { acc.fuente = fuente; cambioVinculo = true; }
    }
    if ((acc.currency || 'ARS') !== cur) {
      if (!_avisoCtaUsd) { _avisoCtaUsd = true; showToast('La cuenta «' + acc.name + '» no está en ' + (cur === 'ARS' ? 'pesos' : 'dólares') + ': no se actualiza sola desde Cartera.', 5000); }
      return;
    }
    const prev = Date.parse(acc.carteraGen);
    if (isFinite(prev) && gen < prev) return;
    const nuevo = Math.round(totales[k] * 100) / 100;
    if (!isFinite(nuevo)) return;
    if (Math.round((+acc.balance || 0) * 100) !== Math.round(nuevo * 100)) {
      acc.balance = nuevo; acc.carteraGen = generado; cambioSaldo = true;
    }
  });
  if (cambioSaldo) snapshotNW();
  if (cambioSaldo || cambioVinculo) {
    saveState();
    const t = document.getElementById('tab-finanzas');
    if (cambioSaldo && t && t.classList.contains('active')) renderFinanzasTab();
    if (cambioSaldo && manual) showToast('Patrimonio actualizado: Acciones, Bonos y Efectivo');
  }
  return true;
}

function snapshotNW() {
  const today = getActiveDate();
  const val = calcNetWorth();
  const existing = S.nwHistory.find(h=>h.date===today);
  // c:1 = método nuevo (el patrimonio descuenta el crédito usado). Los puntos viejos no llevan la marca.
  if (existing) { existing.value = val; existing.c = 1; }
  else S.nwHistory.push({ date:today, value:val, c:1 });
  S.nwHistory.sort((a,b)=>a.date.localeCompare(b.date));

  // Snapshot por cuenta (S.accountHistory): sin reconstrucción retroactiva, arranca
  // a registrarse desde la primera vez que se llame snapshotNW() con esta feature activa.
  if (!Array.isArray(S.accountHistory)) S.accountHistory = [];
  S.accounts.forEach(a => {
    const existingAcc = S.accountHistory.find(h=>h.date===today && h.accountId===a.id);
    if (existingAcc) existingAcc.balance = a.balance;
    else S.accountHistory.push({ date:today, accountId:a.id, balance:a.balance });
  });
  S.accountHistory.sort((a,b)=>a.date.localeCompare(b.date));
  // Sin poda (snapshotnw-sin-poda-400): antes se borraban los puntos de más de 400 días, lo que incumplía la regla de ver siempre
  // 2 años + el actual. El archivo por año (anual.js) los saca del documento principal sin sacarlos de la vista.
}

// opts.diferir (solo al entrar a la sección, switchTab): las piezas que hoy no se muestran (viven en un overlay cerrado: Presupuesto,
// Historial, Fondos) se dibujan cuando aparecen (IntersectionObserver), no en el mismo cuadro del cambio de sección.
// Cualquier otro llamado (guardar un gasto, sync…) dibuja todo en el acto, como siempre.
const _finDiferidas = new Map();   // contenedor → función de render pendiente
const _finIO = ('IntersectionObserver' in window) ? new IntersectionObserver(ents => {
  for (const e of ents) {
    if (!e.isIntersecting || !_finDiferidas.has(e.target)) continue;
    const fn = _finDiferidas.get(e.target);
    _finDiferidas.delete(e.target); _finIO.unobserve(e.target);
    if (typeof _tabRastrearTarde === 'function') _tabRastrearTarde('finanzas', fn); else fn();   // suma lo que lee a la firma de la sección
  }
}, { rootMargin: '300px 0px' }) : null;
function _finParte(id, fn, diferir) {
  const el = document.getElementById(id);
  if (_finDiferidas.has(el)) { _finDiferidas.delete(el); _finIO.unobserve(el); }
  if (!diferir || !_finIO || !el) return fn();
  // Solo lo que no se muestra (overlay cerrado): lo que está en la pestaña, aunque quede bajo el pliegue, se dibuja ahora porque
  // su alto entra en la alineación de columnas (alinear-columnas.js) y diferirlo descuadraba Actividad/Presupuesto.
  if (el.getClientRects().length) return fn();
  _finDiferidas.set(el, fn); _finIO.observe(el);
}
function renderFinanzasTab(opts) {
  const dif = !!(opts && opts.diferir);
  ensureTxnCategories();
  cardsCatchUp();   // gastos y pagos de tarjeta que ya tocan (idempotente)
  pfCatchUp();   // antes de renderActivity: las acreditaciones de meses cerrados son transacciones
  fillTxnCategorySelect('txnCategory', document.getElementById('txnCategory')?.value);
  renderTabHeader('finanzasHeaderMeta');
  renderCierreMes();   // L4: «✦ Cierre de <mes>», solo del 1 al 7
  renderAccounts();
  _finParte('creditBody', renderCredit, dif);
  // renderDebtFlow();  // Deuda sacada de la pantalla (index.html ya no tiene #debt-flow-card); la función y los datos siguen. Vuelve en una futura sección de estadísticas.
  renderMonthFlow();
  _finParte('wishList', renderWishlist, dif);
  _finParte('wishTop5Body', renderWishTop5, dif);
  _finParte('fundsList', renderPurchaseFunds, dif);
  renderActivity();   // no se difiere: además de la lista (overlay) pinta lo visible de la tarjeta Actividad (resumen, gráfico, botón)
  renderFinObjectives();
  _finParte('budgetBody', renderBudget, dif);
  _finParte('budgetSummaryBody', renderBudgetSummary, dif);
  if (nwPieInst) updateNWCharts();
  if (window.CMCascada) CMCascada.render();   // J9: cascada del patrimonio (finanzas-cascada.js)
}

// Cifras enormes: el total reduce su tipografía hasta entrar al lado de la dona (nunca desborda la card).
function _fitNwTotal() {
  const el = document.getElementById('nwTotal');
  if (!el) return;
  el.style.fontSize = '';
  if (!el.clientWidth) return;   // pestaña oculta: no hay medida
  let fs = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth + 1 && fs > 16) { fs -= 2; el.style.fontSize = fs + 'px'; }
}
window.addEventListener('resize', _fitNwTotal);

function renderAccounts() {
  const coverAccs = new Set(_coverItems().map(c => c.cover.accountId));   // cuentas "A cobrar · <nombre>"
  const nw = calcNetWorth();
  cmDescifrar(document.getElementById('nwTotal'), fmtMoney(nw, 'USD'));
  cmDescifrar(document.getElementById('nwCash'), fmtMoney(calcCash(), 'USD'));
  _fitNwTotal();
  document.getElementById('nw1pct').textContent = `1% = ${fmtMoney(nw*0.01,'USD')}`;
  const list = document.getElementById('accountList');
  const shown = visibleAccounts();
  fillAccountTypeSelects();
  list.innerHTML = shown.length ? shown.map(a=>`
    <div class="account-row">
      <div class="account-icon">${a.icon||'🏦'}</div>
      <div class="account-info">
        <div class="account-name">${escHtml(a.name)}</div>
        <div class="account-type">${escHtml(acctTypeLabel(a.type))}</div>
        ${coverAccs.has(a.id) ? `<button class="btn btn-sm btn-cover acc-cobro" onclick="openCoverCollect('${escHtml(a.id)}')">Registrar cobro</button>${_coverUndoLastBtn(a.id)}` : ''}
      </div>
      <div class="account-bal pos">${fmtMoney(a.balance,a.currency)}</div>
      <button class="icon-btn" onclick="openEditAccount('${a.id}')"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
      <button class="icon-btn" onclick="deleteAccount('${a.id}')"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg></button>
    </div>`).join('') : '<p class="empty-state">Sin cuentas registradas</p>';
  if (nwPieInst) updateNWCharts();
}

// Único formateador de montos de la app: es-AR (punto de miles, coma decimal). Sin decimales salvo que se pidan (dec).
// El símbolo no cambia: USD (la moneda por defecto de las cuentas) = "$", ARS = "ARS ", EUR = "€".
function fmtMoney(val, cur, dec) {
  if (cur==='BTC') return `₿${fmtNum(val, 6)}`;
  const n = Number(val) || 0, d = dec || 0, s = fmtNum(Math.abs(n), d);
  const sym = ({ USD: '$', EUR: '€' })[cur || 'USD'] ?? (cur + ' ');
  return (n < 0 && Math.round(-n * 10 ** d) > 0 ? '-' : '') + sym + s;
}

function addAccount() {
  const name=document.getElementById('accName').value.trim();
  if (montoMalo(['accBalance'])) return;
  const balance=montoOpc('accBalance');
  if (!name) { showToast('Escribe el nombre de la cuenta'); return; }
  S.accounts.push({
    id:uid(), name, type:document.getElementById('accType').value,
    balance, currency:document.getElementById('accCurrency').value,
    icon:document.getElementById('accIcon').value||'🏦'
  });
  snapshotNW();
  // [SUPABASE] await supabase.from('accounts').insert({ name, type, balance, currency, user_id });
  saveState(); renderFinanzasTab(); closeModal('modal-add-account');
  document.getElementById('accName').value='';document.getElementById('accBalance').value='';
  showToast('Cuenta agregada');
}

// ── Mover plata: pasa un monto de una cuenta a otra. No es ingreso ni gasto (no toca S.transactions). ──
function openMoveMoney() {
  const opt = a => `<option value="${a.id}">${a.icon||'🏦'} ${escHtml(a.name)} · ${fmtMoney(a.balance,a.currency)}</option>`;
  const blank = '<option value="">— Elegí una cuenta —</option>';
  // Origen: una deuda cobrada (saldo 0) no tiene qué dar. Destino: se muestran todas, porque prestar de nuevo es mover plata a esa cuenta.
  document.getElementById('moveFrom').innerHTML = blank + visibleAccounts().map(opt).join('');
  document.getElementById('moveTo').innerHTML = blank + S.accounts.map(opt).join('');
  document.getElementById('moveAmount').value = '';
  document.getElementById('moveNote').value = '';
  updateMoveWarn();
  openModal('modal-move-money');
}

// Aviso en vivo: si el monto deja el origen en negativo (se permite, pero se avisa).
function updateMoveWarn() {
  const el = document.getElementById('moveWarn');
  const from = S.accounts.find(a => a.id === document.getElementById('moveFrom').value);
  const amount = montoOpc('moveAmount') || 0;
  if (from && amount > 0 && from.balance - amount < 0) {
    el.textContent = `Ojo: "${from.name}" va a quedar en negativo (${fmtMoney(Math.round((from.balance - amount)*100)/100, from.currency)}). Igual se puede mover.`;
    el.style.display = '';
  } else { el.textContent = ''; el.style.display = 'none'; }
}

// Resta `amount` de `from` y lo suma a `to` (objetos de S.accounts) y deja el registro en S.moves.
// No valida ni guarda: lo usan moverPlata() y la venta de activos (registrarVentaCartera).
function _moverCuentas(from, to, amount, note) {
  from.balance = Math.round((from.balance - amount)*100)/100;
  to.balance = Math.round((to.balance + amount)*100)/100;
  if (!Array.isArray(S.moves)) S.moves = [];
  S.moves.push({ id:uid(), date:getActiveDate(), from:from.id, to:to.id, amount, note });
}

function moverPlata() {
  const fromId = document.getElementById('moveFrom').value;
  const toId = document.getElementById('moveTo').value;
  if (montoMalo(['moveAmount'])) return;
  const amount = Math.round(montoOpc('moveAmount')*100)/100;
  const note = document.getElementById('moveNote').value.trim();
  if (!fromId || !toId) { showToast('Elegí las dos cuentas'); return; }
  if (fromId === toId) { showToast('La cuenta de origen y la de destino no pueden ser la misma'); return; }
  if (!(amount > 0)) { showToast('El monto tiene que ser mayor a cero'); return; }
  const from = S.accounts.find(a => a.id === fromId);
  const to = S.accounts.find(a => a.id === toId);
  if (!from || !to) { showToast('Esa cuenta ya no existe'); return; }
  if (from.currency !== to.currency) { showToast('Las dos cuentas tienen que estar en la misma moneda'); return; }
  _moverCuentas(from, to, amount, note);
  snapshotNW(); saveState(); renderFinanzasTab(); closeModal('modal-move-money');
  if (from.balance < 0) showToast(`Listo. Ojo: "${from.name}" quedó en negativo (${fmtMoney(from.balance, from.currency)})`, 5000);
  else showToast('Plata movida');
}

// ── Cartera: venta de un activo (etapa 9 de specs/finanzas-credito.md) ──
// La cuenta de inversiones es manual y guarda el CAPITAL aportado (no el valor de mercado). Vender mueve el
// COSTO (unidades × costo unitario) de esa cuenta a la de destino, igual que Mover plata, y la ganancia o
// pérdida entra como movimiento de categoría "Inversión" en la cuenta destino: ahí queda costo + resultado = lo vendido.
// Las compras no se cargan: salen de los lotes que ya trae data/cartera/tenencias.json. S.carteraTx es SOLO
// de agregado (un dispositivo desactualizado resucitaría lo borrado vía _rescueLocal); un error se corrige con un movimiento inverso.
const _cent = n => Math.round(n * 100) / 100;
const CARTERA_TOL = 1e-6; // tolerancia de redondeo en unidades

const _carteraNum = v => (v == null || v === '' || isNaN(v)) ? null : Number(v);
const _carteraTs = x => isFinite(+x.ts) ? +x.ts : Date.parse(x.fecha);

// Ventas registradas de un símbolo, en orden cronológico.
function carteraVentasDe(simbolo) {
  return (Array.isArray(S.carteraTx) ? S.carteraTx : [])
    .filter(x => x && x.simbolo === simbolo)
    .sort((a, b) => (_carteraTs(a) - _carteraTs(b)) || String(a.id).localeCompare(String(b.id)));
}

// Escala del precio: el JSON valoriza como cantidad × precio. Los bonos y letras que vienen de IOL en vivo cotizan cada 100
// nominales (valorizado = cantidad × precio / 100); el JSON semanal ya viene por unidad (commit 28df696). Se deduce del propio
// dato (valorizado / (cantidad × precio)) y no del tipo. Sin valorizado, solo CEDEARs/acciones se dan por escala 1.
function carteraEscala(t) {
  const q = _carteraNum(t.cantidad), p = _carteraNum(t.precio), v = _carteraNum(t.valorizado);
  if (q > 0 && p > 0 && v > 0) {
    const r = v / (q * p);
    if (Math.abs(r - 1) < 0.02) return 1;
    if (Math.abs(r - 0.01) < 0.0005) return 0.01;
    return null;
  }
  return ['CEDEARS', 'ACCIONES'].includes(String(t.tipo ?? '').trim().toUpperCase()) ? 1 : null;
}

// Costo unitario = promedio ponderado de los lotes SOLO si los lotes son confiables (todos con cantidad y precio > 0 y
// cuyas cantidades suman la `cantidad` del activo). Si no (un lote sin precio, suma distinta, sin lotes) usa el ppc que informa IOL;
// sin ppc válido devuelve null. origen: 'lotes' | 'ppc'. avisoLotes: había lotes pero no coinciden (el costo sale del ppc).
// fechaCompra = lote válido (cantidad y precio > 0) más antiguo, aunque el costo salga del ppc; 's/d' si no hay ninguno.
function carteraCostoUnit(t) {
  const todos = (Array.isArray(t.lotes) ? t.lotes : []);
  const validos = todos.filter(lo => lo && typeof lo === 'object' && _carteraNum(lo.cantidad) > 0 && _carteraNum(lo.precio) > 0);
  const fechas = validos.map(lo => /^\d{4}-\d{2}-\d{2}/.test(String(lo.fecha)) ? String(lo.fecha).slice(0, 10) : null).filter(Boolean).sort();
  const fechaCompra = fechas[0] || 's/d';
  const cantTotal = _carteraNum(t.cantidad);
  const cantLotes = validos.reduce((s, lo) => s + Number(lo.cantidad), 0);
  const confiables = todos.length > 0 && validos.length === todos.length && cantTotal > 0 && Math.abs(cantLotes - cantTotal) <= 1e-6 * cantTotal;
  if (confiables) {
    const costoUnit = validos.reduce((s, lo) => s + Number(lo.cantidad) * Number(lo.precio), 0) / cantLotes;
    return { costoUnit, fechaCompra, origen: 'lotes', avisoLotes: false };
  }
  const ppc = _carteraNum(t.ppc);
  return ppc > 0 ? { costoUnit: ppc, fechaCompra, origen: 'ppc', avisoLotes: todos.length > 0 } : null;
}

// Unidades que se pueden vender: las del JSON menos las ya vendidas DESPUÉS de que se generó (el JSON se actualiza
// los lunes; hasta entonces todavía las cuenta). Las vendidas antes de `generado` ya no están en `cantidad`.
function carteraDisponibles(t, generado) {
  const cant = _carteraNum(t && t.cantidad);
  if (!(cant > 0)) return 0;
  const g = Date.parse(generado);
  const vendidas = isFinite(g) ? carteraVentasDe(t.simbolo).filter(x => _carteraTs(x) > g).reduce((s, x) => s + (+x.unidades || 0), 0) : 0;
  const d = Math.round((cant - vendidas) * 1e8) / 1e8;
  return d > CARTERA_TOL ? d : 0;
}

// Cuenta de cálculo, sin efectos: valida unidades y precio y devuelve costo, vendido y resultado en centavos.
function carteraCalcVenta({ t, generado, unidades, precio }) {
  const fail = msg => ({ ok: false, msg });
  if (!t || !t.simbolo) return fail('No encuentro ese activo en la cartera');
  const u = Number(unidades), p = Number(precio);
  if (!(isFinite(u) && u > 0)) return fail('Las unidades tienen que ser un número mayor a cero');
  if (!(isFinite(p) && p > 0)) return fail('El precio de venta tiene que ser mayor a cero');
  if (Math.abs(p * 10000 - Math.round(p * 10000)) > 1e-6) return fail('El precio admite hasta 4 decimales');
  const escala = carteraEscala(t);
  if (escala == null) return fail('No puedo confirmar en qué escala viene el precio de este activo (¿cotiza en dólares?). Por ahora solo se registran ventas en pesos');
  const c = carteraCostoUnit(t);
  if (!c) return fail('No hay un costo confiable para este activo: falta su precio de compra, así que no puedo calcular la ganancia');
  const disp = carteraDisponibles(t, generado);
  if (disp <= 0) return fail(`No te quedan unidades de ${t.simbolo} para vender hasta la próxima actualización de la cartera`);
  if (u > disp + CARTERA_TOL) return fail(`Solo tenés ${disp.toLocaleString('es-AR')} unidades disponibles de ${t.simbolo}`);
  const costoTot = _cent(u * c.costoUnit * escala);
  const vendido = _cent(u * p * escala);
  if (!(costoTot > 0 && vendido > 0)) return fail('El monto de la venta es demasiado chico');
  const resultado = _cent(vendido - costoTot);
  return { ok: true, u, p, costoUnit: c.costoUnit, escala, costoTot, vendido, resultado, pct: resultado / costoTot * 100,
           fechaCompra: c.fechaCompra, costoOrigen: c.origen, avisoLotes: c.avisoLotes, disp, cierra: disp - u <= CARTERA_TOL };
}

// Registra la venta: mueve el costo entre cuentas, agrega la ganancia/pérdida a Movimientos (categoría Inversión)
// y deja el registro en S.carteraTx. Devuelve { ok:false, msg } o { ok:true, rec, from, to, ... }.
function registrarVentaCartera({ t, generado, unidades, precio, fromId, toId }) {
  const c = carteraCalcVenta({ t, generado, unidades, precio });
  if (!c.ok) return c;
  const fail = msg => ({ ok: false, msg });
  if (!fromId || !toId) return fail('Elegí las dos cuentas');
  if (fromId === toId) return fail('La cuenta de origen y la de destino no pueden ser la misma');
  const from = S.accounts.find(a => a.id === fromId);
  const to = S.accounts.find(a => a.id === toId);
  if (!from || !to) return fail('Esa cuenta ya no existe');
  if ((from.currency || 'ARS') !== 'ARS' || (to.currency || 'ARS') !== 'ARS') return fail('Las dos cuentas tienen que estar en pesos');
  // Las cuentas vinculadas a IOL (fuente 'cartera:*') las reescribe el sync con el saldo real: tocarlas acá contaría la venta dos veces.
  const delSync = a => /^cartera:/.test(String(a.fuente || ''));
  const sinMover = [from, to].filter(delSync);
  if (!sinMover.length) _moverCuentas(from, to, c.costoTot, 'Venta ' + t.simbolo);
  else {
    if (!delSync(from)) from.balance = _cent(from.balance - c.costoTot);
    if (!delSync(to)) to.balance = _cent(to.balance + c.costoTot);
    if (!Array.isArray(S.moves)) S.moves = [];
    S.moves.push({ id: uid(), date: getActiveDate(), from: from.id, to: to.id, amount: c.costoTot, note: 'Venta ' + t.simbolo });
  }
  if (c.resultado !== 0) {
    ensureTxnCategories();
    if (!S.txnCategories.invest) { // si Tobías la borró, se recrea
      S.txnCategories.invest = { label: 'Inversión', icon: '📈', color: '#16B364', section: 'finanzas' };
      _invalidateCatCache();
    }
    const type = c.resultado > 0 ? 'income' : 'expense';
    const amount = Math.abs(c.resultado);
    if (!delSync(to)) to.balance = _cent(to.balance + (type === 'income' ? amount : -amount));
    S.transactions.unshift({ id: uid(), date: getActiveDate(), name: 'Venta ' + t.simbolo, type, amount, currency: 'ARS', accountId: to.id, category: 'invest' });
  }
  if (!Array.isArray(S.carteraTx)) S.carteraTx = [];
  const rec = { id: uid(), simbolo: t.simbolo, fecha: getActiveDate(), ts: Date.now(), unidades: c.u, precio: c.p,
                costoUnit: Math.round(c.costoUnit * 1e6) / 1e6, costo: c.costoTot, resultado: c.resultado,
                fechaCompra: c.fechaCompra, cierra: c.cierra };
  S.carteraTx.push(rec);
  snapshotNW(); saveState(); renderFinanzasTab();
  // Con una cuenta del sync de por medio, se pide enseguida la cartera fresca para que los saldos queden con lo real de IOL.
  if (sinMover.length && window.Tenencias && Tenencias.refrescarPatrimonio) Tenencias.refrescarPatrimonio();
  return { ...c, ok: true, rec, from, to };
}

// Ciclos de un símbolo: cada ciclo termina en la venta que lo cierra; una venta posterior abre uno nuevo.
function _carteraCiclos(simbolo) {
  const ciclos = [];
  let actual = [];
  for (const r of carteraVentasDe(simbolo)) {
    actual.push(r);
    if (r.cierra) { ciclos.push({ recs: actual, cerrado: true }); actual = []; }
  }
  if (actual.length) ciclos.push({ recs: actual, cerrado: false });
  return ciclos;
}

// Un registro por activo vendido por completo: fecha de compra (la más antigua del ciclo), fecha de venta, resultado y %.
function carteraCiclosCerrados() {
  const simbolos = [...new Set((Array.isArray(S.carteraTx) ? S.carteraTx : []).filter(x => x && x.simbolo).map(x => x.simbolo))];
  const out = [];
  for (const sim of simbolos) {
    for (const c of _carteraCiclos(sim).filter(c => c.cerrado)) {
      const resultado = _cent(c.recs.reduce((s, r) => s + (+r.resultado || 0), 0));
      const base = _cent(c.recs.reduce((s, r) => s + (+r.costo || 0), 0));
      const fechas = c.recs.map(r => r.fechaCompra).filter(f => /^\d{4}-\d{2}-\d{2}$/.test(String(f))).sort();
      out.push({ simbolo: sim, fechaCompra: fechas[0] || 's/d', fechaVenta: c.recs[c.recs.length - 1].fecha,
                 resultado, pct: base > 0 ? resultado / base * 100 : null });
    }
  }
  return out.sort((a, b) => String(b.fechaVenta).localeCompare(String(a.fechaVenta)));
}

// Ventas parciales del ciclo abierto de un activo (las que se muestran bajo su historial de compras).
function carteraVentasAbiertas(simbolo) {
  const c = _carteraCiclos(simbolo).filter(c => !c.cerrado)[0];
  return c ? c.recs : [];
}

function deleteAccount(id) {
  // Una cuenta en uso no se borra: la plata desaparecería del patrimonio y las tarjetas quedarían sin cuenta de pago.
  const acc = (S.accounts || []).find(a => a.id === id);
  if (acc) {
    const falta = [];
    const tarjetas = (S.cards || []).filter(c => c && c.payAccountId === id);
    if (tarjetas.length) falta.push(`es la cuenta de pago de ${tarjetas.map(c => `"${c.name}"`).join(', ')}: elegí otra cuenta en ${tarjetas.length === 1 ? 'esa tarjeta' : 'esas tarjetas'} (Editar tarjeta)`);
    if (Math.round((+acc.balance || 0) * 100) !== 0) falta.push(`todavía tiene ${fmtMoney(acc.balance, acc.currency)}: pasalos a otra cuenta con "Mover plata" (o, si ese saldo está mal, editalo a 0)`);
    const prog = (S.transactions || []).filter(t => t && t.pending && t.accountId === id).length;
    if (prog) falta.push(`tiene ${prog === 1 ? 'un gasto programado' : `${prog} gastos programados`} que salen de ella: cambiales la cuenta o borralos`);
    if (falta.length) { showToast(`No se puede borrar "${acc.name}": ${falta.join('; y ')}.`, 8000); return; }
  }
  if (!confirm('¿Eliminar esta cuenta?')) return;
  S.accounts=S.accounts.filter(a=>a.id!==id);
  S.accountHistory = (S.accountHistory || []).filter(h => h.accountId !== id);
  if (window.CMAnual) CMAnual.borrarGrupo('accountHistory', id);   // también sus saldos de años archivados
  snapshotNW(); saveState(); renderFinanzasTab();
}

// ── Administrar categorías de cuentas (modal #modal-acct-types) ──
// Primera edición: se copian las de fábrica a S.accountTypes (de ahí en más es la lista real); borrar una con cuentas obliga a pasarlas a otra.
function _acctTypesMaterialize() {
  if (!Array.isArray(S.accountTypes) || !S.accountTypes.some(t => t && t.id)) S.accountTypes = [];
  acctTypes().forEach(t => { if (!S.accountTypes.some(x => x && x.id === t.id)) S.accountTypes.push({ ...t }); });
}
function openAcctTypes() {
  resetAcctTypeForm();
  renderAcctTypesList();
  openModal('modal-acct-types');
}
function renderAcctTypesList() {
  const host = document.getElementById('atList');
  if (!host) return;
  const n = id => (S.accounts || []).filter(a => acctTypeId(a) === id).length;
  host.innerHTML = acctTypes().map(t => {
    const c = n(t.id), prot = _ACCT_PROTECTED.includes(t.id);
    return `<div class="at-row" data-at="${escHtml(t.id)}">
      <span class="at-dot" style="background:${escHtml(t.color || '#888')}"></span>
      <span class="at-name">${escHtml(t.icon || '')} ${escHtml(t.label)}</span>
      <span class="at-meta">${t.cash ? 'Cash' : 'No cash'} · ${c} ${c === 1 ? 'cuenta' : 'cuentas'}</span>
      <button class="icon-btn at-edit" onclick="editAcctType('${escHtml(t.id)}')" aria-label="Editar ${escHtml(t.label)}"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
      <button class="icon-btn at-del" ${prot ? 'disabled title="Esta categoría no se puede borrar"' : ''} onclick="deleteAcctType('${escHtml(t.id)}')" aria-label="Borrar ${escHtml(t.label)}"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg></button>
    </div>`;
  }).join('');
}
function resetAcctTypeForm() {
  const g = id => document.getElementById(id);
  g('atId').value = ''; g('atName').value = ''; g('atIcon').value = ''; g('atColor').value = '#7C8EE8';
  g('atCash').checked = false; g('atCash').disabled = false;
  g('atFormTitle').textContent = 'Nueva categoría'; g('atSave').textContent = 'Crear categoría';
  g('atDel').style.display = 'none';
  _atEdit = null;
}
// Categoría de cuenta en la forma que se combina (ver _combinarEdicion). cuenta-tipo-solo-lo-cambiado
const _atForma = (label, icon, color, cash) => ({ label, icon, color, cash });
const _atDeS = t => _atForma(t.label, t.icon || '', t.color || '', !!t.cash);
const _atLeer = () => { const v = x => document.getElementById(x).value; return _atForma(v('atName').trim(), v('atIcon').trim(), v('atColor') || '#7C8EE8', document.getElementById('atCash').checked); };
let _atEdit = null;
function editAcctType(id) {
  const t = acctType(id), g = x => document.getElementById(x);
  if (!t) return;
  g('atDel').style.display = 'none';
  g('atId').value = t.id; g('atName').value = t.label; g('atIcon').value = t.icon || ''; g('atColor').value = /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#7C8EE8';
  g('atCash').checked = !!t.cash; g('atCash').disabled = _ACCT_PROTECTED.includes(t.id);
  g('atFormTitle').textContent = 'Editar categoría'; g('atSave').textContent = 'Guardar cambios';
  _atEdit = { id: t.id, orig: _atDeS(t), base: _atLeer() };
  g('atName').focus();
}
function saveAcctType() {
  const g = x => document.getElementById(x);
  let data = _atLeer();
  if (!data.label) { showToast('Escribí el nombre de la categoría'); return; }
  const id = g('atId').value;
  if (id) {
    const cur = acctType(id);
    if (!cur) { resetAcctTypeForm(); renderAcctTypesList(); showToast('Esa categoría se borró en el otro equipo: no se guardó'); return; }
    if (_atEdit && _atEdit.id === id) data = _combinarEdicion(_atEdit.orig, _atDeS(cur), _atEdit.base, data);   // solo lo cambiado en la ventana
  }
  if (acctTypes().some(t => t.id !== id && t.label.toLowerCase() === data.label.toLowerCase())) { showToast('Ya hay una categoría con ese nombre'); return; }
  _acctTypesMaterialize();
  data = { ...data, icon: data.icon || '🏷️' };
  if (id) {
    const t = S.accountTypes.find(x => x.id === id);
    if (!t) return;
    Object.assign(t, data, _ACCT_PROTECTED.includes(id) ? { cash: !!t.cash } : {});
  } else S.accountTypes.push({ id: 'at_' + uid(), ...data });
  snapshotNW(); saveState(); renderFinanzasTab();
  resetAcctTypeForm(); renderAcctTypesList();
  showToast(id ? 'Categoría actualizada' : 'Categoría creada');
}
function deleteAcctType(id) {
  const t = acctType(id);
  if (!t) return;
  if (_ACCT_PROTECTED.includes(id)) { showToast('Esa categoría no se puede borrar'); return; }
  const mine = (S.accounts || []).filter(a => acctTypeId(a) === id);
  if (!mine.length) {
    if (!confirm(`¿Borrar la categoría "${t.label}"?`)) return;
    _acctTypeRemove(id, null);
    return;
  }
  const g = x => document.getElementById(x);
  g('atDelId').value = id;
  g('atDelText').textContent = `"${t.label}" tiene ${mine.length} ${mine.length === 1 ? 'cuenta' : 'cuentas'}. Elegí a qué categoría pasarlas para poder borrarla.`;
  g('atDelTo').innerHTML = '<option value="">— Elegí una categoría —</option>' + acctTypes().filter(x => x.id !== id).map(x => `<option value="${escHtml(x.id)}">${escHtml(x.icon || '')} ${escHtml(x.label)}</option>`).join('');
  g('atDel').style.display = '';
}
function confirmDeleteAcctType() {
  const id = document.getElementById('atDelId').value, to = document.getElementById('atDelTo').value;
  if (!to || to === id || !acctType(to)) { showToast('Elegí a qué categoría pasar las cuentas'); return; }
  _acctTypeRemove(id, to);
}
function _acctTypeRemove(id, to) {
  _acctTypesMaterialize();
  if (to) (S.accounts || []).forEach(a => { if (a.type === id) a.type = to; });
  S.accountTypes = S.accountTypes.filter(t => t.id !== id);
  snapshotNW(); saveState(); renderFinanzasTab();
  resetAcctTypeForm(); renderAcctTypesList();
  showToast('Categoría borrada');
}

// ── Crédito: tarjetas, compras con tarjeta y pagos de resumen (etapas 4 y 5b) ──
// Usado = saldo inicial + Σ cargos (monto completo) − Σ pagos. Una tarjeta con arranque (resetAt, ver cardArranque) cuenta
// solo los cargos y pagos registrados después. Las cuotas, el reparto del gasto y ese corte los calcula tarjetas-motor.js
// (window.CMTarjetas); acá solo se conecta con el estado y la pantalla.
function cardUsed(card) {
  if (window.CMTarjetas) return CMTarjetas.used(card, S.cardCharges, S.cardPayments);
  const sum = (arr) => (arr || []).filter(x => x && x.cardId === card.id).reduce((s, x) => s + (+x.amount || 0), 0);
  return Math.round(((+card.openingUsed || 0) + sum(S.cardCharges) - sum(S.cardPayments)) * 100) / 100;
}
function cardAvailable(card) { return Math.round(((+card.limit || 0) - cardUsed(card)) * 100) / 100; }
function _creditPesos(n) { return (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('es-AR'); }
function _creditTone(pct) { return pct > 100 ? 'danger' : pct >= 80 ? 'warn' : 'ok'; }

const _CC_MODES = {
  now1: 'Consumo inmediato, 1 pago',
  deferred: 'En cuotas, uso diferido',
  nowInst: 'En cuotas, uso inmediato',
  advance: 'Plata de un tercero con mi tarjeta',
};
const _CC_MODE_HINTS = {
  now1: 'El gasto cuenta en el mes de la compra (o en el que elijas arriba, en Balance) y la plata sale cuando vence el resumen.',
  deferred: 'Lo pagás en cuotas, pero el gasto se reparte parejo en los meses que elijas arriba, en Balance.',
  nowInst: 'Lo pagás en cuotas, pero el gasto completo cuenta en el mes de la compra (o en el que elijas arriba, en Balance).',
  advance: 'Alguien te da plata a cambio de usar tu tarjeta. Entra a una cuenta; no es ingreso ni gasto.',
};
const _CC_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const _ccDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const _ccDM = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const _ccMonthLabel = (mk) => `${_CC_MONTHS[+mk.slice(5, 7) - 1]} ${mk.slice(0, 4)}`;
const _ccRound = (n) => Math.round(n * 100) / 100;
const _ccPesos = (n) => (Number.isInteger(n) ? _creditPesos(n)
  : (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
// Solo cuentas en pesos: el módulo de tarjetas es solo en pesos.
const _ccAccounts = () => (S.accounts || []).filter(a => a.currency === 'ARS');
function _ccAccountOptions(selected, blankLabel) {
  const blank = blankLabel ? `<option value="">${blankLabel}</option>` : '';
  return blank + _ccAccounts().filter(a => acctVisible(a) || a.id === selected).map(a => `<option value="${escHtml(a.id)}"${a.id === selected ? ' selected' : ''}>${a.icon || '🏦'} ${escHtml(a.name)} · ${fmtMoney(a.balance, a.currency)}</option>`).join('');
}
// Monto con 2 decimales como máximo (rechaza 0,001 y 1,005).
const _ccTwoDecimals = (n) => Math.round(n * 100) / 100 === n;

// Gastos y pagos que dependen de la fecha de hoy: se corren al abrir Finanzas y al renderizar Actividad.
// Ambas son idempotentes (ids determinísticos), así dos dispositivos que corran lo mismo no duplican.
function cardsCatchUp() {
  if (!window.CMTarjetas || !Array.isArray(S.transactions) || !Array.isArray(S.accounts)) return;
  // Reparación única: una versión anterior les puso setAt = 04/11/2026 a todos los vencimientos sin fecha, también a los de
  // Mercado Pago, que no se habían modificado ese día; así dejaban de sumarse sus compras. Sin setAt se suman todas, como antes.
  if (!S.ccSetAtRepair1) {
    (Array.isArray(S.cardDues) ? S.cardDues : []).forEach(d => { if (d && d.cardId === 'mvhrtbmwqffs' && d.setAt === '2026-11-04') delete d.setAt; });
    S.ccSetAtRepair1 = true; saveState();
  }
  materializeCardExpenses();
  if (typeof materializeRepartos === 'function') materializeRepartos();   // partes de gastos repartidos (reparto-gastos.js)
  applyCardAutoPayments();
}

// Corre los automáticos de plata sobre `estado` sin guardar, redibujar ni avisar: lo usa la combinación de dos equipos (app.js).
// Devuelve el mismo objeto, ya modificado. S vuelve siempre a lo que era.
function autoRehacer(estado, tambien) {
  const antes = [S, saveState, snapshotNW, showToast];
  try {
    S = estado; saveState = snapshotNW = showToast = () => {};
    applyPendingScheduledExpenses();
    materializeCardExpenses();
    if (typeof materializeRepartos === 'function') materializeRepartos();
    applyCardAutoPayments();
    qobjAutoCerrar();
    pfCatchUp(tambien);
    return S;
  } finally { [S, saveState, snapshotNW, showToast] = antes; }
}

// Arma en `estado` los meses de presupuesto `meses` que falten, con las mismas funciones que usa la app, y da por llegados los de
// hasta `hasta`. Lo usa la combinación para rehacer lo que armó la app sola.
function autoPresupuesto(estado, meses, hasta) {
  const antes = S;
  try {
    S = estado;
    if (!S.budgets) S.budgets = {};
    const orden = [...meses].sort();
    orden.forEach(mk => ensureBudgetMonth(mk));
    if (hasta) _rollBudgets(hasta);
    if (orden.length) _syncSeasonalLines(orden[0]);
    return S;
  } finally { S = antes; }
}

// Todos los gastos de una compra con tarjeta, uno por mes, como los arma la app (sin la marca 👍/👎). La que cubre otra persona no es gasto.
function gastosDeCompra(ch) {
  const sched = ch.cover ? [] : CMTarjetas.expenseSchedule(ch), base = ch.name || 'Compra con tarjeta';
  return sched.map((e, i) => ({
    id: `cc:${ch.id}:${e.month}`, date: e.month === ch.date.slice(0, 7) ? ch.date : `${e.month}-01`,
    name: sched.length > 1 ? `${base} (${i + 1}/${sched.length})` : base,
    type: 'expense', amount: e.amount, currency: 'ARS', accountId: null,
    category: ch.category || '', cardChargeId: ch.id,
  }));
}
// Crea (una por mes de gasto) las transacciones de las compras con tarjeta cuyo mes ya llegó.
// Los meses futuros no se crean hasta que el mes llega. id = cc:<cargo>:<YYYY-MM>: si ya existe, no se toca.
function materializeCardExpenses() {
  if (!window.CMTarjetas || !Array.isArray(S.cardCharges) || !Array.isArray(S.transactions)) return false;
  // Archivo por año sin cargar: el gasto de un año archivado no está en S y se recrearía con los valores por defecto, pisando una
  // edición al volver el archivo. Se espera a que esté completo ('cm-anual-cargado' redibuja). anual-materializar-espera-archivo
  if (window.CMAnual && CMAnual.completo() === false) return false;
  const thisMonth = getActiveDate().slice(0, 7);
  const have = new Set(S.transactions.map(t => t && t.id));
  let made = 0;
  S.cardCharges.forEach(ch => {
    gastosDeCompra(ch).forEach((t, i) => {
      if (t.id.slice(-7) > thisMonth || have.has(t.id)) return;
      S.transactions.unshift(marcarPorCategoria(t, ch, i));
      have.add(t.id); made++;
    });
  });
  if (made) saveState();
  return made > 0;
}

// Paga solo cada vencimiento ya llegado: baja el saldo de la cuenta de pago de la tarjeta.
// No es gasto ni ingreso. id = key = auto:<tarjeta>:<fecha de vencimiento>; la creación del pago y la
// baja de saldo ocurren en el mismo bloque, y si el id ya existe no se hace ninguna de las dos.
// Cada día de vencimiento se paga UNA vez la suma de las cuotas de las compras y de lo ya usado cargado en S.cardDues.
function applyCardAutoPayments() {
  if (!window.CMTarjetas || !Array.isArray(S.cards)) return false;
  const charges = Array.isArray(S.cardCharges) ? S.cardCharges : [];
  const dues = Array.isArray(S.cardDues) ? S.cardDues : [];
  if (!charges.length && !dues.length) return false;
  if (!Array.isArray(S.cardPayments)) S.cardPayments = [];
  const today = getActiveDate();
  const have = new Set();
  S.cardPayments.forEach(p => { if (p) { have.add(p.id); have.add(p.key); } });
  let made = 0;
  S.cards.forEach(card => {
    const acc = card.payAccountId && (S.accounts || []).find(a => a.id === card.payAccountId);
    if (!acc) return;
    // Solo lo que falta: si adelantaste el pago ("Registrar pago de resumen"), no se descuenta dos veces.
    CMTarjetas.pendingDues(card, charges, '1900-01-01', today, dues, S.cardPayments).forEach(d => {
      const key = `auto:${card.id}:${d.dueDate}`;
      if (have.has(key)) return;
      S.cardPayments.push({ id: key, key, cardId: card.id, date: d.dueDate, amount: d.amount, accountId: acc.id, kind: 'auto' });
      acc.balance = _ccRound(acc.balance - d.amount);
      have.add(key); made++;
    });
  });
  if (made) {
    snapshotNW(); saveState();
    showToast(made === 1 ? 'Se pagó un resumen de tarjeta desde tu cuenta' : `Se pagaron ${made} resúmenes de tarjeta desde tus cuentas`, 4000);
  }
  return made > 0;
}

// Lo que applyCardAutoPayments cobraría de vencimientos ANTERIORES a hoy si la tarjeta se pagara desde card.payAccountId
// (mismo cálculo y misma key). saveCard lo usa para preguntar antes de cobrarlos de golpe.
function _ccVencidosACobrar(card) {
  if (!window.CMTarjetas || !card || !card.payAccountId) return [];
  const pays = Array.isArray(S.cardPayments) ? S.cardPayments : [];
  const have = new Set();
  pays.forEach(p => { if (p) { have.add(p.id); have.add(p.key); } });
  const today = getActiveDate();
  return CMTarjetas.pendingDues(card, Array.isArray(S.cardCharges) ? S.cardCharges : [], '1900-01-01', today, Array.isArray(S.cardDues) ? S.cardDues : [], pays)
    .filter(d => d.dueDate < today && !have.has(`auto:${card.id}:${d.dueDate}`));
}

// Barra de cuotas de una compra (solo estética, lee lo que ya existe): una casilla por cuota.
// Pagada (verde) = ya tiene su pago automático (mismo criterio que el "pagada" de "Ver cuotas").
// A pagar (ámbar) = la primera cuota sin pagar y cualquier otra sin pagar que ya vence este mes o antes.
// Por venir (apagada) = el resto.
// Vencimientos pagados, como keys auto:<tarjeta>:<vencimiento>: los que tienen su pago automático y los que ya
// quedaron cubiertos enteros por pagos a mano ("Registrar pago de resumen", adelantos) — mismo cálculo que el
// calendario (pendingDues). Lo usan la barra de Compras y la vista Cuotas (cuotas.js): un solo criterio.
// Un pago automático anulado (se deshizo desde Pagos) no cuenta como pagado. Un resumen pagado solo al que
// después se le cargó una compra tarde queda con algo pendiente: lo pagado se reparte entre lo que ya estaba (la deuda del
// arranque o la cargada a mano, y las compras en el orden en que se cargaron) y la key va por compra: auto:<tarjeta>:<vencimiento>|<compra>.
// Las cuotas de una compra que vencían antes del arranque también van por compra: ya estaban en la foto del arranque.
function _ccCuotasPagadasKeys() {
  const pays = Array.isArray(S.cardPayments) ? S.cardPayments : [];
  const keys = new Set(pays.filter(p => p && !p.anulado).map(p => p.key));
  if (!window.CMTarjetas) return keys;
  const charges = Array.isArray(S.cardCharges) ? S.cardCharges : [];
  const dues = Array.isArray(S.cardDues) ? S.cardDues : [];
  const cents = n => Math.round(n * 100);
  (Array.isArray(S.cards) ? S.cards : []).forEach(card => {
    const pend = new Map(CMTarjetas.pendingDues(card, charges, '1900-01-01', '2999-12-31', dues, pays).map(d => [d.dueDate, cents(d.amount)]));
    const reset = CMTarjetas.resetDayOf(card);
    const mine = charges.filter(c => c && c.cardId === card.id && c.amount > 0 && CMTarjetas.chargeCounts(card, c))   // un ajuste negativo no es una cuota
      .sort((a, b) => (CMTarjetas.idTs(a.id) || 0) - (CMTarjetas.idTs(b.id) || 0) || (a.id < b.id ? -1 : 1))
      .map(ch => [ch, CMTarjetas.installmentSchedule(card, ch)]);
    CMTarjetas.dueTotals(card, charges, '1900-01-01', '2999-12-31', dues).forEach(d => {
      const key = `auto:${card.id}:${d.dueDate}`;
      if (!pend.has(d.dueDate)) { keys.add(key); return; }
      keys.delete(key);
      const auto = pays.find(p => p && p.key === key && !p.anulado && p.amount > 0);
      if (!auto) return;
      let paid = cents(d.amount) - pend.get(d.dueDate) - cents(d.debtAmount || 0);
      mine.forEach(([ch, sched]) => sched.forEach(q => {
        if (q.dueDate !== d.dueDate) return;
        if (paid < cents(q.amount)) { paid = -1; return; }   // en orden de carga: la primera que no entra corta
        paid -= cents(q.amount); keys.add(`${key}|${ch.id}`);
      }));
    });
    if (reset) mine.forEach(([ch, sched]) => sched.forEach(q => { if (q.dueDate < reset) keys.add(`auto:${card.id}:${q.dueDate}|${ch.id}`); }));
  });
  return keys;
}
const _ccCuotaPagada = (keys, cardId, due, chargeId) => keys.has(`auto:${cardId}:${due}`) || (!!chargeId && keys.has(`auto:${cardId}:${due}|${chargeId}`));
function _ccCuotasEstados(sched, paidKeys, cardId, today, chargeId) {
  const mes = today.slice(0, 7);
  let primera = true;
  return sched.map(q => {
    if (_ccCuotaPagada(paidKeys, cardId, q.dueDate, chargeId)) return 'pagada';
    const st = (primera || q.dueDate.slice(0, 7) <= mes) ? 'corriente' : 'futura';
    primera = false;
    return st;
  });
}
function _ccCuotasBarraHtml(sched, estados) {
  if (sched.length < 2) return '';
  const pag = estados.filter(e => e === 'pagada').length;
  const prox = sched.find((q, i) => estados[i] === 'corriente');
  const txt = pag === sched.length ? 'Todas las cuotas pagadas' : `${pag} de ${sched.length} pagadas${prox ? ` · próxima vence el ${_ccDate(prox.dueDate)}` : ''}`;
  return `<div class="cc-cuotas" role="img" aria-label="${txt}">${estados.map(e => `<i class="cc-q cc-q-${e}"></i>`).join('')}</div><div class="cc-cuotas-txt">${txt}</div>`;
}

function _ccChargeHtml(ch) {
  if (ch.ajuste) return _ccAjusteHtml(ch);
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const paidKeys = _ccCuotasPagadasKeys();
  const sched = card ? CMTarjetas.installmentSchedule(card, ch) : [];
  const barra = card && CMTarjetas.chargeCounts(card, ch) ? _ccCuotasBarraHtml(sched, _ccCuotasEstados(sched, paidKeys, ch.cardId, getActiveDate(), ch.id)) : '';
  const exp = CMTarjetas.expenseSchedule(ch);
  const parte = ch.z ? 'Parte' : 'Cuota';
  const cuotas = sched.map(q => `<li>${sched.length === 1 ? 'Pago único' : `${parte} ${q.n} de ${sched.length}`} · vence el ${_ccDate(q.dueDate)} · ${_ccPesos(q.amount)}${_ccCuotaPagada(paidKeys, ch.cardId, q.dueDate, ch.id) ? ' · <span class="cc-paid">pagada</span>' : ''}</li>`).join('');
  let gasto;
  if (ch.cover) {
    gasto = `No cuenta como gasto: la cubre ${escHtml(_coverWho(ch))}.`;
  } else if (ch.mode === 'advance') {
    const acc = (S.accounts || []).find(a => a.id === ch.toAccountId);
    gasto = `No cuenta como gasto ni ingreso${acc ? `. Entró a ${escHtml(acc.name)}` : ''}.`;
  } else if (exp.length > 1) {
    gasto = `Gasto repartido en ${exp.length} meses desde ${_ccMonthLabel(exp[0].month)} (${_ccPesos(exp[0].amount)} por mes).`;
  } else if (exp.length === 1) {
    gasto = `Gasto completo en ${_ccMonthLabel(exp[0].month)}.`;
  } else gasto = '';
  return `<div class="cc-chg" data-charge-id="${escHtml(ch.id)}">
    <div class="cc-chg-head">
      <div class="cc-chg-name">${escHtml(ch.name || 'Compra con tarjeta')}</div>
      <div class="cc-chg-amt">${_ccPesos(ch.amount)}${_discTagHtml(ch)}${_refundTagHtml(ch)}</div>
      <button class="icon-btn" aria-label="Editar compra" onclick="openEditCardCharge('${escHtml(ch.id)}')">${_EDIT_SVG}</button>
      <button class="icon-btn" aria-label="Borrar compra" onclick="deleteCardCharge('${escHtml(ch.id)}')">${_DEL_SVG}</button>
    </div>
    <div class="cc-meta">${escHtml(card ? card.name : 'Tarjeta eliminada')} · ${_ccDate(ch.date)} · ${_CC_MODES[ch.mode] || ''}${ch.z ? ` · <span class="cc-z-tag">Plan Z · ${sched.length || ch.installments} partes</span>` : ''}</div>
    ${card && !CMTarjetas.chargeCounts(card, ch) ? '<div class="cc-meta">Anterior al arranque de la tarjeta: ya está en el saldo de arranque.</div>' : ''}
    ${ch.montoCorregido > 0 ? `<div class="cc-meta">Monto corregido a ${_ccPesos(ch.montoCorregido)} con un ajuste: el gasto cuenta ese monto.</div>` : ''}
    ${_coverChargeHtml(ch)}
    ${barra}
    <details class="cc-chg-cal"><summary>Ver cuotas</summary>
      <ul class="cc-chg-list">${cuotas}</ul>
      <div class="cc-meta">${gasto}</div>
    </details>
  </div>`;
}

// Calendario de pagos (etapa 6): 12 meses desde hoy. Solo muestra; no toca saldos ni crea gastos.
// A pagar = cuotas que vencen ese mes y todavía no tienen pago automático. Gasto previsto = meses
// futuros de compras con uso diferido que todavía no son un gasto real (el mes en curso ya lo es).
function _ccCalendarHtml(today, cards) {
  const head = '<div class="cc-sec">Calendario de pagos</div>';
  const ids = new Set(cards.map(c => c.id));
  const charges = (S.cardCharges || []).filter(ch => ch && ids.has(ch.cardId));
  const cDues = (Array.isArray(S.cardDues) ? S.cardDues : []).filter(d => d && ids.has(d.cardId));
  if (!window.CMTarjetas || (!charges.length && !cDues.length)) {
    return head + '<p class="cc-hint" id="cardCalendar">Cuando cargues compras con tarjeta, acá vas a ver cuánto pagás cada mes.</p>';
  }
  const y0 = +today.slice(0, 4), m0 = +today.slice(5, 7);
  const byMonth = {}, months = [];
  for (let i = 0; i < 12; i++) {
    const idx = y0 * 12 + (m0 - 1) + i;
    const mk = Math.floor(idx / 12) + '-' + String(idx % 12 + 1).padStart(2, '0');
    months.push(mk); byMonth[mk] = { dues: [], cents: 0, planned: 0 };
  }
  const lastMk = months[11], ly = +lastMk.slice(0, 4), lm = +lastMk.slice(5, 7);
  const end = lastMk + '-' + new Date(Date.UTC(ly, lm, 0)).getUTCDate();
  cards.forEach(card => CMTarjetas.pendingDues(card, charges, today, end, cDues, S.cardPayments).forEach(d => {
    const m = byMonth[d.dueDate.slice(0, 7)];
    if (!m) return;
    m.dues.push({ dueDate: d.dueDate, name: card.name, amount: d.amount, inst: d.installmentsAmount, debt: d.debtAmount, paid: d.paidAmount, aj: d.ajusteAmount || 0 });
    m.cents += Math.round(d.amount * 100);
  }));
  const thisMonth = today.slice(0, 7);
  charges.forEach(ch => !ch.cover && CMTarjetas.expenseSchedule(ch).forEach(e => {   // la que cubre otra persona no es gasto previsto
    if (e.month > thisMonth && byMonth[e.month]) byMonth[e.month].planned += Math.round(e.amount * 100);
  }));
  const max = Math.max(...months.map(mk => byMonth[mk].cents));
  const maxPlanned = Math.max(...months.map(mk => byMonth[mk].planned));
  if (!max && !maxPlanned) {
    return head + '<p class="cc-hint" id="cardCalendar">No tenés pagos pendientes en los próximos 12 meses.</p>';
  }
  const rows = months.map(mk => {
    const m = byMonth[mk], total = m.cents / 100;
    m.dues.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : (a.name < b.name ? -1 : 1)));
    const dues = m.dues.map(d => `<li class="cc-cal-due">${_ccDM(d.dueDate)} · ${escHtml(d.name)} · ${_ccPesos(d.amount)}</li>`
      + (d.paid > 0 ? `<li class="cc-cal-det">Ya adelantaste ${_ccPesos(d.paid)}</li>`
        : d.debt > 0 ? `<li class="cc-cal-det">${d.inst > 0 ? `Compras nuevas ${_ccPesos(d.inst)} + ` : ''}saldo de arranque ${_ccPesos(d.debt)}</li>` : '')
      + (d.aj > 0 ? `<li class="cc-cal-det">Ajuste del resumen ${_ccSigno(-d.aj)}</li>` : '')).join('');
    const pct = max ? Math.round(m.cents * 100 / max) : 0;
    return `<div class="cc-cal-m" data-month="${mk}">
      <div class="cc-cal-head"><span class="cc-cal-label">${_ccMonthLabel(mk)}</span>${m.cents
        ? `<span class="cc-cal-total">A pagar <b>${_ccPesos(total)}</b></span>` : '<span class="cc-cal-none">Nada para pagar</span>'}</div>
      <div class="cc-cal-bar" role="img" aria-label="${m.cents ? 'A pagar ' + _ccPesos(total) : 'Nada para pagar'}"><i style="width:${pct}%"></i></div>
      ${dues ? `<ul class="cc-cal-dues">${dues}</ul>` : ''}
      ${m.planned ? `<div class="cc-cal-exp">Gasto previsto: <b>${_ccPesos(m.planned / 100)}</b></div>` : ''}
    </div>`;
  }).join('');
  return head + `<div id="cardCalendar">${rows}</div>`;
}
// Card "Crédito" (sección): solo estadísticas, chica. Todo el detalle (compras, calendario, alta y baja
// de tarjetas) vive en el overlay de Tarjetas (secciones-fab.js); acá se pinta su contenido en renderCardsOverlay.
function renderCredit() {
  const el = document.getElementById('creditBody');
  if (el) el.innerHTML = _ccCompactHtml();
  renderCardsOverlay();
}

// Días hasta que el calendario llega a «dia» del mes (hoy = 0; si ya pasó, el mes que viene; el día se acorta a fin de mes). Solo presentación.
function _varaDiasA(dia, today) {
  const y = +today.slice(0, 4), m = +today.slice(5, 7), d = +today.slice(8, 10), ult = (yy, mm) => new Date(yy, mm, 0).getDate();
  const now = Date.UTC(y, m - 1, d); let t = Date.UTC(y, m - 1, Math.min(dia, ult(y, m)));
  if (t < now) { const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; t = Date.UTC(ny, nm - 1, Math.min(dia, ult(ny, nm))); }
  return Math.round((t - now) / 864e5);
}
const _VARA_ACENTOS = ['#3DE8FF', '#FF6AD5', '#F5A623', '#8C7BFF', '#5BE38F'];
const _varaTonoHex = pct => pct > 100 ? '#FF3358' : pct >= 70 ? '#F5A623' : '#10E07C';
// Medidor por tarjeta: anillo de 32 LED con el % del límite usado, y por fuera los 30 días del ciclo hacia el cierre (el actual en blanco).
function _varaAnilloTarjeta(pct, falta, ac) {
  const pt = (a, r) => [50 + r * Math.cos(a * Math.PI / 180), 50 + r * Math.sin(a * Math.PI / 180)];
  const arco = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + 'A' + r + ' ' + r + ' 0 0 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2); };
  const col = _varaTonoHex(pct), n = 32, on = Math.round(Math.max(0, Math.min(100, pct)) / 100 * n);
  let ring = ''; for (let i = 0; i < n; i++) { const a0 = -90 + i * 360 / n + 2, a1 = a0 + 360 / n - 4; ring += '<path class="vcr-s ' + (i < on ? 'on" style="--i:' + i + ';stroke:' + col : 'off') + '" d="' + arco(a0, a1, 33) + '"/>'; }
  const N = 30, pas = Math.max(0, Math.min(N, N - falta)); let ciclo = '';
  for (let i = 0; i < N; i++) { const a0 = -90 + i * 12 + 1.5, cls = i < pas - 1 ? 'off' : i === pas - 1 ? 'now' : 'on'; ciclo += '<path class="vcr-c ' + cls + '" d="' + arco(a0, a0 + 9, 45) + '"/>'; }
  return '<svg class="vcr-ring" viewBox="0 0 100 100" aria-hidden="true" style="--ac:' + ac + '"><circle class="vcr-rot" cx="50" cy="50" r="28" fill="none"/>' + ring + ciclo + '</svg>';
}
function _ccCompactHtml() {
  const cards = Array.isArray(S.cards) ? S.cards : [];
  if (!cards.length) return '<div class="cc-empty-min">Sin tarjetas · tocá para agregar</div>';
  const hoy = getActiveDate();
  const tUsed = cards.reduce((s, c) => s + cardUsed(c), 0);
  const tLimit = cards.reduce((s, c) => s + (+c.limit || 0), 0);
  const tPct = tLimit > 0 ? Math.round(tUsed * 100 / tLimit) : 0, tTone = _creditTone(tPct);
  const R = 20, C = 2 * Math.PI * R, off = C * (1 - Math.max(0, Math.min(100, tPct)) / 100);
  const lines = cards.map((c, k) => {
    const used = cardUsed(c), avail = cardAvailable(c);
    const pct = Math.round(used * 100 / c.limit), tone = _creditTone(pct);
    const ac = _VARA_ACENTOS[k % _VARA_ACENTOS.length];
    const dc = c.closeDay ? _varaDiasA(+c.closeDay, hoy) : null;
    const tagCierre = dc == null ? '' : `<span class="vcr-tag${dc <= 5 ? ' w' : ''}"><i class="vt-dot"></i>${dc === 0 ? 'Cierra hoy' : dc === 1 ? 'Cierra mañana' : 'Cierra en ' + dc + ' días'}</span>`;
    const tagVence = c.dueDay ? `<span class="vcr-tag n">Vence el ${escHtml(String(c.dueDay))}</span>` : '';
    return `<div class="cc-line cc-${tone}" data-card-id="${escHtml(c.id)}" style="--ac:${ac}">
      <div class="vcr-gauge">${_varaAnilloTarjeta(pct, dc == null ? 30 : dc, ac)}<div class="vcr-ctr"><b>${pct}<small>%</small></b><span>del límite</span><em>${escHtml(_varaShort(avail).replace('ARS ', '$'))} libres</em></div></div>
      <div class="cc-line-top">
        <span class="cc-name">${escHtml(c.name)}</span>
        <span class="cc-line-nums"><b class="cc-used">${_creditPesos(used)}</b> / <b class="cc-avail">${_creditPesos(avail)}</b></span>
      </div>
      <div class="vcr-uso">usado <b>${_creditPesos(used)}</b> de <b>${_creditPesos(+c.limit || 0)}</b></div>
      <div class="vcr-tags">${tagCierre}${tagVence}</div>
      <div class="cc-line-bar">
        <div class="cc-bar" role="img" aria-label="${pct}% del límite usado"><i style="width:${Math.min(100, Math.max(0, pct))}%"></i></div>
        <span class="cc-pct" data-tone="${tone}">${pct}%</span>
      </div>
    </div>`;
  }).join('');
  // Próximo pago: el vencimiento más cercano entre todas las tarjetas (mismo motor que el calendario de pagos; no calcula nada nuevo)
  let prox = null;
  if (window.CMTarjetas) cards.forEach(c => {
    const d = CMTarjetas.pendingDues(c, S.cardCharges || [], hoy, '2999-12-31', Array.isArray(S.cardDues) ? S.cardDues : [], S.cardPayments)[0];
    if (d && d.amount > 0 && (!prox || d.dueDate < prox.d.dueDate)) prox = { c, d };
  });
  let proxHtml = '';
  if (prox) {
    const dd = Math.max(0, Math.round((Date.UTC(+prox.d.dueDate.slice(0, 4), +prox.d.dueDate.slice(5, 7) - 1, +prox.d.dueDate.slice(8, 10)) - Date.UTC(+hoy.slice(0, 4), +hoy.slice(5, 7) - 1, +hoy.slice(8, 10))) / 864e5));
    const det = prox.d.paidAmount > 0 ? 'ya adelantaste ' + _ccPesos(prox.d.paidAmount)
      : prox.d.debtAmount > 0 ? (prox.d.installmentsAmount > 0 ? 'compras nuevas ' + _ccPesos(prox.d.installmentsAmount) + ' + ' : '') + 'saldo de arranque ' + _ccPesos(prox.d.debtAmount) : '';
    proxHtml = `<div class="vcr-prox" id="ccProximoPago">
      <div class="vcr-prox-t"><div class="vcr-prox-k"><i class="vt-dot"></i>Próximo pago · ${dd === 0 ? 'hoy' : dd === 1 ? 'mañana' : 'en ' + dd + ' días'}</div>
        <div class="vcr-prox-n">${escHtml(prox.c.name)} · ${_ccDM(prox.d.dueDate)}</div>${det ? '<div class="vcr-prox-d">' + escHtml(det) + '</div>' : ''}</div>
      <div class="vcr-prox-r"><b>${_ccPesos(prox.d.amount)}</b><small>vence el ${_ccDM(prox.d.dueDate)}</small></div>
      ${_varaLed(1 - Math.min(dd, 30) / 30, 30, 'var(--warn)', 'thin')}</div>`;
  }
  return `<div class="cc-total cc-${tTone}" id="creditTotal">
      <svg class="cc-ring" viewBox="0 0 48 48" width="48" height="48" role="img" aria-label="${tPct}% del límite total usado">
        <circle class="cc-ring-track" cx="24" cy="24" r="${R}" fill="none" stroke-width="5"/>
        <circle class="cc-ring-prog" cx="24" cy="24" r="${R}" fill="none" stroke-width="5" stroke-linecap="round"
          stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 24 24)"/>
        <text x="24" y="24" text-anchor="middle" dominant-baseline="central" class="cc-ring-txt">${tPct}%</text>
      </svg>
      <div class="cc-total-txt">
        <div class="cc-total-nums"><b class="cc-used">${_creditPesos(tUsed)}</b> / <span class="cc-limit">${_creditPesos(tLimit)}</span></div>
        <div class="cc-total-cap">usado / límite</div>
      </div>
      ${_varaLed(tLimit > 0 ? tUsed / tLimit : 0, 40, _varaTonoHex(tPct), 'tall')}
    </div>
    <div class="cc-lines-hdr"><span>Tarjeta</span><span>usado / disponible</span></div>
    <div class="cc-lines">${lines}</div>${proxHtml}${cards.map(c => _ccChequeoHtml(_ccChequeo(c))).join('')}${_ccCuotasAccesoHtml()}`;
}

// Acceso a la vista propia de Cuotas (cuotas.js). stopPropagation: la card entera abre Tarjetas.
function _ccCuotasAccesoHtml() {
  if (!window.CMCuotas) return '';
  const r = CMCuotas.resumen();
  const txt = r.compras ? `<b>${_creditPesos(r.total)}</b> por pagar${r.libre ? ` · libre en ${r.libre}` : ''}` : 'Sin compras en cuotas';
  return `<button type="button" class="cc-cuotas-open" id="ccCuotasOpen" aria-label="Abrir la vista de cuotas" onclick="event.stopPropagation();CMCuotas.open()">
    <span class="cco-l">Cuotas</span><span class="cco-v">${txt}</span><span class="cco-go" aria-hidden="true">›</span></button>`;
}

// Compras agrupadas por mes: abierto el actual (o el último anterior con compras), el resto plegado. Vienen ya ordenadas por fecha.
function _ccComprasPorMes(charges, today) {
  const meses = new Map();
  charges.forEach(ch => { const m = String(ch.date || '').slice(0, 7); if (!meses.has(m)) meses.set(m, []); meses.get(m).push(ch); });
  const claves = [...meses.keys()], actual = claves.find(m => m <= today.slice(0, 7)) ?? claves[0];
  const max = Math.max(...[...meses.values()].map(a => a.length));
  return [...meses].map(([m, a]) => cmGrupo('compras:' + m, m ? new Date(m + '-15T12:00:00').toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) : 'Sin fecha',
    a.length + (a.length === 1 ? ' compra' : ' compras'), a.length / max, m === actual, a.map(ch => _ccChargeHtml(ch)).join(''))).join('');
}
// Filtro por tarjeta de Compras y Calendario ('' = todas). Lo comparten las dos pestañas.
let _ccCardFilter = '';
function setCcCardFilter(id) { _ccCardFilter = id; renderCardsOverlay(); }

// Contenido del overlay de Tarjetas (el armazón y las pestañas están en secciones-fab.js).
// Reusa los mismos bloques de siempre: lista de compras, calendario de pagos y filas de cada tarjeta.
function renderCardsOverlay() {
  const pCompras = document.getElementById('tj-pane-compras');
  const pCal = document.getElementById('tj-pane-calendario');
  const pTarj = document.getElementById('tj-pane-tarjetas');
  if (!pCompras || !pCal || !pTarj) return;
  const cards = Array.isArray(S.cards) ? S.cards : [];
  const today = getActiveDate();
  if (_ccCardFilter && !cards.some(c => c.id === _ccCardFilter)) _ccCardFilter = '';
  const shown = _ccCardFilter ? cards.filter(c => c.id === _ccCardFilter) : cards;
  const filterHtml = cards.length > 1
    ? `<select class="inp cc-card-filter" aria-label="Filtrar por tarjeta" onchange="setCcCardFilter(this.value)"><option value="">Todas las tarjetas</option>${
      cards.map(c => `<option value="${escHtml(c.id)}"${c.id === _ccCardFilter ? ' selected' : ''}>${escHtml(c.name)}</option>`).join('')}</select>`
    : '';

  // Compras
  const charges = [...(S.cardCharges || [])].filter(ch => ch && (!_ccCardFilter || ch.cardId === _ccCardFilter))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1)));
  const billetera = _vtjWalletHtml(cards, today);
  pCompras.innerHTML = billetera + `<div class="cc-pane-bar"><button class="btn btn-primary btn-sm" onclick="openTxnCardForm()">+ Compra con tarjeta</button>${filterHtml}</div>
    <div id="cardChargeList">${charges.length ? _ccComprasPorMes(charges, today) : `<p class="cc-hint">${_ccCardFilter ? 'Esta tarjeta no tiene compras cargadas.' : 'Todavía no cargaste compras con tarjeta.'}</p>`}</div>`;

  // Calendario: lo que se paga en cada tarjeta (ya descontado lo que adelantaste) y los 12 meses
  const dueCards = shown.map(c => {
    const dues = window.CMTarjetas
      ? CMTarjetas.pendingDues(c, S.cardCharges || [], today, '2999-12-31', Array.isArray(S.cardDues) ? S.cardDues : [], S.cardPayments).slice(0, 2)
      : [];
    const venc = _ccVencidosHtml(c, today);
    if (!dues.length && !venc) return '';
    return `<div class="cc-due-card" data-card-id="${escHtml(c.id)}"><div class="cc-name">${escHtml(c.name)}</div>${venc}${
      dues.map(d => `<div class="cc-due">A pagar el ${_ccDM(d.dueDate)}: <b>${_ccPesos(d.amount)}</b>${d.paidAmount > 0 ? ` <span class="cc-due-paid">· ya adelantaste ${_ccPesos(d.paidAmount)}</span>` : ''}${d.ajusteAmount > 0 ? ` <span class="cc-due-paid">· ajuste ${_ccSigno(-d.ajusteAmount)}</span>` : ''}</div>`).join('')}</div>`;
  }).join('');
  pCal.innerHTML = billetera + (filterHtml ? `<div class="cc-pane-bar">${filterHtml}</div>` : '') + dueCards + _ccCalendarHtml(today, shown);

  // Tarjetas
  if (!cards.length) {
    pTarj.innerHTML = `<div class="cc-empty">
      <p>Todavía no cargaste ninguna tarjeta. Agregá una para ver cuánto usaste y cuánto te queda.</p>
      <button class="btn btn-primary btn-sm" onclick="openCardModal()">+ Agregar tarjeta</button></div>`;
    return;
  }
  const rows = cards.map(c => {
    const used = cardUsed(c), avail = cardAvailable(c);
    const pct = Math.round(used * 100 / c.limit), tone = _creditTone(pct);
    const payAcc = c.payAccountId && (S.accounts || []).find(a => a.id === c.payAccountId);
    const payHtml = payAcc
      ? ''
      : '<div class="cc-warnline" role="status">Elegí desde qué cuenta se paga (editá la tarjeta) para que los resúmenes se descuenten solos.</div>';
    return `<div class="cc-row cc-${tone}" data-card-id="${c.id}">
      <div class="cc-head">
        <div class="cc-name">${escHtml(c.name)}</div>
        <div class="cc-pct" data-tone="${tone}">${pct}% usado</div>
        <button class="icon-btn" aria-label="Editar tarjeta" onclick="openCardModal('${c.id}')">${_EDIT_SVG}</button>
        <button class="icon-btn" aria-label="Eliminar tarjeta" onclick="deleteCard('${c.id}')">${_DEL_SVG}</button>
      </div>
      <div class="cc-bar" role="img" aria-label="${pct}% del límite usado"><i style="width:${Math.min(100, Math.max(0, pct))}%"></i></div>
      <div class="cc-nums">
        <span>Usado <b class="cc-used">${_creditPesos(used)}</b></span>
        <span>Disponible <b class="cc-avail">${_creditPesos(avail)}</b></span>
        <span>Límite <b class="cc-limit">${_creditPesos(c.limit)}</b></span>
      </div>
      <div class="cc-meta">Cierra el día ${c.closeDay} · Vence el día ${c.dueDay}${pct > 100 ? ' · <b class="cc-over">Te pasaste del límite</b>' : ''}</div>
      ${_ccFavorHtml(c, used)}
      ${_ccConcilHtml(c, today)}
      ${_ccChequeoHtml(_ccChequeo(c))}
      ${payHtml}
      ${_ccPagosHtml(c)}
    </div>`;
  }).join('');
  pTarj.innerHTML = `<div class="cc-pane-bar">
      <button class="btn btn-primary btn-sm" onclick="openCardModal()">+ Tarjeta</button>
      <button class="btn btn-ghost btn-sm" onclick="openCardPaymentModal()">Registrar pago de resumen</button>
    </div>${rows}`;
}

// Saldo a favor de una tarjeta (pagaste de más o borraste una compra ya pagada): se descuenta solo de lo próximo que debas.
// Solo donde el cálculo lo arrastra de verdad: tarjetas con arranque, o plata marcada "a favor" al borrar una compra.
function _ccFavorHtml(card, used) {
  if (!(used < 0) || !window.CMTarjetas) return '';
  const pays = S.cardPayments || [];
  const carry = CMTarjetas.hasReset(card) || pays.some(p => p && p.cardId === card.id && p.favor === true && +p.amount > 0) || _ccFavorSeAplica(card, used);
  if (!carry) return '';
  // Si lo que sobra viene de reintegros que entraron a la tarjeta (por ejemplo, de una compra anterior al arranque), se dice.
  const reint = pays.filter(p => p && p.cardId === card.id && p.kind === 'refund' && CMTarjetas.paymentCounts(card, p)).reduce((s, p) => s + (+p.amount || 0), 0);
  const porQue = reint >= -used - 0.005 ? ' por reintegros que entraron a la tarjeta' : '';
  return `<div class="cc-meta cc-favor">Tenés ${_ccPesos(-used)} a favor${porQue}: se descuenta de lo próximo que tengas que pagar.</div>`;
}
// Sin arranque, lo pagado de más se descuenta solo si el calendario de verdad lo arrastra (pendingDues no arrastra un pago cuyo
// vencimiento la app no conoce). Se prueba con una compra imaginaria de hoy por ese monto: si queda cubierta entera, hay saldo a favor.
function _ccFavorSeAplica(card, used) {
  const charges = Array.isArray(S.cardCharges) ? S.cardCharges : [], dues = Array.isArray(S.cardDues) ? S.cardDues : [], pays = S.cardPayments || [];
  const prueba = { id: '~favor', cardId: card.id, date: getActiveDate(), amount: _ccRound(-used), mode: 'now1' };
  const falta = list => CMTarjetas.pendingDues(card, list, '1900-01-01', '2999-12-31', dues, pays).reduce((s, d) => s + Math.round(d.amount * 100), 0);
  return falta([...charges, prueba]) <= falta(charges);
}

// Red de seguridad (se corre en cada dibujo): ¿cuadra lo que debés en la tarjeta? Lo que debés tiene que ser igual a lo que falta
// pagar: el calendario (vencido o por vencer) más, sin arranque, la deuda sin fecha (lo usado que no está en ningún vencimiento).
// Y no puede quedar en negativo sin plata a favor que lo explique. Devuelve el texto del aviso, o '' si está bien.
function _ccChequeo(card) {
  if (!window.CMTarjetas || !card) return '';
  const used = cardUsed(card), cents = n => Math.round(n * 100);
  const charges = S.cardCharges || [], dues = Array.isArray(S.cardDues) ? S.cardDues : [], pays = S.cardPayments || [];
  const sinFecha = CMTarjetas.hasReset(card) ? 0 : cents(CMTarjetas.undatedDebt(card, charges, dues, pays));
  const pend = CMTarjetas.pendingDues(card, charges, '1900-01-01', '2999-12-31', dues, pays).reduce((s, d) => s + cents(d.amount), 0) + sinFecha;
  const dif = Math.max(0, cents(used)) - pend;
  if (dif) {
    return `${card.name}: lo que debés (${_ccPesos(Math.max(0, used))}) no coincide con lo que falta pagar ${sinFecha ? 'entre el calendario y lo que no tiene fecha' : 'en el calendario'} (${_ccPesos(pend / 100)}). `
      + `Diferencia: ${_ccPesos(Math.abs(dif) / 100)}. Revisá las compras y los pagos de esta tarjeta.`;
  }
  if (cents(used) < 0 && !_ccFavorHtml(card, used)) {
    return `${card.name}: figura que debés ${_ccPesos(used)}, menos que cero, y no hay plata a favor que lo explique. `
      + `Diferencia: ${_ccPesos(-used)}. Revisá los pagos de esta tarjeta (puede haber uno repetido) o corregí lo que debés en Editar.`;
  }
  return '';
}
const _ccChequeoHtml = (txt) => (txt ? `<div class="cc-check" role="status"><span aria-hidden="true">⚠</span> ${escHtml(txt)}</div>` : '');

// Vencimientos ya pasados que siguen sin pagar: lo que se cargó tarde en un resumen ya pagado, o un pago automático deshecho.
// Esos no se cobran solos (su pago ya está registrado): se pagan con "Registrar pago de resumen".
function _ccVencidosHtml(card, today) {
  if (!window.CMTarjetas) return '';
  const pays = S.cardPayments || [];
  const ayer = localStr(new Date(new Date(today + 'T12:00:00').getTime() - 864e5));
  const venc = CMTarjetas.pendingDues(card, S.cardCharges || [], '1900-01-01', ayer, Array.isArray(S.cardDues) ? S.cardDues : [], pays);
  if (!venc.length) return '';
  const cerrado = d => pays.some(p => p && p.key === `auto:${card.id}:${d.dueDate}`);
  return venc.slice(0, 3).map(d => `<div class="cc-due cc-due-venc">Vencido el ${_ccDM(d.dueDate)} sin pagar: <b>${_ccPesos(d.amount)}</b>${cerrado(d) ? ' <span class="cc-due-paid">· no se cobra solo</span>' : ''}</div>`).join('')
    + (venc.length > 3 ? `<div class="cc-due cc-due-venc">y ${venc.length - 3} vencimientos más sin pagar</div>` : '');
}

// ── Ajustes: conciliar un resumen con el del banco y corregir el monto de una compra ya pagada ──
// Un ajuste es un cargo de 1 pago con `ajuste` ('resumen' | 'compra') y monto positivo o negativo (ver tarjetas-motor.js). Nunca mueve
// cuentas: la plata sale solo con los pagos. Se puede deshacer mientras su resumen no se haya pagado ni vencido.
// Conciliado con [Coincide] = card.conciliados (lista de 'YYYY-MM', opcional); con un número distinto, el ajuste mismo lo marca.
const _ccAjustesDe = (chId) => (S.cardCharges || []).filter(c => c && c.ajuste === 'compra' && c.ref === chId);
const _ccSigno = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + _ccPesos(Math.abs(n));
const _ccMesDe = (key) => _CC_MONTHS[+key.slice(5, 7) - 1];
// Último resumen ya cerrado de la tarjeta: { key, closeDate, dueDate, dia } (dia = día anterior al cierre, cae en ese resumen).
function _ccResumenCerrado(card, today) {
  const abierto = CMTarjetas.statementFor(card, today);
  if (!abierto) return null;
  const y = +abierto.key.slice(0, 4), m = +abierto.key.slice(5, 7), py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  const key = `${py}-${String(pm).padStart(2, '0')}`;
  const cierre = `${key}-${String(Math.min(card.closeDay, new Date(Date.UTC(py, pm, 0)).getUTCDate())).padStart(2, '0')}`;
  const dia = localStr(new Date(new Date(cierre + 'T12:00:00').getTime() - 864e5));
  const st = CMTarjetas.statementFor(card, dia);
  return st && st.key === key ? { key, closeDate: st.closeDate, dueDate: st.dueDate, dia } : null;
}
// El resumen que falta conciliar (o null): el último cerrado, con algo para pagar, sin "Coincide" ni ajuste.
// Con `marcado`, al revés: el último cerrado que la persona ya dio por bueno con "Coincide" (para poder deshacerlo).
function _ccConcilDatos(card, today, marcado) {
  if (!window.CMTarjetas || !CMTarjetas.validateCard(card).ok) return null;
  const r = _ccResumenCerrado(card, today);
  if (!r || !!marcado !== (Array.isArray(card.conciliados) && card.conciliados.includes(r.key))) return null;
  const reset = CMTarjetas.resetDayOf(card);
  if (reset && r.dueDate < reset) return null;   // anterior al arranque: ya está en la foto
  if ((S.cardCharges || []).some(c => c && c.cardId === card.id && c.ajuste === 'resumen' && c.resumen === r.key)) return null;
  const dues = Array.isArray(S.cardDues) ? S.cardDues : [];
  const row = CMTarjetas.dueTotals(card, S.cardCharges || [], r.dueDate, r.dueDate, dues)[0];
  if (!(row && row.amount > 0)) return null;
  // El banco muestra el resumen ya descontados los pagos hechos hasta el cierre (adelantos): se compara contra eso, no contra
  // el bruto de compras. Si no, un adelanto se resta dos veces (el ajuste y el pago). Los pagos posteriores al cierre no están.
  const alCierre = (S.cardPayments || []).filter(p => p && !(p.date > r.closeDate));
  const neto = (CMTarjetas.pendingDues(card, S.cardCharges || [], r.dueDate, r.dueDate, dues, alCierre)[0] || { amount: 0 }).amount;
  return { ...r, bruto: row.amount, total: neto };
}
// Monto escrito a la argentina: «101.310» = ciento un mil trescientos diez (punto de miles), «101.310,50» o «1500,5» (coma
// decimal). Un solo punto seguido de 1 o 2 cifras («101.5») sí es decimal. Devuelve NaN si no se entiende.
function _ccMontoAR(raw) { return parseMonto(raw); }   // el parseador de todos los montos vive en app.js (parseMonto)
const _ccConcilEdit = new Set();   // tarjetas con el campo "el del banco" abierto (se redibuja todo el panel en cada cambio)
function _ccConcilHtml(card, today) {
  const d = _ccConcilDatos(card, today);
  if (!d) {
    const c = _ccConcilDatos(card, today, true);
    return c ? `<div class="cc-due cc-concil" data-card-id="${escHtml(card.id)}" data-resumen="${c.key}">Resumen de ${_ccMesDe(c.key)}: marcaste que coincide con el del banco. Hoy el Centro lo calcula en <b>${_ccPesos(c.total)}</b>.
    <div class="cc-pays-bar"><button type="button" class="btn btn-ghost btn-sm pln-add" onclick="ccConcilDeshacer('${escHtml(card.id)}','${c.key}')">Deshacer</button></div></div>` : '';
  }
  const id = escHtml(card.id), mes = _ccMesDe(d.key);
  const acciones = _ccConcilEdit.has(card.id)
    ? `<input class="inp" type="text" inputmode="decimal" autocomplete="off" id="ccConcilIn-${id}" placeholder="Ej.: 101.310,50" aria-label="Total del resumen de ${mes} según el banco" onkeydown="if(event.key==='Enter')ccConciliar('${id}',true)">
      <button type="button" class="btn btn-primary btn-sm" onclick="ccConciliar('${id}',true)">Guardar</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="ccConcilEditar('${id}',false)">Cancelar</button>`
    : `<button type="button" class="btn btn-ghost btn-sm" onclick="ccConciliar('${id}')">Coincide</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="ccConcilEditar('${id}',true)">Escribir el del banco</button>`;
  const adel = _ccRound(d.bruto - d.total);
  const detalle = adel > 0 ? ` (compras ${_ccPesos(d.bruto)} − lo que adelantaste ${_ccPesos(adel)})` : '';
  return `<div class="cc-due cc-concil" data-card-id="${id}" data-resumen="${d.key}">Resumen de ${mes}: el Centro calcula <b>${_ccPesos(d.total)}</b> para pagar${detalle}. ¿Coincide con el del banco?
    <div class="cc-pays-bar">${acciones}</div></div>`;
}
function ccConcilEditar(cardId, on) {
  if (on) _ccConcilEdit.add(cardId); else _ccConcilEdit.delete(cardId);
  renderCardsOverlay();
  if (on) { const el = document.getElementById('ccConcilIn-' + cardId); if (el) el.focus(); }
}
// Saca la marca de "Coincide" de ese resumen: vuelve la pregunta. No mueve plata (la marca tampoco la movió).
function ccConcilDeshacer(cardId, key) {
  const card = (S.cards || []).find(c => c.id === cardId);
  if (!card || !Array.isArray(card.conciliados) || !card.conciliados.includes(key)) { renderCardsOverlay(); return; }
  card.conciliados = card.conciliados.filter(k => k !== key);
  saveState(); renderFinanzasTab();
  showToast(`Listo: el resumen de ${_ccMesDe(key)} vuelve a estar sin revisar`, 3500);
}
// Categoría de gasto de los ajustes positivos del resumen (intereses, cargos, una compra olvidada). Se crea la primera vez.
function _ccCategoriaCargos() {
  ensureTxnCategories();
  const hit = Object.entries(S.txnCategories || {}).find(([, c]) => c && String(c.label || '').trim().toLowerCase() === 'cargos de tarjeta');
  if (hit) return hit[0];
  const id = S.txnCategories.card_fees ? uid() : 'card_fees';
  S.txnCategories[id] = { label: 'Cargos de tarjeta', icon: '💳', color: '#16B364', section: 'finanzas' };
  _invalidateCatCache();
  return id;
}
// [Coincide] (conBanco falso) o [Guardar] con el total del banco. Igual al del Centro = conciliado; distinto = ajuste por la diferencia
// dentro de ese resumen: lo que vence ese día pasa a ser el número del banco.
function ccConciliar(cardId, conBanco) {
  const card = (S.cards || []).find(c => c.id === cardId);
  const d = card && _ccConcilDatos(card, getActiveDate());
  if (!d) { _ccConcilEdit.delete(cardId); renderCardsOverlay(); return; }
  const mes = _ccMesDe(d.key);
  let dif = 0;
  if (conBanco) {
    const el = document.getElementById('ccConcilIn-' + cardId), raw = el ? el.value.trim() : '', b = _ccMontoAR(raw);
    if (raw === '' || !isFinite(b) || b < 0 || !_ccTwoDecimals(b)) { showToast('Escribí lo que el banco dice que tenés que pagar, en pesos (ej.: 101.310,50)', 4000); return; }
    dif = _ccRound(b - d.total);
    // Red contra un número mal escrito o mal leído (cualquier banco): una diferencia grande se muestra tal como se leyó y se pregunta.
    if (Math.abs(dif) > 1000 && Math.abs(dif) > d.total * 0.2
      && !confirm(`Leí ${_ccPesos(b)} como lo que dice el banco para ${mes}. El Centro calcula ${_ccPesos(d.total)}: la diferencia es ${_ccSigno(dif)}, bastante grande. ¿Lo anoto igual?`)) return;
  }
  // Resumen ya vencido y sin pago registrado: lo que se suma se pagaría solo en este momento. Se pregunta antes.
  const acc = card.payAccountId && (S.accounts || []).find(a => a.id === card.payAccountId);
  const key = `auto:${card.id}:${d.dueDate}`;
  if (dif > 0 && acc && d.dueDate <= getActiveDate() && !(S.cardPayments || []).some(p => p && (p.key === key || p.id === key))
    && !confirm(`El resumen de ${mes} ya venció: la diferencia (${_ccSigno(dif)}) se paga sola ahora desde "${acc.name}". ¿Seguir?`)) return;
  _ccConcilEdit.delete(cardId);
  if (!dif) {
    card.conciliados = [...(Array.isArray(card.conciliados) ? card.conciliados : []), d.key].slice(-24);
    saveState(); renderFinanzasTab();
    showToast(`Resumen de ${mes} conciliado: coincide con el del banco`, 3500);
    return;
  }
  if (!Array.isArray(S.cardCharges)) S.cardCharges = [];
  S.cardCharges.push({ id: uid(), cardId, date: d.dia, amount: dif, mode: 'now1', category: dif > 0 ? _ccCategoriaCargos() : '',
    name: `Ajuste resumen ${mes}`, ajuste: 'resumen', resumen: d.key });
  materializeCardExpenses(); snapshotNW(); saveState(); renderFinanzasTab();
  showToast(`Ajuste de ${_ccSigno(dif)} en el resumen de ${mes}: el ${_ccDate(d.dueDate)} vencen ${_ccPesos(_ccRound(d.total + dif))}. `
    + (dif > 0 ? `Cuenta como gasto de ${mes} (Cargos de tarjeta).` : 'Baja lo que debés; el balance no cambia.'), 6000);
}

// Un ajuste se deshace solo mientras su resumen no se pagó ni venció: después, deshacerlo descuadraría ese pago (o se cobraría solo
// en ese momento). Devuelve 'pagado', 'vencido' o '' (se puede deshacer).
function _ccAjusteCerrado(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const q = card && CMTarjetas.installmentSchedule(card, ch)[0];
  if (!q) return 'vencido';
  if ((S.cardPayments || []).some(p => p && p.key === `auto:${ch.cardId}:${q.dueDate}` && !p.anulado)) return 'pagado';
  return q.dueDate <= getActiveDate() ? 'vencido' : '';
}
function _ccAjusteHtml(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const q = card ? CMTarjetas.installmentSchedule(card, ch)[0] : null;
  const orig = ch.ajuste === 'compra' ? (S.cardCharges || []).find(c => c && c.id === ch.ref) : null;
  const que = ch.ajuste === 'resumen'
    ? `Diferencia con el resumen del banco: ${ch.amount > 0 ? `gasto de ${_ccMonthLabel(ch.resumen)} (Cargos de tarjeta)` : 'baja lo que debés, no es gasto'}`
    : `Corrige el monto de «${escHtml(orig ? orig.name || 'Compra con tarjeta' : 'una compra borrada')}»${orig && orig.montoCorregido > 0 ? ` (de ${_ccPesos(orig.amount)} a ${_ccPesos(orig.montoCorregido)})` : ''}`;
  const cerrado = _ccAjusteCerrado(ch);
  const btn = cerrado ? '' : `<button type="button" class="btn btn-ghost btn-sm cc-pay-undo" onclick="undoCcAjuste('${escHtml(ch.id)}')" aria-label="Deshacer ${escHtml(ch.name || 'el ajuste')}">Deshacer</button>`;
  return `<div class="cc-chg cc-ajuste" data-charge-id="${escHtml(ch.id)}">
    <div class="cc-chg-head"><div class="cc-chg-name">${escHtml(ch.name || 'Ajuste')}</div><div class="cc-chg-amt">${_ccSigno(ch.amount)}</div>${btn}</div>
    <div class="cc-meta">${escHtml(card ? card.name : 'Tarjeta eliminada')} · Ajuste${q ? ` · resumen que vence el ${_ccDate(q.dueDate)}` : ''}${cerrado ? ` · ya ${cerrado === 'pagado' ? 'se pagó' : 'venció'}` : ''}</div>
    <div class="cc-meta">${que}. No mueve plata de tus cuentas.</div>
  </div>`;
}
// Gasto de una compra corregida: su monto más sus ajustes (montoCorregido); sin ajustes, el de siempre. Rehace sus gastos por mes.
function _ccRecalcCorregido(chId) {
  const o = (S.cardCharges || []).find(c => c && c.id === chId);
  if (!o) return;
  const d = _ccAjustesDe(chId).reduce((s, a) => s + Math.round(a.amount * 100), 0);
  if (d) o.montoCorregido = (Math.round(o.amount * 100) + d) / 100; else delete o.montoCorregido;
  const meses = CMTarjetas.expenseSchedule(o), marcas = _marcasTomar(`cc:${o.id}:`, meses);
  S.transactions = (S.transactions || []).filter(t => t.cardChargeId !== o.id);
  materializeCardExpenses();
  _marcasReponer(marcas, o, `cc:${o.id}:`, meses);
}
function undoCcAjuste(id) {
  const ch = (S.cardCharges || []).find(c => c && c.id === id && c.ajuste);
  if (!ch) return;
  if (_ccAjusteCerrado(ch)) { showToast('Ese resumen ya se pagó o ya venció: el ajuste no se puede deshacer. Si estaba mal, corregilo en el resumen siguiente.', 6000); return; }
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  let msg = `¿Deshacer "${ch.name || 'Ajuste'}" (${_ccSigno(ch.amount)})? Lo que debés en ${card ? card.name : 'la tarjeta'} ${ch.amount > 0 ? 'baja' : 'sube'} ${_ccPesos(Math.abs(ch.amount))}.`;
  if (ch.ajuste === 'resumen' && ch.amount > 0) msg += ` Sale del gasto de ${_ccMonthLabel(ch.resumen)}.`;
  if (ch.ajuste === 'compra') msg += ' El gasto de la compra vuelve a su monto anterior.';
  if (!confirm(msg + ' No se mueve plata de tus cuentas.')) return;
  S.cardCharges = S.cardCharges.filter(c => c !== ch);
  S.transactions = (S.transactions || []).filter(t => t.cardChargeId !== ch.id);
  if (ch.ajuste === 'compra') _ccRecalcCorregido(ch.ref);
  materializeCardExpenses(); snapshotNW(); saveState(); renderFinanzasTab();
  showToast('Ajuste deshecho', 3000);
}

// Lista "Pagos" de cada tarjeta (pestaña Tarjetas): fecha, monto, cuenta y si fue automático o a mano, con Deshacer.
const _ccPagosAbiertos = new Set();   // qué listas quedaron abiertas (se redibuja todo el panel en cada cambio)
function _ccPagosToggle(el) { if (el.open) _ccPagosAbiertos.add(el.dataset.cardId); else _ccPagosAbiertos.delete(el.dataset.cardId); }
function _ccPagoTipo(p) {
  if (p.kind === 'refund') return 'Reintegro';
  if (p.anulado && p.noCobrado) return 'Venció antes de elegir la cuenta de pago';
  if (String(p.key || '').startsWith('auto:')) return p.via === 'cuotas' ? 'Desde Cuotas' : 'Automático';
  return p.favor ? 'A favor (compra borrada)' : 'A mano';
}
function _ccPagosHtml(card) {
  const pays = (S.cardPayments || []).filter(p => p && p.cardId === card.id && (+p.amount > 0 || p.anulado))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const accName = id => { const a = (S.accounts || []).find(x => x.id === id); return a ? a.name : (id ? 'cuenta borrada' : 'sin cuenta'); };
  const rows = pays.map(p => {
    const viejo = window.CMTarjetas && !CMTarjetas.paymentCounts(card, p);
    const sub = p.kind === 'refund' ? 'Reintegro de una compra · se quita desde la compra'
      : `${_ccPagoTipo(p)} · ${escHtml(accName(p.accountId))}${viejo ? ' · anterior al arranque' : ''}`;
    const btn = p.anulado || p.kind === 'refund' || viejo ? ''
      : `<button type="button" class="btn btn-ghost btn-sm cc-pay-undo" onclick="undoCardPayment('${escHtml(p.id)}')" aria-label="Deshacer el pago del ${_ccDate(p.date)} de ${_ccPesos(p.amount)}">Deshacer</button>`;
    return `<li class="cc-pay${p.anulado ? ' cc-pay-off' : ''}" data-pay-id="${escHtml(p.id)}">
      <div class="cc-pay-txt"><div class="cc-pay-main"><span>${_ccDate(p.date)}</span><b>${p.anulado ? (p.noCobrado ? 'No cobrado' : 'Deshecho') : _ccPesos(p.amount)}</b></div><div class="cc-pay-sub">${sub}</div></div>${btn}</li>`;
  }).join('');
  return `<details class="cc-pays" data-card-id="${escHtml(card.id)}"${_ccPagosAbiertos.has(card.id) ? ' open' : ''} ontoggle="_ccPagosToggle(this)">
    <summary>Pagos${pays.length ? ` (${pays.length})` : ''}</summary>
    <div class="cc-pays-bar"><button type="button" class="btn btn-ghost btn-sm" onclick="openCardPaymentModal('${escHtml(card.id)}')">Registrar pago</button></div>
    ${rows ? `<ul class="cc-pay-list">${rows}</ul>` : '<p class="cc-hint">Todavía no hay pagos de esta tarjeta.</p>'}
  </details>`;
}

// Deshacer un pago de resumen. A mano: la plata vuelve a su cuenta y el pago se borra. Automático: la plata vuelve y el pago
// queda en $0 marcado anulado (no se borra: si no, se cobraría solo de nuevo); ese vencimiento vuelve a figurar pendiente.
// Uno hecho desde Cuotas que todavía no venció se borra, como el deshacer de Cuotas: se paga solo el día del vencimiento.
function undoCardPayment(id) {
  const p = (S.cardPayments || []).find(x => x && x.id === id);
  if (!p || p.anulado || !(+p.amount > 0)) return;
  const card = (S.cards || []).find(c => c.id === p.cardId);
  if (p.kind === 'refund') { showToast('Este reintegro se quita desde su compra (editala o borrala)', 4500); return; }
  if (card && window.CMTarjetas && !CMTarjetas.paymentCounts(card, p)) { showToast('Ese pago es anterior al arranque de la tarjeta: ya está en el saldo de arranque', 4500); return; }
  const auto = String(p.key || '').startsWith('auto:');
  const today = getActiveDate();
  const borrar = !auto || (p.via === 'cuotas' && p.date > today);
  const acc = _ccAccounts().find(a => a.id === p.accountId);
  let msg = `¿Deshacer el pago del ${_ccDate(p.date)} de ${_ccPesos(p.amount)}?`;
  msg += acc ? ` Los ${_ccPesos(p.amount)} vuelven a "${acc.name}".`
    : `\n\nOjo: la cuenta de ese pago ya no existe (o ya no es en pesos), así que la plata NO vuelve a ninguna cuenta. Si hace falta, ajustá el saldo a mano.`;
  msg += !auto ? `\n\nLo que debés en ${card ? card.name : 'la tarjeta'} sube ${_ccPesos(p.amount)}.`
    : borrar ? `\n\nEl resumen del ${_ccDate(p.date)} se va a pagar solo ese día, como cualquier otro.`
    : `\n\nEl vencimiento del ${_ccDate(p.date)} vuelve a figurar sin pagar y NO se cobra solo: cuando lo pagues, registralo con "Registrar pago de resumen".`;
  if (!confirm(msg)) return;
  const monto = p.amount;
  if (acc) acc.balance = _ccRound(acc.balance + monto);
  if (borrar) S.cardPayments = S.cardPayments.filter(x => x !== p);
  else { p.amount = 0; p.anulado = true; }
  snapshotNW(); saveState(); renderFinanzasTab();
  if (window.CMCuotas && document.getElementById('cq-host')) CMCuotas.render();
  showToast(acc ? `Pago deshecho: ${_ccPesos(monto)} volvieron a "${acc.name}"` : 'Pago deshecho (la plata no volvió a ninguna cuenta)', 4500);
}

// ── Deuda y flujo (etapa 10) ──
// Deuda = crédito usado total (calcCreditUsed). Ingreso mensual promedio = promedio de los ingresos de los 3 meses
// cerrados anteriores al actual; solo cuentan los meses de esa ventana que tienen ingresos. El mes en curso nunca entra.
// Todo en pesos: se ignoran los movimientos en otra moneda. Solo se muestran números calculados (ningún texto del usuario).
const _dfIsPeso = (t) => !t.currency || t.currency === 'ARS';
const _dfNum = (n) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const _dfMonthsTxt = (n) => `${_dfNum(n)} ${Math.abs(n - 1) < 0.05 ? 'mes' : 'meses'}`;
function _dfClosedMonths(today, count) {
  let y = +today.slice(0, 4), m = +today.slice(5, 7);
  const out = [];
  for (let i = 0; i < count; i++) {
    m--; if (m < 1) { m = 12; y--; }
    out.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return out;
}
function dfIncomeAverage(today) {
  const win = _dfClosedMonths(today, 3);
  const byMonth = {};
  (Array.isArray(S.transactions) ? S.transactions : []).forEach(t => {
    if (!t || t.type !== 'income' || t.refundOf || !t.date || !_dfIsPeso(t)) return;   // un reintegro no es ingreso (reintegros.js)
    const mk = String(t.date).slice(0, 7);
    if (win.includes(mk)) byMonth[mk] = (byMonth[mk] || 0) + (+t.amount || 0);
  });
  const vals = win.map(mk => byMonth[mk]).filter(v => v > 0);
  const n = vals.length;
  return { n, avg: n ? _ccRound(vals.reduce((s, v) => s + v, 0) / n) : 0 };
}
// Ingresos y gastos del mes en curso hasta hoy.
function dfMonthFlow(today) {
  const mk = today.slice(0, 7), day = +today.slice(8, 10);
  const side = { count: 0, total: 0 };
  const res = { day, income: { ...side }, expense: { ...side } };
  (Array.isArray(S.transactions) ? S.transactions : []).forEach(t => {
    if (!t || !t.date || !_dfIsPeso(t) || String(t.date).slice(0, 7) !== mk || t.date > today) return;
    if (t.refundOf) return;   // un reintegro no es ingreso: resta del gasto de su compra (abajo)
    const bucket = t.type === 'income' ? res.income : t.type === 'expense' ? res.expense : null;
    if (!bucket) return;
    bucket.count++; bucket.total += (+t.amount || 0);
  });
  if (window.CMReintegros) {
    const vivas = new Set((S.transactions || []).map(t => t && t.id));
    CMReintegros.partes(S).forEach(p => { if (vivas.has(p.txnId) && p.month === mk && p.date <= today) res.expense.total -= p.cents / 100; });
  }
  res.income.total = _ccRound(res.income.total); res.expense.total = _ccRound(res.expense.total);
  return res;
}

function _dfDebtIncomeHtml(debt, today) {
  const inc = dfIncomeAverage(today);
  let body;
  if (debt <= 0) {
    body = '<div class="df-big">Sin deuda</div><div class="df-sub">No tenés crédito usado en las tarjetas.</div>';
  } else if (!inc.n) {
    body = `<div class="df-big">Sin datos suficientes</div>
      <div class="df-sub">Para esta cuenta hace falta al menos un mes cerrado con ingresos cargados. Deuda actual: <b>${_creditPesos(debt)}</b>.</div>`;
  } else {
    const ratio = debt / inc.avg, pct = Math.round(ratio * 100);
    const R = 28, C = 2 * Math.PI * R, off = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
    body = `<div class="df-ratio">
      <svg class="df-ring" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="La deuda equivale al ${pct}% de un mes de ingresos">
        <circle class="df-ring-track" cx="32" cy="32" r="${R}" fill="none" stroke-width="6"/>
        <circle class="df-ring-prog" cx="32" cy="32" r="${R}" fill="none" stroke-width="6" stroke-linecap="round"
          stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 32 32)"/>
        <text x="32" y="32" text-anchor="middle" dominant-baseline="central" class="df-ring-txt">${pct > 999 ? '999%+' : pct + '%'}</text>
      </svg>
      <div class="df-ratio-txt">
        <div class="df-big" id="dfDebtMonths">Tu deuda equivale a ${_dfMonthsTxt(ratio)} de ingresos</div>
        <div class="df-sub"><b id="dfDebtPct">${pct}%</b> de un mes de ingresos</div>
      </div>
    </div>
    <div class="df-nums">
      <span>Deuda <b>${_creditPesos(debt)}</b></span>
      <span>Ingreso mensual promedio <b>${_creditPesos(inc.avg)}</b></span>
    </div>
    <div class="df-sub" id="dfDebtBasis">Según el promedio de ${inc.n} ${inc.n === 1 ? 'mes cerrado' : 'meses cerrados'}.</div>`;
  }
  return `<div class="df-block" id="dfDebtIncome"><div class="df-h">Deuda sobre ingresos</div>${body}</div>`;
}

function _dfNetDebtHtml(debt) {
  const nw = calcNetWorth();
  let body;
  if (debt <= 0) {
    body = '<div class="df-big">Sin deuda</div>';
  } else if (nw > 0) {
    const r = nw / debt;
    body = `<div class="df-big">Tu patrimonio equivale a ${Math.abs(r - 1) < 0.05 ? '1 vez' : _dfNum(r) + ' veces'} tu deuda</div>
      <div class="df-nums"><span>Patrimonio <b>${_creditPesos(nw)}</b></span><span>Deuda <b>${_creditPesos(debt)}</b></span></div>`;
  } else {
    body = `<div class="df-big df-neg">Tu patrimonio es ${nw < 0 ? 'negativo' : 'cero'}: ${_creditPesos(nw)}</div>
      <div class="df-sub">No alcanza para cubrir la deuda de <b>${_creditPesos(debt)}</b>.</div>`;
  }
  return `<div class="df-block" id="dfNetDebt"><div class="df-h">Patrimonio sobre deuda</div>${body}</div>`;
}

function _dfFlowHtml(today) {
  const f = dfMonthFlow(today);
  const mo = _CC_MONTHS[+today.slice(5, 7) - 1];
  if (!f.income.count && !f.expense.count) {
    return `<div class="df-block" id="dfFlow"><div class="df-big">Sin movimientos este mes</div>
      <div class="df-sub">Cuando cargues ingresos o gastos de ${mo}, vas a ver acá el resumen.</div></div>`;
  }
  const avgDay = (s) => _creditPesos(Math.round(s.total / f.day));
  const avgRec = (s) => (s.count ? _creditPesos(Math.round(s.total / s.count)) : '—');
  const flow = _ccRound(f.income.total - f.expense.total);
  const flowTxt = (flow > 0 ? '+' : '') + _creditPesos(flow);
  const flowMsg = flow > 0 ? 'Entró más de lo que salió' : flow < 0 ? 'Salió más de lo que entró' : 'Entró lo mismo que salió';
  return `<div class="df-block" id="dfFlow">
    <div class="df-sub">Del 1 al ${f.day} de ${mo}${f.day === 1 ? ' (1 día)' : ` (${f.day} días)`}.</div>
    <table class="df-table" id="dfFlowTable">
      <thead><tr><th scope="col"><span class="sr-only">Concepto</span></th><th scope="col">Ingreso</th><th scope="col">Gasto</th></tr></thead>
      <tbody>
        <tr><th scope="row">Cantidad de registros</th><td>${f.income.count}</td><td>${f.expense.count}</td></tr>
        <tr><th scope="row">Promedio por día</th><td>${avgDay(f.income)}</td><td>${avgDay(f.expense)}</td></tr>
        <tr><th scope="row">Promedio por registro</th><td>${avgRec(f.income)}</td><td>${avgRec(f.expense)}</td></tr>
        <tr class="df-total"><th scope="row">Total</th><td>${_creditPesos(f.income.total)}</td><td>${_creditPesos(f.expense.total)}</td></tr>
      </tbody>
    </table>
    <div class="df-flow" id="dfFlowNet"><span>Flujo de efectivo</span><b>${flowTxt}</b></div>
    <div class="df-sub">${flowMsg}.</div></div>`;
}

function renderDebtFlow() {
  const el = document.getElementById('debtFlowBody');
  if (!el) return;
  const today = getActiveDate();
  const debt = calcCreditUsed();
  el.innerHTML = _dfDebtIncomeHtml(debt, today) + _dfNetDebtHtml(debt);
}

// "Flujo del mes": bloque plegable dentro de Movimientos (mismos números de siempre).
function renderMonthFlow() {
  const el = document.getElementById('txnFlowBody');
  if (el) el.innerHTML = _dfFlowHtml(getActiveDate());
}

// Cambiar el cierre/vencimiento de una tarjeta con compras movería todas sus cuotas de fecha.
function _cardHasCharges(cardId) {
  return !!cardId && (S.cardCharges || []).some(ch => ch && ch.cardId === cardId);
}

// Tarjeta en la forma que se combina (ver _combinarEdicion). «Lo que debés» ya se escribe solo si se cambió.
const _tjForma = (name, limit, closeDay, dueDay, planZ, payAccountId) => ({ name, limit, closeDay, dueDay, planZ, payAccountId });
const _tjDeS = c => _tjForma(c.name, c.limit, c.closeDay, c.dueDay, !!c.planZ, c.payAccountId || '');
function _tjLeer() {
  const g = id => document.getElementById(id);
  return _tjForma(g('cardName').value.trim(), Math.round((montoVal('cardLimit') || 0) * 100) / 100, Number(g('cardCloseDay').value), Number(g('cardDueDay').value), g('cardPlanZ').checked, g('cardPayAccount').value);
}
let _tjEdit = null;   // { orig, base } de la tarjeta abierta

function openCardModal(id) {
  const c = id ? (S.cards || []).find(x => x.id === id) : null;
  document.getElementById('cardId').value = c ? c.id : '';
  document.getElementById('cardModalTitle').textContent = c ? 'Editar tarjeta' : 'Agregar tarjeta';
  document.getElementById('cardName').value = c ? c.name : '';
  document.getElementById('cardLimit').value = c ? montoTxt(c.limit) : '';
  document.getElementById('cardCloseDay').value = c ? c.closeDay : '';
  document.getElementById('cardDueDay').value = c ? c.dueDay : '';
  // Al editar se muestra lo que la tarjeta debe HOY (cardUsed), no el saldo de apertura; saveCard solo ajusta si el usuario lo cambió.
  const usedHoy = c ? cardUsed(c) : '';
  document.getElementById('cardOpeningUsed').value = montoTxt(usedHoy);
  document.getElementById('cardOpeningUsed').dataset.shown = String(usedHoy);
  document.getElementById('cardOpeningUsedLabel').textContent = c ? 'Lo que debés hoy en esta tarjeta' : 'Lo que ya usaste hoy (queda pendiente de pago)';
  document.getElementById('cardOpeningUsedHelp').style.display = c ? '' : 'none';
  document.getElementById('cardPlanZ').checked = !!(c && c.planZ);
  document.getElementById('cardPayAccount').innerHTML = _ccAccountOptions(c && c.payAccountId, '— Todavía no elijo —');
  document.getElementById('cardErr').textContent = '';
  const locked = !!c && _cardHasCharges(c.id);
  document.getElementById('cardCloseDay').disabled = locked;
  document.getElementById('cardDueDay').disabled = locked;
  document.getElementById('cardCycleNote').style.display = locked ? '' : 'none';
  _tjEdit = c ? { orig: _tjDeS(c), base: _tjLeer() } : null;
  openModal('modal-card');
}

function saveCard() {
  const err = (m) => { document.getElementById('cardErr').textContent = m; };
  const name = document.getElementById('cardName').value.trim();
  if (montoMalo(['cardLimit', 'cardOpeningUsed'])) return;
  const limit = montoVal('cardLimit');
  const closeDay = Number(document.getElementById('cardCloseDay').value);
  const dueDay = Number(document.getElementById('cardDueDay').value);
  const usedRaw = document.getElementById('cardOpeningUsed').value.trim();
  let openingUsed = usedRaw === '' ? 0 : parseMonto(usedRaw);
  let payAccountId = document.getElementById('cardPayAccount').value;
  let planZ = document.getElementById('cardPlanZ').checked;
  const okDay = (d) => Number.isInteger(d) && d >= 1 && d <= 31;
  if (!name) return err('Escribí el nombre de la tarjeta');
  if (!(limit > 0) || !isFinite(limit)) return err('El límite tiene que ser mayor a cero');
  if (!okDay(closeDay)) return err('El día de cierre tiene que ser un número del 1 al 31');
  if (!okDay(dueDay)) return err('El día de vencimiento tiene que ser un número del 1 al 31');
  if (!isFinite(openingUsed)) return err('Escribí un número en lo que debés hoy');
  if (!Array.isArray(S.cards)) S.cards = [];
  const id = document.getElementById('cardId').value;
  const prev = id ? S.cards.find(c => c.id === id) : null;
  if (id && !prev) { showToast('Esta tarjeta se borró en el otro equipo', 5000); return; }   // ventana-tarjeta-solo-lo-cambiado
  if (prev) {
    // Editar: el campo es lo que se debe hoy. Solo si el usuario lo cambió se ajusta la apertura para que cardUsed quede en lo escrito
    // (puede quedar negativa; así se corrige un usado negativo). Si no, openingUsed no se toca.
    const shown = document.getElementById('cardOpeningUsed').dataset.shown;
    const sameAsShown = usedRaw === '' || shown !== undefined && Math.round(openingUsed * 100) === Math.round(Number(shown || 0) * 100);
    openingUsed = sameAsShown ? (+prev.openingUsed || 0) : (+prev.openingUsed || 0) + openingUsed - cardUsed(prev);
  } else if (!(openingUsed >= 0)) return err('Lo que ya usaste no puede ser negativo');
  const data = { name, limit: Math.round(limit * 100) / 100, closeDay, dueDay, openingUsed: Math.round(openingUsed * 100) / 100 };
  const existing = prev;
  if (existing) {   // solo lo cambiado en la ventana; lo demás, como está ahora
    const ed = _combinarEdicion(_tjEdit.orig, _tjDeS(existing), _tjEdit.base, _tjLeer());
    Object.assign(data, { name: ed.name, limit: ed.limit, closeDay: ed.closeDay, dueDay: ed.dueDay });
    planZ = ed.planZ; payAccountId = ed.payAccountId;
  }
  if (existing && _cardHasCharges(existing.id) && (data.closeDay !== existing.closeDay || data.dueDay !== existing.dueDay)) {
    return err('No se pueden cambiar el cierre ni el vencimiento mientras la tarjeta tenga compras cargadas. Borrá las compras o creá una tarjeta nueva.');
  }
  // Vencimientos anteriores a hoy que se cobrarían de golpe al elegir (o cambiar) la cuenta de pago: se pregunta antes.
  // "No" = quedan vencidos sin pagar y no se cobran solos (un registro anulado por vencimiento, como el de Deshacer).
  const payAcc = payAccountId && (S.accounts || []).find(a => a.id === payAccountId);
  const vencidos = existing && payAcc ? _ccVencidosACobrar({ ...existing, ...data, payAccountId }) : [];
  let cobrarVencidos = true;
  if (vencidos.length) {
    const n = vencidos.length, total = _ccRound(vencidos.reduce((s, d) => s + d.amount, 0));
    const lista = vencidos.slice(0, 6).map(d => `· ${_ccDate(d.dueDate)}: ${_ccPesos(d.amount)}`).join('\n') + (n > 6 ? `\n· y ${n - 6} más` : '');
    cobrarVencidos = confirm(`"${data.name}" tiene ${n === 1 ? 'un vencimiento anterior a hoy' : `${n} vencimientos anteriores a hoy`} sin pagar:\n${lista}\nTotal: ${_ccPesos(total)}\n\n`
      + `¿Los pagamos ahora desde "${payAcc.name}"?\n\nAceptar: se descuentan ${_ccPesos(total)} de esa cuenta.\n`
      + `Cancelar: la cuenta de pago se guarda igual, pero ${n === 1 ? 'ese vencimiento queda' : 'esos vencimientos quedan'} sin pagar y no se cobran solos (cuando los pagues, registralo con "Registrar pago de resumen").`);
  }
  if (existing) {
    Object.assign(existing, data);
    if (planZ) existing.planZ = true; else delete existing.planZ;
    if (payAccountId) existing.payAccountId = payAccountId; else delete existing.payAccountId;
    if (!cobrarVencidos) {
      if (!Array.isArray(S.cardPayments)) S.cardPayments = [];
      vencidos.forEach(d => {
        const key = `auto:${existing.id}:${d.dueDate}`;
        S.cardPayments.push({ id: key, key, cardId: existing.id, date: d.dueDate, amount: 0, accountId: payAccountId, kind: 'auto', anulado: true, noCobrado: true });
      });
    }
  } else {
    S.cards.push({ id: uid(), ...data, ...(planZ ? { planZ: true } : {}), ...(payAccountId ? { payAccountId } : {}) });
  }
  snapshotNW(); saveState(); renderFinanzasTab(); closeModal('modal-card');
  showToast(existing ? 'Tarjeta actualizada' : 'Tarjeta agregada');
}

function deleteCard(id) {
  const c = (S.cards || []).find(x => x.id === id);
  if (!c) return;
  // Con deuda (o plata a favor) no se borra: el patrimonio cambiaría sin que nada se haya pagado.
  const used = cardUsed(c);
  if (Math.round(used * 100) !== 0) {
    showToast(used > 0
      ? `No se puede borrar "${c.name}": todavía debés ${_ccPesos(used)}. Pagalo con "Registrar pago de resumen" (o, si ese número está mal, corregilo en Editar → Lo que debés hoy) y después borrala.`
      : `No se puede borrar "${c.name}": tenés ${_ccPesos(-used)} a favor en esta tarjeta. Si ese número está mal, corregilo en Editar → Lo que debés hoy (dejalo en 0) y después borrala.`, 8000);
    return;
  }
  const nDues = (S.cardDues || []).filter(d => d && d.cardId === id).length;
  if (!confirm(`¿Eliminar la tarjeta "${c.name}"?` + (nDues ? ` También se ${nDues === 1 ? 'borra el vencimiento' : `borran los ${nDues} vencimientos`} de lo ya usado que cargaste.` : ''))) return;
  S.cards = S.cards.filter(x => x.id !== id);
  if (nDues) S.cardDues = S.cardDues.filter(d => !(d && d.cardId === id));
  snapshotNW(); saveState(); renderFinanzasTab();
}

// ── Arranque de una tarjeta (foto de hoy) ──
// Se corre una vez desde la consola, con los números que da el usuario (nada está hardcodeado):
//   cardArranque('Nombre o id', { usado: 123456.78, meses: { 'YYYY-MM-DD': monto, ... }, permitirDiferencia?: true })
// `usado` = lo que debe hoy la tarjeta (queda en openingUsed). `meses` = lo que vence cada día de vencimiento de la tarjeta
// (cronograma base, va a S.cardDues y reemplaza TODO lo anterior de esa tarjeta). Los meses tienen que sumar el usado (en centavos):
// si no, devuelve { error } sin cargar nada, salvo con permitirDiferencia: true (parte del usado sin fecha), y entonces el resumen
// trae `diferencia` = usado − Σ meses. Desde ese momento (resetAt) solo cuentan
// los cargos y pagos registrados después (ver tarjetas-motor.js). Las compras y pagos anteriores quedan como historial.
// Si algo no valida no cambia nada y devuelve { error }. Se puede volver a correr: reemplaza el arranque anterior.
function cardArranque(nombreOId, opts) {
  const err = (m) => ({ error: m });
  if (!window.CMTarjetas || !Array.isArray(S.cards)) return err('Tarjetas no disponibles.');
  const ref = String(nombreOId == null ? '' : nombreOId).trim(), low = ref.toLowerCase();
  if (!ref) return err('Falta la tarjeta (nombre o id).');
  let card = S.cards.find(c => c && c.id === ref);
  if (!card) {
    const byName = S.cards.filter(c => c && typeof c.name === 'string' && c.name.trim().toLowerCase() === low);
    if (byName.length > 1) return err(`Hay más de una tarjeta llamada "${ref}": usá el id.`);
    card = byName[0];
  }
  if (!card) return err(`No existe la tarjeta "${ref}".`);
  if (!opts || typeof opts !== 'object') return err('Falta { usado, meses }.');
  const usado = opts.usado;
  if (typeof usado !== 'number' || !isFinite(usado) || usado < 0) return err('"usado" tiene que ser un número mayor o igual a 0.');
  if (!_ccTwoDecimals(usado)) return err('"usado" puede tener como máximo 2 decimales.');
  const meses = opts.meses == null ? {} : opts.meses;
  if (typeof meses !== 'object' || Array.isArray(meses)) return err('"meses" tiene que ser un objeto { \'YYYY-MM-DD\': monto }.');
  const today = getActiveDate();
  const fechas = Object.keys(meses).sort();
  for (const due of fechas) {
    const v = CMTarjetas.validateDue(card, { cardId: card.id, due, amount: meses[due] });
    if (!v.ok) return err(`${due}: ${v.error}`);
    if (due < today) return err(`${due}: ese vencimiento ya pasó. Cargá solo vencimientos de hoy en adelante.`);
  }
  // Los meses tienen que sumar exactamente el usado (en centavos): si no, el calendario y el Usado quedarían desparejos.
  const sumC = fechas.reduce((s, due) => s + Math.round(meses[due] * 100), 0), usadoC = Math.round(usado * 100);
  const diferencia = _ccRound((usadoC - sumC) / 100);
  if (usadoC !== sumC && opts.permitirDiferencia !== true) {
    return err(`Los meses suman ${_ccPesos(_ccRound(sumC / 100))} y el usado es ${_ccPesos(usado)}: diferencia ${_ccPesos(Math.abs(diferencia))}.`);
  }
  const now = Date.now();
  card.resetAt = now; card.resetDay = today; card.openingUsed = usado;
  S.cardDues = (Array.isArray(S.cardDues) ? S.cardDues : []).filter(d => !(d && d.cardId === card.id));
  fechas.forEach(due => S.cardDues.push({ id: `cd:${card.id}:${due}`, cardId: card.id, due, amount: meses[due], setAt: today, setAtTs: now }));
  snapshotNW(); saveState(); renderFinanzasTab();
  const res = { tarjeta: card.name, usado: cardUsed(card), meses: { ...meses } };
  if (diferencia !== 0) res.diferencia = diferencia;   // solo con permitirDiferencia: usado − Σ meses (parte del usado sin fecha)
  return res;
}

// ── Compra con tarjeta (dentro del formulario de Movimientos) ──
// El medio de pago de un gasto puede ser una cuenta o una tarjeta (valor "card:<id>"). Al elegir tarjeta
// aparece #txnCardPanel con las modalidades; fecha de compra, monto, descripción y categoría salen del formulario.
const _TXN_CARD_PREFIX = 'card:';
const _txnPayCardId = () => {
  const el = document.getElementById('txnAccount');
  const v = el ? el.value : '';
  return v.startsWith(_TXN_CARD_PREFIX) ? v.slice(_TXN_CARD_PREFIX.length) : null;
};

// Opciones del medio de pago: cuentas (como siempre, más efectivo) y, solo en gastos, una por tarjeta.
// Las mismas cuentas para el alta y para la edición de un movimiento (la edición no ofrece tarjetas).
function _txnAccountOptionsHtml(cards) {
  const accs = (S.accounts || []).filter(a => a.type === 'invest' || (a.type !== 'prestamo' && acctIsCash(a)));
  return '<option value="">— Ninguna —</option>'
    + accs.map(a => `<option value="${escHtml(a.id)}">${a.icon || '🏦'} ${escHtml(a.name)}</option>`).join('')
    + '<option value="prestamos_amorcito">💙 Prestamos amorcito</option>'
    + (cards || []).map(c => `<option value="${_TXN_CARD_PREFIX}${escHtml(c.id)}">💳 ${escHtml(c.name)}</option>`).join('');
}

function fillTxnPaymentSelect(selected) {
  const sel = document.getElementById('txnAccount');
  if (!sel) return;
  const expense = document.getElementById('txnType').value === 'expense';
  sel.innerHTML = _txnAccountOptionsHtml(expense ? (S.cards || []) : []);
  sel.value = [...sel.options].some(o => o.value === selected) ? selected : '';
}

// Último medio de pago usado en un gasto nuevo (cuenta o tarjeta): el formulario de alta lo preselecciona.
const _TXN_LAST_ACC_KEY = 'cm_lastTxnAccount';
function _rememberTxnAccount() {
  try { localStorage.setItem(_TXN_LAST_ACC_KEY, document.getElementById('txnAccount').value); } catch (e) {}
}
function _lastTxnAccount() {
  try { return localStorage.getItem(_TXN_LAST_ACC_KEY) || ''; } catch (e) { return ''; }
}

// La llama openModal('modal-add-txn'): deja el formulario en su estado inicial (Gasto, pesos, último medio de pago usado).
function initTxnForm() {
  const g = (id) => document.getElementById(id);
  _txnMesAlDia();
  if (_coverTxnEditId) _coverEditOff();   // venía de editar un gasto cubierto: vuelve a modo alta
  if (_txnEditChargeId) {   // venía de editar una compra: vuelve a modo alta y sin los datos de esa compra
    _setTxnEditMode(null);
    g('txnName').value = ''; g('txnAmount').value = '';
    fillTxnCategorySelect('txnCategory', '');
  }
  g('txnType').value = 'expense';
  g('txnCurrency').value = 'ARS';
  fillTxnPaymentSelect(_lastTxnAccount());   // si ese medio ya no existe, queda vacío
  g('ccChDate').value = getActiveDate();
  g('ccChMode').value = 'now1';
  g('ccChInst').value = '3';
  g('ccChMonths').value = '1';
  g('ccChFrom').value = 'cur'; g('ccChFromMes').value = ''; onCcFromChange(true);
  g('ccChZ').checked = false;
  g('ccChToAcc').innerHTML = _ccAccountOptions('', '— Elegí una cuenta —');
  g('ccChErr').textContent = '';
  _coverReset();
  if (typeof repUiReset === 'function') repUiReset('txnRep');   // "Repartir en meses" arranca destildado
  setTxnDiscount(0);   // el formulario siempre arranca en "Sin descuento"
  _mkEstado.txn = { modo: 'auto' };
  onTxnPaymentChange();
  k1Render();
}

function onTxnTypeChange() {
  fillTxnPaymentSelect(document.getElementById('txnAccount').value);
  onTxnPaymentChange();
  k1Render();
}

// ── K1 · «Los de siempre»: fichas y sugerencias que AUTOCOMPLETAN el formulario (nunca guardan solas) ──
// Salen del historial (gastos/ingresos en pesos y compras con tarjeta). Al elegir una se copian descripción, categoría (id), medio de
// pago (id de cuenta o card:<id>) y monto del último movimiento del grupo; todo lo demás queda en su valor por defecto. Solo en alta.
const _K1_DIAS = 60, _K1_FICHAS = 6, _K1_SUG = 4;
let _k1Fichas = [], _k1SugList = [], _k1SugIdx = -1, _k1Timer = null;
const _k1Norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// Grupos del tipo pedido (descripción normalizada + categoría): { name, cat, pay, amount, n, last }, sin límite de fecha si dias es 0.
function _k1Grupos(type, dias) {
  let desde = '';
  if (dias) { const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() - dias); desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const rows = [];
  (S.transactions || []).forEach(t => {
    if (!t || t.type !== type || t.cardChargeId || t.refundOf || t.repartoId || t.pending || (t.currency && t.currency !== 'ARS')) return;
    rows.push({ name: t.name, cat: t.category || '', pay: t.accountId || '', amount: t.discountPct > 0 && t.amountOriginal > 0 ? t.amountOriginal : t.amount, date: t.date });
  });
  if (type === 'expense') (S.cardCharges || []).forEach(c => {
    if (!c || c.ajuste || c.cover || c.mode === 'advance' || !c.cardId) return;
    rows.push({ name: c.name, cat: c.category || '', pay: _TXN_CARD_PREFIX + c.cardId, amount: c.discountPct > 0 && c.amountOriginal > 0 ? c.amountOriginal : c.amount, date: c.date });
  });
  const map = new Map();
  rows.forEach(r => {
    const nm = String(r.name || '').trim();
    if (!nm || !(r.amount > 0) || !r.date || (desde && r.date < desde)) return;
    const k = _k1Norm(nm) + '|' + r.cat, g = map.get(k);
    if (!g) map.set(k, { name: nm, cat: r.cat, pay: r.pay, amount: r.amount, n: 1, last: r.date });
    else { g.n++; if (r.date > g.last) { g.last = r.date; g.name = nm; g.pay = r.pay; g.amount = r.amount; } }
  });
  return [...map.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
}
function _k1CatIcon(id) { const c = id && _liveCatMap()[id]; return c ? c.icon : '💸'; }
function _k1CatLabel(id) { const c = id && _liveCatMap()[id]; return c ? c.label : ''; }
function _k1PayLabel(pay) {
  if (!pay) return '';
  if (pay.startsWith(_TXN_CARD_PREFIX)) { const c = (S.cards || []).find(x => x.id === pay.slice(_TXN_CARD_PREFIX.length)); return c ? c.name : ''; }
  const a = (S.accounts || []).find(x => x.id === pay);
  return a ? a.name : '';
}
function k1Render() {
  const box = document.getElementById('txnK1'); if (!box) return;
  _k1Fichas = _txnEditChargeId ? [] : _k1Grupos(document.getElementById('txnType').value, _K1_DIAS).filter(g => g.n >= 2).slice(0, _K1_FICHAS);
  box.hidden = !_k1Fichas.length;
  box.innerHTML = _k1Fichas.length ? '<div class="txn-k1-t">Los de siempre</div>' + _k1Fichas.map((g, i) =>
    `<button type="button" class="txn-k1-chip" onclick="k1Apply(_k1Fichas[${i}])" title="${escHtml(g.name)}"><span class="txn-k1-n"><i aria-hidden="true">${escHtml(_k1CatIcon(g.cat))}</i><b>${escHtml(g.name)}</b></span><small>${escHtml(fmtMoney(g.amount, 'ARS'))}</small></button>`).join('') : '';
  k1SugHide();
}
function k1SugHide() {
  _k1SugList = []; _k1SugIdx = -1;
  const el = document.getElementById('txnK1Sug'); if (el) { el.hidden = true; el.innerHTML = ''; }
  const inp = document.getElementById('txnName'); if (inp) { inp.removeAttribute('aria-activedescendant'); inp.setAttribute('aria-expanded', 'false'); }
}
function k1Suggest() {
  clearTimeout(_k1Timer);   // un desenfoque anterior (ej. tras autocompletar) no debe esconder la lista nueva
  const el = document.getElementById('txnK1Sug'); if (!el) return;
  const q = _k1Norm(document.getElementById('txnName').value);
  if (_txnEditChargeId || q.length < 2) return k1SugHide();
  const all = _k1Grupos(document.getElementById('txnType').value, 0).filter(g => _k1Norm(g.name).includes(q));
  const pos = g => _k1Norm(g.name).startsWith(q) ? 0 : 1;
  _k1SugList = all.sort((a, b) => pos(a) - pos(b)).slice(0, _K1_SUG);   // sort estable: dentro de cada grupo queda por frecuencia
  _k1SugIdx = _k1SugList.length ? 0 : -1;
  _k1SugPaint();
}
function _k1SugPaint() {
  const el = document.getElementById('txnK1Sug');
  el.hidden = !_k1SugList.length;
  el.innerHTML = _k1SugList.map((g, i) => {
    const meta = [_k1CatLabel(g.cat), _k1PayLabel(g.pay)].filter(Boolean).join(' · ');
    return `<div class="txn-k1-row${i === _k1SugIdx ? ' on' : ''}" role="option" id="txnK1Opt${i}" aria-selected="${i === _k1SugIdx}" onclick="k1Apply(_k1SugList[${i}])"><span class="txn-k1-ic" aria-hidden="true">${escHtml(_k1CatIcon(g.cat))}</span><span class="txn-k1-tx"><b>${escHtml(g.name)}</b>${meta ? `<small>${escHtml(meta)}</small>` : ''}</span><span class="txn-k1-m">${escHtml(fmtMoney(g.amount, 'ARS'))}</span></div>`;
  }).join('');
  const inp = document.getElementById('txnName');
  inp.setAttribute('aria-expanded', _k1SugList.length ? 'true' : 'false');
  if (_k1SugIdx >= 0) inp.setAttribute('aria-activedescendant', 'txnK1Opt' + _k1SugIdx); else inp.removeAttribute('aria-activedescendant');
}
function k1Key(e) {
  if (!_k1SugList.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    _k1SugIdx = (_k1SugIdx + (e.key === 'ArrowDown' ? 1 : -1) + _k1SugList.length) % _k1SugList.length;
    _k1SugPaint();
  } else if (e.key === 'Enter') { e.preventDefault(); k1Apply(_k1SugList[_k1SugIdx]); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); k1SugHide(); }
}
function k1SugBlur() { clearTimeout(_k1Timer); _k1Timer = setTimeout(k1SugHide, 200); }
// Autocompleta (no guarda): descripción, categoría, medio de pago y monto. Fecha = hoy; cuotas, descuento y el resto, por defecto.
// Categoría y medio de pago se buscan por id entre las opciones: si ya no existen, ese campo queda como estaba.
function k1Apply(g) {
  if (!g || _txnEditChargeId) return;
  clearTimeout(_k1Timer);
  const el = (id) => document.getElementById(id);
  el('txnCurrency').value = 'ARS';
  el('ccChDate').value = getActiveDate();
  el('ccChMode').value = 'now1'; el('ccChInst').value = '3'; el('ccChMonths').value = '1';
  el('ccChFrom').value = 'cur'; el('ccChFromMes').value = ''; onCcFromChange(true);
  el('ccChZ').checked = false;
  _coverReset();
  if (typeof repUiReset === 'function') repUiReset('txnRep');
  setTxnDiscount(0);
  el('txnName').value = g.name;
  const cat = el('txnCategory'), pay = el('txnAccount');
  if (g.cat && [...cat.options].some(o => o.value === g.cat)) cat.value = g.cat;
  if (g.pay && [...pay.options].some(o => o.value === g.pay)) pay.value = g.pay;
  el('txnAmount').value = montoTxt(g.amount);
  onTxnPaymentChange();
  onTxnAmountInput();
  k1SugHide();
  _k1Sweep();
  el('txnAmount').focus(); el('txnAmount').select();
}
// Barrido de luz breve, campo por campo (solo CSS; con prefers-reduced-motion no anima).
let _k1SweepTimer = null;
function _k1Sweep() {
  const rows = ['txnName', 'txnCategoryRow', 'txnAccount', 'txnAmount'].map(id => { const e = document.getElementById(id); return e && (e.classList.contains('field') ? e : e.closest('.field')); }).filter(Boolean);
  rows.forEach(r => r.classList.remove('k1-fill'));
  void document.getElementById('modal-add-txn').offsetWidth;
  rows.forEach((r, i) => { r.style.setProperty('--d', (i * 0.12) + 's'); r.classList.add('k1-fill'); });
  clearTimeout(_k1SweepTimer);
  _k1SweepTimer = setTimeout(() => rows.forEach(r => r.classList.remove('k1-fill')), 1400);
}

function onTxnPaymentChange() {
  const expense = document.getElementById('txnType').value === 'expense';
  const card = !!_txnPayCardId();
  document.getElementById('txnAccountLbl').textContent = expense ? 'Medio de pago' : 'Cuenta';
  document.getElementById('txnCardPanel').style.display = card ? '' : 'none';
  document.getElementById('txnCurrencyRow').style.display = card ? 'none' : '';   // las compras con tarjeta son en pesos
  txnPrintSync(false);
  if (card) onCardChargeModeChange();
  else { document.getElementById('txnCategoryRow').style.display = ''; _coverSyncUi(); }
  syncTxnDiscount();
  updateTxnMonthNotice();
  _ccBalanceRowsSync();
  mkPintar('txn');
}

// ── Descuento porcentual (solo gastos reales, no "plata de un tercero") ──
// El usuario carga el TOTAL; todo lo demás (movimiento, saldo, cargo de tarjeta, cuotas) usa el final con descuento.
// Final = total × (1 − pct/100) redondeado a centavos, mitad hacia arriba (cuentas en centavos enteros: sin error de coma flotante).
const _TXN_DISCOUNTS = [10, 15, 20, 25, 50];
function _discountFinal(total, pct) {
  return Math.floor((Math.round(total * 100) * (100 - pct) + 50) / 100) / 100;
}
function _txnDiscountAllowed() {
  if (document.getElementById('txnType').value !== 'expense') return false;
  if (_coverOn()) return false;   // la que cubre otra persona no es gasto: no lleva descuento ni reintegro
  return !_txnPayCardId() || document.getElementById('ccChMode').value !== 'advance';
}
// Porcentaje elegido (0 si no hay o si el formulario no admite descuento).
function _txnDiscountPct() {
  if (!_txnDiscountAllowed()) return 0;
  const el = document.querySelector('#txnDiscount [aria-checked="true"]');
  const p = el ? Number(el.dataset.pct) : 0;
  return _TXN_DISCOUNTS.includes(p) ? p : 0;
}
function setTxnDiscount(pct) {
  pct = _TXN_DISCOUNTS.includes(+pct) ? +pct : 0;
  const antes = _txnDiscountPct();
  document.querySelectorAll('#txnDiscount button').forEach(b => {
    const on = Number(b.dataset.pct) === pct;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  });
  if (!pct) { _markTxnDiscKind('price'); _txnRefundAccTouched = false; _txnDiscKindTouched = false; }   // "Sin descuento" borra también el reintegro
  else if (!antes && !_txnDiscKindTouched) _markTxnDiscKind(_txnDiscKindDefault());   // recién elegido el %: el tipo que usaste la última vez con ese medio de pago
  syncTxnRefundUi();
  updateTxnDiscountPreview();
  _coverSyncUi();
  updateCardChargePreview();
}

// ── Reintegro: pagás el TOTAL (sale entero de la cuenta o usa todo el límite) y te devuelven un % en una cuenta ──
// Se guarda `refund {pct, amount, accountId, txnId}` en la compra (o en el gasto) y un ingreso aparte (`refundOf` = id de la compra/gasto)
// con id determinístico rf:<id>. Ese ingreso se crea UNA vez, al guardar (no lo hace materializeCardExpenses).
let _txnRefundAccTouched = false;   // el usuario ya eligió la cuenta: no se la pisa con la sugerida
// Un gasto común solo admite reintegro en pesos y en el mes en curso (el de otro mes queda pendiente y no mueve la cuenta todavía).
function _txnRefundAllowed() {
  if (!_txnDiscountAllowed()) return false;
  if (_txnPayCardId()) return true;
  return document.getElementById('txnCurrency').value === 'ARS' && _txnMesCarga() === _pfMonthKey(new Date());
}
// Descuento en el precio o reintegro: arranca en el último que usaste con ESTE medio de pago (tarjeta o cuenta), según tus
// compras y gastos ya cargados; sin ninguno, en el precio. Si el usuario lo eligió a mano, no se le cambia.
let _txnDiscKindTouched = false;
function _txnDiscKindDefault() {
  const cardId = _txnPayCardId(), accId = cardId ? '' : document.getElementById('txnAccount').value;
  if (!cardId && !accId) return 'price';
  const kind = r => (r && r.refund && r.refund.pct > 0 ? 'refund' : r && r.discountPct > 0 ? 'price' : '');
  const ts = r => (window.CMTarjetas && CMTarjetas.idTs(r.id)) || Date.parse(r.date) || 0;
  const usados = cardId ? (S.cardCharges || []).filter(c => c && c.cardId === cardId)
    : (S.transactions || []).filter(t => t && t.accountId === accId && !t.cardChargeId);
  let ult = null;
  usados.forEach(r => { if (kind(r) && (!ult || ts(r) > ts(ult))) ult = r; });
  return ult ? kind(ult) : 'price';
}
function _txnDiscountKind() {
  if (!_txnDiscountPct() || !_txnRefundAllowed()) return 'price';
  const el = document.querySelector('#txnDiscKind [aria-checked="true"]');
  return el && el.dataset.kind === 'refund' ? 'refund' : 'price';
}
function _markTxnDiscKind(kind) {
  document.querySelectorAll('#txnDiscKind button').forEach(b => {
    const on = b.dataset.kind === kind;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  });
}
// Cuenta sugerida: la de pago de la tarjeta o, en un gasto común, la misma cuenta del gasto.
function _txnRefundDefaultAcc() {
  const cardId = _txnPayCardId();
  const card = cardId && (S.cards || []).find(c => c.id === cardId);
  const id = card ? (card.payAccountId || '') : document.getElementById('txnAccount').value;
  return _ccAccounts().some(a => a.id === id) ? id : '';
}
function syncTxnRefundUi() {
  const g = (id) => document.getElementById(id);
  const allowed = _txnDiscountPct() > 0 && _txnRefundAllowed();
  g('txnDiscKind').style.display = allowed ? '' : 'none';
  if (!allowed) _markTxnDiscKind('price');
  const refund = _txnDiscountKind() === 'refund';
  g('txnRefundAccRow').style.display = refund ? '' : 'none';
  if (refund) {
    const sel = g('txnRefundAcc');
    sel.innerHTML = _refundDestOptions(_txnRefundAccTouched ? sel.value : _txnRefundDefaultAcc());
  }
}
// El reintegro puede entrar a una cuenta en pesos o a una tarjeta (baja lo usado de esa tarjeta, no mueve ninguna cuenta).
// En el selector la tarjeta va como "card:<id>"; en el registro (refund) como cardId, con accountId vacío.
function _refundDestOptions(selected) {
  const cards = (S.cards || []).filter(c => c && c.id).map(c => `<option value="${_TXN_CARD_PREFIX}${escHtml(c.id)}"${_TXN_CARD_PREFIX + c.id === selected ? ' selected' : ''}>💳 A la tarjeta ${escHtml(c.name)} · usado ${_ccPesos(cardUsed(c))}</option>`).join('');
  return _ccAccountOptions(selected, '— Elegí dónde entra —') + cards;
}
// Valor del selector → destino válido { accountId, cardId } o null.
function _refundDest(val) {
  if (typeof val === 'string' && val.startsWith(_TXN_CARD_PREFIX)) {
    const id = val.slice(_TXN_CARD_PREFIX.length);
    return (S.cards || []).some(c => c && c.id === id) ? { accountId: '', cardId: id } : null;
  }
  return _ccAccounts().some(a => a.id === val) ? { accountId: val, cardId: '' } : null;
}
// Lee el reintegro del formulario (selector de destino) con su monto.
function _refundFromForm(pct, total) {
  const raw = document.getElementById('txnRefundAcc').value, d = _refundDest(raw);
  const r = { pct, amount: _ccRound(total - _discountFinal(total, pct)), accountId: d ? d.accountId : raw, txnId: '' };
  if (d && d.cardId) r.cardId = d.cardId;
  return r;
}
const _refundSelectValue = (r) => (r && r.cardId ? _TXN_CARD_PREFIX + r.cardId : (r && r.accountId) || '');
// accId (opcional): cuenta ya guardada, al editar una compra con reintegro.
function setTxnDiscKind(kind, accId) {
  _txnDiscKindTouched = true;
  _markTxnDiscKind(kind === 'refund' ? 'refund' : 'price');
  if (accId) { document.getElementById('txnRefundAcc').innerHTML = _refundDestOptions(accId); _txnRefundAccTouched = true; }
  syncTxnRefundUi();
  updateTxnDiscountPreview();
  updateCardChargePreview();
}
function onTxnRefundAccChange() {
  _txnRefundAccTouched = true;
  updateTxnDiscountPreview();
  updateCardChargePreview();
}
function onTxnDiscKindKey(e) {
  const btns = [...document.querySelectorAll('#txnDiscKind button')];
  let i = btns.indexOf(document.activeElement);
  if (i < 0) return;
  if (e.key === 'Home') i = 0;
  else if (e.key === 'End') i = btns.length - 1;
  else if (['ArrowRight', 'ArrowDown'].includes(e.key)) i = (i + 1) % btns.length;
  else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) i = (i - 1 + btns.length) % btns.length;
  else return;
  e.preventDefault();
  setTxnDiscKind(btns[i].dataset.kind);
  btns[i].focus();
}
const _refundTxnId = (ownerId) => `rf:${ownerId}`;
// Crea el ingreso del reintegro de `owner` (cargo de tarjeta o gasto común, ya con su id y su `refund`) y sube el saldo de la cuenta.
function _addRefund(owner, name, date) {
  const r = owner.refund;
  r.txnId = _refundTxnId(owner.id);
  const txn = { id: r.txnId, date, name: `Reintegro ${r.pct}% · ${name}`, type: 'income', amount: r.amount, currency: 'ARS', accountId: r.accountId, category: '', refundOf: owner.id };
  if (r.cardId) {
    // A la tarjeta: el ingreso se registra igual (presupuesto y estadísticas), pero sin cuenta: no suma saldo a ninguna.
    // Y baja lo usado de la tarjeta como un pago manual (kind:'refund'): se imputa a los vencimientos como cualquier pago (ver pendingDues).
    txn.accountId = ''; txn.refundCardId = r.cardId;
    if (!Array.isArray(S.cardPayments)) S.cardPayments = [];
    S.cardPayments.push({ id: uid(), key: `refund:${owner.id}`, cardId: r.cardId, date, amount: r.amount, kind: 'refund', refundOf: owner.id, note: name });
  }
  S.transactions.unshift(txn);
  const acc = S.accounts.find(a => a.id === r.accountId);
  if (acc) acc.balance = _ccRound(acc.balance + r.amount);
}
// Quita el/los ingresos de reintegro de `ownerId` y revierte su efecto en el saldo. Devuelve los movimientos quitados.
function _removeRefundOf(ownerId) {
  const gone = (S.transactions || []).filter(t => t && t.refundOf === ownerId);   // sin ingreso igual se quita el pago: si no, quedaba plata a favor sin compra. reintegro-pago-suelto
  S.transactions = S.transactions.filter(t => !(t && t.refundOf === ownerId));
  gone.forEach(t => { const acc = S.accounts.find(a => a.id === t.accountId); if (acc) acc.balance = _ccRound(acc.balance - t.amount); });
  // El reintegro a la tarjeta también sale de los pagos (vuelve a subir lo usado). Se guarda aparte, sin persistir, para el deshacer.
  const pays = (S.cardPayments || []).filter(p => p && p.kind === 'refund' && p.refundOf === ownerId);
  if (pays.length) {
    S.cardPayments = S.cardPayments.filter(p => !(p && p.kind === 'refund' && p.refundOf === ownerId));
    gone.forEach(t => { if (t.refundCardId) Object.defineProperty(t, '_pay', { value: pays.find(p => p.cardId === t.refundCardId), enumerable: false, configurable: true }); });
  }
  return gone;
}
// Aviso para el confirm de borrar: "También se quita el reintegro de $X de <cuenta>."
function _refundNote(ownerId) {
  const t = (S.transactions || []).find(x => x && x.refundOf === ownerId);
  if (!t) return '';
  const acc = S.accounts.find(a => a.id === t.accountId);
  return `También se quita el reintegro de ${_ccPesos(t.amount)}${acc ? ` de ${acc.name}` : ''}.`;
}
// El ingreso de reintegro no se edita solo: se abre la compra o el gasto de origen.
function _openRefundOrigin(txn) {
  if ((S.cardCharges || []).some(c => c.id === txn.refundOf)) { openEditCardCharge(txn.refundOf); return; }
  const origin = S.transactions.find(t => t.id === txn.refundOf && !t.refundOf);
  if (origin) { openEditTxn(origin.id); return; }
  showToast('Este reintegro viene de una compra que ya no existe', 4500);
}
// Radiogrupo: las flechas mueven y eligen; Espacio/Enter eligen el chip enfocado (son botones).
function onTxnDiscountKey(e) {
  const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  const btns = [...document.querySelectorAll('#txnDiscount button')];
  let i = btns.indexOf(document.activeElement);
  if (i < 0) return;
  if (e.key === 'Home') i = 0;
  else if (e.key === 'End') i = btns.length - 1;
  else if (keys[e.key]) i = (i + keys[e.key] + btns.length) % btns.length;
  else return;
  e.preventDefault();
  setTxnDiscount(btns[i].dataset.pct);
  btns[i].focus();
}
function updateTxnDiscountPreview() {
  _txnPrintBar();   // el descuento o reintegro cambia lo que esta compra suma a la categoría
  const el = document.getElementById('txnDiscountPreview');
  if (!el) return;
  const pct = _txnDiscountPct();
  if (!pct) { el.textContent = ''; return; }
  const total = montoVal('txnAmount');
  if (!(total > 0) || !_ccTwoDecimals(total)) { el.textContent = 'Cargá el total para ver cuánto pagás.'; return; }
  const fin = _discountFinal(total, pct);
  // Qué queda, en una línea: lo que va a la tarjeta (o sale de la cuenta) y, si es reintegro, cuánto te devuelven y dónde.
  const cardId = _txnPayCardId(), card = cardId && (S.cards || []).find(c => c.id === cardId);
  const payAcc = !cardId && (S.accounts || []).find(a => a.id === document.getElementById('txnAccount').value);
  const donde = card ? 'En la tarjeta' : payAcc ? `Sale de ${payAcc.name}` : 'Gasto';
  if (_txnDiscountKind() === 'refund') {
    const d = _refundDest(document.getElementById('txnRefundAcc').value);
    const acc = d && d.accountId ? S.accounts.find(a => a.id === d.accountId) : null;
    const tj = d && d.cardId ? S.cards.find(c => c.id === d.cardId) : null;
    el.textContent = `${donde}: ${_ccPesos(total)} · Te devuelven ${_ccPesos(_ccRound(total - fin))} ${acc ? `en ${acc.name}` : tj ? `en la tarjeta ${tj.name} (baja lo usado)` : '(elegí dónde entra)'}`;
    return;
  }
  el.textContent = `${donde}: ${_ccPesos(fin)}`;
}
// Muestra u oculta el selector según el tipo y el medio de pago; si ya no corresponde, vuelve a "Sin descuento".
function syncTxnDiscount() {
  const ok = _txnDiscountAllowed();
  document.getElementById('txnDiscountRow').style.display = ok ? '' : 'none';
  if (!ok) setTxnDiscount(0);
  else {
    if (_txnDiscountPct() && !_txnDiscKindTouched) _markTxnDiscKind(_txnDiscKindDefault());   // cambió el medio de pago: su último tipo
    syncTxnRefundUi(); updateTxnDiscountPreview();
  }
  if (typeof repUiSync === 'function') repUiSync('txnRep');
  _coverSyncUi();   // la moneda (o el medio de pago) decide si se puede cubrir
}
function onTxnAmountInput() { updateTxnDiscountPreview(); updateCardChargePreview(); txnPrintSync(true); }
// ── Monto que se imprime (HUD E9): réplica visual del campo #txnAmount (que sigue siendo el real: no se toca su valor ni su teclado). Cada carácter que
//    escribís cae con un destello, los puntos de miles aparecen solos y una barra de luces dice qué parte del presupuesto del mes es ese gasto
//    (solo gasto en pesos y con presupuesto cargado). Solo anima al escribir (animar=true); abrir/cambiar medio de pago repinta sin animar. ──
let _txnPrintRaw = '';
function txnPrintSync(animar) {
  const box = document.getElementById('txnPrint'); if (!box) return;
  const inp = document.getElementById('txnAmount'), raw = montoCanon(inp.value, true) || '';
  const neg = raw[0] === '-', pp = raw.replace('-', '').split('.'), ent = (pp[0] || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const f = (neg ? '-' : '') + ent + (pp.length > 1 ? ',' + pp[1] : '');
  const cur = (document.getElementById('txnCurrency') || {}).value || 'ARS', sym = cur === 'USD' ? 'US$' : cur === 'EUR' ? '€' : '$';
  const nw = animar && raw.length > _txnPrintRaw.length;
  _txnPrintRaw = raw;
  box.querySelector('.txn-print-d').innerHTML = '<span class="txn-print-cur">' + sym + '</span>'
    + f.split('').map((ch, i) => '<span class="txn-print-ch' + (nw && i === f.length - 1 ? ' nw' : '') + '"' + (raw ? '' : ' style="opacity:.35"') + '>' + ch + '</span>').join('');
  _txnPrintBar();
}
// Barra de luces y nota de debajo del monto: cuánto pesa este gasto en SU categoría del mes de su fecha, sumado a lo ya gastado ahí
// (luces tenues = ya usado, luces fuertes = esta compra, rojas = lo que se pasa del plan). Categoría sin plan: lo mismo sobre el total
// del mes. Sin ningún presupuesto cargado, o con ingreso / otra moneda / monto vacío: sin barra. Se repinta sin animar.
const _r2 = n => Math.round(n * 100) / 100;
// Lo que ESTE movimiento suma al gasto de un mes (neto de reintegro), con la misma regla con que lo cuenta el resumen: gasto común =
// su monto final; compra con tarjeta = lo que dice expenseSchedule para ese mes (la parte, no la compra entera) menos la parte del
// reintegro; la que cubre otra persona o el adelanto de un tercero no es gasto; un reparto cuenta la parte de ese mes.
function _txnPrintImpact() {
  const g = (id) => document.getElementById(id);
  const total = montoVal('txnAmount') || 0, pct = _txnDiscountPct();
  const old = _txnEditChargeId ? (S.cardCharges || []).find(c => c.id === _txnEditChargeId) : null;
  const cat = (key) => key || 'other';
  if (_txnPayCardId()) {
    if (!window.CMTarjetas) return null;
    const ch = _ccReadCharge();
    if (!CMTarjetas.validateCharge(ch).ok) return null;
    const mk = String(ch.date).slice(0, 7), sched = ch.cover ? [] : CMTarjetas.expenseSchedule(ch);
    const gross = sched.filter(e => e.month === mk).reduce((s, e) => s + e.amount, 0);
    let ref = 0;
    if (gross > 0 && ch.refund && ch.refund.amount > 0 && window.CMReintegros) {
      const sim = { transactions: [{ id: 'rf:__sim', type: 'income', currency: 'ARS', amount: ch.refund.amount, refundOf: '__sim' }], cardCharges: [{ ...ch, id: '__sim' }] };
      CMReintegros.partes(sim).forEach(p => { if (p.month === mk) ref += p.cents; });
      ref /= 100;
    }
    return { mk, cat: cat(ch.category), compra: _r2(gross - ref), parts: sched.length, old };
  }
  let mk, compra = pct > 0 ? _discountFinal(total, pct) : total, parts = 1;
  if (_txnEditChargeId) mk = old ? String(old.date).slice(0, 7) : null;   // compra que deja la tarjeta: conserva su fecha
  else {
    const now = new Date(), curMK = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    mk = _txnMesCarga() !== curMK ? txnActiveMonth : getActiveDate().slice(0, 7);
  }
  if (!mk) return null;
  if (typeof repUiOn === 'function' && !_txnEditChargeId && repUiOn('txnRep')) {   // gasto repartido: cuenta la parte de este mes
    const r = _repRead('txnRep');
    if (!(Number.isInteger(r.meses) && r.meses >= 1 && r.meses <= REP_MAX_MESES && /^\d{4}-(0[1-9]|1[0-2])$/.test(r.desde || ''))) return null;
    const sched = repartoSchedule({ amount: compra, meses: r.meses, desde: r.desde });
    compra = _r2(sched.filter(p => p.month === mk).reduce((s, p) => s + p.amount, 0)); parts = sched.length;
  }
  return { mk, cat: cat(g('txnCategory').value), compra, parts, old };
}
// Lo que la compra que se está editando ya suma hoy a un mes (para no contarla dos veces): mismo cálculo, sobre lo guardado.
function _chargeNetOfMonth(ch, mk) {
  if (!ch || ch.cover) return 0;
  const gross = CMTarjetas.expenseSchedule(ch).filter(e => e.month === mk).reduce((s, e) => s + e.amount, 0);
  let ref = 0;
  if (window.CMReintegros) CMReintegros.partes(S).forEach(p => { if (p.origenId === ch.id && p.month === mk) ref += p.cents; });
  return _r2(gross - ref / 100);
}
function _txnPrintBar() {
  const box = document.getElementById('txnPrint'); if (!box) return;
  const led = box.querySelector('.txn-print-led'), note = box.querySelector('.txn-print-note');
  const hide = () => { led.style.display = 'none'; note.textContent = ''; };
  const raw = document.getElementById('txnAmount').value, monto = parseMonto(raw) || 0;
  const cur = (document.getElementById('txnCurrency') || {}).value || 'ARS';
  if (!(document.getElementById('txnType').value === 'expense' && cur === 'ARS' && monto > 0) || (_coverOn() && !_txnPayCardId())) return hide();   // la que cubre otra persona no suma al presupuesto
  const imp = _txnPrintImpact(); if (!imp) return hide();
  const { mk, cat, compra, parts, old } = imp;
  const bm = _budgetCatMonth(mk), plan = bm.budByCat[cat] || 0;
  const futuro = mk > getActiveDate().slice(0, 7), comp = futuro ? comprometidoDelMes(mk) : null;   // mes futuro: lo comprometido cuenta como usado
  const oldNet = old ? _chargeNetOfMonth(old, mk) : 0;   // al editar, lo que esta misma compra ya sumaba no se cuenta dos veces
  let usado, base, nombre;
  if (plan > 0) {
    usado = Math.max(0, _r2((bm.realByCat[cat] || 0) + (comp ? comp.porCategoria[cat] || 0 : 0) - (old && (old.category || 'other') === cat ? oldNet : 0)));
    base = plan; nombre = (getCatInfo(cat, 'expense').label || 'Sin categoría') + ':';
  } else {
    base = _budgetMonthTotal(mk);
    if (!(base > 0)) return hide();
    usado = Math.max(0, _r2(_spentMonth(mk) - oldNet));
    nombre = 'Sin plan para ' + (getCatInfo(cat, 'expense').label || 'Sin categoría') + ' · del total del mes:';
  }
  const a = Math.round(usado / base * 100), tot = _r2(usado + compra), b = Math.round(tot / base * 100), pasa = _r2(tot - base);
  // 20 luces = el plan; si se pasa, el ancho pasa a ser lo gastado y la parte que excede el plan queda en rojo.
  const ancho = Math.max(base, tot), n = v => Math.min(20, Math.round(v / ancho * 20));
  const nU = n(usado), nT = compra > 0 ? Math.max(n(tot), Math.min(20, nU + 1)) : nU, nP = n(base), nY = Math.ceil(nP * .75);
  led.style.display = '';
  led.querySelectorAll('i').forEach((l, i) => { l.className = i < nT ? (i < nU ? 'u' : 'on') + (i >= nP ? ' r' : i >= nY ? ' y' : '') : ''; });
  note.textContent = nombre + ' ya usaste ' + a + ' % · ' + (compra > 0 ? 'con este gasto ' + b + ' %' : 'esta compra no suma a este mes')
    + (pasa > 0 && compra > 0 ? ' · te pasás por ' + _ccPesos(pasa) : '')
    + (compra > 0 && parts > 1 ? ' · cuota de este mes: ' + _ccPesos(compra) : '');
}
// Etiqueta chica "reintegro 25%" junto al gasto (compra con tarjeta o gasto común que tiene reintegro).
function _refundTagHtml(rec) {
  const r = rec && rec.refund;
  const p = Number(r && r.pct);
  if (!(p > 0)) return '';
  const acc = (S.accounts || []).find(a => a.id === r.accountId);
  const tj = r.cardId ? (S.cards || []).find(c => c.id === r.cardId) : null;
  const label = `Con reintegro de ${_ccPesos(Number(r.amount) || 0)}${acc ? ` a ${acc.name}` : tj ? ` a la tarjeta ${tj.name}` : ''}`;
  return `<span class="disc-tag disc-tag-refund" role="img" aria-label="${escHtml(label)}" title="${escHtml(label)}">reintegro ${p}%</span>`;
}
// Etiquetas del monto de un gasto en Movimientos: descuento o reintegro (el de una compra con tarjeta sale del cargo).
function _actTagsHtml(t) {
  if (t.type === 'cover') return `<span class="disc-tag disc-tag-cover" title="No cuenta como gasto: lo cubre ${escHtml(_coverWho(t))}">La cubre ${escHtml(_coverWho(t))}</span>`;
  if (t.type !== 'expense') return '';
  if (t.cardChargeId) { const ch = (S.cardCharges || []).find(c => c.id === t.cardChargeId); return _discTagHtml(ch, true) + _refundTagHtml(ch) + _ccCuentaTagHtml(ch); }
  return _discTagHtml(t) + _refundTagHtml(t);
}
// Etiqueta chica «cuenta dic–feb» (o «cuenta en ene»): el gasto de una compra con tarjeta se reparte en varios meses o empieza en
// un mes distinto al de la compra. Mismo chip que el del reintegro.
const _CC_MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function _ccCuentaTagHtml(ch) {
  if (!ch || ch.cover || ch.mode === 'advance' || !window.CMTarjetas) return '';
  const meses = CMTarjetas.expenseSchedule(ch).map(e => e.month);
  if (!meses.length || (meses.length === 1 && meses[0] === String(ch.date).slice(0, 7))) return '';
  const m = mk => _CC_MES3[+mk.slice(5, 7) - 1], a = meses[0], b = meses[meses.length - 1];
  const txt = meses.length === 1 ? `cuenta en ${m(a)}` : `cuenta ${m(a)}–${m(b)}`;
  const label = meses.length === 1 ? `El gasto de esta compra cuenta en ${_ccMonthLabel(a)}` : `El gasto de esta compra se reparte de ${_ccMonthLabel(a)} a ${_ccMonthLabel(b)}`;
  return `<span class="disc-tag disc-tag-refund" role="img" aria-label="${label}" title="${label}">${txt}</span>`;
}
// Etiqueta chica "−20%" junto al monto final (movimientos y compras con tarjeta que tienen descuento).
// compra=true: el rec es el cargo de un gasto de tarjeta (puede ser en cuotas): el texto habla de la compra completa.
function _discTagHtml(rec, compra) {
  const p = Number(rec && rec.discountPct);
  if (!(p > 0)) return '';
  const orig = Number(rec.amountOriginal);
  const label = compra ? (orig > 0 ? `Compra de ${_ccPesos(orig)} con descuento ${p}%` : `Compra con descuento ${p}%`)
    : (orig > 0 ? `Total ${_ccPesos(orig)}, ` : '') + `descuento ${p}%`;
  return `<span class="disc-tag" role="img" aria-label="${label}" title="${label}">−${p}%</span>`;
}

// "+ Compra con tarjeta" de la pestaña Compras: abre Movimientos como gasto con la tarjeta ya elegida
// (si hay una sola). Con varias, deja el medio de pago para que se elija.
function openTxnCardForm() {
  const cards = S.cards || [];
  if (!cards.length) { showToast('Primero agregá una tarjeta'); return; }
  openModal('modal-add-txn');
  document.getElementById('txnType').value = 'expense';
  fillTxnPaymentSelect(cards.length === 1 ? _TXN_CARD_PREFIX + cards[0].id : '');
  onTxnPaymentChange();
  if (cards.length > 1) document.getElementById('txnAccount').focus();
}

// Plan Z: casilla visible solo si la tarjeta lo ofrece (planZ) y la compra es en cuotas. Al editar una compra que ya era Z
// se deja ver aunque la tarjeta ya no lo ofrezca, para poder sacarlo. Si no corresponde, se destilda sola.
function _ccZSync() {
  const z = document.getElementById('ccChZ'), mode = document.getElementById('ccChMode').value;
  const card = (S.cards || []).find(c => c.id === _txnPayCardId());
  const show = !!card && (mode === 'nowInst' || mode === 'deferred') && (!!card.planZ || (!!_txnEditChargeId && z.checked));
  if (!show) z.checked = false;
  document.getElementById('ccChZRow').style.display = show ? '' : 'none';
  document.getElementById('ccChInstLbl').textContent = show && z.checked ? 'Cantidad de partes (Plan Z)' : 'Cantidad de cuotas';
}
// "Desde" del gasto diferido: este mes / mes siguiente / un mes a elección.
function onCcFromChange(quiet) {
  document.getElementById('ccChFromMes').style.display = document.getElementById('ccChFrom').value === 'pick' ? '' : 'none';
  if (!quiet) updateCardChargePreview();
}
function onCardChargeZChange() { _ccZSync(); updateCardChargePreview(); }

function onCardChargeModeChange() {
  const mode = document.getElementById('ccChMode').value;
  const show = (id, on) => { document.getElementById(id).style.display = on ? '' : 'none'; };
  show('ccChInstRow', mode !== 'now1');
  _ccZSync();
  show('ccChToAccRow', mode === 'advance');
  show('txnCategoryRow', mode !== 'advance');
  document.getElementById('ccChModeHint').textContent = _txnEditChargeId && mode !== 'advance'
    ? 'Cómo se paga con la tarjeta. Cuándo cuenta el gasto se elige arriba, en Balance.' : (_CC_MODE_HINTS[mode] || '');
  if (mode === 'advance') document.getElementById('ccChCover').checked = false;   // "plata de un tercero" y "la cubre otra persona" no se combinan
  _coverSyncUi();
  syncTxnDiscount();   // "plata de un tercero" no es gasto: sin descuento
  updateCardChargePreview();
}

function _ccReadCharge() {
  const v = (id) => document.getElementById(id).value;
  const mode = v('ccChMode');
  // Con descuento, el cargo guarda el FINAL (lo que usan cuotas, límite y gasto) y el total cargado como referencia.
  const total = montoOpc('txnAmount') || 0, pct = _txnDiscountPct();   // vacío = 0 (el validador dice «mayor a 0»); lo ilegible ya frenó en addTransaction (montoMalo)
  // Con reintegro, el cargo guarda el TOTAL (cuotas y límite lo usan entero) y el reintegro aparte.
  const disc = pct > 0 && total > 0 && _ccTwoDecimals(total);
  const refund = disc && _txnDiscountKind() === 'refund';
  const ch = {
    cardId: _txnPayCardId() || '', date: v('ccChDate'), amount: disc && !refund ? _discountFinal(total, pct) : total, mode,
    installments: mode === 'now1' ? 1 : Number(v('ccChInst')),
    category: mode === 'advance' ? '' : v('txnCategory'), name: v('txnName').trim(),
  };
  // El bloque Balance vale para toda compra que es gasto (alta y edición): si el gasto no cuenta entero en el mes de la compra, la
  // compra se guarda como "uso diferido" con las mismas cuotas (de 1 pago, 1 cuota), así la tarjeta queda exactamente igual.
  const editBal = mode !== 'advance' && !_coverOn();
  if (mode === 'deferred' || editBal) {
    const months = Number(v('ccChMonths'));
    // Mes en que arranca el gasto (opcional): sin él cuenta desde el mes de la compra, como siempre.
    const base = String(ch.date).slice(0, 7), from = v('ccChFrom');
    const cf = from === 'next' && /^\d{4}-\d{2}$/.test(base) ? _repAddMonths(base, 1) : from === 'pick' ? v('ccChFromMes') : '';
    const desde = from === 'pick' && !cf ? 'invalid' : cf && cf !== base ? cf : undefined;
    if (editBal && months === 1 && desde === undefined) {
      if (mode === 'deferred') ch.mode = ch.installments > 1 ? 'nowInst' : 'now1';   // todo en el mes de la compra
    } else {
      ch.mode = 'deferred';
      ch.consumeMonths = months;
      if (desde !== undefined) ch.consumeFrom = desde;
    }
  }
  if (document.getElementById('ccChZ').checked && document.getElementById('ccChZRow').style.display !== 'none') ch.z = true;
  if (mode === 'advance') ch.toAccountId = v('ccChToAcc');
  if (disc && !refund) { ch.discountPct = pct; ch.amountOriginal = total; }
  if (refund) ch.refund = _refundFromForm(pct, total);
  if (_coverOn()) ch.cover = { ..._coverWhoRead(), periods: _coverRowsRead().map(r => ({ month: r.month, amount: r.amount, collected: 0 })) };   // accountId vacío = persona nueva: la cuenta se crea al guardar
  return ch;
}

// Error de la compra tal como está en el formulario, o null si se puede guardar.
function _ccChargeError(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  if (!card) return 'Elegí una tarjeta.';
  const vc = CMTarjetas.validateCard(card);
  if (!vc.ok) return vc.error;
  if (!_ccTwoDecimals(ch.amount)) return 'El monto puede tener como máximo 2 decimales.';
  if (ch.name.length > 80) return 'La descripción puede tener hasta 80 caracteres.';
  const v = CMTarjetas.validateCharge(ch);
  if (!v.ok) return v.error;
  if (ch.mode === 'advance' && !_ccAccounts().some(a => a.id === ch.toAccountId)) return 'Elegí una cuenta en pesos donde entra la plata.';
  if (ch.refund && !_refundDest(_refundSelectValue(ch.refund))) return 'Elegí la cuenta o la tarjeta donde entra el reintegro.';
  if (ch.cover) return _coverError(ch);
  return null;
}

// Bloques del formulario con una tarjeta como medio de pago: «Balance» (descripción, categoría y cuándo cuenta el gasto) y
// «Tarjeta» (monto, tarjeta, fecha, cuotas, descuento o reintegro, cubierta). En cuántos meses y desde cuándo cuenta el gasto aparecen
// en toda compra que es gasto (no en la de un tercero ni en la que cubre otra persona), en el alta y al editar: así se elige cuándo
// entra en el balance sin tocar nada de la tarjeta (19/12/2026: antes, en el alta, solo con "uso diferido" y fuera de la vista).
function _ccBalanceRowsSync() {
  const g = (id) => document.getElementById(id);
  const card = !!_txnPayCardId(), mode = g('ccChMode').value;
  const on = card && mode !== 'advance' && !_coverOn();
  g('ccChMonthsRow').style.display = on ? '' : 'none';
  g('ccChFromRow').style.display = on ? '' : 'none';
  g('txnBlkBal').style.display = card ? '' : 'none';
  g('txnBlkCard').style.display = card ? '' : 'none';
  _ccLockApply();
}

function updateCardChargePreview() {
  _txnPrintBar();   // fecha, cuotas, meses o modalidad cambian cuánto de la compra cuenta en el mes
  const el = document.getElementById('ccChPreview');
  if (el && document.getElementById('txnBlkBal')) _ccBalanceRowsSync();
  if (!_txnPayCardId()) _coverAcctHint();
  if (!el || !_txnPayCardId()) return;
  _coverAutoSync();   // antes de leer: deja la fila única con el mes y el total actuales
  const ch = _ccReadCharge();
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  _coverSumHint(ch);
  if (!card || _ccChargeError(ch)) { el.innerHTML = '<span class="cc-hint">Completá los datos para ver cómo queda.</span>'; return; }
  const st = CMTarjetas.statementFor(card, ch.date);
  const fx = CMTarjetas.chargeEffects(card, ch);
  const n = fx.installments.length;
  const cuotas = fx.installments.map(q => `<li>${n === 1 ? 'Pago único' : `${ch.z ? 'Parte' : 'Cuota'} ${q.n} de ${n}`} · vence el ${_ccDate(q.dueDate)} · ${_ccPesos(q.amount)}</li>`).join('');
  let gasto;
  if (ch.cover) {
    gasto = `<div>No cuenta como gasto. ${escHtml(ch.cover.who)} te debe ${_ccPesos(ch.amount)}: queda en "${escHtml(_COVER_ACC_PREFIX + ch.cover.who)}". Las cuotas y el límite son los de siempre.</div>`;
  } else if (ch.mode === 'advance') {
    const acc = (S.accounts || []).find(a => a.id === ch.toAccountId);
    gasto = `<div>No es ingreso ni gasto. Entran ${_ccPesos(ch.amount)} a ${escHtml(acc ? acc.name : 'la cuenta')} y usás ${_ccPesos(ch.amount)} de tu límite.</div>`;
  } else {
    const shown = fx.expenses.slice(0, 12).map(e => `<li>${_ccMonthLabel(e.month)} · ${_ccPesos(e.amount)}</li>`).join('');
    const more = fx.expenses.length > 12 ? `<li>…y ${fx.expenses.length - 12} meses más</li>` : '';
    gasto = `<div class="cc-pv-title">Gasto por mes</div><ul class="cc-chg-list">${shown}${more}</ul>`;
  }
  el.innerHTML = `<div>Cae en el resumen que cierra el ${_ccDate(st.closeDate)} y vence el ${_ccDate(st.dueDate)}.</div>
    <div class="cc-pv-title">Qué pagás</div><ul class="cc-chg-list">${cuotas}</ul>${gasto}`;
}

// Vencimientos que esta compra haría pagar solos AL INSTANTE (vencen hoy o antes y la tarjeta tiene cuenta de pago).
// Simula con pendingDues antes y después, igual que applyCardAutoPayments. Devuelve lo que se sumaría por vencimiento. El id de la
// compra simulada tiene que ser un uid() real: con arranque, el motor decide por el momento de registro que lleva el id.
function _ccInstantAutoPays(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const acc = card && card.payAccountId && (S.accounts || []).find(a => a.id === card.payAccountId);
  if (!window.CMTarjetas || !card || !acc) return { acc: null, rows: [] };
  const old = _txnEditChargeId ? (S.cardCharges || []).find(c => c.id === _txnEditChargeId) : null;
  // Edición: solo importa si cambia la fecha o la tarjeta (lo demás ya estaba aceptado).
  if (old && old.date === ch.date && old.cardId === ch.cardId) return { acc, rows: [] };
  const today = getActiveDate();
  const base = (S.cardCharges || []).filter(c => !(old && c.id === old.id));
  const dues = Array.isArray(S.cardDues) ? S.cardDues : [];
  const pend = (charges) => CMTarjetas.pendingDues(card, charges, '1900-01-01', today, dues, S.cardPayments);
  const before = new Map(pend(base).map(d => [d.dueDate, d.amount]));
  const keys = new Set((S.cardPayments || []).filter(p => p && p.key).map(p => p.key));
  const rows = pend([...base, { ...ch, id: ch.id || uid() }])
    .map(d => ({ dueDate: d.dueDate, amount: _ccRound(d.amount - (before.get(d.dueDate) || 0)) }))
    .filter(r => r.amount > 0 && !keys.has(`auto:${card.id}:${r.dueDate}`));   // un resumen ya pagado no se vuelve a cobrar solo
  return { acc, rows };
}

// Avisos de fecha que no cobran nada: cuotas en un resumen que ya se pagó (quedan pendientes y no se cobran solas), cuotas
// que vencían antes del arranque de la tarjeta (no suman) y fechas a más de un año de hoy (probable error de tipeo).
function _ccFechaAvisos(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  if (!window.CMTarjetas || !card) return [];
  const old = _txnEditChargeId ? (S.cardCharges || []).find(c => c.id === _txnEditChargeId) : null;
  if (old && old.date === ch.date && old.cardId === ch.cardId) return [];
  const sched = CMTarjetas.installmentSchedule(card, ch), reset = CMTarjetas.resetDayOf(card), out = [];
  const pagos = (S.cardPayments || []).filter(p => p && !p.anulado && String(p.key || '').startsWith(`auto:${card.id}:`));
  const cerr = sched.filter(q => !(reset && q.dueDate < reset) && pagos.some(p => p.key === `auto:${card.id}:${q.dueDate}`));
  if (cerr.length) out.push(`El resumen del ${cerr.map(q => _ccDate(q.dueDate)).join(', ')} ya se pagó: ${cerr.length === 1 ? 'esta cuota queda pendiente' : 'estas cuotas quedan pendientes'} (${_ccPesos(_ccRound(cerr.reduce((t, q) => t + q.amount, 0)))}) y no se cobra sola. Cuando la pagues, registralo con "Registrar pago de resumen".`);
  const viejas = reset ? sched.filter(q => q.dueDate < reset) : [];
  if (viejas.length) out.push(`${viejas.length === sched.length ? 'Todas sus cuotas vencían' : `${viejas.length} de sus cuotas vencían`} antes de que empezaras a usar ${card.name} en el Centro (${_ccDate(reset)}): se toman como ya pagadas y no suman a lo que debés.`);
  const lejos = d => Math.abs(new Date(d + 'T12:00:00') - new Date(getActiveDate() + 'T12:00:00')) > 366 * 864e5;
  if (lejos(ch.date)) out.push(`La fecha ${_ccDate(ch.date)} está a más de un año de hoy.`);
  return out;
}

// true = seguir guardando. Pregunta solo si la compra se pagaría sola de inmediato.
function _ccConfirmAutoPay(ch) {
  const { acc, rows } = _ccInstantAutoPays(ch);
  const avisos = _ccFechaAvisos(ch);
  if (rows.length) {
    const total = _ccRound(rows.reduce((t, r) => t + r.amount, 0));
    const venc = rows.map(r => `${_ccDate(r.dueDate)} (${_ccPesos(r.amount)})`).join(', ');
    avisos.unshift(`Con esta fecha, ${rows.length === 1 ? 'el vencimiento' : 'los vencimientos'} del ${venc} ya ${rows.length === 1 ? 'pasó' : 'pasaron'}, así que se van a pagar solos ahora: se descuentan ${_ccPesos(total)} de "${acc.name}" y el usado de la tarjeta no sube.`);
  }
  if (!avisos.length) return true;
  return confirm(`${avisos.join('\n\n')}\n\n¿Está bien la fecha? Aceptá para guardar igual o cancelá para revisarla.`);
}

// Guardar de un gasto cuyo medio de pago es una tarjeta (lo llama addTransaction).
function _saveTxnCardCharge() {
  // Doble clic: la segunda llamada llega con el formulario ya cerrado y no hace nada.
  if (!document.getElementById('modal-add-txn').classList.contains('open')) return;
  const errEl = document.getElementById('ccChErr');
  let ch = _ccReadCharge();
  let marcaPrevia, pendPrevia;
  if (_txnEditChargeId) {   // solo lo cambiado en la ventana; lo demás, como está ahora
    const ahora = (S.cardCharges || []).find(c => c.id === _txnEditChargeId);
    if (!ahora) { showToast(_CE_BORRADA, 5000); return; }   // ventana-compra-tarjeta-solo-lo-cambiado
    ch = _ceCombinar(ahora, ch);
    marcaPrevia = ahora.verdict; pendPrevia = ahora.marcasPend;
  }
  // 👍/👎 de la compra: lo tocado en la ventana; si no se tocó, lo que ya tenía.
  const mk = _mkEstado.txn;
  if (mk && mk.modo === 'mano' && ch.mode !== 'advance' && !ch.cover) ch.verdict = mk.v;
  else if (marcaPrevia !== undefined) ch.verdict = marcaPrevia; else delete ch.verdict;
  if (pendPrevia && !(mk && mk.modo === 'mano')) ch.marcasPend = { ...pendPrevia }; else delete ch.marcasPend;
  const error = _ccChargeError(ch);
  if (error) {
    errEl.textContent = error;
    if (_txnEditChargeId && !_txnPayCardId()) showToast(error);   // sin tarjeta elegida el panel (y su error) está oculto
    return;
  }
  errEl.textContent = '';
  if (!_ccConfirmAutoPay(ch)) return;   // cancelar = no se guarda nada y el formulario queda como estaba
  if (_txnEditChargeId) return _saveEditedCardCharge(ch);
  _rememberTxnAccount();
  ch.id = uid();
  if (ch.mode === 'now1') delete ch.installments;
  if (!Array.isArray(S.cardCharges)) S.cardCharges = [];
  S.cardCharges.push(ch);
  cmGrupoAbrir('compras:' + String(ch.date || '').slice(0, 7));
  if (ch.mode === 'advance') {
    const acc = S.accounts.find(a => a.id === ch.toAccountId);
    acc.balance = _ccRound(acc.balance + ch.amount);
  }
  if (ch.cover) _coverApply(ch);
  if (ch.refund) _addRefund(ch, ch.name || 'Compra con tarjeta', ch.date);   // el ingreso se crea una sola vez, acá
  snapshotNW();   // cambia el crédito usado (y, si es adelanto, el saldo de la cuenta)
  closeModal('modal-add-txn');
  document.getElementById('txnName').value = '';
  document.getElementById('txnAmount').value = '';
  materializeCardExpenses();
  saveState(); renderFinanzasTab();
  const card = S.cards.find(c => c.id === ch.cardId);
  if (cardUsed(card) > card.limit) showToast('Compra guardada. Ojo: te pasaste del límite de la tarjeta', 5000);
  else showToast('Compra con tarjeta guardada');
}

// Cuotas de la compra ya pagadas: mismo criterio que la barra de Compras y la vista Cuotas (_ccCuotasPagadasKeys): pago
// automático, pago desde Cuotas (aunque todavía no venza) o vencimiento cubierto a mano. Las que vencían antes del arranque
// de la tarjeta no: ya estaban en la foto del arranque, no salieron de una cuenta desde el Centro.
function _ccPaidInstallments(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  if (!card || !window.CMTarjetas) return [];
  const keys = _ccCuotasPagadasKeys();
  const reset = CMTarjetas.chargeCounts(card, ch) ? CMTarjetas.resetDayOf(card) : null;
  return CMTarjetas.installmentSchedule(card, ch)
    .filter(q => !(reset && q.dueDate < reset) && _ccCuotaPagada(keys, ch.cardId, q.dueDate, ch.id));
}

// Plata ya pagada que se queda sin compra si esta se borra: por vencimiento, lo cubierto que excede lo que queda de los
// demás cargos (sin contar el reintegro de la propia compra, que se va con ella). Sirve también para pagos parciales.
function _ccPlataLiberada(ch) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  if (!card || !window.CMTarjetas || !CMTarjetas.chargeCounts(card, ch)) return { total: 0, dues: [] };
  const charges = S.cardCharges || [], dues = Array.isArray(S.cardDues) ? S.cardDues : [];
  const pays = (S.cardPayments || []).filter(p => !(p && p.kind === 'refund' && p.refundOf === ch.id));
  const c = n => Math.round(n * 100);
  const tot = new Map(CMTarjetas.dueTotals(card, charges, '1900-01-01', '2999-12-31', dues).map(d => [d.dueDate, c(d.amount)]));
  const left = new Map(CMTarjetas.pendingDues(card, charges, '1900-01-01', '2999-12-31', dues, pays).map(d => [d.dueDate, c(d.amount)]));
  const reset = CMTarjetas.resetDayOf(card);
  const out = [];
  CMTarjetas.installmentSchedule(card, ch).forEach(q => {
    if (reset && q.dueDate < reset) return;
    const T = tot.get(q.dueDate) || 0, paid = T - (left.get(q.dueDate) || 0), qc = c(q.amount);
    const r = Math.max(0, Math.min(qc, paid - (T - qc)));
    if (r > 0) out.push({ dueDate: q.dueDate, cents: r });
  });
  return { total: out.reduce((s, d) => s + d.cents, 0) / 100, dues: out };
}

// De qué pagos sale esa plata: primero el automático de cada vencimiento, después los pagos a mano (el más nuevo primero).
// Los reintegros no (no salieron de una cuenta). Devuelve [{ p, cents, acc }] (acc = cuenta en pesos que todavía existe, o null).
function _ccPlanDevolucion(ch, lib) {
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const pays = (S.cardPayments || []).filter(p => p && p.cardId === ch.cardId && !p.anulado && p.kind !== 'refund' && +p.amount > 0 && CMTarjetas.paymentCounts(card, p));
  const usado = new Map(), plan = [];
  const avail = p => Math.round(p.amount * 100) - (usado.get(p) || 0);
  const take = (p, want) => { const t = Math.min(want, avail(p)); if (t > 0) { usado.set(p, (usado.get(p) || 0) + t); plan.push({ p, cents: t }); } return t; };
  let rest = 0;
  lib.dues.forEach(d => {
    const auto = pays.find(p => p.key === `auto:${ch.cardId}:${d.dueDate}`);
    rest += d.cents - (auto ? take(auto, d.cents) : 0);
  });
  pays.filter(p => !String(p.key || '').startsWith('auto:')).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .forEach(p => { if (rest > 0) rest -= take(p, rest); });
  return plan.map(x => ({ ...x, acc: _ccAccounts().find(a => a.id === x.p.accountId) || null }));
}

// ── Editar una compra con tarjeta: reusa el formulario de alta (modal-add-txn) en "modo edición" ──
// _txnEditChargeId = id de la compra que se está editando (null = alta normal). Se resetea en initTxnForm
// (cada vez que se abre el formulario) y, con un observador, apenas el modal se cierra por cualquier vía.
let _txnEditChargeId = null;
let _txnEditObserver = null;
const _CC_PAID_EDIT_MSG = 'Esta compra ya tiene cuotas pagadas (o un ajuste): lo de la tarjeta (tarjeta, monto, fecha, cuotas, descuento) no se puede cambiar; lo de Balance sí. Si el monto está mal, usá «Corregir el monto con un ajuste». Si la compra no va, borrala: te pregunta si esa plata vuelve a tu cuenta o queda a favor en la tarjeta.';
// Lo de la compra que es de la tarjeta (bloque «Tarjeta»): tarjeta, monto, fecha, cantidad de cuotas, Plan Z, descuento, reintegro,
// plata de un tercero y quién la cubre. El modo now1/nowInst/deferred no: con las mismas cuotas, solo dice cuándo cuenta el gasto.
function _ccLadoTarjeta(c) {
  const r = c.refund, cv = c.cover;
  return JSON.stringify([c.cardId, c.amount, c.date, c.mode === 'advance', c.mode === 'now1' ? 1 : (c.installments || 1), !!c.z,
    c.discountPct || 0, c.amountOriginal || 0, c.mode === 'advance' ? c.toAccountId || '' : '',
    r ? [r.pct, r.amount, r.accountId || '', r.cardId || ''] : null,
    cv ? [cv.who || '', (cv.periods || []).map(p => [p.month, p.amount])] : null]);
}
// Cambios que mueven plata (todo lo de la tarjeta): con algo ya pagado de la compra no se permiten.
const _ccMuevePlata = (a, b) => _ccLadoTarjeta(a) !== _ccLadoTarjeta(b);
// Compra con cuotas ya pagadas (o plata ya pagada que la cubre): al editarla, el bloque «Tarjeta» queda bloqueado.
let _txnCardLock = '';   // texto del motivo, o '' sin bloqueo
const _TXN_CARD_LOCK_IDS = ['txnAccount', 'txnAmount', 'ccChDate', 'ccChMode', 'ccChInst', 'ccChZ', 'ccChToAcc', 'ccChCover', 'ccCoverWho', 'txnRefundAcc'];
function _ccLockApply() {
  const on = !!_txnCardLock && !!_txnEditChargeId, note = document.getElementById('txnCardLock');
  if (!note) return;
  _TXN_CARD_LOCK_IDS.forEach(id => { const el = document.getElementById(id); if (el && on) el.disabled = true; });
  document.querySelectorAll('#txnDiscount button, #txnDiscKind button, #ccCoverBox input, #ccCoverBox button').forEach(b => { if (on) b.disabled = true; });
  note.textContent = on ? _txnCardLock : '';
  note.style.display = on ? '' : 'none';
  // «Corregir el monto con un ajuste»: solo con el bloque bloqueado y en una compra que es gasto (no de un tercero ni cubierta)
  const ajRow = document.getElementById('txnAjusteRow');
  if (ajRow) {
    const ch = on && (S.cardCharges || []).find(c => c && c.id === _txnEditChargeId);
    ajRow.style.display = ch && ch.mode !== 'advance' && !ch.cover ? '' : 'none';
    if (!on) { document.getElementById('txnAjusteBox').style.display = 'none'; document.getElementById('txnAjusteBtn').style.display = ''; }
  }
}
function _ccLockOff() {
  _txnCardLock = '';
  _TXN_CARD_LOCK_IDS.forEach(id => { const el = document.getElementById(id); if (el && id !== 'ccChCover') el.disabled = false; });
  document.querySelectorAll('#txnDiscount button, #txnDiscKind button, #ccCoverBox input, #ccCoverBox button').forEach(b => { b.disabled = false; });
  if (typeof _coverSyncUi === 'function') _coverSyncUi();   // la casilla de "la cubre otra persona" tiene su propia regla
  _ccLockApply();
}
function _setTxnEditMode(id) {
  _txnEditChargeId = id || null;
  const g = (i) => document.getElementById(i);
  g('txnModalTitle').textContent = id ? 'Editar compra' : 'Registrar movimiento';
  g('txnSaveBtn').textContent = id ? 'Guardar cambios' : 'Registrar';
  g('txnDeleteChargeBtn').style.display = id ? '' : 'none';
  g('txnType').disabled = !!id;   // una compra con tarjeta es siempre un gasto
  // Al editar, la modalidad dice solo cómo se paga (1 pago o en cuotas); cuándo cuenta el gasto va en el bloque Balance.
  const lbl = { now1: ['Consumo inmediato, 1 pago', '1 pago'], nowInst: ['En cuotas, uso inmediato', 'En cuotas'] };
  [...g('ccChMode').options].forEach(o => {
    if (lbl[o.value]) o.textContent = lbl[o.value][id ? 1 : 0];
    if (o.value === 'deferred') { o.hidden = !!id; o.disabled = !!id; }
  });
  const cur = [...g('ccChFrom').options].find(o => o.value === 'cur');
  if (cur) cur.textContent = id ? 'El mes de la compra' : 'Este mes';
  if (!id) _ccLockOff();
  k1Render();   // en edición no hay fichas ni sugerencias
}
function _watchTxnModalClose() {
  if (_txnEditObserver) return;
  const modal = document.getElementById('modal-add-txn');
  _txnEditObserver = new MutationObserver(() => {
    if (_txnEditChargeId && !modal.classList.contains('open')) {
      _setTxnEditMode(null);
      document.getElementById('txnName').value = '';
      document.getElementById('txnAmount').value = '';
    }
  });
  _txnEditObserver.observe(modal, { attributes: true, attributeFilter: ['class'] });
}

// Compra en la forma que se combina (ver _combinarEdicion). Lo que solo tiene sentido junto va en una sola pieza.
const _cePieza = v => JSON.stringify(v === undefined ? null : v);
function _ceForma(c) {
  return {
    cardId: c.cardId, date: c.date, name: c.name || '', category: c.category || '',
    monto: _cePieza({ amount: c.amount, discountPct: c.discountPct, amountOriginal: c.amountOriginal }),
    cuotas: _cePieza({ installments: c.mode === 'now1' ? 1 : (c.installments || 1), z: c.z || undefined }),
    consumo: _cePieza(c.mode === 'deferred' ? { consumeMonths: c.consumeMonths, consumeFrom: c.consumeFrom } : null),
    adelanto: _cePieza(c.mode === 'advance' ? c.toAccountId || '' : null),
    reintegro: _cePieza(c.refund ? { pct: c.refund.pct, accountId: c.refund.accountId || '', cardId: c.refund.cardId } : null),
    cubre: _cePieza(c.cover ? { accountId: c.cover.accountId, who: c.cover.who, periods: (c.cover.periods || []).map(p => ({ month: p.month, amount: p.amount, collected: p.collected || 0 })) } : null),
  };
}
// La compra que hay que guardar: la de ahora con lo que se cambió en la ventana (mio = lo que se lee al guardar).
function _ceCombinar(ahora, mio) {
  if (_eq(_ceEdit.orig, ahora)) return mio;
  const m = _ceForma(mio), r = _combinarEdicion(_ceForma(_ceEdit.orig), _ceForma(ahora), _ceForma(_ceEdit.base), m);
  // Descuento o reintegro, nunca los dos: si cada uno vino de un lado, la plata entera es la de la ventana. descuento-o-reintegro-manda-la-ventana
  if (JSON.parse(r.monto).discountPct && JSON.parse(r.reintegro)) { r.monto = m.monto; r.reintegro = m.reintegro; }
  const x = { ...ahora, cardId: r.cardId, date: r.date, name: r.name, category: r.category };
  ['consumeMonths', 'consumeFrom', 'z', 'toAccountId', 'discountPct', 'amountOriginal', 'refund', 'cover'].forEach(k => delete x[k]);
  const consumo = JSON.parse(r.consumo), adelanto = JSON.parse(r.adelanto), reintegro = JSON.parse(r.reintegro), cubre = JSON.parse(r.cubre);
  Object.assign(x, JSON.parse(r.monto), JSON.parse(r.cuotas));
  if (adelanto !== null) Object.assign(x, { mode: 'advance', toAccountId: adelanto, category: '' });
  else if (consumo) Object.assign(x, { mode: 'deferred' }, consumo);
  else x.mode = x.installments > 1 ? 'nowInst' : 'now1';
  if (reintegro) x.refund = { ...reintegro, amount: _ccRound(x.amount - _discountFinal(x.amount, reintegro.pct)), txnId: '' };
  if (cubre) x.cover = cubre;
  return x;
}
let _ceEdit = null;   // { orig, base } de la compra abierta
const _CE_BORRADA = 'Esta compra se borró en el otro equipo';
// La compra sale de la tarjeta: lo que no se tocó en la ventana se muestra como está ahora antes de crear el gasto.
function _ceRefrescar(ch) {
  const mio = _ccReadCharge(), b = _ceForma(_ceEdit.base), m = _ceForma(mio), g = id => document.getElementById(id);
  if (m.name === b.name) g('txnName').value = ch.name || '';
  if (m.category === b.category && ch.category) fillTxnCategorySelect('txnCategory', ch.category);
  // Monto, descuento y reintegro se combinan como al guardar dentro de la tarjeta (_ceCombinar) y se muestran juntos. descuento-junto-al-monto
  // Se leen de los controles: sin tarjeta puede no admitirse reintegro (otro mes) y eso no cuenta como haber tocado el que traía.
  const total = montoOpc('txnAmount') || 0, pct = _txnDiscountPct(), disc = pct > 0 && total > 0 && _ccTwoDecimals(total);
  const conReintegro = disc && (_txnRefundAllowed() ? _txnDiscountKind() === 'refund' : !!(_ceEdit.base.refund && _ceEdit.base.refund.pct === pct));
  const enPrecio = disc && !conReintegro;
  const plata = { ...mio, amount: enPrecio ? _discountFinal(total, pct) : total, discountPct: enPrecio ? pct : undefined,
    amountOriginal: enPrecio ? total : undefined, refund: conReintegro ? _refundFromForm(pct, total) : undefined };
  const x = _ceCombinar(ch, plata), xf = _ceForma(x), pf = _ceForma(plata);
  if (xf.monto === pf.monto && xf.reintegro === pf.reintegro) return;   // nada de plata cambió afuera: los controles quedan como están
  const nuevoPct = x.refund ? x.refund.pct : x.discountPct || 0;
  g('txnAmount').value = montoTxt(x.discountPct > 0 && x.amountOriginal > 0 ? x.amountOriginal : x.amount);
  setTxnDiscount(nuevoPct);
  if (nuevoPct) setTxnDiscKind(x.refund ? 'refund' : 'price', _refundSelectValue(x.refund));
}

function openEditCardCharge(id) {
  const ch = (S.cardCharges || []).find(c => c.id === id);
  if (!ch) return;
  if (ch.ajuste) { showToast('Un ajuste no se edita: deshacelo en Tarjetas → Compras y, si hace falta, cargalo de nuevo.', 5000); return; }
  if (_coverCollectedAny(ch)) { showToast(_COVER_EDIT_MSG, 5500); return; }
  if (!(S.cards || []).some(c => c.id === ch.cardId)) { showToast('La tarjeta de esta compra ya no existe. Borrá la compra y cargala de nuevo.', 5500); return; }
  const g = (i) => document.getElementById(i);
  openModal('modal-add-txn');   // initTxnForm deja el formulario en modo alta; abajo se precarga la compra
  _watchTxnModalClose();
  _setTxnEditMode(id);
  g('txnType').value = 'expense';
  g('txnCurrency').value = 'ARS';   // si la sacás de la tarjeta, queda en pesos como la compra
  fillTxnPaymentSelect(_TXN_CARD_PREFIX + ch.cardId);
  fillTxnCategorySelect('txnCategory', ch.category || '');
  g('txnName').value = ch.name || '';
  g('txnAmount').value = montoTxt(ch.discountPct > 0 && ch.amountOriginal > 0 ? ch.amountOriginal : ch.amount);   // con descuento se carga el total
  g('ccChDate').value = ch.date;
  // La modalidad muestra solo cómo se paga: "uso diferido" se ve como 1 pago o en cuotas, y su reparto en el bloque Balance.
  g('ccChMode').value = ch.mode === 'deferred' ? ((ch.installments || 1) > 1 ? 'nowInst' : 'now1') : ch.mode;
  g('ccChInst').value = ch.installments || 3;
  g('ccChMonths').value = ch.mode === 'deferred' ? (ch.consumeMonths || 1) : 1;
  g('ccChFrom').value = ch.consumeFrom ? 'pick' : 'cur'; g('ccChFromMes').value = ch.consumeFrom || ''; onCcFromChange(true);
  g('ccChZ').checked = !!ch.z;
  g('ccChToAcc').innerHTML = _ccAccountOptions(ch.toAccountId || '', '— Elegí una cuenta —');
  _coverLoad(ch);
  onTxnPaymentChange();
  if (ch.refund && ch.refund.pct > 0) { setTxnDiscount(ch.refund.pct); setTxnDiscKind('refund', _refundSelectValue(ch.refund)); }
  else { setTxnDiscount(ch.discountPct > 0 ? ch.discountPct : 0); if (ch.discountPct > 0) setTxnDiscKind('price'); }
  const pagadas = _ccPaidInstallments(ch).length, ajustes = _ccAjustesDe(ch.id).length;
  if (pagadas || _ccPlataLiberada(ch).total > 0 || ajustes) {
    _txnCardLock = pagadas
      ? `Ya pagaste ${pagadas === 1 ? '1 cuota' : `${pagadas} cuotas`} de esta compra: la tarjeta, el monto, la fecha, las cuotas y el descuento quedan como están. Para cambiarlos, deshacé ${pagadas === 1 ? 'ese pago' : 'esos pagos'} en Tarjetas → Pagos. Lo de Balance sí se puede cambiar.`
      : ajustes ? 'Esta compra tiene un ajuste de monto: la tarjeta, el monto, la fecha, las cuotas y el descuento quedan como están. Para cambiarlos, deshacé el ajuste en Tarjetas → Compras. Lo de Balance sí se puede cambiar.'
      : 'Ya hay pagos que cubren parte de esta compra: la tarjeta, el monto, la fecha, las cuotas y el descuento quedan como están. Lo de Balance sí se puede cambiar.';
    if (ch.montoCorregido > 0) _txnCardLock += ` Monto corregido con ajustes: ${_ccPesos(ch.montoCorregido)}.`;
  }
  _ccBalanceRowsSync();
  // 👍/👎: automática en todos sus gastos → sigue a la categoría; si no, se muestra lo que tiene y no se cambia sin tocarlo.
  const suyos = (S.transactions || []).filter(t => t.cardChargeId === ch.id), marcas = new Set(suyos.map(t => t.verdict || ''));
  const comun = marcas.size === 1 ? [...marcas][0] : '';
  const aMano = new Set([...suyos.filter(_marcaManual).map(t => t.verdict || ''), ...Object.values(ch.marcasPend || {})]);
  if (!aMano.size && ch.verdict !== undefined) aMano.add(ch.verdict);
  if (aMano.size === 1) { _mkPoner('txn', 'queda', [...aMano][0]); _mkEstado.txn.fija = true; }
  else if (!aMano.size && suyos.every(t => _marcaAuto(t) || (t.verdictAuto === undefined && !t.verdict && !_catMarca(t.category)))) _mkPoner('txn', 'auto', comun, suyos.length ? ch.category || '' : undefined);
  else _mkPoner('txn', 'queda', ch.verdict !== undefined ? ch.verdict : comun);
  _ceEdit = { orig: JSON.parse(JSON.stringify(ch)), base: _ccReadCharge() };
}

// Guarda la compra editada (la llama _saveTxnCardCharge con la compra ya leída y validada): reemplaza el cargo
// conservando su id, rehace sus gastos y ajusta el saldo si es (o era) plata de un tercero.
function _saveEditedCardCharge(ch) {
  const idx = (S.cardCharges || []).findIndex(c => c.id === _txnEditChargeId);
  if (idx < 0) { showToast(_CE_BORRADA, 5000); return; }
  const old = S.cardCharges[idx];
  const soloBalance = !_ccMuevePlata(old, ch);
  if (!soloBalance && (_ccPaidInstallments(old).length || _ccPlataLiberada(old).total > 0 || _ccAjustesDe(old.id).length)) { closeModal('modal-add-txn'); showToast(_CC_PAID_EDIT_MSG, 5500); return; }
  if (soloBalance) return _ccGuardarSoloBalance(idx, old, ch);
  if (_coverCollectedAny(old)) { closeModal('modal-add-txn'); showToast(_COVER_EDIT_MSG, 5500); return; }
  ch.id = old.id;
  if (ch.mode === 'now1') delete ch.installments;
  const oldAcc = old.mode === 'advance' ? S.accounts.find(a => a.id === old.toAccountId) : null;
  if (oldAcc) oldAcc.balance = _ccRound(oldAcc.balance - old.amount);
  if (old.cover) _coverRevert(old);   // lo que se le debía a la persona vuelve atrás; si sigue cubierta, se aplica de nuevo abajo
  S.cardCharges[idx] = ch;
  cmGrupoAbrir('compras:' + String(ch.date || '').slice(0, 7));
  if (ch.cover) _coverApply(ch);
  const marcas = _mkEstado.txn && _mkEstado.txn.modo === 'mano' ? new Map() : _marcasTomar(`cc:${old.id}:`, CMTarjetas.expenseSchedule(old));
  S.transactions = (S.transactions || []).filter(t => t.cardChargeId !== old.id);
  _removeRefundOf(old.id);   // el reintegro viejo se revierte y, si corresponde, se aplica el nuevo (sin duplicar)
  if (ch.mode === 'advance') {
    const acc = S.accounts.find(a => a.id === ch.toAccountId);
    acc.balance = _ccRound(acc.balance + ch.amount);
  }
  if (ch.refund) _addRefund(ch, ch.name || 'Compra con tarjeta', ch.date);
  closeModal('modal-add-txn');
  materializeCardExpenses();
  _marcasReponer(marcas, ch, `cc:${ch.id}:`, CMTarjetas.expenseSchedule(ch));
  snapshotNW();
  saveState(); renderFinanzasTab();
  const card = S.cards.find(c => c.id === ch.cardId);
  if (cardUsed(card) > card.limit) showToast('Compra actualizada. Ojo: te pasaste del límite de la tarjeta', 5000);
  else showToast('Compra actualizada');
}

// Guardar cuando solo cambió lo del bloque Balance (descripción, categoría, en cuántos meses y desde cuándo cuenta el gasto):
// la compra conserva todo lo de la tarjeta y solo se rehacen sus gastos por mes. No toca saldos de cuentas, pagos, reintegro ni
// lo que debe otra persona: el usado y el calendario de la tarjeta quedan idénticos.
function _ccGuardarSoloBalance(idx, old, ch) {
  const nuevo = { ...old, name: ch.name, category: ch.category, mode: ch.mode };
  delete nuevo.consumeMonths; delete nuevo.consumeFrom;
  if (ch.mode === 'deferred') { nuevo.consumeMonths = ch.consumeMonths; if (ch.consumeFrom) nuevo.consumeFrom = ch.consumeFrom; }
  if (nuevo.mode === 'now1') delete nuevo.installments; else nuevo.installments = ch.mode === 'now1' ? 1 : ch.installments;
  if (ch.verdict !== undefined) nuevo.verdict = ch.verdict;
  if (_mkEstado.txn && _mkEstado.txn.modo === 'mano') delete nuevo.marcasPend; else if (nuevo.marcasPend) nuevo.marcasPend = { ...nuevo.marcasPend };
  const marcas = _mkEstado.txn && _mkEstado.txn.modo === 'mano' ? new Map() : _marcasTomar(`cc:${old.id}:`, CMTarjetas.expenseSchedule(old));
  const antes = JSON.stringify(CMTarjetas.expenseSchedule(old)), despues = JSON.stringify(CMTarjetas.expenseSchedule(nuevo));
  S.cardCharges[idx] = nuevo;
  S.transactions = (S.transactions || []).filter(t => t.cardChargeId !== old.id);
  closeModal('modal-add-txn');
  materializeCardExpenses();
  _marcasReponer(marcas, nuevo, `cc:${nuevo.id}:`, CMTarjetas.expenseSchedule(nuevo));
  saveState(); renderFinanzasTab();
  showToast(antes !== despues ? 'Listo: cambió cuándo cuenta en el balance. La tarjeta queda igual.' : 'Compra actualizada');
}

// «Corregir el monto con un ajuste» (compra con el bloque Tarjeta bloqueado): la diferencia entra como ajuste en el próximo resumen
// abierto (el de una compra de hoy) y el gasto de la compra pasa a contar el monto correcto en sus mismos meses. No toca pagos ni cuentas.
function openCcAjusteCompra() {
  const ch = (S.cardCharges || []).find(c => c && c.id === _txnEditChargeId);
  if (!ch) return;
  document.getElementById('txnAjusteBtn').style.display = 'none';
  document.getElementById('txnAjusteBox').style.display = '';
  const el = document.getElementById('txnAjusteMonto');
  el.value = montoTxt(ch.montoCorregido > 0 ? ch.montoCorregido : ch.amount);
  ccAjusteCompraPreview();
  el.focus();
}
function _ccAjusteCompraLeer() {
  const ch = (S.cardCharges || []).find(c => c && c.id === _txnEditChargeId);
  const card = ch && (S.cards || []).find(c => c.id === ch.cardId);
  if (!ch || !card) return { error: 'Esa compra ya no existe.' };
  const raw = document.getElementById('txnAjusteMonto').value.trim(), v = parseMonto(raw);
  if (raw === '' || !isFinite(v) || v <= 0 || !_ccTwoDecimals(v)) return { error: 'Escribí el monto correcto de la compra (mayor a 0, hasta 2 decimales).' };
  const dif = _ccRound(v - (ch.montoCorregido > 0 ? ch.montoCorregido : ch.amount));
  if (!dif) return { error: 'Es el mismo monto: no hay nada que ajustar.' };
  return { ch, v, dif, st: CMTarjetas.statementFor(card, getActiveDate()) };
}
function ccAjusteCompraPreview() {
  const r = _ccAjusteCompraLeer();
  document.getElementById('txnAjustePrev').textContent = r.error
    || `La diferencia (${_ccSigno(r.dif)}) entra como ajuste en el próximo resumen (cierra el ${_ccDate(r.st.closeDate)} y vence el ${_ccDate(r.st.dueDate)}). `
      + `El gasto de la compra pasa a contar ${_ccPesos(r.v)} en sus mismos meses. No se tocan los pagos ni tus cuentas.`;
}
function saveCcAjusteCompra() {
  const r = _ccAjusteCompraLeer();
  if (r.error) { document.getElementById('txnAjustePrev').textContent = r.error; return; }
  S.cardCharges.push({ id: uid(), cardId: r.ch.cardId, date: getActiveDate(), amount: r.dif, mode: 'now1', category: r.ch.category || '',
    name: `Ajuste: ${r.ch.name || 'Compra con tarjeta'}`.slice(0, 80), ajuste: 'compra', ref: r.ch.id, ...(r.ch.verdict !== undefined ? { verdict: r.ch.verdict } : {}) });
  _ccRecalcCorregido(r.ch.id);
  closeModal('modal-add-txn');
  materializeCardExpenses(); snapshotNW(); saveState(); renderFinanzasTab();
  showToast(`Ajuste de ${_ccSigno(r.dif)} en el resumen que vence el ${_ccDate(r.st.dueDate)}. El gasto de la compra cuenta ${_ccPesos(r.v)}.`, 5500);
}

// Editar compra con medio de pago "— Ninguna —" o una cuenta: la compra deja la tarjeta (se quitan cuotas, gastos,
// reintegro y lo que debía otra persona, como al borrarla) y queda un gasto común con la fecha de la compra.
// Primero se crea el gasto (si el formulario tiene un error, no se toca la compra).
function _cardChargeToTxn() {
  const id = _txnEditChargeId;
  const ch = (S.cardCharges || []).find(c => c.id === id);
  if (!ch) { showToast(_CE_BORRADA, 5000); return; }
  if (_ccPaidInstallments(ch).length || _ccPlataLiberada(ch).total > 0 || _ccAjustesDe(id).length) { closeModal('modal-add-txn'); showToast(_CC_PAID_EDIT_MSG, 5500); return; }
  if (!document.getElementById('txnName').value.trim()) { showToast('Escribe la descripción'); return; }   // antes del aviso
  if (!confirm(`¿Sacar "${ch.name || 'Compra con tarjeta'}" de la tarjeta? Se quitan sus cuotas y queda como un gasto común, sin tarjeta.`)) return;
  _ceRefrescar(ch);
  const nuevo = uid();
  addTransaction(ch.date, nuevo);
  const gasto = S.transactions.find(t => t.id === nuevo);
  if (!gasto) return;   // no se guardó (falta la descripción, etc.): la compra queda como estaba
  gasto.vieneDe = [id];   // de qué compra salió: si el otro equipo la editó, al combinar no se cobra dos veces (_origenCombinar). sacar-anota-su-origen
  const acc = ch.mode === 'advance' ? S.accounts.find(a => a.id === ch.toAccountId) : null;
  S.cardCharges = S.cardCharges.filter(c => c.id !== id);
  S.transactions = S.transactions.filter(t => t.cardChargeId !== id);
  _removeRefundOf(id);
  if (ch.cover) _coverRevert(ch);
  if (acc) acc.balance = _ccRound(acc.balance - ch.amount);
  snapshotNW();
  saveState(); renderFinanzasTab();
  showToast('Listo: la compra salió de la tarjeta y quedó como gasto común', 4000);
}

// "Borrar compra" del formulario de edición: mismo confirm que en Tarjetas → Compras.
function deleteCardChargeFromForm() {
  if (_coverTxnEditId) { _deleteCoverTxn(_coverTxnEditId); return; }
  const id = _txnEditChargeId;
  if (!id) return;
  deleteCardCharge(id);
  if (!(S.cardCharges || []).some(c => c.id === id)) closeModal('modal-add-txn');
}

// Borrar una compra. Si ya tiene plata pagada (cuotas pagadas solas, desde Cuotas o a mano), pregunta qué pasa con esa plata
// (modal-cc-borrar): vuelve a la cuenta de la que salió, o queda a favor en la tarjeta y se descuenta de lo próximo.
let _ccDelPend = null;
function deleteCardCharge(id) {
  const ch = (S.cardCharges || []).find(c => c.id === id);
  if (!ch) return;
  if (ch.ajuste) { undoCcAjuste(id); return; }
  if (_ccAjustesDe(id).length) { showToast('Esta compra tiene un ajuste de monto: deshacé el ajuste primero (Tarjetas → Compras).', 5500); return; }
  if (_coverCollectedAny(ch)) { showToast('Esta compra ya tiene cobros registrados: deshacé los cobros primero.', 5500); return; }
  const acc = ch.mode === 'advance' ? S.accounts.find(a => a.id === ch.toAccountId) : null;
  let msg = `¿Borrar la compra "${ch.name || 'Compra con tarjeta'}" de ${_ccPesos(ch.amount)}? Se quitan sus cuotas y sus gastos.`;
  if (ch.cover) msg += `\n\nSe quitan ${_ccPesos(ch.amount)} de "${_COVER_ACC_PREFIX}${_coverWho(ch)}", que es lo que ${_coverWho(ch)} te iba a pagar.`;
  if (acc) msg += `\n\nSe descuentan ${_ccPesos(ch.amount)} de "${acc.name}", que son los que habían entrado.`;
  const rfNote = _refundNote(id);
  if (rfNote) msg += `\n\n${rfNote}`;
  const lib = _ccPlataLiberada(ch);
  if (lib.total > 0) { _ccAskDeletePaid(ch, msg, lib); return; }
  const cardCh = (S.cards || []).find(c => c.id === ch.cardId);
  if (cardCh && !CMTarjetas.chargeCounts(cardCh, ch) && _ccPaidInstallments(ch).length) msg += '\n\nEs anterior al arranque de la tarjeta: lo que debés y tus cuentas no cambian.';
  if (!confirm(msg)) return;
  _ccRemoveCharge(ch, acc);
  showToast('Compra borrada', 3000);
}

function _ccAskDeletePaid(ch, msg, lib) {
  const plan = _ccPlanDevolucion(ch, lib);
  const porCuenta = new Map();
  plan.forEach(x => { if (x.acc) porCuenta.set(x.acc, (porCuenta.get(x.acc) || 0) + x.cents); });
  const vuelve = [...porCuenta.values()].reduce((s, c) => s + c, 0) / 100;
  const queda = _ccRound(lib.total - vuelve);
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const nombre = card ? card.name : 'la tarjeta';
  const lista = [...porCuenta].map(([a, c]) => `${_ccPesos(c / 100)} a "${a.name}"`).join(' y ');
  // ¿La pagó solo plata que la tarjeta ya tenía a favor (de antes de la compra, marcada «a favor» o de reintegros)? Entonces por esta compra no
  // salió nada de una cuenta: lo que corresponde es que vuelva a quedar a favor. compra-pagada-con-saldo-a-favor
  // Tiene que haber habido saldo a favor justo antes de la compra (lo usado, sin ella ni nada posterior, menor que cero): un pago anterior puede ser
  // de otra compra, y uno «a favor» puede ser de después. Del mismo día solo cuenta lo marcado «a favor», y si ese día no hubo otro pago.
  const pagos = (S.cardPayments || []).filter(p => p && p.cardId === ch.cardId && +p.amount > 0 && !p.anulado);
  const mismoDia = !pagos.some(p => p.date === ch.date && p.favor !== true);
  const previo = p => p.date < ch.date || (p.date === ch.date && p.favor === true && mismoDia);
  const habia = card && window.CMTarjetas ? -CMTarjetas.used(card, S.cardCharges.filter(c => c.id !== ch.id && c.date <= ch.date), pagos.filter(previo)) : 0;
  const deFavor = habia >= lib.total && plan.every(x => previo(x.p) && !String(x.p.key || '').startsWith('auto:'));
  const cab = msg.replace(/^¿Borrar la compra/, 'Vas a borrar la compra').replace(/\? Se quitan/, '. Se quitan');
  const txt = deFavor ? [cab,
    lib.total < ch.amount
      ? `El saldo a favor que ya tenías en ${nombre} pagó ${_ccPesos(lib.total)} de esta compra: esa parte no salió ahora de tus cuentas.`
      : `Esta compra la pagó el saldo a favor que ya tenías en ${nombre}: por ella no salió plata de tus cuentas.`,
    `• Queda a favor: esos ${_ccPesos(lib.total)} vuelven a quedar a favor en ${nombre} y se descuentan de lo próximo que tengas que pagar.`,
    ...(vuelve > 0 ? [`• Vuelve a la cuenta: solo si el banco te devolvió esa plata. Suma ${lista} y lo descuenta del saldo a favor.`] : [])] : [cab,
    `De esta compra ya pagaste ${_ccPesos(lib.total)}. ¿Qué hacemos con esa plata?`,
    vuelve > 0
      ? `• Vuelve a la cuenta: ${lista}.${queda > 0 ? ` Los otros ${_ccPesos(queda)} no salieron de una cuenta que exista (reintegro o cuenta borrada): quedan a favor en ${nombre}.` : ''}`
      : '• No puede volver a una cuenta: esa plata no salió de una cuenta que todavía exista.',
    `• Queda a favor: ${nombre} queda con ${_ccPesos(lib.total)} a favor, que se descuenta de lo próximo que tengas que pagar.`];
  _ccDelPend = ch.id;
  document.getElementById('ccDelTxt').innerHTML = txt.map(t => `<p>${escHtml(t).replace(/\n/g, '<br>')}</p>`).join('');
  document.getElementById('ccDelCuenta').style.display = vuelve > 0 ? '' : 'none';
  [['ccDelFavor', deFavor], ['ccDelCuenta', !deFavor]].forEach(([b, si]) => { const c = document.getElementById(b).classList; c.toggle('btn-primary', si); c.toggle('btn-ghost', !si); });   // se destaca el que corresponde
  openModal('modal-cc-borrar');
}

// destino: 'cuenta' (la plata vuelve a la cuenta de cada pago) o 'favor' (queda en la tarjeta).
function confirmDeleteCardCharge(destino) {
  const id = _ccDelPend;
  _ccDelPend = null;
  closeModal('modal-cc-borrar');
  const ch = id && (S.cardCharges || []).find(c => c.id === id);
  if (!ch) return;
  const card = (S.cards || []).find(c => c.id === ch.cardId);
  const reset = !!card && CMTarjetas.hasReset(card);
  // Se recalcula sobre el estado de ahora (pudo llegar un cambio por sync con la ventana abierta).
  const lib = _ccPlataLiberada(ch), plan = _ccPlanDevolucion(ch, lib);
  const resto = new Map(card ? CMTarjetas.dueTotals(card, S.cardCharges.filter(c => c.id !== ch.id), '1900-01-01', '2999-12-31', S.cardDues || []).map(d => [d.dueDate, d.amount]) : []);
  const bajar = (p, cents) => {
    p.amount = _ccRound(p.amount - cents / 100);
    if (p.amount > 0) return;
    p.amount = 0;
    // Un automático cuyo vencimiento todavía tiene otras compras se queda (en 0) para que ese vencimiento no se cobre de nuevo.
    if (!String(p.key || '').startsWith('auto:') || !resto.get(p.date)) S.cardPayments = S.cardPayments.filter(x => x !== p);
  };
  let vuelto = 0;
  const favor = new Map(), deDonde = new Map();   // cuenta → plata a favor, y los pagos de los que sale
  plan.forEach(x => {
    if (destino === 'cuenta' && x.acc) {
      x.acc.balance = _ccRound(x.acc.balance + x.cents / 100);
      vuelto += x.cents;
      bajar(x.p, x.cents);
    } else if (!reset) {
      // Sin arranque el motor no arrastra lo pagado de más: pasa a un pago "a favor", que sí se arrastra a lo próximo.
      // También al devolver, lo que salió de una cuenta que ya no existe. devolver-sin-cuenta-queda-a-favor
      const k = x.p.accountId || '';
      favor.set(k, (favor.get(k) || 0) + x.cents);
      deDonde.set(k, [...new Set([...(deDonde.get(k) || []), x.p.key])]);
      bajar(x.p, x.cents);
    }
  });
  const today = getActiveDate();
  favor.forEach((cents, accountId) => {
    const pid = uid(), de = deDonde.get(accountId);   // `de`: ese pago, si salió todo de uno solo (al combinar dos equipos lo sigue a su cuenta)
    S.cardPayments.push({ id: pid, key: `manual:${pid}`, cardId: ch.cardId, date: today, amount: cents / 100, accountId, kind: 'manual', favor: true, compra: ch.id, ...(de.length === 1 && de[0] ? { de: de[0] } : {}), note: `A favor: ${ch.name || 'compra'} borrada` });
  });
  const acc = ch.mode === 'advance' ? S.accounts.find(a => a.id === ch.toAccountId) : null;
  _ccRemoveCharge(ch, acc);
  if (_txnEditChargeId === ch.id) closeModal('modal-add-txn');
  const queda = _ccRound(lib.total - vuelto / 100);
  showToast(vuelto
    ? `Compra borrada: ${_ccPesos(vuelto / 100)} volvieron a tu cuenta${queda > 0 ? ` y ${_ccPesos(queda)} quedaron a favor en la tarjeta` : ''}`
    : `Compra borrada: ${_ccPesos(lib.total)} quedaron a favor en ${card ? card.name : 'la tarjeta'}`, 5000);
}

function _ccRemoveCharge(ch, acc) {
  S.cardCharges = S.cardCharges.filter(c => c.id !== ch.id);
  S.transactions = (S.transactions || []).filter(t => t.cardChargeId !== ch.id);
  _removeRefundOf(ch.id);
  if (ch.cover) _coverRevert(ch);
  if (acc) acc.balance = _ccRound(acc.balance - ch.amount);
  snapshotNW();
  saveState(); renderFinanzasTab();
}

// ── Compra con tarjeta que cubre otra persona ("La cubre Papá") — specs/compra-cubierta.md ──
// El cargo lleva `cover { accountId, who, periods:[{ month, amount, collected }] }`: la compra ocupa el límite y genera cuotas y
// vencimientos como cualquier otra (los meses de `periods` SOLO reparten los cobros, no tocan el cronograma), pero no es gasto
// (materializeCardExpenses la saltea) y lo que esa persona debe queda como saldo de la cuenta `prestamo` "A cobrar · <quién>".
// Cada cobro se guarda en S.coverCollections; la parte aplicada baja el saldo a cobrar y el resto entra como ingreso `Extra · <quién>`.
const _COVER_ACC_PREFIX = 'A cobrar · ';
// Personas elegibles = las cuentas "A cobrar · <nombre>" que ya existen (el selector guarda su id, no un nombre escrito).
const _coverPeople = () => (S.accounts || []).filter(a => a && a.type === 'prestamo' && String(a.name).startsWith(_COVER_ACC_PREFIX));
const _COVER_NEW = '__new__';
const _coverNorm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();   // «Papa» = «papá»
const _COVER_EDIT_MSG = 'Esta compra ya tiene cobros registrados: no se puede editar. Deshacé los cobros primero.';
const _coverCents = (n) => Math.round(n * 100);
const _ccMonthShort = (mk) => { const m = _CC_MONTHS[+mk.slice(5, 7) - 1]; return `${m.charAt(0).toUpperCase()}${m.slice(1, 3)} ${mk.slice(0, 4)}`; };
let _coverAuto = true;   // la fila única sigue sola al mes y al total de la compra hasta que el usuario toca algo

function _coverWho(ch) {
  const c = (ch && ch.cover) || {};
  if (c.who) return c.who;
  const a = (S.accounts || []).find(x => x.id === c.accountId);
  return a ? a.name.replace(_COVER_ACC_PREFIX, '') : 'otra persona';
}
const _coverCollectedAny = (ch) => !!(ch && ch.cover && (ch.cover.periods || []).some(p => (+p.collected || 0) > 0));
// Lo que cubre otra persona: compras con tarjeta (S.cardCharges) y gastos pagados desde una cuenta (S.transactions, type:'cover').
// Los dos llevan `cover { accountId, who, periods }`, `id`, `date` y `amount`: el cobro los trata igual (más viejo primero).
const _coverTxns = () => (S.transactions || []).filter(t => t && t.type === 'cover' && t.cover);
const _coverItems = () => (S.cardCharges || []).filter(c => c && c.cover).concat(_coverTxns());
const _coverItemById = (id) => _coverItems().find(c => c.id === id);
// «Deshacer último cobro» en la cuenta a cobrar: los gastos de cuenta no tienen otra pantalla donde deshacerlo.
function _coverUndoLastBtn(accId) {
  const cols = (Array.isArray(S.coverCollections) ? S.coverCollections : []).filter(c => c && c.accountId === accId && (c.applied || []).some(x => _coverTxns().some(t => t.id === x.chargeId)));
  const last = cols[cols.length - 1];
  return last ? ` <button class="btn btn-sm btn-cover acc-cobro acc-cobro-undo" data-undo-cobro onclick="undoCoverCollection('${escHtml(last.id)}')">Deshacer último cobro</button>` : '';
}
// Solo para datos viejos (compras que guardaron el nombre y no el id): enlaza por nombre, sin distinguir mayúsculas.
function _coverAccountByWho(who) {
  const name = (_COVER_ACC_PREFIX + who).toLowerCase();
  return (S.accounts || []).find(a => a.type === 'prestamo' && String(a.name).toLowerCase() === name);
}
// Alta: la deuda de la persona sube por el total de la compra (crea la cuenta "A cobrar · <quién>" si no existe).
function _coverApply(ch) {
  let acc = ch.cover.accountId ? (S.accounts || []).find(a => a.id === ch.cover.accountId && a.type === 'prestamo') : null;   // lo elegido de la lista
  if (!acc) acc = _coverAccountByWho(ch.cover.who);   // dato viejo sin id
  if (!acc) { acc = { id: uid(), name: _COVER_ACC_PREFIX + ch.cover.who, type: 'prestamo', balance: 0, currency: 'ARS', icon: '🤝' }; S.accounts.push(acc); }
  ch.cover.accountId = acc.id;
  acc.balance = _ccRound(acc.balance + ch.amount);
}
// Baja/edición: resta de la cuenta a cobrar lo que todavía no se cobró.
function _coverRevert(ch) {
  const acc = (S.accounts || []).find(a => a.id === ch.cover.accountId);
  const unpaid = (ch.cover.periods || []).reduce((s, p) => s + (+p.amount || 0) - (+p.collected || 0), 0);
  if (acc) acc.balance = _ccRound(acc.balance - unpaid);
}

// — Formulario —
function _coverOn() {
  const el = document.getElementById('ccChCover');
  if (!el || !el.checked) return false;
  return _txnPayCardId() ? document.getElementById('ccChMode').value !== 'advance' : _coverAcctOk();
}
// Gasto común (no tarjeta) que se puede cubrir: gasto en pesos pagado desde una cuenta real en pesos.
function _coverAcctOk() {
  const g = (id) => document.getElementById(id);
  if (!g('txnType') || g('txnType').value !== 'expense' || _txnPayCardId() || g('txnCurrency').value !== 'ARS') return false;
  const acc = (S.accounts || []).find(a => a.id === g('txnAccount').value);
  return !!acc && (!acc.currency || acc.currency === 'ARS');   // no consulta repUiOn: _repEligible llama a _txnDiscountPct → _coverOn (bucle); el choque con «Repartir en meses» se frena al guardar
}
// Arma el selector «Quién»: las personas que ya existen + «+ Nueva persona». `selId` = cuenta elegida; vacío = la primera (o nueva si no hay ninguna).
function _coverWhoFill(selId, nuevoNombre) {
  const sel = document.getElementById('ccCoverWho'), people = _coverPeople();
  sel.innerHTML = people.map(a => `<option value="${escHtml(a.id)}">${escHtml(a.name.slice(_COVER_ACC_PREFIX.length))}</option>`).join('')
    + `<option value="${_COVER_NEW}">+ Nueva persona</option>`;
  sel.value = people.some(a => a.id === selId) ? selId : selId === '' && people.length ? people[0].id : _COVER_NEW;
  document.getElementById('ccCoverNew').value = sel.value === _COVER_NEW ? (nuevoNombre || 'Papá') : 'Papá';
  _coverNewSync();
}
function _coverNewSync() {
  document.getElementById('ccCoverNewRow').style.display = document.getElementById('ccCoverWho').value === _COVER_NEW ? '' : 'none';
}
function onCoverWhoChange() { _coverNewSync(); updateCardChargePreview(); }
// Lo elegido en el formulario: cuenta existente (id + nombre) o persona nueva (sin id, con el nombre escrito).
function _coverWhoRead() {
  const v = document.getElementById('ccCoverWho').value;
  const a = v === _COVER_NEW ? null : _coverPeople().find(x => x.id === v);
  return a ? { accountId: a.id, who: a.name.slice(_COVER_ACC_PREFIX.length) }
           : { accountId: '', who: document.getElementById('ccCoverNew').value.trim() };
}
function _coverRowsSet(periods) {
  const el = document.getElementById('ccCoverRows');
  el.innerHTML = periods.map(p => `<div class="cc-cover-row">
    <input type="month" class="inp cc-cover-m" aria-label="Mes que cubre" value="${escHtml(p.month || '')}" oninput="_coverRowEdit()">
    <input type="text" inputmode="decimal" autocomplete="off" data-monto class="inp cc-cover-a" aria-label="Monto de ese mes" placeholder="0" value="${p.amount > 0 ? escHtml(montoTxt(p.amount)) : ''}" oninput="_coverRowEdit()">
    <button type="button" class="icon-btn" aria-label="Quitar este mes" onclick="removeCoverRow(this)">✕</button>
  </div>`).join('');
}
function _coverRowsRead() {
  return [...document.querySelectorAll('#ccCoverRows .cc-cover-row')].map(r => ({
    month: r.querySelector('.cc-cover-m').value, amount: (v => v.trim() === '' ? 0 : parseMonto(v))(r.querySelector('.cc-cover-a').value),
  }));
}
function _coverReset() {
  const g = (id) => document.getElementById(id);
  g('ccChCover').checked = false;
  _coverWhoFill('');
  g('ccCoverRows').innerHTML = '';
  _coverAuto = true;
  _coverSyncUi();
}
// Muestra la opción solo en compras con tarjeta que no son "plata de un tercero", la traba si hay descuento elegido y abre/cierra el detalle.
function _coverSyncUi() {
  const g = (id) => document.getElementById(id);
  const row = g('ccCoverRow');
  if (!row) return;
  const card = !!_txnPayCardId();
  const ok = card ? g('ccChMode').value !== 'advance' : _coverAcctOk();
  // La casilla vive dentro del bloque de la tarjeta; con una cuenta como medio de pago pasa al hueco de abajo (mismos ids).
  const dest = card ? g('txnCardPanel') : g('txnCoverSlot');
  if (dest && row.parentNode !== dest) { if (card) dest.insertBefore(row, g('ccChPreview')); else dest.appendChild(row); }
  ['ccCoverMonthsLbl', 'ccCoverRows', 'ccCoverAdd'].forEach(id => { g(id).style.display = card ? '' : 'none'; });   // un gasto de cuenta cubre un solo mes: el de su fecha
  row.style.display = ok ? '' : 'none';
  const cb = g('ccChCover');
  const blocked = ok && !cb.checked && _txnDiscountPct() > 0;
  cb.disabled = blocked;
  g('ccCoverHint').style.display = blocked ? '' : 'none';
  g('ccCoverBox').style.display = ok && cb.checked ? '' : 'none';
}
function onCoverToggle() {
  if (_coverOn() && _txnPayCardId() && !document.querySelector('#ccCoverRows .cc-cover-row')) { _coverAuto = true; _coverRowsSet([{ month: '', amount: 0 }]); }
  syncTxnDiscount();   // con "la cubre otra persona" no hay descuento ni reintegro
  _coverSyncUi();
  updateCardChargePreview();
}
function _coverRowEdit() { _coverAuto = false; updateCardChargePreview(); }
// Mientras no se toque nada, la fila única copia el mes de la compra y el total.
function _coverAutoSync() {
  if (!_coverOn() || !_coverAuto) return;
  const rows = document.querySelectorAll('#ccCoverRows .cc-cover-row');
  if (rows.length !== 1) return;
  const date = document.getElementById('ccChDate').value;
  rows[0].querySelector('.cc-cover-m').value = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '';
  rows[0].querySelector('.cc-cover-a').value = document.getElementById('txnAmount').value;
}
function addCoverRow() {
  _coverAuto = false;
  const rows = _coverRowsRead();
  const total = montoVal('txnAmount') || 0;
  const rest = _ccRound(total - rows.reduce((s, r) => s + (r.amount || 0), 0));
  const last = rows.map(r => r.month).filter(Boolean).sort().pop() || document.getElementById('ccChDate').value.slice(0, 7);
  let next = '';
  if (/^\d{4}-\d{2}$/.test(last)) { const idx = +last.slice(0, 4) * 12 + (+last.slice(5, 7) - 1) + 1; next = `${Math.floor(idx / 12)}-${String(idx % 12 + 1).padStart(2, '0')}`; }
  _coverRowsSet(rows.concat([{ month: next, amount: rest > 0 ? rest : 0 }]));
  updateCardChargePreview();
}
function removeCoverRow(btn) {
  if (document.querySelectorAll('#ccCoverRows .cc-cover-row').length <= 1) return;
  _coverAuto = false;
  btn.closest('.cc-cover-row').remove();
  updateCardChargePreview();
}
// Carga una compra cubierta al editarla.
function _coverLoad(ch) {
  document.getElementById('ccChCover').checked = !!ch.cover;
  if (!ch.cover) return;
  // El id manda; una compra vieja que solo guardó el nombre se enlaza a su cuenta por nombre (único uso del criterio viejo).
  const acc = (S.accounts || []).find(a => a.id === ch.cover.accountId) || _coverAccountByWho(_coverWho(ch));
  _coverWhoFill(acc ? acc.id : _COVER_NEW, _coverWho(ch));
  _coverRowsSet(ch.cover.periods);
  _coverAuto = false;
}
function _coverSumHint(ch) {
  const el = document.getElementById('ccCoverSum');
  if (!el) return;
  if (!ch.cover) { el.textContent = ''; return; }
  if (!(ch.amount > 0)) { el.textContent = 'Cargá el monto de la compra para repartirlo en meses.'; return; }
  const sum = ch.cover.periods.reduce((s, p) => s + _coverCents(p.amount || 0), 0), total = _coverCents(ch.amount), diff = Math.abs(sum - total) / 100;
  el.textContent = sum === total ? `Los meses suman ${_ccPesos(total / 100)}: coincide con el total.`
    : sum < total ? `Faltan ${_ccPesos(diff)} para llegar al total de ${_ccPesos(total / 100)}.`
    : `Te pasás por ${_ccPesos(diff)} del total de ${_ccPesos(total / 100)}.`;
}
function _coverError(ch) {
  const c = ch.cover;
  if (!c.who) return 'Escribí el nombre de quién cubre la compra.';
  if (c.who.length > 40) return 'El nombre puede tener hasta 40 caracteres.';
  if (!c.accountId && _coverPeople().some(a => _coverNorm(a.name.slice(_COVER_ACC_PREFIX.length)) === _coverNorm(c.who))) return `Ya existe «${c.who}» en la lista: elegila en vez de escribirla.`;   // evita una segunda cuenta por «Papa» vs «Papá»
  if (ch.mode === 'advance') return 'La plata de un tercero no se combina con "La cubre otra persona".';
  if (ch.discountPct || ch.refund) return 'Una compra que cubre otra persona no lleva descuento ni reintegro.';
  if (!c.periods.length) return 'Agregá al menos un mes que cubre.';
  const seen = new Set();
  let cents = 0;
  for (const p of c.periods) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month)) return 'Elegí el mes de cada fila.';
    if (seen.has(p.month)) return `El mes ${_ccMonthLabel(p.month)} está repetido: sumá los montos en una sola fila.`;
    seen.add(p.month);
    if (!(p.amount > 0) || !_ccTwoDecimals(p.amount)) return 'El monto de cada mes tiene que ser mayor a cero y tener hasta 2 decimales.';
    cents += _coverCents(p.amount);
  }
  if (cents !== _coverCents(ch.amount)) return `Los meses suman ${_ccPesos(cents / 100)} y la compra es de ${_ccPesos(ch.amount)}: tienen que coincidir.`;
  return null;
}

// — Gasto pagado desde una cuenta que cubre otra persona (pedido 2026-12-22: «los gastos con Ualá») —
// Se guarda como transacción type:'cover' (no 'expense'): así queda fuera de TODA suma de gastos que mira type === 'expense' (mes, presupuesto,
// categorías, metas, informes) sin tocar cada una; las sumas que cuentan «todo lo que no es ingreso» la saltean a mano (grep type === 'cover').
// La cuenta de origen baja por el total y «A cobrar · <quién>» sube por lo mismo: el patrimonio no cambia. Un solo período: el mes de su fecha.
let _coverTxnEditId = null;   // id del gasto cubierto que se está editando en el formulario de alta (null = alta normal)
const _COVER_TXN_EDIT_MSG = 'Este gasto ya tiene cobros registrados: no se puede editar. Deshacé los cobros primero (en la cuenta «A cobrar»).';
function _coverEditOff() {
  const g = (id) => document.getElementById(id);
  _coverTxnEditId = null;
  g('txnModalTitle').textContent = 'Registrar movimiento';
  g('txnSaveBtn').textContent = 'Registrar';
  g('txnDeleteChargeBtn').style.display = 'none';
  g('txnDeleteChargeBtn').textContent = 'Borrar compra';
  g('txnType').disabled = false;
}
function _coverAcctHint() {
  const el = document.getElementById('ccCoverSum');
  if (!el || !_coverOn()) return;
  const who = _coverWhoRead().who || 'La persona', amt = montoVal('txnAmount') || 0;
  const acc = (S.accounts || []).find(a => a.id === document.getElementById('txnAccount').value);
  el.textContent = `No cuenta como gasto. ${acc ? acc.name : 'La cuenta'} baja ${amt > 0 ? _ccPesos(amt) : 'el monto'} y ${who} te lo debe: queda en «${_COVER_ACC_PREFIX}${who}».`;
}
// Gasto cubierto en la forma que se combina; «quién» va en una sola pieza (cuenta a cobrar + nombre).
const _ctForma = (name, amount, accountId, who) => ({ name, amount, accountId, quien: JSON.stringify({ accountId: who.accountId, who: who.who }) });
let _ctEdit = null;   // { orig, base } del gasto cubierto abierto
const _CT_CAMBIADO = 'Este gasto cambió en el otro equipo: cerrá la ventana y volvé a abrirlo';
// El otro equipo lo pasó a gasto común (o a otra cosa): ya no hay cubierto que editar.
const _ctYaNoCubierto = t => !!t && (t.type !== 'cover' || !t.cover);
function _saveCoverTxn({ name, amount, accountId }) {
  const now = new Date(), curMK = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const idx = _coverTxnEditId ? S.transactions.findIndex(t => t && t.id === _coverTxnEditId) : -1;
  const old = idx > -1 ? S.transactions[idx] : null;
  if (_coverTxnEditId && !old) { showToast('Este gasto se borró en el otro equipo', 5000); return; }   // ventana-gasto-cubierto-solo-lo-cambiado
  if (_ctYaNoCubierto(old)) { showToast(_CT_CAMBIADO, 5000); return; }   // ventana-gasto-cubierto-pasado-a-comun
  if (old && _coverCollectedAny(old)) { closeModal('modal-add-txn'); showToast(_COVER_TXN_EDIT_MSG, 5500); return; }
  if (!old && _txnMesCarga() !== curMK) { showToast('Un gasto que cubre otra persona se carga en el mes en curso.', 5000); return; }
  const date = old ? old.date : getActiveDate();
  let quien = _coverWhoRead();
  if (old) {   // solo lo cambiado en la ventana; lo demás, como está ahora
    const ed = _combinarEdicion(_ctEdit.orig, _ctForma(old.name, old.amount, old.accountId, old.cover), _ctEdit.base, _ctForma(name, amount, accountId, quien));
    ({ name, amount, accountId } = ed); quien = JSON.parse(ed.quien);
  }
  const t = { id: old ? old.id : uid(), date, name, type: 'cover', amount, currency: 'ARS', accountId, category: '',
    cover: { ...quien, periods: [{ month: String(date).slice(0, 7), amount, collected: 0 }] } };
  const error = _coverError(t);
  if (error) { showToast(error, 5000); return; }
  if (!S.accounts.some(a => a.id === accountId)) { showToast('La cuenta de este gasto se borró: elegí otra', 5000); return; }
  if (old) {   // lo anterior vuelve atrás y se aplica lo nuevo (cuenta de origen y cuenta a cobrar, por la diferencia)
    const oa = (S.accounts || []).find(a => a.id === old.accountId);
    if (oa) oa.balance = _ccRound(oa.balance + old.amount);
    _coverRevert(old);
  }
  const acc = S.accounts.find(a => a.id === accountId);
  acc.balance = _ccRound(acc.balance - amount);
  _coverApply(t);
  if (old) S.transactions[idx] = t; else S.transactions.unshift(t);
  _rememberTxnAccount();
  snapshotNW();
  closeModal('modal-add-txn');
  document.getElementById('txnName').value = '';
  document.getElementById('txnAmount').value = '';
  saveState(); renderFinanzasTab();
  showToast(old ? 'Gasto actualizado' : `Gasto guardado: lo cubre ${_coverWho(t)}`);
}
// Editar un gasto cubierto y destildar «la cubre otra persona»: ESE gasto pasa a común, con el mismo id y fecha. ventana-gasto-cubierto-destildado
// Primero se crea el común (si el formulario tiene un error, el cubierto no se toca) y recién después se saca el cubierto.
function _coverTxnToNormal() {
  const g = (id) => document.getElementById(id);
  const old = S.transactions.find(t => t && t.id === _coverTxnEditId);
  if (!old) { showToast('Este gasto se borró en el otro equipo', 5000); return; }
  if (_ctYaNoCubierto(old)) { showToast(_CT_CAMBIADO, 5000); return; }
  if (_coverCollectedAny(old)) { closeModal('modal-add-txn'); showToast(_COVER_TXN_EDIT_MSG, 5500); return; }
  if (_txnPayCardId() || (typeof repUiOn === 'function' && repUiOn('txnRep'))) { showToast('Para pasarlo a una tarjeta o repartirlo en meses, borrá este gasto y cargalo de nuevo.', 5500); return; }
  if (g('ccChCover').checked) { showToast('Un gasto que cubre otra persona sale de una cuenta en pesos: elegí una o destildá «la cubre otra persona».', 5500); return; }
  const ed = _combinarEdicion(_ctEdit.orig, _ctForma(old.name, old.amount, old.accountId, old.cover), _ctEdit.base,
    _ctForma(g('txnName').value.trim(), montoOpc('txnAmount') || 0, g('txnAccount').value, _coverWhoRead()));   // solo lo cambiado en la ventana
  if (ed.accountId && !S.accounts.some(a => a.id === ed.accountId)) { showToast('La cuenta de este gasto se borró: elegí otra', 5000); return; }
  g('txnName').value = ed.name;
  g('txnAmount').value = montoTxt(ed.amount);
  if (g('txnAccount').value !== ed.accountId) fillTxnPaymentSelect(ed.accountId);
  addTransaction(old.date, old.id);
  if (!S.transactions.some(t => t !== old && t.id === old.id)) return;   // no se guardó: el cubierto queda como estaba
  const acc = S.accounts.find(a => a.id === old.accountId);
  if (acc) acc.balance = _ccRound(acc.balance + old.amount);
  _coverRevert(old);
  S.transactions = S.transactions.filter(t => t !== old);
  snapshotNW(); saveState(); renderFinanzasTab();
  showToast('Gasto actualizado: ya no lo cubre otra persona', 4000);
}
function _openEditCoverTxn(txn) {
  if (_coverCollectedAny(txn)) {
    showToast(_COVER_TXN_EDIT_MSG, 5500);
    // Con la deuda saldada la cuenta «A cobrar» se oculta: desde acá también se puede deshacer el último cobro de este gasto.
    const cols = (Array.isArray(S.coverCollections) ? S.coverCollections : []).filter(c => c && (c.applied || []).some(x => x.chargeId === txn.id));
    const last = cols[cols.length - 1];
    if (last && confirm(`¿Deshacer el último cobro de este gasto (${_ccDate(last.date)} · ${_ccPesos(_ccRound(last.applied.filter(x => x.chargeId === txn.id).reduce((s, x) => s + x.amount, 0)))})?`)) undoCoverCollection(last.id, true);
    return;
  }
  const g = (id) => document.getElementById(id);
  openModal('modal-add-txn');   // initTxnForm deja el formulario en modo alta; abajo se precarga el gasto
  _coverTxnEditId = txn.id;
  g('txnModalTitle').textContent = 'Editar gasto cubierto';
  g('txnSaveBtn').textContent = 'Guardar cambios';
  g('txnDeleteChargeBtn').textContent = 'Borrar gasto';
  g('txnDeleteChargeBtn').style.display = '';
  g('txnType').value = 'expense'; g('txnType').disabled = true;
  g('txnCurrency').value = 'ARS';
  fillTxnPaymentSelect(txn.accountId);
  g('txnName').value = txn.name || '';
  g('txnAmount').value = montoTxt(txn.amount);
  g('ccChCover').checked = true;
  const acc = (S.accounts || []).find(a => a.id === txn.cover.accountId) || _coverAccountByWho(_coverWho(txn));
  _coverWhoFill(acc ? acc.id : _COVER_NEW, _coverWho(txn));
  onTxnPaymentChange();
  onTxnAmountInput();
  k1Render();
  _ctEdit = { orig: _ctForma(txn.name, txn.amount, txn.accountId, txn.cover), base: _ctForma(g('txnName').value.trim(), montoOpc('txnAmount') || 0, g('txnAccount').value, _coverWhoRead()) };
}
function _deleteCoverTxn(id) {
  const t = (S.transactions || []).find(x => x && x.id === id && x.type === 'cover');
  if (!t) return;
  if (_coverCollectedAny(t)) { showToast('Este gasto ya tiene cobros registrados: deshacé los cobros primero.', 5500); return; }
  const who = _coverWho(t), acc = (S.accounts || []).find(a => a.id === t.accountId);
  if (!confirm(`¿Borrar «${t.name}» de ${_ccPesos(t.amount)}?\n\nVuelven ${_ccPesos(t.amount)} a «${acc ? acc.name : 'la cuenta de origen'}» y se quitan de «${_COVER_ACC_PREFIX}${who}», que es lo que ${who} te iba a pagar.`)) return;
  if (acc) acc.balance = _ccRound(acc.balance + t.amount);
  _coverRevert(t);
  S.transactions = S.transactions.filter(x => x !== t);
  snapshotNW(); saveState(); renderFinanzasTab();
  if (document.getElementById('modal-add-txn').classList.contains('open')) closeModal('modal-add-txn');
  showToast('Gasto borrado');
}

// — Tarjetas → Compras: etiqueta, estado por mes y "Deshacer cobro" —
function _coverChargeHtml(ch) {
  if (!ch.cover) return '';
  const estado = (p) => {
    const col = +p.collected || 0;
    return col >= (+p.amount || 0) - 0.005 ? '✓ cobrado' : col > 0 ? `cobrado ${_ccPesos(col)} de ${_ccPesos(+p.amount || 0)}` : 'pendiente';
  };
  const meses = (ch.cover.periods || []).map(p => `<span class="cc-cover-st">${_ccMonthShort(p.month)} ${estado(p)}</span>`).join(' · ');
  const cobros = (Array.isArray(S.coverCollections) ? S.coverCollections : []).filter(c => c && (c.applied || []).some(x => x.chargeId === ch.id)).map(c => {
    const sum = _ccRound(c.applied.filter(x => x.chargeId === ch.id).reduce((s, x) => s + x.amount, 0));
    return `<div class="cc-cover-col"><span>Cobro del ${_ccDate(c.date)} · ${_ccPesos(sum)}</span><button class="btn btn-sm btn-cover" onclick="undoCoverCollection('${escHtml(c.id)}')">Deshacer cobro</button></div>`;
  }).join('');
  return `<div class="cc-cover-info"><span class="disc-tag disc-tag-cover">La cubre ${escHtml(_coverWho(ch))}</span>
    <div class="cc-meta">${meses}</div>${cobros}</div>`;
}

// — Cobro —
// Reparto: a los períodos pendientes con month <= mes actual, del más viejo al más nuevo, hasta agotar el monto; lo que sobra es ingreso.
function _coverPlan(accId, amount, today) {
  const thisMonth = today.slice(0, 7), items = [];
  _coverItems().forEach(ch => {
    if (ch.cover.accountId !== accId) return;
    ch.cover.periods.forEach(p => {
      const rem = _coverCents(p.amount) - _coverCents(+p.collected || 0);
      if (rem > 0 && p.month <= thisMonth) items.push({ ch, p, rem });
    });
  });
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  items.sort((a, b) => cmp(a.p.month, b.p.month) || cmp(a.ch.date, b.ch.date) || cmp(a.ch.id, b.ch.id));
  let left = _coverCents(amount);
  const applied = [];
  for (const it of items) {
    if (left <= 0) break;
    const take = Math.min(left, it.rem);
    applied.push({ chargeId: it.ch.id, month: it.p.month, amount: take / 100, full: take === it.rem });
    left -= take;
  }
  return { applied, applyTotal: applied.reduce((s, x) => s + _coverCents(x.amount), 0) / 100, extra: left / 100 };
}
function _coverPlanText(plan, amount) {
  if (!plan.applied.length) return `No hay cuotas vencidas pendientes: los ${_ccPesos(amount)} entran todos como ingreso.`;
  const months = [...new Set(plan.applied.map(x => _ccMonthLabel(x.month)))];
  const list = months.length === 1 ? months[0] : `${months.slice(0, -1).join(', ')} y ${months[months.length - 1]}`;
  const partial = plan.applied.some(x => !x.full);
  const what = partial ? `parte de ${months.length === 1 ? 'la cuota de' : 'las cuotas de'} ${list}` : `${months.length === 1 ? 'la cuota de' : 'las cuotas de'} ${list}`;
  return `${_ccPesos(plan.applyTotal)} cubren ${what}` + (plan.extra > 0 ? ` · ${_ccPesos(plan.extra)} entran como ingreso` : '');
}

function openCoverCollect(accId) {
  const rec = (S.accounts || []).find(a => a.id === accId);
  if (!rec) return;
  const g = (id) => document.getElementById(id);
  g('cvAccId').value = accId;
  g('cvTitle').textContent = `Registrar cobro · ${rec.name.replace(_COVER_ACC_PREFIX, '')}`;
  g('cvAmount').value = '';
  g('cvErr').textContent = '';
  const ch = _coverItems().find(c => c.cover.accountId === accId);
  const card = ch && ch.cardId && (S.cards || []).find(c => c.id === ch.cardId);
  const def = card ? card.payAccountId : (ch && ch.type === 'cover' ? ch.accountId : '');   // gasto de cuenta: la plata vuelve a la cuenta de donde salió
  g('cvToAcc').innerHTML = '<option value="">— Elegí una cuenta —</option>'
    + _ccAccounts().filter(a => a.id !== accId && (acctVisible(a) || a.id === def)).map(a => `<option value="${escHtml(a.id)}"${a.id === def ? ' selected' : ''}>${a.icon || '🏦'} ${escHtml(a.name)} · ${fmtMoney(a.balance, a.currency)}</option>`).join('');
  updateCoverCollectPreview();
  openModal('modal-cover-collect');
}
function updateCoverCollectPreview() {
  const el = document.getElementById('cvPreview');
  const amount = montoVal('cvAmount');
  if (!(amount > 0) || !_ccTwoDecimals(amount)) { el.textContent = 'Cargá lo que recibiste para ver cómo se reparte.'; return; }
  el.textContent = _coverPlanText(_coverPlan(document.getElementById('cvAccId').value, amount, getActiveDate()), amount);
}
function saveCoverCollect() {
  const g = (id) => document.getElementById(id);
  const err = (m) => { g('cvErr').textContent = m; };
  const accId = g('cvAccId').value;
  const rec = (S.accounts || []).find(a => a.id === accId);
  if (!rec) { closeModal('modal-cover-collect'); showToast('Esa cuenta ya no existe'); return; }
  const amount = montoVal('cvAmount');
  if (!(amount > 0)) return err('El monto tiene que ser mayor a cero.');
  if (!_ccTwoDecimals(amount)) return err('El monto puede tener como máximo 2 decimales.');
  const to = _ccAccounts().find(a => a.id === g('cvToAcc').value && a.id !== accId);
  if (!to) return err('Elegí la cuenta en pesos donde entra la plata.');
  err('');
  const today = getActiveDate(), plan = _coverPlan(accId, amount, today), id = uid(), who = rec.name.replace(_COVER_ACC_PREFIX, '');
  plan.applied.forEach(x => {
    const ch = _coverItemById(x.chargeId);
    const p = ch.cover.periods.find(q => q.month === x.month);
    p.collected = _ccRound((+p.collected || 0) + x.amount);
  });
  to.balance = _ccRound(to.balance + plan.applyTotal);
  rec.balance = _ccRound(rec.balance - plan.applyTotal);
  let extraTxnId = '';
  if (plan.extra > 0) {
    extraTxnId = `cvx:${id}`;
    S.transactions.unshift({ id: extraTxnId, date: today, name: `Extra · ${who}`, type: 'income', amount: plan.extra, currency: 'ARS', accountId: to.id, category: '', coverCollectionId: id });
    to.balance = _ccRound(to.balance + plan.extra);
  }
  if (plan.applied.length) {   // sin nada aplicado el cobro es solo un ingreso: se borra como cualquier otro, no hay qué deshacer desde la compra
    if (!Array.isArray(S.coverCollections)) S.coverCollections = [];
    S.coverCollections.push({ id, date: today, accountId: accId, toAccountId: to.id, applied: plan.applied.map(x => ({ chargeId: x.chargeId, month: x.month, amount: x.amount })), extraTxnId });
  }
  snapshotNW();
  closeModal('modal-cover-collect');
  saveState(); renderFinanzasTab();
  showToast('Cobro registrado');
}
function undoCoverCollection(id, sinConfirmar) {
  const col = (S.coverCollections || []).find(c => c && c.id === id);
  if (!col) return;
  const applied = _ccRound((col.applied || []).reduce((s, x) => s + x.amount, 0));
  const to = (S.accounts || []).find(a => a.id === col.toAccountId);
  const rec = (S.accounts || []).find(a => a.id === col.accountId);
  const extra = col.extraTxnId ? (S.transactions || []).find(t => t && t.id === col.extraTxnId) : null;
  let msg = `¿Deshacer el cobro del ${_ccDate(col.date)}? Los ${_ccPesos(applied)} aplicados vuelven a figurar como pendientes${rec ? ` en "${rec.name}"` : ''}${to ? ` y se descuentan de "${to.name}"` : ''}.`;
  const faltan = [!rec && 'la cuenta "A cobrar"', !to && 'la cuenta donde entró la plata'].filter(Boolean);   // borradas a mano: se deshace lo que se pueda
  if (faltan.length) msg += `

Ojo: ya no existe ${faltan.join(' ni ')}, así que esos saldos no se van a mover (las cuotas sí vuelven a figurar como pendientes).`;
  if (extra) msg += `\n\nTambién se quita el ingreso extra de ${_ccPesos(extra.amount)}.`;
  if (!sinConfirmar && !confirm(msg)) return;
  // Solo se revierte lo que el mes todavía tiene cobrado: un registro que reaparece (sync) no mueve saldos dos veces.
  let reverted = 0;
  (col.applied || []).forEach(x => {
    const ch = _coverItemById(x.chargeId);
    const p = ch && ch.cover && ch.cover.periods.find(q => q.month === x.month);
    if (!p) return;
    const r = Math.min(x.amount, +p.collected || 0);
    p.collected = _ccRound((+p.collected || 0) - r);
    reverted += r;
  });
  reverted = _ccRound(reverted);
  if (to) to.balance = _ccRound(to.balance - reverted);
  if (rec) rec.balance = _ccRound(rec.balance + reverted);
  if (extra) {
    S.transactions = S.transactions.filter(t => t !== extra);
    const dest = S.accounts.find(a => a.id === extra.accountId);
    if (dest) dest.balance = _ccRound(dest.balance - extra.amount);
  }
  S.coverCollections = S.coverCollections.filter(c => c.id !== id);
  snapshotNW(); saveState(); renderFinanzasTab();
  showToast(faltan.length ? `Cobro deshecho a medias: ya no existe ${faltan.join(' ni ')}` : 'Cobro deshecho', 4500);
}

// ── Pago de resumen manual (lo que ya se debía antes de empezar a usar el Centro, o pagos anticipados) ──
// cardId (opcional): se abre desde una tarjeta concreta y viene elegida. Si no, no hay ninguna elegida: cada opción dice cuánto debe.
function openCardPaymentModal(cardId) {
  const cards = S.cards || [];
  if (!cards.length) { showToast('Primero agregá una tarjeta'); return; }
  const debe = c => { const u = cardUsed(c); return u < 0 ? `a favor ${_ccPesos(-u)}` : `debés ${_ccPesos(u)}`; };
  document.getElementById('ccPayCard').innerHTML = '<option value="">— Elegí una tarjeta —</option>'
    + cards.map(c => `<option value="${escHtml(c.id)}"${c.id === cardId ? ' selected' : ''}>${escHtml(c.name)} · ${debe(c)}</option>`).join('');
  document.getElementById('ccPayAmount').value = '';
  document.getElementById('ccPayDate').value = getActiveDate();
  document.getElementById('ccPayNote').value = '';
  document.getElementById('ccPayErr').textContent = '';
  onCardPaymentCardChange();
  openModal('modal-card-payment');
}

function onCardPaymentCardChange() {
  const card = (S.cards || []).find(c => c.id === document.getElementById('ccPayCard').value);
  document.getElementById('ccPayAccount').innerHTML = _ccAccountOptions(card && card.payAccountId, '— Elegí una cuenta —');
  updateCardPaymentWarn();
}

// Avisos en vivo (no bloquean): paga más de lo usado, o deja la cuenta en negativo.
function updateCardPaymentWarn() {
  const el = document.getElementById('ccPayWarn');
  const card = (S.cards || []).find(c => c.id === document.getElementById('ccPayCard').value);
  const amount = montoVal('ccPayAmount');
  const acc = S.accounts.find(a => a.id === document.getElementById('ccPayAccount').value);
  const msgs = [];
  if (card && amount > 0 && amount > cardUsed(card)) msgs.push(`Ojo: es más de lo que figura usado en ${card.name} (${_ccPesos(cardUsed(card))}). Igual se puede registrar.`);
  if (acc && amount > 0 && acc.balance - amount < 0) msgs.push(`Ojo: "${acc.name}" va a quedar en negativo. Igual se puede registrar.`);
  el.textContent = msgs.join(' ');
  el.style.display = msgs.length ? '' : 'none';
}

function saveCardPayment() {
  if (!document.getElementById('modal-card-payment').classList.contains('open')) return;
  const errEl = document.getElementById('ccPayErr');
  const err = (m) => { errEl.textContent = m; };
  const card = (S.cards || []).find(c => c.id === document.getElementById('ccPayCard').value);
  const amount = montoVal('ccPayAmount');
  const acc = _ccAccounts().find(a => a.id === document.getElementById('ccPayAccount').value);
  const date = document.getElementById('ccPayDate').value;
  const note = document.getElementById('ccPayNote').value.trim();
  if (!card) return err('Elegí una tarjeta.');
  if (!(amount > 0) || !isFinite(amount)) return err('El monto tiene que ser mayor a 0.');
  if (!_ccTwoDecimals(amount)) return err('El monto puede tener como máximo 2 decimales.');
  if (!acc) return err('Elegí la cuenta en pesos desde la que se paga.');
  const dt = new Date(date + 'T00:00:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(dt) || localStr(dt) !== date) return err('Fecha inválida.');
  if (date > getActiveDate()) return err('La fecha del pago no puede ser futura.');
  errEl.textContent = '';
  const over = amount > cardUsed(card);
  // Confirmación: si paga más de lo que debe, o si esa tarjeta ya tuvo un pago en los 30 días anteriores (¿es el mismo resumen?).
  const avisos = [];
  if (over) avisos.push(`Es más de lo que debés en ${card.name} (${_ccPesos(Math.max(0, cardUsed(card)))}): lo que sobra queda a favor en la tarjeta.`);
  const desde = localStr(new Date(new Date(date + 'T12:00:00').getTime() - 30 * 864e5));
  const recientes = (S.cardPayments || []).filter(p => p && p.cardId === card.id && !p.anulado && p.kind !== 'refund' && +p.amount > 0 && typeof p.date === 'string' && p.date >= desde)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (recientes.length) {
    const tipo = p => (String(p.key || '').startsWith('auto:') ? (p.via === 'cuotas' ? 'desde Cuotas' : 'automático') : 'a mano');
    avisos.push(`${card.name} ya tiene ${recientes.length === 1 ? 'un pago' : 'pagos'} de estos días: ${recientes.slice(0, 3).map(p => `${tipo(p)} el ${_ccDate(p.date)} por ${_ccPesos(p.amount)}`).join(', ')}${recientes.length > 3 ? '…' : ''}. Si es el mismo resumen, no lo cargues de nuevo.`);
  }
  if (avisos.length && !confirm(avisos.join('\n\n') + '\n\n¿Registrar el pago igual?')) return;
  const id = uid();
  if (!Array.isArray(S.cardPayments)) S.cardPayments = [];
  S.cardPayments.push({ id, key: `manual:${id}`, cardId: card.id, date, amount, accountId: acc.id, kind: 'manual', note });
  acc.balance = _ccRound(acc.balance - amount);
  snapshotNW();
  closeModal('modal-card-payment');
  saveState(); renderFinanzasTab();
  showToast(over ? 'Pago registrado. Ojo: es más de lo que figuraba usado' : 'Pago registrado', over ? 5000 : 3000);
}

function renderWishlist() {
  const list=document.getElementById('wishList');
  const empty=document.getElementById('wishEmpty');
  const nw=calcNetWorth();
  _populateWishCatDatalist();
  if (!S.wishlist.length) { list.innerHTML=''; empty.classList.remove('hidden'); return; }
  empty.classList.add('hidden');

  const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
  const _attr = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const PRIO_ORDER = ['urgente','importante','normal','poco_importante','irrelevante'];
  const PRIO_INFO  = {
    urgente:         { label:'Urgente',        color:'var(--danger)' },
    importante:      { label:'Importante',     color:'var(--warn)'   },
    // Los tres niveles bajos comparten color legible (WCAG AA): la jerarquía la
    // dice la etiqueta y el puntaje, no un gris que no se lee.
    normal:          { label:'Normal',         color:'var(--ts)'     },
    poco_importante: { label:'Poco importante',color:'var(--ts)'     },
    irrelevante:     { label:'Irrelevante',    color:'var(--ts)'     },
  };

  // Sort: by category (alpha, "Sin categoría" last), luego por importancia dentro
  // de la categoría: puntaje (5→1, deriva de la prioridad si no está seteado),
  // desempate por prioridad y por monto ascendente — mismo criterio que el Top 5.
  const sorted = [...S.wishlist].sort((a,b) => {
    const cA = a.category || '￿', cB = b.category || '￿';
    if (cA !== cB) return cA.localeCompare(cB, 'es');
    const d = _wishScore(b) - _wishScore(a);
    if (d) return d;
    const p = (PRIO_ORDER.indexOf(a.priority||'normal')) - (PRIO_ORDER.indexOf(b.priority||'normal'));
    if (p) return p;
    return (+a.amount || 0) - (+b.amount || 0);
  });

  // Group by category
  const groups = {}, groupOrder = [];
  for (const w of sorted) {
    const cat = w.category || 'Sin categoría';
    if (!groups[cat]) { groups[cat]=[]; groupOrder.push(cat); }
    groups[cat].push(w);
  }

  const DETAIL_SVG = `<svg viewBox="0 0 24 24" style="width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
  const EDIT_SVG   = `<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
  const DEL_SVG    = `<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>`;

  const catId = cat => 'wcat_' + cat.replace(/[^a-zA-Z0-9]/g, '_');
  // Color por categoría: token del tema (--wcat-1..8), estable por orden alfabético.
  const CAT_SLOTS = 8;

  let html = '';
  for (const cat of groupOrder) {
    const cid = catId(cat);
    const collapsed = localStorage.getItem('wish_cat_' + cid) === '1';
    // "Sin categoría" queda neutra: no compite con las categorías reales.
    const catVars = cat === 'Sin categoría'
      ? '--wcat:var(--ts)'
      : `--wcat:var(--wcat-${(groupOrder.indexOf(cat) % CAT_SLOTS) + 1})`;
    html += `<div class="wish-category-hdr${collapsed?' collapsed':''}" style="${catVars}" role="button" tabindex="0"
      aria-expanded="${collapsed?'false':'true'}" aria-controls="${cid}"
      onclick="toggleWishCat('${cid}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleWishCat('${cid}');}">
      <span class="wish-cat-name"><span class="wish-cat-dot"></span>${_esc(cat)}<span class="wish-cat-count">${groups[cat].length}</span></span>
      <span class="wish-cat-chevron${collapsed?' collapsed':''}" aria-hidden="true">▾</span>
    </div>`;
    html += `<div class="wish-cat-body${collapsed?' collapsed':''}" style="${catVars}" id="${cid}">`;
    for (const w of groups[cat]) {
      const pctOfNW = nw > 0 ? (w.amount / nw * 100).toFixed(1) : '∞';
      const saved   = nw > 0 ? Math.min(100, nw / w.amount * 100) : 0;
      const affordable = nw >= w.amount;
      const pi = PRIO_INFO[w.priority||'normal'] || PRIO_INFO.normal;
      const hasNotes = w.notes && w.notes.trim();
      html += `<div class="wish-row">
        <div class="flex items-center justify-between">
          <div class="wish-name">${_esc(w.name)}</div>
          <div class="flex gap-8 items-center">
            <span class="wish-priority-badge" style="color:${pi.color}">${pi.label}</span>
            <span class="mono text-sm">${fmtMoney(w.amount,w.currency)}</span>
            ${hasNotes?`<button class="icon-btn" onclick="toggleWishDetail('${w.id}')" title="Detalles" aria-label="Detalles de ${_attr(w.name)}">${DETAIL_SVG}</button>`:''}
            <button class="icon-btn" onclick="openEditWish('${w.id}')" aria-label="Editar ${_attr(w.name)}">${EDIT_SVG}</button>
            <button class="icon-btn" onclick="deleteWish('${w.id}')" aria-label="Eliminar ${_attr(w.name)}">${DEL_SVG}</button>
          </div>
        </div>
        <div class="wish-pct">Representa el <strong>${pctOfNW}%</strong> de tu patrimonio · Ahorrado: ${saved.toFixed(0)}%</div>
        <div class="wish-bar"><div class="prog-bar"><div class="prog-fill" style="width:${saved}%;background:${affordable?'var(--ok)':'var(--accent)'}"></div></div></div>
        <div class="wish-score"><span class="wish-score-lbl">Puntaje</span>${[1,2,3,4,5].map(n=>`<button class="ws-dot${n<=_wishScore(w)?' on':''}" onclick="setWishScore('${w.id}',${n})" title="${n} de 5" aria-label="Puntaje ${n}"></button>`).join('')}</div>
        ${hasNotes?`<div class="wish-detail-panel" id="wish-detail-${w.id}"><div class="wish-detail-body">${_esc(w.notes)}</div></div>`:''}
      </div>`;
    }
    html += `</div>`;
  }
  list.innerHTML = html;
  renderWishTop5();
}

// Categorías: 9 predefinidas + cualquier categoría nueva ya usada en la wishlist
// (el campo es de texto libre con autocompletado, así el usuario "crea" categorías
// con solo escribir un nombre nuevo al agregar/editar un objetivo).
const WISH_CAT_DEFAULTS = ['Salud','Ropa','Comida','Deporte','Tecnología','Hogar','Trabajo','Estudio','Otros'];
function _populateWishCatDatalist() {
  const dl = document.getElementById('wishCatList');
  if (!dl) return;
  const used = (S.wishlist || []).map(w => w.category).filter(Boolean);
  const all = [...new Set([...WISH_CAT_DEFAULTS, ...used])].sort((a,b) => a.localeCompare(b, 'es'));
  dl.innerHTML = all.map(c => `<option value="${String(c).replace(/&/g,'&amp;').replace(/"/g,'&quot;')}"></option>`).join('');
}

// Puntaje de adquisición (1–5). Si no está seteado, se deriva de la prioridad.
const _WISH_PRIO_SCORE = { urgente: 5, importante: 4, normal: 3, poco_importante: 2, irrelevante: 1 };
function _wishScore(w) {
  if (w.score >= 1 && w.score <= 5) return w.score;
  return _WISH_PRIO_SCORE[w.priority || 'normal'] || 3;
}
function setWishScore(id, n) {
  const w = (S.wishlist || []).find(x => x.id === id); if (!w) return;
  w.score = (w.score === n) ? 0 : n; // volver a tocar el mismo punto lo limpia (vuelve a derivar de prioridad)
  saveState(); renderWishlist(); renderWishTop5();
}
// Fondo de ahorro de una compra (opcional): wish.fundId apunta a un fondo existente de S.purchaseFunds. Se elige de una lista, nunca por nombre.
// Un fundId que ya no existe se ignora (se ve como sin fondo) y no rompe nada.
function setWishFund(id, fundId) {
  const w = (S.wishlist || []).find(x => x.id === id); if (!w) return;
  if (fundId && typeof _pfFund === 'function' && _pfFund(fundId)) w.fundId = fundId; else delete w.fundId;
  saveState(); renderWishTop5();
}
// Top 5 adquisiciones más importantes/urgentes (por puntaje) — vista de sección.
function renderWishTop5() {
  const body = document.getElementById('wishTop5Body'); if (!body) return;
  const items = [...(S.wishlist || [])].sort((a, b) => _wishScore(b) - _wishScore(a) || ((+a.amount || 0) - (+b.amount || 0))).slice(0, 5);
  if (!items.length) { body.innerHTML = '<div class="wt-empty">Sin objetivos de adquisición. Tocá esta tarjeta para cargarlos y puntuarlos.</div>'; return; }
  const funds = Array.isArray(S.purchaseFunds) ? S.purchaseFunds : [];
  body.innerHTML = items.map((w, i) => {
    const sc = _wishScore(w);
    const fund = w.fundId && typeof _pfFund === 'function' ? _pfFund(w.fundId) : null;
    let extra = '';
    if (funds.length) {
      const sel = `<select class="wt-fsel" aria-label="Fondo de ahorro para ${escHtml(w.name)}" onclick="event.stopPropagation()" onkeydown="event.stopPropagation()" onchange="event.stopPropagation();setWishFund('${escHtml(w.id)}',this.value)">
        <option value="">${fund ? 'Sin fondo' : '+ Elegir un fondo para esta compra'}</option>${funds.map(f => `<option value="${escHtml(f.id)}"${fund && fund.id === f.id ? ' selected' : ''}>${escHtml((f.emoji || '🪙') + ' ' + f.name)}</option>`).join('')}</select>`;
      let barra = '';
      if (fund && (w.currency || 'ARS') === 'ARS' && +w.amount > 0) {
        const ac = Math.max(0, pfAccumulated(fund.id)), p = Math.min(1, ac / +w.amount), lista = p >= 1;
        barra = `<div class="wt-fbar">${_varaLed(p, 30, lista ? 'var(--ok)' : 'var(--hud)', 'thin')}<div class="wt-fsub"><span>${escHtml(fund.name)} · ${escHtml(_varaShort(ac))} de ${escHtml(_varaShort(+w.amount))}</span><span class="${lista ? 'ok' : ''}">${lista ? 'listo para comprar' : Math.round(p * 100) + ' %'}</span></div></div>`;
      } else if (fund) barra = `<div class="wt-fsub"><span>${escHtml(fund.name)} · el fondo es en pesos: no se compara con una compra en ${escHtml(w.currency || '')}</span></div>`;
      extra = `<div class="wt-fund">${sel}${barra}</div>`;
    }
    return `<div class="wt-item">
      <span class="wt-rank">${i + 1}</span>
      <div class="wt-body">
        <div class="wt-name">${escHtml(w.name)}</div>
        <div class="wt-dots" aria-label="Puntaje ${sc} de 5">${[1, 2, 3, 4, 5].map(n => `<span class="wt-dot${n <= sc ? ' on' : ''}"></span>`).join('')}</div>
      </div>
      <span class="wt-amt mono">${fmtMoney(w.amount, w.currency)}</span>
      ${extra}
    </div>`;
  }).join('');
}

function toggleWishCat(cid) {
  const body    = document.getElementById(cid);
  const hdr     = body?.previousElementSibling;
  const chevron = hdr?.querySelector('.wish-cat-chevron');
  if (!body) return;
  const nowCollapsed = body.classList.toggle('collapsed');
  if (chevron) chevron.classList.toggle('collapsed', nowCollapsed);
  if (hdr) { hdr.classList.toggle('collapsed', nowCollapsed); hdr.setAttribute('aria-expanded', nowCollapsed ? 'false' : 'true'); }
  localStorage.setItem('wish_cat_' + cid, nowCollapsed ? '1' : '');
}

function toggleWishDetail(id) {
  const p = document.getElementById('wish-detail-'+id);
  if (p) p.classList.toggle('open');
}

function addWish() {
  const name = document.getElementById('wishName').value.trim();
  if (!name) { showToast('Escribe el nombre'); return; }
  if (montoMalo(['wishAmount'])) return;
  S.wishlist.push({
    id:       uid(),
    name,
    amount:   montoOpc('wishAmount'),
    currency: document.getElementById('wishCurrency').value,
    category: document.getElementById('wishCategory').value,
    priority: document.getElementById('wishPriority').value || 'normal',
    notes:    document.getElementById('wishNotes').value.trim(),
  });
  saveState(); renderWishlist(); closeModal('modal-add-wish');
  document.getElementById('wishName').value  = '';
  document.getElementById('wishNotes').value = '';
  showToast('Objetivo agregado');
}
function deleteWish(id) {
  const idx = S.wishlist.findIndex(w=>w.id===id);
  const wish = idx > -1 ? S.wishlist[idx] : null;
  S.wishlist=S.wishlist.filter(w=>w.id!==id); saveState(); renderWishlist();
  if (window.CMUndo && wish) CMUndo.registrar({
    descripcion: 'Objetivo eliminado',
    deshacer: () => {
      const lista = S.wishlist || (S.wishlist = []), volvio = lista.some(w => w.id === id);
      if (!volvio) lista.splice(idx, 0, wish);
      renderWishlist();
      return !volvio;
    }
  });
}

// ════════════════════════════════════════════════════════
// FONDOS DE COMPRA — gasto fijo mensual acumulable sujeto a condición
// Ver specs/fondos-de-compra.md
//   S.purchaseFunds       [{ id, name, emoji, monthlyAmount, accountId, condition, createdMonth }]
//   S.purchaseFundLog     { [fundId]: { 'YYYY-MM': { credited, met, txnId?, manual?, fijo? } } }   fijo: se cambió la regla del fondo con el mes ya cerrado, no se revisa más
//   S.purchaseFundSpends  [{ id, fundId, date, desc, amount }]
// La presencia de la clave del mes en el log = "mes ya evaluado" (idempotencia entre dispositivos).
// ════════════════════════════════════════════════════════
const _PF_SECTIONS = ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'];
const _PF_SEC_LBL  = { vida:'Vida', finanzas:'Finanzas', salud:'Salud', conocimiento:'Conocimiento', ia:'IA' };

function _pfEnsure() {
  if (!Array.isArray(S.purchaseFunds)) S.purchaseFunds = [];
  if (!S.purchaseFundLog || typeof S.purchaseFundLog !== 'object') S.purchaseFundLog = {};
  if (!Array.isArray(S.purchaseFundSpends)) S.purchaseFundSpends = [];
}
function _pfMonthKey(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function _pfMonthLabel(mk) { const [y,m] = mk.split('-'); return `${CAL_MONTHS[+m-1]} ${y}`; }
function _pfDaysInMonth(mk) { const [y,m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }
function _pfLastDay(mk) { return `${mk}-${String(_pfDaysInMonth(mk)).padStart(2,'0')}`; }
function _pfNextMonth(mk) {
  const [y,m] = mk.split('-').map(Number);
  return m === 12 ? `${y+1}-01` : `${y}-${String(m+1).padStart(2,'0')}`;
}
function _pfLog(fundId) { _pfEnsure(); if (!S.purchaseFundLog[fundId]) S.purchaseFundLog[fundId] = {}; return S.purchaseFundLog[fundId]; }
function _pfSpendsOf(fundId) { _pfEnsure(); return S.purchaseFundSpends.filter(s => s.fundId === fundId); }
function _pfFund(id) { _pfEnsure(); return S.purchaseFunds.find(f => f.id === id) || null; }

// disponible = Σ acreditado + lo ganado en el mes en curso (modo diario, todavía sin acreditar) − Σ compras.
// Puede quedar negativo (desmarcar un día ya gastado no tiene piso).
function pfAccumulated(fundId) {
  const log = _pfLog(fundId);
  const credited = Object.values(log).reduce((s,e) => s + (+e.credited || 0), 0);
  const spent = _pfSpendsOf(fundId).reduce((s,x) => s + (+x.amount || 0), 0);
  return credited + pfLiveEarned(_pfFund(fundId)) - spent;
}
// Lo ganado en el mes en curso por un fondo diario: se puede gastar apenas se marca el hábito.
// Al cierre lo acredita pfCatchUp (una sola transacción) y deja de contarse acá porque el mes ya tiene registro.
function pfLiveEarned(fund) {
  if (!fund || !fund.condition || fund.condition.type !== 'diario') return 0;
  const mk = _pfMonthKey(new Date());
  if (_pfLog(fund.id)[mk] !== undefined || pfConditionBroken(fund)) return 0;
  return pfDailyEarned(fund, mk, true).earned;
}
// Margen para gastar por encima del disponible: 10% de lo máximo que el fondo junta en un mes.
function pfSpendMargin(fund) {
  if (!fund) return 0;
  const max = fund.condition && fund.condition.type === 'diario' ? pfMonthlyCap(fund, _pfMonthKey(new Date())) : (+fund.monthlyAmount || 0);
  return Math.round(max * 0.1);
}

// ── Resolución de la condición ──
function _pfFindHabit(cond) {
  if (!cond || (cond.type !== 'habito' && cond.type !== 'diario')) return null;
  const arr = (S.habitTrackers && S.habitTrackers[cond.section]) || [];
  return arr.find(h => h.id === cond.habitId) || null;
}
function _pfFindGoal(cond) {
  if (!cond || cond.type !== 'objetivo') return null;
  if (cond.scope === 'trimestral') {
    const p = ((S.quarterlyObjectives && S.quarterlyObjectives.periods) || []).find(x => x.id === cond.periodKey);
    return p ? (p.objectives || []).find(o => String(o.id) === String(cond.goalId)) || null : null;
  }
  const arr = ((S.monthlyGoals || {})[cond.section] || {})[cond.periodKey] || [];
  return arr.find(g => String(g.id) === String(cond.goalId)) || null;
}
function pfConditionBroken(fund) {
  const c = fund.condition;
  if (!c) return false;
  if (c.type === 'habito' || c.type === 'diario') return !_pfFindHabit(c);
  if (c.type === 'objetivo') return !_pfFindGoal(c);
  return false;
}
function pfConditionLabel(fund) {
  const c = fund.condition;
  if (!c) return 'Sin condición';
  if (c.type === 'habito') {
    const h = _pfFindHabit(c);
    return h ? `${h.emoji || '📅'} ${h.name} ≥ ${+c.threshold || 0}%` : 'Hábito eliminado';
  }
  if (c.type === 'diario') {
    const h = _pfFindHabit(c);
    return h ? `${h.emoji || '📅'} ${h.name} · ${fmtMoney(+c.perDay || 0, 'ARS')}/día + rachas` : 'Hábito eliminado';
  }
  const g = _pfFindGoal(c);
  const scope = c.scope === 'trimestral' ? 'Objetivo trimestral' : 'Objetivo mensual';
  return g ? `${scope}: ${g.text}` : `${scope} eliminado`;
}

// % del mes: done = 1, partial = 0,5; los días 'rest' se excluyen del total.
// Devuelve null si el denominador es 0 (mes entero en descanso / sin días computables).
function _pfHabitPct(habit, mk, upToToday) {
  const total = _pfDaysInMonth(mk);
  const today = getActiveDate();
  let num = 0, den = 0;
  for (let d = 1; d <= total; d++) {
    const ds = `${mk}-${String(d).padStart(2,'0')}`;
    if (upToToday && ds > today) break;
    const st = habit.days ? habit.days[ds] : null;
    if (st === 'rest') continue;
    den++;
    if (st === 'done' || st === 'studied') num += 1;
    else if (st === 'partial') num += 0.5;
  }
  return den > 0 ? (num / den) * 100 : null;
}

// Fondos atados a un objetivo trimestral: solo acreditan en el mes de cierre del trimestre,
// y ahí acreditan los 3 meses juntos (monto × 3).
function _pfIsQuarterly(fund) {
  return !!(fund.condition && fund.condition.type === 'objetivo' && fund.condition.scope === 'trimestral');
}
// Mes en que cierra el período del objetivo elegido ('' si el período no se puede leer).
function _pfCierreTri(fund) { const r = _periodDateRange(String(fund.condition.periodKey)); return r ? r[1].slice(0, 7) : ''; }
function _pfAppliesToMonth(fund, mk) {
  const c = fund.condition;
  // Objetivo trimestral: acredita una sola vez, al cierre del trimestre de ese objetivo y no en los siguientes. fondo-trimestral-una-vez
  if (_pfIsQuarterly(fund)) { const fin = _pfCierreTri(fund); return fin ? mk === fin : [3,6,9,12].includes(+mk.split('-')[1]); }
  // Objetivo mensual: acredita SOLO en el mes de ese objetivo, no en los siguientes.
  if (c && c.type === 'objetivo') return mk === c.periodKey;
  return true;
}
function _pfAmountFor(fund) {
  const base = +fund.monthlyAmount || 0;
  return _pfIsQuarterly(fund) ? base * 3 : base;
}

// ── Modo diario: devengo por día cumplido + bonos de racha (specs addendum "devengo diario") ──
// Hito válido: days > 0 y bonus > 0 (uno con cualquiera de los dos en 0/vacío se ignora,
// tanto en el devengado como en el tope — así el tope siempre es alcanzable).
function _pfValidMilestones(c) {
  return ((c && c.milestones) || [])
    .filter(m => (+m.days > 0) && (+m.bonus > 0))
    .slice().sort((a, b) => (+a.days) - (+b.days));
}
// Tope de seguridad del mes: perDay × días del mes + Σ bonus de los hitos válidos.
function pfMonthlyCap(fund, mk) {
  const c = fund && fund.condition;
  if (!c || c.type !== 'diario') return 0;
  const perDay = +c.perDay || 0;
  const bonusSum = _pfValidMilestones(c).reduce((s, m) => s + (+m.bonus || 0), 0);
  return perDay * _pfDaysInMonth(mk) + bonusSum;
}
// Racha consecutiva arrastrada desde los días inmediatamente anteriores al día 1 del mes
// (mirando hacia atrás en habit.days, tope 400 días). 'rest' no suma ni corta; cualquier
// otro estado corta y detiene el arrastre.
function _pfStreakCarryIn(habit, mk) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    d.setDate(d.getDate() - 1);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const st = habit.days ? habit.days[ds] : null;
    if (st === 'done' || st === 'studied' || st === 'partial') { streak++; continue; }
    if (st === 'rest') continue;
    break;
  }
  return streak;
}
// Función pura y derivada de habit.days — se recalcula en cada render, nunca lleva contador
// incremental persistido. upToToday=true corta en getActiveDate() (proyección del mes en curso).
function pfDailyEarned(fund, mk, upToToday) {
  const c = fund.condition;
  const habit = _pfFindHabit(c);
  const perDay = +(c && c.perDay) || 0;
  const milestones = _pfValidMilestones(c);

  let streak = habit ? _pfStreakCarryIn(habit, mk) : 0;
  let maxStreak = streak; // racha más alta del mes (arrastre incluido) — define qué bonos se pagan
  let earned = 0;

  if (habit) {
    const totalDays = _pfDaysInMonth(mk);
    const today = getActiveDate();
    for (let day = 1; day <= totalDays; day++) {
      const ds = `${mk}-${String(day).padStart(2, '0')}`;
      if (upToToday && ds > today) break;
      const st = habit.days ? habit.days[ds] : null;
      if (st === 'done' || st === 'studied') { earned += perDay; streak++; }
      else if (st === 'partial') { earned += perDay / 2; streak++; }
      else if (st === 'rest') { /* no suma, no corta */ }
      else { streak = 0; }
      if (streak > maxStreak) maxStreak = streak;
    }
  }

  // Bonos de racha: se pagan todos los hitos con days <= maxStreak, uno por mes cada uno.
  // Se renuevan cada mes (sin registro de "ya cruzado") — sostener la racha vuelve a pagarlos.
  for (const ms of milestones) {
    if (+ms.days <= maxStreak) earned += (+ms.bonus || 0);
  }

  earned = Math.min(earned, pfMonthlyCap(fund, mk));
  let nextMilestone = null;
  for (const ms of milestones) {
    if (+ms.days > maxStreak) { nextMilestone = { days: +ms.days, bonus: +ms.bonus || 0, remaining: +ms.days - maxStreak }; break; }
  }
  return { earned, streak, maxStreak, nextMilestone, hasMilestones: milestones.length > 0 };
}

// Evalúa la condición del fondo para un mes. upToToday=true → proyección del mes en curso.
function pfEvalMonth(fund, mk, upToToday) {
  if (pfConditionBroken(fund)) return { met:false, broken:true, pct:null };
  const c = fund.condition;
  if (!c) return { met:true, pct:null };
  if (c.type === 'habito') {
    const pct = _pfHabitPct(_pfFindHabit(c), mk, !!upToToday);
    return { met: pct !== null && pct >= (+c.threshold || 0), pct };
  }
  if (c.type === 'diario') {
    const d = pfDailyEarned(fund, mk, !!upToToday);
    return { met: d.earned > 0, pct:null, earned: d.earned, streak: d.streak, nextMilestone: d.nextMilestone };
  }
  const g = _pfFindGoal(c);
  return { met: !!(g && g.done), pct:null };
}

// ── Acreditación ──
// Acreditar registra el gasto fijo del mes (transacción con fecha del último día del mes)
// y debita la cuenta asociada: por eso la compra posterior contra el fondo ya no es un gasto.
// El id es fijo por fondo, mes y cuenta: si los dos equipos acreditan antes de sincronizarse, al combinar queda un solo gasto.
// Con la cuenta en el id, si cada equipo debitó una cuenta distinta quedan los dos gastos: ningún débito sin su gasto.
function _pfCredit(fund, mk, manual, amountOverride) {
  const pre = `pf_${fund.id}_${mk}_`, id = pre + (fund.accountId || ''), ya = S.transactions.find(t => String(t.id).startsWith(pre));
  const marca = manual ? { manual: true, manualTs: Date.now() } : { manual: false };   // hora de la decisión a mano: al combinar gana la más nueva
  if (ya) { _pfLog(fund.id)[mk] = { credited: ya.amount, met: true, txnId: ya.id, ...marca }; return; }   // el gasto ya está: no se debita de nuevo
  const amount = amountOverride !== undefined ? amountOverride : _pfAmountFor(fund);
  const txn = { id, date:_pfLastDay(mk), name:`Fondo: ${fund.name}`, type:'expense', amount, currency:'ARS', accountId: fund.accountId || '' };
  if (fund.accountId) {
    const acc = S.accounts.find(a => a.id === fund.accountId);
    if (acc) { acc.balance -= amount; snapshotNW(); }
  }
  S.transactions.unshift(txn);
  _pfLog(fund.id)[mk] = { credited:amount, met:true, txnId:txn.id, ...marca };
}
function _pfMarkNotMet(fund, mk) { _pfLog(fund.id)[mk] = { credited:0, met:false }; }

// Fondo «por día» ya acreditado por la app: si después se cargaron días del mes, suma lo que falta al mismo gasto. Nunca baja, y no toca un
// monto cambiado o un gasto borrado por la persona (ya no coincide con el registro).
function _pfCompletar(fund, mk, e) {
  const t = e.manual === false && S.transactions.find(x => x && x.id === e.txnId);
  if (!t || t.type !== 'expense' || t.pending || t.amount !== e.credited || pfConditionBroken(fund)) return false;
  const { earned } = pfDailyEarned(fund, mk, false), falta = Math.round((earned - t.amount) * 100) / 100;
  if (!(falta > 0)) return false;
  const acc = t.accountId && S.accounts.find(a => a.id === t.accountId);
  if (acc) acc.balance = Math.round((acc.balance - falta) * 100) / 100;
  t.amount = e.credited = earned;
  if (acc) snapshotNW();
  return true;
}
// Catch-up: evalúa y acredita todos los meses YA CERRADOS que no tengan registro.
// El último mes cerrado se vuelve a mirar hasta que cierra el siguiente (lo del último día se suele cargar después): un «no cumplido» de la app
// puede pasar a cumplido y un fondo «por día» suma lo que faltaba. Lo que decidió la persona (`manual`) y lo acreditado no se rehacen. fondo-ultimo-dia-cargado-despues
// `tambien`: meses a mirar aunque ya haya cerrado el siguiente ('fondo|mes'); lo usa la combinación con lo que apartó.
function pfCatchUp(tambien) {
  _pfEnsure();
  if (!Array.isArray(S.transactions)) return;
  if (S.purchaseFunds.some(f => f.condition && f.condition.type === 'objetivo')) qobjAutoCerrar();   // primero se cierra el objetivo que venció (objetivos.js). fondo-despues-del-objetivo
  const curMK = _pfMonthKey(new Date());
  let changed = false;
  S.purchaseFunds.forEach(fund => {
    const log = _pfLog(fund.id);
    let mk = fund.createdMonth || curMK, guard = 0;
    while (mk < curMK && guard++ < 600) {
      const e = log[mk], isDaily = fund.condition && fund.condition.type === 'diario', revisa = !!e && !e.manual && !e.fijo && (_mesEnRevision(mk) || (tambien && tambien.has(fund.id + '|' + mk)));
      if ((e === undefined || (revisa && !(+e.credited > 0))) && _pfAppliesToMonth(fund, mk)) {
        const r = pfEvalMonth(fund, mk, false);
        if (!r.broken && (r.met || !e)) {     // condición rota → no acredita ni marca el mes
          if (r.met) _pfCredit(fund, mk, false, isDaily ? r.earned : undefined); else _pfMarkNotMet(fund, mk);
          changed = true;
        }
      } else if (revisa && isDaily && _pfCompletar(fund, mk, e)) changed = true;
      mk = _pfNextMonth(mk);
    }
  });
  if (changed) saveState();
}

function pfForceCredit(fundId, mk) {
  const fund = _pfFund(fundId); if (!fund) return;
  const e = _pfLog(fundId)[mk];
  if (e && +e.credited > 0) { showToast('Ese mes ya está acreditado'); return; }
  if (fund.condition && fund.condition.type === 'diario') {
    const d = pfDailyEarned(fund, mk, false);
    if (!(d.earned > 0)) { showToast('No hay nada devengado ese mes'); return; }
    _pfCredit(fund, mk, true, d.earned);
  } else {
    _pfCredit(fund, mk, true);
  }
  saveState(); renderFinanzasTab(); renderFundDetail();
  showToast('Acreditación forzada');
}
const _PF_YA_GASTADO = 'No se puede anular: esa plata ya se gastó del fondo';
// Acreditación (fondo y mes) que registró ese gasto, si sigue vigente. null si el movimiento no es de un fondo.
function _pfDeGasto(txnId) {
  _pfEnsure();
  for (const fund of S.purchaseFunds) {
    const mk = Object.keys(_pfLog(fund.id)).find(k => { const e = _pfLog(fund.id)[k]; return e && e.txnId === txnId && +e.credited > 0; });
    if (mk) return { fund, mk, e: _pfLog(fund.id)[mk] };
  }
  return null;
}
function pfCancelCredit(fundId, mk) {
  const log = _pfLog(fundId), e = log[mk];
  if (!e || !(+e.credited > 0)) return;
  if (pfAccumulated(fundId) - (+e.credited) < 0) {
    showToast(_PF_YA_GASTADO, 3500); return;
  }
  if (e.txnId) {
    const i = S.transactions.findIndex(t => t.id === e.txnId);
    if (i >= 0) {
      const t = S.transactions[i];
      if (t.accountId) { const acc = S.accounts.find(a => a.id === t.accountId); if (acc) { acc.balance += (+t.amount || 0); snapshotNW(); } }
      S.transactions.splice(i, 1);
    }
  }
  log[mk] = { credited:0, met:false, manual:true, manualTs: Date.now() };
  saveState(); renderFinanzasTab(); renderFundDetail();
  showToast('Acreditación anulada');
}

// ── Render de la tarjeta de la sección (Fondos · variante aprobada de la maqueta T3; estilos en finanzas-vara.css, prefijo vf-) ──
// Etiqueta de estado del mes en curso: { cls, txt } (cls vacío = ámbar; ok = verde; r = rojo; w = tenue; n = neutra).
function _pfTagInfo(fund) {
  if (pfConditionBroken(fund)) return { cls: 'r', txt: 'Condición rota' };
  const curMK = _pfMonthKey(new Date());
  const cur = _pfLog(fund.id)[curMK];
  if (cur && +cur.credited > 0) return { cls: 'ok', txt: 'Acreditado' };
  if (!_pfAppliesToMonth(fund, curMK)) {
    const fin = _pfIsQuarterly(fund) ? _pfCierreTri(fund) : fund.condition.periodKey;
    return { cls: 'n', txt: _pfIsQuarterly(fund) && !(fin && fin < curMK) ? 'Acredita al cierre del trimestre' : `Acredita en ${_pfMonthLabel(fin)}` };
  }
  if (!fund.condition) return { cls: 'n', txt: 'Sin condición' };
  if (fund.condition.type === 'diario') {
    const d = pfDailyEarned(fund, curMK, true);
    return { cls: d.earned > 0 ? '' : 'w', txt: `Ganado: ${fmtMoney(d.earned, 'ARS')}` };
  }
  const r = pfEvalMonth(fund, curMK, true);
  const pct = r.pct === null || r.pct === undefined ? '' : ` ${Math.round(r.pct)}%`;
  return r.met ? { cls: '', txt: `Cumpliendo${pct}` } : { cls: 'w', txt: `No cumple${pct}` };
}

// Acumulado al cierre de cada uno de los últimos 6 meses (el último es el disponible de hoy): acreditado hasta ese mes − compras hasta su último día.
function _pfHist(fund, curMK) {
  const log = _pfLog(fund.id), spends = _pfSpendsOf(fund.id), [y, m] = curMK.split('-').map(Number), out = [];
  for (let i = 5; i >= 0; i--) {
    if (i === 0) { out.push(pfAccumulated(fund.id)); continue; }
    const mk = _pfMonthKey(new Date(y, m - 1 - i, 1)), last = _pfLastDay(mk);
    const cr = Object.keys(log).filter(k => k <= mk).reduce((s, k) => s + (+log[k].credited || 0), 0);
    const sp = spends.filter(s => !s.date || s.date <= last).reduce((s, x) => s + (+x.amount || 0), 0);
    out.push(cr - sp);
  }
  return out;
}

function _vfRing(p, col) {
  const n = 24, on = Math.round(Math.max(0, Math.min(1, p || 0)) * n), pt = (r, a) => [50 + r * Math.cos(a * Math.PI / 180), 50 + r * Math.sin(a * Math.PI / 180)];
  let s = '';
  for (let i = 0; i < n; i++) {
    const a0 = -90 + i * 360 / n + 2, a1 = a0 + 360 / n - 4, [x0, y0] = pt(38, a0), [x1, y1] = pt(38, a1);
    s += `<path class="s ${i < on ? 'on' : 'off'}" style="--i:${i}" d="M${x0.toFixed(2)} ${y0.toFixed(2)}A38 38 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}"/>`;
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="rot" cx="50" cy="50" r="47"/>${s}</svg>`;
}
function _vfSpark(vals) {
  const mx = Math.max(...vals), mn = Math.min(...vals), W = 100, H = 20;
  const pts = vals.map((v, i) => [i / (vals.length - 1) * W, H - 2 - (v - mn) / ((mx - mn) || 1) * (H - 4)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' '), l = pts[pts.length - 1];
  return `<svg class="vf-msp" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path class="ln" pathLength="1" d="${d}"/><circle class="tp" cx="${l[0].toFixed(1)}" cy="${l[1].toFixed(1)}" r="2.6"/><circle class="pg" cx="${l[0].toFixed(1)}" cy="${l[1].toFixed(1)}" r="2.6"/></svg>`;
}
function _vfPips(on, n) {
  let s = ''; for (let i = 0; i < n; i++) s += `<i${i < on ? ' class="on"' : ''} style="--i:${i}"></i>`;
  return `<span class="vf-dia" aria-hidden="true">${s}</span>`;
}
const _VF_FLAME = k => `<svg viewBox="0 0 14 16" aria-hidden="true"><defs><linearGradient id="vfg${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF3D2E"/><stop offset=".55" stop-color="#FF9A2E"/><stop offset="1" stop-color="#FFE08A"/></linearGradient></defs><path d="M7 1c.5 3 4 4.6 4 8.6A4 4 0 013 9.6C3 7.4 4.6 6.6 5 5c1 1.2 1.2 2.4 1 3.4C7.6 7 7.6 4 7 1z" fill="url(#vfg${k})"/></svg>`;

// El número cuenta desde el último valor mostrado (desde 0 la primera vez) cuando entra a la vista; termina siempre en el texto exacto.
const _vfSeen = {};
function _vfCount(root) {
  root.querySelectorAll('[data-vf-n]').forEach(el => {
    const key = el.dataset.vfKey, n = +el.dataset.vfN;
    const go = () => { const from = _vfSeen[key] === undefined ? 0 : _vfSeen[key]; _vfSeen[key] = n; if (from !== n && window.CMMotion && CMMotion.countUp) CMMotion.countUp(el, { from }); };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); go(); } });
      io.observe(el);
    } else go();
  });
}

function _vfEmptyHTML() {
  return `<div class="vf-sub">Se llenan solos cuando cumplís tus hábitos</div>
    <div class="vf-vacio"><svg class="vf-vacio-ei" viewBox="0 0 64 64" aria-hidden="true"><circle class="rg" cx="32" cy="32" r="22"/><circle class="rr" cx="32" cy="32" r="28"/><path class="pl" d="M32 22v20M26 28c0-3 3-4 6-4s6 1.5 6 4c0 6-12 3-12 9 0 2.5 3 4 6 4s6-1.5 6-4"/></svg>
      <div><b>Todavía no tenés fondos</b><p>Un fondo junta plata para algo que querés comprar y se llena cuando cumplís un hábito: elegí cuánto suma cada día, un tope por mes y premios por racha.</p>
      <button type="button" class="vf-vacio-btn" onclick="openFundModal()">+ Primer fondo</button></div></div>`;
}

function _vfRowHTML(f, k, curMK, tot) {
  const acc = pfAccumulated(f.id), c = f.condition, mk = curMK;
  const isDaily = !!(c && c.type === 'diario'), broken = pfConditionBroken(f), applies = _pfAppliesToMonth(f, mk);
  const tag = _pfTagInfo(f);
  const nm = escHtml(f.name), emo = escHtml(f.emoji || '🪙');
  const monthName = CAL_MONTHS[+mk.split('-')[1] - 1].toLowerCase();
  let p = 0, ctr = '', meta = '', strip = '', fst = '';
  if (broken || !applies) {
    ctr = `<span>—<small>${broken ? 'sin evaluar' : 'no aplica'}</small></span>`;
  }
  if (isDaily) {
    const cap = pfMonthlyCap(f, mk), perDay = +c.perDay || 0, _hb = _pfFindHabit(c);
    meta = `<b>${fmtMoney(perDay, 'ARS')}</b> por día · tope <b>${fmtMoney(cap, 'ARS')}</b> al mes · hábito <b>${_hb ? escHtml((_hb.emoji || '📅') + ' ' + _hb.name) : 'eliminado'}</b> + rachas`;
    if (!broken) {
      const d = pfDailyEarned(f, mk, true), habit = _pfFindHabit(c), total = _pfDaysInMonth(mk), today = getActiveDate();
      const tDay = today.slice(0, 7) === mk ? +today.slice(8, 10) : (today < mk ? 0 : total + 1);
      p = cap > 0 ? Math.min(1, d.earned / cap) : 0;
      ctr = `<span>${Math.round(p * 100)}<small>% del tope</small></span>`;
      let cells = '', hechos = 0;
      for (let day = 1; day <= total; day++) {
        const st = habit && habit.days ? habit.days[`${mk}-${String(day).padStart(2, '0')}`] : null;
        const done = st === 'done' || st === 'studied', part = st === 'partial';
        if (day <= tDay && (done || part)) hechos++;
        const cls = day > tDay ? 'f' : done ? 'd' : part ? 'p' : st === 'rest' ? 'r' : day === tDay ? 'h' : 'x';
        cells += `<i class="${cls}" style="--i:${day - 1}" title="${day} de ${monthName}"></i>`;
      }
      strip = `<div class="vf-strip"><div class="vf-days" role="img" aria-label="Días de ${monthName} con el hábito cumplido: ${hechos} de ${Math.min(tDay, total)}">${cells}</div><div class="vf-dlg"><span>1 ${monthName.slice(0, 3)}</span><span>hoy</span><span>${total} ${monthName.slice(0, 3)}</span></div></div>`;
      const nx = d.nextMilestone, pn = nx ? Math.min(nx.days, 10) : 0;
      const hito = nx
        ? `<span class="vf-hito">${_vfPips(Math.round(((nx.days - nx.remaining) / nx.days) * pn), pn)}Faltan ${nx.remaining} día${nx.remaining === 1 ? '' : 's'} para +${fmtMoney(nx.bonus, 'ARS')}</span>`
        : `<span class="vf-hito">${d.hasMilestones ? 'Todos los hitos del mes cobrados' : 'Sin hitos configurados'}</span>`;
      fst = `<span><b>${fmtMoney(d.earned, 'ARS')}</b> de ${fmtMoney(cap, 'ARS')}</span><span class="vf-flame${d.streak ? '' : ' cold'}">${_VF_FLAME(k)}${d.streak} día${d.streak === 1 ? '' : 's'} de racha</span>${hito}`;
    }
  } else {
    const amt = fmtMoney(+f.monthlyAmount || 0, 'ARS');
    meta = `<b>${amt}</b> ${_pfIsQuarterly(f) ? 'por mes · ×3 al cierre del trimestre' : (c ? 'por mes si se cumple' : 'por mes')} · ${escHtml(pfConditionLabel(f))}`;
    if (!broken && applies) {
      const r = pfEvalMonth(f, mk, true), pct = r.pct === null || r.pct === undefined ? (r.met ? 100 : 0) : Math.max(0, Math.min(100, r.pct));
      p = pct / 100;
      ctr = `<span>${Math.round(pct)}<small>% cumplido</small></span>`;
    }
    const acre = !applies ? tag.txt.toLowerCase() : `acredita el ${_pfDaysInMonth(mk)} de ${monthName}`;
    strip = `<div class="vf-strip">${_varaLed(p, 30, '#FFC46B', 'thin vt-track')}<div class="vf-dlg"><span>${escHtml(acre)}</span>${c && c.type === 'habito' ? `<span>meta ${Math.round(+c.threshold || 0)} %</span>` : '<span></span>'}</div></div>`;
    // meses cerrados: un rombo por mes que aplicaba (desde que existe el fondo), encendido si se acreditó
    const log = _pfLog(f.id), [y, m] = mk.split('-').map(Number), meses = [];
    for (let i = 6; i >= 1; i--) {
      const key = _pfMonthKey(new Date(y, m - 1 - i, 1));
      if (f.createdMonth && key < f.createdMonth) continue;
      if (!_pfAppliesToMonth(f, key)) continue;
      meses.push(log[key] && +log[key].credited > 0);
    }
    const ok = meses.filter(Boolean).length;
    fst = meses.length
      ? `<span class="vf-hito">${_vfPips(ok, meses.length)}${meses.length === 1 ? `${ok} de 1 mes cerrado acreditado` : `${ok} de los últimos ${meses.length} meses acreditados`}</span>`
      : '<span class="vf-hito">Todavía sin meses cerrados</span>';
  }
  tot.acc += acc;
  return `<div class="vf-row" style="--k:${k}" data-fund-id="${escHtml(f.id)}">
    <span class="vf-ring">${_vfRing(p)}<span class="vf-ctr">${ctr}</span><span class="vf-emo" aria-hidden="true">${emo}</span></span>
    <div class="vf-mid">
      <div class="vf-nm"><b>${nm}</b><span class="vf-tag${tag.cls ? ' ' + tag.cls : ''}">${escHtml(tag.txt)}</span></div>
      <div class="vf-meta">${meta}</div>
      ${strip}
      <div class="vf-fst">${fst}</div>
    </div>
    <div class="vf-rt">
      <span class="vf-k">Acumulado</span>
      <span class="vf-acc" data-vf-n="${Math.round(acc)}" data-vf-key="${escHtml(f.id)}">${fmtMoney(acc, 'ARS')}</span>
      ${_vfSpark(_pfHist(f, curMK))}
      <span class="vf-acts">
        <button class="btn btn-ghost btn-sm vf-det" onclick="openFundDetail('${f.id}')">Detalle</button>
        <button class="icon-btn" onclick="openFundModal('${f.id}')" aria-label="Editar ${nm}">${_EDIT_SVG}</button>
        <button class="icon-btn" onclick="deleteFund('${f.id}')" aria-label="Eliminar ${nm}">${_DEL_SVG}</button>
      </span>
    </div>
  </div>`;
}

function renderPurchaseFunds() {
  const list = document.getElementById('fundsList');
  if (!list) return;
  _pfEnsure();
  const empty = document.getElementById('fundsEmpty');
  const totalEl = document.getElementById('fundsTotal');
  if (!S.purchaseFunds.length) {
    list.innerHTML = '';
    if (empty) { empty.innerHTML = _vfEmptyHTML(); empty.classList.remove('hidden'); }
    if (totalEl) totalEl.textContent = '$0';
    return;
  }
  if (empty) { empty.classList.add('hidden'); empty.innerHTML = ''; }
  const curMK = _pfMonthKey(new Date()), tot = { acc: 0 };
  const rows = S.purchaseFunds.map((f, k) => _vfRowHTML(f, k, curMK, tot)).join('');
  // «Este mes»: lo ganado contra lo máximo posible de los fondos diarios con hábito vivo
  let gan = 0, cap = 0;
  S.purchaseFunds.forEach(f => { if (f.condition && f.condition.type === 'diario' && !pfConditionBroken(f)) { gan += pfDailyEarned(f, curMK, true).earned; cap += pfMonthlyCap(f, curMK); } });
  const n = S.purchaseFunds.length;
  const resumen = cap > 0
    ? `${_varaLed(gan / cap, 40, '#FFC46B', 'tint')}<span class="vf-s">Este mes ganaste <b>${fmtMoney(gan, 'ARS')}</b> de <b>${fmtMoney(cap, 'ARS')}</b> posibles con tus hábitos.</span>`
    : `<span class="vf-s">Suma lo acreditado y lo ganado de tus ${n === 1 ? 'fondo' : n + ' fondos'}, menos lo que ya gastaste.</span>`;
  list.innerHTML = `<div class="vf-sub">Se llenan solos cuando cumplís tus hábitos</div>
    <div class="vf-tot"><span class="vf-k">Acumulado en ${n} ${n === 1 ? 'fondo' : 'fondos'}</span><span class="vf-v" data-vf-n="${Math.round(tot.acc)}" data-vf-key="__total">${fmtMoney(tot.acc, 'ARS')}</span>${resumen}</div>${rows}`;
  if (totalEl) totalEl.textContent = fmtMoney(tot.acc, 'ARS');
  _vfCount(list);
}

// Widget del "estímulo inmediato" del modo diario: barra ganado/tope, racha, próximo hito.
// '' si el fondo no es diario o su condición está rota (hábito borrado).
function _pfDailyWidgetHTML(fund, mk) {
  if (!fund.condition || fund.condition.type !== 'diario' || pfConditionBroken(fund)) return '';
  const d = pfDailyEarned(fund, mk, true);
  const cap = pfMonthlyCap(fund, mk);
  const pct = cap > 0 ? Math.min(100, Math.round((d.earned / cap) * 100)) : 0;
  const nextTxt = d.nextMilestone
    ? `Faltan ${d.nextMilestone.remaining} día${d.nextMilestone.remaining === 1 ? '' : 's'} para +${fmtMoney(d.nextMilestone.bonus, 'ARS')}`
    : (d.hasMilestones ? 'Todos los hitos del mes cobrados' : 'Sin hitos configurados');
  const ariaLabel = `Ganado este mes: ${fmtMoney(d.earned, 'ARS')} de ${fmtMoney(cap, 'ARS')} tope`;
  return `<div class="fund-daily">
    <div class="fund-daily-bar-wrap" role="progressbar" aria-valuenow="${Math.round(d.earned)}" aria-valuemin="0" aria-valuemax="${Math.round(cap)}" aria-label="${escHtml(ariaLabel)}">
      <div class="fund-daily-bar-fill" style="width:${pct}%"></div>
    </div>
    <div class="fund-daily-stats">
      <span class="fund-daily-amt">${fmtMoney(d.earned, 'ARS')} <span class="fund-daily-cap">de ${fmtMoney(cap, 'ARS')}</span></span>
      <span class="fund-daily-streak">🔥 ${d.streak} día${d.streak === 1 ? '' : 's'}</span>
    </div>
    <div class="fund-daily-next">${escHtml(nextTxt)}</div>
  </div>`;
}

// ── Alta / edición de fondo ──
let _pfEditId = null;

function _pfFillHabitSel(sel, cond) {
  const el = document.getElementById(sel); if (!el) return;
  const opts = _PF_SECTIONS.map(sec => {
    const arr = (S.habitTrackers && S.habitTrackers[sec]) || [];
    if (!arr.length) return '';
    return `<optgroup label="${_PF_SEC_LBL[sec]}">` + arr.map(h =>
      `<option value="${sec}|${h.id}">${escHtml(h.emoji || '📅')} ${escHtml(h.name)}</option>`).join('') + '</optgroup>';
  }).join('');
  const ar = cond && (cond.type === 'habito' || cond.type === 'diario') && habitArchivado(cond.habitId, cond.section);   // archivado: no se ofrece, pero la condición no lo pierde
  el.innerHTML = (opts + (ar ? `<option value="${cond.section}|${cond.habitId}" hidden>${escHtml(ar.emoji || '📅')} ${escHtml(ar.name)} (archivado)</option>` : '')) || '<option value="">— Sin hábitos —</option>';
  if (cond && (cond.type === 'habito' || cond.type === 'diario')) el.value = `${cond.section}|${cond.habitId}`;
}
function _pfFillObjSel(cond) {
  const scope = document.getElementById('fundObjScope').value;
  const el = document.getElementById('fundObjSel'); if (!el) return;
  let opts = '';
  if (scope === 'trimestral') {
    opts = ((S.quarterlyObjectives && S.quarterlyObjectives.periods) || []).map(p => {
      if (!(p.objectives || []).length) return '';
      return `<optgroup label="${escHtml(p.label)}">` + p.objectives.map(o =>
        `<option value="${p.id}|${o.id}">${escHtml(o.text)}</option>`).join('') + '</optgroup>';
    }).join('');
  } else {
    const mg = S.monthlyGoals || {};
    opts = _PF_SECTIONS.map(sec => {
      const byMonth = mg[sec] || {};
      return Object.keys(byMonth).sort().reverse().map(mk => {
        const arr = byMonth[mk] || [];
        if (!arr.length) return '';
        return `<optgroup label="${_PF_SEC_LBL[sec]} · ${_pfMonthLabel(mk)}">` + arr.map(g =>
          `<option value="${sec}|${mk}|${g.id}">${escHtml(g.text)}</option>`).join('') + '</optgroup>';
      }).join('');
    }).join('');
  }
  el.innerHTML = opts || '<option value="">— Sin objetivos cargados —</option>';
  if (cond && cond.type === 'objetivo' && cond.scope === scope) {
    el.value = scope === 'trimestral' ? `${cond.periodKey}|${cond.goalId}` : `${cond.section}|${cond.periodKey}|${cond.goalId}`;
  }
}
function pfToggleCondFields() {
  const t = document.getElementById('fundCondType').value;
  document.getElementById('fundCondHabit').style.display  = t === 'habito' ? '' : 'none';
  document.getElementById('fundCondObj').style.display    = t === 'objetivo' ? '' : 'none';
  document.getElementById('fundCondDiario').style.display = t === 'diario' ? '' : 'none';
  document.getElementById('fundAmountField').style.display = t === 'diario' ? 'none' : '';
  document.getElementById('fundCapField').style.display     = t === 'diario' ? '' : 'none';
  if (t === 'diario') pfUpdateDailyCap();
}
function pfObjScopeChanged() { _pfFillObjSel(null); }
function pfUpdateDailyCap() {
  const perDay = montoOpc('fundPerDay') || 0;
  const mk = _pfMonthKey(new Date());
  const bonusSum = [1,2,3].reduce((s,n) => s + (montoOpc(`fundMs${n}Bonus`) || 0), 0);
  const cap = perDay * _pfDaysInMonth(mk) + bonusSum;
  const el = document.getElementById('fundCapDisplay');
  if (el) el.value = fmtMoney(cap, 'ARS');
}

// Lo que dice la ventana del fondo (sin validar): lo usan el guardado y la combinación con lo cambiado afuera.
function _pfLeer() {
  const v = id => document.getElementById(id).value;
  const type = v('fundCondType'), par = id => v(id).split('|');
  let condition = null, monthlyAmount = 0;
  if (type === 'diario') {
    const [section, habitId] = par('fundDailyHabitSel');
    const milestones = [1,2,3].map(n => ({
      days: +v(`fundMs${n}Days`) || 0,
      bonus: montoOpc(`fundMs${n}Bonus`) || 0
    }));
    condition = { type:'diario', section, habitId, perDay: montoOpc('fundPerDay') || 0, milestones };
  } else {
    monthlyAmount = montoOpc('fundAmount') || 0;
    if (type === 'habito') {
      const [section, habitId] = par('fundHabitSel');
      condition = { type:'habito', section, habitId, threshold: +v('fundThreshold') || 0 };
    } else if (type === 'objetivo') {
      const scope = v('fundObjScope'), parts = par('fundObjSel');
      condition = scope === 'trimestral'
        ? { type:'objetivo', scope, periodKey: parts[0], goalId: parts[1] }
        : { type:'objetivo', scope, section: parts[0], periodKey: parts[1], goalId: parts[2] };
    }
  }
  return { name: v('fundName').trim(), emoji: v('fundEmoji').trim(), monthlyAmount, accountId: v('fundAccount'), condition };
}
// En la forma que se combina (ver _combinarEdicion): la condición va entera, en una sola pieza.
const _pfForma = f => ({ name: f.name, emoji: f.emoji || '', monthlyAmount: +f.monthlyAmount || 0, accountId: f.accountId || '', cond: JSON.stringify(f.condition || null) });
let _pfEdit = null;   // { orig, base } del fondo abierto

function openFundModal(id) {
  _pfEnsure();
  _pfEditId = id || null;
  const f = id ? _pfFund(id) : null;
  populateAccountSelects();
  document.getElementById('fund-modal-title').textContent = f ? 'Editar fondo' : 'Nuevo fondo';
  document.getElementById('fundName').value = f ? f.name : '';
  document.getElementById('fundEmoji').value = f ? (f.emoji || '') : '';
  document.getElementById('fundAmount').value = f ? montoTxt(+f.monthlyAmount || '') : '';
  document.getElementById('fundAccount').value = f ? (f.accountId || '') : '';
  const c = f ? f.condition : null;
  document.getElementById('fundCondType').value = c ? c.type : 'ninguna';
  document.getElementById('fundThreshold').value = c && c.type === 'habito' ? (+c.threshold || 75) : 75;
  document.getElementById('fundObjScope').value = c && c.type === 'objetivo' ? c.scope : 'mensual';
  _pfFillHabitSel('fundHabitSel', c);
  _pfFillObjSel(c);
  _pfFillHabitSel('fundDailyHabitSel', c);
  document.getElementById('fundPerDay').value = c && c.type === 'diario' ? montoTxt(+c.perDay || '') : '';
  const msDefaults = [{days:7,bonus:0},{days:14,bonus:0},{days:30,bonus:0}];
  const ms = c && c.type === 'diario' && Array.isArray(c.milestones) && c.milestones.length ? c.milestones : msDefaults;
  [1,2,3].forEach((n,i) => {
    document.getElementById(`fundMs${n}Days`).value = ms[i] ? (+ms[i].days || msDefaults[i].days) : msDefaults[i].days;
    document.getElementById(`fundMs${n}Bonus`).value = ms[i] && +ms[i].bonus ? montoTxt(+ms[i].bonus) : '';
  });
  pfToggleCondFields();
  _pfEdit = f ? { orig: _pfForma(f), base: _pfForma(_pfLeer()) } : null;
  openModal('modal-fund');
}

function saveFund() {
  if (montoMalo(['fundAmount', 'fundPerDay', 'fundMs1Bonus', 'fundMs2Bonus', 'fundMs3Bonus'])) return;
  _pfEnsure();
  const mio = _pfLeer();
  if (!mio.name) { showToast('Escribe el nombre'); return; }
  const type = document.getElementById('fundCondType').value, elegido = id => document.getElementById(id).value;
  if (type === 'diario') {
    if (!elegido('fundDailyHabitSel')) { showToast('Elegí un hábito para la condición'); return; }
    if (mio.condition.perDay <= 0) { showToast('El monto por día tiene que ser mayor a 0'); return; }
  } else {
    if (mio.monthlyAmount <= 0) { showToast('El monto mensual tiene que ser mayor a 0'); return; }
    if (type === 'habito' && !elegido('fundHabitSel')) { showToast('Elegí un hábito para la condición'); return; }
    if (type === 'objetivo' && !elegido('fundObjSel')) { showToast('Elegí un objetivo para la condición'); return; }
  }

  if (_pfEditId) {
    const f = _pfFund(_pfEditId);
    if (!f) { showToast('Este fondo se borró en el otro equipo', 5000); return; }   // ventana-fondo-solo-lo-cambiado
    const { cond, ...ed } = _combinarEdicion(_pfEdit.orig, _pfForma(f), _pfEdit.base, _pfForma(mio));   // solo lo cambiado en la ventana
    if (cond !== _pfForma(f).cond || ed.monthlyAmount !== _pfForma(f).monthlyAmount) {   // la regla nueva vale de acá en más, no para el mes que ya cerró
      pfCatchUp();
      Object.entries(_pfLog(f.id)).forEach(([mk, e]) => { if (e && !e.manual && _mesEnRevision(mk)) e.fijo = true; });
    }
    Object.assign(f, ed, { condition: JSON.parse(cond) });
    if (f.condition && f.condition.type === 'diario') f.monthlyAmount = 0;   // como en _pfLeer, aunque la condición y el monto vengan de equipos distintos. fondo-diario-sin-monto-mensual
    else if (!(f.monthlyAmount > 0)) f.monthlyAmount = mio.monthlyAmount;   // al revés: la condición es la de acá y el 0 venía del «por día» del otro equipo. fondo-mensual-nunca-en-cero
  } else {
    S.purchaseFunds.push({ id:uid(), ...mio, createdMonth: _pfMonthKey(new Date()) });
  }
  saveState(); closeModal('modal-fund'); renderFinanzasTab();
  showToast(_pfEditId ? 'Fondo actualizado' : 'Fondo creado');
  _pfEditId = null;
}

function deleteFund(id) {
  const f = _pfFund(id); if (!f) return;
  const acc = pfAccumulated(id);
  if (!confirm(`¿Eliminar el fondo "${f.name}"? Se pierde el acumulado de ${fmtMoney(acc, 'ARS')} y su historial de compras.`)) return;
  S.purchaseFunds = S.purchaseFunds.filter(x => x.id !== id);
  delete S.purchaseFundLog[id];
  S.purchaseFundSpends = S.purchaseFundSpends.filter(s => s.fundId !== id);
  saveState(); closeModal('modal-fund-detail'); renderFinanzasTab();
  showToast('Fondo eliminado');
}

// ── Compras contra el fondo (no computan como gasto: el gasto ya se registró al acreditar) ──
let _pfSpendFundId = null, _pfSpendId = null;

const _pfsForma = (desc, amount, date) => ({ desc, amount, date });   // ver _combinarEdicion
function _pfsLeer() {
  const v = id => document.getElementById(id).value;
  return _pfsForma(v('fundSpendDesc').trim(), montoOpc('fundSpendAmount') || 0, v('fundSpendDate') || getActiveDate());
}
let _pfsEdit = null;   // { orig, base } de la compra abierta

function openFundSpend(fundId, spendId) {
  _pfEnsure();
  pfCatchUp();   // si cambió el mes con la app abierta, lo ganado pasa a acreditado antes de calcular el disponible
  const f = _pfFund(fundId); if (!f) return;
  _pfSpendFundId = fundId; _pfSpendId = spendId || null;
  const sp = spendId ? S.purchaseFundSpends.find(s => s.id === spendId) : null;
  const avail = pfAccumulated(fundId) + (sp ? (+sp.amount || 0) : 0);
  document.getElementById('fund-spend-title').textContent = sp ? 'Editar compra' : `Compra de ${f.name}`;
  document.getElementById('fundSpendAvail').textContent = `Disponible en el fondo: ${fmtMoney(avail, 'ARS')} · podés gastar hasta ${fmtMoney(Math.max(0, avail + pfSpendMargin(f)), 'ARS')}`;
  document.getElementById('fundSpendDesc').value = sp ? sp.desc : '';
  document.getElementById('fundSpendAmount').value = sp ? montoTxt(+sp.amount || '') : '';
  document.getElementById('fundSpendDate').value = sp ? sp.date : getActiveDate();
  _pfsEdit = sp ? { orig: _pfsForma(sp.desc, +sp.amount || 0, sp.date), base: _pfsLeer() } : null;
  openModal('modal-fund-spend');
}

function saveFundSpend() {
  _pfEnsure();
  pfCatchUp();
  const fundId = _pfSpendFundId;
  const f = _pfFund(fundId); if (!f) { showToast('Este fondo se borró en el otro equipo', 5000); return; }
  let { desc, amount, date } = _pfsLeer();
  if (!desc) { showToast('Escribe la descripción'); return; }
  if (montoMalo(['fundSpendAmount'])) return;
  if (amount <= 0) { showToast('El monto tiene que ser mayor a 0'); return; }
  const sp = _pfSpendId ? S.purchaseFundSpends.find(s => s.id === _pfSpendId) : null;
  if (_pfSpendId && !sp) { showToast('Esta compra se borró en el otro equipo', 5000); return; }   // ventana-compra-fondo-solo-lo-cambiado
  if (sp) ({ desc, amount, date } = _combinarEdicion(_pfsEdit.orig, _pfsForma(sp.desc, +sp.amount || 0, sp.date), _pfsEdit.base, _pfsForma(desc, amount, date)));   // solo lo cambiado en la ventana
  const prev = sp ? (+sp.amount || 0) : 0;
  const avail = pfAccumulated(fundId) + prev;
  if (amount > avail + pfSpendMargin(f)) { showToast(`No alcanza: el fondo tiene ${fmtMoney(avail, 'ARS')} y el margen es ${fmtMoney(pfSpendMargin(f), 'ARS')}`, 3500); return; }

  if (sp) {
    Object.assign(sp, { date, desc, amount });
  } else {
    S.purchaseFundSpends.push({ id:uid(), fundId, date, desc, amount });
  }
  saveState(); closeModal('modal-fund-spend'); renderFinanzasTab(); renderFundDetail();
  showToast('Compra registrada');
  _pfSpendId = null;
}

function deleteFundSpend(id) {
  _pfEnsure();
  if (!confirm('¿Borrar esta compra? El monto vuelve al acumulado del fondo.')) return;
  S.purchaseFundSpends = S.purchaseFundSpends.filter(s => s.id !== id);
  saveState(); renderFinanzasTab(); renderFundDetail();
  showToast('Compra borrada');
}

// ── Detalle del fondo ──
let _pfDetailId = null;

function openFundDetail(id) { _pfDetailId = id; renderFundDetail(); openModal('modal-fund-detail'); }

function renderFundDetail() {
  const body = document.getElementById('fundDetailBody');
  if (!body || !_pfDetailId) return;
  const f = _pfFund(_pfDetailId);
  if (!f) { body.innerHTML = '<p class="empty-state">Fondo eliminado</p>'; return; }
  const log = _pfLog(f.id);
  // Meses cerrados desde la creación del fondo: los que no tienen entrada en el log
  // (p. ej. quedaron sin evaluar por condición rota) también se listan, para poder forzarlos.
  const curMK = _pfMonthKey(new Date());
  const closed = [];
  for (let mk = f.createdMonth || curMK, g = 0; mk < curMK && g++ < 600; mk = _pfNextMonth(mk)) {
    if (_pfAppliesToMonth(f, mk)) closed.push(mk);
  }
  const months = [...new Set([...Object.keys(log), ...closed])].sort().reverse();
  const rows = months.length ? months.map(mk => {
    const e = log[mk];
    const ok = !!e && +e.credited > 0;
    return `<div class="sub-row">
      <div class="sub-info">
        <div class="sub-name">${_pfMonthLabel(mk)} ${e && e.manual ? '<span class="pill pill-ghost" style="font-size:var(--fs-12-5)">manual</span>' : ''}</div>
        <div class="sub-detail">${ok ? 'Cumplido' : (e ? 'No cumplido' : 'Sin evaluar')}</div>
      </div>
      <div class="flex gap-8 items-center">
        <span class="mono bold ${ok ? 'text-ok' : 'text-ter'}">${fmtMoney(e ? (+e.credited || 0) : 0, 'ARS')}</span>
        ${ok
          ? `<button class="btn btn-ghost btn-sm" onclick="pfCancelCredit('${f.id}','${mk}')" style="font-size:var(--fs-12-5)">Anular</button>`
          : `<button class="btn btn-ghost btn-sm" onclick="pfForceCredit('${f.id}','${mk}')" style="font-size:var(--fs-12-5)">Forzar</button>`}
      </div>
    </div>`;
  }).join('') : '<p class="empty-state">Sin meses evaluados todavía</p>';

  const spends = _pfSpendsOf(f.id).slice().sort((a,b) => (b.date || '').localeCompare(a.date || ''));
  const spendRows = spends.length ? spends.map(s => `<div class="sub-row">
      <div class="sub-info">
        <div class="sub-name">${escHtml(s.desc)}</div>
        <div class="sub-detail">${escHtml(s.date || '')}</div>
      </div>
      <div class="flex gap-8 items-center">
        <span class="mono bold text-danger">−${fmtMoney(+s.amount || 0, 'ARS')}</span>
        <button class="icon-btn" onclick="openFundSpend('${f.id}','${s.id}')">${_EDIT_SVG}</button>
        <button class="icon-btn" onclick="deleteFundSpend('${s.id}')">${_DEL_SVG}</button>
      </div>
    </div>`).join('') : '<p class="empty-state">Sin compras registradas</p>';

  body.innerHTML = `
    <div class="budget-totals">
      <div class="budget-total-main">
        <span class="budget-total-lbl">${escHtml(f.emoji || '🪙')} ${escHtml(f.name)} · acumulado</span>
        <span class="budget-total-num">${fmtMoney(pfAccumulated(f.id), 'ARS')}</span>
      </div>
      <div class="budget-total-sub">
        <span>${f.condition && f.condition.type === 'diario' ? `Tope: ${fmtMoney(pfMonthlyCap(f, _pfMonthKey(new Date())), 'ARS')} / mes` : `${fmtMoney(+f.monthlyAmount || 0, 'ARS')} / mes`}</span>
        <span>${escHtml(pfConditionLabel(f))}</span>
      </div>
    </div>
    ${_pfDailyWidgetHTML(f, _pfMonthKey(new Date()))}
    <div class="budget-block-hdr">
      <span>Compras del fondo</span>
      <button class="btn btn-ghost btn-sm" onclick="openFundSpend('${f.id}')">+ Compra</button>
    </div>
    ${spendRows}
    <div class="budget-block-hdr"><span>Acreditaciones</span></div>
    ${rows}`;
}

// Los fondos vigentes en el mes suman al mínimo fijo del presupuesto de ese mes.
function _pfFundsOfMonth(mk) {
  _pfEnsure();
  return S.purchaseFunds.filter(f => !f.createdMonth || f.createdMonth <= mk);
}
function _pfFundBudgetAmount(f, mk) {
  return f.condition && f.condition.type === 'diario' ? pfMonthlyCap(f, mk) : (+f.monthlyAmount || 0);
}
function _pfBudgetTotal(mk) {
  return _pfFundsOfMonth(mk).reduce((s,f) => s + _pfFundBudgetAmount(f, mk), 0);
}
function _pfBudgetRows(mk) {
  return _pfFundsOfMonth(mk).map(f => `<div class="sub-row">
      <div class="sub-info">
        <div class="sub-name">${escHtml(f.emoji || '🪙')} ${escHtml(f.name)} <span class="pill pill-ghost" style="font-size:var(--fs-12-5)">fondo</span></div>
        <div class="sub-detail">${escHtml(pfConditionLabel(f))}</div>
      </div>
      <div class="flex gap-8 items-center">
        <span class="mono bold">${fmtMoney(_pfFundBudgetAmount(f, mk), 'ARS')}</span>
        <button class="btn btn-ghost btn-sm" onclick="openFundDetail('${f.id}')" style="font-size:var(--fs-12-5)">Detalle</button>
      </div>
    </div>`).join('');
}

// ════════════════════════════════════════════════════════
// CATEGORÍAS DE TRANSACCIÓN — datos gestionables por el usuario (S.txnCategories)
// Ver specs/finanzas-categorias-personalizables.md
// ════════════════════════════════════════════════════════
const CAT_SECTIONS = [
  { id:'salud',         label:'Salud',         color:'#F43F5E' },
  { id:'vida',          label:'Vida',          color:'#0FB9D6' },
  { id:'conocimiento',  label:'Conocimiento',  color:'#3B82F6' },
  { id:'finanzas',      label:'Finanzas',      color:'#16B364' },
  { id:'ia',            label:'IA',            color:'#8B5CF6' },
];
// Categorías cuyo tipo natural es ingreso: excluidas de los selectores de presupuesto
// (el presupuesto solo planifica gastos). No configurable desde la pantalla de gestión.
const _BUDGET_EXCLUDED_CATS = ['salary','invest'];

function _defaultTxnCategories() {
  return {
    sports:       { label:'Deporte / Gym',         icon:'🏋️', color:'#F43F5E', section:'salud' },
    clean_food:   { label:'Alimentación Sana',      icon:'🥩', color:'#F43F5E', section:'salud' },
    hydration:    { label:'Hidratación Limpia',     icon:'💧', color:'#F43F5E', section:'salud' },
    junk_food:    { label:'Comida Chatarra',        icon:'🍟', color:'#F43F5E', section:'salud' },
    health:       { label:'Salud',                  icon:'⚕️', color:'#F43F5E', section:'salud' },
    girlfriend:   { label:'Novia',                  icon:'💑', color:'#0FB9D6', section:'vida' },
    pet:          { label:'Mascota',                icon:'🐱', color:'#0FB9D6', section:'vida' },
    mama:         { label:'Mamá',                   icon:'👩', color:'#0FB9D6', section:'vida' },
    papa:         { label:'Papá',                   icon:'👨', color:'#0FB9D6', section:'vida' },
    friends:      { label:'Amigos',                 icon:'🎉', color:'#0FB9D6', section:'vida' },
    study:        { label:'Estudio',                icon:'📚', color:'#3B82F6', section:'conocimiento' },
    books:        { label:'Libros',                 icon:'📖', color:'#3B82F6', section:'conocimiento' },
    business:     { label:'Negocio',                icon:'💼', color:'#16B364', section:'finanzas' },
    productivity: { label:'Productividad / Fijos',  icon:'⚡', color:'#16B364', section:'finanzas' },
    salary:       { label:'Ingreso',                icon:'💰', color:'#16B364', section:'finanzas' },
    invest:       { label:'Inversión',               icon:'📈', color:'#16B364', section:'finanzas' },
    ai:           { label:'IA',                     icon:'🤖', color:'#8B5CF6', section:'ia' },
    home:         { label:'Hogar / Insumos',        icon:'🏠', color:'#D4DCE8', section:null },
    other:        { label:'Otro',                   icon:'💸', color:'#FFFFFF', section:null },
  };
}

// Siembra S.txnCategories la primera vez (idempotente). Se llama al inicio de cualquier
// función que lea/muestre categorías, sin tocar loadState().
function ensureTxnCategories() {
  if (S.txnCategoriesSeeded) return false;
  S.txnCategories = _defaultTxnCategories();
  S.txnCategoriesSeeded = true;
  return true;
}

function _hexToRgba(hex, alpha) {
  const h = (hex || '#FFFFFF').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const parsed = n => { const v = parseInt(n, 16); return isNaN(v) ? 255 : v; };
  const r = parsed(full.slice(0,2));
  const g = parsed(full.slice(2,4));
  const b = parsed(full.slice(4,6));
  return `rgba(${r},${g},${b},${alpha})`;
}

// Devuelve el mapa vivo de categorías con color/border/chartColor derivados del hex
// guardado en S.txnCategories — memoizado (se invalida en saveTxnCategory/deleteTxnCategory/
// ensureTxnCategories y al llegar estado remoto, ver _invalidateCatCache).
let _catMapCache = null;
function _invalidateCatCache() { _catMapCache = null; }
window._invalidateCatCache = _invalidateCatCache;
function _liveCatMap() {
  if (ensureTxnCategories()) _catMapCache = null;
  if (_catMapCache) return _catMapCache;
  const out = {};
  Object.entries(S.txnCategories).forEach(([id, c]) => {
    out[id] = {
      label: c.label, icon: c.icon, section: c.section || null, hex: c.color,
      color: _hexToRgba(c.color, .15), border: _hexToRgba(c.color, .4), chartColor: _hexToRgba(c.color, .85),
    };
  });
  _catMapCache = out;
  return out;
}

// Compat: código existente sigue leyendo TXN_CATEGORIES[k] / BUDGET_EXPENSE_CATS como si
// fueran constantes — ahora son getters que derivan del set dinámico en S.txnCategories.
Object.defineProperty(window, 'TXN_CATEGORIES', { configurable: true, get: _liveCatMap });
Object.defineProperty(window, 'BUDGET_EXPENSE_CATS', {
  configurable: true,
  get() { return Object.keys(_liveCatMap()).filter(id => !_BUDGET_EXCLUDED_CATS.includes(id)); }
});

function getCatInfo(cat, type) {
  return _liveCatMap()[cat] || { label:'', icon: type==='income'?'💚':'🔴', color:'rgba(255,255,255,.06)', border:'rgba(255,255,255,.1)' };
}

// ════════════════════════════════════════════════════════
// PRESUPUESTO MENSUAL
// ════════════════════════════════════════════════════════

const _EDIT_SVG = '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
const _DEL_SVG  = '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>';

let budgetActiveMonth = null;
let budgetActiveYear = null;

function _curMonthKey() {
  return getActiveDate().slice(0, 7);
}

// Año siguiente al dado, derivado con rollover nativo de Date (mes 12 = enero del año próximo).
function _nextYear(year) {
  return new Date(year, 12, 1).getFullYear();
}

function _emptyBudget() { return { fixed: [], reserved: [] }; }

const _vxN = v => (+v || 0).toLocaleString('es-AR');   // fórmula del mínimo fijo con separador de miles
function _budgetItemTotal(it) { return (+it.v1 || 0) * (+it.v2 || 0) * (+it.v3 || 0); }

// ── Armado mensual del presupuesto ──
// Regla de oro: la app NUNCA pisa un mes que no creó ella. Banderas de cada mes:
//  · `auto:true` = borrador que armó el código nuevo y nadie tocó (se rehace solo al llegar el mes).
//  · `touched:true` = Tobías lo editó o eligió dejarlo como está (nunca se pisa).
//  · `auto:false, touched:false` = ya resuelto (se armó solo al llegar el mes, o Tobías pidió rehacerlo).
//  · sin banderas = lo creó la versión anterior o Tobías: es suyo, no se toca solo (ver _budgetPendingMonths).
// Las líneas estacionales viven aparte (b.seasonal) para que NO viajen al mes siguiente con la copia de límites.
function _budgetAutoOf(b) { return !!(b && b.auto === true && !b.touched); }
function _touchBudget(b) { if (b) { b.touched = true; delete b.auto; } }
function _prevBudgetKey(mk) {
  const ks = Object.keys(S.budgets || {}).filter(k => k < mk).sort();
  return ks.length ? ks[ks.length - 1] : null;
}
// Copia los límites tal como quedaron en el mes `mk`. No copia estacionales. El id sale del mes destino y de la línea de origen
// (nunca al azar): dos equipos que arman el mismo mes crean la MISMA línea y al combinar queda una sola. budget-id-fijo
const _budgetRaiz = id => String(id).replace(/^(\d{4}-\d{2}:)+/, '');
function _copyBudgetLimits(src, mk) {
  const copiar = (lista, datos) => {
    const usados = new Set();
    return (lista || []).map(it => {
      const fijo = mk + ':' + _budgetRaiz(it.id);
      let id = fijo;
      for (let n = 2; usados.has(id); n++) id = fijo + '~' + n;
      usados.add(id);
      return { id, ...datos(it) };
    });
  };
  return {
    fixed:    copiar(src && src.fixed,    it => ({ name: it.name, category: it.category, unit: it.unit, v1: it.v1, v2: it.v2, v3: it.v3 })),
    reserved: copiar(src && src.reserved, it => ({ name: it.name, category: it.category, amount: it.amount })),
  };
}
// Transición: un equipo con la versión anterior (ids al azar) y otro con esta arman el mismo mes y al combinar quedan las dos copias.
// Se sacan solo si lo de id al azar es una copia ENTERA y exacta del mes (2 líneas o más) y nadie lo editó: una línea suelta igual a
// otra puede haberla cargado Tobías y no se toca (verificador, 24/12).
function _budgetSacarCopiasViejas(mk) {
  const b = S.budgets[mk];
  if (!b || b.touched || b.auto === undefined) return false;
  const fija = it => String(it.id).startsWith(mk + ':');
  const firma = (k, it) => JSON.stringify([k, it.name, it.category, it.unit, it.v1, it.v2, it.v3, it.amount]);
  const firmas = deFija => ['fixed', 'reserved'].flatMap(k => (b[k] || []).filter(it => fija(it) === deFija).map(it => firma(k, it))).sort();
  const fijas = firmas(true);
  if (fijas.length < 2 || fijas.join() !== firmas(false).join()) return false;
  ['fixed', 'reserved'].forEach(k => { b[k] = (b[k] || []).filter(fija); });
  return true;
}
function _limitsKey(b) {
  return JSON.stringify([
    ((b && b.fixed) || []).map(it => [it.name, it.category, it.unit, it.v1, it.v2, it.v3]),
    ((b && b.reserved) || []).map(it => [it.name, it.category, it.amount]),
  ]);
}
function _limitsSummary(b) {
  const fx = (b && b.fixed) || [], rs = (b && b.reserved) || [];
  let total = 0;
  fx.forEach(it => { total += _budgetItemTotal(it); });
  rs.forEach(it => { total += (+it.amount || 0); });
  return { n: fx.length + rs.length, total };
}
function _calPrevMonthKey(mk) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Crea el presupuesto del mes `mk` si no existe, copiando el último mes previo existente
// (con ids fijos, ver _copyBudgetLimits) y marcándolo como armado por la app. Devuelve true si lo creó.
// Edge: sin mes previo → vacío.
function ensureBudgetMonth(mk) {
  if (!S.budgets) S.budgets = {};
  if (S.budgets[mk]) return false;
  const pk = _prevBudgetKey(mk);
  const b = pk ? _copyBudgetLimits(S.budgets[pk], mk) : _emptyBudget();
  b.auto = true;
  S.budgets[mk] = b;
  return true;
}

// Mantenimiento de los meses hasta `curMk` (inclusive). Devuelve true si cambió algo (no guarda).
//  1) Solo se rehace un mes con `auto:true` (borrador que armó el código nuevo, sin editar) que ya llegó:
//     parte de cómo quedó el mes inmediatamente anterior (o el más reciente anterior si falta), en orden.
//     Un mes sin banderas nunca se toca acá: lo resuelve Tobías con el aviso (_budgetPendingMonths).
//  2) Si el mes actual no existe, se arma igual desde el anterior.
function _rollBudgets(curMk) {
  let changed = false;
  Object.keys(S.budgets).sort().forEach(mk => {
    if (_budgetSacarCopiasViejas(mk)) changed = true;
    if (mk > curMk) return;
    const b = S.budgets[mk];
    if (!_budgetAutoOf(b)) return;
    const pk = _prevBudgetKey(mk);
    if (pk) { Object.assign(b, _copyBudgetLimits(S.budgets[pk], mk)); b.base = pk; b.seasonal = []; }
    b.auto = false; b.touched = false;
    changed = true;
  });
  if (!S.budgets[curMk]) {
    const pk = _prevBudgetKey(curMk);
    ensureBudgetMonth(curMk);
    const c = S.budgets[curMk];
    c.auto = false; c.touched = false;
    if (pk) c.base = pk;
    changed = true;
  }
  return changed;
}

// Meses sin banderas (de la versión anterior o de Tobías), futuros o el actual, cuyos límites difieren del
// mes anterior (o cuyo mes anterior, también futuro, está pendiente: al rehacerlo cambia el de este): se
// ofrecen para rehacer con un aviso, nunca automático. Si son iguales al anterior no hay nada que decidir;
// si el anterior cambia después, el aviso aparece.
function _budgetPendingMonths(curMk) {
  const out = [];
  Object.keys(S.budgets || {}).sort().forEach(mk => {
    const b = S.budgets[mk], pk = _prevBudgetKey(mk);
    if (mk < curMk || !b || b.auto !== undefined || b.touched !== undefined || !pk) return;
    if (_limitsKey(b) !== _limitsKey(S.budgets[pk]) || (pk > curMk && out.includes(pk))) out.push(mk);
  });
  return out;
}

// Copia en memoria de los meses rehechos con el aviso, para "Deshacer" (dura hasta recargar o editar el mes).
let _budgetUndo = null;
let _budgetPendOff = [];   // meses de la lista que Tobías dejó sin marcar (para no volver a marcarlos al repintar)
function _budgetUndoValid() {
  return (_budgetUndo || []).filter(u => { const b = S.budgets[u.mk]; return b && b.auto === false && b.touched === false; });
}

function budgetPendingResolve(action) {
  const curMk = getActiveDate().slice(0, 7);
  const pending = _budgetPendingMonths(curMk);
  const picked = [...document.querySelectorAll('#budgetPending input[data-pend]:checked')].map(i => i.dataset.pend).filter(mk => pending.includes(mk)).sort();
  if (action === 'redo') {
    if (!picked.length) { showToast('Marcá al menos un mes'); return; }
    const undo = [];
    picked.forEach(mk => {
      const b = S.budgets[mk], pk = _prevBudgetKey(mk);
      undo.push({ mk, snap: JSON.parse(JSON.stringify(b)) });
      Object.assign(b, _copyBudgetLimits(S.budgets[pk], mk));
      b.base = pk; b.auto = false; b.touched = false;
    });
    _budgetUndo = undo;
    _budgetPendOff = pending.filter(mk => !picked.includes(mk));   // lo que dejó sin marcar sigue sin marcar al repintar
    _syncSeasonalLines(curMk);
  } else {
    // "Dejar los demás como están": todo mes de la lista que NO está marcado queda resuelto y no se vuelve a preguntar.
    pending.filter(mk => !picked.includes(mk)).forEach(mk => { S.budgets[mk].touched = true; });
    _budgetUndo = null; _budgetPendOff = [];
  }
  saveState(); renderBudget();
}

// El botón de rehacer solo sirve si hay algún mes marcado.
function budgetPendingSync() {
  const redo = document.getElementById('budgetPendingRedo');
  if (redo) redo.disabled = !document.querySelector('#budgetPending input[data-pend]:checked');
}

function budgetUndoRedo() {
  _budgetUndoValid().forEach(u => { S.budgets[u.mk] = u.snap; });
  _budgetUndo = null;
  saveState(); renderBudget();
}

// Carga solos los gastos estacionales en los meses desde `curMk` en adelante (los pasados no se tocan):
// agrega la línea que falta (salvo que Tobías la haya quitado de ese mes), pone al día las que no ajustó
// y saca las de un estacional que ya no existe o cambió de mes. Devuelve true si cambió algo.
function _syncSeasonalLines(curMk) {
  const seas = Array.isArray(S.seasonals) ? S.seasonals : [];
  const byId = new Map(seas.map(s => [s.id, s]));
  let changed = false;
  Object.keys(S.budgets || {}).forEach(mk => {
    const b = S.budgets[mk];
    if (!b || mk < curMk) return;
    const mNum = +mk.slice(5, 7);
    const lines = Array.isArray(b.seasonal) ? b.seasonal : [];
    const skip = Array.isArray(b.skipSeasonal) ? b.skipSeasonal : [];
    // Una línea por estacional (dos equipos pueden haberla creado): queda la ajustada a mano y, si no, la de id fijo.
    const idFijo = sid => mk + ':est:' + sid;
    const rango = l => (l.adjusted ? 2 : 0) + (l.id === idFijo(l.seasonalId) ? 1 : 0);
    const porEst = new Map();
    lines.forEach(l => {
      const s = byId.get(l.seasonalId), o = porEst.get(l.seasonalId);
      if (s && s.month === mNum && (!o || rango(l) > rango(o))) porEst.set(l.seasonalId, l);
    });
    const keep = [...porEst.values()];
    let dirty = keep.length !== lines.length;
    keep.forEach(l => {
      const s = byId.get(l.seasonalId);
      if (!l.adjusted && (l.name !== s.name || l.amount !== s.amount || l.category !== s.category)) {
        l.name = s.name; l.amount = s.amount; l.category = s.category; dirty = true;
      }
    });
    seas.forEach(s => {
      if (s.month === mNum && !skip.includes(s.id) && !keep.some(l => l.seasonalId === s.id)) {
        keep.push({ id: idFijo(s.id), seasonalId: s.id, name: s.name, category: s.category, amount: s.amount });
        dirty = true;
      }
    });
    if (dirty) { b.seasonal = keep; changed = true; }
  });
  return changed;
}

// Mantiene al día el presupuesto (rehacer meses que llegaron + estacionales) y guarda solo si cambió algo.
function rollBudgets() {
  if (!S.budgets) S.budgets = {};
  const curMk = getActiveDate().slice(0, 7);
  let changed = _rollBudgets(curMk);
  if (_syncSeasonalLines(curMk)) changed = true;
  if (changed) saveState();
  return changed;
}

// Precrea en cascada los meses FUTUROS de `year` como borradores (idempotente por mes vía ensureBudgetMonth);
// llegado el mes, rollBudgets los rehace con cómo quedó el mes anterior mientras nadie los haya editado.
// Año calendario real actual: arranca en el mes real actual (nunca retro-crea meses pasados).
// Años futuros (>= año real actual): arrancan en enero (todos sus meses son futuros).
// Años pasados: no crea nada. Un solo saveState() al final si se cambió algo, nunca uno por mes.
function ensureBudgetYear(year) {
  if (!S.budgets) S.budgets = {};
  const today = getActiveDate();
  const curMk = today.slice(0, 7);
  const realCurYear = +today.slice(0, 4);
  let changed = _rollBudgets(curMk);
  if (year >= realCurYear) {
    const startMonth = (year === realCurYear) ? +today.slice(5, 7) : 1;
    for (let m = startMonth; m <= 12; m++) {
      if (ensureBudgetMonth(`${year}-${String(m).padStart(2,'0')}`)) changed = true;
    }
  }
  if (_syncSeasonalLines(curMk)) changed = true;
  if (changed) saveState();
  return changed;
}

function getBudgetMonths() {
  const year = budgetActiveYear || new Date().getFullYear();
  const months = [];
  for (let m = 1; m <= 12; m++) months.push(`${year}-${String(m).padStart(2,'0')}`);
  return months.reverse();
}

function setBudgetMonth(m) { budgetActiveMonth = m; renderBudget(); }

function setBudgetYear(y) {
  const year = +y;
  if (year === budgetActiveYear) return;
  budgetActiveYear = year;
  budgetActiveMonth = null;
  ensureBudgetYear(year);
  renderBudget();
}

// Controles de vista del presupuesto (no se persisten: son de lectura del mes).
let budgetSort = 'manual';   // 'manual' | 'amount' (mayor a menor)
let budgetCatFilter = '';    // '' = todas
// Subpestañas de Presupuestos (en memoria): arriba quedan siempre mes, total y avisos; abajo, una parte por vez.
let _budgetSub = 'resumen';
const _BUD_SUBS = [['resumen', 'Resumen', '#22C55E'], ['fijos', 'Fijos', '#FBBF24'], ['reservados', 'Reservados', '#3DE8FF'], ['estacionales', 'Estacionales', '#8C7BFF']];
function setBudgetSub(v) {
  _budgetSub = v; renderBudget();
  const b = document.querySelector('#budgetSubs .on'); if (b) b.focus({ preventScroll: true });
}
function setBudgetSort(v) { budgetSort = v; renderBudget(); }
function setBudgetCatFilter(v) { budgetCatFilter = v; renderBudget(); }

// ── Mínimo fijo (maqueta aprobada T4, variante A «anillo + lista») ──
// Anillo LED holográfico con lo que el fijo se lleva del presupuesto + lista en dos grupos (gastos fijos / fondos) con riel de luz.
// Solo presentación: los números salen de _budgetItemTotal / _pfBudgetTotal / pfDailyEarned (sin cálculo nuevo). Estilos: finanzas-vara.css, prefijo vx-.
// Motor de dibujo propio (independiente del de Acumulado, que se limpia solo cuando se pinta el Historial): un rAF a ~30 fps, quieto con prefers-reduced-motion, pestaña oculta o fuera de pantalla.
let _vxCv = [], _vxRaf = 0, _vxLast = 0, _vxObs = [], _vxSig = '';
const _VX_AMB = '#F5A623';
const _VX_HC = '<i class="vx-hc tl" aria-hidden="true"></i><i class="vx-hc tr" aria-hidden="true"></i><i class="vx-hc bl" aria-hidden="true"></i><i class="vx-hc br" aria-hidden="true"></i>';
const _vxPlural = (k, a, c) => `${k} ${k === 1 ? a : c}`;
const _vxPct = (a, b) => b > 0 ? Math.round(a / b * 100) : 0;
// El color de una categoría va a un atributo style: solo pasan los formatos de color conocidos.
function _vxCol(c) { c = String(c || ''); return /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+(?:\s*[,/]\s*[\d.%]+)?\s*\))$/i.test(c) ? c : 'rgba(139,165,192,.85)'; }
function _vxLimpiar() { cancelAnimationFrame(_vxRaf); _vxRaf = 0; _vxObs.forEach(o => o.disconnect()); _vxObs = []; _vxCv = []; }
function _vxFrame(now) {
  _vxRaf = 0; const run = _vxCv.filter(o => o.vis && o.cv.isConnected);
  if (_vaRM() || document.hidden || !run.length) return;
  const dt = (now - _vxLast) / 1000; if (dt < .03) { _vxRaf = requestAnimationFrame(_vxFrame); return; }
  _vxLast = now; run.forEach(o => { if (o.x) { o.t += Math.min(.05, dt); o.draw(o.t); } }); _vxRaf = requestAnimationFrame(_vxFrame);
}
function _vxKick() { if (!_vxRaf && !_vaRM() && _vxCv.length) { _vxLast = performance.now(); _vxRaf = requestAnimationFrame(_vxFrame); } }
document.addEventListener('visibilitychange', _vxKick);
function _vxReg(o, quieto) {
  o.t = _vaRM() ? 99 : quieto ? 4 : 0; o.vis = true; _vxCv.push(o); if (_vaSize(o)) o.draw(o.t);
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { o.vis = es[es.length - 1].isIntersecting; _vxKick(); }); io.observe(o.cv); _vxObs.push(io); }
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (o.cv.clientWidth !== o.W && _vaSize(o)) o.draw(o.t); }); ro.observe(o.cv); _vxObs.push(ro); }
}
// Anillo LED: un bloque de celdas por ítem (cada uno su color), lo que no se lleva el fijo queda en contorno, anillos que giran, encendido con parpadeo y aberración de color.
// cats = [{ n, c:[r,g,b], real }] de mayor a menor; ratio = mínimo fijo / presupuesto total.
function _vxAnillo(cv, cats, ratio, tipF) {
  const wrap = cv.parentElement, tip = wrap.querySelector('.vx-tip');
  const TOT = cats.reduce((s, c) => s + c.real, 0) || 1, NC = 60, TAU = Math.PI * 2, S0 = -Math.PI / 2;
  const lit = cats.length && ratio > 0 ? Math.max(1, Math.round(Math.min(1, ratio) * NC)) : 0, owner = []; let acc = 0, k = 0; const ends = cats.map(c => (acc += c.real) / TOT);
  for (let i = 0; i < lit; i++) { const f = (i + .5) / lit; while (k < cats.length - 1 && ends[k] < f) k++; owner[i] = k; }
  const o = { cv, h: w => w, hv: -1, lit };   // lit: cuántas celdas quedan encendidas (los tests lo leen)
  o.draw = t => {
    const c = o.x, W = o.W, cx = W / 2, cy = W / 2, RO = W * .44, rm = _vaRM(); c.clearRect(0, 0, W, W);
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, RO * 1.25); g.addColorStop(0, 'rgba(0,158,106,.16)'); g.addColorStop(1, 'rgba(0,158,106,0)'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, RO * 1.25, 0, TAU); c.fill();
    const ra = rm ? 1 : _vaFlick(t - .15, 3);
    c.save(); c.translate(cx, cy); c.globalAlpha = ra; c.lineWidth = 1.4;
    c.rotate(t * .4); c.setLineDash([RO * .2, RO * .065]); c.strokeStyle = 'rgba(61,232,255,.65)'; c.beginPath(); c.arc(0, 0, RO * 1.07, 0, TAU); c.stroke();
    c.rotate(-t * .95); c.lineWidth = 1; c.setLineDash([RO * .73, RO * .25, RO * .08, RO * .25]); c.strokeStyle = 'rgba(43,214,154,.6)'; c.beginPath(); c.arc(0, 0, RO * 1.12, 0, TAU); c.stroke();
    c.rotate(t * .25); c.setLineDash([3, 6]); c.strokeStyle = 'rgba(124,255,178,.45)'; c.beginPath(); c.arc(0, 0, RO * .6, 0, TAU); c.stroke();
    c.restore(); c.setLineDash([]);
    c.save(); c.globalAlpha = ra * .5; c.strokeStyle = 'rgba(139,165,192,.8)'; c.lineWidth = 1;
    for (let i = 0; i < 40; i++) { const a = S0 + i / 40 * TAU, r1 = RO * .66, r0 = r1 - (i % 10 === 0 ? 6 : i % 5 === 0 ? 4 : 2); c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.stroke(); }
    c.restore();
    const step = TAU / NC, gap = .012, rI = RO * .72, rO = RO, th = rO - rI;
    const cells = (dx, mode) => { for (let i = 0; i < NC; i++) {
      const on = i < lit, ci = owner[i], col = on ? cats[ci].c : null, f = rm ? 1 : _vaFlick(t - .35 - i * (1.3 / NC), i); if (f <= 0) continue;
      const a0 = S0 + i * step + gap, a1 = S0 + (i + 1) * step - gap, chase = rm ? 1 : .78 + .22 * Math.sin(t * 3 - i * .6);
      const hl = o.hv < 0 ? 1 : on && ci === o.hv ? 1.15 : .35;
      for (let row = 0; row < 2; row++) { const ro = row ? rO - th * .63 : rO, ri = row ? rI : rO - th * .57;
        c.beginPath(); c.arc(cx + dx, cy, ro, a0, a1); c.arc(cx + dx, cy, ri, a1, a0, true); c.closePath();
        if (!on) { if (mode === 0) { c.fillStyle = `rgba(43,214,154,${row ? .05 : .08})`; c.fill(); c.strokeStyle = `rgba(43,214,154,${row ? .2 : .32})`; c.lineWidth = .8; c.stroke(); } continue; }
        const al = f * chase * hl * (row ? .55 : 1);
        c.fillStyle = mode === 0 ? _vaA(col, al) : mode === 1 ? `rgba(255,40,90,${al * .35})` : `rgba(40,90,255,${al * .35})`; c.fill(); } } };
    const ab = rm ? 0 : 1.2 + 1.2 * Math.pow(Math.sin(t * 1.3), 2) + (t < 1.8 ? 5 * (1.8 - t) / 1.8 : 0);
    c.globalCompositeOperation = 'lighter';
    cats.forEach((ct, ci) => { const idx = owner.map((v, i) => v === ci ? i : -1).filter(i => i >= 0); if (!idx.length) return; const a0 = S0 + idx[0] * step, a1 = S0 + (idx[idx.length - 1] + 1) * step;
      c.save(); c.strokeStyle = _vaA(ct.c, 1); c.beginPath(); c.arc(cx, cy, (rI + rO) / 2, a0 + .02, a1 - .02); [[1.5, .045], [1.1, .065], [.7, .09]].forEach(([w, a]) => { c.globalAlpha = a * (rm ? 1 : _vaFlick(t - .9, ci)); c.lineWidth = th * w; c.stroke(); }); c.restore(); });
    if (ab) { cells(-ab, 1); cells(ab, 2); }
    c.globalCompositeOperation = 'source-over'; cells(0, 0);
  };
  cv.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left - o.W / 2, y = e.clientY - b.top - o.W / 2, d = Math.hypot(x, y) / (o.W * .44);
    let a = Math.atan2(y, x) + Math.PI / 2; a = (a + TAU) % TAU; const i = Math.floor(a / TAU * NC);
    o.hv = d > .66 && d < 1.12 && i < lit ? owner[i] : -1;
    if (o.hv >= 0) { tip.innerHTML = tipF(cats[o.hv], TOT); tip.style.display = 'block'; tip.style.left = (e.clientX - b.left) + 'px'; tip.style.top = (e.clientY - b.top - 10) + 'px'; } else tip.style.display = 'none';
    if (_vaRM()) o.draw(o.t); });
  cv.addEventListener('pointerleave', () => { o.hv = -1; tip.style.display = 'none'; if (_vaRM()) o.draw(o.t); });
  return o;
}
// Un fondo del mes como fila del mínimo fijo: monto del presupuesto (el mismo de siempre), lo ganado y su línea de condición.
function _vxFondo(f, mk) {
  const v = _pfFundBudgetAmount(f, mk), c = f.condition, hoyMk = getActiveDate().slice(0, 7), fut = mk > hoyMk;
  let g = 0, p = 0, ln = '', gan = '';
  const rotulo = txt => `<span class="vx-gan"><span>${txt}</span></span>`;
  if (c && c.type === 'diario') {
    const hb = _pfFindHabit(c);
    if (!hb) { ln = '<span>hábito eliminado</span>'; gan = rotulo('sin el hábito el fondo no suma'); }
    else {
      g = fut ? 0 : pfDailyEarned(f, mk, true).earned; p = v > 0 ? Math.min(1, g / v) : 0;
      ln = `<span>hábito <b>${escHtml((hb.emoji || '📅') + ' ' + hb.name)}</b></span><i class="vx-sep"></i><span>${escHtml(fmtMoney(+c.perDay || 0, 'ARS'))} por día + rachas</span>`;
      gan = `<span class="vx-gan">${_varaLed(p, 12, '#FFC46B', 'thin tint')}<span><b>${escHtml(fmtMoney(g, 'ARS'))}</b> ganados de ${escHtml(fmtMoney(v, 'ARS'))}</span></span>`;
    }
  } else {
    ln = `<span>${escHtml(pfConditionLabel(f))}</span><i class="vx-sep"></i><span>por mes</span>`;
    if (c && !pfConditionBroken(f)) {
      if (!_pfAppliesToMonth(f, mk)) gan = rotulo('no aplica este mes');
      else {
        const r = pfEvalMonth(f, mk, true);
        if (c.type === 'habito') { p = r.pct == null ? 0 : Math.max(0, Math.min(1, r.pct / 100)); gan = `<span class="vx-gan">${_varaLed(p, 12, '#FFC46B', 'thin tint')}<span>${r.pct == null ? 'todavía sin días para evaluar' : `<b>${Math.round(r.pct)} %</b> cumplido · meta ${Math.round(+c.threshold || 0)} %`}</span></span>`; }
        else { p = r.met ? 1 : 0; gan = `<span class="vx-gan">${_varaLed(p, 12, '#FFC46B', 'thin tint')}<span>${r.met ? 'objetivo cumplido' : 'objetivo pendiente'}</span></span>`; }
      }
    }
  }
  return { f, v, g, p, ln, gan, emo: escHtml(f.emoji || '🪙'), nm: escHtml(f.name) };
}
function _vxFila(x, k, T) {
  if (x.f) {
    const w = (T > 0 ? x.v / T * 100 : 0).toFixed(1);
    return `<div class="vx-r fon${x.v ? '' : ' zero'}" style="--ac:${_VX_AMB};--k:${k};--w:${w}%" data-fund-id="${escHtml(x.f.id)}">
      <span class="vx-fr" aria-hidden="true">${_vfRing(x.p)}<span class="vx-fc">${x.emo}</span></span>
      <div class="vx-mn"><div class="vx-nm">${x.nm}</div><div class="vx-ln">${x.ln}</div>${x.gan ? `<div class="vx-l3">${x.gan}</div>` : ''}</div>
      ${_vxMonto(x.v, T)}
      <span class="vx-acts"><button type="button" class="btn btn-ghost btn-sm" onclick="openFundDetail('${escHtml(x.f.id)}')">Detalle</button></span>
      <span class="vx-rail" aria-hidden="true"><i></i></span></div>`;
  }
  const it = x.it, id = escHtml(it.id);
  const formula = x.v === 0 && !(+it.v1 || +it.v2 || +it.v3) ? '<span>sin monto este mes</span>'
    : `<span class="vx-fml">${_vxN(it.v1)}<em>×</em>${_vxN(it.v2)}<em>×</em>${_vxN(it.v3)}${it.unit ? ' ' + escHtml(it.unit) : ''}</span>`;
  return _vxRenglon({ k, T, v: x.v, cat: it.category, nm: it.name, det: formula, data: `data-fixed-id="${id}"`,
    acts: [['Editar ' + it.name, `openBudgetFixed('${id}')`], ['Borrar ' + it.name, `deleteBudgetFixed('${id}')`]] });
}
const _vxMonto = (v, T) => `<div class="vx-mv"><b class="mono">${escHtml(fmtMoney(v, 'ARS'))}</b><small>${v > 0 ? _vxPct(v, T) + ' % del total' : '—'}</small></div>`;
// La fila de todas las listas del presupuesto (gastos fijos, reservados y estacionales): ícono con luz, categoría, monto con su % de T y riel.
// det: html ya escapado · acts: [[rótulo de editar, onclick], [rótulo de borrar, onclick]]
function _vxRenglon({ k, T, v, cat, nm, det, data, acts, cls }) {
  const ci = getCatInfo(cat, 'expense'), b = ([rot, fn], svg) => `<button type="button" class="icon-btn" aria-label="${escHtml(rot)}" onclick="${fn}">${svg}</button>`;
  return `<div class="vx-r${cls ? ' ' + cls : ''}${v ? '' : ' zero'}" style="--ac:${escHtml(_vxCol(_varaCatColor(cat)))};--k:${k};--w:${(T > 0 ? v / T * 100 : 0).toFixed(1)}%" ${data}>
    <span class="vx-gl" aria-hidden="true">${escHtml(ci.icon)}</span>
    <div class="vx-mn"><div class="vx-nm sub-name">${escHtml(nm)}</div><div class="vx-ln"><span class="vx-cd"><i></i>${escHtml(ci.label) || '—'}</span>${det ? '<i class="vx-sep"></i>' + det : ''}</div></div>
    ${_vxMonto(v, T)}
    <span class="vx-acts">${b(acts[0], _EDIT_SVG)}${b(acts[1], _DEL_SVG)}</span>
    <span class="vx-rail" aria-hidden="true"><i></i></span></div>`;
}
// Bloque de una lista del presupuesto: panel con esquinas y barrido (título, botón, total, cantidad y su barra) + las filas.
function _vxLista({ id, ac, titulo, btn, total, cant, nota, barra, filas, vacio }) {
  return `<section class="vx vx-lista" id="${id}" style="--ac:${ac}" aria-label="${escHtml(titulo)}"><div class="vx-h">${_VX_HC}<i class="vx-scan" aria-hidden="true"></i><div class="vx-s">
      <div class="budget-block-hdr"><i class="vx-dot" aria-hidden="true"></i><span>${escHtml(titulo)}</span>${btn}</div>
      <div class="vx-tl"><div class="vx-big" data-vf-n="${Math.round(total)}" data-vf-key="${id}">${escHtml(fmtMoney(total, 'ARS'))}</div><div class="vx-lbl">${cant} · ${nota}</div></div>
      ${barra}</div></div>
    ${filas || `<p class="empty-state">${vacio}</p>`}</section>`;
}
// Devuelve { html, ring }. Los totales y el anillo son los del mes completo; el filtro y el orden solo cambian qué filas se listan.
function _vxFijo(mk, b, fixedView, totalFijo, otros) {
  const funds = _pfFundsOfMonth(mk).map(f => _vxFondo(f, mk)), items = b.fixed.map(it => ({ it, v: _budgetItemTotal(it), col: _vxCol(_varaCatColor(it.category)) }));
  const Tf = _pfBudgetTotal(mk), Tc = totalFijo - Tf, budget = totalFijo + otros, n = items.length + funds.length;
  const pctB = _vxPct(totalFijo, budget), E = n === 0;
  const cats = items.concat(funds).filter(x => x.v > 0).sort((a, c) => c.v - a.v).map(x => x.f ? { n: x.f.name, c: _vaRgb(_VX_AMB), real: x.v } : { n: x.it.name, c: _vaRgb(x.col), real: x.v });
  const ring = { cats, ratio: budget > 0 ? totalFijo / budget : 0 };
  const cnt = (key, val) => `data-vf-n="${Math.round(val)}" data-vf-key="${key}"`;
  const cv = `<div class="vx-ring"><canvas id="vxCv" role="img" aria-label="${E ? 'Mínimo fijo vacío' : `El mínimo fijo es el ${pctB} % del presupuesto`}"></canvas>
    <div class="vx-ctr"><b>${E ? '0' : `<span ${cnt('vx-pct', pctB)}>${pctB}</span>`}<small>%</small></b><span>del presupuesto</span></div><div class="vx-tip"></div></div>`;
  const btn = `<button type="button" class="vx-btn" onclick="openBudgetFixed()">+ Ítem fijo</button>`;
  if (E) {
    return { ring, html: `<section class="vx vx-vacio" id="vxFijo" aria-label="Mínimo fijo"><div class="vx-h">${_VX_HC}<i class="vx-scan" aria-hidden="true"></i>${cv}
      <div class="vx-s"><div class="vx-hd"><h4>Mínimo fijo</h4>${btn}</div><div class="vx-big">$0</div>
      <div class="vx-lbl">Lo que pagás sí o sí cada mes. Todavía no cargaste ninguno.</div>
      <div class="vx-ej"><span class="vx-cd" style="--ac:#8C7BFF"><i></i>Alquiler <span class="vx-fml">1<em>×</em>$ por mes</span></span><span class="vx-cd" style="--ac:#3DE8FF"><i></i>Súper <span class="vx-fml">4 semanas<em>×</em>$ por semana</span></span><span class="vx-cd" style="--ac:${_VX_AMB}"><i></i>Fondo <span class="vx-fml">se llena con un hábito</span></span></div>
      <button type="button" class="vx-btn vx-btn-p" onclick="openBudgetFixed()">+ Primer ítem fijo</button></div></div></section>` };
  }
  const hero = `<div class="vx-h">${_VX_HC}<i class="vx-scan" aria-hidden="true"></i>${cv}
    <div class="vx-s"><div class="vx-hd"><h4>Mínimo fijo</h4>${btn}</div>
      <div class="vx-big" ${cnt('vx-big', totalFijo)}>${escHtml(fmtMoney(totalFijo, 'ARS'))}</div>
      <div class="vx-lbl">${_vxPlural(n, 'ítem', 'ítems')} · quedan <b>${escHtml(fmtMoney(otros, 'ARS'))}</b> del presupuesto para el resto del mes</div>
      <div class="vx-kv">
        <div style="--ac:#2BD69A;--k:0"><span>Gastos fijos · ${items.length}</span><b ${cnt('vx-tc', Tc)}>${escHtml(fmtMoney(Tc, 'ARS'))}</b>${_varaLed(totalFijo > 0 ? Tc / totalFijo : 0, 18, '#2BD69A', 'thin')}<small>${_vxPct(Tc, totalFijo)} % del mínimo fijo</small></div>
        <div style="--ac:${_VX_AMB};--k:1"><span>Fondos · ${funds.length}</span><b class="wr" ${cnt('vx-tf', Tf)}>${escHtml(fmtMoney(Tf, 'ARS'))}</b>${_varaLed(totalFijo > 0 ? Tf / totalFijo : 0, 18, _VX_AMB, 'thin')}<small>se llenan con hábitos</small></div>
      </div></div></div>`;
  const grp = (t, s, tot, ac) => `<div class="vx-g" style="--ac:${ac}"><i class="vx-dot"></i>${t}<small>${s}</small><span class="vx-gln"></span><b>${escHtml(fmtMoney(tot, 'ARS'))}</b></div>`;
  let k = 0, listado = '';
  if (items.length) {
    const vista = fixedView.map(it => items.find(x => x.it === it)).filter(Boolean);
    listado += grp('Gastos fijos', budgetCatFilter ? `${vista.length} de ${items.length} ítems` : _vxPlural(items.length, 'ítem', 'ítems'), Tc, '#2BD69A')
      + (vista.length ? vista.map(x => _vxFila(x, k++, totalFijo)).join('') : '<p class="empty-state">Sin ítems fijos en esta categoría</p>');
  }
  if (funds.length && !budgetCatFilter) {   // los fondos no tienen categoría: se ocultan si hay un filtro de categoría activo
    const fv = budgetSort === 'amount' ? [...funds].sort((a, c) => c.v - a.v) : funds;
    listado += grp('Fondos', 'se llenan cuando cumplís el hábito', Tf, _VX_AMB) + fv.map(x => _vxFila(x, k++, totalFijo)).join('');
  } else if (!items.length && budgetCatFilter) listado += '<p class="empty-state">Sin ítems fijos en esta categoría</p>';
  return { ring, html: `<section class="vx" id="vxFijo" aria-label="Mínimo fijo">${hero}${listado}</section>` };
}
function _vxMontar(host, ring) {
  _vxLimpiar();
  const root = host.querySelector('#vxFijo'), cv = root && root.querySelector('#vxCv'); if (!cv) return;
  // Repintado sin cambios (filtro, orden): el anillo no vuelve a encenderse desde cero. Solo cuenta si ya estaba a la vista.
  const sig = JSON.stringify([ring.cats.map(c => [c.n, c.c, Math.round(c.real * 100)]), Math.round(ring.ratio * 1000)]), visible = cv.clientWidth >= 20, quieto = visible && sig === _vxSig;
  if (visible) _vxSig = sig;
  host.querySelectorAll('.vx').forEach(el => el.classList.toggle('vx-still', quieto));
  _vxReg(_vxAnillo(cv, ring.cats.map(c => ({ ...c })), ring.ratio, (ct, T) => `<b>${escHtml(ct.n)}</b><br>${escHtml(fmtMoney(ct.real, 'ARS'))} · ${_vxPct(ct.real, T)} % del mínimo fijo`), quieto);
  _vfCount(host);
}

function renderBudget() {
  const body = document.getElementById('budgetBody');
  if (!body) return;
  if (!S.budgets) S.budgets = {};
  const realCurYear = +getActiveDate().slice(0, 4);
  if (!budgetActiveYear) budgetActiveYear = realCurYear;
  // La precreación en cascada corre en setBudgetYear() (cambio explícito de año) y en el init de
  // app.js. Acá solo se rehace lo que ya llegó (por si la app quedó abierta pasando el día 1).
  rollBudgets();

  const months = getBudgetMonths();
  if (!budgetActiveMonth || !months.includes(budgetActiveMonth)) {
    const curMk = _curMonthKey();
    budgetActiveMonth = (budgetActiveYear === realCurYear && months.includes(curMk)) ? curMk : `${budgetActiveYear}-01`;
  }
  const b = S.budgets[budgetActiveMonth] || _emptyBudget();

  // Selector de año: año actual + siguiente + cualquier año con datos ya guardados en S.budgets
  const yearSel = document.getElementById('budgetYearSel');
  if (yearSel) {
    const nextY = _nextYear(realCurYear);
    const savedYears = Object.keys(S.budgets).map(k => +k.split('-')[0]);
    const years = Array.from(new Set([...savedYears, realCurYear, nextY])).sort((a, b) => a - b);
    yearSel.innerHTML = years.map(y =>
      `<option value="${y}" ${y === budgetActiveYear ? 'selected' : ''}>${y}</option>`
    ).join('');
  }

  // Selector de mes
  const sel = document.getElementById('budgetMonthSel');
  if (sel) {
    sel.innerHTML = months.map(m => {
      const [y, mo] = m.split('-');
      return `<option value="${m}" ${m === budgetActiveMonth ? 'selected' : ''}>${CAL_MONTHS[+mo-1]} ${y}</option>`;
    }).join('');
  }
  const [my, mmo] = budgetActiveMonth.split('-');
  const monthLabel = `${CAL_MONTHS[+mmo-1]} ${my}`;

  // Vista: el filtro y el orden afectan SOLO qué filas se listan.
  // Los totales siguen siendo los del mes completo (si no, "Presupuesto total" mentiría).
  const _viewRows = (items, amountOf) => {
    let out = budgetCatFilter ? items.filter(it => (it.category || '') === budgetCatFilter) : [...items];
    if (budgetSort === 'amount') out.sort((a, b2) => amountOf(b2) - amountOf(a));
    return out;
  };

  // Ítems fijos (incluye los fondos de compra: su monto mensual es gasto fijo del presupuesto)
  let totalFijo = _pfBudgetTotal(budgetActiveMonth);
  b.fixed.forEach(it => { totalFijo += _budgetItemTotal(it); });
  const fixedView = _viewRows(b.fixed, _budgetItemTotal);

  // Gastos reservados
  let totalRes = 0;
  b.reserved.forEach(it => { totalRes += (+it.amount || 0); });
  const resView = _viewRows(b.reserved, it => (+it.amount || 0));
  const resRows = resView.map((it, k) => {
    const id = escHtml(it.id), v = +it.amount || 0;
    return _vxRenglon({ k, T: totalRes, v, cat: it.category, nm: it.name, cls: 'sub-row', det: v ? '' : '<span>sin monto este mes</span>', data: `data-reserved-id="${id}"`,
      acts: [['Editar ' + it.name, `openBudgetReserved('${id}')`], ['Borrar ' + it.name, `deleteBudgetReserved('${id}')`]] });
  }).join('');

  // Gastos estacionales cargados en este mes (línea propia por estacional, monto editable por mes)
  const seasLines = b.seasonal || [];
  let totalSeas = 0;
  seasLines.forEach(it => { totalSeas += (+it.amount || 0); });
  const seasView = _viewRows(seasLines, it => (+it.amount || 0));
  const seasRows = seasView.map((it, k) => {
    const id = escHtml(it.id), v = +it.amount || 0;
    const det = [it.adjusted ? 'Ajustado para este mes' : v ? 'Monto del estacional' : '', v ? '' : 'sin monto este mes'].filter(Boolean).map(t => `<span>${t}</span>`).join('<i class="vx-sep"></i>');
    return _vxRenglon({ k, T: totalSeas, v, cat: it.category, nm: it.name, det, data: `data-seasonal-line="${id}"`,
      acts: [['Cambiar el monto de este mes', `openSeasonalLine('${id}')`], ['Quitar de este mes', `deleteSeasonalLine('${id}')`]] });
  }).join('');
  const totalMes = totalFijo + totalRes + totalSeas;
  // Encabezado de una lista del mes: cuántos ítems, qué parte del presupuesto es y su barra
  const listaMes = (o, vista, items) => _vxLista({ ...o, cant: budgetCatFilter ? `${vista.length} de ${items.length} ítems` : _vxPlural(items.length, 'ítem', 'ítems'),
    nota: `${_vxPct(o.total, totalMes)} % del presupuesto`, barra: _varaLed(totalMes > 0 ? o.total / totalMes : 0, 36, o.ac, 'thin') });
  const resBlock = listaMes({ id: 'vxReservados', ac: '#3DE8FF', titulo: 'Gastos reservados', total: totalRes, filas: resRows,
    btn: '<button type="button" class="vx-btn" onclick="openBudgetReserved()">+ Reservado</button>', vacio: budgetCatFilter ? 'Sin reservados en esta categoría' : 'Sin gastos reservados' }, resView, b.reserved);
  const seasBlock = seasLines.length ? listaMes({ id: 'vxEstMes', ac: '#8C7BFF', titulo: `Estacionales de ${monthLabel}`, total: totalSeas, filas: seasRows, btn: '', vacio: 'Sin estacionales en esta categoría' }, seasView, seasLines) : '';

  // Lista base de estacionales (se repiten cada año en su mes)
  const seasBase = [...(S.seasonals || [])].sort((a2, c2) => (a2.month - c2.month) || String(a2.name).localeCompare(String(c2.name)));
  const totalAnio = seasBase.reduce((t, x) => t + (+x.amount || 0), 0);
  const seasBaseRows = seasBase.map((x, k) => {
    const id = escHtml(x.id), v = +x.amount || 0;
    return _vxRenglon({ k, T: totalAnio, v, cat: x.category, nm: x.name, data: `data-seasonal="${id}"`,
      det: `<span>${escHtml(CAL_MONTHS[(+x.month || 1) - 1])}</span>${v ? '' : '<i class="vx-sep"></i><span>sin monto</span>'}`,
      acts: [['Editar estacional', `openSeasonal('${id}')`], ['Eliminar estacional', `deleteSeasonal('${id}')`]] });
  }).join('');
  // Tira del año: se encienden los meses que tienen algún estacional con monto
  const conGasto = new Set(seasBase.filter(x => +x.amount > 0).map(x => +x.month || 1));
  const tiraAnio = `<div class="vt-led vx-anio" style="--lc:#8C7BFF" role="img" aria-label="Meses con gastos: ${CAL_MONTHS.filter((_, i) => conGasto.has(i + 1)).join(', ') || 'ninguno'}">${CAL_MONTHS.map((m, i) => `<i${conGasto.has(i + 1) ? ' class="on"' : ''} style="--i:${i * 3}"><em>${m.slice(0, 3).toLowerCase()}</em></i>`).join('')}</div>`;
  const seasBaseBlock = _vxLista({ id: 'vxEstacionales', ac: '#8C7BFF', titulo: 'Gastos estacionales', total: totalAnio, filas: seasBaseRows, barra: tiraAnio, cant: _vxPlural(seasBase.length, 'ítem', 'ítems'), nota: 'en todo el año',
    btn: '<button type="button" class="vx-btn" onclick="openSeasonal()">+ Estacional</button>', vacio: 'Todavía no cargaste ninguno. Ej.: regalo de Navidad, Día de la Madre, un cumpleaños.' });

  // Aviso: un mes futuro armado por la app es un borrador, no el presupuesto final
  const curMkNow = getActiveDate().slice(0, 7);
  const provNote = (_budgetAutoOf(b) && budgetActiveMonth > curMkNow)
    ? (() => { const [py, pm] = _calPrevMonthKey(budgetActiveMonth).split('-'); return `<p class="budget-prov">Borrador: el día 1 de ${monthLabel} se arma de nuevo con cómo quede ${CAL_MONTHS[+pm - 1]} ${py}. Si cambiás algo acá, queda como lo dejes.</p>`; })()
    : '';

  // Aviso (uno solo, nunca automático): meses que ya existían sin que los haya armado el código nuevo y cuyos
  // límites difieren del mes anterior. Más, si se acaba de rehacer alguno, el botón para deshacerlo.
  const _mLbl = mk => { const [y, mo] = mk.split('-'); return `${CAL_MONTHS[+mo - 1]} ${y}`; };
  const _sumTxt = s => `${s.n} ${s.n === 1 ? 'ítem' : 'ítems'} · ${fmtMoney(s.total, 'ARS')}`;
  const pendMks = _budgetPendingMonths(curMkNow);
  const pendOn = pendMks.filter(mk => mk > curMkNow && !_budgetPendOff.includes(mk));   // marcados de entrada: los futuros
  const undoMks = _budgetUndoValid().map(u => u.mk);
  let noticeBox = '';
  if (pendMks.length || undoMks.length) {
    const doneHtml = undoMks.length
      ? `<div class="budget-notice-done"><span>Se rehizo ${undoMks.map(_mLbl).join(', ')} con cómo quedó el mes anterior.</span>
           <button class="btn btn-ghost btn-sm" onclick="budgetUndoRedo()">Deshacer</button></div>` : '';
    let pendHtml = '';
    if (pendMks.length) {
      const one = pendMks.length === 1;
      const rows = pendMks.map(mk => {
        const pk = _prevBudgetKey(mk);
        const prevTxt = pendMks.includes(pk) ? `se arma desde cómo quede ${_mLbl(pk)}` : `${_mLbl(pk)} quedó con ${_sumTxt(_limitsSummary(S.budgets[pk]))}`;
        return `<label class="budget-notice-row">
          <input type="checkbox" data-pend="${mk}" ${pendOn.includes(mk) ? 'checked' : ''} onchange="budgetPendingSync()">
          <span><b>${_mLbl(mk)}</b> hoy tiene ${_sumTxt(_limitsSummary(S.budgets[mk]))}; ${prevTxt}.</span>
        </label>`;
      }).join('');
      pendHtml = `<div id="budgetPending">
        <p class="budget-notice-t">${one
          ? `${_mLbl(pendMks[0])} ya tenía un presupuesto armado antes, con límites de otros meses. ¿Querés rehacerlo con cómo quedó ${_mLbl(_prevBudgetKey(pendMks[0]))}?`
          : 'Estos meses ya tenían un presupuesto armado antes, con límites de otros meses. ¿Querés rehacerlos con cómo quedó el mes anterior? Se rehacen en orden.'}</p>
        ${rows}
        <div class="budget-notice-btns">
          <button class="btn btn-primary btn-sm" id="budgetPendingRedo" onclick="budgetPendingResolve('redo')" ${pendOn.length ? '' : 'disabled'}>Rehacer los marcados</button>
          <button class="btn btn-ghost btn-sm" onclick="budgetPendingResolve('keep')">Dejar los demás como están</button>
        </div>
        <p class="budget-notice-n">"Dejar los demás como están" cierra la lista: los meses sin marcar ya no se vuelven a preguntar. Lo rehecho se puede deshacer mientras no edites ese mes ni recargues la app.</p>
      </div>`;
    }
    noticeBox = `<div class="budget-notice" role="region" aria-label="Aviso de presupuesto">${doneHtml}${pendHtml}</div>`;
  }

  // Comparación plan vs real (solo ARS, mes activo)
  const realByCat = {};
  S.transactions.forEach(t => {
    if (t.type === 'expense' && t.currency === 'ARS' && t.date && t.date.slice(0,7) === budgetActiveMonth) {
      const c = t.category || 'other';
      realByCat[c] = (realByCat[c] || 0) + (+t.amount || 0);
    }
  });
  _reintRestar(realByCat, budgetActiveMonth);   // el reintegro resta del gasto de su categoría (reintegros.js)
  // Mes futuro: lo ya comprometido por categoría suma como usado (reparto-gastos.js)
  const comprom = typeof comprometidoDelMes === 'function' ? comprometidoDelMes(budgetActiveMonth) : null;
  if (comprom) Object.keys(comprom.porCategoria).forEach(c => { realByCat[c] = Math.round(((realByCat[c] || 0) + comprom.porCategoria[c]) * 100) / 100; });
  const budByCat = {};
  b.fixed.forEach(it => { if (it.category) budByCat[it.category] = (budByCat[it.category] || 0) + _budgetItemTotal(it); });
  b.reserved.forEach(it => { if (it.category) budByCat[it.category] = (budByCat[it.category] || 0) + (+it.amount || 0); });
  seasLines.forEach(it => { if (it.category) budByCat[it.category] = (budByCat[it.category] || 0) + (+it.amount || 0); });
  const allCats = [...new Set([...Object.keys(budByCat), ...Object.keys(realByCat)])]
    .filter(c => !budgetCatFilter || c === budgetCatFilter)
    .sort((a, c) => ((budByCat[c]||0)+(realByCat[c]||0)) - ((budByCat[a]||0)+(realByCat[a]||0)));
  const compRows = allCats.map(c => {
    const ci = getCatInfo(c, 'expense');
    const plan = budByCat[c] || 0, real = realByCat[c] || 0, saldo = plan - real;
    return `<div class="budget-cmp-row">
      <span class="budget-cmp-cat">${escHtml(ci.icon)} ${escHtml(ci.label) || escHtml(c)}</span>
      <span class="budget-cmp-num">${fmtMoney(plan, 'ARS')}</span>
      <span class="budget-cmp-num">${fmtMoney(real, 'ARS')}</span>
      <span class="budget-cmp-num ${saldo < 0 ? 'text-danger' : 'text-ok'}">${fmtMoney(saldo, 'ARS')}</span>
      <div class="budget-cmp-bar">${_varaTrack(plan, real, 28, _varaCatColor(c))}</div>
    </div>`;
  }).join('');
  const comparison = allCats.length ? `
    <div class="budget-cmp-hdr"><span>Categoría</span><span>Plan</span><span>Real</span><span>Saldo</span></div>
    ${compRows}${comprom && comprom.gasto ? `<p class="budget-prov" id="budgetComprometido">En "Real" ya están ${fmtMoney(comprom.gasto, 'ARS')} comprometidos para este mes (gastos repartidos y compras con tarjeta en cuotas).</p>` : ''}` : '<p class="empty-state">Sin datos para comparar</p>';

  // Controles de vista (orden + categoría). Las categorías ofrecidas son las que
  // realmente aparecen en este mes: un desplegable con opciones vacías no sirve.
  const usedCats = [...new Set([...b.fixed, ...b.reserved, ...seasLines].map(it => it.category).filter(Boolean))];
  const catOpts = usedCats.map(c => {
    const ci = getCatInfo(c, 'expense');
    return `<option value="${escHtml(c)}" ${c === budgetCatFilter ? 'selected' : ''}>${escHtml(ci.icon)} ${escHtml(ci.label) || escHtml(c)}</option>`;
  }).join('');
  const controls = `<div class="budget-view-controls"${_budgetSub === 'estacionales' ? ' hidden' : ''}>
    <select class="inp budget-view-sel"${_budgetSub === 'resumen' ? ' hidden' : ''} id="budgetSortSel" aria-label="Ordenar ítems del presupuesto" onchange="setBudgetSort(this.value)">
      <option value="manual" ${budgetSort === 'manual' ? 'selected' : ''}>Orden de carga</option>
      <option value="amount" ${budgetSort === 'amount' ? 'selected' : ''}>Monto: mayor a menor</option>
    </select>
    <select class="inp budget-view-sel" id="budgetCatSel" aria-label="Filtrar por categoría" onchange="setBudgetCatFilter(this.value)">
      <option value="">Todas las categorías</option>${catOpts}
    </select>
  </div>`;

  const fijo = _vxFijo(budgetActiveMonth, b, fixedView, totalFijo, totalRes + totalSeas);
  // Riel de cada subpestaña: Resumen = gastado del plan; las demás, su parte del total del mes (Estacionales, meses del año con alguno).
  const gastado = Object.values(realByCat).reduce((s, n) => s + n, 0);
  const parte = { resumen: totalMes ? gastado / totalMes : 0, fijos: totalMes ? totalFijo / totalMes : 0, reservados: totalMes ? (totalRes + totalSeas) / totalMes : 0, estacionales: conGasto.size / 12 };
  const subs = `<div class="bsub" id="budgetSubs" role="group" aria-label="Partes del presupuesto">${_BUD_SUBS.map(([k, l, c]) =>
    `<button type="button" class="bsub-b${k === _budgetSub ? ' on' : ''}" style="--ac:${c};--w:${Math.round(Math.min(1, Math.max(0, parte[k])) * 100)}%" data-sub="${k}" aria-pressed="${k === _budgetSub}" onclick="setBudgetSub('${k}')">${l}<i></i></button>`).join('')}</div>`;
  const pane = (k, html) => `<div class="bsub-pane" data-sub="${k}"${k === _budgetSub ? '' : ' hidden'}>${html}</div>`;
  const paneOv = document.getElementById('bd-pane-presupuestos'); if (paneOv) paneOv.dataset.sub = _budgetSub;   // la tendencia de 6 meses va solo con Resumen
  body.innerHTML = `
    ${noticeBox}
    <div class="budget-totals">
      <div class="budget-total-main">
        <span class="budget-total-lbl">Presupuesto total</span>
        <span class="budget-total-num">${fmtMoney(totalFijo + totalRes + totalSeas, 'ARS')}</span>
      </div>
      <div class="budget-total-sub">
        <span>Mínimo fijo: <b>${fmtMoney(totalFijo, 'ARS')}</b></span>
        <span>Reservados: <b>${fmtMoney(totalRes, 'ARS')}</b></span>
        ${seasLines.length ? `<span>Estacionales: <b>${fmtMoney(totalSeas, 'ARS')}</b></span>` : ''}
      </div>
    </div>
    ${provNote}
    ${subs}
    ${controls}
    ${pane('resumen', `<div class="budget-block-hdr"><span>Plan vs. real · ${monthLabel}</span></div>${comparison}`)}
    ${pane('fijos', fijo.html)}
    ${pane('reservados', resBlock + seasBlock)}
    ${pane('estacionales', seasBaseBlock)}`;
  _vxMontar(body, fijo.ring);
  if (typeof renderBudgetSummary === 'function') renderBudgetSummary();
}

// ── Resumen comparativo de presupuesto (vista de sección; el detalle vive en el overlay) ──
function _budgetMonthTotal(mk) {
  const b = S.budgets && S.budgets[mk]; if (!b) return _pfBudgetTotal(mk);
  let t = _pfBudgetTotal(mk);
  (b.fixed || []).forEach(it => t += _budgetItemTotal(it));
  (b.reserved || []).forEach(it => t += (+it.amount || 0));
  (b.seasonal || []).forEach(it => t += (+it.amount || 0));
  return t;
}
// Reintegros (reintegros.js): lo que hay que restar del gasto real (movimientos ya existentes) de un mes, y por categoría.
function _reintMes(mk) { return window.CMReintegros ? CMReintegros.delMes(S, mk, { soloExistentes: true }) : { total: 0, porCategoria: {} }; }
function _reintRestar(porCat, mk) {
  const r = _reintMes(mk).porCategoria;
  Object.keys(r).forEach(c => { porCat[c] = Math.round(((porCat[c] || 0) - r[c]) * 100) / 100; });
}
function _spentMonth(mk) {
  const real = Math.round(((S.transactions || []).filter(t => t.type === 'expense' && t.currency === 'ARS' && t.date && t.date.slice(0, 7) === mk)
    .reduce((s, t) => s + (+t.amount || 0), 0) - _reintMes(mk).total) * 100) / 100;   // neto de reintegros (reintegros.js)
  // Mes futuro: lo ya comprometido (repartos y tarjeta diferida) cuenta como usado; en el mes actual y los pasados ya son movimientos.
  return typeof comprometidoDelMes === 'function' ? Math.round((real + comprometidoDelMes(mk).gasto) * 100) / 100 : real;
}
// Gasto real (neto de reintegros) y plan por categoría de un mes. Lo comparten el resumen de presupuesto y la barra del monto
// del formulario «Registrar movimiento» (_txnPrintBar): así lo que la barra suma es lo mismo que el resumen va a mostrar.
function _budgetCatMonth(mk) {
  const realByCat = {}, budByCat = {};
  (S.transactions || []).forEach(t => {
    if (t.type === 'expense' && t.currency === 'ARS' && t.date && t.date.slice(0, 7) === mk) {
      const c = t.category || 'other'; realByCat[c] = (realByCat[c] || 0) + (+t.amount || 0);
    }
  });
  _reintRestar(realByCat, mk);
  const b = S.budgets && S.budgets[mk];
  if (b) {
    (b.fixed || []).forEach(it => { if (it.category) budByCat[it.category] = (budByCat[it.category] || 0) + _budgetItemTotal(it); });
    (b.reserved || []).forEach(it => { if (it.category) budByCat[it.category] = (budByCat[it.category] || 0) + (+it.amount || 0); });
    (b.seasonal || []).forEach(it => { if (it.category) budByCat[it.category] = (budByCat[it.category] || 0) + (+it.amount || 0); });
  }
  return { realByCat, budByCat };
}
// ── Vara T2 (presentación de Finanzas): helpers de los medidores. Estilos en finanzas-vara.css ──
function _varaCatColor(c) { const i = _liveCatMap()[c]; return (i && i.chartColor) || 'rgba(139,165,192,.85)'; }
// Barra de LED: p = 0..1 encendido; los apagados quedan como contorno (el plan).
function _varaLed(p, n, col, cls) {
  const on = Math.round(Math.max(0, Math.min(1, p || 0)) * n); let s = '';
  for (let i = 0; i < n; i++) s += `<i${i < on ? ' class="on"' : ''} style="--i:${i}"></i>`;
  return `<div class="vt-led${cls ? ' ' + cls : ''}" style="--lc:${col}" role="img" aria-label="${Math.round((p || 0) * 100)} %">${s}</div>`;
}
// Pista de plan contra gastado (overlay de Presupuesto): el contorno es el plan, el relleno lo gastado y lo que pasa del plan va en rojo.
function _varaTrack(plan, real, n, col) {
  let on, bc;
  if (!(plan > 0)) { on = real > 0 ? n : 0; bc = 0; }
  else { const p = Math.max(0, real) / plan, sc = Math.max(1, p); on = Math.round(p / sc * n); bc = Math.round(n / sc); }
  let s = ''; for (let i = 0; i < n; i++) s += `<i class="${i < on ? (i >= bc ? 'on ex' : 'on') : ''}" style="--i:${i}"></i>`;
  const pct = plan > 0 ? Math.round(Math.max(0, real) / plan * 100) + ' % del plan' : 'sin plan';
  return `<div class="vt-led thin vt-track" style="--lc:${col}" role="img" aria-label="${pct}">${s}</div>`;
}
// Billetera del overlay de Tarjetas: una tarjeta holográfica por tarjeta real; tocarla filtra Compras y Calendario (el mismo filtro de siempre).
function _vtjWalletHtml(cards, today) {
  if (!cards.length) return '';
  const tarjetas = cards.map((c, k) => {
    const used = cardUsed(c), avail = cardAvailable(c), pct = c.limit > 0 ? Math.round(used * 100 / c.limit) : 0;
    const ac = _VARA_ACENTOS[k % _VARA_ACENTOS.length], dc = c.closeDay ? _varaDiasA(+c.closeDay, today) : null, on = _ccCardFilter === c.id;
    const N = 30, falta = dc == null ? 0 : dc;
    return `<button type="button" class="vtj-card" style="--ac:${ac};--k:${k}" aria-pressed="${on}" aria-label="Ver solo ${escHtml(c.name)}" onclick="setCcCardFilter('${on ? '' : escHtml(c.id)}')">
      <span class="vtj-top"><b>${escHtml(c.name)}</b><svg class="vtj-chip" viewBox="0 0 30 22" aria-hidden="true"><rect x=".5" y=".5" width="29" height="21" rx="4"/><path d="M0 8h9M0 14h9M21 8h9M21 14h9M9 0v22M21 0v22"/></svg></span>
      <span class="vtj-mid"><svg class="vtj-ring" viewBox="0 0 100 100" aria-hidden="true">${_varaAnilloTarjeta(pct, falta, ac).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg><span class="vtj-pct">${pct}<small>%</small></span>
        <span class="vtj-u">Usado <b>${escHtml(_varaShort(used).replace('ARS ', '$'))}</b><br>Libre <b>${escHtml(_varaShort(avail).replace('ARS ', '$'))}</b><br>Límite <b>${escHtml(_varaShort(+c.limit || 0).replace('ARS ', '$'))}</b></span></span>
      <span class="vtj-bot">${_varaLed((N - falta) / N, N, ac, 'thin')}<small><span>${dc == null ? '' : dc === 0 ? 'Cierra hoy' : dc === 1 ? 'Cierra mañana' : 'Cierra en ' + dc + ' días'}</span><em>${c.dueDay ? 'vence el ' + escHtml(String(c.dueDay)) : ''}</em></small></span></button>`;
  }).join('');
  return `<div class="vtj-wallet" role="group" aria-label="Tarjetas">${tarjetas}</div>`;
}
// ── Anillo del Presupuesto (resumen) ──
// Motor de dibujo propio, aparte del de Actividad (_vy) y del de Mínimo fijo (_vx): limpiar uno nunca apaga a los otros. Un rAF a ~30 fps, quieto con prefers-reduced-motion, pestaña oculta o fuera de pantalla.
let _vbCv = [], _vbRaf = 0, _vbLast = 0, _vbObs = [], _vbSig = '';
function _vbLimpiar() { cancelAnimationFrame(_vbRaf); _vbRaf = 0; _vbObs.forEach(o => o.disconnect()); _vbObs = []; _vbCv = []; }
function _vbFrame(now) {
  _vbRaf = 0; const run = _vbCv.filter(o => o.vis && o.cv.isConnected);
  if (_vaRM() || document.hidden || !run.length) return;
  const dt = (now - _vbLast) / 1000; if (dt < .03) { _vbRaf = requestAnimationFrame(_vbFrame); return; }
  _vbLast = now; run.forEach(o => { if (o.x) { o.t += Math.min(.05, dt); o.draw(o.t); } }); _vbRaf = requestAnimationFrame(_vbFrame);
}
function _vbKick() { if (!_vbRaf && !_vaRM() && _vbCv.length) { _vbLast = performance.now(); _vbRaf = requestAnimationFrame(_vbFrame); } }
document.addEventListener('visibilitychange', _vbKick);
function _vbReg(o, quieto) {
  o.t = _vaRM() ? 99 : quieto ? 4 : 0; o.vis = true; _vbCv.push(o); if (_vaSize(o)) o.draw(o.t);
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { o.vis = es[es.length - 1].isIntersecting; _vbKick(); }); io.observe(o.cv); _vbObs.push(io); }
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (o.cv.clientWidth !== o.W && _vaSize(o)) o.draw(o.t); }); ro.observe(o.cv); _vbObs.push(ro); }
}
function renderBudgetSummary() {
  const body = document.getElementById('budgetSummaryBody'); if (!body) return;
  _vbLimpiar();   // el anillo se arma de nuevo más abajo (el estado vacío no lleva anillo)
  if (!S.budgets) S.budgets = {};
  const mk = _curMonthKey();
  const budget = _budgetMonthTotal(mk), spent = _spentMonth(mk);
  const ratio = budget > 0 ? spent / budget : 0;
  const over = budget > 0 && spent > budget;

  // Por categoría (plan vs real), top 6 por gasto real (tres filas de dos; variante B de la maqueta T3)
  const { realByCat, budByCat } = _budgetCatMonth(mk);
  const cats =[...new Set([...Object.keys(budByCat), ...Object.keys(realByCat)])]
    .sort((a, c) => (realByCat[c] || 0) - (realByCat[a] || 0)).slice(0, 6);

  // Marca de ritmo (J8): el mes calendario de hoy (día 1 = 1 de N; hoy cuenta como día pasado). Solo categorías con plan > 0; ritmo parejo todo el mes.
  const _hoyR = getActiveDate(), _diaR = +_hoyR.slice(8), _diasMesR = new Date(+_hoyR.slice(0, 4), +_hoyR.slice(5, 7), 0).getDate();
  const _fR = _diaR / _diasMesR;
  const catRows = cats.map(c => {
    const ci = getCatInfo(c, 'expense'); const plan = budByCat[c] || 0, real = realByCat[c] || 0;
    const w = plan > 0 ? Math.min(real / plan * 100, 100) : (real > 0 ? 100 : 0);
    const ov = plan > 0 && real > plan;
    // Opción C (03/12): en dos columnas con el % del plan; los montos quedan en el title (tocar/pasar el mouse).
    // Plan simbólico (ej. $1 = «prohibido»): pasarse más de 9,99 veces el plan da un % absurdo («6350000 %»); ahí va el exceso en plata.
    const pct = plan > 0 ? (real / plan > 9.99 ? '+' + _vaMoneda(real - plan) : Math.round(real / plan * 100) + ' %') : 'sin plan';
    // Rápido = gastó más que lo que marca el día, con 6 puntos de margen; si ya se pasó del plan manda el rojo de siempre.
    const rapido = plan > 0 && !ov && real > 0 && real / plan > _fR + 0.06;
    const marca = plan > 0 ? `<span class="bsum-ritmo" style="left:${(_fR * 100).toFixed(2)}%"></span>` : '';
    const tit = fmtMoney(real, 'ARS') + ' de ' + fmtMoney(plan, 'ARS') + (plan > 0 ? ' · a esta altura del mes el plan marca ' + fmtMoney(Math.round(plan * _fR), 'ARS') : '');
    return `<div class="bsum-cat" style="--cc:${_varaCatColor(c)}" title="${escHtml(tit)}">
      <div class="bsum-cat-top"><span class="bsum-cat-name">${escHtml(ci.icon)} ${escHtml(ci.label) || escHtml(c)}</span><span class="bsum-cat-val ${ov ? 'text-danger' : plan > 0 ? 'text-ok' : ''}">${pct}</span></div>
      <div class="bsum-cat-track"><div class="bsum-cat-bar"><div class="bsum-cat-fill${ov ? ' over' : rapido ? ' fast' : ''}" style="width:${w}%;--pw:${Math.round(w / 5) * 5}%"></div></div>${marca}</div>
      ${rapido ? '<div class="bsum-cat-rt">Vas rápido</div>' : ov ? '<div class="bsum-cat-pas">Te pasaste del plan</div>' : plan > 0 ? '<div class="bsum-cat-ok">Al ritmo</div>' : ''}
    </div>`;
  }).join('');

  // Anillo LED holográfico: el mismo de Actividad (_vxAnillo), más chico. Un tramo por categoría según su peso en el gasto; las celdas encendidas son lo gastado del plan.
  // Solo presentación: ratio/spent/budget/realByCat vienen de arriba, sin tocar el cálculo.
  const nomCat = k => { const ci = getCatInfo(k, 'expense'); return ((ci.icon ? ci.icon + ' ' : '') + (ci.label || k)).trim(); };
  const sortedR = Object.entries(realByCat).filter(([, v]) => v > 0).sort((a, c) => c[1] - a[1]);
  const itemR = ([k, v]) => ({ n: nomCat(k), c: _vaRgb(_vxCol(_varaCatColor(k))), real: v });
  // Las 5 que más pesan + «Otras N categorías» con el resto (una sola sobrante se muestra sola), como en Actividad.
  let ringCats = sortedR.map(itemR);
  if (!ringCats.length && ratio > 0) ringCats = [{ n: 'Gasto del mes', c: _vaRgb('#10E07C'), real: spent }];   // gasto sin categorías a la vista: el anillo igual muestra cuánto del plan se usó
  if (sortedR.length > 6) { const resto = sortedR.slice(5); ringCats = sortedR.slice(0, 5).map(itemR); ringCats.push({ n: `Otras ${resto.length} categorías`, c: _vaRgb('#8BA5C0'), real: resto.reduce((a, [, v]) => a + v, 0) }); }
  const warnGauge = budget > 0 && ratio >= 0.9;
  // Aviso corto (solo si hay meses por decidir) que lleva a la pantalla de presupuestos, donde está la lista.
  const pendN = _budgetPendingMonths(mk).length;
  const pendLine = pendN
    ? `<button class="bsum-pend" onclick="event.stopPropagation();if(window.openBudgetOverlay)openBudgetOverlay('presupuestos')">Tenés ${pendN} ${pendN === 1 ? 'mes' : 'meses'} con presupuesto armado antes: revisalos →</button>`
    : '';
  const tonoGasto = !budget ? 'var(--ok)' : ratio >= 1 ? 'var(--danger)' : ratio >= .7 ? 'var(--warn)' : 'var(--ok)';
  const mesNom = CAL_MONTHS[+mk.slice(5, 7) - 1] || '';
  // Estado vacío (maqueta T3): sin plan ni gasto no hay nada que medir — una invitación a armarlo en vez de un anillo en cero.
  const vacio = !(budget > 0) && !(spent > 0) && !catRows;
  const bandInfo = pendLine || (vacio
    ? `<div class="bsum-band-info n"><i class="vt-dot"></i>${escHtml(mesNom)} sin presupuesto</div>`
    : `<div class="bsum-band-info"><i class="vt-dot"></i>Mes en curso · día ${_diaR} de ${_diasMesR}</div>`);
  const btnFull = `<button class="bsum-full" onclick="event.stopPropagation();if(window.openBudgetOverlay)openBudgetOverlay('presupuestos')">Ver presupuesto completo →</button>`;
  if (vacio) {
    body.innerHTML = `<div class="bsum-band">${bandInfo}</div>
    <div class="bsum-vacio">
      <svg class="bsum-vacio-ei" viewBox="0 0 64 64" aria-hidden="true"><circle class="rg" cx="32" cy="32" r="22"/><circle class="rr" cx="32" cy="32" r="28"/><path class="pl" d="M32 24v16M24 32h16"/></svg>
      <div><b>Todavía no armaste el presupuesto de ${escHtml(mesNom.toLowerCase())}</b>
        <p>Poné un mínimo fijo (alquiler, súper) y lo que reservás para salidas. Después, cada gasto que cargues se ve acá contra el plan, categoría por categoría.</p>
        <button type="button" class="bsum-vacio-btn" onclick="event.stopPropagation();if(window.openBudgetOverlay)openBudgetOverlay('presupuestos')">Armar el presupuesto</button></div>
    </div>
    ${btnFull}`;
    renderBudgetTrend();
    return;
  }
  // Tira del mes: un segmento por día; los ya vividos encendidos, hoy titila y los que faltan quedan de contorno. Solo presentación (día y días del mes ya calculados arriba).
  const tiraMes = Array.from({ length: _diasMesR }, (_, i) => `<i class="${i < _diaR - 1 ? 'p' : i === _diaR - 1 ? 'h' : 'f'}" style="--i:${i}"></i>`).join('');
  const pctMes = Math.round(_fR * 100), pctGas = budget > 0 ? Math.round(ratio * 100) : null;
  const tiraTxt = `<b>${pctMes} %</b> del mes` + (pctGas == null ? '' : ` · <b class="${ratio > _fR ? 'wr' : 'ok'}">${pctGas} %</b> gastado`);
  body.innerHTML = `
    <div class="bsum-band">${bandInfo}</div>
    <div class="bsum-top">
      <div class="bsum-ring${warnGauge ? ' warn' : ''}">
        <canvas id="bsumCv" role="img" aria-label="Anillo del gasto del mes: ${budget > 0 ? Math.round(ratio * 100) : 0} % del presupuesto"></canvas>
        <div class="bsum-gauge-center">
          <div class="bsum-gauge-pct${over ? ' over' : ''}">${budget > 0 ? Math.round(ratio * 100) : 0}<span>%</span></div>
          <div class="bsum-gauge-sub">usado</div>
        </div>
        <div class="vx-tip bsum-tip"></div>
      </div>
      <div class="bsum-figs">
        <div class="bsum-fig"><span class="bsum-fig-lbl">Gastado</span><span class="bsum-fig-num${over ? ' over' : ''}">${fmtMoney(spent, 'ARS')}</span>${_varaLed(budget > 0 ? spent / budget : 0, 24, tonoGasto)}</div>
        <div class="bsum-fig"><span class="bsum-fig-lbl">Presupuesto</span><span class="bsum-fig-num2">${fmtMoney(budget, 'ARS')}</span>${_varaLed(0, 24, 'var(--hud)')}</div>
        <div class="bsum-fig"><span class="bsum-fig-lbl">${over ? 'Excedido' : 'Disponible'}</span><span class="bsum-fig-num3 ${over ? 'text-danger' : 'text-ok'}">${fmtMoney(Math.abs(budget - spent), 'ARS')}</span>${_varaLed(budget > 0 ? Math.abs(budget - spent) / budget : 0, 24, over ? 'var(--danger)' : 'var(--ok)')}</div>
      </div>
    </div>
    <div class="bsum-mes-row"><span class="bsum-mes-l">Mes</span><div class="bsum-mes" role="img" aria-label="Día ${_diaR} de ${_diasMesR}">${tiraMes}</div><span class="bsum-mes-t">${tiraTxt}</span></div>
    <div class="bsum-sec">Por categoría <small>% del plan</small></div>
    ${catRows ? `<div class="bsum-cats">${catRows}</div>` : '<p class="empty-state">Sin movimientos este mes</p>'}
    ${btnFull}`;
  // Repintado sin cambios (cualquier guardado): el anillo no vuelve a encenderse desde cero. Solo cuenta si ya estaba a la vista.
  const cv = body.querySelector('#bsumCv');
  if (cv) {
    const sig = JSON.stringify([ringCats.map(c => [c.n, c.c, Math.round(c.real * 100)]), Math.round(ratio * 1000)]), visible = cv.clientWidth >= 20, quieto = visible && sig === _vbSig;
    if (visible) _vbSig = sig;
    _vbReg(_vxAnillo(cv, ringCats, ratio, (ct, T) => `<b>${escHtml(ct.n)}</b><br>${escHtml(fmtMoney(ct.real, 'ARS'))} · ${Math.round(ct.real / T * 100)} % del gasto`), quieto);
  }
  renderBudgetTrend();
}
// «Gastado · últimos 6 meses» (variante A aprobada 15/12): trazo de luz del % del plan sobre la banda del 100 %.
// Datos = los de siempre (_spentMonth / _budgetMonthTotal); el mes en curso es parcial y el ritmo es día / días del mes. Sin dato nuevo.
function renderBudgetTrend() {
  const el = document.getElementById('bsum-trend-ov'); if (!el) return;
  const hoy = getActiveDate(), hy = +hoy.slice(0, 4), hm = +hoy.slice(5, 7), hd = +hoy.slice(8, 10), dim = new Date(hy, hm, 0).getDate(), rit = hd / dim;
  const M = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(hy, hm - 1 - i, 1), mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const s = _spentMonth(mk), p = _budgetMonthTotal(mk);
    M.push({ mk, l: CAL_MONTHS[d.getMonth()], s, p, r: p > 0 ? s / p : null, cur: i === 0 });
  }
  const cerr = M.filter(m => !m.cur && m.r != null), ov = cerr.filter(m => m.r > 1), ex = ov.reduce((a, m) => a + m.s - m.p, 0), cu = M[5];
  const tagA = !cerr.length ? '' : ov.length ? `<span class="vtr-tag r"><i class="vt-dot"></i>Te pasaste en ${ov.length} de ${cerr.length} meses · +${escHtml(_varaShort(ex).replace('ARS ', '$'))} en total</span>` : `<span class="vtr-tag">En plan los ${cerr.length} meses</span>`;
  const tagB = cu.r != null ? `<span class="vtr-tag c"><i class="vt-dot"></i>${escHtml(cu.l)} en curso: ${Math.round(cu.r * 100)} % al día ${hd} (el ritmo marca ${Math.round(rit * 100)} %)</span>` : '';
  el.innerHTML = `<div class="bsum-sec">Gastado · últimos 6 meses</div><div class="vtr-tags">${tagA}${tagB}</div>
    <div class="vtr-cv"><canvas class="vtr-canvas" role="img" aria-label="Porcentaje del plan gastado por mes, últimos 6 meses"></canvas><div class="vtr-tip" hidden></div></div>
    <div class="vtr-lg"><span><i class="plan"></i>Plan (100 %)</span><span><i class="exc"></i>Te pasaste</span><span><i class="par"></i>Mes en curso (parcial)</span></div>`;
  const cv = el.querySelector('canvas'), tip = el.querySelector('.vtr-tip'), n = M.length, lo = .4, hi = 1.25;
  const rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = { sel: -1, t0: null, pr: rm || el._vtrDone ? 1 : 0 };
  const geo = () => { const W = cv.clientWidth, H = W < 420 ? 200 : 230, L = 44, Rr = 22, T = 36, B = W < 420 ? 38 : 26, w = W - L - Rr, h = H - T - B;
    return { W, H, L, T, w, h, X: i => L + w * (i + .5) / n, Y: r => T + h - (Math.min(hi, Math.max(lo, r)) - lo) / (hi - lo) * h }; };
  const draw = () => {
    const g = geo(); if (g.W < 20) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1); cv.style.height = g.H + 'px'; cv.width = g.W * dpr; cv.height = g.H * dpr;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, g.W, g.H);
    const y1 = g.Y(1), F = 'Geist, system-ui, sans-serif';
    let gr = c.createLinearGradient(0, g.T, 0, y1); gr.addColorStop(0, 'rgba(255,51,88,.13)'); gr.addColorStop(1, 'rgba(255,51,88,.02)'); c.fillStyle = gr; c.fillRect(g.L, g.T - 10, g.w, y1 - g.T + 10);
    c.font = `500 10px ${F}`; c.textAlign = 'right'; c.textBaseline = 'middle';
    [.6, .8, 1.2].forEach(r => { const y = g.Y(r); c.strokeStyle = 'rgba(255,255,255,.05)'; c.beginPath(); c.moveTo(g.L, y); c.lineTo(g.L + g.w, y); c.stroke(); c.fillStyle = '#5D7088'; c.fillText(Math.round(r * 100) + ' %', g.L - 8, y); });
    for (let i = 0; i < n; i++) { c.strokeStyle = 'rgba(255,255,255,.035)'; c.beginPath(); c.moveTo(g.X(i), g.T - 8); c.lineTo(g.X(i), g.T + g.h); c.stroke(); }
    const bg = c.createLinearGradient(0, y1 - 9, 0, y1 + 9); bg.addColorStop(0, 'rgba(43,214,154,0)'); bg.addColorStop(.5, 'rgba(43,214,154,.24)'); bg.addColorStop(1, 'rgba(43,214,154,0)'); c.fillStyle = bg; c.fillRect(g.L, y1 - 9, g.w, 18);
    c.strokeStyle = '#2BD69A'; c.shadowColor = '#2BD69A'; c.shadowBlur = 10; c.lineWidth = 1.5; c.beginPath(); c.moveTo(g.L, y1); c.lineTo(g.L + g.w, y1); c.stroke(); c.shadowBlur = 0;
    c.fillStyle = '#7CFFB2'; c.font = `700 10.5px ${F}`; c.fillText('plan', g.L - 8, y1);
    const P = M.map((m, i) => m.r == null ? null : [g.X(i), g.Y(m.r)]), idx = P.map((p, i) => p ? i : -1).filter(i => i >= 0);
    const xa = P[idx[0]] ? P[idx[0]][0] : g.L, xd = xa + (g.X(n - 1) - xa) * st.pr;
    const path = (arr) => { c.beginPath(); arr.forEach((i, k) => { const p = P[i]; if (!k) c.moveTo(p[0], p[1]); else { const q = P[arr[k - 1]], m = (q[0] + p[0]) / 2; c.bezierCurveTo(m, q[1], m, p[1], p[0], p[1]); } }); };
    const cer = idx.filter(i => !M[i].cur), tieneCur = idx.includes(n - 1);
    c.save(); c.beginPath(); c.rect(0, 0, xd + 1, g.H); c.clip(); c.lineJoin = c.lineCap = 'round';
    if (cer.length > 1) {
      const x0 = P[cer[0]][0], xc = P[cer[cer.length - 1]][0];
      c.save(); c.beginPath(); c.rect(g.L, 0, g.w, y1); c.clip(); path(cer); c.lineTo(xc, y1); c.lineTo(x0, y1); c.closePath();
      const ar = c.createLinearGradient(0, g.T, 0, y1); ar.addColorStop(0, 'rgba(255,51,88,.55)'); ar.addColorStop(1, 'rgba(255,51,88,.12)'); c.fillStyle = ar; c.fill(); c.restore();
      const grad = c.createLinearGradient(x0, 0, xc, 0); grad.addColorStop(0, '#8C7BFF'); grad.addColorStop(.5, '#3DE8FF'); grad.addColorStop(1, '#10E07C');
      path(cer); c.shadowColor = '#3DE8FF'; c.shadowBlur = 14; c.strokeStyle = grad; c.lineWidth = 2.8; c.stroke(); c.shadowBlur = 0;
      c.save(); c.beginPath(); c.rect(0, 0, g.W, y1); c.clip(); path(cer); c.shadowColor = '#FF3358'; c.shadowBlur = 16; c.strokeStyle = '#FF3358'; c.lineWidth = 3.2; c.stroke(); c.restore();
      path(cer); c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = .9; c.stroke();
    }
    if (tieneCur && cer.length) { path([cer[cer.length - 1], n - 1]); c.setLineDash([4, 5]); c.strokeStyle = 'rgba(61,232,255,.8)'; c.lineWidth = 1.8; c.stroke(); c.setLineDash([]); }
    c.restore();
    c.textAlign = 'center';
    M.forEach((m, i) => { const p = P[i]; if (!p) return; const [x, y] = p; if (x > xd + 1) return; const over = m.r > 1 && !m.cur, s = i === st.sel;
      if (m.cur) {
        const yr = g.Y(rit); c.strokeStyle = 'rgba(255,255,255,.85)'; c.setLineDash([3, 3]); c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 13, yr); c.lineTo(x + 13, yr); c.stroke(); c.setLineDash([]);
        c.font = `500 9.5px ${F}`; c.fillStyle = '#C9D6E4'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText('ritmo', x - 16, yr); c.textAlign = 'center';
        c.fillStyle = '#020508'; c.strokeStyle = '#3DE8FF'; c.lineWidth = 2; c.shadowColor = '#3DE8FF'; c.shadowBlur = 12; c.beginPath(); c.arc(x, y, s ? 6.5 : 5.5, 0, 7); c.fill(); c.stroke(); c.shadowBlur = 0;
        c.textBaseline = 'bottom'; c.font = `700 11.5px ${F}`; c.fillStyle = '#7EF0FF'; c.fillText(Math.round(m.r * 100) + ' %', x, y - 11);
        c.font = `500 10px ${F}`; c.fillStyle = '#8BA5C0'; c.fillText('parcial', x, y - 25);
      } else {
        const col = over ? '#FF3358' : '#3DE8FF'; c.fillStyle = s ? '#fff' : col; c.shadowColor = col; c.shadowBlur = 10; c.beginPath(); c.arc(x, y, s ? 5.5 : over ? 4.6 : 3.6, 0, 7); c.fill(); c.shadowBlur = 0;
        if (over) { c.strokeStyle = 'rgba(255,51,88,.6)'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 9, 0, 7); c.stroke();
          c.textBaseline = 'bottom'; c.font = `700 12px ${F}`; c.fillStyle = '#FF8DA0'; c.shadowColor = 'rgba(255,51,88,.8)'; c.shadowBlur = 8; c.fillText('+' + _varaShort(m.s - m.p).replace('ARS ', '$'), x, y - 12); c.shadowBlur = 0;
          c.font = `600 10px ${F}`; c.fillStyle = '#FFB3C1'; c.fillText(Math.round(m.r * 100) + ' %', x, y - 27); }
        else { c.textBaseline = 'top'; c.font = `600 10.5px ${F}`; c.fillStyle = '#9DB2C8'; c.fillText(Math.round(m.r * 100) + ' %', x, y + 10); }
      } });
    c.textBaseline = 'top'; const nar = g.W < 420;
    M.forEach((m, i) => { c.font = `${m.cur ? 700 : 600} 10.5px ${F}`; c.fillStyle = m.cur ? '#7EF0FF' : m.r > 1 ? '#FF8DA0' : '#8BA5C0'; c.fillText(m.cur && !nar ? m.l.slice(0, 3) + ' · en curso' : m.l.slice(0, 3), g.X(i), g.T + g.h + 9); if (m.cur && nar) { c.font = `500 9.5px ${F}`; c.fillText('en curso', g.X(i), g.T + g.h + 22); } });
  };
  const anim = ts => { if (st.t0 == null) st.t0 = ts; st.pr = Math.min(1, (ts - st.t0) / 1400); draw(); if (st.pr < 1) requestAnimationFrame(anim); else el._vtrDone = true; };
  const mostrar = i => { const m = M[i], g = geo(); st.sel = i; draw();
    if (m.r == null) { tip.hidden = true; return; }
    tip.innerHTML = m.cur ? `<b>${escHtml(m.l)} · en curso</b><br>Día ${hd} de ${dim}: ${escHtml(fmtMoney(m.s, 'ARS'))} de ${escHtml(fmtMoney(m.p, 'ARS'))}<br>${Math.round(m.r * 100)} % del plan · el ritmo marca ${Math.round(rit * 100)} %`
      : `<b>${escHtml(m.l)}</b><br>Gastaste ${escHtml(fmtMoney(m.s, 'ARS'))} de ${escHtml(fmtMoney(m.p, 'ARS'))}<br>${Math.round(m.r * 100)} % del plan${m.r > 1 ? ` · te pasaste ${escHtml(fmtMoney(m.s - m.p, 'ARS'))}` : ` · te sobraron ${escHtml(fmtMoney(m.p - m.s, 'ARS'))}`}`;
    tip.hidden = false; tip.style.left = Math.min(Math.max(g.X(i), 90), g.W - 90) + 'px'; tip.style.top = (g.Y(m.r) - 14) + 'px'; };
  const ocultar = () => { st.sel = -1; tip.hidden = true; draw(); };
  const idxDe = e => { const b = cv.getBoundingClientRect(), g = geo(); return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - b.left - g.L) / (g.w / n)))); };
  cv.addEventListener('pointermove', e => mostrar(idxDe(e)));
  cv.addEventListener('pointerdown', e => mostrar(idxDe(e)));
  cv.addEventListener('pointerleave', ocultar);
  if (window.ResizeObserver) { if (el._vtrRO) el._vtrRO.disconnect(); el._vtrRO = new ResizeObserver(() => { if (st.pr >= 1 || rm) draw(); }); el._vtrRO.observe(cv); }
  if (st.pr >= 1) draw(); else if (cv.clientWidth > 20) requestAnimationFrame(anim); else { st.pr = 1; draw(); }
}

// Llena un <select> de categoría de transacción (#txnCategory / #editTxnCategory) desde
// el set dinámico. Si `selected` referencia una categoría borrada, la agrega igual como
// opción huérfana (fallback) para no perder de vista qué tenía cargado el movimiento.
function fillTxnCategorySelect(elId, selected) {
  const el = document.getElementById(elId);
  if (!el) return;
  const map = _liveCatMap();
  const opts = ['<option value="">— Sin categoría —</option>'];
  Object.entries(map).forEach(([id, c]) => {
    opts.push(`<option value="${escHtml(id)}" ${id === selected ? 'selected' : ''}>${escHtml(c.icon)} ${escHtml(c.label)}</option>`);
  });
  if (selected && !map[selected]) {
    opts.push(`<option value="${escHtml(selected)}" selected>💸 (categoría eliminada)</option>`);
  }
  el.innerHTML = opts.join('');
}

// ════════════════════════════════════════════════════════
// MARCA 👍/👎 PREDETERMINADA POR CATEGORÍA (marca-por-categoria)
// ════════════════════════════════════════════════════════
// t.verdict 'good'|'bad'. t.verdictAuto = la marca que puso la app desde la categoría (si coincide con verdict, es automática). Marcada a mano: sin verdictAuto; sacada a mano: verdictAuto false.
// En una compra con tarjeta o un reparto, `verdict` ('good'|'bad'|'') = lo elegido a mano en su formulario: vale para los gastos que salgan de ahí.
function _catMarca(cat, cats = S.txnCategories) {
  const v = (((cats || {})[cat]) || {}).verdict;
  return (v === 'good' || v === 'bad') && !_BUDGET_EXCLUDED_CATS.includes(cat) ? v : '';
}
// La única función que marca un gasto nuevo, venga de donde venga. `origen`: la compra o el reparto del que sale.
function marcarPorCategoria(t, origen, n) {
  if (!t || t.type !== 'expense') return t;
  if (origen && origen.marcasPend && origen.marcasPend[n] !== undefined) { _marcaAMano(t, origen.marcasPend[n]); return t; }
  if (origen && origen.verdict !== undefined) { _marcaAMano(t, origen.verdict); return t; }
  const v = _catMarca(t.category);
  if (v) t.verdict = t.verdictAuto = v;
  return t;
}
function _marcaAMano(t, v) { if (v) { t.verdict = v; delete t.verdictAuto; } else { delete t.verdict; t.verdictAuto = false; } }
// Cambió la categoría de un gasto: la marca automática se recalcula; la de a mano queda.
function _marcaRecalcular(t, cats) {
  if (!_marcaAuto(t)) return;
  const v = t.type === 'expense' ? _catMarca(t.category, cats) : '';
  if (v) t.verdict = t.verdictAuto = v; else { delete t.verdict; delete t.verdictAuto; }
}
// Antes de rehacer los gastos de una compra o un reparto, los ya cargados por posición (cuota n / parte n): el id lleva el mes y se
// corre si cambia la fecha o el inicio. `pref` = 'cc:<id>:' o 'rp:<id>:', `meses` = su calendario.
const _marcasTomar = (pref, meses) => new Map(meses.map((m, i) => [i, S.transactions.find(t => t.id === pref + m.month)]).filter(x => x[1]));
// Después de rehacerlos. Lo decidido a mano cuyo mes todavía no llegó queda en origen.marcasPend y lo pone marcarPorCategoria.
function _marcasReponer(antes, origen, pref, meses) {
  antes.forEach((o, i) => {
    const t = meses[i] && S.transactions.find(t => t.id === pref + meses[i].month);
    if (!t) { if (_marcaManual(o)) (origen.marcasPend || (origen.marcasPend = {}))[i] = o.verdict || ''; return; }
    if (origen.marcasPend) delete origen.marcasPend[i];
    if (_marcaAuto(o) && (o.category || '') !== (t.category || '')) return;   // automática y cambió la categoría: queda la recalculada
    delete t.verdict; delete t.verdictAuto;
    if (o.verdict) t.verdict = o.verdict;
    if (_marcaManual(o)) { if (!o.verdict) t.verdictAuto = false; }
    else if (o.verdictAuto !== undefined) t.verdictAuto = o.verdictAuto;
  });
}
// Botones 👍/👎 de los formularios. modo: 'auto' sigue a la categoría · 'mano' los tocó la persona · 'queda' muestra lo que ya tiene y no lo cambia.
const _mkEstado = {};
const _MK = { txn: { fila: 'txnVerdictRow', cat: 'txnCategory', tipo: 'txnType' }, editTxn: { fila: 'editTxnVerdictRow', cat: 'editTxnCategory', tipo: 'editTxnType' } };
function _mkPoner(p, modo, v = '', cat) { _mkEstado[p] = { modo, v, cat }; mkPintar(p); }
function _mkValor(p) {
  const e = _mkEstado[p] || { modo: 'auto' }, cat = document.getElementById(_MK[p].cat).value;
  return e.modo === 'auto' && e.cat !== cat ? _catMarca(cat) : (e.v || '');
}
function mkPintar(p = 'txn') {
  const fila = document.getElementById(_MK[p].fila); if (!fila) return;
  const g = id => document.getElementById(id);
  const gasto = g(_MK[p].tipo).value === 'expense' && (p !== 'txn' || !(_coverOn() || (_txnPayCardId() && g('ccChMode').value === 'advance')));
  fila.style.display = gasto ? '' : 'none';
  const v = _mkValor(p);
  fila.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
}
function mkTocar(p, v) { _mkEstado[p] = { modo: 'mano', v: _mkValor(p) === v ? '' : v }; mkPintar(p); }
// Pone en el gasto lo que dice el formulario.
function mkMarcar(p, t) {
  const e = _mkEstado[p] || { modo: 'auto' };
  if (t.type !== 'expense') return t;
  if (e.modo === 'mano') _marcaAMano(t, e.v);
  else if (e.modo === 'auto') marcarPorCategoria(t);
  else if (e.v || e.fija) _marcaAMano(t, e.v);   // fija: sacada a mano también se conserva
  return t;
}
document.addEventListener('change', (e) => {
  const id = e.target && e.target.id;
  if (['txnCategory', 'txnType', 'ccChMode', 'ccChCover'].includes(id)) mkPintar('txn');
  else if (id === 'editTxnCategory' || id === 'editTxnType') mkPintar('editTxn');
});

// ════════════════════════════════════════════════════════
// GESTIONAR CATEGORÍAS
// ════════════════════════════════════════════════════════
function openCatManager() {
  ensureTxnCategories();
  renderCatManagerList();
  openModal('modal-cat-manager');
}

function renderCatManagerList() {
  const el = document.getElementById('catMgrList');
  if (!el) return;
  const groups = [...CAT_SECTIONS, { id: null, label: 'Sin sección', color: 'rgba(255,255,255,.3)' }];
  const html = groups.map(sec => {
    const cats = Object.entries(S.txnCategories).filter(([, c]) => (c.section || null) === sec.id);
    if (!cats.length) return '';
    const rows = cats.map(([id, c]) => `
      <div class="sub-row catmgr-row">
        <div class="catmgr-swatch" style="background:${_hexToRgba(c.color || '#fff', 1)}"></div>
        <div class="sub-info">
          <div class="sub-name">${escHtml(c.icon || '💸')} ${escHtml(c.label)}</div>
        </div>
        <button class="icon-btn" onclick="openCatEdit('${id}')" title="Editar">${_EDIT_SVG}</button>
      </div>`).join('');
    return `<div class="catmgr-sec-hdr" style="color:${sec.color}">${sec.label}</div>${rows}`;
  }).join('');
  el.innerHTML = html || '<p class="empty-state">Sin categorías</p>';
}

// Categoría de movimiento en la forma que se combina (ver _combinarEdicion). categoria-solo-lo-cambiado
const _catForma = (label, icon, color, section, verdict) => ({ label, icon, color, section, verdict: verdict || '' });
const _catDeS = c => _catForma(c.label, c.icon || '', c.color || '', c.section || null, c.verdict);
const _catLeer = () => { const v = x => document.getElementById(x).value; return _catForma(v('catEditName').trim(), v('catEditIcon').trim(), v('catEditColor'), v('catEditSection') || null, v('catEditVerdict')); };
function setCatVerdict(v) {
  document.getElementById('catEditVerdict').value = v;
  document.querySelectorAll('#catEditVerdictRow button').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
// Al elegir el predeterminado, ofrece ponérselo a lo que ya está cargado sin marca en el mes a la vista (no a lo que se dejó sin marca a mano). Solo si se acepta.
function _catOfrecerMarca(id) {
  const v = _catMarca(id), mes = txnActiveMonth || getActiveDate().slice(0, 7);
  if (!v) return;
  const sin = (S.transactions || []).filter(t => t.type === 'expense' && t.category === id && !t.verdict && !_marcaManual(t) && String(t.date || '').startsWith(mes));
  const n = sin.length;
  if (!n || !confirm(`¿Marcar también ${n === 1 ? '1 gasto' : `${n} gastos`} sin marcar de «${S.txnCategories[id].label}» (${_ccMonthLabel(mes).toLowerCase()}) como ${v === 'bad' ? '👎 recortable' : '👍 vale la pena'}? Lo que ya tiene marca no se toca.`)) return;
  sin.forEach(t => { t.verdict = t.verdictAuto = v; });
  saveState(); renderFinanzasTab();
}
let _catEdit = null;
function openCatEdit(id) {
  ensureTxnCategories();
  const c = id ? S.txnCategories[id] : null;
  document.getElementById('catEditTitle').textContent = c ? 'Editar categoría' : 'Nueva categoría';
  document.getElementById('catEditId').value = id || '';
  document.getElementById('catEditName').value = c ? c.label : '';
  document.getElementById('catEditIcon').value = c ? c.icon : '';
  document.getElementById('catEditColor').value = (c && c.color) || '#8B5CF6';
  document.getElementById('catEditSection').value = c ? (c.section || '') : '';
  setCatVerdict((c && c.verdict) || '');
  document.getElementById('catEditVerdictRow').style.display = _BUDGET_EXCLUDED_CATS.includes(id) ? 'none' : '';   // ingresos e inversión no llevan marca
  document.getElementById('catEditDel').style.display = c ? '' : 'none';
  _catEdit = c ? { id, orig: _catDeS(c), base: _catLeer() } : null;
  closeModal('modal-cat-manager');
  openModal('modal-cat-edit');
}

function saveTxnCategory() {
  const name = document.getElementById('catEditName').value.trim();
  if (!name) { showToast('Escribe el nombre de la categoría'); return; }
  ensureTxnCategories();
  const editId = document.getElementById('catEditId').value, id = editId || uid();
  let data = _catLeer();
  const marcaAntes = ((S.txnCategories[editId] || {}).verdict) || '';
  if (editId) {
    const cur = S.txnCategories[editId];
    if (!cur) {
      closeModal('modal-cat-edit'); openModal('modal-cat-manager'); renderCatManagerList(); renderFinanzasTab();
      showToast('Esa categoría se borró en el otro equipo: no se guardó');
      return;
    }
    if (_catEdit && _catEdit.id === editId) data = _combinarEdicion(_catEdit.orig, _catDeS(cur), _catEdit.base, data);   // solo lo cambiado en la ventana
  }
  S.txnCategories[id] = { label: data.label, icon: data.icon || '💸', color: data.color || 'rgba(255,255,255,.06)', section: data.section, ...(data.verdict ? { verdict: data.verdict } : {}) };
  _invalidateCatCache();
  saveState();
  closeModal('modal-cat-edit');
  openModal('modal-cat-manager');
  renderCatManagerList();
  renderFinanzasTab();
  showToast('Categoría guardada');
  if (data.verdict && data.verdict !== marcaAntes) _catOfrecerMarca(id);
}

function deleteTxnCategory(id) {
  if (!id) return;
  if (!confirm('¿Borrar esta categoría? Las transacciones y renglones de presupuesto que ya la usan no se modifican, solo deja de estar disponible para cargas nuevas.')) return;
  delete S.txnCategories[id];
  _invalidateCatCache();
  saveState();
  closeModal('modal-cat-edit');
  openModal('modal-cat-manager');
  renderCatManagerList();
  renderFinanzasTab();
  showToast('Categoría eliminada');
}

function fillBudgetCatSelect(elId, selected) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = BUDGET_EXPENSE_CATS.map(c => {
    const ci = getCatInfo(c, 'expense');
    return `<option value="${escHtml(c)}" ${c === selected ? 'selected' : ''}>${escHtml(ci.icon)} ${escHtml(ci.label)}</option>`;
  }).join('');
}

// Gasto fijo en la forma que se combina (ver _combinarEdicion): lo que muestra la ventana y lo mismo tomado de S.
const _bfForma = (name, category, unit, v1, v2, v3) => ({ name, category, unit, v1, v2, v3 });
const _bfDeS = it => _bfForma(it.name, it.category, it.unit, it.v1, it.v2, it.v3);
function _bfLeer() {
  const v = id => document.getElementById(id).value;
  return _bfForma(v('budgetFixedName').trim(), v('budgetFixedCat'), v('budgetFixedUnit'),
    montoOpc('budgetFixedV1') || 0, montoOpc('budgetFixedV2') || 0, montoOpc('budgetFixedV3') || 0);
}
let _bfEdit = null;   // { mes, orig, base } del ítem abierto

function openBudgetFixed(id) {
  const b = S.budgets[budgetActiveMonth];
  const it = id && b ? b.fixed.find(x => x.id === id) : null;
  document.getElementById('budgetFixedTitle').textContent = it ? 'Editar ítem fijo' : 'Nuevo ítem fijo';
  document.getElementById('budgetFixedId').value = it ? it.id : '';
  document.getElementById('budgetFixedName').value = it ? it.name : '';
  fillBudgetCatSelect('budgetFixedCat', it ? it.category : BUDGET_EXPENSE_CATS[0]);
  document.getElementById('budgetFixedUnit').value = it ? (it.unit || 'unidades') : 'unidades';
  document.getElementById('budgetFixedV1').value = it ? montoTxt(it.v1) : '';
  document.getElementById('budgetFixedV2').value = it ? montoTxt(it.v2) : '';
  document.getElementById('budgetFixedV3').value = it ? montoTxt(it.v3) : '';
  document.getElementById('budgetFixedDel').style.display = it ? '' : 'none';
  _bfEdit = it ? { mes: budgetActiveMonth, orig: _bfDeS(it), base: _bfLeer() } : null;
  updateBudgetFixedPreview();
  openModal('modal-budget-fixed');
}

function updateBudgetFixedPreview() {
  const el = document.getElementById('budgetFixedPreview');
  if (!el) return;
  const v1 = montoOpc('budgetFixedV1') || 0;
  const v2 = montoOpc('budgetFixedV2') || 0;
  const v3 = montoOpc('budgetFixedV3') || 0;
  el.textContent = `${v1} × ${v2} × ${v3} = ${fmtMoney(v1 * v2 * v3, 'ARS')}`;
}

function saveBudgetFixed() {
  if (montoMalo(['budgetFixedV1', 'budgetFixedV2', 'budgetFixedV3'])) return;
  const data = _bfLeer();
  if (!data.name) { showToast('Escribe el nombre'); return; }
  const id = document.getElementById('budgetFixedId').value;
  let b;
  if (id) {
    b = S.budgets[_bfEdit.mes];   // el mes en que se abrió, aunque ahora se esté mirando otro
    const it = b && b.fixed.find(x => x.id === id);
    if (!it) { showToast('Este gasto fijo se borró en el otro equipo', 5000); return; }   // ventana-gasto-fijo-solo-lo-cambiado
    Object.assign(it, _combinarEdicion(_bfEdit.orig, _bfDeS(it), _bfEdit.base, data));
  } else {
    ensureBudgetMonth(budgetActiveMonth);
    b = S.budgets[budgetActiveMonth];
    b.fixed.push({ id: uid(), ...data });
  }
  _touchBudget(b);
  saveState(); renderBudget(); closeModal('modal-budget-fixed');
  showToast('Ítem fijo guardado');
}

function deleteBudgetFixed(id) {
  const b = S.budgets[budgetActiveMonth];
  if (!b) return;
  b.fixed = b.fixed.filter(x => x.id !== id);
  _touchBudget(b);
  saveState(); renderBudget(); closeModal('modal-budget-fixed');
}

const _brForma = (name, category, amount) => ({ name, category, amount });
const _brDeS = it => _brForma(it.name, it.category, it.amount);
function _brLeer() {
  const v = id => document.getElementById(id).value;
  return _brForma(v('budgetReservedName').trim(), v('budgetReservedCat'), montoOpc('budgetReservedAmount') || 0);
}
let _brEdit = null;   // { mes, orig, base } del gasto reservado abierto

function openBudgetReserved(id) {
  const b = S.budgets[budgetActiveMonth];
  const it = id && b ? b.reserved.find(x => x.id === id) : null;
  document.getElementById('budgetReservedTitle').textContent = it ? 'Editar gasto reservado' : 'Nuevo gasto reservado';
  document.getElementById('budgetReservedId').value = it ? it.id : '';
  document.getElementById('budgetReservedName').value = it ? it.name : '';
  fillBudgetCatSelect('budgetReservedCat', it ? it.category : BUDGET_EXPENSE_CATS[0]);
  document.getElementById('budgetReservedAmount').value = it ? montoTxt(it.amount) : '';
  document.getElementById('budgetReservedDel').style.display = it ? '' : 'none';
  _brEdit = it ? { mes: budgetActiveMonth, orig: _brDeS(it), base: _brLeer() } : null;
  openModal('modal-budget-reserved');
}

function saveBudgetReserved() {
  if (montoMalo(['budgetReservedAmount'])) return;
  const data = _brLeer();
  if (!data.name) { showToast('Escribe el nombre'); return; }
  const id = document.getElementById('budgetReservedId').value;
  let b;
  if (id) {
    b = S.budgets[_brEdit.mes];
    const it = b && b.reserved.find(x => x.id === id);
    if (!it) { showToast('Este gasto reservado se borró en el otro equipo', 5000); return; }   // ventana-gasto-reservado-solo-lo-cambiado
    Object.assign(it, _combinarEdicion(_brEdit.orig, _brDeS(it), _brEdit.base, data));
  } else {
    ensureBudgetMonth(budgetActiveMonth);
    b = S.budgets[budgetActiveMonth];
    b.reserved.push({ id: uid(), ...data });
  }
  _touchBudget(b);
  saveState(); renderBudget(); closeModal('modal-budget-reserved');
  showToast('Gasto reservado guardado');
}

function deleteBudgetReserved(id) {
  const b = S.budgets[budgetActiveMonth];
  if (!b) return;
  b.reserved = b.reserved.filter(x => x.id !== id);
  _touchBudget(b);
  saveState(); renderBudget(); closeModal('modal-budget-reserved');
}

// ── Gastos estacionales (S.seasonals): regalos, cumpleaños, Día de la Madre... ──
// Se crean/editan/eliminan acá; en su mes se cargan solos como línea del presupuesto (rollBudgets).
// Monto válido: mayor a 0 y con hasta 2 decimales. Devuelve null si no sirve.
function _parseMoney2(raw) {
  const s = montoCanon(raw);
  if (s === null || !/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = +s;
  return n > 0 ? n : null;
}
const _SEAS_MONEY_MSG = 'Escribí un monto mayor a 0, con hasta 2 decimales';

const _seForma = (name, month, amount, category) => ({ name, month, amount, category });
const _seDeS = s => _seForma(s.name, s.month, s.amount, s.category);
function _seLeer() {
  const v = id => document.getElementById(id).value;
  return _seForma(v('seasonalName').trim(), +v('seasonalMonth'), _parseMoney2(v('seasonalAmount')), v('seasonalCat'));
}
let _seEdit = null;   // { orig, base } del estacional abierto

function openSeasonal(id) {
  if (!Array.isArray(S.seasonals)) S.seasonals = [];
  const s = id ? S.seasonals.find(x => x.id === id) : null;
  document.getElementById('seasonalTitle').textContent = s ? 'Editar estacional' : 'Nuevo estacional';
  document.getElementById('seasonalId').value = s ? s.id : '';
  document.getElementById('seasonalName').value = s ? s.name : '';
  document.getElementById('seasonalMonth').innerHTML = CAL_MONTHS.map((m, i) =>
    `<option value="${i + 1}" ${s && s.month === i + 1 ? 'selected' : ''}>${m}</option>`).join('');
  fillBudgetCatSelect('seasonalCat', s ? s.category : BUDGET_EXPENSE_CATS[0]);
  document.getElementById('seasonalAmount').value = s ? montoTxt(s.amount) : '';
  document.getElementById('seasonalDel').style.display = s ? '' : 'none';
  _seEdit = s ? { orig: _seDeS(s), base: _seLeer() } : null;
  openModal('modal-seasonal');
}

function saveSeasonal() {
  const name = document.getElementById('seasonalName').value.trim();
  if (!name) { showToast('Escribí un nombre'); return; }
  if (name.length > 60) { showToast('El nombre es muy largo (máximo 60 letras)'); return; }
  const mRaw = document.getElementById('seasonalMonth').value;
  const month = /^\d{1,2}$/.test(mRaw) ? +mRaw : 0;
  if (month < 1 || month > 12) { showToast('Elegí un mes del 1 al 12'); return; }
  const amount = _parseMoney2(document.getElementById('seasonalAmount').value);
  if (amount === null) { showToast(_SEAS_MONEY_MSG); return; }
  const category = document.getElementById('seasonalCat').value;
  if (!BUDGET_EXPENSE_CATS.includes(category)) { showToast('Elegí una categoría'); return; }
  if (!Array.isArray(S.seasonals)) S.seasonals = [];
  const idEl = document.getElementById('seasonalId');
  const cur = idEl.value ? S.seasonals.find(x => x.id === idEl.value) : null;
  if (idEl.value && !cur) { showToast('Este estacional se borró en el otro equipo', 5000); return; }   // ventana-estacional-solo-lo-cambiado
  const mio = _seForma(name, month, amount, category);
  if (cur) Object.assign(cur, _combinarEdicion(_seEdit.orig, _seDeS(cur), _seEdit.base, mio));
  else {
    const id = uid();
    S.seasonals.push({ id, ...mio });
    idEl.value = id;   // un segundo clic guarda sobre este mismo, no crea otro
    _seEdit = { orig: mio, base: mio };
  }
  _syncSeasonalLines(getActiveDate().slice(0, 7));
  saveState(); renderBudget(); closeModal('modal-seasonal');
  showToast('Estacional guardado');
}

function deleteSeasonal(id) {
  const s = (S.seasonals || []).find(x => x.id === id);
  if (!s) return;
  if (!confirm(`¿Eliminar "${s.name}"? Se saca de este mes y de los próximos. Los meses que ya pasaron no cambian.`)) return;
  S.seasonals = S.seasonals.filter(x => x.id !== id);
  _syncSeasonalLines(getActiveDate().slice(0, 7));
  saveState(); renderBudget(); closeModal('modal-seasonal');
  showToast('Estacional eliminado');
}

function _seasonalLineOf(lineId) {
  const b = S.budgets && S.budgets[budgetActiveMonth];
  const line = b && (b.seasonal || []).find(x => x.id === lineId);
  return { b, line };
}

// La línea abierta, buscada en el mes en que se abrió: por id o, si el otro equipo la reemplazó, por su estacional.
// Si el estacional pasó a otro mes del mismo año (y no ya pasado), es la línea de ese mes.
let _slEdit = null;   // { mes, seasonalId, orig, base }
function _seasonalLineEditada(lineId) {
  const { mes, seasonalId } = _slEdit;
  const s = (S.seasonals || []).find(x => x.id === seasonalId);
  const enMes = mk => {
    const b = S.budgets && S.budgets[mk], lines = (b && b.seasonal) || [];
    const line = lines.find(x => x.id === lineId) || lines.find(x => x.seasonalId === seasonalId);
    return line ? { b, line } : null;
  };
  const nuevo = s && mes.slice(0, 5) + String(s.month).padStart(2, '0');
  return enMes(mes) || (nuevo && nuevo >= getActiveDate().slice(0, 7) && enMes(nuevo)) || { s };
}

function openSeasonalLine(lineId) {
  const { line } = _seasonalLineOf(lineId);
  if (!line) return;
  document.getElementById('seasonalLineId').value = line.id;
  document.getElementById('seasonalLineTitle').textContent = line.name;
  document.getElementById('seasonalLineAmount').value = montoTxt(line.amount);
  _slEdit = { mes: budgetActiveMonth, seasonalId: line.seasonalId, orig: { amount: line.amount },
    base: { amount: _parseMoney2(document.getElementById('seasonalLineAmount').value) } };
  openModal('modal-seasonal-line');
}

// updateBase=false: el monto vale solo para este mes (el estacional no cambia).
// updateBase=true: además pasa a ser el monto base del estacional (los próximos años y meses).
function saveSeasonalLine(updateBase) {
  const { b, line, s: estacional } = _seasonalLineEditada(document.getElementById('seasonalLineId').value);
  if (!line) {   // ventana-linea-estacional-solo-lo-cambiado
    showToast(estacional ? 'La línea de este mes se borró en el otro equipo' : 'Este estacional se borró en el otro equipo', 5000);
    return;
  }
  const amount = _parseMoney2(document.getElementById('seasonalLineAmount').value);
  if (amount === null) { showToast(_SEAS_MONEY_MSG); return; }
  line.amount = _combinarEdicion(_slEdit.orig, { amount: line.amount }, _slEdit.base, { amount }).amount;
  line.adjusted = !updateBase;
  if (updateBase) {
    const s = (S.seasonals || []).find(x => x.id === line.seasonalId);
    if (s) s.amount = line.amount;
  }
  _touchBudget(b);
  _syncSeasonalLines(getActiveDate().slice(0, 7));
  saveState(); renderBudget(); closeModal('modal-seasonal-line');
  showToast(updateBase ? 'Monto base actualizado' : 'Monto de este mes guardado');
}

// Quita la línea solo de este mes (el estacional sigue existiendo y vuelve a cargarse otros meses).
function deleteSeasonalLine(lineId) {
  const { b, line } = _seasonalLineOf(lineId);
  if (!line) return;
  if (!confirm(`¿Quitar "${line.name}" del presupuesto de este mes? El estacional sigue guardado.`)) return;
  b.seasonal = b.seasonal.filter(x => x.id !== lineId);
  if (!Array.isArray(b.skipSeasonal)) b.skipSeasonal = [];
  if (!b.skipSeasonal.includes(line.seasonalId)) b.skipSeasonal.push(line.seasonalId);
  _touchBudget(b);
  saveState(); renderBudget(); closeModal('modal-seasonal-line');
}

let txnActiveMonth = null;
// movimientos-mes-nuevo: con la app abierta al cambiar el mes, si se mostraba el mes en curso pasa solo al nuevo. Un mes elegido a mano (pasado o futuro) queda.
let _txnMesEnCurso = null;   // mes en curso la última vez que se miró
let _txnMesCierre = null;    // mes que abrió «Marcar los que faltan» (cierre del mes): es para clasificar, lo que se carga va a hoy
function _txnMesAlDia() {
  const cur = _pfMonthKey(new Date());
  if (!txnActiveMonth || (txnActiveMonth === _txnMesEnCurso && cur !== _txnMesEnCurso)) txnActiveMonth = cur;
  _txnMesEnCurso = cur;
}
// Mes al que va un movimiento nuevo.
function _txnMesCarga() {
  _txnMesAlDia();
  return txnActiveMonth === _txnMesCierre ? _txnMesEnCurso : txnActiveMonth;
}
// Filtro de categoría exclusivo del overlay de historial completo (secciones-fab.js).
// Por defecto vacío ("todas") — así la lista del mes activo en la pestaña principal de
// Finanzas nunca se ve afectada; se resetea a '' al cerrar el overlay.
let txnHistCatFilter = '';
function setTxnHistCat(cat) { txnHistCatFilter = cat; renderActivity(); }
// Orden de la lista del historial: 'date' (default, como se cargó) o 'amount' (mayor a menor).
let txnHistSort = 'date';
function setTxnHistSort(mode) { txnHistSort = mode; renderActivity(); }
// Filtro por veredicto del gasto: '' (todos), 'good', 'bad' o 'none' (gastos sin clasificar).
// Mismo ciclo de vida que txnHistCatFilter: vive solo mientras el overlay está abierto.
let txnHistVerdictFilter = '';
function setTxnHistVerdict(v) { txnHistVerdictFilter = v; renderActivity(); }
// Filtro por tarjeta (id de la tarjeta, '' = todos): deja solo las compras hechas con esa tarjeta.
let txnHistCardFilter = '';
function setTxnHistCard(id) { txnHistCardFilter = id; renderActivity(); }

// Veredicto de un gasto: 👍 vale la pena / 👎 recortable. Es transversal a la categoría
// (un gasto de "Comida" puede ser cualquiera de los dos), por eso no vive en TXN_CATEGORIES.
// Solo aplica a type==='expense'; volver a tocar el mismo pulgar lo deja sin clasificar.
function toggleTxnVerdict(id, v) {
  const txn = S.transactions.find(t => t.id === id);
  if (!txn || txn.type !== 'expense') return;
  _marcaAMano(txn, txn.verdict === v ? '' : v);
  saveState(); renderActivity();
}

function getAvailableMonths() {
  const months = new Set();
  S.transactions.forEach(t => { if (t.date) months.add(t.date.slice(0,7)); });
  // El mes actual siempre está disponible aunque no tenga movimientos todavía,
  // así Actividad rota al mes en curso el día 1 en vez de quedarse en el último mes con datos.
  const now = new Date();
  months.add(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`);
  // El mes siguiente también está siempre disponible: es donde se paran para cargar gastos
  // programados (specs/gastos-programados.md) — sin esto no hay forma de entrar a esa pestaña.
  const next = new Date(now.getFullYear(), now.getMonth()+1, 1);
  months.add(`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,'0')}`);
  // Hasta un año vista, para poder mirar/cargar gastos programados más adelante (más allá de eso no tiene sentido).
  for (let i = 2; i <= 12; i++) { const f = new Date(now.getFullYear(), now.getMonth() + i, 1); months.add(`${f.getFullYear()}-${String(f.getMonth()+1).padStart(2,'0')}`); }
  return [...months].sort().reverse();
}

function setTxnMonth(m) { _txnMesAlDia(); _txnMesCierre = null; txnActiveMonth = m; renderActivity(); }
// Selector Mes + Año (en vez de una fila de botones que se corta): solo ofrece meses con registro o hasta un año vista.
function _txnMonthPickerHtml(months) {
  const [ay, am] = txnActiveMonth.split('-');
  const years = [...new Set(months.map(m => m.slice(0, 4)))].sort().reverse();
  const inYear = months.filter(m => m.startsWith(ay)).sort();
  const idx = months.indexOf(txnActiveMonth);   // months viene del más nuevo al más viejo
  const opt = (v, l, on) => `<option value="${v}"${on ? ' selected' : ''}>${l}</option>`;
  const step = (d, label, ch, off) => `<button type="button" class="mp-step" aria-label="${label}" onclick="stepTxnMonth(${d})"${off ? ' disabled' : ''}>${ch}</button>`;
  return `<div class="mp" role="group" aria-label="Mes de los movimientos">` +
    step(1, 'Mes anterior', '‹', idx < 0 || idx >= months.length - 1) +
    `<label class="mp-sel"><select aria-label="Mes" onchange="setTxnMonthPart('m',this.value)">${inYear.map(m => opt(m.slice(5), CAL_MONTHS[+m.slice(5) - 1], m.slice(5) === am)).join('')}</select></label>` +
    '<span class="mp-sep" aria-hidden="true"></span>' +
    `<label class="mp-sel"><select aria-label="Año" onchange="setTxnMonthPart('y',this.value)">${years.map(y => opt(y, y, y === ay)).join('')}</select></label>` +
    step(-1, 'Mes siguiente', '›', idx <= 0) + '</div>';
}
// Flechas ‹ ›: saltan al mes anterior/siguiente que tenga registro o esté dentro del año vista.
function stepTxnMonth(d) {
  const months = getAvailableMonths();
  const i = months.indexOf(txnActiveMonth) + d;
  if (i >= 0 && i < months.length) setTxnMonth(months[i]);
}
function setTxnMonthPart(part, v) {
  let [y, m] = txnActiveMonth.split('-');
  if (part === 'm') m = v;
  else {
    y = v;
    const inY = getAvailableMonths().filter(x => x.startsWith(y)).sort();
    if (inY.length && !inY.includes(`${y}-${m}`)) m = inY.reduce((b, x) => Math.abs(+x.slice(5) - +m) < Math.abs(+b.slice(5) - +m) ? x : b).slice(5);
  }
  setTxnMonth(`${y}-${m}`);
}

// Mes destino del modal "Nuevo movimiento" / edición: mes actual + próximos N meses futuros
// (a diferencia de getAvailableMonths(), que solo mira meses con transacciones ya cargadas).
function getTxnMonthOptions(futureCount = 6) {
  const now = new Date();
  const months = [];
  for (let i = 0; i <= futureCount; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);
  }
  return months;
}

// El "Mes destino" (con su semántica de gasto programado) solo aplica a gastos — los ingresos
// programados a futuro quedan fuera del alcance del spec. Oculta el campo cuando el Tipo es
// Ingreso, para no dejar que el usuario elija un mes que después se descarta en silencio.
// Usada hoy solo por el modal de edición (#editTxnMonth es un <select>, sigue existiendo).
function toggleTxnMonthField(fieldId, type) {
  const field = document.getElementById(fieldId);
  if (field) field.closest('.field').style.display = type === 'income' ? 'none' : '';
}

// Modal "Nuevo movimiento": sin selector de mes (ver revisión 2026-07-22 del spec) — el mes
// destino es siempre txnActiveMonth (la pestaña activa de Actividad). Este aviso de texto es
// el único indicio del mes destino cuando esa pestaña es futura; para income nunca dice
// "pendiente" porque los ingresos programados se aplican de inmediato (fuera de alcance).
function updateTxnMonthNotice() {
  const notice = document.getElementById('txnMonthNotice');
  if (!notice) return;
  if (_txnPayCardId()) { notice.style.display = 'none'; return; }   // compra con tarjeta: manda la fecha de la compra
  const now = new Date();
  const curMK = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const targetMonth = _txnMesCarga();
  if (targetMonth === curMK) {   // en pantalla puede estar el mes que se está cerrando: se aclara a dónde va
    notice.textContent = 'Se va a cargar con la fecha de hoy.';
    notice.style.display = txnActiveMonth === curMK ? 'none' : ''; return;
  }
  const type = document.getElementById('txnType')?.value;
  const [y, mo] = targetMonth.split('-');
  const lbl = CAL_MONTHS[+mo-1] + ' ' + y;
  notice.textContent = type === 'income'
    ? `Se va a cargar en ${lbl}.`
    : targetMonth < curMK ? `Se va a cargar en ${lbl} con fecha del día 1 · cuenta desde ahora, no queda pendiente.`
    : `Se va a cargar en ${lbl} · quedará pendiente hasta esa fecha.`;
  notice.style.display = '';
}

// currentMonth: mes ('YYYY-MM') que debe quedar seleccionado por defecto (ej. el mes destino
// ya guardado de una transacción existente al editar). Si no está entre las opciones futuras
// (ej. es un mes pasado), se agrega igual para no perder la selección real del movimiento.
function populateTxnMonthSelect(selId, currentMonth) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const curMK = getTxnMonthOptions()[0];
  let months = getTxnMonthOptions();
  if (currentMonth && !months.includes(currentMonth)) months = [currentMonth, ...months];
  sel.innerHTML = months.map(m => {
    const [y,mo] = m.split('-');
    const lbl = CAL_MONTHS[+mo-1] + ' ' + y;
    return `<option value="${m}">${lbl}${m===curMK?' (actual)':''}</option>`;
  }).join('');
  sel.value = currentMonth || curMK;
}

let activityListCollapsed = false;

function toggleActivityList() {
  activityListCollapsed = !activityListCollapsed;
  const list = document.getElementById('activityList');
  const icon = document.getElementById('activityCollapseIcon');
  if (list) list.classList.toggle('collapsed', activityListCollapsed);
  if (icon) icon.classList.toggle('collapsed', activityListCollapsed);
}

// Vista previa de un mes FUTURO: las compras con tarjeta y las partes de gastos repartidos todavía no existen como movimientos
// (materializeCardExpenses/materializeRepartos las crean recién cuando el mes llega), pero hay que poder verlas y abrirlas para
// moverlas. Devuelve filas solo para pintar (preview:true): NUNCA se guardan en S.transactions ni duplican un id que ya exista.
function _actFuturePreview(mk) {
  if (!window.CMTarjetas || !Array.isArray(S.transactions) || mk <= getActiveDate().slice(0, 7)) return [];
  const have = new Set(S.transactions.map(t => t && t.id));
  const out = [];
  (S.cardCharges || []).forEach(ch => {
    if (!ch || ch.cover || ch.mode === 'advance' || !ch.date) return;
    const sched = CMTarjetas.expenseSchedule(ch);
    sched.forEach((e, i) => {
      const id = `cc:${ch.id}:${e.month}`;
      if (e.month !== mk || have.has(id)) return;
      const base = ch.name || 'Compra con tarjeta';
      out.push({ id, preview: true, pending: true, date: `${e.month}-01`, name: sched.length > 1 ? `${base} (${i + 1}/${sched.length})` : base,
        type: 'expense', amount: e.amount, currency: 'ARS', accountId: null, category: ch.category || '', cardChargeId: ch.id,
        _open: `openEditCardCharge('${escHtml(ch.id)}')` });
    });
  });
  if (typeof repartoSchedule === 'function') (S.repartos || []).forEach(r => {
    if (!_repValid(r)) return;
    repartoSchedule(r).forEach(p => {
      const id = `rp:${r.id}:${p.month}`;
      if (p.month !== mk || have.has(id)) return;
      out.push({ id, preview: true, pending: true, date: `${p.month}-01`, name: _repPartName(r, p), type: 'expense', amount: p.amount,
        currency: 'ARS', accountId: r.accountId || null, category: r.category || '', repartoId: r.id, _open: `openReparto('${escHtml(r.id)}')` });
    });
  });
  return out;
}

function renderActivity() {
  if (!Array.isArray(S.transactions)) return; // estado aún no cargado (loadState es async; _sfMount puede llamar antes)
  applyPendingScheduledExpenses();
  cardsCatchUp();

  const months = getAvailableMonths();
  const now = new Date();
  const curMK = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;

  _txnMesAlDia();
  if (!months.includes(txnActiveMonth)) txnActiveMonth = curMK;

  // Month filter tabs (sección + espejo en el overlay de historial)
  const chipsHtml = _txnMonthPickerHtml(months);
  const filterEl = document.getElementById('txnMonthFilter');
  if (months.length > 1) { filterEl.style.display = ''; filterEl.innerHTML = chipsHtml; }
  else { filterEl.style.display = 'none'; }
  // Overlay de historial = archivo completo: muestra siempre todos los meses con datos.
  const histFilterEl = document.getElementById('txnHistMonthFilter');
  if (histFilterEl) histFilterEl.innerHTML = chipsHtml;

  const filtered = S.transactions.filter(t => t.date && t.date.startsWith(txnActiveMonth)).concat(_actFuturePreview(txnActiveMonth));

  // Summary
  let totalInc = 0, totalExp = 0;
  // Solo pesos: un movimiento en dólares no se suma a los pesos (se ve en la lista con su moneda). Un reintegro nunca es ingreso: el gasto de su compra suma neto (reintegros.js). El movimiento sigue en la lista (es plata que entró a la cuenta).
  filtered.forEach(t => { if (t.refundOf || t.type === 'cover' || (t.currency || 'ARS') !== 'ARS') return; if (t.type==='income') totalInc+=t.amount; else totalExp+=t.amount; });
  totalExp = Math.round((totalExp - _reintMes(txnActiveMonth).total) * 100) / 100;
  const bal = totalInc - totalExp;
  const sumRow = document.getElementById('txnSummaryRow');
  sumRow.style.display = filtered.length ? '' : 'none';
  cmDescifrar(document.getElementById('txnSumIncome'), '+'+fmtMoney(totalInc, 'ARS'));
  cmDescifrar(document.getElementById('txnSumExpense'), '-'+fmtMoney(totalExp, 'ARS'));
  const balEl = document.getElementById('txnSumBalance');
  cmDescifrar(balEl, (bal>=0?'+':'')+fmtMoney(Math.abs(bal), 'ARS'), { valor: bal });   // el texto negativo va sin '-': la dirección del destello sale de bal
  balEl.className = 'fin-summary-num '+(bal>=0?'text-ok':'text-danger');
  _varaActividad(filtered, totalInc, totalExp, bal);   // vara T2: gasto de cada día, LED y nota (presentación)

  // Transaction list — el filtro de categoría solo aplica acá (overlay de historial);
  // summary y chart de arriba siguen usando `filtered` (mes) sin categoría, ya que
  // esa porción también se ve desde la pestaña principal de Finanzas.
  const list = document.getElementById('activityList');
  const empty = document.getElementById('activityEmpty');
  const accMap = {};
  S.accounts.forEach(a => accMap[a.id] = a);
  // De dónde salió la plata: la cuenta, la tarjeta de la compra o "Prestamos amorcito". Sin medio de pago, queda vacío.
  const cardOf = {};
  (S.cardCharges || []).forEach(ch => { const c = ch && (S.cards || []).find(k => k.id === ch.cardId); if (c) cardOf[ch.id] = c; });
  const srcOf = (t) => {
    const acc = t.accountId ? accMap[t.accountId] : null;
    if (acc) return `${acc.icon || '🏦'} ${escHtml(acc.name)}`;
    if (t.accountId === 'prestamos_amorcito') return '💙 Prestamos amorcito';
    const card = t.cardChargeId ? cardOf[t.cardChargeId] : t.refundCardId ? (S.cards || []).find(k => k.id === t.refundCardId) : null;
    return card ? `💳 ${escHtml(card.name)}` : '';
  };

  let filteredForList = txnHistCatFilter ? filtered.filter(t => t.category === txnHistCatFilter) : filtered;
  if (txnHistVerdictFilter) filteredForList = filteredForList.filter(t => !t.preview);   // las de vista previa no tienen veredicto: quedan afuera de ese filtro
  if (txnHistVerdictFilter === 'none') filteredForList = filteredForList.filter(t => _pideMarca(t) && !t.verdict);
  else if (txnHistVerdictFilter) filteredForList = filteredForList.filter(t => t.verdict === txnHistVerdictFilter);
  const cardSel = document.getElementById('txnHistCardSel');
  const cardsAll = Array.isArray(S.cards) ? S.cards : [];
  if (txnHistCardFilter && !cardsAll.some(c => c.id === txnHistCardFilter)) txnHistCardFilter = '';
  if (cardSel) {
    cardSel.style.display = cardsAll.length ? '' : 'none';
    cardSel.innerHTML = '<option value="">Todas las tarjetas</option>' + cardsAll.map(c => `<option value="${escHtml(c.id)}">💳 ${escHtml(c.name)}</option>`).join('');
    cardSel.value = txnHistCardFilter;
  }
  if (txnHistCardFilter) filteredForList = filteredForList.filter(t => (t.cardChargeId && cardOf[t.cardChargeId] && cardOf[t.cardChargeId].id === txnHistCardFilter) || t.refundCardId === txnHistCardFilter);
  if (txnHistSort === 'amount') filteredForList = [...filteredForList].sort((a, b) => (+b.amount || 0) - (+a.amount || 0));

  // Total recortable del mes: solo ARS (mismo criterio que getMonthlyExpenses) para no
  // sumar monedas distintas en un solo número. Se calcula sobre `filtered` (el mes entero),
  // no sobre la lista filtrada, así el número no cambia al filtrar por categoría.
  const vmHost = document.getElementById('ov-historial-host');
  if (vmHost) _vmPrepara(vmHost);   // maqueta T3 pieza 6 (Movimientos): solo presentación de la lista
  const badTotEl = document.getElementById('txnHistBadTotal');
  if (badTotEl) {
    const badTot = filtered
      .filter(t => t.type === 'expense' && t.verdict === 'bad' && t.currency === 'ARS')
      .reduce((s, t) => s + (+t.amount || 0), 0);
    const gastadoArs = filtered.filter(t => t.type === 'expense' && t.currency === 'ARS').reduce((s, t) => s + (+t.amount || 0), 0);
    badTotEl.style.display = badTot ? '' : 'none';
    _vmRec(badTotEl, badTot, gastadoArs);
  }
  _vmSinMarca(filtered, filteredForList);
  const vmSub = document.getElementById('vmSub');
  if (vmSub) vmSub.textContent = `${_ccMonthLabel(txnActiveMonth).replace(/^./, c => c.toUpperCase())} · ${txnHistSort === 'amount' ? 'de mayor a menor monto' : 'lo más nuevo arriba'}`;
  // La entrada animada de las filas corre al abrir o al cambiar de mes/filtro; los repintados por un cambio de datos quedan quietos (sin parpadeo).
  const vmSig = [txnActiveMonth, txnHistSort, txnHistCatFilter, txnHistVerdictFilter, txnHistCardFilter].join('|'), vmVisible = !!vmHost && vmHost.offsetParent !== null;
  const vmNuevo = !vmVisible || vmSig !== _vmSig;
  if (vmNuevo) _vmT = performance.now();
  const vmQuieto = !vmNuevo && performance.now() - _vmT > 2500;
  _vmSig = vmVisible ? vmSig : '';
  if (vmHost) vmHost.classList.toggle('vm-still', vmQuieto);

  const colHdr = document.getElementById('activityColHdr');
  if (!filteredForList.length) {
    list.innerHTML=''; empty.classList.remove('hidden'); _vmVacio(empty, filtered.length > 0);
    if (colHdr) colHdr.style.display = 'none';
  } else {
    empty.classList.add('hidden');
    if (colHdr) colHdr.style.display = '';
    list.innerHTML = _vmLista(filteredForList, srcOf);
  }

  // Expense chart
  renderTxnChart(filtered);
  renderGastoAcumulado();
  if (typeof renderComprometido === 'function') renderComprometido();   // "Ya comprometido" en meses futuros (reparto-gastos.js)

  // "Ver historial →" en la sección (abre el overlay que aloja la lista)
  const verHistBtn = document.getElementById('verHistorialBtn');
  if (verHistBtn) verHistBtn.style.display = S.transactions.length ? '' : 'none';

}

// ── Movimientos (maqueta aprobada T3, pieza 6): la lista del historial con luz. Solo presentación: lee lo que renderActivity ya filtró. Estilos: finanzas-vara.css, prefijo vm-. ──
let _vmSig = '', _vmT = 0;
const _VM_DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const _VM_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H3V10zM7 10l4-8a3 3 0 013 3v4h6a2 2 0 012 2.3l-1.4 8A2 2 0 0118.6 21H7"/></svg>';
const _VM_DN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V3h4v11zM17 14l-4 8a3 3 0 01-3-3v-4H4a2 2 0 01-2-2.3l1.4-8A2 2 0 015.4 3H17"/></svg>';
const _VM_EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
// La estructura del historial (en secciones-fab.js) se reordena una sola vez: la lista pasa a ser una pieza con esquinas HUD, barrido, encabezado y los filtros adentro.
function _vmPrepara(host) {
  if (host.dataset.vm) return; host.dataset.vm = '1'; host.classList.add('vm');
  host.insertAdjacentHTML('afterbegin', '<i class="vm-hc tl" aria-hidden="true"></i><i class="vm-hc tr" aria-hidden="true"></i><i class="vm-hc bl" aria-hidden="true"></i><i class="vm-hc br" aria-hidden="true"></i><i class="vm-scan" aria-hidden="true"></i>'
    + `<div class="vm-head"><span class="vm-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/></svg></span>
      <div class="vm-ttl"><span class="vm-title">Movimientos</span><small id="vmSub"></small></div>
      <button type="button" class="vm-btn" onclick="openModal('modal-add-txn')">+ Movimiento</button>
      <button type="button" class="vm-ibtn" id="vmFold" aria-label="Plegar los movimientos" aria-expanded="${!activityListCollapsed}" onclick="toggleActivityList();this.setAttribute('aria-expanded',String(!activityListCollapsed))"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button></div>`);
  const filtros = document.querySelector('.txn-hist-filters');
  if (filtros) host.querySelector('.vm-head').after(filtros);
  const viejo = document.getElementById('txnHistBadTotal');   // el total recortable pasa a ser un botón que filtra solo los recortables
  if (viejo) {
    const b = document.createElement('button'); b.type = 'button'; b.id = 'txnHistBadTotal'; b.className = 'vm-rec'; b.title = 'Ver solo los recortables'; b.style.display = 'none';
    b.addEventListener('click', () => { setTxnHistVerdict(txnHistVerdictFilter === 'bad' ? '' : 'bad'); if (typeof _sfPopulateHistCatFilter === 'function') _sfPopulateHistCatFilter(); });
    viejo.replaceWith(b);
    const s = document.createElement('button'); s.type = 'button'; s.id = 'txnSinMarca'; s.className = 'vm-sm'; s.title = 'Ver los gastos sin marca de este mes'; s.style.display = 'none';
    s.addEventListener('click', () => {
      if (s.dataset.mes) { txnHistCatFilter = txnHistCardFilter = ''; txnHistVerdictFilter = 'none'; setTxnMonth(s.dataset.mes); if (typeof _sfPopulateHistCatFilter === 'function') _sfPopulateHistCatFilter(); return; }   // este mes está completo: al que falta
      if (txnHistVerdictFilter !== 'none' && s.classList.contains('ok')) return;   // no falta ninguno
      if (txnHistVerdictFilter !== 'none') txnHistCatFilter = txnHistCardFilter = '';   // con otro filtro puesto quedarían sin marca escondidos
      setTxnHistVerdict(txnHistVerdictFilter === 'none' ? '' : 'none'); if (typeof _sfPopulateHistCatFilter === 'function') _sfPopulateHistCatFilter();
    });
    b.before(s);
  }
  const vacio = document.getElementById('activityEmpty'); if (vacio) vacio.classList.add('vm-empty');
}
// Los que se marcan: ni inversión o ingresos (categorías excluidas) ni la plata que pasa a un fondo.
const _pideMarca = t => t.type === 'expense' && !_BUDGET_EXCLUDED_CATS.includes(t.category) && !String(t.id).startsWith('pf_');
// «Sin marca · N»: los gastos del mes a la vista que faltan marcar. Con otro filtro puesto dice cuántos de esos se ven («2 de 4»); con el mes
// completo, cuántos faltan en el último mes anterior que tenga, y lleva ahí. «Todo marcado» solo si no falta ninguno. sin-marca-no-miente
function _vmSinMarca(mes, lista) {
  const b = document.getElementById('txnSinMarca'); if (!b) return;
  const gastos = mes.filter(t => _pideMarca(t) && !t.preview), n = gastos.filter(t => !t.verdict).length, tope = getActiveDate().slice(0, 7);
  const otros = n ? [] : S.transactions.filter(t => t.date && !t.pending && _pideMarca(t) && !t.verdict).map(t => t.date.slice(0, 7)).filter(m => m !== txnActiveMonth && m <= tope).sort();
  const falta = otros[otros.length - 1] || '', ver = n && txnHistVerdictFilter === 'none' ? lista.length : n;
  const txt = falta ? `${otros.filter(m => m === falta).length === 1 ? 'Falta' : 'Faltan'} ${otros.filter(m => m === falta).length} en ${_ccMonthLabel(falta).toLowerCase()}` : !n ? '✓ Todo marcado' : ver < n ? `Sin marca · ${ver} de ${n}` : `Sin marca · ${n}`;
  b.dataset.mes = falta;
  b.title = falta ? 'Este mes está completo. Ver los que faltan' : 'Ver los gastos sin marca de este mes';
  b.style.display = gastos.length || falta ? '' : 'none';
  b.setAttribute('aria-pressed', String(txnHistVerdictFilter === 'none'));
  b.classList.toggle('ok', !n && !falta);
  if (b.textContent !== txt) b.textContent = txt;
}
// «Recortable»: monto en ARS con el medidor de cuánto pesa sobre lo gastado. Se repinta solo si cambió el dato (así el LED no vuelve a encenderse en cada repintado).
function _vmRec(el, badTot, gastado) {
  el.setAttribute('aria-pressed', String(txnHistVerdictFilter === 'bad'));
  const sig = badTot + '|' + gastado; if (el.dataset.sig === sig) return;
  const prev = +el.dataset.v || 0; el.dataset.sig = sig; el.dataset.v = badTot;
  const p = gastado > 0 ? Math.min(1, badTot / gastado) : 0;
  el.innerHTML = `<span class="vm-rt">${_VM_DN}Recortable: <b>${escHtml(fmtMoney(badTot, 'ARS'))}</b></span><span class="vm-rp">${gastado > 0 ? Math.round(p * 100) + ' % de lo gastado' : ''}</span>`
    + _varaLed(p, 30, '#FF3358', 'tint').replace(/aria-label="[^"]*"/, 'aria-label="Recortable sobre lo gastado"');
  if (badTot !== prev) _vaContar(el.querySelector('b'), badTot);
}
function _vmVacio(el, hayFiltro) {
  const mes = _ccMonthLabel(txnActiveMonth).split(' ')[0].toLowerCase();
  el.innerHTML = `<svg class="vm-ei" viewBox="0 0 64 64" aria-hidden="true"><circle class="rg" cx="32" cy="32" r="22"/><circle class="rr" cx="32" cy="32" r="28"/><path class="pl" d="M24 20v24M24 44l-5-5M24 44l5-5M40 44V20M40 20l-5 5M40 20l5 5"/></svg>
    <div><b>${hayFiltro ? 'Ningún movimiento coincide con estos filtros' : `Todavía no hay movimientos en ${escHtml(mes)}`}</b>
    <p>${hayFiltro ? 'Probá con otra categoría o tarjeta, o volvé a «Todos los gastos».' : 'Cada gasto o ingreso que cargues aparece acá. Marcá con el pulgar abajo los gastos que podrías recortar y arriba se suma cuánto es.'}</p>
    ${hayFiltro ? '' : '<button type="button" class="vm-btn" onclick="openModal(\'modal-add-txn\')">+ Movimiento</button>'}</div>`;
}
function _vmDiaLabel(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return y ? `${_VM_DIAS[new Date(y, m - 1, d).getDay()]} ${d} ${_CC_MES3[m - 1]}` : '';
}
function _vmLista(items, srcOf) {
  const porFecha = txnHistSort !== 'amount';
  const orden = porFecha ? items.map((t, i) => [t, i]).sort((a, b) => String(b[0].date).localeCompare(String(a[0].date)) || a[1] - b[1]).map(x => x[0]) : items;
  const mx = {};   // el gasto más grande de cada moneda: el peso de cada fila se mide contra su propia moneda, nunca mezcladas
  orden.forEach(t => { if (t.type === 'expense') { const c = t.currency || ''; mx[c] = Math.max(mx[c] || 0, +t.amount || 0); } });
  const grupos = [];
  if (porFecha) {
    orden.forEach(t => { const g = grupos[grupos.length - 1]; if (g && g.fecha === t.date) g.filas.push(t); else grupos.push({ fecha: t.date, filas: [t] }); });
    grupos.forEach(g => g.filas.forEach(r => {   // el reintegro va justo debajo de su compra (si es del mismo día)
      if (!r.refundOf) return; const i = g.filas.indexOf(r), j = g.filas.findIndex(p => p.id === r.refundOf);
      if (j >= 0 && i !== j + 1) { g.filas.splice(i, 1); g.filas.splice(g.filas.findIndex(p => p.id === r.refundOf) + 1, 0, r); }
    }));
  } else grupos.push({ fecha: null, filas: orden });
  const gastoDia = g => g.filas.reduce((s, t) => s + (t.type === 'expense' && t.currency === 'ARS' ? (+t.amount || 0) : 0), 0);
  const maxDia = Math.max(1, ...grupos.map(gastoDia));
  let k = 0;
  return grupos.map(g => {
    let cab = '';
    if (g.fecha !== null) {
      const net = {}; g.filas.forEach(t => { if (t.type === 'cover') return; const c = t.currency || ''; net[c] = Math.round(((net[c] || 0) + (t.type === 'expense' ? -1 : 1) * (+t.amount || 0)) * 100) / 100; });
      const prog = g.filas.every(t => t.pending || t.preview);
      cab = `<div class="vm-dg" role="presentation"><span class="vm-dl">${escHtml(_vmDiaLabel(g.fecha))}</span>${prog ? '<span class="vm-tag"><i class="vm-dot"></i>programado</span>' : ''}<span class="ln"></span>`
        + _varaLed(gastoDia(g) / maxDia, 8, '#FF3358', 'thin tint').replace(/aria-label="[^"]*"/, 'aria-label="Gastado ese día"')
        + Object.entries(net).map(([c, v]) => `<span class="vm-dn">${v < 0 ? '−' : v > 0 ? '+' : ''}${escHtml(fmtMoney(Math.abs(v), c))}</span>`).join('') + '</div>';
    }
    return cab + g.filas.map((t, i) => _vmFila(t, srcOf, mx, Math.min(k++, 14), g.filas[i - 1])).join('');
  }).join('');
}
function _vmFila(t, srcOf, mx, k, prev) {
  const exp = t.type === 'expense', cv = t.type === 'cover', cat = getCatInfo(t.category, t.type), src = srcOf(t), cur = t.currency || '';   // cv: gasto de cuenta que cubre otra persona (sale de la cuenta, no es gasto)
  const rf = !!t.refundOf, cut = t.verdict === 'bad', ac = cv ? 'var(--warn)' : rf || (!exp && !t.category) ? '#10E07C' : _varaCatColor(t.category);
  const cls = (rf ? ' rf' : '') + (rf && prev && prev.id === t.refundOf ? ' rfh' : '') + (cut ? ' cut' : '') + (t.pending ? ' pnd' : '');
  const chip = t.category && !rf ? `<span class="vm-cc"><i></i>${escHtml(cat.label)}</span>` : '';
  const marcas = (t.pending ? '<span class="txn-pending-badge vm-tag">Pendiente</span>' : '') + (rf ? '<span class="vm-cc vm-cc-rf"><i></i>Reintegro</span>' : '');
  const vd = exp && !t.preview
    ? `<span class="vm-vd" role="group" aria-label="¿Valió la pena?"><button type="button" class="g" onclick="toggleTxnVerdict('${t.id}','good')" title="Gasto que vale la pena" aria-label="Marcar como gasto que vale la pena" aria-pressed="${t.verdict === 'good'}">${_VM_UP}</button><button type="button" class="b" onclick="toggleTxnVerdict('${t.id}','bad')" title="Gasto recortable" aria-label="Marcar como gasto recortable" aria-pressed="${t.verdict === 'bad'}">${_VM_DN}</button></span>`
    : '<span class="vm-novd"></span>';
  const w = exp && mx[cur] > 0 ? Math.max(1, Math.round((+t.amount || 0) / mx[cur] * 6)) : 0;
  const peso = exp ? `<span class="vm-wt" aria-hidden="true">${Array.from({ length: 6 }, (_, i) => `<i class="${i < w ? 'on' : ''}" style="--i:${i}"></i>`).join('')}</span>` : '';
  return `<div class="activity-row vm-r${cls}" style="--ac:${escHtml(ac)};--k:${k}${t.preview ? ';cursor:pointer' : ''}"${t.preview ? ` data-preview="1" onclick="${t._open}"` : ''}>
    <span class="act-icon vm-ti" aria-hidden="true">${escHtml(rf ? '↩' : cv ? '🤝' : cat.icon || (exp ? '🔴' : '💚'))}</span>
    <div class="act-info vm-in">
      <div class="act-name vm-nm">${escHtml(t.name)}${chip}${marcas}${typeof repBadgeHtml === 'function' ? repBadgeHtml(t) : ''}</div>
      <div class="act-date vm-sub">${fmtDate(t.date)}${src ? ` <span>· ${src}</span>` : ''}</div>
    </div>
    ${vd}
    <div class="act-amount ${t.type} vm-am"><b class="${exp ? 'out' : cv ? 'cv' : 'in'}"${cv ? ' style="color:var(--warn)"' : ''}>${exp || cv ? '−' : '+'}${escHtml(fmtMoney(t.amount, t.currency))}</b>${_actTagsHtml(t)}${peso}</div>
    <button type="button" class="vm-ibtn" onclick="${t.preview ? `event.stopPropagation();${t._open}` : `openEditTxn('${t.id}')`}" title="Editar" aria-label="Editar ${escHtml(t.name)}">${_VM_EDIT}</button>
  </div>`;
}

// Monto corto para los medidores de la vara T2 (ARS 168 k / ARS 1,5 M). Solo presentación.
function _varaShort(n, sign) {
  const a = Math.abs(n), s = n < 0 ? '−' : sign && n > 0 ? '+' : '', nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  return s + 'ARS ' + (a >= 1e6 ? nf.format(a / 1e6) + ' M' : a >= 1e3 ? new Intl.NumberFormat('es-AR').format(Math.round(a / 1e3)) + ' k' : new Intl.NumberFormat('es-AR').format(Math.round(a)));
}
// ── Actividad (maqueta aprobada T6, variante A con la lista de B): tres cifras con LED y barra divergente + dona holográfica con el reparto del gasto y, al lado, la lista (ícono con luz, LED de peso, monto y %). ──
// Solo presentación: lee lo que renderActivity ya suma (ingresos, gastos y balance) y el gasto por categoría neto de reintegros. Estilos: finanzas-vara.css, prefijo vy-.
// Motor de dibujo propio (el de Mínimo fijo se limpia al pintar el Presupuesto y el de Acumulado al pintar el Historial): un rAF a ~30 fps, quieto con prefers-reduced-motion, pestaña oculta o fuera de pantalla.
let _vyCv = [], _vyRaf = 0, _vyLast = 0, _vyObs = [], _vySig = '';
function _vyLimpiar() { cancelAnimationFrame(_vyRaf); _vyRaf = 0; _vyObs.forEach(o => o.disconnect()); _vyObs = []; _vyCv = []; }
function _vyFrame(now) {
  _vyRaf = 0; const run = _vyCv.filter(o => o.vis && o.cv.isConnected);
  if (_vaRM() || document.hidden || !run.length) return;
  const dt = (now - _vyLast) / 1000; if (dt < .03) { _vyRaf = requestAnimationFrame(_vyFrame); return; }
  _vyLast = now; run.forEach(o => { if (o.x) { o.t += Math.min(.05, dt); o.draw(o.t); } }); _vyRaf = requestAnimationFrame(_vyFrame);
}
function _vyKick() { if (!_vyRaf && !_vaRM() && _vyCv.length) { _vyLast = performance.now(); _vyRaf = requestAnimationFrame(_vyFrame); } }
document.addEventListener('visibilitychange', _vyKick);
function _vyReg(o, quieto) {
  o.t = _vaRM() ? 99 : quieto ? 4 : 0; o.vis = true; _vyCv.push(o); if (_vaSize(o)) o.draw(o.t);
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { o.vis = es[es.length - 1].isIntersecting; _vyKick(); }); io.observe(o.cv); _vyObs.push(io); }
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (o.cv.clientWidth !== o.W && _vaSize(o)) o.draw(o.t); }); ro.observe(o.cv); _vyObs.push(ro); }
}
// Las tres cifras de arriba: LED de ingresos lleno, gastos contra ingresos y balance divergente (centro = 0). Las esquinas HUD y el barrido de la tarjeta se ponen una sola vez.
function _varaActividad(filtered, totalInc, totalExp, bal) {
  const card = document.getElementById('activity-card'); if (!card) return;
  if (!card.querySelector('.vy-hc')) card.insertAdjacentHTML('beforeend', '<i class="vy-hc tl" aria-hidden="true"></i><i class="vy-hc tr" aria-hidden="true"></i><i class="vy-hc bl" aria-hidden="true"></i><i class="vy-hc br" aria-hidden="true"></i><i class="vy-scan" aria-hidden="true"></i>');
  // Si el medidor no cambió no se vuelve a armar: así el encendido de los LED no se repite en cada repintado.
  const poner = (id, html) => { const el = document.getElementById(id), st = el && el.closest('.fin-summary-stat'); if (!st || st.dataset.vyLed === html) return; st.dataset.vyLed = html; st.querySelectorAll('.vt-led,.vt-dv').forEach(n => n.remove()); st.insertAdjacentHTML('beforeend', html); };
  poner('txnSumIncome', _varaLed(totalInc > 0 ? 1 : 0, 14, 'var(--ok)'));
  poner('txnSumExpense', _varaLed(totalInc > 0 ? totalExp / totalInc : (totalExp > 0 ? 1 : 0), 14, 'var(--danger)'));
  const w = totalInc > 0 ? Math.min(50, Math.abs(bal) / totalInc * 50) : (bal ? 50 : 0);
  poner('txnSumBalance', `<div class="vt-dv" role="img" aria-label="${bal < 0 ? 'Abajo' : 'Arriba'} de cero"><i class="vy-tk" style="left:25%"></i><i class="vy-tk" style="left:75%"></i><span class="${bal < 0 ? 'neg' : 'pos'}" style="width:${w.toFixed(1)}%"></span></div>`);
}

// «En qué se fue»: la dona con el reparto del gasto del mes y la lista de categorías. Mismo cálculo de siempre: gasto por categoría neto de reintegros (reintegros.js).
function renderTxnChart(transactions) {
  const wrap = document.getElementById('txnChartWrap');
  if (!wrap) return;
  wrap.style.display = ''; wrap.style.height = '';
  const abierto = !!wrap.querySelector('details.vy-o[open]');   // «Otras N categorías» desplegado: sobrevive al repintado

  const byCat = {};
  transactions.filter(t => t.type === 'expense' && (t.currency || 'ARS') === 'ARS').forEach(t => { const k = t.category || 'other'; byCat[k] = (byCat[k] || 0) + t.amount; });
  _reintRestar(byCat, txnActiveMonth);   // el reintegro resta del gasto de su categoría (reintegros.js)
  const sorted = Object.entries(byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((a, [, v]) => a + v, 0);

  const nombre = k => { const c = TXN_CATEGORIES[k]; return c ? c.icon + ' ' + c.label : 'Sin categoría'; };
  const item = ([k, v]) => { const c = TXN_CATEGORIES[k]; return { n: nombre(k), lb: c ? c.label : 'Sin categoría', ic: c ? c.icon : '·', c: _vxCol(_varaCatColor(k)), real: v }; };
  // Las 5 que más pesan + «Otras N categorías» con el resto (una sola categoría sobrante se muestra sola: «Otras 1 categorías» no existe).
  let top = sorted, resto = [];
  if (sorted.length > 6) { top = sorted.slice(0, 5); resto = sorted.slice(5); }
  const T = top.map(item);
  if (resto.length) T.push({ rest: resto.map(item), n: `Otras ${resto.length} categorías`, c: '#8BA5C0', real: resto.reduce((a, [, v]) => a + v, 0) });
  const pct = v => Math.round(v / total * 100), mx = Math.max(...T.map(c => c.real), 1);
  const mes = escHtml(_ccMonthLabel(txnActiveMonth).toLowerCase()), E = !total, sinMov = !transactions.length;

  const row = (c, i) => {
    const tit = escHtml(`${c.n}: ${fmtMoney(c.real, 'ARS')}`);
    const ico = `<span class="vy-i" style="--ac:${escHtml(c.c)}" aria-hidden="true">${c.rest ? '+' + c.rest.length : escHtml(c.ic)}</span>`;
    const nom = c.rest ? `<span class="vy-n">${escHtml(c.n)}<span class="vy-mas"><span class="x1">ver ›</span><span class="x2">ocultar ‹</span></span></span>` : `<span class="vy-n">${escHtml(c.lb)}</span>`;
    const led = _varaLed(c.real / mx, 18, escHtml(c.c), 'thin tint');
    const val = `<span class="vy-v"><b data-vf-n="${Math.round(c.real)}" data-vf-key="vy-r${i}">${escHtml(_vaMoneda(c.real))}</b><small>${pct(c.real)} %</small></span>`;
    const cls = 'vy-r' + (i === 0 ? ' top' : ''), st = `style="--k:${i};--ac:${escHtml(c.c)}" data-ci="${i}" data-monto="${c.real}"`;
    return c.rest
      ? `<details class="vy-o"><summary class="${cls}" ${st} title="${tit}">${ico}${nom}${led}${val}</summary><div class="vy-ol">${c.rest.map(r => `<div style="--lc:${escHtml(r.c)}" title="${escHtml(`${r.n}: ${fmtMoney(r.real, 'ARS')}`)}"><i></i><span>${escHtml(r.n)}</span><b>${escHtml(_vaMoneda(r.real))}</b></div>`).join('')}</div></details>`
      : `<div class="${cls}" ${st} title="${tit}">${ico}${nom}${led}${val}</div>`;
  };
  const cuantas = sorted.length === 1 ? '1 categoría' : sorted.length + ' categorías';
  const sec = `<div class="vy-sec"><h4>En qué se fue <small>% del gasto</small></h4><span class="vy-ln"></span>${E ? '' : `<span class="vy-eqt">${cuantas}</span>`}</div>`;
  const ring = `<div class="vy-ring"><canvas id="vyCv" role="img" aria-label="${E ? 'Sin gastos todavía' : `Dona: reparto del gasto de ${mes} por categoría`}"></canvas>
      <div class="vy-ctr">${E ? '<b>$0</b><span>sin gastos</span>' : `<b data-vf-n="${Math.round(total)}" data-vf-key="vy-tot">${escHtml(_vaMoneda(total))}</b><span>gastado</span>`}</div><div class="vx-tip vy-tip"></div></div>`;
  const vacioBox = `<div class="vy-empty"><svg class="vy-ei" viewBox="0 0 64 64" aria-hidden="true"><circle class="rg" cx="32" cy="32" r="22"/><circle class="rr" cx="32" cy="32" r="28"/><path class="pl" d="M16 36h8l4-10 6 18 4-8h10"/></svg>
      <div><b>Todavía no hay movimientos en ${mes}</b><p>Cargá el primero con «+ Movimiento». Acá vas a ver lo que entró, lo que salió, el balance y la dona con en qué se fue.</p></div></div>`;
  const nada = `<p class="vy-eqe">${sinMov ? '' : `Todavía no hay gastos en ${mes}. `}La dona reparte lo que gastes por categoría; al lado, la lista con el monto y el % de cada una, de la que más pesa a la que menos.</p>`;
  wrap.innerHTML = `<div class="vy">${sinMov ? vacioBox : ''}${sec}<div class="vy-dl${E ? ' vy-nada' : ''}">${ring}${E ? nada : `<div class="vy-eq">${T.map(row).join('')}</div>`}</div></div>`;
  if (abierto) { const d = wrap.querySelector('details.vy-o'); if (d) d.open = true; }

  // Anillo LED: un tramo por categoría. Repintado sin cambios (cualquier guardado): no vuelve a encenderse desde cero.
  const root = wrap.querySelector('.vy'), cv = root.querySelector('#vyCv');
  _vyLimpiar();
  const cats = E ? [] : T.map(c => ({ n: c.n, c: _vaRgb(c.c), real: c.real, rest: !!c.rest }));
  const sig = JSON.stringify([E, cats.map(c => [c.n, c.c, Math.round(c.real * 100)])]), visible = cv.clientWidth >= 20, quieto = visible && sig === _vySig;
  if (visible) _vySig = sig;
  root.classList.toggle('vy-still', quieto);
  const o = _vxAnillo(cv, cats, E ? 0 : 1, (ct, TOT) => `<b>${escHtml(ct.n)}</b><br>${escHtml(fmtMoney(ct.real, 'ARS'))} · ${Math.round(ct.real / TOT * 100)} % del gasto`);
  _vyReg(o, quieto);
  // Pasar por una fila ilumina su tramo de la dona.
  root.querySelectorAll('[data-ci]').forEach(r => {
    r.addEventListener('pointerenter', () => { o.hv = +r.dataset.ci; r.classList.add('hl'); if (_vaRM() && o.x) o.draw(o.t); });
    r.addEventListener('pointerleave', () => { o.hv = -1; r.classList.remove('hl'); if (_vaRM() && o.x) o.draw(o.t); });
  });
  _vfCount(root);
}

// ── Acumulado de gastos (pestaña Historial del overlay Presupuesto) ──
// Ventanas: últimos N meses calendario contando el mes en curso, y YTD (enero → mes en curso).
// Solo gastos en ARS y sin los programados pendientes (aún no ocurrieron), igual que el resto del historial.
let gaccPeriod = 6;   // 3 | 6 | 9 | 12 | 'ytd'
const GACC_PERIODS = [[3, '3M'], [6, '6M'], [9, '9M'], [12, '12M'], ['ytd', 'YTD']];
function setGaccPeriod(p) { gaccPeriod = p === 'ytd' ? 'ytd' : +p; renderGastoAcumulado(); }
function _gaccKeys(p) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const n = p === 'ytd' ? m + 1 : p;
  const keys = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(y, m - i, 1); keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  return keys;
}
// ── Acumulado de gastos (maqueta aprobada T3, pieza 5): anillo LED holográfico + barras LED con trazo de luz + tabla con LED. Solo presentación: lee lo que ya suma renderGastoAcumulado. ──
// Motor de dibujo propio (un solo rAF a ~30 fps; quieto con prefers-reduced-motion, pestaña oculta o fuera de pantalla). Estilos: finanzas-vara.css, prefijo va-.
let _vaCv = [], _vaRaf = 0, _vaLast = 0, _vaObs = [];
const _vaRM = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const _vaEase = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3);
const _vaFlick = (u, i) => { if (u <= 0) return 0; if (u >= .7) return 1; const h = Math.sin(u * 90 + i * 12.9898) * 43758.5453; return (h - Math.floor(h)) > .5 ? 1 : .18; };
const _vaA = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;
function _vaRgb(s) {
  s = String(s || ''); let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, n >> 8 & 255, n & 255]; }
  m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s); return m ? [+m[1], +m[2], +m[3]] : [139, 165, 192];
}
const _vaMoneda = v => _varaShort(v).replace('ARS ', '$');
const _vaTop = v => v > 0 ? _varaShort(v).replace('ARS ', '') : '—';   // etiqueta sobre cada barra: «1,3 M», «711 k»; sin gasto, «—» (en el lienzo no se dibuja)
function _vaLimpiar() { cancelAnimationFrame(_vaRaf); _vaRaf = 0; _vaObs.forEach(o => o.disconnect()); _vaObs = []; _vaCv = []; }
function _vaSize(o) {
  const w = o.cv.clientWidth; if (w < 20) return false; const h = o.h(w), d = Math.min(2, window.devicePixelRatio || 1);
  o.W = w; o.H = h; o.cv.style.height = h + 'px'; o.cv.width = Math.round(w * d); o.cv.height = Math.round(h * d); o.x = o.cv.getContext('2d'); o.x.setTransform(d, 0, 0, d, 0, 0); return true;
}
function _vaFrame(now) {
  _vaRaf = 0; const run = _vaCv.filter(o => o.vis && o.cv.isConnected);
  if (_vaRM() || document.hidden || !run.length) return;
  const dt = (now - _vaLast) / 1000; if (dt < .03) { _vaRaf = requestAnimationFrame(_vaFrame); return; }
  _vaLast = now; run.forEach(o => { if (o.x) { o.t += Math.min(.05, dt); o.draw(o.t); } }); _vaRaf = requestAnimationFrame(_vaFrame);
}
function _vaKick() { if (!_vaRaf && !_vaRM() && _vaCv.length) { _vaLast = performance.now(); _vaRaf = requestAnimationFrame(_vaFrame); } }
document.addEventListener('visibilitychange', _vaKick);
function _vaReg(o) {
  o.t = _vaRM() ? 99 : 0; o.vis = true; _vaCv.push(o); if (_vaSize(o)) o.draw(o.t);
  if (window.IntersectionObserver) { const io = new IntersectionObserver(es => { o.vis = es[es.length - 1].isIntersecting; _vaKick(); }); io.observe(o.cv); _vaObs.push(io); }
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (o.cv.clientWidth !== o.W && _vaSize(o)) o.draw(o.t); }); ro.observe(o.cv); _vaObs.push(ro); }
}
// Anillo LED: bloques por categoría, anillos que giran, encendido con parpadeo y aberración de color. cats = [{ n, c:[r,g,b], real }]
function _vaAnillo(cv, cats, tipF) {
  const wrap = cv.parentElement, tip = wrap.querySelector('.va-tip');
  const TOT = cats.reduce((s, c) => s + c.real, 0) || 1, NC = 60, TAU = Math.PI * 2, S0 = -Math.PI / 2, lit = NC, owner = []; let acc = 0, k = 0; const ends = cats.map(c => (acc += c.real) / TOT);
  for (let i = 0; i < lit; i++) { const f = (i + .5) / lit; while (k < cats.length - 1 && ends[k] < f) k++; owner[i] = k; }
  const o = { cv, h: w => w, hv: -1 };
  o.draw = t => {
    const c = o.x, W = o.W, cx = W / 2, cy = W / 2, RO = W * .44, rm = _vaRM(); c.clearRect(0, 0, W, W);
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, RO * 1.25); g.addColorStop(0, 'rgba(0,158,106,.16)'); g.addColorStop(1, 'rgba(0,158,106,0)'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, RO * 1.25, 0, TAU); c.fill();
    const ra = rm ? 1 : _vaFlick(t - .15, 3);
    c.save(); c.translate(cx, cy); c.globalAlpha = ra; c.lineWidth = 1.4;
    c.rotate(t * .4); c.setLineDash([RO * .2, RO * .065]); c.strokeStyle = 'rgba(61,232,255,.65)'; c.beginPath(); c.arc(0, 0, RO * 1.07, 0, TAU); c.stroke();
    c.rotate(-t * .95); c.lineWidth = 1; c.setLineDash([RO * .73, RO * .25, RO * .08, RO * .25]); c.strokeStyle = 'rgba(43,214,154,.6)'; c.beginPath(); c.arc(0, 0, RO * 1.12, 0, TAU); c.stroke();
    c.rotate(t * .25); c.setLineDash([3, 6]); c.strokeStyle = 'rgba(124,255,178,.45)'; c.beginPath(); c.arc(0, 0, RO * .6, 0, TAU); c.stroke();
    c.restore(); c.setLineDash([]);
    c.save(); c.globalAlpha = ra * .5; c.strokeStyle = 'rgba(139,165,192,.8)'; c.lineWidth = 1;
    for (let i = 0; i < 40; i++) { const a = S0 + i / 40 * TAU, r1 = RO * .66, r0 = r1 - (i % 10 === 0 ? 6 : i % 5 === 0 ? 4 : 2); c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.stroke(); }
    c.restore();
    const step = TAU / NC, gap = .012, rI = RO * .72, rO = RO, th = rO - rI;
    const cells = (dx, mode) => { for (let i = 0; i < NC; i++) {
      const ci = owner[i], col = cats[ci].c, f = rm ? 1 : _vaFlick(t - .35 - i * (1.3 / NC), i); if (f <= 0) continue;
      const a0 = S0 + i * step + gap, a1 = S0 + (i + 1) * step - gap, chase = rm ? 1 : .78 + .22 * Math.sin(t * 3 - i * .6);
      const hl = o.hv < 0 ? 1 : ci === o.hv ? 1.15 : .35;
      for (let row = 0; row < 2; row++) { const ro = row ? rO - th * .63 : rO, ri = row ? rI : rO - th * .57;
        c.beginPath(); c.arc(cx + dx, cy, ro, a0, a1); c.arc(cx + dx, cy, ri, a1, a0, true); c.closePath();
        const al = f * chase * hl * (row ? .55 : 1);
        c.fillStyle = mode === 0 ? _vaA(col, al) : mode === 1 ? `rgba(255,40,90,${al * .35})` : `rgba(40,90,255,${al * .35})`; c.fill(); } } };
    const ab = rm ? 0 : 1.2 + 1.2 * Math.pow(Math.sin(t * 1.3), 2) + (t < 1.8 ? 5 * (1.8 - t) / 1.8 : 0);
    c.globalCompositeOperation = 'lighter';
    cats.forEach((ct, ci) => { const idx = owner.map((v, i) => v === ci ? i : -1).filter(i => i >= 0); if (!idx.length) return; const a0 = S0 + idx[0] * step, a1 = S0 + (idx[idx.length - 1] + 1) * step;
      c.save(); c.strokeStyle = _vaA(ct.c, 1); c.beginPath(); c.arc(cx, cy, (rI + rO) / 2, a0 + .02, a1 - .02); [[1.5, .045], [1.1, .065], [.7, .09]].forEach(([w, a]) => { c.globalAlpha = a * (rm ? 1 : _vaFlick(t - .9, ci)); c.lineWidth = th * w; c.stroke(); }); c.restore(); });
    if (ab) { cells(-ab, 1); cells(ab, 2); }
    c.globalCompositeOperation = 'source-over'; cells(0, 0);
  };
  cv.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left - o.W / 2, y = e.clientY - b.top - o.W / 2, d = Math.hypot(x, y) / (o.W * .44);
    let a = Math.atan2(y, x) + Math.PI / 2; a = (a + TAU) % TAU; const i = Math.floor(a / TAU * NC);
    o.hv = d > .66 && d < 1.12 && i < lit ? owner[i] : -1;
    if (o.hv >= 0) { tip.innerHTML = tipF(cats[o.hv], TOT); tip.style.display = 'block'; tip.style.left = (e.clientX - b.left) + 'px'; tip.style.top = (e.clientY - b.top - 10) + 'px'; } else tip.style.display = 'none';
    if (_vaRM()) o.draw(o.t); });
  cv.addEventListener('pointerleave', () => { o.hv = -1; tip.style.display = 'none'; if (_vaRM()) o.draw(o.t); });
  return o;
}
// Barras LED por mes + trazo de luz por las puntas (lenguaje de patrimonio-trazo.js). El último (mes en curso) va en cian. q = { vals, prom, h(w), lbl(i), tip(i) }
function _vaBarras(cv, q) {
  const wrap = cv.parentElement, tip = wrap.querySelector('.va-tip'), D = q.vals.map(v => Math.max(0, v)), N = D.length, mx = (Math.max(...D) * 1.25) || 1, cur = N - 1;
  const o = { cv, h: q.h, sel: -1 };
  const geo = () => { const L = 4, T = 22, B = 16, w = o.W - 8, h = o.H - T - B, bw = w / N; return { L, T, w, h, bw, X: i => L + bw * (i + .5), Y: v => T + h - v / mx * h }; };
  o.draw = t => {
    const c = o.x, g = geo(), rm = _vaRM(), F = 'Geist, system-ui, sans-serif'; c.clearRect(0, 0, o.W, o.H);
    const BW = Math.min(g.bw - 2, 40);
    for (let i = 0; i < N; i++) { const w = Math.max(2, BW), x = g.X(i) - w / 2;
      const f = rm ? 1 : _vaFlick(t - .2 - i * .04, i), hgt = (g.T + g.h - g.Y(D[i])) * (rm ? 1 : _vaEase((t - .2 - i * .04) / .6)), cells = Math.floor(hgt / 4), isCur = i === cur;
      for (let k = 0; k < cells; k++) { const a = (.22 + .55 * (k / Math.max(1, cells))) * f; c.fillStyle = i === o.sel ? 'rgba(255,255,255,.9)' : isCur ? `rgba(61,232,255,${a + .1})` : `rgba(43,214,154,${a})`; c.fillRect(x, g.T + g.h - (k + 1) * 4 + 1, w, 3); }
      if (D[i] > 0 && (g.bw >= 22 || isCur) && (rm || t > 1.2)) { c.font = `600 9.5px ${F}`; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillStyle = isCur ? '#7EF0FF' : '#8BA5C0'; c.fillText(_vaTop(D[i]), g.X(i), 13); } }
    if (q.prom) { const yp = g.Y(q.prom); c.strokeStyle = 'rgba(245,166,35,.6)'; c.setLineDash([4, 4]); c.lineWidth = 1; c.beginPath(); c.moveTo(g.L, yp); c.lineTo(g.L + g.w, yp); c.stroke(); c.setLineDash([]);
      c.font = `600 9px ${F}`; c.fillStyle = '#FFC46B'; c.textAlign = 'left'; c.textBaseline = 'bottom'; c.fillText('promedio', g.L + 2, yp - 2); }
    const R = D.map((v, i) => [g.X(i), g.Y(v)]); if (R.length > 1) {
      const x0 = R[0][0], x1 = R[R.length - 1][0], pr = rm ? 1 : _vaEase((t - .3) / 2), xd = x0 + (x1 - x0) * pr;
      const cx = rm ? x1 : pr < 1 ? xd : x0 + (x1 - x0) * (.5 + .5 * Math.sin(t * .6 - 1.3));
      const path = () => { c.beginPath(); R.forEach((p, i) => { if (!i) c.moveTo(p[0], p[1]); else { const qq = R[i - 1], m = (qq[0] + p[0]) / 2; c.bezierCurveTo(m, qq[1], m, p[1], p[0], p[1]); } }); };
      const grad = c.createLinearGradient(x0, 0, x1, 0); grad.addColorStop(0, '#8C7BFF'); grad.addColorStop(.5, '#3DE8FF'); grad.addColorStop(1, '#10E07C');
      c.save(); c.beginPath(); c.rect(0, 0, xd + 1, o.H); c.clip(); c.lineJoin = c.lineCap = 'round';
      c.save(); c.beginPath(); c.rect(cx, 0, o.W, o.H); c.clip(); path(); c.strokeStyle = grad; c.globalAlpha = .35; c.lineWidth = 1.6; c.stroke(); c.restore();
      c.save(); c.beginPath(); c.rect(0, 0, cx, o.H); c.clip(); path(); c.shadowColor = '#3DE8FF'; c.shadowBlur = 12; c.strokeStyle = grad; c.lineWidth = 2.2; c.stroke(); c.restore();
      c.restore();
      if (!rm) { c.save(); c.globalCompositeOperation = 'lighter'; const sg = c.createLinearGradient(cx - g.w * .08, 0, cx, 0); sg.addColorStop(0, 'rgba(61,232,255,0)'); sg.addColorStop(1, 'rgba(61,232,255,.2)'); c.fillStyle = sg; c.fillRect(cx - g.w * .08, g.T, g.w * .08, g.h); c.restore(); }
      const tp = R[R.length - 1], pul = rm ? .5 : .5 + .5 * Math.sin(t * 4);
      if (pr >= 1) { c.fillStyle = '#10E07C'; c.shadowColor = '#10E07C'; c.shadowBlur = 16; c.beginPath(); c.arc(tp[0], tp[1], 3 + 1.4 * pul, 0, 7); c.fill(); c.shadowBlur = 0;
        if (!rm) { const f = (t * .8) % 1; c.strokeStyle = `rgba(16,224,124,${(1 - f) * .7})`; c.lineWidth = 1.4; c.beginPath(); c.arc(tp[0], tp[1], 4 + 12 * f, 0, 7); c.stroke(); } } }
    c.font = `600 9.5px ${F}`; c.textAlign = 'center'; c.textBaseline = 'top';
    for (let i = 0; i < N; i++) { if (N > 8 && g.bw < 26 && i !== cur && i % 2) continue; c.fillStyle = i === cur ? '#EDF4FF' : '#5D7088'; c.fillText(q.lbl(i), g.X(i), g.T + g.h + 4); }
  };
  cv.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(), g = geo(), i = Math.floor((e.clientX - b.left - g.L) / g.bw);
    o.sel = i >= 0 && i < N ? i : -1;
    if (o.sel >= 0) { tip.innerHTML = q.tip(i); tip.style.display = 'block'; tip.style.left = Math.min(Math.max(g.X(i), 70), o.W - 70) + 'px'; tip.style.top = (g.Y(D[i]) - 6) + 'px'; } else tip.style.display = 'none';
    if (_vaRM()) o.draw(o.t); });
  cv.addEventListener('pointerleave', () => { o.sel = -1; tip.style.display = 'none'; if (_vaRM()) o.draw(o.t); });
  return o;
}
// La estructura de la tarjeta (en secciones-fab.js) se reordena una sola vez: esquinas HUD, barrido, encabezado con ícono y fila «períodos + total».
function _vaPrepara(host) {
  if (host.dataset.va) return; host.dataset.va = '1'; host.classList.add('va');
  host.insertAdjacentHTML('afterbegin', '<i class="va-hc tl" aria-hidden="true"></i><i class="va-hc tr" aria-hidden="true"></i><i class="va-hc bl" aria-hidden="true"></i><i class="va-hc br" aria-hidden="true"></i><i class="va-scan" aria-hidden="true"></i>');
  const head = host.querySelector('.gacc-head'), tot = host.querySelector('#gaccTotal'), chips = host.querySelector('#gaccChips');
  head.innerHTML = '<span class="va-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg></span><div class="va-ttl"><span class="gacc-title">Acumulado de gastos</span><small>Cuánto gastaste y en qué, por período</small></div>';
  const acx = document.createElement('div'); acx.className = 'va-acx'; head.after(acx); acx.append(chips, tot);
}
function _vaContar(el, n) {
  const fin = fmtMoney(n, 'ARS'); el.textContent = fin;
  if (_vaRM() || document.hidden || !n) return;
  const t0 = performance.now(), dur = 1100;
  const paso = ts => { if (!el.isConnected) return; const p = _vaEase((ts - t0) / dur); el.textContent = p >= 1 ? fin : fmtMoney(Math.round(n * p), 'ARS'); if (p < 1) requestAnimationFrame(paso); };
  el.textContent = fmtMoney(0, 'ARS'); requestAnimationFrame(paso);
}
function renderGastoAcumulado() {
  const host = document.getElementById('gacc-card');
  if (!host || host.offsetParent === null || !Array.isArray(S.transactions)) return;
  _vaPrepara(host);
  const byMonthCat = {};   // 'YYYY-MM' → { cat: monto }
  const sinCat = [];       // gastos cuya categoría no existe (borrada o vacía): se agrupan en "Sin categoría"
  S.transactions.forEach(t => {
    if (t.type !== 'expense' || t.pending || !t.date || (t.currency || 'ARS') !== 'ARS') return;
    const mk = t.date.slice(0, 7), k = TXN_CATEGORIES[t.category] ? t.category : '__none';
    if (k === '__none') sinCat.push(t);
    (byMonthCat[mk] = byMonthCat[mk] || {})[k] = ((byMonthCat[mk] || {})[k] || 0) + (+t.amount || 0);
  });
  if (window.CMReintegros) {   // el reintegro resta del gasto de su categoría y mes (reintegros.js)
    const vivas = new Map(S.transactions.map(t => [t && t.id, t]));
    CMReintegros.partes(S).forEach(p => {
      const tx = vivas.get(p.txnId);
      if (!tx || tx.pending || tx.type !== 'expense') return;
      const k = TXN_CATEGORIES[p.category] ? p.category : '__none', o = byMonthCat[p.month] = byMonthCat[p.month] || {};
      o[k] = Math.round(((o[k] || 0) - p.cents / 100) * 100) / 100;
    });
  }
  const sumCats = keys => { const o = {}; keys.forEach(mk => Object.entries(byMonthCat[mk] || {}).forEach(([k, v]) => { o[k] = (o[k] || 0) + v; })); return o; };
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const keys = _gaccKeys(gaccPeriod), n = keys.length;
  const cur = sumCats(keys), total = sum(cur);
  const porMes = keys.map(mk => sum(byMonthCat[mk] || {}));
  const comp = porMes.slice(0, -1), prom = comp.length ? comp.reduce((a, b) => a + b, 0) / comp.length : porMes[porMes.length - 1];

  _vaLimpiar();
  document.getElementById('gaccChips').innerHTML = GACC_PERIODS.map(([p, l]) =>
    `<button type="button" class="gacc-chip${p === gaccPeriod ? ' on' : ''}" aria-pressed="${p === gaccPeriod}" onclick="setGaccPeriod('${p}')">${l}</button>`).join('');
  const totEl = document.getElementById('gaccTotal');
  totEl.innerHTML = `<b></b><small>${gaccPeriod === 'ytd' ? 'en lo que va del año' : 'en ' + gaccPeriod + ' meses'}${total ? ' · promedio ' + escHtml(_vaMoneda(prom)) + ' por mes' : ''}</small>`;
  _vaContar(totEl.firstChild, total);
  const body = document.getElementById('gaccBody'), empty = document.getElementById('gaccEmpty');
  body.hidden = !total; empty.hidden = !!total;
  if (!total) {
    empty.innerHTML = `<svg class="va-ei" viewBox="0 0 64 64" aria-hidden="true"><circle class="rg" cx="32" cy="32" r="22"/><circle class="rr" cx="32" cy="32" r="28"/><path class="pl" d="M20 44V32M28 44V24M36 44V30M44 44V20"/></svg>
      <div><b>Sin gastos en este período</b><p>Cuando cargues movimientos, acá ves el total, en qué categorías se fue y cómo vino cada mes, con la tabla para comparar 3, 6, 9 y 12 meses.</p></div>`;
    return;
  }

  const catInfo = k => TXN_CATEGORIES[k] || null;
  const catLabel = k => { const c = catInfo(k); return c ? c.icon + ' ' + c.label : 'Sin categoría'; };
  const catColor = k => catInfo(k)?.chartColor || 'rgba(139,165,192,.85)';

  // Anillo: acumulado del período por categoría (las 5 que más pesan + «Otras»)
  const sorted = Object.entries(cur).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5).map(([k, v]) => ({ n: catLabel(k), c: _vaRgb(catColor(k)), real: v })), resto = sorted.slice(5);
  const ring = resto.length ? [...top, { n: 'Otras', c: [139, 165, 192], real: resto.reduce((a, [, v]) => a + v, 0) }] : top;
  const pc = v => Math.round(v / total * 100);
  const hoy = new Date(), mesCur = CAL_MONTHS[hoy.getMonth()].toLowerCase();
  const charts = host.querySelector('.gacc-charts');
  charts.innerHTML = `<div class="va-rg"><div class="va-ring"><canvas id="gaccDonut" role="img" aria-label="Gasto acumulado por categoría" data-valores="${ring.map(r => Math.round(r.real * 100) / 100).join(',')}"></canvas><div class="va-ctr"><b>${escHtml(_vaMoneda(total))}</b><span>${n} ${n === 1 ? 'mes' : 'meses'}</span></div><div class="va-tip"></div></div>
      <div class="va-leg">${ring.map(r => `<span style="--lc:rgb(${r.c.join(',')})"><i></i>${escHtml(r.n)} ${pc(r.real)} %</span>`).join('')}</div></div>
    <div class="va-bw"><div class="va-bh"><b>Gasto de cada mes</b><span>${mesCur} va por el día ${hoy.getDate()}</span></div><div class="va-cvw"><canvas id="gaccBars" role="img" aria-label="Gasto acumulado por mes" data-valores="${porMes.map(v => Math.round(v * 100) / 100).join(',')}" data-etiquetas="${escHtml(porMes.map(v => _vaTop(Math.max(0, v))).join('|'))}"></canvas><div class="va-tip"></div></div></div>`;
  _vaReg(_vaAnillo(document.getElementById('gaccDonut'), ring, (ct, T) => `<b>${escHtml(ct.n)}</b><br>${escHtml(fmtMoney(ct.real, 'ARS'))} · ${Math.round(ct.real / T * 100)} %`));
  _vaReg(_vaBarras(document.getElementById('gaccBars'), { vals: porMes, prom, h: w => w < 360 ? 180 : 220,
    lbl: i => CAL_MONTHS[+keys[i].slice(5) - 1].slice(0, 3).toLowerCase(),
    tip: i => `<b>${CAL_MONTHS[+keys[i].slice(5) - 1]} ${keys[i].slice(0, 4)}</b><br>Gastaste ${escHtml(fmtMoney(porMes[i], 'ARS'))}${i === n - 1 ? '<br>en curso: día ' + hoy.getDate() : ''}` }));
  _vaKick();

  // Tabla categoría × período (3/6/9/12/YTD); la columna del período elegido va resaltada y con su LED. En celular solo esa columna + una fila con las demás.
  const per = GACC_PERIODS.map(([p]) => [p, sumCats(_gaccKeys(p))]);
  const catKeys = [...new Set(per.flatMap(([, o]) => Object.keys(o).filter(k => o[k] > 0)))]
    .sort((a, b) => (cur[b] || 0) - (cur[a] || 0) || (per[4][1][b] || 0) - (per[4][1][a] || 0));
  const mxSel = Math.max(1, ...catKeys.map(k => cur[k] || 0));
  const sel = p => p === gaccPeriod ? ' sel' : '';
  const pv = f => `<span class="va-pv" aria-hidden="true">${per.map(([p], i) => `<span class="${p === gaccPeriod ? 'on' : ''}">${GACC_PERIODS[i][1]}<b>${escHtml(f(p, per[i][1]))}</b></span>`).join('')}</span>`;
  document.getElementById('gaccTable').outerHTML = '<div class="va-tb" id="gaccTable" role="table" aria-label="Gasto por categoría y período"></div>';
  document.getElementById('gaccTable').innerHTML =
    `<div class="va-r hd" role="row"><span class="cn" role="columnheader">Categoría</span>${GACC_PERIODS.map(([p, l]) => `<span class="cv${sel(p)}" role="columnheader">${l}</span>`).join('')}</div>` +
    catKeys.map((k, ri) => `<div class="va-r" role="row" style="--k:${ri}"><span class="cn" role="cell" style="--lc:${catColor(k)}"><i></i>${escHtml(catLabel(k))}</span>${per.map(([p, o]) => {
      const v = o[k] > 0 ? o[k] : 0, s = p === gaccPeriod;
      return `<span class="cv${sel(p)}" role="cell" data-v="${Math.round(v * 100) / 100}">${v ? (s ? fmtMoney(v, 'ARS') : escHtml(_vaMoneda(v))) : '—'}${s && v ? _varaLed(v / mxSel, 12, catColor(k), 'thin tint') : ''}</span>`; }).join('')}${pv((p, o) => o[k] > 0 ? _vaMoneda(o[k]) : '—')}</div>`).join('') +
    `<div class="va-r tt" role="row"><span class="cn" role="cell">Total</span>${per.map(([p, o]) => `<span class="cv${sel(p)}" role="cell" data-v="${Math.round(sum(o) * 100) / 100}">${p === gaccPeriod ? fmtMoney(sum(o), 'ARS') : escHtml(_vaMoneda(sum(o)))}</span>`).join('')}${pv((p, o) => _vaMoneda(sum(o)))}</div>`;

  // Para categorizarlos: lista de los movimientos sin categoría (tocás uno y se abre su edición)
  const sc = document.getElementById('gaccSinCat');
  sinCat.sort((a, b) => b.date.localeCompare(a.date));
  sc.hidden = !sinCat.length;
  sc.innerHTML = sinCat.length
    ? `<summary><span>Sin categoría</span><span class="gacc-sc-count">${sinCat.length}</span></summary><div class="gacc-sc-hint">Tocá un movimiento para asignarle categoría.</div><div class="gacc-sc-list">` +
      sinCat.map(t => `<button type="button" class="gacc-sc-row" onclick="openEditTxn('${t.id}')"><span class="gacc-sc-date">${fmtDate(t.date)}</span><span class="gacc-sc-name">${escHtml(t.name)}</span><span class="gacc-sc-amt">${fmtMoney(t.amount, 'ARS')}</span></button>`).join('') + '</div>'
    : '';
}

// Los gastos de una compra con tarjeta (cardChargeId) no se editan: su monto y su cuenta salen del cargo.
const _CC_EDIT_BLOCK_MSG = 'Este gasto viene de una compra con tarjeta. Para cambiarlo, borrá la compra en Tarjetas y cargala de nuevo.';
// Movimiento en la forma que se combina (ver _combinarEdicion): lo que muestra la ventana y lo mismo tomado de S.
const _etForma = (name, type, amount, currency, category, accountId, month) => ({ name, type, amount, currency, category, accountId, month });
const _etDeS = t => _etForma(t.name, t.type, t.amount, t.currency, t.category || '', t.accountId || '', String(t.date || '').slice(0, 7));
function _etLeer() {
  const v = id => (document.getElementById(id) || {}).value || '';
  return _etForma(v('editTxnName').trim(), v('editTxnType'), montoOpc('editTxnAmount') || 0, v('editTxnCurrency'), v('editTxnCategory'), v('editTxnAccount'), v('editTxnMonth'));
}
let _etEdit = null;   // { orig, base } del movimiento abierto

function openEditTxn(id) {
  const txn = S.transactions.find(t=>t.id===id);
  if (!txn) return;
  if (txn.cardChargeId) {
    // Gasto de una compra con tarjeta: se edita la compra (en el formulario de alta). Sin compra (huérfano) sigue bloqueado.
    if ((S.cardCharges || []).some(c => c.id === txn.cardChargeId)) { openEditCardCharge(txn.cardChargeId); return; }
    showToast(_CC_EDIT_BLOCK_MSG, 4500); return;
  }
  if (txn.type === 'cover') { _openEditCoverTxn(txn); return; }   // gasto de cuenta que cubre otra persona: se edita en el formulario de alta
  if (txn.refundOf) { _openRefundOrigin(txn); return; }   // el ingreso del reintegro se cambia editando su compra o gasto
  if (txn.repartoId) { openReparto(txn.repartoId); return; }   // una parte de un gasto repartido: se edita el reparto
  document.getElementById('editTxnId').value = txn.id;
  document.getElementById('editTxnName').value = txn.name;
  document.getElementById('editTxnType').value = txn.type;
  document.getElementById('editTxnAmount').value = montoTxt(txn.amount);
  document.getElementById('editTxnCurrency').value = txn.currency;
  fillTxnCategorySelect('editTxnCategory', txn.category);
  const sel = document.getElementById('editTxnAccount');
  sel.innerHTML = _txnAccountOptionsHtml();
  // Cuenta que ya no existe: se conserva tal cual al guardar (sin saldo que mover).
  if (txn.accountId && ![...sel.options].some(o => o.value === txn.accountId)) {
    const o = document.createElement('option'); o.value = txn.accountId; o.textContent = '— Cuenta eliminada —'; sel.appendChild(o);
  }
  sel.value = txn.accountId || '';
  populateTxnMonthSelect('editTxnMonth', txn.date ? txn.date.slice(0,7) : null);
  toggleTxnMonthField('editTxnMonth', txn.type);
  if (typeof repUiOpenEdit === 'function') repUiOpenEdit(txn);
  const esGasto = txn.type === 'expense';
  _mkPoner('editTxn', !esGasto || _marcaAuto(txn) ? 'auto' : 'queda', txn.verdict || '', esGasto ? txn.category || '' : undefined);
  openModal('modal-edit-txn');
  _etEdit = { orig: _etDeS(txn), base: _etLeer() };
}

function saveEditTxn() {
  const id = document.getElementById('editTxnId').value;
  const txn = S.transactions.find(t=>t.id===id);
  if (!txn) { showToast('Este movimiento se borró en el otro equipo', 5000); return; }   // ventana-movimiento-solo-lo-cambiado
  if (txn.cardChargeId) { showToast(_CC_EDIT_BLOCK_MSG, 4500); return; }
  if (txn.type === 'cover') { closeModal('modal-edit-txn'); _openEditCoverTxn(txn); return; }
  if (txn.refundOf) { showToast('Este reintegro viene de una compra o gasto: cambialo desde ahí', 4500); return; }
  if (txn.repartoId) { closeModal('modal-edit-txn'); openReparto(txn.repartoId); return; }
  // Solo lo cambiado en la ventana; lo demás, como está ahora. El saldo se revierte y se aplica con el registro de ahora.
  const ed = _combinarEdicion(_etEdit.orig, _etDeS(txn), _etEdit.base, _etLeer());
  // Gasto que registró un fondo: es la misma plata que lo acreditado. El monto cambia en los dos; lo que los separaría no se cambia desde acá. monto-del-gasto-de-fondo
  const deFondo = _pfDeGasto(id), repartir = typeof repUiOn === 'function' && repUiOn('editRep');
  if (deFondo && (repartir || ed.type !== txn.type || ed.currency !== txn.currency || (txn.date && ed.month && ed.month !== txn.date.slice(0,7)))) {
    showToast(`Este gasto es lo acreditado en el fondo "${deFondo.fund.name}": desde acá solo se cambian el nombre, el monto, la categoría y la cuenta. Para sacarlo, anulá la acreditación en el fondo.`, 6500); return;
  }
  if (repartir) return repConvertTxn(txn, ed);   // "Repartir en meses": reemplaza el gasto por un reparto
  // Un gasto con reintegro no cambia de monto, tipo ni mes (el reintegro quedaría descuadrado): se borra y se carga de nuevo.
  if (txn.refund && (ed.type !== txn.type
      || (ed.amount || txn.amount) !== txn.amount
      || (txn.date && ed.month && ed.month !== txn.date.slice(0,7)))) {
    showToast('Este gasto tiene reintegro: para cambiar el monto, el tipo o el mes, borralo y cargalo de nuevo.', 5500); return;
  }

  // Validar ANTES de mutar nada: si el cambio de "Mes destino" va a dejar el movimiento
  // "pending" (mismo criterio que el bloque de más abajo), necesita cuenta asociada — igual
  // que exige addTransaction() para un gasto programado nuevo (specs/gastos-programados.md).
  const monthEl = document.getElementById('editTxnMonth');
  const newType = ed.type;
  const newAccountId = ed.accountId;
  const origMonth = txn.date ? txn.date.slice(0,7) : null;
  const newMonth = monthEl ? (ed.month || origMonth) : origMonth;
  const willBePending = !!(monthEl && origMonth && newMonth !== origMonth && newType === 'expense');
  // Sin cuenta también se puede programar: al llegar el mes cuenta para el balance y no mueve ningún saldo.
  if (montoMalo(['editTxnAmount'])) return;
  const rawAmount = String(document.getElementById('editTxnAmount').value).trim();
  if (rawAmount !== '' && !(parseMonto(rawAmount) > 0)) { showToast('El monto tiene que ser mayor a 0'); return; }
  const curErr = _txnCurrencyErr(newAccountId, ed.currency);
  if (curErr) { showToast(curErr, 5000); return; }

  const nuevoFondo = deFondo ? _ccRound(ed.amount) || txn.amount : 0;   // con centavos justos: el gasto y el fondo guardan el mismo número
  const montoFondo = deFondo && nuevoFondo !== txn.amount ? nuevoFondo : null;
  const enFondo = montoFondo !== null ? (txn.currency === 'USD' ? 'US' : '') + _ccPesos(montoFondo) : '';
  if (montoFondo !== null && montoFondo < +deFondo.e.credited && _ccRound(pfAccumulated(deFondo.fund.id) - (+deFondo.e.credited) + montoFondo) < 0) {
    showToast(`No se puede bajar a ${enFondo}: parte de esa plata ya se gastó del fondo "${deFondo.fund.name}".`, 5000); return;
  }

  // Reverse original account impact — solo si ya estaba aplicado (un movimiento "pending"
  // nunca llegó a debitar la cuenta, así que no hay nada que revertir).
  if (!txn.pending && txn.accountId) {
    const acc = S.accounts.find(a=>a.id===txn.accountId);
    if (acc) acc.balance -= txn.type==='income' ? txn.amount : -txn.amount;
  }
  const tipoAntes = txn.type, catAntes = txn.category || '';
  txn.name     = ed.name || txn.name;
  txn.type     = newType;
  const newAmount = deFondo ? nuevoFondo : ed.amount || txn.amount;
  // El monto editado es el final: no reaplica descuento. Si cambia, el "total y descuento" de referencia ya no vale.
  if (newAmount !== txn.amount) { delete txn.discountPct; delete txn.amountOriginal; }
  txn.amount   = newAmount;
  if (montoFondo !== null) Object.assign(_pfLog(deFondo.fund.id)[deFondo.mk], { credited: montoFondo, manual: true, manualTs: Date.now() });
  txn.currency = ed.currency;
  txn.category = ed.category;
  txn.accountId= newAccountId;
  const mk = _mkEstado.editTxn;
  if (txn.type !== 'expense') { delete txn.verdict; delete txn.verdictAuto; }   // el veredicto solo existe para gastos
  else if (mk && mk.modo === 'mano') _marcaAMano(txn, mk.v);
  else if (tipoAntes !== 'expense') marcarPorCategoria(txn);
  else if (catAntes !== (txn.category || '')) _marcaRecalcular(txn);

  // Cambio de mes destino: si difiere del mes actual del movimiento Y es un gasto, se refecha
  // al día 1 del nuevo mes y queda "pending" — el próximo render (applyPendingScheduledExpenses)
  // se encarga de aplicarlo si ese mes ya llegó (actual/pasado) o de dejarlo diferido (futuro).
  // Los ingresos programados quedan fuera de alcance (ver addTransaction): para income, el mes
  // destino solo edita la fecha del movimiento, sin la semántica de "programado".
  if (monthEl && origMonth && newMonth !== origMonth) {
    txn.date = `${newMonth}-01`;
    if (txn.type === 'expense') txn.pending = true;
  }

  // Apply new account impact — solo si el movimiento no quedó pendiente
  if (!txn.pending && txn.accountId) {
    const acc = S.accounts.find(a=>a.id===txn.accountId);
    if (acc) acc.balance += txn.type==='income' ? txn.amount : -txn.amount;
  }
  snapshotNW(); saveState(); renderFinanzasTab(); closeModal('modal-edit-txn');
  showToast(montoFondo !== null ? `Movimiento actualizado. En el fondo "${deFondo.fund.name}" ese mes queda en ${enFondo}.` : 'Movimiento actualizado', montoFondo !== null ? 4500 : undefined);
}

function deleteTransaction(id) {
  const linked = S.transactions.find(t => t.id === id);
  if (linked && linked.cardChargeId) { showToast('Este gasto viene de una compra con tarjeta. Borralo desde la compra en Tarjetas.', 4500); return; }
  if (linked && linked.type === 'cover') { _deleteCoverTxn(id); return; }
  if (linked && linked.refundOf) { _openRefundOrigin(linked); return; }   // el reintegro se quita desde su compra o gasto
  if (linked && linked.repartoId) { closeModal('modal-edit-txn'); openReparto(linked.repartoId); return; }   // una parte se borra borrando el reparto
  // Gasto que registró un fondo: borrarlo es anular esa acreditación. Si no, la plata volvía a la cuenta y seguía en el fondo. borrar-gasto-de-fondo
  const deFondo = linked && _pfDeGasto(id);
  if (deFondo && pfAccumulated(deFondo.fund.id) - (+deFondo.e.credited) < 0) { showToast(_PF_YA_GASTADO, 3500); return; }
  const rfNote = deFondo ? `También se anula lo acreditado en el fondo "${deFondo.fund.name}": ${_ccPesos(+deFondo.e.credited)}.` : _refundNote(id);
  if (!confirm('¿Eliminar este movimiento?' + (rfNote ? `\n\n${rfNote}` : ''))) return;
  if (deFondo) _pfLog(deFondo.fund.id)[deFondo.mk] = { credited: 0, met: false, manual: true, manualTs: Date.now() };
  const orden = S.transactions.map(t => t.id);   // para que el deshacer deje la lista como estaba
  const removedRefunds = _removeRefundOf(id);   // antes de ubicar el gasto: así el índice del deshacer es el real
  const idx = S.transactions.findIndex(t=>t.id===id);
  const txn = idx > -1 ? S.transactions[idx] : null;
  if (txn && !txn.pending && txn.accountId) {
    const acc = S.accounts.find(a=>a.id===txn.accountId);
    if (acc) acc.balance -= txn.type==='income' ? txn.amount : -txn.amount;
  }
  S.transactions = S.transactions.filter(t=>t.id!==id);
  snapshotNW(); saveState(); renderFinanzasTab(); closeModal('modal-edit-txn');
  if (window.CMUndo && txn) CMUndo.registrar({
    descripcion: 'Movimiento eliminado',
    deshacer: () => {
      // Todo se busca de nuevo: S puede haber sido reemplazado por un cambio del otro equipo.
      // Cada registro se repone solo si falta (nunca doble) y su saldo va junto: el que ya volvió no toca plata, porque al
      // combinar los equipos el saldo ya lo cuenta (_saldosCombinar) (borrar-deshacer-ya-volvio).
      const txs = S.transactions || (S.transactions = []);
      let hecho = false;
      if (deFondo && _pfFund(deFondo.fund.id)) {   // el crédito vuelve con su gasto, como decisión a mano: si el borrado ya se subió, al combinar gana esto
        const log = _pfLog(deFondo.fund.id), ya = log[deFondo.mk];
        if (ya && +ya.credited > 0) return false;   // ese mes ya se volvió a acreditar: no se debita otra vez
        log[deFondo.mk] = Object.assign({}, deFondo.e, { manual: true, manualTs: Date.now() });
        hecho = true;
      }
      const suyos = [txn, ...removedRefunds].map(orig => {
        const i = txs.findIndex(x => x.id === orig.id);
        if (i > -1) return txs.splice(i, 1)[0];
        hecho = true;
        _txnSaldo(orig, 1);
        return orig;
      });
      // Cada uno vuelve a su lugar: detrás del vecino anterior que siga en la lista; si no queda ninguno, delante del siguiente.
      suyos.sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id)).forEach(t => {
        const k = orden.indexOf(t.id);
        let pos = -1;
        for (let j = k - 1; j >= 0 && pos < 0; j--) { const p = txs.findIndex(x => x.id === orden[j]); if (p > -1) pos = p + 1; }
        for (let j = k + 1; j < orden.length && pos < 0; j++) pos = txs.findIndex(x => x.id === orden[j]);
        txs.splice(Math.max(pos, 0), 0, t);
      });
      removedRefunds.forEach(r => {
        if (r._pay && !(S.cardPayments || []).some(p => p.id === r._pay.id)) { if (!Array.isArray(S.cardPayments)) S.cardPayments = []; S.cardPayments.push(r._pay); hecho = true; }
      });
      snapshotNW(); renderFinanzasTab();
      return hecho;
    }
  });
  else showToast('Movimiento eliminado');
}

// Al reponer (+1) o quitar (-1) UN movimiento, su saldo va junto: la misma cuenta que hace _saldosCombinar (saldo = registros + resto).
function _txnSaldo(t, signo) {
  _saldosEfectos({ transactions: [t] }, new Set()).suma.forEach((cents, id) => {
    const acc = (S.accounts || []).find(a => a.id === id);
    if (acc) acc.balance = _ccRound(acc.balance + signo * cents / 100);
  });
}
// Un movimiento mueve el saldo de su cuenta por el mismo número: tiene que estar en la moneda de la cuenta. null si está bien.
function _txnCurrencyErr(accountId, currency) {
  const acc = accountId && (S.accounts || []).find(a => a.id === accountId);
  if (!acc || !acc.currency || acc.currency === currency) return null;
  return `"${acc.name}" es una cuenta en ${acc.currency} y el movimiento está en ${currency}: elegí la misma moneda o otra cuenta`;
}

// forcedDate: la usan _cardChargeToTxn (compra que deja la tarjeta) y _coverTxnToNormal (gasto que deja de estar cubierto, que además
// pasa su id): conserva la fecha original y nunca queda pendiente.
function addTransaction(forcedDate, forcedId) {
  _txnMesAlDia();   // antes de mirar «Repartir en meses», que solo vale en el mes en curso
  if (montoMalo(['txnAmount', ...(_coverOn() && _txnPayCardId() ? document.querySelectorAll('#ccCoverRows .cc-cover-a') : [])])) return;   // también las filas de «compra cubierta»
  if (!forcedDate && _coverTxnEditId && (_txnPayCardId() || !_coverOn())) return _coverTxnToNormal();   // editando un gasto cubierto nunca se da de alta otro
  if (!forcedDate && _txnEditChargeId && !_txnPayCardId()) return _cardChargeToTxn();
  if (!forcedDate && (_txnEditChargeId || _txnPayCardId())) return _saveTxnCardCharge();
  const name=document.getElementById('txnName').value.trim();
  if (!name) { showToast('Escribe la descripción'); return; }
  const type=document.getElementById('txnType').value;
  const total=montoVal('txnAmount')||0;
  const pct=_txnDiscountPct();
  if (!(total > 0) || !isFinite(total)) { showToast('El monto tiene que ser mayor a 0'); return; }
  if (pct && !_ccTwoDecimals(total)) { showToast('El monto puede tener como máximo 2 decimales'); return; }
  const refund = pct > 0 && _txnDiscountKind() === 'refund';   // reintegro: el gasto es el TOTAL y la devolución entra aparte
  if (refund && !_refundDest(document.getElementById('txnRefundAcc').value)) { showToast('Elegí la cuenta o la tarjeta donde entra el reintegro'); return; }
  const amount = pct && !refund ? _discountFinal(total, pct) : total;   // con descuento en el precio, el gasto real es el final
  const currency=document.getElementById('txnCurrency').value;
  const accountId=document.getElementById('txnAccount').value;
  const category=document.getElementById('txnCategory').value;
  if (_txnCurrencyErr(accountId, currency)) { showToast(_txnCurrencyErr(accountId, currency), 5000); return; }
  if (!forcedDate && type === 'expense' && document.getElementById('ccChCover').checked && typeof repUiOn === 'function' && repUiOn('txnRep')) { showToast('«La cubre otra persona» no se combina con «Repartir en meses»', 5000); return; }
  if (!forcedDate && _coverOn()) return _saveCoverTxn({ name, amount, accountId });   // gasto pagado desde una cuenta que cubre otra persona
  // "Repartir en meses": la cuenta se debita ya por el total y el gasto cuenta repartido (reparto-gastos.js)
  if (!forcedDate && typeof repUiOn === 'function' && repUiOn('txnRep')) return _repAddFromTxnForm({ name, amount, accountId, category });

  // Mes destino: viene de la pestaña activa de Actividad (txnActiveMonth), no de un selector
  // dentro del modal (ver revisión 2026-07-22 del spec). "pending" solo aplica a gastos: si el
  // mes destino es futuro, el gasto queda "pending" (se ve en Actividad de ese mes pero no
  // impacta cuenta/inventario todavía). Un ingreso a mes futuro también se guarda con date del
  // mes destino, pero nunca queda pending — impacta balance de inmediato (ver Edge Cases de
  // specs/gastos-programados.md).
  const now = new Date();
  const curMK = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const targetMonth = _txnMesCarga();
  const pending = !forcedDate && type === 'expense' && targetMonth !== curMK;
  // Sin cuenta también se puede programar: cuando llega el mes cuenta para el balance y no mueve ningún saldo (applyPendingScheduledExpenses).
  const date = forcedDate || (targetMonth !== curMK ? `${targetMonth}-01` : getActiveDate());

  if (!pending && accountId) {
    const acc=S.accounts.find(a=>a.id===accountId);
    if (acc) { acc.balance += type==='income'?amount:-amount; snapshotNW(); }
  }
  const txn = mkMarcar('txn', { id:forcedId||uid(), date, name, type, amount, currency, accountId, category });
  if (pending) txn.pending = true;
  if (pct && !refund) { txn.discountPct = pct; txn.amountOriginal = total; }
  if (refund) txn.refund = _refundFromForm(pct, total);
  S.transactions.unshift(txn);
  if (type === 'expense' && !forcedDate) _rememberTxnAccount();
  if (refund) { _addRefund(txn, name, date); snapshotNW(); }   // el reintegro nunca va con un gasto pendiente: la opción no se ofrece en otro mes
  saveState(); renderFinanzasTab(); closeModal('modal-add-txn');
  document.getElementById('txnName').value='';
  document.getElementById('txnAmount').value='';

  if (type === 'income') {
    // Sparkle near the modal close button / center of screen
    showSparkle(window.innerWidth/2, window.innerHeight*0.4);
    showToast('💰 ¡Ingreso registrado!', 2500);
  } else {
    // Aviso de presupuesto: gastos en ARS del mes contra el presupuesto real del mes (S.budgets). Sin presupuesto cargado no avisa.
    const mk = _curMonthKey();
    const monthExp = _spentMonth(mk);
    const BUDGET_LIMIT = _budgetMonthTotal(mk);
    if (BUDGET_LIMIT > 0 && monthExp >= BUDGET_LIMIT) {
      showFireEffect();
      const el = document.createElement('div');
      el.style.cssText = `
        position:fixed; top:20%; left:50%; transform:translateX(-50%);
        background:linear-gradient(135deg,rgba(255,60,60,.2),rgba(255,107,107,.12));
        border:2px solid rgba(255,60,60,.6); border-radius:20px;
        padding:16px 28px; text-align:center; pointer-events:none; z-index:10000;
        backdrop-filter:blur(20px); box-shadow:0 0 60px rgba(255,60,60,.4),0 20px 60px rgba(0,0,0,.4);
        animation:failBanner 4s cubic-bezier(.22,1,.36,1) forwards; white-space:nowrap;
      `;
      el.innerHTML = `
        <div style="font-size:32px;line-height:1;margin-bottom:6px">🔥💸🔥</div>
        <div style="font-size:18px;font-weight:900;letter-spacing:.06em;color:#ff3c3c;text-shadow:0 0 30px rgba(255,60,60,.9)">¡PRESUPUESTO SUPERADO!</div>
        <div style="font-size:var(--fs-12-5);color:rgba(255,255,255,.7);margin-top:5px;font-weight:600">Gastos del mes: ${fmtMoney(monthExp,'ARS')} / ${fmtMoney(BUDGET_LIMIT,'ARS')}</div>
      `;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 4200);
      showToast('🔥 ¡Límite mensual superado!', 4000);
    } else if (BUDGET_LIMIT > 0 && monthExp >= BUDGET_LIMIT * 0.9) {
      showToast(`⚠ Gastos al ${Math.round(monthExp/BUDGET_LIMIT*100)}% del límite mensual`, 3500);
    } else {
      showToast('Movimiento registrado');
    }
  }
}

// Aplica gastos programados a mes futuro (ver specs/gastos-programados.md) cuando la fecha
// del sistema alcanza (o pasa) su día programado. El chequeo es "hoy >= fecha programada" para
// recuperarse aunque el usuario no haya abierto la app justo ese día.
function applyPendingScheduledExpenses() {
  const today = getActiveDate();
  let applied = false;
  S.transactions.forEach(t => {
    if (!t.pending || !t.date || t.date > today) return;
    if (t.accountId) {
      const acc = S.accounts.find(a=>a.id===t.accountId);
      if (acc) { acc.balance += t.type==='income' ? t.amount : -t.amount; snapshotNW(); }
    }
    t.pending = false;
    applied = true;
  });
  if (applied) saveState();
}

// La barra de luces del monto se repinta (sin animar) al cambiar la categoría o los datos del gasto repartido.
document.addEventListener('change', (e) => { const id = e.target && e.target.id; if (id === 'txnCategory' || (id && id.startsWith('txnRep'))) _txnPrintBar(); });
document.addEventListener('input', (e) => { const id = e.target && e.target.id; if (id && id.startsWith('txnRep')) _txnPrintBar(); });

// ═══ Cierre del mes (L4) ═══
// Card «✦ Cierre de <mes>» arriba de Finanzas, del día 1 al 7 de cada mes (en el DOM no existe fuera de esa ventana ni sin movimientos del mes anterior).
// Tres pasos a la vez: 1 el mes en números (% de ahorro vs el promedio de los 3 meses anteriores + serie de 6 meses), 2 qué fue recortable
// (👍/👎 que ya se marcan en Movimientos: t.verdict) y 3 topes del mes nuevo. Nada se escribe hasta «Cerrar <mes>».
// Una sola fuente: ahorro, ingresos, gasto y recortable salen de CMReportes.repKpiEconomia (tasaAhorro, utilidad = _repUtilidad); el desglose por
// categoría usa el MISMO criterio de gasto que _repUtilidad (ARS, sin reintegros ni 'invest', bruto); «dentro del tope» usa _budgetCatMonth (Presupuesto).
// Regla de tope (decidida por Tobías): tope sugerido = TOPE ACTUAL de la categoría en el mes nuevo (líneas fijas + reservadas, sin estacionales)
// − lo 👎 del mes, redondeado a $ 5.000 al más cercano. Marcó < 50% del gasto de la categoría (misma regla que «Poco clasificado») → sin sugerencia;
// sin 👎 (o si al redondear no baja) → mantener; categoría sin tope → no se sugiere; resultado <= 0 → $ 0.
// Estado: S.monthClosings = { 'YYYY-MM' (mes cerrado): { id, mes, nuevoMes, cerradoAt, topes, cambios, flagsAntes, totalAntes, totalDespues, deshechoAt? } } (aditivo; deshacer
// marca deshechoAt, no borra la clave). El borrador (qué sugerencias están tildadas) vive en memoria.
const CMC_VENTANA_HASTA = 7, CMC_REDONDEO = 5000;
let _cmcDraft = null;   // { mk, sel: { [cat]: bool }, init }
let _cmcM = null;       // modelo del último render (los clics lo reutilizan, no recalculan)
const _cmcPeso = n => (n < 0 ? '−' : '') + '$ ' + fmtNum(Math.abs(Math.round(n)));
const _cmcMes = mk => CAL_MONTHS[+mk.slice(5, 7) - 1].toLowerCase();
const _cmcMesCorto = mk => CAL_MONTHS[+mk.slice(5, 7) - 1].slice(0, 3).toLowerCase();
const _cmcRedondea = n => Math.round(n / CMC_REDONDEO) * CMC_REDONDEO;
function _cmcNextKey(mk) { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function cierreMesVentana(hoy) {   // → { nuevoMes, mes } (mes = el que se cierra) o null fuera del 1 al 7
  hoy = hoy || getActiveDate();
  if (+hoy.slice(8, 10) > CMC_VENTANA_HASTA) return null;
  const nuevoMes = hoy.slice(0, 7);
  return { nuevoMes, mes: _calPrevMonthKey(nuevoMes) };
}
function _cmcCierre(mk) {   // cierre vigente (hecho y no deshecho) del mes mk, o null
  const c = S.monthClosings && S.monthClosings[mk];
  return c && typeof c === 'object' && !c.deshechoAt ? c : null;
}
// Mismo criterio de gasto que _repUtilidad (reportes.js): ARS, sin reintegros ni 'invest', bruto. → { [cat]: { tot, good, bad } }
function _cmcPorCat(mk) {
  const out = {};
  (S.transactions || []).forEach(t => {
    if (!t || t.type !== 'expense' || (t.currency && t.currency !== 'ARS') || t.refundOf || t.category === 'invest' || !t.date || t.date.slice(0, 7) !== mk) return;
    const c = t.category || 'other', o = out[c] || (out[c] = { tot: 0, good: 0, bad: 0 }), m = +t.amount || 0;
    o.tot += m; if (t.verdict === 'good') o.good += m; else if (t.verdict === 'bad') o.bad += m;
  });
  return out;
}
// Topes del mes nuevo por categoría: líneas fijas y reservadas (no las estacionales, que son de un solo mes). Si el mes todavía no existe, lo que heredaría.
function _cmcTopesMes(nuevoMes) {
  let b = S.budgets && S.budgets[nuevoMes];
  const existe = !!b;
  if (!b) { const pk = _prevBudgetKey(nuevoMes); b = pk ? _copyBudgetLimits(S.budgets[pk], nuevoMes) : _emptyBudget(); }
  const topes = {};
  (b.fixed || []).forEach(it => { if (it.category) topes[it.category] = (topes[it.category] || 0) + _budgetItemTotal(it); });
  (b.reserved || []).forEach(it => { if (it.category) topes[it.category] = (topes[it.category] || 0) + (+it.amount || 0); });
  const total = existe ? _budgetMonthTotal(nuevoMes) : _limitsSummary(b).total + _pfBudgetTotal(nuevoMes);
  return { topes, total };
}
function _cmcModelo(v) {
  if (!window.CMReportes || typeof _rvDatos !== 'function') return null;
  const R = CMReportes, mk = v.mes, hoy = getActiveDate();
  const meses = []; for (let i = 0, k = mk; i < 6; i++, k = _calPrevMonthKey(k)) meses.unshift(k);
  const rangoDe = m => R.repRango('mensual', m);
  const datos = _rvDatos(rangoDe(mk), null, hoy);
  const eco = meses.map(m => R.repKpiEconomia(datos, rangoDe(m), null));
  const tasa = eco[5].tasaAhorro, util = eco[5].utilidad;
  const porCat = _cmcPorCat(mk);
  if (!Object.keys(porCat).length && !(tasa.ingresos > 0)) return null;   // sin movimientos del mes: no hay qué cerrar
  // 1 · el mes en números
  const serie = meses.map((m, i) => ({ mk: m, v: eco[i].tasaAhorro.valor }));
  const previos = serie.slice(2, 5);
  const prom = previos.every(x => x.v != null) ? previos.reduce((s, x) => s + x.v, 0) / 3 : null;
  const { realByCat, budByCat } = _budgetCatMonth(mk);
  const conTope = Object.keys(budByCat).filter(c => budByCat[c] > 0);
  const m1 = { pct: tasa.valor, ingresos: tasa.ingresos, gastos: tasa.gastos, motivo: tasa.motivo, serie, prom, promDesde: previos[0].mk, promHasta: previos[2].mk,
    dentro: conTope.filter(c => (realByCat[c] || 0) <= budByCat[c]).length, conTope: conTope.length };
  // 2 · qué fue recortable
  const prev = [2, 3, 4].map(i => _cmcPorCat(meses[i]));
  const prevOk = prev.every(p => Object.values(p).reduce((s, o) => s + o.tot, 0) > 0);
  const cats = Object.keys(porCat).map(c => {
    const o = porCat[c], promC = prevOk ? prev.reduce((s, p) => s + ((p[c] && p[c].tot) || 0), 0) / 3 : null;
    return { cat: c, tot: o.tot, good: o.good, bad: o.bad, sin: o.tot - o.good - o.bad, prom: promC };
  }).sort((a, b) => b.tot - a.tot);
  const sinMarcar = cats.reduce((s, c) => s + c.sin, 0);
  const m2 = { util, cats, sinMarcar, meses3: [3, 4, 5].map(i => ({ mk: meses[i], v: eco[i].utilidad.valor })) };
  // 3 · topes del mes nuevo
  const { topes, total } = _cmcTopesMes(v.nuevoMes);
  const sugs = cats.filter(c => topes[c.cat] > 0).map(c => {
    const tope = topes[c.cat], clas = c.good + c.bad, pctClas = c.tot > 0 ? Math.round(clas / c.tot * 100) : 0;
    const base = { cat: c.cat, tope, good: c.good, bad: c.bad, tot: c.tot, sin: c.sin, pctClas };
    if (pctClas < 50) return Object.assign(base, { tipo: 'sin' });
    if (!(c.bad > 0)) return Object.assign(base, { tipo: 'mantener' });
    const nuevo = Math.max(0, _cmcRedondea(tope - c.bad));
    return nuevo < tope ? Object.assign(base, { tipo: 'sug', nuevo }) : Object.assign(base, { tipo: 'mantener' });
  });
  const orden = { sug: 0, mantener: 1, sin: 2 };
  sugs.sort((a, b) => (orden[a.tipo] - orden[b.tipo]) || (b.tope - (b.nuevo != null ? b.nuevo : b.tope)) - (a.tope - (a.nuevo != null ? a.nuevo : a.tope)));
  return { v, mk, m1, m2, sugs, totalBase: total };
}
function _cmcSel(M) {   // borrador: por defecto, todas las sugerencias tildadas (nada se aplica hasta «Cerrar»)
  if (!_cmcDraft || _cmcDraft.mk !== M.mk) _cmcDraft = { mk: M.mk, sel: {}, init: false };
  if (!_cmcDraft.init) { M.sugs.forEach(s => { if (s.tipo === 'sug') _cmcDraft.sel[s.cat] = true; }); _cmcDraft.init = true; }
  return _cmcDraft.sel;
}
const _cmcTildadas = M => { const sel = _cmcSel(M); return M.sugs.filter(s => s.tipo === 'sug' && sel[s.cat]); };
const _cmcTotalVivo = M => M.totalBase - _cmcTildadas(M).reduce((a, s) => a + (s.tope - s.nuevo), 0);

function _cmcPaso1(M) {
  const m = M.m1, mes = _cmcMes(M.mk), titulo = CAL_MONTHS[+M.mk.slice(5, 7) - 1];
  if (m.pct == null) return `<div class="cie-stp cmc-s1"><h4>1 · ${escHtml(titulo)} en números</h4><p class="cie-mut">No hay ingresos registrados en ${escHtml(mes)}: sin ingresos no se puede calcular cuánto ahorraste.</p></div>`;
  const esc = (m.pct > 50 || (m.prom != null && m.prom > 50)) ? 100 : 50, pos = x => Math.max(0, Math.min(100, x / esc * 100));
  let cmp;
  if (m.prom == null) cmp = '<span class="cmc-sub">Todavía no hay 3 meses anteriores con ingresos para compararlo con tu promedio.</span>';
  else {
    const d = Math.round(m.pct) - Math.round(m.prom), rango = _cmcMesCorto(m.promDesde) + ' a ' + _cmcMesCorto(m.promHasta);
    cmp = (d === 0 ? '<span class="cmc-eq">= igual</span>' : `<span class="${d > 0 ? 'ok-t' : 'at-t'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)} ${Math.abs(d) === 1 ? 'punto' : 'puntos'}</span>`)
      + ` ${d === 0 ? 'que' : d > 0 ? 'sobre' : 'debajo de'} tu promedio de ${escHtml(rango)} (${Math.round(m.prom)}%)`;
  }
  const ahorro = m.ingresos - m.gastos;
  const barra = `<div class="cmc-bar" role="img" aria-label="${Math.round(m.pct)}% ahorrado${m.prom != null ? ', promedio ' + Math.round(m.prom) + '%' : ''}"><u style="width:${pos(m.pct)}%"></u>${m.prom != null ? `<q style="left:${pos(m.prom)}%"></q><span style="left:${pos(m.prom)}%">tu promedio</span>` : ''}</div>
    <div class="cmc-trx"><span>0%</span><span>${esc / 2}%</span><span>${esc}%</span></div>`;
  const vals = m.serie.map(x => x.v).filter(x => x != null), sc = Math.max(30, ...vals);
  const cols = m.serie.map((x, i) => `<div class="${i === 5 ? 'nw' : i >= 2 && i <= 4 ? 'pm' : ''}" style="--v:${x.v != null ? Math.max(0, x.v) : 0}"><i></i><b>${x.v != null ? Math.round(x.v) : '—'}</b><small>${escHtml(_cmcMesCorto(x.mk))}</small></div>`).join('');
  const linea = m.prom != null ? `<s style="bottom:calc(${Math.max(0, m.prom)} / ${sc} * 64px + 16px)"></s>` : '';
  const presu = m.conTope ? `${m.dentro} de ${m.conTope}` : '—';
  return `<div class="cie-stp cmc-s1"><h4>1 · ${escHtml(titulo)} en números</h4>
    <div class="cmc-band">
      <div class="cmc-hero">
        <div class="cmc-big"><b>${Math.round(m.pct)}%</b><span>de lo que entró<br>lo ahorraste</span></div>
        <div class="cmc-cmp">${cmp}</div>
        <div>${barra}</div>
      </div>
      <div class="cmc-nums">
        <div class="cmc-ln"><span>Entró</span><em>${_cmcPeso(m.ingresos)}</em></div>
        <div class="cmc-ln"><span>Gastaste</span><em>${_cmcPeso(m.gastos)}</em></div>
        <div class="cmc-ln"><span>Ahorraste</span><em class="${ahorro >= 0 ? 'ok-t' : 'at-t'}">${_cmcPeso(ahorro)}</em></div>
        <div class="cmc-ln"><span>Presupuesto<small>${m.conTope ? 'categorías dentro del tope' : 'sin presupuesto cargado en ' + escHtml(mes)}</small></span><em>${presu}</em></div>
      </div>
      <div class="cmc-hist">
        <div class="cmc-cols" style="--sc:${sc}">${cols}${linea}</div>
        <p class="cmc-cap">% ahorrado por mes${m.prom != null ? ' · la línea es el promedio de ' + escHtml(_cmcMesCorto(m.promDesde) + ' a ' + _cmcMesCorto(m.promHasta)) : ''}</p>
      </div>
    </div></div>`;
}
function _cmcPaso2(M) {
  const m = M.m2, u = m.util, mes = _cmcMes(M.mk);
  let cab;
  if (u.valor == null) cab = `<p class="cie-mut">Todavía no marcaste ningún gasto de ${escHtml(mes)} con 👍 o 👎: no hay nada que decir de lo recortable.</p>`;
  else {
    const marc = u.pctClasificado;
    cab = `<div class="cmc-rk"><div><b class="at-t">${_cmcPeso(u.inutiles)}</b><span>👎 recortable · ${Math.round(u.valor)}% de lo que marcaste</span></div><span class="cmc-pct">marcaste el <b>${marc}%</b> del gasto</span></div>
      <div class="cmc-stack big" role="img" aria-label="Gasto de ${escHtml(mes)}: vale la pena, recortable y sin marcar"><i class="g" style="flex:${u.utiles}"></i><i class="r" style="flex:${u.inutiles}"></i><i class="n" style="flex:${Math.max(0, m.sinMarcar)}"></i></div>
      <div class="cmc-leg"><span><i style="background:var(--ok)"></i>vale la pena ${_cmcPeso(u.utiles)}</span><span><i style="background:#FF8DA0"></i>recortable ${_cmcPeso(u.inutiles)}</span><span><i class="n"></i>sin marcar ${_cmcPeso(m.sinMarcar)}</span></div>`;
  }
  const MAX = 6, filas = m.cats.slice(0, MAX).map(c => {
    const ci = getCatInfo(c.cat, 'expense');
    const dl = c.prom > 0 ? Math.round((c.tot - c.prom) / c.prom * 100) : null;
    const delta = dl == null ? '' : ` <em class="${dl > 0 ? 'at-t' : dl < 0 ? 'hb-t' : ''}">${dl > 0 ? '+' : dl < 0 ? '−' : ''}${Math.abs(dl)}%</em>`;
    const sub = _cmcPeso(c.tot) + (c.prom != null ? ' · prom. ' + _cmcPeso(c.prom) : '');
    const izq = c.bad > 0 ? `<span class="at-t">${_cmcPeso(c.bad)}</span>` : '—';
    const der = c.sin > 0 ? (c.good + c.bad === 0 ? `<span class="am-t">${_cmcPeso(c.sin)}</span>` : _cmcPeso(c.sin)) : 'todo marcado';
    const txt = izq + ' · ' + der;
    return `<div class="cmc-sb"><div class="cmc-cat"><b>${escHtml(ci.icon || '')} ${escHtml(ci.label || c.cat)}${delta}</b><small>${sub}</small></div><div><div class="cmc-stack"><i class="g" style="flex:${c.good}"></i><i class="r" style="flex:${c.bad}"></i><i class="n" style="flex:${Math.max(0, c.sin)}"></i></div><small class="cmc-v">${txt}</small></div></div>`;
  }).join('');
  const resto = m.cats.length - MAX;
  const pie = m.meses3.map((x, i) => `<span${i === 2 ? ' class="nw"' : ''}><b>${x.v != null ? Math.round(x.v) + '%' : '—'}</b>${escHtml(_cmcMesCorto(x.mk))}</span>`).join('');
  return `<div class="cie-stp cmc-col"><h4>2 · Qué fue recortable</h4>${cab}
    ${m.cats.length ? `<div class="cmc-subh">Por categoría <span>👎 · sin marcar</span></div>${filas}${resto > 0 ? `<p class="cie-nota">y ${resto} ${resto === 1 ? 'categoría más' : 'categorías más'}</p>` : ''}` : ''}
    <div class="cmc-foot"><span>Recortable sobre lo marcado, por mes</span><span class="cmc-m">${pie}</span></div></div>`;
}
function _cmcPaso3(M) {
  const nuevo = CAL_MONTHS[+M.v.nuevoMes.slice(5, 7) - 1].toLowerCase(), sel = _cmcSel(M), mes = _cmcMes(M.mk);
  const filas = M.sugs.map(s => {
    const ci = getCatInfo(s.cat, 'expense'), nm = escHtml(ci.label || s.cat);
    if (s.tipo === 'sug') {
      const txt = s.nuevo === 0 ? `<b>${_cmcPeso(0)}</b><small>${_cmcPeso(s.bad)} de ${_cmcPeso(s.tot)} fueron recortables: lo recortable cubre todo el tope</small>` : `<b>${_cmcPeso(s.nuevo)}</b><small>${_cmcPeso(s.bad)} de ${_cmcPeso(s.tot)} fueron recortables</small>`;
      return `<div class="cmc-sug${sel[s.cat] ? '' : ' off'}" data-sug="${escHtml(s.cat)}"><div>${nm}: ${_cmcPeso(s.tope)} → ${txt}</div><input type="checkbox" class="cie-cb" ${sel[s.cat] ? 'checked' : ''} data-cat="${escHtml(s.cat)}" onchange="cierreMesTog(this)" aria-label="Aplicar el tope de ${nm}: ${_cmcPeso(s.nuevo)}"></div>`;
    }
    if (s.tipo === 'mantener') return `<div class="cmc-keep"><div>${nm}: <b>mantener ${_cmcPeso(s.tope)}</b><small>${Math.round(s.good / s.tot * 100)}% vale la pena · ${s.bad > 0 ? 'solo ' + _cmcPeso(s.bad) + ' recortables' : 'nada recortable'}</small></div><span class="ok-t cmc-mono">= sin cambio</span></div>`;
    return `<div class="cmc-few"><div>${nm}: <b>sin sugerencia</b><small>Marcaste el ${s.pctClas}% · faltan ${_cmcPeso(s.sin)} por marcar</small></div></div>`;
  }).join('');
  const link = M.m2.sinMarcar > 0 ? `<button type="button" class="cmc-link" onclick="cierreMesMarcar()">Marcar los que faltan · ${_cmcPeso(M.m2.sinMarcar)} sin marcar en ${escHtml(mes)} →</button>` : '';
  const tot = _cmcTotalVivo(M);
  return `<div class="cie-stp cmc-col"><h4>3 · Topes de ${escHtml(nuevo)}</h4>
    <p class="cmc-q">Tope sugerido = el tope actual menos lo recortable, redondeado a $ 5.000. Si marcaste menos de la mitad, no se sugiere nada.</p>
    ${filas || '<p class="cie-mut">Ninguna categoría con gasto en ' + escHtml(mes) + ' tiene tope en ' + escHtml(nuevo) + '.</p>'}
    ${link}
    <div class="cmc-tot"><span>Presupuesto de ${escHtml(nuevo)}</span><b><span class="cmc-ter">${_cmcPeso(M.totalBase)} →</span> <span data-cmc-total>${_cmcPeso(tot)}</span></b></div>
    <div class="cmc-go"><button type="button" class="cie-btn" onclick="cierreMesCerrar()">Cerrar ${escHtml(mes)}</button></div></div>`;
}
function _cmcHechoHTML(M0, c) {
  const mes = _cmcMes(c.mes), nuevo = _cmcMes(c.nuevoMes);
  const lista = (c.topes || []).map(t => { const ci = getCatInfo(t.cat, 'expense'); return `<div class="cie-ln"><span>${escHtml(ci.label || t.cat)}: ${_cmcPeso(t.antes)} → <b>${_cmcPeso(t.despues)}</b></span></div>`; }).join('');
  return `<div class="brj-ttl">✦ Cierre de ${escHtml(mes)} <em>listo</em></div>
    <div class="cie-hecho"><p class="cie-mut">${(c.topes || []).length ? 'Listo: cambiaste ' + c.topes.length + ' ' + (c.topes.length === 1 ? 'tope' : 'topes') + ' de ' + escHtml(nuevo) + '. Presupuesto de ' + escHtml(nuevo) + ': ' + _cmcPeso(c.totalAntes) + ' → ' + _cmcPeso(c.totalDespues) + '.' : 'Listo: cerraste ' + escHtml(mes) + ' sin cambiar ningún tope.'}</p>${lista}
    <div class="cie-btnrow"><button type="button" class="cie-btn cmc-undo" onclick="cierreMesDeshacer()">Deshacer</button></div></div>`;
}
function renderCierreMes() {
  const el = document.getElementById('cierre-mes'); if (!el) return;
  const v = cierreMesVentana();
  if (!v) { el.innerHTML = ''; _cmcM = null; return; }
  try {
    const c = _cmcCierre(v.mes);
    if (c) { el.innerHTML = _cmcHechoHTML(null, c); _cmcM = null; return; }
    const M = _cmcModelo(v);
    if (!M) { el.innerHTML = ''; _cmcM = null; return; }
    _cmcM = M;
    el.innerHTML = `<div class="brj-ttl">✦ Cierre de ${escHtml(_cmcMes(M.mk))} <span class="cie-r"><em>3 pasos</em></span></div>
      ${_cmcPaso1(M)}<div class="cmc-23">${_cmcPaso2(M)}${_cmcPaso3(M)}</div>`;
  } catch (e) { console.error('cierre del mes', e); el.innerHTML = ''; }
}
function cierreMesTog(inp) {   // en el lugar (sin repintar la card: el foco del teclado se queda en la casilla)
  const M = _cmcM; if (!M) return;
  _cmcSel(M)[inp.dataset.cat] = inp.checked;
  const fila = inp.closest('.cmc-sug'); if (fila) fila.classList.toggle('off', !inp.checked);
  const t = document.querySelector('#cierre-mes [data-cmc-total]'); if (t) t.textContent = _cmcPeso(_cmcTotalVivo(M));
}
function cierreMesMarcar() {   // Movimientos del mes cerrado, filtrados en «sin clasificar»
  const M = _cmcM; if (!M) return;
  _txnMesAlDia(); txnActiveMonth = _txnMesCierre = M.mk; txnHistVerdictFilter = 'none'; txnHistCatFilter = txnHistCardFilter = '';
  if (typeof openBudgetOverlay === 'function') openBudgetOverlay('historial');
  if (typeof _sfPopulateHistCatFilter === 'function') _sfPopulateHistCatFilter();
  renderActivity();
}
function cierreMesCerrar() {
  const M = _cmcM; if (!M) return;
  const ticks = _cmcTildadas(M), nuevoMes = M.v.nuevoMes, mk = M.mk;
  if (!S.monthClosings || typeof S.monthClosings !== 'object' || Array.isArray(S.monthClosings)) S.monthClosings = {};
  if (!S.budgets) S.budgets = {};
  const totalAntes = M.totalBase, cambios = [], topes = [];
  let flagsAntes = null;
  if (ticks.length) {
    ensureBudgetMonth(nuevoMes);
    const b = S.budgets[nuevoMes];
    flagsAntes = { auto: b.auto, touched: b.touched };
    ticks.forEach(s => {
      // Baja las líneas de la categoría, de la más grande a la más chica, hasta que el tope llegue al sugerido (fijas: se ajusta v1; reservadas: el monto).
      const lineas = [].concat((b.fixed || []).filter(it => it.category === s.cat).map(it => ({ t: 'fixed', it, tot: _budgetItemTotal(it) })),
        (b.reserved || []).filter(it => it.category === s.cat).map(it => ({ t: 'reserved', it, tot: +it.amount || 0 })))
        .filter(l => l.tot > 0).sort((a, c) => c.tot - a.tot);
      let falta = lineas.reduce((a, l) => a + l.tot, 0) - s.nuevo;
      const antesCat = lineas.reduce((a, l) => a + l.tot, 0);
      lineas.forEach(l => {
        if (falta <= 0) return;
        const baja = Math.min(l.tot, falta), nuevoTot = l.tot - baja; falta -= baja;
        if (l.t === 'fixed') {
          const k = (+l.it.v2 || 0) * (+l.it.v3 || 0); if (!(k > 0)) return;
          const nv = Math.round(nuevoTot / k * 100) / 100;
          cambios.push({ t: 'fixed', id: l.it.id, antes: l.it.v1, despues: nv }); l.it.v1 = nv;
        } else { cambios.push({ t: 'reserved', id: l.it.id, antes: l.it.amount, despues: nuevoTot }); l.it.amount = nuevoTot; }
      });
      topes.push({ cat: s.cat, antes: antesCat, despues: s.nuevo, recortable: s.bad });
    });
    _touchBudget(b);
  }
  const totalDespues = ticks.length ? _budgetMonthTotal(nuevoMes) : totalAntes;
  S.monthClosings[mk] = { id: uid(), mes: mk, nuevoMes, cerradoAt: new Date().toISOString(), topes, cambios, flagsAntes, totalAntes, totalDespues };
  saveState();
  if (typeof renderBudget === 'function') renderBudget();
  renderBudgetSummary(); renderCierreMes();
  showToast('Cierre de ' + _cmcMes(mk) + ' hecho · podés deshacerlo');
}
function cierreMesDeshacer() {
  const v = cierreMesVentana(); if (!v) return;
  const c = _cmcCierre(v.mes); if (!c) return;
  const b = S.budgets && S.budgets[c.nuevoMes];
  let intactas = 0;
  if (b) {
    (c.cambios || []).forEach(x => {
      const it = (b[x.t] || []).find(i => i.id === x.id), campo = x.t === 'fixed' ? 'v1' : 'amount';
      if (it && it[campo] === x.despues) it[campo] = x.antes; else intactas++;   // si esa línea se editó después, no se pisa
    });
    if (c.flagsAntes) { delete b.auto; delete b.touched; if (c.flagsAntes.auto !== undefined) b.auto = c.flagsAntes.auto; if (c.flagsAntes.touched !== undefined) b.touched = c.flagsAntes.touched; }
  }
  c.deshechoAt = new Date().toISOString();
  saveState();
  if (typeof renderBudget === 'function') renderBudget();
  renderBudgetSummary(); renderCierreMes();
  showToast(intactas ? 'Cierre deshecho, salvo ' + intactas + (intactas === 1 ? ' línea que editaste' : ' líneas que editaste') + ' después' : 'Cierre deshecho: los topes volvieron como estaban');
}
