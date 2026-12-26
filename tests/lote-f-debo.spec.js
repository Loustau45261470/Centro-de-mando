// T55 y T58: lo que no se tocó en el cierre vale como lo dejó Tareas (hora, borrada); lo que se tocó en el cierre, vale el cierre.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-03', MAN = '2026-12-04', OTRO = '2026-12-06';
const ov = '#ov-foco-cierre';
const abrir = async (page) => { await page.evaluate(() => Foco.abrirCierre()); await expect(page.locator(ov + '.show #fo-cierre-host')).toBeVisible(); };
const paso = (page, n) => page.locator(ov + ' .cd-st[data-n="' + n + '"]').click();
const guardar = async (page) => {
  await paso(page, 4);
  await page.locator(ov + ' .cd-go.p').click();
  await expect(page.locator(ov + '.show')).toHaveCount(0);
};
const volverAGuardar = async (page) => { await abrir(page); await guardar(page); };
const debos = (page) => page.evaluate((m) => (S.goals[m] || []).filter((g) => g.debo).map((g) => [g.id, g.text, g.time || '']), MAN);
const delCierre = (page) => page.evaluate((d) => S.foco.dias[d].debo.map((x) => [x.goalId, x.texto, x.hora]), HOY);
const enTareas = (page, id, cambio) => page.evaluate(({ m, id, cambio }) => { Object.assign(S.goals[m].find((g) => g.id === id), cambio); saveState(); }, { m: MAN, id, cambio });
const borrar = (page, id) => page.evaluate(({ m, id }) => deleteGoal(m, S.goals[m].findIndex((g) => g.id === id)), { m: MAN, id });
const fila = async (page, campo, valor) => { await paso(page, 3); await page.locator(ov + ' .' + campo).nth(0).fill(valor); };

async function primerCierre(page, hora, antes) {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 23, 41));
  await page.evaluate(({ m, antes }) => { S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } }; S.goals = antes ? { [m]: antes } : {}; saveState(); }, { m: MAN, antes });
  await abrir(page);
  await fila(page, 'cd-dt', 'Resumen del cap. 4');
  if (hora) await fila(page, 'cd-hr', hora);
  await paso(page, 4);
  await page.locator(ov + ' .cd-n[data-f="atencion"][data-n="4"]').click();
  await page.locator(ov + ' .cd-n[data-f="energia"][data-n="3"]').click();
  await guardar(page);
  const d = await debos(page);
  expect(d.map((x) => x[1])).toEqual(['Resumen del cap. 4']);
  return d[0][0];
}

test.describe('lote F · T55: la hora puesta en Tareas', () => {
  for (const [nombre, enCierre, enLista] of [['sin hora en el cierre', '', '15:30'], ['con hora en el cierre', '09:00', '15:30'], ['sacada en Tareas', '09:00', null]]) {
    test('volver a guardar no la pisa: ' + nombre, async ({ cmPage: page, consoleErrors }) => {
      const id = await primerCierre(page, enCierre), esperada = enLista || '';
      await enTareas(page, id, { time: enLista });
      await volverAGuardar(page);
      expect(await debos(page)).toEqual([[id, 'Resumen del cap. 4', esperada]]);
      expect(await delCierre(page)).toEqual([[id, 'Resumen del cap. 4', esperada]]);
      await volverAGuardar(page);
      expect(await debos(page)).toEqual([[id, 'Resumen del cap. 4', esperada]]);
      expect(consoleErrors).toEqual([]);
    });
  }

  test('la hora cambiada después en el cierre gana, también al borrarla', async ({ cmPage: page }) => {
    const id = await primerCierre(page, '09:00');
    await enTareas(page, id, { time: '15:30' });
    await abrir(page); await fila(page, 'cd-hr', '18:00'); await guardar(page);
    expect(await debos(page)).toEqual([[id, 'Resumen del cap. 4', '18:00']]);
    await abrir(page); await fila(page, 'cd-hr', ''); await guardar(page);
    expect(await debos(page)).toEqual([[id, 'Resumen del cap. 4', '']]);
  });

  test('una tarea que ya tenía hora y pasa a DEBO no la pierde al volver a guardar', async ({ cmPage: page }) => {
    const id = await primerCierre(page, '', [{ id: 'ya', text: 'Resumen del cap. 4', done: false, priority: 'mid', q: 'ni', time: '10:00' }]);
    expect(id).toBe('ya');
    await volverAGuardar(page);
    expect(await debos(page)).toEqual([['ya', 'Resumen del cap. 4', '10:00']]);
  });
});

test.describe('lote F · T58: la DEBO borrada en Tareas', () => {
  test('no reaparece al volver a guardar', async ({ cmPage: page, consoleErrors }) => {
    const id = await primerCierre(page);
    await borrar(page, id);
    await volverAGuardar(page);
    expect(await debos(page)).toEqual([]);
    expect(await delCierre(page)).toEqual([]);
    await abrir(page); await paso(page, 3);
    await expect(page.locator(ov + ' .cd-dt').nth(0)).toHaveValue('');
    await guardar(page);
    expect(await debos(page)).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  for (const [nombre, campo, valor, esperado] of [['el texto', 'cd-dt', 'Resumen del cap. 5', ['Resumen del cap. 5', '']], ['la hora', 'cd-hr', '18:00', ['Resumen del cap. 4', '18:00']]]) {
    test('si en el cierre se cambia ' + nombre + ', se crea de nuevo', async ({ cmPage: page }) => {
      const id = await primerCierre(page);
      await borrar(page, id);
      await abrir(page); await fila(page, campo, valor); await guardar(page);
      const d = await debos(page);
      expect(d.map((x) => x.slice(1))).toEqual([esperado]);
      expect(d[0][0]).not.toBe(id);
    });
  }

  test('movida de día no cuenta como borrada: la movida sigue y el renglón no se pierde', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await page.evaluate(({ m, o }) => { _pendMover(m, 0, o); saveState(); }, { m: MAN, o: OTRO });
    await volverAGuardar(page);
    expect(await page.evaluate((o) => S.goals[o].map((g) => g.id), OTRO)).toEqual([id]);
    expect((await delCierre(page)).map((x) => x[1])).toEqual(['Resumen del cap. 4']);
  });

  test('cambiada de categoría, o hecha y archivada: sigue siendo una sola', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await enTareas(page, id, { q: 'ni', priority: 'mid' });
    await volverAGuardar(page);
    await enTareas(page, id, { done: true, archived: true });
    await volverAGuardar(page);
    expect(await page.evaluate((m) => S.goals[m].map((g) => [g.id, g.done, g.archived]), MAN)).toEqual([[id, true, true]]);
  });

  test('cierre viejo sin goalId, o cierre que llegó antes que su tarea: la tarea se crea', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await borrar(page, id);
    await page.evaluate((d) => { delete S.foco.dias[d].debo[0].goalId; saveState(); }, HOY);
    await volverAGuardar(page);
    expect((await debos(page)).map((x) => x[1])).toEqual(['Resumen del cap. 4']);
    // un id que en este equipo nunca existió: no hay baja anotada
    await page.evaluate(({ d, m }) => { S.foco.dias[d].debo[0].goalId = 'del-otro-equipo'; S.goals[m] = []; _bajasRetomar(); localStorage.removeItem('_bajasManuales'); saveState(); }, { d: HOY, m: MAN });
    await volverAGuardar(page);
    expect((await debos(page)).map((x) => x[1])).toEqual(['Resumen del cap. 4']);
  });
});
