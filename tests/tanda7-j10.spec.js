// Tanda 7 · J10 «Semana de platos» (card de Salud, junto a la dieta). Solo lee S.comidas.
// Reloj fijo: martes 24/11/2026 11:20 → la semana es lunes 23 a domingo 29/11; la pasada, 16 a 22/11.
// Datos sembrados a mano; las cuentas esperadas están hechas aparte (comentadas en cada caso).
// Con T7J10_SHOTS=<carpeta> guarda capturas de la card (390 o 1280 según el proyecto).
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

test.describe.configure({ timeout: 90000 });
const SHOTS = process.env.T7J10_SHOTS || '';
const XSS = '<img src=x onerror=alert(1)>';
const FIJAR = page => page.clock.setFixedTime(new Date(2026, 10, 24, 11, 20, 0));

async function vista(page, testInfo) {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
}
async function foto(page, loc, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}
const sinScrollH = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const irSalud = page => page.click('.nav-btn[data-tab="salud"]');
const snapS = page => page.evaluate(() => JSON.stringify(S));
const card = page => page.locator('#t7j10-card');
const dia = (page, i) => page.locator(`#t7j10-wk .t7j-d[data-i="${i}"]`);

// Alimentos: Avena (sana), Pollo (sana), Pizza (no sana), Suplemento (sin clasificar), XSS (no sana), Flan (no sana, archivado).
// Registro (ok = «comí»; cant sola no cuenta):
//   Lun 23: desayuno Avena · almuerzo Pollo · merienda Avena + Flan (archivado) · cena Pollo + XSS
//   Mar 24 (hoy): desayuno Avena · almuerzo Pollo con ok:false y cant 150 · merienda Suplemento · cena nada
//   Mié 25 (futuro): desayuno Pizza (dato suelto: no debe contar)
//   Dom 22 (semana pasada): almuerzo Pizza
async function sembrar(page, { extra = null } = {}) {
  await page.evaluate(({ XSS, extra }) => {
    const al = (id, nombre, sana, comidas, archivado) => ({ id, nombre, unidad: 'g', ...(sana === undefined ? {} : { sana }), comidas, ...(archivado ? { archivado: true } : {}) });
    const ok = { ok: true, cant: null };
    S.comidas = {
      alimentos: [
        al('a1', 'Avena', true, ['desayuno', 'merienda']), al('a2', 'Pollo', true, ['almuerzo', 'cena']), al('a3', 'Pizza', false, ['almuerzo', 'cena']),
        al('a4', 'Suplemento', undefined, ['merienda']), al('a5', XSS, false, ['cena']), al('a6', 'Flan', false, ['merienda'], true),
      ],
      registro: {
        '2026-11-23': { desayuno: { a1: ok }, almuerzo: { a2: ok }, merienda: { a1: ok, a6: ok }, cena: { a2: ok, a5: ok } },
        '2026-11-24': { desayuno: { a1: ok }, almuerzo: { a2: { ok: false, cant: 150 } }, merienda: { a4: ok } },
        '2026-11-25': { desayuno: { a3: ok } },
        '2026-11-22': { almuerzo: { a3: ok } },
      },
    };
    if (extra === 'cena-mar') S.comidas.registro['2026-11-24'].cena = { a3: ok };   // Mar 24 cena Pizza → no tan sana
    saveState();
    T7J10.render();
  }, { XSS, extra });
}
// La app termina de armar sus bibliotecas de rutinas un instante después de arrancar (ajeno a esta pieza): se espera antes de fotografiar S.
const arrancado = page => expect.poll(() => page.evaluate(() => !!(S._libSeeded && S._libMigrated))).toBe(true);
const textoDe = loc => loc.innerText().then(t => t.replace(/\s+/g, ' ').trim());

test.describe('Tanda 7 · J10 Semana de platos', () => {
  test.beforeEach(async ({ cmPage: page }, testInfo) => { await vista(page, testInfo); await FIJAR(page); await irSalud(page); await arrancado(page); });

  test('está en Salud junto a la dieta y pinta siete platos de cuatro porciones con la semana de lunes a domingo', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    await expect(page.locator('#tab-salud #t7j10-card')).toBeVisible();
    await expect(card(page).locator('.card-title')).toContainText('Dieta');
    await expect(page.locator('#tab-salud .card-title', { hasText: 'Semana de platos' })).toHaveCount(0);   // 2026-12-07: la card se llama Dieta y es la única de dieta en Salud
    await card(page).locator('.t7j-abrir').click();
    await expect(page.locator('#ov-dieta.show #dieta-card')).toBeVisible();   // «Abrir registro de comida →» abre el registro de siempre
    await page.evaluate(() => CMOverlay.close('ov-dieta'));
    await expect(card(page).locator('.t7j-rango')).toHaveText('23 – 29 nov');
    await expect(page.locator('#t7j10-wk .t7j-d')).toHaveCount(7);
    await expect(page.locator('#t7j10-wk .t7j-arc')).toHaveCount(28);   // 7 días × 4 comidas (las que tiene la app; el prototipo traía una quinta, «colación», que acá no existe)
    // Estados por día (desayuno, almuerzo, merienda, cena): s sana · n no tan sana · u sin clasificar · x sin registrar
    //   Lun: Avena=s, Pollo=s, Avena+Flan=n (un no sano alcanza), Pollo+XSS=n → ssnn · Mar: s, x (150 g sin «comí»), u (Suplemento), x → sxux
    //   Mié: es futuro → xxxx aunque tenga Pizza cargada · resto sin registro
    const est = await page.locator('#t7j10-wk .t7j-d').evaluateAll(bs => bs.map(b => b.dataset.est));
    expect(est).toEqual(['ssnn', 'sxux', 'xxxx', 'xxxx', 'xxxx', 'xxxx', 'xxxx']);
    // Número del centro = sanas / clasificadas: Lun 2/4, Mar 1/1 (el sin clasificar no entra), el resto sin dato
    await expect(dia(page, 0).locator('.t7j-ct')).toHaveText('2/4');
    await expect(dia(page, 1).locator('.t7j-ct')).toHaveText('1/1');
    for (const i of [2, 3, 4, 5, 6]) await expect(dia(page, i).locator('.t7j-ct')).toHaveText('—');
    // Porciones encendidas en la semana: sanas 3 (Lun 2 + Mar 1), «no tan sana» 2, sin clasificar 1
    await expect(page.locator('#t7j10-wk .t7j-arc.s')).toHaveCount(3);
    await expect(page.locator('#t7j10-wk .t7j-arc.n')).toHaveCount(2);
    await expect(page.locator('#t7j10-wk .t7j-arc.u')).toHaveCount(1);
    // Hoy marcado y seleccionado; el futuro apagado; la semana empieza en lunes
    await expect(dia(page, 1)).toHaveClass(/hoy/);
    await expect(dia(page, 1)).toHaveClass(/sel/);
    await expect(dia(page, 2)).toHaveClass(/fut/);
    await expect(dia(page, 3)).toHaveClass(/fut/);
    await expect(dia(page, 0)).not.toHaveClass(/fut/);
    await expect(dia(page, 0).locator('.t7j-dl')).toHaveText('L23');
    await expect(dia(page, 6).locator('.t7j-dl')).toHaveText('D29');
    // KPIs a mano: sanas 3 (2+1) de 5 clasificadas (3 sanas + 2 no tan sanas); registradas 6 (5 + 1 sin clasificar)
    await expect(page.locator('#t7j10-k .t7b-big')).toHaveText('3 de 5 clasificadas');
    await expect(page.locator('#t7j10-k')).toContainText('6 comidas registradas');
    // Lectura: no tan sana solo merienda (Lun) y cena (Lun) → empate; mejor día: lunes con 2 sanas de 4 registradas; 1 comida sin clasificar
    expect(await textoDe(page.locator('#t7j10-k .t7j-lec'))).toBe('La que más se te escapa: merienda y cena (1 vez no tan sana cada una). Mejor día: lunes, 2 de 4 registradas sanas. 1 comida tiene alimentos sin clasificar: no cuentan ni como sanas ni como no sanas.');
    await foto(page, card(page), 'j10-esta');
    expect(await sinScrollH(page)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('el día de hoy muestra cada comida: lo sin «comí» o sin nada es «sin registrar» y no cuenta como sano ni como no sano', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    const filas = page.locator('#t7j10-det .t7j-ml > div');
    await expect(filas).toHaveCount(4);
    await expect(filas.nth(0)).toHaveText(/Desayuno\s*Avena\s*SANA/);
    await expect(filas.nth(1)).toHaveText(/Almuerzo\s*SIN REGISTRAR/);   // Pollo con 150 g pero sin «comí»: no hay comida registrada y no aparece el nombre
    await expect(filas.nth(2)).toHaveText(/Merienda\s*Suplemento\s*SIN CLASIFICAR/);
    await expect(filas.nth(3)).toHaveText(/Cena\s*SIN REGISTRAR/);
    expect(await page.locator('#t7j10-det .t7j-hint').innerText()).toContain('Martes 24');
    expect(consoleErrors).toEqual([]);
  });

  test('tocar un día cambia el detalle; los nombres se escapan; un día futuro dice que todavía no llegó; tocar de nuevo lo suelta', async ({ cmPage: page, consoleErrors }) => {
    let alerta = false; page.on('dialog', d => { alerta = true; d.dismiss(); });
    await sembrar(page);
    await dia(page, 0).click();
    await expect(dia(page, 0)).toHaveClass(/sel/);
    await expect(dia(page, 1)).not.toHaveClass(/sel/);
    const filas = page.locator('#t7j10-det .t7j-ml > div');
    await expect(filas.nth(0)).toHaveText(/Desayuno\s*Avena\s*SANA/);
    await expect(filas.nth(1)).toHaveText(/Almuerzo\s*Pollo\s*SANA/);
    await expect(filas.nth(2)).toHaveText(/Merienda\s*Avena, Flan\s*NO TAN SANA/);   // Flan está archivado y igual cuenta: archivar no reescribe el historial
    await expect(filas.nth(3)).toContainText(`Pollo, ${XSS}`);
    await expect(filas.nth(3)).toContainText('NO TAN SANA');
    await expect(card(page).locator('img')).toHaveCount(0);
    expect(alerta).toBe(false);
    await dia(page, 2).click();   // miércoles: futuro
    await expect(page.locator('#t7j10-det')).toHaveText('Miércoles 25 · este día todavía no llegó.');
    await expect(filas).toHaveCount(0);
    await dia(page, 2).click();   // otra vez: se suelta
    await expect(page.locator('#t7j10-det')).toContainText('Esta semana · 23 – 29 nov. Tocá un día para ver sus comidas.');
    await expect(card(page).locator('.t7j-d.sel')).toHaveCount(0);
    await dia(page, 5).click();   // sábado 28: también futuro
    await expect(page.locator('#t7j10-det')).toHaveText('Sábado 28 · este día todavía no llegó.');
    expect(consoleErrors).toEqual([]);
  });

  test('con una sola comida que más falla, la lectura la nombra con su cuenta', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { extra: 'cena-mar' });
    // Se suma Mar 24 cena = Pizza → no tan sana. Estados: Lun ssnn, Mar sxun.
    // «No tan sana» por comida: desayuno 0, almuerzo 0, merienda 1 (Lun), cena 2 (Lun y Mar) → gana la cena con 2 veces.
    // Totales: sanas 3 (Lun 2 + Mar 1), no tan sanas 3 (Lun 2 + Mar 1), sin clasificar 1 → «3 de 6»; registradas 7.
    expect(await page.locator('#t7j10-wk .t7j-d').evaluateAll(bs => bs.slice(0, 2).map(b => b.dataset.est))).toEqual(['ssnn', 'sxun']);
    await expect(page.locator('#t7j10-k .t7b-big')).toHaveText('3 de 6 clasificadas');
    await expect(page.locator('#t7j10-k')).toContainText('7 comidas registradas');
    expect(await textoDe(page.locator('#t7j10-k .t7j-lec'))).toBe('La que más se te escapa: cena (2 veces no tan sana). Mejor día: lunes, 2 de 4 registradas sanas. 1 comida tiene alimentos sin clasificar: no cuentan ni como sanas ni como no sanas.');
    expect(consoleErrors).toEqual([]);
  });

  test('«Pasada» muestra la semana 16 a 22 sin día de hoy ni futuros, y «Esta» vuelve a seleccionar hoy', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    await card(page).locator('.t7b-tabs button', { hasText: 'Pasada' }).click();
    await expect(card(page).locator('.t7j-rango')).toHaveText('16 – 22 nov');
    await expect(card(page).locator('.t7j-d.hoy')).toHaveCount(0);
    await expect(card(page).locator('.t7j-d.fut')).toHaveCount(0);
    await expect(card(page).locator('.t7j-d.sel')).toHaveCount(0);
    // Solo el domingo 22: almuerzo con Pizza → no tan sana: estados xnxx → 0 sanas de 1 clasificada; registradas 1
    const est = await page.locator('#t7j10-wk .t7j-d').evaluateAll(bs => bs.map(b => b.dataset.est));
    expect(est).toEqual([...Array(6).fill('xxxx'), 'xnxx']);
    await expect(page.locator('#t7j10-k .t7b-big')).toHaveText('0 de 1 clasificadas');
    expect(await textoDe(page.locator('#t7j10-k .t7j-lec'))).toBe('La que más se te escapa: almuerzo (1 vez no tan sana).');
    await expect(page.locator('#t7j10-det')).toContainText('Semana pasada · 16 – 22 nov. Tocá un día para ver sus comidas.');
    await dia(page, 5).click();   // sábado 21: pasó y no hay nada → cuatro «sin registrar» (no es sano ni no sano)
    await expect(page.locator('#t7j10-det .t7j-chip')).toHaveText(['SIN REGISTRAR', 'SIN REGISTRAR', 'SIN REGISTRAR', 'SIN REGISTRAR']);
    await dia(page, 6).click();
    await expect(page.locator('#t7j10-det .t7j-ml > div').nth(1)).toHaveText(/Almuerzo\s*Pizza\s*NO TAN SANA/);
    await foto(page, card(page), 'j10-pasada');
    await card(page).locator('.t7b-tabs button', { hasText: 'Esta' }).click();
    await expect(card(page).locator('.t7j-rango')).toHaveText('23 – 29 nov');
    await expect(dia(page, 1)).toHaveClass(/sel/);
    expect(consoleErrors).toEqual([]);
  });

  test('estado vacío: sin alimentos ni registro lo dice en pantalla, todo queda «sin registrar» y no se crea nada en S', async ({ cmPage: page, consoleErrors }) => {
    await page.evaluate(() => { delete S.comidas; });
    const antes = await snapS(page);
    await page.evaluate(() => T7J10.render());
    expect(await snapS(page)).toBe(antes);
    expect(await page.evaluate(() => 'comidas' in S)).toBe(false);   // ni siquiera la clave
    await expect(card(page).locator('.t7b-vacio')).toHaveText('Todavía no cargaste alimentos: armá tu biblioteca desde el registro de comida.');
    await expect(page.locator('#t7j10-k')).toContainText('Sin comidas registradas esta semana. Se cargan desde el registro de comida.');
    await expect(page.locator('#t7j10-k .t7b-big')).toHaveText('—');
    const est = await page.locator('#t7j10-wk .t7j-d').evaluateAll(bs => bs.map(b => b.dataset.est));
    expect(est).toEqual(Array(7).fill('xxxx'));
    await expect(page.locator('#t7j10-wk .t7j-arc.s, #t7j10-wk .t7j-arc.n, #t7j10-wk .t7j-arc.u')).toHaveCount(0);
    // con alimentos pero sin registro: ya no dice que faltan alimentos, pero sigue sin contar nada
    await page.evaluate(() => { S.comidas = { alimentos: [{ id: 'z', nombre: 'Arroz', unidad: 'g', sana: true, comidas: ['almuerzo'] }], registro: {} }; T7J10.render(); });
    await expect(card(page).locator('.t7b-vacio')).toHaveCount(0);
    await expect(page.locator('#t7j10-k .t7b-big')).toHaveText('—');
    expect(consoleErrors).toEqual([]);
  });

  test('solo lectura: abrir la pieza, cambiar de día y de semana no modifica S', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    const antes = await snapS(page);
    await dia(page, 0).click(); await dia(page, 2).click(); await dia(page, 2).click(); await dia(page, 5).click();
    await card(page).locator('.t7b-tabs button', { hasText: 'Pasada' }).click();
    await dia(page, 6).click();
    await card(page).locator('.t7b-tabs button', { hasText: 'Esta' }).click();
    await page.evaluate(() => { T7J10.render(); renderDietaResumen(); });
    expect(await snapS(page)).toBe(antes);
    expect(consoleErrors).toEqual([]);
  });

  test('respeta «reducir movimiento»: sin animación al cambiar de semana; con movimiento normal sí entra', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    await card(page).locator('.t7b-tabs button', { hasText: 'Pasada' }).click();
    await expect(card(page)).toHaveClass(/t7j-play/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await card(page).locator('.t7b-tabs button', { hasText: 'Esta' }).click();
    await expect(card(page).locator('.t7j-d').first()).toBeVisible();
    await expect(card(page)).not.toHaveClass(/t7j-play/);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#t7j10-wk .t7j-arc')).animationName)).toBe('none');
    expect(consoleErrors).toEqual([]);
  });

  test('no se desborda en 390 px ni en 1280 px y cada día se puede tocar con el dedo', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    await dia(page, 0).click();
    expect(await sinScrollH(page)).toBe(true);
    const caja = await dia(page, 3).boundingBox();
    expect(caja.width).toBeGreaterThanOrEqual(36);   // 390 px: siete columnas en la card
    expect(caja.height).toBeGreaterThanOrEqual(44);
    const cb = await card(page).boundingBox();
    expect(cb.x + cb.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
    await foto(page, card(page), 'j10-lun');
    expect(consoleErrors).toEqual([]);
  });
});
