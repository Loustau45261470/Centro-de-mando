// Centro de Mando â€” Service Worker
// Maneja Web Push, clicks de notificaciÃ³n, y cachÃ© offline del app shell.

const CACHE = 'cdm-shell-v739';
const BASE  = '/Centro-de-mando/';
const SHELL = [
  BASE,
  BASE + 'index.html',
  BASE + 'manifest.json',
  BASE + 'styles.css',
  BASE + 'overlay-core.css',
  BASE + 'speed-dial.css',
  BASE + 'proyectos-overlay.css',
  BASE + 'mapa-ideas.css',
  BASE + 'negocios.css',
  BASE + 'libros.css',
  BASE + 'radar.css',
  BASE + 'radar-a.css',
  BASE + 'fflate.min.js',
  BASE + 'anual.js',
  BASE + 'red-bajas.js',
  BASE + 'app.js',
  BASE + 'vigia-bajas.js',
  BASE + 'vigia-panel.js',
  BASE + 'datos-privados.js',
  BASE + 'cartera-copia.js',
  BASE + 'caja-negra.js',
  BASE + 'ventana-unica.js',
  BASE + 'sync-diagnostico.js',
  BASE + 'perf-monitor.js',
  BASE + 'historial-versiones.js',
  BASE + 'historial-versiones.css',
  BASE + 'errores.js',
  BASE + 'archivo.js',
  BASE + 'undo.js',
  BASE + 'revision-semanal.js',
  BASE + 'revision-semanal-calc.js',
  BASE + 'revision-semanal-vista.js',
  BASE + 'revision-periodo-calc.js',
  BASE + 'revision-periodo-vista.js',
  BASE + 'revision-periodo.css',
  BASE + 'share-target.js',
  BASE + 'busqueda-global.js',
  BASE + 'deadlines.js',
  BASE + 'motion.js',
  BASE + 'descifrar.js',
  BASE + 'workspace.js',
  BASE + 'abogacia.js',
  BASE + 'correlativas.js',
  BASE + 'constelacion-materias.js',
  BASE + 'habitos.js',
  BASE + 'rutinas.js',
  BASE + 'plan-entreno.js',
  BASE + 'plan-entreno-ui.js',
  BASE + 'entreno-progreso.js',
  BASE + 'entreno-historial.js',
  BASE + 'comidas.js',
  BASE + 'suplementos.js',
  BASE + 'suplementos.css',
  BASE + 'sesiones-entreno.js',
  BASE + 'sesiones-entreno.css',
  BASE + 'tarjetas-motor.js',
  BASE + 'reintegros.js',
  BASE + 'finanzas.js',
  BASE + 'finanzas-cascada.js',
  BASE + 'dona-holograma.js',
  BASE + 'reactor-habitos.js',
  BASE + 'reparto-gastos.js',
  BASE + 'cuotas.js',
  BASE + 'cuotas.css',
  BASE + 'recordatorios.js',
  BASE + 'objetivos.js',
  BASE + 'objetivos-conexiones.css',
  BASE + 'cierre-anual.css',
  BASE + 'objetivos-panel.css',
  BASE + 'vida-plan-habitos.css',
  BASE + 'finanzas-vara.css',
  BASE + 'principios.js',
  BASE + 'foco.js',
  BASE + 'registros.js',
  BASE + 'sueno-stats.js',
  BASE + 'salud-t7b.js',
  BASE + 'salud-t7j10.js',
  BASE + 'reportes.js',
  BASE + 'reportes-vista.js',
  BASE + 'consejero.js',
  BASE + 'reportes.css',
  BASE + 'cursada.js',
  BASE + 'mapa-ideas.js',
  BASE + 'overlay-core.js',
  BASE + 'speed-dial.js',
  BASE + 'proyectos-overlay.js',
  BASE + 'planificacion-overlay.js',
  BASE + 'secciones-fab.js',
  BASE + 'fichero-personas.js',
  BASE + 'pomodoro.js',
  BASE + 'finales.js',
  BASE + 'alinear-columnas.js',
  BASE + 'patrimonio-trazo.js',
  BASE + 'gamemode.js',
  BASE + 'gamemode-ui.js',
  BASE + 'gamemode.css',
  BASE + 'jarvis-agent.js',
  BASE + 'jarvis-brain.js',
  BASE + 'jarvis-bridge.js',
  BASE + 'jarvis-neural-fx.js',
  BASE + 'jarvis-orbe-fx.js',
  BASE + 'jarvis-voice.js',
  BASE + 'jarvis-ears.js',
  BASE + 'command-palette.js',
  BASE + 'telemetry.js',
  BASE + 'jarvis-intel.js',
  BASE + 'rich-notes.js',
  BASE + 'notas-formato.js',
  BASE + 'notas-editor.js',
  BASE + 'notas-editor.css',
  BASE + 'notas-intelecto.js',
  BASE + 'notas-estudio.js',
  BASE + 'salud-notas.js',
  BASE + 'holo-anillos.js',
  BASE + 'tenencias-graficos.js',
  BASE + 'tenencias.js',
  BASE + 'rendimiento-calc.js',
  BASE + 'rendimiento.js',
  BASE + 'radar-calc.js',
  BASE + 'radar-vista.js',
  BASE + 'radar-valuacion.js',
  BASE + 'radar-numeros.js',
  BASE + 'radar-estado.js',
  BASE + 'radar-hud.js',
  BASE + 'radar-ficha.js',
  BASE + 'radar-sankey.js',
  BASE + 'radar-numeros-ui.js',
  BASE + 'radar.js',
  BASE + 'cartera-overlay.js',
  BASE + 'negocios.js',
  BASE + 'libros.js',
  BASE + 'frases.js',
  BASE + 'nav-rail.js',
  BASE + 'login.js',
  BASE + 'theme-switcher.js',
  BASE + 'jarvis-core-stats.js',
  BASE + 'hud-ambient.js',
  BASE + 'icon.svg',
  BASE + 'icon-192.png',
  BASE + 'icon-512.png',
  BASE + 'apple-touch-icon-180.png',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/sortablejs@1.15.0/Sortable.min.js',
  'https://cdn.jsdelivr.net/npm/vis-network@9.1.9/standalone/umd/vis-network.min.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-app-check-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-storage-compat.js',
];
// Emblemas del Ã¡rbol de habilidades (PNG generados con IA)
['strength_1','strength_2','strength_3','combat_1','combat_2','combat_3','nutrition_1','nutrition_2','nutrition_3','endurance_1','endurance_2','endurance_3','focus_1','focus_2','focus_3','mind_1','mind_2','mind_3','intellect_1','intellect_2','economist_1','economist_2','economist_3','ledger_1','ledger_2','ledger_3','faith_1','faith_2','faith_3','love_1','love_2','love_3','family_1','family_2','family_3','cat_1','cat_2','cat_3','execution_1','execution_2','execution_3','responsibility_1','responsibility_2','responsibility_3','tools_1','tools_2','tools_3','reader_1','reader_2','reader_3','church','firearm','patrimony','gem','crown','law','marine','temperance','graduate','robot','medal','commander','operative','tempered_mind','doctor','wealth_forge','dove','home_pillar','architect','sentinel','abacus','method','support','forged','coder','righteous','presence_home','steel_swords','guardian','strategist','discipline','provider','resilient_star','oracle','diamond_mind','great_family','polymath','wise_warrior','temple']
  .forEach(k => SHELL.push(BASE + 'emblems/' + k + '.png'));

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      // Cachear cada recurso por separado: un fallo no aborta la instalaciÃ³n.
      // cache:'reload' evita que cache.add reutilice la cachÃ© HTTP del navegador
      // (si no, el SW nuevo podÃ­a guardar app.js/styles.css VIEJOS y seguÃ­as
      //  viendo la versiÃ³n anterior aunque la versiÃ³n del SW hubiese cambiado).
      Promise.allSettled(SHELL.map(u => cache.add(new Request(u, { cache: 'reload' }))))
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      // El cache de audio TTS de JARVIS (jarvis-tts-*) NUNCA se limpia acÃ¡: cada frase
      // se paga con cuota de ElevenLabs. Borrarlo en cada bump del shell (como pasaba)
      // regeneraba todas las frases tras cada deploy y fundÃ­a la cuota mensual.
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && !k.startsWith('jarvis-tts')).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Estrategia: network-first para la navegaciÃ³n (HTML), cache-first para assets estÃ¡ticos.
// No se intercepta nada de Firestore/Auth/APIs (van directo a la red; Firestore maneja su offline).
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // NavegaciÃ³n â†’ network-first SIN cachÃ© HTTP (cache:'reload'), fallback al shell cacheado.
  // cache:'reload' evita que el navegador sirva un index.html viejo desde su cachÃ© HTTP.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req.url, { cache: 'reload', credentials: 'same-origin' })
        .then(res => { const c = res.clone(); caches.open(CACHE).then(ch => ch.put(BASE, c)); return res; })
        .catch(() => caches.match(BASE).then(r => r || caches.match(BASE + 'index.html')))
    );
    return;
  }

  // Datos privados de la cartera (Worker /datos/<archivo>, requiere ID token): network-only. Nunca se guardan en la cachÃ© del SW.
  if (url.pathname.startsWith('/datos/')) return;

  // Assets estÃ¡ticos: mismo origen, o uno de los CDNs precacheados del shell â†’ cache-first
  const isStatic = url.origin === self.location.origin || SHELL.includes(url.href);
  if (!isStatic) return;
  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.ok) { const clone = res.clone(); caches.open(CACHE).then(c => c.put(req, clone)); }
        return res;
      });
    })
  );
});

// Resuelve el destino contra el scope del SW y lo limita al Centro (cualquier otra cosa â†’ BASE).
function _destino(u) {
  try {
    const url = new URL(u || BASE, self.registration.scope);
    return url.origin === self.location.origin && url.pathname.startsWith(BASE) ? url.href : self.location.origin + BASE;
  } catch { return self.location.origin + BASE; }
}

self.addEventListener('push', event => {
  if (!event.data) return;
  let payload;
  try { payload = event.data.json(); } catch { payload = { title: 'ðŸ”” Centro de Mando', body: event.data.text() }; }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'ðŸ”” Centro de Mando', {
      body:                payload.body || '',
      tag:                 payload.tag  || 'reminder',
      requireInteraction:  !!payload.requireInteraction,
      icon:                BASE + 'icon-192.png',
      badge:               BASE + 'icon-192.png',
      vibrate:             [200, 100, 200],
      // url del aviso (relativa al scope, ej. '#foco-chequeo'); sin url abre el Centro.
      data:                { url: _destino(payload.url) },
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destino = _destino(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.includes('Centro-de-mando') && 'focus' in c) {
          // Ventana ya abierta: se enfoca y se le avisa el destino (la app abre la sub-pestaÃ±a; no recarga).
          c.postMessage({ tipo: 'abrir-destino', url: destino });
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(destino);
    })
  );
});
