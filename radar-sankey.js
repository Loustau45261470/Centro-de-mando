// Radar v3 · V7+V8 · «Ingresos y gastos» (Sankey) (window.RadarSankey).
// Cinco columnas: quién le paga · lo que cobra · el servicio · la operación · lo que queda. Todo sale de RadarNumeros.flujo() (§4.4 de specs/radar-a-v3.md):
// acá no se calcula nada, solo se dibuja. La columna de segmentos muestra UN nodo «Ingresos» + FUENTE PENDIENTE «segmentos» (tanda 2): no se inventa el desglose.
// Banco o empresa sin costo de ventas: no hay «ganancia bruta», el gráfico arranca en los ingresos. Período en pérdida (pend): panel con la explicación, sin flujos.
// Luz y movimiento (referencia: holo-anillos.js —bloques que se encienden de a uno, halo que respira— y tenencias-graficos.js —barras que crecen con degradé y resplandor—):
// las cintas se dibujan de izquierda a derecha (en el celular, de arriba hacia abajo), los nodos se encienden, el beneficio neto respira, las partículas recién salen cuando la cinta
// de su columna ya se dibujó (SMIL con begin > entrada, ocultas antes) y el hover atenúa el resto con una línea punteada que corre. Con prefers-reduced-motion todo queda quieto
// (radar-a.css) y sin partículas.
// V8: por debajo de 640 px de ancho el gráfico es VERTICAL (columnas → filas, rótulo bajo cada barra, sin scroll horizontal); tocar un flujo abre el panel «n de N» (mini barras de
// 3 años, qué es, por qué importa, fuente); debajo del gráfico: la cuenta con signos, «Ver en tabla» y «Cómo leer».
// Se monta como complemento de la pestaña Resumen (RadarFicha.registrarExtra) hasta que V12 lo ubique dentro de su propio panel.
// Orden de carga: radar-hud.js → radar-numeros.js → radar-ficha.js → radar-sankey.js. Estilos: radar-a.css.
(function () {
  'use strict';
  if (window.RadarSankey || !window.RadarHUD || !window.RadarNumeros) return;

  const H = window.RadarHUD, RN = window.RadarNumeros;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const nf = H.nf, f2 = H.f2, esc = H.esc;
  const P = (v, d = 1) => H.P(v, d);
  const cls = v => (v > 0 ? 'rda-up' : v < 0 ? 'rda-dn' : 'rda-fl');

  const COLOR = { seg: '#2F80ED', ing: '#3BA4FF', bru: '#22D3EE', cos: '#5C7491', otr: '#7DD3FC', otrn: '#5C7491', ai: '#38C6F0', gop: '#5C7491', net: '#1DB954', tax: '#5C7491' };
  const COSTO = new Set(['cos', 'gop', 'tax', 'otrn']);          // lo que se va: cintas más tenues, color gris
  const ORD = [['seg'], ['ing'], ['bru', 'cos', 'otr'], ['ai', 'gop', 'otrn'], ['net', 'tax']];   // orden dentro de cada columna (fila en vertical)
  const COLS = ['QUIÉN LE PAGA', 'LO QUE COBRA', 'EL SERVICIO', 'LA OPERACIÓN', 'LO QUE QUEDA'];
  const K = 3.2, C0 = 48, NW = 12, GP = 10;                       // escritorio: px por punto de ingresos, borde superior, ancho de nodo, hueco entre nodos
  const VT_MAX = 640;                                            // por debajo de este ancho, versión vertical

  let _sy = null, _fm = 'pc', _T = null, _open = -1;             // año, formato (% | montos), empresa a la que pertenecen y flujo abierto en el panel (-1 = ninguno)
  let _sinHl = false;                                            // true mientras se devuelve el foco a una cinta (no debe resaltarla ni abrir el tooltip)
  let _vivo = null;                                              // { box, ctx, r, vt }: el gráfico pintado, para repintarlo si cruza el ancho vertical/horizontal

  // ── formato ──
  const moneda = ctx => { const m = ctx && ctx.modelo && ctx.modelo.moneda && ctx.modelo.moneda.rep; return !m || m === 'USD' ? 'US$' : m; };
  function dinero(v, cur) {
    const a = Math.abs(v), s = a >= 1e9 ? nf(a / 1e9, a / 1e9 >= 100 ? 0 : 1) + ' mil M' : a >= 1e6 ? nf(a / 1e6, a / 1e6 >= 100 ? 0 : 1) + ' M' : nf(a, 0);
    return (v < 0 ? '−' : '') + cur + ' ' + s;
  }
  const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

  // ── geometría (pura) ──
  // r = resultado de RadarNumeros.flujo(); W = ancho del dibujo; vt = versión vertical. Cada nodo: m = posición sobre el eje principal (x en escritorio, y en vertical),
  // a/h = comienzo y tamaño sobre el eje cruzado. En vertical la escala (k) se calcula para que la fila más ancha entre justo en W: nada se desborda.
  function geom(r, W, vt) {
    const nw = vt ? 10 : NW, gp = vt ? 6 : GP, c0 = vt ? 12 : C0;   // vertical: 12 px de aire a cada lado
    const ids = new Set(['seg', 'ing']); r.flujos.forEach(f => { ids.add(f.s); ids.add(f.t); });
    const colDe = id => (id === 'tax' && !r.flujos.some(f => f.t === 'tax') ? 3 : ORD.findIndex(c => c.includes(id)));
    const mains = vt ? (i => 58 + i * 132) : (i => 150 + (W - 150 - 176 - NW) * i / 4);
    const todos = [{ i: -1, s: 'seg', t: 'ing', v: 100 }].concat(r.flujos.map((f, i) => ({ i, s: f.s, t: f.t, v: f.v, f })));
    const val = {};
    ids.forEach(id => { const ent = todos.filter(x => x.t === id).reduce((a, x) => a + x.v, 0), sal = todos.filter(x => x.s === id).reduce((a, x) => a + x.v, 0); val[id] = Math.max(ent, sal); });
    const colocar = (k, minH) => {
      const nodes = {};
      for (let c = 0; c < 5; c++) {
        let y = c0;
        ORD[c].concat(c === 3 ? ['tax'] : []).filter(id => ids.has(id) && colDe(id) === c).forEach(id => {
          const h = Math.max(minH, val[id] * k), a = id === 'otr' ? c0 + 100 * k + 2 * gp : y;
          nodes[id] = { id, col: c, m: mains(c), a, h, v: val[id], c: COLOR[id] };
          if (id !== 'otr') y = a + h + (id === 'ai' ? 2 * gp : gp);
        });
      }
      return nodes;
    };
    const ext = nodes => Math.max(...Object.values(nodes).map(n => n.a + n.h));
    let k = K;
    if (vt) {   // k tal que la fila más ancha llegue a W - 12 (12 px de aire a cada lado). extent(k) es convexa por tramos (la fila más ancha cambia con k): Newton, no una sola recta
      const lim = W - 12, e0 = ext(colocar(0, 2));
      k = Math.max(0.2, (lim - e0) / Math.max(1, ext(colocar(1, 2)) - e0));
      for (let it = 0; it < 6; it++) { const e = ext(colocar(k, 2)), sl = (ext(colocar(k + 0.05, 2)) - e) / 0.05; if (Math.abs(e - lim) < 0.05 || sl <= 0) break; k = Math.max(0.2, k - (e - lim) / sl); }
      if (ext(colocar(k, 2)) > lim) k = Math.max(0.2, k - (ext(colocar(k, 2)) - lim) / Math.max(1, 100));   // red de seguridad: nunca pasarse
    }
    const nodes = colocar(k, 2);
    Object.keys(nodes).forEach(id => { const n = nodes[id]; n.nombre = id === 'seg' ? 'Ingresos' : ((r.nodos.find(x => x.id === id) || {}).nombre || id); });
    // cada cinta sale/entra apilada por la posición del otro extremo (sin cruces de más)
    const sal = {}, ent = {};
    todos.forEach(x => { (sal[x.s] = sal[x.s] || []).push(x); (ent[x.t] = ent[x.t] || []).push(x); });
    const ys = {}, yt = {};
    Object.keys(sal).forEach(id => { let o = 0; sal[id].slice().sort((p, q) => nodes[p.t].a - nodes[q.t].a || p.i - q.i).forEach(x => { ys[x.i] = nodes[id].a + o; o += x.v * k; }); });
    Object.keys(ent).forEach(id => { let o = 0; ent[id].slice().sort((p, q) => nodes[p.s].a - nodes[q.s].a || p.i - q.i).forEach(x => { yt[x.i] = nodes[id].a + o; o += x.v * k; }); });
    const pt = vt ? (m, x) => f2(x) + ' ' + f2(m) : (m, x) => f2(m) + ' ' + f2(x);
    const links = todos.map(x => {
      const A = nodes[x.s], B = nodes[x.t], h = x.v * k, a = ys[x.i], b = yt[x.i], m0 = A.m + nw, m1 = B.m, mm = (m0 + m1) / 2;
      return { i: x.i, s: x.s, t: x.t, v: x.v, f: x.f || null, col: A.col, costo: COSTO.has(x.t), h,
        d: 'M' + pt(m0, a) + 'C' + pt(mm, a) + ' ' + pt(mm, b) + ' ' + pt(m1, b) + 'L' + pt(m1, b + h) + 'C' + pt(mm, b + h) + ' ' + pt(mm, a + h) + ' ' + pt(m0, a + h) + 'Z',
        cd: 'M' + pt(m0, a + h / 2) + 'C' + pt(mm, a + h / 2) + ' ' + pt(mm, b + h / 2) + ' ' + pt(m1, b + h / 2) };
    });
    return { nodes, links, H: vt ? mains(4) + nw + 58 : ext(nodes) + 20, mains, k, nw, vt: !!vt };
  }

  // ── datos ──
  function leer(ctx) {
    const d = ctx.datos || {}, kctx = { emp: ctx.emp, kpis: d.kpis };
    if (!d.historia) return null;
    let sin; try { sin = RN.flujo(d.historia, 9999, kctx); } catch (_) { return null; }   // año imposible: devuelve igual los años disponibles
    const anios = sin.anios || [];
    if (!anios.includes(_sy)) _sy = anios.length ? anios[anios.length - 1] : null;
    try { return RN.flujo(d.historia, _sy == null ? 9999 : _sy, kctx); } catch (_) { return null; }
  }

  // ── pintura ──
  function cuerpo(box, ctx, r) {
    const T = ctx.emp.ticker, nombre = esc(ctx.emp.nombre || T), cur = moneda(ctx), sy = _sy;
    const body = box.querySelector('[data-skb]');
    _vivo = { box, ctx, r, vt: false };
    if (r.pend) {
      body.innerHTML = `<div class="rda-skh"><div><h4 class="rda-hl">${nombre}: sin flujo de ganancias para ${sy != null ? sy : 'este período'}.</h4></div></div>
        <p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>${esc(cap(r.pend))}.</b></p>
        <p class="rda-nt">Cuando el período cierra en pérdida no hay ganancia que repartir: el gráfico de «de cada 100 que cobra, cuánto queda» no tendría sentido y no se dibuja nada estimado.${(r.anios || []).length > 1 ? ' Elegí otro año arriba para ver los demás.' : ''}</p>
        ${H.srcl(esc(r.fuente || 'estados trimestrales guardados'), 'Cálculo con datos guardados, sin revisión editorial')}`;
      return;
    }
    const vt = (body.clientWidth || 1000) < VT_MAX, W = vt ? Math.max(280, body.clientWidth) : Math.max(780, body.clientWidth || 780);
    _vivo.vt = vt;
    const G = geom(r, W, vt), N = G.nodes, nw = G.nw, usd = v => r.total * v / 100, F = r.flujos;
    const lab = v => (_fm === 'pc' ? nf(v, 1) + '%' : dinero(usd(v), cur));
    const net = N.net ? N.net.v : 0, ing = r.total;
    // la cuenta con signos: aportes (otros resultados a favor, impuestos a favor) suman; todo lo demás que se va, resta
    const aportes = F.filter(f => f.k === 'ot' || f.k === 'taxf').reduce((a, f) => a + f.v, 0), gastos = 100 + aportes - net;
    const cuenta = `<p class="rda-nt rda-cuenta" data-cuenta>La cuenta de ${sy}: <b>100,0% ingresos${aportes > 0.05 ? ` + ${nf(aportes, 1)}% otros aportes` : ''} − ${nf(gastos, 1)}% gastos e impuestos = <span style="color:var(--vj-in)">${nf(net, 1)}% ganancia final</span></b>.</p>`;
    const tabla = `<details class="rda-ac" data-tabla><summary>Ver en tabla</summary><div><table class="rda-sktab"><thead><tr><th>Flujo</th><th>% ingresos</th><th>Monto</th><th>vs ${sy - 1}</th></tr></thead><tbody>${F.map(f => `<tr data-k="${f.k}"><td>${esc(f.nombre)}</td><td>${nf(f.v, 1)}%</td><td>${dinero(f.usd, cur)}</td><td class="${f.g != null ? cls(f.g) : ''}">${f.g != null ? P(f.g) : '—'}</td></tr>`).join('')}</tbody></table></div></details>`;
    const comoLeer = `<details class="rda-ac" data-leer><summary>Cómo leer este gráfico</summary><div>Se lee de ${vt ? 'arriba hacia abajo' : 'izquierda a derecha'}. <b>Quién le paga</b>: de qué negocios vienen las ventas (todavía sin desglose). <b>Lo que cobra</b>: el total, que es el 100%. ${r.banco ? '' : '<b>El servicio</b>: lo que queda después del costo de lo vendido. '}<b>La operación</b>: lo que queda después de sueldos, tecnología y marketing (con los otros resultados). <b>Lo que queda</b>: la ganancia final después de impuestos. El ancho de cada flujo es proporcional a su peso sobre los ingresos. Azul = datos; gris = costos; verde = lo que queda.</div></details>`;
    body.innerHTML = `<div class="rda-skh"><div><h4 class="rda-hl">El beneficio neto de ${nombre} equivale al <em class="rda-g rda-fl-v">${nf(net, 1)}%</em> de sus ingresos.</h4>
        <p class="rda-sub2" style="margin:2px 0 0;font:500 11.5px var(--mono);color:var(--tt)">${esc(r.rotulo || '')} · cobró ${dinero(ing, cur)} · pasá el mouse o el dedo por un flujo; tocalo para ver el detalle.</p></div></div>
      <div class="rda-skw"><div class="rda-sk-sc"></div><div class="rda-sktip" role="status"></div></div>
      ${r.banco ? `<p class="rda-nt" data-banco><b>Esta empresa no informa costo de ventas</b>, por eso no hay «ganancia bruta»: el gráfico arranca en sus ingresos y gastos.</p>` : ''}
      ${cuenta}${tabla}${comoLeer}
      <p class="rda-nt rda-pendp" data-pend="segmentos">${H.PEND} <b>segmentos:</b> <span>el desglose de los ingresos por negocio todavía no llegó; la primera columna muestra el total.</span></p>
      ${H.srcl(esc(r.fuente), 'Cálculo con datos guardados, sin revisión editorial')}`;
    const host = body.querySelector('.rda-sk-sc'), id = H.uid(), RM = H.RM;
    let defs = `<defs>${H.glowF(id + 'g', 3)}${H.glowF(id + 'n', 5)}`, links = '', pts = '', nd = '', tx = '';
    G.links.forEach((L, n) => {
      const A = N[L.s], B = N[L.t], inter = L.i >= 0, op = !inter ? .2 : L.costo ? .26 : .4;
      defs += `<linearGradient id="${id}l${n}" x1="0" y1="0" x2="${vt ? 0 : 1}" y2="${vt ? 1 : 0}"><stop offset="0" stop-color="${A.c}"/><stop offset="1" stop-color="${B.c}"/></linearGradient>`;
      const lb = inter ? `data-i="${L.i}" data-k="${L.f.k}" tabindex="0" role="button" aria-label="${esc(L.f.nombre)}: ${nf(L.v, 1)}% de los ingresos"` : 'data-seg="1" aria-hidden="true"';
      links += `<g class="${vt ? 'rda-skin-v' : 'rda-skin'}" style="--d:${(A.col * .28).toFixed(2)}s"><path class="rda-skl${inter ? '' : ' rda-skph'}" ${lb} d="${L.d}" fill="url(#${id}l${n})" fill-opacity="${op}"/><path class="rda-skc" d="${L.cd}"/></g>`;
      if (!RM) {   // las partículas empiezan DESPUÉS de que la cinta de su columna se dibujó (entrada = 0,28 s por columna + 0,9 s): ocultas hasta su begin
        const nP = L.v > 12 ? 2 : 1;
        for (let p = 0; p < nP; p++) {
          const bg = (1.2 + A.col * .3 + p * 1.1 + n * .13).toFixed(2);
          pts += `<circle class="rda-skp" r="${L.t === 'net' ? 2.6 : 2}" fill="${L.t === 'net' ? '#CFFFE0' : L.costo ? '#B8C6D8' : '#E6FDFF'}" filter="url(#${id}g)" opacity="${L.costo ? .6 : .95}" visibility="hidden"><set attributeName="visibility" to="visible" begin="${bg}s"/><animateMotion dur="${(2.2 + n % 3 * .4).toFixed(1)}s" begin="${bg}s" repeatCount="indefinite" path="${L.cd}"/></circle>`;
        }
      }
    });
    defs += '</defs>';
    const ps = 'paint-order:stroke;stroke:#03070D;stroke-width:4px;stroke-linejoin:round';
    COLS.forEach((t, i) => {
      if (i === 2 && r.banco) t = 'OTROS RESULTADOS';
      if (i >= 2 && !Object.values(N).some(o => o.col === i)) return;
      if (vt) tx += `<text class="rda-skh2" x="${W - 2}" y="${f2(i ? G.mains(i) - 7 : 14)}" text-anchor="end">${t}</text>`;
      else tx += `<text class="rda-skh2" x="${f2(i ? G.mains(i) : G.mains(0) + nw)}" y="20" text-anchor="${i ? 'start' : 'end'}">${t}</text><line x1="${f2(G.mains(i))}" x2="${f2(G.mains(i) + nw)}" y1="28" y2="28" stroke="${i === 4 ? '#1DB954' : '#2F80ED'}" stroke-width="2"/>`;
    });
    const lanes = {};   // vertical: carriles de rótulos por fila, para que no se pisen
    Object.values(N).sort((p, q) => p.col - q.col || p.a - q.a).forEach(o => {
      const key = o.id, esNet = key === 'net', cost = COSTO.has(key), vc = esNet ? '#B7F5CE' : cost ? '#AEBBCB' : '#9CC3FF';
      nd += vt
        ? `<rect class="rda-skn rda-skn-r${esNet ? ' rda-sknet' : ''}" data-n="${key}" x="${f2(o.a)}" y="${f2(o.m)}" width="${f2(o.h)}" height="${nw}" rx="3" fill="${o.c}" style="--d:${(o.col * .28 + .1).toFixed(2)}s" filter="url(#${id}${esNet ? 'n' : 'g'})"/>`
        : `<rect class="rda-skn rda-skn-r${esNet ? ' rda-sknet' : ''}" data-n="${key}" x="${f2(o.m)}" y="${f2(o.a)}" width="${nw}" height="${f2(o.h)}" rx="3" fill="${o.c}" style="--d:${(o.col * .28 + .1).toFixed(2)}s" filter="url(#${id}${esNet ? 'n' : 'g'})"/>`;
      if (vt) {   // el rótulo va bajo su barra (sobre ella en la primera fila); si no entra al lado del anterior, baja a otro carril
        const txt = (key === 'seg' ? 'Ingresos sin desglose por negocio' : o.nombre + ' ' + lab(o.v)), tw = txt.length * (esNet ? 7 : 6.15) + 4, L = lanes[o.col] || (lanes[o.col] = []);
        let x = Math.max(2, o.a), ln = 0; if (x + tw > W - 2) x = Math.max(2, W - 2 - tw);
        while (L[ln] != null && x < L[ln] + 8) ln++;
        L[ln] = x + tw;
        const ly = o.col === 0 ? o.m - 6 - ln * 13 : o.m + nw + 13 + ln * 15;
        tx += key === 'seg'
          ? `<text class="rda-skt" data-n="seg" x="${f2(x)}" y="${f2(ly)}" text-anchor="start" style="${ps};font-size:11.5px">Ingresos <tspan class="rda-skmut">sin desglose por negocio</tspan></text>`
          : `<text class="rda-skt" data-n="${key}" x="${f2(x)}" y="${f2(ly)}" text-anchor="start" style="${ps};font-size:${esNet ? 12.5 : 11}px;font-weight:${esNet ? 700 : 500}">${esc(o.nombre)} <tspan class="rda-fl-v" style="fill:${vc};font-size:${esNet ? 13 : 11}px">${lab(o.v)}</tspan></text>`;
        return;
      }
      const izq = o.col === 0, xx = izq ? o.m - 8 : o.m + nw + 8, anc = izq ? 'end' : 'start', una = o.h < 26, cy = o.a + o.h / 2;
      if (key === 'seg') {   // un solo nodo «Ingresos» hasta que lleguen los segmentos: sin cifra propia, solo la pista
        tx += `<text class="rda-skt" data-n="seg" x="${f2(xx)}" y="${f2(cy - 3)}" text-anchor="end" style="${ps};font-size:12px">Ingresos</text><text class="rda-skt rda-skmut" data-n="seg" x="${f2(xx)}" y="${f2(cy + 12)}" text-anchor="end" style="${ps}">sin desglose por negocio</text>`;
        return;
      }
      if (una) tx += `<text class="rda-skt" data-n="${key}" x="${f2(xx)}" y="${f2(cy + 4)}" text-anchor="${anc}" style="${ps};font-size:11.5px">${esc(o.nombre)} <tspan class="rda-fl-v" style="fill:${vc}">${lab(o.v)}</tspan></text>`;
      else tx += `<text class="rda-skt" data-n="${key}" x="${f2(xx)}" y="${f2(cy - 3)}" text-anchor="${anc}" style="${ps};font-size:${esNet ? 13 : 12}px;font-weight:${esNet ? 700 : 500}">${esc(o.nombre)}</text><text class="rda-skt rda-fl-v" data-n="${key}" x="${f2(xx)}" y="${f2(cy + (esNet ? 17 : 13))}" text-anchor="${anc}" style="${ps};fill:${vc};font-size:${esNet ? 20 : 12.5}px${esNet ? ';filter:drop-shadow(0 0 8px #1DB954)' : ''}">${lab(o.v)}</text>`;
    });
    host.innerHTML = `<svg class="rda-sk${vt ? ' rda-sk-v' : ''}" viewBox="0 0 ${W} ${f2(G.H)}" width="${W}" height="${f2(G.H)}" role="group" aria-label="Ingresos y gastos de ${nombre}: ${esc(r.rotulo || '')}">${defs}${links}${nd}${pts}${tx}</svg>`;
    const sv = host.querySelector('svg'), tip = body.querySelector('.rda-sktip'), wrap = body.querySelector('.rda-skw');
    const hl = i => {
      sv.classList.toggle('rda-skhov', i >= 0);
      sv.querySelectorAll('.rda-skl').forEach(p => p.classList.toggle('rda-on', +p.dataset.i === i));
      const f = F[i];
      sv.querySelectorAll('.rda-skn,.rda-skt').forEach(n => n.classList.toggle('rda-on', !!f && (n.dataset.n === f.s || n.dataset.n === f.t)));
    };
    const tipF = (f, x, y) => {
      tip.innerHTML = `<h6>${esc(f.nombre)}</h6><b>${nf(f.v, 1)}%<small>de sus ingresos</small></b><div class="rda-row">${f.g != null ? `<span class="rda-chip ${cls(f.g)}">${P(f.g)} vs ${sy - 1}</span>` : '<span class="rda-chip rda-fl">sin dato comparable</span>'}<span>${dinero(f.usd, cur)}</span></div><p>${esc(f.que)}</p><em>Tocá para entenderla →</em>`;
      tip.style.display = 'block'; const w = wrap.getBoundingClientRect(), tw = Math.min(250, w.width);
      let px = x - w.left + 14; if (px + tw + 10 > w.width) px = x - w.left - tw - 14;
      tip.style.left = H.clamp(px, 0, Math.max(0, w.width - tw)) + 'px'; tip.style.top = H.clamp(y - w.top + 14, 0, Math.max(0, w.height - 150)) + 'px';
    };
    // panel de detalle «n de N»: mini barras de los años disponibles, qué es, por qué importa, fuente
    const panel = () => {
      let pn = wrap.querySelector('.rda-skpn');
      if (_open < 0) { if (pn) pn.remove(); hl(-1); return; }
      const i = _open, f = F[i], hs = f.hist || [], mx = Math.max(0.0001, ...hs.filter(esNum)); hl(i); tip.style.display = 'none';
      if (!pn) { pn = document.createElement('div'); pn.className = 'rda-skpn'; pn.setAttribute('role', 'region'); pn.setAttribute('aria-label', 'Detalle del flujo'); wrap.appendChild(pn); }
      pn.innerHTML = `<div class="rda-nav"><button type="button" class="rda-btn" data-skx>‹ Volver al gráfico</button><span data-skn>${i + 1} de ${F.length}</span><span class="rda-row"><button type="button" class="rda-ib" data-skp aria-label="Anterior">‹</button><button type="button" class="rda-ib" data-sks aria-label="Siguiente">›</button></span></div>
        <h5>${esc(f.nombre)}</h5><div class="rda-big">${nf(f.v, 1)}%</div><p class="rda-hint">de sus ingresos ${sy} · ${dinero(f.usd, cur)} ${f.g != null ? `· <span class="${cls(f.g)}">${P(f.g)} vs ${sy - 1}</span>` : '· sin dato comparable con ' + (sy - 1)}</p>
        <div class="rda-mb3" style="--a:${f.t === 'net' ? '#1DB954' : '#5EA8FF'}">${hs.map((v, j) => `<div class="${j === hs.length - 1 ? 'rda-last' : ''}"><b>${esNum(v) ? nf(v, 1) + '%' : '—'}</b><u style="height:${esNum(v) ? Math.max(4, v / mx * 54) : 0}px"></u><small>${(r.anios || [])[j] != null ? r.anios[j] : ''}</small></div>`).join('')}</div>
        <h6>Qué es</h6><p>${esc(f.que)}</p><h6>Por qué importa</h6><p>${esc(f.porQue)}</p>
        <p class="rda-nt">Fuente: ${esc(r.fuente)}. Cálculo con datos guardados, sin revisión editorial.</p>`;
      const ir = j => { _open = (j + F.length) % F.length; panel(); };
      pn.querySelector('[data-skx]').onclick = () => { const p = sv.querySelector(`.rda-skl[data-i="${_open}"]`); _open = -1; panel(); if (p) { _sinHl = true; p.focus({ preventScroll: true }); _sinHl = false; } };
      pn.querySelector('[data-skp]').onclick = () => ir(i - 1);
      pn.querySelector('[data-sks]').onclick = () => ir(i + 1);
      pn.onkeydown = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); pn.querySelector('[data-skx]').click(); } else if (ev.key === 'ArrowLeft') ir(i - 1); else if (ev.key === 'ArrowRight') ir(i + 1); };
      if (innerWidth < 761 && pn.scrollIntoView) pn.scrollIntoView({ block: 'nearest' });
    };
    const abrir = i => { _open = i; tip.style.display = 'none'; panel(); };
    sv.querySelectorAll('.rda-skl[data-i]').forEach(p => {
      const i = +p.dataset.i;
      p.addEventListener('pointerenter', ev => { if (_open >= 0) return; hl(i); tipF(F[i], ev.clientX, ev.clientY); });   // con el panel abierto el resalte es el de su página y no hay tooltip
      p.addEventListener('pointermove', ev => { if (_open < 0) tipF(F[i], ev.clientX, ev.clientY); });
      p.addEventListener('pointerleave', () => { tip.style.display = 'none'; hl(_open < 0 ? -1 : _open); });
      p.addEventListener('focus', () => { if (_open >= 0 || _sinHl) return; const b = p.getBoundingClientRect(); hl(i); tipF(F[i], b.left + b.width / 2, b.top + b.height / 2); });
      p.addEventListener('blur', () => { tip.style.display = 'none'; if (_open < 0) hl(-1); });
      p.addEventListener('click', () => abrir(i));
      p.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrir(i); } else if (ev.key === 'Escape' && _open >= 0) { ev.stopPropagation(); const x = box.querySelector('.rda-skpn [data-skx]'); if (x) x.click(); } });
    });
    if (_open >= F.length) _open = -1;
    if (_open >= 0) panel();
  }

  // box = el contenedor donde va el panel; ctx = el de RadarFicha ({ emp, datos, modelo, ... })
  function montar(host, ctx) {
    if (!ctx || !ctx.emp) return;
    const T = ctx.emp.ticker; if (_T !== T) { _T = T; _sy = null; _open = -1; }
    const r = leer(ctx);
    host.innerHTML = `<div class="rda-pn" style="--a:var(--cy-hi)" data-sk><div class="rda-pt"><span>Ingresos y gastos · <em>de lo que cobra a lo que queda</em></span><span class="rda-row" data-skc></span></div><div data-skb></div></div>`;
    const box = host.querySelector('[data-sk]');
    if (!r) { box.querySelector('[data-skb]').innerHTML = `<p class="rda-nt rda-pendp" data-pend>${H.PEND} <b>Todavía no llegaron los estados financieros.</b></p><p class="rda-nt">Sin ellos no se puede armar el gráfico de ingresos y gastos; no se dibuja nada estimado.</p>`; return; }
    const ctl = box.querySelector('[data-skc]');
    ctl.innerHTML = (r.anios.length ? H.sw(r.anios.map(y => [String(y), String(y)]), String(_sy), 1) : '') + (r.pend ? '' : H.sw([['pc', 'En %'], ['us', 'Montos']], _fm, 1));
    const sws = ctl.querySelectorAll('.rda-sw'); let i = 0;
    if (r.anios.length) H.swInit(sws[i++], k => { _sy = +k; _open = -1; montar(host, ctx); });
    if (!r.pend) H.swInit(sws[i], k => { _fm = k; cuerpo(box, ctx, r); H.fxBind(box); });
    cuerpo(box, ctx, r);
    H.fxBind(box);
  }

  // si la ventana cruza el ancho que separa vertical de horizontal, se vuelve a dibujar con la forma que corresponde
  let _rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(_rz);
    _rz = setTimeout(() => {
      const v = _vivo; if (!v || !v.box.isConnected || v.r.pend) return;
      const body = v.box.querySelector('[data-skb]'); if (!body || (body.clientWidth < VT_MAX) === v.vt) return;
      cuerpo(v.box, v.ctx, v.r); H.fxBind(v.box);
    }, 150);
  });

  window.RadarSankey = { montar, geom, dinero };
  if (window.RadarFicha && window.RadarFicha.registrarExtra) window.RadarFicha.registrarExtra('res', montar);
})();
