// Finanzas · vara T2: las piezas nuevas aparecen, los números coinciden con los datos sembrados y a 390 px no hay scroll horizontal.
// Datos inventados solo en memoria (tests/support/vara-semilla.js). Mes de referencia: 15/12/2026.
'use strict';
const { test, expect } = require('./support/fixtures');
const { sembrar } = require('./support/vara-semilla');

const digitos = (t) => String(t).replace(/\D/g, '');
// Mientras index.html no enlaza finanzas-vara.css, se inyecta acá (con el <link> puesto no hace nada).
async function conEstilos(page) {
  const enlazado = await page.evaluate(() => !!document.querySelector('link[href*="finanzas-vara.css"]'));
  if (!enlazado) await page.addStyleTag({ path: 'finanzas-vara.css' });
}
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

test.describe('1280px', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('Presupuesto: anillo único, tres cifras con LED y categorías; números = datos sembrados', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    const body = cmPage.locator('#budgetSummaryBody');
    await expect(body.locator('svg.bsum-gauge .bsum-seg')).toHaveCount(48);
    await expect(body.locator('.bsum-seg.on').first()).toBeVisible();
    await expect(body.locator('.bsum-tick')).toHaveCount(1);
    await expect(body.locator('.bsum-gauge-pct')).toHaveText('77%');                     // (607.000 de movimientos + 186.000 de la compra con tarjeta) / 1.035.000
    await expect.poll(async () => digitos(await body.locator('.bsum-fig-num').innerText())).toBe('793000');      // gastado
    expect(digitos(await body.locator('.bsum-fig-num2').innerText())).toBe('1035000');    // presupuesto
    expect(digitos(await body.locator('.bsum-fig-num3').innerText())).toBe('242000');     // disponible
    await expect(body.locator('.bsum-fig .vt-led')).toHaveCount(3);
    expect(consoleErrors).toEqual([]);
  });

  test('Actividad: gasto de cada día, cifras con LED y «En qué se fue»', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    const card = cmPage.locator('#activity-card');
    await expect(card.locator('#varaActSpark svg')).toBeVisible();
    await expect.poll(async () => digitos(await card.locator('#txnSumExpense').innerText())).toBe('793000');
    await expect.poll(async () => digitos(await card.locator('#txnSumIncome').innerText())).toBe('1450000');
    await expect(card.locator('.fin-summary-stat .vt-led, .fin-summary-stat .vt-dv')).toHaveCount(3);
    await expect(card.locator('.vt-stk i').first()).toBeVisible();
    expect(await card.locator('.vt-cat').count()).toBeGreaterThan(0);
  });

  test('Presupuesto y Actividad: misma fila y misma altura', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    await cmPage.evaluate(() => window.CMAlinear && CMAlinear.run());
    await expect.poll(async () => cmPage.evaluate(() => {
      const a = document.getElementById('budget-summary-card').getBoundingClientRect(), b = document.getElementById('activity-card').getBoundingClientRect();
      return Math.abs(a.top - b.top) <= 3 && b.left > a.left;
    })).toBe(true);
  });

  test('Crédito: medidor por tarjeta, límite usado, próximo pago y cuotas', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    const c = cmPage.locator('#creditBody');
    await expect(c.locator('.cc-line')).toHaveCount(2);
    await expect(c.locator('.vcr-ring')).toHaveCount(2);
    await expect(c.locator('.vcr-tag').first()).toContainText(/Cierra/);
    expect(digitos(await c.locator('.cc-total-nums .cc-used').innerText())).toBe('1252000');   // límite usado
    expect(digitos(await c.locator('.cc-total-nums .cc-limit').innerText())).toBe('2300000');
    await expect(c.locator('#creditTotal .vt-led')).toHaveCount(1);
    await expect(c.locator('#ccProximoPago')).toBeVisible();
    await expect(c.locator('#ccProximoPago')).toContainText(/Próximo pago/);
    await expect(c.locator('#ccCuotasOpen')).toBeVisible();
  });

  test('Top 5: ordenado por puntaje y con rombos', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    const items = cmPage.locator('#wishTop5Body .wt-item');
    await expect(items).toHaveCount(3);
    await expect(items.first().locator('.wt-name')).toHaveText('Bici de ruta');
    await expect(items.first().locator('.wt-dot.on')).toHaveCount(5);
  });
});

test.describe('390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('sin scroll horizontal con las piezas nuevas', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    for (const sel of ['#budget-summary-card', '#activity-card', '#credit-card', '#wish-top5-card']) await expect(cmPage.locator(sel)).toBeVisible();
    expect(await sinScrollH(cmPage)).toBe(true);
  });
});
