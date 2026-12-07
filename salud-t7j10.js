'use strict';
// ════════════════════════════════════════════════════════════════════════
// SALUD · TANDA 7 J10 «Semana de platos» — un plato por día (lunes a domingo), una porción por comida.
// Solo LEE S.comidas (comidas.js): nada se escribe en S, ni siquiera comEnsure() (que crearía la clave). Todo texto de datos se escapa.
// Datos que existen: 4 comidas fijas (COM_COMIDAS), alimentos con sana true/false/(sin clasificar) y registro por día { comida: { alimentoId: { ok, cant } } }.
// Datos que NO existen y por eso no se muestran: «colación» (el prototipo tenía 5 comidas; la app tiene 4).
// Estado de una comida (cuentan solo los alimentos marcados «comí», ok:true, también los archivados):
//   n = «no tan sana»: al menos un alimento no sano · s = «sana»: hay alimentos sanos y ninguno no sano
//   u = «sin clasificar»: hay algo marcado pero ningún alimento está clasificado · x = «sin registrar»: nada marcado.
// Un día futuro se ve apagado y no cuenta. Un día sin registro nunca cuenta como sano ni como no sano.
// Scripts clásicos: lo llama renderDietaResumen (comidas.js) → #t7j10-card. Prefijo CSS .t7j- (bloque al final de styles.css).
// ════════════════════════════════════════════════════════════════════════
const T7J10 = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => getActiveDate();
  const reducido = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS_N = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const DL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const dnum = f => +String(f).slice(8, 10), mes = f => MESES[+String(f).slice(5, 7) - 1];
  const ms = f => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
  const sumar = (f, n) => new Date(ms(f) + n * 86400000).toISOString().slice(0, 10);
  const dow = f => (new Date(ms(f)).getUTCDay() + 6) % 7;   // lunes = 0
  const comidas = () => (typeof COM_COMIDAS !== 'undefined' && Array.isArray(COM_COMIDAS)) ? COM_COMIDAS : [];
  const ETQ = { s: 'SANA', n: 'NO TAN SANA', u: 'SIN CLASIFICAR', x: 'SIN REGISTRAR' };

  let semOff = 0, selDia = null, play = true;   // vista: 0 = esta semana, 1 = la pasada (no se guarda en S)

  // ── Lectura de S (sin crear nada) ──
  const alimentos = () => (S.comidas && typeof S.comidas === 'object' && Array.isArray(S.comidas.alimentos)) ? S.comidas.alimentos.filter(a => a && typeof a === 'object') : [];
  const registro = () => (S.comidas && typeof S.comidas === 'object' && S.comidas.registro && typeof S.comidas.registro === 'object' && !Array.isArray(S.comidas.registro)) ? S.comidas.registro : {};
  function diaDe(f, porId, reg) {
    const dia = reg[f], futuro = f > hoy();
    const ms_ = comidas().map(m => {
      const b = dia && typeof dia === 'object' ? dia[m.id] : null;
      let s = 0, n = 0, u = 0; const noms = [];
      if (futuro) return { id: m.id, label: m.label, est: 'x', noms };   // un día que no llegó no tiene comidas, aunque haya datos sueltos
      if (b && typeof b === 'object') Object.keys(b).forEach(id => {
        const e = b[id]; if (!e || !e.ok) return;   // una cantidad sin la marca «comí» no es una comida registrada
        const a = porId[id];
        noms.push(a && a.nombre ? String(a.nombre) : 'alimento sin nombre');
        if (a && a.sana === true) s++; else if (a && a.sana === false) n++; else u++;
      });
      const est = n ? 'n' : s ? 's' : u ? 'u' : 'x';
      return { id: m.id, label: m.label, est, noms };
    });
    const cnt = k => ms_.filter(x => x.est === k).length;
    return { f, futuro, esHoy: f === hoy(), ms: ms_, s: cnt('s'), n: cnt('n'), u: cnt('u') };
  }
  function semanaDe(off) {
    const lunes = sumar(sumar(hoy(), -dow(hoy())), -7 * off), porId = {}, reg = registro();
    alimentos().forEach(a => { if (a.id != null) porId[a.id] = a; });
    return [0, 1, 2, 3, 4, 5, 6].map(i => diaDe(sumar(lunes, i), porId, reg));
  }
  const rangoDe = d => `${dnum(d[0].f)}${mes(d[0].f) !== mes(d[6].f) ? ' ' + mes(d[0].f) : ''} – ${dnum(d[6].f)} ${mes(d[6].f)}`;
  const veces = n => `${n} ${n === 1 ? 'vez' : 'veces'}`;

  // ── Dibujo ──
  function plato(d, i) {
    const R = 34, c = 44, N = d.ms.length || 1;
    let s = `<svg viewBox="0 0 88 88" aria-hidden="true"><defs><pattern id="t7j-pz-${i}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" style="fill:var(--sc);fill-opacity:.18"/><rect width="2.2" height="5" style="fill:var(--sc)"/></pattern></defs>`;
    d.ms.forEach((m, k) => {
      const a0 = k / N * Math.PI * 2 - Math.PI / 2 + .09, a1 = (k + 1) / N * Math.PI * 2 - Math.PI / 2 - .09, p = (a, r) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
      s += `<path class="t7j-arc ${m.est}" style="animation-delay:${k * 70}ms${m.est === 'n' ? `;stroke:url(#t7j-pz-${i})` : ''}" d="M${p(a0, R)}A${R} ${R} 0 0 1 ${p(a1, R)}" fill="none"/>`;
    });
    const cl = d.s + d.n;
    return s + `<text x="44" y="49" text-anchor="middle" class="t7j-ct${cl ? '' : ' vacio'}">${cl ? `${d.s}/${cl}` : '—'}</text></svg>`;
  }
  function ariaDia(d, i) {
    const nom = `${DIAS_N[i]} ${dnum(d.f)}`;
    if (d.futuro) return `${nom}: todavía no llegó`;
    const reg = d.ms.filter(m => m.est !== 'x').length;
    if (!reg) return `${nom}: sin comidas registradas`;
    return `${nom}: ${reg} de ${d.ms.length} comidas registradas, ${d.s} sanas, ${d.n} no tan sanas${d.u ? `, ${d.u} sin clasificar` : ''}`;
  }
  function boton(d, i) {
    return `<button type="button" class="t7j-d${selDia === i ? ' sel' : ''}${d.esHoy ? ' hoy' : ''}${d.futuro ? ' fut' : ''}" data-i="${i}" data-est="${d.ms.map(m => m.est).join('')}" aria-label="${esc(ariaDia(d, i))}" aria-pressed="${selDia === i}" onclick="T7J10.dia(${i})">${plato(d, i)}<span class="t7j-dl">${DL[i]}<small>${dnum(d.f)}</small></span></button>`;
  }
  function kpis(dias, esta) {
    const s = dias.reduce((a, d) => a + d.s, 0), n = dias.reduce((a, d) => a + d.n, 0), u = dias.reduce((a, d) => a + d.u, 0), reg = s + n + u;
    const cuando = esta ? 'esta semana' : 'esa semana';
    if (!reg) return `<div><span class="t7b-lbl">Comidas sanas</span><span class="t7b-big" data-s="0">—</span></div><div class="t7b-sub2 t7j-lec">Sin comidas registradas ${cuando}. Se cargan desde el registro de comida.</div>`;
    const big = s + n ? `<span class="t7b-big" data-s="${s}">${s}<small> de ${s + n} clasificadas</small></span>` : '<span class="t7b-big">—</span>';
    // Lectura: qué comida se falla más (cuántos días salió «no tan sana»), y el mejor día si es único.
    const porComida = comidas().map((m, k) => [m.label, dias.filter(d => d.ms[k] && d.ms[k].est === 'n' && !d.futuro).length]);
    const mx = Math.max(0, ...porComida.map(x => x[1]));
    let l = [];
    if (mx) { const quien = porComida.filter(x => x[1] === mx).map(x => `<b>${esc(x[0].toLowerCase())}</b>`); l.push(`La que más se te escapa: ${quien.join(' y ')} (${veces(mx)} no tan sana${quien.length > 1 ? ' cada una' : ''}).`); }
    else if (s + n) l.push('Ninguna comida salió no tan sana ' + cuando + '.');
    else l.push('Los alimentos registrados no están clasificados como sanos o no sanos: sin eso no se puede decir cuál se escapa.');
    const ms_ = Math.max(0, ...dias.map(d => d.s)), mejores = dias.map((d, i) => [d, i]).filter(x => ms_ && x[0].s === ms_);
    if (mejores.length === 1) { const [d, i] = mejores[0]; l.push(`Mejor día: <b>${DIAS_N[i]}</b>, ${d.s} de ${d.s + d.n + d.u} registradas sanas.`); }
    if (u) l.push(`${u} ${u === 1 ? 'comida tiene' : 'comidas tienen'} alimentos sin clasificar: no cuentan ni como sanas ni como no sanas.`);
    return `<div><span class="t7b-lbl">Comidas sanas</span>${big}<span class="t7b-sub2">${reg} ${reg === 1 ? 'comida registrada' : 'comidas registradas'}</span></div><div class="t7b-sub2 t7j-lec">${l.join(' ')}</div>`;
  }
  function detalle(d, i, rango, esta) {
    if (!d) return `<div class="t7j-hint"><b>${esta ? 'Esta semana' : 'Semana pasada'}</b> · ${rango}. Tocá un día para ver sus comidas.</div>`;
    const t = `${DIAS_N[i][0].toUpperCase() + DIAS_N[i].slice(1)} ${dnum(d.f)}`;
    if (d.futuro) return `<div class="t7j-hint"><b>${t}</b> · este día todavía no llegó.</div>`;
    return `<div class="t7j-hint"><b>${t}</b>${d.esHoy ? ' · hoy' : ''}</div><div class="t7j-ml">${d.ms.map(m => `<div class="${m.est}"><span class="t7j-mn">${esc(m.label)}${m.noms.length ? `<small>${m.noms.map(esc).join(', ')}</small>` : ''}</span><span class="t7j-chip">${ETQ[m.est]}</span></div>`).join('')}</div>`;
  }
  function jugar(card) {
    if (!card || reducido()) return;
    card.classList.remove('t7j-play'); void card.offsetWidth; card.classList.add('t7j-play');
    clearTimeout(card._pt); card._pt = setTimeout(() => card.classList.remove('t7j-play'), 1500);
  }
  function render() {
    const card = document.getElementById('t7j10-card'); if (!card) return;
    const dias = semanaDe(semOff), esta = semOff === 0;
    if (selDia == null && esta && !card._tocado) selDia = dow(hoy());
    const sinAlim = !alimentos().some(a => !a.archivado);
    card.innerHTML = `<div class="card-title">🥗 Dieta <span class="t7b-tabs" role="group" aria-label="Semana"><button type="button" class="${esta ? 'on' : ''}" aria-pressed="${esta}" data-w="0" onclick="T7J10.semana(0)">Esta</button><button type="button" class="${esta ? '' : 'on'}" aria-pressed="${!esta}" data-w="1" onclick="T7J10.semana(1)">Pasada</button></span> <small class="t7j-rango">${rangoDe(dias)}</small></div>
      <div class="t7j-k" id="t7j10-k">${kpis(dias, esta)}</div>
      ${sinAlim ? '<p class="t7b-vacio">Todavía no cargaste alimentos: armá tu biblioteca desde el registro de comida.</p>' : ''}
      <div class="t7j-wk" id="t7j10-wk">${dias.map(boton).join('')}</div>
      <div class="t7j-leg"><span><i class="s"></i>Sana</span><span><i class="n"></i>No tan sana</span><span><i class="u"></i>Sin clasificar</span><span><i class="x"></i>Sin registrar</span></div>
      <p class="t7j-nota">Una comida cuenta como no tan sana si tiene aunque sea un alimento no sano marcado.</p>
      <div class="t7j-det" id="t7j10-det" aria-live="polite">${detalle(selDia == null ? null : dias[selDia], selDia, rangoDe(dias), esta)}</div>
      <button type="button" class="ent-full t7j-abrir" onclick="if(window.openDietaOverlay)openDietaOverlay()">Abrir registro de comida →</button>`;
    if (play) {
      if (card.offsetParent !== null) { jugar(card); play = false; }
      else if (window.IntersectionObserver && !card._io) {   // la pestaña Salud todavía no se vio: anima cuando aparece
        card._io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { card._io.disconnect(); card._io = null; if (play) { play = false; jugar(card); } } });
        card._io.observe(card);
      }
    }
  }

  return {
    render,
    semana(o) { semOff = o ? 1 : 0; const card = document.getElementById('t7j10-card'); if (card) card._tocado = false; selDia = null; play = true; render(); },
    dia(i) {
      const card = document.getElementById('t7j10-card'); if (!card) return;
      selDia = selDia === i ? null : i; card._tocado = true;
      const dias = semanaDe(semOff);
      card.querySelectorAll('.t7j-d').forEach(b => { const on = +b.dataset.i === selDia; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
      document.getElementById('t7j10-det').innerHTML = detalle(selDia == null ? null : dias[selDia], selDia, rangoDe(dias), semOff === 0);
    },
  };
})();
window.T7J10 = T7J10;
