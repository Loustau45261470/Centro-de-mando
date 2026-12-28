// Agenda "con luz" (Vida → Planificación del Día; prototipo F2 aprobado). SOLO estética, reloj simulado martes 24/11/2026:
//  - eje encendido hasta la línea de ahora, borde de luz por actividad, lo pasado apagado, en curso con brillo y llenado, línea con punto y halo.
//  - DECISIÓN DEL DUEÑO: el paso del tiempo NO marca nada como hecho (ni en S ni en la casilla).
//  - con "reducir movimiento" no hay transiciones ni destello.
// Con AGENDA_SHOTS=<carpeta> guarda capturas de la tarjeta (390 o 1280 según el proyecto).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.AGENDA_SHOTS || '';
const FIJAR = (page, h, m = 0) => page.clock.setFixedTime(new Date(2026, 10, 24, h, m));
const TICK = (page) => page.evaluate(() => plannerAhoraTick());
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Uno pasado (09:00), uno en curso a media mañana (10:00–11:00), dos futuros.
const TAREAS = [
  { id: 'a1', text: 'Actividad pasada', time: '09:00', duration: 60, priority: 2, area: 'trabajo', done: false },
  { id: 'a2', text: 'Actividad en curso', time: '10:00', duration: 60, priority: 2, area: 'conocimiento', done: false },
  { id: 'a3', text: 'Actividad que viene', time: '12:00', duration: 30, priority: 1, area: 'trabajo', done: false },
  { id: 'a4', text: 'Otra mas tarde', time: '15:00', duration: 90, priority: 1, area: 'salud', done: false },
];
const armar = (page) => page.evaluate((tareas) => {
  const d = getActiveDate();
  S.dayPlan = {}; S.dayPlan[d] = { tasks: JSON.parse(JSON.stringify(tareas)) };
  renderDayPlanner();
}, TAREAS);
const planJSON = (page) => page.evaluate(() => JSON.stringify(getDayPlan(getActiveDate()).tasks));
async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.locator('#dayPlannerCard').screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}
const pr = async (fila) => parseFloat(await fila.locator('.pcal-prog').evaluate((e) => e.style.getPropertyValue('--pr')));
const estilo = (loc, prop, pseudo) => loc.evaluate((e, [p, ps]) => getComputedStyle(e, ps || null)[p], [prop, pseudo]);

test.describe('Agenda con luz', () => {
  test.beforeEach(async ({ cmPage: page }, testInfo) => {
    await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    // Estos tests prueban la luz y el marcado de las filas, no la alineación con Hábitos (4ba0a1e), que en escritorio oculta las filas lejos de la hora actual (.alin-oculta).
    await page.addStyleTag({ content: '#dayPlannerList .alin-oculta { display: flex !important; }' });
  });

  test('estados por hora: pasado apagado, en curso con brillo y llenado, futuros quietos; nada se marca solo', async ({ cmPage: page, consoleErrors }) => {
    await FIJAR(page, 10, 30);
    await page.click('.nav-btn[data-tab="vida"]');
    await armar(page);
    const filas = page.locator('#dayPlannerList .pcal-row');
    await expect(filas).toHaveCount(4);
    const antes = await planJSON(page);

    // 10:30 → a1 pasada, a2 en curso al 50 %, a3 y a4 futuras; la línea cae justo antes de a3.
    await expect(filas.nth(0)).toHaveClass(/pcal-pasado/);
    await expect(filas.nth(0)).not.toHaveClass(/pcal-actual/);
    await expect(filas.nth(1)).toHaveClass(/pcal-actual/);
    await expect(filas.nth(1)).not.toHaveClass(/pcal-pasado/);
    for (const i of [2, 3]) { await expect(filas.nth(i)).not.toHaveClass(/pcal-(pasado|actual)/); }
    await expect(filas.nth(2)).toHaveClass(/pcal-ahora-antes/);
    expect(await pr(filas.nth(1))).toBeCloseTo(0.5, 2);
    // El llenado es del color de la actividad y se dibuja con transform.
    expect(await estilo(filas.nth(1).locator('.pcal-prog'), 'transform')).not.toBe('none');
    expect(await estilo(filas.nth(1).locator('.pcal-prog'), 'backgroundImage')).toContain('linear-gradient');

    // Borde de luz: el actual con brillo y borde pleno; el pasado, apagado (hijos atenuados); los futuros, borde suave y sin brillo.
    expect(await estilo(filas.nth(1), 'boxShadow')).not.toBe('none');
    expect(await estilo(filas.nth(2), 'boxShadow')).toBe('none');
    expect(await estilo(filas.nth(0).locator('.pcal-text'), 'opacity')).toBe('0.45');
    expect(await estilo(filas.nth(2).locator('.pcal-text'), 'opacity')).toBe('1');
    // La fila pasada sin marcar queda a 0,7 en la card Planificación (vida-plan-habitos.css, aa43137: «pasado apagado» de la maqueta T1) y la futura a 1.
    // Las filas entran con una animación escalonada (vph-rise, hasta ~0,9 s): se espera el valor final, no un instante.
    // Fuera de pantalla la app pausa las animaciones (CMViz, [data-fuera]) y la fila quedaba en opacidad 0: primero se la trae a la vista.
    await filas.nth(2).scrollIntoViewIfNeeded();
    await expect.poll(async () => parseFloat(await estilo(filas.nth(0), 'opacity'))).toBe(0.7);
    await expect.poll(async () => parseFloat(await estilo(filas.nth(2), 'opacity'))).toBe(1);
    for (const i of [0, 1, 2, 3]) { expect(await estilo(filas.nth(i), 'borderTopWidth')).toBe('1px'); }
    expect(await estilo(filas.nth(2), 'borderTopColor')).not.toBe(await estilo(filas.nth(1), 'borderTopColor'));

    // Eje encendido hasta la línea: pasada y en curso lo llevan; las futuras no. Hay un eje apagado de fondo.
    await expect(filas.nth(0).locator('.pcal-eje')).toBeVisible();
    await expect(filas.nth(1).locator('.pcal-eje')).toBeVisible();
    await expect(filas.nth(2).locator('.pcal-eje')).toBeHidden();
    expect(await estilo(filas.nth(1).locator('.pcal-eje'), 'boxShadow')).not.toBe('none');
    expect(await estilo(page.locator('#dayPlannerList .pcal-list'), 'content', '::before')).toBe('""');

    // Línea de ahora: punto y halo (gradiente radial + drop-shadow) en el hueco justo antes de la fila que viene.
    expect(await estilo(filas.nth(2), 'backgroundImage', '::before')).toContain('radial-gradient');
    expect(await estilo(filas.nth(2), 'filter', '::before')).toContain('drop-shadow');
    expect(await estilo(filas.nth(2), 'height', '::before')).toBe('10px');
    const g = await page.evaluate(() => { const r = [...document.querySelectorAll('#dayPlannerList .pcal-row')].map((e) => e.getBoundingClientRect()); return { finA2: r[1].bottom, iniA3: r[2].top }; });
    expect(g.iniA3).toBeGreaterThan(g.finA2);

    // Nada se marca por el paso del tiempo: ni en S ni en la casilla, y el plan queda byte a byte igual.
    await expect(page.locator('#dayPlannerList .pcal-check input:checked')).toHaveCount(0);
    await expect(filas.nth(0)).not.toHaveClass(/\bdone\b/);
    expect(await planJSON(page)).toBe(antes);
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, 'agenda-1030');

    // El llenado sigue a la hora: 10:15 → 25 %, 10:45 → 75 % (se espera el estado final, no un instante).
    await FIJAR(page, 10, 15); await TICK(page);
    await expect.poll(() => pr(filas.nth(1))).toBeCloseTo(0.25, 2);
    await FIJAR(page, 10, 45); await TICK(page);
    await expect.poll(() => pr(filas.nth(1))).toBeCloseTo(0.75, 2);

    // Pasa el día entero: todo queda apagado, ninguna casilla se tilda y los datos no cambian.
    await FIJAR(page, 20, 0); await TICK(page);
    await expect(page.locator('#dayPlannerList .pcal-pasado')).toHaveCount(4);
    await expect(page.locator('#dayPlannerList .pcal-actual')).toHaveCount(0);
    await expect(page.locator('#dayPlannerList .pcal-check input:checked')).toHaveCount(0);
    expect(await planJSON(page)).toBe(antes);
    await expect(filas.nth(3)).toHaveClass(/pcal-ahora-fin/);
    expect(consoleErrors).toEqual([]);
  });

  test('una actividad pasada ya marcada sigue marcada, y una pasada sin marcar no se marca al tocar otra cosa', async ({ cmPage: page }) => {
    await FIJAR(page, 13, 0);
    await page.click('.nav-btn[data-tab="vida"]');
    await page.evaluate((tareas) => {
      const t = JSON.parse(JSON.stringify(tareas)); t[1].done = true;   // a2 hecha a mano; a1 pasada sin marcar
      const d = getActiveDate(); S.dayPlan = {}; S.dayPlan[d] = { tasks: t }; renderDayPlanner();
    }, TAREAS);
    const filas = page.locator('#dayPlannerList .pcal-row');
    await expect(filas.nth(0)).toHaveClass(/pcal-pasado/);
    await expect(filas.nth(1)).toHaveClass(/pcal-pasado/);
    await expect(filas.nth(0).locator('.pcal-check input')).not.toBeChecked();
    await expect(filas.nth(1).locator('.pcal-check input')).toBeChecked();
    expect(await page.evaluate(() => getDayPlan(getActiveDate()).tasks.map((t) => !!t.done))).toEqual([false, true, false, false]);
    // La casilla de una pasada sin marcar se puede tocar (apagada no es bloqueada).
    await filas.nth(0).locator('.pcal-check input').click();
    expect(await page.evaluate(() => getDayPlan(getActiveDate()).tasks.map((t) => !!t.done))).toEqual([true, true, false, false]);
  });

  test('la línea de la grilla del día está a la altura proporcional a la hora, con punto y halo', async ({ cmPage: page }) => {
    await FIJAR(page, 10, 30);
    await page.click('.nav-btn[data-tab="vida"]');
    await armar(page);
    await page.evaluate(() => plannerOverlayOpen(true));
    const linea = page.locator('#plov-list-dia .pcal-ahora');
    await expect(linea).toHaveCount(1);
    // Proporcional a los px por hora del track desde las 05:00: 10:30 → 5,5 h; 10:15 → 5,25 h; 12:00 → 7 h.
    const hpx = parseFloat(await page.locator('#plov-list-dia .pcal-track').getAttribute('data-hourpx'));
    expect(parseFloat(await linea.evaluate((e) => e.style.top))).toBeCloseTo(5.5 * hpx, 0);
    for (const [h, m, y] of [[10, 15, 5.25 * hpx], [12, 0, 7 * hpx]]) {
      await FIJAR(page, h, m); await TICK(page);
      await expect.poll(async () => parseFloat(await linea.evaluate((e) => e.style.top))).toBeCloseTo(y, 0);
    }
    expect(await estilo(linea, 'content', '::after')).toBe('""');
    expect(await estilo(linea, 'boxShadow', '::after')).not.toBe('none');
    expect(await sinScrollH(page)).toBe(true);
  });

  test('con reducir movimiento no hay transiciones ni destello', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await FIJAR(page, 10, 30);
    await page.click('.nav-btn[data-tab="vida"]');
    await armar(page);
    const filas = page.locator('#dayPlannerList .pcal-row');
    await expect(filas.nth(1)).toHaveClass(/pcal-actual/);
    expect(await estilo(filas.nth(1).locator('.pcal-prog'), 'transitionDuration')).toBe('0s');
    expect(await estilo(filas.nth(1), 'transitionDuration')).toBe('0s');
    expect(await estilo(filas.nth(0).locator('.pcal-text'), 'transitionDuration')).toBe('0s');
    // Termina la actividad en curso: el destello se pide pero no anima.
    await FIJAR(page, 11, 5);
    const anim = await page.evaluate(() => { plannerAhoraTick(); const f = document.querySelectorAll('#dayPlannerList .pcal-row')[1]; return { fin: f.classList.contains('pcal-fin'), name: getComputedStyle(f).animationName }; });
    expect(anim.name).toBe('none');
    // Y la línea sigue en su sitio (fija, sin animar).
    await expect(filas.nth(2)).toHaveClass(/pcal-ahora-antes/);
  });

  test('con movimiento normal, al terminar la actividad en curso hay destello (y sigue sin marcarse nada)', async ({ cmPage: page }) => {
    await FIJAR(page, 10, 30);
    await page.click('.nav-btn[data-tab="vida"]');
    await armar(page);
    await FIJAR(page, 11, 5);
    const anim = await page.evaluate(() => { plannerAhoraTick(); const f = document.querySelectorAll('#dayPlannerList .pcal-row')[1]; return { fin: f.classList.contains('pcal-fin'), name: getComputedStyle(f).animationName }; });
    expect(anim).toEqual({ fin: true, name: 'pcalFin' });
    await expect(page.locator('#dayPlannerList .pcal-row').nth(1)).toHaveClass(/pcal-pasado/);
    expect(await page.evaluate(() => getDayPlan(getActiveDate()).tasks.map((t) => !!t.done))).toEqual([false, false, false, false]);
  });

  test('sin scroll horizontal y con la casilla chica a la derecha', async ({ cmPage: page }) => {
    await FIJAR(page, 10, 30);
    await page.click('.nav-btn[data-tab="vida"]');
    await armar(page);
    expect(await sinScrollH(page)).toBe(true);
    const caja = await page.evaluate(() => {
      const f = document.querySelector('#dayPlannerList .pcal-row'); const fr = f.getBoundingClientRect();
      const c = f.querySelector('.pcal-check input').getBoundingClientRect(), t = f.querySelector('.pcal-text').getBoundingClientRect();
      return { dentro: c.right <= fr.right && fr.left >= 0 && fr.right <= innerWidth, derecha: c.left >= t.right - 1, lado: c.width };
    });
    expect(caja.dentro).toBe(true);
    expect(caja.derecha).toBe(true);
    expect(caja.lado).toBeLessThanOrEqual(24);
  });
});
