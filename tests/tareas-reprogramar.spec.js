// Reprogramar CUALQUIER tarea del día desde el menú «⋯» de la fila (Vida y Planificación): Mañana o una fecha, con Deshacer.
// Tipos: normal, con hora, en proceso, con orden a mano (ord), repetida (solo esa ocurrencia), de Proyectos (cambia el vencimiento allá) y arrastrada.
// Datos inventados; el reloj se fija con page.clock. Corre en escritorio (Planificación) y en celular (tarjeta de la sección, con toque).
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const { abrirCuadro, esMovil } = require('./support/matriz');

const AYER = '2026-11-23', HOY = '2026-11-24', MANANA = '2026-11-25', FUT = '2026-11-27', SEMANA = '2026-12-01';
const hora = (page, f, hh, mm) => { const [y, m, d] = f.split('-').map(Number); return page.clock.setFixedTime(new Date(y, m - 1, d, hh, mm)); };

async function armar(page, goals, extra) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await hora(page, HOY, 11, 10);
  await page.evaluate(([gs, ex]) => {
    S.goals[getActiveDate()] = gs.map((g, i) => ({ id: 'rp' + i, done: false, q: 'ui', priority: 'high', ...g }));
    if (ex && ex.ayer) S.goals[ex.ayer.fecha] = ex.ayer.tareas.map((g, i) => ({ id: 'rpa' + i, done: false, q: 'ui', priority: 'high', ...g }));
    if (ex && ex.manana) S.goals[getTomorrow()] = ex.manana.map((g, i) => ({ id: 'rpm' + i, done: false, q: 'ui', priority: 'high', ...g }));
    if (ex && ex.reglas) S.goalRepeats = ex.reglas;
    if (ex && ex.proy) { const t = Proyectos.get('vida'); ex.proy.forEach((n) => t.push({ icon: '📄', open: false, description: '', notes: '', detailOpen: false, progress: 0, children: [], tipo: 'tarea', ...n })); Proyectos.save('vida'); }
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
async function recargar(page, f, hh = 11, mm = 10) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await hora(page, f, hh, mm);
  await waitForBoot(page);
  await completeLoginOverlay(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate(() => renderGoals());
  await abrirLista(page);
}
const lista = (page) => esMovil(page) ? page.locator('#metas-readonly-card') : page.locator('#goalList');
const principal = (page, q = 'ui') => lista(page).locator(`.tl-q[data-q="${q}"] .tl-q-list .mrd-item`);
const textos = (page, q = 'ui') => principal(page, q).locator('.mrd-text');
const fila = (page, t, q = 'ui') => principal(page, q).filter({ hasText: t });
const menu = (page) => page.locator('.tl-menu');
const modal = (page) => page.locator('#modal-pend-repro');
const dia = (page, f) => page.evaluate((d) => JSON.parse(JSON.stringify(S.goals[d] || [])), f);
const por = async (page, f, t) => (await dia(page, f)).filter((g) => g.text === t);
const regla = (page, id) => page.evaluate((i) => JSON.parse(JSON.stringify(_grFind(i))), id);
const abrirAntes = async (page) => { const b = lista(page).locator('.tl-q[data-q="ui"] .tl-antes'); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); await expect(b).toHaveAttribute('aria-expanded', 'true'); };
const CAP = process.env.CM_CAPTURAS_PROG;
async function shot(page, nombre) {
  if (!CAP) return;
  fs.mkdirSync(CAP, { recursive: true });
  await page.screenshot({ path: path.join(CAP, `${nombre}-${(page.viewportSize() || {}).width}.png`) });
}
const deshacer = async (page) => { await page.locator('#cmundo-toast.show button').click(); await expect(page.locator('#cmundo-toast')).not.toHaveClass(/show/); };

async function abrirRepro(page, filaLoc) {
  await filaLoc.locator('.goal-more').click();
  await expect(menu(page)).toHaveCount(1);
  await menu(page).getByRole('menuitem', { name: 'Reprogramar' }).click();
  await expect(menu(page)).toHaveCount(0);
  await expect(modal(page)).toHaveClass(/open/);
}
async function aManana(page, filaLoc) { await abrirRepro(page, filaLoc); await modal(page).getByRole('button', { name: 'Mañana' }).click(); await expect(modal(page)).not.toHaveClass(/open/); }
async function aFecha(page, filaLoc, f) {
  await abrirRepro(page, filaLoc);
  await modal(page).locator('#pendReproFecha').fill(f);
  await modal(page).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  await expect(modal(page)).not.toHaveClass(/open/);
}

test('1) normal y con horario: «Mañana» o una fecha desde ⋯; se mueven con todos sus campos, no quedan en hoy, y recargar no las devuelve ni las duplica', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, [{ text: 'Llamar al banco', time: '10:30', oblig: true }, { text: 'Comprar yerba' }, { text: 'Quedarse hoy' }]);
  const banco = (await por(cmPage, HOY, 'Llamar al banco'))[0], yerba = (await por(cmPage, HOY, 'Comprar yerba'))[0];
  await abrirRepro(cmPage, fila(cmPage, 'Comprar yerba'));
  await expect(modal(cmPage).locator('#pendReproFecha')).toHaveAttribute('min', MANANA);   // desde mañana
  await expect(modal(cmPage).locator('#pendReproAviso')).toBeHidden();                      // una común no necesita aviso
  await modal(cmPage).getByRole('button', { name: 'Cancelar' }).click();
  expect(await dia(cmPage, MANANA)).toEqual([]);                                             // cancelar no mueve nada
  await abrirRepro(cmPage, fila(cmPage, 'Comprar yerba'));
  await modal(cmPage).locator('#pendReproFecha').fill(HOY);                                  // hoy no vale
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  await expect(modal(cmPage)).toHaveClass(/open/);
  expect((await por(cmPage, HOY, 'Comprar yerba')).length).toBe(1);
  await modal(cmPage).getByRole('button', { name: 'Cancelar' }).click();

  await aManana(cmPage, fila(cmPage, 'Llamar al banco'));
  await expect(cmPage.locator('#cmundo-toast')).toHaveClass(/show/);
  await expect(cmPage.locator('#cmundo-toast')).toContainText('mañana');
  await aFecha(cmPage, fila(cmPage, 'Comprar yerba'), FUT);
  expect(await por(cmPage, MANANA, 'Llamar al banco')).toEqual([banco]);   // mismos campos, hora y «obligatoria» incluidas, mismo id
  expect(await por(cmPage, FUT, 'Comprar yerba')).toEqual([yerba]);
  expect((await dia(cmPage, HOY)).map((g) => g.text)).toEqual(['Quedarse hoy']);
  await expect(textos(cmPage)).toHaveText(['Quedarse hoy']);
  await expect(cmPage.locator('#tomorrowList')).toContainText('Llamar al banco');            // Plan Mañana: misma fuente
  await expect(cmPage.locator('#pendientesCard')).toBeHidden();
  await expect(cmPage.locator('#pendientesPlan')).toBeHidden();

  await recargar(cmPage, HOY);
  expect((await dia(cmPage, HOY)).map((g) => g.text)).toEqual(['Quedarse hoy']);
  expect((await por(cmPage, MANANA, 'Llamar al banco')).length).toBe(1);
  expect((await por(cmPage, FUT, 'Comprar yerba')).length).toBe(1);
  await expect(textos(cmPage)).toHaveText(['Quedarse hoy']);
  expect(consoleErrors).toEqual([]);
});

test('2) en proceso y con orden a mano: conservan enProceso y ord; el ord se descarta si el destino no tiene orden y va al final si lo tiene', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, [{ text: 'A proceso', enProceso: true, ord: 1 }, { text: 'B fija', ord: 2 }, { text: 'C fija', ord: 3 }],
    { manana: [{ text: 'M1', ord: 1 }, { text: 'M2', ord: 2 }] });
  await aManana(cmPage, fila(cmPage, 'A proceso'));
  const a = (await por(cmPage, MANANA, 'A proceso'))[0];
  expect(a.enProceso).toBe(true); expect(a.done).toBe(false);
  expect(a.ord).toBe(3);   // el destino tiene orden a mano: va al final (después de M1 y M2)
  expect((await dia(cmPage, MANANA)).filter((g) => g.ord != null).sort((x, y) => x.ord - y.ord).map((g) => g.text)).toEqual(['M1', 'M2', 'A proceso']);
  await expect(cmPage.locator('#tomorrowList .ep-tag')).toHaveText('en proceso');            // Plan Mañana lo muestra como en proceso
  await aFecha(cmPage, fila(cmPage, 'B fija'), FUT);
  const b = (await por(cmPage, FUT, 'B fija'))[0];
  expect(b).not.toHaveProperty('ord');   // ese día no tiene orden a mano: no se cuela arriba
  expect(b.done).toBe(false);
  const hoy = await dia(cmPage, HOY);
  expect(hoy.map((g) => [g.text, g.ord])).toEqual([['C fija', 3]]);   // lo que queda no se renumera
  await recargar(cmPage, HOY);
  expect((await por(cmPage, MANANA, 'A proceso')).length).toBe(1);
  expect((await por(cmPage, FUT, 'B fija')).length).toBe(1);
  expect((await dia(cmPage, HOY)).length).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('3) repetida: solo esa ocurrencia (se salta el origen, copia sin regla y con id nuevo); la regla no cambia y nada se regenera, ni al día siguiente real', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(90000);
  const R = { id: 'grR', text: 'Regar plantas', q: 'ui', priority: 'high', time: null, byDays: [2], startDate: '2026-11-17', skips: [] };   // martes
  await armar(cmPage, [{ text: 'Otra común' }], { reglas: [R] });
  const inst = (await por(cmPage, HOY, 'Regar plantas'))[0];
  expect(inst.repId).toBe('grR'); expect(inst.id).toBe('rep:grR:' + HOY);
  await aFecha(cmPage, fila(cmPage, 'Regar plantas'), FUT);
  expect(await por(cmPage, HOY, 'Regar plantas')).toEqual([]);
  const copia = (await por(cmPage, FUT, 'Regar plantas'));
  expect(copia.length).toBe(1);
  expect(copia[0]).not.toHaveProperty('repId');
  expect(copia[0].id).not.toBe(inst.id); expect(copia[0].id.startsWith('rep:')).toBe(false);
  expect(await regla(cmPage, 'grR')).toEqual({ ...R, skips: [HOY] });   // la regla sigue igual: solo se saltó esta fecha
  await recargar(cmPage, HOY);
  expect(await por(cmPage, HOY, 'Regar plantas')).toEqual([]);   // no se regenera en el día origen
  expect((await por(cmPage, FUT, 'Regar plantas')).length).toBe(1);
  await recargar(cmPage, FUT);   // el día de destino: aparece una sola vez (el viernes la regla no cae)
  expect((await por(cmPage, FUT, 'Regar plantas')).length).toBe(1);
  await expect(textos(cmPage).filter({ hasText: 'Regar plantas' })).toHaveCount(1);
  expect(await por(cmPage, HOY, 'Regar plantas')).toEqual([]);
  await recargar(cmPage, SEMANA);   // el martes siguiente la regla vuelve a generar la suya, con su vínculo
  const sig = await por(cmPage, SEMANA, 'Regar plantas');
  expect(sig.length).toBe(1); expect(sig[0].repId).toBe('grR'); expect(sig[0].id).toBe('rep:grR:' + SEMANA);
  expect(consoleErrors).toEqual([]);
});

test('4) de Proyectos: se cambia el vencimiento en Proyectos (con aviso en el modal), no se vuelve a crear hoy y el día llega una sola vez', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(90000);
  await armar(cmPage, [{ text: 'Común' }], { proy: [{ id: 'tpA', label: 'Pagar patente', done: false, priority: '1', dueDate: HOY }] });
  const g0 = (await por(cmPage, HOY, 'Pagar patente'))[0];
  expect(g0.fromTask).toBe('tpA');
  await abrirRepro(cmPage, fila(cmPage, 'Pagar patente'));
  await expect(modal(cmPage).locator('#pendReproAviso')).toBeVisible();
  await expect(modal(cmPage).locator('#pendReproAviso')).toContainText('Proyectos');
  await shot(cmPage, 'modal-proyectos');
  await modal(cmPage).locator('#pendReproFecha').fill(FUT);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpA').dueDate)).toBe(FUT);   // la fuente de verdad cambió
  expect(await por(cmPage, HOY, 'Pagar patente')).toEqual([]);
  await cmPage.evaluate(() => renderGoals());   // el sync de vencimientos no la vuelve a crear hoy
  expect(await por(cmPage, HOY, 'Pagar patente')).toEqual([]);
  expect((await por(cmPage, FUT, 'Pagar patente')).length).toBe(1);
  await recargar(cmPage, HOY);
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpA').dueDate)).toBe(FUT);
  expect(await por(cmPage, HOY, 'Pagar patente')).toEqual([]);
  await recargar(cmPage, FUT);   // llega el día: una sola tarea, no dos
  expect((await por(cmPage, FUT, 'Pagar patente')).length).toBe(1);
  await expect(textos(cmPage).filter({ hasText: 'Pagar patente' })).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('5) arrastrada (de ayer): se reprograma desde ⋯ y deja de ser pendiente; no vuelve ni se duplica', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, [{ text: 'De hoy' }], { ayer: { fecha: AYER, tareas: [{ text: 'Quedó de ayer', time: '09:00' }, { text: 'Otra de ayer', enProceso: true }] } });
  await abrirAntes(cmPage);
  const antes = lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes-rows .mrd-item');
  await expect(antes).toHaveCount(2);
  const q = (await por(cmPage, AYER, 'Quedó de ayer'))[0], o = (await por(cmPage, AYER, 'Otra de ayer'))[0];
  await aManana(cmPage, antes.filter({ hasText: 'Quedó de ayer' }));
  expect(await por(cmPage, AYER, 'Quedó de ayer')).toEqual([]);
  expect(await por(cmPage, MANANA, 'Quedó de ayer')).toEqual([q]);
  await abrirAntes(cmPage);   // sigue abierto tras el repintado
  await aFecha(cmPage, lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes-rows .mrd-item').filter({ hasText: 'Otra de ayer' }), FUT);
  expect(await por(cmPage, FUT, 'Otra de ayer')).toEqual([o]);   // en proceso, intacta
  expect((await dia(cmPage, HOY)).map((g) => g.text)).toEqual(['De hoy']);
  await recargar(cmPage, HOY);
  await expect(lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes')).toHaveCount(0);   // ya no queda nada de antes
  expect((await por(cmPage, MANANA, 'Quedó de ayer')).length).toBe(1);
  expect((await por(cmPage, FUT, 'Otra de ayer')).length).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('6) Deshacer: normal con hora, en proceso con orden y repetida vuelven exactamente a donde estaban (mismos campos, mismo lugar, regla sin salto)', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  const R = { id: 'grU', text: 'Estirar', q: 'ui', priority: 'high', time: null, byDays: [2], startDate: '2026-11-17', skips: [] };
  await armar(cmPage, [{ text: 'Uno con hora', time: '10:30' }, { text: 'Dos en proceso', enProceso: true, ord: 2 }, { text: 'Tres fija', ord: 1 }], { reglas: [R], manana: [{ text: 'M1', ord: 1 }] });
  const antes = await dia(cmPage, HOY);
  for (const t of ['Uno con hora', 'Dos en proceso']) {
    await aManana(cmPage, fila(cmPage, t));
    expect((await por(cmPage, MANANA, t)).length).toBe(1);
    await deshacer(cmPage);
    expect(await por(cmPage, MANANA, t)).toEqual([]);
  }
  expect(await dia(cmPage, HOY)).toEqual(antes);   // exactamente igual, incluido el orden del arreglo
  await expect(textos(cmPage).filter({ hasText: 'Uno con hora' })).toHaveCount(1);
  await aFecha(cmPage, fila(cmPage, 'Estirar'), FUT);
  expect((await regla(cmPage, 'grU')).skips).toEqual([HOY]);
  await deshacer(cmPage);
  expect((await regla(cmPage, 'grU')).skips).toEqual([]);
  expect(await dia(cmPage, HOY)).toEqual(antes);
  expect(await dia(cmPage, FUT)).toEqual([]);
  await recargar(cmPage, HOY);
  expect(await dia(cmPage, HOY)).toEqual(antes);
  expect(consoleErrors).toEqual([]);
});

test('7) Deshacer de Proyectos y de una arrastrada: el vencimiento y la tarea vuelven a su lugar', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [], { proy: [{ id: 'tpB', label: 'Renovar seguro', done: false, priority: '1', dueDate: HOY }], ayer: { fecha: AYER, tareas: [{ text: 'Vieja' }] } });
  await aManana(cmPage, fila(cmPage, 'Renovar seguro'));
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpB').dueDate)).toBe(MANANA);
  await deshacer(cmPage);
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpB').dueDate)).toBe(HOY);
  expect((await por(cmPage, HOY, 'Renovar seguro')).length).toBe(1);
  expect(await dia(cmPage, MANANA)).toEqual([]);
  await abrirAntes(cmPage);
  await aManana(cmPage, lista(cmPage).locator('.tl-q[data-q="ui"] .tl-antes-rows .mrd-item').filter({ hasText: 'Vieja' }));
  await deshacer(cmPage);
  expect((await por(cmPage, AYER, 'Vieja')).length).toBe(1);
  expect(await dia(cmPage, MANANA)).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('8) las hechas no ofrecen reprogramar y el menú lo ofrece en toda tarea no hecha', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, [{ text: 'Pendiente' }, { text: 'Ya hecha', done: true }]);
  await fila(cmPage, 'Pendiente').locator('.goal-more').click();
  await expect(menu(cmPage).getByRole('menuitem', { name: 'Reprogramar' })).toHaveCount(1);
  await expect(menu(cmPage).getByRole('menuitem', { name: 'En proceso' })).toHaveCount(1);
  await shot(cmPage, 'menu');
  await cmPage.keyboard.press('Escape');
  await expect(menu(cmPage)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
