// Fondos (maqueta aprobada T3): por fondo, anillo de LED, nombre + estado, tira de días del mes (o LED del mes), racha y próximo premio,
// acumulado con su trazo de 6 meses y los botones de siempre; total arriba con su LED; estado vacío. Datos inventados solo en memoria.
// Fotos (maqueta vs app): FONDOS_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.FONDOS_SHOTS || '';
const digitos = (t) => String(t).replace(/\D/g, '');
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const XSS = '<img src=x onerror="window.__xss=1">Curso';

// Día 15 del mes en curso. Fondo diario: $1.500/día, tope = 1.500 × días del mes + 5.000 (premios de 2.000 a los 5 días de racha y de 3.000 a los 12).
// Hábito cumplido los días 1-8 y 10-11 (10 días = 15.000, racha de 8 → cobra el premio de 2.000): ganado 17.000. Disponible: 10.000 acreditados − 4.000 gastados + 17.000 = 23.000.
// Fondo mensual: $25.000, meta 80 %: hábito 12 de 15 días = 80 % → «Cumpliendo 80%»; dos meses acreditados = 50.000.
// Fondo sin condición con nombre con código: 5.000.  Total = 78.000.
async function sembrar(page, { vacio = false } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  return page.evaluate(({ vacio, XSS }) => {
    const mk = _pfMonthKey(new Date()), hoy = `${mk}-15`, dim = _pfDaysInMonth(mk);
    const prev = _pfMonthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)), prev2 = _pfMonthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 2, 1));
    window.getActiveDate = () => hoy;
    const dias = (arr) => Object.fromEntries(arr.map((d) => [`${mk}-${String(d).padStart(2, '0')}`, 'done']));
    S.accounts = [{ id: 'bco', name: 'Banco', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' }];
    S.transactions = [];
    S.habitTrackers = S.habitTrackers || {};
    S.habitTrackers.salud = [{ id: 'h1', name: 'Pedalear', emoji: '🚴', days: dias([1, 2, 3, 4, 5, 6, 7, 8, 10, 11]) }];
    S.habitTrackers.conocimiento = [{ id: 'h2', name: 'Estudiar', emoji: '📖', days: dias([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) }];
    S.purchaseFunds = vacio ? [] : [
      { id: 'fa', name: 'Bici de prueba', emoji: '🚲', accountId: 'bco', monthlyAmount: 0, createdMonth: prev,
        condition: { type: 'diario', section: 'salud', habitId: 'h1', perDay: 1500, milestones: [{ days: 5, bonus: 2000 }, { days: 12, bonus: 3000 }] } },
      { id: 'fb', name: 'Viaje de prueba', emoji: '🏖️', accountId: 'bco', monthlyAmount: 25000, createdMonth: prev2,
        condition: { type: 'habito', section: 'conocimiento', habitId: 'h2', threshold: 80 } },
      { id: 'fc', name: XSS, emoji: '🪙', accountId: 'bco', monthlyAmount: 5000, createdMonth: prev, condition: null },
    ];
    S.purchaseFundLog = vacio ? {} : { fa: { [prev]: { credited: 10000, met: true } }, fb: { [prev]: { credited: 25000, met: true }, [prev2]: { credited: 25000, met: true } }, fc: { [prev]: { credited: 5000, met: true } } };
    S.purchaseFundSpends = vacio ? [] : [{ id: 's1', fundId: 'fa', date: `${prev}-20`, desc: 'Casco', amount: 4000 }];
    renderFinanzasTab();
    return { mk, dim, hoy };
  }, { vacio, XSS });
}
async function abrirFondos(page) {
  await page.evaluate(() => openBudgetOverlay());
  await page.locator('#ov-budget .plov-tab', { hasText: 'Fondos' }).click();
  await expect(page.locator('#bd-pane-fondos #fondos-card')).toBeVisible();
}
async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewportSize(), loc = page.locator('#fondos-card');
  const h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}

// Captura a mitad de animación (los LED y el trazo recién se están encendiendo)
async function fotoMitad(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(450);
  await page.locator('#fondos-card').screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}

test.describe('Fondos (maqueta T3)', () => {
  test('con datos: estructura, importes y estado de cada fondo', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { dim } = await sembrar(page);
    await abrirFondos(page);
    await fotoMitad(page, 'app-fondos-mitad');
    const lista = page.locator('#fundsList');
    await expect(lista.locator('.vf-row')).toHaveCount(3);
    await expect(page.locator('#fundsEmpty')).toBeHidden();
    // estructura de cada fila: anillo de 24 segmentos, emoji, tag, trazo de 6 meses y los tres botones
    for (const fila of await lista.locator('.vf-row').all()) {
      await expect(fila.locator('.vf-ring .s')).toHaveCount(24);
      await expect(fila.locator('.vf-emo')).toBeVisible();
      await expect(fila.locator('.vf-tag')).toBeVisible();
      await expect(fila.locator('.vf-msp .ln')).toHaveCount(1);
      await expect(fila.locator('.vf-acts button')).toHaveCount(3);
    }
    // fondo diario
    const a = lista.locator('.vf-row').nth(0), cap = 1500 * dim + 5000;
    await expect(a.locator('.vf-nm b')).toHaveText('Bici de prueba');
    await expect(a.locator('.vf-tag')).toContainText('Ganado:');
    expect(digitos(await a.locator('.vf-tag').innerText())).toBe('17000');
    await expect(a.locator('.vf-days i')).toHaveCount(dim);
    await expect(a.locator('.vf-days i.d')).toHaveCount(10);            // días cumplidos
    await expect(a.locator('.vf-days i.h')).toHaveCount(1);             // hoy, pendiente
    await expect(a.locator('.vf-days i.x')).toHaveCount(4);             // 9, 12, 13 y 14 sin cumplir
    await expect(a.locator('.vf-days i.f')).toHaveCount(dim - 15);      // lo que falta del mes
    await expect(a.locator('.vf-ring .s.on')).toHaveCount(Math.round(17000 / cap * 24));
    await expect(a.locator('.vf-ctr')).toContainText(`${Math.round(17000 / cap * 100)}`);
    await expect(a.locator('.vf-flame')).toContainText('0 días de racha');   // hoy 15 sin cumplir corta la racha
    await expect(a.locator('.vf-hito')).toContainText('Faltan 4 días para +');
    expect(digitos(await a.locator('.vf-hito').innerText())).toBe('43000');  // racha máxima 8 → el siguiente premio es a los 12
    expect(digitos(await a.locator('.vf-meta').innerText())).toContain('1500');
    await expect(a.locator('.vf-acc')).toHaveText(await page.evaluate(() => fmtMoney(23000, 'ARS')));
    // fondo mensual con meta del 80 %
    const b = lista.locator('.vf-row').nth(1);
    await expect(b.locator('.vf-tag')).toHaveText('Cumpliendo 80%');
    await expect(b.locator('.vf-ctr')).toContainText('80');
    await expect(b.locator('.vf-strip .vt-led i')).toHaveCount(30);
    await expect(b.locator('.vf-strip .vt-led i.on')).toHaveCount(24);
    await expect(b.locator('.vf-dlg')).toContainText('meta 80 %');
    await expect(b.locator('.vf-hito')).toContainText('2 de los últimos 2 meses acreditados');
    await expect(b.locator('.vf-acc')).toHaveText(await page.evaluate(() => fmtMoney(50000, 'ARS')));
    // fondo sin condición, con el nombre como texto y nunca como código
    const c = lista.locator('.vf-row').nth(2);
    await expect(c.locator('.vf-nm b')).toHaveText(XSS);
    await expect(c.locator('.vf-tag')).toHaveText('Sin condición');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(lista.locator('img[src="x"]')).toHaveCount(0);
    await expect(c.locator('.vf-acc')).toHaveText(await page.evaluate(() => fmtMoney(5000, 'ARS')));
    // total y «este mes»
    await expect(lista.locator('.vf-tot .vf-k')).toHaveText('Acumulado en 3 fondos');
    await expect(lista.locator('.vf-tot .vf-v')).toHaveText(await page.evaluate(() => fmtMoney(78000, 'ARS')));
    await expect(lista.locator('.vf-tot .vt-led i')).toHaveCount(40);
    await expect(lista.locator('.vf-tot .vf-s')).toContainText('Este mes ganaste');
    expect(digitos(await lista.locator('.vf-tot .vf-s').innerText())).toBe(digitos(await page.evaluate((cap) => fmtMoney(17000, 'ARS') + fmtMoney(cap, 'ARS'), cap)));
    expect(await page.locator('#fundsTotal').textContent()).toBe(await page.evaluate(() => fmtMoney(78000, 'ARS')));
    await foto(page, 'app-fondos');
    expect(consoleErrors).toEqual([]);
  });

  test('sin fondos: estado vacío con su botón, y el botón abre el alta', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, { vacio: true });
    await abrirFondos(page);
    await expect(page.locator('#fundsList .vf-row')).toHaveCount(0);
    const v = page.locator('#fundsEmpty');
    await expect(v).toBeVisible();
    await expect(v.locator('.vf-vacio b')).toHaveText('Todavía no tenés fondos');
    await foto(page, 'app-fondos-vacio');
    await v.getByRole('button', { name: '+ Primer fondo' }).click();
    await expect(page.locator('#modal-fund')).toHaveClass(/open|show/);
    await expect(page.locator('#fund-modal-title')).toHaveText('Nuevo fondo');
    expect(await page.locator('#fundsTotal').textContent()).toBe('$0');
    expect(consoleErrors).toEqual([]);
  });

  test('los botones de cada fondo siguen abriendo el detalle, la edición y el borrado', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrirFondos(page);
    const a = page.locator('#fundsList .vf-row').nth(0);
    await a.getByRole('button', { name: 'Detalle' }).click();
    await expect(page.locator('#modal-fund-detail')).toHaveClass(/open|show/);
    await expect(page.locator('#fundDetailBody')).toContainText('Bici de prueba');
    await page.evaluate(() => closeModal('modal-fund-detail'));
    await a.getByRole('button', { name: 'Editar Bici de prueba' }).click();
    await expect(page.locator('#modal-fund')).toHaveClass(/open|show/);
    await expect(page.locator('#fundName')).toHaveValue('Bici de prueba');
    await page.evaluate(() => closeModal('modal-fund'));
    page.once('dialog', (d) => d.dismiss());
    await a.getByRole('button', { name: 'Eliminar Bici de prueba' }).click();
    expect(await page.evaluate(() => S.purchaseFunds.length)).toBe(3);   // cancelar el aviso no borra
    page.once('dialog', (d) => d.accept());
    await a.getByRole('button', { name: 'Eliminar Bici de prueba' }).click();
    await expect(page.locator('#fundsList .vf-row')).toHaveCount(2);
    await page.locator('#fondos-card').getByRole('button', { name: '+ Fondo' }).click();
    await expect(page.locator('#fund-modal-title')).toHaveText('Nuevo fondo');
    expect(consoleErrors).toEqual([]);
  });

  test('celular 390 px: sin scroll horizontal y todo a la vista', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await abrirFondos(page);
    await fotoMitad(page, 'app-fondos-mitad');
    await expect(page.locator('#fundsList .vf-row')).toHaveCount(3);
    expect(await sinScrollH(page)).toBe(true);
    const caja = await page.locator('#fondos-card').boundingBox();
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(391);
    for (const fila of await page.locator('#fundsList .vf-row').all()) {
      const r = await fila.boundingBox();
      expect(r.x + r.width).toBeLessThanOrEqual(caja.x + caja.width + 1);
      await expect(fila.getByRole('button', { name: 'Detalle' })).toBeVisible();
    }
    await foto(page, 'app-fondos');
    expect(consoleErrors).toEqual([]);
  });

  test('con movimiento reducido no hay animaciones corriendo en la tarjeta', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrirFondos(page);
    const corriendo = await page.evaluate(() => document.getAnimations().filter((an) => an.effect && an.effect.target && an.effect.target.closest && an.effect.target.closest('#fondos-card') && an.playState === 'running').map((an) => (an.animationName || an.constructor.name) + ' ' + an.effect.target.className + ' ' + (an.effect.pseudoElement || '')));
    expect(corriendo).toEqual([]);
    await expect(page.locator('#fundsList .vf-msp .ln').first()).toHaveCSS('stroke-dashoffset', '0px');
  });
});
