// Radar v3 · V1 · esqueleto de la ficha y cabecera (window.RadarFicha).
// Pinta, dentro de #rda (radar-a.css) y con los helpers de radar-hud.js: la barra fija compacta (.rda-fhs, aparece al bajar), la cabecera
// (monograma que gira, nombre, chip, EN CARTERA %, precio con su fecha de cierre, regla LED del valor justo), la línea de moneda y las pestañas
// Resumen · Números · Valuación (recuerda la elegida). La franja de empresas con el punto «en cartera» también sale de acá (franjaHTML).
// Referencia de luz y movimiento: holo-anillos.js (bloques LED que se encienden de a uno, halo que respira, anillo que gira) + la maqueta
// index-a-v3.html (renderA 2017-2031, vjHTML/headHTML 1460-1478, CSS 105-153). Con prefers-reduced-motion nada se mueve (lo apaga radar-a.css).
// Los paneles de cada pestaña los registran los tickets siguientes con registrarPanel(); mientras no haya uno, «Resumen» muestra los indicadores
// de siempre (con su fuente y su «reportar») que le pasa radar.js en ctx.legacy y las otras dos muestran un aviso.
// V3: Valuación (selector de múltiplo, «Hoy pagás», promedios 1/3/5 años) se registra al final con registrarPanel('val').
// V12: Resumen = gráfico de precio (rangos, métricas, medir un tramo, pantalla completa, Exportar, 3 datos) + Lo esencial (RadarNumeros.esencial; «Ver detalle» abre la vista ampliada de Números).
// V2: Datos clave (4 instrumentos) en el hueco .rda-kxw[data-dx] de la cabecera; «+ Agendar» → RadarEstado.agendar.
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

  const TAB_KEY = 'rda-tab';     // la pestaña elegida se guarda en localStorage (NO en S: es una preferencia de este dispositivo)
  const leerTab = () => { try { const t = localStorage.getItem(TAB_KEY); return TABS.some(x => x[0] === t) ? t : 'res'; } catch (_) { return 'res'; } };
  const guardarTab = t => { try { localStorage.setItem(TAB_KEY, t); } catch (_) { /* sin almacenamiento: queda solo en memoria */ } };
  let _tab = leerTab();          // pestaña elegida: se conserva al cambiar de empresa, al volver a pintar y al recargar
  let _io = null;                // observador de la barra fija
  const _paneles = {};           // tab → fn(host, ctx)
  const _extras = {};            // tab → [fn(host, ctx)]: bloques que se suman DEBAJO del panel de la pestaña (V7: Sankey en Resumen, hasta que V12 lo ubique en su panel)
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
    const out = { T, nombre: emp.nombre || T, desc: '', peso: esNum(pesoCartera) ? pesoCartera : null, siguiendo: !!siguiendo, archivada: /^\d{4}-\d{2}-\d{2}/.test(String(emp.archivada || '')) ? String(emp.archivada).slice(0, 10) : (emp.archivada ? '?' : null), precio: null, ch: null, atrasado: false, vj: { sin: true }, moneda: null };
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
  // «Vendida el dd/mm»: la empresa salió de la cartera y quedó en la Biblioteca del Radar (archivada: "YYYY-MM-DD" en radar-config.json).
  const vendidaTxt = a => (/^\d{4}-(\d{2})-(\d{2})$/.exec(a || '') ? 'Vendida el ' + a.slice(8, 10) + '/' + a.slice(5, 7) : 'Vendida');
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
      <div class="rda-id"><span class="rda-lm rda-big">${H.esc(mono(m.T))}</span><div><h2>${H.esc(m.nombre)}</h2><div class="rda-sub"><span class="rda-tag" style="--a:var(--c2)">${H.esc(m.T)}</span>${m.desc ? `<span>${H.esc(m.desc)}</span>` : ''}${m.archivada ? `<span class="rda-tag rda-vend" data-vendida style="--a:var(--warn)">${H.esc(vendidaTxt(m.archivada))}</span>` : m.peso != null ? `<span class="rda-tag" style="--a:var(--vj)">EN CARTERA · ${H.nf(m.peso, 1)}%</span>` : ''}</div></div></div>
      ${precio}${vjHTML(m)}</div>
      <div class="rda-cur"><span>Cifras y fechas según sus fuentes</span><span class="rda-row">${botonSeguir(m)}<button type="button" class="rda-btn" data-act="reintentar" title="Volver a leer los datos de esta empresa">Actualizar</button><span class="rda-tag">${H.esc(m.moneda.rep)} · moneda en que reporta</span></span></div>${dist}${m.archivada ? '<div class="rda-vendb" role="note"><i aria-hidden="true"></i>Ya no la tenés en cartera: esta ficha queda en la Biblioteca con los últimos datos guardados.</div>' : ''}
      <div class="rda-kxw" data-dx></div>`;
  }
  function franjaHTML(empresas, sel, pesoPor) {
    const p = pesoPor || {};
    return `<div class="rda-fr" role="toolbar" aria-label="Empresas para explorar">${(empresas || []).map(e => `<button type="button" data-t="${H.esc(e.ticker)}" class="${e.ticker === sel ? 'rda-on' : ''}" aria-pressed="${e.ticker === sel}" title="${H.esc(e.nombre)}"><span class="rda-lm">${H.esc(mono(e.ticker))}</span><span><b>${H.esc(e.ticker)}</b><small>${H.esc(e.nombre)}</small></span>${e.archivada ? `<span class="rda-vtag" title="${H.esc(vendidaTxt(String(e.archivada).slice(0, 10)))}">${H.esc(vendidaTxt(String(e.archivada).slice(0, 10)).replace('Vendida el ', 'vendida '))}</span>` : p[e.ticker] != null ? '<span class="rda-dot" title="En tu cartera"></span>' : ''}</button>`).join('')}</div>`;
  }

  // ── Datos clave · panel de instrumentos (V2) ──
  // Cuatro instrumentos con la luz y el movimiento de la dona de Cartera (holo-anillos.js): línea de capitalización que se dibuja,
  // bloques LED del BPA que se encienden en secuencia, aguja que barre el medidor del BPA esperado y dial que cuenta los días.
  // Los números salen de RadarValuacion.datosClave (no se calcula nada acá); maqueta: index-a-v3.html datosV1 1201-1235, datosRender 1479-1484.
  const usd = v => (v < 0 ? '−' : '') + H.U(Math.abs(v));
  const mesAnio = iso => { const m = /^(\d{4})-(\d{2})/.exec(iso || ''); return m ? H.MES[+m[2] - 1] + ' ' + m[1].slice(2) : ''; };
  const dif = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
  const capTxt = v => (v >= 1e9 ? [H.U(v / 1e9, v / 1e9 >= 100 ? 0 : 1), 'mil M'] : v >= 1e6 ? [H.U(v / 1e6, 0), 'M'] : [H.U(v, 0), '']);
  const W = 132, HH = 84;
  const card = (k, t, v, sub, vis, id, extra) => `<div class="rda-kx" data-kx="${id}" role="group" aria-label="${H.esc(t.replace(/<[^>]*>/g, ''))}" style="--k:${k}"><div class="rda-kx-txt"><span class="rda-kx-t">${t}</span><span class="rda-kx-v">${v}</span>${extra || ''}<span class="rda-kx-s">${sub}</span></div><div class="rda-kx-vis"${id === 'res' ? ' style="width:92px;height:92px"' : ''}>${vis}</div><span class="rda-ec"></span></div>`;

  // 1 · capitalización: línea de luz del último año
  function instCap(dc) {
    const c = dc.cap, k = '#22D3EE';
    if (c.hoy == null) return card(k, 'Capitalización', 'Sin dato', H.esc(c.motivo || 'sin dato'), '', 'cap');
    const st = Math.ceil(c.serie.length / 60), cs = c.serie.filter((_, i) => i % st === 0 || i === c.serie.length - 1).map(p => p[1]), n = cs.length;
    const mn = Math.min(...cs), mx = Math.max(...cs), X_ = i => 4 + (W - 12) * i / ((n - 1) || 1), Y = v => 8 + (HH - 20) * (1 - (v - mn) / ((mx - mn) || 1));
    let dp = ''; cs.forEach((v, i) => { dp += (i ? 'L' : 'M') + H.f2(X_(i)) + ' ' + H.f2(Y(v)); });
    const id = H.uid(), t = capTxt(c.hoy);
    const vis = n < 2 ? '' : `<svg viewBox="0 0 ${W} ${HH}" aria-hidden="true"><defs>${H.glowF(id + 'f', 2.2)}<linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#22D3EE" stop-opacity=".35"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></linearGradient><linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="#2F80ED"/><stop offset="1" stop-color="#7DF3FF"/></linearGradient></defs>` +
      [0, 1, 2, 3].map(j => `<line x1="0" x2="${W}" y1="${8 + j * (HH - 20) / 3}" y2="${8 + j * (HH - 20) / 3}" stroke="rgba(34,211,238,.09)"/>`).join('') +
      `<path d="${dp}L${H.f2(X_(n - 1))} ${HH - 12}L${H.f2(X_(0))} ${HH - 12}Z" fill="url(#${id}a)"/><path d="${dp}" fill="none" stroke="url(#${id}s)" stroke-width="2" stroke-linejoin="round" filter="url(#${id}f)" pathLength="1" class="rda-draw"/>` +
      (H.RM ? '' : `<path d="${dp}" fill="none" stroke="#E6FDFF" stroke-width="2.4" stroke-linecap="round" pathLength="1" class="rda-pulse-run"/>`) +
      `<text x="0" y="${HH}" fill="#6F83A0" font-size="8.5" font-family="Geist, system-ui, sans-serif">${mesAnio(c.desde || c.serie[0][0])}</text><text x="${W}" y="${HH}" fill="#6F83A0" font-size="8.5" text-anchor="end" font-family="Geist, system-ui, sans-serif">hoy</text></svg>` +
      `<span class="rda-tipd" style="left:${H.f2(X_(n - 1) / W * 100)}%;top:${H.f2(Y(cs[n - 1]) / HH * 100)}%"></span>`;
    const ch = c.var1a != null ? c.var1a * 100 : null, largo = c.desde && c.fecha ? dif(c.desde, c.fecha) >= 350 : true;
    const var1 = ch != null ? ` · <span class="${cls(ch)}">${H.P(ch)} ${largo ? 'en 1 año' : 'desde ' + fechaCorta(c.desde)}</span>` : '';
    const al = c.atrasado ? `<span class="rda-late">precio atrasado · cierre del ${fecha(c.fecha)}</span>` : 'al ' + fecha(c.fecha);
    return card(k, 'Capitalización', t[0] + (t[1] ? `<small>${t[1]}</small>` : ''), al + var1, vis, 'cap');
  }

  // 2 · BPA contable: 8 trimestres en bloques LED + el estimado
  function instBpa(dc, historia) {
    const b = dc.bpa, est = dc.bpaEst, k = '#3BA4FF';
    if (!b.ult || b.ult.v == null) return card(k, 'BPA último', 'Sin dato', H.esc(b.motivo || 'sin trimestres presentados'), '', 'bpa');
    // trimestres cuyo BPA es aproximado (ganancia ÷ acciones): lo marca el job con eps_aproximado:true cuando la empresa no publica el diluido
    const aprox = new Set(trimestres(historia).filter(q => q.eps_aproximado === true).map(q => q.fin));
    const hs = b.hist, hayAprox = hs.some(h => aprox.has(h.fin)), hayEst = esNum(est.v);
    const emx = Math.max(...hs.map(h => (esNum(h.v) ? Math.abs(h.v) : 0)), hayEst ? Math.abs(est.v) : 0) || 1, bw = 11, gp = 4, NB = 11, id = H.uid();
    const items = hs.map((h, i) => ({ v: h.v, ex: false, last: i === hs.length - 1, ap: aprox.has(h.fin), t: h.trimestre }));
    if (hayEst) items.push({ v: est.v, ex: true, last: false, ap: false, t: est.trimestre });
    let br = '';
    items.forEach((it, i) => {
      const x = 2 + i * (bw + gp), kk = esNum(it.v) ? Math.max(1, Math.round(Math.abs(it.v) / emx * NB)) : 0, neg = esNum(it.v) && it.v < 0;
      const fill = it.ex ? 'none' : it.ap ? '#F5A623' : neg ? '#FF3B30' : it.last ? '#7DF3FF' : '#2F80ED';
      for (let j = 0; j < NB; j++) {
        const y = HH - 16 - (j + 1) * 5.6, on = j < kk; if (!on && !it.ex) continue;
        br += `<rect class="rda-led${on ? '' : ' rda-off'}${it.ex ? ' rda-ex' : ''}" style="--i:${i * 3 + j}" x="${x}" y="${H.f2(y)}" width="${bw}" height="4" rx="1" fill="${fill}"` +
          (it.ex ? ' stroke="#1DB954" stroke-width="1" stroke-dasharray="2 1.5"' : '') + (on && !it.last && !it.ex ? ` fill-opacity="${H.f2(.45 + .07 * i)}"` : '') + '/>';
      }
    });
    const xf = 2 + (items.length - 1) * (bw + gp) + bw;
    const vis = `<svg viewBox="0 0 ${W} ${HH}" aria-hidden="true"><defs>${H.glowF(id, 1.8)}</defs><g filter="url(#${id})">${br}</g><text x="2" y="${HH}" fill="#6F83A0" font-size="8.5" font-family="Geist, system-ui, sans-serif">${H.esc(hs[0].trimestre)}</text><text x="${xf}" y="${HH}" fill="${hayEst ? '#1DB954' : '#6F83A0'}" font-size="8.5" text-anchor="end" font-family="Geist, system-ui, sans-serif">${H.esc(items[items.length - 1].t)}${hayEst ? ' e' : ''}</text></svg>`;
    const rot = `BPA último · ${H.esc(b.ult.trimestre)}` + (hayAprox ? ' · <span class="rda-aprox">aproximado</span>' : '');
    const sub = hayAprox ? 'contable · ganancia ÷ acciones' : 'contable · últimos ' + hs.length + ' trimestres';
    return card(k, rot, usd(b.ult.v), sub, vis, 'bpa');
  }

  // 3 · BPA estimado: medidor semicircular −30 % … +30 % (la aguja barre hasta su valor)
  function medidor(vs) {
    const hay = vs != null, gv = hay ? H.clamp(vs, -30, 30) : 0, N3 = 30, cx = W / 2, cy = HH - 14, R = 58, iv = Math.round((gv + 30) / 60 * N3), id = H.uid(), pos = gv >= 0;
    const gc = !hay ? '#8BA5C0' : pos ? '#1DB954' : '#FF3B30', deg = H.f2(gv / 30 * 90);
    return `<svg viewBox="0 0 ${W} ${HH}" aria-hidden="true"><defs>${H.glowF(id, 2)}<filter id="${id}n" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${HH}"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#${id})">` +
      H.ledArc(cx, cy, R - 12, R, N3, i => { const on = hay && (pos ? (i >= 15 && i < iv) : (i < 15 && i >= iv)); return [on ? gc : '#8BA5C0', on]; }, { a0: Math.PI, span: Math.PI, gap: .3, ord: i => Math.abs(i - 15) }) + '</g>' +
      `<g class="rda-ndl" style="--r:${deg}deg;transform-origin:${cx}px ${cy}px" filter="url(#${id}n)"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - (R - 16)}" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g><circle cx="${cx}" cy="${cy}" r="3.5" fill="#fff"/>` +
      `<text x="${cx - R}" y="${HH}" fill="#6F83A0" font-size="8.5" font-family="Geist, system-ui, sans-serif">−30%</text><text x="${cx + R}" y="${HH}" fill="#6F83A0" font-size="8.5" text-anchor="end" font-family="Geist, system-ui, sans-serif">+30%</text></svg>`;
  }
  function instEst(dc) {
    const e = dc.bpaEst;
    if (!esNum(e.v)) return card('#8BA5C0', 'BPA estimado', '—', `${H.PEND} <span>${H.esc(e.pend || 'sin estimado')}</span>`, medidor(null), 'est');
    const vs = esNum(e.vsAnioAnterior) ? e.vsAnioAnterior * 100 : null;
    const col = vs == null ? '#8BA5C0' : vs >= 0 ? '#1DB954' : '#FF3B30';
    const base = e.base && e.base.trimestre ? ' vs ' + H.esc(e.base.trimestre) : '';
    const sub = 'consenso · ' + (vs != null ? `<span class="${cls(vs)}">${H.P(vs)}</span>${base}` : H.esc(e.vsMotivo || 'sin dato comparable')) + (e.analistas ? ` · ${e.analistas} analistas` : '');
    return card(col, `BPA estimado · ${H.esc(e.trimestre)}`, usd(e.v), sub, medidor(vs), 'est');
  }

  // 4 · próximos resultados: dial de días + «+ Agendar»
  const etiquetaAgenda = est => (est === 'chg' ? 'la fecha cambió · reagendar' : est === 'ok' ? '✓ Agendado' : '+ Agendar');
  function pintarCampana(b) {
    const est = estadoAgenda(b.dataset.bell, b.dataset.f);
    b.textContent = etiquetaAgenda(est); b.classList.toggle('rda-on', est === 'ok'); b.classList.toggle('rda-chg', est === 'chg'); b.setAttribute('aria-pressed', est === 'ok');
  }
  const estadoAgenda = (T, fechaIso) => { const a = E.agendado(T, fechaIso); return !a ? 'no' : a.cambio ? 'chg' : 'ok'; };
  function instRes(dc, emp) {
    const r = dc.resultados, k = '#00E5A0';
    if (r.sinFecha) return card(k, 'Próximos resultados', 'Sin fecha', 'sin fecha anunciada', H.holoDial(92, 0, k, '<b>—</b><small>días</small>', { n: 30 }), 'res');
    const d = r.dias, est = estadoAgenda(emp.ticker, r.fecha);
    const falta = d === 0 ? '<span style="color:var(--vj-in)">hoy</span>' : d <= 14 ? '<span style="color:var(--vj-in)">muy pronto</span>' : `faltan ${d} días`;
    const sub = `${falta} · <span class="${r.estimada ? 'rda-est' : ''}">${r.estimada ? 'fecha estimada' : 'fecha confirmada'}</span>`;
    const boton = `<div class="rda-cal"><button type="button" class="rda-bell${est === 'ok' ? ' rda-on' : est === 'chg' ? ' rda-chg' : ''}" data-bell="${H.esc(emp.ticker)}" data-f="${r.fecha}" aria-pressed="${est === 'ok'}">${etiquetaAgenda(est)}</button></div>`;
    return card(k, 'Próximos resultados', H.fds(new Date(+r.fecha.slice(0, 4), +r.fecha.slice(5, 7) - 1, +r.fecha.slice(8, 10))), sub, H.holoDial(92, 1 - d / 90, k, `<b>${d}</b><small>días</small>`, { n: 30 }), 'res', boton);
  }

  function pintarDatosClave(dx, emp, datos, hoy) {
    const d = datos || {};
    let dc;
    try { dc = V.datosClave({ precio: d.precio, historia: d.historia, mercado: d.mercado, emp, hoy: hoy || hoyLocal() }); } catch (_) { dc = null; }
    if (!dc) { dx.innerHTML = '<div class="rda-kxh"><span>Datos clave</span></div><p class="rda-nt">No se pudieron calcular los datos clave de esta empresa.</p>'; return; }
    dx.innerHTML = '<div class="rda-kxh"><span>Datos clave · <b>panel de instrumentos</b></span><span>BPA = ganancia por acción</span></div>' +
      `<div class="rda-kxg">${instCap(dc)}${instBpa(dc, d.historia)}${instEst(dc)}${instRes(dc, emp)}</div>`;
    const b = dx.querySelector('[data-bell]');
    if (b) b.addEventListener('click', () => {
      const T = b.dataset.bell, f = b.dataset.f;
      // Manda lo que el botón muestra, no el estado de ahora (lo pudo cambiar el otro equipo). radar-boton-hace-lo-que-muestra
      if (b.getAttribute('aria-pressed') === 'true') { E.desagendar(T); H.toast('Sacaste los resultados de ' + (emp.nombre || T) + ' de tus recordatorios'); }
      else { if (estadoAgenda(T, f) !== 'ok') E.agendar(T, f, emp.nombre || T); H.toast('Resultados agendados: ' + fecha(f)); }
      pintarCampana(b);
    });
    H.fxBind(dx);
  }

  // ── Valuación A (V3): selector de múltiplo, «Hoy pagás» con su zona y promedios de 1, 3 y 5 años ──
  // Nada se calcula acá: series, bandas, zona y percentil salen de RadarValuacion (seriesMultiplos, stats, zona). Maqueta: index-a-v3.html valRender 1843-1865,
  // CSS 202-293 y 661-703 (portados a radar-a.css). Referencia de movimiento: patrimonio-trazo.js (el trazo se dibuja y una luz lo recorre) y holo-anillos.js
  // (halo, esquinas que titilan, bloques de luz). Con prefers-reduced-motion todo queda quieto y encendido (lo apaga radar-a.css; acá solo se omite la luz que recorre).
  // V4 (Su historia) y V5 (rendimiento, sector y competencia) ya están debajo; V6 agrega el valor justo: valRender() es el punto de extensión.
  const MULT_GRUPOS = [['Resultados', ['pe', 'pef', 'peg', 'ps', 'pebit']], ['Flujo de caja', ['pocf', 'pf']], ['Múltiplos de mercado', ['ev', 'evs']], ['% sobre valor de mercado', ['ey', 'fy']]];
  const MULT_DESC = {
    pe: 'Precio / ganancia de los últimos 12 meses', pef: 'Precio / ganancia esperada para los próximos 12 meses', peg: 'P/E adelantado dividido el crecimiento esperado',
    ps: 'Precio / ventas de los últimos 12 meses', pebit: 'Precio / ganancia operativa', pocf: 'Precio / flujo operativo', pf: 'Precio / caja libre',
    ev: 'Valor de empresa / EBITDA', evs: 'Valor de empresa / ventas',
    ey: 'Ganancia de 12 meses / valor en bolsa (la inversa del P/E)', fy: 'Caja libre de 12 meses / valor en bolsa (la inversa del P/FCF)',
  };
  const VENT3 = [['1A', '#5EA8FF'], ['3A', '#3BA4FF'], ['5A', '#22D3EE']];   // colores de las tarjetas (MQ 1851)
  const isY = k => k === 'ey' || k === 'fy';
  const FM = (k, v) => (!esNum(v) ? '—' : isY(k) ? H.nf(v, 1) + '%' : H.nf(v, 1) + 'x');
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
  let _vm = 'pe';   // múltiplo elegido: P/E (12 meses) es el inicial; se conserva al cambiar de empresa mientras esa empresa lo permita

  // Motivos de las series (los escribe radar-valuacion.js en lenguaje de código) → palabras simples para la pantalla.
  function enPalabras(m, M) {
    if (!m) return 'Falta algún dato para calcularlo hoy';
    let r;
    if ((r = /^no comparable: ganancias en (\S+), precio en (\S+)$/.exec(m))) return `No se puede comparar: las ganancias están en ${r[1]} y el precio en ${r[2]}`;
    if (m === 'n/s') return `No significativo hoy: no hay ${(M && M.base) || 'ganancia'} positiva para dividir`;
    if (/^no significativo \(n\/s\)/.test(m)) return `No significativo: en todo el período no hubo ${(M && M.base) || 'ganancia'} positiva`;
    const T = {
      'faltan 4 trimestres seguidos': 'Todavía no hay 4 trimestres seguidos presentados para calcularlo', 'sin dato': 'Falta algún dato para calcularlo hoy',
      'sin precio': 'Todavía no llegó el precio', 'crecimiento esperado ≤ 0': 'El crecimiento esperado es cero o negativo',
      'sin P/E adelantado de la fuente semanal': 'Todavía no hay P/E adelantado de la fuente', 'sin datos suficientes': 'Todavía no hay datos suficientes',
    };
    return T[m] || cap1(m);
  }
  // Opción apagada del selector: con su motivo. El PEG se puede ver aunque no tenga historia (hoy sí tiene número).
  const apagado = M => (!M ? 'Sin datos' : M.na ? enPalabras(M.na, M) : M.pend && !esNum(M.now) ? enPalabras(M.pend, M) : null);

  // Marcador de zona: tres tramos (por debajo de la banda / dentro / por encima) en escala logarítmica, con HOY y PROM. En rendimientos los colores van al revés.
  function semHTML(k, M, S) {
    const L = Math.log, lo = Math.min(S.min, M.now), hi = Math.max(S.max, M.now);
    const w = [Math.max(.07, (L(S.lo) - L(lo)) / ((L(hi) - L(lo)) || 1)), Math.max(.12, (L(S.hi) - L(S.lo)) / ((L(hi) - L(lo)) || 1)), Math.max(.07, (L(hi) - L(S.hi)) / ((L(hi) - L(lo)) || 1))];
    const t = w[0] + w[1] + w[2], p1 = w[0] / t, p2 = (w[0] + w[1]) / t, b = [L(lo), L(S.lo), L(S.hi), L(hi)], pw = [0, p1, p2, 1];
    const pos = v => { const x = L(v); for (let i = 0; i < 3; i++) if (x <= b[i + 1] || i === 2) return pw[i] + (pw[i + 1] - pw[i]) * H.clamp((x - b[i]) / ((b[i + 1] - b[i]) || 1), 0, 1); return 0; };
    const lado = p => (p < .16 ? ' rda-l' : p > .84 ? ' rda-r' : '');
    const ph = pos(M.now), pm = pos(S.mean);
    return `<div class="rda-sem${isY(k) ? ' rda-inv' : ''}" style="--g1:${H.f2(w[0] / t)}fr;--g2:${H.f2(w[1] / t)}fr;--g3:${H.f2(w[2] / t)}fr" role="img" aria-label="Hoy ${FM(k, M.now)}; banda habitual de ${FM(k, S.lo)} a ${FM(k, S.hi)}; promedio ${FM(k, S.mean)}"><i></i><i></i><i></i>` +
      `<s class="${lado(pm).trim()}" style="left:${H.f2(pm * 100)}%" data-v="${FM(k, S.mean)}"></s><q class="${lado(ph).trim()}" style="left:${H.f2(H.clamp(ph * 100, 1.5, 98.5))}%" data-v="${FM(k, M.now)}"></q></div>` +
      `<div class="rda-seml"><span>mín. ${FM(k, S.min)} · ${fechaCorta(S.fmin)}</span><span>máx. ${FM(k, S.max)} · ${fechaCorta(S.fmax)}</span><span>banda habitual ${FM(k, S.lo)} – ${FM(k, S.hi)}</span></div>`;
  }

  // «Hoy pagás» / «Hoy rinde»: el número de hoy (cuenta hasta su valor), su zona frente a lo habitual (5 años) y la frase con la base en palabras.
  function hoyHTML(k, M, S5, z) {
    const y = isY(k), a = 'var(--cy-hi)', ey = y ? 'Hoy rinde' : 'Hoy pagás';
    if (!esNum(M.now)) {
      const mot = enPalabras(M.nowMotivo || M.na || M.pend, M);
      return `<div class="rda-hoy rda-hoy-sn" style="--a:${a}" data-hoy="sin"><small>${ey}</small><b>${M.nowMotivo === 'n/s' ? 'No significativo' : 'Sin número hoy'}</b><p>${H.esc(mot)}.</p><p class="rda-nt">Cuando vuelva a haber dato, aparece solo acá.</p></div>`;
    }
    const col = z.color ? `var(--${z.color})` : 'var(--tt)';
    const frase = y ? `Por cada US$ 100 que pagás por la acción, la empresa ${k === 'ey' ? 'ganó' : 'generó de caja libre'} <b>US$ ${H.nf(M.now, 1)}</b> en 12 meses.`
      : k === 'peg' ? `Pagás <b>${H.nf(M.now, 1)}</b> veces el P/E adelantado por cada punto de crecimiento esperado: ${M.now < 1 ? 'barato para lo que crece' : M.now < 2 ? 'razonable para lo que crece' : 'caro para lo que crece'}.`
        : `Por cada US$ 1 de ${H.esc(M.base)}, pagás <b>US$ ${H.nf(M.now, 1)}</b>.`;
    const zona = z.texto
      ? `<span class="rda-tag" data-zona="${z.clave}" style="--a:${col}">${z.texto}</span>${semHTML(k, M, S5)}`
      : `<span class="rda-tag" data-zona="sin" style="--a:var(--tt)">Sin zona todavía</span><p class="rda-nt">No hay historia suficiente para decir si es caro o barato: ${H.esc((z.motivo || '').replace(/^Hay /, 'hay '))}.</p>`;
    const nota = S5 && !S5.vacio ? `<p class="rda-nt">Relación con lo habitual medida sobre 5 años${S5.short ? ' (desde que cotiza)' : ''}.</p>` : '';
    return `<div class="rda-hoy" style="--a:${a}" data-hoy="${z.clave || 'sin'}"><small>${ey}</small><b>${FM(k, M.now)}</b>${zona}<p>${frase}</p>${nota}</div>`;
  }

  // Línea de la ventana con su banda, el promedio y una luz que la recorre; el punto de hoy va aparte (HTML) para que no se deforme con el ancho.
  function miniGrafico(k, M, S, col, rk) {
    const q = S.puntos || [], st = Math.max(1, Math.floor(q.length / 60)), sp = q.filter((_, i) => i % st === 0 || i === q.length - 1).map(p => p[1]);
    if (sp.length < 2) return '';
    const Wc = 200, Hc = 46, mn = Math.min(...sp, S.lo, M.now), mx = Math.max(...sp, S.hi, M.now), xx = i => i / (sp.length - 1) * Wc, yy = v => 4 + (Hc - 8) * (1 - (v - mn) / ((mx - mn) || 1));
    let d = ''; sp.forEach((v, i) => { d += (i ? 'L' : 'M') + H.f2(xx(i)) + ' ' + H.f2(yy(v)); });
    const id = H.uid(), yh = yy(M.now);
    return `<div class="rda-avs" role="img" aria-label="Evolución en ${V.VENTANA_ROTULO[rk]} con su banda habitual y el promedio"><svg viewBox="0 0 ${Wc} ${Hc}" preserveAspectRatio="none" aria-hidden="true"><defs>${H.glowF(id + 'f', 1.6)}<linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".3"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>` +
      `<rect x="0" y="${H.f2(yy(S.hi))}" width="${Wc}" height="${H.f2(yy(S.lo) - yy(S.hi))}" fill="rgba(94,168,255,.12)" stroke="rgba(94,168,255,.28)" stroke-width=".6" class="rda-fadein"/>` +
      `<line x1="0" x2="${Wc}" y1="${H.f2(yy(S.mean))}" y2="${H.f2(yy(S.mean))}" stroke="#fff" stroke-opacity=".6" stroke-dasharray="3 3"/>` +
      `<path d="${d}L${Wc} ${Hc}L0 ${Hc}Z" fill="url(#${id}a)" class="rda-fadein"/><path d="${d}" fill="none" stroke="${col}" stroke-width="1.6" filter="url(#${id}f)" pathLength="1" class="rda-draw"/>` +
      (H.RM ? '' : `<path d="${d}" fill="none" stroke="#E6FDFF" stroke-width="1.8" stroke-linecap="round" pathLength="1" class="rda-pulse-run"/>`) +
      `</svg><span class="rda-tipd" style="left:100%;top:${H.f2(yh / Hc * 100)}%"></span></div>`;
  }

  // Tarjeta «Promedio N años»: promedio, diferencia de hoy, frase del percentil y mini gráfico. Sin estadística → su motivo en palabras (y PEND solo si la fuente falta de verdad).
  function tarjetaHTML(k, M, rk, col, S) {
    const rot = V.VENTANA_ROTULO[rk];
    if (S.vacio) {
      const pend = M.pend ? `${H.PEND} <span>${H.esc(M.pend)}</span>` : H.esc(`${S.motivo}: todavía no alcanza para este promedio`);
      return `<div class="rda-av" data-av="${rk}" data-vacio="1" style="--k:${col}"><small>Promedio ${rot}</small><div class="rda-v rda-kx-v">—</div><div class="rda-d" style="color:var(--tt)">sin promedio</div><div class="rda-p">${pend}</div></div>`;
    }
    const y = isY(k), hay = esNum(M.now), d = hay ? (M.now / S.mean - 1) * 100 : null, dx = hay ? M.now - S.mean : null;
    const barato = hay ? (y ? d > 0 : d < 0) : null, cc = !hay ? 'var(--tt)' : Math.abs(d) < 3 ? 'var(--warn)' : barato ? 'var(--ok)' : 'var(--danger)';
    const dif = hay ? `${H.P(d)} <span>· ${dx >= 0 ? '+' : '−'}${H.nf(Math.abs(dx), y ? 2 : 1)}${y ? ' pts' : 'x'} hoy vs promedio</span>` : 'hoy sin número para comparar';
    const bajo = hay && S.below != null ? S.below >= 50 : null, pct = bajo == null ? null : H.nf(bajo ? S.below : 100 - S.below, 0);
    const frase = !hay ? H.esc(enPalabras(M.nowMotivo, M)) : `Hoy ${y ? 'rinde' : 'pagás'} ${Math.abs(d) < 3 ? 'casi lo mismo que' : barato ? (y ? 'más que' : 'menos que') : (y ? 'menos que' : 'más que')} su promedio` +
      (pct != null ? ` · más ${bajo ? 'bajo' : 'alto'} que el ${pct}% de los ${S.unidad}` : '');
    return `<div class="rda-av" data-av="${rk}" style="--k:${col}"><small>Promedio ${rot}${S.short ? ' *' : ''}</small><div class="rda-v rda-kx-v">${FM(k, S.mean)}</div><div class="rda-d" style="color:${cc}">${dif}</div><div class="rda-p">${frase}</div>${hay ? miniGrafico(k, M, S, col, rk) : ''}</div>`;
  }

  // ── Valuación B (V4): «Su historia» ──
  // El múltiplo elegido en el selector de arriba (_vm) dibujado día por día, con su banda habitual (promedio ± 1 desvío) de la ventana elegida. Nada se calcula acá:
  // series, estadística por fecha y zona salen de RadarValuacion (seriesMultiplos, stats, zona). Maqueta: index-a-v3.html histRender/histChart 1866-1916.
  // Luz y movimiento: patrimonio-trazo.js (el trazo se dibuja al entrar y una luz lo recorre; con prefers-reduced-motion queda entero y quieto) y el tooltip de
  // tenencias-graficos.js (con el mouse sigue al puntero; en el celular un toque lo fija y se cierra tocando afuera).
  const VENT_H = [['1A', '1A'], ['3A', '3A'], ['5A', '5A'], ['10A', '10A'], ['max', 'Máx']];
  let _vh = '5A';                // ventana elegida: se conserva al cambiar de empresa o de múltiplo mientras haya datos para ella
  let _tipH = null;              // gráfico con el cartel abierto por un toque (se cierra al tocar afuera)
  const t_ = s => Date.parse(s + 'T00:00:00Z');
  const periodo = rk => (rk === 'max' ? 'todo su historial' : rk === '1A' ? 'el último año' : 'los últimos ' + V.VENTANA_ROTULO[rk]);
  const mesTick = t => { const d = new Date(t); return H.MES[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2); };
  const mesAnioIso = s => H.MES[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4);
  document.addEventListener('pointerdown', ev => { if (_tipH && !_tipH.host.contains(ev.target)) { _tipH.hide(); _tipH = null; } });

  // Ventanas: las que piden más años de los que hay quedan apagadas y dicen cuántos hay.
  function ventanasH(M, hoy) {
    const an = M.s && M.s.length ? (t_(hoy) - t_(M.s[0][0])) / (365.25 * 864e5) : 0;
    return VENT_H.map(([rk, rot]) => { const S = V.stats(M, rk, hoy); return [rk, rot, (rk === 'max' ? S.vacio : S.vacio || S.short) ? `Hay ${H.nf(an, 1)} años de datos` : null]; });
  }
  // Huecos: días con cierre pero sin múltiplo (n/s). `pos` = posición de cada fecha en la serie de cierres: si dos puntos seguidos de la ventana no son vecinos, entre ellos hubo días sin número.
  function huecosH(M, q, pos) {
    const gap = new Array(q.length).fill(false); let dias = 0, g = 0;
    if (M.frecuencia === 'trimestral' || !pos) return { gap, dias, g };
    for (let i = 1; i < q.length; i++) { const a = pos.get(q[i - 1][0]), b = pos.get(q[i][0]); if (a != null && b != null && b - a > 1) { gap[i] = true; g++; dias += b - a - 1; } }
    return { gap, dias, g };
  }

  function histChart(host, M, k, S, o) {
    host.innerHTML = ''; host.classList.add('rda-ch', 'rda-scan');
    const q = S.puntos, n = q.length, tt = q.map(p => t_(p[0])), t0 = tt[0], t1 = tt[n - 1], hay = esNum(M.now), lab = V.NOMBRE[k];
    const W = Math.max(280, host.clientWidth), HH = 240, mob = W < 520, pl = 6, pr = mob ? 46 : 54, pt = 22, pb = 24, RM = H.RM;
    let y0 = Math.min(S.min, S.lo, hay ? M.now : Infinity), y1 = Math.max(S.max, S.hi, hay ? M.now : -Infinity); const pd = (y1 - y0) * .1 || 1; y0 -= pd; y1 += pd;
    const X = t => pl + (W - pl - pr) * (t - t0) / ((t1 - t0) || 1), Y = v => pt + (HH - pt - pb) * (1 - (v - y0) / (y1 - y0)), id = H.uid(), f2 = H.f2;
    const hu = o.hu, imin = q.findIndex(p => p[0] === S.fmin), imax = q.findIndex(p => p[0] === S.fmax);
    // puntos que se dibujan: uno cada tanto, siempre los extremos, el último y los bordes de cada hueco; los días sin número nunca se unen
    const paso = Math.max(1, Math.floor(n / (mob ? 260 : 520))), pick = new Array(n).fill(false);
    for (let i = 0; i < n; i += paso) pick[i] = true;
    [0, n - 1, imin, imax].forEach(i => { if (i >= 0) pick[i] = true; });
    hu.gap.forEach((gp, i) => { if (gp) { pick[i] = true; pick[i - 1] = true; } });
    let d = '', prev = -1;
    for (let i = 0; i < n; i++) { if (!pick[i]) continue; d += (prev < 0 || hu.gap[i] ? 'M' : 'L') + f2(X(tt[i])) + ' ' + f2(Y(q[i][1])); prev = i; }
    const hiC = M.inv ? '#10E07C' : '#FF7A6E', loC = M.inv ? '#FF7A6E' : '#10E07C', yH = Y(S.hi), yL = Y(S.lo), PW = W - pl - pr;
    const colTop = M.inv ? '16,224,124' : '255,59,48', colBot = M.inv ? '255,59,48' : '16,224,124';
    let g = `<defs>${H.glowF(id + 'f', 2.4)}<filter id="${id}b" x="-5%" y="-300%" width="110%" height="700%"><feGaussianBlur stdDeviation="1.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
      `<clipPath id="${id}h"><rect x="0" y="0" width="${W}" height="${f2(yH)}"/></clipPath><clipPath id="${id}m"><rect x="0" y="${f2(yH)}" width="${W}" height="${f2(yL - yH)}"/></clipPath><clipPath id="${id}l"><rect x="0" y="${f2(yL)}" width="${W}" height="${HH}"/></clipPath>` +
      `<linearGradient id="${id}t" x1="0" x2="1"><stop offset="0" stop-color="#9CF3FF" stop-opacity="0"/><stop offset="1" stop-color="#9CF3FF" stop-opacity=".22"/></linearGradient>` +
      `<linearGradient id="${id}ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="rgb(${colTop})" stop-opacity=".05"/><stop offset="1" stop-color="rgb(${colTop})" stop-opacity=".2"/></linearGradient>` +
      `<linearGradient id="${id}gb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="rgb(${colBot})" stop-opacity=".2"/><stop offset="1" stop-color="rgb(${colBot})" stop-opacity=".05"/></linearGradient></defs>` +
      `<rect data-fondo width="${W}" height="${HH}" fill="none"/>`;
    // bandas: por encima de lo habitual, lo habitual (azul) y por debajo; los bordes de la banda brillan
    g += `<rect data-banda="alta" x="${pl}" y="${pt}" width="${PW}" height="${f2(Math.max(0, yH - pt))}" fill="url(#${id}ga)"/><rect data-banda="habitual" x="${pl}" y="${f2(yH)}" width="${PW}" height="${f2(yL - yH)}" fill="rgba(94,168,255,.1)"/><rect data-banda="baja" x="${pl}" y="${f2(yL)}" width="${PW}" height="${f2(Math.max(0, HH - pb - yL))}" fill="url(#${id}gb)"/>`;
    [S.hi, S.lo].forEach(v => { g += `<line x1="${pl}" x2="${W - pr}" y1="${f2(Y(v))}" y2="${f2(Y(v))}" stroke="rgba(156,195,255,.55)" stroke-width="1" filter="url(#${id}b)"/>`; });
    for (let i = 0; i < 4; i++) { const v = y0 + (y1 - y0) * (i + .5) / 4; g += `<text x="${W - pr + 6}" y="${f2(Y(v) + 3.5)}" fill="#6F83A0" font-size="10" font-family="Geist, system-ui, sans-serif">${FM(k, v)}</text>`; }
    const xt = mob ? 3 : 5; for (let i = 0; i < xt; i++) { const t = t0 + (t1 - t0) * (i + .5) / xt; g += `<text x="${f2(X(t))}" y="${HH - 6}" fill="#6F83A0" font-size="10" text-anchor="middle" font-family="Geist, system-ui, sans-serif">${mesTick(t)}</text>`; }
    // huecos (días sin número): una marca ámbar sobre el eje, para que se vea que ahí no se dibujó nada
    hu.gap.forEach((gp, i) => { if (gp) g += `<rect data-hueco x="${f2(X(tt[i - 1]))}" y="${HH - pb - 3}" width="${f2(Math.max(2, X(tt[i]) - X(tt[i - 1])))}" height="3" rx="1.5" fill="#F5A623" fill-opacity=".7"/>`; });
    // promedio: raya punteada con su rótulo y una rayita firme en el borde derecho
    const ym = Y(S.mean);
    g += `<line data-promedio x1="${pl}" x2="${W - pr}" y1="${f2(ym)}" y2="${f2(ym)}" stroke="#fff" stroke-opacity=".7" stroke-dasharray="2 4"/><line x1="${W - pr - 9}" x2="${W - pr}" y1="${f2(ym)}" y2="${f2(ym)}" stroke="#fff" stroke-width="2.4" stroke-linecap="round" filter="url(#${id}b)"/><text data-promedio x="${pl + 4}" y="${f2(ym - 5)}" fill="#EDF4FF" font-size="10" font-family="Geist, system-ui, sans-serif">promedio ${FM(k, S.mean)}</text>`;
    // línea: un tramo por zona (arriba / dentro / debajo de lo habitual), cada uno con su color y su brillo
    [[hiC, 'h'], ['#9CC3FF', 'm'], [loC, 'l']].forEach(([c, z]) => { g += `<path d="${d}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round" clip-path="url(#${id}${z})" filter="url(#${id}f)" pathLength="1" class="rda-draw"/>`; });
    if (!RM) {
      g += `<path d="${d}" fill="none" stroke="#E6FDFF" stroke-width="2.4" stroke-linecap="round" pathLength="1" class="rda-pulse-run"/>`;
      g += `<circle r="3.6" fill="#fff" filter="url(#${id}f)"><animateMotion dur="1.5s" fill="freeze" calcMode="spline" keyTimes="0;1" keyPoints="0;1" keySplines=".3 .7 .2 1" path="${d}"/></circle>`;
    }
    // mínimo y máximo: punto blanco que late y su rótulo (con el mes)
    const ex = (i, tx, top, tag) => { if (i < 0) return ''; const x = X(tt[i]), y = Y(q[i][1]); return `<circle class="rda-buy" cx="${f2(x)}" cy="${f2(y)}" r="5" fill="none" stroke="#fff"/><circle cx="${f2(x)}" cy="${f2(y)}" r="3.5" fill="#fff" style="filter:drop-shadow(0 0 5px #fff)"/><text data-ext="${tag}" x="${f2(H.clamp(x, 72, W - pr - 72))}" y="${f2(top ? y - 10 : y + 17)}" fill="#EDF4FF" font-size="10" font-weight="700" text-anchor="middle" font-family="Geist, system-ui, sans-serif" style="paint-order:stroke;stroke:#03070D;stroke-width:3px">${tx}</text>`; };
    g += ex(imax, 'Máximo ' + FM(k, S.max) + ' · ' + mesAnioIso(S.fmax), true, 'max') + ex(imin, 'Mínimo ' + FM(k, S.min) + ' · ' + mesAnioIso(S.fmin), false, 'min');
    // hoy: punto que late y píldora con el número, dentro del gráfico
    if (hay) {
      const lx = X(t1), ly = Y(M.now), pw = 56, py = ly - 24 < 2 ? ly + 8 : ly - 24;
      g += `<circle class="rda-buy" cx="${f2(lx)}" cy="${f2(ly)}" r="6" fill="none" stroke="#fff"/><circle cx="${f2(lx)}" cy="${f2(ly)}" r="4" fill="#fff"/><g data-pildora transform="translate(${f2(lx - pw - 8)},${f2(py)})"><rect width="${pw}" height="18" rx="5" fill="#9CF3FF" style="filter:drop-shadow(0 0 8px #22D3EE)"/><text x="${pw / 2}" y="12.5" text-anchor="middle" fill="#04121C" font-size="10" font-weight="800" font-family="Geist, system-ui, sans-serif">${FM(k, M.now)}</text></g>`;
    }
    g += `<g class="rda-hov" style="display:none"><rect class="rda-trl" y="${pt}" width="60" height="${HH - pt - pb}" fill="url(#${id}t)"/><line y1="${pt}" y2="${HH - pb}" stroke="rgba(255,255,255,.55)" stroke-dasharray="3 3"/><circle r="5" fill="#020508" stroke="#fff" stroke-width="2"/></g><rect class="rda-hit" x="${pl}" y="0" width="${PW}" height="${HH}" fill="transparent"/>`;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${HH}" font-family="Geist, system-ui, sans-serif" role="img" aria-label="${H.esc(lab)} en el tiempo: línea por zona, banda habitual y promedio">${g}</svg><div class="rda-tip" role="status"></div>`;
    const sv = host.querySelector('svg'), hv = sv.querySelector('.rda-hov'), tip = host.querySelector('.rda-tip'), hit = sv.querySelector('.rda-hit');
    const cerca = t => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (tt[m] < t) a = m; else b = m; } return Math.abs(tt[a] - t) <= Math.abs(tt[b] - t) ? a : b; };
    const ocultar = () => { hv.style.display = 'none'; tip.style.display = 'none'; };
    const mover = ev => {
      const r = sv.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width, i = cerca(t0 + (x - pl) / PW * (t1 - t0)), v = q[i][1], px = X(tt[i]), py = Y(v), pq = o.precioEn(q[i][0]);
      hv.style.display = ''; hv.querySelector('line').setAttribute('x1', px); hv.querySelector('line').setAttribute('x2', px);
      hv.querySelector('circle').setAttribute('cx', px); hv.querySelector('circle').setAttribute('cy', py); hv.querySelector('.rda-trl').setAttribute('x', px - 60);
      const zz = V.zona(M, S, v).texto || '';
      tip.innerHTML = `<small>${fecha(q[i][0])} · ${H.esc(lab)}</small><b>${FM(k, v)}</b>${pq != null ? `<small>Precio ${H.U(pq)}</small>` : ''}${zz ? `<small>${zz}</small>` : ''}`;
      tip.style.display = 'block'; const tw = tip.offsetWidth;
      tip.style.left = H.clamp(px * r.width / W - tw / 2, 0, Math.max(0, r.width - tw)) + 'px'; tip.style.top = Math.max(0, py * r.height / HH - tip.offsetHeight - 14) + 'px';
    };
    hit.addEventListener('pointermove', mover);
    hit.addEventListener('pointerdown', ev => { mover(ev); if (ev.pointerType !== 'mouse') _tipH = { host, hide: ocultar }; });
    hit.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') ocultar(); });   // con el dedo el cartel queda hasta tocar afuera
  }

  // ── Valuación D (V6): elegir tu valor justo ──
  // Tres tarjetas (Pesimista / Base / Optimista) con el precio implícito de la ventana y el múltiplo que se están mirando (RadarValuacion.precioImplicito: nada
  // se calcula acá). Tocar una guarda la REGLA (múltiplo, ventana, tramo) con RadarEstado.setRegla (nunca se escribe en S directo) y refresca cabecera y barra fija
  // sin recargar. Maqueta: index-a-v3.html histRender 1866-1916 (.ip) y vjHTML 1460-1469. Luz y movimiento: holo-anillos.js (halo que respira, bloques LED que se
  // encienden de a uno) — la elegida late, entra con un destello y su precio cuenta hasta el valor; con prefers-reduced-motion todo queda quieto (lo apaga radar-a.css).
  const ESC = { bajo: 'Pesimista', prom: 'Base', alto: 'Optimista' };
  const NIVEL = { bajo: ['Parte baja del rango', 'var(--ok)'], prom: ['Promedio', 'var(--warn)'], alto: ['Parte alta del rango', 'var(--danger)'] };
  const punto = s => (/[.!?]$/.test(s) ? s : s + '.');
  const reglaRot = r => (V.NOMBRE[r.mult] || r.mult) + ' · promedio ' + (V.VENTANA_ROTULO[r.ventana] || r.ventana) + ' · escenario ' + (ESC[r.tramo] || r.tramo);
  const tramoElegido = (T, k, rk) => { const r = E.regla(T); return r && r.mult === k && r.ventana === rk ? r.tramo : null; };
  const emTxt = (l, sel) => (sel === l ? 'Es tu valor justo · escenario ' + ESC[l] : 'Usar como mi valor justo (' + ESC[l] + ')');
  function ipEstadoTxt(T, k, rk) {
    const r = E.regla(T);
    if (!r) return 'Todavía no elegiste tu valor justo. Al tocar una tarjeta se guarda la regla (múltiplo, período y escenario), no un número fijo.';
    if (r.mult === k && r.ventana === rk) return `Tu valor justo: ${reglaRot(r)}${r.desde ? ' · desde ' + fecha(r.desde) : ''}. Se recalcula solo cuando cambia la ganancia.`;
    return `Tu valor justo actual: ${reglaRot(r)}${r.desde ? ' · desde ' + fecha(r.desde) : ''}. Tocar una tarjeta de acá lo reemplaza.`;
  }
  // Por qué no se puede llevar el múltiplo a un precio (null = sí se puede).
  function ipMotivo(k, M, S, o) {
    if (k === 'peg') return 'El PEG no se puede llevar a un precio: no tiene historia propia para fijar un valor justo.';
    if (!M) return 'Sin datos.';
    if (M.na) return punto(enPalabras(M.na, M));
    if (!S || S.vacio) return M.pend ? `Todavía no hay historia de la fuente (${M.pend}).` : `Todavía no alcanza el historial para fijar un rango${S && S.motivo ? ': ' + S.motivo.replace(/^Hay /, 'hay ') : ''}.`;
    if (!esNum(M.now)) return punto(enPalabras(M.nowMotivo || 'sin dato', M));
    if (!esNum(o.precio)) return 'Todavía no llegó el precio.';
    if ((k === 'ev' || k === 'evs') && !(esNum(o.acc) && esNum(o.deudaNeta))) return 'Falta la cantidad de acciones o la deuda neta para llevarlo a precio.';
    return null;
  }
  function ipInner(o, k, rk, S, M) {
    const T = o.T, r = E.regla(T), sel = tramoElegido(T, k, rk), mot = ipMotivo(k, M, S, o);
    const px = mot ? null : { bajo: S.lo, prom: S.mean, alto: S.hi };
    const ip = px ? Object.keys(px).reduce((a, l) => { a[l] = V.precioImplicito(M, px[l], { precio: o.precio, acc: o.acc, deudaNeta: o.deudaNeta }); return a; }, {}) : null;
    const todas = ip && ['bajo', 'prom', 'alto'].every(l => esNum(ip[l]));
    const motivo = mot || (todas ? null : 'Con este múltiplo el precio implícito no sale positivo: no se puede fijar un valor justo.');
    let cards;
    if (!motivo) {
      cards = `<div class="rda-ip" role="group" aria-label="Elegir tu valor justo">${['bajo', 'prom', 'alto'].map(l => {
        const gg = (ip[l] / o.precio - 1) * 100, lit = Math.max(1, Math.min(20, Math.round(Math.abs(gg) / 40 * 20))), mc = gg >= 0 ? 'var(--ok)' : 'var(--danger)';
        const led = Array.from({ length: 20 }, (_, i) => `<i class="${i < lit - 1 ? 'rda-on' : i === lit - 1 ? 'rda-pk' : ''}" style="--i:${i}"></i>`).join('');
        return `<button type="button" data-lvl="${l}" class="${sel === l ? 'rda-on' : ''}" style="--a:${NIVEL[l][1]}" aria-pressed="${sel === l}"><small>${NIVEL[l][0]} · ${FM(k, px[l])}</small><b>${H.U(ip[l])}</b>` +
          `<span>${H.esc(T)} estaría ahí: <span class="${cls(gg)}">${H.P(gg)}</span> vs hoy</span><span class="rda-mm" style="--n:20;--mc:${mc}" aria-hidden="true">${led}</span><em>${emTxt(l, sel)}<i></i></em></button>`;
      }).join('')}</div>`;
    } else {
      cards = `<div class="rda-ip rda-ip-off" data-ip-off role="group" aria-label="Tu valor justo no se puede elegir con este múltiplo">${['bajo', 'prom', 'alto'].map(l =>
        `<div class="rda-ipc" style="--a:${NIVEL[l][1]}"><small>${NIVEL[l][0]}</small><b>—</b><span>sin precio implícito</span><em>${ESC[l]}</em></div>`).join('')}</div>` +
        `<p class="rda-nt" data-ip-motivo>${H.esc(motivo)} Por eso no se puede elegir tu valor justo acá.</p>`;
    }
    return cards + `<div class="rda-ipx"><span class="rda-nt" data-ip-estado>${H.esc(ipEstadoTxt(T, k, rk))}</span><button type="button" class="rda-btn" data-ip-quitar${r ? '' : ' hidden'}>Quitar mi valor justo</button></div>`;
  }
  // Marca la elegida en el lugar (sin volver a pintar): las clases cambian y el CSS hace la transición.
  function ipMarcar(wrap, o, k, rk, nuevo) {
    const sel = tramoElegido(o.T, k, rk);
    wrap.querySelectorAll('button[data-lvl]').forEach(b => {
      const l = b.dataset.lvl, on = sel === l, antes = b.classList.contains('rda-on');
      b.classList.toggle('rda-on', on); b.setAttribute('aria-pressed', on);
      b.querySelector('em').firstChild.nodeValue = emTxt(l, sel);
      if (on && !antes && nuevo) { b.classList.add('rda-pick'); setTimeout(() => b.classList.remove('rda-pick'), 1000); }
    });
    const est = wrap.querySelector('[data-ip-estado]'); if (est) est.textContent = ipEstadoTxt(o.T, k, rk);
    const q = wrap.querySelector('[data-ip-quitar]'); if (q) q.hidden = !E.regla(o.T);
  }
  let _ipAlDia = null;   // pone al día las tarjetas dibujadas cuando la regla cambia en el otro equipo
  function ipMontar(body, o, k, rk) {
    const wrap = body.querySelector('[data-ip]'); if (!wrap) return;
    let visto = JSON.stringify(E.regla(o.T));   // la regla que muestran las tarjetas
    const marcar = nuevo => { ipMarcar(wrap, o, k, rk, nuevo); visto = JSON.stringify(E.regla(o.T)); };
    const cambiada = () => JSON.stringify(E.regla(o.T)) !== visto;
    const alDia = aviso => { marcar(false); o.refrescar(); H.toast(aviso); };
    _ipAlDia = () => { if (wrap.isConnected && cambiada()) marcar(false); };
    wrap.querySelectorAll('button[data-lvl]').forEach(b => b.addEventListener('click', () => {
      const l = b.dataset.lvl, mostraba = b.classList.contains('rda-on'), es = tramoElegido(o.T, k, rk) === l;
      // Ya elegida (acá a la vista o en S): no se vuelve a escribir (conserva la fecha) ni revive lo quitado allá. radar-valor-justo-hace-lo-que-muestra
      if (mostraba || es) { if (mostraba !== es) alDia('Tu valor justo cambió en el otro equipo'); return; }
      try { E.setRegla(o.T, { mult: k, ventana: rk, tramo: l }); } catch (_) { H.toast('No se pudo guardar tu valor justo'); return; }
      marcar(true); o.refrescar();
      H.toast('Tu valor justo: ' + reglaRot(E.regla(o.T)));
    }));
    const q = wrap.querySelector('[data-ip-quitar]');
    if (q) q.addEventListener('click', () => {
      if (cambiada()) { alDia('Tu valor justo cambió en el otro equipo: revisalo antes de quitarlo'); return; }
      E.borrarRegla(o.T); marcar(false); o.refrescar();
      H.toast('Quitaste tu valor justo de ' + o.nombre);
    });
  }
  // Cabecera y barra fija con la regla de ahora: se reemplaza solo el bloque del valor justo y la etiqueta (los botones «Seguir» conservan sus oyentes).
  function refrescarValor(box, ctx) {
    const ficha = box.closest('[data-pane]') && box.closest('[data-pane]').parentElement; if (!ficha) return;
    const m2 = modelo({ emp: ctx.emp, datos: ctx.datos, hoy: ctx.hoy, pesoCartera: null, siguiendo: false });
    if (ctx.modelo) ctx.modelo.vj = m2.vj;
    const vj = ficha.querySelector('.rda-fh .rda-vj');
    if (vj) {
      const t = document.createElement('template'); t.innerHTML = vjHTML(m2).trim();
      const nuevo = t.content.firstElementChild; if (!m2.vj.sin) nuevo.classList.add('rda-vj-new');
      vj.replaceWith(nuevo); H.fxBind(ficha.querySelector('.rda-fh'));
    }
    const fhs = ficha.querySelector('.rda-fhs');
    if (fhs) {
      const t = document.createElement('template'); t.innerHTML = barraHTML(m2);
      const cur = fhs.querySelector(':scope > .rda-tag'), nuevo = t.content.querySelector('.rda-fhs > .rda-tag');
      if (cur && nuevo) cur.replaceWith(nuevo); else if (cur) cur.remove(); else if (nuevo) fhs.querySelector(':scope > span[style*="margin-left:auto"]').before(nuevo);
    }
  }

  function histBody(body, o) {
    const { M, k, hoy, nombre } = o, lab = V.NOMBRE[k], rks = ventanasH(M, hoy), off = rk => (rks.find(x => x[0] === rk) || [])[2];
    const cab = (tit, der) => `<div class="rda-pt"><span>Su historia · <em>${tit}</em></span>${der || ''}</div>`;
    const sinGraf = (txt, S0) => { body.innerHTML = cab(`el ${H.esc(lab)} de ${H.esc(nombre)}`) + txt + `<div data-ip>${ipInner(o, k, _vh, S0 || null, M)}</div>`; ipMontar(body, o, k, _vh); H.fxBind(body); };
    if (M.pend) { sinGraf(`<p class="rda-nt">${H.PEND} <span>${H.esc(M.pend)}</span></p><p class="rda-nt">Sin historia no hay gráfico: no se dibuja nada inventado. Cuando la fuente la tenga, aparece sola acá.</p>`); return; }
    if (M.na) { sinGraf(`<p class="rda-nt">${H.esc(enPalabras(M.na, M))}. Por eso no hay historia para dibujar.</p>`); return; }
    const Sm = V.stats(M, 'max', hoy);
    if (Sm.vacio) { sinGraf(`<p class="rda-nt">Todavía no alcanza para dibujar su historia: ${H.esc(Sm.motivo.replace(/^Hay /, 'hay '))}.</p>`, Sm); return; }
    const rk = off(_vh) ? 'max' : _vh, S = V.stats(M, rk, hoy), z = V.zona(M, S, M.now), hay = esNum(M.now);
    const bajo = S.below != null && S.below >= 50, pc = S.below == null ? null : H.nf(bajo ? S.below : 100 - S.below, 0);
    const hl = hay && pc != null ? `El ${H.esc(lab)} de hoy es <em class="${z.clave ? 'rda-' + z.clave : ''}">${bajo ? 'más bajo' : 'más alto'} que en el ${pc}% de los ${S.unidad}</em> de ${periodo(rk)}.`
      : `Hoy el ${H.esc(lab)} no tiene número (${H.esc(enPalabras(M.nowMotivo, M).toLowerCase())}); esto es lo que mostró en ${periodo(rk)}.`;
    const hu = huecosH(M, S.puntos, o.pos);
    const vsProm = hay ? `<b class="${cls(M.inv ? M.now - S.mean : S.mean - M.now)}">${H.P((M.now / S.mean - 1) * 100)}</b>` : '<b>—</b>';
    const nsTxt = M.ns > 0 ? `<p class="rda-nt" data-ns>En todo el historial hay ${H.nf(M.ns, 0)} días en los que el ${H.esc(lab)} no se puede calcular con sentido (por ejemplo, porque no había ${H.esc(M.base || 'ganancia')} positiva): se marcan «no significativo» y no se dibujan. La línea queda cortada, con un hueco, y no se inventa ningún valor en el medio${hu.dias ? ` (${H.nf(hu.dias, 0)} caen en esta ventana)` : ''}.</p>` : '';
    const rango = `${fecha(S.puntos[0][0])} a ${fecha(S.puntos[S.n - 1][0])}`;
    const pie = k === 'pef' ? H.srcl('estimaciones de analistas de la fuente semanal, una foto por trimestre', rango) : H.srcl('precio de cierre de cada día + resultados de cada trimestre, desde que se presentó', rango);
    body.innerHTML = cab(`el ${H.esc(lab)} en ${V.VENTANA_ROTULO[rk]}`, `<span class="rda-row"><span data-hrk>${H.sw(rks, rk, 1)}</span><button type="button" class="rda-btn" data-hexp>Exportar SVG</button></span>`) +
      `<h4 class="rda-hl">${hl}</h4>` +
      `<p class="rda-nt" style="margin:0">Lo habitual está entre ${FM(k, S.lo)} y ${FM(k, S.hi)} (el promedio, más y menos un desvío, medido en proporción).</p>` +
      `<div class="rda-s3"><div><small>Frente a su promedio</small>${vsProm}<i>promedio ${FM(k, S.mean)}</i></div><div><small>Mínimo y máximo del período</small><b>${FM(k, S.min)} a ${FM(k, S.max)}</b><i>${fecha(S.fmin)} · ${fecha(S.fmax)}</i></div><div><small>Observaciones</small><b>${H.nf(S.n, 0)}</b><i>${S.unidad} con dato</i></div></div>` +
      `<div class="rda-mt" data-hch></div>` +
      `<div class="rda-lgd"><span><i class="rda-b" style="--l:rgba(${M.inv ? '16,224,124' : '255,59,48'},.55)"></i>${M.inv ? 'Sobre lo habitual (barato)' : 'Sobre lo habitual (caro)'}</span><span><i class="rda-b" style="--l:rgba(94,168,255,.45)"></i>Rango habitual</span><span><i class="rda-b" style="--l:rgba(${M.inv ? '255,59,48' : '16,224,124'},.55)"></i>${M.inv ? 'Bajo lo habitual (caro)' : 'Bajo lo habitual (barato)'}</span><span><i style="--l:#fff"></i>Promedio</span><span style="color:var(--tt)">${M.frecuencia === 'trimestral' ? 'Cada punto es una foto trimestral.' : 'Cada punto es el cierre del día.'}</span></div>` +
      `<div data-ip>${ipInner(o, k, rk, S, M)}</div>` +
      nsTxt +
      `<details class="rda-ac"><summary>Cómo se calcula</summary><div>Para cada día de ${periodo(rk)} (${H.nf(S.n, 0)} ${S.unidad}) tomamos el ${H.esc(lab)} con el precio de cierre de cada día y con los últimos resultados que ya estaban publicados ese día, sin mirar el futuro. Con esos valores sacamos el <b>promedio</b> y el <b>rango habitual</b>: el promedio, más y menos un desvío. Lo medimos en proporción (pasar de 20x a 25x pesa lo mismo que bajar de 25x a 20x), así un pico aislado no deforma la banda. La línea cambia de color según dónde esté: arriba, dentro o debajo de lo habitual. Los días en que el múltiplo no tiene sentido no se dibujan: queda un hueco.</div></details>` + pie;
    H.swInit(body.querySelector('[data-hrk] .rda-sw'), kk => { _vh = kk; histBody(body, o); H.fxBind(body); });
    histChart(body.querySelector('[data-hch]'), M, k, S, { hu, precioEn: o.precioEn });
    ipMontar(body, o, k, rk);
    body.querySelector('[data-hexp]').onclick = () => {
      const svg = body.querySelector('[data-hch] svg').cloneNode(true), fondo = svg.querySelector('[data-fondo]'), hov = svg.querySelector('.rda-hov');
      if (fondo) fondo.setAttribute('fill', '#03070D');
      if (hov) hov.remove();
      H.dlSVG(svg, 'historia-' + k + '-' + o.T);
    };
  }

  // ── Valuación C (V5): contra su sector, contra su competencia directa y rendimiento para el accionista ──
  // Nada se calcula acá: la comparación sale de RadarValuacion (contraSector, contraRivales, rendimiento), que ya resuelve qué valor de la empresa se compara
  // (Yahoo contra Yahoo en P/E adelantado y PEG) y devuelve `fuente`: cada panel la muestra en su pie. Maqueta: index-a-v3.html secRender/rivRender/yldRender 1917-1944,
  // CSS 661-703. Referencia de luz y movimiento: tenencias-graficos.js (barras LED que crecen, tooltip) y holo-anillos.js (halo, esquinas que titilan, bloques de luz):
  // los cuartiles del sector se iluminan, los rivales entran como puntos uno detrás de otro, las barras crecen y los medidores LED se encienden de a uno.
  const SHORT = { pe: 'P/E', pef: 'P/E adel.', peg: 'PEG', ps: 'P/S', pebit: 'P/EBIT', pocf: 'P/OCF', pf: 'P/FCF', ev: 'EV/EBITDA', evs: 'EV/Ventas', ey: 'Rend. ganancias', fy: 'Rend. caja libre' };
  const RCOL = ['#3D6FE8', '#CC8418', '#12B0C6'];   // un color por rival (MQ 1316)
  const FUENTE_TXT = { 'cálculo diario': 'cálculo diario con el precio de cierre', diaria: 'cálculo diario con el precio de cierre', yahoo: 'Yahoo Finance', 'stock analysis': 'Stock Analysis', indicado: 'dato indicado' };
  const fuenteTxt = f => FUENTE_TXT[f] || f;
  // El motivo de un dato que falta, en palabras de todos los días (los escribe radar-valuacion.js en lenguaje de código).
  function motivoTxt(m) {
    m = String(m || '');
    if (/banco/.test(m)) return 'no aplica a bancos';
    if (m === 'n/s') return 'no significativo: no hay ganancia positiva para dividir';
    if (!m || m === 'sin dato' || m === 'sin dato comparable') return 'sin dato';
    return m;
  }
  const filaCorto = m => (/banco/.test(m || '') ? 'no aplica' : m === 'n/s' ? 'n/s' : 'sin dato');
  const barraPend = (tit, cuerpo, ghost) => `<div class="rda-pt"><span>${tit}</span><span class="rda-tag" style="--a:var(--tt)">sigue al múltiplo elegido</span></div>${cuerpo}${ghost ? '<div class="rda-ruler rda-ghost" aria-hidden="true"><div class="rda-tr"></div><i class="rda-gm" style="left:22%;--i:0"></i><i class="rda-gm" style="left:50%;--i:1"></i><i class="rda-gm" style="left:78%;--i:2"></i></div>' : ''}`;
  const colRival = (e2, t) => RCOL[Math.max(0, (e2.pares || []).indexOf(t)) % RCOL.length];
  const empUnida = (emp, d) => Object.assign({}, emp, d.manual && d.manual.empresas && d.manual.empresas[emp.ticker], { mercado: d.mercado });

  // Medidor LED de 24 bloques con una raya punteada (el bono, o el 40 de la regla): lo lleno es el valor sobre el máximo de la escala.
  function ledMed(v, mx, c, marca) {
    const n = 24, lit = Math.max(1, Math.round(H.clamp(v / mx, 0, 1) * n));
    let s = ''; for (let i = 0; i < n; i++) s += `<i class="${i < lit - 1 ? 'rda-on' : i === lit - 1 ? 'rda-pk' : ''}" style="--i:${i}"></i>`;
    const mk = esNum(marca) ? `<s class="rda-bn" style="left:${H.f2(H.clamp(marca / mx, 0, 1) * 100)}%"></s>` : '';
    return `<span class="rda-mmw"><span class="rda-mm" style="--n:${n};--mc:${c}">${s}</span>${mk}</span>`;
  }

  // Estado de «Contra su sector»: 'lista' (sin sector, sin aprobar o sin calcular), 'noaplica', 'pend' (menos de 5 con dato o sin múltiplo en el sector) o 'ok'.
  function secEstado(k, M, e2, d, hoy) {
    const id = e2.sector, man = d.manual || {}, ms = id && man.sectores && man.sectores[id], sm = d.sector, nombre = (ms && ms.nombre) || '';
    if (!id) return { est: 'lista', nombre, causa: 'Esta empresa todavía no tiene un sector asignado.' };
    if (!ms) return { est: 'lista', nombre, causa: 'El sector asignado todavía no tiene su lista de empresas.' };
    if (!ms.aprobado) return { est: 'lista', nombre, causa: `La lista de comparables de «${nombre}» todavía no está aprobada.` };
    const sec = sm && sm.sectores && sm.sectores[id];
    if (!sec) return { est: 'lista', nombre, causa: `Todavía no se calculó la mediana de «${nombre}».` };
    const r = V.contraSector(sm, e2, M, hoy);
    if (!r.pendiente) return { est: 'ok', r, sec, ms, nombre: sec.nombre || nombre };
    return { est: r.noAplica ? 'noaplica' : 'pend', motivo: r.motivo, s: sec.mult && sec.mult[k], sec, ms, nombre: sec.nombre || nombre };
  }

  function secHTML(k, M, E, filas, e2) {
    const lab = V.NOMBRE[k], y = !!M.inv, esc = H.esc, tit = `Contra su sector${E.nombre ? ` · <em>${esc(E.nombre)}</em>` : ''}`;
    const ayuda = n => H.info(`Mediana de ${n} empresas comparables del sector. La franja marca la mitad del medio del sector (del cuartil 1 al 3).`);
    if (E.est === 'lista') return barraPend(tit, `<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Falta la lista de comparables del sector.</b></p><p class="rda-nt">${esc(E.causa)} Cuando esté, la comparación con la mediana aparece sola acá.</p>`, true);
    if (E.est === 'noaplica') return barraPend(tit, `<p class="rda-nt" data-noaplica><b>No aplica.</b> ${esc(cap1(motivoTxt(E.motivo)))}: ${esc(lab)} no se compara con el sector en este caso.</p>`, true);
    if (E.est === 'pend') {
      const s = E.s, sinHecho = !s || !esNum(s.n) || /sin dato comparable/.test(E.motivo || '');
      const txt = sinHecho ? `El sector todavía no calcula ${esc(lab)}.` : `Sin mediana todavía: hay ${H.nf(s.n, 0)} con dato; hacen falta 5.`;
      return barraPend(tit, `<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>${txt}</b></p><p class="rda-nt">No se muestra una mediana armada con tan pocas empresas: cuando haya 5 con dato, aparece sola.</p>`, true);
    }
    const r = E.r, sm = E.sec, hay = esNum(r.vsMed);
    const rivs = filas.filter(f => !f.yo && f.v != null);
    const vals = [r.min, r.max, r.p25, r.p75, r.med, r.now, r.prom5].filter(esNum);
    const mn = Math.min(...vals) * .95, mx = Math.max(...vals) * 1.04, p = v => H.clamp((v - mn) / ((mx - mn) || 1) * 100, 0, 100);
    const pos = v => { const x = p(v); return x < 12 ? ' rda-el' : x > 88 ? ' rda-er' : ''; };
    const tks = []; for (let i = 0; i <= 4; i++) tks.push(mn + (mx - mn) * i / 4);
    const hl = !hay ? `Hoy el ${esc(lab)} no tiene número (${esc(motivoTxt(r.vsMedMotivo))}); la mediana del sector es <em>${FM(k, r.med)}</em>.`
      : Math.abs(r.vsMed) < 1 ? `${y ? 'Rinde' : 'Cotiza'} <em class="rda-w">casi igual</em> que la mediana del sector (${FM(k, r.med)})${esNum(r.vsProm5) ? ` y ${H.P(r.vsProm5)} contra su propio promedio de 5 años` : ''}.`
        : `${y ? 'Rinde' : 'Cotiza'} <em class="${r.barato ? 'rda-g' : 'rda-r'}">${H.nf(Math.abs(r.vsMed), 0)}% ${y ? (r.vsMed > 0 ? 'más' : 'menos') : (r.vsMed > 0 ? 'más caro' : 'más barato')}</em> que la mediana del sector (${FM(k, r.med)})${esNum(r.vsProm5) ? ` y ${H.P(r.vsProm5)} contra su propio promedio de 5 años` : ''}.`;
    const regla = `<div class="rda-ruler" role="img" aria-label="Regla del sector: mediana ${FM(k, r.med)}, mitad central de ${FM(k, r.p25)} a ${FM(k, r.p75)}${hay ? `, hoy ${FM(k, r.now)}` : ''}"><div class="rda-tr"></div><div class="rda-iq" style="left:${H.f2(p(r.p25))}%;width:${H.f2(p(r.p75) - p(r.p25))}%"></div>` +
      tks.map(v => `<span class="rda-tk" style="left:${H.f2(p(v))}%"><span>${FM(k, v)}</span></span>`).join('') +
      rivs.map((f, i) => `<span class="rda-rd" title="${esc(f.t)} ${FM(k, f.v)}" style="left:${H.f2(p(f.v))}%;--l:${colRival(e2, f.t)};--i:${i}"></span>`).join('') +
      `<div class="rda-mk rda-lo${pos(r.med)}" style="left:${H.f2(p(r.med))}%;--l:#E2E8F0"><i></i><span>Mediana ${FM(k, r.med)}</span></div>` +
      (esNum(r.prom5) ? `<div class="rda-mk rda-lo${pos(r.prom5)}" style="left:${H.f2(p(r.prom5))}%;--l:#7DB8FF"><i style="opacity:.7"></i><span style="bottom:-60px">SU PROM. 5A ${FM(k, r.prom5)}</span></div>` : '') +
      (hay ? `<div class="rda-mk rda-me${pos(r.now)}" style="left:${H.f2(p(r.now))}%;--l:#9CF3FF"><i></i><span>Hoy ${FM(k, r.now)}</span></div>` : '') + '</div>';
    const ver = esNum(r.puesto) ? `${r.puesto} de ${r.de}` : '—';
    const dato = (t, b, c, pie) => `<div><small>${t}</small><b${c ? ` class="${c}"` : ''}>${b}</b><i>${pie}</i></div>`;
    const s3 = `<div class="rda-s3" style="margin-top:44px">` +
      dato('Vs mediana del sector', hay ? H.P(r.vsMed) : '—', hay && Math.abs(r.vsMed) >= 1 ? (r.barato ? 'rda-up' : 'rda-dn') : '', hay ? `mediana ${FM(k, r.med)}` : esc(motivoTxt(r.vsMedMotivo))) +
      dato('Vs su promedio 5 años', esNum(r.vsProm5) ? H.P(r.vsProm5) : '—', '', esNum(r.vsProm5) ? `promedio ${FM(k, r.prom5)}` : esc(motivoTxt(r.vsProm5Motivo))) +
      dato('Puesto en el sector', ver, '', y ? '1 = el que más rinde' : '1 = el más barato') + '</div>';
    const leyenda = `<div class="rda-lgd"><span><i class="rda-b" style="--l:rgba(94,168,255,.5)"></i>Mitad central del sector: cuartil 1 ${FM(k, r.p25)} · cuartil 3 ${FM(k, r.p75)}</span>${rivs.map((f, i) => `<span><i class="rda-d" style="--l:${colRival(e2, f.t)}"></i>${esc(f.t)} ${FM(k, f.v)}</span>`).join('')}</div>`;
    const caidos = Object.keys(sm.miembros || {}).filter(t => sm.miembros[t] && sm.miembros[t].stale_since).map(t => `${esc(t)} (último dato al ${fechaCorta(sm.miembros[t].stale_since)})`);
    const notas = `<p class="rda-nt" data-miembros>Hay ${H.nf(r.n, 0)} empresas con dato de ${H.nf(sm.n, 0)} en la lista${r.nExcluidos ? `; ${H.nf(r.nExcluidos, 0)} quedaron afuera (sin ganancia positiva o sin dato)` : ''}.</p>` +
      (caidos.length ? `<p class="rda-nt" data-stale>Sin actualizar: ${caidos.join(', ')}. Siguen en la mediana con su último dato.</p>` : '');
    const f = r.fuente || {}, partes = [`la empresa: ${fuenteTxt(f.vsMed)}`];
    if (f.vsProm5 && f.vsProm5 !== f.vsMed) partes.push(`su promedio de 5 años: ${fuenteTxt(f.vsProm5)}`);
    return `<div class="rda-pt"><span>${tit}</span>${ayuda(r.n)}</div><h4 class="rda-hl">${hl}</h4>${regla}${s3}${leyenda}${notas}` +
      H.srcl(`Yahoo Finance · mediana de ${H.nf(r.n, 0)} empresas comparables del sector`, `${partes.join(' · ')} · lista aprobada el ${fecha(E.ms.aprobado)}`);
  }

  function rivHTML(k, M, e2, d, series, Es, filas) {
    const lab = V.NOMBRE[k], esc = H.esc, tit = `Contra su competencia directa · <em>${esc(lab)}</em>`, nombre = e2.nombre || e2.ticker;
    const encab = `<div class="rda-pt"><span>${tit}</span><span class="rda-tag" style="--a:var(--tt)">sigue al múltiplo elegido</span></div>`;
    const pares = Array.isArray(e2.pares) ? e2.pares : [];
    if (!pares.length) return encab + `<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Falta la lista de competidores directos de ${esc(nombre)}.</b></p><p class="rda-nt">Cuando se cargue, la comparación aparece sola acá.</p>`;
    if (!d.pares || !d.pares.empresas) return encab + `<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Todavía no llegaron los datos de mercado de los competidores.</b></p><p class="rda-nt">Sin ellos no se puede comparar: no se muestra nada inventado.</p>`;
    const conDato = filas.filter(f => f.v != null);
    const mx = Math.max(...conDato.map(f => f.v), (Es.est === 'ok' && Es.r.med) || 0) * 1.08 || 1, med = Es.est === 'ok' ? Es.r.med : null;
    const col = f => (f.yo ? '#EAF6FF' : colRival(e2, f.t));
    const mas = conDato[0], y = !!M.inv;
    const yo = filas.find(f => f.yo);
    const hl = !mas ? `Ninguno de los competidores tiene número de ${esc(lab)} hoy.`
      : mas.yo ? `<em class="rda-g">${esc(nombre)} es la ${y ? 'que más rinde' : 'más barata'}</em> de sus rivales directos por ${esc(SHORT[k])}.`
        : `${y ? 'La que más rinde' : 'La más barata'} es <em>${esc(mas.nombre)}</em> (${FM(k, mas.v)}); ${esc(nombre)} ${yo && yo.v != null ? `está en ${FM(k, yo.v)}` : `no tiene número hoy (${esc(motivoTxt(yo && yo.motivo))})`}.`;
    const barras = `<div class="rda-rvl" data-rivales>${filas.map((f, i) => `<div data-t="${esc(f.t)}"><span class="${f.yo ? 'rda-me' : ''}">${esc(f.t)}${f.stale_since ? '*' : ''}</span><i>${f.v != null ? `<u style="width:${H.f2(f.v / mx * 100)}%;--l:${col(f)};animation-delay:${.2 + i * .09}s"></u>` : ''}${med ? `<s style="left:${H.f2(med / mx * 100)}%"></s>` : ''}</i><b class="${f.v == null ? 'rda-na' : f.yo ? 'rda-me' : ''}">${f.v != null ? FM(k, f.v) : filaCorto(f.motivo)}</b></div>`).join('')}</div>`;
    const sin = filas.filter(f => f.v == null);
    const notaSin = sin.length ? `<p class="rda-nt" data-nota-sin>${sin.map(f => `${esc(f.t)}: ${esc(motivoTxt(f.motivo))}`).join(' · ')}.</p>` : '';
    const caidos = filas.filter(f => f.stale_since).map(f => `${esc(f.t)} (último dato al ${fechaCorta(f.stale_since)})`);
    const notaCaidos = caidos.length ? `<p class="rda-nt" data-stale>Sin actualizar: ${caidos.join(', ')}. Se usa el último dato que hay.</p>` : '';
    const leyenda = `<div class="rda-lgd">${med ? '<span><i style="--l:rgba(255,255,255,.7)"></i>Mediana del sector</span>' : ''}<span><i class="rda-b" style="--l:#EAF6FF"></i>${esc(e2.ticker)} (esta ficha)</span></div>`;
    // tabla: P/E, P/E adelantado, crecimiento de ganancias a 2 años y PEG; cada columna sale de contraRivales con su múltiplo (la empresa en P/E adelantado y PEG vale lo de Yahoo)
    const col4 = ['pe', 'pef', 'peg'].map(kk => (series[kk] ? V.contraRivales(d.pares, e2, series[kk]) : []));
    const porT = (arr, t) => arr.find(f => f.t === t) || null;
    const gro = t => { const par = t === e2.ticker ? e2.mercado && e2.mercado.eps_cagr_2a : d.pares.empresas[t] && d.pares.empresas[t].crecimiento_eps_2a; const g = par && valDe(par); return esNum(g) ? g * 100 : null; };
    const celda = (v, txt, m, c) => `<td>${v == null ? '<span class="rda-na">—</span>' : txt}${v != null && v > 0 ? `<u style="width:${H.f2(H.clamp(v / m * 40, 2, 40))}px;--l:${c}"></u>` : ''}</td>`;
    const orden = [e2.ticker].concat(filas.filter(f => !f.yo).map(f => f.t)), ft = t => ({ t, c: t === e2.ticker ? '#9CF3FF' : colRival(e2, t) });
    const mxCol = i => Math.max(1e-9, ...orden.map(t => { const f = porT(col4[i], t); return f && f.v != null ? f.v : 0; }));
    const mxG = Math.max(1e-9, ...orden.map(t => gro(t) || 0));
    const tabla = `<table class="rda-mt3"><thead><tr><th>Empresa</th><th>P/E</th><th>P/E adel.</th><th>Crec. ganancias</th><th>PEG</th></tr></thead><tbody>` +
      orden.map(t => { const { c } = ft(t), a = porT(col4[0], t), b = porT(col4[1], t), q = porT(col4[2], t), g = gro(t);
        return `<tr class="${t === e2.ticker ? 'rda-me' : ''}" data-t="${esc(t)}"><td>${esc(t)}</td>${celda(a && a.v, a && a.v != null ? FM('pe', a.v) : '', mxCol(0), c)}${celda(b && b.v, b && b.v != null ? FM('pef', b.v) : '', mxCol(1), c)}${celda(g, g != null ? H.Pn(g, 1) : '', mxG, c)}${celda(q && q.v, q && q.v != null ? H.nf(q.v, 2) : '', mxCol(2), c)}</tr>`; }).join('') + '</tbody></table>';
    const fy = yo && yo.fuente ? fuenteTxt(yo.fuente) : null;
    return encab + `<h4 class="rda-hl">${hl}</h4>${barras}${leyenda}${tabla}${notaSin}${notaCaidos}` +
      H.srcl('Yahoo Finance · competidores del mismo día; crecimiento de ganancias = consenso de analistas a 2 años', fy ? `la empresa en ${esc(lab)}: ${fy}${DE_YAHOO.includes(k) ? ' (misma fuente que los competidores)' : ''}` : '');
  }
  const DE_YAHOO = ['pef', 'peg'];

  // Regla del 40 y rendimientos: los últimos valores de 12 meses salen de RadarNumeros (si no está cargado la Regla del 40 queda sin número, con su motivo).
  function numerosR40(d, e2) {
    const RN = window.RadarNumeros, out = { crec: null, mfcf: null, mn: null };
    if (!RN || !d.historia) return out;
    for (const id of Object.keys(out)) {
      try { const s = RN.serie(d.historia, id, 'ttm', { emp: e2, kpis: d.kpis }), v = s && s.vals && s.vals[0]; out[id] = v && v.length && esNum(v[v.length - 1]) ? v[v.length - 1] : null; } catch (_) { out[id] = null; }
    }
    return out;
  }
  function yldHTML(series, e2, d, nombre) {
    const esc = H.esc, rend = V.rendimiento({ ey: series.ey, fy: series.fy, tasa10a: d.tasa10a, emp: e2, numeros: numerosR40(d, e2) }), bono = rend.bono, banco = !!e2.financiera;
    const bonoTxt = esNum(bono) ? `${H.nf(bono, 1)}% al ${fechaCorta(rend.bonoFecha)}` : '';
    const dSpread = r => (esNum(r.spread) ? `<span style="color:${r.spread > 0 ? 'var(--ok)' : 'var(--warn)'};font-weight:700">${r.spread >= 0 ? '+' : '−'}${H.nf(Math.abs(r.spread), 1)} pts</span> <span>vs bono del Tesoro a 10 años (${bonoTxt})</span>`
      : r.v == null ? `<span>${esc(motivoTxt(r.motivo))}</span>` : `<span>sin bono para comparar</span>`);
    const ey = rend.ey, fy = rend.fy, r40 = rend.regla40;
    const cEy = `<div class="rda-av" data-y="ey" style="--k:#1DB954"><small>Rendimiento de las ganancias</small><div class="rda-v rda-kx-v">${esNum(ey.v) ? H.nf(ey.v, 1) + '%' : 'Sin número'}</div><div class="rda-d">${dSpread(ey)}</div><div class="rda-p">La inversa del P/E: lo que gana por cada 100 que vale.${esNum(bono) ? ' La raya punteada marca el bono.' : ''}</div>${esNum(ey.v) ? ledMed(ey.v, 10, '#1DB954', bono) : ''}</div>`;
    const cFy = fy.v == null
      ? `<div class="rda-av" data-y="fy" style="--k:#5C7491"><small>Rendimiento de la caja libre</small><div class="rda-v">${banco ? 'No aplica' : 'Sin número'}</div><div class="rda-d"><span>${banco ? 'no aplica a bancos' : esc(motivoTxt(fy.motivo))}</span></div><div class="rda-p">${banco ? 'En bancos la caja libre no mide lo mismo: usá el rendimiento de las ganancias.' : 'Cuando haya dato, aparece solo acá.'}</div></div>`
      : `<div class="rda-av" data-y="fy" style="--k:#22D3EE"><small>Rendimiento de la caja libre</small><div class="rda-v rda-kx-v">${H.nf(fy.v, 1)}%</div><div class="rda-d">${dSpread(fy)}</div><div class="rda-p">${esNum(ey.v) ? (fy.v > ey.v ? 'Genera más caja que ganancia contable: buena señal.' : 'Genera menos caja que ganancia contable.') : 'Caja libre de 12 meses sobre el valor en bolsa.'}${esNum(bono) ? ' La raya punteada marca el bono.' : ''}</div>${ledMed(fy.v, 10, '#22D3EE', bono)}</div>`;
    let c40 = '';
    if (r40.aplica) {
      const ok = esNum(r40.valor), pt = r40.partes || {};
      c40 = `<div class="rda-av" data-y="r40" style="--k:#3BA4FF"><small>Regla del 40</small><div class="rda-v${ok ? ' rda-kx-v' : ''}">${ok ? H.nf(r40.valor, 1) : 'Sin número'}</div>` +
        `<div class="rda-d">${ok ? `<span style="color:${r40.pasa ? 'var(--ok)' : 'var(--warn)'};font-weight:700">${r40.pasa ? 'Pasa el 40' : 'No llega al 40'}</span> <span>· crecimiento ${H.Pn(pt.crecimiento, 1)} + ${pt.margenDe} ${H.Pn(pt.margen, 1)}</span>` : `<span>${esc(cap1(motivoTxt(r40.motivo)))}</span>`}</div>` +
        `<div class="rda-p">Crecimiento + margen ≥ 40 = crece sin quemar plata.</div>${ok ? ledMed(r40.valor, 60, '#3BA4FF', 40) : ''}</div>`;
    }
    const n = 2 + (c40 ? 1 : 0);
    const pie = esNum(bono) ? H.srcl('rendimientos calculados día por día + bono del Tesoro de EE.UU. a 10 años (Yahoo Finance)', `bono al ${fechaCorta(rend.bonoFecha)}${d.tasa10a && d.tasa10a.stale_since ? ` · sin actualizar desde el ${fechaCorta(d.tasa10a.stale_since)}` : ''}`)
      : H.srcl('rendimientos calculados día por día', `bono del Tesoro a 10 años: ${H.PEND} <span>todavía no llegó la tasa</span>`);
    return `<div class="rda-pt"><span>Rendimiento para el accionista · <em>cuánto te devuelve lo que pagás</em></span></div><div class="rda-av3 rda-av-${n}">${cEy}${cFy}${c40}</div>${pie}`;
  }

  function valRender(box, ctx) {
    const emp = ctx.emp, T = emp.ticker, nombre = emp.nombre || T, d = ctx.datos || {};
    const cierres = d.precio && Array.isArray(d.precio.cierres) ? d.precio.cierres.filter(p => Array.isArray(p) && esNum(p[1])) : [];
    if (!cierres.length) {
      box.innerHTML = `<div class="rda-pn rda-aviso" style="--a:var(--warn)"><div class="rda-pt"><span>Valuación · <em>¿Cuánto pagás por ${H.esc(nombre)}?</em></span></div><p class="rda-nt">Todavía no llegó la serie de precios de ${H.esc(nombre)}: sin ella no se puede calcular cuánto pagás por lo que gana.</p></div>`;
      H.fxBind(box); return;
    }
    const series = seriesDe(d, emp), hoy = cierres[cierres.length - 1][0];
    if (!series) {
      box.innerHTML = `<div class="rda-pn rda-aviso" style="--a:var(--danger)" role="alert"><div class="rda-pt"><span>Valuación</span></div><p class="rda-nt">No se pudieron calcular los múltiplos de ${H.esc(nombre)}.</p></div>`;
      H.fxBind(box); return;
    }
    if (apagado(series[_vm]) && !apagado(series.pe)) _vm = 'pe';
    else if (apagado(series[_vm])) { const k0 = V.ORDEN.find(k => !apagado(series[k])); if (k0) _vm = k0; }
    const k = _vm, M = series[k], lab = V.NOMBRE[k];
    const S5 = V.stats(M, '5A', hoy), z = V.zona(M, S5, M.now);
    const grupos = MULT_GRUPOS.map(([g, ks]) => [g, ks.map(kk => [kk, V.NOMBRE[kk], MULT_DESC[kk], apagado(series[kk])])]);
    const stats3 = VENT3.map(([rk, col]) => ({ rk, col, S: V.stats(M, rk, hoy) }));
    const corto = stats3.filter(x => !x.S.vacio && x.S.short);
    let nota = '';
    if (corto.length) {
      const S0 = corto[corto.length - 1].S, anios = (Date.parse(hoy) - Date.parse(S0.desde)) / (365.25 * 864e5), nfa = H.nf(anios, 1);
      const desde = emp.cotiza_desde ? `${H.esc(nombre)} cotiza desde ${fecha(emp.cotiza_desde)}` : `De ${H.esc(nombre)} hay datos desde ${fecha(S0.desde)}`;
      nota = `<p class="rda-nt" data-nota-corta>* ${desde}: el promedio usa todo lo que hay (${nfa} años) y se indica con asterisco.</p>`;
    }
    const pie = k === 'pef' ? H.srcl('estimaciones de analistas de la fuente semanal, una foto por trimestre', `${H.PEND} <span>historia diaria del P/E adelantado</span>`)
      : k === 'peg' ? H.srcl('P/E adelantado de la fuente semanal ÷ crecimiento esperado de los analistas', `${H.PEND} <span>historia del PEG: necesita consenso histórico</span>`)
        : H.srcl('precio de cierre de cada día + resultados de cada trimestre, desde que se presentó', 'calculado día por día, sin mirar el futuro');
    box.innerHTML = `<div class="rda-pn" style="--a:var(--cy-hi)" data-panel="hoy"><div class="rda-pt"><span>Valuación · <em>¿Cuánto pagás por ${H.esc(nombre)}?</em></span><span class="rda-row" data-vdd>${H.ddHTML(grupos, k, { r: 1, pre: 'Múltiplo · ' })}${H.info(`<b>${H.esc(lab)}</b>: ${H.esc(MULT_DESC[k])}.<br>El P/E común (12 meses pasados) es el principal porque sale de ganancias ya publicadas; el adelantado depende de estimaciones de analistas.`)}</span></div>` +
      `<div class="rda-vh3">${hoyHTML(k, M, S5, z)}<div><div class="rda-av3">${stats3.map(x => tarjetaHTML(k, M, x.rk, x.col, x.S)).join('')}</div>${nota}</div></div>${pie}</div>` +
      `<div class="rda-pn" style="--a:var(--cy-hi)" data-panel="hist"><div data-hbody></div></div>` +
      `<div class="rda-pn" style="--a:var(--ok)" data-panel="yld"></div>` +
      `<div class="rda-sw3"><div class="rda-pn" style="--a:var(--cy-hi)" data-panel="sec"></div><div class="rda-pn" style="--a:var(--cy-hi)" data-panel="riv"></div></div>`;
    const pos = new Map(cierres.map((p, i) => [p[0], i]));
    const precioEn = f => { let a = 0, b = cierres.length - 1; if (f < cierres[0][0]) return null; while (b - a > 1) { const m = (a + b) >> 1; if (cierres[m][0] <= f) a = m; else b = m; } return cierres[b][0] <= f ? cierres[b][1] : cierres[a][1]; };
    const base = baseAcciones(d.historia);
    histBody(box.querySelector('[data-hbody]'), { M, k, hoy, nombre, pos, precioEn, T, precio: cierres[cierres.length - 1][1], acc: base.acc, deudaNeta: base.deudaNeta, refrescar: () => refrescarValor(box, ctx) });
    // V5: sector, competencia directa y rendimiento siguen al múltiplo elegido (se pintan de cero cada vez que cambia)
    const e2 = empUnida(emp, d), filas = V.contraRivales(d.pares, e2, M), Es = secEstado(k, M, e2, d, hoy);
    box.querySelector('[data-panel="yld"]').innerHTML = yldHTML(series, e2, d, nombre);
    box.querySelector('[data-panel="sec"]').innerHTML = secHTML(k, M, Es, filas, e2);
    box.querySelector('[data-panel="riv"]').innerHTML = rivHTML(k, M, e2, d, series, Es, filas);
    H.ddInit(box.querySelector('[data-vdd]'), kk => { _vm = kk; valRender(box, ctx); });
    H.fxBind(box);
  }
  function pintarValuacion(host, ctx) {
    host.innerHTML = '<div class="rda-g" data-val></div>';
    valRender(host.querySelector('[data-val]'), ctx);
  }

  // ── Resumen · precio (V12) ──
  // Gráfico de precio con la luz del trazo de patrimonio-trazo.js (trazo que se dibuja, pulso que lo recorre, punto final que late) y el motor de H.multiLine (V0): rangos 1M…Máx y Desde/Hasta,
  // seis métricas (el título y el número grande la siguen), medir un tramo arrastrando, pantalla completa, Exportar y 3 datos de toda la serie. 1D y 5D quedan apagados con «Fuente pendiente»
  // (no hay serie dentro del día). «+ Añadir empresa o ETF» y «tus compras» llegan en la tanda 2. Maqueta: index-a-v3.html precioHTML/precioRender/multiLine 1498-1574, CSS 591-610.
  // Cada rango se arma sobre fechas de calendario (último cierre menos N meses), no sobre un número fijo de filas; YTD arranca del último cierre del año anterior.
  const PXR = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1A', '3A', '5A', '10A', 'Máx'];
  const PXR_MESES = { '1M': 1, '3M': 3, '6M': 6, '1A': 12, '3A': 36, '5A': 60, '10A': 120 };
  const PXM = [['La acción', [['precio', '$ Precio', 'Cuánto cuesta una acción'], ['var', '% Variación', 'Cuánto subió o bajó desde el inicio'], ['dd', '↘ Caída desde máximos', 'Cuánto cayó desde su punto más alto']]],
    ['Tu inversión', [['k10', '↗ Crecimiento de US$ 10.000', 'Si hubieras puesto US$ 10.000']]],
    ['La empresa entera', [['cap', '▦ Valor en bolsa', 'Precio × todas sus acciones'], ['ev', '⌂ Valor de empresa', 'Valor en bolsa más deuda neta']]]];
  const PX_COL = '#5EA8FF';
  const EDGES = '<i class="rda-edge"></i><i class="rda-edge rda-b"></i>';
  const _px = { T: null, rango: '1A', desde: null, hasta: null, metrica: 'precio', meas: null, full: false, anim: true };   // lo elegido se conserva al cambiar de pestaña; al cambiar de empresa se parte del año
  let _pxVivo = null, _ps = null, _rzp = 0;
  const mesAn = d => H.MES[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2);
  const axisCap = v => (v >= 1e9 ? H.nf(v / 1e9, v / 1e9 >= 100 ? 0 : 1) + ' mil M' : v >= 1e6 ? H.nf(v / 1e6, 0) + ' M' : H.nf(v, 0));
  const FY = { precio: v => H.nf(v, 2), var: v => H.P(v, 1), dd: v => H.P(v, 1), k10: v => 'US$ ' + H.nf(v, 0), cap: axisCap, ev: axisCap };
  const FB = { precio: v => H.U(v), var: v => H.P(v, 1), dd: v => H.P(v, 1), k10: v => 'US$ ' + H.nf(v, 0), cap: v => capTxt(v).join(' ').trim(), ev: v => capTxt(v).join(' ').trim() };

  // serie diaria lista para usar (la de los cierres del Worker; son miles de puntos: se arma una vez por archivo) + máximo corrido
  function serieP(d) {
    const pr = d && d.precio; if (!pr || !Array.isArray(pr.cierres)) return null;
    if (_ps && _ps.k === pr) return _ps.v;
    const pts = [];
    for (const p of pr.cierres) {
      if (!Array.isArray(p) || !esNum(p[1]) || p[1] <= 0) continue;
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p[0] || ''); if (!m) continue;
      pts.push({ t: Date.UTC(+m[1], +m[2] - 1, +m[3]), d: new Date(+m[1], +m[2] - 1, +m[3]), v: p[1] });
    }
    pts.sort((a, b) => a.t - b.t);
    let mx = 0; const rmx = pts.map(p => (mx = Math.max(mx, p.v)));
    const v = pts.length >= 3 ? { pts, rmx } : null;
    _ps = { k: pr, v };
    return v;
  }
  // [i0, i1] del rango pedido sobre la serie completa, o null si el tramo propio no alcanza para dibujar (menos de 3 cierres)
  function cortePx(S, k, desde, hasta) {
    const p = S.pts, ult = p.length - 1;
    if (k === 'custom') {
      const a = Date.parse(desde + 'T00:00:00Z'), b = Date.parse(hasta + 'T00:00:00Z'); if (!isFinite(a) || !isFinite(b)) return null;
      const i0 = p.findIndex(q => q.t >= a); let i1 = -1; for (let i = ult; i >= 0; i--) if (p[i].t <= b) { i1 = i; break; }
      return i0 >= 0 && i1 - i0 >= 2 ? [i0, i1] : null;
    }
    if (k === 'Máx') return [0, ult];
    if (k === 'YTD') { const y = new Date(p[ult].t).getUTCFullYear(); let i0 = 0; for (let i = ult; i >= 0; i--) if (new Date(p[i].t).getUTCFullYear() < y) { i0 = i; break; } return [Math.min(i0, ult - 2), ult]; }
    const a = new Date(p[ult].t); a.setUTCMonth(a.getUTCMonth() - PXR_MESES[k]);
    return [Math.min(Math.max(0, p.findIndex(q => q.t >= a.getTime())), ult - 2), ult];
  }
  // Los 3 datos de abajo salen de toda la serie (no del rango elegido).
  function tresDatos(S) {
    if (S.t3) return S.t3;
    const p = S.pts, n = p.length, last = p[n - 1];
    let hi = 0, hiI = 0; p.forEach((q, i) => { if (q.v > hi) { hi = q.v; hiI = i; } });
    let mx = 0, mxI = 0, mdd = 0, pi = 0, pj = 0;
    p.forEach((q, i) => { if (q.v > mx) { mx = q.v; mxI = i; } const dd = q.v / mx - 1; if (dd < mdd) { mdd = dd; pi = mxI; pj = i; } });
    const a = new Date(last.t); a.setUTCFullYear(a.getUTCFullYear() - 1);
    let lo = Infinity, h52 = 0; for (const q of p) if (q.t >= a.getTime()) { lo = Math.min(lo, q.v); h52 = Math.max(h52, q.v); }
    S.t3 = { dist: (last.v / hi - 1) * 100, hi, hiD: p[hiI].d, mdd: mdd * 100, pico: p[pi].d, piso: p[pj].d, lo, h52, pos: h52 > lo ? (last.v - lo) / (h52 - lo) * 100 : 50, ult: last.d };
    return S.t3;
  }
  // el número grande cuenta desde cero hasta su valor (mismo criterio que H.countUp); con movimiento reducido aparece de una vez
  function animarNum(el) {
    if (H.RM || !el) return;
    const fin = el.textContent, parts = []; let last = 0;
    fin.replace(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g, (m, off) => { parts.push(fin.slice(last, off)); parts.push({ v: +m.replace(/\./g, '').replace(',', '.'), d: (m.split(',')[1] || '').length, g: m.includes('.') }); last = off + m.length; return m; });
    if (!parts.length) return; parts.push(fin.slice(last));
    const t0 = performance.now(), dur = 900, txt = k => parts.map(q => (typeof q === 'string' ? q : (q.v * k).toLocaleString('es-AR', { minimumFractionDigits: q.d, maximumFractionDigits: q.d, useGrouping: q.g }))).join('');
    el.textContent = txt(0);
    const step = now => { const k = Math.min(1, (now - t0) / dur); if (!el.isConnected) return; if (k < 1) { el.textContent = txt(1 - Math.pow(1 - k, 3)); requestAnimationFrame(step); } else el.textContent = fin; };
    requestAnimationFrame(step);
  }
  const avisoPx = (nombre, cuerpo, a) => `<div class="rda-pn rda-aviso" style="--a:${a || 'var(--warn)'}" data-pxp><div class="rda-pt"><span>Precio · <em>${nombre}</em></span></div>${cuerpo}</div>`;

  function pintarPrecio(host, ctx) {
    const emp = ctx.emp, T = emp.ticker, d = ctx.datos || {}, nombre = H.esc(emp.nombre || T), S = serieP(d);
    if (_px.T !== T) { _px.T = T; _px.desde = _px.hasta = null; _px.meas = null; if (_px.rango === 'custom') _px.rango = '1A'; }
    _px.full = false; _px.anim = true; _pxVivo = null;
    if (!S) {
      host.innerHTML = avisoPx(nombre, `<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Todavía no llegó la serie de precios de ${nombre}.</b></p><p class="rda-nt">Sin ella no se puede dibujar el gráfico; no se muestra nada estimado.</p>`);
      H.fxBind(host); return;
    }
    const b = baseAcciones(d.historia), banco = emp.financiera === true, m = ctx.modelo || {}, t3 = tresDatos(S);
    const sinDato = { cap: b.acc ? null : 'Falta la cantidad de acciones', ev: !b.acc ? 'Falta la cantidad de acciones' : banco ? 'No aplica a un banco' : b.deudaNeta === null ? 'Falta la deuda del último balance' : null };
    if (sinDato[_px.metrica]) _px.metrica = 'precio';
    const grupos = PXM.map(([g, its]) => [g, its.map(([k, l, ds]) => [k, l, ds, sinDato[k] || null])]);
    host.innerHTML = `<div class="rda-pn" style="--a:var(--lux)" data-pxp>
      <div class="rda-pt"><span><span data-pxn>Precio</span> · <em data-pxl></em></span><span class="rda-row"><span data-pxm></span><button type="button" class="rda-btn" data-pxfull title="Pantalla completa" aria-label="Pantalla completa" aria-pressed="false">⤢</button><button type="button" class="rda-btn" data-pxexp>Exportar</button></span></div>
      <div class="rda-pxc"><div class="rda-rgs" data-pxr role="group" aria-label="Período"></div><div class="rda-dts"><label>Desde <input type="date" data-pxf></label><label>Hasta <input type="date" data-pxt></label></div></div>
      <div class="rda-pxc"><span class="rda-hint">Arrastrá sobre el gráfico para medir un tramo; un clic lo quita. 1D y 5D (precio dentro del día): ${H.PEND}</span></div>
      <div class="rda-pbig" data-pxbig></div><div data-pxnh></div><div data-px></div><div class="rda-lgd" data-pxlg></div><div class="rda-meas" data-pxmeas></div>
      <div class="rda-s3" data-pxk><div><small>Distancia al máximo histórico</small><b class="${cls(t3.dist)}">${H.P(t3.dist, 1)}</b><i>máximo ${H.U(t3.hi, 0)} · ${H.fds(t3.hiD)} ${t3.hiD.getFullYear()}</i></div><div><small>Caída máxima desde un pico</small><b class="rda-dn">${H.P(t3.mdd, 1)}</b><i>de ${mesAn(t3.pico)} a ${mesAn(t3.piso)}</i></div><div><small>Rango de 52 semanas</small><b>${H.nf(t3.pos, 0)} de 100</b><i>${H.U(t3.lo, 0)} a ${H.U(t3.h52, 0)}</i></div></div>
      <div data-pxsrc>${H.srcl('mercado diario', `el último punto es el cierre del ${H.fd(t3.ult)}${m.atrasado ? ' · atrasado' : ''}`)}</div></div>`;
    const box = host.querySelector('[data-pxp]'), $ = s => box.querySelector(s), plov = host.closest('.plov-pane');
    const hayModal = () => !!document.querySelector('#rda .rda-mdl');
    function setFull(on) {
      _px.full = on; box.classList.toggle('rda-pfull', on);
      const bt = $('[data-pxfull]'); bt.setAttribute('aria-pressed', on); bt.textContent = on ? '⤡' : '⤢'; bt.title = on ? 'Salir de pantalla completa' : 'Pantalla completa';
      if (plov) plov.classList.toggle('rda-mdl-up', on || hayModal());
      pintar();
    }

    function pintar() {
      const met = _px.metrica, rg = cortePx(S, _px.rango, _px.desde, _px.hasta) || cortePx(S, '1A');
      const [i0, i1] = rg, base = S.pts.slice(i0, i1 + 1), v0 = base[0].v, last = base.length - 1;
      // rangos (1D y 5D apagados: no hay serie dentro del día)
      $('[data-pxr]').innerHTML = PXR.map(k => (k === '1D' || k === '5D'
        ? `<button type="button" data-k="${k}" disabled title="Todavía no hay una fuente de precios dentro del día">${k}</button>`
        : `<button type="button" data-k="${k}" class="${_px.rango === k ? 'rda-on' : ''}" aria-pressed="${_px.rango === k}">${k}</button>`)).join('');
      $('[data-pxr]').querySelectorAll('button:not([disabled])').forEach(bt => bt.addEventListener('click', () => { _px.rango = bt.dataset.k; _px.desde = _px.hasta = null; _px.meas = null; pintar(); }));
      // métrica
      $('[data-pxm]').innerHTML = H.ddHTML(grupos, met, { r: 1 });
      H.ddInit($('[data-pxm]'), k => { _px.metrica = k; _px.anim = true; pintar(); });
      const sel = $('[data-pxm] .rda-ddm button.rda-on'); if (sel) sel.insertAdjacentHTML('beforeend', '<span class="rda-ck" aria-hidden="true">✓</span>');
      // fechas
      const iso = q => { const dd = q.d; return dd.getFullYear() + '-' + String(dd.getMonth() + 1).padStart(2, '0') + '-' + String(dd.getDate()).padStart(2, '0'); };
      const f = $('[data-pxf]'), tt = $('[data-pxt]'); f.min = tt.min = iso(S.pts[0]); f.max = tt.max = iso(S.pts[S.pts.length - 1]); f.value = iso(base[0]); tt.value = iso(base[last]);
      f.onchange = tt.onchange = () => {
        if (!f.value || !tt.value) return;
        if (!cortePx(S, 'custom', f.value, tt.value)) { H.toast('Ese tramo tiene menos de 3 cierres: elegí otro'); f.value = iso(base[0]); tt.value = iso(base[last]); return; }
        _px.rango = 'custom'; _px.desde = f.value; _px.hasta = tt.value; _px.meas = null; pintar();
      };
      // nota: la serie es más corta que el rango pedido
      const pedido = PXR_MESES[_px.rango];
      let nota = ''; if (pedido) { const a = new Date(S.pts[S.pts.length - 1].t); a.setUTCMonth(a.getUTCMonth() - pedido); if (i0 === 0 && S.pts[0].t > a.getTime() + 10 * 864e5) nota = `<p class="rda-nt" data-pxnota>De ${H.esc(emp.nombre || T)} hay cierres desde el ${H.fd(S.pts[0].d)}: el gráfico usa todo lo que hay.</p>`; }
      $('[data-pxnh]').innerHTML = nota;
      // valores de la métrica
      const acc = b.acc || 0, dn = b.deudaNeta || 0;
      const vals = base.map((p, k) => (met === 'var' ? (p.v / v0 - 1) * 100 : met === 'k10' ? 1e4 * p.v / v0 : met === 'dd' ? (p.v / S.rmx[i0 + k] - 1) * 100 : met === 'cap' ? p.v * acc : met === 'ev' ? p.v * acc + dn : p.v));
      const fy = FY[met], fb = FB[met], ch = (base[last].v / v0 - 1) * 100, mlab = PXM.flatMap(g => g[1]).find(x => x[0] === met)[1].replace(/^\S+ /, '');
      $('[data-pxn]').textContent = mlab;
      $('[data-pxl]').innerHTML = `<span class="${cls(ch)}">${H.P(ch)}</span> en el período`;
      const chip = met === 'precio' ? `${ch >= 0 ? '+' : '−'}${H.U(Math.abs(base[last].v - v0))} ${H.P(ch)}` : H.P(ch);
      $('[data-pxbig]').innerHTML = `<b>${fb(vals[last])}</b><span class="${cls(ch)}">${chip}</span><span class="rda-hint">${mlab}${met === 'cap' || met === 'ev' ? ' · precio de cada día × acciones del último balance' : ''}</span>`;
      if (_px.anim) { _px.anim = false; animarNum($('[data-pxbig] b')); }
      // gráfico
      const mob = innerWidth < 520, vj = m.vj && !m.vj.sin ? m.vj.valor : null, refs = [];
      if (met === 'precio' && vj) refs.push({ v: vj, label: (mob ? 'V. justo ' + H.nf(vj, 0) : 'Tu valor justo ' + H.U(vj, 0)), c: '#1DB954', dash: '2 3' });
      const host2 = $('[data-px]');
      H.multiLine(host2, {
        series: [{ v: vals, c: PX_COL, name: T }], dates: base.map(p => p.d), refs, fy, h: _px.full ? Math.max(320, innerHeight - 420) : 250,
        aria: `Gráfico de ${mlab.toLowerCase()} de ${emp.nombre || T}`,
        tip: i => `<small>${H.fd(base[i].d)}</small><div><span style="color:${PX_COL}">●</span> ${H.esc(T)} <b>${fb(vals[i])}</b></div>`,
        meas: _px.meas && _px.meas[1] < base.length ? _px.meas : null, onMeas: mm => { _px.meas = mm; medidas(); },
      });
      const lp = host2.querySelector('svg circle[r="4"]');   // el último punto late (como el punto final del trazo de patrimonio)
      if (lp && !H.RM) lp.insertAdjacentHTML('afterend', `<circle class="rda-buy" cx="${lp.getAttribute('cx')}" cy="${lp.getAttribute('cy')}" r="5" fill="none" stroke="${PX_COL}" stroke-width="1.5"/>`);
      $('[data-pxlg]').innerHTML = `<span><i class="rda-s" style="--l:${PX_COL}"></i>${H.esc(T)}</span>` + (refs.length ? '<span><i style="--l:#1DB954"></i>Tu valor justo</span>' : '');
      // tramos medidos
      function medidas() {
        const card = (lab, a, z, selc) => {
          const va = base[a].v, vb = base[z].v, c2 = (vb / va - 1) * 100, dd2 = Math.round((base[z].t - base[a].t) / 864e5);
          return `<div class="${selc ? 'rda-sel' : ''}"><small>${lab}</small><b>${H.fd(base[a].d)} → ${H.fd(base[z].d)}</b> <span>· ${dd2 >= 1 ? dd2 + ' días' : 'en el día'}</span><br><span>Inicio ${H.U(va)} → Final ${H.U(vb)}</span> <b class="${cls(c2)}">${H.P(c2)}</b>${EDGES}</div>`;
        };
        $('[data-pxmeas]').innerHTML = card('Período completo', 0, last) + (_px.meas ? card('Tramo medido', Math.min(..._px.meas), Math.max(..._px.meas), 1) : '');
      }
      medidas();
    }

    $('[data-pxfull]').onclick = () => setFull(!_px.full);
    $('[data-pxexp]').onclick = () => {
      const sv = $('[data-px] svg'); if (!sv) return;
      const cl = sv.cloneNode(true); cl.querySelectorAll('.rda-hov,.rda-hit,.rda-pulse-run,.rda-buy').forEach(x => x.remove());
      cl.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); cl.setAttribute('font-family', 'Geist, system-ui, sans-serif');
      const [, , vw, vh] = cl.getAttribute('viewBox').split(' ').map(Number);
      cl.insertAdjacentHTML('afterbegin', `<rect x="0" y="0" width="${vw}" height="${vh}" fill="#060C16"/>`);
      cl.insertAdjacentHTML('beforeend', `<text x="${vw - 8}" y="${vh - 8}" text-anchor="end" fill="rgba(156,195,255,.3)" font-size="10" font-weight="700" letter-spacing="2">Centro de Mando · Radar</text>`);
      H.dlSVG(cl, T + '-' + _px.metrica);
    };
    if (plov && !hayModal()) plov.classList.remove('rda-mdl-up');
    let ancho = 0;
    _pxVivo = { box, setFull, pintar: () => { const w = $('[data-px]').clientWidth; if (w === ancho) return; ancho = w; pintar(); } };
    pintar(); ancho = $('[data-px]').clientWidth;
  }
  document.addEventListener('keydown', ev => {   // Esc sale de la pantalla completa sin cerrar Cartera (captura + stopPropagation, como la vista ampliada de Números)
    if (ev.key !== 'Escape' || !_pxVivo || !_px.full || !_pxVivo.box.isConnected || document.querySelector('#rda .rda-mdl')) return;
    ev.stopPropagation(); ev.preventDefault(); _pxVivo.setFull(false);
  }, true);
  window.addEventListener('resize', () => {   // si cambia el ancho (girar el celular, achicar la ventana) el gráfico se vuelve a dibujar a su medida
    clearTimeout(_rzp);
    _rzp = setTimeout(() => { const v = _pxVivo; if (v && v.box.isConnected) v.pintar(); }, 150);
  });

  // ── Resumen · Lo esencial (V12) ──
  // Las tarjetas salen de RadarNumeros.esencial (5 ventanas de 12 meses cerradas; la última = último valor de serie(…,'ttm'), la misma cifra de Números); la variación vs el año anterior sale de kStats de
  // esa misma serie. «Ver detalle» abre la vista ampliada de Números (V10) con 12 meses móviles; el PEG no tiene historia y lleva a Valuación con el PEG elegido. Maqueta: esencialHTML 1587-1591, kpiCard 1044-1058.
  const fmtE = (u, v, corto) => (u === '%' ? (v < 0 ? '−' : '') + H.nf(Math.abs(v), Math.abs(v) < 1 ? 2 : 1) + '%' : (v < 0 ? '−' : '') + H.nf(Math.abs(v), 2) + 'x');
  function kcHTML(it, cat, st) {
    const bueno = cat && cat.bueno === -1 ? -1 : 1, s = it.barras, nums = s.filter(esNum), pg = it.id === 'peg';
    const mxP = Math.max(0, ...nums), mxN = Math.max(0, ...nums.map(x => -x)), hayNeg = mxN > 0, CH = 62 - (hayNeg ? 14 : 0), sc = CH / ((mxP + mxN) || 1), Z = mxN * sc + (hayNeg ? 14 : 0);
    const bars = s.map((x, i) => {
      const lab = String(it.rot[i] || '').replace(/^12M /, ''), cl = i === 4 ? 'rda-last' : '';
      if (!esNum(x)) return `<div class="${cl}"><small>${H.esc(lab)}</small></div>`;
      const h = Math.max(3, Math.abs(x) * sc), neg = x < 0;
      return `<div class="${cl}"><b style="bottom:${neg ? Z - h - 13 : Z + h + 3}px">${fmtE(it.unidad, x)}</b><u class="${neg && bueno !== -1 ? 'rda-neg' : ''}" style="position:absolute;left:50%;transform:translateX(-50%);bottom:${neg ? Z - h : Z}px;height:${h}px"></u><small>${H.esc(lab)}</small></div>`;
    }).join('');
    let dl = '<small class="rda-fl">solo el valor de hoy</small>';
    if (!pg && st) { const dir = /^[+−]/.test(st.txtDelta) ? st.sentido : 'fl'; dl = `<small class="rda-${dir}">${H.esc(st.txtDelta)}${/^[+−]/.test(st.txtDelta) ? ' vs año anterior' : ''}</small>`; }
    const pie = pg ? `<span>${H.PEND} <span>historia del PEG</span></span>` : `<span>12 meses cerrados al ${H.esc(String(it.rot[4] || '').replace(/^12M /, ''))}</span>`;
    return `<div class="rda-kc2" data-k="${it.id}" style="--a:${pg ? 'var(--lux)' : 'var(--cy)'}"><h5><span>${H.esc(it.nombre)}</span><button type="button" class="rda-vd" data-vd="${it.id}">Ver detalle ›</button></h5>
      <div class="rda-v"><span data-v>${fmtE(it.unidad, it.ult)}</span>${dl}</div><p>${H.esc(it.frase || '')}</p><div class="rda-bars">${bars}</div><div class="rda-ft">${pie}</div></div>`;
  }
  function pintarEsencial(host, ctx) {
    const RN = window.RadarNumeros, d = ctx.datos || {}, emp = ctx.emp, sc = { emp, kpis: d.kpis, manual: d.manual, mercado: d.mercado };
    let lista = [];
    try { lista = RN && d.historia ? RN.esencial(d.historia, sc) : []; } catch (_) { lista = []; }
    const tit = '<div class="rda-pt"><span>Lo esencial · <em>en una frase y 5 años</em></span>' + H.info('Cada tarjeta: el valor de los últimos 12 meses (barra encendida) y los 4 años cerrados anteriores. «Ver detalle» abre el gráfico grande, con trimestres.') + '</div>';
    if (!lista.length) {
      host.innerHTML = `<div class="rda-pn rda-aviso" style="--a:var(--warn)" data-ese>${tit}<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Todavía no llegaron los estados financieros.</b></p><p class="rda-nt">Sin ellos no se puede armar esta sección; no se muestra nada inventado.</p></div>`;
      return;
    }
    const tarjetas = lista.map(it => {
      let st = null;
      if (it.id !== 'peg') { try { st = RN.kStats(RN.serie(d.historia, it.id, 'ttm', sc), RN.CATALOGO); } catch (_) { st = null; } }
      return kcHTML(it, RN.CATALOGO[it.id], st);
    }).join('');
    host.innerHTML = `<div class="rda-pn" style="--a:var(--cy-hi)" data-ese>${tit}<div class="rda-kg">${tarjetas}</div>${H.srcl('comunicados trimestrales', 'PEG con el precio del mercado diario')}</div>`;
    host.querySelectorAll('[data-vd]').forEach(b => b.addEventListener('click', () => verDetalle(host.closest('[data-pane]'), b.dataset.vd)));
  }
  // Lleva a donde está el detalle: la pestaña Números (indicador en su sub-pestaña, 12 meses móviles, gráfica visible) y abre su vista ampliada; el PEG, a Valuación con el PEG elegido.
  function verDetalle(p, id) {
    const raiz = p && p.parentElement; if (!raiz) return;
    const tab = k => raiz.querySelector(`.rda-it .rda-sw button[data-k="${k}"]`);
    if (id === 'peg') { _vm = 'peg'; const b = tab('val'); if (b) b.click(); return; }
    const RN = window.RadarNumeros, cat = RN && RN.CATALOGO[id], b = tab('num'); if (!b) return;
    b.click();
    const n = p.querySelector('[data-num]'); if (!n) return;
    const clic = sel => { const el = n.querySelector(sel); if (el) el.click(); };
    clic(`.rda-nbar .rda-sw button[data-k="${(cat && cat.sub.includes('ese')) || id === 'roe' ? 'ese' : (cat && cat.sub[0]) || 'ese'}"]`);
    clic('.rda-nbar [data-perdd] .rda-ddm button[data-k="ttm"]');
    const pk = n.querySelector(`[data-pk="${id}"]`); if (pk && !pk.checked) { pk.checked = true; pk.dispatchEvent(new Event('change', { bubbles: true })); }   // si la habían sacado con «Elegir gráficas», vuelve
    clic(`.rda-nc[data-k="${id}"] [data-exp]`);
  }
  function pintarResumen(host, ctx) {
    host.innerHTML = '<div class="rda-g" data-res><div data-pxh></div><div data-eseh></div></div>';
    const falla = (el, que) => { el.innerHTML = `<div class="rda-pn rda-aviso" style="--a:var(--danger)" role="alert"><div class="rda-pt"><span>${que}</span></div><p class="rda-nt">No se pudo armar esta sección.</p></div>`; };
    const a = host.querySelector('[data-pxh]'), z = host.querySelector('[data-eseh]');
    try { pintarPrecio(a, ctx); } catch (_) { falla(a, 'Precio'); }
    try { pintarEsencial(z, ctx); } catch (_) { falla(z, 'Lo esencial'); }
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
    (_extras[_tab] || []).forEach(ex => { const d = document.createElement('div'); d.className = 'rda-g rda-mt'; d.setAttribute('data-extra', _tab); p.appendChild(d); try { ex(d, ctx); } catch (_) { d.remove(); } });
    H.fxBind(p);
  }

  let _alDia = null;   // pone al día «Seguir» y «Agendar» de la ficha que está dibujada
  // Llegó un cambio del otro equipo (_redibujarRemoto): solo esos botones, sin rehacer la ficha ni mover el scroll. radar-ficha-se-entera
  const refrescar = () => { if (_alDia) _alDia(); };
  function limpiar() { _alDia = null; _ipAlDia = null; if (_io) { _io.disconnect(); _io = null; } }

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
    // la barra va DESPUÉS de la cabecera: si fuera antes, al aparecer empujaría la cabecera (que es lo que mira el
    // IntersectionObserver) y en una franja de scroll se prendería y apagaría sin parar
    host.innerHTML = cabeceraHTML(m) + barraHTML(m) +
      `<div class="rda-it">${H.sw(TABS, _tab)}<span class="rda-src">Cada número con su fuente: tocalo</span></div><div data-pane></div>`;
    const dx = host.querySelector('[data-dx]');
    if (dx) pintarDatosClave(dx, emp, ctx.datos, ctx.hoy);
    const live = host.closest('#rda') && host.closest('#rda').querySelector('.rda-hd .rda-live');
    if (live) live.textContent = m.precio ? 'Mercado ' + fechaCorta(m.precio.fecha) : 'Sin precio';
    const pctx = Object.assign({ modelo: m, T: emp.ticker }, ctx);
    H.swInit(host.querySelector('.rda-it .rda-sw'), k => { _tab = k; guardarTab(k); pintarPanel(host, pctx); });
    pintarPanel(host, pctx);
    H.fxBind(host.querySelector('.rda-fh')); H.fxBind(host.querySelector('.rda-it'));
    const pintarSeguir = ahora => host.querySelectorAll('[data-fol]').forEach(x => {
      x.classList.toggle('rda-on', ahora); x.setAttribute('aria-pressed', ahora); x.setAttribute('aria-label', (ahora ? 'Siguiendo ' : 'Seguir ') + emp.ticker);
      x.firstChild.nodeValue = ahora ? '★' : '☆'; const l = x.querySelector('.rda-lg'); if (l) l.textContent = ahora ? ' Siguiendo' : ' Seguir';
    });
    let vjVisto = JSON.stringify(E.regla(emp.ticker));
    _alDia = () => {
      pintarSeguir(E.siguiendo(emp.ticker)); host.querySelectorAll('[data-bell]').forEach(pintarCampana);
      if (_ipAlDia) _ipAlDia();
      const r = JSON.stringify(E.regla(emp.ticker));
      if (r !== vjVisto) { vjVisto = r; refrescarValor(host.querySelector('[data-pane]'), pctx); }
    };
    host.querySelectorAll('[data-fol]').forEach(b => b.addEventListener('click', () => {
      const ahora = E.toggleSiguiendo(emp.ticker, b.getAttribute('aria-pressed') !== 'true');   // lo que muestra el botón. radar-estrella-hace-lo-que-muestra
      pintarSeguir(ahora);
      H.toast(ahora ? 'Siguiendo ' + emp.ticker : 'Dejaste de seguir ' + emp.ticker);
    }));
    const fh = host.querySelector('.rda-fh'), fhs = host.querySelector('.rda-fhs');
    if (fh && fhs && 'IntersectionObserver' in window) {
      _io = new IntersectionObserver(es => es.forEach(en => fhs.classList.toggle('rda-show', !en.isIntersecting && en.boundingClientRect.top < 0)));
      _io.observe(fh);
    }
  }

  window.RadarFicha = {
    render, limpiar, refrescar, franjaHTML, pesos, modelo, TABS,
    registrarPanel: (tab, fn) => { _paneles[tab] = fn; },
    registrarExtra: (tab, fn) => { const l = _extras[tab] || (_extras[tab] = []); if (!l.includes(fn)) l.push(fn); },
    tab: () => _tab,
    elegirTab: t => { if (TABS.some(x => x[0] === t)) { _tab = t; guardarTab(t); } },
  };
  window.RadarFicha.registrarPanel('val', pintarValuacion);   // V3: pestaña Valuación (V4-V6 siguen debajo, dentro de valRender)
  window.RadarFicha.registrarPanel('res', pintarResumen);     // V12: pestaña Resumen = precio + Lo esencial (el Sankey se suma debajo como extra); la lista vieja de indicadores vive en Números
})();
