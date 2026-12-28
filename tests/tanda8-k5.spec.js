// Tanda 8 · K5 «Las clases de la cursada y el entreno del día aparecen en la Planificación».
// Reloj simulado: martes 24/11/2026 11:02. Datos inventados, solo en memoria. La clase y el entreno son de solo lectura.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-11-24';
const sinScrollH = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const SHOT = (n) => (process.env.T8D_DIR ? { path: process.env.T8D_DIR + '/' + n + '.png' } : undefined);

async function sembrar(p, { clases = true, entreno = true } = {}) {
  await p.clock.setFixedTime(new Date(2026, 10, 24, 11, 2));
  await p.evaluate(({ clases, entreno }) => {
    S.dayPlan = { '2026-11-24': { tasks: [{ id: 'k5p', text: 'Llamar al contador', time: '12:00', duration: 30, priority: 2, area: 'finanzas', done: false }] } };
    S.goals = {}; S.registroRespuestas = [];
    S.cursada = clases ? [
      { id: 'cu1', tipo: 'clase', materia: 'Civil III', subjectId: null, titulo: '', fecha: '2026-11-17', hora: '09:00', repeat: 'weekly', done: false, hechas: 0 },   // martes, ya empezó: hoy cae
      { id: 'cu2', tipo: 'clase', materia: 'Penal II', subjectId: null, titulo: '', fecha: '2026-11-18', hora: '10:00', repeat: 'weekly', done: false, hechas: 0 },   // miércoles: hoy no
      { id: 'cu3', tipo: 'clase', materia: 'Laboral', subjectId: null, titulo: '', fecha: '2026-12-01', hora: '14:00', repeat: 'weekly', done: false, hechas: 0 },   // martes, pero empieza la semana que viene
      { id: 'cu4', tipo: 'tp', materia: 'Civil III', subjectId: null, titulo: 'TP 1', fecha: '2026-11-24', hora: '15:00', repeat: 'none', done: false, hechas: 0 },          // un TP no es una clase
    ] : [];
    S.routines = (S.routines || []).filter((r) => r.id !== 'rtn_k5'); S.routines.push({ id: 'rtn_k5', name: 'Pecho y espalda', exercises: [] });
    S.planEntreno = entreno
      ? PlanEntreno.cambiarPermanente(PlanEntreno.vacio(), { op: 'agregar', dia: PlanEntreno.diaDeSemana('2026-11-24'), item: { tipo: 'rutina', id: 'rtn_k5' } })
      : PlanEntreno.vacio();
  }, { clases, entreno });
}
const abrirOv = async (p) => { await p.evaluate(() => { renderDayPlanner(); plannerOverlayOpen(true); }); await expect(p.locator('#plov-list-dia .pcal-block').first()).toBeVisible(); };

test.describe('K5 clases y entreno en la Planificación', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'el viewport se fija adentro'); });
  test.use({ reducedMotion: 'reduce' });

  test('la clase aparece en la lista y en la grilla con hora, candadito y borde azul, sin editar ni hecho', async ({ cmPage: p, consoleErrors }) => {
    await sembrar(p); await abrirOv(p);
    for (const [raiz, sel] of [['#dayPlannerList', '.pcal-row.pcal-clase'], ['#plov-list-dia', '.pcal-block.pcal-clase']]) {
      const f = p.locator(raiz + ' ' + sel);
      await expect(f).toHaveCount(1);
      await expect(f).toContainText('Clase · Civil III');
      await expect(f).toContainText('09:00');
      await expect(f.locator('svg.pcal-lock')).toHaveCount(1);
      await expect(f.locator('svg.pcal-lock title')).toHaveText('Viene de Cursada');
      await expect(f.locator('input[type=checkbox], .pcal-del')).toHaveCount(0);
      expect(await f.evaluate((e) => getComputedStyle(e).boxShadow)).toContain('59, 130, 246');   // azul de Conocimiento
    }
    expect(await p.evaluate(() => plannerDayAgenda('2026-11-24').find((t) => t._clase).duration)).toBe(90);
    expect(await p.evaluate(() => (S.dayPlan['2026-11-24'].tasks || []).length)).toBe(1);   // nada se copió a S.dayPlan
    // Modo «Correr»: la clase no se puede elegir (solo lectura); la tarea real sí.
    await p.evaluate(() => plannerSelStart());
    await expect(p.locator('#dayPlannerList .pcal-row.pcal-clase .plsel-box')).toHaveCount(0);
    await expect(p.locator('#dayPlannerList .plsel-box')).toHaveCount(1);
    expect(consoleErrors).toEqual([]);
  });

  test('otro día de la semana, antes del inicio y un TP no la muestran', async ({ cmPage: p }) => {
    await sembrar(p);
    const r = await p.evaluate(() => ({
      hoy: plannerDayAgenda('2026-11-24').filter((t) => t._clase).map((t) => t.text),
      mie: plannerDayAgenda('2026-11-25').filter((t) => t._clase).map((t) => t.text),          // miércoles: Penal II (su fecha de inicio)
      antes: plannerDayAgenda('2026-11-10').filter((t) => t._clase).length,                    // antes de empezar la cursada
      prox: plannerDayAgenda('2026-12-01').filter((t) => t._clase).map((t) => t.text).sort(),  // martes siguiente: Civil III y Laboral
      jue: plannerDayAgenda('2026-11-26').filter((t) => t._clase).length,
    }));
    expect(r.hoy).toEqual(['Clase · Civil III']);
    expect(r.mie).toEqual(['Clase · Penal II']);
    expect(r.antes).toBe(0);
    expect(r.prox).toEqual(['Clase · Civil III', 'Clase · Laboral']);
    expect(r.jue).toBe(0);
    await p.evaluate(() => { S.cursada[0].done = true; });   // una clase marcada hecha (no semanal) no figura
    expect(await p.evaluate(() => plannerDayAgenda('2026-11-24').filter((t) => t._clase).length)).toBe(0);
  });

  test('el entreno del plan va arriba como «En el día», sin hora, con el nombre de la rutina; en lista y grilla', async ({ cmPage: p, consoleErrors }) => {
    await sembrar(p); await abrirOv(p);
    for (const raiz of ['#dayPlannerList', '#plov-list-dia']) {
      const f = p.locator(raiz + ' .pcal-endia .pcal-entreno');
      await expect(f).toHaveCount(1);
      await expect(f).toContainText('Pecho y espalda');
      await expect(f).toContainText('En el día');
      await expect(f.locator('input[type=checkbox], .pcal-del')).toHaveCount(0);
      expect(await f.evaluate((e) => getComputedStyle(e).borderTopColor)).not.toBe('');
    }
    // arriba de todo lo demás: la franja precede a la lista de bloques
    expect(await p.evaluate(() => { const e = document.querySelector('#dayPlannerList .pcal-endia'), l = document.querySelector('#dayPlannerList .pcal-list'); return !!(e.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING); })).toBe(true);
    // sin plan: no hay franja
    await sembrar(p, { entreno: false }); await p.evaluate(() => renderDayPlanner());
    await expect(p.locator('#dayPlannerList .pcal-endia')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('tocar la clase abre Cursada; tocar el entreno abre el entrenamiento', async ({ cmPage: p }) => {
    await sembrar(p); await abrirOv(p);
    await p.evaluate(() => { window.__entAbierto = 0; const o = window._entAbrir; window._entAbrir = function () { window.__entAbierto++; return o.apply(this, arguments); }; });
    await p.locator('#plov-list-dia .pcal-entreno').click();
    expect(await p.evaluate(() => window.__entAbierto)).toBe(1);
    await expect(p.locator('#ov-gym')).toBeVisible();
    await p.evaluate(() => { document.querySelectorAll('.show').forEach((e) => e.classList.remove('show')); });
    await abrirOv(p);
    await p.locator('#plov-list-dia .pcal-block.pcal-clase').click();
    await expect(p.locator('#ov-cursada')).toBeVisible();
  });

  test('el progreso del día y los conteos no cambian por estos ítems', async ({ cmPage: p }) => {
    const medir = () => p.evaluate(() => { renderDayPlanner(); const el = document.querySelector('#dayPlannerList'); return { c: el.querySelector('.pdb-count').textContent, w: el.querySelector('.pdb-fill').style.width, pills: [...el.querySelectorAll('.pdb-pill')].map((x) => x.textContent) }; });
    await sembrar(p, { clases: false, entreno: false }); const sin = await medir();
    await sembrar(p, { clases: true, entreno: true }); const con = await medir();
    expect(con).toEqual(sin);
    expect(sin.c).toBe('0/1');
    // y marcar la única tarea real da 1/1 aun con clase + entreno presentes
    await p.evaluate(() => { S.dayPlan['2026-11-24'].tasks[0].done = true; });
    expect((await medir()).c).toBe('1/1');
  });

  test('las fichas de Registros no incluyen la clase ni el entreno', async ({ cmPage: p }) => {
    await sembrar(p);
    await p.evaluate(() => { S.cursada[0].hora = '10:30'; });   // dentro de la ventana 10:00 a 11:00
    const r = await p.evaluate(() => {
      const f = rgFichasVentana({ id: 'reg_principal', intervaloMin: 60 }, '2026-11-24T11:00');
      return { todas: JSON.stringify(f), agenda: plannerDayAgenda('2026-11-24').some((t) => t._clase && t.time === '10:30') };
    });
    expect(r.agenda).toBe(true);                       // la clase sí está en la agenda...
    expect(r.todas).not.toContain('Civil III');        // ...pero no en las fichas
    expect(r.todas).not.toContain('Pecho y espalda');
  });

  test('a 390 no hay scroll horizontal y se capturan lista y grilla', async ({ cmPage: p }) => {
    for (const w of [390, 1280]) {
      await p.setViewportSize({ width: w, height: w === 390 ? 844 : 800 });
      await sembrar(p); await p.evaluate(() => { S.dayPlan['2026-11-24'].tasks.push({ id: 'k5q', text: 'Repasar unidad 3', time: '16:00', duration: 60, priority: 2, area: 'conocimiento', done: false }); });
      await abrirOv(p);
      expect(await sinScrollH(p)).toBe(true);
      await p.waitForTimeout(500);
      await p.locator('#plov-list-dia .pcal-endia').scrollIntoViewIfNeeded();
      const s1 = SHOT('grilla-' + w); if (s1) await p.screenshot(s1);
      await p.evaluate(() => { document.querySelectorAll('.show').forEach((e) => e.classList.remove('show')); document.body.style.overflow = ''; });
      await p.evaluate(() => { _switchTabNow('vida', document.querySelector('.nav-btn[data-tab="vida"]'), false); renderDayPlanner(); document.getElementById('dayPlannerList').scrollIntoView({ block: 'center' }); });
      await p.waitForTimeout(500);
      expect(await sinScrollH(p)).toBe(true);
      const s2 = SHOT('lista-' + w); if (s2) await p.screenshot(s2);
    }
  });
});
