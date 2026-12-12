// Lista de tareas del día · propuesta B «Matriz con reloj»: cuadro 2x2 filtrado por la franja del momento
// (Mañana <13 h, Tarde 13-19, Noche >=19), con tope de 4 por cuadro, línea de «quedaron de antes» y 4 botones en el celular.
// Datos inventados; el reloj se fija con page.clock.
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirCuadro, esMovil } = require('./support/matriz');

async function irAVida(page) {
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
}
// Fija la hora y deja el día con las tareas dadas (q por defecto 'ui').
async function armar(page, hh, mm, goals) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await irAVida(page);
  await page.clock.setFixedTime(new Date(2026, 10, 24, hh, mm));
  await page.evaluate((gs) => {
    S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'mx' + i, done: false, q: 'ui', priority: 'high', ...g }));
    renderMetasReadonly();
  }, goals);
}
const card = (page) => page.locator('#metas-readonly-card');
const textos = (page, q) => card(page).locator(`.tl-q[data-q="${q}"] .mrd-item .mrd-text`);
const estado = (page, t) => page.evaluate((x) => S.goals[getActiveDate()].find((g) => g.text === x), t);

const BASE = [
  { text: 'Imprimir boleta', franja: 'm' },
  { text: 'Llamar al banco', time: '10:30' },
  { text: 'Estudiar Yale', franja: 't' },
  { text: 'Informe macro', time: '17:00' },
  { text: 'Entrenar BJJ', time: '20:00' },
  { text: 'Lavar auto', q: 'un', priority: 'mid' },
  { text: 'Pensar ingresos extra', q: 'ni', priority: 'mid' },
];

test('1) a las 11:10 elige Mañana sola, marca AHORA y oculta lo de la tarde y la noche', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 1700, height: 900 });   // media columna con más de 600 px: matriz con ejes (a 1280 es la forma compacta)
  await armar(cmPage, 11, 10, BASE);
  const sel = card(cmPage).locator('.tl-sel');
  await expect(sel.locator('button')).toHaveText([/Mañana/, /Tarde/, /Noche/, /Todo el día/]);
  await expect(sel.locator('button[data-f="m"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(sel.locator('button[data-f="m"]')).toContainText(/ahora/i);
  await expect(sel.locator('button[data-f="t"]')).not.toContainText(/ahora/i);
  await expect(card(cmPage).locator('.tl-auto')).toContainText('Cambia sola con la hora');
  await expect(textos(cmPage, 'ui')).toHaveText([/Llamar al banco/, /Imprimir boleta/]);
  const todo = await card(cmPage).innerText();
  expect(todo).not.toContain('Estudiar Yale');
  expect(todo).not.toContain('Informe macro');
  expect(todo).not.toContain('Entrenar BJJ');
  // Números grandes «N por hacer»
  await expect(card(cmPage).locator('.tl-q[data-q="ui"] .tl-cnt b')).toHaveText('2');
  await expect(card(cmPage).locator('.tl-q[data-q="ui"] .tl-cnt small')).toContainText(/por hacer/i);
  // Las sin horario se ven en cualquier franja, bajo su subtítulo
  await abrirCuadro(cmPage, 'un');
  await expect(textos(cmPage, 'un')).toHaveText(['Lavar auto']);
  await expect(card(cmPage).locator('.tl-q[data-q="un"] .tl-sub')).toContainText(/sin horario/i);
  // Ejes (solo en la matriz de escritorio; en el celu son 4 botones)
  if (!esMovil(cmPage)) {
    await expect(card(cmPage).locator('.tl-axt')).toContainText('Urgente');
    await expect(card(cmPage).locator('.tl-axl')).toContainText('Importante');
  }
  expect(consoleErrors).toEqual([]);
});

test('2) a las 16:00 lo de la mañana va a la línea naranja y no ocupa el tope de 4', async ({ cmPage, consoleErrors }) => {
  const g = [
    { text: 'Vieja mañana', franja: 'm' }, { text: 'Vieja 10:30', time: '10:30' },
    { text: 'T1', franja: 't' }, { text: 'T2', franja: 't' }, { text: 'T3', time: '14:00' }, { text: 'T4', time: '15:00' }, { text: 'T5', time: '18:00' },
    { text: 'Noche1', franja: 'n' },
  ];
  await armar(cmPage, 16, 0, g);
  const ui = card(cmPage).locator('.tl-q[data-q="ui"]');
  await expect(card(cmPage).locator('.tl-sel button[data-f="t"]')).toHaveAttribute('aria-pressed', 'true');
  // 5 de la tarde: 4 visibles + «+ 1 más»; las dos de antes NO cuentan para el tope
  await expect(textos(cmPage, 'ui')).toHaveCount(4);
  await expect(ui.locator('.tl-more')).toHaveText(/\+ 1 más/);
  await expect(ui.locator('.tl-antes')).toContainText('2 quedaron de antes');
  expect(await ui.innerText()).not.toContain('Vieja mañana');   // plegada
  expect(await ui.innerText()).not.toContain('Noche1');
  await expect(ui.locator('.tl-cnt b')).toHaveText('7');       // 5 de la tarde + 2 de antes
  await ui.locator('.tl-more').click();
  await expect(textos(cmPage, 'ui')).toHaveCount(5);
  await ui.locator('.tl-antes').click();
  await expect(textos(cmPage, 'ui')).toHaveCount(7);
  await expect(ui.locator('.tl-antes-fila .mrd-text')).toHaveText(['Vieja 10:30', 'Vieja mañana']);
  // Traerlas a la franja actual: pasan a Tarde y sin hora vencida
  await ui.locator('.tl-bring').click();
  const a = await estado(cmPage, 'Vieja mañana'), b = await estado(cmPage, 'Vieja 10:30');
  expect(a.franja).toBe('t');
  expect(b.franja).toBe('t');
  expect(b.time || null).toBeNull();
  await expect(ui.locator('.tl-antes')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('3) «Todo el día» muestra todo, sin la línea de antes; tocar otra franja la cambia sin guardar nada', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 16, 0, BASE);
  const antes = await cmPage.evaluate(() => JSON.stringify(S));
  await card(cmPage).locator('.tl-sel button[data-f="all"]').click();
  await expect(card(cmPage).locator('.tl-sel button[data-f="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(cmPage).locator('.tl-antes')).toHaveCount(0);
  await card(cmPage).locator('.tl-q[data-q="ui"] .tl-more').click();   // 5 tareas: tope 4 + «+ 1 más»
  await expect(textos(cmPage, 'ui')).toHaveText(['Llamar al banco', 'Imprimir boleta', 'Informe macro', 'Estudiar Yale', 'Entrenar BJJ'].map((x) => new RegExp(x)));
  await card(cmPage).locator('.tl-sel button[data-f="n"]').click();
  await expect(textos(cmPage, 'ui')).toHaveText([/Entrenar BJJ/]);
  await expect(card(cmPage).locator('.tl-auto')).toHaveCount(0);
  await expect(card(cmPage).locator('.tl-volver')).toBeVisible();
  expect(await cmPage.evaluate(() => JSON.stringify(S))).toBe(antes);   // la elección manual no toca el estado sincronizado
  await card(cmPage).locator('.tl-volver').click();
  await expect(card(cmPage).locator('.tl-sel button[data-f="t"]')).toHaveAttribute('aria-pressed', 'true');
  expect(consoleErrors).toEqual([]);
});

test('3b) con una franja elegida a mano, «traer» mueve SOLO lo que muestra la línea de antes', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 16, 0, [{ text: 'Hoy mañana', franja: 'm' }, { text: 'Hoy 08:00', time: '08:00', oblig: true }]);
  await cmPage.evaluate(() => {
    const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() - 1);
    const ayer = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    S.goals[ayer] = [{ id: 'ay0', text: 'Ayer X', done: false, q: 'ui', priority: 'high' }];
    renderMetasReadonly();
  });
  await card(cmPage).locator('.tl-sel button[data-f="m"]').click();
  const ui = card(cmPage).locator('.tl-q[data-q="ui"]');
  await expect(ui.locator('.tl-antes')).toContainText('1 quedó de antes');
  await ui.locator('.tl-antes').click();
  await ui.locator('.tl-bring').click();
  const h8 = await estado(cmPage, 'Hoy 08:00'), hm = await estado(cmPage, 'Hoy mañana'), ax = await estado(cmPage, 'Ayer X');
  expect(h8.time).toBe('08:00');       // no se toca lo que no estaba en la línea
  expect(h8.oblig).toBe(true);
  expect(hm.franja).toBe('m');
  expect(ax && ax.franja).toBe('t');   // la arrastrada pasó a hoy, a la franja vigente
  expect(consoleErrors).toEqual([]);
});

test('4) la elección manual vuelve sola a la automática cuando cambia la franja', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, BASE);
  await card(cmPage).locator('.tl-sel button[data-f="n"]').click();
  await expect(card(cmPage).locator('.tl-sel button[data-f="n"]')).toHaveAttribute('aria-pressed', 'true');
  await cmPage.clock.setFixedTime(new Date(2026, 10, 24, 13, 5));
  await cmPage.evaluate(() => renderMetasReadonly());
  await expect(card(cmPage).locator('.tl-sel button[data-f="t"]')).toHaveAttribute('aria-pressed', 'true');
  expect(consoleErrors).toEqual([]);
});

test('4b) la hora de «Ahora» avanza sola aunque no cambie la franja', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 7, 26, BASE);
  await expect(card(cmPage).locator('.tl-nowp')).toHaveText(/07:26/);
  await cmPage.clock.setFixedTime(new Date(2026, 10, 24, 8, 23));
  await cmPage.evaluate(() => _tlTick());   // lo mismo que hace el temporizador cada 30 s
  await expect(card(cmPage).locator('.tl-nowp')).toHaveText(/08:23/);
  await expect(card(cmPage).locator('.tl-sel button[data-f="m"]')).toHaveAttribute('aria-pressed', 'true');
  expect(consoleErrors).toEqual([]);
});

test('5) marcar sube el contador de completadas; las hechas quedan plegadas al final', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, 11, 10, BASE);
  await abrirCuadro(cmPage, 'un');
  await expect(card(cmPage).locator('.mrd-prog-num')).toHaveText('0');
  await expect(card(cmPage).locator('.mrd-prog-tot')).toHaveText('7');
  await card(cmPage).locator('.mrd-item', { hasText: 'Lavar auto' }).locator('.mrd-check').click();
  await expect(card(cmPage).locator('.mrd-prog-num')).toHaveText('1');
  await expect(card(cmPage).locator('.tl-q[data-q="un"] .tl-cnt b')).toHaveText('0');
  // La recién tildada se queda en su lugar (se ve el destello); al cambiar de vista se pliega con las hechas.
  await expect(textos(cmPage, 'un')).toHaveText(['Lavar auto']);
  await card(cmPage).locator('.tl-sel button[data-f="t"]').click();
  await card(cmPage).locator('.tl-sel button[data-f="m"]').click();
  const plegar = card(cmPage).locator('.tl-q[data-q="un"] .tl-dfold');
  await expect(plegar).toContainText('1 hecha');
  expect(await textos(cmPage, 'un').count()).toBe(0);
  await plegar.click();
  await expect(textos(cmPage, 'un')).toHaveText(['Lavar auto']);
  expect((await estado(cmPage, 'Lavar auto')).done).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('6) ⇅ y arrastrar entre cuadros cambian la categoría (g.q)', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 1700, height: 900 });   // arrastrar entre cuadros solo existe con la matriz (media columna de más de 600 px)
  await armar(cmPage, 11, 10, [{ text: 'Mover', franja: 'm' }, { text: 'Arrastrar', franja: 'm' }]);
  await card(cmPage).locator('.mrd-item', { hasText: 'Mover' }).locator('.goal-q-sel').selectOption('nn');
  await expect(textos(cmPage, 'nn')).toHaveText(['Mover']);
  expect((await estado(cmPage, 'Mover')).q).toBe('nn');
  await card(cmPage).locator('.tl-q[data-q="ui"]').scrollIntoViewIfNeeded();
  const src = card(cmPage).locator('.tl-q[data-q="ui"] .mrd-item .mrd-prio');
  const dst = card(cmPage).locator('.tl-q[data-q="ni"] .tl-q-list');
  const a = await src.boundingBox(), b = await dst.boundingBox();
  await cmPage.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await cmPage.mouse.down();
  await cmPage.mouse.move(a.x + 20, a.y + 10, { steps: 5 });
  await cmPage.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 40 });
  await cmPage.waitForTimeout(300);
  await cmPage.mouse.up();
  await expect(textos(cmPage, 'ni')).toHaveText(['Arrastrar']);
  const e = await estado(cmPage, 'Arrastrar');
  expect(e.q).toBe('ni');
  expect(e.priority).toBe('mid');
  expect(consoleErrors).toEqual([]);
});

test('7) a 390 px la matriz se achica a 4 botones con el número; al tocar uno se abre su lista', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await armar(cmPage, 11, 10, BASE);
  const tiles = card(cmPage).locator('.tl-tile');
  await expect(tiles).toHaveCount(4);
  await expect(card(cmPage).locator('.tl-axt')).toHaveCount(0);
  await expect(card(cmPage).locator('.tl-tile[data-q="ui"] b')).toHaveText('2');
  await expect(card(cmPage).locator('.tl-tile[data-q="un"] b')).toHaveText('1');
  await expect(card(cmPage).locator('.tl-tile[data-q="nn"] b')).toHaveText('0');
  await expect(card(cmPage).locator('.tl-q')).toHaveCount(1);
  await card(cmPage).locator('.tl-tile[data-q="un"]').click();
  await expect(card(cmPage).locator('.tl-q')).toHaveCount(1);
  await expect(card(cmPage).locator('.tl-q[data-q="un"] .mrd-text')).toHaveText(['Lavar auto']);
  await expect(card(cmPage).locator('.tl-tile[data-q="un"]')).toHaveAttribute('aria-pressed', 'true');
  const desborde = await cmPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(desborde).toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});
