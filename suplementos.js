'use strict';
// ════════════════════════════════════════════════════════════════════════
// SUPLEMENTOS (Salud) — misma mecánica que comidas.js: biblioteca + registro por día. Card de adherencia «Matriz LED» y registro en overlay.
// Estado: S.suplementos = { items: [{ id, nombre, unidad, dosis, momentos, dias (lunes = 0), alta, hasta?, archivado?, antes? }],
//                           registro: { 'YYYY-MM-DD': { <momento>: { <id>: { ok, cant } } } } }
// El pasado no se reescribe: antes[fecha] = { momentos, dias } vigentes HASTA esa fecha inclusive (vale la menor clave >= día; si no hay, lo actual).
// Dibujar solo lee: nada crea claves ni ids en S. Scripts clásicos; prefijo CSS .sp- (suplementos.css).
// ════════════════════════════════════════════════════════════════════════
const Suplementos = (() => {
  const MOM = [
    ['despertar', 'Al despertar'], ['desayuno', 'Desayuno'], ['pre', 'Pre-entreno'], ['post', 'Post-entreno'],
    ['almuerzo', 'Almuerzo'], ['cena', 'Cena'], ['dormir', 'Antes de dormir'],
  ].map(([id, label]) => ({ id, label }));
  const UNI = [
    ['g', 'Gramos', 'g', 'g'], ['mg', 'Miligramos', 'mg', 'mg'], ['mcg', 'Microgramos', 'µg', 'µg'], ['UI', 'Unidades internacionales', 'UI', 'UI'],
    ['caps', 'Cápsulas', 'cáps', 'cápsulas'], ['comp', 'Comprimidos', 'comp', 'comprimidos'], ['scoop', 'Scoops', 'scoop', 'scoops'],
    ['ml', 'Mililitros', 'ml', 'ml'], ['gotas', 'Gotas', 'gotas', 'gotas'],
  ].map(([id, l, c, ch]) => ({ id, l, c, ch }));
  const DL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const DN = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const TODOS = [0, 1, 2, 3, 4, 5, 6];
  const ETQ = { c: 'cumplido', p: 'a medias', f: 'no lo tomó', x: 'no le toca', fu: 'todavía no llegó', h: 'en curso' };
  const DEL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

  const $ = id => document.getElementById(id);
  const esc = s => escHtml(s == null ? '' : s);
  const hoy = () => getActiveDate();
  const reducido = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const ms = f => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
  const sumar = (f, n) => new Date(ms(f) + n * 864e5).toISOString().slice(0, 10);
  const dow = f => (new Date(ms(f)).getUTCDay() + 6) % 7;
  const dnum = f => +f.slice(8, 10), mes = f => MESES[+f.slice(5, 7) - 1];
  const num = v => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  const uni = id => UNI.find(u => u.id === id) || { id, l: id || '', c: id || '', ch: id || '' };
  const momLabel = id => (MOM.find(m => m.id === id) || { label: id }).label;
  const esObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

  let tab = 'esta', sel = null, play = true, dibujado = null, bibAbierta = true, editId = null, abierto = null, saveT = null;
  const previo = new Map();   // estado anterior de cada luz, para encender solo la que cambió

  // ── Lectura de S (sin crear nada) ──
  const items = () => (esObj(S.suplementos) && Array.isArray(S.suplementos.items)) ? S.suplementos.items.filter(x => esObj(x) && x.id != null) : [];
  const registro = () => (esObj(S.suplementos) && esObj(S.suplementos.registro)) ? S.suplementos.registro : {};
  const byId = id => items().find(x => String(x.id) === String(id));
  const ent = (ds, m, id) => { const d = registro()[ds]; return (d && d[m] && d[m][id]) || null; };
  const comio = (ds, m, id) => { const e = ent(ds, m, id); return !!(e && e.ok); };
  const usado = id => Object.values(registro()).some(d => Object.values(d || {}).some(b => b && b[id]));
  // Momentos y días que regían ese día.
  function cfg(it, ds) {
    const k = Object.keys(it.antes || {}).filter(x => x >= ds).sort()[0];
    const c = k ? it.antes[k] : it;
    const momentos = (c && c.momentos) || [];
    // Cada equipo sacó un momento distinto y no quedó ninguno: va en el primero, para que no desaparezca del registro sin aviso.
    return { momentos: !k && !momentos.length ? [MOM[0].id] : momentos, dias: (c && c.dias) || [] };
  }
  const enVida = (it, ds) => ds >= it.alta && !(it.hasta && ds > it.hasta);
  function habil(it, ds) { const c = cfg(it, ds); return enVida(it, ds) && c.momentos.length > 0 && c.dias.includes(dow(ds)); }

  // ── Escritura (única que crea claves) ──
  function ensure() {
    if (!esObj(S.suplementos)) S.suplementos = { items: [], registro: {} };
    if (!Array.isArray(S.suplementos.items)) S.suplementos.items = [];
    if (!esObj(S.suplementos.registro)) S.suplementos.registro = {};
    return S.suplementos;
  }
  function escribir(ds, m, id, cambio) {
    const reg = ensure().registro, d = reg[ds] || (reg[ds] = {}), b = d[m] || (d[m] = {}), e = b[id] || (b[id] = { ok: false, cant: null });
    cambio(e);
    if (!e.ok && e.cant == null) delete b[id];   // sin marca ni cantidad: no deja basura
    if (!Object.keys(b).length) delete d[m];
    if (!Object.keys(d).length) delete reg[ds];
  }
  function parseCant(v) {
    const t = String(v == null ? '' : v).trim();
    if (t === '') return null;
    const n = parseDecimal(t);
    return isFinite(n) && n >= 0 ? n : undefined;   // undefined = no es un número válido
  }
  function setCant(ds, m, id, v) { const n = parseCant(v); if (n !== undefined) escribir(ds, m, id, e => { e.cant = n; if (n != null && n > 0) e.ok = true; }); }
  function setOk(ds, m, id, ok) { escribir(ds, m, id, e => { e.ok = !!ok; }); }
  function guardar(ya) { clearTimeout(saveT); if (ya) saveState(); else saveT = setTimeout(saveState, 600); }

  // ── Cálculo ──
  function estado(it, ds) {
    const h = hoy();
    if (ds > h) return 'fu';
    if (!habil(it, ds)) return 'x';
    const moms = cfg(it, ds).momentos, k = moms.filter(m => comio(ds, m, it.id)).length;
    if (k === moms.length) return 'c';
    if (ds === h) return 'h';   // hoy no resta mientras no está completo
    return k ? 'p' : 'f';
  }
  function stats(it, dias) {
    let ok = 0, hab = 0;
    const est = dias.map(ds => { const s = estado(it, ds); if (s === 'c') { ok++; hab++; } else if (s === 'p' || s === 'f') hab++; return s; });
    return { it, ok, hab, est, pct: hab ? ok / hab : null };
  }
  function periodo(t) {
    const h = hoy();
    let dias, label;
    if (t === 'mes') {
      const n = new Date(Date.UTC(+h.slice(0, 4), +h.slice(5, 7), 0)).getUTCDate(), first = h.slice(0, 8) + '01';
      dias = Array.from({ length: n }, (_, i) => sumar(first, i));
      label = `1 – ${n} ${mes(h)}`;
    } else {
      const lunes = sumar(h, -dow(h) - (t === 'pasada' ? 7 : 0));
      dias = TODOS.map(i => sumar(lunes, i));
      label = `${dnum(dias[0])}${mes(dias[0]) !== mes(dias[6]) ? ' ' + mes(dias[0]) : ''} – ${dnum(dias[6])} ${mes(dias[6])}`;
    }
    return { dias, label, mes: t === 'mes' };
  }
  // Los activos que ya estaban dados de alta, más los archivados que tuvieron días en el período.
  function listaDe(per) {
    const fin = per.dias[per.dias.length - 1];
    return items().filter(it => it.alta <= fin).map(it => stats(it, per.dias)).filter(s => !s.it.archivado || s.est.some(e => e !== 'x' && e !== 'fu'));
  }
  // Filas del registro de un día: un archivado se sigue viendo en los días pasados en que estaba activo.
  const visible = (it, ds) => enVida(it, ds) && (!it.archivado || ds < hoy());
  function grupos(ds) {
    return MOM.map(m => ({ m, rows: items().filter(it => visible(it, ds) && cfg(it, ds).momentos.includes(m.id)).map(it => ({ it, hab: habil(it, ds) })) })).filter(g => g.rows.length);
  }
  const tomasDe = ds => grupos(ds).flatMap(g => g.rows.filter(r => r.hab).map(r => ({ m: g.m, it: r.it, e: ent(ds, g.m.id, r.it.id) })));

  // ── Textos ──
  const dosisTxt = it => `${num(it.dosis)} ${uni(it.unidad).c}`;
  const tomasTxt = it => (it.momentos || []).length > 1 ? `${it.momentos.length} tomas` : momLabel((it.momentos || [])[0] || '').toLowerCase();
  const diasTxt = d => d.length === 7 ? 'todos los días' : d.join() === '0,1,2,3,4' ? 'lunes a viernes' : d.join() === '0,1,2,3,4,5' ? 'lunes a sábado' : d.map(i => DL[i]).join(' ');
  const pctTxt = p => p == null ? '—' : Math.round(p * 100) + '%';
  function ledBar(f, n, cls) {
    const on = Math.round((f || 0) * n);
    return `<span class="sp-led ${cls || ''}" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < on ? 'on sp-ign' : ''}" style="--d:${120 + i * 28}ms"></i>`).join('')}</span>`;
  }
  function contar(el, to) {
    if (!el || to == null || reducido()) return;
    const t0 = performance.now();
    const f = t => { const k = Math.max(0, Math.min(1, (t - t0) / 900)); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }
  function jugar(el) {
    if (!el || reducido()) return;
    el.classList.remove('sp-play'); void el.offsetWidth; el.classList.add('sp-play');
    clearTimeout(el._pt); el._pt = setTimeout(() => el.classList.remove('sp-play'), 2200);
  }
  const chispa = el => { el.classList.add('sp-chg'); setTimeout(() => el.classList.remove('sp-chg'), 800); };

  // ── Card de Salud: matriz LED ──
  function lectura(list, per) {
    const l = [], con = list.filter(s => s.hab), h = hoy();
    if (!con.length) l.push('Todavía no hay días para contar en este período.');
    else {
      const mx = Math.max(...con.map(s => s.hab - s.ok));
      if (mx > 0) {
        const q = con.filter(s => s.hab - s.ok === mx).map(s => `<b>${esc(s.it.nombre)}</b>`);
        l.push(`El que más se te escapa: ${q.join(' y ')} (${mx} ${mx === 1 ? 'día' : 'días'} sin completar${q.length > 1 ? ' cada uno' : ''}).`);
        const al = con.filter(s => s.ok === s.hab && s.hab >= 2).map(s => esc(s.it.nombre));
        if (al.length && al.length <= 3) l.push(`Al día: ${al.join(', ')}.`);
      } else l.push('Ningún suplemento quedó sin completar en este período.');
    }
    if (per.dias.includes(h)) { const T = tomasDe(h), k = T.filter(t => t.e && t.e.ok).length; if (T.length) l.push(`Hoy vas ${k} de ${T.length} tomas.`); }
    list.filter(s => !s.hab && !s.it.archivado && s.it.alta >= per.dias[0]).forEach(s => l.push(`<b>${esc(s.it.nombre)}</b> es nuevo: todavía no resta. Cuenta desde el próximo día que te toque.`));
    return l.join(' ');
  }
  function matriz(per, list) {
    const N = per.dias.length, mv = per.mes, hi = per.dias.indexOf(hoy()), dj = mv ? 14 : 45;
    const head = per.dias.map((ds, j) => `<span class="${j === hi ? 'hoy' : ''}">${mv ? (dnum(ds) % 7 === 1 || j === hi ? dnum(ds) : '') : `${DL[j]}<small>${dnum(ds)}</small>`}</span>`).join('');
    const rows = list.map((s, i) => `<div class="sp-mx-row" data-id="${esc(s.it.id)}"><span class="sp-mx-n"><b>${esc(s.it.nombre)}</b><small>${esc(dosisTxt(s.it))} · ${esc(tomasTxt(s.it))}${s.it.archivado ? ' · archivado' : ''}</small></span>
      <div class="sp-mx-c">${s.est.map((e, j) => `<i class="sp-ign sp-st-${e}${j === hi ? ' hoy' : ''}" data-e="${e}" data-k="${esc(s.it.id)}|${per.dias[j]}" style="--d:${j * dj + i * 35}ms" title="${esc(s.it.nombre)} · ${DN[dow(per.dias[j])]} ${dnum(per.dias[j])}: ${ETQ[e]}"></i>`).join('')}</div>
      <span class="sp-mx-p"><b class="${s.pct == null ? 'vacio' : ''}">${s.pct == null ? (s.it.alta >= per.dias[0] ? 'nuevo' : '—') : pctTxt(s.pct)}</b><span class="sp-med"><i style="--w:${s.pct || 0}"></i></span></span></div>`).join('');
    const tot = per.dias.map((ds, j) => {
      let ok = 0, hab = 0;
      list.forEach(s => { const e = s.est[j]; if (e === 'c') { ok++; hab++; } else if (e === 'p' || e === 'f') hab++; });
      return `<i title="${DN[dow(ds)]} ${dnum(ds)}: ${hab ? Math.round(ok / hab * 100) + '%' : 'sin días para contar'}">${hab ? `<u style="--h:${(ok / hab).toFixed(3)};--d:${j * dj + list.length * 35}ms"></u>` : ''}</i>`;
    }).join('');
    const aria = `Matriz de días ${per.label}: ` + list.map(s => `${s.it.nombre} ${pctTxt(s.pct)}`).join(', ');
    return `<div class="sp-mx${mv ? ' mes' : ''}" style="--n:${N}" role="img" aria-label="${esc(aria)}">
      <div class="sp-mx-row sp-mx-h"><span class="sp-mx-n"></span><div class="sp-mx-c">${head}</div><span class="sp-mx-p"></span></div>${rows}
      <div class="sp-mx-row sp-mx-tot"><span class="sp-mx-n"><b>Total del día</b><small>parte de lo que tocaba</small></span><div class="sp-mx-c">${tot}</div><span class="sp-mx-p"></span></div></div>`;
  }
  function renderCard() {
    const card = $('sp-card'); if (!card) return;
    const per = periodo(tab), list = listaDe(per);
    const ok = list.reduce((a, s) => a + s.ok, 0), hab = list.reduce((a, s) => a + s.hab, 0), pct = hab ? Math.round(ok / hab * 100) : null;
    const tabs = [['esta', 'Esta', 'Esta semana'], ['pasada', 'Pasada', 'Semana pasada'], ['mes', 'Mes', 'Este mes']]
      .map(([k, l, t]) => `<button type="button" data-t="${k}" class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" title="${t}" aria-label="${t}" onclick="Suplementos.tab('${k}')">${l}</button>`).join('');
    card.innerHTML = `
      <div class="card-title">💊 Suplementos <span class="sp-tabs" role="group" aria-label="Período">${tabs}</span><small class="sp-rango">${per.label}</small></div>
      <div class="sp-box">
      <div class="sp-k">
        <div class="sp-kpi"><span class="sp-lbl">Días cumplidos</span><span class="sp-big"><b class="sp-kpin">${pct == null ? '—' : pct}</b>${pct == null ? '' : '<small>%</small>'}</span>${ledBar(pct == null ? 0 : pct / 100, 20, 'kp')}<span class="sp-sub2">${hab ? `${ok} de ${hab} días que tocaban` : 'Sin días para contar todavía'}</span></div>
        <div class="sp-lec">${lectura(list, per)}</div>
      </div>
      ${list.length ? matriz(per, list) : '<p class="sp-vacio">Todavía no cargaste suplementos: armá tu biblioteca desde el registro.</p>'}
      <div class="sp-leg"><span><i class="sp-st-c"></i>Cumplido</span><span><i class="sp-st-p"></i>A medias</span><span><i class="sp-st-f"></i>No lo tomó</span><span><i class="sp-st-x"></i>No le toca</span><span><i class="sp-st-h"></i>Hoy, en curso</span></div>
      <p class="sp-nota">Cada suplemento cuenta solo los días que le tocan y que ya pasaron. Hoy entra en la cuenta cuando completás sus tomas.</p>
      </div>
      <button type="button" class="ent-full sp-abrir" onclick="if(window.openSuplementosOverlay)openSuplementosOverlay()">Abrir registro de suplementos <span aria-hidden="true">→</span></button>`;
    card.querySelectorAll('.sp-mx-c > i[data-k]').forEach(el => {
      const antes = previo.get(el.dataset.k);
      if (antes !== undefined && antes !== el.dataset.e && !reducido()) chispa(el);
      previo.set(el.dataset.k, el.dataset.e);
    });
    if (!play) return;
    const entrar = () => { play = false; jugar(card); contar(card.querySelector('.sp-kpin'), pct); };
    if (card.offsetParent !== null) entrar();
    else if (window.IntersectionObserver && !card._io) {   // la pestaña Salud todavía no se vio: anima cuando aparece
      card._io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { card._io.disconnect(); card._io = null; if (play) { play = false; jugar(card); } } });
      card._io.observe(card);
    }
  }

  // ── Registro (overlay) ──
  // El día que se edita es el que se ve en pantalla (igual que _sleepDia / comidas).
  const diaVisto = () => ($('sp-body') && $('sp-body').dataset.dia) || hoy();
  const fillDe = (it, e) => !e || !e.ok ? 0 : e.cant == null ? 1 : Math.min(1, e.cant / it.dosis);
  const claseToma = (it, e) => !e || !e.ok ? '' : (e.cant != null && e.cant < it.dosis ? 'on menos' : 'on');
  function dots7(it, ds) {
    const st = Array.from({ length: 7 }, (_, i) => estado(it, sumar(ds, i - 6)));
    const ok = st.filter(s => s === 'c').length, hab = st.filter(s => s === 'c' || s === 'p' || s === 'f').length;
    return `<span class="sp-d7" role="img" aria-label="Últimos 7 días: ${ok} de ${hab} cumplidos">${st.map(s => `<i class="sp-st-${s}"></i>`).join('')}</span>`;
  }
  function pastillero(ds) {
    const T = tomasDe(ds), C = 60, R = 46, TAU = Math.PI * 2;
    const ids = [...new Set(T.map(t => t.m.id))], G = ids.length, GG = G > 1 ? .16 : 0, tg = .06, slot = T.length ? (TAU - G * GG) / T.length : 0;
    const pt = a => `${(C + R * Math.cos(a)).toFixed(2)} ${(C + R * Math.sin(a)).toFixed(2)}`;
    let a = -Math.PI / 2 + GG / 2, prev = null, paths = '';
    T.forEach((t, i) => {
      if (prev !== null && t.m.id !== prev) a += GG;
      prev = t.m.id;
      const a0 = a + tg / 2, a1 = a + Math.min(slot, TAU - .02) - tg / 2; a += slot;
      paths += `<path class="sp-ps-t sp-ign ${claseToma(t.it, t.e)}" data-t="${t.m.id}|${esc(t.it.id)}" style="--d:${i * 60}ms" d="M${pt(a0)}A${R} ${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}"><title>${esc(t.m.label)} · ${esc(t.it.nombre)}</title></path>`;
    });
    const k = T.filter(t => t.e && t.e.ok).length;
    const leg = ids.map(id => { const ts = T.filter(t => t.m.id === id), kk = ts.filter(t => t.e && t.e.ok).length; return `<span data-m="${id}" class="${kk === ts.length ? 'on' : ''}"><i></i>${momLabel(id)}<b>${kk}/${ts.length}</b></span>`; }).join('');
    return `<div class="sp-ps" id="sp-ps"><div class="sp-ps-fig"><svg viewBox="0 0 120 120" role="img" aria-label="Tomas del día: ${k} de ${T.length}"><g class="sp-ps-tick"><circle cx="60" cy="60" r="57"/></g>${paths}<circle class="sp-ps-in" cx="60" cy="60" r="36"/></svg>
      <div class="sp-ps-ct" aria-hidden="true"><b>${k}/${T.length}</b><span>tomas</span></div></div><div class="sp-ps-leg">${leg || '<span>Sin tomas este día</span>'}</div></div>`;
  }
  function pastilleroVivo(ds) {
    const ps = $('sp-ps'); if (!ps) return;
    ps.querySelectorAll('.sp-ps-t').forEach(p => {
      const [m, id] = p.dataset.t.split('|'), it = byId(id); if (!it) return;
      p.classList.remove('on', 'menos'); const c = claseToma(it, ent(ds, m, id)); if (c) p.classList.add(...c.split(' '));
    });
    const T = tomasDe(ds), k = T.filter(t => t.e && t.e.ok).length;
    ps.querySelector('.sp-ps-ct b').textContent = `${k}/${T.length}`;
    ps.querySelector('svg').setAttribute('aria-label', `Tomas del día: ${k} de ${T.length}`);
    ps.querySelectorAll('.sp-ps-leg span[data-m]').forEach(sp => {
      const ts = T.filter(t => t.m.id === sp.dataset.m), kk = ts.filter(t => t.e && t.e.ok).length, lleno = kk === ts.length;
      if (lleno && !sp.classList.contains('on') && !reducido()) ps.querySelectorAll(`.sp-ps-t[data-t^="${sp.dataset.m}|"]`).forEach(chispa);
      sp.classList.toggle('on', lleno); sp.querySelector('b').textContent = `${kk}/${ts.length}`;
    });
  }
  function diaTxt(ds) {
    const T = tomasDe(ds), k = T.filter(t => t.e && t.e.ok).length;
    return `${ds === hoy() ? 'Hoy' : ds.slice(8, 10) + '/' + ds.slice(5, 7)}: ${k} de ${T.length} tomas`;
  }
  function cuandoTxt(ds) {
    const h = hoy(), f = `${DN[dow(ds)]} ${dnum(ds)} ${mes(ds)}`;
    if (ds === h) return `Hoy<small>${f}</small>`;
    if (ds === sumar(h, -1)) return `Ayer<small>${f}</small>`;
    return `${f[0].toUpperCase() + f.slice(1)}<small>${Math.round((ms(h) - ms(ds)) / 864e5)} días atrás</small>`;
  }
  function cabBloque(ds, g) {
    const n = g.rows.filter(r => r.hab).length, k = g.rows.filter(r => r.hab && comio(ds, g.m.id, r.it.id)).length;
    return `<span><i class="sp-blk-led${n && k === n ? ' on' : ''}"></i>${g.m.label}</span><span class="sp-cnt">${n ? `${k} de ${n}` : 'no toca este día'}</span>`;
  }
  function fila(ds, m, it, hab) {
    const e = ent(ds, m, it.id), on = !!(e && e.ok), f = fillDe(it, e), u = uni(it.unidad);
    return `<div class="sp-row${on ? ' on' : ''}${hab ? '' : ' off'}" data-m="${m}" data-id="${esc(it.id)}">
      <span class="sp-pill${f >= 1 ? ' full' : ''}" style="--f:${f}" aria-hidden="true"></span>
      <span class="sp-nm"><b>${esc(it.nombre)}</b><small>${esc(dosisTxt(it))}${hab ? '' : (ds === hoy() ? ' · hoy no le toca' : ' · ese día no le toca')} ${dots7(it, ds)}</small></span>
      <span class="sp-qty"><input class="sp-cant" type="text" inputmode="decimal" autocomplete="off" value="${montoTxt(e && e.cant)}" placeholder="${num(it.dosis)}" aria-label="Cantidad de ${esc(it.nombre)}, en ${esc(u.l.toLowerCase())}" oninput="Suplementos.cant(this,false)" onchange="Suplementos.cant(this,true)"><span class="sp-u">${esc(u.c)}</span></span>
      <label class="sp-ckw"><input class="sp-ck" type="checkbox" ${on ? 'checked' : ''} aria-label="Tomé ${esc(it.nombre)}" onchange="Suplementos.ok(this)"></label>
    </div>`;
  }
  function bibFila(it) {
    const h = hoy(), p = stats(it, Array.from({ length: 30 }, (_, i) => sumar(h, i - 29))).pct;
    return `<div class="sp-bib-row${it.archivado ? ' arch' : ''}" data-id="${esc(it.id)}">
      <div class="sp-bib-info"><div class="sp-bib-name">${esc(it.nombre)}${it.archivado ? ' <small>(archivado)</small>' : ''}</div><div class="sp-bib-sub">${esc(dosisTxt(it))} por toma · ${esc((it.momentos || []).map(m => momLabel(m).toLowerCase()).join(', '))} · ${diasTxt(it.dias || [])}</div></div>
      <div class="sp-bib-r"><span class="sp-ani" title="Días cumplidos en los últimos 30 días"><svg viewBox="0 0 24 24" aria-hidden="true"><circle class="sp-ani-bg" cx="12" cy="12" r="9.5"/><circle class="sp-ani-v" cx="12" cy="12" r="9.5" pathLength="100" style="--p:${p == null ? 0 : Math.round(p * 100)}"/></svg><b>${pctTxt(p)}</b><small>30 días</small></span>
      <div class="sp-bib-acts"><button type="button" class="sp-ib" title="Editar" aria-label="Editar ${esc(it.nombre)}" onclick="Suplementos.abrir(this.closest('[data-id]').dataset.id)">✎</button>
        <button type="button" class="sp-btn" onclick="Suplementos.archivar(this.closest('[data-id]').dataset.id,${!it.archivado})">${it.archivado ? 'Restaurar' : 'Archivar'}</button>
        ${usado(it.id) ? '' : `<button type="button" class="sp-ib" title="Borrar" aria-label="Borrar ${esc(it.nombre)}" onclick="Suplementos.borrar(this.closest('[data-id]').dataset.id)">${DEL_SVG}</button>`}</div></div>
    </div>`;
  }
  const desdeCuando = () => items().reduce((m, it) => (it.alta && it.alta < m ? it.alta : m), hoy());
  function renderReg() {
    const body = $('sp-body'); if (!body) return;
    const h = hoy(), ds = sel && sel < h ? sel : h, todos = items();
    const bloques = grupos(ds).map(g => `<section class="sp-blk" data-m="${g.m.id}"><h3 class="sp-blk-t">${cabBloque(ds, g)}</h3>${g.rows.map(r => fila(ds, g.m.id, r.it, r.hab)).join('')}</section>`).join('')
      || '<p class="sp-vacio">No hay suplementos activos. Agregá el primero con «+ Suplemento».</p>';
    body.innerHTML = `
      <div class="sp-step"><button type="button" class="sp-sbtn" onclick="Suplementos.mover(-1)" ${ds <= desdeCuando() ? 'disabled' : ''} aria-label="Día anterior">‹</button><b>${cuandoTxt(ds)}</b><button type="button" class="sp-sbtn" onclick="Suplementos.mover(1)" ${ds >= h ? 'disabled' : ''} aria-label="Día siguiente">›</button></div>
      ${pastillero(ds)}
      <div class="sp-dia" id="sp-dia">${diaTxt(ds)}</div>
      ${bloques}
      <div class="sp-foot"><button type="button" class="sp-btn" onclick="Suplementos.abrir(null)">+ Suplemento</button></div>
      <details class="sp-bib"${bibAbierta ? ' open' : ''} ontoggle="Suplementos.bib(this)"><summary>Biblioteca de suplementos (${todos.length})</summary>${todos.map(bibFila).join('') || '<p class="sp-vacio">La biblioteca está vacía. Agregá el primero con «+ Suplemento».</p>'}</details>`;
    body.dataset.dia = ds;
  }
  function render() { dibujado = hoy(); renderCard(); renderReg(); }

  // Al marcar o escribir se actualiza en el lugar: la fila no se redibuja (no roba el foco).
  function vivo(row, era) {
    const { m, id } = row.dataset, ds = diaVisto(), it = byId(id);
    if (!it) return;
    const e = ent(ds, m, id), on = !!(e && e.ok), f = fillDe(it, e);
    row.classList.toggle('on', on);
    row.querySelector('.sp-ck').checked = on;
    const pl = row.querySelector('.sp-pill'); pl.style.setProperty('--f', f); pl.classList.toggle('full', f >= 1);
    if (on && !era && !reducido()) { row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 800); }
    const body = $('sp-body');
    body.querySelectorAll(`.sp-row[data-id="${CSS.escape(id)}"] .sp-d7`).forEach(d => { d.outerHTML = dots7(it, ds); });
    grupos(ds).forEach(g => { const t = body.querySelector(`.sp-blk[data-m="${g.m.id}"] .sp-blk-t`); if (t) t.innerHTML = cabBloque(ds, g); });
    pastilleroVivo(ds);
    $('sp-dia').textContent = diaTxt(ds);
    if (usado(id)) body.querySelectorAll(`.sp-bib-row[data-id="${CSS.escape(id)}"] button[title="Borrar"]`).forEach(b => b.remove());
    renderCard();
  }
  function cant(el, final) {
    const row = el.closest('.sp-row'), ds = diaVisto(), era = comio(ds, row.dataset.m, row.dataset.id);
    setCant(ds, row.dataset.m, row.dataset.id, el.value); vivo(row, era); guardar(final);
  }
  function ok(el) {
    const row = el.closest('.sp-row'), ds = diaVisto(), era = comio(ds, row.dataset.m, row.dataset.id);
    setOk(ds, row.dataset.m, row.dataset.id, el.checked); vivo(row, era); guardar(true);
  }
  function mover(d) {
    const h = hoy(), n = sumar(diaVisto(), d);
    if (n > h || n < desdeCuando()) return;
    sel = n === h ? null : n;
    renderReg(); jugar($('sp-ps'));
  }

  // ── Archivar / restaurar / borrar ──
  function archivar(id, si) {
    const it = byId(id); if (!it) return;
    const h = hoy(), ayer = sumar(h, -1);
    if (si) {
      it.archivado = true;
      it.hasta = MOM.some(m => comio(h, m.id, it.id)) ? h : ayer;   // último día que cuenta
    } else {
      if (it.hasta && it.hasta < ayer) {   // el tramo archivado no cuenta como «no lo tomó»
        const vigente = cfg(it, it.hasta), antes = it.antes || (it.antes = {});
        Object.keys(antes).forEach(k => { if (k >= it.hasta) delete antes[k]; });
        antes[it.hasta] = { momentos: [...vigente.momentos], dias: [...vigente.dias] };
        antes[ayer] = { momentos: [], dias: [] };
      }
      delete it.archivado; delete it.hasta;
    }
    saveState(); render();
    showToast(si ? 'Archivado: deja de aparecer, el historial queda' : 'Restaurado');
  }
  function borrar(id) {
    if (usado(id)) return;   // con historial solo se archiva
    if (!confirm('¿Borrar este suplemento de la biblioteca?')) return;
    ensure().items = S.suplementos.items.filter(x => String(x.id) !== String(id));
    saveState(); render();
  }

  // ── Modal de alta / edición ──
  // Al guardar se aplica solo lo que se cambió en la ventana, sobre el suplemento de ahora (igual que el de alimentos).
  const forma = (nombre, unidad, dosis, momentos, dias) => ({ nombre, unidad, dosis, momentos, dias });
  const deS = a => forma(a.nombre, a.unidad, a.dosis, [...(a.momentos || [])], [...(a.dias || [])]);
  const marcados = caja => [...document.querySelectorAll(`#${caja} .sp-chip[aria-pressed="true"]`)].map(b => b.dataset.v);
  const leer = () => forma($('spNombre').value.trim(), marcados('spUni')[0] || '', parseCant($('spDosis').value), marcados('spMom'), marcados('spDias').map(Number));
  const chips = (lista, puestos) => lista.map(([v, txt, extra]) => `<button type="button" class="sp-chip" data-v="${v}" aria-pressed="${puestos.includes(v)}" ${extra || ''} onclick="Suplementos.chip(this)">${txt}</button>`).join('');
  // Si al combinar quedó sin momentos, la ventana (y la foto de «lo de antes») usa el mismo que muestra el registro.
  const momsDe = a => (a.momentos && a.momentos.length) ? a.momentos : [MOM[0].id];
  function abrir(id) {
    const a = id ? byId(id) : null;
    editId = a ? a.id : null;
    $('spTitulo').textContent = a ? 'Editar suplemento' : 'Nuevo suplemento';
    $('spNombre').value = a ? a.nombre : '';
    $('spDosis').value = a ? montoTxt(a.dosis) : '';
    $('spDosisU').textContent = a ? uni(a.unidad).c + ' por toma' : 'elegí la unidad';
    $('spUni').innerHTML = chips(UNI.map(u => [u.id, u.ch, `title="${u.l}"`]), a ? [a.unidad] : []);
    $('spMom').innerHTML = chips(MOM.map(m => [m.id, m.label]), a ? momsDe(a) : []);
    $('spDias').innerHTML = chips(TODOS.map(i => [i, DL[i], `aria-label="${DN[i]}"`]), a ? a.dias || [] : TODOS);
    abierto = a ? { orig: deS(a), base: leer() } : null;
    openModal('modal-suplemento');
  }
  function chip(b) {
    if (b.parentNode.id !== 'spUni') { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); return; }
    b.parentNode.querySelectorAll('.sp-chip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('spDosisU').textContent = uni(b.dataset.v).c + ' por toma';
  }
  function todosDias() { document.querySelectorAll('#spDias .sp-chip').forEach(b => b.setAttribute('aria-pressed', 'true')); }
  const enOrden = m => MOM.map(x => x.id).filter(x => m.includes(x));
  const mismos = (x, y) => [...x].sort().join() === [...y].sort().join();
  function guardarModal() {
    const v = leer();
    if (!v.nombre) return showToast('Escribí el nombre del suplemento');
    if (!v.unidad) return showToast('Elegí la unidad');
    if (!v.dosis) return showToast('Escribí la dosis por toma');
    if (!v.momentos.length) return showToast('Elegí en qué momentos lo tomás');
    if (!v.dias.length) return showToast('Elegí qué días lo tomás');
    const h = hoy();
    if (editId) {
      const a = byId(editId);
      if (!a) return showToast('Este suplemento se borró en el otro equipo', 5000);
      const c = _combinarEdicion(abierto.orig, deS(a), abierto.base, v);
      if (a.unidad !== c.unidad && usado(a.id) && !confirm('Este suplemento ya tiene registros: las cantidades cargadas van a pasar a leerse en la unidad nueva. ¿Seguir?')) return;
      const momentos = enOrden(c.momentos.length ? c.momentos : v.momentos), dias = [...(c.dias.length ? c.dias : v.dias)].sort((x, y) => x - y);
      if (a.alta < h && !(mismos(momsDe(a), momentos) && mismos(a.dias || [], dias))) {   // lo de antes queda como estaba
        const ayer = sumar(h, -1), antes = a.antes || (a.antes = {});
        if (!antes[ayer]) antes[ayer] = { momentos: [...momsDe(a)], dias: [...(a.dias || [])] };
      }
      Object.assign(a, { nombre: c.nombre, unidad: c.unidad, dosis: c.dosis || v.dosis, momentos, dias });
    } else {
      ensure().items.push({ id: uid(), nombre: v.nombre, unidad: v.unidad, dosis: v.dosis, momentos: enOrden(v.momentos), dias: v.dias, alta: h });
    }
    closeModal('modal-suplemento');
    saveState(); render();
    showToast('Guardado');
  }

  return {
    render, cant, ok, mover, abrir, chip, todosDias, archivar, borrar, guardar: guardarModal,
    tab(k) { tab = k; play = true; renderCard(); },
    bib(el) { bibAbierta = el.open; },
    alAbrir() { sel = null; render(); jugar($('sp-reg-card')); },   // al abrir el registro se arranca en hoy
    cambioDia() { if (dibujado && dibujado !== hoy()) render(); },
  };
})();
window.Suplementos = Suplementos;
