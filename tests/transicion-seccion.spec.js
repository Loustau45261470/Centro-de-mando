// Cambio de sección: el fundido de color de fondo (--a1-c) vive en body::before (no en body, donde invalidaba el estilo de
// todo el árbol en cada cuadro), y el aviso de Deshacer queda por encima de los overlays (Planificación, z 950).
'use strict';
const { test, expect } = require('./support/fixtures');

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
};
const rgbDe = (page, cssVar) => page.evaluate((v) => { const d = document.createElement('div'); d.style.color = `var(${v})`; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }, cssVar);
const a1 = (page) => page.evaluate(() => getComputedStyle(document.body, '::before').getPropertyValue('--a1-c').trim());

test('(a) body ya no transiciona --a1-c', async ({ cmPage }) => {
  const tp = await cmPage.evaluate(() => getComputedStyle(document.body).transitionProperty);
  expect(tp).not.toContain('--a1-c');
});

test('(b) el pseudo del fondo sí transiciona --a1-c', async ({ cmPage }) => {
  const tp = await cmPage.evaluate(() => getComputedStyle(document.body, '::before').transitionProperty);
  expect(tp).toContain('--a1-c');
});

test('(c) al cambiar de sección el fondo interpola y termina en el color de la sección', async ({ cmPage }) => {
  await irA(cmPage, 'vida');
  await expect.poll(() => a1(cmPage), { timeout: 3000 }).toBe(await rgbDe(cmPage, '--c-vida'));
  const vida = await rgbDe(cmPage, '--c-vida'), fin = await rgbDe(cmPage, '--c-finanzas');
  // El cambio de sección renderiza en una tarea larga y los cuadros se atrasan: muestrear con un reloj de pared a veces cae después de los 0,9 s de la
  // transición (arranque en frío: el color ya salta al final). Se toma la transición en curso (CSSTransition de --a1-c sobre body::before) y se la
  // pausa a la mitad de su duración: el valor intermedio es el de la interpolación, sin depender de cuándo se pintan los cuadros.
  const r = await cmPage.evaluate((vida) => {
    document.querySelector('.nav-btn[data-tab="finanzas"]').click();
    getComputedStyle(document.body, '::before').getPropertyValue('--a1-c');   // fuerza el recálculo: la transición arranca acá, no tras el script de switchTab
    const tr = document.getAnimations().find((a) => a.transitionProperty === '--a1-c' && a.effect && a.effect.pseudoElement === '::before');
    if (!tr) return { sinTransicion: true, v: getComputedStyle(document.body, '::before').getPropertyValue('--a1-c').trim() };
    const dur = tr.effect.getTiming().duration;
    tr.pause(); tr.currentTime = dur / 2;
    const v = getComputedStyle(document.body, '::before').getPropertyValue('--a1-c').trim();
    tr.play();   // la deja correr hasta el final
    return { dur, v };
  }, vida);
  expect(r.sinTransicion, 'el cambio de sección arranca una transición de --a1-c').toBeFalsy();
  expect(r.dur, 'dura casi un segundo (styles.css:134, .9s)').toBeGreaterThan(500);
  const medio = r.v;
  expect(medio).not.toBe(vida);
  expect(medio).not.toBe(fin);
  await expect.poll(() => a1(cmPage), { timeout: 3000 }).toBe(fin);
});

test('(d) con Planificación abierta el botón Deshacer del aviso es tocable', async ({ cmPage }) => {
  await irA(cmPage, 'vida');
  await cmPage.click('#dayPlannerCard', { position: { x: 20, y: 12 } });
  await expect(cmPage.locator('#ov-planner')).toHaveClass(/show/);
  await cmPage.evaluate(() => { window.__undone = 0; CMUndo.registrar({ descripcion: 'Prueba', deshacer: () => { window.__undone++; } }); });
  await expect(cmPage.locator('#cmundo-toast')).toHaveClass(/show/);
  const ok = await cmPage.evaluate(() => {
    const b = document.querySelector('#cmundo-toast button'), r = b.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b;
  });
  expect(ok).toBe(true);
  await cmPage.click('#cmundo-toast button');
  expect(await cmPage.evaluate(() => window.__undone)).toBe(1);
});
