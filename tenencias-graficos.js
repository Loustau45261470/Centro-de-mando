'use strict';
// Gráficos de «Mis tenencias» (tenencias.js):
//  · barras(): comparador de posiciones (rendimiento, ganancia $, día, semana, peso) con la estética de las referencias de inversión
//    (fondo negro con brillo verde, barra con degradé y resplandor, valor arriba, ticker en círculo abajo, nota con la definición).
//    En escritorio, barras verticales; en el celular, horizontales (lo decide el CSS). Cambiar de medida transforma las barras.
//  · precio(): gráfico de precio de una posición (cierres diarios de IOL) con tus compras como puntos que laten en su fecha y precio,
//    rango 1M·3M·6M·YTD·1A·Máx, eje Y a la derecha, píldora con el último cierre, cruz con fecha y cierre, PPC punteado tenue.
//  · comprasVsHoy(): respaldo cuando IOL no tiene la serie: cada compra contra el precio de hoy y el PPC (sin inventar una serie).
// Archivo puro de dibujo: no lee S ni pide nada a la red (los datos se los pasa tenencias.js).
const TenGraf = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v, dec) => v == null || isNaN(v) ? '—' : (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('es-AR', { minimumFractionDigits: dec ?? 0, maximumFractionDigits: dec ?? 0 });
  const decDe = v => Math.abs(v) < 10 ? 4 : Math.abs(v) < 1000 ? 2 : 0;
  const pct = (v, d = 2) => v == null || isNaN(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(d) + '%';
  const cls = v => v == null || v === 0 ? 'text-ter' : v > 0 ? 'text-ok' : 'text-danger';
  const corto = v => { const a = Math.abs(v); return (v < 0 ? '-$' : '$') + (a >= 1e6 ? (a / 1e6).toFixed(2).replace('.', ',') + ' M' : a >= 1e3 ? Math.round(a / 1e3) + ' k' : Math.round(a)); };
  const kf = v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1).replace('.', ',') + 'k' : v < 10 ? v.toFixed(2).replace('.', ',') : String(Math.round(v));
  const fch = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? '')); return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : esc(s); };
  const dia = s => new Date(String(s).slice(0, 10) + 'T12:00:00Z').getTime();
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function nice(lo, hi, n = 4) {
    const span = hi - lo || Math.abs(hi) || 1, st0 = Math.pow(10, Math.floor(Math.log10(span / n)));
    const st = [1, 2, 2.5, 5, 10].map(m => m * st0).find(s => span / s <= n + 1) || st0 * 10;
    return { lo: Math.floor(lo / st) * st, hi: Math.ceil(hi / st) * st, st };
  }

  // ── Barras ──
  const METRICAS = {
    rendimiento: { lbl: 'Rendimiento', titulo: 'Cartera · <em>rendimiento</em>', sub: 'Desde la compra, contra el precio promedio', fmt: v => pct(v, 1), eje: v => (Math.round(v * 10) / 10) + '%',
      nota: 'Rendimiento: (precio actual − precio promedio de compra) ÷ precio promedio de compra · Fuente: IOL' },
    ganancia: { lbl: 'Ganancia $', titulo: 'Cartera · <em>ganancia</em> en pesos', sub: 'Lo que ganás o perdés en cada posición desde la compra', fmt: v => (v > 0 ? '+' : '') + corto(v), eje: v => corto(v).replace('$', ''),
      nota: 'Ganancia: valorizado − lo que pagaste (cantidad × precio promedio de compra) · Fuente: IOL' },
    dia: { lbl: 'Día', titulo: 'Cartera · <em>día</em>', sub: 'Variación del último día hábil', fmt: v => pct(v, 1), eje: v => (Math.round(v * 10) / 10) + '%',
      nota: 'Variación del precio en el último día hábil · Fuente: IOL' },
    semana: { lbl: 'Semana', titulo: 'Cartera · <em>semana</em>', sub: 'Variación desde el último cierre semanal', fmt: v => pct(v, 1), eje: v => (Math.round(v * 10) / 10) + '%',
      nota: 'Variación desde el último cierre semanal (lunes 8:00) · Fuente: IOL' },
    peso: { lbl: 'Peso', titulo: 'Cartera · <em>peso</em>', sub: 'Qué parte de la cartera es cada posición', fmt: v => v.toFixed(1) + '%', eje: v => (Math.round(v * 10) / 10) + '%',
      nota: 'Peso: valorizado de la posición ÷ valorizado total · Fuente: IOL' },
  };
  // items: [{ id, color, v: { rendimiento, ganancia, dia, semana, peso }, det: { rendimiento, ... } }]
  function barrasHtml(items, metrica) {
    const chips = Object.entries(METRICAS).map(([k, m]) => `<button type="button" class="ten-orden-chip ${k === metrica ? 'on' : ''}" data-metrica="${k}" aria-pressed="${k === metrica}">${m.lbl}</button>`).join('');
    return `<div class="ten-orden-chips ten-bar-chips" role="group" aria-label="Qué compara el gráfico">${chips}</div>
      <div class="ten-bar" role="img">
        <p class="ten-bar-t"></p><p class="ten-bar-s"></p>
        <div class="ten-bar-plot"><span class="ten-bar-yt"></span><div class="ten-bar-yl"></div><div class="ten-bar-gl"></div>
          <div class="ten-bar-cols">${items.map(it => `<div class="ten-bar-col" data-simbolo="${esc(it.id)}"><div class="ten-bar-b"></div><div class="ten-bar-v"></div></div>`).join('')}</div></div>
        <div class="ten-bar-xl">${items.map(it => `<div data-simbolo="${esc(it.id)}" style="--g:${it.color}"><i>${esc(it.id.slice(0, 2))}</i><b>${esc(it.id)}</b><span></span></div>`).join('')}</div>
        <div class="ten-bar-h">${items.map(it => `<div class="ten-bar-hr" data-simbolo="${esc(it.id)}" style="--g:${it.color}"><span class="ten-bar-tk"><i>${esc(it.id.slice(0, 2))}</i><b>${esc(it.id)}</b></span><span class="ten-bar-tr"><u></u></span><em></em></div>`).join('')}</div>
        <div class="ten-bar-nota"></div>
      </div>`;
  }
  function barrasPintar(root, items, metrica) {
    const M = METRICAS[metrica], box = root.querySelector('.ten-bar'); if (!box) return;
    const val = it => it.v[metrica];
    const ord = items.slice().sort((a, b) => { const x = val(a), y = val(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return y - x; });
    const vs = ord.map(val).filter(v => v != null), sc = nice(Math.min(0, ...vs), Math.max(0, ...vs));
    const yp = v => (1 - (v - sc.lo) / (sc.hi - sc.lo)) * 100, z = yp(0), zh = 100 - z;
    const ticks = []; for (let v = sc.lo; v <= sc.hi + sc.st / 1e6; v += sc.st) ticks.push(v);
    box.querySelector('.ten-bar-t').innerHTML = M.titulo; box.querySelector('.ten-bar-s').textContent = M.sub;
    box.querySelector('.ten-bar-nota').textContent = M.nota; box.querySelector('.ten-bar-yt').textContent = M.lbl.toUpperCase();
    box.setAttribute('aria-label', M.lbl + ': ' + ord.map(it => `${it.id} ${val(it) == null ? 'sin dato' : M.fmt(val(it))}`).join(', '));
    box.querySelector('.ten-bar-yl').innerHTML = ticks.map(v => `<span style="top:${yp(v)}%">${M.eje(v)}</span>`).join('');
    box.querySelector('.ten-bar-gl').innerHTML = ticks.map(v => `<div class="${Math.abs(v) < sc.st / 1e6 ? 'z' : ''}" style="top:${yp(v)}%"></div>`).join('');
    box.style.setProperty('--n', ord.length);
    ord.forEach((it, i) => {   // se reordena con order: las mismas barras se transforman (no se recrean)
      const v = val(it), col = box.querySelector(`.ten-bar-col[data-simbolo="${CSS.escape(it.id)}"]`), xl = box.querySelector(`.ten-bar-xl [data-simbolo="${CSS.escape(it.id)}"]`), hr = box.querySelector(`.ten-bar-hr[data-simbolo="${CSS.escape(it.id)}"]`);
      if (!col) return;
      col.style.order = xl.style.order = hr.style.order = i;
      const b = metrica === 'peso' ? it.color : v == null ? '#8BA5C0' : v >= 0 ? '#22C55E' : '#FF3358';
      col.style.setProperty('--b', b); hr.style.setProperty('--b', b);
      const bar = col.querySelector('.ten-bar-b'), vl = col.querySelector('.ten-bar-v');
      col.dataset.valor = v == null ? '' : String(v);
      if (v == null) { bar.className = 'ten-bar-b nd'; bar.style.top = (z - 12) + '%'; bar.style.height = '12%'; vl.textContent = 'sin dato'; vl.classList.add('nd'); vl.style.top = `calc(${z - 12}% - 18px)`; }
      else { const top = Math.min(yp(v), z), h = Math.abs(yp(v) - z); bar.className = 'ten-bar-b' + (v < 0 ? ' neg' : ''); bar.style.top = top + '%'; bar.style.height = Math.max(.6, h) + '%'; vl.textContent = M.fmt(v); vl.classList.remove('nd'); vl.style.top = v >= 0 ? `calc(${top}% - 18px)` : `calc(${top + h}% + 4px)`; }
      xl.querySelector('span').textContent = (it.det && it.det[metrica]) || '';
      const u = hr.querySelector('u'); hr.querySelector('em').textContent = v == null ? 'sin dato' : M.fmt(v);
      hr.querySelector('.ten-bar-tr').style.setProperty('--z', zh + '%');
      if (v == null) { u.className = 'nd'; u.style.left = zh + '%'; u.style.width = '12%'; }
      else { const w = Math.abs(v) / (sc.hi - sc.lo) * 100; u.className = ''; u.style.left = (v >= 0 ? zh : zh - w) + '%'; u.style.width = Math.max(.8, w) + '%'; }
    });
    root.querySelectorAll('[data-metrica]').forEach(b => { const on = b.dataset.metrica === metrica; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }

  // ── Precio ──
  const RANGOS = [['1M', 30], ['3M', 91], ['6M', 182], ['YTD', 'ytd'], ['1A', 365], ['Máx', 0]];
  // cfg: { puntos:[{fecha,cierre}], compras:[{fecha,cantidad,precio}], ppc, aprox, precioActual, escala, rango, onRango }
  function precio(el, cfg) {
    const pts = cfg.puntos.map(p => ({ t: dia(p.fecha), f: p.fecha, c: +p.cierre * (cfg.escala || 1) })).filter(p => isFinite(p.c) && isFinite(p.t));
    if (!pts.length) { el.innerHTML = '<div class="ten-precio-msg">IOL no devolvió cierres para este activo.</div>'; return; }
    const ult = pts[pts.length - 1], tUlt = ult.t;
    const desdeR = r => { if (r[1] === 0) return pts[0].t; if (r[1] === 'ytd') return dia(new Date(tUlt).getUTCFullYear() + '-01-01'); return tUlt - r[1] * 864e5; };
    const rango = RANGOS.find(r => r[0] === cfg.rango) || RANGOS[RANGOS.length - 1];
    const t0 = desdeR(rango), vis = pts.filter(p => p.t >= t0), serie = vis.length >= 2 ? vis : pts.slice(-2);
    const ini = serie[0].c, varP = (ult.c / ini - 1) * 100, sube = varP >= 0, col = sube ? '#22C55E' : '#FF3358';
    const pills = RANGOS.map(r => { const dis = r[1] !== 0 && desdeR(r) < pts[0].t - 3 * 864e5; return `<button type="button" class="ten-precio-r ${r === rango ? 'on' : ''}" data-rango="${r[0]}" ${dis ? 'disabled title="No hay cierres de ese período"' : ''} aria-pressed="${r === rango}">${r[0]}</button>`; }).join('');
    el.innerHTML = `<div class="ten-precio-top"><div><div class="ten-precio-num mono">${money(ult.c, decDe(ult.c))}</div>
        <div class="ten-precio-var mono ${cls(varP)}">${pct(varP)} <span>en ${rango[0] === 'Máx' ? 'todo el período' : rango[0]}</span></div><div class="ten-precio-f">Cierre del ${fch(ult.f)}</div></div>
        <div class="ten-precio-rs" role="group" aria-label="Rango del gráfico">${pills}</div></div>
      <div class="ten-precio-plot"><svg class="ten-precio-svg"></svg><div class="ten-precio-tip" role="status" aria-live="polite"></div></div>
      <div class="ten-precio-nota">Cierres diarios de IOL, sin ajustar${cfg.escala && cfg.escala !== 1 ? ' (llevados a precio por unidad, como tus compras)' : ''}. Cada punto que late es una compra tuya en su fecha y precio; el tamaño es la cantidad.${cfg.ppc != null ? ' Punteado: precio promedio de compra.' : ''}</div>`;
    el.querySelectorAll('[data-rango]').forEach(b => b.addEventListener('click', () => { if (cfg.onRango) cfg.onRango(b.dataset.rango); }));
    const svg = el.querySelector('svg'), plot = el.querySelector('.ten-precio-plot'), tip = el.querySelector('.ten-precio-tip');
    const W = Math.max(240, plot.clientWidth), H = W < 520 ? 190 : 230, mL = 6, mR = 66, mT = 14, mB = 26, PW = W - mL - mR, PH = H - mT - mB;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
    const ta = serie[0].t, tb = serie[serie.length - 1].t;
    const compras = (cfg.compras || []).filter(c => c && dia(c.fecha) >= ta - 864e5 && num(c.precio) != null);
    const ys = [...serie.map(p => p.c), ...compras.map(c => +c.precio), ...(cfg.ppc != null ? [cfg.ppc] : [])];
    const sc = nice(Math.min(...ys), Math.max(...ys), 4);
    const X = t => mL + PW * (tb === ta ? .5 : (t - ta) / (tb - ta)), Y = v => mT + PH * (1 - (v - sc.lo) / (sc.hi - sc.lo));
    const id = 'tp' + Math.random().toString(36).slice(2, 8);
    let s = `<defs><linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient>
      <filter id="${id}g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter></defs>`;
    for (let v = sc.lo; v <= sc.hi + sc.st / 1e6; v += sc.st) { const y = Y(v); s += `<line x1="${mL}" x2="${mL + PW}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.06)"/><text x="${W - 6}" y="${y + 3.5}" text-anchor="end" class="ten-precio-ax">${money(v, sc.st >= 1 ? 0 : sc.st >= .1 ? 2 : 4)}</text>`; }
    // meses en el eje X (si son muchos, uno de cada dos)
    const meses = []; const d0 = new Date(ta); let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1));
    while (m.getTime() <= tb) { meses.push(m.getTime()); m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)); }
    const paso = meses.length > 14 ? 3 : meses.length > 7 ? 2 : 1;
    meses.forEach((t, i) => { if (i % paso) return; const dd = new Date(t); s += `<text x="${X(t)}" y="${H - 8}" text-anchor="middle" class="ten-precio-ax">${MESES[dd.getUTCMonth()]}${dd.getUTCMonth() === 0 ? ' ' + String(dd.getUTCFullYear()).slice(2) : ''}</text>`; });
    const linea = serie.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.c).toFixed(1)}`).join('');
    s += `<path d="${linea}L${X(tb).toFixed(1)},${mT + PH}L${X(ta).toFixed(1)},${mT + PH}Z" fill="url(#${id}a)"/>`;
    s += `<path d="${linea}" fill="none" stroke="${col}" stroke-width="4" opacity=".35" filter="url(#${id}g)"/><path d="${linea}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="round" class="ten-precio-line"/>`;
    if (cfg.ppc != null) { const y = Y(cfg.ppc); s += `<line x1="${mL}" x2="${mL + PW}" y1="${y}" y2="${y}" stroke="#F5A623" stroke-opacity=".5" stroke-dasharray="4 4"/><text x="${mL + 4}" y="${y - 4}" class="ten-precio-ppc">PPC ${money(cfg.ppc, decDe(cfg.ppc))}${cfg.aprox ? ' ⚠' : ''}</text>`; }
    // píldora del último cierre sobre el borde derecho
    const yU = Y(ult.c); s += `<line x1="${X(tb)}" x2="${mL + PW}" y1="${yU}" y2="${yU}" stroke="${col}" stroke-opacity=".5" stroke-dasharray="2 3"/><rect x="${mL + PW + 2}" y="${yU - 10}" width="${mR - 6}" height="20" rx="10" fill="${col}"/><text x="${mL + PW + 2 + (mR - 6) / 2}" y="${yU + 4}" text-anchor="middle" class="ten-precio-pill">${money(ult.c, decDe(ult.c))}</text>`;
    // compras: punto que late, tamaño por cantidad, anillo verde si hoy gana y rojo si pierde
    const mq = Math.max(1, ...compras.map(c => +c.cantidad || 0));
    const pc = cfg.precioActual;
    compras.forEach(c => { const x = X(Math.max(ta, dia(c.fecha))), y = Y(+c.precio), r = 4.5 + 6 * Math.sqrt((+c.cantidad || 0) / mq), g = pc == null ? null : (pc / c.precio - 1) * 100, cc = g == null ? '#7DD3FC' : g >= 0 ? '#10E07C' : '#FF3358';
      s += `<line x1="${x}" x2="${x}" y1="${y + r}" y2="${mT + PH}" stroke="${cc}" stroke-opacity=".35" stroke-dasharray="2 3"/>`;
      s += `<g class="ten-compra" data-fecha="${esc(c.fecha)}" data-precio="${c.precio}" data-cantidad="${c.cantidad}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})" tabindex="0" role="button" aria-label="Compra del ${fch(c.fecha)}: ${(+c.cantidad).toLocaleString('es-AR')} a ${money(+c.precio, decDe(+c.precio))}${g == null ? '' : ', hoy ' + pct(g, 1)}">
        <circle class="ten-compra-pulso" r="${r}" fill="none" stroke="${cc}" stroke-width="2"/><circle r="${r + 4}" fill="${cc}" opacity=".3" filter="url(#${id}g)"/>
        <circle r="${r}" fill="#0B1220" stroke="${cc}" stroke-width="2.2"/><circle r="${Math.max(2, r * .42)}" fill="#fff"/><circle r="16" fill="transparent"/></g>`; });
    s += `<g class="ten-precio-xh" style="display:none"><line y1="${mT}" y2="${mT + PH}" stroke="rgba(255,255,255,.45)" stroke-dasharray="3 3"/><circle r="4" fill="${col}" stroke="#fff" stroke-width="1.5"/></g>`;
    svg.innerHTML = s;
    // cruz + globito: sobre una compra muestra la compra; si no, fecha y cierre del día más cercano
    const xh = svg.querySelector('.ten-precio-xh');
    const mostrar = (html, x, y) => { tip.innerHTML = html; tip.style.display = 'block'; const w = tip.offsetWidth; tip.style.left = Math.max(2, Math.min(W - w - 2, x - w / 2)) + 'px'; tip.style.top = Math.max(0, y - tip.offsetHeight - 12) + 'px'; };
    const htmlCompra = g => { const p = +g.dataset.precio, q = +g.dataset.cantidad, ga = pc == null ? null : (pc / p - 1) * 100;
      return `<b>Compra · ${fch(g.dataset.fecha)}</b><span>${q.toLocaleString('es-AR')} a <b class="mono">${money(p, decDe(p))}</b></span>${ga == null ? '' : `<span>Hoy <b class="mono ${cls(ga)}">${pct(ga, 1)}</b> <i class="mono ${cls(ga)}">${ga >= 0 ? '+' : ''}${money((pc - p) * q, 0)}</i></span>`}`; };
    const compraEn = (x, y) => { let best = null, bd = 18; svg.querySelectorAll('.ten-compra').forEach(g => { const m2 = /translate\(([\d.-]+),([\d.-]+)\)/.exec(g.getAttribute('transform')); const d = Math.hypot(+m2[1] - x, +m2[2] - y); if (d < bd) { bd = d; best = g; } }); return best; };
    const pos = e => { const b = svg.getBoundingClientRect(); return [(e.clientX - b.left) * W / b.width, (e.clientY - b.top) * H / b.height]; };
    let fija = null;
    const mover = (x, y) => {
      const g = compraEn(x, y);
      svg.querySelectorAll('.ten-compra.on').forEach(q => q.classList.remove('on'));
      if (g) { g.classList.add('on'); xh.style.display = 'none'; const m2 = /translate\(([\d.-]+),([\d.-]+)\)/.exec(g.getAttribute('transform')); mostrar(htmlCompra(g), +m2[1], +m2[2]); return; }
      if (x < mL || x > mL + PW) { xh.style.display = 'none'; tip.style.display = 'none'; return; }
      const t = ta + (x - mL) / PW * (tb - ta); let k = 0; for (let i = 1; i < serie.length; i++) if (Math.abs(serie[i].t - t) < Math.abs(serie[k].t - t)) k = i;
      const p = serie[k], px = X(p.t), py = Y(p.c);
      xh.style.display = ''; xh.querySelector('line').setAttribute('x1', px); xh.querySelector('line').setAttribute('x2', px); xh.querySelector('circle').setAttribute('cx', px); xh.querySelector('circle').setAttribute('cy', py);
      mostrar(`<b>${fch(p.f)}</b><span>Cierre <b class="mono">${money(p.c, decDe(p.c))}</b></span>`, px, py);
    };
    svg.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || fija) return; const [x, y] = pos(e); mover(x, y); });
    svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse' || fija) return; xh.style.display = 'none'; tip.style.display = 'none'; svg.querySelectorAll('.ten-compra.on').forEach(q => q.classList.remove('on')); });
    svg.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; const [x, y] = pos(e); fija = null; mover(x, y); });
    svg.querySelectorAll('.ten-compra').forEach(g => g.addEventListener('focus', () => { const m2 = /translate\(([\d.-]+),([\d.-]+)\)/.exec(g.getAttribute('transform')); mover(+m2[1], +m2[2]); }));
  }
  const num = v => (v == null || isNaN(v)) ? null : Number(v);

  // Respaldo sin serie: cada compra contra el precio de hoy (línea cian) y el PPC (ámbar punteada).
  function comprasVsHoy(el, cfg) {
    const compras = (cfg.compras || []).filter(c => num(c.precio) != null); if (!compras.length || cfg.precioActual == null) { el.innerHTML = ''; return; }
    const W = Math.max(240, el.clientWidth), H = 150, hoy = Date.now();
    const t0 = dia(compras[0].fecha) - 20 * 864e5, ys = [...compras.map(c => +c.precio), cfg.precioActual, ...(cfg.ppc != null ? [cfg.ppc] : [])];
    let lo = Math.min(...ys), hi = Math.max(...ys); const pad = (hi - lo) * .2 || hi * .05; lo -= pad; hi += pad;
    const X = t => 14 + (W - 120) * (t - t0) / (hoy - t0), Y = v => 12 + (H - 34) * (1 - (v - lo) / (hi - lo)), mq = Math.max(1, ...compras.map(c => +c.cantidad || 0)), pa = cfg.precioActual, yH = Y(pa);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
    compras.forEach(c => { const x = X(dia(c.fecha)), y = Y(+c.precio); s += `<line x1="${x}" x2="${x}" y1="${y}" y2="${yH}" stroke="${pa >= c.precio ? '#10E07C' : '#FF3358'}" stroke-opacity=".45" stroke-dasharray="2 3"/>`; });
    s += `<line x1="0" x2="${W - 104}" y1="${yH}" y2="${yH}" stroke="#3DE8FF" stroke-width="1.4"/><text x="${W - 98}" y="${yH + 4}" class="ten-precio-hoy">Hoy ${money(pa, decDe(pa))}</text>`;
    if (cfg.ppc != null) { const yP = Y(cfg.ppc); s += `<line x1="0" x2="${W - 104}" y1="${yP}" y2="${yP}" stroke="#F5A623" stroke-dasharray="5 4"/><text x="${W - 98}" y="${yP + (Math.abs(yP - yH) < 14 ? (yP > yH ? 13 : -6) : 4)}" class="ten-precio-ppc">PPC ${money(cfg.ppc, decDe(cfg.ppc))}${cfg.aprox ? ' ⚠' : ''}</text>`; }
    compras.forEach(c => { const x = X(dia(c.fecha)), y = Y(+c.precio), r = 4 + 7 * Math.sqrt((+c.cantidad || 0) / mq), cc = pa >= c.precio ? '#10E07C' : '#FF3358';
      s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${cc}" fill-opacity=".85" stroke="#fff" stroke-opacity=".6"><title>${fch(c.fecha)}: ${(+c.cantidad).toLocaleString('es-AR')} a ${money(+c.precio, decDe(+c.precio))} (${pct((pa / c.precio - 1) * 100, 1)} hoy)</title></circle><text x="${x}" y="${H - 6}" text-anchor="middle" class="ten-precio-ax">${fch(c.fecha)}</text>`; });
    el.innerHTML = s + '</svg>';
  }

  return { barrasHtml, barrasPintar, precio, comprasVsHoy, METRICAS, kf, corto };
})();
window.TenGraf = TenGraf;
