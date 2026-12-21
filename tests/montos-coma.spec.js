// T21 — Monto con coma. Un campo de plata nunca guarda un número distinto al tipeado, en cualquier idioma del navegador:
// la coma es el decimal («1234,5», «0,5»), el punto es miles si son grupos de 3 cifras («1.234,5», «1.234») y decimal si no («1234.5»).
// El navegador se lanza con interfaz en inglés (--lang=en-US): así es el de GitHub (Linux) y ahí <input type="number"> descartaba la coma
// («1234,5» → 12345, «0,5» → 5). La prueba corre con idioma de página en-US y es-AR. Se mira el valor GUARDADO en S, no solo el campo.
'use strict';
const { test, expect } = require('./support/fixtures');

test.use({ launchOptions: { args: ['--lang=en-US'] } });

const BUENOS = [['1234,5', 1234.5], ['1.234,5', 1234.5], ['0,5', 0.5], ['1234', 1234], ['1.234', 1234], ['1234.5', 1234.5]];
const MALOS = ['1,2,3', '1.2.3,4'];   // se avisa y NO se guarda nada

const escribir = async (p, id, texto) => { const l = p.locator('#' + id); await l.fill(''); await l.pressSequentially(texto); };
const reset = (p) => p.evaluate(() => {
  document.querySelectorAll('.modal-overlay.open').forEach((m) => m.classList.remove('open'));
  S.accounts = [{ id: 'a1', name: 'Caja', type: 'cash', balance: 1000, currency: 'ARS', icon: '🏦' }, { id: 'a2', name: 'Banco', type: 'bank', balance: 5000, currency: 'ARS', icon: '🏦' }];
  S.cards = []; S.cardCharges = []; S.cardPayments = []; S.cardDues = []; S.moves = []; S.transactions = []; S.wishlist = []; S.finObjectives = []; S.seasonals = [];
  S.purchaseFunds = []; S.purchaseFundLog = {}; S.budgets = {};
  renderFinanzasTab();
});

// Cada caso: cómo abrir el formulario, qué campo(s) escribir, cómo guardar y qué número quedó guardado en S (null = no se guardó nada).
const CASOS = {
  'txnAmount (movimiento nuevo)': {
    campo: 'txnAmount',
    abrir: async (p) => { await p.click('.nav-btn[data-tab="finanzas"]'); await p.click('#activity-card button:has-text("+ Movimiento")'); await p.fill('#txnName', 'Gasto'); },
    guardar: (p) => p.evaluate(() => addTransaction()),
    leer: (p) => p.evaluate(() => S.transactions[0] ? S.transactions[0].amount : null),
  },
  'editTxnAmount (editar movimiento)': {
    campo: 'editTxnAmount',
    abrir: async (p) => { await p.evaluate(() => { S.transactions = [{ id: 't1', date: getActiveDate(), name: 'Viejo', type: 'expense', amount: 777, currency: 'ARS', accountId: '', category: 'Otros' }]; openEditTxn('t1'); }); },
    guardar: (p) => p.evaluate(() => saveEditTxn()),
    leer: (p) => p.evaluate(() => { const t = S.transactions[0]; return t.amount === 777 ? null : t.amount; }),
  },
  'moveAmount (mover plata)': {
    campo: 'moveAmount',
    abrir: async (p) => { await p.evaluate(() => { openMoveMoney(); document.getElementById('moveFrom').value = 'a2'; document.getElementById('moveTo').value = 'a1'; }); },
    guardar: (p) => p.evaluate(() => moverPlata()),
    leer: (p) => p.evaluate(() => S.moves[0] ? S.moves[0].amount : null),
  },
  'accBalance (cuenta nueva)': {
    campo: 'accBalance',
    abrir: async (p) => { await p.evaluate(() => { openModal('modal-add-account'); document.getElementById('accName').value = 'Nueva'; }); },
    guardar: (p) => p.evaluate(() => addAccount()),
    leer: (p) => p.evaluate(() => { const a = S.accounts.find(x => x.name === 'Nueva'); return a ? a.balance : null; }),
  },
  'editAccBalance (saldo de una cuenta)': {
    campo: 'editAccBalance',
    abrir: async (p) => { await p.evaluate(() => openEditAccount('a1')); },
    guardar: (p) => p.evaluate(() => saveEditAccount()),
    leer: (p) => p.evaluate(() => { const b = S.accounts.find(x => x.id === 'a1').balance; return b === 1000 ? null : b; }),
  },
  'cardLimit (límite de tarjeta)': {
    campo: 'cardLimit',
    abrir: async (p) => { await p.evaluate(() => { openCardModal(); document.getElementById('cardName').value = 'Visa'; document.getElementById('cardCloseDay').value = '5'; document.getElementById('cardDueDay').value = '15'; }); },
    guardar: (p) => p.evaluate(() => saveCard()),
    leer: (p) => p.evaluate(() => S.cards[0] ? S.cards[0].limit : null),
  },
  'cardOpeningUsed (lo usado de la tarjeta)': {
    campo: 'cardOpeningUsed',
    abrir: async (p) => { await p.evaluate(() => { openCardModal(); document.getElementById('cardName').value = 'Visa'; document.getElementById('cardLimit').value = '9000000'; document.getElementById('cardCloseDay').value = '5'; document.getElementById('cardDueDay').value = '15'; }); },
    guardar: (p) => p.evaluate(() => saveCard()),
    leer: (p) => p.evaluate(() => S.cards[0] ? S.cards[0].openingUsed : null),
  },
  'wishAmount (objetivo de compra)': {
    campo: 'wishAmount',
    abrir: async (p) => { await p.evaluate(() => { openModal('modal-add-wish'); document.getElementById('wishName').value = 'Compu'; }); },
    guardar: (p) => p.evaluate(() => addWish()),
    leer: (p) => p.evaluate(() => S.wishlist[0] ? S.wishlist[0].amount : null),
  },
  'editWishAmount (editar objetivo de compra)': {
    campo: 'editWishAmount',
    abrir: async (p) => { await p.evaluate(() => { S.wishlist = [{ id: 'w1', name: 'Compu', amount: 999, currency: 'ARS', category: '', priority: 'normal', notes: '' }]; openEditWish('w1'); }); },
    guardar: (p) => p.evaluate(() => saveEditWish()),
    leer: (p) => p.evaluate(() => S.wishlist[0].amount === 999 ? null : S.wishlist[0].amount),
  },
  'budgetFixedV3 (ítem fijo del presupuesto)': {
    campo: 'budgetFixedV3',
    abrir: async (p) => { await p.evaluate(() => { openBudgetFixed(); document.getElementById('budgetFixedName').value = 'Nafta'; document.getElementById('budgetFixedV1').value = '1'; document.getElementById('budgetFixedV2').value = '1'; }); },
    guardar: (p) => p.evaluate(() => saveBudgetFixed()),
    leer: (p) => p.evaluate(() => { const b = S.budgets[budgetActiveMonth]; return b && b.fixed[0] ? b.fixed[0].v3 : null; }),
  },
  'budgetReservedAmount (gasto reservado)': {
    campo: 'budgetReservedAmount',
    abrir: async (p) => { await p.evaluate(() => { openBudgetReserved(); document.getElementById('budgetReservedName').value = 'Seguro'; }); },
    guardar: (p) => p.evaluate(() => saveBudgetReserved()),
    leer: (p) => p.evaluate(() => { const b = S.budgets[budgetActiveMonth]; return b && b.reserved[0] ? b.reserved[0].amount : null; }),
  },
  'seasonalAmount (gasto estacional)': {
    campo: 'seasonalAmount',
    abrir: async (p) => { await p.evaluate(() => { openSeasonal(); document.getElementById('seasonalName').value = 'Regalos'; }); },
    guardar: (p) => p.evaluate(() => saveSeasonal()),
    leer: (p) => p.evaluate(() => S.seasonals[0] ? S.seasonals[0].amount : null),
  },
  'foExpected (objetivo de patrimonio)': {
    campo: 'foExpected',
    abrir: async (p) => { await p.evaluate(() => { openAddFinObjective(); document.getElementById('foDate').value = '2027-03'; }); },
    guardar: (p) => p.evaluate(() => saveFinObjective()),
    leer: (p) => p.evaluate(() => S.finObjectives[0] ? S.finObjectives[0].expected : null),
  },
};

for (const idioma of ['en-US', 'es-AR']) {
  test.describe('montos con coma · página en ' + idioma, () => {
    test.use({ locale: idioma });

    for (const [nombre, c] of Object.entries(CASOS)) {
      test(nombre + ': buenos se guardan tal cual; malos avisan y no guardan', async ({ cmPage: p, consoleErrors }) => {
        test.setTimeout(150000);
        const tipo = await (async () => { await reset(p); await c.abrir(p); return p.evaluate((id) => { const e = document.getElementById(id); return e.type + '|' + e.getAttribute('inputmode'); }, c.campo); })();
        const fallas = [];
        for (const [texto, esperado] of BUENOS) {
          await reset(p); await c.abrir(p);
          await escribir(p, c.campo, texto);
          await c.guardar(p);
          const g = await c.leer(p);
          if (g !== esperado) fallas.push(`«${texto}» guardó ${g} (esperado ${esperado})`);
        }
        for (const texto of MALOS) {
          await reset(p); await c.abrir(p);
          await escribir(p, c.campo, texto);
          await p.evaluate(() => { const b = document.getElementById('toast'); if (b) b.innerHTML = ''; const e = document.getElementById('cardErr'); if (e) e.textContent = ''; });
          await c.guardar(p);
          const g = await c.leer(p);
          if (g !== null) fallas.push(`«${texto}» (ilegible) guardó ${g}: debía avisar y no guardar`);
          else if ((await p.locator('#toast .ts').count()) === 0 && !(await p.locator('#cardErr').textContent().catch(() => ''))) fallas.push(`«${texto}» (ilegible) no guardó pero tampoco avisó`);
        }
        expect(fallas, `campo #${c.campo} (type|inputmode = ${tipo})`).toEqual([]);
        expect(tipo.split('|')[0]).toBe('text');
        expect(tipo.split('|')[1]).toBe('decimal');
        expect(consoleErrors).toEqual([]);
      });
    }
  });
}

// El campo nunca acepta letras: se descartan al tipear o pegar (el teclado decimal del celular ya no las trae).
test('un campo de monto descarta las letras que se tipean o se pegan', async ({ cmPage: p }) => {
  await reset(p);
  await p.evaluate(() => { openModal('modal-add-wish'); });
  await escribir(p, 'wishAmount', 'abc12x,5');
  expect(await p.inputValue('#wishAmount')).toBe('12,5');
});

// La regla de ambigüedad punto/coma, tal cual está documentada en app.js (parseMonto).
test('parseMonto: regla punto/coma', async ({ cmPage: p }) => {
  const casos = [
    ['1234,5', 1234.5], ['1.234,5', 1234.5], ['0,5', 0.5], ['1234', 1234], ['1.234', 1234], ['1234.5', 1234.5], ['101.5', 101.5],
    ['1.234.567', 1234567], ['1.234.567,89', 1234567.89], ['1,234.5', 1234.5], ['0.500', 0.5], ['12.345', 12345], ['$ 2.000', 2000], ['-50', -50], ['-0,5', -0.5], [',5', 0.5],
    ['', NaN], ['abc', NaN], ['1,2,3', NaN], ['12.34.5', NaN], ['1.2.3,4', NaN], ['1,', NaN], ['-', NaN],
  ];
  const r = await p.evaluate((cs) => cs.map(([t]) => parseMonto(t)), casos);
  casos.forEach(([t, esp], i) => { if (Number.isNaN(esp)) expect(Number.isNaN(r[i]), `«${t}» debía ser ilegible`).toBe(true); else expect(r[i], `«${t}»`).toBe(esp); });
});

// Un monto ilegible nunca queda en 0 en silencio: ni en las filas de «compra cubierta» ni en el cierre anual. Avisa y no guarda.
const { abrirCompraDesdeMovimientos, llenarCompra } = require('./support/tarjetas-ui');
const avisos = (p) => p.locator('#toast .ts').count();

test('compra cubierta: un monto ilegible en una fila avisa y no guarda la compra; uno bueno sí', async ({ cmPage: p, consoleErrors }) => {
  await p.click('.nav-btn[data-tab="finanzas"]');
  await p.evaluate(() => {
    window.getActiveDate = () => '2026-10-27';
    S.accounts = [{ id: 'uala', name: 'Ualá', type: 'bank', balance: 1000000, currency: 'ARS', icon: '🏦' }];
    S.cards = [{ id: 'nar', name: 'Naranja', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'uala' }];
    S.transactions = []; S.cardCharges = []; S.cardPayments = []; S.moves = []; S.coverCollections = [];
    txnActiveMonth = '2026-10'; renderFinanzasTab();
  });
  await abrirCompraDesdeMovimientos(p);
  await llenarCompra(p, { monto: 570000, nombre: 'Cuota facultad', fecha: '2026-10-15', modo: 'nowInst', cuotas: 12 });
  await p.check('#ccChCover');
  const fila = p.locator('#ccCoverRows .cc-cover-row').first();
  await fila.locator('.cc-cover-m').fill('2026-10');
  expect(await fila.locator('.cc-cover-a').getAttribute('data-monto')).not.toBeNull();
  await fila.locator('.cc-cover-a').fill('');
  await fila.locator('.cc-cover-a').pressSequentially('1,2,3');
  await p.evaluate(() => { const b = document.getElementById('toast'); if (b) b.innerHTML = ''; });
  await p.evaluate(() => addTransaction());
  expect(await p.evaluate(() => S.cardCharges.length), 'no debe guardar la compra').toBe(0);
  expect(await avisos(p), 'debe avisar').toBeGreaterThan(0);
  expect(await p.locator('#toast .ts').last().textContent()).toContain('1,2,3');
  // con un monto bueno, sí se guarda tal cual
  await fila.locator('.cc-cover-a').fill('');
  await fila.locator('.cc-cover-a').pressSequentially('570.000');
  await p.evaluate(() => addTransaction());
  expect(await p.evaluate(() => S.cardCharges.length && S.cardCharges[0].cover.periods.map((x) => x.amount))).toEqual([570000]);
  expect(consoleErrors).toEqual([]);
});

test('cierre anual: un monto ilegible en la meta avisa y no crea metas; uno bueno («5,5») sí', async ({ cmPage: p, consoleErrors }) => {
  await p.clock.setFixedTime(new Date(2027, 0, 2, 12, 0));
  for (const s of ['salud', 'finanzas', 'conocimiento', 'ia', 'vida']) await p.evaluate((t) => switchTab(t, document.querySelector(`.nav-btn[data-tab="${t}"]`)), s);
  await p.evaluate(() => {
    _cieDraft = {};
    S.annualGoals = { '2026': [{ id: 'g3', text: 'Superávit $5 M', area: 'finanzas', why: '', link: { type: 'finance', metric: 'superavit', target: 5000000 }, done: false, milestones: [] }] };
    S.annualClosings = {};
    S.quarterlyObjectives = { activePeriod: 't4-2026', periods: [{ id: 't4-2026', label: 'T4 2026', flat: false, note: null, objectives: [] }] };
    S.transactions = [{ id: 't1', type: 'income', amount: 4800000, currency: 'ARS', date: '2026-06-01', category: 'Sueldo' }];
    saveState();
    switchTab('finanzas', document.querySelector('.nav-btn[data-tab="finanzas"]')); renderQuarterlyObjectives();
  });
  const card = p.locator('#cierre-anual-finanzas');
  await card.locator('.cax-btn', { hasText: 'Siguiente' }).click();
  const campo = card.locator('.cax-pan').nth(1).locator('input[data-monto]');
  await expect(campo).toHaveValue('5');
  await campo.fill('');
  await campo.pressSequentially('1,2,3');
  await p.evaluate(() => { const b = document.getElementById('toast'); if (b) b.innerHTML = ''; });
  await p.evaluate(() => cierreAnualConfirmar('finanzas'));
  expect(await p.evaluate(() => (S.annualGoals['2027'] || []).length), 'no debe crear la meta').toBe(0);
  expect(await avisos(p), 'debe avisar').toBeGreaterThan(0);
  expect(await p.locator('#toast .ts').last().textContent()).toContain('1,2,3');
  await campo.fill('');
  await campo.pressSequentially('5,5');
  await p.evaluate(() => cierreAnualConfirmar('finanzas'));
  expect(await p.evaluate(() => (S.annualGoals['2027'] || []).map((g) => g.link.target))).toEqual([5500000]);
  expect(consoleErrors).toEqual([]);
});
