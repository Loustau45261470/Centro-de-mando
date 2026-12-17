// Actividad (maqueta aprobada T6, variante A con la lista de B): tres cifras con LED y barra divergente, dona LED holográfica con el reparto del gasto
// por categoría y la lista al lado (ícono con luz, LED de peso, monto y %; «Otras N categorías» se despliega). Datos inventados solo en memoria.
// Los números esperados están capturados del código de HEAD (antes de este cambio) con esta misma semilla: la tarjeta tiene que dar los mismos.
// Fotos (maqueta vs app): ACT_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.ACT_SHOTS || '';
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const XSS = '<img src=x onerror="window.__xss=1">Curso';
const XSS_ICO = '<b onmouseover="window.__xss=2">i</b>';

// Gasto por categoría de HEAD (títulos de la barra apilada de antes: nombre + monto exacto, neto de reintegros). Solo pesos: el gasto en dólares (20) no se suma (antes se sumaba crudo a los pesos).
const HEAD_FILAS = ['🏋️ Deporte / Gym: ARS 240.000', '🥩 Alimentación Sana: ARS 150.000', '💧 Hidratación Limpia: ARS 96.000', '🍟 Comida Chatarra: ARS 62.000', '⚕️ Salud: ARS 41.000'];
const HEAD_OTRAS = ['💑 Novia: ARS 28.000', '🐱 Mascota: ARS 12.900', '👩 Mamá: ARS 5.200'];
const HEAD_PCT = ['38 %', '24 %', '15 %', '10 %', '6 %', '7 %'];   // sobre 635.100; «Otras 3» = 46.100
const HEAD_CIFRAS = { ing: '+ARS 1.650.000', gas: '-ARS 635.100', bal: '+ARS 1.014.900' };

const gasto = (id, dia, amount, category, extra = {}) => ({ id, date: `2026-12-${dia}`, name: id, type: 'expense', amount, currency: 'ARS', category, ...extra });
const SEMILLA = (cs) => [
  { id: 'i1', date: '2026-12-01', name: 'Sueldo', type: 'income', amount: 1450000, currency: 'ARS', category: 'salary' },
  { id: 'i2', date: '2026-12-09', name: 'Trabajo suelto', type: 'income', amount: 200000, currency: 'ARS', category: 'salary' },
  gasto('e0', '02', 240000, cs[0]), gasto('e1', '03', 168000, cs[1]), gasto('e2', '04', 96000, cs[2]), gasto('e3', '05', 62000, cs[3]),
  gasto('e3u', '05', 20, cs[3], { currency: 'USD' }), gasto('e4', '06', 41000, cs[4]), gasto('e5', '07', 28000, cs[5]), gasto('e6', '08', 12900, cs[6]), gasto('e7', '10', 5200, cs[7]),
  { id: 'rf1', date: '2026-12-04', name: 'Reintegro', type: 'income', amount: 18000, currency: 'ARS', category: '', refundOf: 'e1' },
];

async function sembrar(page, armar) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  const cs = await page.evaluate(() => { ensureTxnCategories(); return BUDGET_EXPENSE_CATS.slice(0, 8); });
  const tx = armar ? armar(cs) : SEMILLA(cs);
  // Para las fotos: cada categoría con su color (las de fábrica comparten color por sección y la dona saldría casi de uno solo). Los números no cambian.
  const paleta = SHOTS ? ['#8C7BFF', '#3DE8FF', '#F5A623', '#FF6AD5', '#5BE38F', '#FF9F6A', '#7EB6FF', '#FFD166'] : null;
  await page.evaluate(({ tx, cs, paleta }) => {
    window.getActiveDate = () => '2026-12-15';
    if (paleta) { cs.forEach((k, i) => { S.txnCategories[k].color = paleta[i]; }); _invalidateCatCache(); }
    S.transactions = tx; txnActiveMonth = '2026-12'; renderFinanzasTab();
  }, { tx, cs, paleta });
  return cs;
}
// Estado final: la dona ya encendió todo (t > 3 s en el motor de dibujo). El motor solo corre con la dona a la vista, por eso primero se la trae a pantalla.
const finalizado = async (page) => { await page.locator('#vyCv').scrollIntoViewIfNeeded(); await page.waitForFunction(() => typeof _vyCv !== 'undefined' && _vyCv.length === 1 && _vyCv[0].t > 3.2, null, { timeout: 15000 }); };
const pintado = (page) => page.evaluate(() => { const c = document.getElementById('vyCv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; });
const titulos = (page, sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('title')));

async function foto(page, nombre, { mitad = false } = {}) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  if (mitad) await page.waitForTimeout(450); else if (!nombre.includes('vacio')) await finalizado(page);
  await page.mouse.move(0, 0);   // el mouse quieto sobre una fila la deja iluminada (y apaga el resto de la dona)
  const vp = page.viewportSize(), loc = page.locator('#activity-card');
  const h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}

test.describe('Actividad (maqueta T6, A + lista de B)', () => {
  test('1280: cifras, dona y lista con los mismos números que HEAD', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await foto(page, 'app-con-mitad', { mitad: true });
    const card = page.locator('#activity-card');
    await expect(card.locator('.vy-hc')).toHaveCount(4);
    await expect(card.locator('.vy-scan')).toHaveCount(1);
    // las tres cifras, con su medidor; sin «Gasto de cada día» ni la nota
    await expect(card.locator('#txnSumIncome')).toHaveText(HEAD_CIFRAS.ing);
    await expect(card.locator('#txnSumExpense')).toHaveText(HEAD_CIFRAS.gas);
    await expect(card.locator('#txnSumBalance')).toHaveText(HEAD_CIFRAS.bal);
    await expect(card.locator('.fin-summary-stat .vt-led')).toHaveCount(2);
    await expect(card.locator('.fin-summary-stat .vt-dv')).toHaveCount(1);
    await expect(card.locator('.fin-summary-stat .vt-dv .vy-tk')).toHaveCount(2);
    await expect(card.locator('.fin-summary-stat .vt-dv span.pos')).toHaveCount(1);
    await expect(card.locator('#varaActSpark, .vt-nota, .vt-stk, .vt-cat')).toHaveCount(0);
    // encabezado de la sección y dona
    await expect(card.locator('.vy-sec h4')).toContainText('En qué se fue');
    await expect(card.locator('.vy-sec h4 small')).toHaveText('% del gasto');
    await expect(card.locator('.vy-eqt')).toHaveText('8 categorías');
    await expect(card.locator('.vy-ctr b')).toHaveText('$635 k');
    await expect(card.locator('.vy-ctr span')).toHaveText('gastado');
    // lista: 5 categorías + «Otras 3 categorías», con los montos exactos de HEAD
    await expect(card.locator('.vy-eq > .vy-r')).toHaveCount(5);
    expect(await titulos(page, '.vy-eq > .vy-r')).toEqual(HEAD_FILAS);
    await expect(card.locator('details.vy-o > summary')).toHaveAttribute('title', 'Otras 3 categorías: ARS 46.100');
    expect(await titulos(page, '.vy-ol > div')).toEqual(HEAD_OTRAS);
    expect(await card.locator('.vy-v small').allInnerTexts()).toEqual(HEAD_PCT);
    expect(await card.locator('[data-ci]').evaluateAll((e) => e.map((x) => +x.dataset.monto))).toEqual([240000, 150000, 96000, 62000, 41000, 46100]);
    await expect(card.locator('.vy-eq > .vy-r.top')).toHaveCount(1);
    await expect(card.locator('.vy-r .vt-led')).toHaveCount(6);
    await expect(card.locator('.vy-eq > .vy-r').first().locator('.vy-i')).toHaveText('🏋️');
    await expect(card.locator('summary .vy-n')).toContainText('Otras 3 categorías');
    // los montos de la lista terminan en su texto exacto (el conteo es solo entrada)
    await expect(card.locator('.vy-eq > .vy-r').first().locator('.vy-v b')).toHaveText('$240 k');
    await finalizado(page);
    expect(await pintado(page)).toBeGreaterThan(2000);
    await foto(page, 'app-con');
    expect(consoleErrors).toEqual([]);
  });

  test('«Otras N categorías» se despliega y sigue desplegada al repintar; una sola sobrante se muestra sola', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    const d = page.locator('details.vy-o');
    await expect(d).not.toHaveAttribute('open', '');
    await expect(page.locator('.vy-ol')).toBeHidden();
    await d.locator('summary').click();
    await expect(d).toHaveAttribute('open', '');
    await expect(page.locator('.vy-ol > div')).toHaveCount(3);
    await expect(page.locator('.vy-ol > div').first()).toContainText('Novia');
    await foto(page, 'app-con-otras');
    await page.evaluate(() => renderActivity());
    await expect(page.locator('details.vy-o')).toHaveAttribute('open', '');
    // 6 categorías con gasto: nada de «Otras 1 categorías»
    await sembrar(page, (cs) => SEMILLA(cs).filter((t) => t.id !== 'e6' && t.id !== 'e7'));
    await expect(page.locator('details.vy-o')).toHaveCount(0);
    await expect(page.locator('.vy-eq > .vy-r')).toHaveCount(6);
    await expect(page.locator('.vy-eqt')).toHaveText('6 categorías');
    // 7 categorías: 5 + «Otras 2»
    await sembrar(page, (cs) => SEMILLA(cs).filter((t) => t.id !== 'e7'));
    await expect(page.locator('.vy-eq > .vy-r')).toHaveCount(5);
    await expect(page.locator('details.vy-o > summary')).toHaveAttribute('title', /^Otras 2 categorías: ARS 40\.900$/);
    expect(consoleErrors).toEqual([]);
  });

  test('pasar por una fila ilumina su tramo de la dona', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await finalizado(page);
    expect(await page.evaluate(() => _vyCv[0].hv)).toBe(-1);
    const fila = page.locator('.vy-eq > .vy-r').nth(2);
    await fila.hover();
    await expect.poll(() => page.evaluate(() => _vyCv[0].hv)).toBe(2);
    await expect(fila).toHaveClass(/hl/);
    await page.locator('.vy-sec h4').hover();
    await expect.poll(() => page.evaluate(() => _vyCv[0].hv)).toBe(-1);
    await expect(fila).not.toHaveClass(/hl/);
    // pasar por la dona muestra el cartel con el monto y el % del gasto (bloque de celdas de la primera categoría, arriba a la derecha del centro)
    const cv = await page.locator('#vyCv').boundingBox();
    await page.mouse.move(cv.x + cv.width * .52, cv.y + cv.height * .08);
    await expect(page.locator('.vy-tip')).toContainText('38 % del gasto');
    await expect(page.locator('.vy-tip')).toContainText('ARS 240.000');
    expect(consoleErrors).toEqual([]);
  });

  test('el mes elegido manda: otro mes cambia cifras, dona y lista; un mes solo con ingresos y un mes vacío', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, (cs) => SEMILLA(cs).concat([
      { id: 'n1', date: '2026-11-03', name: 'Sueldo', type: 'income', amount: 900000, currency: 'ARS', category: 'salary' },
      { ...gasto('n2', '04', 70000, cs[2]), date: '2026-11-04' },
      { id: 'o1', date: '2026-10-05', name: 'Cobro', type: 'income', amount: 500000, currency: 'ARS', category: 'salary' },
    ]));
    const card = page.locator('#activity-card');
    // con los botones de siempre: mes anterior (noviembre)
    await card.locator('.mp-step[aria-label="Mes anterior"]').click();
    await expect(card.locator('#txnSumIncome')).toHaveText('+ARS 900.000');
    await expect(card.locator('#txnSumExpense')).toHaveText('-ARS 70.000');
    await expect(card.locator('.vy-eq > .vy-r')).toHaveCount(1);
    await expect(card.locator('.vy-eq > .vy-r .vy-v small')).toHaveText('100 %');
    await expect(card.locator('.vy-eqt')).toHaveText('1 categoría');
    await expect(card.locator('.vy-ctr b')).toHaveText('$70 k');
    // octubre: solo ingresos. Cifras visibles, dona apagada con su texto, sin la caja de «no hay movimientos»
    await card.locator('.mp-step[aria-label="Mes anterior"]').click();
    await expect(card.locator('#txnSummaryRow')).toBeVisible();
    await expect(card.locator('#txnSumIncome')).toHaveText('+ARS 500.000');
    await expect(card.locator('#txnSumExpense')).toHaveText('-ARS 0');
    await expect(card.locator('.vy-empty')).toHaveCount(0);
    await expect(card.locator('.vy-nada')).toHaveCount(1);
    await expect(card.locator('.vy-ctr b')).toHaveText('$0');
    await expect(card.locator('.vy-ctr span')).toHaveText('sin gastos');
    await expect(card.locator('.vy-eqe')).toContainText('Todavía no hay gastos en octubre 2026');
    await expect(card.locator('.vy-r')).toHaveCount(0);
    await expect(card.locator('.vy-eqt')).toHaveCount(0);
    await expect(card.locator('#vyCv')).toBeVisible();
    await foto(page, 'app-solo-ingresos');
    expect(consoleErrors).toEqual([]);
  });

  test('solo pesos: un movimiento en dólares no entra en las cifras ni en la dona, aunque sea el primero del mes', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, (cs) => [
      { id: 'u1', date: '2026-12-01', name: 'Cobro en dólares', type: 'income', amount: 500, currency: 'USD', category: 'salary' },
      { id: 'u2', date: '2026-12-02', name: 'Gasto en dólares', type: 'expense', amount: 90, currency: 'USD', category: cs[1] },
      { id: 'a1', date: '2026-12-03', name: 'Sueldo', type: 'income', amount: 100000, currency: 'ARS', category: 'salary' },
      gasto('a2', '04', 30000, cs[0]),
    ]);
    const card = page.locator('#activity-card');
    await expect(card.locator('#txnSumIncome')).toHaveText('+ARS 100.000');
    await expect(card.locator('#txnSumExpense')).toHaveText('-ARS 30.000');
    await expect(card.locator('#txnSumBalance')).toHaveText('+ARS 70.000');
    await expect(card.locator('.vy-eq > .vy-r')).toHaveCount(1);
    await expect(card.locator('.vy-eq > .vy-r .vy-v small')).toHaveText('100 %');
    expect(consoleErrors).toEqual([]);
  });

  test('mes sin movimientos: estado vacío con la dona apagada y su texto', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, () => []);
    const card = page.locator('#activity-card');
    await expect(card.locator('#txnSummaryRow')).toBeHidden();
    const mes = await page.evaluate(() => _ccMonthLabel(txnActiveMonth).toLowerCase());
    await expect(card.locator('.vy-empty b')).toHaveText(`Todavía no hay movimientos en ${mes}`);
    await expect(card.locator('.vy-empty p')).toContainText('«+ Movimiento»');
    await expect(card.locator('.vy-nada .vy-ctr b')).toHaveText('$0');
    await expect(card.locator('.vy-nada .vy-ctr span')).toHaveText('sin gastos');
    await expect(card.locator('.vy-nada .vy-eqe')).toContainText('La dona reparte lo que gastes por categoría');
    await expect(card.locator('.vy-r')).toHaveCount(0);
    await expect(card.locator('#vyCv')).toBeVisible();
    await expect.poll(() => pintado(page)).toBeGreaterThan(500);   // dona apagada: solo el contorno de las celdas y los anillos
    await expect(card.locator('#verHistorialBtn')).toBeHidden();
    await foto(page, 'app-vacio');
    expect(consoleErrors).toEqual([]);
  });

  test('nombres con código: se muestran como texto y no se ejecutan', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, (cs) => SEMILLA(cs).concat([
      { id: 'x1', date: '2026-12-11', name: 'x', type: 'expense', amount: 300000, currency: 'ARS', category: 'xss1' },
      { id: 'x2', date: '2026-12-12', name: 'x', type: 'expense', amount: 1000, currency: 'ARS', category: 'xss2' },
    ]));
    await page.evaluate(({ XSS, XSS_ICO }) => {
      S.txnCategories.xss1 = { label: XSS, icon: XSS_ICO, color: '#112233', section: null };
      S.txnCategories.xss2 = { label: XSS, icon: '#', color: '#"onmouseover="window.__xss=3', section: null };
      _invalidateCatCache(); renderActivity();
    }, { XSS, XSS_ICO });
    const card = page.locator('#activity-card');
    const fila = card.locator('.vy-eq > .vy-r').first();   // la de 300.000 es la que más pesa
    await expect(fila.locator('.vy-n')).toHaveText(XSS);
    await expect(fila.locator('.vy-i')).toHaveText(XSS_ICO);
    await expect(fila).toHaveAttribute('title', `${XSS_ICO} ${XSS}: ARS 300.000`);
    await card.locator('details.vy-o summary').click();
    await expect(card.locator('.vy-ol > div', { hasText: 'Curso' }).first()).toHaveText(new RegExp('Curso'));
    expect(await card.locator('.vy-ol > div').evaluateAll((e) => e.map((x) => x.getAttribute('title')))).toContain(`# ${XSS}: ARS 1.000`);
    await page.locator('.vy-ring').hover();
    expect(await card.locator('img').count()).toBe(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(await card.evaluate((c) => c.querySelectorAll('[onmouseover], [onerror]').length)).toBe(0);
    // el cartel de la dona también va escapado
    await finalizado(page);
    const cv = await page.locator('#vyCv').boundingBox();
    await page.mouse.move(cv.x + cv.width * .52, cv.y + cv.height * .08);
    await expect(page.locator('.vy-tip')).toContainText(XSS);
    expect(await page.locator('.vy-tip img').count()).toBe(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(consoleErrors).toEqual([]);
  });

  test('repintar sin cambios no hace entrar la dona desde cero; con cambios sí', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await finalizado(page);
    await expect(page.locator('.vy')).not.toHaveClass(/vy-still/);
    await page.evaluate(() => renderActivity());
    await expect(page.locator('.vy')).toHaveClass(/vy-still/);
    expect(await page.evaluate(() => _vyCv[0].t)).toBeGreaterThanOrEqual(4);
    await page.evaluate(() => { S.transactions.push({ id: 'z', date: '2026-12-12', name: 'z', type: 'expense', amount: 7777, currency: 'ARS', category: 'sports' }); renderActivity(); });
    await expect(page.locator('.vy')).not.toHaveClass(/vy-still/);
    await finalizado(page);
  });

  test('el motor de Mínimo fijo y el de Acumulado no apagan la dona', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await finalizado(page);
    await page.evaluate(() => { _vxLimpiar(); _vaLimpiar(); renderGastoAcumulado(); });
    expect(await page.evaluate(() => _vyCv.length)).toBe(1);
    await page.evaluate(() => renderActivity());
    expect(await page.evaluate(() => _vyCv.length)).toBe(1);
  });

  test('con movimiento reducido no hay animaciones corriendo y la dona queda dibujada entera', async ({ cmPage: page, consoleErrors }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await expect.poll(() => page.evaluate(() => _vyCv.length === 1 && _vyCv[0].t)).toBe(99);
    expect(await pintado(page)).toBeGreaterThan(2000);
    await expect.poll(() => page.evaluate(() => {
      const c = document.getElementById('activity-card');
      return document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && c.contains(a.effect.target)).length;
    })).toBe(0);
    await expect(page.locator('.vy-scan')).toBeHidden();
    await expect(page.locator('.vy-eq > .vy-r').first()).toBeVisible();
    expect(await page.locator('.vy-eq > .vy-r').first().evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    await foto(page, 'app-con-reducido');
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Actividad 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('celular: sin scroll horizontal, cifras en filas y lista legible', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page);
    await foto(page, 'app-con-mitad', { mitad: true });
    const card = page.locator('#activity-card');
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator('.vy-eq > .vy-r')).toHaveCount(5);
    await expect(card.locator('#vyCv')).toBeVisible();
    await expect.poll(() => sinScrollH(page)).toBe(true);
    const caja = await card.boundingBox();
    expect(caja.x).toBeGreaterThanOrEqual(0); expect(caja.x + caja.width).toBeLessThanOrEqual(390.5);
    // nada se sale de la tarjeta
    const fuera = await card.evaluate((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('.fin-summary-stat, .vy-r, .vy-ring, .vy-sec, .vy-v b')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 9 || b.right > r.right + 1); }).length; });
    expect(fuera).toBe(0);
    // las tres cifras van apiladas, una debajo de otra
    const ys = await card.locator('.fin-summary-stat').evaluateAll((e) => e.map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(ys[0]).toBeLessThan(ys[1]); expect(ys[1]).toBeLessThan(ys[2]);
    // monto y % de cada fila a la vista
    for (const v of await card.locator('.vy-eq > .vy-r .vy-v').all()) await expect(v).toBeVisible();
    await finalizado(page);
    await foto(page, 'app-con');
    await card.locator('details.vy-o summary').click();
    await expect(card.locator('.vy-ol > div')).toHaveCount(3);
    await expect.poll(() => sinScrollH(page)).toBe(true);
    expect(consoleErrors).toEqual([]);
  });

  test('celular: estado vacío sin scroll horizontal', async ({ cmPage: page, consoleErrors }) => {
    await sembrar(page, () => []);
    await expect(page.locator('#activity-card .vy-empty')).toBeVisible();
    await expect.poll(() => sinScrollH(page)).toBe(true);
    await foto(page, 'app-vacio');
    expect(consoleErrors).toEqual([]);
  });
});
