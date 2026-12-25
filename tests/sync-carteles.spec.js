// Carteles, hojas de opciones y «Deshacer» que no frenan la página: si mientras están abiertos entra un cambio del otro equipo (S se
// reemplaza entero), al aceptar se actúa sobre lo que hay ahora; si se borró afuera, avisa y no guarda. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const FECHA = '2026-12-20';

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad.
async function preparar(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  // El arranque deja un guardado en espera: se cancela y se aísla la sync antes de reemplazar los datos de ejemplo.
  await page.waitForFunction(() => {
    if (!_estadoCargado || _fbSaveInProgress) return false;
    clearTimeout(_fbSaveTid); _fbSaveTid = null;
    window._fbSave = () => {}; window._fbDoSave = async () => {};
    return true;
  });
  await page.evaluate((hoy) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    let guardados = 0;
    window.saveState = () => { guardados++; }; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    window.getActiveDate = () => hoy;
    window.T = {
      toasts,
      guardados: () => guardados,
      remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); },
    };
  }, FECHA);
}
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const toasts = (page) => page.evaluate(() => T.toasts.join(' | '));
const guardados = (page) => page.evaluate(() => T.guardados());
const leer = (page, fn) => page.evaluate((f) => JSON.parse(JSON.stringify((0, eval)('(' + f + ')')() ?? null)), String(fn));

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

test.describe('final: programa por unidades', () => {
  const final = (page) => leer(page, () => S.sgc.finales.find((f) => f.id === 'f1'));
  const estados = async (page) => (await final(page)).unidades.map((u) => u.estado);

  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((hoy) => {
      const u = (n, estado) => ({ id: 'u' + n, n, titulo: 'Tema ' + n, estado, dia: hoy, rep: false, hist: [] });
      S.sgc = S.sgc || {};
      S.sgc.finales = [{ id: 'f1', materia: 'Materia inventada', fecha: '2027-01-10', tipo: 'Final Oral', done: false, doneEl: null,
        plan: { horasSemana: 6, dias: [0, 1, 2, 3, 4, 5, 6], hora: '18:00', creado: hoy, totalHoras: 10 }, unidades: [u(1, 'pend'), u(2, 'pend'), u(3, 'pend')] }];
      S.pomodoroHistory = []; S.dayPlan = {};
      Finales.uAbrir('f1');
    }, FECHA);
  });

  const reemplazar = async (page) => {
    await page.evaluate(() => { S.sgc.finales[0].unidades[0].estado = 'ok'; Finales.uCambiarPrograma(); Finales.uAMano(); Finales.uAgregar(); Finales.uEditar(0, 'Programa nuevo'); Finales.uConfirmar(); });
    await expect(page.locator('#modal-confirmar')).toHaveClass(/open/);
  };
  const quitar = async (page) => {
    await page.evaluate(() => Finales.uBorrarTodo());
    await expect(page.locator('#modal-confirmar')).toHaveClass(/open/);
  };
  const aceptar = (page) => page.locator('#fin-confirmar-ok').click();

  test('reemplazar: al aceptar cambia las unidades del final de ahora', async ({ cmPage }) => {
    await reemplazar(cmPage);
    await remoto(cmPage, (s) => { s.sgc.finales[0].tipo = 'Final Escrito'; });
    await aceptar(cmPage);
    const f = await final(cmPage);
    expect(f.unidades.map((u) => u.titulo)).toEqual(['Programa nuevo']);
    expect(f.tipo).toBe('Final Escrito');
  });

  test('reemplazar: final borrado afuera, avisa y no guarda', async ({ cmPage }) => {
    await reemplazar(cmPage);
    await remoto(cmPage, (s) => { s.sgc.finales = []; });
    const antes = await guardados(cmPage);
    await aceptar(cmPage);
    expect(await toasts(cmPage)).toContain('Este final se borró en el otro equipo');
    expect(await guardados(cmPage)).toBe(antes);
    expect(await leer(cmPage, () => S.sgc.finales)).toEqual([]);
  });

  test('reemplazar: plan de estudio borrado afuera, avisa y no guarda', async ({ cmPage }) => {
    await reemplazar(cmPage);
    await remoto(cmPage, (s) => { delete s.sgc.finales[0].plan; });
    const antes = await guardados(cmPage);
    await aceptar(cmPage);
    expect(await toasts(cmPage)).toContain('El plan de estudio de este final se borró en el otro equipo');
    expect(await guardados(cmPage)).toBe(antes);
    expect((await final(cmPage)).unidades).toHaveLength(3);
  });

  test('quitar el programa: al aceptar lo quita del final de ahora', async ({ cmPage }) => {
    await quitar(cmPage);
    await remoto(cmPage, (s) => { s.sgc.finales[0].tipo = 'Final Escrito'; });
    await aceptar(cmPage);
    const f = await final(cmPage);
    expect(f.unidades).toBeUndefined();
    expect(f.tipo).toBe('Final Escrito');
  });

  test('quitar el programa: final borrado afuera, avisa y no guarda', async ({ cmPage }) => {
    await quitar(cmPage);
    await remoto(cmPage, (s) => { s.sgc.finales = []; });
    const antes = await guardados(cmPage);
    await aceptar(cmPage);
    expect(await toasts(cmPage)).toContain('Este final se borró en el otro equipo');
    expect(await guardados(cmPage)).toBe(antes);
  });

  test('deshacer una marca no borra la que puso el otro equipo', async ({ cmPage }) => {
    await cmPage.evaluate(() => Finales.uMarcar('f1', 'u1', 'ok'));
    await remoto(cmPage, (s) => { const u = s.sgc.finales[0].unidades[1]; u.estado = 'ok'; u.hist.push({ dia: '2026-12-20', e: 'ok' }); });
    await cmPage.evaluate(() => Finales.uDeshacer());
    expect(await estados(cmPage)).toEqual(['pend', 'ok', 'pend']);
    expect((await final(cmPage)).unidades[1].hist).toHaveLength(1);
  });

  test('deshacer: programa quitado afuera, no lo resucita', async ({ cmPage }) => {
    await cmPage.evaluate(() => Finales.uMarcar('f1', 'u1', 'ok'));
    await remoto(cmPage, (s) => { delete s.sgc.finales[0].unidades; });
    const antes = await guardados(cmPage);
    await cmPage.evaluate(() => Finales.uDeshacer());
    expect((await final(cmPage)).unidades).toBeUndefined();
    expect(await guardados(cmPage)).toBe(antes);
    expect(await toasts(cmPage)).toContain('No quedaba nada por deshacer');
  });
});

test.describe('planner: alcance de una actividad repetida', () => {
  const serie = (page) => leer(page, () => S.planRecurring.find((r) => r.id === 'r1') || null);
  const elegir = (page, texto) => page.locator('#modal-recur-scope button', { hasText: texto }).click();

  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((hoy) => {
      S.dayPlan = {};
      S.planRecurring = [{ id: 'r1', text: 'Leer', area: 'vida', priority: 2, time: '10:00', duration: 30, habit: null, startDate: hoy, repeat: { freq: 'daily', byDays: [] }, exceptions: {} }];
    }, FECHA);
  });

  const editar = async (page) => {
    await page.evaluate((hoy) => { openPlanModal(hoy, 'r1@' + hoy); document.getElementById('planText').value = 'Escribir'; savePlanActivity(); }, FECHA);
    await expect(page.locator('#modal-recur-scope')).toHaveClass(/open/);
  };
  const borrar = async (page) => {
    await page.evaluate((hoy) => plannerDeleteTask(hoy, 'r1@' + hoy), FECHA);
    await expect(page.locator('#modal-recur-scope')).toHaveClass(/open/);
  };
  const otro = (s) => { s.planRecurring[0].priority = 3; };

  test('guardar solo este día llega a la serie de ahora', async ({ cmPage }) => {
    await editar(cmPage);
    await remoto(cmPage, otro);
    await elegir(cmPage, 'Solo este día');
    await expect.poll(async () => (await serie(cmPage)).exceptions[FECHA]?.text).toBe('Escribir');
    expect((await serie(cmPage)).priority).toBe(3);
  });

  test('guardar toda la serie llega a la serie de ahora', async ({ cmPage }) => {
    await editar(cmPage);
    await remoto(cmPage, otro);
    await elegir(cmPage, 'Toda la serie');
    await expect.poll(async () => (await serie(cmPage)).text).toBe('Escribir');
  });

  test('serie borrada afuera: avisa y no guarda', async ({ cmPage }) => {
    await editar(cmPage);
    await remoto(cmPage, (s) => { s.planRecurring = []; });
    const antes = await guardados(cmPage);
    await elegir(cmPage, 'Toda la serie');
    await expect.poll(() => toasts(cmPage)).toContain('Esta actividad se borró en el otro equipo');
    expect(await guardados(cmPage)).toBe(antes);
    expect(await serie(cmPage)).toBeNull();
    await expect(cmPage.locator('#modal-plan-activity')).toHaveClass(/open/);
  });

  test('borrar solo este día llega a la serie de ahora', async ({ cmPage }) => {
    await borrar(cmPage);
    await remoto(cmPage, otro);
    await elegir(cmPage, 'Solo este día');
    await expect.poll(async () => (await serie(cmPage)).exceptions[FECHA]?.deleted).toBe(true);
  });
});

test.describe('lista de tareas: opciones y horario de una fila', () => {
  const textos = (page) => leer(page, () => S.goals['2026-12-20'].map((g) => g.text + (g.enProceso ? ' (en proceso)' : '') + (g.time ? ' ' + g.time : '')));
  const sacarPrimera = (s) => { s.goals['2026-12-20'].shift(); };

  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((hoy) => {
      S.goalRepeats = []; S.planRecurring = []; S.dayPlan = {};
      S.goals = { [hoy]: ['Alfa', 'Beta', 'Gama'].map((text, i) => ({ id: 'g' + i, text, done: false, priority: 2, q: 'ni' })) };
    }, FECHA);
  });

  // Menú de «Beta», con todas las opciones (--cel: las de pantalla angosta, que suman horario, repetir y eliminar).
  const menu = (page) => page.evaluate((hoy) => { const a = document.querySelector('.nav-btn'); a.style.setProperty('--cel', '1'); _tlMenuAbrir(a, hoy, 1); }, FECHA);
  const opcion = (page, a) => page.locator(`.tl-menu [data-a="${a}"]`).click();

  test('eliminar borra la tarea del menú aunque la lista se haya corrido', async ({ cmPage }) => {
    await menu(cmPage);
    await remoto(cmPage, sacarPrimera);
    await opcion(cmPage, 'eliminar');
    expect(await textos(cmPage)).toEqual(['Gama']);
  });

  test('en proceso marca la tarea del menú aunque la lista se haya corrido', async ({ cmPage }) => {
    await menu(cmPage);
    await remoto(cmPage, sacarPrimera);
    await opcion(cmPage, 'proceso');
    expect(await textos(cmPage)).toEqual(['Beta (en proceso)', 'Gama']);
  });

  test('tarea del menú borrada afuera: avisa y no toca las otras', async ({ cmPage }) => {
    await menu(cmPage);
    await remoto(cmPage, (s) => { s.goals['2026-12-20'].splice(1, 1); });
    const antes = await guardados(cmPage);
    await opcion(cmPage, 'eliminar');
    expect(await textos(cmPage)).toEqual(['Alfa', 'Gama']);
    expect(await guardados(cmPage)).toBe(antes);
    expect(await toasts(cmPage)).toContain('Esta tarea se borró en el otro equipo');
  });

  const horario = async (page) => {
    await page.evaluate((hoy) => { openGoalHora(hoy, 1); }, FECHA);   // «Beta»
    await page.locator('#ghMode button[data-v="hora"]').click();
    await page.fill('#ghTime', '15:30');
  };
  const guardar = (page) => page.evaluate(() => saveGoalHora());

  test('tareas viejas sin identificador y con el mismo texto: el menú y el horario actúan sobre la elegida', async ({ cmPage }) => {
    const poner = () => cmPage.evaluate((hoy) => { S.goals[hoy] = [{ text: 'Llamar', done: false, priority: 2, q: 'ui' }, { text: 'Llamar', done: false, priority: 2, q: 'ni' }]; renderGoals(); }, FECHA);
    const cuadrantes = () => leer(cmPage, () => S.goals['2026-12-20'].map((g) => g.q + (g.time ? ' ' + g.time : '')));
    await poner(); await menu(cmPage); await opcion(cmPage, 'eliminar');
    expect(await cuadrantes()).toEqual(['ui']);
    await poner(); await horario(cmPage); await guardar(cmPage);
    expect(await cuadrantes()).toEqual(['ui', 'ni 15:30']);
    // Con un cambio ajeno en el medio no se puede saber cuál de las dos era: no toca ninguna y avisa.
    for (const cambio of [(s) => { s.goals['2026-12-20'].splice(1, 1); }, (s) => { s.goals['2026-12-20'][1].priority = 3; }]) {
      await poner(); await menu(cmPage); await remoto(cmPage, cambio);
      const antes = await cuadrantes();
      await opcion(cmPage, 'eliminar');
      expect(await cuadrantes()).toEqual(antes);
      expect(await toasts(cmPage)).toContain('cambió o se borró en el otro equipo');
      await poner(); await horario(cmPage); await remoto(cmPage, cambio); await guardar(cmPage);
      expect(await cuadrantes()).toEqual(antes);
      await cmPage.evaluate(() => { closeModal('modal-goal-hora'); T.toasts.length = 0; });
    }
  });

  test('tarea vieja sin identificador y con texto único: la encuentra aunque la lista se haya corrido', async ({ cmPage }) => {
    await cmPage.evaluate((hoy) => { S.goals[hoy] = ['Alfa', 'Beta'].map((text) => ({ text, done: false, priority: 2, q: 'ni' })); renderGoals(); }, FECHA);
    await menu(cmPage); await remoto(cmPage, sacarPrimera); await opcion(cmPage, 'eliminar');
    expect(await textos(cmPage)).toEqual([]);
  });

  test('reprogramar una tarea al mismo día en que ya está: no la mueve ni rompe', async ({ cmPage }) => {
    const r = await cmPage.evaluate(() => {
      const m = getTomorrow(); S.goals[m] = [{ id: 'm1', text: 'De mañana', done: false, priority: 2, q: 'ni' }];
      pendReprogramar(m, 'm1'); pendReproManana();
      return JSON.parse(JSON.stringify(S.goals[m]));
    });
    expect(r).toEqual([{ id: 'm1', text: 'De mañana', done: false, priority: 2, q: 'ni' }]);
    expect(await toasts(cmPage)).toContain('ya está en ese día');
  });

  test('«Repetir» sobre una tarea vieja sin identificador la aplica a esa y no a la primera', async ({ cmPage }) => {
    await cmPage.evaluate((hoy) => { S.goals[hoy] = ['Alfa', 'Beta'].map((text) => ({ text, done: false, priority: 2, q: 'ni' })); openGoalRepeat(hoy, 1); }, FECHA);
    await cmPage.locator('#goalRepDays button[data-v="0"]').click();
    await cmPage.evaluate(() => saveGoalRepeat());
    expect(await leer(cmPage, () => [S.goalRepeats.map((r) => r.text), S.goals['2026-12-20'].map((g) => !!g.repId)])).toEqual([['Beta'], [false, true]]);
  });

  test('«Repetir» con la tarea borrada afuera: avisa y no guarda', async ({ cmPage }) => {
    await cmPage.evaluate((hoy) => openGoalRepeat(hoy, 1), FECHA);
    await cmPage.locator('#goalRepDays button[data-v="0"]').click();
    await remoto(cmPage, (s) => { s.goals['2026-12-20'].splice(1, 1); });
    const antes = await guardados(cmPage);
    await cmPage.evaluate(() => saveGoalRepeat());
    expect(await toasts(cmPage)).toContain('Esta tarea se borró en el otro equipo');
    expect(await guardados(cmPage)).toBe(antes);
    expect(await leer(cmPage, () => S.goalRepeats)).toEqual([]);
  });

  test('el horario se guarda en la tarea de la ventana aunque la lista se haya corrido', async ({ cmPage }) => {
    await horario(cmPage);
    await remoto(cmPage, sacarPrimera);
    await guardar(cmPage);
    expect(await textos(cmPage)).toEqual(['Beta 15:30', 'Gama']);
  });

  test('horario de una tarea borrada afuera: avisa, la ventana queda abierta y no toca las otras', async ({ cmPage }) => {
    await horario(cmPage);
    await remoto(cmPage, (s) => { s.goals['2026-12-20'].splice(1, 1); });
    await guardar(cmPage);
    expect(await textos(cmPage)).toEqual(['Alfa', 'Gama']);
    expect(await toasts(cmPage)).toContain('Esta tarea se borró en el otro equipo');
    await expect(cmPage.locator('#modal-goal-hora')).toHaveClass(/open/);
  });
});

test.describe('desaprobar una materia', () => {
  const CODE = '60-1351';
  const fila = (page) => page.evaluate((c) => { const n = CORR_SUBJECTS.find((s) => s.code === c).nombre; for (const y of S.lawProgress.years) for (const s of y.subjects) if (s.done) return { y: y.id, s: s.id, n }; return null; }, CODE);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage);
    await cmPage.evaluate((c) => { S.lawProgress.years.forEach((y) => y.subjects.forEach((s) => { s.done = false; })); S.carrera = { regular: {}, pick: {} }; Correlativas.setEstado(c, 'aprobada'); T.toasts.length = 0; }, CODE);
    expect(await cmPage.evaluate((c) => Correlativas.estado(c), CODE)).toBe('aprobada');
  });
  const afuera = (page) => remoto(page, (s) => { s.lawProgress.years.forEach((y) => y.subjects.forEach((x) => { x.done = false; })); s.carrera.regular['60-1351'] = true; });
  const aceptar = (page) => page.locator('#fin-confirmar-ok').click();
  const abrirCasilla = async (page) => { const f = await fila(page); await page.evaluate((f) => lawSubjectCheck(f.y, f.s), f); };
  const abrirPlan = (page) => page.evaluate((c) => Correlativas.setEstado(c, 'aprobada'), CODE);

  for (const [nombre, abrir] of [['casilla de la carrera', abrirCasilla], ['botón del plan de carrera', abrirPlan]]) {
    test(nombre + ': si el otro equipo ya la desaprobó, aceptar no la vuelve a aprobar ni pierde la regularidad', async ({ cmPage }) => {
      await abrir(cmPage);
      await expect(cmPage.locator('#modal-confirmar')).toHaveClass(/open/);
      await afuera(cmPage);
      await aceptar(cmPage);
      expect(await cmPage.evaluate((c) => Correlativas.estado(c), CODE)).toBe('regular');
    });
    test(nombre + ': sin cambios afuera, desaprueba como siempre', async ({ cmPage }) => {
      await abrir(cmPage);
      await aceptar(cmPage);
      expect(await cmPage.evaluate((c) => Correlativas.estado(c), CODE)).not.toBe('aprobada');
    });
  }
});

test('ventana del programa abierta y plan de estudio borrado afuera: se cierra sin romperse', async ({ cmPage }) => {
  await preparar(cmPage);
  await cmPage.evaluate((hoy) => {
    S.sgc = S.sgc || {};
    S.sgc.finales = [{ id: 'f1', materia: 'Materia inventada', fecha: '2027-01-10', tipo: 'Final Oral', done: false, doneEl: null,
      plan: { horasSemana: 6, dias: [0, 1, 2, 3, 4, 5, 6], hora: '18:00', creado: hoy, totalHoras: 10 }, unidades: [{ id: 'u1', n: 1, titulo: 'Tema 1', estado: 'pend', dia: hoy, rep: false, hist: [] }] }];
    S.pomodoroHistory = []; S.dayPlan = {};
    Finales.uAbrir('f1');
  }, FECHA);
  await remoto(cmPage, (s) => { delete s.sgc.finales[0].plan; });
  await cmPage.evaluate(() => Finales.uVolver());
  await expect(cmPage.locator('#modal-unidades')).not.toHaveClass(/open/);
});
