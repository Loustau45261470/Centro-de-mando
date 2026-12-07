'use strict';
// ════════════════════════════════════════════════════════════════════════
// CASCADA DEL PATRIMONIO (Tanda 7 · J9) — de dónde salió la diferencia entre el patrimonio de principio y el de fin de mes.
// Finanzas → Patrimonio, debajo del gráfico de evolución. SOLO LECTURA: lee S, nunca lo escribe, y no cambia ningún cálculo existente.
//
// Reglas de honestidad (memoria «métricas honestas»): un escalón sin dato NO se dibuja ni se inventa; la pieza dice cuáles faltan y por qué.
// Lo que los escalones no explican se muestra con su nombre y su monto («Sin explicar»), nunca se fuerza a que cierre.
//
// Misma base que _repPatrimonio (reportes.js), que ya resolvió estas reglas:
//   · Principio/fin = el último registro de S.nwHistory ANTES del día 1 / hasta el último día del mes, a no más de 7 días. Ambos con c:1 (mismo método).
//   · El patrimonio de la app suma los saldos sin distinguir moneda → se restan las cuentas en dólares (la pieza es solo en pesos).
//   · Los escalones salen de lo ocurrido entre las dos fechas de los registros (la pieza dice cuáles son), no entre el 1 y el 30 a ciegas.
// Escalones: Ingresos, Gastos (movimientos con cuenta, sin tarjeta, sin ventas de cartera), Cuotas (compras con tarjeta del período, ENTERAS:
// el crédito usado sube el día de la compra), Rendimiento (cuentas de inversión: variación del saldo − lo movido hacia ellas − lo cargado en ellas
// + ganancia/pérdida de ventas realizadas), Tipo de cambio (nunca: la app no guarda cotización, ver `faltan`).
// calcular() es pura (sin DOM ni S); render() es la única que lee S y dibuja.
// ════════════════════════════════════════════════════════════════════════
(function (root) {
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const TOL_DIAS = 7;
  const r2 = n => Math.round(n * 100) / 100;
  const esArs = x => !x || !x.currency || x.currency === 'ARS';
  const dias = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  const ultimoDia = mk => { const [y, m] = mk.split('-').map(Number); return mk + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0'); };
  const mesAnterior = mk => { const [y, m] = mk.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
  const mesLabel = mk => MESES[+mk.slice(5, 7) - 1] + ' ' + mk.slice(0, 4);
  const ddmm = f => f.slice(8, 10) + '/' + f.slice(5, 7);
  const no = motivo => ({ ok: false, motivo });

  // Saldo de una cuenta en la fecha de un registro: número si hay registro propio ese día; 'noexiste' si ese día hay registro de otras
  // cuentas pero no de ésta (todavía no existía); null si ese día no hay ningún registro por cuenta (no se sabe).
  function saldoEn(datos, id, fecha) {
    let hay = false;
    for (const h of datos.accountHistory || []) {
      if (!h || h.date !== fecha) continue;
      hay = true;
      if (h.accountId === id) return +h.balance || 0;
    }
    return hay ? 'noexiste' : null;
  }

  // ¿Esta compra con tarjeta sube el crédito usado? (tarjeta con arranque: las anteriores al corte no cuentan; misma regla que reportes.js)
  function cuentaCargo(datos, c) {
    const k = (datos.cards || []).find(x => x && x.id === c.cardId);
    if (!k || !(typeof k.resetAt === 'number' && k.resetAt > 0)) return true;
    const ms = typeof c.id === 'string' && c.id.length >= 8 ? parseInt(c.id.slice(0, 8), 36) : NaN;
    if (isFinite(ms) && ms >= Date.UTC(2020, 0, 1) && ms <= Date.UTC(2100, 0, 1)) return ms > k.resetAt;
    const d = new Date(k.resetAt), dia = k.resetDay || (d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    return c.date > dia;
  }

  // datos = { hoy, cuentas: S.accounts, invIds: ids de las cuentas de inversión (categoría invest y no cash), nwHistory, accountHistory, transactions, cardCharges, cards, moves }
  function calcular(datos, mk) {
    datos = datos || {};
    const desde = mk + '-01', hasta = ultimoDia(mk);
    if (datos.hoy && datos.hoy.slice(0, 7) <= mk) return no('El mes todavía no terminó.');
    const h = (datos.nwHistory || []).filter(p => p && p.date).slice().sort((a, b) => a.date.localeCompare(b.date));
    let ini = null, fin = null;
    h.forEach(p => { if (p.date < desde) ini = p; if (p.date <= hasta) fin = p; });
    if (!ini || !fin || fin.date < desde) return no('No hay registros del patrimonio al principio y al final de ' + mesLabel(mk) + '.');
    if (dias(ini.date, desde) > TOL_DIAS) return no('No hay un registro del patrimonio cerca del principio de ' + mesLabel(mk) + ' (el último anterior es del ' + ddmm(ini.date) + ').');
    if (dias(fin.date, hasta) > TOL_DIAS) return no('No hay un registro del patrimonio cerca del final de ' + mesLabel(mk) + ' (el último es del ' + ddmm(fin.date) + ').');
    if (ini.c !== 1 || fin.c !== 1) return no('Los registros viejos del patrimonio se calculaban distinto y no se pueden comparar.');

    // Solo pesos: el patrimonio de la app suma los dólares como si fueran pesos, así que se restan.
    const cuentas = datos.cuentas || [];
    const usd = cuentas.filter(a => !esArs(a));
    let adjIni = 0, adjFin = 0;
    for (const a of usd) {
      const i = saldoEn(datos, a.id, ini.date), f = saldoEn(datos, a.id, fin.date);
      if (i === null || f === null) return no('Hay cuentas en dólares y no hay historial suficiente para sacarlas del patrimonio.');
      adjIni += i === 'noexiste' ? 0 : i; adjFin += f === 'noexiste' ? 0 : f;
    }
    const inicio = r2((+ini.value || 0) - adjIni), final = r2((+fin.value || 0) - adjFin);
    const variacion = r2(final - inicio);

    const invSet = new Set(datos.invIds || []);
    const enPeriodo = f => !!f && f > ini.date && f <= fin.date;
    let ing = 0, gas = 0, realizado = 0, nRealizado = 0, directoInv = 0;
    (datos.transactions || []).forEach(t => {
      if (!t || !esArs(t) || t.pending || t.cardChargeId || !enPeriodo(t.date)) return;
      const m = +t.amount || 0, signo = t.type === 'income' ? 1 : t.type === 'expense' ? -1 : 0;
      if (!signo) return;
      if (t.accountId && invSet.has(t.accountId)) directoInv += signo * m;
      if (t.category === 'invest') { realizado += signo * m; nRealizado++; return; }   // ganancia/pérdida de una venta: es rendimiento, no ahorro
      if (signo > 0) ing += m; else gas += m;
    });
    let cuotas = 0;
    (datos.cardCharges || []).forEach(c => {
      if (!c || !esArs(c) || !enPeriodo(c.date) || c.mode === 'advance' || !cuentaCargo(datos, c)) return;
      cuotas += +c.amount || 0;
    });
    ing = r2(ing); gas = r2(gas); cuotas = r2(cuotas);

    const faltan = [];
    // Rendimiento
    let rend = null;
    const inv = cuentas.filter(a => a && invSet.has(a.id) && esArs(a));
    if (!inv.length) {
      if (nRealizado) rend = r2(realizado);
      else faltan.push({ id: 'rend', label: 'Rendimiento', motivo: 'no hay cuentas de inversión en pesos.' });
    } else {
      let bi = 0, bf = 0, falla = null;
      for (const a of inv) {
        const i = saldoEn(datos, a.id, ini.date), f = saldoEn(datos, a.id, fin.date);
        if (typeof i !== 'number' || typeof f !== 'number') { falla = a; break; }
        bi += i; bf += f;
      }
      if (falla) faltan.push({ id: 'rend', label: 'Rendimiento', motivo: 'la cuenta «' + (falla.name || 'de inversión') + '» no tiene saldo registrado al principio o al final del período (por ejemplo, se creó dentro del mes).' });
      else {
        let movido = 0;
        (datos.moves || []).forEach(m => {
          if (!m || !enPeriodo(m.date)) return;
          const a = +m.amount || 0;
          if (invSet.has(m.to)) movido += a;
          if (invSet.has(m.from)) movido -= a;
        });
        rend = r2((bf - bi) - movido - directoInv + realizado);
      }
    }
    // Tipo de cambio: la app no guarda ninguna cotización y el patrimonio no convierte dólares.
    faltan.push({ id: 'fx', label: 'Tipo de cambio', motivo: usd.length
      ? 'la app no guarda la cotización del dólar, así que no se puede medir cuánto cambió tu patrimonio por eso. Tus cuentas en dólares no entran en esta cascada.'
      : 'no tenés cuentas en dólares, así que no hay nada que medir.' });

    const ahorro = r2(ing - gas - cuotas);
    const resto = r2(variacion - ahorro - (rend || 0));
    const escal = [{ id: 'ini', label: 'Principio de mes', v: inicio, k: 't' },
      { id: 'ing', label: 'Ingresos', v: ing, k: ing >= 0 ? 'p' : 'n' },
      { id: 'gas', label: 'Gastos', v: -gas, k: gas > 0 ? 'n' : 'p' },
      { id: 'cuo', label: 'Cuotas', v: -cuotas, k: cuotas > 0 ? 'n' : 'p' }];
    if (rend !== null) escal.push({ id: 'rend', label: 'Rendimiento', v: rend, k: rend >= 0 ? 'p' : 'n' });
    if (Math.abs(resto) >= 0.5) escal.push({ id: 'resto', label: 'Sin explicar', v: resto, k: 'u' });
    escal.push({ id: 'fin', label: 'Fin de mes', v: final, k: 't' });
    return { ok: true, mk, mesLabel: mesLabel(mk), ini: { date: ini.date }, fin: { date: fin.date }, inicio, final, variacion,
      pct: inicio > 0 ? r2(variacion / inicio * 100) : null, ing, gas, cuotas, ahorro, rend, resto, hayUsd: usd.length > 0, escalones: escal, faltan };
  }

  // Último mes completo con registro de principio y de fin. Si ninguno sirve, devuelve el motivo del mes anterior al actual (estado vacío).
  function mesPorDefecto(datos) {
    const hoy = (datos && datos.hoy) || '';
    let mk = mesAnterior(hoy.slice(0, 7)), primero = null;
    for (let i = 0; i < 12; i++, mk = mesAnterior(mk)) {
      const r = calcular(datos, mk);
      if (i === 0) primero = r;
      if (r.ok) return r;
    }
    return primero;
  }

  // ── Dibujo ──
  const esc = s => (typeof escHtml === 'function' ? escHtml(String(s)) : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const money = v => fmtMoney(v, 'USD');   // mismo formato que el total del Patrimonio ($ con punto de miles)
  const signed = v => (v < 0 ? '−' : '+') + ' ' + money(Math.abs(v));
  const pct1 = n => n.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function datosDeS() {
    const S_ = typeof S !== 'undefined' ? S : {};   // S es un let global de app.js: no cuelga de window
    return { hoy: typeof getActiveDate === 'function' ? getActiveDate() : new Date().toISOString().slice(0, 10),
      cuentas: S_.accounts, invIds: (S_.accounts || []).filter(a => a && a.type === 'invest' && !(typeof acctIsCash === 'function' && acctIsCash(a))).map(a => a.id),
      nwHistory: S_.nwHistory, accountHistory: S_.accountHistory, transactions: S_.transactions, cardCharges: S_.cardCharges, cards: S_.cards, moves: S_.moves };
  }

  // Eje cortado: el piso va por debajo del valor más bajo de la cascada, redondeado a un número «lindo».
  function ejeCortado(esc_) {
    let run = 0; const vals = [];
    esc_.forEach(e => { if (e.k === 't') run = e.v; else run += e.v; vals.push(e.k === 't' ? e.v : run, e.k === 't' ? e.v : run - e.v); });
    const mn = Math.min(...vals), mx = Math.max(...vals), rango = (mx - mn) || Math.max(Math.abs(mx) * 0.1, 1);
    const p = Math.pow(10, Math.floor(Math.log10(rango))), paso = [1, 2, 5, 10].map(m => m * p).find(s => rango / s <= 5) || 10 * p;
    return { lo: Math.floor((mn - rango * 0.35) / paso) * paso, hi: mx + rango * 0.14, paso };
  }

  function barras(res, lo) {
    let run = 0;
    return res.escalones.map(e => {
      let a, b;
      if (e.k === 't') { a = lo; b = e.v; run = e.v; } else { a = run; b = run + e.v; run = b; }
      return Object.assign({}, e, { a: Math.min(a, b), b: Math.max(a, b), end: run });
    });
  }

  function svgCascada(res, W) {
    const ej = ejeCortado(res.escalones), LO = ej.lo, HI = ej.hi, bars = barras(res, LO), N = bars.length;
    const horiz = W < 700;
    const lbl = b => b.k === 't' ? money(b.v) : signed(b.v);
    const desc = res.escalones.map(e => e.label + ' ' + (e.k === 't' ? money(e.v) : signed(e.v))).join(', ');
    let s;
    if (!horiz) {
      const left = 8, cw = (W - left) / N, bw = Math.min(52, cw * 0.48), top = 26, ch = 220, y = v => top + ch - (v - LO) / (HI - LO) * ch, H = top + ch + 64;
      s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(desc)}">`;
      for (let g = Math.ceil(LO / ej.paso) * ej.paso; g <= HI; g += ej.paso) s += `<line class="nwc-grid" x1="${left}" x2="${W}" y1="${y(g)}" y2="${y(g)}"/>`;
      bars.forEach((b, i) => {
        const cx = left + (i + 0.5) * cw, x = cx - bw / 2, yt = y(b.b), yb = y(b.a);
        if (i < N - 1) { const ny = y(b.end); s += `<line class="nwc-link" x1="${x + bw}" x2="${left + (i + 1.5) * cw - bw / 2}" y1="${ny}" y2="${ny}"/>`; }
        s += `<rect class="nwc-bar nwb-${b.k}" style="animation-delay:${i * 110}ms" x="${x}" y="${yt}" width="${bw}" height="${Math.max(2, yb - yt)}" rx="4"><title>${esc(b.label + ': ' + lbl(b))}</title></rect>`;
        if (b.k === 't') { const zy = top + ch - 6; s += `<path class="nwc-zig" d="M${x - 2} ${zy}l${bw / 4} -5l${bw / 4} 5l${bw / 4} -5l${bw / 4 + 4} 5"/>`; }
        s += `<text class="nwc-val nwc-v${b.k}" x="${cx}" y="${yt - 8}" text-anchor="middle">${esc(lbl(b))}</text>`;
        const w = b.label.split(' '), l1 = w.length > 2 ? w.slice(0, 2).join(' ') : w[0], l2 = w.length > 2 ? w.slice(2).join(' ') : w.slice(1).join(' ');
        s += `<text class="nwc-nom" x="${cx}" y="${top + ch + 18}" text-anchor="middle">${esc(l1)}</text>${l2 ? `<text class="nwc-nom" x="${cx}" y="${top + ch + 33}" text-anchor="middle">${esc(l2)}</text>` : ''}`;
      });
      return { svg: s + `</svg>`, horiz };
    }
    const lab = 108, der = 96, rh = 20, gap = 14, top = 4, x = v => lab + (v - LO) / (HI - LO) * (W - lab - der), H = top + N * (rh + gap);
    s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(desc)}">`;
    bars.forEach((b, i) => {
      const yy = top + i * (rh + gap), x0 = x(b.a), x1 = x(b.b);
      if (i < N - 1) { const nx = x(b.end); s += `<line class="nwc-link" x1="${nx}" x2="${nx}" y1="${yy + rh}" y2="${yy + rh + gap}"/>`; }
      s += `<text class="nwc-nom" x="0" y="${yy + rh / 2 + 4}">${esc(b.label)}</text>`;
      s += `<rect class="nwc-bar nwb-${b.k}" style="animation-delay:${i * 100}ms" x="${x0}" y="${yy}" width="${Math.max(2, x1 - x0)}" height="${rh}" rx="4"><title>${esc(b.label + ': ' + lbl(b))}</title></rect>`;
      s += `<text class="nwc-val nwc-v${b.k}" x="${x1 + 6}" y="${yy + rh / 2 + 4}">${esc(lbl(b))}</text>`;
    });
    return { svg: s + `</svg>`, horiz };
  }

  let _res = null, _animKey = null, _animar = false, _ro = null, _rafId = 0;

  function dibujar() {
    const box = document.getElementById('nwcPlot');
    if (!box || !_res || !_res.ok) return;
    const W = Math.floor(box.clientWidth);
    if (!W) return;   // pestaña oculta: el ResizeObserver vuelve a llamar cuando aparece
    const { svg, horiz } = svgCascada(_res, W);
    box.className = 'nwc-plot' + (horiz ? ' nwc-h' : '') + (_animar ? ' nwc-anim' : '');
    box.innerHTML = svg;
    _animar = false;
    const ej = ejeCortado(_res.escalones);
    const nota = document.getElementById('nwcEje');
    if (nota) nota.textContent = 'El eje está cortado: las barras arrancan en ' + money(ej.lo) + ', no en cero.';
  }

  function render() {
    const el = document.getElementById('nwCascada');
    if (!el) return;
    const res = mesPorDefecto(datosDeS());
    _res = res;
    const abrir = document.getElementById('nwcAbrir');
    if (!res.ok) {
      _animKey = null;
      if (abrir) abrir.hidden = true;
      el.innerHTML = `<p class="nwc-vacio" id="nwcVacio">No se puede armar todavía. ${esc(res.motivo)}</p>`;
      return;
    }
    const key = JSON.stringify([res.mk, res.escalones.map(e => e.v)]);
    _animar = key !== _animKey; _animKey = key;
    const up = res.variacion >= 0;
    const kpi = `<div class="nwc-k"><div><span class="nwc-l">Fin de mes</span><b class="w">${esc(money(res.final))}</b></div>
      <div><span class="nwc-l">Variación</span><b class="${up ? '' : 'neg'}">${esc(signed(res.variacion))}</b></div>
      ${res.pct != null ? `<div><span class="nwc-l">En porcentaje</span><b class="${up ? '' : 'neg'}">${up ? '+' : '−'}${esc(pct1(Math.abs(res.pct)))} %</b></div>` : ''}</div>`;
    const fila = (c, t, v) => `<div class="nwc-r"><i class="nwc-d nwc-d${c}" aria-hidden="true"></i><span>${t}</span><b class="mono">${esc(signed(v))}</b></div>`;
    const filas = [fila('a', 'Lo que ahorraste vos', res.ahorro)];
    if (res.rend !== null) filas.push(fila('i', 'Lo que hicieron tus inversiones', res.rend));
    const rendSinMedir = res.rend === null && res.faltan.some(f => f.id === 'rend' && /^la cuenta/.test(f.motivo));
    let notaResto = '';
    if (Math.abs(res.resto) >= 0.5) {
      filas.push(fila('u', 'Sin explicar', res.resto));
      notaResto = `<p class="nwc-rn">Sin explicar: ${rendSinMedir ? 'incluye lo que hicieron tus inversiones, que este mes no se pudo medir, y' : 'son'} ajustes de saldo y movimientos que la app no registró.</p>`;
    }
    let split = '';
    if (res.variacion > 0 && res.ahorro >= 0 && (res.rend || 0) >= 0 && res.resto >= 0 && (res.ahorro + (res.rend || 0) + res.resto) > 0) {
      const t = res.ahorro + (res.rend || 0) + res.resto;
      // Porcentajes que suman 100: se redondea y la diferencia de redondeo va a la parte más grande.
      const pz = [res.ahorro, res.rend || 0, res.resto].map(v => (v > 0 ? Math.round(v / t * 100) : 0));
      const dif = 100 - pz.reduce((x, y) => x + y, 0);
      if (dif) { const k = [res.ahorro, res.rend || 0, res.resto].reduce((m, v, i, arr) => (v > arr[m] ? i : m), 0); pz[k] += dif; }
      split = `<div class="nwc-split" aria-hidden="true">${[['a', res.ahorro], ['i', res.rend || 0], ['u', res.resto]].filter(p => p[1] > 0).map(p => `<i class="nwc-s${p[0]}" style="flex:${p[1] / t}"></i>`).join('')}</div>
        <div class="nwc-spl">${res.ahorro > 0 ? `<span>Ahorro propio · ${pz[0]} %</span>` : ''}${(res.rend || 0) > 0 ? `<span>Inversiones · ${pz[1]} %</span>` : ''}${res.resto > 0 ? `<span>Sin explicar · ${pz[2]} %</span>` : ''}</div>`;
    }
    const notas = [`<b>Cuotas</b>: las compras con tarjeta hechas en el período, por su total. El patrimonio baja el día que comprás, no cuota por cuota.`]
      .concat(res.faltan.map(f => `<b>${esc(f.label)}</b> no se muestra: ${esc(f.motivo)}`));
    if (res.hayUsd) notas.push('Esta cascada es solo en pesos: las cuentas en dólares no están en estas cifras, así que no coinciden con el total de arriba.');
    el.innerHTML = `<div class="nwc-t">${esc(res.mesLabel)} <small>del ${esc(ddmm(res.ini.date))} al ${esc(ddmm(res.fin.date))}</small></div>
      ${kpi}
      <div id="nwcPlot" class="nwc-plot" aria-label="Cascada de la variación del patrimonio"></div>
      <p class="nwc-eje" id="nwcEje"></p>
      <div class="nwc-ins">${filas.join('')}${split}${notaResto}</div>
      <details class="nwc-mas"><summary>Cómo se calcula</summary><ul class="nwc-notas">${notas.map(n => `<li>${n}</li>`).join('')}</ul></details>`;
    if (abrir) {
      abrir.hidden = false;
      abrir.innerHTML = `<span class="nwc-abrir-l">${esc(res.mesLabel.split(' ')[0])}</span><b class="mono${up ? '' : ' neg'}">${esc(signed(res.variacion))}</b><span class="nwc-abrir-cta">¿De dónde salió? ›</span>`;
      abrir.setAttribute('aria-label', 'Variación del patrimonio en ' + res.mesLabel + ': ' + signed(res.variacion) + '. Ver de dónde salió');
    }
    dibujar();
    if (!_ro && typeof ResizeObserver === 'function') {
      _ro = new ResizeObserver(() => { cancelAnimationFrame(_rafId); _rafId = requestAnimationFrame(dibujar); });
      _ro.observe(el);
    }
  }

  // La cascada vive en una ventana (patrón CMOverlay.relocate): se abre desde el renglón #nwcAbrir de la tarjeta Patrimonio.
  let _abrirOv = null;
  root.openCascadaOverlay = function () {
    if (!root.CMOverlay) return;
    if (!_abrirOv) _abrirOv = CMOverlay.relocate({ id: 'ov-cascada', accent: '#22C55E', eyebrow: 'FINANZAS · PATRIMONIO', title: 'Variación del mes', sourceId: 'nwCascada' });
    _abrirOv();
    requestAnimationFrame(dibujar);
  };

  root.CMCascada = { calcular, mesPorDefecto, render };
})(typeof window !== 'undefined' ? window : globalThis);
