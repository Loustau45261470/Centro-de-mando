// Presupuesto · resumen: la dona es el MISMO anillo LED holográfico de Actividad (canvas, _vxAnillo) pero más chica; «Por categoría» muestra 6 (3 filas de dos);
// un plan simbólico ($1 = «prohibido») ya no da «6350000 %» sino el exceso en plata; y las dos tarjetas de la fila terminan sin huecos vacíos.
// Datos inventados solo en memoria.
// Fotos (opcional): PRES_DONA_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.PRES_DONA_SHOTS || '';
const HOY = '2026-12-15', MES = '2026-12';
// [id, nombre, ícono, color, real, plan]
const CATS = [
  ['super', 'Supermercado', '🛒', '#3DE8FF', 168000, 300000], ['casa', 'Casa y servicios', '🏠', '#8C7BFF', 240000, 260000],
  ['salidas', 'Salidas con amigos', '🍻', '#F5A623', 96000, 120000], ['salud', 'Salud y farmacia', '💊', '#FF6AD5', 62000, 50000],
  ['transp', 'Transporte', '🚌', '#5BE38F', 41000, 90000], ['masc', 'Comida para la mascota', '🐾', '#FF9F6A', 28000, 70000],
  ['ropa', 'Ropa y calzado', '👟', '#7EB6FF', 22000, 60000], ['regalos', 'Regalos de cumpleaños', '🎁', '#FFD166', 18500, 40000],
  ['chatarra', 'Comida chatarra', '🍟', '#FF5B5B', 63500, 1],   // plan $1 = «prohibido»: gastó 63.500
];
async function sembrar(page, cats = CATS, extra = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  await page.evaluate(({ hoy, mes, cats, extra }) => {
    window.getActiveDate = () => hoy;
    S.txnCategories = {}; S.txnCategoriesSeeded = true;
    cats.forEach(c => { S.txnCategories[c[0]] = { label: c[1], icon: c[2], color: c[3], section: null }; });
    _catMapCache = null; S.cards = []; S.cardCharges = []; S.cardPayments = []; S.moves = [];
    S.transactions = cats.map((c, i) => ({ id: 'g' + i, date: mes + '-' + String(2 + (i % 12)).padStart(2, '0'), name: 'Gasto ' + i, type: 'expense', amount: c[4], currency: 'ARS', accountId: '', category: c[0] }))
      .concat([{ id: 'i1', date: mes + '-03', name: 'Sueldo de prueba', type: 'income', amount: 900000, currency: 'ARS', accountId: '', category: 'salary' }]);
    S.budgets = { [mes]: { fixed: extra.fijo ? [{ id: 'f1', name: 'Alquiler de prueba', category: cats[0][0], unit: '', v1: 1, v2: 1, v3: 200000 }] : [], seasonal: [], reserved: cats.filter(c => c[5] > 0).map((c, i) => ({ id: 'r' + i, name: c[1], category: c[0], amount: c[5] })) } };
    budgetActiveMonth = null; budgetActiveYear = null;
    renderFinanzasTab();
  }, { hoy: HOY, mes: MES, cats, extra });
  await page.evaluate(() => window.CMAlinear && CMAlinear.run());
  await page.locator('#budget-summary-card').scrollIntoViewIfNeeded();   // a la vista: el motor de dibujo solo corre lo que se ve
}
const pintados = page => page.evaluate(() => { const c = document.getElementById('bsumCv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });
const estable = page => page.waitForFunction(() => typeof _vbCv !== 'undefined' && _vbCv.length === 1 && _vbCv[0].t > 3.2 && _vyCv.length === 1 && _vyCv[0].t > 3.2, null, { timeout: 15000 });
// Hueco sin contenido al pie de cada tarjeta: del borde de abajo del último botón al borde de abajo del interior (sin su relleno de 16 px).
const huecos = page => page.evaluate(() => {
  const m = (id, btn, cuerpo) => {
    const c = document.getElementById(id), b = c.querySelector(btn).getBoundingClientRect(), k = document.getElementById(cuerpo) || c, cs = getComputedStyle(k), r = k.getBoundingClientRect();
    return Math.round((r.bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth) - b.bottom) * 10) / 10;
  };
  return { pres: m('budget-summary-card', '.bsum-full', 'budgetSummaryBody'), act: m('activity-card', '#verHistorialBtn', 'activity-card'),
    hPres: Math.round(document.getElementById('budget-summary-card').getBoundingClientRect().height), hAct: Math.round(document.getElementById('activity-card').getBoundingClientRect().height) };
});
async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const a = await page.locator('#budget-summary-card').boundingBox(), b = await page.locator('#activity-card').boundingBox(), vp = page.viewportSize();
  if (vp.width < 700) { await page.locator('#budget-summary-card').screenshot({ path: path.join(SHOTS, `scratch-${nombre}-${vp.width}.png`) }); return; }
  const x = Math.min(a.x, b.x) - 8, y = Math.min(a.y, b.y) - 8;
  await page.screenshot({ path: path.join(SHOTS, `scratch-${nombre}-${vp.width}.png`), clip: { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x + 8, height: Math.max(a.y + a.height, b.y + b.height) - y + 8 } });
}

test.describe('Presupuesto · dona como la de Actividad', () => {
  test.use({ viewport: { width: 1280, height: 1100 } });

  test('la dona es un canvas dibujado (no el SVG de antes), a lo sumo 150 px, con el % en el centro', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    await expect(page.locator('#budgetSummaryBody svg.bsum-gauge')).toHaveCount(0);
    await expect(page.locator('#budgetSummaryBody .bsum-seg')).toHaveCount(0);
    const cv = page.locator('#budgetSummaryBody canvas#bsumCv');
    await expect(cv).toHaveCount(1);
    await expect.poll(() => pintados(page), { timeout: 8000 }).toBeGreaterThan(500);
    const w = (await page.locator('#budgetSummaryBody .bsum-ring').boundingBox()).width;
    expect(w).toBeGreaterThan(100); expect(w).toBeLessThanOrEqual(150.5);
    await expect(page.locator('#budgetSummaryBody .bsum-gauge-pct')).toHaveText('75%');   // 739.000 de 990.001
    await expect(page.locator('#budgetSummaryBody .bsum-gauge-sub')).toHaveText('usado');
    // las celdas encendidas son lo gastado del plan (75 % de 60)
    expect(await page.evaluate(() => _vbCv[0].lit)).toBe(45);
    await foto(page, 'pres-dona-app');
    expect(consoleErrors).toEqual([]);
  });

  test('«Por categoría» muestra 6 (tres filas de dos), de la que más pesa a la que menos', async ({ cmPage: page }) => {
    await sembrar(page);
    const cats = page.locator('#budgetSummaryBody .bsum-cat');
    await expect(cats).toHaveCount(6);
    const nombres = await cats.locator('.bsum-cat-name').allInnerTexts();
    expect(nombres[0]).toContain('Casa y servicios'); expect(nombres[1]).toContain('Supermercado');
    const filas = await cats.evaluateAll(els => new Set(els.map(e => Math.round(e.getBoundingClientRect().top))).size);
    expect(filas).toBe(3);
  });

  test('plan simbólico ($1): el exceso va en plata, no «6350000 %»; hasta 9,99 veces el plan sigue en %', async ({ cmPage: page }) => {
    await sembrar(page);
    const fila = n => page.locator('#budgetSummaryBody .bsum-cat', { hasText: n });
    const v = fila('Comida chatarra').locator('.bsum-cat-val');
    await expect(v).toHaveText('+$63 k');   // _vaMoneda(63.500 − 1)
    await expect(v).toHaveClass(/text-danger/);
    await expect(fila('Comida chatarra').locator('.bsum-cat-pas')).toHaveText('Te pasaste del plan');
    expect(await fila('Comida chatarra').getAttribute('title')).toContain('63.500');
    expect(await page.locator('#budgetSummaryBody').innerText()).not.toMatch(/\d{5,}\s?%/);
    // borde: 9,99 veces el plan sigue en % (999 %); un peso más y pasa a plata
    await sembrar(page, [['a', 'Prueba A', '🅰️', '#3DE8FF', 999, 100], ['b', 'Prueba B', '🅱️', '#8C7BFF', 1000, 100], ['c', 'Prueba C', '🅲', '#F5A623', 250, 100]]);
    await expect(fila('Prueba A').locator('.bsum-cat-val')).toHaveText('999 %');
    await expect(fila('Prueba B').locator('.bsum-cat-val')).toHaveText('+$900');
    await expect(fila('Prueba C').locator('.bsum-cat-val')).toHaveText('250 %');
  });

  test('pasar el mouse por un tramo muestra «categoría: monto · % del gasto»', async ({ cmPage: page }) => {
    await sembrar(page);
    await estable(page);
    const b = await page.locator('#bsumCv').boundingBox(), W = b.width, r = W * .44 * .86, a = 6 * Math.PI / 180;   // justo pasado el tope, sobre la banda de celdas
    await page.mouse.move(b.x + W / 2 + Math.sin(a) * r, b.y + W / 2 - Math.cos(a) * r);
    const tip = page.locator('#budgetSummaryBody .vx-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Casa y servicios');
    await expect(tip).toContainText(/% del gasto/);
    await page.mouse.move(b.x - 40, b.y - 40);
    await expect(tip).toBeHidden();
  });

  test('con más de 6 categorías: 5 + «Otras N categorías» en el anillo', async ({ cmPage: page }) => {
    const muchas = Array.from({ length: 9 }, (_, i) => ['k' + i, 'Rubro ' + i, '🔹', '#3DE8FF', 90000 - i * 7000, 50000]);
    await sembrar(page, muchas);
    await estable(page);
    const b = await page.locator('#bsumCv').boundingBox(), W = b.width, r = W * .44 * .86;
    // el último tramo encendido (a las 11 en punto) es el cubo «Otras»
    const a = -8 * Math.PI / 180;
    await page.mouse.move(b.x + W / 2 + Math.sin(a) * r, b.y + W / 2 - Math.cos(a) * r);
    await expect(page.locator('#budgetSummaryBody .vx-tip')).toContainText('Otras 4 categorías');
  });

  test('misma animación que Actividad; un repintado sin cambios no la reinicia, uno con cambios sí', async ({ cmPage: page }) => {
    await sembrar(page);
    await page.waitForFunction(() => _vbCv.length === 1 && _vyCv.length === 1);
    // las dos corren a la vez
    const t0 = await page.evaluate(() => [_vbCv[0].t, _vyCv[0].t]);
    await page.waitForTimeout(400);
    const t1 = await page.evaluate(() => [_vbCv[0].t, _vyCv[0].t]);
    expect(t1[0]).toBeGreaterThan(t0[0]); expect(t1[1]).toBeGreaterThan(t0[1]);
    await estable(page);
    await page.evaluate(() => renderBudgetSummary());   // mismo dato (cualquier guardado)
    expect(await page.evaluate(() => _vbCv[0].t)).toBeGreaterThanOrEqual(4);
    await page.evaluate(() => { window._spentMonth = () => 400000; renderBudgetSummary(); });   // dato distinto
    expect(await page.evaluate(() => _vbCv[0].t)).toBeLessThan(1);
  });

  test('cada anillo tiene su propio registro: limpiar uno no apaga a los otros, y Mínimo fijo sigue andando en el overlay', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, CATS, { fijo: true });
    await page.waitForFunction(() => _vbCv.length === 1 && _vyCv.length === 1);
    await page.evaluate(() => _vbLimpiar());
    expect(await page.evaluate(() => [_vbCv.length, _vyCv.length])).toEqual([0, 1]);
    await page.evaluate(() => renderBudgetSummary());
    expect(await page.evaluate(() => [_vbCv.length, _vyCv.length])).toEqual([1, 1]);
    await page.evaluate(() => openBudgetOverlay('presupuestos'));
    await page.evaluate(() => setBudgetSub('fijos'));
    await expect(page.locator('#ov-budget #vxFijo')).toBeVisible();
    await page.waitForFunction(() => _vxCv.length === 1 && _vxCv[0].t > 0.5);
    expect(await page.evaluate(() => [_vbCv.length, _vyCv.length, _vxCv.length])).toEqual([1, 1, 1]);
    const pint = await page.evaluate(() => { const c = document.getElementById('vxCv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });
    expect(pint).toBeGreaterThan(500);
    expect(consoleErrors).toEqual([]);
  });

  test('movimiento reducido: el anillo queda dibujado entero y quieto', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await sembrar(page);
    await expect.poll(() => pintados(page), { timeout: 8000 }).toBeGreaterThan(500);
    expect(await page.evaluate(() => _vbCv.map(o => o.t))).toEqual([99]);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => _vbCv.map(o => o.t))).toEqual([99]);
  });

  for (const w of [1280, 1440]) {
    test(`${w}px: ninguna de las dos tarjetas queda con un hueco vacío al pie (≤ 24 px)`, async ({ cmPage: page }) => {
      await page.setViewportSize({ width: w, height: 1100 });
      await sembrar(page);
      await page.waitForTimeout(900);
      await foto(page, 'pres-dona-mitad-animacion');   // las dos dibujándose a la vez
      await estable(page);
      const h = await huecos(page);
      console.log('HUECOS', w, JSON.stringify(h));
      expect(h.pres).toBeLessThanOrEqual(24); expect(h.act).toBeLessThanOrEqual(24);
      expect(Math.abs(h.hPres - h.hAct)).toBeLessThanOrEqual(1);   // y terminan a la par
      // lo que crece no deja huecos por dentro: «En qué se fue» llena su bloque
      const vy = await page.evaluate(() => { const dl = document.querySelector('#activity-card .vy').getBoundingClientRect(), wr = document.getElementById('txnChartWrap').getBoundingClientRect(); return { dl: dl.height, wr: wr.height }; });
      expect(vy.wr - vy.dl).toBeLessThanOrEqual(24);   // el bloque «En qué se fue» ocupa todo su espacio (solo queda el relleno de 10 px de la caja)
      await foto(page, 'pres-dona-par');
    });
  }

  test('con más de 6 categorías en Actividad (cuando la fila crece) tampoco quedan huecos', async ({ cmPage: page }) => {
    const muchas = Array.from({ length: 12 }, (_, i) => ['k' + i, 'Rubro ' + i, '🔹', '#3DE8FF', 90000 - i * 5000, 50000]);
    await sembrar(page, muchas);
    await page.waitForTimeout(1500);
    const h = await huecos(page);
    expect(h.pres).toBeLessThanOrEqual(24); expect(h.act).toBeLessThanOrEqual(24);
  });

  test.describe('celular', () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test('390 px: la dona entra, no hay scroll horizontal y todo se ve', async ({ cmPage: page, consoleErrors }) => {
      await sembrar(page);
      await page.locator('#budget-summary-card').scrollIntoViewIfNeeded();
      await expect.poll(() => pintados(page), { timeout: 8000 }).toBeGreaterThan(500);
      const m = await page.evaluate(() => {
        const r = document.querySelector('#budgetSummaryBody .bsum-ring').getBoundingClientRect(), c = document.getElementById('budget-summary-card').getBoundingClientRect();
        return { w: r.width, dentro: r.left >= c.left && r.right <= c.right, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, cards: document.querySelectorAll('#budgetSummaryBody .bsum-cat').length };
      });
      expect(m.w).toBeGreaterThan(100); expect(m.dentro).toBe(true); expect(m.sw).toBeLessThanOrEqual(m.cw); expect(m.cards).toBe(6);
      await foto(page, 'pres-dona-app');
      expect(consoleErrors).toEqual([]);
    });
  });
});
