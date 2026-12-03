// Registros: minutos por categoría dentro de una respuesta (registros.js). Si en una hora hiciste 3 cosas y dos ocuparon 55 min y la otra 5,
// el resumen ya no reparte el tiempo en partes iguales. Datos de ejemplo inventados; 2026-11-24 es martes.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');

const R = require(path.join(path.resolve(__dirname, '..'), 'registros.js'));
const OUT = process.env.RG_MIN_SHOTS || '';   // carpeta opcional para las capturas

const reg = (extra) => Object.assign({ id: 'r1', nombre: 'Chequeo', frecuencia: { tipo: 'cada', cada: 60, unidad: 'min' }, desde: '09:00', hasta: '18:00', dias: [0, 1, 2, 3, 4, 5, 6], inicio: '2026-11-01T00:00', pausado: false, pausadoDesde: '', preguntas: [] }, extra || {});
const resp = (o) => Object.assign({ id: 'a' + Math.random(), registroId: 'r1', fecha: '2026-11-24', hora: '09:03', slot: '2026-11-24T09:00', actividad: '', categoria: '', pensamiento: '', energia: null, valAct: 0, valPen: 0, extras: [] }, o);
const resumen = (rs, regs) => R.rgResumen(R.rgEntradas({ foco: { config: { horas: [] } }, registros: regs || [reg()], registroRespuestas: rs }, '2026-11-24', '2026-11-24', ''));
const pcts = (res) => res.categorias.map((c) => [c.id, c.pct]);

test.describe('registros: minutos por categoría (cálculo)', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });

  test('60 min con A=30, B=25, C=5: 50 % / 42 % / 8 %', () => {
    const res = resumen([resp({ categorias: ['estudio', 'gym', 'trabajo'], categoria: 'estudio', minutos: { estudio: 30, gym: 25, trabajo: 5 } })]);
    expect(pcts(res)).toEqual([['estudio', 50], ['gym', 42], ['trabajo', 8]]);
    expect(res.categorias.map((c) => c.minutos)).toEqual([30, 25, 5]);
    expect(res.categorias.reduce((s, c) => s + c.pct, 0)).toBe(100);
  });

  test('sin minutos cargados: cada respuesta vale su intervalo, repartido en partes iguales entre sus categorías (no por menciones)', () => {
    const rs = [
      resp({ id: 'a', slot: '2026-11-24T09:00', categoria: 'estudio', categorias: ['estudio', 'gym'] }),
      resp({ id: 'b', slot: '2026-11-24T10:00', categoria: 'Charla', categorias: ['Charla', 'estudio'] }),
      resp({ id: 'c', slot: '2026-11-24T11:00', categoria: 'gym' }),
    ];
    const res = resumen(rs);   // registro de 60 min: estudio 30+30=60, gym 30+60=90, Charla 30; total 180
    expect(res.categorias.map((c) => [c.id, c.n, c.minutos, c.pct])).toEqual([['gym', 2, 90, 50], ['estudio', 2, 60, 33], ['Charla', 1, 30, 17]]);
    // Un valor de minutos inválido se ignora: da lo mismo que sin minutos.
    const basura = resumen(rs.map((r) => Object.assign({}, r, { minutos: { estudio: 'x', gym: -3, Charla: 1.5 } })));
    expect(basura.categorias).toEqual(res.categorias);
  });

  test('con un registro de horas fijas el intervalo vale 60 y uno de 2 h vale 120', () => {
    expect(R.rgIntervaloMin(reg({ frecuencia: { tipo: 'horas', horas: ['11:00', '15:00'] } }))).toBe(60);
    expect(R.rgIntervaloMin(reg({ frecuencia: { tipo: 'cada', cada: 2, unidad: 'h' } }))).toBe(120);
    expect(R.rgIntervaloMin(null)).toBe(60);
  });

  test('mixto: A=50 cargado, B y C vacíos en 60 min: ~83 / 8 / 8', () => {
    const res = resumen([resp({ categorias: ['estudio', 'gym', 'trabajo'], categoria: 'estudio', minutos: { estudio: 50 } })]);
    expect(pcts(res)).toEqual([['estudio', 83], ['gym', 8], ['trabajo', 8]]);
    expect(res.categorias.map((c) => c.minutos)).toEqual([50, 5, 5]);
  });

  test('todas con minutos se usan tal cual aunque no sumen el intervalo; el intervalo del registro (30 min) pesa', () => {
    const res = resumen([
      resp({ id: 'a', slot: '2026-11-24T09:00', categorias: ['estudio', 'gym'], categoria: 'estudio', minutos: { estudio: 10, gym: 10 } }),   // suman 20 de 60: se respetan
      resp({ id: 'b', slot: '2026-11-24T10:00', categorias: ['estudio'], categoria: 'estudio' }),                                           // sin minutos: 60 enteros
    ], [reg()]);
    expect(res.categorias.map((c) => [c.id, c.minutos])).toEqual([['estudio', 70], ['gym', 10]]);
    const media = resumen([resp({ categorias: ['estudio', 'gym'], categoria: 'estudio', minutos: { estudio: 10 } })], [reg({ frecuencia: { tipo: 'cada', cada: 30, unidad: 'min' } })]);
    expect(media.categorias.map((c) => [c.id, c.minutos])).toEqual([['gym', 20], ['estudio', 10]]);   // 30 - 10 = 20 para la que quedó vacía
  });

  test('rgMinutosDe ignora lo que no es una categoría de la respuesta o no es entero >= 0', () => {
    const e = { categorias: ['estudio', 'Lectura libre'], minutos: { estudio: '15', lecturalibre: 0, 'lectura libre': 7, gym: 9 } };
    expect(R.rgMinutosDe(e)).toEqual({ estudio: 15, 'lectura libre': 7 });
    expect(R.rgMinutosDe({ categoria: 'gym' })).toEqual({});
  });
});

test.describe('registros: minutos por categoría (formulario)', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza: el viewport se fija adentro'); });

  test('aparece con 2+ categorías, se guarda en la respuesta y se ve al editar', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 390, height: 1100 });
    await page.clock.setFixedTime(new Date(2026, 10, 24, 11, 2));
    await page.evaluate(() => { S.registros.forEach((r) => { r.inicio = '2026-11-01T00:00'; }); Registros.abrirOcurrencia('reg_principal', '2026-11-24T11:00'); });
    await expect(page.locator('#ov-registro-resp.show #rg-act')).toBeVisible();
    const cat = (c) => page.locator('#ov-registro-resp [data-cat="' + c + '"]');
    const inputs = page.locator('#ov-registro-resp .rg-min-in');

    // Con una sola categoría no aparece nada nuevo.
    await cat('estudio').click();
    await expect(inputs).toHaveCount(0);
    await expect(page.locator('#rg-mins')).toHaveCount(0);

    // Con 3: un campo por categoría, todos a la derecha de su nombre.
    await cat('gym').click(); await cat('trabajo').click();
    await expect(inputs).toHaveCount(3);
    await expect(inputs.first()).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('#ov-registro-resp .rg-min-u')).toHaveText(['min', 'min', 'min']);
    // Dejar uno vacío = sin dato; no numérico se descarta; lo tipeado sobrevive a un redibujado (tocar otra categoría y volver).
    await inputs.nth(0).fill('30'); await inputs.nth(1).fill('25'); await inputs.nth(2).fill('abc');
    await cat('social').click(); await cat('social').click();
    await expect(inputs).toHaveCount(3);
    await expect(inputs.nth(0)).toHaveValue('30');
    await expect(inputs.nth(2)).toHaveValue('');
    await inputs.nth(2).fill('5');
    for (const vp of [{ width: 390, height: 1100 }, { width: 1280, height: 1000 }]) {
      await page.setViewportSize(vp);
      const geo = await page.evaluate(() => Array.from(document.querySelectorAll('#ov-registro-resp .rg-min')).map((l) => {
        const n = l.querySelector('.rg-min-n').getBoundingClientRect(), i = l.querySelector('.rg-min-in').getBoundingClientRect(), c = l.getBoundingClientRect();
        const u = l.querySelector('.rg-min-u').getBoundingClientRect();
        return { derecha: i.left >= n.right - 1, pegado: Math.abs(c.right - u.right) <= 2 && u.left >= i.right - 1, dentro: i.right <= window.innerWidth && i.left >= 0 };
      }));
      expect(geo).toHaveLength(3);
      geo.forEach((g) => expect(g).toEqual({ derecha: true, pegado: true, dentro: true }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (OUT) await page.screenshot({ path: path.join(OUT, 'form-' + vp.width + '.png') });
    }

    await page.click('#rg-guardar');
    await expect(page.locator('#ov-registro-resp.show')).toHaveCount(0);
    const g = await page.evaluate(() => S.registroRespuestas.map((r) => ({ categorias: r.categorias, minutos: r.minutos })));
    expect(g).toEqual([{ categorias: ['estudio', 'gym', 'trabajo'], minutos: { estudio: 30, gym: 25, trabajo: 5 } }]);

    // Editar la respuesta muestra los minutos ya cargados.
    await page.evaluate(() => Registros.editarRespuesta(S.registroRespuestas[0].id));
    await expect(inputs).toHaveCount(3);

    expect(await inputs.evaluateAll((l) => l.map((i) => i.value))).toEqual(['30', '25', '5']);
    // Pasar a una sola categoría: no queda ningún minuto guardado.
    await cat('gym').click(); await cat('trabajo').click();
    await expect(inputs).toHaveCount(0);
    await page.click('#rg-guardar');
    await expect(page.locator('#ov-registro-resp.show')).toHaveCount(0);
    expect(await page.evaluate(() => S.registroRespuestas.map((r) => [r.categorias, r.minutos]))).toEqual([[['estudio'], {}]]);
    expect(consoleErrors).toEqual([]);
  });
});
