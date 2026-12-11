// Radar v3 · base HUD compartida (ticket V0). Puerto fiel de los helpers de la maqueta index-a-v3.html
// (nf/U/P/Pn, sw/swInit, ddHTML/ddInit, info, srcl, PEND, glowF, ledArc, holoDial, countUp, microMeters, fxBind,
// dlSVG, dlCSV, toast, lineChart, multiLine) sin depender de ningún global de la maqueta.
// Estilos en radar-a.css: TODA clase de la maqueta X se llama «rda-X» (también las de estado: rda-on, rda-open, rda-off,
// rda-idle) y todo cuelga del contenedor #rda. Referencia visual: holo-anillos.js (bloques LED + anillos que giran).
// Con prefers-reduced-motion nada se mueve: el CSS apaga las animaciones y acá no se animan contadores ni pulsos.
// API: window.RadarHUD = { nf, U, P, Pn, X, MES, fd, fds, clamp, f2, uid, esc, sw, swInit, ddHTML, ddInit, info, srcl, PEND,
//   glowF, sector, ledArc, holoDial, countUp, microMeters, fxBind, dlSVG, dlCSV, toast, lineChart, multiLine, RM }
(function () {
  'use strict';
  if (window.RadarHUD) return;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const TAU = Math.PI * 2;
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const mqRM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const isRM = () => !!(mqRM && mqRM.matches);

  /* ═════════ formato ═════════ */
  const nf = (v, d = 2) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const U = (v, d = 2) => 'US$ ' + nf(v, d);
  const P = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d) + '%';
  const Pn = (v, d = 1) => nf(v, d) + '%';
  const X = v => nf(v, 1) + 'x';
  const fd = d => d.getDate() + ' ' + MES[d.getMonth()] + ' ' + d.getFullYear();
  const fds = d => d.getDate() + ' ' + MES[d.getMonth()];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const f2 = v => (+v).toFixed(2);
  const uid = () => 'u' + Math.random().toString(36).slice(2, 8);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ═════════ selector de pestañas con píldora ═════════ */
  // sw(items, activo, chico): items = [[clave, rótulo, motivoSiApagada?]]. Se activa con swInit(elemento, cb(clave, boton)).
  function swInit(el, cb) {
    const bs = $$('button', el); el.style.setProperty('--n', bs.length);
    const set = i => { bs.forEach((b, j) => { b.classList.toggle('rda-on', j === i); b.setAttribute('aria-pressed', j === i); }); el.style.setProperty('--x', i); };
    set(Math.max(0, bs.findIndex(b => b.classList.contains('rda-on'))));
    bs.forEach((b, i) => b.addEventListener('click', () => { if (b.disabled) return; set(i); cb(b.dataset.k, b); }));
  }
  const sw = (items, on, sm) => `<div class="rda-sw${sm ? ' rda-sm' : ''}"><i></i>${items.map(([k, l, dis]) => `<button data-k="${k}"${k === on ? ' class="rda-on"' : ''}${dis ? ' disabled title="' + esc(dis) + '"' : ''}>${l}</button>`).join('')}</div>`;

  /* ═════════ desplegable agrupado ═════════ */
  // groups = [[titulo, [[clave, rótulo, descripción, motivoSiApagada?]]]]
  function ddHTML(groups, on, opts) {
    opts = opts || {}; let lab = '';
    const body = groups.map(([g, items]) => `<h6>${g}</h6>` + items.map(([k, l, d, dis]) => { if (k === on) lab = l; return `<button type="button" data-k="${k}"${k === on ? ' class="rda-on"' : ''}${dis ? ' disabled title="' + esc(dis) + '"' : ''}>${l}<small>${dis ? esc(dis) : esc(d || '')}</small></button>`; }).join('')).join('');
    return `<div class="rda-dd${opts.r ? ' rda-r' : ''}"><button class="rda-ddb" type="button" aria-haspopup="true">${opts.pre || ''}${lab || opts.ph || ''}</button><div class="rda-ddm" role="menu">${body}</div></div>`;
  }
  function ddInit(root, cb) {
    $$('.rda-dd', root).forEach(d => {
      if (d.dataset.b) return; d.dataset.b = 1; const b = $('.rda-ddb', d);
      b.addEventListener('click', ev => { ev.stopPropagation(); $$('.rda-dd.rda-open').forEach(x => x !== d && x.classList.remove('rda-open')); d.classList.toggle('rda-open'); });
      $$('.rda-ddm button', d).forEach(x => x.addEventListener('click', ev => { ev.stopPropagation(); if (x.disabled) return; d.classList.remove('rda-open'); cb(x.dataset.k, d); }));
    });
  }
  // Un clic afuera cierra los desplegables y los «i» abiertos (se registra una sola vez para todo el Radar).
  document.addEventListener('click', ev => {
    $$('.rda-dd.rda-open').forEach(d => d.classList.remove('rda-open'));
    if (!ev.target.closest('.rda-info')) $$('.rda-info.rda-on').forEach(i => i.classList.remove('rda-on'));
  });
  document.addEventListener('click', ev => { const i = ev.target.closest('.rda-info'); if (i) { ev.stopPropagation(); i.classList.toggle('rda-on'); } }, true);

  /* ═════════ piezas chicas ═════════ */
  const info = html => `<button class="rda-info" type="button" aria-label="Más información">i<span class="rda-pop" role="tooltip">${html}</span></button>`;
  // Pie de fuente: «Fuente: a» a la izquierda y, si hay, el corte o aclaración (b) a la derecha.
  const srcl = (a, b) => `<div class="rda-src2"><span>Fuente: <b>${a}</b></span>${b ? `<span>${b}</span>` : ''}</div>`;
  const PEND = '<span class="rda-tag" style="--a:var(--warn)">FUENTE PENDIENTE</span>';

  /* ═════════ anillos de bloques LED y dial holográfico ═════════ */
  function sector(cx, cy, r0, r1, a0, a1) {
    const Pt = (r, a) => f2(cx + r * Math.cos(a)) + ' ' + f2(cy + r * Math.sin(a)); const lg = a1 - a0 > Math.PI ? 1 : 0;
    return 'M' + Pt(r1, a0) + 'A' + f2(r1) + ' ' + f2(r1) + ' 0 ' + lg + ' 1 ' + Pt(r1, a1) + 'L' + Pt(r0, a1) + 'A' + f2(r0) + ' ' + f2(r0) + ' 0 ' + lg + ' 0 ' + Pt(r0, a0) + 'Z';
  }
  // col(i) → [color, encendido, opacidad?] o null para saltear el bloque.
  function ledArc(cx, cy, r0, r1, n, col, o) {
    o = o || {}; const s0 = o.a0 != null ? o.a0 : -Math.PI / 2, span = o.span || TAU, st = span / n, gp = st * (o.gap || .24); let s = '';
    for (let i = 0; i < n; i++) {
      const c = col(i); if (!c) continue; const a0 = s0 + i * st + gp / 2;
      s += '<path class="rda-led' + (c[1] ? '' : ' rda-off') + '" style="--i:' + (o.ord ? o.ord(i) : i) + '" d="' + sector(cx, cy, r0, r1, a0, a0 + st - gp) + '" fill="' + c[0] + '"' + (c[2] ? ' fill-opacity="' + c[2] + '"' : '') + '/>';
    }
    return s;
  }
  const glowF = (id, sd) => '<filter id="' + id + '" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="' + (sd || 2.4) + '" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  // holoDial(tamaño px, fracción 0-1, color, HTML del centro, {n: bloques})
  function holoDial(sz, frac, col, center, o) {
    o = o || {}; const c = sz / 2, n = o.n || 36, on = Math.round(clamp(frac, 0, 1) * n), id = uid();
    let tk = ''; for (let i = 0; i < 48; i++) { const a = -Math.PI / 2 + i / 48 * TAU, r1 = c * .62, r0 = r1 - (i % 12 === 0 ? 5 : 2.5); tk += '<line x1="' + f2(c + r0 * Math.cos(a)) + '" y1="' + f2(c + r0 * Math.sin(a)) + '" x2="' + f2(c + r1 * Math.cos(a)) + '" y2="' + f2(c + r1 * Math.sin(a)) + '"/>'; }
    return '<div class="rda-dial" style="width:' + sz + 'px;height:' + sz + 'px;--dc:' + col + '"><svg viewBox="0 0 ' + sz + ' ' + sz + '"><defs>' + glowF(id, 2) + '</defs><g filter="url(#' + id + ')">' + ledArc(c, c, c * .68, c * .86, n, i => [col, i < on]) + '</g><g stroke="#8BA5C0" stroke-opacity=".5" stroke-width="1">' + tk + '</g></svg>' +
      '<svg class="rda-spin" viewBox="0 0 ' + sz + ' ' + sz + '"><circle cx="' + c + '" cy="' + c + '" r="' + f2(c * .96) + '" fill="none" stroke="' + col + '" stroke-opacity=".75" stroke-width="1.3" stroke-dasharray="' + f2(c * .62) + ' ' + f2(c * .2) + ' 3 ' + f2(c * .2) + '"/></svg>' +
      '<svg class="rda-spin rda-r2" viewBox="0 0 ' + sz + ' ' + sz + '"><circle cx="' + c + '" cy="' + c + '" r="' + f2(c * .56) + '" fill="none" stroke="#22D3EE" stroke-opacity=".55" stroke-width="1" stroke-dasharray="2 5"/></svg>' +
      '<div class="rda-dial-c">' + center + '</div></div>';
  }

  /* ═════════ capa de luz: contadores, medidores, bordes con brillo ═════════ */
  // Los números de estos elementos suben desde 0 hasta su valor (1,2 s). Con movimiento reducido no se tocan.
  function countUp(root) {
    if (isRM() || !root) return;
    const sel = '.rda-px>b,.rda-kx-v,.rda-kc2 .rda-v,.rda-bars b,.rda-hoy>b,.rda-ip b,.rda-s3 b,.rda-rz .rda-m b,.rda-dial-c b,.rda-fl-v,.rda-rxc b,.rda-fl-list b';
    const items = [];
    $$(sel, root).forEach(el => {
      if (el.dataset.cu) return; el.dataset.cu = 1; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) {
        if (n.parentElement.closest('small')) continue; const t = n.nodeValue, parts = []; let last = 0;
        t.replace(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g, (m, off) => { parts.push(t.slice(last, off)); parts.push({ v: +m.replace(/\./g, '').replace(',', '.'), d: (m.split(',')[1] || '').length, g: m.includes('.') }); last = off + m.length; return m; });
        if (parts.length) { parts.push(t.slice(last)); items.push({ n, parts }); }
      }
    });
    if (!items.length) return; const t0 = performance.now(), dur = 1200;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      items.forEach(it => { if (it.n.isConnected) it.n.nodeValue = it.parts.map(p => typeof p === 'string' ? p : (p.v * e).toLocaleString('es-AR', { minimumFractionDigits: p.d, maximumFractionDigits: p.d, useGrouping: p.g })).join(''); });
      if (k < 1) requestAnimationFrame(step);
    };
    items.forEach(it => it.n.nodeValue = it.parts.map(p => typeof p === 'string' ? p : (0).toLocaleString('es-AR', { minimumFractionDigits: p.d, maximumFractionDigits: p.d })).join(''));
    requestAnimationFrame(step);
  }
  // Fuera de pantalla todo queda en pausa (batería del celular).
  const IO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(en => {
    en.target.classList.toggle('rda-idle', !en.isIntersecting);
    $$('svg', en.target).forEach(sv => { try { en.isIntersecting ? sv.unpauseAnimations() : sv.pauseAnimations(); } catch (_) { } });
  }), { rootMargin: '60px' }) : null;
  // Medidor LED bajo cada dato suelto de las listas .rda-s3 y .rda-rz .rda-m.
  function microMeters(root) {
    $$('.rda-s3>div,.rda-rz .rda-m>div', root).forEach(c => {
      if (c.querySelector('.rda-mm')) return; const b = c.querySelector('b'); if (!b) return;
      const t = b.textContent, lab = (c.querySelector('small') || {}).textContent || '', it = (c.querySelector('i') || {}).textContent || '';
      const num = x => { const m = x.match(/[−-]?\d{1,3}(?:\.\d{3})*(?:,\d+)?/); return m ? +m[0].replace('−', '-').replace(/\./g, '').replace(',', '.') : null; };
      let n = 20, lit = 0; const v = num(t), de = t.match(/(\d+)\s+de\s+(\d+)/);
      if (de) { n = +de[2]; lit = +de[1]; }
      else if (/acciones/.test(t)) { lit = Math.round(clamp((num(it) || 0) / 25, 0, 1) * n); }
      else if (/percentil/i.test(lab)) { lit = Math.round(clamp(v / 100, 0, 1) * n); }
      else if (/trimestres/i.test(lab)) { lit = Math.round(clamp(v / 40, 0, 1) * n); }
      else if (v != null) { const a = Math.abs(v); lit = Math.round(clamp(a / (/x/.test(t) ? 40 : a > 50 ? 100 : 50), 0, 1) * n); }
      lit = Math.max(1, lit); const col = b.classList.contains('rda-dn') ? 'var(--danger)' : b.classList.contains('rda-up') ? 'var(--ok)' : 'var(--a,var(--lux))';
      let s = ''; for (let i = 0; i < n; i++) s += '<i class="' + (i < lit - 1 ? 'rda-on' : i === lit - 1 ? 'rda-pk' : '') + '" style="--i:' + i + '"></i>';
      c.insertAdjacentHTML('beforeend', '<span class="rda-mm" style="--n:' + n + ';--mc:' + col + '">' + s + '</span>');
    });
  }
  // Se llama sobre un bloque recién pintado: medidores, brillo que recorre los bordes, pausa fuera de pantalla y contadores.
  function fxBind(root) {
    if (!root) return; microMeters(root);
    $$('.rda-pn,.rda-kc2,.rda-rz,.rda-ip button,.rda-kx', root).forEach(el => { if (!el.querySelector(':scope>i.rda-edge')) el.insertAdjacentHTML('beforeend', '<i class="rda-edge"></i><i class="rda-edge rda-b"></i>'); });
    if (IO) $$('.rda-pn,.rda-kc2,.rda-rz,.rda-kx,.rda-fh,.rda-fr,.rda-vj,.rda-it', root).forEach(el => IO.observe(el));
    countUp(root);
  }
  document.addEventListener('visibilitychange', () => { const r = document.getElementById('rda'); if (r) r.classList.toggle('rda-idle', document.hidden); });

  /* ═════════ descargas y aviso ═════════ */
  function dlSVG(svg, name) {
    if (!svg) return; const s = new XMLSerializer().serializeToString(svg); const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['<?xml version="1.0"?>' + s], { type: 'image/svg+xml' })); a.download = name + '.svg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function dlCSV(rows, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\n')], { type: 'text/csv' })); a.download = name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function toast(t) {
    let d = document.getElementById('rda-toast');
    if (!d) { d = document.createElement('div'); d.id = 'rda-toast'; d.setAttribute('role', 'status'); d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:300;background:#04121C;border:1px solid #1DB954;color:#B7F5CE;font:600 12px var(--mono),monospace;padding:8px 14px;border-radius:8px;box-shadow:0 0 24px -6px #1DB954'; document.body.appendChild(d); }
    d.textContent = t; d.style.display = 'block'; clearTimeout(d._t); d._t = setTimeout(() => d.style.display = 'none', 2200);
  }

  /* ═════════ gráfico de línea HUD (precio / múltiplo) ═════════ */
  // o = { pts:[{v,…}], fy(v,conRotulo?), fx(pt), tip(pt,i), h, pt, scan, c1, c2, bands:{lo,hi,mean}, refs:[{v,c,label,dash,off}], marks:[{i,c}], ext:[{i,l,top}], aria }
  function lineChart(host, o) {
    host.innerHTML = ''; host.classList.add('rda-ch'); if (o.scan) host.classList.add('rda-scan');
    const RM = isRM();
    const W = Math.max(280, host.clientWidth), H = o.h || 260, mob = W < 520, pl = 6, pr = mob ? 50 : 62, pt = o.pt || 16, pb = 24;
    const pts = o.pts, n = pts.length, vals = pts.map(p => p.v).concat((o.refs || []).map(r => r.v)).concat(o.bands ? [o.bands.lo, o.bands.hi] : []);
    let y0 = Math.min(...vals), y1 = Math.max(...vals); const pad = (y1 - y0) * .08 || 1; y0 -= pad; y1 += pad;
    const X_ = i => pl + (W - pl - pr) * i / (n - 1), Y = v => pt + (H - pt - pb) * (1 - (v - y0) / (y1 - y0));
    const id = 'g' + Math.random().toString(36).slice(2, 7), c1 = o.c1 || '#2F80ED', c2 = o.c2 || '#5EA8FF';
    let d = ''; pts.forEach((p, i) => { d += (i ? 'L' : 'M') + X_(i).toFixed(1) + ' ' + Y(p.v).toFixed(1); });
    const area = d + `L${X_(n - 1)} ${H - pb}L${X_(0)} ${H - pb}Z`;
    let g = `<defs><linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="${c1}" stop-opacity=".55"/><stop offset="1" stop-color="${c2}"/></linearGradient>
   <linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c2}" stop-opacity=".26"/><stop offset="1" stop-color="${c2}" stop-opacity="0"/></linearGradient>
   <filter id="${id}f" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
    if (o.bands) {
      const b = o.bands;
      g += `<rect x="${pl}" y="${pt}" width="${W - pl - pr}" height="${Math.max(0, Y(b.hi) - pt)}" fill="rgba(255,59,48,.08)"/>`;
      g += `<rect x="${pl}" y="${Y(b.hi)}" width="${W - pl - pr}" height="${Y(b.lo) - Y(b.hi)}" fill="rgba(245,166,35,.05)"/>`;
      g += `<rect x="${pl}" y="${Y(b.lo)}" width="${W - pl - pr}" height="${Math.max(0, H - pb - Y(b.lo))}" fill="rgba(16,224,124,.08)"/>`;
      g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(b.mean)}" y2="${Y(b.mean)}" stroke="rgba(255,255,255,.55)" stroke-dasharray="2 4"/>`;
      [b.hi, b.lo].forEach(v => g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(255,255,255,.12)"/>`);
    }
    for (let i = 0; i < 4; i++) { const v = y0 + (y1 - y0) * (i + .5) / 4; g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(100,155,220,.07)"/><text x="${W - pr + 8}" y="${Y(v) + 3.5}" fill="#6F83A0" font-size="10">${o.fy(v)}</text>`; }
    const xt = mob ? 3 : 5; for (let i = 0; i < xt; i++) { const ix = Math.round((n - 1) * (i + .5) / xt); g += `<text x="${X_(ix)}" y="${H - 6}" fill="#6F83A0" font-size="10" text-anchor="middle">${o.fx(pts[ix])}</text>`; }
    g += `<path d="${area}" fill="url(#${id}a)"/>`;
    g += `<path d="${d}" fill="none" stroke="url(#${id}s)" stroke-width="2.2" stroke-linejoin="round" filter="url(#${id}f)" pathLength="1" class="rda-draw"/>`;
    if (!RM && o.scan) { g += `<path d="${d}" fill="none" stroke="#E6FDFF" stroke-width="2.6" stroke-linecap="round" pathLength="1" class="rda-pulse-run" filter="url(#${id}f)"/>`; g += `<circle r="4" fill="#fff" filter="url(#${id}f)"><animateMotion dur="1.3s" fill="freeze" calcMode="spline" keyTimes="0;1" keyPoints="0;1" keySplines=".3 .7 .2 1" path="${d}"/></circle>`; }
    (o.refs || []).forEach(r => {
      const y = Y(r.v); g += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" stroke="${r.c}" stroke-width="1.5" stroke-dasharray="${r.dash || '5 4'}" opacity=".9"/>`;
      const tw = r.label.length * 6.3 + 12; g += `<g transform="translate(${pl + 8 + (r.off || 0)},${y - 9})"><rect width="${tw}" height="18" rx="5" fill="rgba(2,5,8,.9)" stroke="${r.c}" stroke-opacity=".6"/><text x="6" y="12.5" fill="${r.c}" font-size="10.5" font-weight="700">${r.label}</text></g>`;
    });
    (o.marks || []).forEach(m => { const x = X_(m.i), y = Y(pts[m.i].v); g += `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="${m.c}" stroke-width="1.5" class="rda-buy"/><circle cx="${x}" cy="${y}" r="4.5" fill="${m.c}" stroke="#020508" stroke-width="2" style="filter:drop-shadow(0 0 6px ${m.c})"/>`; });
    (o.ext || []).forEach(m => { const x = X_(m.i), y = Y(pts[m.i].v); g += `<circle cx="${x}" cy="${y}" r="3" fill="#fff"/><text x="${clamp(x, 60, W - pr - 60)}" y="${m.top ? y - 9 : y + 16}" fill="#EDF4FF" font-size="10" font-weight="600" text-anchor="middle">${m.l}</text>`; });
    const last = pts[n - 1], ly = Y(last.v);
    g += `<circle cx="${X_(n - 1)}" cy="${ly}" r="5" fill="none" stroke="${c2}" stroke-width="1.5" class="rda-buy"/><circle cx="${X_(n - 1)}" cy="${ly}" r="4" fill="${c2}" style="filter:drop-shadow(0 0 8px ${c2})"/><g transform="translate(${W - pr + 3},${ly - 10})"><rect width="${pr - 3}" height="20" rx="5" fill="${c2}"/><text x="${(pr - 3) / 2}" y="14" text-anchor="middle" fill="#04121C" font-size="10.5" font-weight="800">${o.fy(last.v, 1)}</text></g>`;
    g += `<g class="rda-hov" style="display:none"><line y1="${pt}" y2="${H - pb}" stroke="rgba(255,255,255,.45)" stroke-dasharray="3 3"/><circle r="5" fill="#020508" stroke="#fff" stroke-width="2"/></g>`;
    g += `<rect class="rda-hit" x="${pl}" y="0" width="${W - pl - pr}" height="${H}" fill="transparent"/>`;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.aria || 'gráfico')}">${g}</svg><div class="rda-tip"></div>`;
    const sv = $('svg', host), hv = $('.rda-hov', sv), tip = $('.rda-tip', host), hit = $('.rda-hit', sv);
    const move = ev => {
      const r = sv.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width; const i = clamp(Math.round((x - pl) / (W - pl - pr) * (n - 1)), 0, n - 1);
      const px = X_(i), py = Y(pts[i].v); hv.style.display = ''; $('line', hv).setAttribute('x1', px); $('line', hv).setAttribute('x2', px); $('circle', hv).setAttribute('cx', px); $('circle', hv).setAttribute('cy', py);
      tip.innerHTML = o.tip(pts[i], i); tip.style.display = 'block'; const tw = tip.offsetWidth; tip.style.left = clamp(px * r.width / W - tw / 2, 0, r.width - tw) + 'px'; tip.style.top = Math.max(0, py * r.height / H - tip.offsetHeight - 14) + 'px';
    };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { hv.style.display = 'none'; tip.style.display = 'none'; });
  }

  /* ═════════ gráfico de precio con varias series y regla de medición ═════════ */
  // o = { series:[{v:[…], c}], dates:[Date], fy(v), tip(i), h, intr, refs, marks:[{i,c}], onMeas(par|null), meas:[i0,i1] }
  // La primera serie es la principal; las demás se dibujan debajo. Arrastrar sobre el gráfico mide un tramo (onMeas); meas lo restituye.
  function multiLine(host, o) {
    host.innerHTML = ''; host.classList.add('rda-ch', 'rda-scan');
    const RM = isRM();
    const W = Math.max(280, host.clientWidth), H = o.h || 250, mob = W < 520, pl = 6, pr = mob ? 56 : 70, pt = 16, pb = 24, n = o.dates.length;
    const vals = o.series.flatMap(s => s.v.filter(v => v != null)).concat((o.refs || []).map(r => r.v)); let y0 = Math.min(...vals), y1 = Math.max(...vals); const pad = (y1 - y0) * .08 || 1; y0 -= pad; y1 += pad;
    const X_ = i => pl + (W - pl - pr) * i / (n - 1), Y = v => pt + (H - pt - pb) * (1 - (v - y0) / (y1 - y0)), id = uid();
    const path = s => { let d = '', st = 0; s.v.forEach((v, i) => { if (v == null) return; d += (st++ ? 'L' : 'M') + f2(X_(i + (n - s.v.length))) + ' ' + f2(Y(v)); }); return d; };
    let g = `<defs><linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5EA8FF" stop-opacity=".28"/><stop offset="1" stop-color="#5EA8FF" stop-opacity="0"/></linearGradient><linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="#2F80ED"/><stop offset="1" stop-color="#9CF3FF"/></linearGradient>${glowF(id + 'f', 2.6)}</defs>`;
    for (let i = 0; i < 4; i++) { const v = y0 + (y1 - y0) * (i + .5) / 4; g += `<line x1="${pl}" x2="${W - pr}" y1="${f2(Y(v))}" y2="${f2(Y(v))}" stroke="rgba(100,155,220,.07)"/><text x="${W - pr + 6}" y="${f2(Y(v) + 3.5)}" fill="#6F83A0" font-size="10">${o.fy(v)}</text>`; }
    const xt = mob ? 3 : 5; for (let i = 0; i < xt; i++) { const ix = Math.round((n - 1) * (i + .5) / xt), d = o.dates[ix]; g += `<text x="${f2(X_(ix))}" y="${H - 6}" fill="#6F83A0" font-size="10" text-anchor="middle">${o.intr ? fds(d) + ' ' + d.getHours() + 'h' : MES[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2)}</text>`; }
    if (o.series.some(s => s.v.some(v => v < 0)) && y0 < 0 && y1 > 0) g += `<line x1="${pl}" x2="${W - pr}" y1="${f2(Y(0))}" y2="${f2(Y(0))}" stroke="rgba(255,255,255,.3)"/>`;
    g += `<rect class="rda-msr" x="0" y="${pt}" width="0" height="${H - pt - pb}" fill="rgba(29,185,84,.12)" stroke="rgba(29,185,84,.6)" stroke-dasharray="3 3" style="display:none"/>`;
    const m = o.series[0], md = path(m);
    g += `<path d="${md}L${f2(X_(n - 1))} ${H - pb}L${f2(X_(0))} ${H - pb}Z" fill="url(#${id}a)"/>`;
    o.series.slice(1).forEach(s => g += `<path d="${path(s)}" fill="none" stroke="${s.c}" stroke-width="1.8" filter="url(#${id}f)" pathLength="1" class="rda-draw"/>`);
    g += `<path d="${md}" fill="none" stroke="url(#${id}s)" stroke-width="2.2" stroke-linejoin="round" filter="url(#${id}f)" pathLength="1" class="rda-draw"/>`;
    if (!RM) g += `<path d="${md}" fill="none" stroke="#E6FDFF" stroke-width="2.6" stroke-linecap="round" pathLength="1" class="rda-pulse-run" filter="url(#${id}f)"/>`;
    (o.refs || []).forEach(r => { const y = Y(r.v); g += `<line x1="${pl}" x2="${W - pr}" y1="${f2(y)}" y2="${f2(y)}" stroke="${r.c}" stroke-width="1.5" stroke-dasharray="${r.dash || '5 4'}" opacity=".9"/>`; const tw = r.label.length * 6.3 + 12; g += `<g transform="translate(${pl + 8 + (r.off || 0)},${f2(y - 9)})"><rect width="${tw}" height="18" rx="5" fill="rgba(2,5,8,.9)" stroke="${r.c}" stroke-opacity=".6"/><text x="6" y="12.5" fill="${r.c}" font-size="10.5" font-weight="700">${r.label}</text></g>`; });
    (o.marks || []).forEach(k => { const x = X_(k.i), y = Y(m.v[k.i]); g += `<circle cx="${f2(x)}" cy="${f2(y)}" r="5" fill="none" stroke="${k.c}" stroke-width="1.5" class="rda-buy"/><circle cx="${f2(x)}" cy="${f2(y)}" r="4.5" fill="${k.c}" stroke="#020508" stroke-width="2"/>`; });
    o.series.forEach((s, si) => { const lv = s.v[s.v.length - 1], ly = Y(lv); g += `<circle cx="${f2(X_(n - 1))}" cy="${f2(ly)}" r="4" fill="${s.c}" style="filter:drop-shadow(0 0 8px ${s.c})"/>`; if (!si) g += `<g transform="translate(${W - pr + 3},${f2(ly - 10)})"><rect width="${pr - 3}" height="20" rx="5" fill="${s.c}"/><text x="${(pr - 3) / 2}" y="14" text-anchor="middle" fill="#04121C" font-size="10" font-weight="800">${o.fy(lv)}</text></g>`; });
    g += `<g class="rda-hov" style="display:none"><line y1="${pt}" y2="${H - pb}" stroke="rgba(255,255,255,.45)" stroke-dasharray="3 3"/><circle r="5" fill="#020508" stroke="#fff" stroke-width="2"/></g><rect class="rda-hit" x="${pl}" y="0" width="${W - pl - pr}" height="${H}" fill="transparent" style="cursor:crosshair"/>`;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.aria || 'Gráfico de precio')}">${g}</svg><div class="rda-tip"></div>`;
    const sv = $('svg', host), hv = $('.rda-hov', sv), tip = $('.rda-tip', host), hit = $('.rda-hit', sv), ms = $('.rda-msr', sv); let drag = null;
    const idx = ev => { const r = sv.getBoundingClientRect(); return clamp(Math.round(((ev.clientX - r.left) * W / r.width - pl) / (W - pl - pr) * (n - 1)), 0, n - 1); };
    const showMs = (a, b) => { const x0 = X_(Math.min(a, b)), x1 = X_(Math.max(a, b)); ms.style.display = ''; ms.setAttribute('x', x0); ms.setAttribute('width', Math.max(1, x1 - x0)); };
    const move = ev => {
      const i = idx(ev), r = sv.getBoundingClientRect(), px = X_(i), py = Y(m.v[i]); hv.style.display = ''; $('line', hv).setAttribute('x1', px); $('line', hv).setAttribute('x2', px); $('circle', hv).setAttribute('cx', px); $('circle', hv).setAttribute('cy', py);
      tip.innerHTML = o.tip(i); tip.style.display = 'block'; const tw = tip.offsetWidth; tip.style.left = clamp(px * r.width / W - tw / 2, 0, r.width - tw) + 'px'; tip.style.top = Math.max(0, py * r.height / H - tip.offsetHeight - 14) + 'px'; if (drag != null) showMs(drag, i);
    };
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', ev => { drag = idx(ev); move(ev); });
    hit.addEventListener('pointerup', ev => { const i = idx(ev); if (drag != null && Math.abs(i - drag) > 2) { showMs(drag, i); o.onMeas && o.onMeas([drag, i]); } else { ms.style.display = 'none'; o.onMeas && o.onMeas(null); } drag = null; });
    hit.addEventListener('pointerleave', () => { hv.style.display = 'none'; tip.style.display = 'none'; });
    if (o.meas && o.onMeas && o.meas[1] < n) showMs(o.meas[0], o.meas[1]);
  }

  window.RadarHUD = {
    nf, U, P, Pn, X, MES, fd, fds, clamp, f2, uid, esc,
    sw, swInit, ddHTML, ddInit, info, srcl, PEND,
    glowF, sector, ledArc, holoDial,
    countUp, microMeters, fxBind, dlSVG, dlCSV, toast, lineChart, multiLine,
    get RM() { return isRM(); }
  };
})();
