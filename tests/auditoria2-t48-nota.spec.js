// T48: la ventana «nota del final» quedó abierta y el final se cerró (o borró) en el otro equipo: los tres botones no cambian nada. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
async function preparar(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.showToast = (m) => toasts.push(String(m));
    window.T = { toasts, remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [{ id: 'c1', name: 'Teoría general de contratos', done: false }] }] };
    S.carrera = { regular: {}, pick: {} };
    S.lawPlan = [{ id: 'r1', subject: 'Teoría general de contratos', subjectId: 'c1', fechaTipo: 'exacta', fecha: '2026-12-20', target: '20 de Diciembre 2026' }];
    S.sgc = S.sgc || {};
    S.sgc.finales = [{ id: 'f1', materia: 'Teoría general de contratos', subjectId: 'c1', fecha: '2026-12-20', tipo: 'Final Oral', done: false, doneEl: null, lawPlanId: 'r1' }];
    S.dayPlan = {};
    Finales.done('f1');
  });
  await expect(page.locator('#modal-final-nota')).toHaveClass(/open/);
}
const foto = (page) => page.evaluate(() => JSON.parse(JSON.stringify({ finales: S.sgc.finales, filas: S.lawPlan, materia: S.lawProgress.years[0].subjects[0] })));
const boton = (page, texto) => page.locator('#modal-final-nota button', { hasText: texto }).click();

const AFUERA = {
  'aprobado en el otro equipo': (s) => {
    Object.assign(s.sgc.finales[0], { done: true, doneEl: '2026-12-20', aprobo: true });
    Object.assign(s.lawProgress.years[0].subjects[0], { done: true, grade: 9, doneAt: '2026-12-20' });
  },
  'borrado en el otro equipo': (s) => { s.sgc.finales.shift(); },
};

for (const [caso, cambio] of Object.entries(AFUERA)) {
  for (const texto of ['Guardar nota', 'Sin cargar nota', 'Desaprobé / no rendí']) {
    test(`T48 «${texto}» con el final ${caso}: no cambia nada, cierra y avisa`, async ({ cmPage }) => {
      await preparar(cmPage);
      await cmPage.fill('#fin-nota', '6');
      await cmPage.evaluate((f) => T.remoto(f), String(cambio));
      const antes = await foto(cmPage);
      await boton(cmPage, texto);
      await expect(cmPage.locator('#modal-final-nota')).not.toHaveClass(/open/);
      expect(await foto(cmPage)).toEqual(antes);
      expect(await cmPage.evaluate(() => T.toasts)).toContain('Este final ya se cargó en el otro equipo');
    });
  }
}

test('T48 sin cambios afuera, «Guardar nota» aprueba como siempre', async ({ cmPage }) => {
  await preparar(cmPage);
  await cmPage.fill('#fin-nota', '8');
  await boton(cmPage, 'Guardar nota');
  const r = await foto(cmPage);
  expect([r.finales[0].done, r.finales[0].aprobo, r.materia.done, r.materia.grade]).toEqual([true, true, true, 8]);
});
