// Marca 👍/👎 predeterminada por categoría: editor de categoría, gastos nuevos por cada camino, marca a mano que nunca se pisa, dos equipos,
// botones del formulario, «Sin marca · N» del historial y aplicar a lo ya cargado. Solo datos inventados.
// Fotos: MARCA_SHOTS o CAP = carpeta; sin la variable no se escribe nada.
'use strict';
const { test, expect, waitForBoot, completeLoginOverlay } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
const fs = require('fs');
const path = require('path');

const SHOTS = process.env.MARCA_SHOTS || process.env.CAP || '';

const preparar = async (page, { dobles = true } = {}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 9, 0, 0) });
  await page.reload();
  await completeLoginOverlay(page);
  await waitForBoot(page);
  if (dobles) await page.evaluate(ayudas);
  await page.evaluate(() => {
    window.clon = o => JSON.parse(JSON.stringify(o));
    if (window.H) H.fecha('2026-12-15'); else window.getActiveDate = () => '2026-12-15';
    window.CATS = {
      rico: { label: 'Delivery', icon: '🍕', color: '#F43F5E', section: 'vida', verdict: 'bad' },
      gym: { label: 'Gimnasio', icon: '🏋️', color: '#16B364', section: 'salud', verdict: 'good' },
      nada: { label: 'Varios', icon: '💸', color: '#38BDF8', section: null },
      invest: { label: 'Inversión', icon: '📈', color: '#16B364', section: 'finanzas', verdict: 'bad' },
      salary: { label: 'Ingreso', icon: '💰', color: '#16B364', section: 'finanzas' },
    };
    window.BASE = (extra = {}) => Object.assign(clon(S), {
      accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 100000, currency: 'ARS', icon: '🏦' }],
      cards: [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'a' }],
      cardCharges: [], cardDues: [], cardPayments: [], transactions: [], moves: [], repartos: [], coverCollections: [],
      purchaseFunds: [], purchaseFundLog: {}, purchaseFundSpends: [], txnCategories: clon(CATS), txnCategoriesSeeded: true,
    }, extra);
    window.par = t => (t ? [t.verdict || '', t.verdictAuto === undefined ? '-' : t.verdictAuto] : null);
    window.tx = id => S.transactions.find(t => t.id === id);
    window.porNombre = n => S.transactions.find(t => t.name === n);
  });
};
const poner = (page, extra) => page.evaluate(e => { S = BASE(e); _invalidateCatCache(); txnActiveMonth = '2026-12'; fillTxnCategorySelect('txnCategory', ''); }, extra || {});

// Carga un gasto por el formulario real.
async function cargar(page, { nombre, monto = '1000', categoria, medio, modo, marca, cubierta, meses }) {
  await page.evaluate(() => openModal('modal-add-txn'));
  if (medio) await page.selectOption('#txnAccount', medio);
  await page.fill('#txnName', nombre);
  await page.fill('#txnAmount', monto);
  if (modo) await page.selectOption('#ccChMode', modo);
  if (meses) await page.fill('#ccChMonths', meses);   // uso diferido: un gasto por mes
  if (categoria !== undefined) await page.selectOption('#txnCategory', categoria);
  if (marca) for (const m of marca) await page.click(`#txnVerdictRow button[data-v="${m}"]`);
  if (cubierta) await page.check('#ccChCover');
  await page.click('#txnSaveBtn');
}
const pulsado = (page, fila = '#txnVerdictRow') => page.evaluate(sel => [...document.querySelectorAll(sel + ' button[aria-pressed="true"]')].map(b => b.dataset.v).join(','), fila);

test.describe('categoría', () => {
  test('se elige al crear y al editar, con tres opciones; no aparece en las que no son de gasto', async ({ cmPage: page }) => {
    await preparar(page);
    await poner(page);
    await page.evaluate(() => openCatEdit());
    await expect(page.locator('#catEditVerdictRow button')).toHaveText([/Vale la pena/, /Recortable/, /Sin predeterminar/]);
    expect(await pulsado(page, '#catEditVerdictRow')).toBe('');
    await expect(page.locator('#catEditVerdictRow button[data-v=""]')).toHaveAttribute('aria-pressed', 'true');
    await page.fill('#catEditName', 'Regalos');
    await page.click('#catEditVerdictRow button[data-v="bad"]');
    await page.click('#modal-cat-edit .btn-primary');
    const id = await page.evaluate(() => Object.keys(S.txnCategories).find(k => S.txnCategories[k].label === 'Regalos'));
    expect(await page.evaluate(i => S.txnCategories[i].verdict, id)).toBe('bad');
    await page.evaluate(i => openCatEdit(i), id);
    expect(await pulsado(page, '#catEditVerdictRow')).toBe('bad');
    await page.click('#catEditVerdictRow button[data-v=""]');
    await page.click('#modal-cat-edit .btn-primary');
    expect(await page.evaluate(i => 'verdict' in S.txnCategories[i], id)).toBe(false);
    for (const c of ['invest', 'salary']) {
      await page.evaluate(i => openCatEdit(i), c);
      await expect(page.locator('#catEditVerdictRow')).toBeHidden();
      await page.evaluate(() => closeModal('modal-cat-edit'));
    }
  });
});

test.describe('gastos nuevos', () => {
  test.beforeEach(async ({ cmPage: page }) => { await preparar(page); await poner(page); });

  test('el formulario muestra la marca de la categoría, la cambia con ella y la tocada a mano queda', async ({ cmPage: page }) => {
    await page.evaluate(() => openModal('modal-add-txn'));
    await page.selectOption('#txnCategory', 'rico');
    expect(await pulsado(page)).toBe('bad');
    await page.selectOption('#txnCategory', 'gym');
    expect(await pulsado(page)).toBe('good');
    await page.selectOption('#txnCategory', 'nada');
    expect(await pulsado(page)).toBe('');
    await page.click('#txnVerdictRow button[data-v="good"]');
    await page.selectOption('#txnCategory', 'rico');
    expect(await pulsado(page)).toBe('good');
    await page.selectOption('#txnType', 'income');
    await expect(page.locator('#txnVerdictRow')).toBeHidden();
    await page.selectOption('#txnType', 'expense');
    await expect(page.locator('#txnVerdictRow')).toBeVisible();
  });

  test('a mano: automática, elegida, sacada; ingresos e inversión sin marca', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'auto', categoria: 'rico' });
    await cargar(page, { nombre: 'sin', categoria: 'nada' });
    await cargar(page, { nombre: 'elegida', categoria: 'rico', marca: ['good'] });
    await cargar(page, { nombre: 'sacada', categoria: 'rico', marca: ['bad'] });
    await cargar(page, { nombre: 'inversion', categoria: 'invest' });
    await page.evaluate(() => openModal('modal-add-txn'));
    await page.selectOption('#txnType', 'income');
    await page.fill('#txnName', 'sueldo'); await page.fill('#txnAmount', '5');
    await page.selectOption('#txnCategory', 'rico');
    await page.click('#txnSaveBtn');
    expect(await page.evaluate(() => ['auto', 'sin', 'elegida', 'sacada', 'inversion', 'sueldo'].map(n => par(porNombre(n))))).toEqual(
      [['bad', 'bad'], ['', '-'], ['good', '-'], ['', false], ['', '-'], ['', '-']]);
  });

  test('compra con tarjeta: cada cuota lleva la marca; la elegida en la compra vale para las que vienen', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'auto', monto: '3000', medio: 'card:v', modo: 'deferred', meses: '3', categoria: 'rico' });
    await cargar(page, { nombre: 'mano', monto: '3000', medio: 'card:v', modo: 'deferred', meses: '3', categoria: 'rico', marca: ['good'] });
    await cargar(page, { nombre: 'tercero', monto: '500', medio: 'card:v', modo: 'now1', categoria: 'rico', cubierta: true });
    const r = await page.evaluate(() => {
      window.getActiveDate = () => '2027-02-15'; materializeCardExpenses();
      return {
        auto: S.transactions.filter(t => /^auto/.test(t.name)).map(par), mano: S.transactions.filter(t => /^mano/.test(t.name)).map(par),
        cargos: S.cardCharges.map(c => c.verdict === undefined ? '-' : c.verdict), tercero: S.transactions.filter(t => /^tercero/.test(t.name)).length,
      };
    });
    expect(r).toEqual({ auto: Array(3).fill(['bad', 'bad']), mano: Array(3).fill(['good', '-']), cargos: ['-', 'good', '-'], tercero: 0 });
  });

  test('gasto repartido, fondo, gasto que deja de estar cubierto y compra que sale de la tarjeta', async ({ cmPage: page }) => {
    await page.evaluate(() => openModal('modal-add-txn'));
    await page.selectOption('#txnAccount', 'a');
    await page.fill('#txnName', 'seguro'); await page.fill('#txnAmount', '900');
    await page.selectOption('#txnCategory', 'gym');
    await page.check('#txnRepOn');
    await page.click('#txnSaveBtn');
    await cargar(page, { nombre: 'compra', monto: '800', medio: 'card:v', categoria: 'rico', marca: ['good'] });
    const r = await page.evaluate(() => {
      openEditCardCharge(S.cardCharges[0].id);
      document.getElementById('txnAccount').value = 'a'; onTxnPaymentChange(); addTransaction();
      S.purchaseFunds = [{ id: 'f', name: 'Viaje', amount: 100, accountId: 'a', createdMonth: '2026-11' }]; _pfCredit(S.purchaseFunds[0], '2026-11', true);
      window.getActiveDate = () => '2027-01-15'; materializeRepartos();
      return { rep: S.transactions.filter(t => t.repartoId).map(par), compra: par(porNombre('compra')), fondo: par(porNombre('Fondo: Viaje')) };
    });
    expect(r).toEqual({ rep: [['good', 'good'], ['good', 'good']], compra: ['good', '-'], fondo: ['', '-'] });
  });

  test('JARVIS (por voz y por el cerebro) usa la misma marca', async ({ cmPage: page }) => {
    const r = await page.evaluate(async () => {
      await JARVIS_AGENT.exec('add_transaction', { monto: 10, descripcion: 'voz', categoria: 'Delivery', cuenta: 'Banco', confirm: true });
      await JARVIS_BRAIN.execute('add_transaction', { name: 'cerebro', amount: 10, type: 'expense', category: 'Gimnasio', account: 'Banco' });
      return ['voz', 'cerebro'].map(n => par(porNombre(n)));
    });
    expect(r).toEqual([['bad', 'bad'], ['good', 'good']]);
  });

  test('saldos, usado de la tarjeta y totales: idénticos con y sin marcas', async ({ cmPage: page }) => {
    const correr = async cats => {
      await page.evaluate(c => { S = BASE({ txnCategories: c }); _invalidateCatCache(); window.getActiveDate = () => '2026-12-15'; }, cats);
      await cargar(page, { nombre: 'x', monto: '1000', medio: 'a', categoria: 'rico' });
      await cargar(page, { nombre: 'y', monto: '3000', medio: 'card:v', modo: 'deferred', meses: '3', categoria: 'gym' });
      return page.evaluate(() => {
        window.getActiveDate = () => '2027-02-20'; cardsCatchUp();
        return { saldo: H.saldo(S), usado: cardUsed(S.cards[0]), movs: S.transactions.map(t => t.name + ' ' + t.amount + ' ' + t.date).sort(), pagos: S.cardPayments.map(p => p.key + ' ' + p.amount).sort() };
      });
    };
    const sin = await page.evaluate(() => { const c = clon(CATS); Object.values(c).forEach(x => delete x.verdict); return c; });
    const a = await correr(sin), b = await correr(await page.evaluate(() => clon(CATS)));
    expect(b).toEqual(a);
  });
});

test.describe('lo marcado a mano no se pisa', () => {
  test.beforeEach(async ({ cmPage: page }) => { await preparar(page); await poner(page); });

  test('al cambiar de categoría se recalcula la automática y queda la de a mano; cambiar la categoría no toca lo cargado', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'auto', categoria: 'rico' });
    await cargar(page, { nombre: 'mano', categoria: 'rico', marca: ['good'] });
    await cargar(page, { nombre: 'sacada', categoria: 'rico' });
    const r = await page.evaluate(() => {
      toggleTxnVerdict(porNombre('sacada').id, 'bad');
      openCatEdit('rico'); document.querySelector('#catEditVerdictRow button[data-v="good"]').click(); window.confirm = () => false; saveTxnCategory();
      const quedo = ['auto', 'mano', 'sacada'].map(n => par(porNombre(n)));
      const mover = (n, cat) => { openEditTxn(porNombre(n).id); document.getElementById('editTxnCategory').value = cat; document.getElementById('editTxnCategory').dispatchEvent(new Event('change', { bubbles: true })); saveEditTxn(); return par(porNombre(n)); };
      return { quedo, aGym: ['auto', 'mano', 'sacada'].map(n => mover(n, 'gym')), aNada: ['auto', 'mano'].map(n => mover(n, 'nada')), renombrar: (() => { openCatEdit('rico'); saveTxnCategory(); return par(porNombre('mano')); })() };
    });
    expect(r).toEqual({ quedo: [['bad', 'bad'], ['good', '-'], ['', false]], aGym: [['good', 'good'], ['good', '-'], ['', false]], aNada: [['', '-'], ['good', '-']], renombrar: ['good', '-'] });
  });

  test('en la ventana de edición los botones muestran lo que tiene, y tocarlos lo vuelve a mano', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'auto', categoria: 'rico' });
    await page.evaluate(() => openEditTxn(porNombre('auto').id));
    expect(await pulsado(page, '#editTxnVerdictRow')).toBe('bad');
    await page.selectOption('#editTxnCategory', 'gym');
    expect(await pulsado(page, '#editTxnVerdictRow')).toBe('good');
    await page.click('#editTxnVerdictRow button[data-v="good"]');
    await page.click('#modal-edit-txn .btn-primary');
    expect(await page.evaluate(() => par(porNombre('auto')))).toEqual(['', false]);
    await page.evaluate(() => openEditTxn(porNombre('auto').id));
    await page.selectOption('#editTxnCategory', 'rico');
    expect(await pulsado(page, '#editTxnVerdictRow')).toBe('');
  });

  test('editar la compra con tarjeta conserva la marca puesta a mano en una cuota', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'tele', monto: '3000', medio: 'card:v', modo: 'deferred', meses: '3', categoria: 'rico' });
    const r = await page.evaluate(() => {
      window.getActiveDate = () => '2027-02-15'; materializeCardExpenses();
      const ids = () => S.transactions.filter(t => t.cardChargeId).map(t => t.id).sort(), marcas = () => ids().map(i => par(tx(i)));
      toggleTxnVerdict(ids()[0], 'good'); toggleTxnVerdict(ids()[1], 'bad');
      const editar = (cambios, tocar) => { openEditCardCharge(S.cardCharges[0].id); Object.entries(cambios).forEach(([k, v]) => { const el = document.getElementById(k); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }); if (tocar) document.querySelector(`#txnVerdictRow button[data-v="${tocar}"]`).click(); addTransaction(); return marcas(); };
      return { antes: marcas(), nombre: editar({ txnName: 'tele grande' }), categoria: editar({ txnCategory: 'gym' }), monto: editar({ txnAmount: '3300' }), tocada: editar({}, 'bad') };
    });
    const conservadas = [['good', '-'], ['', false], ['bad', 'bad']];
    expect(r.antes).toEqual(conservadas);
    expect(r.nombre).toEqual(conservadas);
    expect(r.categoria).toEqual([['good', '-'], ['', false], ['good', 'good']]);
    expect(r.monto).toEqual([['good', '-'], ['', false], ['good', 'good']]);
    expect(r.tocada).toEqual(Array(3).fill(['bad', '-']));
  });

  test('editar y repartir conservan la marca puesta a mano', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'curso', monto: '900', medio: 'a', categoria: 'rico', marca: ['good'] });
    const r = await page.evaluate(() => {
      openEditTxn(porNombre('curso').id); document.getElementById('editRepOn').checked = true; repUiSync('editRep'); saveEditTxn();
      window.getActiveDate = () => '2027-01-15'; materializeRepartos();
      const partes = () => S.transactions.filter(t => t.repartoId).sort((a, b) => a.id.localeCompare(b.id)).map(par);
      const convertido = partes();
      toggleTxnVerdict(S.transactions.filter(t => t.repartoId).sort((a, b) => a.id.localeCompare(b.id))[0].id, 'bad');
      openReparto(S.repartos[0].id); document.getElementById('repEdName').value = 'curso largo'; saveReparto();
      return { convertido, editado: partes() };
    });
    expect(r).toEqual({ convertido: [['good', '-'], ['good', '-']], editado: [['bad', '-'], ['good', '-']] });
  });
});

test.describe('dos equipos', () => {
  test.beforeEach(async ({ cmPage: page }) => {
    await preparar(page); await poner(page);
    await page.evaluate(() => {
      window.T = (id, extra) => Object.assign({ id, date: '2026-12-10', name: id, type: 'expense', amount: 100, currency: 'ARS', accountId: 'a', category: 'rico' }, extra);
      window.ambos = (b, a, c, leer) => H.dos(b, a, c).map(leer);
    });
  });

  test('gana la de a mano sobre la recalculada, en los dos sentidos y sin mezclar', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const b = BASE({ transactions: [T('m', { verdict: 'bad', verdictAuto: 'bad' }), T('s', { verdict: 'bad', verdictAuto: 'bad' }), T('n', { verdict: 'bad', verdictAuto: 'bad' })] });
      const a = H.equipo(b, '2026-12-15', () => { toggleTxnVerdict('m', 'good'); toggleTxnVerdict('s', 'bad'); toggleTxnVerdict('n', 'good'); });
      const c = H.equipo(b, '2026-12-15', () => { S.transactions.forEach(t => { t.category = t.id === 'n' ? 'nada' : 'gym'; _marcaRecalcular(t); }); });
      return ambos(b, a, c, s => ['m', 's', 'n'].map(i => par(s.transactions.find(t => t.id === i))));
    });
    expect(r).toEqual([[['good', '-'], ['', false], ['good', '-']], [['good', '-'], ['', false], ['good', '-']]]);
  });

  test('la compra que arman los dos al abrir queda igual, una sola vez y sin mover plata; a mano gana', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const ch = { id: 'k', cardId: 'v', date: '2026-12-01', amount: 300, mode: 'deferred', consumeMonths: 3, installments: 3, category: 'rico', name: 'tele' };
      const b = BASE({ cardCharges: [ch] });
      const abrir = f => H.equipo(b, '2027-01-15', () => { cardsCatchUp(); if (f) f(); });   // como al abrir: gastos del mes y pago vencido
      const a = abrir(), c = abrir(), igual = JSON.stringify(a.transactions) === JSON.stringify(c.transactions);
      const marcada = abrir(() => toggleTxnVerdict('cc:k:2026-12', 'good')), sacada = abrir(() => toggleTxnVerdict('cc:k:2027-01', 'bad'));
      const leer = s => ({ n: s.transactions.length, saldo: H.saldo(s), m: s.transactions.slice().sort((x, y) => x.id.localeCompare(y.id)).map(par) });
      // versión vieja: armó sin marca
      const vieja = abrir(() => S.transactions.forEach(t => { delete t.verdict; delete t.verdictAuto; }));
      return { igual, iguales: ambos(b, a, c, leer), marcada: ambos(b, marcada, c, leer), sacada: ambos(b, a, sacada, leer), dos: ambos(b, marcada, sacada, leer), vieja: ambos(b, vieja, a, leer).map(x => [x.n, x.saldo]), saldo: H.saldo(a), antes: H.saldo(b) };
    });
    const auto = ['bad', 'bad'], con = m => ({ n: 2, saldo: r.saldo, m });
    expect(r.igual).toBe(true);
    expect(r.saldo).toBe(r.antes - 100);   // la cuota vencida, pagada una sola vez
    expect(r.iguales).toEqual([con([auto, auto]), con([auto, auto])]);
    expect(r.marcada).toEqual([con([['good', '-'], auto]), con([['good', '-'], auto])]);
    expect(r.sacada).toEqual([con([auto, ['', false]]), con([auto, ['', false]])]);
    expect(r.dos).toEqual([con([['good', '-'], ['', false]]), con([['good', '-'], ['', false]])]);
    expect(r.vieja).toEqual([[2, r.saldo], [2, r.saldo]]);
  });

  test('un gasto programado marcado al cargarlo se sigue reconociendo como sin tocar', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const b = BASE({ transactions: [T('p', { date: '2026-12-01', pending: true, verdict: 'bad', verdictAuto: 'bad' })] });
      const abrir = () => H.equipo(b, '2026-12-15', () => applyPendingScheduledExpenses());
      return ambos(b, abrir(), abrir(), s => [s.transactions.length, H.saldo(s), par(s.transactions[0]), !!s.transactions[0].pending]);
    });
    expect(r).toEqual([[1, 99900, ['bad', 'bad'], false], [1, 99900, ['bad', 'bad'], false]]);
  });

  test('ponérsela a lo ya cargado: no toca lo sacado ni lo marcado a mano, ni otros meses', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const mes = getActiveDate().slice(0, 7), t = (id, x) => Object.assign({ id, name: id, date: mes + '-01', type: 'expense', amount: 1, currency: 'ARS', accountId: '', category: 'rico' }, x);
      ensureTxnCategories(); S.txnCategories.rico.verdict = 'bad'; txnActiveMonth = mes; window.confirm = () => true;
      S.transactions = [t('nunca'), t('sacada', { verdictAuto: false }), t('mano', { verdict: 'good' }), t('otro', { date: '2025-01-01' })];
      _catOfrecerMarca('rico');
      return S.transactions.map(x => [x.id, x.verdict || '', x.verdictAuto ?? null].join(' '));
    });
    expect(r).toEqual(['nunca bad bad', 'sacada  false', 'mano good ', 'otro  ']);
  });

  test('sacada a mano no vuelve la automática y la puesta a mano no se pisa, en los dos órdenes y contra copias viejas', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      window.confirm = () => true;
      // Todas las formas de combinar, también cada copia vieja contra lo ya combinado y abriendo la app encima: valores distintos que salen.
      const todas = (b, a, c, id) => {
        const m = (x, y) => _mergeStates(clon(b), clon(x), clon(y)), [ab, ba] = H.dos(b, a, c);
        const abrir = s => { S = clon(s); cardsCatchUp(); return JSON.stringify(par(S.transactions.find(t => t.id === id))); };
        return [...new Set([ab, ba, m(a, ab), m(ab, a), m(c, ab), m(ab, c), m(a, ba), m(ba, c)].map(abrir))];
      };
      const eq = (b, f) => H.equipo(b, '2026-12-15', f);
      const mover = cat => () => { const t = tx('m'); t.category = cat; _marcaRecalcular(t); };
      const alMes = () => { S.txnCategories.rico.verdict = 'bad'; _catOfrecerMarca('rico'); };
      const auto = BASE({ transactions: [T('m', { verdict: 'bad', verdictAuto: 'bad' })] });
      const sacada = eq(auto, () => toggleTxnVerdict('m', 'bad')), puesta = eq(auto, () => toggleTxnVerdict('m', 'good'));
      const nunca = BASE({ transactions: [T('m')] });
      const probada = eq(nunca, () => { toggleTxnVerdict('m', 'good'); toggleTxnVerdict('m', 'good'); }), aplicada = eq(nunca, () => { txnActiveMonth = '2026-12'; alMes(); });
      const sinBase = (a, c) => [...new Set([_rescueLocal(clon(a), clon(c)), _rescueLocal(clon(c), clon(a))].map(s => JSON.stringify(par(s.transactions.find(t => t.id === 'm')))))];
      return {
        aplicada: par(aplicada.transactions[0]),
        sacada: [todas(auto, sacada, eq(auto, mover('gym')), 'm'), todas(auto, sacada, eq(auto, mover('nada')), 'm'), todas(auto, sacada, eq(auto, () => { tx('m').name = 'otro'; }), 'm'), todas(nunca, probada, aplicada, 'm'), sinBase(sacada, auto)],
        puesta: [todas(auto, puesta, eq(auto, mover('gym')), 'm'), todas(auto, puesta, eq(auto, mover('nada')), 'm'), todas(nunca, eq(nunca, () => toggleTxnVerdict('m', 'good')), aplicada, 'm'), sinBase(puesta, auto)],
      };
    });
    expect(r.aplicada).toEqual(['bad', 'bad']);
    expect(r.sacada).toEqual(Array(5).fill(['["",false]']));
    expect(r.puesta).toEqual(Array(4).fill(['["good","-"]']));
  });

  test('sacada a mano mientras el otro equipo saca la compra de la tarjeta o reparte el gasto: sigue sin marca (o con la de a mano)', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      window.confirm = () => true;
      const eq = (b, f) => H.equipo(b, '2026-12-15', f);
      const ch = { id: 'k', cardId: 'v', date: '2026-12-01', amount: 300, mode: 'now1', category: 'rico', name: 'tele' };
      const cuota = { id: 'cc:k:2026-12', date: '2026-12-01', name: 'tele', type: 'expense', amount: 300, currency: 'ARS', accountId: null, category: 'rico', cardChargeId: 'k', verdict: 'bad', verdictAuto: 'bad' };
      const sacarDeTarjeta = () => { openEditCardCharge('k'); document.getElementById('txnAccount').value = 'a'; onTxnPaymentChange(); addTransaction(); closeModal('modal-add-txn'); };
      const leer = s => [s.cardCharges.length, s.transactions.map(par), H.saldo(s)];
      const conBase = BASE({ cardCharges: [ch], transactions: [cuota] }), sinCuota = BASE({ cardCharges: [ch] });
      const tarjeta = [conBase, sinCuota].map(b => H.dos(b, eq(b, () => { materializeCardExpenses(); toggleTxnVerdict('cc:k:2026-12', 'bad'); }), eq(b, () => { materializeCardExpenses(); sacarDeTarjeta(); })).map(leer));
      const g = BASE({ transactions: [T('g', { amount: 900, verdict: 'bad', verdictAuto: 'bad' })] });
      const repartir = () => { openEditTxn('g'); document.getElementById('editRepOn').checked = true; repUiSync('editRep'); saveEditTxn(); };
      const reparto = ['bad', 'good'].map(v => H.dos(g, eq(g, () => toggleTxnVerdict('g', v)), eq(g, repartir)).map(s => [s.repartos.length, s.transactions.map(par)]));
      return { tarjeta, reparto };
    });
    const sinMarca = [0, [['', false]], 99700];
    expect(r.tarjeta).toEqual([[sinMarca, sinMarca], [sinMarca, sinMarca]]);
    expect(r.reparto).toEqual([Array(2).fill([1, [['', false]]]), Array(2).fill([1, [['good', '-']]])]);
  });

  test('lo marcado a mano en una compra que el otro equipo saca de la tarjeta pasa al gasto', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const ch = { id: 'k', cardId: 'v', date: '2026-12-01', amount: 300, mode: 'now1', category: 'rico', name: 'tele' };
      const b = BASE({ cardCharges: [ch], transactions: [{ id: 'cc:k:2026-12', date: '2026-12-01', name: 'tele', type: 'expense', amount: 300, currency: 'ARS', accountId: null, category: 'rico', cardChargeId: 'k', verdict: 'bad', verdictAuto: 'bad' }] });
      const a = H.equipo(b, '2026-12-15', () => toggleTxnVerdict('cc:k:2026-12', 'good'));
      const c = H.equipo(b, '2026-12-15', () => { openEditCardCharge('k'); document.getElementById('txnAccount').value = 'a'; onTxnPaymentChange(); addTransaction(); closeModal('modal-add-txn'); });
      return ambos(b, a, c, s => [s.cardCharges.length, s.transactions.map(par), H.saldo(s)]);
    });
    expect(r).toEqual([[0, [['good', '-']], 99700], [0, [['good', '-']], 99700]]);
  });
});

test.describe('historial y aplicar a lo ya cargado', () => {
  test.beforeEach(async ({ cmPage: page }) => {
    await preparar(page, { dobles: false });
    await page.click('.nav-btn[data-tab="finanzas"]');
    await page.locator('#tab-finanzas.active').waitFor();
    await page.evaluate(() => {
      const t = (id, date, name, category, extra) => Object.assign({ id, date, name, type: 'expense', amount: 1500, currency: 'ARS', accountId: 'a', category }, extra);
      S = BASE({ transactions: [t('u1', '2026-12-12', 'Pedido de pizza', 'nada'), t('u2', '2026-12-11', 'Helado', 'nada'), t('u3', '2026-12-10', 'Cuota', 'nada', { verdict: 'good' }), t('u4', '2026-11-05', 'Del mes pasado', 'nada')] });
      _invalidateCatCache(); txnActiveMonth = '2026-12'; txnHistVerdictFilter = ''; txnHistCatFilter = ''; txnHistCardFilter = ''; renderFinanzasTab();
      openHistorialOverlay();
    });
    await expect(page.locator('#ov-historial-host.vm')).toBeVisible();
  });

  test('«Sin marca · N» filtra, baja al marcar y con cero queda logrado', async ({ cmPage: page }) => {
    const b = page.locator('#txnSinMarca'), filas = page.locator('#activityList .vm-r');
    await expect(b).toHaveText('Sin marca · 2');
    await expect(filas).toHaveCount(3);
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(filas).toHaveCount(2);
    await expect(page.locator('#txnHistVerdictSel')).toHaveValue('none');
    await filas.first().locator('.vm-vd .g').click();
    await expect(b).toHaveText('Sin marca · 1');
    await expect(filas).toHaveCount(1);
    await filas.first().locator('.vm-vd .b').click();
    await expect(b).toHaveText('Falta 1 en noviembre 2026');   // diciembre completo no es todo marcado
    await page.evaluate(() => { S.transactions.filter(t => t.date < '2026-12').forEach(t => { t.verdict = 'good'; }); renderActivity(); });
    await expect(b).toHaveText('✓ Todo marcado');
    await b.click();
    await expect(filas).toHaveCount(3);
    await expect(b).toHaveAttribute('aria-pressed', 'false');
  });

  test('al elegir el predeterminado ofrece marcar lo sin marca del mes a la vista y solo si aceptás', async ({ cmPage: page }) => {
    const elegir = (acepta) => page.evaluate(ok => {
      window.__preg = ''; window.confirm = m => { window.__preg = m; return ok; };
      openCatEdit('nada'); document.querySelector('#catEditVerdictRow button[data-v="bad"]').click(); saveTxnCategory();
      return { preg: window.__preg, m: ['u1', 'u2', 'u3', 'u4'].map(i => par(tx(i))) };
    }, acepta);
    const no = await elegir(false);
    expect(no.preg).toContain('2 gastos sin marcar');
    expect(no.m).toEqual([['', '-'], ['', '-'], ['good', '-'], ['', '-']]);
    await page.evaluate(() => { delete S.txnCategories.nada.verdict; });
    const si = await elegir(true);
    expect(si.m).toEqual([['bad', 'bad'], ['bad', 'bad'], ['good', '-'], ['', '-']]);
    const otra = await elegir(true);   // sin cambiar el predeterminado no pregunta
    expect(otra.preg).toBe('');
  });
});

test.describe('fotos', () => {
  test.skip(!SHOTS, 'solo con carpeta de fotos');
  test('formulario, editor de categoría e historial', async ({ cmPage: page }, info) => {
    await preparar(page, { dobles: false });
    const movil = /mobile/.test(info.project.name);
    await page.setViewportSize(movil ? { width: 390, height: 844 } : { width: 1397, height: 800 });
    fs.mkdirSync(SHOTS, { recursive: true });
    const foto = async n => { await page.clock.runFor(2500); await page.screenshot({ path: path.join(SHOTS, `${n}-${movil ? 390 : 1397}.png`) }); };
    await page.click('.nav-btn[data-tab="finanzas"]');
    await page.evaluate(() => {
      const t = (id, date, name, category, extra) => Object.assign({ id, date, name, type: 'expense', amount: 1500 * id.length, currency: 'ARS', accountId: 'a', category }, extra);
      S = BASE({ transactions: [t('u1', '2026-12-12', 'Pedido de pizza', 'rico', { verdict: 'bad' }), t('u22', '2026-12-12', 'Helado', 'nada'), t('u333', '2026-12-10', 'Cuota del gimnasio', 'gym', { verdict: 'good' }), t('u4444', '2026-12-09', 'Kiosco', 'nada')] });
      _invalidateCatCache(); txnActiveMonth = '2026-12'; renderFinanzasTab();
      openModal('modal-add-txn');
    });
    await page.fill('#txnName', 'Pedido del viernes'); await page.fill('#txnAmount', '18500');
    await page.selectOption('#txnCategory', 'rico');
    await page.locator('#txnVerdictRow').scrollIntoViewIfNeeded();
    await foto('formulario');
    await page.evaluate(() => { closeModal('modal-add-txn'); openCatEdit('rico'); });
    await foto('categoria');
    await page.evaluate(() => { closeModal('modal-cat-edit'); closeModal('modal-cat-manager'); openEditTxn('u333'); });
    await foto('editar');
    await page.evaluate(() => { closeModal('modal-edit-txn'); openHistorialOverlay(); });
    await page.locator('#txnSinMarca').scrollIntoViewIfNeeded();
    await foto('historial');
    await page.locator('#txnSinMarca').click();
    await foto('historial-filtrado');
    if (movil) for (const sel of ['#txnSinMarca']) expect((await page.locator(sel).boundingBox()).height).toBeGreaterThanOrEqual(44);
  });
});

// Verificación ciega del 28/12: cinco casos en que una decisión a mano se perdía o se inventaba.
test.describe('lo que se decidió a mano sobrevive a rehacer, convertir y combinar', () => {
  test.beforeEach(async ({ cmPage: page }) => {
    await preparar(page); await poner(page);
    await page.evaluate(() => {
      window.T = (id, extra) => Object.assign({ id, date: '2026-12-10', name: id, type: 'expense', amount: 100, currency: 'ARS', accountId: 'a', category: 'rico' }, extra);
      window.poneren = (campos) => Object.entries(campos).forEach(([k, v]) => { const el = document.getElementById(k); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); });
      window.editarCompra = (campos) => { openEditCardCharge(S.cardCharges[0].id); poneren(campos || {}); addTransaction(); };
      window.cuotas = () => S.transactions.filter(t => t.cardChargeId).sort((a, b) => a.id.localeCompare(b.id));
      window.ver = () => cuotas().map(t => [t.id.slice(-7), ...par(t)]);
      window.dia = d => { H.fecha(d); materializeCardExpenses(); materializeRepartos(); };
    });
  });

  test('sacada a mano (en la compra o en el historial), al pasar a gasto común sigue sacada', async ({ cmPage: page }) => {
    const uno = async (marca, historial) => {
      await poner(page);
      await cargar(page, { nombre: 'x', medio: 'card:v', categoria: 'rico', marca });
      return page.evaluate(h => {
        if (h) toggleTxnVerdict(cuotas()[0].id, 'bad');
        openEditCardCharge(S.cardCharges[0].id); document.getElementById('txnAccount').value = 'a'; onTxnPaymentChange(); addTransaction();
        return [par(porNombre('x')), !!porNombre('x').cardChargeId];
      }, historial);
    };
    expect(await uno(['bad'], false)).toEqual([['', false], false]);
    expect(await uno(undefined, true)).toEqual([['', false], false]);
  });

  test('cambiar la fecha o el mes desde el que cuenta no cambia la marca puesta o sacada a mano', async ({ cmPage: page }) => {
    for (const [v, queda] of [['good', ['good', '-']], ['bad', ['', false]]]) {
      await poner(page);
      await cargar(page, { nombre: 'x', medio: 'card:v', categoria: 'rico' });
      const r = await page.evaluate(x => {
        dia('2026-12-15');
        toggleTxnVerdict(cuotas()[0].id, x);
        editarCompra({ ccChDate: '2026-11-28' });
        const antes = ver();
        editarCompra({ ccChDate: '2026-12-15', ccChFrom: 'next' });
        const sinMes = ver();
        editarCompra({ txnName: 'x2' });   // otra edición mientras su mes no llegó
        dia('2027-01-15');
        return { antes, sinMes, despues: ver() };
      }, v);
      expect(r).toEqual({ antes: [['2026-11', ...queda]], sinMes: [], despues: [['2027-01', ...queda]] });
    }
  });

  test('en cuotas la marca a mano sigue a la cuota n; las cuotas nuevas toman la de siempre', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'x', monto: '3000', medio: 'card:v', modo: 'deferred', meses: '3', categoria: 'rico' });
    const corrida = await page.evaluate(() => {
      dia('2027-02-15');
      toggleTxnVerdict(cuotas()[0].id, 'good'); toggleTxnVerdict(cuotas()[1].id, 'bad');
      editarCompra({ ccChFrom: 'next' });
      dia('2027-03-15');
      return ver();
    });
    expect(corrida).toEqual([['2027-01', 'good', '-'], ['2027-02', '', false], ['2027-03', 'bad', 'bad']]);
    await poner(page);
    await page.evaluate(() => H.fecha('2026-12-15'));
    await cargar(page, { nombre: 'y', monto: '900', medio: 'card:v', categoria: 'rico' });
    const mas = await page.evaluate(() => { dia('2027-02-15'); toggleTxnVerdict(cuotas()[0].id, 'good'); editarCompra({ ccChMonths: '3' }); return ver().map(x => x.slice(1)); });
    expect(mas).toEqual([['good', '-'], ['bad', 'bad'], ['bad', 'bad']]);
  });

  test('un ajuste de monto rehace los gastos sin perder la marca; repartos al mover el inicio también', async ({ cmPage: page }) => {
    await cargar(page, { nombre: 'x', monto: '900', medio: 'card:v', categoria: 'rico' });
    const ajuste = await page.evaluate(() => { dia('2026-12-15'); toggleTxnVerdict(cuotas()[0].id, 'good'); _ccRecalcCorregido(S.cardCharges[0].id); materializeCardExpenses(); return ver().map(x => x.slice(1)); });
    expect(ajuste).toEqual([['good', '-']]);
    await poner(page);
    await page.evaluate(() => { H.fecha('2026-12-15'); openModal('modal-add-txn'); });
    await page.selectOption('#txnAccount', 'a');
    await page.fill('#txnName', 'seguro'); await page.fill('#txnAmount', '900');
    await page.selectOption('#txnCategory', 'rico');
    await page.check('#txnRepOn');
    await page.click('#txnSaveBtn');
    const r = await page.evaluate(() => {
      const partes = () => S.transactions.filter(t => t.repartoId).sort((a, b) => a.id.localeCompare(b.id));
      const leer = () => partes().map(t => [t.id.slice(-7), ...par(t)]);
      const mover = mes => { openReparto(S.repartos[0].id); document.getElementById('repEdDesde').value = 'pick'; document.getElementById('repEdMes').value = mes; saveReparto(); };
      dia('2027-01-15');
      toggleTxnVerdict(partes()[0].id, 'good'); toggleTxnVerdict(partes()[1].id, 'bad');
      mover('2027-01'); const corrido = leer();   // un mes adelante: el id de enero era de la parte 2 y ahora es la 1
      mover('2027-02'); const sin = leer();
      dia('2027-03-15');
      return { corrido, sin, despues: leer().slice(0, 2) };
    });
    expect(r).toEqual({ corrido: [['2027-01', 'good', '-']], sin: [], despues: [['2027-02', 'good', '-'], ['2027-03', '', false]] });
  });

  test('cada equipo cambia la categoría de un gasto automático: la marca sale entera del lado que ganó la categoría', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const de = { good: 'gym', nada: 'nada', bad: 'rico' }, casos = [];
      for (const [ini, x, y] of [['bad', 'good', 'nada'], ['good', 'bad', 'nada'], ['bad', 'good', 'bad']]) {
        const v = k => CATS[de[k]].verdict;
        const b = BASE({ transactions: [T('m', Object.assign({ category: de[ini] }, v(ini) ? { verdict: v(ini), verdictAuto: v(ini) } : {}))] });
        const a = H.equipo(b, '2026-12-15', () => { S.transactions[0].category = de[x]; _marcaRecalcular(S.transactions[0]); });
        const c = H.equipo(b, '2026-12-15', () => { S.transactions[0].category = de[y]; _marcaRecalcular(S.transactions[0]); });
        for (const [l, n] of [[a, c], [c, a]]) {
          const uno = _mergeStates(clon(b), clon(l), clon(n)), dos = _mergeStates(clon(b), clon(l), clon(uno));
          [uno, dos].forEach(s => { const t = s.transactions[0], m = CATS[t.category].verdict; casos.push([t.category, JSON.stringify(par(t)) === JSON.stringify(m ? [m, m] : ['', '-']) ? 'bien' : JSON.stringify(par(t))]); });
        }
      }
      return casos.filter(c => c[1] !== 'bien');
    });
    expect(r).toEqual([]);
  });

  test('la marca cambiada a mano en la versión publicada no la pisa la categoría', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const b = BASE({ transactions: [T('m', { verdict: 'bad', verdictAuto: 'bad' })] }), res = [];
      const viejo = H.equipo(b, '2026-12-15', () => { S.transactions[0].verdict = 'good'; });   // su botón no conoce verdictAuto
      for (const cat of ['nada', 'rico', 'gym']) {
        const cambia = () => { S.transactions[0].category = cat; _marcaRecalcular(S.transactions[0]); };
        const otro = H.equipo(b, '2026-12-15', cambia);
        for (const [l, n] of [[viejo, otro], [otro, viejo]]) {
          const uno = _mergeStates(clon(b), clon(l), clon(n));
          res.push(uno.transactions[0].verdict || '', _mergeStates(clon(b), clon(l), clon(uno)).transactions[0].verdict || '');
        }
        S = clon(viejo); cambia(); res.push(S.transactions[0].verdict || '');   // ya combinado y después
      }
      return res;
    });
    expect(r).toEqual(Array(15).fill('good'));
  });

  test('«Sin marca» no miente: con otro filtro dice cuántos se ven y con el mes completo lleva al que falta', async ({ cmPage: page }) => {
    await page.evaluate(() => {
      const t = (id, date, category, extra) => Object.assign({ id, date, name: id, type: 'expense', amount: 500, currency: 'ARS', accountId: 'a', category }, extra);
      S = BASE({ transactions: [t('d1', '2026-12-10', 'nada'), t('d2', '2026-12-10', ''), t('n1', '2026-11-10', 'nada'), t('n2', '2026-11-11', 'nada'), t('o1', '2026-10-11', 'nada')] });
      _invalidateCatCache(); txnActiveMonth = '2026-12'; txnHistVerdictFilter = txnHistCatFilter = txnHistCardFilter = ''; renderFinanzasTab(); openHistorialOverlay(); _sfPopulateHistCatFilter();
    });
    const b = page.locator('#txnSinMarca'), filas = page.locator('#activityList .vm-r');
    await expect(b).toHaveText('Sin marca · 2');
    await page.selectOption('#txnHistCatFilter', 'nada');
    await page.selectOption('#txnHistVerdictSel', 'none');   // desde la lista, sin el botón
    await expect(b).toHaveText('Sin marca · 1 de 2');
    await expect(filas).toHaveCount(1);
    await page.selectOption('#txnHistCardSel', 'v');
    await expect(b).toHaveText('Sin marca · 0 de 2');
    await page.evaluate(() => { S.transactions.filter(t => t.date > '2026-12').forEach(t => { t.verdict = 'good'; }); renderActivity(); });
    await expect(b).toHaveText('Faltan 2 en noviembre 2026');
    await b.click();
    await expect(b).toHaveText('Sin marca · 2');
    await expect(filas).toHaveCount(2);
    for (let i = 0; i < 2; i++) await filas.first().locator('.vm-vd .g').click();
    await expect(b).toHaveText('Falta 1 en octubre 2026');
    await b.click();
    await filas.first().locator('.vm-vd .g').click();
    await expect(b).toHaveText('✓ Todo marcado');
  });

  test('la última decisión a mano gana aunque el otro equipo rehaga la compra con la marca vieja', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      const ch = { id: 'k', cardId: 'v', date: '2026-12-01', amount: 300, mode: 'now1', category: 'rico', name: 'tele' }, res = [];
      const g = m => Object.assign({ id: 'cc:k:2026-12', date: '2026-12-01', name: 'tele', type: 'expense', amount: 300, currency: 'ARS', accountId: null, category: 'rico', cardChargeId: 'k' }, m);
      for (const [antes, nueva] of [[{ verdict: 'good', verdictAuto: 'bad' }, 'bad'], [{ verdict: 'good', verdictAuto: 'bad' }, ''], [{ verdictAuto: 'bad' }, 'good']]) {
        const b = BASE({ cardCharges: [ch], transactions: [g(antes)] });
        const uno = H.equipo(b, '2026-12-15', () => _marcaAMano(S.transactions[0], nueva));
        const otro = H.equipo(b, '2026-12-15', () => { openEditCardCharge('k'); document.getElementById('txnCategory').value = 'nada'; addTransaction(); });
        for (const [l, n] of [[uno, otro], [otro, uno]]) {
          const c = _mergeStates(clon(b), clon(l), clon(n)), d = _mergeStates(clon(b), clon(l), clon(c));
          res.push([c, d].map(s => { const t = s.transactions.find(t => t.cardChargeId === 'k'); return [t.verdict || '', t.category]; }));
        }
      }
      return res;
    });
    const q = v => [[v, 'nada'], [v, 'nada']];
    expect(r).toEqual([q('bad'), q('bad'), q(''), q(''), q('good'), q('good')]);
  });

  test('una marca automática sacada en la versión publicada (verdictAuto sin marca) cuenta como sacada a mano', async ({ cmPage: page }) => {
    const r = await page.evaluate(() => {
      window.confirm = () => true;
      const b = BASE({ transactions: [T('m', { verdict: 'bad', verdictAuto: 'bad' })] });
      const viejo = H.equipo(b, '2026-12-15', () => { delete S.transactions[0].verdict; });   // lo que hace su botón
      const sigue = estado => { S = clon(estado); S.transactions[0].category = 'gym'; _marcaRecalcular(S.transactions[0]); const recalculada = par(S.transactions[0]); _catOfrecerMarca('gym'); return [recalculada.slice(0, 1), par(S.transactions[0]).slice(0, 1)]; };
      const otro = H.equipo(b, '2026-12-15', () => { S.transactions[0].category = 'gym'; _marcaRecalcular(S.transactions[0]); });
      const combinado = [];
      for (const [l, n] of [[viejo, otro], [otro, viejo]]) {
        const uno = _mergeStates(clon(b), clon(l), clon(n)), dos = _mergeStates(clon(b), clon(l), clon(uno));
        combinado.push(uno.transactions[0].verdict || '', dos.transactions[0].verdict || '');
      }
      return { solo: sigue(viejo), combinado };
    });
    expect(r).toEqual({ solo: [[''], ['']], combinado: ['', '', '', ''] });
  });

  test('«Sin marca · N» y su filtro no cuentan inversión, ingresos ni la plata que pasa a un fondo', async ({ cmPage: page }) => {
    await preparar(page, { dobles: false });
    await page.click('.nav-btn[data-tab="finanzas"]');
    await page.locator('#tab-finanzas.active').waitFor();
    await page.evaluate(() => {
      const t = (id, name, category) => ({ id, date: '2026-12-10', name, type: 'expense', amount: 500, currency: 'ARS', accountId: 'a', category });
      S = BASE({ transactions: [t('n1', 'Helado', 'nada'), t('i1', 'Venta GGAL', 'invest'), t('s1', 'Ajuste de sueldo', 'salary'), t('pf_f_2026-12_a', 'Fondo: Viaje', '')] });
      _invalidateCatCache(); txnActiveMonth = '2026-12'; txnHistVerdictFilter = ''; txnHistCatFilter = ''; txnHistCardFilter = ''; renderFinanzasTab();
      openHistorialOverlay();
    });
    const b = page.locator('#txnSinMarca'), filas = page.locator('#activityList .vm-r');
    await expect(b).toHaveText('Sin marca · 1');
    await b.click();
    await expect(filas).toHaveCount(1);
    await expect(filas).toContainText('Helado');
  });
});

// Marca hecha a mano + el otro equipo cambiando la categoría a la vez: en los dos sentidos, la categoría nunca la pisa.
test.describe('dos equipos: rehacer o convertir mientras el otro cambia la categoría', () => {
  const casos = { 'pasar a gasto común': [['txnAccount', 'a']], 'cambiar la fecha de la compra': [['ccChDate', '2026-11-28']], 'contar desde el mes siguiente': [['ccChFrom', 'next']] };
  for (const [nombre, campos] of Object.entries(casos)) test(`${nombre}: la marca puesta o sacada a mano queda`, async ({ cmPage: page }) => {
    await preparar(page); await poner(page);
    const r = await page.evaluate(cambios => {
      window.confirm = () => true;
      const F = '2026-12-15', mal = [];
      const editar = lista => { openEditCardCharge(S.cardCharges[0].id); lista.forEach(([k, v]) => { const el = document.getElementById(k); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }); if (lista[0][0] === 'txnAccount') onTxnPaymentChange(); addTransaction(); closeModal('modal-add-txn'); };
      for (const marca of ['good', 'bad']) {   // sobre la automática 'bad': 'good' la pone a mano, 'bad' la saca
        const b = H.equipo(BASE({ cardCharges: [{ id: 'k', cardId: 'v', date: F, amount: 300, mode: 'now1', category: 'rico', name: 'tele' }] }), F, () => { materializeCardExpenses(); toggleTxnVerdict('cc:k:2026-12', marca); });
        const queda = JSON.stringify(marca === 'good' ? ['good', '-'] : ['', false]);
        const mio = H.equipo(b, F, () => editar(cambios));
        const otros = {
          'categoría de la compra': () => editar([['txnCategory', 'gym']]),
          'categoría del gasto': () => { openEditTxn('cc:k:2026-12'); document.getElementById('editTxnCategory').value = 'gym'; saveEditTxn(); },
          'predeterminado': () => { S.txnCategories.rico.verdict = 'good'; },
        };
        for (const [como, accion] of Object.entries(otros)) {
          const otro = H.equipo(b, F, accion);
          [_mergeStates(clon(b), clon(mio), clon(otro)), _mergeStates(clon(b), clon(otro), clon(mio))].forEach((m, sentido) => {
            const s = H.equipo(m, '2027-01-15', () => materializeCardExpenses());
            const marcas = s.transactions.map(t => JSON.stringify(par(t)));
            if (!marcas.length || marcas.some(x => x !== queda)) mal.push([marca, como, sentido, marcas]);
          });
        }
      }
      return mal;
    }, campos);
    expect(r).toEqual([]);
  });
});

// Historial → subpestaña Movimientos: el contador y su filtro, con otros filtros puestos, en celular y escritorio.
test.describe('«Sin marca» en la subpestaña Movimientos', () => {
  for (const [ancho, alto] of [[390, 844], [1397, 800]]) test(`${ancho}: muestra todos aunque haya filtros puestos y se califican ahí`, async ({ cmPage: page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await preparar(page, { dobles: false });
    await page.evaluate(() => {
      const t = (id, name, category, extra) => Object.assign({ id, date: '2026-12-10', name, type: 'expense', amount: 500, currency: 'ARS', accountId: 'a', category }, extra);
      S = BASE({ cardCharges: [{ id: 'k', cardId: 'v', date: '2026-12-05', amount: 900, mode: 'now1', category: 'nada', name: 'Auriculares' }],
        transactions: [t('u1', 'Helado', 'nada'), t('u2', 'Sin categoría', ''), t('g', 'Cuota del gimnasio', 'gym', { verdict: 'good' }), t('cc:k:2026-12', 'Auriculares', 'nada', { cardChargeId: 'k', accountId: null, date: '2026-12-05' })] });
      _invalidateCatCache(); txnActiveMonth = '2026-12'; txnHistVerdictFilter = ''; txnHistCatFilter = ''; txnHistCardFilter = ''; renderFinanzasTab();
      openHistorialOverlay(); _sfPopulateHistCatFilter();   // las categorías inventadas
    });
    await expect(page.locator('#hist-tab-movimientos')).toHaveAttribute('aria-selected', 'true');
    const b = page.locator('#txnSinMarca'), filas = page.locator('#activityList .vm-r');
    await expect(b).toHaveText('Sin marca · 3');
    await page.selectOption('#txnHistCatFilter', 'gym');
    await page.selectOption('#txnHistCardSel', 'v');
    await b.click();
    await expect(filas).toHaveCount(3);
    await expect(page.locator('#txnHistCatFilter')).toHaveValue('');
    await expect(page.locator('#txnHistCardSel')).toHaveValue('');
    for (const f of await filas.all()) await expect(f.locator('.vm-vd button')).toHaveCount(2);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `movimientos-sin-marca-${ancho}.png`) }); }
    for (const n of [2, 1]) { await filas.first().locator('.vm-vd .g').click(); await expect(b).toHaveText(`Sin marca · ${n}`); await expect(filas).toHaveCount(n); }
    await page.click('#hist-tab-acumulado');
    await page.click('#hist-tab-movimientos');
    await expect(filas).toHaveCount(1);
    await filas.first().locator('.vm-vd .b').click();
    await expect(b).toHaveText('✓ Todo marcado');
    const caja = await b.boundingBox();
    expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
  });
});
