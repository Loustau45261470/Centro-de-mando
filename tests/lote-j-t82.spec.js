// T82 · Corregir el texto de una tarea con la lista cambiada en el otro equipo: el texto va a ESA tarea (por id), no a la que quedó en su lugar.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

const card = (page) => page.locator('#metas-readonly-card');
const textos = (page) => page.evaluate(() => S.goals[getActiveDate()].map((g) => g.id + ': ' + g.text));
async function editarSegunda(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate(() => {
    S.goals[getActiveDate()] = ['Comprar pan', 'Llamar al contador', 'Pagar expensas'].map((text, i) => ({ id: 'g' + (i + 1), text, done: false, q: 'ui', priority: 'high' }));
    renderMetasReadonly();
  });
  await avisos(page);
  const t = card(page).locator('.mrd-text', { hasText: 'Llamar al contador' });
  await t.click();
  await expect(t).toHaveAttribute('contenteditable', 'true');
  await page.keyboard.type(' a las 17');
}
const salir = (page) => page.evaluate(() => document.activeElement.blur());
// El campo sigue con foco: el redibujo quedó diferido y S ya es la del otro equipo.
const diferido = (page) => expect(card(page).locator('.mrd-text[contenteditable="true"]')).toHaveText('Llamar al contador a las 17');

test('el otro equipo agrega una tarea arriba: se corrige la que se estaba editando', async ({ cmPage: page }) => {
  await editarSegunda(page);
  await llega(page, (o) => { o.goals[getActiveDate()].unshift({ id: 'g0', text: 'Turno dentista', done: false, q: 'ui', priority: 'high' }); });
  await diferido(page);
  await salir(page);
  expect(await textos(page)).toEqual(['g0: Turno dentista', 'g1: Comprar pan', 'g2: Llamar al contador a las 17', 'g3: Pagar expensas']);
});

test('el otro equipo borra una tarea de arriba: no se pisa otra', async ({ cmPage: page }) => {
  await editarSegunda(page);
  await llega(page, (o) => { o.goals[getActiveDate()].shift(); });
  await diferido(page);
  await salir(page);
  expect(await textos(page)).toEqual(['g2: Llamar al contador a las 17', 'g3: Pagar expensas']);
});

test('el otro equipo borra la tarea que se edita: no revive, avisa y lo escrito queda a mano', async ({ cmPage: page }) => {
  await editarSegunda(page);
  await llega(page, (o) => { o.goals[getActiveDate()].splice(1, 1); });
  await diferido(page);
  await salir(page);
  expect(await textos(page)).toEqual(['g1: Comprar pan', 'g3: Pagar expensas']);
  expect(await dichos(page)).toContain('se borró en el otro equipo');
  await expect(page.locator('#newGoalText')).toHaveValue('Llamar al contador a las 17');
});

test('con un solo equipo, corregir el texto funciona igual', async ({ cmPage: page }) => {
  await editarSegunda(page);
  await salir(page);
  expect(await textos(page)).toEqual(['g1: Comprar pan', 'g2: Llamar al contador a las 17', 'g3: Pagar expensas']);
});
