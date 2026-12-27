// Ajustes de tarjeta: (1) cuando cierra un resumen, Tarjetas pregunta si el total del Centro coincide con el del banco; si no, la
// diferencia queda como un ajuste dentro de ese resumen. (2) una compra ya pagada se corrige con un ajuste en el próximo resumen,
// sin deshacer pagos ni borrar nada. Ningún ajuste mueve cuentas. Cifras ficticias; todo mockeado. "Hoy" se fija pisando getActiveDate().
'use strict';
const { test, expect } = require('./support/fixtures');
const { abrirTarjetas, cerrarTarjetas } = require('./support/tarjetas-ui');

const VISA = { id: 'vis', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' };
// Resumen de noviembre (cierra 27/11, vence 10/12): 40.000 + 60.000.
const NOV = [
  { id: 's1', cardId: 'vis', date: '2026-11-05', amount: 40000, mode: 'now1', name: 'Super', category: '' },
  { id: 's2', cardId: 'vis', date: '2026-11-20', amount: 60000, mode: 'now1', name: 'Ropa', category: '' },
];
// Del 20/09 en 3 cuotas: vencen 10/10, 10/11 (pagadas solas al 15/11) y 10/12.
const REGALO = { id: 'r1', cardId: 'vis', date: '2026-09-20', amount: 90000, mode: 'nowInst', installments: 3, name: 'Regalo', category: '' };

async function preparar(page, hoy, compras) {
  await cerrarTarjetas(page);
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.evaluate(({ hoy, card, compras }) => {
    window.getActiveDate = () => hoy;
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' }];
    S.cards = [{ ...card }]; S.cardDues = []; S.transactions = []; S.moves = []; S.cardPayments = [];
    S.cardCharges = compras.map((c) => ({ ...c }));
    renderFinanzasTab();   // crea los gastos y paga solos los vencimientos ya llegados
  }, { hoy, card: VISA, compras });
}
const hoyEs = (page, hoy) => page.evaluate((h) => { window.getActiveDate = () => h; renderFinanzasTab(); }, hoy);
// Todo lo que es plata: lo que se debe, el calendario, las cuentas, los pagos y los gastos.
const foto = (page) => page.evaluate(() => JSON.stringify({
  usado: S.cards.map((c) => cardUsed(c)),
  pendiente: S.cards.map((c) => CMTarjetas.pendingDues(c, S.cardCharges, '1900-01-01', '2999-12-31', S.cardDues, S.cardPayments)),
  saldos: S.accounts.map((a) => [a.id, a.balance]),
  pagos: S.cardPayments,
  gastos: S.transactions.map((t) => [t.id, t.amount, t.date, t.category]).sort(),
}));
const usado = (page) => page.evaluate(() => cardUsed(S.cards[0]));
const pendDe = (page, due) => page.evaluate((d) => (CMTarjetas.pendingDues(S.cards[0], S.cardCharges, d, d, S.cardDues, S.cardPayments)[0] || { amount: 0 }).amount, due);
const gastoMes = (page, mk) => page.evaluate((m) => Math.round(S.transactions.filter((t) => t.cardChargeId && t.date.slice(0, 7) === m).reduce((s, t) => s + t.amount, 0) * 100) / 100, mk);
const saldo = (page) => page.evaluate(() => S.accounts[0].balance);
const linea = (page) => page.locator('#tj-pane-tarjetas .cc-concil[data-card-id="vis"]');
async function escribirBanco(page, monto) {
  await linea(page).getByRole('button', { name: 'Escribir el del banco' }).click();
  await page.fill('#ccConcilIn-vis', String(monto));
  await linea(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(linea(page)).toHaveCount(0);
}
async function deshacerAjuste(page) {
  await abrirTarjetas(page, 'compras');
  const fila = page.locator('#cardChargeList .cc-ajuste');
  await expect(fila).toHaveCount(1);
  page.once('dialog', (x) => x.accept());
  await fila.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(fila).toHaveCount(0);
}
async function abrirCompra(page, id) {
  await abrirTarjetas(page, 'compras');
  await page.locator(`.cc-chg[data-charge-id="${id}"] button[aria-label="Editar compra"]`).click();
  await expect(page.locator('#modal-add-txn')).toHaveClass(/open/);
}
async function corregir(page, monto) {
  await abrirCompra(page, 'r1');
  await expect(page.locator('#txnCardLock')).toContainText('Ya pagaste 2 cuotas');
  await page.click('#txnAjusteBtn');
  await page.fill('#txnAjusteMonto', String(monto));
  await expect(page.locator('#txnAjustePrev')).toContainText('vence el 10/12/2026');
  await page.click('#txnAjusteSave');
  await expect(page.locator('#modal-add-txn')).not.toHaveClass(/open/);
}
const sinDesborde = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

// (g) Estado viejo, sin ajustes: los números tienen que ser los mismos que con el código anterior (medidos sobre 82200ff).
const idAt = (iso, n) => Date.parse(iso + 'T12:00:00Z').toString(36) + 'zz' + n;
const LEGADO = {
  accounts: [{ id: 'uala', name: 'Uala', type: 'bank', balance: 1000000, currency: 'ARS' }, { id: 'efe', name: 'Efectivo', type: 'cash', balance: 50000, currency: 'ARS' }],
  cards: [
    { id: 'vis', name: 'Visa', limit: 2000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala', planZ: true },
    { id: 'mp', name: 'MP', limit: 500000, closeDay: 5, dueDay: 10, openingUsed: 80000, payAccountId: 'uala', resetAt: Date.parse('2026-11-03T12:00:00Z'), resetDay: '2026-11-03' },
    { id: 'nor', name: 'Nor', limit: 500000, closeDay: 15, dueDay: 2, openingUsed: 70000, payAccountId: 'efe' },
  ],
  cardDues: [
    { id: 'd1', cardId: 'mp', due: '2026-11-10', amount: 50000 }, { id: 'd2', cardId: 'mp', due: '2026-12-10', amount: 30000 },
    { id: 'd3', cardId: 'nor', due: '2026-12-02', amount: 40000, setAt: '2026-11-20' },
  ],
  cardCharges: [
    { id: idAt('2026-09-20', 1), cardId: 'vis', date: '2026-09-20', amount: 90000, mode: 'nowInst', installments: 3, name: 'A', category: '' },
    { id: idAt('2026-10-15', 2), cardId: 'vis', date: '2026-10-15', amount: 45000, mode: 'deferred', installments: 1, consumeMonths: 3, consumeFrom: '2026-11', name: 'B', category: '' },
    { id: idAt('2026-11-10', 3), cardId: 'vis', date: '2026-11-10', amount: 60000, mode: 'nowInst', installments: 6, z: true, name: 'C', category: '' },
    { id: idAt('2026-11-02', 4), cardId: 'vis', date: '2026-11-02', amount: 30000, mode: 'advance', installments: 1, toAccountId: 'efe', name: 'D', category: '' },
    { id: idAt('2026-11-25', 5), cardId: 'vis', date: '2026-11-25', amount: 8000, mode: 'now1', discountPct: 20, amountOriginal: 10000, name: 'E', category: '' },
    { id: idAt('2026-11-04', 6), cardId: 'mp', date: '2026-11-04', amount: 25000, mode: 'now1', name: 'F', category: '' },
    { id: idAt('2026-10-01', 7), cardId: 'mp', date: '2026-10-01', amount: 15000, mode: 'now1', name: 'G', category: '' },
    { id: idAt('2026-11-10', 8), cardId: 'nor', date: '2026-11-10', amount: 12000, mode: 'now1', name: 'H', category: '' },
    { id: idAt('2026-11-25', 9), cardId: 'nor', date: '2026-11-25', amount: 33000, mode: 'nowInst', installments: 3, name: 'I', category: '' },
  ],
  cardPayments: [
    { id: idAt('2026-11-01', 10), key: 'manual:p1', cardId: 'vis', date: '2026-11-01', amount: 10000, accountId: 'uala', kind: 'manual' },
    { id: idAt('2026-11-18', 11), key: 'manual:p2', cardId: 'nor', date: '2026-11-18', amount: 5000, accountId: 'efe', kind: 'manual', favor: true },
    { id: 'auto:vis:2026-10-10', key: 'auto:vis:2026-10-10', cardId: 'vis', date: '2026-10-10', amount: 0, accountId: 'uala', kind: 'auto', anulado: true, noCobrado: true },
  ],
};
const HUELLA_BASE = {
  '2026-12-01': '{"cards":[["vis",148000,"2026-10-10=20000,2026-12-10=78000,2027-01-10=10000,2027-02-10=10000,2027-03-10=10000,2027-04-10=10000,2027-05-10=10000",0,"ok"],["mp",30000,"2026-12-10=30000",0,"ok"],["nor",110000,"2026-12-02=35000,2027-01-02=11000,2027-02-02=11000,2027-03-02=11000",42000,"ok"]],"cuentas":[["uala",850000],["efe",50000]],"autos":["auto:mp:2026-11-10=75000","auto:vis:2026-10-10=0","auto:vis:2026-11-10=75000"],"gastos":["2026-09=90000","2026-10=15000","2026-11=153000","2026-12=15000"],"pagadas":4}',
  '2027-01-15': '{"cards":[["vis",60000,"2026-10-10=20000,2027-02-10=10000,2027-03-10=10000,2027-04-10=10000,2027-05-10=10000",0,"ok"],["mp",0,"",0,"ok"],["nor",64000,"2027-02-02=11000,2027-03-02=11000",42000,"ok"]],"cuentas":[["uala",732000],["efe",4000]],"autos":["auto:mp:2026-11-10=75000","auto:mp:2026-12-10=30000","auto:nor:2026-12-02=35000","auto:nor:2027-01-02=11000","auto:vis:2026-10-10=0","auto:vis:2026-11-10=75000","auto:vis:2026-12-10=78000","auto:vis:2027-01-10=10000"],"gastos":["2026-09=90000","2026-10=15000","2026-11=153000","2026-12=15000","2027-01=15000"],"pagadas":9}',
};

for (const ancho of [1280, 390]) {
  test.describe(`ajustes de tarjeta (${ancho})`, () => {
    test.use({ viewport: { width: ancho, height: 900 } });

    test('(a) la conciliación aparece cuando cierra el resumen, con el total del Centro', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-11-20', NOV);
      await abrirTarjetas(page, 'tarjetas');
      await expect(page.locator('#tj-pane-tarjetas .cc-row[data-card-id="vis"]')).toBeVisible();
      await expect(linea(page)).toHaveCount(0);   // noviembre todavía no cerró
      await hoyEs(page, '2026-11-27');
      await expect(linea(page)).toBeVisible();
      await expect(linea(page)).toContainText('Resumen de noviembre: el Centro calcula $100.000 para pagar. ¿Coincide con el del banco?');
      await expect(linea(page).getByRole('button', { name: 'Coincide' })).toBeVisible();
      await expect(linea(page).getByRole('button', { name: 'Escribir el del banco' })).toBeVisible();
      await sinDesborde(page);
      expect(consoleErrors).toEqual([]);
    });

    test('(b) [Coincide] no cambia ningún número y no vuelve a preguntar', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-12-01', NOV);
      await abrirTarjetas(page, 'tarjetas');
      const antes = await foto(page);
      await linea(page).getByRole('button', { name: 'Coincide' }).click();
      await expect(page.locator('#toast')).toContainText('Resumen de noviembre conciliado');
      await expect(linea(page)).toContainText('marcaste que coincide');
      await expect(linea(page).getByRole('button', { name: 'Coincide' })).toHaveCount(0);
      expect(await foto(page)).toBe(antes);
      await hoyEs(page, '2026-12-05');
      await expect(page.locator('#tj-pane-tarjetas .cc-row[data-card-id="vis"]')).toBeVisible();
      await expect(linea(page)).toContainText('marcaste que coincide');
      await expect(linea(page).getByRole('button', { name: 'Coincide' })).toHaveCount(0);
      expect(await page.evaluate(() => S.cards[0].conciliados)).toEqual(['2026-11']);
      expect(consoleErrors).toEqual([]);
    });

    test('(b2) «Coincide» tocado sin querer se deshace: vuelve la pregunta, no cambia plata y el otro equipo no lo repone', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-12-01', NOV);
      await abrirTarjetas(page, 'tarjetas');
      const antes = await foto(page);
      await linea(page).getByRole('button', { name: 'Coincide' }).click();
      const marcado = await page.evaluate(() => JSON.stringify(S));
      await linea(page).getByRole('button', { name: 'Deshacer' }).click();
      await expect(linea(page)).toContainText('¿Coincide con el del banco?');
      expect(await foto(page)).toBe(antes);
      const r = await page.evaluate((m) => {   // el otro equipo seguía con la marca y cambió otra cosa, en los dos órdenes
        const otro = JSON.parse(m); otro.cards[0].name = 'Visa 2'; const mio = JSON.stringify(S), o = JSON.stringify(otro);
        return [_mergeStates(JSON.parse(m), JSON.parse(mio), JSON.parse(o)), _mergeStates(JSON.parse(m), JSON.parse(o), JSON.parse(mio))].map(x => [x.cards[0].conciliados, x.cards[0].name]);
      }, marcado);
      expect(r).toEqual([[[], 'Visa 2'], [[], 'Visa 2']]);
      expect(consoleErrors).toEqual([]);
    });

    test('(c)(d) banco +12.345: deuda, vencimiento y gasto de noviembre suben 12.345; se ve en Compras y deshacer vuelve todo atrás', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-12-01', NOV);
      await abrirTarjetas(page, 'tarjetas');
      const antes = await foto(page), u0 = await usado(page), p0 = await pendDe(page, '2026-12-10'), g0 = await gastoMes(page, '2026-11'), b0 = await saldo(page);
      await escribirBanco(page, 112345);
      expect(await usado(page)).toBe(u0 + 12345);
      expect(await pendDe(page, '2026-12-10')).toBe(p0 + 12345);
      expect(await pendDe(page, '2026-12-10')).toBe(112345);
      expect(await gastoMes(page, '2026-11')).toBe(g0 + 12345);
      expect(await saldo(page)).toBe(b0);
      expect(await page.evaluate(() => S.cardPayments)).toEqual([]);
      expect(await page.evaluate(() => { const t = S.transactions.find((x) => /Ajuste resumen noviembre/.test(x.name)); return t && S.txnCategories[t.category].label; })).toBe('Cargos de tarjeta');
      await abrirTarjetas(page, 'compras');
      const fila = page.locator('#cardChargeList .cc-ajuste');
      await expect(fila).toContainText('Ajuste resumen noviembre');
      await expect(fila).toContainText('+$12.345');
      await expect(fila).toContainText('resumen que vence el 10/12/2026');
      await sinDesborde(page);
      await deshacerAjuste(page);
      expect(await foto(page)).toBe(antes);
      await abrirTarjetas(page, 'tarjetas');
      await expect(linea(page)).toBeVisible();   // vuelve a preguntar
      expect(consoleErrors).toEqual([]);
    });

    test('(c)(d) banco −5.000: la deuda y el vencimiento bajan 5.000, el balance no cambia; deshacer vuelve todo atrás', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-12-01', NOV);
      await abrirTarjetas(page, 'tarjetas');
      const antes = await foto(page), u0 = await usado(page), b0 = await saldo(page);
      const gastos0 = await page.evaluate(() => JSON.stringify(S.transactions.map((t) => [t.id, t.amount])));
      await escribirBanco(page, 95000);
      expect(await usado(page)).toBe(u0 - 5000);
      expect(await pendDe(page, '2026-12-10')).toBe(95000);
      expect(await page.evaluate(() => JSON.stringify(S.transactions.map((t) => [t.id, t.amount])))).toBe(gastos0);
      expect(await saldo(page)).toBe(b0);
      await abrirTarjetas(page, 'calendario');   // el ajuste no figura como plata adelantada
      const due = page.locator('#tj-pane-calendario .cc-due-card[data-card-id="vis"] .cc-due').first();
      await expect(due).toContainText('A pagar el 10/12: $95.000 · ajuste −$5.000');
      await expect(due).not.toContainText('adelantaste');
      await abrirTarjetas(page, 'compras');
      await expect(page.locator('#cardChargeList .cc-ajuste')).toContainText('−$5.000');
      await deshacerAjuste(page);
      expect(await foto(page)).toBe(antes);
      expect(consoleErrors).toEqual([]);
    });

    // Caso real 07/12: se adelantó parte del resumen antes del cierre y se escribió lo que el banco dice que falta, con punto de miles.
    // Antes: «101.310» se leía 101,31 y se comparaba contra el bruto de compras → el adelanto se restaba dos veces (Usado negativo).
    test('(h) con un adelanto antes del cierre compara contra lo que falta pagar y entiende el punto de miles', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-12-01', NOV);
      await page.evaluate(() => {
        const p = (id, date, amount) => ({ id, key: 'manual:' + id, cardId: 'vis', date, amount, accountId: 'uala', kind: 'manual' });
        S.cardPayments = [p('adel', '2026-11-25', 30000), p('post', '2026-11-29', 10000)];   // uno antes del cierre (27/11) y otro después
        renderFinanzasTab();
      });
      await abrirTarjetas(page, 'tarjetas');
      await expect(linea(page)).toContainText('el Centro calcula $70.000 para pagar (compras $100.000 − lo que adelantaste $30.000)');
      // un número muy distinto (mal escrito) se muestra tal como se leyó y se pregunta; al cancelar no se anota nada
      await linea(page).getByRole('button', { name: 'Escribir el del banco' }).click();
      await page.fill('#ccConcilIn-vis', '101,31');
      const aviso = new Promise((r) => page.once('dialog', async (x) => { r(x.message()); await x.dismiss(); }));
      await linea(page).getByRole('button', { name: 'Guardar' }).click();
      expect(await aviso).toContain('Leí $101,31');
      expect(await page.evaluate(() => S.cardCharges.filter((c) => c.ajuste).length)).toBe(0);
      await page.fill('#ccConcilIn-vis', '68.500');
      await linea(page).getByRole('button', { name: 'Guardar' }).click();
      await expect(linea(page)).toHaveCount(0);
      expect(await page.evaluate(() => S.cardCharges.filter((c) => c.ajuste === 'resumen').map((c) => c.amount))).toEqual([-1500]);
      expect(await usado(page)).toBe(58500);   // 100.000 − 30.000 − 10.000 − 1.500: nunca negativo
      expect(await pendDe(page, '2026-12-10')).toBe(58500);
      expect(await page.evaluate(() => ['101.310', '101.310,50', '1500,5', '101.5', '1.234.567', '$ 2.000', '12.34.5', 'abc'].map(_ccMontoAR)))
        .toEqual([101310, 101310.5, 1500.5, 101.5, 1234567, 2000, NaN, NaN]);
      expect(consoleErrors).toEqual([]);
    });

    test('(f) el pago automático del 10/12 cobra el número del banco', async ({ cmPage: page, consoleErrors }) => {
      for (const banco of [112345, 95000]) {
        await preparar(page, '2026-12-01', NOV);
        await abrirTarjetas(page, 'tarjetas');
        await escribirBanco(page, banco);
        await hoyEs(page, '2026-12-10');
        expect(await page.evaluate(() => S.cardPayments.map((p) => [p.key, p.amount]))).toEqual([['auto:vis:2026-12-10', banco]]);
        expect(await saldo(page)).toBe(1000000 - banco);
        expect(await usado(page)).toBe(0);
      }
      expect(consoleErrors).toEqual([]);
    });

    test('(e)(f) corregir una compra pagada (2 de 3 cuotas) a 99.000 y a 81.000: ±9.000 en el próximo resumen, sin tocar pagos ni cuentas', async ({ cmPage: page, consoleErrors }) => {
      for (const [monto, dif] of [[99000, 9000], [81000, -9000]]) {
        await preparar(page, '2026-11-15', [REGALO]);
        const pagos0 = await page.evaluate(() => JSON.stringify(S.cardPayments)), b0 = await saldo(page), u0 = await usado(page), p0 = await pendDe(page, '2026-12-10');
        expect(await page.evaluate(() => S.cardPayments.map((p) => p.key))).toEqual(['auto:vis:2026-10-10', 'auto:vis:2026-11-10']);
        expect(await gastoMes(page, '2026-09')).toBe(90000);
        await corregir(page, monto);
        expect(await page.evaluate(() => JSON.stringify(S.cardPayments))).toBe(pagos0);
        expect(await saldo(page)).toBe(b0);
        expect(await usado(page)).toBe(u0 + dif);
        expect(await pendDe(page, '2026-12-10')).toBe(p0 + dif);
        expect(await gastoMes(page, '2026-09')).toBe(monto);   // el balance de la compra, como si hubiera costado el monto correcto
        expect(await page.evaluate(() => S.cardCharges.find((c) => c.ajuste))).toMatchObject({ ajuste: 'compra', ref: 'r1', amount: dif, mode: 'now1' });
        // El aviso «Ajuste de …» dura 7 s (TOAST_MIN_MS) y a 390 px tapa la pestaña Compras del overlay: se lo cierra con su propio botón de cierre antes de seguir.
        await page.evaluate(() => document.querySelectorAll('#toast .ts').forEach((t) => t.click()));
        await expect(page.locator('#toast .ts')).toHaveCount(0);
        await abrirTarjetas(page, 'compras');
        await expect(page.locator('#cardChargeList .cc-ajuste')).toContainText(`Corrige el monto de «Regalo» (de $90.000 a $${monto.toLocaleString('es-AR')})`);
        await expect(page.locator('.cc-chg[data-charge-id="r1"]')).toContainText(`Monto corregido a $${monto.toLocaleString('es-AR')}`);
        // (f) el automático del 10/12 incluye el ajuste: cuota 30.000 ± 9.000
        await hoyEs(page, '2026-12-10');
        expect(await page.evaluate(() => S.cardPayments.find((p) => p.key === 'auto:vis:2026-12-10').amount)).toBe(30000 + dif);
        expect(await usado(page)).toBe(0);
      }
      expect(consoleErrors).toEqual([]);
    });

    test('(e) deshacer la corrección devuelve el monto y el balance de la compra', async ({ cmPage: page, consoleErrors }) => {
      await preparar(page, '2026-11-15', [REGALO]);
      const antes = await foto(page);
      await corregir(page, 99000);
      await deshacerAjuste(page);
      expect(await foto(page)).toBe(antes);
      expect(await page.evaluate(() => 'montoCorregido' in S.cardCharges[0])).toBe(false);
      expect(consoleErrors).toEqual([]);
    });

    test('(g) datos viejos sin ajustes: los mismos números de antes', async ({ cmPage: page, consoleErrors }) => {
      await cerrarTarjetas(page);
      await page.click('.nav-btn[data-tab="finanzas"]');
      for (const hoy of Object.keys(HUELLA_BASE)) {
        const huella = await page.evaluate(({ hoy, estado }) => {
          window.getActiveDate = () => hoy;
          Object.assign(S, JSON.parse(estado), { transactions: [], moves: [] });
          renderFinanzasTab();
          const M = CMTarjetas, r = (n) => Math.round(n * 100) / 100;
          const cards = S.cards.map((c) => [c.id, cardUsed(c), M.pendingDues(c, S.cardCharges, '1900-01-01', '2999-12-31', S.cardDues, S.cardPayments).map((d) => d.dueDate + '=' + d.amount).join(','),
            M.undatedDebt(c, S.cardCharges, S.cardDues, S.cardPayments), _ccChequeo(c) ? 'aviso' : 'ok']);
          const gastos = {};
          S.transactions.forEach((t) => { if (t.cardChargeId) gastos[t.date.slice(0, 7)] = r((gastos[t.date.slice(0, 7)] || 0) + t.amount); });
          return JSON.stringify({ cards, cuentas: S.accounts.map((a) => [a.id, a.balance]), autos: S.cardPayments.filter((p) => /^auto:/.test(p.key)).map((p) => p.key + '=' + p.amount).sort(),
            gastos: Object.keys(gastos).sort().map((k) => k + '=' + gastos[k]), pagadas: [..._ccCuotasPagadasKeys()].length });
        }, { hoy, estado: JSON.stringify(LEGADO) });
        expect(huella, hoy).toBe(HUELLA_BASE[hoy]);
      }
      expect(consoleErrors).toEqual([]);
    });
  });
}
