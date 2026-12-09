// Cierre del mes (L4): card «✦ Cierre de <mes>» arriba de Finanzas, del día 1 al 7. Tres pasos: el mes en números, qué fue recortable (👍/👎 de
// Movimientos) y topes del mes nuevo (tope actual − 👎, redondeado a $ 5.000). Nada se aplica hasta «Cerrar <mes>».
// Datos de ejemplo = los de la maqueta (27% de ahorro vs 23%, $ 92.000 recortables sobre $ 1.000.000 marcados = 9%, marcaste el 70% del gasto).
// Con CIERRE_SHOTS=<carpeta> guarda capturas de la card en 1280 y 390.
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const fs = require('fs');

const SHOTS = process.env.CIERRE_SHOTS || '';
const D = (y, m, d) => new Date(y, m - 1, d, 12, 0);
const sinScrollH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const card = (page) => page.locator('#cierre-mes');
const refrescar = (page) => page.evaluate(() => renderCierreMes());

let n = 0;
const tx = (type, amount, date, category, verdict) => Object.assign({ id: 't' + (++n), type, amount, currency: 'ARS', date, category, name: 'ej' }, verdict ? { verdict } : {});
function gasto(out, mk, cat, { good = 0, bad = 0, sin = 0 }) {
  if (good) out.push(tx('expense', good, mk + '-10', cat, 'good'));
  if (bad) out.push(tx('expense', bad, mk + '-11', cat, 'bad'));
  if (sin) out.push(tx('expense', sin, mk + '-12', cat));
}
const rs = (id, category, amount) => ({ id, name: category, category, amount });
const fx = (id, category, v1, v2, v3 = 1) => ({ id, name: category, category, unit: 'u', v1, v2, v3 });

// Escenario de la maqueta. Ahorro: jun 18, jul 25, ago 21, sep 24, oct 24, nov 27 (1.950.000 de ingresos, 1.420.000 de gasto).
function escenarioMaqueta() {
  const t = [];
  [['2026-06', 820000], ['2026-07', 750000]].forEach(([mk, g]) => { t.push(tx('income', 1000000, mk + '-05', 'Sueldo')); gasto(t, mk, 'food', { sin: g }); });
  [['2026-08', 790000], ['2026-09', 760000], ['2026-10', 760000]].forEach(([mk, g]) => {
    t.push(tx('income', 1000000, mk + '-05', 'Sueldo'));
    gasto(t, mk, 'delivery', { sin: 65000 }); gasto(t, mk, 'salidas', { sin: 110000 }); gasto(t, mk, 'subs', { sin: 34000 }); gasto(t, mk, 'ropa', { sin: 72000 });
    if (mk === '2026-09') gasto(t, mk, 'food', { good: 90000, bad: 10000, sin: g - 281000 - 100000 }); else gasto(t, mk, 'food', { sin: g - 281000 });
  });
  t.push(tx('income', 1950000, '2026-11-05', 'Sueldo'));
  gasto(t, '2026-11', 'delivery', { good: 26000, bad: 52000, sin: 12000 });
  gasto(t, '2026-11', 'salidas', { good: 118000, bad: 6000, sin: 9000 });
  gasto(t, '2026-11', 'subs', { good: 29000, bad: 12000 });
  gasto(t, '2026-11', 'ropa', { good: 4000, sin: 24000 });
  gasto(t, '2026-11', 'food', { good: 731000, bad: 22000, sin: 375000 });
  const lineas = (suf) => ({
    fixed: [fx('f1' + suf, 'delivery', 1000, 20), fx('f2' + suf, 'delivery', 5000, 9)],   // delivery 20.000 + 45.000 = 65.000
    reserved: [rs('r1' + suf, 'subs', 35000), rs('r2' + suf, 'salidas', 130000), rs('r3' + suf, 'ropa', 40000)],
  });
  return { tx: t, budgets: { '2026-11': lineas('n'), '2026-12': lineas('d') } };
}

// Bordes: cada categoría ejercita una rama de la regla.
function escenarioBordes() {
  const t = [tx('income', 1000000, '2026-11-05', 'Sueldo')];
  gasto(t, '2026-11', 'subs', { good: 29000, bad: 12000 });         // 35.000 − 12.000 = 23.000 → 25.000
  gasto(t, '2026-11', 'delivery', { good: 26000, bad: 52000, sin: 12000 });   // 65.000 − 52.000 = 13.000 → 15.000
  gasto(t, '2026-11', 'stream', { bad: 30000 });                    // 10.000 − 30.000 < 0 → $ 0
  gasto(t, '2026-11', 'gym', { good: 20000 });                      // sin 👎 → mantener
  gasto(t, '2026-11', 'hobby', { good: 17500, bad: 2500 });         // 30.000 − 2.500 = 27.500 → 30.000: no baja → mantener
  gasto(t, '2026-11', 'ropa', { good: 4000, sin: 24000 });          // marcó el 14% → sin sugerencia
  gasto(t, '2026-11', 'mitad', { bad: 10000, sin: 10000 });         // marcó exactamente el 50% → sí sugiere: 20.000 − 10.000 = 10.000
  gasto(t, '2026-11', 'empate', { bad: 7500 });                     // 50.000 − 7.500 = 42.500 → empate hacia arriba: 45.000
  gasto(t, '2026-11', 'food', { good: 100000 });                    // sin tope → no se sugiere
  const budgets = { '2026-12': {
    fixed: [],
    reserved: [rs('b1', 'subs', 35000), rs('b2', 'delivery', 65000), rs('b3', 'stream', 10000), rs('b4', 'gym', 20000), rs('b5', 'hobby', 30000),
      rs('b6', 'ropa', 40000), rs('b7', 'mitad', 20000), rs('b8', 'empate', 50000), rs('b9', 'vacia', 50000)],   // 'vacia': tiene tope pero no gastó en noviembre → no aparece
  } };
  return { tx: t, budgets };
}

async function sembrar(page, esc, { hoy = D(2026, 12, 2) } = {}) {
  await page.clock.setFixedTime(hoy);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await page.evaluate(({ esc }) => {
    ensureTxnCategories();   // primero las de fábrica: si no, la primera llamada pisa las de ejemplo
    const cats = { food: ['Comida', '🍽️'], delivery: ['Delivery', '🛵'], salidas: ['Salidas', '🍻'], subs: ['Suscripciones', '📺'], ropa: ['Ropa', '👕'], stream: ['Streaming', '🎬'], gym: ['Gimnasio', '🏋️'], hobby: ['Hobby', '🎨'], mitad: ['Mitad', '½'], empate: ['Empate', '⚖️'], vacia: ['Vacía', '∅'] };
    Object.entries(cats).forEach(([id, [label, icon]]) => { S.txnCategories[id] = { label, icon, color: '#38BDF8' }; });
    if (typeof _invalidateCatCache === 'function') _invalidateCatCache();
    S.transactions = esc.tx; S.cardCharges = []; S.budgets = JSON.parse(JSON.stringify(esc.budgets)); S.seasonals = []; S.purchaseFunds = []; S.monthClosings = {};
    saveState();
  }, { esc });
  await page.evaluate(() => switchTab('finanzas', document.querySelector('.nav-btn[data-tab="finanzas"]')));
  await refrescar(page);
}
const presupuesto = (page, mk) => page.evaluate((m) => JSON.parse(JSON.stringify(S.budgets[m])), mk);
const totalDic = (page) => page.evaluate(() => _budgetMonthTotal('2026-12'));
const fila = (page, cat) => page.locator(`#cierre-mes .cmc-sug[data-sug="${cat}"]`);
const tildar = (page, cat) => page.locator(`#cierre-mes input[data-cat="${cat}"]`);
const peso = (n) => '$ ' + n.toLocaleString('es-AR');

test.describe('cierre del mes', () => {
  test('aparece solo del 1 al 7, cerrando el mes anterior; fuera de la ventana no hay nada en la card', async ({ cmPage, consoleErrors }) => {
    await sembrar(cmPage, escenarioMaqueta(), { hoy: D(2026, 12, 8) });
    await expect(card(cmPage)).toBeHidden();
    expect(await card(cmPage).evaluate(el => el.innerHTML)).toBe('');
    for (const dia of [1, 4, 7]) {
      await cmPage.clock.setFixedTime(D(2026, 12, dia)); await refrescar(cmPage);
      await expect(card(cmPage)).toBeVisible();
      await expect(card(cmPage).locator('.brj-ttl')).toContainText('✦ Cierre de noviembre');
    }
    await cmPage.clock.setFixedTime(D(2026, 12, 8)); await refrescar(cmPage);
    await expect(card(cmPage)).toBeHidden();
    // en enero cierra diciembre del año anterior
    await cmPage.clock.setFixedTime(D(2027, 1, 3)); await refrescar(cmPage);
    await expect(card(cmPage)).toBeHidden();   // sin movimientos de diciembre: no hay qué cerrar
    expect(await cmPage.evaluate(() => cierreMesVentana('2027-01-03'))).toEqual({ nuevoMes: '2027-01', mes: '2026-12' });
    expect(await cmPage.evaluate(() => cierreMesVentana('2026-12-08'))).toBeNull();
    expect(consoleErrors).toEqual([]);
  });

  test('queda arriba de todo en Finanzas', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const antes = await cmPage.evaluate(() => { const c = document.getElementById('cierre-mes'); return c.previousElementSibling.className + '|' + c.nextElementSibling.className; });
    expect(antes).toContain('tab-header');
    // (la frase de identidad que venía debajo se sacó a pedido del usuario: solo importa que quede justo debajo del encabezado)
  });

  test('paso 1 · el mes en números: 27% vs promedio de ago a oct (23%), montos, presupuesto y serie de 6 meses', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const p1 = card(cmPage).locator('.cmc-s1');
    await expect(p1.locator('h4')).toHaveText('1 · Noviembre en números');
    await expect(p1.locator('.cmc-big b')).toHaveText('27%');
    await expect(p1.locator('.cmc-cmp')).toContainText('▲ 4 puntos sobre tu promedio de ago a oct (23%)');
    const lns = p1.locator('.cmc-ln');
    await expect(lns.nth(0)).toContainText(peso(1950000));
    await expect(lns.nth(1)).toContainText(peso(1420000));
    await expect(lns.nth(2)).toContainText(peso(530000));
    await expect(lns.nth(3).locator('em')).toHaveText('1 de 4');   // solo Ropa quedó dentro del tope en noviembre
    await expect(p1.locator('.cmc-cols > div')).toHaveCount(6);
    expect(await p1.locator('.cmc-cols > div b').allTextContents()).toEqual(['18', '25', '21', '24', '24', '27']);
    expect(await p1.locator('.cmc-cols > div small').allTextContents()).toEqual(['jun', 'jul', 'ago', 'sep', 'oct', 'nov']);
    await expect(p1.locator('.cmc-cols s')).toHaveCount(1);   // línea del promedio
  });

  test('paso 1 · sin 3 meses anteriores con ingresos no se inventa el promedio; mes sin ingresos no calcula el % (honesto)', async ({ cmPage }) => {
    const esc = escenarioMaqueta();
    esc.tx = esc.tx.filter(t => !(t.type === 'income' && t.date.startsWith('2026-09')));   // septiembre sin ingresos
    await sembrar(cmPage, esc);
    const p1 = card(cmPage).locator('.cmc-s1');
    await expect(p1.locator('.cmc-big b')).toHaveText('27%');
    await expect(p1.locator('.cmc-cmp')).toContainText('no hay 3 meses anteriores con ingresos');
    await expect(p1.locator('.cmc-cmp')).not.toContainText('puntos');
    expect(await p1.locator('.cmc-cols > div b').allTextContents()).toEqual(['18', '25', '21', '—', '24', '27']);
    await expect(p1.locator('.cmc-cols s')).toHaveCount(0);
    // noviembre sin ingresos: no hay % que mostrar
    const sin = escenarioMaqueta(); sin.tx = sin.tx.filter(t => !(t.type === 'income' && t.date.startsWith('2026-11')));
    await sembrar(cmPage, sin);
    await expect(card(cmPage).locator('.cmc-s1')).toContainText('sin ingresos no se puede calcular cuánto ahorraste');
    await expect(card(cmPage).locator('.cmc-big')).toHaveCount(0);
  });

  test('paso 2 · recortable: $ 92.000 = 9% de lo marcado, marcaste el 70%, barra y desglose por categoría', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const p2 = card(cmPage).locator('.cmc-23 .cie-stp').nth(0);
    await expect(p2.locator('h4')).toHaveText('2 · Qué fue recortable');
    await expect(p2.locator('.cmc-rk')).toContainText(peso(92000));
    await expect(p2.locator('.cmc-rk')).toContainText('9% de lo que marcaste');
    await expect(p2.locator('.cmc-pct')).toHaveText('marcaste el 70% del gasto');
    await expect(p2.locator('.cmc-leg')).toContainText('vale la pena ' + peso(908000));
    await expect(p2.locator('.cmc-leg')).toContainText('recortable ' + peso(92000));
    await expect(p2.locator('.cmc-leg')).toContainText('sin marcar ' + peso(420000));
    const flex = await p2.locator('.cmc-stack.big i').evaluateAll(els => els.map(e => +e.style.flexGrow));
    expect(flex).toEqual([908000, 92000, 420000]);
    const cat = (nombre) => p2.locator('.cmc-sb', { hasText: nombre });
    await expect(cat('Delivery')).toContainText('+38%');
    await expect(cat('Delivery')).toContainText(peso(90000) + ' · prom. ' + peso(65000));
    await expect(cat('Delivery').locator('.cmc-v')).toHaveText(peso(52000) + ' · ' + peso(12000));
    await expect(cat('Salidas')).toContainText('+21%');
    await expect(cat('Suscripciones')).toContainText('+21%');
    await expect(cat('Suscripciones').locator('.cmc-v')).toHaveText(peso(12000) + ' · todo marcado');
    await expect(cat('Ropa')).toContainText('−61%');
    await expect(cat('Ropa').locator('.cmc-v')).toHaveText('— · ' + peso(24000));
    // pie: % recortable por mes (sep con 10%, oct sin marcas, nov 9%)
    expect(await p2.locator('.cmc-foot .cmc-m span').allTextContents()).toEqual(['10%sep', '—oct', '9%nov']);
  });

  test('una sola fuente: el recortable y los montos coinciden con los números de Reportes y con la suma por categoría', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const r = await cmPage.evaluate(() => {
      const rango = CMReportes.repRango('mensual', '2026-11'), eco = CMReportes.repKpiEconomia(_rvDatos(rango, null, getActiveDate()), rango, null);
      return { inutiles: eco.utilidad.inutiles, utiles: eco.utilidad.utiles, pct: eco.utilidad.pctClasificado, ahorro: eco.tasaAhorro.valor, cats: _cmcM.m2.cats.map(c => ({ bad: c.bad, good: c.good })) };
    });
    expect(r.cats.reduce((s, c) => s + c.bad, 0)).toBe(r.inutiles);
    expect(r.cats.reduce((s, c) => s + c.good, 0)).toBe(r.utiles);
    expect(r.inutiles).toBe(92000); expect(r.pct).toBe(70); expect(Math.round(r.ahorro)).toBe(27);
  });

  test('paso 3 · topes de diciembre = tope actual − 👎, a $ 5.000; las tres sugerencias vienen tildadas y el total se recalcula en vivo', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const p3 = card(cmPage).locator('.cmc-23 .cie-stp').nth(1);
    await expect(p3.locator('h4')).toHaveText('3 · Topes de diciembre');
    // Delivery 65.000 − 52.000 = 13.000 → 15.000 · Suscripciones 35.000 − 12.000 = 23.000 → 25.000 · Salidas 130.000 − 6.000 = 124.000 → 125.000
    await expect(fila(cmPage, 'delivery')).toContainText(peso(65000) + ' → ' + peso(15000));
    await expect(fila(cmPage, 'subs')).toContainText(peso(35000) + ' → ' + peso(25000));
    await expect(fila(cmPage, 'salidas')).toContainText(peso(130000) + ' → ' + peso(125000));
    await expect(p3.locator('.cmc-few')).toContainText('Ropa: sin sugerencia');
    await expect(p3.locator('.cmc-few')).toContainText('Marcaste el 14% · faltan ' + peso(24000) + ' por marcar');
    await expect(p3.locator('.cmc-sug')).toHaveCount(3);
    expect(await cmPage.locator('#cierre-mes .cmc-sug input.cie-cb:checked').count()).toBe(3);
    const total = p3.locator('[data-cmc-total]');
    await expect(p3.locator('.cmc-tot')).toContainText('Presupuesto de diciembre');
    await expect(total).toHaveText(peso(205000));   // 270.000 − 50.000 − 10.000 − 5.000
    await tildar(cmPage, 'delivery').uncheck();
    await expect(total).toHaveText(peso(255000));
    await expect(fila(cmPage, 'delivery')).toHaveClass(/off/);
    await tildar(cmPage, 'delivery').check();
    await expect(total).toHaveText(peso(205000));
    await expect(p3.locator('.cie-btn')).toHaveText('Cerrar noviembre');
  });

  test('bordes de la regla: 0 si no queda margen, mantener sin 👎 o si no baja, empate hacia arriba, exactamente 50% sí sugiere, sin tope no se sugiere', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioBordes());
    const p3 = card(cmPage).locator('.cmc-23 .cie-stp').nth(1);
    await expect(fila(cmPage, 'subs')).toContainText(peso(35000) + ' → ' + peso(25000));
    await expect(fila(cmPage, 'delivery')).toContainText(peso(65000) + ' → ' + peso(15000));   // marcó el 87%: sugiere
    await expect(fila(cmPage, 'stream')).toContainText(peso(10000) + ' → ' + peso(0));
    await expect(fila(cmPage, 'stream')).toContainText('lo recortable cubre todo el tope');
    await expect(fila(cmPage, 'empate')).toContainText(peso(50000) + ' → ' + peso(45000));
    await expect(fila(cmPage, 'mitad')).toContainText(peso(20000) + ' → ' + peso(10000));
    await expect(p3.locator('.cmc-keep', { hasText: 'Gimnasio' })).toContainText('mantener ' + peso(20000));
    await expect(p3.locator('.cmc-keep', { hasText: 'Gimnasio' })).toContainText('nada recortable');
    await expect(p3.locator('.cmc-keep', { hasText: 'Hobby' })).toContainText('mantener ' + peso(30000));   // 27.500 redondea a 30.000: no baja
    await expect(p3.locator('.cmc-few', { hasText: 'Ropa' })).toContainText('sin sugerencia');
    await expect(p3).not.toContainText('Vacía');   // con tope pero sin gasto: no aparece
    await expect(p3).not.toContainText('Comida');  // gasto sin tope: no se sugiere
    // orden: primero las que bajan (más ahorro arriba), después mantener, después sin sugerencia
    const orden = await p3.locator('.cmc-sug, .cmc-keep, .cmc-few').evaluateAll(els => els.map(e => e.className.split(' ')[0]));
    expect(orden).toEqual(['cmc-sug', 'cmc-sug', 'cmc-sug', 'cmc-sug', 'cmc-sug', 'cmc-keep', 'cmc-keep', 'cmc-few']);
    // topes de diciembre sumados: 35 + 65 + 10 + 20 + 30 + 40 + 20 + 50 + 50 = 320.000
    expect(await cmPage.evaluate(() => _cmcM.totalBase)).toBe(320000);
  });

  test('nada se aplica hasta «Cerrar»: tildar y destildar no toca los presupuestos; Cerrar escribe solo lo tildado, guarda el cierre con id y se puede deshacer', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const antes = await presupuesto(cmPage, '2026-12'), antesNov = await presupuesto(cmPage, '2026-11');
    await tildar(cmPage, 'salidas').uncheck();   // Salidas queda como está
    await tildar(cmPage, 'delivery').uncheck(); await tildar(cmPage, 'delivery').check();
    expect(await presupuesto(cmPage, '2026-12')).toEqual(antes);
    expect(await cmPage.evaluate(() => S.monthClosings)).toEqual({});
    await card(cmPage).locator('.cie-btn', { hasText: 'Cerrar noviembre' }).click();
    // Dic: delivery 65.000 → 15.000 (se baja de la línea más grande hacia la más chica), subs 35.000 → 25.000, salidas intacta
    const dic = await presupuesto(cmPage, '2026-12');
    expect(dic.fixed.map(l => [l.id, l.v1 * l.v2 * l.v3])).toEqual([['f1d', 15000], ['f2d', 0]]);
    expect(dic.reserved.map(l => [l.id, l.amount])).toEqual([['r1d', 25000], ['r2d', 130000], ['r3d', 40000]]);
    expect(dic.touched).toBe(true);
    expect(await presupuesto(cmPage, '2026-11')).toEqual(antesNov);   // el mes cerrado no se toca
    expect(await totalDic(cmPage)).toBe(270000 - 50000 - 10000);
    const c = await cmPage.evaluate(() => S.monthClosings['2026-11']);
    expect(c.id).toBeTruthy(); expect(c.mes).toBe('2026-11'); expect(c.nuevoMes).toBe('2026-12'); expect(c.deshechoAt).toBeUndefined();
    expect(c.topes.map(t => [t.cat, t.antes, t.despues]).sort()).toEqual([['delivery', 65000, 15000], ['subs', 35000, 25000]]);
    expect([c.totalAntes, c.totalDespues]).toEqual([270000, 210000]);
    await expect(card(cmPage).locator('.brj-ttl')).toContainText('Cierre de noviembre');
    await expect(card(cmPage)).toContainText('cambiaste 2 topes de diciembre');
    await expect(card(cmPage).locator('.cmc-sug')).toHaveCount(0);
    // deshacer: vuelve todo como estaba (salvo la marca de «tocado»)
    await card(cmPage).locator('.cmc-undo').click();
    const des = await presupuesto(cmPage, '2026-12');
    expect(des.fixed).toEqual(antes.fixed); expect(des.reserved).toEqual(antes.reserved);
    expect(des.touched).toBeUndefined();
    expect(await totalDic(cmPage)).toBe(270000);
    expect(await cmPage.evaluate(() => !!S.monthClosings['2026-11'].deshechoAt)).toBe(true);
    await expect(card(cmPage).locator('.cmc-sug')).toHaveCount(3);   // la card vuelve a ofrecer el cierre
  });

  test('deshacer no pisa lo que se editó después a mano', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    await card(cmPage).locator('.cie-btn', { hasText: 'Cerrar noviembre' }).click();
    await cmPage.evaluate(() => { S.budgets['2026-12'].reserved.find(l => l.id === 'r1d').amount = 22000; });   // Suscripciones editada a mano después
    await card(cmPage).locator('.cmc-undo').click();
    const dic = await presupuesto(cmPage, '2026-12');
    expect(dic.reserved.find(l => l.id === 'r1d').amount).toBe(22000);   // se respeta
    expect(dic.reserved.find(l => l.id === 'r2d').amount).toBe(130000);  // Salidas bajó a 125.000 y volvió
    expect(dic.fixed.map(l => l.v1 * l.v2)).toEqual([20000, 45000]);
  });

  test('cerrar sin tildar nada cierra el ritual sin cambiar ningún tope', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const antes = await presupuesto(cmPage, '2026-12');
    for (const c of ['delivery', 'subs', 'salidas']) await tildar(cmPage, c).uncheck();
    await expect(card(cmPage).locator('[data-cmc-total]')).toHaveText(peso(270000));
    await card(cmPage).locator('.cie-btn', { hasText: 'Cerrar noviembre' }).click();
    expect(await presupuesto(cmPage, '2026-12')).toEqual(antes);
    await expect(card(cmPage)).toContainText('cerraste noviembre sin cambiar ningún tope');
    expect(await cmPage.evaluate(() => S.monthClosings['2026-11'].topes)).toEqual([]);
  });

  test('persiste tras recargar: el cierre queda hecho, los topes nuevos siguen y se puede deshacer; el 8 ya no se ofrece', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    await card(cmPage).locator('.cie-btn', { hasText: 'Cerrar noviembre' }).click();
    await cmPage.clock.setFixedTime(D(2026, 12, 2));
    await cmPage.reload(); await waitForBoot(cmPage); await completeLoginOverlay(cmPage);
    await cmPage.evaluate(() => switchTab('finanzas', document.querySelector('.nav-btn[data-tab="finanzas"]')));
    await refrescar(cmPage);
    expect(await cmPage.evaluate(() => S.monthClosings['2026-11'].id)).toBeTruthy();
    expect(await totalDic(cmPage)).toBe(205000);
    await expect(card(cmPage)).toContainText('cambiaste 3 topes de diciembre');
    await card(cmPage).locator('.cmc-undo').click();
    expect(await totalDic(cmPage)).toBe(270000);
    await cmPage.clock.setFixedTime(D(2026, 12, 9)); await refrescar(cmPage);
    await expect(card(cmPage)).toBeHidden();
  });

  test('«Marcar los que faltan» abre Movimientos en noviembre filtrado en sin clasificar', async ({ cmPage }) => {
    await sembrar(cmPage, escenarioMaqueta());
    const link = card(cmPage).locator('.cmc-link');
    await expect(link).toContainText('Marcar los que faltan · ' + peso(420000) + ' sin marcar en noviembre');
    await link.click();
    await expect(cmPage.locator('#ov-budget')).toBeVisible();
    expect(await cmPage.evaluate(() => [txnActiveMonth, txnHistVerdictFilter])).toEqual(['2026-11', 'none']);
    await expect(cmPage.locator('#txnHistVerdictSel')).toHaveValue('none');
    const filas = await cmPage.locator('#activityList .txn-row, #activityList > *').count();
    expect(filas).toBeGreaterThan(0);
  });

  test('sin movimientos del mes anterior no hay nada que cerrar; el texto de las categorías se escapa', async ({ cmPage }) => {
    const esc = escenarioMaqueta();
    esc.tx = esc.tx.filter(t => !t.date.startsWith('2026-11'));
    await sembrar(cmPage, esc);
    await expect(card(cmPage)).toBeHidden();
    const xss = escenarioMaqueta();
    await sembrar(cmPage, xss);
    await cmPage.evaluate(() => { S.txnCategories.delivery.label = '<img src=x onerror="window.__xss=1">Delivery'; _invalidateCatCache(); renderCierreMes(); });
    await expect(card(cmPage).locator('img')).toHaveCount(0);
    expect(await cmPage.evaluate(() => window.__xss)).toBeUndefined();
  });

  for (const [nombre, ancho, alto] of [['1280', 1280, 900], ['390', 390, 3200]]) {
    test(`en ${nombre} px no hay scroll horizontal y la card entra en pantalla${SHOTS ? ' (con capturas)' : ''}`, async ({ cmPage }) => {
      await cmPage.setViewportSize({ width: ancho, height: alto });
      await sembrar(cmPage, escenarioMaqueta());
      await expect(card(cmPage)).toBeVisible();
      expect(await sinScrollH(cmPage)).toBe(true);
      const caja = await card(cmPage).boundingBox();
      expect(caja.x).toBeGreaterThanOrEqual(0); expect(caja.x + caja.width).toBeLessThanOrEqual(ancho + 0.5);
      const desborda = await card(cmPage).evaluate(el => [...el.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).map(e => e.className).slice(0, 5));
      expect(desborda).toEqual([]);
      if (ancho === 390) {   // casilla chica y al final, a la derecha de la fila
        const [cb, f] = await Promise.all([tildar(cmPage, 'delivery').boundingBox(), fila(cmPage, 'delivery').boundingBox()]);
        expect(cb.width).toBeLessThanOrEqual(18);
        expect(cb.x + cb.width).toBeGreaterThan(f.x + f.width * 0.8);
      }
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await card(cmPage).screenshot({ path: `${SHOTS}/cierre-${nombre}.png` }); }
    });
  }
});
