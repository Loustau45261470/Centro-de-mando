'use strict';
// ════════════════════════════════════════════════════════════════════════
// ENTRENO-PROGRESO — pestañas "Progreso" y "Ejercicios" del overlay de Entrenamiento (etapa 4 del rediseño).
// Los NÚMEROS salen de la misma lógica de siempre: entStatsCalc() (rutinas.js) → sesiones, volumen, series, tiempo, músculos, récords.
// Acá solo se arma el HTML (tarjetas HUD, barras LED, gráfico SVG con crosshair) y se conectan los botones.
// Datos que lee (sin escribir nada): S.routineLog, S.exerciseHistory, S.exerciseLibrary, S.actividadesHechas, S.sesionesEntreno.
// Scripts clásicos: se carga después de plan-entreno-ui.js. Prefijo CSS .prg- (bloque en styles.css).
// ════════════════════════════════════════════════════════════════════════
const EntrenoProg = (() => {
  const P = () => window.PlanEntreno;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const coma = n => String(n).replace('.', ',');
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const PERIODOS = [['mes', '1M', '1 mes'], ['trimestre', '3M', '3 meses'], ['semestre', '6M', '6 meses'], ['año', '1A', '1 año']];
  const GRUPOS = [['cardio', 'Cardio'], ['combate', 'Combate'], ['fuerza', 'Fuerza']];
  const MUS_VISIBLES = 6, REC_VISIBLES = 4, CHIPS_VISIBLES = 8, PTS = 10, SEM = 12;

  // Estado de la vista (no se guarda en S)
  let animar = true;       // la próxima pintura descifra los números (al entrar a la pestaña o cambiar de período)
  let mapaAbierto = false; // sección plegable "Mapa muscular"
  let exSel = null;        // libId elegido en "Peso y sensaciones por sesión" (J1)
  let consulta = '';       // buscador de Ejercicios
  let j1Ses = [];          // sesiones del gráfico actual (J1): [{ date, w, reps, med }]
  let j1Tot = 0;           // sesiones totales del ejercicio elegido (el número de sesión que se muestra)
  let j1Sel = -1;          // columna marcada (-1 = la última)
  let j1Play = true;       // la próxima pintura anima (al entrar o cambiar de ejercicio)

  // ── Datos ──
  const hoy = () => getActiveDate();
  function sesionesDe(libId) {   // sesiones con series de un ejercicio, cronológicas (misma fuente que el historial del ejercicio)
    return ((S.exerciseHistory && S.exerciseHistory[libId]) || []).filter(e => e.sets && e.sets.length)
      .slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }
  const mejorPeso = e => Math.max(0, ...e.sets.map(s => s.weight || 0));
  function ejerciciosConHistorial() {   // [{ id, name, n }] por cantidad de sesiones (desc)
    return (S.exerciseLibrary || []).map(l => ({ id: l.id, name: l.name, n: sesionesDe(l.id).length })).filter(x => x.n > 0)
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }
  function entrenosPorSemana() {   // últimas SEM semanas ISO (lunes a domingo), sesiones de rutina por semana, la más vieja primero
    const p = P(), lunes0 = p.lunesDeSemana(p.semanaISO(hoy()));
    const fechas = [];
    Object.values(S.routineLog || {}).forEach(h => (h || []).forEach(e => { if (e && e.date) fechas.push(e.date); }));
    const out = [];
    for (let k = SEM - 1; k >= 0; k--) {
      const ini = p.sumarDias(lunes0, -7 * k), fin = p.sumarDias(ini, 6);
      out.push(fechas.filter(f => f >= ini && f <= fin).length);
    }
    return out;
  }
  // Actividades del plan hechas en el período + detalle (intensidad / concentración) de actividades y de sesiones de gimnasio.
  function actividades(cutoffStr) {
    const p = P(), cuenta = {}, det = { int: [], con: [] }, porClave = {};
    Object.values(p.actividadesCon(S.actividadesHechas, S.sesionesEntreno, S.planEntreno)).forEach(e => {
      if (!e || typeof e !== 'object' || !e.fecha || e.fecha < cutoffStr) return;
      const a = p.ACTIVIDADES.find(x => x.clave === e.clave); if (!a) return;
      cuenta[a.grupo] = (cuenta[a.grupo] || 0) + 1;
      const c = porClave[a.clave] || (porClave[a.clave] = { n: 0, int: [], con: [] });
      c.n++; if (e.intensidad) { c.int.push(e.intensidad); det.int.push(e.intensidad); } if (e.concentracion) { c.con.push(e.concentracion); det.con.push(e.concentracion); }
    });
    const gim = { n: 0, int: [], con: [] };
    Object.values(S.routineLog || {}).forEach(h => (h || []).forEach(e => {
      if (!e || !e.date || e.date < cutoffStr) return;
      gim.n++; if (e.intensidad) { gim.int.push(e.intensidad); det.int.push(e.intensidad); } if (e.concentracion) { gim.con.push(e.concentracion); det.con.push(e.concentracion); }
    }));
    return { cuenta, porClave, gim, det };
  }
  const prom = a => a.length ? coma((a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)) : null;
  const detTxt = c => [prom(c.int) ? 'int ' + prom(c.int) : '', prom(c.con) ? 'conc ' + prom(c.con) : ''].filter(Boolean).join(' · ');

  // ── Progreso ──
  function resumenHtml(c) {
    const stat = (v, l, i) => `<div class="prg-st"><span class="prg-lbl">${l}</span><b class="prg-num" data-i="${i}">${esc(v)}</b></div>`;
    return `<section class="prg-card" id="prg-resumen"><div class="prg-hd"><span class="prg-h">Resumen</span><div class="prg-per" role="group" aria-label="Período">${PERIODOS.map(([k, t, n]) =>
      `<button type="button" class="prg-chip${c.period === k ? ' on' : ''}" aria-pressed="${c.period === k}" aria-label="${n}" data-p="${k}" onclick="EntrenoProg.periodo('${k}')">${t}</button>`).join('')}</div></div>
      <div class="prg-stats">${stat(String(c.sess), 'Entrenos', 0)}${stat(c.volStr, 'Volumen kg', 1)}${stat(String(c.sets), 'Series', 2)}${stat(c.timeStr, 'Tiempo', 3)}</div></section>`;
  }

  // ── J1 · peso por sesión + tres filas de luces (intensidad, concentración, sensación) ──
  // "Cómo salió" se carga por ejercicio al terminarlo (EntrenoNotas): routineLog[rid][i].exMedidas[instId] = {int 1-10, con 1-10, sens 1-5}.
  // Se enlaza con S.exerciseHistory[libId] por (rutina, fecha) en orden; una sesión sin ese dato queda con la celda vacía (nunca un cero inventado).
  const SENS = ['', 'Mal', 'Flojo', 'Normal', 'Bien', 'Genial'];
  function libDeInst(rid, e, id) {   // libId de un ejercicio de una sesión: exInfo (sesiones nuevas) o la rutina (viejas)
    const inf = e.exInfo && e.exInfo[id];
    if (inf && inf.libId) return inf.libId;
    const rt = (S.routines || []).find(r => r.id === rid), ex = rt && (rt.exercises || []).find(x => x.id === id);
    return ex ? ex.libId : null;
  }
  function medidasDe(libId) {   // { 'rid|fecha': [med|null, ...] } en el orden en que quedaron en routineLog
    const out = {};
    Object.entries(S.routineLog || {}).forEach(([rid, h]) => (h || []).forEach(e => {
      if (!e || !e.date || !e.exSets) return;
      Object.keys(e.exSets).forEach(id => {
        if (libDeInst(rid, e, id) !== libId || !(e.exSets[id] || []).some(s => (s.reps || 0) > 0)) return;
        (out[rid + '|' + e.date] = out[rid + '|' + e.date] || []).push((e.exMedidas && e.exMedidas[id]) || null);
      });
    }));
    return out;
  }
  function repsTxt(e) {
    const n = e.sets.length, r0 = e.sets[0].reps;
    return e.sets.every(s => s.reps === r0) ? n + '×' + r0 : n + ' series';
  }
  function j1Datos() {   // últimas PTS sesiones del ejercicio elegido con su peso y sus medidas
    if (!exSel) return [];
    const med = medidasDe(exSel), vistos = {}, todas = sesionesDe(exSel).map(e => {
      const k = (e.routineId || '') + '|' + e.date, i = vistos[k] = (vistos[k] || 0) + 1;
      const m = (med[k] || [])[i - 1] || null;
      return { date: e.date, w: mejorPeso(e), reps: repsTxt(e), med: m };
    });
    return todas.slice(-PTS);
  }
  const fechaCorta = f => String(f || '').slice(8, 10) + '/' + String(f || '').slice(5, 7);
  const luces = (v, n) => { let h = ''; for (let k = 1; k <= n; k++) h += `<i class="${v && k <= v ? 'on' : ''}"></i>`; return h; };
  function j1Lectura(ses) {   // cuántas veces subió o mantuvo el peso con buena sensación, y no pudo subir con mala (sensación 1-5: Bien o Genial = 4-5, Mal o Flojo = 1-2)
    let a = 0, b = 0, c = 0, d = 0;
    for (let i = 1; i < ses.length; i++) {
      const s = ses[i].med && ses[i].med.sens, dd = ses[i].w - ses[i - 1].w;
      if (!s) continue;
      if (s >= 4) { a++; if (dd >= 0) b++; }
      if (s <= 2) { c++; if (dd <= 0) d++; }
    }
    if (!a && !c) return 'Todavía no hay sesiones con la sensación cargada (Bien o Genial, Mal o Flojo) para sacar una lectura. Se carga en «Cómo salió», al terminar cada ejercicio.';
    return '<b>Lectura:</b> ' + [a ? `en ${a === 1 ? 'la única sesión' : 'las ' + a + ' sesiones'} con sensación Bien o Genial, ${a === 1 ? (b ? 'subiste o mantuviste' : 'no subiste ni mantuviste') : 'subiste o mantuviste'} el peso${a === 1 ? '' : ' en <b>' + b + '</b>'}.` : 'no hay sesiones con sensación Bien o Genial.',
      c ? `En ${c === 1 ? 'la única' : 'las ' + c} con Mal o Flojo, ${c === 1 ? (d ? '<b>no</b> pudiste subir' : 'subiste') : 'en <b>' + d + '</b> no pudiste subir'}.` : 'No hay sesiones con Mal o Flojo.'].join(' ');
  }
  function j1LeerHtml(ses, i) {
    const x = ses[i], m = x.med || {}, prev = i > 0 ? x.w - ses[i - 1].w : null;
    const dl = prev == null ? 'primera sesión del gráfico' : prev > 0 ? `+${coma(prev)} kg vs la anterior` : prev < 0 ? `${coma(prev)} kg vs la anterior` : 'igual que la anterior';
    const med = (n, v, max, txt) => `<div class="t7b-m"><span class="t7b-lbl">${n}</span><b>${v ? txt : '—'}${v ? `<small> /${max}</small>` : ''}</b><span class="t7b-seg">${luces(v, max)}</span></div>`;
    return `<div class="t7b-w"><span class="t7b-lbl">Sesión ${j1Tot - (ses.length - 1 - i)} · ${fechaCorta(x.date)} · ${esc(x.reps)}</span>
      <span class="t7b-big" data-w="${x.w}">${x.w > 0 ? coma(x.w) + '<small>kg</small>' : '<small>peso corporal</small>'}</span><div class="t7b-hint">${dl}</div></div>
      <div class="t7b-ms">${med('Intensidad', m.int, 10, m.int)}${med('Concentración', m.con, 10, m.con)}${med('Sensación', m.sens, 5, m.sens ? SENS[m.sens] : '')}</div>`;
  }
  function j1PlotSvg(ses, W, sel) {
    const N = ses.length, chico = W < 560, lab = chico ? 34 : 118, cw = (W - lab) / N, top = 34, ch = chico ? 118 : 150;
    const ws = ses.map(q => q.w), mn = Math.min(...ws), mx = Math.max(...ws);
    let lo = Math.floor((mn - 1) / 2.5) * 2.5, hi = Math.ceil((mx + 1) / 2.5) * 2.5; if (lo < 0) lo = 0;
    const y = v => top + ch - (v - lo) / (hi - lo) * ch, x = i => lab + (i + .5) * cw;
    const dy = top + ch + 18, r0 = dy + 14, rh = chico ? 22 : 25, rg = 4, H = r0 + 3 * (rh + rg);
    const mid = lo + Math.round((hi - lo) / 2 / 2.5) * 2.5, f1 = v => coma(Math.round(v * 10) / 10);
    let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Peso y sensaciones de las últimas ${N} sesiones"><defs><linearGradient id="t7b-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F43F5E" stop-opacity=".30"/><stop offset="1" stop-color="#F43F5E" stop-opacity="0"/></linearGradient></defs>`;
    [lo, mid, hi].forEach(v => { s += `<line x1="${lab}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(244,63,94,.12)" stroke-dasharray="2 4"/><text x="${lab - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5D6F87">${f1(v)}</text>`; });
    s += `<rect x="${lab + sel * cw + 1}" y="${top - 26}" width="${cw - 2}" height="${H - top + 26}" rx="4" fill="rgba(244,63,94,.07)" stroke="rgba(244,63,94,.25)"/>`;
    const pts = ws.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    if (N > 1) s += `<path d="M${pts.join('L')}L${x(N - 1)},${top + ch}L${x(0)},${top + ch}Z" fill="url(#t7b-g)"/><path class="t7b-line" pathLength="1" stroke-dasharray="1" d="M${pts.join('L')}"/>`;
    ws.forEach((v, i) => { s += i === sel ? `<circle cx="${x(i)}" cy="${y(v)}" r="9" fill="rgba(244,63,94,.25)"/><circle cx="${x(i)}" cy="${y(v)}" r="5" fill="#fff" stroke="#F43F5E" stroke-width="2.5"/>` : `<circle cx="${x(i)}" cy="${y(v)}" r="3.2" fill="#0A0D14" stroke="#F43F5E" stroke-width="1.8"/>`; });
    const tl = ses[sel].w > 0 ? `${f1(ses[sel].w)} kg` : 'peso corporal', tw = tl.length * 7 + 14, tX = Math.min(Math.max(x(sel) - tw / 2, lab), W - tw), tY = Math.max(y(ws[sel]) - 34, 2);
    s += `<rect x="${tX}" y="${tY}" width="${tw}" height="21" rx="4" fill="#06090F" stroke="rgba(255,255,255,.85)"/><text x="${tX + tw / 2}" y="${tY + 15}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${tl}</text>`;
    const step = cw < 44 ? 2 : 1;
    for (let i = 0; i < N; i++) { if ((N - 1 - i) % step) continue; s += `<text x="${x(i)}" y="${dy}" text-anchor="middle" font-size="11" fill="${i === sel ? '#fff' : '#5D6F87'}" font-weight="${i === sel ? 700 : 500}">${fechaCorta(ses[i].date)}</text>`; }
    [['INTENSIDAD', 'INT', 'int', 10], ['CONCENTRACIÓN', 'CON', 'con', 10], ['SENSACIÓN', 'SEN', 'sens', 5]].forEach(([L, l, k, max], r) => {
      const ry = r0 + r * (rh + rg);
      s += `<text x="0" y="${ry + rh / 2 + 4}" font-size="${chico ? 10.5 : 11}" font-weight="700" letter-spacing="0.3" fill="#8BA5C0">${chico ? l : L}</text>`;
      ses.forEach((q, i) => {
        const v = q.med && q.med[k], sl = i === sel, cx = lab + i * cw + 2;
        if (!v) { s += `<rect x="${cx}" y="${ry}" width="${cw - 4}" height="${rh}" rx="3" fill="none" stroke="${sl ? '#fff' : 'rgba(244,63,94,.22)'}" stroke-dasharray="3 3"/>`; return; }
        const t = (v - 1) / (max - 1), a = (.1 + .85 * Math.pow(t, 1.35)).toFixed(2), alto = t >= .7;
        s += `<rect class="t7b-cell" style="animation-delay:${i * 35 + r * 70}ms" x="${cx}" y="${ry}" width="${cw - 4}" height="${rh}" rx="3" fill="rgba(244,63,94,${a})" stroke="${sl ? '#fff' : alto ? 'rgba(255,170,185,.6)' : 'none'}" stroke-width="${sl ? 1.4 : 1}"/>`;
        if (cw >= 20) s += `<text x="${x(i)}" y="${ry + rh / 2 + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${t >= .45 ? '#fff' : 'rgba(255,200,210,.75)'}">${v}</text>`;
      });
    });
    for (let i = 0; i < N; i++) s += `<rect data-i="${i}" x="${lab + i * cw}" y="0" width="${cw}" height="${H}" fill="transparent"/>`;
    return s + '</svg>';
  }
  function j1Pintar(anim) {
    const card = document.getElementById('t7b-j1'); if (!card) return;
    const box = card.querySelector('#t7b-plot'), leer = card.querySelector('#t7b-read'), ins = card.querySelector('#t7b-ins');
    if (!j1Ses.length) return;
    const W = box.clientWidth; if (!W) return;   // oculta: el ResizeObserver vuelve a pintar cuando se muestra
    const sel = j1Sel < 0 || j1Sel >= j1Ses.length ? j1Ses.length - 1 : j1Sel;
    leer.innerHTML = j1LeerHtml(j1Ses, sel);
    box.innerHTML = j1PlotSvg(j1Ses, W, sel);
    ins.innerHTML = j1Lectura(j1Ses);
    if (!anim) card.classList.remove('t7b-play');   // al tocar otra sesión no se vuelve a animar
    if (anim && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      card.classList.remove('t7b-play'); void card.offsetWidth; card.classList.add('t7b-play');
      clearTimeout(card._pt); card._pt = setTimeout(() => card.classList.remove('t7b-play'), 1900);
    }
  }
  function j1Elegir(e) {   // columna bajo el mouse / el dedo
    const svg = document.querySelector('#t7b-plot svg'); if (!svg) return;
    const r = svg.getBoundingClientRect(), chico = r.width < 560, lab = chico ? 34 : 118, cw = (r.width - lab) / j1Ses.length;
    const i = Math.max(0, Math.min(j1Ses.length - 1, Math.floor((e.clientX - r.left - lab) / cw)));
    if (i !== j1Sel) { j1Sel = i; j1Pintar(false); }
  }
  function j1Enganchar() {
    const box = document.getElementById('t7b-plot'); if (!box || !j1Ses.length) return;
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') j1Elegir(e); });
    box.addEventListener('click', j1Elegir);
    box.addEventListener('pointerleave', () => { if (j1Sel >= 0) { j1Sel = -1; j1Pintar(false); } });
    if (window.ResizeObserver) { let w0 = box.clientWidth; new ResizeObserver(() => { const w = box.clientWidth; if (w && w !== w0) { w0 = w; j1Pintar(false); } }).observe(box); }
    j1Pintar(j1Play); j1Play = false;
  }
  function evoHtml() {
    const lista = ejerciciosConHistorial();
    if (!lista.length) { j1Ses = []; return `<section class="prg-card" id="t7b-j1"><span class="prg-h">Peso y sensaciones por sesión</span><p class="prg-vacio">Todavía no hay ejercicios con historial.</p></section>`; }
    if (!exSel || !lista.some(x => x.id === exSel)) exSel = lista[0].id;
    j1Ses = j1Datos(); j1Tot = sesionesDe(exSel).length;
    const chip = (x, i) => `<button type="button" class="prg-chip${x.id === exSel ? ' on' : ''}"${i >= CHIPS_VISIBLES && x.id !== exSel ? ' data-more="ex" hidden' : ''} data-ex="${esc(x.id)}" aria-pressed="${x.id === exSel}" onclick="EntrenoProg.elegir('${esc(x.id)}')">${esc(x.name)}</button>`;
    const cuerpo = j1Ses.length ? `<div class="t7b-read" id="t7b-read"></div><div id="t7b-plot" class="t7b-plot" aria-label="Gráfico de peso y sensaciones por sesión"></div><p class="t7b-ins" id="t7b-ins"></p>`
      : '<p class="prg-vacio">Todavía no hay sesiones con series de este ejercicio.</p>';
    return `<section class="prg-card t7b-j1" id="t7b-j1"><div class="t7b-hd"><span class="prg-h">Peso y sensaciones por sesión</span><small class="t7b-sub">Últimas ${PTS} sesiones</small></div>
      <div class="prg-chips" role="group" aria-label="Ejercicio">${lista.map(chip).join('')}</div>${lista.length > CHIPS_VISIBLES ? `<button type="button" class="prg-lnk" onclick="EntrenoProg.mas('ex',this)" data-t="Ver los ${lista.length} ejercicios">Ver los ${lista.length} ejercicios</button>` : ''}
      ${cuerpo}</section>`;
  }

  function semanasHtml() {
    const wk = entrenosPorSemana(), alto = Math.max(4, Math.min(7, Math.max(...wk)));
    return `<section class="prg-card" id="prg-semanas"><span class="prg-h">Entrenos por semana</span>
      <div class="prg-wcol" style="--alto:${alto}">${wk.map((n, i) => `<div title="${n}" data-n="${n}">${Array.from({ length: alto }, (_, k) => `<i${k < n ? ' class="on"' : ''}></i>`).join('')}</div>`).join('')}</div>
      <div class="prg-eje"><span>Hace ${SEM} sem</span><span>Esta</span></div></section>`;
  }

  function musculosHtml(c) {
    if (!c.muscleArr.length) return `<section class="prg-card" id="prg-musculos"><span class="prg-h">Músculos trabajados</span><p class="prg-vacio">Sin datos en este período.</p></section>`;
    const max = Math.max(...Object.values(c.muscleCounts), 1), N = 14;
    const fila = ([m, n], i) => `<div class="prg-mus"${i >= MUS_VISIBLES ? ' data-more="mus" hidden' : ''}><span>${esc(m)}</span><span class="prg-led" aria-hidden="true">${Array.from({ length: N }, (_, k) => `<i${k < Math.round(n / max * N) ? ' class="on"' : ''}></i>`).join('')}</span><span class="prg-pct">${Math.round(n / c.muscleTotal * 100)}%</span></div>`;
    const t = `Ver los ${c.muscleArr.length} músculos`;
    return `<section class="prg-card" id="prg-musculos"><span class="prg-h">Músculos trabajados</span>${c.muscleArr.map(fila).join('')}${c.muscleArr.length > MUS_VISIBLES ? `<button type="button" class="prg-lnk" data-t="${t}" onclick="EntrenoProg.mas('mus',this)">${t}</button>` : ''}</section>`;
  }

  function actividadesHtml(c) {
    const a = actividades(c.cutoffStr), p = P();
    const grupos = GRUPOS.map(([k, n]) => `<div class="prg-st"><span class="prg-lbl">${n}</span><b class="prg-num">${a.cuenta[k] || 0}</b></div>`).join('');
    const filas = p.ACTIVIDADES.filter(x => a.porClave[x.clave]).map(x => { const d = a.porClave[x.clave]; return `<div class="prg-rec"><span class="prg-rn">${esc(x.nombre)}</span><span class="prg-rv">${d.n} ${d.n === 1 ? 'vez' : 'veces'}${detTxt(d) ? ' · ' + detTxt(d) : ''}</span></div>`; }).join('');
    const gim = a.gim.n ? `<div class="prg-rec"><span class="prg-rn">Rutinas de gimnasio</span><span class="prg-rv">${a.gim.n} ${a.gim.n === 1 ? 'vez' : 'veces'}${detTxt(a.gim) ? ' · ' + detTxt(a.gim) : ''}</span></div>` : '';
    const tot = prom(a.det.int) || prom(a.det.con) ? `<p class="prg-note">Promedio del período: ${detTxt({ int: a.det.int, con: a.det.con })}</p>` : '';
    const hay = filas || gim;
    return `<section class="prg-card" id="prg-actividades"><span class="prg-h">Actividades del plan</span>
      <div class="prg-stats prg-st3">${grupos}</div>${hay ? filas + gim + tot : '<p class="prg-vacio">Sin actividades hechas en este período.</p>'}</section>`;
  }

  function mapaHtml(c) {
    const cuerpo = !mapaAbierto ? '' : (c.muscleArr.length
      ? `<div class="scan-duo">${buildSpinViewer()}${buildMuscleHeatmap(c.muscleCounts)}</div>`
      : '<p class="prg-vacio">Sin datos en este período.</p>');
    return `<section class="prg-card" id="prg-mapa"><button type="button" class="prg-fold" aria-expanded="${mapaAbierto}" onclick="EntrenoProg.mapa()"><span class="prg-chev${mapaAbierto ? ' open' : ''}">▾</span><span class="prg-h">Mapa muscular</span></button>${cuerpo}</section>`;
  }

  function recordsHtml(c) {
    if (!c.recArr.length) return `<section class="prg-card" id="prg-records"><span class="prg-h">Récords</span><p class="prg-vacio">Sin datos en este período.</p></section>`;
    const lim = new Date(); lim.setDate(lim.getDate() - 7);
    const desde = localStr(lim);   // NUEVO = alguna de sus 3 marcas se logró en los últimos 7 días
    const lista = c.recArr.map(r => ({ r, nuevo: [r.maxWeightDate, r.maxRepsDate, r.maxVolDate].some(d => d && d >= desde) }))
      .map((x, i) => ({ ...x, i })).sort((a, b) => (b.nuevo - a.nuevo) || (a.i - b.i));
    const vol = v => v >= 1000 ? (v / 1000).toFixed(1) + 't' : v + ' kg';
    const fila = ({ r, nuevo }, i) => `<div class="prg-rec2"${i >= REC_VISIBLES ? ' data-more="rec" hidden' : ''}>
      <div class="prg-rec"><span class="prg-rn">${esc(r.name)}${nuevo ? '<em class="prg-new">NUEVO</em>' : ''}</span></div>
      <div class="prg-marks"><span><b>${coma(r.maxWeight)}</b> kg<small>${r.maxWeightDate ? r.maxWeightDate.slice(5) : '—'} · peso</small></span>
        <span><b>${r.maxReps}</b> reps<small>${r.maxRepsDate ? r.maxRepsDate.slice(5) : '—'} · reps</small></span>
        <span><b>${vol(r.maxVol)}</b><small>${r.maxVolDate ? r.maxVolDate.slice(5) : '—'} · kg×reps</small></span></div></div>`;
    const t = `Ver todos (${lista.length})`;
    return `<section class="prg-card" id="prg-records"><span class="prg-h">Récords</span>${lista.map(fila).join('')}${lista.length > REC_VISIBLES ? `<button type="button" class="prg-lnk" data-t="${t}" onclick="EntrenoProg.mas('rec',this)">${t}</button>` : ''}</section>`;
  }

  function progresoHtml(c) {
    return `<div class="pe-h2">Progreso</div><div class="prg-grid${animar ? ' prg-anim' : ''}">
      <div class="prg-col">${resumenHtml(c)}${evoHtml()}${semanasHtml()}</div>
      <div class="prg-col">${musculosHtml(c)}${actividadesHtml(c)}${recordsHtml(c)}${mapaHtml(c)}</div></div>`;
  }

  // ── Ejercicios ──
  function filasEjercicios() {
    const all = (S.exerciseLibrary || []).filter(l => !l.archived), q = norm(consulta.trim());
    const lista = all.filter(l => (_libFilterEquip === 'all' || l.equipment === _libFilterEquip) && (_libFilterMuscle === 'all' || l.muscle === _libFilterMuscle) && (!q || norm(l.name).includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!all.length) return '<p class="prg-vacio">Biblioteca vacía. Agregá el primer ejercicio.</p>';
    if (!lista.length) return '<p class="prg-vacio">No hay ejercicios con ese filtro.</p>';
    return lista.map(l => {
      const ses = sesionesDe(l.id), ult = ses[ses.length - 1], usos = libUsageCount(l.id);
      let marca = '—';
      if (ult) { const w = mejorPeso(ult); marca = w > 0 ? coma(w) + ' kg' : Math.max(0, ...ult.sets.map(s => s.reps || 0)) + ' reps'; }
      return `<div class="prg-ex" data-id="${esc(l.id)}">
        <button type="button" class="prg-ex-t" onclick="openExHistByLib('${esc(l.id)}')"><b>${esc(l.name)}</b><small>${esc(l.equipment)} · ${esc(l.muscle)} · ⏱ ${fmtRestTime(l.defaultRestSecs)} · ${l.defaultSets} series${usos ? ` · <i>en ${usos} rutina${usos > 1 ? 's' : ''}</i>` : ''}</small></button>
        <span class="prg-ex-w" title="Último peso">${marca}</span>
        <button type="button" class="prg-ico" onclick="openLibEx('${esc(l.id)}')" aria-label="Editar ${esc(l.name)}" title="Editar"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
        <button type="button" class="prg-ico" onclick="deleteLibEx('${esc(l.id)}')" aria-label="Borrar ${esc(l.name)}" title="Borrar"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg></button></div>`;
    }).join('');
  }
  function ejerciciosHtml() {
    const all = (S.exerciseLibrary || []).filter(l => !l.archived);
    const presentes = LIB_MUSCLES.filter(m => all.some(l => l.muscle === m));
    const chipM = (v, t) => `<button type="button" class="prg-chip${_libFilterMuscle === v ? ' on' : ''}" aria-pressed="${_libFilterMuscle === v}" onclick="setLibFilter('muscle','${v}')">${t}</button>`;
    const chipE = (v, t) => `<button type="button" class="prg-chip${_libFilterEquip === v ? ' on' : ''}" aria-pressed="${_libFilterEquip === v}" onclick="setLibFilter('equip','${v}')">${t}</button>`;
    return `<div class="pe-h2">Ejercicios <button type="button" class="pe-btn" onclick="openLibEx()">+ Nuevo</button></div>
      <input class="prg-srch" id="prg-q" type="search" placeholder="Buscar ejercicio" value="${esc(consulta)}" aria-label="Buscar ejercicio" autocomplete="off" oninput="EntrenoProg.buscar(this.value)">
      <div class="prg-flbl">Grupo muscular</div><div class="prg-chips">${chipM('all', 'Todos')}${presentes.map(m => chipM(m, m)).join('')}</div>
      <div class="prg-flbl">Equipamiento</div><div class="prg-chips">${chipE('all', 'Todos')}${LIB_EQUIPMENT.map(e => chipE(e, e)).join('')}</div>
      <section class="prg-card" id="prg-liblist">${filasEjercicios()}</section>`;
  }

  // ── Después de pintar ──
  function post(tab) {
    if (tab === 'progreso') {
      j1Enganchar();
      if (animar && window.cmDescifrar) {
        document.querySelectorAll('#rutinas-wrap .prg-num').forEach(el => { if (el.getClientRects().length) window.cmDescifrar(el, el.textContent, { full: true }); });
      }
      animar = false;
    }
  }
  const api = {
    progresoHtml, ejerciciosHtml, post,
    entrar() { animar = true; j1Play = true; j1Sel = -1; },
    periodo(k) { animar = true; setStatsPeriod(k); },
    elegir(id) {
      exSel = id; j1Sel = -1; j1Play = true;
      const card = document.getElementById('t7b-j1'); if (!card) return;
      const nuevo = document.createElement('div'); nuevo.innerHTML = evoHtml();
      card.replaceWith(nuevo.firstElementChild); j1Enganchar();
    },
    mas(t, btn) {   // "Ver los N / Ver todos / Ver menos" sin re-render
      const els = document.querySelectorAll(`[data-more="${t}"]`); if (!els.length) return;
      const ocultos = els[0].hidden;
      els.forEach(x => { x.hidden = !ocultos; });
      btn.textContent = ocultos ? 'Ver menos' : btn.dataset.t;
    },
    mapa() { mapaAbierto = !mapaAbierto; renderRutinas(); const m = document.getElementById('prg-mapa'); if (m && mapaAbierto) m.scrollIntoView({ block: 'nearest' }); },
    buscar(v) { consulta = v; const l = document.getElementById('prg-liblist'); if (l) l.innerHTML = filasEjercicios(); },
  };
  return api;
})();
window.EntrenoProg = EntrenoProg;
