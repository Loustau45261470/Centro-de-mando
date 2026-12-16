// Objetivos trimestrales · «Panel de misión» (variante A, 15/12). Mismo componente en las 5 secciones.
// Reloj fijo: 26/11/2026 = día 57 de 92 del T4 (ritmo 61,96 %). Datos sembrados en memoria (nunca datos reales).
'use strict';
const { test, expect } = require('./support/fixtures');
const path = require('path');

test.describe.configure({ timeout: 90000 });
const CSS = path.join(__dirname, '..', 'objetivos-panel.css');
const arrancado = page => expect.poll(() => page.evaluate(() => !!(S._libSeeded && S._libMigrated))).toBe(true);
const O = (id, text, category, link, done = false) => ({ id, text, done, category, link });

async function sembrar(page, tab, cat, objs, ancho = 1280) {
  await page.setViewportSize({ width: ancho, height: 900 });
  await page.clock.setFixedTime(new Date(2026, 10, 26, 11, 0, 0));
  await page.click('.nav-btn[data-tab="salud"]'); await arrancado(page);
  await page.addStyleTag({ path: CSS });   // el <link> lo agrega index.html; acá se inyecta para medir estilo
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator('#tab-' + tab)).toHaveClass(/active/);
  await page.evaluate(({ objs }) => {
    const qo = S.quarterlyObjectives;
    let per = qo.periods.find(p => p.id === 't4-2026');
    if (!per) { per = { id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }; qo.periods.push(per); }
    per.objectives = objs; qo.activePeriod = 't4-2026';
    S.routineLog = { r1: Array.from({ length: 31 }, (_, i) => ({ id: 'e' + i, date: '2026-10-15' })) };
    S.monthlyGoals = {};
    Object.keys(_qobjActiveMonth).forEach(k => delete _qobjActiveMonth[k]);
    renderQuarterlyObjectives();
  }, { objs });
}
const wrap = (page, tab) => page.locator('#qobj-wrap-' + tab);
const gym = t => ({ type: 'gym', metric: 'sesiones', target: t });

test.describe('objetivos: panel de misión', () => {
  test('el panel aparece en Vida y en otra sección (cabecera N/M, columna LED por objetivo, pista, módulos HUD)', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Entrenar 60 veces', 'Vida', gym(60)), O(2, 'Ordenar papeles', 'Vida', null, true), O(3, 'Meditar', 'Vida', null)]);
    const w = wrap(cmPage, 'vida');
    await expect(w.locator('.qop-wrap')).toHaveCount(1);
    await expect(w.locator('.qop-n')).toContainText('1/3');
    await expect(w.locator('.qop-col')).toHaveCount(3);
    await expect(w.locator('.qop-qh')).toContainText('Faltan 35 días del trimestre');
    await expect(w.locator('.qop-hito')).toHaveCount(2);
    await expect(w.locator('.qop-hoy')).toHaveCount(1);
    await expect(w.locator('.qop-it')).toHaveCount(3);
    await expect(w.locator('.qop-it .qop-oc')).toHaveCount(6);
    await expect(w.locator('.qop-it .qop-ring svg')).toHaveCount(3);
    // las cuatro (Vida, Economía, Salud, Conocimiento, IA) usan el mismo componente: se prueba en otra sección con su categoría
    await sembrar(cmPage, 'conocimiento', 'Conocimiento', [O(11, 'Terminar el curso', 'Conocimiento', null)]);
    await expect(wrap(cmPage, 'conocimiento').locator('.qop-wrap .qop-it')).toHaveCount(1);
    await expect(wrap(cmPage, 'conocimiento').locator('.qop-n')).toContainText('0/1');
  });

  test('objetivo numérico: % del anillo, estado «atrás de la marca» y marca de hoy en su lugar (31 de 60 sesiones, día 57/92)', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Entrenar 60 veces', 'Vida', gym(60))]);
    const it = wrap(cmPage, 'vida').locator('.qop-it').first();
    await expect(it.locator('.qop-ring > span')).toHaveText('52');   // 31/60
    await expect(it.locator('.qobj-ritmo-txt')).toHaveText('6 sesiones atrás de la marca');   // toca 37,2 → 37 − 31
    await expect(it.locator('.qop-bar')).toHaveAttribute('data-pct', '52');
    expect(await it.locator('.qobj-ritmo').evaluate(el => parseFloat(el.style.left))).toBeCloseTo(61.9565, 2);
    await expect(it.locator('.qop-led i.gap').first()).toBeVisible();   // lo que falta, en ámbar
    await expect(it.locator('.qop-led i.on')).toHaveCount(16);          // 31/60 = 51,7 %: 16 de 30 celdas encendidas
    // si va al día, lo dice y no hay tramo ámbar
    await cmPage.evaluate(() => { S.routineLog = { r1: Array.from({ length: 40 }, (_, i) => ({ id: 'e' + i, date: '2026-10-15' })) }; renderQuarterlyObjectives(); });
    await expect(it.locator('.qobj-ritmo-txt')).toHaveText('Vas al día');
    await expect(it.locator('.qop-led i.gap')).toHaveCount(0);
  });

  test('el tilde marca el objetivo como hecho: ✓ cumplido, cabecera 1/2 y se guarda', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Ordenar papeles', 'Vida', null), O(2, 'Meditar', 'Vida', null)]);
    const w = wrap(cmPage, 'vida');
    await expect(w.locator('.qop-n')).toContainText('0/2');
    await w.locator('.qop-it').first().locator('input[type=checkbox]').check();
    await expect(w.locator('.qop-n')).toContainText('1/2');
    await expect(w.locator('.qop-it').first()).toHaveClass(/done/);
    await expect(w.locator('.qop-it').first().locator('.qobj-link-estado')).toHaveText('✓ cumplido');
    expect(await cmPage.evaluate(() => S.quarterlyObjectives.periods.find(p => p.id === 't4-2026').objectives[0].done)).toBe(true);
    await w.locator('.qop-it').first().locator('input[type=checkbox]').uncheck();
    await expect(w.locator('.qop-n')).toContainText('0/2');
  });

  test('editar abre el modal con el texto', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Ordenar papeles', 'Vida', null), O(2, 'Meditar', 'Vida', null)]);
    await wrap(cmPage, 'vida').locator('.qop-it').first().locator('button[title="Editar"]').click();
    await expect(cmPage.locator('#modal-edit-qobj')).toBeVisible();
    await expect(cmPage.locator('#modal-edit-qobj input').first()).toHaveValue('Ordenar papeles');
  });

  test('borrar saca el objetivo y actualiza la cabecera', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Ordenar papeles', 'Vida', null), O(2, 'Meditar', 'Vida', null)]);
    const w = wrap(cmPage, 'vida');
    await w.locator('.qop-it').first().locator('button[title="Eliminar"]').click();
    await expect(w.locator('.qop-it')).toHaveCount(1);
    await expect(w.locator('.qop-it .qop-t')).toHaveText('Meditar');
    await expect(w.locator('.qop-n')).toContainText('0/1');
  });

  test('estado vacío: texto guía, anillo y columnas apagadas, sin objetivos', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', []);
    const w = wrap(cmPage, 'vida');
    await expect(w.locator('.qop-empty')).toContainText('Todavía no hay objetivos para T4 2026');
    await expect(w.locator('.qop-n')).toContainText('0/0');
    await expect(w.locator('.qop-col')).toHaveCount(5);
    await expect(w.locator('.qop-it')).toHaveCount(0);
  });

  test('a 390 no hay scroll horizontal y el módulo cabe en la tarjeta', async ({ cmPage }) => {
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Entrenar 60 veces con un nombre bastante largo para forzar el corte', 'Vida', gym(60)), O(2, 'Ordenar papeles', 'Vida', null, true), O(3, 'Meditar', 'Vida', null), O(4, 'Leer', 'Vida', null), O(5, 'Caminar', 'Vida', null), O(6, 'Escribir', 'Vida', null)], 390);
    expect(await cmPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const r = await wrap(cmPage, 'vida').evaluate(e => { const c = e.querySelector('.qop-wrap').getBoundingClientRect(); return [...e.querySelectorAll('.qop-it, .qop-sum')].every(x => x.getBoundingClientRect().right <= c.right + 1); });
    expect(r).toBe(true);
  });

  test('con movimiento reducido no hay animaciones en el panel', async ({ cmPage }) => {
    await cmPage.emulateMedia({ reducedMotion: 'reduce' });
    await sembrar(cmPage, 'vida', 'Vida', [O(1, 'Entrenar 60 veces', 'Vida', gym(60))]);
    const n = await wrap(cmPage, 'vida').evaluate(e => [...e.querySelectorAll('.qop-oc, .qop-hoy, .qop-led i.gap')].filter(x => getComputedStyle(x).animationName !== 'none').length);
    expect(n).toBe(0);
  });
});
