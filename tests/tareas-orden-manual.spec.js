// Orden a mano de las tareas: la posición en que se suelta una tarea queda fija (g.ord) hasta que se mueva ella u otras.
// Todo con arrastre REAL (mouse sobre la manija en Planificación / sobre la fila en la tarjeta). Datos inventados; el reloj se fija con page.clock.
// Un cuadro donde nadie movió nada se ve igual que siempre (orden automático por hora / franja / importancia).
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const { abrirCuadro, esMovil } = require('./support/matriz');

const HOY = '2026-11-24';
const hora = (page, d, hh, mm) => page.clock.setFixedTime(new Date(2026, 10, d, hh, mm));

// Deja el día con las tareas dadas (q 'ui' por defecto), la hora fija y la lista a mano: en escritorio la de Planificación (con manija);
// en el celular (≤600 px) Planificación no tiene manija: se arrastra la fila de la tarjeta de la sección (mantener apretado en pantalla táctil).
async function armar(page, hh, mm, goals, extra) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await hora(page, 24, hh, mm);
  await page.evaluate(([gs, ex]) => {
    S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'om' + i, done: false, q: 'ui', priority: 'high', ...g }));
    if (ex && ex.reglas) S.goalRepeats = ex.reglas;
    if (ex && ex.manana) S.goals[getTomorrow()] = ex.manana.map((g, i) => ({ id: 'omt' + i, done: false, q: 'ui', priority: 'high', ...g }));
    ensureGoalRepeats();
    saveState(); renderGoals();
  }, [goals, extra || null]);
  await abrirLista(page);
}
async function abrirLista(page) {
  if (!esMovil(page)) {
    await page.evaluate(() => plannerOverlayOpen());
    await expect(page.locator('#ov-planner')).toHaveClass(/show/);
    await expect(page.locator('#metas-hoy-card')).toBeVisible();
  } else await expect(page.locator('#metas-readonly-card')).toBeVisible();
  await abrirCuadro(page, 'ui');
}
const lista = (page) => esMovil(page) ? page.locator('#metas-readonly-card') : page.locator('#goalList');
const principal = (page, q = 'ui') => lista(page).locator(`.tl-q[data-q="${q}"] .tl-q-list .mrd-item`);
const textos = (page, q = 'ui') => principal(page, q).locator('.mrd-text');
const fila = (page, t, q = 'ui') => principal(page, q).filter({ hasText: t });
const asa = (page, t, q = 'ui') => fila(page, t, q).locator(esMovil(page) ? '.mrd-text' : '.goal-drag');
const ords = (page, f = HOY) => page.evaluate((d) => (S.goals[d] || []).map((g) => [g.text, g.ord === undefined ? null : g.ord]), f);
const porOrd = async (page, f = HOY) => (await ords(page, f)).filter(([, o]) => o != null).sort((a, b) => a[1] - b[1]).map(([t]) => t);

// Arrastre real. origen = lo que se agarra (manija o fila); filaOrigen = la fila que se mueve; destino = fila (o lista) sobre la que se suelta.
// Antes de soltar espera (por estado, no por tiempo) a que la fila ya esté en su nuevo lugar.
async function arrastrar(page, origen, filaOrigen, destino, modo, frac) {
  await origen.scrollIntoViewIfNeeded();
  const a = await origen.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 6, a.y + a.height / 2 + (modo === 'antes' ? -8 : 8), { steps: 4 });
  let k = 0;   // el arrastre empieza de verdad cuando Sortable marca la fila (sortable-ghost): se espera ese estado, no un tiempo
  await expect.poll(async () => { await page.mouse.move(a.x + a.width / 2 + 6 + (k % 3), a.y + a.height / 2 + (modo === 'antes' ? -1 : 1) * (8 + 4 * (k++ % 4))); return page.evaluate(() => !!document.querySelector('.sortable-ghost')); }).toBe(true);
  const eo = await page.evaluateHandle(() => document.querySelector('.sortable-ghost')), ed = await destino.elementHandle();   // los nodos se toman ya empezado el arrastre (un re-pintado anterior los habría cambiado)
  const b = await destino.boundingBox();
  const y = frac ? b.y + b.height * frac : modo === 'antes' ? b.y + b.height * 0.6 : modo === 'despues' ? b.y + b.height * 0.75 : b.y + b.height / 2;
  const x0 = a.x + a.width / 2 + 6, y0 = a.y + a.height / 2 + (modo === 'antes' ? -8 : 8), x1 = b.x + b.width / 2;
  for (let i = 1; i <= 10; i++) {   // en tramos, con una consulta a la página entre uno y otro (Sortable reordena con los eventos de arrastre)
    await page.mouse.move(x1, y0 + (y - y0) * i / 10, { steps: 3 });
    await page.evaluate(() => document.body.offsetHeight);
  }
  let n = 0;
  const ys = frac ? [y] : [y, b.y + b.height * 0.9, b.y + b.height * 0.7, b.y + b.height * 0.4];
  await expect.poll(async () => { await page.mouse.move(b.x + b.width / 2 + (n % 2), ys[n++ % ys.length]); return page.evaluate(([o, d, m]) => {
    if (m === 'dentro') return o.parentElement === d;
    const pos = d.compareDocumentPosition(o);
    return m === 'antes' ? !!(pos & Node.DOCUMENT_POSITION_PRECEDING) : !!(pos & Node.DOCUMENT_POSITION_FOLLOWING);
  }, [eo, ed, modo]); }).toBe(true);   // cada vuelta mueve el mouse un pixel: Sortable reordena con los eventos de arrastre
  await page.mouse.up();
}
const mover = (page, t, destino, modo, q = 'ui') => arrastrar(page, asa(page, t, q), fila(page, t, q), destino, modo);

// Recarga de verdad. El login sale con una transición: con «reducir movimiento» no termina, así que se vuelve a activar recién después.
async function recargarYEntrar(page, d, hh, mm) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await hora(page, d, hh, mm);   // el reloj simulado se reinstala al recargar (pausado): se vuelve a fijar la hora, con los temporizadores corriendo
  await waitForBoot(page);
  await completeLoginOverlay(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
}
async function recargar(page, d, hh, mm) {
  await recargarYEntrar(page, d, hh, mm);
  await page.evaluate(() => renderGoals());
  await abrirLista(page);
}

const BASE = [
  { text: 'Llamar al banco', time: '10:30' },
  { text: 'Imprimir boleta', franja: 'm' },
  { text: 'Sin hora A' },
  { text: 'Sin hora B' },
];

test('1) subir una sin hora por encima de una con hora: se queda, sin separar «Sin horario», y sigue tras recargar', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, 11, 10, BASE);
  await expect(textos(cmPage)).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Sin hora A', 'Sin hora B']);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-sub')).toHaveCount(1);   // sin ningún orden a mano: como siempre
  const captura = process.env.CM_CAPTURAS_ORDEN;
  const ancho = (cmPage.viewportSize() || {}).width;
  if (captura) { fs.mkdirSync(captura, { recursive: true }); await cmPage.screenshot({ path: path.join(captura, `antes-${ancho}.png`) }); }
  await mover(cmPage, 'Sin hora B', fila(cmPage, 'Llamar al banco'), 'antes');
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-sub')).toHaveCount(0);   // un cuadro con orden a mano muestra una sola lista
  expect(await porOrd(cmPage)).toEqual(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  expect((await ords(cmPage)).every(([, o]) => typeof o === 'number')).toBe(true);   // se numera TODO el cuadro
  if (captura) await cmPage.screenshot({ path: path.join(captura, `despues-${ancho}.png`) });
  await recargar(cmPage, 24, 11, 10);
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  expect(consoleErrors).toEqual([]);
});

test('2) bajar una con hora por debajo de una sin hora: se queda donde se soltó', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, BASE);
  await mover(cmPage, 'Llamar al banco', fila(cmPage, 'Sin hora A'), 'despues');
  await expect(textos(cmPage)).toHaveText(['Imprimir boleta', 'Sin hora A', 'Llamar al banco', 'Sin hora B']);
  expect(await porOrd(cmPage)).toEqual(['Imprimir boleta', 'Sin hora A', 'Llamar al banco', 'Sin hora B']);
  // Repintar (lo que pasa al volver a la pestaña, editar algo, el tic de 30 s) no la devuelve a su lugar de antes.
  await cmPage.evaluate(() => { _tlRepintar(); renderGoals(); });
  await expect(textos(cmPage)).toHaveText(['Imprimir boleta', 'Sin hora A', 'Llamar al banco', 'Sin hora B']);
  expect(consoleErrors).toEqual([]);
});

test('3) no se mueve al pasar la hora (mañana → tarde → noche) ni al día siguiente; las vencidas no se pliegan', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, BASE);
  await mover(cmPage, 'Sin hora B', fila(cmPage, 'Llamar al banco'), 'antes');
  const esperado = ['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A'];
  await expect(textos(cmPage)).toHaveText(esperado);
  for (const [hh, mm] of [[14, 0], [21, 30]]) {
    await hora(cmPage, 24, hh, mm);
    await cmPage.evaluate(() => _tlRepintar());
    await expect(textos(cmPage)).toHaveText(esperado);
    await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes')).toHaveCount(0);   // no se pliegan en «quedaron de antes»
  }
  // La de las 10:30 ya venció: queda en su lugar, con la marca de vencida.
  await expect(fila(cmPage, 'Llamar al banco').locator('.mrd-time')).toHaveClass(/late/);
  // Al día siguiente son arrastradas: mismo lugar, sin contar en el progreso, y conservan su ord.
  await hora(cmPage, 25, 9, 0);
  await cmPage.evaluate(() => { renderGoals(); });
  await expect(textos(cmPage)).toHaveText(esperado);
  await expect(principal(cmPage).first()).toHaveClass(/mrd-arrastrada/);
  expect(await cmPage.evaluate(() => (S.goals[getActiveDate()] || []).length)).toBe(0);
  expect((await porOrd(cmPage, HOY))).toEqual(esperado);
  expect(consoleErrors).toEqual([]);
});

test('4) marcar y desmarcar, editar el texto o el horario no la cambian de lugar; las hechas vuelven a su sitio', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, 11, 10, BASE);
  await mover(cmPage, 'Sin hora B', fila(cmPage, 'Llamar al banco'), 'antes');
  const esperado = ['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A'];
  await expect(textos(cmPage)).toHaveText(esperado);
  // marcar → pasa al plegado «hechas»; desmarcar → vuelve a su lugar
  await fila(cmPage, 'Imprimir boleta').locator('.mrd-check').click();
  await lista(cmPage).locator('.tl-sel button[data-f="m"]').click();   // cambiar de vista suelta a la recién tildada: pasa al plegado
  await lista(cmPage).locator('.tl-q[data-q="ui"] .tl-dfold').click();
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-done-rows .mrd-text')).toHaveText(['Imprimir boleta']);
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Sin hora A']);
  await lista(cmPage).locator('.tl-q[data-q="ui"] .tl-done-rows .mrd-check').click();
  await expect(textos(cmPage)).toHaveText(esperado);
  // editar el texto (clic + Enter)
  const tx = fila(cmPage, 'Sin hora A').locator('.mrd-text');
  await tx.click(); await tx.fill('Sin hora A editada'); await tx.press('Enter');
  await cmPage.evaluate(() => renderGoals());
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A editada']);
  // editar el horario (le pone hora a la de arriba)
  await cmPage.evaluate(() => {
    const i = S.goals[getActiveDate()].findIndex((g) => g.text === 'Sin hora B');
    openGoalHora(getActiveDate(), i); _ghSetMode('hora'); document.getElementById('ghTime').value = '08:00'; saveGoalHora();
  });
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A editada']);
  expect(consoleErrors).toEqual([]);
});

test('5) una tarea nueva no desplaza a las que ya tienen lugar: va al final', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, [{ text: 'Llamar al banco', time: '10:30' }, { text: 'Sin hora A' }, { text: 'Sin hora B' }]);
  await mover(cmPage, 'Sin hora B', fila(cmPage, 'Llamar al banco'), 'antes');
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Sin hora A']);
  await cmPage.evaluate(() => openAddGoalToday('ui'));
  await cmPage.fill('#newGoalText', 'Nueva con hora');
  await cmPage.fill('#newGoalTime', '07:00');
  await cmPage.click('#modal-add-goal button:has-text("Agregar")');
  await expect(cmPage.locator('#modal-add-goal')).not.toHaveClass(/open/);
  await expect(textos(cmPage)).toHaveText(['Sin hora B', 'Llamar al banco', 'Sin hora A', 'Nueva con hora']);
  expect(consoleErrors).toEqual([]);
});

test('6) repetida: al otro día la instancia nueva entra en el mismo lugar (el orden queda también en su regla)', async ({ cmPage, consoleErrors }) => {
  const regla = { id: 'grOrd', text: 'Repetida diaria', q: 'ui', priority: 'high', time: null, byDays: [0, 1, 2, 3, 4, 5, 6], startDate: '2026-11-01', skips: [] };
  await armar(cmPage, 11, 10, [{ text: 'Otra uno' }, { text: 'Otra dos' }], { reglas: [regla] });
  await expect(textos(cmPage)).toHaveText(['Otra uno', 'Otra dos', 'Repetida diaria']);
  await mover(cmPage, 'Repetida diaria', fila(cmPage, 'Otra uno'), 'antes');
  await expect(textos(cmPage)).toHaveText(['Repetida diaria', 'Otra uno', 'Otra dos']);
  const r = await cmPage.evaluate(() => ({ regla: S.goalRepeats[0].ord, hoy: S.goals['2026-11-24'].find((g) => g.repId).ord, man: (S.goals['2026-11-25'] || []).find((g) => g.repId) }));
  expect(typeof r.regla).toBe('number');
  expect(r.regla).toBe(r.hoy);
  expect(r.man && r.man.ord).toBe(r.regla);   // la instancia que ya existía para mañana también
  await hora(cmPage, 25, 9, 0);
  await cmPage.evaluate(() => renderGoals());
  await expect(textos(cmPage)).toHaveText(['Repetida diaria', 'Otra uno', 'Otra dos']);
  expect(consoleErrors).toEqual([]);
});

test('7) dos cuadros: soltar en otro cuadro cambia la categoría y queda en el punto soltado; el selector ⇅ la manda al final', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  test.skip(esMovil(cmPage), 'a 390 px se ve un cuadro por vez');
  await cmPage.setViewportSize({ width: 1280, height: 900 });
  await armar(cmPage, 11, 10, [
    { text: 'Uno ui' }, { text: 'Dos ui' },
    { text: 'Ni C', q: 'ni', priority: 'mid' }, { text: 'Ni D', q: 'ni', priority: 'mid' },
    { text: 'Nn E', q: 'nn', priority: 'low' },
  ]);
  await mover(cmPage, 'Uno ui', fila(cmPage, 'Ni D', 'ni'), 'antes');
  await expect(textos(cmPage, 'ni')).toHaveText(['Ni C', 'Uno ui', 'Ni D']);
  const e = await cmPage.evaluate(() => S.goals[getActiveDate()].find((g) => g.text === 'Uno ui'));
  expect(e.q).toBe('ni'); expect(e.priority).toBe('mid');
  await expect(textos(cmPage, 'ui')).toHaveText(['Dos ui']);
  // ⇅: una de otro cuadro llega al final del cuadro que ya tiene orden a mano
  await fila(cmPage, 'Nn E', 'nn').locator('.goal-q-sel').selectOption('ni');
  await expect(textos(cmPage, 'ni')).toHaveText(['Ni C', 'Uno ui', 'Ni D', 'Nn E']);
  await recargar(cmPage, 24, 11, 10);
  await expect(textos(cmPage, 'ni')).toHaveText(['Ni C', 'Uno ui', 'Ni D', 'Nn E']);
  expect(consoleErrors).toEqual([]);
});

test('8) con más de 4 y una franja elegida: las ocultas conservan su lugar relativo', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, [
    { text: 'Llamar al banco', time: '10:30' }, { text: 'Imprimir boleta', franja: 'm' },
    { text: 'Informe macro', time: '17:00' }, { text: 'Estudiar Yale', franja: 't' }, { text: 'Entrenar BJJ', time: '20:00' },
    { text: 'Sin uno' }, { text: 'Sin dos' }, { text: 'Sin tres' },
  ]);
  // Franja de la mañana: se ven 4 de las 5 que corresponden (Informe, Yale y BJJ quedan fuera por la franja) y «+ 1 más».
  await expect(textos(cmPage)).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Sin uno', 'Sin dos']);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-more')).toHaveText(/\+ 1 más/);
  await mover(cmPage, 'Sin dos', fila(cmPage, 'Imprimir boleta'), 'antes');
  await expect(textos(cmPage)).toHaveText(['Llamar al banco', 'Sin dos', 'Imprimir boleta', 'Sin uno']);
  const total = ['Llamar al banco', 'Sin dos', 'Imprimir boleta', 'Informe macro', 'Estudiar Yale', 'Entrenar BJJ', 'Sin uno', 'Sin tres'];
  expect(await porOrd(cmPage)).toEqual(total);   // las ocultas siguen en su lugar relativo
  // Todo el día + «más»: el mismo orden completo
  await lista(cmPage).locator('.tl-sel button[data-f="all"]').click();
  await lista(cmPage).locator('.tl-q[data-q="ui"] .tl-more').click();
  await expect(textos(cmPage)).toHaveText(total);
  expect(consoleErrors).toEqual([]);
});

test('9) el merge real con el otro equipo (que edita el texto de otra tarea a la vez) conserva el orden y la edición', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, [{ text: 'Tarea A' }, { text: 'Tarea B' }, { text: 'Tarea C' }]);
  const base = await cmPage.evaluate(() => JSON.parse(JSON.stringify(S.goals[getActiveDate()])));
  await mover(cmPage, 'Tarea C', fila(cmPage, 'Tarea A'), 'antes');
  await expect(textos(cmPage)).toHaveText(['Tarea C', 'Tarea A', 'Tarea B']);
  const r = await cmPage.evaluate((b) => {
    const local = JSON.parse(JSON.stringify(S.goals[getActiveDate()]));
    const nube = JSON.parse(JSON.stringify(b)); nube.find((g) => g.text === 'Tarea B').text = 'Tarea B editada en el otro equipo';
    const m = _merge3({ goals: { x: b } }, { goals: { x: local } }, { goals: { x: nube } }).goals.x;
    S.goals[getActiveDate()] = m; renderGoals();
    return m.map((g) => [g.text, g.ord]);
  }, base);
  const ordDe = (t) => (r.find(([x]) => x === t) || [])[1];
  expect(typeof ordDe('Tarea B editada en el otro equipo')).toBe('number');   // la edición de la nube y el orden local conviven
  expect(r.length).toBe(3);
  await expect(textos(cmPage)).toHaveText(['Tarea C', 'Tarea A', 'Tarea B editada en el otro equipo']);
  expect(consoleErrors).toEqual([]);
});

test('10) Plan Mañana: una sin hora subida por encima de una de la tarde se queda', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await cmPage.emulateMedia({ reducedMotion: 'reduce' });
  await cmPage.click('.nav-btn[data-tab="vida"]');
  await hora(cmPage, 24, 11, 10);
  await cmPage.evaluate(() => {
    S.goals[getTomorrow()] = [{ id: 'pm0', text: 'Con hora', done: false, q: 'ui', priority: 'high', time: '10:00' }, { id: 'pm1', text: 'Por la tarde', done: false, q: 'ui', priority: 'high', franja: 't' }, { id: 'pm2', text: 'Sin hora X', done: false, q: 'ui', priority: 'high' }];
    saveState(); renderGoals(); plannerOverlayOpen();
  });
  await expect(cmPage.locator('#tomorrow-card')).toBeVisible();   // Plan Mañana vive dentro de Planificación
  const items = cmPage.locator('#tomorrowList .goal-item');
  const tx = cmPage.locator('#tomorrowList .goal-item .goal-text-el');
  await expect(tx).toHaveText(['Con hora', 'Por la tarde', 'Sin hora X']);
  const f = (t) => items.filter({ hasText: t });
  // Playwright no logra reordenar esta lista con el mouse de forma estable (la de Planificación sí): se mueve el nodo y se dispara el onEnd real de Sortable.
  await cmPage.evaluate(() => {
    const lista = document.getElementById('tomorrowList');
    const x = [...lista.children].find((e) => e.textContent.includes('Sin hora X')), t = [...lista.children].find((e) => e.textContent.includes('Por la tarde'));
    lista.insertBefore(x, t);
    Sortable.get(lista).options.onEnd({ item: x, from: lista, to: lista });
  });
  await expect(tx).toHaveText(['Con hora', 'Sin hora X', 'Por la tarde']);
  await cmPage.evaluate(() => renderGoals());
  await expect(tx).toHaveText(['Con hora', 'Sin hora X', 'Por la tarde']);
  await recargarYEntrar(cmPage, 24, 11, 10);
  await cmPage.click('.nav-btn[data-tab="vida"]');
  await hora(cmPage, 24, 11, 10);
  await cmPage.evaluate(() => { renderGoals(); plannerOverlayOpen(); });
  await expect(cmPage.locator('#tomorrow-card')).toBeVisible();
  await expect(tx).toHaveText(['Con hora', 'Sin hora X', 'Por la tarde']);
  expect(consoleErrors).toEqual([]);
});

test('11) la tarjeta de la sección (sin manija): arrastrar la fila también deja la tarea fija', async ({ cmPage, consoleErrors }) => {
  await cmPage.emulateMedia({ reducedMotion: 'reduce' });
  await cmPage.click('.nav-btn[data-tab="vida"]');
  await hora(cmPage, 24, 11, 10);
  await cmPage.evaluate((gs) => { S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'tj' + i, done: false, q: 'ui', priority: 'high', ...g })); saveState(); renderGoals(); }, BASE);
  const card = cmPage.locator('#metas-readonly-card');
  await abrirCuadro(cmPage, 'ui');
  const rows = card.locator('.tl-q[data-q="ui"] .tl-q-list .mrd-item');
  const tx = rows.locator('.mrd-text');
  await expect(tx).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Sin hora A', 'Sin hora B']);
  const f = (t) => rows.filter({ hasText: t });
  await arrastrar(cmPage, f('Sin hora B').locator('.mrd-text'), f('Sin hora B'), f('Llamar al banco'), 'antes');
  await expect(tx).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  await cmPage.evaluate(() => renderGoals());
  await expect(tx).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  expect(consoleErrors).toEqual([]);
});

test('12) un cuadro donde nadie movió nada queda como siempre: sin ord, con «Sin horario» y a la hora que toca', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 16, 0, BASE);
  await cmPage.evaluate(() => { _tlRepintar(); renderGoals(); });
  expect(await cmPage.evaluate(() => S.goals[getActiveDate()].some((g) => 'ord' in g))).toBe(false);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-sub')).toHaveCount(1);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes')).toContainText('2 quedaron de antes');
  expect(consoleErrors).toEqual([]);
});

// ── En el celular: toque real (CDP), mantener apretada la fila y moverla ──
async function arrastrarConDedo(page, filaO, filaD, modo = 'antes') {
  await filaO.scrollIntoViewIfNeeded();
  const a = await filaO.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const tx = await filaO.locator('.mrd-text, .goal-text-el').boundingBox();   // el dedo va sobre el texto: los botones de la fila (reloj, repetir) no arrastran
  const x = tx.x + Math.min(tx.width / 2, 40), y0 = a.y + a.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  await expect.poll(() => page.evaluate(() => !!document.querySelector('.sortable-chosen'))).toBe(true);   // se mantuvo apretada lo suficiente
  const b = await filaD.boundingBox(), y1 = b.y + b.height * (modo === 'antes' ? 0.3 : 0.7);
  for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * i / 12 }] });
  const eo = await page.evaluateHandle(() => document.querySelector('.sortable-ghost')), ed = await filaD.elementHandle();
  let n = 0;
  await expect.poll(async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (n++ % 2), y: y1 }] });
    return page.evaluate(([o, d, m]) => !!o && !!(d.compareDocumentPosition(o) & (m === 'antes' ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING)), [eo, ed, modo]);
  }).toBe(true);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('13) celular, Planificación: mantener apretada una tarea y subirla con el dedo la deja fija', async ({ cmPage, consoleErrors }) => {
  test.skip(!esMovil(cmPage), 'toque: solo celular');
  await armar(cmPage, 11, 10, BASE);
  await cmPage.evaluate(() => plannerOverlayOpen());
  await expect(cmPage.locator('#metas-hoy-card')).toBeVisible();
  await abrirCuadro(cmPage, 'ui');
  const rows = cmPage.locator('#goalList .tl-q[data-q="ui"] .tl-q-list .mrd-item');
  await arrastrarConDedo(cmPage, rows.filter({ hasText: 'Sin hora B' }), rows.filter({ hasText: 'Llamar al banco' }));
  await expect(rows.locator('.mrd-text')).toHaveText(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  expect(await porOrd(cmPage)).toEqual(['Sin hora B', 'Llamar al banco', 'Imprimir boleta', 'Sin hora A']);
  expect(consoleErrors).toEqual([]);
});

test('14) celular, Plan Mañana: mantener apretada una tarea y subirla con el dedo la deja fija', async ({ cmPage, consoleErrors }) => {
  test.skip(!esMovil(cmPage), 'toque: solo celular');
  await armar(cmPage, 11, 10, BASE, { manana: [{ text: 'Con hora', time: '10:00' }, { text: 'Por la tarde', franja: 't' }, { text: 'Sin hora X' }] });
  await cmPage.evaluate(() => plannerOverlayOpen());
  const rows = cmPage.locator('#tomorrowList .goal-item');
  await expect(rows.locator('.goal-text-el')).toHaveText(['Con hora', 'Por la tarde', 'Sin hora X']);
  await arrastrarConDedo(cmPage, rows.filter({ hasText: 'Sin hora X' }), rows.filter({ hasText: 'Con hora' }));
  await expect(rows.locator('.goal-text-el')).toHaveText(['Sin hora X', 'Con hora', 'Por la tarde']);
  await cmPage.evaluate(() => renderGoals());
  await expect(rows.locator('.goal-text-el')).toHaveText(['Sin hora X', 'Con hora', 'Por la tarde']);
  expect(consoleErrors).toEqual([]);
});

test('15) dos equipos ordenaron a la vez y quedaron lugares repetidos: los dos muestran el mismo orden', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(() => {
    const t = (id, ord) => ({ g: { id, ord, text: id } });
    const a = [t('a', 3), t('b', 1), t('c', 2), t('d', 2)];
    const ids = (l) => _tlOrdenManual(l).map((x) => x.g.id).join('');
    return [ids(a), ids(a.slice().reverse())];
  });
  expect(r).toEqual(['bcda', 'bcda']);
  expect(consoleErrors).toEqual([]);
});

const LISTAS_CELU = {
  'Planificación': { fila: '#goalList .tl-q[data-q="ui"] .tl-q-list .mrd-item', texto: '.mrd-text', check: '.mrd-check', dia: 'getActiveDate' },
  'Plan Mañana': { fila: '#tomorrowList .goal-item', texto: '.goal-text-el', check: '.check-box', dia: 'getTomorrow' },
};
for (const [nombre, L] of Object.entries(LISTAS_CELU)) {
  const abrir = async (page) => {
    const T = [{ text: 'Uno' }, { text: 'Dos' }, { text: 'Tres' }];
    await armar(page, 11, 10, T, { manana: T });
    await page.evaluate(() => plannerOverlayOpen());
    await abrirCuadro(page, 'ui');
    return page.locator(L.fila);
  };
  const dia = (page) => page.evaluate((d) => (S.goals[window[d]()] || []).map((g) => ({ ...g })), L.dia);

  test(`16) celular, ${nombre}: bajar con el dedo queda fijo y sigue tras recargar`, async ({ cmPage, consoleErrors }) => {
    test.skip(!esMovil(cmPage), 'toque: solo celular');
    test.setTimeout(60000);
    const rows = await abrir(cmPage);
    await arrastrarConDedo(cmPage, rows.filter({ hasText: 'Uno' }), rows.filter({ hasText: 'Tres' }), 'despues');
    await expect(rows.locator(L.texto)).toHaveText(['Dos', 'Tres', 'Uno']);
    await recargarYEntrar(cmPage, 24, 11, 10);
    await cmPage.evaluate(() => { renderGoals(); plannerOverlayOpen(); });
    await abrirCuadro(cmPage, 'ui');
    await expect(cmPage.locator(L.fila).locator(L.texto)).toHaveText(['Dos', 'Tres', 'Uno']);
    expect(consoleErrors).toEqual([]);
  });

  test(`17) celular, ${nombre}: deslizar no reordena y los toques cortos siguen andando`, async ({ cmPage, consoleErrors }) => {
    test.skip(!esMovil(cmPage), 'toque: solo celular');
    const rows = await abrir(cmPage);
    // deslizar rápido: hace scroll, no mueve la tarea
    const uno = rows.filter({ hasText: 'Uno' });
    await uno.scrollIntoViewIfNeeded();
    const b = await uno.locator(L.texto).boundingBox(), x = b.x + 10, y = b.y + b.height / 2;
    const cdp = await cmPage.context().newCDPSession(cmPage);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 18 * i }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cmPage.waitForTimeout(400);   // más que la espera del arrastre (250 ms): si fuera a empezar, ya habría empezado
    expect((await dia(cmPage)).some((g) => 'ord' in g)).toBe(false);
    await expect(rows.locator(L.texto)).toHaveText(['Uno', 'Dos', 'Tres']);
    // toque corto en el texto: se edita
    await uno.locator(L.texto).tap();
    await expect(rows.locator(L.texto).first()).toHaveAttribute('contenteditable', 'true');
    await cmPage.keyboard.type(' bis'); await cmPage.keyboard.press('Enter');
    await expect.poll(async () => (await dia(cmPage))[0].text).toBe('Uno bis');
    // cambiar de categoría, tildar
    await rows.filter({ hasText: 'Dos' }).locator('.goal-q-sel').selectOption('ni');
    await expect.poll(async () => (await dia(cmPage)).find((g) => g.text === 'Dos').q).toBe('ni');
    await cmPage.evaluate(() => { _tl.cell = 'ui'; renderGoals(); });
    await rows.filter({ hasText: 'Uno bis' }).locator(L.check).tap();
    await expect.poll(async () => (await dia(cmPage)).find((g) => g.text === 'Uno bis').done).toBe(true);
    expect(consoleErrors).toEqual([]);
  });
}

test('18) escritorio: arrastrar desde el texto no mueve; soltar lejos no pierde la tarea ni le cambia la categoría', async ({ cmPage, consoleErrors }) => {
  test.skip(esMovil(cmPage), 'manija y mouse: solo escritorio');
  await armar(cmPage, 11, 10, [{ text: 'Uno' }, { text: 'Dos' }, { text: 'Tres' }]);
  const ir = async (loc, x, y) => { const b = await loc.boundingBox(); await cmPage.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await cmPage.mouse.down(); await cmPage.mouse.move(x, y, { steps: 15 }); await cmPage.mouse.up(); };
  const b1 = await fila(cmPage, 'Uno').boundingBox();
  await ir(fila(cmPage, 'Tres').locator('.mrd-text'), b1.x + 60, b1.y + 4);
  expect((await ords(cmPage)).every(([, o]) => o === null)).toBe(true);
  await expect(textos(cmPage)).toHaveText(['Uno', 'Dos', 'Tres']);
  await ir(asa(cmPage, 'Tres'), 5, 5);   // fuera de toda lista
  await cmPage.waitForTimeout(300);
  const st = await cmPage.evaluate(() => S.goals[getActiveDate()].map((g) => [g.text, g.q, g.ord]));
  console.log('SOLTAR FUERA', JSON.stringify(st));
  expect(st.map((x) => x[0]).sort()).toEqual(['Dos', 'Tres', 'Uno']);
  expect(st.every((x) => x[1] === 'ui')).toBe(true);
  await expect(principal(cmPage)).toHaveCount(3);
  expect(consoleErrors).toEqual([]);
});
