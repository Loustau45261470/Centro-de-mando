'use strict';
// ════════════════════════════════════════════════════════════════════════
// SESIONES (Salud · Entrenamiento) — registro de cualquier entrenamiento con su propósito: pestaña «Sesiones» del overlay.
// Estado: S.sesionesEntreno = [{ id, f, t:'boxeo'|'bjj'|'sprints'|'pesas'|'otro', nom?, min, prop, c:'si'|'medias'|'no',
//   cal(1-5), int(1-10), conc(1-5), sens(1-5), apr:[{id,x,fijo}], uid? (entrada de S.actividadesHechas), crea? (esa entrada
//   la creó la sesión: se desmarca al borrarla), rl? (sesión de rutina de S.routineLog) }]
// Progreso y Semana cuentan actividadesHechas + routineLog: la sesión se cuenta UNA vez porque se refleja en la misma
// entrada del plan (boxeo, BJJ, sprints y las actividades de «otro»); las pesas ya cuentan por su rutina.
// La sesión en curso (borrador) vive en localStorage de este equipo, no va a la nube. Abrir y dibujar no escribe en S.
// Script clásico; prefijo CSS .stx- (sesiones-entreno.css). rutinas.js llama html() y post().
// ════════════════════════════════════════════════════════════════════════
const SesionesUI = (() => {
  const LS = 'cm_sesion_borrador';
  const TIPOS = {
    boxeo: { n: 'Boxeo', col: '#F43F5E', min: 60, clave: 'boxeo' },
    bjj: { n: 'BJJ', col: '#FF7A93', min: 90, clave: 'jiujitsu' },
    sprints: { n: 'Sprints', col: '#FFB3C1', min: 40, clave: 'sprint' },
    pesas: { n: 'Pesas', col: '#E0244C', min: 70 },
    otro: { n: 'Otro', col: '#FDA4AF', min: 45 },
  };
  const OTRAS = ['resistencia', 'fuerza', 'futbol', 'rugby'];   // claves de ACTIVIDADES que se ofrecen en «Otro»
  const IC = {
    boxeo: '<path d="M8 21h8v-3.2l1.6-2.3c.3-.5.4-1 .4-1.6V9a5 5 0 0 0-5-5h-2a5 5 0 0 0-5 5v2.2c0 .5.2 1 .6 1.4L8 14z"/><path d="M5.3 11.5H9a2 2 0 0 0 2-2V8"/><path d="M8 17.8h8"/>',
    bjj: '<path d="M2 10.5h20M2 14h20"/><rect x="9.5" y="8.5" width="5" height="7.5" rx="1"/><path d="M10.5 16l-2.5 5M13.5 16l2.5 5"/>',
    sprints: '<path d="M2.5 7h6M1.5 12h7M2.5 17h6"/><path d="M11.5 5.5L18 12l-6.5 6.5"/><path d="M15.5 5.5L22 12l-6.5 6.5"/>',
    pesas: '<path d="M2.5 10v4M6 7v10M18 7v10M21.5 10v4M6 12h12"/>',
    otro: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v7M8.5 12h7"/>',
  };
  const SER = [
    { k: 'cal', n: 'Qué tan bien salió', max: 5, col: 'var(--s-cal)' },
    { k: 'int', n: 'Intensidad', max: 10, col: 'var(--s-int)' },
    { k: 'conc', n: 'Concentración', max: 5, col: 'var(--s-conc)' },
  ];
  const PAL = { sens: ['agotado', 'pesado', 'normal', 'suelto', 'a tope'], conc: ['disperso', 'a ratos', 'normal', 'enfocado', 'metido del todo'], cal: ['mala', 'floja', 'normal', 'buena', 'excelente'] };
  const CUM = { si: 'cumplido', medias: 'a medias', no: 'no cumplido' };
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const TAU = Math.PI * 2;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clon = o => JSON.parse(JSON.stringify(o));
  const r2 = v => Math.round(v * 100) / 100;
  const coma = v => String(v).replace('.', ',');
  const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const reducido = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const P = () => window.PlanEntreno;
  const hoy = () => getActiveDate();
  const palabra = (k, v) => !v ? 'sin marcar' : k === 'int' ? (v <= 3 ? 'suave' : v <= 6 ? 'moderada' : v <= 8 ? 'dura' : 'al límite') : (PAL[k][v - 1] || '');
  const cells = (lit, n) => Array.from({ length: n }, (_, i) => `<i${i < lit ? ' class="on"' : ''}></i>`).join('');
  const svgIc = t => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[t] || IC.otro}</svg>`;
  const nomT = s => s.t === 'otro' ? (s.nom || 'Otro') : TIPOS[s.t].n;
  const cum = s => CUM[s.c] ? s.c : 'no';

  // ── Fechas ──
  const fecha = iso => new Date(iso + 'T12:00:00');
  const fdc = iso => { const d = fecha(iso); return d.getDate() + '/' + (d.getMonth() + 1); };
  const fd = iso => DIAS[fecha(iso).getDay()] + ' ' + fdc(iso) + (iso.slice(0, 4) !== hoy().slice(0, 4) ? '/' + iso.slice(2, 4) : '');
  const diasAtras = iso => Math.round((fecha(hoy()) - fecha(iso)) / 864e5);
  const ayer = () => { const d = fecha(hoy()); d.setDate(d.getDate() - 1); return localStr(d); };

  // ── Datos (solo lectura) ──
  const todas = () => (Array.isArray(S.sesionesEntreno) ? S.sesionesEntreno : []).filter(s => s && s.id && /^\d{4}-\d{2}-\d{2}$/.test(s.f) && TIPOS[s.t]);
  const byId = id => todas().find(s => String(s.id) === String(id));
  const lista = () => todas().filter(s => F === 'todos' || s.t === F).sort((a, b) => b.f.localeCompare(a.f) || String(b.id).localeCompare(String(a.id)));
  const ult12 = () => lista().slice(0, 12).reverse();
  const otras = id => todas().filter(s => String(s.id) !== String(id));
  const claveDe = s => {
    if (TIPOS[s.t].clave) return TIPOS[s.t].clave;
    if (s.t !== 'otro' || !P()) return null;
    const a = P().ACTIVIDADES.find(x => norm(x.nombre) === norm(s.nom));
    return a ? a.clave : null;
  };
  // Sesiones de rutina de ese día que todavía no tienen una sesión asociada.
  function rutinasDe(f, propia) {
    const usadas = new Set(otras(propia).map(s => s.rl).filter(Boolean)), out = [];
    Object.entries(S.routineLog || {}).forEach(([rid, h]) => (h || []).forEach(e => {
      if (!e || e.date !== f || !e.id || usadas.has(e.id)) return;
      const r = (S.routines || []).find(x => x.id === rid);
      out.push({ rid, e, n: r ? r.name : 'Rutina' });
    }));
    return out;
  }
  function rutinaPorId(rl) {
    for (const [rid, h] of Object.entries(S.routineLog || {})) {
      const e = (h || []).find(x => x && x.id === rl);
      if (e) { const r = (S.routines || []).find(x => x.id === rid); return { rid, e, n: r ? r.name : 'Rutina' }; }
    }
    return null;
  }
  const minRutina = e => e.duration > 0 && e.duration <= 8 * 3600 ? Math.max(1, Math.round(e.duration / 60)) : null;
  // Propósito cargado de antemano en el plan para ese día.
  function propPlan(d, f) {
    if (d.t === 'pesas') {
      const m = S.entrenoPropositos || {};
      const k = Object.keys(m).sort().find(x => x.startsWith(f + '|') && m[x]);
      return k ? String(m[k]) : '';
    }
    const clave = claveDe(d);
    if (!clave) return '';
    const usados = new Set(todas().map(s => s.uid).filter(Boolean)), reg = S.actividadesHechas || {};
    const u = Object.keys(reg).find(k => reg[k] && reg[k].fecha === f && reg[k].clave === clave && reg[k].proposito && !usados.has(k));
    return u ? String(reg[u].proposito) : '';
  }

  // ── Estado de la pantalla (no se guarda en S) ──
  const vacio = () => ({ t: 'bjj', nom: '', min: 90, minTocado: false, prop: '', propTocado: false, f: null, fase: 'antes', inicio: null, c: null, cal: 0, int: 0, conc: 0, sens: 0, apr: [{ x: '', fijo: false }], rl: null });
  function leerBorrador() {
    try {
      const b = JSON.parse(localStorage.getItem(LS) || 'null');
      if (b && TIPOS[b.t] && Array.isArray(b.apr)) return Object.assign(vacio(), b);
    } catch (e) {}
    return vacio();
  }
  let N = null;                  // sesión nueva (o en curso)
  let E = null;                  // edición: { id, orig, base, datos }
  let F = 'todos', FOCO = null, VER = false, ABIERTA = null, NUEVA = null, REL = 0;
  let animar = true, dibujado = null;
  let root = null, io = null, ro = null, visible = false, tic = 0;
  const D = () => E ? E.datos : N;
  const fDe = () => D().f || dibujado || hoy();
  const $ = sel => root && root.querySelector(sel);
  const $$ = sel => root ? [...root.querySelectorAll(sel)] : [];

  function persistir() {
    if (E) return;
    const v = vacio(), limpio = JSON.stringify({ ...N, prop: N.propTocado ? N.prop : '' }) === JSON.stringify(v);
    try { if (limpio) localStorage.removeItem(LS); else localStorage.setItem(LS, JSON.stringify(N)); } catch (e) {}
  }
  function prellenar() {
    const d = D();
    if (E || d.propTocado) return;
    d.prop = propPlan(d, fDe());
  }

  // ── Geometría ──
  const punto = (cx, cy, r, a) => [r2(cx + r * Math.sin(a)), r2(cy - r * Math.cos(a))];
  const arco = (cx, cy, r, a0, a1) => { const p0 = punto(cx, cy, r, a0), p1 = punto(cx, cy, r, a1); return `M${p0[0]} ${p0[1]}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p1[0]} ${p1[1]}`; };
  function suave(p) {
    let d = `M${p[0][0]} ${p[0][1]}`;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += `C${r2(b[0] + (c[0] - a[0]) / 6)} ${r2(b[1] + (c[1] - a[1]) / 6)} ${r2(c[0] - (e[0] - b[0]) / 6)} ${r2(c[1] - (e[1] - b[1]) / 6)} ${c[0]} ${c[1]}`;
    }
    return d;
  }
  function contar(el, anim) {
    const to = +el.dataset.to, dec = +(el.dataset.dec || 0), suf = el.dataset.suf || '';
    const fmt = v => coma(v.toFixed(dec)) + suf;
    if (!anim || reducido()) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const f = t => { const k = Math.max(0, Math.min(1, (t - t0) / 1000)); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if (k < 1 && el.isConnected) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }

  // ══ filtro ══
  function rFiltro() {
    const all = todas();
    if (F !== 'todos' && !all.some(s => s.t === F)) F = 'todos';
    const opts = [['todos', 'Todas']].concat(Object.keys(TIPOS).map(k => [k, k === 'otro' ? 'Otros' : TIPOS[k].n]));
    $('.stx-filtro').innerHTML = opts.map(([k, n]) => {
      const c = k === 'todos' ? all.length : all.filter(s => s.t === k).length;
      if (k !== 'todos' && !c) return '';
      return `<button type="button" class="stx-fb${F === k ? ' on' : ''}" data-f="${k}" aria-pressed="${F === k}" style="--tc:${k === 'todos' ? 'var(--sc)' : TIPOS[k].col}">${k === 'todos' ? '' : svgIc(k)}<span>${n}</span><em>${c}</em></button>`;
    }).join('');
  }

  // ══ medidores ══
  function rKpi(anim) {
    const s = ult12(), n = s.length, si = s.filter(x => x.c === 'si').length, me = s.filter(x => x.c === 'medias').length;
    const seg = TAU / 12;
    let ring = '';
    for (let i = 0; i < 12; i++) { const x = s[i]; ring += `<path class="stx-rg ${x ? 'st-' + cum(x) : 'vac'}" style="--i:${i}" d="${arco(44, 44, 35, i * seg + .08, (i + 1) * seg - .08)}"/>`; }
    const L = lista(), L28 = L.filter(x => { const d = diasAtras(x.f); return d >= 0 && d < 28; }), sem = [0, 0, 0, 0];
    L28.forEach(x => { sem[3 - Math.floor(diasAtras(x.f) / 7)]++; });
    const wk = sem.map((c, w) => `<span>${Array.from({ length: 6 }, (_, k) => { const lit = 5 - k < c; return `<i${lit ? ` class="on" style="--d:${w * 6 + (5 - k)}"` : ''}></i>`; }).join('')}</span>`).join('');
    const hs = Math.round(L28.reduce((a, x) => a + (+x.min || 0), 0) / 6) / 10;
    let spark = '';
    if (n > 1) {
      const mins = s.map(x => +x.min || 0), mx = Math.max(...mins), mn = Math.min(...mins) - 10, W = 120, H = 34;
      const pts = mins.map((v, i) => [r2(2 + i * (W - 4) / (n - 1)), r2(H - 2 - (v - mn) / (mx - mn || 1) * (H - 6))]), d = suave(pts);
      spark = `<svg class="stx-spark" viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="stx-spG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F43F5E" stop-opacity=".3"/><stop offset="1" stop-color="#F43F5E" stop-opacity="0"/></linearGradient></defs>
        <path class="ar" d="${d}L${pts[n - 1][0]} ${H}L${pts[0][0]} ${H}Z"/><path class="ln" pathLength="1" d="${d}"/><circle class="end" cx="${pts[n - 1][0]}" cy="${pts[n - 1][1]}" r="2.4"/></svg>`;
    }
    const prom = a => a.length ? a.reduce((p, x) => p + (+x.cal || 0), 0) / a.length : null;
    const c1 = prom(L28.filter(x => diasAtras(x.f) < 14)), c0 = prom(L28.filter(x => diasAtras(x.f) >= 14));
    const ang = c1 == null ? -90 : -90 + (c1 - 1) / 4 * 180, lit = c1 == null ? 0 : Math.round(c1);
    let med = '';
    for (let i = 0; i < 5; i++) { const a0 = (-90 + i * 36 + 3) * Math.PI / 180, a1 = (-90 + (i + 1) * 36 - 3) * Math.PI / 180; med += `<path class="sg5${i < lit ? ' on' : ''}" style="--i:${i}" d="${arco(48, 50, 40, a0, a1)}"/>`; }
    const dl = c1 != null && c0 != null ? c1 - c0 : null;
    $('.stx-kpis').innerHTML = `
      <div class="stx-tile" data-k="prop" style="--j:0"><span class="stx-lbl">propósitos cumplidos</span>
        <div class="stx-tv"><div class="stx-ring"><svg viewBox="0 0 88 88" aria-hidden="true"><circle class="stx-rg-t" cx="44" cy="44" r="43"/>${ring}</svg><b${n ? ` class="stx-cu" data-to="${Math.round(si / n * 100)}" data-suf="%"` : ''}>${n ? '0%' : '—'}</b></div>
        <span class="stx-sub2">${n ? `${si} de ${n}<br>${me} a medias` : 'sin sesiones'}</span></div></div>
      <div class="stx-tile" data-k="ses" style="--j:1"><span class="stx-lbl">sesiones · 4 semanas</span>
        <div class="stx-tv"><div class="stx-wk" aria-hidden="true">${wk}</div><div class="stx-kcol"><span class="stx-knum stx-cu" data-to="${L28.length}">0</span><span class="stx-sub2">${sem[3]} en los últimos 7 días</span></div></div></div>
      <div class="stx-tile" data-k="horas" style="--j:2"><span class="stx-lbl">horas · 4 semanas</span>
        <div class="stx-tv col"><span class="stx-knum">${L28.length ? `<span class="stx-cu" data-to="${hs}" data-dec="1">0</span><small>h</small>` : '—'}</span>${spark || '<span class="stx-sub2">—</span>'}</div></div>
      <div class="stx-tile" data-k="cal" style="--j:3"><span class="stx-lbl">qué tan bien salió · 2 semanas</span>
        <div class="stx-tv"><svg class="stx-med" viewBox="0 0 96 56" aria-hidden="true">${med}<g class="ag" style="transform:rotate(${r2(ang)}deg)"><line x1="48" y1="50" x2="48" y2="18"/></g><circle class="hub" cx="48" cy="50" r="3.5"/></svg>
        <div class="stx-kcol"><span class="stx-knum">${c1 == null ? '—' : `<span class="stx-cu" data-to="${r2(c1)}" data-dec="1">0</span><small>/5</small>`}</span>
        <span class="stx-delta">${dl == null ? 'sin datos para comparar' : `<b>${dl >= 0 ? '+' : '−'}${coma(Math.abs(dl).toFixed(1))}</b> vs. las 2 semanas previas`}</span></div></div></div>`;
    $$('.stx-kpis .stx-cu').forEach(el => contar(el, anim));
  }

  // ══ evolución (trazo) ══
  function legHTML() {
    const s = ult12(), a = s.slice(-6), b = s.slice(-12, -6);
    const av = (arr, k) => arr.length ? arr.reduce((p, x) => p + (+x[k] || 0), 0) / arr.length : null;
    return SER.map(se => {
      const v = av(a, se.k), v0 = av(b, se.k), d = v != null && v0 != null ? v - v0 : null;
      return `<button type="button" class="stx-lg${FOCO === se.k ? ' on' : ''}" data-k="${se.k}" aria-pressed="${FOCO === se.k}"><span class="stx-lg-sw s-${se.k}"></span>
        <span class="stx-lg-n">${se.n}<small>últimas ${a.length}${d == null ? '' : ` vs. ${b.length} anteriores`}</small></span>
        <span class="stx-lg-v"><b>${v == null ? '—' : coma(v.toFixed(1))}<small>/${se.max}</small></b>${d == null ? '' : `<em>${d >= 0 ? '▲' : '▼'} ${coma(Math.abs(d).toFixed(1))}</em>`}<span class="stx-led" aria-hidden="true">${cells(v ? Math.round(v / se.max * 10) : 0, 10)}</span></span></button>`;
    }).join('');
  }
  const ttHTML = x => `<h4>${esc(nomT(x))} · ${fd(x.f)}</h4><p>«${esc(x.prop || 'sin propósito')}» · ${CUM[cum(x)]}</p>` +
    SER.map(se => `<div class="stx-tt-r"><i style="background:${se.col}"></i><span>${se.n}</span><b>${+x[se.k] || 0} · ${palabra(se.k, x[se.k])}</b></div>`).join('');
  function rEvo(anim) {
    const box = $('.stx-evo-box'), card = $('.stx-evo'), s = ult12(), n = s.length;
    if (!box) return;
    if (FOCO) card.dataset.foco = FOCO; else delete card.dataset.foco;
    if (n < 2) { box.dataset.w = 0; box.innerHTML = '<p class="stx-vacio">Con dos sesiones aparece la evolución.</p>'; return; }
    const W = Math.max(280, Math.round(box.clientWidth || 600)), H = W < 520 ? 210 : 240;
    const L = 6, R = W - 6, T = 14, B = H - 56, PY = H - 34, DY = H - 8;
    const X = i => r2(L + 14 + i * ((R - L - 28) / (n - 1))), Y = f => r2(B - (B - T) * f);
    const pts = k => { const se = SER.find(z => z.k === k); return s.map((x, i) => [X(i), Y((+x[k] || 0) / se.max)]); };
    let g = '';
    [.25, .5, .75, 1].forEach(f => { g += `<line class="gl" x1="${L}" x2="${R}" y1="${Y(f)}" y2="${Y(f)}"/>`; });
    g += `<line class="gb" x1="${L}" x2="${R}" y1="${B}" y2="${B}"/><text x="${R}" y="${Y(1) - 4}" text-anchor="end">máximo</text>`;
    let lines = `<path class="area s-cal" d="${suave(pts('cal'))}L${X(n - 1)} ${B}L${X(0)} ${B}Z"/>`;
    [['conc', 300], ['int', 150], ['cal', 0]].forEach(([k, dl]) => { lines += `<path class="tr s-${k}" pathLength="1" style="--d:${dl}ms" d="${suave(pts(k))}"/>`; });
    const heads = SER.map(se => { const p = pts(se.k)[n - 1]; return `<circle class="hdp s-${se.k}" cx="${p[0]}" cy="${p[1]}" r="3.6"/><circle class="hd s-${se.k}" cx="${p[0]}" cy="${p[1]}" r="3.6"/>`; }).join('');
    let pr = `<line class="pl" x1="${L}" x2="${R}" y1="${PY}" y2="${PY}"/>`;
    s.forEach((x, i) => { pr += `<circle class="pd st-${cum(x)}" style="--i:${i}" cx="${X(i)}" cy="${PY}" r="5"/>`; });
    const paso = n > 8 && W < 520 ? 3 : (n > 8 ? 2 : 1);
    let dt = '', hits = '';
    s.forEach((x, i) => {
      if ((n - 1 - i) % paso === 0) dt += `<text x="${X(i)}" y="${DY}" text-anchor="middle">${fdc(x.f)}</text>`;
      const x0 = i ? (X(i - 1) + X(i)) / 2 : L, x1 = i < n - 1 ? (X(i) + X(i + 1)) / 2 : R;
      hits += `<rect class="hit" data-i="${i}" x="${r2(x0)}" y="${T - 6}" width="${r2(x1 - x0)}" height="${PY + 12 - T}"/>`;
    });
    box.classList.toggle('na', !anim);
    box.innerHTML = `<p class="stx-evo-key"><span><span class="stx-dot st-si"></span>propósito cumplido</span><span><span class="stx-dot st-medias"></span>a medias</span><span><span class="stx-dot st-no"></span>no</span><span>· tocá una sesión para ver el detalle</span></p>
      <div class="stx-evo-wrap"><svg class="stx-evo-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Evolución de las últimas ${n} sesiones">
        <defs><linearGradient id="stx-arG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F43F5E" stop-opacity=".26"/><stop offset="1" stop-color="#F43F5E" stop-opacity="0"/></linearGradient>
        <clipPath id="stx-scC"><rect x="0" y="0" width="${W}" height="${B}"/></clipPath><linearGradient id="stx-scG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F43F5E" stop-opacity="0"/><stop offset=".8" stop-color="#F43F5E" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".18"/></linearGradient></defs>
        ${g}<g clip-path="url(#stx-scC)"><rect class="scan" x="0" y="${T}" width="80" height="${B - T}" style="--w:${W}px"/></g>${lines}${pr}${dt}${heads}
        <line class="cross" x1="0" x2="0" y1="${T - 6}" y2="${PY + 8}" visibility="hidden"/><g class="hl"></g>${hits}</svg>
        <div class="stx-tt" hidden></div></div>
      <div class="stx-leg">${legHTML()}</div>`;
    box.dataset.w = W;
    const svg = box.querySelector('svg'), tt = box.querySelector('.stx-tt'), cross = box.querySelector('.cross'), hl = box.querySelector('.hl');
    const ver = i => {
      const x = s[i], cx = X(i);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      hl.innerHTML = SER.map(se => `<circle cx="${cx}" cy="${Y((+x[se.k] || 0) / se.max)}" r="4.5" fill="${se.k === 'cal' ? '#FFF1F4' : se.k === 'int' ? '#F43F5E' : '#FF9EB0'}"/>`).join('');
      tt.innerHTML = ttHTML(x); tt.hidden = false;
      tt.style.left = Math.min(Math.max(0, cx + (cx > W / 2 ? -216 - 14 : 14)), W - 216) + 'px'; tt.style.top = '8px';
    };
    box.querySelectorAll('.hit').forEach(r => { r.addEventListener('pointerenter', () => ver(+r.dataset.i)); r.addEventListener('pointerdown', () => ver(+r.dataset.i)); });
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { cross.setAttribute('visibility', 'hidden'); hl.innerHTML = ''; tt.hidden = true; } });
  }

  // ══ últimas sesiones ══
  function triHTML(x, j) {
    return `<span class="stx-tri" style="--j:${j % 7}" role="img" aria-label="salió ${+x.cal || 0} de 5, intensidad ${+x.int || 0} de 10, concentración ${+x.conc || 0} de 5">` +
      SER.map(se => `<span class="r-${se.k}">${cells(Math.round((+x[se.k] || 0) / se.max * 10), 10)}</span>`).join('') + '</span>';
  }
  function detHTML(x) {
    const minis = [['sens', 'Sensaciones', 5], ['int', 'Intensidad', 10], ['conc', 'Concentración', 5], ['cal', 'Salió', 5]].map(([k, nm, mx]) =>
      `<div class="stx-mini"><span class="stx-lbl">${nm}</span><b>${k === 'int' && x.int ? +x.int + ' · ' : ''}${palabra(k, x[k])}</b><span class="stx-led kp" aria-hidden="true">${cells(Math.round((+x[k] || 0) / mx * 5), 5)}</span></div>`).join('');
    const apr = (x.apr || []).filter(a => a && a.x);
    const rt = x.rl ? rutinaPorId(x.rl) : null;
    return `<div class="stx-hs-g">${minis}</div><p class="stx-hs-c"><span class="stx-dot st-${cum(x)}"></span>Propósito ${CUM[cum(x)]}</p>
      ${apr.length ? `<ul class="stx-hs-a">${apr.map(a => `<li>${esc(a.x)}</li>`).join('')}</ul>` : '<p class="stx-vacio">Sin aprendizajes anotados.</p>'}
      ${rt ? `<button type="button" class="stx-hs-rut" data-rid="${esc(rt.rid)}" data-rl="${esc(rt.e.id)}">Series y kilos en Rutinas › <b>${esc(rt.n)}</b> · ${+rt.e.sets || 0} series · ${(+rt.e.vol || 0).toLocaleString('es-AR')} kg</button>` : ''}
      <div class="stx-hs-acc"><button type="button" class="stx-chip stx-editar" data-id="${esc(x.id)}">Editar</button><button type="button" class="stx-chip stx-borrar" data-id="${esc(x.id)}">Borrar</button></div>`;
  }
  function rHist() {
    const L = lista(), m = VER ? L : L.slice(0, 6);
    $('.stx-histn').textContent = L.length + (L.length === 1 ? ' sesión' : ' sesiones');
    $('.stx-hist').innerHTML = m.map((x, j) => {
      const ab = ABIERTA === String(x.id);
      return `<li class="stx-hs${ab ? ' open' : ''}${NUEVA === String(x.id) ? ' nuevo' : ''}" data-id="${esc(x.id)}" style="--tc:${TIPOS[x.t].col};--j:${j}">
        <button type="button" class="stx-hs-b" aria-expanded="${ab}">
          <span class="stx-hs-ic">${svgIc(x.t)}</span>
          <span class="stx-hs-m"><span class="stx-hs-t"><b>${esc(nomT(x))}</b><small>${fd(x.f)} · ${+x.min || 0} min</small></span><span class="stx-hs-p">${x.prop ? esc(x.prop) : '<i>sin propósito</i>'}</span></span>
          ${triHTML(x, j)}<span class="stx-dot st-${cum(x)}" title="propósito ${CUM[cum(x)]}"></span></button>
        <div class="stx-hs-d"><div class="stx-hs-in"><div>${detHTML(x)}</div></div></div></li>`;
    }).join('') || `<li class="stx-vacio">${F === 'todos' ? 'Todavía no hay sesiones: cargá la primera.' : 'Todavía no hay sesiones de este tipo.'}</li>`;
    const mb = $('.stx-ver');
    mb.hidden = L.length <= 6; mb.textContent = VER ? 'Ver menos' : 'Ver las ' + L.length;
  }

  // ══ para releer ══
  const aprendizajes = () => { const out = []; lista().forEach(s => (s.apr || []).forEach(a => { if (a && a.x) out.push({ s, a }); })); return out; };
  function rRel() {
    const all = aprendizajes(), fij = all.filter(o => o.a.fijo), pool = fij.length ? fij : all.slice(0, 5), box = $('.stx-rel-box');
    if (!pool.length) { box.innerHTML = ''; return; }
    REL = ((REL % pool.length) + pool.length) % pool.length;
    const o = pool[REL];
    box.innerHTML = `<div class="stx-rel" style="--tc:${TIPOS[o.s.t].col}">
      <div class="stx-rel-h"><span class="stx-lbl">${fij.length ? 'fijados' : 'recientes'} · ${REL + 1} de ${pool.length}</span><span class="stx-rel-nav"><button type="button" data-d="-1" aria-label="Anterior">‹</button><button type="button" data-d="1" aria-label="Siguiente">›</button></span></div>
      <p class="stx-rel-q">${esc(o.a.x)}</p>
      <p class="stx-rel-m">${svgIc(o.s.t)}<span>${esc(nomT(o.s))} · ${fd(o.s.f)} · buscabas «${esc(o.s.prop || 'sin propósito')}»</span></p>
      <div class="stx-rel-bar"><i></i></div></div>`;
    // El paso solo lo da la animación CSS: con la pestaña oculta no corre, así que no queda nada andando de fondo.
    box.querySelector('.stx-rel-bar i').addEventListener('animationend', () => { REL++; rRel(); });
  }
  function rApr() {
    const all = aprendizajes(), ord = [...all.filter(o => o.a.fijo), ...all.filter(o => !o.a.fijo)].slice(0, 8);
    $('.stx-aprn').textContent = all.length + (all.length === 1 ? ' anotado' : ' anotados');
    $('.stx-ap-list').innerHTML = ord.map((o, j) => `<li class="stx-ap${o.a.fijo ? ' fijo' : ''}" style="--tc:${TIPOS[o.s.t].col};--j:${j}"><span class="stx-ap-ic">${svgIc(o.s.t)}</span>
      <span class="stx-ap-t">${esc(o.a.x)}<small>${esc(nomT(o.s))} · ${fd(o.s.f)}</small></span>
      <label class="stx-cas"><span>releer</span><input type="checkbox" data-s="${esc(o.s.id)}" data-a="${esc(o.a.id)}"${o.a.fijo ? ' checked' : ''} aria-label="Fijar para releer"></label></li>`).join('') || '<li class="stx-vacio">Sin aprendizajes todavía.</li>';
    rRel();
  }

  function rDatos(anim) {
    root.classList.toggle('stx-na', !anim);
    rFiltro(); rKpi(anim); rEvo(anim); rHist(); rApr();
  }

  // ══ formulario ══
  function rCuando() {
    const f = fDe(), h = hoy();
    $('.stx-hoytxt').textContent = (f === h ? 'hoy, ' : f === ayer() ? 'ayer, ' : '') + fd(f);
    $$('.stx-dia').forEach(b => { const on = b.dataset.d === 'hoy' ? f === h : f === ayer(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const i = $('.stx-fecha'); i.max = h; if (i.value !== f) i.value = f;
  }
  function rTipos() {
    const d = D();
    $('.stx-tipos').innerHTML = Object.keys(TIPOS).map(k => `<button type="button" class="stx-tp${d.t === k ? ' on' : ''}" data-t="${k}" style="--tc:${TIPOS[k].col}" aria-pressed="${d.t === k}">${svgIc(k)}<span>${k === 'otro' && d.nom ? esc(d.nom) : TIPOS[k].n}</span></button>`).join('');
    $('.stx-otro').hidden = d.t !== 'otro';
    $$('.stx-ot').forEach(b => { const on = norm(b.textContent) === norm(d.nom); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }
  function rDur() {
    const d = D(), lit = Math.min(24, Math.round(d.min / 5));
    $$('.stx-tk').forEach((t, i) => { t.classList.toggle('on', i < lit); t.style.transitionDelay = (i * 12) + 'ms'; });
    $('.stx-durn').textContent = d.min;
    $$('.stx-dm').forEach(b => b.classList.toggle('on', +b.dataset.m === d.min));
  }
  function rSug() {
    const d = D(), prev = todas().filter(s => s.t === d.t && s.prop && (!E || String(s.id) !== E.id) && (d.t !== 'otro' || !d.nom || norm(s.nom) === norm(d.nom)))
      .sort((a, b) => b.f.localeCompare(a.f) || String(b.id).localeCompare(String(a.id)));
    const vistos = new Set(), out = [], pend = prev.find(s => s.c !== 'si');
    if (pend) { out.push(pend); vistos.add(pend.prop); }
    prev.forEach(s => { if (out.length < 3 && !vistos.has(s.prop)) { vistos.add(s.prop); out.push(s); } });
    $('.stx-sug').innerHTML = out.length ? '<span class="stx-lbl">o usá uno anterior</span>' + out.map(s => `<button type="button" class="stx-sg" data-p="${esc(s.prop)}"><span>${esc(s.prop)}</span>${s.c !== 'si' ? `<em>quedó ${s.c === 'medias' ? 'a medias' : 'sin cumplir'}</em>` : '<em></em>'}<i class="stx-dot st-${cum(s)}"></i></button>`).join('') : '';
  }
  function rRutina() {
    const d = D();
    const l = d.t === 'pesas' ? rutinasDe(fDe(), E ? E.id : null) : [];
    const html = l.length ? '<span class="stx-lbl">rutina guardada ese día</span>' + l.map(o => {
      const on = d.rl === o.e.id, m = minRutina(o.e);
      return `<button type="button" class="stx-sg stx-rl${on ? ' on' : ''}" data-rl="${esc(o.e.id)}" aria-pressed="${on}"><span>${esc(o.n)}${m ? ' · ' + m + ' min' : ''} · ${+o.e.sets || 0} series</span><em>${on ? 'asociada' : 'usar'}</em><i class="stx-dot ${on ? 'st-si' : 'st-no'}"></i></button>`;
    }).join('') : '';
    $$('.stx-rut').forEach(el => { el.innerHTML = html; el.hidden = !html || (!!E && !!el.closest('.stx-pd')); });
  }
  function rFase() {
    const d = D(), desp = E ? true : d.fase === 'despues';
    $('.stx-fases').hidden = !!E;
    $('.stx-pa').hidden = !E && desp;
    $('.stx-pd').hidden = !desp;
    $$('.stx-fases button').forEach(b => b.classList.toggle('on', b.dataset.f === (desp ? 'despues' : 'antes')));
    const curso = !E && d.fase === 'curso';
    $('.stx-curso').hidden = !curso;
    $('.stx-emp').hidden = !!E || curso;
    $('.stx-ya').hidden = !!E || curso;
    $('.stx-tit').textContent = E ? 'Editar sesión' : 'Nueva sesión';
    $('.stx-guardar').textContent = E ? 'Guardar cambios' : 'Guardar sesión';
    $('.stx-cancelar').hidden = !E;
    $$('.stx-descartar').forEach(b => { b.hidden = !!E || !d.inicio; });
    const rec = $('.stx-rec');
    rec.hidden = !!E;
    rec.style.setProperty('--tc', TIPOS[d.t].col);
    rec.innerHTML = `${svgIc(d.t)}<div><small>${esc(nomT(d))} · ${d.min} min · tu propósito</small><p>${d.prop.trim() ? '«' + esc(d.prop.trim()) + '»' : 'Sin propósito cargado'}</p></div>`;
    reloj();
  }
  function rEsc(k) {
    const d = D();
    $$(`.stx-esc[data-k="${k}"] button`).forEach((b, i) => { b.style.transitionDelay = reducido() ? '0ms' : (i * 24) + 'ms'; b.classList.toggle('on', i < d[k]); b.setAttribute('aria-pressed', i + 1 === d[k]); });
    const o = $(`.stx-o[data-k="${k}"]`);
    o.textContent = d[k] ? `${d[k]} · ${palabra(k, d[k])}` : 'tocá para marcar';
    o.classList.toggle('nada', !d[k]);
  }
  function rSn() { $$('.stx-sn button').forEach(b => { const on = +b.dataset.v === D().sens; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  function rCm() { $$('.stx-cm button').forEach(b => { const on = b.dataset.c === D().c; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  function rApIn() {
    $('.stx-apin').innerHTML = D().apr.map((a, i) => `<div class="stx-ap-row"><input class="stx-in stx-apx" data-i="${i}" value="${esc(a.x)}" maxlength="140" placeholder="${i ? 'Otro aprendizaje' : 'Qué te llevás de hoy'}" aria-label="Aprendizaje ${i + 1}">
      <label class="stx-cas"><span>releer</span><input type="checkbox" data-i="${i}"${a.fijo ? ' checked' : ''} aria-label="Fijar para releer"></label></div>`).join('');
  }
  function rForm() {
    prellenar();
    rCuando(); rTipos(); rDur(); rSug(); rRutina(); rFase(); ['cal', 'int', 'conc'].forEach(rEsc); rSn(); rCm(); rApIn();
    $('.stx-prop').value = D().prop;
    $('.stx-nom').value = D().nom;
    $('.stx-falta').hidden = true;
  }

  // ══ reloj de la sesión en curso: solo corre con la pestaña a la vista ══
  function pintarReloj() {
    const el = $('.stx-cursot');
    if (!el || !N.inicio) return;
    const s = Math.max(0, Math.floor((Date.now() - N.inicio) / 1000));
    el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function parar() { if (tic) { clearInterval(tic); tic = 0; } }
  function reloj() {
    const va = root && root.isConnected && visible && !document.hidden && !E && N && N.fase === 'curso';
    if (N && N.fase === 'curso') pintarReloj();
    if (!va) { parar(); return; }
    if (!tic) tic = setInterval(() => { if (!root || !root.isConnected) { parar(); return; } pintarReloj(); }, 1000);
  }
  function alDia() {
    if (root && root.isConnected && dibujado !== hoy()) { dibujado = hoy(); rForm(); rDatos(false); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && visible) alDia(); reloj(); });

  // ══ guardar / editar / borrar ══
  // Refleja la sesión en la entrada del plan (S.actividadesHechas) para que Progreso y Semana la cuenten una sola vez.
  function espejar(s, prev) {
    const p = P();
    if (!p) return;
    let reg = S.actividadesHechas || {};
    const clave = claveDe(s);
    if (prev && prev.uid && (claveDe(prev) !== clave || prev.f !== s.f)) {
      if (prev.crea && reg[prev.uid] && !otras(s.id).some(o => o.uid === prev.uid)) reg = p.desmarcarActividad(reg, prev.uid);
      delete s.uid; delete s.crea;
    }
    if (clave) {
      let u = s.uid;
      if (!u) {
        const usados = new Set(otras(s.id).map(o => o.uid).filter(Boolean));
        u = Object.keys(reg).find(k => reg[k] && reg[k].fecha === s.f && reg[k].clave === clave && !usados.has(k));
        if (!u) {
          const plan = p.itemsDelDia(S.planEntreno, s.f).filter(i => i.tipo === 'actividad' && i.clave === clave).map(i => i.franja);
          const franja = [...plan, ...p.FRANJAS].find(f => !usados.has('ah' + s.f + clave + f));
          if (franja) { const r = p.marcarActividad(reg, { fecha: s.f, clave, franja }); reg = r.registro; u = r.uid; s.crea = true; }
        }
        if (u) s.uid = u;
      }
      // Si se desmarcó a mano en el plan, se respeta: la sesión queda y la casilla no vuelve sola.
      if (u && reg[u]) {
        const det = { duracionMin: s.min, intensidad: s.int, concentracion: s.conc * 2 };
        if (s.prop) det.proposito = s.prop;
        else if (prev && prev.prop && reg[u].proposito === prev.prop) det.proposito = null;
        reg = p.detalleActividad(reg, u, det);
      }
    }
    if (reg !== S.actividadesHechas && (S.actividadesHechas || Object.keys(reg).length)) S.actividadesHechas = reg;
  }
  // La sesión en la forma que muestra el formulario (lo que se combina al editar).
  const forma = d => ({ f: d.f, t: d.t, nom: d.t === 'otro' ? (d.nom || '').trim() : '', min: d.min, prop: (d.prop || '').trim(), c: d.c, cal: d.cal, int: d.int, conc: d.conc, sens: d.sens,
    apr: (d.apr || []).filter(a => a && String(a.x || '').trim()).map(a => ({ id: a.id, x: String(a.x).trim(), fijo: !!a.fijo })), rl: d.rl || null });
  function armar(base, v) {
    const s = Object.assign(base, v);
    s.apr = v.apr.map(a => ({ id: a.id || uid(), x: a.x, fijo: a.fijo }));
    if (s.t === 'otro') s.nom = s.nom || 'Otro'; else delete s.nom;
    if (!s.rl) delete s.rl;
    return s;
  }
  function faltan(d) {
    const f = [];
    if (!d.c) f.push('si se cumplió');
    if (!d.cal) f.push('qué tan bien salió');
    if (!d.int) f.push('intensidad');
    if (!d.conc) f.push('concentración');
    if (!d.sens) f.push('cómo te sentiste');
    return f;
  }
  function despuesDeGuardar() {
    saveState();
    if (typeof renderEntrenamientoResumen === 'function') renderEntrenamientoResumen();
  }
  function guardar() {
    const d = D(), falta = faltan(d), fe = $('.stx-falta');
    if (falta.length) {
      fe.textContent = 'Falta marcar: ' + falta.join(', ') + '.';
      fe.hidden = false; fe.classList.remove('sacude'); void fe.offsetWidth; fe.classList.add('sacude');
      return;
    }
    const f = fDe();
    if (f > hoy()) { showToast('Todavía no es ese día'); return; }
    const v = forma({ ...d, f });
    v.apr.forEach(a => { if (!a.id) a.id = uid(); });
    let s;
    if (E) {
      const a = byId(E.id);
      if (!a) { showToast('Esta sesión se borró en el otro equipo', 5000); return; }
      // Sobre la sesión de ahora va solo lo que se cambió en el formulario (lo del otro equipo no se pisa).
      const prev = clon(a), c = _combinarEdicion(E.orig, forma(a), E.base, v);
      s = armar(clon(a), c);
      espejar(s, prev);
      S.sesionesEntreno = S.sesionesEntreno.map(x => x && String(x.id) === E.id ? s : x);
      E = null;
      ABIERTA = String(s.id);
    } else {
      s = armar({ id: uid() }, v);
      espejar(s, null);
      S.sesionesEntreno = [...(Array.isArray(S.sesionesEntreno) ? S.sesionesEntreno : []), s];
      Object.assign(N, vacio(), { t: N.t, nom: N.nom, min: N.min });
      try { localStorage.removeItem(LS); } catch (e) {}
      ABIERTA = null;
    }
    NUEVA = String(s.id);
    if (F !== 'todos' && F !== s.t) F = 'todos';
    despuesDeGuardar();
    rForm(); rDatos(true);
    showToast('Sesión guardada · propósito ' + CUM[cum(s)]);
  }
  function editar(id) {
    const a = byId(id);
    if (!a) return;
    const v = forma(a);
    E = { id: String(a.id), orig: clon(v), base: clon(v), datos: Object.assign(vacio(), clon(v), { fase: 'despues', propTocado: true, minTocado: true }) };
    if (!E.datos.apr.length) E.datos.apr = [{ x: '', fijo: false }];
    rForm();
    $('.stx-nueva').scrollIntoView({ block: 'start', behavior: reducido() ? 'auto' : 'smooth' });
  }
  function borrar(id) {
    const a = byId(id);
    if (!a || !confirm('¿Borrar esta sesión? Se van sus datos y sus aprendizajes.')) return;
    if (a.uid && a.crea && P() && !otras(a.id).some(o => o.uid === a.uid)) S.actividadesHechas = P().desmarcarActividad(S.actividadesHechas, a.uid);
    S.sesionesEntreno = S.sesionesEntreno.filter(x => !x || String(x.id) !== String(a.id));
    if (E && E.id === String(a.id)) E = null;
    ABIERTA = null;
    despuesDeGuardar();
    rForm(); rDatos(false);
    showToast('Sesión borrada');
  }
  function fijar(sid, aid, si) {
    const s = byId(sid), a = s && (s.apr || []).find(x => String(x.id) === String(aid));
    if (!a) return;
    a.fijo = si;
    saveState(); REL = 0; rHist(); rApr();
    showToast(si ? 'Fijado para releer' : 'Ya no está fijado');
  }

  // ══ eventos ══
  function cambiarFecha(f) {
    const d = D();
    if (!f || f > hoy()) { rCuando(); return; }
    d.f = !E && f === hoy() ? null : f;
    if (d.rl && !rutinasDe(f, E ? E.id : null).some(o => o.e.id === d.rl)) d.rl = null;
    prellenar(); $('.stx-prop').value = d.prop;
    rCuando(); rRutina(); rFase(); persistir();
  }
  // Desde que se anota cómo salió, el borrador queda atado al día que se ve: retomarlo mañana no lo cambia de fecha.
  function anclar() { if (!E && !N.f) N.f = dibujado || hoy(); }
  function alClick(e) {
    const t = e.target;
    let b;
    const d = D();
    if ((b = t.closest('.stx-dia'))) { cambiarFecha(b.dataset.d === 'hoy' ? hoy() : ayer()); return; }
    if ((b = t.closest('.stx-tp'))) {
      d.t = b.dataset.t; d.rl = null;
      if (!d.minTocado) d.min = TIPOS[d.t].min;
      prellenar(); $('.stx-prop').value = d.prop;
      rTipos(); rDur(); rSug(); rRutina(); rFase(); persistir();
      if (d.t === 'otro') $('.stx-nom').focus();
      return;
    }
    if ((b = t.closest('.stx-ot'))) { d.nom = b.textContent; $('.stx-nom').value = d.nom; prellenar(); $('.stx-prop').value = d.prop; rTipos(); rSug(); rFase(); persistir(); return; }
    if ((b = t.closest('.stx-dm'))) { d.min = +b.dataset.m; d.minTocado = true; rDur(); rFase(); persistir(); return; }
    if ((b = t.closest('.stx-pm'))) { d.min = Math.max(5, Math.min(d.min > 240 ? d.min : 240, d.min + +b.dataset.d)); d.minTocado = true; rDur(); rFase(); persistir(); return; }
    if ((b = t.closest('.stx-rl'))) {
      const o = rutinasDe(fDe(), E ? E.id : null).find(x => x.e.id === b.dataset.rl);
      if (!o) return;
      if (d.rl === o.e.id) d.rl = null;
      else {
        d.rl = o.e.id;
        if (o.e.proposito) { d.prop = String(o.e.proposito); d.propTocado = true; }
        if (CUM[o.e.cumplido]) d.c = o.e.cumplido;
        const m = minRutina(o.e);
        if (m) { d.min = m; d.minTocado = true; }
      }
      $('.stx-prop').value = d.prop;
      rDur(); rRutina(); rCm(); rFase(); persistir(); return;
    }
    if ((b = t.closest('.stx-sg[data-p]'))) { d.prop = b.dataset.p; d.propTocado = true; $('.stx-prop').value = d.prop; rFase(); persistir(); return; }
    if (t.closest('.stx-emp')) { d.f = hoy(); d.fase = 'curso'; d.inicio = Date.now(); rCuando(); rFase(); persistir(); return; }
    if (t.closest('.stx-fin') || t.closest('.stx-ya')) { d.fase = 'despues'; rFase(); persistir(); return; }
    if ((b = t.closest('.stx-fases button'))) {
      d.fase = b.dataset.f === 'despues' ? 'despues' : d.inicio ? 'curso' : 'antes';
      rFase(); persistir(); return;
    }
    if (t.closest('.stx-descartar')) {
      if (!confirm('¿Descartar la sesión en curso? No se guarda nada.')) return;
      Object.assign(N, vacio()); persistir(); rForm(); return;
    }
    if ((b = t.closest('.stx-cm button'))) { d.c = b.dataset.c; anclar(); rCm(); persistir(); return; }
    if ((b = t.closest('.stx-esc button'))) { const k = b.parentElement.dataset.k; d[k] = +b.dataset.v; anclar(); rEsc(k); persistir(); return; }
    if ((b = t.closest('.stx-sn button'))) { d.sens = +b.dataset.v; anclar(); rSn(); persistir(); return; }
    if (t.closest('.stx-apmas')) { d.apr.push({ x: '', fijo: false }); rApIn(); const ins = $$('.stx-apx'); ins[ins.length - 1].focus(); persistir(); return; }
    if (t.closest('.stx-guardar')) { guardar(); return; }
    if (t.closest('.stx-cancelar')) { E = null; rForm(); return; }
    if ((b = t.closest('.stx-fb'))) { F = b.dataset.f; VER = false; ABIERTA = null; NUEVA = null; REL = 0; rDatos(true); return; }
    if ((b = t.closest('.stx-lg'))) { FOCO = FOCO === b.dataset.k ? null : b.dataset.k; rEvo(false); return; }
    if ((b = t.closest('.stx-hs-b'))) {
      const id = b.parentElement.dataset.id;
      ABIERTA = ABIERTA === id ? null : id;
      $$('.stx-hs').forEach(li => { const open = li.dataset.id === ABIERTA; li.classList.toggle('open', open); li.querySelector('.stx-hs-b').setAttribute('aria-expanded', open); });
      return;
    }
    if ((b = t.closest('.stx-editar'))) { editar(b.dataset.id); return; }
    if ((b = t.closest('.stx-borrar'))) { borrar(b.dataset.id); return; }
    if ((b = t.closest('.stx-hs-rut'))) { setEntTab('historial'); if (window.EntrenoHist) EntrenoHist.abrir(b.dataset.rid, b.dataset.rl); return; }
    if (t.closest('.stx-ver')) { VER = !VER; rHist(); return; }
    if ((b = t.closest('.stx-rel-nav button'))) { REL += +b.dataset.d; rRel(); }
  }
  function alInput(e) {
    const t = e.target, d = D();
    if (t.matches('.stx-prop')) { d.prop = t.value; d.propTocado = true; rFase(); }
    else if (t.matches('.stx-nom')) { d.nom = t.value; prellenar(); $('.stx-prop').value = d.prop; rTipos(); rSug(); rFase(); }
    else if (t.matches('.stx-apx')) d.apr[+t.dataset.i].x = t.value;
    else return;
    persistir();
  }
  function alChange(e) {
    const t = e.target;
    if (t.matches('.stx-fecha')) cambiarFecha(t.value);
    else if (t.matches('.stx-apin .stx-cas input')) { D().apr[+t.dataset.i].fijo = t.checked; persistir(); }
    else if (t.matches('.stx-ap-list .stx-cas input')) fijar(t.dataset.s, t.dataset.a, t.checked);
  }

  // ══ marco ══
  function marco() {
    let ticks = '';
    for (let i = 0; i < 24; i++) { const a = (-135 + i * 270 / 23) * Math.PI / 180, p0 = punto(56, 56, 40, a), p1 = punto(56, 56, 49, a); ticks += `<line class="stx-tk" x1="${p0[0]}" y1="${p0[1]}" x2="${p1[0]}" y2="${p1[1]}"/>`; }
    const otrasAct = (P() ? P().ACTIVIDADES : []).filter(a => OTRAS.includes(a.clave));
    const lerp = t => [168, 0, 30].map((x, i) => Math.round(x + ([255, 143, 163][i] - x) * t));
    const escala = (k, n, lbl) => `<div class="stx-fld"><div class="stx-fld-h"><span class="stx-lbl">${lbl}</span><output class="stx-o nada" data-k="${k}">tocá para marcar</output></div>
      <div class="stx-esc${k === 'cal' ? ' cal' : ''}" data-k="${k}" style="--n:${n}">${Array.from({ length: n }, (_, i) => { const tt = i / (n - 1); return `<button type="button" data-v="${i + 1}" style="--lc:rgb(${lerp(tt).join(',')});--lt:${tt < .45 ? '#fff' : '#16020A'}" aria-label="${lbl}: ${i + 1} de ${n}, ${palabra(k, i + 1)}" aria-pressed="false">${i + 1}</button>`; }).join('')}</div></div>`;
    const sn = PAL.sens.map((w, i) => `<button type="button" data-v="${i + 1}" aria-pressed="false"><span class="bars" aria-hidden="true">${Array.from({ length: 5 }, (_, k) => `<i class="${k <= i ? 'l' : ''}" style="height:${6 + k * 3.5}px"></i>`).join('')}</span>${w}</button>`).join('');
    return `<div class="stx-h"><h2>Sesiones</h2><span>cada sesión con su propósito</span></div>
    <div class="stx-lay"><div class="stx-col">
      <section class="stx-card stx-nueva" aria-label="Nueva sesión">
        <h3 class="stx-title"><span class="stx-tit">Nueva sesión</span><span class="stx-rango stx-hoytxt"></span></h3>
        <div class="stx-cuando"><span class="stx-lbl">¿Cuándo?</span><button type="button" class="stx-chip stx-dia" data-d="hoy">Hoy</button><button type="button" class="stx-chip stx-dia" data-d="ayer">Ayer</button><input type="date" class="stx-in stx-fecha" aria-label="Fecha de la sesión"></div>
        <div class="stx-fases"><button type="button" data-f="antes"><i></i>Antes de empezar</button><button type="button" data-f="despues"><i></i>Al terminar</button></div>
        <div class="stx-pa">
          <div class="stx-fld"><div class="stx-fld-h"><span class="stx-lbl">¿Qué entrenás?</span></div>
            <div class="stx-tipos"></div>
            <div class="stx-otro" hidden><div class="stx-chips">${otrasAct.map(a => `<button type="button" class="stx-chip stx-ot">${esc(a.nombre)}</button>`).join('')}</div>
              <input class="stx-in stx-nom" maxlength="24" placeholder="¿Qué entrenaste? Ej.: natación" aria-label="Nombre del entrenamiento"></div></div>
          <div class="stx-fld"><div class="stx-fld-h"><span class="stx-lbl">¿Cuánto dura?</span></div>
            <div class="stx-dur"><div class="stx-dial"><svg viewBox="0 0 112 112" aria-hidden="true"><g class="rot"><circle cx="56" cy="56" r="54"/></g>${ticks}</svg><div class="stx-dial-ct"><b class="stx-durn"></b><span>minutos</span></div></div>
              <div class="stx-dur-r"><div class="stx-chips">${[30, 45, 60, 75, 90, 120].map(m => `<button type="button" class="stx-chip stx-dm" data-m="${m}">${m}</button>`).join('')}</div>
                <div class="stx-chips"><button type="button" class="stx-chip stx-pm" data-d="-5" aria-label="Cinco minutos menos">−5</button><button type="button" class="stx-chip stx-pm" data-d="5" aria-label="Cinco minutos más">+5</button></div></div></div></div>
          <div class="stx-fld"><div class="stx-fld-h"><label class="stx-lbl" for="stx-prop">Propósito de hoy</label></div>
            <input class="stx-in stx-prop" id="stx-prop" maxlength="500" placeholder="Ej.: salir de la montada sin dar la espalda" autocomplete="off">
            <div class="stx-sug"></div></div>
          <div class="stx-fld stx-rut" hidden></div>
          <div class="stx-acc">
            <div class="stx-curso" hidden><i></i><div><small>en curso</small><b class="stx-cursot">00:00</b></div><button type="button" class="stx-chip stx-fin">Terminé</button></div>
            <button type="button" class="stx-btn-p stx-emp">Empezar</button>
            <button type="button" class="stx-btn-s stx-ya">Ya entrené: cargo todo ahora</button>
            <button type="button" class="stx-mas stx-descartar" hidden>Descartar la sesión en curso</button>
          </div>
        </div>
        <div class="stx-pd" hidden>
          <div class="stx-rec"></div>
          <div class="stx-fld stx-rut" hidden></div>
          <div class="stx-fld"><div class="stx-fld-h"><span class="stx-lbl">¿Se cumplió el propósito?</span></div>
            <div class="stx-cm"><button type="button" data-c="si">Sí<span class="stx-dot st-si"></span></button><button type="button" data-c="medias">A medias<span class="stx-dot st-medias"></span></button><button type="button" data-c="no">No<span class="stx-dot st-no"></span></button></div></div>
          ${escala('cal', 5, '¿Qué tan bien salió?')}${escala('int', 10, 'Intensidad')}${escala('conc', 5, 'Concentración')}
          <div class="stx-fld"><div class="stx-fld-h"><span class="stx-lbl">¿Cómo te sentiste?</span></div><div class="stx-sn">${sn}</div></div>
          <div class="stx-fld"><div class="stx-fld-h"><span class="stx-lbl">Aprendizajes</span></div><div class="stx-apin"></div><button type="button" class="stx-mas stx-apmas">+ otro aprendizaje</button></div>
          <div class="stx-acc"><button type="button" class="stx-btn-p stx-guardar">Guardar sesión</button><button type="button" class="stx-btn-s stx-cancelar" hidden>Cancelar la edición</button><p class="stx-falta" role="alert" hidden></p></div>
        </div>
      </section>
      <section class="stx-card stx-aprc" aria-label="Para releer"><h3 class="stx-title">Para releer <span class="stx-rango stx-aprn"></span></h3><div class="stx-rel-box"></div><ul class="stx-ap-list"></ul></section>
    </div><div class="stx-col">
      <div class="stx-card slim stx-filc"><nav class="stx-filtro" aria-label="Ver por tipo"></nav></div>
      <div class="stx-kpis"></div>
      <section class="stx-card stx-evo" aria-label="Cómo vienen las sesiones"><h3 class="stx-title">Cómo vienen las sesiones</h3><div class="stx-evo-box"></div></section>
      <section class="stx-card stx-histc" aria-label="Últimas sesiones"><h3 class="stx-title">Últimas sesiones <span class="stx-rango stx-histn"></span></h3><ul class="stx-hist"></ul><button type="button" class="stx-ver" hidden></button></section>
    </div></div>`;
  }

  return {
    // El alto anterior se reserva para que un redibujo no salte el scroll.
    html() {
      const h = root && root.isConnected ? root.offsetHeight : 0;
      return `<div class="stx" id="stx-root"${h ? ` style="min-height:${h}px"` : ''}></div>`;
    },
    post() {
      parar();
      if (io) { io.disconnect(); io = null; }
      if (ro) { ro.disconnect(); ro = null; }
      root = document.getElementById('stx-root');
      if (!root) return;
      if (!N) N = leerBorrador();
      if (E && !byId(E.id)) showToast('La sesión que editabas ya no está: se borró en el otro equipo', 5000);
      dibujado = hoy();
      root.innerHTML = marco();
      root.addEventListener('click', alClick);
      root.addEventListener('input', alInput);
      root.addEventListener('change', alChange);
      const anim = animar; animar = false;
      visible = root.getClientRects().length > 0;
      rForm(); rDatos(anim);
      root.style.minHeight = '';
      const r = root;
      if (window.IntersectionObserver) {
        io = new IntersectionObserver(es => { if (r !== root) return; visible = es[es.length - 1].isIntersecting; if (visible) alDia(); reloj(); });
        io.observe(r);
      }
      if (window.ResizeObserver) {
        const box = $('.stx-evo-box');
        ro = new ResizeObserver(es => { const w = Math.round(es[0].contentRect.width); if (w > 0 && +box.dataset.w && Math.abs(Math.max(280, w) - +box.dataset.w) > 4) rEvo(false); });
        ro.observe(box);
      }
    },
    entrar() { animar = true; NUEVA = null; },
  };
})();
window.SesionesUI = SesionesUI;
