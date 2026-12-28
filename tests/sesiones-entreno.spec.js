// Sesiones (Salud · Entrenamiento): registro de cualquier entrenamiento con su propósito. La sesión se refleja en la entrada del plan
// (Progreso y Semana la cuentan una vez), la sesión en curso vive en el equipo y dibujar no escribe nada en S. Datos inventados.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const HOY = '2026-12-22';   // martes
const AYER = '2026-12-21';
const ses = (id, mas) => Object.assign({ id, f: HOY, t: 'bjj', min: 90, prop: 'Propósito ' + id, c: 'si', cal: 4, int: 6, conc: 4, sens: 3, apr: [] }, mas);
const planCon = (...claves) => ({ fijo: { 1: Object.fromEntries(claves.map((c, i) => ['u' + i, { uid: 'u' + i, o: i, franja: i ? 'noche' : 'tarde', tipo: 'actividad', clave: c }])) }, semanas: {}, corridas: {}, pendientes: {} });
const RUTINA = { id: 'r_push', name: 'Push', icon: 'P', exercises: [] };
const LOG = { r_push: [{ id: 'ses-1', date: HOY, exSets: {}, vol: 4120, sets: 34, duration: 4200, proposito: 'Subir el press', cumplido: 'medias' }] };

async function preparar(page, datos = {}, hoy = HOY) {
  await page.click('.nav-btn[data-tab="salud"]');
  await expect(page.locator('#tab-salud')).toHaveClass(/active/);
  await page.evaluate(([datos, hoy]) => {
    window.__hoy = hoy; window.getActiveDate = () => window.__hoy;
    Object.assign(S, { sesionesEntreno: [], actividadesHechas: {}, planEntreno: { fijo: {}, semanas: {}, corridas: {}, pendientes: {} }, routineLog: {}, entrenoPropositos: {}, activeRtnSession: null }, datos);
    _entAbrir('plan');
  }, [datos, hoy]);
  await expect(page.locator('#ov-gym')).toHaveClass(/show/);
  await irTab(page, 'Sesiones');
}
const irTab = (page, t) => page.locator('#rutinas-wrap .pe-tab', { hasText: t }).click();
const L = page => page.evaluate(() => JSON.parse(JSON.stringify(S.sesionesEntreno)));
// lo que ven Plan, Progreso y Semana (marcas + sesiones) y lo que hay de verdad guardado como marca
const hechas = page => page.evaluate(() => Object.values(PlanEntreno.actividadesCon(S.actividadesHechas, S.sesionesEntreno, S.planEntreno)));
const hechasRaw = page => page.evaluate(() => JSON.parse(JSON.stringify(S.actividadesHechas || {})));
const tipo = (page, t) => page.click(`.stx-tp[data-t="${t}"]`);
const escala = (page, k, v) => page.click(`.stx-esc[data-k="${k}"] button[data-v="${v}"]`);
async function resultado(page, { c = 'si', cal = 4, int = 8, conc = 5, sens = 4 } = {}) {
  await page.click(`.stx-cm button[data-c="${c}"]`);
  await escala(page, 'cal', cal); await escala(page, 'int', int); await escala(page, 'conc', conc);
  await page.click(`.stx-sn button[data-v="${sens}"]`);
}
const guardar = page => page.click('.stx-guardar');
const fila = (page, id) => page.locator(`.stx-hs[data-id="${id}"]`);
const abrirFila = async (page, id) => { await fila(page, id).locator('.stx-hs-b').click(); await expect(fila(page, id)).toHaveClass(/open/); };

test('cinco pestañas; alta de cada tipo, con id recién al guardar', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await expect(cmPage.locator('#rutinas-wrap .pe-tab')).toHaveText(['Plan', 'Sesiones', 'Progreso', 'Ejercicios', 'Historial']);
  await expect(cmPage.locator('.stx-hist')).toContainText('Todavía no hay sesiones');
  for (const t of ['boxeo', 'bjj', 'sprints', 'pesas', 'otro']) {
    await cmPage.click('.stx-fases button[data-f="antes"]');
    await tipo(cmPage, t);
    if (t === 'otro') await cmPage.fill('.stx-nom', 'Natación');
    await cmPage.fill('.stx-prop', 'Meta de ' + t);
    await cmPage.click('.stx-ya');
    await resultado(cmPage);
    await cmPage.fill('.stx-apx', 'Aprendí ' + t);
    await guardar(cmPage);
    await expect(cmPage.locator('.stx-hs-t b').first()).toBeVisible();
  }
  const l = await L(cmPage);
  expect(l.map(s => s.t)).toEqual(['boxeo', 'bjj', 'sprints', 'pesas', 'otro']);
  expect(new Set(l.map(s => s.id)).size).toBe(5);
  expect(l[0]).toMatchObject({ f: HOY, min: 60, prop: 'Meta de boxeo', c: 'si', cal: 4, int: 8, conc: 5, sens: 4 });
  expect(l[0].apr).toMatchObject([{ x: 'Aprendí boxeo', fijo: false }]);
  expect(l[4].nom).toBe('Natación');
  expect(l[3].uid).toBeUndefined();
  expect(l[4].uid).toBeUndefined();   // nombre libre: no hay actividad del plan que reflejar
  expect((await hechas(cmPage)).map(e => e.clave).sort()).toEqual(['boxeo', 'jiujitsu', 'sprint']);
  await expect(cmPage.locator('.stx-histn')).toHaveText('5 sesiones');
  await expect(cmPage.locator('.stx-fb[data-f="bjj"] em')).toHaveText('1');
  await cmPage.click('.stx-fb[data-f="bjj"]');
  await expect(cmPage.locator('.stx-hs')).toHaveCount(1);
  await expect(cmPage.locator('.stx-evo-box')).toContainText('Con dos sesiones');
  expect(consoleErrors).toEqual([]);
});

test('si faltan datos avisa y no guarda', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cmPage.click('.stx-ya');
  await guardar(cmPage);
  await expect(cmPage.locator('.stx-falta')).toHaveText('Falta marcar: si se cumplió, qué tan bien salió, intensidad, concentración, cómo te sentiste.');
  await cmPage.click('.stx-cm button[data-c="no"]');
  await escala(cmPage, 'int', 3);
  await expect(cmPage.locator('.stx-o[data-k="int"]')).toHaveText('3 · suave');
  await guardar(cmPage);
  await expect(cmPage.locator('.stx-falta')).toHaveText('Falta marcar: qué tan bien salió, concentración, cómo te sentiste.');
  expect(await L(cmPage)).toEqual([]);
  expect(await hechas(cmPage)).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('fecha de ayer: se guarda en ese día', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cmPage.click('.stx-dia[data-d="ayer"]');
  await expect(cmPage.locator('.stx-hoytxt')).toHaveText('ayer, lun 21/12');
  await cmPage.click('.stx-ya');
  await resultado(cmPage);
  await guardar(cmPage);
  expect((await L(cmPage))[0].f).toBe(AYER);
  expect((await hechas(cmPage))[0]).toMatchObject({ fecha: AYER, clave: 'jiujitsu' });
  await expect(cmPage.locator('.stx-hoytxt')).toHaveText('hoy, mar 22/12');
  expect(consoleErrors).toEqual([]);
});

test('en curso sobrevive a recargar y no va a S', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await tipo(cmPage, 'boxeo');
  await cmPage.fill('.stx-prop', 'Guardia alta');
  await cmPage.click('.stx-emp');
  await expect(cmPage.locator('.stx-curso')).toBeVisible();
  await expect(cmPage.locator('.stx-cursot')).toHaveText(/00:0[1-9]/);
  expect(await L(cmPage)).toEqual([]);
  await cmPage.reload();
  await completeLoginOverlay(cmPage).catch(() => {});
  await waitForBoot(cmPage);
  await preparar(cmPage);
  await expect(cmPage.locator('.stx-curso')).toBeVisible();
  await expect(cmPage.locator('.stx-cursot')).toHaveText(/00:(0[1-9]|[1-5]\d)/);
  await expect(cmPage.locator('.stx-tp[data-t="boxeo"]')).toHaveClass(/on/);
  await expect(cmPage.locator('.stx-prop')).toHaveValue('Guardia alta');
  // otra pestaña: el reloj no queda andando
  await irTab(cmPage, 'Plan');
  await irTab(cmPage, 'Sesiones');
  await cmPage.click('.stx-fin');
  await expect(cmPage.locator('.stx-rec')).toContainText('«Guardia alta»');
  await resultado(cmPage);
  await guardar(cmPage);
  expect((await L(cmPage))[0]).toMatchObject({ t: 'boxeo', prop: 'Guardia alta', f: HOY });
  expect(await cmPage.evaluate(() => localStorage.getItem('cm_sesion_borrador'))).toBeNull();
  expect(consoleErrors).toEqual([]);
});

test('actividad planificada queda hecha y Progreso y Semana la cuentan una vez', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, { planEntreno: planCon('boxeo') });
  await tipo(cmPage, 'boxeo');
  await cmPage.fill('.stx-prop', 'Entrar y salir');
  await cmPage.click('.stx-ya');
  await resultado(cmPage);
  await guardar(cmPage);
  const h = await hechas(cmPage), s = (await L(cmPage))[0];
  expect(h).toEqual([{ fecha: HOY, clave: 'boxeo', franja: 'tarde', duracionMin: 60, intensidad: 8, concentracion: 10, proposito: 'Entrar y salir', sesion: s.id }]);
  expect(await hechasRaw(cmPage)).toEqual({});   // la sesión no escribe marcas
  await irTab(cmPage, 'Progreso');
  await expect(cmPage.locator('#prg-actividades .prg-rec', { hasText: 'Boxeo' })).toContainText('1 vez');
  await expect(cmPage.locator('#t7b-k [data-hechos="1"]')).toBeVisible();
  await expect(cmPage.locator('#t7b-k')).toContainText('0 fuera del plan');
  await irTab(cmPage, 'Plan');
  await expect(cmPage.locator(`.pe-day[data-f="${HOY}"] .pe-act`)).toContainText('Hecha');
  expect(consoleErrors).toEqual([]);
});

test('ya estaba hecha en el plan: la sesión la completa sin duplicar ni tocarla y al borrarla la marca queda', async ({ cmPage, consoleErrors }) => {
  const uid = 'ah' + HOY + 'jiujitsutarde';
  await preparar(cmPage, { planEntreno: planCon('jiujitsu'), actividadesHechas: { [uid]: { fecha: HOY, clave: 'jiujitsu', franja: 'tarde', proposito: 'Del plan' } } });
  await expect(cmPage.locator('.stx-prop')).toHaveValue('Del plan');
  await cmPage.click('.stx-ya');
  await resultado(cmPage);
  await guardar(cmPage);
  expect(await hechas(cmPage)).toEqual([{ fecha: HOY, clave: 'jiujitsu', franja: 'tarde', duracionMin: 90, intensidad: 8, concentracion: 10, proposito: 'Del plan', sesion: (await L(cmPage))[0].id }]);
  const s = (await L(cmPage))[0];
  expect(await hechasRaw(cmPage)).toEqual({ [uid]: { fecha: HOY, clave: 'jiujitsu', franja: 'tarde', proposito: 'Del plan' } });
  await abrirFila(cmPage, s.id);
  cmPage.once('dialog', d => d.accept());
  await fila(cmPage, s.id).locator('.stx-borrar').click();
  expect(await L(cmPage)).toEqual([]);
  expect(await hechas(cmPage)).toHaveLength(1);
  expect(consoleErrors).toEqual([]);
});

test('sin plan se registra como actividad hecha fuera del plan; dos el mismo día son dos; desmarcar en el plan no las toca', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  for (let i = 0; i < 2; i++) {
    await tipo(cmPage, 'otro');
    await cmPage.click('.stx-ot:has-text("Fútbol")');
    await cmPage.click('.stx-ya');
    await resultado(cmPage);
    await guardar(cmPage);
    await cmPage.click('.stx-fases button[data-f="antes"]');
  }
  expect((await hechas(cmPage)).map(e => [e.clave, e.franja])).toEqual([['futbol', 'manana'], ['futbol', 'tarde']]);
  const s = (await L(cmPage))[0];
  await cmPage.evaluate(u => PlanUI.desmarcar(u), 'ah' + HOY + 'futbolmanana');
  await irTab(cmPage, 'Plan'); await irTab(cmPage, 'Sesiones');
  expect(await L(cmPage)).toHaveLength(2);
  // editarla tampoco la duplica
  await abrirFila(cmPage, s.id);
  await fila(cmPage, s.id).locator('.stx-editar').click();
  await escala(cmPage, 'int', 5);
  await guardar(cmPage);
  expect(await hechas(cmPage)).toHaveLength(2);
  expect(await hechasRaw(cmPage)).toEqual({});
  expect(consoleErrors).toEqual([]);
});

test('pesas: se ofrece la rutina del día, trae propósito, cumplido y duración, y abre Historial', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, { routines: [RUTINA], routineLog: LOG, entrenoPropositos: { [HOY + '|r_push']: 'Del plan de hoy' } });
  await tipo(cmPage, 'pesas');
  await expect(cmPage.locator('.stx-prop')).toHaveValue('Del plan de hoy');
  await cmPage.click('.stx-pa .stx-rl');
  await expect(cmPage.locator('.stx-prop')).toHaveValue('Subir el press');
  await expect(cmPage.locator('.stx-durn')).toHaveText('70');
  await cmPage.click('.stx-ya');
  await expect(cmPage.locator('.stx-cm button[data-c="medias"]')).toHaveClass(/on/);
  await resultado(cmPage, { c: 'medias' });
  await guardar(cmPage);
  const s = (await L(cmPage))[0];
  expect(s).toMatchObject({ t: 'pesas', rl: 'ses-1', prop: 'Subir el press', c: 'medias', min: 70 });
  expect(await hechas(cmPage)).toEqual([]);   // ya cuenta por la rutina
  // una sesión ya asociada no se vuelve a ofrecer
  await cmPage.click('.stx-fases button[data-f="antes"]');
  await tipo(cmPage, 'pesas');
  await expect(cmPage.locator('.stx-rl')).toHaveCount(0);
  await abrirFila(cmPage, s.id);
  await fila(cmPage, s.id).locator('.stx-hs-rut').click();
  await expect(cmPage.locator('#eh-detalle')).toContainText('Push');
  expect(consoleErrors).toEqual([]);
});

test('editar y borrar: lo hecho sigue a la sesión', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await tipo(cmPage, 'boxeo');
  await cmPage.click('.stx-ya');
  await resultado(cmPage);
  await cmPage.fill('.stx-apx', 'Uno');
  await guardar(cmPage);
  const id = (await L(cmPage))[0].id;
  await abrirFila(cmPage, id);
  await fila(cmPage, id).locator('.stx-editar').click();
  await expect(cmPage.locator('.stx-tit')).toHaveText('Editar sesión');
  await cmPage.click('.stx-dia[data-d="ayer"]');
  await tipo(cmPage, 'sprints');
  await cmPage.fill('.stx-prop', 'Cambiado');
  await escala(cmPage, 'conc', 2);
  await guardar(cmPage);
  let l = await L(cmPage);
  expect(l).toHaveLength(1);
  expect(l[0]).toMatchObject({ id, f: AYER, t: 'sprints', prop: 'Cambiado', conc: 2, min: 60 });
  expect(l[0].apr).toMatchObject([{ x: 'Uno' }]);
  expect(await hechas(cmPage)).toMatchObject([{ fecha: AYER, clave: 'sprint', concentracion: 4, proposito: 'Cambiado' }]);
  await expect(cmPage.locator('.stx-tit')).toHaveText('Nueva sesión');
  // cancelar la edición no cambia nada
  await fila(cmPage, id).locator('.stx-editar').click();
  await cmPage.fill('.stx-prop', 'No va');
  await cmPage.click('.stx-cancelar');
  expect((await L(cmPage))[0].prop).toBe('Cambiado');
  cmPage.once('dialog', d => d.dismiss());
  await fila(cmPage, id).locator('.stx-borrar').click();
  expect(await L(cmPage)).toHaveLength(1);
  cmPage.once('dialog', d => d.accept());
  await fila(cmPage, id).locator('.stx-borrar').click();
  expect(await L(cmPage)).toEqual([]);
  expect(await hechas(cmPage)).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('números honestos: sin datos no hay porcentaje ni comparación', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  const k = n => cmPage.locator(`.stx-tile[data-k="${n}"]`);
  await expect(k('prop').locator('.stx-ring b')).toHaveText('—');
  await expect(k('cal').locator('.stx-knum')).toHaveText('—');
  await expect(k('cal').locator('.stx-delta')).toHaveText('sin datos para comparar');
  await expect(k('horas').locator('.stx-knum')).toHaveText('—');
  await cmPage.evaluate(l => { S.sesionesEntreno = l; renderRutinas(); }, [ses('a', { f: AYER, cal: 3 }), ses('b', { cal: 5, c: 'no' })]);
  await expect(k('prop').locator('.stx-ring b')).toHaveText('50%');
  await expect(k('cal').locator('.stx-knum')).toHaveText('4,0/5');
  await expect(k('cal').locator('.stx-delta')).toHaveText('sin datos para comparar');
  await expect(k('horas').locator('.stx-knum')).toHaveText('3,0h');
  await expect(k('ses').locator('.stx-knum')).toHaveText('2');
  await expect(cmPage.locator('.stx-lg[data-k="cal"] small').first()).toHaveText('últimas 2');
  await cmPage.evaluate(l => { S.sesionesEntreno.push(l); renderRutinas(); }, ses('c', { f: '2026-12-01', cal: 2 }));
  await expect(k('cal').locator('.stx-delta')).toContainText('+2,0 vs. las 2 semanas previas');
  await cmPage.click('.stx-lg[data-k="int"]');
  await expect(cmPage.locator('.stx-evo')).toHaveAttribute('data-foco', 'int');
  await cmPage.locator('.stx-evo-svg .hit').first().dispatchEvent('pointerdown');
  await expect(cmPage.locator('.stx-tt')).toContainText('mar 1/12');
  expect(consoleErrors).toEqual([]);
});

test('dos equipos: altas en los dos quedan, las ediciones se combinan y lo editado gana a lo borrado', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(([a, b, c]) => {
    const k = o => JSON.parse(JSON.stringify(o)), con = l => { const s = k(S); s.sesionesEntreno = k(l); return s; };
    const m = (base, mio, nube) => _mergeStates(con(base), con(mio), con(nube)).sesionesEntreno;
    return {
      altas: m([a], [a, b], [a, c]),
      edit: m([a], [Object.assign(k(a), { prop: 'mío', apr: [{ id: 'x', x: 'mío', fijo: false }] })], [Object.assign(k(a), { cal: 1, apr: [{ id: 'y', x: 'nube', fijo: true }] })]),
      borroYo: m([a, b], [b], [Object.assign(k(a), { prop: 'editada' }), b]),
      borroNube: m([a, b], [Object.assign(k(a), { prop: 'editada' }), b], [b]),
      borrado: m([a, b], [b], [a, b]),
      sinAncestro: _rescueLocal(con([a, b]), con([a, c])).sesionesEntreno,
    };
  }, [ses('a'), ses('b'), ses('c')]);
  expect(r.altas.map(s => s.id).sort()).toEqual(['a', 'b', 'c']);
  expect(r.edit).toHaveLength(1);
  expect(r.edit[0]).toMatchObject({ prop: 'mío', cal: 1 });
  expect(r.edit[0].apr.map(a => a.id).sort()).toEqual(['x', 'y']);
  expect(r.borroYo.map(s => s.prop).sort()).toEqual(['Propósito b', 'editada']);
  expect(r.borroNube.map(s => s.prop).sort()).toEqual(['Propósito b', 'editada']);
  expect(r.borrado.map(s => s.id)).toEqual(['b']);
  expect(r.sinAncestro.map(s => s.id).sort()).toEqual(['a', 'b', 'c']);
  expect(consoleErrors).toEqual([]);
});

test('lo del otro equipo no pisa lo escrito ni lo que se está editando', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, { sesionesEntreno: [ses('a')] });
  await cmPage.fill('.stx-prop', 'A medio escribir');
  await cmPage.evaluate(l => { S.sesionesEntreno.push(l); renderSaludTab(); }, ses('b'));
  await expect(cmPage.locator('.stx-prop')).toHaveValue('A medio escribir');
  await expect(cmPage.locator('.stx-hs')).toHaveCount(2);
  await abrirFila(cmPage, 'a');
  await fila(cmPage, 'a').locator('.stx-editar').click();
  await cmPage.fill('.stx-prop', 'Lo cambié acá');
  await cmPage.evaluate(() => { const a = S.sesionesEntreno.find(s => s.id === 'a'); a.cal = 1; a.apr = [{ id: 'z', x: 'desde el otro', fijo: false }]; renderSaludTab(); });
  await expect(cmPage.locator('.stx-prop')).toHaveValue('Lo cambié acá');
  await guardar(cmPage);
  const a = (await L(cmPage)).find(s => s.id === 'a');
  expect(a).toMatchObject({ prop: 'Lo cambié acá', cal: 1 });
  expect(a.apr).toEqual([{ id: 'z', x: 'desde el otro', fijo: false }]);
  // se borró en el otro equipo mientras se editaba: avisa y no la revive sola
  await fila(cmPage, 'a').locator('.stx-editar').click();
  await cmPage.evaluate(() => { S.sesionesEntreno = S.sesionesEntreno.filter(s => s.id !== 'a'); });
  await guardar(cmPage);
  await expect(cmPage.locator('#toast')).toContainText('se borró en el otro equipo');
  expect(await L(cmPage)).toHaveLength(1);
  expect(consoleErrors).toEqual([]);
});

test('HTML en los textos no se inyecta; fijar para releer guarda', async ({ cmPage, consoleErrors }) => {
  const malo = '<img src=x onerror="window.__pwn=1">';
  await preparar(cmPage, { sesionesEntreno: [ses('a', { t: 'otro', nom: malo, prop: malo, apr: [{ id: 'x1', x: malo, fijo: false }] })] });
  await abrirFila(cmPage, 'a');
  await expect(cmPage.locator('.stx-hs-p')).toHaveText(malo);
  await expect(cmPage.locator('.stx-rel-q')).toHaveText(malo);
  await cmPage.locator('.stx-evo-box').waitFor();
  await tipo(cmPage, 'otro');
  await expect(cmPage.locator('.stx-sg span')).toHaveText(malo);
  await cmPage.check('.stx-ap-list .stx-cas input');
  expect((await L(cmPage))[0].apr[0].fijo).toBe(true);
  await expect(cmPage.locator('.stx-rel .stx-lbl')).toHaveText('fijados · 1 de 1');
  await expect(cmPage.locator('#stx-root img')).toHaveCount(0);
  expect(await cmPage.evaluate(() => window.__pwn)).toBeUndefined();
  expect(consoleErrors).toEqual([]);
});

test('abrir, filtrar y tocar el formulario no escribe nada en S', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, { routines: [RUTINA], routineLog: LOG });
  await cmPage.evaluate(() => { delete S.sesionesEntreno; renderRutinas(); });
  const antes = await cmPage.evaluate(() => JSON.stringify(S));
  await tipo(cmPage, 'pesas');
  await cmPage.click('.stx-pa .stx-rl');
  await cmPage.click('.stx-dia[data-d="ayer"]');
  await cmPage.click('.stx-ya');
  await resultado(cmPage);
  await cmPage.click('.stx-apmas');
  await irTab(cmPage, 'Plan'); await irTab(cmPage, 'Sesiones');
  expect(await cmPage.evaluate(() => JSON.stringify(S))).toBe(antes);
  await cmPage.evaluate(l => { S.sesionesEntreno = l; renderRutinas(); }, [ses('a', { apr: [{ id: 'x', x: 'uno', fijo: true }] }), ses('b', { f: AYER })]);
  const lleno = await cmPage.evaluate(() => JSON.stringify(S));
  await cmPage.click('.stx-fb[data-f="bjj"]');
  await abrirFila(cmPage, 'a');
  await fila(cmPage, 'a').locator('.stx-editar').click();
  await cmPage.click('.stx-cancelar');
  expect(await cmPage.evaluate(() => JSON.stringify(S))).toBe(lleno);
  expect(consoleErrors).toEqual([]);
});

test('390 px: entran las cinco pestañas, sin desborde, casillas a la derecha y sin movimiento si se pide', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  const largo = 'Salir de la montada sin dar la espalda y sin regalar el brazo en el intento';
  await preparar(cmPage, { routines: [RUTINA], routineLog: LOG, sesionesEntreno: [ses('a', { t: 'otro', nom: 'Entrenamiento funcional', prop: largo, apr: [{ id: 'x', x: largo, fijo: true }] }), ses('b', { f: AYER }), ses('c', { t: 'pesas', rl: 'ses-1' })] });
  const sobra = () => cmPage.evaluate(() => {
    const w = document.getElementById('stx-root'), ov = document.querySelector('#ov-gym .cm-ov-body');
    const fuera = [...w.querySelectorAll('.stx-card, .stx-tile, .stx-tp, .stx-sn button, .stx-cm button, .stx-esc button, .stx-hs-b, .stx-hs-b .stx-dot, .stx-fecha, .stx-mini')].filter(e => e.offsetParent && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map(e => e.className.baseVal ?? e.className);
    return { ov: ov.scrollWidth - ov.clientWidth, fuera };
  });
  await abrirFila(cmPage, 'c');
  expect(await sobra()).toEqual({ ov: 0, fuera: [] });
  const tabs = await cmPage.locator('#rutinas-wrap .pe-tab').evaluateAll(l => l.map(b => ({ x: b.getBoundingClientRect().right, corta: b.scrollWidth > b.clientWidth, y: b.getBoundingClientRect().top })));
  expect(tabs).toHaveLength(5);
  expect(tabs.every(t => t.x <= 390 && !t.corta && t.y === tabs[0].y)).toBe(true);
  await cmPage.click('.stx-ya');
  expect(await sobra()).toEqual({ ov: 0, fuera: [] });
  const cas = cmPage.locator('.stx-ap-row .stx-cas input');
  const [bc, bi] = await Promise.all([cas.boundingBox(), cmPage.locator('.stx-apx').boundingBox()]);
  expect(bc.width).toBeLessThanOrEqual(18);
  expect(bc.x).toBeGreaterThan(bi.x + bi.width);
  await cmPage.emulateMedia({ reducedMotion: 'reduce' });
  expect(await cmPage.locator('.stx-dial .rot').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expect(await cmPage.locator('.stx-rel-bar i').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expect(consoleErrors).toEqual([]);
});

// ── Lo hecho se calcula al leer: la sesión no escribe en S.actividadesHechas (no hay dos copias que combinar) ──
const ayudas = page => page.evaluate(() => {
  window.confirm = () => true;
  const q = s => document.querySelector('#stx-root ' + s), ck = s => q(s).click();
  const copia = o => JSON.parse(JSON.stringify(o));
  window.H = {
    nueva(t, prop, int) {
      ck('.stx-fases button[data-f="antes"]'); ck('.stx-tp[data-t="' + t + '"]');
      const i = q('.stx-prop'); i.value = prop; i.dispatchEvent(new Event('input', { bubbles: true }));
      ck('.stx-ya'); ck('.stx-cm button[data-c="si"]');
      ['cal', 'conc'].forEach(k => ck('.stx-esc[data-k="' + k + '"] button[data-v="4"]'));
      ck('.stx-esc[data-k="int"] button[data-v="' + int + '"]'); ck('.stx-sn button[data-v="3"]'); ck('.stx-guardar');
      return S.sesionesEntreno[S.sesionesEntreno.length - 1].id;
    },
    editar(id, { t, int }) { q('.stx-hs[data-id="' + id + '"] .stx-editar').click(); if (t) ck('.stx-tp[data-t="' + t + '"]'); if (int) ck('.stx-esc[data-k="int"] button[data-v="' + int + '"]'); ck('.stx-guardar'); },
    borrar(id) { q('.stx-hs[data-id="' + id + '"] .stx-borrar').click(); },
    foto: () => copia(S),
    pone(st) { S.sesionesEntreno = copia(st.sesionesEntreno || []); S.actividadesHechas = copia(st.actividadesHechas || {}); renderRutinas(); },
    // en los dos sentidos y combinando otra vez: todas tienen que dar lo mismo
    juntar(base, a, b) { const ab = _mergeStates(base, a, b); return [ab, _mergeStates(base, b, a), _mergeStates(base, ab, b), _mergeStates(b, ab, ab), _mergeStates(base, a, ab)]; },
  };
});
// cuántas actividades cuenta Progreso (lector real de la app)
async function cuenta(page) {
  await page.evaluate(() => setEntTab('progreso'));
  await expect(page.locator('#prg-actividades')).toBeAttached();
  const n = await page.locator('#prg-actividades .prg-rec').evaluateAll(l => l.reduce((a, e) => a + +((e.textContent.match(/(\d+)\s*ve(z|ces)/) || [0, 0])[1]), 0));
  await page.evaluate(() => setEntTab('sesiones'));
  return n;
}
const poner = (page, st) => page.evaluate(st => H.pone(st), st);
async function armar(page, datos) { await preparar(page, datos); await ayudas(page); }

test('borrar una sesión no saca una marca puesta a mano', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { planEntreno: planCon('boxeo') });
  const id = await cmPage.evaluate(() => H.nueva('boxeo', 'x', 8));
  await cmPage.evaluate(([u, f]) => { PlanUI.desmarcar(u); PlanUI.marcar(f, 'u0'); setEntTab('sesiones'); }, ['ah' + HOY + 'boxeotarde', HOY]);
  await cmPage.evaluate(id => H.borrar(id), id);
  expect(await L(cmPage)).toEqual([]);
  expect(await cuenta(cmPage)).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('dos equipos: editada en uno y borrada en el otro, queda y se cuenta una vez', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  const r = await cmPage.evaluate(() => {
    const id = H.nueva('bjj', 'A', 6), base = H.foto();
    H.editar(id, { int: 8 }); const a = H.foto();
    H.pone(base); H.borrar(id); const b = H.foto();
    return H.juntar(base, a, b);
  });
  for (const st of r) {
    expect(st.sesionesEntreno).toHaveLength(1);
    await poner(cmPage, st);
    expect(await cuenta(cmPage)).toBe(1);
  }
  expect(consoleErrors).toEqual([]);
});

test('dos equipos: tipo cambiado distinto en cada uno, se cuenta una sola vez', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  const r = await cmPage.evaluate(() => {
    const id = H.nueva('bjj', 'A', 6), base = H.foto();
    H.editar(id, { t: 'boxeo' }); const a = H.foto();
    H.pone(base); H.editar(id, { t: 'sprints' }); const b = H.foto();
    return H.juntar(base, a, b);
  });
  for (const st of r) {
    expect(st.sesionesEntreno).toHaveLength(1);
    await poner(cmPage, st);
    expect(await cuenta(cmPage)).toBe(1);
  }
  expect(consoleErrors).toEqual([]);
});

test('dos equipos: mismo tipo y día cargado en los dos, son dos y no se mezclan', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  const r = await cmPage.evaluate(() => {
    const base = H.foto();
    H.nueva('bjj', 'De A', 6); const a = H.foto();
    H.pone(base); H.nueva('bjj', 'De B', 8); const b = H.foto();
    return H.juntar(base, a, b);
  });
  for (const st of r) {
    expect(st.sesionesEntreno).toHaveLength(2);
    await poner(cmPage, st);
    expect(await cuenta(cmPage)).toBe(2);
    const v = await cmPage.evaluate(() => Object.values(PlanEntreno.actividadesCon(S.actividadesHechas, S.sesionesEntreno, S.planEntreno)).map(e => e.proposito + ' ' + e.intensidad).sort());
    expect(v).toEqual(['De A 6', 'De B 8']);
  }
  expect(consoleErrors).toEqual([]);
});

test('vista de lo hecho: el mayor entre marcas y sesiones, sin tope, mismo resultado en cualquier orden y sin mutar', async ({ cmPage }) => {
  const r = await cmPage.evaluate(([f, plan, l]) => {
    const marca = fr => ({ ['ah' + f + 'jiujitsu' + fr]: { fecha: f, clave: 'jiujitsu', franja: fr, proposito: 'mano ' + fr } });
    const ver = (reg, ses) => Object.entries(PlanEntreno.actividadesCon(reg, ses, plan)).sort(([x], [y]) => (x < y ? -1 : 1));
    const reg = { ...marca('manana'), ...marca('tarde'), borrada: null }, antes = JSON.stringify([reg, l, plan]);
    return {
      cuatro: ver({}, l).length, unaMarca: ver(marca('manana'), l.slice(0, 2)).length,
      unaSes: ver(reg, l.slice(0, 1)).map(([, e]) => [e.franja, e.sesion || null, e.proposito]),
      orden: JSON.stringify(ver(reg, l)) === JSON.stringify(ver(reg, [...l].reverse())),
      pura: antes === JSON.stringify([reg, l, plan]),
      sinClave: ver({}, [{ ...l[0], t: 'pesas' }, { ...l[1], t: 'otro', nom: 'Natación' }]).length,
    };
  }, [HOY, planCon('jiujitsu'), ['d', 'b', 'a', 'c'].map(i => ses(i, { prop: i === 'a' ? '' : 'P' + i }))]);
  expect(r).toEqual({ cuatro: 4, unaMarca: 2, unaSes: [['manana', null, 'mano manana'], ['tarde', 'd', 'Pd']], orden: true, pura: true, sinClave: 0 });
});

test('en el Plan lo hecho por una sesión se ve tildado y no se destilda ahí; la marca a mano sí', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { planEntreno: planCon('boxeo', 'futbol') });
  await cmPage.evaluate(() => H.nueva('boxeo', 'x', 8));
  await irTab(cmPage, 'Plan');
  const dia = cmPage.locator('.pe-day[data-f="' + HOY + '"]'), box = dia.locator('.pe-act', { hasText: 'Boxeo' }), fut = dia.locator('.pe-act', { hasText: 'Fútbol' });
  await expect(box).toContainText('Hecha');
  await box.locator('.pe-ck-on').click();
  await expect(cmPage.getByText('Viene de una sesión: editala o borrala en Sesiones').first()).toBeVisible();
  await box.locator('.pe-lnk').click();
  await expect(box.locator('.pe-det')).toHaveCount(0);
  await expect(box).toContainText('Hecha');
  expect(await hechasRaw(cmPage)).toEqual({});
  await fut.locator('.pe-ck').click();
  await expect(fut).toContainText('Hecha');
  await fut.locator('.pe-ck-on').click();
  await expect(fut).not.toContainText('Hecha');
  expect(consoleErrors).toEqual([]);
});

test('tildada a la mañana y pasada a la tarde en el plan: la sesión se ve en el Plan y se cuenta una vez', async ({ cmPage, consoleErrors }) => {
  const marca = { ['ah' + HOY + 'boxeomanana']: { fecha: HOY, clave: 'boxeo', franja: 'manana' } };
  await armar(cmPage, { planEntreno: planCon('boxeo'), actividadesHechas: marca });
  const id = await cmPage.evaluate(() => H.nueva('boxeo', 'x', 8));
  await irTab(cmPage, 'Plan');
  const box = cmPage.locator('.pe-day[data-f="' + HOY + '"] .pe-act', { hasText: 'Boxeo' }).first();
  await expect(box).toContainText('Hecha');
  await box.locator('.pe-ck-on').click();   // no suma otra marca
  expect(await hechasRaw(cmPage)).toEqual(marca);
  expect(await cuenta(cmPage)).toBe(1);
  await cmPage.evaluate(id => H.borrar(id), id);
  expect(await hechasRaw(cmPage)).toEqual(marca);
  expect(await cuenta(cmPage)).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test('dibujar Plan, Sesiones y Progreso con sesiones no escribe en S', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage, { planEntreno: planCon('jiujitsu'), sesionesEntreno: [ses('a'), ses('b', { t: 'boxeo' })] });
  const foto = () => cmPage.evaluate(() => JSON.stringify([S.actividadesHechas, S.sesionesEntreno, S.planEntreno]));
  const antes = await foto();
  for (const t of ['plan', 'progreso', 'sesiones']) await cmPage.evaluate(t => { setEntTab(t); renderEntrenamientoResumen(); }, t);
  expect(await foto()).toBe(antes);
  expect(consoleErrors).toEqual([]);
});
test('el barrido de luz de la evolución queda recortado dentro del gráfico', async ({ cmPage }) => {
  await preparar(cmPage, { sesionesEntreno: [ses('a'), ses('b', { f: AYER })] });
  const r = await cmPage.locator('.stx-evo-svg .scan').evaluate(e => {
    const g = e.parentNode, m = (g.getAttribute('clip-path') || '').match(/#([\w-]+)/), c = m && document.getElementById(m[1]).querySelector('rect');
    return c && { x: +c.getAttribute('x'), w: +c.getAttribute('width'), svg: +e.ownerSVGElement.getAttribute('width') };
  });
  expect(r).toBeTruthy();
  expect(r.x).toBe(0);
  expect(r.w).toBe(r.svg);
});
