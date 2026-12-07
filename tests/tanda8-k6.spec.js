// Tanda 8 · K6 «Registros de un toque»: fichas «Según tu día» arriba de «¿Qué estuviste haciendo?» (pomodoro, gimnasio y plan dentro de la ventana del registro).
// Reloj simulado: martes 24/11/2026 11:02; aviso de las 11:00 = ventana 10:00 a 11:00. Datos inventados, solo en memoria.
'use strict';
const { test, expect } = require('./support/fixtures');

const SLOT = '2026-11-24T11:00';
const sinScrollH = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const SHOT = (n) => (process.env.T8C_DIR ? { path: process.env.T8C_DIR + '/' + n + '.png' } : undefined);

async function sembrar(p, { pom = true, gym = true, plan = true } = {}) {
  await p.clock.setFixedTime(new Date(2026, 10, 24, 11, 2));
  await p.evaluate(({ pom, gym, plan }) => {
    const ms = (h, m) => new Date(2026, 10, 24, h, m).getTime();
    S.pomodoroHistory = pom ? [{ id: 'pk1', date: '2026-11-24', minutes: 45, full: true, ts: ms(10, 50), subjectId: null, materia: 'Civil III' }] : [];
    S.routines = (S.routines || []).filter((r) => r.id !== 'rtn_k6'); S.routines.push({ id: 'rtn_k6', name: 'Pecho', exercises: [] });
    S.routineLog = gym ? { rtn_k6: [{ id: ms(10, 58).toString(36) + 'abcd', date: '2026-11-24', exSets: {}, vol: 100, sets: 4, duration: 1800 }] } : {};
    S.dayPlan = plan ? { '2026-11-24': { tasks: [{ id: 'k6p', text: 'Llamar al contador', time: '10:30', duration: 30, priority: 2, area: 'finanzas', done: false }] } } : {};
    S.registroRespuestas = [];
  }, { pom, gym, plan });
}
const abrir = async (p) => {
  await p.evaluate((s) => Registros.abrirOcurrencia('reg_principal', s), SLOT);
  await expect(p.locator('#ov-registro-resp.show')).toBeVisible();
};
const F = (p, t) => p.locator('#rg-fichas .rg-ficha-' + t);
const estado = (p) => p.evaluate(() => ({ act: _rgF.actividad, cats: _rgF.cats.slice(), min: Object.assign({}, _rgF.min) }));

test.describe('K6 fichas de Registros', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'el viewport se fija adentro'); });
  test.use({ reducedMotion: 'reduce' });

  test('aparecen las 3 fichas con la ventana y el plan va con borde punteado', async ({ cmPage: p, consoleErrors }) => {
    await sembrar(p); await abrir(p);
    await expect(p.locator('#rg-fichas .rg-fichas-t')).toHaveText('Según tu día · 10:00 a 11:00');
    await expect(p.locator('#rg-fichas .rg-ficha')).toHaveCount(3);
    await expect(F(p, 'pom')).toContainText('Estudiaste Civil III'); await expect(F(p, 'pom')).toContainText('45 min');
    await expect(F(p, 'gym')).toContainText('Gimnasio · Pecho'); await expect(F(p, 'gym')).toContainText('30 min');
    await expect(F(p, 'plan')).toContainText('Plan: Llamar al contador');
    expect(await F(p, 'plan').evaluate((e) => getComputedStyle(e).borderTopStyle)).toBe('dashed');
    expect(await F(p, 'pom').evaluate((e) => getComputedStyle(e).borderTopStyle)).toBe('solid');
    // las fichas van arriba del campo de actividad
    expect(await p.evaluate(() => document.getElementById('rg-fichas').compareDocumentPosition(document.getElementById('rg-act')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
    expect(consoleErrors).toEqual([]);
  });

  test('tocar el pomodoro completa actividad, categoría (por id) y minutos', async ({ cmPage: p }) => {
    await sembrar(p); await abrir(p);
    await F(p, 'pom').click();
    await expect(p.locator('#rg-act')).toHaveValue('Estudié Civil III');
    await expect(p.locator('#ov-registro-resp [data-cat="estudio"]')).toHaveClass(/on/);
    expect(await estado(p)).toEqual({ act: 'Estudié Civil III', cats: ['estudio'], min: { estudio: 45 } });
    await expect(F(p, 'pom')).toHaveAttribute('aria-pressed', 'true');
    // lo planeado sin categoría que corresponda no marca ninguna
    await F(p, 'plan').click();
    expect((await estado(p)).cats).toEqual(['estudio']);
    await F(p, 'plan').click();
  });

  test('tocar 2 fichas suma las dos y desmarcar deshace solo su aporte', async ({ cmPage: p }) => {
    await sembrar(p); await abrir(p);
    await p.fill('#rg-act', 'Nada más');
    await F(p, 'pom').click(); await F(p, 'gym').click();
    expect(await estado(p)).toEqual({ act: 'Nada más · Estudié Civil III · Gimnasio · Pecho', cats: ['estudio', 'gym'], min: { estudio: 45, gym: 30 } });
    await expect(p.locator('#rg-mins input[data-min="estudio"]')).toHaveValue('45');
    await expect(p.locator('#rg-mins input[data-min="gym"]')).toHaveValue('30');
    await F(p, 'pom').click();   // desmarcar
    expect(await estado(p)).toEqual({ act: 'Nada más · Gimnasio · Pecho', cats: ['gym'], min: { gym: 30 } });
    await expect(F(p, 'pom')).toHaveAttribute('aria-pressed', 'false');
    await F(p, 'gym').click();
    expect(await estado(p)).toEqual({ act: 'Nada más', cats: [], min: {} });
  });

  test('no se guarda nada hasta Guardar; al guardar queda con el slot correcto', async ({ cmPage: p }) => {
    await sembrar(p); await abrir(p);
    await F(p, 'pom').click(); await F(p, 'gym').click(); await F(p, 'plan').click();
    expect(await p.evaluate(() => S.registroRespuestas.length)).toBe(0);
    await p.click('#rg-guardar');
    await expect(p.locator('#ov-registro-resp.show')).toHaveCount(0);
    const r = await p.evaluate(() => S.registroRespuestas);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ registroId: 'reg_principal', slot: SLOT, actividad: 'Estudié Civil III · Gimnasio · Pecho · Llamar al contador', categorias: ['estudio', 'gym'], minutos: { estudio: 45, gym: 30 } });
  });

  test('sin datos en la ventana el bloque no aparece', async ({ cmPage: p }) => {
    await sembrar(p, { pom: false, gym: false, plan: false }); await abrir(p);
    await expect(p.locator('#rg-act')).toBeVisible();
    await expect(p.locator('#rg-fichas')).toHaveCount(0);
    // un pomodoro de otra hora tampoco cuenta
    await p.evaluate(() => { S.pomodoroHistory = [{ id: 'x', date: '2026-11-24', minutes: 30, full: true, ts: new Date(2026, 10, 24, 8, 30).getTime(), materia: 'Civil III' }]; });
    await p.evaluate(() => Registros.cerrarForm()); await abrir(p);
    await expect(p.locator('#rg-fichas')).toHaveCount(0);
  });

  test('al editar una respuesta existente el bloque no aparece', async ({ cmPage: p }) => {
    await sembrar(p);
    await p.evaluate((s) => { S.registroRespuestas = [{ id: 'k6r', registroId: 'reg_principal', fecha: '2026-11-24', hora: '11:01', slot: s, actividad: 'Algo', categoria: 'otro', categorias: ['otro'], pensamiento: '', energia: 3, valAct: 0, valPen: 0, extras: [] }]; }, SLOT);
    await p.evaluate(() => Registros.editarRespuesta('k6r'));
    await expect(p.locator('#ov-registro-resp.show #rg-act')).toHaveValue('Algo');
    await expect(p.locator('#rg-fichas')).toHaveCount(0);
  });

  test('máquina de escribir sin reduced-motion: termina con el texto completo', async ({ cmPage: p }) => {
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await sembrar(p); await abrir(p);
    await F(p, 'pom').click();
    await expect(p.locator('#rg-act')).toHaveValue('Estudié Civil III');
    expect((await estado(p)).act).toBe('Estudié Civil III');
  });

  test('a 390 px no hay scroll horizontal', async ({ cmPage: p }, testInfo) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await sembrar(p); await abrir(p);
    await F(p, 'pom').click(); await F(p, 'gym').click();
    expect(await sinScrollH(p)).toBe(true);
    await p.screenshot(SHOT('k6-390'));
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.screenshot(SHOT('k6-1280'));
  });
});
