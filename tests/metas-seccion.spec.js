// Cada meta del año se ve solo en su sección, salvo las «General (todas las secciones)».
// Brújula de Vida = Vida + generales; card de Objetivos de cada sección = la suya + generales; «¿Aporta a?» igual.
// Consejero, Mapa del año y Cierre siguen mostrando TODAS (son resúmenes del año). El tope de 5 cuenta todas.
// Datos inventados. Reloj fijo: martes 8 de diciembre de 2026.
'use strict';
const path = require('path');
const { test, expect } = require('./support/fixtures');

const SHOTS = path.join(__dirname, '..', '.foreman', 'scratch', 'metas-seccion');
const AHORA = new Date(2026, 11, 8, 12, 0);
const meta = (id, text, area, extra = {}) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones: [] }, extra);
const METAS = () => [
  meta('v1', 'Leer 12 libros', 'vida'),
  meta('f1', 'Patrimonio de 10 M', 'finanzas'),
  meta('s1', 'Dormir mejor', 'salud'),
  meta('g1', 'Cuidar la salud en general', 'general'),
];

async function sembrar(page, { metas = METAS(), tab = 'vida', objetivos = {} } = {}) {
  await page.clock.setFixedTime(AHORA);
  await page.evaluate(({ metas, objetivos }) => {
    S.annualGoals = { '2026': metas };
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: objetivos.lista || [] }] };
    S.routineLog = {}; S.transactions = []; S.sleepLog = {}; S.lawProgress = { years: [] };
    saveState();
  }, { metas, objetivos });
  await page.evaluate((t) => switchTab(t, document.querySelector(`.nav-btn[data-tab="${t}"]`)), tab);
  await page.evaluate(() => renderQuarterlyObjectives());
  await anio(page, tab);
}
// Las metas del año viven en la vista «Año» de la card de Objetivos.
const anio = (page, tab) => page.locator(`#qobj-wrap-${tab} .qobj-month-tab`, { hasText: 'Año' }).click();
const textos = (loc) => loc.allInnerTexts();
const brujula = (page) => page.locator('#brujula-anual .brj-mtt b');
const bloques = (page, tab) => page.locator(`#qobj-wrap-${tab} .ma-annual .ma-mtt b`);

test.describe('metas del año por sección', () => {
  test('la Brújula de Vida muestra las de Vida y las generales; no la de Finanzas ni la de Salud', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage);
    await expect(brujula(cmPage)).toHaveText(['Leer 12 libros', 'Cuidar la salud en general']);
    await expect(cmPage.locator('#brujula-anual .brj-ttl')).toHaveText(/◎ Brújula 2026\s*2 metas/);
    await expect(cmPage.locator('#brujula-anual')).not.toContainText('Patrimonio');
    // el % del año no depende del subconjunto
    await expect(cmPage.locator('#brujula-anual .brj-yrhead b')).toHaveText('94%');
    expect(consoleErrors).toEqual([]);
  });

  test('Brújula de Vida sin metas de Vida ni generales: estado vacío aunque haya de otras áreas', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [meta('f1', 'Patrimonio de 10 M', 'finanzas')] });
    await expect(cmPage.locator('#brujula-anual')).toContainText('Todavía no cargaste metas para 2026');
    await expect(cmPage.locator('#brujula-anual .brj-mt')).toHaveCount(0);
  });

  test('card de Objetivos: Vida no muestra la de Finanzas; Finanzas muestra la suya + la general (con etiqueta)', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'vida' });
    await expect(bloques(cmPage, 'vida')).toHaveText(['Leer 12 libros', 'Cuidar la salud en general']);
    await expect(cmPage.locator('#qobj-wrap-vida .ma-gen')).toHaveCount(1);
    await expect(cmPage.locator('#qobj-wrap-vida .ma-gen')).toHaveText('General');
    await cmPage.evaluate(() => switchTab('finanzas', document.querySelector('.nav-btn[data-tab="finanzas"]')));
    await cmPage.evaluate(() => renderQuarterlyObjectives());
    await anio(cmPage, 'finanzas');
    await expect(bloques(cmPage, 'finanzas')).toHaveText(['Patrimonio de 10 M', 'Cuidar la salud en general']);
    await expect(cmPage.locator('#qobj-wrap-finanzas .ma-gen')).toHaveCount(1);
    await expect(cmPage.locator('#qobj-wrap-finanzas')).not.toContainText('Leer 12 libros');
    await cmPage.evaluate(() => switchTab('conocimiento', document.querySelector('.nav-btn[data-tab="conocimiento"]')));
    await cmPage.evaluate(() => renderQuarterlyObjectives());
    await anio(cmPage, 'conocimiento');
    await expect(bloques(cmPage, 'conocimiento')).toHaveText(['Cuidar la salud en general']);   // la general sale en todas
  });

  test('Consejero, Mapa del año y Cierre siguen con TODAS las metas', async ({ cmPage }) => {
    await sembrar(cmPage);
    const todas = ['Leer 12 libros', 'Patrimonio de 10 M', 'Dormir mejor', 'Cuidar la salud en general'];
    await cmPage.evaluate(() => Principios.abrir('consejero'));
    await expect(cmPage.locator('#cn-brujula .brj-ring b')).toHaveText(todas);
    const r = await cmPage.evaluate(() => ({
      mapa: annualMapData('2026').metas.map((m) => m.text),
      cierre: _cieBalance('2026').map((x) => x.g.text),
      todas: annualCompassData().metas.map((m) => m.text),
      vida: annualCompassData('vida').metas.map((m) => m.text),
      finanzas: annualCompassData('finanzas').metas.map((m) => m.text),
    }));
    expect(r.mapa).toEqual(todas);
    expect(r.cierre).toEqual(todas);
    expect(r.todas).toEqual(todas);
    expect(r.vida).toEqual(['Leer 12 libros', 'Cuidar la salud en general']);
    expect(r.finanzas).toEqual(['Patrimonio de 10 M', 'Cuidar la salud en general']);
  });

  test('«¿Aporta a una meta del año?» ofrece las de esa sección + generales; conserva la ya elegida de otra', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'finanzas' });
    const chips = (tab, cur) => cmPage.evaluate(({ tab, cur }) => {
      const d = document.createElement('div'); d.innerHTML = qobjAportaHTML('qobj-add', tab, 't4-2026', cur);
      return [...d.querySelectorAll('.ma-chip:not(.dash) b')].map((b) => b.textContent);
    }, { tab, cur });
    expect(await chips('finanzas', null)).toEqual(['Patrimonio de 10 M', 'Cuidar la salud en general']);
    expect(await chips('vida', null)).toEqual(['Leer 12 libros', 'Cuidar la salud en general']);
    expect(await chips('conocimiento', null)).toEqual(['Cuidar la salud en general']);
    expect(await chips('conocimiento', 'f1')).toEqual(['Patrimonio de 10 M', 'Cuidar la salud en general']);   // ya colgada: no se pierde al editar
    const small = await cmPage.evaluate(() => { const d = document.createElement('div'); d.innerHTML = qobjAportaHTML('qobj-add', 'vida', 't4-2026', null); return [...d.querySelectorAll('.ma-chip small')].map((s) => s.textContent); });
    expect(small[1]).toBe('General');
  });

  test('el alta ofrece «General (todas las secciones)»; la meta guardada queda general, se ve en las demás y cuenta para el tope de 5', async ({ cmPage }) => {
    await sembrar(cmPage, { metas: [meta('f1', 'Patrimonio de 10 M', 'finanzas')], tab: 'conocimiento' });
    await cmPage.click('#qobj-wrap-conocimiento .ma-add');
    await expect(cmPage.locator('#modal-annual-goal')).toHaveClass(/open/);
    const ops = await cmPage.locator('#agoal-area option').evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
    expect(ops.map((o) => o[0])).toEqual(['vida', 'finanzas', 'conocimiento', 'salud', 'ia', 'general']);
    expect(ops.find((o) => o[0] === 'general')[1]).toBe('General (todas las secciones)');
    await cmPage.selectOption('#agoal-area', 'general');
    await cmPage.fill('#agoal-text', 'Ahorrar tiempo');
    await cmPage.screenshot({ path: path.join(SHOTS, 'modal-general-' + cmPage.viewportSize().width + '.png') });
    // «Se mide con»: sigue habiendo tipos de medición con una meta general
    await cmPage.selectOption('#agoal-link-kind', 'habit');
    await expect(cmPage.locator('#agoal-link-habit')).toBeVisible();
    await cmPage.selectOption('#agoal-link-kind', '');
    await cmPage.click('#modal-annual-goal .btn-primary');
    await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
    expect(await cmPage.evaluate(() => S.annualGoals['2026'].map((g) => g.area))).toEqual(['finanzas', 'general']);
    await expect(bloques(cmPage, 'conocimiento')).toHaveText(['Ahorrar tiempo']);   // ni la de Finanzas, sí la general
    await cmPage.evaluate(() => switchTab('vida', document.querySelector('.nav-btn[data-tab="vida"]')));
    await expect(brujula(cmPage)).toHaveText(['Ahorrar tiempo']);
    // editarla: el área queda en General
    await cmPage.evaluate(() => openEditAnnualGoal(S.annualGoals['2026'][1].id));
    await expect(cmPage.locator('#agoal-area')).toHaveValue('general');
    await cmPage.evaluate(() => closeModal('modal-annual-goal'));
    // tope: 5 entre todas las áreas (las generales cuentan)
    await cmPage.evaluate(() => { S.annualGoals['2026'].push(meta5('x1'), meta5('x2'), meta5('x3')); function meta5(id) { return { id, text: id, area: 'salud', why: '', link: null, done: false, milestones: [] }; } renderQuarterlyObjectives(); });
    await anio(cmPage, 'vida');
    await expect(cmPage.locator('#qobj-wrap-vida .ma-add')).toBeDisabled();
    await cmPage.evaluate(() => openAddAnnualGoal('general'));
    await expect(cmPage.locator('#modal-annual-goal')).not.toHaveClass(/open/);
  });

  test('capturas: Brújula de Vida y card de Finanzas con la etiqueta General', async ({ cmPage }) => {
    await sembrar(cmPage, { tab: 'vida' });
    const w = cmPage.viewportSize().width;
    await cmPage.locator('#brujula-anual').screenshot({ path: path.join(SHOTS, 'brujula-vida-' + w + '.png') });
    await cmPage.evaluate(() => switchTab('finanzas', document.querySelector('.nav-btn[data-tab="finanzas"]')));
    await cmPage.evaluate(() => renderQuarterlyObjectives());
    await anio(cmPage, 'finanzas');
    await cmPage.locator('#qobj-wrap-finanzas').screenshot({ path: path.join(SHOTS, 'objetivos-finanzas-' + w + '.png') });
    expect(await cmPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
