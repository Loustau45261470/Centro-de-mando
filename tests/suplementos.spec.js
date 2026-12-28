// Suplementos (Salud): biblioteca + registro por día (misma mecánica que Dieta), adherencia «Matriz LED» y registro en overlay.
// El pasado no se reescribe (antes/hasta), hoy no resta mientras está en curso y dibujar no escribe nada en S. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-22';   // martes
const sup = (id, mas) => Object.assign({ id, nombre: 'Suplemento ' + id, unidad: 'g', dosis: 5, momentos: ['desayuno'], dias: [0, 1, 2, 3, 4, 5, 6], alta: '2026-12-01' }, mas);
const marca = (ids, fechas, m = 'desayuno') => Object.fromEntries(fechas.map(f => [f, { [m]: Object.fromEntries(ids.map(id => [id, { ok: true, cant: null }])) }]));

async function preparar(page, items = [], registro = {}, hoy = HOY) {
  await page.click('.nav-btn[data-tab="salud"]');
  await expect(page.locator('#tab-salud')).toHaveClass(/active/);
  await page.evaluate(([items, registro, hoy]) => {
    window.__hoy = hoy; window.getActiveDate = () => window.__hoy;
    S.suplementos = { items, registro }; Suplementos.render();
  }, [items, registro, hoy]);
}
const abrirRegistro = async page => { await page.click('#sp-card .sp-abrir'); await expect(page.locator('#ov-supl')).toHaveClass(/show/); };
const fila = (page, id, m = 'desayuno') => page.locator(`#sp-body .sp-row[data-id="${id}"][data-m="${m}"]`);
const luces = (page, id) => page.locator(`#sp-card .sp-mx-row[data-id="${id}"] .sp-mx-c > i`).evaluateAll(l => l.map(i => i.dataset.e));
const pct = (page, id) => page.locator(`#sp-card .sp-mx-row[data-id="${id}"] .sp-mx-p b`);
const irA = (page, f) => page.evaluate(f => { window.__hoy = f; Suplementos.cambioDia(); }, f);
const S_ = page => page.evaluate(() => JSON.parse(JSON.stringify(S.suplementos)));

test('alta desde el modal: valida, crea id recién al guardar y aparece en la card y en el registro', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await expect(cmPage.locator('#sp-card .sp-kpin')).toHaveText('—');
  await expect(cmPage.locator('#sp-card')).toContainText('Todavía no cargaste suplementos');
  await abrirRegistro(cmPage);
  await cmPage.click('#sp-body button:has-text("+ Suplemento")');
  const guardar = cmPage.locator('#modal-suplemento button:has-text("Guardar")');
  await guardar.click();
  await cmPage.fill('#spNombre', 'Creatina <b>x</b>');
  await guardar.click();
  await expect(cmPage.locator('#modal-suplemento')).toHaveClass(/open/);
  expect((await S_(cmPage)).items).toHaveLength(0);
  await cmPage.click('#spUni .sp-chip[data-v="g"]');
  await cmPage.fill('#spDosis', '2,5');
  await cmPage.click('#spMom .sp-chip[data-v="cena"]');
  await cmPage.click('#spMom .sp-chip[data-v="desayuno"]');
  await guardar.click();
  await expect(cmPage.locator('#modal-suplemento')).not.toHaveClass(/open/);
  const it = (await S_(cmPage)).items[0];
  expect(it).toMatchObject({ nombre: 'Creatina <b>x</b>', unidad: 'g', dosis: 2.5, momentos: ['desayuno', 'cena'], dias: [0, 1, 2, 3, 4, 5, 6], alta: HOY });
  expect(it.id).toBeTruthy();
  await expect(cmPage.locator('#sp-body .sp-row')).toHaveCount(2);
  await expect(cmPage.locator('#sp-body .sp-row .sp-nm b').first()).toHaveText('Creatina <b>x</b>');
  await expect(pct(cmPage, it.id)).toHaveText('nuevo');
  expect(consoleErrors).toEqual([]);
});

test('tildar, escribir cantidad con coma sin perder el foco, y destildar deja el día vacío', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a'), sup('b')]);
  await abrirRegistro(cmPage);
  const f = fila(cmPage, 'a'), casilla = f.locator('.sp-ck'), campo = f.locator('.sp-cant');
  await casilla.check();
  expect((await S_(cmPage)).registro[HOY].desayuno.a).toEqual({ ok: true, cant: null });
  await expect(cmPage.locator('#sp-dia')).toHaveText('Hoy: 1 de 2 tomas');
  await casilla.uncheck();
  expect((await S_(cmPage)).registro).toEqual({});
  await campo.click();
  await campo.pressSequentially('2,5');
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue('2,5');
  await expect(casilla).toBeChecked();
  expect((await S_(cmPage)).registro[HOY].desayuno.a).toEqual({ ok: true, cant: 2.5 });
  await campo.fill(''); await casilla.uncheck();
  expect((await S_(cmPage)).registro).toEqual({});
  expect(consoleErrors).toEqual([]);
});

test('hoy en curso no resta; al completarlo suma', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a', { momentos: ['desayuno', 'cena'] })], marca(['a'], ['2026-12-21']));
  await cmPage.evaluate(() => { S.suplementos.registro['2026-12-21'].cena = { a: { ok: true, cant: null } }; Suplementos.render(); });
  await expect(pct(cmPage, 'a')).toHaveText('100%');
  await abrirRegistro(cmPage);
  await fila(cmPage, 'a').locator('.sp-ck').check();
  expect((await luces(cmPage, 'a'))[1]).toBe('h');
  await expect(pct(cmPage, 'a')).toHaveText('100%');
  await expect(cmPage.locator('#sp-card .sp-sub2')).toHaveText('1 de 1 días que tocaban');
  await fila(cmPage, 'a', 'cena').locator('.sp-ck').check();
  expect((await luces(cmPage, 'a')).slice(0, 3)).toEqual(['c', 'c', 'fu']);
  await expect(cmPage.locator('#sp-card .sp-sub2')).toHaveText('2 de 2 días que tocaban');
  expect(consoleErrors).toEqual([]);
});

test('archivar y restaurar no inventa faltas; el mismo día no deja rastro', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a')], marca(['a'], ['2026-12-21']));
  await cmPage.evaluate(() => { Suplementos.archivar('a', true); Suplementos.archivar('a', false); });
  expect((await S_(cmPage)).items[0]).toEqual(sup('a'));
  await cmPage.evaluate(() => Suplementos.archivar('a', true));
  expect((await S_(cmPage)).items[0]).toMatchObject({ archivado: true, hasta: '2026-12-21' });
  await abrirRegistro(cmPage);
  await expect(cmPage.locator('#sp-body .sp-row')).toHaveCount(0);
  await irA(cmPage, '2026-12-25');
  expect(await luces(cmPage, 'a')).toEqual(['c', 'x', 'x', 'x', 'x', 'fu', 'fu']);   // sigue apareciendo en la semana en que tuvo días
  await cmPage.evaluate(() => Suplementos.archivar('a', false));
  expect(await luces(cmPage, 'a')).toEqual(['c', 'x', 'x', 'x', 'h', 'fu', 'fu']);
  await expect(pct(cmPage, 'a')).toHaveText('100%');
  const it = (await S_(cmPage)).items[0];
  expect(it.archivado).toBeUndefined();
  expect(it.hasta).toBeUndefined();
  // con tomas marcadas, hoy todavía cuenta
  await cmPage.evaluate(() => { S.suplementos.registro['2026-12-25'] = { desayuno: { a: { ok: true, cant: null } } }; Suplementos.archivar('a', true); });
  expect((await S_(cmPage)).items[0].hasta).toBe('2026-12-25');
  expect(consoleErrors).toEqual([]);
});

test('cambiar momentos o días no reescribe el pasado', async ({ cmPage, consoleErrors }) => {
  const dias = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'];
  await preparar(cmPage, [sup('a')], marca(['a'], dias));
  await abrirRegistro(cmPage);
  await cmPage.click('.sp-bib-row[data-id="a"] button[title="Editar"]');
  await cmPage.click('#spMom .sp-chip[data-v="cena"]');
  await cmPage.click('#spDias .sp-chip[data-v="6"]');   // saca el domingo
  await cmPage.click('#modal-suplemento button:has-text("Guardar")');
  const it = (await S_(cmPage)).items[0];
  expect(it.antes).toEqual({ '2026-12-21': { momentos: ['desayuno'], dias: [0, 1, 2, 3, 4, 5, 6] } });
  await cmPage.evaluate(() => Suplementos.tab('pasada'));
  expect(await luces(cmPage, 'a')).toEqual(['c', 'c', 'c', 'c', 'c', 'c', 'c']);
  await expect(cmPage.locator('#sp-card .sp-kpin')).toHaveText('100');
  // una segunda edición el mismo día no pisa lo guardado
  await cmPage.click('.sp-bib-row[data-id="a"] button[title="Editar"]');
  await cmPage.click('#spMom .sp-chip[data-v="dormir"]');
  await cmPage.click('#modal-suplemento button:has-text("Guardar")');
  expect((await S_(cmPage)).items[0].antes).toEqual(it.antes);
  // el registro de un día pasado muestra los momentos de entonces
  await cmPage.click('#sp-body button[aria-label="Día anterior"]');
  await expect(cmPage.locator('#sp-body .sp-row')).toHaveCount(1);
  await expect(cmPage.locator('#sp-body .sp-step b')).toContainText('Ayer');
  expect(consoleErrors).toEqual([]);
});

test('semana y mes, con cruce de mes y de año', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a')], marca(['a'], ['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01']), '2027-01-03');
  await expect(cmPage.locator('#sp-card .sp-rango')).toHaveText('28 dic – 3 ene');
  expect(await luces(cmPage, 'a')).toEqual(['c', 'c', 'f', 'c', 'c', 'f', 'h']);
  await expect(cmPage.locator('#sp-card .sp-sub2')).toHaveText('4 de 6 días que tocaban');
  await cmPage.click('#sp-card .sp-tabs button[data-t="mes"]');
  await expect(cmPage.locator('#sp-card .sp-rango')).toHaveText('1 – 31 ene');
  await expect(cmPage.locator('#sp-card .sp-mx-row[data-id="a"] .sp-mx-c > i')).toHaveCount(31);
  await expect(cmPage.locator('#sp-card .sp-sub2')).toHaveText('1 de 2 días que tocaban');
  await cmPage.click('#sp-card .sp-tabs button[data-t="pasada"]');
  await expect(cmPage.locator('#sp-card .sp-rango')).toHaveText('21 – 27 dic');
  expect(consoleErrors).toEqual([]);
});

test('antes del alta y días no elegidos no cuentan; sin datos no dice 0 %', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a', { alta: HOY }), sup('b', { dias: [5] , alta: '2026-12-21' })]);
  expect(await luces(cmPage, 'a')).toEqual(['x', 'h', 'fu', 'fu', 'fu', 'fu', 'fu']);
  await expect(cmPage.locator('#sp-card .sp-kpin')).toHaveText('—');
  await expect(cmPage.locator('#sp-card')).not.toContainText('0%');
  await expect(cmPage.locator('#sp-card .sp-sub2')).toHaveText('Sin días para contar todavía');
  expect(consoleErrors).toEqual([]);
});

test('al cambiar el día la card y el registro pasan al día nuevo', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a')]);
  await abrirRegistro(cmPage);
  await fila(cmPage, 'a').locator('.sp-ck').check();
  // cambió el día y todavía no se repintó: lo que se toca va al día que se ve, y después se repinta igual
  await cmPage.evaluate(() => { window.__hoy = '2026-12-23'; });
  await fila(cmPage, 'a').locator('.sp-cant').fill('4');
  expect(Object.keys((await S_(cmPage)).registro)).toEqual([HOY]);
  await irA(cmPage, '2026-12-23');
  await expect(cmPage.locator('#sp-body .sp-step b')).toContainText('miércoles 23 dic');
  await expect(fila(cmPage, 'a').locator('.sp-ck')).not.toBeChecked();
  expect((await luces(cmPage, 'a')).slice(0, 3)).toEqual(['f', 'c', 'h']);
  expect(consoleErrors).toEqual([]);
});

test('dos equipos: cada uno tilda algo distinto y uno vacía el día', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a'), sup('b')]);
  const r = await cmPage.evaluate(hoy => {
    const c = o => JSON.parse(JSON.stringify(o)), con = (base, reg) => { const s = c(base); s.suplementos.registro = reg; return s; };
    const toma = (...ids) => ({ [hoy]: { desayuno: Object.fromEntries(ids.map(id => [id, { ok: true, cant: null }])) } });
    const vacio = c(S), conA = con(S, toma('a'));
    return [
      _mergeStates(vacio, conA, con(S, toma('b'))).suplementos.registro,
      _mergeStates(conA, con(S, {}), con(S, toma('a', 'b'))).suplementos.registro,
      _mergeStates(conA, con(S, toma('a', 'b')), con(S, {})).suplementos.registro,
    ];
  }, HOY);
  expect(Object.keys(r[0][HOY].desayuno).sort()).toEqual(['a', 'b']);
  expect(Object.keys(r[1][HOY].desayuno)).toEqual(['b']);
  expect(Object.keys(r[2][HOY].desayuno)).toEqual(['b']);
  expect(consoleErrors).toEqual([]);
});

test('con la ventana abierta, lo del otro equipo no se pisa', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a'), sup('b')]);
  await cmPage.evaluate(() => { Suplementos.abrir('a'); S.suplementos.items[0].dosis = 9; });
  await cmPage.fill('#spNombre', 'Renombrado');
  await cmPage.click('#modal-suplemento button:has-text("Guardar")');
  expect((await S_(cmPage)).items[0]).toMatchObject({ nombre: 'Renombrado', dosis: 9 });
  await cmPage.evaluate(() => { Suplementos.abrir('b'); S.suplementos.items.splice(1, 1); });
  await cmPage.click('#modal-suplemento button:has-text("Guardar")');
  await expect(cmPage.locator('#toast')).toContainText('se borró en el otro equipo');
  expect((await S_(cmPage)).items).toHaveLength(1);
  expect(consoleErrors).toEqual([]);
});

test('borrar solo si nunca se usó', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a'), sup('b')], marca(['a'], ['2026-12-21']));
  await abrirRegistro(cmPage);
  await expect(cmPage.locator('.sp-bib-row[data-id="a"] button[title="Borrar"]')).toHaveCount(0);
  cmPage.once('dialog', d => d.accept());
  await cmPage.click('.sp-bib-row[data-id="b"] button[title="Borrar"]');
  await expect(cmPage.locator('.sp-bib-row')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('abrir y dibujar no escribe nada en S', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage);
  await cmPage.evaluate(() => { delete S.suplementos; Suplementos.render(); });
  await abrirRegistro(cmPage);
  await cmPage.click('#sp-body button:has-text("+ Suplemento")');
  await cmPage.click('#modal-suplemento button:has-text("Cancelar")');
  expect(await cmPage.evaluate(() => 'suplementos' in S)).toBe(false);
  const antes = await cmPage.evaluate(([items, reg]) => { S.suplementos = { items, registro: reg }; return JSON.stringify(S); }, [[sup('a', { archivado: true, hasta: '2026-12-10' }), sup('b')], marca(['b'], ['2026-12-21'])]);
  const despues = await cmPage.evaluate(() => { Suplementos.alAbrir(); Suplementos.tab('mes'); Suplementos.mover(-1); Suplementos.abrir('b'); closeModal('modal-suplemento'); return JSON.stringify(S); });
  expect(despues).toBe(antes);
  expect(consoleErrors).toEqual([]);
});

test('390 px: sin desborde, casillas chicas a la derecha y sin movimiento si se pide', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await preparar(cmPage, [sup('a', { nombre: 'Magnesio bisglicinato de nombre bien largo', momentos: ['desayuno', 'cena'] }), sup('b', { unidad: 'comp', dosis: 2000 })], marca(['a'], ['2026-12-21']));
  const sobra = sel => cmPage.locator(sel).evaluate(el => Math.max(el.scrollWidth - el.clientWidth, el.getBoundingClientRect().right - innerWidth));
  for (const t of ['esta', 'mes']) {
    await cmPage.click(`#sp-card .sp-tabs button[data-t="${t}"]`);
    expect(await sobra('#sp-card')).toBeLessThanOrEqual(1);
  }
  await abrirRegistro(cmPage);
  expect(await sobra('#sp-reg-card')).toBeLessThanOrEqual(1);
  const f = fila(cmPage, 'a');
  const [bf, bc, bq] = await Promise.all([f.boundingBox(), f.locator('.sp-ck').boundingBox(), f.locator('.sp-qty').boundingBox()]);
  expect(bc.width).toBeLessThanOrEqual(18);
  expect(bc.x).toBeGreaterThan(bq.x + bq.width - 1);
  expect(bc.x + bc.width).toBeGreaterThanOrEqual(bf.x + bf.width - 20);
  await cmPage.click('#sp-body button:has-text("+ Suplemento")');
  expect(await sobra('#modal-suplemento .modal')).toBeLessThanOrEqual(1);
  await cmPage.click('#modal-suplemento button:has-text("Cancelar")');
  await cmPage.emulateMedia({ reducedMotion: 'reduce' });
  expect(await cmPage.locator('#sp-body .sp-ps-tick').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expect(consoleErrors).toEqual([]);
});

test('nuevo sin tildar: no resta hoy y el texto dice lo que pasa mañana; nombre largo sin cortarse', async ({ cmPage, consoleErrors }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await preparar(cmPage, [sup('a', { alta: HOY, nombre: 'Supercalifragilisticoespialidosomagnesiobisglicinatodenombrelargo12345678' })]);
  const lec = cmPage.locator('#sp-card .sp-lec');
  await expect(lec).toContainText('es nuevo: todavía no resta. Cuenta desde el próximo día que te toque.');
  await irA(cmPage, '2026-12-23');
  await expect(lec).toContainText('El que más se te escapa');
  expect(await lec.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  expect(consoleErrors).toEqual([]);
});

test('dos equipos sacan cada uno un momento distinto: no desaparece del registro', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a', { momentos: [] })]);
  await abrirRegistro(cmPage);
  await expect(cmPage.locator('#sp-body .sp-row[data-id="a"]')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test('sin momentos tras combinar: la ventana abre con «Al despertar», como el registro, y guardar no esconde el pasado', async ({ cmPage, consoleErrors }) => {
  await preparar(cmPage, [sup('a', { momentos: [] })], marca(['a'], ['2026-12-21'], 'despertar'));
  await abrirRegistro(cmPage);
  await expect(fila(cmPage, 'a', 'despertar')).toHaveCount(1);
  await cmPage.evaluate(() => Suplementos.abrir('a'));
  await expect(cmPage.locator('#spMom .sp-chip[aria-pressed="true"]')).toHaveCount(1);
  await expect(cmPage.locator('#spMom .sp-chip[data-v="despertar"]')).toHaveAttribute('aria-pressed', 'true');
  await cmPage.locator('#modal-suplemento button:has-text("Guardar")').click();
  await expect(cmPage.locator('#modal-suplemento')).not.toHaveClass(/open/);
  const it = (await S_(cmPage)).items[0];
  expect(it.momentos).toEqual(['despertar']);
  expect(Object.values(it.antes || {}).filter(a => !a.momentos.length)).toEqual([]);
  await irA(cmPage, HOY);
  expect(consoleErrors).toEqual([]);
});
