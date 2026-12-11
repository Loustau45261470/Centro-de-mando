// Radar v3 · V1 · esqueleto de la ficha y cabecera (window.RadarFicha).
// Pinta, dentro de #rda (radar-a.css) y con los helpers de radar-hud.js: la barra fija compacta (.rda-fhs, aparece al bajar), la cabecera
// (monograma que gira, nombre, chip, EN CARTERA %, precio con su fecha de cierre, regla LED del valor justo), la línea de moneda y las pestañas
// Resumen · Números · Valuación (recuerda la elegida). La franja de empresas con el punto «en cartera» también sale de acá (franjaHTML).
// Referencia de luz y movimiento: holo-anillos.js (bloques LED que se encienden de a uno, halo que respira, anillo que gira) + la maqueta
// index-a-v3.html (renderA 2017-2031, vjHTML/headHTML 1460-1478, CSS 105-153). Con prefers-reduced-motion nada se mueve (lo apaga radar-a.css).
// Los paneles de cada pestaña los registran los tickets siguientes con registrarPanel(); mientras no haya uno, «Resumen» muestra los indicadores
// de siempre (con su fuente y su «reportar») que le pasa radar.js en ctx.legacy y las otras dos muestran un aviso.
// Estado del usuario: «Siguiendo» → RadarEstado.toggleSiguiendo (S.radar.siguiendo). Datos: RadarValuacion (valorJusto, datosClave).
// Si falta RadarHUD, RadarValuacion o RadarEstado este archivo no define nada y radar.js sigue con la ficha anterior.
(function () {
  'use strict';
  if (window.RadarFicha || !window.RadarHUD || !window.RadarValuacion || !window.RadarEstado) return;

  const H = window.RadarHUD, V = window.RadarValuacion, E = window.RadarEstado;
  const TABS = [['res', 'Resumen'], ['num', 'Números'], ['val', 'Valuación']];
  const esNum = v => typeof v === 'number' && isFinite(v);
  const valDe = c => (c && typeof c === 'object' && 'valor' in c ? c.valor : c);
  const fecha = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? H.fd(new Date(+m[1], +m[2] - 1, +m[3])) : ''; };
  const fechaCorta = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? H.fds(new Date(+m[1], +m[2] - 1, +m[3])) : ''; };
  const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const cls = v => (v > 0 ? 'rda-up' : v < 0 ? 'rda-dn' : 'rda-fl');
  const mono = t => String(t || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  const norm = t => (window.RadarCalc && window.RadarCalc.normalizarTicker ? window.RadarCalc.normalizarTicker(t) : String(t || '').toUpperCase().replace(/\./g, '-'));

  let _tab = 'res';              // pestaña elegida: se conserva al cambiar de empresa y al volver a pintar
  let _io = null;                // observador de la barra fija
  const _paneles = {};           // tab → fn(host, ctx)
  let _cs = null;                // caché de las series de múltiplos (son miles de puntos: no se recalculan en cada pintada)

  // ── cartera: peso de cada símbolo sobre lo valorizado de todas las tenencias ──
  function pesos(tenencias) {
    const lista = tenencias && Array.isArray(tenencias.tenencias) ? tenencias.tenencias : [];
    const val = lista.map(t => ({ s: t && norm(t.simbolo), v: t && Number(t.valorizado) })).filter(x => x.s && esNum(x.v) && x.v > 0);
    const tot = val.reduce((a, x) => a + x.v, 0), out = {};
    if (tot > 0) for (const x of val) out[x.s] = (out[x.s] || 0) + x.v / tot * 100;
    return out;
  }

  // ── cálculo de lo que muestra la cabecera (sin DOM) ──
  const trimestres = h => (h && Array.isArray(h.trimestres) ? h.trimestres.filter(q => q && /^\d{4}-\d{2}-\d{2}$/.test(q.fin)).sort((a, b) => (a.fin < b.fin ? -1 : 1)) : []);
  function baseAcciones(historia) {
    const q = trimestres(historia).filter(t => esNum(t.acciones_diluidas) && t.acciones_diluidas > 0).pop();
    if (!q) return { acc: null, deudaNeta: null };
    return { acc: q.acciones_diluidas, deudaNeta: esNum(q.deuda) && esNum(q.caja) ? q.deuda - q.caja : null };
  }
  function seriesDe(d, emp) {
    const k = [d.precio, d.historia, d.mercado, d.peSa, emp.ticker];
    if (_cs && _cs.k.every((x, i) => x === k[i])) return _cs.v;
    let v = null;
    try { v = V.seriesMultiplos({ precio: d.precio, historia: d.historia, mercado: d.mercado, peSa: d.peSa, emp, manual: d.manual }); } catch (_) { v = null; }
    _cs = { k, v };
    return v;
  }
  function modelo({ emp, datos, hoy, pesoCartera, siguiendo }) {
    const d = datos || {}, T = emp.ticker, m = d.mercado || null;
    const cierres = d.precio && Array.isArray(d.precio.cierres) ? d.precio.cierres.filter(p => Array.isArray(p) && esNum(p[1]) && p[1] > 0) : [];
    const out = { T, nombre: emp.nombre || T, desc: '', peso: esNum(pesoCartera) ? pesoCartera : null, siguiendo: !!siguiendo, precio: null, ch: null, atrasado: false, vj: { sin: true }, moneda: null };
    const sec = d.manual && d.manual.empresas && d.manual.empresas[T] && d.manual.empresas[T].sector;
    if (sec && d.manual.sectores && d.manual.sectores[sec] && d.manual.sectores[sec].nombre) out.desc = d.manual.sectores[sec].nombre;
    // precio: el último cierre diario; si no hay serie de cierres, el del archivo de mercado
    if (cierres.length) {
      const ult = cierres[cierres.length - 1], ant = cierres[cierres.length - 2];
      out.precio = { v: ult[1], fecha: ult[0] };
      if (ant) out.ch = (ult[1] / ant[1] - 1) * 100;
      try { out.atrasado = !!V.datosClave({ precio: d.precio, historia: d.historia, mercado: m, emp, hoy: hoy || hoyLocal() }).cap.atrasado; } catch (_) { out.atrasado = false; }
    } else if (m && m.precio && esNum(valDe(m.precio))) {
      out.precio = { v: valDe(m.precio), fecha: (m.precio && m.precio.fecha) || m.generado || null };
      out.atrasado = !!(m.generado && out.precio.fecha && out.precio.fecha < m.generado);
    }
    const mon = m && valDe(m.moneda), fin = m && valDe(m.moneda_financiera);
    out.moneda = { rep: fin || mon || 'USD', precio: mon || fin || 'USD' };
    // valor justo de la regla del usuario
    const regla = E.regla(T);
    if (regla) {
      const rot = (V.NOMBRE[regla.mult] || regla.mult) + ' · promedio ' + (V.VENTANA_ROTULO[regla.ventana] || regla.ventana);
      out.vj = { sin: true, regla, rotulo: rot };
      const series = cierres.length ? seriesDe(d, emp) : null;
      if (series && out.precio) {
        const b = baseAcciones(d.historia);
        let r = null;
        try { r = V.valorJusto(regla, series, { precio: out.precio.v, acc: b.acc, deudaNeta: b.deudaNeta, hoy: out.precio.fecha }); } catch (_) { r = null; }
        if (r && esNum(r.valor) && esNum(r.distancia)) out.vj = { sin: false, regla, valor: r.valor, g: r.distancia * 100, rotulo: r.rotulo, escenario: r.escenario, desde: regla.desde };
      }
    }
    return out;
  }

  // ── HTML ──
  function vjHTML(m) {
    const v = m.vj;
    if (v.sin && !v.regla) return '<div class="rda-vj rda-none"><div class="rda-t"><b style="color:var(--ts);text-shadow:none">Sin valor justo todavía</b></div><p>Elegilo con un toque en <b>Valuación</b>: se calcula solo con el múltiplo y la ganancia.</p></div>';
    if (v.sin) return '<div class="rda-vj rda-none"><div class="rda-t"><b style="color:var(--ts);text-shadow:none">Tu valor justo no se puede calcular hoy</b></div><p>Tu regla (' + H.esc(v.rotulo) + ') necesita datos que hoy no están. Revisala en <b>Valuación</b>.</p></div>';
    const g = v.g, pos = H.clamp(50 + g / 40 * 50, 2, 98), n0 = Math.round(Math.abs(g)) === 0;
    const cells = Array.from({ length: 24 }, (_, i) => { const c = (i + .5) / 24 * 100, on = g < 0 ? (c >= pos && c <= 50) : (c <= pos && c >= 50); return `<i class="${on ? (g < 0 ? 'rda-g' : 'rda-r') : ''}" style="--i:${Math.abs(i - (g < 0 ? 11 : 12))}"></i>`; }).join('');
    const titulo = n0 ? 'Hoy está en tu valor justo' : `Hoy está ${H.nf(Math.abs(g), 0)}% ${g < 0 ? 'abajo' : 'arriba'} de tu valor justo`;
    return `<div class="rda-vj"><div class="rda-t"><b class="${g < 0 ? 'rda-ok' : ''}">${titulo}</b><span>${H.U(v.valor)}</span></div>
      <div class="rda-rule" role="img" aria-label="${titulo}">${cells}<s></s><q style="left:${pos}%"></q></div>
      <div class="rda-rl"><span>−40%</span><em>tu valor justo</em><span>+40%</span></div>
      <div class="rda-meta"><span>${fecha(v.desde)}</span><span>Escenario ${H.esc(v.escenario)}</span><span>${H.esc(v.rotulo)}</span></div></div>`;
  }
  const botonSeguir = (m, extra) => `<button type="button" class="rda-btn${m.siguiendo ? ' rda-on' : ''}" data-fol${extra || ''} aria-pressed="${m.siguiendo}" aria-label="${m.siguiendo ? 'Siguiendo' : 'Seguir'} ${H.esc(m.T)}">${m.siguiendo ? '★' : '☆'}<span class="rda-lg"> ${m.siguiendo ? 'Siguiendo' : 'Seguir'}</span></button>`;
  function barraHTML(m) {
    const px = m.precio, v = m.vj, ch = m.ch;
    const tag = v.sin ? '' : `<span class="rda-tag" style="--a:var(--vj)"><span class="rda-lg">${H.nf(Math.abs(v.g), 0)}% ${v.g < 0 ? 'abajo' : 'arriba'} de tu valor justo</span><span class="rda-sh">${v.g < 0 ? '−' : '+'}${H.nf(Math.abs(v.g), 0)}% vs tu valor</span></span>`;
    return `<div class="rda-fhs" aria-hidden="true"><span class="rda-lm">${H.esc(mono(m.T))}</span><b>${H.esc(m.T)}</b><span class="rda-hide-m">${H.esc(m.nombre)}</span>${px ? `<span class="rda-pxs"><b>${H.U(px.v)}</b>${ch != null ? ` <span class="${cls(ch)}">${H.P(ch, 2)}</span>` : ''}</span>` : ''}${tag}<span style="margin-left:auto">${botonSeguir(m, ' tabindex="-1"')}</span></div>`;
  }
  function cabeceraHTML(m) {
    const px = m.precio, nota = m.atrasado
      ? `<small class="rda-late">último cierre disponible: ${fecha(px && px.fecha)} · atrasado</small>`
      : `<small>cierre del ${fecha(px && px.fecha)} · fuera de horario</small>`;
    const precio = px
      ? `<div class="rda-px"><b>${H.U(px.v)}</b>${m.ch != null ? `<span class="${cls(m.ch)}">${H.P(m.ch, 2)} en la rueda</span>` : ''}${nota}<small>En horario, con 15 min de retraso</small></div>`
      : '<div class="rda-px"><b style="font-size:20px;text-shadow:none;color:var(--ts)">Sin precio</b><small>todavía no llegó el precio de esta empresa</small></div>';
    const dist = m.moneda.rep !== m.moneda.precio
      ? `<div class="rda-warnb">Cifras originales en ${H.esc(m.moneda.rep)}. El precio y los múltiplos van en ${H.esc(m.moneda.precio)}.</div>` : '';
    return `<div class="rda-fh">
      <div class="rda-id"><span class="rda-lm rda-big">${H.esc(mono(m.T))}</span><div><h2>${H.esc(m.nombre)}</h2><div class="rda-sub"><span class="rda-tag" style="--a:var(--c2)">${H.esc(m.T)}</span>${m.desc ? `<span>${H.esc(m.desc)}</span>` : ''}${m.peso != null ? `<span class="rda-tag" style="--a:var(--vj)">EN CARTERA · ${H.nf(m.peso, 1)}%</span>` : ''}</div></div></div>
      ${precio}${vjHTML(m)}</div>
      <div class="rda-cur"><span>Cifras y fechas según sus fuentes</span><span class="rda-row">${botonSeguir(m)}<button type="button" class="rda-btn" data-act="reintentar" title="Volver a leer los datos de esta empresa">Actualizar</button><span class="rda-tag">${H.esc(m.moneda.rep)} · moneda en que reporta</span></span></div>${dist}
      <div class="rda-kxw" data-dx></div>`;
  }
  function franjaHTML(empresas, sel, pesoPor) {
    const p = pesoPor || {};
    return `<div class="rda-fr" role="toolbar" aria-label="Empresas para explorar">${(empresas || []).map(e => `<button type="button" data-t="${H.esc(e.ticker)}" class="${e.ticker === sel ? 'rda-on' : ''}" aria-pressed="${e.ticker === sel}" title="${H.esc(e.nombre)}"><span class="rda-lm">${H.esc(mono(e.ticker))}</span><span><b>${H.esc(e.ticker)}</b><small>${H.esc(e.nombre)}</small></span>${p[e.ticker] != null ? '<span class="rda-dot" title="En tu cartera"></span>' : ''}</button>`).join('')}</div>`;
  }

  // ── paneles de las pestañas ──
  function panelPorDefecto(tab, host, ctx) {
    if (tab === 'res') { host.innerHTML = ctx.legacy ? ctx.legacy() : ''; return; }
    host.innerHTML = '<div class="rda-pn" style="--a:var(--tt)"><div class="rda-pt"><span>Próximamente</span></div><p class="rda-nt">Esta sección se completa en la próxima entrega del Radar.</p></div>';
  }
  function pintarPanel(raiz, ctx) {
    const p = raiz.querySelector('[data-pane]'); if (!p) return;
    const fn = _paneles[_tab];
    p.innerHTML = '';
    if (fn) fn(p, ctx); else panelPorDefecto(_tab, p, ctx);
    H.fxBind(p);
  }

  function limpiar() { if (_io) { _io.disconnect(); _io = null; } }

  // host = el contenedor de la ficha (dentro de #rda). ctx = { estado: 'ok'|'vacio'|'error', emp, datos?, legacy?(), pesoCartera?, hoy? }
  function render(host, ctx) {
    limpiar();
    const emp = ctx.emp, nombre = H.esc(emp.nombre || emp.ticker);
    if (ctx.estado === 'error') {
      host.innerHTML = `<div class="rda-pn rda-aviso" style="--a:var(--danger)" role="alert"><div class="rda-pt"><span>No se pudieron leer los datos</span></div><p class="rda-nt">No se pudieron leer los datos de ${nombre} (sin conexión o sin sesión).</p><p style="margin:10px 0 0"><button type="button" class="rda-btn" data-act="reintentar">Reintentar</button></p></div>`;
      H.fxBind(host); return;
    }
    if (ctx.estado === 'vacio') {
      host.innerHTML = `<div class="rda-fh"><div class="rda-id"><span class="rda-lm rda-big">${H.esc(mono(emp.ticker))}</span><div><h2>${nombre}</h2><div class="rda-sub"><span class="rda-tag" style="--a:var(--c2)">${H.esc(emp.ticker)}</span></div></div></div></div>
        <div class="rda-pn rda-aviso" style="--a:var(--warn);margin-top:14px"><div class="rda-pt"><span>Sin datos todavía</span></div><p class="rda-nt">Todavía no hay datos de ${nombre}. Aparecen apenas se cargue su información.</p></div>`;
      H.fxBind(host); return;
    }
    const m = modelo({ emp, datos: ctx.datos, hoy: ctx.hoy, pesoCartera: ctx.pesoCartera, siguiendo: E.siguiendo(emp.ticker) });
    host.innerHTML = barraHTML(m) + cabeceraHTML(m) +
      `<div class="rda-it">${H.sw(TABS, _tab)}<span class="rda-src">Cada número con su fuente: tocalo</span></div><div data-pane></div>`;
    const live = host.closest('#rda') && host.closest('#rda').querySelector('.rda-hd .rda-live');
    if (live) live.textContent = m.precio ? 'MERCADO ' + fechaCorta(m.precio.fecha).toUpperCase() : 'SIN PRECIO';
    const pctx = Object.assign({ modelo: m, T: emp.ticker }, ctx);
    H.swInit(host.querySelector('.rda-it .rda-sw'), k => { _tab = k; pintarPanel(host, pctx); });
    pintarPanel(host, pctx);
    H.fxBind(host.querySelector('.rda-fh')); H.fxBind(host.querySelector('.rda-it'));
    host.querySelectorAll('[data-fol]').forEach(b => b.addEventListener('click', () => {
      const ahora = E.toggleSiguiendo(emp.ticker);
      host.querySelectorAll('[data-fol]').forEach(x => {
        x.classList.toggle('rda-on', ahora); x.setAttribute('aria-pressed', ahora); x.setAttribute('aria-label', (ahora ? 'Siguiendo ' : 'Seguir ') + emp.ticker);
        x.firstChild.nodeValue = ahora ? '★' : '☆'; const l = x.querySelector('.rda-lg'); if (l) l.textContent = ahora ? ' Siguiendo' : ' Seguir';
      });
      H.toast(ahora ? 'Siguiendo ' + emp.ticker : 'Dejaste de seguir ' + emp.ticker);
    }));
    const fh = host.querySelector('.rda-fh'), fhs = host.querySelector('.rda-fhs');
    if (fh && fhs && 'IntersectionObserver' in window) {
      _io = new IntersectionObserver(es => es.forEach(en => fhs.classList.toggle('rda-show', !en.isIntersecting && en.boundingClientRect.top < 0)));
      _io.observe(fh);
    }
  }

  window.RadarFicha = {
    render, limpiar, franjaHTML, pesos, modelo, TABS,
    registrarPanel: (tab, fn) => { _paneles[tab] = fn; },
    tab: () => _tab,
    elegirTab: t => { if (TABS.some(x => x[0] === t)) _tab = t; },
  };
})();
