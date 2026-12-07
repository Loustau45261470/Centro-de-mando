// K4 «Los cumpleaños del Fichero te avisan solos»: deadlines.js lee S.fichero[].nacimiento (solo lectura).
// Aviso 3 días antes (09:00, «Te quedan 3 días para el regalo.») y el mismo día (09:00, con la edad si se conoce); card de Vencimientos de Vida;
// tarjeta chica en Inicio el día del cumpleaños con una línea de la ficha. Datos inventados; hoy = sábado 5/12/2026, hora de Argentina (-03:00).
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const path = require('path');
const D = require(path.join(__dirname, '..', 'deadlines.js'));

const TZ = '-03:00';
const ms = (fecha, hora) => Date.parse(fecha + 'T' + hora + ':00' + TZ);
const persona = (id, nombre, nacimiento, extra) => Object.assign({ id, nombre, apellido: 'Prueba', nacimiento, trabajo: '', familia: '', pareja: '', mascotas: '', intereses: '' }, extra);
const avisos = (s, now) => D.dueAlerts(s, { now, tz: TZ }).filter((a) => a.key.startsWith('cumple_'));

test.describe('deadlines.js: cumpleaños del Fichero', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });

  test('faltan 3 días: aviso d3 a las 09:00 con su texto, su id y lead', () => {
    const s = { fichero: [persona('p1', 'Ana', '1990-12-08')] };
    expect(avisos(s, ms('2026-12-05', '08:59'))).toEqual([]);
    const [a] = avisos(s, ms('2026-12-05', '09:01'));
    expect(a).toMatchObject({ key: 'cumple_2026_p1_d3', title: 'Cumple Ana en 3 días', body: 'Te quedan 3 días para el regalo.', lead: true, url: '#cumple-p1' });
    expect(a.at).toBe(ms('2026-12-05', '09:00'));
    expect(avisos(s, ms('2026-12-05', '09:01'), { seen: {} }).length).toBe(1);
    expect(D.dueAlerts(s, { now: ms('2026-12-05', '09:01'), tz: TZ, seen: { cumple_2026_p1_d3: true } })).toEqual([]);
  });

  test('el día mismo: aviso d0 con la edad correcta a las 09:00', () => {
    const s = { fichero: [persona('p1', 'Ana', '1990-12-08')] };
    const [a] = avisos(s, ms('2026-12-08', '09:05'));
    expect(a).toMatchObject({ key: 'cumple_2026_p1_d0', title: 'Hoy cumple Ana · 36 años', lead: true });
    expect(a.at).toBe(ms('2026-12-08', '09:00'));
    // el mismo día ya no sale el d3
    expect(avisos(s, ms('2026-12-08', '09:05')).map((x) => x.key)).toEqual(['cumple_2026_p1_d0']);
    // cumple al cierre de año: el aviso de enero de la persona nacida un 3/1 sale con 3 días de anticipación el 31/12
    const e = { fichero: [persona('p2', 'Beto', '2000-01-03')] };
    expect(avisos(e, ms('2026-12-31', '09:01')).map((x) => x.key)).toEqual(['cumple_2027_p2_d3']);
  });

  test('sin año de nacimiento no hay edad (ni «0 años»)', () => {
    for (const nac of ['--12-08', '12-08', '0000-12-08']) {
      const s = { fichero: [persona('p1', 'Ana', nac)] };
      expect(avisos(s, ms('2026-12-08', '09:05'))[0].title).toBe('Hoy cumple Ana');
      expect(avisos(s, ms('2026-12-05', '09:05'))[0].title).toBe('Cumple Ana en 3 días');
    }
  });

  test('29/2 se toma como 28/2 en años no bisiestos y como 29/2 en bisiestos', () => {
    const s = { fichero: [persona('p1', 'Cami', '2000-02-29')] };
    expect(avisos(s, ms('2027-02-28', '09:05')).map((a) => [a.key, a.title])).toEqual([['cumple_2027_p1_d0', 'Hoy cumple Cami · 27 años']]);
    expect(avisos(s, ms('2027-02-25', '09:05')).map((a) => a.key)).toEqual(['cumple_2027_p1_d3']);
    expect(avisos(s, ms('2028-02-29', '09:05')).map((a) => [a.key, a.title])).toEqual([['cumple_2028_p1_d0', 'Hoy cumple Cami · 28 años']]);
    expect(avisos(s, ms('2028-02-28', '09:05'))).toEqual([]);   // en bisiesto el 28 no es su día
  });

  test('persona sin fecha, sin id, sin nombre o con fecha inválida no genera nada', () => {
    const s = { fichero: [persona('p1', 'Ana', ''), persona('p2', 'Beto', 'cualquier cosa'), persona('p3', 'Cris', '1990-13-40'), persona('', 'Dani', '1990-12-05'), persona('p5', '', '1990-12-05', { apellido: '' })] };
    expect(D.collect(s, { now: ms('2026-12-05', '09:05'), tz: TZ }).filter((i) => i.kind === 'cumple')).toEqual([]);
    expect(D.collect({}, { now: ms("2026-12-05", "09:05"), tz: TZ }).filter((i) => i.kind === "cumple").length).toBe(0);
  });

  test('el cron (require en Node) ve los mismos avisos, la card ve solo el d0 con tab vida y no se modifica el Fichero', () => {
    const f = [persona('p1', 'Ana', '1990-12-08', { intereses: 'Le gusta el té' })];
    const copia = JSON.stringify(f);
    const s = { fichero: f };
    const items = D.collect(s, { now: ms('2026-12-05', '10:00'), tz: TZ }).filter((i) => i.kind === 'cumple');
    expect(items.map((i) => i.id).sort()).toEqual(['cumple_2026_p1_d0', 'cumple_2026_p1_d3']);
    const d0 = items.find((i) => i.id.endsWith('_d0')), d3 = items.find((i) => i.id.endsWith('_d3'));
    expect(d0).toMatchObject({ tab: 'vida', icon: '🎂', kindLabel: 'Cumpleaños', title: 'Cumple Ana', sub: '36 años' });
    expect(d3.tab).toBeUndefined();
    expect(JSON.stringify(f)).toBe(copia);
    expect(D.cumplesDeHoy(s, '2026-12-08')).toEqual([{ id: 'p1', nombre: 'Ana', date: '2026-12-08', edad: 36, gusto: 'Le gusta el té' }]);
    expect(D.cumplesDeHoy(s, '2026-12-07')).toEqual([]);
  });
});

// ── Navegador ────────────────────────────────────────────────────────────
const reloj = (page, dia) => page.clock.setFixedTime(new Date(2026, 11, dia, 10, 0));
const sembrar = (page, fichero) => page.evaluate((fichero) => { S.fichero = fichero; saveState(); renderJarvisCore(); renderReminders('vida'); }, fichero);
const FICHA = [
  { id: 'p1', nombre: 'Juan', apellido: 'Prueba', nacimiento: '1990-12-08', trabajo: '', familia: '', pareja: '', mascotas: '', intereses: 'Le gusta el ajedrez\nY la pesca' },
  { id: 'p2', nombre: 'Lola <b>', apellido: 'Prueba', nacimiento: '--12-08', trabajo: '', familia: '', pareja: '', mascotas: '', intereses: '' },
];

test.describe('Cumpleaños en la app', () => {
  test('Vencimientos de Vida lista el cumpleaños con su cuenta regresiva y abre la ficha', async ({ cmPage: page, consoleErrors }, testInfo) => {
    await reloj(page, 5); await sembrar(page, FICHA);
    await page.click('.nav-btn[data-tab="vida"]'); await page.evaluate(() => openRemindersOverlay('vida'));
    const fila = page.locator('#reminders-wrap-vida .rem-item', { hasText: 'Cumple Juan' });
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText('Cumpleaños');
    await expect(fila).toContainText('36 años');
    await expect(page.locator('#reminders-wrap-vida .rem-item', { hasText: 'Cumple Lola <b>' })).toHaveCount(1);   // escapado, sin edad
    await expect(page.locator('#reminders-wrap-vida .rem-item', { hasText: 'Lola' })).not.toContainText(/\d+ años/);
    await expect(page.locator('#reminders-wrap-vida .rem-item', { hasText: 'en 3 días' })).toHaveCount(0);        // el d3 es solo aviso
    await fila.scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/vencimientos-' + testInfo.project.name + '.png' : testInfo.outputPath('v.png') });
    await fila.click();
    await expect(page.locator('#fp-f-nombre')).toHaveValue('Juan');
    expect(consoleErrors).toEqual([]);
  });

  test('el aviso con la app abierta (mensaje del SW) abre la ficha', async ({ cmPage: page }) => {
    await reloj(page, 5); await sembrar(page, FICHA);
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { tipo: 'abrir-destino', url: 'https://x.test/Centro-de-mando/#cumple-p1' } })));
    await expect(page.locator('#fp-f-nombre')).toHaveValue('Juan');
  });

  test('Inicio el día del cumpleaños: tarjeta con el dato de la ficha; sin dato, solo «Hoy cumple»; sin edad si no hay año', async ({ cmPage: page, consoleErrors }, testInfo) => {
    await reloj(page, 8); await sembrar(page, FICHA);
    const t = page.locator('#debo-hoy .dh-card.dh-cumple');
    await expect(t).toBeVisible();
    await expect(t.locator('.dh-cu')).toHaveCount(2);
    await expect(t.locator('.dh-cu').nth(0)).toContainText('Hoy cumple Juan');
    await expect(t.locator('.dh-cu').nth(0)).toContainText('36 años');
    await expect(t.locator('.dh-cu').nth(0)).toContainText('Le gusta el ajedrez');
    await expect(t.locator('.dh-cu').nth(0)).not.toContainText('Le gusta: Le gusta');   // sin repetir si la ficha ya lo dice
    await expect(t.locator('.dh-cu').nth(1)).toHaveText('🎂 Hoy cumple Lola <b>');   // sin edad, sin línea de gustos, escapado
    expect(await t.evaluate((e) => getComputedStyle(e).borderTopColor)).toBe('rgb(15, 185, 214)');   // --c-vida
    await page.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/inicio-' + testInfo.project.name + '.png' : testInfo.outputPath('i.png') });
    await reloj(page, 9); await page.evaluate(() => renderDeboHoy());
    await expect(page.locator('#debo-hoy .dh-cumple')).toHaveCount(0);   // al día siguiente no hay tarjeta
    expect(consoleErrors).toEqual([]);
  });

  test('a 390 px Inicio no tiene scroll horizontal con la tarjeta de cumpleaños', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await reloj(page, 8);
    await sembrar(page, [Object.assign({}, FICHA[0], { intereses: 'Le gusta un texto larguísimo ' + 'sinespacios'.repeat(12) })].concat(FICHA[1]));
    await expect(page.locator('#debo-hoy .dh-cumple')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
