// Tanda 7 · J9 «Cascada del patrimonio: de dónde salió la diferencia» — Finanzas → Patrimonio, debajo del gráfico de evolución.
// Reloj fijo: sábado 05/12/2026 11:00 → el último mes completo es Noviembre 2026 (registro de principio 31/10, de fin 30/11).
// Datos sembrados a mano; las cuentas esperadas están en los comentarios. Con T7J9_SHOTS=<carpeta> guarda capturas (390 o 1280 según el proyecto).
//
// CASO BASE (todo en pesos):                       principio 31/10                      fin 30/11
//   Cuenta «Banco» (bank)                          700.000                              780.000   (+200.000 ingreso −80.000 gasto −40.000 movido a Inversión)
//   Cuenta «Inversión» (invest)                    300.000                              365.000   (+40.000 movido desde Banco +25.000 rendimiento)
//   Crédito usado (compra con tarjeta 10/11)       0                                    50.000
//   Patrimonio = banco + inversión − crédito       1.000.000                            1.095.000
//   Escalones: Principio 1.000.000 · Ingresos +200.000 · Gastos −80.000 · Cuotas −50.000 · Rendimiento +25.000 · Fin 1.095.000
//   Ahorro propio = 200.000 − 80.000 − 50.000 = 70.000 · Rendimiento = (365.000 − 300.000) − 40.000 movidos = 25.000 · Variación 95.000 = 70.000 + 25.000 → cierra exacto.
//   Ruido que NO debe contar: gasto programado para diciembre (999), gasto de tarjeta materializado con cardChargeId (12.345), gasto del 30/10 (antes del registro de principio).
// CON RESTO: el registro de fin dice 1.100.000 → Sin explicar = 1.100.000 − 1.000.000 − 95.000 = +5.000.
// SIN PRINCIPIO: no hay registro de patrimonio antes del 1/11 → estado vacío, sin gráfico.
// SIN RENDIMIENTO: la cuenta de inversión no tiene saldo registrado el 31/10 (se creó en el mes) → no hay escalón Rendimiento y lo que mueve cae en «Sin explicar».
// CON DÓLARES: cuenta «Dólares» USD con 100 en los dos registros (el patrimonio de la app los suma como pesos: 1.000.100 y 1.095.100) → mismas cifras, aviso «solo en pesos».
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

test.describe.configure({ timeout: 90000 });
const SHOTS = process.env.T7J9_SHOTS || '';
const XSS = '<img src=x onerror=alert(1)>';
const fijar = page => page.clock.setFixedTime(new Date(2026, 11, 5, 11, 0, 0));
const sinScrollH = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const arrancado = page => expect.poll(() => page.evaluate(() => !!(S._libSeeded && S._libMigrated))).toBe(true);
async function foto(page, loc, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewportSize(), h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}
test.beforeEach(async ({ cmPage: page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name === 'chromium-mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  await fijar(page);
  await page.click('.nav-btn[data-tab="salud"]');   // arranca la biblioteca de ejercicios (S._libSeeded / S._libMigrated)
  await arrancado(page);
});

async function sembrar(page, o = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ finValor, sinPrincipio, sinSaldoInv, conUsd, nombreInv }) => {
    S.accounts = [
      { id: 'b', name: 'Banco', type: 'bank', balance: 780000, currency: 'ARS', icon: '🏦' },
      { id: 'i', name: nombreInv || 'Inversión', type: 'invest', balance: 365000, currency: 'ARS', icon: '📈' },
    ];
    if (conUsd) S.accounts.push({ id: 'u', name: 'Dólares', type: 'bank', balance: 100, currency: 'USD', icon: '💵' });
    const u = conUsd ? 100 : 0;
    S.cards = [{ id: 'k', name: 'Visa', limit: 900000, closeDay: 25, dueDay: 5, openingUsed: 0 }];
    S.cardCharges = [{ id: 'c1', cardId: 'k', date: '2026-11-10', amount: 50000, mode: 'now1', installments: 1, consumeMonths: 1, category: 'other', name: 'Compra' }];
    S.cardPayments = []; S.cardDues = [];
    S.moves = [{ id: 'm1', date: '2026-11-15', from: 'b', to: 'i', amount: 40000, note: '' }];
    const t = (id, date, type, amount, extra) => Object.assign({ id, date, name: id, type, amount, currency: 'ARS', accountId: 'b', category: 'other' }, extra || {});
    S.transactions = [
      t('in1', '2026-11-02', 'income', 200000), t('ga1', '2026-11-20', 'expense', 80000),
      t('pend', '2026-12-20', 'expense', 999, { pending: true }),                       // programado para diciembre: no cuenta en noviembre
      t('tarj', '2026-11-10', 'expense', 12345, { accountId: null, cardChargeId: 'c1' }),  // gasto de tarjeta: ya está en Cuotas
      t('vieja', '2026-10-30', 'expense', 7777),                                         // antes del registro de principio (31/10)
    ];
    S.nwHistory = sinPrincipio ? [{ date: '2026-11-30', value: finValor, c: 1 }]
      : [{ date: '2026-10-31', value: 1000000 + u, c: 1 }, { date: '2026-11-30', value: finValor + u, c: 1 }];
    const h = (date, id, balance) => ({ date, accountId: id, balance });
    S.accountHistory = [h('2026-10-31', 'b', 700000), h('2026-11-30', 'b', 780000), h('2026-11-30', 'i', 365000)];
    if (!sinSaldoInv) S.accountHistory.push(h('2026-10-31', 'i', 300000));
    if (conUsd) S.accountHistory.push(h('2026-10-31', 'u', 100), h('2026-11-30', 'u', 100));
    S.accountHistory.sort((a, b) => a.date.localeCompare(b.date));
    renderFinanzasTab();
  }, { finValor: 1095000, ...o });
  // 07/12: la cascada vive en la ventana «Variación del mes»; se abre como lo hace el usuario si hay renglón, si no por la función.
  const abrir = page.locator('#nwcAbrir');
  if (await abrir.isVisible()) await abrir.click(); else await page.evaluate(() => openCascadaOverlay());
  await expect(page.locator('#ov-cascada')).toHaveClass(/show/);
}
const esc = page => page.evaluate(() => CMCascada.mesPorDefecto({ hoy: getActiveDate(), cuentas: S.accounts, invIds: S.accounts.filter(a => a.type === 'invest').map(a => a.id), nwHistory: S.nwHistory, accountHistory: S.accountHistory, transactions: S.transactions, cardCharges: S.cardCharges, cards: S.cards, moves: S.moves }));
const pares = r => r.escalones.map(e => [e.id, e.v]);
const caja = page => page.locator('#nwCascada');

test.describe('J9 · Cascada del patrimonio', () => {
  test('en la tarjeta Patrimonio queda un solo renglón discreto; la cascada se abre en su ventana y al cerrar vuelve a esconderse', async ({ cmPage: page, consoleErrors }) => {
    await page.click('.nav-btn[data-tab="finanzas"]');
    await sembrar(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#ov-cascada')).not.toHaveClass(/show/);
    const tarjeta = page.locator('#tab-finanzas');
    await expect(page.locator('.fin-overlay-src #nwCascada')).toHaveCount(1);   // ya no está debajo del gráfico: espera escondida
    await expect(tarjeta.locator('.chart-wrap + #nwcAbrir')).toHaveCount(1);       // en su lugar, el renglón
    const fila = tarjeta.locator('#nwcAbrir');
    await expect(fila).toBeVisible();
    await expect(fila).toContainText('Noviembre');
    await expect(fila).toContainText('+ $95.000');
    await expect(fila).toContainText('¿De dónde salió?');
    expect((await fila.boundingBox()).height).toBeLessThan(48);             // un renglón, no un bloque
    if (SHOTS) { await fila.evaluate(e => e.scrollIntoView({ block: 'end' })); await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, `j9-fila-${page.viewportSize().width}.png`) }); }
    await fila.click();
    await expect(page.locator('#ov-cascada')).toHaveClass(/show/);
    await expect(page.locator('#ov-cascada .cm-ov-title')).toHaveText('Variación del mes');
    await expect(page.locator('#ov-cascada #nwcPlot svg rect.nwc-bar')).toHaveCount(6);
    await expect(page.locator('#ov-cascada .nwc-mas')).not.toHaveAttribute('open', '');   // las notas arrancan plegadas
    await page.keyboard.press('Escape');
    await expect(page.locator('#ov-cascada')).not.toHaveClass(/show/);
    await expect(page.locator('.fin-overlay-src #nwCascada')).toHaveCount(1);   // volvió a su lugar escondido
    expect(consoleErrors).toEqual([]);
  });

  test('caso base: la cascada cierra exacta (principio + escalones = fin, sin resto), con cada escalón en su monto', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    const r = await esc(page);
    expect(r.ok).toBe(true);
    expect(r.mk).toBe('2026-11');
    expect(pares(r)).toEqual([['ini', 1000000], ['ing', 200000], ['gas', -80000], ['cuo', -50000], ['rend', 25000], ['fin', 1095000]]);
    expect(r.resto).toBe(0);
    expect(r.variacion).toBe(95000);
    expect(r.ahorro).toBe(70000);
    expect(r.escalones.reduce((s, e) => (e.k === 't' ? (e.id === 'ini' ? e.v : s) : s + e.v), 0)).toBe(1095000);   // principio + deltas = fin
    // en pantalla
    await expect(caja(page).locator('.nwc-t')).toContainText('Noviembre 2026');
    await expect(caja(page).locator('#nwcPlot svg rect.nwc-bar')).toHaveCount(6);
    const etiquetas = await page.evaluate(() => [...document.querySelectorAll('#nwcPlot svg .nwc-nom')].map(n => n.textContent).join(' '));
    for (const n of ['Principio', 'Ingresos', 'Gastos', 'Cuotas', 'Rendimiento']) expect(etiquetas).toContain(n);
    await expect(caja(page).locator('.nwc-bar.nwb-u')).toHaveCount(0);   // sin resto: no hay «Sin explicar»
    await expect(caja(page).locator('#nwcPlot svg')).toHaveAttribute('aria-label', /Principio de mes \$1\.000\.000.*Ingresos \+ \$200\.000.*Gastos − \$80\.000.*Cuotas − \$50\.000.*Rendimiento \+ \$25\.000.*Fin de mes \$1\.095\.000/);
    // eje cortado dicho en pantalla, con un piso por debajo del valor más bajo (1.000.000) y mayor que cero
    const eje = await page.locator('#nwcEje').textContent();
    expect(eje).toMatch(/^El eje está cortado: las barras arrancan en \$[\d.]+, no en cero\.$/);
    const piso = +eje.match(/\$([\d.]+)/)[1].replace(/\./g, '');
    expect(piso).toBeGreaterThan(0); expect(piso).toBeLessThan(1000000);
    // tipo de cambio: no hay dato → no se dibuja y la pieza lo dice
    await expect(caja(page)).toContainText('Tipo de cambio no se muestra');
    await expect(caja(page)).toContainText('no tenés cuentas en dólares');
    await expect(caja(page).locator('#nwcPlot')).not.toContainText('Tipo de cambio');
    // KPIs
    await expect(caja(page).locator('.nwc-k')).toContainText('$1.095.000');
    await expect(caja(page).locator('.nwc-k')).toContainText('+ $95.000');
    await expect(caja(page).locator('.nwc-k')).toContainText('+9,5 %');
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, caja(page), 'j9-cascada');
    expect(consoleErrors, 'sin errores de consola').toEqual([]);
  });

  test('con resto: el registro de fin trae 5.000 que ningún escalón explica → «Sin explicar +5.000» a la vista, nada de ajuste escondido', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { finValor: 1100000 });
    const r = await esc(page);
    expect(r.ok).toBe(true);
    expect(r.resto).toBe(5000);
    expect(pares(r)).toEqual([['ini', 1000000], ['ing', 200000], ['gas', -80000], ['cuo', -50000], ['rend', 25000], ['resto', 5000], ['fin', 1100000]]);
    await expect(caja(page).locator('#nwcPlot svg rect.nwc-bar')).toHaveCount(7);
    await expect(caja(page).locator('#nwcPlot svg rect.nwb-u')).toHaveCount(1);
    expect(await page.evaluate(() => [...document.querySelectorAll('#nwcPlot svg .nwc-nom')].map(n => n.textContent).join(' '))).toContain('Sin explicar');
    await expect(caja(page).locator('.nwc-r', { hasText: 'Sin explicar' })).toContainText('+ $5.000');
    await expect(caja(page).locator('.nwc-ins')).toContainText('son ajustes de saldo');
    await expect(caja(page).locator('#nwcPlot svg')).toHaveAttribute('aria-label', /Sin explicar \+ \$5\.000/);
    await foto(page, caja(page), 'j9-cascada-resto');
    expect(consoleErrors).toEqual([]);
  });

  test('los porcentajes de ahorro propio, inversiones y sin explicar suman 100 aunque el redondeo dé 101', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { finValor: 1096500 });
    // variación 96.500 = ahorro 70.000 + rendimiento 25.000 + sin explicar 1.500.
    // Redondeo suelto: 72,54 → 73 · 25,91 → 26 · 1,55 → 2 = 101. La diferencia va a la parte más grande (ahorro): 72 · 26 · 2.
    const t = await caja(page).locator('.nwc-spl span').allTextContents();
    expect(t).toEqual(['Ahorro propio · 72 %', 'Inversiones · 26 %', 'Sin explicar · 2 %']);
    expect(consoleErrors).toEqual([]);
  });

  test('sin patrimonio de principio de mes: estado vacío que explica por qué, sin gráfico y sin números inventados', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { sinPrincipio: true });
    const r = await esc(page);
    expect(r.ok).toBe(false);
    await expect(caja(page).locator('#nwcVacio')).toContainText('No hay registros del patrimonio al principio y al final de Noviembre 2026');
    await expect(caja(page).locator('#nwcPlot')).toHaveCount(0);
    await expect(caja(page).locator('svg')).toHaveCount(0);
    await foto(page, caja(page), 'j9-vacio');
    expect(consoleErrors).toEqual([]);
  });

  test('cuenta de inversión sin saldo al principio: no se dibuja Rendimiento, la pieza dice por qué y lo que queda va a «Sin explicar»', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { sinSaldoInv: true });
    // ahorro propio 70.000; sin Rendimiento el resto es 95.000 − 70.000 = 25.000
    const r = await esc(page);
    expect(pares(r)).toEqual([['ini', 1000000], ['ing', 200000], ['gas', -80000], ['cuo', -50000], ['resto', 25000], ['fin', 1095000]]);
    expect(r.rend).toBeNull();
    await expect(caja(page)).toContainText('Rendimiento no se muestra');
    await expect(caja(page)).toContainText('«Inversión» no tiene saldo registrado');
    await expect(caja(page).locator('.nwc-ins')).toContainText('incluye lo que hicieron tus inversiones, que este mes no se pudo medir');
    expect(await page.evaluate(() => [...document.querySelectorAll('#nwcPlot svg .nwc-nom')].map(n => n.textContent).join(' '))).not.toContain('Rendimiento');
    expect(consoleErrors).toEqual([]);
  });

  test('con una cuenta en dólares: las cifras son solo en pesos (mismos escalones), hay aviso y no se inventa Tipo de cambio', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { conUsd: true });
    const r = await esc(page);
    expect(pares(r)).toEqual([['ini', 1000000], ['ing', 200000], ['gas', -80000], ['cuo', -50000], ['rend', 25000], ['fin', 1095000]]);
    await expect(caja(page)).toContainText('Esta cascada es solo en pesos');
    await expect(caja(page)).toContainText('la app no guarda la cotización del dólar');
    await expect(caja(page).locator('#nwcPlot svg rect.nwc-bar')).toHaveCount(6);
    expect(consoleErrors).toEqual([]);
  });

  test('un nombre de cuenta malicioso sale como texto (no se ejecuta ni crea elementos)', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, { sinSaldoInv: true, nombreInv: XSS });
    await expect(caja(page)).toContainText('Rendimiento no se muestra');
    await expect(caja(page)).toContainText(XSS);
    await expect(caja(page).locator('img')).toHaveCount(0);
    // sin chequear consola: la lista de cuentas de la app (fuera de esta pieza) pinta el nombre sin escapar y el <img src=x> pide un archivo que no existe
  });

  test('solo lectura: dibujar la cascada no modifica S (ni calcular)', async ({ cmPage: page }) => {
    await sembrar(page);
    const antes = await page.evaluate(() => JSON.stringify(S));
    const despues = await page.evaluate(() => { CMCascada.render(); CMCascada.render(); return JSON.stringify(S); });
    expect(despues).toBe(antes);
  });

  test('movimiento: las barras entran una vez; con «reducir movimiento» no animan; al redibujar sin cambios no se repite', async ({ cmPage: page }, testInfo) => {
    await sembrar(page);
    // todo dentro de la página en el mismo instante: otros dibujos de la sección no pueden interponerse
    const antes = await page.evaluate(() => {
      const cls = () => document.getElementById('nwcPlot').className, o = {};
      CMCascada.render(); o.igual = cls();                                     // mismos datos que el dibujo anterior: no vuelve a animar
      S.nwHistory[1].value += 1; CMCascada.render(); o.cambio = cls();         // datos distintos: entra de nuevo
      o.anim = getComputedStyle(document.querySelector('#nwcPlot .nwc-bar')).animationName;
      return o;
    });
    expect(antes.igual).not.toContain('nwc-anim');
    expect(antes.cambio).toContain('nwc-anim');
    expect(antes.anim).not.toBe('none');   // con movimiento normal, las barras animan
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducido = await page.evaluate(() => { S.nwHistory[1].value += 1; CMCascada.render(); return getComputedStyle(document.querySelector('#nwcPlot .nwc-bar')).animationName; });
    expect(reducido).toBe('none');
    // horizontal en celular (< 700 px de ancho de la card), vertical si entra
    const horiz = await caja(page).locator('#nwcPlot').evaluate(el => el.classList.contains('nwc-h'));
    const ancho = await caja(page).locator('#nwcPlot').evaluate(el => el.clientWidth);
    expect(horiz).toBe(ancho < 700);
    if (testInfo.project.name === 'chromium-mobile') expect(await sinScrollH(page)).toBe(true);
  });
});
