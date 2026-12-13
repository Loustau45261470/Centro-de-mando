// Objetivos · «Conexiones» (V2 · Ramas): meta mensual → objetivo trimestral (g.qobjId) → meta del año (o.annualId).
// Se abre en una ventana aparte (#ov-conexiones, CMOverlay, como Crédito en Finanzas) desde el botón «Conexiones» de la card (CX-OV).
// Datos inventados. Reloj fijo: jueves 2 de julio de 2026 (T3 2026: jul, ago, sep).
'use strict';
const { test, expect } = require('./support/fixtures');

const AHORA = new Date(2026, 6, 2, 12, 0);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);
const obj = (id, text, category, extra = {}) => Object.assign({ id, text, category, done: false, link: null }, extra);
const mg = (id, text, extra = {}) => Object.assign({ id, text, done: false }, extra);

const METAS = [meta('a1', 'Leer doce libros', 'vida'), meta('a2', 'Correr una media maratón', 'vida')];
const OBJS = [
  obj(1, 'Terminar el libro de historia', 'Vida', { annualId: 'a1' }),
  obj(2, 'Salir a correr tres veces por semana', 'Vida', { annualId: 'a2' }),
  obj(3, 'Ordenar el escritorio', 'Vida'),
];
const MENS = {
  vida: {
    '2026-07': [mg(1, 'Leer cien páginas', { qobjId: 1 }), mg(2, 'Correr diez kilómetros seguidos', { qobjId: 2, done: true }), mg(3, 'Cambiar las zapatillas')],
    '2026-08': [mg(1, 'Leer el segundo tomo', { qobjId: 1 })],
  },
};

// sembrar: estado + CSS de la vista (el <link> lo agrega el LEAD en index.html; acá se inyecta el archivo)
async function sembrar(page, { metas = METAS, objetivos = OBJS, mensuales = MENS, periodos = null } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.addStyleTag({ path: 'objetivos-conexiones.css' });
  await page.evaluate(({ metas, objetivos, mensuales, periodos }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't3-2026', periods: periodos || [{ id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: objetivos }] };
    S.monthlyGoals = JSON.parse(JSON.stringify(mensuales));
    S.routineLog = {};
    S.transactions = [];
    saveState();
  }, { metas, objetivos, mensuales, periodos });
  await page.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
  await page.evaluate(() => { Object.keys(_qobjActiveMonth).forEach((k) => delete _qobjActiveMonth[k]); renderQuarterlyObjectives(); });
}

const card = (page) => page.locator('#qobj-wrap-vida');                       // la card de Objetivos (su vista no cambia)
const tabs = (page) => card(page).locator('.qobj-month-tab');
const wrap = (page) => page.locator('#ov-conexiones');                         // la ventana de Conexiones
const nd = (page, k) => wrap(page).locator(`.ocx-nd[data-k="${k}"]`);
async function abrirConex(page) {
  await card(page).locator('.ocx-tab').click();
  await expect(wrap(page)).toHaveClass(/show/);
  await expect(wrap(page).locator('.ocx')).toBeVisible();
}
async function cerrarConex(page) {
  await wrap(page).locator('.cm-ov-close').click();
  await expect(wrap(page)).not.toHaveClass(/show/);
}
const mensual = (page, mk, i) => page.evaluate(([mk, i]) => JSON.parse(JSON.stringify(S.monthlyGoals.vida[mk][i])), [mk, i]);

test.describe('objetivos · modal de la meta mensual: ¿Aporta a un objetivo del trimestre?', () => {
  test('se elige el trimestral de una lista y queda en g.qobjId', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => openAddMonthlyGoal('vida', '2026-09'));
    await cmPage.fill('#mgoal-input-text', 'Ordenar la biblioteca');
    const chips = cmPage.locator('#mgoal-q .ma-chip');
    await expect(chips).toHaveCount(4);                               // los 3 trimestrales de Vida + «Ninguno»
    await expect(cmPage.locator('#mgoal-q .ma-chip.sel')).toHaveText(/Ninguno/);
    await cmPage.locator('#mgoal-q .ma-chip[data-id="3"]').click();
    await expect(cmPage.locator('#mgoal-q .ma-chip.sel')).toHaveText(/Ordenar el escritorio/);
    await expect(cmPage.locator('#mgoal-q-help')).toContainText('Ordenar el escritorio');
    await cmPage.click('#mgoal-save-btn');
    const g = await mensual(cmPage, '2026-09', 0);
    expect(g).toMatchObject({ text: 'Ordenar la biblioteca', qobjId: 3 });
    expect(consoleErrors).toEqual([]);
  });

  test('editar: viene marcado el trimestral actual y «Ninguno» lo suelta', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => openEditMonthlyGoal('vida', '2026-07', 0));
    await expect(cmPage.locator('#mgoal-q .ma-chip.sel')).toHaveText(/Terminar el libro de historia/);
    await cmPage.locator('#mgoal-q .ma-chip[data-id=""]').click();
    await cmPage.click('#mgoal-save-btn');
    const g = await mensual(cmPage, '2026-07', 0);
    expect(g.text).toBe('Leer cien páginas');
    expect('qobjId' in g).toBe(false);
  });

  test('sin tocar el selector, una meta nueva queda suelta (sin qobjId)', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => openAddMonthlyGoal('vida', '2026-09'));
    await cmPage.fill('#mgoal-input-text', 'Una meta suelta');
    await cmPage.click('#mgoal-save-btn');
    const g = await mensual(cmPage, '2026-09', 0);
    expect('qobjId' in g).toBe(false);
  });

  test('la lista del mes muestra el chip «↑ trimestral» solo en la que aporta (y escapa el texto)', async ({ cmPage }) => {
    await sembrar(cmPage, { objetivos: [obj(1, '<b>Leer</b> "mucho"', 'Vida')], mensuales: { vida: { '2026-07': [mg(1, 'Uno', { qobjId: 1 }), mg(2, 'Dos'), mg(3, 'Tres', { qobjId: 77 })] } } });
    await tabs(cmPage).nth(2).click();                                // jul
    const chips = card(cmPage).locator('.monthly-goal-item .ma-tag');
    await expect(chips).toHaveCount(1);
    await expect(chips).toContainText('↑ <b>Leer</b> "mucho"');
    await expect(card(cmPage).locator('.monthly-goal-item .ma-tag b')).toHaveCount(0);
  });
});

test.describe('objetivos · vista Conexiones', () => {
  test('la pestaña va al final, el resto de pestañas no se mueve', async ({ cmPage }) => {
    await sembrar(cmPage);
    await expect(tabs(cmPage)).toHaveCount(6);
    await expect(tabs(cmPage).nth(0)).toHaveText('Año');
    await expect(tabs(cmPage).nth(1)).toHaveText('Trim');
    await expect(tabs(cmPage).nth(5)).toHaveText(/Conexiones/);
    await expect(tabs(cmPage).nth(1)).toHaveClass(/active/);
    await abrirConex(cmPage);
    // la card no cambia de vista: sigue «Trim» activa, «Conexiones» no se marca y no hay árbol adentro
    await expect(tabs(cmPage).nth(1)).toHaveClass(/active/);
    await expect(tabs(cmPage).nth(5)).not.toHaveClass(/active/);
    await expect(card(cmPage).locator('.ocx')).toHaveCount(0);
    await expect(card(cmPage).locator('.qobj-progress-row')).toBeVisible();
  });

  test('árbol: metas del año con sus trimestrales y mensuales, lo suelto aparte, y un trazo por vínculo', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await expect(wrap(cmPage).locator('.ocx-nd-a')).toHaveCount(2);
    await expect(wrap(cmPage).locator('.ocx-nd-t')).toHaveCount(3);
    await expect(wrap(cmPage).locator('.ocx-nd-m')).toHaveCount(4);
    // jerarquía: la mensual cuelga de su trimestral, el trimestral de su meta del año
    await expect(wrap(cmPage).locator('.ocx-col').first().locator('.ocx-nd-a')).toContainText('Leer doce libros');
    await expect(wrap(cmPage).locator('.ocx-col').first().locator('.ocx-t').first()).toContainText('Terminar el libro de historia');
    await expect(wrap(cmPage).locator('.ocx-col').first().locator('.ocx-kids2 .ocx-nd-m')).toHaveCount(2);
    // suelto: el trimestral sin meta del año y la mensual sin trimestral, con su botón Unir
    const sueltos = wrap(cmPage).locator('.ocx-loosebox .ocx-nd');
    await expect(sueltos).toHaveCount(2);
    await expect(sueltos.locator('.ocx-unir')).toHaveCount(2);
    // 2 trimestrales con meta + 3 mensuales con trimestral
    await expect(wrap(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
    // números: 2 de 3 trimestrales unidos, 3 de 4 mensuales, 2 sueltos
    const nums = wrap(cmPage).locator('.ocx-st-n');
    await expect(nums.nth(0)).toHaveText(/2\s*de 3/);
    await expect(nums.nth(1)).toHaveText(/3\s*de 4/);
    await expect(nums.nth(2)).toHaveText(/2\s*sueltos/);
    expect(consoleErrors).toEqual([]);
  });

  test('tocar una meta resalta su cadena y Limpiar la apaga', async ({ cmPage }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await nd(cmPage, 'M:2026-07:0').click();
    await expect(wrap(cmPage).locator('.ocx-nd.is-lit')).toHaveCount(3);            // la mensual, su trimestral y su meta del año
    await expect(wrap(cmPage).locator('.ocx-chain')).toContainText('Leer cien páginas');
    await expect(wrap(cmPage).locator('.ocx-chain')).toContainText('Leer doce libros');
    await wrap(cmPage).locator('[data-cx-clear]').click();
    await expect(wrap(cmPage).locator('.ocx-nd.is-lit')).toHaveCount(0);
  });

  test('Unir una mensual suelta a un trimestral (se elige de la lista) y Deshacer', async ({ cmPage }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await nd(cmPage, 'M:2026-07:2').locator('.ocx-unir').click();
    const opts = wrap(cmPage).locator('.ocx-pop .ocx-opt');
    await expect(opts).toHaveCount(3);                                                // los trimestrales de Vida
    await expect(wrap(cmPage).locator('.ocx-nd.is-cand')).toHaveCount(3);
    await opts.filter({ hasText: 'Ordenar el escritorio' }).click();
    expect((await mensual(cmPage, '2026-07', 2)).qobjId).toBe(3);
    await expect(wrap(cmPage).locator('.ocx-toast')).toContainText('Cambiar las zapatillas');
    await expect(nd(cmPage, 'M:2026-07:2')).not.toHaveClass(/loose/);                // ya no está suelta (cuelga del trimestral, que sigue suelto)
    await expect(wrap(cmPage).locator('.ocx-nd.loose')).toHaveCount(1);
    await expect(wrap(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(6);
    await wrap(cmPage).locator('[data-cx-undo]').click();
    expect('qobjId' in (await mensual(cmPage, '2026-07', 2))).toBe(false);
    await expect(wrap(cmPage).locator('.ocx-nd.loose')).toHaveCount(2);
    await expect(wrap(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
  });

  test('Unir un trimestral suelto a una meta del año y Deshacer', async ({ cmPage }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await nd(cmPage, 'T:3').locator('.ocx-unir').click();
    const opts = wrap(cmPage).locator('.ocx-pop .ocx-opt');
    await expect(opts).toHaveCount(2);
    await opts.filter({ hasText: 'Correr una media maratón' }).click();
    expect(await cmPage.evaluate(() => S.quarterlyObjectives.periods[0].objectives.find((o) => o.id === 3).annualId)).toBe('a2');
    await expect(nd(cmPage, 'T:3')).not.toHaveClass(/loose/);
    await expect(wrap(cmPage).locator('.ocx-nd.loose')).toHaveCount(1);
    await wrap(cmPage).locator('[data-cx-undo]').click();
    expect(await cmPage.evaluate(() => 'annualId' in S.quarterlyObjectives.periods[0].objectives.find((o) => o.id === 3))).toBe(false);
  });

  test('Escape cierra el selector sin cambiar nada', async ({ cmPage }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await nd(cmPage, 'M:2026-07:2').locator('.ocx-unir').click();
    await expect(wrap(cmPage).locator('.ocx-pop')).toBeVisible();
    await cmPage.keyboard.press('Escape');
    await expect(wrap(cmPage).locator('.ocx-pop')).toHaveCount(0);
    await expect(wrap(cmPage)).toHaveClass(/show/);                                  // el primer Esc solo cierra el selector, la ventana sigue
    expect('qobjId' in (await mensual(cmPage, '2026-07', 2))).toBe(false);
    await cmPage.keyboard.press('Escape');                                           // el segundo cierra la ventana
    await expect(wrap(cmPage)).not.toHaveClass(/show/);
  });

  test('tildar una mensual desde Conexiones la marca hecha y se guarda', async ({ cmPage }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await nd(cmPage, 'M:2026-07:0').locator('.ocx-cb').check();
    expect((await mensual(cmPage, '2026-07', 0)).done).toBe(true);
    await expect(nd(cmPage, 'M:2026-07:0')).toHaveClass(/done/);
  });
});

test.describe('objetivos · borrar un trimestral limpia qobjId solo de su trimestre y sección', () => {
  test('mensuales de otro trimestre, de otra sección o de otro trimestral no se tocan', async ({ cmPage }) => {
    const periodos = [
      { id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: [obj(1, 'Uno de T3', 'Vida'), obj(2, 'Dos de T3', 'Vida'), obj(3, 'Tres de T3', 'Economía')] },
      { id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [obj(1, 'Uno de T4', 'Vida')] },
    ];
    const mensuales = {
      vida: { '2026-07': [mg(1, 'v-jul-a', { qobjId: 1 }), mg(2, 'v-jul-b', { qobjId: 2 })], '2026-09': [mg(1, 'v-sep', { qobjId: 1 })], '2026-10': [mg(1, 'v-oct', { qobjId: 1 })] },
      finanzas: { '2026-07': [mg(1, 'f-jul', { qobjId: 1 })] },
    };
    await sembrar(cmPage, { periodos, mensuales });
    await cmPage.evaluate(() => deleteQObj('t3-2026', 1));
    const r = await cmPage.evaluate(() => ({
      a: S.monthlyGoals.vida['2026-07'][0], b: S.monthlyGoals.vida['2026-07'][1], c: S.monthlyGoals.vida['2026-09'][0],
      oct: S.monthlyGoals.vida['2026-10'][0], fin: S.monthlyGoals.finanzas['2026-07'][0],
      quedan: S.quarterlyObjectives.periods[0].objectives.map((o) => o.id),
    }));
    expect('qobjId' in r.a).toBe(false);          // jul de Vida, apuntaba al borrado
    expect('qobjId' in r.c).toBe(false);          // sep de Vida (mismo trimestre), apuntaba al borrado
    expect(r.b.qobjId).toBe(2);                   // otro trimestral: sigue
    expect(r.oct.qobjId).toBe(1);                 // T4: su «1» es otro objetivo
    expect(r.fin.qobjId).toBe(1);                 // otra sección: no se toca
    expect(r.quedan).toEqual([2, 3]);
  });

  test('el id reutilizado por un trimestral nuevo no hereda las mensuales del borrado', async ({ cmPage }) => {
    await sembrar(cmPage);
    await cmPage.evaluate(() => deleteQObj('t3-2026', 3));            // el de mayor id: el próximo nuevo vuelve a ser 3
    await cmPage.evaluate(() => { S.monthlyGoals.vida['2026-07'][2].qobjId = 3; });
    await cmPage.evaluate(() => deleteQObj('t3-2026', 2));
    await cmPage.evaluate(() => { S.quarterlyObjectives.periods[0].objectives.push({ id: 2, text: 'Nuevo con id viejo', done: false, category: 'Vida', link: null }); renderQuarterlyObjectives(); });
    expect('qobjId' in (await mensual(cmPage, '2026-07', 1))).toBe(false);   // «Correr diez km» apuntaba al 2 borrado: no se une al nuevo
  });
});

test.describe('objetivos · datos raros', () => {
  test('qobjId huérfano (trimestral inexistente) se dibuja como suelta y no rompe', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { mensuales: { vida: { '2026-07': [mg(1, 'Apunta a la nada', { qobjId: 99 }), mg(2, 'Apunta a otro trimestre', { qobjId: 1 })] } },
      periodos: [
        { id: 't3-2026', label: 'T3 2026', flat: false, note: null, objectives: [obj(5, 'Solo este', 'Vida')] },
        { id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [obj(1, 'Uno de T4', 'Vida')] },
      ] });
    await abrirConex(cmPage);
    await expect(nd(cmPage, 'M:2026-07:0')).toHaveClass(/loose/);
    await expect(nd(cmPage, 'M:2026-07:1')).toHaveClass(/loose/);
    await expect(wrap(cmPage).locator('.ocx-loosebox .ocx-nd-m')).toHaveCount(2);
    await expect(wrap(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(0);
    await cerrarConex(cmPage);
    await tabs(cmPage).nth(2).click();                                // la lista de julio tampoco muestra chip
    await expect(card(cmPage).locator('.monthly-goal-item .ma-tag')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('estado viejo (mensuales sin qobjId, sin metas del año) carga y se ve', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, { metas: [], objetivos: [obj(1, 'Un trimestral', 'Vida')], mensuales: { vida: { '2026-07': [mg(1, 'Vieja uno'), mg(2, 'Vieja dos')] } } });
    await abrirConex(cmPage);
    await expect(wrap(cmPage).locator('.ocx-nd-a')).toHaveCount(0);
    await expect(wrap(cmPage).locator('.ocx-nd-m')).toHaveCount(2);
    await expect(wrap(cmPage).locator('.ocx-st-n').nth(1)).toHaveText(/0\s*de 2/);
    expect(consoleErrors).toEqual([]);
  });

  test('sin nada para conectar: estado vacío', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [], objetivos: [], mensuales: {} });
    await abrirConex(cmPage);
    await expect(wrap(cmPage).locator('.ocx-vacio')).toBeVisible();
  });
});

test.describe('objetivos · Conexiones en el celular y con movimiento reducido', () => {
  test('a 390 no hay desborde horizontal (ni de la vista ni de la página)', async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: 390, height: 844 });
    await sembrar(cmPage);
    await abrirConex(cmPage);
    await expect(wrap(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
    const m = await cmPage.evaluate(() => {
      const root = document.querySelector('#ov-conexiones .ocx'), r = root.getBoundingClientRect(), body = document.querySelector('#ov-conexiones .cm-ov-body');
      const fuera = [...root.querySelectorAll('.ocx-nd, .ocx-st, .ocx-hint, .ocx-loosebox')].filter((e) => { const b = e.getBoundingClientRect(); return b.right > r.right + 1 || b.left < r.left - 1; }).length;
      return { rootScroll: root.scrollWidth, rootClient: root.clientWidth, bodyScroll: body.scrollWidth, bodyClient: body.clientWidth, doc: document.documentElement.scrollWidth, win: window.innerWidth, fuera };
    });
    expect(m.rootScroll).toBeLessThanOrEqual(m.rootClient + 1);
    expect(m.bodyScroll).toBeLessThanOrEqual(m.bodyClient + 1);
    expect(m.doc).toBeLessThanOrEqual(m.win);
    expect(m.fuera).toBe(0);
    // en el celular las metas van una debajo de otra
    const xs = await wrap(cmPage).locator('.ocx-nd-a').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(new Set(xs).size).toBe(1);
  });

  test('con movimiento normal hay animación; con prefers-reduced-motion no hay ninguna', async ({ cmPage }) => {
    await sembrar(cmPage);
    await abrirConex(cmPage);
    const anim = () => cmPage.evaluate(() => {
      const g = (sel) => { const e = document.querySelector('#ov-conexiones ' + sel); return e ? getComputedStyle(e).animationName : 'falta'; };
      return { anillo: g('.ocx-rw .spin'), punto: g('.ocx-dot'), puerto: g('.ocx-port'), entra: !!document.querySelector('#ov-conexiones .ocx.ocx-entra'), traza: !!document.querySelector('#ov-conexiones .ocx-svg.entra') };
    });
    const normal = await anim();
    expect(normal.anillo).not.toBe('none');
    expect(normal.puerto).not.toBe('none');
    expect(normal.entra).toBe(true);
    await cmPage.emulateMedia({ reducedMotion: 'reduce' });
    await cerrarConex(cmPage);
    await abrirConex(cmPage);
    await expect(wrap(cmPage).locator('.ocx-svg .ocx-lk')).toHaveCount(5);
    const quieto = await anim();
    expect(quieto).toEqual({ anillo: 'none', punto: 'none', puerto: 'none', entra: false, traza: false });
    await cmPage.waitForTimeout(400);
    expect(await wrap(cmPage).locator('.ocx-pt').count()).toBe(0);    // sin partículas que suben por los trazos
  });
});

// Capturas (T4 2026, como la maqueta): solo corren con OBJ_CAPTURAS=<carpeta>. Mitad de animación incluida.
test.describe('objetivos · capturas de Conexiones', () => {
  test.skip(!process.env.OBJ_CAPTURAS, 'solo con OBJ_CAPTURAS');
  test('1280 y 390: a mitad de animación, quieta, resaltada y con el selector «Unir»', async ({ cmPage }) => {
    test.setTimeout(120000);
    const metas = [
      meta('a1', 'Correr una media maratón', 'vida', { link: { type: 'gym', metric: 'sesiones', target: 100 } }),
      meta('a2', 'Leer 24 libros', 'vida'),
    ];
    const objetivos = [
      obj(1, 'Llegar a 60 km por mes', 'Vida', { annualId: 'a1', link: { type: 'gym', metric: 'sesiones', target: 20 } }),
      obj(2, 'Correr un fondo de 18 km', 'Vida', { annualId: 'a1', done: true }),
      obj(3, 'Leer 6 libros en el trimestre', 'Vida', { annualId: 'a2' }),
      obj(4, 'Ordenar el placard y donar ropa', 'Vida'),
    ];
    const mensuales = { vida: {
      '2026-10': [mg(1, 'Salir a correr 3 veces por semana', { qobjId: 1, done: true }), mg(2, 'Terminar «Rayuela»', { qobjId: 3, done: true })],
      '2026-11': [mg(1, 'Hacer un fondo de 14 km', { qobjId: 2, done: true }), mg(2, 'Cocinar en casa 4 noches por semana', { done: true })],
      '2026-12': [mg(1, 'Leer 2 libros en diciembre', { qobjId: 3 }), mg(2, 'Cambiar las zapatillas de correr')],
    } };
    const periodos = [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: objetivos }];
    const dir = process.env.OBJ_CAPTURAS;
    for (const [w, h] of [[1280, 1500], [390, 2600]]) {
      await cmPage.setViewportSize({ width: w, height: h });
      await sembrar(cmPage, { metas, objetivos, mensuales, periodos });
      await cmPage.evaluate(() => { S.quarterlyObjectives.activePeriod = 't4-2026'; _qobjActiveMonth.vida = 'trim'; renderQuarterlyObjectives(); });
      await cmPage.waitForTimeout(300);
      await card(cmPage).screenshot({ path: `${dir}/ov-card-${w}.png` });                      // la card antes de abrir: su vista no cambia
      await cmPage.evaluate(() => _cxAbrirOv('vida'));
      await cmPage.waitForTimeout(450);
      await cmPage.screenshot({ path: `${dir}/ov-${w}-mitad.png` });
      await cmPage.waitForTimeout(3200);
      await cmPage.screenshot({ path: `${dir}/ov-${w}.png` });
      await nd(cmPage, 'M:2026-10:0').click();
      await cmPage.waitForTimeout(900);
      await cmPage.screenshot({ path: `${dir}/ov-${w}-resaltado.png` });
      await nd(cmPage, 'M:2026-10:0').click();
      await nd(cmPage, 'M:2026-12:1').locator('.ocx-unir').click();
      await cmPage.waitForTimeout(800);
      await cmPage.screenshot({ path: `${dir}/ov-${w}-unir.png` });
      await wrap(cmPage).locator('.ocx-pop .ocx-opt').first().click();
      await cmPage.waitForTimeout(1500);
      await cmPage.screenshot({ path: `${dir}/ov-${w}-unido-animando.png` });
      await cmPage.keyboard.press('Escape');
      await cmPage.waitForTimeout(500);
      await card(cmPage).screenshot({ path: `${dir}/ov-card-${w}-despues.png` });
    }
    await cmPage.setViewportSize({ width: 1280, height: 1100 });
    await cmPage.evaluate(() => { if (document.querySelector('#ov-conexiones.show')) CMOverlay.close('ov-conexiones'); });
    await cmPage.evaluate(() => openEditMonthlyGoal('vida', '2026-12', 0));
    await cmPage.waitForTimeout(400);
    await cmPage.screenshot({ path: `${dir}/app-modal-mensual-1280.png` });
  });
});
