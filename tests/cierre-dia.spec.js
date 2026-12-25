// Cierre del día en 4 pasos (foco.js): Tu día (automático) · Qué aprendí · Mañana (DEBO → metas de mañana) · Cerrar.
// Datos inventados; reloj simulado: jueves 3/12/2026 23:41 (el cierre es del 2026-12-03, mañana es el 2026-12-04).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');

const HOY = '2026-12-03', MAN = '2026-12-04';
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const a = (page, h = 23, m = 41, dia = 3) => page.clock.setFixedTime(new Date(2026, 11, dia, h, m));
const abrir = async (page) => { await page.evaluate(() => Foco.abrirCierre()); await expect(page.locator('#ov-foco-cierre.show #fo-cierre-host')).toBeVisible(); };
const titulo = (page) => page.locator('#ov-foco-cierre .cd-ovt');
const seguir = async (page, veces = 1) => { for (let i = 0; i < veces; i++) await page.locator('#ov-foco-cierre .cd-go[data-act="seguir"]').click(); };
const irA = async (page, n) => { await page.locator('#ov-foco-cierre .cd-st[data-n="' + n + '"]').click(); };

// Un día completo de datos: registros, hábitos, metas, comida, estudio, entreno, sueño, gasto y 12 cierres para los días parecidos.
const sembrar = (page) => page.evaluate(({ HOY, MAN }) => {
  S.registros.forEach((r) => { r.inicio = '2026-11-01T00:00'; });   // el principal avisa a las 11, 15 y 19
  S.registroRespuestas = [
    { id: 'r1', registroId: 'reg_principal', fecha: HOY, hora: '11:03', slot: HOY + 'T11:00', categoria: 'estudio', actividad: 'Cap. 3 con el celular en otra pieza', pensamiento: '', energia: 4, valAct: 1, valPen: 0, extras: [] },
    { id: 'r2', registroId: 'reg_principal', fecha: HOY, hora: '15:05', slot: HOY + 'T15:00', categoria: 'pantalla', actividad: 'Mirando videos en el celular después de entrenar', pensamiento: 'En el final, en vez de prepararlo', energia: 2, valAct: -1, valPen: -1, extras: [] },
  ];   // las 19:00 quedan sin responder
  S.habitTrackers = { vida: [{ id: 'h1', name: 'Leer', days: { '2026-12-02': 'done', [HOY]: 'done' } }, { id: 'h2', name: 'Agua', days: { '2026-12-02': 'done' } }] };
  S.goals = { [HOY]: [{ id: 'g1', text: 'Mandar el mail', done: true }, { id: 'g2', text: 'Llamar al contador', done: false }, { id: 'g3', text: 'Pagar la luz', done: false }] };
  S.comidas = { alimentos: [{ id: 'a1', nombre: 'Ensalada', unidad: 'u', sana: true, comidas: ['almuerzo'] }, { id: 'a2', nombre: 'Pizza', unidad: 'u', sana: false, comidas: ['cena'] }, { id: 'a3', nombre: 'Avena', unidad: 'u', sana: true, comidas: ['desayuno'] }],
    registro: { [HOY]: { desayuno: { a3: { ok: true } }, almuerzo: { a1: { ok: true } }, cena: { a2: { ok: true } } } } };
  S.pomodoroHistory = [{ id: 'p1', date: HOY, minutes: 100, materia: 'Obligaciones' }, { id: 'p2', date: HOY, minutes: 60, materia: 'Obligaciones' }];
  S.routines = (S.routines || []).filter((r) => r.id !== 'rtn_legs').concat([{ id: 'rtn_legs', name: 'Piernas', exercises: [] }]);
  S.routineLog = { rtn_legs: [{ id: 'l1', date: HOY, sets: 14, vol: 1000, duration: 3600, exSets: {} }] };
  S.sleepLog = { [HOY]: { hours: 6.5 } };
  S.transactions = [{ id: 't1', type: 'expense', name: 'Super', amount: 12000, date: HOY, category: 'food' }, { id: 't2', type: 'expense', name: 'Cine', amount: 6400, date: HOY, category: 'other' }];
  // 12 días de cierre con su sueño: 6 de 8 h (atención 4) y 6 de 6 h (atención 2)
  S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00', '15:00', '19:00'] } };
  for (let i = 0; i < 12; i++) {
    const ds = '2026-11-' + String(10 + i).padStart(2, '0'), largo = i % 2 === 0;
    S.foco.dias[ds] = { atencion: largo ? 4 : 2, energia: largo ? 5 : 3, nota: '' };
    S.sleepLog[ds] = { hours: largo ? 8 : 6 };
  }
}, { HOY, MAN });

test.describe('Cierre del día', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza: el viewport se fija adentro'); });

  test('4 pasos con barra de luces, Seguir y Volver; acento Vida', async ({ cmPage: page, consoleErrors }) => {
    await a(page); await abrir(page);
    await expect(titulo(page)).toHaveText('Tu día');
    await expect(page.locator('#ov-foco-cierre .cd-st')).toHaveText(['Tu día', 'Aprendí', 'Mañana', 'Cerrar']);
    await expect(page.locator('#ov-foco-cierre .cd-st.on')).toHaveCount(1);
    expect(await page.locator('#ov-foco-cierre').evaluate((e) => e.style.getPropertyValue('--cm-accent'))).toContain('c-vida');
    await expect(page.locator('#ov-foco-cierre .cd-go')).toHaveText('Seguir · Qué aprendí');
    await expect(page.locator('#ov-foco-cierre .cd-back')).toHaveCount(0);
    await seguir(page); await expect(titulo(page)).toHaveText('Qué aprendí');
    await expect(page.locator('#ov-foco-cierre .cd-st.done')).toHaveCount(1);
    await seguir(page); await expect(titulo(page)).toHaveText('Mañana');
    await seguir(page); await expect(titulo(page)).toHaveText('Cerrar');
    await expect(page.locator('#ov-foco-cierre .cd-go.p')).toHaveText('Cerrar el día');
    await page.locator('#ov-foco-cierre .cd-back').click(); await expect(titulo(page)).toHaveText('Mañana');
    await irA(page, 1); await expect(titulo(page)).toHaveText('Tu día');
    expect(consoleErrors).toEqual([]);
  });

  test('paso 1 con datos: columnas de energía, números del día, marcas y días parecidos', async ({ cmPage: page, consoleErrors }) => {
    await a(page); await sembrar(page); await abrir(page);
    // energía: 11 y 15 respondidas, 19 sin responder (hueco)
    await expect(page.locator('#ov-foco-cierre .cd-ecol')).toHaveCount(3);
    await expect(page.locator('#ov-foco-cierre .cd-ecol.na')).toHaveCount(1);
    await expect(page.locator('#ov-foco-cierre .cd-ecol').nth(0).locator('.cd-seg i.on')).toHaveCount(4);
    await expect(page.locator('#ov-foco-cierre .cd-ecol').nth(1).locator('.cd-seg i.on')).toHaveCount(2);
    await expect(page.locator('#ov-foco-cierre .cd-ecol').nth(0).locator('.cd-th.up')).toHaveCount(1);
    await expect(page.locator('#ov-foco-cierre .cd-ecol').nth(1).locator('.cd-th.dn')).toHaveCount(1);
    await expect(page.locator('#ov-foco-cierre #cd-edet')).toContainText('Cap. 3 con el celular en otra pieza');   // elegida por defecto: la primera con 👍/👎
    await page.locator('#ov-foco-cierre .cd-ecol').nth(1).click();
    await expect(page.locator('#ov-foco-cierre #cd-edet')).toContainText('Mirando videos en el celular después de entrenar');
    await expect(page.locator('#ov-foco-cierre #cd-edet')).toContainText('En el final, en vez de prepararlo');
    await page.locator('#ov-foco-cierre .cd-ecol').nth(2).click();
    await expect(page.locator('#ov-foco-cierre #cd-edet')).toContainText('No respondiste este aviso');
    // números
    const tile = (n) => page.locator('#ov-foco-cierre .cd-tile', { hasText: n });
    await expect(tile('Hábitos').locator('.cd-num')).toHaveText('1/2');
    await expect(tile('Metas').locator('.cd-num')).toHaveText('1/3');
    await expect(tile('Comida sana').locator('.cd-num')).toHaveText('2/3');
    await expect(tile('Estudio').locator('.cd-num')).toHaveText('2 h 40');
    await expect(tile('Estudio')).toContainText('Obligaciones');
    await expect(tile('Entreno').locator('.cd-num')).toHaveText('Piernas');
    await expect(tile('Entreno')).toContainText('14 series');
    await expect(tile('Sueño').locator('.cd-num')).toHaveText('6 h 30');
    await expect(page.locator('#ov-foco-cierre .cd-gasto')).toContainText('$ 18.400');
    await expect(page.locator('#ov-foco-cierre .cd-gasto')).toContainText('2 movimientos');
    // lo que marcaste: 3 marcas (👍 actividad, 👎 actividad, 👎 pensamiento) de 2 registros
    await expect(page.locator('#ov-foco-cierre .cd-mk')).toHaveCount(3);
    await expect(page.locator('#ov-foco-cierre .cd-card', { hasText: 'Lo que marcaste' }).locator('.cd-ch small')).toHaveText('2 de 2 registros');
    // días parecidos: 12 días, sueño de 6,5 h = «menos de 7 h» (atención 2,0) contra «7 h o más» (4,0)
    const cruce = page.locator('#ov-foco-cierre .cd-card', { hasText: 'Días parecidos' });
    await expect(cruce.locator('.cd-ch small')).toHaveText('12 días cargados');
    await expect(cruce.locator('.cd-row').first()).toContainText('Menos de 7 h');
    await expect(cruce.locator('.cd-row').first()).toContainText('como hoy');
    await expect(cruce.locator('.cd-row').first().locator('.cd-v')).toHaveText('2,0');
    await expect(cruce.locator('.cd-row').nth(1).locator('.cd-v')).toHaveText('4,0');
    await expect(cruce).toContainText('no qué lo causa');
    expect(consoleErrors).toEqual([]);
  });

  test('paso 1 sin datos: cada tarjeta lo dice con claridad', async ({ cmPage: page, consoleErrors }) => {
    await a(page);
    await page.evaluate(() => { S.foco = undefined; S.registroRespuestas = []; S.goals = {}; S.habitTrackers = {}; S.comidas = undefined; S.pomodoroHistory = []; S.routineLog = {}; S.workoutLog = {}; S.sleepLog = {}; S.transactions = []; S.cardCharges = []; });
    await abrir(page);
    await expect(page.locator('#ov-foco-cierre')).toContainText('Hoy todavía no respondiste ningún registro de energía');
    for (const t of ['Sin hábitos hoy', 'Sin metas hoy', 'Sin comidas cargadas', 'Sin estudio hoy', 'Sin entreno hoy', 'Sin dato de anoche', 'No cargaste gastos hoy']) await expect(page.locator('#ov-foco-cierre')).toContainText(t);
    await expect(page.locator('#ov-foco-cierre')).toContainText('Hoy no marcaste ningún');
    await expect(page.locator('#ov-foco-cierre')).toContainText('Faltan datos: llevás 0 de 10 días cargados');
    expect(consoleErrors).toEqual([]);
  });

  test('paso 2: los 👍/👎 pasan a su caja con un toque, se agrega texto libre y se quita; hacer principio y días seguidos', async ({ cmPage: page, consoleErrors }) => {
    await a(page); await sembrar(page);
    await page.evaluate(() => { S.foco.dias['2026-12-02'] = { atencion: 3, energia: 3, nota: '', repetir: ['Cap. 3 con el celular en otra pieza'] }; S.foco.dias['2026-12-01'] = { atencion: 3, energia: 3, nota: '', repetir: ['cap. 3 con el celular en otra pieza'] }; });
    await abrir(page); await seguir(page);
    await expect(titulo(page)).toHaveText('Qué aprendí');
    const rep = page.locator('#ov-foco-cierre .cd-card.g'), nor = page.locator('#ov-foco-cierre .cd-card.r');
    await expect(rep.locator('.cd-chip')).toHaveText(['👍 Cap. 3 con el celular en otra pieza']);
    await expect(nor.locator('.cd-chip')).toHaveText(['👎 Mirando videos en el celular después de entrenar', '👎 En el final, en vez de prepararlo']);
    await expect(rep.locator('.cd-it')).toHaveCount(0);
    await rep.locator('.cd-chip').click();
    await expect(rep.locator('.cd-it')).toHaveCount(1);
    await expect(rep.locator('.cd-chip.used')).toHaveCount(1);
    await expect(rep.locator('.cd-ch small')).toHaveText('1');
    await expect(rep.locator('.cd-srow span').first()).toHaveText('3 días seguidos');   // 1/12, 2/12 y hoy, con coincidencia exacta de texto normalizado
    await expect(rep.locator('.cd-wk .on')).toHaveCount(3);
    await nor.locator('.cd-chip').first().click();
    await expect(nor.locator('.cd-it .cd-t')).toHaveText(['Mirando videos en el celular después de entrenar']);
    // texto libre
    await nor.locator('input.cd-in').fill('Dormirme tarde');
    await nor.locator('.cd-addb').click();
    await expect(nor.locator('.cd-it .cd-t')).toHaveText(['Mirando videos en el celular después de entrenar', 'Dormirme tarde']);
    await nor.locator('.cd-x').nth(1).click();
    await expect(nor.locator('.cd-it')).toHaveCount(1);
    // hacer principio: usa la función de Principios, un solo principio por texto
    await rep.locator('[data-act="principio"]').click();
    await expect(rep.locator('.cd-gb[disabled]')).toHaveText('Está en Principios');
    const ps = await page.evaluate(() => S.principios.principios.filter((p) => p.aprendizajeId && p.aprendizajeId.startsWith('cierre:')).map((p) => ({ e: p.enunciado, f: p.fuente, t: p.tipo })));
    expect(ps).toEqual([{ e: 'Cap. 3 con el celular en otra pieza', f: 'Cierre del día', t: 'principio' }]);
    expect(consoleErrors).toEqual([]);
  });

  test('«Ya te pasó»: un no-repetir parecido a un cierre anterior y a un aprendizaje muestra cuándo y qué te habías propuesto; «Usarlo mañana» lo manda a DEBO', async ({ cmPage: page, consoleErrors }) => {
    await a(page); await sembrar(page);
    await page.evaluate(() => {
      S.foco.dias['2026-12-01'] = { atencion: 3, energia: 3, nota: '', noRepetir: ['Videos en el celular después de entrenar'] };
      S.aprendizajes = [{ id: 'ap1', fecha: '2026-11-28', registroId: 'reg_principal', respuestaId: 'x', sobre: 'actividad', contexto: 'Videos largos en el celular después de entrenar', etiquetas: [], queHago: 'Dejar el celular cargando en el living al llegar' }];
    });
    await abrir(page); await seguir(page);
    const nor = page.locator('#ov-foco-cierre .cd-card.r');
    await expect(nor.locator('.cd-mem')).toHaveCount(0);
    await nor.locator('.cd-chip').first().click();
    const mem = nor.locator('.cd-mem');
    await expect(mem).toContainText('Ya te pasó el 28/11 y el 1/12.');
    await expect(mem).toContainText('Esa vez te propusiste: «Dejar el celular cargando en el living al llegar».');
    await mem.locator('[data-act="usar"]').click();
    await expect(nor.locator('.cd-mem .cd-gb[disabled]')).toHaveText('Ya está en mañana');
    await seguir(page);
    await expect(titulo(page)).toHaveText('Mañana');
    await expect(page.locator('#ov-foco-cierre .cd-dt').first()).toHaveValue('Dejar el celular cargando en el living al llegar');
    await expect(page.locator('#cd-dcount')).toHaveText('1 de 3');
    // sin nada parecido, no aparece
    await page.evaluate(() => { S.foco.dias['2026-12-01'].noRepetir = []; S.aprendizajes = []; });
    await irA(page, 2); await page.locator('#ov-foco-cierre .cd-x').click(); await nor.locator('.cd-chip').nth(1).click();
    await expect(nor.locator('.cd-mem')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('paso 3: agenda de mañana con datos reales, hasta 3 DEBO con hora, chips de lo que quedó sin hacer y aviso al pasar de 3', async ({ cmPage: page, consoleErrors }) => {
    await a(page); await sembrar(page);
    await page.evaluate(({ MAN }) => {
      S.cursada = [{ id: 'c1', tipo: 'clase', materia: 'Obligaciones', titulo: 'Unidad 3', fecha: MAN, hora: '09:00' }];
      S.sgc = { finales: [{ id: 'f1', materia: 'Obligaciones', tipo: 'Final', fecha: '2026-12-10' }] };
      S.reminders = { vida: [{ id: 'rm1', title: 'Resumen de la tarjeta', datetime: MAN + 'T10:30', priority: 'medium' }], finanzas: [], salud: [], conocimiento: [], ia: [] };
      S.routines = S.routines.concat([{ id: 'rtn_torso', name: 'Torso', exercises: [] }]);
      const d = new Date(2026, 11, 4), dow = String((d.getDay() + 6) % 7);   // día del plan: lunes = 0
      S.planEntreno = Object.assign(window.PlanEntreno.vacio(), { fijo: Object.assign({}, window.PlanEntreno.vacio().fijo, { [dow]: { u1: { tipo: 'rutina', id: 'rtn_torso', franja: 'tarde', uid: 'u1', o: 0 } } }) });
    }, { MAN });
    await abrir(page); await irA(page, 3);
    const ag = page.locator('#ov-foco-cierre .cd-ag');
    await expect(ag.filter({ hasText: 'Clase de Obligaciones' }).locator('b')).toHaveText('09:00');
    await expect(ag.filter({ hasText: 'Resumen de la tarjeta' }).locator('b')).toHaveText('10:30');
    await expect(ag.filter({ hasText: 'Torso' }).locator('b')).toHaveText('Entreno');
    await expect(ag.filter({ hasText: 'Final de Obligaciones' }).locator('b')).toHaveText('En 6 días');
    await expect(ag.locator('b').first()).toHaveText('09:00');   // en orden: lo que tiene hora primero
    // chips de lo no hecho hoy (solo las metas sin tildar)
    await expect(page.locator('#cd-dchips .cd-chip')).toHaveText(['Llamar al contador', 'Pagar la luz']);
    await page.locator('#cd-dchips .cd-chip').first().click();
    await expect(page.locator('#ov-foco-cierre .cd-dt').first()).toHaveValue('Llamar al contador');
    await expect(page.locator('#cd-dchips .cd-chip.used')).toHaveCount(1);
    await page.locator('#ov-foco-cierre .cd-dt').nth(1).fill('Mandar la propuesta');
    await page.locator('#ov-foco-cierre .cd-hr').nth(1).fill('11:00');
    await page.locator('#ov-foco-cierre .cd-dt').nth(2).fill('Estudiar el cap. 4');
    await expect(page.locator('#cd-dcount')).toHaveText('3 de 3');
    await page.locator('#cd-dchips .cd-chip').nth(1).click();   // una cuarta: no entra y avisa
    await expect(page.locator('#cd-dfull')).toContainText('Ya tenés 3');
    await expect(page.locator('#ov-foco-cierre .cd-dt')).toHaveCount(3);
    expect(consoleErrors).toEqual([]);
  });

  test('cerrar: guarda atención y energía en los mismos campos, nota, repetir y no repetir; las DEBO son metas de mañana con debo:true y reeditar no duplica', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    await a(page); await sembrar(page);
    await page.evaluate(({ MAN }) => { S.goals[MAN] = [{ id: 'gm1', text: 'Algo que ya había', done: false, priority: 'mid', q: 'ni', time: null }]; }, { MAN });
    await abrir(page); await seguir(page);
    await page.locator('#ov-foco-cierre .cd-card.g .cd-chip').click();
    await page.locator('#ov-foco-cierre .cd-card.r .cd-chip').first().click();
    await seguir(page);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('Resumen del cap. 4');
    await page.locator('#ov-foco-cierre .cd-hr').nth(0).fill('8:00');
    await page.locator('#ov-foco-cierre .cd-dt').nth(1).fill('Mandar la propuesta');
    await seguir(page);
    // sin elegir atención y energía no cierra
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre.show')).toBeVisible();
    expect(await page.evaluate((d) => (S.foco.dias[d] || {}).atencion, HOY)).toBeUndefined();
    await page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="4"]').click();
    await page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="2"]').click();
    await expect(page.locator('#ov-foco-cierre .cd-n.on')).toHaveCount(2);
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="atencion"].lit')).toHaveCount(3);
    await page.fill('#fo-nota', 'Me quedó dando vueltas el final');
    const preg0 = await page.locator('#ov-foco-cierre .cd-pq span').innerText();
    await page.locator('#ov-foco-cierre .cd-pq .cd-gb').click();   // «Otra»
    await expect(page.locator('#ov-foco-cierre .cd-pq span')).not.toHaveText(preg0);
    const preg = await page.locator('#ov-foco-cierre .cd-pq span').innerText();
    await page.fill('#fo-resp', 'A mi hermana');
    await expect(page.locator('#ov-foco-cierre .cd-sum')).toContainText('4 · 2');
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre .cd-done')).toBeVisible();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    const r = await page.evaluate(({ HOY, MAN }) => ({ dia: S.foco.dias[HOY], metas: S.goals[MAN] }), { HOY, MAN });
    expect(r.dia).toMatchObject({ atencion: 4, energia: 2, nota: 'Me quedó dando vueltas el final', repetir: ['Cap. 3 con el celular en otra pieza'], noRepetir: ['Mirando videos en el celular después de entrenar'], pregunta: preg, respuesta: 'A mi hermana' });
    expect(r.dia.debo.map((d) => [d.texto, d.hora])).toEqual([['Resumen del cap. 4', '08:00'], ['Mandar la propuesta', '']]);
    const debos = r.metas.filter((g) => g.debo);
    expect(debos.map((g) => [g.text, g.time, g.done])).toEqual([['Resumen del cap. 4', '08:00', false], ['Mandar la propuesta', null, false]]);
    expect(r.metas).toHaveLength(3);   // la que ya había + 2 DEBO
    expect(r.metas.find((g) => g.id === 'gm1')).toEqual({ id: 'gm1', text: 'Algo que ya había', done: false, priority: 'mid', q: 'ni', time: null });   // la que ya existía queda igual, sin marca DEBO
    expect(r.dia.debo.map((d) => d.goalId)).toEqual(debos.map((g) => g.id));
    const ids = debos.map((g) => g.id);

    // reabrir: muestra lo guardado y permite editar; cerrar de nuevo actualiza las MISMAS metas
    await abrir(page);
    await irA(page, 3);
    await expect(page.locator('#ov-foco-cierre .cd-dt').nth(0)).toHaveValue('Resumen del cap. 4');
    await expect(page.locator('#ov-foco-cierre .cd-hr').nth(0)).toHaveValue('08:00');
    await expect(page.locator('#ov-foco-cierre .cd-dt').nth(1)).toHaveValue('Mandar la propuesta');
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('Resumen del cap. 4 y 5');
    await page.locator('#ov-foco-cierre .cd-dt').nth(1).fill('');   // sacar una
    await seguir(page);
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="4"]')).toHaveClass(/on/);
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="2"]')).toHaveClass(/on/);
    await expect(page.locator('#fo-nota')).toHaveValue('Me quedó dando vueltas el final');
    await expect(page.locator('#fo-resp')).toHaveValue('A mi hermana');
    await expect(page.locator('#ov-foco-cierre .cd-ovd')).toContainText('Ya cerraste este día');   // el aviso vive en el paso Cerrar
    await expect(page.locator('#ov-foco-cierre .cd-go.p')).toHaveText('Actualizar el cierre');
    await page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="3"]').click();
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    const r2 = await page.evaluate(({ HOY, MAN }) => ({ dia: S.foco.dias[HOY], metas: S.goals[MAN], dias: Object.keys(S.foco.dias).filter((k) => k === HOY).length }), { HOY, MAN });
    expect(r2.dias).toBe(1);
    expect(r2.dia).toMatchObject({ atencion: 4, energia: 3 });
    const d2 = r2.metas.filter((g) => g.debo);
    expect(d2.map((g) => [g.text, g.time])).toEqual([['Resumen del cap. 4 y 5', '08:00']]);   // una sola meta con el texto nuevo; la sacada se fue
    expect(d2[0].id).not.toBe(ids[0]);   // el id sigue al texto (debo-id-sigue-al-texto)
    expect(r2.dia.debo.map((d) => d.goalId)).toEqual([d2[0].id]);
    expect(r2.metas).toHaveLength(2);
    // cerrar por tercera vez sin cambios: nada se duplica
    await abrir(page); await irA(page, 4); await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    expect(await page.evaluate((m) => S.goals[m].length, MAN)).toBe(2);
    // el aviso nocturno ya no pide el cierre y Foco/Consejero siguen leyendo los mismos campos
    expect(await page.evaluate(() => window.CMRituales.map((f) => f()).filter(Boolean).length)).toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('una meta de mañana que ya existía y se escribe como DEBO se adopta sin cambiarle el texto; al sacarla del cierre sigue ahí', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(60000);
    await a(page); await sembrar(page);
    await page.evaluate(({ MAN }) => { S.goals[MAN] = [{ id: 'gm1', text: 'Algo que ya había', done: false, priority: 'mid', q: 'ni', time: null }]; }, { MAN });
    await abrir(page); await irA(page, 3);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('algo que ya HABIA');
    await irA(page, 4);
    await page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="3"]').click();
    await page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="3"]').click();
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    const m1 = await page.evaluate((m) => S.goals[m], MAN);
    expect(m1).toHaveLength(1);   // no se duplicó
    expect(m1[0]).toMatchObject({ id: 'gm1', text: 'Algo que ya había', debo: true, done: false });
    // reabrir y sacarla del cierre: la meta NO se borra, solo pierde la marca
    await abrir(page); await irA(page, 3);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('');
    await irA(page, 4);
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    const m2 = await page.evaluate((m) => S.goals[m], MAN);
    expect(m2).toHaveLength(1);
    expect(m2[0]).toMatchObject({ id: 'gm1', text: 'Algo que ya había', done: false, priority: 'mid' });
    expect(m2[0].debo).toBeUndefined();
    expect(consoleErrors).toEqual([]);
  });

  test('lo tipeado no se pierde al cerrar la ventana a mitad y al reabrir sigue en el mismo paso', async ({ cmPage: page }) => {
    await a(page); await sembrar(page);
    await abrir(page); await irA(page, 3);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('Estudiar el cap. 4');
    await page.locator('#ov-foco-cierre .cd-hr').nth(0).fill('07:30');
    await irA(page, 4);
    await page.fill('#fo-nota', 'Escribí algo largo');
    await page.fill('#fo-resp', 'Una respuesta');
    await page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="5"]').click();
    await page.locator('#ov-foco-cierre .cm-ov-close').click();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    expect(await page.evaluate((d) => S.foco.dias[d], HOY)).toBeUndefined();   // nada guardado todavía
    await abrir(page);
    await expect(titulo(page)).toHaveText('Cerrar');
    await expect(page.locator('#fo-nota')).toHaveValue('Escribí algo largo');
    await expect(page.locator('#fo-resp')).toHaveValue('Una respuesta');
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="5"]')).toHaveClass(/on/);
    await irA(page, 3);
    await expect(page.locator('#ov-foco-cierre .cd-dt').nth(0)).toHaveValue('Estudiar el cap. 4');
    await expect(page.locator('#ov-foco-cierre .cd-hr').nth(0)).toHaveValue('07:30');
  });

  test('lo escrito en cada paso sobrevive a recargar la página a mitad del cierre; al cerrar el día el borrador se borra', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(90000);
    await a(page); await sembrar(page);
    await abrir(page); await irA(page, 2);
    await page.locator('#ov-foco-cierre .cd-add[data-box="rep"] input').fill('Algo propio que salió bien');
    await page.locator('#ov-foco-cierre .cd-add[data-box="rep"] input').press('Enter');
    await irA(page, 3);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('Estudiar el cap. 4');
    await page.locator('#ov-foco-cierre .cd-hr').nth(0).fill('07:30');
    await page.locator('#ov-foco-cierre .cd-dt').nth(1).fill('Llamar al contador');
    await irA(page, 4);
    await page.fill('#fo-nota', 'Nota a medio escribir');
    await page.fill('#fo-resp', 'Respuesta a medias');
    await page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="5"]').click();
    await page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="2"]').click();
    await page.fill('#fo-nota', 'Nota a medio escribir, con más');   // lo último tipeado, sin tocar nada después
    // El fixture escribe cdm_avisoNotifDia con la fecha REAL en su init script (corre antes que el reloj simulado): sin esto, tras recargar, el aviso de notificaciones bloqueadas del día simulado tapa el cierre.
    await page.addInitScript((dia) => { try { localStorage.setItem('cdm_avisoNotifDia', dia); } catch (e) {} }, HOY);
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    await a(page); await abrir(page);
    await expect(titulo(page)).toHaveText('Cerrar');
    await expect(page.locator('#fo-nota')).toHaveValue('Nota a medio escribir, con más');
    await expect(page.locator('#fo-resp')).toHaveValue('Respuesta a medias');
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="5"]')).toHaveClass(/on/);
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="2"]')).toHaveClass(/on/);
    await irA(page, 3);
    await expect(page.locator('#ov-foco-cierre .cd-dt').nth(0)).toHaveValue('Estudiar el cap. 4');
    await expect(page.locator('#ov-foco-cierre .cd-hr').nth(0)).toHaveValue('07:30');
    await expect(page.locator('#ov-foco-cierre .cd-dt').nth(1)).toHaveValue('Llamar al contador');
    await irA(page, 2);
    await expect(page.locator('#ov-foco-cierre .cd-card.g .cd-it .cd-t')).toContainText('Algo propio que salió bien');
    // cerrar el día guarda todo y borra el borrador
    await irA(page, 4); await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(page.locator('#ov-foco-cierre.show')).toHaveCount(0);
    const r = await page.evaluate((HOY) => ({ dia: S.foco.dias[HOY], borrador: localStorage.getItem('cm_fo_draft') }), HOY);
    expect(r.borrador).toBeNull();
    expect(r.dia).toMatchObject({ atencion: 5, energia: 2, nota: 'Nota a medio escribir, con más', respuesta: 'Respuesta a medias' });
    expect(r.dia.repetir).toContain('Algo propio que salió bien');
    expect(r.dia.debo.map((d) => [d.texto, d.hora])).toEqual([['Estudiar el cap. 4', '07:30'], ['Llamar al contador', '']]);
    expect(consoleErrors).toEqual([]);
  });

  test('un borrador viejo de este dispositivo no pisa un cierre hecho después en otro; uno más nuevo que el cierre sí se conserva', async ({ cmPage: page, consoleErrors }) => {
    await a(page); await sembrar(page);
    const preparar = (page, tBorrador, tCierre) => page.evaluate(({ HOY, tBorrador, tCierre }) => {
      S.foco.dias[HOY] = Object.assign({}, S.foco.dias[HOY], { atencion: 4, energia: 3, nota: 'Cerrado en el celular', cerradoEn: tCierre });
      localStorage.setItem('cm_fo_draft', JSON.stringify({ ds: HOY, t: tBorrador, paso: 4, atencion: 1, energia: 1, notaTmp: 'Borrador viejo', repetir: [], noRepetir: [], debo: [], pi: 0, respuesta: '' }));
      _foDraft = null;
    }, { HOY, tBorrador, tCierre });
    const ahora = await page.evaluate(() => Date.now());
    // borrador ANTERIOR al cierre del otro dispositivo → manda lo guardado y el borrador se descarta
    await preparar(page, ahora - 60000, ahora);
    await abrir(page); await irA(page, 4);
    await expect(page.locator('#fo-nota')).toHaveValue('Cerrado en el celular');
    await expect(page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="4"]')).toHaveClass(/on/);
    expect(await page.evaluate(() => localStorage.getItem('cm_fo_draft'))).not.toContain('Borrador viejo');   // al navegar se reescribe, ya con lo guardado
    await page.evaluate(() => { const o = document.querySelector('#ov-foco-cierre'); if (o) o.classList.remove('show'); });
    // borrador POSTERIOR al cierre (reeditando acá) → se conserva
    await preparar(page, ahora + 60000, ahora);
    await abrir(page); await irA(page, 4);
    await expect(page.locator('#fo-nota')).toHaveValue('Borrador viejo');
    expect(consoleErrors).toEqual([]);
  });

  test('una hora mal escrita no deja cerrar y lleva al paso de DEBO', async ({ cmPage: page }) => {
    await a(page); await sembrar(page);
    await abrir(page); await irA(page, 3);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('Algo');
    await page.locator('#ov-foco-cierre .cd-hr').nth(0).fill('99:99');
    await irA(page, 4);
    await page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="3"]').click();
    await page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="3"]').click();
    await page.locator('#ov-foco-cierre .cd-go.p').click();
    await expect(titulo(page)).toHaveText('Mañana');
    expect(await page.evaluate((d) => S.foco.dias[d], HOY)).toBeUndefined();
  });

  test('390 de ancho: sin scroll horizontal en los 4 pasos (y capturas); 1280 el paso 1', async ({ cmPage: page, consoleErrors }, testInfo) => {
    test.setTimeout(60000);
    const dir = process.env.CIERRE_CAPTURAS;
    const foto = async (nombre) => { if (dir) await page.screenshot({ path: dir + '/' + nombre + '.png' }); };
    await page.setViewportSize({ width: 390, height: 844 });
    await a(page); await sembrar(page);
    await page.evaluate(({ MAN }) => {
      S.foco.dias['2026-12-01'] = { atencion: 3, energia: 3, nota: '', noRepetir: ['Videos en el celular después de entrenar'], repetir: ['Cap. 3 con el celular en otra pieza'] };
      S.foco.dias['2026-12-02'] = { atencion: 3, energia: 3, nota: '', repetir: ['Cap. 3 con el celular en otra pieza'] };
      S.aprendizajes = [{ id: 'ap1', fecha: '2026-11-28', registroId: 'reg_principal', respuestaId: 'x', sobre: 'actividad', contexto: 'Videos largos en el celular después de entrenar', etiquetas: [], queHago: 'Dejar el celular cargando en el living al llegar' }];
      S.cursada = [{ id: 'c1', tipo: 'clase', materia: 'Obligaciones', titulo: '', fecha: MAN, hora: '09:00' }];
      S.sgc = { finales: [{ id: 'f1', materia: 'Obligaciones', tipo: 'Final', fecha: '2026-12-10' }] };
    }, { MAN });
    await abrir(page);
    const sinH = async () => { expect(await sinScrollH(page)).toBe(true); expect(await page.locator('#ov-foco-cierre .cd').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true); };
    await sinH(); await foto('390-paso1');
    await seguir(page);
    await page.locator('#ov-foco-cierre .cd-card.g .cd-chip').click();
    await page.locator('#ov-foco-cierre .cd-card.r .cd-chip').first().click();
    await sinH(); await foto('390-paso2');
    await seguir(page);
    await page.locator('#ov-foco-cierre .cd-dt').nth(0).fill('Resumen del cap. 4 de Obligaciones');
    await page.locator('#ov-foco-cierre .cd-hr').nth(0).fill('08:00');
    await page.locator('#cd-dchips .cd-chip').first().click();
    await sinH(); await foto('390-paso3');
    await seguir(page);
    await page.locator('#ov-foco-cierre .cd-n[data-f="atencion"][data-n="3"]').click();
    await page.locator('#ov-foco-cierre .cd-n[data-f="energia"][data-n="4"]').click();
    await sinH(); await foto('390-paso4');
    for (const n of [1, 2, 3, 4]) { await irA(page, n); await sinH(); }
    // los botones de toque miden 44 o más
    expect(await page.locator('#ov-foco-cierre .cd-go').evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    await page.setViewportSize({ width: 1280, height: 900 });
    await irA(page, 1); await sinH(); await foto('1280-paso1');
    expect(consoleErrors).toEqual([]);
  });
});
