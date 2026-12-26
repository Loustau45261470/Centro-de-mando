// T44: renombrar en Tareas una DEBO creada por el cierre y volver a guardar el cierre de ese día no puede reponer el texto viejo.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-03', MAN = '2026-12-04';
const ov = '#ov-foco-cierre';
const abrir = async (page) => { await page.evaluate(() => Foco.abrirCierre()); await expect(page.locator(ov + '.show #fo-cierre-host')).toBeVisible(); };
const paso = (page, n) => page.locator(ov + ' .cd-st[data-n="' + n + '"]').click();
const guardar = async (page) => {
  await paso(page, 4);
  await page.locator(ov + ' .cd-go.p').click();
  await expect(page.locator(ov + '.show')).toHaveCount(0);
};
const debos = (page) => page.evaluate((m) => (S.goals[m] || []).filter((g) => g.debo).map((g) => [g.id, g.text]), MAN);
const delCierre = (page) => page.evaluate((d) => S.foco.dias[d].debo.map((x) => [x.goalId, x.texto]), HOY);
const renombrar = (page, id, texto) => page.evaluate(({ m, id, texto }) => { S.goals[m].find((g) => g.id === id).text = texto; saveState(); }, { m: MAN, id, texto });

async function primerCierre(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 23, 41));
  await page.evaluate(() => { S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } }; S.goals = {}; });
  await abrir(page);
  await paso(page, 3);
  await page.locator(ov + ' .cd-dt').nth(0).fill('Resumen del cap. 4');
  await paso(page, 4);
  await page.locator(ov + ' .cd-n[data-f="atencion"][data-n="4"]').click();
  await page.locator(ov + ' .cd-n[data-f="energia"][data-n="3"]').click();
  await guardar(page);
  const d = await debos(page);
  expect(d.map((x) => x[1])).toEqual(['Resumen del cap. 4']);
  return d[0][0];
}

test.describe('lote E · DEBO renombrada en Tareas', () => {
  test('volver a guardar el cierre conserva el nombre nuevo, sin repetir la DEBO', async ({ cmPage: page, consoleErrors }) => {
    const id = await primerCierre(page);
    await renombrar(page, id, 'Resumen de los cap. 4 y 5');
    await abrir(page); await guardar(page);
    expect(await debos(page)).toEqual([[id, 'Resumen de los cap. 4 y 5']]);
    expect(await delCierre(page)).toEqual([[id, 'Resumen de los cap. 4 y 5']]);
    await abrir(page); await paso(page, 3);
    await expect(page.locator(ov + ' .cd-dt').nth(0)).toHaveValue('Resumen de los cap. 4 y 5');
    await guardar(page);
    expect(await debos(page)).toEqual([[id, 'Resumen de los cap. 4 y 5']]);
    expect(consoleErrors).toEqual([]);
  });

  test('si después se cambia el texto en el cierre, vale el del cierre', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await renombrar(page, id, 'Nombre puesto en Tareas');
    await abrir(page); await paso(page, 3);
    await page.locator(ov + ' .cd-dt').nth(0).fill('Texto cambiado en el cierre');
    await guardar(page);
    expect(await debos(page)).toEqual([[id, 'Texto cambiado en el cierre']]);
    expect(await delCierre(page)).toEqual([[id, 'Texto cambiado en el cierre']]);
  });

  test('un nombre de Tareas de más de 90 letras no se recorta en la meta', async ({ cmPage: page }) => {
    const id = await primerCierre(page), largo = 'Nombre largo ' + 'x'.repeat(100);
    await renombrar(page, id, largo);
    await abrir(page); await guardar(page);
    expect(await debos(page)).toEqual([[id, largo]]);
    await abrir(page); await guardar(page);
    expect(await debos(page)).toEqual([[id, largo]]);
  });

  test('dos renglones con la misma meta y textos distintos (dos equipos) siguen dando dos metas', async ({}) => {
    const { foSincronizarDebo } = require('../foco.js');
    const st = { goals: { [MAN]: [{ id: 'g1', text: 'B', done: false, debo: true }] } };
    const filas = [{ texto: 'A', hora: '', goalId: 'g1' }, { texto: 'B', hora: '', goalId: 'g1' }];
    foSincronizarDebo(st, MAN, filas, filas, () => 'n1');
    expect(st.goals[MAN].map((g) => g.text).sort()).toEqual(['A', 'B']);
  });
});
