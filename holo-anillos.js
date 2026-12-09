// Dona "reactor" de Cartera (Mis tenencias): mismo lenguaje que la dona Holograma de Patrimonio (dona-holograma.js, que NO se toca):
// bloques LED en dos filas, aberración de color, tres anillos que giran, encendido con parpadeo y etiquetas con línea guía.
// Suma: valores que se transforman (el filtro y el modo animan), corona de resultado (una barra radial por bloque: verde si la
// posición gana, roja si pierde, alto proporcional al %; sin precio de compra no hay barra) y marcas de escala por dentro.
// API: HoloAnillos.create({ canvas, centroLbl, centroNum, centroSub, fmt, pct, maxR, corona, glow, sinEntrada, onTarget })
//   → { setRings(spec, opt), select(ri, id), setCorona(on), destroy(), estado }
//   spec = [{ NC, r0, r1, rows, labels, lmin, inPct, items:[{ id, label, value, rgb:[r,g,b], res:%|null, lsub, lcol, sub }] }]
// Rendimiento: un solo requestAnimationFrame a ~30 fps; se detiene con la pestaña oculta o fuera de pantalla. Con
// prefers-reduced-motion dibuja un cuadro estático.
(function () {
  'use strict';
  const TAU = Math.PI * 2, START = -Math.PI / 2;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const hash = (x) => { const h = Math.sin(x) * 43758.5453; return h - Math.floor(h); };
  const flick = (u, i) => { if (u <= 0) return 0; if (u >= .7) return 1; return hash(u * 90 + i * 12.9898) > .5 ? 1 : .18; };
  const mqRM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const RM = () => !!(mqRM && mqRM.matches);
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a)})`;
  const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  function hsl(h, s, l) { const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = (t) => { t = (t + 1) % 1; return Math.round(255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p)); }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
  function matiz(hex) { const n = parseInt(String(hex).slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx === mn) return 0; const d = mx - mn; const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return h / 6; }
  // Tono de familia: mismo matiz del tipo de activo, corrido unos grados y con brillo alternado (las vecinas se distinguen).
  function tono(hex, k) { const dh = [0, -.03, .03, -.055, .055, -.075][k % 6]; return hsl((matiz(hex) + dh + 1) % 1, .92, [.63, .55, .74, .59, .69, .51][k % 6]); }
  const VERDE = [16, 224, 124], ROJO = [255, 51, 88];

  function create(o) {
    const cv = o.canvas, ctx = cv.getContext('2d'), root = cv.parentElement, fmt = o.fmt, pct = o.pct;
    const st = { t: RM() || o.sinEntrada ? 9.3 : 0, sw: -9, rings: [], hover: null, pinned: null, hAny: 0, cor: o.corona ? 1 : 0, corT: o.corona ? 1 : 0,
      W: 0, H: 0, RO: 0, wide: false, corX: 0, dpr: 1, fs: 10.5, total: 0, barras: {} };
    let raf = 0, last = 0, inView = !('IntersectionObserver' in window), seen = !!o.sinEntrada, fam = 'sans-serif', vivo = true;
    const tip = document.createElement('div'); tip.className = 'nw-dona-tip'; tip.setAttribute('aria-hidden', 'true'); root.appendChild(tip);
    const tgt = () => st.hover || st.pinned;
    const igual = (a, b) => (!a && !b) || (a && b && a.r === b.r && a.id === b.id);
    const canRun = () => vivo && !RM() && !document.hidden && inView && cv.isConnected && st.W > 0;

    function setRings(spec, opt) {
      const anim = opt && opt.anim && !RM() && st.rings.length;
      spec.forEach((sp, ri) => {
        const old = st.rings[ri] ? st.rings[ri].items : [];
        const byId = new Map(old.map((x) => [x.id, x]));
        const merged = sp.items.map((it) => { const p = byId.get(it.id); return Object.assign({}, it, { cur: p && anim ? p.cur : (anim ? 0 : it.value), tgt: it.value, rgb: p && anim ? p.rgb : it.rgb, rgbT: it.rgb, hv: p ? p.hv : 0 }); });
        if (anim) old.forEach((p, k) => { if (sp.items.some((x) => x.id === p.id)) return; const prev = old[k - 1]; const at = prev ? merged.findIndex((x) => x.id === prev.id) + 1 : 0; merged.splice(Math.max(0, at), 0, Object.assign({}, p, { tgt: 0, gone: true })); });
        st.rings[ri] = Object.assign({}, sp, { items: merged, owner: [] });
      });
      st.rings.length = spec.length;
      st.total = spec[0].items.reduce((s, x) => s + x.value, 0);
      st.totalText = opt.totalText; st.centroLbl = opt.centroLbl; st.centroSub = opt.centroSub || '';
      st.hover = null; st.pinned = null;
      if (anim) st.sw = st.t;
      cv.setAttribute('aria-label', (opt.aria || opt.centroLbl) + ' ' + opt.totalText + ': ' + spec[spec.length - 1].items.map((x) => `${x.label} ${pct(x.value / st.total)}`).join(', '));
      layout(true); centro();
      if (!canRun()) { settle(); draw(); } else kick();
    }
    function settle() {
      st.rings.forEach((r) => { r.items = r.items.filter((x) => !x.gone); r.items.forEach((x) => { x.cur = x.tgt; x.rgb = x.rgbT; }); });
      st.cor = st.corT; const lt = litTarget(); st.rings.forEach((r, ri) => r.items.forEach((x) => { x.hv = lt ? lt(ri, x) : 0; })); st.hAny = tgt() ? 1 : 0;
    }
    function owners(r) {
      const tot = r.items.reduce((s, x) => s + Math.max(0, x.cur), 0); r.owner.length = r.NC; if (tot <= 0) { r.owner.fill(-1); return; }
      let acc = 0, k = 0; r.items.forEach((x) => { x.a0 = acc / tot * TAU; acc += Math.max(0, x.cur); x.a1 = acc / tot * TAU; });
      for (let i = 0; i < r.NC; i++) { const a = (i + .5) / r.NC * TAU; while (k < r.items.length - 1 && r.items[k].a1 < a) k++; r.owner[i] = k; }
    }
    function centro() {
      const s = tgt(), it = s ? st.rings[s.r].items.find((x) => x.id === s.id) : null;
      o.centroLbl.textContent = it ? it.label : st.centroLbl;
      const tx = it ? fmt(it.tgt) : st.totalText;
      if (window.cmDescifrar) cmDescifrar(o.centroNum, tx); else o.centroNum.textContent = tx;
      o.centroSub.innerHTML = it ? (it.sub || pct(it.tgt / st.total)) : st.centroSub;
      root.classList.toggle('sel', !!it);
      if (it) root.style.setProperty('--cc', rgba(it.rgbT, 1)); else root.style.removeProperty('--cc');
      if (o.onTarget) o.onTarget(it ? { r: s.r, id: s.id, color: rgba(it.rgbT, 1), fijo: !st.hover } : null);
    }
    const litTarget = () => { const s = tgt(); return s ? (ri, x) => (ri === s.r && x.id === s.id ? 1 : 0) : null; };
    function setSel(s, pin) { const a = tgt(); if (pin) st.pinned = s; else st.hover = s; if (!igual(tgt(), a)) centro(); if (!canRun()) { settle(); draw(); } }

    function layout(force) {
      const W = Math.round(cv.clientWidth); if (!W || (!force && W === st.W)) return;
      fam = (o.centroNum && getComputedStyle(o.centroNum).fontFamily) || fam;
      const corX = o.corona ? .3 : 0, extD = 1.13 + corX, fs = st.fs;
      ctx.save(); let lw = 0;
      st.rings.forEach((r) => { if (!r.labels) return; r.items.forEach((x) => { if (x.gone || x.value / st.total < (r.lmin || 0)) return;
        ctx.font = `600 ${fs * .9}px ${fam}`; let w = ctx.measureText(x.label.toUpperCase()).width; ctx.font = `700 ${fs * 1.3}px ${fam}`; w = Math.max(w, ctx.measureText(pct(.999)).width);
        ctx.font = `500 ${fs}px ${fam}`; w = Math.max(w, ctx.measureText(x.lsub || fmt(x.value)).width); lw = Math.max(lw, w); }); });
      ctx.restore();
      const maxR = o.maxR || 160, roW = (W / 2 - lw - 26) / (1.1 + corX);
      st.wide = st.rings.some((r) => r.labels) && W >= 420 && roW >= Math.min(maxR, W * .2);
      st.RO = Math.max(40, st.wide ? Math.min(maxR, roW) : Math.min(maxR, (W / 2 - 4) / extD));
      st.W = W; st.corX = corX;
      st.H = Math.round(2 * st.RO * extD + (st.wide ? 18 : 6));
      st.dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.style.height = st.H + 'px'; cv.width = Math.round(W * st.dpr); cv.height = Math.round(st.H * st.dpr);
      const inner = st.rings.length ? Math.min(...st.rings.map((r) => r.r0)) : .7;
      root.style.setProperty('--hd', (2 * st.RO * inner * 1.18).toFixed(1) + 'px');
      if (!canRun()) draw();
    }
    function place(r) {   // etiquetas exteriores con línea guía, sin pisarse (mismo criterio que Patrimonio)
      const cx = st.W / 2, cy = st.H / 2, fs = st.fs, R0 = st.RO * (r.r1 + .1 + st.corX * st.cor) + 2;
      const vis = r.items.filter((x) => x.tgt > 0 && (x.a1 - x.a0) > .001 && x.tgt / st.total >= (r.lmin || 0));
      vis.forEach((x) => { const mid = START + (x.a0 + x.a1) / 2; x.side = Math.cos(mid) >= 0 ? 1 : -1; x.p0 = { x: cx + Math.cos(mid) * R0, y: cy + Math.sin(mid) * R0 }; x.ly = x.p0.y; });
      const hBlk = fs * 3.9, lo = fs * 2.2, hi = st.H - fs * 1.8;
      [1, -1].forEach((sd) => {
        const g = vis.filter((x) => x.side === sd).sort((a, b) => a.ly - b.ly);
        g.forEach((x) => { x.ly = clamp(x.ly, lo, hi); });
        for (let i = 1; i < g.length; i++) if (g[i].ly < g[i - 1].ly + hBlk) g[i].ly = g[i - 1].ly + hBlk;
        for (let i = g.length - 1; i >= 0; i--) { const mx = hi - (g.length - 1 - i) * hBlk; if (g[i].ly > mx) g[i].ly = mx; }
        g.forEach((x) => { const dy = x.ly - cy, ch = Math.abs(dy) < R0 ? Math.sqrt(R0 * R0 - dy * dy) : 0; x.ex = cx + sd * (Math.max(Math.abs(x.p0.x - cx), ch) + 8); });
      });
      return vis;
    }

    function draw() {
      const W = st.W, H = st.H; if (!W || !st.rings.length) return;
      const t = st.t, cx = W / 2, cy = H / 2, RO = st.RO, k = Math.min(1.5, RO / 98), hAny = st.hAny;
      ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W, H);
      st.rings.forEach(owners);
      const gl = o.glow || '61,232,255', g = ctx.createRadialGradient(cx, cy, 0, cx, cy, RO * 1.7);
      g.addColorStop(0, `rgba(${gl},.12)`); g.addColorStop(1, `rgba(${gl},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, RO * 1.7, 0, TAU); ctx.fill();
      // los tres anillos que giran de Patrimonio + 40 marcas de escala por dentro (una cada 2,5 %)
      const glob = .96 + .04 * Math.sin(t * 31), ra = flick(t - .15, 3) * glob, rr2 = 1.09 + st.corX * st.cor, inner = Math.min(...st.rings.map((r) => r.r0));
      ctx.save(); ctx.translate(cx, cy); ctx.globalAlpha = ra; ctx.lineWidth = 1.6;
      ctx.rotate(t * .4); ctx.setLineDash([RO * .2, RO * .065]); ctx.strokeStyle = 'rgba(61,232,255,.7)'; ctx.beginPath(); ctx.arc(0, 0, RO * (rr2 - .04), 0, TAU); ctx.stroke();
      ctx.rotate(-t * .95); ctx.lineWidth = 1; ctx.setLineDash([RO * .73, RO * .25, RO * .08, RO * .25]); ctx.strokeStyle = 'rgba(255,106,213,.65)'; ctx.beginPath(); ctx.arc(0, 0, RO * rr2, 0, TAU); ctx.stroke();
      ctx.rotate(t * .25); ctx.setLineDash([3, 6]); ctx.strokeStyle = 'rgba(124,255,178,.5)'; ctx.beginPath(); ctx.arc(0, 0, RO * (inner - .07), 0, TAU); ctx.stroke();
      ctx.restore(); ctx.setLineDash([]);
      ctx.save(); ctx.globalAlpha = ra * .55; ctx.strokeStyle = 'rgba(139,165,192,.8)'; ctx.lineWidth = 1;
      for (let i = 0; i < 40; i++) { const a = START + i / 40 * TAU, r1 = RO * (inner - .025), r0 = r1 - (i % 10 === 0 ? 7 : i % 5 === 0 ? 4.5 : 2.5); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke(); }
      ctx.restore();
      const swu = t - st.sw, glitch = (t % 7 < .12 && t > 2) ? 1 : 0;
      const ab = k * (1.2 + 1.2 * Math.pow(Math.sin(t * 1.3), 2)) + (t < 1.8 ? k * 5 * (1.8 - t) / 1.8 : 0) + (swu >= 0 && swu < .9 ? k * 4 * (1 - swu / .9) : 0) + glitch * k * 5;
      const cells = (r, ri, dx, mode) => {
        const rO0 = RO * r.r1, rI = RO * r.r0, th = rO0 - rI, rows = r.rows || 2, step = TAU / r.NC, gap = Math.min(.011, step * .16);
        for (let i = 0; i < r.NC; i++) {
          const ci = r.owner[i]; if (ci < 0) continue; const x = r.items[ci]; if (x.cur <= 0) continue;
          let f = flick(t - .35 - ri * .2 - i * (1.3 / r.NC), i + ri * 31); if (f <= 0) continue;
          if (swu >= 0) { const u = swu - i * (.5 / r.NC); if (u > 0 && u < .4) f *= hash(u * 70 + i) > .5 ? 1 : .2; }
          const edge = r.owner[(i + 1) % r.NC] !== ci, a0 = START + i * step + gap, a1 = START + (i + 1) * step - (edge ? gap * 2.6 : gap);
          const h = x.hv, rO = rO0 + RO * .06 * h;
          const chase = .78 + .22 * Math.sin(t * 3 - i * .5 * (72 / r.NC)) + (Math.max(0, Math.sin(t * 1.1 - i * .09 * (72 / r.NC))) > .985 ? .5 : 0);
          const base = f * glob * chase * (1 - .7 * hAny * (1 - h));
          for (let row = 0; row < rows; row++) {
            const rOut = row ? rO - th * .63 : rO, rIn = row ? rI : rO - th * .57;
            ctx.beginPath(); ctx.arc(cx + dx, cy, rOut, a0, a1); ctx.arc(cx + dx, cy, rIn, a1, a0, true); ctx.closePath();
            const al = base * (row ? .55 : 1);
            ctx.fillStyle = mode === 0 ? rgba(x.rgb, al) : mode === 1 ? `rgba(255,40,90,${clamp(al * .4)})` : `rgba(40,90,255,${clamp(al * .4)})`;
            ctx.fill();
          }
        }
      };
      ctx.globalCompositeOperation = 'lighter';
      st.rings.forEach((r, ri) => r.items.forEach((x, i) => {   // resplandor de cada porción en tres trazos (sin shadowBlur: cuesta caro en el iPhone)
        if (x.cur <= 0 || x.a1 - x.a0 < .01) return; const th = RO * (r.r1 - r.r0);
        ctx.save(); ctx.strokeStyle = rgba(x.rgb, 1); const ga = flick(t - .9 - ri * .2, i) * (1 - .6 * hAny * (1 - x.hv));
        ctx.beginPath(); ctx.arc(cx, cy, RO * (r.r0 + r.r1) / 2, START + x.a0 + .015, START + x.a1 - .015);
        [[1.5, .045], [1.1, .065], [.7, .09]].forEach(([w, a]) => { ctx.globalAlpha = a * ga; ctx.lineWidth = th * w; ctx.stroke(); }); ctx.restore();
      }));
      st.rings.forEach((r, ri) => { cells(r, ri, -ab, 1); cells(r, ri, ab, 2); });
      ctx.globalCompositeOperation = 'source-over';
      st.rings.forEach((r, ri) => cells(r, ri, 0, 0));
      st.barras = {};
      if (o.corona && st.cor > .01) corona(st.rings[0]);
      st.rings.forEach((r, ri) => { if (r.labels && st.wide) place(r).forEach((x, i) => etiqueta(x, i)); else if (r.inPct) r.items.forEach((x, i) => enAro(r, x, i)); });
    }
    // Corona de resultado: una barra radial por bloque con el % ganado (verde) o perdido (rojo). Alto proporcional al %
    // (la de mayor |%| llega al tope). Sin precio de compra (res null) no hay barra: la posición queda neutra.
    function corona(r) {
      const cx = st.W / 2, cy = st.H / 2, RO = st.RO, t = st.t, base = RO * (r.r1 + .035), L = RO * st.corX * .92, step = TAU / r.NC, rm = RM();
      const mx = Math.max(...r.items.filter((x) => x.res != null && !x.gone).map((x) => Math.abs(x.res)), 1e-9);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 0; i < r.NC; i++) {
        const ci = r.owner[i]; if (ci < 0) continue; const x = r.items[ci]; if (x.cur <= 0 || x.res == null || x.gone) continue;
        const f = flick(t - 1.2 - i * .012, i + 5); if (f <= 0) continue;
        const a = START + (i + .5) * step, nominal = Math.max(3, L * Math.abs(x.res) / mx), wob = rm ? 1 : .92 + .08 * Math.sin(t * 5 - i * .7);
        const len = nominal * st.cor * wob * ease((t - 1.2 - i * .01) / .8), col = x.res >= 0 ? VERDE : ROJO;
        if (!st.barras[x.id]) st.barras[x.id] = { color: x.res >= 0 ? 'verde' : 'rojo', alto: nominal * st.cor, ang: a, r0: base };
        const dim = 1 - .7 * st.hAny * (1 - x.hv), r0 = base, r1 = base + len;
        const gr = ctx.createLinearGradient(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        gr.addColorStop(0, rgba(col, .12 * dim * f)); gr.addColorStop(1, rgba(col, .95 * dim * f));
        ctx.strokeStyle = gr; ctx.lineWidth = Math.max(1.5, step * base * .5);
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
        ctx.fillStyle = rgba(col, .35 * dim * f); ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, ctx.lineWidth * 1.3, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    function etiqueta(x, i) {
      const t = st.t, lp = ease((t - 1.1 - i * .15) / .7); if (lp <= 0) return;
      const fs = st.fs, h = x.hv, col = rgba(x.rgb, 1), d = x.side, dim = 1 - .55 * st.hAny * (1 - h);
      const p0 = x.p0, p1 = { x: x.ex, y: x.ly }, p2 = { x: x.ex + d * 8, y: x.ly };
      ctx.save(); ctx.globalAlpha = lp * dim * clamp(x.cur / Math.max(x.tgt, 1)); ctx.strokeStyle = col; ctx.lineWidth = 1 + .8 * h;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y);
      if (lp < .5) ctx.lineTo(p0.x + (p1.x - p0.x) * lp * 2, p0.y + (p1.y - p0.y) * lp * 2); else { const q = (lp - .5) * 2; ctx.lineTo(p1.x, p1.y); ctx.lineTo(p1.x + (p2.x - p1.x) * q, p2.y); }
      ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p0.x, p0.y, 2.2, 0, TAU); ctx.fill();
      ctx.textAlign = d > 0 ? 'left' : 'right'; ctx.textBaseline = 'alphabetic'; const tx = p2.x + d * 3;
      ctx.fillStyle = '#8BA5C0'; ctx.font = `600 ${fs * .9}px ${fam}`; ctx.fillText(x.label.toUpperCase(), tx, x.ly - fs * 1.1);
      ctx.fillStyle = rgba(lerp3(x.rgb, [255, 255, 255], .22), 1); ctx.font = `700 ${fs * 1.3}px ${fam}`; ctx.fillText(pct(x.tgt / st.total), tx, x.ly + fs * .3);
      ctx.fillStyle = x.lcol || '#EDF4FF'; ctx.font = `500 ${fs}px ${fam}`; ctx.fillText(x.lsub || fmt(x.tgt), tx, x.ly + fs * 1.6);
      ctx.restore();
    }
    function enAro(r, x, i) {   // ancho justo (celular): el % va adentro del aro si la porción da
      if (x.cur <= 0 || x.gone) return; const lp = ease((st.t - 1.1 - i * .15) / .7); if (lp <= 0) return;
      const rm = st.RO * (r.r0 + r.r1) / 2, th = st.RO * (r.r1 - r.r0), mid = START + (x.a0 + x.a1) / 2, arc = (x.a1 - x.a0) * rm, fs = st.fs;
      ctx.save(); ctx.font = `700 ${fs}px ${fam}`; const txt = pct(x.tgt / st.total), w = ctx.measureText(txt).width, horiz = Math.abs(Math.cos(mid)) > .5;
      if (arc >= (horiz ? fs * 1.4 : w + 8) && (horiz ? th >= w + 4 : th >= fs + 2)) { ctx.globalAlpha = lp * (1 - .6 * st.hAny * (1 - x.hv)) * clamp(x.cur / x.tgt); ctx.fillStyle = '#02121C'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, st.W / 2 + Math.cos(mid) * rm, st.H / 2 + Math.sin(mid) * rm); }
      ctx.restore();
    }
    function hit(px, py, touch) {
      if (!st.RO) return null;
      const dx = px - st.W / 2, dy = py - st.H / 2, d = Math.hypot(dx, dy) / st.RO, pad = (touch ? 14 : 6) / st.RO;
      let a = Math.atan2(dy, dx) - START; a = ((a % TAU) + TAU) % TAU;
      for (let ri = 0; ri < st.rings.length; ri++) {
        const r = st.rings[ri], lo = r.r0 - pad, hi = r.r1 + pad + (o.corona ? st.corX * st.cor : 0);
        if (d >= lo && d <= hi) { const c = r.owner[Math.min(r.NC - 1, Math.floor(a / TAU * r.NC))]; return c >= 0 && !r.items[c].gone ? { r: ri, id: r.items[c].id } : null; }
      }
      return null;
    }
    const pos = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const onMove = (e) => { if (e.pointerType !== 'mouse') return; const [x, y] = pos(e), h = hit(x, y); cv.style.cursor = h ? 'pointer' : 'default';
      if (h) { const it = st.rings[h.r].items.find((q) => q.id === h.id); tip.textContent = `${it.label}: ${fmt(it.tgt)} · ${pct(it.tgt / st.total)}`; tip.style.display = 'block'; tip.style.left = clamp(x, 60, st.W - 60) + 'px'; tip.style.top = (y - 12) + 'px'; } else tip.style.display = 'none';
      setSel(h, false); };
    const onLeave = (e) => { if (e.pointerType !== 'mouse') return; tip.style.display = 'none'; setSel(null, false); };
    const onDown = (e) => { const [x, y] = pos(e), h = hit(x, y, e.pointerType !== 'mouse'); setSel(h && !igual(h, st.pinned) ? h : null, true); };
    cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerleave', onLeave); cv.addEventListener('pointerdown', onDown);

    function frame(now) {
      raf = 0; if (!canRun()) return;
      const dt = Math.min(.05, (now - last) / 1000); if (dt < .03) { raf = requestAnimationFrame(frame); return; }   // ~30 fps
      last = now; st.t += dt;
      const kk = Math.min(1, dt * 12), kv = Math.min(1, dt * 5.5), lt = litTarget();
      st.rings.forEach((r, ri) => { r.items.forEach((x) => { x.cur += (x.tgt - x.cur) * kv; if (Math.abs(x.tgt - x.cur) < x.tgt * .002 + 1) x.cur = x.tgt; x.rgb = lerp3(x.rgb, x.rgbT, kv); x.hv += ((lt ? lt(ri, x) : 0) - x.hv) * kk; }); r.items = r.items.filter((x) => !(x.gone && x.cur <= 1)); });
      st.hAny += ((tgt() ? 1 : 0) - st.hAny) * kk; st.cor += (st.corT - st.cor) * kv; if (Math.abs(st.corT - st.cor) < .002) st.cor = st.corT;
      draw(); raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && canRun()) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
    const onVis = () => { if (document.hidden) stop(); else kick(); };
    document.addEventListener('visibilitychange', onVis);
    const onRM = () => { if (RM()) { stop(); st.t = 9.3; settle(); draw(); } else kick(); };
    if (mqRM && mqRM.addEventListener) mqRM.addEventListener('change', onRM);
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => { layout(); kick(); }) : null; if (ro) ro.observe(cv);
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
      inView = es[es.length - 1].isIntersecting; if (inView && !seen) { seen = true; if (!RM()) st.t = 0; }
      if (inView) { layout(); kick(); } else stop();
    }) : null; if (io) io.observe(root);

    const api = {
      setRings,
      select(ri, id) { const s = id ? { r: ri, id } : null; setSel(s && igual(s, st.pinned) ? null : s, true); },
      setCorona(on) { st.corT = on ? 1 : 0; if (!canRun()) { settle(); draw(); } else kick(); },
      get estado() { return st; }, get corriendo() { return !!raf; },
      destroy() { vivo = false; stop(); document.removeEventListener('visibilitychange', onVis); if (mqRM && mqRM.removeEventListener) mqRM.removeEventListener('change', onRM); if (ro) ro.disconnect(); if (io) io.disconnect();
        cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerleave', onLeave); cv.removeEventListener('pointerdown', onDown); tip.remove(); if (cv._holo === api) delete cv._holo; },
    };
    cv._holo = api;   // los tests leen el estado dibujado (barras, porciones) desde el canvas
    return api;
  }
  window.HoloAnillos = { create, tono };
})();
