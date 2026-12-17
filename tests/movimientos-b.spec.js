// Movimientos (maqueta aprobada T3, pieza 6): la lista del historial con luz. Encabezado, «Recortable» con LED, días con su medidor, filas con riel
// de categoría, pulgares, peso del gasto en 6 LED, reintegro colgando de su compra, pendiente, estado vacío y filtros de siempre.
// Datos inventados solo en memoria; el día de hoy se fija en 15/12/2026 para que lo programado siga programado.
// Fotos (maqueta vs app): MOV_SHOTS=<carpeta> las guarda; sin la variable no se escribe nada.
'use strict';
const { test, expect } = require('./support/fixtures');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.MOV_SHOTS || '';
const XSS = '<img src=x onerror="window.__xss=1">Mate';
const digitos = (t) => String(t).replace(/\D/g, '');
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

// Diciembre 2026. ARS: gastos 14.500 (recortable) + 5.000 + 23.400 + 3.000 (recortable) + 48.200 + 1.000 + 32.000 (programado, no cuenta como pagado pero sí como gastado en la lista) = 127.100
// Recortable: 14.500 + 3.000 = 17.500 → 14 % de lo gastado. Dólares: un gasto de 20 y un ingreso de 100 el 14, que nunca se mezclan con los pesos.
const SEMILLA = [
  { id: 'm0', date: '2026-12-18', name: 'Cuota del gimnasio', type: 'expense', amount: 32000, currency: 'ARS', accountId: 'bco', category: 'health', pending: true },
  { id: 'm1', date: '2026-12-16', name: 'Pizza con amigos', type: 'expense', amount: 14500, currency: 'ARS', accountId: 'efe', category: 'friends', verdict: 'bad' },
  { id: 'm2', date: '2026-12-16', name: 'Carga SUBE', type: 'expense', amount: 5000, currency: 'ARS', accountId: 'bco', category: 'ai' },
  { id: 'm4', date: '2026-12-15', name: 'Reintegro 25 % · Farmacia', type: 'income', amount: 5850, currency: 'ARS', accountId: 'bco', category: '', refundOf: 'm3' },
  { id: 'm3', date: '2026-12-15', name: 'Farmacia', type: 'expense', amount: 23400, currency: 'ARS', accountId: 'bco', category: 'health', verdict: 'good', refund: { pct: 25, amount: 5850, accountId: 'bco', txnId: 'm4' } },
  { id: 'm5', date: '2026-12-15', name: 'Estacionamiento', type: 'expense', amount: 3000, currency: 'ARS', accountId: 'efe', category: 'ai', verdict: 'bad' },
  { id: 'm6', date: '2026-12-14', name: 'Supermercado de la semana', type: 'expense', amount: 48200, currency: 'ARS', accountId: 'bco', category: 'study' },
  { id: 'm7', date: '2026-12-14', name: 'Suscripción en dólares', type: 'expense', amount: 20, currency: 'USD', accountId: '', category: 'ai' },
  { id: 'm8', date: '2026-12-14', name: 'Cobro de un trabajo', type: 'income', amount: 180000, currency: 'ARS', accountId: 'bco', category: '' },
  { id: 'm9', date: '2026-12-14', name: 'Venta en dólares', type: 'income', amount: 100, currency: 'USD', accountId: '', category: '' },
  { id: 'm10', date: '2026-12-13', name: XSS, type: 'expense', amount: 1000, currency: 'ARS', accountId: 'efe', category: '' },
];
const NFILAS = SEMILLA.length;

async function sembrar(page, { vacio = false } = {}) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.locator('#tab-finanzas.active').waitFor();
  await poner(page, { vacio });
}
function poner(page, { vacio = false } = {}) {
  return page.evaluate(({ txns, vacio }) => {
    window.getActiveDate = () => '2026-12-15';
    S.accounts = [
      { id: 'bco', name: 'Banco de prueba', type: 'bank', balance: 1300000, currency: 'ARS', icon: '🏦' },
      { id: 'efe', name: 'Efectivo', type: 'cash', balance: 200000, currency: 'ARS', icon: '💵' },
    ];
    S.cards = []; S.cardCharges = []; S.cardPayments = []; S.moves = []; S.repartos = [];
    S.transactions = vacio ? [] : JSON.parse(JSON.stringify(txns));
    txnActiveMonth = '2026-12'; txnHistCatFilter = ''; txnHistSort = 'date'; txnHistVerdictFilter = ''; txnHistCardFilter = '';
    renderFinanzasTab();
  }, { txns: SEMILLA, vacio });
}
async function abrir(page) {
  await page.evaluate(() => openHistorialOverlay());
  await expect(page.locator('#ov-historial-host.vm')).toBeVisible();
}
const filas = (page) => page.locator('#activityList .vm-r');
const fila = (page, nombre) => page.locator('#activityList .vm-r', { hasText: nombre });

async function foto(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const vp = page.viewportSize(), loc = page.locator('#ov-historial-host');
  // estado final: la entrada de las filas y los LED ya terminaron
  await page.waitForFunction(() => { const h = document.getElementById('ov-historial-host'); return h && h.getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity && a.playState === 'running').length === 0; }, null, { timeout: 15000 });
  const h = (await loc.boundingBox()).height;
  if (h + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(h + 160) });
  await loc.scrollIntoViewIfNeeded();
  await loc.screenshot({ path: path.join(SHOTS, `${nombre}-${vp.width}.png`) });
  await page.setViewportSize(vp);
}
// Captura a mitad de animación: el overlay ya terminó de abrirse y la entrada de las filas y los LED se congela a los 420 ms (las filas entran escalonadas)
async function fotoMitad(page, nombre) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForFunction(() => { const h = document.getElementById('ov-historial-host'); return document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity && a.playState === 'running' && !h.contains(a.effect.target)).length === 0; }, null, { timeout: 15000 });
  const vp = page.viewportSize(), alto = (await page.locator('#ov-historial-host').boundingBox()).height;
  if (alto + 160 > vp.height) await page.setViewportSize({ width: vp.width, height: Math.ceil(alto + 160) });
  await page.evaluate(() => { const h = document.getElementById('ov-historial-host'); h.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations !== Infinity).forEach((a) => { a.pause(); a.currentTime = 420; }); });
  await page.locator('#ov-historial-host').scrollIntoViewIfNeeded();
  await page.locator('#ov-historial-host').screenshot({ path: path.join(SHOTS, `${nombre}-${page.viewportSize().width}.png`) });
  await page.evaluate(() => { document.getElementById('ov-historial-host').getAnimations({ subtree: true }).forEach((a) => { if (a.playState === 'paused') a.play(); }); });
  await page.setViewportSize(vp);
}

test.describe('Movimientos (maqueta T3)', () => {
  test('estructura: esquinas HUD, encabezado, «Recortable» con LED, días y una fila por movimiento', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    await fotoMitad(page, 'app-movimientos-mitad');
    const host = page.locator('#ov-historial-host');
    await expect(host.locator('.vm-hc')).toHaveCount(4);
    await expect(host.locator('.vm-scan')).toHaveCount(1);
    await expect(host.locator('.vm-title')).toHaveText('Movimientos');
    await expect(host.locator('#vmSub')).toHaveText('Diciembre 2026 · lo más nuevo arriba');
    await expect(host.locator('.vm-head .vm-btn')).toHaveText('+ Movimiento');
    // los filtros de siempre viven adentro de la pieza
    for (const id of ['txnHistCatFilter', 'txnHistSortSel', 'txnHistVerdictSel', 'txnHistMonthFilter']) await expect(host.locator('#' + id)).toBeVisible();
    // «Recortable»: 17.500 en pesos, 14 % de los 127.100 gastados, medidor de 30 LED con 4 encendidos
    const rec = host.locator('#txnHistBadTotal');
    await expect(rec).toBeVisible();
    await expect.poll(async () => digitos(await rec.locator('b').textContent())).toBe('17500');   // cuenta hasta el valor final
    await expect(rec.locator('.vm-rp')).toHaveText('14 % de lo gastado');
    await expect(rec.locator('.vt-led i')).toHaveCount(30);
    await expect(rec.locator('.vt-led i.on')).toHaveCount(4);
    // 5 días, en orden de lo más nuevo a lo más viejo; el del 18 es programado
    const dias = host.locator('#activityList .vm-dg');
    await expect(dias).toHaveCount(5);
    await expect(dias.locator('.vm-dl')).toHaveText(['vie 18 dic', 'mié 16 dic', 'mar 15 dic', 'lun 14 dic', 'dom 13 dic']);
    await expect(dias.first().locator('.vm-tag')).toContainText('programado');
    await expect(dias.nth(1).locator('.vm-tag')).toHaveCount(0);
    await expect(dias.nth(1).locator('.vt-led i')).toHaveCount(8);
    await expect(filas(page)).toHaveCount(NFILAS);
    await expect(page.locator('#activityEmpty')).toBeHidden();
    // cada fila: tile, nombre, subtítulo con cuenta, monto, lápiz
    for (const f of await filas(page).all()) {
      await expect(f.locator('.vm-ti')).toBeVisible();
      await expect(f.locator('.act-name')).toBeVisible();
      await expect(f.locator('.act-date')).toBeVisible();
      await expect(f.locator('.act-amount b')).toBeVisible();
      await expect(f.locator('button[title="Editar"]')).toBeVisible();
    }
    await expect(fila(page, 'Pizza con amigos').locator('.vm-cc')).toContainText('Amigos');
    await expect(fila(page, 'Pizza con amigos').locator('.act-date')).toContainText('Efectivo');
    await foto(page, 'app-movimientos');
    expect(consoleErrors).toEqual([]);
  });

  test('montos y signos: pesos y dólares por separado, peso del gasto en LED medido contra su propia moneda, reintegro bajo su compra', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    const monto = (n) => fila(page, n).locator('.act-amount b');
    await expect(monto('Pizza con amigos')).toHaveClass(/out/);
    await expect(monto('Pizza con amigos')).toHaveText(/^−ARS 14\.500$/);
    await expect(monto('Cobro de un trabajo')).toHaveClass(/in/);
    await expect(monto('Cobro de un trabajo')).toHaveText(/^\+ARS 180\.000$/);
    await expect(monto('Suscripción en dólares')).toHaveText(/^−\$20$/);        // dólar = «$», nunca «ARS»
    await expect(monto('Venta en dólares')).toHaveText(/^\+\$100$/);
    await expect(monto('Reintegro 25 %')).toHaveText(/^\+ARS 5\.850$/);
    // el día 14 junta pesos y dólares sin sumarlos: +131.800 en pesos y +80 en dólares, cada uno con su signo
    const dia14 = page.locator('#activityList .vm-dg', { hasText: 'lun 14 dic' });
    await expect(dia14.locator('.vm-dn')).toHaveText(['+ARS 131.800', '+$80']);
    // el día 16 gastó 19.500 y no tiene ingresos
    await expect(page.locator('#activityList .vm-dg', { hasText: 'mié 16 dic' }).locator('.vm-dn')).toHaveText(['−ARS 19.500']);
    // peso del gasto: 6 LED; el súper (mayor gasto en pesos) lleva los 6, la pizza 2, y el gasto en dólares (único) también 6
    await expect(fila(page, 'Supermercado de la semana').locator('.vm-wt i')).toHaveCount(6);
    await expect(fila(page, 'Supermercado de la semana').locator('.vm-wt i.on')).toHaveCount(6);
    await expect(fila(page, 'Pizza con amigos').locator('.vm-wt i.on')).toHaveCount(2);
    await expect(fila(page, 'Suscripción en dólares').locator('.vm-wt i.on')).toHaveCount(6);
    await expect(fila(page, 'Cobro de un trabajo').locator('.vm-wt')).toHaveCount(0);   // un ingreso no pesa como gasto
    // reintegro: cuelga de su compra (queda justo debajo), en verde, y la compra lleva su etiqueta
    const rf = page.locator('#activityList .vm-r.rf');
    await expect(rf).toHaveCount(1);
    await expect(rf).toHaveClass(/rfh/);
    await expect(rf).toContainText('Reintegro');
    expect(await page.evaluate(() => [...document.querySelectorAll('#activityList .vm-r')].map((r) => r.querySelector('.act-name').firstChild.textContent).slice(3, 5))).toEqual(['Farmacia', 'Reintegro 25 % · Farmacia']);
    await expect(fila(page, 'Farmacia').filter({ hasNotText: '25 % ·' }).locator('.disc-tag-refund')).toContainText('reintegro 25%');
    // pendiente: etiqueta, y se ve su monto pero sin pintarse como pagado
    await expect(fila(page, 'Cuota del gimnasio')).toHaveClass(/pnd/);
    await expect(fila(page, 'Cuota del gimnasio').locator('.txn-pending-badge')).toHaveText('Pendiente');
    await expect(monto('Cuota del gimnasio')).toHaveText(/^−ARS 32\.000$/);
    // pulgares y veredicto
    await expect(fila(page, 'Pizza con amigos').locator('.vm-vd .b')).toHaveAttribute('aria-pressed', 'true');
    await expect(fila(page, 'Farmacia').filter({ hasNotText: '25 % ·' }).locator('.vm-vd .g')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#activityList .vm-r.cut')).toHaveCount(2);
    await expect(fila(page, 'Cobro de un trabajo').locator('.vm-vd')).toHaveCount(0);   // un ingreso no se califica
    expect(consoleErrors).toEqual([]);
  });

  test('flujos de siempre: marcar recortable, filtrar, ordenar, plegar, editar, eliminar y cargar un movimiento nuevo', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    // marcar «Carga SUBE» como recortable: se guarda y el total sube a 22.500
    await fila(page, 'Carga SUBE').locator('.vm-vd .b').click();
    await expect(fila(page, 'Carga SUBE').locator('.vm-vd .b')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => S.transactions.find((t) => t.id === 'm2').verdict)).toBe('bad');
    await expect.poll(async () => digitos(await page.locator('#txnHistBadTotal b').textContent())).toBe('22500');
    await fila(page, 'Carga SUBE').locator('.vm-vd .b').click();   // y se desmarca
    expect(await page.evaluate(() => S.transactions.find((t) => t.id === 'm2').verdict)).toBeUndefined();
    // el total recortable filtra solo los recortables; otro toque vuelve a todos
    const rec = page.locator('#txnHistBadTotal');
    await rec.click();
    await expect(filas(page)).toHaveCount(2);
    await expect(rec).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#txnHistVerdictSel')).toHaveValue('bad');
    await rec.click();
    await expect(filas(page)).toHaveCount(NFILAS);
    await expect(page.locator('#txnHistVerdictSel')).toHaveValue('');
    // categoría
    await page.selectOption('#txnHistCatFilter', 'health');
    await expect(filas(page)).toHaveCount(2);   // gimnasio + farmacia
    await page.selectOption('#txnHistCatFilter', '');
    await expect(filas(page)).toHaveCount(NFILAS);
    // veredicto «Sin clasificar»: los gastos sin pulgar (no recortables ni valiosos) y sin programados de vista previa
    await page.selectOption('#txnHistVerdictSel', 'none');
    await expect(filas(page)).toHaveCount(5);
    await page.selectOption('#txnHistVerdictSel', '');
    // por monto: sin encabezados de día, de mayor a menor, con la fecha en cada subtítulo
    await page.selectOption('#txnHistSortSel', 'amount');
    await expect(page.locator('#activityList .vm-dg')).toHaveCount(0);
    await expect(filas(page).first()).toContainText('Cobro de un trabajo');
    await expect(filas(page).first().locator('.act-date')).toContainText('14');
    await expect(page.locator('#vmSub')).toContainText('de mayor a menor monto');
    await page.selectOption('#txnHistSortSel', 'date');
    await expect(page.locator('#activityList .vm-dg')).toHaveCount(5);
    // plegar y desplegar con el botón del encabezado (el de siempre)
    await page.click('#vmFold');
    await expect(page.locator('#activityList')).toHaveClass(/collapsed/);
    await expect(page.locator('#vmFold')).toHaveAttribute('aria-expanded', 'false');
    await page.click('#vmFold');
    await expect(page.locator('#activityList')).not.toHaveClass(/collapsed/);
    // editar: abre el formulario de siempre con el movimiento
    await fila(page, 'Pizza con amigos').locator('button[title="Editar"]').click();
    await expect(page.locator('#modal-edit-txn')).toHaveClass(/open/);
    await expect(page.locator('#editTxnName')).toHaveValue('Pizza con amigos');
    // eliminar: pide confirmación y lo saca de la lista y del estado
    page.once('dialog', (d) => d.accept());
    await page.locator('#modal-edit-txn button', { hasText: 'Eliminar' }).click();
    await expect(fila(page, 'Pizza con amigos')).toHaveCount(0);
    await expect(filas(page)).toHaveCount(NFILAS - 1);
    expect(await page.evaluate(() => S.transactions.some((t) => t.id === 'm1'))).toBe(false);
    await expect.poll(async () => digitos(await page.locator('#txnHistBadTotal b').textContent())).toBe('3000');   // ya sin la pizza
    // «+ Movimiento» del encabezado abre el alta
    await page.locator('.vm-head .vm-btn').click();
    await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
    expect(consoleErrors).toEqual([]);
  });

  test('un nombre con código se ve como texto: no se ejecuta ni arma HTML', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    const f = fila(page, 'Mate');
    await expect(f.locator('.act-name')).toContainText('<img src=x onerror="window.__xss=1">Mate');
    await expect(f.locator('.act-name img')).toHaveCount(0);
    await expect(page.locator('#activityList img')).toHaveCount(0);
    await expect(f.locator('button[title="Editar"]')).toHaveAttribute('aria-label', 'Editar ' + XSS);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(consoleErrors).toEqual([]);
  });

  test('estado vacío: mensaje con salida a «+ Movimiento»; y con filtros que no dejan nada, otro mensaje', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page, { vacio: true });
    await abrir(page);
    const vacio = page.locator('#activityEmpty');
    await expect(vacio).toBeVisible();
    await expect(vacio.locator('b')).toHaveText('Todavía no hay movimientos en diciembre');
    await expect(vacio.locator('p')).toContainText('Cada gasto o ingreso que cargues aparece acá');
    await expect(vacio.locator('.vm-ei')).toBeVisible();
    await expect(filas(page)).toHaveCount(0);
    await expect(page.locator('#txnHistBadTotal')).toBeHidden();
    await foto(page, 'app-movimientos-vacio');
    await vacio.locator('.vm-btn').click();
    await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
    await page.evaluate(() => closeModal('modal-add-txn'));
    // con datos pero un filtro que no deja nada
    await poner(page);
    await page.selectOption('#txnHistVerdictSel', 'good');
    await page.selectOption('#txnHistCatFilter', 'ai');
    await expect(filas(page)).toHaveCount(0);
    await expect(vacio.locator('b')).toHaveText('Ningún movimiento coincide con estos filtros');
    await expect(vacio.locator('.vm-btn')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('celular (390 px): sin desborde, filas en dos renglones y todo adentro de la pieza', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sembrar(page);
    await abrir(page);
    await fotoMitad(page, 'app-movimientos-mitad');
    await expect(filas(page)).toHaveCount(NFILAS);
    expect(await sinScrollH(page)).toBe(true);
    const host = await page.locator('#ov-historial-host').boundingBox();
    for (const f of await page.locator('#activityList .vm-r, #activityList .vm-dg, #txnHistBadTotal, .vm-head').all()) {
      const b = await f.boundingBox(); if (!b) continue;
      expect(b.x, 'no se sale por la izquierda').toBeGreaterThanOrEqual(host.x - 1);
      expect(b.x + b.width, 'no se sale por la derecha').toBeLessThanOrEqual(host.x + host.width + 1);
    }
    // en angosto, los pulgares van debajo del nombre y el monto a la derecha
    const pizza = fila(page, 'Pizza con amigos');
    const nm = await pizza.locator('.vm-nm').boundingBox(), vd = await pizza.locator('.vm-vd').boundingBox(), am = await pizza.locator('.vm-am').boundingBox();
    expect(vd.y).toBeGreaterThan(nm.y + nm.height - 2);
    expect(am.x).toBeGreaterThan(nm.x + nm.width - 2);
    // un ingreso (sin pulgares): el lápiz sube a la fila del monto
    const cobro = fila(page, 'Cobro de un trabajo');
    const eb = await cobro.locator('.vm-ibtn').boundingBox(), cb = await cobro.locator('.vm-am').boundingBox();
    expect(Math.abs(eb.y - cb.y)).toBeLessThan(30);
    await foto(page, 'app-movimientos');
    expect(consoleErrors).toEqual([]);
  });

  test('movimiento: la entrada corre al abrir y los repintados por cambio de datos quedan quietos; con reduced-motion todo está apagado', async ({ cmPage: page, consoleErrors }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await sembrar(page);
    await abrir(page);
    const nombre = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).animationName, sel);
    expect(await nombre('#activityList .vm-r')).toContain('vm-rise');
    expect(await nombre('.vm-hc')).toBe('vm-hcl');
    expect(await nombre('#activityList .vm-r.cut')).toContain('vm-rise');
    // pasada la entrada, un cambio de datos (marcar un pulgar) repinta sin volver a animar las filas
    await expect.poll(async () => { await page.evaluate(() => renderActivity()); return page.locator('#ov-historial-host').evaluate((h) => h.classList.contains('vm-still')); }, { timeout: 8000 }).toBe(true);
    expect(await nombre('#activityList .vm-r')).toBe('none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { _vmSig = ''; renderActivity(); });
    for (const sel of ['.vm-hc', '.vm-btn', '#txnHistBadTotal', '#activityList .vm-r', '#activityList .vm-wt i.on', '#activityList .vt-led i.on', '#activityList .vm-r.cut']) expect(await nombre(sel), sel).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.vm-scan')).display)).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#activityList .vm-r.cut'), '::before').animationName)).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#txnHistBadTotal'), '::after').animationName)).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.vm')).animationName)).toBe('none');
    expect(consoleErrors).toEqual([]);
  });
});
