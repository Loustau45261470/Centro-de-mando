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
    await expect(card.locator('#varaActSpark canvas')).toBeVisible();
    await expect.poll(async () => digitos(await card.locator('#txnSumExpense').innerText())).toBe('793000');
    await expect.poll(async () => digitos(await card.locator('#txnSumIncome').innerText())).toBe('1450000');
    await expect(card.locator('.fin-summary-stat .vt-led, .fin-summary-stat .vt-dv')).toHaveCount(3);
    await expect(card.locator('.vt-stk i').first()).toBeVisible();
    expect(await card.locator('.vt-cat').count()).toBeGreaterThan(0);
  });

  test('Gasto de cada día: un día excepcional no aplasta al resto y redibujar no deja el gráfico vacío', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    const tops = await cmPage.evaluate(() => [_varaTopDia([600000, 20000, 15000, 0]), _varaTopDia([100000, 80000, 0]), _varaTopDia([0, 0])]);
    expect(tops).toEqual([26000, 110000.00000000001, 1]);
    // varias vueltas de render + cambio de tamaño: el dibujo anterior no debe pisar al nuevo
    await cmPage.evaluate(() => { renderFinanzasTab(); renderFinanzasTab(); });
    await cmPage.setViewportSize({ width: 1100, height: 900 }); await cmPage.setViewportSize({ width: 1280, height: 900 });
    await cmPage.locator('#varaActSpark').scrollIntoViewIfNeeded();
    await expect.poll(() => cmPage.evaluate(() => { const c = document.querySelector('#varaActSpark canvas'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, Math.round(c.height * .5)).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; }), { timeout: 8000 }).toBeGreaterThan(200);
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

test.describe('Top 5 · fondo de ahorro por compra (wish.fundId)', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const sembrarFondos = (page) => page.evaluate(() => {
    S.purchaseFunds = [{ id: 'pf1', name: 'Fondo bici', emoji: '🚲', monthlyAmount: 100000, accountId: 'bco', condition: null, createdMonth: '2026-08' }];
    S.purchaseFundLog = { pf1: { '2026-10': { credited: 540000, met: true } } };
    S.purchaseFundSpends = [];
    renderWishTop5();
  });

  test('sin fundId se ve como hoy: lista de fondos para elegir y nada de barra', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage); await sembrarFondos(cmPage);
    const fila = cmPage.locator('#wishTop5Body .wt-item').first();
    await expect(fila.locator('.wt-fsel')).toHaveValue('');
    await expect(fila.locator('.wt-fbar')).toHaveCount(0);
  });

  test('elegir un fondo de la lista guarda fundId y muestra lo ahorrado contra el precio', async ({ cmPage }) => {
    await sembrar(cmPage); await conEstilos(cmPage); await sembrarFondos(cmPage);
    const fila = cmPage.locator('#wishTop5Body .wt-item').first();
    await fila.locator('.wt-fsel').selectOption('pf1');
    expect(await cmPage.evaluate(() => S.wishlist.find((w) => w.name === 'Bici de ruta').fundId)).toBe('pf1');
    await expect(fila.locator('.wt-fbar .vt-led')).toHaveCount(1);
    await expect(fila.locator('.wt-fsub')).toContainText('Fondo bici');
    await expect(fila.locator('.wt-fsub')).toContainText('40 %');   // 540.000 de 1.350.000
    await expect(cmPage.locator('#budget-summary-card')).toBeVisible();   // la card sigue en su lugar (el clic en la lista no la abrió)
    await expect(cmPage.locator('#ov-adquisicion.show, #ov-adq.show')).toHaveCount(0);
  });

  test('un fundId de un fondo borrado se ignora sin romper', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage); await conEstilos(cmPage); await sembrarFondos(cmPage);
    await cmPage.evaluate(() => { S.wishlist[0].fundId = 'fondo-que-ya-no-existe'; renderWishTop5(); });
    await expect(cmPage.locator('#wishTop5Body .wt-item').first().locator('.wt-fbar')).toHaveCount(0);
    await cmPage.locator('#wishTop5Body .wt-item').first().locator('.wt-fsel').selectOption('');
    expect(await cmPage.evaluate(() => 'fundId' in S.wishlist[0])).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Overlay de Presupuesto: Gastado · últimos 6 meses (variante A)', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('avisos con los números del cálculo actual y canvas con trazo', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage); await conEstilos(cmPage);
    await cmPage.evaluate(() => {
      // jun..nov: plan 1.000.000; gastado 920k, 1.110k, 960k, 1.030k, 930k (dos pasados: +110k y +30k) — diciembre = lo sembrado
      const ms = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'], g = [920000, 1110000, 960000, 1030000, 930000];
      ms.forEach((mk, i) => { S.budgets[mk] = { fixed: [], reserved: [{ id: 'p' + i, name: 'Plan', category: 'home', amount: 1000000 }] }; S.transactions.push({ id: 'h' + i, date: mk + '-10', name: 'Gasto', type: 'expense', amount: g[i], currency: 'ARS', accountId: 'bco', category: 'home' }); });
      openBudgetOverlay('presupuestos'); renderBudgetTrend();
    });
    const t = cmPage.locator('#bsum-trend-ov');
    await expect(t.locator('.vtr-tag.r')).toContainText('Te pasaste en 2 de 5 meses · +$140 k en total');
    await expect(t.locator('.vtr-tag.c')).toContainText('Diciembre en curso: 77 % al día 15 (el ritmo marca 48 %)');
    await expect(t.locator('canvas.vtr-canvas')).toBeVisible();
    await expect(t.locator('.bsum-tcol')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });
});
