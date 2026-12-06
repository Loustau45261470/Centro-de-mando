// Tanda 7 · Grupo A — J3 «Próximo final» (reloj en vivo, luces de horas de estudio, días con lugar libre),
// J6 «Día de examen» (variante U1: hora de salida, qué llevar, ¿Cómo te fue?) y J5 recortado (final en N días en el Pomodoro).
// Reloj fijo: martes 24/11/2026. Con T7A_SHOTS=<carpeta> guarda capturas de cada pieza (390 o 1280 según el proyecto).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.T7A_SHOTS || '';
const HOY = '2026-11-24';
const FIJAR = (page, h, m = 0, s = 0) => page.clock.setFixedTime(new Date(2026, 10, 24, h, m, s));
const XSS = '<img src=x onerror=alert(1)>';

async function vista(page, testInfo) {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
}
async function foto(page, loc, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const irConocimiento = async (page) => { await page.click('.nav-btn[data-tab="conocimiento"]'); };

// Carrera: a1 aprobada, a2 «Beta» (materia del final), a3 «Gamma». `final`: { fecha, hora?, plan?, materia?, extra? }
async function armar(page, { final, nombre = 'Beta', horas = true, plan = true, bloques = true, pomo = true } = {}) {
  await page.evaluate(({ final, nombre, horas, plan, bloques, pomo }) => {
    S.lawProgress = { years: [{ id: 'y1', label: 'Primer Año', subjects: [
      { id: 'a1', name: 'Alfa', done: true, grade: 7 },
      { id: 'a2', name: nombre, done: false },
      { id: 'a3', name: 'Gamma', done: false },
    ] }] };
    S.carrera = { regular: {}, pick: {} };
    S.dayPlan = {}; S.pomodoroHistory = []; S.goals = S.goals || {};
    const fila = { id: 'r1', subject: nombre, subjectId: 'a2', fechaTipo: 'exacta', fecha: final.fecha, target: _lawTargetDeISO(final.fecha) };
    if (horas && final.hora) { fila.hora = final.hora; fila.durMin = final.durMin || 120; }
    S.lawPlan = [fila];
    const f = { id: 'f1', materia: nombre, subjectId: 'a2', fecha: final.fecha, tipo: 'Final Oral', done: false, doneEl: null, lawPlanId: 'r1' };
    if (plan) f.plan = { horasSemana: 6, dias: [1, 2, 3, 4, 5], hora: '18:00', creado: '2026-11-20', totalHoras: 20 };
    S.sgc = S.sgc || {};
    S.sgc.finales = [f];
    if (plan && bloques) {
      const bl = (date, dur) => { (S.dayPlan[date] = S.dayPlan[date] || { tasks: [] }).tasks.push({ id: 'b' + date, text: 'Estudiar ' + nombre, area: 'conocimiento', priority: 2, time: '18:00', duration: dur, habit: null, done: false, studyPlan: 'f1' }); };
      bl('2026-11-25', 120); bl('2026-11-27', 60);
    }
    if (pomo) S.pomodoroHistory = [{ id: 'p1', date: '2026-11-21', minutes: 240, full: true, ts: 1, subjectId: 'a2', materia: nombre }];
    saveState();
    Finales.renderPrincipal();
  }, { final, nombre, horas, plan, bloques, pomo });
}
const finalDe = (page) => page.evaluate(() => S.sgc.finales[0] || null);
const recargar = async (page) => {
  await page.reload();
  await waitForBoot(page);
  if (await page.locator('#login-user').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) await completeLoginOverlay(page);
};

test.describe('Tanda 7 A', () => {
  test.beforeEach(async ({ cmPage: page }, testInfo) => {
    await vista(page, testInfo);
    await FIJAR(page, 11, 20, 5);
  });

  // ───────── J3 ─────────
  test.describe('J3 Próximo final', () => {
    test('muestra reloj, horas hechas / planificadas / faltan y días con lugar libre con los datos sembrados', async ({ cmPage: page, consoleErrors }) => {
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' } });
      await irConocimiento(page);
      const c = page.locator('#t7-proximo-final');
      await expect(c).toBeVisible();
      await expect(c.locator('.t7-ev')).toHaveText('Lunes 30 de noviembre · 09:00');
      await expect(c.locator('.t7-mat')).toHaveText('Beta');
      // 24/11 11:20:05 → 30/11 09:00 = 5 d 21 h 39 min 55 s
      await expect(c.locator('.t7-d')).toHaveText('5');
      await expect(c.locator('.t7-h')).toHaveText('21');
      await expect(c.locator('.t7-m')).toHaveText('39');
      await expect(c.locator('.t7-s')).toHaveText('55');
      // 4 h estudiadas (Pomodoro) + 3 h planificadas (bloques del plan) de 20 sugeridas → faltan 13
      await expect(c.locator('.t7-mt b')).toContainText('7 de 20 h sugeridas');
      await expect(c.locator('.t7-st')).toHaveText('Faltan 13 h');
      await expect(c.locator('.t7-hr i.dn')).toHaveCount(4);
      await expect(c.locator('.t7-hr i.pl')).toHaveCount(3);
      await expect(c.locator('.t7-hr i.ms')).toHaveCount(13);
      // días: 24..29 + FINAL; el 25 tiene 2 h planificadas (18-20) y lugar libre, el 27 una hora
      await expect(c.locator('.t7-day[data-date]')).toHaveCount(6);
      await expect(c.locator('.t7-day.ex')).toHaveCount(1);
      await expect(c.locator('.t7-day[data-date="2026-11-25"] .t7-stk i.p')).toHaveCount(2);
      await expect(c.locator('.t7-day[data-date="2026-11-25"] .t7-stk i.f')).toHaveCount(3);
      await expect(c.locator('.t7-day[data-date="2026-11-27"] .t7-stk i.p')).toHaveCount(1);
      await expect(c.locator('.t7-sug')).toContainText('Te faltan 13 h');
      await foto(page, c, 'j3');
      expect(consoleErrors).toEqual([]);
    });

    test('el reloj corre en vivo y cuenta en el reloj fijado', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' } });
      await irConocimiento(page);
      const s = page.locator('#t7-proximo-final .t7-s');
      await expect(s).toHaveText('55');
      await FIJAR(page, 11, 20, 12);
      await expect.poll(() => s.textContent()).toBe('48');   // el tick propio de la app (1 s) lee el reloj nuevo
    });

    test('sin hora cargada no inventa horas: muestra «sin hora cargada» y solo los días', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30' } });
      await irConocimiento(page);
      const c = page.locator('#t7-proximo-final');
      await expect(c.locator('.t7-ev')).toHaveText('Lunes 30 de noviembre · sin hora cargada');
      await expect(c.locator('.t7-big')).toHaveText('6');
      await expect(c.locator('.t7-hms')).toHaveCount(0);
    });

    test('sin plan de estudio no inventa horas sugeridas y ofrece armarlo; sin finales la card no ocupa lugar', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' }, plan: false });
      await irConocimiento(page);
      const c = page.locator('#t7-proximo-final');
      await expect(c.locator('.t7-vacio')).toContainText('Todavía no armaste el plan de estudio');
      await expect(c.locator('.t7-hr')).toHaveCount(0);
      await page.evaluate(() => { S.lawPlan = []; S.sgc.finales = []; Finales.renderPrincipal(); });   // sin la fila del plan, que si no recrea el final
      await expect(c).toBeEmpty();
      await expect.poll(async () => (await c.boundingBox())?.height || 0).toBe(0);
    });

    test('tocar un día con lugar libre suma una hora de estudio al plan y sobrevive a una recarga', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' } });
      await irConocimiento(page);
      const c = page.locator('#t7-proximo-final');
      await c.locator('.t7-day[data-date="2026-11-26"]').click();
      await expect(c.locator('.t7-mt b')).toContainText('8 de 20 h sugeridas');
      await expect(c.locator('.t7-day[data-date="2026-11-26"] .t7-stk i.p')).toHaveCount(1);
      const t = await page.evaluate(() => S.dayPlan['2026-11-26'].tasks);
      expect(t).toHaveLength(1);
      expect(t[0]).toMatchObject({ time: '08:00', duration: 60, studyPlan: 'f1', text: 'Estudiar Beta' });
      await recargar(page);
      await irConocimiento(page);
      await expect(page.locator('#t7-proximo-final .t7-mt b')).toContainText('8 de 20 h sugeridas');
    });

    test('escapa el nombre de la materia', async ({ cmPage: page }) => {
      let dialogo = false; page.on('dialog', (d) => { dialogo = true; d.dismiss(); });
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' }, nombre: XSS });
      await irConocimiento(page);
      const c = page.locator('#t7-proximo-final');
      await expect(c.locator('.t7-mat')).toHaveText(XSS);
      await expect(c.locator('img')).toHaveCount(0);
      expect(dialogo).toBe(false);
    });

    test('390 sin scroll horizontal y con reducir movimiento no hay animación', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' } });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await irConocimiento(page);
      await expect(page.locator('#t7-proximo-final .t7-hr i.ms').first()).toBeVisible();
      expect(await sinScrollH(page)).toBe(true);
      await expect.poll(() => page.locator('#t7-proximo-final .t7-hr i.ms').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    });
  });

  // ───────── J6 ─────────
  test.describe('J6 Día de examen (U1)', () => {
    test('el día del final toma la cabecera: salida con margen fijo de 1 h, qué llevar, y desaparece si el final es otro día', async ({ cmPage: page, consoleErrors }) => {
      await FIJAR(page, 12, 0, 0);
      await armar(page, { final: { fecha: HOY, hora: '14:00' } });
      await irConocimiento(page);
      const x = page.locator('#t7-examen');
      await expect(x).toBeVisible();
      await expect(page.locator('#tab-conocimiento')).toHaveClass(/t7-dia-examen/);
      await expect(page.locator('#tab-conocimiento .tab-header')).toBeHidden();
      await expect(x.locator('.t7-xey')).toContainText('HOY RINDÉS · FINAL ORAL');
      await expect(x.locator('.t7-xmat')).toHaveText('Beta');
      await expect(x.locator('.t7-xcd')).toContainText('Salí a las 13:00');
      await expect(x.locator('.t7-xcd .t7-h')).toHaveText('2');
      await expect(x.locator('.t7-xcd .t7-m')).toHaveText('00');
      await expect(x.locator('.t7-xllt')).toHaveText('Qué llevar · 0 de 5');
      // casillas chicas y a la derecha del texto
      const caja = await x.locator('.t7-xck label').first().boundingBox(), ck = await x.locator('.t7-xck .t7-ck').first().boundingBox();
      expect(ck.width).toBeLessThanOrEqual(18);
      expect(ck.x).toBeGreaterThan(caja.x + caja.width / 2);
      await foto(page, x, 'j6');
      expect(consoleErrors).toEqual([]);
      // mañana: no hay card ni cabecera tomada
      await armar(page, { final: { fecha: '2026-11-25', hora: '14:00' } });
      await expect(x).toBeHidden();
      await expect(page.locator('#tab-conocimiento')).not.toHaveClass(/t7-dia-examen/);
      await expect(page.locator('#tab-conocimiento .tab-header')).toBeVisible();
      // ayer sin cerrar (vencido): tampoco
      await armar(page, { final: { fecha: '2026-11-23', hora: '14:00' } });
      await expect(x).toBeHidden();
    });

    test('sin hora cargada no inventa hora de salida', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: HOY } });
      await irConocimiento(page);
      const x = page.locator('#t7-examen');
      await expect(x).toBeVisible();
      await expect(x.locator('.t7-xmeta')).toContainText('Sin hora cargada');
      await expect(x.locator('.t7-xcd')).not.toContainText('Salí a las');
    });

    test('las casillas de qué llevar se guardan por final y sobreviven a una recarga', async ({ cmPage: page }) => {
      await FIJAR(page, 12, 0, 0);
      await armar(page, { final: { fecha: HOY, hora: '14:00' } });
      await irConocimiento(page);
      const x = page.locator('#t7-examen');
      await x.locator('.t7-xck label', { hasText: 'DNI' }).locator('input').check();
      await x.locator('.t7-xck label', { hasText: 'Libreta' }).locator('input').check();
      await expect(x.locator('.t7-xllt')).toHaveText('Qué llevar · 2 de 5');
      expect((await finalDe(page)).llevar).toEqual(['dni', 'libreta']);
      await recargar(page);
      await FIJAR(page, 12, 0, 0);
      await irConocimiento(page);
      await expect(page.locator('#t7-examen .t7-xllt')).toHaveText('Qué llevar · 2 de 5');
      await expect(page.locator('#t7-examen .t7-xck label', { hasText: 'DNI' }).locator('input')).toBeChecked();
    });

    test('pasada la hora aparece «¿Cómo te fue?»: Aprobé con nota cierra el final por el camino de Finales y sobrevive a una recarga', async ({ cmPage: page }) => {
      await FIJAR(page, 12, 0, 0);
      await armar(page, { final: { fecha: HOY, hora: '14:00' } });
      await irConocimiento(page);
      const x = page.locator('#t7-examen');
      await expect(x.locator('.t7-xq')).toHaveCount(0);
      await FIJAR(page, 16, 5, 0);   // 14:00 + 2 h de duración por defecto
      await expect(x.locator('.t7-xq')).toHaveText('¿Cómo te fue en Beta?');   // lo detecta el tick de la app
      await foto(page, x, 'j6-despues');
      await x.getByRole('button', { name: 'Aprobé', exact: true }).click();   // sin nota no cierra
      expect((await finalDe(page)).done).toBe(false);
      await x.locator('#t7-nota').selectOption('8');
      await x.getByRole('button', { name: 'Aprobé', exact: true }).click();
      await expect(x).toBeHidden();
      await expect(page.locator('#tab-conocimiento')).not.toHaveClass(/t7-dia-examen/);
      const est = await page.evaluate(() => ({ f: S.sgc.finales[0], s: S.lawProgress.years[0].subjects.find((s) => s.id === 'a2') }));
      expect(est.f).toMatchObject({ done: true, aprobo: true });
      expect(est.s).toMatchObject({ done: true, grade: 8 });
      await recargar(page);
      const post = await page.evaluate(() => ({ f: S.sgc.finales[0], s: S.lawProgress.years[0].subjects.find((s) => s.id === 'a2') }));
      expect(post.f.done).toBe(true);
      expect(post.s).toMatchObject({ done: true, grade: 8 });
      await FIJAR(page, 16, 10, 0);
      await irConocimiento(page);
      await expect(page.locator('#t7-examen')).toBeHidden();
    });

    test('«Desaprobé / no rendí» cierra el final sin tocar la carrera; «Ya rendí» sirve cuando no hay hora', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: HOY } });
      await irConocimiento(page);
      const x = page.locator('#t7-examen');
      await x.locator('button', { hasText: 'Ya rendí' }).click();
      await expect(x.locator('.t7-xq')).toBeVisible();
      await x.locator('button', { hasText: 'Desaprobé / no rendí' }).click();
      await expect(x).toBeHidden();
      const est = await page.evaluate(() => ({ f: S.sgc.finales[0], s: S.lawProgress.years[0].subjects.find((s) => s.id === 'a2') }));
      expect(est.f.done).toBe(true);
      expect(est.s.done).toBe(false);
      expect(est.s.grade).toBeUndefined();
    });

    test('escapa el nombre de la materia', async ({ cmPage: page }) => {
      let dialogo = false; page.on('dialog', (d) => { dialogo = true; d.dismiss(); });
      await FIJAR(page, 12, 0, 0);
      await armar(page, { final: { fecha: HOY, hora: '14:00' }, nombre: XSS });
      await irConocimiento(page);
      const x = page.locator('#t7-examen');
      await expect(x.locator('.t7-xmat')).toHaveText(XSS);
      await expect(x.locator('img')).toHaveCount(0);
      await FIJAR(page, 16, 5, 0);
      await expect(x.locator('.t7-xq')).toHaveText('¿Cómo te fue en ' + XSS + '?');
      await expect(x.locator('img')).toHaveCount(0);
      expect(dialogo).toBe(false);
    });

    test('390 sin scroll horizontal y con reducir movimiento no hay animación', async ({ cmPage: page }) => {
      await FIJAR(page, 12, 0, 0);
      await armar(page, { final: { fecha: HOY, hora: '14:00' } });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await irConocimiento(page);
      await expect(page.locator('#t7-examen')).toBeVisible();
      expect(await sinScrollH(page)).toBe(true);
      await expect.poll(() => page.locator('#t7-examen .t7-dot').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    });
  });

  // ───────── J5 recortado ─────────
  test.describe('J5 final en el Pomodoro', () => {
    test('con materia que tiene final: «Final en N días» y avance hacia las horas sugeridas; sin final de esa materia no muestra nada', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30', hora: '09:00' } });
      await page.evaluate(() => openSesionEstudioOverlay());
      const l = page.locator('#ov-pomodoro .t7-pomo-final');
      await expect(page.locator('#pomo-materia-sel')).toHaveValue('a2');
      await expect(l).toBeVisible();
      await expect(l.locator('b')).toHaveText('Final en 6 días');
      await expect(l.locator('.t7-pomo-h')).toHaveText('4 de 20 h sugeridas');
      await expect(l.locator('.t7-pomo-leds i.on')).toHaveCount(4);   // 4/20 de 20 luces
      await foto(page, page.locator('#ov-pomodoro'), 'j5');
      await page.selectOption('#pomo-materia-sel', 'a3');   // otra materia, sin final
      await expect(page.locator('#ov-pomodoro .t7-pomo-final')).toHaveCount(0);
      await page.selectOption('#pomo-materia-sel', '');
      await expect(page.locator('#ov-pomodoro .t7-pomo-final')).toHaveCount(0);
    });

    test('final sin plan de estudio: solo los días, sin inventar horas; y también se ve con el bloque en marcha', async ({ cmPage: page }) => {
      await armar(page, { final: { fecha: '2026-11-30' }, plan: false });
      await page.evaluate(() => openSesionEstudioOverlay());
      const l = page.locator('#ov-pomodoro .t7-pomo-final');
      await expect(l).toContainText('Final en 6 días');
      await expect(l).toContainText('sin plan de estudio');
      await expect(l.locator('.t7-pomo-leds')).toHaveCount(0);
      await page.click('#ov-pomodoro .pomo-start');
      await expect(page.locator('#ov-pomodoro .pomo-materia-tag')).toBeVisible();
      await expect(page.locator('#ov-pomodoro .t7-pomo-final')).toContainText('Final en 6 días');
    });
  });
});
