/* Registro de rendimiento silencioso (diagnóstico de lentitud, 21/12/2026).
   En el navegador real mide dónde se traba la app y cada 2 minutos sube un resumen a appdata/perf_<equipo>_<ts>
   (doc aparte: no toca lifedash_v2 ni el sync). No dibuja nada. Se apaga solo después de FIN.
   Mide: cuadros largos (Long Animation Frames, con el script culpable), demora de cada clic/tecla (Event Timing),
   cuadros por segundo, memoria, nodos y animaciones vivas. Sin datos personales: solo nombres de archivo/función y selectores. */
(function () {
  'use strict';
  const FIN = new Date('2026-12-29T00:00:00-03:00').getTime();
  const VENTANA = 120000;
  if (Date.now() > FIN || typeof PerformanceObserver === 'undefined') return;

  const equipo = /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : /Android/.test(navigator.userAgent) ? 'android' : 'pc';
  const version = (() => { const s = document.querySelector('script[src*="app.js"]'); return s ? (s.getAttribute('src').split('v=')[1] || '') : ''; })();
  let w = nueva();
  function nueva() { return { ini: Date.now(), visibleMs: 0, cuadros: 0, loaf: { n: 0, ms: 0, bloqueo: 0, estilos: 0 }, scripts: {}, peores: [], eventos: {}, tabs: {}, errores: [] }; }
  // Errores (tarjetas en blanco, 21/12): mensaje + archivo:línea, sin datos. Los primeros 10 de cada ventana.
  const anotarError = t => { if (w.errores.length < 10) w.errores.push(String(t).slice(0, 240)); };
  addEventListener('error', e => anotarError((e.message || 'error') + ' @ ' + corto(e.filename) + ':' + e.lineno + ':' + e.colno + ' | ' + String(e.error && e.error.stack || '').split('\n').slice(1, 4).map(s => s.trim()).join(' < ')));
  addEventListener('unhandledrejection', e => anotarError('promesa: ' + String(e.reason && (e.reason.message || e.reason) || '?')));
  const ceOrig = console.error;
  console.error = function () { try { anotarError('console: ' + [...arguments].map(a => a && a.message ? a.message : String(a)).join(' ')); } catch (x) {} return ceOrig.apply(this, arguments); };

  // pestaña activa: se lee de body[data-sec] (lo marca app.js al cambiar de sección), sin buscar en el DOM en cada cuadro
  const tab = () => document.body.dataset.sec || 'jarvis';
  const sel = el => { if (!el || !el.tagName) return '?'; const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (c ? '.' + c : ''); };
  const corto = u => String(u || '').split('/').pop().split('?')[0] || '(inline)';

  try {
    new PerformanceObserver(l => {
      if (document.hidden) return;
      for (const e of l.getEntries()) {
        w.loaf.n++; w.loaf.ms += e.duration; w.loaf.bloqueo += e.blockingDuration || 0;
        const est = e.styleAndLayoutStart ? (e.startTime + e.duration - e.styleAndLayoutStart) : 0; w.loaf.estilos += est;
        const sc = (e.scripts || []).map(s => ({ k: corto(s.sourceURL) + ' ' + (s.sourceFunctionName || s.invoker || '?'), ms: s.duration, forz: s.forcedStyleAndLayoutDuration || 0 }));
        sc.forEach(s => { const o = w.scripts[s.k] || (w.scripts[s.k] = { n: 0, ms: 0, forz: 0 }); o.n++; o.ms += s.ms; o.forz += s.forz; });
        w.peores.push({ ms: Math.round(e.duration), estilos: Math.round(est), tab: tab(), s: sc.sort((a, b) => b.ms - a.ms).slice(0, 3).map(s => s.k + ' ' + Math.round(s.ms) + 'ms') });
        w.peores.sort((a, b) => b.ms - a.ms); w.peores.length = Math.min(w.peores.length, 6);
      }
    }).observe({ type: 'long-animation-frame', buffered: false });
  } catch (e) {}

  try {
    new PerformanceObserver(l => {
      for (const e of l.getEntries()) {
        if (!e.interactionId && e.name !== 'pointermove') continue;
        const k = e.name + ' ' + sel(e.target);
        const o = w.eventos[k] || (w.eventos[k] = { n: 0, max: 0, sum: 0, espera: 0, proceso: 0, pintado: 0 });
        o.n++; o.sum += e.duration; o.max = Math.max(o.max, e.duration);
        o.espera += e.processingStart - e.startTime; o.proceso += e.processingEnd - e.processingStart;
        o.pintado += e.startTime + e.duration - e.processingEnd;
      }
    }).observe({ type: 'event', durationThreshold: 40, buffered: false });
  } catch (e) {}

  // cuadros por segundo con la pestaña visible (un solo callback por cuadro, sin trabajo)
  let ult = performance.now();
  (function cuadro(t) { if (!document.hidden) { w.cuadros++; w.visibleMs += Math.min(250, t - ult); w.tabs[tab()] = (w.tabs[tab()] || 0) + 1; } ult = t; if (Date.now() < FIN) requestAnimationFrame(cuadro); })(performance.now());

  function enviar() {
    const v = w; w = nueva();
    if (v.visibleMs < 15000 || typeof _db === 'undefined' || !_db) return;   // casi no se usó: nada que reportar
    const r = n => Math.round(n);
    let anim = 0; try { anim = document.getAnimations().filter(a => a.playState === 'running').length; } catch (e) {}
    const doc = {
      t: v.ini, equipo, version, tab: tab(), visibleSeg: r(v.visibleMs / 1000),
      fps: +(v.cuadros / (v.visibleMs / 1000)).toFixed(1),
      cuadrosLargos: { n: v.loaf.n, msPorMin: r(v.loaf.ms / (v.visibleMs / 60000)), bloqueoPorMin: r(v.loaf.bloqueo / (v.visibleMs / 60000)), estilosPorMin: r(v.loaf.estilos / (v.visibleMs / 60000)) },
      scripts: Object.entries(v.scripts).sort((a, b) => b[1].ms - a[1].ms).slice(0, 12).map(([k, o]) => k + ' · ' + o.n + 'x · ' + r(o.ms) + 'ms · forzado ' + r(o.forz) + 'ms'),
      peores: v.peores,
      eventos: Object.entries(v.eventos).sort((a, b) => b[1].max - a[1].max).slice(0, 12).map(([k, o]) => k + ' · ' + o.n + 'x · max ' + r(o.max) + 'ms · espera ' + r(o.espera / o.n) + ' / proceso ' + r(o.proceso / o.n) + ' / pintado ' + r(o.pintado / o.n)),
      tabs: v.tabs, memMB: performance.memory ? r(performance.memory.usedJSHeapSize / 1048576) : null,
      nodos: document.getElementsByTagName('*').length, animaciones: anim,
      ancho: innerWidth, dpr: devicePixelRatio,
      errores: v.errores,
      // Dónde están los nodos (la página crece con el uso): los bloques más grandes de body y de #app.
      bloques: (() => { const out = []; const mirar = p => { if (p) for (const c of p.children) { const n = c.getElementsByTagName('*').length; if (n > 300) out.push([sel(c), n]); } };
        mirar(document.body); mirar(document.getElementById('app')); return out.sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0] + ' ' + x[1]); })(),
      // Estado de las tarjetas de Vida (solo cantidades): ¿se pintaron?
      vida: (() => { const g = id => document.getElementById(id); const l = g('plannerDateLabel'), p = g('dayPlannerList'), t = g('goalList'), c = g('dayPlannerCard');
        return { etiqueta: !!(l && l.textContent.trim()), filasPlan: p ? p.children.length : -1, filasTareas: t ? t.children.length : -1, total: (g('goalsTotalNum') || {}).textContent || '', fuera: !!(c && c.hasAttribute('data-fuera')), armada: c ? c.className : '' }; })(),
    };
    try { _db.collection('appdata').doc('perf_' + equipo + '_' + v.ini).set(doc); } catch (e) {}
  }
  setTimeout(enviar, 30000);   // el primer resumen a los 30 s: así el estado del arranque llega enseguida
  setInterval(enviar, VENTANA);
  addEventListener('pagehide', enviar);
})();
