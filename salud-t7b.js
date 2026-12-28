'use strict';
// ════════════════════════════════════════════════════════════════════════
// SALUD · TANDA 7 B — J2 «La semana de entrenamiento en una card» y J7 «Tus noches, de la hora de acostarte a la de levantarte».
// Solo LEE (S.routineLog, S.actividadesHechas, S.sesionesEntreno, S.planEntreno, S.routines, S.sleepLog, S.habitTrackers): nada se escribe en S.
// Métricas honestas: un dato que no está cargado se dice en pantalla, nunca se completa con un cero ni con una estimación.
// Scripts clásicos: se carga después de sueno-stats.js. Prefijo CSS .t7b- (bloque al final de styles.css).
// J2 lo pinta renderRutinas (rutinas.js) arriba de la pestaña Progreso del overlay de Entrenamiento, en #t7b-semana-card (desde 2026-12-07; antes era una card suelta de Salud); J7 lo pinta _renderWellnessStrips (app.js).
// ════════════════════════════════════════════════════════════════════════
const T7B = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const coma = n => String(n).replace('.', ',');
  const P = () => window.PlanEntreno;
  const hoy = () => getActiveDate();
  const reducido = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS_N = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const DL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const dnum = f => +String(f).slice(8, 10), mes = f => MESES[+String(f).slice(5, 7) - 1];
  // Anima una vez: agrega la clase de animación y la saca a los 1,9 s (con "reducir movimiento" no se anima nada).
  function jugar(el) {
    if (!el || reducido()) return;
    el.classList.remove('t7b-play'); void el.offsetWidth; el.classList.add('t7b-play');
    clearTimeout(el._pt); el._pt = setTimeout(() => el.classList.remove('t7b-play'), 1900);
  }
  // Vuelve a pintar si el ancho del contenedor cambia (también cuando pasa de oculto = 0 a visible).
  function conAncho(box, pintar) {
    if (!window.ResizeObserver || box._t7bRO) return;
    box._t7bRO = true;
    let w0 = box.clientWidth;
    new ResizeObserver(() => { const w = box.clientWidth; if (w && w !== w0) { w0 = w; pintar(); } }).observe(box);
  }

  // ════════════════ J2 · la semana de entrenamiento ════════════════
  let semOff = 0, selDia = null, j2Play = true;   // estado de la vista: 0 = esta semana, 1 = la pasada (no se guarda en S)
  const MIN_TOPE = 90;                             // la cápsula se llena entera con 90 min

  const minSesion = e => (e && e.duration > 0 && e.duration <= 8 * 3600) ? Math.max(1, Math.round(e.duration / 60)) : null;   // una sesión que quedó abierta horas no tiene duración real
  function hechosDe(f) {   // lo hecho ese día: sesiones de rutina + actividades marcadas
    const out = [];
    Object.entries(S.routineLog || {}).forEach(([rid, h]) => (h || []).forEach(e => {
      if (!e || e.date !== f) return;
      const rt = (S.routines || []).find(r => r.id === rid);
      out.push({ tipo: 'rutina', id: rid, nombre: rt ? rt.name : 'Rutina', min: minSesion(e), cumplido: ['si', 'medias', 'no'].includes(e.cumplido) ? e.cumplido : null, prop: e.proposito || null });
    }));
    Object.values(P().actividadesCon(S.actividadesHechas, (S.sesionesEntreno || []).filter(s => s && s.f === f), S.planEntreno)).forEach(e => {
      if (e.fecha !== f || !e.clave) return;
      out.push({ tipo: 'actividad', id: e.clave, nombre: P().nombreActividad(e.clave) || e.clave, min: e.duracionMin > 0 ? Math.round(e.duracionMin) : null, cumplido: null, prop: e.proposito || null });
    });
    return out;
  }
  function diaDe(f) {
    const hechos = hechosDe(f), usados = new Set(), pend = [];
    P().itemsDelDia(S.planEntreno, f).forEach(it => {
      const id = it.tipo === 'rutina' ? it.id : it.clave;
      const k = hechos.findIndex((h, i) => !usados.has(i) && h.tipo === it.tipo && h.id === id);
      if (k >= 0) { usados.add(k); hechos[k].delPlan = true; }
      else pend.push({ nombre: it.tipo === 'rutina' ? ((S.routines || []).find(r => r.id === it.id) || {}).name || 'Rutina' : P().nombreActividad(it.clave) || it.clave });
    });
    const conMin = hechos.filter(h => h.min != null);
    return { f, hechos, pend, delPlan: hechos.filter(h => h.delPlan).length, extra: hechos.filter(h => !h.delPlan).length, plan: hechos.filter(h => h.delPlan).length + pend.length,
      min: conMin.reduce((a, h) => a + h.min, 0), conMin: conMin.length, sinMin: hechos.length - conMin.length };
  }
  const semanaDe = off => { const l = P().lunesDeSemana(P().semanaISO(hoy())), ini = P().sumarDias(l, -7 * off); return [0, 1, 2, 3, 4, 5, 6].map(i => diaDe(P().sumarDias(ini, i))); };
  const suma = (dias, hasta) => { const d = dias.slice(0, hasta + 1); return { min: d.reduce((a, x) => a + x.min, 0), sinMin: d.reduce((a, x) => a + x.sinMin, 0), hechos: d.reduce((a, x) => a + x.hechos.length, 0) }; };
  function veredicto(d) {   // propósito del día: de las sesiones cuyo propósito se marcó (sí / a medias / no)
    const v = d.hechos.map(h => h.cumplido).filter(Boolean);
    if (!v.length) return 'na';
    return v.every(x => x === 'si') ? 'si' : v.every(x => x === 'no') ? 'no' : 'medias';
  }
  function kpis(dias, esta, i0) {
    const hechosPlan = dias.reduce((a, d) => a + d.delPlan, 0), extras = dias.reduce((a, d) => a + d.extra, 0), plan = dias.reduce((a, d) => a + d.plan, 0);
    const led = dias.flatMap(d => [...Array(d.delPlan).fill('on'), ...Array(d.pend.length).fill('')]).map(c => `<i class="${c}"></i>`).join('') + '<i class="ex"></i>'.repeat(extras);
    // Minutos: se compara contra los MISMOS días de la semana anterior; si a algún entreno le faltan los minutos, no se compara (el número no sería justo).
    const hasta = esta ? i0 : 6, ahora = suma(dias, hasta), antes = suma(semanaDe(semOff + 1), hasta);
    const txtVs = !esta ? 'vs la semana anterior completa' : hasta >= 6 ? 'vs la semana pasada completa' : hasta === 0 ? 'vs el lunes de la semana pasada' : `vs lunes a ${DIAS_N[hasta]} de la semana pasada`;
    let min, bars = '', sub;
    if (!ahora.hechos) { min = '<span class="t7b-big">—</span>'; sub = 'Sin entrenos' + (esta ? ' todavía' : ' esa semana'); }
    else {
      min = ahora.hechos - ahora.sinMin ? `<span class="t7b-big" data-min="${ahora.min}">${ahora.min}<small>min</small></span>` : '<span class="t7b-big">—</span>';
      const faltan = ahora.sinMin + antes.sinMin;
      if (faltan) sub = `No se compara: faltan los minutos de ${faltan} entreno${faltan === 1 ? '' : 's'}.`;
      else if (!antes.hechos) sub = 'Sin entrenos en esos días de la semana anterior.';
      else {
        const mx = Math.max(ahora.min, antes.min, 1), dif = ahora.min - antes.min;
        bars = `<div class="t7b-cmp"><div>${esta ? 'esta' : 'esa'}<span style="width:${ahora.min / mx * 100}%"></span></div><div>anterior<span style="width:${antes.min / mx * 100}%"></span></div></div>`;
        sub = `<b>${dif > 0 ? '+' : ''}${dif} min</b> ${txtVs}`;
      }
    }
    const cumpl = dias.flatMap(d => d.hechos.map(h => h.cumplido)).filter(Boolean), si = cumpl.filter(x => x === 'si').length, me = cumpl.filter(x => x === 'medias').length, no = cumpl.filter(x => x === 'no').length;
    const sinMarcar = dias.reduce((a, d) => a + d.hechos.filter(h => h.prop && !h.cumplido).length, 0);
    const prop = `<span class="t7b-big" data-prop="${si}">${cumpl.length ? si : '—'}${cumpl.length ? `<small>/ ${cumpl.length}</small>` : ''}</span>${cumpl.length ? `<div class="t7b-leds">${cumpl.map(x => `<i class="${x === 'si' ? 'on' : x === 'medias' ? 'mid' : 'lo'}"></i>`).join('')}</div>` : ''}
      <span class="t7b-sub2">${cumpl.length ? `<b>${si}</b> sí · <b>${me}</b> a medias · <b>${no}</b> no` : 'Ningún propósito marcado'}${sinMarcar ? ` · ${sinMarcar} sin marcar si se cumplió` : ''}</span>`;
    const vencidos = dias.filter(d => d.f < hoy()).reduce((a, d) => a + d.pend.length, 0), porVenir = dias.filter(d => d.f >= hoy()).reduce((a, d) => a + d.pend.length, 0);
    return `<div><span class="t7b-lbl">Hechos</span><span class="t7b-big" data-hechos="${hechosPlan}">${hechosPlan}${plan ? `<small>/ ${plan}</small>` : ''}</span><div class="t7b-leds">${led}</div><span class="t7b-sub2"><b>${hechosPlan}</b> del plan + <b>${extras}</b> fuera del plan</span></div>
      <div><span class="t7b-lbl">Minutos</span>${min}${bars}<span class="t7b-sub2">${sub}</span></div>
      <div><span class="t7b-lbl">Propósitos</span>${prop}</div>
      <div><span class="t7b-lbl">Sin hacer</span><span class="t7b-big" data-sin="${vencidos}">${vencidos}</span><span class="t7b-sub2">del plan, en días que ya pasaron${esta ? ` · ${porVenir} por venir` : ''}</span></div>`;
  }
  function capsula(d, i) {
    let cls = 't7b-cap', inner = '';
    const nombre = (d.hechos[0] || d.pend[0] || {}).nombre || '';
    if (d.hechos.length) {
      const soloExtra = d.hechos.every(x => !x.delPlan), pct = d.conMin ? Math.max(8, Math.min(100, d.min / MIN_TOPE * 100)) : 0;
      cls += soloExtra ? ' ex' : '';
      inner = `<span class="t7b-t">${esc(nombre)}</span>${soloExtra ? '<span class="t7b-x">+</span>' : ''}${pct ? `<span class="f" style="--h:${pct}%;--dl:${i * 60}ms"></span><span class="t7b-min">${d.min}'</span>` : '<span class="t7b-min t7b-nomin">hecho</span>'}`;
    } else if (d.pend.length) {
      cls += d.f < hoy() ? ' miss' : d.f === hoy() ? ' plan today' : ' plan';
      inner = `<span class="t7b-t">${esc(nombre)}</span><span class="t7b-min" style="color:var(--tt)">${d.f === hoy() ? 'hoy' : d.f < hoy() ? 'sin hacer' : '—'}</span>`;
    } else { cls += ' rest'; inner = '<span class="t7b-t">Desc.</span>'; }
    const v = d.hechos.length ? veredicto(d) : 'na';
    const aria = `${DIAS_N[i]} ${dnum(d.f)}${d.hechos.length ? ': ' + d.hechos.map(x => x.nombre).join(', ') : d.pend.length ? ': planeado, sin hacer' : ': descanso'}`;
    return `<button type="button" class="t7b-d${selDia === i ? ' sel' : ''}${d.f === hoy() ? ' hoy' : ''}" data-i="${i}" aria-label="${esc(aria)}" aria-pressed="${selDia === i}" onclick="T7B.dia(${i})"><span class="${cls}">${inner}</span><span class="t7b-dl">${DL[i]}<small>${dnum(d.f)}</small></span><span class="t7b-pg ${v === 'no' ? '' : v}" data-v="${v}"></span></button>`;
  }
  const rangoDe = dias => `${dnum(dias[0].f)}${mes(dias[0].f) !== mes(dias[6].f) ? ' ' + mes(dias[0].f) : ''} – ${dnum(dias[6].f)} ${mes(dias[6].f)}`;
  function detalle(d, i, rango) {
    if (!d) return `<b>${semOff ? 'Semana pasada' : 'Esta semana'}</b> · ${rango}. Tocá un día para ver el detalle.`;
    const T = { si: 'sí', medias: 'a medias', no: 'no' };
    const titulo = `<b>${DIAS_N[i][0].toUpperCase() + DIAS_N[i].slice(1)} ${dnum(d.f)}</b>`;
    if (!d.hechos.length && !d.pend.length) return `${titulo} · día de descanso del plan.`;
    const filas = d.hechos.map(h => `<div>${titulo} · ${esc(h.nombre)} · ${h.min != null ? h.min + ' min' : 'sin minutos cargados'}${h.delPlan ? '' : ' · fuera del plan, suma igual'}${h.prop ? ` · propósito «${esc(h.prop)}» → <b>${h.cumplido ? T[h.cumplido] : 'sin marcar si se cumplió'}</b>` : ' · sin propósito cargado'}</div>`);
    d.pend.forEach(p => filas.push(`<div>${titulo} · ${esc(p.nombre)} · planeado${d.f === hoy() ? ', es hoy' : d.f < hoy() ? ', quedó sin hacer' : ''}. Todavía sin hacer.</div>`));
    return filas.join('');
  }
  function renderSemana() {
    const card = document.getElementById('t7b-semana-card'); if (!card || !P()) return;
    const dias = semanaDe(semOff), esta = semOff === 0, i0 = P().diaDeSemana(hoy());
    const hayAlgo = dias.some(d => d.hechos.length || d.pend.length);
    card.innerHTML = `<div class="card-title">📅 Semana de entrenamiento <span class="t7b-tabs" role="group" aria-label="Semana"><button type="button" class="${esta ? 'on' : ''}" aria-pressed="${esta}" data-w="0" onclick="T7B.semana(0)">Esta</button><button type="button" class="${esta ? '' : 'on'}" aria-pressed="${!esta}" data-w="1" onclick="T7B.semana(1)">Pasada</button></span></div>
      <div class="t7b-j2">
        <div class="t7b-k" id="t7b-k">${kpis(dias, esta, i0)}</div>
        <div><div class="t7b-wk" id="t7b-wk">${dias.map(capsula).join('')}</div>
          <div class="t7b-leg"><span><i class="a"></i>Del plan</span><span><i class="b"></i>Fuera del plan</span><span><i class="c"></i>Planeado</span><span><i class="d"></i>Sin hacer</span><span><b class="t7b-pg si"></b>Propósito sí</span><span><b class="t7b-pg medias"></b>A medias</span><span><b class="t7b-pg"></b>No</span></div>
          ${hayAlgo ? '' : '<p class="t7b-vacio">Sin plan ni entrenos en esta semana.</p>'}
          <div class="t7b-det" id="t7b-det" aria-live="polite">${detalle(selDia == null ? null : dias[selDia], selDia, rangoDe(dias))}</div></div>
      </div>`;
    if (j2Play && card.offsetParent !== null) { jugar(card); j2Play = false; }
  }

  // ════════════════ J7 · tus noches ════════════════
  const NOCHES = 14, WARN = '#F5A623';
  let j7Sel = -1, j7Dia = '', j7Play = true, j7Datos = null;
  // Horario ideal: no hay una configuración propia; sale de los hábitos de sueño con marcado automático (habit.auto, habitos.js): "acostarme antes de…" y "levantarme entre… y …".
  function ideal() {
    let bed = null, wake = null;
    Object.values(S.habitTrackers || {}).forEach(arr => (Array.isArray(arr) ? arr : []).forEach(h => {
      const a = h && h.auto; if (!a || a.type !== 'sleep') return;
      if (a.metric === 'bed_before' && !bed) bed = a;
      if (a.metric === 'wake_in' && !wake) wake = a;
    }));
    const C = window.CMSueno;
    return { bed: bed && C.acostarseAMin(bed.hora) != null ? { hora: bed.hora, abs: C.acostarseAMin(bed.hora) } : null,
      wake: wake && C.horaAMin(wake.desde) != null && C.horaAMin(wake.hasta) != null ? { desde: wake.desde, hasta: wake.hasta, absD: C.horaAMin(wake.desde) + 1440, absH: C.horaAMin(wake.hasta) + 1440 } : null,
      auto: { bed, wake } };
  }
  function nochesDe(today) {
    const C = window.CMSueno, out = [];
    for (let k = NOCHES - 1; k >= 0; k--) {
      const f = P().sumarDias(today, -k), e = (S.sleepLog || {})[f] || {};
      const bed = C.acostarseAMin(e.bedtime), w = C.horaAMin(e.waketime);
      let wake = null; if (bed != null && w != null) { wake = w; while (wake <= bed) wake += 1440; }
      const q = e.wellness && e.wellness.sleepQuality > 0 ? e.wellness.sleepQuality : null;
      out.push({ f, bed, w, wake, q });
    }
    return out;
  }
  const hh = m => window.CMSueno.fmtHora(m);
  const durTxt = (a, b) => { const m = Math.round(b - a); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
  const etiqueta = f => { const d = new Date(f + 'T12:00:00'); return isNaN(d) ? f : d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' }).replace('.', ''); };
  function cumple(n, id) {   // ¿esa noche cumplió el horario ideal que hay? null = no hay dato o no hay ideal
    const r = [];
    if (id.auto.bed) r.push(window.CMSueno.cumpleCriterio({ bedtime: n.bed != null ? hh(n.bed) : null }, id.auto.bed));
    if (id.auto.wake) r.push(window.CMSueno.cumpleCriterio({ waketime: n.w != null ? hh(n.w) : null }, id.auto.wake));
    return !r.length || r.some(x => x === null) ? null : r.every(Boolean);   // con dos criterios hacen falta las dos horas de esa noche
  }
  function nochesHtml(today) {
    if (!window.CMSueno || !P()) return '';
    const ns = nochesDe(today), id = ideal(), C = window.CMSueno;
    const r = C.resumen(S.sleepLog || {}, { desde: P().sumarDias(today, -(NOCHES - 1)), hasta: today });
    const pares = ns.filter(n => n.wake != null).length, hayIdeal = !!(id.bed || id.wake);
    const idealTxt = hayIdeal ? [id.bed ? `acostarte antes de las ${id.bed.hora}` : '', id.wake ? `levantarte entre ${id.wake.desde} y ${id.wake.hasta}` : ''].filter(Boolean).join(' · ') : '';
    const ev = hayIdeal ? ns.map(n => cumple(n, id)).filter(x => x !== null) : [];
    const k3 = hayIdeal ? `<div><span class="t7b-lbl">En horario ideal</span><b data-ideal="${ev.filter(Boolean).length}">${ev.filter(Boolean).length}<small> de ${ev.length}</small></b></div>` : `<div><span class="t7b-lbl">Noches con las dos horas</span><b>${pares}<small> de ${NOCHES}</small></b></div>`;
    const ks = `<div><span class="t7b-lbl">Promedio</span><b>${r.horasProm != null ? coma(r.horasProm) + '<small> h</small>' : '—'}</b></div>
      <div><span class="t7b-lbl">Te acostás</span><b>${r.bedDesvio != null ? '±' + r.bedDesvio + '<small> min</small>' : '—'}</b></div>${k3}`;
    const nota = hayIdeal ? '' : '<p class="t7b-nota">Todavía no hay un horario ideal. Se toma de un hábito de sueño con marcado automático («Acostarme antes de…» o «Levantarme entre…»); al crear uno, aparece acá como franja de fondo.</p>';
    j7Datos = { today, ns, id };
    return `<div class="t7b t7b-j7" id="t7b-j7"><div class="t7b-hd"><span class="t7b-ttl">Noches · últimas ${NOCHES}</span>${idealTxt ? `<small class="t7b-sub">Ideal: ${esc(idealTxt)}</small>` : ''}</div>
      <div class="t7b-k7">${ks}</div>
      ${pares ? '<div id="t7b-j7plot" class="t7b-plot" aria-label="Horarios de sueño de las últimas 14 noches"></div><div class="t7b-ro" id="t7b-j7ro" aria-live="polite"></div>'
        : `<p class="t7b-vacio">${ns.some(n => n.bed != null || n.w != null) ? 'Ninguna de estas noches tiene la hora de acostarte y la de levantarte juntas. Cargá las dos en «Me dormí» y «Me desperté» para ver cada noche como una barra.' : 'Sin horarios cargados en los últimos 14 días.'}</p>`}
      ${nota}</div>`;
  }
  function plotSvg(W, sel) {
    const { ns, id } = j7Datos, chico = W < 560, lab = chico ? 40 : 52, N = ns.length, cw = (W - lab) / N, top = 8, H0 = chico ? 210 : 240;
    const conPar = ns.filter(n => n.wake != null);
    const mn = Math.min(...conPar.map(n => n.bed), id.bed ? id.bed.abs : Infinity), mx = Math.max(...conPar.map(n => n.wake), id.wake ? id.wake.absH : -Infinity);
    const y0 = Math.floor(mn / 120) * 120; let y1 = Math.ceil(mx / 120) * 120; if (y1 - y0 < 480) y1 = y0 + 480;
    const yy = v => top + (v - y0) / (y1 - y0) * H0, q0 = top + H0 + 14, H = q0 + 30;
    let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Horarios de sueño de las últimas ${N} noches">`;
    const bI = id.bed ? id.bed.abs : null, wI = id.wake ? id.wake.absH : null;
    if (bI != null && wI != null) s += `<rect class="t7b-ideal" x="${lab}" y="${yy(bI)}" width="${W - lab}" height="${yy(wI) - yy(bI)}" fill="rgba(129,140,248,.07)"/>`;
    [bI, wI].forEach(v => { if (v != null) s += `<line x1="${lab}" x2="${W}" y1="${yy(v)}" y2="${yy(v)}" stroke="rgba(129,140,248,.45)" stroke-dasharray="3 4"/>`; });
    for (let v = y0; v <= y1; v += 120) s += `<text x="${lab - 8}" y="${yy(v) + 4}" text-anchor="end" font-size="11" fill="#5D6F87">${hh(v)}</text>`;
    s += `<rect x="${lab + sel * cw + 1}" y="${top - 4}" width="${cw - 2}" height="${H - top}" rx="4" fill="rgba(129,140,248,.08)" stroke="rgba(129,140,248,.3)"/>`;
    ns.forEach((n, i) => {
      const x = lab + i * cw + cw * .22, w = cw * .56, sl = i === sel;
      if (n.wake != null) {
        const tarde = bI != null && n.bed > bI, tardeW = wI != null && n.wake > wI;
        s += `<g class="t7b-bar" data-i="${i}" style="animation-delay:${i * 40}ms"><rect x="${x}" y="${yy(n.bed)}" width="${w}" height="${yy(n.wake) - yy(n.bed)}" rx="${Math.min(4, w / 2)}" fill="${sl ? '#A5B4FC' : 'rgba(129,140,248,.78)'}" style="filter:drop-shadow(0 0 ${sl ? 7 : 4}px rgba(129,140,248,.6))"/>`;
        if (tarde) s += `<rect x="${x}" y="${yy(n.bed)}" width="${w}" height="3" rx="1.5" fill="${WARN}"/>`;
        if (tardeW) s += `<rect x="${x}" y="${yy(n.wake) - 3}" width="${w}" height="3" rx="1.5" fill="${WARN}"/>`;
        s += '</g>';
      }
      s += n.q ? `<rect x="${x}" y="${q0}" width="${w}" height="9" rx="2" fill="rgba(129,140,248,${(.12 + .22 * n.q).toFixed(2)})"/>` : `<rect x="${x}" y="${q0}" width="${w}" height="9" rx="2" fill="none" stroke="rgba(129,140,248,.22)" stroke-dasharray="2 2"/>`;
      if (cw >= 38 || i % 2 === N % 2 || i === N - 1) s += `<text x="${lab + (i + .5) * cw}" y="${q0 + 24}" text-anchor="middle" font-size="10.5" fill="${sl ? '#fff' : '#5D6F87'}" font-weight="${sl ? 700 : 500}">${chico ? dnum(n.f) : etiqueta(n.f)}</text>`;
    });
    s += `<text x="${lab - 8}" y="${q0 + 8}" text-anchor="end" font-size="10" fill="#5D6F87">calidad</text>`;
    for (let i = 0; i < N; i++) s += `<rect data-i="${i}" x="${lab + i * cw}" y="0" width="${cw}" height="${H}" fill="transparent"/>`;
    return s + '</svg>';
  }
  function lectura(n, id) {
    const par = n.wake != null, notas = [];
    if (par) {
      if (id.bed && n.bed > id.bed.abs) notas.push('te acostaste tarde');
      if (id.wake && n.wake > id.wake.absH) notas.push('te levantaste tarde');
      if (id.wake && n.wake < id.wake.absD) notas.push('te levantaste antes de la franja');
    }
    const fin = par && (id.bed || id.wake) ? (notas.length ? ` · <span style="color:var(--warn)">${notas.join(' y ')}</span>` : ' · dentro del horario') : '';
    const q = n.q ? ` · calidad ${n.q} de 5` : ' · calidad sin cargar';
    if (!par) return `<b>${etiqueta(n.f)}</b> · ${n.bed != null ? 'te acostaste ' + hh(n.bed) + ' · falta la hora de levantarte' : n.w != null ? 'te levantaste ' + hh(n.w) + ' · falta la hora de acostarte' : 'sin horarios cargados'}${q}`;
    return `<b>${etiqueta(n.f)}</b> · ${hh(n.bed)} → ${hh(n.wake)} · <b>${durTxt(n.bed, n.wake)}</b>${q}${fin}`;
  }
  function nochesPintar() {
    const box = document.getElementById('t7b-j7plot'); if (!box || !j7Datos) return;
    const { ns, id, today } = j7Datos;
    conAncho(box, nochesPintar);
    const W = box.clientWidth; if (!W) return;   // oculta: se pinta cuando se muestra
    if (box._t7b) document.getElementById('t7b-j7').classList.remove('t7b-play');   // al tocar una noche no se vuelve a animar
    if (j7Dia !== today) { j7Dia = today; j7Sel = -1; }
    let sel = j7Sel;
    if (sel < 0 || sel >= ns.length) { sel = ns.map(n => n.wake != null).lastIndexOf(true); if (sel < 0) sel = ns.length - 1; }
    box.innerHTML = plotSvg(W, sel);
    document.getElementById('t7b-j7ro').innerHTML = lectura(ns[sel], id);
    if (!box._t7b) {
      box._t7b = true;
      const pick = e => {
        const svg = box.querySelector('svg'); if (!svg) return;
        const r = svg.getBoundingClientRect(), lab = r.width < 560 ? 40 : 52, cw = (r.width - lab) / ns.length;
        const i = Math.max(0, Math.min(ns.length - 1, Math.floor((e.clientX - r.left - lab) / cw)));
        if (i !== j7Sel) { j7Sel = i; nochesPintar(); }
      };
      box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') pick(e); });
      box.addEventListener('click', pick);
      box.addEventListener('pointerleave', () => { if (j7Sel >= 0) { j7Sel = -1; nochesPintar(); } });
      if (j7Play) { jugar(document.getElementById('t7b-j7')); j7Play = false; }
    }
  }

  return {
    renderSemana, nochesHtml, nochesPintar,
    semana(o) { semOff = o ? 1 : 0; selDia = null; j2Play = true; renderSemana(); },
    dia(i) {
      selDia = selDia === i ? null : i;
      const dias = semanaDe(semOff), card = document.getElementById('t7b-semana-card'); if (!card) return;
      card.querySelectorAll('.t7b-d').forEach(b => { const on = +b.dataset.i === selDia; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
      document.getElementById('t7b-det').innerHTML = detalle(selDia == null ? null : dias[selDia], selDia, rangoDe(dias));
    },
  };
})();
window.T7B = T7B;
