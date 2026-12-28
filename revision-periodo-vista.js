'use strict';
// ════════════════════════════════════════════════════════════════════════
// REVISIONES UNIFICADAS — vista de mes, trimestre, semestre y año (secciones 01 a 08) y el selector que comparten los cinco períodos.
// La semanal sigue en revision-semanal-vista.js: de acá usa la cabecera (selector) y el bloque con los textos viejos de Reportes.
// Los números salen de revision-periodo-calc.js (puro). Acá se dibuja y se guarda lo que la persona escribe o toca, en
// S.reportes.items['<periodo>:<clave>'] y S.reportes.config.preguntas. Mirar no escribe nada.
// Regla de sync: `S` se reemplaza entero cuando llega un cambio, así que nunca se guarda una referencia a un objeto suyo: todo se busca por clave o id al usarlo.
// ════════════════════════════════════════════════════════════════════════
(function () {
  const R = () => window.CMReportes, C = () => window.CMRevSem, P = () => window.CMRevPer;
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches, chico = () => innerWidth < 760;

  // ── formato ──
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (n, d) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const $k = n => { const a = Math.abs(n); return (n < 0 ? '−' : '') + '$ ' + (a >= 999500 ? nf(a / 1e6, 2) + ' M' : a >= 1000 ? nf(a / 1e3) + ' mil' : nf(a)); };
  const hm = m => { m = Math.round(m); return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  const reloj = m => window.CMSueno.fmtHora(m);
  const cap = s => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b), pad = n => String(n).padStart(2, '0');
  const suma = a => a.reduce((x, y) => x + y, 0), prom = a => (a.length ? suma(a) / a.length : null);
  const yLista = l => l.join(', ').replace(/, ([^,]*)$/, ' y $1');
  const minus = s => String(s).toLowerCase().replace(/\bia\b/g, 'IA').replace(/\bdebo\b/g, 'DEBO');
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const M3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DSEM = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const fe = ds => R().repParse(ds), mas = (ds, n) => R().repSumarDias(ds, n), dm = ds => +ds.slice(8) + '/' + +ds.slice(5, 7);
  const mesDe = k => MESES[+k.slice(5, 7) - 1], m3 = k => M3[+k.slice(5, 7) - 1];
  const plurDia = d => d.replace(/([^s])$/, '$1s');
  const hoyF = () => (typeof getActiveDate === 'function' ? getActiveDate() : R().repFecha(new Date()));
  const pc = v => nf(v < 100 && Math.round(v) === 100 ? 99 : v > 0 && Math.round(v) === 0 ? 1 : v);   // un 99,6 no se escribe 100, ni un 0,4 se escribe 0
  const FM = { n0: v => nf(v), n1: v => nf(v, 1), pct: v => pc(v) + '%', plata: $k, hm };

  const AREAS = [['Vida', '#0FB9D6'], ['Salud', '#F43F5E'], ['Conocimiento', '#3B82F6'], ['Finanzas', '#16B364'], ['IA', '#8B5CF6'], ['Foco', '#7FDBEA']];
  const COL = Object.fromEntries(AREAS); COL['Economía'] = COL.Finanzas;
  const PERIODOS = [['semanal', 'Semana'], ['mensual', 'Mes'], ['trimestral', 'Trimestre'], ['semestral', 'Semestre'], ['anual', 'Año']];
  const NOMBRE = { mensual: ['mes', 'próximo mes'], trimestral: ['trimestre', 'próximo trimestre'], semestral: ['semestre', 'próximo semestre'], anual: ['año', 'próximo año'] };
  const KT = { man: 'Mantener', cam: 'Cambiar', pro: 'Probar' }, KD = { man: 'lo que funcionó', cam: 'lo que se repitió mal', pro: 'algo nuevo' };
  const KC = { man: 'g', cam: 'r', pro: 'v' }, KA = { man: '#10E07C', cam: '#FF3358', pro: '#0FB9D6' }, CAMPO = { man: 'mantener', cam: 'cambiar', pro: 'probar' };
  const COINCIDE = '<span class="rsm-cnc">Coincide, no causa.</span>';
  const secDe = area => (area === 'Finanzas' ? 'Economía' : area);   // en los textos guardados la sección se llama Economía

  // ── tipos de dato ── [valor, diferencia]
  const min0 = x => nf(Math.abs(x)) + ' min';
  const T = {
    pct: [x => pc(x) + '%', x => nf(Math.abs(x)) + ' pp'], h: [x => nf(x, 1) + ' h', x => nf(Math.abs(x), 1) + ' h'], int: [x => nf(x), x => nf(Math.abs(x))],
    min: [hm, min0], bed: [reloj, min0], dur: [x => '±' + nf(x) + ' min', min0], plata: [$k, x => $k(Math.abs(x))],
    n1: [x => nf(x, 1), x => nf(Math.abs(x), 1)], n2: [x => nf(x, 2), x => nf(Math.abs(x), 2)], meses: [x => nf(x, 1) + ' meses', x => nf(Math.abs(x), 1)],
  };
  const PALABRAS = { bed: ['más temprano', 'más tarde'], wake: ['más temprano', 'más tarde'], regularidad: ['más parejo', 'menos parejo'] };
  function cambioTxt(f, c, corto) {
    const s = c.delta > 0 ? '+' : '−', p = PALABRAS[f.id];
    return p ? T[f.tipo][1](c.delta) + ' ' + p[c.delta > 0 ? 1 : 0] : s + T[f.tipo][1](c.delta) + (c.pct != null && !corto ? ' (' + s + Math.abs(c.pct) + '%)' : '');
  }
  function chip(f, c, corto) {
    if (!c || c.tono === 'na' || c.delta == null) return '<span class="rsm-d na">—</span>';
    if (c.tono === 'igual' || c.delta === 0) return '<span class="rsm-d eq"><i>=</i>igual</span>';
    if (c.baseMinima) return '<span class="rsm-d neu">' + esc(cambioTxt(f, c, corto)) + '</span>';   // muy poca base: la diferencia, sin decir si es mejor o peor
    return '<span class="rsm-d ' + (c.tono === 'neutro' ? 'neu' : c.tono) + '"><i>' + (c.delta > 0 ? '▲' : '▼') + '</i>' + esc(cambioTxt(f, c, corto)) + '</span>';
  }

  // ── piezas ──
  const hx = (ac, t, ctx, body, o) => { o = o || {}; return '<div class="hx rv ' + (o.c || '') + '" style="--ac:' + ac + ';--k:' + (o.k || 0) + '">' + (t ? '<h4>' + t + '</h4>' : '') + (ctx ? '<p class="ctx">' + ctx + '</p>' : '') + body + (o.nt ? '<p class="nt">' + o.nt + '</p>' : '') + (o.act ? '<div class="act">' + o.act + '</div>' : '') + '</div>'; };
  const bar = (p, i, ac) => '<span class="bar"' + (ac ? ' style="--ac:' + ac + '"' : '') + '><u style="--w:' + Math.max(1.5, Math.min(100, p)) + '%;--i:' + (i || 0) + '"></u></span>';
  const leds = (p, n) => '<span class="leds">' + Array.from({ length: n || 14 }, (_, i) => '<i class="' + (i < Math.round(p / 100 * (n || 14)) ? 'on' : '') + '" style="--i:' + i + '"></i>').join('') + '</span>';
  const cu = (v, fm) => '<span data-cu="' + v + '" data-f="' + (fm || 'n0') + '">' + FM[fm || 'n0'](v) + '</span>';
  const delta = (d, txt) => '<span class="rsm-d ' + (d > 0 ? 'bien' : d < 0 ? 'mal' : 'eq') + '"><i>' + (d > 0 ? '▲' : d < 0 ? '▼' : '=') + '</i>' + txt + '</span>';
  const signo = d => (d > 0 ? '+' : d < 0 ? '−' : '');
  const svg = (w, h, aria, body) => '<svg class="svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(aria) + '">' + body + '</svg>';
  function spark(serie, mejorMes) {   // 12 meses: punto verde el mejor, punto blanco el último
    const W = 148, H = 34, ys = serie.map(s => s.v).filter(v => v != null); if (ys.length < 2) return '<small style="color:var(--ts)">Faltan meses para la línea</small>';
    const mn = Math.min(...ys), mx = Math.max(...ys), rg = mx - mn || 1, X = i => 4 + i * (W - 8) / (serie.length - 1), Y = v => H - 5 - (v - mn) / rg * (H - 11);
    const pt = serie.map((s, i) => (s.v == null ? null : [X(i), Y(s.v)])).filter(Boolean), d = pt.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('');
    const l = pt[pt.length - 1], bi = mejorMes ? serie.findIndex(s => s.mes === mejorMes.mes) : -1;
    return '<svg class="sp" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><path class="a" d="' + d + 'L' + l[0] + ' ' + H + 'L' + pt[0][0] + ' ' + H + 'Z"/><path class="l" pathLength="1" d="' + d + '"/>'
      + (bi >= 0 ? '<circle class="t" cx="' + X(bi) + '" cy="' + Y(serie[bi].v) + '" r="3"/>' : '') + '<circle class="p" cx="' + l[0] + '" cy="' + l[1] + '" r="2.6"/></svg>';
  }

  // ════ Estado de la pantalla (nada de esto se guarda) ════
  const V = { periodo: 'mensual', clave: '', parte: 1, met: 'idx', area: 'Vida', qi: 0, edit: false, hist: false, tab: 'a', M: null, paran: [], ov: null, body: null, firma: '', timer: 0, foco: null, iaBusy: false, iaErr: '', listas: {}, toque: false, propio: false, ajeno: false, sucio: new Set(), ultimaIA: '' };
  const esPeriodo = p => p !== 'semanal';

  // ── cálculo ──
  // Leer categorías de gasto o Principios por primera vez los siembra en S: se repone como estaba, mirar no toca S.
  function sinTocarS(fn) {
    const antes = {}, poner = (k, v) => { if (v === undefined) delete S[k]; else S[k] = v; };
    if (!S.txnCategoriesSeeded) ['txnCategories', 'txnCategoriesSeeded'].forEach(k => { antes[k] = S[k]; });
    const p = S.principios;
    if (!p || !p.sembrado || !['principios', 'objetivos', 'categorias'].every(k => Array.isArray(p[k])) || !p.extras) { antes.principios = p; S.principios = Object.assign({}, p); }
    try { return fn(); } finally { Object.keys(antes).forEach(k => poner(k, antes[k])); }
  }
  function avanceMeta(id, link, texto, o) {
    if (typeof qobjLinkProgress !== 'function') return null;
    try { return sinTocarS(() => qobjLinkProgress(id, link, texto, typeof _qobjAltaDe === 'function' ? _qobjAltaDe(o) : null)); } catch (e) { return null; }
  }
  const deps = () => ({ qobjProgress: avanceMeta });
  function modelo(periodo, clave) {
    return sinTocarS(() => {
      const hoy = hoyF(), M = P().rpRevision(S, periodo, clave, hoy, deps());
      if (M && M.resumen) gastoSinCuotas(M, hoy);
      return M;
    });
  }
  // El gasto que se muestra es sin las cuotas de tarjeta del día 1 (van aparte), igual que en la semanal.
  function gastoSinCuotas(M, hoy) {
    const pl = M.plata, r = R(); if (!pl) return;
    const vacios = d => (String(d || '').match(/nada cargado en .*/) || [''])[0], ah = M.indicadores.find(x => x.id === 'ahorro');
    if (ah && ah.actual != null && pl.ahorro && pl.ahorro.ingresos != null) ah.det = ['ingresos ' + $k(pl.ahorro.ingresos), vacios(ah.det)].filter(Boolean).join(' · ');
    if (pl.gasto == null) return;   // sin gastos cargados no hay nada que recalcular
    const D = _rvDatos(M.rango, M.comparaCon.rango, hoy), tope = d => (d > hoy ? hoy : d), g = (a, b) => r.repGastos(D, { desde: a, hasta: tope(b) }, true);
    const deMes = {}, mes = mk => deMes[mk] || (deMes[mk] = (x => g(x.desde, x.hasta))(r.repRango('mensual', mk)));
    const cmp = (v, b) => { if (v == null || b == null) return { valor: b == null ? null : b, delta: null, pct: null, tono: 'na' }; const c = C().rsComparar(v, b, { dec: 0, menosEsMejor: true }), chica = Math.abs(b) < 10000 && c.delta !== 0; return { valor: b, delta: c.delta, pct: b > 0 && !chica ? c.pct : null, tono: c.tono, baseMinima: chica }; };   // misma base mínima que el cálculo
    const act = g(M.rango.desde, M.rango.hasta), hay = pl.gastoAnterior != null, ant = hay ? r.repGastos(D, M.comparaCon.rango, true) : null;
    const nombres = Object.fromEntries(pl.categorias.map(c => [c.id, c.nombre])), cat = id => nombres[id] || (typeof TXN_CATEGORIES !== 'undefined' && TXN_CATEGORIES[id] && TXN_CATEGORIES[id].label) || cap(id);
    pl.gasto = act.total; pl.cuotasDia1 = act.cuotasDia1; pl.gastoAnterior = hay ? ant.total : null;
    pl.categorias = [...new Set(Object.keys(act.porCat).concat(hay ? Object.keys(ant.porCat) : []))].map(id => { const v = act.porCat[id] || 0, a = hay ? ant.porCat[id] || 0 : null; return { id, nombre: cat(id), actual: v, anterior: a, delta: hay ? v - a : null }; })
      .filter(c => c.actual || c.anterior).sort((a, b) => Math.abs(b.delta != null ? b.delta : b.actual) - Math.abs(a.delta != null ? a.delta : a.actual));
    pl.porMes.forEach(m => { if (m.gasto != null) { m.gasto = mes(m.mes).total; m.cuotas = mes(m.mes).cuotasDia1; } });
    const f = M.indicadores.find(x => x.id === 'gasto');
    if (f && f.actual != null) {
      f.actual = act.total; f.det = [act.cuotasDia1 ? 'cuotas aparte: ' + $k(act.cuotasDia1) : '', vacios(f.det)].filter(Boolean).join(' · ');
      f.serie12.forEach(s => { if (s.v != null) s.v = mes(s.mes).total; });
      if (f.mejorMes) {
        const con = f.serie12.filter(s => s.v != null && !(f.mejorMesExcluidos || []).includes(s.mes)), m = con.reduce((a, b) => (b.v < a.v ? b : a));
        f.mejorMes = con.every(s => s.v === m.v) ? null : Object.assign({}, m, { nota: f.mejorMesNota, empatados: con.filter(s => s.v === m.v && s.mes !== m.mes).map(s => s.mes) });
      }
      if (f.vsAnterior.tono !== 'na') Object.assign(f.vsAnterior, cmp(act.total, hay ? ant.total : null));
      if (f.vsPrevios) {   // los meses que promedió el cálculo, cada uno con los mismos días que van de este
        const p = f.vsPrevios.mesesUsados.map(mk => { const c = r.repRangoComparable(M.rango, r.repRango('mensual', mk), hoy); return g(c.desde, c.hasta).total; }), p3 = prom(p);
        f.vsPrevios = Object.assign(cmp(act.total, p3), { promedio: p3, mesesUsados: f.vsPrevios.mesesUsados });
      }
    }
    M.evolucion.tramos.forEach(t => { if (t.gasto != null) t.gasto = g(t.desde, t.hasta).total; });
    M.evolucion.puntos.forEach(q => { if (q.gasto != null && (q.desde.endsWith('-01') || q.desde.slice(0, 7) !== q.hasta.slice(0, 7))) q.gasto = g(q.desde, q.hasta).total / (r.repDiasEntre(q.desde, q.hasta) + 1); });
    M.sugerencias.pro.forEach(s => { const c = String(s.id).startsWith('p_pro_cat_') && pl.categorias.find(x => 'p_pro_cat_' + x.id === s.id); if (c && c.delta > 0) s.why = 'Subió ' + $k(c.delta) + ' contra el mes anterior.'; });
  }
  const antC = M => (M.periodo === 'mensual' ? mesDe(M.comparaCon.clave) : M.periodo === 'anual' ? M.comparaCon.clave : 'el ' + M.comparaCon.etiqueta.replace(/ \d{4}$/, a => (M.comparaCon.clave.slice(0, 4) === M.clave.slice(0, 4) ? '' : ' de' + a)));
  const fila = (M, id) => M.indicadores.find(f => f.id === id) || null;
  const valor = (M, id) => { const f = fila(M, id); return f ? f.actual : null; };

  // ════ Guardado ════
  const items = () => (S.reportes && S.reportes.items && typeof S.reportes.items === 'object' && S.reportes.items) || {};
  const clavePares = (p, c) => R().repItemKey(p, c);
  const leer = (p, c) => items()[clavePares(p || V.periodo, c || V.clave)] || null;
  const config = () => (S.reportes && S.reportes.config && typeof S.reportes.config === 'object' && S.reportes.config) || {};
  const sigClave = () => R().repClaveDe(V.periodo, mas(R().repRango(V.periodo, V.clave).hasta, 1));
  const uid = () => _prUid();   // al azar: solo cuando la persona agrega algo
  const norm = t => C().rsNorm(t);
  const lista = (it, k) => (it && Array.isArray(it[k]) ? it[k] : []);
  const notarAjeno = () => { if (!V.propio && firma() !== V.firma) V.ajeno = true; };   // llegó algo del otro equipo y todavía no se mostró
  // Cambia un ítem sobre lo que hay AHORA en S. mut → false: no había nada que guardar (y no se crea nada).
  function tocar(p, c, mut) {
    notarAjeno();
    const k = clavePares(p, c), hay = items()[k];
    const it = hay ? R().repItemCompletar(hay, p, c) : R().repItemNuevo(p, c);
    if (mut(it) === false) return false;
    it.editadoEn = new Date(Math.max(Date.now(), Date.parse(it.editadoEn || 0) + 1)).toISOString();
    if (!S.reportes || typeof S.reportes !== 'object') S.reportes = {};
    if (!S.reportes.items || typeof S.reportes.items !== 'object') S.reportes.items = {};
    S.reportes.items[k] = it; V.propio = true;   // desde acá la firma cambia por lo propio, hasta guardar()
    return true;
  }
  function guardar() { V.toque = true; if (typeof saveState === 'function') saveState(); V.firma = firma(); V.propio = false; }
  const cambiar = mut => { if (!tocar(V.periodo, V.clave, mut)) return false; guardar(); return true; };
  function preguntasS() {   // la lista de preguntas de S, creada al tocar
    notarAjeno();
    if (!S.reportes || typeof S.reportes !== 'object') S.reportes = {};
    if (!S.reportes.config || typeof S.reportes.config !== 'object') S.reportes.config = {};
    if (!Array.isArray(S.reportes.config.preguntas)) S.reportes.config.preguntas = [];
    return S.reportes.config.preguntas;
  }
  const combinar = (base, mio, otro) => _merge3(base, mio, otro, 'preguntas.texto');

  // Un campo de un solo renglón no puede mostrar las dos versiones en líneas: se ven juntas con « · », sin el separador. Lo guardado
  // queda en líneas hasta que se vuelva a editar, así lo que se siga tecleando se combina sin repetir nada.
  const unRenglon = t => (String(t).includes('\n') ? String(t).split('\n').map(x => x.trim()).filter(x => x && x !== RN_OTRA_VERSION).join(' · ') : String(t));

  // Campos de texto: qué parte del ítem lee y escribe cada uno. `crudo` = lo guardado, cuando el campo lo muestra distinto.
  function campo(el) {
    const w = el.dataset.w, id = el.dataset.id, k = el.dataset.k, sec = el.dataset.sec;
    if (w === 'est' || w === 'det') { const c = w === 'est' ? 'estancamientos' : 'deterioro'; return { leer: it => (it && it[c] && it[c][sec]) || '', poner: (it, v) => { it[c][sec] = v; } }; }
    if (w === 'agr') return { leer: it => (it && it.agradecimientos) || '', poner: (it, v) => { it.agradecimientos = v; } };
    if (w === 'man') return { leer: it => (it && it.veredicto && it.veredicto.manual && it.veredicto.manual.texto) || '', poner: (it, v) => { it.veredicto.manual = v.trim() || it.veredicto.manual ? { texto: v.trim() ? v : '', el: new Date().toISOString() } : null; } };   // vaciado queda con texto '': si el otro equipo lo editó, al combinar gana lo editado
    if (w === 'lmi') return { leer: it => unRenglon((it && it.lmi) || ''), crudo: it => (it && it.lmi) || '', poner: (it, v) => { it.lmi = v; } };
    if (w === 'apr') return { leer: it => { const f = lista(it, 'aprendizajes').find(x => x.id === id); return f ? f[k] || '' : ''; }, poner: (it, v) => { let f = it.aprendizajes.find(x => x.id === id); if (!f) { if (!v.trim()) return; it.aprendizajes.push(f = { id, seccion: sec, error: '', aprendizaje: '', propuesta: '', convertidoA: null }); } f[k] = v; } };
    if (w === 'qr') return { leer: it => { const r = it && it.respuestas && it.respuestas[id]; return (r && r.texto) || ''; }, poner: (it, v) => { const q = (config().preguntas || []).find(x => x && x.id === id); R().repResponder(it, id, q ? q.texto : el.dataset.p, '', v, null); } };   // si el otro equipo la sacó mientras se contestaba, queda con el texto que se veía
    if (w === 'ed') return { leer: it => { const x = lista(it, CAMPO[k]).find(z => z.id === id) || sugerida(k, id); return x ? x.text : ''; },
      poner: (it, v) => { let x = asegurar(it, k, id); if (!x) { if (!v.trim()) return; it[CAMPO[k]].push(x = { id, text: '', why: '', from: '' }); } const antes = x.text; x.text = v;
        const s = leer(V.periodo, sigClave()), p = lista(s, 'promesas').find(z => z.id === id && z.text === antes); if (p) tocar(V.periodo, sigClave(), t => { t.promesas.find(z => z.id === id).text = v; }); } };
    return null;
  }
  let pend = new Map(), tmr = 0;   // lo tecleado que todavía no se guardó: elemento → { p, c, v }
  function encolar(el) { pend.set(el, { p: V.periodo, c: V.clave, v: el.value }); clearTimeout(tmr); tmr = setTimeout(volcar, 450); }
  function volcar() {
    clearTimeout(tmr); tmr = 0;
    if (!pend.size) return;
    const l = [...pend]; pend = new Map(); let hubo = false;
    l.forEach(([el, q]) => {
      const base = el._base != null ? el._base : el.defaultValue;
      if (q.v === base) return;
      if (el.dataset.w === 'qt') {   // texto de una pregunta: «previa» es como estaba al empezar a editarla
        const previa = el._previa; if (!previa || !q.v.trim()) return;
        if (R().repPreguntaEditar(preguntasS(), previa, q.v, combinar)) { el._previa = Object.assign({}, previa, { texto: q.v.trim() }); el._base = q.v; hubo = true; }
        return;
      }
      const c = campo(el); if (!c) return;
      if (!leer(q.p, q.c) && !q.v.trim() && el.dataset.w !== 'ed') return;   // borrar lo que nunca se guardó no crea nada
      if (tocar(q.p, q.c, it => { const hay = c.leer(it); c.poner(it, hay === base || hay === q.v ? q.v : combinar(base, q.v, c.crudo ? c.crudo(it) : hay)); })) { el._base = q.v; hubo = true; }
    });
    if (hubo) guardar();
    if (l.some(([el]) => el.dataset.w === 'qr')) { pregAlDia(); l.forEach(([el]) => { if (el.dataset.w === 'qr') pregPie(el, 'Guardado'); }); }
  }
  function alDia(el) {   // el campo muestra lo que quedó guardado (nunca mientras se escribe en él)
    if (el === document.activeElement || pend.has(el) || el.dataset.w === 'qt') return;
    const c = campo(el); if (!c) return;
    const v = c.leer(leer()); if (el.value !== v) { el.value = v; if (el.dataset.w === 'qr') pregPie(el); } el._base = v;
  }

  // ── cambios del otro equipo ──
  const firma = () => [(leer() || {}).editadoEn, esPeriodo(V.periodo) ? (leer(V.periodo, sigClave()) || {}).editadoEn : '', JSON.stringify(config().preguntas || [])].join('|');
  function mirarOtroEquipo() {
    if (!V.body) return;
    const f = firma(); if (f === V.firma && !V.ajeno) return;
    V.firma = f; V.ajeno = false;
    if ((V.toque || pend.size) && typeof _syncEv === 'function') _syncEv('reporte-conflicto', { item: V.periodo + ':' + V.clave, actual: (leer() || {}).editadoEn || null });
    const av = V.body.querySelector('[data-otro]'); if (av && (V.toque || pend.size)) av.hidden = false;   // «ya se juntó lo de los dos» solo si acá también se escribió
    Object.keys(HOSTS).forEach(n => { if (V.body.querySelector('[data-h="' + n + '"]')) escribiendoEn(n) ? V.sucio.add(n) : repinta(n); });
    V.body.querySelectorAll('.rvp [data-w]').forEach(alDia);
  }
  const editable = a => !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  const escribiendoEn = n => { const a = document.activeElement, h = V.body.querySelector('[data-h="' + n + '"]'); return !!h && h.contains(a) && editable(a); };

  // ════ Cabecera: los cinco períodos, la fila y «Hechas» ════
  function periodosDe(p) {
    if (V.listas[p]) return V.listas[p];
    let l = [];
    if (p === 'semanal') l = window.RevisionSemanalVista && RevisionSemanalVista.semanas ? RevisionSemanalVista.semanas(hoyF()) : [];
    else l = sinTocarS(() => P().rpPeriodos(S, p, hoyF(), deps()));
    return (V.listas[p] = l);
  }
  const etiqueta = (p, c) => (p === 'semanal' ? 'Semana ' + +c.slice(-2) + (c.slice(0, 4) !== hoyF().slice(0, 4) ? ' de ' + c.slice(0, 4) : '') : P().rpEtiqueta(p, c));
  function corto(p, c) {
    const otro = c.slice(0, 4) !== hoyF().slice(0, 4) ? ' ' + c.slice(2, 4) : '';
    return p === 'anual' ? c : (p === 'mensual' ? cap(m3(c)) : p === 'semanal' ? 'S' + +c.slice(-2) : c.slice(5)) + otro;
  }
  const hechaSemana = c => { const e = (S.revisionSemanal || {})[R().repClaveDe('semanal', mas(R().repRango('semanal', c).hasta, 1))]; return e && e.hechaEl ? e : null; };
  function hechas() {   // todo lo que tiene algo escrito, más las semanas cerradas
    const l = R().repHistorial(items()).map(i => ({ p: i.periodo, c: i.clave, el: i.cerradaEl || (i.editadoEn || '').slice(0, 10), cerrada: !!i.cerradaEl, txt: R().repResumenItem(i) }));
    Object.keys(S.revisionSemanal || {}).forEach(k => {
      const e = S.revisionSemanal[k]; if (!e || !e.hechaEl || !/^\d{4}-W\d{2}$/.test(k)) return;
      const c = R().repAnterior('semanal', k), np = (e.promesas || []).filter(x => x && String(x.text || '').trim()).length, ya = l.find(x => x.p === 'semanal' && x.c === c), o = ya || { p: 'semanal', c, txt: [] };
      o.el = e.hechaEl; o.cerrada = true; if (np) o.txt.push(plural(np, 'promesa', 'promesas')); if (String(e.nota || '').trim()) o.txt.push('1 respuesta');
      if (!ya) l.push(o);
    });
    return l.filter(x => (R().repRango(x.p, x.c) || { desde: '9' }).desde <= hoyF()).sort((a, b) => String(b.el || '').localeCompare(String(a.el || '')));
  }
  function cabecera(periodo, clave) {
    const l = periodosDe(periodo).slice(); if (!l.some(x => x.clave === clave)) { l.push({ clave, etiqueta: etiqueta(periodo, clave), indice: null }); l.sort((a, b) => a.clave.localeCompare(b.clave)); }
    const i = l.findIndex(x => x.clave === clave), kt = PERIODOS.findIndex(x => x[0] === periodo);
    const nav = (d, t, s) => '<button type="button" data-x="ir" data-k="' + ((l[i + d] || {}).clave || '') + '" aria-label="' + t + '"' + (l[i + d] ? '' : ' disabled') + '>' + s + '</button>';
    return '<div class="rvp rvp-top"><div class="esc" role="tablist" aria-label="Qué período revisar"><span class="pi" style="transform:translateX(calc(' + kt + ' * (100% + 4px)))"></span>'
      + PERIODOS.map(([k, t]) => '<button type="button" role="tab" aria-selected="' + (k === periodo) + '" class="' + (k === periodo ? 'on' : '') + '" data-x="tipo" data-k="' + k + '">' + t + '</button>').join('') + '</div>'
      + '<div class="riel">' + nav(-1, 'Período anterior', '‹') + '<div class="tr">' + l.map(x => {
        const v = x.indice, c = x.enCurso;
        return '<button type="button" data-x="ir" data-k="' + x.clave + '" class="' + (x.clave === clave ? 'on' : '') + (c ? ' cu' : '') + '"' + (x.clave === clave ? ' aria-current="true"' : '') + ' aria-label="' + esc(etiqueta(periodo, x.clave) + (v != null ? ', índice ' + v : '') + (c ? ', en curso' : '') + (x.cerrada ? ', cerrada' : '')) + '">' + corto(periodo, x.clave)
          + '<span class="v">' + Array.from({ length: 8 }, (_, j) => '<i class="' + (!c && v != null && j < Math.round(v / 12.5) ? 'l' : '') + '"></i>').join('') + '</span>' + (x.cerrada ? '<em></em>' : '') + '</button>';
      }).join('') + '</div>' + nav(1, 'Período siguiente', '›') + '<button type="button" class="hb" data-x="hist" aria-expanded="false">Hechas <b>' + hechas().length + '</b></button></div>'
      + '<div class="rley"><span><i></i>revisión cerrada</span><span><i class="b"></i>índice del período</span><span><i class="c"></i>en curso</span></div><div class="hist"><div></div></div></div>';
  }
  function histHtml() {
    const l = hechas(); if (!l.length) return '<div class="hx in"><p class="rsm-vacio">Todavía no cerraste ni escribiste ninguna revisión.</p></div>';
    return '<div class="hx in" style="--ac:#0FB9D6">' + l.map(z => { const x = periodosDe(z.p).find(q => q.clave === z.c);
      return '<div class="hr"><b>' + esc(etiqueta(z.p, z.c)) + '</b>' + (x && x.indice != null ? leds(x.indice, 10) : '<span></span>') + '<small>' + esc([z.el ? (z.cerrada ? 'cerrada el ' : 'escrita el ') + dm(z.el) : ''].concat(z.txt).filter(Boolean).join(' · ')) + '</small><button type="button" class="rsm-gb v" data-x="abrir" data-t="' + z.p + '" data-k="' + z.c + '">Abrir</button></div>'; }).join('') + '</div>';
  }
  function centrarRiel(body) { const tr = body.querySelector('.rvp-top .tr'), on = tr && tr.querySelector('.on'); if (on) tr.scrollLeft = on.offsetLeft - tr.clientWidth / 2 + on.clientWidth / 2; }

  // ════ 01 · Resumen ════
  // «Partes del índice» es vocabulario interno: en pantalla se dice qué pasó.
  const sinPartes = t => String(t).replace('con el índice armado con otras partes', 'porque no registrabas lo mismo').replace(/otras partes/g, 'no registrabas lo mismo').replace('No hay dos meses con las mismas partes en el índice: no se comparan', 'En cada mes registraste cosas distintas, así que no se comparan');
  function hallazgo(M) {
    const h = M.resumen.hallazgo, an = M.periodo === 'anual';
    const nada = () => (M.resumen.indice.valor == null ? 'No hay hábitos ni metas registrados en este período.' : M.resumen.indice.delta != null || M.indicadores.some(f => ['bien', 'mal'].includes(f.vsAnterior.tono)) ? 'Contra ' + antC(M) + ' no hay un cambio que se destaque del resto.' : 'Todavía no hay un período anterior con datos para comparar.');
    if (!h) return M.periodo !== 'mensual' && M.resumen.indice.valor != null && M.resumen.porMes.motivo ? 'No hay un mes que se destaque. ' + sinPartes(M.resumen.porMes.motivo) + '.' : nada();
    if (h.tipo === 'quiebre') {
      const q = h.datos, baja = q.despues < q.antes, e = M.resumen.finales.filter(f => f.rendido && f.fecha >= mas(q.fecha, -2) && f.fecha <= q.fecha).pop(), d = e && R().repDiasEntre(e.fecha, q.fecha);
      return cap(mesDe(M.clave)) + ' se partió en dos el ' + dm(q.fecha) + (e && e.materia ? ', ' + ['el día', 'al día siguiente', 'dos días después'][d] + ' del final de ' + esc(e.materia) : '') + ': <b' + (baja ? '' : ' class="m"') + '>' + q.antes + '</b> de índice antes, <b' + (baja ? ' class="m"' : '') + '>' + q.despues + '</b> después' + (q.afuera.length ? ', sin contar ' + yLista(q.afuera.map(minus)) : '') + '.';
    }
    if (h.tipo === 'meses') { const a = h.datos.mejor, b = h.datos.peor, solo = x => M.resumen.porMes.lista.filter(m => m.indice === x.indice).length === 1;
      return an && solo(a) && solo(b) && !/\(/.test(h.texto) ? 'Tu año fue de <b class="m">' + b.indice + '</b> en ' + mesDe(b.mes) + ' a <b>' + a.indice + '</b> en ' + mesDe(a.mes) + '.'
        : esc(sinPartes(h.texto)).replace(', con ' + a.indice + '.', ', con <b>' + a.indice + '</b>.').replace(', con ' + b.indice + '.', ', con <b class="m">' + b.indice + '</b>.').replace(/ \((Sin contar .*)\)$/, '<small>$1</small>'); }   // el texto del cálculo ya nombra empates y meses que no cuentan
    const e = extremos(M.indicadores.filter(f => f.principal)); if (!e.bn || !e.ml) return nada();
    return 'Lo que más mejoró: ' + esc(frase(e.bn)) + '. Lo que más empeoró: ' + esc(frase(e.ml)) + '.';
  }
  const frase = f => minus(f.nombre) + ' (' + cambioTxt(f, f.vsAnterior, true) + ')';
  function extremos(filas) {
    // Misma regla que el cálculo (ESCALA en revision-periodo-calc.js); se repite acá porque el gasto se compara sin cuotas.
    const enPuntos = { pct: 100, min: 180, bed: 240, dur: 240 }, peso = f => (enPuntos[f.tipo] ? Math.abs(f.vsAnterior.delta) / enPuntos[f.tipo] : Math.abs(f.vsAnterior.pct) / 300);
    // Con muy poca base no se nombra, y con dos casi empatados no hay «el que más».
    const de = t => { const [a, b] = filas.filter(f => f.actual != null && f.vsAnterior.tono === t && !f.vsAnterior.baseMinima && (enPuntos[f.tipo] || f.vsAnterior.pct != null)).sort((x, y) => peso(y) - peso(x)); return a && !(b && peso(b) >= peso(a) * .9) ? a : null; };
    return { bn: de('bien'), ml: de('mal') };
  }
  function bullets(M) {
    const o = [], b = (t, s) => o.push('<li><span>' + t + '</span><p>' + s + '</p></li>'), rs = M.resumen, qc = rs.queCambio, q = rs.quiebre;
    if (q && qc) {
      const a = qc.a, z = qc.b, x = [];
      if (a.estudioPorDia != null && z.estudioPorDia != null) x.push('Estudiabas <b>' + hm(a.estudioPorDia) + '</b> por día y pasaste a <b>' + hm(z.estudioPorDia) + '</b>.');
      if (a.entrenosPorSemana != null && z.entrenosPorSemana != null) x.push('Entrenabas <b>' + nf(a.entrenosPorSemana, 1) + '</b> veces por semana y pasaste a <b>' + nf(z.entrenosPorSemana, 1) + '</b>.');
      if (x.length) b('Dónde se nota', x.join(' '));
      if (a.bed != null && z.bed != null && Math.abs(z.bed - a.bed) >= 5) b('Sueño', 'Te acostaste <b>' + nf(Math.abs(z.bed - a.bed)) + ' minutos ' + (z.bed > a.bed ? 'más tarde' : 'más temprano') + '</b> desde ese día (' + reloj(a.bed) + ' contra ' + reloj(z.bed) + ')' + (a.sueno != null && z.sueno != null ? ' y dormiste ' + hm(z.sueno) + ' en vez de ' + hm(a.sueno) : '') + '.');
    } else if (rs.tramos) b('Tramos', 'Tu mejor tramo fue del <b>' + dm(rs.tramos.mejor.desde) + ' al ' + dm(rs.tramos.mejor.hasta) + '</b> (índice ' + rs.tramos.mejor.indice + '). El más flojo, del <b>' + dm(rs.tramos.peor.desde) + ' al ' + dm(rs.tramos.peor.hasta) + '</b> (' + rs.tramos.peor.indice + ').');
    const rend = rs.finales.filter(f => f.rendido), ok = rend.filter(f => f.aprobado), hs = l => l.filter(f => f.horasPrevias != null);
    if (rend.length) {
      const no = hs(rend.filter(f => !f.aprobado)), si = hs(ok);
      b('Finales', '<b>' + ok.length + ' de ' + rend.length + '</b> ' + (rend.length === 1 ? 'aprobado' : 'aprobados') + '.' + (no.length && si.length ? ' ' + (no.length === 1 ? 'El que no salió, ' + esc(no[0].materia) + ', tuvo' : 'Los que no salieron tuvieron') + ' <b>' + nf(prom(no.map(f => f.horasPrevias))) + ' horas</b> en las tres semanas previas; los aprobados, ' + nf(prom(si.map(f => f.horasPrevias))) + (si.length > 1 ? ' en promedio' : '') + '.'
        : si.length ? ' Llegaste con ' + (si.length < 4 ? yLista(si.map(f => nf(f.horasPrevias) + ' h')) : nf(prom(si.map(f => f.horasPrevias))) + ' h en promedio') + ' de estudio en las tres semanas previas.' : ''));
    }
    const de = M.compromisos.debo, pr = M.compromisos.promesas.porMes;
    if (de.total || pr.total) b('Compromisos', (de.total ? '<b>' + de.hechas + ' de ' + de.total + '</b> DEBO' : '') + (pr.total ? (de.total ? ' y ' : '') + '<b>' + pr.hechas + ' de ' + pr.total + '</b> promesas' : '') + '.' + (de.anteriorPct != null ? ' En ' + antC(M) + ' cumpliste el ' + nf(de.anteriorPct) + '% de los DEBO.' : ''));
    const pl = M.plata;
    if (pl && pl.gasto) {
      const dg = pl.gastoAnterior != null ? pl.gasto - pl.gastoAnterior : null, up = pl.categorias.filter(c => c.delta > 0).sort((a, c) => c.delta - a.delta)[0];
      b('Plata', 'Gastaste <b>' + $k(pl.gasto) + '</b>' + (dg == null ? '' : dg === 0 ? ', lo mismo que en ' + antC(M) : ', ' + $k(Math.abs(dg)) + ' ' + (dg > 0 ? 'más' : 'menos') + ' que en ' + antC(M)) + '.' + (dg > 0 && up ? ' ' + (up.delta / dg > .85 ? 'La diferencia sale de' : 'Lo que más subió es') + ' <b>' + esc(up.nombre.toLowerCase()) + '</b> (+' + $k(up.delta) + ').' : '') + (M.periodo === 'anual' && dg != null ? ' Los precios subieron en el medio: en pesos, los dos años no son comparables del todo.' : ''));
    }
    return o.length ? '<ul class="bl">' + o.join('') + '</ul>' : '';
  }
  function s1(M) {
    const an = M.periodo === 'anual', ix = M.resumen.indice, d = ix.delta, qc = M.resumen.queCambio, tr = M.resumen.tramos;
    const ring = ix.valor == null ? '<p class="rsm-vacio">Sin hábitos ni metas registrados en este período, no hay índice.</p>'
      : '<div class="rx"><canvas data-rx role="img" aria-label="Índice de cada día del período: promedio ' + ix.valor + ' de 100"></canvas><div class="c"><b data-rxn>' + cu(ix.valor) + '</b><span data-rxl>de 100</span></div></div>'
        + '<div class="ixd"><span>' + (d == null ? 'No se compara con ' + antC(M) + ': ' + porQueNo({ motivo: ix.motivoAnterior }) : delta(d, d ? signo(d) + plural(Math.abs(d), 'punto', 'puntos') : 'igual') + ' contra ' + antC(M) + (ix.comparado && ix.comparado.afuera.length ? ' <small>· comparado sin ' + yLista(ix.comparado.afuera.map(minus)) + '</small>' : '')) + '</span></div>'
        + '<div class="cps">' + ix.comps.map((k, i) => '<div><span>' + k.nombre + '</span>' + bar(k.pct, i) + '<b>' + nf(k.pct) + '%</b></div>').join('') + '</div>'
        + '<p class="nt">Cada barra del anillo es un día. ' + (tr ? 'En verde, tu mejor tramo; en rojo, el más flojo. ' : '') + (ix.comps.length > 1 ? 'El índice promedia estas ' + ix.comps.length + ' tasas y todas pesan lo mismo.' : '') + '</p>';
    let vs = '';
    if (qc) {
      const a = qc.a, b = qc.b, na = qc.entre === 'quiebre' ? 'antes del ' + dm(M.resumen.quiebre.fecha) : mesDe(M.resumen.porMes.mejor.mes), nb = qc.entre === 'quiebre' ? 'después' : mesDe(M.resumen.porMes.peor.mes);
      const f = [['Dormías', a.sueno, b.sueno, hm], ['Te acostabas', a.bed, b.bed, reloj, 1], ['Estudio por día', a.estudioPorDia, b.estudioPorDia, hm], ['Entrenos por semana', a.entrenosPorSemana, b.entrenosPorSemana, v => nf(v, 1)]].filter(z => z[1] != null && z[2] != null);
      const [ga, gb] = qc.entre === 'quiebre' && M.resumen.quiebre.despues > M.resumen.quiebre.antes ? ['i', 'b'] : ['b', 'i'], cl = { b: '#10E07C', i: '#FF6B85' };   // verde el lado bueno
      if (f.length) vs = '<p class="vsl">Qué cambió entre <' + ga + '>' + na + '</' + ga + '> y <' + gb + '>' + nb + '</' + gb + '></p><div class="vs">' + f.map((z, i) => { const w = v => (z[4] ? Math.max(8, Math.min(100, (v - 1400) / 110 * 100)) : v / (Math.max(z[1], z[2]) || 1) * 100); return '<div><span>' + z[0] + '</span><p>' + bar(w(z[1]), i * 2, cl[ga]) + '<b>' + z[3](z[1]) + '</b></p><p>' + bar(w(z[2]), i * 2 + 1, cl[gb]) + '<b>' + z[3](z[2]) + '</b></p></div>'; }).join('') + '</div>';
    }
    const H1 = hx('#0FB9D6', '', '', '<div class="eb">El hallazgo del ' + NOMBRE[M.periodo][0] + '</div><h4 class="hall">' + hallazgo(M) + '</h4>' + bullets(M) + vs), H2 = hx('#00D4FF', '', '', ring, { k: 1, c: 'ixc' });
    const de = ['man', 'cam', 'pro'].map((k, i) => { const t = listaK(k)[0]; return t && t.text.trim() ? hx(KA[k], '', '', '<div class="tg">' + KT[k] + '</div><p>' + esc(t.text) + '</p>' + (t.why ? '<small>' + esc(t.why) + '</small>' : ''), { k: i }) : ''; }).join('');
    return '<div class="ex' + (an ? ' an' : '') + '">' + (an ? H2 + H1 : H1 + H2) + '</div>' + (de ? '<div class="dec">' + de + '</div>' : '');
  }

  // ════ 02 · Indicadores ════
  function porQueNo(c) {   // por qué no se compara, en pocas palabras
    const m = String(c.motivo || ''), d = m.match(/desde el ([\d/]+)/);
    if (d) return 'registrás desde el ' + d[1];
    if (/partes/.test(m)) return 'antes no registrabas lo mismo';
    if (/en curso/.test(m)) return 'mes en curso';
    if (/Pocos registros en el período anterior/.test(m)) return 'antes hay pocos gastos cargados';
    if (/Pocos registros/.test(m)) return 'hay pocos gastos cargados en el período';
    if (/registraba/.test(m)) return 'antes no lo registrabas';
    if (/archivado/.test(m)) return 'ese año no está cargado';
    if (/promesas/i.test(m)) return /sin marcar/.test(m) ? 'hay promesas sin marcar' : /entero/.test(m) ? 'las promesas son del mes entero' : 'no había promesas';
    const v = m.match(/nada cargado en (.+)/); if (v) return 'sin nada cargado en ' + v[1];
    return 'sin dato anterior';
  }
  // Cada mes que no compite por «mejor mes», con su motivo. Si pasa en pocos indicadores, dice en cuáles.
  function noCompiten(M) {
    const por = {};
    M.indicadores.filter(f => f.principal && f.actual != null).forEach(f => Object.entries(f.mejorMesMotivos || {}).forEach(([m, mot]) => { const x = por[mot] = por[mot] || {}; (x[m] = x[m] || []).push(minus(f.nombre)); }));
    const l = Object.keys(por).map(k => {
      const g = {}; Object.keys(por[k]).sort().forEach(m => { const q = k === 'sin terminar' ? '' : por[k][m].length > 3 ? 'varios indicadores' : yLista(por[k][m]); (g[q] = g[q] || []).push(mesDe(m)); });
      return Object.entries(g).map(([q, ms]) => yLista(ms) + ' (' + (k === 'pocos registros' ? 'con ' : '') + k + (q ? ' en ' + q : '') + ')').join(', ');
    });
    return l.length ? '<span>No compiten por el mejor: ' + esc(l.join('; ')) + '</span>' : '';
  }
  function s2(M) {
    const an = M.periodo === 'anual', esM = M.periodo === 'mensual'; let h = '';
    AREAS.forEach(([a, c]) => {
      const fs = M.indicadores.filter(f => f.area === a && (f.actual != null || f.total > 0 || f.principal)); if (!fs.some(f => f.actual != null)) return;
      const hayT = t => pr.some(f => f.vsAnterior.tono === t), pr = fs.filter(f => f.principal), sg = fs.filter(f => !f.principal), e = extremos(pr), tx = f => esc(minus(f.nombre) + ', ' + cambioTxt(f, f.vsAnterior, true));
      const lee = e.ml && e.bn ? 'Mejoró: ' + tx(e.bn) + '. Pide atención: ' + tx(e.ml) + '.' : e.ml ? 'Pide atención: ' + tx(e.ml) + '.' : e.bn ? (hayT('mal') ? '' : 'Nada empeoró. ') + 'Lo que más mejoró: ' + tx(e.bn) + '.' : hayT('bien') || hayT('mal') ? 'Varios cambios contra ' + antC(M) + ', ninguno se destaca.' : pr.some(f => f.vsAnterior.tono !== 'na') ? 'Sin cambios contra ' + antC(M) + '.' : 'Todavía no hay con qué comparar.';
      const una = f => {
        if (f.actual == null) return '<div class="kr nul"><span class="n"><b>' + f.nombre + '</b><small>' + esc(_rvMotivo(f.motivo || 'No hay nada cargado en ese período')) + '</small></span><span class="v">' + (f.total > 0 ? f.hechas + ' de ' + f.total : 'sin dato') + '</span><span class="d1"></span><span class="d2"></span><span class="s">' + spark(f.serie12, f.mejorMes) + '</span></div>';
        const v = f.vsAnterior, col3 = esM ? (f.vsPrevios ? chip(f, f.vsPrevios, 1) + '<small>promedio ' + (f.vsPrevios.mesesUsados.length < 3 ? 'de ' + f.vsPrevios.mesesUsados.length + ' meses ' : '') + T[f.tipo][0](f.vsPrevios.promedio) + '</small>' : '<span class="rsm-d na">—</span>') : f.mejorMes ? '<b' + (f.mejorMes.nota ? ' title="' + esc(f.mejorMes.nota) + '"' : '') + '>' + cap(mesDe(f.mejorMes.mes)) + ((f.mejorMes.empatados || []).length ? ' y ' + f.mejorMes.empatados.length + ' más' : '') + '</b><small>' + T[f.tipo][0](f.mejorMes.v) + '</small>' : '<span class="rsm-d na">—</span>';
        return '<div class="kr"><span class="n"><b>' + f.nombre + '</b>' + (f.det ? '<small>' + esc(f.det) + '</small>' : '') + '</span><span class="v">' + T[f.tipo][0](f.actual) + (f.id === 'racha' ? ' días' : '') + '</span><span class="d1" data-l="' + (an ? '' : 'Contra ' + antC(M)) + '">' + chip(f, v)
          + (v.tono === 'na' ? '<small>' + porQueNo(v) + '</small>' : v.baseMinima ? '<small>hay muy poco para comparar</small>' : an ? '<small>' + (v.modo === 'semestres' ? '2.º semestre contra el 1.º' : 'contra ' + antC(M)) + '</small>' : '') + '</span><span class="d2">' + col3 + '</span><span class="s">' + spark(f.serie12, f.mejorMes) + '</span></div>';
      };
      const mas0 = esc(sg.map(f => minus(f.nombre)).join(', '));
      h += '<div class="hx ar rv" style="--ac:' + c + '"><div class="arh"><b>' + a + '</b><span>' + lee + '</span></div>' + pr.map(una).join('') + (sg.length ? '<div hidden>' + sg.map(una).join('') + '</div><button type="button" class="mas" data-x="mas" aria-expanded="false" data-n="' + mas0 + '">+ ' + sg.length + ' más: ' + mas0 + '</button>' : '') + '</div>';
    });
    if (!h) return '';
    return '<div class="kr hd"><span>Indicador</span><span>' + (esM ? cap(mesDe(M.clave)) : an ? M.clave : 'Período') + '</span><span>Contra ' + antC(M) + '</span><span>' + (esM ? 'Contra tus 3 meses previos' : 'Tu mejor mes') + '</span><span>Últimos 12 meses</span></div>' + h
      + '<div class="rsm-leg"><span><b class="ok">▲ +</b> mejor</span><span><b class="bad">▼ −</b> peor</span><span><b class="eq">=</b> igual</span><span>En gasto, pantalla y hora de acostarte, bajar es mejor</span><span>Punto verde: el mejor de los 12 meses. Punto blanco: el último</span>' + noCompiten(M) + '</div>' + plata(M);
  }
  function plata(M) {
    const pl = M.plata, G = COL.Finanzas, an = M.periodo === 'anual', esM = M.periodo === 'mensual'; if (!pl) return ''; let o = '';
    const cc = pl.categorias.filter(c => c.delta), dg = pl.gasto != null && pl.gastoAnterior != null ? pl.gasto - pl.gastoAnterior : null;
    const cuotas = pl.cuotasDia1 ? 'Las cuotas de tarjeta del día 1 (<b>' + $k(pl.cuotasDia1) + '</b>) van aparte: son compras de otros meses.' : '';
    if (dg != null && cc.length) {
      const mx = Math.max(...cc.map(c => Math.abs(c.delta))), up = cc.filter(c => c.delta > 0).sort((a, b) => b.delta - a.delta)[0];
      o += hx(G, dg > 0 && up ? (up.delta / dg > .85 ? cap(esc(up.nombre.toLowerCase())) + ' explica casi todo lo que gastaste de más' : 'Gastaste ' + $k(dg) + ' más; lo que más empujó fue ' + esc(up.nombre.toLowerCase())) : dg < 0 ? 'Gastaste ' + $k(-dg) + ' menos que en ' + antC(M) : 'Gastaste lo mismo que en ' + antC(M), 'Cambio por categoría contra ' + antC(M) + '. A la derecha gastaste más, a la izquierda menos',
        cc.slice(0, 7).map((c, i) => '<div class="cat"><span>' + esc(c.nombre) + '</span><span class="m">' + $k(c.actual) + '</span><span class="dv"><i class="' + (c.delta > 0 ? 's' : 'b') + '" style="--w:' + Math.max(1, Math.abs(c.delta) / mx * 49) + '%;--i:' + i + '"></i></span><span class="d rsm-d ' + (c.delta > 0 ? 'mal' : 'bien') + '" style="justify-content:flex-end">' + signo(c.delta) + $k(Math.abs(c.delta)) + '</span></div>').join(''),
        { nt: cuotas, act: up && dg > 0 ? '<span>¿Se repite el ' + NOMBRE[M.periodo][1] + ' o fue de una sola vez?</span>' + llevar('pro', 'Un tope para ' + up.nombre.toLowerCase() + ' antes de empezar el ' + NOMBRE[M.periodo][0], 'Subió ' + $k(up.delta) + ' contra ' + antC(M) + '.') : '' });
    } else if (!esM && pl.porMes.filter(m => m.gasto).length > 1) {
      const ms = pl.porMes.filter(m => m.gasto != null), sinM = pl.porMes.filter(m => m.gasto == null && m.mes < hoyF().slice(0, 7)).map(m => mesDe(m.mes)), top = [...ms].sort((a, b) => b.gasto - a.gasto)[0], mx = Math.max(...ms.map(m => Math.max(m.gasto, m.ingresos || 0))) || 1, w = 480 / ms.length, bw = Math.min(46, w - 10);
      o += hx(G, cap(mesDe(top.mes)) + ' fue tu mes más caro: ' + $k(top.gasto), 'Gasto por mes, sin cuotas de tarjeta. En blanco, lo que ganaste ese mes', svg(480, 200, 'Gasto e ingreso por mes', ms.map((m, i) => { const X = i * w + (w - bw) / 2, a = m.gasto / mx * 160, b = (m.ingresos || 0) / mx * 160; return '<rect class="sube" style="--i:' + i + '" x="' + X + '" y="' + (176 - a) + '" width="' + bw + '" height="' + a + '" rx="4" fill="' + (m === top ? '#37E58F' : '#16B364') + '" opacity="' + (m === top ? 1 : .62) + '"><title>' + mesDe(m.mes) + ': ' + $k(m.gasto) + '</title></rect>' + (m.ingresos ? '<line x1="' + (X - 2) + '" x2="' + (X + bw + 2) + '" y1="' + (176 - b) + '" y2="' + (176 - b) + '" stroke="#fff" stroke-width="2"/>' : '') + '<text x="' + (X + bw / 2) + '" y="193" text-anchor="middle">' + m3(m.mes) + '</text>'; }).join('')),
        { nt: (sinM.length ? 'Sin nada cargado en ' + yLista(sinM) + '. ' : '') + (pl.categorias.length > 1 ? 'En lo que más se fue: <b>' + yLista([...pl.categorias].sort((a, b) => b.actual - a.actual).slice(0, 3).map(c => esc(c.nombre.toLowerCase()) + ' (' + $k(c.actual) + ')')) + '</b>. ' : '') + cuotas });
    } else if (pl.gasto) {
      const l = [...pl.categorias].sort((a, b) => b.actual - a.actual).slice(0, 7), mx = l.length ? l[0].actual : 1;
      o += hx(G, 'Gastaste ' + $k(pl.gasto) + (l.length ? '; lo que más se llevó fue ' + esc(l[0].nombre.toLowerCase()) : ''), 'Por categoría', l.map((c, i) => '<div class="cat" style="grid-template-columns:minmax(0,1fr) minmax(0,1.6fr) 92px"><span>' + esc(c.nombre) + '</span>' + bar(c.actual / mx * 100, i) + '<span class="m">' + $k(c.actual) + '</span></div>').join(''), { nt: cuotas });
    }
    const pa = pl.patrimonio;
    if (pa && pa.valor != null && pa.inicio != null && pa.explicado != null) {
      const v = [[pa.inicio, 'Al empezar'], [pa.explicado, 'Ahorro'], [pa.resto, 'Sin atribuir'], [pa.fin, 'Al cerrar']], niv = [pa.inicio, pa.inicio + pa.explicado, pa.fin], mn = Math.min(...niv), mxv = Math.max(...niv), lo = mn - (mxv - mn || Math.abs(mxv) || 1) * .35, Y = z => 165 - (z - lo) / ((mxv - lo) || 1) * 130; let ac = pa.inicio;
      const cols = v.map((c, i) => { let a = lo, b = c[0]; if (i === 1 || i === 2) { a = ac; b = ac + c[0]; ac = b; } const y0 = Y(Math.max(a, b)), alto = Math.max(3, Math.abs(Y(a) - Y(b))), X = 14 + i * 120;
        return '<rect class="sube" style="--i:' + i * 3 + '" x="' + X + '" y="' + y0 + '" width="78" height="' + alto + '" rx="5" fill="' + (i === 1 ? (c[0] >= 0 ? '#10E07C' : '#FF3358') : i === 2 ? 'rgba(237,244,255,.35)' : '#16B364') + '" ' + (i === 2 ? 'stroke="rgba(237,244,255,.8)" stroke-dasharray="4 3"' : '') + '/><text class="s" x="' + (X + 39) + '" y="' + (y0 - 7) + '" text-anchor="middle">' + (i === 1 || i === 2 ? (c[0] >= 0 ? '+' : '−') + $k(Math.abs(c[0])) : $k(c[0])) + '</text><text x="' + (X + 39) + '" y="185" text-anchor="middle">' + c[1] + '</text>'; }).join('');
      const pc = pa.valor > 0 && pa.explicado > 0 ? Math.min(100, pa.explicado / pa.valor * 100) : null;
      o += hx(G, pa.valor === 0 ? 'Tu patrimonio terminó igual que empezó' : 'Tu patrimonio ' + (pa.valor > 0 ? 'subió ' : 'bajó ') + $k(Math.abs(pa.valor)) + (pc != null ? (pa.explicado > pa.valor ? '; ahorraste ' + $k(pa.explicado) : '; ' + nf(pc) + '% es ahorro tuyo') : pa.explicado <= 0 && pa.valor > 0 ? '; nada de eso es ahorro' : ''), 'De dónde salió el cambio', svg(480, 192, 'Patrimonio: del inicio al cierre', cols), { k: 1, nt: '«Sin atribuir» mezcla precios y dólar: no se puede saber cuánto es de cada uno, así que no se cuenta como mérito ni como pérdida tuya.' });
    }
    const pre = pl.presupuesto;
    if (pre && pre.valor != null) {
      const po = pre.valor, cp = pre.porCategoria.filter(c => c.tope), pas = cp.filter(c => c.gastado > c.tope * 1.005), mp = pl.porMes.filter(m => m.presupuestoUsado != null), mpas = mp.filter(m => m.presupuestoUsado > 100), esc0 = Math.max(130, ...mp.map(m => m.presupuestoUsado)), w = 480 / (mp.length || 1), bw = Math.min(60, w - 10);
      const dpr = esM ? cp.slice(0, 5).map((z, i) => '<div class="cat" style="grid-template-columns:minmax(80px,.8fr) minmax(0,1fr) 152px"><span>' + esc(z.nombre) + '</span>' + bar(z.gastado / z.tope * 100, i, z.gastado > z.tope * 1.005 ? '#FF3358' : G) + '<span class="m" style="font-weight:600">' + $k(z.gastado) + ' de ' + $k(z.tope) + '</span></div>').join('')
        : mp.length > 1 ? svg(480, 112, 'Presupuesto usado por mes', mp.map((z, i) => { const alto = z.presupuestoUsado / esc0 * 84, m = z.presupuestoUsado > 100; return '<rect class="sube" style="--i:' + i + '" x="' + (i * w + 5) + '" y="' + (92 - alto) + '" width="' + bw + '" height="' + alto + '" rx="4" fill="' + (m ? '#FF3358' : G) + '" opacity="' + (m ? 1 : .65) + '"><title>' + nf(z.presupuestoUsado) + '%</title></rect><text x="' + (i * w + 5 + bw / 2) + '" y="108" text-anchor="middle">' + m3(z.mes) + '</text>'; }).join('') + '<line x1="0" x2="480" y1="' + (92 - 100 / esc0 * 84) + '" y2="' + (92 - 100 / esc0 * 84) + '" stroke="#fff" stroke-dasharray="5 4"/>') : '';
      const pasado = M.enCurso ? 'Vas usando el ' + nf(po) + '% del presupuesto' : po > 100 ? 'Te pasaste ' + nf(po - 100) + '% del presupuesto' : 'Cerraste dentro del presupuesto, con ' + nf(100 - po) + '% sin usar';
      o += hx(G, pasado, $k(pre.gastado) + ' gastados de ' + $k(pre.presupuestado), '<div class="pt" style="--ac:' + (po > 100 ? '#FF3358' : G) + '"><u style="--w:' + Math.min(100, po / 1.4) + '%"></u><em style="left:' + 100 / 1.4 + '%" data-t="presupuesto"></em></div>' + dpr,
        { nt: esM ? (!cp.length ? '' : !pas.length ? 'Ninguna categoría se pasó de su tope.' : 'Se ' + (pas.length > 1 ? 'pasaron' : 'pasó') + ': ' + yLista(pas.map(e => '<b>' + esc(e.nombre.toLowerCase()) + '</b> (' + $k(e.gastado) + ' de ' + $k(e.tope) + ')')) + '.') : mp.length ? 'Meses que se pasaron: <b>' + (mpas.length ? yLista(mpas.map(m => mesDe(m.mes))) : 'ninguno') + '</b>.' : '' });
    }
    const co = pl.cobertura, ctas = pl.cuentasElegibles || [];
    const cuentas = '<details class="pl"><summary>Qué cuentas cuentan como disponibles</summary>' + (ctas.map(c => '<label class="ck"><span>' + esc(c.nombre) + '</span><input type="checkbox" data-liq="' + esc(c.id) + '"' + (c.marcada ? ' checked' : '') + '></label>').join('') || '<p class="rsm-vacio">No tenés cuentas en pesos de otro tipo para sumar.</p>') + '<p class="nt">Efectivo, bancos y préstamos a cobrar cuentan solos. Las cuentas en dólares no entran.</p></details>';
    if (co && co.valor != null) o += hx(G, 'Si mañana no entra un peso, aguantás ' + nf(co.valor, 1) + (co.valor === 1 ? ' mes' : ' meses'), 'Plata disponible dividida por tu gasto promedio de los últimos 3 meses', '<div class="big"><b>' + cu(co.valor, 'n1') + '</b><span>meses · la barra completa son 6</span></div><div style="margin:14px 0 0">' + leds(Math.min(100, co.valor / 6 * 100), 24) + '</div><div class="fac"><div><span>Disponible</span><b>' + $k(co.liquidos) + '</b></div>' + (pl.deudaTarjeta != null ? '<div><span>Deuda de tarjeta</span><b>' + $k(pl.deudaTarjeta) + '</b></div>' : '') + '<div><span>Gasto por mes</span><b>' + $k(co.gastoPromedio) + '</b></div></div>' + cuentas, { k: 1 });
    else if (ctas.length) o += hx(G, 'Cuántos meses podés cubrir', '', '<p class="rsm-vacio">' + esc(co && co.motivo ? _rvMotivo(co.motivo) : 'Falta el dato de tus cuentas para este período') + '.</p>' + cuentas, { k: 1 });
    const ut = pl.utilidad;
    if (ut && ut.valor != null) o += hx(G, nf(ut.valor) + ' de cada 100 pesos los marcaste como mal gastados', 'Sobre lo que clasificaste con pulgar arriba o abajo', '<div class="leds" style="height:20px;gap:3px">' + Array.from({ length: 40 }, (_, i) => '<i class="on" style="--i:' + i + ';--ac:' + (i < Math.round(ut.valor / 100 * 40) ? '#FF3358' : G) + '"></i>').join('') + '</div><div class="fac"><div><span>Bien gastado</span><b>' + $k(ut.utiles) + '</b></div><div><span>Mal gastado</span><b>' + $k(ut.inutiles) + '</b></div>' + (ut.pctClasificado != null ? '<div><span>Sin clasificar</span><b>' + nf(100 - ut.pctClasificado) + '%</b></div>' : '') + '</div>');
    const inv = pl.inversiones, ve = pl.ventas || [];
    if (inv && inv.valor != null && ve.length) {
      const ga = ve.filter(v => v.resultado > 0).length, mx = Math.max(...ve.map(v => Math.abs(v.resultado))) || 1, w = 480 / Math.max(6, ve.length);
      o += hx(G, 'De lo que vendiste, ' + ga + ' de ' + plural(ve.length, 'operación salió', 'operaciones salieron') + ' con ganancia', 'Inversiones que cerraste en el período; lo que seguís teniendo no cuenta', '<div class="big"><b>' + (inv.valor > 0 ? '+' : '') + cu(inv.valor, 'plata') + '</b><span>' + (inv.valor >= 0 ? 'ganancia' : 'pérdida') + (inv.pct != null ? ' · ' + nf(inv.pct, 1) + '% sobre lo que habías puesto en eso' : '') + '</span></div>' + svg(480, 142, 'Resultado de cada venta', '<line x1="0" x2="480" y1="70" y2="70" stroke="rgba(237,244,255,.3)"/>' + ve.map((v, i) => { const a = Math.max(2, Math.abs(v.resultado) / mx * 58); return '<rect class="sube" style="--i:' + i + '" x="' + (i * w + 6) + '" y="' + (v.resultado > 0 ? 70 - a : 71) + '" width="' + Math.min(46, Math.max(3, w - 14)) + '" height="' + a + '" rx="4" fill="' + (v.resultado > 0 ? '#10E07C' : '#FF3358') + '"><title>' + esc(v.simbolo) + ' ' + dm(v.fecha) + ': ' + $k(v.resultado) + '</title></rect>'; }).join('')),
        { k: 1, nt: (inv.montoInvertido && inv.montoInvertido.valor != null ? 'Capital puesto: ' + $k(inv.montoInvertido.valor) + ' (lo que aportaste, no lo que vale hoy).' : '') + (ve.length < 5 ? ' Son pocas operaciones: no alcanza para hablar de acierto.' : '') });
    }
    const falta = [['Gasto', pl.gasto == null ? { motivo: 'No hay ningún gasto cargado en el período' } : null], ['Tasa de ahorro', pl.ahorro], ['Presupuesto', pre], ['Pulgares arriba y abajo', ut]].filter(z => z[1] && z[1].valor == null && z[1].motivo);
    if (falta.length && (o || pl.gasto != null)) o += hx(G, 'Lo que no se puede calcular acá', '', falta.map(z => '<div class="rvp-nd"><b>' + z[0] + '</b><span>' + esc(_rvMotivo(z[1].motivo)) + '</span></div>').join(''), { k: 1 });
    return o ? '<div class="g2 st">' + o + '</div>' : '';
  }

  // ════ 03 · Evolución ════
  const METS = { idx: ['Índice', v => nf(v)], sueno: ['Sueño', hm], estudio: ['Estudio', v => nf(v, 1) + ' h', 1], entrenos: ['Entrenos', v => nf(v) + ' en la semana', 1], gasto: ['Gasto', v => $k(v) + ' por día', 1], atencion: ['Atención', v => nf(v, 1) + ' de 5'] };
  function puntos(M, k) {
    const ps = M.evolucion.puntos;
    if (M.evolucion.paso === 'dia') {
      if (k !== 'entrenos') return ps.map(q => ({ d: q.desde, v: q[k], l: cap(DSEM[fe(q.desde).getDay()]) + ' ' + dm(q.desde) }));
      const o = []; for (let i = 0; i < ps.length; i += 7) { const s = ps.slice(i, i + 7); if (s.length < 4) continue; const v = s.map(q => q.entrenos).filter(x => x != null); o.push({ d: s[3].desde, v: v.length ? suma(v) : null, l: 'Semana del ' + dm(s[0].desde) }); } return o;
    }
    return ps.map(q => ({ d: mas(q.desde, Math.floor(R().repDiasEntre(q.desde, q.hasta) / 2)), v: q[k], l: 'Semana del ' + dm(q.desde) }));
  }
  function lineaSvg(M) {
    const k = V.met, ps = puntos(M, k).filter(q => q.v != null), cel = chico(), W = 1080, H = cel ? 460 : 250, ys = ps.map(q => q.v); V.pt = null;
    if (ys.length < 3) return '<p class="rsm-vacio">No hay registros de esto en el período para dibujar la línea.</p>';
    const fs = cel ? 33 : 12.5, mx = k === 'idx' ? 100 : (Math.max(...ys) * 1.08 || 1), mn = k === 'idx' || METS[k][2] ? 0 : Math.min(...ys) * .95, t0 = +fe(M.rango.desde), t1 = +fe(M.rango.hasta), X = d => 16 + (+fe(d) - t0) / (t1 - t0) * (W - 32), Y = v => H - 44 - (v - mn) / ((mx - mn) || 1) * (H - 92);
    const pt = ps.map(q => [X(q.d), Y(q.v), q]), d = pt.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(''), q = M.resumen.quiebre, tr = M.resumen.tramos; let g = '';
    const banda = (r, c, t) => { const a = X(r.desde), b = X(r.hasta); g += '<rect x="' + a + '" y="26" width="' + Math.max(8, b - a) + '" height="' + (H - 70) + '" fill="' + c + '" opacity=".13" rx="6"/><text x="' + Math.min(W - 90, Math.max(90, (a + b) / 2)) + '" y="' + (H - 52) + '" text-anchor="middle" style="font-size:' + fs + 'px;fill:' + c + ';font-weight:600">' + t + '</text>'; };
    if (k === 'idx' && tr && !q) { banda(tr.mejor, '#10E07C', 'mejor tramo'); banda(tr.peor, '#FF6B85', 'más flojo'); }
    if (q && k !== 'entrenos') { const ix = k === 'idx', a = ix ? q.antes : prom(ps.filter(z => z.d < q.fecha).map(z => z.v)), b = ix ? q.despues : prom(ps.filter(z => z.d >= q.fecha).map(z => z.v)), xq = X(q.fecha) - 8;
      const [ca, cb] = q.despues < q.antes ? [['#10E07C', '#9EF0C4'], ['#FF6B85', '#FF9DB0']] : [['#FF6B85', '#FF9DB0'], ['#10E07C', '#9EF0C4']];
      if (a != null && b != null) g += '<line x1="16" x2="' + xq + '" y1="' + Y(a) + '" y2="' + Y(a) + '" stroke="' + ca[0] + '" stroke-width="2" stroke-dasharray="7 5"/><line x1="' + xq + '" x2="' + (W - 16) + '" y1="' + Y(b) + '" y2="' + Y(b) + '" stroke="' + cb[0] + '" stroke-width="2" stroke-dasharray="7 5"/><text x="20" y="' + (Y(a) - 9) + '" style="font-size:' + fs + 'px;fill:' + ca[1] + ';font-weight:700">antes ' + METS[k][1](a) + '</text><text x="' + (W - 20) + '" y="' + (Y(b) - 9) + '" text-anchor="end" style="font-size:' + fs + 'px;fill:' + cb[1] + ';font-weight:700">después ' + METS[k][1](b) + '</text>'; }
    const ex = M.evolucion.finales, mudo = cel && ex.length > 2, dx = ex.map(e => X(e.fecha)), pu = [];
    ex.forEach((e, i) => {
      const a = dx[i], tx = mudo ? '' : e.materia + (e.rendido ? (e.aprobado ? '' : ' · no') : ' · sin rendir'), w = tx.length * fs * .56;
      const ops = [0, 1, 2].flatMap(n => [[22 + fs * 1.5 * n, 0], [22 + fs * 1.5 * n, 1]]).map(o => [o[0], o[1], o[1] ? a - 11 - w : a + 11, o[1] ? a - 11 : a + 11 + w]), op = ops.find(o => o[2] > 0 && o[3] < W && !pu.some(z => z[0] === o[0] && o[2] < z[2] + 12 && o[3] > z[1] - 12) && !(o[0] === 22 && dx.some((z, j) => j !== i && z > o[2] - 10 && z < o[3] + 10))) || ops[5];
      pu.push([op[0], op[2], op[3]]);
      g += '<line x1="' + a + '" x2="' + a + '" y1="20" y2="' + (H - 34) + '" stroke="#FF2BD6" stroke-width="1.5" stroke-dasharray="3 4"/><path d="M' + a + ' 12l6 6-6 6-6-6z" fill="' + (e.aprobado ? '#FFC8F5' : 'none') + '" stroke="#FFC8F5" stroke-width="2"/><text x="' + (a + (op[1] ? -11 : 11)) + '" y="' + op[0] + '" ' + (op[1] ? 'text-anchor="end"' : '') + ' style="font-size:' + fs + 'px;fill:#FFC8F5">' + esc(tx) + '</text>';
    });
    const mk = R().repMeses(M.rango), ej = M.periodo === 'mensual' ? [1, 8, 15, 22, 29].map(n => M.clave + '-' + pad(n)).filter(f => f <= M.rango.hasta).map(f => [f, +f.slice(8)]) : mk.map(m => [m + '-15', m3(m)]).filter((_, i) => !cel || mk.length < 7 || i % 2 === 0);
    ej.forEach(e => { g += '<text x="' + X(e[0]) + '" y="' + (H - 10) + '" text-anchor="middle" style="font-size:' + fs + 'px">' + e[1] + '</text>'; });
    const l = pt[pt.length - 1]; V.pt = pt; V.W = W;
    return '<svg class="svg" data-lin viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + METS[k][0] + ' a lo largo del período"><defs><linearGradient id="rvp-ga" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#00D4FF" stop-opacity=".34"/><stop offset="1" stop-color="#00D4FF" stop-opacity="0"/></linearGradient></defs>' + [.25, .5, .75].map(t => '<line class="gr" x1="16" x2="' + (W - 16) + '" y1="' + (26 + t * (H - 70)) + '" y2="' + (26 + t * (H - 70)) + '"/>').join('')
      + '<path d="' + d + 'L' + l[0] + ' ' + (H - 44) + 'L' + pt[0][0] + ' ' + (H - 44) + 'Z" fill="url(#rvp-ga)"/>' + g + '<path class="ln" pathLength="1" d="' + d + '" vector-effect="non-scaling-stroke"/><g data-cr style="opacity:0"><line y1="26" y2="' + (H - 44) + '" stroke="#fff" opacity=".5"/><circle r="6" fill="#fff" style="filter:drop-shadow(0 0 7px #00D4FF)"/></g></svg><div class="tip"></div>';
  }
  function tramosTabla(M) {
    const esM = M.periodo === 'mensual', f = M.evolucion.tramos, ik = esM ? 'indiceDias' : 'indice', pm = M.resumen.porMes, fuera = esM ? [] : pm.mejor ? pm.excluidos.concat(pm.otrasPartes) : pm.lista.map(m => m.mes), ok = f.filter(z => z[ik] != null && z.dias > (esM ? 3 : 6) && !fuera.includes(z.desde.slice(0, 7))), s = [...ok].sort((a, b) => b[ik] - a[ik]), n = s.length - 1, bs = n > 0 && s[0][ik] !== s[1][ik] ? s[0] : null, ws = n > 0 && s[n][ik] !== s[n - 1][ik] ? s[n] : null, art = esM ? 'la' : 'el';
    const no = z => (esM ? '' : sinPartes((pm.motivos || {})[z.desde.slice(0, 7)] || ''));   // por qué ese mes no compite
    const cs = [['Índice', ik, v => nf(v)], ['Sueño', 'sueno', hm], ['Estudio', 'estudio', v => nf(v) + ' h'], ['Entrenos', 'entrenos', v => nf(v)], ['Gasto', 'gasto', $k, 1]].filter(c => f.some(z => z[c[1]] != null)), rg = cs.map(c => { const v = ok.map(z => z[c[1]]).filter(x => x != null); return [Math.min(...v), Math.max(...v)]; });
    return { bs, h: '<table class="trm"><thead><tr><th>' + (esM ? 'Semana' : 'Mes') + '</th>' + cs.map(c => '<th>' + c[0] + '</th>').join('') + '</tr></thead><tbody>' + f.map(z => '<tr class="' + (z === bs ? 'bs' : z === ws ? 'ws' : '') + '"><td>' + z.etiqueta + (z === bs ? '<small>' + art + ' mejor</small>' : z === ws ? '<small>' + art + ' peor</small>' : z.finales ? '<small>' + plural(z.finales, 'final', 'finales') + '</small>' : '') + (no(z) ? '<small>' + no(z) + '</small>' : '') + '</td>'
      + cs.map((c, i) => { const v = z[c[1]]; if (v == null) return '<td style="color:var(--ts)">—</td>'; const t = isFinite(rg[i][0]) ? Math.max(0, Math.min(1, (v - rg[i][0]) / (rg[i][1] - rg[i][0] || 1))) : 0, ix = c[1] === ik; return '<td class="' + (ix ? 'ix' : '') + (ix && v < 50 ? ' bad' : '') + '" style="--a:' + (.04 + .34 * (c[3] ? 0 : t)).toFixed(2) + '">' + c[2](v) + '</td>'; }).join('') + '</tr>').join('') + '</tbody></table>' };
  }
  function s3(M) {
    const ev = M.evolucion, esM = M.periodo === 'mensual', pm = M.resumen.porMes, q = M.resumen.quiebre, an = M.periodo === 'anual'; let h = '';
    const mets = Object.keys(METS).filter(k => ev.puntos.filter(p => p[k] != null).length > 2); if (mets.length && !mets.includes(V.met)) V.met = mets[0];
    if (mets.length) h += hx('#00D4FF', q ? 'El corte del ' + dm(q.fecha) + ', medida por medida' : pm.mejor ? cap(mesDe(pm.mejor.mes)) + ' fue el punto más alto; ' + mesDe(pm.peor.mes) + ', el más bajo' : esM ? 'Así fue el mes, día por día' : 'Así fue el período, semana por semana', (esM ? 'Un punto por día' : 'Un punto por semana') + (ev.finales.length ? '. Los rombos son finales' : ''),
      '<div class="chs" role="group" aria-label="Medida">' + mets.map(k => '<button type="button" data-x="met" data-k="' + k + '" class="' + (V.met === k ? 'on' : '') + '" aria-pressed="' + (V.met === k) + '">' + METS[k][0] + '</button>').join('') + '</div><div class="lin">' + lineaSvg(M) + '</div>',
      { c: 'evo', nt: ev.finales.length > 2 ? 'Finales: ' + ev.finales.map(e => esc(e.materia) + ' <b>' + (e.rendido ? (e.aprobado ? 'aprobado' : 'no aprobado') : 'sin rendir') + '</b> (' + dm(e.fecha) + (e.horasPrevias != null ? ', ' + nf(e.horasPrevias) + ' h en las tres semanas previas' : '') + ')').join(' · ') : '' });
    const tt = tramosTabla(M), b = tt.bs, hayT = ev.tramos.some(t => t.indiceDias != null || t.estudio || t.entrenos || t.gasto);
    const tab = hayT ? hx('#0FB9D6', b ? (esM ? 'La semana del ' + b.etiqueta.split(' ')[0] : b.etiqueta) + ' fue ' + (esM ? 'la mejor' : 'el mejor') + ': índice ' + nf(b[esM ? 'indiceDias' : 'indice']) + (b.estudio != null ? ', ' + nf(b.estudio) + ' h de estudio' : '') + (b.entrenos != null ? ' y ' + plural(b.entrenos, 'entreno', 'entrenos') : '') : esM ? 'Semana por semana' : 'Mes por mes', 'Más luz, más alto. El gasto no se pinta: gastar más no es bueno ni malo por sí solo', tt.h, { k: 1 }) : '';
    if (esM && M.resumen.serie.some(d => d.idx != null)) {
      const w = ev.diasSemana, off = (fe(M.rango.desde).getDay() + 6) % 7, exs = new Set(ev.finales.map(e => e.fecha));
      h += '<div class="g2">' + hx('#0FB9D6', w ? 'Los ' + plurDia(w.mejor.dia) + ' son tu mejor día; los ' + plurDia(w.peor.dia) + ', el que más se cae' : 'El mes en un calendario', w ? 'Índice de cada día: promedio ' + nf(w.mejor.promedio) + ' contra ' + nf(w.peor.promedio) : 'Índice de cada día', '<div class="cal">' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(z => '<span>' + z + '</span>').join('') + '<div class="o"></div>'.repeat(off)
        + M.resumen.serie.map((o, i) => '<div class="' + (o.idx != null && o.idx < 50 ? 'bad' : '') + (exs.has(o.fecha) ? ' ex' : '') + '" style="--a:' + (.05 + .5 * Math.max(0, ((o.idx || 0) - 40) / 60)).toFixed(2) + ';--i:' + i + '" title="' + dm(o.fecha) + ': ' + (o.idx == null ? 'sin dato' : o.idx) + '"><small>' + +o.fecha.slice(8) + '</small>' + (o.idx == null ? '—' : o.idx) + '</div>').join('') + '</div>') + tab + '</div>';
    } else h += tab;
    return h + habitosHtml(M, an);
  }
  const ESTADO = { d: 'hecho', p: 'a medias', m: 'no hecho', r: 'descanso', n: 'sin dato' };
  function calendario(M, z, larga) {
    const st = Object.fromEntries(z.dias.map(d => [d.fecha, d.estado])), cel = chico();
    const uno = m => { const o = (fe(m + '-01').getDay() + 6) % 7, n = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(); return '<div class="mm">' + '<s></s>'.repeat(o) + Array.from({ length: n }, (_, i) => { const d = m + '-' + pad(i + 1), s = st[d] || 'n'; return '<i class="' + s + '" title="' + dm(d) + ': ' + ESTADO[s] + '"></i>'; }).join('') + '</div>'; };
    if (M.periodo === 'mensual') return uno(M.clave);
    if (M.periodo === 'trimestral') return '<div class="mm3">' + R().repMeses(M.rango).map(m => '<div><small>' + m3(m) + '</small>' + uno(m) + '</div>').join('') + '</div>';
    const of = (fe(M.rango.desde).getDay() + 6) % 7, n = Math.ceil((z.dias.length + of) / 7), L = 12; let r = '', t = '';
    z.dias.forEach((d, i) => { const c = Math.floor((i + of) / 7), w = (i + of) % 7; r += '<rect class="' + d.estado + '" x="' + c * L + '" y="' + (14 + w * 9) + '" width="10" height="7.4" rx="1.6"/>'; if (d.fecha.slice(8) === '01' && !(larga && cel && +d.fecha.slice(5, 7) % 2 === 0)) t += '<text x="' + (c + (w > 0 ? 1 : 0)) * L + '" y="9">' + m3(d.fecha) + '</text>'; });
    return '<svg class="svg yr" style="--yf:' + (larga ? (cel ? 19 : 13) : 12) + 'px" viewBox="0 ' + (larga && cel ? -8 : 0) + ' ' + n * L + ' ' + (larga && cel ? 86 : 78) + '" role="img" aria-label="' + esc(z.nombre) + ': ' + nf(z.pct) + '% del período">' + t + r + '</svg>';
  }
  function habitosHtml(M, larga) {
    const hs = M.evolucion.habitos; if (!hs.length) return '';
    const l = [...hs].filter(z => z.posibles > 9).sort((a, b) => b.pct - a.pct), alto = l.length > 1 && l[0].pct > l[1].pct ? l[0] : null, bajo = l.filter(z => z.pct < 45 && z !== alto);
    return '<div class="rvp-h">' + (alto ? esc(alto.nombre) + ' es el hábito más firme (' + pc(alto.pct) + '%)' : 'Hábito por hábito') +(bajo.length ? '; ' + esc(minus(bajo[0].nombre)) + ' no llega a la mitad' : '') + '</div>'
      + '<div class="ley"><span><i style="background:#0FB9D6"></i>hecho</span><span><i style="background:linear-gradient(135deg,#0FB9D6 50%,rgba(120,160,255,.2) 50%)"></i>a medias, vale medio</span><span><i style="background:rgba(255,51,88,.42)"></i>no hecho</span><span><i style="box-shadow:inset 0 0 0 1px rgba(120,160,255,.3)"></i>descanso</span><span>El % es sobre los días que tocaba y ya pasaron</span></div>'
      + '<div class="hbs' + (larga ? ' la' : '') + '">' + hs.map(z => '<div class="hx rv" style="--ac:' + (COL[z.area] || '#0FB9D6') + '"><div class="hbn"><b>' + (z.emoji ? esc(z.emoji) + ' ' : '') + esc(z.nombre) + '</b><span>' + pc(z.pct) + '% ' + (z.deltaPp == null ? '' : delta(z.deltaPp, z.deltaPp ? signo(z.deltaPp) + Math.abs(z.deltaPp) + ' pp' : 'igual')) + '</span></div>' + calendario(M, z, larga) + '<p class="hbr">' + (z.empezoEl ? 'Empezó el ' + dm(z.empezoEl) + '. ' : '') + esc(z.lectura) + '</p></div>').join('') + '</div>';
  }

  // ════ 04 · Compromisos y objetivos ════
  function propiasHtml() {   // las promesas de este período: las marca la persona
    const l = lista(leer(), 'promesas').filter(p => p && String(p.text || '').trim());
    return l.map(p => { const e = p.done ? 'ok' : p.resuelta ? 'no' : 'sin';
      return '<div class="rsm-pr"><button type="button" class="rsm-tg ' + e + '" data-x="tg" data-id="' + esc(p.id) + '" aria-pressed="' + (e === 'ok') + '" aria-label="' + (e === 'ok' ? 'Cumplida' : e === 'no' ? 'No cumplida' : 'Sin marcar') + ': ' + esc(p.text) + '. Tocá para cambiar">' + (e === 'ok' ? '✓' : e === 'no' ? '✗' : '·') + '</button><div><div class="t">' + esc(p.text) + '</div></div></div>'; }).join('');
  }
  function promesasCard(M) {
    const p = M.compromisos.promesas, n = p.propias, mm = p.porMes; let h = '';
    if (n.total) h += hx('#0FB9D6', 'Lo que te habías prometido: ' + n.hechas + ' de ' + n.total, 'La marca la ponés vos. Sin marcar cuenta como no cumplida', '<div data-h="propias">' + propiasHtml() + '</div>', { k: 1 });
    if (M.periodo !== 'mensual' && mm.total) { const peor = [...mm.porMes].sort((a, b) => a.hechas / a.total - b.hechas / b.total)[0];
      h += hx('#0FB9D6', 'Cumpliste ' + mm.hechas + ' de tus ' + mm.total + ' promesas del mes' + (peor.hechas < peor.total && mm.porMes.length > 1 ? '; el mes que menos, ' + mesDe(peor.mes) : ''), 'Las de cada mes. Cuál fue cada una está en la vista Mes', mm.porMes.map((m, i) => '<div class="pms"><span>' + cap(mesDe(m.mes)) + '</span><span class="o">' + Array.from({ length: m.total }, (_, j) => '<i class="' + (j < m.hechas ? 'si' : '') + '" style="--i:' + (i + j) + '"></i>').join('') + '</span><b>' + m.hechas + ' de ' + m.total + '</b></div>').join(''), { k: 1 }); }
    return h || hx('#0FB9D6', 'Promesas del ' + NOMBRE[M.periodo][0], '', '<p class="rsm-vacio">No dejaste promesas al cerrar el período anterior. Las que anotes hoy se marcan en la próxima revisión.</p>', { k: 1 });
  }
  function arrHtml() {
    const it = leer(), l = V.M.compromisos.arrastradas.slice(0, 3);
    return l.map(a => { const e = it && it.arrastre && it.arrastre[norm(a.texto)];
      return '<div class="arr"><span><b>' + esc(a.texto) + '</b><small>' + (a.meses > 1 ? 'Sin hacer en ' + a.meses + ' meses distintos' : 'Sin hacer ' + a.dias + ' días') + '</small></span><span class="rsm-btns">' + (e ? '<span class="conf">' + (e === 'lun' ? 'Va como DEBO del lunes' : 'Soltada') + '</span>' : '<button type="button" class="rsm-gb l" data-x="arr" data-k="lun" data-t="' + esc(a.texto) + '">DEBO del lunes</button><button type="button" class="rsm-gb" data-x="arr" data-k="soltar" data-t="' + esc(a.texto) + '">Soltarla</button>') + '</span></div>'; }).join('');
  }
  function s4(M) {
    const c = M.compromisos, MG = '#FF2BD6', de = c.debo, o = c.objetivos, esM = M.periodo === 'mensual'; let h = '<div class="g2">';
    if (de.total) {
      const z = de.cruceHora, t = de.porTramo, w = 480 / (t.length || 1);
      h += hx(MG, z ? 'Con hora cumpliste ' + nf(z.conHoraPct) + '% de tus DEBO; sin hora, ' + nf(z.sinHoraPct) + '%' : 'Cumpliste ' + de.hechas + ' de ' + de.total + ' DEBO', de.hechas + ' de ' + de.total + ' en total' + (de.pct != null ? ' (' + nf(de.pct) + '%)' : ''), t.length ? svg(480, 150, 'DEBO cumplidas por tramo', t.map((g, i) => { const on = Math.round(g.pct / 10); return Array.from({ length: 10 }, (_, j) => '<rect class="' + (j < on ? 'sube' : '') + '" style="--i:' + (i + j) + '" x="' + (i * w + 6) + '" y="' + (118 - j * 9.6) + '" width="' + Math.max(4, w - 12) + '" height="7" rx="2" fill="' + (j < on ? '#FFC8F5' : 'rgba(255,43,214,.13)') + '"/>').join('') + '<text x="' + (i * w + w / 2) + '" y="144" text-anchor="middle">' + g.etiqueta + '</text><text class="s" x="' + (i * w + w / 2) + '" y="14" text-anchor="middle">' + nf(g.pct) + '%</text>'; }).join('')) : '',
        z ? { nt: '<span class="rsm-cnc">Coincide, no causa:</span> puede que les pongas hora a las que ya pensabas hacer.', act: z.conHoraPct - z.sinHoraPct >= 5 ? '<span>Es algo fácil de probar.</span>' + llevar('pro', 'Ponerle hora a cada DEBO al cerrar el día', 'Con hora se cumplieron ' + nf(z.conHoraPct) + '%; sin hora, ' + nf(z.sinHoraPct) + '%.') : '' } : {});
    } else h += hx(MG, 'DEBO: lo que iba sí o sí', '', '<p class="rsm-vacio">En este período no hubo DEBO. Las crea el cierre del día: hasta 3, para el día siguiente.</p>');
    h += '<div class="pila">' + promesasCard(M) + '</div></div>';
    const cero = o.categorias.filter(x => !x.n && x.anterior), sinA = o.totalAnterior == null, sf = o.sinFecha.length, na = o.metasMensualesNoAtribuibles;
    const nota = [sf ? 'Hay ' + sf + (sf === 1 ? ' cumplido' : ' cumplidos') + ' sin fecha (' + yLista(o.sinFecha.slice(0, 3).map(t => '«' + esc(t) + '»')) + (sf > 3 ? ' y otros' : '') + ') que no ' + (sf === 1 ? 'entra' : 'entran') + ' en la cuenta.' : '', na ? plural(na, 'meta mensual cumplida', 'metas mensuales cumplidas') + ' de un mes que el período no abarca entero ' + (na === 1 ? 'queda' : 'quedan') + ' afuera.' : ''].filter(Boolean).join(' ');
    h += '<div class="g2">' + hx('#10E07C', o.total ? 'Cerraste ' + plural(o.total, 'objetivo', 'objetivos') + (sinA ? '' : o.total === o.totalAnterior ? ', los mismos que en ' + antC(M) : ', ' + Math.abs(o.total - o.totalAnterior) + ' ' + (o.total > o.totalAnterior ? 'más' : 'menos') + ' que en ' + antC(M)) + (cero.length ? '. ' + yLista(cero.map(f => esc(f.nombre))) + (cero.length > 1 ? ' quedaron' : ' quedó') + ' en cero' : '') : 'No cerraste objetivos en este período', o.categorias.length ? 'Por categoría. Lleno: los de ahora.' + (sinA ? '' : ' Hueco: los del período anterior') : '',
      o.categorias.map(f => '<div class="ocat" style="--c:' + (COL[f.seccion] || '#0FB9D6') + '"><span>' + esc(f.nombre) + '<small>' + (f.textos.length ? f.textos.map(esc).join(' · ') : esc(f.seccion)) + '</small></span><span class="o">' + '<i></i>'.repeat(Math.min(12, f.n)) + (!sinA && f.anterior > f.n ? '<i class="a"></i>'.repeat(Math.min(12, f.anterior - f.n)) : '') + '</span><span class="d rsm-d ' + (sinA ? 'na' : f.delta > 0 ? 'bien' : f.delta < 0 ? 'mal' : 'eq') + '" style="justify-content:flex-end">' + (sinA ? f.n : f.delta ? signo(f.delta) + Math.abs(f.delta) : '= ' + f.n) + '</span></div>').join('') || '<p class="rsm-vacio">Se cuentan cuando marcás uno como cumplido.</p>', { nt: nota });
    const ar = c.arrastradas, om = o.porMes; h += '<div class="pila">';
    h += hx(MG, ar.length ? '«' + esc(ar[0].texto) + '» se arrastra: hacelo o soltalo' : 'Ninguna meta se vino arrastrando', ar.length ? 'Metas que volviste a anotar y no hiciste' : '', ar.length ? '<div data-h="arr">' + arrHtml() + '</div>' : '<p class="rsm-vacio">Acá aparecen las que quedan sin hacer 3 días o más.</p>', { k: 1, nt: c.metasSinHacer ? 'Quedaron ' + plural(c.metasSinHacer, 'meta', 'metas') + ' del día sin hacer en el período.' + (ar.length ? ' Acá van solo las que se repiten.' : '') : '' });
    if (!esM && o.total) { const mx = Math.max(...om.map(m => m.n)), w = 480 / om.length, bw = Math.min(70, w - 10), al = Math.min(15, 60 / mx), tops = om.filter(m => m.n === mx);
      h += hx('#10E07C', (tops.length > 1 && tops.length < 4 ? cap(yLista(tops.map(m => mesDe(m.mes)))) + ' fueron los meses' : cap(mesDe(tops[tops.length - 1].mes)) + ' fue el mes') + ' en que más cerraste: ' + mx, 'Objetivos cumplidos por mes', svg(480, 96, 'Objetivos por mes', om.map((z, i) => (z.n ? Array.from({ length: z.n }, (_, j) => '<rect class="sube" style="--i:' + (i + j) + '" x="' + (i * w + 5) + '" y="' + (75 - al * (j + 1) + 3) + '" width="' + bw + '" height="' + Math.max(1, al - 4) + '" rx="3" fill="#10E07C"/>').join('') : '<rect x="' + (i * w + 5) + '" y="64" width="' + bw + '" height="11" rx="3" fill="rgba(120,160,255,.12)"/>') + '<text x="' + (i * w + 5 + bw / 2) + '" y="92" text-anchor="middle">' + m3(z.mes) + '</text>').join(''))); }
    return h + '</div></div>' + metasHtml(M);
  }
  const FUENTE = { estudio: 'Estudio cronometrado', gym: 'Rutinas', habit: 'Hábito', law: 'Carrera', finance: 'Plata', sleep: 'Sueño', manual: 'Se marca a mano' };
  function metasHtml(M) {
    const mt = M.compromisos.metas; if (!mt) return '';
    const cerca = mt.filas.filter(f => !f.cumplido && f.pct != null && f.pct < 100).sort((a, b) => b.pct - a.pct)[0], a0 = M.periodo === 'semestral' && !M.clave.endsWith('S2');
    const val = f => (f.valor != null && f.meta != null && f.fuente === 'estudio' ? nf(f.valor, 1) + ' de ' + nf(f.meta) + ' h' : f.valor != null && f.meta != null && f.fuente === 'gym' ? nf(f.valor) + ' de ' + nf(f.meta) : f.pct != null ? nf(f.pct) + '%' : '');
    return hx('#0FB9D6', cap(mt.alcance) + (M.enCurso || a0 ? ' en curso' : ' cerrado') + ' con ' + mt.cumplidas + ' de ' + mt.filas.length + ' metas' + (cerca ? '; la que más cerca ' + (M.enCurso || a0 ? 'está' : 'quedó') + ' es «' + esc(cerca.texto) + '» (' + nf(Math.floor(cerca.pct)) + '%)' : ''), 'Tus metas del ' + mt.alcance, mt.filas.map((f, i) => '<div class="obj"><div class="t">' + esc(f.texto) + '<small>' + (FUENTE[f.fuente] || 'Se marca a mano') + '</small></div>' + (f.pct != null ? bar(f.pct, i, f.cumplido ? '#10E07C' : '#FF6B85') : f.cumplido ? bar(100, i, '#10E07C') : '<span class="bar"></span>') + '<div class="v">' + val(f) + '</div><div class="s"><span class="rsm-tag ' + (f.cumplido ? 'ok' : M.enCurso || a0 || f.pct == null ? 'neu' : 'bad') + '">' + (f.cumplido ? 'Cumplido' : M.enCurso || a0 ? 'En curso' : f.pct == null ? 'Sin marcar' : 'No llegó') + '</span></div></div>').join(''));
  }

  // ════ 05 · Energía y foco ════
  function s5(M) {
    const e = M.energiaFoco, cy = '#7FDBEA', cel = chico(), esM = M.periodo === 'mensual', qc = M.resumen.queCambio, q = M.resumen.quiebre; let h = '';
    const cmpB = f => '<div class="rsm-cmp" style="margin-top:12px">' + f.map((r, i) => '<div class="row"><span class="n">' + esc(r[0]) + '<em>' + r[1] + '</em></span><span class="v">' + nf(r[2], 1) + '</span>' + bar(r[2] / 5 * 100, i, r[3] ? '#8BA5C0' : cy) + '</div>').join('') + '</div>';
    const ps = e.horarios.filter(o => o.bed != null && o.horas != null);
    if (ps.length > 2) {
      const W = cel ? 560 : 1080, H = 230, lo = Math.min(1350, ...ps.map(o => o.bed)) - 10, hi = Math.max(2030, ...ps.map(o => o.bed + o.horas * 60)) + 10, al = v => v / (hi - lo) * 190, Y = m => 10 + al(m - lo), t0 = +fe(M.rango.desde), t1 = +fe(M.rango.hasta) + 864e5, X = d => 52 + (+fe(d) - t0) / (t1 - t0) * (W - 60), w = Math.max(2, Math.min(24, (W - 60) / (M.diasTotales / (esM ? 1 : 7)) - 4)), fs = cel ? 18 : 12.5;
      const dq = q && qc && qc.a.bed != null && qc.b.bed != null, bd = fila(M, 'bed'), dif = dq ? qc.b.bed - qc.a.bed : bd && bd.vsAnterior.tono !== 'na' && bd.vsAnterior.modo === 'anterior' && !bd.vsAnterior.baseMinima ? bd.vsAnterior.delta : null, su = dq ? qc.b.sueno : valor(M, 'sueno'), cortas = ps.filter(o => o.horas < 7), fc = fila(M, 'cortas');
      const t = dif != null && Math.abs(dif) >= 6 ? (dq ? 'Desde el ' + dm(q.fecha) : 'Contra ' + antC(M)) + ' te acostaste ' + nf(Math.abs(dif)) + ' minutos ' + (dif > 0 ? 'más tarde' : 'más temprano') + (su != null ? ', y dormiste ' + hm(su) : '') : esM ? 'Dormiste ' + hm(su) + ' de promedio' + (fc && fc.det ? ', con ' + fc.det + ' noches por debajo de 7 horas' : '') : cortas.length ? plural(cortas.length, 'semana', 'semanas') + ' de ' + ps.length + ' por debajo de 7 horas de promedio' : 'Ninguna semana bajó de 7 horas de promedio';
      h += '<div class="w2">' + hx(COL.Salud, t, 'Cada barra va de la hora de acostarte a la de levantarte' + (esM ? '' : ' (promedio de cada semana)') + '. En naranja, menos de 7 horas', svg(W, H, 'Horario de sueño', [1440, 1620, 1800, 1980].map(m => '<line class="gr" x1="46" x2="' + W + '" y1="' + Y(m) + '" y2="' + Y(m) + '"/><text x="0" y="' + (Y(m) + 5) + '" style="font-size:' + fs + 'px">' + reloj(m).slice(0, 2) + ' h</text>').join('') + '<line x1="46" x2="' + W + '" y1="' + Y(1470) + '" y2="' + Y(1470) + '" stroke="#fff" opacity=".5" stroke-dasharray="5 5"/>'
        + ps.map((o, i) => '<rect class="sube" style="--i:' + i + ';--st:18ms" x="' + X(o.fecha) + '" y="' + Y(o.bed) + '" width="' + w + '" height="' + al(o.horas * 60) + '" rx="' + Math.min(6, w / 2) + '" fill="' + (o.horas < 7 ? '#F5A623' : '#4FC3D9') + '" opacity="' + (o.horas < 7 ? 1 : .8) + '"><title>' + dm(o.fecha) + ': ' + reloj(o.bed) + ', ' + hm(o.horas * 60) + '</title></rect>').join('')
        + (esM ? [1, 8, 15, 22, 29].map(n => M.clave + '-' + pad(n)).filter(f => f <= M.rango.hasta).map(f => [f, +f.slice(8)]) : R().repMeses(M.rango).filter((_, i) => !cel || i % 2 === 0).map(m => [m + '-05', m3(m)])).map(z => '<text x="' + X(z[0]) + '" y="' + (H - 6) + '" style="font-size:' + fs + 'px">' + z[1] + '</text>').join('')), { nt: 'Línea punteada: las 00:30.' }) + '</div>';
    }
    const pts = e.suenoAtencion.puntos, cs = e.cruceSueno;
    if (pts.length && cs && cs.a && cs.b) {
      const W = 460, X = v => 34 + (Math.max(4.5, Math.min(9.5, v)) - 4.5) / 5 * (W - 50), Y = a => 176 - (a - 1) / 4 * 146, a1 = cs.b.atencion, a2 = cs.a.atencion, d = Math.round((a2 - a1) * 10) / 10;
      h += hx(cy, d > 0 ? 'Con menos de 7 horas, tu atención baja de ' + nf(a2, 1) + ' a ' + nf(a1, 1) : d < 0 ? 'Con menos de 7 horas tu atención no bajó: ' + nf(a1, 1) + ' contra ' + nf(a2, 1) : 'Tu atención fue la misma con más o menos de 7 horas: ' + nf(a1, 1), pts.length + ' días con cierre y sueño registrados', svg(W, 200, 'Atención según horas dormidas', [1, 2, 3, 4, 5].map(a => '<line class="gr" x1="34" x2="' + W + '" y1="' + Y(a) + '" y2="' + Y(a) + '"/><text x="18" y="' + (Y(a) + 4) + '">' + a + '</text>').join('') + '<line x1="' + X(7) + '" x2="' + X(7) + '" y1="18" y2="180" stroke="#F5A623" stroke-dasharray="4 4"/>'
        + pts.map((o, i) => '<circle cx="' + X(o.horas) + '" cy="' + (Y(o.atencion) + ((i * 37) % 11 - 5) * .9) + '" r="' + (pts.length > 90 ? 3 : 4.6) + '" fill="' + (o.horas < 7 ? '#F5A623' : cy) + '" opacity="' + (pts.length > 90 ? .6 : .85) + '"/>').join('') + [5, 6, 7, 8, 9].map(n => '<text x="' + X(n) + '" y="197" text-anchor="middle">' + n + ' h</text>').join('')) + cmpB([['Menos de 7 h', cs.b.n + ' días', a1, 1], ['7 h o más', cs.a.n + ' días', a2]]), { nt: COINCIDE });
    } else h += hx(cy, 'Todavía no se puede cruzar sueño y atención', '', '<p class="rsm-vacio">' + esc(e.suenoAtencion.motivo || (cs && cs.motivo) || 'Faltan días con cierre y sueño registrados') + '.</p>');
    const ds = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'].map(k => e.diaSemana.find(z => z.dia === k)).filter(Boolean), ce = e.cruceEntreno, hayE = ce && ce.a && ce.b;
    if (ds.length > 1 || hayE) {
      const s = [...ds].sort((a, b) => b.energia - a.energia), w = 460 / (ds.length || 1), dif = hayE ? Math.round((ce.a.energia - ce.b.energia) * 10) / 10 : 0;
      h += hx(cy, hayE ? (dif > 0 ? 'Los días que entrenás terminás con más energía: ' : dif < 0 ? 'Los días que entrenás terminás con menos energía: ' : 'Entrenar no cambió tu energía a la noche: ') + nf(ce.a.energia, 1) + ' contra ' + nf(ce.b.energia, 1) : s[0].energia > s[s.length - 1].energia ? 'Los ' + plurDia(s[0].dia) + ' terminás con más energía; los ' + plurDia(s[s.length - 1].dia) + ', con menos' : 'Tu energía es pareja toda la semana', 'Energía a la noche, de 1 a 5', (ds.length > 1 ? svg(460, 176, 'Energía por día de la semana', ds.map((z, i) => { const a = z.energia / 5 * 120, mj = z === s[0], pe = z === s[s.length - 1]; return '<rect class="sube" style="--i:' + i + '" x="' + (i * w + 9) + '" y="' + (146 - a) + '" width="' + (w - 18) + '" height="' + a + '" rx="5" fill="' + (mj ? '#10E07C' : pe ? '#8BA5C0' : cy) + '" opacity="' + (mj ? 1 : .75) + '"/><text class="s" x="' + (i * w + w / 2) + '" y="' + (138 - a) + '" text-anchor="middle">' + nf(z.energia, 1) + '</text><text x="' + (i * w + w / 2) + '" y="166" text-anchor="middle">' + z.dia.slice(0, 3) + '</text>'; }).join('')) : '')
        + (hayE ? cmpB([['Entrenaste', ce.a.n + ' días', ce.a.energia], ['No entrenaste', ce.b.n + ' días', ce.b.energia, 1]]) : ''), { k: 1, nt: (s.length > 1 && s[0].energia > s[s.length - 1].energia && hayE ? 'Tu mejor día es el <b>' + s[0].dia + '</b>; el más bajo, el <b>' + s[s.length - 1].dia + '</b>. ' : '') + COINCIDE });
    }
    const rp = e.reparto;
    if (rp && rp.filas.length) {
      const f = [...rp.filas].sort((a, b) => b.pct - a.pct).slice(0, 8), tc = f.filter(z => z.antPct != null && z.pct !== z.antPct).sort((a, b) => Math.abs(b.pct - b.antPct) - Math.abs(a.pct - a.antPct))[0], mx = f[0].pct || 1, tot = rp.respondidos + rp.sinRespuesta, pant = z => /celu|pantalla/i.test(z.nombre + z.id);
      h += hx(cy, tc ? esc(cap(tc.nombre)) + ' pasó de ' + nf(tc.antPct) + '% a ' + nf(tc.pct) + '% de tu tiempo' : esc(cap(f[0].nombre)) + ' se llevó ' + nf(f[0].pct) + '% de tu tiempo' + (f[1] ? '; ' + esc(minus(f[1].nombre)) + ', ' + nf(f[1].pct) + '%' : ''), 'Según lo que contestaste en Registros', f.map((z, i) => { const d = z.antPct == null ? null : z.pct - z.antPct; return '<div class="cat rep"><span>' + esc(z.nombre) + '</span>' + bar(z.pct / mx * 100, i, pant(z) ? '#F5A623' : cy) + '<span class="m">' + nf(z.pct) + '%</span><span class="d">' + (d == null ? '' : d ? signo(d) + nf(Math.abs(d)) + ' pp' : 'igual') + '</span></div>'; }).join(''), { nt: (tot ? 'Contestaste ' + rp.respondidos + ' de ' + tot + ' avisos. ' : '') + 'Es parte del tiempo que respondiste, no de las 24 horas.' });
    }
    const pa = e.pantalla.filter(z => z.horas != null);
    if (pa.length && valor(M, 'pantalla') != null) {
      const mn = [...pa].sort((a, b) => a.horas - b.horas)[0], ul = pa[pa.length - 1], mx = Math.max(...pa.map(z => z.horas)), w = 460 / pa.length, bw = Math.min(60, w - 14);
      h += hx(cy, pa.length > 1 ? (mn === ul ? cap(mesDe(ul.mes)) + ' fue tu mes con menos pantalla: ' + nf(ul.horas, 1) + ' h por semana' : 'Tu mes con menos pantalla fue ' + mesDe(mn.mes) + '; en ' + mesDe(ul.mes) + ' fueron ' + nf(ul.horas - mn.horas, 1) + ' h más por semana') : 'Pantalla: ' + nf(ul.horas, 1) + ' h por semana', 'Horas de pantalla por semana, promedio de cada mes', svg(460, 170, 'Pantalla por semana', pa.map((z, i) => { const a = z.horas / (mx || 1) * 112, b = z === mn, X = i * w + (w - bw) / 2; return '<rect class="sube" style="--i:' + i + '" x="' + X + '" y="' + (142 - a) + '" width="' + bw + '" height="' + a + '" rx="5" fill="' + (b ? '#10E07C' : cy) + '" opacity="' + (b ? 1 : .7) + '"/><text class="s" x="' + (i * w + w / 2) + '" y="' + (134 - a) + '" text-anchor="middle">' + nf(z.horas, z.horas % 1 ? 1 : 0) + '</text><text x="' + (i * w + w / 2) + '" y="162" text-anchor="middle">' + m3(z.mes) + '</text>'; }).join('')), { k: 1 });
    }
    const ph = e.porHora, mp = e.mejorPeorHora, pc = e.porCategoria.slice(0, 6);
    if (ph.length > 2 || pc.length > 1) {
      const W = 520, vs = ph.map(z => z.energia), mn = Math.min(...vs) - .4, mx = Math.max(...vs) + .4, X = i => 26 + i * (W - 52) / Math.max(1, ph.length - 1), Y = v => 150 - (v - mn) / (mx - mn) * 112, pt = ph.map((z, i) => [X(i), Y(z.energia)]), d = pt.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(''), fs = cel ? 17 : 12.5, salto = Math.ceil(ph.length / 8), nom = id => (typeof rgCategoriaNombre === 'function' ? rgCategoriaNombre(id) : id), ult = pc[pc.length - 1];
      const curva = ph.length > 2 ? svg(W, 190, 'Energía por hora', '<path d="' + d + 'L' + pt[pt.length - 1][0] + ' 165L' + pt[0][0] + ' 165Z" fill="rgba(127,219,234,.14)"/><path class="ln" pathLength="1" d="' + d + '" fill="none" stroke="' + cy + '" stroke-width="2.4" style="filter:drop-shadow(0 0 5px ' + cy + ')"/>' + pt.map((p, i) => { const a = mp && ph[i] === mp.mejor, b = mp && ph[i] === mp.peor; return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (a || b ? 6 : 3.5) + '" fill="' + (a ? '#10E07C' : b ? '#F5A623' : '#fff') + '"/>' + (i % salto === 0 || a || b ? '<text x="' + p[0] + '" y="186" text-anchor="middle" style="font-size:' + fs + 'px">' + ph[i].hora + ' h</text>' : '') + (a || b ? '<text class="s" x="' + p[0] + '" y="' + (p[1] - 13) + '" text-anchor="middle" style="font-size:' + (fs + 2) + 'px">' + nf(ph[i].energia, 1) + '</text>' : ''); }).join('')) : '';
      h += '<div class="w2">' + hx(cy, mp ? 'Tu mejor hora son las ' + mp.mejor.hora + '; a las ' + mp.peor.hora + ' estás en tu punto más bajo' : pc.length > 1 ? 'Con más energía: ' + esc(minus(nom(pc[0].id))) : 'Tu energía es pareja a lo largo del día', 'Energía según la hora y según lo que estabas haciendo, por tus respuestas en Registros', '<div class="hor">' + curva + (pc.length ? cmpB(pc.map(z => [cap(nom(z.id)), plural(z.n, 'respuesta', 'respuestas'), z.energia, z === ult && pc.length > 1 ? 1 : 0])) : '') + '</div>',
        { nt: COINCIDE, act: mp ? '<span>Lo más difícil rinde más cuando tenés más energía.</span>' + llevar('pro', 'Lo más difícil del día, cerca de las ' + mp.mejor.hora, 'A las ' + mp.mejor.hora + ' tu energía promedia ' + nf(mp.mejor.energia, 1) + '; a las ' + mp.peor.hora + ', ' + nf(mp.peor.energia, 1) + '.') : '' }) + '</div>';
    }
    return h ? '<div class="g2">' + h + '</div>' : '';
  }

  // ════ 06 · Aprendizajes ════
  const porMesHtml = (M, z, c) => { const ms = R().repMeses(M.rango); if (ms.length < 2) return ''; const mx = Math.max(...ms.map(m => z.porMes[m] || 0), 1);
    return '<div class="m12" style="--c:' + c + ';grid-template-columns:repeat(' + ms.length + ',minmax(0,1fr))">' + ms.map(m => { const n = z.porMes[m] || 0; return '<span class="' + (n ? 'h' : '') + '"><i class="' + (n ? 'l' : '') + '" style="--a:' + (n ? .3 + .7 * n / mx : 0) + '" title="' + mesDe(m) + ': ' + n + '"></i>' + (ms.length > 6 ? m3(m).charAt(0) : m3(m)) + '</span>'; }).join('') + '</div>'; };
  function aprHtml() {
    const it = leer(), k = clavePares(V.periodo, V.clave), S5 = R().REP_SECCIONES;
    return lista(it, 'aprendizajes').map(f => {
      const cv = f.convertidoA && R().repBuscarConversion(_prData(), k, f.id), ta = (n, t, c, ph) => '<label style="--c:' + c + '">' + t + '<textarea class="ta" rows="3" data-w="apr" data-k="' + n + '" data-id="' + esc(f.id) + '" data-sec="' + esc(f.seccion) + '" placeholder="' + ph + '">' + esc(f[n]) + '</textarea></label>';
      return '<div class="fch" data-f="' + esc(f.id) + '"><div class="f3">' + ta('error', 'Qué salió mal', '#FF8FA3', '') + ta('aprendizaje', 'Qué aprendí', '#7CEBFF', '') + ta('propuesta', 'Qué voy a hacer distinto', '#9EF0C4', '') + '</div><div class="fb"><select aria-label="Área" data-w="aprs" data-id="' + esc(f.id) + '">' + S5.map(s => '<option value="' + s + '"' + (s === f.seccion ? ' selected' : '') + '>' + (s === 'Economía' ? 'Finanzas' : s) + '</option>').join('') + '</select>'
        + (cv ? '<span class="conf">Ya es un ' + (cv.tipo === 'objetivo' ? 'objetivo' : 'principio') + '</span>' : '<button type="button" class="rsm-gb v" data-x="conv" data-id="' + esc(f.id) + '" data-k="principio">Hacerlo principio</button><button type="button" class="rsm-gb v" data-x="conv" data-id="' + esc(f.id) + '" data-k="objetivo">Hacerlo objetivo</button>') + '<span class="sp2"></span><button type="button" class="rsm-gb" data-x="aprx" data-id="' + esc(f.id) + '">Borrar</button></div></div>';
    }).join('') + '<button type="button" class="rsm-gb v" data-x="apr+">+ Agregar un aprendizaje</button>';
  }
  function areaHtml() {
    const it = leer(), a = V.area, sec = secDe(a), txt = (c, s) => (it && it[c] && it[c][s]) || '', hay = n => !!(txt('estancamientos', secDe(n)).trim() || txt('deterioro', secDe(n)).trim());
    const fs = V.M && V.M.indicadores ? V.M.indicadores.filter(f => f.area === a && f.actual != null) : [], ml = fs.filter(f => f.vsAnterior.tono === 'mal').slice(0, 3), ig = fs.filter(f => f.vsAnterior.tono === 'igual').slice(0, 2);
    const pista = (f, w, t) => '<button type="button" class="rsm-chip" data-x="pista" data-k="' + w + '" data-t="' + esc(f.nombre + ': ' + t) + '">' + f.nombre + ' ' + esc(t) + '</button>';
    return '<div class="ata" role="group" aria-label="Área">' + AREAS.slice(0, 5).map(([n, c]) => '<button type="button" style="--ac:' + c + '" data-x="area" data-k="' + n + '" class="' + (n === a ? 'on' : '') + '" aria-pressed="' + (n === a) + '">' + n + '<i class="' + (hay(n) ? 'h' : '') + '"></i></button>').join('') + '</div>'
      + (V.M && V.M.indicadores ? '<div class="pis">' + (ml.length || ig.length ? 'Los números sugieren: ' + ml.map(f => pista(f, 'det', cambioTxt(f, f.vsAnterior, true))).join('') + ig.map(f => pista(f, 'est', 'igual que en ' + antC(V.M))).join('') : 'En esta área los números no marcan nada que haya empeorado ni quedado igual.') + '</div>' : '')
      + '<div class="g2" style="margin:0"><label class="rsm-sublbl" style="margin:0">Qué se estancó<textarea class="ta" rows="4" data-w="est" data-sec="' + sec + '" placeholder="Lo que no avanzó">' + esc(txt('estancamientos', sec)) + '</textarea></label><label class="rsm-sublbl" style="margin:0">Qué empeoró<textarea class="ta" rows="4" data-w="det" data-sec="' + sec + '" placeholder="Lo que está peor que antes">' + esc(txt('deterioro', sec)) + '</textarea></label></div>';
  }
  const cardApr = () => hx('#0FB9D6', 'De cada error, qué vas a hacer distinto', 'La propuesta se convierte en principio o en objetivo con un toque', '<div data-h="apr">' + aprHtml() + '</div>');
  const cardArea = () => hx('#0FB9D6', 'Tu lectura por área', 'Punto verde: ya escribiste ahí.' + (V.M && V.M.indicadores ? ' Tocá una pista para sumarla' : ''), '<div data-h="area">' + areaHtml() + '</div>');
  function s6(M) {
    const A = M.aprendizajes, ma = A.seRepitio, bu = A.teSirvio, vez = n => n + ' veces', uno = (z, c, g) => '<div class="rpt ' + g + '"><div class="t">' + esc(z.texto) + '<span>' + vez(z.veces) + '</span></div>' + porMesHtml(M, z, c) + '</div>', nm = z => Object.keys(z.porMes).length;
    return '<div class="g2">' + (ma.length ? hx('#FF3358', '«' + esc(ma[0].texto) + '» volvió ' + vez(ma[0].veces) + (nm(ma[0]) > 1 ? ', en ' + nm(ma[0]) + ' meses' : ''), 'Lo que anotaste como «no repetir» y se repitió' + (M.periodo === 'mensual' ? '' : '. Cada bloque es un mes'), ma.slice(0, 5).map(z => uno(z, '#FF3358', 'r')).join(''), { act: '<span>Si vuelve tantas veces, probá cambiar algo del entorno.</span>' + llevar('cam', ma[0].texto, 'Lo anotaste para no repetir ' + vez(ma[0].veces) + '.') }) : hx('#FF3358', 'Nada se repitió aunque no querías', '', '<p class="rsm-vacio">Ningún «no repetir» volvió dos veces o más.</p>'))
      + (bu.length ? hx('#10E07C', '«' + esc(bu[0].texto) + '» es lo que más te sirvió', 'Lo que anotaste para repetir, dos veces o más', bu.slice(0, 5).map(z => uno(z, '#10E07C', 'g')).join(''), { k: 1, act: '<span>Lo elegiste vos, al cerrar el día.</span>' + llevar('man', bu[0].texto, 'Lo anotaste ' + vez(bu[0].veces) + ' como algo para repetir.') }) : hx('#10E07C', 'Todavía no hay algo que hayas repetido', '', '<p class="rsm-vacio">Sale de tus cierres del día.</p>', { k: 1 })) + '</div>'
      + '<div style="margin-top:14px">' + cardApr() + cardArea() + '</div>';
  }

  // ════ 07 · Mantener, cambiar, probar ════
  // Los sugeridos se muestran con su id fijo y no se guardan hasta que se tocan (o al cerrar). Cerrada la revisión, vale lo guardado.
  const sugerida = (k, id) => (V.M && V.M.sugerencias ? V.M.sugerencias[k].find(s => s.id === id) : null);
  function listaK(k) {
    const it = leer(), g = lista(it, CAMPO[k]), desc = (it && it.descartados) || {}, todos = ['man', 'cam', 'pro'].flatMap(z => lista(it, CAMPO[z]));
    const sug = it && it.cerradaEl ? [] : ((V.M && V.M.sugerencias && V.M.sugerencias[k]) || []).filter(s => !desc[s.id]), out = [];
    sug.forEach(s => { const y = g.find(x => x.id === s.id); if (y) out.push(y); else if (!todos.some(x => norm(x.text) === norm(s.text))) out.push(s); });
    g.forEach(x => { if (!out.some(y => y.id === x.id)) out.push(x); });
    return out.map(x => ({ id: x.id, text: x.text || '', why: x.why || '', from: x.from || '' }));
  }
  function asegurar(it, k, id) {   // el elemento dentro del ítem; si era un sugerido, recién ahora se copia
    const l = it[CAMPO[k]] = Array.isArray(it[CAMPO[k]]) ? it[CAMPO[k]] : []; let x = l.find(z => z.id === id);
    if (!x) { const s = sugerida(k, id); if (!s) return null; x = { id: s.id, text: s.text, why: s.why || '', from: s.from || '' }; l.push(x); }
    return x;
  }
  const deK = id => ['man', 'cam', 'pro'].find(k => listaK(k).some(x => x.id === id));
  const promesasSig = () => lista(leer(V.periodo, sigClave()), 'promesas').filter(p => p && String(p.text || '').trim());
  function llevar(k, t, w) {
    const ya = listaK(k).some(x => norm(x.text) === norm(t));
    return '<button type="button" class="rsm-gb v' + (ya ? ' ya' : '') + '" data-x="llevar" data-k="' + k + '" data-t="' + esc(t) + '" data-y="' + esc(w || '') + '"' + (ya ? ' disabled' : '') + '>' + (ya ? 'Está en ' + KT[k] : 'Llevar a ' + KT[k]) + '</button>';
  }
  const lunesOk = id => { const m = ((leer() || {}).lunes || {})[id]; return !!(m && ((S.goals || {})[m.date] || []).some(g => g && g.id === m.id)); };
  function mcpHtml() {
    const it = leer(), pr = new Set(promesasSig().map(p => p.id)), an = V.periodo === 'anual', sig = an ? +V.clave + 1 : 0, mt = (it && it.metas) || {};
    return ['man', 'cam', 'pro'].map((k, i) => '<div class="hx in ' + KC[k] + '" style="--ac:' + KA[k] + ';--k:' + i + '"><h4>' + KT[k] + ' <small class="rvp-sm">' + KD[k] + '</small></h4>' + (listaK(k).map(t => { const p = pr.has(t.id), l = an ? !!mt[t.id] : lunesOk(t.id);
      return '<div class="rsm-mi' + (p ? ' prom' : '') + '">' + (t.from ? '<div class="from">En vez de: <s>' + esc(t.from) + '</s></div>' : '') + '<textarea class="rsm-ed" rows="' + Math.max(2, t.text.split('\n').length) + '" maxlength="140" data-w="ed" data-k="' + k + '" data-id="' + esc(t.id) + '" aria-label="' + KT[k] + '">' + esc(t.text) + '</textarea>' + (t.why ? '<p class="why">' + esc(t.why) + '</p>' : '')
        + '<div class="ma"><button type="button" class="rsm-gb l" data-x="prom" data-id="' + esc(t.id) + '" aria-pressed="' + p + '">' + (p ? 'Es promesa ✓' : 'Hacer promesa') + '</button>' + (an ? '<button type="button" class="rsm-gb v" data-x="meta" data-id="' + esc(t.id) + '" aria-pressed="' + l + '">' + (l ? 'Para ' + sig + ' ✓' : 'Llevar a ' + sig) + '</button>' : '<button type="button" class="rsm-gb v" data-x="lun" data-id="' + esc(t.id) + '"' + (l ? ' disabled' : '') + '>' + (l ? 'En el lunes' : 'Meta del lunes') + '</button>') + '</div><button type="button" class="rsm-x" data-x="mx" data-id="' + esc(t.id) + '" aria-label="Sacar">×</button></div>'; }).join('') || '<p class="rsm-vacio">Vacío.</p>')
      + '<form class="rsm-add" data-k="' + k + '"><input class="rsm-in" maxlength="140" placeholder="Algo para ' + KT[k].toLowerCase() + '" aria-label="Agregar a ' + KT[k] + '"><button class="rsm-addb" aria-label="Agregar a ' + KT[k] + '">+</button></form></div>').join('');
  }
  const sigNombre = () => { const c = sigClave(), e = P().rpEtiqueta(V.periodo, c); return V.periodo === 'mensual' ? mesDe(c) : V.periodo === 'anual' ? c : 'el ' + e.replace(/ (\d{4})$/, ' de $1'); };
  function promHtml() {
    const l = promesasSig();
    return '<h4>Promesas para ' + sigNombre() + ' <small class="rvp-sm">' + l.length + ' de 3</small></h4><div class="rsm-promwrap" style="margin:0"><div>' + Array.from({ length: Math.max(3, l.length) }, (_, i) => (l[i] ? '<div class="rsm-pl"><span class="dn">' + (i + 1) + '</span><span class="t">' + esc(l[i].text) + '</span><button type="button" class="rsm-x" data-x="prom" data-id="' + esc(l[i].id) + '" aria-label="Sacar de promesas">×</button></div>' : '<div class="rsm-pl pe"><span class="dn">' + (i + 1) + '</span><span class="t">Elegí desde Mantener, Cambiar o Probar</span></div>')).join('')
      + '</div><p class="nt" style="margin:0">Hasta 3. Vuelven a la sección 04 de la próxima revisión, para que marques si las cumpliste.</p></div>';
  }
  const s7 = () => '<div class="rsm-mcp" data-h="mcp">' + mcpHtml() + '</div><div style="margin-top:14px">' + hx('#FF2BD6', '', '', '<div data-h="prom">' + promHtml() + '</div>') + '</div>';

  // ════ 08 · Tus preguntas y cierre ════
  const pregs = () => R().repPreguntasDelReporte(config(), leer(), V.periodo), activas = () => pregs().filter(q => !q.quitada), hechasQ = () => activas().filter(q => q.texto.trim()).length;
  const contestada = q => !!q.texto.trim(), pregDe = q => unRenglon(q.ahora || q.pregunta), palabras = t => { const n = (t.trim().match(/\S+/g) || []).length; return n === 1 ? '1 palabra' : n ? n + ' palabras' : ''; };
  function anillo(l) {   // cuántas van: un tramo por pregunta
    const n = l.length, g = n > 1 ? .17 : .01, pol = a => (29 + 23 * Math.cos(a)).toFixed(2) + ' ' + (29 + 23 * Math.sin(a)).toFixed(2), ok = l.filter(contestada).length;
    return '<div class="anl" aria-hidden="true"><svg viewBox="0 0 58 58"><circle cx="29" cy="29" r="30"/>' + l.map((q, i) => { const a = -Math.PI / 2 + i / n * 6.2832 + g, b = -Math.PI / 2 + (i + 1) / n * 6.2832 - g; return '<path class="' + (contestada(q) ? 'ok' : '') + '" d="M' + pol(a) + 'A23 23 0 ' + (b - a > Math.PI ? 1 : 0) + ' 1 ' + pol(b) + '"/>'; }).join('') + '</svg><b>' + ok + '</b></div>';
  }
  const vistazo = q => (contestada(q) ? unRenglon(q.texto).trim().slice(0, 90) : 'Sin contestar');
  // Se contestó algo: aro, cuenta, lista y pie al día sin rehacer la tarjeta (se puede estar escribiendo en ella).
  function pregAlDia() {
    if (!V.body) return;
    const l = activas(), ok = l.filter(contestada).length;
    V.body.querySelectorAll('.rvp [data-h="preg"]').forEach(h => {
      const b = h.querySelectorAll('.pqi button'); if (b.length !== l.length) return;
      l.forEach((q, i) => { const si = contestada(q); b[i].classList.toggle('ok', si); b[i].querySelector('small').textContent = vistazo(q); const p = h.querySelectorAll('.anl path')[i]; if (p) p.classList.toggle('ok', si); });
      h.querySelector('.anl b').textContent = ok; h.querySelector('.pqc').textContent = ok + ' de ' + l.length + ' contestadas';
    });
  }
  function pregPie(t, estado) {   // el alto lo da la copia invisible del texto: la hoja crece sola, también si está en una pestaña oculta
    const h = t.closest('.pqhoja'); if (!h) return;
    t.parentNode.dataset.v = t.value; h.querySelector('.pal').textContent = palabras(t.value);
    if (estado) { const g = h.querySelector('.gua'); g.textContent = estado; g.classList.toggle('esc', estado !== 'Guardado'); }
  }
  const pregCentrar = () => { if (V.body) V.body.querySelectorAll('.rvp .pqi .ac').forEach(b => { b.parentNode.scrollLeft = b.offsetLeft - 8; }); };   // en el celular la lista corre de costado
  function pregHtml(dir) {
    const pt = V.periodo, l = activas(), viejas = pregs().filter(q => q.quitada), propias = R().repPreguntas(config(), pt), sg = R().REP_PREGUNTAS_SUGERIDAS[pt].filter(t => !propias.some(q => norm(q.texto) === norm(t)));
    const sugs = (n, tit) => '<div class="sug' + (tit ? ' mas"><span>' + tit + '</span>' : '">') + sg.slice(0, n).map(t => '<button type="button" class="rsm-chip" data-x="qs" data-t="' + esc(t) + '">+ ' + esc(t) + '</button>').join('') + '</div>', form = '<form class="rsm-add" data-q style="margin-top:12px"><input class="inp" maxlength="160" placeholder="Escribí una pregunta tuya" aria-label="Pregunta nueva"><button class="rsm-addb" aria-label="Agregar la pregunta">+</button></form>';
    V.qi = Math.max(0, Math.min(l.length - 1, V.qi));
    const cab = '<div class="pqh">' + (l.length && !V.edit ? anillo(l) : '') + '<h4>Tus preguntas<small>' + (l.length && !V.edit ? '<span class="pqc">' + hechasQ() + ' de ' + l.length + ' contestadas</span> · ' : '') + (pt === 'anual' ? (l.length && !V.edit ? 'las que querés contestarte todos los años' : 'Las que querés contestarte todos los años') : (l.length && !V.edit ? 'las mismas en cada revisión ' : 'Las mismas en cada revisión ') + (pt === 'semanal' ? 'de la semana' : 'del ' + NOMBRE[pt][0]) + ', para poder compararte') + '</small></h4>' + (l.length || V.edit ? '<button type="button" class="rsm-gb v" data-x="edit" aria-pressed="' + V.edit + '">' + (V.edit ? 'Listo' : 'Editar la lista') + '</button>' : '') + '</div>';
    let c;
    if (V.edit) c = '<div class="pqe">' + propias.map((q, i) => '<div class="f"><b>' + (i + 1) + '</b><input class="inp" data-w="qt" data-id="' + esc(q.id) + '" value="' + esc(unRenglon(q.texto)) + '" maxlength="160" aria-label="Pregunta ' + (i + 1) + '"><span class="bt"><button type="button" class="ib" data-x="qm" data-id="' + esc(q.id) + '" data-d="-1" aria-label="Subir"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="ib" data-x="qm" data-id="' + esc(q.id) + '" data-d="1" aria-label="Bajar"' + (i < propias.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="ib x" data-x="qx" data-id="' + esc(q.id) + '" aria-label="Quitar">×</button></span></div>').join('') + '</div>' + form + (sg.length ? sugs(9) : '') + '<p class="nt">Editar o quitar una pregunta no borra lo que ya contestaste: queda guardado con la pregunta como estaba ese día.</p>';
    else if (!l.length) c = '<p class="rsm-vacio">Todavía no tenés preguntas para esta revisión. Sumá una de estas o escribí la tuya.</p>' + sugs(9) + form;
    else {
      const q = l[V.qi], ac = R().repAnterior(pt, V.clave), an = leer(pt, ac), r = an && an.respuestas && an.respuestas[q.id];
      c = '<div class="pq1' + (l.length === 1 ? ' uno' : '') + '"><div class="pqi" role="group" aria-label="Tus preguntas">' + l.map((x, i) => '<button type="button" class="' + (contestada(x) ? 'ok' : '') + (i === V.qi ? ' ac" aria-current="true' : '') + '" data-x="qi" data-i="' + i + '"><b>' + (i + 1) + '</b><span><strong>' + esc(pregDe(x)) + '</strong><small>' + esc(vistazo(x)) + '</small></span></button>').join('') + '</div>'
        + '<div class="pqd' + (dir ? ' e' : '') + '"><div class="pqg">' + esc(pregDe(q)) + '</div><div class="pqhoja"><div class="cre" data-v="' + esc(q.texto) + '"><textarea class="ta" rows="4" data-w="qr" data-id="' + esc(q.id) + '" data-p="' + esc(pregDe(q)) + '" placeholder="Lo que te salga. No hace falta ordenarlo." aria-label="' + esc(pregDe(q)) + '">\n' + esc(q.texto) + '</textarea></div><div class="pie"><span class="pal">' + palabras(q.texto) + '</span><span class="gua">' + (contestada(q) ? 'Guardado' : 'Se guarda solo') + '</span></div></div>'
        + (q.ahora ? '<p class="antes">La contestaste cuando decía: «' + esc(unRenglon(q.pregunta)) + '»</p>' : '') + (r && String(r.texto || '').trim() ? '<div class="ayer"><b>En ' + esc(pt === 'semanal' ? 'la semana ' + +ac.slice(-2) : P().rpEtiqueta(pt, ac).toLowerCase()) + ' pusiste</b>' + esc(r.texto) + '</div>' : '') + '</div></div>' + (sg.length ? sugs(2, 'Sumar otra:') : '');
    }
    if (viejas.length) c += '<details class="pl"><summary>' + plural(viejas.length, 'respuesta', 'respuestas') + ' de preguntas que ya no hacés</summary>' + viejas.map(q => '<p class="nt"><b>' + esc(unRenglon(q.pregunta)) + '</b><br>' + esc(q.texto) + '</p>').join('') + '</details>';
    return cab + c;
  }
  const cardPreg = () => '<div class="hx rv pq' + (V.periodo === 'anual' ? ' an' : '') + '" data-h="preg">' + pregHtml() + '</div>';
  const fechaL = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear(); };
  function iaHtml() {
    const it = leer(), v = (it && it.veredicto) || {}, ia = v.ia || {}, hay = ia.estado === 'listo' && String(ia.texto || '').trim(), cf = v.conformidad;
    return (hay ? '<p class="vtx">' + esc(ia.texto) + '</p>' : '<p class="rsm-vacio">Todavía no lo pediste. Lee tus números y lo que escribiste en esta revisión.</p>') + (V.iaErr ? '<p class="rsm-vacio" role="alert" style="color:#FF8FA3">' + esc(V.iaErr) + '</p>' : '')
      + '<div class="act">' + (cf ? '<span class="conf">Estás de acuerdo · ' + fechaL(cf.el) + '</span>' : (hay ? '<button type="button" class="rsm-gb g" data-x="conf">Estoy de acuerdo</button>' : '') + '<button type="button" class="rsm-gb' + (hay ? '' : ' v') + '" data-x="ia"' + (V.iaBusy ? ' disabled' : '') + '>' + (V.iaBusy ? 'Escribiendo…' : hay ? 'Pedirlo de nuevo' : 'Pedir el veredicto') + '</button>' + (hay ? '<span>Si no coincidís, escribí el tuyo al lado. Se guardan los dos.</span>' : '')) + '</div>';
  }
  const cardIa = () => hx('#8B5CF6', 'Veredicto de la IA<span class="onda" aria-hidden="true">' + [0, 1, 2, 3, 4].map(i => '<i style="--i:' + i + '"></i>').join('') + '</span>', 'Con tus números y lo que escribiste acá', '<div data-h="ia">' + iaHtml() + '</div>');
  const cardMan = () => hx('#0FB9D6', 'Mi veredicto', 'Cómo te fue, en tus palabras', '<textarea class="ta" rows="4" data-w="man" aria-label="Mi veredicto" placeholder="Escribilo aunque coincidas con el de al lado">' + esc((((leer() || {}).veredicto || {}).manual || {}).texto || '') + '</textarea>', { k: 1 });
  const cardAgr = () => hx('#F5A623', 'De qué estás agradecido', '', '<textarea class="ta" rows="4" data-w="agr" aria-label="De qué estás agradecido">' + esc((leer() || {}).agradecimientos || '') + '</textarea>', { k: 2 });
  function cierreHtml() {
    const it = leer() || {}, np = promesasSig().length, na = lista(it, 'aprendizajes').length, v = it.veredicto || {}, nq = activas().length, q = hechasQ(), lmi = unRenglon(it.lmi || '').trim();
    const nl = [q > 0, np > 0, na > 0, !!lmi, !!(v.conformidad || (v.manual && String(v.manual.texto || '').trim()))].filter(Boolean).length, f = [['Preguntas contestadas', q + ' de ' + nq], ['Promesas para ' + sigNombre(), np + ' de 3'], ['Mantener · cambiar · probar', ['man', 'cam', 'pro'].map(k => listaK(k).length).join(' · ')], ['Aprendizajes', na], ['Lo más importante', esc(lmi) || '—']];
    return '<h4>Tu revisión tiene ' + nl + ' de 5 partes hechas</h4><div style="--ac:#00D4FF;margin:10px 0 0">' + leds(nl * 20, 25) + '</div><div class="rsm-closebar"><div class="rsm-sum">' + f.map(z => '<span>' + z[0] + '</span><b>' + z[1] + '</b>').join('') + '</div><div><button type="button" class="rsm-go" data-x="cerrar">' + (it.cerradaEl ? 'Guardar de nuevo' : V.periodo === 'anual' ? 'Cerrar la revisión de ' + V.clave : 'Cerrar el ' + NOMBRE[V.periodo][0]) + '</button><div class="rsm-done' + (it.cerradaEl ? ' show' : '') + '" aria-live="polite"><div class="t">' + (it.cerradaEl ? 'Revisión cerrada · ' + dm(it.cerradaEl) + (it.cerradaHora ? ' · ' + esc(it.cerradaHora) : '') : '') + '</div><p>Las promesas te esperan en la revisión siguiente.</p></div></div></div>';
  }
  function metasSigHtml() {   // lo marcado para el año que viene, al lado de la puerta
    const m = (leer() || {}).metas || {}, l = ['man', 'cam', 'pro'].flatMap(listaK).filter(x => m[x.id]);
    return l.length ? '<p>Marcaste para ' + (+V.clave + 1) + ': ' + yLista(l.map(x => '<b>' + esc(x.text) + '</b>')) + '. Cargalas como metas cuando armes el año.</p>' : '<p>Ahí ves el balance de cada meta, pasás lo que no llegó y armás las nuevas.</p>';
  }
  const lmiCampo = (M, v) => '<input class="inp" data-w="lmi" maxlength="120" placeholder="Una sola cosa" aria-label="Lo más importante del ' + NOMBRE[M.periodo][1] + '" value="' + esc(v) + '">';
  // Sin números (año guardado aparte) no hay secciones, pero lo ya decidido y prometido se tiene que ver igual.
  function decididoHtml(M) {
    const pr = propiasHtml(), lmi = unRenglon((leer() || {}).lmi || '');
    if (!pr && !lmi && !promesasSig().length && !['man', 'cam', 'pro'].some(k => listaK(k).length)) return '';
    return (pr ? hx('#0FB9D6', 'Lo que te habías prometido', 'La marca la ponés vos', '<div data-h="propias">' + pr + '</div>') : '') + s7() + (lmi ? hx('#0FB9D6', 'Lo más importante del ' + NOMBRE[M.periodo][1], '', lmiCampo(M, lmi)) : '');
  }
  const puertaAnual = () => V.periodo === 'anual' && typeof cierreAnualVentana === 'function' && cierreAnualVentana(hoyF()) === V.clave;
  function s8(M) {
    const an = M.periodo === 'anual', ag = M.cierre.yaTieneFecha || [], fin = ag.find(a => a.tipo === 'final'), lmi = unRenglon((leer() || {}).lmi || ''), tr = M.resumen.tramos, sig = +M.clave + 1;
    return cardPreg() + '<div class="g2">' + cardIa() + '<div>' + cardMan() + cardAgr() + '</div></div><div style="margin-top:14px">'
      + hx('#0FB9D6', 'Lo más importante del ' + NOMBRE[M.periodo][1], '', lmiCampo(M, lmi) + (fin ? '<div class="sug"><button type="button" class="rsm-chip" data-x="lmi" data-t="Rendir bien: ' + esc(fin.titulo) + '">' + esc(fin.titulo) + ' · ' + dm(fin.fecha) + '</button></div>' : '') + '<div class="rsm-sublbl">Ya tiene fecha</div>' + (ag.map(a => '<div class="rsm-ag"><b>' + dm(a.fecha) + '</b><span>' + esc(a.titulo) + '</span></div>').join('') || '<p class="rsm-vacio">No hay nada con fecha cargado para entonces.</p>'))
      + (puertaAnual() ? '<div class="hx rv por"><div><h4>Cerrar el año y armar el siguiente</h4><div data-h="metassig">' + metasSigHtml() + '</div><button type="button" class="rsm-gb l" style="font-size:15px;padding:11px 18px" data-x="anual">Cerrar ' + M.clave + ' y armar ' + sig + '</button></div><div class="n"><span>' + M.clave + '</span><span class="fl">' + [0, 1, 2, 3].map(i => '<i style="--i:' + i + '"></i>').join('') + '</span><b>' + sig + '</b></div></div>' : '')
      + hx('#00D4FF', '', '', '<div data-h="cierre">' + cierreHtml() + '</div>') + '</div>'
      + '<div class="rsm-notas"><h4>Cómo se calcula</h4><ol><li><b>Días que cuentan</b>: solo los que ya pasaron. Los días de descanso no entran y un hábito cuenta desde que lo empezaste.</li><li><b>Comparar</b>: si el dato no existía en el período anterior, o existía a medias, aparece «—» y no se compara.</li><li><b>Índice</b>: el del período promedia las tasas que tengan datos. El de cada día no incluye promesas, porque se marcan al cerrar.</li>'
      + (tr ? '<li><b>Mejor y peor tramo</b>: ' + tr.dias + ' días seguidos, según el índice de cada día.</li>' : '') + (M.periodo === 'mensual' ? '<li><b>El mes partido en dos</b>: se busca el día que más separa un antes y un después. Solo aparece si hay 12 puntos o más de diferencia y 7 días de cada lado.</li>' : '')
      + '<li><b>Finales</b>: los períodos con mesa no son iguales a los otros. Cuando la cantidad cambia, se avisa arriba.</li><li><b>Plata</b>: todo en pesos. Las cuotas del día 1 van aparte y mover plata entre cuentas no cambia nada. La tasa de ahorro y el presupuesto sí las cuentan.</li><li><b>Coincide, no causa</b>: hacen falta 10 días con los dos datos y 3 de cada lado.</li></ol></div>';
  }

  const HOSTS = { propias: propiasHtml, arr: arrHtml, apr: aprHtml, area: areaHtml, mcp: mcpHtml, prom: promHtml, preg: () => pregHtml(), ia: iaHtml, cierre: cierreHtml, metassig: metasSigHtml };
  function repinta() {
    if (!V.body) return;
    Array.from(arguments).forEach(n => V.body.querySelectorAll('.rvp [data-h="' + n + '"]').forEach(h => {
      const a = h.contains(document.activeElement) ? document.activeElement : null, sel = a && a.dataset.x ? '[data-x="' + a.dataset.x + '"]' + ['id', 'k', 'i', 'd'].map(k => (a.dataset[k] != null ? '[data-' + k + '="' + CSS.escape(a.dataset[k]) + '"]' : '')).join('') : '';
      h.innerHTML = HOSTS[n](); V.sucio.delete(n);
      const f = sel && h.querySelector(sel); if (f && !f.disabled) f.focus({ preventScroll: true });
    }));
    if ([...arguments].includes('preg')) pregCentrar();
    const b = V.body.querySelector('[data-x="apreg"]'); if (b) b.textContent = txPreg();
  }

  // ════ Armado ════
  const SEC = [[1, 'Resumen', 'Resumen', 'a', s1], [2, 'Indicadores', 'Indicadores por área', 'a', s2], [3, 'Evolución', 'Evolución', 'a', s3], [4, 'Compromisos', 'Compromisos y objetivos', 'b', s4], [5, 'Energía y foco', 'Energía y foco', 'b', s5], [6, 'Aprendizajes', 'Aprendizajes', 'b', s6], [7, 'Mantener y cambiar', 'Mantener, cambiar, probar', 'c', s7], [8, 'Preguntas y cierre', 'Preguntas y cierre', 'c', s8]];
  const subDe = M => ({ 1: 'Si leés una sola cosa, que sea esta', 2: M.etiqueta + ', contra ' + antC(M) + (M.periodo === 'mensual' ? ' y contra tus tres meses previos' : ' y tu mejor mes'), 3: { mensual: 'Día por día y semana por semana', trimestral: 'Semana por semana y mes por mes' }[M.periodo] || 'Mes por mes', 4: 'Lo que te propusiste y qué pasó', 5: 'Qué coincide con tus días buenos', 6: 'Qué se repitió y qué vas a hacer con eso', 7: 'Sugeridos desde tus datos. Editalos, borralos o sumá los tuyos', 8: M.periodo === 'anual' ? 'Lo que los números no contestan' : 'Lo que escribís vos' });
  const AVISO = '<div class="rvp-otro" data-otro role="status" hidden>También la editaste en tu otro equipo: ya se juntó lo de los dos.</div>';
  function head(M, pil) {
    return '<div class="cm-ov-head"><div class="cm-ov-eyebrow">Vida · Revisiones</div><div class="cm-ov-title">' + esc(M.etiqueta) + '</div><div class="rsm-sub" style="margin-left:0">Del ' + dm(M.rango.desde) + ' al ' + dm(M.rango.hasta) + ' · se compara con ' + esc(M.comparaCon.etiqueta.toLowerCase()) + (M.enCurso ? ', los mismos días' : '') + '</div></div><div class="pil">' + pil + '</div>' + AVISO;
  }
  const txPreg = () => (activas().length ? 'Tus preguntas: ' + hechasQ() + ' de ' + activas().length : 'Sumá tus preguntas');
  const bPreg = () => '<button type="button" class="rsm-pill q" data-x="apreg">' + txPreg() + '</button>';
  // Lo escrito a mano cuando no va el recorrido completo (sin números, recién empezado o la semanal).
  function textosHtml() {
    const it = leer(); if (!it || !R().repResumenItem(it).some(t => /^(textos|aprendizajes|veredicto)/.test(t))) return '';
    return cardArea() + cardApr() + '<div class="g2">' + cardIa() + '<div>' + cardMan() + cardAgr() + '</div></div>';
  }
  function cuerpo(M) {
    if (!M.resumen) return head(M, '') + hx('#F5A623', M.sinCargar ? 'Los números de ' + yLista(M.sinCargar.anios.map(String)) + ' todavía no están cargados' : 'Este período todavía no empezó', '', '<p class="rsm-vacio">' + (M.sinCargar ? 'Ese año está guardado aparte. Lo que escribas acá se guarda igual.' : 'La revisión se abre cuando pasen los primeros días.') + '</p>') + cardPreg() + (M.sinCargar ? decididoHtml(M) : '') + textosHtml();
    const n = M.diasPasados, cur = M.enCurso;
    if (cur && n < 10) {
      const pr = propiasHtml();
      return head(M, '<span class="rsm-pill live">En curso</span>' + bPreg()) + hx('#F5A623', '', '', '<div class="curso"><div class="rx"><svg viewBox="0 0 200 200" style="width:100%;height:100%" aria-hidden="true">' + Array.from({ length: 60 }, (_, i) => { const a = i / 60 * 6.283 - 1.571, on = i < Math.max(1, n / M.diasTotales * 60), c = Math.cos(a), s = Math.sin(a); return '<line class="rvp-tic" style="--i:' + i + (on ? ';filter:drop-shadow(0 0 5px #F5A623)' : '') + '" x1="' + (100 + 70 * c) + '" y1="' + (100 + 70 * s) + '" x2="' + (100 + 90 * c) + '" y2="' + (100 + 90 * s) + '" stroke="' + (on ? '#F5A623' : 'rgba(120,160,255,.18)') + '" stroke-width="4"/>'; }).join('') + '</svg><div class="c"><b>' + cu(n) + '</b><span>de ' + M.diasTotales + ' días</span></div></div><h4 class="hall" style="margin:20px 0 8px">' + (n === 1 ? 'Va 1 día' : 'Van ' + n + ' días') + ': todavía no hay nada que concluir</h4><p class="nt" style="margin:0 auto;max-width:520px">Desde el día 10 vas a ver cómo venís contra los mismos días del período anterior. La revisión completa se cierra al terminar, el ' + dm(M.rango.hasta) + '.</p></div>')
        + (pr ? hx('#0FB9D6', 'Lo que te prometiste para este ' + NOMBRE[M.periodo][0], 'La marca la ponés vos', '<div data-h="propias">' + pr + '</div>') : '') + cardPreg() + textosHtml();
    }
    const hay = M.resumen.serie.some(d => d.idx != null) || valor(M, 'estudio') || valor(M, 'entrenos') || valor(M, 'sueno') != null;
    if (!hay) {
      const pl = M.plata, g = pl && pl.gasto;
      return head(M, bPreg()) + hx('#0FB9D6', g ? 'De este período solo hay plata cargada' : 'De este período no hay nada registrado', '', g ? '<div class="fac"><div><span>Gasto</span><b>' + $k(pl.gasto) + '</b></div>' + (pl.cuotasDia1 ? '<div><span>Cuotas aparte</span><b>' + $k(pl.cuotasDia1) + '</b></div>' : '') + (pl.ahorro && pl.ahorro.ingresos ? '<div><span>Ingresos</span><b>' + $k(pl.ahorro.ingresos) + '</b></div>' : '') + (pl.ahorro && pl.ahorro.valor != null ? '<div><span>Tasa de ahorro</span><b>' + nf(pl.ahorro.valor) + '%</b></div>' : '') + '</div><p class="nt">Sirve para comparar, pero no alcanza para una revisión.</p>' : '<p class="rsm-vacio">Igual podés contestar tus preguntas.</p>') + cardPreg() + textosHtml();
    }
    const ex = M.resumen.finales.filter(f => f.rendido).length, exA = finalesDe(M.comparaCon.rango), an = M.periodo === 'anual';
    const pil = '<span class="rsm-pill' + (cur ? ' live' : '') + '">' + (cur ? 'En curso · van ' + n + ' de ' + M.diasTotales + ' días' : (an ? 'Año cerrado' : 'Período cerrado') + ' · ' + M.diasTotales + ' días') + '</span>' + (ex !== exA && !an ? '<span class="rsm-pill w">' + (ex ? plural(ex, 'final', 'finales') : 'Sin finales') + ' contra ' + exA + ' en ' + antC(M) + ': no son períodos iguales</span>' : '') + bPreg() + (puertaAnual() ? '<button type="button" class="rsm-gb l" data-x="anual" style="border-radius:99px">Cerrar el año y armar el siguiente</button>' : '');
    const sub = subDe(M), ss = SEC.map(s => [s, s[4](M)]).filter(x => x[1]);
    if (!ss.some(([s]) => s[0] === V.parte)) V.parte = 1;
    return head(M, pil) + '<nav class="rsm-toc nv" role="tablist" aria-label="Secciones de la revisión">' + ss.map(([s]) => '<button type="button" role="tab" id="rvp-t' + s[0] + '" aria-controls="rvp-s' + s[0] + '" aria-selected="' + (V.parte === s[0]) + '" class="' + (V.parte === s[0] ? 'on' : '') + '" data-x="go" data-k="' + s[0] + '"><b>0' + s[0] + '</b>' + s[1] + '</button>').join('') + '</nav><div class="rsm-tabs tabsm" role="tablist" aria-label="Partes de la revisión">' + [['a', 'Números'], ['b', 'Aprendido'], ['c', 'Lo que sigue']].map(t => '<button type="button" role="tab" class="' + (V.tab === t[0] ? 'on' : '') + '" aria-selected="' + (V.tab === t[0]) + '" data-x="tab" data-k="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>'
      + ss.map(([s, h]) => '<section class="rsm-sec' + (V.tab === s[3] ? ' vis' : '') + (V.parte === s[0] ? ' ver' : '') + '" data-t="' + s[3] + '" id="rvp-s' + s[0] + '" role="tabpanel" aria-labelledby="rvp-t' + s[0] + '"><div class="rsm-sh"><span class="sn">0' + s[0] + '</span><h3>' + s[2] + '</h3><small>' + esc(sub[s[0]]) + '</small></div><div data-s="' + s[0] + '">' + h + '</div></section>').join('');
  }
  const finalesDe = rg => ((S.sgc && S.sgc.finales) || []).filter(f => f && f.done && f.fecha >= rg.desde && f.fecha <= rg.hasta).length;
  function pintar(quietoTop) {
    parar(); const top = V.body.scrollTop;
    let h;
    try { V.M = modelo(V.periodo, V.clave); h = cuerpo(V.M); } catch (e) { console.error('[revision-periodo-vista]', e); V.M = null; h = '<div class="hx in"><p class="rsm-vacio">No se pudo armar la revisión. Probá de nuevo más tarde.</p></div>'; }
    V.body.innerHTML = cabecera(V.periodo, V.clave) + '<div class="rvp' + (quietoTop ? '' : ' cambia') + '">' + h + '</div>';
    centrarRiel(V.body); observar(V.body); reactores(); linea();
    V.body.scrollTop = quietoTop ? top : 0; V.firma = firma(); V.ajeno = V.propio = false;
  }
  function seccion(n) {   // vuelve a armar una sección con los números de ahora, sin mover el resto
    const e = V.body.querySelector('[data-s="' + n + '"]'); if (!e) return; V.M = modelo(V.periodo, V.clave);
    e.innerHTML = SEC[n - 1][4](V.M); e.querySelectorAll('.rv').forEach(z => z.classList.add('in')); letras(e);
  }

  // ════ Movimiento ════
  function parar() { V.paran.forEach(f => f()); V.paran = []; }
  function contar(e) { if (quieto()) return; const v = +e.dataset.cu, f = FM[e.dataset.f], t0 = performance.now(), paso = t => { const u = Math.min(1, (t - t0) / 1100), k = 1 - (1 - u) ** 4; if (!e.isConnected) return; e.textContent = f(u < 1 ? v * k : v); if (u < 1) requestAnimationFrame(paso); }; requestAnimationFrame(paso); }
  function letras(r) { r.querySelectorAll('.rvp .svg:not(.yr)').forEach(s => { const k = s.clientWidth / (s.viewBox.baseVal.width || 1); if (k && k < .85) s.style.setProperty('--tf', Math.min(19, 10.5 / k).toFixed(1) + 'px'); }); }
  function observar(r) {
    letras(r);
    const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); e.target.classList.add('in'); e.target.querySelectorAll('[data-cu]').forEach(contar); }), { root: r, rootMargin: '99999px 0px -6% 0px' });
    r.querySelectorAll('.rvp .rv:not(.in)').forEach(e => io.observe(e)); V.paran.push(() => io.disconnect());
  }
  function reactores() { V.body.querySelectorAll('canvas[data-rx]').forEach(cv => V.paran.push(reactor(cv, V.M))); }
  function reactor(cv, M) {
    const ctx = cv.getContext('2d'), v = M.resumen.serie, n = v.length, tr = M.resumen.tramos, tot = M.resumen.indice.valor, TAU = Math.PI * 2, A0 = -Math.PI / 2, rows = n > 200 ? 9 : 8, num = cv.parentElement.querySelector('[data-rxn]'), lab = cv.parentElement.querySelector('[data-rxl]'), RM = quieto(); let W = 0, dpr = 1, off = null, raf = 0, t0 = 0, ult = 0, vis = false, hv = -1;
    const en = (d, r) => d >= r.desde && d <= r.hasta, col = o => (o.idx == null ? null : tr && en(o.fecha, tr.mejor) ? [16, 224, 124] : tr && en(o.fecha, tr.peor) ? [255, 60, 98] : [0, 212, 255]);
    function base1(g, k, Rr) {
      const r0 = Rr * .55, r1 = Rr * .86, st = (r1 - r0) / rows, gap = n > 200 ? .12 : .2;
      for (let i = 0; i < n; i++) { const a = A0 + i / n * TAU, b = a + TAU / n * (1 - gap), c = col(v[i]), u = Math.max(0, Math.min(1, k * 1.7 - i / n * .7)), lit = c ? v[i].idx / 100 * rows * u : 0; for (let j = 0; j < rows; j++) { const on = j < lit; g.beginPath(); g.arc(Rr, Rr, r0 + (j + .5) * st, a, b); g.lineWidth = st * .66; g.strokeStyle = on ? 'rgba(' + c + ',' + (.42 + .58 * j / rows) + ')' : 'rgba(110,160,230,.09)'; g.stroke(); } }
      g.font = '600 ' + Math.max(10, Rr * .062) + 'px Geist, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const mk = n > 40 ? R().repMeses(M.rango).map(m => [v.findIndex(o => o.fecha.startsWith(m)), m3(m), new Date(+m.slice(0, 4), +m.slice(5), 0).getDate()]) : v.map((o, i) => [i, +o.fecha.slice(8), 1]).filter(z => z[1] === 1 || (z[1] % 5 === 0 && z[1] < 31));
      mk.forEach(z => { const a = A0 + (z[0] + z[2] / 2) / n * TAU; g.fillStyle = 'rgba(190,212,235,.95)'; g.fillText(z[1], Rr + Math.cos(a) * Rr * .925, Rr + Math.sin(a) * Rr * .925); if (n > 40) { const q = A0 + z[0] / n * TAU; g.beginPath(); g.moveTo(Rr + Math.cos(q) * r0 * .97, Rr + Math.sin(q) * r0 * .97); g.lineTo(Rr + Math.cos(q) * r1 * 1.02, Rr + Math.sin(q) * r1 * 1.02); g.lineWidth = 1; g.strokeStyle = 'rgba(160,220,255,.35)'; g.stroke(); } });
    }
    const medir = () => { const w = cv.clientWidth; if (!w) return false; if (w !== W) { W = w; dpr = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = W * dpr; off = null; } return true; };
    function dib(t) {
      if (!medir()) return; const s = RM ? 9 : (t - t0) / 1000, k = Math.min(1, s / 1.5), Rr = W / 2; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, W);
      const p = .5 + .5 * Math.sin(s * 1.5), hal = ctx.createRadialGradient(Rr, Rr, 0, Rr, Rr, Rr * .95); hal.addColorStop(0, 'rgba(0,212,255,' + (.2 + .1 * p) + ')'); hal.addColorStop(.5, 'rgba(0,150,220,.07)'); hal.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = hal; ctx.fillRect(0, 0, W, W);
      ctx.save(); ctx.shadowColor = 'rgba(0,212,255,.65)'; ctx.shadowBlur = k < 1 ? 0 : 7; if (k < 1) base1(ctx, k, Rr); else { if (!off) { off = document.createElement('canvas'); off.width = off.height = W * dpr; const g = off.getContext('2d'); g.scale(dpr, dpr); base1(g, 1, Rr); } ctx.drawImage(off, 0, 0, W, W); } ctx.restore();
      const an = (r, w, c, l, sp) => { ctx.save(); ctx.translate(Rr, Rr); ctx.rotate(s * sp); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.setLineDash(l); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); ctx.restore(); };
      an(Rr * .985, 1.4, 'rgba(0,212,255,.55)', [Rr * .5, Rr * .13, 3, 5], .09); an(Rr * .505, 1.2, 'rgba(120,225,255,.6)', [2, 6], -.13); an(Rr * .47, 2.4, 'rgba(0,212,255,.6)', [Rr * .34, Rr * .4], .32);
      if (!RM && ctx.createConicGradient) { const g = ctx.createConicGradient(A0 + s * .7, Rr, Rr); g.addColorStop(0, 'rgba(120,235,255,0)'); g.addColorStop(.84, 'rgba(120,235,255,0)'); g.addColorStop(1, 'rgba(150,240,255,.34)'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); ctx.arc(Rr, Rr, Rr * .87, 0, TAU); ctx.arc(Rr, Rr, Rr * .54, 0, TAU, true); ctx.fillStyle = g; ctx.fill(); ctx.restore(); }
      if (hv >= 0) { const a = A0 + (hv + .44) / n * TAU; ctx.beginPath(); ctx.arc(Rr, Rr, Rr * .705, a - Math.max(.02, 3.1 / n), a + Math.max(.02, 3.1 / n)); ctx.lineWidth = Rr * .33; ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.stroke(); }
    }
    const loop = t => { raf = 0; if (!cv.isConnected || !vis || document.hidden) return; if (!t0) t0 = t; if (t - ult > 32) { ult = t; dib(t); } raf = requestAnimationFrame(loop); }, kick = () => { if (RM) return dib(0); if (!raf) raf = requestAnimationFrame(loop); };
    const io = new IntersectionObserver(e => { vis = e[0].isIntersecting; if (vis) kick(); }); io.observe(cv);
    const vi = () => { if (!document.hidden && vis) kick(); }, rs = () => { if (vis) kick(); }; document.addEventListener('visibilitychange', vi); addEventListener('resize', rs);
    const sale = () => { hv = -1; num.textContent = tot; lab.textContent = 'de 100'; if (RM) dib(0); };
    const mv = e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2, r = Math.hypot(x, y) / (b.width / 2), i = r > .5 && r < 1 ? Math.floor(((Math.atan2(y, x) - A0 + TAU) % TAU) / TAU * n) : -1; if (i === hv) return; if (i < 0) return sale(); hv = i; const o = v[i]; num.textContent = o.idx == null ? '—' : o.idx; lab.textContent = DSEM[fe(o.fecha).getDay()] + ' ' + dm(o.fecha); if (RM) dib(0); };
    cv.addEventListener('pointermove', mv); cv.addEventListener('pointerdown', mv); cv.addEventListener('pointerleave', sale);
    return () => { vis = false; io.disconnect(); cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vi); removeEventListener('resize', rs); };
  }
  function linea() {   // el punto que sigue al dedo o al mouse
    const c = V.body.querySelector('.lin'), sv = c && c.querySelector('[data-lin]'); if (!sv || !V.pt) return;
    const tip = c.querySelector('.tip'), g = sv.querySelector('[data-cr]'), ln = g.querySelector('line'), ci = g.querySelector('circle'), pt = V.pt, W = V.W, f = METS[V.met][1];
    const mv = e => { const b = sv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, q = pt.reduce((m, z) => (Math.abs(z[0] - x) < Math.abs(m[0] - x) ? z : m)); g.style.opacity = 1; ln.setAttribute('x1', q[0]); ln.setAttribute('x2', q[0]); ci.setAttribute('cx', q[0]); ci.setAttribute('cy', q[1]); tip.innerHTML = '<b>' + f(q[2].v) + '</b>' + q[2].l; tip.style.opacity = 1; const px = q[0] / W * b.width; tip.style.transform = 'translate(' + Math.max(0, Math.min(b.width - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px,' + Math.max(0, q[1] / W * b.width - 66) + 'px)'; };
    sv.onpointermove = mv; sv.onpointerdown = mv; sv.onpointerleave = () => { g.style.opacity = 0; tip.style.opacity = 0; };
  }
  // En la compu el índice numerado son pestañas: se ve una parte por vez (el celular usa sus tres pestañas, .tabsm).
  function irParte(n) {
    const sec = V.body.querySelector('#rvp-s' + n), toc = V.body.querySelector('.rsm-toc.nv'); if (!sec || !toc) return;
    V.parte = n;
    toc.querySelectorAll('button').forEach(z => { const on = +z.dataset.k === n; z.classList.toggle('on', on); z.setAttribute('aria-selected', String(on)); });
    V.body.querySelectorAll('.rsm-sec[data-t]').forEach(s => s.classList.toggle('ver', s === sec));
    letras(sec);   // oculta no tenía medidas: la letra de los gráficos se ajusta al mostrarla
    // el índice sigue a la vista: si se venía desde más abajo, se vuelve al comienzo de la parte
    const d = sec.getBoundingClientRect().top - toc.getBoundingClientRect().bottom - 8;
    if (toc.offsetParent && d < 0) V.body.scrollTop += d;
  }
  const mensaje = t => { if (typeof showToast === 'function') showToast(t); };

  // ════ Acciones ════
  const proxLunes = () => { let f = hoyF(); while (fe(f).getDay() !== 1) f = mas(f, 1); return f; };
  function accion(b) {
    const a = b.dataset.x, k = b.dataset.k, id = b.dataset.id;
    if (a === 'mas') { const d = b.previousElementSibling, ab = d.hidden; d.hidden = !ab; b.setAttribute('aria-expanded', ab); b.textContent = ab ? 'Ver menos' : '+ ' + d.children.length + ' más: ' + b.dataset.n; return; }
    if (a === 'go') return irParte(+k);
    if (a === 'hist') { const h = V.body.querySelector('.hist'), ab = !h.classList.contains('ab'); if (ab) h.firstElementChild.innerHTML = histHtml(); h.classList.toggle('ab', ab); b.setAttribute('aria-expanded', ab); if (!ab) setTimeout(() => { if (!h.classList.contains('ab')) h.firstElementChild.innerHTML = ''; }, 450); return; }
    if (a === 'tab') { V.tab = k; V.body.querySelectorAll('.tabsm button').forEach(z => { z.classList.toggle('on', z === b); z.setAttribute('aria-selected', z === b); }); V.body.querySelectorAll('.rsm-sec[data-t]').forEach(s => s.classList.toggle('vis', s.dataset.t === k)); letras(V.body); const t = V.body.querySelector('.tabsm'), v = V.body.querySelector('.rsm-sec.vis'), y0 = V.body.getBoundingClientRect().top; if (v && t.getBoundingClientRect().top - y0 < 12) V.body.scrollTop += v.getBoundingClientRect().top - y0 - 74; return; }
    if (a === 'apreg') { const t = V.body.querySelector('.tabsm [data-k="c"]'); if (chico() && t) accion(t); else irParte(8); const p = V.body.querySelector('[data-h="preg"]'); if (p) p.scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'center' }); return; }
    if (a === 'met') { V.met = k; V.body.querySelectorAll('.chs button').forEach(z => { z.classList.toggle('on', z === b); z.setAttribute('aria-pressed', z === b); }); const c = V.body.querySelector('.lin'), h = c.closest('.hx'); c.innerHTML = lineaSvg(V.M); h.classList.remove('in'); void h.offsetWidth; h.classList.add('in'); linea(); return; }
    volcar();   // lo que se estaba escribiendo se guarda antes de cualquier cambio
    if (a === 'tipo') return abrir(k, null, true);
    if (a === 'ir') { if (k) abrir(V.periodo, k, true); return; }
    if (a === 'abrir') return abrir(b.dataset.t, k, true);
    if (a === 'anual') { const ov = V.ov; if (ov) CMOverlay.close(ov); if (typeof cierreAnualIr === 'function') cierreAnualIr(); return; }
    if (a === 'llevar') {
      const t = b.dataset.t, nid = 'l_' + k + '_' + norm(t).replace(/\s+/g, '-').slice(0, 60);
      cambiar(it => { const l = it[CAMPO[k]] = lista(it, CAMPO[k]); if (l.some(x => x.id === nid || norm(x.text) === norm(t))) return false; l.push({ id: nid, text: t, why: b.dataset.y || '', from: '' }); });
      V.body.querySelectorAll('[data-x="llevar"][data-t="' + CSS.escape(t) + '"]').forEach(z => { z.textContent = 'Está en ' + KT[k]; z.disabled = true; z.classList.add('ya'); }); repinta('mcp', 'cierre'); mensaje('Sumado a ' + KT[k]); return;
    }
    if (a === 'prom') {
      const sc = sigClave(), l = promesasSig(), ya = l.some(p => p.id === id), kk = deK(id);
      if (!ya && l.length >= 3) return mensaje('Ya hay 3: sacá una');
      if (!ya && !kk) return;
      const x = kk && listaK(kk).find(z => z.id === id);
      if (!ya && !x.text.trim()) return mensaje('Primero escribí qué es');
      if (!ya) tocar(V.periodo, V.clave, it => { asegurar(it, kk, id); });
      tocar(V.periodo, sc, it => { it.promesas = ya ? lista(it, 'promesas').filter(p => p.id !== id) : lista(it, 'promesas').concat({ id, text: x.text.trim(), done: false, de: clavePares(V.periodo, V.clave) }); });
      guardar(); repinta('mcp', 'prom', 'cierre'); return;
    }
    if (a === 'meta') { const kk = deK(id); if (kk) cambiar(it => { asegurar(it, kk, id); it.metas = Object.assign({}, it.metas); if (it.metas[id]) delete it.metas[id]; else it.metas[id] = true; }); repinta('mcp', 'metassig'); return; }
    if (a === 'lun') { const kk = deK(id), x = kk && listaK(kk).find(z => z.id === id); if (x) metaLunes(kk, x); return; }
    if (a === 'mx') {
      cambiar(it => { ['man', 'cam', 'pro'].forEach(z => { if (Array.isArray(it[CAMPO[z]])) it[CAMPO[z]] = it[CAMPO[z]].filter(t => t.id !== id); }); if (['man', 'cam', 'pro'].some(z => sugerida(z, id))) it.descartados = Object.assign({}, it.descartados, { [id]: true }); });
      if (promesasSig().some(p => p.id === id)) { tocar(V.periodo, sigClave(), it => { it.promesas = it.promesas.filter(p => p.id !== id); }); guardar(); }
      repinta('mcp', 'prom', 'metassig', 'cierre'); return;
    }
    if (a === 'tg') { const on = b.getAttribute('aria-pressed') !== 'true'; cambiar(it => { const p = lista(it, 'promesas').find(x => x.id === id); if (!p) return false; p.done = on; p.resuelta = true; }); repinta('propias'); return; }
    if (a === 'arr') return arrastre(k, b.dataset.t);
    if (a === 'apr+') { const nid = uid(); cambiar(it => { it.aprendizajes.push({ id: nid, seccion: secDe(V.area), error: '', aprendizaje: '', propuesta: '', convertidoA: null }); }); repinta('apr', 'cierre'); const t = V.body.querySelector('.fch[data-f="' + CSS.escape(nid) + '"] textarea'); if (t) t.focus(); return; }
    if (a === 'aprx') { const f = lista(leer(), 'aprendizajes').find(z => z.id === id); if (f && (f.error || f.aprendizaje || f.propuesta) && b.textContent !== '¿Seguro?') { b.textContent = '¿Seguro?'; return; } cambiar(it => { it.aprendizajes = it.aprendizajes.filter(z => z.id !== id); }); repinta('apr', 'cierre'); return; }
    if (a === 'conv') {
      let r = null; const ok = cambiar(it => { r = R().repConvertirFila(_prData(), it, it.aprendizajes.find(x => x.id === id), k, 'Revisión ' + etiqueta(V.periodo, V.clave), uid); if (r.error) return false; });
      if (r && r.error) return mensaje('Primero escribí qué vas a hacer distinto'); if (ok) { repinta('apr'); mensaje(r.creado ? (r.tipo === 'principio' ? 'Principio creado' : 'Objetivo creado') : 'Ya estaba convertido'); } return;
    }
    if (a === 'area') { V.area = k; repinta('area'); return; }
    if (a === 'pista') { const s = secDe(V.area), c = k === 'est' ? 'estancamientos' : 'deterioro', t = b.dataset.t; cambiar(it => { if (it[c][s].includes(t)) return false; it[c][s] = (it[c][s] ? it[c][s] + '\n' : '') + t; }); repinta('area'); return; }
    if (a === 'edit') { V.edit = !V.edit; repinta('preg', 'cierre'); return; }
    if (a === 'qi') { V.qi = +b.dataset.i; V.body.querySelectorAll('[data-h="preg"]').forEach(h => { h.innerHTML = pregHtml(1); }); const f = V.body.querySelector('[data-h="preg"] .pqi .ac'); if (f) f.focus({ preventScroll: true }); pregCentrar(); return; }
    if (a === 'qm') { if (R().repPreguntaMover(preguntasS(), V.periodo, id, +b.dataset.d)) { guardar(); repinta('preg'); const n = V.body.querySelector('[data-x="qm"][data-id="' + CSS.escape(id) + '"]:not([disabled])'); if (document.activeElement === document.body && n) n.focus({ preventScroll: true }); } return; }
    if (a === 'qx') { const con = ((leer() || {}).respuestas || {})[id]; if (R().repPreguntaQuitar(preguntasS(), id)) guardar(); repinta('preg', 'cierre'); if (con && String(con.texto || '').trim()) mensaje('Sacada. Tu respuesta quedó guardada'); return; }
    if (a === 'qs') return sumarPregunta(b.dataset.t);
    if (a === 'conf') { cambiar(it => { const v = it.veredicto; if (v.ia.estado !== 'listo' || !String(v.ia.texto || '').trim() || v.conformidad) return false; v.conformidad = { el: new Date().toISOString(), periodo: V.periodo, clave: V.clave }; }); repinta('ia', 'cierre'); return; }
    if (a === 'ia') return pedirIa(b);
    if (a === 'lmi') { cambiar(it => { it.lmi = b.dataset.t; }); V.body.querySelectorAll('[data-w="lmi"]').forEach(alDia); repinta('cierre'); return; }
    if (a === 'cerrar') {
      const n = new Date(), l = Object.fromEntries(['man', 'cam', 'pro'].map(z => [z, listaK(z)]));
      cambiar(it => { ['man', 'cam', 'pro'].forEach(z => { l[z].forEach(x => { if (x.text.trim()) asegurar(it, z, x.id); }); }); it.cerradaEl = hoyF(); it.cerradaHora = pad(n.getHours()) + ':' + pad(n.getMinutes()); });
      V.listas[V.periodo] = null; repinta('mcp', 'cierre'); refrescarTop(); mensaje('Revisión guardada');
    }
  }
  function refrescarTop() { const t = V.body.querySelector('.rvp-top'); if (t) { t.outerHTML = cabecera(V.periodo, V.clave); centrarRiel(V.body); } }
  function sumarPregunta(t) {
    const p = R().repPreguntaAgregar(preguntasS(), V.periodo, t, uid()); if (!p) { mensaje('Esa pregunta ya está'); return false; }
    guardar(); if (!V.edit) V.qi = activas().findIndex(q => q.id === p.id); repinta('preg', 'cierre'); return true;
  }
  function metaLunes(k, x) {   // una meta común en el próximo lunes; no duplica
    const f = proxLunes(), txt = x.text.trim(); if (!txt) return; if (!S.goals) S.goals = {};
    const dia = S.goals[f] = Array.isArray(S.goals[f]) ? S.goals[f] : []; let g = dia.find(z => z && !z.archived && norm(z.text) === norm(txt));
    if (!g) { g = { id: uid(), text: txt, done: false, priority: (typeof GOAL_QUAD_PRIO !== 'undefined' && GOAL_QUAD_PRIO.ni) || 'low', q: 'ni', time: null }; dia.push(g); }
    cambiar(it => { asegurar(it, k, x.id); it.lunes = Object.assign({}, it.lunes, { [x.id]: { date: f, id: g.id } }); }); repinta('mcp'); mensaje('Meta puesta el lunes ' + dm(f));
  }
  function arrastre(k, texto) {   // «DEBO del lunes» la crea; «Soltarla» la saca de hoy en adelante (el pasado no se toca)
    if (k === 'lun') { const f = proxLunes(), ya = ((S.goals || {})[f] || []).filter(g => g && g.debo && !g.archived); if (ya.length >= 3 && !ya.some(g => norm(g.text) === norm(texto))) return mensaje('Ese día ya tiene 3 DEBO'); if (typeof foSincronizarDebo === 'function') foSincronizarDebo(S, f, [{ texto, hora: '', goalId: '' }], [], uid); }
    else { const hoy = hoyF(); Object.keys(S.goals || {}).forEach(f => { if (f >= hoy) (S.goals[f] || []).forEach(g => { if (g && !g.done && !g.repId && norm(g.text) === norm(texto)) g.archived = true; }); }); }
    cambiar(it => { it.arrastre = Object.assign({}, it.arrastre, { [norm(texto)]: k }); }); repinta('arr');
  }
  async function pedirIa(b) {
    if (V.iaBusy || !window.Consejero) return;
    const p = V.periodo, c = V.clave, it0 = R().repItemCompletar(JSON.parse(JSON.stringify(leer() || {})), p, c); if (it0.veredicto.conformidad) return;
    if (String(it0.veredicto.ia.texto || '').trim() && b.textContent !== '¿Reemplazarlo?') { b.textContent = '¿Reemplazarlo?'; return; }
    V.iaBusy = true; V.iaErr = ''; repinta('ia'); let r;
    try { r = await Consejero.generarVeredicto({ resumen: ReportesVista.resumenIA(p, c), textos: ReportesVista.textosParaIA(it0) }); } catch (e) { r = { ok: false, error: 'No se pudo pedir el veredicto. Probá de nuevo.' }; }
    V.iaBusy = false;
    if (!V.body) return;
    if (V.periodo !== p || V.clave !== c) return repinta('ia');   // mientras tanto se abrió otra: no se escribe en la equivocada, pero su botón vuelve a servir
    if (r.ok) { if (!cambiar(it => { if (it.veredicto.conformidad || (it.veredicto.ia.texto || '') !== (it0.veredicto.ia.texto || '')) return false; it.veredicto.ia = { estado: 'listo', texto: r.texto, el: new Date().toISOString() }; })) V.iaErr = 'No se guardó: en tu otro equipo ya había quedado otro veredicto.'; } else V.iaErr = r.error;
    repinta('ia', 'cierre');
  }

  function eventos(body) {
    if (body.dataset.rvpEv) return; body.dataset.rvpEv = '1';
    const mio = t => t && t.closest && t.closest('.rvp') && body === V.body;
    body.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-x]'); if (b && mio(b) && !b.disabled) accion(b); });
    body.addEventListener('focusin', e => { const t = e.target; if (mio(t) && t.dataset.w === 'qt' && !t._previa) { const p = (config().preguntas || []).find(q => q && q.id === t.dataset.id); if (p) { const visto = t._base != null ? t._base : t.defaultValue; t._previa = Object.assign({}, p, { texto: unRenglon(p.texto) === visto ? p.texto : visto }); } } });
    body.addEventListener('input', e => {
      const t = e.target; if (!mio(t) || !t.dataset.w || t.tagName === 'SELECT') return; encolar(t);
      const w = t.dataset.w;
      if (w === 'qr') pregPie(t, 'Guardando…');
      if (w === 'ed') { const i = promesasSig().findIndex(p => p.id === t.dataset.id), s = i >= 0 && V.body.querySelectorAll('[data-h="prom"] .rsm-pl .t')[i]; if (s) s.textContent = t.value; }
      if (w === 'est' || w === 'det') { const i = V.body.querySelector('.ata .on i'); if (i) i.classList.toggle('h', [...V.body.querySelectorAll('[data-w="est"],[data-w="det"]')].some(x => x.value.trim())); }
    });
    body.addEventListener('change', e => {
      const t = e.target; if (!mio(t)) return;
      if (t.dataset.w === 'aprs') { volcar(); cambiar(it => { const f = it.aprendizajes.find(x => x.id === t.dataset.id); if (!f) return false; f.seccion = t.value; }); return; }
      if (t.dataset.liq) { const id = t.dataset.liq; ReportesVista.liquida(id, t.checked); V.firma = firma(); seccion(2); const n = V.body.querySelector('[data-liq="' + CSS.escape(id) + '"]'); if (n) { n.closest('details').open = true; n.focus({ preventScroll: true }); } }
    });
    body.addEventListener('focusout', e => {
      const t = e.target; if (!mio(t) || !t.dataset.w) return; volcar();
      setTimeout(() => { if (!V.body) return; alDia(t); [...V.sucio].forEach(n => { if (!escribiendoEn(n)) repinta(n); }); const h = document.activeElement; if (['qr', 'man', 'lmi'].includes(t.dataset.w) && !(h && h.closest && h.closest('[data-h="cierre"]'))) repinta('cierre'); if (t.dataset.w === 'qr') pregAlDia(); }, 0);
    });
    body.addEventListener('submit', e => {   // en captura: la semanal también escucha sus formularios en este mismo cuerpo
      const f = e.target; if (!mio(f)) return; e.preventDefault(); e.stopPropagation(); volcar();
      const i = f.querySelector('input'), v = i.value.trim(); if (!v) return;
      if (f.dataset.q != null) { if (sumarPregunta(v)) { const n = V.body.querySelector('[data-h="preg"] form[data-q] input'); if (n) n.focus({ preventScroll: true }); } return; }
      const k = f.dataset.k; cambiar(it => { (it[CAMPO[k]] = lista(it, CAMPO[k])).push({ id: uid(), text: v, why: 'Lo agregaste vos.', from: '' }); }); repinta('mcp', 'cierre'); const n = V.body.querySelector('form.rsm-add[data-k="' + k + '"] input'); if (n) n.focus({ preventScroll: true });
    }, true);
  }
  document.addEventListener('keydown', e => {   // ← y → cambian de período, salvo que se esté escribiendo
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !V.body || editable(document.activeElement)) return;
    const vs = document.querySelectorAll('.cm-overlay.show, .modal-overlay.open'); if (vs[vs.length - 1] !== V.ov) return;
    const b = V.body.querySelectorAll('.rvp-top .riel > [data-x="ir"]')[e.key === 'ArrowLeft' ? 0 : 1]; if (b && !b.disabled) { e.preventDefault(); accion(b); }
  });
  const salir = () => { if (!V.body) return; volcar(); if (typeof _fbFlush === 'function') _fbFlush(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) salir(); });
  window.addEventListener('pagehide', salir);
  let _ch = null; window.addEventListener('resize', () => { const c = chico(); if (_ch !== null && c !== _ch && V.body && esPeriodo(V.periodo) && !editable(document.activeElement)) { volcar(); pintar(true); } _ch = c; });

  // ════ Abrir y cerrar ════
  // El que está en curso, si ya lleva 10 días; si no, el último que terminó.
  function claveDefecto(p) {
    const hoy = hoyF(), act = R().repClaveDe(p, hoy), rg = R().repRango(p, act); if (R().repDiasEntre(rg.desde, hoy) + 1 >= 10 || rg.hasta === hoy) return act;
    const ant = R().repAnterior(p, act); return periodosDe(p).some(x => x.clave === ant) ? ant : act;
  }
  function reset(p, c) { V.periodo = p; V.clave = c; V.parte = 1; V.qi = 0; V.edit = false; V.iaErr = ''; V.toque = false; V.sucio.clear(); }
  function vigilar() { clearInterval(V.timer); V.timer = setInterval(mirarOtroEquipo, 2000); }
  function abrir(p, c, desdeAca) {
    if (typeof CMOverlay === 'undefined' || !P() || !R()) return mensaje('Las revisiones no están disponibles');
    if (!p) p = 'mensual'; volcar();
    const vieja = V.body ? V.ov : null, foco = vieja ? V.foco : document.activeElement;
    if (!desdeAca) V.listas = {};
    if (p === 'semanal') { if (vieja && vieja.id === 'ov-revision-semana') V.body = null; RevisionSemanalVista.abrir(c || null); } else {
      if (c && R().repRango(p, c).desde > hoyF()) c = null;
      parar(); reset(p, c || claveDefecto(p));
      const { overlay, body } = CMOverlay.build({ id: 'ov-revision-periodo', accent: '#00D4FF', onClose: alCerrar });
      V.ov = overlay; V.body = body; eventos(body); overlay.classList.toggle('rvp-ya', !!vieja);
      if (!vieja || vieja !== overlay) document.body.appendChild(overlay);
      pintar(); CMOverlay.open(overlay); centrarRiel(body); vigilar();
    }
    V.foco = foco;
    if (vieja && vieja !== V.ov) { vieja.classList.add('rvp-ya'); CMOverlay.close(vieja); }
    const t = V.body && V.body.querySelector(desdeAca && desdeAca !== 'riel' && c ? '.rvp-top .tr .on' : '.rvp-top .esc .on'); if (t) t.focus({ preventScroll: true });
  }
  function alCerrar(ov) {
    if (V.ov !== ov) return;   // se cambió de ventana: la otra sigue abierta
    volcar(); parar(); clearInterval(V.timer); V.body = null; V.ov = null; V.M = null; V.listas = {}; if (typeof _rvDevolverFoco === 'function') _rvDevolverFoco(V.foco);
  }

  // ── lo que usa la semanal ──
  function semanalMonta(overlay, body, clave) {   // después de dibujar: sus eventos, su reloj y qué ítem está abierto
    const misma = V.body === body && V.clave === clave && V.periodo === 'semanal';
    if (!misma) { parar(); if (!V.body) V.foco = document.activeElement; reset('semanal', clave); V.M = null; }
    V.ov = overlay; V.body = body; eventos(body); overlay.classList.remove('rvp-ya'); V.firma = firma(); V.ajeno = V.propio = false; vigilar(); centrarRiel(body); parar(); observar(body);
  }
  function semanalTextos(clave) {   // lo que se escribió en el viejo reporte de esa semana: se sigue viendo y editando
    volcar(); const p = V.periodo, c = V.clave, M = V.M; V.periodo = 'semanal'; V.clave = clave; V.M = null; let h = '';
    try { const it = leer(), hay = R().repItemTieneContenido(it), q = R().repPreguntas(config(), 'semanal').length; if (hay || q) h = '<div class="rvp rvp-viejos">' + AVISO + '<div class="rsm-sh"><h3>Lo que escribiste en Reportes</h3><small>De esa misma semana. Se sigue guardando solo</small></div>' + (q || (it && it.respuestas) ? cardPreg() : '') + textosHtml() + '</div>'; } finally { V.periodo = p; V.clave = c; V.M = M; }
    return h;
  }
  window.RevisionPeriodo = { abrir, cabecera, modelo, semanalMonta, semanalTextos, alCerrar, volcar };
})();
