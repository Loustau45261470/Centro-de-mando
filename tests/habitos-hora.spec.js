// L9 · Hábitos según la hora: cada hábito tiene un «momento del día» (Mañana / Mediodía / Tarde / Noche / Hora exacta / Cualquiera).
// La card de Hábitos agrupa por franja (las de la barra del día), marca «Ahora», deja en ámbar lo pendiente que ya pasó y apaga lo de más tarde.
// Reloj fijo (2026-11-24); el día arranca a las 5:00 → Mañana 5:00-9:45, Mediodía 9:45-14:30, Tarde 14:30-19:15, Noche 19:15-24:00.
// Con L9_SHOTS=<carpeta> guarda capturas. Datos de ejemplo inventados, solo en memoria.
'use strict';
const { test, expect, completeLoginOverlay, waitForBoot } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.L9_SHOTS || '';
const HOY = '2026-11-24';
const fijar = (page, h, m = 0) => page.clock.setFixedTime(new Date(2026, 10, 24, h, m));
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const esperar = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 500)))));

// [id, nombre, momento, hora, estado de hoy]
const HABITOS = [
  ['a1', 'Levantarme', 'hora', '07:00', 'done'],
  ['a2', 'Rezar el Ángelus', 'manana', '', 'done'],
  ['a3', 'Estirar 10 min', 'manana', '', ''],
  ['a4', 'Desayuno sano', 'hora', '09:30', ''],
  ['b1', 'Almuerzo sano', 'hora', '12:30', ''],
  ['b2', 'Tomar agua', 'hora', '11:30', ''],
  ['b3', 'Leer 20 páginas', 'mediodia', '', 'done'],
  ['c1', 'Entrenar', 'tarde', '', ''],
  ['c2', 'Llamar a la familia', 'hora', '17:00', ''],
  ['c3', 'Mate y café', 'hora', '15:00', ''],
  ['d1', 'Celular fuera de la pieza', 'noche', '', ''],
  ['e1', 'Meditar', '', '', ''],
];

async function preparar(page, ancho, h, m = 0) {
  await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
  await page.click('.nav-btn[data-tab="vida"]');
  await fijar(page, h, m);
  await page.evaluate(([hoy, hs]) => {
    localStorage.setItem('cdm_inicioDia', JSON.stringify(null));
    habitCalState.vida = { year: 2026, month: 10 };
    S.habitTrackers.vida = hs.map(([id, name, momento, hora, est]) => {
      const x = { id, name, emoji: '', days: est ? { [hoy]: est } : {} };
      if (momento) x.momento = momento;
      if (hora) x.hora = hora;
      return x;
    });
    renderHabitsCard('vida');
  }, [HOY, HABITOS]);
}
const fotoCard = async (page, nombre) => {
  const w = page.viewportSize().width;
  await page.setViewportSize({ width: w, height: 2600 });
  await page.evaluate(() => { document.getElementById('vida-habits-wrap').scrollIntoView({ block: 'start' }); });
  await esperar(page);
  await page.locator('#vida-habits-wrap .card').screenshot({ path: path.join(SHOTS, nombre) });
};
const hoyEl = (page) => page.locator('#habit-hoy-vida');
const filas = (loc) => loc.locator('.hh-row .hh-nm').allTextContents();

test.describe('Hábitos según la hora (L9)', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'el viewport (1280 y 390) se fija adentro'); });

  test('compu (A): agrupa por franja, marca «Ahora», ordena por hora y pinta lo pasado en ámbar y lo de más tarde apagado', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    const el = hoyEl(page);
    await expect(el).toBeVisible();
    await expect(el).toHaveClass(/hh-a/);
    // Franjas en orden; «Cualquier momento» al final.
    await expect(el.locator('.hh-grp .hh-h > span:not(.hh-ahora)')).toHaveText(['Mañana', 'Mediodía', 'Tarde', 'Noche', 'Cualquier momento']);
    await expect(el.locator('.hh-grp .hh-h em')).toHaveText(['2 / 4', '1 / 3', '0 / 3', '0 / 1', '0 / 1']);
    await expect(el.locator('.hh-ttl em')).toHaveText('3 / 12');
    // «Ahora» solo en Mediodía.
    await expect(el.locator('.hh-ahora')).toHaveCount(1);
    await expect(el.locator('.hh-grp[data-fr="1"] .hh-ahora')).toHaveText('Ahora');
    // Orden dentro de la franja: primero las de hora exacta (por hora), después las de solo franja.
    expect(await filas(el.locator('.hh-grp[data-fr="0"]'))).toEqual(['Levantarme', 'Desayuno sano', 'Rezar el Ángelus', 'Estirar 10 min']);
    expect(await filas(el.locator('.hh-grp[data-fr="1"]'))).toEqual(['Tomar agua', 'Almuerzo sano', 'Leer 20 páginas']);
    expect(await filas(el.locator('.hh-grp[data-fr="2"]'))).toEqual(['Mate y café', 'Llamar a la familia', 'Entrenar']);
    // Hora exacta: se muestra la hora.
    await expect(el.locator('.hh-row[data-id="a1"] small')).toHaveText('7:00');
    await expect(el.locator('.hh-row[data-id="c2"] small')).toHaveText('17:00');
    // Ámbar: pendiente de una franja pasada y de una hora exacta ya pasada; sin rojo.
    await expect(el.locator('.hh-row.late')).toHaveCount(3);
    await expect(el.locator('.hh-row[data-id="a3"]')).toHaveClass(/late/);
    await expect(el.locator('.hh-row[data-id="a3"] small')).toHaveText('quedó de la mañana');
    await expect(el.locator('.hh-row[data-id="a4"] small')).toHaveText('quedó de la mañana');
    await expect(el.locator('.hh-row[data-id="b2"] small')).toHaveText('quedó de las 11:30');
    // Lo hecho de una franja pasada queda sobrio; lo pendiente de ahora, normal; lo de más tarde, apagado.
    await expect(el.locator('.hh-row[data-id="a1"]')).toHaveClass(/dn/);
    await expect(el.locator('.hh-row[data-id="b1"]')).toHaveClass(/now/);
    await expect(el.locator('.hh-row[data-id="b3"]')).toHaveClass(/now/);
    for (const id of ['c1', 'c2', 'c3', 'd1']) await expect(el.locator(`.hh-row[data-id="${id}"]`)).toHaveClass(/fut/);
    await expect(el.locator('.hh-row[data-id="e1"]')).toHaveClass(/any/);
    const colores = await page.evaluate(() => {
      const c = (s) => getComputedStyle(document.querySelector(s)).color;
      return { late: c('.hh-row[data-id="a3"]'), norm: c('.hh-row[data-id="b1"]') };
    });
    expect(colores.late).toBe('rgb(255, 214, 154)');
    expect(colores.norm).not.toBe(colores.late);
    // Casilla chica a la derecha de la fila.
    const geo = await page.evaluate(() => {
      const r = document.querySelector('.hh-row[data-id="b1"]'), cb = r.querySelector('.hh-cb'), nm = r.querySelector('.hh-nm');
      const a = r.getBoundingClientRect(), b = cb.getBoundingClientRect();
      return { w: b.width, h: b.height, derecha: a.right - b.right, izq: nm.getBoundingClientRect().left - a.left };
    });
    expect(geo.w).toBeLessThanOrEqual(18);
    expect(geo.derecha).toBeLessThanOrEqual(2);
    expect(geo.izq).toBeLessThanOrEqual(2);
    expect(await sinScrollH(page)).toBe(true);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await fotoCard(page, 'l9-1280.png'); }
  });

  test('«Ahora» sigue al reloj: a las 16:00 es la Tarde y lo pendiente del mediodía pasa a ámbar; antes de las 5:00 todo queda apagado', async ({ cmPage: page }) => {
    await preparar(page, 1280, 16, 0);
    const el = hoyEl(page);
    await expect(el.locator('.hh-grp[data-fr="2"] .hh-ahora')).toHaveText('Ahora');
    await expect(el.locator('.hh-ahora')).toHaveCount(1);
    await expect(el.locator('.hh-row[data-id="b1"]')).toHaveClass(/late/);          // 12:30 de la franja pasada
    await expect(el.locator('.hh-row[data-id="b1"] small')).toHaveText('quedó del mediodía');
    await expect(el.locator('.hh-row[data-id="c3"]')).toHaveClass(/late/);          // 15:00 ya pasó dentro de la franja actual
    await expect(el.locator('.hh-row[data-id="c3"] small')).toHaveText('quedó de las 15:00');
    await expect(el.locator('.hh-row[data-id="c2"]')).toHaveClass(/now/);           // 17:00 todavía no
    await expect(el.locator('.hh-row[data-id="d1"]')).toHaveClass(/fut/);
    // El bloque se actualiza solo al cambiar de franja (sin recargar).
    await fijar(page, 21, 0);
    await page.evaluate(() => habitHoyRefrescarTodo());
    await expect(el.locator('.hh-grp[data-fr="3"] .hh-ahora')).toHaveText('Ahora');
    await expect(el.locator('.hh-row[data-id="c1"]')).toHaveClass(/late/);
    // Antes del inicio del día (4:30): nada «Ahora», nada en ámbar, todo apagado.
    await fijar(page, 4, 30);
    await page.evaluate(() => habitHoyRefrescarTodo());
    await expect(el.locator('.hh-ahora')).toHaveCount(0);
    await expect(el.locator('.hh-row.late')).toHaveCount(0);
    await expect(el.locator('.hh-row.fut')).toHaveCount(11);
  });

  test('una hora exacta cae en la franja que la contiene, también en los bordes del día', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    const r = await page.evaluate(() => {
      const F = habitFranjas();
      return {
        nombres: F.map((f) => f.n),
        ini: F.map((f) => f.a), fin: F.map((f) => f.b),
        h: ['03:00', '05:00', '09:44', '09:45', '14:29', '14:30', '19:14', '19:15', '23:59'].map((t) => habitFranjaDe(habitMomentoDe({ momento: 'hora', hora: t }, F).min, F)),
        sinCampo: habitMomentoDe({ name: 'x' }, F),
        horaMala: habitMomentoDe({ momento: 'hora', hora: 'zz' }, F),
      };
    });
    expect(r.nombres).toEqual(['Mañana', 'Mediodía', 'Tarde', 'Noche']);
    expect(r.ini[0]).toBe(300);
    expect(r.fin[3]).toBe(1440);
    expect(r.h).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
    expect(r.sinCampo.fi).toBe(-1);
    expect(r.horaMala.fi).toBe(-1);
  });

  test('celu (B): solo lo de ahora con los pendientes en ámbar arriba, «Más tarde» plegado y «Hechos de la mañana» al tocar; sin scroll horizontal', async ({ cmPage: page }) => {
    await preparar(page, 390, 12, 0);
    const el = hoyEl(page);
    await expect(el).toHaveClass(/hh-b/);
    await expect(el.locator('.hh-strip')).toHaveCount(0);
    await expect(el.locator('.hh-grp[data-fr="1"] .hh-ahora')).toHaveText('Ahora');
    // Arriba lo que quedó de antes (ámbar), después lo de ahora; lo de la mañana ya hecho no aparece.
    expect(await filas(el.locator('.hh-grp[data-fr="1"]'))).toEqual(['Desayuno sano', 'Estirar 10 min', 'Tomar agua', 'Almuerzo sano', 'Leer 20 páginas']);
    await expect(el.locator('.hh-grp[data-fr="1"] .hh-row.late')).toHaveCount(3);
    await expect(el.locator('.hh-row[data-id="a3"] small')).toHaveText('de la mañana');
    await expect(el.locator('.hh-row[data-id="a1"]')).toHaveCount(0);
    await expect(el.locator('.hh-row[data-id="c1"]')).toHaveCount(0);
    // «Más tarde · N» plegado: Tarde (3) + Noche (1) = 4.
    const mas = el.locator('.hh-fold');
    await expect(mas).toContainText('Más tarde · 4');
    await expect(mas).toHaveAttribute('aria-expanded', 'false');
    await mas.click();
    await expect(el.locator('.hh-fold')).toHaveAttribute('aria-expanded', 'true');
    expect(await filas(el.locator('.hh-fbody'))).toEqual(['Mate y café', 'Llamar a la familia', 'Entrenar', 'Celular fuera de la pieza']);
    await expect(el.locator('.hh-row[data-id="c1"] small')).toHaveText('tarde');
    // «Hechos de la mañana: 2» se ve al tocar.
    const hechos = el.locator('.hh-dnbtn');
    await expect(hechos).toContainText('Hechos de la mañana: 2');
    await hechos.click();
    await expect(el.locator('.hh-fbody .hh-row.dn')).toHaveCount(2);
    expect(await sinScrollH(page)).toBe(true);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await fotoCard(page, 'l9-390-abierto.png');
      await page.evaluate(() => { _habitHoyFold.vida = { mas: false, hechos: false }; habitHoyRefrescarTodo(); });
      await fotoCard(page, 'l9-390.png'); await page.setViewportSize({ width: 390, height: 844 }); }
    // Los plegables abiertos se mantienen al marcar algo.
    await page.evaluate(() => { _habitHoyFold.vida = { mas: true, hechos: true }; habitHoyRefrescarTodo(); });
    await el.locator('.hh-row[data-id="b1"] .hh-cb').click();
    await expect(el.locator('.hh-row[data-id="b1"] .hh-cb')).toHaveClass(/on/);
    await expect(el.locator('.hh-fold')).toHaveAttribute('aria-expanded', 'true');
    // El menú del día de siempre sigue disponible (la card no pierde su calendario).
    await expect(page.locator('#habit-cal-vida .study-cal-day.today-cell')).toHaveCount(1);
    await page.evaluate(() => { _habitHoyFold.vida = { mas: false, hechos: false }; habitHoyRefrescarTodo(); });
  });

  test('la casilla marca y desmarca hoy (queda en el hábito y en el calendario); con otra marca abre el menú del día', async ({ cmPage: page }) => {
    await preparar(page, 1280, 12, 0);
    const el = hoyEl(page), cb = el.locator('.hh-row[data-id="b1"] .hh-cb');
    await cb.click();
    await expect(cb).toHaveClass(/on/);
    expect(await page.evaluate(([hoy]) => S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy], [HOY])).toBe('done');
    await expect(el.locator('.hh-grp[data-fr="1"] .hh-h em')).toHaveText('2 / 3');
    await expect(el.locator('.hh-ttl em')).toHaveText('4 / 12');
    await cb.click();
    await expect(cb).not.toHaveClass(/on/);
    expect(await page.evaluate(([hoy]) => S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy] || null, [HOY])).toBeNull();
    // Parcial puesto a mano: la casilla muestra ½ y tocarla abre el menú (no pisa la marca).
    await page.evaluate(([hoy]) => { S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy] = 'partial'; renderHabitsCard('vida'); }, [HOY]);
    await expect(cb).toHaveText('½');
    await cb.click();
    await expect(page.locator('.hdm-menu')).toHaveCount(1);
    expect(await page.evaluate(([hoy]) => S.habitTrackers.vida.find((h) => h.id === 'b1').days[hoy], [HOY])).toBe('partial');
  });

  test('un hábito sin momento se ve como siempre: sin bloque «Hoy»', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('.nav-btn[data-tab="vida"]');
    await expect(page.locator('#vida-habits-wrap .habit-tabs')).toBeVisible();
    await expect(hoyEl(page)).toBeHidden();
    await expect(page.locator('#habit-hoy-vida .hh-row')).toHaveCount(0);
    // Mezcla: con uno solo que tenga momento, el bloque aparece y los demás van en «Cualquier momento».
    await page.evaluate(() => { S.habitTrackers.vida[0].momento = 'noche'; S.habitTrackers.vida.push({ id: 'z9', name: 'Sin momento', emoji: '', days: {} }); renderHabitsCard('vida'); });
    await expect(hoyEl(page)).toBeVisible();
    await expect(hoyEl(page).locator('.hh-grp[data-fr="-1"] .hh-nm')).toHaveText(['Sin momento']);
  });

  test('editar y guardar el momento (franja o hora exacta) se ve en la card y persiste tras recargar; Cualquiera lo quita', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('.nav-btn[data-tab="vida"]');
    await fijar(page, 12, 0);
    await page.evaluate(() => { localStorage.setItem('cdm_inicioDia', 'null'); });
    // Nuevo hábito con hora exacta, desde la ventana.
    await page.click('#vida-habits-wrap button:has-text("+ Hábito")');
    await page.fill('#habitName', 'Tomar vitaminas');
    await expect(page.locator('#habitMomChips .hm-chip')).toHaveText(['Mañana', 'Mediodía', 'Tarde', 'Noche', 'Hora exacta', 'Cualquiera']);
    await expect(page.locator('#habitMomChips .hm-chip.sel')).toHaveText('Cualquiera');   // por defecto: Cualquiera
    await expect(page.locator('#habitMomHoraWrap')).toBeHidden();
    await page.click('#habitMomChips .hm-chip[data-v="hora"]');
    await expect(page.locator('#habitMomHoraWrap')).toBeVisible();
    await page.fill('#habitMomHora', '');
    await page.click('#modal-habit button:has-text("Guardar")');
    await expect(page.locator('#modal-habit')).toHaveClass(/open/);                          // sin hora no guarda
    await page.fill('#habitMomHora', '08:15');
    await page.click('#modal-habit button:has-text("Guardar")');
    await expect(page.locator('#modal-habit')).not.toHaveClass(/open/);
    const el = hoyEl(page);
    await expect(el.locator('.hh-row', { hasText: 'Tomar vitaminas' }).locator('small')).toHaveText('quedó de la mañana');   // 8:15 < ahora (12:00): pendiente de la mañana
    // Recarga: el campo sobrevive.
    await page.reload(); await waitForBoot(page); await completeLoginOverlay(page);
    const h = await page.evaluate(() => S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas'));
    expect(h.momento).toBe('hora');
    expect(h.hora).toBe('08:15');
    // Editar: pasa a franja Tarde; la ventana abre con lo guardado.
    await page.click('.nav-btn[data-tab="vida"]');
    await page.evaluate(() => setHabit('vida', S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas').id));
    await page.click('#vida-habits-wrap .icon-btn[title="Editar"]');
    await expect(page.locator('#habitMomChips .hm-chip.sel')).toHaveText('Hora exacta');
    await expect(page.locator('#habitMomHora')).toHaveValue('08:15');
    await page.click('#habitMomChips .hm-chip[data-v="tarde"]');
    await expect(page.locator('#habitMomHoraWrap')).toBeHidden();
    await page.click('#modal-habit button:has-text("Guardar")');
    const h2 = await page.evaluate(() => S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas'));
    expect(h2.momento).toBe('tarde');
    expect('hora' in h2).toBe(false);
    // Cualquiera lo quita (campo ausente, vuelve a la card de siempre si era el único).
    await page.click('#vida-habits-wrap .icon-btn[title="Editar"]');
    await page.click('#habitMomChips .hm-chip[data-v=""]');
    await page.click('#modal-habit button:has-text("Guardar")');
    const h3 = await page.evaluate(() => S.habitTrackers.vida.find((x) => x.name === 'Tomar vitaminas'));
    expect('momento' in h3).toBe(false);
    await expect(hoyEl(page)).toBeHidden();
    if (SHOTS) {
      await page.click('#vida-habits-wrap .icon-btn[title="Editar"]');
      await page.click('#habitMomChips .hm-chip[data-v="hora"]'); await esperar(page);
      await page.locator('#modal-habit .modal').screenshot({ path: path.join(SHOTS, 'l9-editar-1280.png') });
      await page.setViewportSize({ width: 390, height: 844 }); await esperar(page);
      await page.locator('#modal-habit .modal').screenshot({ path: path.join(SHOTS, 'l9-editar-390.png') });
    }
  });

  test('390: la ventana de editar no genera scroll horizontal', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('.nav-btn[data-tab="vida"]');
    await page.click('#vida-habits-wrap button:has-text("+ Hábito")');
    await page.click('#habitMomChips .hm-chip[data-v="hora"]');
    await expect(page.locator('#habitMomHoraWrap')).toBeVisible();
    expect(await sinScrollH(page)).toBe(true);
    const caja = await page.evaluate(() => { const m = document.querySelector('#modal-habit .modal').getBoundingClientRect(); const c = document.querySelector('#habitMomChips').getBoundingClientRect(); return { mR: m.right, cR: c.right, w: window.innerWidth }; });
    expect(caja.cR).toBeLessThanOrEqual(caja.mR + 1);
    expect(caja.mR).toBeLessThanOrEqual(caja.w + 1);
  });

  test('los hábitos que se marcan solos con el sueño siguen marcándose solos (también con momento)', async ({ cmPage: page }) => {
    await page.click('.nav-btn[data-tab="vida"]');
    await fijar(page, 12, 0);
    const r = await page.evaluate(([hoy]) => {
      const h = { id: 'au1', name: 'Dormir bien', emoji: '', days: {}, momento: 'manana', auto: { type: 'sleep', metric: 'hours_min', horas: 7 } };
      S.habitTrackers.vida = [h];
      S.sleepLog = S.sleepLog || {};
      S.sleepLog[hoy] = { bedtime: '23:00', waketime: '07:00' };
      const cambio = _habitSleepSyncDia(h, hoy);
      renderHabitsCard('vida');
      return { cambio, est: h.days[hoy], marca: document.querySelector('#habit-hoy-vida .hh-row .hh-cb').textContent, auto: h.auto.type };
    }, [HOY]);
    expect(r.auto).toBe('sleep');
    expect(r.cambio).toBe(true);
    expect(r.est).toBe('done');
    expect(r.marca).toBe('✓');
    await expect(hoyEl(page).locator('.hh-row')).toHaveCount(1);
  });
});
