// Soltar algo arrastrado cuando en el medio llegó un cambio del otro equipo (S se reemplaza entero): lo que llegó se conserva
// y lo arrastrado queda donde se soltó respecto de sus vecinos. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { esMovil } = require('./support/matriz');

const HOY = '2026-12-20';

// T.remoto(cambio): S queda combinado con el otro equipo (_mergeStates de verdad) y la pantalla SIN repintar.
// T.llega(cambio): lo mismo más el repintado, con la misma regla que _applyRemoteState (con un campo en edición o un arrastre en curso se posterga).
async function preparar(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await page.waitForFunction(() => {
    if (!_estadoCargado || _fbSaveInProgress) return false;
    clearTimeout(_fbSaveTid); _fbSaveTid = null;
    window._fbSave = () => {}; window._fbDoSave = async () => {};
    return true;
  });
  await page.evaluate((hoy) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.showToast = (m) => toasts.push(String(m));
    window.getActiveDate = () => hoy;
    const remoto = (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); };
    window.T = { toasts, remoto, llega: (cambio) => { remoto(cambio); if (_pantallaOcupada()) _diferirRedibujo(); else _redibujarRemoto(); } };
    const ids = ['A', 'B', 'C'];
    S.habitTrackers.vida = ids.map((n) => ({ id: 'h' + n, name: n, days: {} }));
    S.goalRepeats = [];
    S.goals = {};
    const t = (p, n) => ({ id: p + n, text: n, done: false, q: 'ui', priority: 'high' });
    S.goals[hoy] = ids.map((n) => t('g', n));
    S.goals[getTomorrow()] = ids.map((n) => t('m', n));
    renderHabitsCard('vida'); renderGoals();
  }, HOY);
}
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const llega = (page, fn) => page.evaluate((f) => T.llega(f), String(fn));
const habitos = (page) => page.evaluate(() => S.habitTrackers.vida.map((h) => h.id));
// Orden guardado (el del arreglo) y orden que se ve (ord).
const tareas = (page, f = HOY) => page.evaluate((d) => S.goals[d].map((g) => g && g.id), f);
const porOrd = (page, f = HOY) => page.evaluate((d) => S.goals[d].filter((g) => g.ord != null).sort((a, b) => a.ord - b.ord).map((g) => g.id), f);
const MANANA = '2026-12-21';

const LISTAS = {
  habitos: { lista: '#vida-habits-wrap .habit-tabs', fila: (n) => `#vida-habits-wrap .habit-tab-btn[data-id="h${n}"]` },
  tarjeta: { lista: '#metasReadonlyBody .tl-q[data-q="ui"] .tl-q-list', fila: (n) => `#metasReadonlyBody .tl-q[data-q="ui"] .tl-q-list .mrd-item[data-idx="${'ABC'.indexOf(n)}"]` },
  manana: { lista: '#tomorrowList', fila: (n) => `#tomorrowList .goal-item[data-idx="${'ABC'.indexOf(n)}"]` },
};
// Llama al callback de soltar con la fila ya movida en pantalla, antes de `antesDe` (null = al final).
async function soltar(page, cual, n, antesDe) {
  const l = LISTAS[cual];
  await page.evaluate(([sl, sf, sa]) => {
    const item = document.querySelector(sf), ref = sa ? document.querySelector(sa) : null, lista = document.querySelector(sl);
    const pos = () => Array.prototype.indexOf.call(lista.children, item);
    const oldIndex = pos();
    lista.insertBefore(item, ref);
    Sortable.get(lista).options.onEnd({ item, from: lista, to: lista, oldIndex, newIndex: pos() });
  }, [l.lista, l.fila(n), antesDe ? l.fila(antesDe) : null]);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));   // el repintado va en un setTimeout(0)
}

test.beforeEach(async ({ cmPage }) => { await preparar(cmPage); });
test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

test.describe('hábitos: callback de soltar', () => {
  test('sin cambios remotos, el orden es el de la pantalla', async ({ cmPage }) => {
    await soltar(cmPage, 'habitos', 'C', 'A');
    expect(await habitos(cmPage)).toEqual(['hC', 'hA', 'hB']);
  });
  test('alta y edición remotas se conservan', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.habitTrackers.vida.push({ id: 'hD', name: 'D', days: {} }); s.habitTrackers.vida[0].name = 'A editado'; });
    await soltar(cmPage, 'habitos', 'C', 'A');
    expect(await habitos(cmPage)).toEqual(['hC', 'hA', 'hB', 'hD']);
    expect(await cmPage.evaluate(() => S.habitTrackers.vida[1].name)).toBe('A editado');
  });
  test('un orden remoto de los demás se conserva', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { const v = s.habitTrackers.vida; s.habitTrackers.vida = [v[1], v[0], v[2]]; });
    await soltar(cmPage, 'habitos', 'C', null);
    expect(await habitos(cmPage)).toEqual(['hB', 'hA', 'hC']);
  });
  test('lo arrastrado se borró afuera: no revive', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.habitTrackers.vida.splice(2, 1); });
    await soltar(cmPage, 'habitos', 'C', 'A');
    expect(await habitos(cmPage)).toEqual(['hA', 'hB']);
  });
});

test.describe('tarjeta de tareas: callback de soltar', () => {
  test('sin cambios remotos, queda el orden de la pantalla', async ({ cmPage }) => {
    await soltar(cmPage, 'tarjeta', 'C', 'A');
    expect(await porOrd(cmPage)).toEqual(['gC', 'gA', 'gB']);
  });
  test('alta remota al principio: se mueve la tarea elegida, no otra', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-20'].unshift({ id: 'gD', text: 'D', done: false, q: 'ui', priority: 'high' }); });
    await soltar(cmPage, 'tarjeta', 'C', 'A');
    const o = await porOrd(cmPage);
    expect(o.indexOf('gC')).toBe(o.indexOf('gA') - 1);
    expect(o.filter((i) => i !== 'gC' && i !== 'gD')).toEqual(['gA', 'gB']);
    expect((await tareas(cmPage)).sort()).toEqual(['gA', 'gB', 'gC', 'gD']);
  });
  test('baja remota de otra: no revive y se mueve la elegida', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-20'].splice(0, 1); });
    await soltar(cmPage, 'tarjeta', 'C', 'B');
    expect(await porOrd(cmPage)).toEqual(['gC', 'gB']);
    expect((await tareas(cmPage)).sort()).toEqual(['gB', 'gC']);
  });
  test('lo arrastrado se borró afuera: avisa y no mueve otra', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-20'].splice(1, 1); });
    await soltar(cmPage, 'tarjeta', 'B', 'A');
    expect(await porOrd(cmPage)).toEqual([]);
    expect(await tareas(cmPage)).toEqual(['gA', 'gC']);
    expect(await cmPage.evaluate(() => T.toasts.join(' '))).toContain('se borró');
  });
  test('un orden remoto de las demás se conserva', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { const l = s.goals['2026-12-20']; l[0].ord = 2; l[1].ord = 1; l[2].ord = 3; });
    await soltar(cmPage, 'tarjeta', 'C', null);
    expect(await porOrd(cmPage)).toEqual(['gB', 'gA', 'gC']);
  });
});

test.describe('plan de mañana: callback de soltar', () => {
  test('sin cambios remotos, el orden guardado es el de la pantalla', async ({ cmPage }) => {
    await soltar(cmPage, 'manana', 'C', 'A');
    expect(await tareas(cmPage, MANANA)).toEqual(['mC', 'mA', 'mB']);
    expect(await porOrd(cmPage, MANANA)).toEqual(['mC', 'mA', 'mB']);
  });
  test('alta remota: se conserva', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-21'].unshift({ id: 'mD', text: 'D', done: false, q: 'ui', priority: 'high' }); });
    await soltar(cmPage, 'manana', 'C', 'A');
    const t = await tareas(cmPage, MANANA);
    expect([...t].sort()).toEqual(['mA', 'mB', 'mC', 'mD']);
    const o = await porOrd(cmPage, MANANA);
    expect(o.indexOf('mC')).toBe(o.indexOf('mA') - 1);
  });
  test('baja remota de otra: no queda un hueco vacío en la lista', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-21'].splice(1, 1); });
    await soltar(cmPage, 'manana', 'C', 'A');
    expect(await tareas(cmPage, MANANA)).toEqual(['mC', 'mA']);
  });
  test('lo arrastrado se borró afuera: no revive ni mueve otra', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-21'].splice(0, 1); });
    await soltar(cmPage, 'manana', 'A', null);
    expect(await tareas(cmPage, MANANA)).toEqual(['mB', 'mC']);
    expect(await porOrd(cmPage, MANANA)).toEqual([]);
  });
});

test.describe('flechas y botones de subir/bajar', () => {
  test('ejercicio de rutina y de sesión: con alta y baja remotas no se pierde nada', async ({ cmPage }) => {
    await cmPage.evaluate(() => {
      const ex = (id) => ({ id, name: id, equipment: 'x', muscle: 'x', sets: 3, reps: 10, restSecs: 60 });
      S.routines = [{ id: 'r1', name: 'R', emoji: 'x', exercises: [ex('e1'), ex('e2'), ex('e3')] }];
    });
    await remoto(cmPage, (s) => { s.routines[0].exercises.splice(0, 1); s.routines[0].exercises.push({ id: 'e4', name: 'e4' }); });
    await cmPage.evaluate(() => moveRtnEx('r1', 'e3', -1));
    expect(await cmPage.evaluate(() => S.routines[0].exercises.map((e) => e.id))).toEqual(['e3', 'e2', 'e4']);
    await cmPage.evaluate(() => moveRtnEx('r1', 'e1', 1));
    expect(await cmPage.evaluate(() => S.routines[0].exercises.map((e) => e.id))).toEqual(['e3', 'e2', 'e4']);
  });
});

// ── Arrastres de verdad ──
const cortar = (page) => page.evaluate(() => { renderGoals(); renderHabitsCard('vida'); });   // un repintado propio que cae en pleno arrastre
// Lo que esperaba al arrastre ya se pintó (con un campo en edición sigue esperando).
const pintado = (page) => expect.poll(() => page.evaluate(() => !_redibujoDiferido || _campoEditableConFoco()), 'lo que esperaba al arrastre se pinta').toBe(true);
// Centrada (pegada al borde de arriba, el destino quedaba fuera de la pantalla) y quieta: agarrar mientras la página se corre no agarra nada.
async function centrar(l) {
  await l.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  let antes = '';
  await expect.poll(async () => { const b = JSON.stringify(await l.boundingBox()), igual = b === antes; antes = b; return igual; }, { message: 'la fila está quieta', intervals: [60] }).toBe(true);
}
async function conMouse(page, origen, destino, enElMedio, corte) {
  await centrar(origen);
  const a = await origen.boundingBox(), x0 = a.x + a.width / 2, y0 = a.y + a.height / 2;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  let k = 0;
  await expect.poll(async () => { k++; await page.mouse.move(x0 + 6 + (k % 3), y0 - 6 - (k % 4)); return page.evaluate(() => !!document.querySelector('.sortable-ghost')); }, 'el arrastre empieza').toBe(true);
  if (enElMedio) await llega(page, enElMedio);
  if (corte) { await cortar(page); await pintado(page); }
  const b = await destino.boundingBox(), x = b.x + b.width * 0.2, y = b.y + b.height * 0.3;
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x0 + (x - x0) * i / 8, y0 + (y - y0) * i / 8, { steps: 3 }); await page.evaluate(() => 0); }
  await page.mouse.up();
  await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
  await pintado(page);
}
// Con el dedo (el camino del celular: Sortable no usa el arrastre nativo).
async function conDedo(page, origen, destino, enElMedio, corte) {
  await centrar(origen);
  const cdp = await page.context().newCDPSession(page);
  const tocar = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const a = await origen.boundingBox(), x0 = a.x + a.width / 2, y0 = a.y + a.height / 2;
  await tocar('touchStart', x0, y0);
  await expect.poll(() => page.evaluate(() => !!document.querySelector('.sortable-chosen'))).toBe(true);
  let k = 0;
  await expect.poll(async () => { k++; await tocar('touchMove', x0 + 8 + (k % 3), y0 - 8); return page.evaluate(() => !!document.querySelector('.sortable-ghost')); }, 'el arrastre empieza').toBe(true);
  if (enElMedio) await llega(page, enElMedio);
  if (corte) { await cortar(page); await pintado(page); }
  const b = await destino.boundingBox(), x = b.x + b.width * 0.2, y = b.y + b.height * 0.3;
  for (let i = 1; i <= 8; i++) { await tocar('touchMove', x0 + (x - x0) * i / 8, y0 + (y - y0) * i / 8); await page.evaluate(() => new Promise((r) => setTimeout(r, 60))); }
  await tocar('touchEnd');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
  await pintado(page);
}
const tab = (page, n) => page.locator(LISTAS.habitos.fila(n));
const enTarjeta = (page, t) => page.locator('#metasReadonlyBody .tl-q[data-q="ui"] .mrd-text').getByText(t, { exact: true });
const enManana = (page, t) => page.locator('#tomorrowList .goal-item').filter({ has: page.locator('.goal-text-el').getByText(t, { exact: true }) });
async function abrirManana(page) { await page.evaluate(() => plannerOverlayOpen()); await expect(page.locator('#tomorrowList')).toBeVisible(); }
async function agarreManana(page, t) {
  if (esMovil(page)) return enManana(page, t).locator('.goal-priority');
  await enManana(page, t).hover(); return enManana(page, t).locator('.goal-drag');
}
const altaHabito = (s) => { s.habitTrackers.vida.push({ id: 'hD', name: 'D', days: {} }); };

test.describe('arrastre real', () => {
  test('mouse, hábitos: llega un alta y un repintado corta el arrastre; el siguiente la conserva', async ({ cmPage }) => {
    await conMouse(cmPage, tab(cmPage, 'C'), tab(cmPage, 'A'), altaHabito, true);
    expect(await habitos(cmPage)).toEqual(['hA', 'hB', 'hC', 'hD']);
    await conMouse(cmPage, tab(cmPage, 'B'), tab(cmPage, 'A'));
    expect(await habitos(cmPage)).toEqual(['hB', 'hA', 'hC', 'hD']);
  });

  test('mouse, tarjeta: llega un alta y un repintado corta el arrastre; el siguiente la conserva', async ({ cmPage }) => {
    await conMouse(cmPage, enTarjeta(cmPage, 'C'), enTarjeta(cmPage, 'A'), (s) => { s.goals['2026-12-20'].push({ id: 'gD', text: 'D', done: false, q: 'ui', priority: 'high' }); }, true);
    expect((await tareas(cmPage)).sort()).toEqual(['gA', 'gB', 'gC', 'gD']);
    await conMouse(cmPage, enTarjeta(cmPage, 'C'), enTarjeta(cmPage, 'A'));
    await expect.poll(() => porOrd(cmPage)).toEqual(['gC', 'gA', 'gB', 'gD']);
  });

  test('mouse, plan de mañana: llega un alta y un repintado corta el arrastre; el siguiente la conserva', async ({ cmPage }) => {
    await abrirManana(cmPage);
    await conMouse(cmPage, await agarreManana(cmPage, 'C'), enManana(cmPage, 'A'), (s) => { s.goals['2026-12-21'].push({ id: 'mD', text: 'D', done: false, q: 'ui', priority: 'high' }); }, true);
    expect(await tareas(cmPage, MANANA)).toEqual(['mA', 'mB', 'mC', 'mD']);
    await conMouse(cmPage, await agarreManana(cmPage, 'C'), enManana(cmPage, 'A'));
    await expect.poll(() => tareas(cmPage, MANANA)).toEqual(['mC', 'mA', 'mB', 'mD']);
  });

  test('dedo: arrastre de hábitos cortado por un repintado, el siguiente no lo pisa ni duplica', async ({ cmPage }) => {
    await conDedo(cmPage, tab(cmPage, 'C'), tab(cmPage, 'A'), altaHabito, true);
    await conDedo(cmPage, tab(cmPage, 'B'), tab(cmPage, 'A'));
    expect(await habitos(cmPage)).toEqual(['hB', 'hA', 'hC', 'hD']);
  });

  test('dedo: tras un arrastre de hábitos cortado, mover una tarea se guarda y los hábitos no cambian', async ({ cmPage }) => {
    await conDedo(cmPage, tab(cmPage, 'C'), tab(cmPage, 'A'), altaHabito, true);
    await conDedo(cmPage, enTarjeta(cmPage, 'C'), enTarjeta(cmPage, 'A'));
    expect(await habitos(cmPage)).toEqual(['hA', 'hB', 'hC', 'hD']);
    await expect.poll(() => porOrd(cmPage)).toEqual(['gC', 'gA', 'gB']);
  });

  test('dedo con un campo en edición (la pantalla no se repinta): el alta remota no se pierde', async ({ cmPage }) => {
    await cmPage.evaluate(() => { const i = document.createElement('input'); i.id = 'campo'; i.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99999'; document.body.appendChild(i); i.focus(); });
    await llega(cmPage, altaHabito);
    await expect(tab(cmPage, 'D')).toHaveCount(0);
    await conDedo(cmPage, tab(cmPage, 'B'), tab(cmPage, 'A'));
    expect(await habitos(cmPage)).toEqual(['hB', 'hA', 'hC', 'hD']);
  });
});

// El cambio del otro equipo que llega con el dedo o el mouse apretado espera a que se suelte: el arrastre no se corta.
test.describe('un cambio remoto no corta el arrastre', () => {
  const altaHoy = (s) => { s.goals['2026-12-20'].push({ id: 'gD', text: 'D', done: false, q: 'ui', priority: 'high' }); };
  const altaManana = (s) => { s.goals['2026-12-21'].push({ id: 'mD', text: 'D', done: false, q: 'ui', priority: 'high' }); };
  for (const [modo, arrastrar] of [['mouse', conMouse], ['dedo', conDedo]]) {
    test(modo + ', hábitos: queda donde se soltó y el alta aparece', async ({ cmPage }) => {
      await arrastrar(cmPage, tab(cmPage, 'C'), tab(cmPage, 'A'), altaHabito);
      expect(await habitos(cmPage)).toEqual(['hC', 'hA', 'hB', 'hD']);
      await expect(tab(cmPage, 'D')).toHaveCount(1);
      await arrastrar(cmPage, tab(cmPage, 'B'), tab(cmPage, 'A'));
      expect(await habitos(cmPage)).toEqual(['hC', 'hB', 'hA', 'hD']);
    });
    test(modo + ', tarjeta: queda donde se soltó y se repinta el resto de la pantalla', async ({ cmPage }) => {
      await arrastrar(cmPage, enTarjeta(cmPage, 'C'), enTarjeta(cmPage, 'A'), (s) => { s.goals['2026-12-20'].push({ id: 'gD', text: 'D', done: false, q: 'ui', priority: 'high' }); s.habitTrackers.vida.push({ id: 'hD', name: 'D', days: {} }); });
      await expect.poll(() => porOrd(cmPage)).toEqual(['gC', 'gA', 'gB', 'gD']);
      await expect(enTarjeta(cmPage, 'D')).toHaveCount(1);
      await expect(tab(cmPage, 'D')).toHaveCount(1);
    });
  }
  test('plan de mañana: queda donde se soltó y el alta aparece', async ({ cmPage }) => {
    await abrirManana(cmPage);
    await conMouse(cmPage, await agarreManana(cmPage, 'C'), enManana(cmPage, 'A'), altaManana);
    await expect.poll(() => tareas(cmPage, MANANA)).toEqual(['mC', 'mA', 'mB', 'mD']);
    await expect(enManana(cmPage, 'D')).toHaveCount(1);
  });
  test('soltar sin mover: igual se repinta', async ({ cmPage }) => {
    await conMouse(cmPage, enTarjeta(cmPage, 'C'), enTarjeta(cmPage, 'C').first(), altaHoy);   // first: en el celular la copia que sigue al dedo también dice C
    await expect(enTarjeta(cmPage, 'D')).toHaveCount(1);
    expect((await tareas(cmPage)).sort()).toEqual(['gA', 'gB', 'gC', 'gD']);
  });
  test('la fila arrastrada desaparece por un repintado propio: lo que esperaba se pinta igual', async ({ cmPage }) => {
    await conMouse(cmPage, enTarjeta(cmPage, 'C'), enTarjeta(cmPage, 'A'), (s) => { s.habitTrackers.vida.push({ id: 'hD', name: 'D', days: {} }); }, true);
    await expect(tab(cmPage, 'D')).toHaveCount(1);
    expect(await cmPage.evaluate(() => _redibujoDiferido)).toBe(false);
  });
});

test.describe('la vecina de arriba ya no vale: se usa la que sigue', () => {
  test('tarjeta: la de arriba quedó hecha en el otro equipo', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-20'][0].done = true; });
    await soltar(cmPage, 'tarjeta', 'C', 'B');
    expect((await porOrd(cmPage)).filter((i) => i !== 'gA')).toEqual(['gC', 'gB']);
  });
  test('tarjeta: la de arriba cambió de categoría en el otro equipo', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-20'][0].q = 'nn'; s.goals['2026-12-20'][0].priority = 'low'; });
    await soltar(cmPage, 'tarjeta', 'C', 'B');
    expect(await porOrd(cmPage)).toEqual(['gC', 'gB']);
  });
  test('plan de mañana: la de arriba quedó hecha en el otro equipo', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.goals['2026-12-21'][0].done = true; });
    await soltar(cmPage, 'manana', 'C', 'B');
    expect((await porOrd(cmPage, MANANA)).filter((i) => i !== 'mA')).toEqual(['mC', 'mB']);
  });
  for (const conOrden of [false, true]) {
    test('plan de mañana: a la de arriba le cambiaron la prioridad en el otro equipo' + (conOrden ? ' (lista ya ordenada a mano)' : ''), async ({ cmPage }) => {
      if (conOrden) await cmPage.evaluate((d) => { S.goals[d].forEach((g, k) => { g.ord = k + 1; }); renderGoals(); }, MANANA);
      await remoto(cmPage, (s) => { const g = s.goals['2026-12-21'][0]; g.q = 'nn'; g.priority = 'low'; });
      await soltar(cmPage, 'manana', 'C', 'B');
      expect((await porOrd(cmPage, MANANA)).filter((i) => i !== 'mA')).toEqual(['mC', 'mB']);
      expect(await cmPage.evaluate((d) => S.goals[d].find((g) => g.id === 'mC').priority, MANANA)).toBe('high');
    });
  }
  for (const cual of ['tarjeta', 'manana']) {
    const f = cual === 'tarjeta' ? HOY : MANANA, p = cual === 'tarjeta' ? 'g' : 'm';
    test(cual + ': a la de arriba le sacaron la hora en el otro equipo', async ({ cmPage }) => {
      await cmPage.evaluate((d) => { S.goals[d][0].time = '20:00'; renderGoals(); }, f);
      await cmPage.evaluate(([d]) => T.remoto(`(s) => { delete s.goals['${d}'][0].time; s.goals['${d}'].push(s.goals['${d}'].shift()); }`), [f]);
      await soltar(cmPage, cual, 'C', 'B');
      expect((await porOrd(cmPage, f)).filter((i) => i !== p + 'A')).toEqual([p + 'C', p + 'B']);
    });
    test(cual + ': la única vecina cambió de hora: igual queda a su lado', async ({ cmPage }) => {
      await cmPage.evaluate((d) => { S.goals[d].splice(1, 1); renderGoals(); }, f);
      await cmPage.evaluate(([d]) => T.remoto(`(s) => { s.goals['${d}'][0].time = '20:00'; }`), [f]);
      const l = LISTAS[cual], fila = (k) => l.lista + (cual === 'tarjeta' ? ' .mrd-item' : ' .goal-item') + '[data-idx="' + k + '"]';
      await cmPage.evaluate(([sl, a, c]) => { const lista = document.querySelector(sl), item = document.querySelector(c); const o = Array.prototype.indexOf.call(lista.children, item); lista.insertBefore(item, document.querySelector(a)); Sortable.get(lista).options.onEnd({ item, from: lista, to: lista, oldIndex: o, newIndex: Array.prototype.indexOf.call(lista.children, item) }); }, [l.lista, fila(0), fila(1)]);
      expect(await porOrd(cmPage, f)).toEqual([p + 'C', p + 'A']);
    });
  }
  // Cinco tareas: con y sin orden a mano × con y sin hora × lo que el otro equipo le cambió a una o a dos × cuál se arrastra y a dónde.
  // Regla, mirando el orden real antes y después (no qué dato cambió): la soltada queda pegada a su vecina de pantalla más cercana entre las que
  // no se movieron respecto de las intactas; no se pierde ni se duplica ninguna y no toma una prioridad recién cambiada.
  // Se corre 1 de cada 23 casos; con TODAS=1, todos.
  for (const cual of ['tarjeta', 'manana']) {
    test(cual + ': todas las mezclas de orden a mano y de cambios en las vecinas', async ({ cmPage }) => {
      test.setTimeout(process.env.TODAS ? 3600000 : 360000);
      const r = await cmPage.evaluate(async ([c, sel, f, paso]) => {
        _tl.abierto['ui:mas'] = true;   // que se vean las cinco
        const N = ['A', 'B', 'C', 'D', 'E'], malas = []; let casos = 0, n = 0, movidas = 0;
        const CAMBIOS = { hora: (g) => { g.time = '12:40'; }, sacaHora: (g) => { delete g.time; }, franja: (g) => { g.franja = 'n'; }, prio: (g) => { g.priority = 'low'; }, categoria: (g) => { g.q = 'nn'; g.priority = 'low'; }, hecha: (g) => { g.done = true; }, borrada: (g, l) => { l.splice(l.indexOf(g), 1); }, nada: (g) => { g.text += '2'; }, orden: (g) => { g.ord = 9; } };
        const orden = () => (c === 'tarjeta' ? _tlListaCuadro('ui', f) : sortGoalsView(S.goals[f])).map((x) => x.g).filter((g) => !g.done).map((g) => g.id);
        const cambios = [];
        for (const t of Object.keys(CAMBIOS)) for (const x of N) cambios.push([[x, t]]);
        for (const [a, b] of [['A', 'B'], ['B', 'C'], ['B', 'D'], ['C', 'D']]) for (const [t, u] of [['hora', 'hora'], ['franja', 'hora'], ['prio', 'prio'], ['hecha', 'borrada'], ['orden', 'hora']]) cambios.push([[a, t], [b, u]]);
        for (const mask of [0, 31, 1, 2, 16, 21, 10, 28]) for (const horas of [false, true]) for (const cs of cambios) for (const g0 of ['A', 'C', 'E']) for (let dest = 0; dest < 5; dest++) {
          if (n++ % paso || cs.some((x) => x[0] === g0)) continue;
          S.goals[f] = N.map((id, i) => { const g = { id, text: id, done: false, q: 'ui', priority: 'high' }; if (mask >> i & 1) g.ord = i + 1; if (horas && i < 2) g.time = i ? '12:20' : '12:10'; return g; });
          renderGoals();
          const lista = document.querySelector(sel), filas = Array.from(lista.children).filter((e) => e._ref), item = filas.find((e) => e._ref.g.id === g0);
          const oldIndex = Array.prototype.indexOf.call(lista.children, item), antes = filas.map((e) => e._ref.g.id).filter((x) => x !== g0);
          if (filas.length !== 5) { malas.push('filas ' + filas.length); continue; }
          lista.insertBefore(item, filas.filter((e) => e !== item)[dest] || null);
          const newIndex = Array.prototype.indexOf.call(lista.children, item); if (newIndex === oldIndex) continue;
          const vis = Array.from(lista.children).filter((e) => e._ref).map((e) => e._ref.g.id), p = vis.indexOf(g0);
          S = JSON.parse(JSON.stringify(S)); cs.forEach(([x, t]) => CAMBIOS[t](S.goals[f].find((g) => g.id === x), S.goals[f]));
          const ahora = orden().filter((x) => x !== g0), tocadas = cs.map((x) => x[0]), intactas = antes.filter((x) => !tocadas.includes(x));
          const lado = (l, x) => intactas.map((y) => l.indexOf(y) < l.indexOf(x)).join();
          const quietas = antes.filter((x) => ahora.includes(x) && (intactas.includes(x) || lado(antes, x) === lado(ahora, x)));
          // dos tocadas que se cruzaron entre ellas: cualquiera pudo ser la que se movió
          const cruce = quietas.filter((x) => quietas.some((y) => x !== y && (antes.indexOf(x) < antes.indexOf(y)) !== (ahora.indexOf(x) < ahora.indexOf(y))));
          Sortable.get(lista).options.onEnd({ item, from: lista, to: lista, oldIndex, newIndex });
          const q = orden(), i = q.indexOf(g0), dist = (x) => Math.abs(vis.indexOf(x) - p), firmes = quietas.filter((x) => !cruce.includes(x)), min = Math.min(...firmes.map(dist));
          const pegada = (x) => (vis.indexOf(x) < p ? q[i - 1] : q[i + 1]) === x;
          const cerca = firmes.filter((x) => dist(x) === min), bien = !firmes.length || cerca.some(pegada) || cruce.some((x) => dist(x) <= min && pegada(x));
          const esperadas = N.filter((x) => !cs.some((y) => y[0] === x && y[1] === 'borrada')).join(''), pr = S.goals[f].find((g) => g.id === g0).priority;
          casos++; if (quietas.length < antes.length) movidas++;
          if (!bien || S.goals[f].map((g) => g.id).sort().join('') !== esperadas || pr !== 'high' || q.filter((x) => x !== g0).join() !== ahora.join()) malas.push([mask, horas, JSON.stringify(cs), g0, 'se veía ' + vis.join(''), 'ahora ' + ahora.join(''), 'quedó ' + q.join(''), pr].join(' '));
          await new Promise((ok) => setTimeout(ok, 0));
        }
        return { casos, movidas, malas: malas.slice(0, 25), total: malas.length };
      }, [cual, LISTAS[cual].lista, cual === 'tarjeta' ? HOY : MANANA, process.env.TODAS ? 1 : 23]);
      console.log('MATRIZ', cual, JSON.stringify(r, null, 1));
      expect(r.malas).toEqual([]);
      expect(r.casos).toBeGreaterThan(300);
      expect(r.movidas).toBeGreaterThan(100);
    });
  }
});

// La regla sola, sin pantalla. V = lo que se veía con g ya soltada; R = el orden de ahora; después, las que tocó el otro equipo.
test('la vecina que manda: la más cercana de las que siguen en su lugar', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => [
    ['ABgC', 'AZCB', 'B'],    // B se fue y entró Z en el hueco: manda C (pegada), no A (más lejos)
    ['ABgC', 'ABC', ''],      // nada se movió: empate, manda la de arriba
    ['gAB', 'AB', ''],        // primera de la lista
    ['ABg', 'BZA', 'B'],      // B subió al principio: manda A, aunque Z quede en el medio
    ['ABgCD', 'ACBD', 'B'],   // se cruzaron B y C y la tocada es B: manda C
    ['ABgCD', 'ACBD', 'C'],   // igual, pero la tocada es C: manda B
    ['AgB', '', ''],          // no quedó ninguna
  ].map(([v, a, tocadas]) => _tlVecino([...v], 'g', [...a], () => true, (x) => tocadas.includes(x)).join('')));
  expect(r).toEqual(['gC', 'Bg', 'gA', 'Ag', 'gC', 'Bg', 'g']);
});
