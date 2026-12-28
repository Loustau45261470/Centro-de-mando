'use strict';
// ════════════════════════════════════════════════════════════════════════
// MIS TENENCIAS — pestaña "Mis tenencias" (default) del overlay unificado
// de Cartera (ver cartera-overlay.js). Muestra las posiciones REALES de la
// cartera IOL de Tobías, generadas por una routine cloud semanal (lunes
// 8:00 ART) que commitea tenencias.json en el repo privado de datos. No escribe
// estado: la única fuente es ese JSON, que llega por CMDatos (datos-privados.js). No construye su
// propio overlay: expone renderInto(container) para que cartera-overlay.js
// la monte dentro de su pane.
// ════════════════════════════════════════════════════════════════════════

const Tenencias = (() => {
  const ARCHIVO_JSON = 'tenencias.json'; // se pide por CMDatos (Worker /datos/, repo privado)
  // Endpoint /cartera del Worker de push que ya existe (cf-worker/) — cartera IOL
  // en vivo, cacheada ~15 min. Constante fácil de cambiar si el Worker se muda.
  const URL_WORKER = 'https://cdm-push-worker.tobiasloustau11.workers.dev/cartera';
  const WORKER_TIMEOUT_MS = 6000;
  const WORKER_FRESH_TIMEOUT_MS = 15000; // "Actualizar" fuerza una consulta a IOL: tarda más que servir la caché
  // Sin secret embebido: /cartera expone datos financieros, así que se gatea
  // con el ID token de Firebase Auth (fresco, pedido en cada intento) en vez
  // de un valor fijo que quedaría legible en este repo público. `_auth` es la
  // instancia global de app.js (carga antes que este archivo — index.html).

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const num = v => (v == null || isNaN(v)) ? null : Number(v);
  const pct = v => { const n = num(v); return n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; };
  const money = (v, dec) => { const n = num(v); if (n == null) return '—'; const neg = n < 0; return (neg ? '-$' : '$') + Math.abs(n).toLocaleString('es-AR', { maximumFractionDigits: dec ?? 2 }); };
  const varCls = v => { const n = num(v); return n == null ? 'text-ter' : n > 0 ? 'text-ok' : n < 0 ? 'text-danger' : 'text-ter'; };

  let _openSimbolo = null;
  let _orden = 'valorizado'; // 'valorizado' | 'rendimiento' | 'ganancia' | 'dia' | 'semana'
  let _asc = false;          // dirección del orden (tocar el mismo orden otra vez la invierte)
  let _agrupar = true;       // lista agrupada por tipo (casilla «Agrupar por tipo»)
  let _metrica = 'rendimiento'; // qué compara el gráfico de barras
  let _mayorVal = 0, _mayorRend = 0; // escalas de las barritas de cada fila (se calculan al armar la tabla)
  let _donaVista = 'total';  // 'total' | 'acciones' — vista del gráfico "Cartera actual" (se recuerda mientras dure la sesión)
  let _donaModo = 'resultado'; // 'peso' | 'resultado' — qué muestra la dona (se recuerda mientras dure la sesión)
  let _ctx = null;   // { body, d, fuente } del último render — para repintar después de registrar una venta
  let _venta = null; // { t, generado } mientras el modal "Registrar venta" está abierto (null = ya se confirmó o se cerró)
  let _actualizando = false; // hay un "Actualizar" en vuelo: el botón se pinta deshabilitado aunque se repinte la pantalla
  let _estatico = null;      // último tenencias.json que cargó (lotes e historial para completar lo que llega en vivo)
  let _errorVivo = null;     // por qué no llegó lo en vivo: se muestra DENTRO del overlay (el toast queda debajo, z-index 200 < 950)
  let _apertura = 0;         // una respuesta de una apertura anterior no pinta en la actual
  let _motivo = null;        // con la copia en pantalla: por qué no se corrigió (sin motivo: IOL no responde)
  let _respaldo = null;      // { d, origen }: con la copia en pantalla, lo único con lo que se puede vender (nunca la copia)

  // El Worker devuelve un snapshot del portafolio: no trae lo que sale de la rutina semanal. Se completa por símbolo
  // desde el JSON estático; el valor en vivo manda si algún día el Worker lo trae. Sin estático, se muestra lo en vivo tal cual.
  const CAMPOS_SEMANALES = ['lotes', 'variacionPct', 'precioAnterior', 'ppcConfianza'];
  function fusionarEstatico(d, est) {
    const base = est && Array.isArray(est.tenencias) ? est.tenencias : null;
    if (!base || !Array.isArray(d.tenencias)) return d;
    const porSimbolo = new Map(base.filter(t => t && t.simbolo != null).map(t => [t.simbolo, t]));
    return { ...d, tenencias: d.tenencias.map(t => {
      const e = t && porSimbolo.get(t.simbolo);
      if (!e) return t;
      const extra = {};
      CAMPOS_SEMANALES.forEach(k => { if (t[k] === undefined && e[k] !== undefined) extra[k] = e[k]; });
      return { ...t, ...extra };
    }) };
  }

  function header(d) {
    const t = d.totales || {};
    return `<div class="ten-hero">
      <div class="ten-hero-lbl">Valorizado total</div>
      <div class="ten-hero-num mono">${money(num(t.valorizado) == null ? t.valorizado : num(t.valorizado) + efectivoPesos(d), 0)}</div>
      <div class="ten-hero-var mono ${varCls(t.variacionPct)}">${t.variacionPct == null ? 'Sin variación semanal registrada aún' : pct(t.variacionPct) + ' desde la última actualización'}</div>
    </div>`;
  }

  // Solo el texto cualitativo — el número (%, monto) ya se ve en la fila
  // compacta (rendimientoCompacto) que queda visible arriba mientras el
  // detalle está expandido; no repetirlo acá.
  function rendimientoBanner(t) {
    const ppc = num(t.ppc);
    const rp = num(t.rendimientoPct);
    if (ppc == null || rp == null) return '';
    const cls = rp > 0 ? 'text-ok' : rp < 0 ? 'text-danger' : 'text-ter';
    const label = rp > 0 ? '¡Estás ganando!' : rp < 0 ? 'Estás perdiendo' : 'Sin cambio';
    return `<div class="ten-rend ${cls}">${esc(label)}</div>`;
  }

  // Versión compacta del banner de ganancia/pérdida para mostrar en la fila
  // de la lista (mismo criterio de colores/null que rendimientoBanner).
  function rendimientoCompacto(t) {
    const ppc = num(t.ppc);
    const rp = num(t.rendimientoPct);
    if (ppc == null || rp == null) return `<span class="mono col-r ten-num ten-num-rend text-ter">—</span>`;
    const rm = num(t.rendimientoMonto);
    const cls = rp > 0 ? 'text-ok' : rp < 0 ? 'text-danger' : 'text-ter';
    const montoTxt = rm != null ? `<span class="ten-num-monto"> (${money(rm, 0)})</span>` : '';
    return `<span class="mono col-r ten-num ten-num-rend ${cls}">${pct(rp)}${montoTxt}</span>`;
  }

  // Clase de "mood" para la fila entera (borde/fondo sutil) según ganancia/pérdida.
  function rowMoodCls(t) {
    const rp = num(t.rendimientoPct);
    return rp == null ? '' : rp > 0 ? 'ten-row-gain' : rp < 0 ? 'ten-row-loss' : '';
  }

  function pctCartera(t, totalVal) {
    const v = num(t.valorizado);
    if (v == null || !totalVal) return `<span class="mono col-r ten-num ten-num-sec text-ter">—</span>`;
    return `<span class="mono col-r ten-num ten-num-sec">${((v / totalVal) * 100).toFixed(1)}%</span>`;
  }

  function fechaCorta(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ''));
    return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : esc(s);
  }

  // Agrupa lotes de la misma fecha y mismo precio (partes de una misma orden) sumando cantidad.
  function agruparLotes(t) {
    const lotesValidos = (Array.isArray(t.lotes) ? t.lotes : []).filter(lo => lo && typeof lo === 'object');
    const agrupados = [];
    for (const lo of lotesValidos) {
      const prev = agrupados.find(g => g.fecha === lo.fecha && num(g.precio) === num(lo.precio));
      if (prev) prev.cantidad = (num(prev.cantidad) ?? 0) + (num(lo.cantidad) ?? 0);
      else agrupados.push({ fecha: lo.fecha, cantidad: lo.cantidad, precio: lo.precio });
    }
    return agrupados;
  }
  function historialLotes(t) {
    const agrupados = agruparLotes(t);
    if (!agrupados.length) return '';
    const pa = num(t.precio);
    // "vs hoy": cuánto gana o pierde cada compra contra el precio actual = (precio actual − precio pagado) ÷ precio pagado.
    const vsHoy = lo => { const p = num(lo.precio); if (!p || pa == null) return '<span class="mono ten-lote-vs text-ter">—</span>'; const x = (pa / p - 1) * 100; return `<span class="mono ten-lote-vs ${varCls(x)}">${pct(x)}</span>`; };
    const filas = agrupados.map(lo => `<div class="ten-lote-item">
        <span class="mono ten-lote-fecha">${fechaCorta(lo.fecha)}</span>
        <span class="mono ten-lote-cant">${num(lo.cantidad)?.toLocaleString('es-AR') ?? '—'}</span>
        <span class="mono ten-lote-precio">${num(lo.precio) ? money(lo.precio, 4) : '—'}</span>
        ${vsHoy(lo)}
      </div>`).join('');
    return `<div class="ten-lotes">
      <div class="ten-lotes-lbl">Historial de compras</div>
      <div class="ten-lote-item ten-lote-hdr">
        <span class="ten-lote-fecha">Fecha</span>
        <span class="ten-lote-cant">Cantidad</span>
        <span class="ten-lote-precio">Precio unitario</span>
        <span class="ten-lote-vs">vs hoy</span>
      </div>
      <div class="ten-lotes-list">${filas}</div>
    </div>`;
  }

  // Ventas parciales ya registradas del activo (ciclo abierto), bajo su historial de compras.
  function ventasParciales(t) {
    const recs = typeof carteraVentasAbiertas === 'function' ? carteraVentasAbiertas(t.simbolo) : [];
    if (!recs.length) return '';
    const filas = recs.map(r => `<div class="ten-venta-item">
        <span class="mono ten-lote-fecha">${fechaCorta(r.fecha)}</span>
        <span class="mono">${num(r.unidades)?.toLocaleString('es-AR') ?? '—'}</span>
        <span class="mono">${money(r.precio, 4)}</span>
        <span class="mono ${varCls(r.resultado)}">${money(r.resultado, 2)}</span>
      </div>`).join('');
    return `<div class="ten-lotes ten-ventas">
      <div class="ten-lotes-lbl">Ventas que registraste</div>
      <div class="ten-venta-item ten-lote-hdr">
        <span>Fecha</span><span>Cantidad</span><span>Precio de venta</span><span>Resultado</span>
      </div>
      <div class="ten-ventas-list">${filas}</div>
    </div>`;
  }

  function detalleFila(t, totalVal) {
    // "Disponible p/ operar" sigue calculado con comprometido internamente,
    // aunque el campo comprometido ya no se muestra por separado en la grilla.
    const disponible = num(t.cantidad) != null && num(t.comprometido) != null ? num(t.cantidad) - num(t.comprometido) : null;
    const ppc = num(t.ppc);
    const aprox = ppc != null && t.ppcConfianza === 'aproximada'
      ? ` <span class="ten-ppc-approx" title="Estimado — el historial de operaciones no cierra exacto para este activo" aria-label="Precio promedio de compra estimado">⚠</span>`
      : '';
    const v = num(t.valorizado);
    const pctCarteraTxt = v == null || !totalVal ? '—' : `${((v / totalVal) * 100).toFixed(1)}%`;
    return `<div class="ten-detail">
      ${rendimientoBanner(t)}
      <div class="ten-detail-grid">
        <div class="ten-detail-item"><span class="ten-detail-lbl">Cantidad</span><span class="mono">${num(t.cantidad)?.toLocaleString('es-AR') ?? '—'}</span></div>
        <div class="ten-detail-item"><span class="ten-detail-lbl">Disponible p/ operar</span><span class="mono">${disponible?.toLocaleString('es-AR') ?? '—'}</span></div>
        <div class="ten-detail-item"><span class="ten-detail-lbl">Precio actual</span><span class="mono">${money(t.precio, 4)}</span></div>
        ${ppc != null ? `<div class="ten-detail-item"><span class="ten-detail-lbl">Precio promedio de compra</span><span class="mono">${money(ppc, 4)}${aprox}</span></div>` : ''}
        <div class="ten-detail-item"><span class="ten-detail-lbl">Valorizado</span><span class="mono">${money(t.valorizado, 0)}</span></div>
        <div class="ten-detail-item"><span class="ten-detail-lbl">% de la cartera</span><span class="mono">${pctCarteraTxt}</span></div>
        <div class="ten-detail-item"><span class="ten-detail-lbl">Var. último día hábil</span><span class="mono ${varCls(t.variacionDiariaPct)}">${pct(t.variacionDiariaPct)}</span></div>
        <div class="ten-detail-item"><span class="ten-detail-lbl">Variación semanal</span><span class="mono ${varCls(t.variacionPct)}">${t.variacionPct == null ? 'Sin dato aún' : pct(t.variacionPct)}</span></div>
      </div>
      <div class="ten-precio-lbl">Precio y tus compras</div>
      <div class="ten-precio" data-simbolo="${esc(t.simbolo)}"><div class="ten-precio-skel" aria-label="Cargando la serie de precios de IOL"><i></i><i></i><i></i></div></div>
      <div class="ten-actions">${notaVenta(t.simbolo)}<button type="button" class="btn btn-ghost ten-venta-btn" data-simbolo="${esc(t.simbolo)}"${_ctx && _ctx.fuente === 'copia' && !paraVender(t.simbolo) ? ' disabled' : ''}>Registrar venta</button></div>
      ${historialLotes(t)}
      ${ventasParciales(t)}
    </div>`;
  }

  // Venta con la copia en pantalla: sale del respaldo (archivo semanal o una respuesta de IOL), como si no hubiera copia.
  const paraVender = sim => _respaldo && (_respaldo.d.tenencias || []).find(x => x && x.simbolo === sim) || null;
  const deCuando = () => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(_respaldo.d.generado || '')); return _respaldo.origen + (m ? ` del ${m[2]}/${m[1]}` : ''); };
  function notaVenta(sim) {
    if (!_ctx || _ctx.fuente !== 'copia') return '';
    return `<span class="text-ter cc-nota">${paraVender(sim) ? `La venta usa ${esc(deCuando())}, no lo guardado.` : 'Para vender hace falta la respuesta de IOL.'}</span>`;
  }

  function fila(t, totalVal) {
    const abierto = _openSimbolo === t.simbolo;
    const v = num(t.valorizado), peso = v != null && totalVal ? v / totalVal * 100 : null;
    const leds = Math.max(peso ? 1 : 0, Math.round((v ?? 0) / (_mayorVal || 1) * 10));   // LED relativo a la mayor posición; el número es el % real
    return `<div class="ten-row-wrap">
      <div class="ten-row ${abierto ? 'ten-row-active' : ''} ${rowMoodCls(t)}" data-simbolo="${esc(t.simbolo)}" style="--g:${colorHex(t.simbolo)}" tabindex="0" role="button" aria-expanded="${abierto}">
        <div class="ten-row-main">
          <span class="mono bold ten-sim"><s class="ten-sim-dot"></s>${esc(t.simbolo)}</span>
          <span class="ten-tipo">${esc(t.tipo)}</span>
          <span class="mono ten-mv"><span class="ten-mv-d ${varCls(t.variacionDiariaPct)}">Día ${pct(t.variacionDiariaPct)}</span><span class="ten-mv-s ${varCls(t.variacionPct)}">Sem ${t.variacionPct == null ? '—' : pct(t.variacionPct)}</span></span>
        </div>
        <span class="mono col-r ten-num ten-num-sec ${varCls(t.variacionDiariaPct)}">${pct(t.variacionDiariaPct)}</span>
        <span class="mono col-r ten-num ten-num-sec ${varCls(t.variacionPct)}">${t.variacionPct == null ? '—' : pct(t.variacionPct)}</span>
        <div class="col-r ten-rd">${rendimientoCompacto(t)}${barraRend(t)}</div>
        <span class="mono col-r ten-num ten-val">${money(t.valorizado, 0)}</span>
        <div class="col-r ten-pw">${pctCartera(t, totalVal)}<span class="ten-leds" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i class="${i < leds ? 'on' : ''}"></i>`).join('')}</span></div>
      </div>
      ${abierto ? detalleFila(t, totalVal) : ''}
    </div>`;
  }
  // Barra de rendimiento centrada en cero (escala: la posición con mayor |%| de la vista). Sin precio de compra: sin barra.
  function barraRend(t) {
    const r = num(t.ppc) == null ? null : num(t.rendimientoPct);
    if (r == null || !_mayorRend) return '';
    const w = Math.min(1, Math.abs(r) / _mayorRend) * 50;
    return `<span class="ten-dvb" aria-hidden="true"><u class="${r >= 0 ? 'p' : 'm'}" style="${r >= 0 ? `width:${w.toFixed(1)}%` : `left:${(50 - w).toFixed(1)}%;width:${w.toFixed(1)}%`}"></u></span>`;
  }

  // Agrupa la lista en "CEDEARs y acciones" (CEDEARS/ACCIONES), "Bonos y letras"
  // (TIT.PUBLICOS/LETRAS/ONS) y "Otros" (cualquier tipo que no matchea los
  // anteriores, incl. null/undefined) — así ninguna fila desaparece nunca,
  // aunque siga sumando al total del header. Match normalizado (trim+upper)
  // para tolerar variaciones de capitalización/espaciado del JSON de origen.
  const normTipo = tipo => String(tipo ?? '').trim().toUpperCase();
  const GRUPOS = [
    { titulo: 'CEDEARs y acciones', match: tipo => normTipo(tipo) === 'CEDEARS' || normTipo(tipo) === 'ACCIONES' },
    { titulo: 'Bonos y letras', match: tipo => ['TIT. PUBLICOS', 'TIT.PUBLICOS', 'LETRAS', 'ONS'].includes(normTipo(tipo)) }
  ];

  // Totales en ARS por cuenta de Patrimonio: acciones = GRUPOS[0], bonos = GRUPOS[1]; "Otros" no va a ninguna. Pura.
  function totalesPorGrupo(d) {
    const lista = d && Array.isArray(d.tenencias) ? d.tenencias : [];
    const suma = g => Math.round(lista.reduce((a, t) => a + (t && g.match(t.tipo) ? (+t.valorizado || 0) : 0), 0) * 100) / 100;
    const ef = m => { const x = d && d.efectivo && d.efectivo[m] ? num(d.efectivo[m].saldo) : null; return x == null ? null : Math.round(x * 100) / 100; };
    // Efectivo de la cuenta IOL (saldo = incluye lo pendiente de liquidar); null si el Worker no lo trajo.
    return { acciones: suma(GRUPOS[0]), bonos: suma(GRUPOS[1]), efectivoARS: ef('ARS'), efectivoUSD: ef('USD') };
  }
  // «Vendí todo» solo vale con la prueba de que IOL contestó la lista de posiciones (`portafolioOk`): sin ella, una lista vacía puede ser
  // una respuesta rara y no se distingue.
  const vacioDudoso = d => Array.isArray(d.tenencias) && !d.tenencias.length && d.portafolioOk !== true;
  // vacio-no-borra-patrimonio: ese vacío no deja en 0 una cuenta de Acciones o Bonos con saldo (mismo vínculo que finanzas.js). No se aplica
  // nada, tampoco el efectivo: contaría la plata dos veces.
  function frenaVacio(d) {
    const cuentas = S.accounts || [];
    const nombre = a => String(a.name || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const frena = vacioDudoso(d) && ['acciones', 'bonos'].some(k => {
      const c = cuentas.find(a => a.fuente === 'cartera:' + k) || cuentas.find(a => !a.fuente && nombre(a) === k);
      return c && +c.balance;
    });
    if (frena) showToast('IOL respondió sin posiciones y no se puede confirmar: Patrimonio queda como estaba.', 6000);
    return frena;
  }
  // Efectivo en pesos (0 si no hay): suma al total de la cartera como hace IOL.
  const efectivoPesos = d => { const x = totalesPorGrupo(d).efectivoARS; return x != null && x > 0 ? x : 0; };

  function hdrRow() {
    const b = (k, l) => `<button type="button" class="ten-hdr-o ${_orden === k ? 'on' : ''} ${_orden === k && _asc ? 'asc' : ''}" data-orden="${k}" aria-label="Ordenar por ${l}">${l}</button>`;
    return `<div class="ten-row ten-hdr">
        <div class="ten-row-main"><span>Símbolo</span></div>
        <span class="col-r">${b('dia', 'Día hábil')}</span>
        <span class="col-r">${b('semana', 'Semanal')}</span>
        <span class="col-r">${b('rendimiento', 'Rendimiento')}</span>
        <span class="col-r">${b('valorizado', 'Valorizado')}</span>
        <span class="col-r">% cartera</span>
      </div>`;
  }

  // $ del día de una posición: lo que valía antes del último día hábil = valorizado ÷ (1 + variación); la diferencia es lo que se movió.
  const diaMonto = t => { const v = num(t.valorizado), d = num(t.variacionDiariaPct); return v == null || d == null ? null : v - v / (1 + d / 100); };
  // Subtotal de un grupo: valorizado, ganancia (solo lo que tiene precio de compra, ponderado por plata) y movimiento del día.
  function subtotal(rows) {
    let v = 0, gan = 0, costo = 0, h = 0, hb = 0, conH = 0;
    rows.forEach(t => { const x = num(t.valorizado) ?? 0, dm = diaMonto(t); v += x;
      const c = costoDe(t); if (c) { gan += c.gan; costo += c.costo; }   // misma regla que la dona: sin costo positivo no entra
      if (dm != null) { h += dm; hb += x - dm; conH++; } });
    return { v, gan, gp: costo > 0 ? gan / costo * 100 : null, h, hp: conH && hb > 0 ? h / hb * 100 : null };
  }
  function grupoLbl(titulo, rows, totalVal, color) {
    const s = subtotal(rows);
    const pctTxt = totalVal ? `<span class="ten-grupo-pct">· <b class="mono">${((s.v / totalVal) * 100).toFixed(0)}%</b> cartera</span>` : '';
    const sub = `<span class="ten-grupo-sub mono"><span class="ten-grupo-val">${money(s.v, 0)}</span>${s.gp == null ? '' : `<span>Ganancia <b class="ten-grupo-gan ${varCls(s.gan)}">${pct(s.gp)} · ${s.gan > 0 ? '+' : ''}${money(s.gan, 0)}</b></span>`}${s.hp == null ? '' : `<span>Hoy <b class="ten-grupo-hoy ${varCls(s.h)}">${pct(s.hp)}</b></span>`}</span>`;
    return `<div class="sec-label ten-grupo-lbl" style="--g:${color}"><span class="ten-grupo-t">${esc(titulo)}</span> ${pctTxt}${sub}</div>`;
  }

  // Órdenes: los de siempre (valorizado, rendimiento) + ganancia $, día y semana. Tocar el mismo otra vez invierte.
  // Lo que no tiene el dato va siempre al final, en cualquier dirección (las sin precio de compra, en rendimiento y ganancia).
  const ORDENES = {
    valorizado: { lbl: 'Valorizado', k: t => num(t.valorizado) },
    rendimiento: { lbl: 'Rendimiento', k: t => num(t.ppc) == null ? null : num(t.rendimientoPct) },
    ganancia: { lbl: 'Ganancia $', k: t => num(t.ppc) == null ? null : num(t.rendimientoMonto) },
    dia: { lbl: 'Día', k: t => num(t.variacionDiariaPct) },
    semana: { lbl: 'Semana', k: t => num(t.variacionPct) },
  };
  function cmpOrden(a, b) {
    const k = (ORDENES[_orden] || ORDENES.valorizado).k, x = k(a), y = k(b);
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    return _asc ? x - y : y - x;
  }

  function ordenControl() {
    const chips = Object.entries(ORDENES).map(([k, o]) => `<button type="button" class="ten-orden-chip ${_orden === k ? 'on' : ''} ${_orden === k && _asc ? 'asc' : ''}" data-orden="${k}" aria-pressed="${_orden === k}">${o.lbl}${_orden === k ? '<i aria-hidden="true">▾</i>' : ''}</button>`).join('');
    return `<div class="ten-orden-bar"><div class="ten-orden-chips" role="group" aria-label="Ordenar por">${chips}</div>
      <label class="ten-agrupar">Agrupar por tipo <input type="checkbox" class="ten-agrupar-ck" ${_agrupar ? 'checked' : ''}></label></div>`;
  }

  // Banda «Hoy»: cuánto se movió la cartera en el último día hábil ($ y %), cuántas suben y bajan, la mejor y la peor.
  function bandaHoy(d) {
    const ps = (d.tenencias || []).filter(t => t && (num(t.valorizado) ?? 0) > 0 && num(t.variacionDiariaPct) != null);
    if (!ps.length) return '';
    const s = subtotal(ps), ord = ps.slice().sort((a, b) => num(b.variacionDiariaPct) - num(a.variacionDiariaPct));
    const sube = ps.filter(t => num(t.variacionDiariaPct) > 0).length, baja = ps.filter(t => num(t.variacionDiariaPct) < 0).length;
    const leds = ord.map(t => { const v = num(t.variacionDiariaPct); return `<i class="${v === 0 ? 'z' : v > 0 ? 'up' : 'dn'}" style="opacity:${v === 0 ? 1 : (.45 + .55 * Math.min(1, Math.abs(v) / 2)).toFixed(2)}" title="${esc(t.simbolo)} ${pct(v)}"></i>`; }).join('');
    const mej = ord[0], peo = ord[ord.length - 1];
    return `<div class="ten-hoy" aria-label="Variación de la cartera en el último día hábil">
      <div><small>Hoy · día hábil</small><span class="mono ten-hoy-pct ${varCls(s.h)}">${pct(s.hp)}</span><span class="mono ten-hoy-monto ${varCls(s.h)}">${s.h > 0 ? '+' : ''}${money(s.h, 0)}</span></div>
      <div class="ten-hoy-barra"><small class="ten-hoy-cuenta">${sube} suben · ${baja} bajan · ${ps.length - sube - baja} sin cambio</small><div class="ten-hoy-leds" style="--n:${ps.length}">${leds}</div></div>
      <div class="ten-hoy-mm mono"><span>Mejor <b class="ten-hoy-mejor ${varCls(mej.variacionDiariaPct)}">${esc(mej.simbolo)} ${pct(mej.variacionDiariaPct)}</b></span><span>Peor <b class="ten-hoy-peor ${varCls(peo.variacionDiariaPct)}">${esc(peo.simbolo)} ${pct(peo.variacionDiariaPct)}</b></span></div>
    </div>`;
  }

  // Comparador de barras: una barra por posición con valorizado > 0.
  function barrasItems(d) {
    _colMapa = coloresCartera(d);
    const tot = num((d.totales || {}).valorizado) || (d.tenencias || []).reduce((a, t) => a + (num(t && t.valorizado) ?? 0), 0);
    return (d.tenencias || []).filter(t => t && (num(t.valorizado) ?? 0) > 0).map(t => {
      const conPpc = num(t.ppc) != null, r = conPpc ? num(t.rendimientoPct) : null, g = conPpc ? num(t.rendimientoMonto) : null, dm = diaMonto(t), v = num(t.valorizado);
      return { id: String(t.simbolo), color: colorHex(t.simbolo),
        v: { rendimiento: r, ganancia: g, dia: num(t.variacionDiariaPct), semana: num(t.variacionPct), peso: tot ? v / tot * 100 : null },
        det: { rendimiento: conPpc ? `${TenGraf.kf(num(t.ppc))}→${TenGraf.kf(num(t.precio) ?? 0)}` : 'sin precio de compra', ganancia: r == null ? 'sin precio de compra' : pct(r, 1),
          dia: dm == null ? '' : (dm > 0 ? '+' : '') + TenGraf.corto(dm), semana: t.variacionPct == null ? 'sin dato aún' : TenGraf.corto(v), peso: TenGraf.corto(v) } };
    });
  }

  // ── Gráfico "Cartera actual": dona "reactor" (holo-anillos.js, mismo holograma que Patrimonio). ──
  // El ancho de cada porción es su peso; la corona de afuera es su ganancia o pérdida contra lo que costó (verde/roja,
  // alto proporcional al %). Cada empresa lleva su propio color (ver «Color por empresa»); el tipo de activo va en la ficha.
  const DONA_RGB_OTROS = [128, 146, 170];
  const DONA_UMBRAL_OTROS = 2;   // % por debajo del cual una posición se agrupa en "Otros"
  const DONA_UMBRAL_ETIQUETA = .05;   // solo las de 5 % o más llevan etiqueta con línea guía (las demás: al tocar y en la leyenda)
  const DONA_VISTAS = [
    { id: 'total', lbl: 'Total cartera', centro: 'Total', vacio: 'Sin posiciones en la cartera' },
    { id: 'acciones', lbl: 'Solo acciones', centro: 'Acciones', vacio: 'Sin acciones ni CEDEARs en la cartera' }
  ];
  const DONA_MODOS = [{ id: 'peso', lbl: 'Peso' }, { id: 'resultado', lbl: 'Resultado' }];
  const familia = tipo => { const n = normTipo(tipo); return n === 'CEDEARS' || n === 'ACCIONES' ? n : GRUPOS[1].match(tipo) ? 'BONOS' : 'OTRO'; };
  // ── Color por empresa ──
  // Cada empresa o ETF conocido lleva su color de marca; el resto sale de una paleta de 16 matices bien separados
  // (estable: mismo símbolo, mismo color). El tipo de activo (CEDEAR / Acción / Bono) es un dato de la ficha, no el color.
  const COLOR_MARCA = {
    // tecnología
    MSFT: '#00A4EF', GOOGL: '#4285F4', GOOG: '#4285F4', AMZN: '#FF9900', META: '#0866FF', NVDA: '#76B900', TSLA: '#E31937', NFLX: '#E50914',
    ADBE: '#FA0F00', ORCL: '#C74634', CRM: '#00A1E0', INTC: '#0071C5', AMD: '#ED1C24', QCOM: '#3253DC', AVGO: '#CC092F', CSCO: '#049FD9',
    IBM: '#1F70C1', MU: '#1E3A9E', TSM: '#D2232A', ASML: '#009AD8', SHOP: '#95BF47', SPOT: '#1DB954', ABNB: '#FF5A5F', SNOW: '#29B5E8',
    ZM: '#2D8CFF', DIS: '#113CCF', BABA: '#FF6A00', JD: '#E1251B', BIDU: '#2932E1', PBR: '#00A859', VALE: '#007E7A', TM: '#EB0A1E',
    // consumo, salud, industria, energía
    NKE: '#F36B21', SBUX: '#00704A', KO: '#F40009', PEP: '#005CB9', MCD: '#FFC72C', WMT: '#0071CE', COST: '#E31837', HD: '#F96302',
    TGT: '#CC0000', PG: '#003DA5', JNJ: '#D51900', PFE: '#0093D0', MRK: '#00857C', LLY: '#D52B1E', XOM: '#ED1B2D', CVX: '#0054A4',
    BA: '#1D439C', CAT: '#FFCD11', GE: '#3B73B9', F: '#0F5AD1', GM: '#0170CE', T: '#00A8E0', VZ: '#CD040B',
    // pagos y finanzas
    MELI: '#FFE600', NU: '#8A05BE', V: '#3B8BFF', MA: '#EB001B', PYPL: '#009CDE', AXP: '#006FCF', JPM: '#117ACA', BAC: '#E31837',
    C: '#056DAE', WFC: '#D71E28', GS: '#6F9FD8', MS: '#0073CF', COIN: '#0052FF', MSTR: '#D9232E',
    // Argentina (ADRs y acciones locales)
    YPF: '#0A5AA8', GGAL: '#F37021', BMA: '#1A3E8F', BBAR: '#1464A5', SUPV: '#E2231A', PAM: '#00A859', TEO: '#0066B3', CRESY: '#F7931E',
    GLOB: '#BFD730', DESP: '#E01E5A', LOMA: '#8BC53F', VIST: '#00A9CE', TXAR: '#00B4D8', ALUA: '#9AA7B5', TGSU2: '#4C9F70', EDN: '#004A8F',
    // ETFs
    SPY: '#2DD4BF', QQQ: '#E040A0', DIA: '#7B8CDE', EEM: '#A41E36', IWM: '#1E88E5', VOO: '#96151D', GLD: '#D4AF37', BITO: '#F7931A', IBIT: '#F7931A',
    ARKK: '#2563EB', XLE: '#E8590C', XLF: '#1D6FA5', XLK: '#7C4DFF', XLV: '#12A594', XLU: '#EAB308', XLI: '#7A8B99', XLP: '#E5484D', XLY: '#F76B15', XLB: '#8E6D4F'
  };
  const COLOR_PALETA = ['#D5565D', '#00B596', '#BE5BAC', '#6FAA36', '#8771DE', '#C08E00', '#008CDF', '#E5703D', '#00A0AC', '#E16797', '#00A159', '#B876DD', '#8D8D00', '#6B90F9', '#C66D00', '#00AADD'];
  const COLOR_SEP = 14;   // distancia mínima (OKLab ×100) entre dos posiciones de la cartera; debajo de eso se separan
  const _lin = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
  const _gam = c => 255 * (c <= .0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - .055);
  function _lab(rgb) {
    const [r, g, b] = rgb.map(v => _lin(v / 255));
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  function _rgb(L, a, b) {
    const l = Math.pow(L + .3963377774 * a + .2158037573 * b, 3), m = Math.pow(L - .1055613458 * a - .0638541728 * b, 3), s = Math.pow(L - .0894841775 * a - 1.291485548 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
      .map(v => Math.round(Math.min(255, Math.max(0, _gam(Math.min(1, Math.max(0, v)))))));
  }
  const _hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const _dE = (x, y) => { const p = _lab(x), q = _lab(y); return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  // Luminosidad en OKLab: los colores de marca oscuros se suben lo justo (brillan en el holograma) y los muy claros se bajan un poco.
  function _brillo(rgb, dL) {
    const [L, a, b] = _lab(rgb), C = Math.hypot(a, b), h = Math.atan2(b, a), L2 = Math.min(.9, Math.max(.5, L + (dL || 0)));
    return _rgb(L2, C * Math.cos(h), C * Math.sin(h));
  }
  const _hashSim = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
  const _normSim = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Un color por símbolo para TODA la cartera (de mayor a menor posición): dona, leyenda, barras y filas usan el mismo.
  // Si el color de marca queda muy parecido a uno ya asignado se separa en luminosidad; si no alcanza, o no hay marca, sale de la paleta.
  let _colCache = { firma: '', mapa: new Map() };
  function coloresCartera(d) {
    const pos = ((d && d.tenencias) || []).filter(t => t && (num(t.valorizado) ?? 0) > 0).sort((a, b) => num(b.valorizado) - num(a.valorizado));
    const firma = pos.map(t => t.simbolo + ':' + t.valorizado).join('|');
    if (firma === _colCache.firma) return _colCache.mapa;
    const mapa = new Map(), usados = [];
    const lejos = c => usados.reduce((m, u) => Math.min(m, _dE(c, u)), 1e9);
    const asignar = (sim, cand) => {
      let c = cand.find(x => lejos(x) >= COLOR_SEP);
      if (!c && cand.length > 4) c = cand.reduce((mejor, x) => lejos(x) > lejos(mejor) ? x : mejor, cand[0]);   // sin lugar: el más alejado
      if (c) { mapa.set(sim, c); usados.push(c); }
    };
    const unicos = pos.map(t => String(t.simbolo)).filter((s, i, a) => a.indexOf(s) === i);
    const marca = s => COLOR_MARCA[_normSim(s)] ? _brillo(_hex(COLOR_MARCA[_normSim(s)])) : null;
    // 1º las marcas (de mayor a menor posición): su color, o ese mismo matiz más claro / más oscuro si choca con otra marca
    unicos.forEach(s => { const m = marca(s); if (m) asignar(s, [m, _brillo(m, .12), _brillo(m, -.12), _brillo(m, .22)]); });
    // 2º el resto (sin marca, o con la marca ya ocupada): paleta desde el corrimiento de su hash, saltando lo que choca
    unicos.filter(s => !mapa.has(s)).forEach(s => {
      const h0 = _hashSim(_normSim(s));
      asignar(s, COLOR_PALETA.map((_, k) => _brillo(_hex(COLOR_PALETA[(h0 + k) % COLOR_PALETA.length]))));
    });
    _colCache = { firma, mapa };
    return mapa;
  }
  const rgbHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  let _colMapa = new Map();   // símbolo → [r,g,b] de la cartera que se está pintando (lo fija cada render)
  const colorHex = sim => rgbHex(_colMapa.get(String(sim)) || DONA_RGB_OTROS);
  const famLbl = { CEDEARS: 'CEDEAR', ACCIONES: 'Acción', BONOS: 'Bono / letra', OTRO: 'Otro' };
  // Costo y ganancia de una posición: costo = valorizado − ganancia en $. Sin precio de compra no hay costo: null (nunca 0 %).
  function costoDe(t) {
    const v = num(t.valorizado), rm = num(t.rendimientoMonto);
    if (num(t.ppc) == null || rm == null || v == null) return null;
    const costo = v - rm;
    return costo > 0 ? { costo, gan: rm } : null;
  }

  // Posiciones válidas de la vista (valorizado > 0), % sobre la suma de ESAS posiciones, de mayor a menor;
  // las menores al umbral se agrupan al final como "Otros". res = (valorizado − costo) / costo en %, o null sin costo.
  function donaDatos(d, vista) {
    const solo = vista === 'acciones' ? GRUPOS[0].match : () => true;
    const pos = (d.tenencias || []).filter(t => t && solo(t.tipo) && (num(t.valorizado) ?? 0) > 0)
      .map(t => ({ t, simbolo: String(t.simbolo ?? '—'), v: num(t.valorizado), c: costoDe(t), fam: familia(t.tipo) }))
      .sort((a, b) => b.v - a.v);
    const total = pos.reduce((a, p) => a + p.v, 0);
    if (!total) return { total: 0, items: [] };
    const items = [], otros = [], cm = coloresCartera(d);
    _colMapa = cm;
    for (const p of pos) {
      const pc = (p.v / total) * 100;
      if (pc < DONA_UMBRAL_OTROS) { otros.push(p); continue; }
      items.push({ simbolo: p.simbolo, v: p.v, pct: pc, t: p.t, fam: p.fam, res: p.c ? p.c.gan / p.c.costo * 100 : null, gan: p.c ? p.c.gan : null,
        rgb: cm.get(p.simbolo) || DONA_RGB_OTROS });
    }
    if (otros.length) {
      const v = otros.reduce((a, p) => a + p.v, 0), cs = otros.filter(p => p.c), costo = cs.reduce((a, p) => a + p.c.costo, 0), gan = cs.reduce((a, p) => a + p.c.gan, 0);
      items.push({ simbolo: 'Otros', v, pct: (v / total) * 100, otros: true, miembros: otros, res: costo > 0 ? gan / costo * 100 : null, gan: costo > 0 ? gan : null, rgb: DONA_RGB_OTROS });
    }
    // Redondeo a 1 decimal repartiendo el resto (mayor resto) para que la leyenda sume exactamente 100,0%.
    const dec = items.map(it => Math.floor(it.pct * 10));
    let falta = 1000 - dec.reduce((a, x) => a + x, 0);
    items.map((it, i) => i).sort((a, b) => (items[b].pct * 10 - dec[b]) - (items[a].pct * 10 - dec[a]))
      .forEach(i => { if (falta > 0) { dec[i]++; falta--; } });
    items.forEach((it, i) => { it.pct = dec[i] / 10; });
    return { total, items };
  }

  // Ganancia o pérdida de la vista: $ = suma de lo ganado; % = esa suma sobre lo que costó (valorizado − ganado),
  // ponderado por plata y no promedio simple. Las posiciones sin precio de compra no entran y se cuentan aparte.
  function gananciaVista(d, vista) {
    const solo = vista === 'acciones' ? GRUPOS[0].match : () => true;
    let gan = 0, costo = 0, con = 0, sin = 0;
    (d.tenencias || []).filter(t => t && solo(t.tipo) && (num(t.valorizado) ?? 0) > 0).forEach(t => {
      const c = costoDe(t);   // misma regla que la dona: sin costo positivo no entra (ppc null o costo 0)
      if (!c) { sin++; return; }
      gan += c.gan; costo += c.costo; con++;
    });
    return { gan, costo, pct: costo > 0 ? (gan / costo) * 100 : null, con, sin };
  }

  function gananciaHtml(d) {
    const filas = DONA_VISTAS.map(v => {
      const g = gananciaVista(d, v.id);
      if (!g.con) return `<div class="ten-gan-fila"><span class="ten-gan-lbl">${v.lbl}</span><span class="mono text-ter">—</span></div>`;
      const cls = g.gan > 0 ? 'text-ok' : g.gan < 0 ? 'text-danger' : 'text-ter';
      const signo = g.gan > 0 ? '+' : '';
      const nota = g.sin ? `<span class="ten-gan-nota">${g.sin} sin precio de compra, no ${g.sin === 1 ? 'entra' : 'entran'}</span>` : '';
      return `<div class="ten-gan-fila"><span class="ten-gan-lbl">${v.lbl}${nota}</span><span class="mono ${cls}">${g.pct == null ? '' : pct(g.pct) + ' · '}${signo}${money(g.gan, 0)}</span></div>`;
    }).join('');
    return `<div class="ten-gan" aria-label="Ganancia o pérdida respecto de lo invertido">${filas}</div>`;
  }

  const rgbCss = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  const resCls = r => r == null ? 'text-ter' : r > 0 ? 'text-ok' : r < 0 ? 'text-danger' : 'text-ter';
  const resTxt = r => r == null ? 'sin costo' : pct(r);

  function donaHtml(d) {
    const vista = DONA_VISTAS.find(v => v.id === _donaVista) || DONA_VISTAS[0];
    const { items } = donaDatos(d, vista.id);
    const chips = DONA_VISTAS.map(v => `<button type="button" class="ten-orden-chip ${v.id === vista.id ? 'on' : ''}" data-dona="${v.id}" aria-pressed="${v.id === vista.id}">${v.lbl}</button>`).join('');
    const modos = DONA_MODOS.map(m => `<button type="button" class="ten-orden-chip ${m.id === _donaModo ? 'on' : ''}" data-modo="${m.id}" aria-pressed="${m.id === _donaModo}">${m.lbl}</button>`).join('');
    const cuerpo = !items.length
      ? `<div class="empty-state ten-dona-vacio">${vista.vacio}</div>`
      : `<div class="ten-dona-body">
          <div class="ten-dona-chart"><canvas role="img" aria-label="Distribución de la cartera: ${esc(vista.lbl)}"></canvas>
            <div class="ten-dona-centro"><span class="ten-dona-centro-lbl"></span><span class="mono ten-dona-centro-num"></span><span class="ten-dona-centro-sub"></span></div></div>
          <div class="ten-dona-lado">
            <div class="ten-dona-ficha" aria-live="polite"></div>
            <ul class="ten-dona-leyenda">${leyendaHtml(items)}</ul>
          </div>
        </div>`;
    return `<div class="card ten-card ten-dona">
      <div class="sec-label ten-grupo-lbl">Cartera actual</div>
      <div class="ten-dona-ctl">
        <div class="ten-orden-chips ten-dona-chips" role="group" aria-label="Vista del gráfico">${chips}</div>
        <div class="ten-orden-chips ten-dona-modos" role="group" aria-label="Qué muestra la dona">${modos}</div>
      </div>
      ${gananciaHtml(d)}
      ${cuerpo}
    </div>`;
  }
  function leyendaHtml(items) {
    return items.map(it => `<li><button type="button" class="ten-dona-item" data-id="${esc(it.simbolo)}" style="--a:${rgbCss(it.rgb)}"><span class="ten-dona-dot"></span><span class="mono ten-dona-sim">${esc(it.simbolo)}</span><span class="mono ten-dona-pct">${it.pct.toFixed(1)}%</span><span class="mono ten-dona-res ${resCls(it.res)}">${resTxt(it.res)}</span></button></li>`).join('');
  }

  // Ficha de la porción elegida (tocar o pasar el mouse). Sin elegir: una línea de ayuda.
  function fichaHtml(it, total) {
    if (!it) return '<div class="ten-dona-hint"><i class="ten-hint-ico" aria-hidden="true"></i><span>Tocá o pasá el mouse por una porción<br>para ver su ficha.</span></div>';
    const peso = `<div><small>Peso</small><b class="mono">${it.pct.toFixed(1)}%</b><i class="mono">${money(it.v, 0)}</i></div>`;
    const gan = it.res == null
      ? '<div><small>Ganancia</small><b class="mono text-ter">—</b><i>sin precio de compra</i></div>'
      : `<div><small>Ganancia</small><b class="mono ten-ficha-res ${resCls(it.res)}">${pct(it.res)}</b><i class="mono ${resCls(it.res)}">${it.gan > 0 ? '+' : ''}${money(it.gan, 0)}</i></div>`;
    const barra = it.res == null ? '' : (() => { const half = Math.min(1, Math.abs(it.res) / 60) * 50;
      return `<div class="ten-ficha-dv ${it.res >= 0 ? 'up' : 'dn'}"><u style="${it.res >= 0 ? `left:50%;width:${half}%` : `left:${50 - half}%;width:${half}%`}"></u></div><div class="ten-ficha-dvl"><span>−60 %</span><span>contra lo que pagaste</span><span>+60 %</span></div>`; })();
    if (it.otros) {
      const filas = it.miembros.map(p => { const r = p.c ? p.c.gan / p.c.costo * 100 : null;
        return `<div class="ten-ficha-otro"><b class="mono">${esc(p.simbolo)}</b><span class="mono">${(p.v / total * 100).toFixed(1)}%</span><span class="mono ${resCls(r)}">${resTxt(r)}</span></div>`; }).join('');
      return `<div class="ten-ficha-h"><b class="mono">Otros</b><span>${it.miembros.length} posiciones menores al ${DONA_UMBRAL_OTROS} %</span></div><div class="ten-ficha-mx">${peso}${gan}</div>${filas}`;
    }
    const hoy = num(it.t.variacionDiariaPct);
    return `<div class="ten-ficha-h"><b class="mono">${esc(it.simbolo)}</b><span>${esc(it.t.descripcion || '')}</span><em>${famLbl[it.fam]}</em></div>
      <div class="ten-ficha-mx">${peso}${gan}<div><small>Valorizado</small><b class="mono">${money(it.v, 0)}</b><i>en IOL</i></div><div><small>Día hábil</small><b class="mono ${varCls(hoy)}">${pct(hoy)}</b><i>variación del precio</i></div></div>${barra}`;
  }

  let _donaInst = null, _donaIntro = false;   // instancia viva de la dona y si ya hizo el encendido en esta apertura del overlay
  function donaSpec(items, total) {
    const res = _donaModo === 'resultado';
    return [{ NC: 96, r0: .7, r1: .94, rows: 2, labels: true, lmin: DONA_UMBRAL_ETIQUETA, inPct: true, items: items.map(it => ({
      id: it.simbolo, label: it.simbolo, value: it.v, rgb: it.rgb, res: it.res,
      lsub: res ? resTxt(it.res) : money(it.v, 0), lcol: res ? (it.res == null ? '#8BA5C0' : it.res >= 0 ? '#7CF5B8' : '#FF8DA0') : null,
      sub: `${it.pct.toFixed(1)}% · <span class="${resCls(it.res)}">${resTxt(it.res)}</span>` })) }];
  }
  function donaCentro(d, total) {
    const vista = DONA_VISTAS.find(v => v.id === _donaVista) || DONA_VISTAS[0];
    if (_donaModo !== 'resultado') return { totalText: money(total, 0), centroLbl: vista.centro, aria: 'Distribución de la cartera, ' + vista.lbl };
    const g = gananciaVista(d, vista.id);
    if (!g.con) return { totalText: '—', centroLbl: 'Ganancia', centroSub: 'sin precio de compra', aria: 'Ganancia de la cartera, ' + vista.lbl };
    return { totalText: (g.gan > 0 ? '+' : '') + money(g.gan, 0), centroLbl: 'Ganancia', aria: 'Ganancia de la cartera, ' + vista.lbl,
      centroSub: `<span class="${resCls(g.pct)}">${pct(g.pct)}</span> sobre ${money(g.costo, 0)}` };
  }

  // Pinta (o repinta) la tarjeta de la dona dentro de body. Destruye la instancia previa antes de crear otra:
  // el canvas viejo ya no existe tras un innerHTML nuevo. Filtro y modo se cambian en el lugar (la dona anima la transición).
  function pintarDona(body, d) {
    if (_donaInst) { _donaInst.destroy(); _donaInst = null; }
    const card = body.querySelector('.ten-dona');
    if (!card) return;
    const reemplazar = () => { const tmp = document.createElement('div'); tmp.innerHTML = donaHtml(d); card.replaceWith(tmp.firstElementChild); pintarDona(body, d); };
    card.querySelectorAll('.ten-orden-chip[data-dona]').forEach(btn => btn.addEventListener('click', () => {
      if (_donaVista === btn.dataset.dona) return;
      const antes = donaDatos(d, _donaVista).items.length;
      _donaVista = btn.dataset.dona;
      const { items, total } = donaDatos(d, _donaVista);
      if (!antes || !items.length || !_donaInst) { reemplazar(); body.querySelector('.ten-dona .ten-orden-chip[data-dona="' + _donaVista + '"]')?.focus(); return; }
      card.querySelectorAll('.ten-orden-chip[data-dona]').forEach(b => { const on = b.dataset.dona === _donaVista; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      card._items = items; card._total = total;
      card.querySelector('.ten-dona-leyenda').innerHTML = leyendaHtml(items); enlazarLeyenda(card);
      _donaInst.setRings(donaSpec(items, total), { anim: true, ...donaCentro(d, total) });
    }));
    card.querySelectorAll('.ten-orden-chip[data-modo]').forEach(btn => btn.addEventListener('click', () => {
      if (_donaModo === btn.dataset.modo) return;
      _donaModo = btn.dataset.modo;
      card.querySelectorAll('.ten-orden-chip[data-modo]').forEach(b => { const on = b.dataset.modo === _donaModo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      if (!_donaInst) return;
      _donaInst.setCorona(_donaModo === 'resultado');
      _donaInst.setRings(donaSpec(card._items, card._total), { anim: true, ...donaCentro(d, card._total) });
    }));
    const canvas = card.querySelector('canvas');
    if (!canvas || typeof HoloAnillos === 'undefined') return;   // sin el motor queda la leyenda sola
    const { items, total } = donaDatos(d, _donaVista);
    card._items = items; card._total = total;
    const ficha = card.querySelector('.ten-dona-ficha');
    ficha.innerHTML = fichaHtml(null);
    _donaInst = HoloAnillos.create({
      canvas, centroLbl: card.querySelector('.ten-dona-centro-lbl'), centroNum: card.querySelector('.ten-dona-centro-num'), centroSub: card.querySelector('.ten-dona-centro-sub'),
      fmt: v => money(v, 0), pct: f => (f * 100).toFixed(1) + '%', maxR: 160, corona: _donaModo === 'resultado', glow: '255,106,213', sinEntrada: _donaIntro,
      onTarget: s => {
        const it = s ? card._items.find(x => x.simbolo === s.id) : null;
        ficha.innerHTML = fichaHtml(it, card._total);
        ficha.style.setProperty('--a', s ? s.color : '');
        ficha.classList.toggle('on', !!it);
        card.querySelectorAll('.ten-dona-item').forEach(b => b.classList.toggle('on', !!it && b.dataset.id === it.simbolo));
        card.querySelector('.ten-dona-leyenda').classList.toggle('dim', !!it);
      }
    });
    _donaIntro = true;
    enlazarLeyenda(card);
    _donaInst.setRings(donaSpec(items, total), { ...donaCentro(d, total) });
  }
  function enlazarLeyenda(card) {
    card.querySelectorAll('.ten-dona-item').forEach(b => b.addEventListener('click', () => _donaInst && _donaInst.select(0, b.dataset.id)));
  }

  function tabla(d) {
    const todas = (d.tenencias || []);
    _colMapa = coloresCartera(d);
    const totalPos = num((d.totales || {}).valorizado);
    const totalVal = totalPos == null ? null : totalPos + efectivoPesos(d);   // el % cartera incluye el efectivo: todo suma 100
    _mayorVal = Math.max(0, ...todas.map(t => num(t && t.valorizado) ?? 0));
    _mayorRend = Math.max(0, ...todas.filter(t => t && num(t.ppc) != null && num(t.rendimientoPct) != null).map(t => Math.abs(num(t.rendimientoPct))));
    const matcheadas = new Set();
    const grupos = GRUPOS.map((g, i) => {
      const rows = todas.filter(t => g.match(t.tipo)).sort(cmpOrden);
      rows.forEach(t => matcheadas.add(t));
      return { titulo: g.titulo, rows, color: i ? '#A78BFA' : '#3DE8FF' };
    });
    const otros = todas.filter(t => !matcheadas.has(t)).sort(cmpOrden);
    if (otros.length) grupos.push({ titulo: 'Otros', rows: otros, color: '#FF6AD5' });
    const gruposConDatos = grupos.filter(g => g.rows.length);
    if (!gruposConDatos.length && !efectivoPesos(d) && !(totalesPorGrupo(d).efectivoUSD > 0)) {
      return `${ordenControl()}<div class="card ten-card"><div class="empty-state">Sin tenencias en cartera</div></div>`;
    }
    const barras = `<div class="card ten-card ten-barras">${TenGraf.barrasHtml(barrasItems(d), _metrica)}</div>`;
    const lista = _agrupar ? gruposConDatos : [{ titulo: 'Todas las posiciones', rows: todas.slice().sort(cmpOrden), color: '#7DD3FC' }];
    return barras + bandaHoy(d) + ordenControl() + lista.map(g => `<div class="card ten-card">
      ${grupoLbl(g.titulo, g.rows, totalVal, g.color)}
      ${hdrRow()}
      ${g.rows.map(t => fila(t, totalVal)).join('')}
    </div>`).join('') + efectivoCard(d, totalVal);
  }

  // «Efectivo en IOL»: pesos (suman al total) y, si hay, dólares aparte sin convertir. Mismo rótulo de grupo que las posiciones.
  function efectivoCard(d, totalVal) {
    const e = totalesPorGrupo(d), ars = e.efectivoARS > 0 ? e.efectivoARS : 0, usd = e.efectivoUSD > 0 ? e.efectivoUSD : 0;
    if (!ars && !usd) return '';
    const pctTxt = ars && totalVal ? `<span class="ten-grupo-pct">· <b class="mono">${((ars / totalVal) * 100).toFixed(0)}%</b> cartera</span>` : '';
    const usdTxt = usd ? `<span class="ten-ef-usd"><b>US$ ${usd.toLocaleString('es-AR', { maximumFractionDigits: 2 })}</b></span>` : '';
    return `<div class="card ten-card ten-efectivo"><div class="sec-label ten-grupo-lbl" style="--g:#34D399"><span class="ten-grupo-t">Efectivo en IOL</span> ${pctTxt}<span class="ten-grupo-sub mono"><span class="ten-grupo-val">${money(ars, 0)}</span>${usdTxt}</span></div></div>`;
  }

  // ── Gráfico de precio en el detalle: cierres diarios de IOL (/cartera/serie) + tus compras. Caché en memoria por símbolo
  // durante la sesión (abrir y cerrar la fila no repite el pedido). Los 404 (IOL no tiene la serie, p. ej. FCI) también se
  // recuerdan; los demás errores no, así el próximo intento vuelve a pedir.
  const _series = new Map();
  let _rango = 'Máx';
  function fetchSerie(sim, desde) {
    if (_series.has(sim)) return _series.get(sim);
    const p = (async () => {
      if (typeof _auth === 'undefined' || !_auth.currentUser) return { error: 'sin sesión' };
      const idToken = await _auth.currentUser.getIdToken();
      const res = await fetchConTimeout(`${URL_WORKER}/serie?simbolo=${encodeURIComponent(sim)}&desde=${desde}`, { headers: { authorization: `Bearer ${idToken}` }, cache: 'no-store' }, WORKER_FRESH_TIMEOUT_MS);
      let j = null; try { j = await res.json(); } catch (_) { /* cuerpo no-JSON */ }
      if (!res.ok) return { error: res.status === 404 ? 'sin_serie' : (j && (j.mensaje || j.error)) || 'HTTP ' + res.status, status: res.status };
      if (!j || !Array.isArray(j.puntos)) return { error: 'respuesta sin puntos' };
      return { data: j };
    })().catch(e => ({ error: (e && e.message) || 'sin conexión' }));
    p.then(r => { if (r.error && r.status !== 404) _series.delete(sim); });
    _series.set(sim, p);
    return p;
  }
  function comprasDe(t) { return agruparLotes(t).filter(l => /^\d{4}-\d{2}-\d{2}/.test(String(l.fecha)) && num(l.precio) != null).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))); }
  function pintarPrecio(body) {
    const el = body.querySelector('.ten-precio[data-simbolo]'); if (!el || !_ctx) return;
    const t = (_ctx.d.tenencias || []).find(x => x && String(x.simbolo) === el.dataset.simbolo); if (!t) return;
    const compras = comprasDe(t), ppc = num(t.ppc), precioActual = num(t.precio);
    const base = compras.length ? new Date(compras[0].fecha.slice(0, 10) + 'T12:00:00Z').getTime() - 30 * 864e5 : Date.now() - 365 * 864e5;
    fetchSerie(String(t.simbolo), new Date(base).toISOString().slice(0, 10)).then(r => {
      if (!el.isConnected) return;
      if (r.data) {
        const pts = r.data.puntos, ult = pts.length ? +pts[pts.length - 1].cierre : null;
        // Bonos: IOL da la serie cada 100 nominales y la cartera por unidad. Si la relación es ~100, se lleva a unidad (como las compras).
        const k = ult && precioActual ? precioActual / ult : 1, escala = familia(t.tipo) === 'BONOS' && k > .008 && k < .0125 ? .01 : 1;   // solo bonos/letras
        const dibujar = rango => TenGraf.precio(el, { puntos: pts, compras, ppc, aprox: t.ppcConfianza === 'aproximada', precioActual, escala, rango, onRango: x => { _rango = x; dibujar(x); } });
        dibujar(_rango);
        return;
      }
      if (r.error !== 'sin_serie') console.warn('[tenencias] serie de precios:', r.error);
      const msg = r.error === 'sin_serie' ? 'IOL no tiene la serie de precios de este activo.' : 'No llegó la serie de precios.';
      el.innerHTML = `<div class="ten-precio-msg" role="status">${msg}${compras.length && precioActual != null ? ' Abajo, tus compras contra el precio de hoy.' : ''}</div><div class="ten-precio-resp"></div>`;
      TenGraf.comprasVsHoy(el.querySelector('.ten-precio-resp'), { compras, ppc, aprox: t.ppcConfianza === 'aproximada', precioActual });
    });
  }

  // fuente: 'live' (Worker → IOL, recién consultado) o 'estatico' (JSON commiteado,
  // último cierre de la rutina semanal). El usuario necesita saber cuál está viendo.
  // 'live-fresh' = en vivo tras tocar "Actualizar": muestra la hora en que el Worker consultó IOL.
  function metaFuente(d, fuente) {
    const gen = d.generado ? new Date(d.generado) : null;
    if (fuente === 'live-fresh') {
      if (!gen || isNaN(gen)) return 'En vivo · IOL';
      return `En vivo · Actualizado a las ${gen.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })} · IOL`;
    }
    if (fuente === 'live') {
      if (!gen) return 'En vivo · IOL';
      const minutos = Math.max(0, Math.round((Date.now() - gen.getTime()) / 60000));
      const hace = minutos < 1 ? 'hace instantes' : minutos < 60 ? `hace ${minutos} min` : `hace ${Math.round(minutos / 60)} h`;
      return `En vivo · ${hace} · IOL`;
    }
    if (!gen) return 'Último cierre · rutina semanal IOL (lunes 8:00)';
    return `Último cierre · ${gen.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} · rutina semanal IOL (lunes 8:00)`;
  }

  // `quieto`: repintado de corrección (copia → IOL), sin repetir las animaciones de entrada.
  function render(body, d, fuente, quieto) {
    _ctx = { body, d, fuente };
    hudLit(body);
    body.classList.toggle('cc-quieto', !!quieto);
    const meta = fuente === 'copia' ? CarteraCopia.marca(d.generado, !_errorVivo) : esc(metaFuente(d, fuente || 'estatico'));
    const err = _errorVivo ? `<div class="text-danger ten-act-err" role="status">${esc(fuente === 'copia' ? (_motivo || 'IOL no responde ahora.') + ' Ves lo último guardado.' : 'En vivo no disponible: ' + _errorVivo)}</div>` : '';
    body.innerHTML = `<div class="ten-act-bar"><div class="ci-meta">${meta}</div>${botonActualizar()}</div>${err}${CarteraCopia.aviso(d.deCopia)}${header(d)}${donaHtml(d)}${tabla(d)}`;
    pintarDona(body, d);
    if (window.cmSubtabs) cmSubtabs('tenencias', [
      ['composicion', 'Composición', '#3DE8FF', [body.querySelector(':scope > .ten-dona')]],
      ['comparativa', 'Comparativa', '#A78BFA', [...body.querySelectorAll(':scope > .ten-barras, :scope > .ten-hoy')]],
      ['posiciones', 'Posiciones', '#22C55E', [...body.querySelectorAll(':scope > .ten-orden-bar, :scope > .ten-card:not(.ten-dona):not(.ten-barras)')]],
    ], 'ci-body');
    // Corrección en el lugar: la subpestaña a la vista se rehace pero no vuelve a entrar; las otras entran al tocarlas, como siempre.
    if (quieto) body.querySelectorAll('.bsub-pane:not([hidden]), .bsub-b.on i').forEach(n => { n.style.animation = 'none'; });
    // El gráfico de precio mide su ancho al dibujarse: si se redibujó con la pestaña oculta, se rehace al mostrarla.
    body.querySelector('.cm-subs [data-sub="posiciones"]')?.addEventListener('click', () => pintarPrecio(body));
    body.querySelector('.ten-act-btn')?.addEventListener('click', () => actualizar(body));
    const toggle = sim => {
      if (_openSimbolo !== sim) _rango = 'Máx';
      _openSimbolo = _openSimbolo === sim ? null : sim;
      render(body, d, fuente);
      const restored = body.querySelector(`.ten-row[data-simbolo="${CSS.escape(sim)}"]`);
      if (restored) restored.focus();
    };
    body.querySelectorAll('.ten-row[data-simbolo]').forEach(row => {
      row.addEventListener('click', () => toggle(row.dataset.simbolo));
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle(row.dataset.simbolo);
        }
      });
    });
    body.querySelectorAll('.ten-venta-btn').forEach(btn => {
      btn.addEventListener('click', e => { e.stopPropagation(); abrirVenta(btn.dataset.simbolo); });
    });
    body.querySelectorAll('[data-orden]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (_orden === btn.dataset.orden) _asc = !_asc; else { _orden = btn.dataset.orden; _asc = false; }
        const chip = btn.classList.contains('ten-orden-chip');
        render(body, d, fuente);
        body.querySelector((chip ? '.ten-orden-chip' : '.ten-hdr-o') + '[data-orden="' + _orden + '"]')?.focus();
      });
    });
    body.querySelector('.ten-agrupar-ck')?.addEventListener('change', e => { _agrupar = e.target.checked; render(body, d, fuente); body.querySelector('.ten-agrupar-ck')?.focus(); });
    // Barras: cambiar de medida transforma las barras en el lugar; barra ↔ fila se iluminan juntas; tocar una barra abre su fila.
    const items = barrasItems(d);
    TenGraf.barrasPintar(body, items, _metrica);
    body.querySelectorAll('[data-metrica]').forEach(btn => btn.addEventListener('click', () => { _metrica = btn.dataset.metrica; TenGraf.barrasPintar(body, items, _metrica); }));
    const luz = sim => {
      body.querySelectorAll('.ten-bar-col, .ten-bar-hr, .ten-bar-xl [data-simbolo], .ten-row[data-simbolo]').forEach(x => x.classList.toggle('hl', x.dataset.simbolo === sim));
      body.querySelector('.ten-bar')?.classList.toggle('dim', !!sim);
    };
    body.querySelectorAll('.ten-bar-col, .ten-bar-hr, .ten-bar-xl [data-simbolo]').forEach(x => {
      x.addEventListener('mouseenter', () => luz(x.dataset.simbolo)); x.addEventListener('mouseleave', () => luz(null));
      x.addEventListener('click', () => {
        const sim = x.dataset.simbolo; if (_openSimbolo !== sim) _rango = 'Máx';
        _openSimbolo = sim; if (window.cmSubSel) cmSubSel('tenencias', 'posiciones'); render(body, d, fuente);
        body.querySelector(`.ten-row[data-simbolo="${CSS.escape(sim)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    });
    body.querySelectorAll('.ten-row[data-simbolo]').forEach(r => { r.addEventListener('mouseenter', () => luz(r.dataset.simbolo)); r.addEventListener('mouseleave', () => luz(null)); });
    pintarPrecio(body);
  }

  // ── Registrar venta: modal + historial. El cálculo y los asientos viven en finanzas.js (registrarVentaCartera). ──
  const $ = id => document.getElementById(id);

  function abrirVenta(simbolo) {
    const copia = !!_ctx && _ctx.fuente === 'copia';
    const d = copia ? _respaldo && _respaldo.d : _ctx && _ctx.d;   // copia-no-mueve-plata: la venta nunca sale de la copia
    const t = d && (d.tenencias || []).find(x => x.simbolo === simbolo);
    if (!t) return;
    const accs = (S.accounts || []).filter(a => (a.currency || 'ARS') === 'ARS' && acctVisible(a));
    const inv = accs.filter(a => a.type === 'invest');
    if (!inv.length) { showToast('Para registrar una venta primero creá una cuenta de tipo Inversión en Finanzas', 4500); return; }
    if (accs.length < 2) { showToast('Necesitás otra cuenta en pesos (por ejemplo Ualá) para recibir la plata de la venta', 4500); return; }
    const disp = carteraDisponibles(t, d.generado);
    if (disp <= 0) { showToast('No te quedan unidades de ' + t.simbolo + ' para vender hasta la próxima actualización de la cartera', 4500); return; }
    const from = inv[0];
    const to = accs.find(a => a.type === 'bank' && a.id !== from.id) || accs.find(a => a.id !== from.id);
    const opts = sel => accs.map(a => `<option value="${esc(a.id)}"${a.id === sel.id ? ' selected' : ''}>${esc(a.icon || '🏦')} ${esc(a.name)} · ${esc(fmtMoney(a.balance, a.currency))}</option>`).join('');
    $('ventaFrom').innerHTML = opts(from);
    $('ventaTo').innerHTML = opts(to);
    $('ventaTitulo').textContent = 'Registrar venta · ' + t.simbolo;
    $('ventaDisp').textContent = 'Disponibles para vender: ' + disp.toLocaleString('es-AR') + (copia ? ' · según ' + deCuando() : '');
    $('ventaUnidades').value = '';
    $('ventaPrecio').value = num(t.precio) > 0 ? montoTxt(t.precio) : '';
    _venta = { t, generado: d.generado };
    ventaPreview();
    openModal('modal-venta-activo');
  }

  function ventaValores() {
    const cv = id => String($(id).value).trim() === '' ? '' : String(parseMonto($(id).value));   // «1,5» → '1.5'; ilegible → 'NaN' (la cuenta lo rechaza)
    return { unidades: cv('ventaUnidades'), precio: cv('ventaPrecio'), fromId: $('ventaFrom').value, toId: $('ventaTo').value };
  }

  // Resumen en vivo: cuánto entra, cuánto era el costo y el resultado; avisa si el origen queda en negativo (se permite).
  function ventaPreview() {
    const res = $('ventaResumen'), warn = $('ventaWarn');
    res.innerHTML = ''; warn.textContent = ''; warn.style.display = 'none';
    if (!_venta) return;
    const v = ventaValores();
    if (v.unidades === '' || v.precio === '') return;
    const c = carteraCalcVenta({ t: _venta.t, generado: _venta.generado, unidades: v.unidades, precio: v.precio });
    if (!c.ok) { res.innerHTML = `<span class="text-danger">${esc(c.msg)}</span>`; return; }
    const cls = c.resultado > 0 ? 'text-ok' : c.resultado < 0 ? 'text-danger' : 'text-ter';
    res.innerHTML = `<div>Vendés por <b class="mono">${money(c.vendido, 2)}</b>; lo que habías puesto era <b class="mono">${money(c.costoTot, 2)}</b>.</div>
      <div class="${cls}">${c.resultado >= 0 ? 'Ganancia' : 'Pérdida'}: <b class="mono">${money(Math.abs(c.resultado), 2)}</b> (${pct(c.pct)})</div>
      <div class="text-ter ten-venta-costo">Costo por unidad: <b class="mono">${money(c.costoUnit, 4)}</b> (${c.costoOrigen === 'lotes' ? 'promedio de tus compras' : 'promedio que informa IOL'})</div>
      ${c.avisoLotes ? '<div class="move-warn ten-venta-aviso">El costo sale del promedio que informa IOL porque los lotes no coinciden.</div>' : ''}
      ${c.cierra ? '<div class="text-ter">Con esta venta ya no te queda nada de este activo.</div>' : ''}`;
    const from = (S.accounts || []).find(a => a.id === v.fromId);
    if (from && from.balance - c.costoTot < 0) {
      warn.textContent = `Ojo: "${from.name}" va a quedar en negativo (${fmtMoney(Math.round((from.balance - c.costoTot) * 100) / 100, from.currency)}). Igual se puede registrar.`;
      warn.style.display = '';
    }
  }

  function ventaConfirmar() {
    if (!_venta) return; // ya confirmada (doble clic) o cerrada
    const v = ventaValores();
    const r = registrarVentaCartera({ t: _venta.t, generado: _venta.generado, unidades: v.unidades, precio: v.precio, fromId: v.fromId, toId: v.toId });
    if (!r.ok) { showToast(r.msg, 4500); return; }
    _venta = null;
    closeModal('modal-venta-activo');
    if (_ctx) render(_ctx.body, _ctx.d, _ctx.fuente);
    const txt = r.resultado === 0 ? 'Venta registrada, sin ganancia ni pérdida'
      : `Venta registrada: ${r.resultado > 0 ? 'ganaste' : 'perdiste'} ${money(Math.abs(r.resultado), 2)}`;
    showToast(r.from.balance < 0 ? `${txt}. Ojo: "${r.from.name}" quedó en negativo` : txt, 5000);
  }

  // ── Historial: ventas de IOL + ventas registradas a mano ──
  // Ventana estable (1/1 de hace dos años): la caché del Worker es por `desde`, así que no cambia día a día.
  const URL_BASE = URL_WORKER.replace(/\/cartera$/, '');
  const OPS_TIMEOUT_MS = 25000;
  const TOL = 1e-6;
  let _histSeq = 0;

  async function fetchOperaciones() {
    if (typeof _auth === 'undefined' || !_auth || !_auth.currentUser) throw new Error('sin sesión de Firebase Auth');
    const idToken = await _auth.currentUser.getIdToken();
    const desde = (new Date().getFullYear() - 2) + '-01-01';
    const res = await fetchConTimeout(URL_BASE + '/rendimiento/operaciones?desde=' + desde, {
      headers: { authorization: `Bearer ${idToken}` }, cache: 'no-store',
    }, OPS_TIMEOUT_MS);
    if (!res.ok) throw new Error('worker HTTP ' + res.status);
    const j = await res.json();
    if (!j || !CarteraCopia.opsOk(j.operaciones)) throw new Error('formato inesperado');
    return j;
  }

  const _dias = f => Date.parse(String(f).slice(0, 10) + 'T00:00:00Z') / 86400000;

  // Ventas de IOL con su costo: promedio ponderado de las compras anteriores (de las propias operaciones de IOL), descontando lo ya vendido.
  // Sin costo confiable (se vendió más de lo que muestran las compras de la ventana, o falta un monto) → costo/resultado/cierra en null.
  function ventasDeIol(ops) {
    const lista = (Array.isArray(ops) ? ops : []).filter(o => o && (o.tipo === 'compra' || o.tipo === 'venta') && o.simbolo
      && /^\d{4}-\d{2}-\d{2}/.test(String(o.fecha)) && num(o.cantidad) > 0)
      .sort((a, b) => String(a.fecha).slice(0, 10).localeCompare(String(b.fecha).slice(0, 10)) || (a.tipo === b.tipo ? 0 : a.tipo === 'compra' ? -1 : 1) || (num(a.numero) || 0) - (num(b.numero) || 0));
    const pos = {};
    const out = [];
    for (const o of lista) {
      const cant = num(o.cantidad), mon = o.moneda === 'USD' ? 'USD' : 'ARS';
      const monto = num(o.monto) != null ? num(o.monto) : (num(o.precio) != null ? cant * num(o.precio) : null);
      const p = pos[o.simbolo + '|' + mon] || (pos[o.simbolo + '|' + mon] = { q: 0, c: 0, roto: false });
      if (o.tipo === 'compra') {
        if (monto == null) p.roto = true; else { p.q += cant; p.c += monto; }
        continue;
      }
      let costo = null, cierra = null;
      if (!p.roto && p.q > TOL && cant <= p.q + TOL) {
        costo = p.c / p.q * cant;
        p.q -= cant; p.c -= costo;
        cierra = p.q <= TOL;
        if (cierra) { p.q = 0; p.c = 0; }
      } else { p.q = 0; p.c = 0; p.roto = false; }
      out.push({ simbolo: o.simbolo, fecha: String(o.fecha).slice(0, 10), cantidad: cant, precio: num(o.precio), monto, moneda: mon,
                 costo: costo == null ? null : Math.round(costo * 100) / 100, cierra });
    }
    return out;
  }

  // Todas las ventas, de la más nueva a la más vieja. ops = null → solo las registradas a mano.
  function ventasHistorial(ops) {
    const manuales = (Array.isArray(S.carteraTx) ? S.carteraTx : []).filter(x => x && x.simbolo && /^\d{4}-\d{2}-\d{2}/.test(String(x.fecha))).map(x => ({
      simbolo: x.simbolo, fecha: String(x.fecha).slice(0, 10), cantidad: +x.unidades, precio: num(x.precio), moneda: 'ARS',
      costo: num(x.costo), monto: num(x.costo) != null && num(x.resultado) != null ? Math.round((x.costo + x.resultado) * 100) / 100 : null,
      cierra: !!x.cierra, usada: false,
    }));
    const out = [];
    for (const v of ventasDeIol(ops)) {
      const m = manuales.find(x => !x.usada && x.simbolo === v.simbolo && Math.abs(_dias(x.fecha) - _dias(v.fecha)) <= 1
        && Math.abs(x.cantidad - v.cantidad) <= TOL * Math.max(1, v.cantidad));
      if (m) { m.usada = true; out.push({ ...v, costo: m.costo, cierra: m.cierra }); } else out.push(v);
    }
    for (const m of manuales) if (!m.usada) out.push(m);
    for (const v of out) {
      v.resultado = v.costo != null && v.monto != null ? Math.round((v.monto - v.costo) * 100) / 100 : null;
      v.pct = v.resultado != null && v.costo > 0 ? v.resultado / v.costo * 100 : null;
    }
    return out.sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  function filaVenta(v) {
    const m = x => v.moneda === 'USD' ? money(x, 2).replace('$', 'US$') : money(x, 2);
    const cant = v.cantidad.toLocaleString('es-AR', { maximumFractionDigits: 6 });
    const precio = v.precio == null ? '—' : (v.moneda === 'USD' ? money(v.precio, 4).replace('$', 'US$') : money(v.precio, 4));
    const res = v.resultado == null ? '—' : `${v.resultado > 0 ? '+' : ''}${m(v.resultado)}${v.pct == null ? '' : ' · ' + pct(v.pct)}`;
    return `<div class="ten-hist-row ten-vta-row">
      <div class="ten-hist-main">
        <span class="bold ten-sim">${esc(v.simbolo)}</span>
        <span class="ten-hist-fechas">${fechaCorta(v.fecha)} · ${cant} × ${precio}${v.cierra ? ' · <b>vendiste todo</b>' : ''}</span>
      </div>
      <div class="ten-hist-res">
        <span class="bold">${v.monto == null ? '—' : 'Cobraste ' + m(v.monto)}</span>
        <span class="ten-hist-monto ten-vta-res ${varCls(v.resultado)}">${res}</span>
      </div>
    </div>`;
  }

  // estado: 'carga' (trayendo lo de IOL) | 'ok' | 'error' (solo lo manual + aviso) | 'copia' / 'copia-error' (lo guardado en este equipo, de `generado`).
  function pintarHistorial(box, ops, estado, generado, motivo) {
    const ventas = ventasHistorial(ops);
    const ciclos = typeof carteraCiclosCerrados === 'function' ? carteraCiclosCerrados() : [];
    const nota = estado === 'carga' ? '<div class="text-ter ten-hist-carga">Trayendo las ventas de IOL…</div>'
      : estado === 'error' ? '<div class="move-warn ten-hist-aviso">No se pudieron traer las ventas de IOL. Se muestran solo las que registraste en la app.</div>'
      : estado === 'copia' ? `<div class="cc-barra">${CarteraCopia.marca(generado, true)}</div>`
      : estado === 'copia-error' ? `<div class="cc-barra">${CarteraCopia.marca(generado)}</div><div class="move-warn ten-hist-aviso">${esc(motivo || 'IOL no responde ahora.')} Ves lo último guardado.</div>` : '';
    if (!ventas.length && !ciclos.length) {
      box.innerHTML = estado === 'carga' ? `<div class="card ten-card">${nota}</div>`
        : `<div class="card ten-card">${nota}<div class="empty-state">Todavía no vendiste ningún activo.<br>
        Acá van a aparecer tus ventas, las de IOL y las que registres en la app: cuándo vendiste, a qué precio, cuánto cobraste y cuánto ganaste o perdiste.</div></div>`;
      return;
    }
    box.innerHTML = `<div class="card ten-card">
      <div class="sec-label ten-grupo-lbl">Ventas</div>
      ${nota}
      ${ventas.map(filaVenta).join('')}
    </div>` + (ciclos.length ? `<div class="card ten-card">
      <div class="sec-label ten-grupo-lbl">Activos que ya vendiste</div>
      ${ciclos.map(c => `<div class="ten-hist-row ten-hist-ciclo">
        <div class="ten-hist-main">
          <span class="mono bold ten-sim">${esc(c.simbolo)}</span>
          <span class="ten-hist-fechas">Compra ${fechaCorta(c.fechaCompra)} · Venta ${fechaCorta(c.fechaVenta)}</span>
        </div>
        <div class="ten-hist-res ${varCls(c.resultado)}">
          <span class="mono bold">${c.pct == null ? '—' : pct(c.pct)}</span>
          <span class="mono ten-hist-monto">${money(c.resultado, 2)}</span>
        </div>
      </div>`).join('')}
    </div>` : '');
  }

  // Pestaña "Historial": primero lo registrado a mano (al instante), después se suman las ventas de IOL; si no llegan, queda lo manual con un aviso.
  function renderHistorial(box) {
    const seq = ++_histSeq;
    const vigente = () => seq === _histSeq && box.isConnected;
    const cuenta = CarteraCopia.cuenta();
    pintarHistorial(box, null, 'carga');
    let copia = null;
    const copiaP = CarteraCopia.leer('historial').then(c => {
      if (!c || !vigente()) return;
      try { pintarHistorial(box, c.datos.operaciones, 'copia', c.generado); copia = c; }
      catch (e) { console.warn('[tenencias] copia ilegible:', e); pintarHistorial(box, null, 'carga'); }
    });
    const pintar = (...a) => copia ? CarteraCopia.sinSalto(box, () => pintarHistorial(box, ...a)) : pintarHistorial(box, ...a);
    fetchOperaciones().then(async j => {
      const guardado = CarteraCopia.guardar('historial', { operaciones: j.operaciones }, j.generado, cuenta);
      await copiaP;
      if (!vigente()) return;
      if (copia) {
        const motivo = Date.parse(j.generado) < Date.parse(copia.generado) ? 'IOL respondió con datos anteriores.'
          : !j.operaciones.length && await guardado === 'dudosa' ? 'IOL respondió sin operaciones y no se puede confirmar.' : null;
        if (!vigente()) return;
        if (motivo) return pintar(copia.datos.operaciones, 'copia-error', copia.generado, motivo);
      }
      pintar(j.operaciones, 'ok');
    }).catch(async e => {
      console.warn('[tenencias] historial: no se pudieron traer las ventas de IOL:', e && e.message ? e.message : e);
      await copiaP;
      if (!vigente()) return;
      if (copia) pintar(copia.datos.operaciones, 'copia-error', copia.generado);
      else pintar(null, 'error');
    });
  }

  // Fetch con timeout corto — si el Worker está caído/lento no puede demorar
  // la carga de la pestaña; a los WORKER_TIMEOUT_MS se aborta y cae al estático.
  function fetchConTimeout(url, opts, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(t));
  }

  // fresh=true → ?fresh=1: el Worker se salta su caché de 15 min y consulta IOL (con su propio freno de 30 s).
  async function fetchWorker({ fresh = false } = {}) {
    // Sin sesión no hay token que mandar — directo al estático, ni vale la
    // pena golpear el Worker (respondería 401 igual).
    if (typeof _auth === 'undefined' || !_auth.currentUser) throw new Error('sin sesión de Firebase Auth');
    const idToken = await _auth.currentUser.getIdToken();
    const res = await fetchConTimeout(fresh ? URL_WORKER + '?fresh=1' : URL_WORKER, {
      headers: { authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    }, fresh ? WORKER_FRESH_TIMEOUT_MS : WORKER_TIMEOUT_MS);
    if (!res.ok) {
      let msg = 'worker HTTP ' + res.status, simple = null;
      try {
        const j = await res.json();
        if (j && j.message) { msg = j.message; if (j.error === 'too_soon') simple = j.message; else if (j.error === 'missing_credentials') simple = 'El servidor no puede entrar a tu cuenta de IOL.'; }
      } catch (_) { /* body no-JSON, nos quedamos con el status */ }
      throw Object.assign(new Error(msg), { simple });
    }
    const d = await res.json();
    if (d && d.generado) _ultimoGenerado = d.generado;
    if (d && res.headers.get('x-cartera-fuente') === 'cache') d.deCache = true;   // p. ej. IOL falló y el Worker sirve lo guardado
    return d;
  }

  function leerEstatico() {
    return CMDatos.carteraDetalle(ARCHIVO_JSON)
      .then(r => { if (r.data == null) throw new Error('HTTP ' + r.status); _estatico = r.data; return r.data; });
  }

  // El estático solo completa lo en vivo: si no carga o tarda, se muestra igual lo que llegó del Worker.
  function estaticoOpcional(p, ms = 4000) {
    return Promise.race([p.catch(() => null), new Promise(r => setTimeout(() => r(null), ms))]);
  }

  function botonActualizar() {
    return `<button type="button" class="btn btn-ghost btn-sm ten-act-btn" aria-label="Actualizar tenencias con datos en vivo de IOL"${_actualizando ? ' disabled' : ''}>${_actualizando ? 'Actualizando…' : 'Actualizar'}</button>`;
  }

  function pintarBoton(body) {
    const btn = body.querySelector('.ten-act-btn');
    if (!btn) return;
    btn.disabled = _actualizando;
    btn.textContent = _actualizando ? 'Actualizando…' : 'Actualizar';
  }

  const errFormato = () => Object.assign(new Error('formato inesperado'), { simple: 'la respuesta de IOL tiene un formato inesperado.' });
  // Lo que se le dice al usuario: una frase en castellano. El detalle técnico va solo a la consola.
  function mensajeError(e) {
    if (e && e.name === 'AbortError') return 'IOL tardó demasiado en responder. Probá de nuevo en un momento.';
    if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) return 'no hay conexión con el servidor.';
    return (e && e.simple) || 'IOL no responde ahora.';
  }

  // Botón "Actualizar": fuerza traer las posiciones en vivo (salta la caché del Worker). Si falla se avisa con un toast
  // y quedan los datos que ya había en pantalla.
  async function actualizar(body) {
    if (_actualizando) return;
    _actualizando = true;
    pintarBoton(body);
    try {
      const inicio = Date.now();
      const cuenta = CarteraCopia.cuenta();
      const [d, est] = await Promise.all([
        fetchWorker({ fresh: true }),
        _estatico ? Promise.resolve(_estatico) : estaticoOpcional(leerEstatico()),
      ]);
      if (!d || !Array.isArray(d.tenencias)) throw errFormato();
      _errorVivo = null;
      const vivo = fusionarEstatico(d, est);
      CarteraCopia.guardar('tenencias', vivo, vivo.generado, cuenta);
      if (_ctx && _ctx.body === body) {
        const motivo = retener(vivo);
        if (motivo) quedarse(body, motivo, vivo); else mostrar(body, conLoVisto(body, vivo), 'live-fresh');
      }
      // Patrimonio: las cuentas vinculadas (Acciones/Bonos) toman el total real de la cartera (finanzas.js).
      try { aplicarLectura(d, inicio); } catch (e) { console.warn('[tenencias] sync patrimonio:', e); }
    } catch (e) {
      console.warn('[tenencias] No se pudo forzar la actualización:', e && e.message ? e.message : e);
      showToast('No se pudo actualizar: ' + mensajeError(e), 5000);
      _errorVivo = mensajeError(e);
      _motivo = null;
      if (_ctx && _ctx.body === body) mostrar(body, _ctx.d, _ctx.fuente);
    } finally {
      _actualizando = false;
      pintarBoton(body);
    }
  }

  function fetchEstatico(bx, p) {
    return (p || leerEstatico())
      .then(d => {
        try {
          render(bx, d, 'estatico');
        } catch (e) {
          console.error('[tenencias]', e);
          bx.innerHTML = `<div class="empty-state">Los datos de tenencias tienen un formato inesperado.<br>
            Revisá la consola para más detalle.</div>`;
        }
      })
      .catch(e => {
        console.error('[tenencias]', e);
        const es404 = /^HTTP 404/.test(String(e && e.message));
        bx.innerHTML = es404
          ? `<div class="empty-state">Todavía no hay tenencias disponibles.<br>
              La rutina corre los lunes a las 8:00 y publica la posición acá automáticamente.</div>`
          : `<div class="empty-state">No se pudieron cargar las tenencias.<br>
              Revisá la conexión o intentá de nuevo más tarde.</div>`;
      });
  }

  // Intenta el Worker (cartera en vivo desde IOL); ante CUALQUIER falla (sin
  // red, Worker caído, sin credenciales configuradas, timeout, formato
  // inesperado) cae al JSON estático exactamente como funcionaba antes de
  // este endpoint — la app nunca puede quedar peor que antes por su culpa.
  // Si lo que hay en pantalla es la copia, se corrige en el lugar (sin salto ni animación de entrada).
  function mostrar(body, d, fuente) {
    if (_ctx && _ctx.body === body && _ctx.fuente === 'copia') CarteraCopia.sinSalto(body, () => render(body, d, fuente, true));
    else render(body, d, fuente);
  }
  // La pantalla nunca retrocede ni pierde las posiciones por un vacío que no se puede confirmar. → motivo para no pintar, o null.
  function retener(vivo) {
    if (Date.parse(vivo.generado) < Date.parse(_ctx.d.generado)) return 'IOL respondió con datos anteriores.';
    if (vacioDudoso(vivo) && _ctx.d.tenencias.length) return 'IOL respondió sin posiciones y no se puede confirmar.';
    return null;
  }
  // N2: sin efectivo en la respuesta, se sostiene el que se veía (solo para mostrar; Patrimonio usa la respuesta cruda).
  const conLoVisto = (bx, vivo) => _ctx && _ctx.body === bx ? CarteraCopia.rellenar('tenencias', _ctx.d, vivo, _ctx.d.generado) : vivo;
  function quedarse(bx, motivo, vivo) {
    _errorVivo = _motivo = motivo;
    // Una respuesta de IOL anterior a lo guardado no se muestra, pero sí sirve para vender (es lo que se usaría sin copia).
    if (vivo.tenencias.length) _respaldo = { d: vivo, origen: 'la respuesta de IOL' };
    mostrar(bx, _ctx.d, _ctx.fuente);
  }

  function renderInto(bx) {
    _openSimbolo = null;
    _donaIntro = false;   // al abrir el overlay la dona vuelve a encenderse; los repintados de la misma apertura, no
    _orden = 'valorizado';
    _asc = false;
    _errorVivo = null;
    _motivo = null;
    _respaldo = null;
    _ctx = null;
    const apertura = ++_apertura;
    const cuenta = CarteraCopia.cuenta();
    hudCarga(bx, 'Cargando tenencias…', 4);
    const estP = leerEstatico(); // en paralelo al Worker: completa lotes/semanal de lo en vivo, o es el fallback
    estP.catch(() => {});        // el error real se maneja en fetchEstatico; acá solo evita el "unhandled rejection"
    // Primero lo guardado en este equipo (solo para mirar); IOL lo corrige después.
    let copia = null;
    const copiaP = CarteraCopia.leer('tenencias').then(c => {
      if (!c || apertura !== _apertura || _ctx) return;
      try { render(bx, c.datos, 'copia'); copia = c; }
      catch (e) { console.warn('[tenencias] copia ilegible:', e); _ctx = null; hudCarga(bx, 'Cargando tenencias…', 4); }
    });
    const vivoEnPantalla = () => _ctx && _ctx.body === bx && _ctx.fuente !== 'copia' ? _ctx.d : null;
    const fallo = async e => {
      console.warn('[tenencias] Worker no disponible:', e && e.message ? e.message : e);
      await copiaP;
      if (apertura !== _apertura || vivoEnPantalla()) return;   // «Actualizar» ya trajo lo vivo
      _errorVivo = mensajeError(e);
      _motivo = null;
      if (!copia) return fetchEstatico(bx, estP);
      mostrar(bx, _ctx.d, 'copia');
      // El archivo semanal reemplaza a la copia si es más nuevo; si no, queda disponible para vender, como siempre.
      estP.then(est => {
        // Un semanal vacío sin prueba no pisa lo guardado, por más nuevo que sea.
        if (apertura !== _apertura || vivoEnPantalla() || !Array.isArray(est.tenencias) || (vacioDudoso(est) && _ctx.d.tenencias.length)) return;
        if (Date.parse(est.generado) > Date.parse(copia.generado)) return mostrar(bx, est, 'estatico');
        _respaldo = { d: est, origen: 'el archivo semanal' };
        mostrar(bx, _ctx.d, 'copia');
      }).catch(() => {});
    };
    fetchWorker()
      .then(async d => {
        const est = await estaticoOpcional(estP);
        const vivo = d && Array.isArray(d.tenencias) ? fusionarEstatico(d, est) : d;
        if (vivo) CarteraCopia.guardar('tenencias', vivo, vivo.generado, cuenta);   // aunque ya se haya cerrado la pantalla
        await copiaP;
        if (apertura !== _apertura) return;
        const antes = vivoEnPantalla();
        if (antes && Date.parse(vivo && vivo.generado) < Date.parse(antes.generado)) return;   // respuesta vieja que llegó tarde
        if (copia) {
          if (!vivo || vivo.error || !Array.isArray(vivo.tenencias)) throw errFormato();
          const motivo = retener(vivo);
          if (motivo) return quedarse(bx, motivo, vivo);
        }
        _errorVivo = null;
        try {
          mostrar(bx, conLoVisto(bx, vivo), 'live');
        } catch (e) {
          console.warn('[tenencias] Worker devolvió un formato inesperado:', e);
          if (!copia) return fetchEstatico(bx, estP);
          _errorVivo = 'la respuesta de IOL tiene un formato inesperado.';
          render(bx, copia.datos, 'copia', true);
        }
      })
      .catch(fallo);
  }

  // Una vez por día (por dispositivo, en localStorage: no genera escrituras de sync) trae la cartera sin ?fresh y
  // actualiza Patrimonio. Silencioso ante errores; si falla no marca el día, así reintenta en el próximo arranque.
  const CLAVE_DIA = 'cdm_carteraSyncDia';
  async function syncPatrimonioDiario() {
    try {
      if (navigator.webdriver) return;   // los tests no deben pegarle al Worker real (los specs de esto lo desactivan)
      const hoy = getActiveDate();
      if (ventaPendiente()) return leerTrasVenta();   // venta sin confirmar: lectura fresca en lugar de la diaria
      if (localStorage.getItem(CLAVE_DIA) === hoy) return;
      const d = await fetchWorker();
      if (!d || !Array.isArray(d.tenencias) || frenaVacio(d)) return;
      if (syncCuentasDesdeCartera(totalesPorGrupo(d), d.generado) !== false) localStorage.setItem(CLAVE_DIA, hoy);
    } catch (e) { console.warn('[tenencias] sync diario de patrimonio:', e && e.message ? e.message : e); }
  }

  // venta-sin-red: una venta a mano deja las cuentas vinculadas esperando una lectura de IOL. Queda anotada en este dispositivo (y sin la
  // marca del día) hasta que una lectura la confirme; se reintenta al volver la conexión, al volver a la app y al abrirla.
  const CLAVE_VENTA = 'cdm_carteraVentaPend';   // {t: hora de la última venta, g: última lectura vista al vender, f: cuentas IOL de las ventas}
  const ESPERA_CACHE_MS = 35000;                // venta-pedido-35s: la caché del Worker dura 30 s; un pedido anterior puede no ver la venta
  const VENCE_VENTA_MS = 3 * 86400000;          // pasado esto se descarta, para no pedir para siempre
  const ESPERA_AL_VOLVER_MS = 60000;            // volver a la app es frecuente: no insiste si recién se intentó
  const TOTAL_DE = { 'cartera:acciones': 'acciones', 'cartera:bonos': 'bonos', 'cartera:efectivo': 'efectivoARS', 'cartera:efectivo-usd': 'efectivoUSD' };
  let _refresco = null, _repetir = false, _ultimoIntento = 0, _repaso = 0, _ultimoGenerado = '';

  function ventaPendiente() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(CLAVE_VENTA)); } catch (_) { /* ilegible: se descarta */ }
    if (v && v.t && Date.now() - v.t <= VENCE_VENTA_MS) return v;
    localStorage.removeItem(CLAVE_VENTA);
    return null;
  }

  // Aplica a Patrimonio una lectura en vivo pedida a la hora `inicio` (reloj de este equipo). Con una venta pendiente: si falta el total de
  // una cuenta de la venta no se aplica nada (quedaría a medias), y solo la confirma una lectura pedida con la caché ya vencida (o con la
  // hora guardada en el futuro: cambió el reloj), que venga de IOL, distinta de la que había al vender y con total para cada cuenta vinculada.
  function aplicarLectura(d, inicio) {
    if (frenaVacio(d)) return;
    const v = ventaPendiente();
    const tot = totalesPorGrupo(d);
    const falta = fuente => tot[TOTAL_DE[fuente]] == null;
    if (v && (v.f || []).some(falta)) return;
    if (syncCuentasDesdeCartera(tot, d.generado, { manual: true }) === false || !v || window._ventanaEspera) return;
    const cacheVencida = v.t > Date.now() || inicio - v.t >= ESPERA_CACHE_MS;
    const incompleta = (S.accounts || []).some(a => TOTAL_DE[a.fuente] && falta(a.fuente));
    if (!cacheVencida || d.deCache || d.generado === v.g || incompleta) return;
    localStorage.removeItem(CLAVE_VENTA);
    localStorage.setItem(CLAVE_DIA, getActiveDate());
  }

  // Cartera fresca (?fresh=1, el mismo camino que «Actualizar») solo para dejar los saldos de Patrimonio al día; silencioso ante errores.
  // Un solo pedido en vuelo: lo que llegue mientras tanto (otra venta, volvió la conexión) da a lo sumo una pasada más.
  function leerTrasVenta() {
    if (window._ventanaEspera) return Promise.resolve();   // otra ventana tiene el Centro: esta no puede guardar
    if (_refresco) { _repetir = true; return _refresco; }
    const v = ventaPendiente();
    if (!v || !_estadoCargado) return Promise.resolve();
    localStorage.removeItem(CLAVE_DIA);
    const inicio = _ultimoIntento = Date.now();
    // Si este pedido sale antes de que venza la caché del Worker, queda programada una sola pasada para cuando venza.
    clearTimeout(_repaso);
    const resta = v.t + ESPERA_CACHE_MS - inicio;
    if (resta > 0 && resta <= ESPERA_CACHE_MS) _repaso = setTimeout(leerTrasVenta, resta + 500);
    _refresco = (async () => {
      try {
        const d = await fetchWorker({ fresh: true });
        if (d && Array.isArray(d.tenencias) && !window._ventanaEspera) aplicarLectura(d, inicio);
      } catch (e) { console.warn('[tenencias] refresco tras la venta:', e && e.message ? e.message : e); }
    })().finally(() => {
      _refresco = null;
      const otra = _repetir;
      _repetir = false;
      if (otra) return leerTrasVenta();
    });
    return _refresco;
  }

  // La llama registrarVentaCartera después de anotar el movimiento «Venta …» entre las dos cuentas.
  function refrescarPatrimonio() {
    const previa = ventaPendiente();
    const mov = [...(S.moves || [])].reverse().find(m => String(m.note).startsWith('Venta '));
    const cuentas = mov ? [mov.from, mov.to].map(id => (S.accounts.find(a => a.id === id) || {}).fuente).filter(f => TOTAL_DE[f]) : [];
    const f = [...new Set([...((previa && previa.f) || []), ...cuentas])];
    localStorage.setItem(CLAVE_VENTA, JSON.stringify({ t: Date.now(), g: _ultimoGenerado, f }));
    return leerTrasVenta();
  }

  window.addEventListener('online', () => { leerTrasVenta(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - _ultimoIntento >= ESPERA_AL_VOLVER_MS) leerTrasVenta();
  });

  return { renderInto, renderHistorial, refrescarPatrimonio, totalesPorGrupo, syncPatrimonioDiario, _ventaPreview: ventaPreview, _ventaConfirmar: ventaConfirmar };
})();
window.Tenencias = Tenencias;
