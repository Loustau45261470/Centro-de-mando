// Vista «Programadas»: todas las tareas de días futuros (misma fuente que Plan Mañana), agrupadas por fecha, con acceso y contador desde la tarjeta de Vida
// y desde Planificación. Acciones: hecha (pasa a hoy ya hecha), traer a hoy, cambiar fecha, cambiar categoría; todas con Deshacer salvo la categoría.
// Datos inventados; el reloj se fija con page.clock. Escritorio y celular (con toque).
'use strict';
const fs = require('fs');
const path = require('path');
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const { esMovil } = require('./support/matriz');

const HOY = '2026-11-24', MANANA = '2026-11-25', FUT = '2026-11-27', LEJOS = '2027-03-01', OTRO = '2026-12-09';
const hora = (page, f, hh, mm) => { const [y, m, d] = f.split('-').map(Number); return page.clock.setFixedTime(new Date(y, m - 1, d, hh, mm)); };
const CAP = process.env.CM_CAPTURAS_PROG;

// futuras = { 'YYYY-MM-DD': [tareas] }; extra: { hoy: [tareas de hoy], reglas, proy }
async function armar(page, futuras, extra) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await expect(page.locator('#tab-vida')).toHaveClass(/active/);
  await hora(page, HOY, 11, 10);
  await page.evaluate(([fu, ex]) => {
    S.goals[getActiveDate()] = ((ex && ex.hoy) || []).map((g, i) => ({ id: 'ph' + i, done: false, q: 'ui', priority: 'high', ...g }));
    Object.keys(fu).forEach((f, k) => { S.goals[f] = fu[f].map((g, i) => ({ id: 'pf' + k + '_' + i, done: false, q: 'ui', priority: 'high', ...g })); });
    if (ex && ex.reglas) S.goalRepeats = ex.reglas;
    if (ex && ex.proy) { const t = Proyectos.get('vida'); ex.proy.forEach((n) => t.push({ icon: '📄', open: false, description: '', notes: '', detailOpen: false, progress: 0, children: [], tipo: 'tarea', ...n })); Proyectos.save('vida'); }
    saveState(); renderGoals();
  }, [futuras, extra || null]);
}
async function recargar(page, f = HOY) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await hora(page, f, 11, 10);
  await waitForBoot(page);
  await completeLoginOverlay(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('.nav-btn[data-tab="vida"]');
  await page.evaluate(() => renderGoals());
}
const dia = (page, f) => page.evaluate((d) => JSON.parse(JSON.stringify(S.goals[d] || [])), f);
const por = async (page, f, t) => (await dia(page, f)).filter((g) => g.text === t);
const regla = (page, id) => page.evaluate((i) => JSON.parse(JSON.stringify(_grFind(i))), id);
const ov = (page) => page.locator('#ov-programadas');
const filaP = (page, t) => ov(page).locator('.prg-fila').filter({ hasText: t });
const modal = (page) => page.locator('#modal-pend-repro');
const deshacer = async (page) => { await page.locator('#cmundo-toast.show button').click(); await expect(page.locator('#cmundo-toast')).not.toHaveClass(/show/); };
// el acceso de Vida (tarjeta de la sección) siempre; el de Planificación solo en escritorio (con el overlay abierto)
const accesoVida = (page) => page.locator('#metas-readonly-card .prog-acceso');
const accesoPlan = (page) => page.locator('#metas-hoy-card .prog-acceso');
async function abrirProg(page) {
  if (!esMovil(page)) {
    await page.evaluate(() => plannerOverlayOpen());
    await expect(page.locator('#ov-planner')).toHaveClass(/show/);
    await accesoPlan(page).click();
  } else await accesoVida(page).click();
  await expect(ov(page)).toHaveClass(/show/);
}
async function shot(page, nombre) {
  if (!CAP) return;
  fs.mkdirSync(CAP, { recursive: true });
  await page.screenshot({ path: path.join(CAP, `${nombre}-${(page.viewportSize() || {}).width}.png`) });
}

const MIX = {
  [MANANA]: [{ text: 'Normal A' }, { text: 'Con hora B', time: '15:30', oblig: true }, { text: 'En proceso C', enProceso: true }, { text: 'Fija D', ord: 1 }, { text: 'Fija E', ord: 2 }],
  [FUT]: [{ text: 'Futura F', q: 'un', priority: 'mid' }],
};

test('1) acceso con contador en Vida y en Planificación; estado vacío cuidado; Esc cierra', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, {});
  await expect(accesoVida(cmPage)).toBeVisible();
  await expect(accesoVida(cmPage).locator('.prog-n')).toHaveText('0');
  await abrirProg(cmPage);
  await expect(ov(cmPage).locator('.prg-vacio')).toBeVisible();
  await expect(ov(cmPage).locator('.prg-vacio')).toContainText('Nada programado');
  await expect(ov(cmPage).locator('.prg-fila')).toHaveCount(0);
  await shot(cmPage, 'vacio');
  await cmPage.keyboard.press('Escape');
  await expect(ov(cmPage)).not.toHaveClass(/show/);
  await cmPage.evaluate(([fu]) => { S.goals[fu] = [{ id: 'z1', text: 'Una futura', done: false, q: 'ui', priority: 'high' }, { id: 'z2', text: 'Ya hecha', done: true, q: 'ui', priority: 'high' }]; S.goals['2026-11-20'] = [{ id: 'z3', text: 'Pasada', done: false, q: 'ui', priority: 'high' }]; saveState(); renderGoals(); }, [FUT]);
  await expect(accesoVida(cmPage).locator('.prog-n')).toHaveText('1');   // solo las no hechas y de días futuros
  if (!esMovil(cmPage)) { await cmPage.evaluate(() => plannerOverlayOpen()); await expect(accesoPlan(cmPage).locator('.prog-n')).toHaveText('1'); }
  expect(consoleErrors).toEqual([]);
});

test('2) agrupadas por fecha (Mañana, viernes 27 nov…, sin límite de días) y en el mismo orden que Plan Mañana; en proceso se ve como en proceso', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { ...MIX, [LEJOS]: [{ text: 'Muy lejos' }], '2026-11-20': [{ text: 'Pasada' }] });
  await abrirProg(cmPage);
  const grupos = ov(cmPage).locator('.prg-dia');
  await expect(grupos).toHaveCount(3);
  await expect(grupos.nth(0)).toHaveAttribute('data-fecha', MANANA);
  await expect(grupos.nth(0).locator('.prg-dia-n')).toHaveText('Mañana');
  await expect(grupos.nth(1)).toHaveAttribute('data-fecha', FUT);
  await expect(grupos.nth(1).locator('.prg-dia-n')).toHaveText('viernes 27 nov');
  await expect(grupos.nth(2).locator('.prg-dia-n')).toHaveText('lunes 1 mar 2027');
  await expect(grupos.nth(0).locator('.prg-fila')).toHaveCount(5);
  await expect(ov(cmPage).locator('.prg-fila').filter({ hasText: 'Pasada' })).toHaveCount(0);
  await expect(filaP(cmPage, 'En proceso C').locator('.ep-tag')).toHaveText('en proceso');
  await expect(filaP(cmPage, 'En proceso C')).toHaveClass(/proceso/);
  await expect(filaP(cmPage, 'Normal A').locator('.ep-tag')).toHaveCount(0);
  await expect(filaP(cmPage, 'Con hora B')).toContainText('3:30');
  await expect(ov(cmPage).locator('.prg-resumen')).toContainText('7');   // total
  await shot(cmPage, 'lista');
  // misma fuente que Plan Mañana: las mismas tareas de mañana
  const pm = await cmPage.locator('#tomorrowList').innerText();
  for (const t of ['Normal A', 'Con hora B', 'En proceso C', 'Fija D', 'Fija E']) expect(pm).toContain(t);
  // alta desde Plan Mañana → aparece acá sin recargar nada
  await cmPage.evaluate((m) => { S.goals[m].push({ id: 'nuevaPM', text: 'Nueva de Plan Mañana', done: false, q: 'ni', priority: 'mid' }); saveState(); renderGoals(); }, MANANA);
  await expect(filaP(cmPage, 'Nueva de Plan Mañana')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('3) «hecha»: pasa a hoy ya hecha y cuenta hoy; en proceso pierde ese estado; con Deshacer; recargar no la devuelve', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, MIX, { hoy: [{ text: 'Ya de hoy' }] });
  await abrirProg(cmPage);
  await expect(cmPage.locator('#goalsTotalNum')).toHaveText('/ 1');
  for (const t of ['Normal A', 'Con hora B', 'En proceso C', 'Fija D']) {
    const o = (await por(cmPage, MANANA, t))[0];
    await filaP(cmPage, t).locator('.prg-hecha').click();
    await expect(filaP(cmPage, t)).toHaveCount(0);
    const h = (await por(cmPage, HOY, t))[0];
    expect(h.done).toBe(true); expect(h).not.toHaveProperty('enProceso');
    expect(h.id).toBe(o.id); expect(h.text).toBe(o.text); expect(h.time).toBe(o.time); expect(h.oblig).toBe(o.oblig);
    expect(await por(cmPage, MANANA, t)).toEqual([]);
  }
  await expect(cmPage.locator('#goalsDoneNum')).toHaveText('4');   // cuentan hoy: 4 hechas
  await expect(cmPage.locator('#goalsTotalNum')).toHaveText('/ 5');
  await deshacer(cmPage);   // la última: «Fija D»
  expect((await por(cmPage, MANANA, 'Fija D')).length).toBe(1);
  expect(await por(cmPage, HOY, 'Fija D')).toEqual([]);
  expect((await por(cmPage, MANANA, 'Fija D'))[0].ord).toBe(1);
  await recargar(cmPage);
  expect((await por(cmPage, HOY, 'Normal A')).length).toBe(1);
  expect(await por(cmPage, MANANA, 'Normal A')).toEqual([]);
  expect((await por(cmPage, MANANA, 'Fija D')).length).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('4) «traer a hoy»: la tarea queda en hoy sin hacer, con sus campos (en proceso incluido); el orden a mano se descarta si hoy no tiene orden', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, MIX, { hoy: [{ text: 'Ya de hoy' }] });
  await abrirProg(cmPage);
  for (const t of ['Normal A', 'Con hora B', 'En proceso C', 'Fija D']) {
    const o = (await por(cmPage, MANANA, t))[0];
    await filaP(cmPage, t).locator('.prg-hoy').click();
    const h = (await por(cmPage, HOY, t))[0];
    const { ord, ...resto } = o;
    expect(h).toEqual(resto);   // todos los campos, enProceso incluido, menos el ord (hoy no tiene orden a mano)
    expect(await por(cmPage, MANANA, t)).toEqual([]);
  }
  await expect(cmPage.locator('#goalsTotalNum')).toHaveText('/ 4');   // «En proceso C» no cuenta; las otras tres + la de hoy sí
  await deshacer(cmPage);
  expect(await por(cmPage, HOY, 'Fija D')).toEqual([]);
  expect((await por(cmPage, MANANA, 'Fija D'))[0].ord).toBe(1);
  await recargar(cmPage);
  expect((await por(cmPage, HOY, 'Normal A')).length).toBe(1);
  expect(await por(cmPage, MANANA, 'Normal A')).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('5) «cambiar fecha»: abre el modal con la fecha actual, mueve la tarea (ord al final si el destino tiene orden) y se deshace; recargar la deja en su nuevo día', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, { ...MIX, [OTRO]: [{ text: 'Del otro día', ord: 1 }] });
  await abrirProg(cmPage);
  await filaP(cmPage, 'Con hora B').locator('.prg-fecha').click();
  await expect(modal(cmPage)).toHaveClass(/open/);
  await expect(modal(cmPage).locator('#pendReproFecha')).toHaveValue(MANANA);
  await modal(cmPage).getByRole('button', { name: 'Cancelar' }).click();
  expect((await por(cmPage, MANANA, 'Con hora B')).length).toBe(1);
  const o = (await por(cmPage, MANANA, 'Con hora B'))[0];
  await filaP(cmPage, 'Con hora B').locator('.prg-fecha').click();
  await modal(cmPage).locator('#pendReproFecha').fill(OTRO);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  expect(await por(cmPage, MANANA, 'Con hora B')).toEqual([]);
  const m = (await por(cmPage, OTRO, 'Con hora B'))[0];
  expect(m).toEqual(o);   // sin lugar fijo propio: no se le inventa uno (va después de las que sí lo tienen, como cualquier nueva)
  await expect(ov(cmPage).locator(`.prg-dia[data-fecha="${OTRO}"] .prg-fila`)).toHaveCount(2);
  await deshacer(cmPage);
  expect((await por(cmPage, MANANA, 'Con hora B'))[0]).toEqual(o);
  expect(await por(cmPage, OTRO, 'Con hora B')).toEqual([]);
  // con lugar fijo (Fija D, ord 1) a un día que tiene orden a mano: va al final
  await filaP(cmPage, 'Fija D').locator('.prg-fecha').click();
  await modal(cmPage).locator('#pendReproFecha').fill(OTRO);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  expect((await por(cmPage, OTRO, 'Fija D'))[0].ord).toBe(2);
  // en proceso a otra fecha: conserva el estado; ord se descarta en un día sin orden
  await filaP(cmPage, 'En proceso C').locator('.prg-fecha').click();
  await modal(cmPage).locator('#pendReproFecha').fill(LEJOS);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  expect((await por(cmPage, LEJOS, 'En proceso C'))[0].enProceso).toBe(true);
  await filaP(cmPage, 'Fija E').locator('.prg-fecha').click();
  await modal(cmPage).locator('#pendReproFecha').fill(LEJOS);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  expect((await por(cmPage, LEJOS, 'Fija E')).length).toBe(1);
  expect((await por(cmPage, LEJOS, 'Fija E'))[0]).not.toHaveProperty('ord');   // LEJOS no tenía orden a mano: el ord se descarta (no se cuela arriba)
  expect(consoleErrors).toEqual([]);
});

test('6) «cambiar categoría» desde la fila: queda en el mismo día, cambia q y prioridad, y recargar la conserva', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, MIX);
  await abrirProg(cmPage);
  await filaP(cmPage, 'Futura F').locator('.prg-q').selectOption('nn');
  const g = (await por(cmPage, FUT, 'Futura F'))[0];
  expect(g.q).toBe('nn'); expect(g.priority).toBe('low');
  await filaP(cmPage, 'En proceso C').locator('.prg-q').selectOption('ni');
  const c = (await por(cmPage, MANANA, 'En proceso C'))[0];
  expect(c.q).toBe('ni'); expect(c.enProceso).toBe(true); expect(c.priority).toBe('mid');
  await expect(filaP(cmPage, 'Futura F')).toHaveAttribute('data-q', 'nn');
  await recargar(cmPage);
  expect((await por(cmPage, FUT, 'Futura F'))[0].q).toBe('nn');
  expect(consoleErrors).toEqual([]);
});

test('7) repetida (instancia de mañana): hecha / traer a hoy / cambiar fecha mueven solo esa ocurrencia (copia sin regla, mañana no se regenera)', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(90000);
  const R = { id: 'grP', text: 'Tomar agua', q: 'ui', priority: 'high', time: null, byDays: [3], startDate: '2026-11-18', skips: [] };   // miércoles = MANANA
  await armar(cmPage, {}, { reglas: [R] });
  const inst = (await por(cmPage, MANANA, 'Tomar agua'))[0];
  expect(inst.repId).toBe('grP');   // ensureGoalRepeats generó la de mañana
  await abrirProg(cmPage);
  await expect(filaP(cmPage, 'Tomar agua')).toHaveCount(1);
  await filaP(cmPage, 'Tomar agua').locator('.prg-hecha').click();
  const h = (await por(cmPage, HOY, 'Tomar agua'))[0];
  expect(h.done).toBe(true); expect(h).not.toHaveProperty('repId'); expect(h.id).not.toBe(inst.id);
  expect(await por(cmPage, MANANA, 'Tomar agua')).toEqual([]);
  expect((await regla(cmPage, 'grP')).skips).toEqual([MANANA]);
  expect((await regla(cmPage, 'grP')).byDays).toEqual([3]);
  await recargar(cmPage);   // mañana no se regenera
  expect(await por(cmPage, MANANA, 'Tomar agua')).toEqual([]);
  expect((await por(cmPage, HOY, 'Tomar agua')).length).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('8) repetida: «cambiar fecha» y «traer a hoy» con Deshacer devuelven la ocurrencia y la regla', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  const R = { id: 'grQ', text: 'Leer diez minutos', q: 'ni', priority: 'mid', time: null, byDays: [3], startDate: '2026-11-18', skips: [] };
  await armar(cmPage, {}, { reglas: [R] });
  const inst = (await por(cmPage, MANANA, 'Leer diez minutos'))[0];
  await abrirProg(cmPage);
  await filaP(cmPage, 'Leer diez minutos').locator('.prg-fecha').click();
  await modal(cmPage).locator('#pendReproFecha').fill(OTRO);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  const c = (await por(cmPage, OTRO, 'Leer diez minutos'));
  expect(c.length).toBe(1); expect(c[0]).not.toHaveProperty('repId');
  expect((await regla(cmPage, 'grQ')).skips).toEqual([MANANA]);
  await deshacer(cmPage);
  expect((await regla(cmPage, 'grQ')).skips).toEqual([]);
  expect(await por(cmPage, OTRO, 'Leer diez minutos')).toEqual([]);
  expect((await por(cmPage, MANANA, 'Leer diez minutos'))[0]).toEqual(inst);
  await filaP(cmPage, 'Leer diez minutos').locator('.prg-hoy').click();
  const h = (await por(cmPage, HOY, 'Leer diez minutos'))[0];
  expect(h.done).toBe(false); expect(h).not.toHaveProperty('repId');
  await deshacer(cmPage);
  expect(await por(cmPage, HOY, 'Leer diez minutos')).toEqual([]);
  expect((await por(cmPage, MANANA, 'Leer diez minutos')).length).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('9) de Proyectos (empujada a mañana): cambiar fecha cambia el vencimiento allá; hecha completa la tarea de Proyectos', async ({ cmPage, consoleErrors }) => {
  test.setTimeout(60000);
  await armar(cmPage, { [MANANA]: [{ text: 'Proy uno', fromTask: 'tpU', fromTab: 'vida' }, { text: 'Proy dos', fromTask: 'tpD', fromTab: 'vida' }] },
    { proy: [{ id: 'tpU', label: 'Proy uno', done: false, priority: '2', dueDate: MANANA }, { id: 'tpD', label: 'Proy dos', done: false, priority: '2', dueDate: MANANA }] });
  await abrirProg(cmPage);
  await filaP(cmPage, 'Proy uno').locator('.prg-fecha').click();
  await expect(modal(cmPage).locator('#pendReproAviso')).toContainText('Proyectos');
  await modal(cmPage).locator('#pendReproFecha').fill(OTRO);
  await modal(cmPage).getByRole('button', { name: 'Reprogramar', exact: true }).click();
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpU').dueDate)).toBe(OTRO);
  expect((await por(cmPage, OTRO, 'Proy uno')).length).toBe(1);
  await deshacer(cmPage);
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpU').dueDate)).toBe(MANANA);
  expect((await por(cmPage, MANANA, 'Proy uno')).length).toBe(1);
  await filaP(cmPage, 'Proy dos').locator('.prg-hecha').click();
  const h = (await por(cmPage, HOY, 'Proy dos'))[0];
  expect(h.done).toBe(true);
  expect(await cmPage.evaluate(() => Proyectos.findById('vida', 'tpD').done)).toBe(true);
  expect(await por(cmPage, MANANA, 'Proy dos')).toEqual([]);
  await recargar(cmPage);
  expect((await por(cmPage, HOY, 'Proy dos')).length).toBe(1);   // sin duplicar por el sync de vencimientos
  expect((await por(cmPage, MANANA, 'Proy uno')).length).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('10) celular y escritorio: sin desborde, botones con zona de toque suficiente, casilla a la derecha; capturas', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { ...MIX, [LEJOS]: [{ text: 'Una tarea con un texto bastante largo para ver cómo se acomoda en la fila de la vista y no se parte de a dos letras', time: '08:15' }] });
  await abrirProg(cmPage);
  const r = await cmPage.evaluate(() => {
    const o = document.querySelector('#ov-programadas .cm-ov-body');
    const f = document.querySelector('#ov-programadas .prg-fila');
    const bb = (s) => { const b = f.querySelector(s).getBoundingClientRect(); return { x: b.x, w: b.width, h: b.height, r: b.right }; };
    const ck = bb('.prg-hecha'), hoy = bb('.prg-hoy'), fe = bb('.prg-fecha');
    return { desborde: o.scrollWidth - o.clientWidth, fila: f.getBoundingClientRect().right, ck, hoy, fe, texto: document.querySelector('#ov-programadas .prg-dia:last-of-type .prg-text').getBoundingClientRect().width };
  });
  expect(r.desborde).toBeLessThanOrEqual(1);
  expect(r.ck.x).toBeGreaterThan(r.hoy.x);       // la casilla va al final, a la derecha
  expect(r.ck.x).toBeGreaterThan(r.fe.x);
  expect(r.hoy.h).toBeGreaterThanOrEqual(32); expect(r.fe.h).toBeGreaterThanOrEqual(32); expect(r.fe.w).toBeGreaterThanOrEqual(32);
  expect(r.texto).toBeGreaterThanOrEqual(esMovil(cmPage) ? 120 : 200);
  await shot(cmPage, 'programadas');
  // a mitad de animación: recién abierto (la entrada de las filas dura ~600 ms)
  await cmPage.keyboard.press('Escape');
  await cmPage.emulateMedia({ reducedMotion: 'no-preference' });
  await abrirProg(cmPage);
  await cmPage.evaluate(() => document.getAnimations().forEach((a) => { if (/^prog/.test(a.animationName || '')) { a.pause(); a.currentTime = 230; } }));   // congela la entrada a mitad de camino
  await shot(cmPage, 'programadas-animando');
  expect(consoleErrors).toEqual([]);
});
