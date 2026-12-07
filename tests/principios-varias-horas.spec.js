// T8-g: un principio con recordatorio por horario puede tener varias horas (disparo.horas, ordenadas; disparo.hora = la primera, por compatibilidad).
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const D = require('../deadlines.js');
const P = require('../principios.js');

const TZ = '-03:00';
const HOY = '2026-11-12';
const prin = (o) => Object.assign({ id: 'p1', tipo: 'principio', enunciado: 'Lo más difícil primero', porque: 'La energía es más alta temprano', seccion: 'Vida', haz: '', noHagas: '', fuente: '', habitosIds: [] }, o);
const principios = (...ps) => ({ foco: { config: { horas: [] } }, principios: { principios: ps } });
const ms = (hhmm, dia) => new Date((dia || HOY) + 'T' + hhmm + ':00' + TZ).getTime();
const clavesA = (st, hhmm, seen) => D.dueAlerts(st, { now: ms(hhmm), tz: TZ, seen: seen || {} }).filter((x) => /^prin_/.test(x.key)).map((x) => x.key);

test.describe('Principios: varias horas de recordatorio (Node)', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });

  test('3 horas = 3 avisos por día; el id de la primera es idéntico al formato viejo', () => {
    const st = principios(prin({ disparo: { tipo: 'horario', hora: '09:00', horas: ['09:00', '14:00', '21:00'] } }));
    expect(clavesA(st, '09:02')).toEqual(['prin_2026-11-12_p1']);
    expect(clavesA(st, '14:02')).toEqual(['prin_2026-11-12_p1_1400']);
    expect(clavesA(st, '21:02')).toEqual(['prin_2026-11-12_p1_2100']);
    // ya avisada la primera, la segunda sigue pendiente
    expect(clavesA(st, '14:02', { 'prin_2026-11-12_p1': true })).toEqual(['prin_2026-11-12_p1_1400']);
  });

  test('horas desordenadas o repetidas: orden y sin duplicados; la más temprana conserva el id viejo', () => {
    const st = principios(prin({ disparo: { tipo: 'horario', hora: '21:00', horas: ['21:00', '09:00', '09:00'] } }));
    expect(clavesA(st, '09:02')).toEqual(['prin_2026-11-12_p1']);
    expect(clavesA(st, '21:02')).toEqual(['prin_2026-11-12_p1_2100']);
  });

  test('un principio viejo con solo `hora` sigue avisando, con el mismo id', () => {
    const st = principios(prin({ disparo: { tipo: 'horario', hora: '07:30' } }));
    expect(clavesA(st, '07:32')).toEqual(['prin_2026-11-12_p1']);
  });

  test('silenciado: no avisa en ninguna hora', () => {
    const d = { tipo: 'horario', hora: '09:00', horas: ['09:00', '14:00', '21:00'] };
    ['09:02', '14:02', '21:02'].forEach((h) => expect(clavesA(principios(prin({ disparo: d, silenciadoHasta: '2026-11-13' })), h)).toEqual([]));
    expect(clavesA(principios(prin({ disparo: d, silenciadoHasta: '2026-11-12' })), '14:02')).toEqual(['prin_2026-11-12_p1_1400']);
  });

  test('prNormalizarDisparo: ordena, quita repetidas y vacías, topa en 8 y valida', () => {
    const n = (d) => P.prNormalizarDisparo(d);
    expect(n({ tipo: 'horario', horas: ['21:00', '', '09:00', '09:00', '14:00'] }).disparo).toEqual({ tipo: 'horario', hora: '09:00', horas: ['09:00', '14:00', '21:00'] });
    expect(n({ tipo: 'horario', horas: ['', ''] }).error).toBeTruthy();
    expect(n({ tipo: 'horario', horas: ['09:00', '25:99'] }).error).toBeTruthy();
    const diez = Array.from({ length: 10 }, (_, i) => String(8 + i).padStart(2, '0') + ':00');
    expect(n({ tipo: 'horario', horas: diez }).disparo.horas).toHaveLength(8);
  });
});

test.describe('Principios: varias horas en el formulario', () => {
  const abrirNuevo = async (page) => {
    await page.evaluate(() => {
      S.principios = { principios: [], categorias: [], objetivos: [], extras: {}, sembrado: true };
      S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } };
      localStorage.clear();
      Principios.abrir();
    });
    const ov = page.locator('#ov-principios');
    await ov.locator('.pr-btn-p', { hasText: '+ Principio' }).click();
    await ov.locator('#prf-enun').fill('Dormir temprano');
    await ov.locator('#prf-disp').selectOption('horario');
    return ov;
  };
  const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  test('agregar 3 horas, guardar y recargar: persisten ordenadas; la ✕ quita una (nunca la última)', async ({ cmPage }, testInfo) => {
    const ov = await abrirNuevo(cmPage);
    await expect(ov.getByText('Horas del aviso al celular (todos los días)')).toBeVisible();
    const filas = ov.locator('.pr-hora-fila');
    await expect(filas).toHaveCount(1);
    await expect(filas.first().locator('.pr-hora-x')).toBeVisible();
    await filas.nth(0).locator('.prf-hora').fill('21:00');
    await ov.locator('.pr-hora-mas').click();
    await ov.locator('.pr-hora-mas').click();
    await expect(filas).toHaveCount(3);
    await filas.nth(1).locator('.prf-hora').fill('09:00');
    await filas.nth(2).locator('.prf-hora').fill('14:00');
    expect(await sinScrollH(cmPage)).toBe(true);
    await cmPage.screenshot({ path: testInfo.outputPath('form-3-horas.png') });

    // quitar la del medio (09:00) y volver a agregar a mano
    await filas.nth(1).locator('.pr-hora-x').click();
    await expect(filas).toHaveCount(2);
    await ov.locator('.pr-hora-mas').click();
    await filas.nth(2).locator('.prf-hora').fill('09:00');

    // no se puede quitar la última
    await ov.locator('.pr-hora-mas').click();   // fila vacía extra, se ignora al guardar
    await expect(filas).toHaveCount(4);
    await ov.locator('.pr-btn-p', { hasText: 'Guardar' }).click();
    const guardado = () => cmPage.evaluate(() => S.principios.principios.find((p) => p.enunciado === 'Dormir temprano').disparo);
    expect(await guardado()).toEqual({ tipo: 'horario', hora: '09:00', horas: ['09:00', '14:00', '21:00'] });

    await cmPage.reload();
    await waitForBoot(cmPage);
    await completeLoginOverlay(cmPage);
    expect(await guardado()).toEqual({ tipo: 'horario', hora: '09:00', horas: ['09:00', '14:00', '21:00'] });
  });

  test('con una sola fila la ✕ no la quita; sin ninguna hora no guarda', async ({ cmPage }) => {
    const ov = await abrirNuevo(cmPage);
    await ov.locator('.pr-hora-x').first().click();
    await expect(ov.locator('.pr-hora-fila')).toHaveCount(1);
    await ov.locator('.pr-btn-p', { hasText: 'Guardar' }).click();
    await expect(ov.locator('#prf-enun')).toBeVisible();   // sigue el formulario
    expect(await cmPage.evaluate(() => S.principios.principios.length)).toBe(0);
  });

  test('editar un principio viejo (solo `hora`) muestra su hora y no hay scroll horizontal a 390', async ({ cmPage }, testInfo) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await cmPage.evaluate((p) => {
      S.principios = { principios: [p], categorias: [], objetivos: [], extras: {}, sembrado: true };
      S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } };
      localStorage.clear();
      Principios.abrir();
    }, prin({ disparo: { tipo: 'horario', hora: '07:30' } }));
    const ov = cmPage.locator('#ov-principios');
    await expect(ov.getByText('todos los días a las 07:30')).toBeVisible();
    await ov.locator('.pr-btn', { hasText: /Editar/ }).first().click();
    await expect(ov.locator('.prf-hora')).toHaveValue('07:30');
    for (let i = 0; i < 2; i++) await ov.locator('.pr-hora-mas').click();
    await ov.locator('.prf-hora').nth(1).fill('14:00');
    await ov.locator('.prf-hora').nth(2).fill('21:00');
    expect(await sinScrollH(cmPage)).toBe(true);
    await cmPage.screenshot({ path: testInfo.outputPath('form-390.png') });
  });
});
