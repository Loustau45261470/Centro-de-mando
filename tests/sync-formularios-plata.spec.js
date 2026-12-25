// Ventanas de edición del presupuesto cuando entra un cambio del otro equipo con la ventana abierta: se aplica solo lo que se cambió
// en la ventana, y si el registro se borró afuera se avisa sin cerrar ni crear otro. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

const HOY = '2026-12-20';
const fijo = (id, name, v3) => ({ id, name, category: 'home', unit: 'kilos', v1: 20, v2: 0.5, v3 });
const reservado = (id, name, amount) => ({ id, name, category: 'home', amount });
const mesDe = (extra) => ({ fixed: [], reserved: [], seasonal: [], auto: false, touched: false, ...extra });

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
async function preparar(page, { budgets, seasonals = [], hoy = HOY }) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await page.evaluate(({ budgets, seasonals, hoy }) => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    window.getActiveDate = () => hoy;
    S.budgets = budgets; S.seasonals = seasonals;
    budgetActiveYear = +hoy.slice(0, 4); budgetActiveMonth = hoy.slice(0, 7);
    window.T = { toasts, remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
  }, { budgets, seasonals, hoy });
}
const remoto = (page, fn) => page.evaluate((f) => T.remoto(f), String(fn));
const toasts = (page) => page.evaluate(() => T.toasts);
const leer = (page, fn) => page.evaluate((f) => JSON.parse(JSON.stringify((0, eval)('(' + f + ')')() ?? null)), String(fn));
const abierta = (page, id) => expect(page.locator('#' + id)).toHaveClass(/open/);
const cerrada = (page, id) => expect(page.locator('#' + id)).not.toHaveClass(/open/);
const guardarEn = (page, modal) => page.locator(`#${modal} button.btn-primary`).click();

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

test.describe('ventana: gasto fijo', () => {
  const guardar = (page) => guardarEn(page, 'modal-budget-fixed');
  const lista = (page) => leer(page, () => S.budgets['2026-12'].fixed);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, { budgets: { '2026-12': mesDe({ fixed: [fijo('f1', 'Carne', 1000), fijo('f2', 'Pan', 200)] }), '2027-01': mesDe({ fixed: [fijo('2027-01:f1', 'Carne', 1000)] }) } });
    await cmPage.evaluate(() => openBudgetFixed('f1'));
  });

  test('nombre cambiado acá; monto y orden cambiados afuera (y otro mes elegido): quedan los dos en su ítem', async ({ cmPage }) => {
    await cmPage.fill('#budgetFixedName', 'Carne magra');
    await remoto(cmPage, (s) => { const f = s.budgets['2026-12'].fixed; f[0].v3 = 1500; f.reverse(); });
    await cmPage.evaluate(() => { budgetActiveMonth = '2027-01'; });
    await guardar(cmPage);
    expect((await lista(cmPage)).find((x) => x.id === 'f1')).toEqual(fijo('f1', 'Carne magra', 1500));
    expect(await leer(cmPage, () => S.budgets['2027-01'].fixed)).toEqual([fijo('2027-01:f1', 'Carne', 1000)]);
    await cerrada(cmPage, 'modal-budget-fixed');
  });

  test('mismo campo cambiado en los dos: gana lo que se guarda acá', async ({ cmPage }) => {
    await cmPage.fill('#budgetFixedV3', '1.100,5');
    await remoto(cmPage, (s) => { const it = s.budgets['2026-12'].fixed[0]; it.v3 = 9999; it.v1 = 30; });
    await guardar(cmPage);
    expect((await lista(cmPage))[0]).toEqual({ ...fijo('f1', 'Carne', 1100.5), v1: 30 });
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea ni pisa otro', async ({ cmPage }) => {
    await cmPage.fill('#budgetFixedName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.budgets['2026-12'].fixed.shift(); });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este gasto fijo se borró en el otro equipo']);
    expect(await lista(cmPage)).toEqual([fijo('f2', 'Pan', 200)]);
    await abierta(cmPage, 'modal-budget-fixed');
    await expect(cmPage.locator('#budgetFixedName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre, y el alta sigue agregando', async ({ cmPage }) => {
    await cmPage.fill('#budgetFixedV3', '1200');
    await guardar(cmPage);
    await cmPage.evaluate(() => openBudgetFixed());
    await cmPage.fill('#budgetFixedName', 'Leche');
    await guardar(cmPage);
    const l = await lista(cmPage);
    expect(l.slice(0, 2)).toEqual([fijo('f1', 'Carne', 1200), fijo('f2', 'Pan', 200)]);
    expect(l.map((x) => x.name)).toEqual(['Carne', 'Pan', 'Leche']);
    expect(await leer(cmPage, () => [S.budgets['2026-12'].touched, S.budgets['2027-01']])).toEqual([true, mesDe({ fixed: [fijo('2027-01:f1', 'Carne', 1000)] })]);
    expect(await toasts(cmPage)).toEqual(['Ítem fijo guardado', 'Ítem fijo guardado']);
  });
});

test.describe('ventana: gasto reservado', () => {
  const guardar = (page) => guardarEn(page, 'modal-budget-reserved');
  const lista = (page) => leer(page, () => S.budgets['2026-12'].reserved);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, { budgets: { '2026-12': mesDe({ reserved: [reservado('r1', 'Seguro', 500), reservado('r2', 'Luz', 80)] }) } });
    await cmPage.evaluate(() => openBudgetReserved('r1'));
  });

  test('nombre cambiado acá; monto, categoría y orden cambiados afuera (y otro mes elegido): quedan todos', async ({ cmPage }) => {
    await cmPage.fill('#budgetReservedName', 'Seguro auto');
    await remoto(cmPage, (s) => { const r = s.budgets['2026-12'].reserved; r[0].amount = 700; r[0].category = 'other'; r.reverse(); });
    await cmPage.evaluate(() => { budgetActiveMonth = '2027-01'; });
    await guardar(cmPage);
    expect((await lista(cmPage)).find((x) => x.id === 'r1')).toEqual({ ...reservado('r1', 'Seguro auto', 700), category: 'other' });
    await cerrada(cmPage, 'modal-budget-reserved');
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea ni pisa otro', async ({ cmPage }) => {
    await cmPage.fill('#budgetReservedAmount', '999');
    await remoto(cmPage, (s) => { s.budgets['2026-12'].reserved.shift(); });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este gasto reservado se borró en el otro equipo']);
    expect(await lista(cmPage)).toEqual([reservado('r2', 'Luz', 80)]);
    await abierta(cmPage, 'modal-budget-reserved');
    await expect(cmPage.locator('#budgetReservedAmount')).toHaveValue('999');
  });

  test('sin cambios afuera guarda como siempre, y el alta sigue agregando', async ({ cmPage }) => {
    await cmPage.fill('#budgetReservedAmount', '1.250,5');
    await guardar(cmPage);
    await cmPage.evaluate(() => openBudgetReserved());
    await cmPage.fill('#budgetReservedName', 'Gas');
    await guardar(cmPage);
    const l = await lista(cmPage);
    expect(l.slice(0, 2)).toEqual([reservado('r1', 'Seguro', 1250.5), reservado('r2', 'Luz', 80)]);
    expect(l.map((x) => x.name)).toEqual(['Seguro', 'Luz', 'Gas']);
  });
});

const estacional = (extra) => ({ id: 's1', name: 'Navidad', month: 12, category: 'home', amount: 1000, ...extra });
const linea = (mk, extra) => ({ id: mk + ':est:s1', seasonalId: 's1', name: 'Navidad', category: 'home', amount: 1000, ...extra });
const conEstacional = () => ({ budgets: { '2026-12': mesDe({ seasonal: [linea('2026-12')] }), '2027-01': mesDe(), '2027-12': mesDe({ seasonal: [linea('2027-12')] }) }, seasonals: [estacional()] });
const lineas = (page) => leer(page, () => ['2026-12', '2027-01', '2027-12'].map((k) => S.budgets[k].seasonal));

test.describe('ventana: estacional', () => {
  const guardar = (page) => guardarEn(page, 'modal-seasonal');
  const lista = (page) => leer(page, () => S.seasonals);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, conEstacional());
    await cmPage.evaluate(() => openSeasonal('s1'));
  });

  test('nombre cambiado acá; monto y categoría cambiados afuera: quedan todos, también en las líneas de los meses', async ({ cmPage }) => {
    await cmPage.fill('#seasonalName', 'Regalos');
    await remoto(cmPage, (s) => { s.seasonals[0].amount = 1800; s.seasonals[0].category = 'other'; s.seasonals.unshift({ id: 's0', name: 'Otro', month: 5, category: 'home', amount: 10 }); });
    await guardar(cmPage);
    const mio = { name: 'Regalos', amount: 1800, category: 'other' };
    expect((await lista(cmPage))[1]).toEqual(estacional(mio));
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', mio)], [], [linea('2027-12', mio)]]);
    await cerrada(cmPage, 'modal-seasonal');
  });

  test('mes cambiado afuera y monto cambiado acá: queda en el mes nuevo con el monto de acá', async ({ cmPage }) => {
    await cmPage.fill('#seasonalAmount', '1500');
    await remoto(cmPage, (s) => { s.seasonals[0].month = 1; });
    await guardar(cmPage);
    expect(await lista(cmPage)).toEqual([estacional({ month: 1, amount: 1500 })]);
    expect(await lineas(cmPage)).toEqual([[], [linea('2027-01', { amount: 1500 })], []]);
  });

  test('borrado afuera: avisa, la ventana queda abierta y no crea otro', async ({ cmPage }) => {
    await cmPage.fill('#seasonalName', 'Lo escrito');
    await remoto(cmPage, (s) => { s.seasonals = []; s.budgets['2026-12'].seasonal = []; s.budgets['2027-12'].seasonal = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este estacional se borró en el otro equipo']);
    expect(await lista(cmPage)).toEqual([]);
    expect(await lineas(cmPage)).toEqual([[], [], []]);
    await abierta(cmPage, 'modal-seasonal');
    await expect(cmPage.locator('#seasonalName')).toHaveValue('Lo escrito');
  });

  test('sin cambios afuera guarda como siempre, y el alta sigue agregando una sola vez', async ({ cmPage }) => {
    await cmPage.fill('#seasonalAmount', '1.200,5');
    await guardar(cmPage);
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', { amount: 1200.5 })], [], [linea('2027-12', { amount: 1200.5 })]]);
    await cmPage.evaluate(() => openSeasonal());
    await cmPage.fill('#seasonalName', 'Cumple');
    await cmPage.fill('#seasonalAmount', '50');
    await cmPage.evaluate(() => { saveSeasonal(); saveSeasonal(); });
    expect((await lista(cmPage)).map((x) => [x.name, x.amount])).toEqual([['Navidad', 1200.5], ['Cumple', 50]]);
  });
});

test.describe('ventana: línea de estacional', () => {
  const guardar = (page) => guardarEn(page, 'modal-seasonal-line');
  const comoBase = (page) => page.locator('#seasonalLineBase').click();
  const base = (page) => leer(page, () => S.seasonals);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, conEstacional());
    await cmPage.evaluate(() => openSeasonalLine('2026-12:est:s1'));
  });

  test('monto sin tocar acá y cambiado afuera: Guardar conserva el de afuera', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { const l = s.budgets['2026-12'].seasonal[0]; l.amount = 1700; l.adjusted = true; });
    await guardar(cmPage);
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', { amount: 1700, adjusted: true })], [], [linea('2027-12')]]);
    expect(await base(cmPage)).toEqual([estacional()]);
    await cerrada(cmPage, 'modal-seasonal-line');
  });

  test('monto sin tocar acá y cambiado afuera: «usar como base» propaga el de afuera', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { const l = s.budgets['2026-12'].seasonal[0]; l.amount = 1700; l.adjusted = true; s.seasonals[0].name = 'Fiestas'; });
    await comoBase(cmPage);
    expect(await base(cmPage)).toEqual([estacional({ name: 'Fiestas', amount: 1700 })]);
    const nuevo = { name: 'Fiestas', amount: 1700 };
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', { ...nuevo, adjusted: false })], [], [linea('2027-12', nuevo)]]);
  });

  test('monto cambiado en los dos: gana el de acá, y como base también', async ({ cmPage }) => {
    await cmPage.fill('#seasonalLineAmount', '1300');
    await remoto(cmPage, (s) => { s.budgets['2026-12'].seasonal[0].amount = 1700; s.seasonals[0].amount = 1600; });
    await cmPage.evaluate(() => { budgetActiveMonth = '2027-01'; });
    await comoBase(cmPage);
    expect(await base(cmPage)).toEqual([estacional({ amount: 1300 })]);
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', { amount: 1300, adjusted: false })], [], [linea('2027-12', { amount: 1300 })]]);
  });

  test('la línea quitada del mes afuera: avisa, la ventana queda abierta y no toca la base', async ({ cmPage }) => {
    await cmPage.fill('#seasonalLineAmount', '1300');
    await remoto(cmPage, (s) => { s.budgets['2026-12'].seasonal = []; s.budgets['2026-12'].skipSeasonal = ['s1']; });
    await comoBase(cmPage);
    expect(await toasts(cmPage)).toEqual(['La línea de este mes se borró en el otro equipo']);
    expect(await base(cmPage)).toEqual([estacional()]);
    expect(await lineas(cmPage)).toEqual([[], [], [linea('2027-12')]]);
    await abierta(cmPage, 'modal-seasonal-line');
    await expect(cmPage.locator('#seasonalLineAmount')).toHaveValue('1300');
  });

  test('el estacional borrado afuera: avisa y la ventana queda abierta', async ({ cmPage }) => {
    await remoto(cmPage, (s) => { s.seasonals = []; s.budgets['2026-12'].seasonal = []; s.budgets['2027-12'].seasonal = []; });
    await guardar(cmPage);
    expect(await toasts(cmPage)).toEqual(['Este estacional se borró en el otro equipo']);
    expect(await lineas(cmPage)).toEqual([[], [], []]);
    await abierta(cmPage, 'modal-seasonal-line');
  });

  test('línea reemplazada afuera por otra del mismo estacional: se encuentra igual', async ({ cmPage }) => {
    await cmPage.fill('#seasonalLineAmount', '1300');
    await remoto(cmPage, (s) => { s.budgets['2026-12'].seasonal[0].id = 'otra'; });
    await guardar(cmPage);
    expect((await lineas(cmPage))[0]).toEqual([linea('2026-12', { id: 'otra', amount: 1300, adjusted: true })]);
  });

  test('sin cambios afuera guarda como siempre (solo el mes, y como base)', async ({ cmPage }) => {
    await cmPage.fill('#seasonalLineAmount', '1.300,5');
    await guardar(cmPage);
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', { amount: 1300.5, adjusted: true })], [], [linea('2027-12')]]);
    expect(await base(cmPage)).toEqual([estacional()]);
    await cmPage.evaluate(() => openSeasonalLine('2026-12:est:s1'));
    await comoBase(cmPage);
    expect(await base(cmPage)).toEqual([estacional({ amount: 1300.5 })]);
    expect(await lineas(cmPage)).toEqual([[linea('2026-12', { amount: 1300.5, adjusted: false })], [], [linea('2027-12', { amount: 1300.5 })]]);
    expect(await toasts(cmPage)).toEqual(['Monto de este mes guardado', 'Monto base actualizado']);
  });
});

test.describe('ventana: línea de estacional que cambia de mes', () => {
  const mes = (page, k) => leer(page, `() => S.budgets['${k}'].seasonal`);
  test.beforeEach(async ({ cmPage }) => {
    await preparar(cmPage, { hoy: '2026-10-05', budgets: { '2026-11': mesDe(), '2026-12': mesDe({ seasonal: [linea('2026-12')] }) }, seasonals: [estacional()] });
    await cmPage.evaluate(() => { budgetActiveMonth = '2026-12'; openSeasonalLine('2026-12:est:s1'); });
  });

  test('el otro equipo lo pasó a otro mes del año: el monto va a su línea nueva', async ({ cmPage }) => {
    await cmPage.fill('#seasonalLineAmount', '1300');
    await remoto(cmPage, (s) => { s.seasonals[0].month = 11; s.budgets['2026-12'].seasonal = []; s.budgets['2026-11'].seasonal = [{ id: '2026-11:est:s1', seasonalId: 's1', name: 'Navidad', category: 'home', amount: 1000 }]; });
    await guardarEn(cmPage, 'modal-seasonal-line');
    expect(await mes(cmPage, '2026-11')).toEqual([linea('2026-11', { amount: 1300, adjusted: true })]);
    expect(await mes(cmPage, '2026-12')).toEqual([]);
  });
});
