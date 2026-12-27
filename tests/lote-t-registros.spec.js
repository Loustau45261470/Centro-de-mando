// Lote T: fallas entre dos equipos en Registros, el aviso del disparador de avisos y el Modo juego. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { llega, avisos, dichos } = require('./support/lote-j');

const SLOT = '2026-12-27T11:00';
const R1 = { id: 'r1', registroId: 'reg_principal', fecha: '2026-12-27', hora: '11:05', slot: SLOT, actividad: 'estudiar', categoria: 'estudio', categorias: ['estudio'], minutos: {}, pensamiento: 'viejo', energia: 2, valAct: 0, valPen: 0, extras: [] };
async function sembrar(page, respuestas) {
  await page.clock.setFixedTime(new Date(2026, 11, 27, 12, 0));
  await page.evaluate((rs) => {
    S.registros = [{ id: 'reg_principal', nombre: 'Chequeo', principal: true, dias: [0, 1, 2, 3, 4, 5, 6], preguntas: [], inicio: '2026-12-01T00:00', pausado: false, pausadoDesde: '', frecuencia: { tipo: 'horas', horas: ['11:00'] } }];
    S.registroRespuestas = rs; S.aprendizajes = [];
  }, respuestas);
  await avisos(page);
}
const resp = (page) => page.evaluate(() => S.registroRespuestas);
const aprs = (page) => page.evaluate(() => S.aprendizajes);

test('corregir: guardar no pisa el pensamiento, el pulgar ni el «qué hago» que cargó el otro equipo', async ({ cmPage: page }) => {
  await sembrar(page, [R1]);
  await page.evaluate(() => Registros.editarRespuesta('r1'));
  await llega(page, (o) => {
    Object.assign(o.registroRespuestas[0], { pensamiento: 'nuevo del telefono', valPen: 1, valAct: -1 });
    o.aprendizajes = [{ id: 'a1', fecha: '2026-12-27', registroId: 'reg_principal', respuestaId: 'r1', sobre: 'actividad', contexto: 'estudiar', etiquetas: ['celular'], queHago: 'apagar el celular', principioId: '' }];
  });
  await page.locator('#ov-registro-resp [data-en="5"]').click();
  await page.locator('#rg-guardar').click();
  expect((await resp(page))[0]).toMatchObject({ actividad: 'estudiar', pensamiento: 'nuevo del telefono', valPen: 1, valAct: -1, energia: 5 });
  expect(await aprs(page)).toMatchObject([{ id: 'a1', queHago: 'apagar el celular', etiquetas: ['celular'] }]);
});

test('aviso pendiente: si la respuesta llegó del otro equipo, se le suma lo escrito acá en vez de reemplazarla', async ({ cmPage: page }) => {
  await sembrar(page, []);
  await page.evaluate((s) => Registros.abrirOcurrencia('reg_principal', s), SLOT);
  await llega(page, (o, r) => { o.registroRespuestas = [r]; }, R1);
  await page.locator('#rg-act').fill('algo corto');
  await page.locator('#rg-guardar').click();
  const r = await resp(page);
  expect(r).toHaveLength(1);
  expect(r[0]).toMatchObject({ id: 'r1', actividad: 'algo corto', categorias: ['estudio'], pensamiento: 'viejo', energia: 2 });
});

test('mismo dato tocado en los dos: vale lo que muestra la ventana donde se apretó Guardar', async ({ cmPage: page }) => {
  await sembrar(page, [R1]);
  await page.evaluate(() => Registros.editarRespuesta('r1'));
  await llega(page, (o) => { Object.assign(o.registroRespuestas[0], { actividad: 'del telefono', pensamiento: 'del telefono', valPen: -1 }); });
  await page.locator('#rg-act').fill('de la compu');
  await page.locator('#ov-registro-resp [data-th="pensamiento"][data-v="1"]').click();
  await page.locator('#rg-guardar').click();
  expect((await resp(page))[0]).toMatchObject({ actividad: 'de la compu', pensamiento: 'del telefono', valPen: 1, valAct: 0 });
});

test('la nota escrita bajo un 👎 no se pierde si el otro equipo cambió el pulgar; el pulgar queda como lo dejó él', async ({ cmPage: page }) => {
  await sembrar(page, [Object.assign({}, R1, { valAct: -1 })]);
  await page.evaluate(() => Registros.editarRespuesta('r1'));
  await llega(page, (o) => { o.registroRespuestas[0].valAct = 1; });
  await page.locator('#rg-qh-actividad').fill('salir a caminar');
  await page.locator('#rg-guardar').click();
  expect((await resp(page))[0].valAct).toBe(1);
  expect(await aprs(page)).toMatchObject([{ queHago: 'salir a caminar' }]);
});

test('sacar el 👎 acá sigue borrando su «qué hago»', async ({ cmPage: page }) => {
  await sembrar(page, [R1]);
  await page.evaluate(() => Registros.editarRespuesta('r1'));
  await page.locator('#ov-registro-resp [data-th="actividad"][data-v="-1"]').click();
  await page.locator('#rg-qh-actividad').fill('apagar el celular');
  await page.locator('#rg-guardar').click();
  expect(await aprs(page)).toHaveLength(1);
  await page.evaluate(() => Registros.editarRespuesta('r1'));
  await page.locator('#ov-registro-resp [data-th="actividad"][data-v="-1"]').click();
  await page.locator('#rg-guardar').click();
  expect((await resp(page))[0].valAct).toBe(0);
  expect(await aprs(page)).toHaveLength(0);
});

test('unir categorías con la ventana abierta no cuenta como haber tocado las de la respuesta', async ({ cmPage: page }) => {
  await sembrar(page, [R1, Object.assign({}, R1, { id: 'r2', slot: '2026-12-26T11:00', fecha: '2026-12-26', categoria: 'trabajo', categorias: ['trabajo'] })]);
  await page.evaluate(() => { Registros.editarRespuesta('r1'); Registros.unirAbrir(); Registros.unirSel('estudio'); Registros.unirSel('trabajo'); Registros.unirNombre('Foco'); Registros.unirPedir(); Registros.unirConfirmar(); });
  await llega(page, (o) => { Object.assign(o.registroRespuestas[0], { categoria: 'Lectura', categorias: ['Lectura'] }); });
  await page.locator('#ov-registro-resp [data-en="4"]').click();
  await page.locator('#rg-guardar').click();
  expect((await resp(page))[0]).toMatchObject({ categorias: ['Lectura'], energia: 4 });
});

// El disparador de avisos anota 401/403 cuando vence su clave; la app lo lee en GET /push/salud.
async function salud(page, status) {
  await page.evaluate(async (st) => {
    window._pushWorkerToken = async () => 'falso';
    window.fetch = async () => ({ ok: true, json: async () => ({ muertos: [], fallos: [], cron: { at: 1, status: st } }) });
    await _pushWorkerEndpointMuerto('https://push.invalido/x');
  }, status);
}

test('clave vencida del disparador: aparece el aviso, se queda con lo que llegue de la nube y se va cuando se arregla', async ({ cmPage: page }) => {
  const b = page.locator('#pushdead-banner');
  await salud(page, 204);
  await expect(b).toHaveCount(0);
  for (const status of [401, 403]) {
    await salud(page, status);
    await expect(b).toContainText('venció la clave');
    await salud(page, 500);                 // una falla pasajera no dice que se haya arreglado
    await expect(b).toContainText('venció la clave');
    await salud(page, 204);
    await expect(b).toHaveCount(0);
  }
});

test('clave vencida: no tapa el aviso de un dispositivo caído, vuelve al resolverse, y se puede ocultar', async ({ cmPage: page }) => {
  const b = page.locator('#pushdead-banner');
  await salud(page, 401);
  await page.evaluate(() => _pushAvisoPintar({ at: 'x', code: 410 }, null));
  await expect(b).toContainText('dejaron de llegar');
  await page.evaluate(() => _pushAvisoPintar(null, null));
  await expect(b).toHaveCount(1);
  await expect(b).toContainText('venció la clave');
  await b.click();
  await expect(b).toHaveCount(0);
  await salud(page, 401);
  await expect(b).toHaveCount(0);           // ocultado en esta sesión
});

test('al volver a la app se vuelve a mirar el disparador, sin depender de los permisos de este equipo', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    window._pushWorkerToken = async () => 'falso';
    window.fetch = async () => ({ ok: true, json: async () => ({ muertos: [], fallos: [], cron: { at: 1, status: 401 } }) });
    if (typeof _pushCronAt !== 'undefined') _pushCronAt = 0;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#pushdead-banner')).toContainText('venció la clave');
});

test('deshacer la unión de categorías no pisa lo que el otro equipo cambió después', async ({ cmPage: page }) => {
  await sembrar(page, [R1, Object.assign({}, R1, { id: 'r2', slot: '2026-12-26T11:00', fecha: '2026-12-26', categoria: 'trabajo', categorias: ['trabajo'] })]);
  await page.evaluate(() => { Registros.abrirOcurrencia('reg_principal', '2026-12-27T11:00'); Registros.unirAbrir(); Registros.unirSel('estudio'); Registros.unirSel('trabajo'); Registros.unirNombre('Foco'); Registros.unirPedir(); Registros.unirConfirmar(); });
  const ocultasAcá = await page.evaluate(() => S.registros[0].catOcultas.slice());
  expect(ocultasAcá.sort()).toEqual(['estudio', 'trabajo']);
  // El otro equipo corrige la primera respuesta y oculta otra categoría más.
  await llega(page, (o) => {
    Object.assign(o.registroRespuestas[0], { categoria: 'Lectura', categorias: ['Lectura'] });
    o.registros[0].catOcultas = o.registros[0].catOcultas.concat('social');
  });
  await page.evaluate(() => Registros.unirDeshacer());
  expect((await resp(page)).map((r) => r.categorias)).toEqual([['Lectura'], ['trabajo']]);
  expect(await page.evaluate(() => S.registros[0].catOcultas)).toEqual(['social']);
});

test('modo juego: pasada la medianoche, la casilla marca el día que la pantalla está mostrando', async ({ cmPage: page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 27, 23, 59));
  await page.evaluate(() => openGameMode());
  await expect.poll(() => page.evaluate(() => localStorage.getItem('_gmPending')), { timeout: 10000 }).toBeNull();
  const casilla = page.locator('#tab-game input[onchange*="\'mision\'"]');
  await expect(casilla).not.toBeChecked();
  await page.clock.setFixedTime(new Date(2026, 11, 28, 0, 1));
  await casilla.click();
  const log = await page.evaluate(() => GM.espiritu_vinculos_log);
  expect((log['2026-12-27'] || {}).mision).toBe(true);
  expect((log['2026-12-28'] || {}).mision).toBeUndefined();
});
