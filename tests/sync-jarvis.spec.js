// JARVIS (voz y chat) con cambios del otro equipo: repetidas, borrado por voz, historial del chat y moneda. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
const preparar = (page) => page.evaluate(() => {
  localStorage.removeItem('jarvis_audit_v1');
  const clon = (o) => JSON.parse(JSON.stringify(o));
  window.T = { remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
});

// ── Repetidas: cierre del día y borrado ──
const conRegla = (page, { dias = [0, 1, 2, 3, 4, 5, 6], manana = false } = {}) => page.evaluate(({ dias, manana }) => {
  const hoy = getActiveDate(), man = getTomorrow();
  const inst = (f) => ({ id: `rep:r1:${f}`, repId: 'r1', text: 'Leer', done: false, priority: 'medium', q: 'ni', time: null });
  S.goalRepeats = [{ id: 'r1', text: 'Leer', q: 'ni', priority: 'medium', time: null, byDays: dias, startDate: '2020-01-01', skips: [] }];
  S.goals = { [hoy]: [inst(hoy), { id: 'g2', text: 'Correr', done: false }] };
  if (manana) S.goals[man] = [inst(man)];
}, { dias, manana });
// Lo que se ve después de un render: ensureGoalRepeats vuelve a generar lo que la regla pida.
const fotoRep = (page) => page.evaluate(() => {
  ensureGoalRepeats();
  const hoy = getActiveDate(), man = getTomorrow();
  const ver = (f) => (S.goals[f] || []).map((g) => [g.id.replace(hoy, 'HOY').replace(man, 'MAN'), g.repId || null]).sort();
  return { hoy: ver(hoy), man: ver(man), skips: S.goalRepeats[0].skips.map((d) => (d === hoy ? 'HOY' : d === man ? 'MAN' : d)) };
});
const voz = (page, accion, datos) => page.evaluate(([a, d]) => JARVIS_BRAIN.execute(a, d), [accion, datos || {}]);
const chat = (page, n, i) => page.evaluate(([n, i]) => JARVIS_AGENT.exec(n, i), [n, i]);
const ORIGINAL = { hoy: [['g2', null], ['rep:r1:HOY', 'r1']], man: [['rep:r1:MAN', 'r1']], skips: [] };

for (const manana of [false, true]) {
  test(`J2 cierre del día con una repetida (mañana ${manana ? 'ya generada' : 'sin generar'}): se mueve, no se recrea`, async ({ cmPage }) => {
    await preparar(cmPage);
    await conRegla(cmPage, { manana });
    await voz(cmPage, 'close_day', { confirm: true });
    expect(await fotoRep(cmPage)).toEqual({ hoy: [], man: [['g2', null], ['rep:r1:MAN', 'r1']], skips: ['HOY'] });
    await voz(cmPage, 'undo_last');
    expect(await fotoRep(cmPage)).toEqual(ORIGINAL);
  });
}

test('J2 cierre del día, repetida que mañana no toca: pasa como tarea común y «undo» le devuelve la regla', async ({ cmPage }) => {
  await preparar(cmPage);
  const dow = await cmPage.evaluate(() => new Date(getActiveDate() + 'T00:00:00').getDay());
  await conRegla(cmPage, { dias: [dow] });
  await voz(cmPage, 'close_day', { confirm: true });
  expect(await fotoRep(cmPage)).toEqual({ hoy: [], man: [['g2', null], ['mv:rep:r1:HOY', null]], skips: ['HOY'] });
  await voz(cmPage, 'undo_last');
  expect(await fotoRep(cmPage)).toEqual({ hoy: [['g2', null], ['rep:r1:HOY', 'r1']], man: [], skips: [] });
});

for (const [quien, borrar] of [
  ['voz', (page) => voz(page, 'delete_daily_goal', { search: 'Leer', confirm: true })],
  ['chat', (page) => chat(page, 'delete_goal', { search: 'Leer' })],
]) {
  test(`J3 borrar una repetida por ${quien}: no vuelve, mañana queda y «undo» la repone`, async ({ cmPage }) => {
    await preparar(cmPage);
    await conRegla(cmPage, { manana: true });
    await borrar(cmPage);
    expect(await fotoRep(cmPage)).toEqual({ hoy: [['g2', null]], man: [['rep:r1:MAN', 'r1']], skips: ['HOY'] });
    await voz(cmPage, 'undo_last');
    expect(await fotoRep(cmPage)).toEqual(ORIGINAL);
  });
}

// ── Borrar por voz, con la confirmación hablada de verdad (jarvis-ears): reconocimiento y modelo simulados ──
async function escuchar(page, accion, args) {
  await page.route('https://api.groq.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ action: accion, args, reply: 'ok', say_en: 'ok' }) } }] }) }));
  await page.evaluate(() => {
    localStorage.setItem('jarvis_gemini_key', 'gsk_prueba');
    const SR = (window.SpeechRecognition || window.webkitSpeechRecognition).prototype;
    SR.start = function () { window.__rec = this; if (this.onstart) this.onstart(); };
    SR.stop = SR.abort = function () {};
    window.__dicho = [];
    Object.assign(window.JARVIS, { speak: (t) => window.__dicho.push(String(t)), speakSegments: () => {}, isSpeaking: () => false, recentlySpoke: () => false });
    JARVIS_EARS.toggleWake();
  });
}
const oir = (page, texto) => page.evaluate((t) => window.__rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }), texto);
const dicho = (page) => page.evaluate(() => window.__dicho[window.__dicho.length - 1]);

const plata = (page) => page.evaluate(() => {
  const t = (id, name, amount) => ({ id, date: getActiveDate(), name, type: 'expense', amount, currency: 'ARS', accountId: 'c1', category: '' });
  S.accounts = [{ id: 'c1', name: 'Caja', type: 'cash', balance: 1000, currency: 'ARS' }, { id: 'u1', name: 'Dolares', type: 'bank', balance: 500, currency: 'USD' }];
  S.transactions = [t('t1', 'Alquiler depto', 300)];
});
const fotoPlata = (page) => page.evaluate(() => ({ t: S.transactions.map((x) => x.id).sort(), caja: S.accounts[0].balance }));

for (const [caso, cambio, esperado] of [
  ['el otro equipo cargó uno que coincide mejor', (o) => { o.transactions.push({ id: 't2', date: o.transactions[0].date, name: 'Alquiler', type: 'expense', amount: 50, currency: 'ARS', accountId: 'c1', category: '' }); o.accounts[0].balance -= 50; }, { t: ['t2'], caja: 1250, dicho: 'Done, sir.' }],
  ['el otro equipo borró el elegido y queda otro parecido', (o) => { o.transactions = [{ id: 't3', date: o.transactions[0].date, name: 'Alquiler cochera', type: 'expense', amount: 80, currency: 'ARS', accountId: 'c1', category: '' }]; o.accounts[0].balance += 220; }, { t: ['t3'], caja: 1220, dicho: "I couldn't find that transaction, sir." }],
]) {
  test(`J6 borrar un movimiento por voz: ${caso}`, async ({ cmPage }) => {
    await preparar(cmPage);
    await plata(cmPage);
    await escuchar(cmPage, 'delete_transaction', { search: 'alquiler' });
    await oir(cmPage, 'jarvis borrá el movimiento del alquiler');
    await expect.poll(() => dicho(cmPage)).toBe("Shall I delete the transaction 'Alquiler depto', sir?");
    await cmPage.evaluate((f) => T.remoto(f), String(cambio));
    await oir(cmPage, 'sí');
    await oir(cmPage, 'sí');   // un segundo «sí» no vuelve a mover plata
    await expect.poll(() => cmPage.evaluate(() => window.__dicho.includes('Done, sir.') || window.__dicho.some((x) => /couldn't find that transaction/.test(x)))).toBe(true);
    expect({ ...(await fotoPlata(cmPage)), dicho: await cmPage.evaluate(() => window.__dicho[2]) }).toEqual(esperado);
  });
}

// Los demás borrados por voz usan la misma confirmación: se borra el id elegido.
for (const [accion, armar, cambio, quedan] of [
  ['delete_daily_goal', () => { S.goals = { [getActiveDate()]: [{ id: 'a', text: 'Leer mucho', done: false }] }; }, (o) => { Object.values(o.goals)[0].push({ id: 'b', text: 'Leer', done: false }); }, () => S.goals[getActiveDate()].map((x) => x.id)],
  ['delete_quarterly', () => { S.quarterlyObjectives = { activePeriod: 'p', periods: [{ id: 'p', label: 'T4', flat: true, objectives: [{ id: 'a', text: 'Leer mucho', done: false }] }] }; }, (o) => { o.quarterlyObjectives.periods[0].objectives.push({ id: 'b', text: 'Leer', done: false }); }, () => S.quarterlyObjectives.periods[0].objectives.map((x) => x.id)],
  ['delete_reminder', () => { S.reminders = { vida: [{ id: 'a', title: 'Leer mucho' }] }; }, (o) => { o.reminders.vida.push({ id: 'b', title: 'Leer' }); }, () => S.reminders.vida.map((x) => x.id)],
  ['delete_wishlist', () => { S.wishlist = [{ id: 'a', name: 'Leer mucho', amount: 1, currency: 'ARS' }]; }, (o) => { o.wishlist.push({ id: 'b', name: 'Leer', amount: 1, currency: 'ARS' }); }, () => S.wishlist.map((x) => x.id)],
  ['delete_habit', () => { S.habitTrackers = { vida: [{ id: 'a', name: 'Leer mucho', days: {} }] }; }, (o) => { o.habitTrackers.vida.push({ id: 'b', name: 'Leer', days: {} }); }, () => S.habitTrackers.vida.map((x) => x.id)],
  ['delete_monthly_goal', () => { _mgSection('vida')[getActiveDate().slice(0, 7)] = [{ id: 'a', text: 'Leer mucho', done: false }]; }, (o) => { Object.values(o.monthlyGoals.vida)[0].push({ id: 'b', text: 'Leer', done: false }); }, () => _mgSection('vida')[getActiveDate().slice(0, 7)].map((x) => x.id)],
  ['delete_project', () => { const a = Proyectos.get('vida'); a.length = 0; a.push({ id: 'a', label: 'Leer mucho', done: false, children: [] }); Proyectos.save('vida'); }, null, () => Proyectos.get('vida').map((x) => x.id)],
]) {
  test(`J6 ${accion} por voz: al confirmar se borra lo elegido, aunque haya aparecido algo que coincide mejor`, async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(armar);
    await escuchar(cmPage, accion, { search: 'leer' });
    await oir(cmPage, 'jarvis borrá eso de leer');
    await expect.poll(() => dicho(cmPage)).toMatch(/^Shall I delete .*'Leer mucho', sir\?$/);
    if (cambio) await cmPage.evaluate((f) => T.remoto(f), String(cambio));
    else await cmPage.evaluate(() => { Proyectos.get('vida').push({ id: 'b', label: 'Leer', done: false, children: [] }); Proyectos.save('vida'); });
    await oir(cmPage, 'sí');
    await expect.poll(() => dicho(cmPage)).toBe('Done, sir.');
    expect(await cmPage.evaluate(quedan)).toEqual(['b']);
  });
}

// ── Historial del chat ──
async function abrirChat(page, historia, clave = 'gsk_prueba') {
  await page.route('https://api.groq.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'respuesta' } }] }) }));
  await page.evaluate(([textos, clave]) => {
    const msgs = textos.map((t, i) => [i % 2 ? 'assistant' : 'user', t]);
    S.agentChat = { apiHist: msgs.map(([role, content]) => ({ role, content })), displayLog: msgs.map(([role, text]) => ({ role, text })), updatedAt: Date.now() };
    localStorage.removeItem('agent_chat_v1');
    const caja = document.getElementById('agent-messages');
    caja.appendChild(document.createElement('i'));   // que guardar la clave no escriba la bienvenida
    document.getElementById('agent-key-inp').value = clave;
    agentSaveKey();
    caja.innerHTML = '';
    document.getElementById('agent-panel').classList.remove('open');   // en la prueba arranca abierto
    agentToggle();
  }, [historia, clave]);
}
const enviar = (page, texto) => page.evaluate(async (t) => { document.getElementById('agent-input').value = t; await agentSend(); }, texto);
const historial = (page) => page.evaluate(() => ({ log: S.agentChat.displayLog.map((m) => m.text), api: S.agentChat.apiHist.map((m) => m.content) }));
const delOtro = (page, u, a) => page.evaluate(([u, a]) => T.remoto(`(o) => { const h = o.agentChat; h.apiHist.push({ role: 'user', content: '${u}' }, { role: 'assistant', content: '${a}' }); h.displayLog.push({ role: 'user', text: '${u}' }, { role: 'assistant', text: '${a}' }); h.updatedAt += 1; }`), [u, a]);
const todos = (lista) => ({ log: lista, api: lista });

test('J5 el chat agrega lo suyo sobre lo que escribió el otro equipo', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirChat(cmPage, ['p1', 'r1']);
  await delOtro(cmPage, 'p2', 'r2');
  await enviar(cmPage, 'p3');
  expect(await historial(cmPage)).toEqual(todos(['p1', 'r1', 'p2', 'r2', 'p3', 'respuesta']));
  await delOtro(cmPage, 'p4', 'r4');
  await enviar(cmPage, 'p5');
  expect(await historial(cmPage)).toEqual(todos(['p1', 'r1', 'p2', 'r2', 'p3', 'respuesta', 'p4', 'r4', 'p5', 'respuesta']));
});

test('J5 si el otro equipo limpió el chat, lo viejo no vuelve', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirChat(cmPage, ['p1', 'r1']);
  await cmPage.evaluate(() => T.remoto((o) => { o.agentChat = { apiHist: [], displayLog: [], updatedAt: o.agentChat.updatedAt + 1 }; }));
  await enviar(cmPage, 'p2');
  expect(await historial(cmPage)).toEqual(todos(['p2', 'respuesta']));
});

test('J5 sin cambios del otro equipo no se repite ningún mensaje', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirChat(cmPage, ['p1', 'r1']);
  await enviar(cmPage, 'p2');
  await enviar(cmPage, 'p3');
  expect(await historial(cmPage)).toEqual(todos(['p1', 'r1', 'p2', 'respuesta', 'p3', 'respuesta']));
});

test('J5 la bienvenida de un chat vacío no queda metida en medio del historial del otro equipo', async ({ cmPage }) => {
  await preparar(cmPage);
  await abrirChat(cmPage, []);
  await cmPage.evaluate(() => { S.agentChat = { apiHist: [{ role: 'user', content: 'p1' }], displayLog: [{ role: 'user', text: 'p1' }], updatedAt: Date.now() }; });
  await enviar(cmPage, 'p2');
  expect((await historial(cmPage)).log).toEqual(['p1', 'p2', 'respuesta']);
});

// ── Moneda del gasto cargado por chat ──
const cargar = (page, extra) => chat(page, 'add_transaction', { tipo: 'gasto', monto: 10, descripcion: 'Nafta', ...extra });
const saldos = (page) => page.evaluate(() => ({ caja: S.accounts[0].balance, usd: S.accounts[1].balance, n: S.transactions.length }));
const nuevo = (page) => page.evaluate(() => { const t = S.transactions[0]; return { amount: t.amount, currency: t.currency, date: t.date, accountId: t.accountId, pending: !!t.pending }; });
const SIN_TOCAR = { caja: 1000, usd: 500, n: 1 };

test('J7 la herramienta declara moneda (ARS o USD), opcional, y dice cuándo mandarla', async ({ cmPage }) => {
  const t = await cmPage.evaluate(() => JARVIS_AGENT.tools.find((x) => x.name === 'add_transaction').input_schema);
  expect(t.properties.moneda.enum).toEqual(['ARS', 'USD']);
  expect(t.properties.moneda.description).toMatch(/dólares/);
  expect(t.required).toEqual(['monto', 'descripcion', 'tipo']);
});

test('J7 10 USD en la cuenta en dólares: descuenta 10 una vez, queda en USD y «undo» devuelve lo mismo', async ({ cmPage }) => {
  await preparar(cmPage);
  await plata(cmPage);
  const gasto = { cuenta: 'Dolares', moneda: 'USD' };
  expect(await cargar(cmPage, gasto)).toContain('¿Confirmás');
  expect(await saldos(cmPage)).toEqual(SIN_TOCAR);
  await cargar(cmPage, { ...gasto, confirm: true });
  expect(await saldos(cmPage)).toEqual({ caja: 1000, usd: 490, n: 2 });
  expect(await nuevo(cmPage)).toMatchObject({ amount: 10, currency: 'USD', accountId: 'u1', pending: false });
  await chat(cmPage, 'undo_last', {});
  expect(await saldos(cmPage)).toEqual(SIN_TOCAR);
});

for (const [caso, extra, aviso] of [
  ['pesos contra la cuenta en dólares', { cuenta: 'Dolares', moneda: 'ARS' }, '"Dolares" es una cuenta en USD y el movimiento está en ARS'],
  ['dólares contra la cuenta en pesos', { cuenta: 'Caja', moneda: 'USD' }, '"Caja" es una cuenta en ARS y el movimiento está en USD'],
  ['sin moneda contra la cuenta en dólares', { cuenta: 'Dolares' }, 'pesos o dólares'],
]) {
  test(`J7 gasto en ${caso}: no se carga y se avisa`, async ({ cmPage }) => {
    await plata(cmPage);
    for (const confirm of [false, true]) expect(await cargar(cmPage, { ...extra, confirm })).toContain(aviso);
    expect(await saldos(cmPage)).toEqual(SIN_TOCAR);
  });
}

test('J7 cuenta en pesos sin moneda: igual que siempre', async ({ cmPage }) => {
  await preparar(cmPage);
  await plata(cmPage);
  await cargar(cmPage, { cuenta: 'Caja', confirm: true });
  expect(await saldos(cmPage)).toEqual({ caja: 990, usd: 500, n: 2 });
  expect(await nuevo(cmPage)).toMatchObject({ currency: 'ARS', accountId: 'c1' });
  await chat(cmPage, 'undo_last', {});
  expect(await saldos(cmPage)).toEqual(SIN_TOCAR);
});

// ── Fecha del movimiento cargado por chat: igual que la pantalla de Finanzas ──
// Hoy es 10/12/2026; hay un movimiento en noviembre para que ese mes exista en Actividad.
const conFecha = async (page) => {
  await page.clock.setFixedTime(new Date(2026, 11, 10, 12, 0));
  await preparar(page);
  await plata(page);
  await page.evaluate(() => { S.transactions.push({ id: 'n1', date: '2026-11-02', name: 'Viejo', type: 'expense', amount: 1, currency: 'ARS', accountId: 'c1', category: '' }); });
};
const BASE = { caja: 1000, usd: 500, n: 2 };
const llega = (page, y, m, d) => page.clock.setFixedTime(new Date(y, m, d, 12, 0)).then(() => page.evaluate(() => { applyPendingScheduledExpenses(); applyPendingScheduledExpenses(); }));

for (const [caso, fecha, guardada, dia] of [
  ['de un mes futuro queda pendiente al día 1', '2027-01-15', '2027-01-01', [2027, 0, 1]],
  ['de un día futuro de este mes queda pendiente hasta ese día', '2026-12-20', '2026-12-20', [2026, 11, 20]],
]) {
  test(`J8 gasto ${caso} y descuenta una sola vez cuando llega`, async ({ cmPage }) => {
    await conFecha(cmPage);
    const previa = await cargar(cmPage, { cuenta: 'Caja', fecha });
    const hecho = await cargar(cmPage, { cuenta: 'Caja', fecha, confirm: true });
    expect(await saldos(cmPage)).toEqual({ ...BASE, n: 3 });
    for (const r of [previa, hecho]) expect(r).toContain('pendiente');
    expect(await nuevo(cmPage)).toMatchObject({ date: guardada, pending: true });
    await llega(cmPage, ...dia);
    expect(await saldos(cmPage)).toEqual({ caja: 990, usd: 500, n: 3 });
    await chat(cmPage, 'undo_last', {});
    expect(await saldos(cmPage)).toEqual(BASE);
  });
}

test('J8 «undo» de un gasto todavía pendiente lo saca sin mover saldos', async ({ cmPage }) => {
  await conFecha(cmPage);
  await cargar(cmPage, { cuenta: 'Caja', fecha: '2027-01-15', confirm: true });
  await chat(cmPage, 'undo_last', {});
  expect(await saldos(cmPage)).toEqual(BASE);
});

for (const [caso, extra, esperado, caja] of [
  ['gasto de un mes pasado: descuenta ya', { fecha: '2026-11-15' }, { date: '2026-11-15', pending: false }, 990],
  ['gasto de ayer: descuenta ya', { fecha: '2026-12-09' }, { date: '2026-12-09', pending: false }, 990],
  ['gasto sin fecha: hoy', {}, { date: '2026-12-10', pending: false }, 990],
  ['ingreso de un mes futuro: entra ya, con fecha del día 1', { tipo: 'ingreso', fecha: '2027-01-15' }, { date: '2027-01-01', pending: false }, 1010],
]) {
  test(`J8 ${caso}`, async ({ cmPage }) => {
    await conFecha(cmPage);
    await cargar(cmPage, { cuenta: 'Caja', confirm: true, ...extra });
    expect(await nuevo(cmPage)).toMatchObject(esperado);
    expect(await saldos(cmPage)).toEqual({ caja, usd: 500, n: 3 });
  });
}

test('J8 fecha inválida o de un mes que la pantalla no ofrece: no se carga y se avisa', async ({ cmPage }) => {
  await conFecha(cmPage);
  for (const fecha of ['2026-02-30', '15/12/2026', 'mañana', '2026-13-01', '2019-05-01', '2028-01-01']) {
    for (const confirm of [false, true]) expect(await cargar(cmPage, { cuenta: 'Caja', fecha, confirm }), fecha).toMatch(/^No cargué nada/);
  }
  expect(await saldos(cmPage)).toEqual(BASE);
});

// ── Borrar un proyecto por chat: al confirmar va por id ──
const arbol = (page) => page.evaluate(() => Proyectos.get('vida').map((n) => n.id));
const proyecto = (page) => page.evaluate(() => { const a = Proyectos.get('vida'); a.length = 0; a.push({ id: 'a', label: 'Leer mucho', done: false, children: [] }); Proyectos.save('vida'); });
const otroProyecto = (page) => page.evaluate(() => { Proyectos.get('vida').unshift({ id: 'b', label: 'Leer', done: false, children: [] }); Proyectos.save('vida'); });
const borrarP = (page, extra) => chat(page, 'delete_project', { tab: 'vida', search: 'leer', ...extra });

test('J9 borrar un proyecto por chat: se borra el elegido al preguntar, aunque aparezca otro que coincide', async ({ cmPage }) => {
  await preparar(cmPage);
  await proyecto(cmPage);
  const previa = await borrarP(cmPage);
  expect(await arbol(cmPage)).toEqual(['a']);
  await otroProyecto(cmPage);
  await borrarP(cmPage, { id: 'a', confirm: true });
  expect(await arbol(cmPage)).toEqual(['b']);
  expect(previa).toContain('"Leer mucho"');
  expect(previa).toContain('id "a"');
  await chat(cmPage, 'undo_last', {});
  expect(await arbol(cmPage)).toContain('a');
});

test('J9 confirmar sin id, o con uno que ya no existe, no borra nada', async ({ cmPage }) => {
  await preparar(cmPage);
  await proyecto(cmPage);
  await otroProyecto(cmPage);
  expect(await borrarP(cmPage, { confirm: true })).toContain('id "b"');
  expect(await arbol(cmPage)).toEqual(['b', 'a']);
  expect(await borrarP(cmPage, { id: 'zzz', confirm: true })).toContain('no borré nada');
  expect(await arbol(cmPage)).toEqual(['b', 'a']);
});

// ── Mensajes repetidos entre equipos ──
// Con clave de Anthropic el historial viaja tal cual: se guarda cada cuerpo que sale hacia el modelo.
async function modelo(page) {
  const cuerpos = [];
  await page.route('https://api.anthropic.com/**', (r) => { cuerpos.push(r.request().postDataJSON()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text: 'respuesta' }], stop_reason: 'end_turn' }) }); });
  return cuerpos;
}
const conversar = async (page, historia) => { const cuerpos = await modelo(page); await preparar(page); await abrirChat(page, historia, 'sk-ant-prueba'); return cuerpos; };
const foto = (page) => page.evaluate(() => JSON.parse(JSON.stringify(S)));
const poner = (page, s) => page.evaluate((x) => { S = JSON.parse(JSON.stringify(x)); }, s);
// Volver a entrar al chat: memoria y pantalla salen de lo guardado.
const reabrir = (page) => page.evaluate(() => { document.getElementById('agent-messages').innerHTML = ''; document.getElementById('agent-panel').classList.remove('open'); agentToggle(); });
// Dos equipos desde el mismo historial, cada uno sin ver al otro.
async function dosEquipos(page, enA, enB) {
  const base = await foto(page);
  await enA();
  const deA = await foto(page);
  await poner(page, base);
  await enB();
  return { base, deA, deB: await foto(page) };
}
const combinar = (page, base, local, nube) => page.evaluate(([b, l, n]) => {
  S = JSON.parse(JSON.stringify(_mergeStates(b, l, n)));
  const h = S.agentChat;
  return { log: h.displayLog.map((m) => m.text), api: h.apiHist.map((m) => m.content) };
}, [base, local, nube]);
const soloRolYContenido = (cuerpo) => expect([...new Set(cuerpo.messages.flatMap((m) => Object.keys(m)))].sort()).toEqual(['content', 'role']);

for (const [caso, textoB] of [['uno escribe «sí» y el otro otra cosa', 'B1'], ['los dos escriben «sí»', 'sí']]) {
  test(`J10 repetidos: ${caso}; no se pierde ningún mensaje, en los dos sentidos`, async ({ cmPage }) => {
    const cuerpos = await conversar(cmPage, ['sí', 'ok']);
    const { base, deA, deB } = await dosEquipos(cmPage, () => enviar(cmPage, 'sí'), () => enviar(cmPage, textoB));
    const A = ['sí', 'respuesta'], B = [textoB, 'respuesta'];
    expect(await combinar(cmPage, base, deB, deA)).toEqual(todos(['sí', 'ok', ...A, ...B]));
    expect(await combinar(cmPage, base, deA, deB)).toEqual(todos(['sí', 'ok', ...B, ...A]));
    await reabrir(cmPage);
    await enviar(cmPage, 'sigo');
    const ultimo = cuerpos[cuerpos.length - 1];
    soloRolYContenido(ultimo);
    expect(ultimo.messages.map((m) => m.content)).toEqual(['sí', 'ok', ...B, ...A, 'sigo']);
    expect(ultimo.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user']);
    cuerpos.forEach(soloRolYContenido);
  });
}

test('J10 repetidos: viejos sin marca y nuevos mezclados; los viejos quedan como están y recombinar no cambia nada', async ({ cmPage }) => {
  await conversar(cmPage, ['sí', 'ok']);
  await enviar(cmPage, 'sí');   // ya marcado, forma parte de la base
  const { base, deA, deB } = await dosEquipos(cmPage, () => enviar(cmPage, 'sí'), () => enviar(cmPage, 'sí'));
  const esperado = todos(['sí', 'ok', 'sí', 'respuesta', 'sí', 'respuesta', 'sí', 'respuesta']);
  expect(await combinar(cmPage, base, deA, deB)).toEqual(esperado);
  const junto = await foto(cmPage);
  expect(await combinar(cmPage, deB, junto, deB)).toEqual(esperado);
  expect(await combinar(cmPage, base, junto, junto)).toEqual(esperado);
  expect(await combinar(cmPage, base, junto, deA)).toEqual(esperado);
  const marcas = await cmPage.evaluate(() => S.agentChat.apiHist.map((m) => m.mid || null));
  expect(marcas.slice(0, 2)).toEqual([null, null]);
  expect(new Set(marcas.slice(2)).size).toBe(6);
});

test('J10 repetidos con el historial recortado por tamaño: quedan los dos turnos y el pedido empieza por una pregunta', async ({ cmPage }) => {
  const cuerpos = await conversar(cmPage, Array.from({ length: 40 }, (_, i) => 'v' + i));
  const { base, deA, deB } = await dosEquipos(cmPage, () => enviar(cmPage, 'sí'), () => enviar(cmPage, 'sí'));
  const h = await combinar(cmPage, base, deA, deB);
  expect(h.api.slice(0, 1)).toEqual(['v2']);
  expect(h.api.slice(-4)).toEqual(['sí', 'respuesta', 'sí', 'respuesta']);
  expect(h.api).toHaveLength(42);
  await reabrir(cmPage);
  await enviar(cmPage, 'sigo');
  const ultimo = cuerpos[cuerpos.length - 1];
  soloRolYContenido(ultimo);
  expect(ultimo.messages[0]).toEqual({ role: 'user', content: 'v2' });
  expect((await historial(cmPage)).api.length).toBeLessThanOrEqual(40);
});

test('J10 repetidos: borrar el historial en un equipo saca lo viejo y deja lo nuevo del otro', async ({ cmPage }) => {
  await conversar(cmPage, ['sí', 'ok']);
  const { base, deA, deB } = await dosEquipos(cmPage, () => cmPage.evaluate(() => agentClear()), () => enviar(cmPage, 'sí'));
  for (const [l, n] of [[deA, deB], [deB, deA]]) {
    const h = await combinar(cmPage, base, l, n);
    expect(h.api).toEqual(['sí', 'respuesta']);
    expect(h.log.filter((t) => t === 'ok' || t === 'sí' || t === 'respuesta')).toEqual(['sí', 'respuesta']);
  }
});

test('J10 el pedido al modelo sale sin herramientas sueltas; lo guardado no se toca', async ({ cmPage }) => {
  const cuerpos = await conversar(cmPage, []);
  await cmPage.evaluate(() => {
    const uso = (id) => ({ type: 'tool_use', id, name: 'get_app_state', input: {} });
    const res = (id) => ({ type: 'tool_result', tool_use_id: id, content: 'ok' });
    S.agentChat = { apiHist: [
      { role: 'assistant', content: 'resto' },
      { role: 'user', content: 'p1' }, { role: 'assistant', content: [uso('t1')] },
      { role: 'user', content: 'p2' }, { role: 'user', content: [res('zz')] }, { role: 'assistant', content: 'r2' },
      { role: 'user', content: 'p3', mid: 'm1' }, { role: 'assistant', content: [{ type: 'text', text: 'miro' }, uso('t2'), uso('t3')], mid: 'm2' }, { role: 'user', content: [res('t2')], mid: 'm3' },
    ], displayLog: [{ role: 'user', text: 'p1' }], updatedAt: Date.now() };
  });
  await reabrir(cmPage);
  await enviar(cmPage, 'sigo');
  const t2 = { type: 'tool_use', id: 't2', name: 'get_app_state', input: {} };
  expect(cuerpos[0].messages).toEqual([
    { role: 'user', content: 'p1' }, { role: 'user', content: 'p2' }, { role: 'assistant', content: 'r2' },
    { role: 'user', content: 'p3' }, { role: 'assistant', content: [{ type: 'text', text: 'miro' }, t2] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't2', content: 'ok' }] },
    { role: 'user', content: 'sigo' },
  ]);
  expect(await cmPage.evaluate(() => JSON.stringify(S.agentChat.apiHist))).toContain('"t1"');
  soloRolYContenido(cuerpos[0]);
});

// ── Voz: un movimiento sin moneda contra una cuenta en dólares ──
const enDolares = { name: 'Nafta', amount: 10, type: 'expense', account: 'Dolares' };
const PREGUNTA = "The account 'Dolares' is in USD, sir. Is that pesos or dollars?";
const usd = (page) => page.evaluate(() => ({ usd: S.accounts[1].balance, n: S.transactions.length }));
async function dictar(page, args) {
  await preparar(page);
  await plata(page);
  await escuchar(page, 'add_transaction', args);
  await oir(page, 'jarvis anotá diez de nafta en la cuenta dolares');
}

for (const [tipo, saldo] of [['expense', 490], ['income', 510]]) {
  test(`J11 voz, ${tipo} sin moneda en cuenta en dólares: pregunta, y «dólares» completa la carga una vez`, async ({ cmPage }) => {
    await dictar(cmPage, { ...enDolares, type: tipo });
    await expect.poll(() => dicho(cmPage)).toBe(PREGUNTA);
    expect(await usd(cmPage)).toEqual({ usd: 500, n: 1 });
    await oir(cmPage, 'en dólares.');
    await expect.poll(() => dicho(cmPage)).toBe('Done, sir.');
    expect(await usd(cmPage)).toEqual({ usd: saldo, n: 2 });
    expect(await nuevo(cmPage)).toMatchObject({ currency: 'USD', accountId: 'u1' });
  });
}

test('J11 voz: contestar «pesos» no carga nada en la cuenta en dólares', async ({ cmPage }) => {
  await dictar(cmPage, enDolares);
  await expect.poll(() => dicho(cmPage)).toBe(PREGUNTA);
  await oir(cmPage, 'pesos');
  await expect.poll(() => dicho(cmPage)).toContain('is in USD, not ARS');
  expect(await usd(cmPage)).toEqual({ usd: 500, n: 1 });
});

test('J11 voz: otra orden en vez de la moneda no se toma como respuesta', async ({ cmPage }) => {
  await dictar(cmPage, enDolares);
  await expect.poll(() => dicho(cmPage)).toBe(PREGUNTA);
  await oir(cmPage, 'gasté quinientos pesos en comida');
  await expect.poll(() => cmPage.evaluate(() => window.__dicho.length)).toBe(3);
  expect(await dicho(cmPage)).toBe(PREGUNTA);   // fue al modelo, que repite el pedido
  expect(await usd(cmPage)).toEqual({ usd: 500, n: 1 });
});

test('J11 voz: con la moneda dicha se usa; cuenta en pesos sin moneda igual que siempre; la ayuda pide no adivinarla', async ({ cmPage }) => {
  await plata(cmPage);
  expect((await voz(cmPage, 'add_transaction', { ...enDolares, currency: 'usd' })).ok).toBe(true);
  expect(await usd(cmPage)).toEqual({ usd: 490, n: 2 });
  expect(await nuevo(cmPage)).toMatchObject({ currency: 'USD' });
  expect((await voz(cmPage, 'add_transaction', { ...enDolares, account: 'Caja' })).ok).toBe(true);
  expect(await nuevo(cmPage)).toMatchObject({ currency: 'ARS', accountId: 'c1' });
  expect(await cmPage.evaluate(() => JARVIS_BRAIN.ACTIONS_HELP)).toMatch(/currency \(ARS\|USD, only if the user said it/);
});

test('J10 la bienvenida mostrada en los dos equipos queda una sola vez al combinar', async ({ cmPage }) => {
  await conversar(cmPage, []);
  const { base, deA, deB } = await dosEquipos(cmPage, () => enviar(cmPage, 'a1'), async () => { await reabrir(cmPage); await enviar(cmPage, 'b1'); });
  for (const [l, n] of [[deA, deB], [deB, deA]]) {
    const { log } = await combinar(cmPage, base, l, n);
    expect(log.filter((t) => t.startsWith('Hola'))).toHaveLength(1);
    expect(log).toEqual(expect.arrayContaining(['a1', 'b1']));
  }
});
