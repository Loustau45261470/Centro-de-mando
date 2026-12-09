// «A la mañana» del cierre del día: tarjeta «Hoy DEBO» arriba de todo en Inicio (la pestaña Core) + aviso a las 07:15 (deadlines.js).
// Las DEBO son metas de HOY con debo:true (las crea el cierre de anoche, foco.js); la casilla tilda LA MISMA meta que Metas del día.
// Datos inventados; reloj simulado: viernes 4/12/2026 -> hoy es el 2026-12-05 y «anoche» es el registro del 2026-12-04. Hora de Argentina (-03:00).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const path = require('path');
const D = require(path.join(__dirname, '..', 'deadlines.js'));

const TZ = '-03:00', HOY = '2026-12-05', AYER = '2026-12-04';
const ms = (fecha, hora) => Date.parse(fecha + 'T' + hora + ':00' + TZ);

// ── Node puro: deadlines.js ───────────────────────────────────────────────
test.describe('deadlines.js: aviso «Hoy DEBO» a las 07:15', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });

  const meta = (id, text, extra) => Object.assign({ id, text, done: false, debo: true, time: null }, extra);
  const estado = (metas, dia) => ({ goals: { [dia || HOY]: metas } });
  const avisos = (s, now, extra) => D.dueAlerts(s, Object.assign({ now, tz: TZ }, extra)).filter((a) => a.key.startsWith('debo_'));

  test('avisa a las 07:15 con la clave del día, el texto de la maqueta y lead:true', () => {
    const s = estado([meta('a', 'Llamar al contador')]);
    const [a] = avisos(s, ms(HOY, '07:16'));
    expect(a.key).toBe('debo_' + HOY);
    expect(a.at).toBe(ms(HOY, '07:15'));
    expect(a.lead).toBe(true);
    expect(a.title).toBe('Centro de Mando');
    expect(a.body).toBe('Hoy DEBO: Llamar al contador.');
    // aparece también en collect(), que es lo que lee el cron Node (push-reminders.js)
    const it = D.collect(s, { now: ms(HOY, '07:16'), tz: TZ }).find((i) => i.kind === 'debo');
    expect(it.alerts.map((x) => x.key)).toEqual(['debo_' + HOY]);
    expect(it.tab).toBeUndefined();   // solo genera el aviso: no se cuela en la card de Recordatorios
  });

  test('texto: primera con su hora y «y N más» (solo cuentan las que faltan)', () => {
    const s = estado([meta('a', 'Estudiar el cap. 4', { time: '09:30' }), meta('b', 'Pagar la luz'), meta('c', 'Mandar el mail', { done: true }), meta('d', 'No DEBO', { debo: false })]);
    expect(avisos(s, ms(HOY, '07:16'))[0].body).toBe('Hoy DEBO: Estudiar el cap. 4 (09:30) y 1 más.');
    const dos = estado([meta('a', 'Uno'), meta('b', 'Dos'), meta('c', 'Tres')]);
    expect(avisos(dos, ms(HOY, '07:16'))[0].body).toBe('Hoy DEBO: Uno y 2 más.');
    // si la primera ya está hecha, la que encabeza es la siguiente sin hacer
    const hecha = estado([meta('a', 'Uno', { done: true }), meta('b', 'Dos', { time: '18:00' })]);
    expect(avisos(hecha, ms(HOY, '07:16'))[0].body).toBe('Hoy DEBO: Dos (18:00).');
  });

  test('hora 07:15 de Argentina aunque el servidor esté en UTC; el día es el de Argentina', () => {
    const s = estado([meta('a', 'Algo')]);
    const it = D.collect(s, { now: ms(HOY, '07:00'), tz: TZ }).find((i) => i.kind === 'debo');
    expect(it.time).toBe('07:15');
    expect(it.at).toBe(Date.UTC(2026, 11, 5, 10, 15));   // 07:15 -03:00 = 10:15 UTC
    // 23:30 del 4 en Argentina ya es el 5 en UTC: «hoy» sigue siendo el 4 y no toma las metas del 5
    expect(D.collect(s, { now: ms(AYER, '23:30'), tz: TZ }).some((i) => i.kind === 'debo')).toBe(false);
  });

  test('todas hechas, sin DEBO o DEBO de otro día: no avisa', () => {
    expect(avisos(estado([meta('a', 'Uno', { done: true }), meta('b', 'Dos', { done: true })]), ms(HOY, '07:16'))).toEqual([]);
    expect(avisos(estado([meta('a', 'Meta común', { debo: false })]), ms(HOY, '07:16'))).toEqual([]);
    expect(avisos({}, ms(HOY, '07:16'))).toEqual([]);
    expect(avisos(estado([meta('a', 'De ayer')], AYER), ms(HOY, '07:16'))).toEqual([]);
    expect(avisos(estado([meta('a', 'De mañana')], '2026-12-06'), ms(HOY, '07:16'))).toEqual([]);
    expect(avisos(estado([meta('a', '   ')]), ms(HOY, '07:16'))).toEqual([]);   // sin texto
  });

  test('ventana: antes de las 07:15 no; hasta 59 min tarde sí; a los 61 min no; ya avisado no', () => {
    const s = estado([meta('a', 'Algo')]);
    expect(avisos(s, ms(HOY, '07:14'))).toEqual([]);
    expect(avisos(s, ms(HOY, '07:15')).length).toBe(1);
    expect(avisos(s, ms(HOY, '08:14')).length).toBe(1);
    expect(avisos(s, ms(HOY, '08:16'))).toEqual([]);   // 61 min tarde
    expect(avisos(s, ms(HOY, '07:20'), { seen: { ['debo_' + HOY]: true } })).toEqual([]);
  });

  test('no toca los avisos existentes: una meta DEBO con hora sigue avisando como meta', () => {
    const s = estado([meta('a', 'Estudiar', { time: '09:30' })]);
    const todas = D.dueAlerts(s, { now: ms(HOY, '09:21'), tz: TZ });
    expect(todas.map((a) => a.key)).toEqual(['meta_a_' + HOY + '_10m']);
  });
});

// ── Navegador: tarjeta en Inicio ──────────────────────────────────────────
const reloj = (page) => page.clock.setFixedTime(new Date(2026, 11, 5, 7, 20));
const sembrar = (page, { debo = true, dicho = true } = {}) => page.evaluate(({ HOY, AYER, debo, dicho }) => {
  S.goals = { [HOY]: [{ id: 'm0', text: 'Leer 20 páginas', done: false, priority: 'mid', q: 'ni' }] };
  if (debo) S.goals[HOY].unshift(
    { id: 'd1', text: 'Estudiar el cap. 4', done: false, debo: true, time: '09:30', priority: 'high', q: 'ui' },
    { id: 'd2', text: 'Llamar <b>al</b> contador & cía', done: true, debo: true, time: null, priority: 'high', q: 'ui' },
    { id: 'd3', text: 'Pagar la luz', done: false, debo: true, time: null, priority: 'high', q: 'ui' });
  S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: ['11:00', '15:00', '19:00'] } };
  if (dicho) {
    S.foco.dias[AYER] = { atencion: 4, energia: 3, nota: '', repetir: ['Cap. 3 con el celular en otra pieza', 'Segunda cosa'], noRepetir: ['Videos después de entrenar', 'Otra'], debo: [] };
    S.foco.dias[HOY] = { atencion: 3, energia: 3, nota: '', repetir: ['NO debe verse: es de hoy'], noRepetir: ['NO debe verse: es de hoy'], debo: [] };
  }
  saveState(); renderJarvisCore();
}, { HOY, AYER, debo, dicho });
const recargar = async (page) => { await page.reload(); await waitForBoot(page); if (await page.locator('#login-user').isVisible({ timeout: 5000 }).catch(() => false)) await completeLoginOverlay(page); await reloj(page); };
const card = (page) => page.locator('#debo-hoy .dh-card.l');

test.describe('Inicio: tarjeta «Hoy DEBO»', () => {
  test('con DEBO y lo dicho anoche: contador, luces, lista con hora y primeras líneas de anoche', async ({ cmPage: page, consoleErrors }) => {
    await reloj(page); await sembrar(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('.dh-ch small')).toHaveText('1 de 3');
    await expect(card(page).locator('.dh-leds i')).toHaveCount(3);
    await expect(card(page).locator('.dh-leds i.on')).toHaveCount(1);
    await expect(card(page).locator('.dh-row')).toHaveCount(3);                 // las metas comunes no entran
    await expect(card(page).locator('.dh-row').nth(0).locator('.dh-t')).toHaveText('Estudiar el cap. 4');
    await expect(card(page).locator('.dh-row').nth(0).locator('.dh-h')).toHaveText('09:30');
    await expect(card(page).locator('.dh-row').nth(1)).toHaveClass(/ok/);
    await expect(card(page).locator('.dh-row').nth(1).locator('.dh-ck')).toBeChecked();
    await expect(page.locator('#debo-hoy .dh-said em.rep + span')).toHaveText('Cap. 3 con el celular en otra pieza');
    await expect(page.locator('#debo-hoy .dh-said em.nor + span')).toHaveText('Videos después de entrenar');
    await expect(page.locator('#debo-hoy .dh-said')).not.toContainText('NO debe verse');   // solo el registro de anoche
    // arriba de todo: antes que la arena de JARVIS
    const yCard = (await card(page).boundingBox()).y, yArena = (await page.locator('.jarvis-arena').boundingBox()).y;
    expect(yCard).toBeLessThan(yArena);
    expect(consoleErrors).toEqual([]);
  });

  test('casillas chicas y al final a la derecha de cada fila; nombres escapados', async ({ cmPage: page }) => {
    await reloj(page); await sembrar(page);
    const fila = card(page).locator('.dh-row').nth(1);
    const f = await fila.boundingBox(), c = await fila.locator('.dh-ck').boundingBox(), t = await fila.locator('.dh-t').boundingBox();
    expect(c.width).toBeLessThanOrEqual(20);
    expect(c.x).toBeGreaterThan(t.x + t.width - 1);        // a la derecha del texto
    expect(f.x + f.width - (c.x + c.width)).toBeLessThanOrEqual(2);   // pegada al borde derecho de la fila
    await expect(fila.locator('.dh-t')).toHaveText('Llamar <b>al</b> contador & cía');   // se ve el texto tal cual
    await expect(fila.locator('.dh-t b')).toHaveCount(0);                               // y no se interpretó como HTML
  });

  test('tildar en la tarjeta tilda la MISMA meta en Metas del día, cuenta, y sobrevive a una recarga real; destildar desde Metas del día vuelve a la tarjeta', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(120000);
    await reloj(page); await sembrar(page);
    await card(page).locator('.dh-row').nth(0).locator('.dh-ck').check();
    await expect(card(page).locator('.dh-ch small')).toHaveText('2 de 3');
    await expect(card(page).locator('.dh-leds i.on')).toHaveCount(2);
    await expect(card(page).locator('.dh-row').nth(0)).toHaveClass(/ok/);
    expect(await page.evaluate((h) => S.goals[h].find((g) => g.id === 'd1').done, HOY)).toBe(true);
    expect(await page.evaluate((h) => S.goals[h].length, HOY)).toBe(4);   // no duplicó nada
    // misma meta en Metas del día
    await page.click('.nav-btn[data-tab="vida"]');
    // Las hechas van plegadas al final de su cuadro (matriz con reloj): se abre el pliegue para verla.
    for (const f of await page.locator('#metasReadonlyBody .tl-dfold[aria-expanded="false"]').all()) await f.click();
    await expect(page.locator('#metasReadonlyBody .mrd-item.done', { hasText: 'Estudiar el cap. 4' })).toHaveCount(1);
    // recarga real
    await recargar(page);
    await expect(card(page).locator('.dh-ch small')).toHaveText('2 de 3');
    await expect(card(page).locator('.dh-row').nth(0).locator('.dh-ck')).toBeChecked();
    // y al revés: destildar en Metas del día se ve en la tarjeta
    await page.click('.nav-btn[data-tab="vida"]');
    for (const f of await page.locator('#metasReadonlyBody .tl-dfold[aria-expanded="false"]').all()) await f.click();
    await page.locator('#metasReadonlyBody .mrd-item', { hasText: 'Estudiar el cap. 4' }).locator('.mrd-check').click();
    await expect(page.locator('#metasReadonlyBody .mrd-item.done', { hasText: 'Estudiar el cap. 4' })).toHaveCount(0);
    await page.click('.nav-btn[data-tab="jarvis"]');
    await expect(card(page).locator('.dh-ch small')).toHaveText('1 de 3');
    await expect(card(page).locator('.dh-row').nth(0).locator('.dh-ck')).not.toBeChecked();
    expect(consoleErrors).toEqual([]);
  });

  test('sin DEBO hoy y sin nada dicho anoche: no hay tarjeta ni lugar vacío', async ({ cmPage: page }) => {
    await reloj(page); await sembrar(page, { debo: false, dicho: false });
    await expect(page.locator('#debo-hoy')).toBeHidden();
    await expect(page.locator('#debo-hoy .dh-card')).toHaveCount(0);
    expect((await page.locator('#debo-hoy').boundingBox())).toBeNull();
  });

  test('solo DEBO (sin nada dicho) o solo lo dicho (sin DEBO): se muestra solo lo que hay', async ({ cmPage: page }) => {
    await reloj(page);
    await sembrar(page, { debo: true, dicho: false });
    await expect(page.locator('#debo-hoy .dh-card')).toHaveCount(1);
    await expect(card(page)).toBeVisible();
    await sembrar(page, { debo: false, dicho: true });
    await expect(page.locator('#debo-hoy .dh-card')).toHaveCount(1);
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('#debo-hoy .dh-said')).toBeVisible();
  });
});
