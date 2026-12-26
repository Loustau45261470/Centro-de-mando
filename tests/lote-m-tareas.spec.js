// Lote M (T131): la casilla y la × de una tarea del día actúan sobre ESA tarea aunque la lista haya cambiado sin repintarse.
'use strict';
const { test, expect } = require('./support/fixtures');

async function preparar(page, conId) {
  await page.evaluate(conId => {
    const d = getActiveDate(), t = (id, text) => Object.assign({ text, done: false, priority: 'high' }, conId ? { id } : {});
    S.goals = { [d]: [t('a', 'Tarea A'), t('b', 'Tarea B')] };
    saveState(); document.querySelector('.nav-btn[data-tab="vida"]').click();
    renderGoals();
  }, conId);
}
// Lo que hace el otro equipo mientras la pantalla todavía muestra la lista vieja.
const cambiar = (page, que) => page.evaluate(que => {
  const d = getActiveDate(), copia = JSON.parse(JSON.stringify(S.goals[d]));
  S.goals[d] = que === 'alta' ? [{ id: 'n', text: 'Nueva', done: false }, ...copia] : copia.filter(g => g.text !== 'Tarea A');
}, que);
const lista = page => page.evaluate(() => (S.goals[getActiveDate()] || []).map(g => g.text + (g.done ? ' ✓' : '')));
// Clic directo al botón de esa fila (sin esperar repintados ni animaciones): es lo que tocó el dedo.
const tocar = (page, boton) => page.evaluate(boton => {
  const fila = [...document.querySelectorAll('.mrd-item, .goal-item')].find(f => f.textContent.includes('Tarea A') && f.querySelector(boton));
  fila.querySelector(boton).click();
}, boton);

for (const [nombre, casilla] of [['casilla', '.mrd-check, .check-box'], ['×', '.goal-del']]) {
  const hecho = nombre === '×' ? ['Nueva', 'Tarea B'] : ['Nueva', 'Tarea A ✓', 'Tarea B'];
  test(`${nombre}: con la lista corrida actúa sobre la tarea tocada`, async ({ cmPage }) => {
    await preparar(cmPage, true);
    await cambiar(cmPage, 'alta');
    await tocar(cmPage, casilla);
    expect(await lista(cmPage)).toEqual(hecho);
  });
  test(`${nombre}: si la tarea ya no está, no toca otra`, async ({ cmPage }) => {
    await preparar(cmPage, true);
    await cambiar(cmPage, 'baja');
    await tocar(cmPage, casilla);
    expect(await lista(cmPage)).toEqual(['Tarea B']);
  });
  test(`${nombre}: sin cambios, como siempre (con y sin id)`, async ({ cmPage }) => {
    for (const conId of [true, false]) {
      await preparar(cmPage, conId);
      await tocar(cmPage, casilla);
      expect(await lista(cmPage)).toEqual(nombre === '×' ? ['Tarea B'] : ['Tarea A ✓', 'Tarea B']);
    }
  });
}
