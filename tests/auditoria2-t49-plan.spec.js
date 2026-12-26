// T49: «Plan de estudio» quedó abierto y el otro equipo cambió el plan: «Guardar plan» solo pisa lo que se tocó en esta ventana. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
async function preparar(page, plan) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate((plan) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    window.saveState = () => {}; window.showToast = () => {};
    window.T = { remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
    S.sgc = S.sgc || {};
    S.sgc.finales = [Object.assign({ id: 'f1', materia: 'Beta', fecha: '2027-02-10', tipo: 'Final Oral', done: false, doneEl: null }, plan ? { plan } : {})];
    S.dayPlan = {};
    Finales.planAbrir('f1');
  }, plan);
  await expect(page.locator('#modal-plan-estudio')).toHaveClass(/open/);
}
const PLAN = { horasSemana: 6, dias: [2, 4], hora: '18:00', creado: '2026-12-01', totalHoras: 40 };
const afuera = (page, cambios) => page.evaluate((c) => T.remoto(`(s) => Object.assign(s.sgc.finales[0].plan || (s.sgc.finales[0].plan = {}), ${c})`), JSON.stringify(cambios));
const guardar = async (page) => { await page.locator('#modal-plan-estudio button', { hasText: 'Guardar plan' }).click(); await expect(page.locator('#modal-plan-estudio')).not.toHaveClass(/open/); };
// Lo que quedó: el plan y los días de la semana y horas de sus bloques en el planificador.
const foto = (page) => page.evaluate(() => {
  const f = S.sgc.finales[0], b = Object.entries(S.dayPlan).flatMap(([d, x]) => x.tasks.filter((t) => t.studyPlan === 'f1').map((t) => [new Date(d + 'T12:00:00').getDay(), t.time]));
  return { horas: f.plan.horasSemana, dias: f.plan.dias, hora: f.plan.hora, bloquesDias: [...new Set(b.map((x) => x[0]))].sort(), bloquesHoras: [...new Set(b.map((x) => x[1]))] };
});
const quedo = (horas, dias, hora) => ({ horas, dias, hora, bloquesDias: [...dias].sort(), bloquesHoras: [hora] });

test('T49 final aprobado en el otro equipo con la ventana abierta: no se arma ningún bloque', async ({ cmPage }) => {
  await preparar(cmPage, PLAN);
  await cmPage.evaluate(() => T.remoto('(s) => { s.sgc.finales[0].done = true; }'));
  await guardar(cmPage);
  expect(await cmPage.evaluate(() => Object.values(S.dayPlan).flatMap((x) => x.tasks).filter((t) => t.studyPlan === 'f1').length)).toBe(0);
});

test('T49 sin tocar nada: queda lo que cambió el otro equipo', async ({ cmPage }) => {
  await preparar(cmPage, PLAN);
  await afuera(cmPage, { horasSemana: 8, dias: [1, 3, 5], hora: '09:00' });
  await guardar(cmPage);
  expect(await foto(cmPage)).toEqual(quedo(8, [1, 3, 5], '09:00'));
});

test('T49 tocadas las horas: ganan; días y hora quedan como en el otro equipo', async ({ cmPage }) => {
  await preparar(cmPage, PLAN);
  await cmPage.fill('#plan-horas', '4');
  await afuera(cmPage, { horasSemana: 8, dias: [1, 3, 5], hora: '09:00' });
  await guardar(cmPage);
  expect(await foto(cmPage)).toEqual(quedo(4, [1, 3, 5], '09:00'));
});

test('T49 tocados días y hora: ganan; las horas quedan como en el otro equipo', async ({ cmPage }) => {
  await preparar(cmPage, PLAN);
  await cmPage.locator('#modal-plan-estudio .fin-plan-dias input[value="6"]').check();
  await cmPage.fill('#plan-hora', '20:30');
  await afuera(cmPage, { horasSemana: 8, dias: [1, 3, 5], hora: '09:00' });
  await guardar(cmPage);
  expect(await foto(cmPage)).toEqual(quedo(8, [2, 4, 6], '20:30'));
});

test('T49 plan creado en el otro equipo con la ventana abierta sin plan: solo pisa lo tocado', async ({ cmPage }) => {
  await preparar(cmPage, null);
  await cmPage.fill('#plan-horas', '5');
  await afuera(cmPage, { horasSemana: 8, dias: [6], hora: '09:00', creado: '2026-12-20', totalHoras: 56 });
  await guardar(cmPage);
  expect(await foto(cmPage)).toEqual(quedo(5, [6], '09:00'));
});

test('T49 sin cambios afuera guarda lo que dice la ventana', async ({ cmPage }) => {
  await preparar(cmPage, PLAN);
  await cmPage.fill('#plan-horas', '3');
  await guardar(cmPage);
  expect(await foto(cmPage)).toEqual(quedo(3, [2, 4], '18:00'));
});
