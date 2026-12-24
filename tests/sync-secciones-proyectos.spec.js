// T1 (+T8, T15, auditoría 24/12/2026): Proyectos guardaba una copia del árbol; después de combinar con otro equipo
// seguía trabajando sobre la vieja y el siguiente tilde o título borraba lo que el otro había agregado.
'use strict';
const { test, expect } = require('./support/fixtures');

const nodo = (id, label, extra = {}) => ({ id, label, icon: '📄', open: true, description: '', notes: '', detailOpen: false, done: false, priority: '', dueDate: '', children: [], ...extra });
const ARBOL = () => [nodo('casa', 'Casa', { icon: '📁', tipo: 'carpeta', children: [nodo('pintar', 'Pintar', { tipo: 'tarea' })] })];

// Árbol inicial ya sincronizado y dibujado (como después de abrir la app).
async function sembrar(page, arbol = ARBOL()) {
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
  // El árbol en línea está oculto por CSS (se usa la vista inmersiva): se muestra para poder enfocar sus campos.
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await page.addStyleTag({ content: '[id^="proyectos-wrap-"]{display:block!important}.proy-add-row{display:flex!important}' });
  await page.evaluate(async (arbol) => {
    S.proyectos = Object.assign({}, S.proyectos, { vida: arbol });
    window._reloadProyectosFromState(); renderProyectos('vida');
    await _fbDoSave();
  }, arbol);
}
// El otro equipo sube un cambio y este, al guardar uno propio, los combina (camino real: _fbDoSave → merge de 3 vías).
async function combinar(page, cambioAjeno) {
  await page.waitForFunction(() => !_fbSaveInProgress, null, { timeout: 20000 });
  await page.evaluate(async (cambio) => {
    const base = JSON.parse(JSON.stringify(S)), otro = JSON.parse(JSON.stringify(base));
    const casa = otro.proyectos.vida.find((n) => n.id === 'casa');
    const nuevo = (id, label) => ({ id, label, icon: '📄', tipo: 'tarea', open: false, description: '', notes: '', detailOpen: false, done: false, priority: '', dueDate: '', children: [] });
    (0, eval)(cambio)(otro, casa, nuevo);
    await _DOC().set({ state: JSON.stringify(otro), _wid: 'otro-' + Math.random(), _savedAt: Date.now() + 1000, _dev: 'iPhone' });
    window.__cmLecturaVieja = null;
    _lastSyncedSavedAt = 1000; _lastSyncedState = base;
    S.cambioPropio = Math.random();
    await _fbDoSave();
  }, cambioAjeno.toString());
}
const TURNO = (otro, casa, nuevo) => casa.children.push(nuevo('turno', 'Turno médico'));
const hijos = (page) => page.evaluate(() => (S.proyectos.vida.find((n) => n.id === 'casa') || { children: [] }).children.map((n) => n.id).sort());
const enNube = (page) => page.evaluate(async () => {
  await _fbDoSave();
  const s = JSON.parse(await _docStateRaw((await _DOC().get()).data()));
  return s.proyectos.vida;
});
const clickTilde = (page, id) => page.evaluate((id) => document.querySelector(`#proyectos-wrap-vida [data-id="${id}"] > .proy-node-header .proy-check`).click(), id);

test('tildar después de combinar no borra la tarea que agregó el otro equipo', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await combinar(cmPage, TURNO);
  await clickTilde(cmPage, 'pintar');
  expect(await hijos(cmPage)).toEqual(['pintar', 'turno']);
  const casa = (await enNube(cmPage))[0];
  expect(casa.children.map((n) => [n.id, n.done]).sort()).toEqual([['pintar', true], ['turno', false]]);
  expect(consoleErrors).toEqual([]);
});

test('vista inmersiva: tildar y renombrar después de combinar conserva la tarea ajena', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => ProyectosOverlay.openNode('vida', 'casa'));
  await combinar(cmPage, TURNO);
  await cmPage.locator('#proy-overlay .po-check').first().click();
  const titulo = cmPage.locator('#proy-overlay .po-title');
  await titulo.fill('Casa nueva');
  await titulo.blur();
  const casa = (await enNube(cmPage))[0];
  expect(casa.label).toBe('Casa nueva');
  expect(casa.children.map((n) => [n.id, n.done]).sort()).toEqual([['pintar', true], ['turno', false]]);
  expect(consoleErrors).toEqual([]);
});

test('con el título a medio escribir llega la combinación: no se borra lo escrito ni la tarea ajena', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => {
    const l = document.querySelector('#proyectos-wrap-vida [data-id="pintar"] > .proy-node-header .proy-node-label');
    window.__label = l; l.focus(); if (document.activeElement !== l) throw new Error('el título no tomó el foco'); l.textContent = 'Pintar el living';
  });
  await combinar(cmPage, TURNO);
  expect(await cmPage.evaluate(() => window.__label.isConnected && window.__label.textContent), 'el campo no se rehízo mientras se escribía').toBe('Pintar el living');
  await cmPage.evaluate(() => window.__label.blur());
  await expect(cmPage.locator('#proyectos-wrap-vida [data-id="turno"]')).toHaveCount(1);
  expect(await hijos(cmPage)).toEqual(['pintar', 'turno']);
  const casa = (await enNube(cmPage))[0];
  expect(casa.children.find((n) => n.id === 'pintar').label).toBe('Pintar el living');
  expect(casa.children.map((n) => n.id).sort()).toEqual(['pintar', 'turno']);
  expect(consoleErrors).toEqual([]);
});

test('salir de un título sin haberlo tocado no pisa el nombre que puso el otro equipo', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => { window.__label = document.querySelector('#proyectos-wrap-vida [data-id="pintar"] > .proy-node-header .proy-node-label'); window.__label.focus(); });
  await combinar(cmPage, (otro, casa) => { casa.children[0].label = 'Pintar todo'; });
  await cmPage.evaluate(() => window.__label.blur());
  await expect(cmPage.locator('#proyectos-wrap-vida [data-id="pintar"] > .proy-node-header .proy-node-label')).toHaveText('Pintar todo');
  expect((await enNube(cmPage))[0].children[0].label).toBe('Pintar todo');
  expect(consoleErrors).toEqual([]);
});

test('detalle abierto: guardar la nota conserva la tarea ajena y la fecha que puso el otro equipo', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => { Proyectos.openDetail('vida', 'pintar'); const t = document.getElementById('proyDetailNotes'); t.focus(); t.value = 'comprar rodillo'; });
  await combinar(cmPage, (otro, casa, nuevo) => { casa.children.push(nuevo('turno', 'Turno médico')); casa.children[0].dueDate = '2027-01-15'; });
  await cmPage.evaluate(() => proyDetailSave());
  const casa = (await enNube(cmPage))[0];
  expect(casa.children.map((n) => n.id).sort()).toEqual(['pintar', 'turno']);
  const p = casa.children.find((n) => n.id === 'pintar');
  expect([p.notes, p.dueDate]).toEqual(['comprar rodillo', '2027-01-15']);
  expect(consoleErrors).toEqual([]);
});

test('sub-tarea escrita en la fila de alta: entra junto a la que llegó del otro equipo', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => {
    const i = document.querySelector('#proyectos-wrap-vida [data-children-for="casa"] > .proy-add-row input');
    window.__fila = i; i.focus(); i.value = 'Arreglar persiana';
  });
  await combinar(cmPage, TURNO);
  expect(await cmPage.evaluate(() => window.__fila.isConnected && window.__fila.value)).toBe('Arreglar persiana');
  await cmPage.evaluate(() => window.__fila.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
  const casa = (await enNube(cmPage))[0];
  expect(casa.children.map((n) => n.label).sort()).toEqual(['Arreglar persiana', 'Pintar', 'Turno médico']);
  expect(consoleErrors).toEqual([]);
});

test('lo que el otro equipo borró no vuelve ni rompe nada al tildarlo o editarlo en la pantalla vieja', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => {
    const q = (s) => document.querySelector('#proyectos-wrap-vida [data-id="pintar"] > .proy-node-header ' + s);
    window.__tilde = q('.proy-check'); window.__label = q('.proy-node-label');
  });
  await combinar(cmPage, (otro, casa) => { casa.children = []; });
  await cmPage.evaluate(() => { window.__tilde.click(); window.__label.textContent = 'Fantasma'; window.__label.onblur(); });
  expect(await hijos(cmPage)).toEqual([]);
  expect((await enNube(cmPage))[0].children).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('vista inmersiva: si borraron la tarea abierta, el título escrito no renombra ni borra la carpeta', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  await cmPage.evaluate(() => ProyectosOverlay.openNode('vida', 'pintar'));
  await expect(cmPage.locator('#proy-overlay .po-title')).toHaveValue('Pintar');
  await combinar(cmPage, (otro, casa, nuevo) => { casa.children = [nuevo('turno', 'Turno médico')]; });
  cmPage.on('dialog', (d) => d.accept());
  await cmPage.evaluate(() => { poSaveTitle('Pintar el living'); poSaveDetails('algo'); poSaveDue('2027-02-01'); poDelCurrent(); });
  const arbol = await enNube(cmPage);
  expect(arbol.map((n) => [n.id, n.label, n.description, n.dueDate])).toEqual([['casa', 'Casa', '', '']]);
  expect(arbol[0].children.map((n) => n.id)).toEqual(['turno']);
  expect(consoleErrors).toEqual([]);
});

test('T8: la meta de una tarea de proyecto que llega del otro equipo conserva su horario', async ({ cmPage, consoleErrors }) => {
  await sembrar(cmPage);
  const r = await cmPage.evaluate(async () => {
    const hoy = getActiveDate();
    const otro = JSON.parse(JSON.stringify(S));
    otro.proyectos.vida[0].children.push({ id: 'turno', label: 'Turno médico', tipo: 'tarea', done: false, dueDate: hoy, children: [] });
    otro.goals = otro.goals || {};
    otro.goals[hoy] = [...(otro.goals[hoy] || []), { id: 'meta-turno', text: 'Turno médico', done: false, priority: 'mid', fromTask: 'turno', fromTab: 'vida', time: '18:00' }];
    _applyRemoteState(JSON.stringify(otro), Date.now() + 1000);
    return (S.goals[hoy] || []).filter((g) => g.fromTask === 'turno').map((g) => [g.id, g.time]);
  });
  expect(r).toEqual([['meta-turno', '18:00']]);
  expect(consoleErrors).toEqual([]);
});
