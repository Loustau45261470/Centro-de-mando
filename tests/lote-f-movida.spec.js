// T64: una DEBO del cierre movida a otro día desde Tareas no puede duplicarse al volver a guardar el cierre.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-03', MAN = '2026-12-04', AYER = '2026-12-02', LEJOS = '2027-03-15';
const ov = '#ov-foco-cierre';
const abrir = async (page) => { await page.evaluate(() => Foco.abrirCierre()); await expect(page.locator(ov + '.show #fo-cierre-host')).toBeVisible(); };
const paso = (page, n) => page.locator(ov + ' .cd-st[data-n="' + n + '"]').click();
const guardar = async (page) => { await paso(page, 4); await page.locator(ov + ' .cd-go.p').click(); await expect(page.locator(ov + '.show')).toHaveCount(0); };
const volverAGuardar = async (page) => { await abrir(page); await guardar(page); };
// todas las metas de todos los días: [día, id, texto, hora, hecha]
const todas = (page) => page.evaluate(() => Object.keys(S.goals).sort().flatMap((d) => (S.goals[d] || []).map((g) => [d, g.id, g.text, g.time || '', !!g.done])));
const delCierre = (page) => page.evaluate((d) => S.foco.dias[d].debo.map((x) => [x.goalId, x.texto, x.hora]), HOY);
const mover = (page, id, dest, hecha, cambio) => page.evaluate(({ m, id, dest, hecha, cambio }) => {
  _tareaMover(m, id, dest, hecha); if (cambio) Object.assign(S.goals[dest].find((g) => g.id === id), cambio); saveState();
}, { m: MAN, id, dest, hecha, cambio });

async function primerCierre(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 23, 41));
  await page.evaluate(() => { S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } }; S.goals = {}; saveState(); });
  await abrir(page); await paso(page, 3);
  await page.locator(ov + ' .cd-dt').nth(0).fill('Resumen del cap. 4');
  await page.locator(ov + ' .cd-hr').nth(0).fill('09:00');
  await paso(page, 4);
  await page.locator(ov + ' .cd-n[data-f="atencion"][data-n="4"]').click();
  await page.locator(ov + ' .cd-n[data-f="energia"][data-n="3"]').click();
  await guardar(page);
  return (await todas(page))[0][1];
}

test.describe('lote F · T64: la DEBO movida de día', () => {
  for (const [nombre, dest, hecha] of [['a un día lejano', LEJOS, false], ['a un día pasado', AYER, false], ['ya hecha', '2026-12-06', true]]) {
    test('queda una sola al volver a guardar: ' + nombre, async ({ cmPage: page, consoleErrors }) => {
      const id = await primerCierre(page);
      await mover(page, id, dest, hecha);
      const una = [[dest, id, 'Resumen del cap. 4', '09:00', hecha]];
      expect(await todas(page)).toEqual(una);   // mover no le cambia el id
      await volverAGuardar(page);
      expect(await todas(page)).toEqual(una);
      await volverAGuardar(page);
      expect(await todas(page)).toEqual(una);
      expect(await delCierre(page)).toEqual([[id, 'Resumen del cap. 4', '09:00']]);
      expect(consoleErrors).toEqual([]);
    });
  }

  test('«empujar a mañana» desde el día del cierre: tampoco cambia el id ni se duplica', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await page.evaluate((m) => { _moverMetasPendientes(m, '2026-12-05'); saveState(); }, MAN);
    await volverAGuardar(page);
    expect(await todas(page)).toEqual([['2026-12-05', id, 'Resumen del cap. 4', '09:00', false]]);
  });

  test('movida, renombrada y con otra hora en Tareas: sin tocar el renglón, el cierre toma eso', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await mover(page, id, LEJOS, false, { text: 'Resumen de cap. 4 y 5', time: '17:00' });
    await volverAGuardar(page);
    expect(await todas(page)).toEqual([[LEJOS, id, 'Resumen de cap. 4 y 5', '17:00', false]]);
    expect(await delCierre(page)).toEqual([[id, 'Resumen de cap. 4 y 5', '17:00']]);
  });

  test('renglón editado en el cierre: el cambio va a la misma tarea, en su día', async ({ cmPage: page }) => {
    const id = await primerCierre(page);
    await mover(page, id, LEJOS, false, { time: '17:00' });
    await abrir(page); await paso(page, 3);
    await page.locator(ov + ' .cd-dt').nth(0).fill('Resumen del cap. 6');
    await guardar(page);
    expect(await todas(page)).toEqual([[LEJOS, id, 'Resumen del cap. 6', '17:00', false]]);   // la hora no se tocó: queda la de Tareas
    await abrir(page); await paso(page, 3);
    await page.locator(ov + ' .cd-hr').nth(0).fill('18:30');
    await guardar(page);
    expect(await todas(page)).toEqual([[LEJOS, id, 'Resumen del cap. 6', '18:30', false]]);
  });

  test('movida en el otro equipo (llega por _applyRemoteState): queda una sola', async ({ cmPage: page }) => {
    const id = await primerCierre(page), una = [[LEJOS, id, 'Resumen del cap. 4', '09:00', false]];
    // el otro equipo ya subió su cambio: la nube de prueba tiene que tener lo mismo que llega
    await page.evaluate(async ({ m, l }) => {
      await forzarGuardado();
      const otro = JSON.parse(JSON.stringify(S));
      otro.goals[l] = otro.goals[m].splice(0, 1);
      _applyRemoteState(JSON.stringify(otro), Date.now() + 1000);
      await forzarGuardado();
    }, { m: MAN, l: LEJOS });
    expect(await todas(page)).toEqual(una);
    await volverAGuardar(page);
    expect(await todas(page)).toEqual(una);
    expect(await delCierre(page)).toEqual([[id, 'Resumen del cap. 4', '09:00']]);
  });

  test('dos renglones distintos nunca quedan apuntando a la misma tarea', async ({}) => {
    const { foSincronizarDebo } = require('../foco.js');
    let n = 0; const nuevoId = () => 'n' + (++n);
    const meta = (id, text) => ({ id, text, done: false, debo: true, time: null }), fila = (texto, goalId) => ({ texto, hora: '', goalId });
    // los dos equipos cambiaron distinto el mismo renglón y la tarea (que dice «B») está movida: el renglón «B» es el suyo, «A» crea la propia
    let st = { goals: { [MAN]: [], [LEJOS]: [meta('g1', 'B')] } }, filas = [fila('A', 'g1'), fila('B', 'g1')];
    let out = foSincronizarDebo(st, MAN, filas, filas, nuevoId);
    expect(st.goals[LEJOS].map((g) => g.text)).toEqual(['B']);
    expect(st.goals[MAN].map((g) => g.text)).toEqual(['A']);
    expect(out.map((x) => x.goalId)).toEqual(['n1', 'g1']);
    // un renglón nuevo con el mismo texto que la movida no se la queda
    st = { goals: { [LEJOS]: [meta('g1', 'B')] } };
    out = foSincronizarDebo(st, MAN, [fila('B', ''), fila('Editado', 'g1')], [fila('B', 'g1')], nuevoId);
    expect(out[0].goalId).not.toBe('g1');
    expect(out[1].goalId).toBe('g1');
    expect(st.goals[LEJOS].map((g) => g.text)).toEqual(['Editado']);
  });
});
