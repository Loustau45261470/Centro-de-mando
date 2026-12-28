// Mínimo fijo (maqueta aprobada T4, variante A «anillo + lista»): panel con anillo LED holográfico, total en grande, dos placas (gastos fijos / fondos)
// y la lista en dos grupos con riel de luz; estado vacío con ejemplos. Mismos números, filtros, orden y botones que antes. Datos inventados solo en memoria.
// Fotos (maqueta vs app): MF_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.MF_SHOTS || '';
const digitos = (t) => String(t).replace(/\D/g, '');
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const XSS = '<img src=x onerror="window.__xss=1">Curso';
const XSS_FONDO = '<b>fondo</b><img src=x onerror="window.__xss=2">';

// Día 15 del mes en curso. Ítems fijos (v1 × v2 × v3): Alquiler 260.000, Súper 150.000, Verdulería 36.000, SUBE 72.000, el del nombre con código 1.000 y uno sin monto (0).
// Fondos: diario $1.500/día con tope 1.500 × días + 5.000 (ganado 17.000, igual que en fondos-b), mensual de 25.000 con meta 80 % (cumple 80 %) y uno sin condición de 5.000.
const FIJOS = [
  { id: 'f1', name: 'Alquiler de prueba', cat: 'home', unit: 'mes', v1: 1, v2: 1, v3: 260000 },
  { id: 'f2', name: 'Súper grande', cat: 'study', unit: 'semanas', v1: 4, v2: 1, v3: 37500 },
  { id: 'f3', name: 'Verdulería', cat: 'study', unit: 'kg', v1: 4, v2: 3, v3: 3000 },
  { id: 'f4', name: 'Carga SUBE', cat: 'ai', unit: 'viajes', v1: 60, v2: 1, v3: 1200 },
  { id: 'f5', name: XSS, cat: 'home', unit: 'u', v1: 1, v2: 1, v3: 1000 },
  { id: 'f6', name: 'Clases sin monto', cat: 'study', unit: 'u', v1: 0, v2: 0, v3: 0 },
];
const MONTO = { f1: 260000, f2: 150000, f3: 36000, f4: 72000, f5: 1000, f6: 0 };
const SUMA_CARGADOS = 519000;
const RESERVADO = 100000;

async function sembrar(page, { vacio = false } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  return page.evaluate(({ vacio, FIJOS, RESERVADO, XSS_FONDO }) => {
    const mk = _pfMonthKey(new Date()), hoy = `${mk}-15`, dim = _pfDaysInMonth(mk);
    const prev = _pfMonthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)), prev2 = _pfMonthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 2, 1));
    window.getActiveDate = () => hoy;
    ensureTxnCategories();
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
      { id: 'fc', name: XSS_FONDO, emoji: '🪙', accountId: 'bco', monthlyAmount: 5000, createdMonth: prev, condition: null },
    ];
    S.purchaseFundLog = vacio ? {} : { fa: { [prev]: { credited: 10000, met: true } }, fb: { [prev]: { credited: 25000, met: true }, [prev2]: { credited: 25000, met: true } }, fc: { [prev]: { credited: 5000, met: true } } };
    S.purchaseFundSpends = [];
    S.seasonals = [];
    S.budgets = { [mk]: vacio ? { fixed: [], reserved: [] }
      : { fixed: FIJOS.map((f) => ({ id: f.id, name: f.name, category: f.cat, unit: f.unit, v1: f.v1, v2: f.v2, v3: f.v3 })), reserved: [{ id: 'r1', name: 'Seguro de prueba', category: 'home', amount: RESERVADO }] } };
    budgetActiveMonth = mk; budgetActiveYear = +mk.slice(0, 4); budgetCatFilter = ''; budgetSort = 'manual';
    renderFinanzasTab();
    return { mk, dim };
  }, { vacio, FIJOS, RESERVADO, XSS_FONDO });
}
async function abrir(page) {
  await page.evaluate(() => openBudgetOverlay('presupuestos'));
  await page.evaluate(() => setBudgetSub('fijos'));
  await expect(page.locator('#ov-budget #vxFijo')).toBeVisible();
}
const money = (page, n) => page.evaluate((v) => fmtMoney(v, 'ARS'), n);
// Estado final: el anillo ya encendió todo (t > 3 s en el motor de dibujo)
const finalizado = (page) => page.waitForFunction(() => _vxCv.length === 1 && _vxCv.every((o) => o.t > 3.2), null, { timeout: 15000 });
const pintado = (page) => page.evaluate(() => { const c = document.getElementById('vxCv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });

// solo para las fotos: el desenfoque del overlay está apagado en las pruebas y dejaba ver la pantalla de atrás
const opaco = (page) => page.addStyleTag({ content: '.cm-overlay{background:#03060C!important}' });
async function foto(page, nombre) {
  if (!SHOTS) return;
  if (!nombre.includes('vacio') && !nombre.includes('reducido')) await finalizado(page);
  fs.mkdirSync(SHOTS, { recursive: true });
  await opaco(page);
  const vp = page.viewportSize(), loc = page.locator('#vxFijo');
  const h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}
async function fotoMitad(page, nombre) {   // a mitad de animación: el anillo y los LED recién se están encendiendo
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await opaco(page);
  await page.locator('#vxFijo').screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
}

test.describe('Mínimo fijo (maqueta T4, variante A)', () => {
  test('con datos: anillo, total, placas, grupos y cada fila con sus mismos números', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { dim } = await sembrar(page);
    await abrir(page);
    await fotoMitad(page, 'app-fijo-mitad');
    const cap = 1500 * dim + 5000, fondos = cap + 25000 + 5000, totalFijo = SUMA_CARGADOS + fondos, presupuesto = totalFijo + RESERVADO, pctB = Math.round(totalFijo / presupuesto * 100);
    const root = page.locator('#vxFijo');
    // hero: esquinas HUD, barrido, anillo en el lienzo, % del presupuesto y total en grande (cuenta hasta el valor exacto)
    await expect(root.locator('.vx-hc')).toHaveCount(4);
    await expect(root.locator('.vx-scan')).toHaveCount(1);
    await expect(root.locator('.vx-hd h4')).toHaveText('Mínimo fijo');
    await expect(root.getByRole('button', { name: '+ Ítem fijo' })).toBeVisible();
    await expect(root.locator('#vxCv')).toHaveAttribute('aria-label', `El mínimo fijo es el ${pctB} % del presupuesto`);
    await expect(root.locator('.vx-ctr b')).toHaveText(`${pctB}%`);
    await expect(root.locator('.vx-big')).toHaveText(await money(page, totalFijo));
    // el total del encabezado de Presupuesto (que no se tocó) dice lo mismo
    await expect(page.locator('#budgetBody .budget-total-sub span').first()).toContainText(await money(page, totalFijo));
    await expect(page.locator('#budgetBody .budget-total-num')).toHaveText(await money(page, presupuesto));
    await expect(root.locator('.vx-lbl')).toContainText(`9 ítems · quedan ${await money(page, RESERVADO)} del presupuesto para el resto del mes`);
    // placas: gastos fijos / fondos con su LED y su porcentaje
    const placas = root.locator('.vx-kv > div');
    await expect(placas).toHaveCount(2);
    await expect(placas.nth(0).locator('> span')).toHaveText('Gastos fijos · 6');
    await expect(placas.nth(0).locator('b')).toHaveText(await money(page, SUMA_CARGADOS));
    await expect(placas.nth(0).locator('.vt-led i')).toHaveCount(18);
    await expect(placas.nth(0).locator('.vt-led i.on')).toHaveCount(Math.round(SUMA_CARGADOS / totalFijo * 18));
    await expect(placas.nth(0).locator('small')).toHaveText(`${Math.round(SUMA_CARGADOS / totalFijo * 100)} % del mínimo fijo`);
    await expect(placas.nth(1).locator('> span')).toHaveText('Fondos · 3');
    await expect(placas.nth(1).locator('b')).toHaveText(await money(page, fondos));
    await expect(placas.nth(1).locator('.vt-led i.on')).toHaveCount(Math.round(fondos / totalFijo * 18));
    // grupos con su total y orden de carga
    const grupos = root.locator('.vx-g');
    await expect(grupos).toHaveCount(2);
    await expect(grupos.nth(0)).toContainText('Gastos fijos');
    await expect(grupos.nth(0).locator('b')).toHaveText(await money(page, SUMA_CARGADOS));
    await expect(grupos.nth(1)).toContainText('Fondos');
    await expect(grupos.nth(1).locator('b')).toHaveText(await money(page, fondos));
    const filas = root.locator('.vx-r[data-fixed-id]');
    await expect(filas).toHaveCount(6);
    expect(await filas.evaluateAll((els) => els.map((e) => e.dataset.fixedId))).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    // cada ítem: el mismo monto de siempre, su % del total, fórmula, categoría, glifo, riel y los dos botones
    for (const f of FIJOS) {
      const fila = root.locator(`.vx-r[data-fixed-id="${f.id}"]`);
      await expect(fila.locator('.vx-mv b')).toHaveText(await money(page, MONTO[f.id]));
      await expect(fila.locator('.vx-mv small')).toHaveText(MONTO[f.id] ? `${Math.round(MONTO[f.id] / totalFijo * 100)} % del total` : '—');
      await expect(fila.locator('.vx-gl')).toBeVisible();
      await expect(fila.locator('.vx-rail i')).toHaveCount(1);
      await expect(fila.locator('.vx-cd')).toBeVisible();
      await expect(fila.locator('.vx-acts button')).toHaveCount(2);
      if (MONTO[f.id]) await expect(fila.locator('.vx-fml')).toHaveText(`${f.v1.toLocaleString('es-AR')}×${f.v2.toLocaleString('es-AR')}×${f.v3.toLocaleString('es-AR')} ${f.unit}`);
    }
    await expect(root.locator('.vx-r[data-fixed-id="f3"] .vx-fml')).toHaveText('4×3×3.000 kg');
    await expect(root.locator('.vx-r[data-fixed-id="f6"]')).toHaveClass(/zero/);
    await expect(root.locator('.vx-r[data-fixed-id="f6"] .vx-ln')).toContainText('sin monto este mes');
    // el riel mide el peso del ítem en el mínimo fijo
    const w = await root.locator('.vx-r[data-fixed-id="f1"]').evaluate((e) => e.style.getPropertyValue('--w'));
    expect(parseFloat(w)).toBeCloseTo(260000 / totalFijo * 100, 0);
    // fondos
    const fa = root.locator('.vx-r[data-fund-id="fa"]');
    await expect(fa.locator('.vx-nm')).toHaveText('Bici de prueba');
    await expect(fa.locator('.vx-mv b')).toHaveText(await money(page, cap));
    await expect(fa.locator('.vx-ln')).toContainText('Pedalear');
    expect(digitos(await fa.locator('.vx-ln').innerText())).toBe('1500');
    await expect(fa.locator('.vx-ln')).toContainText('por día + rachas');
    expect(digitos(await fa.locator('.vx-gan').innerText())).toBe(`17000${cap}`);
    await expect(fa.locator('.vx-gan')).toContainText('ganados de');
    await expect(fa.locator('.vx-gan .vt-led i')).toHaveCount(12);
    await expect(fa.locator('.vx-gan .vt-led i.on')).toHaveCount(Math.round(17000 / cap * 12));
    await expect(fa.locator('.vx-fr .s')).toHaveCount(24);
    await expect(fa.locator('.vx-fr .s.on')).toHaveCount(Math.round(17000 / cap * 24));
    await expect(fa.getByRole('button', { name: 'Detalle' })).toBeVisible();
    const fb = root.locator('.vx-r[data-fund-id="fb"]');
    await expect(fb.locator('.vx-mv b')).toHaveText(await money(page, 25000));
    await expect(fb.locator('.vx-gan')).toContainText('80 % cumplido · meta 80 %');
    await expect(fb.locator('.vx-gan .vt-led i.on')).toHaveCount(Math.round(0.8 * 12));
    const fc = root.locator('.vx-r[data-fund-id="fc"]');
    await expect(fc.locator('.vx-mv b')).toHaveText(await money(page, 5000));
    await expect(fc.locator('.vx-l3')).toHaveCount(0);
    // el anillo se dibujó de verdad (hay píxeles encendidos) y termina de encenderse
    await expect.poll(() => pintado(page), { timeout: 5000 }).toBeGreaterThan(500);
    await finalizado(page);
    // lo demás del presupuesto sigue igual
    expect(await page.locator('#budgetBody .budget-block-hdr > span').allTextContents()).toEqual([expect.stringMatching(/^Plan vs\. real · /), 'Gastos reservados', 'Gastos estacionales']);
    await expect(page.locator('#budgetBody .sub-row', { hasText: 'Seguro de prueba' }).locator('.mono')).toHaveText(await money(page, RESERVADO));
    await expect(page.locator('#budgetBody .budget-total-sub span').nth(1)).toContainText(await money(page, RESERVADO));
    await foto(page, 'app-fijo');
    expect(consoleErrors).toEqual([]);
  });

  test('nombres con código: se muestran como texto y no se ejecutan', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    const root = page.locator('#vxFijo');
    await expect(root.locator('.vx-r[data-fixed-id="f5"] .vx-nm')).toHaveText(XSS);
    await expect(root.locator('.vx-r[data-fund-id="fc"] .vx-nm')).toHaveText(XSS_FONDO);
    await expect(root.locator('.vx-r[data-fixed-id="f5"] button[aria-label^="Editar"]')).toHaveAttribute('aria-label', `Editar ${XSS}`);
    await expect(root.locator('img')).toHaveCount(0);
    await expect(page.locator('#budgetBody img[src="x"]')).toHaveCount(0);
    await expect(root.locator('.vx-nm b')).toHaveCount(0);   // el <b> del nombre del fondo no se interpreta
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    // el rótulo del anillo también escapa el nombre
    await page.evaluate(() => { S.budgets[budgetActiveMonth].fixed[4].v3 = 900000; renderBudget(); });
    await page.locator('#vxCv').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(consoleErrors).toEqual([]);
  });

  test('orden y filtro: solo cambian qué filas se listan; los totales son los del mes', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { dim } = await sembrar(page);
    await abrir(page);
    const cap = 1500 * dim + 5000, totalFijo = SUMA_CARGADOS + cap + 30000, root = page.locator('#vxFijo');
    const ids = () => root.locator('.vx-r[data-fixed-id]').evaluateAll((els) => els.map((e) => e.dataset.fixedId));
    const fondosIds = () => root.locator('.vx-r[data-fund-id]').evaluateAll((els) => els.map((e) => e.dataset.fundId));
    expect(await ids()).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    // monto de mayor a menor
    await page.locator('#budgetSortSel').selectOption('amount');
    await expect(root.locator('.vx-r[data-fixed-id]').first()).toHaveAttribute('data-fixed-id', 'f1');
    expect(await ids()).toEqual(['f1', 'f2', 'f4', 'f3', 'f5', 'f6']);
    await expect(root.locator('.vx-big')).toHaveText(await money(page, totalFijo));
    expect(await fondosIds()).toEqual(['fa', 'fb', 'fc']);   // 53.500 (tope del mes), 25.000, 5.000: ya venían de mayor a menor
    // filtro por categoría: los fondos (sin categoría) se ocultan, los totales no cambian
    await page.locator('#budgetCatSel').selectOption('study');
    expect(await ids()).toEqual(['f2', 'f3', 'f6']);
    await expect(root.locator('.vx-r.fon')).toHaveCount(0);
    await expect(root.locator('.vx-g')).toHaveCount(1);
    await expect(root.locator('.vx-g small')).toHaveText('3 de 6 ítems');
    await expect(root.locator('.vx-g b')).toHaveText(await money(page, SUMA_CARGADOS));
    await expect(root.locator('.vx-big')).toHaveText(await money(page, totalFijo));
    await expect(root.locator('.vx-kv > div').nth(1).locator('b')).toHaveText(await money(page, cap + 30000));
    await expect(page.locator('#budgetBody .budget-total-sub span').first()).toContainText(await money(page, totalFijo));
    // categoría sin ítems del mes: aviso, sin filas
    await page.evaluate((c) => { budgetCatFilter = c; renderBudget(); }, 'no-existe');
    await expect(root.locator('.vx-r')).toHaveCount(0);
    await expect(root.locator('.empty-state')).toHaveText('Sin ítems fijos en esta categoría');
    // sacar el filtro: vuelve todo
    await page.evaluate(() => { budgetCatFilter = ''; renderBudget(); });
    expect(await ids()).toEqual(['f1', 'f2', 'f4', 'f3', 'f5', 'f6']);
    await expect(root.locator('.vx-r.fon')).toHaveCount(3);
    expect(consoleErrors).toEqual([]);
  });

  test('mes sin ítems ni fondos: estado vacío con ejemplos y su botón abre el alta', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, { vacio: true });
    await abrir(page);
    const root = page.locator('#vxFijo');
    await expect(root.locator('.vx-r')).toHaveCount(0);
    await expect(root.locator('.vx-big')).toHaveText('$0');
    await expect(root.locator('.vx-lbl')).toHaveText('Lo que pagás sí o sí cada mes. Todavía no cargaste ninguno.');
    await expect(root.locator('.vx-ctr b')).toHaveText('0%');
    await expect(root.locator('#vxCv')).toHaveAttribute('aria-label', 'Mínimo fijo vacío');
    await expect(root.locator('.vx-ej .vx-cd')).toHaveCount(3);
    await expect(root.locator('.vx-ej')).toContainText('4 semanas×$ por semana');
    await expect.poll(() => pintado(page), { timeout: 5000 }).toBeGreaterThan(200);   // el contorno vacío del anillo también se dibuja
    await foto(page, 'app-fijo-vacio');
    await root.getByRole('button', { name: '+ Primer ítem fijo' }).click();
    await expect(page.locator('#modal-budget-fixed')).toHaveClass(/open|show/);
    await expect(page.locator('#budgetFixedTitle')).toHaveText('Nuevo ítem fijo');
    // lo demás del presupuesto sigue ahí
    await expect(page.locator('#budgetBody .budget-total-num')).toHaveText(await money(page, 0));
    expect(consoleErrors).toEqual([]);
  });

  test('los botones siguen: editar abre el ítem, borrar lo saca y el total baja; Detalle abre el fondo; + Ítem fijo abre el alta', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { dim } = await sembrar(page);
    await abrir(page);
    const cap = 1500 * dim + 5000, totalFijo = SUMA_CARGADOS + cap + 30000, root = page.locator('#vxFijo');
    await root.getByRole('button', { name: '+ Ítem fijo' }).click();
    await expect(page.locator('#budgetFixedTitle')).toHaveText('Nuevo ítem fijo');
    await page.evaluate(() => closeModal('modal-budget-fixed'));
    await root.getByRole('button', { name: 'Editar Verdulería' }).click();
    await expect(page.locator('#budgetFixedTitle')).toHaveText('Editar ítem fijo');
    await expect(page.locator('#budgetFixedName')).toHaveValue('Verdulería');
    await expect(page.locator('#budgetFixedV3')).toHaveValue('3000');
    await page.evaluate(() => closeModal('modal-budget-fixed'));
    await root.locator('.vx-r[data-fund-id="fa"]').getByRole('button', { name: 'Detalle' }).click();
    await expect(page.locator('#modal-fund-detail')).toHaveClass(/open|show/);
    await expect(page.locator('#fundDetailBody')).toContainText('Bici de prueba');
    await page.evaluate(() => closeModal('modal-fund-detail'));
    await root.getByRole('button', { name: 'Borrar Verdulería' }).click();
    await expect(root.locator('.vx-r[data-fixed-id]')).toHaveCount(5);
    await expect(root.locator('.vx-r[data-fixed-id="f3"]')).toHaveCount(0);
    await expect(root.locator('.vx-big')).toHaveText(await money(page, totalFijo - 36000));
    expect(await page.evaluate(() => S.budgets[budgetActiveMonth].fixed.length)).toBe(5);
    await expect(root.locator('.vx-lbl')).toContainText('8 ítems');
    expect(consoleErrors).toEqual([]);
  });

  test('un solo ítem y sin fondos: singular y sin grupo de más', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await page.evaluate(() => { S.purchaseFunds = []; S.budgets[budgetActiveMonth].fixed = S.budgets[budgetActiveMonth].fixed.slice(0, 1); renderBudget(); });
    await abrir(page);
    const root = page.locator('#vxFijo');
    await expect(root.locator('.vx-lbl')).toContainText('1 ítem ·');
    await expect(root.locator('.vx-g')).toHaveCount(1);
    await expect(root.locator('.vx-kv > div').nth(1).locator('> span')).toHaveText('Fondos · 0');
    await expect(root.locator('.vx-big')).toHaveText(await money(page, 260000));
    await expect(root.locator('.vx-ctr b')).toHaveText(`${Math.round(260000 / (260000 + RESERVADO) * 100)}%`);
    expect(consoleErrors).toEqual([]);
  });

  test('celular 390 px: sin scroll horizontal y todo a la vista', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await abrir(page);
    await fotoMitad(page, 'app-fijo-mitad');
    const root = page.locator('#vxFijo');
    await expect(root.locator('.vx-r')).toHaveCount(9);
    expect(await sinScrollH(page)).toBe(true);
    const caja = await root.boundingBox();
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(391);
    for (const el of await root.locator('.vx-r, .vx-h, .vx-kv > div').all()) {
      const r = await el.boundingBox();
      expect(r.x).toBeGreaterThanOrEqual(caja.x - 1);
      expect(r.x + r.width).toBeLessThanOrEqual(caja.x + caja.width + 1);
    }
    for (const f of await root.locator('.vx-r[data-fixed-id]').all()) {
      await expect(f.locator('button[aria-label^="Editar"]')).toBeVisible();
      await expect(f.locator('button[aria-label^="Borrar"]')).toBeVisible();
    }
    await expect(root.locator('.vx-r[data-fund-id="fa"]').getByRole('button', { name: 'Detalle' })).toBeVisible();
    await finalizado(page);
    expect(await pintado(page)).toBeGreaterThan(500);
    await foto(page, 'app-fijo');
    await page.evaluate(() => { S.budgets[budgetActiveMonth] = { fixed: [], reserved: [] }; S.purchaseFunds = []; renderBudget(); });
    expect(await sinScrollH(page)).toBe(true);
    await foto(page, 'app-fijo-vacio');
    expect(consoleErrors).toEqual([]);
  });

  test('con movimiento reducido no hay animaciones corriendo y el anillo queda dibujado entero', async ({ cmPage: page, consoleErrors }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await expect(page.locator('#vxFijo .vx-r')).toHaveCount(9);
    const corriendo = await page.evaluate(() => document.getAnimations().filter((an) => an.effect && an.effect.target && an.effect.target.closest && an.effect.target.closest('#vxFijo') && an.playState === 'running').map((an) => (an.animationName || an.constructor.name) + ' ' + an.effect.target.className + ' ' + (an.effect.pseudoElement || '')));
    expect(corriendo).toEqual([]);
    await expect.poll(() => pintado(page), { timeout: 5000 }).toBeGreaterThan(500);
    const t = await page.evaluate(() => _vxCv.map((o) => o.t));
    expect(t).toEqual([99]);   // quieto desde el primer cuadro: no corre el motor de dibujo
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => _vxCv.map((o) => o.t))).toEqual([99]);
    await foto(page, 'app-fijo-reducido');
    expect(consoleErrors).toEqual([]);
  });

  test('repintar con otro filtro no hace entrar el anillo desde cero', async ({ cmPage: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await finalizado(page);
    await page.locator('#budgetCatSel').selectOption('home');
    await expect(page.locator('#vxFijo')).toHaveClass(/vx-still/);
    expect(await page.evaluate(() => _vxCv.map((o) => o.t >= 4))).toEqual([true]);
    // y si el dato cambia de verdad, sí vuelve a encenderse
    await page.evaluate(() => { S.budgets[budgetActiveMonth].reserved[0].amount = 500000; renderBudget(); });
    await expect(page.locator('#vxFijo')).not.toHaveClass(/vx-still/);
  });
});
