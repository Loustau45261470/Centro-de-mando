// Cursada: una fila vieja (la clase ya se marcó en el otro equipo) no la avanza de nuevo. El cambio llega por _applyRemoteState;
// `_redibujarRemoto` se apaga para que la ventana quede sin enterarse. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

async function preparar(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.evaluate(() => switchTab('conocimiento', document.querySelector('.nav-btn[data-tab="conocimiento"]')));
  await page.evaluate(() => {
    S.cursada = [
      { id: 'c1', tipo: 'clase', materia: 'Materia de ejemplo', titulo: 'Clase semanal', fecha: '2026-12-22', hora: '10:00', repeat: 'weekly', done: false, doneEl: null, hechas: 0 },
      { id: 'c2', tipo: 'tp', materia: 'Otra materia', titulo: 'TP único', fecha: '2026-12-28', hora: '', repeat: 'none', done: false, doneEl: null, hechas: 0 },
    ];
    Cursada.renderPrincipal();
    window.T = { toasts: [], guardados: 0 };
    window.showToast = (m) => T.toasts.push(String(m));
    window.saveState = () => { T.guardados++; };   // no sube nada: la nube de prueba no tiene lo del otro equipo
  });
}
const llegaSinRedibujar = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};   // un guardado en espera contra la nube de prueba (sin lo del otro equipo) lo desharía
  window._redibujarRemoto = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
  T.toasts.length = 0; T.guardados = 0;
}, String(cambio));
const item = (page, id) => page.evaluate((i) => { const c = S.cursada.find((x) => x.id === i); return c ? { fecha: c.fecha, hechas: c.hechas, done: c.done, doneEl: c.doneEl } : null; }, id);
const marcadaAlla = (s) => { Object.assign(s.cursada[0], { fecha: '2026-12-29', hechas: 1 }); };
const lugares = {
  'la tarjeta': { abrir: async () => {}, fila: (page, t) => page.locator('#cursada-card .curs-item', { hasText: t }), casilla: (page, t) => page.locator('#cursada-card .curs-item', { hasText: t }).locator('.curs-check input') },
  'la ventana': { abrir: (page) => page.evaluate(() => Cursada.open()), fila: (page, t) => page.locator('#ov-cursada .curs-row', { hasText: t }), casilla: (page, t) => page.locator('#ov-cursada .curs-row', { hasText: t }).locator('.curs-row-chk') },
};

for (const [donde, L] of Object.entries(lugares)) {
  test(`clase semanal ya marcada en el otro equipo: desde ${donde} no avanza otra semana`, async ({ cmPage: page }) => {
    await preparar(page);
    await L.abrir(page);
    await llegaSinRedibujar(page, marcadaAlla);
    await expect(L.fila(page, 'Clase semanal')).toContainText('22/12');
    await L.casilla(page, 'Clase semanal').click();
    await expect(L.fila(page, 'Clase semanal')).toContainText('29/12');
    await expect(L.casilla(page, 'Clase semanal')).not.toBeChecked();
    expect(await item(page, 'c1')).toEqual({ fecha: '2026-12-29', hechas: 1, done: false, doneEl: null });
    expect(await page.evaluate(() => T)).toEqual({ toasts: ['Esa clase ya se marcó o cambió de fecha en el otro equipo'], guardados: 0 });
    await L.casilla(page, 'Clase semanal').click();   // con la fila al día, marca como siempre
    expect(await item(page, 'c1')).toEqual({ fecha: '2027-01-05', hechas: 2, done: false, doneEl: null });
  });

  test(`TP de una sola vez ya marcado en el otro equipo: desde ${donde} no se pisa`, async ({ cmPage: page }) => {
    await preparar(page);
    await L.abrir(page);
    await llegaSinRedibujar(page, (s) => { Object.assign(s.cursada[1], { done: true, doneEl: '2026-12-19' }); });
    await L.casilla(page, 'TP único').click();
    await expect.poll(() => page.evaluate(() => T.toasts)).toEqual(['Ese TP ya se marcó o cambió de fecha en el otro equipo']);
    expect(await item(page, 'c2')).toEqual({ fecha: '2026-12-28', hechas: 0, done: true, doneEl: '2026-12-19' });
    expect(await page.evaluate(() => T.guardados)).toBe(0);
  });

  test(`borrada en el otro equipo: desde ${donde} avisa y saca la fila`, async ({ cmPage: page }) => {
    await preparar(page);
    await L.abrir(page);
    await llegaSinRedibujar(page, (s) => { s.cursada.shift(); });
    await L.casilla(page, 'Clase semanal').click();
    await expect(L.fila(page, 'Clase semanal')).toHaveCount(0);
    expect(await page.evaluate(() => T)).toEqual({ toasts: ['Este ítem se borró en el otro equipo'], guardados: 0 });
  });
}

test('desde los vencimientos se marca la fecha que muestra la fila: con la lista vieja no avanza dos semanas', async ({ cmPage: page }) => {
  await preparar(page);
  const acciones = await page.evaluate(() => CMDeadlines.collect(S, { now: Date.now() }).filter((i) => i.kind === 'cursada').map((i) => i.doneAction).sort());
  expect(acciones).toEqual(["Cursada.done('c1','2026-12-22')", "Cursada.done('c2','2026-12-28')"]);
  await page.evaluate((l) => l.forEach((x) => (0, eval)(x)), acciones);
  expect(await item(page, 'c1')).toEqual({ fecha: '2026-12-29', hechas: 1, done: false, doneEl: null });
  expect(await item(page, 'c2')).toEqual({ fecha: '2026-12-28', hechas: 0, done: true, doneEl: '2026-12-20' });
  await page.evaluate((x) => (0, eval)(x), acciones[0]);   // la misma fila, vieja, tocada otra vez
  expect(await item(page, 'c1')).toEqual({ fecha: '2026-12-29', hechas: 1, done: false, doneEl: null });
});
