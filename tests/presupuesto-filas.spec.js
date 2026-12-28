// Presupuesto: «Gastos reservados», «Estacionales de <mes>» y la lista base «Gastos estacionales» con la misma fila que «Gastos fijos»
// (ícono con luz, punto de categoría, monto con «% del total», riel con punta, encabezado con cantidad y total, fila apagada sin monto).
// Datos inventados solo en memoria. Fotos: PF_SHOTS=<carpeta> PF_TAG=<antes|despues>; sin PF_SHOTS no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.PF_SHOTS || '', TAG = process.env.PF_TAG || 'despues';
const XSS = '<img src=x onerror="window.__xss=1">Seguro raro';
const RES = [
  { id: 'r1', name: 'Seguro del auto', category: 'home', amount: 120000 },
  { id: 'r2', name: 'Curso de inglés', category: 'study', amount: 60000.5 },
  { id: 'r3', name: XSS, category: 'ai', amount: 20000 },
  { id: 'r4', name: 'Service de la bici', category: 'study', amount: 0 },
];
const TOT_RES = 200000.5;
const MES = [
  { id: 'l1', seasonalId: 's1', name: 'Regalo de Navidad para toda la familia', category: 'home', amount: 90000 },
  { id: 'l2', seasonalId: 's2', name: 'Cena de fin de año', category: 'study', amount: 30000, adjusted: true },
  { id: 'l3', seasonalId: 's3', name: 'Tarjetas', category: 'ai', amount: 0, adjusted: true },
];
const TOT_MES = 120000;

async function abrir(page, { vacio = false } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  await page.evaluate(({ RES, MES, vacio }) => {
    window.getActiveDate = () => '2026-12-15';
    ensureTxnCategories();
    S.transactions = []; S.purchaseFunds = []; S.purchaseFundLog = {}; S.purchaseFundSpends = [];
    S.seasonals = vacio ? [] : [
      { id: 's1', name: 'Regalo de Navidad para toda la familia', month: 12, amount: 90000, category: 'home' },
      { id: 's2', name: 'Cena de fin de año', month: 12, amount: 25000, category: 'study' },
      { id: 's3', name: 'Tarjetas', month: 12, amount: 10000, category: 'ai' },
      { id: 's4', name: 'Día de la Madre', month: 10, amount: 75000, category: 'home' },
      { id: 's5', name: 'Cumpleaños de papá', month: 3, amount: 0, category: 'study' },
    ];
    S.budgets = { '2026-12': vacio ? { fixed: [], reserved: [] } : {
      fixed: [
        { id: 'f1', name: 'Alquiler', category: 'home', unit: 'mes', v1: 1, v2: 1, v3: 260000 },
        { id: 'f2', name: 'Súper', category: 'study', unit: 'semanas', v1: 4, v2: 1, v3: 37500 },
        { id: 'f3', name: 'Clases', category: 'ai', unit: 'u', v1: 0, v2: 0, v3: 0 },
      ], reserved: RES, seasonal: MES } };
    window.confirm = () => true;
    budgetActiveMonth = '2026-12'; budgetActiveYear = 2026; budgetCatFilter = ''; budgetSort = 'manual';
    renderFinanzasTab();
    openBudgetOverlay('presupuestos');
  }, { RES, MES, vacio });
  await page.evaluate(() => setBudgetSub('fijos'));
  await expect(page.locator('#ov-budget #vxFijo')).toBeVisible();
  await page.evaluate(() => setBudgetSub('reservados'));
}
const money = (page, n) => page.evaluate((v) => fmtMoney(v, 'ARS'), n);
const sinScrollH = (page) => page.evaluate(() => [document.documentElement, document.querySelector('#ov-budget .cm-ov-body')].every((e) => !e || e.scrollWidth <= e.clientWidth + 1));

async function fotos(page, nombre, { mitad = false } = {}) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const ancho = page.viewportSize().width;
  await page.addStyleTag({ content: '.cm-overlay{background:#03060C!important}' });
  await page.setViewportSize({ width: ancho, height: 3200 });
  await page.mouse.move(0, 0);
  // a mitad de la entrada: se repinta todo y se congela cada animación en su segundo 0,55 (no depende de lo rápida que esté la máquina)
  if (mitad) await page.evaluate(() => { _vxSig = ''; Object.keys(_vfSeen).forEach((k) => { _vfSeen[k] = 0; }); renderBudget(); document.getAnimations().forEach((a) => { if (a.effect.target.closest('#budgetBody')) { a.pause(); a.currentTime = 550; } }); });
  else await page.waitForTimeout(2500);
  await page.locator('#budgetBody').screenshot({ path: path.join(SHOTS, `${nombre}-${ancho}.png`) });
}

test.describe('Presupuesto: reservados y estacionales como gastos fijos', () => {
  for (const ancho of [1280, 390]) {
    test(`fotos ${ancho}`, async ({ cmPage: page }) => {
      test.skip(!SHOTS, 'solo con PF_SHOTS');
      await page.setViewportSize({ width: ancho, height: 900 });
      await abrir(page);
      await page.evaluate(() => { S.budgets['2026-12'].reserved[2].name = 'Suscripción anual'; renderBudget(); });
      await fotos(page, TAG);
      if (TAG !== 'antes') await fotos(page, `${TAG}-mitad`, { mitad: true });
    });
  }

  test('reservados: encabezado con cantidad y total; cada fila con ícono, categoría, monto, % y riel', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    const sec = page.locator('#vxReservados');
    await expect(sec.locator('.budget-block-hdr > span')).toHaveText('Gastos reservados');
    await expect(sec.locator('.vx-hc')).toHaveCount(4);
    await expect(sec.locator('.vx-scan')).toHaveCount(1);
    await expect(sec.locator('.vx-big')).toHaveText(await money(page, TOT_RES));
    await expect(sec.locator('.vx-lbl')).toHaveText(`4 ítems · ${Math.round(TOT_RES / (410000 + TOT_RES + TOT_MES) * 100)} % del presupuesto`);
    await expect(sec.locator('.vx-r')).toHaveCount(4);
    for (const r of RES) {
      const fila = sec.locator(`.vx-r[data-reserved-id="${r.id}"]`);
      await expect(fila.locator('.vx-nm')).toHaveText(r.name);
      await expect(fila.locator('.vx-gl')).toBeVisible();
      await expect(fila.locator('.vx-cd')).toHaveText(await page.evaluate((c) => getCatInfo(c, 'expense').label, r.category));
      await expect(fila.locator('.vx-mv b')).toHaveText(await money(page, r.amount));
      await expect(fila.locator('.vx-mv small')).toHaveText(r.amount ? `${Math.round(r.amount / TOT_RES * 100)} % del total` : '—');
      expect(parseFloat(await fila.evaluate((e) => e.style.getPropertyValue('--w')))).toBeCloseTo(r.amount / TOT_RES * 100, 0);
      await expect(fila.locator('.vx-rail i')).toHaveCount(1);
    }
    // el color de la fila es el de su categoría
    expect(await sec.locator('[data-reserved-id="r1"]').evaluate((e) => e.style.getPropertyValue('--ac'))).toBe(await page.evaluate(() => _vxCol(_varaCatColor('home'))));
    // sin monto: apagada y lo dice
    await expect(sec.locator('[data-reserved-id="r4"]')).toHaveClass(/zero/);
    await expect(sec.locator('[data-reserved-id="r4"] .vx-ln')).toContainText('sin monto este mes');
    await expect(sec.locator('.vx-r.zero')).toHaveCount(1);
    // el nombre con código se muestra como texto
    await expect(page.locator('#budgetBody img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    // los totales de arriba no cambiaron
    await expect(page.locator('.budget-total-num')).toHaveText(await money(page, 410000 + TOT_RES + TOT_MES));
    expect(consoleErrors).toEqual([]);
  });

  test('estacionales: los del mes y la lista del año, con sus leyendas', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    const mes = page.locator('#vxEstMes'), anio = page.locator('#vxEstacionales');
    await expect(mes.locator('.budget-block-hdr > span')).toHaveText('Estacionales de Diciembre 2026');
    await expect(mes.locator('.vx-big')).toHaveText(await money(page, TOT_MES));
    await expect(mes.locator('.vx-lbl')).toContainText('3 ítems');
    await expect(mes.locator('[data-seasonal-line="l1"] .vx-ln')).toContainText('Monto del estacional');
    await expect(mes.locator('[data-seasonal-line="l2"] .vx-ln')).toContainText('Ajustado para este mes');
    await expect(mes.locator('[data-seasonal-line="l1"] .vx-mv small')).toHaveText('75 % del total');
    await expect(mes.locator('[data-seasonal-line="l3"]')).toHaveClass(/zero/);
    await expect(mes.locator('[data-seasonal-line="l3"] .vx-ln')).toContainText('sin monto este mes');

    await expect(anio.locator('.budget-block-hdr > span')).toHaveText('Gastos estacionales');
    await expect(anio.locator('.vx-big')).toHaveText(await money(page, 200000));
    await expect(anio.locator('.vx-lbl')).toHaveText('5 ítems · en todo el año');
    expect(await anio.locator('.vx-r').evaluateAll((els) => els.map((e) => e.dataset.seasonal))).toEqual(['s5', 's4', 's2', 's1', 's3']);
    await expect(anio.locator('[data-seasonal="s4"] .vx-ln')).toContainText('Octubre');
    await expect(anio.locator('[data-seasonal="s4"] .vx-mv small')).toHaveText('38 % del total');
    await expect(anio.locator('[data-seasonal="s5"]')).toHaveClass(/zero/);
    await expect(anio.locator('[data-seasonal="s5"] .vx-ln')).toContainText('sin monto');
    // tira del año: encendidos solo los meses que tienen gasto (octubre y diciembre)
    expect(await anio.locator('.vx-anio i').evaluateAll((els) => els.map((e, i) => (e.classList.contains('on') ? i + 1 : 0)).filter(Boolean))).toEqual([10, 12]);
    expect(consoleErrors).toEqual([]);
  });

  test('orden y filtro: cambian las filas, no los totales', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    const sec = page.locator('#vxReservados');
    const ids = () => sec.locator('.vx-r').evaluateAll((els) => els.map((e) => e.dataset.reservedId));
    expect(await ids()).toEqual(['r1', 'r2', 'r3', 'r4']);
    await page.locator('#budgetCatSel').selectOption('study');
    expect(await ids()).toEqual(['r2', 'r4']);
    await expect(sec.locator('.vx-lbl')).toContainText('2 de 4 ítems');
    await expect(sec.locator('.vx-big')).toHaveText(await money(page, TOT_RES));
    await expect(sec.locator('[data-reserved-id="r2"] .vx-mv small')).toHaveText('30 % del total');
    await expect(page.locator('#vxEstMes .vx-lbl')).toContainText('1 de 3 ítems');
    await page.evaluate(() => { budgetCatFilter = 'no-existe'; renderBudget(); });
    await expect(sec.locator('.empty-state')).toHaveText('Sin reservados en esta categoría');
    await expect(page.locator('#vxEstMes .empty-state')).toHaveText('Sin estacionales en esta categoría');
  });

  test('las acciones siguen: alta, editar y borrar en las tres listas', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    const sec = page.locator('#vxReservados'), mes = page.locator('#vxEstMes'), anio = page.locator('#vxEstacionales');
    await sec.getByRole('button', { name: '+ Reservado' }).click();
    await expect(page.locator('#budgetReservedTitle')).toHaveText('Nuevo gasto reservado');
    await page.evaluate(() => closeModal('modal-budget-reserved'));
    await sec.getByRole('button', { name: 'Editar Seguro del auto' }).click();
    await expect(page.locator('#budgetReservedTitle')).toHaveText('Editar gasto reservado');
    await expect(page.locator('#budgetReservedName')).toHaveValue('Seguro del auto');
    await page.evaluate(() => closeModal('modal-budget-reserved'));
    await sec.getByRole('button', { name: 'Borrar Seguro del auto' }).click();
    await expect(sec.locator('.vx-r')).toHaveCount(3);
    await expect(sec.locator('.vx-big')).toHaveText(await money(page, TOT_RES - 120000));

    await mes.locator('[data-seasonal-line="l1"]').getByRole('button', { name: 'Cambiar el monto de este mes' }).click();
    await expect(page.locator('#modal-seasonal-line')).toHaveClass(/open/);
    await page.evaluate(() => closeModal('modal-seasonal-line'));
    await mes.locator('[data-seasonal-line="l2"]').getByRole('button', { name: 'Quitar de este mes' }).click();
    await expect(mes.locator('[data-seasonal-line="l2"]')).toHaveCount(0);

    await page.evaluate(() => setBudgetSub('estacionales'));
    await anio.getByRole('button', { name: '+ Estacional' }).click();
    await expect(page.locator('#seasonalTitle')).toHaveText('Nuevo estacional');
    await page.evaluate(() => closeModal('modal-seasonal'));
    await anio.locator('[data-seasonal="s4"]').getByRole('button', { name: 'Editar estacional' }).click();
    await expect(page.locator('#seasonalName')).toHaveValue('Día de la Madre');
    await page.evaluate(() => closeModal('modal-seasonal'));
    await anio.locator('[data-seasonal="s4"]').getByRole('button', { name: 'Eliminar estacional' }).click();
    await expect(anio.locator('[data-seasonal="s4"]')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('sin datos: cada lista conserva su aviso y su botón', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, { vacio: true });
    await expect(page.locator('#vxReservados .empty-state')).toHaveText('Sin gastos reservados');
    await expect(page.locator('#vxReservados').getByRole('button', { name: '+ Reservado' })).toBeVisible();
    await expect(page.locator('#vxEstMes')).toHaveCount(0);
    await expect(page.locator('#vxEstacionales .empty-state')).toContainText('Todavía no cargaste ninguno');
    expect(await sinScrollH(page)).toBe(true);
  });

  test('390 px: sin scroll horizontal, nada se sale y los botones quedan a la derecha', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page);
    await expect(page.locator('#vxReservados .vx-r')).toHaveCount(4);
    await page.mouse.move(0, 0);
    expect(await sinScrollH(page)).toBe(true);
    const malos = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('#vxReservados, #vxEstMes, #vxEstacionales').forEach((s) => {
        const c = s.getBoundingClientRect();
        if (c.left < 0 || c.right > innerWidth + 1) out.push(s.id);
        s.querySelectorAll('.vx-r, .vx-h, .vx-nm, .vx-mv, .vx-acts, .budget-block-hdr > *, .vx-anio').forEach((e) => { const r = e.getBoundingClientRect(); if (r.left < c.left - 1 || r.right > c.right + 1) out.push(s.id + ' ' + e.className); });
        s.querySelectorAll('.vx-r').forEach((f) => { if (f.querySelector('.vx-acts').getBoundingClientRect().left < f.querySelector('.vx-mn').getBoundingClientRect().right) out.push('botones ' + f.querySelector('.vx-nm').textContent); });
      });
      return out;
    });
    expect(malos).toEqual([]);
  });

  test('con movimiento reducido no corre ninguna animación en las tres listas', async ({ cmPage: page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page);
    await expect(page.locator('#vxEstacionales .vx-r')).toHaveCount(5);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.target.closest('#vxReservados, #vxEstMes, #vxEstacionales')).map((a) => a.animationName))).toEqual([]);
  });
});
