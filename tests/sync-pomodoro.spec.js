// Pomodoro con dos equipos: lo que se hace en el otro (finalizar, descartar, pausar, reanudar, empezar otro) se respeta acá
// antes de avanzar nada propio; iniciar no pisa uno en curso; un equipo solo no pierde el suyo por una copia vieja. Reloj simulado.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');

async function preparar(page, ciclos = 1, { reloj = true } = {}) {
  if (reloj) {
    await page.clock.install({ time: new Date(2026, 11, 3, 15, 0, 0) });
    await page.clock.pauseAt(new Date(2026, 11, 3, 15, 0, 1));
  }
  await page.evaluate((n) => {
    S.pomodoroHistory = [];
    S.pomodoroRun = null;
    let h = S.habitTrackers.conocimiento.find((x) => x.id === 'habit-estudio');
    if (!h) { h = { id: 'habit-estudio', name: 'Calendario de estudio', days: {} }; S.habitTrackers.conocimiento.push(h); }
    h.days = {};
    saveState();
    window.__toasts = [];
    const o = window.showToast; window.showToast = (m, d, t) => { window.__toasts.push(String(m)); return o(m, d, t); };
    openSesionEstudioOverlay();
    Pomodoro.bump('cycles', n - 4);
  }, ciclos);
}
const iniciar = (page) => page.click('#ov-pomodoro .pomo-start');
// El otro equipo guardó `cambio` y llega acá: queda en la nube y S se reemplaza entero, como en la app.
// `despues` corre en el mismo paso, sin dejar pasar ni un tick del reloj.
const llega = (page, cambio, despues) => page.evaluate(async ([src, luego]) => {
  clearTimeout(_fbSaveTid); _fbSaveTid = null; localStorage.removeItem('_pendingCloudSave');
  const n = JSON.parse(JSON.stringify(S));
  (0, eval)('(' + src + ')')(n);
  const sa = Date.now() + 1, wid = 'otro' + sa;
  await _DOC().set({ state: JSON.stringify(n), _savedAt: sa, _wid: wid, _dev: 'otro' });
  _applyRemoteState(JSON.stringify(n), sa); _marcarWid(wid);
  if (luego) (0, eval)('(' + luego + ')')();
}, [String(cambio), despues ? String(despues) : '']);

const ver = (page) => page.evaluate(() => ({
  run: S.pomodoroRun,
  hist: (S.pomodoroHistory || []).map((e) => ({ id: e.id, minutes: e.minutes, full: e.full })),
  habito: Object.values(S.habitTrackers.conocimiento.find((x) => x.id === 'habit-estudio').days),
}));
const pantalla = (page) => page.locator('#ov-pomodoro');
const botonIniciar = (page) => pantalla(page).getByRole('button', { name: /Iniciar Pomodoro/ });

const finalizadoA5 = (n) => {
  const r = n.pomodoroRun;
  n.pomodoroHistory.push({ id: 'pm-' + r.id + '-1', date: '2026-12-03', minutes: 5, full: false, ts: Date.now() });
  n.pomodoroRun = null;
};
const descartado = (n) => { n.pomodoroRun = null; };
const pausadoA20 = (n) => { n.pomodoroRun.pausadoRestante = 20 * 60; n.pomodoroRun.pausadoEn = Date.now(); };
const reanudado = (n) => { n.pomodoroRun.faseFin = Date.now() + n.pomodoroRun.pausadoRestante * 1000; n.pomodoroRun.pausadoRestante = null; n.pomodoroRun.pausadoEn = null; };
const otraSesion = (n) => {
  const t = Date.now();
  n.pomodoroRun = { id: 'otra', study: 50, brk: 10, cycles: 1, cycle: 1, fase: 'study', faseInicio: t, faseFin: t + 50 * 60000, pausadoRestante: null, pausadoEn: null, materiaId: null, materia: '', bloques: 0, minutos: 0 };
};

test.describe('J1 — lo que se hace en el otro equipo se respeta acá', () => {
  test('finalizado allá: acá no se marca el hábito como hecho ni revive al vencer', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('05:00');
    await llega(cmPage, finalizadoA5);
    await cmPage.clock.fastForward('30:00');
    const r = await ver(cmPage);
    expect(r.run).toBeNull();
    expect(r.hist).toHaveLength(1);
    expect(r.hist[0]).toMatchObject({ minutes: 5, full: false });
    expect(r.habito).toEqual([]);
    await expect(botonIniciar(cmPage)).toBeVisible();
  });

  test('reiniciado / descartado allá: acá no se anota nada', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('05:00');
    await llega(cmPage, descartado);
    await cmPage.clock.fastForward('30:00');
    expect(await ver(cmPage)).toEqual({ run: null, hist: [], habito: [] });
    await expect(botonIniciar(cmPage)).toBeVisible();
  });

  for (const [nombre, accion] of [
    ['Pausar', () => Pomodoro.togglePause()],
    ['Finalizar sesión', () => Pomodoro.endSession()],
    ['Reiniciar', () => Pomodoro.reset()],
    ['cerrar la ventana', () => Pomodoro.pauseOnHide()],
  ]) {
    test(`descartado allá y acá se toca «${nombre}» antes de que pase el segundo: no revive ni anota`, async ({ cmPage }) => {
      await preparar(cmPage);
      await iniciar(cmPage);
      await cmPage.clock.fastForward('05:00');
      await llega(cmPage, descartado, accion);
      expect(await ver(cmPage)).toEqual({ run: null, hist: [], habito: [] });
      await expect(botonIniciar(cmPage)).toBeVisible();
    });
  }

  // El aviso al celular se agenda por equipo: si el otro cierra o pausa, cada uno tiene que dar de baja el suyo.
  test('cerrado o pausado allá: acá se da de baja el aviso agendado; un cambio ajeno no', async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => { window.__bajas = []; window._cancelPushAlarm = (id) => window.__bajas.push(id); });
    const bajas = () => cmPage.evaluate(() => window.__bajas.splice(0));
    await iniciar(cmPage);
    await llega(cmPage, (n) => { n.notaRemota = 1; });
    await cmPage.clock.fastForward('00:02');
    expect(await bajas()).toEqual([]);
    await llega(cmPage, pausadoA20);
    await cmPage.clock.fastForward('00:02');
    expect(await bajas()).toEqual(['pomo-e', 'pomo-d']);
    await llega(cmPage, descartado);
    await cmPage.clock.fastForward('00:02');
    expect(await bajas()).toEqual(['pomo-e', 'pomo-d']);
  });

  test('pausado allá y reanudado allá: acá se ve y vence cuando corresponde, una sola vez', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('05:00');
    await llega(cmPage, pausadoA20);
    await cmPage.clock.fastForward('30:00');
    let r = await ver(cmPage);
    expect(r.hist).toEqual([]);
    expect(r.run.pausadoRestante).toBe(20 * 60);
    await expect(pantalla(cmPage).locator('.pomo-paused-tag')).toBeVisible();
    await expect(pantalla(cmPage).locator('.pomo-time')).toHaveText('20:00');
    await llega(cmPage, reanudado);
    await cmPage.clock.fastForward('00:02');
    await expect(pantalla(cmPage).locator('.pomo-paused-tag')).toHaveCount(0);
    await cmPage.clock.fastForward('21:00');
    r = await ver(cmPage);
    expect(r.run).toBeNull();
    expect(r.hist).toHaveLength(1);
    expect(r.hist[0]).toMatchObject({ minutes: 25, full: true });
  });

  test('allá lo cerraron y empezaron otro: acá se suelta el viejo sin anotar y se ve el nuevo', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('05:00');
    await llega(cmPage, otraSesion);
    await cmPage.clock.fastForward('25:00');
    const r = await ver(cmPage);
    expect(r.run.id).toBe('otra');
    expect(r.hist).toEqual([]);
    await expect(pantalla(cmPage).locator('.pomo-time')).toHaveText('25:00');
  });

  test('el otro equipo ya anotó el bloque y avanzó: queda una sola vez', async ({ cmPage }) => {
    await preparar(cmPage, 2);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('24:00');
    await llega(cmPage, (n) => {
      const r = n.pomodoroRun;
      n.pomodoroHistory.push({ id: 'pm-' + r.id + '-1', date: '2026-12-03', minutes: 25, full: true, ts: r.faseFin });
      Object.assign(r, { fase: 'break', faseInicio: r.faseFin, faseFin: r.faseFin + 5 * 60000, bloques: 1, minutos: 25 });
    });
    await cmPage.clock.fastForward('03:00');
    const r = await ver(cmPage);
    expect(r.run).toMatchObject({ fase: 'break', bloques: 1 });
    expect(r.hist).toHaveLength(1);
    await expect(pantalla(cmPage).locator('.pomo-run.break')).toBeVisible();
  });
});

test.describe('J4 — iniciar con uno en curso no lo pisa', () => {
  const avisoEnCurso = (page) => page.evaluate(() => window.__toasts.some((m) => /Ya había un Pomodoro en curso/.test(m)));

  test('el que está en curso es del otro equipo: se adopta, con aviso', async ({ cmPage }) => {
    await preparar(cmPage);
    await llega(cmPage, otraSesion);
    await cmPage.evaluate(() => Pomodoro.start());   // lo mismo que la orden de voz
    expect((await ver(cmPage)).run.id).toBe('otra');
    await expect(pantalla(cmPage).locator('.pomo-time')).toHaveText('50:00');
    expect(await avisoEnCurso(cmPage)).toBe(true);
  });

  test('el que está en curso es de acá: sigue el mismo, sin perder los minutos', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    const id = (await ver(cmPage)).run.id;
    await cmPage.clock.fastForward('10:00');
    await cmPage.evaluate(() => Pomodoro.start());
    expect((await ver(cmPage)).run.id).toBe(id);
    await expect(pantalla(cmPage).locator('.pomo-time')).toHaveText('15:00');
    expect(await avisoEnCurso(cmPage)).toBe(true);
  });
});

test.describe('un equipo solo no pierde su Pomodoro', () => {
  test('llega un cambio ajeno al Pomodoro (S entero nuevo): sigue y se anota una vez', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('05:00');
    await llega(cmPage, (n) => { n.notaRemota = 1; });
    await cmPage.clock.fastForward('21:00');
    const r = await ver(cmPage);
    expect(r.run).toBeNull();
    expect(r.hist).toHaveLength(1);
    expect(r.hist[0]).toMatchObject({ minutes: 25, full: true });
  });

  test('iniciado antes de que termine de cargar: la carga no lo borra', async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate(() => { _estadoCargado = false; Pomodoro.start(); });
    // termina la carga: S llega de la nube sin ese Pomodoro
    await cmPage.evaluate(() => { S = Object.assign(JSON.parse(JSON.stringify(S)), { pomodoroRun: null }); _estadoCargado = true; });
    await cmPage.clock.fastForward('00:02');
    expect((await ver(cmPage)).run).toMatchObject({ fase: 'study' });
    await cmPage.clock.fastForward('26:00');
    expect((await ver(cmPage)).hist).toHaveLength(1);
  });

  // Sin señal: acá se cierra una sesión y se empieza otra mientras el otro equipo cierra la anterior. Al combinar no se pierde la nueva.
  const R = (id, extra) => Object.assign({ id, study: 25, brk: 5, cycles: 2, cycle: 1, fase: 'study', faseInicio: 1000, faseFin: 1501000, pausadoRestante: null, pausadoEn: null, bloques: 0, minutos: 0 }, extra);
  const enBreak = R('r1', { fase: 'break', faseInicio: 1501000, faseFin: 1801000, bloques: 1, minutos: 25 });
  const combinar = (page, base, local, nube) => page.evaluate(([b, l, c]) => {
    const st = (r) => ({ pomodoroRun: r });
    return _mergeStates(st(b), st(l), st(c)).pomodoroRun;
  }, [base, local, nube]);

  test('combinar: una sesión nueva de un lado gana sobre el cierre o el avance de la anterior', async ({ cmPage }) => {
    expect(await combinar(cmPage, R('r1'), R('r2'), null)).toMatchObject({ id: 'r2' });
    expect(await combinar(cmPage, R('r1'), R('r2'), enBreak)).toMatchObject({ id: 'r2', fase: 'study' });
    expect(await combinar(cmPage, R('r1'), null, R('r2'))).toMatchObject({ id: 'r2' });
    expect(await combinar(cmPage, R('r1'), enBreak, R('r2'))).toMatchObject({ id: 'r2', fase: 'study' });
  });

  test('combinar: cerrar una sesión le gana a haberla avanzado o pausado en el otro', async ({ cmPage }) => {
    expect(await combinar(cmPage, R('r1'), null, enBreak)).toBeNull();
    expect(await combinar(cmPage, R('r1'), enBreak, null)).toBeNull();
    expect(await combinar(cmPage, R('r1'), R('r1', { pausadoRestante: 100, pausadoEn: 5000 }), null)).toBeNull();
  });
});

// Cerrar la ventana pausa solo en el equipo que inició o reanudó la sesión; el que solo la mira cierra y no toca nada.
test.describe('cerrar la ventana', () => {
  // Con el reloj detenido el cartel «Sincronizado» no se va y en 390 px tapa la ✕: se toca el botón directo.
  const cerrar = (page) => page.locator('#ov-sesion-estudio .cm-ov-close').dispatchEvent('click');
  const abrir = (page) => page.evaluate(() => openSesionEstudioOverlay());
  const volverALaApp = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  // La sesión que inició «A», como llega a «B»: el dueño es A.
  const deA = (n) => {
    const t = Date.now();
    n.pomodoroRun = { id: 'deA', study: 25, brk: 5, cycles: 2, cycle: 1, fase: 'study', faseInicio: t, faseFin: t + 25 * 60000, pausadoRestante: null, pausadoEn: null, materiaId: null, materia: '', bloques: 0, minutos: 0, dueno: 'equipoA' };
  };
  async function mirando(page) {
    await preparar(page);
    await llega(page, deA);
    await page.clock.fastForward('00:02');
    await abrir(page);
  }

  test('B solo mira y cierra: no pausa, no guarda, y el bloque que anota A queda una sola vez', async ({ cmPage }) => {
    await mirando(cmPage);
    await cmPage.clock.fastForward('05:00');
    const antes = (await ver(cmPage)).run;
    await cerrar(cmPage);
    expect(await ver(cmPage)).toEqual({ run: antes, hist: [], habito: [] });
    expect(antes.pausadoRestante).toBeNull();
    await cmPage.clock.fastForward('30:00');   // cerrada, B no avanza ni anota nada por su cuenta
    await volverALaApp(cmPage);
    expect(await ver(cmPage)).toEqual({ run: antes, hist: [], habito: [] });
    await llega(cmPage, (n) => {
      n.pomodoroHistory.push({ id: 'pm-deA-1', date: '2026-12-03', minutes: 25, full: true, ts: n.pomodoroRun.faseFin });
      n.pomodoroRun = null;
    });
    await abrir(cmPage);
    await cmPage.clock.fastForward('00:02');
    expect((await ver(cmPage)).hist).toHaveLength(1);
  });

  test('B cierra y reabre después del fin sin noticias de A: se anota con el mismo id y no se duplica', async ({ cmPage }) => {
    await mirando(cmPage);
    await cerrar(cmPage);
    await cmPage.clock.fastForward('26:00');
    for (let i = 0; i < 2; i++) {
      await abrir(cmPage);
      await cmPage.clock.fastForward('00:02');
      await cerrar(cmPage);
    }
    expect((await ver(cmPage)).hist).toEqual([{ id: 'pm-deA-1', minutes: 25, full: true }]);
  });

  test('B solo mira: al cerrar da de baja su aviso al celular y no vuelve a agendar', async ({ cmPage }) => {
    await mirando(cmPage);
    await cmPage.evaluate(() => {
      window.__agendados = []; window.__bajas = [];
      window._schedulePushAlarm = (id) => window.__agendados.push(id);
      window._cancelPushAlarm = (id) => window.__bajas.push(id);
    });
    await cmPage.clock.fastForward('26:00');   // mirando, pasa a descanso: agenda el suyo (como antes)
    expect(await cmPage.evaluate(() => window.__agendados)).toEqual(['pomo-d']);
    await cmPage.evaluate(() => { window.__agendados = []; window.__bajas = []; });
    await cerrar(cmPage);
    expect(await cmPage.evaluate(() => window.__bajas)).toEqual(['pomo-e', 'pomo-d']);
    await cmPage.clock.fastForward('10:00');
    await volverALaApp(cmPage);
    expect(await cmPage.evaluate(() => window.__agendados)).toEqual([]);
    expect((await ver(cmPage)).run.pausadoRestante).toBeNull();
  });

  const sePauso = async (page) => expect((await ver(page)).run.pausadoRestante).toBeGreaterThan(0);

  test('A, que la inició, cierra: se pausa', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    expect(await cmPage.evaluate(() => S.pomodoroRun.dueno === _pushDeviceId())).toBe(true);
    await cmPage.clock.fastForward('05:00');
    await cerrar(cmPage);
    await sePauso(cmPage);
  });

  test('B la pausa y la reanuda: pasa a ser suya y al cerrar se pausa', async ({ cmPage }) => {
    await mirando(cmPage);
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');
    await cerrar(cmPage);
    await sePauso(cmPage);
  });

  test('inicia y pausa acá, la reanuda el otro: cerrar acá ya no la pausa (dueño único)', async ({ cmPage }) => {
    await preparar(cmPage);
    await iniciar(cmPage);
    await cmPage.clock.fastForward('05:00');
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');   // pausar acá
    await llega(cmPage, (n) => {
      const r = n.pomodoroRun;
      Object.assign(r, { faseFin: Date.now() + r.pausadoRestante * 1000, pausadoRestante: null, pausadoEn: null, dueno: 'equipoB' });
    });
    await cmPage.clock.fastForward('00:02');
    await cerrar(cmPage);
    expect((await ver(cmPage)).run).toMatchObject({ pausadoRestante: null, dueno: 'equipoB' });
  });

  test('la inicia y pausa el otro, se reanuda acá: el dueño pasa a ser este equipo y cerrar la pausa', async ({ cmPage }) => {
    await mirando(cmPage);
    await llega(cmPage, pausadoA20);
    await cmPage.clock.fastForward('00:02');
    await cmPage.click('#ov-pomodoro .pomo-controls .pomo-start');   // reanudar acá
    expect(await cmPage.evaluate(() => S.pomodoroRun.dueno === _pushDeviceId())).toBe(true);
    await cerrar(cmPage);
    await sePauso(cmPage);
  });

  test('sesión empezada con una versión anterior (sin dato de dueño): se pausa como antes', async ({ cmPage }) => {
    await preparar(cmPage);
    await llega(cmPage, otraSesion);
    await abrir(cmPage);
    await cerrar(cmPage);
    await sePauso(cmPage);
  });

  // Sin reloj simulado: recargar con el reloj detenido tarda muchísimo y acá no hace falta mover el tiempo.
  test('A recarga la app y cierra: se pausa igual', async ({ cmPage }) => {
    await preparar(cmPage, 1, { reloj: false });
    await iniciar(cmPage);
    await cmPage.reload();
    await waitForBoot(cmPage);
    if (await cmPage.locator('#login-user').waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) await completeLoginOverlay(cmPage);
    await expect.poll(() => cmPage.evaluate(() => _estadoCargado === true && !!S.pomodoroRun)).toBe(true);
    await abrir(cmPage);
    await cmPage.waitForFunction(() => document.querySelector('#ov-pomodoro .pomo-run'));
    await cerrar(cmPage);
    await expect.poll(() => cmPage.evaluate(() => S.pomodoroRun && S.pomodoroRun.pausadoRestante)).toBeGreaterThan(0);
  });
});

// La misma sesión tocada en los dos equipos sin verse: queda UNA entera, nunca campos de una y de otra.
test.describe('misma sesión cambiada en los dos', () => {
  const R = (extra) => Object.assign({ id: 'r1', study: 25, brk: 5, cycles: 2, cycle: 1, fase: 'study', faseInicio: 1000, faseFin: 1501000, pausadoRestante: null, pausadoEn: null, bloques: 0, minutos: 0, dueno: 'a' }, extra);
  const base = R();
  const pausada = R({ pausadoRestante: 1200, pausadoEn: 301000 });
  const enDescanso = R({ fase: 'break', faseInicio: 1501000, faseFin: 1801000, bloques: 1, minutos: 25 });
  const enCiclo2 = R({ cycle: 2, faseInicio: 1801000, faseFin: 3301000, bloques: 1, minutos: 25 });
  const reanudada = R({ faseFin: 9000000, dueno: 'b' });
  const bloque1 = { id: 'pm-r1-1', date: '2026-12-03', minutes: 25, full: true, ts: 1501000 };
  const combinar = (page, b, l, c) => page.evaluate(([b, l, c]) => _mergeStates(b, l, c), [b, l, c]);
  const st = (run, hist = []) => ({ pomodoroRun: run, pomodoroHistory: hist });
  // Combina en un sentido y en el otro, comprueba que quede la esperada entera, el bloque una sola vez y que recombinar no cambie nada.
  async function queda(page, ancestro, uno, otro, esperada, hist) {
    for (const [local, nube] of [[uno, otro], [otro, uno]]) {
      const out = await combinar(page, ancestro, local, nube);
      expect(out.pomodoroRun).toEqual(esperada);
      expect(out.pomodoroHistory).toEqual(hist);
      expect(await combinar(page, ancestro, out, nube)).toEqual(out);
      expect(await combinar(page, nube, out, nube)).toEqual(out);
      expect(await combinar(page, out, out, out)).toEqual(out);
    }
  }

  test('uno la pausa y el otro avanza al descanso: queda el descanso entero', async ({ cmPage }) => {
    await queda(cmPage, st(base), st(pausada), st(enDescanso, [bloque1]), enDescanso, [bloque1]);
  });

  test('uno avanzó al ciclo 2 y el otro la reanuda: queda el ciclo 2 entero', async ({ cmPage }) => {
    await queda(cmPage, st(pausada), st(enCiclo2, [bloque1]), st(reanudada), enCiclo2, [bloque1]);
  });

  test('los dos avanzan, uno más que el otro: la más avanzada y el bloque una sola vez', async ({ cmPage }) => {
    await queda(cmPage, st(base), st(enDescanso, [bloque1]), st(enCiclo2, [bloque1]), enCiclo2, [bloque1]);
  });

  test('empate (mismo ciclo y fase): queda la de la nube entera', async ({ cmPage }) => {
    for (const [local, nube] of [[pausada, reanudada], [reanudada, pausada]]) {
      expect((await combinar(cmPage, st(base), st(local), st(nube))).pomodoroRun).toEqual(nube);
    }
  });

  test('cambió uno solo (el otro trae las claves en otro orden): queda ese', async ({ cmPage }) => {
    const desordenada = Object.fromEntries(Object.entries(base).reverse());
    await queda(cmPage, st(base), st(pausada), st(desordenada), pausada, []);
  });
});

test('sin ancestro: una copia local vieja no revive la sesión que la nube ya cerró, y la de la nube queda entera', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const run = (id, x) => Object.assign({ id, fase: 'study', cycle: 1, cycles: 4, faseFin: 1000, pausadoRestante: null, bloques: 0, minutos: 0 }, x);
    const unir = (local, nube) => {
      const e = (p, h) => Object.assign(JSON.parse(JSON.stringify(S)), { pomodoroRun: p, pomodoroHistory: h });
      const l = e(local, []), n = e(nube, [{ id: 'pm-r1-1', minutes: 5, date: '2026-12-03' }]);
      return _rescueLocal(_mergeStates(null, l, n), l).pomodoroRun;
    };
    return { cerrada: unir(run('r1'), null), otra: unir(run('r1', { cycle: 3 }), run('r2', { pausadoRestante: 50 })) };
  });
  expect(r.cerrada).toBeNull();
  expect(r.otra).toMatchObject({ id: 'r2', cycle: 1, pausadoRestante: 50 });
});
