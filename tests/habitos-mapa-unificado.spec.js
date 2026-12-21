// Card de Hábitos: «Año» y «Mapa de calor» unificados en un solo mapa (chips Todos / hábito, sin scroll horizontal, meses alineados)
// + recuadros Racha / Completados / Mejor racha al estilo HUD (es-AR). Datos sembrados en memoria.
'use strict';
const { test, expect } = require('./support/fixtures');

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
};

// Dos hábitos en salud: «a» (hoy hecho, ayer incumplido, anteayer parcial, hace 3 días descanso) y «b» (solo hoy incumplido).
const sembrar = (page) => page.evaluate(() => {
  const hoy = getActiveDate();
  const dia = n => { const d = new Date(hoy + 'T00:00:00'); d.setDate(d.getDate() - n); return calDateStr(d.getFullYear(), d.getMonth(), d.getDate()); };
  const dias = { [dia(0)]: 'done', [dia(1)]: 'missed', [dia(2)]: 'partial', [dia(3)]: 'rest', [dia(40)]: 'done', [dia(120)]: 'done' };
  S.habitTrackers.salud = [
    { id: 'ha', name: 'Habito A', emoji: '📌', days: dias },
    { id: 'hb', name: 'Habito B', emoji: '📌', days: { [dia(40)]: 'done', [dia(0)]: 'missed' } },
  ];
  _habitActiveId.salud = 'ha'; _habitView.salud = 'month';
  renderHabitsCard('salud');
});
const abrirAnio = async (page) => {
  await page.locator('#habit-cal-salud .habit-view-toggle button', { hasText: 'Año' }).click();
  await expect(page.locator('#habit-heat-salud .hh-grid')).toBeVisible();
};
const heat = (page) => page.locator('#habit-heat-salud');

test('la pestaña Año abre el mapa unificado con el hábito elegido; en Mes no hay mapa duplicado', async ({ cmPage }) => {
  await irA(cmPage, 'salud');
  await sembrar(cmPage);
  await expect(heat(cmPage).locator('.hh')).toHaveCount(0);
  await abrirAnio(cmPage);
  await expect(heat(cmPage).locator('.hh-chip')).toHaveText(['Todos', '📌 Habito A', '📌 Habito B']);
  await expect(heat(cmPage).locator('.hh-chip.sel')).toHaveText('📌 Habito A');
  await expect(cmPage.locator('#habit-cal-salud .hm-scroll, #habit-cal-salud .hm-grid')).toHaveCount(0);
  await expect(cmPage.locator('#habit-cal-salud .study-cal-grid')).toHaveCount(0);   // la vista Año no repinta el calendario del mes
  await cmPage.locator('#habit-cal-salud .habit-view-toggle button', { hasText: 'Mes' }).click();
  await expect(heat(cmPage).locator('.hh')).toHaveCount(0);
  await expect(cmPage.locator('#habit-cal-salud .study-cal-grid')).toHaveCount(1);
});

test('el selector Todos / hábito cambia el mapa: intensidad vs. estados, con su leyenda y su detalle', async ({ cmPage }) => {
  await irA(cmPage, 'salud');
  await sembrar(cmPage);
  await abrirAnio(cmPage);
  const h = heat(cmPage);
  // un hábito = estados
  await expect(h.locator('.hh-today')).toHaveClass(/s-done/);
  await expect(h.locator('.hh-cell.s-missed:not(.hh-leg *)')).toHaveCount(1);
  await expect(h.locator('.hh-cell.s-partial:not(.hh-leg *)')).toHaveCount(1);
  // 1 descanso marcado + todos los días anteriores al primer registro del hábito (ALTA-1: lo previo a su inicio se pinta como descanso)
  await expect.poll(() => h.locator('.hh-cell.s-rest:not(.hh-leg *)').count()).toBeGreaterThan(1);
  await expect(h.locator('.hh-leg')).toContainText('Incumplido');
  await h.locator('.hh-today').click();
  await expect(h.locator('.hh-info')).toContainText('Hecho');
  // los estados se distinguen por forma, no solo por color: llena / mitad / solo contorno / rayado
  const forma = await h.evaluate(el => Object.fromEntries(['done', 'partial', 'missed', 'rest'].map(k => {
    const c = getComputedStyle(el.querySelector(`.hh-grid .hh-cell.s-${k}`));
    return [k, { bg: c.backgroundColor, img: c.backgroundImage, sh: c.boxShadow }];
  })));
  expect(forma.done.img).toBe('none');
  expect(forma.done.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(forma.partial.img).toMatch(/^linear-gradient/);
  expect(forma.missed.bg).toBe('rgba(0, 0, 0, 0)');
  expect(forma.missed.img).toBe('none');
  expect(forma.missed.sh).toContain('inset');
  expect(forma.rest.img).toMatch(/^repeating-linear-gradient/);
  // otro hábito
  await h.locator('.hh-chip', { hasText: 'Habito B' }).click();
  await expect(h.locator('.hh-today')).toHaveClass(/s-missed/);
  await expect(h.locator('.hh-cell.s-done:not(.hh-leg *)')).toHaveCount(1);
  // todos = intensidad: hoy = (done + missed)/2 hábitos -> 1 de 2 -> nivel 2, y leyenda Menos/Más
  await h.locator('.hh-chip', { hasText: 'Todos' }).click();
  await expect(h.locator('.hh-today')).toHaveClass(/l2/);
  await expect(h.locator('.hh-cell[class*="s-"]:not(.hh-leg *)')).toHaveCount(0);
  await expect(h.locator('.hh-leg')).toContainText('Menos');
  await h.locator('.hh-today').click();
  await expect(h.locator('.hh-info')).toContainText('1 de 2');
  // cambiar de hábito arriba lleva el mapa a ese hábito
  await cmPage.locator('.habit-tab-btn[data-id="hb"]').click();
  await expect(heat(cmPage).locator('.hh-chip.sel')).toHaveText('📌 Habito B');
});

for (const w of [390, 1280]) {
  test(`a ${w} px: sin scroll horizontal, meses alineados con su columna y todo dentro del ancho`, async ({ cmPage }) => {
    await cmPage.setViewportSize({ width: w, height: 900 });
    await irA(cmPage, 'salud');
    await sembrar(cmPage);
    await abrirAnio(cmPage);
    await cmPage.waitForFunction(() => !document.getAnimations().some(a => a.animationName === 'hh-on' && a.playState === 'running'));   // que termine la ola de entrada (escala las celdas)
    const m = await cmPage.evaluate(() => {
      const el = document.getElementById('habit-heat-salud'), g = el.querySelector('.hh-grid');
      const r = g.getBoundingClientRect(), c = el.getBoundingClientRect();
      const labs = [...g.querySelectorAll('.hh-mon')].filter(x => x.textContent.trim());
      const desalin = labs.map(l => Math.abs(l.getBoundingClientRect().left - l.nextElementSibling.getBoundingClientRect().left));
      const scrolls = [...el.querySelectorAll('*')].filter(x => { const o = getComputedStyle(x).overflowX; return (o === 'auto' || o === 'scroll') && x.scrollWidth > x.clientWidth + 1; }).length;
      const cell = g.querySelector('.hh-cell');
      const chipTops = new Set([...el.querySelectorAll('.hh-chip')].map(x => Math.round(x.getBoundingClientRect().top)));
      const leg = el.querySelector('.hh-leg'), legR = leg.getBoundingClientRect();
      const over = [...g.children].filter(x => x.getBoundingClientRect().right > r.right + 0.5).map(x => x.className + '|' + x.textContent + '|' + Math.round(x.getBoundingClientRect().right - r.right)).slice(0, 5);
      return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, gScroll: g.scrollWidth - g.clientWidth, right: r.right, cRight: c.right, labs: labs.length, desalin: Math.max(...desalin), scrolls, over, cellW: cell.getBoundingClientRect().width, weeks: g.querySelectorAll('.hh-mon').length, nav: el.querySelectorAll('.hh-pg').length, chipRows: chipTops.size, legOneLine: legR.height <= 16, legRight: legR.right };
    });
    expect(m.sw).toBeLessThanOrEqual(m.cw);
    expect(m.over).toEqual([]);   // ningún elemento de la grilla se sale de su borde derecho (el scrollWidth no sirve: cuenta la escala de la ola de entrada)
    expect(m.right).toBeLessThanOrEqual(m.cRight + 1);
    expect(m.scrolls).toBe(0);
    expect(m.labs).toBeGreaterThanOrEqual(3);
    expect(m.desalin).toBeLessThanOrEqual(1);
    expect(m.cellW).toBeGreaterThanOrEqual(9);
    expect(m.chipRows).toBe(1);                       // chips en una sola fila
    expect(m.legOneLine).toBe(true);                  // leyenda compacta en una línea
    expect(m.legRight).toBeLessThanOrEqual(m.cRight + 1);
    if (w === 390) { expect(m.weeks).toBeLessThan(52); expect(m.nav).toBe(2); }   // no entra el año: últimas N semanas + paginación
  });
}

test('a 390 px con muchos hábitos los chips van en una fila deslizable y el elegido queda a la vista', async ({ cmPage }) => {
  await cmPage.setViewportSize({ width: 390, height: 900 });
  await irA(cmPage, 'salud');
  await cmPage.evaluate(() => {
    const hoy = getActiveDate();
    S.habitTrackers.salud = ['Gym', 'BJJ', 'Box', 'Cardio', 'Dieta', 'Dormir temprano', 'Leer antes de dormir'].map((n, i) => ({ id: 'm' + i, name: n, emoji: '📌', days: { [hoy]: 'done' } }));
    _habitActiveId.salud = 'm0'; _habitView.salud = 'month';
    renderHabitsCard('salud');
  });
  await abrirAnio(cmPage);
  const h = heat(cmPage);
  const fila = () => h.evaluate(el => {
    const row = el.querySelector('.hh-chips'), r = row.getBoundingClientRect(), sel = row.querySelector('.hh-chip.sel').getBoundingClientRect();
    return { tops: new Set([...row.children].map(x => Math.round(x.getBoundingClientRect().top))).size, desliza: row.scrollWidth > row.clientWidth, selVisible: sel.left >= r.left - 1 && sel.right <= r.right + 1, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
  });
  let m = await fila();
  expect(m.tops).toBe(1);
  expect(m.desliza).toBe(true);
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  await h.locator('.hh-chip').last().evaluate(b => b.click());
  await expect(h.locator('.hh-chip.sel')).toHaveText('📌 Leer antes de dormir');
  m = await fila();
  expect(m.selVisible).toBe(true);
});

test('a 390 px las semanas anteriores se alcanzan con ‹ › (sin barra de scroll)', async ({ cmPage }) => {
  await cmPage.setViewportSize({ width: 390, height: 900 });
  await irA(cmPage, 'salud');
  await sembrar(cmPage);
  await abrirAnio(cmPage);
  const h = heat(cmPage);
  const primera = () => h.locator('.hh-grid .hh-cell[data-i]').first().getAttribute('data-i');
  await expect(h.locator('.hh-pg[data-pg="-1"]')).toBeDisabled();   // ya está en lo más reciente
  const reciente = await primera();
  await h.locator('.hh-pg[data-pg="1"]').click();
  await expect.poll(primera).not.toBe(reciente);
  for (let i = 0; i < 3 && await h.locator('.hh-pg[data-pg="1"]').isEnabled(); i++) await h.locator('.hh-pg[data-pg="1"]').click();
  await expect(h.locator('.hh-pg[data-pg="1"]')).toBeDisabled();    // tope: 52 semanas
  await expect(h.locator('.hh-pg[data-pg="-1"]')).toBeEnabled();
  for (let i = 0; i < 3 && await h.locator('.hh-pg[data-pg="-1"]').isEnabled(); i++) await h.locator('.hh-pg[data-pg="-1"]').click();
  await expect.poll(primera).toBe(reciente);
});

test('recuadros Racha / Completados / Mejor racha: estilo HUD, números es-AR y barra de racha vs. récord', async ({ cmPage }) => {
  await irA(cmPage, 'salud');
  await cmPage.evaluate(() => {
    const hoy = getActiveDate();
    const d0 = new Date(hoy + 'T00:00:00'), y = d0.getFullYear(), mo = d0.getMonth(), dn = d0.getDate();
    const dd = n => calDateStr(y, mo, n);
    const days = {};
    // 1..dn-1 del mes en curso: día 1 y 2 hechos, día 3 parcial -> 2,5 puntos; resto sin registro; hoy sin registro
    if (dn >= 4) { days[dd(1)] = 'done'; days[dd(2)] = 'done'; days[dd(3)] = 'partial'; }
    S.habitTrackers.salud = [{ id: 'hs', name: 'HS', emoji: '📌', days }];
    _habitActiveId.salud = 'hs'; _habitView.salud = 'month'; habitCalState.salud = { year: y, month: mo };
    renderHabitsCard('salud');
  });
  const dn = await cmPage.evaluate(() => new Date(getActiveDate() + 'T00:00:00').getDate());
  test.skip(dn < 5, 'el caso de 2,5 puntos necesita al menos 4 días transcurridos en el mes');
  const cards = cmPage.locator('#habit-stats-salud .hs');
  await expect(cards).toHaveCount(3);
  await expect(cards.locator('.hs-l')).toHaveText(['Racha', 'Completados', 'Mejor racha']);
  const compl = cards.nth(1).locator('.hs-n');
  await expect(compl).toHaveText(new RegExp(`^2,5/${dn - 1}$`));
  expect(await compl.textContent()).not.toContain('.');
  // HUD: borde con color-mix y esquinas 10×2 (8 degradados), número en Geist (regla 2b: nada de monoespaciada)
  const css = await cards.first().evaluate(e => { const c = getComputedStyle(e); return { size: c.backgroundSize, grads: (c.backgroundImage.match(/linear-gradient/g) || []).length, font: getComputedStyle(e.querySelector('.hs-n')).fontFamily }; });
  expect(css.grads).toBe(8);
  expect(css.size).toContain('10px 2px');
  expect(css.font.toLowerCase()).toMatch(/geist/);
  expect(css.font.toLowerCase()).not.toMatch(/mono|consolas|ui-monospace/);
  // racha vs. récord: la barra es racha/mejor (solo 'en tu récord' cuando coinciden)
  const info = await cmPage.evaluate(() => { const c = [...document.querySelectorAll('#habit-stats-salud .hs')]; return { s: c[0].querySelector('.hs-s').textContent, w: c[0].querySelector('.hs-bar u').style.width, best: c[2].querySelector('.hs-n').firstChild.textContent }; });
  expect(info.best).toBe('2');
  expect(info.w).toBe('0%');   // sin racha hoy (hoy sin registro y ayer sin registro) contra un récord de 2
});
