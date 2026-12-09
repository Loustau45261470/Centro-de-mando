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
  let _orden = 'valorizado'; // 'valorizado' | 'rendimiento'
  let _donaVista = 'total';  // 'total' | 'acciones' — vista del gráfico "Cartera actual" (se recuerda mientras dure la sesión)
  let _donaModo = 'resultado'; // 'peso' | 'resultado' — qué muestra la dona (se recuerda mientras dure la sesión)
  let _ctx = null;   // { body, d, fuente } del último render — para repintar después de registrar una venta
  let _venta = null; // { t, generado } mientras el modal "Registrar venta" está abierto (null = ya se confirmó o se cerró)
  let _actualizando = false; // hay un "Actualizar" en vuelo: el botón se pinta deshabilitado aunque se repinte la pantalla
  let _estatico = null;      // último tenencias.json que cargó (lotes e historial para completar lo que llega en vivo)
  let _errorVivo = null;     // por qué no llegó lo en vivo: se muestra DENTRO del overlay (el toast queda debajo, z-index 200 < 950)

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
      <div class="ten-hero-num mono">${money(t.valorizado, 0)}</div>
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

  function historialLotes(t) {
    const lotesValidos = (Array.isArray(t.lotes) ? t.lotes : []).filter(lo => lo && typeof lo === 'object');
    if (!lotesValidos.length) return '';
    // Agrupa lotes de la misma fecha y mismo precio (partes de una misma orden) sumando cantidad.
    const agrupados = [];
    for (const lo of lotesValidos) {
      const prev = agrupados.find(g => g.fecha === lo.fecha && num(g.precio) === num(lo.precio));
      if (prev) prev.cantidad = (num(prev.cantidad) ?? 0) + (num(lo.cantidad) ?? 0);
      else agrupados.push({ fecha: lo.fecha, cantidad: lo.cantidad, precio: lo.precio });
    }
    const filas = agrupados.map(lo => `<div class="ten-lote-item">
        <span class="mono ten-lote-fecha">${fechaCorta(lo.fecha)}</span>
        <span class="mono ten-lote-cant">${num(lo.cantidad)?.toLocaleString('es-AR') ?? '—'}</span>
        <span class="mono ten-lote-precio">${num(lo.precio) ? money(lo.precio, 4) : '—'}</span>
      </div>`).join('');
    return `<div class="ten-lotes">
      <div class="ten-lotes-lbl">Historial de compras</div>
      <div class="ten-lote-item ten-lote-hdr">
        <span class="ten-lote-fecha">Fecha</span>
        <span class="ten-lote-cant">Cantidad</span>
        <span class="ten-lote-precio">Precio unitario</span>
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
      <div class="ten-actions"><button type="button" class="btn btn-ghost ten-venta-btn" data-simbolo="${esc(t.simbolo)}">Registrar venta</button></div>
      ${historialLotes(t)}
      ${ventasParciales(t)}
    </div>`;
  }

  function fila(t, totalVal) {
    const abierto = _openSimbolo === t.simbolo;
    return `<div class="ten-row-wrap">
      <div class="ten-row ${abierto ? 'ten-row-active' : ''} ${rowMoodCls(t)}" data-simbolo="${esc(t.simbolo)}" tabindex="0" role="button" aria-expanded="${abierto}">
        <div class="ten-row-main">
          <span class="mono bold ten-sim">${esc(t.simbolo)}</span>
          <span class="ten-tipo">${esc(t.tipo)}</span>
        </div>
        <span class="mono col-r ten-num ten-num-sec ${varCls(t.variacionDiariaPct)}">${pct(t.variacionDiariaPct)}</span>
        <span class="mono col-r ten-num ten-num-sec ${varCls(t.variacionPct)}">${t.variacionPct == null ? '—' : pct(t.variacionPct)}</span>
        ${rendimientoCompacto(t)}
        <span class="mono col-r ten-num ten-val">${money(t.valorizado, 0)}</span>
        ${pctCartera(t, totalVal)}
      </div>
      ${abierto ? detalleFila(t, totalVal) : ''}
    </div>`;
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
    return { acciones: suma(GRUPOS[0]), bonos: suma(GRUPOS[1]) };
  }

  function hdrRow() {
    return `<div class="ten-row ten-hdr">
        <div class="ten-row-main"><span>Símbolo</span></div>
        <span class="col-r">Día hábil</span>
        <span class="col-r">Semanal</span>
        <span class="col-r">Rendimiento</span>
        <span class="col-r">Valorizado</span>
        <span class="col-r">% cartera</span>
      </div>`;
  }

  function grupoLbl(titulo, rows, totalVal) {
    const suma = rows.reduce((a, t) => a + (num(t.valorizado) ?? 0), 0);
    const pctTxt = totalVal ? `<span class="ten-grupo-pct">· <b class="mono">${((suma / totalVal) * 100).toFixed(0)}%</b> cartera</span>` : '';
    return `<div class="sec-label ten-grupo-lbl">${esc(titulo)} ${pctTxt}</div>`;
  }

  // Comparador de orden dentro de cada grupo. 'rendimiento' manda las
  // posiciones sin PPC calculable (rendimientoPct null) al final del grupo,
  // nunca al principio ni mezcladas con las que sí tienen dato.
  const ORDEN_CMP = {
    valorizado: (a, b) => (num(b.valorizado) ?? 0) - (num(a.valorizado) ?? 0),
    rendimiento: (a, b) => {
      const ppcA = num(a.ppc), ppcB = num(b.ppc);
      const ra = ppcA == null ? null : num(a.rendimientoPct);
      const rb = ppcB == null ? null : num(b.rendimientoPct);
      if (ra == null && rb == null) return 0;
      if (ra == null) return 1;
      if (rb == null) return -1;
      return rb - ra;
    }
  };

  function ordenControl() {
    return `<div class="ten-orden-chips" role="group" aria-label="Ordenar por">
      <button type="button" class="ten-orden-chip ${_orden === 'valorizado' ? 'on' : ''}" data-orden="valorizado" aria-pressed="${_orden === 'valorizado'}">Valorizado</button>
      <button type="button" class="ten-orden-chip ${_orden === 'rendimiento' ? 'on' : ''}" data-orden="rendimiento" aria-pressed="${_orden === 'rendimiento'}">Rendimiento</button>
    </div>`;
  }

  // ── Gráfico "Cartera actual": dona "reactor" (holo-anillos.js, mismo holograma que Patrimonio). ──
  // El ancho de cada porción es su peso; la corona de afuera es su ganancia o pérdida contra lo que costó (verde/roja,
  // alto proporcional al %). Colores por familia de tipo de activo (todo lo cian es CEDEAR) en lugar de una paleta arco iris.
  const DONA_FAMILIA = { CEDEARS: '#3DE8FF', ACCIONES: '#10E07C', BONOS: '#A78BFA', OTRO: '#FF6AD5' };
  const DONA_RGB_OTROS = [128, 146, 170];
  const DONA_UMBRAL_OTROS = 2;   // % por debajo del cual una posición se agrupa en "Otros"
  const DONA_UMBRAL_ETIQUETA = .05;   // solo las de 5 % o más llevan etiqueta con línea guía (las demás: al tocar y en la leyenda)
  const DONA_VISTAS = [
    { id: 'total', lbl: 'Total cartera', centro: 'Total', vacio: 'Sin posiciones en la cartera' },
    { id: 'acciones', lbl: 'Solo acciones', centro: 'Acciones', vacio: 'Sin acciones ni CEDEARs en la cartera' }
  ];
  const DONA_MODOS = [{ id: 'peso', lbl: 'Peso' }, { id: 'resultado', lbl: 'Resultado' }];
  const familia = tipo => { const n = normTipo(tipo); return n === 'CEDEARS' || n === 'ACCIONES' ? n : GRUPOS[1].match(tipo) ? 'BONOS' : 'OTRO'; };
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
    const items = [], otros = [], k = {};
    for (const p of pos) {
      const pc = (p.v / total) * 100;
      if (pc < DONA_UMBRAL_OTROS) { otros.push(p); continue; }
      k[p.fam] = k[p.fam] || 0;
      items.push({ simbolo: p.simbolo, v: p.v, pct: pc, t: p.t, fam: p.fam, res: p.c ? p.c.gan / p.c.costo * 100 : null, gan: p.c ? p.c.gan : null,
        rgb: HoloAnillos.tono(DONA_FAMILIA[p.fam], k[p.fam]++) });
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
    if (!it) return '<div class="ten-dona-hint">Tocá o pasá el mouse por una porción para ver su ficha.</div>';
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
    const totalVal = num((d.totales || {}).valorizado);
    const cmp = ORDEN_CMP[_orden] || ORDEN_CMP.valorizado;
    const matcheadas = new Set();
    const grupos = GRUPOS.map(g => {
      const rows = todas.filter(t => g.match(t.tipo)).sort(cmp);
      rows.forEach(t => matcheadas.add(t));
      return { titulo: g.titulo, rows };
    });
    const otros = todas.filter(t => !matcheadas.has(t)).sort(cmp);
    if (otros.length) grupos.push({ titulo: 'Otros', rows: otros });
    const gruposConDatos = grupos.filter(g => g.rows.length);
    if (!gruposConDatos.length) {
      return `${ordenControl()}<div class="card ten-card"><div class="empty-state">Sin tenencias en cartera</div></div>`;
    }
    return ordenControl() + gruposConDatos.map(g => `<div class="card ten-card">
      ${grupoLbl(g.titulo, g.rows, totalVal)}
      ${hdrRow()}
      ${g.rows.map(t => fila(t, totalVal)).join('')}
    </div>`).join('');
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

  function render(body, d, fuente) {
    _ctx = { body, d, fuente };
    hudLit(body);
    const meta = metaFuente(d, fuente || 'estatico');
    const err = _errorVivo ? `<div class="text-danger ten-act-err" role="status">En vivo no disponible: ${esc(_errorVivo)}</div>` : '';
    body.innerHTML = `<div class="ten-act-bar"><div class="ci-meta">${esc(meta)}</div>${botonActualizar()}</div>${err}${header(d)}${donaHtml(d)}${tabla(d)}`;
    pintarDona(body, d);
    body.querySelector('.ten-act-btn')?.addEventListener('click', () => actualizar(body));
    const toggle = sim => {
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
    body.querySelectorAll('.ten-orden-chip[data-orden]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (_orden === btn.dataset.orden) return;
        _orden = btn.dataset.orden;
        render(body, d, fuente);
        body.querySelector('.ten-orden-chip[data-orden="' + _orden + '"]')?.focus();
      });
    });
  }

  // ── Registrar venta: modal + historial. El cálculo y los asientos viven en finanzas.js (registrarVentaCartera). ──
  const $ = id => document.getElementById(id);

  function abrirVenta(simbolo) {
    const d = _ctx && _ctx.d;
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
    $('ventaDisp').textContent = 'Disponibles para vender: ' + disp.toLocaleString('es-AR');
    $('ventaUnidades').value = '';
    $('ventaPrecio').value = num(t.precio) > 0 ? String(t.precio) : '';
    _venta = { t, generado: d.generado };
    ventaPreview();
    openModal('modal-venta-activo');
  }

  function ventaValores() {
    return { unidades: $('ventaUnidades').value, precio: $('ventaPrecio').value, fromId: $('ventaFrom').value, toId: $('ventaTo').value };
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

  // Pestaña "Historial": un registro por activo vendido por completo (las ventas parciales de los que siguen en cartera se ven en su detalle).
  function renderHistorial(box) {
    const ciclos = typeof carteraCiclosCerrados === 'function' ? carteraCiclosCerrados() : [];
    if (!ciclos.length) {
      box.innerHTML = `<div class="card ten-card"><div class="empty-state">Todavía no vendiste ningún activo por completo.<br>
        Cuando registres la venta de todo lo que tenías de un activo, queda acá su resumen: cuándo lo compraste, cuándo lo vendiste y cuánto ganaste o perdiste.</div></div>`;
      return;
    }
    box.innerHTML = `<div class="card ten-card">
      <div class="sec-label ten-grupo-lbl">Activos que ya vendiste</div>
      ${ciclos.map(c => `<div class="ten-hist-row">
        <div class="ten-hist-main">
          <span class="mono bold ten-sim">${esc(c.simbolo)}</span>
          <span class="ten-hist-fechas">Compra ${fechaCorta(c.fechaCompra)} · Venta ${fechaCorta(c.fechaVenta)}</span>
        </div>
        <div class="ten-hist-res ${varCls(c.resultado)}">
          <span class="mono bold">${c.pct == null ? '—' : pct(c.pct)}</span>
          <span class="mono ten-hist-monto">${money(c.resultado, 2)}</span>
        </div>
      </div>`).join('')}
    </div>`;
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
      let msg = 'worker HTTP ' + res.status;
      try { const j = await res.json(); if (j && j.message) msg = j.message; } catch (_) { /* body no-JSON, nos quedamos con el status */ }
      throw new Error(msg);
    }
    return res.json();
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

  function mensajeError(e) {
    if (e && e.name === 'AbortError') return 'IOL tardó demasiado en responder. Probá de nuevo en un momento.';
    if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) return 'no hay conexión con el servidor.';
    return e && e.message ? e.message : 'error desconocido.';
  }

  // Botón "Actualizar": fuerza traer las posiciones en vivo (salta la caché del Worker). Si falla se avisa con un toast
  // y quedan los datos que ya había en pantalla.
  async function actualizar(body) {
    if (_actualizando) return;
    _actualizando = true;
    pintarBoton(body);
    try {
      const [d, est] = await Promise.all([
        fetchWorker({ fresh: true }),
        _estatico ? Promise.resolve(_estatico) : estaticoOpcional(leerEstatico()),
      ]);
      if (!d || !Array.isArray(d.tenencias)) throw new Error('la respuesta de IOL tiene un formato inesperado.');
      _errorVivo = null;
      if (_ctx && _ctx.body === body) render(body, fusionarEstatico(d, est), 'live-fresh');
      // Patrimonio: las cuentas vinculadas (Acciones/Bonos) toman el total real de la cartera (finanzas.js).
      try { if (typeof syncCuentasDesdeCartera === 'function') syncCuentasDesdeCartera(totalesPorGrupo(d), d.generado, { manual: true }); } catch (e) { console.warn('[tenencias] sync patrimonio:', e); }
    } catch (e) {
      console.warn('[tenencias] No se pudo forzar la actualización:', e && e.message ? e.message : e);
      showToast('No se pudo actualizar: ' + mensajeError(e), 5000);
      _errorVivo = mensajeError(e);
      if (_ctx && _ctx.body === body) render(body, _ctx.d, _ctx.fuente);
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
  function renderInto(bx) {
    _openSimbolo = null;
    _donaIntro = false;   // al abrir el overlay la dona vuelve a encenderse; los repintados de la misma apertura, no
    _orden = 'valorizado';
    _errorVivo = null;
    hudCarga(bx, 'Cargando tenencias…', 4);
    const estP = leerEstatico(); // en paralelo al Worker: completa lotes/semanal de lo en vivo, o es el fallback
    estP.catch(() => {});        // el error real se maneja en fetchEstatico; acá solo evita el "unhandled rejection"
    fetchWorker()
      .then(async d => {
        const est = await estaticoOpcional(estP);
        try {
          render(bx, fusionarEstatico(d, est), 'live');
        } catch (e) {
          console.warn('[tenencias] Worker devolvió un formato inesperado, cae a estático:', e);
          return fetchEstatico(bx, estP);
        }
      })
      .catch(e => {
        console.warn('[tenencias] Worker no disponible, cae a JSON estático:', e && e.message ? e.message : e);
        _errorVivo = mensajeError(e);
        return fetchEstatico(bx, estP);
      });
  }

  // Una vez por día (por dispositivo, en localStorage: no genera escrituras de sync) trae la cartera sin ?fresh y
  // actualiza Patrimonio. Silencioso ante errores; si falla no marca el día, así reintenta en el próximo arranque.
  const CLAVE_DIA = 'cdm_carteraSyncDia';
  async function syncPatrimonioDiario() {
    try {
      if (navigator.webdriver) return;   // los tests no deben pegarle al Worker real (los specs de esto lo desactivan)
      const hoy = getActiveDate();
      if (localStorage.getItem(CLAVE_DIA) === hoy) return;
      const d = await fetchWorker();
      if (!d || !Array.isArray(d.tenencias)) return;
      if (syncCuentasDesdeCartera(totalesPorGrupo(d), d.generado) !== false) localStorage.setItem(CLAVE_DIA, hoy);
    } catch (e) { console.warn('[tenencias] sync diario de patrimonio:', e && e.message ? e.message : e); }
  }

  return { renderInto, renderHistorial, totalesPorGrupo, syncPatrimonioDiario, _ventaPreview: ventaPreview, _ventaConfirmar: ventaConfirmar };
})();
window.Tenencias = Tenencias;
