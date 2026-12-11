// Registros (registros.js): crear un registro, recibir el aviso local, responder con actividad y pensamiento separados + 👍/👎,
// aprendizajes con sugerencia y «convertir en principio», historial con filtros y chequeos viejos de Foco, resumen, revisión semanal,
// recarga real y 390 px. Datos de ejemplo inventados; reloj simulado (martes 24/11/2026).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');

const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const a = (page, h, m = 0, dia = 24) => page.clock.setFixedTime(new Date(2026, 10, dia, h, m));
const irAVida = async (page) => { await page.click('#rg-btn'); await expect(page.locator('#ov-registros.show #registros-body')).toBeVisible(); };
const NOTIF = (page) => page.evaluate(() => {
  Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true });
  localStorage.removeItem('cdm_avisosVistos');
  window.__notifs = []; window._showNotif = (t, o) => window.__notifs.push({ t, tag: o && o.tag, url: o && o.data && o.data.url, body: o && o.body });
});
// El registro principal nace al arrancar (con la hora real); para probar horas de ese día se lo hace «de antes».
const antiguar = (page) => page.evaluate(() => { S.registros.forEach((r) => { r.inicio = '2026-11-01T00:00'; }); });
const clickAviso = (page, url) => page.evaluate((u) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { tipo: 'abrir-destino', url: u } })), url);

test.describe('Registros', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza: el viewport se fija adentro'); });

  test('flujo completo: crear, avisar, responder, aprender, historial, resumen, revisión y recarga', async ({ cmPage: page, consoleErrors }, testInfo) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await a(page, 11, 2);
    await irAVida(page);
    await antiguar(page);

    // El registro principal nace solo con las horas de Foco (11, 15 y 19) y ya no avisa Foco por separado.
    const prin = await page.evaluate(() => S.registros.find((r) => r.principal));
    expect(prin).toMatchObject({ id: 'reg_principal', nombre: 'Chequeo de foco y reflexión', frecuencia: { tipo: 'horas', horas: ['11:00', '15:00', '19:00'] } });
    await expect(page.locator('#registros-body .rg-row')).toHaveCount(1);
    await expect(page.locator('#registros-body')).toContainText('Chequeo de foco y reflexión');
    expect(await sinScrollH(page)).toBe(true);

    // + Registro: nombre, frecuencia, horario, días y una pregunta propia.
    await page.click('#rg-nuevo');
    await expect(page.locator('#ov-registro-ed.show')).toBeVisible();
    await page.fill('#rg-e-nombre', 'Foco de la tarde');
    await page.selectOption('#rg-e-frec', '30');
    await page.fill('#rg-e-desde', '09:00'); await page.fill('#rg-e-hasta', '21:00');
    await page.locator('#ov-registro-ed .rg-dia[data-d="0"]').click();           // sin domingos
    await page.locator('#ov-registro-ed .rg-preg input.pr-in').first().fill('¿Qué tan concentrado estás?');
    await page.locator('#ov-registro-ed .rg-tipo').selectOption('escala');
    expect(await sinScrollH(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('editor.png') });
    await page.click('#rg-e-guardar');
    await expect(page.locator('#ov-registro-ed.show')).toHaveCount(0);
    const nuevo = await page.evaluate(() => S.registros.find((r) => !r.principal));
    expect(nuevo).toMatchObject({ nombre: 'Foco de la tarde', frecuencia: { tipo: 'cada', cada: 30, unidad: 'min' }, desde: '09:00', hasta: '21:00', dias: [1, 2, 3, 4, 5, 6] });
    expect(nuevo.inicio).toBe('2026-11-24T11:02');
    expect(nuevo.preguntas).toMatchObject([{ texto: '¿Qué tan concentrado estás?', tipo: 'escala' }]);
    await expect(page.locator('#registros-body .rg-row')).toHaveCount(2);

    // Registro inválido: no se guarda y avisa en español simple.
    await page.click('#rg-nuevo');
    await page.fill('#rg-e-nombre', 'Malo');
    await page.selectOption('#rg-e-frec', 'custom');
    await page.fill('#rg-e-cada', '5');
    await page.click('#rg-e-guardar');
    await expect(page.locator('#ov-registro-ed.show')).toBeVisible();
    expect(await page.evaluate(() => S.registros.length)).toBe(2);
    await page.evaluate(() => Registros.cerrarEd());

    // Aviso local: sale una sola vez, con la url que abre el formulario de ESA ocurrencia.
    await NOTIF(page);
    await page.evaluate(() => checkReminderNotifications());
    await page.evaluate(() => checkReminderNotifications());
    const n1 = await page.evaluate(() => window.__notifs);
    expect(n1.map((x) => x.tag)).toEqual(['reg_reg_principal@2026-11-24T11:00']);
    expect(n1[0]).toMatchObject({ t: '¿Qué estuviste haciendo?', url: '#registro-reg_principal@2026-11-24T11:00' });

    // Tocar el aviso abre el formulario: actividad y pensamiento en casillas separadas, cada una con su 👍/👎.
    await clickAviso(page, n1[0].url);
    await expect(page.locator('#ov-registro-resp.show')).toBeVisible();
    await expect(page.locator('#rg-act')).toBeVisible();
    await expect(page.locator('#rg-pen')).toBeVisible();
    expect(await page.evaluate(() => document.getElementById('rg-act') !== document.getElementById('rg-pen'))).toBe(true);
    await expect(page.locator('#ov-registro-resp .rg-th-b')).toHaveCount(4);
    await expect(page.locator('#ov-registro-resp .fo-cat')).toHaveCount(8);   // 7 fijas + «Unir…»
    await page.fill('#rg-act', 'Redes sociales en el celular');
    await page.locator('#ov-registro-resp [data-cat="pantalla"]').click();
    await page.locator('#ov-registro-resp .rg-th-b[data-th="actividad"][data-v="-1"]').click();
    await expect(page.locator('#rg-qh-actividad')).toBeVisible();                   // 👎 abre «qué hago la próxima vez»
    await expect(page.locator('#rg-apr-pensamiento')).toBeHidden();
    await page.fill('#rg-qh-actividad', 'Dejar el celular en otro cuarto');
    await page.fill('#rg-et-actividad', 'celular, procrastinar');
    await page.fill('#rg-pen', 'Tengo que terminar el final');
    await page.locator('#ov-registro-resp .rg-th-b[data-th="pensamiento"][data-v="1"]').click();
    await page.locator('#rg-en [data-en="2"]').click();
    // Lo tipeado sobrevive a los redibujados del formulario.
    expect(await page.inputValue('#rg-act')).toBe('Redes sociales en el celular');
    expect(await page.inputValue('#rg-qh-actividad')).toBe('Dejar el celular en otro cuarto');
    expect(await sinScrollH(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('responder.png') });
    await page.click('#rg-guardar');
    await expect(page.locator('#ov-registro-resp.show')).toHaveCount(0);

    const d1 = await page.evaluate(() => ({ r: S.registroRespuestas, a: S.aprendizajes }));
    expect(d1.r).toHaveLength(1);
    expect(d1.r[0]).toMatchObject({ registroId: 'reg_principal', slot: '2026-11-24T11:00', fecha: '2026-11-24', actividad: 'Redes sociales en el celular', categoria: 'pantalla',
      pensamiento: 'Tengo que terminar el final', energia: 2, valAct: -1, valPen: 1 });
    expect(d1.a).toHaveLength(1);
    expect(d1.a[0]).toMatchObject({ respuestaId: d1.r[0].id, sobre: 'actividad', queHago: 'Dejar el celular en otro cuarto', etiquetas: ['celular', 'procrastinar'], principioId: '' });

    // Reabrir el mismo aviso corrige la respuesta (una por aviso, sin duplicar).
    await clickAviso(page, n1[0].url);
    await expect(page.locator('#rg-act')).toHaveValue('Redes sociales en el celular');
    await page.evaluate(() => Registros.cerrarForm());

    // Segundo aviso (15:00): al poner 👎 con la misma etiqueta aparece lo que ya te habías propuesto.
    await a(page, 15, 2);
    await page.evaluate(() => checkReminderNotifications());
    const n2 = await page.evaluate(() => window.__notifs.map((x) => x.tag));
    expect(n2).toContain('reg_reg_principal@2026-11-24T15:00');
    await clickAviso(page, '#registro-reg_principal@2026-11-24T15:00');
    await page.fill('#rg-act', 'Mirando series con el celular');
    await page.locator('#ov-registro-resp .rg-th-b[data-th="actividad"][data-v="-1"]').click();
    await expect(page.locator("#rg-sug-actividad .rg-sug")).toContainText("Dejar el celular en otro cuarto");   // sin etiqueta propia: coincide por la palabra «celular»
    await page.fill('#rg-et-actividad', 'procrastinar');
    await expect(page.locator('#rg-sug-actividad .rg-sug')).toContainText('Dejar el celular en otro cuarto');
    await page.fill('#rg-et-actividad', 'otra-cosa');
    await page.fill('#rg-act', 'Cocinando');
    await expect(page.locator('#rg-sug-actividad .rg-sug')).toHaveCount(0);        // nada parecido: no sugiere
    await page.fill('#rg-act', 'Con el celular todo el rato');
    await page.fill('#rg-et-actividad', 'procrastinar');
    await expect(page.locator('#rg-sug-actividad .rg-sug')).toContainText('Dejar el celular en otro cuarto');
    expect(await sinScrollH(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('sugerencia.png') });

    // Convertir en principio: un toque; queda creado una sola vez.
    await page.locator('#rg-sug-actividad .rg-conv').click();
    const pr = await page.evaluate(() => S.principios.principios.filter((p) => p.fuente === 'Registros'));
    expect(pr).toHaveLength(1);
    expect(pr[0]).toMatchObject({ tipo: 'principio', enunciado: 'Dejar el celular en otro cuarto', haz: 'Dejar el celular en otro cuarto', seccion: 'Vida' });
    expect(pr[0].porque).toContain('Redes sociales en el celular');
    expect(await page.evaluate(() => S.aprendizajes[0].principioId)).toBe(pr[0].id);
    await expect(page.locator('#rg-sug-actividad')).toContainText('Ya es un principio');
    expect(await page.evaluate(() => Principios.crearDesdeAprendizaje(S.aprendizajes[0]))).toMatchObject({ ok: true, ya: true });
    expect(await page.evaluate(() => S.principios.principios.filter((p) => p.fuente === 'Registros').length)).toBe(1);
    await page.click('#rg-guardar');
    expect(await page.evaluate(() => S.registroRespuestas.length)).toBe(2);
    expect(await page.evaluate(() => S.aprendizajes.map((x) => x.queHago))).toEqual(['Dejar el celular en otro cuarto', '']);   // solo etiqueta: se guarda, pero no se sugiere hasta que diga qué hacer

    // Chequeos viejos de Foco: siguen ahí y se ven en el historial.
    await page.evaluate(() => { _foData().chequeos.push({ fecha: '2026-11-24', hora: '10:15', categoria: 'estudio', energia: 4 }); });
    const focoAntes = await page.evaluate(() => JSON.stringify(S.foco.chequeos));

    // Historial del día
    await page.click('#rg-abrir-hist');
    await expect(page.locator('#ov-registros-hist.show')).toBeVisible();
    const ents = page.locator('#rg-h-res .rg-ent:not(.rg-sin)');
    await expect(ents).toHaveCount(3);                                              // 2 respuestas + el chequeo de Foco
    await expect(page.locator('#rg-h-res')).toContainText('chequeo anterior');
    await expect(page.locator('#rg-h-res .rg-sin .rg-sin-t', { hasText: 'Sin respuesta' }).first()).toBeVisible();   // el registro nuevo no se respondió
    expect(await page.evaluate(() => S.registroRespuestas.length)).toBe(2);         // «sin respuesta» no se guarda
    expect(await page.evaluate(() => JSON.stringify(S.foco.chequeos))).toBe(focoAntes);
    await expect(page.locator('#rg-h-res .rg-lbl', { hasText: 'Hacía' }).first()).toBeVisible();
    await expect(page.locator('#rg-h-res .rg-lbl', { hasText: 'Pensaba' })).toHaveCount(1);   // actividad y pensamiento separados
    expect(await sinScrollH(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('historial.png') });

    // Filtros
    await page.selectOption('#rg-h-val', 'down');
    await expect(ents).toHaveCount(2);
    await expect(page.locator('#rg-h-res .rg-sin')).toHaveCount(0);                // con filtros de contenido no hay «sin respuesta»
    await page.selectOption('#rg-h-sobre', 'pensamiento');
    await expect(ents).toHaveCount(0);                                              // el pensamiento tuvo 👍, no 👎
    await page.selectOption('#rg-h-val', 'up');
    await expect(ents).toHaveCount(1);
    await page.selectOption('#rg-h-val', ''); await page.selectOption('#rg-h-sobre', '');
    await page.selectOption('#rg-h-cat', 'estudio');
    await expect(ents).toHaveCount(1);
    await expect(ents.first()).toContainText('chequeo anterior');
    await page.selectOption('#rg-h-cat', '');
    await page.fill('#rg-h-texto', 'TODO EL RATO');
    await expect(ents).toHaveCount(1);
    await expect(ents.first()).toContainText('Con el celular todo el rato');
    await page.fill('#rg-h-texto', 'zzz-nada');
    await expect(page.locator('#rg-h-res')).toContainText('Nada coincide');
    await page.fill('#rg-h-texto', '');
    // Rango de fechas: ayer no tiene nada
    await page.fill('#rg-h-desde', '2026-11-20'); await page.fill('#rg-h-hasta', '2026-11-23');
    await expect(ents).toHaveCount(0);
    await page.locator('#rg-h-host .rg-presets [data-p="semana"]').click();
    await expect(ents).toHaveCount(3);

    // Resumen de la semana: reparto, energía por momento del día, 👍/👎
    const res = page.locator('#rg-h-res .pr-card').first();
    await expect(res).toContainText('3 respuestas');
    await expect(res).toContainText('Pantalla/distracción');
    await expect(res).toContainText('Estudio');
    await expect(res).toContainText('Mañana');
    await expect(res).toContainText('Actividades');
    await expect(res).toContainText('Salió mal');
    await expect(page.locator('#rg-h-res')).toContainText('Aprendizajes del período');
    await page.evaluate(() => CMOverlay.close('ov-registros-hist'));

    // Revisión semanal: el paso de resumen suma los 👍/👎 y los aprendizajes de la semana que cierra (16 al 22 de noviembre).
    await page.evaluate(() => {
      S.registroRespuestas.push({ id: 'old1', registroId: 'reg_principal', fecha: '2026-11-18', hora: '11:05', slot: '2026-11-18T11:00', actividad: 'Gym', categoria: 'gym', pensamiento: '', energia: 5, valAct: 1, valPen: 0, extras: [] },
        { id: 'old2', registroId: 'reg_principal', fecha: '2026-11-19', hora: '15:05', slot: '2026-11-19T15:00', actividad: 'Nada', categoria: 'otro', pensamiento: 'miedo', energia: 2, valAct: -1, valPen: -1, extras: [] });
      S.aprendizajes.push({ id: 'oldap', fecha: '2026-11-19', registroId: 'reg_principal', respuestaId: 'old2', sobre: 'actividad', contexto: 'Nada', etiquetas: [], queHago: 'Salir a caminar', principioId: '' });
    });
    await page.evaluate(() => abrirRevisionSemanal());
    await expect(page.locator('#ov-revision-semanal.show')).toBeVisible();
    for (let i = 0; i < 3; i++) await page.evaluate(() => _rsNext());
    await expect(page.locator('#rs-registros')).toContainText('2 respuesta(s): 1 👍 y 2 👎');
    await expect(page.locator('#rs-registros')).toContainText('1 aprendizaje(s) nuevo(s)');
    await page.evaluate(() => CMOverlay.close('ov-revision-semanal'));

    // Recarga real: todo se conserva y la tarjeta vuelve a dibujarse.
    await page.evaluate(() => saveState());
    const antes = await page.evaluate(() => JSON.stringify({ r: S.registros, p: S.registroRespuestas, a: S.aprendizajes }));
    await page.reload();
    await waitForBoot(page); await completeLoginOverlay(page);
    await irAVida(page);
    expect(await page.evaluate(() => JSON.stringify({ r: S.registros, p: S.registroRespuestas, a: S.aprendizajes }))).toBe(antes);
    await expect(page.locator('#registros-body .rg-row')).toHaveCount(2);
    expect(await page.evaluate(() => S.registros.filter((r) => r.principal).length)).toBe(1);   // no se vuelve a crear
    expect(await page.evaluate(() => S.principios.principios.filter((p) => p.fuente === 'Registros').length)).toBe(1);
    await page.locator('#ov-registros .cm-panel').screenshot({ path: testInfo.outputPath('tarjeta.png') });
    expect(await sinScrollH(page)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('destino del aviso con la app cerrada (#registro-… en la URL) abre el formulario de esa ocurrencia', async ({ cmPage: page, consoleErrors }) => {
    await a(page, 11, 2);
    await page.goto('/?t=2#registro-reg_principal@2026-11-24T11:00');
    await waitForBoot(page); await completeLoginOverlay(page);
    await expect(page.locator('#ov-registro-resp.show')).toBeVisible();
    await expect(page.locator('#rg-act')).toBeVisible();
    expect(await page.evaluate(() => location.hash)).toBe('');
    expect(consoleErrors).toEqual([]);
  });

  test('ocurrencia sin responder: la tarjeta lo dice y «Responder» abre justo ese aviso', async ({ cmPage: page }) => {
    await a(page, 11, 20);
    await irAVida(page);
    await antiguar(page);
    await page.evaluate(() => rgRenderCard());
    await expect(page.locator('#registros-body .rg-pen')).toContainText('Sin responder: 11:00');
    await page.locator('#registros-body .rg-resp').click();
    await expect(page.locator('#ov-registro-resp')).toContainText('Aviso de las 11:00');
  });

  test('Foco: las horas del chequeo y las del registro principal son las mismas, y los cruces suman las respuestas del registro', async ({ cmPage: page }) => {
    await a(page, 12, 0);
    await page.evaluate(() => Principios.abrir('foco'));
    await expect(page.locator('#fo-horas')).toBeVisible();
    await page.fill('#fo-nueva', '17:30');
    await page.locator('#fo-horas button', { hasText: 'Agregar hora' }).click();
    expect(await page.evaluate(() => S.registros.find((r) => r.principal).frecuencia.horas)).toEqual(['11:00', '15:00', '17:30', '19:00']);
    // Cinco respuestas del registro con categoría → el reparto de Foco las cuenta.
    await page.evaluate(() => {
      for (let i = 0; i < 5; i++) S.registroRespuestas.push({ id: 'z' + i, registroId: 'reg_principal', fecha: '2026-11-24', hora: '1' + i + ':00', slot: '', actividad: '', categoria: 'estudio', pensamiento: '', energia: 4, valAct: 0, valPen: 0, extras: [] });
      prRender();
    });
    await expect(page.locator('#fo-reparto')).toContainText('Estudio');
  });

  test('categorías propias: con más de 8 aparece «Ver todas (N)», despliega todas y el campo sugiere las existentes', async ({ cmPage: page }) => {
    test.setTimeout(120000);
    const SHOTS = 'C:/Users/Tobias/AppData/Local/Temp/claude/5d52610f902b8d2c/0ee1a2f9-6695-4db7-81d3-bffab298c7c8/scratchpad/rg-cats/';
    await page.setViewportSize({ width: 390, height: 844 });
    await a(page, 11, 2);
    await irAVida(page);
    await antiguar(page);
    // 10 propias inventadas; la 1 es la más usada, la 10 la menos (el orden es uso y recencia).
    await page.evaluate(() => {
      for (let i = 1; i <= 10; i++) for (let j = 0; j < 11 - i; j++) S.registroRespuestas.push({ id: 'pc' + i + '_' + j, registroId: 'reg_principal', fecha: '2026-11-23', hora: '0' + (j % 9) + ':00', slot: '', actividad: '', categoria: 'Propia ' + i, categorias: ['Propia ' + i], pensamiento: '', energia: 3, valAct: 0, valPen: 0, extras: [] });
    });
    await page.evaluate(() => Registros.responder('reg_principal'));
    await expect(page.locator('#ov-registro-resp.show #rg-cat-otra')).toBeVisible();
    const propias = page.locator('#ov-registro-resp .rg-cat-propia');
    const mas = page.locator('#ov-registro-resp #rg-cat-ver');
    await expect(propias).toHaveCount(8);
    await expect(mas).toHaveText('Ver todas (10)');
    await expect(propias.first()).toHaveText('Propia 1');
    // El campo ya sugiere las 10 desde el principio.
    await expect(page.locator('#rg-cat-otra')).toHaveAttribute('list', 'rg-cat-lista');
    await expect(page.locator('#rg-cat-lista option')).toHaveCount(10);
    expect(await page.locator('#rg-cat-lista option').evaluateAll((o) => o.map((x) => x.value))).toEqual(Array.from({ length: 10 }, (_, i) => 'Propia ' + (i + 1)));
    // Desplegar: las 10, mismo orden, y el botón pasa a «Ver menos».
    await mas.click();
    await expect(propias).toHaveCount(10);
    await expect(mas).toHaveText('Ver menos');
    expect(await propias.allTextContents()).toEqual(Array.from({ length: 10 }, (_, i) => 'Propia ' + (i + 1)));
    expect(await sinScrollH(page)).toBe(true);
    expect(await page.evaluate(() => S.registroRespuestas.length)).toBe(55);   // nada se guardó ni se tocó
    await page.screenshot({ path: SHOTS + 'form-390.png' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: SHOTS + 'form-1280.png' });
    // Elegir una de las ocultas (la 10) y plegar: sigue visible por estar elegida.
    await propias.nth(9).click();
    await mas.click();
    await expect(mas).toHaveText('Ver todas (10)');
    await expect(propias).toHaveCount(9);
    await expect(page.locator('#ov-registro-resp .rg-cat-propia.on')).toHaveText('Propia 10');
    // Al volver a abrir el formulario el despliegue arranca plegado.
    await page.evaluate(() => Registros.cerrarForm());
    await page.evaluate(() => Registros.responder('reg_principal'));
    await expect(page.locator('#ov-registro-resp #rg-cat-ver')).toHaveText('Ver todas (10)');
  });

  test('varias categorías: se eligen 2 fijas + 1 propia, se guarda, historial, filtros, resumen por tiempo, registro viejo y recarga', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(120000);
    const SHOTS = 'C:/Users/Tobias/AppData/Local/Temp/claude/5d52610f902b8d2c/0ee1a2f9-6695-4db7-81d3-bffab298c7c8/scratchpad/rg-multicat/';
    await page.setViewportSize({ width: 390, height: 844 });
    await a(page, 11, 2);
    await irAVida(page);
    await antiguar(page);
    const abrir = async () => { await page.evaluate(() => Registros.responder('reg_principal')); await expect(page.locator('#ov-registro-resp.show #rg-cat-otra')).toBeVisible(); };
    const on = page.locator('#ov-registro-resp .fo-cat.on');
    const cats = () => page.evaluate(() => S.registroRespuestas.map((r) => ({ categoria: r.categoria, categorias: r.categorias })));

    // 1) Dos fijas + una propia (Enter la agrega como chip elegido; Enter no guarda el registro).
    await abrir();
    await page.fill('#rg-act', 'Comí, leí y resolví un pendiente');
    await page.locator('#ov-registro-resp .fo-cat[data-cat="estudio"]').click();
    await page.locator('#ov-registro-resp .fo-cat[data-cat="gym"]').click();
    await expect(on).toHaveCount(2);
    await page.fill('#rg-cat-otra', '  Lectura   de   papers  ');
    await expect(on).toHaveCount(2);   // escribir sola no elige: hace falta Enter o +
    await page.press('#rg-cat-otra', 'Enter');
    await expect(on).toHaveCount(3);
    await expect(page.locator('#ov-registro-resp .rg-cat-propia.on')).toHaveText('Lectura de papers');
    await expect(page.locator('#rg-cat-otra')).toHaveValue('');
    await expect(page.locator('#ov-registro-resp.show')).toBeVisible();
    expect(await page.evaluate(() => S.registroRespuestas.length)).toBe(0);
    expect(await sinScrollH(page)).toBe(true);
    await page.screenshot({ path: SHOTS + 'form-390.png' });
    // Tocar una elegida la quita; volver a tocarla la pone.
    await page.locator('#ov-registro-resp .fo-cat[data-cat="gym"]').click();
    await expect(on).toHaveCount(2);
    await page.locator('#ov-registro-resp .fo-cat[data-cat="gym"]').click();
    await expect(on).toHaveCount(3);
    await page.click('#rg-guardar');
    expect(await cats()).toEqual([{ categoria: 'estudio', categorias: ['estudio', 'Lectura de papers', 'gym'] }]);   // orden de elección (gym se quitó y se volvió a poner)

    // 2) Misma propia en otra forma: se agrupa (no duplica); el botón + también agrega.
    await abrir();
    await expect(page.locator('#ov-registro-resp .rg-cat-propia')).toHaveText(['Lectura de papers']);   // sugerida
    await page.locator('#ov-registro-resp .rg-cat-propia').click();
    await page.fill('#rg-cat-otra', 'LECTURA DE PAPERS');
    await page.click('#rg-cat-mas');
    await expect(on).toHaveCount(1);
    expect(await page.evaluate(() => _rgF.cats)).toEqual(['Lectura de papers']);
    await page.fill('#rg-cat-otra', 'x'.repeat(60));
    await page.click('#rg-cat-mas');
    expect(await page.evaluate(() => _rgF.cats.map((c) => c.length))).toEqual([17, 40]);
    await page.locator('#ov-registro-resp .rg-cat-propia.on').last().click();   // la quita: desaparece (no estaba guardada)
    await expect(on).toHaveCount(1);
    await page.fill('#rg-act', 'Más lectura');
    await page.click('#rg-guardar');

    // 3) Lo escrito y no confirmado con + igual entra al guardar.
    await abrir();
    await page.locator('#ov-registro-resp .fo-cat[data-cat="gym"]').click();
    await page.fill('#rg-cat-otra', 'Charla');
    await page.fill('#rg-act', 'Hablé con alguien');
    await page.click('#rg-guardar');

    // Tope: no se pasa de 6.
    await abrir();
    for (const c of ['estudio', 'gym', 'trabajo', 'pantalla', 'social', 'descanso']) await page.locator('#ov-registro-resp .fo-cat[data-cat="' + c + '"]').click();
    await page.fill('#rg-cat-otra', 'Séptima'); await page.press('#rg-cat-otra', 'Enter');
    expect(await page.evaluate(() => _rgF.cats.length)).toBe(6);
    await page.evaluate(() => Registros.cerrarForm());

    // 4) Registro viejo con solo `categoria`: se edita, aparece seleccionada y al guardar escribe ambos campos.
    await page.evaluate(() => { S.registroRespuestas.push({ id: 'old1', registroId: 'reg_principal', fecha: '2026-11-24', hora: '08:05', slot: '', actividad: 'Repaso viejo', categoria: 'estudio', pensamiento: '', energia: null, valAct: 0, valPen: 0, extras: [] }); });
    await page.evaluate(() => Registros.editarRespuesta('old1'));
    await expect(page.locator('#ov-registro-resp.show #rg-cat-otra')).toBeVisible();
    await expect(on).toHaveCount(1);
    await expect(page.locator('#ov-registro-resp .fo-cat[data-cat="estudio"]')).toHaveClass(/on/);
    await page.locator('#ov-registro-resp .fo-cat[data-cat="gym"]').click();
    await page.click('#rg-guardar');
    const old = await page.evaluate(() => S.registroRespuestas.find((r) => r.id === 'old1'));
    expect(old.categoria).toBe('estudio');
    expect(old.categorias).toEqual(['estudio', 'gym']);

    // 5) Historial: todos los chips, filtro por cada categoría, búsqueda y resumen por tiempo.
    await page.evaluate(() => { _rgH.preset = 'hoy'; });
    await page.evaluate(() => Registros.abrirHistorial());
    await expect(page.locator('#ov-registros-hist.show')).toBeVisible();
    const ents = page.locator('#rg-h-res .rg-ent:not(.rg-sin)');
    await expect(ents).toHaveCount(4);
    await expect(ents.filter({ hasText: 'Comí, leí y resolví un pendiente' }).locator('.rg-chip.rg-cat')).toHaveText(['Estudio', 'Lectura de papers', 'Gym']);
    const filtro = async (v) => { await page.selectOption('#rg-h-cat', v); };
    await filtro('estudio'); await expect(ents).toHaveCount(2);
    await filtro('gym'); await expect(ents).toHaveCount(3);
    await filtro('lectura de papers'); await expect(ents).toHaveCount(2);
    await filtro({ label: 'Charla' }); await expect(ents).toHaveCount(1);
    await filtro(''); await expect(ents).toHaveCount(4);
    await page.fill('#rg-h-texto', 'charla'); await expect(ents).toHaveCount(1);
    await page.fill('#rg-h-texto', '');
    const res = page.locator('#rg-h-res .pr-card').first();
    // Desde el 03/12 el reparto es por tiempo, igual dentro de cada respuesta, a pedido del usuario (antes se contaban menciones).
    // El registro principal vale 60 min por aviso: [estudio, Lectura, gym] 20 c/u; [Lectura] 60; [gym, Charla] 30 c/u; [estudio, gym] 30 c/u.
    // Gym 80 min, Lectura 80, Estudio 50, Charla 30 = 240.
    await expect(res.locator('.fo-rep', { hasText: 'Gym' })).toContainText('1 h 20 min · 33%');
    await expect(res.locator('.fo-rep', { hasText: 'Estudio' })).toContainText('50 min · 21%');
    await expect(res.locator('.fo-rep', { hasText: 'Lectura de papers' })).toContainText('1 h 20 min · 33%');
    await expect(res.locator('.fo-rep', { hasText: 'Charla' })).toContainText('30 min · 13%');
    await expect(res).toContainText('El tiempo de cada aviso se reparte entre sus actividades');
    await page.screenshot({ path: SHOTS + 'historial-390.png' });
    await page.evaluate(() => CMOverlay.close('ov-registros-hist'));
    await page.setViewportSize({ width: 1280, height: 800 });
    await abrir();
    await page.locator('#ov-registro-resp .fo-cat[data-cat="estudio"]').click();
    await page.locator('#ov-registro-resp .fo-cat[data-cat="social"]').click();
    await page.screenshot({ path: SHOTS + 'form-1280.png' });
    await page.evaluate(() => Registros.cerrarForm());

    // 6) Recarga real: persiste.
    const antes = await page.evaluate(() => S.registroRespuestas.map((r) => [r.id, r.categoria, r.categorias]));
    await page.evaluate(() => saveState());
    await page.reload();
    await waitForBoot(page); await completeLoginOverlay(page);
    const despues = await page.evaluate(() => S.registroRespuestas.map((r) => [r.id, r.categoria, r.categorias]));
    expect(despues).toEqual(antes);
    expect(despues.find((x) => x[0] === 'old1')[2]).toEqual(['estudio', 'gym']);
    expect(consoleErrors).toEqual([]);
  });
});

// Completar más tarde los horarios que quedaron sin respuesta (pedido 2026-12-07): desde la ventana de Registros
// («Completar horarios vacíos») y desde cada «Sin respuesta» del historial; la respuesta queda en ESE horario.
test.describe('Registros · completar horarios vacíos', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza: el viewport se fija adentro'); });
  for (const ancho of [390, 1280]) test(`completar un horario sin respuesta a ${ancho}`, async ({ cmPage: page, consoleErrors }, testInfo) => {
    await page.setViewportSize({ width: ancho, height: 844 });
    await a(page, 11, 2);
    await irAVida(page);
    await page.evaluate(() => { S.registros.forEach((r) => { r.inicio = '2026-11-24T00:00'; }); });   // solo cuenta desde hoy: 11, 15 y 19
    await a(page, 16, 40);                                                                            // 11:00 y 15:00 ya quedaron sin respuesta
    await page.evaluate(() => Registros.render());
    await expect(page.locator('#rg-completar')).toHaveText('Completar horarios vacíos (2)');
    expect(await sinScrollH(page)).toBe(true);
    await page.click('#rg-completar');
    await expect(page.locator('#ov-registros-hist.show')).toBeVisible();
    const vacios = page.locator('#rg-h-res .rg-sin .rg-completar-h');
    await expect(vacios).toHaveCount(2);
    await page.screenshot({ path: testInfo.outputPath('vacios-' + ancho + '.png') });
    await vacios.first().click();                                                                     // el más nuevo: 15:00
    await expect(page.locator('#ov-registro-resp.show')).toBeVisible();
    await expect(page.locator('#rg-form-host')).toContainText('Completás lo de las 15:00 del mar 24/11');
    await expect(page.locator('#rg-form-host')).toContainText('Energía en ese momento');
    await page.fill('#rg-act', 'Reunión con un cliente');
    await page.click('#rg-guardar');
    const r = await page.evaluate(() => S.registroRespuestas.map((x) => ({ slot: x.slot, act: x.actividad })));
    expect(r).toEqual([{ slot: '2026-11-24T15:00', act: 'Reunión con un cliente' }]);
    await expect(vacios).toHaveCount(1);                                                               // queda solo el de las 11
    await expect(page.locator('#rg-h-res .rg-ent:not(.rg-sin)')).toContainText('Reunión con un cliente');
    await expect(page.locator('#rg-h-res .rg-ent:not(.rg-sin) b').first()).toHaveText('15:00');      // se ve en su horario, no a las 16:40
    await expect(page.locator('#rg-completar')).toHaveText('Completar horarios vacíos (1)');
    expect(consoleErrors).toEqual([]);
  });

  // Solo las últimas 24 h (pedido 2026-12-07): más atrás nadie recuerda qué hacía ni cómo estaba.
  test('solo se completan los horarios de las últimas 24 horas', async ({ cmPage: page, consoleErrors }) => {
    await a(page, 11, 2);
    await irAVida(page);
    await page.evaluate(() => { S.registros.forEach((r) => { r.inicio = '2026-11-23T00:00'; }); });   // ayer 11, 15, 19 y hoy 11, 15
    await a(page, 16, 40);                                                                            // dentro de 24 h: ayer 19, hoy 11 y 15
    await page.evaluate(() => Registros.render());
    await expect(page.locator('#rg-completar')).toHaveText('Completar horarios vacíos (3)');
    await page.click('#rg-completar');
    await expect(page.locator('#ov-registros-hist.show')).toBeVisible();
    await expect(page.locator('#rg-h-res .rg-sin')).toHaveCount(5);                                   // los viejos se ven, pero sin botón
    await expect(page.locator('#rg-h-res .rg-sin .rg-completar-h')).toHaveCount(3);
    await page.evaluate(() => Registros.abrirOcurrencia(S.registros[0].id, '2026-11-23T11:00'));      // forzado: no abre
    await expect(page.locator('#ov-registro-resp.show')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });
});

// Unir categorías (2026-12-10): juntar duplicadas en todas las respuestas, con confirmación, Deshacer, fijas ocultas y recarga real.
// Datos inventados; no toca nada fuera de registroRespuestas y registros.
test.describe('Registros · unir categorías', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza: el viewport se fija adentro'); });
  const SHOTS = 'C:/Users/Tobias/AppData/Local/Temp/claude/5d52610f902b8d2c/0ee1a2f9-6695-4db7-81d3-bffab298c7c8/scratchpad/rg-unir/';
  const mk = (id, cats, extra) => Object.assign({ id, registroId: 'reg_principal', fecha: '2026-11-23', hora: '09:00', slot: '', actividad: 'Prueba ' + id, categoria: cats[0], categorias: cats, pensamiento: '', energia: null, valAct: 0, valPen: 0, extras: [] }, extra || {});
  const sembrar = (page) => page.evaluate((rs) => { S.registroRespuestas = rs; saveState(); }, [
    mk('a1', ['Rezar']), mk('a2', ['Oración']), mk('a3', ['Meditar', 'gym']), mk('a4', ['Rezar', 'Oración']),
    mk('a5', ['social', 'gym']), mk('a6', ['Hijas']), mk('a7', ['Gatas', 'Hijas']),
    mk('a8', ['Planificación']), mk('a9', ['Planificación', 'estudio']), mk('b1', ['planificacion', 'Planeación']),
    mk('b2', ['Rezar', 'Oración', 'gym'], { minutos: { rezar: 10, oracion: 20, gym: 5 } }),
    { id: 'old', registroId: 'reg_principal', fecha: '2026-11-23', hora: '10:00', slot: '', actividad: 'viejo', categoria: 'Meditar', pensamiento: '', energia: null, valAct: 0, valPen: 0, extras: [] },
  ]);
  const abrir = async (page) => {
    await a(page, 11, 2); await irAVida(page); await antiguar(page); await sembrar(page);
    await page.evaluate(() => Registros.responder('reg_principal'));
    await expect(page.locator('#ov-registro-resp.show #rg-cat-otra')).toBeVisible();
    await page.click('#rg-unir-abrir');
    await expect(page.locator('#rg-unir')).toBeVisible();
  };
  const marcar = async (page, ...ks) => { for (const k of ks) await page.locator('.rg-unir-ck[data-k="' + k + '"]').check(); };
  const unir = async (page, nombre) => {
    await page.fill('#rg-unir-nombre', nombre);
    await page.click('#rg-unir-pedir');
    await expect(page.locator('#rg-unir-res')).toContainText('Vas a pasar');
  };
  const cats = (page) => page.evaluate(() => Object.fromEntries(S.registroRespuestas.map((r) => [r.id, r.categorias])));
  const resto = (page) => page.evaluate(() => { const o = JSON.parse(JSON.stringify(S)); delete o.registroRespuestas; delete o.registros; return JSON.stringify(o); });

  test('une 2 propias en una existente: confirma, migra todo sin repetir, deshace exacto y sobrevive a la recarga', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    const respAntes = await page.evaluate(() => JSON.stringify(S.registroRespuestas)), regsAntes = await page.evaluate(() => JSON.stringify(S.registros)), restoAntes = await resto(page);
    await page.locator('#rg-unir').scrollIntoViewIfNeeded();
    await marcar(page, 'rezar', 'meditar');
    await page.fill('#rg-unir-nombre', 'oración');
    await expect(page.locator('#rg-unir-res')).toContainText('Vas a pasar 5 respuestas de [Rezar, Meditar] a [Oración].');
    await page.locator('.rg-unir-f.on').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOTS + 'panel-390.png' });
    await page.click('#rg-unir-pedir');
    await expect(page.locator('#rg-unir-res')).toContainText('Después podés deshacerlo');
    await page.screenshot({ path: SHOTS + 'confirmar-390.png' });
    await page.click('#rg-unir-ok');
    const c = await cats(page);
    expect(c.a1).toEqual(['Oración']);
    expect(c.a3).toEqual(['Oración', 'gym']);
    expect(c.a4).toEqual(['Oración']);   // tenía las dos: queda una sola
    expect(c.a2).toEqual(['Oración']);
    expect(c.b2).toEqual(['Oración', 'gym']);
    expect(await page.evaluate(() => S.registroRespuestas.find((r) => r.id === 'b2').minutos)).toEqual({ oracion: 30, gym: 5 });
    const old = await page.evaluate(() => S.registroRespuestas.find((r) => r.id === 'old'));
    expect(old.categorias).toEqual(['Oración']); expect(old.categoria).toBe('Oración');
    expect(await page.evaluate(() => S.registroRespuestas.every((r) => r.categoria === r.categorias[0]))).toBe(true);
    expect(await resto(page)).toBe(restoAntes);
    await expect(page.locator('#rg-unir')).toHaveCount(0);
    // Aviso con Deshacer: restaura exactamente.
    const deshacer = page.locator('#toast .rg-unir-undo');
    await expect(deshacer).toBeVisible();
    await page.screenshot({ path: SHOTS + 'aviso-390.png' });
    await deshacer.click();
    expect(await page.evaluate(() => JSON.stringify(S.registroRespuestas))).toBe(respAntes);
    expect(await page.evaluate(() => JSON.stringify(S.registros))).toBe(regsAntes);
    expect(await resto(page)).toBe(restoAntes);
    // Otra vez y recarga real.
    await page.click('#rg-unir-abrir');
    await marcar(page, 'rezar', 'meditar'); await unir(page, 'Oración'); await page.click('#rg-unir-ok');
    const luego = await cats(page);
    await page.evaluate(() => saveState());
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    expect(await cats(page)).toEqual(luego);
    expect(consoleErrors).toEqual([]);
  });

  test('con un nombre nuevo: Hijas + Gatas -> «Hijas y gatas», conserva el orden de la primera aparición', async ({ cmPage: page }) => {
    await abrir(page);
    await marcar(page, 'hijas', 'gatas'); await unir(page, 'Hijas y gatas');
    await expect(page.locator('#rg-unir-res')).toContainText('Vas a pasar 2 respuestas de [Hijas, Gatas] a [Hijas y gatas].');
    await page.click('#rg-unir-ok');
    const c = await cats(page);
    expect(c.a6).toEqual(['Hijas y gatas']); expect(c.a7).toEqual(['Hijas y gatas']);
    await expect(page.locator('#ov-registro-resp .rg-cat-propia[data-propia="hijas y gatas"]')).toHaveCount(1);
    await expect(page.locator('#ov-registro-resp .rg-cat-propia[data-propia="hijas"]')).toHaveCount(0);
  });

  test('variantes de mayúsculas y tildes se unen y usan la forma ya existente', async ({ cmPage: page }) => {
    await abrir(page);
    await expect(page.locator('.rg-unir-f', { hasText: 'Planificación' })).toHaveCount(1);   // planificacion y Planificación son una sola fila
    await marcar(page, 'planificacion', 'planeacion'); await unir(page, 'PLANIFICACIÓN');
    await page.click('#rg-unir-ok');
    const c = await cats(page);
    expect(c.a8).toEqual(['Planificación']); expect(c.a9).toEqual(['Planificación', 'estudio']); expect(c.b1).toEqual(['Planificación']);
  });

  test('una fija absorbida por una propia se oculta, sus respuestas migran, se puede mostrar de nuevo y Deshacer la vuelve', async ({ cmPage: page }) => {
    await abrir(page);
    const chip = page.locator('#ov-registro-resp .fo-cat[data-cat="social"]');
    await expect(chip).toHaveCount(1);
    await marcar(page, 'social', 'hijas'); await unir(page, 'Hijas');
    await expect(page.locator('#rg-unir-res')).toContainText('a [Hijas].');
    await page.click('#rg-unir-ok');
    expect((await cats(page)).a5).toEqual(['Hijas', 'gym']);
    expect(await page.evaluate(() => S.registros.find((r) => r.id === 'reg_principal').catOcultas)).toEqual(['social']);
    await expect(chip).toHaveCount(0);
    await expect(page.locator('#ov-registro-resp .fo-cat[data-cat="gym"]')).toHaveCount(1);
    // Se puede volver a mostrar.
    await page.click('#rg-unir-abrir');
    await page.click('#rg-unir-mostrar');
    await expect(chip).toHaveCount(1);
    expect(await page.evaluate(() => 'catOcultas' in S.registros.find((r) => r.id === 'reg_principal'))).toBe(false);
    // Deshacer devuelve las respuestas; la fija ya está visible (se había mostrado a mano antes).
    await page.locator('#toast .rg-unir-undo').click().catch(() => {});
    expect((await cats(page)).a5).toEqual(['social', 'gym']);
    expect(await page.evaluate(() => 'catOcultas' in S.registros.find((r) => r.id === 'reg_principal'))).toBe(false);
  });

  test('Deshacer devuelve también la fija oculta', async ({ cmPage: page }) => {
    await abrir(page);
    await marcar(page, 'social', 'hijas'); await unir(page, 'Hijas'); await page.click('#rg-unir-ok');
    await expect(page.locator('#ov-registro-resp .fo-cat[data-cat="social"]')).toHaveCount(0);
    await page.locator('#toast .rg-unir-undo').click();
    await expect(page.locator('#ov-registro-resp .fo-cat[data-cat="social"]')).toHaveCount(1);
    expect(await page.evaluate(() => 'catOcultas' in S.registros.find((r) => r.id === 'reg_principal'))).toBe(false);
    expect((await cats(page)).a5).toEqual(['social', 'gym']);
  });

  test('pide 2 o más y un nombre; sin eso no deja unir. Panel a 1280', async ({ cmPage: page }) => {
    await abrir(page);
    await expect(page.locator('#rg-unir-pedir')).toBeDisabled();
    await marcar(page, 'rezar');
    await page.fill('#rg-unir-nombre', 'Oración');
    await expect(page.locator('#rg-unir-pedir')).toBeDisabled();
    await marcar(page, 'meditar');
    await expect(page.locator('#rg-unir-pedir')).toBeEnabled();
    await page.fill('#rg-unir-nombre', '');
    await expect(page.locator('#rg-unir-pedir')).toBeDisabled();
    await page.setViewportSize({ width: 1280, height: 800 });
    await marcar(page, 'rezar', 'meditar');
    await page.fill('#rg-unir-nombre', 'Oración');
    await page.locator('#rg-unir').scrollIntoViewIfNeeded();
    await page.locator('.rg-unir-f.on').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOTS + 'panel-1280.png' });
    expect(await page.evaluate(() => S.registroRespuestas.filter((r) => (r.categorias || [r.categoria]).includes('Meditar')).length)).toBe(2);   // nada cambió
  });
  test('¿En qué estuviste pensando? no tiene tope de 300: se guarda completo, sobrevive a la recarga y se ve entero sin scroll interno', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(120000);
    const largo = Array.from({ length: 60 }, (_, i) => 'idea' + String(i).padStart(2, '0') + ' sobre algo').join(', ').slice(0, 600);
    expect(largo.length).toBe(600);
    await page.setViewportSize({ width: 390, height: 844 });
    await a(page, 11, 2); await irAVida(page); await antiguar(page);
    await page.evaluate(() => Registros.responder('reg_principal'));
    await expect(page.locator('#ov-registro-resp.show #rg-pen')).toBeVisible();
    expect(await page.locator('#rg-pen').getAttribute('maxlength')).toBeNull();
    await page.fill('#rg-act', 'Prueba de texto largo'); await page.fill('#rg-pen', largo);
    await page.click('#rg-guardar');
    const guardado = await page.evaluate(() => S.registroRespuestas.filter((r) => r.actividad === 'Prueba de texto largo').map((r) => r.pensamiento));
    expect(guardado).toEqual([largo]);
    await page.evaluate(() => saveState());
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(() => { Registros.cerrarForm(); const r = S.registroRespuestas.find((x) => x.actividad === 'Prueba de texto largo'); Registros.editarRespuesta(r.id); });
      const pen = page.locator('#ov-registro-resp.show #rg-pen');
      await expect(pen).toHaveValue(largo);
      await expect.poll(() => pen.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(3);   // sin scroll interno
      await pen.scrollIntoViewIfNeeded();
      await page.screenshot({ path: SHOTS + 'pensando-' + w + '.png' });
      expect(await sinScrollH(page)).toBe(true);
    }
    expect(consoleErrors).toEqual([]);
  });
  test('una ficha «Según tu día» no vuelve a sumar una fija oculta', async ({ cmPage: page }) => {
    test.setTimeout(120000);
    await abrir(page);
    await page.evaluate(() => { S.pomodoroHistory = [{ ts: new Date(2026, 10, 24, 10, 50).getTime(), minutes: 25, materia: 'Materia de prueba' }]; });
    await page.evaluate(() => { Registros.cerrarForm(); Registros.responder('reg_principal'); });
    const ficha = page.locator('#ov-registro-resp .rg-ficha-pom');
    await expect(ficha).toHaveCount(1);
    await ficha.click();   // control: visible, la ficha sí suma estudio
    expect(await page.evaluate(() => _rgF.cats)).toContain('estudio');
    await page.evaluate(() => { Registros.cerrarForm(); Registros.responder('reg_principal'); });
    await page.click('#rg-unir-abrir'); await marcar(page, 'estudio', 'rezar'); await unir(page, 'Rezar'); await page.click('#rg-unir-ok');
    expect(await page.evaluate(() => S.registros.find((r) => r.id === 'reg_principal').catOcultas)).toEqual(['estudio']);
    await page.evaluate(() => { Registros.cerrarForm(); Registros.responder('reg_principal'); });
    await expect(page.locator('#ov-registro-resp .rg-ficha-pom')).toHaveCount(1);
    await page.locator('#ov-registro-resp .rg-ficha-pom').click();
    expect(await page.evaluate(() => _rgF.cats)).not.toContain('estudio');
    await expect(page.locator('#ov-registro-resp .fo-cat[data-cat="estudio"]')).toHaveCount(0);
    expect(await page.evaluate(() => _rgF.actividad)).toContain('Materia de prueba');   // el resto de la ficha sí se aplica
  });
  test('la unión no cambia el total de minutos de una respuesta que queda con una sola categoría', async ({ cmPage: page }) => {
    test.setTimeout(120000);
    await a(page, 11, 2); await irAVida(page); await antiguar(page);
    await page.evaluate((rs) => { S.registroRespuestas = rs; saveState(); }, [
      mk('m1', ['Rezar', 'Oración'], { intervalo: 60, minutos: { rezar: 10, oracion: 20 } }),
      mk('m2', ['Rezar', 'Oración', 'social'], { intervalo: 60, minutos: { rezar: 10, oracion: 20, social: 5 } }),
      mk('m3', ['Rezar', 'Oración'], { intervalo: 60 }),
      mk('m4', ['Rezar', 'Oración'], { intervalo: 60, minutos: { rezar: 30, oracion: 40 } }),
      mk('m5', ['Rezar', 'Oración'], { intervalo: 60, minutos: { rezar: 10 } }),
    ]);
    await page.evaluate(() => Registros.responder('reg_principal'));
    await expect(page.locator('#ov-registro-resp.show #rg-cat-otra')).toBeVisible();
    await page.click('#rg-unir-abrir'); await marcar(page, 'rezar', 'oracion', 'social'); await unir(page, 'Oración'); await page.click('#rg-unir-ok');
    const r = await page.evaluate(() => Object.fromEntries(S.registroRespuestas.map((x) => [x.id, { cats: x.categorias, min: x.minutos, total: _rgTotalPesos(x) }])));
    expect(r.m1).toEqual({ cats: ['Oración'], min: { oracion: 30 }, total: 30 });
    expect(r.m2).toEqual({ cats: ['Oración'], min: { oracion: 35 }, total: 35 });
    expect(r.m3).toEqual({ cats: ['Oración'], min: undefined, total: 60 });   // sin minutos cargados: no tenían la clave y queda el intervalo
    expect(r.m4.min).toEqual({}); expect(r.m4.total).toBe(60);   // suma 70 >= 60
    expect(r.m5.min).toEqual({}); expect(r.m5.total).toBe(60);   // había una categoría sin minutos: el total era el intervalo
    // Deshacer devuelve los minutos originales.
    await page.locator('#toast .rg-unir-undo').click();
    expect(await page.evaluate(() => S.registroRespuestas.find((x) => x.id === 'm1').minutos)).toEqual({ rezar: 10, oracion: 20 });
  });
  test('con otras categorías que quedan, cada una conserva su peso: A:10 + B y C sin minutos -> X 35 y C 25; sin minutos -> X 40 y C 20', async ({ cmPage: page }) => {
    test.setTimeout(120000);
    await a(page, 11, 2); await irAVida(page); await antiguar(page);
    await page.evaluate((rs) => { S.registroRespuestas = rs; saveState(); }, [
      mk('p1', ['Alfa', 'Beta', 'Gamma'], { intervalo: 60, minutos: { alfa: 10 } }),
      mk('p2', ['Alfa', 'Beta', 'Gamma'], { intervalo: 60 }),
      mk('p3', ['Alfa', 'Gamma'], { intervalo: 60, minutos: { alfa: 10 } }),   // un solo origen: renombre, no materializa
      mk('p4', ['Alfa', 'Beta', 'Gamma'], { intervalo: 60, minutos: { alfa: 10, beta: 20, gamma: 5 } }),
    ]);
    const pesos = () => page.evaluate(() => Object.fromEntries(S.registroRespuestas.map((x) => [x.id, Object.fromEntries(rgPesosResp(x).map((p) => [p.cn, Math.round(p.min)]))])));
    const antes = await pesos(); const dump = await page.evaluate(() => JSON.stringify(S.registroRespuestas));
    expect(antes.p1).toEqual({ Alfa: 10, Beta: 25, Gamma: 25 });
    await page.evaluate(() => Registros.responder('reg_principal'));
    await expect(page.locator('#ov-registro-resp.show #rg-cat-otra')).toBeVisible();
    await page.click('#rg-unir-abrir'); await marcar(page, 'alfa', 'beta'); await unir(page, 'Equis'); await page.click('#rg-unir-ok');
    const d = await pesos();
    expect(d.p1).toEqual({ Equis: 35, Gamma: 25 });
    expect(d.p2).toEqual({ Equis: 40, Gamma: 20 });
    expect(d.p4).toEqual({ Equis: 30, Gamma: 5 });
    expect(d.p3).toEqual({ Equis: 10, Gamma: 50 });   // solo Alfa estaba: se renombra, el reparto no se toca
    expect(await page.evaluate(() => S.registroRespuestas.find((x) => x.id === 'p3').minutos)).toEqual({ equis: 10 });
    expect(await page.evaluate(() => S.registroRespuestas.find((x) => x.id === 'p1').minutos)).toEqual({ equis: 35 });
    await page.locator('#toast .rg-unir-undo').click();
    expect(await page.evaluate(() => JSON.stringify(S.registroRespuestas))).toBe(dump);
    expect(await pesos()).toEqual(antes);
  });
});
