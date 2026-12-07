// Tanda 7 · Grupo B — J1 «Peso y sensaciones por sesión» (Progreso), J2 «Semana de entrenamiento» (card de Salud) y J7 «Tus noches» (Bienestar).
// Reloj fijo: martes 24/11/2026 11:20. Datos sembrados a mano; las cuentas esperadas están hechas aparte (comentadas en cada caso).
// Con T7B_SHOTS=<carpeta> guarda capturas de cada pieza (390 o 1280 según el proyecto).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

test.describe.configure({ timeout: 90000 });
const SHOTS = process.env.T7B_SHOTS || '';
const XSS = '<img src=x onerror=alert(1)>';
const FIJAR = page => page.clock.setFixedTime(new Date(2026, 10, 24, 11, 20, 0));

async function vista(page, testInfo) {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
}
async function foto(page, loc, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}
const sinScrollH = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const irSalud = page => page.click('.nav-btn[data-tab="salud"]');
const irGym = async page => { await irSalud(page); await expect(page.locator('#t7b-semana-card')).toHaveCount(0); await page.evaluate(() => { openGymOverlay(); setEntTab('progreso'); }); await expect(page.locator('#ov-gym.show #t7b-semana-card')).toBeVisible(); };   // desde 2026-12-07 la semana vive arriba de Progreso, en el overlay de Entrenamiento

// ── Datos ──
// Press banca (10 sesiones, rutina Push) y un ejercicio con nombre malicioso (3 sesiones). Fechas, pesos y «cómo salió» a mano:
const FECHAS = ['2026-09-23', '2026-09-30', '2026-10-07', '2026-10-14', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18', '2026-11-23'];
const PESO = [60, 62.5, 62.5, 62.5, 65, 65, 62.5, 67.5, 67.5, 70];
const INT = [6, 7, null, 8, 8, 7, 9, 8, 8, 9];     // sesión 3: sin nada cargado; sesión 6: solo intensidad
const CON = [5, 6, null, 6, 8, null, 4, 8, 7, 9];
const SEN = [3, 4, null, 4, 5, null, 2, 5, 4, 5];  // 1-5: Mal, Flojo, Normal, Bien, Genial
const NOCHES = [   // [fecha, acostarse, levantarse, calidad]
  ['2026-11-11', '00:30', '07:30', 4], ['2026-11-12', '01:00', '08:30', 3], ['2026-11-13', '23:30', '07:00', 4], ['2026-11-14', '00:00', '07:30', 5],
  ['2026-11-15', '02:00', '09:00', 2], ['2026-11-16', '00:15', '07:30', 4], ['2026-11-17', '23:45', '07:15', 4], ['2026-11-18', '00:45', '08:00', 3],
  ['2026-11-19', '00:00', '07:00', 5], ['2026-11-20', '01:30', '09:30', 3], ['2026-11-21', '00:30', '08:00', null], ['2026-11-22', '23:30', '07:30', 4],
  ['2026-11-23', '00:00', null, 4],
];

async function sembrar(page, { j1 = true, plan = true, sueno = true, ideal = true, medidas = true } = {}) {
  await page.evaluate(({ FECHAS, PESO, INT, CON, SEN, NOCHES, XSS, j1, plan, sueno, ideal, medidas }) => {
    const lib = (id, name, muscle) => ({ id, name, equipment: 'Barra', muscle, defaultSets: 3, defaultRestSecs: 90, archived: false });
    S.exerciseLibrary = [lib('lib-bp', 'Press banca', 'Pecho'), lib('lib-xss', XSS, 'Espalda')];
    S.routines = [
      { id: 'rtnA', name: 'Push', icon: '💪', exercises: [{ id: 'ia', libId: 'lib-bp' }] },
      { id: 'rtnB', name: 'Pierna', icon: '🦵', exercises: [{ id: 'ic', libId: 'lib-bp' }] },
    ];
    S._libMigrated = true;   // si no, la migración de la biblioteca vuelve a armar el historial desde routineLog y duplica las sesiones
    S.activeRtnSession = null; S.routineLog = {}; S.exerciseHistory = {}; S.actividadesHechas = {}; S.planEntreno = PlanEntreno.vacio();
    S.sleepLog = {}; S.habitTrackers = S.habitTrackers || {}; S.habitTrackers.salud = [];
    const sesion = (id, date, extra) => ({ id, date, duration: 3600, sets: 5, vol: 1000, exSets: {}, ...extra });
    if (j1) {
      S.routineLog.rtnA = FECHAS.map((f, i) => {
        const sets = i === 6 ? [5, 5, 5, 5, 4].map(r => ({ weight: PESO[i], reps: r })) : [1, 2, 3, 4, 5].map(() => ({ weight: PESO[i], reps: 5 }));
        const med = {}; if (INT[i]) med.int = INT[i]; if (CON[i]) med.con = CON[i]; if (SEN[i]) med.sens = SEN[i];
        const e = sesion('s' + i, f, { duration: f === '2026-11-23' ? 3720 : 3600, exSets: { ia: sets }, exInfo: { ia: { libId: 'lib-bp', n: 'Press banca' } } });
        if (medidas && Object.keys(med).length) e.exMedidas = { ia: med };
        if (f === '2026-11-23') { e.cumplido = 'si'; e.proposito = 'Llegar a 70 kg en banca'; e.propositoPrevio = true; }
        return e;
      });
      S.exerciseHistory['lib-bp'] = FECHAS.map((f, i) => ({ date: f, routineId: 'rtnA', sets: S.routineLog.rtnA[i].exSets.ia }));
      // el ejercicio con nombre malicioso: 3 sesiones sueltas, solo en el historial (las tarjetas viejas de rutinas no escapan los nombres, así que no va en ninguna rutina)
      S.exerciseHistory['lib-xss'] = ['2026-11-04', '2026-11-11', '2026-11-18'].map((f, k) => ({ date: f, routineId: 'rtnA', sets: [{ weight: 30 + k * 5, reps: 8 }] }));
    }
    if (plan) {
      const it = (uid, tipo, v) => ({ uid, o: 0, franja: 'manana', tipo, ...(tipo === 'rutina' ? { id: v } : { clave: v }) });
      S.planEntreno.fijo = {
        0: { u0: it('u0', 'rutina', 'rtnA') }, 1: { u1: it('u1', 'actividad', 'jiujitsu') }, 3: { u3: it('u3', 'rutina', 'rtnB') },
        4: { u4: it('u4', 'actividad', 'boxeo') }, 5: { u5: it('u5', 'rutina', 'rtnA') },
      };
      // esta semana (23-29/11): lunes Push 62 min cumplido; martes (hoy) jiujitsu 80 min + resistencia 35 min fuera del plan
      if (!j1) S.routineLog.rtnA = [sesion('s9', '2026-11-23', { duration: 3720, cumplido: 'si', proposito: 'Llegar a 70 kg en banca', propositoPrevio: true })];
      const ah = (f, clave, det) => { S.actividadesHechas['ah' + f + clave + 'manana'] = { fecha: f, clave, franja: 'manana', ...det }; };
      ah('2026-11-24', 'jiujitsu', { duracionMin: 80, proposito: 'Salida de guardia cerrada' });
      ah('2026-11-24', 'resistencia', { duracionMin: 35 });
      // semana pasada (16-22/11): Push 64 (sí), jiujitsu 85 (propósito sin marcar), Pierna 70 (a medias), boxeo SIN hacer, Push 58 (no), jiujitsu 75 fuera del plan
      S.routineLog.rtnA = (S.routineLog.rtnA || []).concat([
        sesion('p1', '2026-11-16', { duration: 3840, cumplido: 'si', proposito: 'Banca 67,5 kg 5x5', propositoPrevio: true }),
        sesion('p5', '2026-11-21', { duration: 3480, cumplido: 'no', proposito: 'Doce rounds', propositoPrevio: true })]);
      S.routineLog.rtnB = [sesion('p3', '2026-11-19', { duration: 4200, cumplido: 'medias', proposito: 'Sentadilla 95 kg', propositoPrevio: true })];
      ah('2026-11-17', 'jiujitsu', { duracionMin: 85, proposito: 'Tres raspadas' });
      ah('2026-11-22', 'jiujitsu', { duracionMin: 75 });
    }
    if (sueno) {
      NOCHES.forEach(([f, bed, wake, q]) => { S.sleepLog[f] = { bedtime: bed, ...(wake ? { waketime: wake } : {}), wellness: q ? { sleepQuality: q } : {}, notes: '' }; });
    }
    if (ideal) {
      S.habitTrackers.salud = [
        { id: 'hs1', name: 'Dormir temprano', days: {}, auto: { type: 'sleep', metric: 'bed_before', hora: '00:30' } },
        { id: 'hs2', name: 'Levantarme temprano', days: {}, auto: { type: 'sleep', metric: 'wake_in', desde: '07:00', hasta: '08:00' } },
      ];
    }
    saveState();
    renderSaludTab(); _renderWellnessStrips();
  }, { FECHAS, PESO, INT, CON, SEN, NOCHES, XSS, j1, plan, sueno, ideal, medidas });
}
async function abrirProgreso(page) {
  await page.evaluate(() => { openGymOverlay(); renderRutinas(); });
  await page.waitForSelector('#rutinas-wrap .pe-root');
  await page.locator('#rutinas-wrap .pe-tab', { hasText: 'Progreso' }).click();
  await page.waitForSelector('#t7b-j1');
}
// Hace clic en la columna i del gráfico (misma fórmula que la pantalla: etiquetas a la izquierda y N columnas iguales).
async function columna(page, plot, i, n) {
  await page.locator(plot + ' svg').scrollIntoViewIfNeeded();
  const b = await page.locator(plot + ' svg').boundingBox(), j7 = plot.includes('j7'), lab = j7 ? (b.width < 560 ? 40 : 52) : (b.width < 560 ? 34 : 118), cw = (b.width - lab) / n;
  await page.mouse.click(b.x + lab + (i + .5) * cw, b.y + b.height / 2);
}
const encendidas = (loc, nombre) => loc.locator('.t7b-m', { hasText: nombre }).locator('.t7b-seg i.on').count();
const snapS = page => page.evaluate(() => JSON.stringify(S));

test.describe('Tanda 7 B', () => {
  test.beforeEach(async ({ cmPage: page }, testInfo) => { await vista(page, testInfo); await FIJAR(page); });

  // ───────── J1 ─────────
  test.describe('J1 Peso y sensaciones por sesión', () => {
    test('reemplaza «Evolución por ejercicio»: peso y las tres medidas de la última sesión, y la lectura calculada a mano', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await abrirProgreso(page);
      const c = page.locator('#t7b-j1');
      await expect(page.locator('#prg-evo')).toHaveCount(0);
      await expect(c.locator('.prg-h')).toHaveText('Peso y sensaciones por sesión');
      await expect(c.locator('.t7b-sub')).toHaveText('Últimas 10 sesiones');
      // arranca en la última sesión (23/11, 70 kg, 5×5; intensidad 9, concentración 9, sensación Genial = 5)
      await expect(c.locator('.t7b-w .t7b-lbl')).toHaveText('Sesión 10 · 23/11 · 5×5');
      await expect(c.locator('.t7b-w .t7b-big')).toHaveText('70kg');
      await expect(c.locator('.t7b-w .t7b-hint')).toHaveText('+2,5 kg vs la anterior');
      await expect(c.locator('.t7b-m', { hasText: 'Intensidad' }).locator('b')).toHaveText('9 /10');
      await expect(c.locator('.t7b-m', { hasText: 'Sensación' }).locator('b')).toHaveText('Genial /5');
      expect(await encendidas(c, 'Intensidad')).toBe(9);
      expect(await encendidas(c, 'Concentración')).toBe(9);
      expect(await encendidas(c, 'Sensación')).toBe(5);
      // celdas con valor: intensidad 9 (todas menos la sesión 3), concentración 8 (sin sesiones 3 y 6), sensación 8 → 25; el resto, vacías (punteadas)
      await expect(c.locator('.t7b-cell')).toHaveCount(25);
      await expect(c.locator('#t7b-plot svg rect[stroke-dasharray="3 3"]')).toHaveCount(5);
      // lectura: sensación Bien o Genial (4-5) en las sesiones 2,4,5,8,9,10 → en las 6 subió o mantuvo; Mal o Flojo (1-2) solo la 7 (62,5 < 65) → no pudo subir
      await expect(c.locator('#t7b-ins')).toHaveText('Lectura: en las 6 sesiones con sensación Bien o Genial, subiste o mantuviste el peso en 6. En la única con Mal o Flojo, no pudiste subir.');
      await foto(page, c, 'j1');
      expect(await sinScrollH(page)).toBe(true);
      expect(consoleErrors).toEqual([]);
    });

    test('tocar una sesión marca esa columna en las cuatro cosas; una sesión sin «cómo salió» muestra guiones, no ceros', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await abrirProgreso(page);
      const c = page.locator('#t7b-j1');
      await columna(page, '#t7b-plot', 6, 10);   // 04/11: 62,5 kg, 5 series (la última de 4 reps), intensidad 9, concentración 4, sensación Flojo
      await expect(c.locator('.t7b-w .t7b-lbl')).toHaveText('Sesión 7 · 04/11 · 5 series');
      await expect(c.locator('.t7b-w .t7b-big')).toHaveText('62,5kg');
      await expect(c.locator('.t7b-w .t7b-hint')).toHaveText('-2,5 kg vs la anterior');
      await expect(c.locator('.t7b-m', { hasText: 'Concentración' }).locator('b')).toHaveText('4 /10');
      await expect(c.locator('.t7b-m', { hasText: 'Sensación' }).locator('b')).toHaveText('Flojo /5');
      expect(await encendidas(c, 'Concentración')).toBe(4);
      expect(await encendidas(c, 'Sensación')).toBe(2);
      await columna(page, '#t7b-plot', 2, 10);   // 07/10: sin «cómo salió»
      await expect(c.locator('.t7b-w .t7b-lbl')).toHaveText('Sesión 3 · 07/10 · 5×5');
      await expect(c.locator('.t7b-m', { hasText: 'Intensidad' }).locator('b')).toHaveText('—');
      await expect(c.locator('.t7b-m', { hasText: 'Sensación' }).locator('b')).toHaveText('—');
      expect(await encendidas(c, 'Intensidad')).toBe(0);
      await columna(page, '#t7b-plot', 0, 10);
      await expect(c.locator('.t7b-w .t7b-hint')).toHaveText('primera sesión del gráfico');
      expect(consoleErrors).toEqual([]);
    });

    test('cambiar de ejercicio cambia la serie; el nombre malicioso se escapa y no ejecuta nada', async ({ cmPage: page, consoleErrors }) => {
      let alerta = false; page.on('dialog', d => { alerta = true; d.dismiss(); });
      await sembrar(page);
      await abrirProgreso(page);
      const chip = page.locator('#t7b-j1 .prg-chip', { hasText: 'onerror' });
      await expect(chip).toHaveText(XSS);
      await expect(page.locator('#t7b-j1 img, #rutinas-wrap img[src="x"]')).toHaveCount(0);
      await chip.click();
      const c = page.locator('#t7b-j1');
      await expect(c.locator('.prg-chip.on')).toHaveText(XSS);
      await expect(c.locator('.t7b-w .t7b-lbl')).toHaveText('Sesión 3 · 18/11 · 1×8');   // 3 sesiones: 30, 35 y 40 kg
      await expect(c.locator('.t7b-w .t7b-big')).toHaveText('40kg');
      await expect(c.locator('.t7b-w .t7b-hint')).toHaveText('+5 kg vs la anterior');
      await expect(c.locator('.t7b-cell')).toHaveCount(0);   // sin «cómo salió»: ninguna luz inventada
      await expect(c.locator('#t7b-ins')).toContainText('Todavía no hay sesiones con la sensación cargada');
      await page.locator('#t7b-j1 .prg-chip', { hasText: 'Press banca' }).click();
      await expect(page.locator('#t7b-j1 .t7b-w .t7b-big')).toHaveText('70kg');
      expect(alerta).toBe(false);
      expect(consoleErrors).toEqual([]);
    });

    test('estados vacíos: sin historial se dice; sin sensaciones cargadas no hay lectura inventada', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page, { j1: false });
      await abrirProgreso(page);
      await expect(page.locator('#t7b-j1')).toContainText('Todavía no hay ejercicios con historial.');
      await expect(page.locator('#t7b-plot')).toHaveCount(0);
      await sembrar(page, { medidas: false });
      await abrirProgreso(page);
      await expect(page.locator('#t7b-j1 .t7b-cell')).toHaveCount(0);
      await expect(page.locator('#t7b-j1 .t7b-m b').first()).toHaveText('—');
      await expect(page.locator('#t7b-ins')).toContainText('Todavía no hay sesiones con la sensación cargada');
      expect(consoleErrors).toEqual([]);
    });

    test('390 sin scroll horizontal y con «reducir movimiento» no se anima nada', async ({ cmPage: page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await sembrar(page);
      await abrirProgreso(page);
      await expect(page.locator('#t7b-j1 .t7b-cell').first()).toBeVisible();
      await expect(page.locator('#t7b-j1')).not.toHaveClass(/t7b-play/);
      expect(await page.locator('#t7b-j1 .t7b-line').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
      expect(await sinScrollH(page)).toBe(true);
    });

    test('con movimiento, la animación arranca y termina sola (se espera el estado final)', async ({ cmPage: page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await sembrar(page);
      await abrirProgreso(page);
      await expect.poll(() => page.locator('#t7b-j1').evaluate(el => el.classList.contains('t7b-play')), { timeout: 8000 }).toBe(false);
      await expect(page.locator('#t7b-j1 .t7b-line')).toBeVisible();
    });
  });

  // ───────── J2 ─────────
  test.describe('J2 Semana de entrenamiento', () => {
    test('esta semana: hechos, minutos contra los mismos días de la anterior, propósitos y cápsulas con los datos sembrados', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await irGym(page);
      const c = page.locator('#t7b-semana-card');
      await expect(c).toBeVisible();
      // hechos: Push (lun) + Jiujitsu (mar) del plan, 1 fuera del plan (resistencia) · plan = 2 hechos + Pierna, Boxeo, Push pendientes = 5
      await expect(c.locator('[data-hechos]')).toHaveText('2/ 5');
      await expect(c.locator('.t7b-k > div').nth(0).locator('.t7b-sub2')).toHaveText('2 del plan + 1 fuera del plan');
      await expect(c.locator('.t7b-k > div').nth(0).locator('.t7b-leds i')).toHaveCount(6);
      await expect(c.locator('.t7b-k > div').nth(0).locator('.t7b-leds i.ex')).toHaveCount(1);
      // minutos: 62 + 80 + 35 = 177; lunes y martes de la semana pasada: 64 + 85 = 149 → +28
      await expect(c.locator('[data-min]')).toHaveText('177min');
      await expect(c.locator('.t7b-k > div').nth(1).locator('.t7b-sub2')).toHaveText('+28 min vs lunes a martes de la semana pasada');
      // propósitos: solo el del lunes se marcó (sí); el de jiujitsu quedó sin marcar
      await expect(c.locator('[data-prop]')).toHaveText('1/ 1');
      await expect(c.locator('.t7b-k > div').nth(2).locator('.t7b-sub2')).toHaveText('1 sí · 0 a medias · 0 no · 1 sin marcar si se cumplió');
      await expect(c.locator('[data-sin]')).toHaveText('0');
      // cápsulas: lunes y martes llenas, jueves/viernes/sábado planeadas, miércoles y domingo descanso
      await expect(c.locator('.t7b-d')).toHaveCount(7);
      await expect(c.locator('.t7b-cap .f')).toHaveCount(2);
      await expect(c.locator('.t7b-cap.plan')).toHaveCount(3);
      await expect(c.locator('.t7b-cap.rest')).toHaveCount(2);
      await expect(c.locator('.t7b-d').nth(0).locator('.t7b-min')).toHaveText("62'");
      await expect(c.locator('.t7b-d').nth(1).locator('.t7b-min')).toHaveText("115'");
      await expect(c.locator('.t7b-d').nth(0).locator('.t7b-pg')).toHaveClass(/si/);
      await expect(c.locator('.t7b-d').nth(1).locator('.t7b-pg')).toHaveClass(/na/);
      await expect(c.locator('.t7b-d.hoy')).toHaveCount(1);
      // el día de hoy, ya hecho, y el detalle por día
      await c.locator('.t7b-d').nth(1).click();
      await expect(c.locator('#t7b-det')).toContainText('Martes 24 · Jiujitsu · 80 min · propósito «Salida de guardia cerrada» → sin marcar si se cumplió');
      await expect(c.locator('#t7b-det')).toContainText('Resistencia · 35 min · fuera del plan, suma igual · sin propósito cargado');
      // jueves: planeado, todavía sin hacer; con un nombre de rutina malicioso se escapa (se pinta solo la card, sin las tarjetas viejas que no escapan)
      await page.evaluate(x => { S.routines[1].name = x; T7B.renderSemana(); }, XSS);
      await c.locator('.t7b-d').nth(3).click();
      await expect(c.locator('#t7b-det')).toContainText(`${XSS} · planeado. Todavía sin hacer.`);
      await expect(c.locator('.t7b-d').nth(3).locator('.t7b-t')).toHaveText(XSS);
      await expect(c.locator('img[src="x"]')).toHaveCount(0);
      await foto(page, c, 'j2-esta');
      expect(await sinScrollH(page)).toBe(true);
      expect(consoleErrors).toEqual([]);
    });

    test('semana pasada: otras cuentas, boxeo sin hacer y sin base de comparación', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await irGym(page);
      const c = page.locator('#t7b-semana-card');
      await c.locator('.t7b-tabs button[data-w="1"]').click();
      await expect(c.locator('.t7b-tabs button[data-w="1"]')).toHaveAttribute('aria-pressed', 'true');
      // hechos del plan: Push, Jiujitsu, Pierna, Push = 4 de 5 (falta el boxeo); 2 fuera del plan (el Push del miércoles 18, que viene de la serie de banca, y el jiujitsu del domingo)
      await expect(c.locator('[data-hechos]')).toHaveText('4/ 5');
      await expect(c.locator('.t7b-k > div').nth(0).locator('.t7b-sub2')).toHaveText('4 del plan + 2 fuera del plan');
      // minutos: 64 + 85 + 60 (Push del 18) + 70 + 58 + 75 = 412; la semana anterior (9-15/11) tiene un solo entreno, el Push del 11 de 60 min → +352
      await expect(c.locator('[data-min]')).toHaveText('412min');
      await expect(c.locator('.t7b-k > div').nth(1).locator('.t7b-sub2')).toHaveText('+352 min vs la semana anterior completa');
      await expect(c.locator('.t7b-cmp')).toHaveCount(1);
      // propósitos marcados: Push sí, Pierna a medias, Push no → 1 de 3; el de jiujitsu sin marcar
      await expect(c.locator('[data-prop]')).toHaveText('1/ 3');
      await expect(c.locator('.t7b-k > div').nth(2).locator('.t7b-sub2')).toHaveText('1 sí · 1 a medias · 1 no · 1 sin marcar si se cumplió');
      // boxeo del viernes quedó sin hacer en un día que ya pasó
      await expect(c.locator('[data-sin]')).toHaveText('1');
      await expect(c.locator('.t7b-cap.miss')).toHaveCount(1);
      await expect(c.locator('.t7b-cap.ex')).toHaveCount(2);
      await expect(c.locator('.t7b-d').nth(3).locator('.t7b-pg')).toHaveClass(/medias/);
      await expect(c.locator('.t7b-d').nth(5).locator('.t7b-pg')).not.toHaveClass(/si|medias|na/);   // «no»: círculo vacío
      await c.locator('.t7b-d').nth(4).click();
      await expect(c.locator('#t7b-det')).toContainText('Viernes 20 · Boxeo · planeado, quedó sin hacer');
      await foto(page, c, 'j2-pasada');
      // volver a esta semana
      await c.locator('.t7b-tabs button[data-w="0"]').click();
      await expect(c.locator('[data-hechos]')).toHaveText('2/ 5');
      expect(consoleErrors).toEqual([]);
    });

    test('si a un entreno le faltan los minutos, no se compara ni se inventa; sin plan ni entrenos se dice', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await irGym(page);
      const c = page.locator('#t7b-semana-card');
      await page.evaluate(() => { S.actividadesHechas['ah2026-11-24resistenciamanana'].duracionMin = null; T7B.renderSemana(); });
      await expect(c.locator('[data-min]')).toHaveText('142min');   // 62 + 80, sin contar el que no tiene minutos
      await expect(c.locator('.t7b-k > div').nth(1).locator('.t7b-sub2')).toHaveText('No se compara: faltan los minutos de 1 entreno.');
      await page.evaluate(() => { S.routineLog = {}; S.actividadesHechas = {}; S.planEntreno = PlanEntreno.vacio(); T7B.renderSemana(); });
      await expect(c.locator('.t7b-vacio')).toHaveText('Sin plan ni entrenos en esta semana.');
      await expect(c.locator('.t7b-k > div').nth(1).locator('.t7b-big')).toHaveText('—');
      await expect(c.locator('.t7b-cap.rest')).toHaveCount(7);
      expect(consoleErrors).toEqual([]);
    });

    test('390 sin scroll horizontal y con «reducir movimiento» no se anima; mirar y tocar no modifica S', async ({ cmPage: page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await sembrar(page);
      await irGym(page);
      const c = page.locator('#t7b-semana-card');
      await expect(c).toBeVisible();
      await expect(c).not.toHaveClass(/t7b-play/);
      await page.evaluate(() => { Object.keys(S.actividadesHechas).filter(k => k.startsWith('ah2026-11-24')).forEach(k => delete S.actividadesHechas[k]); T7B.renderSemana(); });   // hoy queda planeado y pendiente: la cápsula late
      expect(await c.locator('.t7b-cap.today').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
      const antes = await snapS(page);
      await c.locator('.t7b-d').nth(2).click();
      await c.locator('.t7b-tabs button[data-w="1"]').click();
      await c.locator('.t7b-d').nth(4).click();
      await c.locator('.t7b-tabs button[data-w="0"]').click();
      expect(await snapS(page)).toBe(antes);
      expect(await sinScrollH(page)).toBe(true);
    });

    test('con movimiento, las cápsulas se llenan y la animación termina sola', async ({ cmPage: page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await sembrar(page);
      await irGym(page);
      await expect.poll(() => page.locator('#t7b-semana-card').evaluate(el => el.classList.contains('t7b-play')), { timeout: 8000 }).toBe(false);
      await expect(page.locator('#t7b-semana-card .t7b-cap .f').first()).toBeVisible();
    });
  });

  // ───────── J7 ─────────
  test.describe('J7 Tus noches', () => {
    test('barras de las 14 noches con la franja ideal, promedio, regularidad y noches en horario con los datos sembrados', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await irSalud(page);
      const c = page.locator('#t7b-j7');
      await expect(c).toBeVisible();
      await expect(c.locator('.t7b-ttl')).toHaveText('Noches · últimas 14');
      await expect(c.locator('.t7b-sub')).toHaveText('Ideal: acostarte antes de las 00:30 · levantarte entre 07:00 y 08:00');
      // promedio: 12 noches con las dos horas → suma 89,5 h / 12 = 7,5 h; acostarse: 13 registros, desvío de 43 min (cuenta aparte, ver el comentario del seed)
      await expect(c.locator('.t7b-k7 > div').nth(0).locator('b')).toHaveText('7,5 h');
      await expect(c.locator('.t7b-k7 > div').nth(1).locator('b')).toHaveText('±43 min');
      // en horario: 11/11, 13, 14, 16, 17, 19, 21 y 22 → 8 de las 12 noches con las dos horas (la del 23 solo tiene la de acostarse y no cuenta)
      await expect(c.locator('.t7b-k7 > div').nth(2).locator('b')).toHaveText('8 de 12');
      await expect(c.locator('#t7b-j7plot .t7b-bar')).toHaveCount(12);
      await expect(c.locator('#t7b-j7plot .t7b-ideal')).toHaveCount(1);
      // marcas ámbar: acostarse tarde (12/11, 15, 18, 20) + levantarse tarde (12/11, 15, 20) = 7
      await expect(c.locator('#t7b-j7plot rect[fill="#F5A623"]')).toHaveCount(7);
      // lectura de la última noche con las dos horas (22/11) y de otras
      await expect(c.locator('#t7b-j7ro')).toHaveText('dom 22 · 23:30 → 07:30 · 8 h 00 · calidad 4 de 5 · dentro del horario');
      await columna(page, '#t7b-j7plot', 1, 14);
      await expect(c.locator('#t7b-j7ro')).toHaveText('jue 12 · 01:00 → 08:30 · 7 h 30 · calidad 3 de 5 · te acostaste tarde y te levantaste tarde');
      await columna(page, '#t7b-j7plot', 10, 14);
      await expect(c.locator('#t7b-j7ro')).toHaveText('sáb 21 · 00:30 → 08:00 · 7 h 30 · calidad sin cargar · dentro del horario');
      await columna(page, '#t7b-j7plot', 12, 14);
      await expect(c.locator('#t7b-j7ro')).toHaveText('lun 23 · te acostaste 00:00 · falta la hora de levantarte · calidad 4 de 5');
      await columna(page, '#t7b-j7plot', 13, 14);
      await expect(c.locator('#t7b-j7ro')).toHaveText('mar 24 · sin horarios cargados · calidad sin cargar');
      await foto(page, c, 'j7');
      expect(await sinScrollH(page)).toBe(true);
      expect(consoleErrors).toEqual([]);
    });

    test('queda debajo de «Tus horarios de sueño» y mirar o tocar no modifica S', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await irSalud(page);
      await expect(page.locator('#wellnessStrips .sstats-wrap + #t7b-j7')).toHaveCount(1);
      const antes = await snapS(page);
      await columna(page, '#t7b-j7plot', 3, 14);
      await columna(page, '#t7b-j7plot', 9, 14);
      await page.locator('#wellnessStrips .sstats-seg button', { hasText: '30 días' }).click();   // vuelve a pintar la tarjeta: el selector es solo de pantalla
      await expect(page.locator('#t7b-j7plot svg')).toBeVisible();
      expect(await snapS(page)).toBe(antes);
      expect(consoleErrors).toEqual([]);
    });

    test('sin horario ideal no se inventa uno: se dice cómo crearlo y se cuentan las noches con las dos horas', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page, { ideal: false });
      await irSalud(page);
      const c = page.locator('#t7b-j7');
      await expect(c.locator('.t7b-sub')).toHaveCount(0);
      await expect(c.locator('.t7b-ideal')).toHaveCount(0);
      await expect(c.locator('rect[fill="#F5A623"]')).toHaveCount(0);
      await expect(c.locator('.t7b-k7 > div').nth(2)).toContainText('Noches con las dos horas');
      await expect(c.locator('.t7b-k7 > div').nth(2).locator('b')).toHaveText('12 de 14');
      await expect(c.locator('.t7b-nota')).toContainText('Todavía no hay un horario ideal');
      await expect(c.locator('#t7b-j7plot .t7b-bar')).toHaveCount(12);
      await expect(c.locator('#t7b-j7ro')).toHaveText('dom 22 · 23:30 → 07:30 · 8 h 00 · calidad 4 de 5');
      expect(consoleErrors).toEqual([]);
    });

    test('sin noches con las dos horas, o sin registros, se dice en palabras simples', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page, { sueno: false });
      await irSalud(page);
      await expect(page.locator('#t7b-j7 .t7b-vacio')).toHaveText('Sin horarios cargados en los últimos 14 días.');
      await expect(page.locator('#t7b-j7plot')).toHaveCount(0);
      await page.evaluate(() => { S.sleepLog['2026-11-22'] = { bedtime: '23:30' }; _renderWellnessStrips(); });
      await expect(page.locator('#t7b-j7 .t7b-vacio')).toContainText('Ninguna de estas noches tiene la hora de acostarte y la de levantarte juntas');
      expect(consoleErrors).toEqual([]);
    });

    test('390 sin scroll horizontal y con «reducir movimiento» las barras no se animan', async ({ cmPage: page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await sembrar(page);
      await irSalud(page);
      await expect(page.locator('#t7b-j7plot .t7b-bar').first()).toBeVisible();
      await expect(page.locator('#t7b-j7')).not.toHaveClass(/t7b-play/);
      expect(await page.locator('#t7b-j7plot .t7b-bar').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
      expect(await sinScrollH(page)).toBe(true);
    });

    test('con movimiento, las barras entran y la animación termina sola', async ({ cmPage: page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await sembrar(page);
      await irSalud(page);
      await expect.poll(() => page.locator('#t7b-j7').evaluate(el => el.classList.contains('t7b-play')), { timeout: 8000 }).toBe(false);
      await expect(page.locator('#t7b-j7plot .t7b-bar').first()).toBeVisible();
    });
  });

  test('las tarjetas de rutinas muestran como texto un nombre de rutina o de ejercicio con código', async ({ cmPage: page, consoleErrors }) => {
    let alerta = false; page.on('dialog', d => { alerta = true; d.dismiss(); });
    await sembrar(page);
    await page.evaluate(XSS => { S.routines[0].name = XSS; S.routines[0].exercises.push({ id: 'ix', libId: 'lib-xss' }); renderRutinas(); }, XSS);
    const wrap = page.locator('#rutinas-wrap');
    await expect(wrap.locator('.rtn-name', { hasText: 'onerror' })).toHaveText(XSS);
    await expect(wrap.locator('.rtn-ex-name', { hasText: 'onerror' })).toHaveText(XSS);
    await expect(wrap.locator('img')).toHaveCount(0);
    expect(alerta).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
