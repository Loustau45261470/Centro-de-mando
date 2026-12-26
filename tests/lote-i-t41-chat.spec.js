// T41: el chat de JARVIS abierto muestra lo que llega del otro equipo sin cerrarlo, sin molestar lo que se está haciendo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// Chat abierto con `n` mensajes. `demora` = cuánto tarda en contestar la IA (simulada).
async function abrirChat(page, n, demora = 0) {
  await page.route('https://api.groq.com/**', async (r) => {
    await new Promise((ok) => setTimeout(ok, demora));
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'respuesta de acá' } }] }) });
  });
  await page.evaluate((n) => {
    const msgs = Array.from({ length: n }, (_, i) => ({ mid: 'm' + i, role: i % 2 ? 'assistant' : 'user', t: 'mensaje número ' + i }));
    S.agentChat = { apiHist: msgs.map((m) => ({ mid: m.mid, role: m.role, content: m.t })), displayLog: msgs.map((m) => ({ mid: m.mid, role: m.role, text: m.t })), updatedAt: Date.now() };
    localStorage.removeItem('agent_chat_v1');
    const caja = document.getElementById('agent-messages');
    caja.appendChild(document.createElement('i'));   // que guardar la clave no escriba la bienvenida
    document.getElementById('agent-key-inp').value = 'gsk_prueba';
    agentSaveKey();
    caja.innerHTML = '';
    document.getElementById('agent-panel').classList.remove('open');
    agentToggle();
  }, n);
  await expect(msgs(page)).toHaveCount(n);
}
const msgs = (page) => page.locator('#agent-messages .agent-msg:not(.sys)');
// Lo que entra al llegar lo del otro equipo, por el camino real (con el cursor en el chat, la app difiere su propio redibujo).
const delOtro = (page, textos) => page.evaluate((textos) => {
  const nube = JSON.parse(JSON.stringify(S));
  textos.forEach((t, i) => {
    const mid = 'otro-' + t, role = i % 2 ? 'assistant' : 'user';
    nube.agentChat.displayLog.push({ mid, role, text: t });
    nube.agentChat.apiHist.push({ mid, role, content: t });
  });
  nube.agentChat.updatedAt += 1;
  _applyRemoteState(JSON.stringify(nube), Date.now() + 1000);
}, textos);
const scroll = (page) => page.locator('#agent-messages').evaluate((e) => ({ top: e.scrollTop, falta: e.scrollHeight - e.clientHeight - e.scrollTop }));

test('T41 lo del otro equipo aparece con el chat abierto, sin tocar lo que se está escribiendo', async ({ cmPage: page }) => {
  await abrirChat(page, 2);
  const caja = page.locator('#agent-input');
  await caja.focus();
  await page.keyboard.type('a medio escribir');
  await caja.evaluate((e) => e.setSelectionRange(3, 3));
  await delOtro(page, ['pregunta del celular', 'respuesta del celular']);
  await expect(msgs(page)).toHaveText([/número 0/, /número 1/, /pregunta del celular/, /respuesta del celular/]);
  await expect(caja).toBeFocused();
  await expect(caja).toHaveValue('a medio escribir');
  expect(await caja.evaluate((e) => e.selectionStart)).toBe(3);
});

test('T41 leyendo arriba, la lectura no salta; al final, sigue al último', async ({ cmPage: page }) => {
  await abrirChat(page, 30);
  await expect.poll(async () => (await scroll(page)).falta).toBeLessThan(5);
  await delOtro(page, ['llega estando al final']);
  await expect(msgs(page)).toHaveCount(31);
  await expect.poll(async () => (await scroll(page)).falta).toBeLessThan(5);
  await page.locator('#agent-messages').evaluate((e) => { e.scrollTop = 40; });
  await delOtro(page, ['llega leyendo arriba']);
  await expect(msgs(page)).toHaveCount(32);
  await page.waitForTimeout(300);   // margen para que un salto al final, si lo hubiera, ocurra
  expect((await scroll(page)).top).toBe(40);
});

test('T41 con una respuesta en curso no se corta; al terminar están las dos cosas', async ({ cmPage: page }) => {
  await abrirChat(page, 2, 4000);
  await page.locator('#agent-input').fill('pregunta de acá');
  await page.locator('#agent-input').press('Enter');
  await expect(page.locator('#agent-typing')).toBeVisible();
  await delOtro(page, ['pregunta del celular', 'respuesta del celular']);
  await page.waitForTimeout(2000);   // más que una pasada de la puesta al día
  await expect(page.locator('#agent-typing')).toBeVisible();
  await expect(msgs(page)).toHaveText([/número 0/, /número 1/, /pregunta del celular/, /respuesta del celular/, /pregunta de acá/, /respuesta de acá/]);
  await expect(page.locator('#agent-typing')).toHaveCount(0);
  expect(await page.evaluate(() => S.agentChat.displayLog.map((m) => m.text))).toEqual(
    ['mensaje número 0', 'mensaje número 1', 'pregunta del celular', 'respuesta del celular', 'pregunta de acá', 'respuesta de acá']);
});

test('T41 si el otro equipo limpió el chat, el abierto también se limpia', async ({ cmPage: page }) => {
  await abrirChat(page, 4);
  await page.evaluate(() => {
    const nube = JSON.parse(JSON.stringify(S));
    nube.agentChat = { apiHist: [], displayLog: [], updatedAt: nube.agentChat.updatedAt + 1 };
    _applyRemoteState(JSON.stringify(nube), Date.now() + 1000);
  });
  await expect(msgs(page)).toHaveCount(1);
  await expect(msgs(page)).toHaveText(/¿En qué te ayudo\?/);
});

test('T41 si el otro equipo limpió el chat y siguió, la bienvenida no deja a la vista los mensajes viejos', async ({ cmPage: page }) => {
  await abrirChat(page, 2);
  const llega = (lista) => page.evaluate((lista) => {
    const nube = JSON.parse(JSON.stringify(S));
    nube.agentChat = { apiHist: [], displayLog: lista.map(([mid, text]) => ({ mid, role: 'assistant', text, ...(mid === 'saludo' ? { saludo: true } : {}) })), updatedAt: Date.now() + 5 };
    _applyRemoteState(JSON.stringify(nube), Date.now() + 1000);
  }, lista);
  await llega([['saludo', 'Hola bienvenida'], ['m0', 'mensaje número 0'], ['m1', 'mensaje número 1']]);
  await expect(msgs(page)).toHaveCount(3);
  await llega([['saludo', 'Hola bienvenida'], ['n0', 'nuevo uno'], ['n1', 'nuevo dos']]);
  await expect(msgs(page)).toHaveText([/bienvenida/, /nuevo uno/, /nuevo dos/]);
});

for (const escribe of [false, true]) {
  test('T41 si el otro equipo limpia el chat' + (escribe ? ' y escribe' : '') + ' con una respuesta en curso acá, al terminar se ve lo mismo que quedó guardado', async ({ cmPage: page }) => {
    await abrirChat(page, 2, 2500);
    await page.locator('#agent-input').fill('pregunta de acá');
    await page.locator('#agent-input').press('Enter');
    await expect(page.locator('#agent-typing')).toBeVisible();
    await page.evaluate((escribe) => {
      const nube = JSON.parse(JSON.stringify(S));
      nube.agentChat = { apiHist: [], displayLog: escribe ? [{ mid: 'n0', role: 'user', text: 'nuevo de allá' }] : [], updatedAt: Date.now() + 5 };
      _applyRemoteState(JSON.stringify(nube), Date.now() + 1000);
    }, escribe);
    await expect(msgs(page)).toHaveText([...(escribe ? [/nuevo de allá/] : []), /pregunta de acá/, /respuesta de acá/]);
    expect(await page.evaluate(() => S.agentChat.displayLog.length)).toBe(escribe ? 3 : 2);
  });
}
