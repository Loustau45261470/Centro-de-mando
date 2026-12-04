// Pomodoro robusto — hallazgos A-G de la auditoría: el bloque en curso sobrevive a recargas, la pausa no cuenta,
// no se sugiere un final vencido, la fecha es la del arranque (corte 04:00), «Reiniciar» pregunta, los fallos se avisan
// y la bitácora permite asignar materia / cargar estudio hecho sin Pomodoro.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

const MIN = 60000;

async function armar(page) {
  await page.evaluate(() => {
    S.lawProgress = { years: [
      { id: 'y1', label: 'Primer Año', subjects: [{ id: 's1_1', name: 'Introducción a la filosofía', done: true, grade: 7 }] },
      { id: 'y2', label: 'Segundo Año', subjects: [
        { id: 's2_4', name: 'Constitución, derechos humanos y garantías', done: false },
        { id: 's2_8', name: 'Derecho constitucional del poder', done: false },
      ] },
    ] };
    S.carrera = { regular: {}, pick: {} };
    S.sgc = S.sgc || {};
    S.sgc.finales = [];
    S.pomodoroHistory = [];
    S.pomodoroRun = null;
    let h = S.habitTrackers.conocimiento.find((x) => x.id === 'habit-estudio');
    if (!h) { h = { id: 'habit-estudio', name: 'Calendario de estudio', days: {} }; S.habitTrackers.conocimiento.push(h); }
    h.days = {};
    saveState();
  });
}
const habito = (page) => page.evaluate(() => S.habitTrackers.conocimiento.find((x) => x.id === 'habit-estudio').days);

// Un run guardado como lo deja la app (ms absolutos). `desde` = minutos atrás en que arrancó el bloque de estudio.
function runGuardado(over) {
  return Object.assign({
    id: 'rA', study: 25, brk: 5, cycles: 1, cycle: 1, fase: 'study', faseInicio: 0, faseFin: 0,
    pausadoRestante: null, pausadoEn: null, materiaId: 's2_4', materia: 'Constitución, derechos humanos y garantías', bloques: 0, minutos: 0,
  }, over);
}
async function sembrarYRecargar(page, run) {
  await page.evaluate((r) => { S.pomodoroRun = r; saveState(); }, run);
  await page.reload();
  await waitForBoot(page);
  // tras recargar, el login puede o no aparecer (sesión ya abierta): se completa solo si está
  if (await page.locator('#login-user').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) await completeLoginOverlay(page);
}
async function fijarReloj(page, fecha) {
  await page.clock.install({ time: fecha });
  await page.clock.pauseAt(new Date(fecha.getTime() + 1000));
}
async function unBloque(page, estudio) {
  await page.evaluate((m) => { openSesionEstudioOverlay(); Pomodoro.bump('study', m - 25); Pomodoro.bump('cycles', -3); }, estudio);
}

// ───────────────────────── A ─────────────────────────
test.describe('A — el Pomodoro en curso sobrevive a recargar', () => {
  test('run vencido: al abrir se registra una sola vez, con los minutos reales y la fecha en que arrancó', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    // arrancó hace 40 min, el bloque de 25 terminó hace 15: la sesión vale 25, no 40
    const run = runGuardado({ faseInicio: ahora - 40 * MIN, faseFin: ahora - 15 * MIN });
    await sembrarYRecargar(cmPage, run);
    await expect.poll(() => cmPage.evaluate(() => (S.pomodoroHistory || []).length)).toBe(1);
    const r = await cmPage.evaluate((r0) => ({
      h: S.pomodoroHistory, run: S.pomodoroRun, dia: foHoyCierre(r0.faseInicio),
    }), run);
    expect(r.h[0]).toMatchObject({ id: 'pm-rA-1', minutes: 25, full: true, subjectId: 's2_4', date: r.dia });
    expect(r.run).toBeNull();
    expect((await habito(cmPage))[r.dia]).toBe('done');
  });

  test('run multi-ciclo vencido: cada bloque se registra con su minutos y nada más allá de su fin', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    // estudio 25 + descanso 5 + estudio 25 = 55 min; arrancó hace 70 → ambos bloques terminaron
    const run = runGuardado({ cycles: 2, faseInicio: ahora - 70 * MIN, faseFin: ahora - 45 * MIN });
    await sembrarYRecargar(cmPage, run);
    await expect.poll(() => cmPage.evaluate(() => (S.pomodoroHistory || []).length)).toBe(2);
    const h = await cmPage.evaluate(() => S.pomodoroHistory.map((e) => ({ id: e.id, minutes: e.minutes, ts: e.ts })));
    expect(h.map((e) => e.id).sort()).toEqual(['pm-rA-1', 'pm-rA-2']);
    expect(h.every((e) => e.minutes === 25)).toBe(true);
    expect(await cmPage.evaluate(() => S.pomodoroRun)).toBeNull();
  });

  test('run en curso: se retoma el temporizador en pantalla y no se registra nada todavía', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    const run = runGuardado({ faseInicio: ahora - 10 * MIN, faseFin: ahora + 15 * MIN });
    await sembrarYRecargar(cmPage, run);
    await expect.poll(() => cmPage.evaluate(() => S.pomodoroRun && S.pomodoroRun.id)).toBe('rA');
    await cmPage.evaluate(() => openSesionEstudioOverlay());
    await expect(cmPage.locator('#ov-pomodoro .pomo-run.study')).toBeVisible();
    await expect(cmPage.locator('#ov-pomodoro .pomo-materia-tag')).toContainText('Constitución');
    const t = await cmPage.locator('#ov-pomodoro .pomo-time').innerText();
    const [m] = t.split(':').map(Number);
    expect(m).toBeGreaterThanOrEqual(14); expect(m).toBeLessThanOrEqual(15);
    expect(await cmPage.evaluate(() => (S.pomodoroHistory || []).length)).toBe(0);
  });

  test('dos aperturas (o dos dispositivos con el mismo estado) no duplican la sesión', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    const run = runGuardado({ faseInicio: ahora - 40 * MIN, faseFin: ahora - 15 * MIN });
    const n = await cmPage.evaluate((r) => {
      S.pomodoroRun = JSON.parse(JSON.stringify(r)); Pomodoro.recuperar();
      S.pomodoroRun = JSON.parse(JSON.stringify(r)); Pomodoro.recuperar();   // el otro dispositivo trae el mismo run viejo
      return S.pomodoroHistory.length;
    }, run);
    expect(n).toBe(1);
  });

  test('un run guardado a medias o dañado se descarta con aviso: nada de NaN, no se registra nada y el Pomodoro queda usable', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    const malos = [
      { id: 'x', fase: 'study', study: 25, cycles: 1, cycle: 1 },                                   // sin faseFin
      runGuardado({ faseInicio: ahora - 10 * MIN, faseFin: 'ayer' }),
      runGuardado({ faseInicio: ahora - 10 * MIN, faseFin: ahora + 5 * MIN, fase: 'foo' }),
      runGuardado({ faseInicio: ahora - 10 * MIN, faseFin: ahora + 5 * MIN, study: 0, brk: 0, cycles: 99999 }),
      'texto', [1, 2],
    ];
    for (const r of malos) {
      const out = await cmPage.evaluate((r0) => { S.pomodoroRun = r0; Pomodoro.recuperar(); return { run: S.pomodoroRun, n: (S.pomodoroHistory || []).length }; }, r);
      expect(out).toEqual({ run: null, n: 0 });
    }
    await cmPage.evaluate(() => openSesionEstudioOverlay());
    // quieto y usable: sin reloj trabado y con «Iniciar» a mano
    await expect(cmPage.locator('#ov-pomodoro')).not.toContainText('NaN');
    await expect(cmPage.locator('#ov-pomodoro').getByRole('button', { name: /Iniciar Pomodoro/ })).toBeVisible();
  });

  test('iniciar guarda el run y el hábito NO pasa a parcial hasta que hay minutos guardados', async ({ cmPage }) => {
    await armar(cmPage);
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    const r = await cmPage.evaluate(() => S.pomodoroRun);
    expect(r).toMatchObject({ fase: 'study', cycle: 1, cycles: 1, study: 25, pausadoRestante: null });
    expect(await habito(cmPage)).toEqual({});
  });
});

// ───────────────────────── B ─────────────────────────
test.describe('B — la pausa no cuenta', () => {
  test('finalizar tras una pausa larga guarda solo el estudio efectivo', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('05:00');
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');            // Pausar (a los 5 min)
    await expect(cmPage.locator('#ov-pomodoro .pomo-paused-tag')).toBeVisible();
    await cmPage.clock.fastForward('20:00');                                     // 20 min de pausa
    await cmPage.click('#ov-pomodoro button:has-text("Finalizar sesión")');
    const h = await cmPage.evaluate(() => S.pomodoroHistory);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ minutes: 5, full: false });
    expect(await cmPage.evaluate(() => S.pomodoroRun)).toBeNull();
  });

  test('pausa, reanudar y seguir: suma solo el tiempo corriendo', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('05:00');
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');            // Pausar
    await cmPage.clock.fastForward('20:00');
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');            // Reanudar
    await cmPage.clock.fastForward('02:00');
    await cmPage.click('#ov-pomodoro button:has-text("Finalizar sesión")');
    expect((await cmPage.evaluate(() => S.pomodoroHistory))[0]).toMatchObject({ minutes: 7, full: false });
  });
});

test.describe('B — pausa abierta más de 6 horas', () => {
  test('se cierra sola y guarda solo los minutos estudiados, nunca el tiempo en pausa', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    // estudió 5 min (restan 20:00) y dejó la pausa abierta hace 7 h
    const run = runGuardado({ faseInicio: ahora - 7 * 60 * MIN - 5 * MIN, faseFin: ahora + 20 * MIN, pausadoRestante: 20 * 60, pausadoEn: ahora - 7 * 60 * MIN });
    const r = await cmPage.evaluate((r0) => {
      S.pomodoroRun = JSON.parse(JSON.stringify(r0)); Pomodoro.recuperar();
      return { h: S.pomodoroHistory, run: S.pomodoroRun, dia: foHoyCierre(r0.faseInicio) };
    }, run);
    expect(r.h).toHaveLength(1);
    expect(r.h[0]).toMatchObject({ id: 'pm-rA-1', minutes: 5, full: false, subjectId: 's2_4', date: r.dia });
    expect(r.run).toBeNull();
    expect((await habito(cmPage))[r.dia]).toBe('partial');
  });

  test('una pausa de menos de 6 horas queda en pausa, sin guardar nada', async ({ cmPage }) => {
    await armar(cmPage);
    const ahora = await cmPage.evaluate(() => Date.now());
    const run = runGuardado({ faseInicio: ahora - 2 * 60 * MIN, faseFin: ahora + 20 * MIN, pausadoRestante: 20 * 60, pausadoEn: ahora - 2 * 60 * MIN });
    const r = await cmPage.evaluate((r0) => {
      S.pomodoroRun = JSON.parse(JSON.stringify(r0)); Pomodoro.recuperar();
      return { n: S.pomodoroHistory.length, run: S.pomodoroRun };
    }, run);
    expect(r.n).toBe(0);
    expect(r.run).toMatchObject({ id: 'rA', pausadoRestante: 20 * 60 });
  });
});

// ───────────────────────── C ─────────────────────────
test.describe('C — materia sugerida', () => {
  test('un final vencido sin cerrar no se sugiere; se sugiere el próximo vigente', async ({ cmPage }) => {
    await armar(cmPage);
    await cmPage.evaluate(() => {
      const hoy = getActiveDate();
      const mas = (n) => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
      localStorage.removeItem('cdm_pomodoro_materia');
      S.sgc.finales = [
        { id: 'fv', materia: 'Derecho constitucional del poder', subjectId: 's2_8', fecha: mas(-3), tipo: 'Final Oral', done: false, doneEl: null },
        { id: 'fp', materia: 'Constitución, derechos humanos y garantías', subjectId: 's2_4', fecha: mas(10), tipo: 'Final Escrito', done: false, doneEl: null },
      ];
      openSesionEstudioOverlay();
    });
    await expect(cmPage.locator('#pomo-materia-sel')).toHaveValue('s2_4');
  });

  test('si el único final está vencido, no sugiere ninguna materia', async ({ cmPage }) => {
    await armar(cmPage);
    await cmPage.evaluate(() => {
      const d = new Date(getActiveDate() + 'T12:00:00'); d.setDate(d.getDate() - 3);
      localStorage.removeItem('cdm_pomodoro_materia');
      S.sgc.finales = [{ id: 'fv', materia: 'Derecho constitucional del poder', subjectId: 's2_8', fecha: d.toISOString().slice(0, 10), tipo: 'Final Oral', done: false, doneEl: null }];
      openSesionEstudioOverlay();
    });
    await expect(cmPage.locator('#pomo-materia-sel')).toHaveValue('');
  });
});

// ───────────────────────── D ─────────────────────────
test.describe('D — la fecha es la del arranque (corte 04:00)', () => {
  test('arranca 23:45 y termina pasada la medianoche: cuenta para el día en que arrancó', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 23, 45, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('26:00');   // 00:11 del 4/12
    await expect.poll(() => cmPage.evaluate(() => S.pomodoroHistory.length)).toBe(1);
    expect((await cmPage.evaluate(() => S.pomodoroHistory))[0]).toMatchObject({ date: '2026-12-03', minutes: 25, full: true });
    const hab = await habito(cmPage);
    expect(hab['2026-12-03']).toBe('done');
    expect(hab['2026-12-04']).toBeUndefined();
  });

  test('arranca 00:30 (antes del corte de las 04:00): cuenta para el día anterior', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 4, 0, 30, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('26:00');
    await expect.poll(() => cmPage.evaluate(() => S.pomodoroHistory.length)).toBe(1);
    expect((await cmPage.evaluate(() => S.pomodoroHistory))[0]).toMatchObject({ date: '2026-12-03' });
    const hab = await habito(cmPage);
    expect(hab['2026-12-03']).toBe('done');
    expect(hab['2026-12-04']).toBeUndefined();
  });

  test('arranca 05:00: cuenta para ese mismo día', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 4, 5, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('26:00');
    await expect.poll(() => cmPage.evaluate(() => S.pomodoroHistory.length)).toBe(1);
    expect((await cmPage.evaluate(() => S.pomodoroHistory))[0]).toMatchObject({ date: '2026-12-04' });
  });
});

// ───────────────────────── E ─────────────────────────
test.describe('E — Reiniciar pregunta antes de descartar', () => {
  test('con minutos hechos pregunta; Guardar los registra como parcial y recién ahí el hábito pasa a parcial', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('03:10');
    await cmPage.click('#ov-pomodoro button:has-text("Reiniciar")');
    await expect(cmPage.locator('#ov-pomodoro .pomo-reset-q')).toHaveText('¿Guardar los 3 min que llevás?');
    expect(await habito(cmPage)).toEqual({});
    await cmPage.click('#ov-pomodoro .pomo-reset-ask button:has-text("Guardar")');
    const h = await cmPage.evaluate(() => S.pomodoroHistory);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ minutes: 3, full: false, date: '2026-12-03' });
    expect((await habito(cmPage))['2026-12-03']).toBe('partial');
    await expect(cmPage.locator('#ov-pomodoro .pomo-start', { hasText: 'Iniciar Pomodoro' })).toBeVisible();
    expect(await cmPage.evaluate(() => S.pomodoroRun)).toBeNull();
  });

  test('Descartar no guarda nada ni toca el hábito', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('04:00');
    await cmPage.click('#ov-pomodoro button:has-text("Reiniciar")');
    await cmPage.click('#ov-pomodoro .pomo-reset-ask button:has-text("Descartar")');
    expect(await cmPage.evaluate(() => S.pomodoroHistory)).toHaveLength(0);
    expect(await habito(cmPage)).toEqual({});
    expect(await cmPage.evaluate(() => S.pomodoroRun)).toBeNull();
  });

  test('Seguir retoma el bloque sin perder el tiempo', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('03:00');
    await cmPage.click('#ov-pomodoro button:has-text("Reiniciar")');
    await cmPage.clock.fastForward('10:00');   // mientras decide, el cronómetro está quieto
    await cmPage.click('#ov-pomodoro .pomo-reset-ask button:has-text("Seguir")');
    await expect(cmPage.locator('#ov-pomodoro .pomo-reset-ask')).toHaveCount(0);
    await expect(cmPage.locator('#ov-pomodoro .pomo-time')).toHaveText('22:00');
  });

  test('sin minutos hechos (menos de 1) reinicia sin preguntar', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.clock.fastForward('00:20');
    await cmPage.click('#ov-pomodoro button:has-text("Reiniciar")');
    await expect(cmPage.locator('#ov-pomodoro .pomo-start', { hasText: 'Iniciar Pomodoro' })).toBeVisible();
    expect(await cmPage.evaluate(() => S.pomodoroHistory)).toHaveLength(0);
  });
});

// ───────────────────────── F ─────────────────────────
test.describe('F — un fallo al guardar se avisa', () => {
  test('si guardar falla, sale un aviso claro y la sesión se reintenta (no se pierde)', async ({ cmPage }) => {
    await armar(cmPage);
    await fijarReloj(cmPage, new Date(2026, 11, 3, 15, 0, 0));
    await unBloque(cmPage, 25);
    await cmPage.click('#ov-pomodoro .pomo-start');
    await cmPage.evaluate(() => {
      window.__toasts = [];
      const o = window.showToast; window.showToast = (m, d, t) => { window.__toasts.push(String(m)); return o(m, d, t); };
      window.__saveOrig = window.saveState; window.saveState = () => { throw new Error('disco lleno'); };
    });
    await cmPage.clock.fastForward('26:00');
    await expect.poll(() => cmPage.evaluate(() => window.__toasts.some((m) => m.startsWith('No se pudo guardar la sesión: disco lleno')))).toBe(true);
    // vuelve a funcionar: el próximo intento registra el bloque (una sola vez)
    await cmPage.evaluate(() => { window.saveState = window.__saveOrig; });
    await cmPage.clock.fastForward('00:02');
    await expect.poll(() => cmPage.evaluate(() => S.pomodoroHistory.length)).toBe(1);
    expect((await cmPage.evaluate(() => S.pomodoroHistory))[0]).toMatchObject({ minutes: 25, full: true });
  });
});

// ───────────────────────── G ─────────────────────────
test.describe('G — bitácora: materia editable y cargar estudio', () => {
  async function abrirHistorial(page) {
    await page.evaluate(() => openSesionEstudioOverlay());
    await page.click('#se-tab-historial');
    await expect(page.locator('#ov-pomo-hist .pomo-log-head')).toBeVisible();
  }

  test('una sesión vieja sin materia: se le asigna una del selector y solo cambia la materia', async ({ cmPage }) => {
    await armar(cmPage);
    await cmPage.evaluate(() => {
      S.pomodoroHistory = [
        { id: 'v1', date: '2026-11-20', minutes: 25, full: true, ts: 1000 },
        { id: 'v2', date: '2026-11-21', minutes: 30, full: false, ts: 2000, subjectId: 's2_8', materia: 'Derecho constitucional del poder' },
      ];
      saveState();
    });
    await abrirHistorial(cmPage);
    await cmPage.locator('#ov-pomo-hist .pomo-sess', { hasText: '25′' }).locator('.pomo-row-mat').click();
    const sel = cmPage.locator('#ov-pomo-hist .pomo-mat-sel');
    await expect(sel).toBeVisible();
    await sel.selectOption('s2_4');
    const h = await cmPage.evaluate(() => S.pomodoroHistory);
    expect(h[0]).toEqual({ id: 'v1', date: '2026-11-20', minutes: 25, full: true, ts: 1000, subjectId: 's2_4', materia: 'Constitución, derechos humanos y garantías' });
    expect(h[1]).toMatchObject({ id: 'v2', subjectId: 's2_8' });
    await expect(cmPage.locator('#ov-pomo-hist .pomo-sess', { hasText: '25′' }).locator('.pomo-row-mat')).toContainText('Constitución');
    // y se puede volver a «Sin materia»
    await cmPage.locator('#ov-pomo-hist .pomo-sess', { hasText: '25′' }).locator('.pomo-row-mat').click();
    await cmPage.locator('#ov-pomo-hist .pomo-mat-sel').selectOption('');
    expect((await cmPage.evaluate(() => S.pomodoroHistory))[0]).toMatchObject({ subjectId: null, materia: null });
  });

  test('+ Cargar estudio: materia, fecha y minutos de listas/campos; se guarda como manual y no toca el planificador', async ({ cmPage }) => {
    await armar(cmPage);
    const plan0 = await cmPage.evaluate(() => JSON.stringify(S.dayPlan || {}));
    await abrirHistorial(cmPage);
    await cmPage.click('#ov-pomo-hist .pomo-add');
    await expect(cmPage.locator('#ov-pomo-hist .pomo-form')).toBeVisible();
    // sin minutos no guarda
    await cmPage.click('#pomo-man-ok');
    expect(await cmPage.evaluate(() => S.pomodoroHistory)).toHaveLength(0);
    await cmPage.selectOption('#pomo-man-mat', 's2_8');
    await cmPage.fill('#pomo-man-fecha', '2026-11-20');
    await cmPage.fill('#pomo-man-min', '40');
    await cmPage.click('#pomo-man-ok');
    const h = await cmPage.evaluate(() => S.pomodoroHistory);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ date: '2026-11-20', minutes: 40, full: true, manual: true, subjectId: 's2_8', materia: 'Derecho constitucional del poder' });
    await expect(cmPage.locator('#ov-pomo-hist .pomo-form')).toHaveCount(0);
    await expect(cmPage.locator('#ov-pomo-hist .pomo-sess', { hasText: '40′' })).toContainText('Manual');
    expect(await cmPage.evaluate(() => horasPorMateria('s2_8', '2026-11-01', '2026-11-30'))).toBeCloseTo(40 / 60, 5);
    expect((await habito(cmPage))['2026-11-20']).toBe('done');
    expect(await cmPage.evaluate(() => JSON.stringify(S.dayPlan || {}))).toBe(plan0);
  });

  test('+ Cargar estudio: una fecha futura se rechaza', async ({ cmPage }) => {
    await armar(cmPage);
    await abrirHistorial(cmPage);
    await cmPage.click('#ov-pomo-hist .pomo-add');
    await cmPage.fill('#pomo-man-fecha', '2099-01-01');
    await cmPage.fill('#pomo-man-min', '30');
    await cmPage.click('#pomo-man-ok');
    expect(await cmPage.evaluate(() => S.pomodoroHistory)).toHaveLength(0);
  });
});
