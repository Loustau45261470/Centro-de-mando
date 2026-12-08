// L8 — Plan de estudio por unidades del programa: carga del PDF (extractor simulado, sin bajar pdf.js), revisión,
// reparto en los días del plan de estudio de siempre, repaso general elegible, «A repasar», días sin marcar, reajuste.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

// Final a `en` días, con plan de estudio sembrado (todos los días de la semana salvo que se pida otra cosa) → los días son deterministas.
async function armar(page, { en = 10, dias = [0, 1, 2, 3, 4, 5, 6], rep } = {}) {
  await page.evaluate(({ en, dias, rep }) => {
    S.lawProgress = { years: [{ id: 'y2', label: 'Segundo Año', subjects: [{ id: 's2_4', name: 'Constitución, derechos humanos y garantías', done: false }] }] };
    S.carrera = { regular: {}, pick: {} };
    window.__mas = (n) => { const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() + n); return localStr(d); };
    window.__off = (iso) => (iso ? Math.round((new Date(iso + 'T12:00:00') - new Date(getActiveDate() + 'T12:00:00')) / 86400000) : null);
    const f = { id: 'f1', materia: 'Constitución, derechos humanos y garantías', subjectId: 's2_4', fecha: window.__mas(en), tipo: 'Final Oral', done: false, doneEl: null,
      plan: { horasSemana: 6, dias, hora: '18:00', creado: getActiveDate(), totalHoras: 10 } };
    if (rep != null) f.repasoDias = rep;
    S.sgc = S.sgc || {}; S.sgc.finales = [f];
    S.pomodoroHistory = []; S.dayPlan = {};
    saveState(); Finales.renderPrincipal();
  }, { en, dias, rep });
}
// n unidades «Tema k» ya repartidas.
async function sembrar(page, n) {
  await page.evaluate((n) => {
    const f = S.sgc.finales[0];
    f.unidades = Array.from({ length: n }, (_, i) => ({ id: 'u' + (i + 1), n: i + 1, titulo: 'Tema ' + (i + 1), estado: 'pend', dia: null, rep: false, hist: [] }));
    Finales.U.repartirUnidades(f); saveState(); Finales.renderPrincipal();
  }, n);
}
const offs = (page) => page.evaluate(() => S.sgc.finales[0].unidades.map((u) => window.__off(u.dia)));
const unidad = (page, id) => page.evaluate((id) => { const u = S.sgc.finales[0].unidades.find((x) => x.id === id); return JSON.parse(JSON.stringify(u)); }, id);
const abrir = async (page) => { await page.evaluate(() => Finales.uAbrir('f1')); await expect(page.locator('#modal-unidades')).toHaveClass(/open/); };
const cuenta = (arr) => arr.reduce((m, o) => { m[o] = (m[o] || 0) + 1; return m; }, {});

test('el parser separa unidades de un texto fijo: «Unidad N», numeración, romanos y renglones; la bibliografía viene borrada', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const P = Finales.U.parsearUnidades;
    return {
      kw: P(['UNIVERSIDAD DE BUENOS AIRES', 'Unidad 1. Teoría general del contrato. Concepto, función…', 'Unidad 2: Formación del consentimiento. Oferta y aceptación',
        'Unidad 3', 'Tratativas y contratos preliminares', 'U4 - Efectos. Buena fe', 'Bibliografía obligatoria: Lorenzetti, R.']),
      kwBib: P(['Unidad 1. Contrato', 'Unidad 2. Daños', 'Unidad 3. Bibliografía obligatoria']),
      num: P(['Programa de la materia', '1. Concepto de derecho', '2) Fuentes del derecho', '3 - La norma jurídica']),
      rom: P(['I. Introducción al tema', 'II. El acto jurídico', 'III. Los hechos']),
      lineas: P(['Concepto de derecho', 'Fuentes', '  ', 'Bibliografía']),
    };
  });
  expect(r.kw.map((x) => x.titulo)).toEqual(['Teoría general del contrato', 'Formación del consentimiento', 'Tratativas y contratos preliminares', 'Efectos', 'Bibliografía obligatoria: Lorenzetti, R']);
  expect(r.kw.map((x) => x.borrada)).toEqual([false, false, false, false, true]);
  expect(r.kwBib.map((x) => x.borrada)).toEqual([false, false, true]);
  expect(r.num.map((x) => x.titulo)).toEqual(['Concepto de derecho', 'Fuentes del derecho', 'La norma jurídica']);
  expect(r.rom.map((x) => x.titulo)).toEqual(['Introducción al tema', 'El acto jurídico', 'Los hechos']);
  expect(r.lineas.map((x) => x.titulo)).toEqual(['Concepto de derecho', 'Fuentes', 'Bibliografía']);
  expect(r.lineas.map((x) => x.borrada)).toEqual([false, false, true]);
});

test('parser: «Unión Europea» no es una unidad (la ó no corta la palabra), sola o mezclada con una lista numerada', async ({ cmPage }) => {
  const r = await cmPage.evaluate(() => {
    const P = Finales.U.parsearUnidades;
    return {
      sola: P(['Unión Europea']),
      solaMas: P(['Unión Europea', 'Integración regional']),
      mezcla: P(['Unión Europea', '1. Concepto de derecho', '2. Fuentes del derecho', '3. La norma']),
      unaReal: P(['Programa', 'Unidad 1. Contrato']),
      ok: P(['U1 Contrato', 'U 2: Daños', 'Unidad III - Obligaciones']),
    };
  });
  expect(r.sola.map((x) => x.titulo)).toEqual(['Unión Europea']);                      // un renglón = una unidad (a revisar), no «U + n»
  expect(r.solaMas.map((x) => x.titulo)).toEqual(['Unión Europea', 'Integración regional']);
  expect(r.mezcla.map((x) => x.titulo)).toEqual(['Concepto de derecho', 'Fuentes del derecho', 'La norma']);
  expect(r.unaReal.map((x) => x.titulo)).toEqual(['Contrato']);
  expect(r.ok.map((x) => x.titulo)).toEqual(['Contrato', 'Daños', 'Obligaciones']);
});

test('días de estudio sin unidad nueva: «Repaso de lo visto · U1–U3» o «Adelantá la próxima: U1», en lista, bloque del planner y Pomodoro', async ({ cmPage }) => {
  await armar(cmPage, { en: 17 });
  await cmPage.evaluate(() => Finales.reacomodar('f1', true));
  await sembrar(cmPage, 12);
  // 12 unidades en 15 días de estudio: hay días sin unidad nueva. Se fuerza un caso determinista sin cambiar el reparto de las demás:
  await cmPage.evaluate(() => { const f = S.sgc.finales[0]; f.unidades.forEach((u, i) => { u.dia = window.__mas(i < 3 ? i + 1 : i + 2); }); saveState(); Finales.U.uBloques(f); });
  const v = await cmPage.evaluate(() => { const f = S.sgc.finales[0], V = Finales.U.textoVisto; return { hoy: V(f, window.__mas(0)), d2: V(f, window.__mas(2)), d4: V(f, window.__mas(4)), d5: V(f, window.__mas(5)), rg: V(f, window.__mas(15)) }; });
  expect(v).toEqual({ hoy: 'Adelantá la próxima: U1', d2: '', d4: 'Repaso de lo visto · U1–U3', d5: '', rg: '' });
  // bloque del planner
  const b = await cmPage.evaluate(() => Finales.bloquesDe(S.sgc.finales[0]).filter((x) => [0, 4].includes(window.__off(x.date))).map((x) => [window.__off(x.date), x.task.text]));
  expect(b).toContainEqual([4, 'Estudiar Constitución, derechos humanos y garantías · Repaso de lo visto · U1–U3']);
  // lista (celu): el día sale con el texto y no con «—»
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await abrir(cmPage);
  await expect(cmPage.locator('#u8-lista .fu-d[data-dia]').filter({ hasText: 'Repaso de lo visto · U1–U3' })).toHaveCount(1);
  await expect(cmPage.locator('#u8-lista .fu-d.hoy')).toContainText('Adelantá la próxima: U1');
  // Pomodoro
  expect(await cmPage.evaluate(() => Finales.uPomoHtml('s2_4', false))).toContain('Adelantá la próxima: U1');
});

test('subir el PDF (extractor simulado) → revisión (corregir, unir, borrar, agregar) → repartir; no se carga pdf.js en el arranque', async ({ cmPage, consoleErrors }) => {
  await armar(cmPage);
  expect(await cmPage.evaluate(() => typeof window.pdfjsLib)).toBe('undefined');   // la librería no está en el arranque
  await cmPage.evaluate(() => Finales.U.setExtractor(async (file, prog) => {
    prog(1, 2); prog(2, 2);
    return { paginas: 2, lineas: ['Programa de Constitución', 'Unidad 1. Teoría general', 'Unidad 2. Derechos', 'Unidad 3. Garantías', 'Unidad 4. Poder', 'Bibliografía obligatoria'] };
  }));
  await abrir(cmPage);
  await expect(cmPage.locator('#modal-unidades')).toContainText('no se sube a ningún lado');
  await cmPage.setInputFiles('#u8-file', { name: 'programa.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 falso') });
  await expect(cmPage.locator('#modal-unidades .fu-modal-title, #modal-unidades .modal-title')).toContainText('4 unidades encontradas');
  const filas = cmPage.locator('#modal-unidades .fu-rv');
  await expect(filas).toHaveCount(5);
  await expect(filas.nth(4)).toHaveClass(/borrada/);                       // la bibliografía viene borrada
  await expect(cmPage.locator('#u8-confirmar')).toHaveText('Repartir 4 unidades');
  // corregir un nombre, unir U1 con la de abajo, borrar la última real y agregar una a mano
  await filas.nth(1).locator('.fu-rv-t').fill('Derechos y garantías');
  await filas.nth(0).locator('button[title="Unir con la de abajo"]').click();
  await expect(filas).toHaveCount(4);
  await expect(filas.nth(0).locator('.fu-rv-t')).toHaveValue('Teoría general · Derechos y garantías');
  await filas.nth(2).locator('button[title="Borrar"]').click();            // «Poder»
  await expect(cmPage.locator('#u8-confirmar')).toHaveText('Repartir 2 unidades');
  await cmPage.click('#u8-agregar');
  await cmPage.locator('#modal-unidades .fu-rv-t').last().fill('Reforma constitucional');
  await expect(cmPage.locator('#u8-confirmar')).toHaveText('Repartir 3 unidades');
  await cmPage.click('#u8-confirmar');
  const us = await cmPage.evaluate(() => S.sgc.finales[0].unidades.map((u) => ({ n: u.n, t: u.titulo, e: u.estado, hasDia: !!u.dia, id: !!u.id })));
  expect(us).toEqual([
    { n: 1, t: 'Teoría general · Derechos y garantías', e: 'pend', hasDia: true, id: true },
    { n: 2, t: 'Garantías', e: 'pend', hasDia: true, id: true },
    { n: 3, t: 'Reforma constitucional', e: 'pend', hasDia: true, id: true },
  ]);
  await expect(cmPage.locator('#modal-unidades .fu-prog-n')).toHaveText('0 de 3 estudiadas');
  expect(await cmPage.evaluate(() => typeof window.pdfjsLib)).toBe('undefined');   // con el extractor simulado nunca se bajó
  expect(consoleErrors).toEqual([]);
});

test('un PDF sin texto (escaneado) avisa en pantalla y ofrece cargar a mano', async ({ cmPage }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => Finales.U.setExtractor(async () => ({ paginas: 4, lineas: ['', '  ', ''] })));
  await abrir(cmPage);
  await cmPage.setInputFiles('#u8-file', { name: 'escaneado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 falso') });
  await expect(cmPage.locator('#u8-aviso')).toContainText('no tiene texto');
  expect(await cmPage.evaluate(() => S.sgc.finales[0].unidades)).toBeUndefined();   // no se creó nada
  await cmPage.locator('#u8-aviso button:has-text("Cargar a mano")').click();
  await expect(cmPage.locator('#u8-agregar')).toBeVisible();
  await expect(cmPage.locator('#u8-confirmar')).toBeDisabled();
});

test('si falla la lectura del PDF (sin conexión) avisa y no rompe', async ({ cmPage }) => {
  await armar(cmPage);
  await cmPage.evaluate(() => Finales.U.setExtractor(async () => { throw new Error('sin conexión'); }));
  await abrir(cmPage);
  await cmPage.setInputFiles('#u8-file', { name: 'p.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 falso') });
  await expect(cmPage.locator('#u8-aviso')).toContainText('No se pudo leer el PDF');
});

test('reparto: 12 unidades en 10 días con repaso por defecto (2) → varias por día, repaso al final, nada el día del final', async ({ cmPage }) => {
  await armar(cmPage, { en: 10 });
  await sembrar(cmPage, 12);
  expect(await offs(cmPage)).toEqual([0, 0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]);   // 8 días de estudio; 2 y 1 alternados
  const tr = await cmPage.evaluate(() => Finales.U.repasoTramos(S.sgc.finales[0]).map((t) => [window.__off(t.dia), t.txt]));
  expect(tr).toEqual([[8, 'Repaso general · U1 a U6'], [9, 'Repaso general · U7 a U12']]);
});

test('repaso general elegible: 0, 1 y 3 días corren el reparto', async ({ cmPage }) => {
  await armar(cmPage, { en: 10, rep: 0 });
  await sembrar(cmPage, 12);
  let o = await offs(cmPage);
  expect(Math.max(...o)).toBe(9);                                   // sin repaso: se estudia hasta el día antes del final
  expect(Math.max(...Object.values(cuenta(o)))).toBe(2);
  expect(o.length).toBe(12);
  await abrir(cmPage);
  await expect(cmPage.locator('#u8-rep-n')).toHaveText('0');
  await expect(cmPage.locator('#u8-rep-menos')).toBeDisabled();
  await cmPage.click('#u8-rep-mas'); await cmPage.click('#u8-rep-mas'); await cmPage.click('#u8-rep-mas');
  await expect(cmPage.locator('#u8-rep-n')).toHaveText('3');
  o = await offs(cmPage);
  expect(Math.max(...o)).toBe(6);                                   // 7 días de estudio (0..6) y 3 de repaso (7..9)
  expect(await cmPage.evaluate(() => S.sgc.finales[0].repasoDias)).toBe(3);
  expect(await cmPage.evaluate(() => Finales.U.repasoTramos(S.sgc.finales[0]).map((t) => [window.__off(t.dia), t.txt])))
    .toEqual([[7, 'Repaso general · U1 a U4'], [8, 'Repaso general · U5 a U8'], [9, 'Repaso general · U9 a U12']]);
  await cmPage.click('#u8-rep-menos');                              // vuelve a 2
  await expect(cmPage.locator('#u8-rep-n')).toHaveText('2');
  expect(await offs(cmPage)).toEqual([0, 0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]);
});

test('faltan días: más de 3 por día avisa «no te alcanzan los días» y reparte igual', async ({ cmPage }) => {
  await armar(cmPage, { en: 4, rep: 1 });                            // días 0..3: estudio 0..2, repaso 3
  const aviso = await cmPage.evaluate(() => {
    const f = S.sgc.finales[0];
    f.unidades = Array.from({ length: 12 }, (_, i) => ({ id: 'u' + (i + 1), n: i + 1, titulo: 'T' + (i + 1), estado: 'pend', dia: null, rep: false, hist: [] }));
    return Finales.U.repartirUnidades(f);
  });
  expect(aviso).toContain('No te alcanzan los días');
  expect(cuenta(await offs(cmPage))).toEqual({ 0: 4, 1: 4, 2: 4 });
});

test('«A repasar» va al próximo día con menos unidades (empate: el más cercano), nunca hoy ni repaso, con aviso y Deshacer', async ({ cmPage }) => {
  await armar(cmPage, { en: 10 });
  await sembrar(cmPage, 12);
  await abrir(cmPage);
  await expect(cmPage.locator('#u8-hoy .fu-mk')).toHaveCount(2);     // U1 y U2 tocan hoy
  await cmPage.locator('#u8-hoy .fu-mk[data-u="u1"] button:has-text("A repasar")').click();
  expect(await offs(cmPage)).toEqual([1, 0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]);   // día 1 tenía 1 → ahora 2
  await expect(cmPage.locator('#modal-unidades .fu-toast')).toContainText('U1 pasa al');
  const u1 = await unidad(cmPage, 'u1');
  expect(u1.rep).toBe(true); expect(u1.hist).toEqual([{ dia: await cmPage.evaluate(() => getActiveDate()), e: 'rp' }]);
  await cmPage.locator('#u8-hoy .fu-mk[data-u="u2"] button:has-text("A repasar")').click();
  expect(await offs(cmPage)).toEqual([1, 3, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]);   // día 1 llena (2) → día 3 (1 unidad)
  // «Estudiada» y Deshacer
  await cmPage.locator('#modal-unidades [data-fu-deshacer]').click();
  expect((await unidad(cmPage, 'u2')).dia).toBe(await cmPage.evaluate(() => getActiveDate()));
  expect((await unidad(cmPage, 'u2')).hist).toEqual([]);
  await cmPage.locator('#u8-hoy .fu-mk[data-u="u2"] button:has-text("Estudiada")').click();
  expect((await unidad(cmPage, 'u2')).estado).toBe('ok');
  await expect(cmPage.locator('#modal-unidades .fu-prog-n')).toContainText('1 de 12 estudiadas');
  // marcar no se puede repetir: los botones quedan deshabilitados
  await expect(cmPage.locator('#u8-hoy .fu-mk[data-u="u2"] button').first()).toBeDisabled();
});

test('«A repasar»: tope de 3 por día, nunca hoy ni los días de repaso; sin lugar → repaso general con aviso', async ({ cmPage }) => {
  await armar(cmPage, { en: 5, rep: 1 });                            // días 0..4: estudio 0..3, repaso 4
  const r = await cmPage.evaluate(() => {
    const f = S.sgc.finales[0];
    const mk = (id, n, dia) => ({ id, n, titulo: 'T' + n, estado: 'pend', dia, rep: false, hist: [] });
    const m = window.__mas;
    f.unidades = [mk('a', 1, m(0)), mk('b', 2, m(1)), mk('c', 3, m(1)), mk('d', 4, m(2)), mk('e', 5, m(2)), mk('f', 6, m(2)), mk('g', 7, m(3)), mk('h', 8, m(3)), mk('i', 9, m(3))];
    const U = Finales.U, a = f.unidades[0];
    const libre = U.destinoU(f, a);                                   // día 1 tiene 2, día 2 y 3 tienen 3 → día 1
    f.unidades.push(mk('j', 10, m(1)));                               // ahora el día 1 también tiene 3
    const lleno = U.destinoU(f, a);
    return { libre: window.__off(libre.dia), lleno: window.__off(lleno.dia), avisoLleno: lleno.aviso };
  });
  expect(r.libre).toBe(1);
  expect(r.lleno).toBe(4);                                            // el día de repaso general, con aviso
  expect(r.avisoLleno).toContain('repaso general');
});

test('un día pasado sin marcar se reprograma solo, con aviso y Deshacer', async ({ cmPage }) => {
  await armar(cmPage, { en: 10 });
  await sembrar(cmPage, 12);
  await cmPage.evaluate(() => { const f = S.sgc.finales[0]; ['u1', 'u2'].forEach((id) => { f.unidades.find((u) => u.id === id).dia = window.__mas(-1); }); saveState(); Finales.renderPrincipal(); });
  expect(await offs(cmPage)).toEqual([1, 3, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]);   // como dos «A repasar»
  const u1 = await unidad(cmPage, 'u1');
  expect(u1.hist).toEqual([{ dia: await cmPage.evaluate(() => window.__mas(-1)), e: 'sm' }]);
  await cmPage.click('.nav-btn[data-tab="conocimiento"]');
  const aviso = cmPage.locator('#finales-wrap-conocimiento .fu-toast');
  await expect(aviso).toContainText('Quedaron 2 unidades sin marcar');
  await expect(aviso).toContainText('U1 pasó al');
  await aviso.locator('[data-fu-deshacer]').click();
  expect(await offs(cmPage)).toEqual([-1, -1, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]);  // vuelven; hoy se pueden marcar y no se mueven de nuevo
  await cmPage.evaluate(() => Finales.renderPrincipal());
  expect((await offs(cmPage)).slice(0, 2)).toEqual([-1, -1]);
  await abrir(cmPage);
  await expect(cmPage.locator('#u8-hoy .fu-mk')).toHaveCount(2);
  await cmPage.locator('#u8-hoy .fu-mk[data-u="u1"] button:has-text("Estudiada")').click();
  expect((await unidad(cmPage, 'u1')).estado).toBe('ok');
});

test('reajuste: mover la fecha del final o cambiar los días del plan reparte de nuevo las pendientes (las estudiadas no se tocan)', async ({ cmPage }) => {
  await armar(cmPage, { en: 10 });
  await sembrar(cmPage, 12);
  await cmPage.evaluate(() => Finales.uMarcar('f1', 'u1', 'ok'));
  const dia1 = (await unidad(cmPage, 'u1')).dia;
  // 1) la fecha se acerca a 6 días: 4 días de estudio (0..3) y repaso 4 y 5
  await cmPage.evaluate(() => { S.sgc.finales[0].fecha = window.__mas(6); Finales.reacomodar('f1'); });
  let o = await offs(cmPage);
  expect((await unidad(cmPage, 'u1'))).toMatchObject({ estado: 'ok', dia: dia1 });
  expect(Math.max(...o.slice(1))).toBe(3);
  expect(o.slice(1).every((x) => x >= 0)).toBe(true);
  expect(Math.max(...Object.values(cuenta(o.slice(1))))).toBeLessThanOrEqual(3);
  // 2) el plan pasa a L-X-V (plan de estudio guardado desde el modal): solo caen en esos días
  await cmPage.evaluate(() => { S.sgc.finales[0].fecha = window.__mas(24); });
  await cmPage.evaluate(() => Finales.planAbrir('f1'));
  await cmPage.fill('#plan-horas', '6');
  for (const v of ['0', '2', '4', '6']) await cmPage.locator(`#modal-plan-estudio .fin-plan-dias input[value="${v}"]`).uncheck();
  for (const v of ['1', '3', '5']) await cmPage.locator(`#modal-plan-estudio .fin-plan-dias input[value="${v}"]`).check();
  await cmPage.click('#modal-plan-estudio .btn-primary');
  const r = await cmPage.evaluate(() => {
    const f = S.sgc.finales[0];
    const dows = f.unidades.filter((u) => u.estado !== 'ok').map((u) => new Date(u.dia + 'T12:00:00').getDay());
    return { dows, bloques: Finales.bloquesDe(f).map((b) => b.task.text) };
  });
  expect(r.dows.length).toBe(11);
  expect(r.dows.every((d) => [1, 3, 5].includes(d))).toBe(true);
  expect(r.bloques.some((t) => /^Estudiar Constitución.* · U\d+/.test(t))).toBe(true);   // el bloque dice qué estudiar
});

test('los bloques del planner dicen «Estudiar X · U1, U2» y siguen a las unidades cuando se mueven', async ({ cmPage }) => {
  await armar(cmPage, { en: 10 });
  await cmPage.evaluate(() => { const f = S.sgc.finales[0]; Finales.reacomodar('f1', true); });     // crea los bloques de horas
  await sembrar(cmPage, 12);
  await cmPage.evaluate(() => { Finales.reacomodar('f1', true); });
  const t = () => cmPage.evaluate(() => Finales.bloquesDe(S.sgc.finales[0]).map((b) => [window.__off(b.date), b.task.text]));
  let b = await t();
  expect(b.some((x) => /· U[0-9]+(, U[0-9]+)*$/.test(x[1]))).toBe(true);
  expect(b.some((x) => /· Repaso general$/.test(x[1]))).toBe(true);
});

test('Día de examen: el último repaso muestra las que quedaron a repasar; el Pomodoro dice «Hoy toca» y pregunta al terminar', async ({ cmPage }) => {
  await armar(cmPage, { en: 10 });
  await sembrar(cmPage, 12);
  // Pomodoro: «Hoy toca U1 U2» (la materia del próximo final es la sugerida)
  await cmPage.evaluate(() => openSesionEstudioOverlay());
  await expect(cmPage.locator('#ov-pomodoro .fu-pomo')).toContainText('Hoy toca');
  await expect(cmPage.locator('#ov-pomodoro .fu-pomo')).toContainText('U1');
  await expect(cmPage.locator('#ov-pomodoro .fu-pomo')).toContainText('U2');
  // La pregunta de «¿cómo quedó cada una?» (la que muestra el Pomodoro al terminar) marca de verdad
  const html = await cmPage.evaluate(() => Finales.uPomoHtml('s2_4', true));
  expect(html).toContain('¿U1 quedó estudiada o a repasar?');
  expect(html).toContain('¿U2 quedó estudiada o a repasar?');
  await cmPage.evaluate((h) => { const d = document.createElement('div'); d.id = 'pomo-q'; d.innerHTML = h; document.body.appendChild(d); }, html);
  await cmPage.locator('#pomo-q [data-fu-q="u1"] button:has-text("Estudiada")').dispatchEvent('click');
  await cmPage.locator('#pomo-q [data-fu-q="u2"] button:has-text("A repasar")').dispatchEvent('click');
  expect((await unidad(cmPage, 'u1')).estado).toBe('ok');
  expect((await unidad(cmPage, 'u2')).rep).toBe(true);
  // Día de examen: hoy rinde → se ve U2 en «Último repaso»
  await cmPage.evaluate(() => { const f = S.sgc.finales[0]; f.fecha = getActiveDate(); saveState(); Finales.renderPrincipal(); });
  await cmPage.evaluate(() => CMOverlay.close('ov-sesion-estudio'));
  await cmPage.click('.nav-btn[data-tab="conocimiento"]');
  await expect(cmPage.locator('#t7-examen .fu-examen')).toContainText('Último repaso');
  await expect(cmPage.locator('#t7-examen .fu-examen')).toContainText('U2');
  await expect(cmPage.locator('#t7-examen .fu-examen')).toContainText('quedaron a repasar');
});

test('persiste tras recargar: lo marcado, el repaso elegido y el progreso en la card', async ({ cmPage }) => {
  await armar(cmPage, { en: 10, rep: 3 });
  await sembrar(cmPage, 12);
  await cmPage.evaluate(() => { Finales.uMarcar('f1', 'u1', 'ok'); Finales.uMarcar('f1', 'u2', 'rp'); });
  const antes = await cmPage.evaluate(() => JSON.stringify(S.sgc.finales[0].unidades));
  await cmPage.reload();
  await waitForBoot(cmPage);
  await completeLoginOverlay(cmPage);
  const despues = await cmPage.evaluate(() => JSON.stringify(S.sgc.finales[0].unidades));
  expect(despues).toBe(antes);
  expect(await cmPage.evaluate(() => S.sgc.finales[0].repasoDias)).toBe(3);
  await cmPage.click('.nav-btn[data-tab="conocimiento"]');
  await expect(cmPage.locator('#finales-wrap-conocimiento .fu-prog-n')).toContainText('1 de 12 estudiadas · 1 a repasar');
});

test('en 390 px no hay scroll horizontal: card, carga, revisión y plan', async ({ cmPage }) => {
  await cmPage.setViewportSize({ width: 390, height: 844 });
  await armar(cmPage, { en: 24 });
  await sembrar(cmPage, 12);
  await cmPage.evaluate(() => Finales.uMarcar('f1', 'u2', 'rp'));
  await cmPage.click('.nav-btn[data-tab="conocimiento"]');
  const ancho = () => cmPage.evaluate(() => ({ doc: document.documentElement.scrollWidth, modal: (document.querySelector('#modal-unidades .fu-modal') || {}).scrollWidth || 0, mc: (document.querySelector('#modal-unidades .fu-modal') || {}).clientWidth || 0 }));
  let a = await ancho();
  expect(a.doc).toBeLessThanOrEqual(390);
  await abrir(cmPage);
  await expect(cmPage.locator('#u8-lista')).toBeVisible();          // en el celu se ve la lista
  await expect(cmPage.locator('#u8-cal')).toBeHidden();
  a = await ancho(); expect(a.doc).toBeLessThanOrEqual(390); expect(a.modal).toBeLessThanOrEqual(a.mc);
  await cmPage.evaluate(() => Finales.uCambiarPrograma());
  a = await ancho(); expect(a.doc).toBeLessThanOrEqual(390); expect(a.modal).toBeLessThanOrEqual(a.mc);
  await cmPage.evaluate(() => Finales.uAMano());
  for (let i = 0; i < 3; i++) await cmPage.click('#u8-agregar');
  await cmPage.locator('#modal-unidades .fu-rv-t').first().fill('Una unidad con un nombre bastante largo para ver cómo corta en pantalla chica del celular');
  a = await ancho(); expect(a.doc).toBeLessThanOrEqual(390); expect(a.modal).toBeLessThanOrEqual(a.mc);
});

test('en compu se ve el calendario en vez de la lista', async ({ cmPage }) => {
  await cmPage.setViewportSize({ width: 1280, height: 900 });
  await armar(cmPage, { en: 14 });
  await sembrar(cmPage, 12);
  await abrir(cmPage);
  await expect(cmPage.locator('#u8-cal')).toBeVisible();
  await expect(cmPage.locator('#u8-lista')).toBeHidden();
  await expect(cmPage.locator('#u8-cal .fu-c.hoy')).toHaveCount(1);
  await expect(cmPage.locator('#u8-cal .fu-c.fin')).toHaveCount(1);
});
