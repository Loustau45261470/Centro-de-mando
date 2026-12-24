'use strict';
const base = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { buildInitScript } = require('./mock-firebase');

const ESTADO_BASE = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'estado-base.json'), 'utf8')
);

// Nunca pegarle a Firebase real ni a las APIs de LLM que JARVIS podría llamar.
// Se responde con fulfill() en vez de abort(): un request abortado igual queda
// logueado por Chromium como "Failed to load resource: net::ERR_FAILED" (tipo
// console 'error'), lo que rompería el test de humo aunque la app maneje bien
// el fallo. fulfill() con una respuesta vacía y 200 no genera ese ruido.
const BLOCKED_SCRIPT_PATTERNS = ['**/*gstatic.com/firebasejs/**'];
const BLOCKED_API_PATTERNS = [
  '**/*.googleapis.com/**',
  '**/*recaptcha*/**',
  '**/*firebaseapp.com/**',
  'https://api.anthropic.com/**',
  'https://api.groq.com/**',
  'https://api.elevenlabs.io/**',
  'https://openrouter.ai/**',
  'https://api.voyageai.com/**',
];

// Completa el login de la pantalla de ingreso (login.js) con credenciales de PRUEBA.
// login.js guarda solo el SHA-256 de 'usuario:clave' (nada en texto plano en el repo público);
// en los tests se sirve login.js con el hash de estas credenciales falsas (ver la ruta en el fixture).
const TEST_LOGIN_USER = 'usuario-de-prueba';
const TEST_LOGIN_PASS = 'clave-de-prueba';
const TEST_LOGIN_HASH = require('crypto').createHash('sha256').update(TEST_LOGIN_USER + ':' + TEST_LOGIN_PASS, 'utf8').digest('hex');
async function completeLoginOverlay(page) {
  await page.fill('#login-user', TEST_LOGIN_USER);
  await page.fill('#login-pass', TEST_LOGIN_PASS);
  await page.click('#login-btn');
  await page.locator('#login-screen').waitFor({ state: 'detached', timeout: 15000 });
}

async function waitForBoot(page) {
  await page.waitForFunction(() => _appBooted === true, null, { timeout: 15000 });
}

// Bugs REALES y preexistentes de la app, encontrados por este harness, que NO
// se corrigen acá (fuera de alcance del ticket T10 — "documentalo, no lo
// arregles"). Se separan de `consoleErrors` para que el harness quede
// determinístico y sirva para detectar regresiones NUEVAS, no para repetir en
// cada corrida un hallazgo ya reportado. Ver el reporte de T10 para el detalle.
const KNOWN_APP_BUGS = [
];

function classifyConsoleText(text, consoleErrors, knownAppBugs) {
  const known = KNOWN_APP_BUGS.find((k) => k.match.test(text));
  if (known) knownAppBugs.push({ id: known.id, text });
  else consoleErrors.push(text);
}

const test = base.test.extend({
  consoleErrors: async ({}, use) => {
    await use([]);
  },

  knownAppBugs: async ({}, use) => {
    await use([]);
  },

  cmPage: async ({ page, consoleErrors, knownAppBugs }, use, testInfo) => {
    // Las pruebas de plata/tarjetas hacen decenas de renders de Finanzas (~0,2 s cada uno en esta PC, el doble en las máquinas de GitHub con
    // 4 trabajadores y Chromium pintando por software): rozan los 30 s del config y fallan por tiempo, no por lógica (T12). Margen x2;
    // un cuelgue de verdad igual corta a los 60 s. No toca ninguna afirmación.
    testInfo.setTimeout(testInfo.timeout * 2);
    page.on('console', (msg) => {
      if (msg.type() === 'error') classifyConsoleText(msg.text(), consoleErrors, knownAppBugs);
    });
    page.on('pageerror', (err) => {
      classifyConsoleText('pageerror: ' + (err.stack || err.message), consoleErrors, knownAppBugs);
    });

    for (const pattern of BLOCKED_SCRIPT_PATTERNS) {
      await page.route(pattern, (route) =>
        route.fulfill({ status: 200, contentType: 'application/javascript', body: '// mocked in tests' })
      );
    }
    for (const pattern of BLOCKED_API_PATTERNS) {
      await page.route(pattern, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    }
    // login.js real, pero con el hash de las credenciales de prueba en lugar del de producción.
    await page.route('**/login.js*', async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/const _CM_LOGIN_HASH = '[0-9a-f]{64}';/, `const _CM_LOGIN_HASH = '${TEST_LOGIN_HASH}';`);
      await route.fulfill({ response: res, body });
    });

    await page.addInitScript({ content: buildInitScript(ESTADO_BASE) });
    // Chromium headless pinta por software: los ~30 `backdrop-filter: blur()` de la app bajan la pantalla de
    // ~60 a ~15-19 cuadros/s (medido en Finanzas: 19 fps con blur, 58 sin él; sin blur, canvas/animaciones/sombras no pesan).
    // Cada acción de Playwright (actionability = 2 rAF, el clic = 1 cuadro) y cada cuenta regresiva hecha por cuadros esperan
    // cuadros, así que las pruebas largas rozaban el timeout de 30 s y con 3 workers lo pasaban. El blur es solo pintura
    // (ninguna prueba mide `backdrop-filter`), así que en la prueba se apaga; en la app real no se toca.
    await page.addInitScript(() => {
      const poner = () => {
        if (document.getElementById('cm-test-sin-blur')) return;
        const st = document.createElement('style');
        st.id = 'cm-test-sin-blur';
        st.textContent = '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';
        (document.head || document.documentElement).appendChild(st);
      };
      if (document.head) poner(); else document.addEventListener('DOMContentLoaded', poner, { once: true });
    });
    // Chromium headless tiene las notificaciones denegadas: sin esto la tarjeta diaria de "avisos bloqueados" tapa clics de los demás tests.
    await page.addInitScript(() => { try { localStorage.setItem('cdm_avisoNotifDia', new Date().toLocaleDateString('sv-SE')); } catch (e) {} });
    // El resumen «Mientras no estabas» (#av-resumen) junta lo que venció en la última hora según el reloj real: con el estado base,
    // el chequeo de las 11, 15 o 19 h lo hacía aparecer solo y tapaba los clics de pruebas que no tratan de avisos. Se oculta (la app
    // lo sigue armando igual; la campanita, el permiso y las notificaciones no se tocan). La prueba del resumen lo ve como en la app.
    if (path.basename(testInfo.file) !== 'avisos-app-abierta.spec.js') await page.addInitScript(() => {
      const poner = () => {
        const st = document.createElement('style');
        st.textContent = '#av-resumen{display:none!important}';
        (document.head || document.documentElement).appendChild(st);
      };
      if (document.head) poner(); else document.addEventListener('DOMContentLoaded', poner, { once: true });
    });
    await page.goto('/');
    await waitForBoot(page);
    await completeLoginOverlay(page);
    // Transitorio: mientras index.html no enlace finanzas-vara.css se inyecta, para que las pruebas vean el diseño real de Finanzas.
    if (!(await page.evaluate(() => !!document.querySelector('link[href*="finanzas-vara.css"]')))) await page.addStyleTag({ path: path.join(__dirname, '..', '..', 'finanzas-vara.css') });

    // Muchas pruebas de pantallas vacían S a mano, sin saveState. Si justo había un guardado en espera, la red de bajas (red-bajas.js) veía
    // faltar registros que nadie borró y los reponía. En la app todo borrado pasa por saveState en el mismo paso: acá se imita eso anotando la
    // baja antes de la red. Las pruebas de sync (sync-*) usan la red tal cual.
    if (!path.basename(testInfo.file).startsWith('sync-')) await page.evaluate(() => { const red = window._redDeBajas; if (red) window._redDeBajas = function () { _bajasAnotar(); return red.apply(this, arguments); }; });
    await use(page);
  },
});

module.exports = {
  test,
  expect: base.expect,
  completeLoginOverlay,
  waitForBoot,
  ESTADO_BASE,
};
